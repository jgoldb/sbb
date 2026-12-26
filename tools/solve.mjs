// The plain search, for a stubborn stage (tools/rate.mjs is the one to use otherwise): node tools/solve.mjs <stage or track ...> [--runs 24] [--width 160] [--ms 50000] [--jobs 10] [--no-human] [--save]
// For every stage: is it beatable (beam search), how fast, and how often does a simulated player make it?
import { Worker } from 'node:worker_threads';
import { writeFileSync, mkdirSync } from 'node:fs';
import { expand, load } from './stages.mjs';
const argv = process.argv.slice(2), flag = (n, d) => { const i = argv.indexOf(`--${n}`); return i < 0 ? d : Number(argv.splice(i, 2)[1]); };
const runs = flag('runs', 24), width = flag('width', 160), ms = flag('ms', 50000), jobs = flag('jobs', 10);
const bool = (n) => { const i = argv.indexOf(`--${n}`); if (i < 0) return false; argv.splice(i, 1); return true; };
const noHuman = bool('no-human'), save = bool('save');
const stages = await Promise.all(expand(argv).map(load));
const queue = [];
const run = (data) => new Promise((ok) => queue.push({ data, ok }));
let live = 0;
const pump = () => { while (live < jobs && queue.length) { const { data, ok } = queue.shift(); live++; const w = new Worker(new URL('./solve-worker.mjs', import.meta.url), { workerData: data }); w.once('message', (m) => { ok(m); w.terminate(); }); w.once('error', (e) => ok({ ok: false, why: String(e.stack ?? e) })); w.once('exit', () => { live--; pump(); }); } };
const all = stages.map(async (d) => {
  const b = run({ id: d.id, job: 'beam', opts: { width, limitMs: ms } });
  const h = noHuman ? [] : Array.from({ length: runs }, (_, i) => run({ id: d.id, job: 'human', seed: i + 1, skill: i % 2 ? 0.9 : 0.4 }));
  pump();
  const r = await b, H = await Promise.all(h);
  const rate = (odd) => { const L = H.filter((_, i) => i % 2 === odd); return L.length ? `${Math.round(100 * L.filter((x) => x.status === 1).length / L.length)}%` : '-'; };
  const win = H.filter((x) => x.status === 1).map((x) => x.time).sort((p, q) => p - q);
  console.log(`${d.id.padEnd(5)} ${(d.name ?? '').padEnd(24)} ${r.ok ? `BEATABLE in ${r.time.toFixed(1)}s of ${d.time ?? 60}s (${r.type})` : `NOT SOLVED: ${r.why}; reached ${r.at?.g?.toFixed(1)}/${r.len?.toFixed(1)} near [${r.at?.pos?.map((v) => v.toFixed(1))}] t=${r.at?.t?.toFixed(1)}`}  search ${(r.ms / 1000).toFixed(1)}s | new player ${rate(0)}, practised ${rate(1)}${win.length ? `, median ${win[win.length >> 1].toFixed(1)}s` : ''}`);
  const bad = H.filter((x) => x.why); if (bad.length) console.log('   error:', bad[0].why);
  const falls = H.filter((x) => x.status === 2); if (falls.length) { const m = {}; for (const f of falls) { const k = `${Math.round(f.g / 4) * 4}m`; m[k] = (m[k] ?? 0) + 1; } console.log('      falls by distance along the route:', Object.entries(m).sort((a, b) => parseInt(a[0]) - parseInt(b[0])).map(([k, v]) => `${k}:${v}`).join(' ')); }
  const late = H.filter((x) => x.status === 3).length; if (late) console.log(`      out of time: ${late}`);
  return { id: d.id, ...r };
});
const res = await Promise.all(all);
if (save) { mkdirSync('src/stages/runs', { recursive: true }); for (const r of res) if (r.ok) writeFileSync(`src/stages/runs/${r.id}.json`, JSON.stringify({ hold: r.hold, time: +r.time.toFixed(3), inputs: r.inputs })); }
process.exitCode = res.every((r) => r.ok) ? 0 : 1;
