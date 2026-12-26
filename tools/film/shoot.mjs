// Shoots the film inside the running game (npm run dev). Needs ffmpeg on the PATH and Chrome.
//   node tools/film/shoot.mjs glass                    a quick look: twelve small stills             -> shots/film/glass.sheet.jpg   (--from 2 --to 4: of those seconds)
//   node tools/film/shoot.mjs glass --video            the same, and it moves (15 a second)          -> also shots/film/glass.preview.mp4
//   node tools/film/shoot.mjs glass --stills 0.5,2,4   those seconds at full size and quality        -> shots/film/glass.0.50.png ...
//   node tools/film/shoot.mjs glass float --final      the real thing, 1920x804, with a film shutter -> shots/film/master/<id>.mkv
//   --size 960x402  --sub 8  --sheet 12  --quality high  --port 5173  --out shots/film  --eval "js" (run in the page after the shot, printed; window.film is the unit)
import { chromium } from 'playwright-core'; import { createServer } from 'node:http'; import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, unlinkSync, openSync, closeSync, writeSync, existsSync } from 'node:fs'; import { join, resolve } from 'node:path';
import { FPS, W, H, shotOf } from '../../src/story/film.js';

const args = process.argv.slice(2), flag = (n) => { const i = args.indexOf('--' + n); if (i < 0) return false; args.splice(i, 1); return true; }, opt = (n, d) => { const i = args.indexOf('--' + n); if (i < 0) return d; const v = args[i + 1]; args.splice(i, 2); return v; };
const final = flag('final'), video = flag('video'), stills = opt('stills')?.split(',').map(Number), big = final || stills, from = +opt('from', 0), to = +opt('to', 1e9), size = opt('size', big ? `${W}x${H}` : '960x402').split('x').map(Number), sub = opt('sub', big ? null : 1), cells = +opt('sheet', 12), ev = opt('eval'), quality = opt('quality', big ? 'ultra' : 'high'), out = resolve(opt('out', 'shots/film')), dev = opt('port', '5173');
if (!args.length) { console.log('which shot?'); process.exit(1); }
for (const id of args) { if (!shotOf(id)) { console.log(`no shot called "${id}"`); process.exit(1); } if (!existsSync(`tools/film/shots/${id}.js`)) { console.log(`tools/film/shots/${id}.js is not there yet`); process.exit(1); } }
mkdirSync(join(out, 'master'), { recursive: true });

// Only so many worlds at once on one graphics card.
const SLOTS = 3, mine = [], alive = (p) => { try { process.kill(p, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
process.on('exit', () => { for (const f of mine) try { unlinkSync(f); } catch { /* gone */ } }); for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => process.exit(1));
for (let got = false, told = false; !got;) {
  for (let i = 0; i < SLOTS && !got; i++) { const p = join(out, `.slot${i}`); try { const fd = openSync(p, 'wx'); writeSync(fd, String(process.pid)); closeSync(fd); mine.push(p); got = true; } catch { try { const o = +readFileSync(p, 'utf8'); if (o && !alive(o)) unlinkSync(p); } catch { /* somebody was faster */ } } }
  if (!got) { if (!told) console.log('waiting for the graphics card'); told = true; await new Promise((r) => setTimeout(r, 700)); }
}

const run = (a) => { const p = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...a], { stdio: ['pipe', 'inherit', 'inherit'] }); p.done = new Promise((r) => p.on('close', r)); p.stdin.on('error', () => {}); return p; };
let sink = null; const server = createServer((q, s) => { const b = []; q.on('data', (d) => b.push(d)); q.on('end', async () => { try { await sink?.(+new URL(q.url, 'http://x').searchParams.get('f'), Buffer.concat(b)); } catch (e) { console.log('sink', e.message); } s.writeHead(200, { 'Access-Control-Allow-Origin': '*' }); s.end(); }); }); server.requestTimeout = 0; await new Promise((r) => server.listen(0, 'localhost', r));
const port = server.address().port, browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--force_high_performance_gpu', '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'] });
let bad = 0;
for (const id of args) {                                          // a fresh page for every shot: what one leaves behind must not turn up in the next
  const S = shotOf(id), page = await browser.newPage({ viewport: { width: size[0], height: size[1] }, deviceScaleFactor: 1 }), seen = new Set(), fault = (t) => { if (seen.has(t)) return; seen.add(t); bad++; console.log('  error: ' + t.slice(0, 1200)); };
  page.on('console', (m) => { if (m.type() === 'error') fault(m.text()); else if (m.text().startsWith('#')) console.log(m.text()); }); page.on('pageerror', (e) => fault(e.stack || e.message));
  try {
    await page.addInitScript((q) => localStorage.setItem('super-bird-ball.v1', JSON.stringify({ version: 2, settings: { quality: q, reducedMotion: false }, seen: { film: true } })), quality);
    await page.goto(`http://localhost:${dev}/?film=0`); await page.waitForFunction('window.game?.booted', null, { timeout: 120000 });
    const raw = (fps) => ['-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', size.join('x'), '-r', String(fps), '-i', '-']; let frames = Array.from({ length: S.frames }, (_, i) => i), finish = async () => {};
    if (stills) { frames = [...new Set(stills.map((t) => Math.min(S.frames - 1, Math.round(t * FPS))))].sort((a, b) => a - b); sink = async (f, b) => { const n = join(out, `${id}.${(f / FPS).toFixed(2)}.png`), p = run([...raw(1), '-frames:v', '1', n]); p.stdin.end(b); await p.done; console.log('saved ' + n); }; } else {
      const file = final ? join(out, 'master', id + '.mkv') : join(out, id + '.preview.mp4'), a = Math.min(S.frames - 1, Math.round(from * FPS)), z = Math.min(S.frames - 1, Math.round(to * FPS)), pick = new Set(Array.from({ length: cells }, (_, i) => Math.round(a + i * (z - a) / Math.max(1, cells - 1)))), moves = final || video, jpg = join(out, id + '.sheet.jpg');
      if (!final) frames = frames.filter((f) => pick.has(f) || (video && f % 2 === 0 && f >= a && f <= z));
      const film = moves && run([...raw(final ? FPS : FPS / 2), ...(final ? ['-vf', 'scale=out_color_matrix=bt709:out_range=tv', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '6', '-pix_fmt', 'yuv444p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709'] : ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p']), file]);
      const sheet = run([...raw(1), '-vf', `scale=640:-2,tile=3x${Math.ceil(pick.size / 3)}:padding=4`, '-frames:v', '1', '-q:v', '3', jpg]);
      sink = async (f, b) => { if (moves && (final || f % 2 === 0) && !film.stdin.write(b)) await new Promise((r) => film.stdin.once('drain', r)); if (pick.has(f)) sheet.stdin.write(b); };
      finish = async () => { if (moves) film.stdin.end(); sheet.stdin.end(); await Promise.all([film?.done, sheet.done]); console.log('saved ' + (moves ? file + ' and ' : '') + jpg); };
    }
    const r = await page.evaluate(`import('/tools/film/rig.js').then((m) => m.shoot(${JSON.stringify({ id, frames, sub: sub == null ? undefined : +sub, shutter: +sub === 1 ? 1 : undefined, port })}))`); await finish();
    console.log(`${id}: ${frames.length} frames in ${(r.ms / 1000).toFixed(1)} s at ${r.size.join('x')} ${r.note ? JSON.stringify(r.note) : ''}`); if (r.size.join() !== size.join()) { bad++; console.log('  the canvas has another size than asked for'); }
    if (ev) console.log('eval -> ' + JSON.stringify(await page.evaluate(ev)));
  } catch (e) { bad++; console.log(`  FAILED ${id} ${e.message.slice(0, 1200)}`); }
  await page.close();
}
await browser.close(); server.close(); process.exit(bad ? 1 : 0);
