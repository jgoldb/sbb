// A mine's ore cars, still going round on what the wind left in them. You stand in the middle of one ring and the bell in the middle of the other.
// Every car has one side let down and the next car has the other: get on, go forward a car, and get off where the siding is.
import { random, polar, add, lerp, yawTo, sector, crag, limb, rope, link, trail, centred } from './kit.js';

const DEG = Math.PI / 180, W = 2.4, GAP = 0.22, g = { ghost: true, kind: 'decor' };

/** n cars (an even number) on a ring of radius r, coupled into one body. period < 0 runs clockwise. The even cars are open on the inside, the odd ones on the outside. */
function convoy(id, c, r, n, period, hitch) {
  const pitch = 360 / n, half = pitch / 2 - (hitch / 2 / r) / DEG, a = r - W / 2, b = r + W / 2, R = random(n), group = [];
  for (let i = 0; i < n; i++) {
    const m = i * pitch, open = i % 2 ? 1 : -1, s = (r0, r1, d0, d1, y, thick, mat, o) => group.push({ shape: 'poly', outline: sector(r0, r1, m + d0, m + d1, 4), pos: [0, y, 0], thick, mat, ...o });
    s(a, b, -half, half, 0, 0.3, 'timber');
    if (open > 0) s(a, a + 0.13, -half, half, 0.56, 0.86, 'iron'); else s(b - 0.13, b, -half, half, 0.56, 0.86, 'iron');
    // The side that is let down hangs on its hinges, clear of the sidings.
    s(open > 0 ? b - 0.02 : a - 0.05, open > 0 ? b + 0.05 : a + 0.02, -half + 1, half - 1, -0.1, 0.62, 'iron', g);
    s(r - 0.27, r + 0.27, half - 0.4, pitch - half + 0.4, -0.004, 0.14, 'iron'); // drawbar and its tread plate: the way across
    // Running gear.
    s(r - 0.75, r - 0.55, -half + 0.6, half - 0.6, -0.3, 0.26, 'iron', g); s(r + 0.55, r + 0.75, -half + 0.6, half - 0.6, -0.3, 0.26, 'iron', g);
    for (const d of [-half * 0.56, half * 0.56]) for (const q of [-0.72, 0.72]) group.push({ shape: 'post', r: 0.33, h: 0.12, seg: 20, pos: polar([0, -0.68, 0], r + q - 0.06, m + d), rot: [0, m + d, -90], mat: 'iron', ...g });
    // What was left in the bottom when it was tipped, against the side that is up.
    for (let k = 0; k < 5; k++) { const q = 0.1 + R() * 0.13; group.push({ shape: 'box', size: [q * 1.7, q * 1.5, q * 2.1], pos: polar([0, q * 1.1, 0], open > 0 ? a + 0.15 + q * 0.8 : b - 0.15 - q * 0.8, m + (R() - 0.5) * half * 1.7), rot: [R() * 40 - 20, R() * 180, R() * 40 - 20], mat: k % 2 ? 'terracotta' : 'copper', ...g }); }
  }
  return { id, pos: c, move: { type: 'spin', axis: 'y', period }, group };
}

/** The line itself: two rails on sleepers, and the trestles that are left under it. All of it hangs below the cars and nothing can come to rest on it. */
function line(c, r, seed, skip) {
  const R = random(seed), out = [], y = -1.03;
  for (const q of [-0.72, 0.72]) out.push({ shape: 'track', closed: true, width: 0.1, thick: 0.16, mat: 'iron', points: Array.from({ length: 40 }, (_, i) => polar([c[0], c[1] + y, c[2]], r + q, i * 9)), ...g });
  for (let i = 0; i < 60; i++) if (R() > 0.12) out.push({ shape: 'box', size: [2.3 + R() * 0.3, 0.16, 0.26], pos: polar([c[0], c[1] + y - 0.16, c[2]], r + (R() - 0.5) * 0.12, i * 6), rot: [0, i * 6 + (R() - 0.5) * 5, 0], mat: 'timber', ...g });
  for (let i = 0; i < 9; i++) {
    const d = i * 40 + 12; if (skip(d)) continue;
    const at = (q, h) => polar([c[0], c[1] + h, c[2]], r + q, d), deep = 3.5 + R() * 2.5;
    out.push(limb([at(-1.5, -1.3 - deep), at(-0.8, -1.3)], 0.13, 0.13, 'timber', g), limb([at(1.5, -1.3 - deep), at(0.8, -1.3)], 0.13, 0.13, 'timber', g), limb([at(-1.45, -1.1 - deep), at(0.95, -2.3)], 0.06, 0.06, 'iron', g), limb([at(1.45, -1.1 - deep), at(-0.95, -2.3)], 0.06, 0.06, 'iron', g), crag(at(0, -1.3 - deep), 1.7, 3 + R() * 3, seed + i).map((p) => ({ ...p, ghost: true })));
  }
  return out;
}

/** The winding tower over the shaft: four splayed legs, a raking pair behind, and the sheave the rope still runs over. Drawn only. */
function headframe(p, yaw, h) {
  const at = (x, z, k) => [x * (2.6 - 1.5 * k), h * k, z * (2.6 - 1.5 * k)], C = [[-1, -1], [1, -1], [1, 1], [-1, 1]], bar = (a, b, r, mat = 'timber') => limb([a, b], r, r, mat, g), wheel = 1.5, hub = [0, h + 1.9, 0];
  return { pos: p, rot: [0, yaw, 0], group: [
    C.map(([x, z]) => bar(at(x, z, 0), at(x, z, 1), 0.17)), [-1, 1].map((x) => bar([x * 2.4, -1.5, 7.5], at(x, 0.6, 0.98), 0.16)),
    { shape: 'box', size: [6.4, 0.6, 2.2], pos: [0, -1.35, 7.6], mat: 'sandstone', ...g }, crag([0, -1.8, 7.6], 1.5, 5, 509).map((p) => ({ ...p, ghost: true })),
    [0.02, 0.34, 0.66, 0.98].flatMap((k, i, K) => C.flatMap(([x, z], j) => { const [X, Z] = C[(j + 1) % 4]; return [bar(at(x, z, k), at(X, Z, k), 0.11), i < 3 && bar(at(x, z, k), at(X, Z, K[i + 1]), 0.05, 'iron'), i < 3 && bar(at(X, Z, k), at(x, z, K[i + 1]), 0.05, 'iron')]; })),
    { shape: 'box', size: [3, 0.16, 3], pos: [0, h + 0.1, 0], mat: 'timber', ...g }, [-0.45, 0.45].map((x) => [bar([x, h, -0.9], [x, h + 1.9, 0], 0.09, 'iron'), bar([x, h, 0.9], [x, h + 1.9, 0], 0.09, 'iron')]),
    { shape: 'track', closed: true, width: 0.2, thick: 0.12, mat: 'iron', points: Array.from({ length: 28 }, (_, i) => [0, hub[1] + wheel * Math.cos((i * Math.PI) / 14), wheel * Math.sin((i * Math.PI) / 14)]), ...g },
    Array.from({ length: 8 }, (_, i) => bar(hub, [0, hub[1] + wheel * 0.95 * Math.cos((i * Math.PI) / 4), wheel * 0.95 * Math.sin((i * Math.PI) / 4)], 0.045, 'iron')),
    rope([[0, hub[1], -wheel - 0.05], [0, h * 0.5, -wheel - 0.05], [0, -3, -wheel - 0.05]], 0.08), rope([[0, hub[1] + wheel * 0.75, wheel * 0.72], [0.3, h * 0.55, 5], [1, 1.5, 8.2], [1.6, 0.4, 9.6]], 0.08),
  ] };
}

function oreLine() {
  const C1 = [0, 0, 0], R1 = 11, R2 = 9, PHI = 35, UP = 1.2, parts = [];
  const quay = (c, r0, r1, a, h, y, seed) => { parts.push({ shape: 'poly', outline: sector(r0, r1, a - h, a + h, 4), thick: 1, pos: [c[0], y, c[2]], mat: 'sandstone' }, crag(polar([c[0], y - 0.95, c[2]], (r0 + r1) / 2, a), Math.min(r1 - r0, r1 * h * DEG * 2) * 0.42, 8, seed)); };
  // Ring one. It runs clockwise: from the quay on the left, across the front, to the siding on the right.
  const in1 = R1 - W / 2 - GAP, out1 = R1 + W / 2 + GAP, A1 = 196;
  parts.push({ shape: 'disc', r: 3.6, h: 1.1, seg: 40, pos: C1, mat: 'terracotta' }, crag([0, -1, 0], 3, 10, 501), link(polar([0, -0.006, 0], 3.3, A1), polar([0, -0.006, 0], in1 - 2.9, A1), 3, { mat: 'timber', thick: 0.5 }));
  quay(C1, in1 - 3.2, in1, A1, 24, 0, 502);
  parts.push(convoy('cars1', [0, -0.006, 0], R1, 12, -17.4, 1.2), line(C1, R1, 510, (d) => Math.abs(d - PHI) < 24 || Math.abs(d - 104) < 14));
  quay(C1, out1, out1 + 4, PHI, 22, -0.012, 503);
  // A siding that goes nowhere, on the far side of the ring. Whoever gets off here has to get on again.
  quay(C1, out1, out1 + 2.5, 104, 9, -0.012, 507);
  // The belt that fed the cars. It still runs, and it runs at you.
  const b0 = polar([0, -0.02, 0], out1 + 3.75, PHI), LB = 12, b1 = polar([0, UP, 0], out1 + 3.75 + LB, PHI), yaw = yawTo(b0, b1), bl = Math.hypot(LB, UP + 0.02), bm = lerp(b0, b1, 0.5), pitch = Math.asin((UP + 0.02) / bl) / DEG;
  parts.push({ pos: bm, rot: [pitch, yaw, 0], group: [
    { shape: 'box', size: [2.5, 0.24, bl], pos: [0, 0, 0], mat: 'iron', conveyor: [0, 0, 2.3] },
    ...[-1, 1].map((s) => ({ shape: 'box', size: [0.16, 0.42, bl - 0.6], pos: [s * 1.35, -0.03, 0], mat: 'timber', kind: 'decor' })),
    ...Array.from({ length: 9 }, (_, i) => ({ shape: 'post', r: 0.13, h: 2.6, seg: 12, pos: [-1.3, -0.4, -bl / 2 + 0.8 + (i * (bl - 1.6)) / 8], rot: [0, 0, -90], mat: 'iron', ...g })),
  ] });
  // Ring two, the other way about: on from outside, off into the middle.
  const C2 = polar([0, UP - 0.012, 0], out1 + 3.75 + LB + 14.4, PHI), in2 = R2 - W / 2 - GAP, out2 = R2 + W / 2 + GAP, A2 = PHI + 180, A3 = A2 + 185;
  quay(C2, out2, 14.6, A2, 24, UP - 0.006, 504);
  parts.push(convoy('cars2', C2, R2, 10, 12.2, 1.2), line(C2, R2, 530, (d) => Math.abs(d - A2) < 26));
  quay(C2, in2 - 3, in2, A3, 26, C2[1] - 0.006, 505);
  parts.push(link(polar([C2[0], C2[1] - 0.012, C2[2]], in2 - 2.8, A3), polar([C2[0], C2[1] - 0.012, C2[2]], 2.7, A3), 2.6, { mat: 'timber', thick: 0.5 }), { shape: 'disc', r: 3, h: 1.1, seg: 40, pos: add(C2, [0, -0.006, 0]), mat: 'terracotta' }, crag(add(C2, [0, -1, 0]), 2.5, 11, 506));
  const H = polar(C2, 17.5, PHI + 28, UP - 3);
  parts.push(headframe(H, PHI + 10, 13), { shape: 'disc', r: 4.6, h: 0.9, seg: 36, pos: H, mat: 'sandstone', ...g }, crag(add(H, [0, -0.8, 0]), 3.9, 9, 508).map((p) => ({ ...p, ghost: true })));
  const arc = (c, r, a, b, n) => Array.from({ length: n + 1 }, (_, i) => polar(c, r, a + ((b - a) * i) / n));
  const ride1 = arc(C1, R1, A1 - 14, PHI + 10, 12), ride2 = arc(C2, R2, A2 + 14, A3 - 10, 12);
  const route = [polar(C1, 4, A1), polar(C1, in1 - 1.2, A1), ...ride1, polar(C1, out1 + 1.6, PHI), b0, b1, polar(C2, out2 + 1.6, A2), ...ride2, polar(C2, in2 - 1.4, A3), polar(C2, 1, A3), polar(C2, -1.6, A3)].map((p) => add(p, [0, 0.5, 0]));
  return {
    parts, start: { pos: polar([0, 0.5, 0], -1.4, A1), yaw: A1 - 90 }, time: 50, killY: -11,
    feathers: [
      ...[2, 5, 8, 11].map((i) => ({ at: polar([0, 0.7, 0], R1, i * 30 + 15), on: 'cars1' })), ...[1, 4, 7].map((i) => ({ at: polar([0, 0.7, 0], R2, i * 36 + 18), on: 'cars2' })),
      { bunch: polar([0, 0.73, 0], out1 + 1.6, 104) }, trail([polar(C1, in1 - 0.7, A1 + 14), polar(C1, in1 - 0.7, A1 - 14)], 4), trail([polar(C2, out2 + 0.8, A2 - 14), polar(C2, out2 + 0.8, A2 + 14)], 4),
      trail([lerp(b0, b1, 0.12), lerp(b0, b1, 0.9)], 6),
    ],
    goals: [{ pos: polar(add(C2, [0, -0.006, 0]), -0.6, A3), yaw: A3 + 90 }],
    route,
  };
}

export default centred({ id: 'ore-line', ...oreLine() });
