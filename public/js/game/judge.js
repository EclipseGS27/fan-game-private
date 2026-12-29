// The rules, with no drawing or sound: feed it presses, releases and time,
// and it reports what happened. Everything is judged on the player's own
// machine against the song clock, so network lag can never spoil a hit.

import { KICK } from '../chart/chart.js';

export const GRADES = { perfect: { win: 0.04, pts: 100 }, great: { win: 0.08, pts: 70 }, ok: { win: 0.125, pts: 40 } };
const LENIENCY = { easy: 1.25, normal: 1.1, hard: 1, expert: 0.92 };
const HOLD_PTS = 120; // per second held
export const multFor = (combo) => Math.min(4, 1 + Math.floor(combo / 10));

export class Judge {
  constructor(notes, diff, { from = -Infinity, stars = true } = {}) {
    this.len = LENIENCY[diff] ?? 1;
    this.strict = diff === 'hard' || diff === 'expert';
    this.notes = notes.map((n, i) => ({ ...n, i, state: n.t < from ? 'skip' : 'wait', held: 0 }));
    this.lanes = [0, 1, 2, 3, 4].map((l) => this.notes.filter((n) => n.lane === l && n.state === 'wait'));
    this.head = [0, 0, 0, 0, 0];
    this.holding = [null, null, null, null, null];
    this.miss0 = 0;
    this.score = 0; this.combo = 0; this.best = 0; this.hits = 0;
    this.count = { perfect: 0, great: 0, ok: 0, miss: 0 };
    this.offs = [];
    this.life = 0.7; this.down = false; this.revive = 0;
    this.charge = 0; this.odUntil = -1; this.now = -10;
    this.bandBoost = 1; // raised while bandmates overlap Overdrive
    this.phrase = {}; for (const n of this.notes) if (n.od && n.state === 'wait') (this.phrase[n.od] ??= { left: 0, ok: true }).left++;
    this.max = this.maxScore();
  }
  get od() { return this.now < this.odUntil; }
  get mult() { return multFor(this.combo) * (this.od ? 2 : 1) * this.bandBoost; }
  get total() { const c = this.count; return c.perfect + c.great + c.ok + c.miss; }
  get accuracy() { const c = this.count, t = this.total; return t ? (c.perfect + c.great * 0.7 + c.ok * 0.4) / t : 1; }
  maxScore() { // full combo of perfects without Overdrive: the yardstick for stars
    let s = 0, k = 0; for (const n of this.notes) if (n.state === 'wait') { k++; s += (100 + n.dur * HOLD_PTS) * multFor(k); } return s || 1;
  }
  get stars() { const r = this.score / this.max; return [0.12, 0.28, 0.46, 0.66, 0.86, 1.05].filter((x) => r >= x).length; }

  press(lane, t) {
    const L = this.lanes[lane]; let i = this.head[lane];
    while (i < L.length && L[i].state !== 'wait') i++;
    this.head[lane] = i;
    const w = GRADES.ok.win * this.len;
    let n = L[i];
    // If two notes are in reach, take the closer one rather than always the older.
    if (n && L[i + 1] && Math.abs(L[i + 1].t - t) < Math.abs(n.t - t) && Math.abs(L[i + 1].t - t) < w && t - n.t > GRADES.great.win) { this.missNote(n); n = L[i + 1]; }
    if (!n || Math.abs(n.t - t) > w) return this.ghost(lane, t);
    const d = t - n.t, a = Math.abs(d) / this.len;
    const grade = a <= GRADES.perfect.win ? 'perfect' : a <= GRADES.great.win ? 'great' : 'ok';
    n.state = 'hit'; n.grade = grade;
    this.hits++; this.combo++; this.best = Math.max(this.best, this.combo); this.count[grade]++;
    this.offs.push(d);
    const pts = this.down ? 0 : GRADES[grade].pts * this.mult;
    this.score += pts;
    if (this.down) { this.revive += grade === 'perfect' ? 0.09 : 0.06; } else this.life = Math.min(1, this.life + (grade === 'perfect' ? 0.02 : 0.012));
    const ev = { type: 'hit', note: n, lane, grade, off: d, pts, combo: this.combo };
    if (n.dur) { n.state = 'hold'; this.holding[lane] = n; n.from = Math.max(t, n.t); }
    ev.phrase = this.phraseHit(n, true);
    if (this.down && this.revive >= 1) { this.down = false; this.life = 0.5; this.revive = 0; ev.revived = true; }
    return ev;
  }
  ghost(lane, t) {
    if (!this.strict) return { type: 'ghost', lane };
    // Only a clear stab in the dark costs anything.
    const near = this.lanes.some((L, l) => L.slice(this.head[l], this.head[l] + 2).some((n) => Math.abs(n.t - t) < 0.18));
    const broke = !near && this.combo >= 10;
    if (!near) { this.combo = 0; this.life = Math.max(0, this.life - 0.015); }
    return { type: 'ghost', lane, broke };
  }
  release(lane, t) {
    const n = this.holding[lane]; if (!n) return null;
    this.holding[lane] = null;
    const left = n.t + n.dur - t;
    if (left > 0.16) { n.state = 'dropped'; n.droppedAt = t; return { type: 'drop', note: n, lane }; }
    n.state = 'done'; return { type: 'holdEnd', note: n, lane };
  }
  missNote(n) {
    n.state = 'miss'; this.count.miss++;
    const broke = this.combo; this.combo = 0;
    this.phraseHit(n, false);
    let fell = false;
    if (!this.down) { this.life -= 0.045; if (this.life <= 0) { this.life = 0; this.down = true; this.revive = 0; this.odUntil = -1; fell = true; } }
    else this.revive = Math.max(0, this.revive - 0.1);
    return { type: 'miss', note: n, lane: n.lane, broke, fell };
  }
  phraseHit(n, ok) {
    const p = n.od && this.phrase[n.od]; if (!p) return false;
    p.left--; if (!ok) p.ok = false;
    if (p.left === 0 && p.ok) { this.charge = Math.min(1, this.charge + 0.34); return true; }
    return false;
  }
  overdrive(t) {
    if (this.charge < 0.3 || this.down || this.od) return false;
    this.odUntil = t + 4 + this.charge * 10; this.odFrom = t; this.charge = 0; return true;
  }
  update(t) {
    const out = [], dt = Math.max(0, Math.min(0.25, t - this.now)); this.now = t;
    const w = GRADES.ok.win * this.len;
    for (let l = 0; l < 5; l++) {
      const L = this.lanes[l];
      while (this.head[l] < L.length && (L[this.head[l]].state !== 'wait' || L[this.head[l]].t < t - w)) { const n = L[this.head[l]++]; if (n.state === 'wait') out.push(this.missNote(n)); }
      const h = this.holding[l];
      if (h) {
        if (!this.down) this.score += dt * HOLD_PTS * this.mult;
        if (t >= h.t + h.dur) { h.state = 'done'; this.holding[l] = null; out.push({ type: 'holdEnd', note: h, lane: l }); }
      }
    }
    return out;
  }
  // Bandmates can pull a fallen player back up.
  lift(amount) { if (!this.down) return false; this.revive += amount; if (this.revive >= 1) { this.down = false; this.life = 0.5; this.revive = 0; return true; } return false; }
}

// Singing with a microphone: the pitch class has to match, any octave will do.
export class SingJudge extends Judge {
  sing(t, midi) {
    for (let l = 0; l < 4; l++) for (let i = this.head[l]; i < Math.min(this.lanes[l].length, this.head[l] + 2); i++) {
      const n = this.lanes[l][i];
      if (n.state !== 'wait' || t < n.t - 0.06 || t > n.t + Math.max(n.dur, 0.12)) continue;
      const d = Math.abs(((((midi - n.midi) % 12) + 18) % 12) - 6);
      if (d <= (this.strict ? 1.2 : 1.8)) return l;
    }
    return -1;
  }
}
export { KICK };
