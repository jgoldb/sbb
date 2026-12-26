// Rings that turn against each other. The spokes between them stand still.
import { decor, add, polar, torn, link, crag, sector, trail, centred } from './kit.js';

function threshingFloor() {
  const C = [0, 0, 0], Y = [0, -0.5, -1, -1.2]; // outer, middle, inner ring, dais
  const ring = (id, r0, r1, y, period, lands, mat, bites = []) => ({ id, pos: [0, y, 0], move: { type: 'spin', axis: 'y', period }, group: [
    ...lands.map(([a, b]) => ({ shape: 'poly', outline: sector(r0, r1, a, b), thick: 0.8, mat })),
    ...bites.map(([a, b, p, q]) => ({ shape: 'poly', outline: sector(p, q, a, b), thick: 0.8, mat })),
    // Copper tyre under the outer edge, which also makes the turning easy to see where it is broken.
    ...lands.map(([a, b]) => ({ shape: 'poly', outline: sector(r1 - 0.5, r1 + 0.12, a + 1, b - 1), thick: 0.25, pos: [0, -0.82, 0], mat: 'copper', kind: 'decor' })),
  ] });
  const G = 0.3, R1 = [17, 21.4], R2 = [10.2, 14.4], R3 = [4.6, 7.8], RD = 3.4;
  const spoke = (deg, r0, r1, y0, y1, w, seed) => { const a = polar(C, r1 - G, deg, y0), b = polar(C, r0 + G, deg, y1); return [link(a, b, w, { mat: 'terracotta', thick: 0.35 }), seed ? crag(add(a.map((v, i) => (v + b[i]) / 2), [0, -0.3, 0]), w * 0.36, 5, seed) : []]; };
  // Still walls stand in the gaps and leave only the spoke open. Without them a straight dash from the start would clear every gap.
  const fence = (r, deg, half, y, mat) => [{ shape: 'poly', outline: sector(r, r + 0.4, deg - half, deg + half), thick: 2.2, pos: [0, y + 0.8, 0], mat },
    { shape: 'poly', outline: sector(r - 0.08, r + 0.48, deg - half, deg + half), thick: 0.12, pos: [0, y + 0.92, 0], mat: 'copper' }];
  const parts = [
    { ...torn(6.5, 8, 101, { thick: 1.2, mat: 'sandstone' }), pos: polar(C, R1[1] + G + 0.35 + 4, -90, 0) }, crag(polar(C, R1[1] + 4.6, -90, -1.1), 2.7, 8, 101),
    ring('r1', R1[0], R1[1], Y[0], 43, [[0, 95], [120, 215], [240, 335]], 'limestone', [[95, 120, 19.4, 21.4], [215, 240, 17, 18.9], [335, 360, 19.4, 21.4]]),
    spoke(90, R2[1], R1[0], Y[0], Y[1], 2.8, 102),
    ring('r2', R2[0], R2[1], Y[1], -46.4, [[0, 150], [180, 330]], 'limestone', [[150, 180, 10.2, 12.2], [330, 360, 12.3, 14.4]]),
    spoke(-90, R3[1], R2[0], Y[1], Y[2], 2.1, 103),
    ring('r3', R3[0], R3[1], Y[2], 17, [[0, 300]], 'limestone'),
    spoke(90, RD, R3[0], Y[2], Y[3], 2.2),
    fence(16.3, -90, 128, Y[0], 'sandstone'), fence(9.45, 90, 128, Y[1], 'terracotta'), fence(3.75, -90, 118, Y[2], 'sandstone'),
    { shape: 'disc', r: RD, h: 1.2, seg: 40, pos: [0, Y[3], 0], mat: 'brass' }, crag([0, Y[3] - 1.1, 0], 2.4, 12, 105),
  ];
  // A broken colonnade round the outside gives the floor its height.
  for (let i = 0; i < 12; i++) {
    const a = i * 30 + 15, h = 4 + 5 * Math.abs(Math.sin(i * 1.9)); if (Math.abs(a - 270) < 20) continue;
    parts.push({ shape: 'post', r: 0.75, r2: 0.6, h, seg: 16, pos: polar(C, 24, a, -1.5), mat: 'sandstone', ...decor }, crag(polar(C, 24, a, -1.4), 1.3, 4, 110 + i));
    // Every third has lost its capital.
    if (i % 3) parts.push({ shape: 'box', size: [1.7, 0.25, 1.7], pos: polar(C, 24, a, h - 1.38), rot: [0, a, 0], mat: 'sandstone', ghost: true, ...decor });
  }
  const arc = (r, y, a, b) => Array.from({ length: 9 }, (_, i) => polar(C, r, a + ((b - a) * i) / 8, y));
  const q = [...arc(19.2, Y[0], -86, 86), polar(C, 17, 90, Y[0]), polar(C, 14.2, 90, Y[1]), ...arc(12.3, Y[1], 86, -86), polar(C, 10, -90, Y[1]), polar(C, 7.8, -90, Y[2]), ...arc(6.2, Y[2], -84, 84), polar(C, 4.4, 90, Y[2]), polar(C, 3, 90, Y[3])];
  return {
    parts, start: { pos: [0, 0.5, 28], yaw: 0 }, time: 45, killY: -12,
    feathers: [trail(q.slice(0, 9), 14), trail(q.slice(11, 20), 10), trail(q.slice(22, 31), 6), { bunch: polar(C, 20.4, 107, 0.75), on: 'r1' }],
    goals: [{ pos: [0, Y[3], -0.7], yaw: 180 }],
    route: [[0, 0.5, 21.6], ...q.map((p) => add(p, [0, 0.5, 0])), [0, Y[3] + 0.5, 0.6]],
  };
}

export default centred({ id: 'threshing-floor', ...threshingFloor() });
