// Four places a song can take you. Each world paints its own sky, landmark and
// roadside, picks the ground shader's colours, and says how it answers the music.

import { Px, hex, rgb, rand, bayer, INK } from './px.js';

const P = (...a) => a.map((h) => hex(h));
const flat = (...a) => a.flatMap(rgb);
//                      stone x3 (dark to light), glow lo, glow hi, hot, haze, ink
export const WORLDS = {
  inferno: { name: 'Inferno', blurb: 'Lava, thunder, bone', kind: 0, C: flat('#1b1418', '#2e2228', '#46343a', '#c22a06', '#ff7a1c', '#ffd23f', '#7a1a10', '#0b070a'), sky: P('#22060e', '#3d0a12', '#661213', '#9c2211', '#dc4a12', '#ff8f2a'), eye: '#ff8a1f', accent: '#ff7a1c', hot: '#ffd23f', ember: ['#ff7a1c', '#ffd23f', '#dc3a10'], rise: -1 },
  neon: { name: 'Neon Necropolis', blurb: 'Tombstone skyline, wet streets', kind: 1, C: flat('#0d0a24', '#17113a', '#241a57', '#b01e8e', '#ff4fc0', '#6ff6ff', '#4a1a78', '#06040f'), sky: P('#080620', '#150b3c', '#2c1262', '#571a86', '#962294', '#ee4a9c'), eye: '#4bf0ff', accent: '#ff4fc0', hot: '#6ff6ff', ember: ['#6ff6ff', '#ff4fc0', '#a88bff'], rise: 1.6 },
  frost: { name: 'Pale Hollow', blurb: 'Moonlit snow, slow aurora', kind: 2, C: flat('#1a2a52', '#5f86b8', '#c4dcee', '#2f5f9e', '#5fc9e0', '#ffffff', '#35568c', '#0a1024'), sky: P('#060b22', '#0c1838', '#142a55', '#204578', '#3a6d9e', '#79aacb'), eye: '#8ff0ff', accent: '#7fe3f0', hot: '#f4fbff', ember: ['#ffffff', '#cfe8f7', '#9fd0ea'], rise: 0.5 },
  marigold: { name: 'Marigold Night', blurb: 'Petals, candles, paper flags', kind: 3, C: flat('#2a1038', '#46194c', '#692457', '#e0620c', '#ff9d1e', '#ffd84a', '#7d2a6b', '#140618'), sky: P('#0d1440', '#1f1b5e', '#45237a', '#7f2d80', '#cc4a6c', '#ff9450'), eye: '#ffd23f', accent: '#ff9d1e', hot: '#ffd84a', ember: ['#ff9d1e', '#ffd84a', '#e4264f'], rise: 0.8 },
};
export const WORLD_IDS = Object.keys(WORLDS);

function peaksLayer(g, W, H, r, base, amp, step, cols, snow) {
  let x = -20; while (x < W + 20) {
    const w = step * (0.7 + r() * 0.9), h = amp * (0.45 + r() * 0.75), cx = x + w / 2;
    g.group((s) => { s.poly([[x - 5, H], [x + w * 0.16, base - h * 0.42], [x + w * 0.3, base - h * 0.5], [cx, base - h], [x + w * 0.7, base - h * 0.55], [x + w * 0.82, base - h * 0.4], [x + w + 6, H]], cols[0]);
      s.poly([[x + w * 0.02, H], [x + w * 0.2, base - h * 0.42], [x + w * 0.32, base - h * 0.5], [cx, base - h], [cx - w * 0.06, base - h * 0.45], [cx - w * 0.18, base - h * 0.2], [cx - w * 0.1, H]], cols[1]);
      if (snow) s.poly([[x + w * 0.38, base - h * 0.72], [cx, base - h], [x + w * 0.62, base - h * 0.74], [cx + 3, base - h * 0.62], [cx - 2, base - h * 0.72], [cx - 7, base - h * 0.6]], snow); });
    x += w * 0.72;
  }
}

// Landmarks are 150x120 with the ground line at the bottom; `open` 0-1 wakes them up.
export const LW = 168, LH = 124;
const LAND = {
  inferno(g, open) { // a ram-horned skull the size of a mountain
    const [d, m, l, h] = P('#2b0f14', '#4d1a1c', '#7a2c22', '#b4482a'), e = open > 0.5 ? hex('#ffe27a') : hex('#ff7a1c'), c = LW / 2, j = Math.round(open * 9);
    for (const k of [-1, 1]) { g.group((s) => { const pts = [[34, 34], [56, 20], [72, 34], [73, 56], [58, 68], [48, 56]]; for (let i = 0; i < 5; i++) s.line(c + k * pts[i][0], pts[i][1], c + k * pts[i + 1][0], pts[i + 1][1], 17 - i * 2.8, d, 15 - i * 2.8); for (let i = 0; i < 5; i++) s.line(c + k * pts[i][0] - 2, pts[i][1] - 3, c + k * pts[i + 1][0] - 2, pts[i + 1][1] - 3, 6 - i, m, 5 - i); for (let i = 0; i < 4; i++) { const q = pts[i + 1]; s.line(c + k * (q[0] - 6 + i * 2), q[1] - 6, c + k * (q[0] + 5), q[1] + 6, 1.4, hex('#180a0e')); } }); }
    g.group((s) => { s.poly([[c - 24, 92 + j], [c + 24, 92 + j], [c + 19, 118 + j], [c - 19, 118 + j]], d); for (let i = -3; i <= 3; i++) s.rect(c + i * 6 - 2, 93 + j, 4, 8, h); });
    if (open > 0.05) g.rect(c - 20, 90, 41, j + 3, e);
    g.group((s) => { s.ellipse(c, 46, 41, 36, m); s.ellipse(c - 5, 41, 34, 29, l); s.poly([[c - 32, 60], [c + 32, 60], [c + 23, 92], [c - 23, 92]], m); s.poly([[c - 28, 58], [c + 10, 58], [c + 4, 90], [c - 21, 90]], l); s.ellipse(c - 14, 24, 14, 6, h);
      for (let i = -3; i <= 3; i++) { s.rect(c + i * 6 - 2, 84, 4, 9, h); s.rect(c + i * 6 + 2, 84, 1, 9, INK); }
      s.poly([[c - 31, 44], [c - 6, 53], [c - 9, 67], [c - 25, 67]], INK); s.poly([[c + 31, 44], [c + 6, 53], [c + 9, 67], [c + 25, 67]], INK); s.poly([[c, 64], [c + 6, 77], [c - 6, 77]], INK);
      const r = 3 + open * 4; s.disc(c - 17, 58, r, e); s.disc(c + 17, 58, r, e); s.disc(c - 17, 58, r * 0.45, hex('#fffbe0')); s.disc(c + 17, 58, r * 0.45, hex('#fffbe0'));
      s.line(c + 9, 12, c + 15, 26, 1.6, INK); s.line(c + 15, 26, c + 11, 34, 1.6, INK); });
  },
  neon(g, open) { // a sliced sun with a skull in it
    const c = LW / 2, R = 52, top = P('#fff3a8', '#ffcb4d', '#ff8d5c', '#ff4f8f', '#d32aa8');
    for (let y = -R; y <= R; y++) { const w = Math.sqrt(R * R - y * y), v = (y + R) / (2 * R), cut = y > 4 && (y - 4) % 11 < 1.5 + v * 5 - open * 1.5; if (cut) continue; for (let x = -Math.floor(w); x <= w; x++) { const k = Math.min(4, Math.floor(v * 4 + bayer(c + x, y + 200))); g.set(c + x, 62 + y, top[k]); } }
    g.group((s) => { s.ellipse(c, 50, 25, 22, hex('#2c1262')); s.rect(c - 14, 64, 29, 15, hex('#2c1262')); }, hex('#2c1262')); const e = open > 0.5 ? hex('#ffffff') : hex('#6ff6ff');
    g.ellipse(c - 10, 52, 7, 7.5, e); g.ellipse(c + 10, 52, 7, 7.5, e); g.poly([[c, 60], [c + 4, 67], [c - 4, 67]], e); for (let i = -2; i <= 2; i++) g.rect(c + i * 5 - 1, 72, 2, 7 + open * 4, e);
  },
  frost(g, open) { // a cracked moon that is also watching
    const c = LW / 2, [a, b, d, e] = P('#eef8ff', '#cfe3f2', '#a3c1dc', '#7698bf'); g.disc(c, 54, 47, d); g.disc(c - 3, 51, 43, b); g.disc(c - 8, 46, 35, a);
    for (const [x, y, r] of [[-26, -18, 6], [20, -26, 5], [30, 8, 6], [-30, 16, 4], [4, 34, 5], [-8, -34, 3]]) { g.disc(c + x, 54 + y, r, d); g.disc(c + x + 1, 55 + y, r - 1.5, b); }
    const k = open > 0.5 ? hex('#5fc9e0') : e; g.ellipse(c - 15, 50, 9, 10, k); g.ellipse(c + 15, 50, 9, 10, k); g.ellipse(c - 14, 51, 5 + open * 2, 6 + open * 2, hex('#204578')); g.ellipse(c + 16, 51, 5 + open * 2, 6 + open * 2, hex('#204578')); g.poly([[c, 62], [c + 5, 71], [c - 5, 71]], k); for (let i = -3; i <= 3; i++) g.rect(c + i * 6 - 1, 77, 2, 7, k); g.rect(c - 20, 80, 41, 1, k);
  },
  marigold(g, open) { // a sugar-skull arch
    const c = LW / 2, r = rand(5), [o, y, m, w, t] = P('#ff7a1c', '#ffd84a', '#e4264f', '#fdf3e2', '#1fb8a6');
    g.group((s) => { for (let a = 0; a <= 40; a++) { const q = Math.PI + (a / 40) * Math.PI; s.disc(c + Math.cos(q) * 62, 70 + Math.sin(q) * 60, 8.5, hex('#8f2d10')); } s.rect(c - 71, 68, 18, 60, hex('#8f2d10')); s.rect(c + 53, 68, 18, 60, hex('#8f2d10')); });
    for (let i = 0; i < 330; i++) { const k = r(), q = Math.PI + k * Math.PI; let x, yy; if (r() < 0.62) { x = c + Math.cos(q) * (62 + (r() - 0.5) * 15); yy = 70 + Math.sin(q) * (60 + (r() - 0.5) * 15); } else { x = c + (r() < 0.5 ? -62 : 62) + (r() - 0.5) * 15; yy = 70 + r() * 54; } g.disc(x, yy, 2.4, [o, y, o, m][(r() * 4) | 0]); g.set(x, yy, y); }
    g.group((s) => { s.ellipse(c, 50, 31, 28, w); s.rect(c - 19, 66, 39, 20, w); s.rect(c - 19, 84 + open * 7, 39, 8, hex('#e2cfc0')); if (open > 0.05) s.rect(c - 17, 84, 35, open * 7, INK); for (let i = -3; i <= 3; i++) { s.rect(c + i * 5.4 - 0.5, 77, 1, 8, INK); }
      for (const k of [-1, 1]) { for (let i = 0; i < 9; i++) s.disc(c + k * 13 + Math.cos(i * 0.7) * 9, 53 + Math.sin(i * 0.7) * 9.5, 3, i % 2 ? m : o); s.disc(c + k * 13, 53, 7, INK); s.disc(c + k * 13, 53, 2.2 + open * 2.6, open > 0.5 ? w : y); s.disc(c + k * 23, 69, 3, t); }
      s.poly([[c, 63], [c + 4, 70], [c, 68], [c - 4, 70]], INK); s.disc(c, 33, 4, m); for (let i = 0; i < 6; i++) s.disc(c + Math.cos(i * 1.05) * 6, 33 + Math.sin(i * 1.05) * 6, 2.2, i % 2 ? t : o); s.disc(c, 33, 1.6, y); });
  },
};
export function paintLandmark(world, open) { const g = new Px(LW, LH); LAND[world](g, open); return g; }

export function paintSky(world, W, H) { // H is the horizon line
  const w = WORLDS[world], g = new Px(W, H), r = rand(world.length * 77 + W); g.bands(0, 0, W, H, w.sky, 0.5);
  if (world === 'inferno') { for (let i = 0; i < 16; i++) { const y = H * (0.12 + r() * 0.7), x = r() * W, l = 30 + r() * 90; for (let k = 0; k < 3; k++) g.rect(x + k * 9, y + k * 2, l - k * 20, 2, w.sky[Math.min(5, Math.floor((y / H) * 5) + (k ? 1 : 0))]); } }
  if (world === 'neon') { for (let i = 0; i < W / 4; i++) g.set(r() * W, r() * H * 0.7, r() < 0.3 ? hex('#6ff6ff') : hex('#b9a2ff')); }
  if (world === 'frost') { for (let i = 0; i < W / 3; i++) g.set(r() * W, r() * H * 0.8, r() < 0.4 ? hex('#ffffff') : hex('#79aacb')); }
  if (world === 'marigold') { for (let i = 0; i < W / 5; i++) g.set(r() * W, r() * H * 0.6, hex('#ffd9a0')); }
  return g;
}
export function paintRidge(world, W, H) { // the skyline in front of the landmark, transparent above
  const g = new Px(W, H), r = rand(9 + world.length), c = W / 2;
  if (world === 'inferno') { peaksLayer(g, W, H, r, H, H * 0.5, 70, P('#3a1016', '#561a1a')); peaksLayer(g, W, H, r, H + 6, H * 0.34, 46, P('#1f0b10', '#341216')); }
  if (world === 'frost') {
    peaksLayer(g, W, H, r, H, H * 0.42, 90, P('#23406e', '#345a8b'), hex('#c4dcee'));
    for (let x = -6; x < W; x += 9 + r() * 12) { const h = 16 + r() * 28 + Math.abs(x - c) * 0.05; g.group((s) => { for (let i = 0; i < 4; i++) s.poly([[x - 8 + i * 1.6, H - h * 0.15 - i * h * 0.21], [x + 8 - i * 1.6, H - h * 0.15 - i * h * 0.21], [x, H - h * 0.45 - i * h * 0.21]], hex(i % 2 ? '#16305a' : '#102548')); s.rect(x - 1, H - 6, 3, 6, hex('#0a1630')); for (let i = 0; i < 3; i++) s.line(x - 5 + i, H - h * 0.2 - i * h * 0.21, x, H - h * 0.4 - i * h * 0.21, 1.4, hex('#a9cbe3')); }); }
  }
  if (world === 'neon') for (const [dk, lt, lo, hi, gap] of [['#1d1050', '#331a78', 0.3, 0.75, 22], ['#0f0a2e', '#24155a', 0.16, 0.48, 26]]) for (let x = -8; x < W; x += gap * (0.6 + r() * 0.5)) {
    const w = 15 + r() * 17, h = H * (lo + r() * (hi - lo)) * (0.6 + Math.min(1, Math.abs(x - c) / (W * 0.3)) * 0.5), y = H - h, t = r();
    g.group((s) => { s.rect(x, y + w * 0.4, w, h, hex(dk)); if (t < 0.5) s.ellipse(x + w / 2, y + w * 0.45, w / 2, w * 0.45, hex(dk)); else if (t < 0.8) { s.rect(x + w / 2 - 2, y - 9, 4, 18, hex(dk)); s.rect(x + w / 2 - 6, y - 5, 13, 4, hex(dk)); s.rect(x, y + 4, w, 9, hex(dk)); } else s.poly([[x, y + w * 0.4], [x + w / 2, y - 7], [x + w, y + w * 0.4]], hex(dk)); s.rect(x, y + w * 0.4, 2, h, hex(lt)); }, hex('#06040f'));
    for (let yy = y + w * 0.6; yy < H - 3; yy += 5) for (let xx = x + 4; xx < x + w - 3; xx += 4) if (r() < 0.38) g.rect(xx, yy, 2, 2, hex(['#ff4fc0', '#6ff6ff', '#ffcb4d'][(r() * 3) | 0]));
  }
  if (world === 'marigold') {
    for (let x = -10; x < W; x += 24 + r() * 14) { const h = H * (0.16 + r() * 0.2) + Math.abs(x - c) * 0.06, w = 24 + r() * 16, k = hex(['#2b1550', '#3a1a5c', '#241048'][(r() * 3) | 0]); g.group((s) => { s.rect(x, H - h, w, h, k); if (r() < 0.4) { s.rect(x + w / 2 - 6, H - h - 14, 12, 16, k); s.ellipse(x + w / 2, H - h - 14, 7, 7, k); s.rect(x + w / 2 - 1, H - h - 28, 2, 9, k); s.rect(x + w / 2 - 3, H - h - 26, 6, 2, k); s.ellipse(x + w / 2, H - h - 7, 3, 4, hex('#ffd84a')); } else s.rect(x - 1, H - h, w + 2, 3, hex('#5a2a74')); }); for (let yy = H - h + 8; yy < H - 5; yy += 9) for (let xx = x + 4; xx < x + w - 5; xx += 8) if (r() < 0.55) { g.rect(xx, yy, 3, 5, hex('#ffb52e')); g.set(xx + 1, yy, hex('#fff1b0')); } }
  }
  return g;
}

// Roadside things that rush past. Each is drawn once, big, and scaled down with distance.
const sign = (g, txt) => { g.group((s) => { s.rect(30, 40, 5, 44, hex('#5a3424')); s.rect(30, 40, 2, 44, hex('#8a5638')); }); g.group((s) => { s.poly([[4, 18], [58, 14], [62, 27], [60, 42], [5, 44], [1, 31]], hex('#6d4029')); s.poly([[6, 20], [57, 16], [59, 24], [5, 27]], hex('#94603c')); s.rect(8, 40, 4, 1, INK); }); tiny(g, txt[0], 32 - txt[0].length * 2 * 2, 21, hex('#fff0cf'), 2); tiny(g, txt[1], 32 - txt[1].length * 2 * 2, 32, hex('#ffd23f'), 2); };
const T5 = { A: [2, 5, 7, 5, 5], B: [6, 5, 6, 5, 6], C: [3, 4, 4, 4, 3], D: [6, 5, 5, 5, 6], E: [7, 4, 6, 4, 7], F: [7, 4, 6, 4, 4], G: [3, 4, 5, 5, 3], H: [5, 5, 7, 5, 5], I: [7, 2, 2, 2, 7], K: [5, 5, 6, 5, 5], L: [4, 4, 4, 4, 7], M: [5, 7, 7, 5, 5], N: [7, 5, 5, 5, 5], O: [2, 5, 5, 5, 2], P: [6, 5, 6, 4, 4], R: [6, 5, 6, 5, 5], S: [3, 4, 2, 1, 6], T: [7, 2, 2, 2, 2], U: [5, 5, 5, 5, 7], V: [5, 5, 5, 5, 2], W: [5, 5, 7, 7, 5], Y: [5, 5, 2, 2, 2], ' ': [0, 0, 0, 0, 0] };
function tiny(g, txt, x, y, c, k = 1) { let i = 0; for (const ch of txt) { (T5[ch] || T5[' ']).forEach((row, j) => { for (let b = 0; b < 3; b++) if (row & (4 >> b)) g.rect(x + (i * 4 + b) * k, y + j * k, k, k, c); }); i++; } }
const flame = (s, x, y, k, a, b, c) => { s.poly([[x - 9, y], [x - 7, y - 12 - k], [x - 3, y - 8], [x + 1, y - 22 + k * 2], [x + 5, y - 9], [x + 8, y - 14 - k], [x + 9, y]], a); s.poly([[x - 5, y], [x - 4, y - 7], [x + 1, y - 15 + k], [x + 5, y - 6], [x + 5, y]], b); s.poly([[x - 2, y], [x + 1, y - 7], [x + 3, y]], c); };
const PROPS = {
  inferno: [(g, f) => { g.group((s) => { s.rect(27, 44, 10, 40, hex('#3a2c31')); s.rect(27, 44, 3, 40, hex('#5e484c')); s.poly([[17, 34], [47, 34], [40, 48], [24, 48]], hex('#4b383d')); s.rect(17, 34, 31, 3, hex('#7a6060')); }); g.group((s) => flame(s, 32, 34, f * 3, hex('#e23c0c'), hex('#ff9a2a'), hex('#fff0a0'))); },
    (g) => sign(g, ['NO', 'MERCY']), (g) => { for (const [x, h] of [[12, 40], [26, 56], [40, 46], [52, 34]]) g.group((s) => { s.poly([[x - 7, 84], [x - 3, 84 - h * 0.7], [x + 1, 84 - h], [x + 4, 84 - h * 0.6], [x + 8, 84]], hex('#2a1a20')); s.poly([[x - 6, 84], [x - 3, 84 - h * 0.7], [x + 1, 84 - h], [x - 1, 84]], hex('#553038')); s.line(x + 2, 84, x + 1, 84 - h * 0.5, 1.6, hex('#ff7a1c')); }); }, (g) => sign(g, ['RAISE', 'BONES'])],
  neon: [(g, f) => { g.group((s) => { s.rect(30, 20, 4, 64, hex('#3a2f6b')); s.rect(12, 18, 40, 5, hex('#3a2f6b')); }); for (const x of [16, 44]) g.group((s) => { s.ellipse(x, 28, 6, 7, f ? hex('#ffffff') : hex('#6ff6ff')); s.ellipse(x, 29, 3.4, 4, hex('#ffffff')); }); }, (g) => { g.group((s) => { s.rect(12, 30, 40, 54, hex('#241a57')); s.ellipse(32, 31, 20, 16, hex('#241a57')); s.rect(12, 30, 3, 54, hex('#4a37a0')); }); tiny(g, 'PLAY', 17, 32, hex('#ff4fc0'), 2); tiny(g, 'DEAD', 17, 46, hex('#6ff6ff'), 2); g.rect(17, 60, 30, 2, hex('#ff4fc0')); }, (g) => { g.group((s) => { s.rect(16, 40, 32, 44, hex('#17113a')); s.rect(16, 40, 3, 44, hex('#4a37a0')); s.disc(32, 52, 8, hex('#0b080d')); s.disc(32, 72, 9.5, hex('#0b080d')); s.disc(32, 52, 4, hex('#ff4fc0')); s.disc(32, 72, 5, hex('#6ff6ff')); }); }],
  frost: [(g) => { g.group((s) => { for (let i = 0; i < 4; i++) s.poly([[8 + i * 5, 76 - i * 16], [56 - i * 5, 76 - i * 16], [32, 48 - i * 15]], hex(i % 2 ? '#1c4070' : '#15325c')); s.rect(29, 74, 7, 10, hex('#3b2a33')); for (let i = 0; i < 4; i++) s.poly([[14 + i * 4, 68 - i * 15], [32, 48 - i * 15], [36, 54 - i * 15], [28, 60 - i * 15]], hex('#dff0fa')); }); }, (g) => { g.group((s) => { s.rect(16, 46, 32, 38, hex('#6f87a8')); s.ellipse(32, 46, 16, 14, hex('#6f87a8')); s.rect(16, 46, 4, 38, hex('#a5bdd6')); s.ellipse(32, 35, 16, 5, hex('#f4fbff')); s.rect(12, 79, 41, 5, hex('#f4fbff')); }); tiny(g, 'RIP', 21, 50, hex('#22365c'), 2); }, (g, f) => { g.group((s) => { s.rect(30, 26, 4, 58, hex('#25324f')); s.line(32, 26, 46, 22, 3, hex('#25324f')); }); g.group((s) => { s.rect(40, 26, 12, 15, f ? hex('#fff3b8') : hex('#ffdf80')); s.poly([[38, 26], [46, 19], [54, 26]], hex('#25324f')); s.rect(45, 26, 2, 15, hex('#25324f')); }); }],
  marigold: [(g, f) => { for (const [x, h] of [[16, 22], [30, 38], [44, 28]]) { g.group((s) => { s.rect(x - 5, 84 - h, 11, h, hex('#fdf3e2')); s.rect(x + 2, 84 - h, 4, h, hex('#dcc3ae')); s.rect(x - 5, 84 - h, 3, 7, hex('#ffffff')); }); g.group((s) => { s.ellipse(x + 0.5, 78 - h - f, 3.4, 6 + f, hex('#ff9d1e')); s.ellipse(x + 0.5, 80 - h - f, 1.7, 3.4, hex('#fff1b0')); }); } }, (g) => { g.group((s) => { s.rect(30, 44, 5, 40, hex('#2f7d4a')); s.poly([[34, 66], [50, 56], [44, 70]], hex('#46a862')); s.poly([[30, 72], [14, 62], [20, 77]], hex('#46a862')); }); g.group((s) => { for (let i = 0; i < 11; i++) s.disc(32 + Math.cos(i * 0.571) * 15, 30 + Math.sin(i * 0.571) * 14, 6.4, hex(i % 2 ? '#ff7a1c' : '#ff9d1e')); s.disc(32, 30, 12, hex('#ffb52e')); s.disc(31, 28, 6, hex('#ffd84a')); s.disc(32, 30, 3, hex('#e0620c')); }); }, (g) => sign(g, ['VIVA', 'MUERTE'])],
};
export const PW = 64, PH = 86;
export function paintProps(world) { return PROPS[world].map((fn) => [0, 1].map((f) => { const g = new Px(PW, PH); fn(g, f); return g; })); }
