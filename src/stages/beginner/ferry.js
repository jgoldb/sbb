// Wait, ride, step off. The first ferry runs your way and has sides; the second runs across it and is only a raft.
// Or do not wait: the harbour wall goes round. From the middle of the wall a punt goes out to the gale, and it does not stop for long.
import { yawOf, ribbon, kerb, kerbOn, stack, rimKerb, landing, box, post, bollard, roots, ferry, flap, rope } from './kit.js';

/** Bare work raft: baulks across two floats, dished along z like the ferries. A short rail amidships on the side it sails to, nothing on the side it sails away from. */
const raft = (w, l) => {
  const e = l / 2, y = -0.2, x = w / 2;
  return [
    { shape: 'track', mat: 'timber', width: w, thick: 0.3, points: [[0, 0, e], [0, -0.03, e - 0.35], [0, y, e - 2], [0, y, 0], [0, y, 2 - e], [0, -0.03, 0.35 - e], [0, 0, -e]] },
    box([x + 0.12, 0.34, 0], [0.24, 0.9, l * 0.4], 'timber'),
    [-1, 1].map((q) => box([q * (x - 0.9), -0.55, 0], [1.1, 0.9, l - 0.5], 'iron', { ghost: true })), [-1, 1].map((k) => box([0, -0.5, k * (e - 1)], [w + 0.5, 0.26, 0.3], 'timber', { ghost: true })),
    [-1, 1].flatMap((q) => [-1, 1].map((k) => [post([q * (x + 0.16), -0.4, k * (e - 0.35)], 0.15, 0.85, 'timber', { seg: 14 }), post([q * (x + 0.16), 0.45, k * (e - 0.35)], 0.19, 0.08, 'brass', { seg: 14 })])),
  ];
};

const make = () => {
  const P = 9.6, alongMove = { type: 'slide', by: [0, 0, -12.5], period: P, dwell: 0.42, phase: 0.66 };
  const acrossMove = { type: 'slide', by: [18, 0, 0], period: P, dwell: 0.36, phase: 0.97 };
  const puntMove = { type: 'slide', by: [-9, 0.3, 0], period: 7, dwell: 0.3, phase: 0.2 };
  const cable = (a, b) => ({ shape: 'track', smooth: false, points: [a, b], width: 0.12, thick: 0.12, mat: 'iron', ghost: true });
  const K = { mat: 'slate', h: 0.35 }, F = 4.8;
  // Quay one ends at z = -6, quay two starts at z = -27, quay three at z = -44.
  const wall = ribbon({ points: [[-4.2, -0.04, 1.4], [-5, 0, 1.4], [-8, 0.05, 0.2], [-11.8, 0.3, -5], [-13, 0.7, -12], [-12.3, 0.7, -19.5], [-9.4, 0.3, -26], [-6.2, 0.05, -29.4], [-5, 0, -30], [-4.2, -0.04, -30.3]], width: 1.7, thick: 1.6, mat: 'limestone' });
  const isle = { c: [-1.5, 2.2, -76], r: 5.6 };
  const spit = ribbon({ points: [{ p: [18, -0.03, -50.4], w: 4 }, { p: [18, 0.005, -51.2], w: 4 }, [17.8, 0.1, -56], [13.8, 0.9, -61.1], [9.1, 1.7, -64.1], [6.2, 2.05, -70], ...landing(isle.c, isle.r, [3.4, 0, -73.4])], width: 2.6, thick: 1.4, mat: 'limestone' });
  const d = spit.dir(spit.len);
  const light = { c: [-30.2, 1, -13.6], r: 3.6 }, punt = [-15.55, 0.7, -13.6];
  return {
    id: 'ferry', time: 60,
    start: { pos: [0, 0.5, 6], yaw: 0 }, killY: -10,
    parts: [
      box([0, 0, 2], [10, 2.4, 16], 'limestone'),
      kerbOn([[-5, 0, 2.4], [-5, 0, 10], [5, 0, 10], [5, 0, -6]], -0.14, K), kerbOn([[-2.8, 0, -6], [-5, 0, -6], [-5, 0, 0.4]], -0.14, K),
      box([0, -2.3, 3], [7, 5, 9], 'slate', { ghost: true, rot: [3, 5, 0] }), box([1, -6, 3], [4, 4, 5], 'slate', { ghost: true, rot: [-6, 12, 4] }),
      bollard([-3.9, 0, -4.9]), bollard([3.9, 0, -4.9]),
      { id: 'along', pos: [0, 0, -10.25], group: ferry(5, 8), move: alongMove },
      flap([0, 0, -14.1], 4.9, P, 0.66, 1.2, alongMove), flap([0, 0, -6.4], 4.9, P, 0.16, 1.2, alongMove),
      cable([-1.9, -1.2, -5.8], [-1.9, -1.2, -27.2]), cable([1.9, -1.2, -5.8], [1.9, -1.2, -27.2]),
      { shape: 'poly', outline: [[-5, -27], [4.4, -27], [4.4, -35], [3.4, -37], [-3.4, -37], [-5, -35]], thick: 2.4, mat: 'limestone' },
      kerbOn([[-5, 0, -31.3], [-5, 0, -35], [-3.4, 0, -37]], -0.14, K), // nothing on the other side: the raft leaves from here, and so may you
      box([0, -2.3, -32], [7, 6, 6], 'slate', { ghost: true, rot: [0, 8, 4] }), box([0.6, -7.6, -32], [3.6, 4, 3.6], 'slate', { ghost: true, rot: [5, 20, -4] }),
      { id: 'across', pos: [0, 0, -40.5], group: raft(F, 6.5), move: acrossMove },
      // The quay side of this deck opens at the near dock only, the far side at the far dock only.
      flap([0, 0, -43.6], F - 0.1, P, 0.97, 1.1, acrossMove), flap([0, 0, -37.4], F - 0.1, P, 0.47, 1.1, acrossMove),
      cable([-3, -1.5, -38.9], [21, -1.5, -38.9]), cable([-3, -1.5, -42.1], [21, -1.5, -42.1]),
      { shape: 'poly', outline: [[14.4, -44], [21.6, -44], [21.6, -48], [20, -51], [16, -51], [14.4, -48]], thick: 2, mat: 'limestone' },
      kerbOn([[21.6, 0, -44], [21.6, 0, -48], [20, 0, -51]], 0.14, K),
      box([18, -1.9, -47.5], [6, 6, 5], 'slate', { ghost: true, rot: [0, 12, -4] }),
      spit.part, kerb(spit, 1, 0, 9, K), roots(spit, 4, 26, 6, 3, 5),
      stack(isle.c, isle.r, { seed: 9, depth: 14 }), rimKerb(isle.c, isle.r, spit.at(spit.len), 3.6, K),
      wall.part, stack(light.c, light.r, { seed: 5, depth: 15 }), rimKerb(light.c, light.r, [-20, 0, light.c[2]], 4, { ...K, h: 0.45 }),
      // The punt: a plank stage on two casks, hauled along one cable.
      { id: 'punt', pos: punt, move: puntMove, group: [
        box([0, 0, 0], [2.8, 0.22, 2.6], 'timber'), [-0.7, 0.7].map((z) => box([0, -0.2, z], [3, 0.5, 0.55], 'iron', { ghost: true })), [-1, 1].map((q) => box([q * 0.95, -0.18, 0], [0.22, 0.2, 3], 'timber', { ghost: true })),
        post([0, -0.7, 1.58], 0.09, 1.1, 'iron', { seg: 10, ghost: true }), post([0, -0.7, -1.58], 0.09, 1.1, 'iron', { seg: 10, ghost: true }),
      ] },
      cable([-13.6, 0, punt[2] - 1.58], [-27, 0.2, punt[2] - 1.58]), cable([-13.6, 0, punt[2] + 1.58], [-27, 0.2, punt[2] + 1.58]),
    ],
    feathers: [
      { line: [[0, 0.7, 2], [0, 0.7, -4]], n: 4 }, { line: [[-1.6, 0.4, -1.6], [-1.6, 0.4, 1.6]], n: 3, on: 'along' }, { line: [[1.6, 0.4, -1.6], [1.6, 0.4, 1.6]], n: 3, on: 'along' },
      { line: [[0, 0.7, -29], [0, 0.7, -35]], n: 3 }, { ring: { c: [0, 0.5, 0], r: 1.5, n: 4 }, on: 'across' }, ...spit.trail(4, spit.len - 1, 5),
      { bunch: wall.at(27, 0, 0.7) }, ...wall.trail(8, 14, 3),
    ],
    goals: [{ pos: isle.c, yaw: yawOf(...d) }, { pos: light.c, yaw: 90, type: 'gale', skip: 1 }],
    route: [[0, 0.5, -4.5], [0, 0.5, -10.25], [0, 0.5, -22.75], [0, 0.5, -29], [0, 0.5, -35.5], [0, 0.5, -40.5], [18, 0.5, -40.5], [18, 0.5, -47.5], ...spit.path(0, spit.len - 1), [isle.c[0] + d[0], 2.7, isle.c[2] + d[1]]],
    galeRoute: [[-1.5, 0.5, 2.4], ...wall.path(0, 19.2), [punt[0] + 1, 1.2, punt[2]], [punt[0] - 9, 1.5, punt[2]], [light.c[0] + 3, 1.5, light.c[2]], [light.c[0] - 1.4, 1.5, light.c[2]]],
  };
};

export default make();
