// Pinball on the rooks' own rock. Rope-bound posts and cushions kick; the feathers lie between them, and the best three
// heaps are out through the gaps in the rim, where nothing kicks you back.
import { polar, root, stack, disc } from '../expert/kit.js';
import { reeds } from './kit.js';

const make = () => {
  const O = [0, 0, 0], R = 12.3, SIDES = 16, gaps = [0, 4, 8, 12]; // sides of the rim that are open: right, far, left, near
  const h = (r) => (r < 3.4 ? 0.34 * Math.sin((r / 3.4) * Math.PI / 2) ** 2 : 0.34 * Math.cos(((r - 3.4) / (R + 0.4 - 3.4)) * Math.PI / 2)); // the table: a hollow in the middle, falling to the rim
  const at = (r, a, dy = 0.7) => polar(O, r, a, h(r) + dy), half = Math.PI / SIDES, flat = R * Math.cos(half);
  const bumper = (r, a, kick = 9.2, w = 0.62, tall = 1.45) => ({ shape: 'post', r: w, h: tall, pos: at(r, a, -0.1), bounce: kick, kind: 'bumper', mat: 'brass' });
  const nest = (p, r, seed) => [{ shape: 'lathe', profile: [[r * 0.35, 0.02], [r * 0.8, 0.12], [r, 0.42], [r * 1.12, 0.36], [r * 0.95, -0.05], [r * 0.3, -0.12]], thick: 0.05, seg: 20, pos: p, mat: 'rope', ghost: true, kind: 'decor' }, reeds([p[0], p[1] + 0.1, p[2]], r * 0.8, 6, 0.9, seed, 0.9)];
  const spur = (a) => [disc(...polar(O, 16, a, -0.006), 2.75, 0.7, 'basalt'), { shape: 'box', pos: polar(O, 13.4, a, 0), rot: [0, a, 0], size: [3.4, 0.6, 2.9], mat: 'basalt' }, root(...polar(O, 16, a, -0.5), 1.8, 7, 'basalt', a)];
  // Kerbs along a neck of rock and round the back of the ledge at its end.
  const kerb = (a, r, w, back) => [[-1, 1].map((q) => { const p = polar(O, 13.6, a), c = Math.cos((a * Math.PI) / 180), z = Math.sin((a * Math.PI) / 180); return { shape: 'box', pos: [p[0] + q * z * w, 0.42, p[2] + q * c * w], rot: [0, a, 0], size: [2.6, 0.8, 0.36], mat: 'basalt' }; }),
    Array.from({ length: back }, (_, i) => { const b = (i - (back - 1) / 2) * 38, e = polar(O, r, a), q = polar(e, 2.5, a + b, 0.42); return { shape: 'box', pos: q, rot: [0, a + b, 0], size: [0.4, 0.8, 1.72], mat: 'basalt' }; })];
  return {
    id: 'rookery', bonus: true, time: 30, start: { pos: polar(O, 16.4, -90, 0.5), yaw: 0 }, killY: -10,
    parts: [
      { shape: 'lathe', profile: Array.from({ length: 22 }, (_, i) => { const r = 0.02 + ((R + 0.4 - 0.02) * i) / 21; return [r, h(r)]; }), thick: 0.8, seg: 72, mat: 'basalt' },
      root(0, -0.7, 0, 8, 17), root(6.5, -0.7, -5, 4.4, 9, 'basalt', 30), root(-6.8, -0.7, 4, 4.4, 11, 'basalt', 60), root(-4.5, -0.7, -7.5, 3.6, 8, 'basalt', 15), root(6, -0.7, 6.6, 3.8, 10, 'basalt', 80),
      // Cushions round the rim.
      Array.from({ length: SIDES }, (_, i) => { const a = (i * 360) / SIDES; return gaps.includes(i) ? null : { shape: 'box', pos: polar(O, flat + 0.32, a, 0.85), rot: [0, a, 0], size: [0.6, 1.1, 2 * R * Math.sin(half) + 0.12], bounce: 7, kind: 'bumper', mat: 'timber' }; }),
      [0, 90, 180].map(spur), kerb(-90, 16.4, 1.75, 7), kerb(0, 16, 1.6, 3), kerb(90, 16, 1.6, 0), kerb(180, 16, 1.6, 3), disc(...polar(O, 16.4, -90, -0.006), 2.75, 0.7, 'basalt'), { shape: 'box', pos: polar(O, 13.6, -90, 0), rot: [0, 90, 0], size: [3.6, 0.6, 3.2], mat: 'basalt' }, root(...polar(O, 16.4, -90, -0.5), 2.1, 8),
      [45, 135, 225, 315].map((a) => bumper(2.9, a, 7)), Array.from({ length: 6 }, (_, i) => bumper(5.7, i * 60)), Array.from({ length: 10 }, (_, i) => bumper(8.9, 18 + i * 36)),
      // The rooks' own stacks, out of reach.
      [[19, 38, 4.5, 1.5], [21, 62, 2.2, 1.1], [20, 128, 5.4, 1.7], [22, 152, 1.4, 1.2], [20, 212, 2.6, 1.4], [21, 322, 1.6, 1.3]].flatMap(([r, a, y, w], i) => { const p = polar(O, r, a, y); return [stack(...p, w, 9 + y, a), stack(...polar(O, r + w * 1.2, a + 4, y - 1.6), w * 0.7, 7 + y, a + 20), nest([p[0], y + 0.1, p[2]], w * 0.75, 40 + i)]; }),
    ],
    feathers: [
      { bunch: at(0, 0, 0.75) }, Array.from({ length: 6 }, (_, i) => ({ at: at(5.2, 30 + i * 60) })), Array.from({ length: 14 }, (_, i) => ({ at: at(i % 2 ? 10.6 : 7.4, 12.9 + (i * 360) / 14) })),
      [0, 90, 180].map((a) => ({ bunch: polar(O, 16.5, a, 0.74) })),
    ].flat(),
    goals: [], route: [polar(O, 13, -90, 0.5)],
  };
};

export default make();
