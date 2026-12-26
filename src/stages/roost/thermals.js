// Four ledges in a ring, each a storey above the last, warm air going up between them and one great column in the middle.
// Ride a column, circle in it for the crown of feathers, step off on the next ledge; from the top one, fall slowly back to
// the first. Whoever drops inwards is caught and lifted again. Outwards there is nothing.
import { decor, SUNK, add, lerp, polar, flat, yawTo, link, rim, crag, rope, random, sector } from '../advanced/kit.js';

/** Warm air over a grate: a kick at the foot, then it only just carries. From y0 (ball height on the grate) to y0 + h. */
const column = (p, y0, h, w, d, yaw) => [
  { type: 'wind', pos: [p[0], y0 - 0.2, p[2]], size: [w, 2.6, d], yaw, force: [0, 46, 0] },
  { type: 'wind', pos: [p[0], y0 + (1.1 + h) / 2, p[2]], size: [w, h - 1.1, d], yaw, force: [0, 31.4, 0] }];

/** The columns round the outside: the half of the air that lies outwards leans in, so a wide swing comes back. r0..r1 from the middle, at angle a. */
const leaning = (a, y0, h, d) => {
  const at = (r0, r1, push) => { const p = polar([0, 0, 0], (r0 + r1) / 2, a), c = polar([0, 0, 0], 1, a); return column(p, y0, h, r1 - r0, d, a).map((z) => ({ ...z, force: [-c[0] * push, z.force[1], -c[2] * push] })); };
  return [at(5.5, 14.4, 0)[0], at(5.5, 9.2, 0)[1], at(9.2, 14.4, 9)[1]];
};

const make = () => {
  const R = 12.6, TR = 4.9, PR = 4.2, STEP = 5.6, T = [0, 1, 2, 3].map((i) => polar([0, i * STEP, 0], R, -90 + i * 90)), C = flat(T[0], T[1]), rnd = random(71);
  const P = [0, 1, 2].map((i) => { const m = lerp(T[i], T[i + 1], 0.5 + 0.5 / C); return [m[0], T[i][1], m[2]]; }), yaw = P.map((_, i) => yawTo(T[i], T[i + 1]));
  const q = (i, s) => { const p = lerp(T[i], T[i + 1], s / C); return [p[0], T[i][1], p[2]]; };
  const dish = (c, i) => [ // a drift of sand on a rock ledge, the rock showing all round it
    { shape: 'disc', r: TR, h: 0.5, seg: 48, pos: c, mat: 'sand', grip: 1.5 }, { shape: 'disc', r: TR + 0.35, h: 0.9, seg: 40, pos: add(c, [0, -0.3, 0]), rot: [0, i * 40, 0], mat: 'sandstone', ...decor }, crag(add(c, [0, -1.1, 0]), TR - 0.7, [7, 9, 12, 15][i], 71 + i)];
  const grate = (c, i) => { const a = q(i, rim(TR, 3)), b = q(i, C / 2 + 0.5 - rim(PR, 3)); return [
    { shape: 'disc', r: PR, h: 0.24, seg: 40, pos: c, mat: 'iron' }, link(add(a, [0, -SUNK, 0]), add(b, [0, -SUNK, 0]), 3, { mat: 'terracotta', thick: 0.45 }),
    { shape: 'disc', r: PR - 0.2, inner: PR - 0.8, h: 2.2, seg: 20, pos: add(c, [0, -0.25, 0]), mat: 'terracotta', ...decor }, crag(add(c, [0, -2.3, 0]), 2.8, 3 + i, 75 + i)]; };
  // Kerbs of rubble all round, open only where a road goes: what drops out of the air stays where it lands.
  const off = (a, b) => Math.abs(((a - b + 540) % 360 + 360) % 360 - 180);
  const curb = (c, r, gaps, mat, n = 18) => Array.from({ length: n }, (_, j) => (gaps.some(([a, h]) => off(j * 360 / n, a) < h) ? null : { shape: 'poly', pos: add(c, [0, 0.36 + 0.12 * rnd(), 0]), outline: sector(r - 0.02, r + 0.42, (j - 0.5) * 360 / n, (j + 0.5) * 360 / n - 0.7), thick: 0.9, mat }));
  const step = add(polar(T[0], TR + 3.6, 135), [0, -SUNK, 0]);
  // The middle: a grate far down, and air that goes all the way up.
  const pit = [0, -3.4, 0], TOP = 2 * STEP + 1.4, spit = polar(T[3], TR + 1.7, 180), g0 = T[3], g1 = T[0];
  const fall = Array.from({ length: 5 }, (_, i) => { const k = 0.32 + i * 0.065, p = lerp(g0, g1, k); return { at: [p[0], T[3][1] + 0.9 - 19.5 * Math.max(0, (k - 0.27) / 0.6) ** 2, p[2]] }; });
  const ring = (c, r, n, up, a = 0) => Array.from({ length: n }, (_, i) => ({ at: polar(c, r, a + (i * 360) / n, c[1] + up) }));
  return {
    id: 'thermals', bonus: true, time: 38, start: { pos: add(lerp(T[0], T[1], -2.6 / C), [0, -STEP * (-2.6 / C) + 0.5, 0]), yaw: yaw[0] }, killY: -12,
    parts: [
      T.map(dish), P.map(grate), T.map((c, i) => curb(c, TR, [[45 + i * 90, i < 3 ? 25 : 0], [90 + i * 90, 62], [180, i === 3 ? 11 : 0]], 'sandstone')), P.map((c, i) => curb(c, PR, [[225 + i * 90, 28], [135 + i * 90, 50]], 'terracotta')),
      // The first ledge has a doorstep on the side where you come down.
      { shape: 'disc', r: 4, h: 0.5, seg: 40, pos: step, mat: 'sand', grip: 1.5 }, { shape: 'disc', r: 4.3, h: 0.8, seg: 36, pos: add(step, [0, -0.3, 0]), mat: 'sandstone', ...decor }, crag(add(step, [0, -1, 0]), 3.4, 6, 86), curb(step, 4, [[-45, 36], [45, 50]], 'sandstone', 16),
      { shape: 'disc', r: 5.4, h: 0.24, seg: 48, pos: pit, mat: 'iron' }, { shape: 'disc', r: 5.2, inner: 4.4, h: 2.4, seg: 24, pos: add(pit, [0, -0.25, 0]), mat: 'terracotta', ...decor }, crag(add(pit, [0, -2.5, 0]), 4.2, 8, 81), curb(pit, 5.4, [], 'terracotta', 22),
      // A finger of rock off the last ledge, one ball wide and a bit.
      { shape: 'box', pos: add(spit, [0, -SUNK, 0]), size: [4, 0.8, 1.25], mat: 'sandstone' }, crag(add(spit, [-0.9, -0.75, 0]), 0.8, 3, 82),
      // Lines the last people up here strung across the middle, with what the gale left on them.
      [[1, 3], [2, 3], [0, 1]].flatMap(([u, v]) => { const a = add(polar(T[u], TR + 0.3, -90 + u * 90 + 40), [0, -0.7, 0]), b = add(polar(T[v], TR + 0.3, -90 + v * 90 - 40), [0, -0.7, 0]), n = 11, at = (k) => { const p = lerp(a, b, k); p[1] -= 1.6 * 4 * k * (1 - k); return p; }; return [rope([0, 0.25, 0.5, 0.75, 1].map(at), 0.07), Array.from({ length: n }, (_, j) => { const p = at((j + 1) / (n + 1)); return rnd() < 0.3 ? null : { shape: 'box', pos: p, rot: [8 * (rnd() - 0.5), yawTo(a, b) + 90, 22 * (rnd() - 0.5)], size: [0.34, 0.5 + 0.35 * rnd(), 0.025], mat: j % 3 ? 'rope' : 'copper', ghost: true, ...decor }; })]; }),
    ],
    zones: [
      ...P.flatMap((_, i) => leaning(-45 + i * 90, T[i][1] + 0.5, STEP + 1.2, 7.8)),
      ...column(pit, pit[1] + 0.5, TOP - pit[1], 10.7, 10.7, 45).map((z, i) => ({ ...z, force: [0, i ? 32.2 : 50, 0] })),
      // Under the ledges the air is drawn in to the middle.
      ...[1, 2, 3].map((i) => { const a = -90 + i * 90, c = polar([0, 0, 0], 1, a), top = T[i][1] - 1.6; return { type: 'wind', pos: polar([0, 0, 0], 9, a, (pit[1] - 4 + top) / 2), size: [7, top - pit[1] + 4, 9], yaw: a, force: [-c[0] * 16, 24, -c[2] * 16] }; }),
      ...[[5.5, 9.2, 0], [9.2, 14.4, 8]].map(([r0, r1, push]) => ({ type: 'wind', pos: polar([0, 0, 0], (r0 + r1) / 2, 225, 10.5), size: [r1 - r0, 25, 8], yaw: 225, force: [push * Math.SQRT1_2, 21, -push * Math.SQRT1_2] })),
    ],
    feathers: [
      ...ring(T[0], 2.7, 6, 0.7), ...ring(step, 2, 3, 0.7, 135), ...[1, 2, 3].flatMap((i) => ring(T[i], 2.8, i === 3 ? 3 : 4, 0.7, 45 + i * 90)),
      ...[0, 1, 2].flatMap((i) => [{ at: add(q(i, TR + 0.4), [0, 0.7, 0]) }, { at: add(P[i], [0, 2.4, 0]) }, ...ring(P[i], 1.3, 3, STEP + 0.1, 10)]),
      ...fall, { bunch: [0, TOP - 0.2, 0] }, { bunch: add(spit, [-1.2, 0.75, 0]) },
    ],
    goals: [], route: [add(T[0], [0, 0.5, 0])],
  };
};

export default make();
