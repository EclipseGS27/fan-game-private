import test from 'node:test';
import assert from 'node:assert/strict';
import { Judge, SingJudge } from '../public/js/game/judge.js';

const n = (t, lane = 0, dur = 0, od) => ({ t, lane, dur, od, midi: 60 });

test('grades by distance from the beat', () => {
  const j = new Judge([n(1), n(2), n(3), n(4)], 'hard');
  assert.equal(j.press(0, 1.01).grade, 'perfect');
  assert.equal(j.press(0, 1.94).grade, 'great');
  assert.equal(j.press(0, 3.11).grade, 'ok');
  assert.equal(j.press(0, 3.5).type, 'ghost');
  assert.equal(j.update(4.2)[0].type, 'miss');
  assert.equal(j.combo, 0);
});
test('chords need every lane, order does not matter', () => {
  const j = new Judge([n(1, 0), n(1, 3)], 'normal');
  j.press(3, 1.02); j.press(0, 0.98);
  assert.equal(j.combo, 2);
});
test('holds score over time and can be dropped', () => {
  const j = new Judge([n(1, 1, 2)], 'normal');
  j.update(0.99); j.press(1, 1); j.update(1.2); const a = j.score; j.update(1.4);
  assert.ok(j.score > a);
  assert.equal(j.release(1, 1.5).type, 'drop');
  const b = j.score; j.update(1.8); assert.equal(j.score, b);
});
test('a perfect phrase charges Overdrive, a missed note spoils it', () => {
  const ns = [n(1, 0, 0, 1), n(1.5, 1, 0, 1), n(3, 0, 0, 2), n(3.5, 1, 0, 2)];
  const j = new Judge(ns, 'normal');
  j.press(0, 1); assert.equal(j.press(1, 1.5).phrase, true);
  assert.ok(j.charge > 0.3);
  j.press(0, 3); j.update(4); assert.ok(j.charge < 0.4);
  assert.equal(j.overdrive(4), true); j.update(4.1); assert.equal(j.mult, 2);
});
test('falling, then being revived by playing or by the band', () => {
  const ns = Array.from({ length: 60 }, (_, i) => n(1 + i * 0.5, i % 4));
  const j = new Judge(ns, 'normal');
  const ev = j.update(12); assert.ok(ev.some((e) => e.fell)); assert.ok(j.down);
  assert.equal(j.lift(0.5), false); assert.equal(j.lift(0.6), true); assert.equal(j.down, false);
});
test('joining mid-song skips what already went by', () => {
  const j = new Judge([n(1), n(2), n(9)], 'easy', { from: 5 });
  assert.deepEqual(j.update(8), []); assert.equal(j.press(0, 9).type, 'hit');
});
test('an all-perfect run reaches five stars', () => {
  const ns = Array.from({ length: 100 }, (_, i) => n(1 + i * 0.3, i % 4));
  const j = new Judge(ns, 'hard'); for (const x of ns) { j.update(x.t); j.press(x.lane, x.t); }
  assert.ok(j.stars >= 5); assert.equal(j.accuracy, 1);
});
test('singing matches any octave', () => {
  const j = new SingJudge([n(1, 2, 0.5)], 'normal');
  assert.equal(j.sing(1.1, 48.5), 2); assert.equal(j.sing(1.1, 65), -1);
});
