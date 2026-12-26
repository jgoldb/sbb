// The stair of a lighthouse with the lighthouse blown off it: down and round the core, three flights. Every tread leans out,
// each flight more than the last, and steeper, so you arrive at the bottom faster than you meant to. The first flight
// is still built into the core; after that there is a gap, and nothing on either side to lean on. Two landings to get your breath.
import { polar, lift, sector, box, disc, root, rod } from './kit.js';

const RAD = Math.PI / 180, deco = { ghost: true, kind: 'decor' };

function spiralStair() {
  const top = 21, R = 6.3, core = 2.5, parts = [], line = [], marks = [];
  let a = 0, y = top;
  /** Q = the middle of the treads. n treads of da degrees; lean = degrees outwards, w = width, step = drop from one to the next, gone = treads that fell. */
  const flight = (n, da, step, lean, w, gone = [], Q = R) => {
    for (let i = 0; i < n; i++) {
      const m = a + da / 2, half = (r) => r * Math.tan((da / 2) * RAD), r0 = Q - w / 2, r1 = Q + w / 2, sink = 0.03; // the back of a tread runs in under the one above it
      if (!gone.includes(i)) {
        parts.push({ shape: 'poly', outline: [[-w / 2, half(r0) + sink], [w / 2, half(r1) + sink], [w / 2, -half(r1)], [-w / 2, -half(r0)]], thick: 0.24, pos: polar([0, y, 0], Q, m), rot: [0, m, -lean], mat: 'marble' });
        // Iron brackets carry it from the core.
        if (i % 2) parts.push(rod(polar([0, y - 1.35, 0], core - 0.1, m), polar([0, y - 0.34, 0], R - 0.3, m), 0.07, 'iron', { ...deco, seg: 8 }), rod(polar([0, y - 0.2, 0], core - 0.1, m), polar([0, y - 0.38, 0], R + 0.4, m), 0.06, 'iron', { ...deco, seg: 8 }));
      }
      line.push(polar([0, y, 0], Math.min(R, Q + 0.5), m)); marks.push([m, y, w]); a += da; y -= step;
    }
  };
  /** Level floor, built into the core, with a stub of the old wall behind it. */
  const landing = (da, w0, w1) => {
    parts.push({ shape: 'poly', pos: [0, y, 0], outline: sector(core - 0.15, R + w1, a - 1, a + da, 10), thick: 0.6, mat: 'marble' }, root(...polar([0, y - 0.1, 0], R, a + da / 2), 1.5, 3.4, 'basalt', a),
      { shape: 'poly', pos: [0, y + 0.55, 0], outline: sector(R + w1 - 0.02, R + w1 + 0.45, a + 3, a + da - 6, 8), thick: 1.5, mat: 'marble' });
    for (let k = 1; k <= 3; k++) line.push(polar([0, y, 0], R, a + (da * k) / 4)); a += da; y -= w0;
  };
  landing(52, 0.16, 1.7); const a0 = 20;
  flight(27, 11.5, 0.18, 5, 5.1, [], 4.95); landing(44, 0.18, 1.5); const y1 = y;
  flight(26, 11.5, 0.2, 4, 2.9); landing(44, 0.2, 1.5); const y2 = y;
  flight(27, 11.5, 0.23, 6, 2.7, [16]);
  const foot = polar([0, y, 0], R, a), out = a + 90, tongue = polar(foot, 7.5, out, y - 0.9), END = polar(tongue, 3.4, out, y - 0.95);
  // The core: drums of the old newel, some shaken loose, and the weight-shaft that ran down the middle.
  const drums = []; for (let k = 0, h = top + 1.2; h > y - 3; k++) { const d = [2.4, 1.7, 2.9, 2.1][k % 4], bite = k % 5 === 3; drums.push({ shape: 'post', r: bite ? core * 0.66 : core, h: d - 0.02, pos: [bite ? 0.3 : 0.05 * Math.sin(k * 3), h - d, 0.05 * Math.cos(k * 2)], rot: [0, k * 37, 0], mat: 'marble', seg: 24 }); h -= d; }
  // Pieces of the tower wall, still in the air where they were let go.
  const wall = [[70, top + 2, 34, 3.4], [128, top - 3.5, 26, 2.6], [200, top + 1, 30, 4.2], [265, top - 8, 38, 3.2], [310, top - 1, 22, 2.8], [20, top - 11, 30, 3.6], [150, top - 14, 34, 3], [235, top - 17, 24, 2.4]].map(([w, h, s, t], i) => ({ pos: [0, h, 0], rot: [i % 2 ? 4 : -3, 0, i % 3 ? 3 : -5], group: [{ shape: 'poly', outline: sector(11.4, 12.2, w - s / 2, w + s / 2, 8), thick: t, mat: 'marble', ...deco }] }));
  return {
    id: 'spiral-stair', time: 38, start: { pos: polar([0, top + 0.6, 0], R, a0 - 12), yaw: a0 - 12 }, killY: y - 8,
    parts: [
      parts, drums, wall,
      // The lamp, dark, on top of the core.
      disc(0, top + 1.5, 0, core + 0.5, 0.32, 'iron', deco), { shape: 'post', r: 1.05, h: 2.2, pos: [0, top + 1.5, 0], mat: 'glass', seg: 16, ...deco }, disc(0, top + 3.95, 0, 1.35, 0.28, 'brass', deco), { shape: 'post', r: 1.3, r2: 0.12, h: 1, pos: [0, top + 3.95, 0], mat: 'copper', ...deco }, [0, 60, 120, 180, 240, 300].map((q) => rod(polar([0, top + 1.5, 0], 1.12, q), polar([0, top + 3.8, 0], 1.12, q), 0.05, 'brass', { ...deco, seg: 8 })),
      root(0, y - 2.6, 0, 2.6, 8), // The sill of the door, and the rock outside it: far enough out that nobody lands on it by falling off the stair above.
      { shape: 'track', points: [{ p: [foot[0], y - 0.02, foot[2]], w: 2.3 }, { p: tongue, w: 1.9 }], smooth: false, thick: 0.6, mat: 'basalt' }, box(...END, 6.4, 6.6, 1, 'marble', { rot: [0, out - 90, 0] }), root(...END, 3.1, 8)],
    feathers: marks.filter((_, i) => i % 3 === 1).map(([m, h, w], i) => ({ at: polar([0, h + 0.7 - (i % 2 ? 0 : 0.05), 0], R + (i % 2 ? w * 0.22 : 0), m) })),
    goals: [{ pos: polar(END, 1.6, out), yaw: out - 90 }],
    route: lift([...line.slice(1), foot, tongue, END, polar(END, 3, out)]),
  };
}

export default spiralStair();
