// A clockmaker's model of everything, still going. Planets ride on arms, moons ride round the planets, and it is all in ratio:
// a moon going round four times to its planet's once stands still for a moment wherever it comes closest to the middle.
// That is where the ledges are. Dock, planet, moon, ledge, planet, moon, sun.
import { polar, arc, lift, sector, root, gearOutline, circle } from './kit.js';

function orrery() {
  const O = [0, 0, 0], gap = 0.25, dock = 270, ledge = 390, step = 0.05; // every floor on the way in lies a little lower than the last
  // R: orbit, r: planet, m: moon, T: seconds to a round, n: planets, k: how often its moon comes to rest in a round, t0: when a planet stands at `from`.
  const make = (q) => { const d = q.R / (q.k + 1), rel = 360 / q.T, start = q.from - q.t0 * rel; return { ...q, d, r: d - q.m - gap, start, tm: q.T / (q.k + 1),
    planet: (i, t) => start + (i * 360) / q.n + t * rel, moon: (a) => a + 180 + q.k * (a - q.from) }; };
  const A = make({ R: 26, m: 2.2, T: 40, n: 5, k: 3, from: dock, t0: 2.3, y: 0, mats: ['marble', 'copper', 'slate', 'marble', 'basalt'] });
  const B = make({ R: 11.4, m: 1.5, T: 16, n: 4, k: 2, from: ledge, t0: 1.2, y: -3 * step, mats: ['slate', 'marble', 'copper', 'marble'] });
  const moonAt = (q, a, y = q.y) => polar(polar([0, y, 0], q.R, a), q.d, q.moon(a));
  // Half a globe under every floor: the tops were always flat, to stand the little brass figures on.
  const globe = (r, y, mat) => ({ shape: 'lathe', pos: [0, y, 0], profile: Array.from({ length: 9 }, (_, i) => { const a = (i / 8) * (Math.PI / 2); return [r * Math.sin(a), -r * Math.cos(a) * 0.86]; }), thick: 0.08, seg: 36, mat, ghost: true, kind: 'decor' });
  const world = (r, mat, pos) => ({ pos, group: [{ shape: 'disc', r, h: 0.5, seg: 48, mat }, globe(r * 0.94, -0.42, mat === 'marble' ? 'marble' : mat), { shape: 'lathe', pos: [0, -0.2, 0], profile: [[r - 0.12, 0], [r + 0.07, 0]], thick: 0.16, seg: 48, mat: 'brass', ghost: true, kind: 'decor' }] });
  const bar = (r0, r1, y, w, h, mat) => ({ shape: 'box', pos: [(r0 + r1) / 2, y, 0], size: [r1 - r0, h, w], mat, ghost: true, kind: 'decor' });
  const pin = (x, y, h, r, mat = 'brass') => ({ shape: 'post', pos: [x, y - h, 0], r, h, seg: 14, mat, ghost: true, kind: 'decor' });
  // A low rail round the front of the big planets: something to lean on while you are carried along.
  const rail = (q) => ({ shape: 'track', pos: [q.R, 0, 0], points: arc([0, 0.32, 0], q.r - 0.16, 28, 126, 16), width: 0.2, thick: 0.5, mat: 'brass' });
  const system = (id, q, deep) => {
    const under = -0.5 - q.r * 0.8 - 0.4, ring = Array.from({ length: 96 }, (_, i) => { const p = polar(O, q.R, (i * 360) / 96); return [p[0], 0, p[2]]; });
    return [
      { id, pos: [0, q.y, 0], rot: [0, q.start, 0], move: { type: 'spin', axis: 'y', period: q.T }, group: [
        Array.from({ length: q.n }, (_, i) => ({ pos: [0, 0, 0], rot: [0, (i * 360) / q.n, 0], group: [world(q.r, q.mats[i], [q.R, 0, 0]), id === 'A' ? rail(q) : null, bar(1.2, q.R, under - deep, 0.3, 0.34, 'brass'), pin(q.R, -0.4, -under + deep, 0.17), pin(q.R, under - deep + 0.5, 1.1, 0.34)] })),
        { shape: 'poly', pos: [0, under - deep - 0.45, 0], outline: gearOutline(Math.round(q.R * 1.2), 1.1, 0, { depth: 0.5 }), holes: [circle(q.R * 0.13)], thick: 0.35, mat: id === 'A' ? 'copper' : 'steel', ghost: true, kind: 'decor' }] },
      Array.from({ length: q.n }, (_, i) => { const a = q.planet(i, 0); return { id: `${id}${i}`, pos: [0, q.y - step, 0], rot: [0, q.moon(a), 0], move: [{ type: 'path', closed: true, pts: ring, period: q.T, phase: a / 360 }, { type: 'spin', axis: 'y', period: q.tm }], group: [
        world(q.m, i % 2 ? 'steel' : 'marble', [q.d, 0, 0]), bar(0, q.d, under + 0.35, 0.2, 0.22, 'steel'), pin(q.d, -0.4, -under - 0.35, 0.12, 'steel'), { shape: 'disc', pos: [0, under + 0.38, 0], r: 0.5, h: 0.3, seg: 20, mat: 'steel', ghost: true, kind: 'decor' }] }; }),
      // The orbit itself, a brass hoop: it shows where they will come from.
      { shape: 'lathe', pos: [0, q.y + under - deep + 0.12, 0], profile: [[q.R - 0.1, 0], [q.R + 0.1, 0]], thick: 0.14, seg: 128, mat: 'brass', ghost: true, kind: 'decor' }];
  };
  const edge = A.R + A.r + gap, home = [0, step, edge + 3.6], rl = A.R - A.d - A.m - gap - (B.R + B.r + gap), L = polar([0, -2 * step, 0], B.R + B.r + gap + rl / 2, ledge), sun = B.R - B.d - B.m - gap;
  const far = A.R + A.d + A.m + gap, G = 330; // outside, a moon goes by at twice the pace of its planet
  const ride = Array.from({ length: 9 }, (_, i) => polar(O, A.R + (i < 2 ? 0.8 : 0), dock + 2 + i * 11.4)), moon = Array.from({ length: 9 }, (_, i) => moonAt(A, 374 + (i * 16) / 8, -step));
  const early = Array.from({ length: 9 }, (_, i) => moonAt(A, 297 + (i * 33) / 8, -step));
  return {
    id: 'orrery', time: 45, start: { pos: [0, step + 0.6, edge + 5], yaw: 0 }, killY: -13,
    parts: [
      { shape: 'poly', pos: [0, step, 0], outline: sector(edge, edge + 7, 263, 277), thick: 0.9, mat: 'basalt' }, root(...home, 2.8, 8),
      system('A', A, 1.1), system('B', B, 0.2),
      { shape: 'disc', pos: L, r: rl / 2, h: 0.6, seg: 40, mat: 'marble' }, root(...L, rl * 0.42, 6),
      { shape: 'disc', pos: [0, -5 * step, 0], r: sun, h: 0.7, mat: 'marble' }, { shape: 'lathe', pos: [0, -5 * step - 0.18, 0], profile: [[sun - 0.2, 0], [sun + 0.1, 0]], thick: 0.4, seg: 72, mat: 'brass', ghost: true, kind: 'decor' }, globe(sun * 0.93, -0.8, 'brass'),
      { shape: 'post', pos: [0, -34, 0], r: 0.55, r2: 0.8, h: 30, mat: 'brass', ghost: true, kind: 'decor' },
      { shape: 'poly', pos: [0, -2 * step, 0], outline: sector(far, far + 3.4, G - 3, G + 7.5), thick: 0.7, mat: 'marble' }, root(...polar([0, -0.1, 0], far + 1.7, G + 2), 1.9, 8),
    ],
    feathers: [
      [0, 1, 2, 3, 4].map((i) => { const c = polar(O, A.R, i * 72); return { ring: { c: [c[0], 0.7, c[2]], r: 2.1, n: i % 2 ? 3 : 2 }, on: 'A' }; }), [0, 1, 2, 3, 4].map((i) => ({ at: [A.d, 0.7, 0], on: `A${i}` })),
      [0, 1, 2, 3].map((i) => { const c = polar(O, B.R, i * 90); return { at: [c[0], 0.7, c[2]], on: 'B' }; }), { ring: { c: [0, 0.45, 0], r: sun - 1.1, n: 6 } }].flat(),
    goals: [{ pos: [0, -5 * step, 0], yaw: ledge - 270 }, { type: 'gale', skip: 1, pos: polar([0, -2 * step, 0], far + 1.7, G + 4.4), yaw: G + 4.4 }],
    route: lift([[0, 0, edge], ...ride, ...moon, L, polar([0, B.y, 0], B.R, ledge), polar([0, B.y, 0], B.R - B.d, ledge), polar([0, -0.25, 0], sun, ledge), [0, -0.25, 0], polar([0, -0.25, 0], -2.5, ledge)]),
    galeRoute: lift([[0, 0, edge], ...ride.slice(0, 3), ...early, polar([0, -0.1, 0], far + 1.2, G + 1.5), polar([0, -0.1, 0], far + 1.7, G + 6.5)]),
  };
}

export default orrery();
