// Swells of stone. The hollows are the road; at each bend the outer swell has been torn away half way up.
import { TAU, add, yawTo, random, torn, crag, sawn, limb, rope, smooth, trail, centred } from './kit.js';

function dryHarbour() {
  const ease = (d) => { const k = Math.max(0, Math.min(1, d / 14)); return k * k * (3 - 2 * k); };
  const wind = (d) => Math.sin((TAU * (d - 4)) / 45);
  const mid = (d) => 7.5 * wind(d) * ease(d);
  const bar = (d) => 2.2 * Math.exp(-(((d - 87.5) / 7.4) ** 2)); // the harbour bar: the one real climb, and one that can still be made from a standstill
  const dune = (x, z) => {
    const d = -z;
    const u = x - mid(d), off = wind(d) * Math.sign(u) * (1 - 0.1 * Math.exp(-(((d - 80) / 9) ** 2))); // off > 0: the outer side of a bend, which leans out over the drop; under the bar it leans less
    return -1.6 + 2.2 * (1 - 2.8 * Math.max(0, off) ** 1.5) * (1 - Math.cos((TAU * u) / 20)) / 2 + 0.55 * Math.sin((TAU * d) / 26) * ease(d) + bar(d);
  };
  // Edges snake the other way from the hollow, so the bends run close to them.
  const parts = [], cell = 4, grid = 0.8, rows = 27;
  for (let j = 0; j < rows; j++) {
    const d = (j + 0.5) * cell, R = random(j + 3);
    const lo = Math.round((-14 - 4.6 * wind(d) + (R() - 0.5) * 2.4) / grid), hi = Math.round((14 - 4.6 * wind(d) - (R() - 0.5) * 2.4) / grid);
    const cx = ((lo + hi) / 2) * grid, cz = -d;
    parts.push({ shape: 'field', size: [(hi - lo) * grid, cell], seg: [hi - lo, cell / grid], thick: 1.1, fn: (x, z) => dune(x + cx, z + cz), pos: [cx, 0, cz], mat: 'sandstone' });
  }
  // Drifts: thin lenses that sink into the stone at their shore, so the two never lie flush.
  const drift = (d, rx, rz, off = 0) => {
    const cx = mid(d) + off;
    parts.push({ shape: 'field', size: [rx * 2, rz * 2], seg: [16, 16], thick: 0.1, mat: 'sand', grip: 4, pos: [cx, 0, -d],
      fn: (x, z) => dune(x + cx, z - d) + 0.13 * Math.max(-1, 1 - (x / rx) ** 2 - (z / rz) ** 2) });
  };
  drift(26, 3.4, 4.5); drift(49, 3.4, 4.5); drift(70, 3, 3);
  const floor = (d, off = 0) => [mid(d) + off, dune(mid(d) + off, -d), -d];
  const end = floor(108), quayY = end[1] - 0.05;
  parts.push(
    torn(8, 8, 11, { thick: 1.4, pos: [0, 0, 1], mat: 'terracotta' }),
    { shape: 'track', points: [[0, 0, -3], [0, -0.25, -4.6], [0, -1.2, -8.2], [0, dune(0, -11.2) - 0.16, -11.2]], width: 4, thick: 0.3, mat: 'timber' },
    torn(8, 9, 12, { thick: 1.6, pos: [end[0], quayY, -112.5], mat: 'terracotta' }),
    crag([0, -1.3, 1], 3.4, 7, 1), crag([end[0], quayY - 1.5, -112.5], 3.4, 8, 2),
  );
  // A hull's ribs, still standing on the bar. The road goes up through them.
  for (let i = 0; i < 6; i++) {
    const d = 84.5 + i * 3.4, p = floor(d), yaw = yawTo(floor(d - 0.5), floor(d + 0.5)), tall = 5.6 + Math.sin((i + 0.6) / 1.9) * 2.2;
    for (const s of [-1, 1]) {
      if (i === 2 && s > 0) continue;
      parts.push({ group: [sawn(smooth([[3.3 * s, -1.2], [4.7 * s, 1.4], [5.1 * s, tall * 0.55], [4.5 * s, tall * 0.82], [3.3 * s, tall]], 18), 0.52, 0.36)], pos: p, rot: [0, yaw, 0] });
    }
  }
  // Mooring posts on the crests.
  for (const [d, off, h] of [[12, -10, 1.6], [16, -10, 2.2], [20, -10, 1.3], [34, 10, 2], [38, 10, 1.5], [42, 10, 2.3], [57, -10, 1.2], [61, -10, 2.1]]) parts.push({ shape: 'post', r: 0.32, r2: 0.27, h: h + 0.6, seg: 12, pos: add(floor(d, off), [0, -0.6, 0]), rot: [4, 0, off * 0.5], mat: 'timber' });
  // Boats that lay here when it blew. They are still on their way out, over the drop on the shady side, so that nothing falls across the road.
  const g = { ghost: true, kind: 'decor' };
  const boat = (pos, rot, L, B, H, seed) => {
    const R = random(seed), out = [], half = (z) => B * Math.max(0.06, 1 - Math.abs((2 * z) / L) ** 2.6), rise = (z) => 0.55 * H * ((2 * z) / L) ** 4;
    const on = (z, t, side) => { const a = (t * Math.PI) / 2; return [side * half(z) * Math.sin(a) ** 0.8, rise(z) + H * (1 - Math.cos(a)) ** 0.9, z]; };
    const zs = Array.from({ length: 11 }, (_, i) => (-0.47 + 0.094 * i) * L);
    zs.forEach((z) => { const T = [1, 0.8, 0.6, 0.4, 0.2, 0]; out.push({ group: [sawn(smooth([...T.map((t) => on(z, t, -1)), ...T.slice(0, 5).reverse().map((t) => on(z, t, 1))].map(([x, y]) => [x, y]), 26), 0.15, 0.13, 'timber', { ghost: true })], pos: [0, 0, z] }); });
    for (const side of [-1, 1]) {
      // Planking: whole along the bottom, torn shorter towards the rail.
      for (let k = 0; k < 6; k++) {
        const t = 0.1 + k * 0.155, z0 = (0.47 - (k > 2 ? R() * 0.3 : 0)) * L, z1 = (-0.47 + (k > 2 ? R() * 0.34 : 0)) * L, n = 9;
        const points = Array.from({ length: n }, (_, i) => { const z = z0 + ((z1 - z0) * i) / (n - 1), a = on(z, t - 0.05, side), b = on(z, t + 0.05, side), p = on(z, t, side); return { p: [p[0] + side * 0.05, p[1] - 0.07, z], w: 0.12 + 0.38 * half(z) / B, bank: (-side * Math.atan2(b[1] - a[1], Math.abs(b[0] - a[0])) * 180) / Math.PI }; });
        out.push({ shape: 'track', points, thick: 0.05, mat: 'timber', ...g });
      }
      out.push(limb(zs.map((z) => on(z, 1, side)), 0.08, 0.08, 'timber', { ghost: true }));
    }
    out.push(limb([on(-0.5 * L, 1, 0), ...zs.map((z) => [0, rise(z) - 0.12, z]), on(0.5 * L, 1, 0)], 0.11, 0.11, 'timber', { ghost: true }));
    parts.push({ group: out, pos, rot });
  };
  boat([-20.5, 4.2, -45], [16, 28, 38], 10, 1.75, 1.7, 5); boat([-25, 10, -70], [-24, -35, -62], 8, 1.45, 1.4, 6); boat([-15.5, 2.6, -96], [12, 64, 155], 7, 1.3, 1.25, 7);
  // An anchor that held, one fluke in the stone of the crest, with its chain run out to the mooring posts.
  const foot = add(floor(68, -9), [0, 0.15, 0]);
  parts.push({ pos: foot, rot: [18, 40, 38], group: [
    limb([[0, 0, 0], [0, 3.7, 0]], 0.17, 0.12, 'iron'), sawn(smooth([[-1.55, 1.15], [-0.95, 0.35], [0, -0.05], [0.95, 0.35], [1.55, 1.15]], 20), 0.26, 0.24, 'iron'),
    limb([[0, 3.3, -1.5], [0, 3.3, 1.5]], 0.15, 0.11, 'timber'), ...[-1, 1].map((q) => ({ shape: 'box', size: [0.09, 0.75, 0.62], pos: [q * 1.36, 1.5, 0], rot: [0, 0, q * -42], mat: 'iron', kind: 'decor' })),
  ] }, { ...rope([[67, -9.6], [65.6, -10.5], [64.2, -9.9], [62.6, -10.6], [61, -10]].map(([d, off]) => add(floor(d, off), [0, 0.06, 0])), 0.13), mat: 'iron' });
  const line = [8, 12, 16, 20, 24, 28, 32, 36, 40, 44, 48, 52, 56, 60, 64, 68, 72, 76, 80, 84, 88, 92, 96, 100, 104, 108].map((d) => floor(d));
  return {
    parts, start: { pos: [0, 0.5, 2.6], yaw: 0 }, time: 48, killY: -14,
    feathers: [trail(line.slice(1, 15), 18), trail(line.slice(17, 25), 8), { bunch: add(floor(18, -10), [0, 0.75, 0]) }, { bunch: add(floor(40, 10), [0, 0.75, 0]) }],
    goals: [{ pos: [end[0], quayY, -113.5], yaw: 0 }],
    route: [[0, 0.5, -3], ...line.map((p) => add(p, [0, 0.5, 0])), [end[0], quayY + 0.5, -114.5]],
  };
}

export default centred({ id: 'dry-harbor', ...dryHarbour() });
