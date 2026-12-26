// A slot canyon with the lid off: a wide pipe, a ledge with no wall, a gutter down a cliff, and a bed of sand.
import { add, yawTo, torn, link, crag, smooth, cliff, trail, centred } from './kit.js';

function theSlot() {
  const a = [[0, 0, -5], [0, -0.7, -12], [4, -3.4, -22], [6, -6, -33], [-1, -8.6, -45], [-12, -11, -54], [-16, -13.4, -66], [-15.4, -14.6, -75]];
  const ledge = [[-15.4, -14.9, -76], [-15.4, -15.2, -83], [-12.6, -15.6, -88.8], [-4, -16, -90]];
  const b = [[-3, -16.5, -90.2], [4, -19, -92], [10, -23, -97.5], [10.4, -26, -106], [4, -28, -113], [0, -28.8, -121], [0, -28.8, -127]];
  const FY = -28.8, PL = 14, pad = [0, FY, -127 - PL / 2], TZ = -127 - PL - 2.6, turn = [0, FY, TZ];
  // Canyon walls: they keep to one side at a time and leave the other open to the light, stand well off the road,
  // and are broken down towards their ends. Wind-cut rock stands further out.
  const fin = (P, off, rise, thick) => { const pts = smooth(P, 9); return { shape: 'track', thick, mat: 'sandstone', kind: 'decor', ghost: true, points: pts.map((p, i) => {
    const y = (yawTo(pts[Math.max(i - 1, 0)], pts[Math.min(i + 1, 8)]) * Math.PI) / 180, e = [0.12, 0.62, 0.8, 1.04, 0.94, 1.1, 0.86, 0.66, 0.1][i];
    return { p: [p[0] + Math.cos(y) * off, p[1] + rise * e, p[2] - Math.sin(y) * off], w: 1.2 + 0.35 * Math.sin(i * 1.7) };
  }) }; };
  const wall = (pts, off, o) => cliff(smooth(pts, 40).map((p, i, P) => { const y = (yawTo(P[Math.max(0, i - 1)], P[Math.min(39, i + 1)]) * Math.PI) / 180; return [p[0] + Math.cos(y) * off, p[1], p[2] - Math.sin(y) * off]; }), o);
  const parts = [
    torn(7, 8, 71, { pos: [0, 0, -1], thick: 1.2, mat: 'terracotta' }), crag([0, -1.1, -1], 2.9, 8, 71),
    { shape: 'pipe', points: a, radius: 3.6, arc: 150, seg: 18, thick: 0.45, mat: 'sandstone' },
    { shape: 'track', points: ledge.map((p, i) => ({ p, bank: [0, -4, -7, 0][i], w: [2.2, 1.7, 1.5, 1.5][i] })), thick: 0.9, mat: 'terracotta' }, crag([-10.6, -16.4, -87.6], 1.5, 8, 75),
    { shape: 'pipe', points: b, radius: 2.3, arc: 86, seg: 14, thick: 0.4, mat: 'copper' },
    fin(a.slice(1, 5), 5.6, 5.2, 9), fin(a.slice(3, 7), -5.8, 5.4, 10), fin(ledge, 4.6, 2.2, 8), fin(b.slice(1, 5), 4.8, 3, 8),
    wall(a.slice(1, 5), 12, { rise: 9, drop: 14, r: 3.1, step: 5, seed: 76 }), wall(a.slice(3, 8), -13, { rise: 11, drop: 14, r: 3.3, step: 5.2, seed: 77 }), wall(b.slice(1, 6), 12, { rise: 8, drop: 13, r: 3, step: 5, seed: 79 }),
    { shape: 'box', size: [5, 1, PL], pos: pad, mat: 'sand', grip: 4 }, crag(add(pad, [0, -0.9, 0]), 2.5, 7, 72),
    { shape: 'box', size: [5, 1, 5.2], pos: turn, mat: 'terracotta' }, crag(add(turn, [0, -0.9, 0]), 2.2, 6, 73),
    link([2.5, FY, TZ], [9.5, FY, TZ], 1.05, { mat: 'terracotta' }),
    { ...torn(6, 7, 74, { thick: 1, mat: 'terracotta' }), pos: [13, FY, TZ], rot: [0, 90, 0] }, crag([13, FY - 0.9, TZ], 2.6, 6, 74),
  ];
  return {
    parts, start: { pos: [0, 0.5, 1], yaw: 0 }, time: 55, killY: -40,
    feathers: [trail(a.slice(0, 5), 9), trail(a.slice(5), 5), trail(ledge, 4), trail(b.slice(1, 5), 7), { bunch: add(a[3], [2.5, 1.9, 0]) }, { bunch: add(a[5], [-2.2, 1.7, 1.2]) }, { line: [[4, FY + 0.7, TZ], [9, FY + 0.7, TZ]], n: 4 }],
    goals: [{ pos: [12.6, FY, TZ], yaw: -90 }], // away from the last bend, so nobody is thrown at the bell
    route: [...a, ...ledge, ...b].map((p) => add(p, [0, 0.5, 0])).concat([add(pad, [0, 0.5, 0]), add(turn, [0, 0.5, 0]), [6, FY + 0.5, TZ], [13.6, FY + 0.5, TZ]]),
  };
}

export default centred({ id: 'slot', ...theSlot() });
