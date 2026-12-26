// Pictures of who is speaking: node tools/speak.mjs calmOpen:4:cue calmEnd:1:oda [--size 1280x720] [--out shots/speak]
// Each asks for a scene, a shot, and the moment: cue (a bird calls), or the key of a speaker in src/story/speech.js. Taken when the voice is loudest.
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
const argv = process.argv.slice(2), opt = (n, d) => { const i = argv.indexOf(`--${n}`); return i < 0 ? d : argv.splice(i, 2)[1]; };
const [width, height] = opt('size', '1280x720').split('x').map(Number), out = opt('out', 'shots/speak'); mkdirSync(out, { recursive: true });
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--autoplay-policy=no-user-gesture-required'] });
let bad = 0;
await Promise.all(argv.map(async (what) => {
  const [id, shot, who] = what.split(':'), p = await b.newPage({ viewport: { width, height } }); p.on('pageerror', (e) => { bad++; console.log(what, String(e.stack).slice(0, 400)); }); p.on('console', (m) => { if (m.type() === 'error') { bad++; console.log(what, m.text().slice(0, 1500)); } });
  try {
    await p.goto('http://localhost:5173/?film=0'); await p.waitForFunction(() => window.game?.state === 'title', null, { timeout: 60000 });
    await p.evaluate((s) => { game.playScene(s); }, id); await p.waitForFunction((s) => game.state === 'scene' && game.director.id === s, id, { timeout: 60000 });
    // Turns the pages up to the shot, then stops the clock of the scene at the moment asked for.
    await p.evaluate(([i, who]) => new Promise((done) => {
      const d = game.director, update = d.update.bind(d); let held = null;
      d.update = (dt) => {
        if (held !== null) { d.t = held; update(0); return; }
        update(dt); if (d.i < i) { d.advance(); return; }
        const s = d.speech.plan; if (!s || d.loading) return;
        const n = s.notes.filter((q) => (who === 'cue' ? q.who === s.cue?.who : q.who === who)).reduce((a, q) => (!a || q.amp > a.amp ? q : a), null); if (!n) { held = d.t; done(); return; }
        if (d.t >= n.t + n.d * 0.3) { held = d.t; setTimeout(done, 500); }
      };
    }), [Number(shot), who]);
    const f = `${out}/${id}-${shot}-${who}-${width}.png`; await p.screenshot({ path: f }); console.log('saved', f, await p.evaluate(() => JSON.stringify({ name: document.querySelector('.plate-name.on')?.innerText, heard: document.querySelector('.heard')?.innerText, call: +game.birdBall.motion.call.toFixed(2) })));
  } catch (e) { bad++; console.log(what, e.message.slice(0, 300)); }
  await p.close();
}));
await b.close(); process.exit(bad ? 1 : 0);
