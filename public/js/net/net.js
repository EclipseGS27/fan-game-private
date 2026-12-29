// One idea, three carriers. Every player owns a small state object that
// everyone in the room can see; nothing else is ever sent. Lost or late
// updates heal themselves because the next one carries the whole truth.

class Base {
  constructor() { this.peers = new Map(); this.me = null; this.state = {}; this.listeners = []; }
  on(fn) { this.listeners.push(fn); return () => (this.listeners = this.listeners.filter((f) => f !== fn)); }
  changed() { for (const f of this.listeners) f(this); }
  others() { return [...this.peers.values()].filter((p) => p.id !== this.me); }
  all() { return [...this.peers.values()]; }
}

export class SoloNet extends Base { // alone, no network at all
  constructor() { super(); this.kind = 'solo'; this.me = 'me'; this.online = true; }
  async join(_code, init) { this.state = { ...init }; this.peers.set('me', { id: 'me', s: this.state }); return this; }
  set(p) { Object.assign(this.state, p); this.changed(); }
  leave() { this.listeners = []; }
}

export class ServerNet extends Base { // the game's own server, over a websocket
  constructor() { super(); this.kind = 'server'; this.key = Math.random().toString(36).slice(2) + Date.now().toString(36); }
  static async available() { try { const r = await fetch('api/hello', { signal: AbortSignal.timeout(2500) }); return r.ok && (await r.json()).game === 'dead-encore'; } catch { return false; } }
  join(code, init) { this.code = code; this.state = { ...init }; return new Promise((res, rej) => { this.open(res, rej); }); }
  open(res, rej) {
    const u = new URL('ws', location.href); u.protocol = u.protocol.replace('http', 'ws'); u.search = ''; u.hash = ''; u.searchParams.set('room', this.code); u.searchParams.set('key', this.key);
    const ws = (this.ws = new WebSocket(u)); let ready = false;
    ws.onmessage = ({ data }) => {
      const m = JSON.parse(data);
      if (m.y === 'no') { this.done = true; rej?.(new Error(m.why)); ws.close(); return; }
      if (m.y === 'hi') { ready = true; this.tries = 0; this.online = true; this.me = m.id; this.peers.clear(); for (const [id, s] of Object.entries(m.peers)) this.peers.set(id, { id, s }); this.peers.set(m.id, { id: m.id, s: this.state }); ws.send(JSON.stringify({ y: 's', p: this.state })); this.changed(); res?.(this); return; }
      if (m.y === 's') { const p = this.peers.get(m.id); if (p) Object.assign(p.s, m.p); else this.peers.set(m.id, { id: m.id, s: m.p }); }
      if (m.y === 'x') this.peers.delete(m.id);
      this.changed();
    };
    ws.onclose = () => { this.online = false; if (this.done) return; if (!ready && rej && !this.tries) { rej(new Error('Could not reach the game server.')); this.done = true; return; } this.tries = (this.tries || 0) + 1; this.changed(); if (this.tries < 12) setTimeout(() => this.done || this.open(), Math.min(4000, 300 * this.tries)); };
  }
  set(p, now = false) {
    Object.assign(this.state, p); this.out = Object.assign(this.out || {}, p); this.changed();
    const send = () => { clearTimeout(this.timer); this.timer = null; if (this.ws?.readyState === 1 && this.out) { this.ws.send(JSON.stringify({ y: 's', p: this.out })); this.out = null; } };
    if (now) send(); else this.timer ??= setTimeout(send, 40);
  }
  leave() { this.done = true; this.listeners = []; this.ws?.close(); }
  async share(song) { // hand an uploaded song to the rest of the band
    const base = `api/song/${this.code}/${song.id}`, meta = { title: song.title, artist: song.artist, world: song.world, analysis: song.analysis };
    for (const [u, body] of [[base + '/meta', JSON.stringify(meta)], [base, song.bytes]]) { const r = await fetch(u, { method: 'PUT', body, headers: { 'x-key': this.key } }); if (!r.ok) throw new Error(r.status === 413 ? 'That file is over 40 MB, which is too big to share with the band.' : 'The song could not be shared with the band.'); }
  }
  async fetchSong(id) { const base = `api/song/${this.code}/${id}`; for (let i = 0; i < 40; i++) { const m = await fetch(base + '/meta'), a = m.ok && (await fetch(base)); if (a && a.ok) return { bytes: await a.arrayBuffer(), meta: await m.json() }; await new Promise((r) => setTimeout(r, 750)); } throw new Error('The host’s song never arrived.'); }
}

export class RoomNet extends Base { // inside a published Claude page: the page's own live room
  constructor(room) { super(); this.kind = 'room'; this.lobby = room; }
  static async available() { if (!window.claude?.use) return null; try { return await Promise.race([window.claude.use('room'), new Promise((r) => setTimeout(() => r(null), 15000))]); } catch { return null; } }
  async join(code, init) {
    this.code = code; this.state = { ...init }; this.room = await this.lobby.join(code.toLowerCase()); await this.room.presence(this.state);
    await new Promise((res) => {
      const done = setTimeout(res, 1800);
      this.off = this.room.onPeers(({ peers }) => {
        this.peers.clear(); for (const p of peers) { if (p.kind !== 'viewer') continue; if (p.sameTab) { this.me = p.peer; this.peers.set(p.peer, { id: p.peer, s: this.state }); } else if (p.presence && typeof p.presence.n === 'string') this.peers.set(p.peer, { id: p.peer, s: p.presence }); }
        if (this.me && this.peers.size > 1) { clearTimeout(done); setTimeout(res, 150); } this.changed();
      }, () => { this.online = false; this.changed(); });
      this.offC = this.room.onConnection((c) => { this.online = c; this.changed(); });
    });
    if (!this.me) throw new Error('Could not join the room. Check that you are signed in to Claude.'); return this;
  }
  set(p) { Object.assign(this.state, p); this.room.presence(p).catch(() => {}); this.changed(); }
  leave() { this.off?.(); this.offC?.(); this.listeners = []; this.room?.leave().catch(() => {}); }
}
