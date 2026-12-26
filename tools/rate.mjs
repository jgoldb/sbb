// The one command for tuning a stage: is it beatable, how hard is it, and is its gale gate harder than its bell?
//   node tools/rate.mjs ferry slates needle:gale roosts [--runs 48] [--jobs 6] [--save] [--no-solve] [--quick]
// Searches several ways at once for a run to each gate (--save records the run to the bell in src/stages/runs, the one to the gale gate as <id>.gale.json),
// and lets simulated people with a keyboard and the real camera try: "practised" (skill 0.9, 0.18 s reaction) and "new" (skill 0.4, 0.24 s).
// Roosts: how many feathers they bring home, how often they end by falling, and the fullest run the search can find.
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { writeFileSync, mkdirSync } from 'node:fs';
import { expand, load, isRoost, target } from './stages.mjs';
import { DARES } from './bold.mjs';

if (!isMainThread) {
  const { beam } = await import('./solver.mjs'), { keyRun, ERR } = await import('./keyplay.mjs'), { gather, forage } = await import('./forage.mjs'), { bold } = await import('./bold.mjs'), { ChaseCamera } = await import('../src/game/camera.js');
  parentPort.on('message', async (j) => {
    let r;
    try {
      const def = await load(j.id);
      ERR.lag = j.skill > 0.6 ? 0.18 - (0.2 - 0.09 * j.skill) : 0.24 - (0.2 - 0.09 * j.skill);
      if (j.job === 'beam') r = beam(def, j.opts); else if (j.job === 'gather') r = gather(def, j.opts);
      else if (j.job === 'bold') r = bold(ChaseCamera, def, j.seed, j.cap);
      else if (j.job === 'forage') r = forage(ChaseCamera, def, j.seed, j.skill, j.set);
      else { const k = keyRun(ChaseCamera, j.id, j.seed, j.skill, { set: j.set, meter: false, dare: j.dare }); r = { status: k.status === 1 && k.type !== (def.wants ?? 'bell') ? 0 : k.status, time: k.time, g: k.g, len: k.len }; }
    } catch (e) { r = { error: String(e.stack ?? e).slice(0, 700) }; }
    parentPort.postMessage(r);
  });
} else {
  const argv = process.argv.slice(2), opt = (n, d) => { const i = argv.indexOf(`--${n}`); return i < 0 ? d : Number(argv.splice(i, 2)[1]); }, bool = (n) => { const i = argv.indexOf(`--${n}`); if (i < 0) return false; argv.splice(i, 1); return true; };
  const quick = bool('quick'), runs = opt('runs', quick ? 16 : 48), jobs = opt('jobs', 6), ms = opt('ms', 60000), save = bool('save'), noSolve = bool('no-solve'), ids = expand(argv), t0 = Date.now();
  const queue = [], idle = [], live = new Set(), put = (j, first) => new Promise((ok) => { queue[first ? 'unshift' : 'push']({ j, ok }); });
  const spawn = () => { const w = new Worker(new URL(import.meta.url)); live.add(w); w.on('message', (r) => { const q = w.q; w.q = null; if (!q) return; q.ok(r); if (q.j.race && r.ok) call(q.j.race); feed(w); }); w.on('error', (e) => { w.q?.ok({ error: String(e) }); spawn(); }); feed(w); };
  /** One search has the answer: the others looking for the same thing stop. */
  const call = (race) => {
    for (let i = queue.length - 1; i >= 0; i--) if (queue[i].j.race === race) queue.splice(i, 1)[0].ok({ ok: false, why: 'not needed' });
    for (const w of [...live]) if (w.q?.j.race === race) { const q = w.q; w.q = null; live.delete(w); w.terminate(); q.ok({ ok: false, why: 'not needed' }); spawn(); }
  };
  const feed = (w) => { const q = queue.shift(); if (q) { w.q = q; w.postMessage(q.j); } else idle.push(w); };
  const work = [], pct = (n, d) => Math.round((100 * n) / d), pad = (v, n) => String(v).padStart(n);
  let bad = 0;
  const file = (id) => `src/stages/runs/${id.replace(':', '.')}.json`, keep = (id, r, more = {}) => { if (save) { mkdirSync('src/stages/runs', { recursive: true }); writeFileSync(file(id), JSON.stringify({ hold: r.hold, time: +r.time.toFixed(3), inputs: r.inputs, ...more })); } };
  // Several searches with different settings side by side: one of them is usually lucky early.
  const WAYS = [{ width: 110 }, { width: 200 }, { width: 160, hold: 0.15 }, { width: 340, hold: 0.25 }];
  const people = async (id, daring) => {
    const P = (skill, set, n) => Promise.all(Array.from({ length: n }, (_, i) => put({ id, job: 'play', seed: i + 1, skill, set })));
    // A gale gate has to stand up to somebody who never brakes as well.
    const dare = daring ? [...DARES.map((dare) => ({ job: 'play', skill: 0.9, set: 'keys', dare })), { job: 'bold', cap: 99 }].map((how) => Promise.all(Array.from({ length: runs }, (_, i) => put({ id, seed: i + 1, ...how })))) : [];
    const [keys, shift, fresh, ...fast] = await Promise.all([P(0.9, 'keys', runs), P(0.9, 'shift', runs), P(0.4, 'keys', Math.ceil(runs / 2)), ...dare]);
    const err = [...keys, ...shift, ...fresh, ...fast.flat()].find((x) => x.error); if (err) return { err: err.error };
    const won = (L) => pct(L.filter((x) => x.status === 1).length, L.length), L = won(shift) > won(keys) ? shift : keys, lost = {}, win = L.filter((x) => x.status === 1).map((x) => x.time).sort((a, b) => a - b);
    for (const x of L) if (x.status !== 1) { const m = `${Math.round(x.g / 5) * 5}m${x.status === 3 ? '(clock)' : ''}`; lost[m] = (lost[m] ?? 0) + 1; }
    return { best: won(L), bold: fast.length ? Math.max(...fast.map(won)) : null, pace: fast.length ? [...DARES, 99][fast.map(won).indexOf(Math.max(...fast.map(won)))] : null, fresh: won(fresh), med: win[win.length >> 1], len: L[0].len, lost: Object.entries(lost).sort((a, b) => parseInt(a[0]) - parseInt(b[0])).map(([k, v]) => `${k}:${v}`).join(' ') };
  };
  const solve = async (id) => {
    if (noSolve) return null;
    const all = WAYS.map((o) => put({ id, job: 'beam', race: `bell ${id}`, opts: { ...o, limitMs: ms } }, true));
    const R = (await Promise.all(all)), hit = R.filter((r) => r.ok).sort((a, b) => a.time - b.time)[0];
    if (hit) keep(id, hit); return hit ?? R.sort((a, b) => (b.at?.g ?? 0) - (a.at?.g ?? 0))[0];
  };
  const proof = (r, def) => { if (!r) return ''; if (r.error) { bad++; return `ERROR ${r.error}`; } if (r.ok) { const slow = r.time > def.time * 0.6; if (slow) bad++; return `proved in ${r.time.toFixed(1)} s of ${def.time}${slow ? ' (MORE than 60% of the clock)' : ''}`; } bad++; return `NOT SOLVED: ${r.why}, ${r.at?.g?.toFixed(0)} of ${r.len?.toFixed(0)} m, near [${r.at?.pos?.map((v) => v.toFixed(1))}] at ${r.at?.t?.toFixed(1)} s`; };
  for (const id of ids) work.push((async () => {
    let def; try { def = await load(id); } catch (e) { bad++; console.log(`${id}: ${String(e.stack).slice(0, 700)}`); return; }
    if (isRoost(id)) {
      const P = (skill, n) => Promise.all(Array.from({ length: n }, (_, i) => put({ id, job: 'forage', seed: i + 1, skill, set: 'keys' })));
      const [A, B, G] = await Promise.all([P(0.9, runs >> 1), P(0.4, runs >> 1), noSolve ? [] : Promise.all([{ width: 160 }, { width: 260, pull: 0.6 }, { width: 200, hold: 0.15 }, { width: 200, pull: 1.6 }].map((o) => put({ id, job: 'gather', race: `all ${id}`, opts: { ...o, limitMs: ms } }, true)))]);
      const e = [...A, ...B, ...G].find((x) => x.error); if (e) { bad++; console.log(`${id}: ${e.error}`); return; }
      const mean = (L) => pct(L.reduce((a, x) => a + x.worth, 0), L.length * L[0].of), fell = (L) => pct(L.filter((x) => x.fell).length, L.length), g = G.filter((x) => x.of).sort((a, b) => b.worth - a.worth || a.time - b.time)[0], a = mean(A), b = mean(B);
      const notes = [a < 45 || a > 82 ? `practised should bring home 45-82%` : '', b < 15 || b > 55 ? 'new should bring home 15-55%' : '', g && g.worth < g.of * 0.9 ? 'search found less than 90%' : ''].filter(Boolean); if (notes.length) bad++;
      if (g) keep(id, g, { worth: g.worth, of: g.of });
      console.log(`${id.padEnd(22)} roost, ${def.time} s, ${A[0].of} feathers | practised ${a}% (falls ${fell(A)}%, ${(A.reduce((q, x) => q + x.time, 0) / A.length).toFixed(0)} s), new ${b}% (falls ${fell(B)}%)${g ? ` | fullest run found ${g.worth}/${g.of} in ${g.time.toFixed(1)} s` : ''} ${notes.length ? `  <- ${notes.join('; ')}` : '  ok'}`);
      return;
    }
    const gale = def.goals?.some((g) => g.type === 'gale') && !id.includes(':'), alone = id.includes(':');
    const [r, p, gr, gp] = await Promise.all([solve(id), people(id, gale || alone), gale && solve(`${id}:gale`), gale && people(`${id}:gale`, true)]);
    if (p.err) { bad++; console.log(`${id}: ${p.err}`); return; }
    const t = alone ? null : target(id), off = t && (p.best < t[0] ? 'TOO HARD' : p.best > t[1] ? 'TOO EASY' : 'ok'); if (off && off !== 'ok') bad++;
    let out = `${id.padEnd(22)} practised ${pad(p.best, 3)}%${t ? ` (want ${t[0]}-${t[1]}: ${off})` : ''}, ${p.bold == null ? '' : `never braking ${pad(p.bold, 3)}%, `}new ${pad(p.fresh, 3)}% | median ${p.med?.toFixed(1) ?? '-'} s, ${p.len?.toFixed(0)} m | ${proof(r, def)}${p.lost ? `\n      lost at ${p.lost}` : ''}`;
    if (gale) {
      if (gp.err) { bad++; out += `\n      gale: ${gp.err}`; } else {
        const most = Math.max(4, Math.round(Math.max(p.best, p.bold) * 0.5)), g = Math.max(gp.best, gp.bold) > most ? 'TOO EASY for a gale gate' : 'ok'; if (g !== 'ok') bad++;
        out += `\n      gale gate: practised ${gp.best}%, never braking ${gp.bold}% at ${gp.pace === 99 ? 'full tilt' : `${gp.pace} m/s`} (want at most ${most}, half of the best at the bell: ${g}), new ${gp.fresh}% | median ${gp.med?.toFixed(1) ?? '-'} s | ${proof(gr, def)}${gp.lost ? ` | lost at ${gp.lost}` : ''}`;
      }
    }
    console.log(out);
  })());
  await Promise.resolve(); await new Promise((r) => setTimeout(r, 50)); // let every stage queue its work before the first worker asks
  for (let i = 0; i < jobs; i++) spawn();
  const waker = setInterval(() => { while (queue.length && idle.length) feed(idle.pop()); }, 60);
  await Promise.all(work); clearInterval(waker);
  console.log(`${bad ? `${bad} thing(s) to look at` : 'all as wanted'}, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  process.exit(bad ? 1 : 0);
}
