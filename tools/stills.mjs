// Takes the photographs of the practice list with the game itself: src/stills/<id>.webp, for every stage, roost and story scene.
//   node tools/stills.mjs            only what is new, or whose stage has changed since its picture was taken
//   node tools/stills.mjs ferry calmLamp --force
// Needs the dev server. src/stills/taken.json remembers which version of each stage was photographed; the tests compare it.
import { mkdirSync, readFileSync, writeFileSync, existsSync, readdirSync, unlinkSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import { STAGES, ROOSTS, TRACK_OF, stageById } from '../src/stages/index.js';
import { SCENES } from '../src/story/story.js';

const DIR = 'src/stills', W = 1120, H = 840, VERSION = 2;
/** Which shot of a scene, and how far into it. The others: the first one, nearly at its end. */
const MOMENT = { calmEnd: [0, 0.5], groundFour: [1, 0.3], stormSinging: [1, 0.6], stormEnd: [2, 0.2], calmLamp: [1, 0.5], stormOpen: [0, 0.7] };
export const everything = () => [...Object.values(STAGES).flat().map((s) => s.id), ...Object.values(ROOSTS).flat().filter((id) => TRACK_OF[id]), ...Object.keys(SCENES)];
/** A field's shape is a function: its text, and what it says at some places, in case that depends on something outside it. */
const plain = (k, v) => { if (typeof v !== 'function') return v; const at = []; for (let x = -24; x <= 24; x += 3.7) for (let z = -24; z <= 24; z += 3.7) { try { at.push(+Number(v(x, z)).toFixed(4)); } catch { /* not that kind of function */ } } return [String(v), at]; };
export const fingerprint = (id) => createHash('sha1').update(JSON.stringify([VERSION, TRACK_OF[id] ? stageById(id) : [SCENES[id].world, SCENES[id].mood, MOMENT[id] ?? null]], plain)).digest('hex').slice(0, 12);
export const taken = () => (existsSync(`${DIR}/taken.json`) ? JSON.parse(readFileSync(`${DIR}/taken.json`, 'utf8')) : {});

async function main() {
  const { chromium } = await import('playwright-core');
  const argv = process.argv.slice(2), force = argv.includes('--force'), asked = argv.filter((a) => !a.startsWith('--')), book = taken(), all = everything();
  mkdirSync(DIR, { recursive: true });
  for (const f of readdirSync(DIR)) if (f.endsWith('.webp') && !all.includes(f.slice(0, -5))) { unlinkSync(`${DIR}/${f}`); delete book[f.slice(0, -5)]; }
  const todo = (asked.length ? asked : all).filter((id) => force || asked.length || book[id] !== fingerprint(id) || !existsSync(`${DIR}/${id}.webp`));
  // Stages of one world after another, so that each window seldom has to build a world.
  const lanes = [0, 1, 2].map((i) => todo.filter((id) => ['estuary', 'canyon', 'storm'].indexOf(SCENES[id]?.world ?? { beginner: 'estuary', advanced: 'canyon', expert: 'storm' }[TRACK_OF[id]?.track]) === i)).filter((l) => l.length);
  const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--autoplay-policy=no-user-gesture-required'] });
  let bad = 0;
  await Promise.all(lanes.map(async (lane) => {
    const p = await b.newPage({ viewport: { width: W, height: H } }); p.on('pageerror', (e) => { bad++; console.log(String(e.stack).slice(0, 400)); });
    const boot = async () => { await p.goto('http://localhost:5173/?film=0'); await p.waitForFunction(() => window.game?.state === 'title', null, { timeout: 120000 }); await p.addStyleTag({ content: '#ui{visibility:hidden!important}' }); await p.evaluate(() => { game.setting('quality', 'high'); }); };
    await boot();
    for (const id of lane) {
      try {
        if (TRACK_OF[id]) {
          await p.evaluate(async (id) => {
            game.hidden = false; game.practice = true; await game.enterStage(id);
            const [{ Survey, SURVEY }, { groundPoints, wallPoints }, { Vector3 }, { sunToScreen }] = await Promise.all([import('/src/game/survey.js'), import('/src/game/minimap.js'), import('/node_modules/.vite/deps/three.js'), import('/src/render/pipeline.js')]);
            game.hidden = true; game.restart(); game.chase.snap(game.ballWorld, game.stage.start.yaw * Math.PI / 180);
            const C = game.camera, points = groundPoints(game.stage, game.sim), look = new Vector3().copy(game.chase.look), pos = new Vector3().copy(game.chase.pos);
            for (const g of game.stage.goals) { const e = g.matrix.elements; if (!g.body.moving) points.push(e[12], e[13] + 5, e[14]); }
            const wide = SURVEY.wide, tall = SURVEY.tall; SURVEY.wide = 0.88; SURVEY.tall = 0.7;
            const s = new Survey(C, points, { pos, look, fov: 58 }, wallPoints(game.stage, game.sim)), pitch = s.toPitch;
            // The overview opens from behind the ball. Up to 60 degrees either side of that is allowed here if it brings the course closer.
            let best = [Infinity, 0]; const side = { 'low-water': 60 }[id]; /* the sun glares on it from the other side */ for (let a = side ?? -60; a <= (side ?? 60); a += 10) { const yaw = s.home.yaw + a * Math.PI / 180, d = s.fit(yaw, pitch) * (1 + Math.abs(a) * 0.0012); if (d < best[0]) best = [d, yaw]; }
            const yaw = best[1], d = s.fit(yaw, pitch), c = s.centre; SURVEY.wide = wide; SURVEY.tall = tall;
            C.position.set(c.x + Math.sin(yaw) * Math.cos(pitch) * d, c.y + Math.sin(pitch) * d - d * 0.055, c.z + Math.cos(yaw) * Math.cos(pitch) * d); C.lookAt(c.x, c.y - d * 0.055, c.z); C.fov = SURVEY.fov; C.updateProjectionMatrix(); C.updateMatrixWorld();
            game.veil = game.veilTo = game.fade = 0;
            const P = game.pipeline.params, w = game.world, D = game.world.grade ?? {}; for (const k of ['exposure', 'contrast', 'saturation', 'tint', 'bloom', 'vignette']) if (D[k] !== undefined) P[k] = D[k];
            P.sunVisible = sunToScreen(new Vector3().copy(w.sun.position).sub(w.sun.target.position).normalize(), C, P.sunUv) * 0.35 * (Math.max(Math.abs(P.sunUv[0] - 0.5), Math.abs(P.sunUv[1] - 0.5)) < 0.6 ? 1 : 0);
            for (let i = 0; i < 24; i++) { game.world.update(1 / 30, game.clock += 1 / 30, C, game.ballWorld); game.camLocal.copy(C.position); game.view.update(game.sim, 0, 1 / 30, game.camLocal); game.birdBall.update(1 / 30, game.birdState); game.pipeline.params.fade = 0; game.pipeline.params.aperture = 0; game.pipeline.render(game.scene, C, 1 / 30); await new Promise(requestAnimationFrame); }
          }, id);
        } else {
          const [shot, k] = MOMENT[id] ?? [0, 0.8];
          await p.evaluate((id) => { game.hidden = false; game.playScene(id); }, id); await p.waitForFunction((id) => game.state === 'scene' && game.director.id === id, id, { timeout: 90000 });
          for (let i = 0; i < shot; i++) { await p.waitForFunction((i) => game.director.i >= i && !game.director.loading, i, { timeout: 60000 }); await p.evaluate((i) => { if (game.director.i === i) game.director.advance(); }, i); }
          await p.waitForFunction(([i, k]) => game.director.i === i && game.director.t >= k * game.director.dur, [shot, k], { timeout: 60000 }); await p.evaluate(() => { game.hidden = true; });
        }
        const png = (await p.screenshot({ type: 'png' })).toString('base64');
        const webp = await p.evaluate(async (s) => { const i = new Image(); i.src = `data:image/png;base64,${s}`; await i.decode(); const c = new OffscreenCanvas(i.width, i.height); c.getContext('2d').drawImage(i, 0, 0); const u = new Uint8Array(await (await c.convertToBlob({ type: 'image/webp', quality: 0.78 })).arrayBuffer()); let t = ''; for (let j = 0; j < u.length; j += 8192) t += String.fromCharCode(...u.subarray(j, j + 8192)); return btoa(t); }, png);
        if (!TRACK_OF[id]) await p.evaluate(() => { game.hidden = false; game.director.stop(); }); // or its light stays on
        writeFileSync(`${DIR}/${id}.webp`, Buffer.from(webp, 'base64')); book[id] = fingerprint(id);
        writeFileSync(`${DIR}/taken.json`, `${JSON.stringify(Object.fromEntries(Object.entries(book).sort()), null, 1)}\n`); console.log(`${id} ${(webp.length * 0.75 / 1024).toFixed(0)} kB`);
      } catch (e) { bad++; console.log(`${id}: ${e.message.slice(0, 300)}`); await boot(); }
    }
    await p.close();
  }));
  await b.close(); process.exitCode = bad ? 1 : 0;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
