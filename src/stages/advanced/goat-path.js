// A ledge round a butte, and it leans the wrong way. Under the wall lies scree: slow, safe, and where the rocks come down.
// Out along the edge the stone is bare and quick.
import { random, polar, add, lerp, toward, yawTo, torn, SUNK, crag, trail, centredGale } from './kit.js';

const DEG = Math.PI / 180;

function goatPath() {
  const A0 = -90, A1 = 226, TOP = 11, IN = 1.5, OUT = 2, LEAN = 8.1;
  const face = (y) => 20 - 0.55 * y; // the butte's radius at a height
  const parts = [], u = (a) => (a - A0) / (A1 - A0), ease = (k) => { const q = Math.max(0, Math.min(1, k)); return q * q * (3 - 2 * q); };
  const lean = (a) => (LEAN - 4.5 * ease((150 - a) / 130)) * ease((a - A0) / 26) * ease((A1 - a) / 30), high = (a) => TOP * Math.max(0, u(a));
  /** A point on the ledge: s metres out from the foot of the wall, `up` above the stone. */
  const on = (a, s, up = 0) => { const y = high(a), b = lean(a) * DEG; return polar([0, 0, 0], face(y) + s * Math.cos(b) + up * Math.sin(b), a, y - s * Math.sin(b) + up * Math.cos(b)); };
  // Where the edge has gone: [angle, half its length in degrees, how much is missing].
  const BITES = [[14, 13, 1.2], [106, 14, 1.45], [197, 12, 1.15]], gone = (a) => BITES.reduce((q, [b, h, d]) => q + d * ease(1.6 - (1.6 * Math.abs(a - b)) / h), 0), wide = (a) => OUT + 1.3 * ease((95 - a) / 110) - gone(a);
  const strip = (s0, s1, o) => ({ shape: 'track', points: Array.from({ length: 80 }, (_, i) => { const a = A0 + ((A1 - A0) * i) / 79, e = s1(a); return { p: on(a, (s0 + e) / 2), w: e - s0, bank: lean(a) }; }), ...o });
  parts.push(strip(0, () => IN, { mat: 'sand', thick: 0.9, grip: 4 }), strip(IN, (a) => IN + wide(a), { mat: 'terracotta', thick: 1.1 }));
  // The butte: a cone that every part of the ledge touches, flaring into talus below.
  parts.push({ shape: 'post', r: face(-14), r2: face(TOP), h: TOP + 14, seg: 72, pos: [0, -14 - SUNK, 0], mat: 'sandstone' }, crag([0, -13.6, 0], 24, 22, 301, 'sandstone', 14));
  // Start: a broken shelf that runs into the ledge.
  const s0 = on(A0, (IN + OUT) / 2);
  parts.push({ ...torn(5.4, 8, 302, { thick: 1.3, mat: 'terracotta' }), pos: add(s0, [-4, -SUNK, 0.4]), rot: [0, -90, 0] }, crag(add(s0, [-4, -1.2, 0.4]), 2.5, 9, 302));
  // Old falls lie on the scree and push you out on to the bare stone.
  // Blocks, because the butte is laid down in beds and breaks along them.
  const R = random(77), lump = (q, p, rot, mat, two) => ({ pos: p, rot, group: [{ shape: 'box', size: [q * 1.5, q * 1.15, q * 1.2], pos: [0, q * 0.575, 0], mat }, two && { shape: 'box', size: [q * 1.05, q * 1.25, q * 1.3], pos: [q * 0.16, q * 0.68, -q * 0.05], rot: [28, 38, 14], mat }] });
  for (const a of [-42, 44, 136]) for (const [da, s, q] of [[0, 0.55, 0.88], [-3.6, 0.4, 0.62], [3.4, 0.45, 0.68], [0.8, 1.25, 0.48]]) parts.push(lump(q, on(a + da, s, q * 0.35), [R() * 50, R() * 360, R() * 50], 'sandstone'));
  // And three places where it is still falling. A rock comes out of the face, crosses the ledge and drops into the talus.
  [[-6, 5.2, 0], [80, 5, 0.45], [168, 4.8, 0.2]].forEach(([a, period, phase], i) => {
    const q = 0.82, c = on(a, 1.2, q), p = (r, y) => polar([0, 0, 0], r, a, y), y = high(a), pts = [p(face(y + 5.2) - 1.3, y + 5.2), p(face(y + 4.4) + 0.5, y + 4.4), on(a, 0.75, q), on(a, IN + OUT + 0.2, q), p(face(y - 4) + 2.6, y - 4), p(face(y - 9) - 1.4, y - 9)];
    parts.push({ id: `rock${i}`, pos: c, move: [{ type: 'path', closed: true, period, phase, pts: pts.map((v) => v.map((x, k) => x - c[k])) }, { type: 'spin', axis: [Math.sin(a * DEG), 0, Math.cos(a * DEG)], period: 1.1 }], group: [
lump(q, [0, 0, 0], [20, 40, 10], 'terracotta', true)] });
  });
  // The old path: it has come away from the butte altogether and leans twice as far.
  const G0 = 178, g0 = on(G0, IN + OUT - 0.5), T = [-Math.sin(G0 * DEG), 0, -Math.cos(G0 * DEG)], N = [-Math.cos(G0 * DEG), 0, Math.sin(G0 * DEG)];
  const old = Array.from({ length: 9 }, (_, i) => { const d = i * 2.4; return g0.map((v, k) => v + T[k] * d + N[k] * (d * d) / 60 + (k === 1 ? 0.112 * d - 0.0022 * d * d - SUNK - (i > 6 ? 0.75 : i > 3 ? 0.4 : 0) : 0)); });
  // It is in three pieces now, each hanging a little lower than the last: it takes way to cross the breaks, and way is what the lean punishes.
  const piece = (i, j, w0, w1, b0, b1, cut0, cut1) => { const q = old.slice(i, j + 1).map((p) => [...p]); if (cut0) q[0] = toward(q[0], q[1], cut0); if (cut1) q[q.length - 1] = toward(q.at(-1), q.at(-2), cut1); parts.push({ shape: 'track', thick: 0.8, mat: 'terracotta', points: q.map((p, k) => ({ p, w: w0 + ((w1 - w0) * k) / (j - i), bank: b0 + ((b1 - b0) * k) / (j - i) })) }); };
  piece(0, 3, 2, 1.35, LEAN, LEAN + 4, 0, 0); piece(4, 6, 1.05, 1.05, LEAN + 5, LEAN + 5, -0.8, 0); piece(7, 8, 1.2, 1.4, 7, 1, -0.7, 0);
  const last = old[8], dir = yawTo(old[7], last), pin = add(last, [-Math.sin(dir * DEG) * 2.4, SUNK, -Math.cos(dir * DEG) * 2.4]);
  parts.push({ shape: 'disc', r: 2.6, h: 1, seg: 32, pos: pin, mat: 'sandstone' }, crag(add(pin, [0, -0.9, 0]), 2.2, 13, 304));
  const line = (s, a, b, n) => Array.from({ length: n + 1 }, (_, i) => on(a + ((b - a) * i) / n, s));
  /** The quick line for the greedy: a ball's radius from wherever the edge is. */
  const brink = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => { const q = a + ((b - a) * i) / n; return on(q, IN + wide(q) - 0.6); });
  // A spall that has started away from the edge and got no further.
  parts.push({ shape: 'track', points: [on(66, IN + OUT - 0.5, -SUNK), on(66, IN + OUT + 2.7, -SUNK)], smooth: false, width: 1.35, thick: 0.75, mat: 'terracotta' }, crag(on(66, IN + OUT + 1.5, -0.7), 0.8, 3.4, 305));
  const way = [...Array.from({ length: 41 }, (_, i) => { const a = A0 + ((A1 - 14 - A0) * i) / 40; return on(a, 2.2 - 0.75 * Math.min(1, gone(a))); }), on(A1 - 6, 1), polar([0, TOP, 0], 10.5, A1 - 1, TOP)].map((p) => add(p, [0, 0.5, 0])), bell = polar([0, 0, 0], 5, A1 + 12, TOP);
  const cut = Math.floor((41 * (G0 - A0)) / (A1 - 14 - A0));
  return {
    parts, start: { pos: add(s0, [-5.6, 0.5, 0.4]), yaw: -90 }, time: 45, killY: -13,
    feathers: [trail(brink(-66, -16, 5), 6), trail(brink(2, 56, 6), 6), trail(line(0.8, 92, 116, 4), 4), trail(brink(140, 160, 4), 3), { bunch: add(on(66, IN + OUT + 2), [0, 0.72, 0]) }],
    goals: [{ pos: bell, yaw: yawTo(way.at(-1), bell) }, { pos: pin, yaw: dir, type: 'gale', skip: 1 }],
    route: [...way, add(lerp(way.at(-1), bell, 1.25), [0, 0, 0]).map((v, i) => (i === 1 ? TOP + 0.5 : v))],
    galeRoute: [...way.slice(0, cut), ...old.map((p) => add(p, [0, 0.5, 0])), add(pin, [-Math.sin(dir * DEG), 0.5, -Math.cos(dir * DEG)])],
  };
}

export default centredGale({ id: 'goat-path', ...goatPath() });
