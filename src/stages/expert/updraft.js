// Columns of rising air between towers. They kick at the foot and only hold you up above that, so a ride always ends
// bobbing about a metre over the next floor. First from a grate, then from a running leap, then a long glide down.
import { polar, beam, root, dock, pad, ang, rise } from './kit.js';

function updraught() {
  const T = [[0, 0, 0], [0, 7, -17], [17, 13.5, -24], [17, 20, -42]], END = [7.6, 13, -67.8], R = [4, 2.3, 1.9, 1.7];
  const tower = (c, r, h, docks = [], mat = 'marble') => [pad(c, r, docks, mat, { thick: 0.8 }), { shape: 'post', r: r * 0.55, r2: r * 0.86, h: h * 0.6, pos: [c[0], c[1] - 0.6 - h * 0.6, c[2]], mat: 'basalt', seg: 11 }, root(c[0], c[1] - h * 0.6, c[2], r * 0.56, h * 0.5)];
  const g1 = [0, 0, -8.4], glide = 20, PW = 0.95, out = [ang(T[1], T[2]), ang(T[3], END)]; // yaw of the last leg, width of the boards, where they point
  return {
    id: 'updraft', time: 26, start: { pos: [0, 0.6, 2], yaw: 0 }, killY: -9,
    parts: [
      tower(T[0], 4, 9, [[90, PW]], 'basalt'), beam(dock(T[0], 4, 90, PW), dock(g1, 3, 270, PW), PW, 'steel'), pad(g1, 3, [[270, PW]], 'steel', { thick: 0.4 }),
      tower(T[1], R[1], 16, [[out[0], PW]]), tower(T[2], R[2], 22), tower(T[3], R[3], 28, [[out[1], PW]]),
      // Boards that point the way to the next stop, and give a run at it.
      beam(dock(T[1], R[1], out[0], PW), polar(T[1], R[1] + 2.4, out[0]), PW, 'timber', { thick: 0.3 }), beam(dock(T[3], R[3], out[1], PW), polar(T[3], R[3] + 4, out[1]), PW, 'timber', { thick: 0.3 }), tower(END, 4.15, 14),
    ],
    zones: [
      rise(0, -9.4, 0.5, 8.5, 6.4, 8.4), rise(8.75, -20.6, 7.5, 7.8, 3.2, 12.8, -67.6), rise(17, -33.1, 14, 7.8, 3, 13.2),
      { type: 'wind', pos: [12.2, 15, -55.1], size: [3.2, 18, 18], yaw: glide, force: [0, 25, 0] },
    ].flat(),
    feathers: [
      { line: [[0, 1.5, -8.4], [0, 8, -8.4]], n: 5 }, { ring: { c: [0, 7.7, -17], r: 1.5, n: 6 } }, { line: [[5, 9.4, -19], [12, 15.4, -22]], n: 5 }, { ring: { c: [17, 14.2, -24], r: 1, n: 5 } },
      { line: [[17, 16, -29], [17, 22, -37]], n: 5 }, { line: [[15.6, 20.4, -46], [9.8, 15.2, -61.8]], n: 8 }, { ring: { c: [7.6, 13.7, -67.8], r: 3, n: 8 } }],
    goals: [{ pos: [6.5, 13, -70.8], yaw: glide }],
    route: [[0, 0.5, -8.4], [0, 9, -10], [0, 7.7, -14], [0, 7.5, -17], [3.5, 7.8, -18.4], [11, 15, -21.5], [14, 14.2, -22.8], [17, 14, -24], [17, 14.2, -27.2], [17, 21.8, -37], [17, 20.5, -40], [17, 20.5, -42], [16.2, 20.5, -44.2], [9.5, 13.9, -62.6], [7.6, 13.5, -67.8], [5.9, 13.5, -72.4]],
  };
}

export default updraught();
