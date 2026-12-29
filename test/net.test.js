import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from '../server.js';
import { ServerNet } from '../public/js/net/net.js';
import { Session } from '../public/js/net/session.js';
import WebSocket from 'ws';
globalThis.WebSocket ??= WebSocket;
const wait = async (fn, ms = 4000) => { const t = Date.now(); while (!fn()) { if (Date.now() - t > ms) throw new Error('timed out: ' + fn); await new Promise((r) => setTimeout(r, 15)); } };

test('two players meet, share a clock, start together, and survive the host leaving', async (t) => {
  const server = createServer(); await new Promise((r) => server.listen(0, r)); const port = server.address().port; globalThis.location = { href: `http://127.0.0.1:${port}/` };
  const mk = (n, creator) => new Session(new ServerNet()).join('BONE', { n, p: 'guitar', d: 'easy' }, creator);
  const a = await mk('Ana', true), b = await mk('Bo', false); t.after(() => { a.leave(); b.leave(); server.closeAllConnections(); server.close(); });
  await wait(() => a.players().length === 2 && b.players().length === 2);
  assert.ok(a.isHost); assert.ok(!b.isHost);
  await wait(() => b.samples.length > 3); assert.ok(Math.abs(b.off) < 0.02, `same machine, so the clock offset should be about zero, got ${b.off}`);
  a.setCfg({ song: { id: 'neon-ossuary' } }); await wait(() => b.cfg?.song?.id === 'neon-ossuary');
  a.start(); await wait(() => b.cfg.phase === 'load'); a.loaded(); b.loaded();
  await wait(() => a.cfg.phase === 'play' && b.cfg.phase === 'play');
  assert.ok(Math.abs(a.toLocal(a.cfg.at) - b.toLocal(b.cfg.at)) < 0.02);
  b.net.set({ s: 4200, k: 31 }); await wait(() => a.net.others()[0].s.s === 4200);
  b.net.ws.close(); await wait(() => b.net.online === false); await wait(() => b.net.online); assert.equal(b.players().length, 2, 'a dropped player comes back as themselves');
  a.leave(); await wait(() => b.players().length === 1, 8000); assert.ok(b.isHost); assert.equal(b.cfg.song.id, 'neon-ossuary', 'the new leader keeps the song');
});
