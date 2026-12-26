// A shell, wound inwards and upwards, with a piece of every day before it: the ridge, the ice, the clock, the updraught,
// the falling floor, the needle. Then a long quiet road with one storm bell still swinging over it, and a white floor in the open,
// and the last bell.
import { polar, P, centre, lift, trail, box, disc, track, root, keel, gearOutline, gearRadius, gearWindow, pad, slab, ang, link, circle, rise } from './kit.js';

function halcyon() {
  const RW = 1.56, NW = 1.2; // width of the ridge and of the needle
  const on = (a, r, y) => polar([0, 0, 0], r, a, y), stop = (a, r, y, s) => ({ c: on(a, r, y), r: s, docks: [] });
  const P0 = stop(270, 44, 0, 4), P1 = stop(322, 44, 4, 2.8), P2 = stop(385, 43, 0.5, 3), P3 = stop(413.6, 41.8, 0.5, 3), P4 = stop(426, 41, 11, 2.7), P5 = stop(471.5, 37.5, 9.5, 2.8), P6 = stop(508, 35, 13, 2.8), END = { c: [0, 19, 0], r: 12, docks: [] };
  const ridge = link(P0, P1, [on(280, 45, 0.6), on(289, 42.5, 2.6), on(298, 45.2, 2.2), on(307, 43, 4), on(314.5, 44, 4.4)], RW);
  const ice = link(P1, P2, [{ p: on(329, 44.4, 3.7), w: 3.2 }, { p: on(338, 45, 2.9), w: 3, bank: -10 }, { p: on(349, 45, 1.9), w: 2.7, bank: -15 }, { p: on(360, 44.6, 1.1), w: 2.5, bank: -15 }, { p: on(371, 44, 0.7), w: 2.4, bank: -8 }, { p: on(378.5, 43.4, 0.55), w: 2 }], [2.8, 2]);
  const needle = link(P5, P6, [on(478, 38.2, 10), on(484, 35.6, 10.8), on(490.5, 37.4, 11.6), on(497, 34.6, 12.4), on(502, 35.4, 12.8)], NW);
  const road = link(P6, END, [{ p: on(518, 34.4, 13.4), w: 3 }, { p: on(534, 32.6, 14.4), w: 3.4 }, { p: on(552, 30, 15.6), w: 3.8 }, { p: on(570, 27, 16.8), w: 4.2 }, { p: on(588, 23.4, 18), w: 4.4 }, { p: on(604, 18.6, 18.9), w: 4.6 }], [2.4, 4.8]);
  const n = 16, p = 2.6, rim = gearRadius(n, p), G = on(399.4, 42.6, 0.5);
  const tiles = Array.from({ length: 8 }, (_, i) => [432.8 + i * 4.55, 40.6 - i * 0.36, 10.8 - i * 0.16]);
  const up = ang(P3.c, P4.c), mid = P3.c.map((v, i) => v + (P4.c[i] - v) * 0.267);
  // Broken columns along the outer side of the last road.
  const TOLL = 2, along = centre(road, 6.2).slice(1, -3), columns = along.map((c, i) => { if (i === TOLL) return null; const a = Math.atan2(-c[2], c[0]) * 180 / Math.PI, q = polar([0, 0, 0], Math.hypot(c[0], c[2]) + 3.4, a, c[1] - 1.6), h = 5.2 + 1.6 * Math.sin(i * 2.3); return [{ shape: 'post', r: 0.55, r2: 0.47, h, pos: q, mat: 'marble', seg: 20 }, box(q[0], q[1] + 0.35, q[2], 1.6, 1.6, 0.7, 'marble', { rot: [0, a, 0] }), root(q[0], q[1], q[2], 0.8, 3, 'basalt', i * 33)]; });
  // One bell out of the belfry. It hangs between two of the columns and swings from side to side: go by where it is not.
  const toll = (c, { r = 1.15, L = 3.9, amp = 30, phase = 0 } = {}) => {
    const a = Math.atan2(-c[2], c[0]) * 180 / Math.PI, top = Math.hypot(L, r) + 0.16, h = r * 1.62, k = L - h, at = (u, v) => [r * u, -k - h * v], reach = 3.5, leg = top + 1.7;
    return [
      { id: 'toll', pos: [c[0], c[1] + top, c[2]], rot: [0, a, 0], move: { type: 'swing', axis: 'z', angle: amp, period: 1.62 * Math.sqrt(L), phase }, group: [
        { shape: 'lathe', profile: [[0, -k], at(0.3, 0.02), at(0.5, 0.1), at(0.57, 0.22), at(0.62, 0.42), at(0.7, 0.64), at(0.82, 0.83), at(0.97, 0.97), at(1, 1)], thick: 0.18, seg: 48, mat: 'brass' },
        { shape: 'post', pos: [0, -k - 0.02, 0], r: 0.2, h: k + 0.1, seg: 14, mat: 'iron' }, { shape: 'post', pos: [0, 0, -0.45], rot: [90, 0, 0], r: 0.17, h: 0.9, seg: 14, mat: 'iron' },
        // The clapper broke short.
        { shape: 'post', pos: [0, -k - h * 0.55, 0], r: 0.07, h: h * 0.4, seg: 8, mat: 'iron' }] },
      { rot: [0, a, 0], pos: c, group: [[-1, 1].map((q) => [{ shape: 'post', r: 0.55, r2: 0.47, h: leg, pos: [q * reach, -1.3, 0], mat: 'marble', seg: 20 }, box(q * reach, -1, 0, 1.6, 1.6, 0.7, 'marble'), root(q * reach, -1.4, 0, 0.8, 3, 'basalt', q * 33)]),
        [-0.42, 0.42].map((z) => box(0, top + 0.3, z, 2 * reach + 1.5, 0.3, 0.6, 'timber')), [-1, 1].map((q) => box(q * 0.75, top + 0.42, 0, 0.3, 1.3, 0.12, 'iron'))] }];
  };
  const last = ang(P(road[road.length - 2]), END.c); // the way in, so the bell faces it
  return {
    id: 'halcyon', time: 70, start: { pos: [P0.c[0] - 1.8, 0.6, P0.c[2]], yaw: -90 }, killY: -12,
    parts: [
      pad(P0.c, P0.r, P0.docks, 'basalt', { chip: 0.25 }), track(ridge, RW, 'basalt', { thick: 0.6 }), keel(ridge, RW, 'basalt'),
      pad(P1.c, P1.r, P1.docks, 'marble'), track(ice, 3, 'ice', { thick: 0.45, grip: 0.15 }), root(...lift([ice[3].p], -1)[0], 1.2, 7, 'ice'), root(...lift([ice[4].p], -1)[0], 1, 5, 'ice'),
      pad(P2.c, P2.r, P2.docks, 'marble'),
      { id: 'gear', pos: G, move: { type: 'spin', axis: 'y', period: 1.8 * n, steps: n, dwell: 0.5 }, group: [
        { shape: 'poly', outline: gearOutline(n, p), holes: [0, 1, 2, 3].map((i) => gearWindow(2.3, rim - 2.2, i * 90, i * 90 + 90, 2.4)), thick: 0.8, mat: 'brass' }, { shape: 'post', r: 0.8, r2: 0.6, h: 0.5, mat: 'iron' }, { shape: 'post', r: 0.5, h: 7, pos: [0, -7.7, 0], mat: 'steel' }] },
      pad(P3.c, P3.r, [], 'iron', { thick: 0.4 }), pad(P4.c, P4.r, [], 'marble'),
      tiles.map(([a, r, y], i) => ({ shape: 'poly', outline: slab(2, 2.9, i + 3), pos: on(a, r, y), rot: [0, a, 0], thick: 0.55, mat: i % 3 ? 'basalt' : 'marble', crumble: { delay: 0.4, respawn: 4 } })),
      pad(P5.c, P5.r, P5.docks, 'marble'), track(needle, NW, 'steel', { thick: 0.5 }), pad(P6.c, P6.r, P6.docks, 'marble'),
      [P0, P1, P2, P4, P5, P6].map((q, i) => root(...q.c, q.r * 0.93, [8, 9, 7, 16, 12, 14][i], 'basalt', i * 35)),
      track(road, 4, 'marble', { thick: 0.7 }), columns, toll(along[TOLL]),
      // The floor: white marble with one thin brass circle let into it.
      pad(END.c, END.r, END.docks, 'marble', { n: 72, holes: [circle(7.2)], thick: 1.2 }), disc(...END.c, 7.2, 1.2, 'brass', { inner: 7 }), disc(...END.c, 7, 1.2, 'marble'), root(...END.c, 11, 17), root(END.c[0] + 4, END.c[1] - 0.6, END.c[2] + 4, 5, 9, 'basalt', 60),
    ],
    zones: [
      ...rise(mid[0], mid[2], P3.c[1] + 0.5, 11.9, 6.4, 6.6, up - 90),
      // One held breath across the needle.
      { type: 'wind', pos: on(488, 36.4, 13), size: [5, 6, 9], yaw: 128 - 180, force: on(488, 12, 0), pulse: { period: 4.6, duty: 0.45 } }],
    feathers: [trail(ridge, 8), trail(ice, 10), { ring: { c: [0, 0.7, 0], r: rim - 0.9, n: 6 }, on: 'gear' }, { line: [[P3.c[0], 2, P3.c[2]], [P3.c[0], 11.5, P3.c[2]]], n: 5 }, tiles.map(([a, r, y]) => ({ at: on(a, r, y + 0.7) })), trail(needle, 6), trail(road, 11), { ring: { c: [0, 19.7, 0], r: 5, n: 14 } }].flat(),
    goals: [{ pos: END.c, yaw: last - 90 }],
    route: lift([...centre(ridge), P1.c, ...centre(ice), P2.c, on(391, 43.4, 0.5), G, on(407.5, 42, 0.5), P3.c, [P3.c[0], 12.5, P3.c[2]], P4.c, ...tiles.map(([a, r, y]) => on(a, r, y)), P5.c, ...centre(needle), P6.c, ...centre(road), END.c, polar(END.c, 3, last)]),
  };
}

export default halcyon();
