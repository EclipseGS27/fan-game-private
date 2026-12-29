import test from 'node:test';
import assert from 'node:assert/strict';
import { SONG_IDS, getSong } from '../public/js/audio/songs.js';
import { renderStem, mtof } from '../public/js/audio/synth.js';
import { analyze, SR } from '../public/js/chart/analyze.js';
import { makeAllCharts, PARTS, DIFFS } from '../public/js/chart/chart.js';
import { detectPitch } from '../public/js/audio/engine.js';

const check = (charts, label) => {
  for (const p of PARTS) {
    let last = 0;
    for (const d of DIFFS) {
      const { notes, count } = charts[p][d], at = `${label} ${p} ${d}`;
      assert.ok(count > 20, `${at}: only ${count} notes`);
      assert.ok(count >= last * 0.97, `${at}: fewer notes than the easier chart`); last = count;
      const end = [0, 0, 0, 0, 0];
      for (const n of notes) {
        assert.ok(n.lane >= 0 && n.lane <= 4 && Number.isFinite(n.t), at);
        assert.ok(n.t >= end[n.lane] + 0.05, `${at}: overlap at ${n.t}`); end[n.lane] = n.t + n.dur;
      }
      if (d === 'easy') { const ts = [...new Set(notes.map((n) => n.t))]; assert.equal(ts.length, notes.length, `${at}: chord on easy`); }
    }
  }
};
for (const id of SONG_IDS) test(`${id}: every part has a sane chart at every difficulty`, () => { const s = getSong(id); check(makeAllCharts(s.parts, s.beats, s.duration), id); });

test('strings are in tune', () => {
  for (const [part, m] of [['guitar', 57], ['bass', 40], ['piano', 60], ['vocals', 62]]) {
    const b = renderStem(part, [{ t: 0, dur: 1, notes: [m], vel: 0.8 }], 1.2, 44100, {}), r = detectPitch(b.slice(13000, 15048 + 2048), 44100);
    assert.ok(Math.abs(r.midi - m) < 0.35, `${part} wanted ${m} (${mtof(m)} Hz), heard ${r?.midi}`);
  }
});
test('an unknown song is heard at the right tempo, on the beat, and charted', () => {
  const s = getSong('pale-lantern'), secs = 45, mid = new Float32Array(secs * SR);
  for (const p of PARTS) { const b = renderStem(p, s.parts[p].filter((e) => e.t < secs), secs, SR, s.kit); for (let i = 0; i < mid.length; i++) mid[i] += b[i] * s.mix[p]; }
  const r = analyze(mid, new Float32Array(mid.length));
  assert.ok(Math.abs(r.bpm - s.bpm) < 0.5, `bpm ${r.bpm}`);
  const err = s.beats.filter((t) => t > 3 && t < secs - 2).map((t) => Math.min(...r.beats.map((b) => Math.abs(b - t)))).sort((a, b) => a - b);
  assert.ok(err[err.length >> 1] < 0.02, `median beat error ${err[err.length >> 1]}`);
  assert.equal(r.world, 'frost');
  check(makeAllCharts(r.parts, r.beats, secs), 'analysed');
});
