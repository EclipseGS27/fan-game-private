// Reads Clone Hero songs: notes.chart or notes.mid, song.ini and one audio file per instrument.
// Formats: thenathannator.github.io/GuitarGame_ChartFormats

import { fitLanes, tidy } from './lanes.js';
import { KICK } from '../chart/chart.js';

const DIFF = { Easy: 'easy', Medium: 'normal', Hard: 'hard', Expert: 'expert' };
const clean = (s) => String(s || '').replace(/<[^>]*>/g, '').trim();

export function parseIni(src) { const o = {}; for (const l of src.split(/\r?\n/)) { const m = /^\s*([^;#[=][^=]*?)\s*=\s*(.*?)\s*$/.exec(l); if (m) o[m[1].toLowerCase()] = m[2]; } return o; }

function clock(tempos, res) { // tempos: [tick, microseconds per quarter]
  const map = []; for (const [k, us] of tempos.sort((a, b) => a[0] - b[0])) { if (!(us > 0)) continue; const p = map.at(-1); if (p && p.k === k) { p.us = us; continue; } map.push({ k, us, t: p ? p.t + ((k - p.k) * p.us) / res / 1e6 : 0 }); }
  if (!map.length || map[0].k > 0) { const us = 5e5, first = map[0]; if (first) { const d = (first.k * us) / res / 1e6; for (const m of map) m.t += d; } map.unshift({ k: 0, us, t: 0 }); }
  return { map, at: (k) => { let lo = 0, hi = map.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (map[m].k <= k) lo = m; else hi = m - 1; } const p = map[lo]; return p.t + ((k - p.k) * p.us) / res / 1e6; } };
}

// Both readers give the same thing: tracks[part][diff] = {notes: [{k, n, len}], power: [[from, to]]}
// where n is a fret (0-4, 7 for open) or a drum pad (0 kick, 1-5).
export function parseChart(src) {
  const secs = {}; let cur = null; for (const raw of src.split(/\r?\n/)) { const l = raw.trim(); const h = /^\[(.+)\]$/.exec(l); if (h) secs[h[1]] = cur = []; else if (cur && l && l !== '{' && l !== '}') { const i = l.indexOf('='); if (i > 0) cur.push([l.slice(0, i).trim(), l.slice(i + 1).trim()]); } }
  if (!secs.Song || !secs.SyncTrack) throw new Error('That notes.chart file has no timing in it.');
  const song = Object.fromEntries(secs.Song.map(([k, v]) => [k.toLowerCase(), v.replace(/^"|"$/g, '')])), res = +song.resolution || 192, tempos = [];
  for (const [k, v] of secs.SyncTrack) { const f = v.split(/\s+/); if (f[0] === 'B') tempos.push([+k, 6e10 / +f[1]]); }
  const tracks = {}, sections = [], names = { guitar: ['Single', 'DoubleGuitar'], bass: ['DoubleBass', 'DoubleRhythm'], piano: ['Keyboard'], drums: ['Drums'] };
  for (const [part, list] of Object.entries(names)) { const code = list.find((c) => Object.keys(DIFF).some((d) => secs[d + c]?.some(([, v]) => v.startsWith('N ')))); if (!code) continue; tracks[part] = {}; for (const [d, to] of Object.entries(DIFF)) { const s = secs[d + code]; if (!s) continue; const t = (tracks[part][to] = { notes: [], power: [] }); for (const [k, v] of s) { const f = v.split(/\s+/); if (f[0] === 'N' && (part === 'drums' ? +f[1] <= 5 : +f[1] <= 4 || +f[1] === 7)) t.notes.push({ k: +k, n: +f[1], len: +f[2] || 0 }); else if (f[0] === 'S' && +f[1] === 2) t.power.push([+k, +k + Math.max(1, +f[2] || 0)]); } } }
  for (const [k, v] of secs.Events || []) { const m = /^E\s+"\[?(?:section|prc)[ _](.+?)\]?"$/.exec(v); if (m) sections.push([+k, m[1].replace(/_/g, ' ')]); }
  const streams = []; for (const [k, role] of Object.entries({ musicstream: 'song', guitarstream: 'guitar', rhythmstream: 'rhythm', bassstream: 'bass', keysstream: 'keys', drumstream: 'drums', drum2stream: 'drums_2', drum3stream: 'drums_3', drum4stream: 'drums_4', vocalstream: 'vocals', crowdstream: 'crowd' })) if (song[k]) streams.push([role, song[k].replace(/\\/g, '/').split('/').pop()]);
  return { res, tempos, tracks, sections, song, streams, offset: +song.offset || 0 };
}

export function parseMidi(b, ini = {}) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), tag = (p) => String.fromCharCode(...b.subarray(p, p + 4)); if (b.length < 14 || tag(0) !== 'MThd') throw new Error('That notes.mid file is damaged.');
  const res = v.getUint16(12); if (res & 0x8000) throw new Error('That notes.mid file counts time in a way this game cannot read.');
  const tempos = [], sections = [], raw = {}; let p = 8 + v.getUint32(4);
  while (p + 8 <= b.length) {
    const end = Math.min(b.length, p + 8 + v.getUint32(p + 4)), isTrack = tag(p) === 'MTrk'; p += 8; if (!isTrack) { p = end; continue; }
    const tr = { name: '', notes: [], opens: [], flags: new Set() }, on = new Map(), open = {}; let k = 0, run = 0; const vlq = () => { let n = 0, c; do { c = b[p++]; n = n * 128 + (c & 127); } while (c & 128 && p < end); return n; };
    while (p < end) {
      k += vlq(); let s = b[p]; if (s & 128) p++; else s = run; // keep running status even after a meta event: many charts rely on it
      if (s === 0xff) { const ty = b[p++], n = vlq(), d = b.subarray(p, p + n); p += n; if (ty === 0x51) tempos.push([k, (d[0] << 16) | (d[1] << 8) | d[2]]); else if (ty >= 1 && ty <= 7) { const s2 = new TextDecoder().decode(d).trim(); if (ty === 3 && !tr.name) tr.name = s2; else { const m = /^\[?(?:section|prc)[ _](.+?)\]?$/.exec(s2); if (m) sections.push([k, m[1].replace(/_/g, ' ')]); if (/ENHANCED_OPENS/.test(s2)) tr.flags.add('opens'); } } if (ty === 0x2f) break; }
      else if (s === 0xf0 || s === 0xf7) { const n = vlq(), d = b.subarray(p, p + n); p += n; if (d[0] === 0x50 && d[1] === 0x53 && d[2] === 0 && d[3] === 0 && d[5] === 1) for (const q of d[4] === 255 ? [0, 1, 2, 3] : [d[4]]) { if (d[6]) open[q] = k; else if (open[q] != null) { tr.opens.push([q, open[q], k]); delete open[q]; } } }
      else if (s >= 0x80 && s < 0xf0) { run = s; const hi = s >> 4, a = b[p++], c = hi === 12 || hi === 13 ? 0 : b[p++]; if (hi === 9 && c) { const l = on.get(a) || []; l.push(k); on.set(a, l); } else if (hi === 8 || hi === 9) { const st = on.get(a)?.shift(); if (st != null) tr.notes.push({ k: st, n: a, len: k - st }); } }
      else break;
    }
    p = end; tr.name = tr.name.toUpperCase(); if (tr.name) raw[tr.name] ??= tr;
  }
  const tracks = {}, cut = +ini.sustain_cutoff_threshold >= 0 ? +ini.sustain_cutoff_threshold : res / 3 + 1, base = { easy: 60, normal: 72, hard: 84, expert: 96 }, used = (tr) => tr?.notes.some((n) => n.n >= 60 && n.n <= 102);
  const names = { guitar: ['PART GUITAR', 'T1 GEMS', 'PART GUITAR COOP'], bass: ['PART BASS', 'PART RHYTHM'], piano: ['PART KEYS'], drums: ['PART DRUMS', 'PART DRUM', 'PART DRUMS_2X'] };
  for (const [part, list] of Object.entries(names)) {
    const tr = raw[list.find((n) => used(raw[n]))]; if (!tr) continue; tracks[part] = {}; const pow = +(ini.multiplier_note || ini.star_power_note) || (tr.notes.some((n) => n.n === 116) ? 116 : 103), power = tr.notes.filter((n) => n.n === pow).map((n) => [n.k, n.k + n.len]);
    ['easy', 'normal', 'hard', 'expert'].forEach((d, q) => {
      const B = base[d], notes = []; for (const n of tr.notes) { let f = n.n - B; if (part === 'drums') { if (f < 0 || f > 5) continue; notes.push({ k: n.k, n: f, len: 0 }); continue; } if (f === -1 && tr.flags.has('opens')) f = 7; else if (f < 0 || f > 4) continue; else if (tr.opens.some((o) => o[0] === q && n.k >= o[1] && n.k < Math.max(o[2], o[1] + 1))) f = 7; notes.push({ k: n.k, n: f, len: n.len < cut ? 0 : n.len }); }
      if (notes.length) tracks[part][d] = { notes: notes.sort((x, y) => x.k - y.k), power };
    });
  }
  const vox = raw['PART VOCALS'] || raw.HARM1 || raw['PART HARM1'], sing = vox?.notes.filter((n) => n.n >= 36 && n.n <= 84).sort((x, y) => x.k - y.k);
  return { res, tempos, tracks, sections, song: {}, streams: [], offset: 0, sing: sing?.length > 10 ? sing : null };
}

const near = (list) => { const out = []; for (const n of list) { const g = out.at(-1); if (g && n.k === g.k) { if (!g.n.some((q) => q.n === n.n)) g.n.push(n); } else out.push({ k: n.k, n: [n] }); } return out; };

function toNotes(part, track, time) {
  const od = (k) => { const i = track.power.findIndex(([a, z]) => k >= a && k < z); return i < 0 ? undefined : i + 1; }, out = [], sorted = [...track.notes].sort((a, b) => a.k - b.k);
  if (part === 'drums') { // four pads fit exactly; a five-lane kit shares its last tom
    const groups = near(sorted); for (const g of groups) { const has = new Set(g.n.map((n) => n.n)); for (const n of g.n) out.push({ t: time(n.k), lane: n.n === 0 ? KICK : n.n === 5 ? (has.has(3) ? 3 : 2) : n.n - 1, dur: 0, od: od(n.k) }); } return tidy(out);
  }
  const groups = []; for (const g of near(sorted)) { const open = g.n.filter((n) => n.n === 7), f = g.n.filter((n) => n.n !== 7).sort((a, b) => a.n - b.n); if (open.length) out.push({ t: time(g.k), lane: KICK, dur: 0, od: od(g.k) }); if (!f.length) continue; if (f.length > 4) f.splice(2, 1); groups.push({ t: time(g.k), k: g.k, n: f, pos: f.map((n) => n.n / 4) }); }
  // A stretch that never touches one of the five frets fits as it is, so only full-neck riffs get squeezed.
  let i = 0; while (i < groups.length) { let j = i + 1; const used = new Set(groups[i].n.map((n) => n.n)); while (j < groups.length && j - i < 160 && (groups[j].t - groups[j - 1].t < 1.2 || j - i < 8)) { const add = groups[j].n.filter((n) => !used.has(n.n)); if (used.size + add.length > 4) break; add.forEach((n) => used.add(n.n)); j++; } if (used.size === 4 && j - i >= 12) { const r = [...used].sort((a, b) => a - b); for (let x = i; x < j; x++) groups[x].pos = groups[x].n.map((n) => r.indexOf(n.n) / 3); } i = j; }
  fitLanes(groups).forEach((ls, x) => ls.forEach((lane, y) => { const n = groups[x].n[y], t = groups[x].t; out.push({ t, lane, dur: n.len ? time(n.k + n.len) - t : 0, od: od(n.k) }); })); return tidy(out);
}

const ROLE = { guitar: 'guitar', bass: 'bass', keys: 'piano', song: 'back', crowd: 'back' };
export function heroAudio(names, streams = []) { // which file is whose instrument
  const isAudio = /\.(ogg|opus|mp3|wav|m4a|flac)$/i, list = [], byBase = (n) => n.replace(/\.[^.]+$/, '').toLowerCase();
  for (const n of names) if (isAudio.test(n)) { const b = byBase(n); let r = ROLE[b] || (/^drums(_\d)?$/.test(b) ? 'drums' : /^vocals(_\w+)?$/.test(b) ? 'vocals' : b === 'rhythm' ? 'rhythm' : null); if (!r) { const s = streams.find(([, f]) => f.toLowerCase() === n.toLowerCase())?.[0]; r = s && (ROLE[s] || s.replace(/_\d$/, '')); } if (r) list.push({ role: r, name: n }); }
  if (!list.length) { const any = names.filter((n) => isAudio.test(n) && byBase(n) !== 'preview'); if (any.length === 1) list.push({ role: 'back', name: any[0] }); }
  const bass = list.some((x) => x.role === 'bass'); for (const x of list) if (x.role === 'rhythm') x.role = bass ? 'back' : 'bass'; if (new Set(list.map((x) => x.role)).size === 1) for (const x of list) x.role = 'back'; // a lone file is the whole song
  return list.sort((a, b) => (a.name < b.name ? -1 : 1));
}

export function heroSong({ chart, midi, ini = {}, names }) {
  const c = chart ? parseChart(chart) : parseMidi(midi, ini), ck = clock(c.tempos, c.res), off = (+ini.delay || 0) / 1000 || c.offset, time = (k) => ck.at(k) + off, parts = {};
  for (const [part, ds] of Object.entries(c.tracks)) { parts[part] = {}; for (const [d, tr] of Object.entries(ds)) { const notes = toNotes(part, tr, time); if (notes.length) parts[part][d] = { notes }; } if (!Object.keys(parts[part]).length) delete parts[part]; }
  const sing = c.sing?.map((n) => ({ t: time(n.k), dur: time(n.k + n.len) - time(n.k), vel: 0.8, accent: false, notes: [n.n] })).filter((e) => e.t >= 0);
  if (!Object.keys(parts).length && !sing) throw new Error('That chart has no parts this game can play.');
  const beats = (end) => { const out = []; for (let k = 0; out.length < 20000; k += c.res) { const t = time(k); if (t > end + 1) break; if (t >= 0) out.push(t); } const span = {}; ck.map.forEach((m, i) => { const z = ck.map[i + 1]?.t ?? end; if (z > m.t) { const q = Math.round(6e7 / m.us); span[q] = (span[q] || 0) + z - m.t; } }); return { beats: out.length > 4 ? out : [0, 0.5, 1, 1.5, 2], bpm: +Object.entries(span).sort((a, b) => b[1] - a[1])[0]?.[0] || 120 }; };
  return { kind: 'hero', title: clean(ini.name || c.song.name), artist: clean(ini.artist || c.song.artist), credit: clean(ini.charter || ini.frets || c.song.charter), parts, sing, audio: heroAudio(names, c.streams), beats, sections: c.sections.map(([k, name]) => ({ t: Math.max(0, time(k)), name: clean(name) })) };
}
