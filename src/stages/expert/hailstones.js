// A pinball slope. A worn gutter winds down between the stones for anyone patient; straight down is quicker.
import { lift, trail, box, track, beam, root } from './kit.js';

function hailstones() {
  const slope = 0.21, tip = Math.atan(slope), L = 56, W = 16, top = 14, len = L / Math.cos(tip); // L is measured level, len along the slab
  const laneX = (z) => 6 * Math.sin((z / L + 0.5) * Math.PI * 2.6) * (0.6 + 0.4 * Math.cos((z / L) * Math.PI));
  const fade = (z) => Math.min(1, Math.max(0, (len / 2 - Math.abs(z)) / 4)); // flush with the floors at both ends
  const fn = (x, z) => -0.46 * fade(z) * Math.exp(-(((x - laneX(z)) / 1.5) ** 2));
  const c = [0, top - (slope * L) / 2, -4 - L / 2], rot = [-tip * 180 / Math.PI, 0, 0];
  // A point on a tilted slab, z level, dy straight up.
  const on = (o, x, z, y = 0, dy = 0) => [o[0] + x, o[1] + slope * z + y / Math.cos(tip) + dy, o[2] + z];
  const at = (x, z, dy = 0) => on(c, x, z, fn(x, z), dy);
  const stones = [], kicker = (pos, bounce) => stones.push({ shape: 'post', r: 0.62, h: 1.5, pos, bounce, kind: 'bumper', mat: 'brass' });
  // Staggered rows, like a pinball table: ice that is only in the way, and brass that kicks.
  for (let row = 0; row < 9; row++) for (let k = -2; k <= 2; k++) {
    const z = L / 2 - 6.5 - row * 5.4, x = k * 3.6 + (row % 2 ? 1.8 : 0);
    if (Math.abs(x) > W / 2 - 1.1 || Math.abs(x - laneX(z)) < 1.75) continue;
    const r = 0.75 + ((row * 7 + k * 11 + 77) % 5) * 0.15;
    if ((row + k * 2 + 40) % 3 !== 1) kicker(at(x, z, -0.2), 12); else stones.push({ shape: 'dome', r, pos: at(x, z, r * 0.4), mat: 'ice', seg: 20, rings: 12 });
  }
  const y1 = top - slope * L, zEnd = -4 - L, x2 = laneX(-L / 2), z2 = zEnd - 5 - 8;
  // Again, narrow, steeper, no gutter, and every stone kicks.
  const L2 = 34, W2 = 5, slope2 = 0.27, tip2 = Math.atan(slope2), y2 = y1 - 1.2, F2 = [x2, y2 - (slope2 * L2) / 2, z2 - L2 / 2], low = y2 - slope2 * L2, on2 = (x, z, dy) => [x2 + x, F2[1] + slope2 * z + dy, F2[2] + z];
  for (let row = 0; row < 7; row++) for (const x of row % 2 ? [-1.75, 1.75] : [0]) kicker(on2(x, L2 / 2 - 4 - row * 4.3, -0.2), 9.5);
  const lane = Array.from({ length: 24 }, (_, i) => { const z = L / 2 - (L * i) / 23; return at(laneX(z), z); });
  const x0 = laneX(L / 2);
  return {
    id: 'hailstones', time: 36, start: { pos: [x0, top + 0.6, -0.8], yaw: 0 }, killY: -14,
    parts: [
      box(x0, top, -1.25, 9, 5.5, 1.2, 'marble'), root(x0, top, -1, 3.2, 7),
      { shape: 'field', size: [W, len], fn, seg: [48, 56], thick: 0.5, pos: c, rot, mat: 'basalt' },
      [[-6, 15, 5, 11], [6, 5, 5, 13], [-5, -7, 6, 12], [5, -17, 5, 10]].map(([x, z, r, h], i) => root(...on(c, x, z, 0, -1.1), r, h, 'basalt', i * 50)),
      // Meltwater that froze in the gutter: it shows the patient way down. Its edges run under the slab.
      track(lane.slice(1, -1).map((q) => [q[0], q[1] + 0.05, q[2]]), 1.3, 'ice', { thick: 0.3 }),
      // A parapet with one way through: without it a fast ball flies clean over the second slope.
      box(0, y1, zEnd - 2.5, W, 5, 1.1, 'marble'), [[-W / 2, x2 - 1.2], [x2 + 1.2, W / 2]].map(([a, b]) => box((a + b) / 2, y1 + 1.3, zEnd - 4.7, b - a, 0.6, 1.4, 'basalt')), beam([x2, y1, zEnd - 5], [x2, y2, z2], 2.2, 'basalt', { thick: 0.8 }),
      { ...box(...F2, W2, L2 / Math.cos(tip2), 0.8, 'basalt'), rot: [-tip2 * 180 / Math.PI, 0, 0] }, root(...on2(0, 7, -0.9), 3, 10), root(...on2(0.4, -8, -0.9), 2.7, 8, 'basalt', 40),
      box(x2, low, z2 - L2 - 4.5, 11, 9, 1.2, 'marble'), root(x2, low - 0.3, z2 - L2 - 5, 4.6, 9),
      stones,
    ],
    feathers: [trail(lane, 18, { from: 0.04, to: 0.96 }), { bunch: at(-7.6, -9, 0.7) }, { bunch: at(0.3, 9.5, 0.7) }, [[1.7, L2 / 2 - 4], [-1.7, L2 / 2 - 12.6], [1.7, L2 / 2 - 21.2]].map(([x, z]) => ({ at: on2(x, z, 0.7) })), { line: [on2(0, L2 / 2 - 8.3, 0.7), on2(0, L2 / 2 - 25.5, 0.7)], n: 3 }].flat(),
    goals: [{ pos: [x2, low, z2 - L2 - 6.5], yaw: 0 }],
    route: lift([...lane, [x2, y1, zEnd - 5], [x2, y2, z2], [x2, low, z2 - L2], [x2, low, z2 - L2 - 8]]),
  };
}

export default hailstones();
