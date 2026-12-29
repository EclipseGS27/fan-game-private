// One song, from count-in to last note: input, judging, sound and picture.

import { Judge, SingJudge, multFor } from './judge.js';
import { PARTS, KICK, beatPos } from '../chart/chart.js';
import { rgb } from '../gfx/px.js';

export const COLORS = ['#ff8a4a', '#6ff6ff', '#ffd23f', '#b99aff', '#8ee36b', '#ff7d94', '#7ff0dc', '#ffffff'];
const PAD = { 14: 0, 4: 0, 12: 1, 13: 1, 0: 2, 2: 2, 1: 3, 5: 3, 6: KICK, 7: KICK }; // gamepad buttons to lanes
const upper = (s) => String(s || '').toUpperCase().slice(0, 14);

// A stand-in for every empty spot, so the stage is never bare.
class Ghost {
  constructor(part, song) { this.part = part; this.notes = song.charts[part].normal.notes; this.i = 0; this.id = 'g' + part; this.ghost = true; this.hits = 0; this.lane = 1; this.end = -1; }
  update(t, now) { while (this.i < this.notes.length && this.notes[this.i].t <= t) { const n = this.notes[this.i++]; if (t - n.t < 0.3) { this.hitAt = now; this.lane = n.lane; this.hits++; } this.end = Math.max(this.end, n.t + Math.max(n.dur, 0.18)); } this.sing = t < this.end ? 0.55 + 0.45 * Math.abs(Math.sin(t * 9)) : 0; this.idle = t - this.end > 3; }
}

export class Play {
  constructor({ engine, scene, song, part, diff, session, settings, mic, onEnd, auto }) {
    Object.assign(this, { engine, scene, song, part, diff, session, settings, mic, onEnd, auto });
    this.chart = song.charts[part][diff].notes; this.down = [false, false, false, false, false]; this.seen = new Map(); this.slots = []; this.locked = new Set(); this.locks = 0; this.pad = []; this.touches = new Map(); this.firstNote = 0; this.tier = 0; this.sent = 0; this.paused = false;
    this.bar = this.chart.some((n) => n.lane === KICK); this.multi = session && session.players().length > 1; this.keys = settings.keys;
  }
  // `lead`: seconds until the song's zero. Negative means it is already under way.
  start(lead) {
    this.engine.play(this.song, lead, this.part); const J = this.mic ? SingJudge : Judge; const from = lead < -0.5 ? -lead + 1.5 : -Infinity; this.judge = new J(this.chart, this.diff, { from }); this.scene.setWorld(this.song.world);
    this.ghosts = Object.fromEntries(PARTS.map((p) => [p, new Ghost(p, this.song)])); this.bind(); this.running = true; this.wakeLock(); this.session?.net.set({ s: 0, k: 0, h: 0.7, hc: 0, o: false, dn: false, pb: [], ac: 1, st: 0, fin: 0 }); const loop = (n) => { if (!this.running) return; this.raf = requestAnimationFrame(loop); try { this.frame(n); } catch (e) { console.error(e); this.stop(); this.onEnd({ error: e }); } }; this.raf = requestAnimationFrame(loop);
  }
  async wakeLock() { try { this.wl = await navigator.wakeLock?.request('screen'); } catch { /* optional */ } }
  stop() { this.running = false; cancelAnimationFrame(this.raf); this.ac?.abort(); this.engine.stop(); this.wl?.release?.().catch?.(() => {}); }
  pause(on) { // only when alone; a band plays on
    if (this.multi || this.paused === on) return; this.paused = on; if (on) { this.pausedAt = this.engine.time(); this.engine.stop(); } else { const back = Math.max(-1.5, this.pausedAt - 1.6); this.engine.play(this.song, -(back + this.engine.offset), this.part); this.resumeAt = this.pausedAt; this.releaseAll(); }
  }
  bind() {
    const ac = (this.ac = new AbortController()), o = { signal: ac.signal }, el = this.scene.canvas;
    addEventListener('keydown', (e) => { if (e.repeat || this.paused) { if (this.keys.includes(e.code) || e.code === 'Space') e.preventDefault(); return; } const l = this.laneOf(e.code); if (l >= 0) { e.preventDefault(); this.press(l, e.timeStamp); } else if (e.code === 'Enter' || e.code === 'ShiftLeft' || e.code === 'ShiftRight') { e.preventDefault(); this.overdrive(); } else if (/^Digit[1-4]$/.test(e.code) && this.session) this.emote(+e.code[5] - 1); }, o);
    addEventListener('keyup', (e) => { const l = this.laneOf(e.code); if (l >= 0) this.release(l, e.timeStamp); }, o); addEventListener('blur', () => this.releaseAll(), o);
    el.addEventListener('pointerdown', (e) => { if (this.paused) return; e.preventDefault(); const l = this.scene.laneAt(e.clientX, e.clientY); if (l < 0) return this.overdrive(); this.touch = e.pointerType !== 'mouse'; this.touches.set(e.pointerId, l); this.press(l, e.timeStamp); }, o);
    for (const n of ['pointerup', 'pointercancel']) addEventListener(n, (e) => { const l = this.touches.get(e.pointerId); if (l == null) return; this.touches.delete(e.pointerId); if (![...this.touches.values()].includes(l)) this.release(l, e.timeStamp); }, o);
  }
  laneOf(code) { return this.keys.indexOf(code); }
  releaseAll() { for (let l = 0; l < 5; l++) if (this.down[l]) this.release(l, performance.now()); }
  time(perf) { return this.engine.time(perf); }
  emote(i) { this.session.net.set({ em: [i, Date.now()] }); }

  press(l, perf) { if (this.auto && !this.byAuto) return; this.down[l] = true; const t = this.byAuto ? this.autoT : this.time(perf); let ev = this.judge.press(l, t); if (ev.type === 'ghost' && this.touch && this.bar && l !== KICK) { const k = this.judge.press(KICK, t); if (k.type === 'hit') ev = k; } this.on(ev); if (ev.type === 'hit' && this.touch && l !== KICK && this.bar) { const k = this.judge.lanes[KICK][this.judge.head[KICK]]; if (k && k.state === 'wait' && Math.abs(k.t - ev.note.t) < 0.05) this.on(this.judge.press(KICK, k.t + ev.off)); } }
  release(l, perf) { this.down[l] = false; const ev = this.judge.release(l, this.time(perf)); if (ev) this.on(ev); }
  overdrive() { if (this.judge.overdrive(this.time())) { this.engine.overdrive(); this.engine.cheer(0.3); this.scene.burst(1); this.scene.banner('OVERDRIVE', rgb('#8ffcff'), this.multi ? 'STACK IT WITH YOUR BAND' : 'DOUBLE POINTS'); this.buzz(120); } }
  buzz(ms) { if (this.touch) navigator.vibrate?.(ms); const p = this.padRef; if (p?.vibrationActuator) p.vibrationActuator.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: 0.5, weakMagnitude: 0.7 }).catch?.(() => {}); }

  on(ev) {
    const { engine: E, scene: S, judge: J } = this;
    if (ev.type === 'hit') {
      E.setMine(true); E.hit(ev.grade, ev.note.midi, ev.lane); S.hit(ev.lane, ev.grade, { od: J.od, combo: J.combo, off: ev.off, note: ev.note }); this.buzz(ev.grade === 'perfect' ? 14 : 8);
      if (ev.grade === 'perfect') this.markSlot(ev.note.t);
      if (ev.phrase) { E.streak(); S.banner('CHARGED', rgb('#8ffcff'), J.charge >= 0.3 ? 'OVERDRIVE IS READY' : ''); }
      const tiers = [25, 50, 100, 200, 300, 400, 500, 750, 1000], n = tiers.filter((x) => x <= J.combo).length; if (n > this.tier) { S.banner(`${tiers[n - 1]} COMBO`, undefined, ['', 'NICE HANDS', 'THE CROWD IS LOUD', 'BONES ON FIRE', 'UNREAL'][Math.min(4, n)]); S.burst(0.45 + n * 0.12); E.streak(); if (S.world === 'inferno') S.strike(); } this.tier = n;
      if (ev.revived) this.up();
    } else if (ev.type === 'miss') { E.setMine(false); S.miss(ev.lane); if (ev.broke >= 10) { E.miss(); S.shake[0] += 3 * (S.reduced ? 0.3 : S.shakeAmt); } this.tier = 0; if (ev.fell) { E.collapse(); S.shake = [6 * S.shakeAmt, 5 * S.shakeAmt]; this.buzz(260); } }
    else if (ev.type === 'drop') { E.setMine(false); S.drop(ev.lane); } else if (ev.type === 'holdEnd') S.lane[ev.lane] = 1; else if (ev.type === 'ghost') { E.ghost(); if (ev.broke) { this.tier = 0; S.pop(S.cx, S.sy - 30, 'SLIP', rgb('#ff5a5f'), 9); } }
  }
  up() { this.engine.revive(); this.scene.burst(1); this.scene.banner('BACK FROM THE DEAD', rgb('#8ee36b')); }
  // Beats you nailed. When the whole band nails the same one, everyone gets a bonus.
  markSlot(t) { const b = Math.round(beatPos(this.song.beats, t) * 2); this.slots.push(b); if (this.slots.length > 6) this.slots.shift(); this.checkLock(); }
  checkLock() {
    if (!this.multi) return; const others = this.session.net.others().filter((p) => p.s.run === this.session.cfg?.run && !p.s.dn); if (!others.length || this.judge.down) return;
    for (const b of this.slots) if (!this.locked.has(b) && others.every((p) => Array.isArray(p.s.pb) && p.s.pb.includes(b))) { this.locked.add(b); this.locks++; this.judge.score += 60 * (others.length + 1); this.judge.life = Math.min(1, this.judge.life + 0.03); this.engine.lock(); this.scene.pop(this.scene.cx, this.scene.sy - 58, 'LOCKED IN', rgb('#8ffcff'), 8); this.scene.rings.unshift({ X: 0, a: 1, r: 40, v: 430, c: rgb('#8ffcff') }); }
  }
  gamepad() {
    const p = [...(navigator.getGamepads?.() || [])].find((q) => q?.connected); this.padRef = p; if (!p) return; const now = p.timestamp && Math.abs(performance.now() - p.timestamp) < 40 ? p.timestamp : performance.now(), held = [0, 0, 0, 0, 0];
    for (const [b, l] of Object.entries(PAD)) { const d = p.buttons[b]?.pressed; if (d && !this.pad[b]) this.press(l, now); if (d) held[l]++; else if (this.pad[b] && !held[l]) this.relq = [...(this.relq || []), l]; this.pad[b] = d; }
    for (const l of this.relq || []) if (!held[l]) this.release(l, now); this.relq = null; for (const b of [8, 9, 3]) { const d = p.buttons[b]?.pressed; if (d && !this.pad[b]) b === 9 && !this.multi ? this.onPause?.() : this.overdrive(); this.pad[b] = d; }
  }
  singing(t) {
    const r = this.mic.read(); let l = -1; if (r) { l = this.judge.sing(t - this.mic.lag, r.midi); this.voice = l >= 0 ? l : ((Math.round(r.midi) % 12) / 11) * 3; this.quiet = 0; } else { this.quiet = (this.quiet || 0) + 1; if (this.quiet > 6) this.voice = null; }
    if (l >= 0) { const n = this.judge.lanes[l].find((x, i) => i >= this.judge.head[l] && x.state === 'wait'); if (n) { const ev = this.judge.press(l, Math.min(t, n.t + 0.03)); if (ev.type === 'hit') this.on(ev); } }
    for (let i = 0; i < 4; i++) { const h = this.judge.holding[i]; if (!h) continue; const ok = r && Math.abs(((((r.midi - h.midi) % 12) + 18) % 12) - 6) <= 2; h.lost = ok ? 0 : (h.lost || 0) + 1; if (h.lost > 22) { const ev = this.judge.release(i, t); if (ev) this.on(ev); } }
  }
  autoplay(t) { this.byAuto = true; for (let l = 0; l < 5; l++) { const L = this.judge.lanes[l]; const h = this.judge.holding[l]; if (this.down[l] && !h) this.down[l] = false; for (const x of L) if (x.state === 'wait' && x.t <= t && t - x.t < 0.4) { this.autoT = x.t + (Math.random() - 0.5) * 0.05; this.press(l, performance.now()); break; }  } if (this.judge.charge > 0.6) this.overdrive(); this.byAuto = false; }

  frame(now) {
    if (this.paused) { this.scene.frame(this.view(this.pausedAt, now, true), now); return; }
    const t = this.time(now), J = this.judge; this.gamepad(); if (this.auto) this.autoplay(t); if (this.mic) this.singing(t);
    if (this.resumeAt != null && t >= this.resumeAt) this.resumeAt = null; if (this.resumeAt == null) for (const ev of J.update(t)) this.on(ev);
    for (let l = 0; l < 4; l++) if (J.holding[l]) this.scene.tick(l, J.od);
    for (const g of Object.values(this.ghosts)) g.update(t, now);
    const c = this.count(t); if (c && c.n !== this.lastCount) { this.lastCount = c.n; this.engine.stick(c.n === 1); }
    if (this.session) this.netFrame(now, t); this.scene.frame(this.view(t, now), now);
    const last = this.chart.at(-1), end = Math.min(this.song.duration - 0.2, (last ? last.t + last.dur : 0) + 4); if (t > Math.max(end, this.song.duration - 1.5)) this.finish();
  }
  count(t) { const b = this.song.beats, spb = (b[4] - b[0]) / 4 || 0.5, first = this.song.upload ? 0 : b[0], left = (first - t) / spb; return left > 0 && left <= 4 ? { n: Math.ceil(left), f: left - Math.floor(left) } : null; }
  netFrame(now, t) {
    const J = this.judge, net = this.session.net; if (now - this.sent > 85) { this.sent = now; net.set({ s: Math.round(J.score), k: J.combo, h: Math.round(J.life * 20) / 20, hc: J.hits, ln: this.scene.press.findIndex((v) => v > 0.4), o: J.od, dn: J.down, rv: Math.round(J.revive * 10) / 10, pb: this.slots.slice(-6), ac: Math.round(J.accuracy * 1000) / 1000, st: J.stars, mx: J.max }); }
    let ods = 0; for (const p of net.others()) { const s = p.s, m = this.seen.get(p.id) || { hc: s.hc || 0, hitAt: -1e4 }; this.seen.set(p.id, m); if (s.hc > m.hc) { if (J.down && J.lift(0.012 * Math.min(6, s.hc - m.hc) * (s.o ? 3 : 1))) this.up(); m.hc = s.hc; m.hitAt = now; if (s.ln >= 0) m.lane = s.ln; } else if (s.hc < m.hc) m.hc = s.hc; if (s.o) ods++; if (s.dn && !m.dn) this.scene.banner(`${upper(s.n)} IS DOWN`, rgb('#ff5a5f'), 'KEEP HITTING NOTES TO LIFT THEM'); m.dn = s.dn; if (s.em && s.em[1] !== m.em) { if (m.em !== undefined) m.emAt = now; m.em = s.em[1]; } else if (m.em === undefined) m.em = null; }
    const was = J.bandBoost; J.bandBoost = J.od ? 1 + 0.5 * ods : 1; if (J.bandBoost > was) this.scene.banner(`BAND OVERDRIVE ${J.bandBoost * 2}x`, rgb('#8ffcff'), 'EVERYONE AT ONCE'); this.checkLock(); void t;
  }
  view(t, now) {
    const J = this.judge, s = this.song, sec = s.sections.findLast((x) => x.t <= t), beat = beatPos(s.beats, t); let from = this.firstNote; while (from < J.notes.length && J.notes[from].t + J.notes[from].dur < t - 0.4) from++; this.firstNote = from;
    const band = []; if (this.session) for (const p of this.session.net.others()) { if (p.s.run !== this.session.cfg?.run || !PARTS.includes(p.s.p)) continue; const m = this.seen.get(p.id) || {}, g = this.ghosts[p.s.p]; band.push({ id: p.id, part: p.s.p, name: upper(p.s.n), color: rgb(COLORS[p.s.c % 8 || 0]), hitAt: m.hitAt, lane: m.lane ?? g.lane, hits: p.s.hc, sing: now - (m.hitAt || -1e4) < 400 ? g.sing || 0.5 : 0, down: p.s.dn, revive: p.s.rv, od: p.s.o, combo: p.s.k, emote: now - (m.emAt ?? -1e5) < 2200 ? EMOTES[p.s.em?.[0]] : null }); }
    for (const p of PARTS) if (band.length < 4 && p !== this.part && !band.some((b) => b.part === p)) band.push(this.ghosts[p]);
    let players = []; if (this.multi) players = this.session.players().filter((p) => p.s.run === this.session.cfg?.run).map((p) => ({ name: upper(p.s.n), score: p.id === this.session.net.me ? Math.round(J.score) : Math.round(+p.s.s || 0), down: p.s.dn, me: p.id === this.session.net.me, color: rgb(COLORS[p.s.c % 8 || 0]) })).sort((a, b) => b.score - a.score);
    return { t, beat, playing: true, energy: sec ? sec.energy : 0.3, level: this.engine.level(), notes: J.notes, from, down: this.down, od: J.od, fallen: J.down, band, voice: this.mic ? this.voice : null, keys: this.settings.labels(), hud: { score: J.score, combo: J.combo, mult: J.mult, stars: J.stars, life: J.life, charge: J.charge, odLeft: J.od ? (J.odUntil - t) / (J.odUntil - J.odFrom) : 0, odKey: 'ENTER FOR OVERDRIVE', progress: Math.max(0, Math.min(1, t / s.duration)), fell: J.down, revive: J.revive, count: this.count(t), players } };
  }
  finish() { const J = this.judge, o = [...J.offs].sort((a, b) => a - b); this.session?.net.set({ s: Math.round(J.score), ac: Math.round(J.accuracy * 1000) / 1000, st: J.stars, bs: J.best, fin: this.session.cfg?.run || 1, o: false }); this.stop(); this.onEnd({ score: Math.round(J.score), stars: J.stars, accuracy: J.accuracy, best: J.best, count: J.count, locks: this.locks, full: J.count.miss === 0, lean: o.length ? o[o.length >> 1] * 1000 : 0 }); }
}
export const EMOTES = ['HELL YEAH', 'SOLO!', 'HELP', 'ENCORE!'];
export { multFor };
