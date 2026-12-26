// Plays the recorded solver runs inside the real game in headless Chrome, one stage after another,
// and checks that each ends at the bell. Also takes pictures on the way.
//   node tools/playthrough.mjs [ids...] [--jobs 3] [--speed 3] [--shots shots/play] [--quality high] [--size 1600x900]
import { chromium } from 'playwright-core';
import { readFileSync, existsSync, mkdirSync } from 'node:fs';
import { expand, isRoost, load, loaded as stageById } from './stages.mjs';
import { compileStage, Sim, S, PLAY, DT } from '../src/sim/stage.js';
const argv = process.argv.slice(2), opt = (n, d) => { const i = argv.indexOf(`--${n}`); return i < 0 ? d : argv.splice(i, 2)[1]; };
const jobs = Number(opt('jobs', 3)), speed = Number(opt('speed', 3)), dir = opt('shots', ''), quality = opt('quality', 'high'), [w, h] = opt('size', '1600x900').split('x').map(Number);
const ids = expand(argv);
for (const id of ids) await load(id);
if (dir) mkdirSync(dir, { recursive: true });
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--autoplay-policy=no-user-gesture-required'] });
let bad = 0;
const one = async (id) => {
  const page = await b.newPage({ viewport: { width: w, height: h } }), errs = new Set();
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/favicon|404|glGetProgramiv: Program object expected/.test(m.text())) errs.add(`[${m.type()}] ${m.text().slice(0, 400)}`); });
  page.on('pageerror', (e) => errs.add(`[pageerror] ${(e.stack ?? String(e)).slice(0, 600)}`));
  let out = '', broken = '';
  const dead = new Promise((r) => page.on('response', (x) => { if (x.status() >= 500) { broken = `${x.status()} ${x.url()}`; r(); } }));
  try {
    await page.addInitScript((q) => { try { const k = 'super-bird-ball.v1', s = JSON.parse(localStorage.getItem(k) ?? '{}'); s.settings = { ...s.settings, quality: q }; localStorage.setItem(k, JSON.stringify(s)); } catch { /* blocked */ } }, quality);
    const t0 = Date.now();
    await page.goto(`http://localhost:5173/?stage=${id}`);
    await Promise.race([page.waitForFunction(() => window.game?.state === 'intro', null, { timeout: 90000 }), dead]);
    if (broken) throw new Error(broken);
    const load = ((Date.now() - t0) / 1000).toFixed(1);
    if (dir) { await page.waitForTimeout(1300); await page.screenshot({ path: `${dir}/${id}-1-intro.jpg`, type: 'jpeg', quality: 88 }); }
    const f = `src/stages/runs/${id}.json`;
    if (!existsSync(f)) throw new Error('no recorded run');
    const run = JSON.parse(readFileSync(f, 'utf8'));
    const sim = new Sim(compileStage(stageById(id))), per = Math.round(run.hold / DT);
    run.states = [];
    for (let i = 0; sim.s[S.status] === PLAY; i++) { if (i % per === 0) run.states.push([...sim.s]); const a = run.inputs[Math.min(run.inputs.length - 1, Math.floor(i / per))]; sim.step(a[0], a[1]); }
    await page.evaluate(([r, s]) => { game.autoplay({ ...r, speed: s }); game.ready(); }, [run, speed]);
    await page.waitForFunction(() => game.state === 'play');
    for (const [i, k] of [[2, 0.18], [3, 0.5], [4, 0.82]]) {
      if (!dir) break;
      await page.waitForFunction((x) => game.sim.s[0] >= x || game.state !== 'play', run.time * k, { timeout: 60000 });
      await page.screenshot({ path: `${dir}/${id}-${i}-play.jpg`, type: 'jpeg', quality: 88 });
    }
    await page.waitForFunction(() => ['goal', 'clear', 'fall', 'timeout'].includes(game.state), null, { timeout: 90000 });
    const r = await page.evaluate(() => ({ state: game.state, t: game.sim.s[0], drift: game.drift, stats: game.pipeline.stats }));
    const ok = ['goal', 'clear'].includes(r.state);
    if (ok && dir) { await page.waitForFunction(() => game.state === 'clear' && game.t > 3, null, { timeout: 30000 }); await page.screenshot({ path: `${dir}/${id}-5-clear.jpg`, type: 'jpeg', quality: 88 }); }
    if (!ok) bad++;
    out = `${id} ${ok ? 'BELL' : 'LOST: ' + r.state} at ${r.t.toFixed(1)}s (solver ${run.time.toFixed(1)}s) load ${load}s drift ${r.drift?.toExponential(0)} | ${r.stats.fps.toFixed(0)} fps, gpu ${r.stats.gpuMs?.toFixed(1)} ms, ${r.stats.calls} calls, ${(r.stats.triangles / 1e6).toFixed(1)}M tris`;
  } catch (e) { bad++; out = `${id} ERROR ${e.message.slice(0, 300)}`; }
  if (errs.size) { bad++; out += `\n   ${[...errs].slice(0, 6).join('\n   ')}`; }
  console.log(out);
  await page.close();
};
const q = [...ids];
await Promise.all(Array.from({ length: jobs }, async () => { while (q.length) await one(q.shift()); }));
await b.close();
console.log(bad ? `${bad} problem(s)` : 'all stages reach the bell');
process.exit(bad ? 1 : 0);
