// Puts the whole picture together, sixty-plus times a second.

import { GL } from './gl.js';
import { Px, hex, rgb, INK } from './px.js';
import { Font } from './font.js';
import * as SK from './skeleton.js';
import { WORLDS, paintLandmark, paintSky, paintRidge, paintProps, LW, LH, PW, PH } from './worlds.js';

const K = 2.7; // runway speed: strike-line widths of depth per second
export const LANE_HEX = [['#ff1f45', '#ffc4cc', '#7a0520'], ['#f0b41c', '#ffe27a', '#8f5a08'], ['#18b8a0', '#7ff0dc', '#0a5c58'], ['#7a45e6', '#b99aff', '#3a1b8a'], ['#ff4d6d', '#ffe0e5', '#7a0c2c']];
const LC = LANE_HEX.map((l) => l.map(rgb)), WHITE = [1, 1, 1], BLACK = rgb('#0b080d'), GREY = [rgb('#5a5560'), rgb('#77717e'), rgb('#36323c')], ODC = [rgb('#8ffcff'), rgb('#ffffff'), rgb('#2590b8')], GOLD = rgb('#ffd23f');
const ICONS = [ // one emblem per lane so colour is never the only cue
  ['.###.', '##.##', '#...#', '##.##', '.###.'], ['...##', '..##.', '.####', '..##.', '.##..'], ['.###.', '#.#.#', '#####', '.###.', '.#.#.'], ['##.##', '#####', '.###.', '#####', '##.##'],
];
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), step = (v, n) => Math.floor(v * n) / n;

export class Scene {
  constructor(canvas) {
    this.gl = new GL(canvas); this.canvas = canvas; this.reduced = matchMedia('(prefers-reduced-motion: reduce)').matches; this.shakeAmt = 1;
    this.parts = []; this.pops = []; this.rings = []; this.lane = [0, 0, 0, 0, 0]; this.press = [0, 0, 0, 0, 0]; this.shake = [0, 0]; this.ab = 0; this.flash = [1, 1, 1, 0]; this.wave = [0, 0, 0, 0]; this.sat = 1; this.punch = 0; this.kick = 0; this.bolt = 0; this.energy = 0.4; this.last = 0; this.actorTick = 0;
    const sheet = new Px(4 * 8, 8); ICONS.forEach((r, i) => sheet.map(r, i * 8 + 1, 1, { '#': 0xffffffff })); this.icons = this.gl.fromPx(sheet);
    this.actors = [0, 1, 2, 3, 4].map(() => { const px = new Px(SK.SW, SK.SH); return { px, tex: this.gl.fromPx(px) }; });
    this.fingers = [0, 1, 2, 3].map((l) => [0, 0.55, 1].map((p) => this.gl.fromPx(SK.drawFinger(new Px(SK.FW, SK.FH), p, [hex(LANE_HEX[l][0]), hex(LANE_HEX[l][1])]))));
    this.fans = Array.from({ length: 8 }, (_, s) => [0, 1, 2, 3].map((f) => this.gl.fromPx(SK.drawFan(new Px(SK.CW, SK.CH), s, f))));
    this.fonts(); this.setWorld('inferno'); this.resize(); addEventListener('resize', () => this.resize());
  }
  fonts() { this.small = new Font(this.gl, 'Jersey 10', 15, { drop: 1 }); this.mid = new Font(this.gl, 'Jersey 10', 20, { drop: 2 }); this.big = new Font(this.gl, 'Jersey 10', 15, { scale: 2, drop: 3 }); this.huge = new Font(this.gl, 'Jersey 10', 15, { scale: 3, drop: 4 }); }
  resize() {
    const dpr = window.devicePixelRatio || 1, w = Math.max(200, innerWidth) * dpr, h = Math.max(200, innerHeight) * dpr, port = h > w * 1.08;
    const s = Math.max(1, Math.round(port ? Math.min(w / 220, h / 380) : Math.min(w / 460, h / 262))), W = Math.ceil(w / s), H = Math.ceil(h / s);
    if (W === this.W && H === this.H && s === this.s) return; Object.assign(this, { W, H, s, port }); this.gl.resize(W, H, s); this.canvas.style.width = (W * s) / dpr + 'px'; this.canvas.style.height = (H * s) / dpr + 'px'; this.pxScale = s / dpr;
    this.cx = Math.round(W / 2); this.hy = Math.round(H * (port ? 0.3 : 0.37)); this.sy = Math.round(H * (port ? 0.755 : 0.79)); this.rw = Math.round(port ? W * 0.405 : Math.min(W * 0.225, H * 0.42)); this.paint();
  }
  setWorld(id) { if (this.world === id) return; this.world = id; this.w = WORLDS[id]; this.C = new Float32Array(this.w.C); this.haze = this.w.C.slice(18, 21); this.ember = this.w.ember.map(rgb); this.accent = rgb(this.w.accent); this.hot = rgb(this.w.hot); if (this.W) this.paint(); this.flash = [...this.hot, 0.5]; }
  paint() {
    const g = this.gl; for (const t of [this.sky, this.ridge, ...(this.land || []), ...(this.props || []).flat()]) g.free(t);
    this.sky = g.fromPx(paintSky(this.world, this.W, this.hy + 1)); this.ridgeH = Math.round(this.hy * 0.5); this.ridge = g.fromPx(paintRidge(this.world, this.W + 12, this.ridgeH)); this.land = [0, 0.45, 1].map((o) => g.fromPx(paintLandmark(this.world, o))); this.props = paintProps(this.world).map((p) => p.map((x) => g.fromPx(x)));
  }
  laneX(l) { return ((l - 1.5) * this.rw) / 2; }
  at(X, z) { return [this.cx + X / z, this.hy + (this.sy - this.hy) / z]; }
  // Which lane a touch landed in (canvas CSS pixels).
  laneAt(px, py) { const x = px / this.pxScale, y = py / this.pxScale; if (y < this.hy) return -1; const z = (this.sy - this.hy) / Math.max(20, Math.min(y, this.sy + 14) - this.hy), l = Math.floor((((x - this.cx) * z) / this.rw + 1) * 2); return clamp(l, 0, 3); }

  // ---- feedback ------------------------------------------------------------
  hit(lane, grade, { od = false, combo = 0, off = 0, note } = {}) {
    const pw = { perfect: 1, great: 0.65, ok: 0.35 }[grade], kick = lane === 4, X = kick ? 0 : this.laneX(lane), [x, y] = this.at(X, 1), col = od ? ODC : LC[lane];
    this.press[lane] = 1; this.lane[lane] = 1; this.punch = Math.max(this.punch, 0.5 + pw * 0.5); if (kick) this.kick = 1;
    const m = this.reduced ? 0.35 : this.shakeAmt; this.shake[1] += (kick ? 2.6 : 1.1 + pw) * m; this.shake[0] += (kick ? 0 : (lane - 1.5) * 0.55) * m; if (grade === 'perfect') this.ab = Math.max(this.ab, 1.1 * m);
    this.rings.unshift({ X, a: 1, r: kick ? 30 : 8, v: kick ? 520 : 150 + pw * 190, c: grade === 'perfect' ? col[1] : col[0] }); this.rings.length = Math.min(6, this.rings.length);
    // The slab breaks: big outlined shards, then sparks.
    const n = Math.round((kick ? 16 : 9) * (0.6 + pw * 0.7));
    for (let i = 0; i < n; i++) { const a = -Math.PI * (0.12 + Math.random() * 0.76), v = 60 + Math.random() * 130 * (0.6 + pw * 0.6); this.spark(x + (Math.random() - 0.5) * (kick ? this.rw * 2 : this.rw * 0.42), y - 5, Math.cos(a) * v, Math.sin(a) * v, col[i % 3], 2 + Math.random() * 3.4, 0.35 + Math.random() * 0.4, 430, true); }
    if (pw > 0.5) for (let i = 0; i < 12 * pw; i++) { const a = Math.random() * 6.28, v = 90 + Math.random() * 150; this.spark(x, y - 6, Math.cos(a) * v, Math.sin(a) * v * 0.55 - 40, i % 2 ? WHITE : col[1], 1 + (i % 2), 0.16 + Math.random() * 0.2, 60); }
    this.pop(kick ? this.cx : x, y - (kick ? 34 : 26), { perfect: 'PERFECT', great: 'GREAT', ok: off < 0 ? 'EARLY' : 'LATE' }[grade], { perfect: GOLD, great: LC[2][1], ok: rgb('#cbbfd0') }[grade], lane, combo); void note;
  }
  miss(lane) { const [x, y] = this.at(lane === 4 ? 0 : this.laneX(lane), 0.92); this.pop(x, y - 22, 'MISS', rgb('#ff5a5f'), lane); for (let i = 0; i < 5; i++) this.spark(x, y - 3, (Math.random() - 0.5) * 60, -30 - Math.random() * 40, GREY[i % 3], 2 + Math.random() * 2, 0.4, 400, true); }
  drop(lane) { const [x, y] = this.at(this.laneX(lane), 1); this.pop(x, y - 22, 'LET GO', rgb('#cbbfd0'), lane); }
  tick(lane, od) { if (Math.random() < 0.7) { const [x, y] = this.at(this.laneX(lane), 1); this.spark(x + (Math.random() - 0.5) * 24, y - 4, (Math.random() - 0.5) * 70, -70 - Math.random() * 90, od ? ODC[0] : LC[lane][Math.random() < 0.5 ? 1 : 0], 1 + Math.random() * 2, 0.35, 160); } this.lane[lane] = Math.max(this.lane[lane], 0.75); this.press[lane] = 1; }
  pop(x, y, s, c, lane, combo) { this.pops = this.pops.filter((p) => p.lane !== lane); this.pops.push({ x, y, s, c, lane, a: 1, combo }); }
  banner(s, c = GOLD, sub = '') { this.ban = { s, c, sub, a: 1 }; }
  burst(power = 1) { this.wave = [this.cx, this.H - this.sy, power, 6]; this.flash = [...this.hot, 0.35 * power]; this.ab = 3 * power; const n = 60 * power; for (let i = 0; i < n; i++) { const s = i % 2 ? 1 : -1; this.spark(this.cx + s * (this.rw * 1.25 + Math.random() * 20), this.sy + 10, s * (20 + Math.random() * 90), -190 - Math.random() * 190, this.ember[i % 3], 2 + Math.random() * 3, 0.9 + Math.random() * 0.5, 330, i % 3 === 0); } }
  strike() { this.bolt = 1; this.boltX = this.cx + (Math.random() < 0.5 ? -1 : 1) * this.W * (0.18 + Math.random() * 0.25); this.boltS = Math.random() * 99; }
  spark(x, y, vx, vy, c, s, life, g = 300, ink = false) { if (this.parts.length > 900) this.parts.shift(); this.parts.push({ x, y, vx, vy, c, s, a: life, l: life, g, ink }); }

  // ---- drawing -------------------------------------------------------------
  slab(X, w, z, c, h, icon, a = 1) {
    const g = this.gl, zf = z - 0.075, zb = z + 0.085, [x0, y0] = this.at(X - w, zf), [x1] = this.at(X + w, zf), [x2, y2] = this.at(X + w, zb), [x3] = this.at(X - w, zb), H = Math.max(1.5, h / z), R = Math.round;
    const [a0, a1, b0, b1, yf, yb] = [R(x0), R(x1), R(x3), R(x2), R(y0), R(y2)], T = R(yf - H), U = R(yb - H), o = 1;
    if (a1 - a0 > 12) { const r = 2; g.quad(b0 - r, U - r, b1 + r, U - r, a1 + r, T, a0 - r, T, c[1], a); g.rect(a0 - r, T, a1 - a0 + 2 * r, yf - T + r, c[1], a); } // a pale rim lifts notes off any ground
    g.quad(b0 - o, U - o, b1 + o, U - o, a1 + o, T, a0 - o, T, BLACK, a); g.quad(a0 - o, T, a1 + o, T, a1 + o, yf + o, a0 - o, yf + o, BLACK, a);
    g.rect(a0, T, a1 - a0, yf - T, c[2], a); g.quad(b0, U, b1, U, a1, T, a0, T, c[0], a);
    if (T - U > 3) { const m = R(U + (T - U) * 0.3), k = (m - U) / (T - U); g.quad(b0, U, b1, U, b1 + (a1 - b1) * k, m, b0 + (a0 - b0) * k, m, c[1], a); } else g.rect(b0, U, b1 - b0, 1, c[1], a);
    g.rect(a0, T, a1 - a0, 1, c[1], a);
    if (icon != null && T - U > 3) { const s = Math.max(4, R(((T - U) * 1.05) / 5) * 5) * 1.4, sw = s * 1.9; g.sprite(this.icons, (a0 + a1 + b0 + b1) / 4 - sw / 2, (T + U) / 2 - s / 2 + 1, sw, s, { sx: icon * 8, sy: 0, sw: 7, sh: 7, c: c[2], a }); }
  }
  hold(X, w, z0, z1, c, live) {
    if (z1 <= z0) return; const g = this.gl, [x0, y0] = this.at(X, z0), [x1, y1] = this.at(X, z1), a = w / z0, b = w / z1, R = Math.round, y = R(y0 - 3 / z0), v = R(y1 - 3 / z1);
    g.quad(R(x1 - b) - 1, v - 1, R(x1 + b) + 1, v - 1, R(x0 + a) + 1, y, R(x0 - a) - 1, y, BLACK); g.quad(R(x1 - b), v, R(x1 + b), v, R(x0 + a), y, R(x0 - a), y, live ? c[1] : c[0]); g.quad(R(x1 - b * 0.4), v, R(x1 + b * 0.1), v, R(x0 + a * 0.1), y, R(x0 - a * 0.4), y, live ? WHITE : c[1]);
  }

  frame(st, now = performance.now()) {
    const dt = clamp((now - this.last) / 1000, 0, 0.05); this.last = now; const g = this.gl, { W, H, cx, hy, sy, rw } = this, t = st.t ?? now / 1000, bp = st.beat ?? t * 2, bf = bp - Math.floor(bp), pulse = Math.max(0, 1 - bf * 2.2), [low, , high] = st.level || [0, 0, 0];
    this.energy += ((st.energy ?? 0.45) - this.energy) * dt * 1.6; const E = this.energy, tick = Math.floor(now / 83), tw = now / 1000;
    for (let i = 0; i < 5; i++) { this.lane[i] = Math.max(st.down?.[i] ? 0.6 : 0, this.lane[i] - dt * 4.5); this.press[i] = st.down?.[i] ? 1 : Math.max(0, this.press[i] - dt * 9); }
    this.kick = Math.max(0, this.kick - dt * 5); this.punch = Math.max(0, this.punch - dt * 6); this.ab = Math.max(0, this.ab - dt * 9); this.flash[3] = Math.max(0, this.flash[3] - dt * 2.6); this.sat += ((st.fallen ? 0.25 : 1) - this.sat) * dt * 6;
    this.shake = this.shake.map((v) => { v *= Math.exp(-dt * 17); return Math.abs(v) < 0.05 ? 0 : v; }); if (this.wave[2] > 0) { this.wave[3] += dt * 420; this.wave[2] = Math.max(0, this.wave[2] - dt * 1.5); }
    if (Math.floor(bp) !== this.lastBeat) { this.lastBeat = Math.floor(bp); if (st.playing && E > 0.8 && this.world === 'inferno' && this.lastBeat % 8 === 0) this.strike(); }

    g.begin(this.haze); g.sprite(this.sky, 0, 0);
    this.skyFx(E, pulse, low, high, tw, bp);
    const awake = E > 0.72 ? (pulse > 0.35 ? 2 : 1) : E > 0.5 && pulse > 0.5 ? 1 : 0, bob = Math.round(pulse * low * 5 * (0.4 + E));
    const ly = this.world === 'frost' || this.world === 'neon' ? hy - LH + 6 - Math.round(E * 8) : hy - LH + 9 - bob; g.sprite(this.land[awake], cx - LW / 2, Math.max(this.port ? 16 : -14, ly));
    if (this.bolt > 0) this.drawBolt(dt);
    g.sprite(this.ridge, -6, hy - this.ridgeH);
    const flat = new Float32Array(24), rc = new Float32Array(18); this.rings = this.rings.filter((r) => (r.a -= dt * 2.7) > 0).slice(0, 6); this.rings.forEach((r, i) => { r.r += r.v * dt; flat.set([r.X, 0, r.a, r.r], i * 4); rc.set(r.c, i * 3); });
    const pc = new Float32Array(LC.slice(0, 4).flatMap((c) => c[0])), move = st.playing || st.scroll ? t : tw * 0.5;
    g.ground({ hy, sy, cx, rw, travel: (move * K * 3) % 6000, beat: pulse, low, energy: E, time: tw, od: st.od ? 1 : 0, kick: this.kick, kind: this.w.kind, lane: new Float32Array(this.lane.slice(0, 4)), C: this.C, ring: flat, ringC: rc, laneC: pc });
    this.roadside(move, tick);
    this.band(st, tick, bp, E, now);
    if (st.notes) this.notes(st, t, tw);
    if (!st.menu) this.strikeLine(st, pulse);
    this.crowd(E, bp, st);
    this.particles(dt, E, st);
    if (st.hud) this.hud(st, dt, pulse);
    const sh = [Math.round(this.shake[0]), Math.round(this.shake[1])], glow = 1 + pulse * 0.05 * E + (st.od ? 0.07 : 0), dim = st.menu === 'title' ? 0.95 : st.menu ? 0.5 : 0.86 + E * 0.18;
    g.present({ shake: sh, ab: this.ab, sat: this.sat, scan: 0.09, flash: this.flash.map((v, i) => (i === 3 ? step(v, 8) : v)), wave: this.wave, grade: st.od ? [glow * 0.92, glow * 1.02, glow * 1.12] : [glow * dim, glow * dim, glow * dim] });
  }
  skyFx(E, pulse, low, high, tw, bp) {
    const g = this.gl, { W, cx, hy } = this;
    if (this.world === 'frost') { const k = Math.floor(tw * 9) / 9; for (let x = 0; x < W; x += 4) { const u = x / W, a = Math.sin(u * 7 + k * 0.5) * 9 + Math.sin(u * 17 - k * 0.7) * 5, h = 16 + 26 * E + Math.sin(u * 23 + k * 1.3) * 9 + high * 26; const y = hy * 0.26 + a; g.rect(x, y, 4, h * 0.35, rgb('#5ff0c0'), 0.34 + E * 0.25, true); g.rect(x, y + h * 0.35, 4, h * 0.4, rgb('#38b8d8'), 0.2 + E * 0.15, true); g.rect(x, y + h * 0.75, 4, h * 0.3, rgb('#7a5ce0'), 0.14 + E * 0.1, true); } }
    const n = E > 0.45 && (this.world === 'neon' || this.world === 'inferno' || this.world === 'marigold') ? 6 : 0;
    for (let i = 0; i < n; i++) { const s = i % 2 ? 1 : -1, k = Math.floor(bp * 2 + i) / 2, a = s * (0.25 + 0.38 * Math.abs(Math.sin(k * 0.7 + i * 1.7))), x = cx + s * (50 + i * W * 0.07), L = hy * 1.5; g.quad(x - 1, hy, x + 1, hy, x + Math.sin(a) * L + 15, hy - Math.cos(a) * L, x + Math.sin(a) * L - 15, hy - Math.cos(a) * L, i % 3 ? this.accent : this.hot, (0.05 + 0.13 * pulse) * E, true); }
    if (this.world === 'marigold') { const cols = ['#e4264f', '#1fb8a6', '#ffd84a', '#ff7a1c', '#8b5cf6']; for (const [row, y0] of [[0, 14], [1, 32]]) { for (let x = -8, i = row; x < W + 10; x += 17, i++) { const sag = Math.sin((((x + row * 40) % 170) / 170) * Math.PI) * 11, y = y0 + sag + Math.round(Math.sin(tw * 2 + i) * 1 + pulse * E * 2), c = rgb(cols[(i * 3 + row) % 5]); g.rect(x - 1, y - 1, 15, 15, BLACK); g.rect(x, y, 13, 12, c); for (let q = 0; q < 13; q += 4) g.rect(x + q, y + 12, 2, 2, c); g.rect(x + 3, y + 3, 3, 3, BLACK, 0.55); g.rect(x + 8, y + 3, 3, 3, BLACK, 0.55); g.rect(x + 5, y + 8, 4, 2, BLACK, 0.55); } } }
  }
  drawBolt(dt) { this.bolt -= dt * 3.4; const on = this.bolt > 0.6 || (this.bolt > 0.2 && this.bolt < 0.4); if (this.bolt > 0.9) this.flash = [1, 0.85, 0.7, 0.3]; if (!on) return; let x = this.boltX, y = 0, s = this.boltS; const r = () => { s = (s * 16807 + 7) % 2147483647; return (Math.floor(s) % 997) / 997; }; this.boltS = Math.floor(this.boltS) + 1; s = this.boltS; while (y < this.hy) { const nx = x + (r() - 0.5) * 26, ny = y + 9 + r() * 9; for (const [w, c] of [[5, this.accent], [2, WHITE]]) this.gl.quad(x - w / 2, y, x + w / 2, y, nx + w / 2, ny, nx - w / 2, ny, c); x = nx; y = ny; } }
  roadside(t, tick) {
    const g = this.gl, gap = 1.7, base = t * K; for (let i = 8; i >= 0; i--) for (const s of [-1, 1]) { const k = Math.floor(base / gap) + i + 1, z = 1 + k * gap - base; if (z < 1 || z > 13) continue; const q0 = k + 1000, p = this.props[(q0 * 7 + (s > 0 ? 3 : 0)) % this.props.length]; const X = s * this.rw * (2.75 + ((q0 * 13) % 5) * 0.16), [x, y] = this.at(X, z), q = 1.5 / z; if (x < -60 || x > this.W + 60) continue; g.sprite(p[(tick + q0) % 3 ? 0 : 1], x - (PW * q) / 2, y - PH * q, PW * q, PH * q, { a: z > 11 ? 0.5 : 1 }); }
  }
  spots() { const { W, H, cx, hy, sy, rw } = this; if (this.port) return [[cx - W * 0.335, hy + 46], [cx + W * 0.335, hy + 46]]; const y = Math.round(sy - 12), half = (rw * 1.13 * (y - hy)) / (sy - hy), a = half + 47, b = Math.min(W / 2 - 40, a + 84); return [[cx - a, y], [cx + a, y], [cx - b, y - 15], [cx + b, y - 15]].filter((s) => Math.abs(s[0] - cx) < W / 2 - 14 || H > W); }
  band(st, tick, bp, E, now) {
    if (!st.band?.length) return; const g = this.gl, spots = st.spots || this.spots(), i0 = this.actorTick++ % 5;
    st.band.slice(0, 5).forEach((m, i) => { const a = this.actors[i]; if (i === i0 || a.key !== m.part + !!m.down + m.id) { a.key = m.part + !!m.down + m.id; const hit = clamp(1 - (now - (m.hitAt || -1e4)) / 190); SK.drawSkeleton(a.px, m.part, { t: Math.floor(bp * 6) / 6, hit, lane: m.lane ?? 1, sing: clamp(m.sing ?? 0), down: m.down, od: m.od, energy: m.idle ? 0.15 : E, hits: m.hits, revive: m.revive }, this.w.eye); g.update(a.tex, a.px); } });
    [...st.band.keys()].filter((i) => spots[i]).sort((a, b) => spots[a][1] - spots[b][1]).forEach((i) => {
      const m = st.band[i], [x, y] = spots[i], sh = Math.round(30); g.quad(x - sh, y - 2, x + sh, y - 2, x + sh + 6, y + 4, x - sh - 6, y + 4, BLACK, 0.45);
      if (m.od) for (let k = 0; k < 2; k++) this.spark(x + (Math.random() - 0.5) * 60, y, 0, -60 - Math.random() * 60, ODC[k], 2, 0.5, -40);
      g.sprite(this.actors[i].tex, x - SK.SW / 2, y - SK.SH + 2, SK.SW, SK.SH, { c: m.ghost && st.hud ? [0.82, 0.8, 0.88] : WHITE });
      if (m.name) { this.small.draw(m.name, x, y + 5, { align: 0.5, c: m.color || WHITE }); if (m.combo >= 10) this.small.draw(m.combo + 'x', x, y - SK.SH - 6, { align: 0.5, c: GOLD }); }
      if (m.emote) this.bubble(x + 26, y - SK.SH + 8, m.emote);
    });
  }
  bubble(x, y, s) { const g = this.gl, w = this.small.width(s) + 9; x = clamp(x, 2, this.W - w - 2); g.rect(x - 1, y - 1, w + 2, 17, BLACK); g.rect(x, y, w, 15, WHITE); g.quad(x + 4, y + 15, x + 11, y + 15, x + 2, y + 21, x + 2, y + 21, WHITE); this.small.draw(s, x + 5, y + 4, { c: rgb('#e4264f') }); }
  crowd(E, bp, st) {
    if (this.port && st.hud) return; const { W, H, cx, hy, sy, rw } = this, half = (rw * 1.13 * (H - hy)) / (sy - hy), n = Math.ceil((W / 2 - half) / 21) + 1; if (st.menu) return;
    for (const s of [-1, 1]) for (let i = 0; i < n; i++) { const x = cx + s * (half + 20 + i * 21), k = i * 5 + (s > 0 ? 2 : 0), bq = bp + 64, ph = (bq + (k % 3) * 0.12) % 1, jump = E > 0.4 ? Math.floor(ph * 4) : Math.floor(bq + k) % 2; this.gl.sprite(this.fans[k % 8][jump], x - SK.CW / 2, H - 31 + (i % 2) * 5 + Math.round((1 - E) * 9), SK.CW, SK.CH, { flip: s > 0, c: [0.72, 0.68, 0.78] }); }
  }
  notes(st, t, tw) {
    const { rw } = this, w = rw * 0.215, zz = (n) => 1 + (n - t) * K, vis = st.notes, far = 9.2, blink = Math.floor(tw * 10) % 2; let i = st.from || 0; const list = []; for (; i < vis.length; i++) { const n = vis[i]; const z = zz(n.t); if (z > far) break; if (n.state === 'done' || n.state === 'skip') continue; if (n.state !== 'hold' && zz(n.t + n.dur) < 0.55) continue; list.push(n); }
    const col = (n) => (n.state === 'miss' || n.state === 'dropped' ? GREY : st.od || (n.od && blink) ? [ODC[0], WHITE, n.lane === 4 ? ODC[2] : LC[n.lane][0]] : n.od ? [LC[n.lane][1], WHITE, LC[n.lane][0]] : LC[n.lane]);
    for (let k = list.length - 1; k >= 0; k--) { const n = list[k]; if (!n.dur) continue; const s = n.state === 'hold' ? 1 : n.state === 'dropped' ? zz(n.droppedAt) : zz(n.t); this.hold(this.laneX(n.lane), rw * 0.085, Math.max(0.56, s), Math.min(far, zz(n.t + n.dur)), col(n), n.state === 'hold' && blink); }
    for (let k = list.length - 1; k >= 0; k--) { const n = list[k], z = zz(n.t); if (n.state === 'hit' || n.state === 'hold' || n.state === 'dropped' || z < 0.58) continue; const c = col(n); if (n.lane === 4) this.slab(0, rw * 0.97, z, c, 5, null); else this.slab(this.laneX(n.lane), w, z, c, 9, n.lane); }
  }
  strikeLine(st, pulse) {
    const g = this.gl, { rw } = this;
    for (let l = 0; l < 4; l++) { const X = this.laneX(l), p = this.press[l], c = LC[l], w = rw * 0.225, [x0, y0] = this.at(X - w, 0.9), [x1] = this.at(X + w, 0.9), [x2, y1] = this.at(X + w, 1.11), [x3] = this.at(X - w, 1.11), R = Math.round, th = 2;
      const e = [R(x0), R(y0), R(x1), R(x2), R(y1), R(x3)], k = p > 0.3 ? c[1] : c[0]; g.quad(e[5] - 1, e[4] - 1, e[3] + 1, e[4] - 1, e[2] + 1, e[1] + 1, e[0] - 1, e[1] + 1, BLACK, 0.85); if (p > 0) g.quad(e[5] + 2, e[4] + 2, e[3] - 2, e[4] + 2, e[2] - 2, e[1] - 2, e[0] + 2, e[1] - 2, c[0], step(p, 4)); 
      g.rect(e[5], e[4], e[3] - e[5], th - 1 + (pulse > 0.6 ? 1 : 0), k); g.rect(e[0], e[1] - th, e[2] - e[0], th, k); g.quad(e[5], e[4], e[5] + th, e[4], e[0] + th, e[1], e[0], e[1], k); g.quad(e[3] - th, e[4], e[3], e[4], e[2], e[1], e[2] - th, e[1], k); if (p < 0.5) g.sprite(this.icons, (e[0] + e[2]) / 2 - 7, (e[1] + e[4]) / 2 - 3, 14, 7, { sx: l * 8, sw: 7, sh: 7, c: c[2] }); }
    for (let l = 0; l < 4; l++) { const f = this.press[l], [x] = this.at(this.laneX(l), 0.84); g.sprite(this.fingers[l][f > 0.75 ? 2 : f > 0.2 ? 1 : 0], x - SK.FW / 2, this.sy + (this.port ? 13 : 9), SK.FW, SK.FH); if (st.keys && !this.port && t0(st)) this.small.draw(st.keys[l], x, this.H - 13, { align: 0.5, c: LC[l][1] }); }
    if (st.voice != null) { const [x, y] = this.at(this.laneX(st.voice), 1.25); g.rect(x - 5, y - 5, 10, 10, BLACK); g.rect(x - 4, y - 4, 8, 8, WHITE); g.rect(x - 2, y - 2, 4, 4, LC[Math.round(st.voice)]?.[0] || GOLD); }
  }
  particles(dt, E, st) {
    const g = this.gl, rise = this.w.rise; if (Math.random() < (0.25 + E * 0.7) * (rise < 0 ? 1 : 1.3)) { const c = this.ember[(Math.random() * 3) | 0], up = rise < 0; this.spark(Math.random() * this.W, up ? this.H * (0.5 + Math.random() * 0.5) : -4, (Math.random() - 0.5) * 24, up ? -20 - Math.random() * 40 : 26 * rise + Math.random() * 26, c, 1 + Math.random() * 1.7, up ? 2.4 : 5, up ? -12 : 2); }
    const out = []; for (const p of this.parts) { p.a -= dt; if (p.a <= 0) continue; p.vy += p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; if (p.y > this.H + 8) continue; const s = Math.max(1, Math.round(p.s * Math.min(1, (p.a / p.l) * 1.8))); if (p.ink && s > 1) g.rect(p.x - 1, p.y - 1, s + 2, s + 2, BLACK); g.rect(p.x, p.y, s, s, p.c); out.push(p); } this.parts = out; void st;
    this.pops = this.pops.filter((p) => (p.a -= dt * 2.3) > 0); for (const p of this.pops) { const age = 1 - p.a, k = age < 0.07 ? 1.5 : 1; this.mid.draw(p.s, p.x, p.y - Math.min(9, age * 46), { align: 0.5, c: p.c, k, a: p.a < 0.2 ? 0.5 : 1 }); }
  }
  hud(st, dt, pulse) {
    const g = this.gl, { W, H, cx, sy, rw, hy } = this, h = st.hud, P = this.port, R = Math.round;
    // Song progress, a segmented bar like an old arcade cabinet.
    const bw = P ? W - 16 : Math.min(200, W * 0.42), bx = R(cx - bw / 2), n = Math.floor(bw / 5), on = Math.floor(h.progress * n); g.rect(bx - 2, 5, n * 5 + 3, 8, BLACK); for (let i = 0; i < n; i++) g.rect(bx + i * 5, 7, 4, 4, i < on ? (i > n * 0.66 ? this.hot : this.accent) : [0.18, 0.14, 0.2]);
    this.shown = (this.shown ?? 0) + (h.score - (this.shown ?? 0)) * Math.min(1, dt * 14); if (h.score < this.shown - 1) this.shown = h.score;
    this.mid.draw(String(R(this.shown)).padStart(6, '0'), P ? 9 : 9, P ? 18 : 9, { c: WHITE }); for (let i = 0; i < 5; i++) { const x = 10 + i * 10, y = P ? 38 : 29; const c = i < h.stars ? (h.stars > 5 ? ODC[0] : GOLD) : [0.25, 0.2, 0.28]; g.rect(x - 1, y, 9, 5, BLACK); g.rect(x + 2, y - 3, 3, 11, BLACK); g.rect(x, y + 1, 7, 3, c); g.rect(x + 3, y - 2, 1, 9, c); g.rect(x + 2, y - 1, 3, 6, c); }
    // Combo: grows a size at every tier.
    if (h.combo > 4) { const k = 1 + this.punch * 0.18, F = h.combo >= 50 && !P ? this.huge : this.big, x = P ? W - 10 : R(cx - rw * 1.13 - 26), y = P ? 18 : sy - 26, al = 1; F.draw(h.combo, x, y - (P ? 0 : F.cap * (k - 1)), { align: al, k, c: st.od ? ODC[0] : h.combo >= 100 ? GOLD : WHITE }); this.small.draw(h.mult + 'x' + (P ? '' : ' COMBO'), x, y + F.cap + 7, { align: al, c: st.od ? ODC[0] : [GOLD, LC[0][1], LC[2][1], LC[3][1]][Math.min(3, Math.floor(h.mult) - 1)] }); }
    // Overdrive on the left edge, life on the right.
    const mh = P ? 84 : 70, my = sy - mh + (P ? 6 : 2), off = R(rw * 1.13 + (P ? 5 : 8)); const bar = (x, v, c, hot, label) => { g.rect(x - 1, my - 1, 9, mh + 2, BLACK); g.rect(x, my, 7, mh, [0.16, 0.12, 0.18]); const m = Math.round((mh * v) / 4) * 4; for (let y = 0; y < m; y += 4) g.rect(x + 1, my + mh - y - 4, 5, 3, hot ? WHITE : c); this.small.draw(label, clamp(x + 3, this.small.width(label) / 2 + 3, W - this.small.width(label) / 2 - 3), my - 14, { align: 0.5, c }); };
    const ready = h.charge >= 0.3 && !st.od, fl = Math.floor(performance.now() / 160) % 2; bar(P ? 3 : cx - off - 8, st.od ? h.odLeft : h.charge, ODC[0], ready && fl, 'OD'); bar(P ? W - 10 : cx + off + 1, h.life, h.life < 0.3 ? rgb('#ff5a5f') : rgb('#8ee36b'), h.life < 0.3 && fl, 'LIFE');
    if (ready && fl) this.small.draw(P ? 'TAP TOP FOR OVERDRIVE' : h.odKey, cx, P ? hy + 6 : sy + 1 - 82 * 0 - (sy - hy) * 0.72, { align: 0.5, c: ODC[0] });
    if (h.fell) { this.big.draw('DOWN', cx, hy + 28, { align: 0.5, c: rgb('#ff5a5f') }); this.small.draw('KEEP HITTING NOTES TO RISE', cx, hy + 56, { align: 0.5 }); const q = 90; g.rect(cx - q / 2 - 1, hy + 70, q + 2, 7, BLACK); g.rect(cx - q / 2, hy + 71, R(q * clamp(h.revive)), 5, rgb('#8ee36b')); }
    (h.players || []).slice(0, 8).forEach((p, i) => { const y = (P ? 52 : 8) + i * 12, x = P ? 9 : W - 9, al = P ? 0 : 1; this.small.draw(p.me ? `${p.name} ${p.score}` : `${p.name} ${p.score}`, x, y, { align: al, c: p.down ? GREY[1] : p.color }); });
    if (h.count) { const k = 1 + Math.max(0, h.count.f - 0.6) * 1.4; this.huge.draw(h.count.n, cx, H * 0.4, { align: 0.5, k, c: GOLD }); }
    if (this.ban) { const b = this.ban; b.a -= dt * 0.75; if (b.a <= 0) this.ban = null; else { const inn = clamp((1 - b.a) * 12), k = 1.6 - 0.6 * inn, F = b.s.length < (P ? 12 : 16) ? this.big : this.mid, y = Math.round(hy * (P ? 0.56 : 0.5)); // up in the sky, never over the notes
 if (b.a > 0.15 || fl) { F.draw(b.s, cx, y, { align: 0.5, c: b.c, k }); if (b.sub) this.small.draw(b.sub, cx, y + F.cap + 10, { align: 0.5 }); } } } void pulse; void INK;
  }
}
const t0 = (st) => (st.t ?? 0) < 12;
