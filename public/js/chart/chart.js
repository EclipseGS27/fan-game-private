// Turns musical events (composed or detected) into playable charts.
// Events: {t, dur, vel, accent, notes:[midi...]} plus {drum} for the kit.
// Charts:  {t, lane, dur, od, midi} with lane 0-3, or lane 4 for the kick bar.

export const PARTS = ['guitar', 'bass', 'drums', 'vocals', 'piano'];
export const DIFFS = ['easy', 'normal', 'hard', 'expert'];
export const KICK = 4;

export const RULES = {
  //        min gap (s)  metric floor  chords  biggest lane jump  ghost taps break combo
  easy:   { gap: 0.46, floor: 0.70, chord: 0, jump: 1, sameGap: 0.46 },
  normal: { gap: 0.28, floor: 0.42, chord: 0.12, jump: 2, sameGap: 0.3 },
  hard:   { gap: 0.165, floor: 0.2, chord: 0.45, jump: 3, sameGap: 0.18 },
  expert: { gap: 0.085, floor: 0, chord: 0.8, jump: 3, sameGap: 0.1 },
};
const DRUM_LANE = { snare: 0, hat: 1, open: 1, tom: 2, crash: 3, kick: KICK };
const DRUM_WEIGHT = { kick: 0.95, snare: 1.05, crash: 1.1, tom: 0.8, open: 0.5, hat: 0.4 };

// Position within the beat grid: beat index as a float.
export function beatPos(beats, t) {
  let lo = 0, hi = beats.length - 1;
  if (hi < 1) return t * 2;
  if (t <= beats[0]) return (t - beats[0]) / (beats[1] - beats[0]);
  if (t >= beats[hi]) return hi + (t - beats[hi]) / (beats[hi] - beats[hi - 1]);
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (beats[m] <= t) lo = m; else hi = m; }
  return lo + (t - beats[lo]) / (beats[hi] - beats[lo]);
}
export function metric(pos) {
  const near = (div) => Math.abs(pos * div - Math.round(pos * div)) / div < 0.07;
  if (near(1)) { const b = ((Math.round(pos) % 4) + 4) % 4; return b === 0 ? 1 : b === 2 ? 0.9 : 0.8; }
  if (near(2)) return 0.52;
  if (near(4)) return 0.25;
  return 0.12;
}

export function thin(cands, gap) {
  // Keep the strongest hits first, never closer together than `gap`.
  const kept = [];
  for (const c of [...cands].sort((a, b) => b.w - a.w || a.t - b.t)) {
    let lo = 0, hi = kept.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (kept[m].t < c.t) lo = m + 1; else hi = m; }
    if ((lo > 0 && c.t - kept[lo - 1].t < gap - 1e-4) || (lo < kept.length && kept[lo].t - c.t < gap - 1e-4)) continue;
    kept.splice(lo, 0, c);
  }
  return kept;
}

export function makeChart(events, beats, part, diff) {
  const R = RULES[diff];
  const spb = beats.length > 1 ? (beats.at(-1) - beats[0]) / (beats.length - 1) : 0.5;
  const cands = events.map((e) => {
    const pos = beatPos(beats, e.t), m = metric(pos);
    const w = m + (e.accent ? 0.35 : 0) + (e.vel ?? 0.7) * 0.25 + Math.min(0.25, e.dur * 0.2) + (e.drum ? DRUM_WEIGHT[e.drum] - 0.6 : 0);
    return { ...e, pos, m, w };
  });
  const notes = part === 'drums' ? drumLanes(cands, R, diff) : melodicLanes(cands, R, diff, spb);
  markOverdrive(notes, beats);
  return notes;
}

function drumLanes(cands, R, diff) {
  // Hands and foot are thinned separately so a kick never eats a snare.
  const foot = thin(cands.filter((c) => c.drum === 'kick' && c.w > R.floor + 0.35), Math.max(R.gap, diff === 'expert' ? 0.09 : R.gap * 1.25));
  let hands = cands.filter((c) => c.drum !== 'kick' && c.w > R.floor + (c.drum === 'hat' ? 0.25 : 0.1));
  if (diff === 'easy') hands = hands.filter((c) => c.drum !== 'hat' || c.m >= 0.9);
  const byTime = thin(hands, R.gap);
  const out = [];
  for (const c of byTime) out.push({ t: c.t, lane: DRUM_LANE[c.drum], dur: 0, midi: 0 });
  if (R.chord > 0.4) { // crash or hat together with the snare
    for (const c of hands) {
      const twin = out.find((n) => Math.abs(n.t - c.t) < 0.004 && n.lane !== DRUM_LANE[c.drum]);
      if (twin && (c.drum === 'crash' || diff === 'expert') && !out.some((n) => n.t === c.t && n.lane === DRUM_LANE[c.drum]) && c.m > 0.7) out.push({ t: c.t, lane: DRUM_LANE[c.drum], dur: 0, midi: 0 });
    }
  }
  for (const c of foot) {
    // On easy a foot never lands together with a hand.
    if (diff === 'easy' && out.some((n) => Math.abs(n.t - c.t) < R.gap * 0.8)) continue;
    out.push({ t: c.t, lane: KICK, dur: 0, midi: 0 });
  }
  return out.sort((a, b) => a.t - b.t || a.lane - b.lane);
}

function melodicLanes(cands, R, diff, spb) {
  const kept = thin(cands.filter((c) => c.w > R.floor + 0.15), R.gap);
  const out = [];
  const top = (c) => (c.notes?.length ? Math.max(...c.notes) : 60);
  // Phrases: split on rests, or every ~12 notes, and spread each one's own pitch range over the lanes.
  let i = 0, prevLane = 1, prevPitch = 60, prevT = -9;
  while (i < kept.length) {
    let j = i + 1;
    while (j < kept.length && j - i < 12 && kept[j].t - kept[j - 1].t < spb * 2.2) j++;
    const phrase = kept.slice(i, j), uniq = [...new Set(phrase.map(top))].sort((a, b) => a - b);
    phrase.forEach((c, k) => {
      const p = top(c), next = kept[i + k + 1], gapNext = (next ? next.t : 1e9) - c.t;
      const r = uniq.length > 1 ? uniq.indexOf(p) / (uniq.length - 1) : 0.4;
      let lane = Math.round(r * 3);
      if (c.t - prevT < spb * 1.5) {
        // Follow the melody: up is right, down is left, repeats stay put.
        if (p === prevPitch) lane = prevLane;
        else if (p > prevPitch && lane <= prevLane) lane = prevLane + 1;
        else if (p < prevPitch && lane >= prevLane) lane = prevLane - 1;
        lane = Math.max(prevLane - R.jump, Math.min(prevLane + R.jump, lane));
        if (lane > 3) lane = 2; if (lane < 0) lane = 1;
        if (lane === prevLane && c.t - prevT < R.sameGap) lane = lane >= 2 ? lane - 1 : lane + 1;
      }
      const held = Math.min(c.dur, gapNext - Math.max(0.13, spb * 0.25));
      const dur = held >= Math.max(0.38, spb * 0.8) ? held : 0;
      out.push({ t: c.t, lane, dur, midi: p });
      const poly = (c.notes?.length ?? 1) > 1;
      const want = poly ? c.m * 0.5 + (c.accent ? 0.4 : 0) : c.accent && diff !== 'normal' ? 0.45 : 0;
      if (R.chord && want > 1 - R.chord && gapNext > 0.15) {
        const second = lane <= 1 ? lane + (diff === 'normal' ? 1 : 2) : lane - (diff === 'normal' ? 1 : 2);
        out.push({ t: c.t, lane: second, dur, midi: p });
        if (diff === 'expert' && c.accent && c.notes?.length > 2 && c.m >= 0.9) {
          const third = [0, 1, 2, 3].find((l) => l !== lane && l !== second);
          out.push({ t: c.t, lane: third, dur, midi: p });
        }
      }
      prevLane = lane; prevPitch = p; prevT = c.t;
    });
    i = j;
  }
  return out.sort((a, b) => a.t - b.t || a.lane - b.lane);
}

// Glowing phrases that charge Overdrive: one bar in every eight or so.
export function markOverdrive(notes, beats) {
  let phrase = 0;
  for (let b = 8; b + 4 < beats.length; b += 28) {
    const from = beats[b] - 0.02, to = beats[Math.min(b + 8, beats.length - 1)] - 0.02;
    const seg = notes.filter((n) => n.t >= from && n.t < to);
    if (seg.length < 2) { b -= 20; continue; }
    phrase++;
    for (const n of seg) n.od = phrase;
  }
}

export function chartStats(notes, duration) {
  const times = [...new Set(notes.map((n) => n.t))];
  let peak = 0;
  for (let i = 0, j = 0; i < times.length; i++) { while (times[i] - times[j] > 4) j++; peak = Math.max(peak, (i - j + 1) / 4); }
  const avg = times.length / Math.max(1, duration);
  return { count: notes.length, avg, peak, level: Math.max(1, Math.min(10, Math.round(avg * 0.7 + peak * 0.55))) };
}

export function makeAllCharts(parts, beats, duration) {
  const out = {};
  for (const p of PARTS) {
    out[p] = {};
    for (const d of DIFFS) { const notes = makeChart(parts[p] || [], beats, p, d); out[p][d] = { notes, ...chartStats(notes, duration) }; }
  }
  return out;
}
