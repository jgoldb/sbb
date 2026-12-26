import test from 'node:test';
import assert from 'node:assert/strict';
import { SHAPES } from '../src/sim/shapes.js';
import { compileStage, Sim, S, GOAL, FELL, DT, TUNE } from '../src/sim/stage.js';

const sub = (a, b) => a.map((v, i) => v - b[i]);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const samples = {
  box: { size: [4, 1, 6] },
  track: { points: [[0, 0, 0], [0, 1, -8], [6, 2, -14], { p: [12, 2, -14], bank: 15 }], width: 3, walls: 0.6 },
  pipe: { points: [[0, 0, 0], [0, 0, -8], [6, -2, -14]], radius: 2, arc: 200 },
  lathe: { profile: [[0, -2], [2, -1.6], [4, 0], [5, 0]] },
  disc: { r: 5, inner: 2 },
  field: { size: [10, 10], fn: (x, z) => Math.sin(x) * Math.cos(z) * 0.4 },
  poly: { outline: [[-4, -4], [4, -4], [4, 4], [-4, 4]], holes: [[[-1, -1], [1, -1], [1, 1], [-1, 1]]] },
  post: { r: 0.5, h: 2 }, dome: { r: 1 },
};
for (const [name, p] of Object.entries(samples)) {
  test(`${name}: triangles face outwards and the surface is closed`, () => {
    const m = SHAPES[name](p), P = (i) => m.pos.slice(i * 3, i * 3 + 3), N = (i) => m.nor.slice(i * 3, i * 3 + 3);
    let vol = 0;
    for (let i = 0; i < m.idx.length; i += 3) {
      const [a, b, c] = m.idx.slice(i, i + 3), n = cross(sub(P(b), P(a)), sub(P(c), P(a)));
      const s = [0, 1, 2].map((k) => N(a)[k] + N(b)[k] + N(c)[k]);
      const d = n[0] * s[0] + n[1] * s[1] + n[2] * s[2];
      assert.ok(d >= -1e-9, `triangle ${i / 3} (tag ${m.tag[i / 3]}) is inside out`);
      const q = cross(P(b), P(c)), A = P(a);
      vol += (A[0] * q[0] + A[1] * q[1] + A[2] * q[2]) / 6;
    }
    assert.ok(vol > 0, `volume ${vol}`);
    assert.ok(m.pos.every(Number.isFinite) && m.nor.every(Number.isFinite));
  });
}

const run = (sim, sec, x = 0, z = 0) => { for (let i = 0; i < sec / DT; i++) sim.step(x, z); };

test('ball rests, and crosses seams between slabs without a bump', () => {
  const st = compileStage({ id: 't', time: 99, start: { pos: [0, 0.6, 0] }, parts: Array.from({ length: 12 }, (_, i) => ({ shape: 'box', size: [6, 1, 4], pos: [0, 0, -4 * i] })) });
  const sim = new Sim(st);
  run(sim, 1);
  assert.ok(Math.abs(sim.s[S.y] - 0.5) < 1e-3);
  let top = 0;
  for (let i = 0; i < 2 / DT; i++) { sim.step(0, -1); top = Math.max(top, Math.abs(sim.s[S.y] - 0.5)); }
  assert.ok(sim.s[S.z] < -12, `z ${sim.s[S.z]}`);
  assert.ok(top < 2e-3, `bump of ${top}`);
});

test('ball rides a moving platform and a turntable without tilt', () => {
  const st = compileStage({ id: 't', time: 99, start: { pos: [0, 0.55, 0] }, parts: [{ shape: 'box', size: [5, 1, 5], pos: [0, 0, 0], move: { type: 'slide', by: [0, 0, -12], period: 8 } }] });
  const sim = new Sim(st);
  let worst = 0;
  for (let i = 0; i < 8 / DT; i++) { sim.step(0, 0); worst = Math.max(worst, Math.abs(sim.s[S.z] - sim.M[1][11])); }
  assert.ok(worst < 2, `slipped ${worst}`);
  const sp = new Sim(compileStage({ id: 't', time: 99, start: { pos: [2, 0.55, 0] }, parts: [{ shape: 'disc', r: 6, move: { type: 'spin', axis: 'y', period: 8 } }] }));
  run(sp, 6);
  assert.ok(Math.hypot(sp.s[S.x], sp.s[S.z]) < 5.5 && sp.s[S.y] > 0.4);
});

test('goal, fall, button and crumbling floor', () => {
  const base = { id: 't', time: 99, start: { pos: [0, 0.6, 0] }, parts: [{ shape: 'box', size: [5, 1, 30], pos: [0, 0, -10] }], goals: [{ pos: [0, 0, -8] }] };
  const a = new Sim(compileStage(base), { events: true });
  run(a, 3, 0, -1);
  assert.equal(a.s[S.status], GOAL);
  assert.ok(a.events.some((e) => e.type === 'goal'));
  const b = new Sim(compileStage(base));
  run(b, 3, 1, 0);
  assert.equal(b.s[S.status], FELL);
  const c = new Sim(compileStage({ id: 't', time: 99, start: { pos: [0, 0.6, 0] }, parts: [{ shape: 'box', size: [5, 1, 5], crumble: { delay: 0.5 } }] }));
  run(c, 2);
  assert.ok(c.s[S.y] < -2);
  const d = new Sim(compileStage({ id: 't', time: 99, start: { pos: [0, 0.6, 0] }, parts: [{ shape: 'box', size: [5, 1, 5], button: 'x' }, { id: 'lift', shape: 'box', size: [1, 1, 1], pos: [9, 0, 0], move: { type: 'slide', by: [0, 5, 0], period: 1, once: true, when: 'x' } }] }));
  run(d, 2);
  assert.ok(Math.abs(d.M[d.stage.byId.get('lift').index][7] - 5) < 1e-6);
});

test('same input gives the same run, also after restoring a saved state', () => {
  const st = compileStage({ id: 't', time: 99, start: { pos: [0, 0.6, 0] }, parts: [{ shape: 'track', points: [[0, 0, 0], [0, 0, -10], [8, 1, -18]], width: 5, walls: 0.5 }] });
  const a = new Sim(st), b = new Sim(st);
  run(a, 1, 0.1, -1); const mid = a.save(); run(a, 1, 0.5, -0.5);
  b.load(mid); run(b, 1, 0.5, -0.5);
  assert.deepEqual([...a.s], [...b.s]);
});

test('top speed on the flat is set by tilt and rolling loss', () => {
  const sim = new Sim(compileStage({ id: 't', time: 99, start: { pos: [0, 0.5, 0] }, parts: [{ shape: 'box', size: [9, 1, 4000] }] }));
  run(sim, 14, 0, -1);
  const v = (TUNE.gravity * Math.sin(TUNE.maxTilt)) / TUNE.roll;
  assert.ok(Math.abs(-sim.s[S.vz] - v) < 0.3, `${-sim.s[S.vz]} vs ${v}`);
});
