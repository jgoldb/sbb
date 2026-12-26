// The last of the wind down here stands about in columns. Each one leans on you one way and never changes its mind:
// go round it, lean against it, or run into it from the right side and be carried over what is missing.
import { add, random, torn, crag, trail, rope, centred } from './kit.js';

function dustDevils() {
  const parts = [], zones = [];
  /** Open shelf of layered rock. corners: [[x, z], ...] at height y; its rim is weathered, inwards only. */
  const shelf = (corners, y, seed, { deep = 9, mat = 'sandstone' } = {}) => {
    const R = random(seed), rim = [], n = corners.length, c = corners.reduce((s, p) => [s[0] + p[0] / n, s[1] + p[1] / n], [0, 0]);
    corners.forEach((p, i) => { const q = corners[(i + 1) % n], l = Math.hypot(q[0] - p[0], q[1] - p[1]), m = Math.max(1, Math.round(l / 1.5)); for (let j = 0; j < m; j++) { const k = j / m, x = p[0] + (q[0] - p[0]) * k, z = p[1] + (q[1] - p[1]) * k, in_ = (j ? R() * 0.4 : 0.1) / Math.hypot(x - c[0], z - c[1]); rim.push([x + (c[0] - x) * in_, z + (c[1] - z) * in_]); } });
    const bed = (k, dy, thick, m) => ({ shape: 'poly', outline: rim.map(([x, z]) => { const q = k * (0.94 + R() * 0.1); return [c[0] + (x - c[0]) * q, c[1] + (z - c[1]) * q]; }), thick, pos: [0, y - dy, 0], mat: m, kind: 'decor' });
    const wide = Math.min(...corners.map((p) => Math.hypot(p[0] - c[0], p[1] - c[1])));
    parts.push({ shape: 'poly', outline: rim, thick: 0.7, pos: [0, y, 0], mat }, bed(0.9, 0.68, 0.6, 'terracotta'), bed(0.76, 1.26, 0.6, 'sandstone'), crag([c[0], y - 1.8, c[1]], wide * 0.62, deep, seed));
  };
  /** Sand swept into a drop with a long tail: what lies on the floor points the way the wind goes. */
  const drift = (at, d, r, tail) => { const pts = Array.from({ length: 26 }, (_, i) => { const a = (i / 26) * Math.PI * 2, c = Math.cos(a), k = 1 - 0.75 * Math.max(0, c) ** 1.5; return [c > 0 ? c * tail : c * r, Math.sin(a) * r * k]; }); parts.push({ shape: 'poly', outline: pts.map(([u, v]) => [d[0] * u - d[2] * v, d[2] * u + d[0] * v]), thick: 0.02, pos: add(at, [0, 0.007, 0]), mat: 'sand', kind: 'decor', ghost: true }); };
  /**
   * A column of wind with what it has picked up going round in it, and a rope's end on a stake that shows from afar which way it pulls.
   * at: middle of its foot; size [x, z]; push: acceleration (the ball can lean against 12.5); tail: the sand on the floor, [dx, dz, girth, length].
   */
  const devil = (at, size, push, { h = 6, pulse, seed, stake, tail } = {}) => {
    const R = random(seed), r = Math.min(...size) / 2;
    zones.push({ type: 'wind', pos: add(at, [0, h / 2 - 0.6, 0]), size: [size[0], h, size[1]], force: push, ...(pulse && { pulse }) });
    // Chips on two arms of a rising spiral, narrow at the foot and wide at the top, and a few dragged round on the floor. Where the camera goes through, the middle stays clear.
    [[1.7, 0, 16], [2.3, 1, 16], [3.4, 2, 9]].forEach(([period, k, n]) => parts.push({ pos: at, move: { type: 'spin', axis: 'y', period }, group: Array.from({ length: n }, (_, i) => {
      const u = i / n, y = k === 2 ? 0.2 + R() * 0.4 : 0.3 + u * (h - 0.9) + R() * 0.3, a = k * Math.PI + u * 9 + R() * 0.7, q = Math.max(k < 2 && y > 1.5 ? 1.5 : 0, k === 2 ? r * (0.6 + R() * 0.35) : r * (0.2 + 0.68 * u) * (0.85 + R() * 0.3)), s = 0.045 + R() * R() * 0.12, stick = R() < 0.25;
      return { shape: 'box', size: stick ? [0.04, 0.035, 0.3 + R() * 0.5] : [s * 1.6, s, s * 1.9], pos: [Math.cos(a) * q, y, Math.sin(a) * q], rot: [stick ? R() * 40 - 20 : R() * 90, R() * 360, R() * 90], mat: stick ? 'timber' : R() < 0.4 ? 'sandstone' : 'terracotta', kind: 'decor', ghost: true };
    }) }));
    const l = Math.hypot(push[0], push[2]), d = [push[0] / l, 0, push[2] / l];
    if (tail) drift(add(at, [tail[0], 0, tail[1]]), d, tail[2], tail[3]);
    if (stake) {
      const top = add(stake, [0, 2.6, 0]), lift = push[1] ? 0.5 : 0;
      parts.push({ shape: 'post', r: 0.09, r2: 0.055, h: 2.9, seg: 9, pos: add(stake, [0, -0.2, 0]), rot: [d[2] * 7, 0, d[0] * -7], mat: 'timber', kind: 'decor', ghost: true });
      for (const o of [0, 1, 2]) parts.push(rope(Array.from({ length: 13 }, (_, i) => { const k = i / 12, w = Math.sin(k * 11 + o * 1.7) * 0.26 * Math.min(1, k * 1.6), x = k * (3.3 - o * 0.7); return add(top, [d[0] * x - d[2] * w, -0.1 - o * 0.14 + lift * x - (lift ? 0 : 0.16 * x * k) + Math.cos(k * 9 + o) * 0.1 * k, d[2] * x + d[0] * w]); }), 0.055));
    }
  };

  // First shelf: one leans right, the next leans left. The way winds between them; the bold go straight through and lean back.
  shelf([[3.6, 6], [4.6, 0], [5.4, -8], [5.2, -17], [4.2, -23.5], [-1.4, -23.5], [-5, -18], [-5.4, -9], [-4.6, 0], [-3.6, 6]], 0, 161);
  devil([1.1, 0, -8], [7.4, 5], [21, 0, 0], { seed: 1, stake: [-2.1, 0, -5.2], tail: [-1, 0, 1.5, 4.4] });
  devil([-1.1, 0, -15.8], [7.4, 5], [-21, 0, 0], { seed: 2, stake: [2.1, 0, -18.6], tail: [1, 0, 1.5, 4.2] });
  // The first gap is wider than a jump. The column over it makes up the rest.
  devil([1.4, -1, -26.4], [5, 9.4], [0, 25, -12], { h: 8, seed: 3, stake: [3.7, 0, -22.2], tail: [0, 4.4, 0.9, 2] });
  const B = -1;
  shelf([[5, -31.4], [6, -38], [3.6, -44.4], [-2.4, -44.6], [-3.6, -38], [-1.8, -31.4]], B, 162);
  // A spine with a gusty column across it: it takes a breath every three seconds.
  parts.push({ ...torn(2, 14.4, 163, { thick: 0.9, bite: 0.2, mat: 'terracotta' }), pos: [-9.5, B - 0.006, -40.6], rot: [0, 90, 0] }, crag([-7.4, B - 0.8, -40.6], 1.1, 5, 163), crag([-12, B - 0.8, -40.7], 1, 4, 164));
  devil([-9.6, B, -40.6], [5.4, 5], [0, 0, 20.5], { seed: 4, pulse: { period: 3.2, duty: 0.52, phase: 0.1 }, stake: [-3, B, -43] });
  // Two columns on one shelf. One goes over the edge into nothing, one goes on.
  shelf([[-15.6, -36.6], [-15.4, -44], [-17.4, -47.6], [-24, -47.4], [-26, -42], [-24.4, -36], [-19.6, -34.6]], B, 165);
  devil([-24, B, -39.4], [4.6, 5], [-15, 0, 0], { seed: 5, stake: [-20.4, B, -36.2], tail: [0.8, 0, 1.4, 2.2] });
  devil([-20.4, B - 0.8, -50.2], [5, 9], [0, 25, -13], { h: 8, seed: 6, stake: [-17.6, B, -46], tail: [0, 3.9, 0.9, 1.6] });
  const D = -2;
  shelf([[-23.6, -55.6], [-24.4, -62], [-22.6, -68.4], [-17.4, -69], [-15.6, -63], [-17, -55.4]], D, 166);
  // The last spine has three across it, and they do not agree.
  parts.push({ ...torn(2, 21, 167, { thick: 0.9, bite: 0.2, mat: 'terracotta' }), pos: [-6.4, D - 0.006, -65], rot: [0, 90, 0] }, crag([-11.6, D - 0.8, -65], 0.95, 5, 167), crag([-6.4, D - 0.8, -65], 0.95, 4, 170), crag([-1.4, D - 0.8, -65], 0.95, 5, 168));
  [-12.2, -6.8, -1.4].forEach((x, i) => { const s = i % 2 ? -1 : 1; devil([x, D, -65], [5.2, 5], [0, 0, 16 * s], { seed: 7 + i, stake: [[-16.6, D, -67.6], null, [3.9, D, -61.9]][i] }); });
  shelf([[3.2, -61.2], [3, -68.8], [9, -69.6], [12.6, -65], [9.4, -60.6]], D, 169, { mat: 'terracotta' });

  const f = [[0, 0, 0], [-3.6, 0, -6], [-3.6, 0, -10], [3.6, 0, -14], [3.6, 0, -17.8], [1.4, 0, -21.8], [1.4, 1, -26], [1.4, B, -32.6], [0.6, B, -38], [-2, B, -40.6], [-16, B, -40.7], [-20, B, -43], [-20.4, B, -46], [-20.4, 0, -50.5], [-20.4, D, -56.8], [-20, D, -62.4], [-16, D, -65], [3.4, D, -65], [7, D, -65]];
  return {
    parts, zones, start: { pos: [0, 0.5, 3.4], yaw: 0 }, time: 38, killY: -13,
    feathers: [trail(f.slice(0, 6), 8), trail(f.slice(5, 8), 4), trail(f.slice(9, 11), 5), trail(f.slice(12, 15), 4), trail(f.slice(16, 18), 4), { bunch: [4.2, 0.75, -8] }],
    goals: [{ pos: [7.6, D, -65], yaw: -90 }], route: [...f.map((p) => add(p, [0, 0.5, 0])), [9, D + 0.5, -65]],
  };
}

export default centred({ id: 'dust-devils', ...dustDevils() });
