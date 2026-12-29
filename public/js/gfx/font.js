// Pixel lettering: rasterise a webfont at its native grid, throw away the
// smoothing, then add tone steps, an ink outline and a chunky drop edge.

import { Px, INK } from './px.js';

const CHARS = ' ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789.,:;!?\'"%+-/&()*#xX×•';
export class Font {
  constructor(gl, family, size, { drop = 2, scale = 1, light = 255, dark = 178 } = {}) {
    const c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true }), f = `${size}px "${family}"`; x.font = f;
    const H = Math.ceil(size * 1.25), chars = [...new Set(CHARS)], w = chars.map((ch) => Math.ceil(x.measureText(ch).width)); this.g = {};
    const S = scale, cellH = H * S + 4 + drop, total = w.reduce((a, b) => a + b * S + 6, 0), rows = Math.ceil(total / 900) + 1, atlas = new Px(1024, rows * cellH);
    c.width = 200; c.height = H; let ax = 1, ay = 0, top = H, bot = 0;
    chars.forEach((ch, i) => {
      x.font = f; x.textBaseline = 'alphabetic'; x.clearRect(0, 0, 200, H); x.fillStyle = '#fff'; x.fillText(ch, 2, Math.round(size * 0.95)); const d = x.getImageData(0, 0, w[i] + 4, H).data;
      const gw = (w[i] + 4) * S, g = new Px(gw + 4, cellH), body = new Px(gw + 4, cellH), at = (u, v) => u >= 0 && v >= 0 && u < w[i] + 4 && v < H && d[(v * (w[i] + 4) + u) * 4 + 3] > 120;
      for (let v = 0; v < H; v++) for (let u = 0; u < w[i] + 4; u++) if (at(u, v)) { top = Math.min(top, v); bot = Math.max(bot, v); const k = v > size * 0.68 ? dark : light, col = ((255 << 24) | (k << 16) | (k << 8) | k) >>> 0; body.rect(1 + u * S, 1 + v * S, S, S, col); if (S > 1 && !at(u, v - 1)) body.rect(1 + u * S, 1 + v * S, S, 1, 0xffffffff); }
      for (let k = drop; k >= 1; k--) for (let p = 0; p < body.d.length; p++) if (body.d[p]) g.set(p % body.w, Math.floor(p / body.w) + k, ((255 << 24) | (96 << 16) | (70 << 8) | 92) >>> 0);
      g.over(body); g.outline(INK, true);
      if (ax + g.w > 1023) { ax = 1; ay += cellH; } atlas.over(g, ax, ay); this.g[ch] = { x: ax, y: ay, w: g.w, adv: w[i] * S }; ax += g.w;
    });
    this.top = top * S; this.cap = (bot - top) * S; this.h = cellH; this.pad = 2 * S + 1; this.tex = gl.fromPx(atlas); this.gl = gl;
  }
  width(s, track = 0) { let w = 0; for (const ch of s) w += (this.g[ch] || this.g[' ']).adv + track; return w; }
  // y is the top of the capitals. align 0 left, .5 centre, 1 right.
  draw(s, x, y, { c = [1, 1, 1], a = 1, align = 0, k = 1, track = 0 } = {}) {
    s = String(s); x -= this.width(s, track) * k * align; y -= this.top * k;
    for (const ch of s) { const g = this.g[ch] || this.g[' ']; if (ch !== ' ') this.gl.sprite(this.tex, x - this.pad * k, y - k, g.w * k, this.h * k, { sx: g.x, sy: g.y, sw: g.w, sh: this.h, c, a }); x += (g.adv + track) * k; }
  }
}
