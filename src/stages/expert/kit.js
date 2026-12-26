// Small geometry helpers for the expert track. Angles are in degrees, measured like yaw:
// counter-clockwise seen from above, with 0 = east (+x) and 90 = north (-z).
import { frames } from '../../sim/shapes.js';

const RAD = Math.PI / 180;

/** Point on a circle around c = [x, y, z]. */
export const polar = (c, r, deg, y = c[1]) => [c[0] + r * Math.cos(deg * RAD), y, c[2] - r * Math.sin(deg * RAD)];

/** n + 1 points along an arc; the height runs from c[1] to y1. */
export function arc(c, r, a0, a1, n = 8, y1 = c[1]) {
  return Array.from({ length: n + 1 }, (_, i) => polar(c, r, a0 + (a1 - a0) * (i / n), c[1] + (y1 - c[1]) * (i / n)));
}

/** The point itself, whether it was written [x, y, z] or {p, w, bank}. */
export const P = (q) => (Array.isArray(q) ? q : q.p);

/** Centre line of a track, sampled from the same curve the mesh uses, so routes and feathers cannot drift off it. */
export function centre(points, spacing = 3, { smooth = true, closed = false } = {}) {
  const fr = frames({ points, smooth, closed }), out = [];
  const total = fr[fr.length - 1].len, n = Math.max(1, Math.round(total / spacing));
  for (let k = 0, i = 1; k <= n; k++) {
    const s = (total * k) / n;
    while (i < fr.length - 1 && fr[i].len < s) i++;
    const a = fr[i - 1], b = fr[i], f = Math.min(1, Math.max(0, (s - a.len) / (b.len - a.len || 1)));
    out.push(a.o.map((v, j) => v + (b.o[j] - v) * f));
  }
  return out;
}

/** Lifts floor points to where the middle of the ball (or a feather) is. */
export const lift = (points, h = 0.5) => points.map((q) => { const p = P(q); return [p[0], p[1] + h, p[2]]; });

/** Feathers along a track, keeping clear of both ends. */
export function trail(points, n, { from = 0.1, to = 0.9, ...opt } = {}) {
  const c = centre(points, 0.5, opt);
  return Array.from({ length: n }, (_, i) => {
    const p = c[Math.round((from + (to - from) * (n > 1 ? i / (n - 1) : 0.5)) * (c.length - 1))];
    return { at: [p[0], p[1] + 0.7, p[2]] };
  });
}

export const box = (x, y, z, w, d, h, mat, more = {}) => ({ shape: 'box', pos: [x, y, z], size: [w, h, d], mat, ...more });
export const disc = (x, y, z, r, h, mat, more = {}) => ({ shape: 'disc', pos: [x, y, z], r, h, mat, ...more });
export const track = (points, width, mat, more = {}) => ({ shape: 'track', points, width, mat, ...more });

/** Straight beam between two points on its top surface. */
export const beam = (a, b, width, mat, more = {}) => ({ shape: 'track', points: [a, b], width, thick: 0.5, smooth: false, mat, ...more });

/**
 * Torn rock hanging under a floor: what came up with it. The top cap is buried in the slab, so no two faces
 * share a plane. Few sides, because it broke rather than being turned.
 */
export function root(x, y, z, r, h, mat = 'basalt', yaw = 0) {
  return [
    { shape: 'post', pos: [x, y - 0.25 - h * 0.42, z], rot: [0, yaw, 0], r: r * 0.62, r2: r * 0.93, h: h * 0.42, seg: 9, mat },
    { shape: 'post', pos: [x + r * 0.1, y - 0.25 - h, z - r * 0.08], rot: [0, yaw + 17, 0], r: r * 0.08, r2: r * 0.56, h: h * 0.62, seg: 7, mat },
  ];
}

/**
 * Standing basalt: a sheaf of columns broken off at one height, its top at y. Wider than 1.4 so the view lays a broken
 * top on it. Upright boxes of basalt look like sheds; these look like a cliff.
 */
export const stack = (x, y, z, r, h, yaw = 0, more = {}) => ({ shape: 'post', pos: [x, y - h, z], rot: [0, yaw, 0], r, r2: r, h, seg: 10, mat: 'basalt', ...more });

/** Stepped keel under a narrow road, so it reads as a ridge and not as a strip of paper. */
export function keel(points, width, mat, depth = 2.4, opt = {}) {
  const at = (dy) => points.map((q) => { const p = P(q); return { p: [p[0], p[1] + dy, p[2]], w: (q.w ?? width) * (dy < -1 ? 0.34 : 0.68) }; });
  return [
    { shape: 'track', points: at(-0.45), thick: depth * 0.45, mat, ...opt },
    { shape: 'track', points: at(-0.45 - depth * 0.4), thick: depth * 0.6, mat, ...opt },
  ];
}

/**
 * Toothed wheel outline for a `poly`, first tooth pointing at angle `at`. pitch = length of one tooth on the pitch circle.
 * The gap at the foot of the teeth is wider than the ball (1.1 at a pitch of 2.7): it falls through and is never left sitting in it.
 */
export function gearOutline(teeth, pitch, at = 0, { depth = 1.1, slack = 0.14 } = {}) {
  const R = (teeth * pitch) / (2 * Math.PI), out = [], step = 360 / teeth;
  const half = step * (0.25 - slack / pitch / 2);
  for (let i = 0; i < teeth; i++) {
    const a = at + i * step;
    for (const [r, d] of [[R - depth / 2 - 0.1, -half * 1.3], [R + depth / 2, -half * 0.62], [R + depth / 2, half * 0.62], [R - depth / 2 - 0.1, half * 1.3]]) {
      const p = polar([0, 0, 0], r, a + d); out.push([p[0], p[2]]);
    }
  }
  return out;
}
export const gearRadius = (teeth, pitch) => (teeth * pitch) / (2 * Math.PI);

/** Window between two spokes: a ring sector whose sides run parallel to the spokes. */
export function gearWindow(rIn, rOut, a0, a1, spoke, n = 8) {
  const out = [];
  const side = (r) => Math.asin(Math.min(0.99, spoke / 2 / r)) / RAD;
  for (let i = 0; i <= n; i++) { const s = side(rOut), a = a0 + s + (a1 - a0 - 2 * s) * (i / n), p = polar([0, 0, 0], rOut, a); out.push([p[0], p[2]]); }
  for (let i = n; i >= 0; i--) { const s = side(rIn), a = a0 + s + (a1 - a0 - 2 * s) * (i / n), p = polar([0, 0, 0], rIn, a); out.push([p[0], p[2]]); }
  return out;
}

/** Closed circle in the plane of x and y, for platforms that ride a great wheel and stay level. */
export const wheelPath = (r, n = 48, turn = 1) => Array.from({ length: n }, (_, i) => { const a = (i / n) * 2 * Math.PI * turn; return [r * Math.sin(a), -r * Math.cos(a), 0]; });

/** Where a road of width w meets a round pad at angle a; k = further out along the same ray. */
export const dock = (c, r, a, w, k = 0) => polar(c, Math.sqrt(r * r - (w / 2) ** 2) + k, a);

/**
 * Round pad with straight bites where roads arrive, so road and pad butt exactly instead of overlapping.
 * docks: [[angle, width], ...]. `chip` breaks the rim between docks.
 */
export function pad(c, r, docks, mat, { chip = 0, thick = 0.9, n = 44, ...more } = {}) {
  const pts = [], diff = (a, b) => ((a - b + 540) % 360 + 360) % 360 - 180;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 360;
    if (docks.some(([d, w]) => Math.abs(diff(a, d)) < Math.asin(w / 2 / r) / RAD + 2)) continue;
    // Two unrelated sines are noise enough for a broken edge, and the same on every load.
    const q = r - chip * (0.5 + 0.5 * Math.sin(i * 2.4 + c[0]) * Math.sin(i * 1.13 + c[2]));
    pts.push([a, q]);
  }
  for (const [d, w] of docks) { const h = Math.asin(w / 2 / r) / RAD; pts.push([(d - h + 360) % 360, r], [(d + h + 360) % 360, r]); }
  pts.sort((p, q) => p[0] - q[0]);
  return { shape: 'poly', pos: [...c], outline: pts.map(([a, q]) => { const p = polar([0, 0, 0], q, a); return [p[0], p[2]]; }), thick, mat, ...more };
}

/** Where the teeth of wheel 2 must point so that they fall into the gaps of wheel 1, met at angle phi seen from wheel 1. */
export function meshAt(n1, at1, n2, phi) {
  let e = (at1 - phi) / (360 / n1); e -= Math.round(e);
  return phi + 180 - (e * 360) / n2 + 180 / n2;
}

/** Outline of a ring sector around the origin: floors that hug a turning wheel. */
export function sector(r0, r1, a0, a1, n = 12) {
  const out = [];
  for (let i = 0; i <= n; i++) { const p = polar([0, 0, 0], r1, a0 + ((a1 - a0) * i) / n); out.push([p[0], p[2]]); }
  for (let i = n; i >= 0; i--) { const p = polar([0, 0, 0], r0, a0 + ((a1 - a0) * i) / n); out.push([p[0], p[2]]); }
  return out;
}

/** A broken slab: a rectangle with its corners knocked off by different amounts. */
export function slab(w, d, seed = 0) {
  const x = w / 2, z = d / 2, c = (k) => 0.12 + 0.3 * Math.abs(Math.sin(seed * 1.7 + k * 2.3));
  return [[-x + c(0), z], [x - c(1), z], [x, z - c(2)], [x, -z + c(3)], [x - c(4), -z], [-x + c(5), -z], [-x, -z + c(6)], [-x, z - c(7)]];
}

/** Compass angle from p to q, in the same sense as polar(). */
export const ang = (p, q) => Math.atan2(-(q[2] - p[2]), q[0] - p[0]) / RAD;

/** Road between two round pads {c, r, docks} through `mids`. Notes the bites both pads need. w = width or [at a, at b]. */
export function link(a, b, mids, w) {
  const [wa, wb] = Array.isArray(w) ? w : [w, w], first = P(mids[0] ?? b.c), last = P(mids[mids.length - 1] ?? a.c);
  const aa = ang(a.c, first), ab = ang(b.c, last);
  a.docks.push([aa, wa]); b.docks.push([ab, wb]);
  return [{ p: dock(a.c, a.r, aa, wa), w: wa }, ...mids, { p: dock(b.c, b.r, ab, wb), w: wb }];
}
export const circle = (r, n = 64) => Array.from({ length: n }, (_, i) => { const a = (i / n) * 2 * Math.PI; return [r * Math.cos(a), r * Math.sin(a)]; });

/**
 * Road made of circular bends, laid like a turtle: legs are {r, turn, drop, bank, w}; turn > 0 is left; r = Infinity
 * with `len` is straight. The bank eases in and out within its bend.
 */
export function meander(start, heading, w0, legs) {
  const out = [{ p: [...start], w: w0 }];
  let [x, y, z] = start, h = heading * RAD, w = w0;
  for (const g of legs) {
    const total = g.turn ? Math.abs(g.turn) * RAD : 0, len = g.len ?? g.r * total, n = Math.max(2, Math.round(len / 5)), w1 = g.w ?? w;
    for (let i = 1; i <= n; i++) {
      const dh = (Math.sign(g.turn ?? 0) * total) / n, l = len / n;
      const chord = dh ? (2 * (l / Math.abs(dh)) * Math.sin(Math.abs(dh) / 2)) : l;
      h += dh / 2; x += Math.cos(h) * chord; z -= Math.sin(h) * chord; h += dh / 2; y -= (g.drop ?? 0) / n;
      out.push({ p: [x, y, z], w: w + ((w1 - w) * i) / n, bank: (g.bank ?? 0) * Math.sin((Math.PI * i) / n) });
    }
    w = w1;
  }
  return { points: out, heading: h / RAD };
}

/**
 * Column of rising air for a ball that comes in at height y0: a push of 12 for the first quarter, then it is just held up.
 * It tops out at y0 + h and bobs there. Never let the upper part be weaker than gravity: the ball would then settle where
 * the two parts meet, under the next floor, and hang there until the clock ran out.
 */
export function rise(x, z, y0, h, w, d, yaw = 0) {
  const h1 = h / 4;
  return [
    { type: 'wind', pos: [x, y0 + h1 / 2 - 1.5, z], size: [w, h1 + 3, d], yaw, force: [0, 44, 0] },
    { type: 'wind', pos: [x, y0 + (h1 + h) / 2, z], size: [w, h - h1, d], yaw, force: [0, 32.4, 0] }];
}

/** Round bar from a to b, any direction: masts, ropes, struts. r2 = radius at b. */
export function rod(a, b, r, mat, { r2 = r, ...more } = {}) {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], h = Math.hypot(...d);
  return { shape: 'post', pos: [...a], rot: [Math.acos(d[1] / h) / RAD, Math.atan2(d[0], d[2]) / RAD, 0], r, r2, h, mat, seg: 14, ...more };
}
