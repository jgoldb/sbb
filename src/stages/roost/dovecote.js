// A round pigeon house with half its wall gone. Up the ramp inside, in and out of the nesting boxes, some of which have lost
// their backs; and at the top, for whoever still has time, along what is left of the wall.
import { decor, polar, torn, crag, sector, random, limb } from '../advanced/kit.js';

const make = () => {
  const O = [0, 0, 0], H = 12, T = 720, IN = 6.1, OUT = 9.8, W = 11.9, D = [12, 13.25], R = random(61), SPUR = 86;
  const y = (t) => (H * t) / T, at = (r, t, up = 0) => polar(O, r, t, y(t) + up);
  const spiral = (r, a, b, up, more) => { const n = Math.max(2, Math.ceil((b - a) / 7.5)), f = (k) => (typeof r === 'function' ? r(k) : r); return { shape: 'track', smooth: false, points: Array.from({ length: n + 1 }, (_, i) => { const t = a + ((b - a) * i) / n; return { p: at(f(t), t, up), ...(more.w ? { w: more.w(t) } : {}) }; }), ...more }; };
  // Nesting boxes along the way: [where, half width in degrees]. The ones past 190 look out into the air: nothing behind them.
  const BOX = [[62, 7], [112, 8], [262, 8], [612, 8]];
  const walls = BOX.map(([t, h], i) => {
    const a = i ? BOX[i - 1][0] + BOX[i - 1][1] : 6, b = t - h, wide = (q) => Math.min(W - OUT, 0.35 + (q - a) * 0.17); // the far cheek of a box is splayed, so a fast ball is handed back to the ramp
    return spiral((q) => W - wide(q) / 2, a, b, 1.35, { width: 2, w: wide, thick: 2.1, mat: 'limestone' });
  });
  const last = BOX.at(-1)[0] + BOX.at(-1)[1]; walls.push(spiral((q) => W - Math.min(2.1, 0.35 + (q - last) * 0.17) / 2, last, T - 2, 1.35, { width: 2, w: (q) => Math.min(2.1, 0.35 + (q - last) * 0.17), thick: 2.1, mat: 'limestone' }));
  // The wall proper, course by course, with a row of real pigeon holes between every two courses.
  const drum = [], rows = 7, rh = 1.65;
  for (let i = 0; i < rows; i++) {
    const top = H - i * rh, end = i ? 206 + 11 * Math.sin(i * 1.9) - i * 1.5 : 196, from = i ? 4 + 9 * Math.sin(i * 2.3) : 0;
    drum.push({ shape: 'poly', pos: [0, top, 0], outline: sector(D[0], D[1], from, end, 6), thick: rh - 0.46, mat: i % 4 === 3 ? 'terracotta' : 'sandstone' });
    for (let a = from + 2.4, k = 0; a < end - 2.4; a += 8.4, k++) drum.push({ shape: 'box', pos: polar(O, 12.62, a, top - rh + 0.47), rot: [0, a, 0], size: [1.2, 0.52, 0.78 + 0.12 * R()], mat: 'sandstone' });
  }
  const pole = [0, 0.02, 0];
  const ladder = (deg, y0) => ({ rot: [0, deg, 0], group: [ // the potence: a ladder on arms that turned with the post, so that every nest could be reached
    { shape: 'box', size: [4.4, 0.22, 0.2], pos: [2.2, y0 + 7, 0], mat: 'timber', ghost: true, ...decor }, { shape: 'box', size: [4.4, 0.22, 0.2], pos: [2.2, y0 + 0.6, 0], mat: 'timber', ghost: true, ...decor },
    ...[-0.32, 0.32].map((z) => ({ shape: 'box', size: [0.12, 7.6, 0.1], pos: [4.45, y0 + 7.5, z], mat: 'timber', ghost: true, ...decor })),
    ...Array.from({ length: 11 }, (_, i) => ({ shape: 'box', size: [0.07, 0.07, 0.62], pos: [4.45, y0 + 0.5 + i * 0.65, 0], mat: 'timber', ghost: true, ...decor })),
  ] });
  const arc = (r, a, b, n, up) => Array.from({ length: n }, (_, i) => ({ at: at(r, a + ((b - a) * i) / Math.max(1, n - 1), up) }));
  const line = (r, a, b, k, yy) => Array.from({ length: k }, (_, i) => ({ at: polar(O, r, a + ((b - a) * i) / (k - 1), yy) }));
  return {
    id: 'dovecote', bonus: true, time: 34, start: { pos: polar(O, 8.1, -46, 0.5), yaw: -40 }, killY: -9,
    parts: [
      { shape: 'poly', pos: [0, H, 0], outline: sector(IN, 11.98, 0, 24, 6), thick: 0.9, mat: 'terracotta' },
      { shape: 'poly', pos: [0, H + 0.45, 0], outline: sector(IN, 11.98, 24, 25.4, 2), thick: 1.6, mat: 'sandstone' },
      spiral((IN + OUT) / 2, 0, T, 0, { width: OUT - IN, thick: 0.75, mat: 'terracotta' }), walls,
      // A kerb on the open side, as long as it lasts.
      spiral(IN - 0.14, 2, 415, 0.4, { width: 0.32, thick: 0.95, mat: 'limestone' }), spiral(IN - 0.14, 470, 560, 0.4, { width: 0.32, thick: 0.95, mat: 'limestone' }),
      BOX.map(([t, h]) => spiral((OUT + W) / 2, t - h, t + h, 0, { width: W - OUT, thick: 0.75, mat: 'sandstone' })),
      // Corbels: what the ramp stood on when there was still a wall under it.
      Array.from({ length: 20 }, (_, i) => { const t = 14 + i * 36; return { shape: 'box', pos: at(9.6, t, -0.7), rot: [0, t, 0], size: [4.2, 0.75, 0.7], mat: 'sandstone', ghost: true, ...decor }; }),
      drum,
      // A buttress still stands out from the top of the wall, one stone wide.
      { shape: 'box', pos: polar(O, 15.3, SPUR, H), rot: [0, SPUR, 0], size: [4.16, 0.9, 1.5], mat: 'sandstone' }, crag(polar(O, 14.5, SPUR, H - 0.85), 0.95, 9, 64),
      { shape: 'poly', pos: [0, 0, 0], outline: sector(4.4, OUT, -58, 0, 4), thick: 0.9, mat: 'terracotta' }, { shape: 'disc', r: 4.4, h: 0.9, seg: 48, mat: 'limestone' }, crag([0, -0.8, 0], 3.8, 9, 62), crag(polar(O, 7.4, -28, -0.8), 2.6, 6, 63),
      { shape: 'post', r: 0.36, r2: 0.28, h: H + 4.4, seg: 18, pos: pole, mat: 'timber' }, { shape: 'disc', r: 0.62, h: 0.22, seg: 24, pos: [0, 0.22, 0], mat: 'brass' },
      { id: 'potence', pos: [0, 0, 0], move: { type: 'spin', axis: 'y', period: 26 }, group: [ladder(0, 7), ladder(180, 2.4)] },
      // Ribs of the roof it had.
      [22, 64, 118, 172].map((a) => limb([polar(O, 13.5, a, H - 2), polar(O, 13.3, a, H + 3.6), polar(O, 9.2, a, H + 6), polar(O, 3.4 + (a % 3), a, H + 7.4)], 0.17, 0.12, 'timber', { ghost: true, ...decor })),
    ],
    feathers: [
      { at: polar(O, 8.2, -26, 0.7) }, { at: polar(O, 8.2, -8, 0.7) },
      ...Array.from({ length: 18 }, (_, i) => ({ at: at(8.1 + 0.4 * Math.sin(i * 1.7), 12 + i * 40.5, 0.7) })),
      { bunch: at(11, BOX[1][0], 0.75) }, { bunch: at(11.3, BOX[2][0], 0.75) }, ...[[10.4, 4], [11.3, 4], [11.3, 0], [11.3, -4], [10.4, -4]].map(([r, a]) => ({ at: at(r, BOX[3][0] + a, 0.7) })),
      ...line(12.6, 34, 190, 5, H + 0.7), { bunch: polar(O, 16.3, SPUR, H + 0.75) },
    ],
    goals: [],
    route: [...Array.from({ length: 24 }, (_, i) => at(8.1, 6 + i * 31, 0.5)), polar(O, 11, 12, H + 0.5), polar(O, 12.6, 30, H + 0.5), ...[50, 76].map((a) => polar(O, 12.6, a, H + 0.5)), polar(O, 13.2, SPUR, H + 0.5), polar(O, 16, SPUR, H + 0.5), polar(O, 13, SPUR + 3, H + 0.5), polar(O, 12.6, 115, H + 0.5), polar(O, 12.6, 150, H + 0.5), polar(O, 12.6, 190, H + 0.5)],
  };
};

export default make();
