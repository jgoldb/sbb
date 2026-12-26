import test from 'node:test';
import assert from 'node:assert/strict';
import { PerspectiveCamera, Vector3, Matrix4 } from 'three';
import { ChaseCamera, VIEWS, VIEW_IDS } from '../src/game/camera.js';
import { DEFAULTS } from '../src/game/save.js';
import { compileStage, Sim, S, clearance } from '../src/sim/stage.js';
import { groundPoints, wallPoints } from '../src/game/minimap.js';
import { Survey } from '../src/game/survey.js';
import { STAGES } from '../src/stages/index.js';

const all = Object.values(STAGES).flat();
const setUp = (def) => { const stage = compileStage(def), sim = new Sim(stage); sim.reset(); return { stage, sim, ball: new Vector3(sim.s[S.x], sim.s[S.y], sim.s[S.z]), yaw: stage.start.yaw * Math.PI / 180 }; };
const still = new Vector3(), flat = new Matrix4();

test('the saved view is one the camera knows', () => assert.ok(VIEW_IDS.includes(DEFAULTS.settings.view)));

for (const id of VIEW_IDS) {
  test(`${id}: gliding over from another view ends where a snap starts, in the open`, () => {
    const open = { stage: { bodies: [] }, solid: [], ground: { on: false } }, ball = new Vector3(3, 2, 1);
    const a = new ChaseCamera(new PerspectiveCamera()), b = new ChaseCamera(new PerspectiveCamera());
    a.setView(id); a.snap(ball, 0.7);
    b.setView(id === 'high' ? 'chase' : 'high'); b.snap(ball, 0.7); b.setView(id);
    for (let i = 0; i < 300; i++) b.follow(1 / 60, ball, still, true, open, flat, true);
    assert.ok(a.pos.distanceTo(b.pos) < 0.02);
    assert.ok(Math.abs(Math.hypot(a.pos.x - ball.x, a.pos.z - ball.z) - VIEWS[id].dist) < 1e-9);
  });
  test(`${id}: never starts a stage inside a wall`, () => {
    for (const def of all) {
      const { sim, ball, yaw } = setUp(def), c = new ChaseCamera(new PerspectiveCamera());
      c.setView(id); c.snap(ball, yaw);
      for (let i = 0; i < 60; i++) c.follow(1 / 60, ball, still, true, sim, flat, true);
      assert.ok(clearance(sim, c.pos.x, c.pos.y, c.pos.z, 0.15) >= 0.15, def.id);
    }
  });
}

test('the overview keeps the whole course in the picture from every side, and comes home exactly', () => {
  const p = new Vector3();
  for (const def of all) for (const aspect of [16 / 9, 9 / 19]) {
    const { stage, sim, ball } = setUp(def), camera = new PerspectiveCamera(58, aspect, 0.12, 9000), pos = ball.clone().add(new Vector3(0, 2.25, 4.7));
    const points = groundPoints(stage, sim), s = new Survey(camera, points, { pos, look: ball, fov: 58 }, wallPoints(stage, sim));
    for (let i = 0; i < 90; i++) s.update(1 / 60);
    for (let i = 0; i < 40; i++) {
      s.update(0.1, { x: 1, y: i < 20 ? 1 : -1 });
      for (let j = 0; j < points.length; j += 3) { p.fromArray(points, j).project(camera); assert.ok(Math.abs(p.x) < 0.9 && Math.abs(p.y) < 0.76 && p.z < 1, `${def.id}: ${p.toArray()}`); }
    }
    s.closing = true; let n = 0; while (!s.update(1 / 60)) assert.ok(++n < 120);
    assert.ok(camera.position.distanceTo(pos) < 1e-6 && camera.fov === 58, def.id);
  }
});
