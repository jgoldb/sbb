// Turns one stage part into a believable thing: laid stone, decked timber, riveted plate, torn ice.
// Every function writes into ctx.geo(material) buffers in the part's own space.
import { Matrix4, Vector3 } from 'three';
import { TAG } from '../../sim/shapes.js';
import { noise, fbm, turned, tube, beam, fracture, writeLump, unit } from './geo.js';
import { chartOf, clipper, lay, plain, bedding, block, lengths, area, Run } from './surface.js';
import { basalt, sandstone } from '../materials/recipes-stone.js';

export const CLASS = {
  limestone: 'stone', slate: 'stone', sandstone: 'stone', terracotta: 'stone', marble: 'stone', basalt: 'column',
  timber: 'wood', rope: 'wood', brass: 'metal', iron: 'metal', copper: 'metal', steel: 'metal', gate: 'metal', glass: 'metal', sand: 'sand', ice: 'ice',
};
const classOf = (mat) => CLASS[mat] ?? 'stone';
const X = [], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Uneven tone from stone to stone, warm and cool. */
const tone = (k = 1, amount = 0.13) => (g, r) => { const v = k * (1 + (r() + r() - 1) * amount * 1.5), w = (r() - 0.5) * 0.07; g.tint(v * (1 + w), v, v * (1 - w)); };

/* ------------------------------------------------------------------ small fittings */

const A = new Vector3(), B = new Vector3(), C = new Vector3(), LM = new Matrix4(), PM = new Matrix4();
/** Straight timber or bar from a to b with a w x h section, in the space given by `matrix`. */
export function strut(g, matrix, a, b, up, w, h, bevel = 0.012, e = 0.7) {
  A.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]); const L = A.length(); if (L < 1e-3) return; A.divideScalar(L);
  C.crossVectors(A, B.set(...up)); if (C.lengthSq() < 1e-5) C.set(1, 0, 0); C.normalize(); B.crossVectors(C, A);
  LM.makeBasis(A, B, C).setPosition(a[0], a[1], a[2]);
  g.use(PM.multiplyMatrices(matrix, LM)); beam(g, 0, -h / 2, -w / 2, L, h / 2, w / 2, bevel, 'x', e); g.use(matrix);
}

/** Where one end of a beam was torn through: long pale splinters. */
export function splinters(g, r, at, dir, w, h, n = 6) {
  const s = unit(cross(dir, [0.1, 1, 0.2])), u = cross(s, dir);
  for (let i = 0; i < n; i++) {
    const a = (r() - 0.5) * w * 0.8, b = (r() - 0.5) * h * 0.8, l = r.range(0.06, 0.38), t = r.range(0.008, 0.022);
    const p = at.map((v, k) => v + s[k] * a + u[k] * b), q = p.map((v, k) => v + dir[k] * l + (s[k] * (r() - 0.5) + u[k] * (r() - 0.5)) * 0.06);
    tube(g, [p.map((v, k) => v - dir[k] * 0.05), p.map((v, k) => v + (q[k] - v) * 0.5), q], (f) => t * (1.05 - f), { seg: 4, cap: false });
  }
}

const RIVET = [[1, 0], [0.86, 0.45], [0.5, 0.78], [0, 0.88]];
/** Rivet or bolt head, axis along n. */
export function rivet(g, p, n, s = 0.02, seg = 6) {
  const a = unit(cross(n, Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])), b = cross(n, a);
  let base = -1;
  for (let j = 0; j < 4; j++) {
    const row = g.n, [R, H] = RIVET[j];
    for (let k = 0; k <= seg; k++) {
      const t = (k / seg) * Math.PI * 2, c = Math.cos(t), q = Math.sin(t), d = [a[0] * c + b[0] * q, a[1] * c + b[1] * q, a[2] * c + b[2] * q];
      g.vert(p[0] + (d[0] * R + n[0] * H) * s, p[1] + (d[1] * R + n[1] * H) * s, p[2] + (d[2] * R + n[2] * H) * s, d[0] * R + n[0] * H, d[1] * R + n[1] * H, d[2] * R + n[2] * H, d[0] * R * s + p[0], d[2] * R * s + p[1], j === 3 ? 1 : 0.5, j ? 1 : 0.6);
      if (j && k) g.quad(base + k - 1, base + k, row + k, row + k - 1);
    }
    base = row;
  }
}

/** Cut sandstone is sawn across its beds. With the bedded texture of the raw rock, laid blocks read as planks and broken ones as carved wood. */
export const cut = (ctx, mat) => (mat === 'sandstone' && ctx.joints('sandstone-top') ? 'sandstone-top' : mat);

/** A broken lump. Each of its faces is a break, so on basalt it wears the texture of broken tops, not of column sides. */
export function lump(g, F, ...rest) {
  const from = g.n; writeLump(g, F, ...rest); if (!g.split) return;
  let i = from; for (const f of F) { let lo = 1e9, hi = -1e9; const n = i + f.length * 2; for (let k = i; k < n; k++) { const u = g.uv[k * 2]; lo = Math.min(lo, u); hi = Math.max(hi, u); } const o = g.split * 1.5 - (lo + hi) / 2; for (; i < n; i++) g.uv[i * 2] += o; }
}

/* ------------------------------------------------------------------ torn undersides */

/** Shortest distance from a chart point to the region's boundary. */
function rimDistance(region) {
  const S = new Float64Array([region.outline, ...region.holes].flatMap((l) => l.flatMap((a, i) => { const b = l[(i + 1) % l.length]; return [a[0], a[1], b[0] - a[0], b[1] - a[1]]; })));
  return (x, y) => { // called some ten thousand times per part: plain numbers only
    let m = 1e9;
    for (let i = 0; i < S.length; i += 4) {
      const ax = S[i], ay = S[i + 1], ex = S[i + 2], ey = S[i + 3]; let t = ((x - ax) * ex + (y - ay) * ey) / (ex * ex + ey * ey || 1); t = t < 0 ? 0 : t > 1 ? 1 : t;
      const dx = ax + ex * t - x, dy = ay + ey * t - y, q = dx * dx + dy * dy; if (q < m) m = q;
    }
    return Math.sqrt(m);
  };
}

/** Broken underside: a rough skin that sags towards the middle, stuck with half-buried blocks. */
function torn(ctx, part, chart, mat, { from, amp, inset = 0.12, lumps = 1, step = 0.55, shade = 0.62, blocky = 0.6 }) {
  const { r } = ctx, g = ctx.geo(cut(ctx, mat), part), region = chart.inner(inset), clip = clipper(region), dist = rimDistance(region), sd = r() * 50;
  const D = (x, y) => { const d = dist(x, y), n = fbm(x * 0.45 + sd, y * 0.45, sd); let k = amp * smooth(0, Math.max(1.1, amp * 0.9), d) * (0.15 + 1.35 * n) + (noise(x * 2.1, y * 2.1, sd) - 0.35) * 0.22 * smooth(0, 0.4, d); const c = 0.3; k += (Math.round(k / c) * c - k) * blocky; return -from - Math.max(0, k); };
  const [x0, y0, x1, y1] = clip.box, nx = Math.max(1, Math.ceil((x1 - x0) / step)), ny = Math.max(1, Math.ceil((y1 - y0) / step)), F = chart.flip;
  const jx = (i, j) => (i === 0 || i === nx ? 0 : (noise(i * 1.7, j * 1.3, sd) - 0.5) * 0.7), jy = (i, j) => (j === 0 || j === ny ? 0 : (noise(i * 1.1, j * 1.9, sd + 9) - 0.5) * 0.7);
  const grid = [], P = (i, j) => (grid[j * (nx + 1) + i] ??= [x0 + ((x1 - x0) * (i + jx(i, j))) / nx, y0 + ((y1 - y0) * (j + jy(i, j))) / ny]); // six triangles share each point
  const seen = new Map(), to3 = (p) => { let q = seen.get(p); if (!q) seen.set(p, (q = [...chart.map(p[0], p[1], D(p[0], p[1]), X)])); return q; };
  g.tint(0.86, 0.82, 0.76);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) for (const c of (i + j) & 1 ? [[P(i, j), P(i + 1, j), P(i + 1, j + 1)], [P(i, j), P(i + 1, j + 1), P(i, j + 1)]] : [[P(i, j), P(i + 1, j), P(i, j + 1)], [P(i + 1, j), P(i + 1, j + 1), P(i, j + 1)]]) {
    if (area(c) <= 1e-6) continue;
    const k = clip.clip(c); if (k === 'out') continue;
    for (const q of k === 'in' ? [c] : k.map((w) => w.map((v) => v.p))) for (let t = 2; t < q.length; t++) { const T = [q[0], q[t - 1], q[t]].map(to3); g.face(F ? T : [T[0], T[2], T[1]], 0.35, shade); }
  }
  // Rubble core and half-torn blocks, thick near the rim where the silhouette shows.
  const S = Math.abs(area(region.outline)), n = Math.min(420, Math.round(S * 0.75 * lumps * ctx.detail) + 3);
  for (let i = 0; i < n; i++) {
    const x = r.range(x0, x1), y = r.range(y0, y1); if (!clip.inside(x, y)) continue;
    const d = dist(x, y); if (d > 1.5 && r() < 0.6) continue;
    const s = r.range(0.2, 0.62) * (d < 0.4 ? 0.75 : 1), p = to3([x, y]), yaw = r() * 6.3, c = Math.cos(yaw), q = Math.sin(yaw), tl = (r() - 0.5) * 0.7;
    tone(r.range(0.72, 1.02))(g, r);
    lump(g, ctx.lump(), [p[0], p[1] + s * 0.22, p[2]], [c, tl * 0.4, q], unit([-tl * c, 1, -tl * q]), [-q, 0, c], s, shade + 0.12);
  }
  return { D, clip, dist };
}

/** Rough exposed core behind missing facing stones, along a run. */
function core(g, run, r, y0, y1, d, rough, shade = 0.5) {
  const f = Math.min(3, Math.max(1, (y1 - y0) / 4)), n = Math.max(1, Math.round(run.len / (0.32 * f))), m = Math.max(1, Math.round((y1 - y0) / (0.24 * f))), sd = r() * 40;
  const P = (i, j) => { const s = (run.len * i) / n, y = y0 + ((y1 - y0) * j) / m, q = d + (noise(s * 2.7 + sd, y * 3.1, sd) - 0.5) * 2 * rough; const es = run.closed ? s : Math.min(run.len - run.k1 * -q, Math.max(run.k0 * -q, s)); run.point(es, q, y + (j && j < m ? (noise(s * 3, y * 4, sd) - 0.5) * 0.12 : 0), X); return [X[0], X[1], X[2]]; };
  g.tint(0.88, 0.83, 0.75);
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const a = P(i, j), b = P(i + 1, j), c = P(i + 1, j + 1), e = P(i, j + 1); if ((i + j) & 1) { g.face([a, c, b], 0.3, shade); g.face([a, e, c], 0.3, shade); } else { g.face([a, e, b], 0.3, shade); g.face([b, e, c], 0.3, shade); } }
}

/* ------------------------------------------------------------------ masonry */

/** Paving pattern for a region, as convex cells in chart space. */
function paving(chart, clip, r, mat, cw) {
  const cells = [], [x0, y0, x1, y1] = clip.box;
  if (chart.kind === 'track') {
    // Courses follow the collision facets, so a stone never bridges a bend in the floor.
    const rows = []; let v = y0;
    const cut = []; let from = y0, was = chart.fr[0];
    for (const f of chart.fr) { if (f.len <= y0 + 0.1 || f.len >= y1 - 0.1) continue; const flat = f.n[0] * was.n[0] + f.n[1] * was.n[1] + f.n[2] * was.n[2] > 0.99995; if (flat && f.len - from < 0.55) continue; cut.push(f.len); from = f.len; was = f; }
    cut.push(y1);
    for (const l of cut) { const n = Math.max(1, Math.round((l - v) / 0.72)); for (let i = 1; i <= n; i++) rows.push([v + ((l - v) * (i - 1)) / n, v + ((l - v) * i) / n]); v = l; }
    let sh = 0;
    for (const [a, b] of rows) {
      const wa = Math.max(0.02, chart.widthAt(a) - cw), wb = Math.max(0.02, chart.widthAt(b) - cw), n = Math.max(1, Math.round((wa + wb) / r.range(0.8, 1.15)));
      sh = sh ? 0 : 0.5; const F = [0]; if (n > 1) for (let i = 0; i < n; i++) { const f = (i + (sh || 1) + (r() - 0.5) * 0.4) / n; if (f > 0.35 / n && f < 1 - 0.35 / n) F.push(f); } F.push(1);
      for (let i = 1; i < F.length; i++) { const f = F[i - 1] * 2 - 1, q = F[i] * 2 - 1; cells.push([[f * wa, a], [q * wa, a], [q * wb, b], [f * wb, b]]); }
    }
    return cells;
  }
  if (chart.kind === 'lathe') {
    const ro = chart.ro - cw, ri = chart.ri > 1e-3 ? chart.ri + cw : 0, R = [ri || Math.min(0.62, ro * 0.4)], marks = chart.flatTop ? [ro] : chart.prof.map((p) => p[0]).filter((q) => q > R[0] + 0.15 && q < ro - 0.15).concat(ro);
    if (!ri) { const n = 12, c = []; for (let i = 0; i < n; i++) c.push([R[0] * Math.cos((i / n) * 6.28319), R[0] * Math.sin((i / n) * 6.28319)]); cells.push(c); }
    let v = R[0];
    for (const m of marks) { const k = Math.max(1, Math.round((m - v) / 0.66)); for (let i = 1; i <= k; i++) R.push(v + ((m - v) * i) / k); v = m; }
    for (let j = 1; j < R.length; j++) {
      const a = R[j - 1], b = R[j]; let n = Math.max(6, Math.round((6.28319 * (a + b)) / 2 / 0.95)); if (!chart.flatTop) n = Math.max(n, 32);
      const o = r() * 6.28; const th = Array.from({ length: n }, (_, i) => o + ((i + (r() - 0.5) * 0.24) / n) * 6.28319); th.push(th[0] + 6.28319);
      for (let i = 1; i <= n; i++) { const c = [], s = 3; for (let q = 0; q <= s; q++) { const t = th[i - 1] + ((th[i] - th[i - 1]) * q) / s; c.push([b * Math.cos(t), b * Math.sin(t)]); } for (let q = s; q >= 0; q--) { const t = th[i - 1] + ((th[i] - th[i - 1]) * q) / s; c.push([a * Math.cos(t), a * Math.sin(t)]); } cells.push(c); }
    }
    return cells;
  }
  const small = chart.kind === 'field' ? 0.56 : 0.72, alongX = x1 - x0 < y1 - y0, L = alongX ? x1 - x0 : y1 - y0, W = alongX ? y1 - y0 : x1 - x0, rows = Math.max(1, Math.round(W / small));
  for (let j = 0; j < rows; j++) {
    const a = (W * j) / rows, b = (W * (j + 1)) / rows, n = Math.max(1, Math.round(L / (small * r.range(1.15, 1.75)))), F = [0];
    for (let i = 0; i < n; i++) { const f = (i + (j & 1 ? 0.5 : 1) + (r() - 0.5) * 0.36) / n; if (f > 0.3 / n && f < 1 - 0.3 / n) F.push(f); } F.push(1);
    for (let i = 1; i < F.length; i++) { const p = F[i - 1] * L, q = F[i] * L; cells.push(alongX ? [[x0 + p, y0 + a], [x0 + q, y0 + a], [x0 + q, y0 + b], [x0 + p, y0 + b]] : [[x0 + a, y0 + p], [x0 + b, y0 + p], [x0 + b, y0 + q], [x0 + a, y0 + q]]); }
  }
  return cells;
}

/** Column size: thicker on very large floors. */
const wide = (clip, R) => { const [a, b, c, d] = clip.box; return R * Math.min(1.45, Math.max(1, Math.pow(((c - a) * (d - b)) / 500, 0.4))); };
/** Tops of basalt columns: a honeycomb whose shared corners wander together. */
function honeycomb(clip, r, R = 0.4) {
  const [x0, y0, x1, y1] = clip.box, cells = [], sd = r() * 99, w = R * Math.sqrt(3), h = R * 1.5;
  const J = (x, y) => [x + (noise(x * 3.1 + sd, y * 3.1, 1) - 0.5) * R * 0.75, y + (noise(x * 3.1, y * 3.1 + sd, 7) - 0.5) * R * 0.75];
  for (let j = 0, y = y0; y < y1 + R; y += h, j++) for (let x = x0 + (j & 1 ? w / 2 : 0); x < x1 + w; x += w) {
    const c = []; for (let k = 0; k < 6; k++) { const a = (k + 0.5) * (Math.PI / 3); c.push(J(Math.round((x + R * Math.cos(a)) * 1e4) / 1e4, Math.round((y + R * Math.sin(a)) * 1e4) / 1e4)); } cells.push(c);
  }
  return cells;
}

/** Facing below the coping: courses that lose more stones the lower they go. */
function facing(ctx, part, chart, run, mat, top, T, base, free) {
  const { r } = ctx, g = ctx.geo(cut(ctx, mat), part), H = T - top; if (H < 0.12) return;
  // Tall faces are built of bigger stones, as real ones are; it also keeps cliffs affordable.
  const big = Math.min(2.4, Math.max(1, H / 4.5)), n = Math.max(1, Math.round(H / (0.34 * big))), h = H / n;
  core(g, run, r, -T - (free ? 0.12 : 0), -top + 0.02, base - 0.2, 0.05);
  for (let j = 0; j < n; j++) {
    const y1 = -top - h * j, L = lengths(run, r, 0.45 * big, big, j & 1), last = j === n - 1, gone = free ? (last ? 0.3 : 0.04 + 0.16 * (j / n)) : 0.02;
    for (let i = 1; i < L.length; i++) {
      if (r() < gone) continue;
      if (ctx.buried(part, run, (L[i - 1] + L[i]) / 2)) continue;
      const drop = last && free ? r.range(-0.12, 0.26) : 0;
      tone(0.9 - 0.12 * (j / n))(g, r);
      block(g, run, r, L[i - 1], L[i], base - 0.26, base - r.range(0.0, 0.035), y1 - h - drop, y1, { faces: free && last ? 'ob' : 'o', bevel: 0.018, rough: 0.03, chip: 0.25, detail: ctx.detail, worn: 0.6 });
    }
  }
}

function masonry(ctx, part, chart, mat, topMat = mat, stands = false) { // stands: columns go on down from it, so it has no underside
  const { r } = ctx, g = ctx.geo(cut(ctx, mat), part), T = chart.thick, col = classOf(mat) === 'column', W = minWidth(chart);
  const cw = W < 0.9 ? 0 : Math.min(0.46, Math.max(0.17, W * 0.13)), ch = Math.min(T * 0.7, col ? T : 0.24);
  if (W < 0.9) return kerb(ctx, part, chart, mat, W);
  const clip = clipper(chart.inner(cw)), light = col ? 1.5 : 1.16;
  if (topMat !== mat) plain(ctx.geo(topMat, part), chart, clip, { step: 0.7 });
  else {
    if (ctx.joints(mat)) lay(g, chart, clip, col ? honeycomb(clip, r, wide(clip, 0.4)) : paving(chart, clip, r, mat, cw), r, { bevel: col ? 0.02 : 0.014, depth: 0.02, detail: ctx.detail, chip: col ? 0.05 : 0.14 }, tone(col ? 1.05 : 0.97, col ? 0.2 : 0.15))
    else { g.tint(1); plain(g, chart, clip, { step: 0.8 }); }
  }
  g.tint(0.8); bedding(g, chart, clipper(chart.inner(cw * 0.6)), -0.036);
  const roomy = ctx.room(part, chart);
  for (const run of chart.runs) {
    const wall = run.wall ?? 0, base = wall ? 0.25 : 0;
    // The course of lighter coping is what tells the eye, from far off, where the floor stops.
    const L = lengths(run, r, col ? 0.36 : 0.62, col ? 0.6 : 1.15);
    for (let i = 1; i < L.length; i++) {
      const m = (L[i - 1] + L[i]) / 2, joined = !wall && ctx.abuts(part, run, m);
      tone(light * (wall ? 0.96 : 1), 0.12)(g, r);
      const y0 = col && !joined && roomy > 1 ? -Math.max(0.3, T * r.range(0.5, 1.5)) : -ch;
      block(g, run, r, L[i - 1], L[i], -cw, joined ? 0 : wall ? 0.02 : r.range(0.006, 0.026), y0, 0, { faces: joined ? 't' : 'tob', bevel: joined ? 0.012 : 0.022, facet: col && !joined ? r.range(0.045, 0.075) : 0, flat: chart.flat, chip: joined ? 0 : 0.3, detail: ctx.detail, worn: 1, foot: 0.72, ends: (ctx.detail > 0.75 && !col) || i === 1 || i === L.length - 1 }); // ends press on the neighbours'
    }
    if (wall) walling(ctx, part, run, mat, wall, T);
    if (!col) facing(ctx, part, chart, run, mat, ch, T, base ? 0.24 : 0, roomy > 0.6);
    else core(g, run, r, -T, -0.2, -0.24, 0.05, 0.4);
  }
  if (col && stands) return;
  torn(ctx, part, chart, mat, { from: T, amp: Math.min(roomy, Math.min(2.4, W * 0.32)), lumps: col ? 0.5 : 1 });
  if (col) organ(ctx, part, chart, mat, T, Math.min(roomy, W * 0.5));
}

/** Parapet beside a floor: courses if it is tall, always a lighter capping. The inner face stands on the collision wall. */
function walling(ctx, part, run, mat, H, T) {
  const { r } = ctx, g = ctx.geo(cut(ctx, mat), part), cap = Math.min(H, 0.2), n = H > 0.45 ? Math.max(1, Math.round((H - cap) / 0.32)) : 0, h = n ? (H - cap) / n : 0;
  if (!n) { const L = lengths(run, r, 0.6, 1.2, 0.5); for (let i = 1; i < L.length; i++) { tone(1.12)(g, r); block(g, run, r, L[i - 1], L[i], 0, 0.25 + r.range(-0.01, 0.02), -Math.min(T, 0.25), H, { faces: 'toi', bevel: 0.026, chip: 0.35, detail: ctx.detail, worn: 1 }); } return; }
  for (let j = 0; j < n; j++) { const L = lengths(run, r, 0.5, 1.0, j & 1); for (let i = 1; i < L.length; i++) { tone(0.98)(g, r); block(g, run, r, L[i - 1], L[i], 0, 0.25 - r() * 0.02, j ? h * j : -0.2, h * (j + 1), { faces: 'oi', detail: ctx.detail }); } }
  const L = lengths(run, r, 0.7, 1.3, 0.5); for (let i = 1; i < L.length; i++) { tone(1.16)(g, r); block(g, run, r, L[i - 1], L[i], 0, 0.28, H - cap, H, { faces: 'toib', bevel: 0.026, chip: 0.35, detail: ctx.detail, worn: 1 }); }
}

/** Narrow strips (kerbs, walls, beams of stone): single blocks through the full width. */
function kerb(ctx, part, chart, mat, W) {
  const { r } = ctx, g = ctx.geo(cut(ctx, mat), part), T = chart.thick, long = chart.runs.reduce((a, b) => (b.len > a.len ? b : a)), P = strip(chart, long, W);
  const big = Math.min(2.4, Math.max(1, T / 4)), n = T > 0.75 ? Math.round(T / (0.36 * big)) : 1, h = T / n, col = classOf(mat) === 'column';
  for (let j = 0; j < n; j++) {
    const L = lengths(P.run, r, 0.55 * big, 1.15 * big, j & 1);
    for (let i = 1; i < L.length; i++) { tone(j ? 0.94 : col ? 1.4 : 1.13)(g, r); block(g, P.run, r, L[i - 1], L[i], -P.w / 2, P.w / 2, -h * (j + 1), -h * j, { faces: 'tobi', bevel: Math.min(0.026, W * 0.12), chip: 0.34, detail: ctx.detail, worn: 1, foot: 0.7 }); }
  }
}
/** Centre-line run of a strip, with the width between its long sides. */
function strip(chart, long, W) {
  if (chart.kind === 'track') { const f = chart.fr, w = chart.half[0] * 2; return { w, run: new Run(f.map((q) => q.o), f.map((q) => q.n), f.map((q) => q.s.map((c) => -c * q.miter)), { closed: chart.closed }) }; }
  const P = long.P.map((p, i) => p.map((v, k) => v - long.O[i][k] * W * 0.5));
  return { w: W, run: new Run(P, long.N, long.O, { closed: long.closed }) };
}
export function minWidth(chart) {
  if (chart.kind === 'track') return (2 * chart.half.reduce((s, h) => s + h, 0)) / chart.half.length; // some end in a point
  if (chart.kind === 'box' || chart.kind === 'field') return Math.min(chart.size[0], chart.size.at(-1));
  if (chart.kind === 'lathe') return chart.ri > 1e-3 ? chart.ro - chart.ri : 2 * chart.ro;
  if (chart.kind === 'pipe') return chart.W;
  const { outline, holes } = chart.region, S = Math.abs(area(outline)) - holes.reduce((s, h) => s + Math.abs(area(h)), 0), p = [outline, ...holes].reduce((s, l) => s + l.reduce((q, a, i) => { const b = l[(i + 1) % l.length]; return q + Math.hypot(b[0] - a[0], b[1] - a[1]); }, 0), 0);
  return (2 * S) / p; // exact for a strip, an estimate for the rest
}

/** Basalt breaks into columns: clusters of them hang at uneven lengths like organ pipes. */
function organ(ctx, part, chart, mat, T, amp) {
  const { r } = ctx, g = ctx.geo(mat, part), region = chart.inner(0.2), clip = clipper(region), dist = rimDistance(region), sd = r() * 30, R = wide(clip, 0.3) * (1 + 0.35 * smooth(0.5, 0.2, ctx.detail));
  columns(g, r, ctx.detail, R, clip.box, (x, y) => clip.inside(x, y), (x, y) => chart.map(x, y, 0.1 - T, []), (x, y, top) => top - 0.25 - amp * (0.25 + 0.9 * smooth(0, 2.5, dist(x, y))) * (0.35 + fbm(x * 0.5 + sd, y * 0.5, 3)) - r() * 0.5);
}

const SPLIT = basalt.split, TILE = basalt.tile, CROSS = basalt.cross, AROUND = [[[0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, 0]], [[1, 1], [0, 1], [-1, 0], [0, -1], [1, -1], [1, 0]]];
/**
 * A stand of upright columns, five and six sided, that share their corners so that only narrow joints part them. The lattice lies in the plane
 * of `box`; keep(x, y) says which columns exist, at(x, y) gives the 3D point of their tops, foot(x, y, top) the height where one is broken off.
 * close: how far up the joints are closed inside the stand, for stands that are longest in the middle.
 * Only what shows is drawn in detail: a side in front of a neighbour is one dark quad, and in the middle of the stand nothing at all.
 * Columns are broken across at the heights where the texture has its cross fractures, and the drums have shifted a little against each other.
 */
function columns(g, r, detail, R, [x0, y0, x1, y1], keep, at, foot, close = 1) {
  const w = R * Math.sqrt(3), sd = r() * 99, f = 1.24 / R, C = new Map(), key = (i, j) => j * 4096 + i, near = Math.cos(Math.PI / 6) * R, fine = detail > 0.45, arr = fine ? Math.min(0.016, R * 0.045) : 0;
  const J = (x, y) => { x = Math.round(x * 1e3) / 1e3; y = Math.round(y * 1e3) / 1e3; return [x + (noise(x * f + sd, y * f, 1) - 0.5) * R * 0.95, y + (noise(x * f, y * f + sd, 7) - 0.5) * R * 0.95]; };
  for (let j = 0, y = y0; y <= y1 + 1e-6; y = y0 + ++j * R * 1.5) for (let i = 0, x = x0 + (j & 1) * w * 0.5; x <= x1 + 1e-6; x = x0 + (++i + (j & 1) * 0.5) * w) if (keep(x, y)) { const p = at(x, y); C.set(key(i, j), { i, j, x, y, p, low: foot(x, y, p[1]) }); }
  const put = (p, y, n, u, v, e, sh) => g.vert(p[0], y, p[2], n[0], n[1], n[2], u, v, e, sh);
  for (const c of C.values()) {
    // Corners, shared with the neighbours; where two lie close together the column has one side less.
    let P = []; for (let k = 0; k < 6; k++) { const a = (k + 0.5) * (Math.PI / 3); P.push(J(c.x + R * Math.cos(a), c.y + R * Math.sin(a))); }
    const side = P.map((p, k) => { const q = P[(k + 1) % 6], n = C.get(key(c.i + AROUND[c.j & 1][k][0], c.j + AROUND[c.j & 1][k][1])); return { a: p, b: q, low: n ? Math.max(c.low, n.low) : Infinity, n: !!n }; });
    const S = []; for (const q of side) { const l = Math.hypot(q.b[0] - q.a[0], q.b[1] - q.a[1]); if (l < R * 0.3 && side.length - S.length > 1 && S.length) { S[S.length - 1].b = q.b; S[S.length - 1].low = Math.max(S[S.length - 1].low, q.low); } else S.push(q); }
    const m = S.length, gap = 1 - 0.011 / near, W = S.map((q) => at(c.x + (q.a[0] - c.x) * gap, c.y + (q.a[1] - c.y) * gap)), rim = S.some((q) => !q.n);
    const top = Math.min(...W.map((p) => p[1])); if (c.low > top - 0.1) continue;
    const cx = W.reduce((t, p) => t + p[0] / m, 0), cz = W.reduce((t, p) => t + p[2] / m, 0), turn = (W[1][0] - W[0][0]) * (cz - W[0][2]) - (W[1][2] - W[0][2]) * (cx - W[0][0]) < 0; // which way round do the corners go, seen from below?
    const t = 0.94 * (1 + (r() + r() - 1) * 0.3), warm = (r() - 0.5) * 0.06, tint = (k) => g.tint(t * k * (1 + warm), t * k, t * k * (1 - warm)); tint(1);
    // The broken end is a cross fracture too: v is laid so that one of the painted ones falls there.
    const vo = CROSS[Math.floor(r() * CROSS.length)] + 0.02 - c.low, breaks = [];
    if (rim || c.low + 1 < top) for (let n = Math.floor((c.low + vo) / TILE); n * TILE < top + vo; n++) for (const q of CROSS) { const y = n * TILE + q - vo; if (y > c.low + 0.25 && y < top - 0.15 && r() < detail * 0.5) breaks.push(y); }
    const cutAt = [c.low, ...breaks.sort((p, q) => p - q), Infinity], N = [], U = [], L = [];
    for (let k = 0; k < m; k++) { const p = W[k], q = W[(k + 1) % m], dx = q[0] - p[0], dz = q[2] - p[2], l = Math.hypot(dx, dz) || 1, s = turn ? -1 : 1; L.push(l); N.push([(s * dz) / l, 0, (-s * dx) / l]); U.push(0.04 + r() * Math.max(0, SPLIT - 0.08 - l)); if (N[k][0] * (cx - p[0]) + N[k][2] * (cz - p[2]) > 0) N[k] = N[k].map((v) => -v); }
    const quad = (a, b, d, e) => { if (turn) g.quad(a, b, d, e); else g.quad(a, e, d, b); };
    let below = null;
    for (let n = 0; n + 1 < cutAt.length; n++) {
      const lo = cutAt[n], hi = cutAt[n + 1], last = hi === Infinity, off = last ? [0, 0, 1] : [(r() - 0.5) * 0.024, (r() - 0.5) * 0.024, 1 - r() * 0.03]; if (breaks.length) tint(1 + (r() - 0.5) * 0.12);
      const Z = W.map((p) => [cx + (p[0] - cx) * off[2] + off[0], p[1], cz + (p[2] - cz) * off[2] + off[1]]);
      for (let k = 0; k < m; k++) {
        const q = (k + 1) % m, A = Z[k], B = Z[q], l = L[k], bare = S[k].low, i = arr / l, a = [A[0] + (B[0] - A[0]) * i, 0, A[2] + (B[2] - A[2]) * i], b = [B[0] - (B[0] - A[0]) * i, 0, B[2] - (B[2] - A[2]) * i], u0 = U[k] + arr, u1 = U[k] + l - arr;
        const ya = last ? A[1] : hi, yb = last ? B[1] : hi, ea = Math.min(ya, bare), eb = Math.min(yb, bare);
        if (ea > lo + 1e-3) {
          const sh = n ? 1 : 0.96; quad(put(a, lo, N[k], u0, lo + vo, 0, sh), put(b, lo, N[k], u1, lo + vo, 0, sh), put(b, eb, N[k], u1, eb + vo, 0, S[k].n ? 0.6 : 1), put(a, ea, N[k], u0, ea + vo, 0, S[k].n ? 0.6 : 1));
          if (below && lo < bare) { const p0 = below[k], p1 = below[q]; quad(put(p0, lo - 0.008, N[k], u0, lo + vo, 0, 0.3), put(p1, lo - 0.008, N[k], u1, lo + vo, 0, 0.3), put(B, lo + 0.004, N[k], u1, lo + vo, 0, 0.3), put(A, lo + 0.004, N[k], u0, lo + vo, 0, 0.3)); }
        }
        if (arr) { // the arris at corner k, struck off by a finger's breadth
          const j = (k + m - 1) % m, h2 = Math.min(ya, Math.max(bare, S[j].low)); if (h2 > lo + 1e-3) {
            const D = Z[j], i2 = arr / L[j], d = [A[0] + (D[0] - A[0]) * i2, 0, A[2] + (D[2] - A[2]) * i2], M = [N[k][0] + N[j][0], 0, N[k][2] + N[j][2]], u = U[k];
            quad(put(d, lo, M, u, lo + vo, 0.94, 1), put(a, lo, M, u + arr * 1.4, lo + vo, 0.94, 1), put(a, h2, M, u + arr * 1.4, h2 + vo, 0.94, 1), put(d, h2, M, u, h2 + vo, 0.94, 1));
          }
        }
      }
      below = Z;
      if (!n) { // ball or socket
        const e = (r() - 0.45) * R * 0.34, dish = (-1.8 * e) / (R * R), uo = SPLIT * 1.5 - cx, v0 = r() * TILE, o = g.n; tint(1);
        put([cx, 0, cz], lo + e, [0, -1, 0], cx + uo, cz + v0, 0, 0.8); for (const p of Z) put(p, lo, [(p[0] - cx) * dish, -1, (p[2] - cz) * dish], p[0] + uo, p[2] + v0, 0.8, 0.8);
        for (let k = 0; k < m; k++) if (turn) g.tri(o, o + 1 + ((k + 1) % m), o + 1 + k); else g.tri(o, o + 1 + k, o + 1 + ((k + 1) % m));
      }
    }
    // Sides that face a neighbour close the joints, so that no light comes through the stand: all the way up in the outer row, a little way in the others.
    if (rim || close) tint(1); if (rim || close) for (let k = 0; k < m; k++) if (S[k].low < top - 0.01) { const q = (k + 1) % m, y = S[k].low, h = rim ? Infinity : y + close, ya = Math.min(W[k][1], h), yb = Math.min(W[q][1], h); quad(put(W[k], y, N[k], U[k], y, 0, 0.4), put(W[q], y, N[k], U[k] + L[k], y, 0, 0.4), put(W[q], yb, N[k], U[k] + L[k], yb, 0, 0.14), put(W[k], ya, N[k], U[k], ya, 0, 0.14)); }
  }
}

/* ------------------------------------------------------------------ rock: roots, stacks, buried keels */

/** A torn lump of ground from a tapering post: ledges, cracks and broken blocks, or basalt columns. */
function rock(ctx, part, { r: rb, r2: rt, h, top = 0 }, mat) {
  const { r } = ctx, g = ctx.geo(cut(ctx, mat), part), at = (y) => rb + ((rt - rb) * y) / h;
  if (!top) { g.tint(0.95); turned(g, [[rt, h - 0.003], [0, h - 0.003]], { seg: 20, edge: 0.3 }); }
  if (classOf(mat) === 'column') {
    // The outermost columns stand inside the radius the ball meets, and their corners reach a little past it.
    const R = Math.min(rt * 0.36, Math.max(0.24, Math.min(0.42, rt * 0.16))) * (1 + 0.15 * smooth(0.5, 0.2, ctx.detail)), reach = Math.max(0.01, rt - R * 0.6), n = Math.ceil(reach / (R * 3)) * 2, x0 = -n * R * Math.sqrt(3), z0 = -n * R * 1.5, first = h - top, deep = first - 0.2;
    columns(g, r, ctx.detail, R, [x0, z0, -x0, -z0], (x, z) => x * x + z * z <= reach * reach, (x, z) => [x, first, z], (x, z) => { const d = Math.hypot(x, z), k = rt > rb ? Math.max(0, (d - rb) / (rt - rb)) : 0; return Math.min(deep, h * (d < R && rt > rb * 1.3 ? 0.13 : k) + r.range(-0.3, 0.5) * Math.min(1.5, h * 0.25)); }, rt > rb * 1.05 ? 1.7 : 1.2);
    return;
  }
  if (mat === 'sandstone') return crag(ctx, g, at, h, top);
  const seg = Math.max(10, Math.min(48, Math.round(rt * 6.3 / 0.5))), rows = Math.max(3, Math.round(h / 0.42)), sd = r() * 60;
  const P = (i, j) => {
    const f = j / rows, y = h * f - (j === rows ? top : 0), a = ((i % seg) / seg) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), R = at(h * f), rim = j === rows ? 0 : 1;
    // Bedding makes ledges; two scales of fracture break the round outline.
    const ledge = (noise(3, y * 2.4 + sd, 5) - 0.5) * 0.34, big = (fbm(c * R * 0.55 + sd, y * 0.4, s * R * 0.55) - 0.5) * 1.1, fine = (noise(c * R * 2.2 + sd, y * 2.6, s * R * 2.2) - 0.5) * 0.24;
    const q = Math.max(0.05, R - 0.06 + Math.min(0.14, (ledge + big * Math.min(1, R * 0.4) + fine) * rim)); return [q * c, y + (rim && j ? (noise(a * 3, j, sd) - 0.5) * 0.25 : 0), q * s];
  };
  g.tint(0.92, 0.88, 0.82);
  for (let j = 0; j < rows; j++) for (let i = 0; i < seg; i++) {
    const a = P(i, j), b = P(i + 1, j), c = P(i + 1, j + 1), d = P(i, j + 1), sh = 0.6 + 0.3 * (j / rows);
    if ((i + j) & 1) { g.face([a, c, b], 0.35, sh); g.face([a, d, c], 0.35, sh); } else { g.face([a, d, b], 0.35, sh); g.face([b, d, c], 0.35, sh); }
  }
  const n = Math.round(rt * h * 0.9 * ctx.detail) + 4;
  for (let i = 0; i < n; i++) {
    const y = h * Math.pow(r(), 1.5) * 0.92, a = r() * 6.283, R = at(y) * 0.93, s = r.range(0.22, 0.7), c = Math.cos(a), q = Math.sin(a);
    tone(r.range(0.75, 1.0))(g, r); lump(g, ctx.lump(), [R * c, y, R * q], [c, 0, q], unit([(r() - 0.5) * 0.5, 1, (r() - 0.5) * 0.5]), [-q, 0, c], s, 0.8);
  }
}

/**
 * Sandstone breaks along its beds and along upright joints, so a torn root of it is a stack of ledges, each parted into blocks that have
 * slipped, weathered back or fallen out. Every block has flat faces, a chipped arris and its own piece of the texture.
 */
function crag(ctx, g, at, h, top) {
  const { r } = ctx, end = h - top, size = Math.min(1.1, Math.max(0.65, h / 3.6)) * (1 + 0.6 * smooth(0.7, 0.25, ctx.detail)), calm = at(h) < at(0) ? 0.45 : 1, sd = r() * 50, beds = [0]; // rock that stands is worn into one mass; rock torn from the ground is all steps
  while (beds.at(-1) < end - 0.3 * size) beds.push(beds.at(-1) + (r() < 0.3 ? r.range(0.14, 0.26) : r.range(0.4, 1.15)) * size); beds[beds.length - 1] = end;
  g.tint(0.5, 0.46, 0.44); turned(g, [[0, 0.06], [Math.max(0.04, at(0) - 0.55), 0.06], [Math.max(0.04, at(end) - 0.55), end]], { seg: 9, edge: 0, shade: () => 0.45 }); // what shows in the joints
  let was = 0;
  for (let b = 1; b < beds.length; b++) {
    const ya = beds[b - 1], yb = beds[b], R0 = at((ya + yb) / 2), hard = r(), back = (hard - 0.55) * 0.3 * calm * Math.min(1, R0 * 0.8), R = Math.max(0.12, R0 + back - 0.02), n = Math.max(3, Math.round((6.283 * R) / (r.range(0.75, 1.6) * size * (0.75 + 0.5 * Math.min(1, yb - ya))))), a0 = was += 0.6 + r(), A = [], tone1 = r.range(0.98, 1.22), w1 = (r() - 0.5) * 0.08;
    for (let i = 0; i < n; i++) A.push(a0 + ((i + (r() - 0.5) * 0.75) / n) * 6.28319); A.push(A[0] + 6.28319);
    for (let i = 0; i < n; i++) {
      const mid = (A[i] + A[i + 1]) / 2, big = fbm(Math.cos(mid) * R0 * 0.4 + sd, (ya + yb) * 0.22, Math.sin(mid) * R0 * 0.4) - 0.5; const fell = r() < 0.05 ? r.range(0.1, 0.2) * Math.min(1, R0) : 0; // its front has fallen out
      const v = tone1 * (1 + (r() + r() - 1) * 0.13); g.tint(v * (1 + w1), v, v * (1 - w1)); chunk(g, r, A[i], A[i + 1], Math.max(0.1, R - fell + (big * 0.8 + (r() - 0.5) * 0.1) * calm * Math.min(1, R0 * 0.55)), Math.max(0.02, R - 0.62), ya, yb, ctx.detail);
    }
  }
}
/** One block of a bed, between two angles, two heights and two radii. */
const SPLIT_SAND = sandstone.split;
function chunk(g, r, a0, a1, R, ri, ya, yb, detail) {
  const n = (a1 - a0) * R > 0.75 && detail > 0.5 ? 3 : 2, half = (a1 - a0) / 2, mid = (a0 + a1) / 2, gap = Math.min(0.012 / R, half * 0.2), skew = (r() - 0.5) * 0.12, lean = (r() - 0.5) * 0.08, sag = r() * 0.03, H = yb - ya, uo = 0.05 + r() * Math.max(0, SPLIT_SAND - 0.1 - (a1 - a0) * R), vo = r() * 6, rows = [];
  const c1 = Math.max(0.55, Math.cos(half)), step = H > 0.34 ? r.range(-0.075, 0.075) * Math.min(1, R) : 0, ledge = r.range(0.3, 0.68), dipping = (r() - 0.5) * 0.3; // tall blocks have parted along a bed: one half stands a little proud of the other
  for (let i = 0; i <= n; i++) {
    const a = a0 + gap + (a1 - a0 - 2 * gap) * (i / n + (i && i < n ? (r() - 0.5) * 0.2 : 0)), c = Math.cos(a), s = Math.sin(a), face = (R * (1 + c1)) / 2 / Math.max(0.5, Math.cos((a - mid) * 0.9)) + skew * (a - mid) * R + (r() - 0.5) * 0.05, row = g.n, u = (a - a0) * R + uo;
    const corner = i === 0 || i === n, chip = () => Math.min(H * (step ? 0.17 : 0.3), r() < (corner ? 0.4 : 0.2) ? r.range(0.06, 0.18) : r.range(0.016, 0.055)), lo = chip(), hi = chip(), f0 = Math.max(ri + 0.05, face - lean), f1 = Math.max(ri + 0.05, face + lean + step), ym = ya + H * Math.min(0.74, Math.max(0.26, ledge + dipping * (i / n - 0.5) + (r() - 0.5) * 0.05)), dm = Math.abs(step) * 0.8 + 0.012, nx = Math.cos(mid + (a - mid) * 0.25), nz = Math.sin(mid + (a - mid) * 0.25);
    const put = (d, y, up, v, e, sh) => g.vert(d * c, y, d * s, up ? 0 : nx, up, up ? 0 : nz, u, v + vo, e, sh);
    put(ri, ya + sag, -1, ya - f0 + ri, 0, 0.4); put(f0 - lo, ya + 0.004, -1, ya - lo, 0.95, 0.72); put(f0, ya + lo, 0, ya + lo, 0.3, 0.84); if (step) { const s = Math.sign(step); put(f0, ym - dm / 2, 0, ym - dm / 2, s > 0 ? 0 : 0.8, s > 0 ? 0.75 : 1); put(f1, ym + dm / 2, 0, ym + dm / 2, s > 0 ? 0.8 : 0, s > 0 ? 1 : 0.85); } put(f1, yb - hi, 0, yb - hi, 0.3, 1); put(f1 - hi, yb - 0.004, 1, yb, 1, 1); put(ri, yb - 0.004, 1, yb + f1 - ri, 0, 0.8);
    rows.push(row); if (i) for (let k = 0; k < (step ? 7 : 5); k++) g.quad(rows[i - 1] + k, rows[i - 1] + k + 1, row + k + 1, row + k);
    if (corner) { const t = i ? 1 : -1, N = [-s * t, 0, c * t], q = [[ri, (ya + yb) / 2], [ri, ya + sag], [f0 - lo, ya + 0.004], [f0, ya + lo], ...(step ? [[f0, ym - dm / 2], [f1, ym + dm / 2]] : []), [f1, yb - hi], [f1 - hi, yb - 0.004], [ri, yb - 0.004]].map(([d, y]) => g.vert(d * c, y, d * s, N[0], 0, N[2], d - ri + 0.4, y + vo, 0.2, d === ri ? 0.25 : 0.6)); for (let k = 2; k < q.length; k++) if (i) g.tri(q[0], q[k - 1], q[k]); else g.tri(q[0], q[k], q[k - 1]); }
  }
}

/** A floor nobody walks on because another lies over it: rough mass only. */
function mass(ctx, part, chart, mat) {
  const { r } = ctx, g = ctx.geo(cut(ctx, mat), part), T = chart.thick, W = minWidth(chart);
  g.tint(0.8); plain(g, chart, clipper(chart.region), { step: 0.8, shade: 0.8 });
  const laid = classOf(mat) === 'stone' && T > 1.2 && ctx.joints(mat);
  for (const run of chart.runs) { if (laid) facing(ctx, part, chart, run, mat, 0, T, 0, true);
    else if (classOf(mat) === 'column') {
      // A cliff of upright columns, each broken off at its own height.
      const L = lengths(run, r, 0.4, 0.72);
      for (let i = 1; i < L.length; i++) { tone(1, 0.24)(g, r); const d = r.range(-0.1, 0.03); block(g, run, r, L[i - 1], L[i], -0.45, d, -T - r.range(-0.2, 0.7) * Math.min(1, T * 0.3), -Math.max(0, r.range(-0.3, 0.12)), { faces: 'tob', bevel: 0.02, facet: r.range(0.05, 0.09), flat: true, step: 1.2, detail: ctx.detail, chip: 0.2, ends: i === 1 || i === L.length - 1 }); }
    } else core(g, run, r, -T, 0, -0.02, 0.1, 0.72); }
  torn(ctx, part, chart, mat, { from: T - 0.02, amp: Math.min(ctx.room(part, chart), W * 0.35), inset: 0.05, lumps: 1.1 });
  if (classOf(mat) === 'column') organ(ctx, part, chart, mat, T * 0.4, Math.min(2.2, W * 0.4) + T * 0.4);
}

/* ------------------------------------------------------------------ timber */

function planks(chart, clip, r) {
  const cells = [], [x0, y0, x1, y1] = clip.box;
  if (chart.kind === 'track') {
    const [a, b] = [y0, y1]; let v = a;
    while (v < b - 0.02) { let n = Math.min(b, v + r.range(0.19, 0.27)); if (b - n < 0.1) n = b; const wa = Math.max(clip.m + 0.02, chart.widthAt(v)), wb = Math.max(clip.m + 0.02, chart.widthAt(n)); cells.push([[-wa + clip.m, v], [wa - clip.m, v], [wb - clip.m, n], [-wb + clip.m, n]]); v = n; }
    return { cells, grain: 1 };
  }
  const across = x1 - x0 <= y1 - y0 || chart.kind === 'lathe', L = across ? x1 - x0 : y1 - y0, W = across ? y1 - y0 : x1 - x0;
  let v = 0, j = 0;
  while (v < W - 0.02) {
    let n = Math.min(W, v + r.range(0.19, 0.27)); if (W - n < 0.1) n = W;
    const cuts = [0]; const long = chart.flat ? 4.2 : 0.75; if (L > (chart.flat ? 5 : 1)) { const k = Math.ceil(L / long); // short boards on curved ground, or they would bridge the hollows
      for (let i = 0; i < k; i++) { const c = (L * (i + (j % 3) / 3 + 0.17)) / k; if (c > Math.min(0.7, long * 0.4) && c < L - Math.min(0.7, long * 0.4)) cuts.push(c); } } cuts.push(L);
    for (let i = 1; i < cuts.length; i++) { const p = cuts[i - 1], q = cuts[i]; cells.push(across ? [[x0 + p, y0 + v], [x0 + q, y0 + v], [x0 + q, y0 + n], [x0 + p, y0 + n]] : [[x0 + v, y0 + p], [x0 + n, y0 + p], [x0 + n, y0 + q], [x0 + v, y0 + q]]); }
    v = n; j++;
  }
  return { cells, grain: across ? 1 : 0 };
}

function timber(ctx, part, chart, mat) {
  const { r } = ctx, g = ctx.geo(mat, part), T = chart.thick, W = minWidth(chart), M = part.matrix;
  if (W < 0.75) return baulk(ctx, part, chart, mat, W);
  const cw = Math.min(0.17, W * 0.1), clip = clipper(chart.inner(cw)); clip.m = cw;
  const { cells, grain } = planks(chart, clip, r), pt = Math.min(0.075, T * 0.4);
  if (ctx.joints(mat)) lay(g, chart, clip, cells, r, { bevel: 0.007, depth: 0.012, thick: pt, grain, chip: 0.05, tilt: 0.02, worn: 0.55, inner: 0.03, step: 0.9, detail: ctx.detail, groove: 0.35, endShade: 0.7 }, tone(1, 0.24));
  else { g.tint(1); plain(g, chart, clip, { grain }); }
  // Pale nosing boards frame the deck; iron cramps hold their joints.
  const iron = ctx.geo('iron', part);
  for (const run of chart.runs) {
    const L = lengths(run, r, 1.7, 2.9);
    for (let i = 1; i < L.length; i++) {
      const joined = ctx.abuts(part, run, (L[i - 1] + L[i]) / 2);
      tone(1.3, 0.12)(g, r); block(g, run, r, L[i - 1], L[i], -cw, joined ? 0 : 0.02, -Math.min(0.13, T * 0.8), 0, { faces: 'tobi', bevel: 0.013, chip: 0.4, detail: ctx.detail, worn: 1, groove: 0.3, foot: 0.7 });
      if (run.wall) { tone(1.12)(g, r); block(g, run, r, L[i - 1], L[i], 0.001, 0.25, -0.12, run.wall, { faces: 'tobi', bevel: 0.022, chip: 0.4, detail: ctx.detail, worn: 1 }); }
      if (!joined && i < L.length - 1 && !run.wall) { iron.tint(0.9); block(iron, run, r, L[i] - 0.11, L[i] + 0.11, 0.012, 0.03, -0.085, -0.03, { faces: 'tobi', bevel: 0.004, chip: 0, detail: 0.5 }); for (const s of [-0.08, 0.08]) { run.point(L[i] + s, 0.03, -0.057, X); const d = run.dirs(L[i] + s); rivet(iron, [X[0], X[1], X[2]], d.o, 0.013); } }
    }
  }
  frame(ctx, part, chart, mat, M, pt, T, cw);
}

/** Bearers and joists under a deck, some snapped, on the lines a carpenter would use. */
function frame(ctx, part, chart, mat, M, pt, T, cw) {
  const { r } = ctx, g = ctx.geo(mat, part), top = Math.min(0.13, T * 0.8);
  for (const run of chart.runs) {
    if (run.kind === 'end' || run.len < 0.8) continue;
    const L = lengths(run, r, 2.6, 4.2, 0.5), h = Math.max(0.1, Math.min(0.26, T - top));
    for (let i = 1; i < L.length; i++) { tone(0.78)(g, r); block(g, run, r, L[i - 1], L[i], -cw - 0.16, -0.05, -top - h, -top + 0.01, { faces: 'obi', bevel: 0.014, chip: 0.3, detail: ctx.detail, worn: 0.7 }); }
  }
  const [x0, y0, x1, y1] = clipper(chart.region).box, track = chart.kind === 'track', along = track || y1 - y0 >= x1 - x0, len = along ? y1 - y0 : x1 - x0, n = Math.max(1, Math.round(len / 1.25)), clip = clipper(chart.inner(0.05)), y = -top - 0.08, a = [], b = [];
  for (let i = 0; i <= n; i++) {
    const v = (along ? y0 : x0) + Math.min(len - 0.16, Math.max(0.16, (len * i) / n + (r() - 0.5) * 0.12));
    // Clip the joist line to the deck, then let the ends run past by different amounts.
    let lo = 1e9, hi = -1e9;
    if (track) { hi = chart.widthAt(v); lo = -hi; } else for (let k = 0; k <= 60; k++) { const u = (along ? x0 : y0) + ((along ? x1 - x0 : y1 - y0) * k) / 60; if (clip.inside(along ? u : v, along ? v : u)) { lo = Math.min(lo, u); hi = Math.max(hi, u); } }
    if (hi - lo < 0.5) continue;
    const snap = ctx.moving ? 0 : r(), e0 = r.range(-0.02, 0.1), e1 = snap < 0.2 ? -r.range(0.2, 0.7) : r.range(-0.02, 0.1);
    const P = (u, o) => { if (along) chart.map(u, v, y, o); else chart.map(v, u, y, o); return [o[0], o[1], o[2]]; };
    const p = P(lo - e0, a), q = P(hi + e1, b), mid = P((lo + hi) / 2, []);
    tone(0.72)(g, r);
    const bent = track ? 0 : Math.abs((p[1] + q[1]) / 2 - mid[1]);
    if (bent < 0.05) strut(g, M, p, q, chart.normal(along ? (lo + hi) / 2 : v, along ? v : (lo + hi) / 2), 0.13, 0.17);
    if (snap < 0.2) { const d = unit([q[0] - p[0], q[1] - p[1], q[2] - p[2]]); g.tint(1.35, 1.2, 1); splinters(g, r, q, d, 0.12, 0.16, 7); }
    if (T > 1.1) { const low = -T + 0.12, u0 = lo + 0.2, u1 = hi - 0.2, Q = (u, yy) => { if (along) chart.map(u, v, yy, a); else chart.map(v, u, yy, a); return [a[0], a[1], a[2]]; }; tone(0.7)(g, r); strut(g, M, Q(u0, y), Q(u0, low), [1, 0, 0], 0.15, 0.15); strut(g, M, Q(u1, y), Q(u1, low), [1, 0, 0], 0.15, 0.15); strut(g, M, Q(u0 - 0.1, low), Q(u1 + 0.1, low), [0, 1, 0], 0.13, 0.17); strut(g, M, Q(u0, low), Q(u1, y), [0, 1, 0], 0.09, 0.12); }
  }
  // The odd board hangs from its last nail.
  if (!ctx.moving) for (const run of chart.runs) if (run.len > 3 && run.kind !== 'end') for (let s = r.range(1, 6); s < run.len - 1; s += r.range(5, 11)) {
    if (ctx.abuts(part, run, s)) continue;
    const p = run.point(s, -0.12, -top - 0.12, []), d = run.dirs(s), w = ctx.local(M, ctx.gust), l = r.range(0.5, 1.1), q = [p[0] + (w[0] * 0.55 + d.t[0] * 0.2) * l, p[1] - l * 0.8, p[2] + (w[2] * 0.55 + d.t[2] * 0.2) * l];
    tone(1.05)(g, r); strut(g, M, p, q, d.t, 0.2, 0.035, 0.006); g.tint(1.3, 1.15, 0.95); splinters(g, r, q, unit([q[0] - p[0], q[1] - p[1], q[2] - p[2]]), 0.18, 0.03, 5);
  }
}

/** Squared log: kerbs, rails, posts laid flat. */
function baulk(ctx, part, chart, mat, W) {
  const { r } = ctx, g = ctx.geo(mat, part), T = chart.thick, long = chart.runs.reduce((a, b) => (b.len > a.len ? b : a)), P = strip(chart, long, W);
  if (mat === 'rope') { // a rope drawn as a rope: round, laid along its line
    const n = Math.max(2, Math.ceil(P.run.len / 0.12)), pts = []; for (let i = 0; i <= n; i++) pts.push([...P.run.point((P.run.len * i) / n, 0, -T / 2, X)]);
    g.tint(1); tube(g, pts, Math.min(W, T) / 2, { seg: 9 }); return;
  }
  const n = T > 0.62 ? Math.max(1, Math.round(T / 0.3)) : 1, h = T / n;
  for (let j = 0; j < n; j++) { const L = lengths(P.run, r, 2.2, 3.8, j & 1); for (let i = 1; i < L.length; i++) { tone(j ? 0.92 : 1.2)(g, r); block(g, P.run, r, L[i - 1], L[i], -P.w / 2, P.w / 2, -h * (j + 1), -h * j, { faces: 'tobi', bevel: Math.min(0.022, W * 0.14), chip: 0.4, detail: ctx.detail, worn: 1, groove: 0.35, foot: 0.75 }); } }
}

/* ------------------------------------------------------------------ metal */

function metal(ctx, part, chart, mat) {
  const { r } = ctx, g = ctx.geo(mat, part), T = chart.thick, W = minWidth(chart), glass = mat === 'glass', bar = glass ? 'brass' : mat, f = ctx.geo(bar, part);
  if (W < 0.6) {
    const long = chart.runs.reduce((a, b) => (b.len > a.len ? b : a)), P = strip(chart, long, W), L = lengths(P.run, r, 2.5, 4); f.tint(1);
    for (let i = 1; i < L.length; i++) block(f, P.run, r, L[i - 1], L[i], -P.w / 2, P.w / 2, -T, 0, { faces: 'tobi', bevel: Math.min(0.012, W * 0.12, T * 0.2), chip: 0, detail: ctx.detail, worn: 0.8, groove: 0.6 });
    return;
  }
  const cw = Math.min(0.11, W * 0.08), clip = clipper(chart.inner(cw)), belt = part.belt; clip.m = cw;
  if (belt) plain(belt, chart, clip, { step: 0.7 });
  else { lay(g, chart, clip, plates(chart, clip), r, { bevel: 0.006, depth: 0.008, chip: 0, tilt: 0.006, detail: ctx.detail, groove: 0.5, worn: 0.8, inner: 0.04, step: 1.2 }, tone(1, 0.1)); g.tint(0.6); if (!glass) bedding(g, chart, clip, -0.02, 0.4); }
  const fl = Math.min(0.09, T * 0.3), web = T - 2 * fl;
  for (const run of chart.runs) {
    const L = lengths(run, r, 2.2, 3.4), d = run.wall ? 0.25 : 0;
    for (let i = 1; i < L.length; i++) {
      const joined = ctx.abuts(part, run, (L[i - 1] + L[i]) / 2), o = { chip: 0, detail: ctx.detail, bevel: 0.01, groove: 0.6 };
      f.tint(1.12); block(f, run, r, L[i - 1], L[i], -cw, joined ? 0 : 0.012, -fl, 0, { ...o, faces: 'tob', worn: 1 });
      if (run.wall) { f.tint(1.04); block(f, run, r, L[i - 1], L[i], 0, 0.06, -fl, run.wall - 0.02, { ...o, faces: 'oi' }); block(f, run, r, L[i - 1], L[i], 0, 0.25, run.wall - 0.07, run.wall, { ...o, faces: 'tobi', worn: 1 }); }
      if (joined || web < 0.08) continue;
      f.tint(0.86); block(f, run, r, L[i - 1], L[i], d - 0.14, d - 0.075, -T + fl * 0.5, -fl * 0.5, { ...o, faces: 'o' });
      f.tint(1); block(f, run, r, L[i - 1], L[i], d - 0.16, d + 0.005, -T, -T + fl, { ...o, faces: 'tob' });
    }
    if (web > 0.2) for (let s = 0.35; s < run.len - 0.2; s += 0.9) { if (ctx.abuts(part, run, s)) continue; f.tint(0.92); block(f, run, r, s, s + 0.045, d - 0.08, d - 0.012, -T + fl, -fl, { faces: 'o', bevel: 0.004, chip: 0, detail: 0.5 }); }
    if (ctx.detail > 0.5) for (let s = 0.1; s < run.len; s += 0.225) { if (ctx.abuts(part, run, s)) continue; const n = run.dirs(s).o; f.tint(1.05); for (const [y, q] of [[-fl * 0.5, d + 0.012], ...(web > 0.08 ? [[-T + fl * 0.5, d + 0.005]] : [])]) { run.point(s, q, y, X); rivet(f, [X[0], X[1], X[2]], n, 0.017); } }
  }
  if (!glass) { const u = clipper(chart.inner(0.08)); f.tint(0.75); plain(f, chart, u, { step: 0.7, y: -T + fl * 0.4, down: true, shade: 0.8 }); }
}
function plates(chart, clip) {
  const [x0, y0, x1, y1] = clip.box, cells = [];
  if (chart.kind === 'track') {
    const cw = clip.m; let v = y0;
    const cut = chart.fr.map((f) => f.len).filter((l) => l > y0 + 0.05 && l < y1 - 0.05).concat(y1);
    for (const l of cut) { const n = Math.max(1, Math.round((l - v) / 1.4)); for (let i = 1; i <= n; i++) { const a = v + ((l - v) * (i - 1)) / n, b = v + ((l - v) * i) / n, wa = chart.widthAt(a) - cw, wb = chart.widthAt(b) - cw, m = Math.max(1, Math.round((wa * 2) / 1.6)); for (let k = 0; k < m; k++) { const p = (k / m) * 2 - 1, q = ((k + 1) / m) * 2 - 1; cells.push([[p * wa, a], [q * wa, a], [q * wb, b], [p * wb, b]]); } } v = l; }
    return cells;
  }
  const st = chart.flat ? 1.35 : 0.5, nx = Math.max(1, Math.round((x1 - x0) / st)), ny = Math.max(1, Math.round((y1 - y0) / st));
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = x0 + ((x1 - x0) * i) / nx, b = x0 + ((x1 - x0) * (i + 1)) / nx, c = y0 + ((y1 - y0) * j) / ny, d = y0 + ((y1 - y0) * (j + 1)) / ny; cells.push([[a, c], [b, c], [b, d], [a, d]]); }
  return cells;
}

/* ------------------------------------------------------------------ ice */

function ice(ctx, part, chart, mat) {
  const { r } = ctx, g = ctx.geo(mat, part), T = chart.thick, W = minWidth(chart), cw = W < 0.6 ? 0 : 0.2;
  g.tint(1);
  // The slab, and a darker layer under its edges so that no daylight shows through the joints.
  if (cw) { plain(g, chart, clipper(chart.inner(cw)), { step: 0.7 }); g.tint(0.5); bedding(g, chart, clipper(chart.inner(cw * 0.6)), -0.036); g.tint(1); }
  const roomy = ctx.room(part, chart);
  for (const run of chart.runs) {
    const L = lengths(run, r, 0.9, 2.2);
    for (let i = 1; i < L.length; i++) {
      const joined = ctx.abuts(part, run, (L[i - 1] + L[i]) / 2);
      // One slab, so its lengths meet without a seam (no end faces, no groove); the arris is spalled away unevenly.
      g.tint(1.06); block(g, run, r, L[i - 1], L[i], cw ? -cw : -W, joined ? 0 : r.range(0, 0.03), -T, 0, { faces: joined ? 't' : 'to', bevel: joined ? 0.004 : r.range(0.03, 0.08), chip: 0.7, step: 0.22, detail: ctx.detail, worn: 1, groove: 1, rough: 0.12 });
      if (run.wall) block(g, run, r, L[i - 1], L[i], 0, 0.25, -T, run.wall, { faces: 'tobi', bevel: 0.035, chip: 0.7, detail: ctx.detail, groove: 1, rough: 0.05 });
    }
  }
  torn(ctx, part, chart, mat, { from: T, amp: Math.min(roomy, W * 0.2), lumps: 0.35, shade: 0.9, blocky: 0.2 });
}

/* ------------------------------------------------------------------ turned things: posts, pillars, domes, pipes */

/** Joint-free lathe of drums: pillars, piles, bollards by material. */
function pillar(ctx, part, { r: rb, r2: rt, h, seg }, mat) {
  const { r } = ctx, g = ctx.geo(mat, part), R = (y) => rb + ((rt - rb) * y) / h, k = classOf(mat), n = Math.max(12, Math.min(40, seg ?? 28));
  if (k === 'metal') {
    const c = Math.min(0.03, rt * 0.2, h * 0.3), P = [[0, 0], [R(0), 0], [R(0), Math.min(0.02, h * 0.2)], [R(h) - 0, h - c], [R(h) - c * 0.35, h - c * 0.3, 1], [R(h) - c, h], [0, h]];
    g.tint(1); turned(g, P, { seg: n, sharp: 0.6, edge: 0 });
    if (h > 0.6) for (const y of [0.05, h - 0.12]) turned(g, [[R(y) + 0.001, y - 0.03], [R(y) + 0.018, y - 0.02, 1], [R(y) + 0.018, y + 0.02, 1], [R(y) + 0.001, y + 0.03]], { seg: n });
    return;
  }
  if (k === 'wood') {
    const c = Math.min(0.03, h * 0.2);
    const pts = [[0, 0], [R(0), 0]]; for (let y = 0.5; y < h - 0.3; y += 0.5) pts.push([R(y) * r.range(0.985, 1.005), y]); pts.push([R(h), h - c, 0.6], [R(h) - c, h, 1], [0, h]);
    // Bark is long gone: a weathered pile with checks. UVs turned so the grain climbs the trunk.
    tone(1)(g, r); const a = g.n; turned(g, pts, { seg: n, wobble: 0.012, sharp: 0.3 }); climb(g, a, r);
    if (h > 2.4) lashing(ctx.geo('rope', part), r, R(h * 0.9) + 0.012, h - Math.min(1.1, h * 0.3), 5);
    return;
  }
  // Stone drums, each a little turned and worn at its bed.
  const dr = Math.max(1, Math.round(h / Math.max(0.35, Math.min(0.9, rb * 1.6)))), H = h / dr, b = Math.min(0.022, H * 0.2);
  for (let i = 0; i < dr; i++) { const a = H * i, c = a + H; tone(i === dr - 1 ? 1.14 : 1)(g, r); turned(g, [[R(a) - b, a], [R(a), a + b, 1], [R(c), c - b, 1], [R(c) - b, c, 1], [i === dr - 1 ? 0 : R(c) - b - 0.05, c]], { seg: n, wobble: 0.006, sharp: 0.3 }); }
}
/** Turns lathe UVs so the grain climbs, and folds the girth back and forth inside one board of the texture. */
export function climb(g, from, r) {
  const lane = g.fit?.[1] || 0, vo = lane ? (Math.floor(r() * 8) + 0.5) * lane : r() * 9, uo = r() * 9;
  for (let i = from; i < g.n; i++) { const u = g.uv[i * 2], h = lane * 0.46; g.uv[i * 2] = g.uv[i * 2 + 1] + uo; g.uv[i * 2 + 1] = vo + (lane ? Math.abs((((u + h) % (4 * h)) + 4 * h) % (4 * h) - 2 * h) - h : u); }
}
/** Turns of rope round a post at height y. */
export function lashing(g, r, R, y, turns = 4, t = 0.022) {
  const pts = [], n = Math.round(turns * 20); for (let i = 0; i <= n; i++) { const a = (i / 20) * Math.PI * 2; pts.push([Math.cos(a) * (R + t * 0.7), y + (i / 20) * t * 1.95 + Math.sin(a * 2.3) * 0.003, Math.sin(a) * (R + t * 0.7)]); }
  g.tint(1); tube(g, pts, t, { seg: 6 });
}

function sphere(ctx, part, R, mat) {
  const { r } = ctx, g = ctx.geo(mat, part), k = classOf(mat), P = [], n = 22; for (let i = 0; i <= n; i++) { const a = -Math.PI / 2 + (i / n) * Math.PI; P.push([Math.max(0, Math.cos(a) * R), Math.sin(a) * R]); }
  g.tint(1); turned(g, P, { seg: 40, wobble: k === 'metal' ? 0.004 : 0.012, sharp: 0.1 });
  if (k === 'metal') { const b = R * 1.0; turned(g, [[b, -0.05], [b + 0.02, -0.035, 1], [b + 0.02, 0.035, 1], [b, 0.05]], { seg: 40 }); if (ctx.detail > 0.5) for (let i = 0; i < 16; i++) { const a = (i / 16) * 6.283; rivet(g, [Math.cos(a) * (b + 0.02), 0, Math.sin(a) * (b + 0.02)], [Math.cos(a), 0, Math.sin(a)], 0.018); } }
}

function pipe(ctx, part, chart, mat) {
  const { r } = ctx, g = ctx.geo(mat, part), k = classOf(mat), { fr, seg, W } = chart, clip = clipper(chart.region), Th = chart.thick;
  if (k === 'metal' || k === 'ice' || k === 'sand') { g.tint(1); plain(g, chart, clip); }
  else {
    const cells = []; for (let i = 1; i < fr.length; i++) for (let j = 0; j < seg; j++) { const a = (j / seg - 0.5) * W, b = ((j + 1) / seg - 0.5) * W; cells.push([[a, fr[i - 1].len], [b, fr[i - 1].len], [b, fr[i].len], [a, fr[i].len]]); }
    lay(g, chart, null, cells, r, { bevel: 0.008, depth: 0.01, chip: 0.05, detail: 0.5, tilt: 0.004, inner: 0.03, grain: k === 'wood' ? 0 : 1 }, tone(1, 0.16));
    g.tint(0.5); plain(g, chart, clip, { y: -0.03 }); // no daylight through the joints
  }
  // The outside comes straight from the collision mesh.
  const m = part.mesh, map = new Map(); g.tint(0.85);
  for (let t = 0; t < m.tag.length; t++) if (m.tag[t] !== TAG.TOP) for (let q = 0; q < 3; q++) { const i = m.idx[t * 3 + q]; if (!map.has(i)) map.set(i, g.vert(m.pos[i * 3], m.pos[i * 3 + 1], m.pos[i * 3 + 2], m.nor[i * 3], m.nor[i * 3 + 1], m.nor[i * 3 + 2], m.uv[i * 2 + 1], m.uv[i * 2])); if (q === 2) g.tri(map.get(m.idx[t * 3]), map.get(m.idx[t * 3 + 1]), map.get(m.idx[t * 3 + 2])); }
  // Hoops every couple of metres carry the weight.
  const h = ctx.geo(k === 'wood' ? 'iron' : mat, part); h.tint(1.05); let last = -9;
  fr.forEach((f, i) => { if (f.len - last < 2.4 && i !== fr.length - 1) return; last = f.len; for (const o of [-0.05, 0.05]) { const pts = []; for (let j = 0; j <= seg; j++) { const p = chart.at(i, j, -Th - 0.02); pts.push(p.map((v, q) => v + f.t[q] * o)); } tube(h, pts, 0.05, { seg: 6 }); } });
  for (const run of chart.runs) { const L = lengths(run, r, 1.4, 2.6); for (let i = 1; i < L.length; i++) { g.tint(1.15); block(g, run, r, L[i - 1], L[i], 0, Th + 0.03, -0.12, 0, { faces: 'to', bevel: 0.012, chip: k === 'metal' ? 0 : 0.3, detail: ctx.detail, worn: 1 }); } }
}

/* ------------------------------------------------------------------ entry */

/** Draws one ordinary part. Returns true if it left hanging room for roots, rope and debris. */
export function dressPart(ctx, part) {
  const d = part.def, mat = d.mat ?? 'limestone', k = classOf(mat), M = part.matrix, halves = (p) => { const s = k === 'column' ? basalt.split : k === 'sand' || mat === 'sandstone' ? sandstone.split : 0; if (s) ctx.geo(cut(ctx, k === 'sand' ? 'sandstone' : mat), p).split = s; }; if (ctx.world === 'canyon' || k !== 'sand') halves(part);
  if (d.shape === 'dome') { sphere(ctx, part, d.r ?? 1, mat); return false; }
  if (d.shape === 'post') {
    const h = d.h ?? 2, rb = d.r ?? 0.5, rt = d.r2 ?? rb, slab = Math.min(0.5, Math.max(0.3, h)), stone = k === 'stone' || k === 'column' || k === 'ice' || k === 'sand', solid = !d.ghost && !ctx.covered(part, [0, h, 0]);
    if (stone && solid && rt >= 1.4) { // wide enough to stand on: a floor with rock below
      const chart = chartOf({ shape: 'disc', r: rt, h: slab, seg: d.seg ?? 28 }), up = { ...part, def: { ...d, thick: slab }, matrix: new Matrix4().makeTranslation(0, h, 0).premultiply(M) };
      halves(up);
      masonry(ctx, up, chart, mat, mat, h > 0.6); if (h > 0.6) rock(ctx, part, { r: rb, r2: rt * 0.97, h, top: 0.3 }, mat); return true;
    }
    if (stone && (d.ghost || rt > rb * 1.15 || ctx.covered(part, [0, h, 0])) && rt > (rt > rb * 1.15 && (k === 'column' || mat === 'sandstone') ? 0.3 : 0.5)) { rock(ctx, part, { r: rb, r2: rt, h }, mat); return true; }
    pillar(ctx, part, { r: rb, r2: rt, h, seg: d.seg }, mat); return false;
  }
  if (d.cast) { const g = ctx.geo(mat, part), T = d.thick ?? 0.1, q = d.profile; g.tint(1); turned(g, [...[...q].reverse(), [q[q.length - 1][0], -T], ...q.map(([R, y]) => [Math.max(0, R - T), y - T]).reverse().slice(1)], { seg: 56, sharp: 0.55 }); return false; } // a bell: one smooth casting, no plates
  const chart = chartOf(d); if (!chart) return false;
  if (chart.kind === 'pipe') { pipe(ctx, part, chart, mat); return true; }
  const W = minWidth(chart), deep = chart.thick > 1.2 || d.ghost;
  if ((k === 'stone' || k === 'column') && W > 0.6 && deep && (d.ghost ? chart.thick > 0.25 : ctx.hiddenTop(part, chart))) { mass(ctx, part, chart, mat); return true; }
  if (k === 'stone' || k === 'column') masonry(ctx, part, chart, mat);
  else if (k === 'wood') timber(ctx, part, chart, mat);
  else if (k === 'metal') metal(ctx, part, chart, mat);
  else if (k === 'ice') ice(ctx, part, chart, mat);
  else masonry(ctx, part, chart, ctx.world === 'canyon' ? 'sandstone' : 'limestone', 'sand');
  part.chart = chart;
  return k !== 'metal' && W > 0.9;
}
