// Broken rings turning against each other inside the wall of the storm. The bridges between them stand still; the
// wound in every ring does not. Go round with the ring, not over the edge of it. The eye is level, and quiet.
import { polar, arc, lift, box, disc, root, stack, sector } from './kit.js';

function eyewall() {
  const ring = [ // mid radius, width, height, period (+ = counter-clockwise), size of its wound
    { r: 27, w: 2.2, y: 0, T: 40, gap: 40 }, { r: 20.4, w: 1.95, y: -0.6, T: -33, gap: 50 }, { r: 14.4, w: 1.75, y: -1.2, T: 27, gap: 62 }, { r: 9, w: 1.5, y: -1.8, T: -20, gap: 76 }];
  const cross = [340, 275, 380, 290]; // where the fixed bridges are
  const eye = { r: 4.6, y: -2.4 }, outer = (i) => (i < 4 ? ring[i].r + ring[i].w / 2 : eye.r), inner = (i) => ring[i].r - ring[i].w / 2;
  const arcFloor = (q, a0, a1, n, mat) => [
    { shape: 'poly', outline: sector(q.r - q.w / 2, q.r + q.w / 2, a0, a1, Math.ceil((a1 - a0) / 3)), thick: 0.7, mat },
    // Rubble under the ring; it goes round with it.
    Array.from({ length: n }, (_, k, a = a0 + ((k + 0.5) * (a1 - a0)) / n) => root(...polar([0, 0, 0], q.r, a, -0.2), q.w * 0.42, 3 + ((k * 5) % 4) * 1.3, 'basalt', a))];
  // A kerb stands at the leading end of each ring: something to lean on, and low enough to see the wound over it.
  const stub = (q) => { const a = q.T > 0 ? 360 - q.gap / 2 - 26 / q.r : q.gap / 2 + 26 / q.r; return { ...box(...polar([0, 0, 0], q.r, a, 1), q.w - 0.02, 0.7, 1.6, 'basalt'), rot: [0, a, 0] }; };
  const parts = ring.map((q, i) => ({ id: `ring${i}`, pos: [0, q.y, 0], move: { type: 'spin', axis: 'y', period: q.T, phase: [0.2, 0.6, 0.2, 0.1][i] }, group: [
    arcFloor(q, q.gap / 2, 360 - q.gap / 2, 10 - i * 2, 'marble'), stub(q)] }));
  const bridges = ring.map((q, i) => { const r0 = outer(i + 1) + 0.25, r1 = inner(i) - 0.25, d = (1.5 / r1) * 180 / Math.PI, m = polar([0, 0, 0], (r0 + r1) / 2, cross[i], q.y - 0.3);
    return [{ shape: 'poly', pos: [0, q.y - 0.3, 0], outline: sector(r0, r1, cross[i] - d, cross[i] + d, 6), thick: 0.7, mat: 'steel' }, root(...m, 1.2, 6, 'basalt', i * 50)]; });
  // The wall: standing basalt in a spiral that climbs once round. Big sheaves run into each other, so it reads as one
  // broken cliff; smaller ones stand in front of the joins.
  const wall = Array.from({ length: 50 }, (_, i) => {
    const a = 262 - i * 7.05, top = 21 * (i / 49) - 4 + 2.2 * Math.sin(i * 2.1) + 1.8 * Math.sin(i * 0.83), big = polar([0, 0, 0], 46.5 + 1.2 * Math.sin(i * 1.3), a, top), foot = 7.5 + 4 * Math.sin(i * 1.7);
    return [stack(...big, 3.4 + 0.7 * Math.sin(i * 3.7), top + foot, i * 23),
      i % 3 ? stack(...polar([0, 0, 0], 43.2 + 0.7 * Math.sin(i * 2.9), a - 3.2, top - 1.6 - 1.4 * Math.sin(i * 1.1)), 1.9 + 0.35 * Math.sin(i), top + foot - 4, i * 31) : null,
      i % 4 === 1 && top + foot > 9.5 ? stack(...polar([0, 0, 0], 42, a + 0.6, top - 4.8), 1.45, top + foot - 9, i * 41) : null]; });
  const walk = (i, a0, a1) => arc([0, ring[i].y, 0], ring[i].r, a0, a1, 14);
  return {
    id: 'eyewall', time: 42, start: { pos: [0, 0.6, 34.5], yaw: 0 }, killY: -13,
    parts: [
      { shape: 'poly', pos: [0, 0, 0], outline: sector(outer(0) + 0.25, 37, 262, 278, 16), thick: 1, mat: 'marble' }, root(0, 0, 33, 3.6, 8),
      parts, bridges, disc(0, eye.y, 0, eye.r, 1, 'marble'), root(0, eye.y, 0, 4.3, 9), wall,
    ],
    zones: [{ type: 'wind', pos: [0, 0.5, 0], size: [60, 8, 60], force: [12, 0, 0], pulse: { period: 5, duty: 0.42 } }],
    feathers: [...ring.flatMap((q, i) => { const n = [14, 10, 8, 5][i], a = q.gap / 2 + 16; return Array.from({ length: n }, (_, k) => ({ at: polar([0, 0.7, 0], q.r, a + (k * (360 - 2 * a)) / (n - 1)), on: `ring${i}` })); }), { ring: { c: [0, eye.y + 0.7, 0], r: 2.6, n: 5 } }],
    goals: [{ pos: [0, eye.y, 0], yaw: 0 }],
    route: lift([[0, 0, 29], ...ring.flatMap((q, i) => walk(i, i ? cross[i - 1] : 270, cross[i])), polar([0, 0, 0], 4, cross[3], eye.y), [0, eye.y, 2], [0, eye.y, -2]]),
  };
}

export default eyewall();
