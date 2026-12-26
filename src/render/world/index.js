// Picks the world for a stage. Each world lives in its own module, loaded when first needed.
//
// A world module (estuary.js, canyon.js, storm.js) must have this export, named or default:
//   export async function create(renderer, scene, { quality, mood, onProgress }) -> {
//     root, sun, mood, setMood(m): Promise, update(dt, t, camera, focus), flash?(k), wake?(k), grade: { exposure, ... }, dispose() }
// It adds itself to `scene` and sets scene.environment, scene.environmentIntensity and scene.fog.
// createSkyRig() in sky.js does the sky, sun, shadow and environment part.
import { Group } from 'three';
import { createSkyRig } from './sky.js';

// A glob, not a literal import(): a world that does not exist yet must not break the page or the build.
const found = import.meta.glob(['./estuary.js', './canyon.js', './storm.js']);
export const worldIds = ['estuary', 'canyon', 'storm'];

async function load(id) {
  if (found[`./${id}.js`]) return found[`./${id}.js`]();
  // the dev server only learns about new files on restart, so ask for the file by address there
  // (import.meta.url goes through a variable: Vite turns the direct form into a list of files frozen at first request)
  if (import.meta.env?.DEV) { const here = import.meta.url, url = new URL(`./${id}.js`, here).href, r = await fetch(url, { method: 'HEAD' }); if (r.ok && /javascript/.test(r.headers.get('content-type') ?? '')) return import(/* @vite-ignore */ url); }
  return null;
}

/** See docs/DESIGN.md. Unknown or missing worlds give a plain sky, so the rest of the game can still run. */
export async function createWorld(renderer, scene, id, opts = {}) {
  const o = { quality: 'high', mood: 0, ...opts };
  let mod = null;
  if (worldIds.includes(id)) mod = await load(id);
  else console.warn(`world "${id}" is unknown, using a plain sky`);
  const make = mod?.create ?? mod?.default;
  if (mod && !make) throw new Error(`world module "${id}" exports neither create nor default`);
  const world = await (make ?? plainSky(worldIds.includes(id) ? id : 'estuary'))(renderer, scene, o);
  world.id = id;
  return world;
}

/** Sky, sun and light only. */
export const plainSky = (preset) => async function create(renderer, scene, { quality, mood, onProgress }) {
  const root = new Group(); root.name = `world-${preset}-plain`; scene.add(root);
  const fog = scene.fog; scene.fog = null;
  const rig = await createSkyRig(renderer, scene, preset, { quality, mood, onProgress });
  return {
    root, sun: rig.sun, rig, grade: { exposure: 1 },
    get mood() { return rig.mood; },
    setMood: (m) => rig.setMood(m),
    update(dt, t, camera, focus) { rig.update(focus); },
    dispose() { rig.dispose(); scene.remove(root); scene.fog = fog; },
  };
};
