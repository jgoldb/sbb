// Ride the great wheel from the bottom and leave it at three o'clock; the ledge is only level for a moment. Then a smaller,
// quicker wheel, going down. Stay on the first one to the top and there are two more, one over the other: small, quick, no
// kerbs on their plates and only a board to wait on. They lift you to the gale gate.
import { arc, centre, lift, trail, box, track, beam, root, keel, wheelPath } from './kit.js';

function theWheel() {
  // The plates of the great wheel are cradles: a low iron kerb in front and behind, open to the side you get on and off.
  const plate = (id, c, pts, i, n, period, s, kerb) => ({ id, pos: c, move: { type: 'path', closed: true, pts, period, phase: i / n }, group: [
    box(0, 0, 0, s, s, 0.7, 'marble'), kerb ? [-1, 1].map((k) => box(k * (s / 2 - 0.12), 0.34, 0, 0.24, s - 0.02, 0.6, 'iron')) : null] });
  // Rim, spokes and pins. Its centre sits half a plate lower so the pins meet the middle of the plates.
  const frame = (c, r, n, period, axis, face, back) => {
    const rot = axis === 'z' ? [90, 0, 0] : [0, 0, 90], put = (k) => (axis === 'z' ? [0, 0, k] : [k, 0, 0]);
    const spoke = (i) => { const a = (i / n) * 360; return axis === 'z' ? [0, 0, a] : [a, 0, 0]; };
    return { pos: [c[0], c[1] - 0.35, c[2]], move: { type: 'spin', axis, period }, group: [
      { shape: 'disc', r: r + 0.55, inner: r - 0.25, h: 0.5, seg: 72, rot, pos: put(back + 0.25), mat: 'iron' }, { shape: 'disc', r: r * 0.62, inner: r * 0.56, h: 0.4, seg: 56, rot, pos: put(back + 0.2), mat: 'brass' },
      { shape: 'post', r: 1.1, h: 1.8, rot, pos: put(back - 0.9), mat: 'brass' },
      Array.from({ length: n }, (_, i) => ({ rot: spoke(i), pos: [0, 0, 0], group: [
        { ...box(0, -0.6, 0, axis === 'z' ? 0.32 : 0.3, axis === 'z' ? 0.3 : 0.32, r - 0.4, 'iron'), pos: axis === 'z' ? [0, -0.6, back] : [back, -0.6, 0] },
        { shape: 'post', r: 0.2, h: Math.abs(back - face) - 0.05, rot: axis === 'z' ? [90, 0, 0] : [0, 0, -90], pos: axis === 'z' ? [0, -r, Math.min(back, face)] : [Math.min(back, face) + 0.05, -r, 0], mat: 'brass', seg: 12 }] })),
    ] };
  };
  const r1 = 13, n1 = 12, p1 = 26, s1 = 4.6, z1 = -4.05 - s1 / 2, C1 = [0, r1, z1];
  const L1 = [r1 + 1, r1, z1 + s1 / 2 + 0.3 + 2.2]; // ledge at three o'clock, beside the wheel
  const r2 = 8, n2 = 6, p2 = 23, C2 = [40, 12.5 - r2, -26], s2 = 3.2;
  const T2 = [C2[0] - s2 / 2 - 0.3 - 2.5, 12.5, C2[2]]; // step to the top of the second wheel
  const path = [[L1[0] + 4, r1, L1[2]], [L1[0] + 6.5, r1, L1[2]], [29, 13.6, -9], [30.5, 13.4, -17], [T2[0] - 5.4, 12.8, -24.6], [T2[0] - 3.8, 12.55, C2[2]], [T2[0] - 2.5, 12.5, C2[2]]];
  const E = [C2[0], C2[1], C2[2] - r2 - s2 / 2 - 0.3 - 5];
  // Twelve o'clock: a shelf over the place you started from, a board, the first small wheel, a second board that starts at its three
  // o'clock, the second wheel, and back over the first board to the gate. All of it but the shelf hangs clear of the floors below.
  const top = 2 * r1, S = [-1, top, z1 + s1 / 2 + 0.3 + 2], r3 = 5, n3 = 5, p3 = 10, s3 = 1.5, bw = 0.85, x1 = -13.8, x2 = x1 + 4;
  const C3 = [x1 - 0.25 - s3 / 2, top + r3, S[2]], Q = [x1, top + r3, C3[2] + r3], C4 = [x2 + 0.25 + s3 / 2, Q[1] + r3, Q[2]], V = [x2, C4[1], C4[2] + r3], K = [x2 - 1.95, V[1], V[2] + 0.2];
  const climb = wheelPath(r3, 48).map(([a, b]) => [0, b, a]), quarter = (c) => [0, 15, 30, 45, 60, 75, 90].map((a) => { const q = a * Math.PI / 180; return [c[0], c[1] - r3 * Math.cos(q), c[2] + r3 * Math.sin(q)]; });
  const down = wheelPath(r2, 48).map(([a, b]) => [0, b, a]);
  return {
    id: 'wheel', time: 44, start: { pos: [0, 0.6, 6.5], yaw: 0 }, killY: -10,
    parts: [
      box(0, 0, 2.2, 7, 12, 1.2, 'basalt'), root(0, 0, 3, 3.4, 9),
      Array.from({ length: n1 }, (_, i) => plate(`w${i}`, C1, wheelPath(r1, 60), i, n1, p1, s1, true)), frame(C1, r1, n1, p1, 'z', -s1 / 2, -s1 / 2 - 0.7),
      box(...L1, 8, 4.4, 0.8, 'marble'), root(L1[0] + 0.6, L1[1], L1[2], 2, 5),
      track(path, 1.15, 'basalt', { thick: 0.6 }), keel(path, 1.15, 'basalt'),
      box(...T2, 5, 4.4, 0.8, 'marble'), root(...T2, 2.2, 6),
      Array.from({ length: n2 }, (_, i) => plate(`v${i}`, C2, down, i, n2, p2, s2)), frame(C2, r2, n2, -p2, 'x', s2 / 2, s2 / 2 + 0.7),
      box(...E, 9, 10, 1.1, 'marble'), root(...E, 4.4, 11),
      box(...S, 5, 4, 0.8, 'marble'), root(S[0], top + 0.1, S[2], 2, 4),
      beam([S[0] - 2.5, top, S[2]], [x1, top, S[2]], bw, 'timber', { thick: 0.35 }),
      [[C3, 'u', -1], [C4, 't', 1]].map(([c, id, k]) => [Array.from({ length: n3 }, (_, i) => plate(id + i, c, climb, i, n3, p3, s3)), frame(c, r3, n3, -p3, 'x', k * s3 / 2, k * (s3 / 2 + 0.7))]),
      beam(Q, [x2, Q[1], Q[2]], bw, 'timber', { thick: 0.35 }), box(...K, 3.9, 3.8, 0.8, 'marble'), root(K[0] - 0.3, K[1], K[2], 1.7, 5),
    ],
    feathers: [
      { line: [[0, 0.7, 3], [0, 0.7, -2]], n: 3 }, Array.from({ length: n1 / 4 }, (_, i) => ({ ring: { c: [0, 0.7, 0], r: 1.1, n: 3 }, on: `w${i * 4}` })), { ring: { c: [L1[0], r1 + 0.7, L1[2]], r: 1.5, n: 4 } }, trail(path, 8),
      [0, 2, 4].map((i) => ({ at: [0, 0.7, 0], on: `v${i}` })), { ring: { c: [E[0], E[1] + 0.7, E[2]], r: 2.6, n: 4 } }, { line: [[-5.5, top + 0.7, S[2]], [x1 + 1.2, top + 0.7, S[2]]], n: 4 }, { bunch: [x1 + 2, Q[1] + 0.7, Q[2]] }].flat(),
    goals: [{ pos: [E[0], E[1], E[2] - 3], yaw: 0 }, { type: 'gale', skip: 2, pos: [K[0] - 0.4, K[1], K[2]], yaw: 90 }],
    route: lift([[0, 0, -3.5], ...arc([0, 0, 0], 1, 0, 0, 0).slice(1), ...[0, 15, 30, 45, 60, 75, 90].map((a) => { const q = a * Math.PI / 180; return [r1 * Math.sin(q), r1 - r1 * Math.cos(q), z1]; }), [r1, r1, L1[2] - 0.6], L1, ...centre(path), T2,
      ...[0, 15, 30, 45, 60, 75, 90].map((a) => { const q = a * Math.PI / 180; return [C2[0], C2[1] + r2 * Math.cos(q), C2[2] - r2 * Math.sin(q)]; }), E, [E[0], E[1], E[2] - 4]]),
    galeRoute: lift([[0, 0, -3.5], ...Array.from({ length: 13 }, (_, i) => { const q = (i * 15 * Math.PI) / 180; return [r1 * Math.sin(q), r1 - r1 * Math.cos(q), z1]; }), [-1.2, top, S[2]], [x1, top, S[2]], ...quarter(C3), Q, [x2, Q[1], Q[2]], ...quarter(C4), V, K, [K[0] - 1.6, K[1], K[2]]]),
  };
}

export default theWheel();
