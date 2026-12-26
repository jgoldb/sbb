// The floor has an opinion. The first turntable carries you to the way out; the second you cross against its turning; the third is quick and has bars.
// Kerbs end with the first bridge. What the last table throws at you, one small rock has to catch, before a thin neck to the bell.
import { polar, yawOf, arc, kerbOn, link, apron, linkSides, stack, neck, rimKerb, box, post, bollard } from './kit.js';

const make = () => {
  const G = 0.22, K = { mat: 'slate', h: 0.35 };
  const c1 = [0, -21], R1 = 9, a1 = -38, D1 = R1 + G + 5.5 + 8 + G, c2 = [c1[0] + D1 * Math.cos(a1 * Math.PI / 180), c1[1] + D1 * Math.sin(a1 * Math.PI / 180)];
  const a2 = -108, D2 = 8 + G + 4.6 + 6.4 + G, c3 = [c2[0] + D2 * Math.cos(a2 * Math.PI / 180), c2[1] + D2 * Math.sin(a2 * Math.PI / 180)];
  const a3 = -92, D3 = 6.4 + G + 2.6 + 3.4, c4 = [c3[0] + D3 * Math.cos(a3 * Math.PI / 180), c3[1] + D3 * Math.sin(a3 * Math.PI / 180)];
  const rock = { c: [c4[0], 0, c4[1]], r: 3 }, isle = { c: [c4[0] - 5, 0.7, c4[1] - 17], r: 5.4 }, last = neck(rock, isle, 2.4, { bow: 1.1 }), dl = last.dir(last.len);
  const L1 = linkSides(c1, R1 + G, c2, 8 + G, 4.6, 0);
  const band = (r) => ({ shape: 'lathe', pos: [0, -0.12, 0], profile: [[r - 0.4, 0], [r + 0.1, 0]], thick: 0.5, mat: 'iron', ghost: true });
  const under = (r) => [post([0, -5, 0], 0.7, 4.4, 'iron', { ghost: true, r2: 1.1 }), { shape: 'post', pos: [0, -2.2, 0], r: r * 0.25, r2: r * 0.8, h: 1.6, mat: 'timber', ghost: true, seg: 24 }];
  const inlay = (r0, r1, n, mat = 'brass') => Array.from({ length: n }, (_, i) => box([0, 0.006, 0], [0.16, 0.08, r1 - r0], mat, { ghost: true, pos: polar(0, 0, (r0 + r1) / 2, (360 * i) / n, 0.006), rot: [0, 90 - (360 * i) / n, 0] }));
  return {
    id: 'capstan', time: 36,
    start: { pos: [0, 0.5, -1], yaw: 0 }, killY: -11,
    parts: [
      apron(c1, R1 + G, 90, 7, 15, 0, { thick: 1.8, mat: 'limestone' }),
      kerbOn([[-3.5, 0, -12.4], [-3.5, 0, 3.22], [3.5, 0, 3.22], [3.5, 0, -12.4]], -0.14, K), bollard([-4.3, 0, -10]), bollard([4.3, 0, -10]),
      box([0, -1.7, -4], [5, 5, 7], 'slate', { ghost: true, rot: [3, 4, 3] }),
      { id: 'first', pos: [c1[0], 0, c1[1]], move: { type: 'spin', axis: 'y', period: 12 }, group: [
        { shape: 'disc', r: R1, h: 0.6, mat: 'timber' }, band(R1), under(R1), inlay(3.4, 8.6, 12),
        { shape: 'post', r: 2.3, r2: 1.7, h: 1.25, mat: 'timber' }, { shape: 'post', pos: [0, 1.25, 0], r: 2.2, r2: 2.4, h: 0.55, mat: 'brass' }, { shape: 'post', pos: [0, 1.8, 0], r: 2.1, r2: 0.7, h: 0.35, mat: 'iron' },
        [0, 60, 120].map((a) => box([0, 1.66, 0], [0.24, 0.24, 7], 'timber', { rot: [0, a, 0] })),
      ] },
      link(c1, R1 + G, c2, 8 + G, 4.6, 0, { thick: 1.4, mat: 'limestone' }), kerbOn(L1.right, 0.14, K), kerbOn(L1.left, -0.14, K), bollard(polar(c1[0], c1[1], R1 + 1.4, a1 - 20)), bollard(polar(c1[0], c1[1], R1 + 1.4, a1 + 20)),
      { id: 'second', pos: [c2[0], 0, c2[1]], move: { type: 'spin', axis: 'y', period: 8 }, group: [
        { shape: 'disc', r: 8, inner: 3, h: 0.6, mat: 'timber' }, band(8), { shape: 'lathe', pos: [0, -0.12, 0], profile: [[2.9, 0], [3.3, 0]], thick: 0.5, mat: 'iron', ghost: true }, inlay(3.4, 7.6, 10),
      ] },
      { shape: 'post', pos: [c2[0], -10, c2[1]], r: 0.5, r2: 1, h: 9.4, mat: 'slate', ghost: true },
      link(c2, 8 + G, c3, 6.4 + G, 3.4, 0, { thick: 1.4, mat: 'limestone' }), // from here on, no kerbs until the bell
      { id: 'third', pos: [c3[0], 0, c3[1]], move: { type: 'spin', axis: 'y', period: 8 }, group: [
        { shape: 'disc', r: 6.4, h: 0.6, mat: 'timber' }, band(6.4), under(6.4), { shape: 'post', r: 1, r2: 0.8, h: 0.9, mat: 'brass' },
        [0, 120, 240].map((a) => box([0, 0.5, 0], [0.34, 0.6, 3.6], 'timber', { pos: polar(0, 0, 2.6, a, 0.5), rot: [0, 90 - a, 0] })),
      ] },
      link(c3, 6.4 + G, c4, rock.r, 2.6, 0, { thick: 1.4, mat: 'limestone' }), stack(rock.c, rock.r, { seed: 12, depth: 9 }), last.part,
      stack(isle.c, isle.r, { seed: 14, depth: 13 }), rimKerb(isle.c, isle.r, last.at(last.len), 3.2, K),
    ],
    feathers: [
      { line: [[0, 0.7, -4], [0, 0.7, -10]], n: 4 }, ...arc(c1[0], c1[1], 6, 70, -20, 5, 0.7).map((at) => ({ at })), ...arc(c2[0], c2[1], 5.6, 170, 236, 6, 0.7).map((at) => ({ at })),
      { ring: { c: [0, 0.7, 0], r: 5.4, n: 5 }, on: 'third' }, { bunch: polar(c1[0], c1[1], 7.6, 190, 0.7) }, ...last.trail(1.5, last.len - 1.5, 3),
    ],
    goals: [{ pos: isle.c, yaw: yawOf(...dl) }],
    route: [
      [0, 0.5, -8], ...arc(c1[0], c1[1], 5.9, 84, -32, 10, 0.5), ...[0.3, 0.5, 0.7].map((k) => [c1[0] + (c2[0] - c1[0]) * (0.18 + k * 0.62), 0.5, c1[1] + (c2[1] - c1[1]) * (0.18 + k * 0.62)]),
      ...arc(c2[0], c2[1], 5.7, 150, 244, 9, 0.5), polar(c2[0], c2[1], 8.6, a2 + 360, 0.5), polar(c2[0], c2[1], 12, a2 + 360, 0.5),
      ...arc(c3[0], c3[1], 5.3, 60, -76, 9, 0.5), polar(c3[0], c3[1], 8, a3, 0.5), [c4[0], 0.5, c4[1]], ...last.path(0.8, last.len - 0.8), [isle.c[0] + dl[0], 1.2, isle.c[2] + dl[1]],
    ],
  };
};

export default make();
