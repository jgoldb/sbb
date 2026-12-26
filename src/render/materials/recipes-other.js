// Wood, metal, rope and glass. Same conventions as recipes-stone.js.
// `metal: true` means the albedo alpha carries metalness, so those sets have no parallax height.
// Metal colours are F0 reflectance: brass 0.89/0.79/0.43 clean, copper 0.95/0.64/0.54, iron 0.56/0.57/0.58.

// Scratches: a tiling lattice sheared by an integer matrix keeps its period while pointing any way we like.
const METAL_LIB = /* glsl */`
float scr(vec2 p, mat2 M, float along, float across, float s){
  vec2 u = M * p; float n = gn(u * vec2(along, across), vec2(along, across), s);
  return ss(0.05, 0.0, abs(n)) * ss(0.1, 0.5, gn(u * vec2(along * 2.0, max(4.0, floor(across / 8.0))), vec2(along * 2.0, max(4.0, floor(across / 8.0))), s + 1.0));
}
float scratches(vec2 p, float k, float s){
  return max(max(scr(p, mat2(1, 2, -2, 1), k, k * 26.0, s), scr(p, mat2(3, -1, 1, 3), k, k * 18.0, s + 3.0)), max(scr(p, mat2(1, -1, 1, 1), k, k * 30.0, s + 6.0), scr(p, mat2(2, 3, -3, 2), k, k * 14.0, s + 9.0)));
}`;

export const timber = {
  tile: 3.2, size: 1, depth: 0.012, shuffle: [0, 16, 1, 4], detail: 'fibre',
  cut: { lane: 0.4 },
  glsl: /* glsl */`
void surf(vec2 p){
#ifdef CUT
  float ry = p.y * 8.0, row = floor(ry), y = (fract(ry) - 0.5) * 0.4; vec4 r = rnd(vec2(row, 1), P256, 1.0), r2 = rnd(vec2(row, 2), P256, 2.0);
#else
  float ry = p.y * 16.0, row = floor(ry), y = (fract(ry) - 0.5) * 0.2; vec4 r = rnd(vec2(row, 1), P256, 1.0), r2 = rnd(vec2(row, 2), P256, 2.0);
#endif
  float jx = floor(r.x * 4.0) / 4.0;                    /* this board's butt joint, always over a joist */
  float x = fract(p.x - jx) * TILE, ex = min(x, TILE - x); /* metres along the board */
  vec2 q = vec2(x, y + 0.1) + r.yz * 80.0;
  /* Growth rings: the board is a slice through a tapering, wandering cone. */
  float pithY = (r.y - 0.5) * 0.17, pithZ = 0.012 + 0.075 * r2.y * r2.y;
  float wob = fb3(vec2(q.x * 1.3, q.y * 5.0), P256, 10.0), wander = gn(vec2(q.x * 0.9, 3.0), P256, 14.0);
  vec4 kr = rnd(vec2(row, 5), P256, 3.0); vec2 kp = vec2(0.35 + kr.x * 2.5, (kr.y - 0.5) * 0.13), kd = (vec2(x, y) - kp) * vec2(0.55, 1.0); float kr2 = dot(kd, kd), hasK = step(0.42, kr.z);
  float bend = exp(-kr2 / 0.0011) * hasK;
  vec2 c = vec2(y - pithY + wander * 0.018 + wob * 0.007, pithZ + gn(vec2(q.x * 0.55, 9.0), P256, 15.0) * 0.045 + wob * 0.004);
  float R = length(c) + bend * 0.02 * sign(y - kp.y + 0.0001), rg = R / 0.0052 + gn(vec2(q.x * 3.0, q.y * 60.0), P256, 16.0) * 0.16;
  float knot = hasK * ss(0.021, 0.015, sqrt(kr2) + gn(q * 60.0, P256, 17.0) * 0.002); rg = mix(rg, sqrt(kr2) / 0.0026, knot);
  float t = fract(rg), yr = rnd(vec2(floor(rg), row), P256, 18.0).x, late = ss(0.25, 0.86, t) * ss(1.0, 0.94, t) * (0.55 + 0.45 * yr);
  /* Fibres and pores, then drying checks that open along the grain. */
  float fib = gn(vec2(q.x * 7.0, q.y * 330.0), P256, 20.0) * 0.6 + gn(vec2(q.x * 16.0, q.y * 620.0), P256, 21.0) * 0.4, fib2 = gn(vec2(q.x * 2.6, q.y * 95.0), P256, 22.0);
  float pore = ss(0.3, 0.75, gn(vec2(q.x * 34.0, q.y * 520.0), P256, 23.0)) * (1.0 - late);
#ifdef CUT
  float ck = abs(gn(vec2(q.x * 0.85, q.y * 34.0 + wob * 0.9 + c.x * 6.0), P256, 24.0)); float cg = ss(0.1, 0.42, gn(vec2(q.x * 1.7, q.y * 17.0), P256, 25.0) + 0.45 * 0.0 + r2.z * 0.22 - 0.1);
#else
  float ck = abs(gn(vec2(q.x * 0.85, q.y * 34.0 + wob * 0.9 + c.x * 6.0), P256, 24.0)); float cg = ss(0.1, 0.42, gn(vec2(q.x * 1.7, q.y * 17.0), P256, 25.0) + 0.45 * exp(-ex * 5.0) + r2.z * 0.22 - 0.1);
#endif
  float check = ss(0.055 * cg, 0.012 * cg, ck) * step(0.01, cg);
  float hair = ss(0.09, 0.0, abs(gn(vec2(q.x * 2.2, q.y * 88.0 + wob), P256, 26.0))) * ss(0.0, 0.5, gn(vec2(q.x * 2.5, q.y * 30.0), P256, 27.0));
  /* Board shape. */
#ifdef CUT
  float gap = 0.0028 + 0.0022 * r2.x, d = 9.0; d += gn(vec2(q.x * 9.0, q.y * 40.0), P256, 28.0) * 0.0011 + fib2 * 0.0005;
#else
  float gap = 0.0028 + 0.0022 * r2.x, d = min(0.1 - abs(y) - gap, ex - 0.0018); d += gn(vec2(q.x * 9.0, q.y * 40.0), P256, 28.0) * 0.0011 + fib2 * 0.0005;
#endif
  d -= ss(0.35, 0.75, gn(vec2(q.x * 5.0, q.y * 14.0), P256, 29.0)) * 0.006 * ss(0.02, 0.0, d);
#ifdef CUT
  float cup = 0.0;
#else
  float cup = (y * y / 0.01 - 0.5) * (r2.w - 0.3) * 0.0022;
#endif
  h = -0.0016 - 0.0022 * r2.z + cup + late * 0.0009 + fib * 0.00028 + fib2 * 0.00035 - pore * 0.0004 - check * 0.0055 - hair * 0.0011 + knot * 0.0012 + wob * 0.0006;
  h += arris(d, 0.0075, 0.005);
  /* Sun-silvered oak: grey where the light reaches, brown where it does not. */
  vec3 silver = vec3(0.262, 0.248, 0.222), drift = vec3(0.196, 0.178, 0.15), brown = vec3(0.15, 0.108, 0.07);
  alb = mix(silver, drift, r.w); alb = mix(alb, brown, 0.45 * ss(0.55, 1.0, r2.y) + 0.25 * ss(0.0, 0.7, fb3(vec2(q.x * 1.6, q.y * 9.0), P256, 31.0)));
  alb *= 0.82 + 0.34 * r2.w; alb *= 1.0 - late * 0.34 + fib * 0.16 + fib2 * 0.13; alb = mix(alb, alb * vec3(0.5, 0.45, 0.4), pore * 0.7);
  alb = mix(alb, vec3(0.062, 0.043, 0.028) * (0.75 + 0.6 * late), knot * 0.75); alb = mix(alb, alb * vec3(0.62, 0.55, 0.47), exp(-kr2 / 0.0016) * hasK * 0.6);
  alb = mix(alb, vec3(0.022, 0.017, 0.013), max(check, hair * 0.45) * 0.9);
  float alg = ss(0.15, 0.7, fb3(vec2(q.x * 2.2, q.y * 12.0), P256, 34.0) + exp(-d * 90.0) * 0.5 - 0.1); alb = mix(alb, vec3(0.082, 0.088, 0.052), alg * 0.32);
  rough = 0.83 - late * 0.1 + fib * 0.06;
  /* Hand-forged nails over the joists. Iron and oak tannin make the black streaks. */
  float js = fract(p.x * 4.0 + 0.5) - 0.5, jid = mod(floor(p.x * 4.0 + 0.5), 4.0), nx = js * TILE / 4.0; float butt = step(abs(jid / 4.0 - jx), 0.01); nx = mix(nx, abs(nx) - 0.034, butt);
  vec4 nr = rnd(vec2(jid, row), P256, 40.0); float ny = abs(y) - 0.056; vec2 nd = vec2(nx + (nr.x - 0.5) * 0.012, ny + (nr.y - 0.5) * 0.008);
  vec2 nq = rot(nr.z * 3.0) * nd; float nl = mix(length(nq), max(abs(nq.x), abs(nq.y)), 0.55) + gn(q * 160.0, P256, 41.0) * 0.0006;
#ifdef CUT
  float head = 0.0, well = 0.0;
  float streak = 0.0;
  float halo = 0.0;
#else
  float head = ss(0.0082, 0.0072, nl), well = ss(0.0125, 0.0085, nl);
  float streak = exp(-abs(nd.x) * (9.0 + 14.0 * nr.w)) * exp(-pow(nd.y + gn(vec2(q.x * 14.0, q.y * 30.0), P256, 42.0) * 0.004, 2.0) / 0.00011) * (0.75 + fib * 0.6);
  float halo = exp(-dot(nd, nd) / 0.0009);
#endif
  alb = mix(alb, vec3(0.03, 0.026, 0.027), sat(streak * 0.95)); alb = mix(alb, vec3(0.135, 0.062, 0.028), sat(halo * 0.55 + streak * 0.2) * (0.6 + 0.4 * fib2));
  h -= well * 0.0012 * (1.0 - head); h = mix(h, -0.0012 + 0.0011 * (1.0 - nl * nl / 0.00007) + gn(q * 300.0, P256, 43.0) * 0.00025, head);
  vec3 iron = mix(vec3(0.075, 0.036, 0.02), vec3(0.034, 0.028, 0.026), ss(-0.3, 0.4, gn(q * 190.0, P256, 44.0))); alb = mix(alb, iron, head); rough = mix(rough, 0.68, head);
  float m = ss(0.0, -0.0012, d); h = mix(h, -0.0112, m); alb = mix(alb, vec3(0.012, 0.01, 0.008), m); rough = mix(rough, 0.95, m);
  mask = vec2(head, m);
}`,
  finish: /* glsl */`
  alb *= mix(vec3(0.4, 0.37, 0.34), vec3(1.0), ss(0.3, 1.0, ao));
  alb = mix(alb, alb * 1.28 + 0.01, ss(0.0001, 0.0011, cav) * 0.5 * (1.0 - mask.x));`,
};

export const brass = {
  tile: 1.6, size: 0.5, metal: true, scatter: true, depth: 0.006, detail: 'scratch',
  glsl: METAL_LIB + /* glsl */`
void surf(vec2 p){
  float low = fb3(p * 5.0, vec2(5), 1.0), mid = fb5(p * 14.0, vec2(14), 5.0), fine = fb3(p * 90.0, vec2(90), 11.0), grain = gn(p * 460.0, vec2(460), 15.0);
  vec4 v = vor(p * 22.0, vec2(22), 0.9, 17.0); float dent = ss(0.42, 0.0, v.x) * step(0.8, rnd(v.zw, P256, 18.0).x) * rnd(v.zw, P256, 19.0).y;
  vec4 v2 = vor(p * 120.0, vec2(120), 0.95, 21.0); float pit = ss(0.36, 0.1, v2.x) * step(0.93, rnd(v2.zw, P256, 22.0).x) * ss(-0.1, 0.5, mid + low);
  float sc = scratches(p, 5.0, 30.0);
  h = low * 0.0005 + mid * 0.00004 + fine * 0.000018 + grain * 0.000008 - dent * 0.0006 - pit * 0.0005 - sc * 0.00005;
  /* An even brown tarnish, thinner here and thicker there; the change of gloss says more than the change of hue. */
  float n = fb3(p * vec2(3, 4) + vec2(low, mid) * 0.12, vec2(3, 4), 44.0) * 0.8 + mid * 0.18 + fine * 0.1, tar = ss(-1.1, 1.0, n), ring = ss(0.05, 0.0, abs(n - 0.3)) * ss(0.0, 0.5, fine + low);
  vec3 clean = vec3(0.76, 0.575, 0.28), gold = vec3(0.56, 0.385, 0.165), dark = vec3(0.30, 0.19, 0.085);
  alb = mix(mix(clean, gold, ss(0.05, 0.45, tar)), dark, ss(0.4, 1.0, tar) * 0.6 + ring * 0.12);
  alb *= 1.0 + fine * 0.1 + grain * 0.05; alb = mix(alb, clean, sc * 0.45);
  rough = 0.15 + tar * 0.25 + fine * 0.07 + ring * 0.05 + grain * 0.03 - sc * 0.04; metal = 1.0; mask = vec2(pit, sat(tar + low * 0.5));
}`,
  finish: /* glsl */`
  float n = fb5(p * 11.0, vec2(11), 70.0), f = fb3(p * 70.0, vec2(70), 76.0);
  float low = ss(0.0, -0.0011, wide) * 0.8 + ss(0.99, 0.9, ao) * 0.6;
  float ver = ss(0.45, 1.15, low * 0.8 + n * 0.75 + f * 0.3 + mask.y * 0.32 + mask.x * 0.1 - 0.12);
  vec3 g = mix(vec3(0.07, 0.125, 0.09), vec3(0.14, 0.235, 0.185), sat(0.5 + f * 0.8));
  alb = mix(alb, g, ver * 0.85); metal = mix(metal, 0.0, ver); rough = mix(rough, 0.86, ver);
  alb *= mix(0.6, 1.0, ss(0.5, 1.0, ao));
  float hi = ss(0.0001, 0.0007, wide) * (1.0 - ver); alb = mix(alb, vec3(0.83, 0.67, 0.36), hi * 0.35); rough = mix(rough, 0.2, hi * 0.4);`,
};

export const copper = {
  tile: 1.6, size: 0.5, metal: true, scatter: true, depth: 0.006, detail: 'scratch',
  glsl: METAL_LIB + /* glsl */`
void surf(vec2 p){
  float low = fb3(p * 4.0, vec2(4), 1.0), mid = fb5(p * 13.0, vec2(13), 5.0), fine = fb3(p * 95.0, vec2(95), 11.0), grain = gn(p * 460.0, vec2(460), 15.0);
  /* Planished sheet: overlapping shallow hammer facets. */
  vec4 v = vor(p * 34.0, vec2(34), 0.8, 17.0); float fac = v.x * v.x; float sc = scratches(p, 5.0, 30.0);
  h = low * 0.0005 + mid * 0.00004 + fac * 0.0005 + fine * 0.000018 - sc * 0.00005;
  float n = fb3(p * vec2(3, 4) + vec2(mid, low) * 0.12, vec2(3, 4), 44.0) * 0.8 + mid * 0.18 + fine * 0.1, tar = ss(-1.05, 0.85, n);
  vec3 clean = vec3(0.64, 0.30, 0.18), brown = vec3(0.36, 0.155, 0.085), dark = vec3(0.19, 0.082, 0.05);
  alb = mix(clean, brown, ss(0.05, 0.45, tar)); alb = mix(alb, dark, ss(0.45, 1.0, tar) * 0.8); alb *= 1.0 + fine * 0.12 + grain * 0.05 + (rnd(v.zw, P256, 18.0).x - 0.5) * 0.08; alb = mix(alb, clean, sc * 0.45);
  rough = 0.17 + tar * 0.27 + fine * 0.08 + grain * 0.03; metal = 1.0; mask = vec2(0.0, tar);
}`,
  finish: /* glsl */`
  float n = fb5(p * vec2(7, 5), vec2(7, 5), 70.0), f = fb3(p * 60.0, vec2(60), 76.0), m = fb3(p * 22.0, vec2(22), 80.0);
  float ver = ss(0.3, 1.25, n * 0.7 + m * 0.4 + f * 0.28 + ss(0.0, -0.001, wide) * 0.45 + mask.y * 0.35 - 0.12);
  vec3 g = mix(vec3(0.08, 0.15, 0.12), vec3(0.17, 0.285, 0.235), sat(0.5 + f * 0.6 + m * 0.5));
  alb = mix(alb, g, ver * 0.92); metal = mix(metal, 0.0, ver); rough = mix(rough, 0.88, ver); alb *= mix(0.6, 1.0, ss(0.5, 1.0, ao));`,
};

export const iron = {
  tile: 1.6, size: 0.5, metal: true, scatter: true, depth: 0.008, detail: 'stone',
  glsl: METAL_LIB + /* glsl */`
void surf(vec2 p){
  float low = fb3(p * 4.0, vec2(4), 1.0), mid = fb5(p * 15.0, vec2(15), 5.0), fine = fb3(p * 80.0, vec2(80), 11.0), grain = gn(p * 460.0, vec2(460), 15.0);
  /* Forged: each hammer blow leaves a flat facet. */
  vec4 v = vor(p * 17.0 + vec2(gn(p * 40.0, vec2(40), 16.0), 0.0) * 0.12, vec2(17), 0.85, 17.0); float fac = v.x * v.x;
  vec4 v2 = vor(p * 95.0, vec2(95), 0.95, 21.0); float pit = ss(0.4, 0.1, v2.x) * step(0.6, rnd(v2.zw, P256, 22.0).x);
  float n = fb5(p * vec2(5, 6), vec2(5, 6), 40.0) + mid * 0.5 + fine * 0.22, rust = 0.3 + 0.7 * ss(-0.8, 0.35, n), bloom = ss(0.35, 1.0, n + fine * 0.35 + grain * 0.1);
  h = low * 0.001 + fac * 0.0026 + mid * 0.0003 - pit * 0.0009 * rust + rust * (fine * 0.00045 + grain * 0.0001) + bloom * 0.0005;
  vec3 scale = vec3(0.082, 0.078, 0.077), steel = vec3(0.15, 0.143, 0.137);
  alb = mix(scale, steel, ss(0.0, 0.6, -mid) * 0.35) * (1.0 + fine * 0.2);
  vec3 r1 = vec3(0.052, 0.027, 0.019), r2 = vec3(0.112, 0.049, 0.024), r3 = vec3(0.205, 0.09, 0.035);
  vec3 rc = mix(r1, r2, ss(-0.4, 0.4, fine + mid * 0.6)); rc = mix(rc, r3, bloom * ss(-0.2, 0.6, fine + grain * 0.5) * 0.7);
  alb = mix(alb, rc, rust * 0.94); metal = 1.0 - rust; rough = mix(0.5 + fine * 0.09 + grain * 0.04, 0.86, rust); mask = vec2(rust, pit);
}`,
  finish: /* glsl */`
  alb *= mix(0.5, 1.0, ss(0.45, 1.0, ao));
  float hi = ss(0.0002, 0.0011, wide) * (1.0 - mask.x * 0.7); alb = mix(alb, vec3(0.38, 0.37, 0.36), hi * 0.12); metal = mix(metal, 1.0, hi * 0.25); rough = mix(rough, 0.42, hi * 0.35);`,
};

export const gate = {
  tile: 1.6, size: 0.5, metal: true, scatter: true, depth: 0.006, detail: 'scratch',
  glsl: METAL_LIB + /* glsl */`
void surf(vec2 p){
  float low = fb3(p * 4.0, vec2(4), 1.0), mid = fb5(p * 12.0, vec2(12), 5.0), fine = fb3(p * 85.0, vec2(85), 11.0), grain = gn(p * 460.0, vec2(460), 15.0);
  vec4 v = vor(p * 105.0, vec2(105), 0.95, 21.0); float pit = ss(0.36, 0.1, v.x) * step(0.95, rnd(v.zw, P256, 22.0).x); float sc = scratches(p, 5.0, 30.0);
  h = low * 0.0007 + mid * 0.0001 + fine * 0.00003 + grain * 0.00001 - pit * 0.0006 - sc * 0.00006;
  float tar = ss(-1.0, 0.8, fb3(p * vec2(4, 3) + mid * 0.1, vec2(4, 3), 44.0) * 0.8 + mid * 0.2 + fine * 0.12);
  vec3 bronze = vec3(0.27, 0.165, 0.085), brown = vec3(0.155, 0.094, 0.054), black = vec3(0.072, 0.05, 0.037);
  alb = mix(bronze, brown, ss(0.05, 0.5, tar)); alb = mix(alb, black, ss(0.45, 1.0, tar) * 0.8); alb *= 1.0 + fine * 0.14; alb = mix(alb, bronze, sc * 0.5);
  rough = 0.21 + tar * 0.22 + fine * 0.07 + grain * 0.03; metal = 1.0; mask = vec2(pit, tar);
}`,
  finish: /* glsl */`
  float n = fb5(p * 8.0, vec2(8), 70.0), f = fb3(p * 70.0, vec2(70), 76.0);
  float ver = ss(0.45, 1.15, n * 0.9 + f * 0.3 + ss(0.0, -0.0011, wide) * 0.5 + mask.x * 0.1 + ss(0.99, 0.88, ao) * 0.3);
  alb = mix(alb, mix(vec3(0.035, 0.065, 0.05), vec3(0.08, 0.135, 0.108), sat(0.5 + f)), ver * 0.8); metal = mix(metal, 0.0, ver); rough = mix(rough, 0.84, ver);
  alb *= mix(0.55, 1.0, ss(0.5, 1.0, ao)); float hi = ss(0.0001, 0.0009, wide) * (1.0 - ver); alb = mix(alb, vec3(0.52, 0.35, 0.18), hi * 0.35); rough = mix(rough, 0.27, hi * 0.4);`,
};

export const steel = {
  tile: 3, size: 1, metal: true, depth: 0.008, shuffle: [2, 3, 0, 0], detail: 'brush',
  cut: { lane: 0 },
  glsl: /* glsl */`
void surf(vec2 p){
#ifdef CUT
  vec2 S = vec2(9.0), id = vec2(3, 5), f = vec2(4.5), q = p * TILE, e = vec2(9.0); vec4 r = vec4(vn(p * 3.0, vec2(3), 5.0).xy, 0.5, 0.5), r2 = vec4(vn(p * 3.0, vec2(3), 6.0).xyz, 0.5); float d = blockEdge(e, 0.012) - 0.0016;
#else
  vec2 G = vec2(2, 3), S = TILE / G, c = p * G, id = floor(c), f = (c - id) * S; vec4 r = rnd(id, P256, 1.0), r2 = rnd(id, P256, 2.0);
  vec2 q = f + r.xy * 60.0, e = min(f, S - f); float d = blockEdge(e, 0.012) - 0.0016;
#endif
  float br = gn(vec2(q.x * 5.0, q.y * 640.0), P256, 5.0) * 0.5 + gn(vec2(q.x * 2.0, q.y * 260.0), P256, 6.0) * 0.35 + gn(vec2(q.x * 11.0, q.y * 150.0), P256, 7.0) * 0.2;
  float can = fb2(q * 1.6, P256, 8.0), mid = fb3(q * vec2(1.6, 11.0), P256, 10.0) * 0.8 + fb3(q * vec2(6.0, 9.0), P256, 13.0) * 0.25, fine = fb3(q * 75.0, P256, 16.0);
  /* Long scuffs at odd angles, from things dragged across. */
  float sc = 0.0; for (int k = 0; k < 4; k++){ vec4 a = rnd(id + float(k) * 13.0, P256, 20.0); vec2 u = rot(a.x * 3.14) * q; float l = abs(gn(vec2(u.x * 0.8, u.y * (14.0 + 20.0 * a.y)), P256, 21.0 + float(k))); sc = max(sc, ss(0.018, 0.0, l) * ss(0.12, 0.5, gn(u * vec2(2.3, 5.0), P256, 26.0 + float(k)))); }
  /* Button-head bolts 6 cm in, about every 24 cm. */
  vec2 nb = floor((S - 0.12) / 0.24 + 0.5), pitch = (S - 0.12) / nb, k = clamp(floor((f - 0.06) / pitch + 0.5), vec2(0), nb);
  if (k.x > 0.5 && k.x < nb.x - 0.5 && k.y > 0.5 && k.y < nb.y - 0.5){ vec2 o = min(k, nb - k); vec2 ds = abs(f - 0.06 - k * pitch); if (o.x < o.y) k.x = k.x < nb.x * 0.5 ? 0.0 : nb.x; else k.y = k.y < nb.y * 0.5 ? 0.0 : nb.y; }
#ifdef CUT
  vec2 bd = f - 0.06 - k * pitch; float bl = 9.0; vec4 b = rnd(k + id * 17.0, P256, 40.0);
  float head = 0.0, dome = sqrt(max(0.0, 1.0 - bl * bl / 0.00033)); vec2 hx = abs(rot(b.x * 3.0) * bd); float hex = max(hx.x * 0.866 + hx.y * 0.5, hx.y); float sock = ss(0.005, 0.0042, hex);
#else
  vec2 bd = f - 0.06 - k * pitch; float bl = length(bd); vec4 b = rnd(k + id * 17.0, P256, 40.0);
  float head = ss(0.0165, 0.0155, bl), dome = sqrt(max(0.0, 1.0 - bl * bl / 0.00033)); vec2 hx = abs(rot(b.x * 3.0) * bd); float hex = max(hx.x * 0.866 + hx.y * 0.5, hx.y); float sock = ss(0.005, 0.0042, hex);
#endif
  h = -0.003 + can * 0.0011 + br * 0.00007 + mid * 0.00007 - sc * 0.00009; h += arris(d, 0.004, 0.0024);
  vec3 base = vec3(0.40, 0.395, 0.385); alb = base * (0.78 + 0.34 * r.z) * (1.0 + br * 0.2 + fine * 0.05); rough = 0.25 + 0.1 * r.w + br * 0.11 + ss(-0.3, 0.6, mid) * 0.16 + fine * 0.04 + sc * 0.08; metal = 1.0;
  alb = mix(alb, vec3(0.6), sc * 0.3); alb *= 1.0 - 0.25 * ss(-0.5, 0.9, mid + can * 0.5);
  float shadow = exp(-max(0.0, bl - 0.016) * 300.0);
  float rust = ss(0.42, 0.95, exp(-max(0.0, bl - 0.012) * 60.0) * (0.35 + 0.9 * b.y) + exp(-max(d, 0.0) * 75.0) * 0.62 + mid * 0.38 + fine * 0.2);
  h = mix(h, -0.0024 + dome * 0.0042 - sock * 0.0025 + fine * 0.00006, head); alb = mix(alb, vec3(0.42, 0.41, 0.40) * (1.0 - sock * 0.75), head); rough = mix(rough, 0.3 + fine * 0.05, head);
  alb = mix(alb, vec3(0.05, 0.04, 0.035), shadow * (1.0 - head) * 0.3);
  alb = mix(alb, mix(vec3(0.07, 0.034, 0.02), vec3(0.19, 0.083, 0.034), sat(0.5 + fine)), rust * (1.0 - head * 0.6)); metal *= 1.0 - rust * (1.0 - head * 0.6); rough = mix(rough, 0.88, rust * 0.85);
  float m = ss(0.0004, -0.0006, d); h = mix(h, -0.0075, m); alb = mix(alb, vec3(0.02, 0.016, 0.013), m); metal *= 1.0 - m; rough = mix(rough, 0.95, m);
  mask = vec2(rust, m);
}`,
  finish: 'alb *= mix(0.45, 1.0, ss(0.4, 1.0, ao));',
};

export const rope = {
  // Runs along u. Eight strands cross the tile, so a circumference that is a multiple of 3 cm joins up.
  tile: 0.24, size: 0.5, depth: 0.012, detail: 'fibre', keepUv: true,
  glsl: /* glsl */`
void surf(vec2 p){
  float w = fb2(p * vec2(6, 6), vec2(6), 1.0);
  float a = (p.x + p.y) * 8.0 + w * 0.06, id = mod(floor(a), 8.0), s = fract(a) * 2.0 - 1.0, al = (p.x - p.y); vec4 r = rnd(vec2(id, 1), P256, 4.0);
  float R = 0.0106, bulge = sqrt(max(0.0, 1.0 - s * s * 0.93));
  /* Yarns lie almost along the rope and roll over the strand's shoulder. */
  float yp = p.y * 64.0 - asin(clamp(s, -1.0, 1.0)) * 1.1 + w * 0.5, yid = mod(floor(yp), 64.0), ys = fract(yp) * 2.0 - 1.0, yarn = sqrt(max(0.0, 1.0 - ys * ys * 0.9)); vec4 yr = rnd(vec2(yid, id), P256, 6.0);
  float f1 = gn(vec2((p.x + p.y) * 30.0, p.y * 420.0 - p.x * 60.0 + s * 5.0), vec2(30, 60), 8.0), f2 = gn(p * vec2(90, 300), vec2(90, 300), 9.0), f3 = gn(vec2(p.x * 200.0, p.y * 90.0), vec2(200, 90), 10.0);
  float fuzz = ss(0.45, 0.75, abs(gn(p * vec2(64, 90) + w, vec2(64, 90), 11.0)) + f3 * 0.2);
  h = -R + bulge * R * 0.98 + (yarn - 0.6) * 0.0011 * bulge + f1 * 0.00028 + f2 * 0.00016;
  vec3 hemp = vec3(0.30, 0.225, 0.132), grey = vec3(0.225, 0.19, 0.14), dirt = vec3(0.075, 0.052, 0.032);
  alb = mix(hemp, grey, sat(0.45 + w * 0.7 + (r.x - 0.5) * 0.6)); alb *= 0.8 + 0.35 * yr.x + f1 * 0.28 + f2 * 0.2; alb = mix(alb, vec3(0.45, 0.365, 0.24), fuzz * 0.5);
  alb = mix(alb, dirt, 0.75 * ss(0.62, 0.05, bulge)); alb *= mix(0.5, 1.0, yarn);
  rough = 0.93; mask = vec2(0.0);
}`,
  finish: 'alb *= mix(vec3(0.4, 0.34, 0.28), vec3(1.0), ss(0.2, 0.95, ao));',
};

export const glass = {
  tile: 1, size: 0.25, depth: 0.004, detail: 'scratch',
  glsl: /* glsl */`
void surf(vec2 p){
  /* Hand-blown: slow waviness, drawn-out seeds, a little salt. */
  float low = fb3(p * vec2(3, 5), vec2(3, 5), 1.0); vec4 v = vor(p * vec2(24, 14), vec2(24, 14), 0.9, 5.0), r = rnd(v.zw, P256, 6.0); float rad = 0.05 + 0.12 * r.x, seed = step(0.94, r.y) * ss(rad, rad * 0.7, v.x);
  float salt = ss(0.1, 0.7, fb5(p * 9.0, vec2(9), 10.0) + gn(p * 120.0, vec2(120), 16.0) * 0.25);
  h = low * 0.0032 + seed * 0.0006; alb = vec3(seed, salt, 0.0); rough = 0.045 + salt * 0.16;
}`,
  finish: '',
};
