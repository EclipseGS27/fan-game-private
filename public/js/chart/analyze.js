// Listens to an uploaded song and writes down what the band is playing.
// Runs in a worker (or Node, for tests). Input: mid and side at SR.

export const SR = 22050;
const N = 2048, HOP = 256, BPO = 12, F0 = 32.7; // one band per semitone from C1
const BANDS = 104;
const FPS = SR / HOP;

function fftPlan(n) {
  const cos = new Float32Array(n / 2), sin = new Float32Array(n / 2), rev = new Uint32Array(n), bits = Math.log2(n);
  for (let i = 0; i < n / 2; i++) { cos[i] = Math.cos((2 * Math.PI * i) / n); sin[i] = Math.sin((2 * Math.PI * i) / n); }
  for (let i = 0; i < n; i++) { let r = 0; for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b); rev[i] = r; }
  return (re, im) => {
    for (let i = 0; i < n; i++) { const j = rev[i]; if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
    for (let s = 2; s <= n; s <<= 1) {
      const h = s >> 1, st = n / s;
      for (let i = 0; i < n; i += s) for (let k = 0; k < h; k++) {
        const c = cos[k * st], w = sin[k * st], a = i + k, b = a + h;
        const xr = re[b] * c + im[b] * w, xi = im[b] * c - re[b] * w;
        re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
      }
    }
  };
}

// Mid goes in the real part and side in the imaginary part: two spectra for one FFT.
function spectra(mid, side, progress) {
  const frames = Math.floor(mid.length / HOP) + 1, M = new Float32Array(frames * BANDS), S = new Float32Array(frames * BANDS);
  const fft = fftPlan(N), re = new Float32Array(N), im = new Float32Array(N), win = new Float32Array(N);
  for (let i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N);
  const lo = [], hi = [];
  for (let b = 0; b < BANDS; b++) {
    const c = F0 * 2 ** (b / BPO);
    const a = (c * 2 ** (-0.5 / BPO) * N) / SR, z = (c * 2 ** (0.5 / BPO) * N) / SR;
    lo.push(Math.max(1, Math.round(a))); hi.push(Math.min(N / 2 - 1, Math.max(Math.round(a), Math.round(z) - 1)));
  }
  for (let f = 0; f < frames; f++) {
    const at = f * HOP - N / 2;
    for (let i = 0; i < N; i++) { const p = at + i; const ok = p >= 0 && p < mid.length; re[i] = ok ? mid[p] * win[i] : 0; im[i] = ok ? side[p] * win[i] : 0; }
    fft(re, im);
    for (let b = 0; b < BANDS; b++) {
      let m = 0, s = 0;
      for (let k = lo[b]; k <= hi[b]; k++) {
        const j = N - k;
        const mr = (re[k] + re[j]) / 2, mi = (im[k] - im[j]) / 2, sr = (im[k] + im[j]) / 2, si = (re[j] - re[k]) / 2;
        m += mr * mr + mi * mi; s += sr * sr + si * si;
      }
      M[f * BANDS + b] = Math.sqrt(m); S[f * BANDS + b] = Math.sqrt(s);
    }
    if (progress && f % 2000 === 0) progress(0.45 * (f / frames));
  }
  return { M, S, frames };
}

function median(a, n) { // insertion sort, n is small
  for (let i = 1; i < n; i++) { const v = a[i]; let j = i - 1; while (j >= 0 && a[j] > v) { a[j + 1] = a[j]; j--; } a[j + 1] = v; }
  return a[n >> 1];
}

// Harmonic sounds are steady in time, drums are steady across frequency.
function split(X, frames) {
  const H = new Float32Array(X.length), P = new Float32Array(X.length), t = new Float32Array(9), T = 4, F = 4, STEP = 3;
  for (let f = 0; f < frames; f++) for (let b = 0; b < BANDS; b++) {
    let n = 0;
    for (let d = -T; d <= T; d++) { const g = f + d * STEP; if (g >= 0 && g < frames) t[n++] = X[g * BANDS + b]; }
    const h = median(t, n);
    n = 0;
    for (let d = -F; d <= F; d++) { const g = b + d * 2; if (g >= 0 && g < BANDS) t[n++] = X[f * BANDS + g]; }
    const p = median(t, n), v = X[f * BANDS + b], m = (h * h) / (h * h + p * p + 1e-12);
    H[f * BANDS + b] = v * m; P[f * BANDS + b] = v * (1 - m);
  }
  return { H, P };
}

const bandOf = (hz) => Math.max(0, Math.min(BANDS - 1, Math.round(BPO * Math.log2(hz / F0))));

function flux(X, frames, loHz, hiHz, lag = 2) {
  const a = bandOf(loHz), z = bandOf(hiHz), out = new Float32Array(frames);
  for (let f = lag; f < frames; f++) {
    let s = 0;
    for (let b = a; b <= z; b++) {
      const d = Math.log1p(X[f * BANDS + b] * 40) - Math.log1p(X[(f - lag) * BANDS + b] * 40);
      if (d > 0) s += d;
    }
    out[f] = s / (z - a + 1);
  }
  return out;
}
const pct = (arr, q) => { const s = Float32Array.from(arr).sort(); return s[Math.min(s.length - 1, Math.floor(q * s.length))] || 0; };

function peaks(env, { minGap, k = 1.5, floor = 0.12, span = 0.35 }) {
  const top = pct(env, 0.985) || 1e-6, W = Math.round(span * FPS), g = Math.round(minGap * FPS), out = [];
  const pre = new Float64Array(env.length + 1);
  for (let i = 0; i < env.length; i++) pre[i + 1] = pre[i] + env[i];
  for (let i = 1; i < env.length - 1; i++) {
    const v = env[i];
    if (v < floor * top || v < env[i - 1] || v <= env[i + 1]) continue;
    const a = Math.max(0, i - W), b = Math.min(env.length, i + W);
    if (v < ((pre[b] - pre[a]) / (b - a)) * k) continue;
    const last = out.at(-1);
    if (last && i - last.f < g) { if (v > last.v * 1.15) out[out.length - 1] = { f: i, v }; continue; }
    out.push({ f: i, v });
  }
  for (const p of out) p.s = Math.min(1, p.v / top);
  return out;
}

export function trackBeats(onset) {
  // Tempo: autocorrelation with a gentle preference for 90-170 bpm.
  const n = onset.length; let mean = 0; for (const v of onset) mean += v; mean /= n;
  const x = Float32Array.from(onset, (v) => v - mean);
  const ac = (lag) => { const L = Math.floor(lag), fr = lag - L; let s = 0; for (let i = 0; i + L + 1 < n; i++) s += x[i] * (x[i + L] * (1 - fr) + x[i + L + 1] * fr); return s / (n - L); };
  let best = 0, bestBpm = 120;
  const score = (bpm) => {
    const lag = (60 * FPS) / bpm; const pri = Math.exp(-0.5 * (Math.log2(bpm / 125) / 0.7) ** 2);
    return pri * (ac(lag) + 0.5 * ac(lag * 2) + 0.35 * ac(lag * 4) + 0.25 * ac(lag / 2));
  };
  for (let bpm = 60; bpm <= 210; bpm += 0.5) { const s = score(bpm); if (s > best) { best = s; bestBpm = bpm; } }
  // Refine with long lags, where a small tempo error becomes visible.
  let r = -Infinity, fine = bestBpm;
  for (let bpm = bestBpm - 0.8; bpm <= bestBpm + 0.8; bpm += 0.02) {
    const lag = (60 * FPS) / bpm; const s = ac(lag * 4) + ac(lag * 8) + ac(lag * 16);
    if (s > r) { r = s; fine = bpm; }
  }
  const per = (60 * FPS) / fine;
  // Dynamic programming beat tracker: follow strong onsets, but keep the tempo steady.
  const D = new Float32Array(n), back = new Int32Array(n).fill(-1), sd = Math.sqrt(x.reduce((a, v) => a + v * v, 0) / n) || 1;
  for (let i = 0; i < n; i++) {
    let bs = 0, bi = -1;
    for (let j = Math.max(0, Math.round(i - per * 1.6)); j <= i - per * 0.6; j++) {
      const v = D[j] - 260 * Math.log2((i - j) / per) ** 2;
      if (v > bs || bi < 0) { bs = v; bi = j; }
    }
    D[i] = x[i] / sd + (bi >= 0 ? bs : 0); back[i] = bi;
  }
  let e = n - 1; for (let i = Math.max(0, n - Math.ceil(per * 1.5)); i < n; i++) if (D[i] > D[e]) e = i;
  const fr = []; for (let i = e; i >= 0; i = back[i]) { fr.push(i); if (back[i] < 0) break; }
  fr.reverse();
  // Smooth the frame-quantised beats with a local line fit.
  const beats = fr.map((_, i) => {
    const a = Math.max(0, i - 8), b = Math.min(fr.length - 1, i + 8); let sx = 0, sy = 0, sxx = 0, sxy = 0, c = 0;
    for (let k = a; k <= b; k++) { sx += k; sy += fr[k]; sxx += k * k; sxy += k * fr[k]; c++; }
    const den = c * sxx - sx * sx; if (!den) return fr[i] / FPS;
    const m = (c * sxy - sx * sy) / den; return (sy - m * sx) / c / FPS + (m * i) / FPS;
  });
  return { bpm: fine, beats };
}

const MAJ = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88], MIN = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
function findKey(chroma) {
  const corr = (p, k) => { let sx = 0, sy = 0; for (let i = 0; i < 12; i++) { sx += chroma[i]; sy += p[i]; } sx /= 12; sy /= 12; let a = 0, b = 0, c = 0; for (let i = 0; i < 12; i++) { const x = chroma[(i + k) % 12] - sx, y = p[i] - sy; a += x * y; b += x * x; c += y * y; } return a / Math.sqrt(b * c || 1); };
  let best = { r: -2 };
  for (let k = 0; k < 12; k++) for (const [mode, p] of [['major', MAJ], ['minor', MIN]]) { const r = corr(p, k); if (r > best.r) best = { r, name: NAMES[k] + ' ' + mode, mode }; }
  return best;
}

// Which world fits: each has a point in (speed, energy, brightness, minor-ness).
export function pickWorld({ bpm, energy, bright, perc, minor }) {
  const v = [(bpm - 60) / 120, energy, bright, perc, minor ? 1 : 0];
  const homes = { inferno: [0.85, 0.85, 0.4, 0.8, 0.8], neon: [0.48, 0.6, 0.2, 0.76, 0.8], frost: [0.15, 0.35, 0.3, 0.45, 0.6], marigold: [0.6, 0.5, 0.35, 0.7, 0] };
  const wt = [2, 0.6, 0.6, 1.2, 0.35]; let best = 'neon', bd = 1e9;
  for (const [w, h] of Object.entries(homes)) { const d = h.reduce((a, x, i) => a + wt[i] * (x - Math.max(0, Math.min(1, v[i]))) ** 2, 0); if (d < bd) { bd = d; best = w; } }
  return best;
}

export function analyze(mid, side, progress = () => {}) {
  const duration = mid.length / SR;
  let pk = 1e-6; for (const v of mid) pk = Math.max(pk, Math.abs(v));
  const g = 1 / pk; mid = Float32Array.from(mid, (v) => v * g); side = Float32Array.from(side, (v) => v * g);
  const { M, S, frames } = spectra(mid, side, progress);
  progress(0.5);
  const m = split(M, frames); progress(0.72);
  const s = split(S, frames); progress(0.88);

  // Voice sits dead centre, so take what the middle has and the sides do not.
  const C = new Float32Array(M.length), W = new Float32Array(M.length);
  for (let i = 0; i < C.length; i++) { C[i] = Math.max(0, m.H[i] - s.H[i] * 1.2); W[i] = s.H[i] + m.H[i] * 0.35; }

  const full = flux(M, frames, 40, 9500);
  const kickE = flux(m.P, frames, 35, 110), snareE = flux(m.P, frames, 300, 5000), hatE = flux(m.P, frames, 6500, 10500);
  const lowAll = flux(M, frames, 35, 110);
  const pulse = Float32Array.from(full, (v, i) => v + kickE[i] * 0.7 + snareE[i] * 0.5);
  const { bpm, beats: raw } = trackBeats(pulse);

  // Precise attack time: steepest rise of the short-time energy near the onset frame.
  const WIN = 66, refine = (t) => {
    const c = Math.round(t * SR), R = Math.round(0.035 * SR); let best = -1, at = c;
    let prev = 0, cur = 0; const from = c - R;
    for (let i = 0; i < WIN; i++) { const p = mid[from - WIN + i] || 0, q = mid[from + i] || 0; prev += p * p; cur += q * q; }
    for (let i = from; i < c + R; i++) {
      const d = cur - prev; if (d > best) { best = d; at = i; }
      const a = mid[i - WIN] || 0, b = mid[i] || 0, e = mid[i + WIN] || 0; prev += b * b - a * a; cur += e * e - b * b;
    }
    return at / SR;
  };
  // Shift the beat grid onto the actual attacks (median error).
  const strong = peaks(pulse, { minGap: 0.1, k: 1.8, floor: 0.4 }).map((p) => refine(p.f / FPS));
  const errs = []; { let j = 0; for (const t of strong) { while (j + 1 < raw.length && Math.abs(raw[j + 1] - t) < Math.abs(raw[j] - t)) j++; const d = t - raw[j]; if (Math.abs(d) < 0.07) errs.push(d); } }
  errs.sort((a, b) => a - b); const shift = errs.length > 8 ? errs[errs.length >> 1] : 0;
  let beats = raw.map((t) => t + shift);
  const per = 60 / bpm;
  while (beats[0] > per) beats.unshift(beats[0] - per);
  while (beats.at(-1) < duration) beats.push(beats.at(-1) + per);
  const near = (env, t, w = 2) => { const f = Math.round(t * FPS); let v = 0; for (let d = -w; d <= w; d++) v = Math.max(v, env[f + d] || 0); return v; };
  // Bar line: chords change there, the kick lands there, the snare answers on 2 and 4.
  const grid = (beats) => {
  const chr = beats.map((t) => { const v = new Float32Array(24), a = Math.round((t + per * 0.1) * FPS), z = Math.round((t + per * 0.9) * FPS); for (let f = Math.max(0, a); f < z && f < frames; f++) for (let b = 0; b < 72; b++) v[(b < 24 ? 0 : 12) + (b % 12)] += m.H[f * BANDS + b]; return v; });
  const unlike = (a, b) => { let r = 0; for (const o of [0, 12]) { let x = 0, y = 0, z = 0; for (let i = o; i < o + 12; i++) { x += a[i] * b[i]; y += a[i] * a[i]; z += b[i] * b[i]; } r += 1 - x / Math.sqrt(y * z + 1e-9); } return r; };
  const vote = [0, 0, 0, 0], top = (e) => pct(e, 0.985) || 1;
  const kt = top(kickE), st = top(snareE), ft = top(full);
  beats.forEach((t, i) => {
    const sn = near(snareE, t) / st; if (t < 0 || !i) return;
    vote[i % 4] += unlike(chr[i], chr[i - 1]) * 2 + (near(kickE, t) / kt) * 0.6 + (near(full, t) / ft) * 0.3 - sn * 0.5;
    vote[(i + 2) % 4] -= sn * 0.3;
  });
  const best = Math.max(...vote); return { bar: vote.indexOf(best), score: best - vote.reduce((a, b) => a + b, 0) / 4 };
  };
  // Off-beat guitars can pull the grid half a beat late, so judge both readings.
  const late = beats.map((t) => t - per / 2), g0 = grid(beats), g1 = grid(late);
  beats = g1.score > g0.score * 1.1 ? late.slice(g1.bar) : beats.slice(g0.bar);

  const snap = (t, tol = 0.045) => { // pull to the nearest 16th when it is clearly meant to be there
    let lo = 0, hi = beats.length - 1; if (t < beats[0] || t > beats[hi]) return t;
    while (hi - lo > 1) { const k = (lo + hi) >> 1; if (beats[k] <= t) lo = k; else hi = k; }
    const L = beats[hi] - beats[lo]; let q = t, bd = tol;
    for (let i = 0; i <= 4; i++) { const c = beats[lo] + (L * i) / 4, d = Math.abs(c - t); if (d < bd) { bd = d; q = c; } }
    return q;
  };

  const parts = { drums: [], bass: [], guitar: [], piano: [], vocals: [] };
  const drum = (env, name, o) => { for (const p of peaks(env, o)) { const t = snap(refine(p.f / FPS)); parts.drums.push({ t, dur: 0.1, drum: name, vel: 0.4 + 0.6 * p.s, accent: p.s > 0.85, notes: [40] }); } };
  drum(kickE, 'kick', { minGap: 0.11, k: 1.8, floor: 0.4 });
  drum(snareE, 'snare', { minGap: 0.16, k: 2.2, floor: 0.6 });
  drum(hatE, 'hat', { minGap: 0.1, k: 1.3, floor: 0.2 });
  // A backbeat snare lands on 2 and 4; elsewhere it has to be loud to count.
  parts.drums = parts.drums.filter((e) => { if (e.drum !== 'snare' || e.vel > 0.9) return true; const i = beats.findIndex((b) => Math.abs(b - e.t) < 0.04); return i >= 0 && i % 2 === 1; });
  { // one hit per limb per instant
    const seen = new Set(); parts.drums = parts.drums.sort((a, b) => a.t - b.t).filter((e) => { const k = e.drum + Math.round(e.t * 40); if (seen.has(k)) return false; seen.add(k); return true; });
    const bars = Math.max(1, beats.length / 32), sn = parts.drums.filter((e) => e.drum === 'snare' && e.accent);
    let last = -99; for (const e of sn) if (e.vel > 0.97 && e.t - last > duration / bars) { last = e.t; e.drum = 'crash'; }
  }

  // Tonal parts: onsets of energy or pitch change, plus how long each note rings.
  const tonal = (name, X, lo, hi, o) => {
    const a = bandOf(lo), z = bandOf(hi), pitch = new Int16Array(frames), lev = new Float32Array(frames);
    for (let f = 0; f < frames; f++) {
      let best = 0, bi = a, sum = 0;
      for (let b = a; b <= z; b++) {
        const q = f * BANDS; const v = X[q + b] + 0.5 * (X[q + b + 12] || 0) + 0.3 * (b + 19 < BANDS ? X[q + b + 19] : 0) - 0.35 * (b >= 12 ? X[q + b - 12] : 0);
        sum += X[q + b]; if (v > best) { best = v; bi = b; }
      }
      pitch[f] = bi; lev[f] = sum / (z - a + 1);
    }
    const env = flux(X, frames, lo, hi, 3), ref = pct(lev, 0.9) || 1e-6;
    if (o.glide) for (let f = 5; f < frames - 5; f++) if (pitch[f] !== pitch[f - 5] && pitch[f + 4] === pitch[f] && pitch[f + 2] === pitch[f] && lev[f] > ref * 0.3) env[f] += 0.6 * (pct(env, 0.98) || 0);
    const list = peaks(env, o);
    list.forEach((p, i) => {
      const f = Math.min(frames - 1, p.f + 4); if (lev[f] < ref * 0.18) return;
      const hist = new Map(); for (let k = f; k < Math.min(frames, f + 8); k++) hist.set(pitch[k], (hist.get(pitch[k]) || 0) + 1);
      const b = [...hist].sort((x, y) => y[1] - x[1])[0][0];
      const stop = i + 1 < list.length ? list[i + 1].f : frames; let e = f; const thr = lev[f] * 0.4; while (e < stop && lev[e] > thr) e++;
      const rows = [b + 24]; // band 0 is C1 = midi 24
      if (o.poly) for (const iv of [3, 4, 7]) if (X[f * BANDS + b + iv] > X[f * BANDS + b] * 0.55) rows.push(b + 24 + iv);
      parts[name].push({ t: snap(Math.max(0, (p.f - 1) / FPS)), dur: (e - p.f) / FPS, vel: 0.4 + 0.6 * p.s, accent: p.s > 0.8, notes: rows });
    });
    parts[name].sort((x, y) => x.t - y.t);
    parts[name] = parts[name].filter((e, i, l) => !i || e.t - l[i - 1].t > 0.05);
  };
  tonal('bass', m.H, 40, 200, { minGap: 0.12, k: 1.3, floor: 0.2 });
  tonal('vocals', C, 160, 900, { minGap: 0.17, k: 1.45, floor: 0.32, glide: true });
  tonal('guitar', W, 110, 700, { minGap: 0.1, k: 1.25, floor: 0.2, poly: true });
  tonal('piano', W, 500, 2600, { minGap: 0.1, k: 1.3, floor: 0.22, poly: true });
  progress(0.96);

  // Loudness per half second drives the scenery, and song-wide features choose it.
  const H2 = Math.round(SR / 2), rms = []; for (let i = 0; i < mid.length; i += H2) { let e = 0; const z = Math.min(mid.length, i + H2); for (let k = i; k < z; k++) e += mid[k] * mid[k]; rms.push(Math.sqrt(e / (z - i))); }
  const hiR = pct(rms, 0.95) || 1, loR = pct(rms, 0.1), energyAt = rms.map((_, i) => { let v = 0, c = 0; for (let k = i - 3; k <= i + 3; k++) if (rms[k] != null) { v += rms[k]; c++; } return Math.max(0, Math.min(1, (v / c - loR * 0.7) / (hiR - loR * 0.7 || 1))); });
  const sections = []; energyAt.forEach((v, i) => { const q = Math.round(v * 5) / 5; if (!sections.length || (Math.abs(q - sections.at(-1).energy) >= 0.2 && i * 0.5 - sections.at(-1).t > 6)) sections.push({ t: i * 0.5, name: '', energy: Math.max(0.15, q) }); });
  const chroma = new Array(12).fill(0); let hs = 0, ps = 0, num = 0, den = 0;
  for (let f = 0; f < frames; f += 3) for (let b = 0; b < BANDS; b++) { const h = m.H[f * BANDS + b], p = m.P[f * BANDS + b], x = M[f * BANDS + b]; if (b > 12 && b < 72) chroma[b % 12] += h; hs += h; ps += p; num += b * x; den += x; }
  const key = findKey(chroma), avgRms = rms.reduce((a, b) => a + b, 0) / rms.length;
  const feat = { bpm, energy: Math.min(1, avgRms / 0.28), bright: Math.max(0, Math.min(1, (num / (den || 1) / BANDS - 0.25) / 0.4)), perc: Math.min(1, (ps / (hs + ps || 1)) * 1.6), minor: key.mode === 'minor' };
  progress(1);
  return { duration, bpm: Math.round(bpm * 10) / 10, beats, parts, sections, key: key.name, world: pickWorld(feat), feat };
}
