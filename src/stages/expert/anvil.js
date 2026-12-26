// Rams from the side, then hammers from above, then both. The blows run along the course like a wave;
// at a steady nine metres a second you travel between them. On the last leg the wave runs the other way. Brass is what hits you.
import { lift, box, beam, root } from './kit.js';

function anvil() {
  const parts = [];
  // Extended, a ram sweeps the whole road. Drawn back, it stands clear of the edge. All of them are low enough for the camera to see over.
  const ram = (x, y, z, side, w, d, period, wave) => {
    const out = w / 2 + 0.35, L = 3.4;
    parts.push({ move: { type: 'slide', by: [-side * (w + 0.1), 0, 0], period, dwell: 0.5, phase: -d / (wave * period) }, pos: [x + side * (out + L / 2), y + 0.9, z], group: [
      box(0, 0, 0, L, 1.6, 0.82, 'steel'), box(-side * (L / 2 + 0.05), -0.08, 0, 0.12, 1.4, 0.66, 'brass'),
      { shape: 'post', r: 0.34, h: 5, pos: [side * (L / 2 - 0.1), -0.41, 0], rot: [0, 0, -side * 90], mat: 'steel', seg: 18 }] });
    // The cylinder that drives it, lying in a cradle.
    const hx = x + side * (out + L + 0.35);
    parts.push({ shape: 'post', r: 1.25, h: 4.2, pos: [hx, y + 0.75, z], rot: [0, 0, -side * 90], mat: 'iron', seg: 36 },
      [0.25, 2.1, 3.95].map((k) => ({ shape: 'post', r: 1.42, h: 0.32, pos: [hx + side * (k - 0.16), y + 0.75, z], rot: [0, 0, -side * 90], mat: 'steel', seg: 36 })),
      // Round, so that a ball that comes down on it rolls off instead of being left there.
      { shape: 'post', r: 0.42, h: 7.6 + w / 2, pos: [x + side * 0.3, y - 1.25, z], rot: [0, 0, -side * 90], mat: 'iron', seg: 20 });
  };
  // A drop hammer: one column on the far side of the road and an arm over it. side = where the column stands.
  const hammer = (x, y, z, w, along, d, period, side, wave) => {
    const at = (o, h, k = 0) => (along === 'x' ? [x + k, y + h, z + side * o] : [x + side * o, y + h, z + k]), size = (o, k, h) => (along === 'x' ? [k, h, o] : [o, h, k]);
    parts.push({ move: { type: 'slide', by: [0, -3.9, 0], period, dwell: 0.45, phase: -d / (wave * period) }, pos: [x, y + 3.95, z], group: [
      { shape: 'dome', r: 1.3, pos: [0, 1.3, 0], mat: 'brass', seg: 26, rings: 14 }, { shape: 'post', r: 1.31, h: 1.5, pos: [0, 1.35, 0], mat: 'steel', seg: 26 },
      { shape: 'post', r: 0.34, h: 5, pos: [0, 2.8, 0], mat: 'steel', seg: 16 }] });
    const o = w / 2 + 2.1;
    parts.push({ shape: 'box', size: size(1.1, 1, 10.9), pos: at(o, 9.3), mat: 'iron' }, { shape: 'box', size: size(o + 2, 1.1, 1.15), pos: at(o / 2 - 0.5, 9.9), mat: 'iron' },
      { shape: 'post', r: 0.36, h: o - 0.2, pos: at(0.3, -1.2), rot: along === 'x' ? [side * 90, 0, 0] : [0, 0, -side * 90], mat: 'iron', seg: 20 });
  };
  const c1 = [0, 0, -39], c2 = [-38, 1.6, -39], w1 = 2.7, w2 = 1.9, w3 = 1.45;
  [-9.5, -16, -22.5, -29].forEach((z, i) => ram(0, 0, z, i % 2 ? 1 : -1, w1, -z, 3.8, 9));
  [-14, -19.4, -24.8, -30.2].forEach((x) => hammer(x, 1.6, -39, w2, 'x', -x - 14, 3.2, -1, 10));
  [-46.5, -52, -57.5, -63].forEach((z, i) => (i % 2 ? hammer(-38, 1.6, z, w3, 'z', 46 + z, 3.4, -1, 8.5) : ram(-38, 1.6, z, i % 4 ? -1 : 1, w3, 46 + z, 3.4, 8.5)));
  // The last floor is the anvil itself, horn to the west.
  const face = [[-3, 4.5], [3, 4.5], [3.6, 3], [3.6, -4.5], [-3.6, -4.5], [-3.6, -1.6], [-6.4, -1.9], [-9.4, -0.6], [-10.4, 0.4], [-9, 1], [-6.2, 1.5], [-3.6, 2.2]];
  return {
    id: 'anvil', time: 38, start: { pos: [0, 0.6, 1.5], yaw: 0 }, killY: -10,
    parts: [
      box(0, 0, 0, 8, 7, 1, 'marble'), root(0, 0, 0, 4, 7),
      box(0, 0, -19.5, w1, 32, 0.8, 'marble'), box(...c1, 7, 7, 1, 'steel'), root(...c1, 3.6, 8),
      beam([-3.5, 0, -39], [-10.5, 1.6, -39], w2, 'marble', { thick: 0.8 }), box(-22.5, 1.6, -39, 24, w2, 0.8, 'marble'), box(...c2, 7, 7, 1, 'steel'), root(...c2, 3.6, 8),
      box(-38, 1.6, -54.75, w3, 24.5, 0.8, 'marble'),
      { shape: 'poly', outline: face, thick: 1.4, pos: [-38, 1.6, -71.5], mat: 'steel' }, { shape: 'post', r: 3.6, r2: 2.2, h: 4, pos: [-38, -3.7, -71.5], mat: 'iron' }, root(-38, -2.8, -71.5, 4, 5),
      parts,
    ],
    feathers: [
      [-6.2, -12.8, -19.2, -25.8, -32.5].map((z) => ({ at: [0, 0.7, z] })), { line: [[0, 0.7, -9.5], [0, 0.7, -29]], n: 4 }, { line: [[-11.5, 2.3, -39], [-27.5, 2.3, -39]], n: 4 }, { at: [-33, 2.3, -39] },
      { line: [[-38, 2.3, -43.8], [-38, 2.3, -66]], n: 9 }, { bunch: [-46.5, 2.3, -71.6] }].flat(),
    goals: [{ pos: [-38, 1.6, -74.5], yaw: 0 }],
    route: lift([c1, [-3.5, 0, -39], [-10.5, 1.6, -39], c2, [-38, 1.6, -71], [-38, 1.6, -76]]),
  };
}

export default anvil();
