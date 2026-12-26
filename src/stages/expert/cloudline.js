// Ridgelines with climbs and dips. The long way round is two balls wide; the blade straight across is one.
import { centre, lift, trail, box, track, root, keel, dock, pad } from './kit.js';

function cloudline() {
  const S1 = [-6, 4.5, -44], S2 = [-4, 6, -72], END = [30, 10, -96];
  // The ridges lean outwards a few degrees in the bends: standing still is not free.
  const climb = [[0, 0, -4], [0, 0.2, -7], { p: [3.5, 1.6, -15], bank: -5 }, { p: [5, 3.6, -23], bank: -7 }, [1.5, 4.8, -31], dock(S1, 3.2, 300, 2.1, 2), dock(S1, 3.2, 300, 2.1)];
  const loop = [dock(S1, 3.2, 190, 2.1), dock(S1, 3.2, 190, 2.1, 2), { p: [-18, 3.4, -49], bank: -7 }, { p: [-22, 3.2, -58], bank: -9 }, { p: [-18, 5.2, -67], bank: -7 }, dock(S2, 3.2, 170, 2.1, 2), dock(S2, 3.2, 170, 2.1)];
  const blade = [dock(S1, 3.2, 86, 1.1), dock(S1, 3.2, 86, 1.1, 2), [-4.9, 6.1, -59], dock(S2, 3.2, 266, 1.1, 2), dock(S2, 3.2, 266, 1.1)];
  const crest = [dock(S2, 3.2, 10, 1.9), dock(S2, 3.2, 10, 1.9, 2), { p: [7, 8, -76], w: 1.85 }, { p: [13, 6.8, -73.6], w: 1.9 }, { p: [19, 8, -76], w: 2 }, { p: [25, 8.3, -77.6], w: 2.6 }, { p: [29.6, 9.3, -83.6], w: 2.5 }, { p: dock(END, 4.4, 270, 1.9, 2), w: 1.85 }, { p: dock(END, 4.4, 270, 1.9), w: 1.85 }];
  return {
    id: 'cloudline', time: 42, start: { pos: [0, 0.6, 1.5], yaw: 0 }, killY: -14,
    parts: [
      box(0, 0, 0, 8, 8, 1.2, 'basalt'), root(0, 0, 0, 4.2, 7),
      track(climb, 1.9, 'basalt', { thick: 0.6 }), keel(climb, 2, 'basalt'),
      pad(S1, 3.2, [[300, 2.1], [190, 2.1], [86, 1.1]], 'basalt', { chip: 0.3 }), root(...S1, 3, 8),
      track(loop, 2.1, 'basalt', { thick: 0.6 }), keel(loop, 2, 'basalt', 3),
      track(blade, 1.1, 'marble', { thick: 0.5 }), keel(blade, 1, 'basalt', 1.6),
      pad(S2, 3.2, [[170, 2.1], [266, 1.1], [10, 1.9]], 'basalt', { chip: 0.3 }), root(...S2, 3, 9, 'basalt', 20),
      track(crest, 1.8, 'basalt', { thick: 0.6 }), keel(crest, 1.8, 'basalt', 2.8),
      pad(END, 4.4, [[270, 1.9]], 'marble', { chip: 0.2 }), root(...END, 4.2, 9),
    ],
    feathers: [trail(climb, 9), trail(loop, 9), trail(crest, 9), { bunch: [-4.9, 6.8, -59] }].flat(),
    goals: [{ pos: [30, 10, -98], yaw: 0 }],
    route: lift([...centre(climb), S1, ...centre(loop), S2, ...centre(crest), END, [30, 10, -99]]),
  };
}

export default cloudline();
