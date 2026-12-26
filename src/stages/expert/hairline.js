// The coping of a wall that has lost its building. One unbroken line, a little wider than the ball, through every kind of
// bend there is: long, short, hairpin, over a crest, side to side, square, and once round over its own head.
import { P, polar, centre, lift, trail, track, root, keel, meander } from './kit.js';

function hairline() {
  const W = 1.85, w = 0.54; // the line, and the thread that leaves it
  const legs = (at, h, w0, L) => meander(at, h, w0, L), end = (m) => P(m.points[m.points.length - 1]);
  const a = legs([-14, 0, 44], 60, 2.8, [{ len: 6, w: W }, { r: 15, turn: 52 }, { r: 9, turn: -118 }, { r: 6, turn: 146, drop: 0.4 }, { r: 3.6, turn: -180, drop: 0.2 },
    { len: 7, drop: -1.1 }, { len: 8, drop: 1.3 }, { r: 5, turn: 56 }, { r: 4.6, turn: -108 }, { r: 4.2, turn: 104 }, { r: 4.2, turn: -56 }, { len: 6 }]);
  // The square corner. Straight on, a thread goes on by itself.
  const b = legs(end(a), a.heading, W, [{ r: 0.9, turn: 90 }, { len: 7 }, { r: 0.9, turn: -90 }, { len: 5 }, { r: 7, turn: 385, drop: -6.2 }, { len: 6, drop: -0.3 }, { r: 8, turn: -70, drop: 0.5, w: 1.6 }, { len: 9, w: 1.5 }, { len: 3, w: 3.8 }, { len: 3.4 }]);
  const line = [...a.points, ...b.points.slice(1)], fork = polar(end(a), -0.6, a.heading);
  const c = legs([fork[0], fork[1] - 0.006, fork[2]], a.heading, w, [{ len: 6 }, { r: 5, turn: -75, drop: -0.5 }, { r: 3.6, turn: 120, drop: -0.7 }, { r: 3.4, turn: -95 }, { len: 6, drop: 0.6 }, { len: 2.6, w: 3.6 }, { len: 3 }]);
  const END = end(b), G = end(c), low = (pts, k, r, h) => { const p = centre(pts, 1)[k]; return root(p[0], p[1] - 0.9, p[2], r, h, 'basalt', k * 13); };
  const n = centre(line, 1).length - 1, m = centre(c.points, 1).length - 1;
  // Nothing hangs down where the line passes under itself.
  const all = centre(line, 1), clear = (k) => !all.some((q) => q[1] < all[k][1] - 2 && Math.hypot(q[0] - all[k][0], q[2] - all[k][2]) < 3.5);
  return {
    id: 'hairline', time: 56, start: { pos: [...polar([-14, 0.6, 44], 1.2, 60)], yaw: -30 }, killY: -10,
    parts: [
      track(line, W, 'marble', { thick: 0.5 }), keel(line, W, 'slate', 2.2)[0],
      track(c.points, w, 'steel', { thick: 0.45 }),
      Array.from({ length: 15 }, (_, i) => Math.round((n * (i + 0.4)) / 15)).filter(clear).map((k, i) => low(line, k, 0.62, 5 + ((i * 7) % 5) * 1.5)), low(line, 2, 1.2, 8), low(line, n - 3, 1.5, 10), low(c.points, m - 2, 1.3, 11),
    ],
    feathers: [trail(line, 26, { from: 0.06, to: 0.95 }), { bunch: lift([centre(c.points, 1)[Math.round(m * 0.55)]], 0.7)[0] }].flat(),
    goals: [{ pos: polar(END, -2, b.heading), yaw: b.heading - 90 }, { type: 'gale', skip: 1, pos: polar(G, -1.6, c.heading), yaw: c.heading - 90 }],
    route: lift(centre(line, 2)),
    galeRoute: lift([...centre(a.points, 2).slice(0, -1), ...centre(c.points, 2)]),
  };
}

export default hairline();
