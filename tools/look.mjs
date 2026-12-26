// One picture per stage, to judge it by eye: the whole course from two sides, then the player's view at points along the route.
//   node tools/look.mjs ferry slates [--out shots/look] [--at 0.02,0.2,0.4,0.6,0.8,0.97] [--clock 3.5] [--big]
// Uses dev/stage.html on the dev server (which must be running). --clock: seconds the machinery has run. --big: larger cells.
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { expand, isRoost, placeOf } from './stages.mjs';
const argv = process.argv.slice(2), opt = (n, d) => { const i = argv.indexOf(`--${n}`); return i < 0 ? d : argv.splice(i, 2)[1]; }, big = argv.includes('--big') && argv.splice(argv.indexOf('--big'), 1);
const out = opt('out', 'shots/look'), at = opt('at', '0.02,0.2,0.4,0.6,0.8,0.97').split(',').map(Number), clock = Number(opt('clock', 1)), ids = expand(argv); mkdirSync(out, { recursive: true });
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });
let bad = 0;
const one = async (id) => {
  const p = await b.newPage({ viewport: big ? { width: 1280, height: 720 } : { width: 960, height: 540 } }), errs = new Set(), cells = [];
  p.on('pageerror', (e) => errs.add(String(e.stack ?? e).slice(0, 500))); p.on('console', (m) => { if (m.type() === 'error' && !/favicon|404/.test(m.text())) errs.add(m.text().slice(0, 500)); });
  try {
    await p.goto(`http://localhost:5173/dev/stage.html?id=${id}&dir=${isRoost(id) ? 'roost' : placeOf(id)?.track}&world=${{ beginner: 'estuary', advanced: 'canyon', expert: 'storm' }[placeOf(id)?.track] ?? 'estuary'}`);
    await p.waitForFunction('window.READY', null, { timeout: 90000 });
    await p.evaluate((s) => run(s), clock);
    const take = async (name, f, a) => { await p.evaluate(f, a); await p.waitForTimeout(160); cells.push([name, (await p.screenshot({ type: 'jpeg', quality: 85 })).toString('base64')]); };
    const far = ([yaw, pitch]) => { const q = stage.bounds, c = [0, 1, 2].map((i) => (q[i] + q[i + 3]) / 2), r = Math.hypot(q[3] - q[0], q[5] - q[2], (q[4] - q[1]) * 0.6) * 0.62 + 5, y = stage.start.yaw * Math.PI / 180 + yaw; look([c[0] + Math.sin(y) * Math.cos(pitch) * r, c[1] + Math.sin(pitch) * r, c[2] + Math.cos(y) * Math.cos(pitch) * r], c, true); };
    await take('whole', far, [0.5, 0.65]); await take('whole, other side', far, [-2.2, 0.5]);
    const has = await p.evaluate(() => (stage.def.route ?? []).length > 1);
    if (has) for (const u of at) await take(`${Math.round(u * 100)}% of the way`, (x) => window.at(x), u);
    else { await take('from above', far, [0, 1.35]); await take('low', far, [1.6, 0.2]); }
    const n = 2, s = await b.newPage({ viewport: { width: n * (big ? 960 : 640), height: 100 } });
    await s.setContent(`<body style="margin:0;background:#111;display:grid;grid-template-columns:repeat(${n},1fr);font:14px sans-serif;color:#fff">${cells.map(([t, d]) => `<div style="position:relative"><img style="width:100%;display:block" src="data:image/jpeg;base64,${d}"><b style="position:absolute;left:4px;bottom:3px;background:#000a;padding:1px 5px">${id}: ${t}</b></div>`).join('')}`);
    await s.waitForFunction(() => [...document.images].every((i) => i.complete)); await s.screenshot({ path: `${out}/${id}.jpg`, fullPage: true, type: 'jpeg', quality: 84 }); await s.close();
    console.log(`saved ${out}/${id}.jpg`);
  } catch (e) { bad++; console.log(`${id}: ${e.message.slice(0, 400)}`); }
  for (const e of errs) { bad++; console.log(`${id}: ${e}`); }
  await p.close();
};
const q = [...ids]; await Promise.all([0, 1, 2].map(async () => { while (q.length) await one(q.shift()); }));
await b.close(); process.exit(bad ? 1 : 0);
