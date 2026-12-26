// Stage geometry. Each shape returns a Mesh { pos, nor, uv, idx, tag } in the part's
// local space. Collision and the picture are made from the same data, so what the
// player sees is what the ball touches. UVs are in metres.
import { CatmullRomCurve3, Vector3, ShapeUtils, Vector2 } from 'three';

export const TAG = { TOP: 0, SIDE: 1, WALL: 2, UNDER: 3 };

export class Mesh {
  constructor() { this.pos = []; this.nor = []; this.uv = []; this.idx = []; this.tag = []; }
  vert(p, n, u, v) { this.pos.push(p[0], p[1], p[2]); this.nor.push(n[0], n[1], n[2]); this.uv.push(u, v); return this.pos.length / 3 - 1; }
  tri(a, b, c, tag) { this.idx.push(a, b, c); this.tag.push(tag); }
  /** Flat quad a,b,c,d counter-clockwise seen from outside. */
  quad(a, b, c, d, tag, uv) {
    const n = normal(a, b, c);
    const U = uv ?? [[0, 0], [dist(a, b), 0], [dist(a, b), dist(b, c)], [0, dist(b, c)]];
    const i = this.vert(a, n, ...U[0]); this.vert(b, n, ...U[1]); this.vert(c, n, ...U[2]); this.vert(d, n, ...U[3]);
    this.tri(i, i + 1, i + 2, tag); this.tri(i, i + 2, i + 3, tag);
  }
}
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const normal = (a, b, c) => unit(cross(sub(b, a), sub(c, a)));

/** Box whose TOP face is centred on the origin. size [x, y, z]. */
export function box({ size }) {
  const [w, h, d] = size, x = w / 2, z = d / 2, m = new Mesh();
  m.quad([-x, 0, z], [x, 0, z], [x, 0, -z], [-x, 0, -z], TAG.TOP, [[-x, -z], [x, -z], [x, z], [-x, z]]);
  m.quad([-x, -h, -z], [x, -h, -z], [x, -h, z], [-x, -h, z], TAG.UNDER);
  m.quad([-x, -h, z], [x, -h, z], [x, 0, z], [-x, 0, z], TAG.SIDE);
  m.quad([x, -h, -z], [-x, -h, -z], [-x, 0, -z], [x, 0, -z], TAG.SIDE);
  m.quad([x, -h, z], [x, -h, -z], [x, 0, -z], [x, 0, z], TAG.SIDE);
  m.quad([-x, -h, -z], [-x, -h, z], [-x, 0, z], [-x, 0, -z], TAG.SIDE);
  return m;
}

/** Samples a path into frames {o, t, s, n, w, len}. Points: [x,y,z] or {p, w, bank}. */
export function frames({ points, width = 4, smooth = true, closed = false, step = 0.6 }) {
  const P = points.map((q) => (Array.isArray(q) ? { p: q } : q)).map((q) => ({ p: q.p, w: q.w ?? width, bank: (q.bank ?? 0) * Math.PI / 180 }));
  const out = [];
  const push = (o, t, w, bank, len) => {
    const T = unit(t);
    let s = cross(T, [0, 1, 0]);
    s = Math.hypot(...s) < 1e-4 ? [1, 0, 0] : unit(s);
    let n = cross(s, T);
    const c = Math.cos(bank), k = Math.sin(bank);
    const s2 = [s[0] * c - n[0] * k, s[1] * c - n[1] * k, s[2] * c - n[2] * k];
    n = [n[0] * c + s[0] * k, n[1] * c + s[1] * k, n[2] * c + s[2] * k];
    out.push({ o, t: T, s: s2, n, w, len, miter: 1 });
  };
  if (smooth && P.length > 2) {
    const curve = new CatmullRomCurve3(P.map((q) => new Vector3(...q.p)), closed, 'centripetal');
    const segs = closed ? P.length : P.length - 1;
    let len = 0, prev = null;
    for (let i = 0; i < segs; i++) {
      const a = P[i], b = P[(i + 1) % P.length];
      const n = Math.max(2, Math.min(48, Math.ceil(dist(a.p, b.p) / step)));
      for (let j = i ? 1 : 0; j <= n; j++) {
        const f = j / n, u = (i + f) / segs;
        const v = curve.getPoint(u), t = curve.getTangent(u);
        const o = [v.x, v.y, v.z];
        if (prev) len += dist(prev, o);
        prev = o;
        const g = f * f * (3 - 2 * f);
        push(o, [t.x, t.y, t.z], a.w + (b.w - a.w) * g, a.bank + (b.bank - a.bank) * g, len);
      }
    }
  } else {
    let len = 0;
    for (let i = 0; i < P.length; i++) {
      const a = P[i - 1] ?? (closed ? P[P.length - 1] : null), b = P[i], c = P[i + 1] ?? (closed ? P[0] : null);
      const t0 = a ? unit(sub(b.p, a.p)) : null, t1 = c ? unit(sub(c.p, b.p)) : null;
      const t = t0 && t1 ? [t0[0] + t1[0], t0[1] + t1[1], t0[2] + t1[2]] : t0 ?? t1;
      if (i) len += dist(a.p, b.p);
      push(b.p, t, b.w, b.bank, len);
      if (t0 && t1) {
        const h0 = unit([t0[0], 0, t0[2]]), h1 = unit([t1[0], 0, t1[2]]);
        const cosA = h0[0] * h1[0] + h0[2] * h1[2];
        out[out.length - 1].miter = 1 / Math.max(0.35, Math.sqrt((1 + cosA) / 2));
      }
    }
    if (closed) { len += dist(P[P.length - 1].p, P[0].p); out.push({ ...out[0], len }); }
  }
  return out;
}

/**
 * Sweeps a closed cross-section along frames. `profile(frame)` returns
 * [{s, n, tag, ns?, nn?}] counter-clockwise when looking along the path; the tag
 * belongs to the edge that leaves that point. ns/nn give a smooth normal.
 */
function sweep(fr, profile, closed) {
  const m = new Mesh();
  const at = (f, q) => [f.o[0] + f.s[0] * q.s + f.n[0] * q.n, f.o[1] + f.s[1] * q.s + f.n[1] * q.n, f.o[2] + f.s[2] * q.s + f.n[2] * q.n];
  const dir = (f, a, b) => unit([f.s[0] * a + f.n[0] * b, f.s[1] * a + f.n[1] * b, f.s[2] * a + f.n[2] * b]);
  const prof = fr.map(profile), K = prof[0].length;
  for (let k = 0; k < K; k++) {
    const k2 = (k + 1) % K, tag = prof[0][k].tag;
    let base = -1;
    for (let i = 0; i < fr.length; i++) {
      const f = fr[i], a = prof[i][k], b = prof[i][k2];
      const ds = b.s - a.s, dn = b.n - a.n, l = Math.hypot(ds, dn) || 1;
      const flat = [dn / l, -ds / l]; // outward for a counter-clockwise profile
      const soft = a.ns !== undefined && !a.rim;
      const na = soft ? dir(f, a.ns, a.nn) : dir(f, ...flat);
      const nb = soft ? dir(f, b.ns, b.nn) : dir(f, ...flat);
      const u0 = tag === TAG.TOP ? a.s : 0;
      const p = m.vert(at(f, a), na, u0, f.len);
      m.vert(at(f, b), nb, tag === TAG.TOP ? b.s : l, f.len);
      if (base >= 0) { m.tri(base, p + 1, base + 1, tag); m.tri(base, p, p + 1, tag); }
      base = p;
    }
  }
  if (!closed) {
    for (const [i, flip] of [[0, true], [fr.length - 1, false]]) {
      const f = fr[i], pr = prof[i];
      const faces = ShapeUtils.triangulateShape(pr.map((q) => new Vector2(q.s, q.n)), []);
      const n = flip ? [-f.t[0], -f.t[1], -f.t[2]] : f.t;
      const b = m.pos.length / 3;
      for (const q of pr) m.vert(at(f, q), n, q.s, q.n);
      for (const [x, y, z] of faces) {
        const nn = normal(at(f, pr[x]), at(f, pr[y]), at(f, pr[z]));
        const ok = nn[0] * n[0] + nn[1] * n[1] + nn[2] * n[2] > 0;
        if (ok) m.tri(b + x, b + y, b + z, TAG.SIDE); else m.tri(b + x, b + z, b + y, TAG.SIDE);
      }
    }
  }
  return m;
}

/** Ribbon road. walls: number | {l, r}; wallThick. The points are the middle of the top surface. */
export function track(p) {
  const { thick = 0.6, walls = 0, wallThick = 0.25, closed = false } = p;
  const hl = typeof walls === 'number' ? walls : walls.l ?? 0, hr = typeof walls === 'number' ? walls : walls.r ?? 0;
  return sweep(frames(p), (f) => {
    const w = (f.w / 2) * f.miter, wt = wallThick * f.miter, q = [];
    const xl = hl ? -w - wt : -w, xr = hr ? w + wt : w;
    // Counter-clockwise from the lower left: under, right side, (wall), top, (wall), left side.
    q.push({ s: xl, n: -thick, tag: TAG.UNDER }, { s: xr, n: -thick, tag: TAG.SIDE });
    if (hr) q.push({ s: xr, n: hr, tag: TAG.WALL }, { s: w, n: hr, tag: TAG.WALL });
    q.push({ s: w, n: 0, tag: TAG.TOP });
    if (hl) q.push({ s: -w, n: 0, tag: TAG.WALL }, { s: -w, n: hl, tag: TAG.WALL }, { s: xl, n: hl, tag: TAG.SIDE });
    else q.push({ s: xl, n: 0, tag: TAG.SIDE });
    return q;
  }, closed);
}

/** Half-pipe or tunnel. The points are the lowest line of the inside. arc in degrees, centred on the bottom. */
export function pipe(p) {
  const { radius = 3, arc = 180, thick = 0.4, closed = false, seg = 24 } = p;
  const A = Math.min(arc, 358) * Math.PI / 180;
  return sweep(frames({ ...p, width: 1 }), (f) => {
    const R = radius * (f.w ?? 1), q = [];
    for (let i = 0; i <= seg; i++) { // outside, left to right (counter-clockwise)
      const a = -A / 2 + (A * i) / seg, sx = Math.sin(a), c = -Math.cos(a);
      q.push({ s: sx * (R + thick), n: R + c * (R + thick), ns: sx, nn: c, tag: i === seg ? TAG.WALL : TAG.UNDER, rim: i === seg });
    }
    for (let i = seg; i >= 0; i--) {
      const a = -A / 2 + (A * i) / seg, sx = Math.sin(a), c = -Math.cos(a);
      q.push({ s: sx * R, n: R + c * R, ns: -sx, nn: -c, tag: i === 0 ? TAG.WALL : TAG.TOP, rim: i === 0 });
    }
    return q;
  }, closed);
}

/** Surface of revolution. profile: [[r, y], ...] of the walkable top from the centre outwards; thick goes down. */
export function lathe({ profile, thick = 0.6, seg = 64 }) {
  const m = new Mesh(), top = profile, bot = profile.map(([r, y]) => [r, y - thick]);
  const ring = (a, b, tag, smoothN) => {
    let base = -1;
    for (let i = 0; i <= seg; i++) {
      const th = (i / seg) * Math.PI * 2, c = Math.cos(th), s = Math.sin(th);
      const p = m.vert([a[0] * c, a[1], a[0] * s], [smoothN[0][0] * c, smoothN[0][1], smoothN[0][0] * s], tag === TAG.SIDE ? a[0] * th : a[0] * c, tag === TAG.SIDE ? 0 : a[0] * s);
      m.vert([b[0] * c, b[1], b[0] * s], [smoothN[1][0] * c, smoothN[1][1], smoothN[1][0] * s], tag === TAG.SIDE ? b[0] * th : b[0] * c, tag === TAG.SIDE ? Math.hypot(b[0] - a[0], b[1] - a[1]) : b[0] * s);
      if (i) {
        if (a[0] > 1e-6) m.tri(base, p, p + 1, tag);
        if (b[0] > 1e-6) m.tri(base, p + 1, base + 1, tag);
      }
      base = p;
    }
  };
  const edgeN = (a, b, up) => { const dr = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dr, dy) || 1; return up ? [-dy / l, dr / l] : [dy / l, -dr / l]; };
  const nTop = profile.map((_, i) => {
    const e = [];
    if (i) e.push(edgeN(top[i - 1], top[i], true));
    if (i < top.length - 1) e.push(edgeN(top[i], top[i + 1], true));
    if (e.length === 2 && e[0][0] * e[1][0] + e[0][1] * e[1][1] < 0.86) return e; // crease
    const s = e.reduce((q, w) => [q[0] + w[0], q[1] + w[1]], [0, 0]), l = Math.hypot(...s) || 1;
    return [[s[0] / l, s[1] / l]];
  });
  for (let i = 0; i < top.length - 1; i++) ring(top[i], top[i + 1], TAG.TOP, [nTop[i][nTop[i].length - 1], nTop[i + 1][0]]);
  for (let i = top.length - 1; i > 0; i--) { const n = edgeN(top[i - 1], top[i], false); ring(bot[i], bot[i - 1], TAG.UNDER, [n, n]); }
  const L = top.length - 1;
  ring(top[L], bot[L], TAG.SIDE, [[1, 0], [1, 0]]);
  if (top[0][0] > 1e-6) ring(bot[0], top[0], TAG.SIDE, [[-1, 0], [-1, 0]]);
  return m;
}

/** Flat disc or ring (inner > 0). Origin at the centre of the top. */
export const disc = ({ r, inner = 0, h = 0.6, seg = 64 }) => lathe({ profile: [[inner, 0], [r, 0]], thick: h, seg });

/** Heightfield over size [x, z]; fn(x, z) → y. */
export function field({ size, fn, seg = [32, 32], thick = 0.8 }) {
  const m = new Mesh(), [w, d] = size, [nx, nz] = seg;
  const P = (i, j) => { const x = -w / 2 + (w * i) / nx, z = -d / 2 + (d * j) / nz; return [x, fn(x, z), z]; };
  const e = 1e-3;
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
    const p = P(i, j);
    m.vert(p, unit([fn(p[0] - e, p[2]) - fn(p[0] + e, p[2]), 2 * e, fn(p[0], p[2] - e) - fn(p[0], p[2] + e)]), p[0], p[2]);
  }
  const W = nx + 1;
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const a = j * W + i, b = a + 1, c = a + W, q = c + 1;
    m.tri(a, c, b, TAG.TOP); m.tri(b, c, q, TAG.TOP);
  }
  let low = Infinity;
  for (let i = 1; i < m.pos.length; i += 3) low = Math.min(low, m.pos[i]);
  low -= thick;
  const D = (p) => [p[0], low, p[2]];
  const L = [];
  for (let i = 0; i < nx; i++) L.push([P(i, nz), P(i + 1, nz)]);
  for (let j = nz; j > 0; j--) L.push([P(nx, j), P(nx, j - 1)]);
  for (let i = nx; i > 0; i--) L.push([P(i, 0), P(i - 1, 0)]);
  for (let j = 0; j < nz; j++) L.push([P(0, j), P(0, j + 1)]);
  for (const [a, b] of L) m.quad(D(a), D(b), b, a, TAG.SIDE);
  m.quad([-w / 2, low, -d / 2], [w / 2, low, -d / 2], [w / 2, low, d / 2], [-w / 2, low, d / 2], TAG.UNDER);
  return m;
}

/** Flat slab from an outline [[x, z], ...] with optional holes. */
export function poly({ outline, holes = [], thick = 0.6 }) {
  const m = new Mesh();
  const area = (o) => o.reduce((s, a, i) => { const b = o[(i + 1) % o.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0) / 2;
  const O = area(outline) < 0 ? [...outline].reverse() : outline;
  const H = holes.map((h) => (area(h) > 0 ? [...h].reverse() : h));
  const V = (o) => o.map((q) => new Vector2(q[0], q[1]));
  const tris = ShapeUtils.triangulateShape(V(O), H.map(V));
  const all = [O, ...H].flat();
  const top = m.pos.length / 3;
  for (const q of all) m.vert([q[0], 0, q[1]], [0, 1, 0], q[0], q[1]);
  const bot = m.pos.length / 3;
  for (const q of all) m.vert([q[0], -thick, q[1]], [0, -1, 0], q[0], q[1]);
  for (const [a, b, c] of tris) {
    const up = (all[b][1] - all[a][1]) * (all[c][0] - all[a][0]) - (all[b][0] - all[a][0]) * (all[c][1] - all[a][1]) > 0;
    const [x, y, z] = up ? [a, b, c] : [a, c, b];
    m.tri(top + x, top + y, top + z, TAG.TOP); m.tri(bot + x, bot + z, bot + y, TAG.UNDER);
  }
  for (const o of [O, ...H]) o.forEach((a, i) => {
    const b = o[(i + 1) % o.length];
    m.quad([b[0], -thick, b[1]], [a[0], -thick, a[1]], [a[0], 0, a[1]], [b[0], 0, b[1]], TAG.SIDE);
  });
  return m;
}

/** Upright cylinder standing on the origin; use rot to lay it down. */
export function post({ r = 0.5, h = 2, r2, seg = 28 }) {
  const m = new Mesh(), q = r2 ?? r;
  let base = -1;
  for (let i = 0; i <= seg; i++) {
    const th = (i / seg) * Math.PI * 2, c = Math.cos(th), s = Math.sin(th);
    const p = m.vert([r * c, 0, r * s], unit([c, (r - q) / h, s]), r * th, 0);
    m.vert([q * c, h, q * s], unit([c, (r - q) / h, s]), r * th, h);
    if (i) { m.tri(base, base + 1, p + 1, TAG.WALL); m.tri(base, p + 1, p, TAG.WALL); }
    base = p;
  }
  for (const [y, R, up] of [[h, q, 1], [0, r, 0]]) {
    if (R < 1e-6) continue;
    const c = m.vert([0, y, 0], [0, up ? 1 : -1, 0], 0, 0);
    for (let i = 0; i <= seg; i++) {
      const th = (i / seg) * Math.PI * 2;
      const p = m.vert([R * Math.cos(th), y, R * Math.sin(th)], [0, up ? 1 : -1, 0], R * Math.cos(th), R * Math.sin(th));
      if (i) up ? m.tri(c, p, p - 1, TAG.TOP) : m.tri(c, p - 1, p, TAG.UNDER);
    }
  }
  return m;
}

/** Sphere (or part of one) centred on the origin. */
export function dome({ r = 1, seg = 32, rings = 18 }) {
  const m = new Mesh();
  for (let j = 0; j <= rings; j++) for (let i = 0; i <= seg; i++) {
    const a = (j / rings) * Math.PI, b = (i / seg) * Math.PI * 2;
    const n = [Math.sin(a) * Math.cos(b), Math.cos(a), Math.sin(a) * Math.sin(b)];
    m.vert([n[0] * r, n[1] * r, n[2] * r], n, r * b, r * a);
  }
  const W = seg + 1;
  for (let j = 0; j < rings; j++) for (let i = 0; i < seg; i++) {
    const a = j * W + i, b = a + 1, c = a + W, d = c + 1;
    if (j) m.tri(a, b, d, TAG.WALL);
    if (j < rings - 1) m.tri(a, d, c, TAG.WALL);
  }
  return m;
}

export const SHAPES = { box, track, pipe, lathe, disc, field, poly, post, dome };
