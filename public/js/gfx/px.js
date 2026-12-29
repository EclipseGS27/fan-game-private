// A tiny software canvas with hard pixels. Everything drawn by hand in the
// game (skeletons, fingers, scenery) goes through here, so every shape gets
// the same rules: flat tones, stepped shading, one solid black outline.

export const hex = (h, a = 255) => { const n = parseInt(h.slice(1), 16); return ((a << 24) | ((n & 255) << 16) | (n & 0xff00) | (n >> 16)) >>> 0; };
export const rgb = (h) => { const n = parseInt(h.slice(1), 16); return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; };
export const INK = hex('#0b080d');
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);
export const bayer = (x, y) => BAYER[(y & 3) * 4 + (x & 3)];
export function rand(seed) { let s = seed | 0; return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

export class Px {
  constructor(w, h) { this.w = w; this.h = h; this.d = new Uint32Array(w * h); this.bytes = new Uint8Array(this.d.buffer); }
  clear() { this.d.fill(0); return this; }
  set(x, y, c) { x |= 0; y |= 0; if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.d[y * this.w + x] = c; }
  get(x, y) { return x >= 0 && y >= 0 && x < this.w && y < this.h ? this.d[y * this.w + x] : 0; }
  rect(x, y, w, h, c) { x = Math.round(x); y = Math.round(y); for (let j = Math.max(0, y); j < Math.min(this.h, y + h); j++) for (let i = Math.max(0, x); i < Math.min(this.w, x + w); i++) this.d[j * this.w + i] = c; return this; }
  ellipse(cx, cy, rx, ry, c) {
    for (let y = Math.floor(cy - ry); y <= cy + ry; y++) for (let x = Math.floor(cx - rx); x <= cx + rx; x++) { const u = (x + 0.5 - cx) / rx, v = (y + 0.5 - cy) / ry; if (u * u + v * v <= 1) this.set(x, y, c); }
    return this;
  }
  disc(x, y, r, c) { return this.ellipse(x, y, r, r, c); }
  // Thick line with round ends; the width may taper from w0 to w1.
  line(x0, y0, x1, y1, w0, c, w1 = w0) {
    const r = Math.max(w0, w1) / 2 + 1, dx = x1 - x0, dy = y1 - y0, L = dx * dx + dy * dy || 1e-6;
    for (let y = Math.floor(Math.min(y0, y1) - r); y <= Math.max(y0, y1) + r; y++) for (let x = Math.floor(Math.min(x0, x1) - r); x <= Math.max(x0, x1) + r; x++) {
      const px = x + 0.5 - x0, py = y + 0.5 - y0, k = Math.max(0, Math.min(1, (px * dx + py * dy) / L)), ex = px - dx * k, ey = py - dy * k, w = (w0 + (w1 - w0) * k) / 2;
      if (ex * ex + ey * ey <= w * w) this.set(x, y, c);
    }
    return this;
  }
  poly(pts, c) {
    let a = 1e9, b = -1e9; for (const p of pts) { a = Math.min(a, p[1]); b = Math.max(b, p[1]); }
    for (let y = Math.max(0, Math.floor(a)); y <= Math.min(this.h - 1, b); y++) {
      const xs = [], v = y + 0.5;
      for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; if ((p[1] <= v) !== (q[1] <= v)) xs.push(p[0] + ((v - p[1]) / (q[1] - p[1])) * (q[0] - p[0])); }
      xs.sort((m, n) => m - n);
      for (let i = 0; i + 1 < xs.length; i += 2) for (let x = Math.max(0, Math.round(xs[i])); x < Math.min(this.w, Math.round(xs[i + 1])); x++) this.d[y * this.w + x] = c;
    }
    return this;
  }
  outline(c = INK, diag = false) {
    const { w, h, d } = this, src = d.slice();
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x; if (src[i]) continue;
      if ((x && src[i - 1]) || (x < w - 1 && src[i + 1]) || (y && src[i - w]) || (y < h - 1 && src[i + w]) || (diag && ((x && y && src[i - w - 1]) || (x < w - 1 && y && src[i - w + 1])))) d[i] = c;
    }
    return this;
  }
  over(o, dx = 0, dy = 0, flip = false) {
    for (let y = 0; y < o.h; y++) for (let x = 0; x < o.w; x++) { const c = o.d[y * o.w + (flip ? o.w - 1 - x : x)]; if (c) this.set(x + dx, y + dy, c); }
    return this;
  }
  // Draw a shape on its own sheet, ink it, and lay it over this one.
  group(fn, ink = INK) { const s = (this.tmp ??= new Px(this.w, this.h)); s.clear(); fn(s); s.outline(ink); const a = s.d, b = this.d; for (let i = 0; i < a.length; i++) if (a[i]) b[i] = a[i]; return this; }
  map(rows, x, y, pal) { rows.forEach((r, j) => [...r].forEach((ch, i) => { if (pal[ch]) this.set(x + i, y + j, pal[ch]); })); return this; }
  // Vertical bands with an ordered-dither edge between them.
  bands(x0, y0, w, h, cols, bias = 0.55) {
    for (let y = 0; y < h; y++) { const v = (y / h) * (cols.length - 1), k = Math.floor(v), f = v - k; for (let x = 0; x < w; x++) this.set(x0 + x, y0 + y, cols[Math.min(cols.length - 1, k + ((f - 0.5) * (1 / bias) * 0.6 + 0.5 > bayer(x, y) ? 1 : 0))]); }
    return this;
  }
}
