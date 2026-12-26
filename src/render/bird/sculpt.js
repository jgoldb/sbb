// The body under the feathers: a signed distance field in the standing pose, wrapped by a
// (ring, angle) grid that runs from the bill to the tail. The grid gives the skin mesh, the
// rows the contour feathers are laid along, and the bone weights.
//
// Bird space: origin = centre of the glass ball, +Y up, the bird faces -Z, its right is +X.
// In this file a point is often written (f, y): f = forward = -z.
import { CatmullRomCurve3, Vector3 } from 'three';

const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };

/** Ellipsoid tilted in the sagittal plane; `tilt` lowers its rear end. */
function ellipsoid(px, py, pz, e) {
  const x = px - (e.x ?? 0), dy = py - e.y, df = -pz - e.f;
  const c = Math.cos(e.tilt ?? 0), s = Math.sin(e.tilt ?? 0);
  const f = df * c + dy * s, y = -df * s + dy * c;
  const a = x / e.r[0], b = y / e.r[1], g = f / e.r[2];
  const k0 = Math.hypot(a, b, g), k1 = Math.hypot(a / e.r[0], b / e.r[1], g / e.r[2]);
  return k1 < 1e-9 ? -Math.min(...e.r) : k0 * (k0 - 1) / k1;
}
function cone(px, py, pz, c) {
  const ax = c.x ?? 0, bx = c.x2 ?? ax, ay = c.a[1], by = c.b[1], az = -c.a[0], bz = -c.b[0];
  const dx = bx - ax, dy = by - ay, dz = bz - az;
  const h = Math.min(1, Math.max(0, ((px - ax) * dx + (py - ay) * dy + (pz - az) * dz) / (dx * dx + dy * dy + dz * dz)));
  return Math.hypot(px - ax - dx * h, py - ay - dy * h, pz - az - dz * h) - (c.r[0] + (c.r[1] - c.r[0]) * h);
}

export function makeField(shape) {
  const E = shape.ellipsoids, C = shape.cones, k = shape.k ?? 0.03;
  return (x, y, z) => {
    const ax = Math.abs(x);
    let d = 1e9;
    for (const e of E) d = smin(d, ellipsoid(ax, y, z, e), e.k ?? k);
    for (const c of C) d = smin(d, cone(ax, y, z, c), c.k ?? k);
    return d;
  };
}

export function gradient(field, x, y, z, out) {
  const h = 0.0012;
  return out.set(field(x + h, y, z) - field(x - h, y, z), field(x, y + h, z) - field(x, y - h, z), field(x, y, z + h) - field(x, y, z - h)).normalize();
}

/** Ambient occlusion from the field itself: how fast free space opens up along the normal. */
export function occlusion(field, p, n) {
  let o = 0, w = 1;
  for (let i = 1; i <= 4; i++) { const h = 0.012 * i; o += w * Math.max(0, h - field(p.x + n.x * h, p.y + n.y * h, p.z + n.z * h)); w *= 0.7; }
  return Math.max(0.15, 1 - 11 * o);
}

export class Sculpt {
  constructor(shape) {
    this.shape = shape;
    this.field = makeField(shape);
    this.spine = new CatmullRomCurve3(shape.spine.map(([f, y]) => new Vector3(0, y, -f)), false, 'centripetal');
    this.spine.arcLengthDivisions = 400;
    this.length = this.spine.getLength();
    this._c = new Vector3(); this._t = new Vector3(); this._d = new Vector3();
    this._frames(); this._table();
  }
  /** Spine points and tangents by arc length, sampled once: the curve's own lookup is slow. */
  _frames() {
    const N = this.FN = 400, F = this.F = new Float32Array((N + 1) * 4), p = this._c, t = this._t;
    for (let i = 0; i <= N; i++) { const u = Math.min(0.9999, Math.max(0.0001, i / N)); this.spine.getPointAt(u, p); this.spine.getTangentAt(u, t); F.set([p.y, p.z, t.y, t.z], i * 4); }
    // Turn the slices gradually: square to a tight bend they would cross each other under the chin, and the
    // surface would run backwards there. Averaging the direction over a third of the body keeps them apart.
    const G = F.slice(), H = Math.round(N * 0.17);
    for (let i = 0; i <= N; i++) {
      let y = 0, z = 0;
      for (let k = -H; k <= H; k++) { const e = Math.min(N, Math.max(0, i + k)) * 4, w = H + 1 - Math.abs(k); y += G[e + 2] * w; z += G[e + 3] * w; }
      const l = Math.hypot(y, z); F[i * 4 + 2] = y / l; F[i * 4 + 3] = z / l;
    }
  }
  _ray(u, a) {
    const x = Math.min(0.9999, Math.max(0.0001, u)) * this.FN, i = x | 0, k = x - i, F = this.F, g = (o) => F[i * 4 + o] + (F[i * 4 + 4 + o] - F[i * 4 + o]) * k, ca = Math.cos(a);
    this._c.set(0, g(0), g(1)); this._d.set(Math.sin(a), g(3) * ca, -g(2) * ca);          // dorsal direction = tangent turned a quarter in the sagittal plane
  }
  _table() {
    // Distances from spine to surface on a coarse grid; at() only has to polish them.
    const U = this.TU = 110, A = this.TA = 48, T = this.T = new Float32Array((U + 1) * (A + 1)), c = this._c, d = this._d, f = this.field;
    for (let i = 0; i <= U; i++) for (let j = 0; j <= A; j++) {
      this._ray(i / U, Math.PI * j / A);                                                    // the bird is symmetrical: half the turn is enough
      // The field overestimates depth inside flat ellipsoids, so walk out carefully and then bisect.
      let r = 0, lo = 0;
      for (let n = 0; n < 60; n++) { const e = f(d.x * r, c.y + d.y * r, c.z + d.z * r); if (e > 0) break; lo = r; r += Math.max(0.0008, -e * 0.55); }
      for (let n = 0; n < 8; n++) { const m = (lo + r) / 2; if (f(d.x * m, c.y + d.y * m, c.z + d.z * m) > 0) r = m; else lo = m; }
      T[i * (A + 1) + j] = r;
    }
  }
  /** Surface point for u (0 bill .. 1 tail) and angle a (0 = top, +-PI = below, positive to the bird's right). */
  at(u, a, out) {
    this._ray(u, a);
    const c = this._c, d = this._d, f = this.field, A = this.TA, T = this.T;
    let w = Math.abs(a - Math.PI * 2 * Math.round(a / (Math.PI * 2))) / Math.PI * A, v = Math.min(1, Math.max(0, u)) * this.TU;
    const i = Math.min(this.TU - 1, v | 0), j = Math.min(A - 1, w | 0); v -= i; w -= j;
    const k = i * (A + 1) + j;
    let r = (T[k] * (1 - w) + T[k + 1] * w) * (1 - v) + (T[k + A + 1] * (1 - w) + T[k + A + 2] * w) * v;
    for (let n = 0; n < 2; n++) {
      const e = f(d.x * r, c.y + d.y * r, c.z + d.z * r), g = (f(d.x * (r + 0.002), c.y + d.y * (r + 0.002), c.z + d.z * (r + 0.002)) - e) / 0.002;
      if (g > 0.15) r -= Math.min(0.01, Math.max(-0.01, e / g));
    }
    return out.set(d.x * r, c.y + d.y * r, c.z + d.z * r);
  }
  /** Ray against the body from outside; returns distance or -1. */
  cast(o, d, max = 0.4) {
    let t = 0;
    for (let i = 0; i < 90 && t < max; i++) { const e = this.field(o.x + d.x * t, o.y + d.y * t, o.z + d.z * t); if (e < 0.0004) return t; t += e * 0.8; }
    return -1;
  }
}

// ---- species shapes -------------------------------------------------------------------------
// Everything in ball units (ball radius 0.5). Real proportions scaled so the kingfisher is 0.6 long.
const kingfisher = {
  k: 0.036,
  ellipsoids: [
    { f: -0.040, y: -0.292, r: [0.085, 0.083, 0.130], tilt: 0.78 },              // trunk
    { f: 0.036, y: -0.244, r: [0.083, 0.082, 0.080], tilt: 0.5 },                // breast
    { f: -0.018, y: -0.338, r: [0.068, 0.054, 0.076], tilt: 0.3 },               // belly
    { f: -0.012, y: -0.214, r: [0.070, 0.058, 0.090], tilt: 0.80, k: 0.05 },     // mantle: no notch between nape and back
    { f: 0.086, y: -0.103, r: [0.0625, 0.0545, 0.081], tilt: 0.08, k: 0.05 },    // skull
    { f: 0.044, y: -0.106, r: [0.060, 0.057, 0.066], tilt: 0.7, k: 0.05 },       // shaggy nape
    { x: 0.022, f: 0.094, y: -0.116, r: [0.038, 0.031, 0.054], k: 0.03 },        // cheeks
    { x: 0.036, f: -0.012, y: -0.374, r: [0.030, 0.036, 0.034] },                // feathered thighs
  ],
  cones: [
    { a: [0.024, -0.208], b: [0.060, -0.140], r: [0.078, 0.064], k: 0.05 },      // neck
    { a: [0.128, -0.101], b: [0.170, -0.107], r: [0.036, 0.0090], k: 0.030 },    // forehead into bill
    { a: [-0.085, -0.332], b: [-0.158, -0.394], r: [0.058, 0.022], k: 0.05 },    // rump
  ],
  spine: [[0.173, -0.107], [0.135, -0.104], [0.092, -0.114], [0.054, -0.150], [0.024, -0.202], [-0.008, -0.252], [-0.052, -0.300], [-0.105, -0.350], [-0.166, -0.400]],
  pivots: { body: [-0.02, -0.330], neck: [0.036, -0.190], head: [0.060, -0.128], tail: [-0.140, -0.376], hip: [0.034, 0.002, -0.362], jaw: [0.120, -0.111] },
  neckU: [0.20, 0.33, 0.47], tailU: 0.93,
  head: { f: 0.090, y: -0.101 }, eye: { f: 0.126, y: -0.0905, r: 0.0142 },
  bill: { kind: 'dagger', f: 0.158, y: -0.1065, len: 0.150, h: 0.0350, w: 0.0290, droop: -0.03 },
  wing: { at: [0.415, 1.12], hum: 0.066, fore: 0.082, hand: 0.046, prim: 0.196, sec: 0.118 },
  tail: { len: 0.082, w: 0.024, n: 12 }, leg: { tibia: 0.052, tarsus: 0.052, foot: 1 },
};
const robin = {
  k: 0.036,
  ellipsoids: [
    { f: -0.030, y: -0.262, r: [0.086, 0.084, 0.118], tilt: 0.55 },
    { f: 0.036, y: -0.222, r: [0.082, 0.082, 0.080], tilt: 0.4 },
    { f: -0.012, y: -0.306, r: [0.070, 0.058, 0.080], tilt: 0.2 },
    { f: 0.078, y: -0.104, r: [0.0545, 0.052, 0.060], k: 0.05 },
    { f: 0.050, y: -0.112, r: [0.054, 0.054, 0.056], tilt: 0.6, k: 0.04 },
    { x: 0.034, f: -0.010, y: -0.348, r: [0.026, 0.034, 0.030] },
  ],
  cones: [
    { a: [0.030, -0.200], b: [0.062, -0.130], r: [0.072, 0.058], k: 0.05 },
    { a: [0.108, -0.106], b: [0.142, -0.110], r: [0.030, 0.0095], k: 0.03 },
    { a: [-0.085, -0.292], b: [-0.150, -0.330], r: [0.054, 0.020], k: 0.05 },
  ],
  spine: [[0.1505, -0.1103], [0.112, -0.107], [0.078, -0.116], [0.050, -0.150], [0.026, -0.196], [-0.006, -0.238], [-0.050, -0.270], [-0.100, -0.302], [-0.156, -0.334]],
  pivots: { body: [-0.02, -0.305], neck: [0.036, -0.180], head: [0.056, -0.126], tail: [-0.135, -0.322], hip: [0.034, 0.004, -0.336], jaw: [0.100, -0.110] },
  neckU: [0.20, 0.34, 0.48], tailU: 0.93,
  head: { f: 0.080, y: -0.104 }, eye: { f: 0.106, y: -0.097, r: 0.0142 },
  bill: { kind: 'fine', f: 0.140, y: -0.1095, len: 0.058, h: 0.0160, w: 0.0150, droop: -0.05 },
  wing: { at: [0.415, 1.12], hum: 0.064, fore: 0.076, hand: 0.044, prim: 0.176, sec: 0.112 },
  tail: { len: 0.135, w: 0.024, n: 12 }, leg: { tibia: 0.062, tarsus: 0.080, foot: 0.86 },
};
const goldfinch = {
  ...robin,
  ellipsoids: [
    { f: -0.030, y: -0.270, r: [0.078, 0.075, 0.118], tilt: 0.6 },
    { f: 0.030, y: -0.232, r: [0.075, 0.075, 0.076], tilt: 0.45 },
    { f: -0.014, y: -0.312, r: [0.062, 0.052, 0.076], tilt: 0.25 },
    { f: 0.074, y: -0.114, r: [0.0525, 0.050, 0.058], k: 0.05 },
    { f: 0.046, y: -0.122, r: [0.051, 0.051, 0.055], tilt: 0.6, k: 0.04 },
    { x: 0.032, f: -0.010, y: -0.350, r: [0.024, 0.032, 0.030] },
  ],
  cones: [
    { a: [0.026, -0.206], b: [0.058, -0.138], r: [0.066, 0.055], k: 0.05 },
    { a: [0.102, -0.116], b: [0.136, -0.121], r: [0.030, 0.0145], k: 0.03 },
    { a: [-0.085, -0.302], b: [-0.150, -0.342], r: [0.050, 0.020], k: 0.05 },
  ],
  spine: [[0.1495, -0.1213], [0.106, -0.117], [0.073, -0.126], [0.046, -0.158], [0.022, -0.204], [-0.008, -0.246], [-0.050, -0.280], [-0.100, -0.314], [-0.156, -0.346]],
  pivots: { body: [-0.02, -0.312], neck: [0.032, -0.188], head: [0.052, -0.136], tail: [-0.135, -0.334], hip: [0.032, 0.004, -0.342], jaw: [0.096, -0.121] },
  head: { f: 0.076, y: -0.114 }, eye: { f: 0.101, y: -0.108, r: 0.0112 },
  bill: { kind: 'cone', f: 0.134, y: -0.1205, len: 0.064, h: 0.0310, w: 0.0275, droop: -0.06 },
  wing: { at: [0.415, 1.12], hum: 0.062, fore: 0.076, hand: 0.046, prim: 0.196, sec: 0.106 },
  tail: { len: 0.118, w: 0.022, n: 12 }, leg: { tibia: 0.060, tarsus: 0.068, foot: 0.84 },
};
export const SHAPES = { kingfisher, robin, goldfinch };
