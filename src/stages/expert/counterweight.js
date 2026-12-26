// Lifts in pairs over common wheels: one goes up because the other comes down. First you only have to take the one that is
// at the bottom. After that the way lies across them, from the one that sinks to the one that rises, in the moment they pass.
import { polar, centre, lift, trail, box, track, root, rod, keel, ang } from './kit.js';

function counterweight() {
  const ghost = { ghost: true, kind: 'decor' }, parts = [];
  /**
   * One lift. c = middle of its floor at the lowest point, rise = how far it travels, h = heading of the road over it (polar degrees), w across the
   * road, d along it. up = true: it starts at the bottom. The two ropes run over
   * wheels at height `top` above the highest floor and on towards heading `to`, where its partner is.
   */
  const hoist = (id, c, w, d, h, rise, T, up, { dwell = 0.1, top = 3.6, to = h } = {}) => {
    const move = (k) => ({ type: 'slide', by: [0, rise * k, 0], period: T, dwell, phase: up ? 0 : 0.5 }), rot = [0, h - 90, 0], e = w / 2 + 0.14, H = rise + top, l = H / 3 + 0.15;
    const ropes = (y0, y1, r) => [-1, 1].map((k) => ({ shape: 'track', smooth: false, points: [[k * e, y0, 0], [k * e, y1, 0]], width: r, thick: r, mat: 'rope', ...ghost }));
    parts.push({ id, pos: c, rot, move: move(1), group: [
      box(0, 0, 0, w, d, 0.32, 'timber'), [-1, 1].map((k) => [box(k * (w / 2 - 0.16), -0.3, 0, 0.22, d + 0.02, 0.36, 'iron'), box(k * e, 0.06, 0, 0.16, 0.5, 0.5, 'iron', ghost)]),
      [-0.3, 0.3].map((k) => box(0, -0.36, k * d, w - 0.1, 0.22, 0.34, 'iron')), ropes(0, l, 0.1)] },
    // The rope is in three lengths that slide along each other; from two metres away it is one rope getting shorter.
    { pos: c, rot, move: move(0.5), group: ropes((H - l) / 2, (H + l) / 2, 0.094) }, { pos: c, rot, group: ropes(H - l, H, 0.088) },
    [-1, 1].map((k) => { const q = polar(polar([c[0], c[1] + H, c[2]], k * e, h - 90), 0.45, to), a = (to * Math.PI) / 180;
      return { pos: q, rot: [0, to, 0], move: { type: 'swing', axis: [Math.sin(a), 0, Math.cos(a)], angle: ((rise / 0.45 / 2) * 180) / Math.PI, period: T, phase: up ? 0.25 : -0.25 }, group: [
        { shape: 'disc', r: 0.46, inner: 0.33, h: 0.14, seg: 30, rot: [90, 0, 0], pos: [0, 0, 0.07], mat: 'brass', ...ghost }, { shape: 'post', r: 0.1, h: 0.4, seg: 12, rot: [90, 0, 0], pos: [0, 0, -0.2], mat: 'iron', ...ghost }, [0, 60, 120].map((g) => ({ ...box(0, 0.04, 0, 0.8, 0.07, 0.08, 'brass', ghost), rot: [0, 0, g] }))] }; }),
    // The gallows it all hangs from: two masts beside the shaft, a head beam, knees.
    [-1, 1].map((k) => { const m = (o, y, l = 0) => { const q = polar(polar(c, k * o, h - 90), l, to); return [q[0], c[1] + y, q[2]]; }, o = e + 0.5;
      return [rod(m(o, -2.2 - 0.5 * k), m(o, H + 1), 0.16, 'timber', { r2: 0.13, ...ghost }), rod(m(o, H - 0.75), m(o * 0.45, H + 0.85), 0.08, 'timber', ghost), rod(m(o, H, -0.35), m(o, H, 0.9), 0.1, 'iron', ghost), rod(m(0, H + 0.85), m(o + 0.35, H + 0.85), 0.15, 'timber', ghost)]; }));
    return [-1, 1].map((k) => { const q = polar(polar(c, k * e, h - 90), 0.45, to); return [q[0], c[1] + H + 0.45, q[2]]; });
  };
  // The rope from one lift of a pair to the other, wheel to wheel.
  const tie = (a, b, cross) => a.forEach((p, i) => parts.push(track([p, b[cross ? 1 - i : i]], 0.09, 'rope', { thick: 0.09, smooth: false, ...ghost })));
  const block = (c, w, d, h, y, mat = 'marble') => [{ ...box(...c, w, d, y, mat), rot: [0, h - 90, 0] }, root(c[0], c[1] - y + 0.5, c[2], Math.min(w, d) * 0.5, 6, 'basalt', h)];
  // One: side by side, take whichever is down.
  const r1 = 4.5, T1 = 5.4, z1 = -5.45, U1 = [0, r1, -9.9];
  tie(hoist('a', [-2.35, 0, z1], 3.2, 3.4, 90, r1, T1, true, { to: 0 }), hoist('b', [2.35, 0, z1], 3.2, 3.4, 90, r1, T1, false, { to: 180 }));
  // Two: long bridges, end to end.
  const yA = 6, T2 = 5.8, L2 = 6.5, w2 = 1.2, A = [16, yA, -25], xa = A[0] + 2.5, zA = A[2], B = [xa + 0.75 + 2 * L2 + 2.6, yA + 2, zA];
  tie(hoist('p', [xa + 0.25 + L2 / 2, yA - 4, zA], w2, L2, 0, 4, T2, false, { to: 0 }), hoist('q', [xa + 0.5 + L2 * 1.5, yA - 2, zA], w2, L2, 0, 4, T2, true, { to: 180 }));
  const shelf = [xa + 0.25 + L2 - 1.4, yA - 4.02, zA + w2 / 2 + 0.25 + 1.2]; // only the bridge that goes to the bottom comes by here
  // Three: a stair of three that only exists in passing.
  const yC = 9, T3 = 4.6, s3 = 2.3, C = [B[0] + 6, yC, -44], zc = C[2] - 2.5, D = [C[0], yC + 4, zc - 1 - 3 * s3 - 3.5];
  { const v = hoist('v', [C[0], yC - 2, zc - 0.5 - s3 * 1.5], 1.65, s3, 90, 4, T3, true, { to: 270 }); tie(hoist('u', [C[0], yC - 4, zc - 0.25 - s3 / 2], 1.65, s3, 90, 4, T3, false, { to: 90 }), v); tie(hoist('w', [C[0], yC, zc - 0.75 - s3 * 2.5], 1.65, s3, 90, 4, T3, false, { to: 270 }), v); }
  const road1 = [[0, r1, U1[2] - 2.5], [0, r1, U1[2] - 5], [2.5, 4.9, -21], [7, 5.5, -24.4], [A[0] - 4, yA, zA], [A[0] - 2.5, yA, zA]], road2 = [[B[0] + 2.5, B[1], zA], [B[0] + 4, B[1], zA - 0.6], [B[0] + 6.4, 8.3, zA - 5], [C[0] - 0.4, 8.8, C[2] + 6], [C[0], yC, C[2] + 3.6], [C[0], yC, C[2] + 2.5]];
  return {
    id: 'counterweight', time: 52, start: { pos: [0, 0.6, 1.5], yaw: 0 }, killY: -10,
    parts: [
      box(0, 0, 0.5, 8.4, 8, 1, 'marble'), root(0, 0, 1, 3.8, 7), block(U1, 8.4, 5, 90, r1 + 1.6), track(road1, 1.3, 'basalt', { thick: 0.6 }), keel(road1, 1.6, 'basalt'),
      block(A, 5, 5, 0, 1.2), block(B, 5, 5.2, 0, 5.2), box(...shelf, 2.4, 2.4, 0.7, 'marble'), root(shelf[0], shelf[1] - 0.2, shelf[2], 1.1, 5, 'basalt', 20), track(road2, 1.25, 'basalt', { thick: 0.6 }), keel(road2, 1.6, 'basalt'), block(C, 5, 5, 90, 1.2), block(D, 7, 7, 90, 5.4), parts],
    feathers: [
      { line: [[-2.35, 0.7, -0.5], [-2.35, 0.7, -2.8]], n: 2 }, ['a', 'b'].map((on) => ({ line: [[-0.8, 0.7, 0], [0.8, 0.7, 0]], n: 2, on })), trail(road1, 5), ['p', 'q'].map((on) => ({ line: [[0, 0.7, 1.8], [0, 0.7, -1.8]], n: 2, on })), trail(road2, 5), ['u', 'v', 'w'].map((on) => ({ at: [0, 0.7, 0], on })), { bunch: [shelf[0], shelf[1] + 0.7, shelf[2] + 0.4] }].flat(),
    goals: [{ pos: [D[0], D[1], D[2] - 1.5], yaw: 0 }],
    route: lift([[-2.35, 0, -3.4], [-2.35, 0, z1], [-2.35, r1, z1], [-2.35, r1, -8], U1, ...centre(road1), A, [xa + 0.25, yA, zA], [xa + L2, yA - 1, zA], [xa + 0.5 + L2 * 1.5, yA - 1, zA], [xa + 0.5 + L2 * 2 - 0.6, yA + 2, zA], B, ...centre(road2), C,
      [C[0], yC, zc - 0.25 - s3 / 2], [C[0], yC - 1, zc - 0.4 - s3], [C[0], yC, zc - 0.5 - s3 * 1.5], [C[0], yC + 1.6, zc - 0.5 - s3 * 1.6], [C[0], yC + 1, zc - 0.7 - s3 * 2], [C[0], yC + 2, zc - 0.75 - s3 * 2.5], [C[0], yC + 4, zc - 0.75 - s3 * 2.7], D, [D[0], D[1], D[2] - 3]]),
  };
}

export default counterweight();
