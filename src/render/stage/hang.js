// What the gale was carrying when it stopped. Everything here is still: broken stone and splinters
// strung out downwind of each torn edge, ropes and chains blown to one side, water caught as beads.
// It all stays below the floors and away from anywhere the ball or the camera goes.
import { IcosahedronGeometry, InstancedMesh, Matrix4, Quaternion, Vector3 } from 'three';
import { noise, tube, basis, unit, fracture } from './geo.js';
import { CLASS, rivet, splinters, lump, cut } from './dress.js';

const V = new Vector3(), X = [];
const toStage = (part, p) => { V.set(p[0], p[1], p[2]).applyMatrix4(part.matrix); return [V.x, V.y, V.z]; };
const ID = new Matrix4();

/** A line hanging from a point, bent downwind more the further it is from its hold. */
function blown(a, gust, L, n, r, lift = 1) {
  const out = [], sw = (r() - 0.5) * 0.5, side = [-gust[2], 0, gust[0]];
  for (let i = 0; i <= n; i++) { const u = i / n, w = Math.sin(u * 6 + sw * 9) * 0.05 * u * L + sw * 0.4 * u * u * L; out.push([a[0] + gust[0] * L * 0.78 * Math.pow(u, 1.55) * lift + side[0] * w, a[1] - L * (u * 0.95 - 0.42 * u * u * lift), a[2] + gust[2] * L * 0.78 * Math.pow(u, 1.55) * lift + side[2] * w]); }
  return out;
}

function chain(g, pts, s) {
  // Oval links, every other one turned a quarter.
  let d = 0, k = 0; const P = [], pitch = s * 3.1;
  for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i], l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]); while (d < l) { const f = d / l; P.push([a.map((v, j) => v + (b[j] - v) * f), unit([b[0] - a[0], b[1] - a[1], b[2] - a[2]])]); d += pitch; } d -= l; }
  for (const [c, t] of P) {
    const u0 = unit([t[1], -t[0], 0.2]), w0 = [t[1] * u0[2] - t[2] * u0[1], t[2] * u0[0] - t[0] * u0[2], t[0] * u0[1] - t[1] * u0[0]], u = k++ & 1 ? u0 : w0, ring = [];
    for (let i = 0; i <= 12; i++) { const a = (i / 12) * 6.28319, x = Math.sin(a) * s * 1.15, y = Math.cos(a) * s * 2.05 * (1 - 0.12 * Math.cos(2 * a)); ring.push([c[0] + u[0] * x + t[0] * y, c[1] + u[1] * x + t[1] * y, c[2] + u[2] * x + t[2] * y]); }
    tube(g, ring, s * 0.42, { seg: 5, cap: false });
  }
}

export function hangDebris(ctx, parts) {
  const { r, gust, floors, detail, world, root, mats, owned } = ctx, drops = [], wet = world === 'estuary';
  const shards = Array.from({ length: 10 }, () => fracture(r, 1, r.range(0.35, 0.7), r.range(0.5, 1), 6)), chips = Array.from({ length: 6 }, () => fracture(r, 1, 0.7, 0.8, 2));
  const total = parts.reduce((s, p) => s + p.chart.runs.reduce((q, u) => q + (u.kind === 'hole' ? 0 : u.len), 0), 0), budget = Math.min(1, 420 / (total + 1));
  const free = (p, w = 1.7) => !floors.busy(p[0], p[1], p[2], w);

  for (const part of parts) {
    const { chart } = part, mat = part.def.mat ?? 'limestone', k = CLASS[mat] ?? 'stone', T = chart.thick, M = part.matrix, lg = ctx.local(M, gust), down = ctx.local(M, [0, -1, 0]);
    if (Math.abs(M.elements[5]) < 0.8) continue; // tilted walls and the like
    for (const run of chart.runs) {
      if (run.kind === 'hole' || run.len < 0.8) continue;
      const open = (s) => !ctx.abuts(part, run, s), D = {}, each = (gap, fn) => { for (let s = gap * r.range(0.2, 0.9); s < run.len - 0.2; s += gap * r.range(0.65, 1.4)) if (open(s)) fn(s, run.dirs(s, D)); };

      // Torn-off lines.
      each(11, (s, d) => {
        const a = [...run.point(s, 0.035, -Math.min(0.3, T * 0.5), X)], iron = ctx.geo('iron', part); iron.tint(0.95); rivet(iron, a, d.o, 0.045, 10);
        const ring = []; for (let i = 0; i <= 14; i++) { const q = (i / 14) * 6.283; ring.push([a[0] + d.o[0] * 0.05 + d.t[0] * Math.sin(q) * 0.075, a[1] - 0.075 + Math.cos(q) * 0.075, a[2] + d.o[2] * 0.05 + d.t[2] * Math.sin(q) * 0.075]); } tube(iron, ring, 0.013, { seg: 6, cap: false });
        const b = [a[0] + d.o[0] * 0.05, a[1] - 0.14, a[2] + d.o[2] * 0.05], L = r.range(1.1, 3.2), pts = blown(b, lg, L, 20, r);
        if (!free(toStage(part, pts[20]), 0.8)) return;
        if (r() < 0.4) { iron.tint(0.9); chain(iron, pts, 0.032); return; }
        const g = ctx.geo('rope', part), R = r.range(0.022, 0.036); g.tint(r.range(0.8, 1.1)); tube(g, pts, R, { seg: 7 });
        const e = pts[20], t = unit([e[0] - pts[19][0], e[1] - pts[19][1], e[2] - pts[19][2]]); // unlaid end: strands springing apart
        for (let i = 0; i < 7; i++) { const w = [(r() - 0.5) * 0.9, (r() - 0.5) * 0.9, (r() - 0.5) * 0.9], l = r.range(0.1, 0.3); tube(g, [0, 0.4, 1].map((u) => e.map((v, j) => v + (t[j] + w[j] * u) * l * u + lg[j] * 0.06 * u)), (u) => R * 0.34 * (1.1 - u), { seg: 4, cap: false }); }
      });

      // Plumes of broken stone, each one a single throw: big pieces near, dust far.
      each(6.5 / Math.max(0.35, budget), (s, d) => {
        if (k === 'metal') return;
        const at = toStage(part, run.point(s, 0.1, -T * 0.7, X)), stone = k === 'wood' ? null : mat, o = ctx.dirToStage(M, d.o), n = Math.round(r.range(11, 25) * detail), dir = unit([gust[0] * 0.9 + o[0] * 0.8, -0.28, gust[2] * 0.9 + o[2] * 0.8]), g = ctx.geo(stone ? cut(ctx, stone) : 'timber', part).use(ID);
        for (let i = 0; i < n; i++) {
          const u = Math.pow(r(), 1.35), far = 0.35 + u * 7.5, sp = 0.18 + u * 1.7, p = [at[0] + dir[0] * far + (r() - 0.5) * sp, at[1] + dir[1] * far - r() * 0.5 - (r() - 0.35) * sp * 0.8, at[2] + dir[2] * far + (r() - 0.5) * sp];
          if (!free(p)) continue;
          const size = (0.05 + 0.34 * Math.pow(r(), 2.6)) * (1.15 - 0.75 * u), [bx, by, bz] = basis(r), v = r.range(0.75, 1.1); g.tint(v * 1.02, v, v * 0.97);
          if (stone) lump(g, size > 0.1 ? r.pick(shards) : r.pick(chips), p, bx, by, bz, size, 0.95, 0.12);
          else { const q = p.map((c, j) => c + bx[j] * size * 3.4); tube(g, [p, p.map((c, j) => (c + q[j]) / 2 + by[j] * size * 0.06), q], (f) => size * (f < 0.3 ? 0.11 : f < 0.8 ? 0.14 : 0.012), { seg: 3, squash: 0.45 }); }
        }
        const grit = Math.round(70 * detail); for (let i = 0; i < grit; i++) { const u = r(), far = 0.2 + u * 9, sp = 0.3 + u * 2.4, p = [at[0] + dir[0] * far + (r() - 0.5) * sp, at[1] + dir[1] * far - r() * 0.6 - (r() - 0.4) * sp * 0.8, at[2] + dir[2] * far + (r() - 0.5) * sp]; if (!free(p, 1)) continue; const z = r.range(0.006, 0.026), a = r() * 6.28, c = Math.cos(a) * z, e = Math.sin(a) * z; g.tint(1.05); g.face([[p[0] + c, p[1], p[2] + e], [p[0] - e, p[1] + z, p[2] + c], [p[0] - c, p[1] - z * 0.4, p[2] - e]], 0, 1); g.face([[p[0] + c, p[1], p[2] + e], [p[0] - c, p[1] - z * 0.4, p[2] - e], [p[0] - e, p[1] + z, p[2] + c]], 0, 1); }
        g.use(M);
        // The sea was in it too: a sheet of water torn into beads.
        if (wet && r() < 0.75) { const w = unit([dir[0] + (r() - 0.5) * 0.7, r.range(-0.15, 0.1), dir[2] + (r() - 0.5) * 0.7]), m = Math.round(34 * detail * Math.max(0.4, budget)); for (let i = 0; i < m; i++) { const u = Math.pow(r(), 0.8), far = 0.4 + u * 6, bow = -0.35 * u * u * 3, sp = 0.1 + u * 0.7, p = [at[0] + w[0] * far + (r() - 0.5) * sp, at[1] - 0.25 + w[1] * far + bow + (r() - 0.5) * sp * 0.6, at[2] + w[2] * far + (r() - 0.5) * sp]; if (free(p, 1)) drops.push([p, r.range(0.008, 0.045) * (1.2 - 0.6 * u), w]); } }
      });

      if (world === 'estuary' && k !== 'metal' && k !== 'ice') growWeed(ctx, part, run, each, T, lg, k);
      if (world === 'canyon' && k !== 'metal') growRoots(ctx, part, run, each, T, lg);
      if (world === 'storm') growIce(ctx, part, run, each, T, lg, down);
      if (k === 'wood') each(7, (s, d) => { const g = ctx.geo(mat, part), p = [...run.point(s, 0.03, -0.09, X)]; g.tint(1.3, 1.15, 0.95); splinters(g, r, p, unit([d.o[0] + lg[0] * 0.4, -0.35, d.o[2] + lg[2] * 0.4]), 0.25, 0.05, 6); });
    }
  }

  if (drops.length) {
    const geo = new IcosahedronGeometry(1, 1), m = new InstancedMesh(geo, mats.get('drop'), drops.length), A = new Matrix4(), q = new Quaternion(), up = new Vector3(1, 0, 0), d = new Vector3(), s = new Vector3();
    drops.forEach(([p, z, w], i) => m.setMatrixAt(i, A.compose(V.set(...p), q.setFromUnitVectors(up, d.set(...w)), s.set(z * 1.5, z, z)))); m.computeBoundingSphere(); root.add(m); owned.push(geo, m);
  }
}

/** Bladderwrack and limpets on the wet lower courses. */
function growWeed(ctx, part, run, each, T, lg, k) {
  const { r } = ctx, g = ctx.geo('weed', part), sh = ctx.geo('shell', part);
  each(1.5 / ctx.detail, (s, d) => {
    if (r() < 0.35) return; const lush = 0.5 + noise(s * 0.4, 2, 7), n = Math.round(r.range(6, 15) * lush);
    for (let i = 0; i < n; i++) {
      const s2 = Math.min(run.len, Math.max(0, s + (r() - 0.5) * 0.7)), a = [...run.point(s2, 0.015, -Math.min(T, 0.24) - r() * Math.max(0.05, T * 0.6), X)], L = r.range(0.18, 0.75) * lush, w = r.range(0.012, 0.03), v = r.range(0.7, 1.5); g.tint(v * 1.1, v, v * 0.7);
      const leaf = (p0, len, wid, bend, depth) => {
        const seg = 5; let b = -1, end = p0;
        for (let j = 0; j <= seg; j++) { const u = j / seg, c = [p0[0] + d.o[0] * 0.05 * u + lg[0] * len * 0.62 * u * u + d.t[0] * bend * u * len, p0[1] - len * (u - 0.3 * u * u), p0[2] + d.o[2] * 0.05 * u + lg[2] * len * 0.62 * u * u + d.t[2] * bend * u * len], q = wid * (0.7 + 0.5 * Math.sin(u * 3 + bend * 9)) * (u > 0.85 && depth ? 0.5 : 1), row = g.n, nx = d.o[0] + lg[0] * -0.5 * u, nz = d.o[2] + lg[2] * -0.5 * u; for (const e of [-1, 1]) g.vert(c[0] + d.t[0] * q * e, c[1], c[2] + d.t[2] * q * e, nx, 0.35, nz, e * wid, u * len, 0, 0.7 + 0.5 * u); if (b >= 0) g.quad(b, row, row + 1, b + 1); b = row; end = c; }
        if (!depth && r() < 0.7) for (const e of [-0.5, 0.45]) leaf(end, len * 0.45, wid * 0.8, bend + e, 1);
      };
      leaf(a, L, w, (r() - 0.5) * 0.7, 0);
    }
  });
  if (k === 'stone') each(1.1 / ctx.detail, (s, d) => { for (let i = Math.round(r() * 5); i > 0; i--) { const s2 = Math.min(run.len, Math.max(0, s + (r() - 0.5) * 0.5)), a = [...run.point(s2, -0.012, -0.08 - r() * Math.max(0.05, T - 0.1), X)], R = r.range(0.014, 0.036), v = r.range(0.7, 1.25); sh.tint(v, v * 0.98, v * 0.9); cone(sh, a, d.o, R, R * 0.8); } });
}
function cone(g, p, n, R, h) {
  const u = unit([n[2], 0.01, -n[0]]), v = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]], c = 9; let b = -1;
  for (let i = 0; i <= c; i++) { const a = (i / c) * 6.28319, x = Math.cos(a), y = Math.sin(a), rib = i & 1 ? 0.93 : 1.05, e = [u[0] * x + v[0] * y, u[1] * x + v[1] * y, u[2] * x + v[2] * y], k = g.vert(p[0] + e[0] * R * rib, p[1] + e[1] * R * rib, p[2] + e[2] * R * rib, e[0] + n[0] * 0.8, e[1] + n[1] * 0.8, e[2] + n[2] * 0.8, 0, 0, 0, 0.7); g.vert(p[0] + n[0] * h * 0.98 + e[0] * R * 0.12, p[1] + n[1] * h + e[1] * R * 0.12, p[2] + n[2] * h * 0.98 + e[2] * R * 0.12, e[0] * 0.5 + n[0], e[1] * 0.5 + n[1], e[2] * 0.5 + n[2], 0, 0, 1, 1.3); if (i) { g.quad(b, k, k + 1, b + 1); g.tri(b + 1, k + 1, k + 1); } b = k; }
}

/** Dead roots and dry grass in the joints of canyon rock. */
function growRoots(ctx, part, run, each, T, lg) {
  const { r } = ctx, g = ctx.geo('root', part), st = ctx.geo('straw', part);
  const branch = (p, dir, L, R, depth) => { const pts = [p]; let c = p, d = dir; const n = 5; for (let i = 1; i <= n; i++) { d = unit([d[0] + (r() - 0.5) * 0.55 + lg[0] * 0.16, d[1] + (r() - 0.5) * 0.4 - 0.05, d[2] + (r() - 0.5) * 0.55 + lg[2] * 0.16]); c = [c[0] + (d[0] * L) / n, c[1] + (d[1] * L) / n, c[2] + (d[2] * L) / n]; pts.push(c); if (depth < 2 && i > 1 && r() < 0.5) branch(c, unit([d[0] + (r() - 0.5) * 1.4, d[1], d[2] + (r() - 0.5) * 1.4]), L * r.range(0.35, 0.6), R * 0.55, depth + 1); } g.tint(r.range(0.7, 1.3)); tube(g, pts, (u) => R * (1.05 - 0.85 * u), { seg: 4, cap: false }); };
  each(3.2 / ctx.detail, (s, d) => { const a = [...run.point(s, -0.12, -T * r.range(0.6, 1), X)]; branch(a, unit([d.o[0] * 0.7 + lg[0] * 0.4, -0.8, d.o[2] * 0.7 + lg[2] * 0.4]), r.range(0.5, 1.6), r.range(0.012, 0.032), 0); });
  each(3.4 / ctx.detail, (s, d) => { const a = [...run.point(s, 0.012, -Math.min(0.24, T * 0.5) - 0.01, X)]; for (let i = 0; i < 14; i++) { const L = r.range(0.12, 0.34), e = [d.o[0] * r.range(0.4, 1) + lg[0] * 0.9 + (r() - 0.5) * 0.7, r.range(-0.75, 0.12), d.o[2] * r.range(0.4, 1) + lg[2] * 0.9 + (r() - 0.5) * 0.7], b = [a[0] + d.t[0] * (r() - 0.5) * 0.16, a[1], a[2] + d.t[2] * (r() - 0.5) * 0.16]; st.tint(r.range(0.6, 1.3)); tube(st, [0, 0.5, 1].map((u) => [b[0] + e[0] * L * u, b[1] + e[1] * L * u - 0.1 * L * u * u, b[2] + e[2] * L * u]), (u) => 0.0028 * (1.1 - u), { seg: 3, cap: false }); } });
}

/** Icicles that froze while the gale was pushing them over. */
function growIce(ctx, part, run, each, T, lg, down) {
  const { r } = ctx, g = ctx.geo('icicle', part); g.tint(1);
  each(1.3 / ctx.detail, (s) => {
    if (r() < 0.3) return; const n = Math.round(r.range(3, 9));
    for (let i = 0; i < n; i++) { const s2 = Math.min(run.len, Math.max(0, s + (r() - 0.5) * 0.9)), a = [...run.point(s2, -0.005, -Math.min(0.24, T * 0.6), X)], L = r.range(0.1, 0.75) * (0.4 + noise(s2 * 1.3, 1, 3)), R = 0.012 + L * 0.036, pts = []; for (let j = 0; j <= 4; j++) { const u = j / 4; pts.push([a[0] + down[0] * L * u + lg[0] * L * (0.55 * u + 0.12 * u * u), a[1] + down[1] * L * u, a[2] + down[2] * L * u + lg[2] * L * (0.55 * u + 0.12 * u * u)]); } tube(g, pts, (u) => R * (1.04 - u) * (1 + 0.16 * Math.sin(u * 26 + i)), { seg: 5, cap: false }); }
  });
}
