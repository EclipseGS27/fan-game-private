// Built-in songs: original compositions written as note events per part.
// Because the notes are known exactly, charts and stems line up to the sample.
//
// Pattern language: "E2+B2:4a!" = notes : length in 16ths, vowel, accent.
// A leading ~ is a palm mute. "-" is a rest.

const PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
export const midi = (s) => {
  const m = /^([A-G])([#b]?)(\d)$/.exec(s);
  if (!m) throw new Error('bad note ' + s);
  return 12 * (+m[3] + 1) + PC[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
};

class Score {
  constructor(meta) {
    Object.assign(this, meta);
    this.step = 60 / meta.bpm / 4;
    this.lead = 2; // seconds of air before bar 0
    this.parts = { drums: [], bass: [], guitar: [], piano: [], vocals: [] };
    this.sections = [];
    this.bar = 0;
  }
  time(step) {
    const sw = this.swing || 0, i = Math.floor(step);
    return this.lead + (step + (i % 2 ? sw : 0)) * this.step;
  }
  section(name, bars, energy, fn) {
    this.sections.push({ t: this.time(this.bar * 16), name, energy });
    const b0 = this.bar;
    for (let i = 0; i < bars; i++) fn(i, b0 + i);
    this.bar += bars;
  }
  line(part, bar, src, { vel = 0.8, up = 0 } = {}) {
    let s = bar * 16;
    for (const tok of src.trim().split(/\s+/)) {
      const m = /^(~?)([^:!]+):(\d+)([aoeiu]?)(!?)$/.exec(tok);
      if (!m) throw new Error('bad token ' + tok);
      const len = +m[3];
      if (m[2] !== '-') {
        const t = this.time(s), end = this.time(s + len);
        const mute = m[1] === '~';
        this.parts[part].push({
          t, dur: (end - t) * (mute ? 0.55 : part === 'vocals' ? 0.94 : 0.9), len,
          notes: m[2].split('+').map((n) => midi(n) + up),
          vel: Math.min(1, vel * (m[5] ? 1.2 : mute ? 0.85 : 1)), accent: !!m[5], mute, vowel: m[4] || 'a', step: s,
        });
      }
      s += len;
    }
    if (s !== bar * 16 + 16 && src.includes(" ")) throw new Error(`${this.id} ${part} bar ${bar}: ${s - bar * 16} steps in "${src}"`);
  }
  // k/s/h/o/c/t: 16-char rows, x = hit, X = accent.
  beat(bar, rows, vel = 0.85) {
    const names = { k: 'kick', s: 'snare', h: 'hat', o: 'open', c: 'crash', t: 'tom' };
    for (const [key, row] of Object.entries(rows)) {
      [...row].forEach((ch, i) => {
        if (ch !== 'x' && ch !== 'X') return;
        const s = bar * 16 + i;
        this.parts.drums.push({
          t: this.time(s), dur: 0.1, len: 1, drum: names[key], step: s, accent: ch === 'X',
          notes: [key === 't' ? 52 - Math.floor(i / 2) * 1.6 : 40],
          vel: vel * (ch === 'X' ? 1.1 : key === 'h' && i % 4 ? 0.62 : 0.85),
        });
      });
    }
  }
  finish() {
    for (const p of Object.values(this.parts)) p.sort((a, b) => a.t - b.t);
    this.duration = this.time(this.bar * 16) + 2.5;
    this.beats = [];
    for (let i = 0; i <= this.bar * 4; i++) this.beats.push(this.time(i * 4));
    return this;
  }
}

function gravelThroat() {
  const S = new Score({
    id: 'gravel-throat', title: 'Gravel Throat', artist: 'The Marrow Kings', world: 'inferno', bpm: 160, key: 'E minor', vibe: 'Thrash metal',
    kit: { drive: 9, heavy: 1, bassDrive: 2.4, voxDrive: 2.4 }, mix: { drums: 0.95, bass: 0.62, guitar: 0.62, piano: 0.5, vocals: 0.72 },
  });
  const riff = [
    '~E2:2 ~E2:1 ~E2:1 ~E2:2 ~E2:1 ~E2:1 G2+D3:2! ~E2:2 A2+E3:2! G2+D3:2!',
    '~E2:2 ~E2:1 ~E2:1 ~E2:2 ~E2:1 ~E2:1 A#2+F3:2! A2+E3:2! G2+D3:4!',
    '~E2:2 ~E2:1 ~E2:1 ~E2:2 ~E2:1 ~E2:1 G2+D3:2! ~E2:2 A2+E3:2! B2+F#3:2!',
    'D3+A3:4! B2+F#3:4! A2+E3:4! G2+D3:4!'];
  const riffB = [
    'E1:2 E1:1 E1:1 E1:2 E1:1 E1:1 G1:2! E1:2 A1:2! G1:2!', 'E1:2 E1:1 E1:1 E1:2 E1:1 E1:1 A#1:2! A1:2! G1:4!',
    'E1:2 E1:1 E1:1 E1:2 E1:1 E1:1 G1:2! E1:2 A1:2! B1:2!', 'D2:4! B1:4! A1:4! G1:4!'];
  const thrash = { k: 'x.xxx.xxx.xxx.xx', s: '....X.......X...', h: 'x.x.x.x.x.x.x.x.' };
  const fill = { k: 'x...x...x...x...', s: 'xxxx............', t: '....xxxxxxxxXXXX' };
  const CH = [['E2', 'B2', 'E3'], ['C3', 'G3', 'C4'], ['G2', 'D3', 'G3'], ['D3', 'A3', 'D4']];
  const root = ['E1', 'C2', 'G1', 'D2'];
  const organ = ['E3+G3+B3', 'E3+G3+C4', 'D3+G3+B3', 'D3+F#3+A3'];

  S.section('intro', 4, 0.35, (i, b) => {
    S.line('guitar', b, riff[i]);
    S.line('piano', b, ['E5:4 B4:4 G4:4 B4:4', 'E5:4 B4:4 A#4:4 A4:4', 'E5:4 B4:4 G4:4 B4:4', 'F#5:4 D5:4 C5:4 B4:4'][i], { vel: 0.7 });
    if (i > 1) S.line('bass', b, riffB[i]);
    S.beat(b, i === 3 ? fill : { k: 'x.......x.......', h: i > 1 ? 'x...x...x...x...' : '................', c: i ? '................' : 'X...............' });
  });
  const riffSec = (i, b) => {
    S.line('guitar', b, riff[i % 4], { vel: 0.9 }); S.line('bass', b, riffB[i % 4], { vel: 0.85 });
    S.beat(b, { ...thrash, c: i % 4 ? '................' : 'X...............' });
    if (i % 4 === 3) S.line('piano', b, 'D4+F#4:4 B3+D4:4 A3+C4:4 G3+B3:4');
    else if (i % 2) S.line('piano', b, '-:8 A#4:2 A4:2 G4:4');
    if (i % 4 === 3) S.line('vocals', b, 'E4:12a! -:4');
  };
  S.section('riff', 8, 0.75, riffSec);
  const vA = ['E3:2a E3:2e G3:2a E3:2o A3:4a G3:4e', 'E3:2a E3:2i G3:2a A3:2a B3:6o -:2', 'D4:4a B3:2e A3:2a G3:4o A3:4a', 'B3:4e A3:4a E3:6o -:2'];
  const vB = ['E3:2a E3:2e G3:2a E3:2o A3:4a B3:4e', 'D4:4a B3:4i A3:6a -:2', 'G3:2e A3:2a B3:4o D4:4a E4:4a', 'D4:4e B3:4a B3:6o -:2'];
  const verse = (i, b) => {
    S.line('guitar', b, i % 4 === 3 ? riff[3] : 'E2+B2:4! -:2 ~E2:1 ~E2:1 ~E2:2 ~E2:2 G2+D3:4!');
    S.line('bass', b, i % 4 === 3 ? riffB[3] : 'E1:2 E1:2 E1:2 E1:2 E1:2 E1:2 G1:2 G1:2');
    S.beat(b, i === 7 ? fill : { k: 'x.....x.x.x.....', s: '....X.......X...', h: 'x.x.x.x.x.x.x.x.', c: i ? '................' : 'X...............' });
    S.line('vocals', b, (i < 4 ? vA : vB)[i % 4], { vel: 0.85 });
    if (i % 2) S.line('piano', b, 'E4+B4:8 G4+B4:8', { vel: 0.55 });
  };
  S.section('verse', 8, 0.55, verse);
  const cv = ['B3:4a E4:6a D4:2e B3:4a', 'C4:4o E4:8a -:4', 'B3:4a D4:6a E4:2e G4:4a', 'F#4:6a E4:2e D4:6o -:2',
    'B3:4a E4:6a D4:2e B3:4a', 'C4:4o E4:6a G4:4a -:2', 'G4:4a F#4:4e E4:4a D4:4o', 'E4:12a! -:4'];
  const chorus = (i, b) => {
    const c = i === 7 ? 0 : i % 4, ch = CH[c].join('+');
    S.line('guitar', b, `${ch}:6! ${ch}:2 ${ch}:4 ${ch}:2 ${ch}:2`, { vel: 0.95 });
    S.line('bass', b, Array(8).fill(root[c] + ':2').join(' '), { vel: 0.9 });
    S.line('piano', b, `${organ[c]}:8! ${organ[c]}:4 ${organ[c]}:4`, { vel: 0.8 });
    S.line('vocals', b, cv[i], { vel: 1 });
    S.beat(b, i === 7 ? { ...fill, c: 'X...............' } : { k: 'x.x...x.x.x...x.', s: '....X.......X...', c: i % 2 ? 'x...x...x...x...' : 'X...x...x...x...' }, 0.95);
  };
  S.section('chorus', 8, 0.95, chorus);
  S.section('riff', 4, 0.75, riffSec);
  const solo = ['E4:2 G4:1 A4:1 B4:4! D5:2 B4:2 A4:2 G4:2', 'E4:1 G4:1 A4:1 B4:1 D5:1 B4:1 A4:1 G4:1 A4:4! G4:2 E4:2',
    'G4:2 A4:1 B4:1 D5:4! E5:2 D5:2 B4:2 D5:2', 'E5:1 D5:1 B4:1 A4:1 G4:1 A4:1 B4:1 D5:1 E5:8!',
    'G5:2 E5:2 D5:2 B4:2 D5:2 B4:2 A4:2 G4:2', 'E5:1 D5:1 B4:1 D5:1 B4:1 A4:1 B4:1 A4:1 G4:1 A4:1 G4:1 E4:1 G4:4!',
    'B4:1 D5:1 E5:1 G5:1 E5:1 D5:1 B4:1 D5:1 B4:1 D5:1 E5:1 G5:1 A5:4!', 'B5:16!'];
  S.section('solo', 8, 0.85, (i, b) => {
    S.line('guitar', b, solo[i], { vel: 1 });
    S.line('bass', b, Array(8).fill(['E1', 'E1', 'C2', 'D2'][i % 4] + ':2').join(' '), { vel: 0.9 });
    S.line('piano', b, [`${organ[0]}:16`, `${organ[0]}:8 ${organ[0]}:8`, `${organ[1]}:16`, `${organ[3]}:8 ${organ[3]}:8`][i % 4], { vel: 0.7 });
    S.beat(b, i === 7 ? fill : { ...thrash, c: i % 4 ? '................' : 'X...............' });
  });
  S.section('chorus', 8, 1, chorus);
  S.section('outro', 3, 0.8, (i, b) => {
    if (i < 2) return riffSec(i ? 3 : 2, b);
    S.line('guitar', b, 'E2+B2+E3:16!'); S.line('bass', b, 'E1:16!'); S.line('piano', b, 'E3+G3+B3+E4:16!');
    S.beat(b, { k: 'X...............', c: 'X...............', s: 'X...............' }); S.line('vocals', b, 'E4:12a!');
  });
  return S.finish();
}

function neonOssuary() {
  const S = new Score({
    id: 'neon-ossuary', title: 'Neon Ossuary', artist: 'Calcium Drive', world: 'neon', bpm: 116, key: 'A minor', vibe: 'Synthwave',
    kit: { drive: 2.6, heavy: 0.35, synthBass: true, keys: 'synth', bassDrive: 1.4 }, mix: { drums: 0.85, bass: 0.7, guitar: 0.42, piano: 0.75, vocals: 0.68 },
  });
  const C = [['A1', ['A3', 'C4', 'E4'], 'A2+E3+A3'], ['F1', ['A3', 'C4', 'F4'], 'F2+C3+F3'], ['C2', ['G3', 'C4', 'E4'], 'C3+G3+C4'], ['G1', ['G3', 'B3', 'D4'], 'G2+D3+G3']];
  const oct = (n) => n.replace(/\d/, (d) => +d + 1);
  const bassLine = (r) => [r, r, oct(r), r, r, oct(r), r, oct(r)].map((n) => n + ':2').join(' ');
  const arp = (c, up) => { const [a, b, d] = c; const s = up ? [a, b, d, oct(a), d, b, d, oct(a)] : [a, d, b, d, a, d, b, d]; return s.map((n) => n + ':2').join(' '); };
  const beat = (i, b, big) => S.beat(b, {
    k: big ? 'x...x...x...x.x.' : 'x.......x.......', s: big ? '....X.......X...' : '............X...', h: big ? '..x...x...x...x.' : 'x...x...x...x...',
    o: big && i % 2 ? '..............x.' : '................', c: i % 8 ? '................' : 'X...............',
    t: i % 8 === 7 ? '..........x.xxXX' : '................',
  });
  S.section('intro', 8, 0.3, (i, b) => {
    const [r, c] = C[i % 4]; S.line('piano', b, arp(c, i > 3), { vel: 0.7 });
    if (i > 3) { S.line('bass', b, bassLine(r)); beat(i, b, false); S.line('guitar', b, `${c[0]}:8 ${c[1]}:8`, { up: 12, vel: 0.6 }); }
  });
  const vs = ['E4:4a E4:2e D4:2o C4:6a -:2', 'A3:2a C4:2a D4:4e C4:6o -:2', 'E4:4a G4:4i E4:4a D4:2e C4:2o', 'D4:10o -:6',
    'E4:4a E4:2e D4:2o C4:6a -:2', 'A3:2a C4:2a F4:4e E4:6a -:2', 'G4:4a E4:4i D4:4a C4:4o', 'B3:4a D4:8o -:4'];
  const verse = (i, b) => {
    const [r, c, p] = C[i % 4]; S.line('bass', b, bassLine(r)); beat(i, b, true);
    S.line('piano', b, `${c.join('+')}:6 ${c.join('+')}:6 ${c.join('+')}:4`, { vel: 0.6 });
    S.line('vocals', b, vs[i], { vel: 0.8 });
    if (i > 3) S.line('guitar', b, `~${p.split('+')[0]}:2 ~${p.split('+')[0]}:2 ${p}:4 ~${p.split('+')[0]}:2 ~${p.split('+')[0]}:2 ${p}:4`, { vel: 0.65 });
    else if (i % 2) S.line('guitar', b, `-:8 ${c[2]}:4 ${c[1]}:4`, { up: 12, vel: 0.6 });
  };
  S.section('verse', 8, 0.55, verse);
  const cv = ['A4:6a G4:2e E4:4a G4:4a', 'A4:6a C5:2i A4:6a -:2', 'G4:6o E4:2e G4:4a A4:4a', 'B4:6a A4:2e G4:6o -:2',
    'A4:6a G4:2e E4:4a G4:4a', 'A4:4a C5:6i D5:4a -:2', 'E5:6a D5:2e C5:4a G4:4o', 'A4:4a B4:8o -:4'];
  const chorus = (i, b) => {
    const [r, c, p] = C[(i + 1) % 4 === 0 ? 3 : i % 4]; S.line('bass', b, bassLine(r), { vel: 0.95 }); beat(i, b, true);
    S.line('piano', b, arp(c, true).replace(/:2/, ':2!'), { vel: 0.85, up: 0 });
    S.line('guitar', b, `${p}:6! ${p}:2 ${p}:8!`, { vel: 0.85 }); S.line('vocals', b, cv[i], { vel: 0.95 });
  };
  S.section('chorus', 8, 0.9, chorus);
  const lead = ['E5:4 D5:2 C5:2 A4:4 C5:4', 'D5:2 C5:2 A4:4 G4:4 A4:4', 'E5:4 G5:4 E5:2 D5:2 C5:4', 'D5:8! B4:4 G4:4',
    'A4:2 C5:2 E5:4! D5:2 C5:2 E5:4', 'F5:4 E5:2 D5:2 C5:4 A4:4', 'G5:2 E5:2 D5:2 C5:2 D5:2 E5:2 G5:4!', 'A5:4! G5:4 B4:4 D5:4'];
  S.section('solo', 8, 0.7, (i, b) => {
    const [r, c] = C[i % 4]; S.line('bass', b, bassLine(r)); beat(i, b, i > 3);
    S.line('guitar', b, lead[i], { vel: 0.9 }); S.line('piano', b, `${c.join('+')}:8 ${c.join('+')}:8`, { vel: 0.6 });
    if (i % 4 === 3) S.line('vocals', b, 'D4:8u B3:6o -:2', { vel: 0.7 });
  });
  S.section('chorus', 8, 1, chorus);
  S.section('outro', 3, 0.35, (i, b) => {
    const [r, c] = C[0]; S.line('piano', b, i < 2 ? arp(c, true) : c.join('+') + ':16', { vel: 0.7 });
    S.line('bass', b, i < 2 ? bassLine(r) : r + ':16'); if (i < 2) beat(i + 1, b, false); else S.line('vocals', b, 'A3:12u');
    if (i === 2) { S.line('guitar', b, 'A2+E3+A3:16!'); S.beat(b, { k: 'X...............', c: 'X...............' }); }
  });
  return S.finish();
}

function paleLantern() {
  const S = new Score({
    id: 'pale-lantern', title: 'Pale Lantern', artist: 'Widow & Wick', world: 'frost', bpm: 84, key: 'D minor', vibe: 'Winter ballad',
    kit: { drive: 0, heavy: 0.1, bassDrive: 1 }, mix: { drums: 0.6, bass: 0.75, guitar: 0.6, piano: 0.95, vocals: 0.72 },
  });
  const C = [['D2', 'D3', ['F3', 'A3', 'D4']], ['A#1', 'A#2', ['F3', 'A#3', 'D4']], ['F1', 'F2', ['F3', 'A3', 'C4']], ['C2', 'C3', ['E3', 'G3', 'C4']]];
  const up8 = (n) => n.replace(/\d/, (d) => +d + 1);
  const keys = (c, busy) => busy
    ? `${c[1]}+${c[2][0]}:2! ${c[2][1]}:2 ${c[2][2]}:2 ${up8(c[2][0])}:2 ${c[2][2]}:2 ${c[2][1]}:2 ${up8(c[2][0])}:2 ${c[2][2]}:2`
    : `${c[1]}:4 ${c[2][1]}:4 ${c[2][2]}:4 ${c[2][1]}:4`;
  const pick = (c) => `${c[1]}:2 ${c[2][0]}:2 ${c[2][1]}:2 ${c[2][2]}:2 ${c[2][1]}:2 ${c[2][0]}:2 ${c[2][1]}:2 ${c[2][2]}:2`;
  const top = ['A5:6 F5:2 E5:4 D5:4', 'D5:4 F5:4 A5:8', 'C6:6 A5:2 G5:4 F5:4', 'G5:8 E5:8'];
  S.section('intro', 4, 0.15, (i, b) => { S.line('piano', b, i < 2 ? keys(C[i], false) : top[i], { vel: 0.6 }); if (i > 1) S.line('guitar', b, pick(C[i]), { vel: 0.5 }); });
  const vs = ['A3:4a D4:4o E4:2e F4:6a', 'E4:2e D4:6o A3:4u -:4', 'C4:4a F4:4a G4:2e A4:6a', 'G4:8o E4:4a -:4'];
  S.section('verse', 8, 0.35, (i, b) => {
    const c = C[i % 4]; S.line('piano', b, keys(c, i > 3), { vel: 0.6 }); S.line('vocals', b, vs[i % 4], { vel: 0.72 });
    S.line('guitar', b, pick(c), { vel: 0.5 });
    if (i > 1) S.line('bass', b, i > 3 ? `${c[0]}:8 ${c[0]}:4 ${up8(c[0])}:4` : `${c[0]}:16`, { vel: 0.7 });
    if (i > 3) S.beat(b, { k: 'x.......x.......', h: 'x...x...x...x...', s: i === 7 ? '........x...x.xx' : '................' }, 0.6);
  });
  const cv = ['D5:6a C5:2e A4:8a', 'A#4:4o A4:4a F4:6o -:2', 'C5:6a A4:2e F4:4a A4:4a', 'G4:10o -:6', 'D5:6a E5:2i F5:8a', 'D5:4a C5:4e A#4:4o A4:4a', 'C5:8a A4:4o F4:4a', 'G4:6a E4:6o -:4'];
  const chorus = (i, b) => {
    const c = C[i % 4]; S.line('piano', b, keys(c, true), { vel: 0.85 }); S.line('vocals', b, cv[i], { vel: 0.95 });
    S.line('bass', b, `${c[0]}:6! ${c[0]}:2 ${up8(c[0])}:4 ${c[0]}:4`, { vel: 0.85 });
    S.line('guitar', b, `${c[1]}+${c[2].join('+')}:4! ${c[2].join('+')}:2 ${c[2].join('+')}:2 ${c[1]}+${c[2].join('+')}:4 ${c[2].join('+')}:4`, { vel: 0.62 });
    S.beat(b, { k: 'x.....x.x.......', s: '....X.......X...', h: 'x.x.x.x.x.x.x.x.', c: i % 4 ? '................' : 'X...............', t: i === 7 ? '........x.x.xxXX' : '................' }, 0.8);
  };
  S.section('chorus', 8, 0.75, chorus);
  S.section('bridge', 4, 0.25, (i, b) => {
    const c = C[[1, 2, 3, 0][i]]; S.line('piano', b, top[[1, 2, 3, 0][i]], { vel: 0.7 }); S.line('guitar', b, pick(c), { vel: 0.55 }); S.line('bass', b, `${c[0]}:16`, { vel: 0.7 });
    if (i > 1) { S.line('vocals', b, i === 2 ? 'G4:8u A4:8u' : 'A4:14a -:2', { vel: 0.8 }); S.beat(b, { t: i === 3 ? 'x.x.x.x.xxxxXXXX' : 'x...x...x...x...' }, 0.6); }
  });
  S.section('chorus', 8, 0.95, chorus);
  S.section('outro', 2, 0.2, (i, b) => {
    S.line('piano', b, i ? 'D3+A3+D4+F4:16' : 'A5:4 F5:4 E5:4 D5:4', { vel: 0.6 }); S.line('bass', b, 'D2:16', { vel: 0.6 });
    S.line('guitar', b, i ? 'D3+A3+D4:16' : pick(C[0]), { vel: 0.5 }); S.line('vocals', b, i ? 'D4:12u' : 'F4:8a E4:8o', { vel: 0.7 });
  });
  return S.finish();
}

function marigoldParade() {
  const S = new Score({
    id: 'marigold-parade', title: 'Marigold Parade', artist: 'Los Huesitos', world: 'marigold', bpm: 132, key: 'A minor', vibe: 'Street-parade cumbia', swing: 0.12,
    kit: { drive: 0, heavy: 0.25, bassDrive: 1.2 }, mix: { drums: 0.82, bass: 0.82, guitar: 0.75, piano: 0.8, vocals: 0.68 },
  });
  const C = [['A1', 'E2', ['A3', 'C4', 'E4']], ['D2', 'A1', ['A3', 'D4', 'F4']], ['E2', 'B1', ['G#3', 'B3', 'E4']], ['A1', 'E2', ['A3', 'C4', 'E4']]];
  const CC = [['F1', 'C2', ['A3', 'C4', 'F4']], ['C2', 'G1', ['G3', 'C4', 'E4']], ['E2', 'B1', ['G#3', 'B3', 'E4']], ['A1', 'E2', ['A3', 'C4', 'E4']]];
  const skank = (c) => { const h = c[2].join('+'); return `-:2 ~${h}:2 -:2 ~${h}:2 -:2 ~${h}:2 -:2 ${h}:2!`; };
  const tumbao = (c) => `${c[0]}:6! ${c[1]}:4 ${c[1]}:2 ${c[0]}:4`;
  const mont = (c) => { const [a, b, d] = c[2]; return `${a}+${d}:2! ${b}:1 ${d}:2 ${a}:1 ${b}+${d}:2 ${a}:2 ${d}:2! ${b}:2 ${a}+${d}:2`; };
  const beat = (i, b, big) => S.beat(b, {
    k: big ? 'x.....x.x.....x.' : 'x.......x.......', s: big ? '....x.......X..x' : '............x...', h: 'x.xxx.xxx.xxx.xx',
    t: i % 4 === 3 ? '........x.x.xxXX' : '......x.......x.', c: i % 8 ? '................' : 'X...............',
  });
  const brass = ['E4:2 A4:2 C5:4! B4:2 A4:2 G#4:4', 'A4:2 D5:2 F5:4! E5:2 D5:2 C5:4', 'B4:2 E5:2 G#5:4! F5:2 E5:2 D5:4', 'C5:4! B4:4 A4:6! -:2'];
  S.section('intro', 4, 0.45, (i, b) => { S.line('guitar', b, brass[i]); S.line('bass', b, tumbao(C[i])); beat(i, b, i > 1); if (i > 1) S.line('piano', b, mont(C[i]), { vel: 0.7 }); });
  const vs = ['E4:2a E4:2e E4:2a D4:2o C4:4a A3:4a', 'F4:2a F4:2e E4:2a D4:2o D4:6a -:2', 'E4:2a E4:2i D4:2a B3:2o G#3:4e B3:4a', 'C4:4a B3:2e B3:2a A3:6o -:2'];
  const vb = ['A4:4a G4:2e E4:2a C4:4o E4:4a', 'F4:2a A4:4a F4:2e D4:6a -:2', 'E4:2a F4:2e G#4:4a B4:4i G#4:4a', 'A4:10a! -:6'];
  const verse = (i, b) => { const c = C[i % 4]; S.line('guitar', b, skank(c), { vel: 0.75 }); S.line('bass', b, tumbao(c)); beat(i, b, true); S.line('vocals', b, (i < 4 ? vs : vb)[i % 4], { vel: 0.85 }); if (i > 3) S.line('piano', b, mont(c), { vel: 0.65 }); else if (i % 2) S.line('piano', b, `-:8 ${c[2].join('+')}:2 ${c[2].join('+')}:2 -:4`, { vel: 0.7 }); };
  S.section('verse', 8, 0.6, verse);
  const cv = ['A4:4a C5:4a A4:2e F4:2o A4:4a', 'G4:4a E4:4e G4:6a -:2', 'G#4:4a B4:4a D5:2i B4:2e G#4:4a', 'A4:4a E4:4o A4:6a -:2',
    'C5:4a A4:4a F4:2e A4:2a C5:4a', 'E5:6a D5:2e C5:6a -:2', 'D5:2a C5:2e B4:4a G#4:2o B4:2a D5:4i', 'C5:4a B4:4e A4:6a! -:2'];
  const chorus = (i, b) => { const c = CC[i % 4], h = c[2].join('+'); S.line('guitar', b, `${h}:2! ${h}:1 ${h}:1 -:2 ${h}:2 ${h}:2! ${h}:2 -:2 ${h}:2`, { vel: 0.8 }); S.line('bass', b, tumbao(c), { vel: 0.95 }); beat(i, b, true); S.line('piano', b, mont(c), { vel: 0.85 }); S.line('vocals', b, cv[i], { vel: 1 }); };
  S.section('chorus', 8, 0.9, chorus);
  const ps = ['A4:1 C5:1 E5:2! D5:1 C5:1 B4:2 A4:2 G#4:2 A4:4', 'D5:1 F5:1 A5:2! G5:1 F5:1 E5:2 D5:4 F5:4', 'E5:2 G#5:1 B5:1 A5:2 G#5:2 F5:2 E5:2 D5:2 B4:2', 'C5:2 E5:2 A5:4! E5:2 C5:2 A4:4!'];
  S.section('solo', 8, 0.75, (i, b) => { const c = C[i % 4]; S.line('bass', b, tumbao(c)); beat(i, b, true); if (i < 4) { S.line('piano', b, ps[i], { vel: 0.95 }); S.line('guitar', b, skank(c)); } else { S.line('guitar', b, brass[i - 4], { vel: 1 }); S.line('piano', b, mont(c), { vel: 0.7 }); } if (i % 4 === 3) S.line('vocals', b, '-:8 E4:2a A4:4a! -:2'); });
  S.section('chorus', 8, 1, chorus);
  S.section('outro', 5, 0.8, (i, b) => {
    if (i < 4) { S.line('guitar', b, brass[i], { vel: 1 }); S.line('bass', b, tumbao(C[i])); beat(i, b, true); S.line('piano', b, mont(C[i])); if (i === 3) S.line('vocals', b, 'E4:4a A4:8a! -:4'); return; }
    S.line('guitar', b, 'A2+E3+A3+C4+E4:8!'); S.line('bass', b, 'A1:8!'); S.line('piano', b, 'A3+C4+E4+A4:8!'); S.line('vocals', b, 'A4:8a!'); S.beat(b, { k: 'X...............', s: 'X...............', c: 'X...............' });
  });
  return S.finish();
}

const MAKERS = { 'gravel-throat': gravelThroat, 'neon-ossuary': neonOssuary, 'pale-lantern': paleLantern, 'marigold-parade': marigoldParade };
export const SONG_IDS = Object.keys(MAKERS);
const cache = {};
export const getSong = (id) => (cache[id] ??= MAKERS[id] ? MAKERS[id]() : null);
