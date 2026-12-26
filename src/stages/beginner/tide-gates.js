// A flight of lock gates, opening and closing one after the other as if the tide were still going through them.
// Go with the beat and every pair opens in front of you; stop, and you wait on the sill for the next one. Between the locks there is no parapet.
import { yawOf, rnd, ribbon, kerbOn, stack, neck, rimKerb, roots, box, post } from './kit.js';

const make = () => {
  const W = 3.4, THIN = 2.2, AMP = 8, T = 3.4, BEAT = 9.5, FIRST = 1.9, K = { mat: 'slate', h: 0.35 };
  const locks = [26, 13.5, 1, -11.5, -24, -36.5];           // z of each pair of gates
  const ease = (k) => { const c = Math.max(0, Math.min(1, k)); return c * c * (3 - 2 * c); };
  // Level through every lock, 45 cm down between one and the next, swinging from side to side all the while.
  const x = (z) => AMP * Math.sin(((32 - Math.min(z, 32)) * Math.PI) / 46), y = (z) => -0.45 * locks.slice(1).reduce((s, g) => s + ease((g + 9.3 - z) / 6), 0);
  // As wide as the gates where it goes through them, worn away to a spine half way to the next.
  const w = (z) => z > 28 ? W : W - (W - THIN) * ease((Math.min(...locks.map((g) => Math.abs(z - g))) - 2.4) / 2.6);
  const zs = Array.from({ length: 65 }, (_, i) => 36.2 - i * 1.25), road = ribbon({ points: zs.map((z) => ({ p: [x(z), y(z), z], w: w(z) })), width: W, thick: 1.3, mat: 'limestone' });
  const sOf = (z) => { const f = road.fr, i = f.findIndex((q) => q.o[2] <= z); return f[i - 1].len + ((f[i - 1].o[2] - z) / (f[i - 1].o[2] - f[i].o[2])) * (f[i].len - f[i - 1].len); };
  const s0 = sOf(locks[0]);
  /** One lock: a wide sill of slate, a cross wall with an opening as wide as the road, and two leaves that open towards you. */
  const lock = (z, i) => {
    const s = sOf(z), p = road.at(s), yaw = yawOf(...road.dir(s)), h = W / 2, L = h - 0.03, wall = 2.3, deep = 5 + 5 * rnd(i + 0.4);
    // Fully open at the moment the beat goes through.
    const phase = 0.25 - (FIRST + (s - s0) / BEAT) / T;
    const place = (parts, more = {}) => ({ pos: p, rot: [0, yaw, 0], group: parts, ...more });
    const leaf = (q) => ({ id: `leaf${i}${q < 0 ? 'l' : 'r'}`, pos: road.at(s, q * h), rot: [0, yaw + q * 29, 0], move: { type: 'swing', axis: 'y', angle: q * 28, period: T, phase }, group: [
      box([-q * L / 2, 1.24, 0], [L, 1.19, 0.2], 'timber'),
      ...[1.27, 0.5].map((v) => box([-q * L / 2, v, 0], [L + 0.02, 0.13, 0.26], 'iron', { ghost: true })), box([-q * (L - 0.06), 1.3, 0], [0.12, 1.24, 0.27], 'iron', { ghost: true }),
      // The balance beam: what the lock-keeper leaned on.
      box([q * 1.05, 1.52, 0], [3, 0.3, 0.32], 'timber', { ghost: true }), box([q * 2.45, 1.54, 0], [0.24, 0.34, 0.36], 'iron', { ghost: true }), post([0, 0, 0], 0.13, 1.56, 'iron', { seg: 12, ghost: true }),
    ] });
    // Quadrant rail let into the sill: the ground the leaves sweep.
    const rail = (q) => ({ shape: 'track', smooth: false, width: 0.1, thick: 0.08, mat: 'iron', ghost: true, points: Array.from({ length: 13 }, (_, j) => { const a = ((1 + j * 4.7) * Math.PI) / 180; return [q * (h - Math.cos(a) * (L - 0.1)), 0.008, Math.sin(a) * (L - 0.1)]; }) });
    return [
      place([
        ...[-1, 1].flatMap((q) => [
          box([q * (h + wall / 2 - 0.02), -0.04, 0.5], [wall, 1.5, 5], 'slate'),
          box([q * (h + 0.16 + wall / 2), 0.95, -0.02], [wall, 1.6, 0.8], 'limestone'), box([q * (h + 0.16 + wall / 2), 1.1, -0.02], [wall + 0.16, 0.15, 0.96], 'slate'),
          rail(q),
        ]),
        box([0.2, -1.2, 0.4], [W + 3, deep, 3.8], 'slate', { ghost: true, rot: [2, 4 * (rnd(i) - 0.5), 3 * (rnd(i + 3) - 0.5)] }), box([-0.3, -1 - deep, 0.2], [W, deep * 0.6, 2.6], 'limestone', { ghost: true, rot: [-5, 11, 4] }),
      ]),
      leaf(-1), leaf(1),
    ];
  };
  const E = road.len, u = road.dir(E), e = road.at(E), isle = { c: [e[0] + u[0] * 5, e[1], e[2] + u[1] * 5], r: 5.4 };
  const mids = locks.slice(1).map((z, i) => (sOf(z) + sOf(locks[i])) / 2);
  return {
    id: 'tide-gates', time: 42,
    start: { pos: [0, 0.5, 41], yaw: 0 }, killY: -13,
    parts: [
      box([0, 0, 40.6], [7, 2.2, 9], 'limestone'), kerbOn([[-1.7, 0, 36.1], [-3.5, 0, 36.1], [-3.5, 0, 45.1], [3.5, 0, 45.1], [3.5, 0, 36.1], [1.7, 0, 36.1]], -0.16, K),
      box([0, -2.1, 41], [5.2, 4.5, 6], 'slate', { ghost: true, rot: [3, 5, -3] }), box([0.6, -6, 41.3], [3, 3.6, 3.6], 'limestone', { ghost: true, rot: [-5, 14, 4] }),
      road.part, locks.map(lock), roots(road, 5, E - 4, 6.2, W, 3.4, 1),
      stack(isle.c, isle.r, { seed: 17, depth: 13 }), rimKerb(isle.c, isle.r, road.at(E - 1.5), 5, K),
    ],
    feathers: [
      ...road.trail(3, s0 - 3, 3), ...mids.flatMap((s, i) => [-1.6, 0, 1.6].map((d) => ({ at: road.at(s + d, (i % 2 ? 1 : -1) * 0.55, 0.7) }))), ...road.trail(sOf(locks[5]) + 3, E - 3, 3), { bunch: road.at(sOf(locks[3]) - 2.4, W / 2 + 1.7, 0.7) },
    ],
    goals: [{ pos: isle.c, yaw: yawOf(...u) }],
    route: [...road.path(0.5, E - 0.5), [isle.c[0] + u[0], isle.c[1] + 0.5, isle.c[2] + u[1]]],
  };
};

export default make();
