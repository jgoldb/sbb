// A clock train. Every wheel moves one tooth to a tick. Stand on a rim and it will carry you to the next wheel;
// the spokes are quicker. The pinions sit on their wheels, so each drop gears the clock up.
import { polar, arc, lift, root, gearOutline, gearRadius, gearWindow, meshAt, sector } from './kit.js';

function tideworks() {
  const T = 2.7, tick = 1.4, dwell = 0.5, R = (n) => gearRadius(n, T), lip = 0.75; // lip: from pitch circle to the floor outside
  const G = { a: 16, b: 11, c: 16, d: 14, e: 24, f: 11, g: 14, h: 20 }, up = 4.5, low = 2.3, deep = 0.1;
  const phi = [70, 120, 60, 120, 70, 95]; // where each wheel hands over to the next
  const A = [0, up, 0], B = polar(A, R(G.a) + R(G.b), phi[0]), C = [B[0], low, B[2]];
  const D = polar(C, R(G.c) + R(G.d), phi[1]), E = polar(D, R(G.d) + R(G.e), phi[2]);
  const F = polar(E, R(G.e) + R(G.f), phi[3]), W = [F[0], deep, F[2]], H = polar(W, R(G.g) + R(G.h), phi[4]);
  const atB = meshAt(G.a, phi[0], G.b, phi[0]), atD = meshAt(G.c, phi[1], G.d, phi[1]), atE = meshAt(G.d, atD, G.e, phi[2]);
  const atF = meshAt(G.e, atE, G.f, phi[3]), atH = meshAt(G.g, phi[4], G.h, phi[4]);
  const fast = G.c / G.b, last = fast * (G.g / G.f); // teeth per tick; every pinion gears it up
  const turn = (teeth, rate) => ({ type: 'spin', axis: 'y', period: Math.sign(rate) * tick * (teeth / Math.abs(rate)), steps: teeth / Math.abs(rate), dwell });
  const hole = (r) => Array.from({ length: 48 }, (_, i) => { const p = polar([0, 0, 0], r, i * 7.5); return [p[0], p[2]]; });
  // The leaf in the middle of the rim is never seen. Two teeth can squeeze the ball so hard that its centre ends up inside one of them, and
  // contacts push away from the nearest face: in a slab thicker than the ball's radius it would stay there. With the leaf it pops out.
  const gear = (teeth, at, holes = [], { pos = [0, 0, 0], mat = 'brass' } = {}) => [{ shape: 'poly', outline: gearOutline(teeth, T, at), holes, thick: 0.8, mat, pos },
    { shape: 'poly', outline: gearOutline(teeth, T * (1 - 0.15 / R(teeth)), at, { slack: 0.34 }), holes: [hole(R(teeth) - 1.5)], thick: 0.02, mat, pos: [0, pos[1] - 0.39, 0] }];
  const hub = (r, h, y = 0) => ({ shape: 'post', r, r2: r * 0.8, h, pos: [0, y, 0], mat: 'iron', seg: 20 });
  // Under a wheel that hangs over a lower one: a flared skirt that goes round with it, down to just over the lower floor. A ball on the
  // lower wheel meets its edge out in the open and cannot roll in under the teeth, where nothing would ever push it out again.
  // The inner wall does the same for a ball that comes down through a window: it finds a ledge too narrow to stay on.
  const skirt = (teeth, inner) => [{ shape: 'lathe', profile: [[R(teeth) - 0.68, -0.82], [R(teeth) + 0.5, 0.16 + 0.3 - (up - low)]], thick: 0.3, seg: 72, mat: 'iron' },
    { shape: 'disc', r: R(teeth) - inner + 0.3, inner: R(teeth) - inner, h: up - low - 0.82 - 0.16, pos: [0, -0.82, 0], seg: 64, mat: 'iron' }];
  const rim = R(G.d) - 1.9, windows = [0, 1, 2, 3].map((i) => gearWindow(1.7, rim, i * 90 + 20, i * 90 + 110, 1.1));
  const gate = polar(H, R(G.h) + 6.5, phi[5]), midD = R(G.d) - 1.05, midE = R(G.e) - 1, midH = R(G.h) - 0.95;
  const route = [A, polar(A, R(G.a), phi[0]), B, polar(B, R(G.b), phi[1]), polar(C, R(G.b) + 1.2, phi[1]), polar(C, R(G.c), phi[1]),
    ...arc(D, midD, phi[1] + 180, phi[2] + 360, 8), polar(D, R(G.d), phi[2]), ...arc(E, midE, phi[2] + 180, phi[3], 10), F, polar(F, R(G.f), phi[4]), polar(W, R(G.f) + 0.7, phi[4]), polar(W, R(G.g), phi[4]),
    ...arc(H, midH, phi[4] + 180, phi[5], 12), polar(H, R(G.h) + 3, phi[5]), polar(H, R(G.h) + 7.5, phi[5])];
  return {
    id: 'tideworks', time: 30, start: { pos: [0, up + 0.6, R(G.a) + 5.5], yaw: 0 }, killY: -11,
    parts: [
      { shape: 'poly', pos: A, outline: sector(R(G.a) + lip, R(G.a) + 8.5, 246, 294), thick: 1, mat: 'basalt' }, root(0, up, R(G.a) + 4.8, 3, 7),
      { id: 'A', pos: A, move: turn(G.a, 1), group: [gear(G.a, phi[0], [0, 1, 2, 3, 4].map((i) => gearWindow(2.3, R(G.a) - 2.4, i * 72, i * 72 + 72, 2))), skirt(G.a, 2.4), hub(0.8, 0.5), { shape: 'post', r: 0.5, h: 6, pos: [0, -6.7, 0], mat: 'steel' }] },
      { id: 'BC', pos: C, move: turn(G.b, -1), group: [
        gear(G.b, atB, [], { pos: [0, up - low, 0] }), { shape: 'post', r: R(G.b) - 0.75, h: up - low - 0.6, mat: 'iron', seg: 32, pos: [0, -0.1, 0] },
        gear(G.c, phi[1], [], { mat: 'steel' }), hub(0.7, 0.5, up - low), { shape: 'post', r: 0.6, h: 7, pos: [0, -7.7, 0], mat: 'steel' }] },
      { id: 'D', pos: D, move: turn(G.d, fast), group: [gear(G.d, atD, windows), hub(0.6, 0.5), { shape: 'post', r: 0.5, h: 6, pos: [0, -6.7, 0], mat: 'steel' }] },
      { id: 'E', pos: E, move: turn(G.e, -fast), group: [gear(G.e, atE, [hole(R(G.e) - 1.6)], { mat: 'steel' }), skirt(G.e, 1.6)] },
      { id: 'FW', pos: W, move: turn(G.f, fast), group: [
        gear(G.f, atF, [], { pos: [0, low - deep, 0] }), { shape: 'post', r: R(G.f) - 0.75, h: low - deep - 0.6, mat: 'iron', seg: 32, pos: [0, -0.1, 0] },
        gear(G.g, phi[4], [], { mat: 'steel' }), hub(0.7, 0.5, low - deep), { shape: 'post', r: 0.6, h: 7, pos: [0, -7.7, 0], mat: 'steel' }] },
      { id: 'H', pos: H, move: turn(G.h, -last), group: [gear(G.h, atH, [hole(R(G.h) - 1.7)])] },
      { shape: 'poly', pos: H, outline: sector(R(G.h) + lip, R(G.h) + 9, phi[5] - 17, phi[5] + 17), thick: 1, mat: 'marble' }, root(...gate, 3, 8),
    ],
    feathers: [
      { line: [[0, 0.7, 5], [0, 0.7, 2]], n: 2, on: 'A' }, { ring: { c: [0, up - low + 0.7, 0], r: 3, n: 5 }, on: 'BC' }, { ring: { c: [0, 0.7, 0], r: 5.9, n: 8 }, on: 'BC' },
      { ring: { c: [0, 0.7, 0], r: midD, n: 8 }, on: 'D' }, { ring: { c: [0, 0.7, 0], r: midE, n: 9 }, on: 'E' }, { ring: { c: [0, 0.7, 0], r: midH, n: 9 }, on: 'H' },
    ],
    goals: [{ pos: gate, yaw: phi[5] - 90 }],
    route: lift(route),
  };
}

export default tideworks();
