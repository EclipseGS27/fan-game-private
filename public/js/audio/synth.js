// Pure-JS instruments. Every built-in song is rendered from note events to one
// mono stem per part, so the game can mute exactly what a player misses.
// No Web Audio here: this runs in workers and in Node tests.

const TAU = Math.PI * 2;
export const mtof = (m) => 440 * 2 ** ((m - 69) / 12);

function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

class Biquad {
  constructor(type, f, q, sr, gain = 0) {
    this.x1 = this.x2 = this.y1 = this.y2 = 0;
    this.set(type, f, q, sr, gain);
  }
  set(type, f, q, sr, gain = 0) {
    const w = (TAU * Math.min(f, sr * 0.45)) / sr, c = Math.cos(w), al = Math.sin(w) / (2 * q);
    let b0, b1, b2, a0 = 1 + al, a1 = -2 * c, a2 = 1 - al;
    if (type === 'lp') { b1 = 1 - c; b0 = b2 = b1 / 2; }
    else if (type === 'hp') { b1 = -(1 + c); b0 = b2 = -b1 / 2; }
    else if (type === 'bp') { b0 = al; b1 = 0; b2 = -al; }
    else { // peaking
      const A = 10 ** (gain / 40);
      b0 = 1 + al * A; b1 = a1; b2 = 1 - al * A; a0 = 1 + al / A; a2 = 1 - al / A;
    }
    this.b0 = b0 / a0; this.b1 = b1 / a0; this.b2 = b2 / a0; this.a1 = a1 / a0; this.a2 = a2 / a0;
  }
  run(x) {
    const y = this.b0 * x + this.b1 * this.x1 + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2;
    this.x2 = this.x1; this.x1 = x; this.y2 = this.y1; this.y1 = y;
    return y;
  }
}
const filterAll = (buf, ...fs) => {
  for (let i = 0; i < buf.length; i++) { let v = buf[i]; for (const f of fs) v = f.run(v); buf[i] = v; }
};

// Karplus-Strong string: a plucked delay line, the basis of guitar and bass.
function pluck(out, start, dur, freq, vel, sr, { damp = 0.5, decay = 0.996, bright = 0.6, rnd, release = 0.05 }) {
  const period = sr / freq - damp, N = Math.floor(period), frac = period - N;
  const line = new Float32Array(N + 1);
  let lp = 0;
  for (let i = 0; i <= N; i++) { lp += (rnd() * 2 - 1 - lp) * bright; line[i] = lp; }
  // Comb out the pick position for a less synthetic attack.
  const pick = Math.max(1, Math.floor(N * 0.17));
  for (let i = N; i >= pick; i--) line[i] -= line[i - pick] * 0.7;
  let mean = 0; for (const v of line) mean += v; mean /= N + 1;
  let peak = 1e-6; for (let i = 0; i <= N; i++) { line[i] -= mean; peak = Math.max(peak, Math.abs(line[i])); }
  const g = vel / peak, L = N + 1, relN = release * sr, n = Math.floor(dur * sr + relN * 3);
  let p = 0, prev = 0;
  for (let i = 0; i < n && start + i < out.length; i++) {
    const a = line[p], b = line[(p + 1) % L];
    const s = a * (1 - frac) + b * frac;
    const y = (s * (1 - damp) + prev * damp) * decay;
    prev = s;
    line[p] = y;
    p = (p + 1) % L;
    const rel = i - dur * sr;
    const env = rel > 0 ? Math.exp(-rel / relN) : Math.min(1, i / 24);
    if (start + i >= 0) out[start + i] += y * g * env;
  }
}

function guitar(events, len, sr, kit) {
  const out = new Float32Array(len), rnd = rng(11);
  const drive = kit.drive ?? 0;
  for (const e of events) {
    const st = Math.floor(e.t * sr);
    e.notes.forEach((m, k) => {
      const strum = drive ? 0.002 : 0.009;
      const o = { rnd, damp: e.mute ? 0.5 : 0.32, decay: e.mute ? 0.955 : 0.9985, bright: drive ? 0.75 : 0.5, release: e.mute ? 0.02 : 0.045 };
      const f = mtof(m);
      pluck(out, st + Math.floor(k * strum * sr), e.dur, f, e.vel * 0.5, sr, o);
      if (drive) pluck(out, st + Math.floor((k * strum + 0.007) * sr), e.dur, f * 1.0035, e.vel * 0.4, sr, o);
    });
  }
  if (drive) {
    filterAll(out, new Biquad('hp', 110, 0.7, sr), new Biquad('pk', 850, 0.8, sr, 6));
    for (let i = 0; i < len; i++) { const x = out[i] * drive; out[i] = Math.tanh(x + 0.12 * x * x) * 0.55; }
    filterAll(out, new Biquad('hp', 85, 0.7, sr), new Biquad('pk', 2600, 1, sr, 4), new Biquad('lp', 4800, 0.75, sr), new Biquad('lp', 6200, 0.7, sr));
  } else filterAll(out, new Biquad('hp', 130, 0.7, sr), new Biquad('pk', 2400, 0.8, sr, 5));
  return out;
}

function bass(events, len, sr, kit) {
  const out = new Float32Array(len), rnd = rng(23);
  for (const e of events) {
    const f = mtof(e.notes[0]), st = Math.floor(e.t * sr);
    if (kit.synthBass) {
      const lp = new Biquad('lp', 200, 1.6, sr), n = Math.floor((e.dur + 0.06) * sr);
      let a = 0, b = 0.3;
      for (let i = 0; i < n && st + i < len; i++) {
        a += f / sr; b += (f * 1.006) / sr;
        if (i % 32 === 0) lp.set('lp', 160 + 1900 * e.vel * Math.exp(-i / sr / 0.11), 1.8, sr);
        const env = Math.min(1, i / 60) * (i > e.dur * sr ? Math.exp(-(i - e.dur * sr) / (0.015 * sr)) : 1);
        out[st + i] += (lp.run(((a % 1) + (b % 1) - 1) * 0.6) + Math.sin(TAU * a) * 0.4) * env * e.vel * 0.7;
      }
    } else {
      pluck(out, st, e.dur, f, e.vel * 0.75, sr, { rnd, damp: 0.45, decay: 0.9975, bright: 0.35, release: 0.04 });
      const n = Math.floor((e.dur + 0.08) * sr);
      for (let i = 0; i < n && st + i < len; i++) {
        const t = i / sr, env = Math.min(1, i / 90) * Math.exp(-t * 1.6) * (t > e.dur ? Math.exp(-(t - e.dur) / 0.02) : 1);
        out[st + i] += Math.sin(TAU * f * t) * env * e.vel * 0.42;
      }
    }
  }
  const dr = kit.bassDrive ?? 1.3;
  for (let i = 0; i < len; i++) out[i] = Math.tanh(out[i] * dr) * 0.75;
  filterAll(out, new Biquad('hp', 32, 0.7, sr), new Biquad('pk', 750, 1, sr, 3), new Biquad('lp', 3800, 0.7, sr));
  return out;
}

function piano(events, len, sr, kit) {
  const out = new Float32Array(len), rnd = rng(37);
  for (const e of events) {
    const st = Math.floor(e.t * sr);
    for (const m of e.notes) {
      const f = mtof(m), body = 2.6 * 2 ** ((60 - m) / 22);
      if (kit.keys === 'synth') {
        const n = Math.floor((e.dur + 0.35) * sr), lp = new Biquad('lp', 2000, 1.2, sr);
        let a = rnd(), b = rnd(), c = rnd();
        for (let i = 0; i < n && st + i < len; i++) {
          const t = i / sr;
          a += f / sr; b += (f * 1.007) / sr; c += (f * 0.994) / sr;
          if (i % 64 === 0) lp.set('lp', 500 + 4200 * e.vel * Math.exp(-t / 0.22), 1.3, sr);
          const env = Math.min(1, i / 80) * Math.exp(-t * 1.5) * (t > e.dur ? Math.exp(-(t - e.dur) / 0.12) : 1);
          out[st + i] += lp.run((a % 1) + (b % 1) + (c % 1) - 1.5) * env * e.vel * 0.2;
        }
        continue;
      }
      const n = Math.floor(Math.min(e.dur + 0.4, body * 2) * sr);
      const P = Math.min(9, Math.floor((sr * 0.42) / f));
      for (let p = 1; p <= P; p++) {
        const pf = f * p * Math.sqrt(1 + 0.0004 * p * p);
        const w = (TAU * pf) / sr, k = 2 * Math.cos(w), ph = rnd() * 0.4;
        let s1 = Math.sin(ph - w), s2 = Math.sin(ph - 2 * w);
        const amp = (e.vel * 0.24 * (0.35 + 0.65 * e.vel) ** (p * 0.35)) / p ** 1.15;
        const d = Math.exp(-1 / (sr * (body / (1 + 0.55 * (p - 1))))), rd = Math.exp(-1 / (0.09 * sr)), hold = e.dur * sr;
        let env = amp;
        for (let i = 0; i < n && st + i < len; i++) {
          const s = k * s1 - s2; s2 = s1; s1 = s;
          env *= i > hold ? d * rd : d;
          out[st + i] += s * env * (i < 40 ? i / 40 : 1);
        }
      }
      let h = 0;
      for (let i = 0; i < 0.02 * sr && st + i < len; i++) { h += (rnd() * 2 - 1 - h) * 0.25; out[st + i] += h * e.vel * 0.12 * (1 - i / (0.02 * sr)); }
    }
  }
  return out;
}

const VOWELS = { // formant frequency, gain, Q
  a: [[730, 1, 7], [1150, 0.55, 9], [2500, 0.3, 11], [3400, 0.18, 12]],
  o: [[480, 1, 7], [850, 0.5, 9], [2450, 0.14, 11], [3300, 0.1, 12]],
  e: [[480, 1, 7], [1800, 0.5, 10], [2550, 0.35, 11], [3500, 0.18, 12]],
  i: [[320, 1, 7], [2150, 0.45, 11], [2900, 0.35, 12], [3600, 0.18, 12]],
  u: [[350, 1, 6], [720, 0.4, 9], [2300, 0.08, 11], [3200, 0.06, 12]],
};
function vocals(events, len, sr, kit) {
  const out = new Float32Array(len), rnd = rng(53);
  const voices = [[0, 1], [0.07, 0.5], [-0.08, 0.5]];
  for (const [det, amp] of voices) {
    const bq = [0, 1, 2, 3].map(() => new Biquad('bp', 1000, 8, sr));
    let cur = VOWELS.a.map((f) => f.slice()), f = 200, ph = rnd(), env = 0, ei = 0, noise = 0, held = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      while (ei < events.length && events[ei].t + events[ei].dur < t) ei++;
      const e = events[ei], on = e && t >= e.t;
      if (on) {
        const target = mtof(e.notes[0] + det);
        if (env < 0.03) f = target * 0.94;
        f += (target - f) * (1 - Math.exp(-1 / (0.022 * sr)));
        held = t - e.t;
      }
      const goal = on ? e.vel * (t > e.t + e.dur - 0.05 ? 0.35 : 1) : 0;
      env += (goal - env) * (1 - Math.exp(-1 / ((goal > env ? 0.018 : 0.05) * sr)));
      if (env < 0.001 && !on) { ph += f / sr; continue; }
      if (i % 48 === 0) {
        const tv = VOWELS[(on && e.vowel) || 'a'];
        for (let k = 0; k < 4; k++) {
          for (let z = 0; z < 3; z++) cur[k][z] += (tv[k][z] - cur[k][z]) * 0.035;
          bq[k].set('bp', cur[k][0], cur[k][2], sr);
        }
      }
      const vib = Math.min(1, Math.max(0, held - 0.18) * 4) * 0.011;
      ph += (f * (1 + vib * Math.sin(TAU * 5.4 * t + det * 9))) / sr;
      const p = ph % 1;
      // Rounded glottal pulse plus a little breath.
      const src = (p < 0.55 ? Math.sin((Math.PI * p) / 0.55) ** 2 * (1 + p) : 0) - 0.42 + (2 * p - 1) * 0.45;
      noise += (rnd() * 2 - 1 - noise) * 0.6;
      const x = src + noise * 0.1;
      let y = x * 0.03;
      for (let k = 0; k < 4; k++) y += bq[k].run(x) * cur[k][1];
      out[i] += y * env * amp;
    }
  }
  const dr = kit.voxDrive ?? 1.4;
  for (let i = 0; i < len; i++) out[i] = Math.tanh(out[i] * dr) * 0.62;
  filterAll(out, new Biquad('hp', 140, 0.7, sr), new Biquad('pk', 3000, 0.8, sr, 4));
  return out;
}

function drums(events, len, sr, kit) {
  const out = new Float32Array(len), rnd = rng(71), heavy = kit.heavy ?? 0.5;
  const put = (st, i, v) => { if (st + i < len) out[st + i] += v; };
  for (const e of events) {
    const st = Math.floor(e.t * sr), v = e.vel;
    if (e.drum === 'kick') {
      let ph = 0; const D = 0.3 - heavy * 0.1;
      for (let i = 0; i < D * 1.6 * sr; i++) {
        const t = i / sr, f = 46 + 130 * Math.exp(-t / 0.022) + 300 * heavy * Math.exp(-t / 0.004);
        ph += f / sr;
        put(st, i, (Math.tanh(Math.sin(TAU * ph) * 1.8) * Math.exp(-t / (D * 0.42)) + (rnd() - 0.5) * (0.5 + heavy) * Math.exp(-t / 0.004)) * v * 0.85);
      }
    } else if (e.drum === 'snare') {
      const hp = new Biquad('hp', 1100, 0.7, sr), bp = new Biquad('pk', 4200, 0.8, sr, 5);
      for (let i = 0; i < 0.32 * sr; i++) {
        const t = i / sr;
        const tone = (Math.sin(TAU * (188 * t + 1.6 * (1 - Math.exp(-t / 0.012)))) * 0.75 + Math.sin(TAU * 331 * t) * 0.3) * Math.exp(-t / 0.06);
        put(st, i, (tone + bp.run(hp.run(rnd() * 2 - 1)) * 0.55 * (Math.exp(-t / 0.075) + 0.25 * Math.exp(-t / 0.013))) * v * 0.62);
      }
    } else if (e.drum === 'tom') {
      const base = mtof(e.notes?.[0] ?? 45); let ph = 0;
      for (let i = 0; i < 0.4 * sr; i++) {
        const t = i / sr; ph += (base * (1 + 0.6 * Math.exp(-t / 0.03))) / sr;
        put(st, i, (Math.sin(TAU * ph) * Math.exp(-t / 0.12) + (rnd() - 0.5) * 0.5 * Math.exp(-t / 0.008)) * v * 0.7);
      }
    } else {
      const crash = e.drum === 'crash', open = e.drum === 'open';
      const D = crash ? 0.75 : open ? 0.17 : 0.032, hp = new Biquad('hp', crash ? 3800 : 7200, 0.8, sr);
      const fs = [2.0, 3.01, 4.17, 5.43, 6.79, 8.21].map((r) => (r * (crash ? 412 : 540)) / sr);
      for (let i = 0; i < D * 4.5 * sr; i++) {
        let s = 0; for (const q of fs) s += (i * q) % 1 < 0.5 ? 1 : -1;
        put(st, i, hp.run(s * 0.1 + (rnd() * 2 - 1) * 0.6) * Math.exp(-i / sr / D) * v * (crash ? 0.42 : 0.3));
      }
    }
  }
  for (let i = 0; i < len; i++) out[i] = Math.tanh(out[i] * 1.25) * 0.86;
  return out;
}

const INST = { drums, bass, guitar, piano, vocals };
export function renderStem(part, events, seconds, sr, kit = {}) {
  return INST[part](events, Math.ceil(seconds * sr), sr, kit);
}
