// The picture of a stage: createStageView(stage, { materials, quality, worldId }).
// Static parts are merged per material and per 48 m of ground (so whole regions can be culled);
// each moving body is a Group driven by sim.M. See docs/DESIGN.md section 4.
import { Group, Mesh, Vector3 } from 'three';
import { Sim, S } from '../../sim/stage.js';
import { Geo, rng, hashStr, fracture } from './geo.js';
import { createFloors } from './floors.js';
import { dressPart } from './dress.js';
import { stageMaterials, prepare } from './materials.js';
import { createGates } from './gate.js';
import { createFeathers, paintFeathers } from './feathers.js';
import { createDevices } from './devices.js';
import { createWind } from './wind.js';
import { createGrit } from './grit.js';
import { hangDebris } from './hang.js';
import { buildWave } from './wave.js';
import { createGeese } from './geese.js';

/** Triangles the parts of one stage may use. Big stages get coarser stones rather than fewer. */
const BUDGET = { low: 200e3, medium: 320e3, high: 455e3, ultra: 900e3 };
const DETAIL = { low: 0.4, medium: 0.7, high: 1, ultra: 1.25 }, REGION = 48;

/**
 * Optional: call as soon as the next stage is known, before its world is loaded or while its story card is up. Starts compiling and
 * drawing its materials in the background and returns at once; materials.ready says when they are done.
 * Given { quality, worldId } it also builds the stage itself, a few milliseconds at a time; createStageView then hands that over
 * (and finishes it, if it was not done yet).
 */
export function warmStage(materials, stage, options) {
  prepare(materials, recipesOf(stage));
  if (!options || early?.stage === stage) return;
  drop(); const job = early = { stage, key: keyOf(options), steps: build(stage, { materials, ...options }), view: null };
  const turn = () => { if (early !== job || job.view) return; const t = performance.now(); try { while (!job.view && performance.now() - t < 9) { const q = job.steps.next(); if (q.done) job.view = q.value; } } catch (e) { early = null; console.error(e); return; } if (!job.view) setTimeout(turn, 0); };
  setTimeout(turn, 0);
}
let early = null; // the one stage being built ahead of time
const keyOf = ({ quality = 'high', worldId = 'estuary' }) => `${quality}|${worldId}`;
const finish = (steps) => { for (;;) { const q = steps.next(); if (q.done) return q.value; } };
/** Lets go of a stage that was built ahead but never shown. */
function drop() { const job = early; early = null; if (job) (job.view ?? finish(job.steps)).dispose(); }
const recipesOf = (stage) => new Set(stage.bodies.flatMap((b) => b.parts.map((p) => p.def.mat ?? 'limestone')).flatMap((m) => (m === 'sandstone' ? [m, 'sandstone-top'] : [m])).concat('timber'));

export function createStageView(stage, options = {}) {
  if (early?.stage === stage && early.key === keyOf(options)) { const job = early; early = null; return job.view ?? finish(job.steps); }
  return finish(build(stage, options));
}

/** Yields between parts, so that a big stage can be built without holding up the page. */
function* build(stage, { materials, quality = 'high', worldId = 'estuary' }) {
  const root = new Group(); root.name = `stage:${stage.def.id}`;
  const seed = hashStr(stage.def.id ?? 'stage'); let r = rng(seed); const mats = stageMaterials(materials, recipesOf(stage));
  const probe = new Sim(stage), floors = createFloors(stage, probe), owned = [];
  // The gale blew one way; everything torn, hanging or streaming in this stage agrees with it.
  const ga = r() * Math.PI * 2, gust = [Math.cos(ga), -0.12, Math.sin(ga)];
  const lumps = Array.from({ length: 14 }, () => fracture(r, 1, r.range(0.5, 0.8), r.range(0.6, 1), 5));

  const groups = stage.bodies.map((B) => { const g = B.moving ? new Group() : root; if (B.moving) { g.matrixAutoUpdate = false; root.add(g); } return g; });
  const buckets = new Map(), v = new Vector3(), P = [];
  const ctx = {
    r, detail: DETAIL[quality] ?? 1, world: worldId, gust, floors, moving: false, root, groups, mats, owned, quality,
    geo(mat, part) {
      const e = part.matrix.elements, B = part.body.index, k = B ? `${B}|${mat}` : `0|${mat}|${Math.round(e[12] / REGION)}|${Math.round(e[14] / REGION)}`;
      let b = buckets.get(k); if (!b) { buckets.set(k, (b = { body: B, mat, geo: new Geo() })); b.geo.fit = mats.fit(mat); }
      return b.geo.use(part.matrix);
    },
    joints: (mat) => mats.jointed(mat),
    lump: () => r.pick(lumps),
    abuts(part, run, s) { run.point(s, 0.14, 0, P); return floors.continues(part, P); },
    buried: (part, run, s) => ctx.abuts(part, run, s),
    covered: (part, p) => floors.covered(part, p),
    hiddenTop(part, chart) { let hit = 0, n = 0; for (const p of samples(chart)) { chart.map(p[0], p[1], 0, P); n++; if (floors.covered(part, P)) hit++; } return n > 0 && hit / n > 0.7; },
    /** How far torn masonry may hang below a part without getting into the ball's way. */
    room(part, chart) {
      if (part.body.index) return 0.3; let m = 3;
      for (const p of samples(chart)) { chart.map(p[0], p[1], -chart.thick, v.set(0, 0, 0) && P); v.set(P[0], P[1], P[2]).applyMatrix4(part.matrix); m = Math.min(m, floors.below(v.x, v.y, v.z) - 3); }
      return Math.max(0.2, m);
    },
    local(M, d) { const e = M.elements; return [e[0] * d[0] + e[1] * d[1] + e[2] * d[2], e[4] * d[0] + e[5] * d[1] + e[6] * d[2], e[8] * d[0] + e[9] * d[1] + e[10] * d[2]]; },
    dirToStage(M, d) { const e = M.elements; return [e[0] * d[0] + e[4] * d[1] + e[8] * d[2], e[1] * d[0] + e[5] * d[1] + e[9] * d[2], e[2] * d[0] + e[6] * d[1] + e[10] * d[2]]; },
  };
  const samples = (chart) => { const { outline } = chart.region, c = outline.reduce((s, p) => [s[0] + p[0] / outline.length, s[1] + p[1] / outline.length], [0, 0]), out = chart.kind === 'track' ? chart.fr.filter((_, i) => i % 3 === 1 || chart.fr.length < 5).map((f) => [0, f.len]) : [c]; for (let i = 0; i < outline.length; i += Math.max(1, Math.floor(outline.length / 10))) { const p = outline[i]; if (chart.kind !== 'track') out.push([p[0] * 0.85 + c[0] * 0.15, p[1] * 0.85 + c[1] * 0.15]); } return out; };

  function* assemble() {
    const devices = createDevices(ctx, stage), torn = [];
    for (const B of stage.bodies) {
      ctx.moving = B.index > 0;
      if (B.crumble) { devices.crumble(B); continue; }
      for (const part of B.parts) {
        if (part.hidden) continue;
        const d = part.def, done = d.button ? devices.button(part) : d.bounce || d.kind === 'bumper' ? devices.bumper(part) : d.conveyor ? devices.belt(part) : false;
        if (!done && dressPart(ctx, part) && part.chart && !B.index && !d.ghost) torn.push(part);
        yield;
      }
    }
    devices.finish(); hangDebris(ctx, torn);
    return devices;
  }
  // Build once; if the stage turns out too heavy, build again with detail scaled to fit (about 0.2 s).
  let devices = yield* assemble();
  for (let tries = 0; tries < 3; tries++) {
    let n = 0; for (const b of buckets.values()) n += b.geo.tris; const over = n / (BUDGET[quality] ?? BUDGET.high); if (over <= 1.05 || ctx.detail <= 0.2) break;
    buckets.clear(); for (const o of owned) o.dispose(); owned.length = 0; for (const g of groups) if (g !== root) g.clear(); root.clear(); for (const g of groups) if (g !== root) root.add(g);
    ctx.detail = Math.max(0.2, ctx.detail * Math.pow(over, -1.15)); ctx.r = r = rng(seed); devices = yield* assemble();
  }
  if (stage.feathers.length) yield* paintFeathers();
  yield;
  const gates = createGates(ctx, stage), feathers = createFeathers(ctx, stage), wind = createWind(ctx, stage), cracked = stage.bodies.find((b) => b.crumble);
  if (stage.def.wave) { const w = yield* buildWave(stage.def.wave, DETAIL[quality] ?? 1); root.add(w.root); owned.push(w); yield; }
  const geese = stage.def.geese ? createGeese(stage.def.geese, stage, quality) : null; if (geese) { root.add(geese.root); owned.push(geese); yield; }
  const grit = cracked ? createGrit(ctx, cracked.parts[0]?.def.mat ?? 'limestone') : null;

  for (const b of buckets.values()) {
    const g = b.geo.build(); if (!g) continue;
    const m = new Mesh(g, mats.get(b.mat)); m.castShadow = m.receiveShadow = true; m.name = b.mat; groups[b.body].add(m); owned.push(g); b.geo = null; yield;
  }

  let clock = 0; const ball = [0, 0, 0];
  function reset() { gates.reset(); feathers.reset(); devices.reset(); wind.reset(); geese?.reset(); }
  /** t: stage clock in seconds. dt may be 0 while paused. */
  function update(sim, t, dt, cam) {
    if (t < clock - 0.02) reset(); // the stage was restarted
    clock = t;
    for (let i = 1; i < groups.length; i++) { const M = sim.M[i], g = groups[i]; g.matrix.set(M[0], M[1], M[2], M[3], M[4], M[5], M[6], M[7], M[8], M[9], M[10], M[11], 0, 0, 0, 1); g.matrixWorldNeedsUpdate = true; }
    devices.update(sim, t, dt); gates.update(sim, t, dt); feathers.update(sim, t, dt, cam); wind.update(t, dt); grit?.update(dt);
    if (geese) { for (let i = 0; i < 3; i++) ball[i] = sim.s[S.x + i]; geese.update(ball, dt); }
  }
  function onEvent(e) {
    if (e.type === 'goal') { gates.ring(e); geese?.ring([e.x, e.y, e.z]); }
    else if (e.type === 'bumper') devices.onEvent(e);
    else if (e.type === 'crumble') grit?.burst(e.x, e.y - 0.5, e.z, 60, 2.2);
  }
  update(probe, 0, 0);
  return { root, update, onEvent, reset, geese, dispose() { for (const o of owned) o.dispose(); mats.dispose(); root.removeFromParent(); root.clear(); } };
}
