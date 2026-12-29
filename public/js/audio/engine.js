// Sound: stems, the song clock, and the noises your bones make.

import { getSong } from './songs.js';
import { PARTS, makeAllCharts } from '../chart/chart.js';
import { SR } from '../chart/analyze.js';
import { describe, packedCharts } from '../import/index.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const PAN = { guitar: -0.35, bass: 0, drums: 0, vocals: 0, piano: 0.35 };
const WET = { guitar: 0.12, bass: 0.02, drums: 0.1, vocals: 0.32, piano: 0.22 };
// Where each instrument mostly lives, for dipping it inside an uploaded mix.
const CUT = { guitar: [900, 0.7], bass: [95, 0.7], drums: [3500, 0.5], vocals: [1300, 0.6], piano: [1900, 0.7] };

// Same file, same id, on every machine. (crypto.subtle is missing on plain http, such as a LAN address.)
export function fingerprint(b) {
  let x = 0xdeadbeef, y = 0x41c6ce57;
  for (let i = 0; i < b.length; i++) { x = Math.imul(x ^ b[i], 2654435761); y = Math.imul(y ^ b[i], 1597334677); }
  x = Math.imul(x ^ (x >>> 16), 2246822507) ^ Math.imul(y ^ (y >>> 13), 3266489909); y = Math.imul(y ^ (y >>> 16), 2246822507) ^ Math.imul(x ^ (x >>> 13), 3266489909);
  return (y >>> 0).toString(16).padStart(8, '0') + (x >>> 0).toString(16).padStart(8, '0');
}

function job(msg, transfer = [], onProgress) {
  return new Promise((res, rej) => {
    const w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
    w.onmessage = ({ data }) => {
      if (data.progress != null) return onProgress?.(data.progress);
      w.terminate(); data.ok ? res(data) : rej(new Error(data.error));
    };
    w.onerror = (e) => { w.terminate(); rej(new Error(e.message || 'worker failed to load')); };
    w.postMessage(msg, transfer);
  });
}

function add(to, b) { for (let ch = 0; ch < to.numberOfChannels; ch++) { const d = to.getChannelData(ch), x = b.getChannelData(Math.min(ch, b.numberOfChannels - 1)); for (let i = 0; i < x.length; i++) d[i] += x[i]; } }

export class Engine {
  constructor() { this.volume = { music: 0.9, sfx: 0.7 }; this.offset = 0; this.cache = new Map(); this.voices = []; this.map = null; }

  async wake() { // must first run inside a click or key press
    if (!this.ctx) {
      const C = window.AudioContext || window.webkitAudioContext;
      const c = (this.ctx = new C({ latencyHint: 'interactive' }));
      this.master = c.createDynamicsCompressor();
      Object.entries({ threshold: -10, knee: 8, ratio: 5, attack: 0.004, release: 0.14 }).forEach(([k, v]) => (this.master[k].value = v));
      this.out = c.createGain(); this.out.gain.value = 0.9; this.master.connect(this.out).connect(c.destination);
      this.music = c.createGain(); this.music.gain.value = this.volume.music; this.music.connect(this.master);
      this.sfx = c.createGain(); this.sfx.gain.value = this.volume.sfx; this.sfx.connect(this.master);
      this.tap = c.createAnalyser(); this.tap.fftSize = 256; this.tap.smoothingTimeConstant = 0.6; this.music.connect(this.tap); this.bins = new Uint8Array(128);
      const len = Math.floor(c.sampleRate * 1.7), ir = c.createBuffer(2, len, c.sampleRate);
      for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); let lp = 0; for (let i = 0; i < len; i++) { const t = i / len; lp += (Math.random() * 2 - 1 - lp) * (0.75 - 0.55 * t); d[i] = lp * (1 - t) ** 3.2; } }
      this.verb = c.createConvolver(); this.verb.buffer = ir; this.verb.connect(this.music);
      this.noise = c.createBuffer(1, c.sampleRate, c.sampleRate); const nd = this.noise.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state !== 'running') await Promise.race([this.ctx.resume(), new Promise((r) => setTimeout(r, 800))]);
  }
  setVolume(k, v) { this.volume[k] = v; if (this.ctx) this[k].gain.setTargetAtTime(v, this.ctx.currentTime, 0.02); }

  async loadBuiltin(id, onProgress = () => {}) {
    if (this.cache.has(id)) return this.cache.get(id);
    const s = getSong(id), sr = this.ctx.sampleRate; let done = 0;
    const stems = {};
    await Promise.all(PARTS.map(async (part) => {
      const { buf } = await job({ type: 'stem', id, part, sr });
      const b = this.ctx.createBuffer(1, buf.length, sr); b.copyToChannel(buf, 0); stems[part] = b; onProgress(++done / 5);
    }));
    const song = { id, title: s.title, artist: s.artist, world: s.world, bpm: s.bpm, key: s.key, vibe: s.vibe, duration: s.duration, beats: s.beats, sections: s.sections, mix: s.mix, stems, charts: makeAllCharts(s.parts, s.beats, s.duration) };
    this.remember(id, song); return song;
  }

  remember(id, song) { this.cache.set(id, song); const old = [...this.cache.keys()].filter((k) => k !== id); while (old.length > (song.files ? 0 : 2)) this.cache.delete(old.shift()); }

  async decode(bytes) { try { return await this.ctx.decodeAudioData(bytes.slice().buffer); } catch { throw new Error('This browser could not read that audio. MP3 and WAV work everywhere; OGG and OPUS need an up-to-date browser.'); } }

  // Decode any audio file the browser understands and chart it. `meta.pack` is a
  // song from another game: several audio files end to end, and its own charts.
  async loadFile(bytes, meta = {}, onProgress = () => {}, part = null) {
    bytes = new Uint8Array(bytes); const pack = meta.pack, id = meta.id || 'up-' + fingerprint(pack ? new TextEncoder().encode(fingerprint(bytes) + JSON.stringify([pack.title, pack.artist, pack.files, pack.charts, pack.sing])) : bytes);
    if (this.cache.has(id)) { const s = this.cache.get(id); if (part) await this.split(s, part); else await s.job; return s; }
    onProgress(0.02, 'Decoding'); let r = meta.analysis; const files = pack?.files || r?.files, song = { id, upload: true, title: meta.title || pack?.title || 'Untitled', artist: meta.artist || pack?.artist || 'Your song', vibe: 'Your upload', bytes, files };
    if (files) await this.split(song, r ? part || 'all' : 'all'); else song.full = await this.decode(bytes);
    const full = song.full; song.duration = Math.max(full.duration, song.mine?.duration || 0);
    if (song.duration < 15) throw new Error('That song is under 15 seconds, which is too short to chart.');
    if (song.duration > 720) throw new Error('Songs can be up to 12 minutes long.');
    if (!r) {
      const off = new OfflineAudioContext(2, Math.ceil(full.duration * SR), SR), src = off.createBufferSource(); src.buffer = full; src.connect(off.destination); src.start();
      const low = await off.startRendering(), L = low.getChannelData(0), R = low.getChannelData(1), mono = full.numberOfChannels < 2;
      const mid = new Float32Array(L.length), side = new Float32Array(L.length);
      for (let i = 0; i < mid.length; i++) { const l = L[i], q = mono ? l : R[i]; mid[i] = (l + q) / 2; side[i] = (l - q) / 2; }
      ({ r } = await job({ type: 'analyze', mid, side }, [mid.buffer, side.buffer], (p) => onProgress(0.05 + p * 0.95, 'Listening')));
      if (pack) r = describe(pack, r, song.duration);
    }
    Object.assign(song, { world: meta.world || r.world, bpm: r.bpm, key: r.key, beats: r.beats, sections: r.sections, analysis: r, charts: r.files ? packedCharts(r, song.duration) : makeAllCharts(r.parts, r.beats, song.duration) });
    this.remember(id, song); if (part && files) await this.split(song, part); return song;
  }

  // Songs with separate instrument files: mix everything except `part` into one
  // buffer and keep `part` in its own, so a miss can really mute it. Two buffers
  // however many files there are, because decoded audio is large.
  split(song, part) {
    if (!song.files) return song; const key = song.files.some((f) => f.role === part) ? part : 'all';
    return (song.job = (song.job || Promise.resolve()).catch(() => {}).then(async () => {
      if (song.split === key) return song; const mix = {}; song.full = song.mine = song.split = null; // free the old mix first: phones are short of memory
     
      for (const f of song.files) {
        const b = await this.decode(song.bytes.subarray(f.at, f.at + f.len)), k = f.role === key ? 'mine' : 'full', old = mix[k]; let to = old;
        if (!old || b.length > old.length || (old.numberOfChannels < 2 && b.numberOfChannels > 1)) { to = this.ctx.createBuffer(Math.min(2, Math.max(b.numberOfChannels, old?.numberOfChannels || 1)), Math.max(b.length, old?.length || 0), b.sampleRate); if (old) add(to, old); }
        add(to, b); mix[k] = to;
      }
      song.full = mix.full || mix.mine; song.mine = mix.full ? mix.mine : null; song.split = key; return song;
    }));
  }

  // ---- playback -----------------------------------------------------------
  // `lead` seconds from now, or a negative lead to drop in partway through.
  play(song, lead, myPart) {
    this.stop(); const c = this.ctx, at = c.currentTime + 0.06;
    this.t0 = c.currentTime + lead; this.song = song; this.myPart = myPart;
    const start = (buffer, node) => { const s = c.createBufferSource(); s.buffer = buffer; s.connect(node); const w = Math.max(at, this.t0), o = w - this.t0; if (o < buffer.duration) s.start(w, o); this.voices.push(s); return s; };
    const bus = (this.bus = c.createGain()); bus.connect(this.music); this.voices.push({ stop() {}, disconnect: () => bus.disconnect() });
    this.duckers = {};
    if (song.stems) for (const p of PARTS) {
      const g = c.createGain(), lvl = song.mix[p]; g.gain.value = lvl; this.duckers[p] = { g, lvl };
      const pan = c.createStereoPanner(); pan.pan.value = PAN[p]; g.connect(pan).connect(bus);
      const send = c.createGain(); send.gain.value = WET[p]; g.connect(send).connect(this.verb);
      if (p === 'guitar') { // a short delay on the other side makes one guitar sound like two
        const d = c.createDelay(0.05), q = c.createStereoPanner(), h = c.createGain(); d.delayTime.value = 0.017; q.pan.value = 0.8; h.gain.value = 0.55; g.connect(d).connect(h).connect(q).connect(bus);
      }
      start(song.stems[p], g);
    } else {
      const f = c.createBiquadFilter(); f.type = 'peaking'; const [hz, q] = CUT[myPart] || CUT.guitar; f.frequency.value = hz; f.Q.value = q; f.gain.value = 0; f.connect(bus); this.dip = f;
      start(song.full, f);
      if (song.mine) { const g = c.createGain(); g.connect(bus); if (song.split === myPart) { this.dip = null; this.duckers[myPart] = { g, lvl: 1 }; } start(song.mine, g); }
    }
    this.playing = true; this.muted = false; this.map = null;
  }
  stop() { for (const v of this.voices) { try { v.stop(); } catch { /* not started */ } v.disconnect(); } this.voices = []; this.playing = false; this.dip = null; }
  fadeOut(s = 1) { if (this.bus) this.bus.gain.setTargetAtTime(0, this.ctx.currentTime, s / 3); setTimeout(() => this.stop(), s * 1000 + 100); }

  // Your instrument drops out when you miss, and snaps back the moment you hit.
  setMine(on) {
    if (this.muted === !on || !this.playing) return; this.muted = !on; const t = this.ctx.currentTime;
    const d = this.duckers?.[this.myPart];
    if (d) { d.g.gain.cancelScheduledValues(t); d.g.gain.setTargetAtTime(on ? d.lvl * 1.12 : d.lvl * 0.07, t, on ? 0.004 : 0.02); }
    else if (this.dip) this.dip.gain.setTargetAtTime(on ? 0 : -15, t, on ? 0.005 : 0.03);
  }

  // ---- clock ----------------------------------------------------------------
  // What the player is hearing at a given performance.now(), smoothed so notes glide.
  heard(perf = performance.now()) {
    const c = this.ctx; let raw;
    const ts = c.getOutputTimestamp?.();
    if (ts && ts.contextTime > 0 && ts.performanceTime > 0 && Math.abs(performance.now() - ts.performanceTime) < 300) raw = ts.contextTime - ts.performanceTime / 1000;
    else raw = c.currentTime - (c.outputLatency || c.baseLatency || 0) - performance.now() / 1000;
    if (this.map == null || Math.abs(raw - this.map) > 0.06) this.map = raw; else this.map += (raw - this.map) * 0.02;
    return perf / 1000 + this.map;
  }
  time(perf) { return this.heard(perf) - this.t0 - this.offset; }

  level() { // [low, mid, high] loudness, 0-1
    if (!this.tap) return [0, 0, 0]; this.tap.getByteFrequencyData(this.bins); const b = this.bins, avg = (a, z) => { let s = 0; for (let i = a; i < z; i++) s += b[i]; return s / (z - a) / 255; };
    return [avg(0, 3), avg(3, 20), avg(20, 80)];
  }

  // ---- effects ----------------------------------------------------------------
  blip(freq, dur, { type = 'triangle', vol = 0.3, to = freq, at = 0 } = {}) {
    const c = this.ctx, t = c.currentTime + at, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur); o.connect(g).connect(this.sfx); o.start(t); o.stop(t + dur + 0.02);
  }
  hiss(freq, dur, { vol = 0.3, q = 1, type = 'bandpass', to = freq, at = 0, swell = false } = {}) {
    const c = this.ctx, t = c.currentTime + at, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; s.loop = true; f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(freq, t); f.frequency.exponentialRampToValueAtTime(to, t + dur);
    if (swell) { g.gain.setValueAtTime(0.001, t); g.gain.exponentialRampToValueAtTime(vol, t + dur * 0.4); } else g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur); s.connect(f).connect(g).connect(this.sfx); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.02);
  }
  // A bone xylophone tuned to the note you hit: brighter the closer to the beat.
  hit(grade, midi, lane) {
    if (!this.ctx) return;
    if (lane === 4) { this.blip(120, 0.11, { type: 'sine', vol: 0.75, to: 42 }); this.hiss(1800, 0.02, { vol: 0.3 }); return; }
    const f = 440 * 2 ** (((midi ? 72 + (midi % 12) : 76 + lane * 3) - 69) / 12), v = { perfect: 1, great: 0.75, ok: 0.5 }[grade];
    this.hiss(3600, 0.018, { vol: 0.5 * v, q: 0.8 });
    this.blip(f, 0.09, { type: 'triangle', vol: 0.26 * v });
    this.blip(f * 3.93, 0.035, { type: 'sine', vol: 0.16 * v });
    if (grade === 'perfect') this.blip(f * 2, 0.16, { type: 'sine', vol: 0.09, at: 0.012 });
  }
  miss() { this.blip(150, 0.12, { type: 'square', vol: 0.09, to: 60 }); this.hiss(420, 0.07, { vol: 0.2 }); }
  ghost() { this.hiss(900, 0.03, { vol: 0.12 }); }
  streak() { [0, 4, 7, 12].forEach((s, i) => this.blip(523 * 2 ** (s / 12), 0.14, { vol: 0.13, at: i * 0.045 })); this.cheer(0.16); }
  cheer(v = 0.25) { this.hiss(900, 1.3, { vol: v, q: 0.5, to: 1500, swell: true }); this.hiss(2300, 1, { vol: v * 0.4, q: 0.8, swell: true }); }
  overdrive() { this.hiss(300, 0.7, { vol: 0.5, q: 1.4, to: 7000 }); this.blip(82, 0.8, { type: 'sawtooth', vol: 0.2, to: 330 }); this.blip(60, 0.5, { type: 'sine', vol: 0.7, to: 35 }); }
  collapse() { for (let i = 0; i < 9; i++) { this.blip(900 - i * 70 + Math.random() * 200, 0.05, { vol: 0.24, at: i * 0.055 + Math.random() * 0.03 }); this.hiss(2500, 0.02, { vol: 0.25, at: i * 0.055 }); } }
  revive() { for (let i = 0; i < 8; i++) this.blip(300 * 2 ** (i / 6), 0.08, { vol: 0.2, at: i * 0.04 }); this.cheer(0.3); }
  stick(accent) { this.blip(accent ? 1900 : 1500, 0.05, { type: 'square', vol: 0.13 }); this.hiss(4200, 0.03, { vol: 0.4 }); }
  ui(up = true) { if (this.ctx?.state === 'running') { this.blip(up ? 620 : 420, 0.05, { vol: 0.14 }); this.hiss(3000, 0.015, { vol: 0.14 }); } }
  lock() { this.blip(1046, 0.22, { type: 'sine', vol: 0.12 }); this.blip(1568, 0.3, { type: 'sine', vol: 0.12, at: 0.05 }); }
}

// Pitch from a microphone, by autocorrelation.
export class Mic {
  async start(ctx) {
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: false, autoGainControl: false } });
    this.src = ctx.createMediaStreamSource(this.stream); this.an = ctx.createAnalyser(); this.an.fftSize = 2048; this.src.connect(this.an); this.buf = new Float32Array(2048); this.sr = ctx.sampleRate; this.lag = 0.045;
  }
  stop() { this.stream?.getTracks().forEach((t) => t.stop()); this.src?.disconnect(); this.stream = null; }
  read() { // {midi, level} or null when quiet
    if (!this.stream) return null; this.an.getFloatTimeDomainData(this.buf); return detectPitch(this.buf, this.sr);
  }
}
export function detectPitch(x, sr) {
  let e = 0; for (const v of x) e += v * v; const rms = Math.sqrt(e / x.length); if (rms < 0.008) return null;
  const lo = Math.floor(sr / 900), hi = Math.min(Math.floor(sr / 75), x.length >> 1), n = x.length - hi, c = new Float32Array(hi + 1); let top = 0;
  for (let l = lo; l <= hi; l++) { let s = 0, a = 0, b = 0; for (let i = 0; i < n; i += 2) { s += x[i] * x[i + l]; a += x[i] * x[i]; b += x[i + l] * x[i + l]; } c[l] = s / Math.sqrt(a * b + 1e-9); if (c[l] > top) top = c[l]; }
  if (top < 0.6) return null;
  for (let l = lo + 1; l < hi; l++) if (c[l] > top * 0.92 && c[l] >= c[l - 1] && c[l] >= c[l + 1]) { const d = (c[l - 1] - c[l + 1]) / (2 * (c[l - 1] - 2 * c[l] + c[l + 1]) || 1); return { midi: 69 + 12 * Math.log2(sr / (l + d) / 440), level: clamp(rms * 6, 0, 1) }; }
  return null;
}
