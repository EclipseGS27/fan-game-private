import test from 'node:test';
import assert from 'node:assert/strict';
import { zip, sng, chart, midi, osu } from './packs.js';
import { findSongs, describe, packedCharts } from '../public/js/import/index.js';
import { parseOsu, osuNotes, osuBeats, slotDiffs } from '../public/js/import/osu.js';
import { fitLanes, soften, tidy } from '../public/js/import/lanes.js';
import { heroAudio, heroSong, parseMidi } from '../public/js/import/clonehero.js';
import { DIFFS } from '../public/js/chart/chart.js';

const file = (path, b) => ({ path, read: async () => (typeof b === 'string' ? new TextEncoder().encode(b) : b) }), near = (a, b, e = 0.002) => assert.ok(Math.abs(a - b) < e, `${a} is not ${b}`);
const heard = { sections: [{ t: 0, name: '', energy: 0.5 }], parts: { guitar: [], bass: [], drums: [], vocals: [], piano: [] }, key: 'C', world: 'inferno' };
const playable = (notes) => { const end = [0, 0, 0, 0, 0]; for (const n of notes) { assert.ok(n.lane >= 0 && n.lane <= 4 && n.t >= 0); assert.ok(n.t >= end[n.lane], `overlap at ${n.t}`); end[n.lane] = n.t + n.dur + 0.04; } };

test('osu! timing: circles, sliders with their speed changes, and spinners', () => {
  const m = parseOsu(osu({ title: 'T', artist: 'A', version: 'Hard', bpm: 120, t0: 1000, points: ['2000,-50,4,2,1,60,0,1', '4000,-100,4,2,1,60,0,0'], objects: ['100,100,1000,1,0', '300,100,1500,2,0,L|440:100,1,140', '300,100,2000,2,0,L|440:100,2,140', '256,192,5000,12,0,7000,0:0:0:0:'] }));
  assert.deepEqual(m.objects.map((o) => o.t), [1, 1.5, 2, 5]); near(m.objects[1].dur, 0.5); near(m.objects[2].dur, 0.5); near(m.objects[3].dur, 2);
  const { beats, bpm } = osuBeats(m, 10); assert.equal(bpm, 120); near(beats.find((b) => b >= 0.999), 1); near(beats[9] - beats[8], 0.5); playable(osuNotes(m));
});
test('osu!mania with four keys keeps every column', () => {
  const m = parseOsu(osu({ title: 'T', artist: 'A', version: '4K', mode: 3, bpm: 120, objects: ['64,192,1000,1,0', '192,192,1100,1,0', '320,192,1200,1,0', '448,192,1300,128,0,2300:0:0:0:0:'] })), n = osuNotes(m);
  assert.deepEqual(n.map((x) => x.lane), [0, 1, 2, 3]); near(n[3].dur, 1);
});
test('fast osu! streams never repeat a lane, and movement keeps its direction', () => {
  const m = parseOsu(osu({ title: 'T', artist: 'A', version: 'X', bpm: 180, objects: Array.from({ length: 64 }, (_, i) => `${200 + (i % 8) * 6},100,${1000 + i * 83},1,0`) })), n = osuNotes(m);
  assert.equal(n.length, 64); for (let i = 1; i < 64; i++) assert.notEqual(n[i].lane, n[i - 1].lane);
  assert.deepEqual(fitLanes([{ t: 0, pos: [0] }, { t: 0.3, pos: [0.3] }, { t: 0.6, pos: [0.6] }, { t: 0.9, pos: [1] }]).flat(), [0, 1, 2, 3]);
});
test('difficulties are ordered by how busy they are', () => {
  const mk = (v, gap) => parseOsu(osu({ title: 'T', artist: 'A', version: v, bpm: 120, objects: Array.from({ length: 80 }, (_, i) => `${(i * 97) % 512},100,${1000 + i * gap},1,0`) })), s = slotDiffs([mk('Extra', 150), mk('Easy', 1000), mk('Normal', 500), mk('Insane', 220), mk('Hard', 330)]);
  assert.equal(s.easy.label, 'Easy'); assert.equal(s.expert.label, 'Extra'); assert.deepEqual(Object.keys(slotDiffs([mk('Extra', 150)])), ['expert']);
});

const RUN = [0, 1, 2, 3, 4, 3, 2, 1], frets = Array.from({ length: 96 }, (_, i) => ({ tick: i * 192, n: RUN[i % 8], len: i % 8 === 4 ? 150 : 0 }));
const text = (o = {}) => chart({ name: 'Bone Song', artist: 'Us', bpm: 120, tracks: { ExpertSingle: [...frets, { tick: 96 * 192, n: 7 }, { tick: 97 * 192, n: 0 }, { tick: 97 * 192, n: 2 }, { tick: 97 * 192, n: 5 }], ExpertDrums: [{ tick: 0, n: 0 }, { tick: 0, n: 1 }, { tick: 192, n: 2 }, { tick: 192, n: 66 }, { tick: 384, n: 3 }, { tick: 576, n: 4 }] }, power: [[0, 768]], sections: [[0, 'Intro'], [3840, 'Verse 1'], [7680, 'Chorus']], ...o });
test('Clone Hero .chart: frets, open notes, drums, Star Power and offset', () => {
  const s = heroSong({ chart: text({ offset: 0.25 }), names: ['song.ogg', 'guitar.ogg', 'notes.chart'] }), g = s.parts.guitar.expert.notes, d = s.parts.drums.expert.notes;
  assert.equal(s.title, 'Bone Song'); near(g[0].t, 0.25); near(g[1].t, 0.75); playable(g); assert.equal(g.length, 99); assert.equal(g.filter((n) => n.lane === 4).length, 1); assert.equal(g.filter((n) => n.od).length, 4); near(g[4].dur, 150 / 384);
  for (let i = 1; i < 96; i++) if (RUN[i % 8] > RUN[(i - 1) % 8]) assert.ok(g[i].lane >= g[i - 1].lane, 'up went down'); else assert.ok(g[i].lane <= g[i - 1].lane, 'down went up');
  assert.deepEqual(d.map((n) => n.lane), [0, 4, 1, 2, 3]); assert.equal(s.sections[2].name, 'Chorus');
  near(heroSong({ chart: text(), ini: { delay: '-200' }, names: [] }).parts.guitar.expert.notes[0].t, 0.3);
});
test('Clone Hero .mid: every difficulty, running status, sustain cutoff and vocals', () => {
  const b = midi({ bpm: 120, tracks: { 'PART GUITAR': [...[60, 72, 84, 96].flatMap((B) => frets.map((f) => ({ tick: (f.tick * 5) / 2, n: B + f.n, len: f.len ? 400 : 100 }))), { tick: 0, n: 116, len: 1000 }], 'PART VOCALS': Array.from({ length: 20 }, (_, i) => ({ tick: i * 480, n: 60 + (i % 5), len: 400 })) } });
  const s = heroSong({ midi: b, names: ['song.ogg'] }); for (const d of DIFFS) assert.equal(s.parts.guitar[d].notes.length, 96); const g = s.parts.guitar.expert.notes; near(g[1].t, 0.5); assert.equal(g[0].dur, 0); near(g[4].dur, 400 / 960); assert.equal(g.filter((n) => n.od).length, 3); assert.equal(s.sing.length, 20); near(s.sing[2].t, 1);
  assert.equal(parseMidi(b).tracks.drums, undefined); assert.throws(() => parseMidi(new Uint8Array(20)));
});
test('audio files are matched to instruments', () => {
  const r = (l) => heroAudio(l).map((x) => x.name + ':' + x.role).join(' ');
  assert.equal(r(['song.ogg', 'guitar.ogg', 'rhythm.ogg', 'drums_1.ogg', 'preview.ogg', 'album.png']), 'drums_1.ogg:drums guitar.ogg:guitar rhythm.ogg:bass song.ogg:back'); assert.equal(r(['guitar.ogg', 'notes.chart']), 'guitar.ogg:back'); assert.equal(r(['My Tune.mp3']), 'My Tune.mp3:back');
});
test('songs are found in archives, folders and .sng files, and the same song always gets the same chart', async () => {
  const wav = new Uint8Array(5000).fill(7), inside = { 'notes.chart': text(), 'song.ini': '[song]\nname = <color=#fff>Bone</color> Song\nartist=Us', 'song.ogg': wav, 'guitar.ogg': wav }, folder = Object.fromEntries(Object.entries(inside).map(([k, v]) => ['Us - Bone Song/' + k, v]));
  const maps = { 'a.osu': osu({ title: 'Map', artist: 'A', version: 'Easy', bpm: 120, audio: 'Audio.MP3', objects: Array.from({ length: 40 }, (_, i) => `${(i * 97) % 512},100,${1000 + i * 500},1,0`) }), 'audio.mp3': wav, 'bg.jpg': wav };
  const { songs, problems } = await findSongs([file('x.osz', zip(maps)), file('pack.zip', zip(folder)), file('one.sng', sng({ name: 'Bone Song', artist: 'Us' }, inside)), ...Object.entries(folder).map(([k, v]) => file('Songs/' + k, v)), file('bad.osz', new Uint8Array(50)), file('c.rar', wav)]);
  assert.equal(songs.length, 4); assert.equal(problems.length, 2); const all = []; for (const s of songs) all.push(await s.open()); const hero = all.filter((s) => s.kind === 'hero'); assert.equal(hero.length, 3);
  for (const h of hero) { assert.equal(h.title, 'Bone Song'); assert.deepEqual(h.bytes, hero[0].bytes); assert.deepEqual(h.charts, hero[0].charts); assert.equal(h.files.length, 2); }
  for (const s of all) { const a = JSON.parse(JSON.stringify(describe(s, heard, 60))), c = packedCharts(a, 60), p = s.kind === 'hero' ? 'guitar' : 'piano'; let last = 0; for (const d of DIFFS) { playable(c[p][d].notes); assert.ok(c[p][d].count >= last); last = c[p][d].count; } assert.ok(c[p].easy.count > 5); }
  await assert.rejects((await findSongs([file('y.osu', maps['a.osu'])])).songs[0].open(), /audio file is missing/);
});
test('easier versions only use notes from the original', () => {
  const n = tidy(Array.from({ length: 400 }, (_, i) => ({ t: 1 + i * 0.11, lane: i % 5, dur: 0 }))), beats = Array.from({ length: 100 }, (_, i) => i * 0.44); let last = 1e9; for (const d of ['hard', 'normal', 'easy']) { const s = soften(n, beats, d); assert.ok(s.length > 20 && s.length < last); last = s.length; for (const x of s) assert.ok(n.some((y) => y.t === x.t && y.lane === x.lane)); }
});
test('tempo changes in the middle of a Clone Hero song are followed', () => {
  const src = text().replace('0 = B 120000', '0 = B 120000\r\n  1920 = B 60000\r\n  3840 = B 240000\r\n  5760 = B 120000'), g = heroSong({ chart: src, names: [] }).parts.guitar.expert.notes;
  near(g[9].t, 4.5); near(g[10].t, 5); near(g[15].t, 10); near(g[20].t, 15); near(g[24].t, 16); near(g[30].t, 17.5); near(g[34].t, 19.5);
});
