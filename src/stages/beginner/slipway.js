// Lean, and the ball follows the stone. One long S: wide and kerbed while you learn, then steeper, narrower and open just where it bends.
import { ribbon, kerb, kerbOn, roundHead, spur, headKerb, bollard, roots } from './kit.js';

const make = () => {
  const pts = [
    { p: [0, 0, 7], w: 8 }, { p: [0, 0, -1], w: 8 }, { p: [0.8, -0.1, -9], w: 8 }, { p: [6, -1.2, -19], w: 7.4 }, { p: [13.5, -3, -27.5], w: 6.6 },
    { p: [18, -5, -37.5], w: 4.6 }, { p: [15.6, -7.2, -47], w: 3.7 }, { p: [6.6, -9, -51.5], w: 3 }, { p: [-3.4, -10.4, -54], w: 2.9 }, { p: [-9.6, -11.4, -61.5], w: 2.7 }, { p: [-6.5, -11.9, -71.5], w: 2.7 }, { p: [-6.5, -12, -80], w: 2.7 },
  ];
  const head = roundHead([-6.5, -12, -80], [0, -1], 6.2, 2.7);
  const road = ribbon({ points: [...pts, ...head.points.slice(1)], width: 8, thick: 1.4, mat: 'limestone' });
  const E = road.len, bend = 48, tongue = spur(road, bend, 1, 5.4, 2, { head: 1.9 });
  // Two iron launching rails let into the stone: they draw the line to follow. Flush, and not solid.
  const rail = (x) => ({ shape: 'track', mat: 'iron', ghost: true, smooth: false, width: 0.14, thick: 0.1, points: Array.from({ length: 133 }, (_, i) => road.at(3 + i / 2, x, 0.009)) });
  return {
    id: 'slipway', time: 40,
    start: { pos: [0, 0.5, 2], yaw: 0 }, killY: -23,
    parts: [
      road.part, rail(-1.1), rail(1.1), tongue.part,
      // The first bend has its kerb. The second has lost it on the outside, and the last run has none at all.
      kerb(road, -1, 0, 54), kerb(road, 1, 0, 37),
      headKerb(road, E - 10.6),
      kerbOn([[-4, 0, 7], [4, 0, 7]], 0.16, { h: 0.35 }),
      roots(road, 6, 92, 9, 6, 7),
      bollard([-4.8, 0, 3]), bollard([4.8, 0, 3]), bollard(road.at(E - 3.2, -6.4)), bollard(road.at(E - 3.2, 6.4)),
    ],
    feathers: [...road.trail(12, 40, 8), ...road.trail(52, 88, 9, (k) => 0.7 * Math.sin(k * 6)), { bunch: tongue.at(5.8, 0, 0.7) }],
    goals: [{ pos: head.centre, yaw: 0 }],
    route: [...road.path(12, E - 8), [head.centre[0], -11.5, head.centre[2] - 1]],
  };
};

export default make();
