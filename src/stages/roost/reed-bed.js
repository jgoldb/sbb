// A wide shallow dish in the reeds, stone in the middle and planked further out. The jetty tips you in; after that the
// dish does the rolling. The rings lie in the open, the bunches out on what is left of the rim, with nothing behind them.
import { polar, arc, kerbOn, sector, ribbon, rnd, box, bollard, rope, strut } from '../beginner/kit.js';
import { arcFeathers, reeds } from './kit.js';

const make = () => {
  const K = 0.0185, y = (r) => K * r * r, E = 12, S = 5.4, top = y(E); // steeper than the world can lean only at the very edge: up there it takes a run
  const bowl = (r0, r1, mat, thick) => { const n = Math.ceil((r1 - r0) / 0.75); return { shape: 'lathe', mat, thick, seg: 84, profile: Array.from({ length: n + 1 }, (_, i) => { const r = r0 + ((r1 - r0) * i) / n; return [r, y(r)]; }) }; };
  // What is left of the walk round the top: [from, to, how far out it still reaches].
  const LIP = [[58, 122, 14], [-44, 16, 14.4], [196, 246, 14.4]];
  const jetty = ribbon({ points: [[0, top, 21.4], [0, top, 13.94]], width: 3.4, thick: 0.35, mat: 'timber', smooth: false });
  const kerbs = { mat: 'timber', h: 0.3, w: 0.24 };
  return {
    id: 'reed-bed', bonus: true, time: 32, start: { pos: [0, top + 0.5, 19.6], yaw: 0 }, killY: -7,
    parts: [
      bowl(0, S, 'slate', 1), bowl(S, E, 'timber', 0.4),
      LIP.map(([a, b, r], i) => ({ shape: 'poly', pos: [0, top, 0], outline: sector(E, r, a, b), thick: 0.9, mat: i ? 'limestone' : 'slate' })),
      jetty.part, kerbOn([[-1.7, top, 14.1], [-1.7, top, 21.4], [1.7, top, 21.4], [1.7, top, 14.1]], -0.1, kerbs),
      // Low coping, and a timber where there is no walk left. It stops short of the bunches.
      kerbOn(arc(0, 0, 14, 60, 82, 8, top), 0.14, { mat: 'limestone', h: 0.5 }), kerbOn(arc(0, 0, 14, 98, 120, 8, top), 0.14, { mat: 'limestone', h: 0.5 }),
      [[18, 56], [124, 194], [248, 314]].map(([a, b]) => kerbOn(arc(0, 0, E, a, b, Math.round((b - a) / 6), top), 0.1, { mat: 'timber', h: 0.55, w: 0.24 })),
      // Ribs and hoops of the dish, and the peat it was torn out of.
      Array.from({ length: 12 }, (_, i) => { const a = i * 30 + 15; return { ...strut(polar(0, 0, 4.4, a, y(4.4) - 0.75), polar(0, 0, E - 0.2, a, top - 0.62), 0.3), }; }),
      { shape: 'post', pos: [0, -4.6, 0], r: 3, r2: 5.2, h: 3.9, seg: 15, mat: 'slate', ghost: true }, { shape: 'post', pos: [0.5, -9, -0.3], r: 0.9, r2: 3.1, h: 4.7, seg: 11, mat: 'limestone', ghost: true },
      LIP.flatMap(([a, b, r], i) => [0.25, 0.75].map((k, j) => box(polar(0, 0, E + 0.8, a + (b - a) * k, top - 0.8), [1.5, 1.6 + 2.4 * rnd(i * 3 + j), 3.4], j ? 'limestone' : 'slate', { rot: [2, -(a + (b - a) * k), 4 * (j - 0.5)], ghost: true }))),
      [15.2, 18, 20.8].flatMap((z) => [-1.5, 1.5].map((x) => ({ shape: 'post', pos: [x, top - 4.4 - 2 * rnd(z + x), z], r: 0.12, r2: 0.16, h: 4.2 + 2 * rnd(z + x), seg: 10, mat: 'timber', ghost: true }))),
      bollard([-2.2, top - 0.1, 21.2], 0.2, 0.7), rope([-2.2, top + 0.5, 21.2], polar(0, 0, 14.4, 123, top + 0.1), 0.5, 0.07, { ghost: true }),
      // The reeds stand in their own mud all round it, thickest where the rim has gone.
      Array.from({ length: 27 }, (_, i) => { const a = i * 13.1 + 4; if (Math.abs(a - 90) < 13) return []; const c = polar(0, 0, 16 + 2.6 * rnd(i + 3), a, top - 4.6 + rnd(i) * 1.2); return [reeds(c, 1.35, 20, 5.6, i + 1), { shape: 'post', pos: [c[0], c[1] - 1.5, c[2]], r: 0.5, r2: 1.35, h: 1.6, seg: 9, mat: 'slate', ghost: true }]; }),
    ],
    feathers: [
      ...arcFeathers(0, 0, 3.4, 0, 360, 7, y(3.4)), ...arcFeathers(0, 0, 7.3, 20, 380, 11, y(7.3)),
      ...arcFeathers(0, 0, 10.6, -62, -118, 5, y(10.6)), ...arcFeathers(0, 0, 10.6, 24, 50, 3, y(10.6)), ...arcFeathers(0, 0, 10.6, 130, 188, 5, y(10.6)),
      { bunch: polar(0, 0, 13, -14, top + 0.7) }, { bunch: polar(0, 0, 13, 221, top + 0.7) },
    ],
    goals: [],
    route: [[0, top + 0.5, 13], ...[8, 4, 0, -5].map((z) => [0, y(z) + 0.5, z]), ...arc(0, 0, 7.3, -110, 100, 12, y(7.3) + 0.5), ...arc(0, 0, 10.6, 130, 200, 5, y(10.6) + 0.5), polar(0, 0, 13, 221, top + 0.5)],
  };
};

export default make();
