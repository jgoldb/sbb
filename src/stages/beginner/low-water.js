// Terraces winding down into an empty pool like water leaving it, then the first climb. The bell is level with the start, across the bowl.
// Each terrace keeps its outer kerb only where you arrive on it: carry too much speed round the rest and it throws you out.
import { polar, yawOf, rnd, arc, ribbon, kerb, kerbOn, sector, apron, stack, rimKerb, landing, box } from './kit.js';

const make = () => {
  const cx = 0, cz = -24, Y = [0, -1.1, -2.2, -3.3], R = [23.2, 20.4, 17.6, 14.7];
  const ring = (r0, r1, a0, a1, y, mat) => ({ shape: 'poly', pos: [cx, y, cz], outline: sector(r0, r1, a0, a1), thick: 1.8, mat });
  const rimArc = (r, a0, a1, y) => arc(cx, cz, r, a0, a1, Math.ceil(Math.abs(a1 - a0) / 4), y);
  const K = { mat: 'slate', h: 0.35 };
  // Angles fall along the way down: anticlockwise, bowl on the left, open edge on the left.
  // The two lower terraces have settled: they lean outwards, away from the bowl, so the way round is held by leaning in.
  const terrace = (i, a0, a1, lean, mat) => ribbon({ width: R[i] - R[i + 1], thick: 1.8, mat, points: arc(cx, cz, (R[i] + R[i + 1]) / 2, a0, a1, 16, Y[i], (k) => ({ bank: lean * Math.min(1, k * 4) })) });
  const T1 = terrace(1, 54, -40, 11, 'slate'), T2 = terrace(2, -12, -122, 5, 'limestone');
  // The pool still has its plughole. The floor runs down to it, so a slow ball circles in and a fast one is slung round it on to the climb.
  const D = 2.5, dish = (q) => (q > 9.4 ? 0 : -1.35 * ((9.4 - q) / (9.4 - D)) ** 2);
  const top = { c: [cx - 11.5, 1.4, cz - 38], r: 6.5 };
  const up = ribbon({ points: [
    [cx - 10.3, Y[3] - 0.05, cz - 4], [cx - 11, Y[3], cz - 4.7], [cx - 13, -2.9, cz - 7], [cx - 16.4, -1.7, cz - 12], [cx - 17.6, -0.3, cz - 18.5], [cx - 16.6, 0.9, cz - 25], ...landing(top.c, top.r, [cx - 15.4, 0, cz - 29]).map((p) => ({ p, w: 2.8 })),
  ], width: 3.4, thick: 1.6, mat: 'limestone' });
  const d = up.dir(up.len);
  return {
    id: 'low-water', time: 45,
    start: { pos: [0, 0.5, 9], yaw: 0 }, killY: -13,
    parts: [
      apron([cx, cz], R[0], 90, 7, 12, 0, { thick: 1.8, mat: 'limestone' }),
      ring(R[1], R[0], 116, 26, Y[0], 'limestone'), T1.part, T2.part,
      { shape: 'lathe', profile: [...Array.from({ length: 12 }, (_, i) => D + (i * (9.4 - D)) / 11), R[3]].map((q) => [q, dish(q)]), thick: 1.1, pos: [cx, Y[3], cz], mat: 'slate' },
      { shape: 'lathe', profile: [[D - 0.12, dish(D) - 0.03], [D + 0.3, dish(D + 0.3) + 0.004]], thick: 0.7, pos: [cx, Y[3], cz], mat: 'iron', ghost: true },
      kerbOn([[-3.5, 0, cz + R[0] - 0.1], [-3.5, 0, 14], [3.5, 0, 14], [3.5, 0, cz + R[0] - 0.1]], -0.14, K),
      // A sea wall straight ahead of the start says "turn".
      kerbOn(rimArc(R[1], 116, 62, Y[0]), -0.14, { ...K, h: 0.6 }),
      kerbOn(rimArc(R[0], 81, 52, Y[0]), 0.14, K),
      kerbOn([polar(cx, cz, R[0], 98), polar(cx, cz, R[0], 107), polar(cx, cz, R[0], 116), polar(cx, cz, (R[0] + R[1]) / 2, 116), polar(cx, cz, R[1], 116)], -0.14, K),
      kerb(T1, -1, 0, 9, K), // or the straight way into the bowl leaves both terraces out
    kerb(T1, 1, 9, 17, { ...K, mat: 'limestone' }),
      kerb(T2, 1, 5, 15, K),
      kerbOn(rimArc(R[3], 160, 60, Y[3]), 0.14, K),
      up.part, kerb(up, -1, 2.4, 15, K), kerb(up, 1, 3.4, 9, K),
      stack(top.c, top.r, { seed: 4, depth: 13 }),
      rimKerb(top.c, top.r, up.at(up.len), 3.6, K),
      // Roots of the bowl, so it reads as one torn-up basin.
      Array.from({ length: 6 }, (_, i) => { const a = i * 60 + 12, h = 3 + 5.5 * rnd(i + 21); return [box(polar(cx, cz, 7.6, a, Y[3] - 1.15), [3.6, h, 6], i % 2 ? 'slate' : 'limestone', { rot: [0, 90 - a, 0], ghost: true }), i % 2 && box(polar(cx, cz, 6.6, a + 5, Y[3] - 1 - h), [2.4, h * 0.6, 3.6], 'slate', { rot: [4, 84 - a, 3], ghost: true })]; }),
      [104, 82, 60, 38].map((a, i) => box(polar(cx, cz, 21.8, a, -1.7), [4.4, 4 + 5 * rnd(i + 2), 2.6], 'slate', { rot: [0, 90 - a, 3], ghost: true })),
      [30, 4, -24].map((a, i) => box(polar(cx, cz, 19, a, -2.9), [4.6, 4 + 6 * rnd(i + 6), 2.3], 'slate', { rot: [0, 90 - a, -3], ghost: true })),
      [-52, -84, -112].map((a, i) => box(polar(cx, cz, 16.2, a, -4), [4, 4 + 6 * rnd(i + 11), 2.3], 'slate', { rot: [2, 90 - a, 0], ghost: true })),
    ],
    feathers: [
      ...arc(cx, cz, 21.9, 76, 48, 5, 0.7).map((at) => ({ at })), ...arc(cx, cz, 19.1, 26, -10, 6, -0.4).map((at) => ({ at })), ...arc(cx, cz, 16.1, -30, -68, 5, -1.5).map((at) => ({ at })),
      { bunch: polar(cx, cz, 16.4, -117, -1.5) }, ...up.trail(5, up.len - 2, 6),
    ],
    goals: [{ pos: top.c, yaw: yawOf(...d) }],
    route: [
      [0, 0.5, 3], ...arc(cx, cz, 21.9, 88, 50, 9, 0.5), polar(cx, cz, 21.4, 45, 0.5), polar(cx, cz, 19.8, 36, -0.6), ...arc(cx, cz, 19.1, 28, -14, 8, -0.6),
      polar(cx, cz, 18.1, -20, -0.6), polar(cx, cz, 16.6, -30, -1.7), ...arc(cx, cz, 16.1, -38, -62, 4, -1.7), polar(cx, cz, 13, -76, -2.8), polar(cx, cz, 9.8, -86, -2.8), ...[-98, -116, -134].map((a) => polar(cx, cz, 8, a, Y[3] + dish(8) + 0.5)),
      ...up.path(1, up.len - 1), [top.c[0] + d[0], 1.9, top.c[2] + d[1]],
    ],
  };
};

export default make();
