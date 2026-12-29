// Fits charts written for other games onto this one's four lanes and kick bar.

import { DIFFS, KICK, RULES, thin, metric, beatPos, markOverdrive, chartStats } from '../chart/chart.js';

const SETS = [[], [[0], [1], [2], [3]], [[0, 1], [0, 2], [0, 3], [1, 2], [1, 3], [2, 3]], [[0, 1, 2], [0, 1, 3], [0, 2, 3], [1, 2, 3]], [[0, 1, 2, 3]]];
const avg = (a) => a.reduce((x, y) => x + y, 0) / a.length;

// `groups` are {t, pos}: where each note of a chord sat, from 0 (left) to 1.
// Finds the lanes that best keep the shape: up stays up, repeats stay put,
// and two different places never land on the same lane if it can be helped.
// `alternate`: spread fast repeats over neighbouring lanes, for charts from
// games where one spot was tapped with two fingers.
export function fitLanes(groups, { alternate = false } = {}) {
  if (!groups.length) return []; const back = []; let cost = null, prev = null;
  for (const g of groups) {
    const sets = SETS[Math.min(4, g.pos.length)], next = [], from = [], dt = prev ? g.t - prev.t : 9, w = dt < 0.6 ? 1 : dt < 1.5 ? 0.4 : 0;
    const same = prev && prev.pos.length === g.pos.length && g.pos.every((p, i) => Math.abs(p - prev.pos[i]) < 0.04), dir = prev ? Math.sign(avg(g.pos) - avg(prev.pos)) : 0;
    sets.forEach((s, i) => {
      const own = s.reduce((a, l, k) => a + Math.abs(l / 3 - g.pos[k]), 0) * 1.2; if (!prev) { next[i] = own; return; }
      let best = Infinity, bi = 0; SETS[Math.min(4, prev.pos.length)].forEach((q, j) => {
        const twin = q.length === s.length && q.every((l, k) => l === s[k]); let c = 0;
        if (alternate && dt < 0.15 && s.some((l) => q.includes(l))) c = 3; else if (same) c = twin ? 0 : alternate && dt < 0.15 ? 0 : 2;
        else { const d = Math.sign(avg(s) - avg(q)); c = d === dir ? 0 : d === 0 || dir === 0 ? 1.6 : 2.4; }
        if (cost[j] + c * w < best) { best = cost[j] + c * w; bi = j; }
      }); next[i] = best + own; from[i] = bi;
    });
    back.push(from); cost = next; prev = g;
  }
  const out = []; let i = cost.indexOf(Math.min(...cost));
  for (let k = groups.length - 1; k >= 0; k--) { out[k] = SETS[Math.min(4, groups[k].pos.length)][i]; i = back[k][i]; } return out;
}

// Sorts, drops doubles, and trims holds so every note can actually be played.
export function tidy(notes) {
  const out = [], last = [null, null, null, null, null];
  for (const n of [...notes].sort((a, b) => a.t - b.t || a.lane - b.lane)) {
    if (!(n.t >= 0) || !(n.lane >= 0 && n.lane <= 4)) continue; const p = last[n.lane];
    if (p && n.t - p.t < 0.05) continue; if (p && p.t + p.dur > n.t - 0.06) p.dur = Math.max(0, n.t - 0.06 - p.t);
    const q = { t: n.t, lane: n.lane, dur: n.lane === KICK ? 0 : n.dur || 0, midi: n.midi || 0 }; if (n.od) q.od = n.od; out.push(q); last[n.lane] = q;
  }
  for (const n of out) if (n.dur < 0.2) n.dur = 0; return out;
}

// A gentler version of a chart, using only notes that are already in it.
export function soften(notes, beats, diff) {
  const R = RULES[diff], cap = { easy: 1, normal: 2, hard: 3 }[diff] || 4, groups = [];
  for (const n of notes) { const g = groups.at(-1); if (g && n.t - g.t < 0.012) g.notes.push(n); else groups.push({ t: n.t, notes: [n] }); }
  for (const g of groups) g.w = metric(beatPos(beats, g.t)) + Math.min(0.3, Math.max(...g.notes.map((n) => n.dur)) * 0.3) + g.notes.length * 0.06;
  return tidy(thin(groups, R.gap).flatMap((g) => { const bar = g.notes.filter((n) => n.lane === KICK), hand = g.notes.filter((n) => n.lane !== KICK); while (hand.length > cap) hand.splice(1, 1); return diff === 'easy' && hand.length ? hand : [...hand, ...bar]; }));
}

// Fills the difficulties a song did not come with. `own` is {diff: {notes, label}}.
export function complete(own, beats, duration) {
  const out = {}; let up = null;
  for (const d of [...DIFFS].reverse()) {
    if (own[d]?.notes.length) up = out[d] = { notes: own[d].notes, label: own[d].label, own: true };
    else if (up) out[d] = { notes: soften(up.notes, beats, d) };
  }
  if (!up) return null; const top = DIFFS.findLast((d) => out[d]); for (const d of DIFFS) out[d] ??= { ...out[top], own: false };
  for (const d of DIFFS) { const c = out[d]; c.notes = c.notes.filter((n) => n.t < duration - 0.1).map((n) => ({ ...n })); if (!c.notes.some((n) => n.od)) markOverdrive(c.notes, beats); Object.assign(c, chartStats(c.notes, duration)); }
  return out;
}
