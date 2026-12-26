// The Standing Storm (expert track): the eye of a hurricane that stopped mid-turn. See docs/DESIGN.md.
//
//   const world = await create(renderer, scene, { quality, mood });
//   world.update(dt, t, camera, focus)   call after the camera has moved: the cloud deck is drawn from it
//   world.setMood(m)                     0 night, moon and the held lightning .. 1 first light through the eyewall
//   world.wake(k)                        0..1 the storm begins to turn, the rain falls, the light grows
//   world.flash(k)                       kicks the held lightning; it dies away by itself in about half a second
//
// WHAT IS WHERE
//   Kilometres out   sky.js bakes stars, moon and the eyewall into a cube. A few lines are added to its shader so
//                    that the lightning can glow inside the wall and the wall can turn.
//   200 m to 6 km    a raymarched cloud deck, drawn small once a frame and accumulated over time.
//                    It goes on the screen first, right after the sky. Everything solid in this file then works out for
//                    itself how much cloud lies in front of it (DECK_GLSL), which keeps edges sharp and contact soft.
//   250 m to 4 km    basalt peaks: height maps baked on the GPU, displaced grids.
//   170 to 500 m     what the storm was carrying.
//   Around the eye   rain and hail that never landed.
import * as THREE from 'three';
import { createSkyRig, skyUniforms, NOISE_GLSL, AERIAL_GLSL } from './sky.js';
import { compilePasses, gpuDone, linear } from './gpu.js';
import { tuneSunShadow, followSun } from '../post/shadows.js';

// deck: size of the accumulated cloud picture as a share of the screen; a quarter of its pixels are traced each frame
const QUALITY = {
  low: { deck: 0.36, steps: 44, light: 3, grid: 128, map: 512, rain: 1200 },
  medium: { deck: 0.42, steps: 60, light: 3, grid: 192, map: 1024, rain: 2500 },
  high: { deck: 0.44, steps: 68, light: 3, grid: 256, map: 1024, rain: 4000 },
  ultra: { deck: 0.66, steps: 100, light: 5, grid: 320, map: 1024, rain: 6000 },
};
const DEG = Math.PI / 180, EXTENT = 7000;                       // half width of the cloud map, m
const V = (value) => ({ value });
const at = (azimuth, dist, y = 0) => new THREE.Vector3(Math.sin(azimuth * DEG) * dist, y, -Math.cos(azimuth * DEG) * dist);

// azimuth (0 = straight ahead, 90 = right), distance, height of the summit, height of the cloud around it; metres.
// wide: how far the ridges reach for their height, long: how much longer than deep the whole thing is
const PEAKS = [
  { az: -39, dist: 480, top: 96, deck: -105, seed: 3, arms: 5, near: true, wide: 1.1, long: 1.5 },
  { az: 82, dist: 385, top: 168, deck: -100, seed: 11, arms: 5, near: true, ice: 1, wide: 1.0, long: 1.25 },
  { az: 37, dist: 800, top: 84, deck: -110, seed: 23, arms: 6, near: true, wide: 1.25, long: 1.3 },
  { az: 201, dist: 460, top: 76, deck: -105, seed: 31, arms: 5, near: true, wide: 1.05, long: 1.4 },
  { az: -112, dist: 680, top: 150, deck: -110, seed: 47, arms: 5, near: true, wide: 1.2, long: 1.5 },
  { az: 11, dist: 2700, top: 250, deck: -60, seed: 59, arms: 6, wide: 1.3, long: 1.2 },
  { az: -17, dist: 3500, top: 300, deck: -20, seed: 61, arms: 5, wide: 1.4, long: 1.3 },
  { az: 112, dist: 1500, top: 290, deck: -100, seed: 71, arms: 5, wide: 1.15, long: 1.4 },
  { az: 172, dist: 1900, top: 380, deck: -90, seed: 83, arms: 6, wide: 1.1, long: 1.3 },
  { az: -145, dist: 2500, top: 330, deck: -70, seed: 97, arms: 5, wide: 1.2, long: 1.4 },
  { az: -66, dist: 1700, top: 170, deck: -100, seed: 103, arms: 4, wide: 1.2, long: 1.5 },
].map((p) => { const H = p.top - p.deck, W = H * 0.86 * p.wide; return { ...p, H, W, R: W * 1.32, Z: H * 1.45 }; });   // W: half width where the ridges sink into the cloud
const BOLT = { az: -71, dist: 5200, top: 1500, foot: -40 };
const ANNICK = at(6.5, 246, 62), HARBOUR = at(139, 262, -24), PIANO = at(27, 184, 10);

/** What differs from the stock 'storm' sky: the eyewall stands much closer, so it fills a third of the sky like the side of a stadium. */
const SKY = {
  eye: { radius: 12, width: 12, height: 8.6, ragged: 0.8, gap: { azimuth: 40, width: 32, depth: 0.85 } }, exposure: {}, moon: {}, sun: {}, towers: [{}, {}, {}, {}, { height: 0 }],
};
/** Values by mood, given at 0, 1/3, 2/3 and 1. */
const BY_MOOD = { moon: [34, 27, 19, 11], ev: [1.0, 1.0, 0.75, 0.3], key: [3.2, 4.6, 6.5, 2.0], sun: [-16, -11.5, -2.4, 5.2],
  exposure: [1.5, 1.6, 1.4, 1.2], contrast: [1.2, 1.2, 1.14, 1.08], saturation: [0.9, 0.88, 0.8, 1], red: [0.93, 0.94, 1, 1.03], blue: [1.09, 1.08, 1.0, 0.96] };
const track = (a, m) => { const x = Math.min(Math.max(m, 0), 1) * 3, i = Math.min(Math.floor(x), 2); return a[i] + (a[i + 1] - a[i]) * (x - i); };
/** createSkyRig reads the object again for every bake, so writing to it is enough. */
function skyFor(m) { SKY.moon.elevation = track(BY_MOOD.moon, m); SKY.sun.elevation = track(BY_MOOD.sun, m); SKY.exposure.ev = track(BY_MOOD.ev, m); return SKY; }

// ---------------------------------------------------------------- shared GLSL

/** How much deck lies between the camera and something solid. */
const DECK_GLSL = /* glsl */`
uniform sampler2D tDeck, tDeckDist;   // premultiplied light and transmittance; first hit and mean distance
in vec4 vClip;
vec3 behindDeck(vec3 color, float dist) {
  vec2 uv = vClip.xy / vClip.w * 0.5 + 0.5; vec4 c = textureLod(tDeck, uv, 0.0); vec2 d = textureLod(tDeckDist, uv, 0.0).rg;
  float T = max(c.a, exp(-max(dist - d.x, 0.0) / max(d.y - d.x, 2.0)));
  return color * T + c.rgb * (1.0 - T) / max(1.0 - c.a, 1e-3);
}
`;
/** The cloud map is finer in the middle: texels of 3 m under the course, 18 m at the rim. */
const WARP_GLSL = /* glsl */`
vec2 mapUV(vec2 p) { return p / sqrt(max(length(p), 60.0) * uExtent) * 0.5 + 0.5; }
vec2 mapPos(vec2 uv) { vec2 q = uv * 2.0 - 1.0; return q * max(length(q), sqrt(60.0 / uExtent)) * uExtent; }
`;
const OUT = /* glsl */`layout(location = 0) out highp vec4 o;\n`;
const FULL_VERT = /* glsl */`out vec2 vUv; out vec4 vClip; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vClip = vec4(position.xy, 1.0, 1.0); }`;

/** Lines added to the background shader of sky.js: the wall turns with the storm, and the held bolt lights it from inside. */
const SKY_PATCH = /* glsl */`
  vec3 L; vec4 c; {
    c = cubic(vec3(d.x * uSpin.x - d.z * uSpin.y, d.y, d.x * uSpin.y + d.z * uSpin.x)); L = c.rgb;
    float da = atan(d.x * uStrike.y - d.z * uStrike.x, d.x * uStrike.x + d.z * uStrike.y), el = asin(clamp(d.y, -1.0, 1.0));
    vec2 q = vec2(da + (el - 0.1) * 0.22, max(abs(el - uStrike.z) - uStrike.z, 0.0) * 1.5); float s = dot(q, q);
    if (s < 0.6) {
      float cloud = 1.0 - clamp(c.a * 1.15, 0.0, 1.0), lum = dot(c.rgb, vec3(0.3, 0.5, 0.2)), mean = dot(textureLod(uCube, d, 4.6).rgb, vec3(0.3, 0.5, 0.2));
      // lobes of cloud between here and the bolt: some thin and glowing, some in front of it and dark
      float lobes = smoothstep(0.36, 0.66, fbm(d * vec3(9.0, 13.0, 9.0) + 5.0, 5)), crease = clamp(1.5 - 0.75 * lum / max(mean, 1e-4), mix(0.25, 0.8, smoothstep(1.2, 5.0, uStrikeE.r)), 1.4);
      L += uStrikeE * cloud * (1.7 * exp(-s / 0.0026) * mix(0.35, 1.3, lobes) + 0.55 * exp(-s / 0.016) * mix(0.15, 1.2, lobes) + 0.10 * exp(-s / 0.11)) * crease;
    }
  }`;

const VOLUME_FRAG = /* glsl */`${OUT}
in vec2 vUv; uniform float uSlice; uniform int uKind;
${NOISE_GLSL}
float cells(vec3 p, float n, float seed) {
  p *= n; vec3 i = floor(p), f = fract(p); float d = 9.0;
  for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec3 g = vec3(x, y, z), q = g + hash33(mod(i + g, n) + seed) - f; d = min(d, dot(q, q)); }
  return clamp(1.0 - d * 1.05, 0.0, 1.0);
}
float perlin(vec3 p, float n, float seed) {
  p *= n; vec3 i = floor(p), f = fract(p), u = sbbFade(f); float s = 0.0;
  for (int k = 0; k < 8; k++) { vec3 g = vec3(k & 1, (k >> 1) & 1, k >> 2), w = mix(1.0 - u, u, g); s += w.x * w.y * w.z * dot(normalize(hash33(mod(i + g, n) + seed) - 0.4999), f - g); }
  return s;
}
// broken rock: folded noise, so creases are sharp and faces flat
float rock(vec3 p) { float s = 0.0, a = 1.0, n = 4.0; for (int i = 0; i < 4; i++) { s += a * (0.35 - abs(perlin(p, n, 20.0 + n))); a *= 0.52; n *= 2.0; } return s; }
void main() {
  vec3 p = vec3(vUv, uSlice);
  if (uKind == 0) { float a = 0.0, k = 1.0, n = 3.0; for (int i = 0; i < 4; i++) { a += k * perlin(p, n, 91.0); n *= 2.0; k *= 0.5; } o = vec4(cells(p, 4.0, 11.0), cells(p, 8.0, 37.0), cells(p, 16.0, 73.0), clamp(a * 0.62 + 0.5, 0.0, 1.0)); return; }
  float e = 0.004, c = rock(p); vec3 g = vec3(rock(p + vec3(e, 0, 0)), rock(p + vec3(0, e, 0)), rock(p + vec3(0, 0, e))) - c;
  o = vec4(clamp(0.5 - g / e * 0.045, 0.0, 1.0), clamp(c * 0.8 + 0.35, 0.0, 1.0));
}`;

// ---------------------------------------------------------------- cloud deck

// Height of the cloud tops over a 14 km square. Bands wind in towards the eye, cut by canyons.
const MAP_FRAG = /* glsl */`${OUT}
in vec2 vUv; uniform float uExtent; uniform vec4 uPeaks[${PEAKS.length}];
${NOISE_GLSL}
${WARP_GLSL}
float puffs(vec2 p) {          // crowd of round tops
  vec2 i = floor(p), f = fract(p); float d = 9.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = vec2(x, y); vec3 h = hash32(i + g + 40.0); vec2 q = g + 0.15 + 0.7 * h.xy - f; d = min(d, dot(q, q) * mix(1.0, 2.6, h.z)); }
  return clamp(1.0 - d, 0.0, 1.0);
}
void main() {
  vec2 p = mapPos(vUv); float r = length(p) + 1.0, az = atan(p.x, -p.y);
  vec2 w = p + (vec2(fbm(p / 900.0 + 3.0, 4), fbm(p / 900.0 + 19.0, 4)) - 0.5) * 620.0;
  float rw = length(w) + 1.0, aw = atan(w.x, -w.y);
  // arms of the storm: a logarithmic spiral, so they tighten towards the middle
  float arm = 0.5 + 0.5 * cos(aw * 3.0 + log(rw) * 5.2), far = smoothstep(350.0, 2200.0, r);
  float big = fbm(w / 1500.0 + 7.0, 3), mid = fbm(w / 420.0 + 31.0, 4);
  float h = -112.0 + 70.0 * smoothstep(500.0, 3000.0, r) + 230.0 * pow(smoothstep(2400.0, 7000.0, r), 1.3);
  h += (mid - 0.5) * mix(46.0, 170.0, far) + (big - 0.5) * mix(20.0, 300.0, far) + (arm - 0.45) * mix(12.0, 130.0, far);
  h += puffs(w / 260.0) * mix(16.0, 90.0, far) + puffs(w / 110.0 + 9.0) * mix(14.0, 34.0, far);
  // canyons follow the bands and branch
  float c1 = abs(fbm(vec2(aw * 2.2 + log(rw) * 1.75, log(rw) * 2.4) + 5.0, 4) - 0.5), c2 = abs(fbm(w / 680.0 + 71.0, 4) - 0.5);
  float cut = max(smoothstep(0.11, 0.0, c1), 0.85 * smoothstep(0.085, 0.0, c2));
  float rock = 0.0; for (int i = 0; i < ${PEAKS.length}; i++) rock = max(rock, smoothstep(uPeaks[i].z * 2.0, uPeaks[i].z * 0.6, length(p - uPeaks[i].xy)));   // cloud banks up against the mountains
  h -= cut * mix(85.0, 260.0, far) * smoothstep(140.0, 420.0, r) * (1.0 - rock); h += rock * 10.0;
  h = min(h, mix(-78.0, 900.0, smoothstep(230.0, 900.0, r)));   // nothing may reach the course
  o = vec4(h, 0.0, 0.0, 1.0);
}`;

// Second pass. R height, G height below which a point lies in the shadow of other cloud or rock, B open sky, A as G without rock
const MAP2_FRAG = /* glsl */`${OUT}
in vec2 vUv; uniform float uExtent; uniform sampler2D tH; uniform vec3 uL; uniform vec4 uPeaks[${PEAKS.length}]; uniform float uSlope[${PEAKS.length}];
${WARP_GLSL}
float H(vec2 p) { return textureLod(tH, mapUV(p), 0.0).r; }
void main() {
  // a small blur first: walls of cloud two texels wide would show the texels as ripples
  vec2 p = mapPos(vUv); ivec2 c0 = ivec2(gl_FragCoord.xy), mx = textureSize(tH, 0) - 1; float h = 0.0, w = 0.0;
  for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) { float g = exp(-float(x * x + y * y) * 0.4); h += g * texelFetch(tH, clamp(c0 + ivec2(x, y), ivec2(0), mx), 0).r; w += g; } h /= w;
  float s = h, sr = h; vec2 l = normalize(uL.xz); float k = max(uL.y, 0.07) / length(uL.xz);
  float t = 14.0; for (int i = 0; i < 44; i++) { vec2 q = p + l * t; s = max(s, H(q) - t * k); t *= 1.115; }
  for (int i = 0; i < ${PEAKS.length}; i++) {      // peaks as cones; the shadow of a cone is a cone
    vec4 c = uPeaks[i]; vec2 d = p - c.xy; float m = -1e4;
    for (int j = 0; j < 12; j++) { float a = float(j) / 11.0 * c.z * 5.0; m = max(m, c.w - uSlope[i] * length(d + l * a) - a * k); }
    sr = max(sr, m);
  }
  float ao = 0.0; for (int i = 0; i < 24; i++) { float a = float(i) * 2.39996, r = 24.0 * pow(1.16, float(i)); ao += clamp((H(p + vec2(cos(a), sin(a)) * r) - h) / r, 0.0, 1.5); }
  o = vec4(h, max(s, sr), exp(-ao / 24.0 * 2.6), s);
}`;

const MARCH_FRAG = /* glsl */`
precision highp sampler3D;
layout(location = 0) out highp vec4 oColor; layout(location = 1) out highp vec4 oDist;
in vec2 vUv;
uniform sampler2D tMap; uniform sampler3D tVol; uniform float uExtent, uFrame, uTime; uniform vec2 uSpin, uRaw, uSub;
uniform vec3 uCam, uRight, uUp, uFwd, uAmbUp, uAmbLow, uBolt, uBoltE;
${AERIAL_GLSL}
${WARP_GLSL}
#define PI 3.14159265
const float SIGMA = 0.085, STRIDE = 70.0 / float(STEPS);      // fewer steps must still reach the horizon
vec2 spin(vec2 p) { return vec2(p.x * uSpin.x - p.y * uSpin.y, p.x * uSpin.y + p.y * uSpin.x); }
float gCrease;
/** Distance-like: positive inside. px = size of a pixel there, for the mips. */
float field(vec3 p, float px, bool fine, out vec4 m) {
  p.xz = spin(p.xz); m = textureLod(tMap, mapUV(p.xz), 0.0);
  float far = smoothstep(260.0, 1600.0, length(p.xz)), size = mix(0.55, 1.0, far);
  p.y -= uTime;
  vec4 a = textureLod(tVol, p.yzx / 640.0, log2(max(px * 0.15, 1.0)));
  vec4 b = textureLod(tVol, p / 178.0 + (a.r - 0.5) * 0.18, log2(max(px * 0.54, 1.0)));
  float on = smoothstep(0.1, 0.7, a.g), d = (a.r - 0.52) * 62.0 + (a.g - 0.45) * 22.0 + on * ((b.r - 0.45) * 19.0 + (b.g - 0.4) * 9.0 * smoothstep(0.0, 0.6, b.r));
  gCrease = 0.35 * smoothstep(0.1, 0.8, a.r) + 0.35 * smoothstep(0.1, 0.8, b.r) + 0.3 * smoothstep(0.1, 0.8, b.g);
  if (fine) { vec4 c = textureLod(tVol, p.zxy / 41.0 + 0.3, log2(max(px * 2.3, 1.0))); d += mix(0.35, 1.0, on) * ((c.r - 0.45) * 7.5 + (c.g - 0.4) * 4.5 + (c.b - 0.4) * 2.2) + (b.a - 0.5) * 12.0; }
  return (m.r - p.y - uTime) * 0.85 + d * size;
}
float hg(float c, float g) { float k = 1.0 + g * g - 2.0 * g * c; return (1.0 - g * g) / (4.0 * PI * k * sqrt(k)); }
/** Scattering orders, each dimmer, rounder and less absorbed. Same model as sky.js, so near and far cloud agree. */
float phase(float c, float tau) { float a = 1.0, b = 1.0, g = 1.0, s = 0.0; for (int i = 0; i < 6; i++) { s += a * mix(hg(c, 0.82 * g), hg(c, -0.28 * g), 0.32) * exp(-tau * b); a *= 0.57; b *= 0.45; g *= 0.55; } return s; }
void main() {
  // plain white noise: an ordered dither shares a rhythm with uSub and leaves a hatch in the shadows
  uvec3 h = uvec3(gl_FragCoord.xy, uFrame) * 1664525u + 1013904223u; h.x += h.y * h.z; h.y += h.z * h.x; h.z += h.x * h.y; h ^= h >> 16u; h.x += h.y * h.z; h.y += h.z * h.x;
  vec2 jit = vec2(h.xy >> 8u) / 16777216.0;
  vec2 s = vUv * 2.0 - 1.0 + uSub * 2.0 / uRaw;
  vec3 d = normalize(uFwd + uRight * s.x + uUp * s.y);
  oColor = vec4(0.0, 0.0, 0.0, 1.0); oDist = vec4(9000.0, 9000.0, 0.0, 0.0);
  if (d.y > 0.09) return;
  // skip the empty middle: nothing within 240 m of the axis reaches above -56
  float a = dot(d.xz, d.xz), b = dot(uCam.xz, d.xz), c = dot(uCam.xz, uCam.xz) - 240.0 * 240.0, q = b * b - a * c, t = 0.0;
  if (c < 0.0) t = (-b + sqrt(max(q, 0.0))) / max(a, 1e-5);
  if (d.y < 0.0) t = min(t, max(0.0, (-56.0 - uCam.y) / d.y));
  float pxk = length(uRight) * 1.2 / uRaw.x, T = 1.0, first = 9000.0, ws = 0.0, wt = 0.0, mu = dot(d, uSunDir); vec3 C = vec3(0.0); vec4 m, m2; float before = -1.0, tb = t;
  for (int i = 0; i < STEPS; i++) {
    vec3 p = uCam + d * t; float px = max(t * pxk, 0.5);
    if (t > 6600.0 || (p.y > 330.0 && d.y > 0.0)) break;
    float F = field(p, px, true, m), crease = gCrease;
    if (F <= 0.0) { before = F; tb = t; t += max(-F * min(0.62 * STRIDE, 0.85), (1.2 + t * (0.004 + float(i) * 0.00012)) * STRIDE * STRIDE) * (0.85 + 0.15 * jit.x); continue; }
    float ds = (3.2 + t * 0.0105) * STRIDE;
    if (before < 0.0) t = mix(tb, t, before / (before - F));      // where the surface was crossed; stepping blindly would draw contour lines
    before = 0.0; p = uCam + d * (t + ds * jit.x); F = field(p, px, true, m); crease = gCrease; if (F <= 0.0) { t += ds; continue; }
    float edge = 4.0 + px * 1.5, den = SIGMA * smoothstep(0.0, edge, F) * (1.0 - smoothstep(5200.0, 6500.0, t));
    if (den > 1e-4) {
      // towards the light: a few steps for the bumps, the map for whole towers and peaks
      float tau = 0.0, l = 0.0, dl = 4.0 + px;
      for (int j = 0; j < LIGHT; j++) { vec3 k = p + uSunDir * (l + dl * (0.25 + 0.5 * jit.y)); float G = field(k, max(px, dl * 0.5), j < 2, m2); tau += SIGMA * smoothstep(0.0, edge + dl * 0.6, G) * dl; l += dl; dl *= 2.2; }
      float over = m.g - p.y; tau += 2.6 * smoothstep(-6.0, 26.0, over) + max(over, 0.0) * 0.05;
      float powder = 1.0 - exp(-(tau + F * SIGMA) * 1.7 - 0.38);
      vec3 S = uSunColor * phase(mu, tau) * mix(powder * mix(0.65, 1.05, crease), 1.0, smoothstep(-0.2, 0.75, mu)) * 2.05;
      float open = exp(-max(F, 0.0) * 0.045) * m.b * mix(0.45, 1.0, crease);
      S += mix(uAmbLow, uAmbUp, 0.35 + 0.65 * open) * mix(0.16, 1.05, open);
      vec3 g = p - uBolt; S += uBoltE * exp(-max(F, 0.0) * 0.02) * mix(0.3, 1.0, crease) / (1.0 + dot(g, g) * 1.6e-6);
      float st = exp(-den * ds), w = T * (1.0 - st);
      if (first > 8999.0) first = t; C += w * S; ws += w; wt += w * t; T *= st;
      if (T < 0.012) { T = 0.0; break; }
    }
    t += ds;
  }
  if (ws < 1e-4) return;
  float mean = wt / ws; vec3 at = aerialTransmittance(uCam + d * mean, uCam);
  oColor = vec4(C * at + hazeColor(d) * (1.0 - at) * (1.0 - T), T); oDist = vec4(first, mean, 0.0, 0.0);
}`;

// Folds the noisy new frame into the reprojected old ones.
const RESOLVE_FRAG = /* glsl */`
layout(location = 0) out highp vec4 oColor; layout(location = 1) out highp vec4 oDist;
in vec2 vUv;
uniform sampler2D tNew, tNewDist, tOld, tOldDist; uniform mat4 uPrev; uniform vec3 uCam, uRight, uUp, uFwd; uniform vec2 uSize, uTurn, uRaw, uSub; uniform float uKeep;
vec4 cubic(sampler2D t, vec2 uv) {   // sharp history: bilinear would blur a little more every frame
  vec2 s = uv * uSize - 0.5, f = fract(s), i = floor(s);
  vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f)), w1 = 1.0 + f * f * (-2.5 + 1.5 * f), w3 = f * f * (-0.5 + 0.5 * f), w2 = 1.0 - w0 - w1 - w3, g = w1 + w2, h = i + w2 / g;
  vec4 c = textureLod(t, (h + 0.5) / uSize, 0.0) * g.x * g.y; float w = g.x * g.y;
  c += textureLod(t, vec2(h.x, i.y - 1.0) / uSize + 0.5 / uSize, 0.0) * g.x * w0.y; c += textureLod(t, vec2(h.x, i.y + 2.0) / uSize + 0.5 / uSize, 0.0) * g.x * w3.y;
  c += textureLod(t, vec2(i.x - 1.0, h.y) / uSize + 0.5 / uSize, 0.0) * w0.x * g.y; c += textureLod(t, vec2(i.x + 2.0, h.y) / uSize + 0.5 / uSize, 0.0) * w3.x * g.y;
  w += g.x * (w0.y + w3.y) + g.y * (w0.x + w3.x); return c / w;
}
void main() {
  // the new frame has a quarter of the pixels, each traced through a different corner every time: the nearest one
  // counts for as much as it is close to this pixel, and over a few frames the full picture fills in
  vec2 x = vUv * uRaw - uSub; ivec2 i = ivec2(floor(x)), top = ivec2(uRaw) - 1; i = clamp(i, ivec2(0), top); vec2 off = (x - vec2(i) - 0.5) * uSize / uRaw; vec4 n = texelFetch(tNew, i, 0), m1 = vec4(0.0), m2 = vec4(0.0); vec2 nd = texelFetch(tNewDist, i, 0).rg; float near = nd.y; vec2 beside = vec2(9000.0);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { ivec2 j = clamp(i + ivec2(x, y), ivec2(0), top); vec4 c = texelFetch(tNew, j, 0); m1 += c; m2 += c * c; vec2 e = texelFetch(tNewDist, j, 0).rg; near = min(near, e.g); if (nd.x > 8999.0 && e.x < beside.x) beside = e; }
  if (nd.x > 8999.0) nd = beside;
  m1 /= 9.0; vec4 sd = sqrt(max(m2 / 9.0 - m1 * m1, 0.0));
  vec2 s = vUv * 2.0 - 1.0; vec3 w = uCam + normalize(uFwd + uRight * s.x + uUp * s.y) * near;
  w.xz = vec2(w.x * uTurn.x - w.z * uTurn.y, w.x * uTurn.y + w.z * uTurn.x);
  vec4 c = uPrev * vec4(w, 1.0); vec2 uv = c.xy / c.w * 0.5 + 0.5;
  float keep = c.w > 0.0 && all(greaterThan(uv, vec2(0.0))) && all(lessThan(uv, vec2(1.0))) ? uKeep : 0.0;
  if (keep <= 0.0) { oColor = textureLod(tNew, vUv, 0.0); oDist = vec4(nd, 0.0, 0.0); return; }
  vec4 old = cubic(tOld, uv); vec2 od = textureLod(tOldDist, uv, 0.0).rg;
  keep = 1.0 - (1.0 - keep) * exp(-dot(off, off) * 1.1);
  vec4 lim = sd * 1.7 + 0.004; old = clamp(old, m1 - lim, m1 + lim);
  oColor = max(mix(n, old, keep), vec4(0.0)); oDist = vec4(nd.y > 8999.0 || od.y > 8999.0 ? nd : mix(nd, od, keep), 0.0, 0.0);
}`;

const SHOW_FRAG = /* glsl */`${OUT}
in vec2 vUv; uniform sampler2D tDeck; uniform vec2 uSize;
void main() {   // b-spline enlargement in four taps: cloud has no hard edges, and bilinear would show the small pixels
  vec2 s = vUv * uSize - 0.5, f = fract(s), i = floor(s), f2 = f * f, f3 = f2 * f;
  vec2 w0 = (1.0 - f) * (1.0 - f) * (1.0 - f) / 6.0, w1 = (4.0 - 6.0 * f2 + 3.0 * f3) / 6.0, w3 = f3 / 6.0, w2 = 1.0 - w0 - w1 - w3, g0 = w0 + w1, g1 = w2 + w3;
  vec2 a = (i - 0.5 + w1 / g0) / uSize, b = (i + 1.5 + w3 / g1) / uSize;
  vec4 blur = (textureLod(tDeck, a, 0.0) * g0.x + textureLod(tDeck, vec2(b.x, a.y), 0.0) * g1.x) * g0.y + (textureLod(tDeck, vec2(a.x, b.y), 0.0) * g0.x + textureLod(tDeck, b, 0.0) * g1.x) * g1.y;
  o = max(mix(blur, textureLod(tDeck, vUv, 0.0), 0.45), 0.0);
}`;

// ---------------------------------------------------------------- basalt

// Mountain from above. Pass 0: ridges, gullies and lava flows lying on each other, each a cliff with a ledge on top.
// Pass 1: cliffs broken into columns. Pass 2: normals, open sky, slope at large.
const PEAK_FRAG = /* glsl */`${OUT}
in vec2 vUv; uniform int uPass; uniform float uSeed, uR0, uZ, uArms, uCol, uN, uLong, uW, uH;
#define uR uR0
 uniform vec2 uTurn; uniform sampler2D tA, tB;
${NOISE_GLSL}
float ridge1(float x) { return 1.0 - abs(gradNoise(vec2(x, uSeed * 1.7)) * 2.0 - 1.0); }
float macro(vec2 p) {
  vec2 p0 = p; float uR = uW; p = mat2(uTurn.x, uTurn.y, -uTurn.y, uTurn.x) * p; p.y *= uLong;                                  // a crest with sides, not a cone
  vec2 w = p + (vec2(fbm(p / (uR * 0.55) + uSeed, 5), fbm(p / (uR * 0.55) + uSeed + 31.0, 5)) - 0.5) * uR * 0.5;
  float s = -1e4, k = 1.28;
  for (int i = 0; i < int(uArms); i++) {
    vec3 h = hash33(vec3(uSeed, float(i), 2.0)), h2 = hash33(vec3(uSeed, float(i), 5.0)); float a = (float(i) + h.x * 0.75) * 6.2832 / uArms, len = uR * mix(0.72, 1.08, h.y); vec2 dir = vec2(cos(a), sin(a));
    float t = clamp(dot(w, dir) / len, 0.0, 1.0), d = length(w - dir * t * len);
    float crest = uZ - uH * (mix(0.98, 1.15, h.z) * pow(t, 0.8 + 0.5 * h2.z));
    crest += uH * 0.16 * smoothstep(0.03, 0.2, t) * (pow(ridge1(t * len / uR * 6.0 + h2.x * 40.0), 2.0) - 0.45);   // gendarmes along the crest
    s = max(s, crest - k * d * mix(0.85, 1.25, h2.y) * (0.84 + 0.2 * uR * 0.5 / (d + uR * 0.12)));   // steepest under the crest
  }
  vec2 o1 = (hash22(vec2(uSeed, 8.0)) - 0.5) * uR * 0.5; s = max(s, uZ - uH * 0.16 - k * 1.4 * length(w - o1 * 0.6));
  return max(s, uZ - k * 1.1 * length((w - uR * 0.01) * vec2(0.8, 1.25)));
}
/** Gullies that run downhill and branch: stripes laid along the slope, each octave bent by the one before. */
vec3 gully(vec2 p, vec2 dir) {
  vec2 ip = floor(p), fp = fract(p) - 0.5; vec3 va = vec3(0.0); float wt = 0.0;
  for (int i = -2; i <= 1; i++) for (int j = -2; j <= 1; j++) { vec2 q = vec2(i, j), pp = fp + q + 0.5 - hash22(ip - q + uSeed * 3.0); float w = exp(-dot(pp, pp) * 2.0), m = dot(pp, dir) * 6.2832; wt += w; va += vec3(cos(m), -sin(m) * dir) * w; }
  return va / wt;
}
float shape(vec2 p) {
  float e = uR * 0.004, h = macro(p); vec2 g = vec2(macro(p + vec2(e, 0)), macro(p + vec2(0, e))) - h; g /= e;
  vec2 dir = vec2(-g.y, g.x) / (1.0 + 0.55 * length(g)); float a = uR * 0.040, f = 2.4 / uR, s = 0.0; vec2 bend = vec2(0.0);
  for (int i = 0; i < 5; i++) { vec3 v = gully(p * f, dir + vec2(-bend.y, bend.x)); s += v.x * a; bend += v.yz * 0.4; a *= 0.47; f *= 2.05; }
  h += s * smoothstep(0.0, 0.7, length(g)) + (fbm(p / (uR * 0.3) + uSeed, 5) - 0.5) * uZ * 0.09;
  // flows of lava, 20 to 50 m thick, tilted a little as one
  float B = uZ * 0.12, tilt = dot(p, vec2(0.22, -0.13)), x = (h + tilt) / B + (fbm(p / (uR * 0.45) + 77.0, 4) - 0.5) * 3.2, fl = floor(x), q = x - fl, c = mix(0.36, 0.62, hash11(fl + uSeed));
  float st = q < c ? q / c * 0.16 : 0.16 + 0.84 * smoothstep(0.0, 1.0, (q - c) / (1.0 - c));
  float worn = smoothstep(0.40, 0.62, fbm(p / (uR * 0.4) + uSeed + 13.0, 4));                      // most of the mountain has fallen to rubble since
  return h + (st - q) * B * mix(0.12, 0.95, worn);
}
float A(vec2 p) { vec2 s = (p / uR * 0.5 + 0.5) * uN - 0.5, f = fract(s); ivec2 i = ivec2(floor(s)), t = ivec2(uN) - 1;
  return mix(mix(texelFetch(tA, clamp(i, ivec2(0), t), 0).r, texelFetch(tA, clamp(i + ivec2(1, 0), ivec2(0), t), 0).r, f.x), mix(texelFetch(tA, clamp(i + ivec2(0, 1), ivec2(0), t), 0).r, texelFetch(tA, clamp(i + 1, ivec2(0), t), 0).r, f.x), f.y); }
float B(ivec2 i) { return texelFetch(tB, clamp(i, ivec2(0), ivec2(uN) - 1), 0).r; }
void main() {
  vec2 p = (vUv * 2.0 - 1.0) * uR; float px = 2.0 * uR / uN;
  if (uPass == 0) { o = vec4(shape(p), 0.0, 0.0, 1.0); return; }
  if (uPass == 1) {
    float h = A(p), e = uCol; vec2 g = vec2(A(p + vec2(e, 0)) - A(p - vec2(e, 0)), A(p + vec2(0, e)) - A(p - vec2(0, e))) / (2.0 * e);
    vec2 q = p / uCol, id = floor(q), f = fract(q), best = vec2(0.0); float d = 9.0, dd = 9.0; vec3 bh = vec3(0.0);
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 c = vec2(x, y); vec3 r = hash32(id + c + uSeed * 7.0); vec2 v = c + 0.5 + (r.xy - 0.5) * 0.62 - f; float l = dot(v, v); if (l < d) { dd = d; d = l; best = v; bh = r; } else dd = min(dd, l); }
    vec2 cp = p + best * uCol; float hc = A(cp), steep = smoothstep(1.3, 2.4, length(g));
    vec3 r2 = hash32(floor(cp / uCol) + 3.0); hc += (bh.z - 0.5) * uCol * 0.55 + dot(p - cp, (r2.xy - 0.5) * 0.4);        // tops broken at their own height and angle
    hc -= uCol * 0.35 * smoothstep(0.14, 0.0, sqrt(dd) - sqrt(d));                                                  // joints
    o = vec4(mix(h, hc, 0.4 * steep * smoothstep(0.44, 0.52, fbm(p / (uR * 0.3) + 9.0, 3) + 0.03)) + ((fbm(p / 5.0, 4) - 0.5) * 1.3 + (ridged(p / 24.0 + 3.0, 4) - 0.4) * 3.6 * smoothstep(0.3, 1.2, length(g))) * uCol / 3.4, 0.0, 0.0, 1.0); return;
  }
  ivec2 i = ivec2(gl_FragCoord.xy); float h = B(i); vec2 g = vec2(B(i + ivec2(1, 0)) - B(i - ivec2(1, 0)), B(i + ivec2(0, 1)) - B(i - ivec2(0, 1))) / (2.0 * px);
  vec3 n = normalize(vec3(-g.x, 1.0, -g.y)); float ao = 0.0, m = 0.0;
  for (int k = 0; k < 40; k++) { float a = float(k) * 2.39996, r = 1.5 * pow(1.13, float(k)); ivec2 j = i + ivec2(round(vec2(cos(a), sin(a)) * r)); float s = (B(j) - h) / (r * px); ao += clamp(atan(s) / 1.5708 + 0.08, 0.0, 1.0); }
  float e = uR * 0.03; vec2 G = vec2(A(p + vec2(e, 0)) - A(p - vec2(e, 0)), A(p + vec2(0, e)) - A(p - vec2(0, e))) / (2.0 * e);
  o = vec4(n.x, n.z, clamp(1.0 - ao / 40.0 * 1.9, 0.04, 1.0), 1.0 / sqrt(1.0 + dot(G, G)));
}`;

const PEAK_SHADOW_FRAG = /* glsl */`${OUT}
in vec2 vUv; uniform sampler2D tB; uniform float uR, uN; uniform vec3 uL;
float H(vec2 p) { return texelFetch(tB, ivec2(clamp((p / uR * 0.5 + 0.5) * uN, vec2(0.0), vec2(uN - 1.0))), 0).r; }
void main() {
  vec2 p = (vUv * 2.0 - 1.0) * uR, l = uL.xz / length(uL.xz); float k = max(uL.y, 0.03) / length(uL.xz), h = H(p) + uR * 0.006, s = 1.0, t = uR * 0.008;
  for (int i = 0; i < 90; i++) { vec2 q = p + l * t; if (max(abs(q.x), abs(q.y)) > uR) break; s = min(s, 0.5 + (h + t * k - H(q)) / (0.035 * t + uR * 0.004)); if (s < 0.0) break; t += max(uR * 0.008, t * 0.035); }
  o = vec4(clamp(s, 0.0, 1.0)); }`;

const PEAK_VERT = /* glsl */`
uniform highp sampler2D tB; uniform float uR, uBase, uN, uCell; out vec2 vUv; out vec3 vW; out vec4 vClip;
void main() {
  vUv = uv; ivec2 i = ivec2(clamp(uv * uN, vec2(0.0), vec2(uN - 1.0)));
  float h = 0.0; int c = int(uCell), top = int(uN) - 1;      // mean over the cell: single texels would make needles of columns
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) h += texelFetch(tB, clamp(i + ivec2(x, y) * c, ivec2(0), ivec2(top)), 0).r * float((2 - abs(x)) * (2 - abs(y))) / 16.0;
  vec3 p = vec3((uv.x * 2.0 - 1.0) * uR, uBase + h, (uv.y * 2.0 - 1.0) * uR);
  p.y = max(p.y, -330.0); vec4 w = modelMatrix * vec4(p, 1.0); vW = w.xyz; gl_Position = vClip = projectionMatrix * viewMatrix * w;
}`;
const PEAK_FRAG_SHOW = /* glsl */`
precision highp sampler3D;
${OUT}
in vec2 vUv; in vec3 vW;
uniform sampler2D tN, tShadow, tMap; uniform sampler3D tRock; uniform samplerCube uSkyCube; uniform float uExtent, uIce, uSkyLod, uScale; uniform vec3 uBolt, uBoltE; uniform vec2 uSpin;
${NOISE_GLSL}
${AERIAL_GLSL}
${DECK_GLSL}
${WARP_GLSL}
#define PI 3.14159265
float ggx(float nh, float a) { a *= a; float d = nh * nh * (a * a - 1.0) + 1.0; return a * a / (PI * d * d); }
void main() {
  vec4 g = texture(tN, vUv); vec3 N = vec3(g.x, sqrt(max(1.0 - g.x * g.x - g.y * g.y, 0.0)), g.y), M = N;
  vec3 p = vW / uScale; vec4 a = texture(tRock, p / 26.0), b = texture(tRock, p.yzx / 6.3), c = texture(tRock, p.zxy / 1.7);
  vec3 col = vec3(0.0); float joint = 1.0, steep = 1.0 - g.a;
  float cliff = smoothstep(0.38, 0.56, steep) * smoothstep(0.42, 0.52, texture(tRock, vec3(p.x, p.y * 0.3, p.z) / 170.0).a);
  if (cliff > 0.01) {      // cooling joints: cells seen from above, drawn straight down the face
    vec2 q = (p.xz + p.y * vec2(0.06, -0.04)) / 2.7, id = floor(q), f = fract(q), v1 = vec2(0.0); float d1 = 9.0, d2 = 9.0, w = max(fwidth(q.x) + fwidth(q.y), 0.02); vec3 r = vec3(0.0);
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 e = vec2(x, y); vec3 h = hash32(id + e); vec2 v = e + 0.5 + (h.xy - 0.5) * 0.6 - f; float l = length(v); if (l < d1) { d2 = d1; d1 = l; v1 = v; r = h; } else d2 = min(d2, l); }
    float fade = cliff * smoothstep(0.9, 0.25, w); col = vec3(-v1.x, 0.0, -v1.y) * 1.7 * fade;
    joint = 1.0 - fade * (0.75 * smoothstep(0.16 + w * 0.5, 0.0, d2 - d1) + 0.22 * r.z); float ring = texture(tRock, vec3(r.x * 9.0, p.y / 31.0, r.y)).a; joint *= 1.0 - fade * 0.4 * smoothstep(0.36, 0.30, ring);
  }
  N = normalize(N + col);
  float rough = a.a * 0.5 + b.a * 0.3 + c.a * 0.2, up = g.a, alt = (vW.y + 70.0) / 200.0;
  vec3 toWind = normalize(vec3(-0.62, 0.15, 0.55));
  // snow lies where it can, thicker in the lee, blown off the edges
  float hold = N.y * 0.40 + up * 0.78 + (a.a - 0.5) * 0.34 + (b.a - 0.5) * 0.12 - 0.16 * dot(M, toWind) + (1.0 - g.b) * 0.10 + alt * 0.06;
  float snow = smoothstep(0.655, 0.765, hold - cliff * 0.12);
  // rime grows into the wind on whatever sticks out
  float rime = smoothstep(0.15, 0.95, dot(M, toWind) * 0.75 + (b.a - 0.5) * 0.9 + (a.a - 0.5) * 0.9 + (alt - 0.75) * 0.5 - cliff * 0.25) * (0.30 + 0.15 * uIce);
  // melt that ran down the clefts and froze
  float run = texture(tRock, vec3(p.x, p.y * 0.07, p.z) / 13.0).a; float ice = smoothstep(0.60, 0.70, run + (0.55 - g.b) * 0.7 + uIce * 0.05 - 0.08) * (1.0 - smoothstep(0.62, 0.8, up)) * (1.0 - snow);
  N = normalize(N + ((a.xyz - 0.5) * 1.3 + (b.xyz - 0.5) * 0.8 + (c.xyz - 0.5) * 0.45) * mix(1.0, 0.14, max(snow, ice)));
  float band = texture(tRock, vec3(p.y / 60.0, 0.3, 0.7)).a;
  vec3 alb = mix(vec3(0.022, 0.024, 0.028), vec3(0.075, 0.072, 0.068), rough) * mix(0.75, 1.3, band) * mix(0.55, 1.0, g.b) * joint;
  alb = mix(alb, vec3(0.115, 0.088, 0.062), 0.35 * smoothstep(0.55, 0.75, a.a) * (1.0 - alt));                // iron stain low down
  float gloss = 0.85;
  alb = mix(alb, vec3(0.012, 0.024, 0.036), ice); gloss = mix(gloss, 0.24 + 0.25 * b.a, ice);
  alb = mix(alb, vec3(0.52, 0.56, 0.62) * (0.75 + 0.5 * b.a), rime * (1.0 - snow)); gloss = mix(gloss, 0.8, rime);
  alb = mix(alb, vec3(0.80, 0.83, 0.87), snow); gloss = mix(gloss, 0.6, snow);
  vec3 D = normalize(vW - cameraPosition), H = normalize(uSunDir - D); float soft = max(snow, rime * 0.5);
  vec2 mp = mapUV(vec2(vW.x * uSpin.x - vW.z * uSpin.y, vW.x * uSpin.y + vW.z * uSpin.x)); vec4 deck = textureLod(tMap, mp, 0.0);
  float sh = texture(tShadow, vUv).r * (1.0 - smoothstep(-12.0, 14.0, deck.a - vW.y));
  float nl = dot(N, uSunDir), lit = mix(max(nl, 0.0), max(nl + 0.25, 0.0) / 1.25, soft * 0.6) * smoothstep(-0.05, 0.12, dot(M, uSunDir) + 0.1);
  float ao = g.b * mix(0.6, 1.0, rough) * mix(1.0, 0.75, smoothstep(30.0, -40.0, vW.y - deck.r)), F0 = 0.04 + 0.96 * pow(1.0 - max(dot(N, -D), 0.0), 5.0) * (1.0 - gloss);
  vec3 L = alb * (uSunColor * lit * sh / PI + textureLod(uSkyCube, N, uSkyLod).rgb * ao);
  L += uSunColor * sh * max(nl, 0.0) * ggx(max(dot(N, H), 0.0), max(gloss, 0.2)) * 0.05 * mix(0.35, 0.8, ice);
  L += textureLod(uSkyCube, reflect(D, N), gloss * uSkyLod).rgb * F0 * mix(0.5, 1.0, ice) * ao * mix(ao, 1.0, ice * 0.5);
  vec3 q = uBolt - vW; float ql = dot(q, q); L += alb * uBoltE * max(dot(N, q / sqrt(ql)) + 0.2, 0.0) * 1.2 / (1.0 + ql * 1.6e-6);
  L = aerial(L, vW, cameraPosition);
  o = vec4(behindDeck(L, length(vW - cameraPosition)), 1.0);
}`;

// ---------------------------------------------------------------- small tools

/** Runs full-target passes without disturbing whoever else is using the renderer. */
class Painter {
  constructor(renderer) {
    this.r = renderer; this.scene = new THREE.Scene(); this.cam = new THREE.Camera();
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.mesh = new THREE.Mesh(g); this.mesh.frustumCulled = false; this.scene.add(this.mesh);
  }
  draw(material, target, layer = 0) {
    const r = this.r, rt = r.getRenderTarget(), f = r.getActiveCubeFace(), m = r.getActiveMipmapLevel(), ac = r.autoClear, sh = r.shadowMap.autoUpdate;
    r.autoClear = false; r.shadowMap.autoUpdate = false;
    this.mesh.material = material; r.setRenderTarget(target, layer); r.render(this.scene, this.cam);
    r.setRenderTarget(rt, f, m); r.autoClear = ac; r.shadowMap.autoUpdate = sh;
  }
}
const pass = (fragmentShader, uniforms, defines) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: FULL_VERT, fragmentShader: `precision highp float; precision highp int; precision highp sampler3D;\n${fragmentShader}`, uniforms, defines: defines ?? {}, depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.NoBlending });
const target = (w, h, o) => new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false, ...o });
const random = (s) => () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const breathe = () => new Promise((ok) => setTimeout(ok, 0));

// ---------------------------------------------------------------- what the storm was carrying

const MAT = { wood: 0, paint: 1, stone: 2, slate: 3, iron: 4, lacquer: 5, canvas: 6, brass: 7 };
/** Collects simple solids into one geometry. Each vertex keeps its place in its own part, so grain runs along every plank. */
class Kit {
  constructor(rnd) { this.rnd = rnd; this.pos = []; this.nor = []; this.own = []; this.look = []; this.idx = []; this.stack = [new THREE.Matrix4()]; }
  get m() { return this.stack[this.stack.length - 1]; }
  push(m) { this.stack.push(this.m.clone().multiply(m)); return this; }
  pop() { this.stack.pop(); return this; }
  add(geometry, mat, m = ID, tint = 1) {
    const g = geometry, M = this.m.clone().multiply(m), N = new THREE.Matrix3().getNormalMatrix(M), p = g.attributes.position, n = g.attributes.normal, base = this.pos.length / 3, v = new THREE.Vector3(), seed = this.rnd() * 40, k = tint * (0.85 + 0.3 * this.rnd());
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); this.own.push(v.x + seed, v.y + seed, v.z + seed); v.applyMatrix4(M); this.pos.push(v.x, v.y, v.z); v.fromBufferAttribute(n, i).applyMatrix3(N).normalize(); this.nor.push(v.x, v.y, v.z); this.look.push(mat, k); }
    if (g.index) for (const i of g.index.array) this.idx.push(base + i); else for (let i = 0; i < p.count; i++) this.idx.push(base + i);
    g.dispose(); return this;
  }
  /** Long axis x. bend lets a plank sag or twist. */
  box(mat, l, h, w, m, tint, bend = 0) {
    const g = new THREE.BoxGeometry(l, h, w, bend ? 6 : 1, 1, 1);
    if (bend) { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const u = p.getX(i) / l; p.setY(i, p.getY(i) + bend * u * u * l); } g.computeVertexNormals(); }
    return this.add(g, mat, m, tint);
  }
  rod(mat, a, b, r0, r1 = r0, seg = 8, tint) {
    const d = new THREE.Vector3().subVectors(b, a), l = d.length(), g = new THREE.CylinderGeometry(r1, r0, l, seg, 1); g.rotateZ(-Math.PI / 2);
    return this.add(g, mat, new THREE.Matrix4().compose(new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), d.normalize()), ONE), tint);
  }
  /** A broken lump: a box with its corners knocked about. */
  lump(mat, sx, sy, sz, m, tint) {
    const g = new THREE.IcosahedronGeometry(0.62, 1), p = g.attributes.position, s = this.rnd() * 100, v = new THREE.Vector3(), q = [];
    for (let i = 0; i < 7; i++) q.push([new THREE.Vector3(this.rnd() - 0.5, this.rnd() - 0.5, this.rnd() - 0.5).normalize(), 0.3 + this.rnd() * 0.18]);
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); for (const [n, d] of q) { const e = v.dot(n) - d; if (e > 0) v.addScaledVector(n, -e); } p.setXYZ(i, v.x * sx, v.y * sy, v.z * sz); }
    g.computeVertexNormals(); return this.add(g, mat, m, tint);
  }
  build() {
    const g = new THREE.BufferGeometry(); for (const [k, a, n] of [['position', this.pos, 3], ['normal', this.nor, 3], ['aOwn', this.own, 3], ['aLook', this.look, 2]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, n));
    g.setIndex(this.idx); g.computeBoundingSphere(); return g;
  }
}
const ID = new THREE.Matrix4(), ONE = new THREE.Vector3(1, 1, 1), P3 = (x, y, z) => new THREE.Vector3(x, y, z);
const place = (x, y, z, rx = 0, ry = 0, rz = 0, s = 1) => new THREE.Matrix4().compose(P3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), P3(s, s, s));

/** Half a harbour: the end of a quay with its light, a net store and a timber pier, torn off and hanging. */
function buildHarbour(rnd) {
  const k = new Kit(rnd), R = (a, b) => a + (b - a) * rnd(), W = 8.4, H = 6.5;
  // the quay runs along x and curves; courses of dressed stone, whole in the middle, coming apart at the torn end
  const line = (s) => { const a = s * 0.0125; return [Math.sin(a) / 0.0125, (1 - Math.cos(a)) / 0.0125, -a]; };          // s in metres along it
  for (let c = 0; c < 6; c++) { const h = H / 6; for (let s = -30; s < 33; ) {
    const l = R(1.5, 2.9), [x, z, a] = line(s + l / 2), torn = Math.max(0, (s + 22) < 0 ? -(s + 22) / 8 : 0, (c / 6) * 0.35 + (s > 24 ? (s - 24) / 12 : 0) - 0.2), y = -h * (c + 0.5);
    for (const side of [-1, 1]) {
      if (rnd() < torn * 0.55 - 0.1) { s += 0; continue; }
      const off = side * (W / 2 - 0.55) + (rnd() - 0.5) * 0.07, d = torn * torn * R(0, 3.2), m = place(x - Math.sin(a) * -off * 0 - d * 1.4, y - d * R(-0.4, 0.9), z + off + side * d * 0.4, d * R(-0.4, 0.4), a + d * R(-0.3, 0.3), d * R(-0.3, 0.3));
      k.box(MAT.stone, l - 0.03, h - 0.03, 1.15, m, R(0.8, 1.2));
    }
    s += l;
  } }
  for (let s = -23; s < 31; s += 3) { const [x, z, a] = line(s + 1.5); k.box(MAT.stone, 3.03, H - 0.2, W - 2, place(x, -H / 2 - 0.1, z, 0, a), 0.6);          // hearting
    for (let w = 0; w < 5; w++) k.box(MAT.stone, 2.98, 0.24, W / 5 - 0.03, place(x, 0.02 + R(-0.03, 0.03), z + (w - 2) * W / 5, R(-0.01, 0.01), a), R(0.9, 1.25)); }      // paving
  for (let s = -19; s < 31; s += 2.6) { const [x, z, a] = line(s + 1.3); k.box(MAT.stone, 2.55, 1.5, 0.7, place(x, 0.85, z - W / 2 + 0.4, R(-0.02, 0.02), a), R(0.8, 1.15)); k.box(MAT.stone, 2.6, 0.22, 0.95, place(x, 1.7, z - W / 2 + 0.4, 0, a), 1.2); }   // sea wall
  // rubble and earth still hanging under it, and trailing off the broken end
  for (let i = 0; i < 420; i++) { const s = R(-26, 32), [x, z] = line(s), u = Math.pow(rnd(), 2.4), z0 = R(-1, 1) * (W / 2 - 0.3) * (1 - u * 0.75), q = (0.25 + 2.6 * Math.pow(rnd(), 3)) * (1.1 - u * 0.6); k.lump(MAT.stone, q * R(0.8, 1.5), q, q * R(0.8, 1.3), place(x, -H - u * (9 + 5 * Math.sin(s * 0.31) + 2 * Math.sin(s * 1.1)), z + z0, R(0, 6), R(0, 6), 0), R(0.45, 0.8)); }
  for (let i = 0; i < 330; i++) { const u = Math.pow(rnd(), 2), q = (0.2 + 2.2 * Math.pow(rnd(), 3)) * (1.1 - u * 0.6), [x, z] = line(-25 - u * 34); k.lump(MAT.stone, q * 1.4, q, q, place(x + R(-2, 2), -2.5 + R(-4, 3) * (1 + u) + u * 9, z + R(-1, 1) * W * 0.5 * (1 + u * 1.2), R(0, 6), R(0, 6), 0), R(0.6, 1.1)); }
  // harbour light at the far end
  { const [x, z] = line(27.5); k.push(place(x, 0.1, z - 0.6));
    k.add(new THREE.CylinderGeometry(2.1, 2.5, 1.2, 20), MAT.stone, place(0, 0.6, 0)); k.add(new THREE.CylinderGeometry(1.25, 1.75, 6.6, 24), MAT.paint, place(0, 4.4, 0), 1.0);
    k.add(new THREE.CylinderGeometry(1.95, 1.5, 0.35, 24), MAT.stone, place(0, 7.8, 0)); for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283; k.rod(MAT.iron, P3(Math.cos(a) * 1.8, 7.95, Math.sin(a) * 1.8), P3(Math.cos(a) * 1.8, 8.95, Math.sin(a) * 1.8), 0.04, 0.04, 5); }
    for (const y of [8.45, 8.95]) { const g = new THREE.TorusGeometry(1.8, 0.04, 5, 28); g.rotateX(Math.PI / 2); k.add(g, MAT.iron, place(0, y, 0)); }
    k.add(new THREE.CylinderGeometry(0.8, 0.8, 1.7, 12, 1, true), MAT.lacquer, place(0, 8.9, 0)); for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283; k.rod(MAT.iron, P3(Math.cos(a) * 0.83, 8, Math.sin(a) * 0.83), P3(Math.cos(a) * 0.83, 9.8, Math.sin(a) * 0.83), 0.05, 0.05, 5); }
    const dome = new THREE.SphereGeometry(1.0, 20, 8, 0, 6.283, 0, 1.571); k.add(dome, MAT.brass, place(0, 9.75, 0)); k.rod(MAT.iron, P3(0, 10.6, 0), P3(0, 12.2, 0), 0.05, 0.02, 5); k.pop(); }
  // net store: walls, a roof with half its slates gone, the slates on their way
  { const [x, z, a] = line(8); k.push(place(x, 0.12, z + 0.9, 0, a)); const L = 9, D = 4.6, T = 3.1;
    k.box(MAT.stone, L, T, 0.45, place(0, T / 2, D / 2)); k.box(MAT.stone, L, T, 0.45, place(0, T / 2, -D / 2));
    for (const e of [-1, 1]) { k.box(MAT.stone, 0.45, T, D, place(e * L / 2, T / 2, 0)); const g = new THREE.BufferGeometry(), t = 0.22, h = 2.3, w = D / 2 + 0.2, q = []; for (const s of [-1, 1]) q.push([s * t, 0, -w], [s * t, 0, w], [s * t, h, 0]);
      const f = []; const tri = (a0, b0, c0) => f.push(...q[a0], ...q[b0], ...q[c0]); tri(0, 1, 2); tri(5, 4, 3); tri(1, 4, 5); tri(1, 5, 2); tri(0, 2, 5); tri(0, 5, 3); g.setAttribute('position', new THREE.Float32BufferAttribute(f, 3)); g.computeVertexNormals(); k.add(g, MAT.stone, place(e * L / 2, T, 0)); }
    k.box(MAT.wood, 1.5, 2.2, 0.12, place(-1.5, 1.1, D / 2 + 0.24), 0.7); k.box(MAT.lacquer, 1, 0.9, 0.1, place(1.6, 1.8, D / 2 + 0.23));
    const pitch = Math.atan2(2.3, D / 2 + 0.2), run = Math.hypot(2.3, D / 2 + 0.2) + 0.25;
    for (const s of [-1, 1]) { for (let i = 0; i < 9; i++) k.box(MAT.wood, run, 0.14, 0.1, place(-L / 2 + 0.6 + i * 0.97, T + 1.1, s * (D / 4 + 0.05), 0, s * Math.PI / 2, 0).multiply(place(0, 0, 0, 0, 0, -pitch * 1)), 0.7);
      for (let c = 0; c < 9; c++) for (let j = 0; j < 22; j++) { const hole = Math.hypot((j - (s > 0 ? 15 : 7)) / 6.5, (c - 5.5) / 4.0) + (rnd() - 0.5) * 0.35; if (hole < 1) continue;
        const u = (c + 0.5) / 9 * run - 0.15, m = place(-L / 2 + 0.2 + j * 0.41 + (c & 1) * 0.2, T + 2.42 - Math.sin(pitch) * u, s * Math.cos(pitch) * u, s * pitch, 0, 0); k.box(MAT.slate, 0.39, 0.03, 0.44, m, R(0.75, 1.25)); } }
    k.pop(); }
  for (const s of [-14, -5, 17, 23]) { const [x, z] = line(s); k.add(new THREE.CylinderGeometry(0.24, 0.3, 0.7, 12), MAT.iron, place(x, 0.45, z + W / 2 - 0.7)); k.add(new THREE.SphereGeometry(0.34, 12, 6), MAT.iron, place(x, 0.85, z + W / 2 - 0.7)); }
  // timber pier on piles, broken off half way
  { const [x0, z0] = line(14); k.push(place(x0, -0.6, z0 + W / 2)); for (let i = 0; i < 9; i++) { const z = 1.4 + i * 2.6, wreck = Math.max(0, i - 5) / 3; for (const s of [-1.6, 1.6]) if (rnd() > wreck * 0.6) k.rod(MAT.wood, P3(s, 0.9, z), P3(s * 1.12 + R(-1, 1) * wreck, -R(6, 10) * (1 - wreck * 0.4), z + R(-1, 1) * wreck * 1.6), 0.2, 0.17, 9, 0.6);
      k.box(MAT.wood, 4.2, 0.3, 0.3, place(0, -0.15 - wreck * R(0, 1), z, 0, wreck * R(-0.3, 0.3), wreck * R(-0.25, 0.25)), 0.65); if (i < 6) k.rod(MAT.wood, P3(-1.7, -4.2, z), P3(1.7, -0.6, z), 0.09, 0.09, 6, 0.6); }
    for (let i = 0; i < 88; i++) { const z = 0.3 + i * 0.27, w = Math.max(0, (z - 13) / 10); if (rnd() < w * 0.75) continue; const f = w * w * 3; k.box(MAT.wood, 4 + R(-0.15, 0.15), 0.08, 0.24, place(f * R(-1, 1), 0.04 + f * R(-0.4, 1.2), z + f * R(0, 1.5), f * R(-0.5, 0.5), f * R(-0.4, 0.4), f * R(-0.3, 0.3)), R(0.6, 1.2), w > 0.1 ? 0.04 : 0); }
    for (const s of [-1.9, 1.9]) for (let i = 0; i < 6; i++) k.rod(MAT.wood, P3(s, 0, 1 + i * 2.3), P3(s, 1.1, 1 + i * 2.3), 0.07, 0.07, 6); k.pop(); }
  // a hand crane
  { const [x, z] = line(-9); k.push(place(x, 0.1, z + 1.4, 0, -0.9)); k.rod(MAT.iron, P3(0, 0, 0), P3(0, 3.6, 0), 0.26, 0.2, 10); k.rod(MAT.iron, P3(0, 1.0, 0), P3(4.6, 5.6, 0), 0.14, 0.1, 8); k.rod(MAT.iron, P3(0, 3.6, 0), P3(4.6, 5.6, 0), 0.05, 0.05, 6); k.rod(MAT.iron, P3(4.6, 5.6, 0), P3(5.9, 3.0, 0.7), 0.035, 0.035, 5); k.lump(MAT.iron, 0.6, 0.8, 0.6, place(6.0, 2.7, 0.75)); const g = new THREE.TorusGeometry(0.75, 0.07, 6, 24); k.add(g, MAT.iron, place(-0.4, 1.5, 0.35)); k.pop(); }
  return k.build();
}

/** The Annick: a gaff cutter of about nine metres, clinker built, just as she was in the ninth minute. */
function buildBoat(rnd) {
  const k = new Kit(rnd), L = 9.2, S = 26, N = 11, pos = [], idx = [];
  // section at u along the keel (0 stern, 1 stem), v from keel to gunwale
  const beam = (u) => 1.42 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.20 + u * 0.80)), 0.72) * (u > 0.6 ? 1 - Math.pow((u - 0.6) / 0.4, 2.2) * 0.98 : 1), sheer = (u) => 0.95 + 0.75 * Math.pow(Math.abs(u - 0.42) / 0.58, 2.0), keel = (u) => -0.75 + 0.35 * u + (u > 0.82 ? Math.pow((u - 0.82) / 0.18, 2) * 1.5 : 0);
  const hull = (u, v, side) => { const b = beam(u) * Math.pow(Math.sin(v * Math.PI / 2), 0.62), y = keel(u) + (sheer(u) - keel(u)) * Math.pow(v, 1.35); return [(u - 0.5) * L + (u > 0.8 ? v * (u - 0.8) * 1.6 : 0), y, side * b * (1 - 0.03 * ((v * N) % 1))]; };
  for (const side of [-1, 1]) { const g = new THREE.BufferGeometry(), p = [], ix = []; for (let i = 0; i <= S; i++) for (let j = 0; j <= N * 2; j++) p.push(...hull(i / S, j / (N * 2) * 0.999, side)); const w = N * 2 + 1; for (let i = 0; i < S; i++) for (let j = 0; j < N * 2; j++) { const a = i * w + j, q = side > 0 ? [a, a + w, a + 1, a + 1, a + w, a + w + 1] : [a, a + 1, a + w, a + 1, a + w + 1, a + w]; ix.push(...q); } g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); const f = g.toNonIndexed(); f.computeVertexNormals(); g.computeVertexNormals(); k.add(g, MAT.paint, ID, 0.8); f.dispose(); }
  // transom, deck, coaming, cabin
  { const p = [], n = 10; for (let j = 0; j < n; j++) { const a = hull(0, j / n, 1), b = hull(0, (j + 1) / n * 0.999, 1); p.push(...a, a[0], a[1], -a[2], ...b, ...b, a[0], a[1], -a[2], b[0], b[1], -b[2]); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p.reverse().reduce((o, v, i) => (o.push(v), o), []).reduce((o, v, i, s) => { if (i % 3 === 0) o.push(s[i + 2], s[i + 1], s[i]); return o; }, []), 3)); g.computeVertexNormals(); k.add(g, MAT.wood, ID, 0.8); }
  { const p = [], q = (u) => [(u - 0.5) * L + (u > 0.8 ? (u - 0.8) * 1.5 : 0), sheer(u) - 0.16, beam(u) * 0.97]; for (let i = 6; i < S; i++) { const a = q(i / S), b = q((i + 1) / S); p.push(a[0], a[1], -a[2], ...a, ...b, a[0], a[1], -a[2], ...b, b[0], b[1], -b[2]); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.computeVertexNormals(); k.add(g, MAT.wood, ID, 1.1); }
  k.box(MAT.wood, 2.7, 0.55, 1.5, place(0.35, 1.05, 0), 0.9); k.box(MAT.paint, 2.85, 0.08, 1.65, place(0.35, 1.36, 0), 0.9); for (const s of [-1, 1]) for (const x of [-0.3, 0.6]) k.add(new THREE.CylinderGeometry(0.13, 0.13, 0.04, 12).rotateX(Math.PI / 2), MAT.brass, place(x + 0.2, 1.1, s * 0.77));
  for (const s of [-1, 1]) for (let i = 0; i < S; i++) { const a = hull(i / S, 0.999, s), b = hull((i + 1) / S, 0.999, s); k.rod(MAT.wood, P3(...a), P3(...b), 0.055, 0.055, 5, 0.8); }
  k.rod(MAT.wood, P3(0, -0.8, 0).setX(-L / 2 + 0.2), P3(L / 2 - 1.2, -0.45, 0), 0.12, 0.1, 6, 0.6); k.box(MAT.wood, 0.7, 1.9, 0.08, place(-L / 2 - 0.35, 0.15, 0, 0, 0, 0.12), 0.7);
  // mast, bowsprit, boom and gaff; the mast has gone at two thirds
  const foot = P3(1.35, 0.8, 0), head = P3(1.1, 7.0, 0.1), tip = P3(3.0, 10.1, 1.1); k.rod(MAT.wood, foot, head, 0.115, 0.09, 10, 1.2); k.rod(MAT.wood, head.clone().add(P3(0.1, -0.15, 0.1)), tip, 0.085, 0.05, 8, 1.2);
  const boom = P3(-4.7, 1.9, 1.5), gaff = P3(-2.4, 7.7, 1.9); k.rod(MAT.wood, P3(1.2, 1.75, 0), boom, 0.075, 0.06, 8, 1.1); k.rod(MAT.wood, P3(1.1, 5.6, 0.1), gaff, 0.06, 0.045, 8, 1.1); k.rod(MAT.wood, P3(L / 2 - 0.6, 1.55, 0), P3(L / 2 + 2.3, 2.0, 0), 0.075, 0.05, 8, 1.1);
  const wire = (a, b) => k.rod(MAT.iron, a, b, 0.018, 0.018, 4, 0.8); wire(head, P3(L / 2 + 2.25, 2.0, 0)); wire(head, P3(L / 2 - 0.4, 1.6, 0)); for (const s of [-1, 1]) { wire(head, P3(0.7, 1.05, s * 1.35)); wire(P3(1.12, 6.2, 0.1), P3(1.5, 1.05, s * 1.33)); } wire(gaff, head); wire(boom, gaff);
  // mainsail and jib, split and blown out, held in the shape of the last gust
  const sail = (c, nx, ny, belly, tear) => { const p = [], ix = [], B = (a, b, t) => a.clone().lerp(b, t); for (let i = 0; i <= nx; i++) for (let j = 0; j <= ny; j++) { const u = i / nx, v = j / ny, q = B(B(c[0], c[1], u), B(c[3], c[2], u), v), w = Math.sin(Math.PI * u) * Math.sin(Math.PI * Math.min(1, v * 0.9 + 0.1)); q.z += belly * w + 0.16 * Math.sin(u * 13 + v * 7) * u + 0.07 * Math.sin(u * 29 - v * 19) * u; p.push(q.x, q.y, q.z); }
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) { if (tear((i + 0.5) / nx, (j + 0.5) / ny)) continue; const a = i * (ny + 1) + j, b = a + ny + 1; ix.push(a, b, a + 1, a + 1, b, b + 1); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); g.computeVertexNormals(); k.add(g, MAT.canvas, ID, 1); };
  sail([P3(1.15, 1.95, 0), boom.clone().add(P3(0.1, 0.15, 0)), gaff.clone().add(P3(0, -0.1, 0)), P3(1.1, 5.4, 0.1)], 44, 34, 1.0, (u, v) => Math.abs(v - 0.52 - 0.10 * Math.sin(u * 9) - (u - 0.4) * 0.18) < 0.055 * smooth(0.22, 0.75, u) + 0.02 * Math.sin(u * 60) * u || (u > 0.80 + 0.10 * Math.sin(v * 21) + 0.05 * Math.sin(v * 47) && v > 0.35 && v < 0.75));
  sail([P3(1.6, 1.5, 0.9), P3(L / 2 + 2.0, 2.1, 0), head.clone().add(P3(0.15, -0.3, 0)), head.clone().add(P3(0.1, -0.3, 0))], 24, 30, 1.1, (u, v) => u < 0.16 + 0.12 * Math.sin(v * 17) * v);
  return k.build();
}
const smooth = (a, b, x) => { const t = Math.min(Math.max((x - a) / (b - a), 0), 1); return t * t * (3 - 2 * t); };

/** A grand piano. Nobody remembers whose. */
function buildPiano(rnd) {
  const k = new Kit(rnd), s = new THREE.Shape(); s.moveTo(0, -0.74); s.lineTo(0, 0.74); s.lineTo(0.9, 0.74); s.bezierCurveTo(1.5, 0.74, 1.35, 0.1, 1.85, 0.02); s.bezierCurveTo(2.35, -0.06, 2.35, -0.74, 1.9, -0.74); s.lineTo(0, -0.74);
  const slab = (d) => { const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: true, bevelSize: 0.015, bevelThickness: 0.015, bevelSegments: 1, curveSegments: 14 }); g.rotateX(-Math.PI / 2); return g; };
  k.add(slab(0.30), MAT.lacquer, place(0, 0.68, 0)); k.add(slab(0.01), MAT.brass, place(0.06, 0.99, 0, 0, 0, 0, 0.96)); k.push(place(0, 1.02, 0.76, 0.62)); k.push(place(0, 0, -0.76)); k.add(slab(0.022), MAT.lacquer, ID); k.pop(); k.pop();
  k.box(MAT.lacquer, 0.34, 0.12, 1.48, place(-0.17, 0.70, 0)); k.box(MAT.paint, 0.15, 0.03, 1.26, place(-0.16, 0.79, 0), 1.3); for (let i = 0; i < 36; i++) if (![2, 6].includes(i % 7)) k.box(MAT.lacquer, 0.09, 0.03, 0.014, place(-0.12, 0.81, -0.61 + i * 0.035));
  k.box(MAT.lacquer, 0.03, 0.22, 1.2, place(0.12, 1.1, 0, 0, 0, -0.3)); k.rod(MAT.lacquer, P3(1.0, 0.98, -0.55), P3(0.9, 1.75, -0.15), 0.014, 0.014, 5);
  for (const [x, z] of [[0.12, -0.6], [0.12, 0.6], [1.85, -0.35]]) { k.rod(MAT.lacquer, P3(x, 0.68, z), P3(x, 0.1, z), 0.085, 0.045, 8); k.add(new THREE.CylinderGeometry(0.05, 0.05, 0.04, 8).rotateX(1.57), MAT.brass, place(x, 0.05, z)); }
  k.rod(MAT.lacquer, P3(0.25, 0.68, 0.08), P3(0.2, 0.12, 0.08), 0.02, 0.02, 5); k.rod(MAT.lacquer, P3(0.25, 0.68, -0.08), P3(0.2, 0.12, -0.08), 0.02, 0.02, 5);
  return k.build();
}

const WRECK_VERT = /* glsl */`
in vec3 aOwn; in vec2 aLook; uniform mat4 uShadowM; out vec3 vW, vN, vO, vS; out vec2 vLook; out vec4 vClip;
void main() {
  mat4 M = modelMatrix;
  #ifdef USE_INSTANCING
  M = M * instanceMatrix;
  #endif
  vec4 w = M * vec4(position, 1.0); vW = w.xyz; vN = normalize(mat3(M) * normal); vO = aOwn; vLook = aLook;
  #ifdef USE_INSTANCING
  vO += vec3(float(gl_InstanceID) * 1.37); vLook.y *= 0.75 + 0.5 * fract(float(gl_InstanceID) * 0.618);
  #endif
  vS = (uShadowM * w).xyz * 0.5 + 0.5; gl_Position = vClip = projectionMatrix * viewMatrix * w;
}`;
const WRECK_FRAG = /* glsl */`
precision highp sampler3D;
${OUT}
in vec3 vW, vN, vO, vS; in vec2 vLook;
uniform sampler3D tRock; uniform samplerCube uSkyCube; uniform float uSkyLod; uniform vec3 uBolt, uBoltE, uAmbUp; uniform sampler2D tDepth;
${AERIAL_GLSL}
${DECK_GLSL}
#define PI 3.14159265
float ggx(float nh, float a) { a *= a; float d = nh * nh * (a * a - 1.0) + 1.0; return a * a / (PI * d * d); }
void main() {
  vec3 N = normalize(vN), G = N, D = normalize(vW - cameraPosition); int k = int(vLook.x + 0.5); if (dot(N, D) > 0.0) { N = -N; if (k != 6) G = N; }
  vec4 a = texture(tRock, vO / 2.3), b = texture(tRock, vO / 9.0 + 0.4), g = texture(tRock, vec3(vO.x * 0.05, vO.y, vO.z) * 1.1); vec3 alb; float rough = 0.85, metal = 0.0, thin = 0.0;
  if (k == 0) { alb = mix(vec3(0.075, 0.058, 0.045), vec3(0.23, 0.20, 0.17), g.a) * mix(0.8, 1.15, a.a); N += (g.xyz - 0.5) * 0.7; }
  else if (k == 1) { float worn = smoothstep(0.62, 0.72, a.a * 0.6 + b.a * 0.5); alb = mix(vec3(0.52, 0.52, 0.49), vec3(0.14, 0.115, 0.09), worn); rough = 0.55; }
  else if (k == 2) { alb = mix(vec3(0.13, 0.13, 0.125), vec3(0.30, 0.29, 0.27), a.a) * mix(0.7, 1.15, b.a); N += (a.xyz - 0.5) * 1.1; alb *= mix(1.0, 0.45, smoothstep(0.5, 0.75, b.a) * step(N.y, 0.4)); }
  else if (k == 3) { alb = mix(vec3(0.055, 0.062, 0.075), vec3(0.12, 0.125, 0.135), a.a); rough = 0.45; N += (g.xyz - 0.5) * 0.3; }
  else if (k == 4) { alb = mix(vec3(0.045, 0.043, 0.042), vec3(0.17, 0.085, 0.045), smoothstep(0.42, 0.6, a.a)); rough = 0.6; }
  else if (k == 5) { alb = vec3(0.008); rough = 0.12; }
  else if (k == 6) { alb = mix(vec3(0.42, 0.36, 0.28), vec3(0.58, 0.53, 0.45), b.a); thin = 1.0; }
  else { alb = mix(vec3(0.30, 0.20, 0.09), vec3(0.10, 0.17, 0.13), smoothstep(0.4, 0.6, b.a)); rough = 0.4; metal = 0.6; }
  alb *= vLook.y; N = normalize(N);
  float snow = (k == 5 ? 0.4 : 1.0) * smoothstep(0.62, 0.86, G.y + (a.a - 0.5) * 0.7 + (b.a - 0.5) * 0.5) * (1.0 - thin); alb = mix(alb, vec3(0.78, 0.81, 0.85), snow); rough = mix(rough, 0.8, snow);
  float sh = 1.0;
  #ifdef SHADOW
  { vec2 px = 1.0 / vec2(textureSize(tDepth, 0)); float s = 0.0, z = vS.z - 0.0022; for (int i = 0; i < 9; i++) { vec2 o2 = vec2(i % 3 - 1, i / 3 - 1) * px * 1.2; s += step(z, textureLod(tDepth, vS.xy + o2, 0.0).r); } sh = s / 9.0; }
  #endif
  vec3 H = normalize(uSunDir - D); float nl = dot(N, uSunDir), fres = (metal > 0.0 ? 0.5 : 0.04) + 0.96 * pow(1.0 - max(dot(N, -D), 0.0), 5.0) * (1.0 - rough);
  vec3 L = alb * (1.0 - metal) * (uSunColor * max(nl, 0.0) * sh / PI + textureLod(uSkyCube, N, uSkyLod).rgb * mix(0.75, 1.0, G.y * 0.5 + 0.5));
  L += thin * alb * uSunColor * max(-nl, 0.0) * 0.55 * sh / PI;                                       // moonlight through the cloth
  L += (uSunColor * sh * max(nl, 0.0) * min(ggx(max(dot(N, H), 0.0), max(rough, 0.1)), 40.0) * 0.25 + textureLod(uSkyCube, reflect(D, N), rough * uSkyLod).rgb) * fres * mix(vec3(1.0), alb * 3.0, metal);
  vec3 q = uBolt - vW; float ql = dot(q, q); L += alb * uBoltE * max(dot(N, q / sqrt(ql)) + 0.2, 0.0) * 1.2 / (1.0 + ql * 1.6e-6);
  o = vec4(behindDeck(aerial(L, vW, cameraPosition), length(vW - cameraPosition)), 1.0);
}`;

// ---------------------------------------------------------------- rain that never landed

// A box of drops that wraps round the camera: they hang in the world, and there is no end to them.
const RAIN_VERT = /* glsl */`
in vec4 aDrop; uniform vec3 uBox, uCamPos; uniform float uFall, uWake, uPix; out vec2 vQ; out vec3 vR, vU, vC; out float vSize; flat out float vKind;
void main() {
  vec3 p = vec3(aDrop.x, aDrop.y - uFall * (0.8 + 0.4 * fract(aDrop.w * 7.0)) / uBox.y, aDrop.z) * uBox; p.xz += uFall * vec2(0.16, 0.10);
  p = mod(p - uCamPos + uBox * 0.5, uBox) - uBox * 0.5; float d = length(p); vC = uCamPos + p; vKind = aDrop.w > 0.86 ? 1.0 : 0.0;
  vec3 fall = normalize(vec3(0.16, -1.0, 0.10)), f = p / max(d, 1e-3), r = normalize(cross(f, fall)), u = normalize(cross(r, f));
  float size = mix(0.008, 0.024, pow(fract(aDrop.w * 13.0), 2.0)) * (vKind > 0.5 ? 1.35 : 1.0) * mix(1.0, 0.62, uWake) * smoothstep(1.2, 3.0, d) * smoothstep(0.5, 0.36, length(p / uBox));
  float px = d * uPix; vSize = size / max(size, px * 0.55); size = max(size, px * 0.55);                       // never thinner than a pixel, but fainter
  float len = size * (1.06 + uWake * 60.0 * (vKind > 0.5 ? 0.3 : 1.0)); vQ = position.xy; vR = r; vU = u;
  if (d < 1.2) size = len = 0.0;
  gl_Position = projectionMatrix * viewMatrix * vec4(vC + r * position.x * size + u * position.y * len, 1.0);
}`;
const RAIN_FRAG = /* glsl */`
${OUT}
in vec2 vQ; in vec3 vR, vU, vC; in float vSize; flat in float vKind; uniform samplerCube uSkyCube; uniform vec3 uSunDir, uSunColor; uniform float uWake;
void main() {
  float r2 = dot(vQ, vQ); if (r2 > 1.0) discard; vec3 D = normalize(vC - cameraPosition), n = normalize(vR * vQ.x + vU * vQ.y - D * sqrt(1.0 - r2)); float edge = 1.0 - smoothstep(0.75, 1.0, r2);
  vec3 c; float a = 1.0;
  if (vKind > 0.5) c = vec3(0.62, 0.68, 0.74) * (uSunColor * max(dot(n, uSunDir) * 0.6 + 0.4, 0.0) * 0.32 + textureLod(uSkyCube, n, 6.0).rgb);     // hail
  else {        // a ball of water shows the whole world upside down
    vec3 in1 = refract(D, n, 0.75), p2 = n - in1 * 2.0 * dot(n, in1), out2 = refract(in1, -p2, 1.333); if (dot(out2, out2) < 0.1) out2 = reflect(in1, -p2);
    float f = 0.03 + 0.97 * pow(1.0 - max(dot(n, -D), 0.0), 5.0); c = mix(textureLod(uSkyCube, out2, 3.0).rgb, textureLod(uSkyCube, reflect(D, n), 3.0).rgb, f);
    c += uSunColor * (0.8 * pow(max(dot(reflect(D, n), uSunDir), 0.0), 300.0) + 1.6 * pow(max(dot(out2, uSunDir), 0.0), 60.0));                    // glint, and the light gathered on the far side
    a = 0.92; }
  o = vec4(c, a * edge * vSize * mix(1.0, 0.48, uWake));
}`;

// ---------------------------------------------------------------- lightning

/** The channel itself: flat ribbons facing the course, five kilometres off, half of it swallowed by cloud. */
function makeBolt(own, S) {
  const pos = [], uv = [], idx = [], rnd = random(77), o = at(BOLT.az, BOLT.dist), side = at(BOLT.az + 90, 1);
  const ribbon = (pts, w0, w1, dim) => { for (let i = 0; i < pts.length; i++) { const f = i / (pts.length - 1), w = w0 + (w1 - w0) * f, a = pts[Math.max(i - 1, 0)], b = pts[Math.min(i + 1, pts.length - 1)], tx = b[0] - a[0], ty = b[1] - a[1], l = Math.hypot(tx, ty) || 1, n = pos.length / 3;
    for (const s of [-1, 1]) { const x = pts[i][0] - ty / l * w * s, y = pts[i][1] + tx / l * w * s; pos.push(o.x + side.x * x, y, o.z + side.z * x); uv.push(s, dim * (1 - f * 0.55)); }
    if (i) idx.push(n - 2, n - 1, n, n, n - 1, n + 1); } };
  const jag = (a, b, rough) => { let p = [a, b], d = Math.hypot(b[0] - a[0], b[1] - a[1]) * rough; for (let i = 0; i < 6; i++) { const q = [p[0]]; for (let j = 1; j < p.length; j++) { q.push([(p[j - 1][0] + p[j][0]) / 2 + (rnd() - 0.5) * d, (p[j - 1][1] + p[j][1]) / 2 + (rnd() - 0.5) * d * 0.5], p[j]); } p = q; d *= 0.54; } return p; };
  const main = jag([260, BOLT.top], [-190, BOLT.foot - 200], 0.22); ribbon(main, 17, 13, 1);
  for (const f of [0.18, 0.31, 0.42, 0.58, 0.7]) { const p = main[Math.floor(f * (main.length - 1))], s = rnd() < 0.5 ? -1 : 1, l = 420 + rnd() * 700; ribbon(jag(p, [p[0] + s * l * (0.5 + rnd() * 0.5), p[1] - l * 0.8], 0.28), 9, 3, 0.5); }
  const g = own(new THREE.BufferGeometry()); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  const power = V(0), m = own(new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { ...S, uPower: power },
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    vertexShader: 'out vec2 vUv; out vec3 vW; out vec4 vClip; void main() { vUv = uv; vW = position; gl_Position = vClip = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
    fragmentShader: `${OUT} in vec2 vUv; in vec3 vW; uniform float uPower;\n${NOISE_GLSL}\n${DECK_GLSL}
void main() { float x = vUv.x, hide = smoothstep(0.40, 0.62, fbm(vW / 420.0 + 2.0, 4)) * smoothstep(1500.0, 1050.0, vW.y); vec2 q = vClip.xy / vClip.w * 0.5 + 0.5; vec4 c = textureLod(tDeck, q, 0.0); o = vec4(vec3(1.0, 0.80, 0.58) * uPower * vUv.y * exp(-x * x * 5.0) * mix(0.12, 1.0, hide) * c.a, 0.0); }` }));
  const mesh = new THREE.Mesh(g, m); mesh.name = 'bolt'; mesh.frustumCulled = false; mesh.renderOrder = -500; return { mesh, power };
}

// ---------------------------------------------------------------- the world

export default async function create(renderer, scene, { quality = 'high', mood = 0, onProgress } = {}) {
  const Q = QUALITY[quality] ?? QUALITY.high, junk = [], own = (x) => (junk.push(x), x), painter = new Painter(renderer);
  own(painter.mesh.geometry);
  const root = new THREE.Group(); root.name = 'world-storm';
  // The sky takes longest, so everything else is made while it is painted. Its uniforms exist from the start.
  const air = skyUniforms(), rigJob = createSkyRig(renderer, scene, 'storm', { quality, mood, params: skyFor(mood), shadowExtent: 36, uniforms: air, onMesh: patchSky, onProgress });
  rigJob.catch(() => {});

  // ---- noise volumes
  const volumePass = own(pass(VOLUME_FRAG, { uSlice: V(0), uKind: V(0) }));
  const volume = (n, kind) => {
    const t = own(new THREE.WebGL3DRenderTarget(n, n, n, { depthBuffer: false, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true })), x = t.texture;
    x.wrapS = x.wrapT = x.wrapR = THREE.RepeatWrapping; x.mipmapsAutoUpdate = false;
    const m = volumePass; m.uniforms.uKind.value = kind;
    for (let i = 0; i < n; i++) { m.uniforms.uSlice.value = (i + 0.5) / n; x.mipmapsAutoUpdate = i === n - 1; painter.draw(m, t, i); }
    return x;
  };

  // ---- uniforms shared by everything here
  const S = {
    ...air, tMap: V(null), tVol: V(null), tRock: V(null), uExtent: V(EXTENT), uSpin: V(new THREE.Vector2(1, 0)), uTime: V(0), uSkyLod: V(7),
    uAmbUp: V(new THREE.Vector3()), uAmbLow: V(new THREE.Vector3()), uBolt: V(at(BOLT.az, BOLT.dist * 0.72, 120)), uBoltE: V(new THREE.Vector3()), tDeck: V(null), tDeckDist: V(null),
  };

  const strike = { uSpin: S.uSpin, uStrike: V(new THREE.Vector3(Math.sin(BOLT.az * DEG), -Math.cos(BOLT.az * DEG), Math.atan(BOLT.top / BOLT.dist) / 2)), uStrikeE: V(new THREE.Vector3()) };

  // ---- cloud map
  const mapH = own(target(1536, 1536)), map = own(target(1536, 1536));
  const peakU = PEAKS.map((p) => { const c = at(p.az, p.dist); return new THREE.Vector4(c.x, c.z, p.W * 0.85, p.top - p.H * 0.06); });
  const mapPass = pass(MAP_FRAG, { uExtent: V(EXTENT), uPeaks: V(peakU) }), map2Pass = pass(MAP2_FRAG, { uExtent: V(EXTENT), tH: V(mapH.texture), uL: air.uSunDir, uPeaks: V(peakU), uSlope: V(PEAKS.map((p) => p.H / p.W)) });
  own(mapPass); own(map2Pass); S.tMap.value = map.texture;

  // ---- peaks
  const peaks = new THREE.Group(); peaks.name = 'peaks'; root.add(peaks);
  const bake = own(pass(PEAK_FRAG, { uPass: V(0), uSeed: V(0), uR0: V(0), uZ: V(0), uArms: V(5), uCol: V(3), uN: V(0), uLong: V(1), uW: V(0), uH: V(0), uTurn: V(new THREE.Vector2()), tA: V(null), tB: V(null) }));
  const shadowPass = own(pass(PEAK_SHADOW_FRAG, { tB: V(null), uR: V(0), uN: V(0), uL: air.uSunDir }));
  Object.entries({ volume: volumePass, map: mapPass, map2: map2Pass, peak: bake, peakShadow: shadowPass }).forEach(([k, m]) => { m.name = `storm.${k}`; });
  const passJob = compilePasses(renderer, painter.mesh.geometry, [volumePass, mapPass, map2Pass, bake, shadowPass]);
  const harbourG = buildHarbour(random(5)); await breathe(); const annickG = buildBoat(random(9)), pianoG = buildPiano(random(3)); await breathe();
  await passJob;
  S.tVol.value = volume(quality === 'low' ? 64 : 96, 0); await gpuDone(renderer); S.tRock.value = volume(64, 1); painter.draw(mapPass, mapH); await gpuDone(renderer);
  const grids = new Map(), gridOf = (n) => { if (!grids.has(n)) grids.set(n, own(new THREE.PlaneGeometry(1, 1, n, n))); return grids.get(n); };
  const list = [];
  for (const P of PEAKS) {
    const n = P.near ? Q.map : 512, raw = () => new THREE.WebGLRenderTarget(n, n, { type: THREE.FloatType, format: THREE.RedFormat, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    const A = raw(), B = own(raw()), N = own(target(n, n, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 4 })), sh = own(target(n / 2, n / 2, { type: THREE.UnsignedByteType, format: THREE.RedFormat })), u = bake.uniforms;
    const scale = P.near ? 1 : Math.min(3, P.dist / 700);        // grain and columns of distant peaks a little larger, or they vanish
    u.uSeed.value = P.seed; u.uR0.value = P.R; u.uZ.value = P.Z; u.uArms.value = P.arms; u.uCol.value = 3.4 * scale; u.uN.value = n; u.uLong.value = P.long; u.uW.value = P.W; u.uH.value = P.H; u.uTurn.value.set(Math.cos((P.turn ?? P.seed) * 1.3), Math.sin((P.turn ?? P.seed) * 1.3));
    u.uPass.value = 0; u.tA.value = u.tB.value = null; painter.draw(bake, A); u.uPass.value = 1; u.tA.value = A.texture; painter.draw(bake, B); u.uPass.value = 2; u.tB.value = B.texture; painter.draw(bake, N); A.dispose();
    const m = own(new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: PEAK_VERT, fragmentShader: PEAK_FRAG_SHOW, side: THREE.DoubleSide,
      uniforms: { ...S, tB: V(B.texture), tN: V(N.texture), tShadow: V(sh.texture), uR: V(P.R), uN: V(n), uCell: V(Math.max(1, Math.round(n / (P.near ? Q.grid : Q.grid / 2) / 2))), uZ: V(P.Z), uBase: V(P.top - P.Z), uIce: V(P.ice ?? 0), uScale: V(scale) } }));
    const mesh = new THREE.Mesh(gridOf(P.near ? Q.grid : Q.grid / 2), m); mesh.position.copy(at(P.az, P.dist)); mesh.updateMatrixWorld();
    mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, (P.top - 330) / 2, 0), Math.hypot(P.R * Math.SQRT2, (P.top + 330) / 2) * 1.05); // the grid itself is one metre wide
    peaks.add(mesh); list.push({ sh, P, B, n }); await gpuDone(renderer);
  }
  bake.uniforms.tA.value = bake.uniforms.tB.value = null;

  // ---- deck passes
  const size = new THREE.Vector2(), raw = new THREE.Vector2(), sub = new THREE.Vector2(), full = new THREE.Vector2();
  const cam = { uCam: V(new THREE.Vector3()), uRight: V(new THREE.Vector3()), uUp: V(new THREE.Vector3()), uFwd: V(new THREE.Vector3()), uSize: V(size), uRaw: V(raw), uSub: V(sub) };
  const march = own(pass(MARCH_FRAG, { ...S, ...cam, uFrame: V(0) }, { STEPS: Q.steps, LIGHT: Q.light }));
  const resolve = own(pass(RESOLVE_FRAG, { ...cam, tNew: V(null), tNewDist: V(null), tOld: V(null), tOldDist: V(null), uPrev: V(new THREE.Matrix4()), uTurn: V(new THREE.Vector2(1, 0)), uKeep: V(0) }));
  const show = own(new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: FULL_VERT, fragmentShader: SHOW_FRAG, uniforms: { tDeck: S.tDeck, uSize: V(size) }, depthTest: false, depthWrite: false,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.SrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor }));
  const deck = new THREE.Mesh(painter.mesh.geometry, show); deck.name = 'deck'; deck.frustumCulled = false; deck.renderOrder = -999; root.add(deck);
  const mrt = () => { const t = target(4, 4, { count: 2 }); t.textures[1].format = THREE.RGFormat; return own(t); };
  const fresh = mrt(), hist = [mrt(), mrt()];
  let flip = 0, frame = 0, reset = true;
  const view = new THREE.Matrix4(), lastCam = new THREE.Vector3();

  // ---- wreckage
  const swirl = new THREE.Group(), wreck = new THREE.Group(); wreck.name = 'wreck'; root.add(wreck); wreck.add(swirl); const casters = [];
  const wreckMat = (extra, defines = {}) => own(new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: WRECK_VERT, fragmentShader: WRECK_FRAG, side: THREE.DoubleSide, uniforms: { ...S, uShadowM: V(new THREE.Matrix4()), tDepth: V(null), ...extra }, defines }));
  const solid = (geometry, name, res) => {
    const m = wreckMat({}, { SHADOW: '' }), t = own(new THREE.WebGLRenderTarget(res, res, { depthTexture: new THREE.DepthTexture(res, res, THREE.UnsignedIntType), minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter })); m.uniforms.tDepth.value = t.depthTexture;
    const mesh = new THREE.Mesh(own(geometry), m); mesh.name = name; casters.push({ mesh, t, m }); return mesh;
  };
  const harbour = solid(harbourG, 'harbour', 1024), annick = solid(annickG, 'annick', 512), piano = solid(pianoG, 'piano', 256);
  harbour.position.copy(HARBOUR); harbour.rotation.set(0.13, 0.62 + Math.PI, 0.12); harbour.scale.setScalar(1.25); swirl.add(harbour);
  annick.position.copy(ANNICK); annick.rotation.set(0.30, 0.62, 0.36, 'YXZ'); annick.scale.setScalar(1.75); wreck.add(annick);
  piano.position.copy(PIANO); piano.rotation.set(0.35, 2.2, -0.42); piano.scale.setScalar(1.5); swirl.add(piano);
  scatter();
  /** Loose pieces, strung along the arms of the storm. */
  function scatter() {
    const rnd = random(21), R = (a, b) => a + (b - a) * rnd(), m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(), one = (f) => { const k = new Kit(random(2)); f(k); return own(k.build()); };
    const kinds = [
      [one((k) => k.box(MAT.slate, 0.62, 0.035, 0.36)), 900, 0.8, 1.7], [one((k) => k.box(MAT.wood, 4.2, 0.09, 0.3, ID, 1, 0.05)), 240, 0.4, 1.5], [one((k) => k.lump(MAT.stone, 1.5, 1, 1.1)), 360, 0.2, 1.7],
      [one((k) => { k.rod(MAT.wood, P3(-4, 0, 0), P3(4, 0.2, 0), 0.24, 0.16, 9, 0.8); k.rod(MAT.iron, P3(-3.4, 0, 0), P3(-3.1, 0, 0), 0.27, 0.27, 9); k.rod(MAT.iron, P3(2.6, 0.15, 0), P3(2.9, 0.16, 0), 0.21, 0.21, 9); }), 26, 0.8, 1.6],
      [one((k) => { for (let i = 0; i < 5; i++) { const a = i / 4 * 2.2 - 1.1, b = a + 0.55; if (i < 4) k.rod(MAT.wood, P3(Math.sin(a) * 2.6, -Math.cos(a) * 2.6 + 2.6, 0), P3(Math.sin(b) * 2.6, -Math.cos(b) * 2.6 + 2.6, 0), 0.13, 0.12, 6, 0.8); } }), 22, 0.9, 1.7],
    ];
    const mat = wreckMat({}), streams = [];
    // each stream is one throw of the storm: dense where it left the ground, thinning and climbing as it goes round
    for (let i = 0; i < 22; i++) { let az; do az = i < 6 ? 139 + R(-14, 14) : R(-170, 185); while (Math.abs(az) < 24); streams.push({ az, d: R(185, 300) + (i < 6 ? 45 : 0), y: R(-45, 30), arc: R(12, 34), out: R(-6, 70), rise: R(5, 60) }); }
    for (const [g, n, lo, hi] of kinds) {
      const im = own(new THREE.InstancedMesh(g, mat, n)); im.frustumCulled = false;
      for (let i = 0; i < n; i++) {
        // along a spiral: denser near the harbour, thin ahead, where the course is
        const st = streams[Math.floor(Math.pow(rnd(), 1.3) * streams.length)], u = Math.pow(rnd(), 1.4), w = 2 + u * 16, g = () => (rnd() + rnd() + rnd() - 1.5) * w;
        const az = st.az - u * st.arc, d = st.d + u * st.out + g(), y = st.y + st.rise * u * u + g() * 0.7;
        q.setFromEuler(e.set(R(0, 6.28), -az * DEG + R(-1, 1) * (0.25 + u), R(-0.5, 0.5) + st.rise * 0.004, 'YXZ')); m.compose(at(az, d, y), q, s.setScalar(R(lo, hi))); im.setMatrixAt(i, m);
      }
      swirl.add(im);
    }
  }
  const lightCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 400), depthOnly = own(new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, colorWrite: false }));
  /** One still shadow map per large wreck, redrawn when the light changes. */
  function shadeWrecks() {
    const old = renderer.getRenderTarget(), ac = renderer.autoClear, sh = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false; renderer.autoClear = true;
    for (const { mesh, t, m } of casters) {
      mesh.updateWorldMatrix(true, false); const b = mesh.geometry.boundingSphere, c = b.center.clone().applyMatrix4(mesh.matrixWorld), rad = b.radius * mesh.scale.x;
      Object.assign(lightCam, { left: -rad, right: rad, top: rad, bottom: -rad, near: 1, far: rad * 2 + 2 }); lightCam.updateProjectionMatrix(); lightCam.position.copy(c).addScaledVector(rig.sky.sunDir, rad + 1); lightCam.lookAt(c); lightCam.updateMatrixWorld();
      const sc = new THREE.Scene(), copy = new THREE.Mesh(mesh.geometry, depthOnly); copy.matrixAutoUpdate = false; copy.matrix.copy(mesh.matrixWorld); sc.add(copy);
      renderer.setRenderTarget(t); renderer.render(sc, lightCam); m.uniforms.uShadowM.value.multiplyMatrices(lightCam.projectionMatrix, lightCam.matrixWorldInverse);
    }
    renderer.setRenderTarget(old); renderer.autoClear = ac; renderer.shadowMap.autoUpdate = sh;
  }

  // ---- rain
  const drops = new THREE.InstancedBufferGeometry(); own(drops);
  { drops.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); drops.setIndex([0, 1, 2, 0, 2, 3]); const a = new Float32Array(Q.rain * 4), rnd = random(4); for (let i = 0; i < a.length; i++) a[i] = rnd(); drops.setAttribute('aDrop', new THREE.InstancedBufferAttribute(a, 4)); drops.instanceCount = Q.rain; }
  const rainU = { ...S, uBox: V(new THREE.Vector3(36, 24, 36)), uCamPos: V(new THREE.Vector3()), uFall: V(0), uWake: V(0), uPix: V(0.001) };
  const rain = new THREE.Mesh(drops, own(new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: RAIN_VERT, fragmentShader: RAIN_FRAG, uniforms: rainU, transparent: true, depthWrite: false })));
  rain.name = 'rain'; rain.frustumCulled = false; rain.renderOrder = 5; root.add(rain);

  // ---- lightning
  function patchSky(mesh) {
    const m = mesh.material, line = 'vec4 c = cubic(d); vec3 L = c.rgb;';
    if (!m.fragmentShader.includes(line)) { console.warn('storm: the sky shader has changed, no lightning in the cloud wall'); return; }
    m.fragmentShader = m.fragmentShader.replace(line, SKY_PATCH).replace('void main()', 'uniform vec2 uSpin; uniform vec3 uStrike, uStrikeE;\nvoid main()'); Object.assign(m.uniforms, strike);
  }
  const bolt = makeBolt(own, S); root.add(bolt.mesh);
  const boltLight = new THREE.DirectionalLight(0xffb27a, 0); boltLight.position.copy(at(BOLT.az, 100, 22)); root.add(boltLight, boltLight.target);

  // ---- state
  let k = 0, spin = 0, fall = 0, burst = 0, gone = false;
  const grade = { exposure: 1.25, contrast: 1.22, saturation: 0.86, tint: [0.95, 1, 1.07], bloom: 0.06, vignette: 0.2 };
  const fogColor = new THREE.Color(), oldFog = scene.fog; scene.fog = new THREE.FogExp2(0x000000, 0.0028);
  const tmp = new THREE.Color(), dir = new THREE.Vector3(), keyDir = new THREE.Vector3(); let keyLight = 1, keyExposure = 1;

  /** After every bake: light on the clouds, shadows on the mountains, haze for the course. */
  function relight() {
    const sky = rig.sky; painter.draw(map2Pass, map); rig.sun.intensity *= track(BY_MOOD.key, rig.mood); keyLight = rig.sun.intensity;
    // The course is lit from at least 11 degrees up even while the sun in the sky sits lower: below about 10 the
    // shadow lookup can no longer follow a flat floor (it stripes), and the floor would be too dark to read.
    const low = Math.sin(11 * DEG); keyDir.copy(sky.sunDir); if (keyDir.y < low) { const f = Math.cos(11 * DEG) / Math.hypot(keyDir.x, keyDir.z); keyDir.set(keyDir.x * f, low, keyDir.z * f); }
    for (const g of ['exposure', 'contrast', 'saturation']) grade[g] = track(BY_MOOD[g], rig.mood); keyExposure = grade.exposure; grade.tint[0] = track(BY_MOOD.red, rig.mood); grade.tint[2] = track(BY_MOOD.blue, rig.mood);
    for (const p of list) { const u = shadowPass.uniforms; u.tB.value = p.B.texture; u.uR.value = p.P.R; u.uN.value = p.n; painter.draw(shadowPass, p.sh); }
    shadowPass.uniforms.tB.value = null; shadeWrecks();
    S.uAmbUp.value.set(sky.skyColor.r, sky.skyColor.g, sky.skyColor.b); S.uAmbLow.value.copy(S.uAmbUp.value).multiplyScalar(0.55);
    S.uSkyLod.value = Math.log2(sky.stats.size) - 2.5;
    fogColor.setRGB(0, 0, 0); for (let i = 0; i < 12; i++) { dir.copy(at(i * 30, 1)); fogColor.add(sky.horizonColor(dir, tmp)); } scene.fog.color.copy(fogColor.multiplyScalar(1 / 12));
    reset = true;
  }
  march.name = 'storm.march'; resolve.name = 'storm.resolve';
  const showJob = Promise.all([linear(renderer, () => renderer.compileAsync(root, new THREE.PerspectiveCamera(), scene)), compilePasses(renderer, painter.mesh.geometry, [march, resolve, depthOnly])]);
  const rig = await rigJob; tuneSunShadow(rig.sun, quality, { extent: 36, near: 1, far: 260, radius: 2 }); await showJob;
  // Shaders that write two targets are compiled once more at their first draw. Get that over with now, while nobody waits for a frame.
  painter.draw(march, fresh); resolve.uniforms.tNew.value = fresh.textures[0]; resolve.uniforms.tNewDist.value = fresh.textures[1]; painter.draw(resolve, hist[0]); await gpuDone(renderer);
  relight();
  scene.add(root);

  const right = new THREE.Vector3(), up = new THREE.Vector3(), fwd = new THREE.Vector3();
  function drawDeck(camera, turn) {
    renderer.getDrawingBufferSize(full);
    const w = Math.max(16, Math.round(full.x * Q.deck)), h = Math.max(16, Math.round(full.y * Q.deck));
    if (size.x !== w || size.y !== h) { size.set(w, h); raw.set(w >> 1, h >> 1); fresh.setSize(raw.x, raw.y); hist[0].setSize(w, h); hist[1].setSize(w, h); reset = true; }
    const e = camera.matrixWorld.elements, P = camera.projectionMatrix.elements;
    camera.matrixWorld.extractBasis(right, up, fwd); cam.uCam.value.set(e[12], e[13], e[14]);
    cam.uRight.value.copy(right).multiplyScalar(1 / P[0]); cam.uUp.value.copy(up).multiplyScalar(1 / P[5]); cam.uFwd.value.copy(fwd).negate();
    if (lastCam.distanceToSquared(cam.uCam.value) > 400) reset = true;
    lastCam.copy(cam.uCam.value);
    march.uniforms.uFrame.value = frame = (frame + 1) % 4096; sub.set((frame * 0.754877) % 1 - 0.5, (frame * 0.56984) % 1 - 0.5); painter.draw(march, fresh);
    const a = hist[flip], b = hist[flip ^= 1], u = resolve.uniforms;
    u.tNew.value = fresh.textures[0]; u.tNewDist.value = fresh.textures[1]; u.tOld.value = a.textures[0]; u.tOldDist.value = a.textures[1];
    u.uTurn.value.set(Math.cos(turn), Math.sin(turn)); u.uKeep.value = reset ? 0 : 0.88; painter.draw(resolve, b);
    u.uPrev.value.multiplyMatrices(camera.projectionMatrix, view.copy(camera.matrixWorld).invert()); reset = false;
    S.tDeck.value = b.textures[0]; S.tDeckDist.value = b.textures[1];
  }

  return {
    root, sun: rig.sun, rig, grade, parts: { deck, peaks, wreck, rain, bolt: bolt.mesh },
    get mood() { return rig.mood; },
    async setMood(m) { skyFor(m); await rig.setMood(m); if (!gone) relight(); },
    wake(x) { k = x; },
    flash(x = 1) { burst = Math.max(burst, x); },
    update(dt, t, camera, focus) {
      const turn = 0.012 * k * dt; spin += turn; fall += k * dt * 11; S.uSpin.value.set(Math.cos(spin), Math.sin(spin));
      burst = Math.max(0, burst - dt * 2.2);      // in a flash the cloud wall flares more than what it lights
      const lit = burst * (0.7 + 0.3 * Math.sin(t * 90)), glow = 1 + lit * 8, near = 1 + lit * 5; strike.uStrikeE.value.set(1.0, 0.56, 0.27).multiplyScalar(0.95 * glow);
      S.uBoltE.value.set(1.0, 0.56, 0.27).multiplyScalar(0.9 * near); bolt.power.value = 9 * glow; boltLight.intensity = 0.16 * near;
      followSun(rig.sun, focus, keyDir, 130);
      rig.sun.intensity = keyLight * (1 + 0.5 * k); grade.exposure = keyExposure * (1 + 0.3 * k);      // waking, the light grows
      const P = camera.matrixWorld.elements; rainU.uCamPos.value.set(P[12], P[13], P[14]); rainU.uFall.value = fall; rainU.uWake.value = k; rainU.uPix.value = 2 / (camera.projectionMatrix.elements[5] * renderer.getDrawingBufferSize(full).y);
      swirl.rotation.y = -spin * 1.6;
      drawDeck(camera, turn);
    },
    dispose() {
      gone = true; scene.remove(root); scene.fog = oldFog; rig.dispose(); for (const x of junk) x.dispose();
    },
  };
}
export { create };
