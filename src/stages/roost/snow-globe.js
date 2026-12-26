// A snow globe that somebody has wound up. The bowl turns, the island in the middle does not; the feathers ride round on the
// walls. Half the glass is gone, and the fat ones hang just under the holes.
import { polar, root, track, circle } from '../expert/kit.js';

const make = () => {
  const O = [0, 0, 0], I = 3.7, R = 12.6, H = 4.4, T = 12, RAD = Math.PI / 180, decor = { kind: 'decor' };
  const wall = (r) => { const t = Math.max(0, (r - 5.5) / (R - 5.5)); return -0.012 + H * t ** 2.3; }; // height of the bowl
  const tilt = (r) => Math.atan((wall(r + 0.05) - wall(r - 0.05)) / 0.1);
  const at = (r, a, d = 0.72) => { const q = tilt(r); return polar(O, r - d * Math.sin(q), a, wall(r) + d * Math.cos(q)); };
  const hill = (r) => 0.75 * Math.cos((r / (I - 0.1)) * (Math.PI / 2)) ** 1.6;
  // The glass: sixteen panes between iron ribs, leaning in, and more of it higher up where it has not come down.
  const N = 16, whole = [0, 1, 2, 5, 6, 7, 9, 10, 13, 14], rib = (a, top) => Array.from({ length: 9 }, (_, i) => { const e = (top * i) / 8; return polar(O, (R + 0.35) * Math.cos(e * RAD) ** 0.8, a, H - 0.3 + 11.5 * Math.sin(e * RAD)); });
  const pane = (i) => { const a = ((i + 0.5) * 360) / N, w = 2 * (R + 0.3) * Math.sin(Math.PI / N) - 0.16; return { shape: 'box', pos: polar(O, R + 0.12, a, H + 1.5), rot: [96, Math.atan2(-Math.cos(a * RAD), Math.sin(a * RAD)) / RAD, 0], size: [w, 0.1, 2.9], mat: 'glass' }; };
  return {
    id: 'snow-globe', bonus: true, time: 32, start: { pos: [0, 1.25, 0], yaw: 0 }, killY: -12,
    parts: [
      { shape: 'lathe', profile: Array.from({ length: 12 }, (_, i) => { const r = 0.02 + ((I - 0.12) * i) / 11; return [r, hill(r)]; }), thick: 0.7, seg: 48, mat: 'marble' }, root(0, -0.6, 0, 3.3, 9), { shape: 'disc', r: 0.46, h: 0.1, seg: 40, pos: [0, hill(0) + 0.006, 0], mat: 'brass', ghost: true, ...decor },
      // The street lamp from the little scene inside. The rest of the scene is gone.
      { shape: 'post', pos: polar(O, 1.6, 150, hill(1.6) - 0.2), r: 0.09, r2: 0.055, h: 3.3, seg: 16, mat: 'iron' }, { shape: 'post', pos: polar(O, 1.6, 150, hill(1.6) + 3.1), r: 0.15, r2: 0.24, h: 0.42, seg: 12, mat: 'glass', ghost: true, ...decor }, { shape: 'lathe', profile: [[0.02, 0.24], [0.16, 0.17], [0.33, 0]], thick: 0.03, seg: 24, pos: polar(O, 1.6, 150, hill(1.6) + 3.53), mat: 'copper', ghost: true, ...decor },
      // The foot it stood on, turned from one log; it does not turn any more.
      { shape: 'lathe', profile: [[3.4, -1.5], [6.2, -1.35], [7.4, -1.9], [7, -2.7], [8, -3.4], [7.9, -4.1]], thick: 0.4, seg: 56, mat: 'timber' }, { shape: 'lathe', profile: [[7.42, -1.85], [7.55, -2], [7.42, -2.2]], thick: 0.12, seg: 56, mat: 'brass', ghost: true, ...decor },
      { id: 'bowl', move: { type: 'spin', axis: 'y', period: T }, group: [
        { shape: 'lathe', profile: Array.from({ length: 24 }, (_, i) => { const r = I + ((R - I) * i) / 23; return [r, wall(r)]; }), thick: 0.45, seg: 84, mat: 'marble' },
        { shape: 'lathe', profile: [[R - 0.05, H + 0.02], [R + 0.28, H + 0.08], [R + 0.5, H - 0.25]], thick: 0.14, seg: 84, mat: 'brass' },
        whole.map(pane), Array.from({ length: N }, (_, i) => track(rib((i * 360) / N, [84, 60, 74, 38, 22, 66, 84, 52, 30, 78, 58, 20, 34, 70, 84, 40][i]), 0.13, 'iron', { thick: 0.13, ghost: true, ...decor })),
        track([...circle(R + 0.33, 48), circle(R + 0.33, 48)[0]].slice(0, 38).map(([x, z]) => [x, H + 4.2, z]), 0.12, 'brass', { thick: 0.12, ghost: true, ...decor }),
      ] },
    ],
    feathers: [
      Array.from({ length: 6 }, (_, i) => ({ at: polar(O, 2.4, 30 + i * 60, hill(2.4) + 0.7) })), Array.from({ length: 12 }, (_, i) => ({ at: at(i % 2 ? 5.6 : 7.4, i * 30), on: 'bowl' })),
      Array.from({ length: 12 }, (_, i) => ({ at: at(i % 2 ? 8.6 : 9.8, 15 + i * 30), on: 'bowl' })), [3.95, 8.5, 11.95].map((k) => ({ bunch: at(11.2, (k * 360) / N, 0.8), on: 'bowl' })),
    ].flat(),
    goals: [], route: [[0, 0.8, -3]],
  };
};

export default make();
