import { getSong } from './songs.js';
import { renderStem } from './synth.js';
import { analyze } from '../chart/analyze.js';

self.onmessage = ({ data }) => {
  try {
    if (data.type === 'stem') {
      const s = getSong(data.id), buf = renderStem(data.part, s.parts[data.part], s.duration, data.sr, s.kit);
      self.postMessage({ ok: true, buf }, [buf.buffer]);
    } else if (data.type === 'analyze') {
      const r = analyze(data.mid, data.side, (p) => self.postMessage({ progress: p }));
      self.postMessage({ ok: true, r });
    }
  } catch (e) { self.postMessage({ error: String(e?.message || e) }); }
};
