// A railway that crossed a valley on arches. Half of them are gone. What is left has heaved into ramps:
// get up speed for the gaps, and lose it again before the next piece, which is never quite where the last one points.
import { add, random, crag, walker, sawn, limb, trail, centredGale } from './kit.js';

function viaduct() {
  const parts = [], feathers = [], route = [], DROP = 10.5;
  const step = (p) => route.push(add(p, [0, 0.5, 0]));
  /**
   * One standing piece of the line, laid ahead of the walker, who ends at its far edge. kick: degrees of ramp at the far end, over `run` metres;
   * fall: how much lower the far end lies. piers: distances along it; between them whole arches, beyond them what is left of one.
   */
  const piece = (w, { len, width = 2.8, kick = 0, run = 5, fall = 0, piers, seed, walls = [], rails = true, mat = 'limestone' }) => {
    const R = random(seed), ease = (k) => k * k * (3 - 2 * k), up = Math.tan((kick * Math.PI) / 180);
    const y = (d) => -fall * ease(Math.min(1, d / Math.max(0.1, len - run))) + (d > len - run ? (up * (d - len + run) ** 2) / (2 * run) : 0);
    const n = Math.max(2, Math.ceil(len / (kick || fall ? 0.5 : 30))), D = Array.from({ length: n + 1 }, (_, i) => (len * i) / n), tw = width - 0.5, gauge = Math.min(0.78, width / 2 - 0.24);
    parts.push({ shape: 'track', points: D.map((d) => w.on(d, 0, y(d))), smooth: false, width, thick: 0.6, mat });
    // Spandrels and piers in one wall, and a ring of dressed stone round each arch.
    const RISE = 3.6 + fall, low = [], ring = [], at = (i) => piers[i], half = 0.8, arc = (c, r, a0, a1) => Array.from({ length: 11 }, (_, j) => { const a = a0 + ((a1 - a0) * j) / 10; return [c + Math.cos(a) * r, -0.95 - RISE + Math.sin(a) * 3.6]; });
    const jag = (x, s) => [[x + s * (0.25 + R() * 0.3), y(x) - 0.75], [x + s * R() * 0.25, y(x) - 1.1 - R() * 0.25]];
    const first = at(0) - half, rl = Math.max(first + 0.6, 3.4), last = at(piers.length - 1) + half, rr = Math.max(len - last + 0.6, 3.4);
    const L = arc(first - rl, rl, 0, Math.PI / 2).filter((p) => p[0] > 0.35), Q = arc(last + rr, rr, Math.PI, Math.PI / 2).filter((p) => p[0] < len - 0.35);
    low.push(...jag(0, 1), ...[...L].reverse()); ring.push(L);
    piers.forEach((p, i) => {
      low.push([p - half, -0.95 - RISE - DROP * 0.6], [p - half - 0.16, -0.95 - DROP], [p + half + 0.16, -0.95 - DROP], [p + half, -0.95 - RISE - DROP * 0.6]);
      if (i < piers.length - 1) { const a = p + half, b = piers[i + 1] - half, q = arc((a + b) / 2, (b - a) / 2, Math.PI, 0); low.push(...q); ring.push(q); }
      parts.push(crag(w.on(p, 0, -0.9 - DROP), 1.15, 4 + R() * 2, seed + i).map((q) => ({ ...q, ghost: true })));
      parts.push({ shape: 'box', size: [tw + 0.7, 0.35, half * 2 + 0.6], pos: w.on(p, 0, -0.8 - RISE), rot: [0, w.yaw, 0], mat: 'limestone', kind: 'decor', ghost: true });
    });
    low.push(...Q, ...jag(len, -1).reverse()); ring.push(Q);
    const top = D.filter((d) => d > 0.5 && d < len - 0.5).map((d) => [d, y(d) - 0.55]).reverse();
    parts.push({ pos: w.at, rot: [0, w.yaw + 90, 0], group: [
      { shape: 'poly', outline: [...low, [len - 0.4, y(len) - 0.55], ...top, [0.4, -0.55]].map(([a, b]) => [a, -b]), thick: tw, pos: [0, 0, tw / 2], rot: [90, 0, 0], mat: 'sandstone', kind: 'decor', ghost: true },
      ...ring.filter((q) => q.length > 2).map((q) => sawn(q, 0.4, tw + 0.24, 'terracotta', { ghost: true })),
    ] });
    // Sleepers and rails let into the deck, so that nothing on it can trip a ball.
    if (rails) {
      for (let d = 0.5; d < len - 0.25; d += 0.92 + R() * 0.12) { if (R() < 0.12) continue; const s = (y(d + 0.1) - y(d - 0.1)) / 0.2; parts.push({ shape: 'box', size: [Math.min(width - 0.2, 1.95 + R() * 0.15), 0.1, 0.24], pos: w.on(d, (R() - 0.5) * 0.08, y(d) + 0.003), rot: [(Math.atan(s) * 180) / Math.PI, w.yaw + (R() - 0.5) * 3, 0], mat: 'timber', kind: 'decor', ghost: true }); }
      for (const s of [-1, 1]) {
        for (let i = 0, m = kick || fall ? 1 : n; i < D.length - 1; i += m) { const a = D[i], b = D[Math.min(D.length - 1, i + m)], h = y(b) - y(a); parts.push({ shape: 'box', size: [0.075, 0.08, Math.hypot(b - a, h) + 0.02], pos: w.on((a + b) / 2, s * gauge, (y(a) + y(b)) / 2 + 0.008), rot: [(Math.atan2(h, b - a) * 180) / Math.PI, w.yaw, 0], mat: 'iron', kind: 'decor', ghost: true }); }
        // Beyond the break the rails go on for a bit, bent down out of the way.
        const e = w.on(len - 0.05, s * gauge, y(len) - 0.05), g = 0.5 + R() * 0.8; parts.push(limb([e, add(w.on(len + g * 0.6, s * (0.8 + R() * 0.1), y(len) - 0.25), [0, 0, 0]), w.on(len + g, s * (0.86 + R() * 0.3), y(len) - 0.9 - R() * 0.5)], 0.05, 0.04, 'iron', { ghost: true }));
      }
    }
    // Stumps of parapet: [from, to, side].
    for (const [a, b, s] of walls) { const m = Math.max(1, Math.round((b - a) / 1.3)); for (let i = 0; i < m; i++) { const l = (b - a) / m, d = a + (i + 0.5) * l, t = (y(d + 0.1) - y(d - 0.1)) / 0.2; parts.push({ shape: 'box', size: [0.34, 1.1 - R() * 0.1, l + 0.01], pos: w.on(d, s * (width / 2 + 0.17), y(d) + 0.5 - R() * (i === 0 || i === m - 1 ? 0.3 : 0.08)), rot: [(Math.atan(t) * 180) / Math.PI, w.yaw, 0], mat: 'sandstone' }); } }
    step(w.on(1, 0, y(1))); if (len > 8) step(w.on(len / 2, 0, y(len / 2))); step(w.on(len - 0.3, 0, y(len - 0.3)));
    w.go(len, 0, y(len)); return up;
  };
  /** A missing arch: over it hang a few feathers in the line of a good jump. */
  const gap = (w, len, down, { up = 0, turn = 0, side = 0, n = 0 } = {}) => {
    if (n) for (let i = 1; i <= n; i++) { const k = i / (n + 1); feathers.push({ at: w.on(len * k, side * k, 0.75 + len * k * up * 0.8 - (down + len * up * 0.8) * k * k) }); }
    w.go(len, side, -down).turn(turn); return w;
  };

  const w = walker([0, 0, 4]);
  piece(w, { len: 18, width: 3.6, piers: [5, 14], seed: 171, walls: [[0.2, 7, -1], [0.2, 5.4, 1], [9, 13, 1]] });
  gap(w, 2.6, 0.6, { n: 1 });
  let up = piece(w, { len: 15, piers: [6.5], kick: 10, run: 5, seed: 172, walls: [[3, 6.4, -1]] });
  gap(w, 3.5, 1, { up, n: 2, turn: 8 });
  piece(w, { len: 13, piers: [6.5], seed: 173, walls: [[6, 10, 1]] });
  const g = w.copy(), main = route.length, B = g.on(-0.7, 0.8, 0.75); // a bunch out on the last yard, past where one should have braked
  // The next piece was pushed bodily aside. Brake, cross over, and start again.
  w.go(-3, -2.95, -0.5).turn(10);
  up = piece(w, { len: 17, width: 2.2, piers: [6, 13], fall: 1.6, kick: 8, run: 4.5, seed: 174 });
  gap(w, 4, 1.4, { up, n: 2, turn: 6 });
  piece(w, { len: 9, width: 3, piers: [4.5], seed: 175, walls: [[5.6, 8.8, -1]] });
  // The junction: the line to the bell goes off to the right.
  w.go(-1.9, 1.7, -0.35).turn(-78);
  up = piece(w, { len: 22, width: 1.9, piers: [5, 14], fall: 2.6, kick: 11, run: 5, seed: 176 });
  gap(w, 3.9, 1.5, { up, n: 2 });
  // Two piers with nothing left between them: keep the beat.
  piece(w, { len: 5.2, width: 1.9, piers: [2.7], seed: 179 }); gap(w, 3.55, 1.3, { n: 1, turn: 10 });
  piece(w, { len: 5.2, width: 1.9, piers: [2.7], seed: 180 }); gap(w, 3.65, 1.3, { n: 1, turn: 10 });
  piece(w, { len: 14, width: 3, piers: [5, 11.5], seed: 177, walls: [[8, 13.8, -1], [8, 13.8, 1]] });
  const goal = w.on(-3.4), yaw = w.yaw;
  // Buffer stop.
  parts.push({ shape: 'box', size: [3.2, 0.34, 0.34], pos: w.on(-0.5, 0, 0.95), rot: [0, w.yaw, 0], mat: 'timber' }, [-1, 1].map((s) => ({ shape: 'box', size: [0.26, 1.2, 0.3], pos: w.on(-0.45, s * 1.05, 1.05), rot: [-8, w.yaw, 0], mat: 'iron' })));
  step(w.on(-2.4));

  // Whoever does not brake on the third piece leaves it straight ahead, towards the one pier that still stands there.
  const side = route.splice(route.length), G = g.go(7, 1.5, -2.2).copy();
  piece(g, { len: 5, width: 3.4, piers: [2.5], seed: 178, mat: 'copper', rails: false });
  const branch = route.splice(route.length - 2);
  return {
    parts, start: { pos: [0, 0.5, 2.4], yaw: 0 }, time: 37, killY: -17, route,
    feathers: [{ line: [[0, 0.7, -1], [0, 0.7, -11]], n: 5 }, feathers, { bunch: B }],
    goals: [{ pos: goal, yaw }, { pos: G.on(3), yaw: G.yaw, type: 'gale', skip: 1 }], galeRoute: [...route.slice(0, main), ...branch.map((p) => p)],
  };
}

export default centredGale({ id: 'viaduct', ...viaduct() });
