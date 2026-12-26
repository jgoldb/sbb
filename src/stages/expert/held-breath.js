// One wind, always from the west, two seconds and a bit in, the same out. The road turns under it: across you, behind
// you, across you, in your face, across you. Buttresses on the windward side are the only shelter.
import { lift, box, beam, root, stack } from './kit.js';

function heldBreath() {
  const pulse = { period: 4.6, duty: 0.5, phase: 0.35 };
  const gust = (x, y, z, w, d, fx) => ({ type: 'wind', pos: [x, y + 1.6, z], size: [w, 5, d], force: [fx, 0, 0], pulse });
  // Shelter: three sheaves of standing basalt against the west edge, stepping down to windward.
  const butt = (x, y, z, w) => [
    stack(x - w / 2 - 1.55, y + 3.5, z - 0.75, 1.45, 10, z * 7), stack(x - w / 2 - 1.6, y + 2.7, z + 0.95, 1.4, 8.4, z * 11), stack(x - w / 2 - 3.5, y + 1.3, z + 0.1, 1.45, 6.2, z * 5)];
  const leg = (x, y, z0, z1, w) => box(x, y, (z0 + z1) / 2, w, z0 - z1, 0.8, 'basalt');
  const corner = (x, y, z, s = 6) => [box(x, y, z, s, s, 1.1, 'marble'), root(x, y - 0.4, z, s * 0.55, 6, 'basalt', x + z)];
  const c1 = [0, 0, -32], c2 = [26, 3, -32], c3 = [26, 3, -62], c4 = [0, 7, -62], c5 = [0, 7, -94];
  const h = 3, F = 12, G = 13; // full tilt pulls at 12.5: on the last leg you can lean on it for a moment, not stand against it. Cross in the lull, wait in the lee
  const up1 = [[h, 0, -32], [26 - h, 3, -32]], up2 = [[26 - h, 3, -62], [h, 7, -62]];
  return {
    id: 'held-breath', time: 52, start: { pos: [0, 0.6, 1.5], yaw: 0 }, killY: -10,
    parts: [
      box(0, 0, 0, 8, 7, 1.2, 'marble'), root(0, 0, 0, 4, 7),
      leg(0, 0, -3.5, -29, 2.6), butt(0, 0, -11, 2.6), butt(0, 0, -20.5, 2.6), corner(...c1),
      beam(...up1, 2.5, 'basalt', { thick: 0.8 }), corner(...c2),
      leg(26, 3, -35, -59, 2.05), butt(26, 3, -43, 2.05), butt(26, 3, -51.5, 2.05), corner(...c3),
      beam(...up2, 2.65, 'basalt', { thick: 0.8 }), corner(...c4),
      leg(0, 7, -65, -90, 1.6), butt(0, 7, -73, 1.6), butt(0, 7, -81.5, 1.6), box(0, 7, -94, 8, 8, 1.1, 'marble'), root(0, 6.6, -94, 4, 8),
    ],
    zones: [
      gust(0, 0, -6.4, 6, 5.6, F), gust(0, 0, -15.75, 6, 6.1, F), gust(0, 0, -25.6, 6, 6.8, F),
      gust(13, 1.5, -32, 20, 5, F),
      gust(26, 3, -38.2, 6, 6.2, F), gust(26, 3, -47.25, 6, 5.1, F), gust(26, 3, -56.1, 6, 5.8, F),
      gust(13, 5, -62, 20, 5, F),
      gust(0, 7, -68.2, 6, 6.2, G), gust(0, 7, -77.25, 6, 5.1, G), gust(0, 7, -86.6, 6, 6.8, G),
    ],
    feathers: [
      { line: [[0, 0.7, -6], [0, 0.7, -27]], n: 8 }, { line: [[6, 1.15, -32], [20, 3.25, -32]], n: 5 }, { line: [[26, 3.7, -38], [26, 3.7, -57]], n: 7 },
      { line: [[20, 4.3, -62], [6, 7.1, -62]], n: 5 }, { line: [[0, 7.7, -68], [0, 7.7, -88]], n: 8 }],
    goals: [{ pos: [0, 7, -96], yaw: 0 }],
    route: lift([c1, c2, c3, c4, c5, [0, 7, -97]]),
  };
}

export default heldBreath();
