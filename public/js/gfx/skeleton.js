// The band. Each skeleton is posed from the music and redrawn a dozen times a
// second, which gives the choppy hand-animated look on purpose.

import { Px, hex, INK } from './px.js';

export const SW = 104, SH = 118;
const B = { hi: hex('#fffaf0'), lit: hex('#f1e6d2'), mid: hex('#c9b9a1'), low: hex('#8d7d72'), deep: hex('#4b3f45') };
const lerp = (a, b, k) => a + (b - a) * k;

function bone(g, x0, y0, x1, y1, w = 4) {
  g.line(x0, y0, x1, y1, w, B.mid); g.disc(x0, y0, w * 0.72, B.mid); g.disc(x1, y1, w * 0.72, B.mid);
  g.line(x0 - 0.8, y0 - 0.8, x1 - 0.8, y1 - 0.8, Math.max(1.4, w - 1.8), B.lit); g.disc(x0 - 0.7, y0 - 0.7, w * 0.45, B.lit); g.disc(x1 - 0.7, y1 - 0.7, w * 0.45, B.lit);
}
// Two bones reaching from a to c, bending toward `side`.
function limb(g, ax, ay, cx, cy, l1, l2, side, w = 4) {
  const dx = cx - ax, dy = cy - ay, d = Math.min(l1 + l2 - 0.1, Math.hypot(dx, dy) || 1), a = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - a * a)) * side, L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L;
  const ex = ax + ux * a - uy * h, ey = ay + uy * a + ux * h, tx = ax + ux * d, ty = ay + uy * d;
  g.group((s) => bone(s, ax, ay, ex, ey, w)); g.group((s) => bone(s, ex, ey, tx, ty, w - 0.4)); return [tx, ty];
}
function hand(g, x, y, horns = false) {
  g.group((s) => {
    s.disc(x, y, 3.3, B.mid); s.disc(x - 0.5, y - 0.6, 2.5, B.lit);
    if (horns) { s.line(x - 2.6, y - 1, x - 4, y - 8, 1.7, B.lit); s.line(x + 2.4, y - 1, x + 3.6, y - 8, 1.7, B.lit); s.line(x - 3, y + 1, x - 6, y - 1, 1.6, B.mid); }
    else for (const k of [-2, 0, 2]) s.line(x + k, y, x + k * 1.3, y + 4.2, 1.5, B.lit);
  });
}

function skull(g, x, y, o) {
  const { jaw = 0, eye, tilt = 0 } = o, tx = (v) => x + v + tilt * 0; 
  g.group((s) => { // jaw
    const j = y + 9 + jaw * 5.5; s.poly([[tx(-7.5), j - 3], [tx(7.5), j - 3], [tx(6), j + 5], [tx(3), j + 7], [tx(-3), j + 7], [tx(-6), j + 5]], B.mid); s.rect(tx(-5), j - 1, 11, 2.4, B.hi);
    for (let i = -4; i <= 4; i += 3) s.rect(tx(i), j - 1, 1, 2, B.deep); s.rect(tx(-3), j + 4, 7, 1, B.low);
  });
  g.group((s) => { // cranium
    s.ellipse(x, y - 1, 13.5, 12, B.mid); s.ellipse(x - 1, y - 2, 12.2, 10.8, B.lit); s.ellipse(x - 5, y - 7, 5, 3.2, B.hi);
    s.poly([[x - 9, y + 5], [x + 10, y + 5], [x + 7.5, y + 12], [x - 7, y + 12]], B.lit); s.rect(x + 6, y + 5, 3, 5, B.mid); s.rect(x - 11, y + 5, 3, 3, B.mid);
    for (let i = -6; i <= 6; i += 3) { s.rect(x + i, y + 9, 2, 3, B.hi); s.rect(x + i + 2, y + 9, 1, 3, B.deep); }
    s.ellipse(x - 5.2, y + 1.2, 4.6, 4.7, B.low); s.ellipse(x + 5.8, y + 1.2, 4.6, 4.7, B.low); s.ellipse(x - 5, y + 1.6, 3.9, 4, INK); s.ellipse(x + 5.8, y + 1.6, 3.9, 4, INK);
    s.poly([[x + 0.5, y + 4], [x + 2.6, y + 8], [x - 1.6, y + 8]], INK);
    s.line(x - 10, y - 3 + o.brow, x - 2, y - 2.2 - o.brow, 1.8, B.mid); s.line(x + 11, y - 3 + o.brow, x + 3, y - 2.2 - o.brow, 1.8, B.mid);
    if (o.crack) { s.line(x + 4, y - 12, x + 7, y - 7, 1, B.deep); s.line(x + 7, y - 7, x + 5, y - 4, 1, B.deep); }
    const e = o.big ? 2.7 : 1.7; s.disc(x - 4.6, y + 1.9, e, eye); s.disc(x + 6.1, y + 1.9, e, eye); s.set(x - 5.4, y + 0.8, B.hi); s.set(x + 5.4, y + 0.8, B.hi);
  });
}
function ribs(g, x, y) {
  g.group((s) => { s.rect(x - 1.5, y - 11, 4, 34, B.mid); for (let i = 0; i < 11; i++) s.rect(x - 1.5, y - 10 + i * 3, 3, 2, B.lit); });
  g.group((s) => { s.line(x - 11, y - 7, x + 11, y - 7, 3.6, B.mid); s.line(x - 11, y - 7.8, x + 10, y - 7.8, 1.8, B.lit); });
  g.group((s) => { for (let i = 0; i < 4; i++) { const w = 11 - i * 1.4, yy = y - 2 + i * 4.6; s.line(x - w, yy + 1.5, x - 1, yy - 0.5, 2.6, B.mid); s.line(x + w, yy + 1.5, x + 1, yy - 0.5, 2.6, B.mid); s.line(x - w, yy + 0.8, x - 1, yy - 1.1, 1.3, B.lit); s.line(x + w - 1, yy + 0.8, x + 1, yy - 1.1, 1.3, B.lit); } s.rect(x - 1, y - 5, 3, 14, B.lit); });
}
function pelvis(g, x, y) { g.group((s) => { s.ellipse(x, y, 9.5, 5.6, B.mid); s.ellipse(x - 1, y - 1, 8, 4, B.lit); s.disc(x - 4, y + 1, 1.9, INK); s.disc(x + 4.5, y + 1, 1.9, INK); }); }
function legs(g, x, y, sp, by) { for (const k of [-1, 1]) { const [fx, fy] = limb(g, x + k * 6, y + 3, x + k * sp, by - 3, 17, 17, -k, 4.6); g.group((s) => { s.rect(fx - (k > 0 ? 3 : 7), fy - 1, 11, 5, hex('#2a2430')); s.rect(fx - (k > 0 ? 3 : 7), fy - 1, 10, 1, hex('#554a62')); s.rect(fx - (k > 0 ? 3 : 7), fy + 3, 11, 1, hex('#e8dcc8')); }); } }
function spikes(g, x, y, col) { for (const k of [-1, 1]) g.group((s) => { s.ellipse(x + k * 12, y, 5.6, 4.4, hex('#241d2c')); s.ellipse(x + k * 12 - 1, y - 1, 4, 2.4, hex('#4a3d58')); for (const d of [-3, 0.5, 4]) s.poly([[x + k * 12 + d - 1.6, y - 2.5], [x + k * 12 + d + 1.6, y - 2.5], [x + k * 12 + d + k, y - 8]], col); }); }

const V = (h) => hex(h);
const GEAR = {
  guitar(g, x, y, sway) { // flying V
    const nx = x - 34, ny = y - 25 + sway;
    g.group((s) => { s.poly([[x + 1, y - 7], [x + 25, y - 13], [x + 21, y - 3], [x + 8, y + 3], [x + 16, y + 19], [x + 5, y + 20], [x - 6, y + 4]], V('#d5380f')); s.poly([[x + 1, y - 6], [x + 23, y - 12], [x + 20, y - 7], [x + 4, y - 1]], V('#ff7a1c')); s.poly([[x + 4, y + 3], [x + 13, y + 18], [x + 9, y + 19], [x, y + 5]], V('#ff7a1c')); s.rect(x + 3, y - 3, 6, 2, INK); s.rect(x + 5, y + 1, 5, 2, INK); s.set(x + 13, y - 6, V('#ffe07a')); });
    g.group((s) => { s.line(x + 2, y - 1, nx, ny, 3.6, V('#4a2a1d')); s.line(x + 2, y - 1.8, nx, ny - 0.8, 1.2, V('#e8c98a')); });
    g.group((s) => { s.poly([[nx + 2, ny - 3], [nx - 9, ny - 9], [nx - 6, ny - 1], [nx - 10, ny + 3], [nx + 1, ny + 3]], V('#d5380f')); s.set(nx - 6, ny - 6, V('#ffe07a')); s.set(nx - 4, ny + 1, V('#ffe07a')); });
    return { fret: (k) => [lerp(x - 8, nx + 4, k), lerp(y - 7, ny, k)], strum: [x + 7, y - 2] };
  },
  bass(g, x, y, sway) { // battle-axe bass
    const nx = x + 38, ny = y - 24 + sway;
    g.group((s) => { s.poly([[x + 3, y - 6], [x - 8, y - 15], [x - 22, y - 11], [x - 18, y], [x - 23, y + 12], [x - 9, y + 15], [x + 4, y + 5]], V('#4b2aa0')); s.poly([[x + 1, y - 6], [x - 8, y - 13], [x - 20, y - 10], [x - 17, y - 6]], V('#8b5cf6')); s.poly([[x - 21, y + 11], [x - 17, y + 1], [x - 14, y + 1], [x - 17, y + 12]], V('#c4b5fd')); s.rect(x - 8, y - 3, 3, 7, INK); s.rect(x - 13, y - 3, 2, 7, INK); });
    g.group((s) => { s.line(x - 1, y, nx, ny, 4, V('#2b1b24')); s.line(x - 1, y - 1, nx, ny - 1, 1.3, V('#d9c7ff')); });
    g.group((s) => { s.poly([[nx - 2, ny - 3], [nx + 7, ny - 9], [nx + 9, ny - 2], [nx + 5, ny + 3], [nx, ny + 3]], V('#4b2aa0')); s.set(nx + 5, ny - 6, V('#ffe07a')); s.set(nx + 7, ny - 2, V('#ffe07a')); });
    return { fret: (k) => [lerp(x + 9, nx - 4, k), lerp(y - 6, ny, k)], strum: [x - 9, y] };
  },
};
const HAIR = {
  guitar(g, x, y, bob) { g.group((s) => { const c = [V('#b3122a'), V('#f0334a'), V('#ff7d6b')]; for (let i = 0; i < 7; i++) { const a = -2.5 + i * 0.42, r = 23 + (i % 2) * 3 + (i === 3 ? 3 : 0), px = x + Math.cos(a) * 9, py = y - 2 + Math.sin(a) * 9; s.poly([[px - 4, py + 2], [px + 4, py + 2], [x + Math.cos(a) * r * 0.9 - bob * 2, y - 2 + Math.sin(a) * r]], c[i % 3]); } }); },
  bass(g, x, y, bob) { g.group((s) => { const c = V('#17121f'), l = V('#4d3a6b'); s.ellipse(x, y - 3, 16, 13, c); s.poly([[x - 16, y - 4], [x - 9, y - 4], [x - 10, y + 24 + bob * 3], [x - 19 - bob * 2, y + 27]], c); s.poly([[x + 16, y - 4], [x + 9, y - 4], [x + 10, y + 24 + bob * 3], [x + 19 + bob * 2, y + 27]], c); s.line(x - 14, y, x - 14 - bob, y + 22, 1.4, l); s.line(x + 14, y, x + 14 + bob, y + 22, 1.4, l); }); },
};
const HAT = {
  drums(g, x, y) { g.group((s) => { s.poly([[x - 14, y - 4], [x + 14, y - 5], [x + 13, y - 10], [x + 7, y - 13], [x - 8, y - 13], [x - 13, y - 9]], V('#d01f36')); s.poly([[x - 13, y - 8], [x + 13, y - 9], [x + 8, y - 13], [x - 8, y - 13]], V('#ff5a5f')); for (const [a, b] of [[-8, -7], [-2, -11], [3, -7], [9, -8]]) s.rect(x + a, y + b, 2, 2, B.hi); s.poly([[x + 13, y - 7], [x + 22, y - 10], [x + 20, y - 4], [x + 23, y + 1], [x + 14, y - 4]], V('#d01f36')); }); },
  vocals(g, x, y) { g.group((s) => { s.poly([[x - 12, y - 7], [x - 14, y - 20], [x - 7, y - 14], [x, y - 23], [x + 7, y - 14], [x + 14, y - 20], [x + 12, y - 7]], V('#e39a12')); s.poly([[x - 11, y - 8], [x - 12, y - 16], [x - 6, y - 12], [x, y - 20], [x + 1, y - 10], [x + 10, y - 9]], V('#ffd23f')); s.rect(x - 12, y - 9, 25, 3, V('#b56a08')); s.disc(x, y - 12, 1.9, V('#e4264f')); s.disc(x - 8, y - 11, 1.2, V('#4be0d0')); s.disc(x + 8, y - 11, 1.2, V('#4be0d0')); }); },
  piano(g, x, y) { g.group((s) => { s.ellipse(x, y - 8, 18, 3.6, V('#231b2e')); s.rect(x - 10, y - 27, 21, 19, V('#231b2e')); s.rect(x - 9, y - 27, 4, 18, V('#463759')); s.rect(x - 10, y - 13, 21, 4, V('#12a594')); s.ellipse(x - 2, y - 9, 14, 1.4, V('#463759')); }); },
};

// st: {t beats, hit 0-1 recent-hit glow, lane, sing 0-1, down, od, energy}
export function drawSkeleton(px, part, st, eyeHex = '#ff8a1f') {
  px.clear(); const eye = st.down ? hex('#5a5560') : st.od ? hex('#7dfbff') : hex(eyeHex), by = SH - 3;
  if (st.down) return pile(px, part, st, eye);
  const beat = st.t - Math.floor(st.t), bob = Math.max(0, 1 - beat * 1.8), side = Math.floor(st.t) % 2 ? 1 : -1;
  const amp = 0.4 + st.energy * 0.9, cx = 52 + side * amp * 1.3 * (1 - bob), dip = bob * 3.4 * amp, hipY = 78 + dip * 0.8, chY = 53 + dip, hx = cx + side * amp * 1.6, hy = 28 + dip * 1.7 + st.hit * 1.4;
  const face = { eye, jaw: part === 'vocals' ? st.sing : st.hit * 0.45 + (st.od ? 0.5 : 0), brow: 1 + st.energy * 0.6, big: st.od || st.hit > 0.7, crack: part === 'drums' };
  const swing = st.hit;

  if (part === 'drums') {
    HAIR[part]?.(px, hx, hy, bob); ribs(px, cx, chY - 2); 
    const L = st.lane, hitAt = (l, X, Y) => (L === l ? [X, lerp(Y - 13, Y, swing)] : [X + (X < 52 ? 3 : -3), Y - 9 - bob * 3]);
    const lt = L === 1 ? hitAt(1, 17, 55) : hitAt(0, 29, 72), rt = L === 3 ? hitAt(3, 88, 50) : hitAt(2, 72, 68);
    const kit = () => {
      for (const [X, Y, h] of [[15, 57, 3], [90, 52, 0]]) { px.group((s) => s.line(X, Y, X, by, 1.6, V('#77708a'))); const wob = (L === (X < 50 ? 1 : 3) ? swing : 0) * 2; px.group((s) => { s.poly([[X - 13, Y + wob], [X, Y - 3], [X + 13, Y - wob], [X, Y + 2]], V('#d99a1c')); s.poly([[X - 11, Y + wob - 0.6], [X, Y - 3], [X + 3, Y - 1]], V('#ffe27a')); if (h) s.rect(X - 11, Y + 3, 23, 1, V('#b87512')); }); }
      for (const [X, Y, l] of [[37, 74, 2], [67, 73, 2]]) px.group((s) => { const f = L === l && X > 50 ? swing : 0; s.rect(X - 10, Y, 21, 11, V('#8d1024')); s.rect(X - 10, Y, 6, 11, V('#e03a3a')); s.ellipse(X, Y, 10.5, 3, f > 0.4 ? B.hi : B.lit); s.rect(X - 10, Y + 10, 21, 1, V('#ffc23a')); });
      px.group((s) => { const k = L === 4 ? swing : 0; s.disc(52, 95, 21.5, V('#e8a21c')); s.disc(52, 95, 19.5, V('#8d1024')); s.disc(52, 95, 17 + k, k > 0.4 ? B.hi : V('#f2e4c6')); for (let i = 0; i < 9; i++) { const a = -0.35 - i * 0.31; s.poly([[52 + Math.cos(a) * 17 - 3, 95 + Math.sin(a) * -17], [52 + Math.cos(a) * 17 + 3, 95 + Math.sin(a) * -17], [52 + Math.cos(a) * 8, 95 + Math.sin(a) * -(7 + (i % 2) * 3)]], i % 2 ? V('#ff7a1c') : V('#ffb52e')); } s.ellipse(52, 91, 7.5, 6.5, V('#1a1018')); s.rect(48, 96, 9, 4, V('#1a1018')); s.disc(49, 91, 2, V('#f2e4c6')); s.disc(55, 91, 2, V('#f2e4c6')); s.rect(50, 97, 1, 3, V('#f2e4c6')); s.rect(53, 97, 1, 3, V('#f2e4c6')); });
      px.group((s) => { const f = L === 0 ? swing : 0; s.rect(17, 77, 25, 9, V('#c9ced8')); s.rect(17, 77, 7, 9, V('#ffffff')); s.ellipse(29, 77, 12.5, 3.4, f > 0.4 ? B.hi : B.lit); s.rect(17, 85, 25, 1, V('#6d7488')); });
    };
    skull(px, hx, hy, face); HAT.drums(px, hx, hy); kit();
    for (const [p, k] of [[lt, -1], [rt, 1]]) { const [ax, ay] = limb(px, cx + k * 11, chY - 8, p[0] + (k < 0 ? 11 : -11), p[1] - 7, 13, 14, k < 0 ? 1 : -1, 4); hand(px, ax, ay); px.group((s) => s.line(ax, ay, p[0], p[1] - 1, 2, V('#e8b56a'))); }
    return px;
  }
  legs(px, cx, hipY, part === 'piano' ? 9 : 13 + amp * 2, by); pelvis(px, cx, hipY);
  if (part === 'bass') { ribs(px, cx, chY); HAIR.bass(px, hx, hy, bob * amp); }
  else { HAIR[part]?.(px, hx, hy, bob); ribs(px, cx, chY); }
  if (part === 'guitar' || part === 'bass') {
    spikes(px, cx, chY - 9, part === 'guitar' ? V('#ffc23a') : V('#c9ced8')); skull(px, hx, hy, face);
    const flip = part === 'bass', G = GEAR[part](px, cx + (flip ? -2 : 2), 73 + dip, -bob * 3 * amp - (st.od ? 5 : 0)), [sx, sy] = G.strum, up = Math.floor(st.hits || 0) % 2 ? 1 : -1;
    const f = G.fret(0.3 + (st.lane ?? 1) * 0.18); limb(px, cx + (flip ? 11 : -11), chY - 7, f[0], f[1], 14, 15, flip ? 1 : -1); hand(px, f[0], f[1]);
    const r = [sx, sy + up * (swing * 9 - 3)]; limb(px, cx + (flip ? -11 : 11), chY - 7, r[0], r[1], 14, 14, flip ? 1 : -1); hand(px, r[0], r[1]);
  } else if (part === 'vocals') {
    const lean = st.sing * 3; px.group((s) => { s.line(37 - lean, 45 + dip, 31, by - 2, 2, V('#77708a')); s.line(24, by, 39, by, 2.4, V('#4d475e')); });
    skull(px, hx - lean, hy, { ...face }); HAT.vocals(px, hx - lean, hy);
    px.group((s) => { s.line(37 - lean, 45 + dip, 42 - lean, 39 + dip, 4, V('#3a3447')); s.disc(43 - lean, 38 + dip, 4, V('#9aa2b8')); s.disc(42 - lean, 37 + dip, 2.4, V('#e6ebf7')); });
    limb(px, cx - 11, chY - 7, 36 - lean, 55 + dip, 13, 13, 1); hand(px, 36 - lean, 55 + dip);
    const hi = st.sing > 0.35 || st.od; const h = hi ? [82, 24 - bob * 5] : [73, 62 + dip]; limb(px, cx + 11, chY - 7, h[0], h[1], 15, 15, hi ? 1 : -1); hand(px, h[0], h[1], hi);
  } else { // coffin organ
    skull(px, hx, hy, face); HAT.piano(px, hx, hy);
    const Y = 76; px.group((s) => { s.poly([[10, Y], [94, Y], [98, Y + 9], [88, by], [16, by], [6, Y + 9]], V('#4a2230')); s.poly([[12, Y + 1], [92, Y + 1], [95, Y + 8], [9, Y + 8]], V('#7c3a40')); s.rect(20, Y + 13, 64, 2, V('#2b1420')); s.rect(50, Y + 17, 4, 18, V('#e8a21c')); s.rect(43, Y + 22, 18, 4, V('#e8a21c')); s.rect(50, Y + 17, 1, 18, V('#ffe27a')); });
    px.group((s) => { s.rect(13, Y - 4, 78, 7, B.hi); for (let i = 0; i < 20; i++) s.rect(13 + i * 4, Y - 4, 1, 7, B.low); for (let i = 0; i < 19; i++) if (![2, 6, 9, 13, 16].includes(i)) s.rect(15.5 + i * 4, Y - 4, 2, 4, INK); });
    const l = st.lane ?? 1, a = l < 2 ? [22 + l * 13, Y - 5 - (1 - swing) * 8] : [31, Y - 8 - bob * 3], b = l >= 2 ? [58 + (l - 2) * 16, Y - 5 - (1 - swing) * 8] : [70, Y - 8 - bob * 3];
    limb(px, cx - 11, chY - 7, a[0], a[1], 14, 14, 1); hand(px, a[0], a[1]); limb(px, cx + 11, chY - 7, b[0], b[1], 14, 14, -1); hand(px, b[0], b[1]);
  }
  return px;
}

function pile(px, part, st, eye) { // out of the fight: a heap of bones that rattles as it recovers
  const by = SH - 4, r = Math.sin(st.t * 12) * (st.revive || 0) * 2.5;
  px.group((s) => { bone(s, 22, by - 3, 48, by - 8, 4.6); bone(s, 80, by - 2, 56, by - 9, 4.6); });
  px.group((s) => { bone(s, 30, by - 11, 60, by - 4, 4); }); px.group((s) => { bone(s, 74, by - 13, 46, by - 3, 4); });
  px.group((s) => { for (let i = 0; i < 4; i++) { s.line(34 + i * 9, by - 13, 38 + i * 8, by - 22 + i, 2.6, B.mid); s.line(33.5 + i * 9, by - 13.5, 37 + i * 8, by - 22 + i, 1.3, B.lit); } });
  const x = 52 + r, y = by - 33 - Math.abs(r); HAIR[part]?.(px, x, y, 0); skull(px, x, y, { eye, jaw: 0.25 + Math.abs(r) * 0.2, brow: -1.4, crack: true }); HAT[part]?.(px, x + 2, y + 1); return px;
}

// The four fingers at the bottom of the screen, one per lane. press 0-1.
export const FW = 34, FH = 130;
export function drawFinger(px, press, tint) {
  px.clear(); const c = FW / 2, up = press * 8, tip = 14 - up * 0.9, k1 = 31 - up, k2 = 52 - up * 0.6;
  const seg = (y0, y1, w, knob) => px.group((s) => { // a phalanx: thin shaft, two-lobed ends
    for (const [y, r] of [[y0, knob], [y1, knob * 0.86]]) for (const d of [-1, 1]) { s.disc(c + d * r * 0.55, y, r * 0.72, B.mid); s.disc(c + d * r * 0.55 - 1, y - 1, r * 0.46, B.lit); }
    s.line(c, y0, c, y1, w, B.mid); s.line(c - 1, y0, c - 1, y1, w - 3.4, B.lit); s.line(c - w * 0.26, y0 - 2, c - w * 0.26, y1 + 2, 1.3, B.hi);
  });
  seg(FH + 14, 96 - up * 0.3, 12, 10.5); seg(89 - up * 0.3, k2 + 6, 10, 9.4); seg(k2 - 2, k1 + 5, 8.6, 8);
  px.group((s) => { // fingertip: bone narrowing to a point, with a painted nail
    for (const d of [-1, 1]) { s.disc(c + d * 3.8, k1 - 2, 4.8, B.mid); s.disc(c + d * 3.8 - 1, k1 - 3, 3, B.lit); }
    s.line(c, k1 - 2, c, tip - 1, 10, B.mid, 7); s.line(c - 1, k1 - 2, c - 1, tip - 1, 6, B.lit, 4);
    s.rect(c - 4, tip - 1, 8, 10, tint[0]); s.rect(c - 3, tip - 4, 6, 3, tint[0]); s.rect(c - 3, tip, 3, 7, tint[1]); s.rect(c - 2, tip + 1, 1, 3, B.hi); s.rect(c - 4, tip + 9, 8, 1, INK);
  });
  return px;
}

// One of the crowd: just enough bones to jump up and down. frame 0-3.
export const CW = 30, CH = 44;
export function drawFan(px, seed, frame) {
  px.clear(); const up = [0, 3, 5, 2][frame], y = 20 - up, col = [V('#d5380f'), V('#8b5cf6'), V('#12a594'), V('#e39a12'), V('#e4264f')][seed % 5];
  px.group((s) => { s.rect(9, y + 12, 13, CH, V('#1c1624')); s.rect(10, y + 13, 3, CH, V('#3a2f4a')); });
  const arm = (k, h) => px.group((s) => { s.line(15 + k * 6, y + 14, 15 + k * 11, y + 8 - h, 2.8, B.mid); s.line(15 + k * 11, y + 8 - h, 15 + k * 10, y - 3 - h, 2.6, B.lit); s.disc(15 + k * 10, y - 4 - h, 2.2, B.lit); if (seed % 3 !== 1) { s.line(15 + k * 10 - 2, y - 5 - h, 15 + k * 10 - 2.6, y - 9 - h, 1.2, B.lit); s.line(15 + k * 10 + 2, y - 5 - h, 15 + k * 10 + 2.6, y - 9 - h, 1.2, B.lit); } });
  if (seed % 4 !== 2) arm(-1, up * 0.7); arm(1, up);
  if (seed % 3 === 0) px.group((s) => { for (let i = -2; i <= 2; i++) s.poly([[13 + i * 3, y - 2], [17 + i * 3, y - 2], [15 + i * 4.4, y - 12 + Math.abs(i) * 2]], col); });
  px.group((s) => { s.ellipse(15, y + 2, 8, 7.4, B.mid); s.ellipse(14.3, y + 1.4, 7, 6.4, B.lit); s.rect(11, y + 7, 9, 4 + (up > 2 ? 2 : 0), B.lit); s.disc(12, y + 3, 2.5, INK); s.disc(18.4, y + 3, 2.5, INK); s.rect(12, y + 8, 7, up > 2 ? 3 : 1, INK); s.set(12, y + 3, col); s.set(18, y + 3, col); });
  if (seed % 3 === 1) px.group((s) => { s.rect(6, y - 6, 18, 5, col); s.rect(21, y - 3, 8, 2, col); });
  if (seed % 3 === 2) px.group((s) => { s.poly([[8, y - 3], [7, y - 11], [12, y - 7], [15, y - 13], [18, y - 7], [23, y - 11], [22, y - 3]], V('#ffd23f')); });
  return px;
}
