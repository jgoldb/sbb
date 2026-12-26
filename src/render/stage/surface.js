// Describes any stage part in two ways the dressing can work with:
//  * a chart: 2D coordinates in metres on the walkable top, with an exact map back to the collision surface;
//  * runs: its edges as lines with an outward and an upward direction, along which courses of stone are laid.
// Because the map interpolates the same facets the physics uses, drawn tops cannot drift off the floor.
import { ShapeUtils, Vector2 } from 'three';
import { frames } from '../../sim/shapes.js';
import { unit, noise } from './geo.js';

export const area = (o) => { let s = 0; for (let i = 0; i < o.length; i++) { const a = o[i], b = o[(i + 1) % o.length]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** An edge: points P, normals N (up), O (outward). Always travels so that t x o = n. k0, k1: mitre slopes at the ends. */
export class Run {
  constructor(P, N, O, { k0 = 0, k1 = 0, kind = 'rim', closed = false, height = null, wall = 0 } = {}) {
    Object.assign(this, { P, N, O, k0, k1, kind, closed, height, wall });
    this.L = [0];
    for (let i = 1; i < P.length; i++) this.L.push(this.L[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1], P[i][2] - P[i - 1][2]));
    this.len = this.L[this.L.length - 1];
  }
  /** Point at distance s, d outward, y up. Writes position into out[0..2]. */
  point(s, d, y, out = []) {
    const L = this.L, n = L.length;
    let i = this.i ?? 0;
    if (i > n - 2) i = n - 2;
    while (i > 0 && L[i] > s) i--;
    while (i < n - 2 && L[i + 1] < s) i++;
    this.i = i;
    const f = (s - L[i]) / (L[i + 1] - L[i] || 1), A = this.P[i], B = this.P[i + 1], Oa = this.O[i], Ob = this.O[i + 1], Na = this.N[i], Nb = this.N[i + 1];
    // Sharp-cornered runs keep one outward direction per segment; past the ends the first and last are extended.
    const g = f < 0 ? 0 : f > 1 ? 1 : f;
    for (let k = 0; k < 3; k++) out[k] = A[k] + (B[k] - A[k]) * f + (Oa[k] + (Ob[k] - Oa[k]) * g) * d + (Na[k] + (Nb[k] - Na[k]) * g) * y;
    if (this.height && d < 0) out[1] = this.height(out[0], out[2]) + y;
    return out;
  }
  dirs(s, out = {}) {
    this.point(s, 0, 0, TMP);
    const i = this.i, f = Math.min(1, Math.max(0, (s - this.L[i]) / (this.L[i + 1] - this.L[i] || 1)));
    const mix = (a, b) => unit([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f]);
    out.o = mix(this.O[i], this.O[i + 1]); out.n = mix(this.N[i], this.N[i + 1]); out.t = cross(out.o, out.n);
    return out;
  }
}
const TMP = [];

/** Splits a polygon outline (positive area, chart = xz) into runs at corners sharper than `sharp` degrees. */
function runsOfLoop(loop, lift, normal, height, sharp = 33) {
  const n = loop.length, dirs = loop.map((a, i) => { const b = loop[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; });
  const turn = loop.map((_, i) => { const a = dirs[(i + n - 1) % n], b = dirs[i]; return Math.atan2(a[0] * b[1] - a[1] * b[0], a[0] * b[0] + a[1] * b[1]); });
  const cut = turn.map((t) => Math.abs(t) > (sharp * Math.PI) / 180), first = cut.indexOf(true);
  const runs = [], P3 = (p) => [p[0], lift(p[0], p[1]), p[1]];
  const make = (i0, count, closed) => {
    const P = [], N = [], O = [];
    for (let j = 0; j <= count; j++) {
      const i = (i0 + j) % n, dIn = dirs[(i + n - 1) % n], dOut = dirs[i];
      const useIn = j > 0 || closed, useOut = j < count || closed;
      const d = useIn && useOut ? [dIn[0] + dOut[0], dIn[1] + dOut[1]] : useIn ? dIn : dOut;
      const l = Math.hypot(...d) || 1, m = useIn && useOut ? 1 / Math.max(0.5, Math.cos(turn[i] / 2)) : 1;
      P.push(P3(loop[i])); N.push(normal(loop[i][0], loop[i][1])); O.push([(d[1] / l) * m, 0, (-d[0] / l) * m]);
    }
    const kk = (i) => Math.max(-1.6, Math.min(1.6, Math.tan(turn[i] / 2)));
    runs.push(new Run(P, N, O, { closed, k0: closed ? 0 : kk(i0 % n), k1: closed ? 0 : kk((i0 + count) % n), height }));
  };
  if (first < 0) { make(0, n, true); return runs; }
  let i = first;
  do { let c = 1; while (!cut[(i + c) % n]) c++; make(i, c, false); i = (i + c) % n; } while (i !== first);
  return runs;
}

/** Moves a loop inwards by w with mitred corners. */
export function insetLoop(loop, w) {
  const n = loop.length;
  return loop.map((p, i) => {
    const a = loop[(i + n - 1) % n], b = loop[(i + 1) % n];
    const u = [p[0] - a[0], p[1] - a[1]], v = [b[0] - p[0], b[1] - p[1]], lu = Math.hypot(...u) || 1, lv = Math.hypot(...v) || 1;
    const na = [-u[1] / lu, u[0] / lu], nb = [-v[1] / lv, v[0] / lv];
    const m = [na[0] + nb[0], na[1] + nb[1]], k = Math.max(0.45, (m[0] * m[0] + m[1] * m[1]) / 2);
    return [p[0] + (m[0] / k) * w, p[1] + (m[1] / k) * w];
  });
}

const circle = (r, seg, inward) => { const o = []; for (let i = 0; i < seg; i++) { const a = ((inward ? -i : i) / seg) * Math.PI * 2; o.push([r * Math.cos(a), r * Math.sin(a)]); } return o; };
const UP = () => [0, 1, 0];
const orient = (o, sign) => (Math.sign(area(o)) === sign ? o : [...o].reverse());

/**
 * Chart: { kind, flip, region {outline, holes}, map(u, v, y, out), normal, runs, thick, inner(w), flat }
 * flip: true when the chart axes run clockwise seen from above (all xz charts).
 */
function heightChart(kind, outline, holes, thick, h = null, normal = UP) {
  const O = orient(outline, 1), H = holes.map((q) => orient(q, -1)), lift = h ?? (() => 0);
  const loops = [O, ...H], runs = loops.flatMap((l, i) => runsOfLoop(l, lift, normal, h).map((r) => { r.kind = i ? 'hole' : 'rim'; return r; }));
  return {
    kind, flip: true, flat: !h, thick, runs, region: { outline: O, holes: H }, normal,
    map(u, v, y, out) { out[0] = u; out[1] = (h ? h(u, v) : 0) + y; out[2] = v; return out; },
    inner: (w) => ({ outline: w ? insetLoop(O, w) : O, holes: w ? H.map((q) => insetLoop(q, w)) : H }),
  };
}

function trackChart(d) {
  const fr = frames(d), n = fr.length, thick = d.thick ?? 0.6, half = fr.map((f) => (f.w / 2) * f.miter);
  const at = (i, u, y) => { const f = fr[i]; return [f.o[0] + f.s[0] * u + f.n[0] * y, f.o[1] + f.s[1] * u + f.n[1] * y, f.o[2] + f.s[2] * u + f.n[2] * y]; };
  const total = fr[n - 1].len, w = d.walls ?? 0, wl = typeof w === 'number' ? w : w.l ?? 0, wr = typeof w === 'number' ? w : w.r ?? 0;
  const neg = (a) => [-a[0], -a[1], -a[2]], ord = fr.map((_, i) => i), rev = [...ord].reverse();
  const k = d.closed ? 0 : 1, out = (i, q) => fr[i].s.map((c) => c * q * fr[i].miter);
  const runs = [
    new Run(ord.map((i) => at(i, -half[i], 0)), ord.map((i) => fr[i].n), ord.map((i) => out(i, -1)), { k0: k, k1: k, kind: 'side', closed: !!d.closed, wall: wl }),
    new Run(rev.map((i) => at(i, half[i], 0)), rev.map((i) => fr[i].n), rev.map((i) => out(i, 1)), { k0: k, k1: k, kind: 'side', closed: !!d.closed, wall: wr }),
  ];
  // Where the road widens or narrows, its edge no longer runs along it: outward must follow the edge.
  const taper = fr.some((f, i) => i && Math.abs(half[i] - half[i - 1]) > 0.12 * (f.len - fr[i - 1].len));
  if (taper) for (const q of runs) {
    const seg = q.P.slice(1).map((p, i) => unit(cross(q.N[i], p.map((c, k3) => c - q.P[i][k3]))));
    q.O = q.P.map((_, i) => { const a = seg[Math.max(0, i - 1)], b = seg[Math.min(seg.length - 1, i)], m = a.map((c, k3) => c + b[k3]), k3 = Math.max(0.5, (m[0] * m[0] + m[1] * m[1] + m[2] * m[2]) / 2); return m.map((c) => c / k3); });
  }
  if (!d.closed) {
    const a = fr[0], b = fr[n - 1], e = n - 1;
    runs.push(new Run([at(0, half[0], 0), at(0, -half[0], 0)], [a.n, a.n], [neg(a.t), neg(a.t)], { k0: 1, k1: 1, kind: 'end' }));
    runs.push(new Run([at(e, -half[e], 0), at(e, half[e], 0)], [b.n, b.n], [b.t, b.t], { k0: 1, k1: 1, kind: 'end' }));
  }
  // Mitres: a square end turns by 90 degrees (slope 1), a tapering one by less.
  if (!d.closed) {
    const way = (r, i) => unit(r.P[i + 1].map((c, k) => c - r.P[i][k])), [L, R, A, B] = runs;
    for (const [p, q] of [[A, L], [L, B], [B, R], [R, A]]) { const u = way(p, p.P.length - 2), v = way(q, 0), c = u[0] * v[0] + u[1] * v[1] + u[2] * v[2]; p.k1 = q.k0 = Math.min(1.5, Math.tan(Math.acos(Math.max(-1, Math.min(1, c))) / 2)); }
  }
  let last = 0;
  const seek = (v) => { let i = Math.min(last, n - 2); while (i > 0 && fr[i].len > v) i--; while (i < n - 2 && fr[i + 1].len < v) i++; last = i; return i; };
  const widthAt = (v) => { const i = seek(v), f = (v - fr[i].len) / (fr[i + 1].len - fr[i].len || 1); return half[i] + (half[i + 1] - half[i]) * f; };
  const band = (m, e) => {
    const l = [], r = [], vs = fr.map((f) => f.len).filter((v) => v > e + 0.02 && v < total - e - 0.02);
    for (const v of [e, ...vs, total - e]) { const q = Math.max(0.02, widthAt(v) - m); l.push([-q, v]); r.push([q, v]); }
    return { outline: [...r, ...l.reverse()], holes: [] };
  };
  return {
    kind: 'track', flip: false, flat: false, thick, runs, fr, half, total, wl, wr, widthAt, closed: !!d.closed, region: band(0, 0),
    straight: n === 2,
    map(u, v, y, out) {
      const i = seek(v), a = fr[i], b = fr[i + 1], f = (v - a.len) / (b.len - a.len || 1), q = half[i] + (half[i + 1] - half[i]) * f;
      // Same two triangles as the collision sweep, split along right0-left1.
      const e = (u / q + 1) / 2, A = at(i, -half[i], y), B = at(i, half[i], y), C = at(i + 1, half[i + 1], y), D = at(i + 1, -half[i + 1], y);
      for (let k2 = 0; k2 < 3; k2++) out[k2] = e + f <= 1 ? A[k2] + (B[k2] - A[k2]) * e + (D[k2] - A[k2]) * f : C[k2] + (D[k2] - C[k2]) * (1 - e) + (B[k2] - C[k2]) * (1 - f);
      return out;
    },
    normal(u, v) { const i = seek(v), a = fr[i].n, b = fr[i + 1].n, f = Math.min(1, Math.max(0, (v - fr[i].len) / (fr[i + 1].len - fr[i].len || 1))); return unit([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f]); },
    inner: (m, e = m) => (taper && m && !d.closed ? { outline: insetLoop(band(0, 0).outline, m), holes: [] } : band(m, d.closed ? 0 : e)),
  };
}

function pipeChart(d) {
  const { radius = 3, arc = 180, thick = 0.4, closed = false, seg = 24 } = d, A = (Math.min(arc, 358) * Math.PI) / 180;
  const fr = frames({ ...d, width: 1 }), n = fr.length, total = fr[n - 1].len, W = radius * A;
  const at = (i, k, y) => { const f = fr[i], R = radius * (f.w ?? 1), a = -A / 2 + (A * k) / seg, s = Math.sin(a) * (R - y), c = R - Math.cos(a) * (R - y); return [f.o[0] + f.s[0] * s + f.n[0] * c, f.o[1] + f.s[1] * s + f.n[1] * c, f.o[2] + f.s[2] * s + f.n[2] * c]; };
  const nor = (i, k) => { const f = fr[i], a = -A / 2 + (A * k) / seg, s = -Math.sin(a), c = Math.cos(a); return [f.s[0] * s + f.n[0] * c, f.s[1] * s + f.n[1] * c, f.s[2] * s + f.n[2] * c]; };
  let last = 0;
  const seek = (v) => { let i = Math.min(last, n - 2); while (i > 0 && fr[i].len > v) i--; while (i < n - 2 && fr[i + 1].len < v) i++; last = i; return i; };
  const mix = (F, u, v, y, out) => {
    const i = seek(v), f = (v - fr[i].len) / (fr[i + 1].len - fr[i].len || 1), x = Math.min(seg - 1e-6, Math.max(0, (u / W + 0.5) * seg)), k = Math.floor(x), e = x - k;
    const a = F(i, k, y), b = F(i, k + 1, y), c = F(i + 1, k + 1, y), q = F(i + 1, k, y);
    for (let j = 0; j < 3; j++) out[j] = (a[j] * (1 - e) + b[j] * e) * (1 - f) + (q[j] * (1 - e) + c[j] * e) * f;
    return out;
  };
  const ord = fr.map((_, i) => i), rev = [...ord].reverse(), rim = (list, k, sgn) => new Run(list.map((i) => at(i, k, 0)), list.map((i) => { const a = nor(i, k); const t = fr[i].t; const o = cross(a, t); return [o[0] * sgn, o[1] * sgn, o[2] * sgn]; }), list.map((i) => { const a = nor(i, k); return [-a[0], -a[1], -a[2]]; }), { kind: 'lip', closed });
  // Lips: outward is away from the pipe's inside, up is along the wall past its top.
  return {
    kind: 'pipe', flip: false, flat: false, thick, fr, seg, radius, A, W, total, closed, at, nor, runs: [rim(ord, 0, 1), rim(rev, seg, -1)],
    region: { outline: [[W / 2, 0], [W / 2, total], [-W / 2, total], [-W / 2, 0]].map((p) => p), holes: [] },
    map: (u, v, y, out) => mix(at, u, v, y, out), normal: (u, v) => unit(mix(nor, u, v, 0, [])),
  };
}

function latheChart(d) {
  const prof = d.shape === 'disc' ? [[d.inner ?? 0, 0], [d.r, 0]] : d.profile, thick = d.shape === 'disc' ? d.h ?? 0.6 : d.thick ?? 0.6, seg = d.seg ?? 64;
  const flat = prof.every((p) => Math.abs(p[1] - prof[0][1]) < 1e-6), y0 = prof[0][1], half = Math.PI / seg, ch = Math.cos(half);
  const ro = prof[prof.length - 1][0], ri = prof[0][0];
  const yOf = (r) => { for (let i = 1; i < prof.length; i++) if (r <= prof[i][0] || i === prof.length - 1) { const a = prof[i - 1], b = prof[i]; return a[1] + ((b[1] - a[1]) * (r - a[0])) / (b[0] - a[0] || 1); } return y0; };
  // Facets: inside one segment the height is constant along the chord, not along the arc.
  const h = flat && y0 === 0 ? null : (x, z) => { const r = Math.hypot(x, z), th = Math.atan2(z, x), m = (Math.floor(th / (2 * half)) + 0.5) * 2 * half; return yOf((r * Math.cos(th - m)) / ch); };
  const normal = flat ? UP : (x, z) => { const r = Math.hypot(x, z), e = 0.05, s = (yOf(r + e) - yOf(Math.max(0, r - e))) / (2 * e); return unit([(-s * x) / (r || 1), 1, (-s * z) / (r || 1)]); };
  const c = heightChart('lathe', circle(ro, seg, false), ri > 1e-3 ? [circle(ri, Math.min(seg, 64), true)] : [], thick, h, normal);
  return Object.assign(c, { ro, ri, prof, seg, flatTop: flat });
}

function fieldChart(d) {
  const [w, dep] = d.size, [nx, nz] = d.seg ?? [32, 32], thick = d.thick ?? 0.8, H = new Float64Array((nx + 1) * (nz + 1));
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) H[j * (nx + 1) + i] = d.fn(-w / 2 + (w * i) / nx, -dep / 2 + (dep * j) / nz);
  const h = (x, z) => {
    const a = Math.min(nx - 1e-6, Math.max(0, ((x + w / 2) / w) * nx)), b = Math.min(nz - 1e-6, Math.max(0, ((z + dep / 2) / dep) * nz)), i = Math.floor(a), j = Math.floor(b), f = a - i, g = b - j, o = j * (nx + 1) + i;
    const A = H[o], B = H[o + 1], C = H[o + nx + 1], D = H[o + nx + 2];
    return f + g <= 1 ? A + (B - A) * f + (C - A) * g : D + (C - D) * (1 - f) + (B - D) * (1 - g);
  };
  const e = 1e-3, normal = (x, z) => unit([d.fn(x - e, z) - d.fn(x + e, z), 2 * e, d.fn(x, z - e) - d.fn(x, z + e)]);
  const line = [];
  for (let i = 0; i < nx; i++) line.push([-w / 2 + (w * i) / nx, -dep / 2]);
  for (let j = 0; j < nz; j++) line.push([w / 2, -dep / 2 + (dep * j) / nz]);
  for (let i = nx; i > 0; i--) line.push([-w / 2 + (w * i) / nx, dep / 2]);
  for (let j = nz; j > 0; j--) line.push([-w / 2, -dep / 2 + (dep * j) / nz]);
  let low = Infinity; for (const y of H) low = Math.min(low, y);
  return Object.assign(heightChart('field', line, [], thick, h, normal), { seg: [nx, nz], size: d.size, low: low - thick });
}

export function chartOf(d) {
  switch (d.shape) {
    case 'box': { const [w, h, z] = d.size; return Object.assign(heightChart('box', [[-w / 2, -z / 2], [w / 2, -z / 2], [w / 2, z / 2], [-w / 2, z / 2]], [], h), { size: d.size }); }
    case 'poly': return heightChart('poly', d.outline, d.holes ?? [], d.thick ?? 0.6);
    case 'disc': case 'lathe': return latheChart(d);
    case 'field': return fieldChart(d);
    case 'track': return trackChart(d);
    case 'pipe': return pipeChart(d);
    default: return null; // posts and domes are turned, not laid
  }
}

/** Triangles of a region, with holes, as [[p, q, r], ...], positive area. */
export function triangulate({ outline, holes }) {
  const V = (o) => o.map((p) => new Vector2(p[0], p[1])), all = [outline, ...holes].flat();
  return ShapeUtils.triangulateShape(V(outline), holes.map(V)).map(([a, b, c]) => { const t = [all[a], all[b], all[c]]; return area(t) < 0 ? [t[0], t[2], t[1]] : t; }).filter((t) => area(t) > 1e-7);
}

/** Region prepared for clipping cells: triangles with boxes and a point/edge test. */
export function clipper(region) {
  const T = triangulate(region).map((t) => ({ t, x0: Math.min(t[0][0], t[1][0], t[2][0]), x1: Math.max(t[0][0], t[1][0], t[2][0]), y0: Math.min(t[0][1], t[1][1], t[2][1]), y1: Math.max(t[0][1], t[1][1], t[2][1]) }));
  const loops = [region.outline, ...region.holes];
  const segs = loops.flatMap((l) => l.map((a, i) => [a, l[(i + 1) % l.length]]));
  const box = (p) => { let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (const q of p) { a = Math.min(a, q[0]); b = Math.min(b, q[1]); c = Math.max(c, q[0]); d = Math.max(d, q[1]); } return [a, b, c, d]; };
  const inside = (x, y) => T.some(({ t, x0, x1, y0, y1 }) => {
    if (x < x0 - 1e-6 || x > x1 + 1e-6 || y < y0 - 1e-6 || y > y1 + 1e-6) return false;
    for (let i = 0; i < 3; i++) { const a = t[i], b = t[(i + 1) % 3]; if ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]) < -1e-7) return false; }
    return true;
  });
  /** 'in' when the cell is untouched, 'out' when it misses, else convex pieces [{p:[x,y], tag}] (tag = cell edge index leaving that point, or -1). */
  const clip = (cell) => {
    const [x0, y0, x1, y1] = box(cell), e = 1e-5;
    let crossed = false;
    for (const [a, b] of segs) {
      if (Math.max(a[0], b[0]) < x0 + e || Math.min(a[0], b[0]) > x1 - e || Math.max(a[1], b[1]) < y0 + e || Math.min(a[1], b[1]) > y1 - e) continue;
      // Does this boundary segment pass through the inside of the (convex) cell?
      let t0 = 0, t1 = 1;
      for (let i = 0; i < cell.length && t0 < t1; i++) {
        const p = cell[i], q = cell[(i + 1) % cell.length], ex = q[0] - p[0], ey = q[1] - p[1];
        const da = ex * (a[1] - p[1]) - ey * (a[0] - p[0]) - 1e-4, db = ex * (b[1] - p[1]) - ey * (b[0] - p[0]) - 1e-4;
        if (da < 0 && db < 0) { t0 = 1; t1 = 0; } else if (da < 0) t0 = Math.max(t0, da / (da - db)); else if (db < 0) t1 = Math.min(t1, da / (da - db));
      }
      if (t0 < t1 - 1e-5) { crossed = true; break; }
    }
    if (!crossed) { let cx = 0, cy = 0; for (const p of cell) { cx += p[0] / cell.length; cy += p[1] / cell.length; } return inside(cx, cy) ? 'in' : 'out'; }
    const out = [];
    for (const q of T) {
      if (q.x1 < x0 || q.x0 > x1 || q.y1 < y0 || q.y0 > y1) continue;
      let poly = cell.map((p, i) => ({ p, tag: i }));
      for (let i = 0; i < 3 && poly.length > 2; i++) {
        const a = q.t[i], b = q.t[(i + 1) % 3], ex = b[0] - a[0], ey = b[1] - a[1], o = [];
        const D = (p) => ex * (p[1] - a[1]) - ey * (p[0] - a[0]);
        for (let j = 0; j < poly.length; j++) {
          const u = poly[j], v = poly[(j + 1) % poly.length], du = D(u.p), dv = D(v.p);
          if (du >= 0) { o.push(u); if (dv < 0) { const t = du / (du - dv); o.push({ p: [u.p[0] + (v.p[0] - u.p[0]) * t, u.p[1] + (v.p[1] - u.p[1]) * t], tag: -1 }); } }
          else if (dv >= 0) { const t = du / (du - dv); o.push({ p: [u.p[0] + (v.p[0] - u.p[0]) * t, u.p[1] + (v.p[1] - u.p[1]) * t], tag: u.tag }); }
        }
        poly = o;
      }
      if (poly.length > 2 && area(poly.map((x) => x.p)) > 1e-5) out.push(poly);
    }
    return out;
  };
  return { clip, inside, box: box(region.outline), tris: T };
}

/* ------------------------------------------------------------------ laying stones */

const Q = [], W = [];
/** Offset for the u of one face. Basalt keeps column sides and broken tops in two halves of its texture (g.split metres each); see its recipe. */
export const uOf = (g, r, lo, hi, top) => { const S = g.split; if (!S) return g.u0(r, lo, hi); const w = hi - lo; return (top ? S : 0) + (w < S - 0.08 ? 0.04 + r() * (S - 0.08 - w) - lo : (S - lo - hi) / 2); };
const vOf = (g, r, lo, hi) => (g.split ? r() * 13 : g.v0(r, lo, hi));
/** Below this detail stones lose the ring that lets edge wear fade out, about a third of their triangles. */
const SPARE = 0.36;
/**
 * One slab set in the surface. poly: convex, positive area, metres in chart space.
 * Its top lies exactly on the walking plane; the arris falls away below it.
 *   bevel, depth  size of the arris     chip   chance of a broken corner
 *   thick         also draw sides and underside down to this depth (loose planks, falling pieces)
 *   grain         0 or 1: which chart axis the UV v direction follows      tilt  how unevenly it catches the light
 */
export function cell(g, chart, poly, r, { bevel = 0.014, depth = 0.018, chip = 0.12, thick = 0, grain = 1, tilt = 0.012, step = 0.55, worn = 0.75, inner = 0.075, detail = 1, groove = 0.42, endShade = 1 } = {}) {
  const P = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    P.push([a[0], a[1], r() < chip ? r.range(2.2, 5.5) : r.range(0.7, 1.4)]);
    const n = Math.max(1, Math.ceil((l / step) * detail - 0.2));
    for (let k = 1; k < n; k++) P.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n, r() < chip * 0.35 ? r.range(2, 3.4) : r.range(0.55, 1.35)]);
  }
  let lx = 1e9, ly = 1e9, hx = -1e9, hy = -1e9; for (const p of P) { lx = Math.min(lx, p[0]); hx = Math.max(hx, p[0]); ly = Math.min(ly, p[1]); hy = Math.max(hy, p[1]); }
  const n = P.length, uo = grain ? uOf(g, r, lx, hx, true) : uOf(g, r, ly, hy, true), vo = grain ? vOf(g, r, ly, hy) : vOf(g, r, lx, hx), tx = (r() - 0.5) * 2 * tilt, tz = (r() - 0.5) * 2 * tilt;
  let cx = 0, cy = 0; for (const p of P) { cx += p[0] / n; cy += p[1] / n; }
  const put = (u, v, y, bend, e, shade) => {
    chart.map(u, v, y, Q); const N = chart.normal(u, v);
    return g.vert(Q[0], Q[1], Q[2], N[0] + tx + bend[0], N[1], N[2] + tz + bend[1], (grain ? u : v) + uo, (grain ? v : u) + vo, e, shade);
  };
  const M = P.map((p, i) => { // inward mitre
    const a = P[(i + n - 1) % n], b = P[(i + 1) % n], u = [p[0] - a[0], p[1] - a[1]], v = [b[0] - p[0], b[1] - p[1]], lu = Math.hypot(...u) || 1, lv = Math.hypot(...v) || 1;
    const m = [-u[1] / lu - v[1] / lv, u[0] / lu + v[0] / lv], k = Math.max(0.5, (m[0] * m[0] + m[1] * m[1]) / 2);
    return [m[0] / k, m[1] / k];
  });
  // Chart directions become 3D ones only approximately on slopes; it only bends arris normals.
  const bend = (m, k) => { if (chart.flip) return [-m[0] * k, -m[1] * k]; return ZERO; };
  const plainArris = detail < SPARE; // no ring to end the wear on, so none is painted
  const a0 = g.n, small = Math.sqrt(Math.abs(area(poly))) * 0.25;
  for (let i = 0; i < n; i++) put(P[i][0], P[i][1], -depth * Math.min(2.2, P[i][2]), bend(M[i], 0.9), 0.15, groove);
  for (let i = 0; i < n; i++) { const b = Math.min(small, bevel * P[i][2]); put(P[i][0] + M[i][0] * b, P[i][1] + M[i][1] * b, 0, plainArris ? ZERO : bend(M[i], 0.25), plainArris ? 0.12 : worn, 1); } // a bent normal here would make a cushion of the whole stone
  if (!plainArris) for (let i = 0; i < n; i++) { const b = Math.min(small * 1.6, bevel * P[i][2] + inner); put(P[i][0] + M[i][0] * b, P[i][1] + M[i][1] * b, 0, ZERO, 0, 1); }
  const c = put(cx, cy, 0, ZERO, 0, 1), F = chart.flip;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    if (plainArris) { if (F) { g.quad(a0 + i, a0 + n + i, a0 + n + j, a0 + j); g.tri(a0 + n + i, c, a0 + n + j); } else { g.quad(a0 + i, a0 + j, a0 + n + j, a0 + n + i); g.tri(a0 + n + i, a0 + n + j, c); } }
    else if (F) { g.quad(a0 + i, a0 + n + i, a0 + n + j, a0 + j); g.quad(a0 + n + i, a0 + 2 * n + i, a0 + 2 * n + j, a0 + n + j); g.tri(a0 + 2 * n + i, c, a0 + 2 * n + j); }
    else { g.quad(a0 + i, a0 + j, a0 + n + j, a0 + n + i); g.quad(a0 + n + i, a0 + n + j, a0 + 2 * n + j, a0 + 2 * n + i); g.tri(a0 + 2 * n + i, a0 + 2 * n + j, c); }
  }
  if (thick) skirtOf(g, chart, P, depth, thick, uo, vo, grain, endShade);
}
const ZERO = [0, 0];

function skirtOf(g, chart, P, top, thick, uo, vo, grain, endShade) {
  const n = P.length, F = chart.flip, A = [], B = [], C = [], D = [];
  for (let i = 0; i < n; i++) {
    const p = P[i], q = P[(i + 1) % n], yt = -top * Math.min(2.2, p[2]), yu = -top * Math.min(2.2, q[2]);
    chart.map(p[0], p[1], yt, A); chart.map(q[0], q[1], yu, B); chart.map(q[0], q[1], -thick, C); chart.map(p[0], p[1], -thick, D);
    const e1 = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], e2 = [D[0] - A[0], D[1] - A[1], D[2] - A[2]], N = cross(e1, e2), s = F ? 1 : -1;
    const l = Math.hypot(e1[0], e1[1], e1[2]), end = Math.abs(grain ? q[0] - p[0] : q[1] - p[1]) > l * 0.7, k = end ? endShade : 0.8;
    // End grain runs across the board, so its UVs turn a quarter.
    const V = (X, a, y) => g.vert(X[0], X[1], X[2], N[0] * s, N[1] * s, N[2] * s, end ? a + uo : y + uo, end ? y + vo : a + vo, y > -0.03 ? 0.6 : 0.1, k * (y > -0.03 ? 1 : 0.8));
    const a = V(A, 0, yt), b = V(B, l, yu), c = V(C, l, -thick), d = V(D, 0, -thick);
    if (F) g.quad(a, b, c, d); else g.quad(a, d, c, b);
  }
  const base = g.n;
  for (const p of P) { chart.map(p[0], p[1], -thick, A); const N = chart.normal(p[0], p[1]); g.vert(A[0], A[1], A[2], -N[0], -N[1], -N[2], (grain ? p[0] : p[1]) + uo + 3, (grain ? p[1] : p[0]) + vo, 0, 0.6); }
  for (let i = 2; i < n; i++) if (F) g.tri(base, base + i - 1, base + i); else g.tri(base, base + i, base + i - 1);
}

/** A cell the edge cuts through: flat pieces, with an arris only along its own joints. */
export function brokenCell(g, chart, pieces, poly, r, o = {}) {
  const { bevel = 0.014, depth = 0.018, grain = 1, tilt = 0.012, groove = 0.42 } = o, B = (k) => [Math.min(...poly.map((p) => p[k])), Math.max(...poly.map((p) => p[k]))], uo = uOf(g, r, ...B(grain ? 0 : 1), true), vo = vOf(g, r, ...B(grain ? 1 : 0)), tx = (r() - 0.5) * 2 * tilt, tz = (r() - 0.5) * 2 * tilt, n = poly.length, F = chart.flip;
  const put = (p, y, e, shade) => { chart.map(p[0], p[1], y, Q); const N = chart.normal(p[0], p[1]); return g.vert(Q[0], Q[1], Q[2], N[0] + tx, N[1], N[2] + tz, (grain ? p[0] : p[1]) + uo, (grain ? p[1] : p[0]) + vo, e, shade); };
  // The arris is folded inside the piece: points near a joint edge are pulled in by the bevel.
  const pull = (p) => { let x = p[0], y = p[1]; for (let i = 0; i < n; i++) { const a = poly[i], b = poly[(i + 1) % n], ex = b[0] - a[0], ey = b[1] - a[1], l = Math.hypot(ex, ey) || 1, d = (ex * (y - a[1]) - ey * (x - a[0])) / l; if (d < bevel) { x += (-ey / l) * (bevel - d); y += (ex / l) * (bevel - d); } } return [x, y]; };
  for (const pc of pieces) {
    const base = g.n;
    for (const q of pc) put(pull(q.p), 0, 0.25, 1);
    for (let i = 2; i < pc.length; i++) if (F) g.tri(base, base + i, base + i - 1); else g.tri(base, base + i - 1, base + i);
    pc.forEach((q, i) => {
      if (q.tag < 0) return;
      const w = pc[(i + 1) % pc.length], a = put(q.p, -depth, 0.1, groove), b = put(w.p, -depth, 0.1, groove), c = put(pull(w.p), 0, 0.7, 1), d = put(pull(q.p), 0, 0.7, 1);
      if (F) g.quad(a, d, c, b); else g.quad(a, b, c, d);
    });
  }
}

/** Lays every polygon of `cells` into a region of a chart, cutting the ones that cross the edge. */
export function lay(g, chart, clip, cells, r, opts, tintOf) {
  for (const c of cells) {
    const k = clip ? clip.clip(c) : 'in';
    if (k === 'out') continue;
    if (tintOf) tintOf(g, r);
    if (k === 'in') cell(g, chart, c, r, opts); else if (k.length) brokenCell(g, chart, k, c, r, opts);
  }
}

/** Unjointed surface: ice, sand, sheet metal, and the bedding under joints. Follows every facet of the floor. */
export function plain(g, chart, clip, { step = 1, y = 0, shade = 1, e = 0, grain = 1, down = false, lift = null } = {}) {
  const put = (p) => {
    const yy = lift ? lift(p[0], p[1]) : y; chart.map(p[0], p[1], yy, Q); const N = chart.normal(p[0], p[1]), s = down ? -1 : 1;
    return g.vert(Q[0], Q[1], Q[2], N[0] * s, N[1] * s, N[2] * s, grain ? p[0] : p[1], grain ? p[1] : p[0], e, shade);
  };
  const emit = (c) => { const b = g.n; for (const p of c) put(p); for (let i = 2; i < c.length; i++) if (chart.flip !== down) g.tri(b, b + i, b + i - 1); else g.tri(b, b + i - 1, b + i); };
  if (chart.kind === 'pipe') {
    for (let i = 1; i < chart.fr.length; i++) for (let k = 0; k < chart.seg; k++) { const a = (k / chart.seg - 0.5) * chart.W, b = ((k + 1) / chart.seg - 0.5) * chart.W, v0 = chart.fr[i - 1].len + 1e-6, v1 = chart.fr[i].len - 1e-6; emit([[a, v0], [b, v0], [b, v1], [a, v1]]); }
    return;
  }
  if (chart.flat && !lift) { for (const { t } of clip.tris) emit(t); return; }
  const [x0, y0, x1, y1] = clip.box, xs = [], ys = [];
  const steps = (lo, hi, st, arr) => { const n = Math.max(1, Math.ceil((hi - lo) / st)); for (let i = 0; i <= n; i++) arr.push(lo + ((hi - lo) * i) / n); };
  if (chart.kind === 'field') { const [nx, nz] = chart.seg, [w, d] = chart.size; for (let i = 0; i <= nx; i++) xs.push(-w / 2 + (w * i) / nx); for (let j = 0; j <= nz; j++) ys.push(-d / 2 + (d * j) / nz); }
  else { steps(x0, x1, step, xs); if (chart.kind === 'track') { ys.push(y0); for (let i = 1; i < chart.fr.length; i++) { const a = Math.max(y0, chart.fr[i - 1].len), b = Math.min(y1, chart.fr[i].len); if (b - a > 1e-4) { const m = []; steps(a, b, Math.max(step, 0.65), m); ys.push(...m.slice(1)); } } } else steps(y0, y1, step, ys); }
  for (let j = 1; j < ys.length; j++) for (let i = 1; i < xs.length; i++) {
    // Starting at the second corner makes the fan split the cell along the same diagonal as the collision mesh.
    const c = [[xs[i], ys[j - 1]], [xs[i], ys[j]], [xs[i - 1], ys[j]], [xs[i - 1], ys[j - 1]]], k = clip.clip(c);
    if (k === 'in') emit(c); else if (k !== 'out') for (const q of k) emit(q.map((w) => w.p));
  }
}
export const bedding = (g, chart, clip, y = -0.03, shade = 0.3) => plain(g, chart, clip, { step: 0.7, y, shade });

/**
 * One block of a course: from s0 to s1 along a run, between d0 and d1 outward and y0 and y1 up.
 * faces: string of the long faces to draw: t(op) o(uter) b(ottom) i(nner).
 * Neighbouring faces share the arris strip, so it shades as a rounded edge.
 * facet: the outer face stands out this far as the three free sides of a basalt column. On a flat floor these also stand in for the run's own vertices.
 */
export function block(g, run, r, s0, s1, d0, d1, y0, y1, { bevel = 0.016, chip = 0.18, faces = 'tob', step = 0.5, ends = true, worn = 0.85, bulge = 0, detail = 1, foot = 0.82, groove = 0.42, rough = 0, facet = 0, flat = false } = {}) {
  const b0 = Math.min(bevel, (y1 - y0) * 0.3, (d1 - d0) * 0.3, (s1 - s0) * 0.25), e = 1e-4;
  const m0 = s0 <= e && !run.closed ? run.k0 : 0, m1 = s1 >= run.len - e && !run.closed ? run.k1 : 0;
  // Stations along the block: both arrises, the run's own vertices and wear points.
  const S = [s0 + b0, s1 - b0];
  const w = s1 - s0, f1 = facet ? s0 + w * r.range(0.2, 0.36) : 0, f2 = facet ? s1 - w * r.range(0.2, 0.36) : 0;
  if (!facet) { const n = Math.ceil(((s1 - s0) / step) * detail - 0.2); for (let i = 1; i < n; i++) S.push(s0 + ((s1 - s0) * (i + (r() - 0.5) * 0.5)) / n); }
  if (run.L.length > 2 && !(facet && flat)) for (let i = 0; i < run.L.length; i++) if (run.L[i] > s0 + b0 * 2 && run.L[i] < s1 - b0 * 2) S.push(run.L[i]);
  let bite = -1;
  if (r() < chip * detail && s1 - s0 > 0.3) { bite = r.range(s0 + 0.1, s1 - 0.1); const w = r.range(0.04, 0.09); S.push(bite - w, bite, bite + w); }
  S.sort((a, b) => a - b);
  const uo = uOf(g, r, s0, s1, false), vo = vOf(g, r, d0, d1), vs = vOf(g, r, y0, y1), split = g.split || 0, N = {}, rows = [], X = [], H = y1 - y0, D = d1 - d0;
  const lean = detail < SPARE, twin = new Set(); let was = NaN;
  const ring = (s, inset, normal, turn = 0) => {
    const f = (s - s0) / (s1 - s0), wear = (k) => b0 * (0.65 + 0.8 * noise(s * 5 + uo, k * 3.1, vo)) , big = Math.abs(s - bite) < 1e-9 ? Math.min(H * 0.4, D * 0.4, b0 * r.range(2.5, 4.5)) : 0;
    const q = facet ? facet * Math.min(1, (s - s0) / (f1 - s0), (s1 - s) / (s1 - f2)) : bulge ? bulge * (1 - Math.pow(2 * f - 1, 2) * 1.6) : 0, ru = rough ? rough * (noise(s * 2.3 + uo, y0 * 3, 1.5) - 0.5) : 0;
    const to = wear(1) + big, bo = wear(2), ti = wear(3), bi = b0, o = d1 + q + ru;
    // Points clockwise from the inner top; each long face owns two of them.
    const pts = [[d0 + ti + inset, y1 - inset], [d0 + ti + 0.06, y1 - inset], [o - to - 0.06, y1 - inset], [o - to - inset, y1 - inset], [o - inset, y1 - to - inset], [o - inset, y0 + bo + inset], [o - bo - inset, y0 + inset], [d0 + bi + inset, y0 + inset], [d0 + inset, y0 + bi + inset], [d0 + inset, y1 - ti - inset]];
    if (D < 0.2) { const m = (pts[0][0] + pts[3][0]) / 2; pts[1][0] = m; pts[2][0] = m; }
    run.dirs(Math.min(run.len, Math.max(0, s)), N); if (turn) N.o = [N.o[0] + N.t[0] * turn, N.o[1] + N.t[1] * turn, N.o[2] + N.t[2] * turn];
    const row = g.n; if (s === was) twin.add(rows.length); was = s;
    for (let k = 0; k < 10; k++) {
      const [d, y] = pts[k], es = s + (m0 * -d) * (1 - f) - (m1 * -d) * f;
      run.point(es, d, y, X);
      const top = k < 4, out = k === 4 || k === 5, bot = k === 6 || k === 7;
      const nx = normal ? normal * N.t[0] : top ? N.n[0] : out ? N.o[0] : bot ? -N.n[0] : -N.o[0], ny = normal ? normal * N.t[1] : top ? N.n[1] : out ? N.o[1] : bot ? -N.n[1] : -N.o[1], nz = normal ? normal * N.t[2] : top ? N.n[2] : out ? N.o[2] : bot ? -N.n[2] : -N.o[2];
      const along = s + uo + (split && !normal && (top || bot) ? split : 0), over = top || bot ? d + vo : y + vs;
      const ed = normal ? 0.2 : lean && k < 4 ? 0.12 : k === 1 || k === 2 ? 0 : k === 3 || k === 4 ? worn : k === 0 || k === 9 ? worn * 0.7 : 0.35;
      const sh = normal ? groove : k === 5 || k === 8 ? foot : bot ? foot * 0.75 : 1;
      g.vert(X[0], X[1], X[2], nx, ny, nz, along, over, ed, sh);
    }
    rows.push(row);
  };
  ring(s0, b0 * 0.8, -1);
  if (!facet) for (const s of S) ring(s, 0, 0);
  else { // the arrises between the sides are sharp, so each has two rings, one for either side's normal
    S.push(f1, f2); S.sort((a, b) => a - b); const k1 = -facet / (f1 - s0), k2 = facet / (s1 - f2);
    for (const s of S) { ring(s, 0, 0, s <= f1 ? k1 : s > f2 ? k2 : 0); if (s === f1) ring(s, 0, 0, 0); if (s === f2) { ring(s, 0, 0, k2); } }
  }
  ring(s1, b0 * 0.8, 1);
  const use = new Array(10).fill(false); // strip k joins point k to k+1
  const T = faces.includes('t'), O = faces.includes('o'), B = faces.includes('b'), I = faces.includes('i');
  if (T) use[0] = use[1] = use[2] = true; if (O) use[4] = true; if (B) use[6] = true; if (I) use[8] = true;
  if (T || O) use[3] = true; if (O || B) use[5] = true; if (I && B) use[7] = true; if (T || I) use[9] = true;
  for (let j = 1; j < rows.length; j++) for (let k = 0; k < 10; k++) if (use[k] && !twin.has(j)) {
    if (lean && (k === 1 || k === 2)) continue; // the top in one strip
    const a = rows[j - 1], c = rows[j], k2 = lean && k === 0 ? 3 : (k + 1) % 10; g.quad(a + k, c + k, c + k2, a + k2); }
  if (ends) {
    const a = rows[0], c = rows[rows.length - 1];
    for (let k = 2; k < 10; k++) { g.tri(a, a + k - 1, a + k); g.tri(c, c + k, c + k - 1); }
  }
}

/** Cuts a run into block lengths. Joints of neighbouring courses are kept apart by `shift`. */
export function lengths(run, r, lo, hi, shift = 0) {
  const n = Math.max(1, Math.round(run.len / ((lo + hi) / 2))), base = run.len / n, S = [0];
  for (let i = 1; i < n; i++) S.push(base * (i + shift * (i % 2 ? 1 : -1) * 0 + (shift - 0.0) * 0.5 + (r() - 0.5) * ((hi - lo) / (hi + lo)) * 0.8));
  if (shift && n === 1 && run.len > hi * 0.8) S.push(run.len * (0.5 + (r() - 0.5) * 0.3));
  S.push(run.len);
  return S;
}
