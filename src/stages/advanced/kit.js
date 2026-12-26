// Small geometry helpers for the advanced track. They only produce plain stage
// definition objects (see docs/DESIGN.md section 5); nothing here runs in play.
const DEG = Math.PI / 180;
export const TAU = Math.PI * 2;
export const decor = { kind: 'decor' };

export const lerp = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
export const add = (a, b) => a.map((v, i) => v + b[i]);
export const flat = (a, b) => Math.hypot(b[0] - a[0], b[2] - a[2]);
/** Stage yaw (degrees, 0 = -Z, positive left) that looks from a to b. */
export const yawTo = (a, b) => Math.atan2(a[0] - b[0], a[2] - b[2]) / DEG;
/** Point at angle `deg` (0 = +X, counter-clockwise from above) on a circle. Walking that circle counter-clockwise, yaw = deg. */
export const polar = (c, r, deg, y = c[1]) => [c[0] + r * Math.cos(deg * DEG), y, c[2] - r * Math.sin(deg * DEG)];
/** A point `d` metres from a towards b, horizontally, with the height interpolated. */
export const toward = (a, b, d) => lerp(a, b, d / flat(a, b));

/** Repeatable noise in 0..1, so a stage has the same broken edges every time it loads. */
export function random(seed) {
  let a = (seed * 2654435761) >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/**
 * Slab torn along both long sides, straight at its ends so that neighbours butt cleanly.
 * Runs along Z, centred on the origin. The bites only go inwards: width w is the most it can be.
 */
export function torn(w, l, seed, { thick = 0.9, bite = 0.3, step = 1.3, ...rest } = {}) {
  const R = random(seed), n = Math.max(2, Math.round(l / step)), left = [], right = [];
  for (let i = 0; i <= n; i++) {
    const end = i === 0 || i === n, z = -l / 2 + (l * i) / n + (end ? 0 : (R() - 0.5) * step * 0.5);
    right.push([w / 2 - (end ? 0 : R() * bite), z]);
    left.push([-w / 2 + (end ? 0 : R() * bite), z]);
  }
  return { shape: 'poly', outline: [...right, ...left.reverse()], thick, ...rest };
}

/** Straight slab or ramp between two points on the floor line. */
export const link = (a, b, width, opts = {}) => ({ shape: 'track', points: [a, b], smooth: false, width, thick: 0.7, ...opts });

/** Where a straight road of this width leaves a round landing, so that its corners stay on the disc. */
export const rim = (r, width) => Math.sqrt(r * r - (width * width) / 4) - 0.02;
/** Roads that run onto a round landing lie this much lower, so the overlap does not flicker. Do not raise it: at speed a lip of 0.006 lifts the ball by 0.012, one of 0.01 throws it 0.2 up. */
export const SUNK = 0.006;
/** Road between two round landings (centres a, b). */
export const span = (a, ra, b, rb, width, opts) => {
  const p = toward(a, b, rim(ra, width)), q = toward(b, a, rim(rb, width));
  return link([p[0], a[1] - SUNK, p[2]], [q[0], b[1] - SUNK, q[2]], width, opts);
};

/** Rock hanging under a floor: a stack of tapering drums, broken off at the bottom. `top` sits inside the floor slab. */
export function crag(top, r, h, seed, mat = 'sandstone', sides = 9) {
  const R = random(seed), n = 3, out = [];
  let y = top[1], q = r, x = top[0], z = top[2];
  for (let i = 0; i < n; i++) {
    const dh = (h * [0.24, 0.36, 0.4][i]), low = q * (0.66 + R() * 0.16);
    out.push({ shape: 'post', r: low, r2: q, h: dh, seg: sides, pos: [x, y - dh, z], rot: [0, R() * 40, 0], mat, kind: 'decor' });
    y -= dh - 0.02; q = low * (i ? 0.62 : 0.9); x += (R() - 0.5) * r * 0.16; z += (R() - 0.5) * r * 0.16;
  }
  return out;
}

/** Bent bar through several points (ribs, arches, cables), tapering from r0 to r1. */
export function limb(points, r0, r1, mat, opts = {}) {
  return points.slice(1).map((b, i) => {
    const a = points[i], d = b.map((v, k) => v - a[k]), l = Math.hypot(...d), n = points.length - 1;
    return {
      shape: 'post', seg: 8, r: r0 + (r1 - r0) * (i / n), r2: r0 + (r1 - r0) * ((i + 1) / n), h: l + Math.min(r0, r1) * 0.35, pos: a,
      rot: [Math.acos(Math.max(-1, Math.min(1, d[1] / l))) / DEG, Math.atan2(d[0], d[2]) / DEG, 0], mat, kind: 'decor', ...opts,
    };
  });
}

/**
 * Curved baulk sawn from one thick plank (ship's frames), or a bent iron girder. pts: [[x, y], ...] in the XY plane,
 * w: depth of the section in that plane, thick: along Z. Drawn as one piece without joints, unlike a chain of posts.
 */
export function sawn(pts, w, thick, mat = 'timber', opts = {}) {
  const side = (s) => pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [p[0] - (s * w * (b[1] - a[1])) / l / 2, -p[1] - (s * w * (b[0] - a[0])) / l / 2];
  });
  return { shape: 'poly', outline: [...side(1), ...side(-1).reverse()], thick, pos: [0, 0, thick / 2], rot: [90, 0, 0], mat, kind: 'decor', ...opts };
}

/** Smooth curve through a few points: n points, evenly spread over the spans. */
export function smooth(P, n) {
  return Array.from({ length: n }, (_, j) => {
    const f = Math.min(P.length - 1.0001, (j / (n - 1)) * (P.length - 1)), i = Math.floor(f), t = f - i, g = (q) => P[Math.max(0, Math.min(P.length - 1, q))];
    return P[0].map((_, c) => 0.5 * (2 * g(i)[c] + (g(i + 1)[c] - g(i - 1)[c]) * t + (2 * g(i - 1)[c] - 5 * g(i)[c] + 4 * g(i + 1)[c] - g(i + 2)[c]) * t * t + (3 * g(i)[c] - g(i - 1)[c] - 3 * g(i + 1)[c] + g(i + 2)[c]) * t ** 3));
  });
}

/** Slung rope through points. */
export const rope = (points, d = 0.17) => ({ shape: 'track', points, smooth: true, width: d, thick: d, mat: 'rope', kind: 'decor', ghost: true });

/** Round masonry tower hanging in the air: courses of drum from `top` down, and broken rubble under the last. */
export function tower(top, r0, r1, h, n, mat, seed) {
  const R = random(seed), dh = h / n, out = [];
  for (let i = 0; i < n; i++) out.push({ shape: 'disc', r: r0 + ((r1 - r0) * i) / Math.max(1, n - 1), h: dh + 0.02, seg: 36, pos: [top[0], top[1] - i * dh, top[2]], rot: [0, R() * 90, 0], mat, kind: 'decor' });
  return out;
}

/**
 * Wind-cut rock along a line of points: overlapping stacks of drums, each to its own height, so the face comes out fluted.
 * Drawn only: keep it out of the ball's reach and off the camera's path.
 */
export function cliff(pts, { rise, drop, r = 1.7, step = 1.7, seed = 1, mat = 'sandstone' }) {
  const R = random(seed), out = [];
  let left = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], l = flat(a, b);
    let d = left;
    for (; d < l; d += step) {
      const p = lerp(a, b, d / l), q = r * (0.72 + R() * 0.6), up = rise * (0.55 + 0.75 * R()), dn = drop * (0.6 + 0.6 * R()), x = p[0] + (R() - 0.5) * r * 0.5, z = p[2] + (R() - 0.5) * r * 0.5;
      out.push({ shape: 'post', r: q * 0.45, r2: q, h: dn, seg: 14, pos: [x, p[1] - dn, z], rot: [0, R() * 90, 0], mat, kind: 'decor', ghost: true });
      out.push({ shape: 'post', r: q, r2: q * 0.62, h: up, seg: 14, pos: [x, p[1] - 0.05, z], rot: [(R() - 0.5) * 8, R() * 90, (R() - 0.5) * 8], mat, kind: 'decor', ghost: true });
    }
    left = d - l;
  }
  return out;
}

/** Points of an arch in the XY plane: feet at ±w, crown at height h. */
export const archPoints = (w, h, foot = 0, n = 10) => Array.from({ length: n + 1 }, (_, i) => { const a = Math.PI * (i / n); return [-Math.cos(a) * w, foot + Math.sin(a) * (h - foot), 0]; });

export const circle = (x, z, r, n = 18) => Array.from({ length: n }, (_, i) => [x + Math.cos((i / n) * Math.PI * 2) * r, z + Math.sin((i / n) * Math.PI * 2) * r]);

/** Outline of a piece of a ring, between radii r0 < r1 and angles a0 < a1 (degrees, counter-clockwise from +X). */
export function sector(r0, r1, a0, a1, step = 5) {
  const n = Math.max(2, Math.ceil((a1 - a0) / step)), p = (r, a) => [r * Math.cos(a * DEG), -r * Math.sin(a * DEG)], out = [];
  for (let i = 0; i <= n; i++) out.push(p(r1, a0 + ((a1 - a0) * i) / n));
  for (let i = n; i >= 0; i--) out.push(p(r0, a0 + ((a1 - a0) * i) / n));
  return out;
}

/** Points along a smooth curve, evenly spaced by arc length: [{p, yaw, d}]. */
export function along(fn, len, n) {
  const S = 400, c = [0], P = [fn(0)];
  for (let i = 1; i <= S; i++) { P.push(fn(i / S)); c.push(c[i - 1] + Math.hypot(...P[i].map((v, k) => v - P[i - 1][k]))); }
  const total = c[S], at = (d) => { let j = 1; while (j < S && c[j] < d) j++; return lerp(P[j - 1], P[j], (d - c[j - 1]) / (c[j] - c[j - 1] || 1)); };
  const m = n ?? Math.round(total / len);
  return Array.from({ length: m + 1 }, (_, i) => { const d = (total * i) / m, a = at(Math.max(0, d - 0.05)), b = at(Math.min(total, d + 0.05)); return { p: at(d), yaw: yawTo(a, b), d }; });
}

/** A long feather trail that follows several points, 0.7 above the floor line. */
export function trail(points, n) {
  const c = [0];
  for (let i = 1; i < points.length; i++) c.push(c[i - 1] + Math.hypot(...points[i].map((v, k) => v - points[i - 1][k])));
  const L = c[c.length - 1];
  return Array.from({ length: n }, (_, i) => {
    const d = n > 1 ? (L * i) / (n - 1) : 0;
    let j = 1; while (j < c.length - 1 && c[j] < d) j++;
    const p = lerp(points[j - 1], points[j], (d - c[j - 1]) / (c[j] - c[j - 1] || 1));
    return { at: [p[0], p[1] + 0.7, p[2]] };
  });
}

/** Moves a finished stage so that its route is centred on the world origin, which is where the scenery leaves room. */
export function centred(def) {
  const xs = [def.start.pos, ...def.route].map((p) => p[0]), zs = [def.start.pos, ...def.route].map((p) => p[2]);
  const o = [-(Math.min(...xs) + Math.max(...xs)) / 2, 0, -(Math.min(...zs) + Math.max(...zs)) / 2], mv = (p) => add(p, o);
  return {
    ...def,
    parts: [{ group: def.parts, pos: o }],
    start: { ...def.start, pos: mv(def.start.pos) },
    route: def.route.map(mv),
    goals: def.goals.map((g) => (g.on ? g : { ...g, pos: mv(g.pos) })),
    zones: (def.zones ?? []).map((z) => ({ ...z, pos: mv(z.pos) })),
    feathers: def.feathers.flat(9).map((f) => {
      if (f.on) return f;
      if (f.at) return { ...f, at: mv(f.at) };
      if (f.bunch) return { ...f, bunch: mv(f.bunch) };
      if (f.line) return { ...f, line: f.line.map(mv) };
      return { ...f, ring: { ...f.ring, c: mv(f.ring.c) } };
    }),
  };
}

/** Someone walking along the course, laying it as they go: `at` is where they stand, `yaw` where they look. on(d, side, up) looks ahead without walking. */
export function walker(at, yaw = 0) {
  const w = {
    at, yaw, fwd: () => [-Math.sin(w.yaw * DEG), 0, -Math.cos(w.yaw * DEG)], right: () => [Math.cos(w.yaw * DEG), 0, -Math.sin(w.yaw * DEG)],
    on: (d, side = 0, up = 0) => { const f = w.fwd(), r = w.right(); return [w.at[0] + f[0] * d + r[0] * side, w.at[1] + up, w.at[2] + f[2] * d + r[2] * side]; },
    go: (d, side = 0, up = 0) => { w.at = w.on(d, side, up); return w; }, turn: (a) => { w.yaw += a; return w; }, copy: () => walker(w.at, w.yaw),
  };
  return w;
}

/** centred() for a stage with a gale gate: the way to that gate moves along with everything else. */
export function centredGale(def) {
  const out = centred(def), o = out.route[0].map((v, i) => v - def.route[0][i]);
  return { ...out, galeRoute: def.galeRoute.map((p) => add(p, o)) };
}
