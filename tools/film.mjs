// Pictures of the story scenes: node tools/film.mjs calmLamp stormEnd [--at 0.3,0.85] [--out shots/film]. One sheet per scene, with the lines under it.
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
const argv = process.argv.slice(2), opt = (n, d) => { const i = argv.indexOf(`--${n}`); return i < 0 ? d : argv.splice(i, 2)[1]; };
const at = opt('at', '0.3,0.85').split(',').map(Number), out = opt('out', 'shots/film'); mkdirSync(out, { recursive: true });
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--autoplay-policy=no-user-gesture-required'] });
let bad = 0;
await Promise.all(argv.map(async (id) => {
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } }), cells = []; p.on('pageerror', (e) => { bad++; console.log(id, String(e.stack).slice(0, 400)); });
  try {
    await p.goto('http://localhost:5173/?film=0'); await p.waitForFunction(() => window.game?.state === 'title', null, { timeout: 120000 });
    await p.evaluate((s) => { game.playScene(s); }, id); await p.waitForFunction((s) => game.state === 'scene' && game.director.id === s, id, { timeout: 90000 });
    const n = await p.evaluate(() => game.director.scene.shots.length);
    for (let i = 0; i < n; i++) for (const k of at) {
      await p.waitForFunction(([i, k]) => game.state !== 'scene' || (game.director.i === i && !game.director.loading && game.director.t >= k * game.director.dur), [i, k], { timeout: 60000 });
      cells.push((await p.screenshot({ type: 'jpeg', quality: 85 })).toString('base64'));
    }
    const s = await b.newPage({ viewport: { width: at.length * 640, height: 100 } });
    await s.setContent(`<body style="margin:0;background:#111;display:grid;grid-template-columns:repeat(${at.length},1fr)">${cells.map((d) => `<img style="width:100%;display:block" src="data:image/jpeg;base64,${d}">`).join('')}`);
    await s.waitForFunction(() => [...document.images].every((i) => i.complete)); await s.screenshot({ path: `${out}/${id}.jpg`, fullPage: true, type: 'jpeg', quality: 84 }); await s.close(); console.log(`saved ${out}/${id}.jpg`);
  } catch (e) { bad++; console.log(id, e.message.slice(0, 300)); }
  await p.close();
}));
await b.close(); process.exit(bad ? 1 : 0);
