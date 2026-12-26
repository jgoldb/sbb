// One great curve. Speed holds you on the bank, the swells break it, then the bollards ask for it back.
import { polar, yawOf, arc, offset, ribbon, kerb, kerbOn, roundHead, headKerb, bollard, roots } from './kit.js';

const make = () => {
  const X = -36, W = 4.7, W2 = 3.85, R1 = 36, C1 = [X + R1, -4], bank = 13, K = { mat: 'slate', h: 0.35 };
  const ease = (k) => Math.min(1, Math.min(k, 1 - k) * 4.5);
  // h: heading along the swells, r: its right. Both curves end in a short level straight, so the joints are square.
  const deg = (a) => a * Math.PI / 180, h = [-Math.sin(deg(240)), Math.cos(deg(240))], r = [-h[1], h[0]];
  const E = polar(C1[0], C1[1], R1, 240, -2.4), P = [E[0] + h[0] * 1.2, -2.4, E[2] + h[1] * 1.2];
  const A = ribbon({ width: W, thick: 1.6, mat: 'limestone', points: [{ p: [X, 0, 10] }, { p: [X, 0, 3] }, ...arc(C1[0], C1[1], R1, 180, 240, 9, (k) => -2.4 * k * k * (3 - 2 * k), (k) => ({ bank: bank * ease(k) })), { p: P }] });
  const L = 26, yaw = yawOf(...h);
  const Q = [P[0] + h[0] * L, -2.4, P[2] + h[1] * L], R2 = 27, J = [Q[0] + h[0] * 1.2, -2.4, Q[2] + h[1] * 1.2], C2 = [J[0] + r[0] * R2, J[2] + r[1] * R2];
  const endA = 306, h2 = [-Math.sin(deg(endA)), Math.cos(deg(endA))], endP = polar(C2[0], C2[1], R2, endA, -1.2);
  const head = roundHead(endP, h2, 7, W2);
  const B = ribbon({ width: W, thick: 1.6, mat: 'limestone', points: [{ p: Q, w: W }, ...arc(C2[0], C2[1], R2, 240, endA, 9, (k) => -2.4 + 1.2 * k * k * (3 - 2 * k), (k) => ({ bank: 6 * ease(k), w: W - (W - W2) * Math.min(1, k * 3) })), ...head.points.slice(1)] });
  const SWELL = 0.36, SKEW = 2.45;
  // Three swells lying askew: they push sideways as well as up. Flat at both ends, where they meet the stone.
  const swell = (x, z) => { const s = L / 2 - z, w = Math.max(0, Math.min(1, Math.min(s, L - s) / 4)), e = w * w * (3 - 2 * w); return SWELL * e * (1 - Math.cos((s + x * SKEW - 1) * 2 * Math.PI / 7.6)); };
  const mid = [(P[0] + Q[0]) / 2, -2.4, (P[2] + Q[2]) / 2];
  const field = (s, x, up) => [P[0] + h[0] * s + r[0] * x, -2.4 + swell(x, L / 2 - s) + up, P[2] + h[1] * s + r[1] * x];
  const lamps = [[8, -1], [13.5, 0.85], [19, -0.85], [24.5, 0.8]];
  return {
    id: 'breakwater', time: 40,
    start: { pos: [X, 0.5, 6], yaw: 0 }, killY: -13,
    // The last wave, still broken over the wall: src/render/stage draws it along this line, the outer top edge of the wall.
    wave: { path: offset(A.rim(-1, 9, 42), -0.7) },
    parts: [
      A.part, kerb(A, -1, 0, A.len, { mat: 'slate', h: 1.15, w: 0.7, deep: 0.9 }), kerb(A, 1, 0, 14, K),
      kerbOn([[X - W / 2, 0, 10], [X + W / 2, 0, 10]], 0.16, K), roots(A, 6, A.len - 4, 8, W + 0.6, 8, 1.5),
      // Tucked 10 cm and 5 mm under the stone at both ends, which closes the joint.
      { shape: 'field', pos: [mid[0], mid[1] - 0.005, mid[2]], rot: [0, yaw, 0], size: [W, L + 0.2], seg: [18, 80], fn: swell, thick: 1.4, mat: 'slate' },
      B.part, kerb(B, -1, 0, 9, { mat: 'slate', h: 0.4, w: 0.32 }), headKerb(B, B.len - 11.6, K), roots(B, 4, B.len - 4, 8, W2, 8, 1.4),
      lamps.map(([s, x]) => { const [px, py, pz] = B.at(s, x, -0.15); return bollard([px, py, pz], 0.42, 0.82); }), // lower than the ball, so the way on shows over them
    ],
    feathers: [
      ...A.trail(12, A.len - 4, 7, (k) => -1.6 * Math.sin(k * Math.PI)), ...[3.5, 7.3, 14.9, 18.7].map((s) => ({ at: field(s, 0, 0.7) })),
      ...lamps.map(([s, x]) => ({ at: B.at(s, -x * 0.9, 0.7) })), { bunch: field(21.5, 1.9, 0.7) }, { bunch: A.at(32, 1.85, 0.7) },
    ],
    goals: [{ pos: head.centre, yaw: yawOf(...h2) }],
    route: [...A.path(9, A.len), ...Array.from({ length: 9 }, (_, i) => field(1.5 + i * 2.9, 0, 0.5)), ...B.path(0.5, 5), ...lamps.map(([s, x]) => B.at(s, -x * 0.75, 0.5)), ...B.path(28, B.len - 8), [head.centre[0] + h2[0], -0.7, head.centre[2] + h2[1]]],
  };
};

export default make();
