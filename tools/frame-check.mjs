// Checks the one-file build the way a strict host serves it: a sandboxed frame without storage, and a policy that allows nothing from outside.
//   node tools/frame-check.mjs [dist-single/index.html] [shots/frame]
import { chromium } from 'playwright-core';
import { createServer } from 'node:http';
import { readFileSync, mkdirSync } from 'node:fs';
const file = process.argv[2] ?? 'dist-single/index.html', dir = process.argv[3] ?? 'shots/frame'; mkdirSync(dir, { recursive: true });
const csp = "default-src 'none'; script-src 'self' 'unsafe-inline' 'unsafe-eval' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' data: blob:; media-src 'self' data: blob:; worker-src 'self' blob:";
const srv = createServer((q, r) => { if (q.url === '/') { r.setHeader('content-type', 'text/html'); r.end('<body style="margin:0"><iframe src="/g/page.html" sandbox="allow-scripts" allow="autoplay; gamepad; fullscreen" style="border:0;width:100vw;height:100vh;display:block"></iframe>'); } else if (q.url.startsWith('/g/page.html')) { r.setHeader('content-type', 'text/html; charset=utf-8'); r.setHeader('content-security-policy', csp); r.end(readFileSync(file)); } else { r.statusCode = 404; r.end(); } });
await new Promise((r) => srv.listen(0, r)); const port = srv.address().port;
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } }), log = new Set(), out = new Set();
p.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/favicon|404 \(Not Found\)|focus-without-user-activation/.test(m.text())) log.add(m.text().slice(0, 300)); }); p.on('pageerror', (e) => log.add(String(e.stack ?? e).slice(0, 400)));
p.on('request', (q) => { if (!/^(data|blob):/.test(q.url()) && !q.url().startsWith(`http://localhost:${port}/`)) out.add(q.url()); });
await p.goto(`http://localhost:${port}/`);
const f = () => p.frames()[1], until = (s, ms = 60000) => f().waitForFunction((x) => window.game?.state === x, s, { timeout: ms });
const t0 = Date.now(); await until('title'); console.log(`title after ${((Date.now() - t0) / 1000).toFixed(1)} s`); await p.waitForTimeout(1500); await p.screenshot({ path: `${dir}/1-title.jpg`, type: 'jpeg' });
await p.mouse.click(640, 400); await until('menu'); await p.waitForTimeout(800); await p.screenshot({ path: `${dir}/2-menu.jpg`, type: 'jpeg' });
await p.keyboard.press('Enter'); await p.waitForTimeout(600); await p.keyboard.press('Enter'); await until('scene'); await p.waitForTimeout(2500); await p.screenshot({ path: `${dir}/3-story.jpg`, type: 'jpeg' });
await f().evaluate(() => window.game.on('skip', {})); await until('intro'); await p.keyboard.press('Enter'); await until('play');
const z = await f().evaluate(() => window.game.ball.z); await p.keyboard.down('KeyW'); await p.waitForTimeout(900); await p.keyboard.up('KeyW');
const d = await f().evaluate(() => window.game.ball.z) - z; await p.screenshot({ path: `${dir}/4-play.jpg`, type: 'jpeg' }); console.log(`W moved the ball ${d.toFixed(1)} m`);
for (const id of ['slack-bridge', 'wheel']) { await f().evaluate((x) => { window.game.enterStage(x); }, id); await f().waitForFunction((x) => window.game.stageId === x && window.game.state === 'intro', id, { timeout: 60000 }); await p.waitForTimeout(1200); await p.screenshot({ path: `${dir}/5-${id}.jpg`, type: 'jpeg' }); console.log(`${id} loads`); }
for (const x of log) console.log('console:', x); for (const x of out) console.log('outside request:', x);
await b.close(); srv.close(); process.exitCode = log.size || out.size || Math.abs(d) < 1 ? 1 : 0; console.log(process.exitCode ? 'PROBLEMS' : 'ok');
