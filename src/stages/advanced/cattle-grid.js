// A drovers' road with its cattle grids still in it. Along the bars is quick; across them the ball drops into every slot;
// aslant they carry it off to one side. Iron is always laid along the road and timber always against it.
import { TAU, random, polar, add, lerp, yawTo, toward, rim, SUNK, crag, limb, rope, smooth, trail, centred } from './kit.js';

const DEG = Math.PI / 180, BAR = 0.3;

/**
 * Bars over the rectangle w x l (along -Z, centred on x = off), at `deg` to the road: 0 along it, 90 across.
 * slot: the gap between them. Up to 0.38 the ball can be leant out of a slot from a standstill; over that it needs way on.
 */
function bars(w, l, deg, slot, mat, off = 0, z0 = 0) {
  const a = deg * DEG, u = [Math.sin(a), -Math.cos(a)], v = [Math.cos(a), Math.sin(a)], pitch = BAR + slot, out = [];
  const reach = (Math.abs(v[0]) * w + Math.abs(v[1]) * l) / 2, n = Math.floor((reach * 2 - BAR) / pitch) + 1, o = ((n - 1) * pitch) / 2;
  for (let i = 0; i < n; i++) {
    const s = i * pitch - o, c = [v[0] * s, v[1] * s];
    // Clip the bar's middle line to the rectangle.
    let t0 = -99, t1 = 99;
    [[0, w / 2], [1, l / 2]].forEach(([k, h]) => { if (Math.abs(u[k]) < 1e-6) return; const p = (-h - c[k]) / u[k], q = (h - c[k]) / u[k]; t0 = Math.max(t0, Math.min(p, q)); t1 = Math.min(t1, Math.max(p, q)); });
    if (t1 - t0 < 0.5) continue;
    const m = (t0 + t1) / 2;
    out.push({ shape: 'box', size: [BAR, 0.32, t1 - t0], pos: [c[0] + u[0] * m + off, 0, c[1] + u[1] * m + z0], rot: [0, -deg, 0], mat });
  }
  return out;
}

/** Everything that lies between two islands, in a frame of its own: middle of the bars, -Z from a to b. */
function between(a, ra, b, rb, w, make) {
  const p = toward(a, b, rim(ra, w)), q = toward(b, a, rim(rb, w)), l = Math.hypot(...q.map((v, i) => v - p[i])), fall = Math.asin((b[1] - a[1]) / l) / DEG;
  const under = [-1, 0, 1].map((s) => ({ shape: 'box', size: [w + 0.5, 0.42, 0.34], pos: [0, -0.34, s * (l / 2 - 1.4)], mat: 'terracotta', kind: 'decor' }));
  const girders = [-1, 1].map((s) => ({ shape: 'box', size: [0.24, 0.5, l - 0.3], pos: [s * (w / 2 - 0.42), -0.5, 0], mat: 'iron', kind: 'decor' }));
  return { group: [make(l), under, girders], pos: add(lerp(p, q, 0.5), [0, -SUNK, 0]), rot: [fall, yawTo(a, b), 0] };
}

/** What is left of the drovers' fence round an island: posts leaning out, and wire that hangs below the floor between them. Drawn only. */
function fence(c, r, from, to, seed) {
  const R = random(seed), n = Math.max(2, Math.round((to - from) / 24)), g = { ghost: true, kind: 'decor' }, tops = [], out = [];
  for (let i = 0; i <= n; i++) {
    const d = from + ((to - from) * i) / n + (R() - 0.5) * 6, foot = polar(c, r + 0.12, d, c[1] - 0.5), lean = 0.16 + R() * 0.3, h = 1.5 + R() * 0.25, top = polar(c, r + 0.12 + lean, d, foot[1] + h);
    out.push(limb([foot, top], 0.1, 0.085, 'timber', g)); tops.push([foot, top]);
  }
  for (const k of [0.5, 0.86]) for (let i = 0; i < n; i++) {
    if (R() < 0.3) continue; // this wire has parted
    const [a, b] = [i, i + 1].map((q) => lerp(tops[q][0], tops[q][1], k)), sag = 0.12 + R() * 0.4;
    out.push(rope([a, add(lerp(a, b, 0.5), [0, -sag, 0]), b], 0.035));
  }
  return out;
}

/** The pump that kept the drovers' trough full. It stopped with the wind. */
function windpump(p, yaw, h) {
  const g = { ghost: true, kind: 'decor' }, leg = (x, z, k) => [x * (1.5 - 1.2 * k), h * k, z * (1.5 - 1.2 * k)], C = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  const wheel = Array.from({ length: 14 }, (_, i) => ({ rot: [0, 0, (i * 360) / 14], group: [{ shape: 'poly', outline: [[-0.13, -0.75], [0.13, -0.75], [0.36, -2.1], [-0.36, -2.1]], thick: 0.03, rot: [90, 22, 0], mat: 'copper', ...g }] }));
  const hoop = (r) => ({ shape: 'track', closed: true, width: 0.07, thick: 0.05, mat: 'iron', points: Array.from({ length: 20 }, (_, i) => [r * Math.cos(i * TAU / 20), r * Math.sin(i * TAU / 20), 0.05]), ...g });
  return { pos: p, rot: [0, yaw, 0], group: [
    C.map(([x, z]) => limb([leg(x, z, 0), leg(x, z, 1)], 0.11, 0.07, 'timber', g)),
    [0, 0.25, 0.5, 0.75].flatMap((k) => C.map(([x, z], i) => { const [X, Z] = C[(i + 1) % 4]; return [limb([leg(x, z, k + 0.02), leg(X, Z, k + 0.02)], 0.06, 0.06, 'timber', g), limb([leg(x, z, k + 0.02), leg(X, Z, k + 0.25)], 0.035, 0.035, 'iron', g)]; })),
    { pos: [0, h + 0.2, 0.75], rot: [0, 0, 8], group: [wheel, hoop(0.75), hoop(1.95)] },
    { shape: 'post', r: 0.14, h: 1.3, pos: [0, h + 0.2, -0.5], rot: [90, 0, 0], mat: 'iron', ...g }, limb([[0, h + 0.2, -0.4], [0, h + 0.2, -2.6]], 0.05, 0.05, 'iron', g),
    { shape: 'poly', outline: [[-0.35, 0], [0.35, 0], [0.7, -1.5], [-0.7, -1.5]], thick: 0.04, pos: [0, h + 0.2, -2.2], rot: [0, 0, 90], mat: 'copper', ...g },
  ] };
}

function cattleGrid() {
  const P = [[0, 0, 0], [0, -0.8, -20], [-18, -1.6, -29], [-16, -2.4, -51], [4, -3.2, -60], [9, -3.6, -83]], r = [3.7, 3.4, 3.4, 3.3, 3.3, 3.8];
  const parts = P.flatMap((p, i) => [{ shape: 'disc', r: r[i], h: 1.1, seg: 40, pos: p, mat: i % 2 ? 'terracotta' : 'sandstone' }, crag(add(p, [0, -1, 0]), r[i] * 0.84, 9 + (i % 3) * 2, 200 + i)]);
  parts.push(between(P[0], r[0], P[1], r[1], 2.95, (l) => bars(2.95, l, 0, 0.36, 'iron')));
  parts.push(between(P[1], r[1], P[2], r[2], 2.7, (l) => bars(2.7, l, 90, 0.34, 'timber')));
  parts.push(between(P[2], r[2], P[3], r[3], 2.7, (l) => [bars(2.7, l / 2, 38, 0.34, 'timber', 0, l / 4), bars(2.7, l / 2, -38, 0.34, 'timber', 0, -l / 4)]));
  parts.push(between(P[3], r[3], P[4], r[4], 3.6, (l) => [bars(1.8, l, 90, 0.34, 'timber', -0.9), bars(1.6, l, 0, 0.36, 'iron', 1.0)]));
  // Last: two rails and nothing else, round a bend.
  const a = toward(P[4], P[5], rim(r[4], 1)), b = toward(P[5], P[4], rim(r[5], 1)), mid = add(lerp(a, b, 0.5), [2.6, 0, 0.5]), line = smooth([a, mid, b], 9).map((p) => add(p, [0, -SUNK, 0]));
  const rail = (s) => ({ shape: 'track', width: 0.24, thick: 0.34, mat: 'iron', points: line.map((p, i) => { const y = yawTo(line[Math.max(0, i - 1)], line[Math.min(8, i + 1)]) * DEG; return [p[0] + Math.cos(y) * s, p[1], p[2] - Math.sin(y) * s]; }) });
  parts.push(rail(-0.37), rail(0.37));
  // The first grid's rails run on past the turn and stop in the air. Something is lying at the end of them.
  const stub = add(P[1], [0, 0, -(rim(r[1], 1) + 3.9)]);
  for (const x of [-0.37, 0.37]) parts.push({ shape: 'box', size: [0.24, 0.34, x < 0 ? 8.4 : 7.6], pos: add(stub, [x, -SUNK, x < 0 ? -0.4 : 0]), mat: 'iron' });
  parts.push([-2.6, 0, 2.4].map((z) => ({ shape: 'box', size: [1.5, 0.2, 0.26], pos: add(stub, [0, -0.36, z]), mat: 'timber', kind: 'decor' })));
  parts.push(fence(P[0], r[0], 170, 370, 1), fence(P[1], r[1], -60, 55, 2), fence(P[2], r[2], 122, 300, 3), fence(P[3], r[3], 62, 232, 4), fence(P[4], r[4], -120, 32, 5), fence(P[4], r[4], 112, 168, 7), fence(P[5], r[5], -60, 50, 6));
  const W = [-26, -4.6, -44];
  parts.push(windpump(W, 150, 8.5), { shape: 'disc', r: 2.9, h: 0.9, seg: 32, pos: W, mat: 'sandstone', ghost: true, kind: 'decor' }, crag(add(W, [0, -0.8, 0]), 2.4, 10, 220).map((p) => ({ ...p, ghost: true })));
  const mids = (i) => [toward(P[i], P[i + 1], r[i] + 1), toward(P[i + 1], P[i], r[i + 1] + 1)];
  const route = P.slice(1, 5).concat(line.slice(1, 8)).map((p) => add(p, [0, 0.5, 0])), end = toward(P[5], P[4], -2), yaw = yawTo(line[7], P[5]);
  return {
    parts, start: { pos: add(P[0], [0, 0.5, 1.6]), yaw: 0 }, time: 35, killY: -16,
    feathers: [[0, 1, 2, 3].map((i) => trail(mids(i), 4)), trail(line.slice(1, 8), 4), { bunch: add(stub, [0, 0.72, -2.6]) }],
    goals: [{ pos: toward(P[5], P[4], -1).map((v, i) => (i === 1 ? P[5][1] : v)), yaw }],
    route: [...route, add(P[5], [0, 0.5, 0]), [end[0], P[5][1] + 0.5, end[2]]],
  };
}

export default centred({ id: 'cattle-grid', ...cattleGrid() });
