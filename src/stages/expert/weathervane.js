// Four weathervanes on four steeples, still turning, geared to nothing but each other. Neighbours turn opposite ways, so
// where two arms meet their ends move side by side and stay together for a moment: that is when you change. The hub is
// the slow place to stand; the arms get narrower and quicker the further out you go.
import { polar, lift, sector, box, disc, root, rod } from './kit.js';

const deco = { ghost: true, kind: 'decor' };
/** The points of the compass in iron bar, [x, y] strokes, one unit high. */
const LETTERS = [[[0, 0], [0, 1], [0.7, 0], [0.7, 1]], [[0.7, 0], [0, 0], [0, 0.5], [0.55, 0.5], [0, 0.5], [0, 1], [0.7, 1]], [[0, 0.1], [0.45, 0], [0.7, 0.25], [0.55, 0.5], [0.15, 0.55], [0, 0.78], [0.25, 1], [0.7, 0.9]], [[0, 1], [0.2, 0], [0.42, 0.7], [0.64, 0], [0.84, 1]]];
/** A beaten copper cock facing +x: tapering limbs, [from, to, radius, radius at the end]. */
const COCK = [[[-0.75, 0.85], [0.35, 0.62], 0.2, 0.42], [[0.3, 0.62], [0.72, 1.62], 0.4, 0.17], [[0.68, 1.5], [0.8, 1.86], 0.19, 0.16], [[0.86, 1.78], [1.22, 1.68], 0.1, 0.01], [[0.62, 1.86], [0.78, 2.14], 0.05, 0.02], [[0.76, 1.9], [0.98, 2.16], 0.06, 0.02], [[0.94, 1.7], [0.96, 1.42], 0.06, 0.02],
  [[-0.6, 0.85], [-1.15, 1.5], 0.2, 0.12], [[-1.15, 1.45], [-1.7, 1.3], 0.12, 0.02], [[-0.55, 0.95], [-0.95, 1.85], 0.17, 0.11], [[-0.95, 1.8], [-1.55, 1.95], 0.11, 0.02], [[-0.6, 0.75], [-1.3, 1.0], 0.15, 0.09], [[-1.3, 1.0], [-1.65, 0.7], 0.09, 0.02], [[-0.05, 0.4], [0, -0.1], 0.1, 0.05]];

function weathervane() {
  const R = 10.4, H = 3.1, ARMS = 4, T = 18, W0 = 2.6, W1 = 2, gap = 0.26, drop = 0.22, beat = 3.1, X = (360 / T) * beat;
  // Directions from each vane to the next, chosen so that after a change the next one comes just as you reach it at a steady roll.
  const turn = [270, 60, 150 - X, 60, 150 - X], C = [[0, 0, 0]];
  for (let i = 1; i < 4; i++) C.push(polar(C[i - 1], 2 * R + gap, turn[i], C[i - 1][1] - drop));
  // Arm angles at the start: neighbours must point at each other at the same moment. See turn[].
  const at = [60 - (360 / T) * 2.3]; for (let i = 1; i < 4; i++) at.push(2 * turn[i] - at[i - 1]);
  const open = (Math.asin(W0 / 2 / H) * 180) / Math.PI + 1;
  const END = polar(C[3], R + gap + 3.6, turn[4], C[3][1] - drop);
  const arm = (k) => {
    const r0 = Math.sqrt(H * H - (W0 * W0) / 4), L = LETTERS[k], P = ([x, y]) => [R - 0.55, -2.15 + y * 1.35, (x - 0.35) * 1.35];
    return { rot: [0, k * 90, 0], pos: [0, 0, 0], group: [
      { shape: 'track', points: [{ p: [r0, 0, 0], w: W0 }, { p: [R, 0, 0], w: W1 }], smooth: false, thick: 0.34, mat: 'iron' },
      rod([0.45, -3.3, 0], [R * 0.66, -0.36, 0], 0.09, 'iron', deco), { shape: 'disc', r: 0.62, inner: 0.52, h: 0.1, seg: 28, pos: [R * 0.4, -1.02, 0.05], rot: [90, 0, 0], mat: 'brass', ...deco },
      rod([R - 0.55, -0.34, 0], [R - 0.55, -0.86, 0], 0.05, 'iron', deco), L.slice(1).map((q, i) => rod(P(L[i]), P(q), 0.075, 'brass', { ...deco, seg: 8 }))] };
  };
  const vane = (c, i) => [{ id: `vane${i}`, pos: c, rot: [0, at[i], 0], move: { type: 'spin', axis: 'y', period: i % 2 ? -T : T }, group: [
    disc(0, 0, 0, H, 0.34, 'brass'),
    // A raised rim between the arms: the hub is somewhere to wait.
    Array.from({ length: ARMS }, (_, k) => ({ shape: 'poly', pos: [0, 0.28, 0], outline: sector(H - 0.13, H + 0.05, k * 90 + open, k * 90 + 90 - open, 8), thick: 0.5, mat: 'brass' })), Array.from({ length: ARMS }, (_, k) => arm(k)),
    { shape: 'post', r: 0.2, r2: 0.14, h: 0.9, mat: 'iron', pos: [0, -0.02, 0] }, rod([0, 0.8, 0], [0, 5.6, 0], 0.055, 'iron', deco), { shape: 'dome', r: 0.17, pos: [0, 0.95, 0], mat: 'brass', seg: 20, rings: 12 },
    // The cock and his arrow, above the camera.
    COCK.map(([a, b, r, r2]) => rod([a[0], 5.7 + a[1], 0], [b[0], 5.7 + b[1], 0], r, 'copper', { r2, ...deco, seg: 12 })), rod([-1.9, 5, 0], [1.9, 5, 0], 0.05, 'brass', deco), rod([1.8, 5, 0], [2.5, 5, 0], 0.2, 'brass', { r2: 0.01, ...deco }),
    { shape: 'post', r: 0.45, r2: 0.8, h: 3, pos: [0, -3.4, 0], mat: 'iron' }] },
    // The steeple it stands on, torn off below the louvres.
    { shape: 'post', r: 2.1, r2: 0.42, h: 7.5, pos: [c[0], c[1] - 11, c[2]], rot: [0, i * 20, 0], seg: 8, mat: 'copper' }, box(c[0], c[1] - 10.9, c[2], 4.2, 4.2, 2.6, 'marble', { rot: [0, i * 20 + 22, 0] }), root(c[0], c[1] - 13.3, c[2], 2, 5, 'basalt', i * 40)];
  const route = [];
  C.forEach((c, i) => { const a = turn[i] + (i ? 180 : 0), b = turn[i + 1], side = ((b - a + 540) % 360) - 180 > 0 ? 1 : -1; route.push(...(i ? [polar(c, R, a), polar(c, H, a)] : []), polar(c, 1.25, a + (side * (((b - a) * side + 720) % 360)) / 2), polar(c, H, b), polar(c, R, b)); });
  return {
    id: 'weathervane', time: 32, start: { pos: polar([0, 0.6, 0], 1.5, turn[1] + 180), yaw: turn[1] - 90 }, killY: -8,
    parts: [
      // The landing follows the sweep of the arms, so that there is more than one moment to step off.
      C.map(vane), { shape: 'poly', pos: [C[3][0], END[1], C[3][2]], outline: sector(R + gap, R + gap + 6.8, turn[4] - 25, turn[4] + 25), thick: 1, mat: 'marble' }, root(...END, 3.3, 8)],
    feathers: C.flatMap((c, i) => [0, 1, 2, 3].flatMap((k) => (k % 2 === i % 2 ? [{ at: polar([0, 0.7, 0], 5.5, k * 90), on: `vane${i}` }, { at: polar([0, 0.7, 0], 9, k * 90), on: `vane${i}` }] : [{ at: polar([0, 0.7, 0], R - 0.6, k * 90), on: `vane${i}` }]))),
    goals: [{ pos: polar(END, 1.6, turn[4]), yaw: turn[4] - 90 }],
    route: lift([...route, END, polar(END, 3, turn[4])]),
  };
}

export default weathervane();
