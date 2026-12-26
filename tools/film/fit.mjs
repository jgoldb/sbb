// Does every line fit its shot?   node tools/film/fit.mjs
import { EDIT, SECONDS, voicesOf } from '../../src/story/film.js';
for (const s of EDIT) { const v = voicesOf(s), left = v ? s.dur - v.end : s.dur; console.log(`${s.start.toFixed(1).padStart(6)}  ${s.id.padEnd(10)} ${String(s.dur).padStart(4)} s  ${v ? `said ${v.spans.map((p) => `${p.who} ${p.from.toFixed(1)}-${p.to.toFixed(1)}`).join(', ')}${v.cue ? `  [${v.cue.text}] ${v.cue.from.toFixed(1)}-${v.cue.to.toFixed(1)}` : ''}` : ''}${left < 0.5 ? `   <-- ends ${left.toFixed(2)} s before the cut` : ''}`); }
console.log(`${SECONDS.toFixed(1)} s`);
