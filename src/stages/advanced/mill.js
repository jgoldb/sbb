// Bars sweep a millstone, sails sweep a causeway, and then the stone itself turns.
import { decor, add, polar, torn, link, rim, SUNK, crag, tower, trail, centred } from './kit.js';

function theMill() {
  const A = [0, 0, -27], RA = 12, RB = 7.6, S1 = -53.5, S2 = -62.5, B = [0, 0, -78], HY = 9.65;
  const bar = (r0, r1, deg) => ({ shape: 'box', size: [r1 - r0, 0.55, 0.5], pos: polar([0, 0.72, 0], (r0 + r1) / 2, deg), rot: [0, deg, 0], mat: 'timber', kind: 'sweep' });
  const strut = (r0, r1, deg) => ({ shape: 'box', size: [r1 - r0, 0.12, 0.16], pos: polar([0, 1.38, 0], (r0 + r1) / 2, deg), rot: [0, deg, 0], mat: 'iron', kind: 'decor' });
  const hang = (r, deg) => ({ shape: 'box', size: [0.12, 0.66, 0.12], pos: polar([0, 1.3, 0], r, deg), mat: 'iron', kind: 'decor' });
  // Two arms sweep the rim and two the middle, so there is always somewhere to be, but not for long.
  // Their stays run just over the ball and well under the camera.
  const arms = { id: 'arms', pos: A, move: { type: 'spin', axis: 'y', period: -8.6 }, group: [
    ...[0, 180].flatMap((d) => [bar(6.4, 11.7, d), strut(1.4, 11.7, d), hang(6.6, d), hang(11.5, d)]),
    ...[90, 270].flatMap((d) => [bar(2.4, 7, d), strut(1.4, 7, d), hang(6.8, d)]),
    { shape: 'disc', r: 1.55, h: 0.24, seg: 32, pos: [0, 1.5, 0], mat: 'brass', kind: 'decor' }, { shape: 'post', r: 0.4, r2: 0.22, h: 0.45, seg: 20, pos: [0, 1.48, 0], mat: 'iron', kind: 'decor' },
  ] };
  // Sails turn in the plane across the road, their tips clearing the floor by a hand.
  const sail = (deg) => ({ rot: [0, 0, deg], group: [
    { shape: 'box', size: [0.26, 9.1, 0.26], pos: [0, 9.1, 0], mat: 'timber', kind: 'sweep' },
    { shape: 'box', size: [2.9, 6.4, 0.12], pos: [1.4, 9, 0], mat: 'timber', kind: 'sweep' },
    ...[2.8, 4.4, 6, 7.6, 8.9].map((y) => ({ shape: 'box', size: [3, 0.12, 0.2], pos: [1.38, y, 0], mat: 'iron', kind: 'decor' })),
  ] });
  // s: which side of the wheel the tower stands on.
  const sails = (id, z, s, period) => ({ id, pos: [0, HY, z], move: { type: 'spin', axis: 'z', period }, group: [sail(0), sail(90), sail(180), sail(270), { shape: 'post', r: 0.55, h: 2, seg: 16, pos: [0, 0, 0.5 * s], rot: [-90 * s, 0, 0], mat: 'iron', kind: 'decor' }] });
  const stone = { id: 'stone', pos: B, move: { type: 'spin', axis: 'y', period: 9 }, group: [
    { shape: 'disc', r: RB, h: 1.1, seg: 56, mat: 'limestone' },
    { shape: 'post', r: 1.2, r2: 0.9, h: 1.5, seg: 20, mat: 'brass' },
    ...[0, 120, 240].map((d) => ({ shape: 'box', size: [4.6, 0.7, 0.4], pos: polar([0, 0.7, 0], 3.4, d), rot: [0, d, 0], mat: 'timber' })),
  ] };
  const W = 2.6, M = 5.4, zA = A[2] - rim(RA, M), end = RB + 0.25;
  const parts = [
    torn(7, 7, 51, { pos: [0, 0, 1.5], thick: 1.2, mat: 'terracotta' }), crag([0, -1.1, 1.5], 2.9, 7, 51),
    link([0, -SUNK, -2], [0, -SUNK, A[2] + rim(RA, 4)], 4, { mat: 'sandstone' }),
    { shape: 'disc', r: RA, h: 1.3, seg: 72, pos: A, mat: 'sandstone' }, { shape: 'disc', r: 8, h: 1.2, seg: 40, pos: add(A, [0, -1.28, 0]), mat: 'terracotta', ...decor }, crag(add(A, [0, -2.4, 0]), 6.4, 13, 52),
    { shape: 'post', r: 1.7, r2: 1.35, h: 1.27, seg: 32, pos: A, mat: 'copper' },
    // Wide where it leaves the threshing disc, because people come off the arms at a slant.
    { shape: 'track', thick: 0.9, mat: 'terracotta', points: [[zA, M], [zA - 3, M - 0.6], [zA - 7, W], [B[2] + end + 6, W], [B[2] + end, W]].map(([z, w]) => ({ p: [0, -SUNK, z], w })) },
    arms, sails('sails', S1, -1, 6.8), sails('sails2', S2, 1, -6), stone, crag(add(B, [0, -1.35, 0]), 3.6, 10, 53),
    // The tower the sails belong to, torn off its footings and still up there.
    tower([0, 14.7, -58], 2.2, 2.9, 8.4, 4, 'sandstone', 55), crag([0, 6.4, -58], 2.5, 1.5, 56),
    { shape: 'lathe', profile: [[0, 2.7], [1, 2.4], [2, 1.35], [2.6, 0]], thick: 0.25, seg: 32, pos: [0, 14.72, -58], mat: 'copper', kind: 'decor' },
    { ...torn(7, 8, 54, { thick: 1.2, mat: 'terracotta' }), pos: [end + 4, 0, B[2]], rot: [0, 90, 0] }, crag([end + 4, -1.1, B[2]], 2.9, 8, 54),
  ];
  const round = [-80, -60, -40, -20, 0, 20, 40, 60, 80].map((d) => polar(A, 5.2, d));
  return {
    parts, start: { pos: [0, 0.5, 3], yaw: 0 }, time: 36, killY: -13,
    feathers: [{ line: [[0, 0.7, -4], [0, 0.7, -13]], n: 5 }, trail(round.slice(1, 8), 8), { line: [[0, 0.7, -41], [0, 0.7, -50.5]], n: 5 }, { line: [[0, 0.7, -56], [0, 0.7, -60]], n: 3 }, { bunch: [-9.6, 0.75, -30] }, { ring: { c: [0, 0.7, 0], r: 6.4, n: 6 }, on: 'stone' }],
    goals: [{ pos: [end + 5, 0, B[2]], yaw: -90 }],
    route: [[0, 0.5, -15], ...round.map((p) => add(p, [0, 0.5, 0])), [0, 0.5, -39], [0, 0.5, B[2] + end], polar(B, 5.8, -60, 0.5), polar(B, 5.8, -25, 0.5), [end + 0.5, 0.5, B[2]], [end + 6, 0.5, B[2]]],
  };
}

export default centred({ id: 'mill', ...theMill() });
