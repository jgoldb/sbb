// Walks the whole game with real keys and clicks and checks each state. node tools/flow.mjs [shots dir] [address] [start|roost|end ...]
// Three visitors at once: one starts the game, one goes through a roost and a scene on the way, one finishes the last track.
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
const dir = process.argv[2] ?? 'shots/flow', base = process.argv[3] ?? 'http://localhost:5173/'; mkdirSync(dir, { recursive: true });
const start = new URL(base); start.searchParams.set('film', '0'); // the opening film has its own check, tools/film/check.mjs
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--autoplay-policy=no-user-gesture-required'] });

const only = process.argv.slice(4);
async function visitor(who, walk) {
  if (only.length && !only.includes(who)) return;
  const page = await (await b.newContext({ viewport: { width: 1600, height: 900 } })).newPage(), errs = new Set(); let n = 0;
  // three asks after a program whose material was let go while it compiled: WebGL says so, nothing comes of it.
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/glGetProgramiv: Program object expected/.test(m.text())) errs.add(m.text().slice(0, 500)); }); page.on('pageerror', (e) => errs.add(e.stack));
  const g = {
    page, get: (f, a) => page.evaluate(f, a), wait: (ms) => page.waitForTimeout(ms), key: (k) => page.keyboard.press(k),
    st: (s, ms = 45000) => page.waitForFunction((x) => x.includes(window.game?.state), [].concat(s), { timeout: ms }),
    shot: (name) => page.screenshot({ path: `${dir}/${who}-${String(++n).padStart(2, '0')}-${name}.jpg`, type: 'jpeg', quality: 86 }),
    ok: (name, v, more) => { console.log(v ? 'ok  ' : 'FAIL', `${who}: ${name}`, v ? '' : more ?? ''); if (!v) process.exitCode = 1; },
    async begin() { await g.st('intro'); await g.wait(700); await g.key('Enter'); await g.st('play'); },
    /** Sets the ball rolling into the gate. */
    async bell(i = 0) { await g.get((i) => { const q = game.stage.goals[i].matrix.elements, s = game.sim.s; s[1] = q[12] - q[8]; s[2] = q[13] + 0.6; s[3] = q[14] - q[10]; s[4] = q[8] * 6; s[5] = 0; s[6] = q[10] * 6; }, i); await g.st('goal'); await g.st('clear'); },
    /** Past the result, whether or not it is still counting. */
    async onward() { const was = await g.get(() => game.clearData); await g.key('Enter'); await g.wait(300); if (await g.get(() => game.state === 'clear' && !game.moving)) await g.key('Enter'); return was; },
    at: (id, ms = 60000) => page.waitForFunction((id) => game.stageId === id && game.state === 'intro', id, { timeout: ms }),
  };
  try { await page.goto(start.href); await g.st('title', 90000); await walk(g); } catch (e) { g.ok(e.message.slice(0, 300), false); console.log('state', await g.get(() => [game.state, game.ui.screen, game.stageId, game.t, game.paused].join())); await g.shot('stuck'); }
  for (const e of errs) { console.log(`${who}: console:`, e); process.exitCode = 1; }
  await page.context().close();
}

const first = visitor('start', async ({ page, get, wait, key, st, shot, ok, begin, bell, onward, at }) => {
  await wait(2200); await shot('title');
  await key('Space'); await st('menu'); await wait(900); await shot('menu'); ok('menu is up', (await get(() => game.ui.screen)) === 'menu');
  await key('Enter'); await wait(900); await shot('tracks'); ok('tracks open', (await get(() => game.ui.screen)) === 'tracks');
  await key('Enter'); await st('scene'); await wait(1500); await shot('scene'); for (let i = 0; i < 6; i++) { await key('Space'); await wait(700); }
  await st('intro'); await wait(700); await key('Enter'); await st('ready'); await shot('ready'); await st('play');
  await page.keyboard.down('KeyW'); await wait(1200); await page.keyboard.up('KeyW'); ok('W rolls the ball away', (await get(() => game.vel.length())) > 3);
  await key('Escape'); await wait(600); await shot('pause');
  const t1 = await get(() => game.sim.s[0]); await wait(500); ok('pause stops the clock', t1 === (await get(() => game.sim.s[0])) && (await get(() => game.paused)));
  await key('Escape'); await wait(400); ok('resume', !(await get(() => game.paused)) && (await get(() => game.ui.screen)) === 'hud');
  const view = () => get(() => game.settings.view), was = await view(), seen = new Set();
  for (let i = 0; i < 4; i++) { await key('KeyC'); seen.add(await view()); } ok('C goes round four views', seen.size === 4 && (await view()) === was);
  await key('KeyM'); await wait(1200); await shot('map'); ok('M shows the whole course and stops the clock', await get(() => game.paused && game.ui.screen === 'map'));
  await key('KeyM'); await wait(1100); ok('M goes back to the ball', await get(() => !game.paused && game.ui.screen === 'hud'));
  for (let life = 2; life >= 0; life--) {
    await st('play'); await get(() => { game.sim.s[1] += 300; game.sim.s[2] -= 30; }); await st('fall'); await wait(800); if (life === 2) await shot('fell');
    ok(`lives ${life}`, (await get(() => game.run.lives)) === life); if (life) await st(['ready', 'play']);
  }
  await st('gameover'); await wait(700); await shot('gameover'); await key('Enter'); await st(['ready', 'play']); ok('continue gives three floats', (await get(() => game.run.lives)) === 3);
  await st('play'); await bell(); await wait(2600); await shot('clear'); await onward(); await at('long-jetty'); ok('next day is the long jetty', true); await wait(1200); await shot('second-intro');
  await key('Enter'); await st('play'); await get(() => game.on('quit', {})); await st('menu'); await wait(1500); await shot('menu-continue'); ok('run is saved', (await get(() => game.save.run?.index)) === 1);
});

const second = visitor('roost', async ({ page, get, wait, key, st, shot, ok, begin, bell, onward, at }) => {
  await key('Space'); await st('menu');
  // the fifth day of the second track: then a roost, then a scene, then the sixth day
  await get(() => { game.run = { track: 'advanced', index: 4, todo: [], lives: 1, score: 500, feathers: 40, time: 100, times: {} }; game.practice = false; game.goOn(); });
  await begin(); await bell(); const c = await get(() => game.clearData); ok('the button leads to the roost', c.ahead === 'roost' && /To the roost/.test(await get(() => document.querySelector('.clear .actions').innerText)));
  await onward(); await at('dovecote'); await wait(1200); await shot('intro'); ok('a roost is announced as one', /Roost/.test(await get(() => document.body.innerText)));
  ok('and is still to come in the save', (await get(() => game.save.run.todo.join())) === 'dovecote,groundRoad');
  await key('Enter'); await st('play'); ok('one visit each', (await get(() => game.save.run.todo.join())) === 'groundRoad');
  const before = await get(() => ({ ...game.run }));
  await get(() => { game.stageFeathers = 23; }); await wait(300); await shot('play'); await get(() => { game.sim.s[1] += 300; game.sim.s[2] -= 40; }); await st('leave'); await st('clear'); await wait(2200); await shot('result');
  const r = await get(() => ({ ...game.run })); ok('a fall in a roost costs nothing and keeps the feathers', r.lives === before.lives + Math.floor((before.feathers + 23) / 50) - Math.floor(before.feathers / 50) && r.feathers === before.feathers + 23, JSON.stringify([before, r]));
  await onward(); await st('scene'); ok('then the scene on the way', (await get(() => game.director.id)) === 'groundRoad'); await wait(1500); await shot('scene'); await key('Tab'); await wait(100); await key('Enter');
  await at('mill'); ok('then the sixth day', (await get(() => game.run.index)) === 5 && !(await get(() => game.save.run.todo.length)));
  // practice: every feather, by hand, and again
  await get(() => { game.run = null; game.on('practice', { id: 'reed-bed' }); }); await at('reed-bed'); await key('Enter'); await st('play');
  await get(() => { const all = game.stage.feathers.reduce((a, f) => a + f.worth, 0); game.stageFeathers = all - 1; const f = game.stage.feathers.find((f) => f.worth === 1 && !f.body.moving); game.sim.s[1] = f.p[0]; game.sim.s[2] = f.p[1]; game.sim.s[3] = f.p[2]; }); await st('leave', 8000); await st('clear'); await wait(2000); await shot('all');
  ok('the last feather ends it', await get(() => game.clearData.all && game.clearData.how === 'all')); await get(() => game.on('retry', {})); await st(['ready', 'play']); ok('again', true); await st('play');
  await key('Escape'); await wait(400); await get(() => game.on('quit', {})); await page.waitForFunction(() => game.ui.screen === 'practice', null, { timeout: 40000 }); await wait(900); await shot('practice');
  ok('the list opens where we were', await get(() => /Reed Bed/.test(document.querySelector('.about h2').textContent) && document.querySelector('.still img.on')?.naturalWidth > 0));
  await key('ArrowDown'); await wait(700); ok('moving down shows the next one', await get(() => document.querySelector('.about h2').textContent === 'Spillway' && document.querySelector('.still img.on')?.src.includes('spillway')));
  await key('ArrowRight'); await wait(300); ok('right turns to the next track', await get(() => /Dry Harbor/.test(document.querySelector('.about h2').textContent))); await key('ArrowLeft'); await wait(300);
  // From a day to its Begin button, over whatever days lie between: with the page opened by key, and by mouse.
  const spot = (q) => get((q) => { const el = q === 'begin' ? document.querySelector('.about button') : [...document.querySelectorAll('.days-list button')].find((b) => b.textContent.includes(q)), r = el.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }, q);
  for (const how of ['keys', 'mouse']) {
    if (how === 'mouse') { await get(() => game.ui.show('menu', game.screenData('menu'))); await wait(500); await page.locator('button', { hasText: /Practice/ }).click(); await wait(800); }
    let wrong = 0; for (const day of ['Slipway', 'Low Water', 'Capstan']) { const a = await spot(day); await page.mouse.move(a[0] - 30, a[1]); await page.mouse.move(a[0], a[1]); await wait(260); const z = await spot('begin'); for (let i = 1; i <= 25; i++) { await page.mouse.move(a[0] + ((z[0] - a[0]) * i) / 25, a[1] + ((z[1] - a[1]) * i) / 25); await wait(14); } await wait(200); if (!(await get(() => document.querySelector('.about h2').textContent)).includes(day)) wrong++; }
    ok(`the mouse gets from a day to its Begin (${how})`, !wrong, wrong);
  }
});

const last = visitor('end', async ({ page, get, wait, key, st, shot, ok, begin, bell, onward }) => {
  await key('Space'); await st('menu');
  await get(() => { game.run = { track: 'expert', index: 29, todo: [], lives: 3, score: 90000, feathers: 210, time: 400, times: { cloudline: 21.4, piano: 30.2 } }; game.practice = false; game.goOn(); });
  await begin(); await bell(); await wait(2500); await shot('halcyon-clear');
  // The page is closed on the last result: the ending and the logbook are still to come.
  await page.reload(); await st('title', 90000); await wait(500); await key('Space'); await st('menu'); await wait(600); ok('after the last bell the run is still there', await get(() => game.save.run?.ended && game.save.tracks.expert?.done)); await get(() => { game.on('continue', {}); }); await st('scene');
  for (let i = 0; i < 6; i++) { await get((k) => new Promise((ok) => { const w = () => (game.state !== 'scene' || (game.director.i === k && game.director.t > 1.2) ? ok() : requestAnimationFrame(w)); w(); }), i); if (i % 2) await shot(`end-${i}`); await key('Space'); }
  await st('trackclear'); await wait(1900); await shot('trackclear'); await key('Enter'); await st('credits'); await wait(1200); await shot('credits'); await key('Escape'); await st('menu'); ok('back at the menu', true);
});
await Promise.all([first, second, last]);
await b.close();
