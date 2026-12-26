// The inside of a great chimney, with most of the brick gone and all of the draught still in it. The middle of the shaft
// carries you up; everywhere else you sink, slowly, from ledge to ledge. Step in and out of the draught as you please.
import { polar, root, sector, track, disc } from '../expert/kit.js';

const make = () => {
  const O = [0, 0, 0], R = 7, TOP = 24, N = 8, TURN = 112, decor = { kind: 'decor' };
  const step = (i) => ({ a: 270 - i * TURN, y: TOP - (i * (TOP - 5.4)) / (N - 1) }), way = (k) => ({ a: 270 - k * TURN, y: TOP - (k * (TOP - 5.4)) / (N - 1) });
  const hoop = (y, r, a0, a1, w = 0.34) => track(Array.from({ length: 41 }, (_, i) => polar(O, r, a0 + ((a1 - a0) * i) / 40, y)), 0.2, 'iron', { thick: w, ghost: true, ...decor });
  // Brick that still stands: tall staves of it, broken off at different heights, on the side away from the start.
  const brick = Array.from({ length: 13 }, (_, i) => { const a = -12 + i * 17, y0 = [9, 3, -3, -3, -3, -3, -3, -3, -3, -3, -1, 5, 12][i], y1 = [15, 19, 22, 27.5, 26.2, 29, 28.4, 27, 28.6, 25, 23.4, 20, 17][i]; return { shape: 'box', pos: polar(O, R + 0.75, a, y1), rot: [0, a, 0], size: [0.8, y1 - y0, 2.24], mat: 'terracotta' }; });
  const lean = Array.from({ length: 8 }, (_, i) => { const a = i * 45, c = polar(O, 1, a); return { type: 'wind', pos: polar(O, R + 0.3, a, 13), size: [2.6, 36, 6.2], yaw: a, force: [-c[0] * 15, 0, -c[2] * 15] }; });
  return {
    id: 'chimney', bonus: true, time: 36, start: { pos: polar(O, 5.6, -90, TOP + 0.5), yaw: 0 }, killY: -12,
    parts: [
      Array.from({ length: N }, (_, i) => { const { a, y } = step(i); return [{ shape: 'poly', outline: sector(3.1, R + 0.2, a - 27, a + 27, 10), pos: [0, y, 0], thick: 0.45, mat: i % 3 === 1 ? 'iron' : 'basalt' }, track([polar(O, R, a, y - 2.6), polar(O, 4, a, y - 0.45)], 0.26, 'iron', { thick: 0.26, smooth: false, ghost: true })]; }),
      brick, [-1, 5.2, 11.4, 17.6, 23.8].map((y, i) => hoop(y, R + 0.32, 0, 360)), [215, 240, 262, 278, 300, 325].map((a, i) => track([polar(O, R + 0.45, a, -3), polar(O, R + 0.45, a, [25, 19, 26.4, 26.8, 22, 24.4][i])], 0.16, 'iron', { thick: 0.16, smooth: false, ghost: true, ...decor })),
      // The hearth: soot, and the grate the draught comes through.
      { shape: 'lathe', profile: [[2.3, 0], [3.6, 0.16], [5.2, 0.75], [6.4, 1.5], [R + 0.4, 2.5]], thick: 0.6, seg: 60, mat: 'basalt' }, disc(0, -0.006, 0, 2.35, 0.4, 'iron'), root(0, -0.6, 0, 6.6, 11),
      // A bracket outside the shaft, for the sweep.
      { shape: 'box', pos: polar(O, 9.4, 270 - 3.5 * TURN, 12.4), rot: [0, 270 - 3.5 * TURN, 0], size: [4.4, 0.35, 1.7], mat: 'timber' },
    ],
    feathers: [
      Array.from({ length: N }, (_, i) => { const { a, y } = step(i); return [-14, 14].map((d) => (i ? { at: polar(O, 5, a + d, y + 0.7) } : { at: polar(O, 4.2, a + d, y + 0.7) })); }), Array.from({ length: N - 1 }, (_, i) => { const { a, y } = way(i + 0.5); return { at: polar(O, 4.4, a, y + 0.7) }; }),
      [5, 10, 15, 20].map((y) => ({ at: [0, y, 0] })), { bunch: [0, TOP + 5, 0] }, { bunch: polar(O, 10.8, 270 - 3.5 * TURN, 13.15) }, { bunch: polar(O, 0, 0, 0.8) },
    ].flat(3),
    zones: [
      { type: 'wind', pos: [0, 13, 0], size: [2 * R + 1, 36, 2 * R + 1], yaw: 0, force: [0, 21, 0] },
      { type: 'wind', pos: [0, 2.5, 0], size: [4.2, 7, 4.2], yaw: 45, force: [0, 20, 0] }, { type: 'wind', pos: [0, 15.5, 0], size: [4.2, 19, 4.2], yaw: 45, force: [0, 11.6, 0] }, ...lean,
    ],
    goals: [], route: [polar(O, 4, -90, TOP + 0.5)],
  };
};

export default make();
