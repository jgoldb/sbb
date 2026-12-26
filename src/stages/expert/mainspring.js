// Inside the barrel of a clock. The floor is a coil of brass and stands still; the spring is a coil of steel and does not. It never
// turns over, it is carried round in a small circle, so the way between the two is wide on one side and shut on the other, and
// the wide part runs in along the coil to the arbor. Keep up with it.
import { polar, centre, lift, trail, track, disc, root, pad, gearOutline, circle } from './kit.js';

function mainspring() {
  const R0 = 15.6, pitch = 4.5, W = 2.0, T = 8.3, e = 1.3, thick = 0.3; // outer radius of the coil, its pitch, width of the floor, seconds a round, throw of the spring
  const from = 270, last = from + ((R0 - 6.3) / pitch) * 360, face = -1.2; // face: where the steel stands on average, from the outer edge of the floor
  const r = (a) => R0 - (pitch * (a - from)) / 360, coil = (a0, a1, off, y) => { const n = Math.ceil((a1 - a0) / 9); return Array.from({ length: n + 1 }, (_, i) => { const a = a0 + ((a1 - a0) * i) / n; return polar([0, y, 0], r(a) + off, a); }); };
  const open = 255; // bearing of the wide part when the clock starts
  const floor = [[-9.5, 0, R0], [-6, 0, R0], [-3, 0, R0], ...coil(from, last, 0, 0)], lead = coil(last + 9, last + 80, 0, 0).map((p, i, l) => { const a = last + 9 + (71 * i) / (l.length - 1), k = r(last) - ((r(last) - 3.2) * (i + 1)) / l.length; return polar([0, 0, 0], k, a); });
  const road = [...floor, ...lead], side = -(W / 2 + face + thick / 2);
  // The free end of the spring is bent well in from the edge, so nobody starts on the wrong side of it.
  const steel = [polar([0, 1.2, 0], r(from) + side - 1.6, from - 3), polar([0, 1.2, 0], r(from) + side - 1.2, from + 4), polar([0, 1.2, 0], r(from) + side - 0.45, from + 13), ...coil(from + 24, last - 4, side, 1.2)];
  const spokes = [0, 1, 2, 3, 4].map((i) => ({ rot: [0, i * 72 + 20, 0], group: [{ shape: 'box', pos: [9.6, -1.25, 0], size: [17.6, 0.5, 0.45], mat: 'iron', ghost: true, kind: 'decor' }] }));
  const home = [-12.8, 0, R0];
  return {
    id: 'mainspring', time: 44, start: { pos: [home[0] - 1.6, 0.6, home[2]], yaw: -90 }, killY: -11,
    parts: [
      pad(home, 3.5, [[0, W]], 'basalt', { chip: 0.2 }), root(...home, 3.2, 9),
      track(road, W, 'brass', { thick: 0.55 }), disc(0, -0.006, 0, 5.4, 0.9, 'marble'), disc(0, -0.9, 0, 4.4, 1.4, 'brass'), { shape: 'post', pos: [0, -26, 0], r: 1, r2: 1.5, h: 24, mat: 'steel', ghost: true, kind: 'decor' },
      { id: 'spring', move: { type: 'path', closed: true, period: T, phase: (open + 180) / 360, pts: Array.from({ length: 60 }, (_, i) => polar([0, 0, 0], e, i * 6)) }, group: [{ shape: 'track', points: steel, width: thick, thick: 1.16, mat: 'steel' }] },
      spokes,
      // The great wheel the barrel drives, well under everything.
      { id: 'wheel', pos: [0, -4.2, 0], move: { type: 'spin', axis: 'y', period: 60 }, group: [{ shape: 'poly', outline: gearOutline(44, 3, 0), holes: [circle(17.4, 72)], thick: 0.8, mat: 'copper', ghost: true, kind: 'decor' }, [0, 1, 2, 3, 4, 5].map((i) => ({ rot: [0, i * 60, 0], group: [{ shape: 'box', pos: [9.4, -0.1, 0], size: [17, 0.5, 1], mat: 'copper', ghost: true, kind: 'decor' }] }))] },
    ],
    feathers: [trail(floor, 26, { from: 0.1, to: 0.98 }), { ring: { c: [0, 0.7, 0], r: 3.4, n: 6 } }].flat(),
    goals: [{ pos: [0, -0.006, 0], yaw: last + 58 + 90 }],
    route: lift([...centre(floor, 2.5), ...lead.slice(0, 5), polar([0, 0, 0], 3.2, last + 58), [0, 0, 0], polar([0, 0, 0], -2.6, last + 58)]),
  };
}

export default mainspring();
