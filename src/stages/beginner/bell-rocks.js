// Stand still on the round ones, commit on the thin ones. The third neck has lost its middle: that one wants a run.
// The way to the gale is the same again with half the width and no rock to breathe on.
import { yawOf, rnd, stack, neck, brokenNeck, breakMarks, rimKerb } from './kit.js';

const make = () => {
  const R = [
    { c: [0, 0, 0], r: 5.4 }, { c: [6.5, 0.6, -18], r: 5 }, { c: [-3, -0.5, -33], r: 4.6 }, { c: [5, 1.1, -48], r: 4 }, { c: [-4.5, 2.2, -61], r: 3.4 }, { c: [2, 3.2, -78], r: 5.4 },
  ];
  const width = [3.9, 3.5, 3.3, 3.1, 2.8], bow = [0.5, -0.7, 0.7, -0.6, 0.8];
  const necks = width.map((w, i) => neck(R[i], R[i + 1], w, { bow: bow[i], hump: i === 2 ? 0.14 : 0.05 }));
  const far = { c: [-19, 1.4, -41], r: 3.4 }, spine = neck(R[2], far, 1, { bow: -1.3, hump: 0.12 });
  const cut = neck(R[1], R[3], 1.35, { bow: 1.6, mat: 'slate' });
  const dir = (a, b) => yawOf(b.c[0] - a.c[0], b.c[2] - a.c[2]);
  // The geese (drawn only). Angles round a rock: 0 south, which is -Z and the way the course runs, 90 west, 180 towards the start.
  // Some stand on the course's own rims, out of the way; most on small rocks and corbels beside and below it, which the ball never touches.
  const on = (q, a, d) => [q.c[0] + Math.sin((a * Math.PI) / 180) * d, q.c[1], q.c[2] - Math.cos((a * Math.PI) / 180) * d];
  const ghost = (list) => list.map((p) => ({ ...p, ghost: true }));
  const rim = (i, a, pose, more) => { const q = R[i] ?? far; return { at: on(q, a, q.r - 0.5), pose, rim: [q.c[0], q.c[2], q.r], ...more }; };
  const perch = (i, a, pose, more) => { const q = R[i] ?? far, p = on(q, a, q.r - 0.14); return { at: [p[0], p[1] + 0.45, p[2]], pose, ...more }; };
  const islets = [
    [-9.5, -1.6, -9.5, 1.6], [14.8, -1.3, -9.5, 1.3], [-6.2, -2.3, -20.5, 1.7], [15.2, -0.6, -29.5, 1.8], [13.6, 0.3, -44, 1.4], [-6.8, 0.2, -47, 1.5], [6.4, 1.6, -61.5, 1.6], [-12.8, 1.4, -69, 1.7], [12.6, 2.3, -72, 1.5], [-3.4, 6.2, -89, 1.7], [6.6, 5.5, -88.5, 1.5], // the last two hang behind the bell, where the camera looks once it has rung
  ].map(([x, y, z, r], i) => ({ c: [x, y, z], r, parts: ghost([
    ...stack([x, y, z], r, { seed: 31 + i, depth: 3 + 2.4 * rnd(i + 40), seg: 18 }).slice(0, 2),
    ...(i % 2 || i === 2 ? [] : [{ shape: 'post', pos: [x + (rnd(i + 60) - 0.5) * 0.9, y - 0.2, z + (rnd(i + 70) - 0.5) * 0.9], rot: [0, i * 47, 0], r: r * 0.72, r2: r * 0.62, h: 0.32 + 0.1 * rnd(i + 80), seg: 14, mat: 'limestone' }]), // a last course, half gone
  ]) }));
  const corbel = (i, a, drop) => { const q = R[i], [x, y, z] = on(q, a, q.r * 0.93 + 0.1); return { top: [x, y - drop, z], out: on(q, a, q.r + 0.75), part: { shape: 'post', pos: [x, y - drop - 1.3, z], r: 0.5, r2: 1.35, h: 1.3, seg: 16, mat: 'limestone', ghost: true } }; };
  const corbels = [corbel(2, -160, 1.9), corbel(3, 150, 2.2), corbel(5, 160, 2.2)];
  const isle = (i, x, z, pose, more) => { const [cx, cy, cz] = islets[i].c; return { at: [cx + x, cy, cz + z], pose, ...more }; };
  const birds = [
    rim(0, -62, 'stand', { yaw: 8 }), rim(0, -84, 'sit', { yaw: -12 }), rim(0, 104, 'stand', { yaw: 2, walk: 1.8 }), rim(1, 78, 'stand', { yaw: 14 }), rim(1, 104, 'tuck'), rim(2, 84, 'graze', { yaw: -20 }), rim(2, -128, 'one', { yaw: 9 }), rim(3, 66, 'stand', { yaw: -6 }), rim(4, -84, 'alert', { yaw: -10 }), rim(6, 20, 'one'),
    perch(5, 88, 'alert'), perch(5, -52, 'stand', { yaw: -20 }), perch(5, 47, 'stand', { yaw: 24 }),
    isle(0, -0.5, 0.3, 'stand', { yaw: -8 }), isle(0, 0.55, -0.4, 'graze', { yaw: 12 }), isle(1, 0, 0.1, 'alert', { yaw: 10 }), isle(2, -0.7, 0.2, 'sit', { yaw: 15 }), isle(2, 0.75, 0.95, 'stand', { yaw: 8, walk: 1.3 }),
    isle(3, -0.8, 0.5, 'stand', { yaw: 7 }), isle(3, 0.25, -0.5, 'tuck', { down: false, yaw: -9 }), isle(4, -0.45, 0.1, 'sit'), isle(4, 0.5, 0.35, 'stand', { yaw: 16 }), isle(5, -0.4, 0.5, 'alert', { yaw: -10 }),
    isle(6, -0.4, -0.3, 'stand', { yaw: 11 }), isle(6, 0.65, 0.5, 'tuck', { yaw: -5 }), isle(7, -0.7, 0.3, 'graze', { yaw: 12 }), isle(7, 0.25, 0.85, 'stand', { yaw: -8, walk: 1.5 }), isle(8, 0, 0.1, 'stand', { yaw: -12 }), isle(9, -0.75, 0.5, 'graze', { yaw: 28 }), isle(9, 0.7, 0.75, 'one', { yaw: -36 }), isle(10, -0.45, 0.45, 'stand', { yaw: 32 }), isle(10, 0.55, -0.25, 'tuck', { down: false, yaw: -24 }),
    ...corbels.map((q, i) => ({ at: [q.out[0], q.top[1], q.out[2]], pose: ['sit', 'one', 'stand'][i], yaw: [-10, 6, 15][i] })),
  ];
  return {
    id: 'bell-rocks', time: 38,
    start: { pos: [0, 0.5, 2.6], yaw: dir(R[0], R[1]) }, killY: -11,
    parts: [
      R.map((q, i) => stack(q.c, q.r, { seed: i + 2, depth: 9 + 7 * rnd(i + 1.5) }).slice(0, 4)), stack(far.c, far.r, { seed: 21, depth: 12 }).slice(0, 3),
      necks.map((n, i) => (i === 2 ? brokenNeck(n, 5.2, 1.08, 0.1) : n.part)), brokenNeck(spine, 5.8, 2.2, 0.45), cut.part, breakMarks(necks[2], 5.2, 1.1), breakMarks(spine, 5.8, 2.2),
      // Kerbs behind both bells only: a ball that has rung one should not roll on into the sea.
      rimKerb(R[5].c, R[5].r, necks[4].at(necks[4].len), 5.5, { h: 0.45 }), rimKerb(far.c, far.r, spine.at(spine.len), 5, { h: 0.45 }),
      islets.map((q) => q.parts), corbels.map((q) => q.part),
    ],
    geese: { yaw: 0, scale: 1.3, birds },
    feathers: [
      ...necks.flatMap((n, i) => n.trail(2, n.len - 2, i % 2 ? 3 : i === 0 ? 3 : 4)), ...R.slice(1, 5).map((q) => ({ ring: { c: [q.c[0], q.c[1] + 0.7, q.c[2]], r: 1.6, n: 2 } })),
      { bunch: cut.at(cut.len / 2, 0, 0.7) },
    ],
    goals: [{ pos: R[5].c, yaw: dir(R[4], R[5]) }, { pos: far.c, yaw: dir(R[2], far), type: 'gale', skip: 1 }],
    route: [...necks.flatMap((n, i) => [...n.path(0.8, n.len - 0.8, 2), [R[i + 1].c[0], R[i + 1].c[1] + 0.5, R[i + 1].c[2]]]), [R[5].c[0], 3.7, R[5].c[2] - 1.5]],
    galeRoute: [...necks.slice(0, 2).flatMap((n, i) => [...n.path(0.8, n.len - 0.8, 2), [R[i + 1].c[0], R[i + 1].c[1] + 0.5, R[i + 1].c[2]]]), ...spine.path(0.8, spine.len - 0.8, 2), [far.c[0] - 1.2, far.c[1] + 0.5, far.c[2] - 0.6]],
  };
};

export default make();
