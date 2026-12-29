// Things worth remembering on this device: settings, best scores, uploaded songs.
const KEY = 'dead-encore'; let mem = {}; try { mem = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { /* private mode */ }
export const save = (k, v) => { mem[k] = v; try { localStorage.setItem(KEY, JSON.stringify(mem)); } catch { /* fine */ } };
export const load = (k, d) => (mem[k] === undefined ? d : mem[k]);

const db = () => new Promise((res, rej) => { const r = indexedDB.open(KEY, 1); r.onupgradeneeded = () => r.result.createObjectStore('songs', { keyPath: 'id' }); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
const run = async (mode, fn) => { try { const d = await db(); return await new Promise((res, rej) => { const q = fn(d.transaction('songs', mode).objectStore('songs')); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); }); } catch { return null; } };
export const songs = { all: async () => { try { const d = await db(); return await new Promise((res, rej) => { const out = [], q = d.transaction('songs').objectStore('songs').openCursor(); q.onerror = () => rej(q.error); q.onsuccess = () => { const c = q.result; if (!c) return res(out); out.push({ ...c.value, bytes: null }); c.continue(); }; }); } catch { return []; } }, // everything but the audio, which is fetched when needed
  put: (v) => run('readwrite', (s) => s.put(v)), get: (id) => run('readonly', (s) => s.get(id)), del: (id) => run('readwrite', (s) => s.delete(id)) };
