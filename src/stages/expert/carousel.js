// A fairground that never stopped. First a turning floor with four smaller floors let into it, each going the other way; then
// cups that carry you between landings. A cup rolls round inside a fixed ring, so its outer edge stands still for a moment
// where it touches the stone: that is the side to step on and off. The last ride has no middle to fall back on.
import { polar, arc, centre, lift, trail, box, disc, track, root, rod, sector, circle } from './kit.js';

function carousel() {
  const ghost = { ghost: true, kind: 'decor' }, O = [0, 0, 0], RAD = Math.PI / 180;
  const ring = (c, r, n) => circle(r, n).map(([x, z]) => [c[0] + x, c[2] + z]);
  // Cups on a common spider. The orbit is about three cup radii, so a cup turns back three times in a round and rolls without slipping.
  const ride = ({ id, c, orbit, r, n, T, dir, from, mat = 'marble', inlaid }) => {
    const place = Array.from({ length: 72 }, (_, i) => polar(O, orbit, from + dir * i * 5));
    const cups = Array.from({ length: n }, (_, i) => ({ id: `${id}${i}`, pos: c, move: [{ type: 'path', closed: true, pts: place, period: T, phase: i / n }, { type: 'spin', axis: 'y', period: (-dir * T) / 3 }], group: [
      disc(0, 0, 0, r, 0.3, mat, { seg: 40 }), { shape: 'disc', pos: [0, -0.05, 0], r: r + 0.06, inner: r - 0.02, h: 0.3, seg: 40, mat: 'brass' },
      { shape: 'post', pos: [0, -1.2, 0], r: r * 0.4, r2: r * 0.92, h: 0.92, seg: 28, mat: 'copper' }, { shape: 'post', pos: [0, -1.75, 0], r: 0.28, h: 0.6, seg: 14, mat: 'iron' }] }));
    if (inlaid) return cups;
    // The spider: a crown wheel, and an arm under every cup.
    const spokes = { pos: [c[0], c[1] - 1.7, c[2]], move: { type: 'spin', axis: 'y', period: dir * T }, group: [
      Array.from({ length: n }, (_, i, a = from + (i * 360) / n) => ({ ...box(...polar(O, orbit / 2 + 0.2, a), orbit + 0.6, 0.34, 0.42, 'iron'), rot: [0, a, 0] })),
      { shape: 'post', pos: [0, -1.5, 0], r: orbit * 0.1, r2: orbit * 0.2, h: 1.7, seg: 18, mat: 'iron' }, { shape: 'disc', pos: [0, 0.1, 0], r: orbit * 0.42, inner: orbit * 0.34, h: 0.3, seg: 48, mat: 'brass' }] };
    return [cups, spokes];
  };
  const landing = (c, F, a, half, deep) => [{ shape: 'poly', pos: c, outline: sector(F, F + deep, a - half, a + half, 14), thick: 0.9, mat: 'marble' }, root(...polar(c, F + deep * 0.55, a, c[1] - 0.2), deep * 0.55, 7, 'basalt', a)];

  // The big floor.
  const A = O, ra = 2.7, oa = 6.6, Ta = 16, Ra = 10, Fa = Ra + 0.25, gaps = [45, 135, 225, 315];
  // The second ride, with a deck in the middle that turns with it. The brave leave it on the far side for a little ride that whips round a post.
  const B = [25, 3.6, -32.5], rb = 2.4, ob = 7.2, Tb = 15, Fb = ob + rb + 0.22, hb = ob - rb - 0.25, rc = 1.27, oc = 2.7, C = polar(B, ob + rb + 0.25 + rc + oc, 180), D = polar(C, oc + rc + 0.25 + 2.2, 180);
  const F = [-2, 6.4, -62], rf = 2.4, of = 7.2, Tf = 16, Ff = of + rf + 0.22;
  const from = polar(A, Fa + 3, 0), to = polar(B, Fb + 3, 270), off = polar(B, Fb + 3, 90), on = polar(F, Ff + 3, 0), END = polar(F, Ff + 3.4, 90);
  const walk = [from, { p: [from[0] + 2, 0.05, from[2]], w: 2.4 }, { p: [20, 0.6, -2], w: 2.6 }, { p: [24, 1.9, -8], w: 2.5 }, [B[0], 3.2, -14.5], [to[0], to[1], to[2] + 0.8], to];
  const walk2 = [off, [off[0], off[1], off[2] - 1.8], { p: [off[0] - 1, 4, off[2] - 6], w: 2.2 }, { p: [off[0] - 4, 4.9, F[2] + 2.8], w: 2.2 }, { p: [17, 5.8, F[2] + 0.4], w: 2.1 }, [on[0] + 0.8, on[1], on[2]], on];
  // Boardwalk: planks on two joists, with a string of dead lamps down the outer side.
  const boards = (pts, w, side, more) => {
    const c = centre(pts, 3.2), at = (i, o, dy) => { const p = c[Math.max(0, i - 1)], q = c[Math.min(c.length - 1, i + 1)], d = Math.hypot(q[0] - p[0], q[2] - p[2]); return [c[i][0] - ((q[2] - p[2]) / d) * o * side, c[i][1] + dy, c[i][2] + ((q[0] - p[0]) / d) * o * side]; };
    const posts = c.map((_, i) => i).slice(1, -1);
    return [track(pts, w, 'timber', { thick: 0.35, ...more }), [-0.55, 0.55].map((o) => track(c.map((_, i) => at(i, o, -0.33)), 0.22, 'iron', { thick: 0.5 })),
      posts.map((i) => rod(at(i, 1.75, -1), at(i, 1.75, 2.1 - (i % 3) * 0.12), 0.07, 'timber', ghost)), posts.map((i) => rod(at(i, -0.7, -0.62), at(i, 1.8, -0.62), 0.09, 'iron', ghost)),
      posts.slice(1).flatMap((i) => { const a = at(i - 1, 1.75, 2.02 - ((i - 1) % 3) * 0.12), b = at(i, 1.75, 2.02 - (i % 3) * 0.12), m = a.map((v, k) => (v + b[k]) / 2 - (k === 1 ? 0.35 : 0)); return [{ shape: 'track', points: [a, m, b], width: 0.06, thick: 0.06, mat: 'rope', ...ghost }, { shape: 'dome', r: 0.1, seg: 10, rings: 8, pos: [m[0], m[1] - 0.1, m[2]], mat: 'glass', ...ghost }]; })];
  };
  // Carved gallopers. They still go up and down on their poles, well over your head.
  const limb = (r, r2, ...p) => p.slice(1).map((q, i) => rod(p[i], q, r + ((r2 - r) * i) / (p.length - 1), 'timber', { r2: r + ((r2 - r) * (i + 1)) / (p.length - 1), seg: 10, ...ghost })), ball = (r, ...pos) => ({ shape: 'dome', r, seg: 16, rings: 10, pos, mat: 'timber', ...ghost });
  const horse = [limb(0.33, 0.3, [-0.62, 0.95, 0], [0.55, 1, 0]), ball(0.37, -0.62, 0.95, 0), ball(0.34, 0.58, 1, 0), limb(0.25, 0.15, [0.62, 1.05, 0], [0.98, 1.5, 0], [1.12, 1.78, 0]), limb(0.17, 0.09, [1.08, 1.76, 0], [1.62, 1.42, 0]),
    [-1, 1].map((k) => [limb(0.13, 0.05, [0.62, 0.85, k * 0.16], [1.12, 0.72, k * 0.18], [1.2, 0.3, k * 0.18]), limb(0.16, 0.05, [-0.68, 0.8, k * 0.17], [-0.95, 0.45, k * 0.18], [-1.45, 0.25, k * 0.18])]), limb(0.1, 0.03, [-0.92, 1.1, 0], [-1.3, 1.05, 0], [-1.6, 0.65, 0]), { ...box(-0.05, 1.36, 0, 0.55, 0.5, 0.14, 'copper'), ...ghost }];
  const gallop = gaps.map((a, i) => ({ pos: A, move: [{ type: 'slide', by: [0, 1.1, 0], period: 3.2, phase: i / 4 }, { type: 'spin', axis: 'y', period: Ta }], group: [
    { pos: polar(O, 6.5, a, 3), rot: [0, a + 90, 0], group: horse }] }));
  // Tilt frame: bare ribs, and the few sheets of its roof that the storm left on.
  const roof = (r, y, rise, n, left) => [
    Array.from({ length: n }, (_, i) => rod([0, y + rise, 0], polar(O, r, (i * 360) / n, y), 0.09, 'iron', { r2: 0.06, seg: 8, ...ghost })), { shape: 'disc', pos: [0, y + 0.12, 0], r: r + 0.06, inner: r - 0.06, h: 0.5, seg: 72, mat: 'copper', ...ghost },
    left.map((i) => { const w = r * Math.sin(Math.PI / n), l = r * Math.cos(Math.PI / n), a = ((i + 0.5) * 360) / n; return { shape: 'poly', pos: [0, y + rise + 0.1, 0], rot: [-Math.atan2(rise, l) / RAD, a - 90, 0], outline: [[0.1, -0.5], [w - 0.1, -Math.hypot(l, rise)], [w * 0.3, -Math.hypot(l, rise) + 0.5], [-w * 0.2, -Math.hypot(l, rise) + 0.1], [-w + 0.1, -Math.hypot(l, rise)], [-0.1, -0.5]], thick: 0.05, mat: 'copper', ...ghost }; }),
    { shape: 'dome', r: 0.42, seg: 20, rings: 12, pos: [0, y + rise + 0.3, 0], mat: 'brass', ...ghost }];
  const way = [...arc(A, oa, 270, 360, 6), ...centre(walk), polar(B, ob, 270), B];
  return {
    id: 'carousel', time: 40, start: { pos: polar(A, Fa + 3.6, 270, 0.6), yaw: 0 }, killY: -11,
    parts: [
      landing(A, Fa, 270, 24, 6), landing(A, Fa, -7, 32, 4.5),
      { id: 'floorA', pos: A, move: { type: 'spin', axis: 'y', period: Ta }, group: [
        { shape: 'poly', outline: circle(Ra, 72), holes: gaps.flatMap((a) => [ring(polar(O, oa, a + 45), ra + 0.12, 36), sector(4.3, 8.7, a - 13, a + 13, 8)]), thick: 0.4, mat: 'timber' },
        { shape: 'disc', pos: [0, -0.06, 0], r: Ra + 0.1, inner: Ra - 0.1, h: 0.42, seg: 96, mat: 'brass' },
        // The drum in the middle, the pole that holds the roof, and the works underneath.
        { shape: 'post', r: 1.5, r2: 1.35, h: 2.6, mat: 'copper', seg: 12 }, { shape: 'disc', pos: [0, 2.75, 0], r: 1.62, h: 0.2, seg: 36, mat: 'brass' }, { shape: 'post', pos: [0, 2.7, 0], r: 0.3, h: 6.2, mat: 'brass', seg: 18 },
        gaps.map((a) => ({ ...box(...polar(O, 5, a, -0.44), 9, 0.36, 0.5, 'iron'), rot: [0, a, 0], ...ghost })), gaps.map((a) => rod(polar(O, 6.5, a, -0.8), polar(O, 6.5, a, 7), 0.05, 'brass', { seg: 10, ...ghost })),
        { shape: 'post', pos: [0, -5.4, 0], r: 0.45, r2: 2.6, h: 4.9, mat: 'iron', seg: 20 }, roof(9.4, 6.4, 2.4, 16, [2, 3, 7, 12])] },
      ride({ id: 'a', c: A, orbit: oa, r: ra, n: 4, T: Ta, dir: 1, from: 270, inlaid: true }), gallop,
      boards(walk, 1.9, 1, { walls: { r: 0.2 } }),
      landing(B, Fb, 270, 20, 4), landing(B, Fb, 90, 18, 4),
      ride({ id: 'b', c: B, orbit: ob, r: rb, n: 5, T: Tb, dir: -1, from: 270 }),
      { id: 'hubB', pos: B, move: { type: 'spin', axis: 'y', period: -Tb }, group: [disc(0, 0, 0, hb, 0.45, 'timber'), { shape: 'disc', pos: [0, -0.05, 0], r: hb + 0.07, inner: hb - 0.03, h: 0.42, seg: 64, mat: 'brass' }, { shape: 'post', pos: [0, -1.7, 0], r: 1, r2: 3.4, h: 1.3, seg: 24, mat: 'iron' }] },
      ride({ id: 'c', c: C, orbit: oc, r: rc, n: 3, T: 7, dir: -1, from: 0 }), disc(...D, 2.2, 0.7, 'marble'), root(...D, 1.9, 6),
      boards(walk2, 1.8, 1), landing(F, Ff, 0, 18, 4), landing(F, Ff, 80, 32, 5),
      ride({ id: 'f', c: F, orbit: of, r: rf, n: 5, T: Tf, dir: 1, from: 0 }),
      { pos: F, move: { type: 'spin', axis: 'y', period: Tf }, group: [{ shape: 'post', pos: [0, -1.7, 0], r: 0.7, r2: 0.34, h: 8, seg: 16, mat: 'brass' }, roof(6.4, 4.8, 1.7, 10, [1, 6])] },
    ],
    feathers: [
      { line: [polar(A, Fa + 2.6, 270, 0.7), polar(A, Fa + 0.6, 270, 0.7)], n: 2 }, [0, 1, 2, 3].map((i) => ({ ring: { c: [0, 0.7, 0], r: 1.3, n: 3 }, on: `a${i}` })), trail(walk, 6), { ring: { c: [0, 0.7, 0], r: 2.6, n: 5 }, on: 'hubB' }, trail(walk2, 5), [0, 1, 2, 3, 4].map((i) => ({ at: [0, 0.7, 0], on: `f${i}` }))].flat(),
    goals: [{ pos: END, yaw: 0 }, { type: 'gale', skip: 1, pos: polar(D, 0.5, 180), yaw: 90 }],
    route: lift([...way, polar(B, ob, 90), ...centre(walk2), ...arc(F, of, 0, 90, 6), polar(F, Ff + 1, 90), polar(F, Ff + 4.7, 90)]),
    galeRoute: lift([...way, polar(B, ob, 180), polar(C, oc, 0), ...arc(C, oc, 0, -180, 6), D, polar(D, 1.9, 180)]),
  };
}

export default carousel();
