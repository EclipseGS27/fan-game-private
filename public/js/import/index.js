// Finds every osu! and Clone Hero song in whatever was dropped on the game,
// and packs each one into a single record that is stored, shared and played
// exactly like an ordinary upload: one block of audio bytes plus a description.

import { PARTS, DIFFS, makeAllCharts } from '../chart/chart.js';
import { unzip, unsng, text } from './files.js';
import { complete } from './lanes.js';
import { parseOsu, osuSong } from './osu.js';
import { parseIni, heroSong } from './clonehero.js';

const base = (p) => p.split('/').pop(), dir = (p) => p.slice(0, p.length - base(p).length);
const SONGFILE = /\.(osz|osu|sng|zip|chart|mid|midi|ini|olz)$/i;
export const isSongFile = (name) => SONGFILE.test(name);

// files: [{path, read}] -> [{name, open}] with one entry per song found
export async function findSongs(files) {
  const groups = new Map(), problems = []; let n = 0;
  const add = async (list, prefix, depth) => { for (const f of list) {
    const path = prefix + f.path, low = path.toLowerCase(); if (/(^|\/)(__macosx|\.)/.test(low)) continue;
    if (/\.(rar|7z)$/.test(low)) { problems.push(`${base(path)}: unpack it first, then add the folder.`); continue; }
    if (/\.(osz|olz|zip|sng)$/.test(low) && depth < 2) { try { const b = await f.read(); await add(low.endsWith('.sng') ? unsng(b) : unzip(b), `${path}#${n++}/`, depth + 1); } catch (e) { problems.push(`${base(path)}: ${e.message}`); } continue; }
    const d = dir(path); if (!groups.has(d)) groups.set(d, []); groups.get(d).push({ ...f, path });
  } };
  await add(files, '', 0); const songs = [];
  for (const [d, list] of groups) {
    const find = (re) => list.find((f) => re.test(base(f.path))), name = base(d.replace(/(#\d+)?\/$/, '')) || base(list[0].path), osu = list.filter((f) => /\.osu$/i.test(f.path)), notes = find(/^notes\.(chart|mid)$/i) || find(/\.chart$/i) || find(/\.mid$/i);
    if (osu.length) songs.push({ name, open: () => openOsu(osu, groups, d) }); else if (notes) songs.push({ name, open: () => openHero(notes, list, find(/^song\.ini$/i)) });
  }
  return { songs, problems };
}
async function openOsu(osu, groups, d) {
  const maps = []; for (const f of osu) { const m = parseOsu(text(await f.read())); if (m.objects.length) maps.push(m); } if (!maps.length) throw new Error('that beatmap is empty.');
  const tally = {}; for (const m of maps) tally[m.audio.toLowerCase()] = (tally[m.audio.toLowerCase()] || 0) + 1; const track = Object.entries(tally).sort((a, b) => b[1] - a[1])[0][0], s = osuSong(maps.filter((m) => m.audio.toLowerCase() === track));
  const all = [...groups].filter(([k]) => k.startsWith(d)).flatMap(([, l]) => l); s.audio = s.audio.map((a) => ({ ...a, file: all.find((f) => f.path.toLowerCase() === (d + a.name).toLowerCase()) })); return pack(s);
}
async function openHero(notes, list, ini) {
  const b = await notes.read(), isMid = /\.midi?$/i.test(notes.path), names = list.map((f) => base(f.path)), s = heroSong({ [isMid ? 'midi' : 'chart']: isMid ? b : text(b), ini: ini ? parseIni(text(await ini.read())) : {}, names });
  s.audio = s.audio.map((a) => ({ ...a, file: list[names.indexOf(a.name)] })); return pack(s);
}
async function pack(s) {
  if (!s.audio.length || s.audio.some((a) => !a.file)) throw new Error('the song’s audio file is missing. Add the whole folder or the original download, not just the chart.');
  const parts = [], files = []; let at = 0; for (const a of s.audio) { const b = await a.file.read(); files.push({ role: a.role, at, len: b.length }); parts.push(b); at += b.length; }
  const bytes = new Uint8Array(at); parts.forEach((b, i) => bytes.set(b, files[i].at)); const charts = {}; for (const [p, ds] of Object.entries(s.parts)) { charts[p] = {}; for (const [d, c] of Object.entries(ds)) charts[p][d] = { label: c.label, notes: c.notes.map(thinNote) }; }
  return { ...s, title: (s.title || 'Untitled').slice(0, 80), artist: (s.artist || 'Unknown artist').slice(0, 60), bytes, files, parts: undefined, audio: undefined, charts };
}
const r3 = (v) => Math.round(v * 1000) / 1000, thinNote = (n) => [r3(n.t), n.lane, r3(n.dur), n.od || 0, n.midi || 0], fatNote = ([t, lane, dur, od, midi]) => (od ? { t, lane, dur, od, midi } : { t, lane, dur, midi });

// Joins the imported chart with what the analyzer heard: it supplies the scenery and any missing parts.
export function describe(s, heard, duration) {
  const { beats, bpm } = s.beats(duration), nice = beats.map(r3), energy = (t) => (heard.sections.findLast((x) => x.t <= t) || heard.sections[0])?.energy ?? 0.5; let sections = heard.sections;
  if (s.sections?.length > 2) sections = s.sections.map((x, i) => { const z = s.sections[i + 1]?.t ?? duration; return { ...x, energy: (energy(x.t + 0.5) + energy((x.t + z) / 2)) / 2 }; });
  if (s.kiai?.length) { sections = sections.filter((x) => !(s.kiai.findLast((k) => k.t <= x.t)?.on)).map((x) => ({ ...x, energy: Math.min(0.8, x.energy) })); for (const k of s.kiai) sections.push({ t: k.t, name: k.on ? 'Chorus' : '', energy: k.on ? 1 : Math.min(0.7, energy(k.t)) }); sections.sort((a, b) => a.t - b.t); }
  if (!sections.length || sections[0].t > 0) sections = [{ t: 0, name: '', energy: 0.3 }, ...sections];
  const parts = {}; for (const p of PARTS) if (!s.charts[p]) parts[p] = p === 'vocals' && s.sing ? s.sing : heard.parts[p];
  return { bpm, beats: nice, sections, key: heard.key, world: heard.world, parts, files: s.files, charts: s.charts, kind: s.kind, credit: s.credit, sung: !!s.sing };
}
export function packedCharts(a, duration) {
  const out = makeAllCharts(a.parts, a.beats, duration);
  for (const [p, ds] of Object.entries(a.charts)) { const own = {}; for (const d of DIFFS) if (ds[d]) own[d] = { label: ds[d].label, notes: ds[d].notes.map(fatNote) }; const c = complete(own, a.beats, duration); if (c) out[p] = c; }
  if (a.sung) for (const d of DIFFS) out.vocals[d].own = true; return out;
}
