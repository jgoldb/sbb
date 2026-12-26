// A half-pipe strung like a harp. The wind plays across it, first to one side, then to the other; the feathers are high on
// the lee walls. Roll up one side, let it throw you to the other, and go higher every time.
import { rod, root } from '../expert/kit.js';

const make = () => {
  const R = 6, L = 66, RAD = Math.PI / 180, decor = { kind: 'decor' };
  // Centre line: bowed like the back of a harp, falling a little all the way.
  const mid = (s) => [7 * Math.sin((s / L) * Math.PI) - 1, -0.03 * s, 4 - s], head = (s) => { const a = mid(s - 0.5), b = mid(s + 0.5), l = Math.hypot(b[0] - a[0], b[2] - a[2]); return [(b[0] - a[0]) / l, (b[2] - a[2]) / l]; };
  /** On the pipe, s along it, q degrees up the wall (right is positive), h off the skin. */
  const at = (s, q, h = 0.7) => { const c = mid(s), [x, z] = head(s), d = (R - h) * Math.sin(q * RAD); return [c[0] - z * d, c[1] + R - (R - h) * Math.cos(q * RAD), c[2] + x * d]; };
  const line = (a, b, step) => { const n = Math.max(1, Math.round((b - a) / step)); return Array.from({ length: n + 1 }, (_, i) => mid(a + ((b - a) * i) / n)); };
  const pipe = (a, b, arc, mat, more = {}) => ({ shape: 'pipe', smooth: false, points: line(a, b, 2.1), radius: R, arc, seg: Math.round(arc / 7.5), thick: 0.4, mat, ...more });
  const hoop = (s, arc) => ({ shape: 'pipe', smooth: false, points: [mid(s - 0.24), mid(s + 0.24)].map((p) => [p[0], p[1] - 0.36, p[2]]), radius: R + 0.36, arc, seg: 26, thick: 0.3, mat: 'timber', ghost: true, ...decor });
  // The wind stands across the pipe in broad bars: side 1 blows to the right wall, -1 to the left.
  const gust = (s, side, more = {}) => { const c = mid(s), [x, z] = head(s), f = 10.5 * side; return { type: 'wind', pos: [c[0], c[1] + 4.2, c[2]], size: [2 * R + 1, 8.4, 8], yaw: Math.atan2(-x, -z) / RAD, force: [-z * f, 0, x * f], ...more }; };
  const bars = [[13, 1], [23, -1], [33, 1], [43, -1], [53, 1]];
  // The neck of the harp stands along the left rim, and the strings run up to it.
  const neck = (s) => { const p = at(s, -90, -1.2), k = s / L; return [p[0], p[1] + 9.5 - 5.5 * k + 2.2 * Math.sin(k * 9.4), p[2]]; };
  return {
    id: 'wind-harp', bonus: true, time: 30, start: { pos: [mid(6)[0], mid(6)[1] + 0.5, mid(6)[2]], yaw: Math.atan2(-head(6)[0], -head(6)[1]) / RAD }, killY: -14,
    parts: [
      pipe(0, 18, 176, 'timber'), pipe(18, 38, 186, 'copper'), pipe(38, 52, 176, 'timber'), pipe(52, L, 166, 'copper'),
      // Sounding boards close both ends.
      [[-0.45, 5.2], [L + 0.45, 7.6]].map(([s, h]) => { const c = mid(s), [x, z] = head(s); return { shape: 'box', pos: [c[0], c[1] + h, c[2]], rot: [0, Math.atan2(-x, -z) / RAD, 0], size: [2 * R + 1.4, h + 1.2, 0.9], mat: 'timber' }; }),
      [1, 9, 18, 28, 38, 45, 52, 59, L - 1].map((s) => hoop(s, 182)),
      [5, 25, 45, 61].map((s, i) => { const c = mid(s); return root(c[0], c[1] - 0.75, c[2], 2.6, [9, 11, 8, 10][i], 'basalt', i * 40); }),
      Array.from({ length: 11 }, (_, i) => rod(neck(1 + i * 6.4), neck(1 + (i + 1) * 6.4 - 0.05), 0.3, 'timber', { ghost: true })).slice(0, 10),
      rod(at(0.6, -90, -1.2), neck(1), 0.42, 'timber', { ghost: true }), rod(at(64.6, -90, -1.2), neck(65), 0.3, 'timber', { ghost: true }),
      Array.from({ length: 24 }, (_, i) => { const s = 4 + i * 2.5; return i === 9 || i === 16 ? null : rod(at(s + 1.2, -90, -0.35), neck(s), 0.035, i % 5 === 2 ? 'copper' : 'brass', { ghost: true, seg: 8, ...decor }); }),
    ],
    feathers: [
      ...bars.flatMap(([s, d], i) => [{ at: at(s - 2, d * 30) }, { at: at(s, d * (i ? 52 : 42)) }, { at: at(s + 2, d * (i ? 66 : 52)) }, i % 2 ? { bunch: at(s + 0.6, d * 84, 0.8) } : []].flat()),
      ...bars.slice(0, 4).map(([s]) => ({ at: at(s + 5, 0) })), { at: at(61, 40) }, { bunch: at(62.5, -76, 0.8) }, { bunch: at(62.5, 76, 0.8) },
    ],
    zones: [...bars.map(([s, d]) => gust(s, d)), ...[1, -1].map((d, i) => gust(61.6, d, { pulse: { period: 5, duty: 0.46, phase: i / 2 } }))], goals: [], route: [mid(9.5), mid(60)].map((p) => [p[0], p[1] + 0.5, p[2]]),
  };
};

export default make();
