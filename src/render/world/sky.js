// Shared sky and light baker. Bakes a physically based atmosphere and raymarched clouds into a cube once,
// then every frame costs one cube lookup.
//
// QUICK START (what a world builder normally wants)
//   import { createSkyRig, AERIAL_GLSL, NOISE_GLSL, patchAerial } from './sky.js';
//   const rig = await createSkyRig(renderer, scene, 'estuary', { quality, mood });
//     adds background + sun (DirectionalLight, shadows) to scene, sets scene.environment
//   rig.update(focus)                 each frame: keeps the shadow box on the ball. Allocates nothing
//   await rig.setMood(0.6)            bakes in slices while the old sky stays up, then swaps in one frame
//   rig.sky                           the baked result below; replaced on setMood
//   rig.uniforms                      persistent uniform objects for AERIAL_GLSL: spread into your ShaderMaterial once,
//                                     { uniforms: { ...rig.uniforms, mine: {value: 1} } }, setMood updates them in place
//   patchAerial(standardMaterial, rig.uniforms)   the same haze on any built-in material
//
// LOWER LEVEL
//   const sky = await bakeSky(renderer, skyPreset('storm', 0.3), { quality, onProgress });
//   sky = { cube, env, sunDir, sunColor, skyColor, groundColor, horizonColor(dir, target?), haze, mesh, stats, dispose() }
//     sunDir, sunColor  the KEY light on the ground: sun, moon, or before sunrise the glow in the east. sunColor is the
//                       linear irradiance at intensity 1, already filtered by air and cloud
//     sunTrueDir        where the disc is, even below the horizon
//     cube              HalfFloat, linear, pre-exposed (sunlit white is about 1 to 3). alpha = how much space shows through the clouds
//     mesh              background with sharp sun, moon and stars. These are not in cube or env, so nothing fireflies
//   Everything is in one unit system: radiance = albedo * sunColor * NdotL / PI + albedo * env. Leave intensities at 1.
//
// SPACE: azimuth in degrees like a compass: 0 = -Z (straight ahead at yaw 0), 90 = +X. Sky distances are km, scene is metres.
// PARAMS: see DEFAULTS. Moods interpolate numerically, so keep the shape (array lengths) equal between the moods of a preset.
import * as THREE from 'three';
import { gpuDone, linear, reflections } from './gpu.js';

const RG = 6360, RT = 6460, DEG = Math.PI / 180;
const QUALITY = {
  low: { cube: 512, env: 256, spp: 3, steps: 180, fine: 1.7, weather: 1024 },
  medium: { cube: 768, env: 256, spp: 3, steps: 220, fine: 1.2, weather: 1536 },
  high: { cube: 1024, env: 512, spp: 4, steps: 280, fine: 1.0, weather: 2048 },
  ultra: { cube: 2048, env: 512, spp: 3, steps: 300, fine: 0.9, weather: 3072 },
};

// ---------------------------------------------------------------- GLSL for everyone

/** Hashes and noise. No sin() hashes: they band on some GPUs. All return 0..1 unless noted. */
export const NOISE_GLSL = /* glsl */`
#ifndef SBB_NOISE
#define SBB_NOISE
uvec3 sbbPcg(uvec3 v) {
  v = v * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v ^= v >> 16u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  return v;
}
vec3 hash33(vec3 p) { return vec3(sbbPcg(uvec3(ivec3(floor(p)) + 32768)) >> 8u) / 16777215.0; }
float hash13(vec3 p) { return hash33(p).x; }
vec3 hash32(vec2 p) { return hash33(vec3(p, 7.0)); }
vec2 hash22(vec2 p) { return hash32(p).xy; }
float hash12(vec2 p) { return hash32(p).x; }
float hash11(float p) { return hash32(vec2(p, 3.0)).x; }
vec2 sbbFade(vec2 f) { return f * f * f * (f * (f * 6.0 - 15.0) + 10.0); }
vec3 sbbFade(vec3 f) { return f * f * f * (f * (f * 6.0 - 15.0) + 10.0); }
float valueNoise(vec2 p) {
  vec2 i = floor(p), f = sbbFade(fract(p));
  return mix(mix(hash12(i), hash12(i + vec2(1, 0)), f.x), mix(hash12(i + vec2(0, 1)), hash12(i + vec2(1, 1)), f.x), f.y);
}
float valueNoise(vec3 p) {
  vec3 i = floor(p), f = sbbFade(fract(p));
  return mix(mix(mix(hash13(i), hash13(i + vec3(1, 0, 0)), f.x), mix(hash13(i + vec3(0, 1, 0)), hash13(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(hash13(i + vec3(0, 0, 1)), hash13(i + vec3(1, 0, 1)), f.x), mix(hash13(i + vec3(0, 1, 1)), hash13(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float gradNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p), u = sbbFade(f);
  #define SBB_G2(o) dot(normalize(hash22(i + o) - 0.4999), f - o)
  return 0.5 + 0.7 * mix(mix(SBB_G2(vec2(0, 0)), SBB_G2(vec2(1, 0)), u.x), mix(SBB_G2(vec2(0, 1)), SBB_G2(vec2(1, 1)), u.x), u.y);
}
float gradNoise(vec3 p) {
  vec3 i = floor(p), f = fract(p), u = sbbFade(f);
  #define SBB_G3(o) dot(normalize(hash33(i + o) - 0.4999), f - o)
  return 0.5 + 0.7 * mix(mix(mix(SBB_G3(vec3(0, 0, 0)), SBB_G3(vec3(1, 0, 0)), u.x), mix(SBB_G3(vec3(0, 1, 0)), SBB_G3(vec3(1, 1, 0)), u.x), u.y),
                         mix(mix(SBB_G3(vec3(0, 0, 1)), SBB_G3(vec3(1, 0, 1)), u.x), mix(SBB_G3(vec3(0, 1, 1)), SBB_G3(vec3(1, 1, 1)), u.x), u.y), u.z);
}
const mat2 SBB_R2 = mat2(0.8, 0.6, -0.6, 0.8);
const mat3 SBB_R3 = mat3(0.0, 0.8, 0.6, -0.8, 0.36, -0.48, -0.6, -0.48, 0.64);
float fbm(vec2 p, int n) { float a = 0.5, s = 0.0, w = 0.0; for (int i = 0; i < n; i++) { s += a * gradNoise(p); w += a; p = SBB_R2 * p * 2.03 + 17.3; a *= 0.5; } return s / w; }
float fbm(vec3 p, int n) { float a = 0.5, s = 0.0, w = 0.0; for (int i = 0; i < n; i++) { s += a * gradNoise(p); w += a; p = SBB_R3 * p * 2.03 + 17.3; a *= 0.5; } return s / w; }
/** Sharp crests, broad valleys: rock ridges, chop on water. */
float ridged(vec2 p, int n) { float a = 0.5, s = 0.0, w = 0.0, k = 1.0; for (int i = 0; i < n; i++) { float r = 1.0 - abs(gradNoise(p) * 2.0 - 1.0); r *= r; s += a * r * k; w += a; k = clamp(r * 1.6, 0.0, 1.0); p = SBB_R2 * p * 2.03 + 17.3; a *= 0.5; } return s / w; }
float ridged(vec3 p, int n) { float a = 0.5, s = 0.0, w = 0.0, k = 1.0; for (int i = 0; i < n; i++) { float r = 1.0 - abs(gradNoise(p) * 2.0 - 1.0); r *= r; s += a * r * k; w += a; k = clamp(r * 1.6, 0.0, 1.0); p = SBB_R3 * p * 2.03 + 17.3; a *= 0.5; } return s / w; }
vec3 triplanarWeights(vec3 n, float sharp) { vec3 w = pow(abs(n), vec3(sharp)); return w / (w.x + w.y + w.z); }
vec4 triplanar(sampler2D map, vec3 p, vec3 n, float sharp) {
  vec3 w = triplanarWeights(n, sharp);
  return texture(map, p.zy) * w.x + texture(map, p.xz) * w.y + texture(map, p.xy) * w.z;
}
#endif
`;

/**
 * Aerial perspective. Needs rig.uniforms. Far geometry fades to the blurred sky directly behind it, so ridges melt away
 * instead of turning a flat fog colour.
 *   color = aerial(color, worldPos, cameraPosition);
 */
export const AERIAL_GLSL = /* glsl */`
#ifndef SBB_AERIAL
#define SBB_AERIAL
uniform samplerCube uHaze;    // blurred sky, lower half holds the horizon colour
uniform vec3 uHazeBeta;       // extinction per metre at the reference height, rgb
uniform vec2 uHazeShape;      // reference height, 1 / scale height (m)
uniform vec3 uSunDir, uSunColor;
vec3 hazeColor(vec3 dir) { return textureLod(uHaze, vec3(dir.x, max(dir.y, 0.012), dir.z), 0.0).rgb; }
vec3 aerialTransmittance(vec3 worldPos, vec3 camPos) {
  vec3 d = worldPos - camPos; float L = length(d), k = uHazeShape.y;
  float a = exp(-max(camPos.y - uHazeShape.x, -2.0 / k) * k), x = d.y * k;
  float g = abs(x) > 1e-3 ? (1.0 - exp(-x)) / x : 1.0 - 0.5 * x;
  return exp(-uHazeBeta * (L * a * g));
}
vec3 aerial(vec3 color, vec3 worldPos, vec3 camPos) {
  vec3 t = aerialTransmittance(worldPos, camPos);
  return color * t + hazeColor(normalize(worldPos - camPos)) * (1.0 - t);
}
#endif
`;

/** Adds aerial() to a built-in material. Call before its first render. */
export function patchAerial(material, uniforms) {
  const prev = material.onBeforeCompile, key = material.customProgramCacheKey;
  material.onBeforeCompile = function (sh, r) {
    prev?.call(this, sh, r);
    for (const k of ['uHaze', 'uHazeBeta', 'uHazeShape', 'uSunDir', 'uSunColor']) sh.uniforms[k] = uniforms[k];
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAerialPos;')
      .replace('#include <project_vertex>', `#include <project_vertex>
      { vec4 ap = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        ap = instanceMatrix * ap;
      #endif
        vAerialPos = (modelMatrix * ap).xyz; }`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vAerialPos;\n${AERIAL_GLSL}`)
      .replace('#include <opaque_fragment>', '#include <opaque_fragment>\ngl_FragColor.rgb = aerial(gl_FragColor.rgb, vAerialPos, cameraPosition);');
  };
  material.customProgramCacheKey = function () { return `${key?.call(this) ?? ''}|aerial`; };
  return material;
}

// ---------------------------------------------------------------- atmosphere (after Hillaire 2020). Kilometres.

const ATMO_GLSL = /* glsl */`
#define PI 3.14159265359
const float RG = 6360.0, RT = 6460.0;
const vec3 BR = vec3(5.802, 13.558, 33.1) * 1e-3;
uniform vec4 uAir;       // turbidity, haze scale height km, mie g, spare
uniform vec3 uOzone;     // absorption per km
uniform vec3 uMieTint;   // dust colour of the haze
struct Air { vec3 ray, mie, ext; };
Air airAt(float h) {
  Air a;
  a.ray = BR * exp(-h / 8.0);
  float m = exp(-max(h, 0.0) / uAir.y) * uAir.x;
  a.mie = 3.996e-3 * m * uMieTint;
  vec3 o = uOzone * max(0.0, 1.0 - abs(h - 25.0) / 15.0);
  a.ext = a.ray + 4.44e-3 * m * mix(vec3(1.0), 2.0 - uMieTint, 0.5) + o;
  return a;
}
// Bruneton mapping: spends its texels at the horizon, where sunsets happen. Written so that float32 survives r = 6360.
vec2 transUV(float h, float mu) {
  float H = sqrt((RT - RG) * (RT + RG)), r = RG + h, rho = sqrt(max(h * (2.0 * RG + h), 0.0));
  float d = max(0.0, -r * mu + sqrt(max((RT - r) * (RT + r) + r * r * mu * mu, 0.0)));
  float dm = RT - r, dM = rho + H;
  return vec2((d - dm) / (dM - dm), rho / H);
}
float hg(float c, float g) { float k = 1.0 + g * g - 2.0 * g * c; return (1.0 - g * g) / (4.0 * PI * k * sqrt(k)); }
`;
const ATMO_LOOKUP = /* glsl */`
uniform sampler2D uTrans, uMulti;
/** Sunlight left at height h when the sun stands at cosine mu, zero in the planet's shadow. */
vec3 sunT(float h, float mu) {
  h = clamp(h, 0.0, RT - RG);
  float r = RG + h, muH = -sqrt(max(h * (2.0 * RG + h), 0.0)) / r;
  vec2 uv = transUV(h, mu);
  return textureLod(uTrans, (uv * vec2(255.0, 63.0) + 0.5) / vec2(256.0, 64.0), 0.0).rgb * smoothstep(-0.006, 0.006, mu - muH);
}
vec3 multi(float h, float mu) { return textureLod(uMulti, (vec2(mu * 0.5 + 0.5, clamp(h / (RT - RG), 0.0, 1.0)) * 31.0 + 0.5) / 32.0, 0.0).rgb; }
`;

const VERT = /* glsl */`out vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const HEAD = /* glsl */`precision highp float; precision highp int; precision highp sampler3D; in vec2 vUv; layout(location = 0) out vec4 o;\n`;

const TRANS_FRAG = HEAD + ATMO_GLSL + /* glsl */`
void main() {
  vec2 uv = clamp((vUv * vec2(256.0, 64.0) - 0.5) / vec2(255.0, 63.0), 0.0, 1.0);
  float H = sqrt((RT - RG) * (RT + RG)), rho = H * uv.y, r = sqrt(rho * rho + RG * RG);
  float dm = RT - r, dM = rho + H, d = dm + uv.x * (dM - dm);
  float mu = d < 1e-4 ? 1.0 : clamp((H * H - rho * rho - d * d) / (2.0 * r * d), -1.0, 1.0);
  vec3 tau = vec3(0.0); float h0 = r - RG;
  for (int i = 0; i < 80; i++) {
    float a = float(i) / 80.0, b = float(i + 1) / 80.0; a *= a; b *= b;   // dense near the eye
    float t = 0.5 * (a + b) * d, rr = sqrt(r * r + 2.0 * r * mu * t + t * t);
    tau += airAt(max(rr - RG, 0.0)).ext * (b - a) * d;
  }
  o = vec4(exp(-tau), 1.0);
}`;

const MULTI_FRAG = HEAD + ATMO_GLSL + ATMO_LOOKUP.replace('uniform sampler2D uTrans, uMulti;', 'uniform sampler2D uTrans;').replace(/vec3 multi[^\n]*\n/, '') + /* glsl */`
uniform vec3 uGround;
void main() {
  vec2 uv = clamp((vUv * 32.0 - 0.5) / 31.0, 0.0, 1.0);
  float mu = uv.x * 2.0 - 1.0, h0 = mix(0.01, RT - RG - 0.1, uv.y), r = RG + h0;
  vec3 sun = vec3(sqrt(max(1.0 - mu * mu, 0.0)), mu, 0.0), L = vec3(0.0), F = vec3(0.0);
  for (int k = 0; k < 64; k++) {
    float c = 1.0 - (float(k) + 0.5) / 32.0, s = sqrt(1.0 - c * c), a = 2.39996 * float(k);
    vec3 d = vec3(s * cos(a), c, s * sin(a));
    float b = r * c, dg = b * b - h0 * (2.0 * RG + h0), top = -b + sqrt(max(b * b + (RT - r) * (RT + r), 0.0));
    bool hit = c < 0.0 && dg > 0.0;
    float tM = hit ? -b - sqrt(dg) : top;
    vec3 T = vec3(1.0);
    for (int i = 0; i < 20; i++) {
      float dt = tM / 20.0, t = (float(i) + 0.5) * dt;
      vec3 p = vec3(0.0, r, 0.0) + d * t; float rr = length(p), hh = max(rr - RG, 0.0);
      Air A = airAt(hh); vec3 sc = A.ray + A.mie, e = max(A.ext, vec3(1e-7)), st = exp(-e * dt);
      vec3 w = T * (1.0 - st) / e;
      L += w * sc * sunT(hh, dot(p, sun) / rr) / (4.0 * PI);
      F += w * sc;
      T *= st;
    }
    if (hit) { vec3 p = vec3(0.0, r, 0.0) + d * tM; float m = dot(normalize(p), sun); L += T * uGround * max(m, 0.0) * sunT(0.0, m) / PI; }
  }
  L /= 64.0; F /= 64.0;
  o = vec4(L / (1.0 - F), 1.0);
}`;

// ---------------------------------------------------------------- cloud shape

// Tileable volume. RGB: heaps of round bumps with sharp creases at 4, 8, 16 per tile. Inverted cell noise is what makes
// cauliflower; thresholded Perlin alone makes cotton wool. A: soft Perlin for wisps and variation.
const VOLUME_FRAG = HEAD + NOISE_GLSL + /* glsl */`
uniform float uSlice;
float cells(vec3 p, float n, float seed) {
  p *= n; vec3 i = floor(p), f = fract(p); float d = 9.0;
  for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec3 g = vec3(x, y, z), q = g + hash33(mod(i + g, n) + seed) - f; d = min(d, dot(q, q));
  }
  return clamp(1.0 - d * 1.05, 0.0, 1.0);
}
float perlin(vec3 p, float n) {
  p *= n; vec3 i = floor(p), f = fract(p), u = sbbFade(f); float s = 0.0;
  for (int k = 0; k < 8; k++) {
    vec3 g = vec3(k & 1, (k >> 1) & 1, k >> 2), w = mix(1.0 - u, u, g);
    s += w.x * w.y * w.z * dot(normalize(hash33(mod(i + g, n) + 91.0) - 0.4999), f - g);
  }
  return s;
}
void main() {
  vec3 p = vec3(vUv, uSlice);
  float a = 0.0, k = 1.0; float n = 3.0;
  for (int i = 0; i < 4; i++) { a += k * perlin(p, n); n *= 2.0; k *= 0.5; }
  o = vec4(cells(p, 4.0, 11.0), cells(p, 8.0, 37.0), cells(p, 16.0, 73.0), clamp(a * 0.62 + 0.5, 0.0, 1.0));
}`;

// Four towering cumulus as true volumes: distance to a heap of spheres that carry smaller spheres. Height maps cannot
// bulge, and a tower that does not bulge looks like a rock. One channel per tower; 1.6 units tall, about 1 in radius.
const LIB_FRAG = HEAD + NOISE_GLSL + /* glsl */`
uniform float uSlice;
float F;
void ball(vec3 p, vec3 c, float r) { F = max(F, r - length(p - c)); }
void puff(vec3 p, vec3 c, float r, float seed) {
  if (length(p - c) - r * 1.7 > -F + 0.05) return;
  ball(p, c, r);
  for (int i = 0; i < 9; i++) {
    vec3 h = hash33(vec3(seed, float(i), 3.0)), k = normalize(vec3(h.x * 2.0 - 1.0, h.y * 1.5 - 0.35, h.z * 2.0 - 1.0) + 1e-3);
    float s = r * mix(0.30, 0.58, hash13(vec3(seed, float(i), 8.0)));
    ball(p, c + k * (r * 1.02 - s * 0.35), s);
  }
}
float tower(vec3 p, float v) {
  F = -9.0; float seed = v * 57.0 + 5.0;
  for (int i = 0; i < 11; i++) {                                                 // skirt
    vec3 h = hash33(vec3(seed, float(i), 1.0)); float a = float(i) * 2.4 + h.x, e = 0.80 * sqrt(float(i) / 11.0);
    puff(p, vec3(cos(a) * e, 0.10 + 0.14 * h.y, sin(a) * e), mix(0.20, 0.34, h.z), seed + float(i) * 3.0);
  }
  for (int k = 0; k < 4; k++) {                                                  // columns of different age, the first is the tallest
    vec3 h = hash33(vec3(seed, float(k), 21.0)); float a = float(k) * 2.1 + h.x * 1.6, e = k == 0 ? 0.12 : mix(0.30, 0.58, h.y);
    float top = k == 0 ? 1.30 : mix(0.42, 1.02, h.z); vec3 c = vec3(cos(a) * e, 0.18, sin(a) * e);
    for (int i = 0; i < 6; i++) {
      float t = float(i) / 5.0; vec3 q = hash33(vec3(seed + float(k), float(i), 33.0)) - 0.5;
      float r = mix(0.40, 0.235, sqrt(t)) * (k == 0 ? 1.0 : 0.85) * (i == 5 ? 1.12 : 1.0);   // the head is a fresh, wider bubble
      puff(p, vec3(c.x + q.x * 0.26 * t - c.x * 0.3 * t, mix(0.18, top, t), c.z + q.z * 0.26 * t - c.z * 0.3 * t), r, seed + float(k * 10 + i) + 70.0);
    }
  }
  return F;
}
void main() { vec3 p = vec3(vUv.x, vUv.y, uSlice) * vec3(2.8, 2.0, 2.8) - vec3(1.4, 0.15, 1.4); o = vec4(tower(p, 0.0), tower(p, 1.0), tower(p, 2.0), tower(p, 3.0)); }`;

// Where clouds stand and how high they reach, on a log-polar map around the viewer: resolution follows what the eye sees,
// and nothing repeats. R: height of the cloud top above the base (km), falling below zero outside so it doubles as a
// distance for skipping. B: distance inside an anvil.
const MAP_GLSL = /* glsl */`
const float R0 = 0.4, R1 = 420.0;
vec2 mapUV(vec2 p) { float r = max(length(p), R0); return vec2(atan(p.x, -p.y) / 6.28318530718, log(r / R0) / log(R1 / R0)); }
vec2 mapPos(vec2 uv) { float r = R0 * pow(R1 / R0, uv.y), a = uv.x * 6.28318530718; return vec2(sin(a), -cos(a)) * r; }
`;
const WEATHER_FRAG = HEAD + NOISE_GLSL + MAP_GLSL + /* glsl */`
uniform vec4 uCu;        // coverage, cell km, tallest km, clear radius km
uniform vec4 uCuBias;    // azimuth rad, half width rad, coverage gain inside, seed
uniform vec4 uTower[10]; // x, z, radius, height
uniform vec4 uAnvil[10]; // radius, offset x, offset z, seed
uniform vec4 uEye;       // inner radius, width, height, raggedness
uniform vec4 uGap;       // azimuth, half width, depth, spare
uniform vec4 uDeck;      // top above base, bump, scale km, holes
float dome(vec2 p, vec2 c, float r, float h, float k) {
  float d = length(p - c) / r;
  return d < 1.0 ? h * pow(1.0 - d * d, k) : -(d - 1.0) * r * 1.2;
}
float around(vec2 p, float az, float w) { float a = atan(p.x, -p.y) - az; a = abs(atan(sin(a), cos(a))); return 1.0 - smoothstep(w * 0.6, w * 1.25, a); }
/** One convective cloud: a low skirt and a crowd of turrets of different ages. */
float heap(vec2 p, vec2 c, float r, float h, float seed, int n) {
  float d0 = length(p - c);
  if (d0 > r * 3.0) return -(d0 - r) * 1.2;
  float H = dome(p, c, r, h * 0.34, 0.8);
  for (int i = 0; i < n; i++) {
    vec3 q = hash33(vec3(seed, float(i), 5.0)), s = hash33(vec3(seed, float(i), 9.0));
    float a = q.x * 6.2832, e = sqrt(q.y) * 0.72, rr = max(r * mix(0.26, 0.60, q.z) * (1.15 - 0.4 * e), 0.7);
    H = max(H, dome(p, c + vec2(cos(a), sin(a)) * e * r, rr, h * (1.0 - 0.75 * e * e - 0.42 * s.x), 0.72));
  }
  return H;
}
void main() {
  vec2 p = mapPos(vUv); float r = length(p), H = -40.0, B = -60.0;
  // bend the plane a little so that domes are not circles
  vec2 w = p + (vec2(fbm(p / 2.6 + 3.1, 3), fbm(p / 2.6 + 41.7, 3)) - 0.5) * 1.5;
  if (uCu.x > 0.0) {
    vec2 g = floor(w / uCu.y);
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
      vec2 id = g + vec2(i, j); vec3 q = hash33(vec3(id, uCuBias.w)), s = hash33(vec3(id, uCuBias.w + 13.0));
      vec2 c = (id + 0.5 + (q.yz - 0.5) * 0.8) * uCu.y;
      float field = smoothstep(0.28, 0.72, fbm(id * 0.23 + uCuBias.w, 2));       // clouds come in fields, not evenly spread
      float cov = uCu.x * mix(0.35, 1.65, field) * mix(1.0, uCuBias.z, around(c, uCuBias.x, uCuBias.y));
      float rad = uCu.y * mix(0.16, 0.46, s.x * s.x);
      if (q.x > cov || length(c) < uCu.w + rad) continue;
      H = max(H, heap(w, c, rad, uCu.z * mix(0.22, 1.0, s.y * s.y) * mix(0.55, 1.0, s.x), dot(id, vec2(7.0, 131.0)) + uCuBias.w, 6));
    }
  }
  for (int i = 0; i < 10; i++) {
    vec4 t = uTower[i]; if (t.w <= 0.0) continue;
    if (uAnvil[i].x > 0.0) {
      vec2 q = p - t.xy - uAnvil[i].yz * 0.8, ax = normalize(uAnvil[i].yz + 1e-4);
      q = vec2(dot(q, ax) / 1.5, dot(q, vec2(-ax.y, ax.x)));
      float edge = (fbm(q / (uAnvil[i].x * 0.35) + 7.0, 5) - 0.5) * uAnvil[i].x * 0.7;
      B = max(B, uAnvil[i].x - length(q) + edge);
    }
  }
  if (uEye.z > 0.0) {
    float az = atan(p.x, -p.y), sp = az * 2.0 + log(r) * 5.0;                    // bands wind inwards
    vec2 s = vec2(cos(sp), sin(sp));
    float rag = fbm(vec3(s * 1.6, log(r) * 2.0), 4), f = clamp((r - uEye.x * (0.8 + 0.4 * rag)) / uEye.y, 0.0, 1.0);
    float cut = 1.0 - uGap.z * around(p, uGap.x, uGap.y) * smoothstep(0.2, 0.6, rag + 0.25);
    float h = uEye.z * cut * mix(1.0, 0.45 + 1.1 * rag, uEye.w);
    float wall = f > 0.0 ? h * pow(f, 0.62) : (r - uEye.x) * 0.8;
    float b = valueNoise(vec3(s * 6.0, log(r) * 9.0)); wall += f > 0.0 ? (b - 0.5) * 1.3 * uEye.w * f : 0.0;
    H = max(H, wall);
  }
  if (uDeck.x > 0.0) {
    vec2 q = p / uDeck.z; q += (vec2(fbm(q * 0.6, 3), fbm(q * 0.6 + 9.0, 3)) - 0.5) * 1.4;
    float n = fbm(q, 5), big = fbm(q * 0.21 + 5.0, 3);
    float d = uDeck.x - 0.25 * smoothstep(12.0, 3.0, r) + uDeck.y * smoothstep(1.0, 22.0, r) * ((n - 0.5) * 1.6 + (big - 0.5) * 2.2) - uDeck.w * smoothstep(0.5, 0.2, big) * 3.0;
    H = max(H, d);
  }
  o = vec4(H, 1.0, B, 1.0);
}`;

// Which two towers a sample has to look at.
const PICK_FRAG = HEAD + MAP_GLSL + /* glsl */`
uniform vec4 uTower[10];
void main() {
  vec2 p = mapPos(vUv); float a = 1e9, b = 1e9, ia = 0.0, ib = 0.0;
  for (int i = 0; i < 10; i++) { vec4 t = uTower[i]; if (t.w <= 0.0) continue; float d = length(p - t.xy) - t.z, id = float(i + 1);
    if (d < a) { b = a; ib = ia; a = d; ia = id; } else if (d < b) { b = d; ib = id; } }
  o = vec4(ia, ib, 0.0, 255.0) / 255.0;
}`;

// Second pass: how much a height difference overstates the true distance to the cloud, from the slope.
const SLOPE_FRAG = HEAD + NOISE_GLSL + MAP_GLSL + /* glsl */`
uniform sampler2D uMap; uniform vec2 uSize;
float H(vec2 u) { return textureLod(uMap, vec2(fract(u.x), clamp(u.y, 0.0, 1.0)), 0.0).r; }
void main() {
  vec2 e = 1.5 / uSize; vec4 c = textureLod(uMap, vUv, 0.0);
  float r = R0 * pow(R1 / R0, vUv.y), da = e.x * 2.0 * 6.2831853 * r, dr = r * log(R1 / R0) * e.y * 2.0;
  vec2 g = vec2(H(vUv + vec2(e.x, 0)) - H(vUv - vec2(e.x, 0)), 0.0) / da; g.y = (H(vUv + vec2(0, e.y)) - H(vUv - vec2(0, e.y))) / dr;
  o = vec4(c.r, 1.0 / sqrt(1.0 + min(dot(g, g), 9.0)), c.b, max(0.0, fbm(mapPos(vUv) / 1.7, 4) - 0.35) * 0.9);
}`;

// ---------------------------------------------------------------- the bake

const SKY_FRAG = HEAD + NOISE_GLSL + ATMO_GLSL + ATMO_LOOKUP + MAP_GLSL + /* glsl */`
uniform sampler3D uVolume, uTowers; uniform sampler2D uWeather, uPick; uniform vec4 uTower[10]; uniform float uTowerSeed[10];
uniform int uMode, uFace, uPass, uSteps, uLights;  // mode 0: cube face, 1: clear-sky probe (equirect)
uniform vec4 uRender;     // face size, step scale, weight, radians per pixel
uniform float uAlt, uExposure, uNight, uRays;
uniform vec3 uLightDir[2], uLightE[2], uGround, uSH[4], uAirglow;
uniform vec4 uLayer;      // cloud base km, top km, extinction per km, wispiness
uniform vec2 uFloor;      // top of the cloud floor above base, relief there
uniform vec4 uShape;      // bump size km, bump height, base softness km, anvil height km
uniform vec4 uSheetA[2];  // height km, coverage, optical depth, feature size km
uniform vec4 uSheetB[2];  // direction rad, stretch, ripple 0..1, seed
const int L_STEPS = 8;

float altAt(vec3 p) { float r0 = RG + uAlt, k = uAlt * (2.0 * RG + uAlt) + 2.0 * r0 * p.y + dot(p, p); return k / (sqrt(max(RG * RG + k, 0.0)) + RG); }
vec3 upAt(vec3 p) { return normalize(p + vec3(0.0, RG + uAlt, 0.0)); }
/** Both distances at which the ray crosses height h; x > y when it never does. */
vec2 shell(float dy, float h) {
  float b = (RG + uAlt) * dy, c = (uAlt - h) * (uAlt + h + 2.0 * RG), q = b * b - c;
  if (q < 0.0) return vec2(1.0, -1.0);
  q = sqrt(q); float t = b >= 0.0 ? -(b + q) : -(b - q);
  float u = c / t; return vec2(min(t, u), max(t, u));
}

struct Cloud { float F, y, top, rel, veil; };   // veil: 1 in an anvil, which is ice: thin, smooth, soft-edged
float towerField(vec3 p, float y, int i) {
  vec4 t = uTower[i]; float s = uTowerSeed[i], ca = cos(s * 1.7), sa = sin(s * 1.7);
  vec3 q = vec3(mat2(ca, sa, -sa, ca) * (p.xz - t.xy) / t.z, y / t.w * 1.6).xzy, lo = vec3(-1.36, -0.1, -1.36), hi = vec3(1.36, 1.8, 1.36), k = clamp(q, lo, hi);
  vec4 v = textureLod(uTowers, (k + vec3(1.4, 0.15, 1.4)) / vec3(2.8, 2.0, 2.8), 0.0);
  int ch = int(mod(s, 4.0)); float scale = min(t.z, t.w / 1.6);
  return (ch == 0 ? v.x : ch == 1 ? v.y : ch == 2 ? v.z : v.w) * scale - length((q - k)) * scale;
}
/** Distance-like field: positive inside. px is the footprint in km; bumps smaller than it are averaged away by the mips. */
Cloud cloudCoarse(vec3 p) {
  Cloud c; float h = altAt(p);
  vec2 lean = vec2(0.17, 0.08) * (h - uLayer.x);                         // wind shear: towers lean, and so overhang
  vec4 w = textureLod(uWeather, mapUV(p.xz - lean), 0.0); c.y = h - uLayer.x; c.top = w.r;
  c.rel = mix(uFloor.y, 1.0, smoothstep(uFloor.x + 0.3, uFloor.x + 4.2, max(w.r, c.y))); c.veil = 0.0;   // a cloud floor is flatter than a tower
  c.F = (w.r - c.y) * w.g;
  vec2 id = floor(textureLod(uPick, mapUV(p.xz - lean), 0.0).xy * 255.0 + 0.5);
  if (id.x > 0.0) {
    vec3 q = vec3(p.x - lean.x, p.y, p.z - lean.y); float a = towerField(q, c.y, int(id.x) - 1);
    if (id.y > 0.0) a = max(a, towerField(q, c.y, int(id.y) - 1));
    if (a > c.F) { c.F = a; c.rel = 0.74; c.top = max(c.top, uTower[int(id.x) - 1].w); }
  }
  if (w.b > -20.0) {
    float th = 0.12 + 0.17 * clamp(w.b, 0.0, 12.0);                       // thin rim, underside sinking toward the trunk
    float a = min(w.b * 0.3, h > uShape.w ? (uShape.w + 0.25 + th * 0.15 - h) : (h - uShape.w + th) * 0.7);
    c.veil = smoothstep(-0.4, 0.4, a - c.F); c.rel = mix(c.rel, 0.34, c.veil); c.F = max(c.F, a);
  }
  // the condensation level: level, but not a plate. It lifts and frays toward the rim
  float lift = c.y - w.a;
  float k = 0.55, e = max(k - abs(c.F - lift), 0.0) / k; c.F = min(c.F, lift) - e * e * k * 0.25;
  return c;
}
float gMass;     // displacement by the largest bumps alone, km
float gCrease;   // 0 in the folds between bumps, 1 on their crowns; set by bumps()
float bumps(vec3 p, float y, float rel, float px, bool fine) {
  float L = uShape.x, grow = rel * mix(0.12, 1.0, smoothstep(0.0, 1.2, y));    // flat base, boiling top
  vec3 q = p + vec3(0.0, uAlt, 0.0);
  // Three nested families, each ride on the crowns of the one above and stay out of its creases. Independent octaves
  // would tear off floating crumbs and look like coral.
  float big = textureLod(uVolume, (q.zxy + q.yzx * 0.21) / (L * 2.9) + 0.21, max(0.0, log2(px * 44.0 / L))).r;
  vec4 n = textureLod(uVolume, q / L + (big - 0.5) * 0.11, max(0.0, log2(px * 128.0 / L)));
  float d = 0.42 * rel * (big - 0.5) + 0.17 * (n.r - 0.5), age = mix(0.45, 1.15, smoothstep(0.35, 0.68, n.a));
  float on = smoothstep(0.15, 0.75, n.r); d += 0.095 * on * age * (n.g - 0.35);
  on *= smoothstep(0.1, 0.7, n.g); d += 0.050 * on * age * (n.b - 0.35);
  gMass = 0.42 * rel * (big - 0.5) * L * uShape.y * grow;
  gCrease = 0.5 * smoothstep(0.15, 0.7, big) + 0.3 * smoothstep(0.2, 0.8, n.r) + 0.2 * smoothstep(0.2, 0.8, n.g);
  if (fine) {
    float M = L / 7.3; on = mix(0.35, 1.0, on) * age;
    vec4 m = textureLod(uVolume, (SBB_R3 * q) / M + 0.37, max(0.0, log2(px * 128.0 / M)));
    d += on * (0.050 * (m.r - 0.4) + 0.034 * (m.g - 0.4) * smoothstep(0.0, 0.7, m.r) + 0.020 * (m.b - 0.4));
  }
  if (d < 0.0) grow *= smoothstep(0.2, 2.2, y);                          // creases must not saw a cloud off its base
  return d * L * uShape.y * grow;
}
/** Extinction per km. */
float density(vec3 p, float px, bool fine, out float F, out float hf) {
  Cloud c = cloudCoarse(p); hf = clamp(c.y / max(c.top, 0.3), 0.0, 1.0); F = c.F;
  float A = uShape.x * uShape.y * 0.42 * c.rel;
  if (F < -A) { F += A * 0.75; return 0.0; }
  F += bumps(p, c.y, c.rel, px, fine);
  if (F <= 0.0) return 0.0;
  float soft = textureLod(uVolume, p / (uShape.x * 2.7) + 0.13, 2.0).a;
  float edge = mix(0.035, 0.55, uLayer.w * smoothstep(0.42, 0.72, soft)) + px * 0.5 + c.veil * 0.7;
  float d = min(F / edge, 1.0) * smoothstep(-0.13, -0.03, (c.F + gMass) / uShape.x);   // scraps torn off the mass evaporate
  return uLayer.z * mix(1.0, 0.22, c.veil) * d * d * (3.0 - 2.0 * d) * smoothstep(0.0, uShape.z, c.y) * mix(0.55, 1.0, hf);
}
float lightDepth(vec3 p, vec3 l, float px, vec2 jit) {
  // steps grow geometrically: the first few carve the creases, the last ones find the next cloud
  float tau = 0.0, s = 0.0, ds = max(0.028, px * 0.7), F, hf;
  vec3 a = normalize(cross(l, vec3(0.31, 0.9, 0.2))), b = cross(l, a);
  for (int i = 0; i < L_STEPS; i++) {
    float an = 6.2832 * fract(jit.x + float(i) * 0.618), t = s + ds * mix(0.25, 0.75, jit.y);
    vec3 q = p + l * t + (a * cos(an) + b * sin(an)) * t * 0.09;
    tau += density(q, max(px, ds * 0.35), i < 3, F, hf) * ds;
    s += ds; ds *= 1.95;
    if (tau > 30.0) break;
  }
  return tau;
}
vec3 shRad(vec3 n) { return max(uSH[0] + uSH[1] * n.x + uSH[2] * n.y + uSH[3] * n.z, vec3(0.0)); }
/** Sum of scattering orders, each dimmer, rounder in phase and less absorbed (Wrenninge). */
float cloudPhase(float c, float tau) {
  float a = 1.0, b = 1.0, g = 1.0, s = 0.0;
  for (int i = 0; i < 6; i++) {
    s += a * mix(hg(c, 0.82 * g), hg(c, -0.28 * g), 0.32) * exp(-tau * b);
    a *= 0.57; b *= 0.45; g *= 0.55;
  }
  return s;
}

/** Cloud march. rgb premultiplied, a = transmittance; dist = mean distance of what is seen. */
vec4 march(vec3 d, vec3 jit, out float dist) {
  dist = 1e4; vec4 res = vec4(0.0, 0.0, 0.0, 1.0);
  if (uLayer.z <= 0.0) return res;
  vec2 lo = shell(d.y, uLayer.x), hi = shell(d.y, uLayer.y), gr = shell(d.y, 0.0);
  float t0, t1;
  if (uAlt < uLayer.x) { if (d.y < 0.0 && gr.x < gr.y && gr.x > 0.0) return res; t0 = lo.y; t1 = hi.y; }
  else { t0 = 0.0; t1 = hi.y; if (d.y < 0.0 && lo.x < lo.y && lo.x > 0.0) t1 = lo.x; }
  t1 = min(t1, 330.0); if (t0 >= t1) return res;
  float t = t0, wsum = 0.0, tsum = 0.0, T = 1.0, F, hf, cosT[2]; vec3 C = vec3(0.0), amb = vec3(0.0); float ambT = 9.0;
  for (int k = 0; k < uLights; k++) cosT[k] = dot(d, uLightDir[k]);
  bool first = true;
  for (int i = 0; i < uSteps; i++) {
    float px = max(t * uRender.w, 0.002), mn = max(px * 0.85, 0.012) * uRender.y * (1.0 + float(i) * 0.004);
    if (first) { t += jit.x * mn; first = false; }
    vec3 p = d * t;
    float s = density(p, px, true, F, hf), crease = gCrease;
    if (s <= 0.0) { t += max(-F * 0.62, max(mn, t * 0.0016 * min(1.0 + float(i * i) * 1.5e-4, uAlt > uLayer.x ? 14.0 : 2.0))) * mix(0.8, 1.0, jit.y);   // longer when a ray skims a cloud floor for miles
      ambT = 9.0; if (t > t1) break; continue; }
    float ds = mn * mix(1.0, 3.0, smoothstep(0.5, 0.05, T));
    if (ambT > 1.6 * T) {                                    // refresh the ambient only when it can have changed
      ambT = T; float e = max(0.09, px * 2.0), hh; vec3 n;
      float g[4];                       // a loop, because every call in the text is compiled again
      for (int k = 0; k < 4; k++) { vec3 q = p + e * vec3(k == 1, k == 2, k == 3); Cloud c = cloudCoarse(q); g[k] = c.F + bumps(q, 1.0, c.rel, e * 0.5, false); }
      n = vec3(g[1], g[2], g[3]) - g[0]; n = -n / max(length(n), 1e-5); amb = shRad(n);
      // occlusion of the sky by neighbouring towers: what models the side away from the sun
      vec3 a = normalize(n * 0.8 + vec3(0.0, 0.7, 0.0)); float q1, q2, occ = 0.0, r = max(0.10, px * 1.5);
      for (int k = 0; k < 4; k++) { occ += density(p + a * r, max(px, r * 0.3), k < 2, q1, q2) * r * 0.9; r *= 2.1; }
      amb *= 0.22 + 0.95 * exp(-occ * 0.16);
    }
    float open = exp(-max(F, 0.0) * 7.0) * mix(0.4, 1.0, hf) * mix(0.35, 1.0, crease);  // deep creases and undersides see less sky
    vec3 S = amb * mix(0.27, 1.1, open);
    vec3 up = upAt(p); float h = altAt(p);
    for (int k = 0; k < uLights; k++) {
      vec3 E = uLightE[k] * sunT(h, dot(up, uLightDir[k]));
      if (max(E.r, E.b) < 1e-5 * max(amb.g, 1e-9)) continue;
      float tau = lightDepth(p, uLightDir[k], px, fract(jit.yz + float(i) * vec2(0.754, 0.569)));
      float powder = 1.0 - exp(-(tau + F * uLayer.z * 0.6) * 1.6 - 0.12);
      S += E * cloudPhase(cosT[k], tau) * mix(powder * mix(0.7, 1.05, crease), 1.0, smoothstep(-0.2, 0.75, cosT[k])) * 2.05;
    }
    float st = exp(-s * ds), w = T * (1.0 - st);
    C += w * S; T *= st; wsum += w; tsum += w * t;
    if (T < 0.006) { T = 0.0; break; }
    t += ds; if (t > t1) break;
  }
  if (wsum > 0.0) dist = tsum / wsum;
  return vec4(C, T);
}

/** High thin cloud as a lit sheet: streaks combed out by the wind, or a rippled mackerel field. */
vec4 sheet(int k, vec3 d, out float dist) {
  dist = 1e4; vec4 A = uSheetA[k], Bb = uSheetB[k];
  if (A.y <= 0.0 || A.z <= 0.0 || A.x < uAlt) return vec4(0, 0, 0, 1);
  vec2 g = shell(d.y, 0.0), s = shell(d.y, A.x);
  if (d.y < 0.0 && g.x < g.y && g.x > 0.0) return vec4(0, 0, 0, 1);
  float t = s.y; if (t > 600.0) return vec4(0, 0, 0, 1);
  vec3 p = d * t, up = upAt(p); float mu = max(dot(up, d), 0.02), foot = t * uRender.w / mu;
  float ca = cos(Bb.x), sa = sin(Bb.x); vec2 q = mat2(ca, sa, -sa, ca) * p.xz / A.w + Bb.w * 3.7;
  vec2 warp = vec2(fbm(q * 0.35 + 3.0, 4), fbm(q * 0.35 + 23.0, 4)) - 0.5;
  float patchy = fbm(q * 0.22 + warp * 0.6 + 11.0, 4);
  vec2 f = q + warp * vec2(1.3, 0.9); f.x /= Bb.y;
  // hair: each octave keeps the stretch, and fades out before it becomes smaller than a pixel
  float hair = 0.0, a = 0.5, w = 0.0; vec2 h = f * 1.6;
  for (int i = 0; i < 6; i++) {
    float size = A.w / (1.6 * pow(2.1, float(i))), v = smoothstep(0.7, 2.5, size / foot);
    hair += a * mix(0.5, gradNoise(h), v); w += a; h = h * 2.1 + vec2(5.3, 1.7) + warp * 1.3; a *= 0.56;
  }
  hair /= w;
  vec2 rp = q * 7.0 + warp * 9.0; float rip = 0.0;
  { vec2 i0 = floor(rp), fr = fract(rp); float m = 9.0; for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec2 gg = vec2(i, j), v = gg + 0.15 + 0.7 * hash22(i0 + gg) - fr; m = min(m, dot(v, v)); }
    rip = mix(0.5, 1.0 - sqrt(m), smoothstep(0.5, 2.0, A.w / 7.0 / foot)); rip = smoothstep(0.12, 0.75, rip + (hair - 0.5) * 0.8); }
  float cov = smoothstep(1.0 - A.y - 0.22, 1.0 - A.y + 0.30, patchy * 1.25 - 0.12);
  float strands = smoothstep(0.34, 0.80, hair + (cov - 0.5) * 0.25);
  float tau = A.z * cov * mix(strands * strands, rip, Bb.z) / max(mu, 0.10);
  float hh = altAt(p); vec3 S = mix(shRad(vec3(0, -1, 0)), shRad(vec3(0, 1, 0)), 0.45);
  for (int l = 0; l < uLights; l++) {
    vec3 E = uLightE[l] * sunT(hh, dot(up, uLightDir[l]));
    float c = dot(d, uLightDir[l]), sl = max(abs(dot(up, uLightDir[l])), 0.12);
    S += E * (mix(hg(c, 0.78), 1.0 / (4.0 * PI), 0.45) * exp(-tau * mu / sl * 0.5) + 0.05 * (1.0 - exp(-tau)));
  }
  float T = exp(-tau); dist = t;
  return vec4(S * (1.0 - T), T);
}

/** How much of light 0 reaches a point in the air, through the clouds. Coarse: it only has to draw shafts. */
float shaft(vec3 p, float j) {
  float tau = 0.0, s = 0.3 + 0.5 * j, ds = 0.6;
  for (int i = 0; i < 9; i++) { float F = cloudCoarse(p + uLightDir[0] * s).F; tau += uLayer.z * 0.7 * smoothstep(-0.1, 0.3, F) * ds; s += ds; ds *= 1.55; if (tau > 6.0) break; }
  return exp(-tau);
}

void render(vec3 d, vec3 jit, out vec3 L, out float space) {
  float dist[3]; vec4 c[3];
  for (int k = 0; k < 3; k++) { dist[k] = 1e4; c[k] = vec4(0, 0, 0, 1); }
  if (uMode == 0) {
    c[0] = march(d, jit, dist[0]);
    if (c[0].a > 0.004) { c[1] = sheet(0, d, dist[1]); c[2] = sheet(1, d, dist[2]); }
    // nearest first
    if (dist[1] > dist[2]) { float x = dist[1]; dist[1] = dist[2]; dist[2] = x; vec4 y = c[1]; c[1] = c[2]; c[2] = y; }
    if (dist[0] > dist[1]) { float x = dist[0]; dist[0] = dist[1]; dist[1] = x; vec4 y = c[0]; c[0] = c[1]; c[1] = y; }
    if (dist[1] > dist[2]) { float x = dist[1]; dist[1] = dist[2]; dist[2] = x; vec4 y = c[1]; c[1] = c[2]; c[2] = y; }
  }
  float r0 = RG + uAlt; vec2 gr = shell(d.y, 0.0); bool hit = d.y < 0.0 && gr.x < gr.y && gr.x > 0.0;
  float tM = hit ? gr.x : shell(d.y, RT - RG).y;
  float pr[2], pm[2];
  for (int k = 0; k < uLights; k++) { float m = dot(d, uLightDir[k]); pr[k] = 3.0 / (16.0 * PI) * (1.0 + m * m);
    float g = uAir.z; pm[k] = 1.5 * (1.0 - g * g) / (2.0 + g * g) * (1.0 + m * m) / (4.0 * PI * pow(1.0 + g * g - 2.0 * g * m, 1.5)) ; }
  L = vec3(0.0); vec3 T = vec3(1.0); float through = 1.0, tPrev = 0.0; int e = 0;
  // Steps bunch up near the eye; a cloud hit splits a step, so air in front of and behind it is counted exactly.
  const int N = 44;
  for (int i = 0; i < N; i++) {
    float b = float(i + 1) / float(N); b = b * b * (0.35 + 0.65 * b);
    float tn = b * tM;
    for (int guard = 0; guard < 4; guard++) {
      bool split = e < 3 && dist[e < 3 ? e : 2] < tn;
      float te = split ? max(dist[e], tPrev) : tn, dt = te - tPrev;
      if (dt > 0.0) {
        vec3 p = d * (tPrev + dt * mix(0.35, 0.65, jit.y)); float h = max(altAt(p), 0.0); vec3 up = upAt(p);
        Air A = airAt(h); vec3 S = uAirglow * (A.ray + A.mie);
        for (int k = 0; k < uLights; k++) {
          float mu = dot(up, uLightDir[k]); vec3 sh = sunT(h, mu);
          if (k == 0 && uRays > 0.0 && uMode == 0 && tPrev < 110.0) sh *= mix(1.0, shaft(p, jit.z), uRays);
          S += uLightE[k] * (sh * (A.ray * pr[k] + A.mie * pm[k]) + multi(h, mu) * (A.ray + A.mie));
        }
        vec3 ex = max(A.ext, vec3(1e-8)), st = exp(-ex * dt);
        L += through * T * S * (1.0 - st) / ex; T *= st;
      }
      tPrev = te;
      if (!split) break;
      L += through * T * c[e].rgb; through *= c[e].a; e++;
    }
    if (through < 0.002) break;
  }
  if (hit && through > 0.0) {
    vec3 p = d * tM, up = upAt(p), I = shRad(vec3(0, 1, 0)) * PI;
    for (int k = 0; k < uLights; k++) { float m = dot(up, uLightDir[k]); I += uLightE[k] * sunT(0.0, m) * max(m, 0.0); }
    L += through * T * uGround * I / PI; space = 0.0;
  } else {
    space = through * dot(T, vec3(0.3, 0.4, 0.3));
    // the band of the galaxy: soft enough to live in the cube, unlike the stars
    if (uNight > 0.0) {
      vec3 pole = normalize(vec3(0.55, 0.42, -0.72)); float b = dot(d, pole);
      float dust = fbm(d * 5.0 + 3.0, 5), band = exp(-b * b * 16.0);
      float g = band * smoothstep(0.25, 0.85, fbm(d * 3.0 + 31.0, 5) + 0.12) * (1.0 - 0.85 * smoothstep(0.47, 0.62, dust) * exp(-b * b * 90.0));
      L += through * T * g * uNight * vec3(0.85, 0.92, 1.05) / uExposure;
    }
  }
}
vec3 faceDir(int f, vec2 s) {
  vec3 d = f == 0 ? vec3(1, -s.y, -s.x) : f == 1 ? vec3(-1, -s.y, s.x) : f == 2 ? vec3(s.x, 1, s.y) : f == 3 ? vec3(s.x, -1, -s.y) : f == 4 ? vec3(s.x, -s.y, 1) : vec3(-s.x, -s.y, -1);
  return normalize(d);
}
void main() {
  vec3 L, jit = fract(hash33(vec3(gl_FragCoord.xy, float(uFace))) + float(uPass) * vec3(0.7549, 0.5698, 0.4381)); float space; vec3 d;   // passes fill each other's gaps
  if (uMode == 1) { float a = vUv.x * 2.0 * PI, y = vUv.y * 2.0 - 1.0, s = sqrt(max(1.0 - y * y, 0.0)); d = vec3(sin(a) * s, y, -cos(a) * s); jit = vec3(0.5); }
  else { vec2 j = fract(vec2(0.7548777, 0.5698403) * float(uPass) + 0.25) - 0.5; d = faceDir(uFace, (gl_FragCoord.xy + j) / uRender.x * 2.0 - 1.0); }
  render(d, jit, L, space);
  o = vec4(min(L * uExposure, vec3(400.0)), space) * uRender.z;
}`;

// Resamples the finished cube: a smaller copy for the light probe, or the small haze cube whose lower half repeats the horizon.
const COPY_FRAG = HEAD + /* glsl */`
uniform samplerCube uCube; uniform int uFace, uMode; uniform float uSize, uLod, uClamp; uniform vec3 uKey;
vec3 faceDir(int f, vec2 s) {
  vec3 d = f == 0 ? vec3(1, -s.y, -s.x) : f == 1 ? vec3(-1, -s.y, s.x) : f == 2 ? vec3(s.x, 1, s.y) : f == 3 ? vec3(s.x, -1, -s.y) : f == 4 ? vec3(s.x, -s.y, 1) : vec3(-s.x, -s.y, -1);
  return normalize(d);
}
void main() {
  if (uMode == 2) {           // horizon ring, 64 azimuths, averaged over the lowest few degrees
    float a = vUv.x * 6.28318530718; vec3 s = vec3(0.0);
    for (int i = 0; i < 8; i++) { float y = 0.008 + 0.012 * float(i); s += textureLod(uCube, vec3(sin(a), y, -cos(a)), uLod).rgb; }
    vec3 x = normalize(cross(vec3(0.0, 1.0, 0.0), uKey)), y = cross(uKey, x); float w = 0.0;   // alpha: share of the light's disc seen, over 2 degrees
    for (int i = 0; i < 24; i++) { float r = 0.035 * sqrt((float(i) + 0.5) / 24.0), k = float(i) * 2.4; w += textureLod(uCube, uKey + x * cos(k) * r + y * sin(k) * r, 0.0).a; }
    o = vec4(s / 8.0, w / 24.0); return;
  }
  vec3 d = faceDir(uFace, gl_FragCoord.xy / uSize * 2.0 - 1.0);
  if (uMode == 0) { o = vec4(min(textureLod(uCube, d, uLod).rgb, vec3(uClamp)), 1.0); return; }
  if (d.y < 0.0) d = normalize(vec3(d.x, 0.0, d.z) + 1e-5);
  vec3 t = normalize(vec3(-d.z, 0.0, d.x) + 1e-5), s = vec3(0.0); float w = 0.0;
  for (int i = -4; i <= 4; i++) for (int j = 0; j < 4; j++) {
    float k = exp(-float(i * i) * 0.12 - float(j) * 0.35);
    vec3 q = d + t * float(i) * 0.035 + vec3(0.0, 0.006 + float(j) * 0.022, 0.0);
    s += k * textureLod(uCube, q, uLod).rgb; w += k;
  }
  o = vec4(s / w, 1.0);
}`;

const SHOW_VERT = /* glsl */`out vec3 vDir; void main() { vDir = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); gl_Position = p.xyww; }`;
const SHOW_FRAG = /* glsl */`
precision highp float; precision highp int;
in vec3 vDir;
uniform samplerCube uCube; uniform vec3 uDisc, uDiscColor, uMoon, uMoonColor, uMoonLight; uniform vec4 uStars; uniform vec2 uMoonSize; uniform float uCubeSize;
${NOISE_GLSL}
/** Cubic filter: at 1440p the cube is magnified, and bilinear shows its texels as diamonds. */
vec4 cubic(vec3 d) {
  vec3 a = abs(d); float m = max(a.x, max(a.y, a.z)); vec3 q = d / m;
  vec2 uv = a.x == m ? q.yz : a.y == m ? q.xz : q.xy;
  vec2 s = (uv * 0.5 + 0.5) * uCubeSize - 0.5, f = fract(s), i = floor(s);
  bool rim = any(lessThan(i, vec2(2.0))) || any(greaterThan(i, vec2(uCubeSize - 4.0)));   // taps would leave the face
  vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f)), w1 = 1.0 + f * f * (-2.5 + 1.5 * f), w3 = f * f * (-0.5 + 0.5 * f), w2 = 1.0 - w0 - w1 - w3;
  vec2 g = w1 + w2, h = i + w2 / g; vec4 c = vec4(0.0), lo = vec4(1e9), hi = vec4(0.0); float w = 0.0;
  vec2 P[5]; float W[5];
  P[0] = h; W[0] = g.x * g.y; P[1] = vec2(h.x, i.y - 1.0); W[1] = g.x * w0.y; P[2] = vec2(h.x, i.y + 2.0); W[2] = g.x * w3.y;
  P[3] = vec2(i.x - 1.0, h.y); W[3] = w0.x * g.y; P[4] = vec2(i.x + 2.0, h.y); W[4] = w3.x * g.y;
  for (int k = 0; k < 5; k++) {
    vec2 u = (P[k] + 0.5) / uCubeSize * 2.0 - 1.0;
    vec3 e = a.x == m ? vec3(q.x, u) : a.y == m ? vec3(u.x, q.y, u.y) : vec3(u, q.z);
    vec4 t = textureLod(uCube, e, 0.0); c += t * W[k]; w += W[k]; lo = min(lo, t); hi = max(hi, t);
  }
  return rim ? textureLod(uCube, d, 0.0) : clamp(c / w, lo, hi);   // no ringing: a dark cloud before a bright horizon would get cyan edges
}
vec3 stars(vec3 d) {
  vec3 a = abs(d); float m = max(a.x, max(a.y, a.z)); int f = a.x == m ? 0 : a.y == m ? 1 : 2; float s = d[f] < 0.0 ? 1.0 : 0.0;
  vec2 q = atan((f == 0 ? d.yz : f == 1 ? d.xz : d.xy) / m) * 1.27324; vec3 sum = vec3(0.0);   // atan: equal cells all over the face
  float px = clamp(length(fwidth(q)) * 0.62, 5e-4, 2.5e-3);   // clamp: fwidth explodes on the cube edges
  for (int l = 0; l < 2; l++) {
    float n = l == 0 ? 26.0 : 78.0; vec2 g = q * n, id = floor(g);
    vec3 h = hash33(vec3(id + 200.0, float(f * 2) + s + float(l) * 9.0)), c = hash33(vec3(id + 700.0, float(f) + s * 3.0));
    vec2 v = (fract(g) - 0.15 - 0.7 * h.xy) / n; float r2 = dot(v, v) / (px * px);
    // magnitudes: most stars are near the limit of sight, a handful are bright
    float mag = pow(h.z, l == 0 ? 26.0 : 13.0) * (l == 0 ? 2.2 : 0.16);
    sum += mag * exp(-r2 * 1.4) * mix(vec3(1.0, 0.78, 0.58), vec3(0.70, 0.82, 1.0), smoothstep(0.1, 0.7, c.x));
  }
  return sum;
}
void main() {
  vec3 d = normalize(vDir); vec4 c = cubic(d); vec3 L = c.rgb; float open = clamp(c.a, 0.0, 1.0);
  if (uStars.x > 0.0) L += stars(d) * uStars.x * open * smoothstep(0.0, 0.16, d.y);
  float s = length(d - uDisc);
  if (s < 0.0062) { float k = clamp(s / 0.0055, 0.0, 1.0); L += uDiscColor * open * open * (0.35 + 0.65 * sqrt(max(1.0 - k * k, 0.0))) * (1.0 - smoothstep(0.0052, 0.0062, s)); }
  if (uMoonSize.x > 0.0) {
    vec3 x = normalize(cross(vec3(0.0, 1.0, 0.0), uMoon)), y = cross(uMoon, x); vec2 q = vec2(dot(d, x), dot(d, y)) / uMoonSize.x; float r = length(q);
    if (r < 1.03 && dot(d, uMoon) > 0.0) {
      vec3 n = vec3(q, sqrt(max(1.0 - r * r, 0.0)));
      float maria = smoothstep(0.42, 0.64, fbm(n * 1.7 + 4.2, 5)), rough = fbm(n * 9.0, 5), pits = 0.0;
      for (int i = 0; i < 3; i++) { float k = 5.0 * pow(2.1, float(i)); vec3 w = n * k, id = floor(w); vec3 v = fract(w) - 0.3 - 0.4 * hash33(id + 50.0); float e = length(v) * 3.2; pits += (smoothstep(1.0, 0.8, e) * smoothstep(0.5, 0.95, e) - 0.35 * smoothstep(0.8, 0.3, e)) * hash13(id + 9.0) / float(i + 1); }
      float alb = mix(0.92, 0.42, maria) * (0.75 + 0.5 * rough) * (1.0 + 0.12 * pits);
      vec3 l = vec3(dot(uMoonLight, x), dot(uMoonLight, y), dot(uMoonLight, -uMoon)); float nl = dot(n, l);
      float lit = smoothstep(-0.02, 0.35, nl + (rough - 0.5) * 0.12);            // regolith: no limb darkening
      float edge = 1.0 - smoothstep(0.985, 1.02, r);
      L = mix(L, L * 0.94, edge * open) + uMoonColor * alb * (lit + 0.006) * edge * open * open;
    }
  }
  // triangular dither, one 8-bit step at mid grey: enough to break bands in the smoothest gradients
  vec3 h = hash33(vec3(gl_FragCoord.xy, uStars.w)); L *= 1.0 + (h.x + h.y - 1.0) * 0.006;
  gl_FragColor = vec4(L, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// ---------------------------------------------------------------- parameters

/** Every parameter with its meaning. Presets only state what differs. */
export const DEFAULTS = {
  sun: { elevation: 30, azimuth: 60, intensity: 1 },
  moon: { elevation: -30, azimuth: 0, intensity: 0, size: 0.6, phase: 0.85 },  // intensity 1 = full moon; size = radius in degrees
  air: { turbidity: 1.5, height: 1.2, g: 0.8, ozone: [1.0, 1.72, 0.085], tint: [1, 1, 1] },    // ozone 1e-3/km: textbook values turn dusk purple in RGB, more red keeps it blue; tint below 1 in blue = desert dust
  altitude: 0.1,                                                               // eye above ground, km
  ground: [0.06, 0.07, 0.08],                                                  // albedo below the horizon
  exposure: { key: 0.22, ev: 0 },                                              // average sky maps to key, then ev stops on top
  night: 0,                                                                    // stars and milky way, 0..1
  clouds: { base: 1.3, density: 55, wisp: 0.35, soft: 0.3, bump: 3.2, relief: 1 },
  cumulus: { coverage: 0, cell: 9, height: 4, near: 8, seed: 1, bias: { azimuth: 0, width: 60, gain: 1 } },
  towers: [],                                                                  // { azimuth, dist, radius, height, anvil, seed }: composed by hand
  anvil: { height: 11.5, wind: 60 },
  eye: { radius: 0, width: 10, height: 0, ragged: 0.6, gap: { azimuth: 0, width: 30, depth: 0 } },
  deck: { top: 0, bump: 0.4, scale: 5, holes: 0, relief: 0.3 },                             // cloud floor or overcast, km above base
  sheets: [                                                                    // cirrus (ripple 0) or mackerel sky (ripple 1); exactly two
    { height: 9, coverage: 0, depth: 0.35, scale: 9, direction: 70, stretch: 6, ripple: 0, seed: 1 },
    { height: 6.5, coverage: 0, depth: 0.5, scale: 9, direction: 30, stretch: 2, ripple: 1, seed: 4 },
  ],
  rays: 0,                                                                     // cloud shadows in the air. Costs about 40% more bake
  haze: { visibility: 26, height: 900 },                                       // for aerial(): km to 2% contrast, scale height in metres
};
const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
function merge(a, b) {
  if (b === undefined) return structuredClone(a);
  if (Array.isArray(a) && a.length && isObj(a[0]) && Array.isArray(b)) return b.map((q, i) => merge(a[Math.min(i, a.length - 1)], q));
  if (!isObj(a) || !isObj(b)) return structuredClone(b);
  const r = {}; for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) r[k] = merge(a[k] ?? b[k], b[k]); return r;
}
/** Numeric interpolation of two full parameter sets of equal shape. */
export function lerpParams(a, b, t) {
  if (typeof a === 'number') return a + (b - a) * t;
  if (Array.isArray(a)) return a.map((v, i) => lerpParams(v, b[i] ?? v, t));
  if (isObj(a)) { const r = {}; for (const k in a) r[k] = lerpParams(a[k], b[k] ?? a[k], t); return r; }
  return t < 0.5 ? a : b;
}

const PRESETS = {};
/** Registers moods as a base plus changes; each mood inherits from the one before it. */
function preset(id, base, ...moods) { let p = merge(DEFAULTS, base); PRESETS[id] = moods.map((m) => (p = merge(p, m))); }

const cumulusBank = [
  { azimuth: 24, dist: 46, radius: 5.5, height: 4.2, seed: 1 }, { azimuth: -38, dist: 62, radius: 7, height: 4.8, seed: 2 },
  { azimuth: -8, dist: 85, radius: 8, height: 5.2, seed: 3 }, { azimuth: 118, dist: 58, radius: 7, height: 4.0, seed: 4 }, { azimuth: 200, dist: 50, radius: 6, height: 4.0, seed: 5 },
];
preset('estuary', {
  sun: { azimuth: 38 }, air: { turbidity: 1.6 }, ground: [0.03, 0.045, 0.055],
  clouds: { base: 1.0, density: 50, wisp: 0.5 }, cumulus: { coverage: 0.16, cell: 9, height: 2.6, near: 24, seed: 3 }, towers: cumulusBank,
  haze: { visibility: 22, height: 400 },
},
{ sun: { elevation: -5.5 }, air: { ozone: [2.0, 1.75, 0.05] }, night: 0.10, exposure: { key: 0.15 }, sheets: [{ coverage: 0.50, depth: 0.30, direction: 60 }, {}] },
{ sun: { elevation: -1.2 }, air: { ozone: [1.3, 1.72, 0.085] }, night: 0, exposure: { key: 0.20 }, sheets: [{ coverage: 0.52 }, { coverage: 0.30, depth: 0.25 }] },
{ sun: { elevation: 5 }, air: { ozone: [1.0, 1.72, 0.085] }, exposure: { key: 0.24 } },
{ sun: { elevation: 19 }, exposure: { key: 0.27 }, sheets: [{ coverage: 0.5, depth: 0.28 }, { coverage: 0.22, depth: 0.2 }] });

const canyonTowers = [
  { azimuth: 17, dist: 44, radius: 8.5, height: 11, seed: 12 }, { azimuth: 33, dist: 60, radius: 9, height: 8, seed: 13 }, { azimuth: -31, dist: 60, radius: 11, height: 12, seed: 14 },
  { azimuth: -50, dist: 78, radius: 10, height: 8, seed: 15 }, { azimuth: 92, dist: 54, radius: 10, height: 11.5, seed: 17 }, { azimuth: 110, dist: 70, radius: 9, height: 7, seed: 18 }, { azimuth: 160, dist: 52, radius: 8, height: 10, seed: 19 }, { azimuth: 236, dist: 64, radius: 11, height: 11, seed: 20 },
];
preset('canyon', {
  sun: { azimuth: -62 }, air: { turbidity: 2.6, height: 1.6, tint: [1, 0.93, 0.82] }, altitude: 0.3, ground: [0.22, 0.12, 0.075],
  clouds: { base: 2.2, density: 60, wisp: 0.55, bump: 3.8 }, cumulus: { coverage: 0.2, cell: 10, height: 4, near: 30, seed: 19 }, towers: canyonTowers,
  haze: { visibility: 30, height: 1500 },
},
{ sun: { elevation: 9.5 }, exposure: { key: 0.19 }, sheets: [{ coverage: 0.4, depth: 0.2, direction: 20 }, {}] },
{ sun: { elevation: 4 }, exposure: { key: 0.18 }, sheets: [{ coverage: 0.48 }, { coverage: 0.2, depth: 0.25 }] },
{ sun: { elevation: 0.1 }, exposure: { key: 0.15 }, sheets: [{ coverage: 0.55 }, { coverage: 0.35 }] },
{ sun: { elevation: -4.8 }, air: { ozone: [2.0, 1.75, 0.05] }, exposure: { key: 0.11 }, night: 0.10 });

const stormTowers = [
  { azimuth: 14, dist: 44, radius: 9, height: 12.5, anvil: 20, seed: 21 }, { azimuth: -58, dist: 58, radius: 11, height: 11.5, anvil: 17, seed: 22 },
  { azimuth: 98, dist: 52, radius: 10, height: 11, anvil: 0, seed: 23 }, { azimuth: 176, dist: 60, radius: 12, height: 12, anvil: 18, seed: 24 }, { azimuth: 45, dist: 64, radius: 11, height: 9, anvil: 0, seed: 25 },
];
preset('storm', {
  sun: { azimuth: 33 }, air: { turbidity: 1.0, height: 1.5 }, altitude: 3.35, ground: [0.3, 0.3, 0.32],
  moon: { azimuth: -26, elevation: 24, intensity: 1, size: 0.95, phase: 0.86 },
  clouds: { base: 0.6, density: 45, wisp: 0.4, bump: 3.4, relief: 1.05 }, towers: stormTowers, anvil: { height: 12, wind: 75 },
  eye: { radius: 26, width: 16, height: 8, ragged: 0.75, gap: { azimuth: 46, width: 34, depth: 0.72 } }, deck: { top: 2.35, bump: 0.45, scale: 6 },
  haze: { visibility: 34, height: 2500 },
},
{ sun: { elevation: -16 }, air: { ozone: [1.8, 1.75, 0.05] }, exposure: { key: 0.055 }, night: 1 },
{ sun: { elevation: -11.5 }, moon: { elevation: 19 }, exposure: { key: 0.055 }, night: 0.8, sheets: [{ height: 13, coverage: 0.4, depth: 0.2 }, {}] },
{ sun: { elevation: -3.2 }, air: { ozone: [1.7, 1.75, 0.05] }, moon: { elevation: 13, intensity: 0.6 }, exposure: { key: 0.13 }, night: 0.15 },
{ sun: { elevation: 2.6 }, air: { ozone: [0.9, 1.72, 0.085] }, moon: { elevation: 7, intensity: 0.2 }, exposure: { key: 0.12 }, night: 0, rays: 0.9 });

export const presetNames = Object.keys(PRESETS);
/** Full parameters for a preset at mood 0..1, blended between its four moods. */
export function skyPreset(id, mood = 0) {
  const m = PRESETS[id] ?? PRESETS.estuary, x = Math.min(Math.max(mood, 0), 1) * (m.length - 1), i = Math.min(Math.floor(x), m.length - 2);
  return lerpParams(m[i], m[i + 1], x - i);
}

// ---------------------------------------------------------------- CPU side

const dirOf = (azimuth, elevation, out = new THREE.Vector3()) => { const a = azimuth * DEG, e = elevation * DEG; return out.set(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)); };
const lum = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
/** What is left of a light from outside at the viewer. Same model as the shader. */
function transmittance(P, dir) {
  const r0 = RG + P.altitude, b = r0 * dir.y, h2 = P.altitude * (2 * RG + P.altitude);
  if (dir.y < 0 && b * b > h2) return [0, 0, 0];
  const tM = -b + Math.sqrt(b * b + (RT - r0) * (RT + r0)), tau = [0, 0, 0];
  for (let i = 0; i < 80; i++) {
    const a = (i / 80) ** 2, c = ((i + 1) / 80) ** 2, t = (a + c) / 2 * tM, h = Math.max(Math.sqrt(r0 * r0 + 2 * b * t + t * t) - RG, 0), dt = (c - a) * tM;
    const R = Math.exp(-h / 8), M = Math.exp(-h / P.air.height) * P.air.turbidity, O = Math.max(0, 1 - Math.abs(h - 25) / 15);
    [5.802, 13.558, 33.1].forEach((v, k) => { tau[k] += (v * R + 4.44 * M * (1 + (1 - P.air.tint[k]) * 0.5) + P.air.ozone[k] * O) * 1e-3 * dt; });
  }
  return tau.map((v) => Math.exp(-v));
}

/** Runs a full-target pass without disturbing whoever else is using the renderer. */
class Painter {
  constructor(renderer) {
    this.r = renderer; this.scene = new THREE.Scene(); this.cam = new THREE.Camera();
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.mesh = new THREE.Mesh(g); this.mesh.frustumCulled = false; this.scene.add(this.mesh);
  }
  draw(material, target, layer = 0) {
    const r = this.r, rt = r.getRenderTarget(), f = r.getActiveCubeFace(), m = r.getActiveMipmapLevel(), ac = r.autoClear, xr = r.xr.enabled, sh = r.shadowMap.autoUpdate;
    r.autoClear = false; r.xr.enabled = false; r.shadowMap.autoUpdate = false;
    this.mesh.material = material; r.setRenderTarget(target, layer); r.render(this.scene, this.cam);
    r.setRenderTarget(rt, f, m); r.autoClear = ac; r.xr.enabled = xr; r.shadowMap.autoUpdate = sh;
  }
  dispose() { this.mesh.geometry.dispose(); }
}
const pass = (fragmentShader, uniforms, extra) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.NoBlending, ...extra });
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));

// Things that do not depend on parameters are kept per renderer: the noise volume and the compiled programs.
const shared = new WeakMap();
async function getShared(renderer) {
  let s = shared.get(renderer);
  if (!s) shared.set(renderer, s = makeShared(renderer));
  return s;
}
async function makeShared(renderer) {
  const painter = new Painter(renderer), V = (v) => ({ value: v }), v4s = (n) => Array.from({ length: n }, () => new THREE.Vector4());
  const volume = new THREE.WebGL3DRenderTarget(128, 128, 128, { depthBuffer: false, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true });
  volume.texture.wrapS = volume.texture.wrapT = volume.texture.wrapR = THREE.RepeatWrapping; volume.texture.mipmapsAutoUpdate = false;
  const towers = new THREE.WebGL3DRenderTarget(96, 72, 96, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false });
  const air = { uAir: V(new THREE.Vector4()), uMieTint: V(new THREE.Vector3()), uOzone: V(new THREE.Vector3()) };
  const mats = {
    volume: pass(VOLUME_FRAG, { uSlice: V(0) }),
    trans: pass(TRANS_FRAG, { ...air }),
    multi: pass(MULTI_FRAG, { ...air, uTrans: V(null), uGround: V(new THREE.Vector3()) }),
    towers: pass(LIB_FRAG, { uSlice: V(0) }),
    pick: pass(PICK_FRAG, { uTower: V(null) }),
    weather: pass(WEATHER_FRAG, { uCu: V(new THREE.Vector4()), uCuBias: V(new THREE.Vector4()), uTower: V(v4s(10)), uAnvil: V(v4s(10)), uEye: V(new THREE.Vector4()), uGap: V(new THREE.Vector4()), uDeck: V(new THREE.Vector4()) }),
    slope: pass(SLOPE_FRAG, { uMap: V(null), uSize: V(new THREE.Vector2()) }),
    sky: pass(SKY_FRAG, {
      ...air, uTrans: V(null), uMulti: V(null), uVolume: V(volume.texture), uTowers: V(towers.texture), uWeather: V(null), uPick: V(null), uTower: V(v4s(10)), uTowerSeed: V(new Array(10).fill(0)), uMode: V(0), uFace: V(0), uPass: V(0), uSteps: V(190), uLights: V(1), uRender: V(new THREE.Vector4()),
      uAlt: V(0), uExposure: V(1), uNight: V(0), uRays: V(0), uLightDir: V([new THREE.Vector3(), new THREE.Vector3()]), uLightE: V([new THREE.Vector3(), new THREE.Vector3()]),
      uGround: V(new THREE.Vector3()), uSH: V(Array.from({ length: 4 }, () => new THREE.Vector3())), uAirglow: V(new THREE.Vector3()),
      uLayer: V(new THREE.Vector4()), uShape: V(new THREE.Vector4()), uFloor: V(new THREE.Vector2()), uSheetA: V(v4s(2)), uSheetB: V(v4s(2)),
    }, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor }),
    copy: pass(COPY_FRAG, { uCube: V(null), uFace: V(0), uMode: V(0), uSize: V(0), uLod: V(0), uClamp: V(60), uKey: V(new THREE.Vector3(0, 0, 1)) }),
  };
  for (const k in mats) mats[k].name = `sky.${k}`;
  const t0 = performance.now();
  // compile off the main thread where the driver allows it
  // three keys programs on the output colour space, so without a target bound this would compile the wrong variant
  const rt = renderer.getRenderTarget(); renderer.setRenderTarget(towers);
  const ready = Promise.all(Object.values(mats).map((m) => { const sc = new THREE.Scene(), q = new THREE.Mesh(painter.mesh.geometry, m); q.frustumCulled = false; sc.add(q); return renderer.compileAsync(sc, painter.cam); }));
  renderer.setRenderTarget(rt); await ready;
  for (let i = 0; i < 128; i++) {
    mats.volume.uniforms.uSlice.value = (i + 0.5) / 128; volume.texture.mipmapsAutoUpdate = i === 127; painter.draw(mats.volume, volume, i);
    if (i % 32 === 31) await gpuDone(renderer);
  }
  for (let i = 0; i < 96; i++) { mats.towers.uniforms.uSlice.value = (i + 0.5) / 96; painter.draw(mats.towers, towers, i); if (i % 12 === 11) await gpuDone(renderer); }
  return { painter, mats, volume, towers, compileMs: performance.now() - t0, lock: Promise.resolve() };
}

const half = (w, h, extra) => new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false, ...extra });
const SUN_E = [20, 19.2, 18.2], MOON_E = [0.72e-5, 0.86e-5, 1.0e-5].map((v) => v * 12);

/**
 * Bakes a sky. opts: quality, size (cube face override), budgetMs (GPU time per slice, default 22), onProgress(0..1).
 * Calls are queued per renderer, so overlapping bakes are safe.
 */
export async function bakeSky(renderer, params, opts = {}) {
  const t0 = performance.now(), S = await getShared(renderer);
  const run = S.lock.then(() => bake(renderer, S, merge(DEFAULTS, params), opts, t0));
  S.lock = run.catch(() => {});
  return run;
}

async function bake(renderer, S, P, { quality = 'high', size, budgetMs = 22, probe: wantEnv = true, onMesh, onProgress } = {}, t0) {
  const Q = { ...(QUALITY[quality] ?? QUALITY.high) }; if (size) Q.cube = size;
  const { painter, mats } = S, gl = renderer.getContext(), sky = mats.sky.uniforms, junk = [];
  let gpuMs = 0, slices = 0, worst = 0;

  // atmosphere tables
  const trans = half(256, 64), multi = half(32, 32); junk.push(trans, multi);
  sky.uAir.value.set(P.air.turbidity, P.air.height, P.air.g, 0); sky.uOzone.value.set(...P.air.ozone).multiplyScalar(1e-3); sky.uMieTint.value.set(...P.air.tint);
  mats.multi.uniforms.uTrans.value = sky.uTrans.value = trans.texture; sky.uMulti.value = multi.texture;
  mats.multi.uniforms.uGround.value.set(...P.ground);
  painter.draw(mats.trans, trans); painter.draw(mats.multi, multi);

  // cloud map
  const wx = Q.weather, wy = wx / 2, mapA = half(wx, wy, { wrapS: THREE.RepeatWrapping }), mapB = half(wx, wy, { wrapS: THREE.RepeatWrapping }); junk.push(mapA, mapB);
  const W = mats.weather.uniforms, C = P.cumulus, set4 = (u, a, b, c, d) => u.value.set(a, b, c, d);
  set4(W.uCu, C.coverage, C.cell, C.height, C.near); set4(W.uCuBias, C.bias.azimuth * DEG, C.bias.width * DEG, C.bias.gain, C.seed);
  let top = C.coverage > 0 ? C.height : 0;
  W.uTower.value.forEach((v, i) => {
    const t = P.towers[i], a = W.uAnvil.value[i];
    if (!t) { v.set(0, 0, 0, 0); a.set(0, 0, 0, 0); return; }
    const d = dirOf(t.azimuth, 0), w = dirOf(P.anvil.wind, 0), q = t.anvil ?? 0;
    v.set(d.x * t.dist, d.z * t.dist, t.radius, t.height); a.set(q, w.x * q * 0.55, w.z * q * 0.55, t.seed ?? i); sky.uTowerSeed.value[i] = t.seed ?? i;
    top = Math.max(top, t.height * 1.15, q ? P.anvil.height - P.clouds.base + 2 : 0);
  });
  set4(W.uEye, P.eye.radius, P.eye.width, P.eye.height, P.eye.ragged); set4(W.uGap, P.eye.gap.azimuth * DEG, P.eye.gap.width * DEG, P.eye.gap.depth, 0);
  set4(W.uDeck, P.deck.top, P.deck.bump, P.deck.scale, P.deck.holes);
  top = Math.max(top, P.eye.height * 1.6, P.deck.top + P.deck.bump * 2);
  painter.draw(mats.weather, mapA); mats.slope.uniforms.uMap.value = mapA.texture; mats.slope.uniforms.uSize.value.set(wx, wy); painter.draw(mats.slope, mapB);
  sky.uWeather.value = mapB.texture;
  const pick = half(1024, 512, { type: THREE.UnsignedByteType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, wrapS: THREE.RepeatWrapping }); junk.push(pick);
  mats.pick.uniforms.uTower.value = sky.uTower.value = W.uTower.value; painter.draw(mats.pick, pick); sky.uPick.value = pick.texture;

  // lights
  const sunDir = dirOf(P.sun.azimuth, P.sun.elevation), moonDir = dirOf(P.moon.azimuth, P.moon.elevation), useMoon = P.moon.intensity > 0;
  const sunE = SUN_E.map((v) => v * P.sun.intensity), moonE = MOON_E.map((v) => v * P.moon.intensity);
  sky.uLights.value = useMoon ? 2 : 1;
  sky.uLightDir.value[0].copy(sunDir); sky.uLightDir.value[1].copy(moonDir); sky.uLightE.value[0].set(...sunE); sky.uLightE.value[1].set(...moonE);
  sky.uAlt.value = P.altitude; sky.uGround.value.set(...P.ground); sky.uRays.value = P.rays;
  sky.uAirglow.value.set(1.0, 1.25, 1.5).multiplyScalar(2.2e-6);                // a moonless sky is still not black
  set4(sky.uLayer, P.clouds.base, P.clouds.base + top + P.clouds.bump * 0.3 * P.clouds.relief, top > 0 ? P.clouds.density : 0, P.clouds.wisp);
  set4(sky.uShape, P.clouds.bump, P.clouds.relief, P.clouds.soft, P.anvil.height);
  sky.uFloor.value.set(P.deck.top > 0 ? P.deck.top : -9, P.deck.relief);
  P.sheets.slice(0, 2).forEach((s, i) => { sky.uSheetA.value[i].set(s.height, s.coverage, s.depth, s.scale); sky.uSheetB.value[i].set((s.direction - 90) * DEG, s.stretch, s.ripple, s.seed); });

  // Probe of the clear sky: gives the ambient light on the clouds, the exposure and the glow before sunrise.
  const PW = 48, PH = 32, probe = half(PW, PH, { type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }), px = new Float32Array(PW * PH * 4); junk.push(probe);
  for (const v of sky.uSH.value) v.set(0, 0, 0);
  sky.uMode.value = 1; sky.uExposure.value = 1; sky.uNight.value = 0; sky.uPass.value = 0; sky.uSteps.value = Math.round(Q.steps * (P.altitude > P.clouds.base ? 1.5 : 1));   // eye among the clouds: rays skim the floor for miles
  set4(sky.uRender, PW, Q.fine, 1, 0.05);
  mats.sky.blending = THREE.NoBlending; painter.draw(mats.sky, probe); mats.sky.blending = THREE.CustomBlending;
  await renderer.readRenderTargetPixelsAsync(probe, 0, 0, PW, PH, px);
  const sh = [[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]], upper = [0, 0, 0], glow = new THREE.Vector3();
  for (let j = 0; j < PH; j++) for (let i = 0; i < PW; i++) {
    const y = (j + 0.5) / PH * 2 - 1, a = (i + 0.5) / PW * 2 * Math.PI, s = Math.sqrt(1 - y * y), d = [Math.sin(a) * s, y, -Math.cos(a) * s], k = (j * PW + i) * 4, w = 1 / (PW * PH);
    for (let c = 0; c < 3; c++) { const v = px[k + c]; sh[0][c] += v * w; for (let q = 0; q < 3; q++) sh[q + 1][c] += v * d[q] * 2 * w; if (y > 0) upper[c] += v * w * 2; }
    if (y > 0) { const l = lum(px[k], px[k + 1], px[k + 2]) * w * 2; glow.x += d[0] * l; glow.y += d[1] * l; glow.z += d[2] * l; }
  }
  sky.uSH.value.forEach((v, i) => v.set(...sh[i]));
  const Tsun = transmittance(P, sunDir), Tmoon = transmittance(P, moonDir), sunG = sunE.map((v, i) => v * Tsun[i]), moonG = moonE.map((v, i) => v * Tmoon[i]);
  const level = lum(...upper) + 0.06 * (lum(...sunG) * Math.max(sunDir.y, 0.05) + lum(...moonG));
  const exposure = P.exposure.key / Math.max(level, 1e-9) * 2 ** P.exposure.ev;

  // the bake proper, in slices sized to the measured speed of this GPU
  const cube = new THREE.WebGLCubeRenderTarget(Q.cube, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
  cube.texture.mipmapsAutoUpdate = false; cube.scissorTest = true;
  sky.uMode.value = 0; sky.uExposure.value = exposure; sky.uNight.value = P.night * 0.09;
  const N = Q.cube, tile = N / 8, total = 6 * 64 * Q.spp; let done = 0, batch = 1;
  // How long the GPU takes to answer when it has nothing to do. A busy browser or a hidden tab makes that long. Taken for work it would shrink the
  // slices to one tile each and pay the wait 1500 times over, so it is timed by itself, again whenever a slice seems slow, and left out.
  const answer = async () => { const t = performance.now(); await gpuDone(renderer); return performance.now() - t; };
  await gpuDone(renderer); let lag = await answer();
  let started = performance.now(), queued = 0;
  for (let f = 0; f < 6; f++) for (let ty = 0; ty < 8; ty++) for (let tx = 0; tx < 8; tx++) for (let s = 0; s < Q.spp; s++) {
    // set everything again after each pause: another caller may have drawn in between
    sky.uFace.value = f; sky.uPass.value = s; set4(sky.uRender, N, Q.fine, 1 / Q.spp, Math.PI / 2 / N);
    cube.scissor.set(tx * tile, ty * tile, tile, tile);
    mats.sky.blending = s ? THREE.CustomBlending : THREE.NoBlending;
    painter.draw(mats.sky, cube, f); done++;
    if (++queued >= batch) {
      await gpuDone(renderer); const ms = performance.now() - started; gpuMs += ms; slices++; worst = Math.max(worst, ms);
      lag = Math.min(lag, ms);
      const aim = () => Math.max(budgetMs, Math.min(lag, 100)); // where every answer takes long, ask less often
      if (ms - lag > aim()) lag = Math.min(ms, await answer());
      batch = Math.max(1, Math.min(64, Math.round(batch * Math.min(2, Math.max(0.4, aim() / Math.max(ms - lag, 1))))));
      onProgress?.(done / total * 0.95); await sleep(0); started = performance.now(); queued = 0;
    }
  }
  await gpuDone(renderer);
  sky.uMode.value = 1; cube.scissorTest = false;

  // mips, light probe, haze
  const cp = mats.copy.uniforms;
  gl.bindTexture(gl.TEXTURE_CUBE_MAP, null); mip(renderer, cube.texture);
  cp.uCube.value = cube.texture;
  const small = wantEnv ? new THREE.WebGLCubeRenderTarget(Math.min(Q.env, N), { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: false }) : null; if (small) junk.push(small);
  const haze = new THREE.WebGLCubeRenderTarget(32, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: false });
  for (let f = 0; f < 6; f++) {
    cp.uFace.value = f;
    if (small) { cp.uMode.value = 0; cp.uSize.value = small.width; cp.uLod.value = Math.log2(N / small.width); painter.draw(mats.copy, small, f); }
    cp.uMode.value = 1; cp.uSize.value = 32; cp.uLod.value = Math.log2(N / 64); painter.draw(mats.copy, haze, f);
  }
  const ringT = half(64, 1, { type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }), ring = new Float32Array(256); junk.push(ringT);
  cp.uKey.value.copy(sunG[0] * 1e3 > moonG[0] * 1e3 ? sunDir : moonDir); cp.uMode.value = 2; cp.uLod.value = Math.log2(N / 128); painter.draw(mats.copy, ringT);
  await renderer.readRenderTargetPixelsAsync(ringT, 0, 0, 64, 1, ring);
  const env = small ? (await reflections(renderer)).fromCubemap(small.texture) : null;
  cp.uCube.value = null;

  // Key light. Crossing from moon to glow to sun must not jump, so the strongest one sets the direction and the glow fills in.
  const sunL = lum(...sunG), moonL = lum(...moonG), gLen = glow.length(), glowDir = glow.clone().normalize();
  if (glowDir.y < 0.2) { glowDir.y = 0.2; glowDir.normalize(); }
  const glowL = gLen * 1.6, glowTint = [0, 1, 2].map((c) => Math.max(1e-9, sh[0][c] + (sh[1][c] * glowDir.x + sh[2][c] * glowDir.y + sh[3][c] * glowDir.z) * 0.5)), gl0 = lum(...glowTint);
  const key = new THREE.Vector3(), color = new THREE.Color(0, 0, 0), kinds = { sun: [sunDir, sunG, sunL], moon: [moonDir, moonG, moonL], glow: [glowDir, glowTint.map((v) => v / gl0 * glowL), glowL] };
  const kind = Object.keys(kinds).reduce((a, b) => (kinds[b][2] > kinds[a][2] ? b : a));
  key.copy(kinds[kind][0]); if (key.y < 0.03) { key.y = 0.03; key.normalize(); }
  // a cloud before the sun dims it, but never puts the stage out: the game needs its hero light
  const open = kind === 'glow' ? 1 : 0.35 + 0.65 * Math.min(1, ring[3] * 1.1);
  color.setRGB(...kinds[kind][1].map((v) => v * exposure * open));

  const mesh = makeMesh(cube.texture, N, P, { sunDir, sunG, moonDir, moonE, Tmoon, exposure }); onMesh?.(mesh);
  await linear(renderer, () => renderer.compileAsync(mesh, painter.cam));
  for (const t of junk) t.dispose();
  await gpuDone(renderer); onProgress?.(1);
  const horizon = (d, out = new THREE.Color()) => {
    const x = ((Math.atan2(d.x, -d.z) / (2 * Math.PI) + 1) % 1) * 64 - 0.5, i = Math.floor(x), f = x - i, a = ((i + 64) % 64) * 4, b = ((i + 1) % 64) * 4;
    return out.setRGB(ring[a] + (ring[b] - ring[a]) * f, ring[a + 1] + (ring[b + 1] - ring[a + 1]) * f, ring[a + 2] + (ring[b + 2] - ring[a + 2]) * f);
  };
  return {
    cube: cube.texture, env: env?.texture ?? null, haze: haze.texture, mesh, params: P, exposure, keyKind: kind,
    sunDir: key, sunColor: color, sunTrueDir: sunDir, moonDir,
    skyColor: new THREE.Color().setRGB(...upper.map((v) => v * exposure)), groundColor: new THREE.Color().setRGB(...P.ground),
    horizonColor: horizon,
    stats: { compileMs: S.compileMs, totalMs: performance.now() - t0, gpuMs, slices, worstSliceMs: worst, size: N, bytes: N * N * 6 * 8 * 4 / 3 },
    dispose() { cube.dispose(); env?.dispose(); haze.dispose(); mesh.geometry.dispose(); mesh.material.dispose(); },
  };
}
/** Builds the mip chain once, after the last slice; three would redo it after every slice. */
function mip(renderer, texture) {
  const gl = renderer.getContext(); renderer.state.bindTexture(gl.TEXTURE_CUBE_MAP, renderer.properties.get(texture).__webglTexture);
  gl.generateMipmap(gl.TEXTURE_CUBE_MAP); renderer.state.unbindTexture();
}

function makeMesh(cube, size, P, k) {
  const V = (value) => ({ value }), max = Math.max(...k.sunG, 1e-9), moonLit = P.moon.intensity > 0, ph = (1 - P.moon.phase) * Math.PI, side = dirOf(P.moon.azimuth + 90, 0);
  const light = k.moonDir.clone().multiplyScalar(-Math.cos(ph)).addScaledVector(side, Math.sin(ph)).normalize();
  const visible = k.sunDir.y > -0.012 && max > 1e-6;
  const material = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, vertexShader: SHOW_VERT, fragmentShader: `layout(location = 0) out highp vec4 sbbOut;\n#define gl_FragColor sbbOut\n${SHOW_FRAG}`, side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
    uniforms: {
      uCube: V(cube), uCubeSize: V(size), uDisc: V(k.sunDir), uMoon: V(k.moonDir), uMoonLight: V(light),
      // The true disc is 50 000 times paper white. Enough to bloom, not enough to blow up a half float blur.
      uDiscColor: V(new THREE.Vector3(...(visible ? k.sunG.map((v) => v / max * Math.min(160, max * k.exposure * 60)) : [0, 0, 0]))),
      uMoonColor: V(new THREE.Vector3(...k.Tmoon.map((v, i) => v * [1, 0.97, 0.9][i] * 2.2 * Math.min(1, P.moon.intensity * 1.5)))),
      uMoonSize: V(new THREE.Vector2(moonLit ? P.moon.size * DEG : 0, 0)), uStars: V(new THREE.Vector4(P.night * 1.6, 0, 0, 1)),
    },
  });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), material);
  mesh.name = 'sky'; mesh.frustumCulled = false; mesh.renderOrder = -1000; mesh.matrixAutoUpdate = false;
  return mesh;
}

// ---------------------------------------------------------------- rig

/** What AERIAL_GLSL reads. Filled in when a sky arrives. */
export const skyUniforms = () => { const V = (value) => ({ value }); return { uHaze: V(null), uHazeBeta: V(new THREE.Vector3()), uHazeShape: V(new THREE.Vector2(0, 1 / 1000)), uSunDir: V(new THREE.Vector3(0, 1, 0)), uSunColor: V(new THREE.Vector3()), uSkyCube: V(null) }; };

/** Background, sun with shadows and environment for a scene, with mood changes. Most worlds need nothing else from here.
 *  uniforms: from skyUniforms(), to have them before the sky is ready. onMesh(mesh): change the background before it compiles.
 *  probe: false leaves scene.environment alone, for worlds that draw reflections of their own from more than the sky. */
export async function createSkyRig(renderer, scene, presetId, { quality = 'high', mood = 0, params, shadowExtent = 34, budgetMs, probe = true, uniforms = skyUniforms(), onMesh, onProgress } = {}) {
  const at = (m) => (params ? merge(skyPreset(presetId, m), params) : skyPreset(presetId, m));
  const sun = new THREE.DirectionalLight(0xffffff, 1), size = { low: 1024, medium: 2048, high: 2048, ultra: 4096 }[quality] ?? 2048;
  sun.castShadow = true; sun.shadow.mapSize.set(size, size); sun.shadow.bias = -0.00005; sun.shadow.normalBias = 0.02;
  const sc = sun.shadow.camera; sc.left = sc.bottom = -shadowExtent; sc.right = sc.top = shadowExtent; sc.near = 1; sc.far = 260;
  scene.add(sun, sun.target);
  const x = new THREE.Vector3(), y = new THREE.Vector3(), c = new THREE.Vector3(), last = new THREE.Vector3();
  const rig = {
    sky: null, sun, uniforms, mood,
    /** Moves the shadow box with the ball in whole texels, so shadow edges do not crawl. */
    update(focus) {
      const d = rig.sky.sunDir, texel = shadowExtent * 2 / size; if (focus) last.copy(focus);
      x.set(-d.z, 0, d.x).normalize(); y.crossVectors(d, x);
      const a = Math.round(last.dot(x) / texel) * texel, b = Math.round(last.dot(y) / texel) * texel;
      c.copy(d).multiplyScalar(last.dot(d)).addScaledVector(x, a).addScaledVector(y, b);
      sun.target.position.copy(c); sun.position.copy(c).addScaledVector(d, 130); sun.target.updateMatrixWorld();
    },
    async setMood(m, o = {}) { rig.mood = m; const s = await bakeSky(renderer, at(m), { quality, budgetMs, probe, onMesh, onProgress, ...o }); if (rig.mood !== m || rig.gone) { s.dispose(); return; } use(s); },
    dispose() { rig.gone = true; scene.remove(sun, sun.target); sun.dispose(); if (rig.sky) { scene.remove(rig.sky.mesh); rig.sky.dispose(); } if (rig.sky?.env && scene.environment === rig.sky.env) scene.environment = null; },
  };
  function use(s) {
    const old = rig.sky; rig.sky = s; scene.add(s.mesh); if (s.env) scene.environment = s.env; scene.environmentIntensity = 1;
    const k = Math.max(s.sunColor.r, s.sunColor.g, s.sunColor.b, 1e-6); sun.color.copy(s.sunColor).multiplyScalar(1 / k); sun.intensity = k;
    uniforms.uHaze.value = s.haze; uniforms.uSkyCube.value = s.cube; uniforms.uSunDir.value.copy(s.sunDir); uniforms.uSunColor.value.set(s.sunColor.r, s.sunColor.g, s.sunColor.b);
    // Koschmieder: 3.91 / visibility; air scatters blue first, dust hardly cares
    const b = 3.91 / (s.params.haze.visibility * 1000), t = Math.min(s.params.air.turbidity / 6, 1); uniforms.uHazeBeta.value.set(b * (0.72 + 0.2 * t), b, b * (1.5 - 0.35 * t)); uniforms.uHazeShape.value.set(-70, 1 / s.params.haze.height);
    if (old) { scene.remove(old.mesh); old.dispose(); }
    rig.update();
  }
  await rig.setMood(mood);
  return rig;
}
