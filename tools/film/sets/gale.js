// The last gale: a night sea, low racing cloud, rain, and Sallow Light turning in it. Shared by gale, tear and thrown.
//
//   const G = await gale(F, { wind: 35, lamp: [..], ... })     builds it (the game's own world is cleared away)
//   G.update(T, dt)                                            every moment, AFTER F.look(): T = seconds of this weather, dt = how many of them have passed
//   G.at(x, z, T)  -> { y, x, z, nx, nz }                      height of the sea over a point
//
// HOW IT IS MADE. The sea is three sheets of summed Gerstner waves (long, short, chop). Each sheet repeats over its own tile, so it is summed once a
// moment into a texture on the graphics card and used everywhere: for the mesh, the normals, the foam (where the surface folds) and the shadows the
// crests throw in the beam. Foam is remembered in a map of the water around the camera, on the water itself, so a crest leaves it behind.
// The beam is one function, spoke(p): sea, cloud, spray, rain and rock all ask it how much light they get, and air() adds what hangs in between.
// SPACE: metres, still water at y = 0. Compass bearings as in the rig: 0 = -Z, 90 = +X. `wind` is where the wind goes TO.
import * as THREE from 'three';
import { reflections } from '/src/render/world/gpu.js';

const D = Math.PI / 180, V3 = THREE.Vector3, U = (value) => ({ value });
export const dice = (seed) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const gauss = (r) => Math.sqrt(-2 * Math.log(1 - r() * 0.9999)) * Math.cos(6.2831853 * r());

// ---------------------------------------------------------------- waves
/** n waves with lengths between a and b metres, snapped so that they repeat over L. rms: root mean square height, or slope when bySlope. */
function sheet(L, a, b, n, { peak = 0, width = 0.4, spread = 30, seed = 1, wind = 0, rms = 1, bySlope = false }) {
  const r = dice(seed), out = [], K = 2 * Math.PI / L; let sum = 0;
  for (let i = 0; i < n; i++) {
    const lam = a * Math.pow(b / a, (i + r()) / n), th = wind * D + gauss(r) * spread * D, k0 = 2 * Math.PI / lam, m = Math.round(Math.sin(th) * k0 / K), q = Math.round(-Math.cos(th) * k0 / K);
    if (!m && !q) continue; const kx = m * K, kz = q * K, k = Math.hypot(kx, kz), l = 2 * Math.PI / k, am = (peak ? Math.exp(-((Math.log(l / peak) / width) ** 2)) : 1 / k * (0.6 + 0.8 * r()));
    out.push({ kx, kz, k, a: am, w: Math.sqrt(9.81 * k), p: r() * 6.2831853 }); sum += (bySlope ? am * k : am) ** 2 / 2;
  }
  const s = rms / Math.sqrt(sum); for (const w of out) w.a *= s; return out;
}

const NW = 64;
const SUM = /* glsl */`precision highp float; in vec2 vUv; uniform vec4 uW[${NW}]; uniform float uP[${NW}], uL; uniform int uN; layout(location = 0) out vec4 o0; layout(location = 1) out vec4 o1;
void main() { vec2 p = vUv * uL; vec4 a = vec4(0.0), b = vec4(0.0);
  for (int i = 0; i < uN; i++) { vec4 w = uW[i]; float f = dot(w.xy, p) + uP[i], s = sin(f), c = cos(f); vec2 d = w.xy / w.w; // sharpened towards the crests: x + d * a * sin
    a += vec4(-d.x * w.z * s, w.z * c, -d.y * w.z * s, -d.x * w.y * w.z * c); b += vec4(-w.xy * w.z * s, -d.x * w.x * w.z * c, -d.y * w.y * w.z * c); }
  o0 = a; o1 = b; }`;
const QUAD = 'out vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }';

// ---------------------------------------------------------------- GLSL everybody shares
const AIR = /* glsl */`
#define PI 3.14159265
uniform vec3 uLampAt, uNight, uMoonDir, uMoonCol, uBeamCol; uniform float uAng, uStep, uBeam, uThick, uTime, uTilt, uShaft, uSpume, uCoreW; uniform vec2 uWind;
float sat(float x) { return clamp(x, 0.0, 1.0); }
float h12(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float vnoise(vec2 x) { vec2 i = floor(x), f = x - i; f = f * f * (3.0 - 2.0 * f); return mix(mix(h12(i), h12(i + vec2(1, 0)), f.x), mix(h12(i + vec2(0, 1)), h12(i + vec2(1, 1)), f.x), f.y); }
float fbm2(vec2 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++) { s += a * vnoise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p; a *= 0.5; } return s; }
/* how far off the middle of the nearest arm of light, in radians */
float offArm(vec2 d) { float a = atan(d.x, -d.y) - uAng; return a - uStep * floor(a / uStep + 0.5); }
/* brightness of the beam at a point */
float spoke(vec3 p) { vec3 d = p - uLampAt; float r = length(d.xz), a = offArm(d.xz), e = d.y / max(r, 1.0) - uTilt;
  float core = exp(-a * a / uCoreW) * exp(-e * e / 0.020), skirt = 0.10 * exp(-a * a / 0.030) * exp(-e * e / 0.06);
  return uBeam * (core + skirt) * exp(-r * uThick * 0.6) / (0.16 + r * r / 160000.0); }
/* what the beam lights up in the wet air along a line of sight. Each arm is met where the line crosses its plane. */
vec3 shaft(vec3 ro, vec3 rd, float far) { float sum = 0.0; vec2 L = uLampAt.xz - ro.xz;
  for (int i = 0; i < 4; i++) { float an = uAng + float(i) * uStep; if (float(i) * uStep > 6.2) break; vec2 d = vec2(sin(an), -cos(an)); float c = rd.x * d.y - rd.z * d.x, sc = abs(c) < 0.02 ? (c < 0.0 ? -0.02 : 0.02) : c, t = (L.x * d.y - L.y * d.x) / sc;
    vec3 p = ro + rd * clamp(t, 0.0, far); float s = dot(p.xz - uLampAt.xz, d); if (s < -4.0) continue; float e = (p.y - uLampAt.y) / max(s, 4.0) - uTilt;
    for (int j = 0; j < 2; j++) { float w = j == 0 ? 0.070 : 0.18, th = min(1.77 * w * (s + 6.0) / abs(sc), 420.0), seen = sat(0.5 + t / th) * sat(0.5 + (far - t) / th);
      float ph = 0.35 + 2.2 * pow(sat(dot(vec3(d.x, 0.0, d.y), -rd)), 4.0);
      sum += (j == 0 ? 1.0 : 0.055) * smoothstep(-4.0, 170.0, s) * seen * th * exp(-e * e / (j == 0 ? 0.0100 : 0.05)) * ph * exp(-(s * 0.6 + max(t, 0.0)) * uThick) / (0.10 + s * s / 160000.0); } }
  return uBeamCol * uBeam * uShaft * sum / (1.0 + sum * uShaft * uThick * 0.9) * uThick; }
vec3 haze(vec3 rd) { float m = pow(sat(dot(normalize(rd.xz), normalize(uMoonDir.xz)) * 0.5 + 0.5), 3.0); return uNight * (0.55 + 0.9 * m) + uMoonCol * 0.012 * m; }
vec3 air(vec3 c, vec3 p, vec3 eye) { vec3 v = p - eye; float d = length(v); v /= d; float lo = exp(-max(p.y + 4.0, 0.0) / 9.0), k = exp(-d * uThick * (1.0 + uSpume * lo)); return c * k + haze(v) * (1.0 - k) + shaft(eye, v, d); }
/* the clouded sky as the water sees it: broad strokes only */
vec3 skyBroad(vec3 d) { float up = max(d.y, 0.0); vec2 q = d.xz / (up + 0.18) * 0.55 - uWind * uTime * 0.05; float n = fbm2(q);
  float m = pow(sat(dot(d, uMoonDir)), 5.0); vec3 c = mix(haze(d), uNight * (0.35 + 1.1 * n * n) + uMoonCol * m * (0.05 + 0.35 * n * n), smoothstep(0.0, 0.22, up));
  float a = offArm(d.xz); return c; }
`;
const FOAMTEX = /* glsl */`precision highp float; in vec2 vUv; out vec4 o;
vec2 h2(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
float vn(vec2 x, float per) { vec2 i = floor(x), f = x - i; f = f * f * (3.0 - 2.0 * f); 
  #define R(a) h2(mod(i + a, per) + 7.0).x
  return mix(mix(R(vec2(0)), R(vec2(1, 0)), f.x), mix(R(vec2(0, 1)), R(vec2(1, 1)), f.x), f.y); }
vec2 wor(vec2 x, float per, float s) { vec2 i = floor(x), f = x - i; float a = 9.0, b = 9.0; for (int k = 0; k < 9; k++) { vec2 g = vec2(k % 3 - 1, k / 3 - 1), d = g + h2(mod(i + g, per) + s) - f; float q = dot(d, d); if (q < a) { b = a; a = q; } else if (q < b) b = q; } return sqrt(vec2(a, b)); }
void main() { vec2 w = vec2(vn(vUv * 9.0, 9.0) + 0.5 * vn(vUv * 22.0, 22.0), vn(vUv * 9.0 + 3.3, 9.0) + 0.5 * vn(vUv * 22.0 + 1.7, 22.0)) * 0.085;
  vec2 p = vUv + w; float web = 0.0, amp = 0.0, bub = 0.0;
  for (int i = 0; i < 4; i++) { float f = 6.0 * pow(2.1, float(i)); f = floor(f); vec2 c = wor(p * f, f, float(i) * 13.0); float a = pow(0.72, float(i)); web += a * (1.0 - smoothstep(0.0, 0.34, c.y - c.x)); amp += a; }
  web /= amp; for (int i = 0; i < 2; i++) { float f = i == 0 ? 64.0 : 128.0; vec2 c = wor(vUv * f, f, 40.0 + float(i)); bub += (i == 0 ? 0.6 : 0.4) * smoothstep(0.15, 0.55, c.x); }
  float big = vn(vUv * 5.0, 5.0) * 0.6 + vn(vUv * 13.0, 13.0) * 0.4, fine = vn(vUv * 60.0, 60.0) * 0.5 + vn(vUv * 140.0, 140.0) * 0.5;
  o = vec4(web, bub, big, fine); }`;

// where the foam is made and how long it stays. r: white water, g: what is left of it
const MEMORY = /* glsl */`precision highp float; in vec2 vUv; out vec4 o; uniform sampler2D tOld; uniform vec4 uMap; uniform float uDt, uFold; uniform vec2 uWind;
SURF
void main() { vec2 p = uMap.xy + (vUv - 0.5) * uMap.z; Surf s = surf(p, vec3(uMap.w, uMap.w + 1.0, 4.0)); vec4 b = texture(tOld, vUv);
  float lead = dot(vec2(s.sl.x, s.sl.y), uWind);                   // white water tumbles down the front of a wave, not its back
  float n = texture(uFoamT, p / 31.0).b, make = smoothstep(uFold, uFold - 0.36, s.J + (n - 0.5) * 0.30 + 0.10 * lead) * smoothstep(-0.6, 2.2, s.P.y);
  o = vec4(max(b.r * exp(-uDt / 0.85), make), max(b.g * exp(-uDt / 6.5), make * 0.9), 0.0, 1.0); }`;

const SURF = /* glsl */`
uniform sampler2D uD0, uD1, uD2, uS0, uS1, uS2, uFoamT; uniform vec3 uTile; uniform float uChop, uLean, uPeaky, uWild;
struct Surf { vec3 P, N; vec2 sl; float J; };
Surf mk(vec2 p, vec4 d, vec4 s) { Surf r; vec2 D = d.xz * uChop + uWind * uLean * max(d.y, 0.0) * d.y * 0.1; r.P = vec3(p.x + D.x, d.y, p.y + D.y);
  vec2 g = uWind * uLean * 0.2 * max(d.y, 0.0); vec3 X = vec3(1.0 + s.z * uChop + g.x * s.x, s.x, d.w * uChop + g.y * s.x), Z = vec3(d.w * uChop + g.x * s.y, s.y, 1.0 + s.w * uChop + g.y * s.y);
  r.J = X.x * Z.z - X.z * Z.x; r.N = normalize(cross(Z, X)); if (r.N.y < 0.0) r.N = -r.N; r.sl = s.xy; return r; }
/* long waves: sharp crests and flat troughs; short ones: small in the troughs, wild on the crests */
Surf join(vec2 p, vec4 d0, vec4 s0, vec4 d1, vec4 s1, vec4 d2, vec4 s2) { s0.xy *= 1.0 + 2.0 * uPeaky * d0.y; float wild = mix(0.50, uWild, smoothstep(-4.0, 6.5, d0.y)); d0.y += uPeaky * d0.y * d0.y; return mk(p, d0 + (d1 + d2) * wild, s0 + (s1 + s2) * wild); }
Surf surf(vec2 p, vec3 lod) { vec2 a = p / uTile.x, b = p / uTile.y, c = p / uTile.z; return join(p, textureLod(uD0, a, lod.x), textureLod(uS0, a, lod.x), textureLod(uD1, b, lod.y), textureLod(uS1, b, lod.y), textureLod(uD2, c, lod.z), textureLod(uS2, c, lod.z)); }
`;

const SEA_V = /* glsl */`${AIR}${SURF}
uniform vec4 uGrid; uniform vec2 uYaw; uniform vec2 uCells; varying vec2 vG; varying vec3 vP; varying float vH;
void main() { float r = uGrid.x * pow(uGrid.y / uGrid.x, position.y), a = uYaw.x + (position.x - 0.5) * uYaw.y; vec2 p = uGrid.zw + vec2(sin(a), -cos(a)) * r;
  float sp = r * max(log(uGrid.y / uGrid.x) / uCells.y * 0.6, uYaw.y / uCells.x); vec3 lod = max(vec3(0.0), log2(sp * 512.0 / uTile));
  Surf s = surf(p, lod); vG = p; vP = s.P; vH = s.P.y; gl_Position = projectionMatrix * viewMatrix * vec4(s.P, 1.0); }`;
const SEA_F = /* glsl */`${AIR}${SURF}
uniform sampler2D uMemA, uMemB; uniform vec4 uMapA, uMapB, uBoat; uniform vec3 uDeep, uBoatCol; varying vec2 vG; varying vec3 vP; varying float vH;
vec2 memory(vec2 p) { vec2 a = (p - uMapA.xy) / uMapA.z + 0.5, b = (p - uMapB.xy) / uMapB.z + 0.5; float k = smoothstep(0.5, 0.46, max(abs(a.x - 0.5), abs(a.y - 0.5))); return mix(texture2D(uMemB, b).rg, texture2D(uMemA, a).rg, k); }
float shade(vec3 P, vec3 l, float r) { float o = 0.0, d = 2.5; for (int i = 0; i < 11; i++) { if (d > r * 0.8) break; vec3 q = P + l * d; vec2 g = q.xz - texture2D(uD0, q.xz / uTile.x).xz * uChop; float h = textureLod(uD0, g / uTile.x, 0.0).y; h += uPeaky * h * h + textureLod(uD1, g / uTile.y, 1.0).y; o = max(o, smoothstep(-0.02 * d, 0.03 * d + 0.35, h - q.y)); d *= 1.5; } return 1.0 - o; }
float ggx(vec3 N, vec3 V, vec3 l, float a) { vec3 H = normalize(V + l); float nh = sat(dot(N, H)), a2 = a * a, t = nh * nh * (a2 - 1.0) + 1.0, nl = sat(dot(N, l)), nv = max(dot(N, V), 0.05); float F = 0.02 + 0.98 * pow(1.0 - sat(dot(V, H)), 5.0); return a2 / (PI * t * t) * F * nl / (4.0 * mix(nl * nv, 1.0, a) + 0.05); }
void main() { vec3 E = cameraPosition, V = E - vP; float dist = length(V); V /= dist; vec2 a = vG / uTile.x, b = vG / uTile.y, cc = vG / uTile.z;
  vec2 rp = mat2(0.8, 0.6, -0.6, 0.8) * vG; vec4 fine = texture2D(uS2, rp / 3.1 + 0.3);
  vec4 sl = texture2D(uS2, cc); sl.xy += fine.xy * 0.55 * exp(-dist * 0.05);
  Surf s = join(vG, texture2D(uD0, a), texture2D(uS0, a), texture2D(uD1, b), texture2D(uS1, b), texture2D(uD2, cc), sl); vec3 N = s.N; if (dot(N, V) < 0.02) N = normalize(N + V * (0.03 - dot(N, V)));
  float rough = 0.10 + 0.16 * smoothstep(20.0, 500.0, dist);
  // foam: thick where it was just made, lace afterwards, and long lines down the wind
  vec2 m = memory(vG), w = vec2(dot(vG, uWind), dot(vG, vec2(-uWind.y, uWind.x))); vec4 f1 = texture2D(uFoamT, vG / 9.0), f2 = texture2D(uFoamT, rp / 2.3), f3 = texture2D(uFoamT, w / vec2(46.0, 8.5)), f4 = texture2D(uFoamT, w / vec2(17.0, 2.9) + 0.4);
  float web = f1.r * 0.62 + f2.r * 0.38, streak = smoothstep(0.50, 0.92, f3.b * 0.62 + f4.b * 0.34 + (f4.r - 0.4) * 0.35 + 0.10 * m.g), lace = m.g * 0.85 + streak * 0.42;
  float thick = smoothstep(0.30, 0.85, m.r + (web - 0.45) * 0.55 + (f1.b - 0.5) * 0.35), thin = smoothstep(1.0 - lace * 0.92, 1.18 - lace * 0.55, web + f2.a * 0.30 + (f1.b - 0.5) * 0.30) * (0.35 + 0.5 * lace);
  vec4 f5 = texture2D(uFoamT, rp / 0.83 + 0.7), f6 = texture2D(uFoamT, vG / 0.31); float close = exp(-dist * 0.045); float foam = sat(max(thick * mix(1.0, 0.62 + 0.55 * smoothstep(0.25, 0.75, f5.r * 0.6 + f6.g * 0.3 + f5.b * 0.3), close), thin)); vec3 Nf = normalize(N + vec3(f1.a + f2.b - 1.0 + (f5.b - f5.r) * close, 0.0, f1.b + f2.a - 1.0 + (f5.a - f6.r) * close) * 0.60 * thick);
  // light: the night, the moon behind the cloud, the beam, the boat's lamp
  vec3 toL = uLampAt - vP; float r = length(toL); vec3 l = toL / r; float I = spoke(vP), sh = I > 0.0015 ? shade(vP + vec3(0.0, 0.12, 0.0), l, r) : 0.0; vec3 B = uBeamCol * I * mix(0.035, 1.0, sh);
  vec3 R = reflect(-V, N); R.y = abs(R.y); float F = 0.02 + 0.98 * pow(1.0 - sat(dot(N, V)), 5.0) * (1.0 - 0.55 * smoothstep(30.0, 700.0, dist));
  float occ = smoothstep(-9.0, 5.0, vP.y) * 0.75 + 0.25; vec3 sky = (uNight * 1.15 + uMoonCol * 0.045) * (0.45 + 0.55 * N.y) + uMoonCol * 0.16 * sat(dot(N, uMoonDir) * 0.8 + 0.2);
  float crest = smoothstep(0.5, 6.5, vP.y) * sat(1.15 - s.J), through = pow(sat(dot(-V, l) * 0.5 + 0.5), 4.0);
  vec3 c = uDeep * (sky * 1.6 + B * 0.25) + vec3(0.014, 0.034, 0.036) * crest * (B * through * 7.0 + uMoonCol * 0.20) + skyBroad(R) * F * occ + B * ggx(N, V, l, rough) * 0.8;
  float bubbles = 0.62 + 0.38 * f2.g; vec3 foamC = vec3(0.70, 0.76, 0.78) * bubbles * (sky * occ + B * (0.30 * sat(dot(Nf, l) * 0.7 + 0.3) + 0.22 * through));
  c = mix(c, foamC, foam * 0.94);
  vec3 bl = uBoat.xyz - vP; float bd = dot(bl, bl); vec3 bn = bl / sqrt(bd); c += uBoatCol * uBoat.w * (sat(dot(N, bn)) * (0.02 + 0.4 * foam) + ggx(N, V, bn, 0.16)) * 60.0 / (bd + 30.0);
  gl_FragColor = vec4(air(c, vP, E), 1.0); }`;

// ---------------------------------------------------------------- cloud
const CLOUD = /* glsl */`precision highp float; precision highp sampler3D; in vec2 vUv; out vec4 o; uniform sampler3D tN; uniform mat4 uInv; uniform vec3 uEye; uniform float uJit, uBase, uTop, uCover, uSpeed;
${AIR}
float dens(vec3 p, bool fine) { vec3 q = p; q.xz -= uWind * uTime * uSpeed; float h = (p.y - uBase) / (uTop - uBase), prof = smoothstep(-0.15, 0.22, h) * smoothstep(1.0, 0.6, h);
  vec4 a = texture(tN, q / vec3(1150.0, 760.0, 1150.0)); float n = a.r * 0.68 + texture(tN, q / vec3(370.0, 260.0, 370.0) + 0.37).r * 0.32; float d = n - (1.0 - uCover) - (1.0 - prof) * 0.35;
  if (fine && d > -0.12) { vec3 r = q; r.xz += uWind * uTime * uSpeed * -0.25; d -= (texture(tN, r / 118.0).g - 0.35) * 0.20 + (texture(tN, r / 41.0).g - 0.4) * 0.09; } return sat(d * 3.2); }
void main() { vec4 h = uInv * vec4(vUv * 2.0 - 1.0, 1.0, 1.0); vec3 rd = normalize(h.xyz / h.w - uEye); vec3 col = vec3(0.0); float T = 1.0, first = 9000.0;
  if (rd.y > 0.006) { float lo = uBase - (uTop - uBase) * 0.15, a = max(0.0, (lo - uEye.y) / rd.y), b = min((uTop - uEye.y) / rd.y, a + 2600.0); float n = 44.0, st = (b - a) / n, t = a + st * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)) + uJit));
    if (a < 9000.0) for (float i = 0.0; i < n; i++) { vec3 p = uEye + rd * t; float d = dens(p, true); if (d > 0.002) { first = min(first, t); float s = d * 0.011 * st, k = exp(-s), up = dens(p + uMoonDir * 55.0, false), hgt = sat((p.y - uBase) / (uTop - uBase));
        float moon = exp(-up * 2.2 - d * 0.8) * (0.35 + 1.6 * pow(sat(dot(rd, uMoonDir)), 6.0)); vec3 L = uNight * (0.30 + 1.0 * hgt) + uMoonCol * moon * 0.30 + uBeamCol * spoke(vec3(p.x, uLampAt.y + max(p.y - uLampAt.y, 0.0) * 0.42, p.z)) * 0.55 * exp(-d * 0.7);
        float fog = exp(-t * uThick * 0.55); L = mix(haze(rd), L, fog); col += T * (1.0 - k) * L; T *= k; if (T < 0.02) break; } t += st; } }
  vec3 back = mix(haze(rd), uNight * 0.6 + uMoonCol * (0.10 * pow(sat(dot(rd, uMoonDir)), 8.0)), smoothstep(0.0, 0.25, rd.y)); col += T * back;
  col = mix(haze(rd), col, smoothstep(0.004, 0.05, rd.y)) + shaft(uEye, rd, min(first, 2500.0)); o = vec4(col, 1.0); }`;

function noise3(n = 64) {
  const r = dice(77), data = new Uint8Array(n * n * n * 4), lat = (p) => { const a = new Float32Array(p * p * p); for (let i = 0; i < a.length; i++) a[i] = r(); return a; }, S = (f) => f * f * (3 - 2 * f);
  const val = (a, p, x, y, z) => { x *= p; y *= p; z *= p; const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), u = S(x - i), v = S(y - j), w = S(z - k), g = (X, Y, Z) => a[((X + p) % p) + p * (((Y + p) % p) + p * ((Z + p) % p))], L = (q, s, f) => q + (s - q) * f; return L(L(L(g(i, j, k), g(i + 1, j, k), u), L(g(i, j + 1, k), g(i + 1, j + 1, k), u), v), L(L(g(i, j, k + 1), g(i + 1, j, k + 1), u), L(g(i, j + 1, k + 1), g(i + 1, j + 1, k + 1), u), v), w); };
  const pts = (p) => { const a = new Float32Array(p * p * p * 3); for (let i = 0; i < a.length; i++) a[i] = r(); return a; };
  const wor = (a, p, x, y, z) => { x *= p; y *= p; z *= p; const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z); let m = 9; for (let c = -1; c < 2; c++) for (let b = -1; b < 2; b++) for (let e = -1; e < 2; e++) { const o = 3 * (((i + e + p) % p) + p * (((j + b + p) % p) + p * ((k + c + p) % p))), dx = i + e + a[o] - x, dy = j + b + a[o + 1] - y, dz = k + c + a[o + 2] - z, d = dx * dx + dy * dy + dz * dz; if (d < m) m = d; } return Math.sqrt(m); };
  const A = [4, 8, 16, 32].map((p) => [p, lat(p)]), W = [5, 10].map((p) => [p, pts(p)]);
  for (let z = 0, o = 0; z < n; z++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++, o += 4) { const X = (x + 0.5) / n, Y = (y + 0.5) / n, Z = (z + 0.5) / n; let s = 0, a = 0.5; for (const [p, l] of A) { s += a * val(l, p, X, Y, Z); a *= 0.5; } const w = wor(W[0][1], 5, X, Y, Z) * 0.6 + wor(W[1][1], 10, X, Y, Z) * 0.4; data[o] = Math.min(255, Math.max(0, (s / 0.9375 - 0.2) / 0.6 * 255)); data[o + 1] = Math.min(255, w * 255); data[o + 2] = 0; data[o + 3] = 255; }
  const t = new THREE.Data3DTexture(data, n, n, n); t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}

// ---------------------------------------------------------------- spray torn off the crests, and rain
const DRIFT_V = /* glsl */`${AIR}
#define NL 30
uniform vec4 uW[NL]; uniform float uF[NL], uO[NL], uChop, uLean, uGust, uPeaky; uniform vec4 uField; uniform vec2 uYaw; attribute vec4 iA, iB; varying vec2 vC; varying float vA, vSeed, vAge; varying vec3 vP, vI;
void wave(vec2 p, float t, out vec3 P, out float g) { vec3 s = vec3(0.0); g = 0.0; for (int i = 0; i < NL; i++) { vec4 w = uW[i]; float f = dot(w.xy, p) - uO[i] * t + uF[i], S = sin(f); s += vec3(-w.x / w.w * w.z * S * uChop, w.z * cos(f), -w.y / w.w * w.z * S * uChop); g += -dot(w.xy, uWind) * w.z * S; } s.y += uPeaky * s.y * s.y; s.xz += uWind * uLean * max(s.y, 0.0) * s.y * 0.1; P = vec3(p.x, 0.0, p.y) + s; }
void main() { float life = 0.9 + 1.5 * iA.w, n = floor(uTime / life + iB.x), age = fract(uTime / life + iB.x), tb = (n - iB.x) * life, tau = age * life; vec4 h = fract(iA * (1.0 + mod(n, 97.0) * 0.61803) + n * vec4(0.123, 0.377, 0.711, 0.0));
  float r = uField.z * pow(uField.w / uField.z, sqrt(h.x)), a = uYaw.x + (h.y - 0.5) * uYaw.y; vec2 p = uField.xy + vec2(sin(a), -cos(a)) * r; vec3 P; float g;
  for (int i = 0; i < 4; i++) { wave(p, tb, P, g); p += uWind * clamp(g * 55.0, -16.0, 16.0); } wave(p, tb, P, g);
  float lat = dot(p, vec2(-uWind.y, uWind.x)), lon = dot(p, uWind); float str = smoothstep(3.0, 7.0, P.y) * smoothstep(0.20, 0.03, abs(g)) * smoothstep(0.42, 0.72, vnoise(vec2(lat * 0.055, lon * 0.02 + tb * 0.35)) * 0.7 + vnoise(vec2(lat * 0.21, tb * 0.8)) * 0.3); float U = uGust * (0.75 + 0.5 * h.z), run = U * (tau - (1.0 - exp(-2.2 * tau)) / 2.2) + 9.0 * tau;
  P.xz += uWind * run; P.y += 0.35 + (1.0 + 3.6 * iB.y * iB.y) * tau * exp(-tau * 0.8) - 1.6 * tau * tau * (1.0 - 0.6 * iB.y); float w1 = sin(tau * 5.0 + iB.z * 40.0); P.xz += vec2(-uWind.y, uWind.x) * w1 * 0.25 * tau;
  float size = (0.30 + 2.3 * sqrt(age) * (0.35 + iB.z)) * (0.75 + r * 0.004); vec3 E = cameraPosition, V = normalize(P - E); vec3 along = vec3(uWind.x, 0.06 - 0.10 * tau, uWind.y), ax = along - V * dot(along, V); float st = length(ax); ax = st > 0.05 ? ax / st : vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]); vec3 ay = cross(V, ax);
  float d = distance(P, E); vC = position.xy; vA = str * smoothstep(0.0, 0.10, age) * pow(1.0 - age, 1.3) * smoothstep(7.0, 45.0, d); vSeed = iB.w; vAge = age;
  P += (ax * position.x * (1.0 + 2.3 * st) + ay * position.y * 0.8) * size; vP = P; vec3 l = normalize(P - uLampAt); vI = uNight * 1.5 + uMoonCol * 0.10 + uBeamCol * spoke(P) * (0.12 + 0.75 * pow(sat(dot(l, -V)), 3.0));
  gl_Position = vA < 0.004 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(P, 1.0); }`;
const DRIFT_F = /* glsl */`${AIR} uniform sampler2D uFoamT; uniform float uDense; varying vec2 vC; varying float vA, vSeed, vAge; varying vec3 vP, vI;
void main() { float r = dot(vC, vC); if (r > 1.0) discard; vec2 q = vC * vec2(0.045, 0.20) + vSeed * vec2(7.3, 3.1); vec4 a = texture2D(uFoamT, q), b = texture2D(uFoamT, q * 3.3 + 0.2); float n = a.b * 0.50 + b.b * 0.35 + b.a * 0.30;
  float al = vA * smoothstep(1.0, 0.1, r) * smoothstep(0.55 + 0.20 * vAge, 0.95, n + 0.16 * (1.0 - r)) * uDense; if (al < 0.002) discard; float d = distance(vP, cameraPosition), k = exp(-d * uThick); gl_FragColor = vec4((vI * k + haze(normalize(vP - cameraPosition)) * (1.0 - k)) * al, al); }`;
const RAIN_V = /* glsl */`${AIR} uniform vec3 uVel, uEyeV; uniform float uBox, uLen, uPx, uWide; attribute vec4 iA; varying float vA; varying vec2 vC; varying vec3 vI;
void main() { vec3 E = cameraPosition, vel = uVel * (0.85 + 0.3 * iA.w); vec3 p = mod(iA.xyz * uBox + vel * uTime - E, uBox) - uBox * 0.5; float d = length(p); vec3 V = p / d, q = E + p; vec3 rel = vel - uEyeV, ax = normalize(rel), ay = normalize(cross(V, ax)); float w = max(uWide, d * uPx), dim = uWide / w;
  q += ax * position.x * length(rel) * uLen * 0.5 + ay * position.y * w; vC = position.xy; float edge = smoothstep(uBox * 0.5, uBox * 0.33, d) * smoothstep(0.35, 1.4, d); vec3 l = normalize(q - uLampAt); float g = 0.35 + 1.0 * vnoise(vec2(dot(q.xz, vec2(0.05, 0.09)) - uTime * 1.7, q.y * 0.06 + uTime * 0.4));
  vI = uNight * 2.0 + uMoonCol * 0.22 + uBeamCol * spoke(q) * (0.14 + 1.5 * pow(sat(dot(l, -V)), 6.0)); vA = edge * dim * g; gl_Position = projectionMatrix * viewMatrix * vec4(q, 1.0); }`;
const RAIN_F = /* glsl */`varying float vA; varying vec2 vC; varying vec3 vI; void main() { float a = vA * (1.0 - vC.y * vC.y) * (1.0 - vC.x * vC.x); gl_FragColor = vec4(vI * a, a * 0.5); }`;

// seas that break against something: uHit = x, y, z, moment; uHow = reach across (x), reach along (z), speed up, share of the wind
const BURST_V = /* glsl */`${AIR} uniform vec4 uHit[8], uHow[8]; uniform float uGust, uLife; attribute vec4 iA, iB; varying vec2 vC; varying float vA, vSeed, vAge; varying vec3 vP, vI;
void main() { int k = int(floor(iB.w * 7.999)); vec4 H = uHit[k], W = uHow[k]; float late = iA.w * iA.w * 0.45 * uLife, tau = uTime - H.w - late, life = (1.1 + 1.6 * iB.x) * uLife, age = tau / life; vC = position.xy; vSeed = iB.z; vAge = sat(age); vA = 0.0; vP = H.xyz; vI = vec3(0.0); gl_Position = vec4(2.0, 2.0, 2.0, 1.0); if (tau < 0.0 || age > 1.0 || W.z <= 0.0) return;
  float up = W.z * (0.25 + 0.75 * pow(iB.y, 1.6)) * (1.0 - 0.6 * abs(iA.x * 2.0 - 1.0)); vec3 v0 = vec3((iA.x - 0.5) * W.z * 0.5, up, (iA.y - 0.5) * W.z * 0.5), P = H.xyz + vec3((iA.x - 0.5) * W.x, 0.0, (iA.y - 0.5) * W.y); float dr = 0.9 + 1.2 * iA.z, g = (1.0 - exp(-dr * tau)) / dr; vec2 U = uWind * uGust * W.w;
  P.xz += v0.xz * g + U * (tau - g); P.y += v0.y * g - 9.8 / dr * (tau - g) * 0.85; float size = (0.25 + 1.9 * sqrt(max(age, 0.0)) * (0.3 + iB.x)) * (iA.z < 0.55 ? 0.42 : 1.0); vec3 E = cameraPosition, V = normalize(P - E), vel = vec3(v0.x * exp(-dr * tau) + U.x * (1.0 - exp(-dr * tau)), v0.y * exp(-dr * tau) - 9.8 / dr * (1.0 - exp(-dr * tau)), v0.z * exp(-dr * tau) + U.y * (1.0 - exp(-dr * tau)));
  vec3 ax = vel - V * dot(vel, V); float sp = length(ax); ax /= max(sp, 0.01); vec3 ay = cross(V, ax); float d = distance(P, E); vA = smoothstep(0.0, 0.05, age) * pow(1.0 - age, 1.2) * smoothstep(0.8, 4.0, d) * (iA.z < 0.55 ? 1.0 : 0.8); P += (ax * position.x * (1.0 + min(sp * 0.10, 2.4)) + ay * position.y * 0.75) * size; vP = P; vec3 l = normalize(P - uLampAt);
  vI = uNight * 1.7 + uMoonCol * 0.13 + uBeamCol * spoke(P) * (0.16 + 0.75 * pow(sat(dot(l, -V)), 3.0)); gl_Position = projectionMatrix * viewMatrix * vec4(P, 1.0); }`;

// ---------------------------------------------------------------- solid things far away: rock, tower, boat
const THING_V = 'attribute vec3 color; varying vec3 vP, vN, vC; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vP = w.xyz; vN = mat3(modelMatrix) * normal; vC = color; gl_Position = projectionMatrix * viewMatrix * w; }';
const THING_F = /* glsl */`${AIR} varying vec3 vP, vN, vC; uniform float uRock; void main() { vec3 N = normalize(vN), l = normalize(uLampAt - vP); vec3 al = vC; if (uRock > 0.5) { float n = fbm2(vec2(vP.x + vP.z * 0.7, vP.y * 2.2) * 0.16), n2 = fbm2(vec2(vP.x * 1.1 - vP.z, vP.y * 1.3) * 0.5); al *= 0.12 + n * 0.45 + n2 * 0.45; N = normalize(N + vec3(n - 0.5, n2 - 0.5, n2 - n) * 1.2); }
  vec3 c = al * (uNight * 1.4 * (0.6 + 0.4 * N.y) + uMoonCol * (0.05 + 0.22 * sat(dot(N, uMoonDir) * 0.8 + 0.2)) + uBeamCol * spoke(vP) * 0.32 * sat(dot(N, l)) * (1.0 - uRock)); if (vC.r > 1.5) c = vC; gl_FragColor = vec4(air(c, vP, cameraPosition), 1.0); }`;
const GLOW_V = 'uniform vec3 uAt; uniform float uSize, uPull; varying vec2 vC; varying vec3 vW; void main() { vec4 v = viewMatrix * vec4(uAt, 1.0); v.xyz *= 1.0 - uPull / length(v.xyz); vC = position.xy; vW = uAt; v.xy += position.xy * uSize; gl_Position = projectionMatrix * v; }';
const GLOW_F = /* glsl */`${AIR} uniform vec3 uCol; uniform float uPow, uCore; varying vec2 vC; varying vec3 vW; void main() { float r = length(vC); if (r > 1.0) discard; float g = (exp(-r * r / (uCore * uCore)) * 6.0 + 0.030 / (r * r * 14.0 + 0.05)) * smoothstep(1.0, 0.4, r); gl_FragColor = vec4(uCol * uPow * g * exp(-distance(vW, cameraPosition) * uThick), 0.0); }`;

/** Boxes, turned and lofted shapes with a colour each, in one mesh. */
export class Build {
  p = []; n = []; c = []; i = [];
  add(geo, color, m) { const g = geo.index ? geo : geo, b = this.p.length / 3, P = g.attributes.position, N = g.attributes.normal, v = new V3(), nm = m && new THREE.Matrix3().getNormalMatrix(m); for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i); if (m) v.applyMatrix4(m); this.p.push(v.x, v.y, v.z); v.fromBufferAttribute(N, i); if (m) v.applyMatrix3(nm).normalize(); this.n.push(v.x, v.y, v.z); this.c.push(...color); } if (g.index) for (const k of g.index.array) this.i.push(b + k); else for (let k = 0; k < P.count; k++) this.i.push(b + k); geo.dispose(); return this; }
  box(w, h, d, x, y, z, color, ry = 0, rx = 0, rz = 0) { return this.add(new THREE.BoxGeometry(w, h, d), color, new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')).setPosition(x, y, z)); }
  turn(pts, x, y, z, color, seg = 28) { return this.add(new THREE.LatheGeometry(pts.map(([r, h]) => new THREE.Vector2(r, h)), seg), color, new THREE.Matrix4().makeTranslation(x, y, z)); }
  done() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setIndex(this.i); return g; }
}

function tower() { // Sallow Light: the same proportions as in the game
  const b = new Build(), pts = [[6.6, 0], [6.6, 1.1], [5.5, 1.35]]; for (let i = 0; i <= 12; i++) { const t = i / 12; pts.push([3.25 + 2.05 * Math.pow(1 - t, 1.9), 1.35 + 23.6 * t]); }
  const lime = [0.62, 0.61, 0.57], st = [0.3, 0.29, 0.26], cu = [0.08, 0.12, 0.10], ir = [0.03, 0.03, 0.03]; b.turn(pts, 0, 0, 0, lime); b.turn([[3.25, 24.95], [3.7, 25.8], [4.9, 26.7], [4.9, 27.1], [2.5, 27.1], [2.5, 28.7], [2.3, 28.95]], 0, 0, 0, st); b.turn([[2.75, 32.1], [2.85, 32.35], [2.5, 33.2], [1.6, 34.1], [0.55, 34.6], [0.5, 35.2], [0.75, 35.5], [0.1, 36.1], [0.05, 38.2], [0, 38.2]], 0, 0, 0, cu);
  for (let i = 0; i < 8; i++) { const a = i / 8 * 6.2832; b.box(0.16, 3.2, 0.16, Math.sin(a) * 2.34, 30.5, Math.cos(a) * 2.34, ir, a); } for (let i = 0; i < 20; i++) { const a = i / 20 * 6.2832; b.box(0.1, 1.2, 0.1, Math.sin(a) * 4.7, 27.7, Math.cos(a) * 4.7, ir, a); } b.turn([[4.74, 28.25], [4.74, 28.35], [4.66, 28.35], [4.66, 28.25]], 0, 0, 0, ir);
  b.box(14.5, 4.2, 6.2, 21, 2, -1, lime, 0.22); { const g = new THREE.CylinderGeometry(3.9, 3.9, 15, 3); g.rotateZ(Math.PI / 2); b.add(g, [0.05, 0.055, 0.06], new THREE.Matrix4().compose(new V3(21, 5.4, -1), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0.22, 0)), new V3(1, 0.62, 0.9))); }
  for (const s of [-1, 1]) b.box(1.2, 2.6, 1.0, 21 + s * 6.4, 7.6, -1 - s * 1.4, lime, 0.22); return b.done();
}
/** A headland: dist(x, z) > 0 is land, in metres from the edge. */
function headland(len, wide, high, seed) {
  const r = dice(seed), nx = 260, nz = 90, P = [], C = [], I = [], L = new Float32Array(65536).map(() => r()), g = (x, y) => L[((x & 255) + (y & 255) * 256)], vn = (x, y) => { const i = Math.floor(x), j = Math.floor(y); let u = x - i, v = y - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); return (g(i, j) * (1 - u) + g(i + 1, j) * u) * (1 - v) + (g(i, j + 1) * (1 - u) + g(i + 1, j + 1) * u) * v; }, fb = (x, y) => vn(x, y) * 0.55 + vn(x * 2.1, y * 2.1) * 0.28 + vn(x * 4.3, y * 4.3) * 0.17, S = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) { const u = i / nx, x = -55 + Math.pow(u, 1.5) * len, z = (j / nz * 2 - 1) * wide; const w = 26 + (wide - 40) * S(-40, 320, x) + (fb(x * 0.02 + 5, z * 0.004) - 0.5) * 40, e = Math.min(w - Math.abs(z), (x + 46) * 0.8) + (fb(x * 0.06, z * 0.06) - 0.5) * 24, top = high * (0.86 + 0.5 * S(80, 500, x)) + (fb(x * 0.012, z * 0.02) - 0.5) * 9; const gully = Math.abs(fb(x * 0.035 + 31, z * 0.02) - 0.5) * 2, e2 = e + (gully - 0.25) * 34 + (fb(x * 0.011 + 3, 7.7) - 0.5) * 60, k = S(-4, 34, e2), led = k * 5 + fb(x * 0.05, z * 0.05) * 1.2, ter = (Math.floor(led) + S(0.35, 0.8, led - Math.floor(led))) / 5, pad = Math.exp(-(((x - 12) / 34) ** 4) - ((z / 16) ** 4)), rough = (fb(x * 0.16, z * 0.16) - 0.5) * 9 * (1 - k * 0.8) + (fb(x * 0.45, z * 0.45) - 0.5) * 3.5 * (1 - k * 0.7); let h = -6 + (top + 6) * Math.min(1.05, k * 0.45 + ter * 0.55) + rough * S(-8, 2, e2); h += (high - h) * pad * S(0, 12, e); P.push(x, e < -9 ? -8 : h, z); const v = 0.10 + 0.06 * fb(x * 0.1, z * 0.1); C.push(v, v * 0.98, v * 0.92); }
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1; I.push(a, c, b, b, c, c + 1); } const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); G.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); G.setIndex(I); G.computeVertexNormals(); return G;
}
/** A fishing boat of eleven metres, bow towards -Z. */
export function boat() {
  const b = new Build(), W = 22, H = 7, pos = [], idx = []; for (let i = 0; i <= W; i++) { const u = i / W, z = 5.6 - 11.2 * u, beam = 1.85 * Math.pow(Math.sin(Math.min(1, (1 - u) * 1.35 + 0.02) * Math.PI / 2), 0.8), sheer = 1.15 + 1.15 * Math.pow(u, 2.4) + 0.25 * (1 - u); for (let j = 0; j <= H * 2; j++) { const v = j / H - 1, a = Math.abs(v); pos.push(Math.sign(v) * beam * Math.pow(a, 0.55), -0.9 + (sheer + 0.9) * Math.pow(a, 1.9), z - 0.35 * a * u * u); } }
  for (let i = 0; i < W; i++) for (let j = 0; j < H * 2; j++) { const a = i * (H * 2 + 1) + j, c = a + H * 2 + 1; idx.push(a, a + 1, c, a + 1, c + 1, c); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); b.add(g, [0.05, 0.075, 0.095]);
  b.box(3.3, 0.1, 9.4, 0, 0.75, 0.6, [0.12, 0.10, 0.08]); b.box(2.1, 2.1, 2.5, 0, 1.75, 1.5, [0.36, 0.35, 0.32]); b.box(2.4, 0.12, 2.9, 0, 2.86, 1.5, [0.12, 0.12, 0.12]); for (const x of [-0.6, 0, 0.6]) b.box(0.42, 0.55, 0.06, x, 2.25, 0.24, [6, 3.2, 1.2]); for (const s of [-1, 1]) b.box(0.06, 0.55, 0.9, s * 1.06, 2.25, 1.2, [6, 3.2, 1.2]);
  b.box(0.13, 5.2, 0.13, 0, 3.2, -1.2, [0.1, 0.09, 0.08]); b.box(0.09, 0.09, 4.4, 0, 4.0, 0.9, [0.1, 0.09, 0.08], 0, 0.35); b.box(0.12, 3.4, 0.12, 0, 2.5, 4.4, [0.1, 0.09, 0.08]); return b.done();
}

// ---------------------------------------------------------------- the set
export async function gale(F, opts = {}) {
  const o = { wind: 35, yaw: 0, spread: 126, near: 0.5, far: 5200, hs: 13, peak: 98, shaft: 0.075, spume: 1.2, core: 0.0060, seed: 5, chop: 1.38, peaky: 0.040, wild: 1.75, lean: 0.16, fold: 0.80, lamp: [60, 72, -620], land: 1, high: 40, spokes: 4, turn: 11.2, phase: 0, tilt: -0.075, beam: 1.7, thick: 1 / 1500, moon: [-0.55, 0.42, -0.72], base: 115, top: 520, cover: 0.60, race: 60, gust: 25, drift: 30000, dense: 0.6, rain: 1, boat: false, ...opts };
  F.indoors({ float: o.float ?? false }); const r = F.renderer, scene = F.scene, root = new THREE.Group(); root.name = 'gale'; scene.add(root);
  const w = o.wind * D, wind = new THREE.Vector2(Math.sin(w), -Math.cos(w)), sheets = [
    { L: 640, w: sheet(640, 46, 230, 30, { peak: o.peak, width: 0.36, spread: 17, seed: o.seed, wind: o.wind, rms: o.hs / 4 }) },
    { L: 163, w: sheet(163, 5.5, 44, 56, { spread: 34, seed: o.seed + 1, wind: o.wind, rms: o.short ?? 0.150, bySlope: true }) },
    { L: 19.7, w: sheet(19.7, 0.45, 5.2, 64, { spread: 44, seed: o.seed + 2, wind: o.wind, rms: o.fine ?? 0.150, bySlope: true }) }];
  // ---- passes
  const tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)); const qm = new THREE.Mesh(tri); qm.frustumCulled = false; const qs = new THREE.Scene(), qc = new THREE.Camera(); qs.add(qm);
  const draw = (m, to) => { const ac = r.autoClear, sm = r.shadowMap.autoUpdate, old = r.getRenderTarget(); r.autoClear = false; r.shadowMap.autoUpdate = false; qm.material = m; r.setRenderTarget(to); r.render(qs, qc); r.setRenderTarget(old); r.autoClear = ac; r.shadowMap.autoUpdate = sm; };
  const pass = (fragmentShader, uniforms) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: QUAD, fragmentShader, uniforms, depthTest: false, depthWrite: false, blending: THREE.NoBlending, toneMapped: false });
  const rt = (x, y, more) => new THREE.WebGLRenderTarget(x, y, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, ...more }), wrap = { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 8 };
  for (const s of sheets) { s.t = rt(512, 512, { count: 2, ...wrap }); s.u = { uW: U(Array.from({ length: NW }, (_, i) => { const q = s.w[i]; return q ? new THREE.Vector4(q.kx, q.kz, q.a, q.k) : new THREE.Vector4(0, 0, 0, 1); })), uP: U(new Array(NW).fill(0)), uL: U(s.L), uN: U(s.w.length) }; s.m = pass(SUM, s.u); }
  const foamT = rt(1024, 1024, { ...wrap, type: THREE.UnsignedByteType }); draw(pass(FOAMTEX, {}), foamT);
  const night = new THREE.Color(...(o.night ?? [0.0105, 0.0150, 0.0215])), S = {
    uD0: U(sheets[0].t.textures[0]), uD1: U(sheets[1].t.textures[0]), uD2: U(sheets[2].t.textures[0]), uS0: U(sheets[0].t.textures[1]), uS1: U(sheets[1].t.textures[1]), uS2: U(sheets[2].t.textures[1]), uFoamT: U(foamT.texture), uTile: U(new V3(640, 163, 19.7)), uChop: U(o.chop), uLean: U(o.lean), uPeaky: U(o.peaky), uWild: U(o.wild), uWind: U(wind),
    uLampAt: U(new V3(...o.lamp)), uNight: U(night), uMoonDir: U(new V3(...o.moon).normalize()), uMoonCol: U(new THREE.Color(...(o.moonColor ?? [0.30, 0.40, 0.52]))), uBeamCol: U(new THREE.Color(1.0, 0.84, 0.60)), uAng: U(0), uStep: U(2 * Math.PI / o.spokes), uBeam: U(o.beam), uThick: U(o.thick), uTime: U(0), uTilt: U(o.tilt), uShaft: U(o.shaft), uSpume: U(o.spume), uCoreW: U(o.core) };
  // ---- foam memory: [x, z, size], near and far
  const mem = [[o.near2 ?? 300, 2048], [1800, 1024]].map(([size, n]) => { const c = o.foamAt ?? [Math.sin(o.yaw * D) * size * 0.42, -Math.cos(o.yaw * D) * size * 0.42], map = new THREE.Vector4(c[0], c[1], size, Math.max(0, Math.log2(size / n / 1.25))), a = rt(n, n, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 8 }), b = rt(n, n, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 8 }), u = { ...S, tOld: U(null), uMap: U(map), uDt: U(0), uFold: U(o.fold) }; return { a, b, map, u, m: pass(MEMORY.replace('SURF', SURF), u) }; });
  for (const m of mem) for (const t of [m.a, m.b]) { r.setRenderTarget(t); const c = r.getClearColor(new THREE.Color()), al = r.getClearAlpha(); r.setClearColor(0, 1); r.clear(true, false, false); r.setClearColor(c, al); r.setRenderTarget(null); }
  // ---- sky
  const size = F.g.pipeline.internalSize, sky = rt(Math.ceil(size.x / 2), Math.ceil(size.y / 2)), skyU = { ...S, tN: U(noise3()), uInv: U(new THREE.Matrix4()), uEye: U(new V3()), uJit: U(0), uBase: U(o.base), uTop: U(o.top), uCover: U(o.cover), uSpeed: U(o.race) }, skyM = pass(CLOUD, skyU);
  const mesh = (g, m, order = 0) => { const x = new THREE.Mesh(g, m); x.frustumCulled = false; x.renderOrder = order; root.add(x); return x; };
  mesh(tri, new THREE.ShaderMaterial({ vertexShader: 'void main() { gl_Position = vec4(position.xy, 1.0, 1.0); }', fragmentShader: 'uniform sampler2D tS; uniform vec2 uR; void main() { vec2 q = gl_FragCoord.xy / uR, e = 2.0 / uR; vec3 c = vec3(0.0); for (int i = 0; i < 9; i++) { vec2 g = vec2(i % 3 - 1, i / 3 - 1); c += texture2D(tS, q + g * e).rgb * (g.x == 0.0 ? 2.0 : 1.0) * (g.y == 0.0 ? 2.0 : 1.0); } gl_FragColor = vec4(c / 16.0, 1.0); }', uniforms: { tS: U(sky.texture), uR: U(size) }, depthWrite: false, depthFunc: THREE.LessEqualDepth }), -20);
  // ---- sea
  const cols = o.cols ?? 620, rows = o.rows ?? 1050, sg = new THREE.BufferGeometry(); { const p = new Float32Array((cols + 1) * (rows + 1) * 3), ix = new Uint32Array(cols * rows * 6); let k = 0; for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) { p[k++] = i / cols; p[k++] = j / rows; p[k++] = 0; } k = 0; for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const a = j * (cols + 1) + i, b = a + 1, c = a + cols + 1; ix[k++] = a; ix[k++] = b; ix[k++] = c; ix[k++] = b; ix[k++] = c + 1; ix[k++] = c; } sg.setAttribute('position', new THREE.BufferAttribute(p, 3)); sg.setIndex(new THREE.BufferAttribute(ix, 1)); }
  const seaU = { ...S, uGrid: U(new THREE.Vector4(o.near, o.far, 0, 0)), uYaw: U(new THREE.Vector2(o.yaw * D, o.spread * D)), uCells: U(new THREE.Vector2(cols, rows)), uMemA: U(null), uMemB: U(null), uMapA: U(mem[0].map), uMapB: U(mem[1].map), uBoat: U(new THREE.Vector4(0, 0, 0, 0)), uBoatCol: U(new THREE.Color(1, 0.52, 0.18)), uDeep: U(new THREE.Color(0.012, 0.036, 0.040)) };
  const sea = mesh(sg, new THREE.ShaderMaterial({ vertexShader: SEA_V, fragmentShader: SEA_F, uniforms: seaU, side: THREE.DoubleSide }), -10); sea.visible = o.sea ?? true;
  // ---- far things
  const thing = (g, rock = 0) => new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: THING_V, fragmentShader: THING_F, uniforms: { ...S, uRock: U(rock) }, side: THREE.DoubleSide }));
  const add = { transparent: true, side: THREE.DoubleSide, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor }, plane = new THREE.PlaneGeometry(2, 2);
  const glow = (col, size_, core, pull) => { const m = mesh(plane, new THREE.ShaderMaterial({ vertexShader: GLOW_V, fragmentShader: GLOW_F, uniforms: { ...S, uAt: U(new V3()), uSize: U(size_), uPull: U(pull), uCol: U(new THREE.Color(...col)), uPow: U(1), uCore: U(core) }, ...add }), 30); return m.material.uniforms; };
  if (o.land) { const y = o.lamp[1] - 30.4, t = thing(tower()); t.position.set(o.lamp[0], y, o.lamp[2]); const h = thing(headland(900, 190, y + 1.5, 3), 1); h.position.set(o.lamp[0], 0, o.lamp[2]); h.rotation.y = (o.landTurn ?? 0) * D; root.add(t, h); }
  const lampGlow = glow([1, 0.84, 0.6], o.glow ?? 60, 0.035, 6); lampGlow.uAt.value.set(...o.lamp);
  let craft = null, craftGlow = null; if (o.boat) { craft = thing(boat()); root.add(craft); craftGlow = glow([1, 0.50, 0.17], 9, 0.045, 0.6); }
  // ---- spray and rain
  const R = dice(o.seed + 40), many = (n, g, names) => { const G = new THREE.InstancedBufferGeometry(); G.index = g.index; G.setAttribute('position', g.attributes.position); for (const k of names) G.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(n * 4).map(() => R()), 4)); G.instanceCount = n; return G; };
  const L = sheets[0].w, driftU = { ...S, uW: U(Array.from({ length: 30 }, (_, i) => L[i] ? new THREE.Vector4(L[i].kx, L[i].kz, L[i].a, L[i].k) : new THREE.Vector4(0, 0, 0, 1))), uF: U(Array.from({ length: 30 }, (_, i) => L[i]?.p ?? 0)), uO: U(Array.from({ length: 30 }, (_, i) => L[i]?.w ?? 0)), uGust: U(o.gust), uDense: U(o.dense), uField: U(new THREE.Vector4(0, 0, 14, 900)), uYaw: seaU.uYaw };
  const drift = mesh(many(o.drift, plane, ['iA', 'iB']), new THREE.ShaderMaterial({ vertexShader: DRIFT_V, fragmentShader: DRIFT_F, uniforms: driftU, ...add }), 10);
  const vel = new V3(wind.x * 27, -9.5, wind.y * 27), eyeV = new V3(), rains = o.rain ? [[13, 6500, 0.0008], [34, 26000, 0.0016], [90, 42000, 0.0032]].map(([box, n, wide]) => mesh(many(Math.round(n * o.rain), plane, ['iA']), new THREE.ShaderMaterial({ vertexShader: RAIN_V, fragmentShader: RAIN_F, uniforms: { ...S, uVel: U(vel), uEyeV: U(eyeV), uBox: U(box), uLen: U(o.streak ?? 1 / 75), uPx: U(0.0005), uWide: U(wide * (o.drops ?? 1)) }, ...add }), 12)) : [];

  // ---- the sea as numbers, for whoever rides on it. The same sums as on the graphics card, without the chop.
  const sums = [...sheets[0].w, ...sheets[1].w.filter((q) => q.k < 0.6)], raw = (x, z, T) => { let dx = 0, y = 0, dz = 0, nx = 0, nz = 0; for (const q of sums) { const f = q.kx * x + q.kz * z - q.w * T + q.p, s = Math.sin(f) * q.a, c = Math.cos(f) * q.a; y += c; dx -= q.kx / q.k * s; dz -= q.kz / q.k * s; nx -= q.kx * s; nz -= q.kz * s; } const l = o.lean * Math.max(y, 0) * y * 0.1; { const e = 1 + 2 * o.peaky * y; nx *= e; nz *= e; y += o.peaky * y * y; } return { x: dx * o.chop + wind.x * l, y, z: dz * o.chop + wind.y * l, nx: -nx, nz: -nz }; };
  const at = (x, z, T) => { let px = x, pz = z, q; for (let i = 0; i < 6; i++) { q = raw(px, pz, T); px += (x - px - q.x) * 0.8; pz += (z - pz - q.z) * 0.8; } return q; };
  /** 1 when the arm of light points straight at (x, z). */
  const armAt = (x, z) => { let a = Math.atan2(x - o.lamp[0], -(z - o.lamp[2])) - S.uAng.value; const s = S.uStep.value; a -= s * Math.floor(a / s + 0.5); return a; };
  const lastEye = new V3(); let moments = 0, first = true;
  const G = {
    /** Seas that burst on something: [{ x, y, z, t (on the clock of the weather), across, along, up, wind }], eight at most. */
    bursts(list, n = 9000, { life = 1, dense = o.burstDense ?? 0.8 } = {}) { const hit = [], how = []; for (let i = 0; i < 8; i++) { const b = list[i % list.length]; hit.push(new THREE.Vector4(b.x, b.y, b.z, b.t)); how.push(new THREE.Vector4(b.across ?? 6, b.along ?? 6, b.up ?? 16, b.wind ?? 0.6)); } return mesh(many(n, plane, ['iA', 'iB']), new THREE.ShaderMaterial({ vertexShader: BURST_V, fragmentShader: DRIFT_F, uniforms: { ...S, uHit: U(hit), uHow: U(how), uGust: driftU.uGust, uDense: U(dense), uLife: U(life) }, ...add }), 11); },
    root, o, S, sheets, wind, at, armAt, sea, drift, rains, seaU, skyU, craft, craftGlow, lampGlow, mem, glow, add, thing, mesh, many, plane, vel, AIR, draw,
    /** Which way an arm of light points at T, in degrees. Arms are 360 / spokes apart. */
    armAz: (T) => o.phase + T * 360 / o.turn,
    sum(T) { for (const s of sheets) { const p = s.u.uP.value; s.w.forEach((q, i) => { p[i] = (q.p - q.w * T) % 6.283185307179586; }); draw(s.m, s.t); } },
    foam(dt) { for (const m of mem) { m.u.tOld.value = m.a.texture; m.u.uDt.value = dt; draw(m.m, m.b); [m.a, m.b] = [m.b, m.a]; } seaU.uMemA.value = mem[0].a.texture; seaU.uMemB.value = mem[1].a.texture; },
    /** Plays the sea for a while before the shot, so that there is foam on it. */
    warm(T, secs = 9) { for (let k = secs; k >= 0; k -= 0.1) { this.sum(T - k); this.foam(0.1); } first = true; },
    update(T, dt) {
      const c = F.camera; c.updateMatrixWorld(); c.matrixWorldInverse.copy(c.matrixWorld).invert(); S.uTime.value = T; S.uAng.value = this.armAz(T) * D; const under = at(c.position.x, c.position.z, T); seaU.uGrid.value.z = c.position.x - under.x; seaU.uGrid.value.w = c.position.z - under.z; driftU.uField.value.x = c.position.x; driftU.uField.value.y = c.position.z;
      if (dt > 0 && !first) eyeV.lerp(lastEye.sub(c.position).multiplyScalar(-1 / dt).clampLength(0, 30), 0.5); lastEye.copy(c.position); first = false;
      this.sum(T); this.foam(Math.max(0, dt));
      lampGlow.uPow.value = o.beam * (0.5 + 16 * Math.exp(-((armAt(c.position.x, c.position.z) / 0.05) ** 2)));
      if (craft) { const p = craft.position; craftGlow.uAt.value.set(0, 5.9, -1.2).applyMatrix4(craft.matrixWorld); void p; }
      F.world.sun.position.copy(c.position).add(new V3(0, 0, 100).applyQuaternion(c.quaternion)); F.world.sun.target.position.copy(c.position); // behind the lens, so that the pipeline draws no sun shafts
      skyU.uInv.value.copy(c.matrixWorld).multiply(c.projectionMatrixInverse); skyU.uEye.value.copy(c.position); skyU.uJit.value = (moments++ * 0.618034) % 1; draw(skyM, sky);
    },
    /** Dim light of this sky for the game's own materials. */
    async env(gain = 1) { const pm = await reflections(r), s = new THREE.Scene(), m = new THREE.ShaderMaterial({ side: THREE.BackSide, vertexShader: 'varying vec3 vD; void main() { vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: `${AIR} varying vec3 vD; uniform float uG; void main() { vec3 d = normalize(vD); vec3 c = d.y > 0.0 ? skyBroad(d) + uMoonCol * 0.10 * smoothstep(0.2, 1.0, d.y) : uNight * 0.4; gl_FragColor = vec4(c * uG, 1.0); }`, uniforms: { ...S, uG: U(gain) } }); s.add(new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), m)); const t = pm.fromScene(s, 0, 0.1, 50); scene.environment = t.texture; scene.environmentIntensity = 1; return t.texture; },
  };
  F.gale = G; return G;
}
