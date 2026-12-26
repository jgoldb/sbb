// One floor in the shape of a swallow, full of round holes that close in on the road.
// The cores the gale drew out of it are still in the air.
import { decor, random, add, crag, circle, trail, centred } from './kit.js';

function swallowHoles() {
  const holes = [], rows = [];
  // Rows of holes, each row shifted by half a step: the road weaves through the webs between them.
  const S = [6.6, 6.4, 6.2, 6, 5.8, 5.6, 5.4, 5.2, 5, 4.8], rad = [1.7, 1.76, 1.76, 1.72, 1.66, 1.58, 1.5, 1.46, 1.43, 1.42];
  let z = -9;
  S.forEach((s, i) => {
    const half = [8, 10.5, 12, 12.5, 12, 11, 9.8, 8.6, 7.4, 6.4][i];
    const xs = [];
    for (let k = -4; k <= 4; k++) { const x = (k + (i % 2 ? 0 : 0.5)) * s; if (Math.abs(x) < half - rad[i] * 0.55 - 0.9) { holes.push([x, z, rad[i]]); xs.push(x); } }
    rows.push({ z, s, mid: i % 2 ? s / 2 : 0 }); z -= s * 0.88;
  });
  const E = z; // where the tail divides
  const outline = [
    [3.4, 6], [3.8, 0], [7, -4], [11.5, -11], [13.4, -20], [13.4, -30], [11.6, -40], [9.2, -48], [7.4, E], [8.6, E - 6], [11.6, E - 13], [15, E - 20], [18.6, E - 27],
    [15.6, E - 26.4], [11.4, E - 21], [7, E - 14.5], [3.2, E - 8], [0, E - 4.5],
    [-1.6, E - 8], [-3.4, E - 14], [-6, E - 20], [-7.6, E - 24], [-7.6, E - 31], [-14.6, E - 31], [-14.6, E - 24], [-12.6, E - 17], [-10, E - 9], [-7.8, E - 2], [-7.4, E + 3],
    [-9.2, -48], [-11.6, -40], [-13.4, -30], [-13.4, -20], [-11.5, -11], [-7, -4], [-3.8, 0], [-3.4, 6],
  ];
  const tail = [[-6.4, E - 7.2, 1.7], [-7.7, E - 13.2, 1.85], [-9.5, E - 19.2, 1.95]], wing = [[10.6, E - 15.6, 1.15]]; // one more on the way to the bunches
  const parts = [
    { shape: 'poly', outline, holes: [...holes, ...tail, ...wing].map(([x, zz, r]) => circle(x, zz, r, 22)), thick: 0.9, mat: 'terracotta' },
    // Copper collars under each hole, set below the floor so the edge you roll on stays the edge you see.
    [...holes, ...tail, ...wing].map(([x, zz, r]) => ({ shape: 'lathe', profile: [[r + 0.06, 0], [r + 0.22, 0]], thick: 0.9, seg: 22, pos: [x, -0.88, zz], mat: 'copper', ...decor })),
    crag([0, -0.8, 2.6], 2.8, 7, 41), crag([-11, -0.8, E - 27.5], 2.8, 8, 42),
    crag([12.2, -0.8, -25], 0.9, 9, 43), crag([-12.2, -0.8, -25], 0.9, 9, 44),
  ];
  // Cores: a few under their holes, on the way down, and the rest thrown out past the edges and up. None hangs over the road,
  // and those on the sunny side hang low, or their shadows would lie on the floor like more holes.
  const R = random(47), core = (x, y, zz, r) => { const rot = [(R() - 0.5) * 50, R() * 90, (R() - 0.5) * 50]; parts.push({ pos: [x, y, zz], rot, group: [
    { shape: 'disc', r: r * 0.94, h: 0.92, seg: 26, mat: 'terracotta', kind: 'decor', ghost: true }, { shape: 'disc', r: r * 0.78, h: 0.42, seg: 9, pos: [0.1, -0.9, 0], mat: 'sandstone', kind: 'decor', ghost: true },
  ] }); };
  holes.forEach(([x, zz, r], i) => { if (i % 3 === 1) core(x + (R() - 0.5) * 2, -5 - R() * 5, zz + (R() - 0.5) * 2, r); });
  [[-17, 2.5, -14, 1.7], [-19.5, 6, -22, 1.8], [-17.5, 9.5, -31, 1.8], [-16, 3.6, -42, 1.7], [-22, 11, -40, 1.6], [17.5, -2.2, -14, 1.75], [18.5, -4.5, -27, 1.8], [22, -3, -36, 1.7], [15.5, -3, -45, 1.6], [24, -5, -50, 1.6], [2, 9, E - 24, 1.5], [-2, 5, E - 33, 1.8], [-19, 7, E - 16, 1.8]].forEach((c) => core(...c));
  const web = rows.map((r) => [r.mid, 0, r.z]);
  const line = [...web, [-3, 0, E - 1.5], [-3.55, 0, E - 7.4], [-4.65, 0, E - 13.4], [-6.55, 0, E - 19.4], [-10.4, 0, E - 24.5]];
  return {
    parts, start: { pos: [0, 0.5, 3.4], yaw: 0 }, time: 28, killY: -11,
    feathers: [trail([[0, 0, -2], ...line.slice(0, -1)], 26), { bunch: [13, 0.75, E - 18.6] }, { bunch: [16.4, 0.75, E - 24.6] }],
    goals: [{ pos: [-11.1, 0, E - 28.4], yaw: 0 }],
    route: [...line.map((p) => add(p, [0, 0.5, 0])), [-11.1, 0.5, E - 29.4]],
  };
}

export default centred({ id: 'swallow-holes', ...swallowHoles() });
