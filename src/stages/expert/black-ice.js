// Rain that froze as it ran: one ribbon winding downhill with almost no friction. The long bends are banked like a
// bobsleigh run: take them at speed and they hold you, creep and you slide off the low side. The last two lean outwards.
import { polar, centre, lift, trail, box, track, root, pad, meander } from './kit.js';

function blackIce() {
  const top = 17.1, { points: ice, heading } = meander([0, top, -4], 90, 3.6, [
    { len: 4, drop: 0.2 }, { r: 11.5, turn: -102.9, drop: 1.8, bank: 22, w: 1.72 }, { r: 12.1, turn: 143, drop: 3.8, bank: -28, w: 1.76 },
    { r: 12.6, turn: -150.9, drop: 4, bank: 30, w: 1.74 }, { r: 10.2, turn: 127, drop: 1.6, bank: -18, w: 1.75 },
    { r: 8.8, turn: -115, drop: 2, bank: -5, w: 1.85 }, { r: 7.4, turn: 95, drop: 0.6, bank: 5, w: 1.85 }, { len: 3, drop: 0.1 }]);
  const tail = ice[ice.length - 1].p, END = polar(tail, Math.sqrt(16 - 0.8556), heading);
  const high = (i, side) => { const { p, w } = ice[i]; return [p[0] + side[0] * w * 0.3, p[1] + 1.1, p[2] + side[1] * w * 0.3]; };
  return {
    id: 'black-ice', time: 38, start: { pos: [0, top + 0.6, 1.5], yaw: 0 }, killY: tail[1] - 11,
    parts: [
      box(0, top, 0, 8, 8, 1.2, 'basalt'), root(0, top, 0, 4, 9),
      track(ice, 3, 'ice', { thick: 0.45, grip: 0.15 }),
      // Icicles where the ribbon thickened, well under the banked surface.
      ice.map(({ p, w }, i) => (i > 2 && i % 4 === 0 && i < ice.length - 2 ? root(p[0], p[1] - 0.5, p[2], w * 0.42, 5 + ((i * 7) % 5) * 1.6, 'ice', i * 31) : null)),
      pad(END, 4, [[heading + 180, 1.85]], 'marble', { chip: 0.15 }), root(...END, 3.8, 9),
    ],
    feathers: [trail(ice, 26, { from: 0.05, to: 0.96 }), { bunch: high(6, [-0.6, -0.8]) }, { bunch: high(21, [0.3, -0.95]) }].flat(),
    goals: [{ pos: polar(END, 2, heading), yaw: heading - 90 }],
    route: lift([...centre(ice), END, polar(END, 3.2, heading)]),
  };
}

export default blackIce();
