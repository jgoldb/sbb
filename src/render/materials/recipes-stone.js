// Stone, earth and ceramic. Each recipe: tile (metres covered), size (texture size relative to the
// quality's main size), depth (metres of relief kept for parallax), glsl `surf(p)`, glsl `finish` body.
// Colours are linear reflectance. Real stone is dark and grey: measured limestone is about 0.3 to 0.45,
// slate 0.07, basalt 0.05, red sandstone 0.35/0.15/0.08.

export const limestone = {
  tile: 4, size: 1, depth: 0.03, shuffle: [0, 8, 1, 8], detail: 'stone',
  cut: { lane: 0 },
  glsl: /* glsl */`
void surf(vec2 p){
#ifdef CUT
  vec2 q = p * TILE, e = vec2(9.0), id = vec2(3, 5); vec4 r = vec4(vn(p * 3.0, vec2(3), 5.0).xy, 0.5, 0.5), r2 = vec4(vn(p * 3.0, vec2(3), 6.0).xyz, 0.5);
#else
  float ry = p.y * 8.0, row = floor(ry), fy = fract(ry);
  float n = 4.0 + floor(rnd(vec2(3, row), P256, 1.0).x * 2.0);
  vec3 s = splitRow(p.x * n, n, row, 0.55, 2.0);
  float x = p.x * n; if (x < s.x) x += n; if (x > s.y) x -= n;
  vec2 L = vec2(x - s.x, fy) * vec2(TILE / n, 0.5), S = vec2(s.y - s.x, 1.0) * vec2(TILE / n, 0.5);
  vec2 id = vec2(s.z, row); vec4 r = rnd(id, P256, 5.0), r2 = rnd(id, P256, 6.0);
  vec2 q = L + r.xy * 90.0;
  /* Hand-squared edges wander, and corners get knocked off. */
  vec2 e = min(L, S - L);
#endif
  float d = blockEdge(e, 0.01 + 0.035 * r.z * r.z) - 0.0025;
  d += fb3(q * 9.0, P256, 10.0) * 0.007 + gn(q * 42.0, P256, 14.0) * 0.0022;
  float chip = ss(0.22, 0.6, fb2(q * 13.0, P256, 15.0)); d -= chip * 0.02 * ss(0.07, 0.0, d);
  /* Weathered face: broad dishing, a drafted margin, diagonal tooling mostly worn away. */
  float broad = fb3(q * 3.2, P256, 20.0), mid = fb5(q * 15.0, P256, 24.0);
  vec2 t = rot(0.75 + (r.w - 0.5) * 0.7 + broad * 0.12) * q;
  float tool = (gn(vec2(t.x * 95.0, t.y * 7.0), P256, 30.0) * 0.8) * ss(-0.2, 0.35, fb2(q * 4.5, P256, 31.0) + r2.x * 0.4 - 0.2) * ss(0.02, 0.06, d);
  /* Solution pits, thick in some beds and nearly absent in others; a few fossil shells. */
  float bed = fb3(q * vec2(4.0, 9.0), P256, 38.0) + r2.y * 0.7 - 0.5, n1 = gn(q * vec2(58.0, 74.0), P256, 34.0), n2 = gn(q * 140.0, P256, 35.0);
  float pits = ss(0.3, 0.6, n1 + n2 * 0.45 - 0.12) * ss(-0.35, 0.5, bed);
  float big = ss(0.5, 0.74, gn(q * vec2(17.0, 23.0), P256, 36.0) + n1 * 0.22 + n2 * 0.1) * ss(-0.15, 0.3, bed);
  float grain = gn(q * 210.0, P256, 44.0);
  /* A hairline crack through one block in four. */
  vec2 cw = vec2(gn(q * 23.0, P256, 46.0), gn(q * 23.0, P256, 47.0)) * 0.02 + vec2(gn(q * 71.0, P256, 48.0), gn(q * 71.0, P256, 49.0)) * 0.011;
  float ck = abs(gn(rot(r.z * 3.0) * q * vec2(1.5, 0.8) + cw, P256, 45.0)); ck = ss(0.0065, 0.0005, ck) * step(0.72, r2.z) * ss(-0.35, 0.1, gn(q * 5.0, P256, 43.0));
  h = -0.0045 * r.x + broad * 0.004 + mid * 0.0026 + n1 * 0.0005 + n2 * 0.0003 + tool * 0.0007 + grain * 0.0004 - pits * 0.0024 - big * 0.0055 - ck * 0.004;
  h += arris(d, 0.012 + 0.03 * r2.w * r2.w + 0.012 * sat(broad + 0.4), 0.014);

  vec3 warm = vec3(0.37, 0.318, 0.232), cool = vec3(0.315, 0.292, 0.246), ochre = vec3(0.345, 0.262, 0.158);
  alb = mix(warm, cool, r.y); alb = mix(alb, ochre, 0.55 * ss(0.62, 1.0, r2.x));
  alb *= 0.76 + 0.42 * r.z;
  alb *= 1.0 + broad * 0.16 + mid * 0.28 + n1 * 0.09 + n2 * 0.13 + grain * 0.15 + tool * 0.06;
  /* Shell sand: pale crumbs in a darker cement. */
  alb = mix(alb, vec3(0.5, 0.46, 0.37), ss(0.45, 0.8, gn(q * vec2(120.0, 170.0), P256, 51.0)) * 0.3);
  alb = mix(alb, ochre * 0.85, 0.35 * ss(0.05, 0.5, fb3(q * vec2(5.0, 9.0), P256, 50.0)));
  /* Black biofilm: patchy, and heavy in the pits. */
  float film = ss(-0.05, 0.62, fb5(q * 5.0, P256, 54.0) + r2.y * 0.35 - 0.15 + pits * 0.3);
  alb = mix(alb, vec3(0.105, 0.1, 0.086), film * 0.52);
  rough = 0.84 + mid * 0.07 - 0.06 * broad;

  /* Crustose lichen: rosettes with lobed margins and a paler growing rim. */
  vec4 li = vor(q * 4.6 + vec2(gn(q * 30.0, P256, 60.0), gn(q * 30.0, P256, 61.0)) * 0.075, P256, 0.95, 62.0);
  vec4 lr = rnd(li.zw, P256, 63.0);
  float rad = 0.16 + 0.3 * lr.y, on = step(0.71, lr.x);
  float disc = on * ss(rad, rad - 0.03, li.x + gn(q * 70.0, P256, 64.0) * 0.045 + mid * 0.05);
  float rim = disc * ss(rad - 0.13, rad - 0.03, li.x);
  float crumb = ss(-0.35, 0.3, gn(q * 130.0, P256, 65.0) + gn(q * 55.0, P256, 66.0) * 0.6);
  disc *= mix(crumb, 1.0, rim * 0.7) * ss(0.0, 0.012, d);
  vec3 lc = lr.z < 0.5 ? vec3(0.42, 0.415, 0.355) : (lr.z < 0.8 ? vec3(0.36, 0.235, 0.065) : vec3(0.085, 0.09, 0.08));
  lc *= 0.75 + 0.35 * rim + 0.25 * grain;
  alb = mix(alb, lc, disc * 0.82); h += disc * 0.0007; rough = mix(rough, 0.95, disc);

  /* Lime mortar, eroded back from the face. */
  float m = ss(0.0015, -0.0015, d);
  float mg = gn(q * 120.0, P256, 70.0), mw = fb3(q * 16.0, P256, 71.0);
  h = mix(h, -0.0195 + mg * 0.0009 + mw * 0.003, m);
  alb = mix(alb, vec3(0.205, 0.185, 0.148) * (0.85 + mg * 0.18 + mw * 0.3), m); rough = mix(rough, 0.94, m);
  mask = vec2(disc, m);
}`,
  finish: /* glsl */`
  alb *= mix(vec3(0.42, 0.40, 0.36), vec3(1.0), ss(0.35, 1.0, ao));
  float wear = ss(0.0002, 0.0022, cav) * (1.0 - mask.x);
  alb = mix(alb, alb * 1.22 + 0.012, wear * 0.6);
  alb *= 1.0 + clamp(cav * 90.0, -0.25, 0.12);`,
};

export const slate = {
  tile: 4, size: 1, depth: 0.026, shuffle: [0, 6, 1, 8], detail: 'stone',
  cut: { lane: 0 },
  glsl: /* glsl */`
/* Riven cleavage: the surface steps down a sheet at a time along scalloped, broken edges. */
vec3 riven(vec2 q, float k, float s){
  /* Folding the coordinates makes the breaks angular instead of cloudy. */
  vec2 w = abs(vec2(gn(q * 9.0, P256, s + 5.0), gn(q * 9.0, P256, s + 6.0))) * 0.05 + abs(vec2(gn(q * 31.0, P256, s + 7.0), gn(q * 31.0, P256, s + 8.0))) * 0.014 + vec2(gn(q * 97.0, P256, s + 9.0), gn(q * 97.0, P256, s + 10.0)) * 0.0022;
  float f = (gn((q + w) * vec2(1.6, 2.7), P256, s) + gn((q + w) * vec2(4.3, 6.1), P256, s + 1.0) * 0.4 + 1.2) * k, st = floor(f), g = f - st;
  return vec3(st + ss(0.0, 0.03, g), st, ss(0.05, 0.0, g));
}
void surf(vec2 p){
#ifdef CUT
  vec2 q = p * TILE, e = vec2(9.0), id = vec2(3, 5), L = vec2(0.5), S = vec2(1.0); float fy = 0.5; vec4 r = vec4(vn(p * 3.0, vec2(3), 5.0).xy, 0.5, 0.5), r2 = vec4(vn(p * 3.0, vec2(3), 6.0).xyz, 0.5);
#else
  float ry = p.y * 6.0, row = floor(ry), fy = fract(ry);
  float n = 3.0 + floor(rnd(vec2(9, row), P256, 1.0).x * 3.0), H = TILE / 6.0;
  vec3 s = splitRow(p.x * n, n, row, 0.6, 2.0);
  float x = p.x * n; if (x < s.x) x += n; if (x > s.y) x -= n;
  vec2 L = vec2(x - s.x, fy) * vec2(TILE / n, H), S = vec2(s.y - s.x, 1.0) * vec2(TILE / n, H);
  vec2 id = vec2(s.z, row); vec4 r = rnd(id, P256, 5.0), r2 = rnd(id, P256, 6.0);
  vec2 q = L + r.xy * 90.0;
  vec2 e = min(L, S - L);
#endif
  float d = blockEdge(e, 0.012) - 0.003 + fb3(q * 14.0, P256, 10.0) * 0.005 + gn(q * 60.0, P256, 14.0) * 0.0016;
  d -= ss(0.25, 0.6, fb2(q * 11.0, P256, 15.0)) * 0.018 * ss(0.05, 0.0, d);
  vec3 a = riven(q, 3.4, 20.0), b = riven(q * 2.1 + 17.0, 2.2, 40.0);
  vec2 g = rot((r.w - 0.5) * 0.5) * q; /* cleavage grain */
  float gr = gn(g * vec2(14.0, 95.0), P256, 60.0) * 0.6 + gn(g * vec2(40.0, 230.0), P256, 61.0) * 0.4;
  float mid = fb5(q * 9.0, P256, 64.0), fine = gn(q * 240.0, P256, 70.0);
  h = -0.012 + (a.x - 4.0) * 0.0026 + (b.x - 2.6) * 0.0010 + gr * 0.00035 + mid * 0.0016 + fine * 0.00012;
  h += (L.x / S.x - 0.5) * (r.z - 0.5) * 0.006 + (fy - 0.5) * (r2.x - 0.5) * 0.005;
  h = min(h, -0.0006); h += arris(d, 0.009, 0.007);

  vec3 blue = vec3(0.062, 0.07, 0.081), plum = vec3(0.079, 0.061, 0.064), green = vec3(0.064, 0.073, 0.063), black = vec3(0.036, 0.039, 0.044);
  alb = mix(blue, green, ss(0.45, 0.7, r.y)); alb = mix(alb, plum, 0.75 * ss(0.86, 0.93, r.y)); alb = mix(alb, black, 0.7 * ss(0.65, 0.9, r2.y));
  float sheet = rnd(vec2(a.y, b.y) + id * 7.0, P256, 72.0).x;
  alb *= 0.72 + 0.4 * sheet + mid * 0.28 + gr * 0.16 + fine * 0.08;
  /* Freshly broken sheet edges are pale and dusty. */
  float brk = max(a.z, b.z * 0.6) * ss(-0.1, 0.5, gn(q * 19.0, P256, 73.0) + fine * 0.4); alb = mix(alb, vec3(0.13, 0.135, 0.14), brk * 0.4);
  /* Iron bleeding along the cleavage, and thin quartz. */
  float rust = ss(0.1, 0.85, fb5(q * vec2(4.0, 7.0), P256, 76.0) + r2.z * 0.55 - 0.42); alb = mix(alb, vec3(0.155, 0.082, 0.036), rust * 0.6);
  vec2 qv = rot(r2.w * 3.0) * q; float vein = abs(gn(qv * vec2(0.9, 3.1) + gn(q * 27.0, P256, 80.0) * 0.035, P256, 81.0) + 0.25);
  vein = ss(0.0075, 0.001, vein) * step(0.76, r2.w) * ss(-0.15, 0.3, gn(q * 6.0, P256, 82.0)); alb = mix(alb, vec3(0.34, 0.335, 0.32), vein * 0.7); h += vein * 0.0005;
  rough = 0.47 + 0.16 * sheet + mid * 0.12 + brk * 0.2 + rust * 0.15 - gr * 0.05;
  float m = ss(0.001, -0.001, d); float mg = gn(q * 130.0, P256, 90.0), mw = fb3(q * 20.0, P256, 91.0);
  h = mix(h, -0.0205 + mg * 0.0008 + mw * 0.0022, m);
  alb = mix(alb, vec3(0.088, 0.08, 0.066) * (0.9 + mg * 0.2 + mw * 0.4), m); rough = mix(rough, 0.95, m);
  mask = vec2(rust, m);
}`,
  finish: /* glsl */`
  alb *= mix(vec3(0.45), vec3(1.0), ss(0.35, 1.0, ao));
  alb = mix(alb, alb * 1.35 + 0.012, ss(0.0002, 0.0016, cav) * 0.5);`,
};

export const sandstone = {
  tile: 6, size: 1, depth: 0.04, detail: 'sand', shuffle: [0, 6, 1, 6],
  /* Cut stone: the first `split` metres of u are sides, across the beds; the rest is what a floor shows, along one bed. */
  cut: { lane: 0 }, split: 3,
  glsl: /* glsl */`
#ifdef CUT
/* One piece of stone, for blocks whose joints are real. It tiles, so a piece may lie anywhere on it. Red sandstone breaks through its
   grains: a matt, sandy face with the beds only just showing. Any stronger banding reads as the figure of polished timber. */
void surf(vec2 p){
  float broad = fb3(p * 10.0, vec2(10), 10.0), body = fb5(p * 39.0, vec2(39), 14.0), chew = gn(p * 186.0, vec2(186), 20.0), chew2 = gn(p * 462.0, vec2(462), 21.0), grain = gn(p * 1440.0, vec2(1440), 22.0);
  vec4 r = vn(p * 3.0, vec2(3), 5.0), r3 = vn(p * 3.0, vec2(3), 7.0);
  /* Cross-beds: laminae a few centimetres thick, dipping gently one way in one bed and the other way in the next. */
  float across = ss(0.0, 0.004, p.x) * ss(0.504, 0.5, p.x);
  float bedy = p.y * 10.0 + gn(vec2(p.x * 4.0, 3.0), vec2(4, 256), 28.0) * 0.2, bedi = floor(bedy), dip = floor(rnd(vec2(mod(bedi, 10.0), 5.0), P256, 27.0).x * 5.0 - 2.0) * 10.0;
  float lam = p.y * 120.0 + p.x * dip + gn(p * vec2(5, 9), vec2(5, 9), 29.0) * 1.1 + body * 0.5, sill = ss(0.03, 0.0, abs(fract(bedy + 0.5) - 0.5) - gn(p * vec2(30, 12), vec2(30, 12), 26.0) * 0.02) * across;
  float l1 = v1(lam, 10.0, 30.0), l2 = v1(lam * 0.5 + bedi * 3.0, 5.0, 31.0), l3 = v1(lam * 2.0, 20.0, 32.0);
  float skin = ss(-0.5, 0.45, fb3(p * vec2(16, 24), vec2(16, 24), 33.0) + chew * 0.2 + (r3.x - 0.35));
  float hard = mix(0.5, l2 * 0.45 + l1 * 0.38 + l3 * 0.17, 0.1 + 0.3 * skin);
  /* Where a flake has come away the face steps back a few millimetres along a clean curved edge. */
  float fl = fb3(p * vec2(11, 13), vec2(11, 13), 60.0) + chew * 0.05 + chew2 * 0.02, flake = ss(0.27, 0.29, fl), lip = flake * ss(0.36, 0.28, fl);
  vec2 jag = vec2(gn(p * 60.0, vec2(60), 40.0), gn(p * 60.0, vec2(60), 41.0)) * 0.06 + vec2(chew, chew2) * 0.012;
  float ck = ss(0.005, 0.0005, abs(gn(p * vec2(7, 4) + jag * 0.5, vec2(7, 4), 42.0))) * ss(0.2, 0.45, gn(p * vec2(5, 6), vec2(5, 6), 47.0));
  vec4 v = vor(p * vec2(70, 78) + vec2(chew, chew2) * 0.1, vec2(70, 78), 0.9, 36.0);
  float pocket = ss(0.3, 0.16, v.x + chew2 * 0.04) * step(0.997, rnd(v.zw, P256, 37.0).x);
  float gran = ss(0.3, 0.75, gn(p * 900.0, vec2(900), 43.0) + grain * 0.3), dark = ss(0.35, 0.8, gn(p * 720.0, vec2(720), 44.0));
  h = -0.007 + (ss(0.15, 0.85, hard) - 0.5) * 0.006 - (1.0 - skin) * 0.0015 + body * 0.0045 + broad * 0.006 + chew * 0.0013 + chew2 * 0.0008 + grain * 0.0005 + gran * 0.0006 - flake * 0.0032 - sill * 0.004 - pocket * 0.006 - ck * 0.006;
  h = min(h, 0.0);
  vec3 red = vec3(0.30, 0.122, 0.060), rust = vec3(0.20, 0.076, 0.040), buff = vec3(0.40, 0.224, 0.120), pale = vec3(0.46, 0.33, 0.215);
  vec3 base = mix(mix(red, rust, ss(0.55, 1.0, r.x)), buff, 0.65 * ss(0.6, 1.0, r3.x));
  float bed = rnd(vec2(mod(bedi, 10.0), 9.0), P256, 25.0).x; bed = mix(0.5, bed, across);
  alb = mix(base, rust, 0.15 * ss(0.4, 0.9, l1) * skin); alb = mix(alb, buff, 0.16 * ss(0.45, 0.85, l2) * skin);
  alb = mix(alb, pale, 0.34 * ss(0.62, 0.7, bed)); alb *= mix(0.86, 1.1, bed); /* whole beds, a hand to two feet thick, differ a little */
  alb *= 1.2 * (1.0 + broad * 0.14 + body * 0.24 + chew * 0.13 + chew2 * 0.18 + grain * 0.24);
  alb = mix(alb, pale, gran * 0.28); alb = mix(alb, rust * 0.45, dark * 0.28);
  alb = mix(alb, alb * vec3(1.16, 1.12, 1.08), flake * 0.7); alb = mix(alb, buff, lip * 0.35);
  alb = mix(alb, rust * 0.45, pocket * 0.4 + ck * 0.5 + sill * 0.3);
  float var = ss(0.1, 0.75, fb5(p * vec2(13, 20), vec2(13, 20), 46.0) + r3.y * 0.7 - 0.45) * (1.0 - flake); alb = mix(alb, vec3(0.085, 0.042, 0.029), var * 0.34);
  rough = 0.97 + body * 0.03 - var * 0.05; mask = vec2(pocket, 0.0);
}
#else
void surf(vec2 p){
  /* Rock that has parted along its joints into metre-high blocks, each showing its own beds. */
  float ry = p.y * 6.0, row = floor(ry), fy = ry - row;
  float n = 3.0 + floor(rnd(vec2(7, row), P256, 1.0).x * 2.0);
  vec3 s = splitRow(p.x * n, n, row, 0.7, 2.0);
  float x = p.x * n; if (x < s.x) x += n; if (x > s.y) x -= n;
  vec2 L = vec2(x - s.x, fy) * vec2(TILE / n, 1.0), S = vec2(s.y - s.x, 1.0) * vec2(TILE / n, 1.0);
  vec2 id = vec2(s.z, row); vec4 r = rnd(id, P256, 5.0), r2 = rnd(id, P256, 6.0), r3 = rnd(id, P256, 7.0);
  vec2 q = L + r.xy * 90.0, e = min(L, S - L);
  float broad = fb3(q * 1.7, P256, 10.0), body = fb5(q * 6.5, P256, 14.0), chew = gn(q * 31.0, P256, 20.0), chew2 = gn(q * 77.0, P256, 21.0), grain = gn(q * 240.0, P256, 22.0);
  float d = blockEdge(e, 0.02 + 0.07 * r.z * r.z) - 0.004 + fb3(q * 5.0, P256, 24.0) * 0.012 + chew * 0.003 + chew2 * 0.0015;
  d -= ss(0.2, 0.6, fb2(q * 8.0, P256, 27.0)) * 0.03 * ss(0.1, 0.0, d);
  /* Two sets of cross-beds: the upper one cuts the lower off along a gentle surface. */
  float cutY = 0.25 + 0.5 * r2.x + (L.x - S.x * 0.5) * (r2.y - 0.5) * 0.25 + gn(vec2(q.x * 1.1, 3.0), P256, 28.0) * 0.05, upper = step(cutY, L.y);
  float an = mix((r3.x - 0.5) * 0.75, (r3.y - 0.5) * 0.35, upper), above = upper > 0.5 ? L.y - cutY : L.y;
  vec2 bd = rot(an) * q; float lam = (bd.y - 0.06 * an * exp(-above * 9.0) + gn(vec2(bd.x * 0.8, bd.y * 1.5), P256, 29.0) * 0.022 + body * 0.016) / 0.05 + upper * 37.0;
  float l1 = v1(lam, 256.0, 30.0), l2 = v1(lam * 0.23, 256.0, 31.0), l3 = v1(lam * 3.1, 256.0, 32.0);
  float skin = ss(-0.5, 0.45, fb3(q * vec2(2.6, 4.0), P256, 33.0) + chew * 0.2 + (r3.z - 0.35)); /* 0 where a crumbling skin hides the beds */
  float hard = mix(0.5, l2 * 0.45 + l1 * 0.38 + l3 * 0.17, 0.15 + 0.85 * skin);
  float cut = ss(0.009, 0.0, abs(L.y - cutY + chew * 0.004)) * ss(-0.3, 0.3, gn(q * 3.0, P256, 34.0));
  vec4 v = vor(q * vec2(4.0, 6.0) + vec2(chew, chew2) * 0.08, P256, 0.9, 36.0);
  float pocket = ss(0.3, 0.12, v.x + chew2 * 0.04) * step(0.985, rnd(v.zw, P256, 37.0).x) * ss(0.6, 0.45, hard);
  vec2 jag = vec2(gn(q * 13.0, P256, 40.0), gn(q * 13.0, P256, 41.0)) * 0.03 + vec2(chew, chew2) * 0.006;
  float ck = ss(0.007, 0.0005, abs(gn(rot(r3.w * 3.0) * q * vec2(1.1, 0.6) + jag, P256, 42.0))) * step(0.66, r2.z);
  float gran = ss(0.3, 0.75, gn(q * 150.0, P256, 43.0) + grain * 0.3), dark = ss(0.35, 0.8, gn(q * 120.0, P256, 44.0));
  h = -0.007 - 0.006 * r2.w + (ss(0.15, 0.85, hard) - 0.5) * 0.004 - (1.0 - skin) * 0.002 + body * 0.005 + broad * 0.006 + chew * 0.0013 + chew2 * 0.0008 + grain * 0.0005 + gran * 0.0006 - cut * 0.005 - pocket * (0.008 + chew * 0.003) - ck * 0.006;
  h = min(h, 0.0); h += arris(d, 0.025 + 0.045 * r.w, 0.022);

  vec3 red = vec3(0.30, 0.118, 0.056), rust = vec3(0.20, 0.074, 0.038), buff = vec3(0.40, 0.222, 0.118), pale = vec3(0.46, 0.33, 0.215);
  vec3 base = mix(mix(red, rust, ss(0.55, 1.0, r.x)), buff, 0.65 * ss(0.6, 1.0, r3.z));
  alb = mix(base, rust, 0.15 * ss(0.4, 0.9, l1) * skin); alb = mix(alb, buff, 0.18 * ss(0.45, 0.85, l2) * skin);
  alb *= (0.8 + 0.36 * r2.w) * (1.0 + broad * 0.14 + body * 0.24 + chew * 0.12 + chew2 * 0.16 + grain * 0.2);
  alb = mix(alb, pale, gran * 0.24); alb = mix(alb, rust * 0.45, dark * 0.26);
  alb = mix(alb, rust * 0.45, pocket * 0.5 + ck * 0.6 + cut * 0.35);
  /* Desert varnish starts on the proudest faces of some blocks. */
  float var = ss(0.1, 0.75, fb5(q * vec2(2.2, 3.4), P256, 46.0) + r3.w * 0.7 - 0.45) * (1.0 - pocket); alb = mix(alb, vec3(0.085, 0.042, 0.029), var * 0.34);
  rough = 0.96 + body * 0.04 - var * 0.05;
  float m = ss(0.002, -0.002, d); h = mix(h, -0.031 + chew * 0.002 + body * 0.006 + grain * 0.0004, m); alb = mix(alb, vec3(0.265, 0.142, 0.08) * (0.85 + grain * 0.2 + body * 0.3), m); rough = mix(rough, 0.95, m);
  mask = vec2(pocket, m);
}
#endif`,
  finish: /* glsl */`
  alb *= mix(vec3(0.42, 0.36, 0.34), vec3(1.0), ss(0.3, 1.0, ao));
  /* Loose sand settles in the hollows and is a touch paler and yellower. */
  alb = mix(alb, vec3(0.38, 0.21, 0.115), ss(0.0, -0.007, wide) * 0.35);
  alb = mix(alb, alb * 1.2, ss(0.0003, 0.003, cav) * 0.5);`,
};

export const terracotta = {
  tile: 2.4, size: 1, depth: 0.014, shuffle: [8, 8, 0, 0], detail: 'stone',
  cut: { lane: 0 },
  glsl: /* glsl */`
void surf(vec2 p){
#ifdef CUT
  vec2 q = p * TILE, e = vec2(9.0), f = vec2(0.15), id = vec2(3, 5); vec4 r = vec4(vn(p * 3.0, vec2(3), 5.0).xy, 0.5, 0.5), r2 = vec4(vn(p * 3.0, vec2(3), 6.0).xyz, 0.5);
#else
  vec2 c = p * 8.0, id = floor(c), f = (c - id) * 0.3; vec4 r = rnd(id, P256, 1.0), r2 = rnd(id, P256, 2.0);
  vec2 q = f + r.xy * 90.0, e = min(f, 0.3 - f);
#endif
  float d = blockEdge(e, 0.009) - 0.0042 + gn(q * 14.0, P256, 5.0) * 0.0012 + gn(q * 55.0, P256, 6.0) * 0.0007;
  float ch = ss(0.18, 0.5, gn(q * 24.0, P256, 8.0) * 0.7 + gn(q * 60.0, P256, 9.0) * 0.3) * step(0.45, r2.x); d -= ch * 0.009 * ss(0.022, 0.0, d);
  float broad = fb2(q * 7.0, P256, 12.0), mid = fb5(q * 26.0, P256, 16.0), grain = gn(q * 420.0, P256, 22.0);
  /* Pressed by hand and struck off with a board: faint drag lines, a sagging middle. */
  vec2 t = rot(floor(r.z * 4.0) * 1.5708 + (r.w - 0.5) * 0.25) * q; float drag = gn(t * vec2(9.0, 260.0), P256, 24.0) * 0.6 + gn(t * vec2(5.0, 90.0), P256, 25.0) * 0.4;
  vec4 v = vor(q * 115.0, P256, 0.9, 28.0); float pit = ss(0.36, 0.12, v.x) * step(0.94, rnd(v.zw, P256, 29.0).x);
  float dish = -0.0016 * ss(0.0, 0.12, d);
  h = -0.0022 * r2.y + dish + broad * 0.0013 + mid * 0.0005 + drag * 0.00022 + grain * 0.00007 - pit * 0.0011;
  h += ((f.x - 0.15) * (r2.z - 0.5) + (f.y - 0.15) * (r2.w - 0.5)) * 0.012 - 0.001;
  h += arris(d, 0.007, 0.0045);
  vec3 a = vec3(0.335, 0.128, 0.067), b = vec3(0.25, 0.088, 0.05), o = vec3(0.43, 0.215, 0.115), burnt = vec3(0.115, 0.052, 0.038);
  alb = mix(a, b, r.x); alb = mix(alb, o, 0.8 * ss(0.68, 0.95, r2.z));
  float flash = ss(0.05, 0.7, broad + (r2.w - 0.55) * 1.7 + (f.x - 0.15) * (r.w - 0.5) * 6.0); alb = mix(alb, burnt, flash * 0.62);
  alb *= 0.96 + broad * 0.14 + mid * 0.2 + drag * 0.08 + grain * 0.1;
  float bloom = ss(0.15, 0.8, fb3(q * 10.0, P256, 34.0) + (r.y - 0.6)); alb = mix(alb, vec3(0.43, 0.36, 0.3), bloom * 0.32);
  alb = mix(alb, o * 0.95, ss(0.0, 1.0, ch) * ss(0.012, 0.0, d) * 0.7);
  rough = 0.76 + mid * 0.08 - flash * 0.16 + bloom * 0.1;
  float m = ss(0.0006, -0.0006, d), mg = gn(q * 190.0, P256, 40.0), mw = fb2(q * 28.0, P256, 41.0);
  h = mix(h, -0.0074 + mg * 0.0005 + mw * 0.001, m); alb = mix(alb, vec3(0.2, 0.172, 0.142) * (0.85 + mg * 0.2 + mw * 0.35), m); rough = mix(rough, 0.95, m);
  mask = vec2(flash, m);
}`,
  finish: /* glsl */`
  alb *= mix(vec3(0.5, 0.45, 0.42), vec3(1.0), ss(0.35, 1.0, ao));
  alb = mix(alb, alb * 1.25 + 0.01, ss(0.0001, 0.0012, cav) * 0.45);`,
};

export const sand = {
  tile: 3, size: 1, depth: 0.02, detail: 'sand', warp: 0.55,
  glsl: /* glsl */`
void surf(vec2 p){
  float broad = fb2(p * vec2(2, 3), vec2(2, 3), 1.0), mid = fb3(p * vec2(5, 9), vec2(5, 9), 5.0), sm = gn(p * vec2(17, 29), vec2(17, 29), 8.0);
  /* Wind ripples: gentle on the windward side, steep in the lee, crests that fork and end. */
  float ph = p.y * 26.0 + broad * 2.1 + mid * 0.75 + sm * 0.12, t = fract(ph);
  float rise = 0.68, k = t < rise ? t / rise : 1.0 - (t - rise) / (1.0 - rise);
  float wave = k * k * (3.0 - 2.0 * k), amp = 0.55 + 0.45 * ss(-0.5, 0.5, fb2(p * vec2(6, 5), vec2(6, 5), 12.0));
  float small = sin(6.2832 * (p.y * 97.0 + broad * 4.0 + mid * 2.5 + sm)) * 0.5 + 0.5;
  float g1 = gn(p * 620.0, vec2(620), 16.0), g2 = rnd(floor(p * 1024.0), vec2(1024), 17.0).x - 0.5;
  h = -0.012 + wave * 0.0098 * amp + small * 0.0006 * (1.0 - wave) + broad * 0.004 + mid * 0.0012 + g1 * 0.00028 + g2 * 0.0002;
  vec3 a = vec3(0.415, 0.262, 0.158), b = vec3(0.335, 0.187, 0.105);
  alb = mix(a, b, sat(0.5 + mid * 0.45 + broad * 0.3));
  /* Coarse pale grains ride the crests, dark heavy ones collect in the troughs. */
  alb *= 0.9 + 0.2 * wave; alb = mix(alb, vec3(0.13, 0.085, 0.06), 0.28 * ss(0.35, 0.0, wave) * ss(-0.1, 0.4, g1 + sm * 0.5));
  alb *= 1.0 + g1 * 0.16 + g2 * 0.3; alb = mix(alb, vec3(0.55, 0.45, 0.34), step(0.46, g2) * 0.4);
  rough = 0.94 - step(0.47, g2) * 0.25;
}`,
  finish: 'alb *= mix(vec3(0.6, 0.53, 0.5), vec3(1.0), ss(0.45, 1.0, ao));',
};

export const basalt = {
  tile: 4, size: 1, depth: 0.055, detail: 'stone',
  cut: { lane: 0 },
  /** The cut set has two halves: u from 0 to `split` metres is the side of a column, with the cross fractures at these heights (metres of v), the rest is broken top. */
  split: 2, cross: [0.16, 0.84, 1.36, 2.3, 3.22],
  glsl: /* glsl */`
#ifdef CUT
/* Bare rock, for columns whose joints are real. Everything is as wide as it is high: stretched along the column, pores and grain turn into
   the fibres of timber. What runs across a column side are the chisel marks, bands a hand wide left by each advance of the cooling crack. */
void surf(vec2 p){
  float side = ss(0.0, 0.01, p.x) * ss(0.5, 0.49, p.x);
  float broad = fb3(p * 9.0, vec2(9), 26.0), mid = fb5(p * 50.0, vec2(50), 30.0), mott = fb3(p * vec2(21, 19), vec2(21, 19), 35.0), grain = gn(p * 920.0, vec2(920), 36.0), g2 = gn(p * 380.0, vec2(380), 37.0);
  /* Weathering rind, pale grey, and scars where it has flaked off the dark rock. */
  float fl = 0.62 - 1.9 * abs(gn(p * vec2(15, 17) + vec2(mid, mott) * 0.25, vec2(15, 17), 40.0)) - 0.9 * abs(gn(p * vec2(33, 31), vec2(33, 31), 41.0)) - 0.45 + 0.5 * fb2(p * vec2(9, 8), vec2(9, 8), 42.0) + g2 * 0.02, scar = ss(0.25, 0.27, fl) * mix(0.35, 1.0, side), lip = scar * ss(0.32, 0.26, fl);
  /* Chisel marks. Each band is a shallow scallop, smooth below and hackly above; they fade in and out along the face. */
  float by = p.y * 56.0 + gn(p * vec2(10, 14), vec2(10, 14), 50.0) * 0.4 + gn(p * vec2(90, 60), vec2(90, 60), 51.0) * 0.1, bi = floor(by), bf = by - bi; vec4 br = rnd(vec2(mod(bi, 56.0), 7.0), P256, 52.0);
  float bg = side * (0.35 + 0.65 * br.x) * ss(-0.45, 0.25, gn(p * vec2(10, 13), vec2(10, 13), 53.0) + br.y * 0.5 - 0.2) * (1.0 - scar * 0.6);
  float scal = pow(abs(bf * 2.0 - 1.0), 1.6), hack = gn(p * vec2(300, 420), vec2(300, 420), 54.0) * ss(0.35, 0.9, bf) * ss(1.0, 0.93, bf);
  /* Ball-and-socket cross fractures. */
  float fr = 0.0, fa = 9.0, faint = 9.0; for (int k = 0; k < 5; k++){ float c = k == 0 ? 0.16 : k == 1 ? 0.84 : k == 2 ? 1.36 : k == 3 ? 2.3 : 3.22; float e = abs(p.y * TILE - c + gn(vec2(p.x * 12.0, float(k)), vec2(12, 256), 56.0) * 0.006 + mid * 0.004); if (k == 1 || k == 3) faint = min(faint, e); else fa = min(fa, e); }
  fa += (1.0 - side) * 0.2; faint += (1.0 - side) * 0.2; fr = max(ss(0.0045, 0.002, fa), ss(0.0028, 0.0008, faint) * 0.65 * ss(-0.5, 0.1, mott)); fa = min(fa, faint + 0.006);
  float chip = ss(0.1, 0.5, gn(p * vec2(56, 50), vec2(56, 50), 57.0)) * 0.02;
  vec4 v = vor(p * vec2(210, 200), vec2(210, 200), 0.9, 38.0); vec4 vr = rnd(v.zw, P256, 44.0);
  float ves = ss(0.12 + 0.24 * vr.y, 0.05 + 0.16 * vr.y, v.x + g2 * 0.03) * step(mix(0.80, 0.955, side), vr.x) * ss(-0.35, 0.25, broad + mott * 0.4);
  /* Hairline cracks, on broken tops only: a side is a cooling crack already. */
  float hair = ss(0.012, 0.001, abs(gn(p * vec2(17, 15) + vec2(mid, mott) * 0.12, vec2(17, 15), 48.0))) * ss(0.1, 0.4, gn(p * vec2(9, 11), vec2(9, 11), 49.0)) * (1.0 - side);
  h = -0.008 + broad * mix(0.007, 0.0035, side) + mott * 0.0022 + mid * mix(0.0024, 0.0012, side) + g2 * 0.0004 + grain * 0.0002 - scar * 0.0028 - bg * (scal * 0.0026 - hack * 0.0007) - ves * 0.0026 - hair * 0.0025;
  h = min(h, 0.0); h += arris(fa - 0.003, 0.012 + chip, 0.007) - fr * 0.012;

  vec3 rind = mix(vec3(0.112, 0.113, 0.112), vec3(0.142, 0.139, 0.131), sat(0.5 + broad * 0.8)), fresh = vec3(0.058, 0.060, 0.064), top = mix(vec3(0.062, 0.063, 0.066), vec3(0.112, 0.111, 0.107), sat(0.5 + broad * 0.7 + mott * 0.5));
  alb = mix(mix(top, rind, side), fresh, scar * 0.42);
  alb *= 1.0 + mott * 0.2 + mid * 0.22 + g2 * 0.12 + grain * 0.2 + bg * (0.06 - scal * 0.13 + hack * 0.16);
  alb = mix(alb, vec3(0.16, 0.158, 0.15), lip * 0.4);
  /* Iron: in patches, and seeping out of the cross fractures. */
  float iron = ss(0.12, 0.62, fb5(p * vec2(8, 7), vec2(8, 7), 60.0) + ss(0.16, 0.0, fa) * 0.32 + mid * 0.12) * (1.0 - scar * 0.5);
  alb = mix(alb, vec3(0.150, 0.092, 0.052) * (1.0 + mid * 0.3 + grain * 0.2), iron * mix(0.34, 0.46, side));
  rough = 0.83 + mid * 0.07 - scar * 0.08 + ves * 0.1;
  /* Crustose lichen: small pale rosettes in company, a few of them orange. */
  vec4 li = vor(p * vec2(44, 46) + vec2(gn(p * 150.0, vec2(150), 62.0), gn(p * 150.0, vec2(150), 63.0)) * 0.16, vec2(44, 46), 0.95, 64.0); vec4 lr = rnd(li.zw, P256, 65.0);
  float rad = 0.14 + 0.34 * lr.y, on = step(0.55, lr.x) * ss(0.02, 0.3, fb2(p * vec2(6, 5), vec2(6, 5), 66.0) + lr.w * 0.2 - 0.08);
  float disc = on * ss(rad, rad - 0.05, li.x + g2 * 0.06), rim = disc * ss(rad - 0.16, rad - 0.05, li.x);
  disc *= mix(ss(-0.75, 0.0, g2 + grain * 0.6), 1.0, rim * 0.5) * (1.0 - fr);
  vec3 lc = lr.z < 0.62 ? vec3(0.31, 0.32, 0.285) : lr.z < 0.88 ? vec3(0.2, 0.215, 0.165) : vec3(0.33, 0.2, 0.06);
  alb = mix(alb, lc * (0.8 + 0.3 * rim + 0.2 * grain), disc * 0.8); h += disc * 0.0006; rough = mix(rough, 0.95, disc);
  alb *= 1.0 - ves * 0.55 - hair * 0.4; alb = mix(alb, vec3(0.016), fr * 0.85); rough = mix(rough, 0.95, fr);
  mask = vec2(ves, side);
}
#else
/* Column joints: Voronoi on a jittered hexagonal lattice (8 x 10 columns), distance to the nearest edge. */
vec2 site(vec2 c){ vec4 r = rnd(vec2(mod(c.x, 8.0), mod(c.y, 10.0)), P256, 3.0); return vec2(c.x + 0.5 * mod(c.y, 2.0) + (r.x - 0.5) * 0.42, c.y + (r.y - 0.5) * 0.42) * vec2(0.5, 0.4); }
void surf(vec2 p){
  vec2 x = p * TILE + vec2(fb3(p * 14.0, vec2(14), 5.0), fb3(p * 14.0, vec2(14), 8.0)) * 0.014 + vec2(gn(p * 90.0, vec2(90), 11.0), gn(p * 90.0, vec2(90), 12.0)) * 0.0028;
  vec2 b = floor(x / vec2(0.5, 0.4)), id = b, best = vec2(0); float a = 9.0;
  for (int k = 0; k < 9; k++){ vec2 c = b + vec2(float(k % 3) - 1.0, float(k / 3) - 1.0); c.x -= step(0.5, mod(c.y, 2.0)) * 0.0; vec2 s = site(c) - x; float d = dot(s, s); if (d < a){ a = d; id = c; best = s; } }
  float e = 9.0;
  for (int k = 0; k < 25; k++){ vec2 c = id + vec2(float(k % 5) - 2.0, float(k / 5) - 2.0); if (c == id) continue; vec2 s = site(c) - x, dd = s - best; e = min(e, dot(0.5 * (s + best), normalize(dd))); }
  id = vec2(mod(id.x, 8.0), mod(id.y, 10.0)); vec4 r = rnd(id, P256, 20.0), r2 = rnd(id, P256, 21.0);
  vec2 L = -best, q = L + r.xy * 90.0;
  float d = e - 0.0045 - 0.006 * r2.w + gn(q * 30.0, P256, 22.0) * 0.003;
  d -= ss(0.2, 0.6, fb2(q * 10.0, P256, 23.0)) * 0.022 * ss(0.07, 0.0, d);
  float broad = fb3(q * 4.5, P256, 26.0), mid = fb5(q * 17.0, P256, 30.0), grain = gn(q * 230.0, P256, 36.0);
  vec2 vw = vec2(gn(q * 130.0, P256, 37.0), gn(q * 130.0, P256, 39.0)) * 0.0024; vec4 v = vor((q + vw) * vec2(74.0, 96.0), P256, 0.95, 38.0), v2 = vor((q + vw) * vec2(26.0, 35.0), P256, 0.95, 40.0); float gas = fb2(q * 3.0, P256, 42.0) + r2.x - 0.45;
  float ves = ss(0.4, 0.14, v.x) * step(0.72 - 0.3 * sat(gas), rnd(v.zw, P256, 44.0).x) * ss(-0.35, 0.2, gas); ves = max(ves, ss(0.34, 0.12, v2.x) * step(0.88, rnd(v2.zw, P256, 45.0).x) * 1.3);
  float dish = (dot(L, L) / 0.06 - 0.4) * (r.z - 0.35) * 0.011;
  h = -0.004 - 0.015 * r2.y * r2.y + dish + dot(L, r2.zw - 0.5) * 0.035 + broad * 0.004 + mid * 0.0021 + grain * 0.00025 - ves * 0.0032;
  h = min(h, 0.0); h += arris(d, 0.03 + 0.02 * r.w, 0.02);
  float chisel = ss(0.02, 0.0, abs(gn(q * vec2(3.1, 2.3) + mid * 0.1, P256, 48.0))) * step(0.7, r.w); h -= chisel * 0.004;
  vec3 dark = vec3(0.036, 0.036, 0.039), grey = vec3(0.078, 0.077, 0.074), brown = vec3(0.075, 0.054, 0.04);
  alb = mix(dark, grey, sat(0.35 + broad * 0.6 + (r.x - 0.5) * 0.7)); alb = mix(alb, brown, 0.55 * ss(0.1, 0.8, fb3(q * 7.0, P256, 50.0) + (r2.z - 0.5)));
  alb *= 1.0 + mid * 0.3 + grain * 0.18; alb *= 1.0 - ves * 0.5;
  rough = 0.66 + mid * 0.13 + ves * 0.2 - broad * 0.08;
  float m = ss(0.002, -0.003, d); h = mix(h, -0.045 + fb2(q * 40.0, P256, 54.0) * 0.004, m); alb = mix(alb, vec3(0.022, 0.021, 0.02), m); rough = mix(rough, 0.95, m);
  mask = vec2(ves, 0.0);
}
#endif`,
  finish: /* glsl */`
  alb *= mix(vec3(0.4), vec3(1.0), ss(0.3, 1.0, ao));
  alb = mix(alb, alb * 1.4 + 0.01, ss(0.0003, 0.0025, cav) * 0.55);
  /* Rime grows where air is trapped: joints, pits and the lee of small steps. */
  float n = fb5(p * 24.0, vec2(24), 90.0), fine = gn(p * 500.0, vec2(500), 95.0), pat = fb2(p * 5.0, vec2(5), 97.0);
  float deep = ss(-0.003, -0.02, wide), f = deep * ss(-0.35, 0.35, pat + n * 0.5 + 0.12) + ss(0.35, 1.05, n * 0.8 + pat * 0.9) * 0.5; f *= (1.0 - mask.x) * (1.0 - 0.85 * mask.y);
  f = sat(f) * ss(-0.75, 0.3, fine + n * 0.6 + f * 0.7);
  alb = mix(alb, vec3(0.66, 0.71, 0.76) * mix(0.5, 1.0, ao), f * 0.78); rough = mix(rough, 0.82, f);`,
};

export const marble = {
  tile: 4, size: 1, depth: 0.006, shuffle: [4, 4, 0, 0], detail: 'polish',
  cut: { lane: 0 },
  glsl: /* glsl */`
float veins(vec2 q, float f, float w, float s){ vec2 u = q * f; u += vec2(fb5(u * 0.8, P256, s), fb5(u * 0.8, P256, s + 5.0)) * 0.5; return w / (w + abs(gn(u, P256, s + 10.0))); }
void surf(vec2 p){
#ifdef CUT
  vec2 q = rot(0.5) * p * TILE, e = vec2(9.0); vec4 r = vec4(vn(p * 3.0, vec2(3), 5.0).xy, 0.5, 0.5), r2 = vec4(vn(p * 3.0, vec2(3), 6.0).xyz, 0.5);
#else
  vec2 c = p * 4.0, id = floor(c), f = c - id; vec4 r = rnd(id, P256, 1.0), r2 = rnd(id, P256, 2.0);
  vec2 e = min(f, 1.0 - f), q = rot(0.5 + (r.z - 0.5) * 0.5 + floor(r.w * 2.0) * 3.1416) * f * vec2(1.0) + r.xy * 60.0;
#endif
  float d = blockEdge(e, 0.004) - 0.0013 + gn(q * 70.0, P256, 5.0) * 0.0004; d -= ss(0.5, 0.8, gn(q * 30.0, P256, 6.0)) * 0.004;
  vec2 g = q * vec2(1.0, 0.42);
  float cloud = fb5(g * 2.6 + fb3(g * 1.5, P256, 12.0) * 0.7, P256, 16.0), cry = vn(q * 330.0, P256, 24.0).x, fine = fb3(q * 45.0, P256, 25.0);
  float big = veins(g, 1.5, 0.018, 30.0), med = veins(g + 7.0, 3.4, 0.016, 50.0), hair = veins(g + 13.0, 8.0, 0.012, 70.0);
  float gate = ss(-0.3, 0.45, fb2(g * 2.0, P256, 90.0));
  alb = mix(vec3(0.68, 0.672, 0.65), vec3(0.47, 0.475, 0.48), sat(0.28 + cloud * 0.75));
  alb *= 0.95 + cry * 0.07 + fine * 0.05;
  alb = mix(alb, vec3(0.185, 0.19, 0.2), sat(big * big * 1.15) * 0.8); alb = mix(alb, vec3(0.24, 0.245, 0.25), med * med * gate * 0.62); alb = mix(alb, vec3(0.3, 0.29, 0.27), hair * hair * gate * 0.36);
  alb = mix(alb, vec3(0.4, 0.29, 0.15), big * ss(0.1, 0.6, fine + r2.x - 0.4) * 0.22);
  alb *= 0.93 + 0.12 * r2.y;
  float worn = fb3(q * 3.0, P256, 94.0);
  h = -0.0006 * r2.z + worn * 0.0002 - big * big * 0.00025 + (cry - 0.5) * 0.00002 + arris(d, 0.0025, 0.0016);
  rough = 0.24 + 0.1 * ss(-0.1, 0.6, worn) + (cry - 0.5) * 0.05 + big * 0.06;
  float m = ss(0.0006, -0.0006, d); h = mix(h, -0.0035, m); alb = mix(alb, vec3(0.2, 0.185, 0.16), m); rough = mix(rough, 0.9, m);
}`,
  finish: 'alb *= mix(vec3(0.6, 0.57, 0.52), vec3(1.0), ss(0.4, 1.0, ao));',
};

export const ice = {
  // Stored as data, not colour: r = crack sheets, g = bubbles, b = trapped white cloud. shader.js marches these in depth.
  tile: 4, size: 1, depth: 0.004, detail: 'scratch',
  glsl: /* glsl */`
float sheet(vec2 p, float f, float s, float w){
  vec2 u = p * f + vec2(fb3(p * f * 1.0, vec2(f), s), fb3(p * f * 1.0, vec2(f), s + 4.0)) * 0.42 + vec2(gn(p * f * 7.0, vec2(f * 7.0), s + 8.0), gn(p * f * 7.0, vec2(f * 7.0), s + 9.0)) * 0.05;
  vec2 i = floor(u), g = u - i, bc = vec2(0), bd = vec2(0); float a = 9.0, e = 9.0;
  for (int k = 0; k < 9; k++){ vec2 c = vec2(float(k % 3) - 1.0, float(k / 3) - 1.0), d = c + 0.5 + (rnd(i + c, vec2(f), s).xy - 0.5) * 0.9 - g; float q = dot(d, d); if (q < a){ a = q; bc = c; bd = d; } }
  for (int k = 0; k < 9; k++){ vec2 c = bc + vec2(float(k % 3) - 1.0, float(k / 3) - 1.0), d = c + 0.5 + (rnd(i + c, vec2(f), s).xy - 0.5) * 0.9 - g, q = d - bd; if (dot(q, q) > 1e-5) e = min(e, dot(0.5 * (d + bd), normalize(q))); }
  return exp(-e / (f * w));
}
void surf(vec2 p){
  float gate = fb3(p * 5.0, vec2(5), 60.0), gate2 = fb3(p * 9.0, vec2(9), 64.0);
  float c1 = sheet(p, 3.0, 1.0, 0.0011), c2 = sheet(p, 8.0, 20.0, 0.0006) * ss(-0.15, 0.35, gate), c3 = sheet(p, 21.0, 40.0, 0.00036) * ss(0.0, 0.45, gate2);
  float cr = max(c1, max(c2 * 0.85, c3 * 0.7));
  vec4 v = vor(p * 70.0, vec2(70), 0.95, 70.0), v2 = vor(p * 28.0, vec2(28), 0.95, 74.0); vec4 r = rnd(v.zw, P256, 72.0), r2 = rnd(v2.zw, P256, 76.0);
  float B = 0.0; float rad = 0.04 + 0.2 * r.x * r.x; B = step(0.97 - 0.6 * ss(0.12, 0.6, gate2), r.y) * ss(rad, rad * 0.75, v.x);
  rad = 0.05 + 0.17 * r2.x * r2.x; B = max(B, step(0.97 - 0.35 * ss(0.05, 0.5, gate), r2.y) * ss(rad, rad * 0.8, v2.x) * (0.6 + 0.4 * ss(rad * 0.5, rad * 0.95, v2.x)));
  float cloud = ss(0.05, 0.75, fb5(p * 6.0, vec2(6), 80.0) + gate * 0.25);
  alb = vec3(cr, B, cloud);
  /* Surface: scoured glassy ice with wind-frosted patches and cracks that break through as fine ridges. */
  float low = fb3(p * vec2(5, 7), vec2(5, 7), 90.0), rip = gn(p * vec2(38, 52), vec2(38, 52), 94.0);
  float fr = ss(0.02, 0.75, fb5(p * vec2(4, 6), vec2(4, 6), 96.0) + gn(p * 60.0, vec2(60), 101.0) * 0.1 + c1 * 0.2), fine = gn(p * 430.0, vec2(430), 104.0);
  /* Hoar: feathery needles, dense at the heart of a patch and thinning to single crystals. */
  float hoar = fb5(p * 80.0, vec2(80), 106.0) + fine * 0.35; fr = sat(ss(1.05 - fr * 1.5, 1.75 - fr * 1.5, hoar + 0.75) * 0.75 + fr * fr * 0.35);
  h = low * 0.0028 + rip * 0.0005 - c1 * 0.0009 - c2 * 0.0004 + fr * (0.0003 + fine * 0.00022);
  rough = mix(0.055 + 0.04 * ss(0.0, 0.6, rip + low), 0.52, fr) + c1 * 0.2; mask = vec2(fr, 0.0);
}`,
  finish: 'metal = mask.x; alb.b = max(alb.b * 0.75, 0.0);',
  metal: true, // alpha carries the frost mask instead of height
};
