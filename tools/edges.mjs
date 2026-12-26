// Checks the awkward moments once found by hand: quitting twice, tapping too early, damaged saves, phones, a pad on the title.
//   node tools/edges.mjs [names of visits]      (needs the dev server; four visitors at a time)
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
const only = process.argv.slice(2), dir = 'shots/edges', base = 'http://localhost:5173/', KEY = 'super-bird-ball.v1'; mkdirSync(dir, { recursive: true });
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--autoplay-policy=no-user-gesture-required'] });
const ok = (name, v, more = '') => { console.log(v ? 'ok  ' : 'FAIL', name, v ? '' : more); if (!v) process.exitCode = 1; };
const RUN = { track: 'expert', index: 10, lives: 1, score: 9999, feathers: 12, time: 300 }, V2 = { version: 2 };

/** One fresh visitor with this save, and a few helpers. */
const jobs = [], visit = (name, ...how) => { if (!only.length || only.includes(name)) jobs.push(() => visitNow(name, ...how)); };
async function visitNow(name, save, use, { size = { width: 1280, height: 720 }, touch = false, url = '?film=0', init } = {}) {
  const c = await b.newContext({ viewport: size, hasTouch: touch, isMobile: touch }), page = await c.newPage(), errs = [];
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|404/.test(m.text())) errs.push(m.text().slice(0, 300)); }); page.on('pageerror', (e) => errs.push(e.stack));
  if (save) await page.addInitScript(([k, s]) => { if (!localStorage.getItem(k)) localStorage.setItem(k, typeof s === 'string' ? s : JSON.stringify(s)); }, [KEY, save]);
  if (init) await page.addInitScript(init);
  const g = {
    page, key: (k) => page.keyboard.press(k), wait: (ms) => page.waitForTimeout(ms), get: (f, a) => page.evaluate(f, a),
    st: (s) => page.waitForFunction((x) => x.includes(window.game?.state), [].concat(s), { timeout: 60000 }),
    shot: (n) => page.screenshot({ path: `${dir}/${name}-${n}.jpg`, type: 'jpeg', quality: 86 }),
    // Rolls the ball through a bell from a metre in front of it.
    bell: (i = 0) => page.evaluate((k) => { const m = game.stage.goals[k].matrix.elements, s = game.sim.s; s[1] = m[12] - m[8]; s[2] = m[13] + 0.6; s[3] = m[14] - m[10]; s[4] = m[8] * 6; s[5] = 0; s[6] = m[10] * 6; }, i),
  };
  try { await page.goto(base + url); await use(g); } catch (e) { ok(`${name}: ${e.message.slice(0, 200)}`, false); await g.shot('stuck').catch(() => {}); }
  ok(`${name}: no errors`, !errs.length, errs.join('\n')); await c.close();
}

visit('quit', { ...V2, run: { ...RUN, track: 'beginner', index: 1, lives: 3 } }, async (g) => {
  await g.st('title'); await g.wait(600); await g.key('Space'); await g.st('menu'); await g.wait(700);
  await g.key('Enter'); await g.st('intro'); await g.wait(700); await g.key('Enter'); await g.st('play'); await g.key('Escape'); await g.wait(500); await g.shot('pause');
  ok('pause says what starting again costs', /Costs a float/.test(await g.get(() => document.body.innerText)));
  await g.get(() => { game.on('quit', {}); }); await g.wait(60); await g.key('Escape'); await g.wait(80); await g.key('Escape'); await g.st('menu'); await g.wait(500);
  ok('Escape while quitting does not freeze the menu', !(await g.get(() => game.paused)));
  await g.get(() => { game.ui.show('tracks', game.screenData('tracks')); }); await g.wait(500); await g.shot('tracks');
  ok('a new journey warns about the old one', /ends the journey you are on/.test(await g.get(() => document.body.innerText)));
});

visit('lastfall', { ...V2, run: RUN }, async (g) => {
  await g.st('title'); await g.wait(600); await g.key('Space'); await g.st('menu'); await g.wait(700); await g.key('Enter'); await g.st('intro'); await g.wait(700); await g.key('Enter'); await g.st('play');
  await g.get(() => { game.sim.s[1] += 90; }); await g.st('fall'); await g.wait(200); await g.page.reload(); await g.st('title');
  const r = await g.get(() => game.save.run); ok('reloading in the last fall gains nothing', r.lives === 3 && r.score === 0, JSON.stringify(r));
});

for (const [name, track, last] of [['calm', 'beginner', 9], ['halcyon', 'expert', 29]]) visit(name, null, async (g) => {
  await g.st('title'); await g.wait(600); await g.key('Space'); await g.st('menu');
  await g.get(([t, i]) => { game.run = { track: t, index: i, lives: 3, score: 5, feathers: 0, time: 9 }; game.practice = false; game.run.todo = []; game.run.times = {}; game.goOn(); }, [track, last]);
  await g.st('intro'); await g.wait(700); await g.key('Enter'); await g.st('play'); await g.bell(); await g.st('clear'); await g.wait(2500); await g.shot('clear'); await g.key('Enter');
  await g.st('scene'); for (let i = 0; i < 60 && (await g.get(() => game.state)) !== 'trackclear'; i++) { await g.key('Space'); await g.wait(300); }
  await g.key('Enter'); await g.wait(200); ok(`${name}: tapping through does not close the logbook`, (await g.get(() => game.state)) === 'trackclear');
  await g.wait(1500); await g.shot('logbook'); await g.key('Enter');
  if (name === 'halcyon') { await g.st('credits'); await g.wait(1500); await g.get(() => { window.seen = []; const s = game.ui.show; setInterval(() => { if (seen.at(-1) !== game.ui.screen) seen.push(game.ui.screen); }, 16); }); await g.key('Escape'); }
  await g.st('menu'); await g.wait(600);
  if (name === 'halcyon') ok('credits lead straight to the menu', (await g.get(() => seen.join())) === 'credits,boot,menu', await g.get(() => seen.join()));
});

visit('practice', null, async (g) => {
  await g.st('intro'); await g.wait(700); await g.key('Enter'); await g.st('play'); await g.get(() => { game.practice = true; game.run = null; }); await g.bell(); await g.st('clear'); await g.wait(2600); await g.shot('lastday');
  const t = await g.get(() => document.querySelector('.clear .actions').innerText); ok('no "Next day" after the last day', !/Next day/.test(t) && /List of days/.test(t), t);
}, { url: '?stage=sallow-light' });

visit('gale', null, async (g) => {
  await g.st('intro'); await g.wait(700); await g.key('Enter'); await g.st('play'); await g.bell(await g.get(() => game.stage.goals.findIndex((x) => x.skip > 0))); await g.st('clear'); await g.wait(2800); await g.shot('clear');
  const d = await g.get(() => game.clearData); ok('the score adds up at a gale gate', d.skipBonus > 0 && d.timeBonus + d.featherBonus + d.speedBonus + d.skipBonus === d.score, JSON.stringify(d));
}, { url: '?stage=ferry' });

visit('damaged', { settings: { master: null, music: 'loud', tiltSense: null, species: 'dodo' }, run: { track: 'beginner', index: 0 } }, async (g) => {
  await g.st('title'); await g.wait(600); await g.key('Space'); await g.st('menu'); await g.wait(800);
  ok('a damaged run is mended', /3 floats/.test(await g.get(() => document.body.innerText)));
  await g.key('Enter'); await g.st('intro'); await g.wait(700); await g.key('Enter'); await g.st('play'); await g.page.keyboard.down('KeyW'); await g.wait(1200); await g.page.keyboard.up('KeyW');
  ok('and the ball still steers', (await g.get(() => game.vel.length())) > 3);
});

visit('pad', null, async (g) => {
  await g.st('title'); await g.wait(700); await g.get(() => { game.ui.nav('back'); }); await g.wait(300); ok('any pad button leaves the title', (await g.get(() => game.state)) === 'menu');
});

visit('scene', null, async (g) => {
  await g.st('title'); await g.wait(600); await g.key('Space'); await g.st('menu'); await g.get(() => { game.on('start', { track: 'beginner' }); }); await g.st('scene'); await g.wait(700);
  ok('Skip does not look chosen', await g.get(() => !document.activeElement?.closest?.('.cutscene')));
  await g.key('Enter'); await g.wait(500); ok('Enter turns one caption', (await g.get(() => game.state)) === 'scene');
  await g.key('Tab'); await g.wait(100); await g.key('Enter'); await g.page.waitForFunction(() => game.state !== 'scene', null, { timeout: 5000 }); ok('Tab, Enter skips', true);
});

for (const [w, h] of [[390, 844], [360, 640], [844, 390]]) visit(`phone${w}`, null, async (g) => {
  const mid = (q) => g.get((s) => { const e = document.querySelector(s); if (!e) return null; const r = document.createRange(); r.selectNodeContents(e); const a = r.getBoundingClientRect(); return [a.left, a.right]; }, q);
  const inside = (m) => m && m[0] >= 0 && m[1] <= w && Math.abs((m[0] + m[1]) / 2 - w / 2) < 6;
  await g.st('intro'); await g.wait(700); await g.shot('intro'); await g.page.touchscreen.tap(w / 2, h / 3); await g.st('ready'); await g.wait(900);
  const a = await mid('.call-ready strong, .call strong'); await g.shot('ready'); ok(`"Ready" is centred at ${w}x${h}`, inside(a), String(a));
  await g.st('play'); await g.wait(250); await g.shot('go'); await g.bell(); await g.st('clear'); await g.wait(2800); await g.shot('clear');
}, { url: '?stage=bell-rocks', size: { width: w, height: h }, touch: true });

visit('sheets', null, async (g) => {
  await g.st('title'); await g.wait(600); await g.key('Space'); await g.st('menu');
  for (const s of ['practice', 'settings', 'tracks', 'howto']) { await g.get((x) => { game.ui.show(x, game.screenData(x)); }, s); await g.wait(600); await g.shot(s);
    const r = await g.get(() => document.querySelector('.foot button').getBoundingClientRect().bottom); ok(`${s}: Back is on the screen at 1280x720`, r <= 720, String(r)); }
});
await Promise.all([0, 1, 2, 3].map(async () => { while (jobs.length) await jobs.shift()(); }));
await b.close();
