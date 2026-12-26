// Straight timber and hard corners. Rope and kerb mean safe; where they stop, slow down, or cut the corner on a gangplank.
// The gale has taken the rest of the old jetty and left one line of planks, the same hard corners, a plank wide.
import { yawOf, rnd, offset, ribbon, kerb, kerbOn, rope, box, post } from './kit.js';

const make = () => {
  const W = 3.7, W2 = 2.8;
  const road = ribbon({ points: [[0, 0, 6], [0, 0, -20], [10, 0, -34], [10, 0, -54], [-12, 0, -54], { p: [-12, 0, -80], w: W2 }], width: W, smooth: false, thick: 0.35, mat: 'timber' });
  const h = W / 2, c1 = 26, c2 = c1 + Math.hypot(10, 14), c3 = c2 + 20, c4 = c3 + 22, E = road.len;
  // Kerbed runs [side, from, to]; everything between them is open edge. After the first corner every corner has lost its outside.
  const runs = [[-1, 0, c1 + 3], [1, 0, c1 - 3], [-1, c2 - 5, c2 + 2.5], [1, c2 + 6, c3 - 3.4], [1, c3 + 4, c3 + 15], [-1, c4 + 4, c4 + 13]];
  const parts = [road.part];
  const pile = (x, z, up = 1.05, r = 0.2) => { const deep = 4 + 9 * rnd(x * 1.3 + z); parts.push(post([x, -deep, z], r, deep + up, 'timber', { r2: r * 1.2, seg: 12 }), post([x, up, z], r * 1.3, 0.07, 'iron', { seg: 12 })); };
  for (const [side, a, b] of runs) {
    parts.push(kerb(road, side, a, b, { h: 0.32, w: 0.26, mat: 'timber' }));
    // Pile heads outside the kerb, with slack rope between them.
    const line = offset(road.rim(side, a, b), side * 0.55), cum = [0];
    for (let i = 1; i < line.length; i++) cum.push(cum[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][2] - line[i - 1][2]));
    const at = (s) => { let i = 1; while (i < cum.length - 1 && cum[i] < s) i++; const k = (s - cum[i - 1]) / (cum[i] - cum[i - 1]); return line[i].map((v, j) => line[i - 1][j] + (v - line[i - 1][j]) * k); };
    const marks = cum.flatMap((s, i) => (i ? Array.from({ length: Math.max(1, Math.round((s - cum[i - 1]) / 4.5)) }, (_, j) => cum[i - 1] + ((s - cum[i - 1]) * (j + 1)) / Math.max(1, Math.round((s - cum[i - 1]) / 4.5))) : [0]));
    const heads = marks.map(at);
    heads.forEach(([x, , z], i) => { pile(x, z); if (i) parts.push(rope([heads[i - 1][0], 0.92, heads[i - 1][2]], [x, 0.92, z], 0.13)); });
  }
  for (let s = 3, i = 0; s < E; s += 6.5, i++) { // cross-beams and braces under the deck
    const p = road.at(s), [dx, dz] = road.dir(s);
    parts.push(box([p[0], -0.36, p[2]], [W + 1, 0.4, 0.4], 'timber', { rot: [0, yawOf(dx, dz), 0], ghost: true }));
  }
  // Where the rope is gone the piles are snapped off below the deck, so the open edges still stand on something.
  for (const [s, side] of [[c1 + 9, 1], [c1 + 9, -1], [c3 - 9, -1], [c3 + 2, 1], [c3 + 12, -1], [c4 - 5, -1], [c4, -1], [c4 + 11, 1], [c4 + 19, -1], [c4 + 19, 1]]) {
    const [x, , z] = road.at(s, side * (h - 0.35)), deep = 5 + 7 * rnd(s + side);
    parts.push(post([x, -deep, z], 0.21, deep - 0.4, 'timber', { r2: 0.25, seg: 12, ghost: true }));
  }
  // Gangplanks across the inside of the last two corners. Their ends are cut to the deck edge, so nothing overlaps.
  const plank = (o) => ({ shape: 'poly', outline: o, thick: 0.16, mat: 'timber' });
  const zA = -54 + h, zB = -54 - h;
  const half = (z) => -12 + h - ((W - W2) / 2) * ((-54 - z) / 26); // the last leg tapers
  const p1 = plank([[10 - h, -41], [10 - h, -43.1], [1.2, zA], [-0.9, zA]]);
  const p2 = plank([[-1.2, zB], [-2.9, zB], [half(-63.2), -63.2], [half(-64.9), -64.9]]);
  // The head of the jetty: a square landing with the mooring bell.
  const Z = -80;
  parts.push(p1, p2, box([-12, 0, Z - 4.5], [11, 0.35, 9], 'timber'));
  const rimH = [[-13.4, 0, Z], [-17.5, 0, Z], [-17.5, 0, Z - 9], [-6.5, 0, Z - 9], [-6.5, 0, Z], [-10.6, 0, Z]];
  parts.push(kerbOn(rimH, -0.12, { h: 0.32, w: 0.26, mat: 'timber' }));
  for (const [x, z] of [[-18.1, Z - 0.5], [-18.1, Z - 9.6], [-5.9, Z - 9.6], [-5.9, Z - 0.5], [-12, Z - 9.7]]) parts.push(post([x, -9 - 4 * rnd(x + z), z], 0.3, 10.4 + 4 * rnd(x + z), 'timber', { r2: 0.34, seg: 14 }), post([x, 1.4, z], 0.38, 0.09, 'iron', { seg: 14 }));

  // The gale's way: straight on where the jetty turns, along the one stringer that is left of the old arm.
  const G = 0.95, old = ribbon({ points: [[10, 0, zB], [10, 0, -65.5], [18, 0, -66.5], [18, 0, -78]], width: G, smooth: false, thick: 0.26, mat: 'timber' });
  const L = -78, pad = [18, 0, L - 3];
  parts.push(old.part, box(pad, [5, 0.35, 6], 'timber'), kerbOn([[20.5, 0, L - 2], [20.5, 0, L - 6], [15.5, 0, L - 6], [15.5, 0, L - 2]], 0.12, { h: 0.32, w: 0.26, mat: 'timber' }));
  for (const [x, z] of [[15.1, L - 6.4], [20.9, L - 6.4], [15.1, L - 1.6], [20.9, L - 1.6]]) pile(x, z, 1.2, 0.26);
  // Piles in pairs under the stringer, some still joined by a cap beam, some leaning.
  for (let s = 2.5, i = 0; s < old.len; s += 4.2, i++) {
    const p = old.at(s), [dx, dz] = old.dir(s), deep = 5 + 6 * rnd(i + 3.3), n = [-dz, dx];
    parts.push(box([p[0], -0.27, p[2]], [i % 3 === 1 ? 1.5 : 2.6, 0.3, 0.34], 'timber', { rot: [0, yawOf(dx, dz), 0], ghost: true }));
    for (const q of i % 3 === 1 ? [0] : [-0.75, 0.75]) parts.push(post([p[0] + n[0] * q, -deep, p[2] + n[1] * q], 0.19, deep - 0.4, 'timber', { r2: 0.22, seg: 12, ghost: true, rot: [(rnd(i + q) - 0.5) * 5, 0, (rnd(i * 2 + q) - 0.5) * 6] }));
  }
  const toTurn = [...road.path(9, c1), ...road.path(c1, c2), ...road.path(c2, c3 - 1)];
  return {
    id: 'long-jetty', time: 42,
    start: { pos: [0, 0.5, 3], yaw: 0 }, killY: -11, parts,
    feathers: [...road.trail(9, 23, 5), ...road.trail(c1 + 3, c2 - 3, 4), ...road.trail(c3 + 5, c3 + 9, 2), ...road.trail(c4 + 5, E - 1, 6), { bunch: [3.8, 0.7, -47] }, ...old.trail(4, 14, 4)],
    goals: [{ pos: [-12, 0, Z - 5], yaw: 0 }, { pos: [18, 0, L - 3.4], yaw: 0, type: 'gale', skip: 2 }],
    route: [...toTurn, ...road.path(c3, c4), ...road.path(c4, E), [-12, 0.5, Z - 6]],
    galeRoute: [...toTurn, ...old.path(0, old.len), [18, 0.5, L - 4.4]],
  };
};

export default make();
