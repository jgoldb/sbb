// Floors that go about half a second after you touch them. Three runs with a rest between: a stair, a bend, then slabs that
// are already on their way somewhere. Fallen floors come back after a while, so turning round is never a trap.
import { polar, lift, box, root, pad, slab } from './kit.js';

function fallingWeather() {
  const tile = (p, w, d, seed, delay, yaw = 0, move) => ({ shape: 'poly', outline: slab(w, d, seed), pos: p, rot: [0, yaw, 0], thick: 0.55, mat: seed % 3 === 1 ? 'marble' : 'basalt', crumble: { delay, respawn: 4 }, ...(move ? { move } : {}) });
  const top = [0, 12, 0], stair = Array.from({ length: 7 }, (_, i) => [[0, 2.3, 0, -2.3][i % 4], 11.6 - i * 0.45, -5.75 - i * 3.3]);
  const R1 = [0, 8.3, stair[6][2] - 4.4], C = [17, 8.3, R1[2]];
  const bend = Array.from({ length: 10 }, (_, i) => [165.6 - i * 10.1, 8 - i * 0.2]), on = ([a, y]) => polar(C, 17, a, y);
  const R2 = polar(C, 17, 60.3, 5.8);
  const drift = Array.from({ length: 7 }, (_, i) => [R2[0], 5.5 - i * 0.3, R2[2] - 4.35 - i * 3.35]);
  const END = [R2[0], 3.2, drift[6][2] - 6.2];
  return {
    id: 'falling-weather', time: 27, start: { pos: [0, 12.6, 1.5], yaw: 0 }, killY: -8,
    parts: [
      box(...top, 7, 8, 1.2, 'basalt'), root(...top, 3.6, 8),
      stair.map((p, i) => tile(p, 2.7, 3.15, i + 1, 0.42)),
      pad(R1, 2.6, [], 'marble', { chip: 0.15 }), root(...R1, 2.4, 8),
      bend.map((q, i) => tile(on(q), 1.85, 2.85, i + 11, 0.37, q[0])),
      pad(R2, 2.6, [], 'marble', { chip: 0.15 }), root(...R2, 2.4, 8),
      // Neighbours drift against each other, so the way across is open twice in every swing.
      drift.map((p, i) => tile([p[0] - (i % 2 ? -1.9 : 1.9), p[1], p[2]], 3, 3.15, i + 21, 0.55, 0, { type: 'slide', by: [i % 2 ? -3.8 : 3.8, 0, 0], period: 5 })),
      pad(END, 4.4, [], 'marble', { chip: 0.2 }), root(...END, 4.1, 9),
    ],
    feathers: [stair.map((p) => ({ at: [p[0], p[1] + 0.7, p[2]] })), bend.map((q) => ({ at: lift([on(q)], 0.7)[0] })), drift.map((p) => ({ at: [p[0], p[1] + 0.7, p[2]] })), { ring: { c: [END[0], END[1] + 0.7, END[2]], r: 2.2, n: 6 } }].flat(),
    goals: [{ pos: [END[0], END[1], END[2] - 2], yaw: 0 }],
    route: lift([[0, 12, -4], ...stair, R1, ...bend.map(on), R2, ...drift, END, [END[0], END[1], END[2] - 3.5]]),
  };
}

export default fallingWeather();
