// Opening the containers songs come in: .zip and .osz, .sng, and folders.
// A "file" here is {path, read()}, so nothing is unpacked before it is needed.

const MAX = 250e6; // unpacked size of any single file

export function text(b) {
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b);
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(b);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { return new TextDecoder('windows-1252').decode(b); }
}

async function inflate(b) {
  const r = new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader(), parts = []; let n = 0;
  for (;;) { const { done, value } = await r.read(); if (done) break; n += value.length; if (n > MAX) { r.cancel().catch(() => {}); throw new Error('That archive unpacks to something far too big.'); } parts.push(value); }
  const out = new Uint8Array(n); n = 0; for (const p of parts) { out.set(p, n); n += p.length; } return out;
}

export function unzip(b) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength); let e = b.length - 22; const stop = Math.max(0, e - 65535);
  while (e >= stop && v.getUint32(e, true) !== 0x06054b50) e--;
  if (e < stop || e < 0) throw new Error('That archive is damaged or did not finish downloading.');
  const files = []; let p = v.getUint32(e + 16, true);
  for (let i = v.getUint16(e + 10, true); i > 0; i--) {
    if (p + 46 > b.length || v.getUint32(p, true) !== 0x02014b50) throw new Error('That archive is damaged or did not finish downloading.');
    const flags = v.getUint16(p + 8, true), how = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true), nl = v.getUint16(p + 28, true), at = v.getUint32(p + 42, true);
    const path = text(b.subarray(p + 46, p + 46 + nl)).replace(/\\/g, '/'); p += 46 + nl + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
    if (path.endsWith('/')) continue;
    files.push({ path, read: async () => {
      if (flags & 1) throw new Error('That archive has a password on it.');
      if (at + 30 > b.length) throw new Error('That archive is damaged.');
      const s = at + 30 + v.getUint16(at + 26, true) + v.getUint16(at + 28, true), raw = b.subarray(s, s + size);
      if (how === 0) return raw; if (how === 8) return inflate(raw); throw new Error('That archive uses a compression this game cannot open. Unpack it and add the folder.');
    } });
  }
  return files;
}

// Clone Hero's single-file songs. Layout: github.com/mdsitton/SngFileFormat
export function unsng(b) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), mask = b.subarray(10, 26), u64 = (p) => Number(v.getBigUint64(p, true)), bad = () => new Error('That .sng file is damaged.');
  if (text(b.subarray(0, 6)) !== 'SNGPKG') throw bad();
  try {
    let p = 26; const metaEnd = p + 8 + u64(p); p += 8; const meta = [], str = (n) => { if (n < 0 || p + n > b.length) throw bad(); const s = text(b.subarray(p, p + n)); p += n; return s; };
    for (let n = u64(p), i = ((p += 8), 0); i < n; i++) { const k = str((p += 4, v.getInt32(p - 4, true))), val = str((p += 4, v.getInt32(p - 4, true))); meta.push(`${k} = ${val}`); }
    p = metaEnd + 8; const files = [];
    for (let n = u64(p), i = ((p += 8), 0); i < n; i++) {
      const path = str(b[p++]).replace(/\\/g, '/'), len = u64(p), at = u64(p + 8); p += 16; if (at + len > b.length) throw bad();
      files.push({ path, read: async () => { const o = b.slice(at, at + len); for (let j = 0; j < o.length; j++) o[j] ^= mask[j & 15] ^ (j & 255); return o; } });
    }
    const ini = new TextEncoder().encode(['[song]', ...meta].join('\n')); return [...files.filter((f) => f.path.toLowerCase() !== 'song.ini'), { path: 'song.ini', read: async () => ini }];
  } catch (e) { throw e instanceof RangeError ? bad() : e; }
}
