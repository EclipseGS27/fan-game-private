// Serves the game and relays each player's state to the rest of their room.
// It never judges a hit: that happens on the player's machine, so a slow
// connection cannot make the game feel late.

import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
import { WebSocketServer } from 'ws';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), 'public');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2', '.png': 'image/png', '.txt': 'text/plain; charset=utf-8', '.json': 'application/json' };
const MAX_PLAYERS = 8, MAX_SONG = 40e6, MAX_META = 8e6, MAX_SONGS_PER_ROOM = 3, MAX_ROOMS = 200, MAX_STATE = 16e3;
const rooms = new Map(); // code -> { peers: Map(id -> {ws, key, state}), songs: Map(id -> {bytes, meta}), timer }

const body = (req, max) => new Promise((res, rej) => { const parts = []; let n = 0; req.on('data', (c) => { n += c.length; if (n > max) { rej(Object.assign(new Error('too big'), { code: 413 })); req.resume(); } else parts.push(c); }); req.on('end', () => res(Buffer.concat(parts))); req.on('error', rej); });

async function handle(req, res) {
  const url = new URL(req.url, 'http://x'), path = decodeURIComponent(url.pathname), send = (code, data = '', type = 'text/plain') => { res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store' }); res.end(data); };
  if (path === '/api/hello') return send(200, JSON.stringify({ game: 'dead-encore' }), TYPES['.json']);
  const m = /^\/api\/song\/([A-Z]{4})\/(up-[0-9a-f]{16})(\/meta)?$/.exec(path);
  if (m) {
    const room = rooms.get(m[1]); if (!room) return send(404);
    if (req.method === 'PUT') {
      if (![...room.peers.values()].some((p) => p.key === req.headers['x-key'])) return send(403);
      const data = await body(req, m[3] ? MAX_META : MAX_SONG); const s = room.songs.get(m[2]) || {}; room.songs.delete(m[2]); s[m[3] ? 'meta' : 'bytes'] = data; room.songs.set(m[2], s);
      while (room.songs.size > MAX_SONGS_PER_ROOM) room.songs.delete(room.songs.keys().next().value); return send(204);
    }
    const d = room.songs.get(m[2])?.[m[3] ? 'meta' : 'bytes']; return d ? send(200, d, m[3] ? TYPES['.json'] : 'application/octet-stream') : send(404);
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(405);
  const file = normalize(join(ROOT, path === '/' ? 'index.html' : path)); if (!file.startsWith(ROOT + sep)) return send(403);
  try { if (!(await stat(file)).isFile()) return send(404, 'Not found'); const data = await readFile(file); res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream', 'cache-control': 'no-cache' }); res.end(req.method === 'HEAD' ? '' : data); } catch { send(404, 'Not found'); }
}

export function createServer() {
  const server = http.createServer((req, res) => handle(req, res).catch((e) => { if (!res.headersSent) res.writeHead(e.code === 413 ? 413 : 500); res.end(); }));
  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: MAX_STATE }); let next = 1;
  wss.on('connection', (ws, req) => {
    const q = new URL(req.url, 'http://x').searchParams, code = (q.get('room') || '').toUpperCase(), key = (q.get('key') || '').slice(0, 64), no = (why) => { ws.send(JSON.stringify({ y: 'no', why })); ws.close(); };
    if (!/^[A-Z]{4}$/.test(code) || !key) return no('Room codes are four letters.');
    let room = rooms.get(code); if (!room) { if (rooms.size >= MAX_ROOMS) return no('The server is full. Try again in a bit.'); rooms.set(code, (room = { peers: new Map(), songs: new Map() })); }
    clearTimeout(room.timer);
    const all = (msg, but) => { const s = JSON.stringify(msg); for (const [id, p] of room.peers) if (id !== but && p.ws.readyState === 1) p.ws.send(s); };
    let id = [...room.peers].find(([, p]) => p.key === key)?.[0]; // the same player coming back after a drop
    if (id) { const old = room.peers.get(id); clearTimeout(old.gone); old.ws.removeAllListeners('close'); old.ws.terminate(); }
    else { if (room.peers.size >= MAX_PLAYERS) return no('That room already has eight players.'); id = 'p' + next++; }
    const me = { ws, key, state: room.peers.get(id)?.state || {} }; room.peers.set(id, me);
    ws.send(JSON.stringify({ y: 'hi', id, peers: Object.fromEntries([...room.peers].filter(([i]) => i !== id).map(([i, p]) => [i, p.state])) }));
    ws.alive = true; ws.on('pong', () => (ws.alive = true)); ws.on('error', () => {}); let budget = 120, last = Date.now();
    ws.on('message', (raw) => {
      const t = Date.now(); budget = Math.min(120, budget + (t - last) * 0.06); last = t; if (--budget < 0) return;
      let m; try { m = JSON.parse(raw); } catch { return; } if (m?.y !== 's' || typeof m.p !== 'object' || !m.p || Array.isArray(m.p)) return;
      const merged = { ...me.state, ...m.p }; if (JSON.stringify(merged).length > MAX_STATE) return; me.state = merged; all({ y: 's', id, p: m.p }, id);
    });
    ws.on('close', () => { me.gone = setTimeout(() => { room.peers.delete(id); all({ y: 'x', id }); if (!room.peers.size) room.timer = setTimeout(() => rooms.get(code) === room && !room.peers.size && rooms.delete(code), 60000).unref(); }, 5000).unref(); });
  });
  const beat = setInterval(() => { for (const ws of wss.clients) { if (!ws.alive) { ws.terminate(); continue; } ws.alive = false; ws.ping(); } }, 15000).unref();
  server.on('close', () => clearInterval(beat)); return server;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = +process.env.PORT || 4666;
  createServer().listen(port, () => {
    console.log(`Dead Encore is on at http://localhost:${port}`);
    for (const list of Object.values(os.networkInterfaces())) for (const a of list) if (a.family === 'IPv4' && !a.internal) console.log(`  same wifi: http://${a.address}:${port}`);
  });
}
