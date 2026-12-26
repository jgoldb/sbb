// Low-level geometry writer for the stage picture. Everything the stage draws that does not
// move on its own is written into a handful of `Geo` buffers, one per material and region.
import { BufferGeometry, BufferAttribute, Matrix4 } from 'three';

/** Small seeded generator: the same stage must look the same on every load. */
export function rng(seed = 1) {
  let a = seed >>> 0;
  const f = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  f.range = (lo, hi) => lo + (hi - lo) * f();
  f.sign = () => (f() < 0.5 ? -1 : 1);
  f.pick = (list) => list[Math.floor(f() * list.length)];
  return f;
}
export const hashStr = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };

const hash3 = (x, y, z) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const fade = (t) => t * t * (3 - 2 * t);
/** Value noise, 0..1. */
export function noise(x, y, z) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), u = fade(x - i), v = fade(y - j), w = fade(z - k);
  const l = (a, b, t) => a + (b - a) * t;
  return l(l(l(hash3(i, j, k), hash3(i + 1, j, k), u), l(hash3(i, j + 1, k), hash3(i + 1, j + 1, k), u), v),
    l(l(hash3(i, j, k + 1), hash3(i + 1, j, k + 1), u), l(hash3(i, j + 1, k + 1), hash3(i + 1, j + 1, k + 1), u), v), w);
}
export const fbm = (x, y, z) => noise(x, y, z) * 0.55 + noise(x * 2.1 + 7, y * 2.1, z * 2.1) * 0.29 + noise(x * 4.3, y * 4.3 + 3, z * 4.3) * 0.16;

/**
 * Growable vertex buffers. `use(matrix)` sets the transform applied to everything written after
 * it, `r g b` is the tint multiplied into the material colour and `e` the wear on arrises.
 */
export class Geo {
  constructor(cap = 4096) {
    this.n = 0; this.ni = 0; this.cap = cap; this.icap = cap * 2;
    this.pos = new Float32Array(cap * 3); this.nor = new Float32Array(cap * 3); this.uv = new Float32Array(cap * 2);
    this.col = new Float32Array(cap * 3); this.edge = new Float32Array(cap); this.idx = new Uint32Array(this.icap);
    this.m = new Matrix4().elements; this.r = this.g = this.b = 1; this.e = 0;
  }
  /** Offset that puts [lo, hi] of a stone's u inside one tile of its texture (see jointless.js), or anywhere at random. */
  u0(r, lo, hi) { const T = this.fit?.[0], w = hi - lo; return T && w < T - 0.04 ? T * Math.floor(r() * 5) + 0.02 + r() * (T - 0.04 - w) - lo : r() * 13; }
  /** The same for v; where the texture has lanes (boards) the stone is centred on one. */
  v0(r, lo, hi) { const F = this.fit; return !F?.[1] ? this.u0(r, lo, hi) : (Math.floor(r() * (F[0] / F[1])) + 0.5) * F[1] + (r() - 0.5) * 0.02 - (lo + hi) / 2; }
  use(matrix) { this.m = matrix.elements; return this; }
  tint(r, g = r, b = r) { this.r = r; this.g = g; this.b = b; return this; }
  #grow() {
    this.cap *= 2;
    for (const [k, s] of [['pos', 3], ['nor', 3], ['uv', 2], ['col', 3], ['edge', 1]]) { const a = new Float32Array(this.cap * s); a.set(this[k]); this[k] = a; }
  }
  vert(x, y, z, nx, ny, nz, u, v, e = this.e, shade = 1) {
    if (this.n >= this.cap) this.#grow();
    const i = this.n++, j = i * 3, m = this.m;
    this.pos[j] = m[0] * x + m[4] * y + m[8] * z + m[12]; this.pos[j + 1] = m[1] * x + m[5] * y + m[9] * z + m[13]; this.pos[j + 2] = m[2] * x + m[6] * y + m[10] * z + m[14];
    let a = m[0] * nx + m[4] * ny + m[8] * nz, b = m[1] * nx + m[5] * ny + m[9] * nz, c = m[2] * nx + m[6] * ny + m[10] * nz;
    const l = Math.sqrt(a * a + b * b + c * c) || 1; a /= l; b /= l; c /= l;
    this.nor[j] = a; this.nor[j + 1] = b; this.nor[j + 2] = c;
    this.uv[i * 2] = u; this.uv[i * 2 + 1] = v;
    this.col[j] = this.r * shade; this.col[j + 1] = this.g * shade; this.col[j + 2] = this.b * shade;
    this.edge[i] = e;
    return i;
  }
  tri(a, b, c) {
    if (this.ni + 3 > this.icap) { this.icap *= 2; const t = new Uint32Array(this.icap); t.set(this.idx); this.idx = t; }
    this.idx[this.ni++] = a; this.idx[this.ni++] = b; this.idx[this.ni++] = c;
  }
  quad(a, b, c, d) { this.tri(a, b, c); this.tri(a, c, d); }
  /** Single flat triangle or quad with its own normal and dominant-axis UVs. */
  face(P, e = this.e, shade = 1, uo = 0, vo = 0) {
    const [a, b, c] = P;
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz);
    let first = -1;
    for (let i = 0; i < P.length; i++) {
      const p = P[i], u = ay >= ax && ay >= az ? p[0] : ax >= az ? p[2] : p[0], v = ay >= ax && ay >= az ? p[2] : p[1];
      const q = this.vert(p[0], p[1], p[2], nx, ny, nz, u + uo, v + vo, typeof e === 'number' ? e : e[i], shade);
      if (first < 0) first = q;
    }
    for (let i = 2; i < P.length; i++) this.tri(first, first + i - 1, first + i);
  }
  get tris() { return this.ni / 3; }
  build() {
    if (!this.ni) return null;
    const g = new BufferGeometry(), n = this.n;
    g.setAttribute('position', new BufferAttribute(this.pos.slice(0, n * 3), 3));
    g.setAttribute('normal', new BufferAttribute(this.nor.slice(0, n * 3), 3));
    g.setAttribute('uv', new BufferAttribute(this.uv.slice(0, n * 2), 2));
    g.setAttribute('color', new BufferAttribute(this.col.slice(0, n * 3), 3));
    g.setAttribute('edge', new BufferAttribute(this.edge.slice(0, n), 1));
    g.setIndex(new BufferAttribute(n < 65536 ? Uint16Array.from(this.idx.subarray(0, this.ni)) : this.idx.slice(0, this.ni), 1));
    g.computeBoundingSphere(); g.computeBoundingBox();
    return g;
  }
}

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unit = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** Surface of revolution about +Y. profile [[r, y], ...] written so that outside is on the right when walking it upwards. */
export function turned(g, profile, { seg = 24, at = [0, 0, 0], wobble = 0, sharp = 0.75, edge = 0, uScale = 1, shade = null } = {}) {
  const N = profile.length, en = [];
  for (let i = 0; i < N - 1; i++) { const dr = profile[i + 1][0] - profile[i][0], dy = profile[i + 1][1] - profile[i][1], l = Math.hypot(dr, dy) || 1; en.push([dy / l, -dr / l, l]); }
  let v = 0;
  const w = (th, y) => (wobble ? 1 + wobble * (noise(Math.cos(th) * 2 + 5, y * 1.7, Math.sin(th) * 2 + 5) - 0.5) * 2 : 1);
  for (let i = 0; i < N - 1; i++) {
    const a = profile[i], b = profile[i + 1], n = en[i], p = en[i - 1], q = en[i + 1];
    // Corners sharper than `sharp` keep a hard edge; softer ones share a normal.
    const na = p && p[0] * n[0] + p[1] * n[1] > sharp ? [p[0] + n[0], p[1] + n[1]] : n, nb = q && q[0] * n[0] + q[1] * n[1] > sharp ? [q[0] + n[0], q[1] + n[1]] : n;
    let base = -1;
    for (let k = 0; k <= seg; k++) {
      const th = (k / seg) * Math.PI * 2, c = Math.cos(th), s = Math.sin(th), R = Math.max(a[0], b[0], 0.02) * uScale;
      const wa = w(th % (Math.PI * 2 - 1e-6), a[1]), wb = w(th % (Math.PI * 2 - 1e-6), b[1]);
      const sa = shade ? shade(a[0], a[1]) : 1, sb = shade ? shade(b[0], b[1]) : 1;
      const o = g.vert(at[0] + a[0] * wa * c, at[1] + a[1], at[2] + a[0] * wa * s, na[0] * c, na[1], na[0] * s, th * R, v, a[2] ?? edge, sa);
      g.vert(at[0] + b[0] * wb * c, at[1] + b[1], at[2] + b[0] * wb * s, nb[0] * c, nb[1], nb[0] * s, th * R, v + n[2], b[2] ?? edge, sb);
      if (k) { if (b[0] > 1e-5) g.tri(base, base + 1, o + 1); if (a[0] > 1e-5) g.tri(base, o + 1, o); }
      base = o;
    }
    v += n[2];
  }
}

/** Tube along points [[x,y,z],...]; radius may be a function of 0..1. */
export function tube(g, pts, radius, { seg = 8, cap = true, uvV = 1, squash = 1 } = {}) {
  const N = pts.length, R = typeof radius === 'function' ? radius : () => radius;
  let nrm = null, len = 0, base = -1;
  for (let i = 0; i < N; i++) {
    const t = unit(sub(pts[Math.min(N - 1, i + 1)], pts[Math.max(0, i - 1)]));
    if (!nrm) nrm = unit(cross(t, Math.abs(t[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
    else { const d = nrm[0] * t[0] + nrm[1] * t[1] + nrm[2] * t[2]; nrm = unit([nrm[0] - t[0] * d, nrm[1] - t[1] * d, nrm[2] - t[2] * d]); }
    const bi = cross(t, nrm), r = R(i / (N - 1));
    if (i) len += Math.hypot(...sub(pts[i], pts[i - 1]));
    const row = g.n;
    for (let k = 0; k <= seg; k++) {
      const a = (k / seg) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a) * squash;
      const nx = nrm[0] * c + bi[0] * s, ny = nrm[1] * c + bi[1] * s, nz = nrm[2] * c + bi[2] * s;
      g.vert(pts[i][0] + nx * r, pts[i][1] + ny * r, pts[i][2] + nz * r, nx, ny, nz, len * uvV, (k / seg) * Math.PI * 2 * Math.max(r, 0.01));
      if (i && k) g.quad(base + k - 1, base + k, row + k, row + k - 1);
    }
    base = row;
  }
  if (cap) for (const [i, sgn] of [[0, -1], [N - 1, 1]]) {
    const t = unit(sub(pts[Math.min(N - 1, i + 1)], pts[Math.max(0, i - 1)]));
    const c = g.vert(pts[i][0], pts[i][1], pts[i][2], t[0] * sgn, t[1] * sgn, t[2] * sgn, 0, 0);
    const q = unit(cross(t, Math.abs(t[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])), b = cross(t, q), r = R(i / (N - 1));
    for (let k = 0; k <= seg; k++) {
      const a = (k / seg) * Math.PI * 2 * sgn, x = Math.cos(a) * r, y = Math.sin(a) * r;
      g.vert(pts[i][0] + q[0] * x + b[0] * y, pts[i][1] + q[1] * x + b[1] * y, pts[i][2] + q[2] * x + b[2] * y, t[0] * sgn, t[1] * sgn, t[2] * sgn, x, y);
      if (k) g.tri(c, c + k, c + k + 1);
    }
  }
}

/** UVs run along `grain`. Box from min to max corners with a small rounded arris. Good enough for beams, straps and posts. */
export function beam(g, x0, y0, z0, x1, y1, z1, b = 0.01, grain = 'x', e = 0.8) {
  const lo = [x0, y0, z0], hi = [x1, y1, z1], RR = rng((g.n * 7919 + g.ni) | 0);
  const ga = grain === 'x' ? 0 : grain === 'y' ? 1 : 2;
  // Each face keeps its own normal at its inset corners; the strips between share them, which reads as a rounded edge.
  const id = {};
  for (let ax = 0; ax < 3; ax++) for (const s of [0, 1]) {
    const u = (ax + 1) % 3, v = (ax + 2) % 3, q = [], al = ga === v ? v : u, ov = ga === v ? u : v, uo = g.u0(RR, lo[al], hi[al]), vo = g.v0(RR, lo[ov], hi[ov]);
    for (const [iu, iv] of s ? [[0, 0], [1, 0], [1, 1], [0, 1]] : [[0, 0], [0, 1], [1, 1], [1, 0]]) {
      const p = [0, 0, 0], n = [0, 0, 0];
      p[ax] = s ? hi[ax] : lo[ax]; n[ax] = s ? 1 : -1;
      p[u] = iu ? hi[u] - b : lo[u] + b; p[v] = iv ? hi[v] - b : lo[v] + b;
            const k = g.vert(p[0], p[1], p[2], n[0], n[1], n[2], p[al] + uo, p[ov] + vo, e);
      q.push(k);
      const key = [0, 0, 0]; key[ax] = s; key[u] = iu; key[v] = iv; id[ax + ':' + key.join('')] = k;
    }
    g.quad(...q);
  }
  for (let ax = 0; ax < 3; ax++) { // twelve bevels: edges parallel to ax
    const u = (ax + 1) % 3, v = (ax + 2) % 3;
    for (const iu of [0, 1]) for (const iv of [0, 1]) {
      const K = (face, end) => { const key = [0, 0, 0]; key[ax] = end; key[u] = iu; key[v] = iv; return id[face + ':' + key.join('')]; };
      const a = K(u, 0), a2 = K(u, 1), c = K(v, 0), c2 = K(v, 1);
      if (iu ^ iv) g.quad(a, a2, c2, c); else g.quad(a, c, c2, a2);
    }
  }
  for (const sx of [0, 1]) for (const sy of [0, 1]) for (const sz of [0, 1]) {
    const k = `${sx}${sy}${sz}`, a = id['0:' + k], bb = id['1:' + k], c = id['2:' + k];
    if ((sx + sy + sz) % 2) g.tri(a, bb, c); else g.tri(a, c, bb);
  }
}

/**
 * Convex lump of broken stone: a box cut by random planes. `faces` are polygons, so every break is a
 * true flat fracture and keeps a crisp arris (an inset ring carries the wear).
 */
export function fracture(r, sx = 1, sy = 1, sz = 1, cuts = 6) {
  let F = [];
  const P = (x, y, z) => [x * sx, y * sy, z * sz];
  const q = (...c) => F.push(c.map((k) => P(k & 1 ? 0.5 : -0.5, k & 2 ? 0.5 : -0.5, k & 4 ? 0.5 : -0.5)));
  q(0, 2, 3, 1); q(4, 5, 7, 6); q(0, 1, 5, 4); q(2, 6, 7, 3); q(0, 4, 6, 2); q(1, 3, 7, 5);
  for (let c = 0; c < cuts; c++) {
    const n = unit([r() * 2 - 1, r() * 2 - 1, r() * 2 - 1]);
    const reach = (Math.abs(n[0]) * sx + Math.abs(n[1]) * sy + Math.abs(n[2]) * sz) / 2, d = reach * r.range(0.5, 0.86);
    const D = (p) => p[0] * n[0] + p[1] * n[1] + p[2] * n[2] - d;
    const G = [], cap = [];
    for (const f of F) {
      const o = [];
      for (let i = 0; i < f.length; i++) {
        const a = f[i], b = f[(i + 1) % f.length], da = D(a), db = D(b);
        if (da <= 0) o.push(a);
        if (da < 0 !== db < 0 && da !== db) { const t = da / (da - db), x = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; o.push(x); cap.push(x); }
      }
      if (o.length > 2) G.push(o);
    }
    if (cap.length > 2) {
      const m = cap.reduce((s, p) => [s[0] + p[0] / cap.length, s[1] + p[1] / cap.length, s[2] + p[2] / cap.length], [0, 0, 0]);
      const u = unit(cross(n, Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])), v = cross(n, u);
      const ang = (p) => { const e = sub(p, m); return Math.atan2(e[0] * v[0] + e[1] * v[1] + e[2] * v[2], e[0] * u[0] + e[1] * u[1] + e[2] * u[2]); };
      cap.sort((a, b) => ang(a) - ang(b));
      const o = cap.filter((p, i) => { const z = cap[(i + 1) % cap.length]; return Math.hypot(p[0] - z[0], p[1] - z[1], p[2] - z[2]) > 1e-4; });
      if (o.length > 2) G.push(o);
    }
    F = G;
  }
  return F;
}

/** Writes a `fracture` lump, moved by matrix-free offset/basis (columns X, Y, Z). */
export function writeLump(g, F, at, X, Y, Z, scale, shade = 1, soft = 0.13) {
  const T = (p) => [at[0] + (X[0] * p[0] + Y[0] * p[1] + Z[0] * p[2]) * scale, at[1] + (X[1] * p[0] + Y[1] * p[1] + Z[1] * p[2]) * scale, at[2] + (X[2] * p[0] + Y[2] * p[1] + Z[2] * p[2]) * scale];
  const uo = noise(at[0] * 5, at[1] * 5, at[2] * 5) * 11; // lumps are small, so a tile border hardly ever lands on one
  for (const f of F) {
    const w = f.map(T), c = w.reduce((s, p) => [s[0] + p[0] / w.length, s[1] + p[1] / w.length, s[2] + p[2] / w.length], [0, 0, 0]);
    const n = cross(sub(w[1], w[0]), sub(w[2], w[0])), ax = Math.abs(n[0]), ay = Math.abs(n[1]), az = Math.abs(n[2]);
    const U = (p) => (ay >= ax && ay >= az ? [p[0], p[2]] : ax >= az ? [p[2], p[1]] : [p[0], p[1]]);
    const V = (p, e) => { const t = U(p); return g.vert(p[0], p[1], p[2], n[0], n[1], n[2], t[0] + uo, t[1] + uo * 2.3, e, shade); };
    const L = w.length, a = g.n;
    for (const p of w) V(p, 1);
    for (const p of w) V([p[0] + (c[0] - p[0]) * soft, p[1] + (c[1] - p[1]) * soft, p[2] + (c[2] - p[2]) * soft], 0);
    for (let i = 0; i < L; i++) { const j = (i + 1) % L; g.quad(a + i, a + j, a + L + j, a + L + i); }
    for (let i = 2; i < L; i++) g.tri(a + L, a + L + i - 1, a + L + i);
  }
}

/** Random orthonormal basis as three columns. */
export function basis(r) {
  const y = unit([r() * 2 - 1, r() * 2 - 1, r() * 2 - 1]), x = unit(cross(y, [r() * 2 - 1, r() * 2 - 1, r() * 2 - 1]));
  return [x, y, cross(x, y)];
}
