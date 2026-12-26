// Helpers shared by the roosts. Angles as in ../beginner/kit.js: x = cos, z = sin, so 90 is behind the starting view.
import { polar, rnd } from '../beginner/kit.js';

/** Feathers on an arc round (cx, cz), `y` = floor height there. n of them from a0 to a1; a full circle does not double the seam. */
export const arcFeathers = (cx, cz, r, a0, a1, n, y, more = {}) => {
  const full = Math.abs(a1 - a0) >= 359.9, d = full ? n : Math.max(1, n - 1);
  return Array.from({ length: n }, (_, i) => ({ at: polar(cx, cz, r, a0 + ((a1 - a0) * i) / d, y + 0.7), ...more }));
};

/** Stand of dead reeds (drawn only): straw stems bowed the way the gale went, every third with its seed head. */
export function reeds([x, y, z], spread, n, h, seed = 1, bow = 0.9) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const k = seed * 31 + i, p = polar(x, z, spread * Math.sqrt(rnd(k + 0.3)), rnd(k) * 360, y), l = h * (0.55 + 0.6 * rnd(k + 0.6)), b = bow * (0.4 + 0.9 * rnd(k + 0.1)), c = 0.5 * (rnd(k + 0.8) - 0.5);
    const at = (t) => [p[0] + (b * 0.75 + c) * t * t, p[1] + l * t, p[2] + (b * 0.66 - c) * t * t], w = 0.05 + 0.03 * rnd(k + 0.9);
    out.push({ shape: 'track', smooth: false, mat: 'timber', width: w, thick: w, points: [at(0), at(0.4), at(0.75), at(1)], ghost: true, kind: 'decor' });
    if (i % 3 === 0) out.push({ shape: 'track', smooth: false, mat: 'rope', width: 0.15, thick: 0.15, points: [at(0.93), at(1.02)], ghost: true, kind: 'decor' });
  }
  return out;
}
