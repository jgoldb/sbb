// Tables of rock, each balanced on a point. They rock from side to side, then from end to end, then both at once:
// go while the slope is with you. Every joint steps down a little, so nothing you leave ever stands higher than what comes next.
import { add, random, torn, crag, walker, trail, centredGale } from './kit.js';

/**
 * Wind-cut needle of rock: courses of unequal girth from `top` down, with a harder cap, thick at the shoulder and torn off underneath.
 * r0: girth at the top, r1: at the shoulder, h: down to the break. Drawn only, so that nothing on it can catch a ball that is falling past.
 */
function needle(top, r0, r1, h, seed, mat = 'sandstone', n = 6) {
  const R = random(seed), out = [], put = (y, dh, low, high, x, z) => out.push({ shape: 'post', r: low, r2: high, h: dh, seg: 13, pos: [x, y - dh, z], rot: [0, R() * 90, 0], mat, kind: 'decor', ghost: true });
  let y = top[1], a = r0, x = top[0], z = top[2];
  for (let i = 0; i < n; i++) {
    const dh = (h / n) * (0.7 + R() * 0.6), k = (i + 1) / n, b = (r0 + (r1 - r0) * Math.sin(k * 1.75)) * (i % 2 ? 0.84 + R() * 0.12 : 1.02 + R() * 0.16);
    put(y, dh, b, a, x, z); y -= dh - 0.03; a = b * (i % 2 ? 1.12 : 0.9); x += (R() - 0.5) * r1 * 0.1; z += (R() - 0.5) * r1 * 0.1;
  }
  for (const [dh, k] of [[h * 0.12, 0.72], [h * 0.16, 0.44], [h * 0.14, 0.16]]) { put(y, dh, a * k, a * (k + 0.2), x, z); y -= dh - 0.03; }
  return out;
}

function balancingRock() {
  const parts = [], feathers = [], route = [], D = 1.7; // from the point it rests on up to the floor
  const step = (p) => route.push(add(p, [0, 0.5, 0]));
  /** One balanced slab in front of the walker. roll, pitch: degrees to each side. Strata under it narrow down to the point. */
  const rock = (w, { id, width, len, roll = 0, pitch = 0, period, phase = 0, gap = 0.2, down = 0.4, mat = 'sandstone', seed, bite = 0.35, deep = 9, girth = 1.3 }) => {
    const c = w.go(gap + len / 2, 0, -down).at, move = [];
    if (roll) move.push({ type: 'swing', axis: w.fwd(), angle: roll, period, phase });
    if (pitch) move.push({ type: 'swing', axis: w.right(), angle: pitch, period, phase: phase + (roll ? 0.25 : 0) });
    const under = (k, q, y, thick, m) => ({ ...torn(width * k, len * q, seed + Math.round(y * 10), { thick, bite: width * 0.12 }), pos: [0, D - y, 0], mat: m, kind: 'decor' });
    parts.push({ id, pos: add(c, [0, -D, 0]), rot: [0, w.yaw, 0], move, group: [
      { ...torn(width, len, seed, { thick: 0.55, bite }), pos: [0, D, 0], mat }, under(0.84, 0.72, 0.53, 0.4, 'terracotta'), under(0.6, 0.42, 0.91, 0.36, mat),
      { shape: 'post', r: 0.16, r2: Math.min(width * 0.27, 1), h: D - 1.25, seg: 11, pos: [0, 0, 0], mat: 'terracotta', kind: 'decor' },
    ] }, needle(add(c, [0, -D + 0.04, 0]), 0.3, girth, deep, seed));
    step(w.on(-len / 2 + 0.6)); step(c); step(w.on(len / 2 - 0.6)); w.go(len / 2);
    return c;
  };
  /** A round table that wobbles like a dropped plate: the low side goes round. */
  const plate = (w, { id, r, tip, period, phase = 0, gap = 0.3, down = 0.5, seed, deep = 11 }) => {
    const c = w.go(gap + r, 0, -down).at;
    parts.push({ id, pos: add(c, [0, -D, 0]), rot: [0, w.yaw, 0], move: [{ type: 'swing', axis: w.fwd(), angle: tip, period, phase }, { type: 'swing', axis: w.right(), angle: tip, period, phase: phase + 0.25 }], group: [
      { shape: 'disc', r, h: 0.6, seg: 48, pos: [0, D, 0], mat: 'sandstone' }, { shape: 'disc', r: r * 0.74, h: 0.4, seg: 26, pos: [0, D - 0.58, 0], mat: 'terracotta', kind: 'decor' }, { shape: 'post', r: 0.18, r2: r * 0.42, h: D - 0.96, seg: 13, mat: 'sandstone', kind: 'decor' },
    ] }, needle(add(c, [0, -D + 0.04, 0]), 0.34, 1.9, deep, seed));
    step(w.on(-r + 0.8)); step(c); step(w.on(r - 0.8)); w.go(r);
    return c;
  };
  /** A pillar that stands still. */
  const rest = (w, { r, gap = 0.2, down = 0.4, seed, mat = 'terracotta', turn = 0 }) => { const c = w.go(gap + r, 0, -down).at; parts.push({ shape: 'disc', r, h: 1, seg: 40, pos: c, mat }, crag(add(c, [0, -0.9, 0]), r * 0.84, 10, seed)); step(c); w.turn(turn).go(r); return c; };

  const w = walker([0, 0, -3.6]);
  parts.push(torn(7.6, 8, 141, { pos: [0, 0, 0.4], thick: 1.2, mat: 'terracotta' }), crag([0, -1.1, 0.4], 3, 9, 141));
  rock(w, { id: 'a', width: 3, len: 15, roll: 19, period: 4.8, seed: 142, down: 0.4, bite: 0.25 });
  rest(w, { r: 2.4, down: 0.5, seed: 143, turn: 42 });
  rock(w, { id: 'b', width: 2.2, len: 11.5, pitch: 18, period: 5.6, phase: 0.5, gap: 0.6, down: 0.5, seed: 144, bite: 0.2 });
  rock(w, { id: 'c', width: 1.8, len: 12.5, roll: 12, pitch: 11, period: 5.6, phase: 0, gap: 0.75, down: 0.65, seed: 145, bite: 0.2 });
  const I = rest(w, { r: 3, gap: 0.45, down: 1.15, seed: 146, turn: -62 });
  // The braver way: two splinters that rock faster and further, and a gap between them that wants speed.
  const g = walker(I, w.yaw + 84), main = route.length; g.go(3);
  rock(g, { id: 'g1', width: 1.2, len: 10, roll: 22, period: 3.6, seed: 151, down: 0.35, bite: 0.12, deep: 7, girth: 1 });
  rock(g, { id: 'g2', width: 1.1, len: 10, roll: 22, period: 3.6, phase: 0.5, gap: 2.4, seed: 152, down: 0.5, bite: 0.12, deep: 7, girth: 1 });
  const G = g.go(2.6, 0, -0.5).at; parts.push({ shape: 'disc', r: 2.4, h: 0.9, seg: 36, pos: G, mat: 'copper' }, crag(add(G, [0, -0.8, 0]), 2.1, 8, 153)); step(g.on(1.6));
  const side = route.splice(main), gyaw = g.yaw;

  plate(w, { id: 'p', r: 5.2, tip: 15, period: 5, seed: 147, down: 0.6 });
  rest(w, { r: 2.2, gap: 0.5, down: 1.5, seed: 148, turn: -40 });
  rock(w, { id: 'd', width: 1.55, len: 13, roll: 20, period: 4.6, seed: 149, down: 0.4, bite: 0.15 });
  rest(w, { r: 1.9, gap: 0.2, down: 0.4, seed: 155, turn: 48 });
  rock(w, { id: 'e', width: 1.6, len: 12, pitch: 14, period: 4.8, phase: 0.2, gap: 0.55, seed: 154, down: 0.6, bite: 0.15 });
  rock(w, { id: 'f', width: 1.6, len: 12, roll: 18, period: 4.2, phase: 0.2, gap: 0.6, seed: 156, down: 1.55, bite: 0.12 });
  const E = w.go(4.2, 0, -0.55).at; parts.push({ ...torn(7.4, 8, 150, { thick: 1.2, mat: 'terracotta' }), pos: E, rot: [0, w.yaw, 0] }, crag(add(E, [0, -1.1, 0]), 3, 9, 150)); step(w.on(2.4));
  const on = (id, a, b, n) => feathers.push(...trail([[0, D, a], [0, D, b]], n).map((f) => ({ ...f, on: id })));
  on('a', 5, -5, 4); on('b', 4, -4, 3); on('c', 4, -4, 4); feathers.push({ ring: { c: [0, D + 0.7, 0], r: 3, n: 5 }, on: 'p' }, { bunch: [4.6, D + 0.75, 0.6], on: 'p' }); on('d', 5, -5, 3); on('e', 4, -4, 3); on('f', 4, -4, 3);
  return {
    parts, start: { pos: [0, 0.5, 2.6], yaw: 0 }, time: 36, killY: E[1] - 11, feathers, route,
    goals: [{ pos: w.on(1.2), yaw: w.yaw }, { pos: g.on(0.7), yaw: gyaw, type: 'gale', skip: 1 }], galeRoute: [...route.slice(0, main), ...side],
  };
}

export default centredGale({ id: 'balancing-rock', ...balancingRock() });
