// Who is in the band, who leads, what song is next, and a clock everyone shares.
// Works the same on every carrier in net.js.

const now = () => performance.now() / 1000;
const num = (v, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
export const newCode = () => Array.from({ length: 4 }, () => 'BCDFGHJKLMNPQRSTVWXZ'[(Math.random() * 20) | 0]).join('');

export class Session {
  constructor(net) { this.net = net; this.off = 0; this.samples = []; this.seq = 0; this.cbs = {}; this.cfg = null; }
  on(ev, fn) { (this.cbs[ev] ??= []).push(fn); return this; }
  fire(ev, a) { for (const f of this.cbs[ev] || []) f(a); }
  async join(code, me, creator) {
    this.code = code; await this.net.join(code, { ...me, j: creator ? 0 : Date.now(), r: false, ld: 0, run: 0, s: 0, k: 0, h: 0.7, hc: 0 });
    this.net.on(() => this.sync()); this.sync(); let n = 0; const ping = () => { if (this.dead) return; if (!this.isHost) this.net.set({ pg: [++this.seq, now()] }, true); this.timer = setTimeout(ping, ++n < 10 ? 220 : 2500); }; ping(); return this;
  }
  get host() { let best = null; for (const p of this.net.all()) if (!best || num(p.s.j, 9e15) < num(best.s.j, 9e15) || (num(p.s.j, 9e15) === num(best.s.j, 9e15) && p.id < best.id)) best = p; return best; }
  get isHost() { return this.host?.id === this.net.me; }
  get me() { return this.net.state; }
  players() { return this.net.all().sort((a, b) => num(a.s.j) - num(b.s.j) || (a.id < b.id ? -1 : 1)); }
  hostTime() { return now() + (this.isHost ? 0 : this.off); }
  toLocal(t) { return t - (this.isHost ? 0 : this.off); } // host time to performance seconds
  // Updates can arrive while one is being handled, so run again instead of nesting.
  sync() {
    if (this.busy) { this.again = true; return; }
    this.busy = true; try { let n = 0; do { this.again = false; this.pass(); } while (this.again && ++n < 6); } finally { this.busy = false; }
    this.fire('change');
  }
  pass() {
    const h = this.host; if (!h) return;
    if (this.isHost) {
      if (this.wasHost === false) { this.wasHost = true; this.net.set({ cfg: this.cfg ? { ...this.cfg, at: this.cfg.at != null ? this.cfg.at - this.off : null } : null }); this.off = 0; } // the old leader left: carry on where they stopped
      this.wasHost = true; const po = { ...(this.net.state.po || {}) }; let ch = false;
      for (const p of this.net.others()) if (Array.isArray(p.s.pg) && po[p.id]?.[0] !== p.s.pg[0]) { po[p.id] = [p.s.pg[0], now()]; ch = true; }
      if (ch) { for (const id of Object.keys(po)) if (!this.net.peers.has(id)) delete po[id]; this.net.set({ po }, true); }
    } else {
      if (this.hostId !== h.id) this.samples = [];
      this.wasHost = false; const r = h.s.po?.[this.net.me], pg = this.net.state.pg;
      if (r && pg && r[0] === pg[0] && this.got !== r[0]) { this.got = r[0]; const rtt = now() - pg[1]; this.samples.push({ rtt, off: num(r[1]) + rtt / 2 - now() }); if (this.samples.length > 14) this.samples.shift(); const s = [...this.samples].sort((a, b) => a.rtt - b.rtt).slice(0, 3); this.off = s.reduce((a, b) => a + b.off, 0) / s.length; this.rtt = s[0].rtt; }
    }
    this.hostId = h.id; const cfg = h.s.cfg || null, key = JSON.stringify(cfg); if (key !== this.cfgKey) { const old = this.cfg; this.cfgKey = key; this.cfg = cfg; this.fire('cfg', { cfg, old }); }
    if (this.isHost && this.cfg?.phase === 'load') { const wait = this.players().some((p) => p.s.ld !== this.cfg.run); if (!wait || now() - this.loadAt > 45) this.setCfg({ phase: 'play', at: now() + 4.2 }); }
  }
  setCfg(p) { if (this.isHost) this.net.set({ cfg: { mode: 'band', phase: 'lobby', run: 0, song: null, at: null, ...(this.net.state.cfg || {}), ...p } }, true); }
  start() { if (!this.isHost || !this.cfg?.song) return; this.loadAt = now(); this.setCfg({ phase: 'load', run: Date.now() % 1e9, at: null }); setTimeout(() => this.dead || this.sync(), 45500); }
  loaded() { this.net.set({ ld: this.cfg.run }, true); }
  synced() { return this.isHost || this.samples.length > 0; }
  leave() { this.dead = true; clearTimeout(this.timer); this.net.leave(); this.cbs = {}; }
}
