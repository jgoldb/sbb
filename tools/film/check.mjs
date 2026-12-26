// Tries the opening film the way people will meet it: first and second visit, watching it again, skipping, no sound allowed, no file, phones.
//   node tools/film/check.mjs [names of visits] [--port 5173] [--out shots/film/check]     (needs the dev server; three visitors at a time, but the two that measure time come first and alone)
// Says so when the files in public/film are still the stand-in and not the film.
import { chromium } from 'playwright-core';
import { mkdirSync, readFileSync, existsSync, openSync, readSync, closeSync, statSync } from 'node:fs';
import http from 'node:http';
import { CAPTIONS as WORDS } from '../../src/ui/film.js'; import { LEAD, SECONDS } from '../../src/story/film.js';
const CAPTIONS = WORDS.map((c) => ({ ...c, on: c.on + LEAD, off: c.off + LEAD, cue: c.cue && { ...c.cue, on: c.cue.on + LEAD, off: c.cue.off + LEAD } })); // in seconds of the file, which begins with the studio intro
const args = process.argv.slice(2), opt = (n, d) => { const i = args.indexOf(`--${n}`); return i < 0 ? d : args.splice(i, 2)[1]; };
const base = `http://localhost:${opt('port', '5173')}/`, dir = opt('out', 'shots/film/check'), KEY = 'super-bird-ball.v1'; mkdirSync(dir, { recursive: true });
const GPU = ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'];
const free = await chromium.launch({ channel: 'chrome', args: [...GPU, '--autoplay-policy=no-user-gesture-required'] }), strict = await chromium.launch({ channel: 'chrome', args: [...GPU, '--autoplay-policy=user-gesture-required'] });
const ok = (name, v, more = '') => { console.log(v ? 'ok  ' : 'FAIL', name, v ? '' : more); if (!v) process.exitCode = 1; };
for (const f of ['opening', 'opening-small']) { const p = `public/film/${f}.mp4`; if (!existsSync(p)) ok(`${p} is there`, false); else if (readFileSync(p).includes('STAND-IN')) console.log(`NOTE  ${p} is the stand-in, not the film`); }

/** A host in front of the dev server that sends the films badly: bps bits a second, or nothing more after the byte cap, each {large, small}; ranges: false ignores range requests. */
function poorHost({ bps = {}, cap = {}, ranges = true }) {
  const s = http.createServer((q, r) => {
    const m = /\/film\/(opening(-small)?)\.mp4/.exec(q.url);
    if (!m) { const x = http.request(base.slice(0, -1) + q.url, { method: q.method, headers: { ...q.headers, host: new URL(base).host } }, (y) => { r.writeHead(y.statusCode, y.headers); y.pipe(r); }); x.on('error', () => r.destroy()); q.pipe(x); return; }
    const kind = m[2] ? 'small' : 'large', path = `public/film/${m[1]}.mp4`, size = statSync(path).size, want = ranges && /bytes=(\d+)-(\d*)/.exec(q.headers.range ?? ''), from = want ? +want[1] : 0, to = want && want[2] ? +want[2] : size - 1;
    r.writeHead(want ? 206 : 200, { 'content-type': 'video/mp4', 'content-length': to - from + 1, ...(want && { 'accept-ranges': 'bytes', 'content-range': `bytes ${from}-${to}/${size}` }) });
    const file = openSync(path, 'r'), piece = Buffer.alloc(16384), t0 = Date.now(); let at = from, gone = false; r.on('close', () => { gone = true; closeSync(file); });
    const send = () => {
      if (gone) return; if (at > to) { r.end(); return; }
      if (at >= (cap[kind] ?? Infinity) || at - from > (Date.now() - t0) / 8000 * (bps[kind] ?? Infinity) + 65536) { setTimeout(send, 15); return; }
      const n = readSync(file, piece, 0, Math.min(piece.length, to - at + 1), at); at += n; if (r.write(Buffer.from(piece.subarray(0, n)))) setImmediate(send); else r.once('drain', send);
    }; send();
  });
  return new Promise((done) => { s.listen(0, () => done({ url: `http://localhost:${s.address().port}/`, close: () => { s.closeAllConnections(); s.close(); } })); });
}

const jobs = [], ALONE = ['first', 'blocked'], alone = [], SEEN = { version: 2, seen: { film: true } }, visit = (name, use, how = {}) => { if (!args.length || args.includes(name)) (ALONE.includes(name) ? alone : jobs).push(() => visitNow(name, use, how)); };
async function visitNow(name, use, { save, size = [1280, 720], touch = false, url = '', init, blocked = false, route, host, seconds = 60, noise }) {
  const c = await (blocked ? strict : free).newContext({ viewport: { width: size[0], height: size[1] }, hasTouch: touch, isMobile: touch }), page = await c.newPage(), errs = new Set();
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/glGetProgramiv|favicon|Failed to load resource/.test(m.text())) errs.add(m.text().slice(0, 300)); }); page.on('pageerror', (e) => errs.add(String(e.stack))); if (noise) errs.add = () => {}; const from = host && await poorHost(host);
  if (save) await page.addInitScript(([k, s]) => { if (!localStorage.getItem(k)) localStorage.setItem(k, JSON.stringify(s)); }, [KEY, save]);
  if (init) await page.addInitScript(init);
  if (route) await page.route('**/film/*.mp4', route);
  const g = {
    page, key: (k) => page.keyboard.press(k), wait: (ms) => page.waitForTimeout(ms), get: (f, a) => page.evaluate(f, a),
    until: (f, a, ms = 40000) => page.waitForFunction(f, a, { timeout: ms, polling: 50 }),
    shot: (n) => page.screenshot({ path: `${dir}/${name}-${n}.jpg`, type: 'jpeg', quality: 86 }),
    st: (s) => g.until((x) => window.game?.state === x && game.booted, s), screen: () => g.get(() => game.ui.screen),
    /** The film moves, and is t seconds in. */
    plays: (t = 0.2) => g.until((x) => { const v = document.querySelector('.film video'); return v && !v.paused && v.currentTime > x; }, t),
    awake: () => g.get(() => document.querySelector('.film')?.classList.contains('awake')), asleep: () => g.until(() => !document.querySelector('.film').classList.contains('awake')),
    video: () => g.get(() => { const v = document.querySelector('.film video'); return v && { t: v.currentTime, muted: v.muted, volume: v.volume, paused: v.paused, src: v.currentSrc }; }),
    seek: (t) => g.get((x) => new Promise((r) => { const v = document.querySelector('.film video'); v.addEventListener('seeked', () => setTimeout(r, 250), { once: true }); v.currentTime = x; }), t),
    note: () => g.get(() => document.querySelector('.film-note').textContent), seen: () => g.get((k) => !!JSON.parse(localStorage.getItem(k) ?? '{}').seen?.film, KEY),
  };
  let timer; const late = new Promise((_, no) => { timer = setTimeout(() => no(new Error(`took more than ${seconds} s`)), seconds * 1000); });
  try { await page.goto((from?.url ?? base) + url); await Promise.race([use(g), late]); } catch (e) { ok(`${name}: ${e.message.slice(0, 300)}`, false); await g.shot('stuck').catch(() => {}); }
  clearTimeout(timer); ok(`${name}: no errors`, !errs.size, [...errs].join('\n')); await c.close(); from?.close();
}

visit('first', async (g) => {
  await g.until(() => window.game?.ui); ok('the film is the first thing on the screen, not the barometer', (await g.screen()) === 'film');
  const early = await g.get((k) => [document.querySelector('.film video').currentTime, !!JSON.parse(localStorage.getItem(k) ?? '{}').seen?.film], KEY); ok('it is not remembered before it has been seen', !early[1] || early[0] > 1.9, JSON.stringify(early)); await g.plays(0.1); await g.shot('start');
  await g.until(() => game.booted); const q = await g.get(() => { const v = document.querySelector('.film video'), p = v.getVideoPlaybackQuality(); return { t: v.currentTime, dropped: p.droppedVideoFrames, of: p.totalVideoFrames }; }); console.log('      loaded behind it:', JSON.stringify(q));
  ok('few frames are lost while the game loads', q.dropped <= q.of * 0.1, JSON.stringify(q));
  ok('the title waits', (await g.screen()) === 'film' && (await g.get(() => game.state)) === 'film');
  const r = await g.get(async () => { let n = 0; const old = game.pipeline.render; game.pipeline.render = (...a) => { n++; return old.apply(game.pipeline, a); }; await new Promise((r) => setTimeout(r, 1000)); game.pipeline.render = old; return n; }); ok('nothing is drawn behind it', r === 0, String(r));
  ok('and no title music', await g.get(() => !game.audio.stats().music)); await g.plays(2.6); ok('now it is remembered', await g.seen());
  await g.asleep(); ok('Skip goes away', true);
  await g.seek(LEAD + SECONDS - 1); await g.st('title'); await g.wait(1200); await g.shot('title'); ok('the title follows the end', (await g.screen()) === 'title');
});
visit('second', async (g) => { const names = new Set(); await g.until(() => window.game?.ui); names.add(await g.screen()); await g.st('title'); names.add(await g.screen()); ok('no film on the second visit', !names.has('film') && names.has('title')); ok('the title offers it', await g.get(() => document.querySelector('.title .watch')?.textContent === 'Watch the opening')); }, { save: SEEN });
visit('reload', async (g) => { await g.plays(2.4); await g.until(() => game.save.seen.film); await g.page.reload(); await g.until(() => window.game?.ui); await g.wait(300); ok('after a reload it does not begin again', (await g.screen()) !== 'film'); });
visit('nostorage', async (g) => { await g.until(() => history.state?.filmSeen); await g.page.reload(); await g.until(() => window.game?.ui); await g.wait(300); ok('nor without storage', (await g.screen()) !== 'film'); }, { init: () => { Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('blocked', 'SecurityError'); } }); } });

/** Starts a track from the menu and says which scene comes before its first day, if any. */
const begins = async (g, track) => { await g.st('title'); return g.get(async (t) => { let scene = null; game.on('start', { track: t }); while (!['intro', 'ready', 'play'].includes(game.state)) { if (game.state === 'scene') { scene = game.director.id ?? scene; if (scene) break; } await new Promise((r) => setTimeout(r, 30)); } return [scene, scene ? null : game.stageId]; }, track); };
const same = (r, scene, day) => r[0] === scene && r[1] === day;
visit('whole', async (g) => {
  await g.plays(1); await g.until(() => game.booted); await g.seek(LEAD + SECONDS - 1); let r = await begins(g, 'beginner'); ok('after the whole film the first track begins with its first day', same(r, null, 'slipway'), JSON.stringify(r));
  await g.page.reload(); r = await begins(g, 'beginner'); ok('on another visit the scene is back', same(r, 'calmOpen', null), JSON.stringify(r));
});
visit('wholeother', async (g) => { await g.plays(1); await g.until(() => game.booted); await g.seek(LEAD + SECONDS - 1); const r = await begins(g, 'advanced'); ok('the other tracks keep their scene', same(r, 'groundOpen', null), JSON.stringify(r)); });
visit('skipped', async (g) => { await g.plays(1); await g.until(() => game.booted); await g.key('Escape'); await g.wait(300); await g.key('Escape'); const r = await begins(g, 'beginner'); ok('who skips the film gets the scene', same(r, 'calmOpen', null), JSON.stringify(r)); });

visit('mouse', async (g) => {
  await g.st('title'); await g.wait(1300); await g.shot('title'); const b = g.page.locator('.watch'), r = await b.boundingBox();
  await g.page.mouse.move(300, 300); await g.page.mouse.move(r.x + r.width / 2, r.y + r.height / 2, { steps: 4 }); await g.wait(200); await g.shot('over');
  await g.page.mouse.click(r.x + r.width / 2, r.y + r.height / 2); await g.plays(0.5); ok('a click on the button plays it', (await g.get(() => game.state)) === 'film');
  ok('without the title music', await g.get(() => !game.audio.stats().music));
  await g.asleep(); await g.shot('asleep'); await g.page.mouse.move(400, 300, { steps: 3 }); ok('moving the mouse shows Skip', await g.awake()); await g.shot('awake');
  await g.page.mouse.click(400, 300); await g.wait(200); ok('a click on the picture ends nothing', (await g.screen()) === 'film');
  await g.page.locator('.film .skip').click(); await g.st('title'); ok('Skip leads back to the title', (await g.screen()) === 'title');
  await g.until(() => game.audio.stats().music?.name === 'title'); ok('and the title music comes back', true);
  await g.wait(900); await g.page.mouse.move(r.x + 5, r.y + r.height / 2); await g.page.mouse.move(r.x + 9, r.y + r.height / 2); await g.page.mouse.move(200, 200, { steps: 3 }); await g.key('Enter'); await g.wait(300); ok('a mouse that only passed the button does not make Enter play it', (await g.screen()) === 'menu');
}, { save: SEEN });
visit('keyboard', async (g) => {
  await g.st('title'); await g.wait(700); await g.key('Tab'); await g.wait(100); ok('Tab finds the button', await g.get(() => document.activeElement.matches('.watch'))); await g.shot('tab');
  await g.key('Enter'); await g.plays(0.5); ok('Enter on it plays the film', (await g.screen()) === 'film');
  await g.asleep(); await g.key('Space'); await g.wait(150); ok('one key only shows Skip', (await g.screen()) === 'film' && await g.awake()); await g.shot('skip');
  await g.asleep(); await g.key('Escape'); await g.wait(150); ok('one Escape ends nothing', (await g.screen()) === 'film'); await g.key('Escape'); await g.st('title'); ok('the second does', true);
  await g.wait(800); await g.key('ArrowDown'); await g.key('Space'); await g.plays(0.3); ok('the arrow finds the button too', true); await g.key('Tab'); await g.wait(100); ok('Tab goes to Skip', await g.get(() => document.activeElement.matches('.skip'))); await g.key('Enter'); await g.st('title');
  await g.key('Enter'); await g.wait(100); ok('a key too many on the way out begins nothing', (await g.screen()) === 'title');
  await g.wait(800); await g.key('KeyX'); await g.wait(300); ok('any other key still begins', (await g.screen()) === 'menu');
  await g.wait(700); await g.shot('menu'); await g.page.locator('.dial-item', { hasText: 'Watch the opening' }).click(); await g.plays(0.3); await g.key('Escape'); await g.key('Escape'); await g.st('menu'); await g.wait(200); ok('from the menu back to the menu, at the same entry', await g.get(() => game.ui.screen === 'menu' && /opening/.test(document.activeElement.textContent)));
}, { save: SEEN });
const PAD = () => { const b = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })), pad = { connected: true, index: 0, id: 'test', mapping: 'standard', axes: [0, 0, 0, 0], buttons: b }; navigator.getGamepads = () => [pad]; window.tapPad = async (i) => { b[i].pressed = true; await new Promise((r) => setTimeout(r, 120)); b[i].pressed = false; await new Promise((r) => setTimeout(r, 120)); }; };
visit('pad', async (g) => {
  const tap = (i) => g.get((x) => window.tapPad(x), i); await g.st('title'); await g.wait(700); await tap(13); ok('down on the pad finds the button', await g.get(() => document.activeElement.matches('.watch'))); await tap(0); await g.plays(0.3); ok('A plays the film', (await g.screen()) === 'film');
  await g.asleep(); await tap(0); ok('one button only shows Skip', (await g.screen()) === 'film' && await g.awake()); await g.shot('skip'); await tap(1); await g.st('title'); ok('the next one skips', true);
  await g.wait(800); await tap(1); await g.wait(300); ok('any other button still begins', (await g.screen()) === 'menu');
}, { save: SEEN, init: PAD });
visit('padfirst', async (g) => { const tap = (i) => g.get((x) => window.tapPad(x), i); await g.plays(0.3); await tap(2); await tap(1); await tap(1); await g.wait(100); ok('a pad skips the first showing too', (await g.screen()) !== 'film'); await g.st('title'); await g.wait(300); ok('and the title stays', (await g.screen()) === 'title'); }, { init: PAD });

visit('early', async (g) => { // skipped long before the game is ready
  await g.plays(0.05); await g.key('Escape'); await g.key('Escape'); const s = await g.get(() => [game.ui.screen, !!game.booted, document.querySelector('.boot:not(.leaving) .boot-note')?.textContent]); await g.wait(500); await g.shot('boot');
  ok('skipped early: the barometer shows the rest', s[0] === 'boot' && !s[1] && s[2], JSON.stringify(s)); await g.st('title'); ok('then the title', (await g.screen()) === 'title');
});
visit('late', async (g) => { await g.until(() => game.booted, null, 60000); await g.key('Escape'); await g.key('Escape'); await g.wait(100); ok('skipped late: straight to the title', (await g.screen()) === 'title'); });

visit('blocked', async (g) => {
  await g.plays(1); let v = await g.video(); ok('refused sound, it runs silent', v.muted); ok('and says so', (await g.note()) === 'Press any key for sound', await g.note()); await g.wait(600); await g.shot('silent');
  await g.seek(3); await g.get(() => addEventListener('keydown', () => { const x = document.querySelector('.film video'); window.after = { t: x.currentTime, muted: x.muted }; }, { once: true })); // asked in the page, after the game's own listener: a busy machine answers late
  await g.key('KeyX'); v = await g.get(() => window.after); ok('a key brings the sound, from the beginning', !v.muted && v.t < 0.1, JSON.stringify(v)); await g.plays(0.3); ok('and it runs on', !(await g.video()).muted); ok('and does nothing else', (await g.note()) === '');
  await g.key('KeyX'); await g.wait(100); ok('the next one shows Skip', await g.awake() && (await g.screen()) === 'film');
}, { blocked: true });
visit('blockedlate', async (g) => { await g.plays(1); await g.seek(40); await g.page.mouse.click(400, 300); await g.wait(500); const v = await g.video(); ok('a click later on goes on from there', !v.muted && !v.paused && v.t > 40, JSON.stringify(v)); }, { blocked: true });
visit('blockedesc', async (g) => { await g.plays(1); await g.key('Escape'); await g.wait(100); ok('Escape without sound shows Skip', (await g.screen()) === 'film' && await g.awake()); await g.key('Escape'); await g.wait(100); ok('and twice skips', (await g.screen()) !== 'film'); }, { blocked: true });
visit('refused', async (g) => { await g.until(() => /begin/.test(document.querySelector('.film-note')?.textContent)); await g.wait(7000); ok('not even silent: it waits to be asked, with Skip in sight', (await g.awake()) && (await g.screen()) === 'film'); await g.shot('ask'); await g.get(() => { window.LET = true; }); await g.key('KeyX'); await g.plays(0.3); ok('and then plays with sound', !(await g.video()).muted); }, { init: () => { const play = HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play = function () { return window.LET ? play.call(this) : Promise.reject(new DOMException('no', 'NotAllowedError')); }; } });

visit('missing', async (g) => { await g.st('title'); ok('without a file the title comes', (await g.screen()) === 'title'); ok('with no button for it', await g.get(() => !document.querySelector('.watch'))); ok('and it is not remembered as seen', !(await g.seen())); }, { route: (r) => r.fulfill({ status: 404, body: '' }) });
visit('damaged', async (g) => { await g.st('title'); ok('a file that is no film leads to the title', (await g.screen()) === 'title'); }, { route: (r) => r.fulfill({ status: 200, contentType: 'video/mp4', body: '<!doctype html>'.repeat(500) }) });
visit('stalled', async (g) => { const t = Date.now(); await g.until(() => window.game?.ui?.screen === 'film'); await g.until(() => /Waiting/.test(document.querySelector('.film-note')?.textContent)); await g.shot('waiting'); ok('it says that it waits, with Skip in sight', await g.awake()); await g.until(() => game.state === 'title'); const s = (Date.now() - t) / 1000; ok(`a file that never comes is given up after ${s.toFixed(0)} s`, s < 30); }, { route: () => {} });
visit('half', async (g) => { await g.plays(0.5); ok('when only the large file is missing, the small one plays', /small/.test((await g.video()).src)); }, { route: (r) => (/small/.test(r.request().url()) ? r.continue() : r.fulfill({ status: 404, body: '' })) });

visit('slow', async (g) => { // a line that carries the small file but not the large one
  await g.st('title'); const net = await g.page.context().newCDPSession(g.page); await net.send('Network.enable'); await net.send('Network.emulateNetworkConditions', { offline: false, latency: 60, downloadThroughput: 1.5e6 / 8, uploadThroughput: 1e6 }); await g.get(() => { game.playFilm(); });
  await g.until(() => /small/.test(document.querySelector('.film video')?.currentSrc)); const a = await g.video(); await g.until((t) => document.querySelector('.film video').currentTime > t + 1, a.t); ok('on a slow line it changes to the small file and goes on', true);
}, { save: SEEN });
const watching = async (g) => { await g.st('title'); await g.wait(700); await g.get(() => game.playFilm()); }, small = (g) => g.until(() => /small/.test(document.querySelector('.film video')?.currentSrc)), told = (g) => g.get(() => document.querySelector('.title .news')?.textContent ?? '');
visit('thin', async (g) => { // a phone on a line that is too slow even for the small file: it halts and goes on, and never asks for the large one
  await watching(g); const srcs = new Set(); let halts = 0, was = '';
  for (let i = 0; i < 100; i++) { await g.wait(400); const v = await g.video(); if (!v) break; srcs.add(v.src.split('/').pop()); const n = await g.note(); if (n && !was) halts++; was = n; }
  const v = await g.video(); console.log('      thin line:', halts, 'halts in 40 s, at', v?.t.toFixed(1), 's of the film'); await g.shot('halt'); ok('a slow line is waited for, with the small file only', !!v && halts > 1 && v.t > 8 && srcs.size === 1 && srcs.has('opening-small.mp4'), JSON.stringify([v, halts, [...srcs]]));
}, { save: SEEN, url: '?film=0', size: [390, 844], touch: true, host: { bps: { small: 0.7e6, large: 0.7e6 } }, seconds: 90 });
visit('cut', async (g) => { // the line goes dead in the middle of the first showing
  await g.st('title'); await g.wait(2300); ok('a film that breaks off says so on the title', /got stuck/.test(await told(g)), await told(g)); await g.shot('title'); ok('and stays on offer', await g.get(() => !!document.querySelector('.watch'))); await g.key('KeyX'); await g.wait(500); ok('in the menu too', await g.get(() => /Watch the opening/.test(document.querySelector('.menu')?.innerText)));
}, { host: { cap: { large: 9e6, small: 0 } } });
visit('cutphone', async (g) => { await watching(g); await g.plays(3); const t = await g.get(async () => { let src = ''; const v = document.querySelector('.film video'); while (game.state === 'film') { src = v.currentSrc || src; await new Promise((r) => setTimeout(r, 50)); } return src; }); ok('a phone does not turn to the large file when nothing arrives', /small/.test(t), t); await g.wait(500); await g.shot('title'); ok('and says that it stopped', /got stuck/.test(await told(g))); }, { save: SEEN, url: '?film=0', size: [390, 844], touch: true, host: { cap: { small: 2.5e6 } } });
visit('noranges', async (g) => { // a host that cannot send the middle of a file
  await watching(g); const r = await g.get(async () => { let last = 0, back = 0; const v = document.querySelector('.film video'); while (game.state === 'film') { if (v.currentTime < last - 1 && v.isConnected) back = last; last = Math.max(last, v.currentTime); await new Promise((r) => setTimeout(r, 50)); } return { last, back }; }); await g.wait(400);
  ok('without ranges the film does not begin again in the middle', r.last > 6 && !r.back && /got stuck/.test(await told(g)), JSON.stringify(r));
}, { save: SEEN, url: '?film=0', host: { ranges: false, cap: { large: 14e6 } } });
visit('norangesearly', async (g) => { await watching(g); await small(g); await g.plays(1); ok('but it still changes to the small file at the start', true); }, { save: SEEN, url: '?film=0', host: { ranges: false, bps: { large: 1.5e6 } } });
visit('older', async (g) => { await g.plays(2.5); await g.until(() => game.save.seen.film); await g.key('Escape'); await g.key('Escape'); await g.st('title'); await g.wait(800); await g.key('KeyX'); await g.wait(400); ok('a save from before the film sees it once, and the run is still there', await g.get(() => /Continue/.test(document.querySelector('.menu').innerText))); await g.page.reload(); await g.until(() => window.game?.ui); await g.wait(300); ok('and only once', (await g.screen()) !== 'film'); }, { save: { version: 2, cleared: { slipway: true }, seen: { slipway: true }, run: { track: 'beginner', index: 1, lives: 3, score: 900, feathers: 12, time: 60, times: {}, todo: [] } } });
visit('counted', async (g) => { await watching(g); const t = await g.get(async () => { const v = document.querySelector('.film video'); while (!game.save.seen.film) await new Promise((r) => requestAnimationFrame(r)); return v.currentTime; }); ok(`it counts as seen after two seconds (${t.toFixed(2)})`, t >= 2 && t < 3.5); }, { url: '?film=0' });
visit('mash', async (g) => {
  await g.st('title'); await g.wait(700); await g.key('KeyX'); await g.wait(700); await g.page.locator('.dial-item', { hasText: 'Watch the opening' }).click(); await g.plays(1); await g.asleep();
  await g.key('Tab'); await g.key('Enter'); await g.wait(100); ok('Tab and Enter at once skip', (await g.screen()) === 'menu'); await g.key('Enter'); await g.wait(300); ok('an Enter too many does not begin it again', (await g.screen()) === 'menu'); await g.wait(500); await g.key('Enter'); await g.wait(300); ok('a later one does', (await g.screen()) === 'film');
}, { save: SEEN });
visit('nogl', async (g) => { await g.until(() => /could not start/.test(document.body.innerText)); await g.wait(500); await g.shot('message'); ok('no film over the message that the game cannot start', (await g.screen()) === 'none'); }, { noise: /./, init: () => { const get = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (k, ...a) { return /webgl/.test(k) ? null : get.call(this, k, ...a); }; } });

visit('hidden', async (g) => {
  const hide = (v) => g.get((h) => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => h }); Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (h ? 'hidden' : 'visible') }); document.dispatchEvent(new Event('visibilitychange')); }, v);
  await g.plays(1); await hide(true); await g.wait(200); const a = await g.video(); await g.wait(1200); const b = await g.video(); ok('a hidden tab stops it', a.paused && a.t === b.t); await hide(false); await g.wait(700); const c = await g.video(); ok('and it goes on where it was', !c.paused && c.t >= b.t && c.t < b.t + 2);
  await g.get(() => document.querySelector('.film video').pause()); await g.wait(8000); ok('stopped by a media key it waits', (await g.screen()) === 'film' && /go on/.test(await g.note())); await g.key('Space'); await g.wait(400); ok('until any key', !(await g.video()).paused);
});
visit('volume', async (g) => { await g.plays(0.3); const v = await g.video(); ok('the volume follows the settings', Math.abs(v.volume - 0.5 ** 1.6) < 0.01, String(v.volume)); }, { save: { version: 2, settings: { master: 0.5 } } });
visit('mute', async (g) => { await g.plays(1); ok('no question about sound at volume nought', (await g.video()).muted && !(await g.note())); }, { blocked: true, save: { version: 2, settings: { master: 0 } } });
visit('calm', async (g) => { await g.key('Space'); await g.plays(5); ok('with reduced motion it plays and Skip stays', await g.awake()); await g.key('Escape'); await g.wait(200); ok('and still one Escape alone ends nothing', (await g.screen()) === 'film'); }, { save: { version: 2, settings: { reducedMotion: true } } });
visit('stage', async (g) => { await g.until(() => window.game?.ui); const s = await g.screen(); await g.until(() => game.state === 'intro'); ok('?stage goes straight to the stage', s !== 'film' && (await g.get(() => game.stageId)) === 'ferry'); }, { url: '?stage=ferry' });
visit('off', async (g) => { await g.until(() => window.game?.ui); const s = await g.screen(); await g.st('title'); ok('?film=0 goes without', s !== 'film' && !(await g.seen())); }, { url: '?film=0' });
visit('forced', async (g) => { await g.plays(0.3); ok('?film=1 plays it again', true); }, { url: '?film=1', save: SEEN });
visit('words', async (g) => { // the captions, by jumping about
  await g.plays(0.2); const long = CAPTIONS.reduce((a, c) => (c.line.length > a.line.length ? c : a)), cue = CAPTIONS.find((c) => c.cue && c.line), oda = CAPTIONS.find((c) => c.by === 'oda'), read = () => g.get(() => ({ line: [...document.querySelectorAll('.film .caption p:not(.out) .said')].map((s) => s.textContent).join(''), who: document.querySelector('.film .caption p:not(.out) .plate-name.on b')?.textContent, heard: document.querySelector('.film .heard p:not(.out)')?.innerText.trim() }));
  for (const [t, c, name] of [[long.on + 1.5, long, 'The narrator'], [cue.cue.on + 0.3, cue, 'The narrator'], [oda.on + 1, oda, 'Oda'], [long.on + 1, long, 'The narrator']]) { await g.seek(t); await g.wait(500); const r = await read(); ok(`at ${t.toFixed(1)} s: ${name}`, r.line === c.line && r.who === name, JSON.stringify(r)); if (c === cue) ok('the bird in brackets', r.heard === `[${c.cue.text}]`, JSON.stringify(r)); await g.shot(`${t.toFixed(0)}`); }
});
for (const [w, h, touch] of [[360, 640, true], [390, 844, true], [844, 390, true], [820, 1180, true], [1024, 768], [1280, 720], [1920, 1080], [2560, 1080], [3440, 1440], [900, 420]]) visit(`size${w}x${h}`, async (g) => {
  await g.plays(0.3); const at = CAPTIONS.reduce((a, c) => (c.line.length > a.line.length ? c : a)), cue = CAPTIONS.find((c) => c.cue && c.line); await g.seek(at.on + 2); await g.wait(1000); if (touch) await g.page.touchscreen.tap(w / 2, h / 2); else await g.page.mouse.move(w / 2, h / 2, { steps: 3 }); await g.wait(500); await g.shot('words');
  const r = await g.get(() => { const q = (s) => { const b = document.querySelector(s).getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom]; }, rg = document.createRange(); rg.selectNodeContents(document.querySelector('.film .caption p:not(.out)')); const c = rg.getBoundingClientRect(); return { v: q('.film video'), c: [c.left, c.top, c.right, c.bottom], s: q('.film .skip') }; });
  const [x0, y0, x1, y1] = r.v, cross = r.c[2] > r.s[0] && r.c[3] > r.s[1] && r.c[1] < r.s[3];
  ok(`${w}x${h}: picture 2.39, in the window, words under it and clear of Skip`, Math.abs((x1 - x0) / (y1 - y0) - 2.388) < 0.02 && x0 >= -0.5 && y0 >= -0.5 && x1 <= w + 0.5 && r.c[1] >= y1 - 1 && r.c[3] <= h && r.c[0] >= 0 && r.c[2] <= w && !cross && r.s[2] <= w && r.s[3] <= h, JSON.stringify(r)); ok(`${w}x${h}: as large as it fits`, x1 - x0 > w - 1 || y1 > h * 0.6, JSON.stringify(r.v));
  if (touch) ok(`${w}x${h}: ${Math.min(w, h) < 500 ? 'the small file' : 'the large file'}`, /small/.test((await g.video()).src) === Math.min(w, h) < 500);
  await g.seek(cue.cue.on + 0.4); await g.wait(400); await g.shot('heard'); await g.get(() => { game.ui.show('title', { film: true }); }); await g.wait(1400); await g.shot('title');
}, { size: [w, h], touch: !!touch });
visit('tap', async (g) => {
  await g.plays(1); await g.wait(4000); ok('silent on a phone it says "Tap for sound"', (await g.note()) === 'Tap for sound', await g.note()); const r = await g.page.locator('.film .skip').boundingBox(), on = [r.x + r.width / 2, r.y + r.height / 2];
  await g.page.touchscreen.tap(...on); await g.wait(500); ok('a tap where Skip was hidden brings only the sound', (await g.screen()) === 'film' && !(await g.video()).muted); await g.asleep();
  await g.page.touchscreen.tap(...on); await g.wait(400); ok('or shows Skip', (await g.screen()) === 'film' && await g.awake()); await g.page.touchscreen.tap(...on); await g.wait(200); ok('a tap on Skip skips', (await g.screen()) !== 'film');
  await g.st('title'); await g.wait(1500); await g.page.locator('.watch').tap(); await g.plays(0.2); ok('and the button plays it again', (await g.screen()) === 'film');
}, { size: [390, 844], touch: true, blocked: true });
for (const job of alone) await job();
await Promise.all([0, 1, 2].map(async () => { while (jobs.length) await jobs.shift()(); }));
await free.close(); await strict.close();
