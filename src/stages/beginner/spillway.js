// The harbour's overflow: a gutter of wet stone that swings down through its bends. Ride up the outside, let it throw you across,
// and keep the speed, because the last of it has to carry you over the sill. Then the apron: open all round, and it turns.
import { frames } from '../../sim/shapes.js';
import { rnd, yawOf, ribbon, kerbOn, roundHead, roots, box, post, strut, rope } from './kit.js';

const D = Math.PI / 180;

const make = () => {
  const R = 3.1, K = { mat: 'slate', h: 0.35 }, y0 = 16;
  // The bottom line of the gutter. It starts 0.9 below the basin floor, so that the mouth is as wide as the opening in the basin wall.
  const line = frames({ width: 1, step: 0.7, points: [
    [0, y0 - 0.9, 27.4], [0, y0 - 1.3, 23], [1.4, y0 - 2.5, 15.5], [8, y0 - 4, 7.5], [14.4, y0 - 5.5, -0.5], [13.6, y0 - 7, -10], [5, y0 - 8.4, -18],
    [-6, y0 - 9.8, -23.5], [-12.4, y0 - 11.2, -32], [-10.6, y0 - 12.5, -42], [-3.4, y0 - 13.6, -49.5], [-0.6, y0 - 13.9, -57], [-0.6, y0 - 13.3, -61], [-0.6, y0 - 12.6, -64.4],
  ] });
  const E = line[line.length - 1].len;
  /** Point on the inside: `s` metres along, `a` degrees up the wall (positive = right), `up` metres off the stone. */
  const at = (s, a = 0, up = 0) => {
    let i = 1; while (i < line.length - 1 && line[i].len < s) i++;
    const p = line[i - 1], q = line[i], k = Math.max(0, Math.min(1, (s - p.len) / (q.len - p.len))), r = R - up, x = Math.sin(a * D) * r, y = R - Math.cos(a * D) * r;
    return [0, 1, 2].map((j) => p.o[j] + (q.o[j] - p.o[j]) * k + q.s[j] * x + q.n[j] * y);
  };
  /** A length of gutter cut from the line, so that every joint is flush. */
  const cut = (from, to, arc, mat, more = {}) => {
    const pts = [at(from), ...line.filter((f) => f.len > from + 0.1 && f.len < to - 0.1).map((f) => f.o), at(to)];
    return { shape: 'pipe', smooth: false, points: pts, radius: R, arc, seg: Math.round(arc / 9), thick: 0.42, mat, ...more };
  };
  // Iron bands round the outside. Their line lies lower by as much as they are wider.
  const hoop = (s, arc) => ({ shape: 'pipe', smooth: false, points: [at(s, 0, -0.3), at(s + 0.45, 0, -0.3)], radius: R + 0.3, arc: arc + 4, seg: 18, thick: 0.26, mat: 'iron', ghost: true });
  // Three lengths: whole, then with its sides gone, then the run to the sill.
  const s1 = 52, s2 = 88, lengths = [[0, s1, 176, 'limestone'], [s1, s2, 50, 'slate'], [s2, E - 3, 140, 'limestone'], [E - 3, E, 70, 'slate']];
  const arcAt = (s) => lengths.find((q) => s <= q[1])[2];
  // The apron: where the water used to spread out and lose its way. No kerb anywhere but behind the bell.
  const lip = at(E), ax = lip[0], ay = lip[1] - 1.3, az = lip[2] - 3.9, W = 3.9;
  const end = [ax - 14.5, ay, az - 16.6], out = [-0.985, -0.174], head = roundHead(end, out, 4.4, W - 1.2);
  const apron = ribbon({ width: W, thick: 1.1, mat: 'limestone', points: [[ax, ay, az], [ax, ay, az - 5], [ax - 1.6, ay, az - 10.4], [ax - 6.6, ay, az - 14.8], { p: end, w: W - 1.2 }, ...head.points.slice(1)] });
  const trestle = (s) => { // timber legs under the gutter, sawn off by the gale at whatever length it liked
    const p = at(s, 0, -0.45), q = at(s + 0.5), o = at(s), l = Math.hypot(q[0] - o[0], q[2] - o[2]), n = [-(q[2] - o[2]) / l, (q[0] - o[0]) / l], h = 5 + 6 * rnd(s);
    const foot = (k, d) => [p[0] + n[0] * k * d, p[1] - h * (0.8 + 0.3 * rnd(s + k)), p[2] + n[1] * k * d], head = (k) => [p[0] + n[0] * k * 1.7, p[1] + 0.55, p[2] + n[1] * k * 1.7];
    return [strut(head(-1), foot(-1, 2.7), 0.36), strut(head(1), foot(1, 2.7), 0.36), strut([p[0] - n[0] * 2.6, p[1] - 0.2, p[2] - n[1] * 2.6], [p[0] + n[0] * 2.6, p[1] - 0.2, p[2] + n[1] * 2.6], 0.4), strut([p[0] - n[0] * 2, p[1] - h * 0.35, p[2] - n[1] * 2], [p[0] + n[0] * 2.4, p[1] - h * 0.62, p[2] + n[1] * 2.4], 0.24)];
  };
  return {
    id: 'spillway', time: 46,
    start: { pos: [0, y0 + 0.5, 34], yaw: 0 }, killY: -11,
    parts: [
      // The basin, with the sluice that used to feed it standing open behind.
      box([0, y0, 32.6], [8.4, 2.2, 10], 'limestone'), kerbOn([[-2.1, y0, 27.6], [-4.2, y0, 27.6], [-4.2, y0, 37.6], [4.2, y0, 37.6], [4.2, y0, 27.6], [2.1, y0, 27.6]], -0.16, { ...K, h: 0.55 }),
      box([0, y0 - 2.1, 33], [6, 5, 7], 'slate', { ghost: true, rot: [4, 7, -3] }), box([0.8, y0 - 6.6, 33.4], [3.4, 4, 4.2], 'limestone', { ghost: true, rot: [-5, 16, 4] }),
      [-1, 1].map((q) => box([q * 2.5, y0 + 4.4, 38.2], [0.7, 5.2, 0.8], 'limestone')), box([0, y0 + 4.9, 38.2], [6.4, 0.5, 1], 'slate'), box([0, y0 + 3.9, 38.25], [4.3, 1.8, 0.22], 'timber'), box([0, y0 + 3.6, 38.1], [4.3, 0.16, 0.12], 'iron', { ghost: true }),
      post([0, y0 + 4.9, 38.2], 0.09, 1.5, 'iron', { seg: 10, ghost: true }), { shape: 'lathe', pos: [0, y0 + 6.3, 38.2], profile: [[0.52, 0], [0.68, 0]], thick: 0.1, mat: 'brass', ghost: true }, box([0, y0 + 6.28, 38.2], [1.2, 0.07, 0.07], 'brass', { ghost: true }),
      // The gutter.
      lengths.map(([a, b, arc, mat]) => cut(a, b, arc, mat)),
      Array.from({ length: Math.floor((E - 6) / 8.5) + 1 }, (_, i) => hoop(3 + i * 8.5, arcAt(3 + i * 8.5))), hoop(E - 0.5, 70),
      Array.from({ length: Math.floor((E - 14) / 13) + 1 }, (_, i) => trestle(9 + i * 13)),
      // The apron.
// two posts and their ropes sag across the hole, so that it can be seen from inside the gutter
    [-1, 1].flatMap((q) => { const x = lip[0] + q * 2.15, y = lip[1], z = lip[2] + 0.3; return [post([x, y - 0.6, z], 0.13, 2.5, 'iron', { seg: 12, ghost: true, rot: [-7, 0, q * -6] }), rope([x + q * 0.15, y + 1.7, z - 0.2], [ax + q * (W / 2 + 0.5), ay + 2.5, az - 1.2], 1.1, 0.09, { ghost: true })]; }),
    apron.part, kerbOn(apron.rim(1, apron.len - 7), 0.14, K), roots(apron, 2.5, apron.len - 3, 5, W + 0.4, 6, 0.9),
      [-1, 1].map((q) => [post([ax + q * (W / 2 + 0.5), ay - 1.4, az - 1.2], 0.2, 4.2, 'timber', { seg: 12 }), post([ax + q * (W / 2 + 0.5), ay + 2.8, az - 1.2], 0.26, 0.08, 'iron', { seg: 12 })]),
    ],
    feathers: [
      ...[8, 13, 18].map((s) => ({ at: at(s, 0, 0.7) })), ...[26, 30, 34, 38].map((s, i) => ({ at: at(s, 26 + 10 * Math.sin(i), 0.7) })), ...[52, 56, 60, 64].map((s) => ({ at: at(s, -22, 0.7) })),
      ...[74, 78, 82].map((s) => ({ at: at(s, 14, 0.7) })), ...[96, 101].map((s) => ({ at: at(s, 0, 0.7) })), { at: [ax, lip[1] + 1.1, lip[2] - 1.6] }, ...apron.trail(6, 17, 4, -0.6), { bunch: at(41, 66, 0.7) },
    ],
    goals: [{ pos: head.centre, yaw: yawOf(...out) }],
    route: [[0, y0 + 0.5, 28], ...Array.from({ length: Math.floor(E / 2.5) }, (_, i) => at(1.5 + i * 2.5, 0, 0.5)), at(E, 0, 0.5), [ax, lip[1] + 0.6, lip[2] - 1.8], ...apron.path(1.5, apron.len - 7), [head.centre[0] + out[0] * 1.2, ay + 0.5, head.centre[2] + out[1] * 1.2]],
  };
};

export default make();
