// Geometry helpers for the beginner track. They only build plain stage data
// (parts, feathers, route points); nothing here runs during play.
//
// Compass used throughout: angles are degrees with x = cos, z = sin, so 0 is +x,
// 90 is +z (behind the starting view) and growing angles run clockwise from above.
import { frames } from '../../sim/shapes.js';

const D = Math.PI / 180;
export const cosd = (a) => Math.cos(a * D), sind = (a) => Math.sin(a * D);
const lerp = (a, b, k) => a + (b - a) * k;
const mix = (a, b, k) => a.map((v, i) => lerp(v, b[i], k));
export const polar = (cx, cz, r, a, y = 0) => [cx + r * cosd(a), y, cz + r * sind(a)];
/** Yaw (stage degrees, 0 = -Z, left positive) that looks along [dx, dz]. */
export const yawOf = (dx, dz) => Math.atan2(-dx, -dz) / D;
/** Repeatable 0..1 noise, so broken edges look the same on every load. */
export const rnd = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

/** Points on an arc. `y` and `extra` may be functions of k (0..1). */
export function arc(cx, cz, r, a0, a1, n, y = 0, extra) {
  return Array.from({ length: n + 1 }, (_, i) => {
    const k = i / n, f = (v) => (typeof v === 'function' ? v(k) : v);
    const p = polar(cx, cz, f(r), lerp(a0, a1, k), f(y));
    return extra ? { p, ...extra(k) } : p;
  });
}

/** Moves a level path sideways (positive = to the right of travel), keeping corners sharp. */
export function offset(pts, d) {
  const nrm = (a, b) => { const x = b[0] - a[0], z = b[2] - a[2], l = Math.hypot(x, z) || 1; return [-z / l, x / l]; };
  return pts.map((p, i) => {
    const a = i ? nrm(pts[i - 1], p) : null, b = i < pts.length - 1 ? nrm(p, pts[i + 1]) : null;
    const n = a && b ? [a[0] + b[0], a[1] + b[1]] : [2 * (a ?? b)[0], 2 * (a ?? b)[1]];
    const l2 = Math.max(0.8, (n[0] * n[0] + n[1] * n[1]) / 2);   // = 1 + cos(corner)
    return [p[0] + (n[0] / l2) * d, p[1], p[2] + (n[1] / l2) * d];
  });
}

/**
 * A track part that also knows its own frames, so kerbs, feathers and the route
 * can be placed by distance along it instead of by hand.
 */
export function ribbon(spec) {
  const fr = frames(spec), len = fr[fr.length - 1].len;
  const edge = (f, side) => { const w = (f.w / 2) * f.miter * side; return f.o.map((v, i) => v + f.s[i] * w); };
  const find = (s) => { let i = 1; while (i < fr.length - 1 && fr[i].len < s) i++; return i; };
  /** Floor point s metres along, x metres right of the middle, `up` above it. */
  const at = (s, x = 0, up = 0) => {
    const i = find(s), a = fr[i - 1], b = fr[i], k = Math.max(0, Math.min(1, (s - a.len) / (b.len - a.len || 1)));
    const o = mix(a.o, b.o, k), r = mix(a.s, b.s, k);
    return [o[0] + r[0] * x, o[1] + r[1] * x + up, o[2] + r[2] * x];
  };
  return {
    part: { shape: 'track', ...spec }, len, fr, at,
    /** Unit direction of travel, level. */
    dir(s) { const f = fr[find(s)], l = Math.hypot(f.t[0], f.t[2]); return [f.t[0] / l, f.t[2] / l]; },
    /** The left (-1) or right (1) rim between two distances. */
    rim(side, from = 0, to = len) {
      const out = [], cut = (s) => { const i = find(s), a = fr[i - 1], b = fr[i], k = (s - a.len) / (b.len - a.len || 1); return mix(edge(a, side), edge(b, side), k); };
      out.push(cut(from));
      for (const f of fr) if (f.len > from + 0.05 && f.len < to - 0.05) out.push(edge(f, side));
      out.push(cut(to));
      return out;
    },
    /** Route points at ball height. */
    path(from = 0, to = len, step = 2.5) { const n = Math.max(1, Math.round((to - from) / step)); return Array.from({ length: n + 1 }, (_, i) => at(lerp(from, to, i / n), 0, 0.5)); },
    /** n feathers in a row. x may be a function of k to weave them. */
    trail(from, to, n, x = 0) { return Array.from({ length: n }, (_, i) => { const k = n > 1 ? i / (n - 1) : 0; return { at: at(lerp(from, to, k), typeof x === 'function' ? x(k) : x, 0.7) }; }); },
  };
}

/** Kerb standing beside a rim. `h` above the floor. It leans 2 cm in so no crack shows. */
export function kerb(road, side, from, to, { h = 0.35, w = 0.32, mat = 'slate', deep = 0.35 } = {}) {
  return { shape: 'track', mat, smooth: false, width: w, thick: h + deep, points: offset(road.rim(side, from, to), side * (w / 2 - 0.02)).map(([x, y, z]) => [x, y + h, z]) };
}
/** Kerb along any level path; d < 0 puts it left of travel. */
export const kerbOn = (pts, d, { h = 0.35, w = 0.32, mat = 'slate', deep = 0.35 } = {}) =>
  ({ shape: 'track', mat, smooth: false, width: w, thick: h + deep, points: offset(pts, d).map(([x, y, z]) => [x, y + h, z]) });

/** Points that end a road in a round head of radius r, centred `r` past `p` along dir. */
export function roundHead(p, [dx, dz], r, wFrom, n = 14) {
  const d0 = -Math.sqrt(Math.max(0, r * r - wFrom * wFrom / 4)), out = [], c = [p[0] - dx * d0, p[2] - dz * d0];
  for (let i = 0; i <= n; i++) {
    const a = lerp(Math.acos(d0 / r), 0.1, i / n), d = r * Math.cos(a); // even steps of angle, so the rim stays round
    out.push({ p: [c[0] + dx * d, p[1], c[1] + dz * d], w: 2 * r * Math.sin(a) });
  }
  return { points: out, centre: [c[0], p[1], c[1]] };
}

/** Outline of a ring sector, for `poly`. */
export function sector(r0, r1, a0, a1, step = 4) {
  const n = Math.max(2, Math.ceil(Math.abs(a1 - a0) / step));
  const run = (r, a, b) => Array.from({ length: n + 1 }, (_, i) => { const t = lerp(a, b, i / n); return [r * cosd(t), r * sind(t)]; });
  return [...run(r1, a0, a1), ...run(r0, a1, a0)];
}

const cap = (cx, cz, r, a, w, flip) => {
  const h = Math.asin(w / 2 / r) / D, n = 10, out = [];
  for (let i = 0; i <= n; i++) { const t = a + lerp(-h, h, i / n) * (flip ? -1 : 1); out.push([cx + r * cosd(t), cz + r * sind(t)]); }
  return out;
};
/** Level bridge of width w between two round floors, its ends hollowed to fit their rims. */
export function link(c1, R1, c2, R2, w, y, more = {}) {
  const a = Math.atan2(c2[1] - c1[1], c2[0] - c1[0]) / D;
  return { shape: 'poly', pos: [0, y, 0], outline: [...cap(c1[0], c1[1], R1, a, w), ...cap(c2[0], c2[1], R2, a + 180, w)], ...more };
}
/** Quay that meets a round floor with a hollow end and runs `len` outwards in direction a. */
export function apron(c, R, a, w, len, y, more = {}) {
  const f = [cosd(a), sind(a)], s = [-f[1], f[0]], far = R + len;
  const q = (k) => [c[0] + f[0] * far + s[0] * k, c[1] + f[1] * far + s[1] * k];
  return { shape: 'poly', pos: [0, y, 0], outline: [...cap(c[0], c[1], R, a, w), q(w / 2), q(-w / 2)], ...more };
}
/** The two sides of a link, as paths from the first floor to the second (left, right). */
export function linkSides(c1, R1, c2, R2, w, y) {
  const o = link(c1, R1, c2, R2, w, y).outline, p = ([x, z]) => [x, y, z];
  return { left: [p(o[0]), p(o[21])], right: [p(o[10]), p(o[11])] };
}

/** A torn-off sea stack: a solid round top on a ragged, drawn-only root. */
export function stack(c, r, { mat = 'limestone', root = 'slate', depth = 14, seed = 1, seg = 44 } = {}) {
  const [x, y, z] = c, out = [{ shape: 'post', pos: [x, y - 1.5, z], r: r * 0.93, r2: r, h: 1.5, seg, mat, floor: true }];
  let top = y - 1.4, R = r * 0.97;
  const n = 4;
  for (let i = 0; i < n; i++) {
    const h = (depth / n) * (0.7 + 0.6 * rnd(seed * 7 + i)), low = R * (0.66 + 0.16 * rnd(seed * 3 + i));
    out.push({ shape: 'post', pos: [x + (rnd(seed + i * 5) - 0.5) * r * 0.16, top - h, z + (rnd(seed + i * 9) - 0.5) * r * 0.16], rot: [(rnd(seed + i) - 0.5) * 7, 0, (rnd(seed * 2 + i) - 0.5) * 7], r: low, r2: R, h: h + 0.3, seg: 18, mat: i % 2 ? mat : root, ghost: true });
    top -= h; R = low * 1.06;
  }
  return out;
}

/** Slack line between two points. Solid, because the ball can reach it. */
export function rope(a, b, sag = 0.18, r = 0.09, more = {}) {
  const n = 6;
  return { shape: 'track', smooth: false, mat: 'rope', width: r, thick: r, points: Array.from({ length: n + 1 }, (_, i) => { const k = i / n, p = mix(a, b, k); p[1] -= sag * 4 * k * (1 - k); return p; }), ...more };
}

/** Humped neck between two round floors {c:[x,y,z], r}. It dips under both rims, so no coplanar overlap and no lip. */
export function neck(A, B, w, { hump = 0.05, mat = 'limestone', bow = 0, thick = 0.9 } = {}) {
  const dx = B.c[0] - A.c[0], dz = B.c[2] - A.c[2], L = Math.hypot(dx, dz), u = [dx / L, dz / L], a = A.r, l = L - A.r - B.r, h = B.c[1] - A.c[1];
  const pts = [], n = Math.ceil(l / 0.7), tuck = 0.8;
  const y = (k) => A.c[1] + h * k * k * (3 - 2 * k) + hump * l * k * (1 - k);
  const put = (d, yy, k) => { const o = bow * 4 * k * (1 - k); pts.push([A.c[0] + u[0] * d - u[1] * o, yy, A.c[2] + u[1] * d + u[0] * o]); };
  put(a - tuck, A.c[1] - hump * tuck, 0);
  for (let i = 0; i <= n; i++) put(a + (l * i) / n, y(i / n), i / n);
  put(a + l + tuck, B.c[1] - hump * tuck, 1);
  return ribbon({ points: pts, width: w, thick, mat, smooth: false });
}

/** Sums what the feathers are worth, for tuning. */
export const worth = (list) => list.reduce((s, f) => s + (f.at ? 1 : 0) + (f.bunch ? 10 : 0) + (f.line ? f.n ?? 5 : 0) + (f.ring ? f.ring.n : 0), 0);

/** Tongue standing out from the side of a road. Its near end lies in the road's own slope, so the ball rolls on without a step. */
export function spur(road, s, side, len, w, { mat = 'limestone', head = 0, thick = 1 } = {}) {
  const f = road.fr.reduce((q, g) => (Math.abs(g.len - s) < Math.abs(q.len - s) ? g : q)), half = f.w / 2;
  const slope = Math.atan2(f.t[1], Math.hypot(f.t[0], f.t[2])) / D, bank = side * slope;
  const l = Math.hypot(f.s[0], f.s[2]), d = [(f.s[0] / l) * side, (f.s[2] / l) * side];
  const p = (x, up, b) => ({ p: [f.o[0] + d[0] * x, f.o[1] + up, f.o[2] + d[1] * x], w, bank: b });
  const pts = [p(half - 0.6, -0.03, bank), p(half, 0, bank), p(half + 1.2, 0.05, bank), p(half + len, 0.05, 0)];
  return ribbon({ points: head ? [...pts, ...roundHead(pts[3].p, d, head, w).points.slice(1)] : pts, width: w, thick, mat });
}
/** Straight member between two points (drawn only). */
export const strut = (a, b, w = 0.4, mat = 'timber') => ({ shape: 'track', smooth: false, width: w, thick: w, mat, ghost: true, points: [a, b] });
/** Quay between a round floor's rim and any straight edge p-q (p left of travel away from the floor). */
export const pad = (c, R, a, w, p, q, y, more = {}) => ({ shape: 'poly', pos: [0, y, 0], outline: [...cap(c[0], c[1], R, a, w), [q[0], q[2]], [p[0], p[2]]], ...more });

/** One kerb all the way round a road's round head, starting `from` metres along on both sides. */
export const headKerb = (road, from, o) => kerbOn([...road.rim(-1, from), ...road.rim(1, from).reverse()], -((o?.w ?? 0.32) / 2 - 0.02), o);
/** Kerb round a round floor, open for `gap` metres where a road arrives from point `p`. */
export function rimKerb(c, r, p, gap, o) {
  const a = Math.atan2(p[2] - c[2], p[0] - c[0]) / D, h = Math.asin(gap / 2 / r) / D;
  return kerbOn(arc(c[0], c[2], r, a + h, a + 360 - h, 60, c[1]), -((o?.w ?? 0.32) / 2 - 0.02), o);
}
/** Points that bring a road level on to a round floor and tuck it under the rim (no lip, no coplanar overlap). */
export function landing(c, r, from) {
  const dx = from[0] - c[0], dz = from[2] - c[2], l = Math.hypot(dx, dz), at = (d, y) => [c[0] + (dx / l) * d, c[1] + y, c[2] + (dz / l) * d];
  return [at(r + 1.6, 0.03), at(r + 0.1, 0.005), at(r - 0.9, -0.05)];
}

export const box = (pos, size, mat, more) => ({ shape: 'box', pos, size, mat, ...more });
export const post = (pos, r, h, mat, more) => ({ shape: 'post', pos, r, h, mat, ...more });
/** Iron bollard with a brass cap. */
export const bollard = ([x, y, z], r = 0.32, h = 0.8) => [post([x, y, z], r, h, 'iron', { r2: r * 0.85 }), post([x, y + h, z], r * 1.25, 0.14, 'brass')];
/** Drawn-only masonry hanging under a road, torn off at different depths. */
export const roots = (road, from, to, every, w, deep, sunk = 0.8, mat = 'slate') => {
  const out = [];
  for (let s = from, i = 0; s <= to; s += every, i++) {
    const p = road.at(s), [dx, dz] = road.dir(s), h = deep * (0.45 + 0.75 * rnd(i * 3.7 + every));
    out.push(box([p[0], p[1] - sunk, p[2]], [w * 0.72, h, every * 0.42], mat, { rot: [0, yawOf(dx, dz), 0], ghost: true }));
    out.push(box([p[0], p[1] - sunk - h + 0.2, p[2]], [w * 0.45, h * 0.5, every * 0.27], mat, { rot: [4, yawOf(dx, dz) + 9, 5], ghost: true }));
  }
  return out;
};


/**
 * Chain ferry: open at both ends, bulwarks at the sides (x). The deck is a shallow dish
 * between two loading ramps, so a ball that is left alone settles amidships.
 */
export const ferry = (w, l, low) => {
  const x = w / 2, e = l / 2, y = -0.3;
  return [
    { shape: 'track', mat: 'timber', width: w, thick: 0.28, points: [[0, 0, e], [0, -0.03, e - 0.35], [0, y, e - 2.3], [0, y, 0], [0, y, 2.3 - e], [0, -0.03, 0.35 - e], [0, 0, -e]] },
    box([-x - 0.12, 0.42, 0], [0.24, 1.15, l], 'iron'), box([x + 0.12, 0.42, 0], [0.24, 1.15, l], 'iron'),
    box([0, -0.6, 0], [w + 0.1, 0.7, l - 0.8], 'iron', { ghost: true }), box([0, -1.28, 0], [w - 0.9, 0.5, l - 2.2], 'iron', { ghost: true }),
    // Carried outboard, clear of the deck and of every quay: a wheelhouse, or on the ferry that sails to that side
    // only a low engine casing with its funnel at the back, because the player has to see over it to where they are going.
    box([x + 0.95, 0.1, 0], [1.4, 0.3, 2.6], 'iron'),
    low ? [box([x + 0.95, 0.62, 0], [1, 0.52, 2], 'timber'), box([x + 0.95, 0.7, 0], [1.2, 0.08, 2.2], 'brass'), post([x + 0.95, 0.1, 1.9], 0.13, 1.5, 'iron', { seg: 14 })]
      : [box([x + 0.98, 2, 0], [1.1, 1.9, 1.9], 'timber'), box([x + 0.98, 2.2, 0], [1.5, 0.2, 2.3], 'brass'), post([x + 0.98, 2.2, 0.4], 0.16, 1.1, 'iron', { seg: 14 })],
    [-1, 1].flatMap((q) => [-1, 1].map((k) => post([q * (x + 0.12), 0.42, k * (e - 0.3)], 0.16, 0.5, 'brass', { seg: 14 }))),
  ];
};
/**
 * Gate plate that rises out of the floor whenever the way ahead is not docked, as real ferry flaps do.
 * `ride` is the motion of the deck it belongs to (or null when it stands on the quay).
 * It is fully down for `open` seconds either side of the moment when its clock is at half a period.
 */
export const flap = (pos, w, period, phase, open, ride = null, yaw = 0) => {
  const h = 1 - open / (period / 2), k = h * h * (3 - 2 * h), up = 0.75, by = (up + 0.06) / k;
  return { pos: [pos[0], pos[1] + up, pos[2]], rot: [0, yaw, 0], group: [box([0, 0, 0], [w, 1.15, 0.12], 'iron'), box([0, 0.02, 0], [w, 0.08, 0.16], 'brass', { ghost: true })], move: [...(ride ? [ride] : []), { type: 'slide', by: [0, -by, 0], period, phase }] };
};

/** A neck() with a piece gone: the near half ends `from` metres along, the far half starts `gap` later and `drop` lower. Returns the parts. */
export const brokenNeck = (n, from, gap, drop = 0.1, far = 'slate') => {
  const run = (a, b, y) => { const m = Math.ceil((b - a) / 0.6); return Array.from({ length: m + 1 }, (_, i) => { const p = n.at(a + ((b - a) * i) / m); return [p[0], p[1] - y(i / m), p[2]]; }); };
  const t = { shape: 'track', smooth: false, width: n.part.width, thick: 0.9, mat: n.part.mat };
  return [{ ...t, points: run(0, from, () => 0) }, { ...t, mat: far, points: run(from + gap, n.len, (k) => drop * (1 - Math.min(1, k * 1.6)) ** 2) }];
};
/** Chain posts either side of such a break, their rope gone slack into the gap, so that it can be read from the floor before (drawn only). */
export const breakMarks = (n, from, gap) => [-1, 1].flatMap((q) => {
  const x = q * (n.part.width / 2 + 0.24), a = n.at(from - 0.25, x), b = n.at(from + gap + 0.25, x);
  return [...[a, b].flatMap(([px, py, pz]) => [post([px, py - 1.1, pz], 0.13, 2.1, 'iron', { seg: 12, rot: [(rnd(px) - 0.5) * 9, 0, (rnd(pz) - 0.5) * 9 + q * -4] }), post([px, py + 0.98, pz], 0.19, 0.12, 'brass', { seg: 12 })]), rope([a[0], a[1] + 0.8, a[2]], [b[0], b[1] + 0.8, b[2]], 0.55, 0.07)].map((p) => ({ ...p, ghost: true }));
});
