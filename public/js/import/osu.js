// Reads osu! beatmaps. Format: osu.ppy.sh/wiki/osu!_File_Formats/Osu_(file_format)

import { fitLanes, tidy } from './lanes.js';
import { KICK } from '../chart/chart.js';

const MODES = ['osu!', 'osu!taiko', 'osu!catch', 'osu!mania'], clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function parseOsu(src) {
  const m = { version: +/osu file format v(\d+)/.exec(src)?.[1] || 14, points: [], objects: [], kv: {} }; let sec = '';
  for (const raw of src.split(/\r?\n/)) {
    const line = raw.trim(); if (!line || line.startsWith('//')) continue; if (/^\[.+\]$/.test(line)) { sec = line.slice(1, -1); continue; }
    if (sec === 'TimingPoints') { const f = line.split(','), t = +f[0], len = +f[1]; if (!Number.isFinite(t) || Number.isNaN(len)) continue; m.points.push({ t, len, red: f[6] === undefined ? len > 0 : f[6].trim() !== '0', kiai: !!(+f[7] & 1) }); }
    else if (sec === 'HitObjects') { const f = line.split(','), o = { x: +f[0], y: +f[1], t: +f[2], type: +f[3], snd: +f[4] || 0, f }; if (Number.isFinite(o.t) && Number.isFinite(o.type)) m.objects.push(o); }
    else { const i = line.indexOf(':'); if (i > 0) m.kv[line.slice(0, i).trim()] = line.slice(i + 1).trim(); }
  }
  const k = m.kv, shift = m.version < 5 ? 24 : 0; // very old maps run 24 ms early
  for (const p of m.points) p.t = (p.t + shift) / 1000; m.points.sort((a, b) => a.t - b.t); m.objects.sort((a, b) => a.t - b.t);
  m.mode = +k.Mode || 0; m.modeName = MODES[m.mode] || 'osu!'; m.keys = clamp(Math.round(+k.CircleSize || 4), 1, 18); m.name = k.Version || 'Normal'; m.audio = (k.AudioFilename || '').replace(/\\/g, '/'); m.title = k.Title || k.TitleUnicode || ''; m.artist = k.Artist || k.ArtistUnicode || ''; m.mapper = k.Creator || '';
  const reds = m.points.filter((p) => p.red && p.len > 0), beatAt = (t) => clamp((reds.findLast((p) => p.t <= t + 0.001) || reds[0] || { len: 500 }).len, 60, 3000);
  const sv = (t) => { const p = m.points.findLast((q) => !q.red && q.t <= t + 0.001), r = m.points.findLast((q) => q.red && q.t <= t + 0.001); return p && p.len < 0 && !(r?.t > p.t) ? clamp(-100 / p.len, 0.1, 10) : 1; }, mult = +k.SliderMultiplier || 1.4;
  for (const o of m.objects) {
    o.t = (o.t + shift) / 1000; o.dur = 0;
    if (o.type & 2) { const turns = clamp(+o.f[6] || 1, 1, 200), len = +o.f[7] || 0; o.dur = clamp(((len * turns) / (mult * 100 * sv(o.t))) * beatAt(o.t) / 1000, 0, 60) || 0; o.slider = true; }
    else if (o.type & 8) { o.dur = clamp(((+o.f[5] || 0) + shift) / 1000 - o.t, 0, 60); o.spin = true; } else if (o.type & 128) o.dur = clamp((parseInt(o.f[5], 10) + shift) / 1000 - o.t || 0, 0, 60);
  }
  m.reds = reds; return m;
}

// Every beat of the song, following the map's own timing points.
export function osuBeats(m, end) {
  const r = m.reds.map((p) => ({ t: p.t, len: clamp(p.len, 60, 3000) / 1000 })); if (!r.length) r.push({ t: 0, len: 0.5 }); const out = [];
  for (let t = r[0].t - r[0].len; t >= 0; t -= r[0].len) out.unshift(t); // the bar lines still line up in fours below
  while (out.length % 4) out.shift();
  r.forEach((p, i) => { const stop = r[i + 1]?.t ?? end + 1; for (let k = 0, t = p.t; t < stop - p.len * 0.3 && out.length < 20000; t = p.t + ++k * p.len) if (t >= 0) out.push(t); });
  const time = new Map(); r.forEach((p, i) => { const b = Math.round(60 / p.len), d = Math.min(end, r[i + 1]?.t ?? end) - p.t; if (d > 0) time.set(b, (time.get(b) || 0) + d); });
  return { beats: out.length > 4 ? out : Array.from({ length: Math.ceil(end * 2) }, (_, i) => i / 2), bpm: [...time].sort((a, b) => b[1] - a[1])[0]?.[0] || 120 };
}

export function osuNotes(m) {
  const O = m.objects, out = [], hold = (o) => (o.dur >= 0.28 ? o.dur : 0);
  if (m.mode === 3) { // one column per key: four keys are already our four lanes
    const col = (o) => clamp(Math.floor((o.x * m.keys) / 512), 0, m.keys - 1); if (m.keys === 4) return tidy(O.map((o) => ({ t: o.t, lane: col(o), dur: hold(o) })));
    const mid = m.keys % 2 && m.keys > 4 ? (m.keys - 1) / 2 : -1, groups = []; // odd layouts have a thumb key: that is the kick bar
    for (const o of O) { const c = col(o); if (c === mid) { out.push({ t: o.t, lane: KICK, dur: 0 }); continue; } let g = groups.at(-1); if (!g || o.t - g.t > 0.004) groups.push((g = { t: o.t, n: [] })); if (!g.n.some((q) => q.c === c)) g.n.push({ c, o }); }
    for (const g of groups) { g.n.sort((a, b) => a.c - b.c); while (g.n.length > 4) g.n.splice(2, 1); g.pos = g.n.map((q) => q.c / Math.max(1, m.keys - 1)); }
    fitLanes(groups).forEach((ls, i) => ls.forEach((lane, k) => out.push({ t: groups[i].t, lane, dur: hold(groups[i].n[k].o) }))); return tidy(out);
  }
  if (m.mode === 1) { // dons on the inside, kats on the outside, hands alternating; big ones add the kick
    let hand = 0, last = -9; const hit = (t, kat, big) => { hand = t - last > 0.5 ? 0 : 1 - hand; last = t; out.push({ t, lane: kat ? (hand ? 3 : 0) : hand ? 2 : 1, dur: 0 }); if (big) out.push({ t, lane: KICK, dur: 0 }); };
    for (const o of O) { if (o.spin || o.slider) { const n = clamp(Math.round(o.dur / 0.15), 1, 200); for (let i = 0; i < n; i++) hit(o.t + (o.dur * i) / n, false, false); } else hit(o.t, !!(o.snd & 10), !!(o.snd & 4)); } return tidy(out);
  }
  const play = O.filter((o) => !o.spin), lanes = fitLanes(play.map((o) => ({ t: o.t, pos: [clamp(o.x / 512, 0, 1)] })), { alternate: true });
  play.forEach((o, i) => { const next = play[i + 1]?.t ?? 1e9, [lane] = lanes[i]; const dur = Math.min(hold(o), next - o.t - 0.08); out.push({ t: o.t, lane, dur }); if (o.snd & 4) out.push({ t: o.t, lane: lane < 2 ? lane + 2 : lane - 2, dur }); });
  for (const o of O) if (o.spin && o.dur > 0.3) out.push({ t: o.t, lane: 1, dur: o.dur }, { t: o.t, lane: 2, dur: o.dur }); return tidy(out);
}

const per = (n) => { if (n.length < 2) return 0; const t = [...new Set(n.map((x) => x.t))]; return t.length / Math.max(10, t.at(-1) - t[0]); };
// A set can hold any number of difficulties; spread them over our four.
export function slotDiffs(maps) {
  const list = maps.map((m) => ({ notes: osuNotes(m), label: m.name })).filter((x) => x.notes.length > 4).sort((a, b) => per(a.notes) - per(b.notes)), names = ['easy', 'normal', 'hard', 'expert'], out = {};
  if (list.length >= 4) names.forEach((d, i) => (out[d] = list[Math.round((i * (list.length - 1)) / 3)]));
  else { let cap = 4; for (const x of list.reverse()) { const r = per(x.notes), i = Math.min(cap - 1, r < 1.3 ? 0 : r < 2.3 ? 1 : r < 3.8 ? 2 : 3); if (i < 0) break; out[names[i]] = x; cap = i; } }
  return out;
}

export function osuSong(maps) {
  const by = [0, 1, 2, 3].map((k) => maps.filter((m) => m.mode === k)), pick = (...o) => by[o.find((k) => by[k].length)], parts = {};
  const main = pick(0, 3, 2), keys = pick(3, 0, 2); if (main) { parts.guitar = slotDiffs(main); parts.piano = keys === main ? parts.guitar : slotDiffs(keys); } if (by[1].length) parts.drums = slotDiffs(by[1]);
  const m = (main || by[1])[0], kiai = []; for (const p of m.points) { const on = !!kiai.length && kiai.at(-1).on; if (p.kiai !== on) kiai.push({ t: Math.max(0, p.t), on: p.kiai }); }
  return { kind: 'osu', title: m.title, artist: m.artist, credit: m.mapper, parts, audio: [{ role: 'back', name: m.audio }], beats: (end) => osuBeats(m, end), kiai };
}
