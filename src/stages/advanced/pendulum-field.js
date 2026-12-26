// Weights across the road, then weights along it, then the great one.
import { add, torn, link, rim, SUNK, crag, limb, sawn, archPoints, centred } from './kit.js';

function pendulumField() {
  const weight = ({ id, at, len, r, axis, angle, period, phase, mat = 'iron' }) => ({ id, kind: 'hammer', pos: [at[0], at[1] + len + r + 0.12, at[2]], move: { type: 'swing', axis, angle, period, phase }, group: [
    { shape: 'box', size: [0.2, len, 0.2], mat: 'iron', kind: 'hammer' }, { shape: 'dome', r, seg: 28, rings: 16, pos: [0, -len, 0], mat, kind: 'hammer' },
    { shape: 'disc', r: r + 0.07, inner: r - 0.1, h: 0.3, seg: 28, pos: [0, -len + 0.15, 0], mat: 'brass', kind: 'hammer' },
  ] });
  const arch = (at, yaw, w, h, foot = -2) => ({ group: [sawn(archPoints(w, h, foot, 28).map(([x, y]) => [x, y]), 0.5, 0.42, 'iron'), [-w, w].map((x) => crag([x, foot + 0.5, 0], 0.85, 2.2, 97 + Math.round(at[0] + at[2] + x)))], pos: at, rot: [0, yaw, 0] });
  const beam = (a, b) => limb([a, b], 0.26, 0.26, 'iron');
  const Z = [-10.6, -14.8, -25.4, -29.6, -36.9, -41.1], L = 8, H = L + 1.4 + 0.12, I = [0, 0, -49], X = [15, 32], J = [45, 0, -49], K = [45, 1.5, -79];
  const parts = [
    torn(7.5, 7.5, 91, { pos: [0, 0, 1], thick: 1.2, mat: 'terracotta' }), crag([0, -1.1, 1], 3.1, 8, 91),
    torn(2.8, 42.3, 92, { pos: [0, -SUNK, -23.9], bite: 0.35, thick: 1, mat: 'limestone' }),
    Z.map((z, i) => weight({ id: `w${i}`, at: [0, 0, z], len: L, r: 1.4, axis: 'z', angle: 30, period: [3.6, 3.6, 3.1, 3.1, 2.7, 2.7][i], phase: i * 0.25 })),
    [-6.6, -20.1, -33.3, -44.4].map((z) => arch([0, 0, z], 0, 5.6, H + 0.1)), beam([0, H, -6.6], [0, H, -44.4]),
    { shape: 'disc', r: 4.2, h: 1.2, seg: 44, pos: I, mat: 'terracotta' }, crag(add(I, [0, -1.1, 0]), 3.4, 12, 93),
    // Along the road: the swing covers the middle, the bays at the sides are out of its way.
    { ...torn(4.1, 45 - 2 * rim(4.2, 3.8) + 0.1, 94, { bite: 0.3, thick: 1, mat: 'limestone' }), pos: [22.5, -SUNK, -49], rot: [0, 90, 0] },
    [[9, -52.2], [23.5, -45.8], [38, -52.2]].map(([x, z]) => ({ shape: 'box', size: [3.4, 0.9, 2.6], pos: [x, -2 * SUNK, z + (z < -49 ? 0.35 : -0.35)], mat: 'terracotta' })),
    X.map((x, i) => weight({ id: `v${i}`, at: [x, 0, -49], len: L, r: 1.6, axis: 'z', angle: 50, period: [3.6, 3.1][i], phase: i * 0.45 })),
    [7.2, 23.5, 39.8].map((x) => arch([x, 0, -49], 90, 5.8, L + 1.6 + 0.22)), beam([7.2, L + 1.72, -49], [39.8, L + 1.72, -49]),
    { shape: 'disc', r: 4.2, h: 1.2, seg: 44, pos: J, mat: 'terracotta' }, crag(add(J, [0, -1.1, 0]), 3.4, 12, 95),
    // The great weight crosses a narrow rising road at its middle.
    link([45, -SUNK, -49 - rim(4.2, 2)], [45, 1.5 - SUNK, K[2] + rim(4.4, 2)], 1.45, { mat: 'limestone' }),
    weight({ id: 'great', at: [45, 0.75, -64], len: 15, r: 2.7, axis: 'z', angle: 24, period: 3.6, phase: 0.1, mat: 'copper' }),
    arch([45, 0, -57.4], 0, 9, 18.6, -4), arch([45, 0, -70.6], 0, 9, 18.6, -4), beam([45, 18.57, -57.4], [45, 18.57, -70.6]),
    { shape: 'disc', r: 4.4, h: 1.2, seg: 44, pos: K, mat: 'terracotta' }, crag(add(K, [0, -1.1, 0]), 3.6, 10, 96),
  ];
  return {
    parts, start: { pos: [0, 0.5, 2.6], yaw: 0 }, time: 45, killY: -14,
    feathers: [[-7.5, -19, -21, -33.3].map((z) => ({ line: [[0, 0.7, z + 0.7], [0, 0.7, z - 0.7]], n: 2 })), { bunch: [23.5, 0.75, -45.4] }, { line: [[9, 0.7, -49], [38, 0.7, -49]], n: 8 }, { line: [[45, 0.95, -54], [45, 1.75, -73]], n: 6 }, { bunch: [38, 0.75, -52.6] }],
    goals: [{ pos: add(K, [0, 0, -1.8]), yaw: 0 }],
    route: [[0, 0.5, -3], [0, 0.5, -45], add(I, [0, 0.5, 0]), [4, 0.5, -49], [41, 0.5, -49], add(J, [0, 0.5, 0]), [45, 0.5, -53], [45, 2, -75], add(K, [0, 0.5, -2.8])],
  };
}

export default centred({ id: 'pendulum-field', ...pendulumField() });
