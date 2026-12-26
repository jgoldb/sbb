// A barn with its roof torn off. The feathers lie along the beams and swing under the lamps. Under the beams the straw
// is still roped down, thick as a mattress: fall on it and it throws you up again, past the beams, to whatever is nearest.
import { decor, SUNK, torn, crag, limb, random, rope } from '../advanced/kit.js';

const make = () => {
  const H = 5, Z0 = 9.5, Z1 = -15, X0 = -9, X1 = 8.4, FR = [4, -3.4, -10.8], EAVE = 9.6, RIDGE = 14, R = random(91), S = random(92);
  const wood = (pos, size, more = {}) => ({ shape: 'box', pos, size, mat: 'timber', ...more });
  const bale = (x, z, y, yaw = 0) => ({ shape: 'box', pos: [x, y + 0.82, z], rot: [0, yaw, 0], size: [1.7, 0.84, 0.95], mat: 'rope' });
  // Lamps on long irons from the ridge. The feathers hang under them on a thread, just at the height of a ball on a beam.
  const lamp = (id, x, z, axis, angle, period, phase) => { const top = 13.4, l = top - H - 1.55; return { id, pos: [x, top, z], move: { type: 'swing', axis, angle, period, phase }, group: [
    { shape: 'post', r: 0.035, h: l - 0.7, seg: 12, pos: [0, 0.7 - l, 0], mat: 'iron', ghost: true, ...decor },
    { shape: 'lathe', profile: [[0.06, 0.34], [0.2, 0.3], [0.42, 0.08], [0.5, 0]], thick: 0.04, seg: 28, pos: [0, 0.4 - l, 0], mat: 'copper', ghost: true, ...decor }, { shape: 'post', r: 0.17, r2: 0.2, h: 0.36, seg: 18, pos: [0, 0.02 - l, 0], mat: 'glass', ghost: true, ...decor }, { shape: 'disc', r: 0.26, h: 0.07, seg: 24, pos: [0, 0.03 - l, 0], mat: 'brass', ghost: true, ...decor },
    [-0.62, 0, 0.62].map((d) => ({ shape: 'track', smooth: false, points: [[0, -0.03 - l, 0], [axis === 'x' ? 0 : d, -0.75 - l, axis === 'x' ? d : 0]], width: 0.03, thick: 0.03, mat: 'rope', ghost: true, ...decor })),
  ] }; };
  const carry = (id, axis) => [-0.62, 0, 0.62].map((d) => ({ at: [axis === 'x' ? 0 : d, -(13.4 - H - 1.55) - 0.85, axis === 'x' ? d : 0], on: id }));
  const slope = (z) => (H * (z - Z1 - 2.6)) / (Z0 - Z1 - 2.6 + 0.02), rampX = -7.1, BX = 5.6; // the cart ramp
  const line = (a, b, n) => ({ line: [a, b], n });
  // Roof trusses, and what boards and tiles are still on them. Drawn only, all of it above the camera.
  const truss = (z, i) => [limb([[X0 - 0.3, EAVE, z], [-0.1, RIDGE, z]], 0.2, 0.17, 'timber'), limb([[X1 + 0.9, EAVE, z], [0.1, RIDGE, z]], 0.2, 0.17, 'timber'), i % 2 ? limb([[-4.6, 11.7, z], [4.6, 11.7, z]], 0.13, 0.13, 'timber') : []].flat().map((d) => ({ ...d, ghost: true }));
  const post = (x, z, h, y = 0) => ({ shape: 'post', pos: [x, y, z], r: 0.3, r2: 0.26, h, seg: 16, mat: 'timber' });
  return {
    id: 'owl-barn', bonus: true, time: 34, start: { pos: [0, H + 0.5, Z0 + 4.4], yaw: 0 }, killY: -9,
    parts: [
      // The loft stands on the end wall of the barn.
      wood([-0.3, H, Z0 + 3.2], [X1 - X0, 0.34, 6.4]), { shape: 'box', pos: [-0.3, H - 0.33, Z0 + 3.5], size: [X1 - X0 - 0.5, 6.6, 5.4], mat: 'sandstone' }, crag([-2, -1.8, Z0 + 3.6], 3.6, 7, 91), crag([4.4, -1.6, Z0 + 3.4], 3, 5, 92),
      bale(6.9, Z0 + 5.4, H), bale(6.6, Z0 + 5.5, H + 0.83, 12), bale(7.4, Z0 + 3.2, H, 90), bale(-5.4, Z0 + 5.6, H, 4), bale(-7.2, Z0 + 5.5, H), bale(-6.2, Z0 + 5.5, H + 0.83, -8), bale(5.2, Z0 + 5.6, H, -6), bale(-3.6, Z0 + 5.6, H), wood([0, H + 0.5, Z0 + 6.2], [6.4, 0.5, 0.3]),
      // The straw: a woven bed over the joists, with some give in it.
      { shape: 'poly', outline: [[X0, Z0], [X1 + 0.1, Z0], [X1 + 0.1, Z1], [X0, Z1]], thick: 0.6, mat: 'rope', bounce: 19.5 },
      Array.from({ length: 900 }, () => { const x = X0 + 0.8 + (X1 - X0 - 1.6) * S(), z = Z1 + 0.8 + 23 * S(), a = 6.28 * S(), l = 0.3 + 0.5 * S(), c = l * Math.cos(a), s = l * Math.sin(a), h = 0.03 + 0.1 * S(); return { shape: 'track', smooth: false, points: [[x - c, h - 0.02, z - s], [x + c, h + 0.32 * S() ** 3, z + s]], width: 0.05 + 0.05 * S(), thick: 0.03, mat: 'rope', ghost: true, ...decor }; }),
      [7.4, 2, -3.4, -8.8, -13].map((z) => wood([-0.5, -0.58, z], [16.2, 0.5, 0.45])), crag([-3, -0.8, 5], 4, 9, 93), crag([4.6, -0.8, 3], 2.8, 6, 94), crag([-4.6, -0.8, -7], 3.6, 8, 95), crag([-1, -0.8, -12], 2.6, 5, 96),
      // Cart ramp along the wall that is left.
      { shape: 'track', smooth: false, width: 3.2, thick: 0.36, mat: 'timber', points: [[rampX, -SUNK, Z1 + 2.6], [rampX, H - SUNK, Z0 + 0.02]] },
      { shape: 'track', smooth: false, width: 0.24, thick: 0.7, mat: 'timber', points: [[rampX + 1.7, 0.3, Z1 + 3.4], [rampX + 1.7, H + 0.32, Z0]] },
      [6, 1, -4].map((z) => post(rampX + 1.2, z, slope(z) - 0.3)),
      Array.from({ length: 9 }, (_, i) => { const z = Z0 + 5.4 - i * 3.1, h = [12.6, 11.4, 9.6, 10.4, 9.4, 10, 9.2, 9.8, 8.8][i]; return { shape: 'box', pos: [X0 - 0.4, h - 1.6, z], size: [0.9, h, 3.12], mat: i % 3 === 1 ? 'terracotta' : 'sandstone' }; }),
      // Two long beams out of the loft, two across them with a board at every crossing, a bit of the far loft, and the hoist beam that sticks out over the canyon.
      [0, BX].map((x) => wood([x, H, (Z0 - 10.8) / 2], [1.5, 0.6, Z0 + 10.8])), FR.slice(0, 2).map((z) => wood([2, H - 2 * SUNK, z], [12.4, 0.55, 1.15])), FR.slice(0, 2).flatMap((z) => [0, BX].map((x) => wood([x, H - SUNK, z], [2.7, 0.28, 2.5]))),
      wood([(X1 - 3) / 2, H, -12.15], [X1 + 3, 0.34, 2.7]), wood([(X1 - 3) / 2, H - 0.33, -11.2], [X1 + 3, 0.5, 0.4]), wood([-4.7, H - SUNK, -12.6], [3.4, 0.5, 1]), wood([X1 + 1.9, H - 3 * SUNK, FR[1]], [4.6, 0.5, 1]),
      FR.map((z, i) => [post(X1 + 0.35, z + (i === 1 ? 1.1 : 0), EAVE + 0.5), post(-4, z, H - 0.55), { shape: 'track', smooth: false, points: [[X1 + 0.1, H - 2.4, z], [X1 - 1.9, H - 0.5, z]], width: 0.24, thick: 0.24, mat: 'timber' }]), 
      // The far gable, and the boarded side with the hoist door in it: what the straw throws up stays in the barn.
      [[-7.5, 8.6, 1.1, 3.4], [-4.4, 7.8, 0.9, 2.9], [-1.5, 8.9, 1, 2.9], [1.5, 8.1, 0.9, 3.1], [4.5, 8.7, 1.05, 2.9], [7.4, 7.6, 0.9, 2.9]].map(([x, h, d, w], i) => ({ shape: 'box', pos: [x, h, Z1 - 0.1 - d / 2], size: [w, h + 1.4, d], mat: i % 2 ? 'terracotta' : 'sandstone' })),
      [[8.3, 2.4, 8.4], [5.6, 3, 7.9], [2.9, 2.4, 8.6], [0.1, 3.2, 8], [-3.4, 3.8, 4.5], [-6.9, 3.2, 8.3], [-9.8, 2.6, 7.7], [-12.7, 3.2, 8.2]].map(([z, w, h]) => wood([X1 + 0.2, h, z], [0.3, h + 0.9, w - 0.03])),
      [Z0 + 0.4, ...FR].map(truss), limb([[0, RIDGE, Z0 + 5], [0, RIDGE, -12.4]], 0.2, 0.18, 'timber', { ghost: true }),
      Array.from({ length: 34 }, (_, i) => { const z = Z0 + 4.6 - (i % 17) * 1.06, side = i < 17 ? -1 : 1, k0 = 0.03 + 0.2 * R(), k1 = side < 0 ? 0.35 + 0.6 * R() : 0.12 + 0.3 * R(), px = (k) => side * (k * (side < 0 ? 9.6 : 9.6)), py = (k) => RIDGE + 0.2 - k * 4.4; if (R() < (side < 0 ? 0.12 : 0.4)) return null; return { shape: 'track', smooth: false, points: [[px(k0), py(k0), z], [px(k1), py(k1), z]], width: 0.98, thick: 0.07, mat: 'timber', ghost: true, ...decor }; }),
      rope([[12.4, H - 0.4, FR[1]], [12.5, 2.4, FR[1]], [12.45, -1.2, FR[1]]], 0.09), { shape: 'post', pos: [12.45, -2, FR[1]], r: 0.2, r2: 0.12, h: 0.9, seg: 14, mat: 'iron', ghost: true, ...decor },
      lamp('l1', 0, 0.3, 'x', 24, 4.6, 0), lamp('l2', 2.8, -3.4, 'z', 24, 4.2, 0.3), lamp('l3', BX, -7.2, 'z', 26, 3.8, 0.6),
      
    ],
    feathers: [
      line([-2.6, H + 0.7, Z0 + 2], [2.6, H + 0.7, Z0 + 2], 3), line([0, H + 0.7, 7.4], [0, H + 0.7, -9.6], 6), line([BX, H + 0.7, 7], [BX, H + 0.7, -4], 4),
      ...['l1', 'l2', 'l3'].flatMap((id) => carry(id, id === 'l1' ? 'x' : 'z')),
      line([-1.6, H + 0.7, -12.2], [7, H + 0.7, -12.2], 4), { at: [2.8, H + 0.7, FR[0]] }, { bunch: [-5.6, H + 0.75, -12.6] }, { bunch: [X1 + 3.4, H + 0.75, FR[1]] },
      ...[[2.8, 6.6], [2.8, 0.2], [-3, -1.2], [-3.2, -7.4], [2.8, -8]].map(([x, z]) => ({ at: [x, 0.7, z] })),
      line([rampX, slope(-9) + 0.72, -9], [rampX, slope(6) + 0.72, 6], 4),
    ],
    goals: [], route: [[0, H + 0.5, 6]],
  };
};

export default make();
