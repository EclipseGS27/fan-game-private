// Builds osu! and Clone Hero songs in their real file formats, for tests.
import { deflateRawSync, crc32 } from 'node:zlib';
const enc = (s) => (typeof s === 'string' ? new TextEncoder().encode(s) : s), cat = (...a) => new Uint8Array(Buffer.concat(a.map((x) => Buffer.from(enc(x)))));

export function zip(files) {
  const out = [], dir = []; let at = 0;
  for (const [name, data] of Object.entries(files)) {
    const raw = Buffer.from(enc(data)), n = Buffer.from(name), z = deflateRawSync(raw), how = z.length < raw.length ? 8 : 0, body = how ? z : raw, crc = crc32 ? crc32(raw) : 0, h = Buffer.alloc(30), c = Buffer.alloc(46);
    h.writeUInt32LE(0x04034b50); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x800, 6); h.writeUInt16LE(how, 8); h.writeUInt32LE(crc, 14); h.writeUInt32LE(body.length, 18); h.writeUInt32LE(raw.length, 22); h.writeUInt16LE(n.length, 26);
    c.writeUInt32LE(0x02014b50); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x800, 8); c.writeUInt16LE(how, 10); c.writeUInt32LE(crc, 16); c.writeUInt32LE(body.length, 20); c.writeUInt32LE(raw.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(at, 42);
    out.push(h, n, body); dir.push(c, n); at += 30 + n.length + body.length;
  }
  const d = Buffer.concat(dir), e = Buffer.alloc(22), k = Object.keys(files).length; e.writeUInt32LE(0x06054b50); e.writeUInt16LE(k, 8); e.writeUInt16LE(k, 10); e.writeUInt32LE(d.length, 12); e.writeUInt32LE(at, 16); return new Uint8Array(Buffer.concat([...out, d, e]));
}
export function sng(meta, files) {
  const mask = Buffer.from(Array.from({ length: 16 }, (_, i) => (i * 37 + 11) & 255)), u64 = (n) => { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(n)); return b; }, i32 = (n) => { const b = Buffer.alloc(4); b.writeInt32LE(n); return b; };
  const m = Buffer.concat([u64(Object.keys(meta).length), ...Object.entries(meta).flatMap(([k, v]) => [i32(Buffer.byteLength(k)), Buffer.from(k), i32(Buffer.byteLength(String(v))), Buffer.from(String(v))])]), list = Object.entries(files).map(([k, v]) => [k, Buffer.from(enc(v))]);
  const idx = 8 + list.reduce((a, [k]) => a + 17 + Buffer.byteLength(k), 0); let at = 26 + 8 + m.length + 8 + idx + 8; const rows = [u64(list.length)], body = [];
  for (const [k, v] of list) { rows.push(Buffer.from([Buffer.byteLength(k)]), Buffer.from(k), u64(v.length), u64(at)); at += v.length; body.push(Buffer.from(v.map((x, i) => x ^ mask[i & 15] ^ (i & 255)))); }
  const f = Buffer.concat(body); return cat('SNGPKG', new Uint8Array([1, 0, 0, 0]), mask, u64(m.length), m, u64(idx), ...rows, u64(f.length), f);
}
// Fret or pad notes [{tick, n, len}] per section, on a fixed tempo.
export function chart({ name, artist, bpm, offset = 0, res = 192, tracks, power = [], sections = [] }) {
  const sec = (h, l) => `[${h}]\r\n{\r\n${l.map((x) => '  ' + x).join('\r\n')}\r\n}\r\n`;
  return '\ufeff' + sec('Song', [`Name = "${name}"`, `Artist = "${artist}"`, `Offset = ${offset}`, `Resolution = ${res}`]) + sec('SyncTrack', ['0 = TS 4', `0 = B ${Math.round(bpm * 1000)}`]) + sec('Events', sections.map(([k, s]) => `${k} = E "section ${s}"`)) + Object.entries(tracks).map(([h, l]) => sec(h, [...l.map((n) => [n.tick, `N ${n.n} ${n.len || 0}`]), ...power.map(([a, len]) => [a, `S 2 ${len}`])].sort((a, b) => a[0] - b[0]).map(([k, v]) => `${k} = ${v}`))).join('');
}
export function midi({ bpm, res = 480, tracks }) { // tracks: {name: [{tick, n, len}]}
  const vlq = (n) => { const o = [n & 127]; while ((n >>= 7)) o.unshift((n & 127) | 128); return o; }, trk = (ev) => { let last = 0, run = 0; const b = []; for (const [k, d] of ev) { b.push(...vlq(k - last)); last = k; if (d[0] < 0xf0 && d[0] === run) b.push(...d.slice(1)); else b.push(...d); if (d[0] < 0xf0) run = d[0]; } b.push(0, 0xff, 0x2f, 0); const h = Buffer.alloc(8); h.write('MTrk'); h.writeUInt32BE(b.length, 4); return Buffer.concat([h, Buffer.from(b)]); };
  const us = Math.round(6e7 / bpm), text = (t, s) => [0xff, t, ...vlq(Buffer.byteLength(s)), ...Buffer.from(s)], head = Buffer.alloc(14); head.write('MThd'); head.writeUInt32BE(6, 4); head.writeUInt16BE(1, 8); head.writeUInt16BE(1 + Object.keys(tracks).length, 10); head.writeUInt16BE(res, 12);
  return new Uint8Array(Buffer.concat([head, trk([[0, text(3, 'tempo')], [0, [0xff, 0x51, 3, us >> 16, (us >> 8) & 255, us & 255]]]), ...Object.entries(tracks).map(([name, l]) => trk([[0, text(3, name)], ...l.flatMap((n) => [[n.tick, [0x90, n.n, 100]], [n.tick + Math.max(1, n.len || 1), [0x90, n.n, 0]]]).sort((a, b) => a[0] - b[0] || a[1][2] - b[1][2])]))]));
}
export function osu({ title, artist, version, mode = 0, keys = 4, audio = 'audio.mp3', bpm, t0 = 0, sv = 1.4, points = [], objects }) {
  return `osu file format v14\r\n\r\n[General]\r\nAudioFilename: ${audio}\r\nAudioLeadIn: 0\r\nMode: ${mode}\r\n\r\n[Metadata]\r\nTitle:${title}\r\nArtist:${artist}\r\nCreator:Test Mapper\r\nVersion:${version}\r\n\r\n[Difficulty]\r\nHPDrainRate:5\r\nCircleSize:${keys}\r\nOverallDifficulty:7\r\nApproachRate:9\r\nSliderMultiplier:${sv}\r\nSliderTickRate:1\r\n\r\n[Events]\r\n//Background and Video events\r\n0,0,"bg.jpg",0,0\r\n\r\n[TimingPoints]\r\n${[`${t0},${60000 / bpm},4,2,1,60,1,0`, ...points].join('\r\n')}\r\n\r\n[HitObjects]\r\n${objects.join('\r\n')}\r\n`;
}
