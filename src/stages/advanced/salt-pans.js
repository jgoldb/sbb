// Salt terraces. The crust on a pan holds for a second after it is touched; the clay rims between the pans hold for good.
// So: straight over the white and never slower, or round by the rims on a road as wide as the ball. Some pans have gone already.
import { random, add, crag, torn, limb, trail, centred } from './kit.js';

const DEG = Math.PI / 180, HOLD = 0.8, g = { ghost: true, kind: 'decor' };

/**
 * A terrace of pans. at: middle of its near edge, heading `yaw`; plan: rows from near to far, each a string, 'o' a pan with its crust, '.' one that has
 * fallen in. The rims are one slab with holes in it, so nothing on them can catch the ball.
 */
function terrace(at, yaw, plan, [cw, cd], seed, RIM, round) {
  const R = random(seed), nc = plan[0].length, nr = plan.length, w = nc * cw, parts = [], y = yaw * DEG, out = (x, z, up = 0) => [at[0] + x * Math.cos(y) + z * Math.sin(y), at[1] + up, at[2] - x * Math.sin(y) + z * Math.cos(y)];
  // The corners of the grid wander, except along the near and far edges, where the next floor joins on.
  const node = Array.from({ length: nr + 1 }, (_, r) => Array.from({ length: nc + 1 }, (_, c) => [-w / 2 + c * cw + (r % nr && c % nc ? (R() - 0.5) * 1.1 : 0), -r * cd + (r % nr ? (R() - 0.5) * 0.9 : 0)]));
  const h = RIM / 2, edge = (c, n) => (c === 0 ? h : c === n ? -h : 0), holes = [], mid = [], crust = [];
  for (let r = 0; r < nr; r++) for (let c = 0; c < nc; c++) {
    const q = [[r, c, 1, -1], [r, c + 1, -1, -1], [r + 1, c + 1, -1, 1], [r + 1, c, 1, 1]].map(([i, j, sx, sz]) => [node[i][j][0] + sx * h + edge(j, nc), node[i][j][1] + sz * h - (i === 0 ? h : i === nr ? -h : 0)]);
    // Rounded corners, as anything worked by hand from wet clay would have.
    const o = q.flatMap((p, i) => { const a = q[(i + 3) % 4], b = q[(i + 1) % 4], k = (s, d) => { const l = Math.hypot(s[0] - p[0], s[1] - p[1]); return [p[0] + ((s[0] - p[0]) * d) / l, p[1] + ((s[1] - p[1]) * d) / l]; }, u = k(a, round), v = k(b, round); return [u, [(u[0] + v[0] + 2 * p[0]) / 4 * 0.6 + (u[0] + v[0]) * 0.2, (u[1] + v[1] + 2 * p[1]) / 4 * 0.6 + (u[1] + v[1]) * 0.2], v]; });
    holes.push(o); (mid[r] ??= [])[c] = out(q.reduce((s, p) => s + p[0] / 4, 0), q.reduce((s, p) => s + p[1] / 4, 0));
    if (plan[r][c] === 'o') crust.push({ shape: 'poly', outline: o, thick: 0.16, pos: add(at, [0, -0.005, 0]), rot: [0, yaw, 0], mat: 'marble', crumble: { delay: HOLD } });
    // What is left of a crust that has gone: teeth round the edge, below the rim.
    else for (let i = 0; i < 7; i++) { const k = R() * 4, j = Math.floor(k), a = q[j], b = q[(j + 1) % 4], f = k - j, p = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]; parts.push({ shape: 'box', size: [0.5 + R() * 0.7, 0.13, 0.4 + R() * 0.5], pos: out(p[0], p[1], -0.12), rot: [(R() - 0.5) * 26, R() * 180, (R() - 0.5) * 26], mat: 'marble', ...g }); }
  }
  const o = [-w / 2 - h, w / 2 + h], rag = (a, b, n, f) => Array.from({ length: n }, (_, i) => f(a + ((b - a) * (i + 1)) / (n + 1), R() * 0.16));
  const outline = [[o[0], 0], [o[1], 0], ...rag(0, -nr * cd, nr * 3, (z, d) => [o[1] + d, z]), [o[1], -nr * cd], [o[0], -nr * cd], ...rag(-nr * cd, 0, nr * 3, (z, d) => [o[0] - d, z])];
  parts.push({ shape: 'poly', outline, holes, thick: 0.62, pos: at, rot: [0, yaw, 0], mat: 'terracotta' });
  // Clay piers under the crossings of the rims; under the pans there is nothing at all.
  node.forEach((l) => l.forEach((p) => { const h = 2 + R() * 4; parts.push({ shape: 'post', r: 0.3, r2: 0.8, h, seg: 8, pos: out(p[0], p[1], -0.5 - h), rot: [0, R() * 90, 0], mat: 'sandstone', ...g }); }));
  return { parts: [parts, crust], mid, out, node: (r, c) => out(...node[r][c]), L: nr * cd, w };
}

/** Raked salt, heaped to dry. */
const heap = (p, r) => [{ shape: 'post', r, r2: r * 0.34, h: r * 0.46, seg: 26, pos: add(p, [0, -0.02, 0]), mat: 'marble', kind: 'decor' }, { shape: 'post', r: r * 0.34, r2: 0.03, h: r * 0.17, seg: 26, pos: add(p, [0, r * 0.43, 0]), mat: 'marble', kind: 'decor' }];

function saltPans() {
  const parts = [], pad = (p, w, l, seed, yaw = 0) => { parts.push({ ...torn(w, l, seed, { thick: 1, mat: 'sandstone' }), pos: p, rot: [0, yaw, 0] }, crag(add(p, [0, -0.9, 0]), Math.min(w, l) * 0.42, 9, seed)); return p; };
  const S = 0.9; // step down from one floor to the next
  pad([0, S * 0.6, 3.9], 7, 8, 401);
  const A = terrace([0, 0, 0], 0, ['oo.', '.oo', '..o'], [6.2, 5.8], 41, 0.8, 0.7);
  const pa = pad([6.2, -S, -A.L - 3.9], 7.4, 7.6, 402);
  const B = terrace([6.2 - 3.75, -S * 2, pa[2] - 1.6], 90, ['oo', 'o.', '..', 'oo', '.o'], [5.1, 5], 42, 0.67, 0.55);
  const pb = pad([B.at?.[0] ?? 6.2 - 3.75 - B.L - 3.6, -S * 3, pa[2] - 4], 7.4, 7.6, 403);
  const C = terrace([pb[0], -S * 4, pb[2] - 3.85], 0, ['oo', '.o', '..', 'o.', '.o'], [4.7, 4.9], 43, 0.67, 0.3);
  const pc = pad([pb[0] + 2.2, -S * 5, pb[2] - 3.85 - C.L - 3.9], 8, 7.6, 404);
  parts.push(A.parts, B.parts, C.parts);
  parts.push(heap(add(pa, [2.5, 0, 2.2]), 1.1), heap(add(pa, [2.6, 0, -0.2]), 0.8), heap(add(pb, [-2.4, 0, 2.3]), 1.2), heap(add(pb, [-2.7, 0, -0.1]), 0.8), heap(add(pc, [2.8, 0, -2.2]), 1), heap(add(pc, [-2.9, 0, -1.8]), 1.1), heap([-2.6, S * 0.6, 6.4], 0.9));
  const path = [A.mid[0][1], A.mid[1][1], A.mid[2][2], pa, B.mid[0][0], B.mid[1][0], B.node(2, 1), B.node(3, 1), B.mid[3][1], B.mid[4][1], pb, C.mid[0][1], C.mid[1][1], C.node(2, 1), C.node(3, 1), C.mid[3][0], C.node(4, 1), C.mid[4][1], pc];
  return {
    parts, start: { pos: [0, S * 0.6 + 0.5, 5.6], yaw: 0 }, time: 38, killY: -15,
    feathers: [trail(path.slice(0, 3), 6), trail(path.slice(4, 10), 8), trail(path.slice(11, 18), 9), { bunch: add(A.mid[0][0], [-1.2, 0.7, -0.8]) }],
    goals: [{ pos: add(pc, [0, 0, -1.4]), yaw: 0 }],
    route: [...path.map((p) => add(p, [0, 0.5, 0])), add(pc, [0, 0.5, -2.6])],
  };
}

export default centred({ id: 'salt-pans', ...saltPans() });
