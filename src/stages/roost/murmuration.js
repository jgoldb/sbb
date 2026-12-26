// The feathers are still flying. Flocks of them wheel over a broken floor, always on the same rounds: do not chase, head them
// off. Two old birds fly alone, fast, round the outside.
import { root, slab, polar, track } from '../expert/kit.js';

const make = () => {
  const N = 5, gone = [16], X = [-17, -8.8, -3.4, 3.2, 10.4, 17], Z = [17, 9.6, 3.4, -2.8, -10.2, -17], O = [0, 0, 0];
  const mats = ['slate', 'basalt', 'basalt', 'slate', 'basalt', 'marble', 'basalt'];
  const col = (i) => i % N, row = (i) => Math.floor(i / N), at = (i) => [(X[col(i)] + X[col(i) + 1]) / 2, 0, (Z[row(i)] + Z[row(i) + 1]) / 2], wide = (i) => X[col(i) + 1] - X[col(i)], deep = (i) => Z[row(i)] - Z[row(i) + 1];
  // A round: an ellipse, or a figure of eight. cx, cz middle; a, b half axes; turn its heading; T seconds for one round. The birds lift where there is no floor under them.
  const over = (x, z) => { const i = X.findIndex((v, k) => x >= v && x < X[k + 1]), j = Z.findIndex((v, k) => z <= v && z > Z[k + 1]); return i >= 0 && j >= 0 && !gone.includes(j * N + i); };
  const round = ({ cx, cz, a, b, turn = 0, T, eight = false, dir = 1 }) => {
    const c = Math.cos((turn * Math.PI) / 180), s = Math.sin((turn * Math.PI) / 180), n = 40;
    const flat = Array.from({ length: n }, (_, k) => { const t = (dir * k * 2 * Math.PI) / n, u = a * Math.cos(t), v = eight ? b * Math.sin(2 * t) : b * Math.sin(t); return [cx + u * c - v * s, cz + u * s + v * c]; });
    const up = flat.map(([x, z]) => (over(x, z) ? 0 : 1)), y = (k) => { let q = 0; for (let d = -2; d <= 2; d++) q += up[(k + d + n) % n]; return q / 5; };
    return { type: 'path', closed: true, period: T, pts: flat.map(([x, z], k) => [x, 0.75 + 0.9 * y(k) * up[k], z]) };
  };
  // Each flock carries a few wisps of straw round with it.
  const flock = (id, way, birds, r = 1.35) => ({ id, pos: O, move: [{ ...round(way), phase: way.at ?? 0 }, { type: 'spin', axis: 'y', period: 7 * (way.dir ?? 1) }], group: Array.from({ length: 3 }, (_, k) => {
    const p = (t, h) => polar(O, r * (0.35 + 0.16 * k), k * 120 + t, h); return track([p(0, 0), p(28, 0.1 + 0.04 * k), p(60, 0.02)], 0.035, 'rope', { thick: 0.03, ghost: true, kind: 'decor' }); }), birds, r });
  const flocks = [
    flock('f1', { cx: 0, cz: 5.5, a: 7, b: 3.6, T: 7.5 }, 7), flock('f2', { cx: -6.5, cz: -1, a: 8, b: 4, turn: 80, T: 8.5, dir: -1, at: 0.3 }, 7), flock('f3', { cx: 7, cz: -1.5, a: 8, b: 4, turn: 100, T: 8, at: 0.6 }, 7),
    flock('f4', { cx: 0, cz: -9, a: 11, b: 3.6, T: 11, eight: true, at: 0.1 }, 7), flock('f5', { cx: 0, cz: 0, a: 12, b: 4.2, turn: 45, T: 12, eight: true, at: 0.5 }, 7),
  ];
  const old = [['o1', { cx: 0, cz: 0, a: 14.6, b: 14.2, T: 13, at: 0.2 }], ['o2', { cx: 0, cz: 0, a: 15, b: 9.4, turn: 90, T: 11, dir: -1, at: 0.7 }]].map(([id, w]) => flock(id, w, 0, 1.1));
  return {
    id: 'murmuration', bonus: true, time: 34, start: { pos: [0, 0.5, 12.2], yaw: 0 }, killY: -10,
    parts: [
      Array.from({ length: N * N }, (_, i) => gone.includes(i) ? null : [{ shape: 'poly', outline: slab(wide(i) - 0.16, deep(i) - 0.16, i), pos: at(i), rot: [0, (i % 2) * 180, 0], thick: 0.7, mat: mats[(i * 3 + Math.floor(i / N)) % mats.length] }, i % 2 ? root(...at(i), 2.7, 6 + ((i * 7) % 5), 'basalt', i * 37) : null]),
      // What stands of the parapet.
      [[-11, 16.75, 11.4], [9.6, 16.75, 14], [-8.4, -16.75, 16], [9.6, -16.75, 13]].map(([x, z, w]) => ({ shape: 'box', pos: [x, 0.62, z], size: [w, 1, 0.42], mat: 'basalt' })), [[-16.75, 7.4, 14], [-16.75, -9, 13], [16.75, 9, 13], [16.75, -7.6, 15]].map(([x, z, d]) => ({ shape: 'box', pos: [x, 0.62, z], size: [0.42, 1, d], mat: 'basalt' })),
      // The hall's columns, those that did not go down.
      [[-10.8, 6.8, 5.2], [-7.3, 1.2, 1.9], [12.6, 3.4, 3.4], [1.2, -5.6, 6], [-14, -8, 2.6], [12.8, -14, 4.6], [0, -12.4, 1.5], [-1.2, 6.4, 1.1]].map(([x, z, h], i) => ({ shape: 'post', pos: [x, -0.1, z], rot: [0, i * 31, 0], r: 0.62, r2: 0.56, h, seg: 20, mat: 'marble' })),
      flocks.map(({ birds, r, ...f }) => f), old.map(({ birds, r, ...f }) => f),
    ],
    feathers: [...flocks.flatMap((f) => Array.from({ length: f.birds }, (_, k) => ({ at: k ? polar(O, k % 2 ? f.r : f.r * 0.75, k * 60, 0) : [0, 0, 0], on: f.id }))), ...old.map((f) => ({ bunch: [0, 0.05, 0], on: f.id }))],
    goals: [], route: [[0, 0.5, 8]],
  };
};

export default make();
