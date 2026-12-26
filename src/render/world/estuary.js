// The drowned coast of "The Calm". A windless sea 70 m below the course, sea stacks, chalk headlands, tidal flats,
// Sallow Light, and the pieces of pier and causeway that the gale was carrying when it stopped.
//
//   const world = await create(renderer, scene, { quality, mood, onProgress });
//   world.update(dt, t, camera, focus)   before the scene is drawn: also draws the mirror picture for the sea
//   world.wake(k)                        0 = glass, 1 = the wind is back
//
// HOW IT IS MADE
//   Rock and broken masonry are distance fields: evaluated on the GPU, read back, meshed here (surface nets), with
//   occlusion and "how high must the sun stand to reach this point" stored per vertex. So one mesh serves all moods.
//   The sea is one disc. Swell, rings, shallows, sand flats and mist are worked out per pixel; stacks and wreckage are
//   mirrored by a second, half-size drawing of the scenery (`mirror`), the sky by the sky cube.
//   Everything is lit in the unit system of sky.js: radiance = albedo * (irr(n) + sunColor * NdotL / PI).
//
// SPACE: metres, sea level at SEA. Compass azimuth, 0 = -Z, 90 = +X. The game stays within about 100 m of the origin.
import * as THREE from 'three';
import { createSkyRig, NOISE_GLSL, AERIAL_GLSL } from './sky.js';
import { gpuDone, reflections } from './gpu.js';
import { installSoftShadows, tuneSunShadow, followSun } from '../post/shadows.js';

const SEA = -70, SUN_AZIMUTH = 38, DEG = Math.PI / 180;
const QUALITY = {
  low: { voxel: 1.7, tex: 1024, coast: 1024, mirror: 0.35, samples: 0, spray: 0.4, bits: 0.4, env: 128 },
  medium: { voxel: 1.3, tex: 1024, coast: 1024, mirror: 0.5, samples: 0, spray: 0.7, bits: 0.7, env: 256 },
  high: { voxel: 1, tex: 2048, coast: 2048, mirror: 0.5, samples: 4, spray: 1, bits: 1, env: 256 },
  ultra: { voxel: 0.85, tex: 2048, coast: 2048, mirror: 0.75, samples: 4, spray: 1.3, bits: 1.2, env: 256 },
};

// ---------------------------------------------------------------- the coast

// Each landform is a heap of leaning columns [x, z, rx, rz, turn, top] with tunnels cut out [x, y, z, dir, half length, rx, ry].
// Heights are above the sea. The eye is about 73 m up, so only what is taller than that breaks the horizon.
const LAND = [
  { id: 'point', voxel: 1.25, pale: 0.55, tilt: [0.03, 0.05], box: [18, -5, -416, 202, 60, -284],
    cols: [[88, -342, 40, 25, -14, 46], [140, -368, 52, 30, 24, 43], [44, -326, 15, 9, 20, 17], [30, -318, 7, 6, 0, 6]], cuts: [[58, 5, -338, 100, 16, 5, 10]] },
  { id: 'neck', voxel: 2.4, pale: 0.6, tilt: [0.02, 0.06], box: [104, -5, -640, 548, 84, -340],
    cols: [[215, -420, 84, 42, 34, 45], [320, -486, 96, 60, 28, 54], [440, -540, 90, 80, 10, 66]], cuts: [] },
  { id: 'stacks', voxel: 1.05, pale: 0.85, tilt: [-0.05, 0.03], box: [-226, -5, -276, -96, 104, -170],
    cols: [[-150, -208, 19, 15, 25, 90], [-188, -238, 13, 10, -30, 63], [-121, -222, 10, 12, 10, 58], [-206, -205, 8, 6, 40, 21], [-112, -190, 7, 5, 70, 9]],
    cuts: [[-132, 14, -214, 20, 26, 8, 25]] },
  { id: 'arch', voxel: 1.15, pale: 1, tilt: [0.03, 0.06], box: [262, -5, -196, 366, 104, -32],
    cols: [[303, -150, 13, 12, 0, 66], [313, -112, 13, 40, -6, 76], [330, -62, 26, 40, -10, 86], [288, -174, 6, 5, 0, 13]], cuts: [[307, 4, -121, 70, 40, 14, 47]] },
  { id: 'cliff', voxel: 2.3, pale: 1, tilt: [0.05, 0.05], box: [286, -5, -120, 700, 140, 330],
    cols: [[366, -26, 48, 50, 0, 90], [430, 52, 60, 70, 20, 104], [470, 150, 50, 60, 0, 74], [560, 210, 100, 105, 30, 108]], cuts: [] },
  { id: 'needle', voxel: 1.25, pale: 0.7, tilt: [0.04, 0.04], box: [58, -5, 256, 178, 76, 366],
    cols: [[118, 316, 12, 9, 40, 61], [142, 330, 17, 11, -20, 15], [92, 298, 13, 7, 30, 8], [74, 330, 6, 5, 0, 5]], cuts: [] },
  { id: 'skerry', voxel: 1.0, pale: 0.35, tilt: [-0.1, 0.06], box: [-250, -5, -124, -172, 38, -50],
    cols: [[-214, -92, 17, 12, 30, 27], [-200, -76, 10, 8, 10, 13], [-229, -104, 8, 6, 60, 15], [-190, -66, 6, 4, 20, 5]], cuts: [] },
];

/** Distance field of a landform. Shared by the mesher and by the depth map of the sea. */
const LAND_GLSL = /* glsl */`
uniform vec4 uColA[8], uColB[8], uCutA[4], uCutB[4]; uniform ivec2 uCount; uniform vec4 uForm;   // tilt x, tilt z, seed, voxel
float smin(float a, float b, float k) { float h = max(k - abs(a - b), 0.0) / k; return min(a, b) - h * h * k * 0.25; }
float smax(float a, float b, float k) { return -smin(-a, -b, k); }
/** Beds of rock: each has its own hardness, so each stands forward or back by its own amount. */
float bed(float y, float seed) { float i = floor(y), f = y - i; return mix(hash11(i + seed), hash11(i + 1.0 + seed), smoothstep(0.80, 1.0, f)); }
/** Rock splits along joints: value noise with flat cells and steep walls. */
float blocks(vec3 p) {
  vec3 i = floor(p), f = smoothstep(0.72, 1.0, p - i);
  return mix(mix(mix(hash13(i), hash13(i + vec3(1, 0, 0)), f.x), mix(hash13(i + vec3(0, 1, 0)), hash13(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(hash13(i + vec3(0, 0, 1)), hash13(i + vec3(1, 0, 1)), f.x), mix(hash13(i + vec3(0, 1, 1)), hash13(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float land(vec3 p) {
  vec3 s = p + uForm.z;
  float big = fbm(vec3(s.xz / 44.0, s.y / 210.0), 3) - 0.5;
  float gully = abs(gradNoise(vec3(s.xz / 19.0, s.y / 90.0)) - 0.5) * 2.0, gully2 = abs(gradNoise(vec3(s.xz / 6.3, s.y / 34.0)) - 0.5) * 2.0;
  float lump = fbm(s / vec3(17.0, 12.0, 17.0), 3) - 0.5;
  float y = p.y + dot(p.xz, uForm.xy) + 3.0 * (gradNoise(s / 60.0) - 0.5);
  float beds = bed(y / 7.4, 3.0) * 2.2 + bed(y / 2.6, 31.0) * 1.1 - 1.6;
  vec3 j = vec3(0.86 * s.x + 0.5 * s.z, y, 0.86 * s.z - 0.5 * s.x) + (vec3(gradNoise(s / 23.0), 0.5, gradNoise(s / 23.0 + 7.0)) - 0.5) * 5.0;
  float out_ = big * 15.0 + smoothstep(0.0, 0.30, gully) * 3.6 - 2.8 + smoothstep(0.0, 0.5, gully2) * 1.2 - 0.8 + lump * 1.6 + beds
    + (blocks(j / vec3(11.0, 23.0, 11.0)) - 0.5) * 5.2 + (blocks(j / vec3(4.3, 7.4, 4.3) + 9.0) - 0.5) * 2.6;
  out_ -= 2.6 * exp(-pow((p.y - 1.2) / 2.0, 2.0));                          // the sea undercuts what it reaches
  float hills = (fbm(s.xz / 34.0, 3) - 0.5) * 2.0, bay = (gradNoise(vec3(s.xz / 74.0, s.y / 400.0)) - 0.5) * 44.0, f = 1e5;
  for (int i = 0; i < uCount.x; i++) {
    vec4 a = uColA[i], b = uColB[i]; vec2 l = p.xz - a.xy; l = vec2(b.x * l.x + b.y * l.y, -b.y * l.x + b.x * l.y);
    float k0 = length(l / a.zw), k1 = length(l / (a.zw * a.zw)), size = min(1.0, min(a.z, a.w) / 16.0);
    float d = k0 < 1e-3 ? -min(a.z, a.w) : k0 * (k0 - 1.0) / k1;
    d += 0.085 * max(p.y, 0.0) - 1.1 * max(-p.y, 0.0) - 6.0 * exp(-max(p.y, 0.0) / 4.5) * (1.0 - gully2) * size;   // rubble at the foot
    d -= out_ * mix(0.4, 1.0, size) + bay * smoothstep(28.0, 60.0, min(a.z, a.w));   // long cliffs swing in and out
    float roof = b.z * (1.0 + 0.10 * hills) - dot(l, uForm.xy) * 1.6 - pow(clamp(k0, 0.0, 1.3), 5.0) * min(7.0, b.z * 0.2) + lump * 4.0;
    f = smin(f, smax(d, p.y - roof, 2.2), 5.0);
  }
  for (int i = 0; i < uCount.y; i++) {
    vec4 a = uCutA[i], b = uCutB[i]; vec3 q = p - a.xyz; vec2 dir = vec2(sin(b.x), -cos(b.x));
    float along = dot(q.xz, dir), side = dot(q.xz, vec2(dir.y, -dir.x)); vec2 e = vec2(side, q.y) / b.zw; float k = length(e);
    float c = max(k * (k - 1.0) / max(length(e / b.zw), 1e-4), abs(along) - b.y) + out_ * 0.35;
    f = smax(f, -c, 2.5);
  }
  return f;
}
`;

// ---------------------------------------------------------------- GLSL for everything that is lit

const COMMON = /* glsl */`
#define SEA ${SEA.toFixed(1)}
#define PI 3.14159265359
${AERIAL_GLSL}
uniform vec3 uSH[9];          // light from sky and sea on a matt surface, divided by PI
uniform float uT, uWake;
uniform vec2 uSunLevel;       // height of the key light on the scale of the baked horizon; 1 while its disc is up
uniform sampler2D uNoiseT;    // r: fbm, g: finer fbm, b: ridges, a: grain. All tile
uniform vec4 uMist;           // optical density per metre, thickness, how much of the sea it covers, glow towards the light
vec3 irr(vec3 n) {
  return max(uSH[0] + uSH[1] * n.y + uSH[2] * n.z + uSH[3] * n.x + uSH[4] * n.x * n.y + uSH[5] * n.y * n.z
    + uSH[6] * (3.0 * n.z * n.z - 1.0) + uSH[7] * n.x * n.z + uSH[8] * (n.x * n.x - n.y * n.y), vec3(0.0));
}
float mistSheet(vec2 p) {
  p += vec2(0.8, 0.35) * uT * (0.12 + 5.0 * uWake);
  float a = textureLod(uNoiseT, p * vec2(1.0, 1.9) / 2900.0, 0.0).r, b = textureLod(uNoiseT, p * vec2(1.0, 1.7) / 760.0 + 0.37, 0.0).r;
  return smoothstep(uMist.z, uMist.z + 0.26, a * 0.68 + b * 0.32) * (1.0 - 0.6 * uWake);
}
/** Haze, and the mist that lies on the water in sheets. Follows the ray through the layer; no geometry, no sorting. */
vec3 air(vec3 c, vec3 wp, vec3 cam) {
  vec3 d = wp - cam; float L = length(d); d /= L;
  float hc = abs(cam.y - SEA), hp = max(abs(wp.y - SEA), 0.05), H = uMist.y, dh = hc - hp;
  float col = abs(dh) > 0.5 ? H * (exp(-hp / H) - exp(-hc / H)) / dh : exp(-hp / H);
  // where the ray crosses the upper and the lower half of the layer
  float slope = L / max(abs(dh), 1.0); vec2 back = -d.xz * slope;
  float m = 0.5 * (mistSheet(wp.xz + back * min(2.0, H * 0.25)) + mistSheet(wp.xz + back * H * 0.9));
  float a = 1.0 - exp(-uMist.x * col * L * m);
  vec3 sky = hazeColor(normalize(vec3(d.x, 0.16, d.z)));
  vec3 mist = mix(irr(vec3(0.0, 1.0, 0.0)), sky, 0.55) + uSunColor * uMist.w * pow(max(dot(d, uSunDir), 0.0), 6.0);
  return aerial(mix(c, mist, a), wp, cam);
}
/** Sun on a scenery vertex: aux = the height the sun must reach, on the scale of uSunLevel. */
float sunReach(float h) { return smoothstep(h - 0.05, h + 0.07, uSunLevel.x); }
`;

const VERT_ROCK = /* glsl */`
attribute vec4 aux; varying vec3 vP, vN; varying vec4 vAux;
void main() { vec4 w = modelMatrix * vec4(position, 1.0); vP = w.xyz; vN = normal; vAux = aux; gl_Position = projectionMatrix * viewMatrix * w; }`;

const FRAG_ROCK = /* glsl */`
varying vec3 vP, vN; varying vec4 vAux;
${COMMON}
uniform sampler2D uCliffA, uCliffB, uCliffD; uniform vec3 uKind;   // paleness, seed, height
void main() {
#ifdef MIRROR
  if (vP.y < SEA) discard;
#endif
  vec3 V = normalize(cameraPosition - vP), N = normalize(vN), G = N; float h = vP.y - SEA;
  vec4 n1 = texture2D(uNoiseT, vP.xz / 190.0 + uKind.y), n2 = texture2D(uNoiseT, vec2(vP.x + vP.z, vP.y * 0.8) / 47.0 + uKind.y);
  // upright rock: two flat projections that share the bedding planes, bent a little so they do not look ruled
  vec2 w = abs(N.xz); w /= max(w.x, w.y) + 1e-4; w *= w; w *= w; w *= w * w; w /= w.x + w.y + 1e-4;   // narrow seam: a pattern seen edge-on turns into contour lines
  float y = vP.y + (texture2D(uNoiseT, vP.xz / 900.0).r - 0.5) * 9.0 + (n1.r - 0.5) * 2.0 + (vP.x * 0.03 + vP.z * 0.045);
  vec2 ux = vec2(vP.z, y) / 36.0 + uKind.y, uz = vec2(vP.x, y) / 36.0 + uKind.y * 1.7;
  vec4 A = texture2D(uCliffA, ux) * w.x + texture2D(uCliffA, uz) * w.y;
  vec4 Bx = texture2D(uCliffB, ux), Bz = texture2D(uCliffB, uz), B = Bx * w.x + Bz * w.y;
  vec2 sx = Bx.xy * 2.0 - 1.0, sz = Bz.xy * 2.0 - 1.0;
#ifndef MIRROR
  vec4 Dx = texture2D(uCliffD, ux * 4.7), Dz = texture2D(uCliffD, uz * 4.7);
  sx += (Dx.xy * 2.0 - 1.0) * 0.8; sz += (Dz.xy * 2.0 - 1.0) * 0.8; float fine = Dx.z * w.x + Dz.z * w.y; B.z *= mix(0.45, 1.0, fine);
#endif
  vec3 rock = A.rgb * A.rgb;
#ifndef MIRROR
  rock *= mix(0.68, 1.12, fine);
#endif
  float up = smoothstep(0.52, 0.80, G.y);
  N = normalize(N + (vec3(0.0, sx.y, sx.x) * w.x + vec3(sz.x, sz.y, 0.0) * w.y) * 1.15 * (1.0 - up * 0.75));
  rock *= mix(vec3(0.45, 0.43, 0.40), vec3(1.38, 1.40, 1.42), uKind.x) * mix(0.62, 1.22, n1.g) * mix(vec3(1.0, 0.93, 0.82), vec3(0.95, 1.0, 1.04), n2.r);
  // rain carries soil and algae down from the top, and birds have favourite ledges
  float drip = texture2D(uNoiseT, vec2((vP.x * w.y + vP.z * w.x) / 21.0, vP.y / 310.0) + uKind.y).g;
  rock *= mix(vec3(1.0), vec3(0.40, 0.39, 0.33), smoothstep(0.50, 0.72, drip) * (1.0 - up) * mix(0.75, 0.45, uKind.x));
  float bird = smoothstep(0.54, 0.70, 1.0 - drip + (n2.b - 0.5) * 0.3) * smoothstep(0.35, 0.7, n1.a * 0.4 + n1.r * 0.7) * smoothstep(14.0, 34.0, h);
  rock = mix(rock, vec3(0.62, 0.61, 0.56), bird * 0.55 * (1.0 - uKind.x * 0.6));
  // yellow and grey lichen above the spray
  rock = mix(rock, rock * vec3(1.05, 0.86, 0.45), smoothstep(0.55, 0.75, n2.g) * smoothstep(5.0, 9.0, h) * (1.0 - smoothstep(14.0, 26.0, h)) * 0.6);
  // the tide: black weed, then a pale line of barnacles, then rock that is only damp
  float tide = h + (n2.r - 0.5) * 2.4 + (n2.a - 0.5) * 0.8;
  float weed = 1.0 - smoothstep(2.4, 3.3, tide), barn = smoothstep(2.6, 3.3, tide) * (1.0 - smoothstep(4.0, 5.0, tide)), damp = 1.0 - smoothstep(4.2, 7.5, tide);
  rock *= mix(1.0, 0.50, damp); rock = mix(rock, vec3(0.17, 0.16, 0.135), barn * 0.5);
  rock = mix(rock, mix(vec3(0.030, 0.031, 0.018), vec3(0.075, 0.064, 0.026), smoothstep(0.3, 0.7, n2.g)) * mix(0.6, 1.2, B.z), weed * 0.93);
  // winter turf where soil can lie
  float soil = smoothstep(0.60, 0.80, G.y + (n2.r - 0.5) * 0.35 + (n1.g - 0.5) * 0.2) * smoothstep(9.0, 17.0, h + n1.r * 6.0);
  vec4 g = texture2D(uNoiseT, vP.xz / 9.0);
  vec3 turf = mix(vec3(0.058, 0.066, 0.022), vec3(0.150, 0.125, 0.058), smoothstep(0.3, 0.7, n1.r * 0.5 + n2.g * 0.3 + g.r * 0.25)) * mix(0.62, 1.35, g.g);
  soil *= mix(0.25, 1.0, smoothstep(0.45, 0.8, h / uKind.z));
  float lip = soil * (1.0 - smoothstep(0.72, 0.90, G.y));                     // bare earth along the edge
  turf = mix(turf, vec3(0.085, 0.060, 0.038), lip * 0.7);
  rock = mix(rock, turf, soil);
  N = normalize(mix(N, normalize(G + vec3(g.r - 0.5, 0.0, g.b - 0.5) * 0.5), soil));
  float ao = vAux.x * vAux.x * mix(mix(0.35, 1.0, B.z), 1.0, soil);
  float nl = max(dot(N, uSunDir), 0.0) * sunReach(vAux.y) * mix(1.0, B.z, 0.4);
  vec3 sun = uSunColor / PI, c = rock * (irr(N) * ao + sun * nl);
  c += rock * rock * irr(normalize(vec3(N.x, 0.3, N.z))) * (1.0 - ao) * 0.35;  // light that has been round the corner once already
  float wet = max(weed, damp * 0.55) * (1.0 - soil), f = 0.03 + 0.5 * pow(1.0 - max(dot(N, V), 0.0), 5.0);
  c += wet * f * ao * hazeColor(reflect(-V, N)) + wet * sun * nl * pow(max(dot(N, normalize(V + uSunDir)), 0.0), 60.0) * 0.9;
  gl_FragColor = vec4(air(c, vP, cameraPosition), 1.0);
}`;

const FRAG_SEA = /* glsl */`
varying vec3 vP;
${COMMON}
uniform samplerCube uSkyCube; uniform sampler2D uMirrorT, uCoast, uRipple; uniform mat4 uMirrorM; uniform vec4 uRing[6]; uniform vec3 uCoastBox; uniform float uUseMirror; uniform vec4 uFoam;
void main() {
  vec3 wp = vP, V = cameraPosition - wp; float dist = length(V); V /= dist;
  vec4 co = texture2D(uCoast, (wp.xz - uCoastBox.xy) / uCoastBox.z);           // distance to rock, height of the sand, both in metres
  float far_ = 1.0 - smoothstep(900.0, 6000.0, dist);
  // a long swell that is almost gone
  vec2 s = 0.0026 * vec2(1.0, 0.35) * sin(dot(wp.xz, vec2(0.0510, 0.0180)) - uT * 0.32) + 0.0017 * vec2(0.4, 1.0) * sin(dot(wp.xz, vec2(0.0190, 0.0730)) + uT * 0.29)
         + 0.0012 * vec2(-0.8, 0.6) * sin(dot(wp.xz, vec2(-0.1210, 0.0900)) + uT * 0.41);
  s *= far_;
  for (int i = 0; i < 6; i++) {                                                 // something dripped
    vec2 q = wp.xz - uRing[i].xy; float d = length(q), r = uRing[i].z, e = (d - r) / (1.1 + r * 0.05);
    s += q / max(d, 0.1) * sin(e * 2.6) * exp(-e * e) * uRing[i].w;
  }
  // cat's-paws: the first wind roughens patches, not the whole sea
  vec2 drift = vec2(0.92, 0.39) * uT;
  float paw = texture2D(uNoiseT, (wp.xz - drift * 6.0) / 1500.0).r * 0.60 + texture2D(uNoiseT, (wp.xz - drift * 4.0) / vec2(390.0, 610.0)).r * 0.40;
  float wind = uWake * smoothstep(0.70 - 0.50 * uWake, 0.95 - 0.45 * uWake, paw);
  vec4 r1 = texture2D(uRipple, (wp.xz - drift * 1.9) / 23.0), r2 = texture2D(uRipple, (wp.zx + drift.yx * 1.1) / 61.0 + 0.4);
  vec2 rs = (r1.xy + r2.yx - 1.0) * 2.0;
  float amp = 0.0016 + 0.17 * wind, var = amp * amp * max(r1.z + r2.z - dot(r1.xy * 2.0 - 1.0, r1.xy * 2.0 - 1.0) - dot(r2.xy * 2.0 - 1.0, r2.xy * 2.0 - 1.0), 0.0) + 1e-6;
  s += rs * amp;
  float sand = co.g, water = 1.0 - smoothstep(-0.02, 0.03, sand);
  vec4 g2 = texture2D(uNoiseT, wp.xz / 173.0), g3 = texture2D(uNoiseT, wp.xz / vec2(61.0, 83.0));
  float dried = sand + (g2.r - 0.5) * 0.55 + (g3.g - 0.5) * 0.35, film = max(1.0 - smoothstep(0.04, 0.34, dried), smoothstep(0.585, 0.615, g3.r) * (1.0 - smoothstep(0.55, 0.95, sand)));   // water the tide left behind
  s *= mix(0.4, 1.0, water);
  vec3 N = normalize(vec3(-s.x, 1.0, -s.y)); float nv = max(dot(N, V), 0.003), rough = sqrt(var);
  vec3 R = reflect(-V, N), R0 = vec3(-V.x, V.y, -V.z); R.y = abs(R.y) + rough * 0.9 + 0.001; R = normalize(R);
  vec3 sky = textureLod(uSkyCube, R, max(0.0, log2(1.0 + rough * 700.0))).rgb;
  if (uUseMirror > 0.5) {
    vec4 q = uMirrorM * vec4(wp + (R - R0) * min(140.0, dist * 0.6), 1.0);
    vec4 m = textureLod(uMirrorT, q.xy / q.w, clamp(log2(1.0 + rough * 260.0), 0.0, 5.0));
    sky = sky * (1.0 - m.a) + m.rgb;
  }
  float F = 0.02 + 0.98 * pow(1.0 - nv, 5.0); F = mix(F, F / (1.0 + 14.0 * rough), 0.8);
  // light that has been in the water: green and murky near sand, blue-black out in the channel
  vec3 E = irr(vec3(0.0, 1.0, 0.0)) + uSunColor / PI * max(uSunDir.y, 0.0) * 0.9;
  float depth = max(0.0, min(-sand, 0.25 + max(co.r, 0.0) * 0.55)) / max(0.62, sqrt(1.0 - (1.0 - nv * nv) * 0.56));
  float bedTone = texture2D(uNoiseT, wp.xz / 37.0).g, murk = exp(-max(-sand, 0.0) * 0.10);
  vec3 bed = mix(vec3(0.052, 0.050, 0.030), vec3(0.115, 0.098, 0.068), clamp(smoothstep(3.0, 16.0, co.r) + (bedTone - 0.5), 0.0, 1.0)) * mix(0.6, 1.3, bedTone);
  vec3 deep = mix(vec3(0.0050, 0.0205, 0.0265), vec3(0.030, 0.052, 0.040), murk);
  vec3 body = mix(deep, bed, exp(-depth * vec3(0.52, 0.17, 0.20)));
  vec3 c = mix(body * E, sky, F);
  // sand flats: a thin sheet of water lies on the low parts and mirrors like the sea, the high parts have drained and dulled
  if (sand > -0.03) {
    vec3 alb = mix(vec3(0.105, 0.090, 0.066), vec3(0.330, 0.285, 0.215), smoothstep(0.15, 1.05, dried)) * mix(0.90, 1.08, g3.b);
    alb *= mix(1.0, 0.80, smoothstep(0.55, 0.75, g2.b) * (1.0 - smoothstep(0.6, 1.0, sand)));    // where the last water ran off
    alb = mix(alb, vec3(0.075, 0.082, 0.040), smoothstep(0.56, 0.68, g2.g) * smoothstep(0.3, 0.7, g3.g) * 0.6);          // green weed
    vec3 Ns = normalize(vec3((r1.x - 0.5) * 0.30 + (g3.r - 0.5) * 0.2, 1.0, (r1.y - 0.5) * 0.30 + (g3.g - 0.5) * 0.2));
    vec3 dry = alb * (irr(Ns) + uSunColor / PI * max(dot(Ns, uSunDir), 0.0));
    float Fs = F * mix(0.10, 1.0, film);
    c = mix(c, mix(dry * mix(1.0, 0.72, film), sky, Fs), 1.0 - water);
  }
  // lather round the frozen wave, thinning to threads
  vec2 lq = (wp.xz - uFoam.xy) / uFoam.zw; float lather = 1.0 - smoothstep(0.35, 1.0, length(lq) + (g3.r - 0.5) * 0.8);
  if (lather > 0.0) {
    vec4 f1 = texture2D(uNoiseT, wp.xz / vec2(17.0, 29.0)), f2 = texture2D(uNoiseT, wp.xz / 7.0);
    float net = 1.0 - smoothstep(0.02, 0.05 + 0.20 * lather * lather, abs(f1.g - 0.5 + (f2.r - 0.5) * 0.35)); c = mix(c, vec3(0.78, 0.80, 0.80) * E, net * lather * 0.85);
  }
  // the disc of the sun, drawn out by the swell and broken up by the wind
  vec3 Hv = normalize(V + uSunDir); float nh = max(dot(N, Hv), 0.0), a2 = clamp(var * 1.6 + 1.2e-5, 1e-5, 0.2), t = nh * nh * (a2 - 1.0) + 1.0;
  float glint = min(a2 / (PI * t * t), 900.0) * (0.02 + 0.98 * pow(1.0 - max(dot(V, Hv), 0.0), 5.0)) / (4.0 * max(nv, 0.05));
  float grain = texture2D(uNoiseT, wp.xz / 3.1 + drift * 0.21).a;
  c += uSunColor * uSunLevel.y * min(glint * mix(1.0, grain * grain * 3.2, smoothstep(0.0, 0.08, rough)), 14.0) * mix(film, 1.0, water);
  gl_FragColor = vec4(air(c, wp, cameraPosition), 1.0);
}`;

const VERT_SEA = /* glsl */`
varying vec3 vP;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0); vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w;
  if (dot(position.xz, position.xz) > 4.0e7) gl_Position.z = gl_Position.w * 0.999999;   // the horizon lies beyond the far plane
}`;

// Built things: lighthouse, piers, wreckage. aux = occlusion, sun height as on rock, surface, seed.
const KIND = { plain: 0, masonry: 51, timber: 102, slate: 153, glass: 204, lamp: 255 };
const VERT_OBJ = /* glsl */`
attribute vec4 aux; attribute vec3 tint; varying vec3 vP, vN, vL, vLN, vC; varying vec4 vAux; varying vec2 vUv;
void main() {
  vec4 l = vec4(position, 1.0); vec3 n = normal; vL = position; vLN = normal; vUv = uv; vC = tint * tint; vAux = aux;
#ifdef USE_INSTANCING
  l = instanceMatrix * l; n = normalize(mat3(instanceMatrix) * n); vL = position * length(instanceMatrix[0].xyz); vAux.w = fract(aux.w + float(gl_InstanceID) * 0.37);
#endif
  vec4 w = modelMatrix * l; vP = w.xyz; vN = n; gl_Position = projectionMatrix * viewMatrix * w;
}`;
const FRAG_OBJ = /* glsl */`
varying vec3 vP, vN, vL, vLN, vC; varying vec4 vAux; varying vec2 vUv;
${COMMON}
uniform sampler2D uWallA, uWallB; uniform float uLamp;
void main() {
#ifdef MIRROR
  if (vP.y < SEA) discard;
#endif
  vec3 V = normalize(cameraPosition - vP), N = normalize(vN), G = N, c = vC; float k = vAux.z * 5.0, ao = vAux.x * vAux.x, rough = 1.0, h = vP.y - SEA;
  if (k > 4.5) { gl_FragColor = vec4(air(c * uLamp, vP, cameraPosition), 1.0); return; }
  // any two vectors along the surface do, as long as the pattern agrees with them
#ifdef SCULPT
  vec3 lw = abs(vLN); lw = lw * lw * lw; lw /= lw.x + lw.y + lw.z;
  vec2 a = vL.zy / 8.0 + vAux.w, b = vL.xy / 8.0 + vAux.w, d = vL.xz / 8.0 + vAux.w;
  vec4 A = texture2D(uWallA, a) * lw.x + texture2D(uWallA, b) * lw.z + texture2D(uWallA, d) * lw.y, Ba = texture2D(uWallB, a), Bb = texture2D(uWallB, b), Bd = texture2D(uWallB, d);
  vec3 bump = vec3(0.0, Ba.y - 0.5, Ba.x - 0.5) * lw.x + vec3(Bb.xy - 0.5, 0.0) * lw.z + vec3(Bd.x - 0.5, 0.0, Bd.y - 0.5) * lw.y; float cav = Ba.z * lw.x + Bb.z * lw.z + Bd.z * lw.y;
  c *= A.rgb * A.rgb * 2.6; N = normalize(N + bump * 1.7); ao *= mix(0.6, 1.0, cav);
#else
  vec4 n = texture2D(uNoiseT, vUv / 7.0 + vAux.w);
  if (k > 0.5 && k < 1.5) {
    vec2 q = vUv / 8.0 + vAux.w; vec4 A = texture2D(uWallA, q), B = texture2D(uWallB, q); c *= A.rgb * A.rgb * 2.6; ao *= mix(0.65, 1.0, B.z);
    vec3 T = normalize(cross(vec3(0.0, 1.0, 0.0), N) + vec3(1e-4, 0.0, 0.0)); N = normalize(N + (T * (B.x - 0.5) + cross(N, T) * (B.y - 0.5)) * 1.2);
  } else if (k > 1.5 && k < 2.5) {
    vec4 g = texture2D(uNoiseT, vec2(vUv.x / 9.0, vUv.y / 0.9) + vAux.w); c *= mix(0.45, 1.35, g.r) * mix(0.75, 1.15, n.g);
  } else if (k > 2.5 && k < 3.5) {
    vec2 q = vUv / vec2(0.35, 0.24); q.x += 0.5 * mod(floor(q.y), 2.0); vec2 f = fract(q); float s = texture2D(uNoiseT, (floor(q) + 0.5) / 64.0).a;
    c *= mix(0.65, 1.3, s) * mix(0.5, 1.0, smoothstep(0.0, 0.2, f.y)) * mix(0.8, 1.1, n.r); rough = 0.45;
  } else if (k > 3.5) rough = 0.05;
#endif
  vec4 m = texture2D(uNoiseT, vP.xz / 31.0 + vP.y / 43.0), run = texture2D(uNoiseT, vec2((vP.x + vP.z) / 11.0, vP.y / 90.0));
  if (k < 3.5) {
    c *= mix(0.78, 1.14, m.r) * mix(vec3(1.0), vec3(0.50, 0.50, 0.44), smoothstep(0.52, 0.72, run.g) * (1.0 - abs(G.y)) * 0.8);
    c = mix(c, c * vec3(0.30, 0.31, 0.20), (1.0 - smoothstep(2.0, 4.5, h + m.g * 2.0)) * 0.85);       // weed as high as the tide came
  }
  float nl = max(dot(N, uSunDir), 0.0) * sunReach(vAux.y); vec3 sun = uSunColor / PI;
  vec3 o = c * (irr(N) * ao + sun * nl);
  float F = 0.04 + 0.96 * pow(1.0 - max(dot(N, V), 0.0), 5.0); if (rough < 0.9) o += (1.0 - rough) * F * ao * hazeColor(reflect(-V, N));
  gl_FragColor = vec4(air(o, vP, cameraPosition), 1.0);
}`;

/** The light over the sea: a cone of lit haze, brightest seen almost along it. */
const VERT_BEAM = /* glsl */`
uniform float uAngle; varying vec3 vP, vN; varying float vS;
void main() { float c = cos(uAngle), s = sin(uAngle); mat3 R = mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c);
  vec4 w = modelMatrix * vec4(R * position, 1.0); vP = w.xyz; vN = R * normal; vS = uv.y; gl_Position = projectionMatrix * viewMatrix * w; }`;
const FRAG_BEAM = /* glsl */`
varying vec3 vP, vN; varying float vS; uniform float uBeam;
${COMMON}
void main() {
  vec3 V = normalize(cameraPosition - vP); float side = min(1.0, abs(dot(normalize(vN), V)));
  float glow = pow(side, 1.8) * pow(clamp(1.0 - vS, 0.0, 1.0), 5.0) * smoothstep(0.0, 0.006, vS) / (0.22 + vS * 5.0);
  gl_FragColor = vec4(vec3(1.0, 0.86, 0.62) * uBeam * glow * aerialTransmittance(vP, cameraPosition), 1.0);
}`;

/** Glare round the lamp: what a lens and wet air make of a light too small to draw. */
const VERT_HALO = /* glsl */`
uniform vec2 uScreen; uniform float uFlash; varying vec3 vP;
void main() { vP = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); gl_PointSize = uScreen.y * 0.036 * (0.55 + 0.45 * min(uFlash, 6.0)); }`;
const FRAG_HALO = /* glsl */`
varying vec3 vP; uniform float uFlash, uLamp;
${COMMON}
void main() { vec2 q = gl_PointCoord * 2.0 - 1.0; float r = length(q); if (r > 1.0) discard;
  float g = (0.0016 / (r * r + 0.0012) + 0.035 * exp(-abs(q.y) * 60.0) * (1.0 - abs(q.x))) * (1.0 - r) * (1.0 - r);
  gl_FragColor = vec4(vec3(1.0, 0.80, 0.52) * g * uLamp * 1.3 * min(uFlash, 6.0) * aerialTransmittance(vP, cameraPosition), 1.0); }`;

// The wave that never finished breaking, and what it threw up.
const VERT_WAVE = /* glsl */`
attribute vec4 aux; uniform float uFall; varying vec3 vP, vN; varying vec4 vAux; varying vec2 vUv;
void main() { vec3 p = position; float k = exp(-uFall * uFall * 0.10); p.y *= mix(0.02, 1.0, k); vN = normalize(vec3(normal.x * k, normal.y, normal.z * k)); vec4 w = modelMatrix * vec4(p, 1.0); vP = w.xyz; vAux = aux; vUv = uv; gl_Position = projectionMatrix * viewMatrix * w; }`;
const FRAG_WAVE = /* glsl */`
varying vec3 vP, vN; varying vec4 vAux; varying vec2 vUv;   // aux: foam, thickness, fade at the rim
${COMMON}
uniform samplerCube uSkyCube; uniform float uFall;
void main() {
  vec3 V = normalize(cameraPosition - vP), N = normalize(vN); if (!gl_FrontFacing) N = -N;
  vec4 a = texture2D(uNoiseT, vec2(vUv.x / 13.0, vUv.y / 46.0)), b = texture2D(uNoiseT, vUv / vec2(5.0, 11.0) + a.rg * 0.12), f = texture2D(uNoiseT, vUv / 3.4);
  N = normalize(N + vec3(a.g - 0.5, 0.0, b.r - 0.5) * 0.55 + vec3(f.r - 0.5, f.g - 0.5, f.b - 0.5) * 0.18);
  // foam is a net that opens as the water stretches
  float lace = 1.0 - smoothstep(0.02, 0.13 + 0.25 * vAux.x, abs(b.g - 0.5 + (f.r - 0.5) * 0.25)), foam = clamp(smoothstep(0.62, 1.0, vAux.x + (b.r - 0.5) * 0.8 + (f.g - 0.5) * 0.35) + lace * smoothstep(0.12, 0.7, vAux.x + (a.r - 0.5) * 0.5), 0.0, 1.0);
  float nv = max(dot(N, V), 0.0), F = 0.02 + 0.98 * pow(1.0 - nv, 5.0); vec3 R = reflect(-V, N); R.y = abs(R.y);
  vec3 sky = textureLod(uSkyCube, R, 3.0).rgb, E = irr(vec3(0.0, 1.0, 0.0)), sun = uSunColor / PI;
  // light comes through where the sheet is thin, and only green gets far
  vec3 through = exp(-vec3(1.10, 0.30, 0.38) * vAux.y * 6.5) * (irr(-V) + irr(uSunDir) * 0.6 + sun * (0.35 + 0.8 * pow(max(dot(-V, uSunDir), 0.0), 3.0))) * 0.33;
  vec3 c = mix(E * vec3(0.012, 0.040, 0.043) + through * vec3(1.5, 0.74, 0.82), sky, F) + sun * pow(max(dot(N, normalize(V + uSunDir)), 0.0), 220.0) * 6.0;
  vec3 white = vec3(0.88, 0.90, 0.91) * (mix(irr(N), E, 0.4) + sun * (max(dot(N, uSunDir), 0.0) * 0.7 + 0.22)) * mix(0.70, 1.06, smoothstep(0.3, 0.7, b.g * 0.6 + f.g * 0.4));
  gl_FragColor = vec4(air(mix(c, white, foam), vP, cameraPosition), vAux.z * exp(-uFall * 0.35));
}`;
const VERT_SPRAY = /* glsl */`
attribute vec4 drop; uniform float uFall; uniform vec2 uScreen; varying vec4 vC; varying vec3 vP; varying float vSeed;   // drop: diameter, opacity, seed, how fast it falls
void main() {
  vec3 p = position; float f = uFall * drop.w; p.y -= 4.9 * f * f / (1.0 + 0.6 * f); p.xz += vec2(0.8, 0.35) * uFall * uFall * 0.35 * (1.2 - drop.w);
  vec4 w = modelMatrix * vec4(p, 1.0); vP = w.xyz; vec4 v = viewMatrix * w; gl_Position = projectionMatrix * v;
  float s = drop.x * uScreen.y * projectionMatrix[1][1] * 0.5 / max(-v.z, 1.0); vSeed = drop.z;
  vC = vec4(1.0 + step(1.0, drop.x), 1.0, 1.0, drop.y * min(1.0, s * s / 2.0) * smoothstep(${(SEA - 0.5).toFixed(1)}, ${(SEA + 0.5).toFixed(1)}, vP.y) * exp(-uFall * 0.25 * (1.2 - drop.w))); gl_PointSize = max(s, 1.4);   // smaller than a pixel: fade, do not flicker
}`;
const FRAG_SPRAY = /* glsl */`
varying vec4 vC; varying vec3 vP; varying float vSeed;
${COMMON}
void main() {
  vec2 q = gl_PointCoord * 2.0 - 1.0; float r = dot(q, q); if (r > 1.0) discard;
  float n = texture2D(uNoiseT, gl_PointCoord * 0.34 + vSeed * vec2(7.3, 3.1)).r * 0.6 + texture2D(uNoiseT, gl_PointCoord * 0.4 + vSeed * vec2(3.3, 9.1)).g * 0.4, a = vC.a * smoothstep(1.0, 0.1, r + (vC.r - 1.0) * (0.5 - n) * 3.4) * (1.0 - r);
  vec3 V = normalize(cameraPosition - vP), sun = uSunColor / PI, N = normalize(vec3(q.x, -q.y, 0.6));
  vec3 c = vec3(0.86, 0.88, 0.89) * (irr(vec3(0.0, 1.0, 0.0)) * (0.80 - 0.30 * q.y) + sun * (0.35 + 1.5 * pow(max(dot(-V, uSunDir), 0.0), 5.0)));
  gl_FragColor = vec4(air(c, vP, cameraPosition), a);
}`;

const VERT_BIRD = /* glsl */`
attribute vec4 seat, way; uniform float uAloft, uT; varying vec3 vP, vN; varying float vPale;   // seat: where it sits, seed. way: circle centre x z, radius, height
void main() {
  float s = seat.w, t = max(0.0, uAloft - s * 7.0), up = smoothstep(0.0, 1.0, t / 14.0), a = s * 40.0 + t * (0.11 + 0.05 * s) * (s > 0.5 ? 1.0 : -1.0);
  vec3 ring = vec3(way.x + t * 2.4 + cos(a) * way.z, way.w + sin(t * 0.3 + s * 20.0) * 4.0, way.y - t * 1.0 + sin(a) * way.z), c = mix(seat.xyz, ring, up);
  float dirn = s > 0.5 ? 1.0 : -1.0; vec3 fwd = normalize(mix(vec3(0.8, 0.5, -0.4), vec3(-sin(a) * dirn, 0.05, cos(a) * dirn), up)), side = normalize(cross(fwd, vec3(0.0, 1.0, 0.0))), top = cross(side, fwd);
  float air_ = smoothstep(0.0, 0.4, t), glide = smoothstep(-0.2, 0.5, sin(t * 0.55 + s * 31.0)) * up, beat = sin(uT * (9.0 + 3.0 * s) + s * 50.0) * (1.0 - 0.85 * glide), w = abs(position.x);
  vec3 q = position * vec3(mix(0.22, 1.0, air_), 1.0, 1.0); q.y += w * w * (beat * 0.55 + 0.10) * air_;
  vec3 p = c + (side * q.x + top * q.y - fwd * q.z) * 1.35; vP = p; vN = normalize(top - side * sign(position.x) * beat * 0.5 * air_); vPale = 1.0 - smoothstep(0.62, 0.95, w);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;
const FRAG_BIRD = /* glsl */`
varying vec3 vP, vN; varying float vPale;
${COMMON}
void main() { vec3 N = normalize(vN); if (dot(N, cameraPosition - vP) < 0.0) N = -N; vec3 c = mix(vec3(0.03), vec3(0.55), vPale) * (irr(N) + uSunColor / PI * max(dot(N, uSunDir), 0.0)); gl_FragColor = vec4(air(c, vP, cameraPosition), 1.0); }`;

// Hills of the mainland. Far enough away that shape and air do all the work.
const FRAG_FAR = /* glsl */`
varying vec3 vP, vN;
${COMMON}
void main() {
#ifdef MIRROR
  if (vP.y < SEA) discard;
#endif
  vec3 N = normalize(vN); float h = vP.y - SEA; vec4 n = texture2D(uNoiseT, vP.xz / 1500.0), m = texture2D(uNoiseT, vP.xz / 330.0);
  vec3 c = mix(mix(vec3(0.055, 0.062, 0.026), vec3(0.120, 0.105, 0.055), smoothstep(0.35, 0.65, n.g)), vec3(0.030, 0.036, 0.020), smoothstep(0.52, 0.60, m.r));
  c = mix(vec3(0.42, 0.40, 0.36), c, smoothstep(0.35, 0.75, N.y + (m.g - 0.5) * 0.3) );
  gl_FragColor = vec4(air(c * (irr(N) + uSunColor / PI * max(dot(N, uSunDir), 0.0)), vP, cameraPosition), 1.0);
}`;
const VERT_FAR = 'varying vec3 vP, vN; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vP = w.xyz; vN = normal; gl_Position = projectionMatrix * viewMatrix * w; }';

// ---------------------------------------------------------------- textures, drawn once

const TILE_GLSL = /* glsl */`
float tgrad(vec2 p, float n, float seed) {   // gradient noise that repeats every n cells, -0.7..0.7
  vec2 i = floor(p), f = fract(p), u = sbbFade(f);
  #define TG(o) dot(normalize(hash33(vec3(mod(i + o, n), seed)).xy - 0.4999), f - o)
  return mix(mix(TG(vec2(0, 0)), TG(vec2(1, 0)), u.x), mix(TG(vec2(0, 1)), TG(vec2(1, 1)), u.x), u.y);
}
float tfbm(vec2 uv, float n, int oct, float seed) { float a = 0.5, s = 0.0; for (int i = 0; i < oct; i++) { s += a * tgrad(uv * n, n, seed + float(i)); n *= 2.0; a *= 0.5; } return s; }
`;
const NOISE_FRAG = /* glsl */`${NOISE_GLSL}${TILE_GLSL}
varying vec2 vUv;
void main() {
  float r = 0.0, a = 0.5, n = 8.0; for (int i = 0; i < 5; i++) { r += a * (1.0 - 2.2 * abs(tgrad(vUv * n, n, 60.0 + float(i)))); n *= 2.0; a *= 0.5; }
  gl_FragColor = vec4(0.5 + 1.15 * tfbm(vUv, 5.0, 7, 3.0), 0.5 + 1.15 * tfbm(vUv, 19.0, 5, 23.0), r, hash12(floor(gl_FragCoord.xy)));
}`;
const RIPPLE_FRAG = /* glsl */`${NOISE_GLSL}${TILE_GLSL}
varying vec2 vUv;
float h(vec2 u) {   // short crests that lie across the wind
  float s = 0.0; u += 0.02 * vec2(tfbm(u, 4.0, 3, 5.0), tfbm(u, 4.0, 3, 9.0));
  for (int i = 0; i < 5; i++) { float n = 9.0 * pow(1.75, float(i)); vec2 m = floor(vec2(n, n * 0.55)); vec2 q = u * m;
    vec2 a = floor(q), f = fract(q), w = sbbFade(f);
    #define HG(o) dot(normalize(hash33(vec3(mod(a + o, m), 40.0 + float(i))).xy - 0.4999), f - o)
    float g = mix(mix(HG(vec2(0, 0)), HG(vec2(1, 0)), w.x), mix(HG(vec2(0, 1)), HG(vec2(1, 1)), w.x), w.y);
    s += (1.0 - 2.0 * abs(g)) / n; }
  return s;
}
void main() { float e = 1.0 / 512.0; vec2 s = vec2(h(vUv + vec2(e, 0)) - h(vUv - vec2(e, 0)), h(vUv + vec2(0, e)) - h(vUv - vec2(0, e))) / (2.0 * e) * 0.42; s = clamp(s, -1.0, 1.0);
  gl_FragColor = vec4(s * 0.5 + 0.5, dot(s, s), 1.0); }`;

// Face of a cliff, 36 m a side: beds of different hardness, joints, flint, and the pits that salt makes.
const COURSE_GLSL = (tile, seam) => /* glsl */`${NOISE_GLSL}${TILE_GLSL}
varying vec2 vUv;
#define SEAM float(${seam})
#define TILE float(${tile})
vec4 course(vec2 uv, float rows, float seed, float wide) {   // -> crevice 0..1, id of the block, id of the bed, distance to the bed below
  float y = uv.y * rows, i = floor(y); vec2 j = hash33(vec3(mod(i, rows), seed, 1.0)).xy, k = hash33(vec3(mod(i + 1.0, rows), seed, 1.0)).xy;
  float lo = j.x * 0.55, hi = 1.0 + k.x * 0.55, f = y - i; if (f < lo) { i -= 1.0; vec2 q = hash33(vec3(mod(i, rows), seed, 1.0)).xy; hi = lo + 1.0; lo = q.x * 0.55; f += 1.0; j = q; }
  float n = floor(mix(5.0, 22.0, j.y) * wide), x = uv.x * n + j.x * 9.0, c = floor(x), g = x - c, w = hash33(vec3(mod(c, n), mod(i, rows), seed + 2.0)).x * 0.6, id = c;
  if (g < w) { id -= 1.0; } float dx = min(abs(g - w), min(abs(g - w + 1.0), abs(g - w - 1.0))) / n * TILE;
  float dy = min(f - lo, hi - f) / rows * TILE; vec3 b = hash33(vec3(mod(id, n), mod(i, rows), seed + 5.0));
  float joint = (1.0 - smoothstep(0.02 * SEAM, (0.05 + 0.10 * b.y) * SEAM, dx)) * step(0.35, b.z), seam = 1.0 - smoothstep(0.02 * SEAM, (0.10 + 0.22 * j.y) * SEAM, dy);
  return vec4(max(joint * 0.7, seam), b.x, j.y, dy);
}
`;
const CLIFF_FRAG = /* glsl */`${COURSE_GLSL(36, 1)}
void main() {
  vec2 warp = vec2(tfbm(vUv, 5.0, 5, 11.0), tfbm(vUv, 4.0, 5, 17.0)); vec2 uv = vUv + warp * vec2(0.022, 0.011);
  vec4 a = course(uv, 11.0, 3.0, 1.0), b = course(uv + 0.31, 47.0, 9.0, 2.2);
  float rough = tfbm(vUv, 24.0, 6, 31.0), mid = tfbm(vUv, 9.0, 5, 37.0), pit = smoothstep(0.10, 0.34, tfbm(vUv, 70.0, 3, 41.0));
  float broken = smoothstep(-0.08, 0.16, mid);                                  // weathered smooth here, freshly split there
  float h = (a.y - 0.5) * 0.65 + (b.y - 0.5) * 0.26 * broken + a.z * 0.40 - a.x * 0.30 - b.x * 0.06 * broken + rough * 0.65 + mid * 0.5 - pit * 0.08;
  vec3 c = mix(vec3(0.50, 0.465, 0.395), vec3(0.62, 0.605, 0.56), a.z * 0.6 + b.y * 0.4) * (1.0 + 0.9 * rough) * mix(0.84, 1.08, a.y);
  c = mix(c, c * vec3(0.93, 0.80, 0.60), smoothstep(0.05, 0.28, tfbm(vUv, 7.0, 4, 47.0)));      // iron
  c *= mix(1.0, 0.50, a.x * smoothstep(-0.10, 0.12, tfbm(vUv, 6.0, 4, 61.0))) * mix(1.0, 0.88, b.x * broken) * (1.0 - 0.3 * pit);
  float flint = smoothstep(0.62, 0.8, a.z) * (1.0 - smoothstep(0.10, 0.34, abs(a.w - 0.45))) * smoothstep(0.02, 0.12, tfbm(vUv, 60.0, 2, 53.0));
  c = mix(c, vec3(0.055, 0.055, 0.06), flint * 0.85);
  gl_FragColor = vec4(max(c, 0.01), h);
}`;
// The same rock from close by, 7.7 m a side: chips, pits and hairline cracks that follow no direction.
const CHIP_FRAG = /* glsl */`${NOISE_GLSL}${TILE_GLSL}
varying vec2 vUv;
void main() {
  vec2 u = vUv + vec2(tfbm(vUv, 8.0, 4, 3.0), tfbm(vUv, 8.0, 4, 7.0)) * 0.05; float h = 0.0, a = 0.30, n = 7.0;
  for (int i = 0; i < 4; i++) {   // flat chips: nearest-point cells, each tilted its own way
    vec2 q = u * n, c = floor(q); float d = 9.0; vec3 k = vec3(0.0); vec2 o = vec2(0.0);
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = c + vec2(x, y); vec3 r = hash33(vec3(mod(g, n), 80.0 + float(i))); vec2 e = q - g - r.xy; float l = dot(e, e); if (l < d) { d = l; k = r; o = e; } }
    h += a * (k.z - 0.5 + dot(o, k.xy - 0.5) * 1.6); a *= 0.52; n = floor(n * 2.1);
  }
  h += tfbm(vUv, 30.0, 5, 31.0) * 0.16 - smoothstep(0.12, 0.36, tfbm(vUv, 44.0, 3, 41.0)) * 0.07; gl_FragColor = vec4(vec3(0.5), h * 0.8);
}`;
// Squared rubble in lime mortar, 8 m a side. Brightness is relative: the object brings its own colour.
const WALL_FRAG = /* glsl */`${COURSE_GLSL(8, 0.32)}
void main() {
  vec2 uv = vUv + vec2(tfbm(vUv, 9.0, 4, 11.0), tfbm(vUv, 9.0, 4, 17.0)) * 0.006; vec4 a = course(uv, 17.0, 5.0, 1.0);
  float rough = tfbm(vUv, 40.0, 5, 31.0), big = tfbm(vUv, 5.0, 5, 37.0), joint = min(a.x * 1.3, 1.0);
  float h = (a.y - 0.5) * 0.10 - joint * 0.09 + rough * 0.10 + big * 0.05;
  vec3 c = vec3(0.40, 0.385, 0.36) * mix(0.78, 1.18, a.y) * mix(vec3(1.0), vec3(1.10, 0.96, 0.76), smoothstep(0.55, 0.9, fract(a.y * 7.0))) * (1.0 + 0.9 * rough) * mix(1.0, 0.78, joint);
  c = mix(c, vec3(0.45, 0.44, 0.40), smoothstep(-0.02, 0.22, tfbm(vUv, 12.0, 4, 71.0)) * 0.7); c *= mix(1.1, 0.62, smoothstep(-0.2, 0.35, big));
  gl_FragColor = vec4(max(c, 0.01), h);
}`;
// Second pass over any height map: slope and occlusion.
const RELIEF_FRAG = /* glsl */`
varying vec2 vUv; uniform sampler2D uSrc; uniform float uTile;
float H(vec2 o) { return texture2D(uSrc, vUv + o).a; }
void main() {
  float px = 1.0 / float(textureSize(uSrc, 0).x), m = uTile * px, h = H(vec2(0.0));
  vec2 s = vec2(H(vec2(-px, 0)) - H(vec2(px, 0)), H(vec2(0, -px)) - H(vec2(0, px))) / (2.0 * m); s /= sqrt(1.0 + dot(s, s));
  float occ = 0.0; for (int i = 0; i < 24; i++) { float a = float(i) * 2.399963, r = (1.5 + float(i) * 1.1) * px; occ += clamp((H(vec2(cos(a), sin(a)) * r) - h) / (r * uTile) * 1.1, 0.0, 1.0); }
  gl_FragColor = vec4(s * 0.5 + 0.5, clamp(1.0 - occ / 24.0 * 1.7, 0.0, 1.0), clamp(h * 0.4 + 0.5, 0.0, 1.0));
}`;
const COPY_FRAG = /* glsl */`varying vec2 vUv; uniform sampler2D uSrc; void main() { gl_FragColor = vec4(sqrt(clamp(texture2D(uSrc, vUv).rgb, 0.0, 1.0)), 1.0); }`;

const COAST_BOX = [-1200, -1000, 1950];
/** Depth map of the sea seen from above. r: distance to rock, g: height of the sand. */
const SAND_FRAG = /* glsl */`${NOISE_GLSL}
varying vec2 vUv; uniform vec3 uBox;
float creek(vec2 p, float w) { return 1.0 - smoothstep(0.0, w, abs(gradNoise(p) - 0.5)); }
void main() {
  vec2 p = uBox.xy + vUv * uBox.z, c = p - vec2(-500.0, 130.0); c = vec2(0.92 * c.x + 0.39 * c.y, -0.39 * c.x + 0.92 * c.y);
  float e = length(c / vec2(290.0, 400.0)) + (fbm(p / 210.0, 5) - 0.5) * 1.1;
  vec2 w = p + (vec2(fbm(p / 130.0 + 9.0, 4), fbm(p / 130.0 + 31.0, 4)) - 0.5) * 110.0;
  float h = mix(1.05, -7.0, smoothstep(0.62, 1.12, e)) + (fbm(p / 64.0, 5) - 0.5) * 1.5;
  h -= creek(w / 330.0, 0.055) * 3.4 + creek(w / 118.0 + 4.0, 0.045) * 1.35 + creek(w / 43.0 + 8.0, 0.05) * 0.55 * smoothstep(0.35, 0.6, fbm(p / 90.0, 2));
  gl_FragColor = vec4(200.0, h, 0.0, 1.0);
}`;
const SHORE_FRAG = /* glsl */`${NOISE_GLSL}${LAND_GLSL}
varying vec2 vUv; uniform vec3 uBox; uniform vec4 uClip;
void main() { vec2 p = uBox.xy + vUv * uBox.z; vec2 o = max(uClip.xy - p, p - uClip.zw); if (max(o.x, o.y) > 0.0) discard; gl_FragColor = vec4(land(vec3(p.x, 0.2, p.y)), 9e3, 9e3, 9e3); }`;

/** Field on a grid, one row per (y, z). The pack pass folds four texels into one, because reading RGBA floats back always works. */
const FIELD_FRAG = (field) => /* glsl */`${NOISE_GLSL}${field}
uniform ivec3 uGrid; uniform vec4 uOrigin;
void main() { ivec2 c = ivec2(gl_FragCoord.xy); gl_FragColor = vec4(FIELD(uOrigin.xyz + vec3(float(c.x), float(c.y / uGrid.z), float(c.y % uGrid.z)) * uOrigin.w), 0.0, 0.0, 1.0); }`;
const PACK_FRAG = /* glsl */`uniform highp sampler2D uSrc; void main() { ivec2 c = ivec2(gl_FragCoord.xy); c.x *= 4;
  gl_FragColor = vec4(texelFetch(uSrc, c, 0).r, texelFetch(uSrc, c + ivec2(1, 0), 0).r, texelFetch(uSrc, c + ivec2(2, 0), 0).r, texelFetch(uSrc, c + ivec2(3, 0), 0).r); }`;

/** Sky light on a matt surface as nine numbers. The lower half of the world is the sea: a dim copy of the sky. */
const SH_FRAG = /* glsl */`uniform samplerCube uHaze;
void main() {
  int k = int(gl_FragCoord.x); vec3 sum = vec3(0.0);
  for (int i = 0; i < 1024; i++) {
    float y = 1.0 - (float(i) + 0.5) / 512.0, r = sqrt(1.0 - y * y), a = float(i) * 2.399963; vec3 d = vec3(cos(a) * r, y, sin(a) * r);
    vec3 L = textureLod(uHaze, vec3(d.x, abs(d.y), d.z), 0.0).rgb;
    if (d.y < 0.0) { float f = 1.0 + d.y; f *= f * f * f * f; L = L * (0.03 + 0.97 * f) + vec3(0.004, 0.010, 0.012); }
    float b = k == 0 ? 0.282095 : k == 1 ? 0.488603 * d.y : k == 2 ? 0.488603 * d.z : k == 3 ? 0.488603 * d.x : k == 4 ? 1.092548 * d.x * d.y : k == 5 ? 1.092548 * d.y * d.z
      : k == 6 ? 0.315392 * (3.0 * d.z * d.z - 1.0) : k == 7 ? 1.092548 * d.x * d.z : 0.546274 * (d.x * d.x - d.y * d.y);
    sum += L * b;
  }
  gl_FragColor = vec4(sum * 12.566371 / 1024.0, 1.0);
}`;
// What turns the nine sums into light / PI: cosine lobe (1, 2/3, 1/4) times the basis constants of irr().
const SH_SCALE = [0.282095, 0.325735, 0.325735, 0.325735, 0.273137, 0.273137, 0.078848, 0.273137, 0.136569];

// ---------------------------------------------------------------- GPU helpers

const VERT_QUAD = 'varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const V = (value) => ({ value });
/** Smoothstep that may run backwards: ramp(x, 1, 0) falls. */
const ramp = (x, a, b) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const pause = () => new Promise((ok) => setTimeout(ok, 0));

/** Draws full-target passes without disturbing the state of the renderer it borrows. */
class Painter {
  constructor(renderer) {
    this.r = renderer; this.cam = new THREE.Camera(); this.scene = new THREE.Scene(); this.mats = [];
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.mesh = new THREE.Mesh(g); this.mesh.frustumCulled = false; this.scene.add(this.mesh);
  }
  material(fragmentShader, uniforms = {}, extra) {
    const m = new THREE.ShaderMaterial({ vertexShader: VERT_QUAD, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.NoBlending, ...extra });
    this.mats.push(m); return m;
  }
  /** Compiles side by side, off the main thread where the driver can. A linear target must be bound: three keys programs on it. */
  compile(target) {
    const r = this.r, old = r.getRenderTarget(); r.setRenderTarget(target);
    const jobs = this.mats.map((m) => { const s = new THREE.Scene(), q = new THREE.Mesh(this.mesh.geometry, m); q.frustumCulled = false; s.add(q); return r.compileAsync(s, this.cam); });
    r.setRenderTarget(old); return Promise.all(jobs);
  }
  draw(material, target) {
    const r = this.r, old = r.getRenderTarget(), ac = r.autoClear, sh = r.shadowMap.autoUpdate; r.autoClear = false; r.shadowMap.autoUpdate = false;
    this.mesh.material = material; r.setRenderTarget(target); r.render(this.scene, this.cam); r.setRenderTarget(old); r.autoClear = ac; r.shadowMap.autoUpdate = sh;
  }
  dispose() { this.mesh.geometry.dispose(); for (const m of this.mats) m.dispose(); }
}
const target = (w, h, o) => new THREE.WebGLRenderTarget(w, h, { depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false, ...o });
const tiled = (n, aniso, o) => target(n, n, { minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: aniso, ...o });

// ---------------------------------------------------------------- distance field to mesh

const SUN_H = [Math.sin(SUN_AZIMUTH * DEG), -Math.cos(SUN_AZIMUTH * DEG)];
const LEVELS = [0, 0.035, 0.09, 0.17, 0.27, 0.4, 0.65, 1.1, 2];                 // tangents of the sun heights that are tested
/** Height of the sun on the scale of the baked horizon, 0..1. */
function sunLevel(dir) {
  const t = dir.y / Math.max(Math.hypot(dir.x, dir.z), 1e-3); let i = 0; while (i < LEVELS.length - 2 && t > LEVELS[i + 1]) i++;
  return Math.min(1, (i + (t - LEVELS[i]) / (LEVELS[i + 1] - LEVELS[i])) / (LEVELS.length - 1));
}
/** Naive surface nets over a field laid out x, then z, then y. Negative is inside. Adds occlusion and sun horizon per vertex. */
function meshField(F, nx, ny, nz, o, size) {
  const X = 1, Z = nx, Y = nx * nz, ids = new Int32Array(nx * ny * nz).fill(-1), pos = [], nor = [], idx = [], c = new Float32Array(8);
  for (let y = 0; y < ny - 1; y++) for (let z = 0; z < nz - 1; z++) {
    let i = y * Y + z * Z;
    for (let x = 0; x < nx - 1; x++, i++) {
      const a = F[i] < 0;
      if (a === F[i + X] < 0 && a === F[i + Z] < 0 && a === F[i + X + Z] < 0 && a === F[i + Y] < 0 && a === F[i + Y + X] < 0 && a === F[i + Y + Z] < 0 && a === F[i + Y + X + Z] < 0) continue;
      c[0] = F[i]; c[1] = F[i + X]; c[2] = F[i + Y]; c[3] = F[i + X + Y]; c[4] = F[i + Z]; c[5] = F[i + X + Z]; c[6] = F[i + Y + Z]; c[7] = F[i + X + Y + Z];
      let px = 0, py = 0, pz = 0, n = 0;
      for (let k = 0; k < 8; k++) for (let b = 1; b < 8; b <<= 1) if (!(k & b) && c[k] < 0 !== c[k | b] < 0) {
        const t = c[k] / (c[k] - c[k | b]); px += (k & 1) + (b === 1 ? t : 0); py += (k >> 1 & 1) + (b === 2 ? t : 0); pz += (k >> 2 & 1) + (b === 4 ? t : 0); n++;
      }
      px /= n; py /= n; pz /= n;
      const gx = c[1] - c[0] + c[3] - c[2] + c[5] - c[4] + c[7] - c[6], gy = c[2] - c[0] + c[3] - c[1] + c[6] - c[4] + c[7] - c[5], gz = c[4] - c[0] + c[5] - c[1] + c[6] - c[2] + c[7] - c[3], l = Math.hypot(gx, gy, gz) || 1;
      ids[i] = pos.length / 3; pos.push(x + px, y + py, z + pz); nor.push(gx / l, gy / l, gz / l);
      // one quad for each of the three edges at the low corner that crosses the surface
      const quad = (p, q, r, flip) => { if (p < 0 || q < 0 || r < 0) return; const d = ids[i]; if (flip) idx.push(d, p, r, d, r, q); else idx.push(d, r, p, d, q, r); };
      if (y && z && a !== F[i + X] < 0) quad(ids[i - Y], ids[i - Z], ids[i - Y - Z], a);
      if (x && z && a !== F[i + Y] < 0) quad(ids[i - Z], ids[i - X], ids[i - Z - X], a);
      if (x && y && a !== F[i + Z] < 0) quad(ids[i - X], ids[i - Y], ids[i - X - Y], a);
    }
  }
  const N = pos.length / 3, P = new Float32Array(N * 3), Q = new Int8Array(N * 4), A = new Uint8Array(N * 4);
  const at = (x, y, z) => { const i = Math.round(x), j = Math.round(y), k = Math.round(z); return i < 0 || k < 0 || i >= nx || k >= nz || j >= ny ? 99 : F[i + k * Z + Math.max(j, 0) * Y]; };
  for (let v = 0; v < N; v++) {
    const x = pos[v * 3], y = pos[v * 3 + 1], z = pos[v * 3 + 2], a = nor[v * 3], b = nor[v * 3 + 1], d = nor[v * 3 + 2]; let occ = 0, w = 0;
    for (let s = 2, k = 1; s < 26; s *= 1.8, k *= 0.8) { occ += k * Math.min(1, Math.max(0, 1 - at(x + a * s, y + (b + 0.25) * s, z + d * s) / (s * size * 0.85))); w += k; }
    let h = 0;
    for (; h < LEVELS.length - 1; h++) { let free = true; for (let s = 2; s < 90 && free; s += 1.4) { const f = at(x + a * 0.8 + SUN_H[0] * s, y + b * 0.8 + LEVELS[h] * s, z + d * 0.8 + SUN_H[1] * s); if (f === 99) break; free = f > -0.15 * size; } if (free) break; }
    P[v * 3] = o[0] + x * size; P[v * 3 + 1] = o[1] + y * size; P[v * 3 + 2] = o[2] + z * size;
    Q[v * 4] = a * 127; Q[v * 4 + 1] = b * 127; Q[v * 4 + 2] = d * 127; A[v * 4] = 255 * (1 - occ / w); A[v * 4 + 1] = 255 * h / (LEVELS.length - 1);
  }
  // the tests above are all or nothing per point: average with the neighbours for soft edges
  const S = new Float32Array(N), W = new Float32Array(N);
  for (let pass = 0; pass < 3; pass++) {
    S.fill(0); W.fill(0);
    for (let i = 0; i < idx.length; i += 3) { const a = idx[i], b = idx[i + 1], d = idx[i + 2], s = A[a * 4 + 1] + A[b * 4 + 1] + A[d * 4 + 1]; S[a] += s; S[b] += s; S[d] += s; W[a] += 3; W[b] += 3; W[d] += 3; }
    for (let v = 0; v < N; v++) if (W[v]) A[v * 4 + 1] = S[v] / W[v];
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(Q, 4, true)); g.setAttribute('aux', new THREE.BufferAttribute(A, 4, true));
  g.setIndex(new THREE.BufferAttribute(new Uint32Array(idx), 1)); g.computeBoundingSphere();
  return g;
}

/** Evaluates `material` (a FIELD_FRAG) over a box and meshes it. */
async function sculpt(paint, material, pack, box, size) {
  const max = Math.min(16384, paint.r.capabilities.maxTextureSize); let nx, ny, nz;
  for (; ; size *= 1.15) { nx = Math.ceil((box[3] - box[0]) / size / 4) * 4 + 4; ny = Math.ceil((box[4] - box[1]) / size) + 1; nz = Math.ceil((box[5] - box[2]) / size) + 1; if (ny * nz <= max) break; }
  const a = target(nx, ny * nz, { type: THREE.FloatType, format: THREE.RedFormat }), b = target(nx / 4, ny * nz, { type: THREE.FloatType }), data = new Float32Array(nx * ny * nz), u = material.uniforms;
  u.uGrid.value.set(nx, ny, nz); u.uOrigin.value.set(box[0], box[1], box[2], size); pack.uniforms.uSrc.value = a.texture;
  paint.draw(material, a); paint.draw(pack, b);
  await paint.r.readRenderTargetPixelsAsync(b, 0, 0, nx / 4, ny * nz, data);
  a.dispose(); b.dispose();
  const g = meshField(data, nx, ny, nz, box, size); await pause();
  return g;
}

// ---------------------------------------------------------------- things people built

/** Collects boxes and turned shapes into one geometry for FRAG_OBJ. Colours are linear albedo, uv is in metres. */
class Kit {
  constructor() { this.p = []; this.n = []; this.u = []; this.c = []; this.a = []; this.i = []; this.M = new THREE.Matrix4(); }
  at(x = 0, y = 0, z = 0, yaw = 0, pitch = 0, roll = 0) { this.M.compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, roll, 'YXZ')), new THREE.Vector3(1, 1, 1)); return this; }
  vert(p, n, u, v, c, kind, ao = 1) {
    const P = _a.fromArray(p).applyMatrix4(this.M), N = _b.fromArray(n).transformDirection(this.M);
    this.p.push(P.x, P.y, P.z); this.n.push(N.x * 127, N.y * 127, N.z * 127, 0); this.u.push(u, v); this.c.push(...c.map((k) => 255 * Math.sqrt(k)), 0); this.a.push(ao * 255, 0, kind, 0); return this.p.length / 3 - 1;
  }
  quad(a, b, c, d, col, kind, ao = 1) {
    const e = _c.fromArray(b).sub(_d.fromArray(a)), f = _e.fromArray(d).sub(_d), n = _f.crossVectors(e, f).normalize().toArray(), w = e.length(), h = f.length(), turn = kind === KIND.timber && h > w, uv = (u, v) => (turn ? [v, u] : [u, v]);   // grain runs the long way
    const k = [this.vert(a, n, 0, 0, col, kind, ao), this.vert(b, n, ...uv(w, 0), col, kind, ao), this.vert(c, n, ...uv(w, h), col, kind), this.vert(d, n, ...uv(0, h), col, kind)];
    this.i.push(k[0], k[1], k[2], k[0], k[2], k[3]);
  }
  /** Box standing on y = 0; the long side of timber gets the grain. */
  box(w, h, d, col, kind = 0, x = 0, y = 0, z = 0, ao = 0.9) {
    const a = x - w / 2, b = x + w / 2, c = z - d / 2, e = z + d / 2, t = y + h;
    this.quad([a, y, e], [b, y, e], [b, t, e], [a, t, e], col, kind, ao); this.quad([b, y, c], [a, y, c], [a, t, c], [b, t, c], col, kind, ao); this.quad([b, y, e], [b, y, c], [b, t, c], [b, t, e], col, kind, ao);
    this.quad([a, y, c], [a, y, e], [a, t, e], [a, t, c], col, kind, ao); this.quad([a, t, e], [b, t, e], [b, t, c], [a, t, c], col, kind); this.quad([a, y, c], [b, y, c], [b, y, e], [a, y, e], col, kind, 0.6);
  }
  /** Turned shape, profile [[radius, height, colour?, kind?], ...] from the ground up. Each step keeps its own hard edge. */
  turn(profile, seg = 32, col = [0.5, 0.5, 0.5], kind = 0) {
    for (let k = 0; k < profile.length - 1; k++) {
      const [r0, y0, c0, k0] = profile[k], [r1, y1] = profile[k + 1], l = Math.hypot(r1 - r0, y1 - y0) || 1, base = this.p.length / 3;
      for (let i = 0; i <= seg; i++) { const a = i / seg * 2 * Math.PI, s = Math.sin(a), c = Math.cos(a), n = [s * (y1 - y0) / l, (r0 - r1) / l, c * (y1 - y0) / l], u = i / seg * 2 * Math.PI * Math.max(r0, r1);
        this.vert([s * r0, y0, c * r0], n, u, y0, c0 ?? col, k0 ?? kind); this.vert([s * r1, y1, c * r1], n, u, y1 + (r0 - r1), c0 ?? col, k0 ?? kind); }
      for (let i = 0; i < seg; i++) { const q = base + i * 2; this.i.push(q, q + 2, q + 1, q + 1, q + 2, q + 3); }
    }
  }
  build() {
    const g = new THREE.BufferGeometry(), N = this.p.length / 3; g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(this.n), 4, true)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
    g.setAttribute('tint', new THREE.BufferAttribute(new Uint8Array(this.c), 4, true)); g.setAttribute('aux', new THREE.BufferAttribute(new Uint8Array(this.a), 4, true)); g.setIndex(new THREE.BufferAttribute(N > 65535 ? new Uint32Array(this.i) : new Uint16Array(this.i), 1)); g.computeBoundingSphere(); return g;
  }
}
function rubble() {
  const g = new THREE.IcosahedronGeometry(0.62, 2), p = g.attributes.position, r = dice(9), cut = Array.from({ length: 9 }, () => [new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize(), 0.30 + r() * 0.16]), v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); for (const [n, d] of cut) { const e = v.dot(n) - d; if (e > 0) v.addScaledVector(n, -e); } p.setXYZ(i, v.x, v.y, v.z); }   // knock flat faces on a ball
  g.computeVertexNormals(); const n = p.count, tint = new Uint8Array(n * 4), aux = new Uint8Array(n * 4); for (let i = 0; i < n; i++) { STONE.forEach((c, k) => { tint[i * 4 + k] = 255 * Math.sqrt(c); }); aux[i * 4] = 235; aux[i * 4 + 2] = KIND.masonry; }
  g.setAttribute('tint', new THREE.BufferAttribute(tint, 4, true)); g.setAttribute('aux', new THREE.BufferAttribute(aux, 4, true)); return g;
}
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3(), _e = new THREE.Vector3(), _f = new THREE.Vector3();
/** The same numbers on every machine. */
const dice = (seed) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

const STONE = [0.40, 0.385, 0.35], LIME = [0.74, 0.73, 0.69], SLATE = [0.075, 0.08, 0.09], IRON = [0.035, 0.036, 0.038], DARK = [0.012, 0.014, 0.017], WARM = [1.0, 0.56, 0.22], TIMBER = [0.17, 0.15, 0.125], COPPER = [0.10, 0.17, 0.145];
const LIGHT = { x: 88, z: -342, lamp: 30.4 };                                     // where the tower stands; height of the lamp above its foot

/** Sallow Light, the keeper's cottage and its walls. ground(x, z) = height of the turf. */
function lighthouse(ground) {
  const k = new Kit(), { x, z } = LIGHT, y = ground(x, z) - 0.6;
  k.at(x, y, z);
  const tower = [[6.6, 0], [6.6, 1.1], [5.5, 1.35]]; for (let i = 0; i <= 12; i++) { const t = i / 12; tower.push([3.25 + 2.05 * Math.pow(1 - t, 1.9), 1.35 + 23.6 * t]); }
  k.turn(tower, 40, LIME, KIND.masonry);
  k.turn([[3.25, 24.95, STONE], [3.7, 25.4, STONE], [3.7, 25.8, STONE], [4.9, 26.7, STONE], [4.9, 27.1, STONE], [0, 27.1, STONE]], 40, STONE, KIND.plain);
  k.turn([[2.5, 27.1, LIME], [2.5, 28.7, LIME], [2.75, 28.7, IRON], [2.75, 28.95, IRON], [2.3, 28.95, IRON]], 24, LIME, KIND.plain);
  k.turn([[2.3, 28.95], [2.3, 32.1]], 12, [0.03, 0.04, 0.045], KIND.glass);
  k.turn([[2.75, 32.1], [2.85, 32.35], [2.5, 33.2], [1.6, 34.1], [0.55, 34.6], [0.5, 35.2], [0.75, 35.5], [0.5, 35.95], [0.08, 36.1], [0.05, 38.2], [0, 38.2]], 24, COPPER, KIND.plain);
  for (let i = 0; i < 12; i++) { const a = i / 12 * 2 * Math.PI; k.at(x + Math.sin(a) * 2.34, y + 28.9, z + Math.cos(a) * 2.34, a); k.box(0.11, 3.25, 0.11, IRON); }
  for (let i = 0; i < 24; i++) { const a = i / 24 * 2 * Math.PI, c = 2 * Math.PI * 4.7 / 24; k.at(x + Math.sin(a) * 4.7, y + 27.1, z + Math.cos(a) * 4.7, a); k.box(0.07, 1.25, 0.07, IRON); for (const h of [0.45, 0.82, 1.2]) k.box(c, 0.06, 0.05, IRON, 0, c / 2, h); }
  k.at(x, y, z); for (const yaw of [2.75, 3.5]) for (const h of [7, 13.5, 20]) { const r = 3.25 + 2.05 * Math.pow(1 - (h - 1.35) / 23.6, 1.9); k.at(x + Math.sin(yaw) * r * 0.985, y + h, z + Math.cos(yaw) * r * 0.985, yaw); k.box(1.15, 1.8, 0.2, STONE); k.box(0.7, 1.25, 0.26, DARK, KIND.glass, 0, 0.25); }
  k.at(x - 3.1, y + 0.9, z + 4.5, -0.6); k.box(1.9, 3.1, 0.7, STONE); k.box(1.1, 2.4, 0.8, [0.03, 0.055, 0.06], KIND.timber);
  // houses: walls, gables, slate with a little overhang, chimneys
  const house = (hx, hz, yaw, w, d, h, rise, lit) => {
    const g = Math.min(ground(hx - w / 3, hz), ground(hx + w / 3, hz), ground(hx, hz)) - 0.5, o = 0.35; k.at(hx, g, hz, yaw); h += 0.5;
    k.box(w, h, d, LIME, KIND.masonry);
    for (const s of [-1, 1]) { const e = s * w / 2, a = [e, h, s * d / 2], b = [e, h, -s * d / 2], c = [e, h + rise, 0], n = [s, 0, 0], q = [[a, 0, h], [b, d, h], [c, d / 2, h + rise]].map(([p, u, v]) => k.vert(p, n, u, v, LIME, KIND.masonry)); k.i.push(...q); }
    for (const s of [-1, 1]) { const zz = s * (d / 2 + o), yy = h - o * rise / (d / 2), A = [-s * (w / 2 + o), yy, zz], B = [s * (w / 2 + o), yy, zz], C = [s * (w / 2 + o), h + rise, 0], D = [-s * (w / 2 + o), h + rise, 0]; k.quad(A, B, C, D, SLATE, KIND.slate); k.quad(D.map((v, i) => (i === 1 ? v - 0.16 : v)), C.map((v, i) => (i === 1 ? v - 0.16 : v)), B.map((v, i) => (i === 1 ? v - 0.16 : v)), A.map((v, i) => (i === 1 ? v - 0.16 : v)), SLATE, KIND.plain, 0.5); }
    k.box(w + 0.5, 0.18, 0.4, SLATE, KIND.plain, 0, h + rise - 0.1);
    for (const s of lit.chimneys) { k.box(1.2, 2.0, 1.0, LIME, KIND.masonry, s * (w / 2 - 0.7), h + rise - 0.7); k.box(1.4, 0.2, 1.2, STONE, 0, s * (w / 2 - 0.7), h + rise + 1.3); k.box(0.3, 0.5, 0.3, [0.25, 0.10, 0.06], 0, s * (w / 2 - 0.7) - 0.25, h + rise + 1.5); k.box(0.3, 0.45, 0.3, [0.25, 0.10, 0.06], 0, s * (w / 2 - 0.7) + 0.25, h + rise + 1.5); }
    lit.windows.forEach((wx, i) => { for (const s of [-1, 1]) { k.box(1.35, 1.5, 0.16, STONE, 0, wx, 1.4, s * d / 2); k.box(1.0, 1.2, 0.24, lit.warm === i ? WARM : DARK, lit.warm === i ? KIND.lamp : KIND.glass, wx, 1.55, s * d / 2); } });
    if (lit.door !== undefined) k.box(1.1, 2.4, 0.3, [0.03, 0.055, 0.06], KIND.timber, lit.door, 0.4, d / 2);
  };
  house(x + 21, z - 1, 0.22, 14.5, 6.2, 3.1, 2.7, { chimneys: [-1, 1], windows: [-5, -2.2, 2.6, 5.2], warm: 2, door: 0.2 });
  house(x + 33, z - 12, -0.5, 6.5, 4.4, 2.4, 1.9, { chimneys: [], windows: [], door: 0.5 });
  // drystone: follows the ground, a stone out of line here and there
  const r = dice(7), wall = (pts) => { for (let i = 0; i < pts.length - 1; i++) { const [ax, az] = pts[i], [bx, bz] = pts[i + 1], L = Math.hypot(bx - ax, bz - az), n = Math.ceil(L / 1.5), yaw = Math.atan2(-(bz - az), bx - ax);
    for (let j = 0; j < n; j++) { const t = (j + 0.5) / n, px = ax + (bx - ax) * t + (r() - 0.5) * 0.12, pz = az + (bz - az) * t + (r() - 0.5) * 0.12, g = ground(px, pz); if (g < y - 7 || Math.abs(ground(px + 1.5, pz + 1.5) - g) > 1.3) continue; k.at(px, g - 0.5, pz, yaw); k.box(L / n + 0.05, 1.55 + r() * 0.22, 0.62, STONE, KIND.masonry); } } };
  wall([[x + 8, z + 8], [x + 20, z + 7], [x + 33, z + 4], [x + 44, z - 1]]); wall([[x + 44, z - 1], [x + 47, z - 8], [x + 40, z - 24], [x + 18, z - 25], [x - 2, z - 17]]); wall([[x + 47, z - 8], [x + 70, z - 24], [x + 96, z - 34]]);
  return { geometry: k.build(), top: y };
}

/** Eight bays of timber pier. `broken` leaves out boards and snaps piles, as they hang in the air. */
function pier(seed, broken) {
  const k = new Kit(), r = dice(seed), bay = 4.2, n = 8, L = n * bay, tone = () => { const v = 0.65 + 0.8 * r(); return TIMBER.map((c) => c * v); };
  for (let x = -L / 2, i = 0; x < L / 2; x += 0.29, i++) { const edge = Math.abs(x) / (L / 2); if (r() < broken * (0.12 + 0.9 * Math.pow(edge, 5))) continue; k.at(x, 0, (r() - 0.5) * 0.15, (r() - 0.5) * (0.02 + broken * 0.10 * (r() > 0.9 ? 6 : 1)), 0, 0); k.box(0.25, 0.07, 4.4 * (r() < broken * 0.15 ? 0.6 : 1), tone(), KIND.timber); }
  for (const z of [-1.7, 0, 1.7]) { k.at(0, -0.32, z); k.box(L * (1 - broken * 0.12 * r()), 0.32, 0.2, tone(), KIND.timber, (r() - 0.5) * broken); }
  for (let i = 0; i <= n; i++) {
    const x = -L / 2 + i * bay; if (broken && r() < 0.12) continue; k.at(x, 0, 0); k.box(0.3, 0.32, 4.8, tone(), KIND.timber, 0, -0.64);
    for (const z of [-1.95, 1.95]) { const h = broken ? 2.5 + r() * 6 : 12; k.at(x, 0, z, 0, (r() - 0.5) * 0.05, (r() - 0.5) * 0.05); k.box(0.34, h, 0.34, tone(), KIND.timber, 0, -0.6 - h); k.box(0.16, 1.15, 0.16, tone(), KIND.timber); }
    if (i < n) for (const z of [-1.95, 1.95]) { if (r() < broken * 0.45) continue; k.at(x + bay / 2, 1.02, z); k.box(bay, 0.12, 0.09, tone(), KIND.timber); k.box(bay, 0.1, 0.07, tone(), KIND.timber, 0, -0.5); }
    if (r() > broken * 0.4) for (const s of [-1, 1]) { k.at(x + 0.2 * s, -2.9, 0, 0, s * 0.78, 0); k.box(0.12, 5.4, 0.2, tone(), KIND.timber, 0, -2.7); }
  }
  return k.build();
}
function plank() { const k = new Kit(); k.box(3.6, 0.07, 0.26, TIMBER, KIND.timber, 0, -0.035); return k.build(); }

/** Broken masonry as distance fields: a length of causeway, a bridge span, the stump of a pier head. */
const WRECK_GLSL = /* glsl */`${LAND_GLSL}
uniform int uWhat;
float boxd(vec3 p, vec3 b) { vec3 q = abs(p) - b; return length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0); }
float wreck(vec3 p) {
  float torn = (blocks(p / vec3(3.1, 1.4, 2.6) + 3.0) - 0.5) * 3.2 + (blocks(p / vec3(1.5, 0.9, 1.3) + 40.0) - 0.5) * 1.0 + (fbm(p / 6.0, 4) - 0.5) * 8.0, grain = (fbm(p / 2.1, 3) - 0.5) * 0.45, f;
  if (uWhat == 0) {
    f = boxd(p - vec3(0.0, -1.7, 0.0), vec3(15.0, 1.7, 3.9)); f = min(f, boxd(vec3(p.x, p.y - 0.5, abs(p.z) - 3.55), vec3(15.0 - 4.0 * step(0.0, p.z), 0.62, 0.34)) + 0.12 * grain);
    f = smax(f, abs(p.x) - 13.0 + torn * 1.1, 0.4); f = smax(f, -p.y - 2.7 + torn * 0.55 - 0.9 * cos(p.x * 0.21), 0.4);
  } else if (uWhat == 1) {
    f = boxd(p - vec3(0.0, -3.4, 0.0), vec3(14.0, 3.4, 3.2)); f = min(f, boxd(vec3(p.x, p.y - 0.5, abs(p.z) - 2.95), vec3(14.0, 0.6, 0.3)));
    f = smax(f, 8.0 - length(vec2(p.x + 1.5, p.y + 9.4)), 0.15); f = smax(f, p.x - 10.5 + torn * 1.2 + p.y * 0.5, 0.4); f = smax(f, -p.x - 12.0 + torn, 0.4); f = smax(f, -p.y - 6.0 + torn * 0.5, 0.4);
  } else {
    float w = 3.6 - 0.09 * p.y; f = boxd(p, vec3(w, 9.0, w)); f = min(f, boxd(p - vec3(0.0, 4.6, 0.0), vec3(w + 0.55, 0.4, w + 0.55)));
    f = smax(f, p.y - 7.2 + torn * 0.9 + p.x * 0.5, 0.4); f = smax(f, -p.y - 7.0 + torn * 1.1 - p.z * 0.4, 0.4); f = smax(f, -boxd(p - vec3(0.0, 1.0, 3.6), vec3(0.8, 1.6, 1.5)), 0.1);
  }
  return f - grain;
}
`;

const WAVE = { x: -185, z: -121, yaw: 0, crest: 64, height: 12 };
/** A plunging breaker, broken at one end and still rising at the other. x runs along the crest, z is the way it travels. */
function waveGeometry() {
  const curl = [[-4.4, 0], [-3.2, 0.05], [-2.1, 0.2], [-1.25, 0.5], [-0.6, 0.83], [-0.1, 0.99], [0.3, 1.0], [0.68, 0.87], [0.92, 0.64], [1.0, 0.42], [0.95, 0.44], [0.80, 0.66], [0.52, 0.80], [0.18, 0.80], [-0.08, 0.60], [-0.12, 0.34], [0.06, 0.13], [0.5, 0.03], [1.5, 0.0], [2.6, 0]];
  const rise = [[-4.4, 0], [-3.2, 0.05], [-2.1, 0.2], [-1.25, 0.48], [-0.6, 0.78], [-0.2, 0.94], [0.0, 0.985], [0.1, 1.0], [0.17, 0.985], [0.2, 0.96], [0.215, 0.92], [0.23, 0.86], [0.25, 0.77], [0.29, 0.64], [0.36, 0.48], [0.48, 0.31], [0.68, 0.16], [1.0, 0.06], [1.7, 0.01], [2.6, 0]];
  const nu = 120, nv = 96, r = dice(5), p = [], u = [], a = [], q = [], C0 = new THREE.CatmullRomCurve3(rise.map((v) => new THREE.Vector3(v[0], v[1], 0))), C1 = new THREE.CatmullRomCurve3(curl.map((v) => new THREE.Vector3(v[0], v[1], 0))), S = ramp;
  const A = [], B = []; for (let j = 0; j <= nv; j++) { A.push(C0.getPoint(j / nv)); B.push(C1.getPoint(j / nv)); }
  const wob = Array.from({ length: 24 }, () => [r() * 6.28, r() * 6.28, r()]), noise = (x, y) => { let s = 0; wob.forEach((w, i) => { s += Math.sin(x * (0.12 + i * 0.075) + w[0] + y * (w[2] - 0.5) * 2) * Math.sin(y * (0.6 + i * 0.35) + w[1]) / (1 + i * 0.45); }); return s; };
  for (let i = 0; i <= nu; i++) {
    const t = i / nu, x = (t - 0.5) * WAVE.crest, env = S(t, 0, 0.22) * (1 - S(t, 0.55, 1)), H = WAVE.height * (0.10 + 0.90 * env) * (1 + 0.05 * Math.sin(t * 23)), c = S(t, 0.68, 0.34);
    for (let j = 0; j <= nv; j++) {
      const v = j / nv, tip = Math.exp(-Math.pow((v - 0.47) / 0.09, 2)), k = THREE.MathUtils.clamp(c * 1.15 - tip * 0.1 * (0.5 + 0.5 * Math.sin(x * 1.7) * Math.sin(x * 0.63 + 1)), 0, 1.1), n = noise(x * 1.3, v * 18), z = (A[j].x + (B[j].x - A[j].x) * k) * H, y = (A[j].y + (B[j].y - A[j].y) * k) * H;
      const live = S(y / H, 0.02, 0.3); p.push(x + noise(v * 9, x) * 0.22 * live, SEA - 0.05 + y + n * 0.13 * live, z + 9 * Math.pow(1 - t, 2) + n * 0.10 * live);
      u.push(x, v * H * 5.2);
      const foam = THREE.MathUtils.clamp(Math.pow(tip, 2.2) * (0.35 + 0.9 * c) + 0.30 * S(v, 0.36, 0.1) * (1 - S(v, 0.1, 0)) + 0.18 * S(v, 0.5, 0.75) + 0.85 * S(v, 0.78, 0.9) * c * (1 - S(v, 0.95, 1)) + 0.7 * (1 - S(t, 0.10, 0.22)), 0, 1);
      const thick = THREE.MathUtils.clamp(1 - Math.exp(-Math.pow((v - 0.49) / 0.16, 2)) * (0.35 + 0.65 * c) + 0.04, 0, 1), rim = S(v, 0, 0.12) * (1 - S(v, 0.90, 1)) * S(t, 0, 0.05) * (1 - S(t, 0.9, 1)); a.push(foam * 255, thick * 255, rim * 255, 0);
    }
  }
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const s = i * (nv + 1) + j, e = s + nv + 1; q.push(s, s + 1, e, e, s + 1, e + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setAttribute('aux', new THREE.BufferAttribute(new Uint8Array(a), 4, true)); g.setIndex(q); g.computeVertexNormals(); return g;
}
/** Drops off the lip and the burst against the rock, in the space of the wave. Many small, few large, and soft mist between them. */
function sprayGeometry(amount) {
  const r = dice(11), p = [], d = [], put = (x, y, z, s, a, w) => { if (y > 0) { p.push(x, SEA + y, z); d.push(s, a, r(), w); } }, g3 = () => (r() + r() + r() - 1.5) * 0.82, S = ramp, half = WAVE.crest / 2;
  // burst: jets from the foot of the rock, each a parabola stopped somewhere on its way
  for (let i = 0; i < 46; i++) {
    const a = 0.5 * Math.PI + (r() - 0.35) * 3.4, up = 13 + r() * 17, out = 1.5 + r() * 8, x0 = -half + 1 + g3() * 5, z0 = 9 + g3() * 5, w = 0.4 + r() * 0.9, n = 190 * amount;
    for (let j = 0; j < n; j++) { const t = Math.pow(r(), 0.7) * (0.7 + 0.9 * r()) * up / 14, y = up * t - 4.9 * t * t, s = 0.05 + 0.22 * Math.pow(r(), 5) + 0.05 * t; put(x0 + Math.cos(a) * out * t + g3() * w * (0.4 + t), y, z0 + Math.sin(a) * out * t * 0.6 + g3() * w * (0.4 + t), s, 0.85, 0.7 + r() * 0.5); }
    for (let j = 0; j < 9; j++) { const t = r() * 1.5 * up / 14, y = up * t - 4.9 * t * t; put(x0 + Math.cos(a) * out * t + g3() * 1.5, y, z0 + Math.sin(a) * out * t * 0.6 + g3() * 1.5, 2.2 + 3.8 * r(), 0.10 + 0.13 * r(), 0.15 + 0.2 * r()); }
  }
  // spindrift off the crest, blown back
  for (let i = 0; i < 2600 * amount; i++) { const t = 0.12 + 0.6 * Math.sqrt(r()), H = WAVE.height * S(t, 0, 0.22) * (1 - S(t, 0.55, 1)), b = Math.pow(r(), 1.6); put((t - 0.5) * WAVE.crest + g3() * 0.6, H * (0.99 + b * 0.32 * (0.4 + r())) + g3() * 0.3, 9 * (1 - t) * (1 - t) - b * 11 + 2 * r(), 0.04 + 0.12 * Math.pow(r(), 4), 0.75, 0.6 + 0.5 * r()); }
  // the torn edge of the lip, thrown forward and down
  for (let i = 0; i < 3800 * amount; i++) { const t = 0.10 + 0.42 * r(), H = WAVE.height * S(t, 0, 0.22) * (1 - S(t, 0.55, 1)), c = S(t, 0.62, 0.34), b = Math.pow(r(), 1.8), big = r() > 0.985; put((t - 0.5) * WAVE.crest + g3() * 0.5, H * ((0.44 + 0.46 * (1 - c)) - b * 0.42) + g3() * 0.35, 9 * (1 - t) * (1 - t) + H * (0.25 + 0.75 * c) + b * 1.6 + g3() * 0.35, big ? 1.1 + r() : 0.05 + 0.20 * Math.pow(r(), 4), big ? 0.22 : 0.8, 0.8 + 0.3 * r()); }
  for (let i = 0; i < 90; i++) { const t = 0.15 + 0.5 * r(), H = WAVE.height * S(t, 0, 0.22) * (1 - S(t, 0.55, 1)), b = r(); put((t - 0.5) * WAVE.crest, H * (0.98 + b * 0.16), 9 * (1 - t) * (1 - t) - b * 8, 1.6 + 2.6 * b, 0.10 * (1.1 - b), 0.2); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('drop', new THREE.Float32BufferAttribute(d, 4)); return g;
}

/** Gulls. Two flocks that sit on the sand and on the great stack until there is something to fly on. */
function birdGeometry(n, topOf) {
  const g = new THREE.InstancedBufferGeometry(), r = dice(3), seat = [], way = [], out = [[0.1, 0.12], [0.45, 0.02], [0.95, 0.16]], p = [], q = [];   // half wing: [span, sweep]
  for (const s of [-1, 1]) { const b = p.length / 3; p.push(0, 0, -0.14, 0, 0, 0.10); for (const [x, z] of out) p.push(s * x, 0, z - 0.12, s * x * 0.98, 0, z + (x > 0.9 ? -0.08 : 0.07)); for (let i = 0; i < 3; i++) { const a = b + i * 2; if (s > 0) q.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); else q.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); } }
  { const b = p.length / 3; p.push(0, 0.03, -0.32, 0.075, 0, -0.05, -0.075, 0, -0.05, 0, -0.06, -0.05, 0, 0.0, 0.34); q.push(b, b + 1, b + 3, b, b + 3, b + 2, b, b + 2, b + 1, b + 1, b + 4, b + 3, b + 2, b + 3, b + 4, b + 1, b + 2, b + 4); }
  for (let i = 0; i < n; i++) { const rock = i % 3 === 0, a = r() * 6.28, d = Math.sqrt(r()), x = rock ? -152 + Math.cos(a) * d * 9 : -352 + Math.cos(a) * d * 46, z = rock ? -209 + Math.sin(a) * d * 8 : 6 + Math.sin(a) * d * 30; seat.push(x, rock ? topOf(x, z) + 0.2 : SEA + 0.35, z, r()); way.push(rock ? -150 : -290, rock ? -215 : -60, 26 + r() * 55, SEA + 74 + r() * 62); }
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(q); g.setAttribute('seat', new THREE.InstancedBufferAttribute(new Float32Array(seat), 4)); g.setAttribute('way', new THREE.InstancedBufferAttribute(new Float32Array(way), 4)); g.instanceCount = n; return g;
}

/** Mainland to the north-east and south-east, a low island in the west. Azimuth in degrees, distance, half width, height. */
function farGeometry() {
  const p = [], q = [], r = dice(19), wave = Array.from({ length: 14 }, (_, i) => [r() * 6.28, 0.0011 * Math.pow(1.45, i), r() * 6.28]);
  const hill = (x, z) => { let s = 0, w = 0; wave.forEach(([a, f, b], i) => { const k = Math.pow(0.66, i); s += k * (1 - 1.6 * Math.abs(Math.sin((x * Math.cos(a) + z * Math.sin(a)) * f * 1.7 + b + 0.8 * Math.sin((x * Math.sin(a) - z * Math.cos(a)) * f + a)))); w += k; }); return s / w; };
  for (const [az, dist, wide, high, deep] of [[72, 3000, 27, 330, 1500], [112, 2300, 22, 210, 1300], [148, 4300, 13, 210, 1500], [-31, 5200, 11, 250, 1300], [-96, 2700, 17, 95, 900], [-128, 4600, 12, 190, 1400]]) {
    const nu = 150, nv = 26, base = p.length / 3;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const t = i / nu * 2 - 1, a = (az + t * wide) * DEG, d = dist + j / nv * deep, x = Math.sin(a) * d, z = -Math.cos(a) * d, e = Math.pow(1 - t * t, 0.7), v = j / nv, s = Math.min(1, v * 9) * (0.25 + 0.75 * Math.min(1, v * 1.7)); p.push(x, SEA - 8 + (high * (0.62 + 0.75 * hill(x, z)) * e) * s, z); }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = base + j * (nu + 1) + i, b = a + nu + 1; q.push(a, a + 1, b, b, a + 1, b + 1); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(q); g.computeVertexNormals(); return g;
}

const PIER = { x: -196, z: 214, yaw: 0.12 };
// kind (0 causeway, 1 bridge span, 2 pier head, 3 timber pier), azimuth, distance, height over the eye, yaw, pitch, roll, size
const WRECKAGE = [
  [0, 196, 208, -48, 14, -9, 12, 1.3], [3, 189, 214, -34, 24, 14, 9, 1.3], [2, 183, 236, -14, 30, 22, -31, 1.43], [0, 176, 262, 6, 48, -16, 18, 1.56], [1, 168, 318, 34, 62, 12, -14, 1.95], [3, 172, 246, 27, 80, -24, 20, 1.3], [0, 158, 430, 74, 74, 20, 10, 2.6],
  [1, 126, 270, 24, -34, 10, 16, 1.43], [2, 137, 360, 66, 20, -28, 18, 1.95], [0, 62, 520, 96, -30, 14, -20, 3.12], [2, 47, 700, 150, 15, 24, 30, 2.99], [3, 98, 190, 38, 12, -12, -16, 1.17],
  [0, -52, 250, 96, 36, -14, -12, 1.3], [1, -74, 420, 96, 58, 16, 12, 2.6], [3, -84, 210, 16, -28, 18, -10, 1.17], [2, -106, 300, 22, 8, -22, 26, 1.7], [0, -122, 520, 190, 80, 12, 16, 3.9], [0, -22, 820, 170, 22, 10, -14, 3.9], [1, 4, 1150, 250, -18, -12, 10, 3.9], [2, -140, 330, 20, 40, 18, 20, 1.56],
];
// ---------------------------------------------------------------- the world

/** The sea: rings that widen with distance. */
function seaGeometry() {
  const R = [0]; for (let r = 60; r < 6000; r *= 1.55) R.push(r); R.push(6500, 12000, 45000);
  const n = 72, p = [], q = [];
  for (const r of R) for (let i = 0; i < n; i++) p.push(Math.sin(i / n * 2 * Math.PI) * r, 0, -Math.cos(i / n * 2 * Math.PI) * r);
  for (let k = 0; k < R.length - 1; k++) for (let i = 0; i < n; i++) { const j = (i + 1) % n, a = k * n; q.push(a + i, a + j, a + n + i, a + j, a + n + j, a + n + i); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(q); return g;
}

export async function create(renderer, scene, { quality = 'high', mood = 0, onProgress } = {}) {
  installSoftShadows();
  const Q = QUALITY[quality] ?? QUALITY.high, root = new THREE.Group(), stuff = []; root.name = 'world-estuary';
  const own = (x) => { stuff.push(x); return x; }, aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const oldFog = scene.fog, clock = performance.now(), timing = {}; const lap = (k) => { timing[k] = Math.round(performance.now() - clock); };
  const half = { type: THREE.HalfFloatType };
  const skyJob = createSkyRig(renderer, scene, 'estuary', { quality, mood, probe: false, onProgress: (p) => onProgress?.(p * 0.6) });
  const filterJob = reflections(renderer);
  for (const j of [skyJob, filterJob]) j.catch(() => {});

  // --- everything that is drawn once
  const paint = new Painter(renderer), v4 = (n) => Array.from({ length: n }, () => new THREE.Vector4());
  const landU = { uColA: V(v4(8)), uColB: V(v4(8)), uCutA: V(v4(4)), uCutB: V(v4(4)), uCount: V(new THREE.Vector2()), uForm: V(new THREE.Vector4()) };
  const gridU = () => ({ uGrid: V(new THREE.Vector3()), uOrigin: V(new THREE.Vector4()) }), box = V(new THREE.Vector3(...COAST_BOX));
  const M = {
    noise: paint.material(NOISE_FRAG), ripple: paint.material(RIPPLE_FRAG), cliff: paint.material(CLIFF_FRAG), relief: paint.material(RELIEF_FRAG, { uSrc: V(null), uTile: V(36) }), copy: paint.material(COPY_FRAG, { uSrc: V(null) }), wall: paint.material(WALL_FRAG), chip: paint.material(CHIP_FRAG),
    sand: paint.material(SAND_FRAG, { uBox: box }), shore: paint.material(SHORE_FRAG, { ...landU, uBox: box, uClip: V(new THREE.Vector4()) }, { blending: THREE.CustomBlending, blendEquation: THREE.MinEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor }),
    land: paint.material(FIELD_FRAG(LAND_GLSL.concat('#define FIELD land\n')), { ...landU, ...gridU() }), wreck: paint.material(FIELD_FRAG(WRECK_GLSL.concat('#define FIELD wreck\n')), { ...landU, ...gridU(), uWhat: V(0) }), pack: paint.material(PACK_FRAG, { uSrc: V(null) }), sh: paint.material(SH_FRAG, { uHaze: V(null) }),
  };
  const sh = own(target(9, 1, { type: THREE.FloatType })), shData = new Float32Array(36);
  for (const k in M) M[k].name = `estuary.${k}`;
  await paint.compile(sh); lap('compile');
  const noise = own(tiled(1024, aniso)), ripple = own(tiled(512, aniso, half)); paint.draw(M.noise, noise); paint.draw(M.ripple, ripple);
  /** Draws a height map with colour, returns [colour, relief]. */
  const surface = (material, n, tile) => {
    const raw = target(n, n, { ...half, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping }), out = [own(tiled(n, aniso)), own(tiled(n, aniso))];
    paint.draw(material, raw); M.relief.uniforms.uSrc.value = M.copy.uniforms.uSrc.value = raw.texture; M.relief.uniforms.uTile.value = tile; paint.draw(M.copy, out[0]); paint.draw(M.relief, out[1]); raw.dispose(); return out;
  };
  const [cliffA, cliffB] = surface(M.cliff, Q.tex, 36), [wallA, wallB] = surface(M.wall, 1024, 8), [, chips] = surface(M.chip, 1024, 7.7);
  const coast = own(target(Q.coast, Q.coast, { ...half, format: THREE.RGFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }));
  paint.draw(M.sand, coast);

  // --- uniforms shared by all runtime materials
  const uniforms = { uHaze: V(null), uHazeBeta: V(null), uHazeShape: V(null), uSunDir: V(new THREE.Vector3(0, 1, 0)), uSunColor: V(null), uSkyCube: V(null) };
  const own_ = { uSH: V(Array.from({ length: 9 }, () => new THREE.Vector3())), uT: V(0), uWake: V(0), uSunLevel: V(new THREE.Vector2()), uNoiseT: V(noise.texture), uMist: V(new THREE.Vector4(0.02, 7, 0.5, 0.1)), uCliffA: V(cliffA.texture), uCliffB: V(cliffB.texture), uCliffD: V(chips.texture), uWallA: V(wallA.texture), uWallB: V(wallB.texture), uLamp: V(1), uBeam: V(0), uAngle: V(0), uFall: V(0), uAloft: V(0), uScreen: V(new THREE.Vector2(1, 1)) };
  const U = (more) => ({ ...uniforms, ...own_, ...more });
  const mirrorScene = new THREE.Scene(); mirrorScene.matrixWorldAutoUpdate = false;
  const made = new Map();                                                          // one material per shader where nothing differs
  /** Adds geometry to the scene and to the mirror picture, which uses a plainer version of the same shader. */
  function place(geometry, vertexShader, fragmentShader, extra, opt = {}) {
    own(geometry);
    const key = fragmentShader.length + vertexShader.length + JSON.stringify(opt.defines ?? 0), make = (defines) => { const k = key + Object.keys(defines); return extra || !made.has(k) ? (made.set(k, own(new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms: U(extra), defines: { ...opt.defines, ...defines }, toneMapped: false, ...opt.material }))), made.get(k)) : made.get(k); };
    const body = (material) => { const o = opt.at ? new THREE.InstancedMesh(geometry, material, opt.at.length) : opt.points ? new THREE.Points(geometry, material) : new THREE.Mesh(geometry, material); o.matrixAutoUpdate = false; o.name = opt.name ?? ''; if (opt.order) o.renderOrder = opt.order; if (opt.loose) o.frustumCulled = false; opt.at?.forEach((m, i) => o.setMatrixAt(i, m)); if (opt.at) { o.computeBoundingSphere(); own(o); } return o; };
    const mesh = body(make({})); root.add(mesh);
    if (opt.mirror !== false) mirrorScene.add(body(make({ MIRROR: 1 })));
    return mesh;
  }

  // --- rock
  let n = 0;
  for (const L of LAND) {
    L.cols.forEach((c, i) => { landU.uColA.value[i].set(c[0], c[1], c[2], c[3]); landU.uColB.value[i].set(Math.cos(c[4] * DEG), Math.sin(c[4] * DEG), c[5], 0); });
    L.cuts.forEach((c, i) => { landU.uCutA.value[i].set(c[0], c[1], c[2], 0); landU.uCutB.value[i].set(c[3] * DEG, c[4], c[5], c[6]); });
    landU.uCount.value.set(L.cols.length, L.cuts.length); landU.uForm.value.set(L.tilt[0], L.tilt[1], 40 + n * 137, 0);
    M.shore.uniforms.uClip.value.set(L.box[0] - 30, L.box[2] - 30, L.box[3] + 30, L.box[5] + 30); paint.draw(M.shore, coast);
    const g = await sculpt(paint, M.land, M.pack, L.box, L.voxel * Q.voxel); g.translate(0, SEA, 0);
    place(g, VERT_ROCK, FRAG_ROCK, { uKind: V(new THREE.Vector3(L.pale, (n * 0.37) % 1, Math.max(...L.cols.map((c) => c[5])))) }, { name: L.id });
    onProgress?.(0.6 + 0.3 * ++n / LAND.length);
  }
  lap('rock');

  // --- Sallow Light
  const roofOf = (id) => { const p = root.children.find((o) => o.name === id).geometry.attributes.position, cells = new Map(), c = 1.6 * Math.max(1, Q.voxel); for (let i = 0; i < p.count; i++) { const k = Math.round(p.getX(i) / c) * 4096 + Math.round(p.getZ(i) / c); if (!(cells.get(k) > p.getY(i))) cells.set(k, p.getY(i)); }
    return (x, z) => { const a = Math.floor(x / c), b = Math.floor(z / c), f = x / c - a, g = z / c - b, at = (i, j) => { const k = (a + i) * 4096 + b + j; return cells.get(k) ?? cells.get(k + 1) ?? cells.get(k - 1) ?? cells.get(k + 4096) ?? cells.get(k - 4096) ?? SEA; }; return (at(0, 0) * (1 - f) + at(1, 0) * f) * (1 - g) + (at(0, 1) * (1 - f) + at(1, 1) * f) * g; }; };
  const turf = roofOf('point'), house = lighthouse((x, z) => turf(x, z) - SEA); house.geometry.translate(0, SEA, 0); place(house.geometry, VERT_OBJ, FRAG_OBJ, null, { name: 'sallow' });
  const lampY = SEA + house.top + LIGHT.lamp;
  { const k = new Kit(); k.turn([[0.05, -1.1, [1, 0.86, 0.62], KIND.lamp], [0.62, -0.7, [1, 0.86, 0.62], KIND.lamp], [0.62, 0.7, [1, 0.86, 0.62], KIND.lamp], [0.05, 1.1]], 16); const g = k.build(); g.translate(LIGHT.x, lampY, LIGHT.z); place(g, VERT_OBJ, FRAG_OBJ.replace('* uLamp', '* uLamp * uFlash').replace('uniform float uLamp;', 'uniform float uLamp, uFlash;'), { uFlash: V(1) }, { name: 'lamp', order: 1, material: { depthTest: true, polygonOffset: true, polygonOffsetFactor: -400, polygonOffsetUnits: -400 } }); }
  const add = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor };
  { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([LIGHT.x, lampY, LIGHT.z + 2.6], 3)); place(g, VERT_HALO, FRAG_HALO, { uFlash: root.children.at(-1).material.uniforms.uFlash }, { name: 'halo', points: true, loose: true, mirror: false, order: 21, material: add }); }
  const beamG = new THREE.CylinderGeometry(8, 0.6, 520, 40, 24, true); beamG.rotateX(Math.PI / 2).translate(0, 0, 261); { const a = beamG.attributes.uv, q = beamG.attributes.position; for (let i = 0; i < a.count; i++) a.setY(i, q.getZ(i) / 521); }
  beamG.rotateX(-2.4 * DEG);                                                     // the eye is level with the lamp: a level beam would hide in the horizon
  const beams = [0, Math.PI].map((turn) => { const g = turn ? beamG.clone().rotateY(turn) : beamG, m = place(g, VERT_BEAM, FRAG_BEAM, null, { name: 'beam', mirror: false, order: 20, loose: true, material: { ...add, side: THREE.DoubleSide } }); m.position.set(LIGHT.x, lampY, LIGHT.z); m.updateMatrix(); return m; });

  // --- what the gale was carrying. [kind, azimuth, distance, height over the eye, yaw, pitch, roll, size]
  const kinds = [];
  for (let i = 0; i < 3; i++) {
    M.wreck.uniforms.uWhat.value = i; landU.uForm.value.set(0, 0, 0, 0); const b = [[-18, -7, -5.5, 18, 2, 5.5], [-16, -8, -4.5, 16, 2, 4.5], [-5.5, -10, -5.5, 5.5, 10, 5.5]][i], g = await sculpt(paint, M.wreck, M.pack, b, 0.34 * Math.max(1, Q.voxel)); own(g);
    const n = g.attributes.position.count, tint = new Uint8Array(n * 4); for (let j = 0; j < n; j++) { tint[j * 4] = 255 * Math.sqrt(STONE[0]); tint[j * 4 + 1] = 255 * Math.sqrt(STONE[1]); tint[j * 4 + 2] = 255 * Math.sqrt(STONE[2]); g.attributes.aux.array[j * 4 + 2] = KIND.masonry; g.attributes.aux.array[j * 4 + 1] = 0; }
    g.setAttribute('tint', new THREE.BufferAttribute(tint, 4, true)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2)); kinds.push(g);
  }
  kinds.push(own(pier(21, 1)));
  const at = (az, d, up, yaw, pitch, roll, s) => new THREE.Matrix4().compose(new THREE.Vector3(Math.sin(az * DEG) * d, up, -Math.cos(az * DEG) * d), new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch * DEG, yaw * DEG, roll * DEG, 'YXZ')), new THREE.Vector3(s, s, s));
  const spots = kinds.map(() => []), rd = dice(77), gale = new THREE.Vector3(0.84, 0.16, -0.52).normalize(), rocks = [], planks = [];
  for (const [k, az, d, up, yaw, pitch, roll, s] of WRECKAGE) {
    const m = at(az, d, up, yaw, pitch, roll, s); spots[k].push(m); const o = new THREE.Vector3().setFromMatrixPosition(m), n = Math.round((k === 3 ? 5 : 15) * Q.bits), w = Math.round((k === 3 ? 13 : 3) * Q.bits);
    // what broke off hangs behind it, small pieces furthest
    for (let i = 0; i < n + w; i++) { const e = Math.pow(rd(), 1.5), t = (4 + e * 52) * s, side = () => (rd() + rd() - 1) * (4 + t * 0.22), v = o.clone().addScaledVector(gale, t * (rd() < 0.75 ? -1 : 0.45)).add(new THREE.Vector3(side(), side() * 0.8, side())), z = i < n ? s * (0.25 + 1.7 * Math.pow(rd(), 3)) * (1.15 - e * 0.7) : 0.8 + 0.5 * rd();
      (i < n ? rocks : planks).push(new THREE.Matrix4().compose(v, new THREE.Quaternion().setFromEuler(new THREE.Euler(rd() * 6.28, rd() * 6.28, rd() * 6.28)), i < n ? new THREE.Vector3(z * (0.7 + rd() * 0.7), z * (0.5 + rd() * 0.5), z) : new THREE.Vector3(z, z, z))); }
  }
  kinds.forEach((g, i) => place(g, VERT_OBJ, FRAG_OBJ, null, { name: `wreck${i}`, at: spots[i], defines: i < 3 ? { SCULPT: 1 } : {} }));
  place(rubble(), VERT_OBJ, FRAG_OBJ, null, { name: 'rubble', at: rocks, defines: { SCULPT: 1 } }); place(plank(), VERT_OBJ, FRAG_OBJ, null, { name: 'planks', at: planks });
  // the pier they came from still stands, as far as it goes
  place(pier(4, 0.12), VERT_OBJ, FRAG_OBJ, null, { name: 'pier', at: [0, 1, 2, 3].map((i) => new THREE.Matrix4().makeRotationY(PIER.yaw).setPosition(PIER.x + Math.cos(PIER.yaw) * 33.6 * i, SEA + 6.2, PIER.z - Math.sin(PIER.yaw) * 33.6 * i)) });

  // --- the wave, its spray, the gulls, the far shore
  const clear = { transparent: true, depthWrite: false }, waveAt = (m) => { m.position.set(WAVE.x, 0, WAVE.z); m.rotation.y = WAVE.yaw; m.updateMatrix(); };
  const stackTop = roofOf('stacks');
  for (const o of [place(waveGeometry(), VERT_WAVE, FRAG_WAVE, null, { name: 'wave', order: 6, material: { transparent: true, side: THREE.DoubleSide } }), place(sprayGeometry(Q.spray), VERT_SPRAY, FRAG_SPRAY, null, { name: 'spray', points: true, order: 7, loose: true, material: clear })]) waveAt(o);
  for (const o of mirrorScene.children) if (o.name === 'wave' || o.name === 'spray') waveAt(o);
  place(birdGeometry(66, stackTop), VERT_BIRD, FRAG_BIRD, null, { name: 'gulls', loose: true, mirror: false, material: { side: THREE.DoubleSide } });
  place(farGeometry(), VERT_FAR, FRAG_FAR, null, { name: 'far', loose: true });
  lap('built');

  // --- sea
  const mirror = own(new THREE.WebGLRenderTarget(16, 16, { ...half, samples: Q.samples, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true }));
  const rings = v4(6), seaU = { uMirrorT: V(mirror.texture), uMirrorM: V(new THREE.Matrix4()), uUseMirror: V(1), uFoam: V(new THREE.Vector4(WAVE.x - 8, WAVE.z + 22, 46, 40)), uCoast: V(coast.texture), uCoastBox: box, uRipple: V(ripple.texture), uRing: V(rings) };
  const sea = place(seaGeometry(), VERT_SEA, FRAG_SEA, seaU, { name: 'sea', mirror: false }); sea.position.y = SEA; sea.updateMatrix(); sea.frustumCulled = false; sea.renderOrder = 5;

  // compile while the sky is still being painted, so that the first frame does not hitch
  const oldTarget = renderer.getRenderTarget(); renderer.setRenderTarget(sh);
  const warm = Promise.all([renderer.compileAsync(root, new THREE.PerspectiveCamera()), renderer.compileAsync(mirrorScene, new THREE.PerspectiveCamera())]); renderer.setRenderTarget(oldTarget);

  const rig = await skyJob; Object.keys(uniforms).forEach((k) => { for (const m of stuff) if (m.uniforms?.[k]) m.uniforms[k] = rig.uniforms[k]; });
  lap('sky');
  tuneSunShadow(rig.sun, quality, { extent: 36, near: 1, far: 300, radius: 2.5 });
  const fog = scene.fog = new THREE.FogExp2(0x000000, 0.0032), grade = { exposure: 1, contrast: 1, saturation: 1, tint: [1, 1, 1], bloom: 0.05, vignette: 0.18 };

  // Reflections and ambient light for the stage: the sky baker knows nothing below the horizon, but a glass ball sees
  // the sea in its lower half. So draw sky, sea and rock from the middle of the course once per mood.
  const around = new THREE.Scene(), pmrem = await filterJob; around.matrixWorldAutoUpdate = true; let env = null;
  function bakeSurroundings() {
    const s = rig.sky.mesh, disc = s.material.uniforms.uDiscColor, keep = disc.value, level = own_.uSunLevel.value.y, twin = new THREE.Mesh(sea.geometry, sea.material), rock = mirrorScene.children.filter((o) => LAND.some((l) => l.id === o.name));
    twin.position.y = SEA; twin.frustumCulled = false; twin.renderOrder = 5; around.add(s, twin, ...rock); disc.value = new THREE.Vector3(); own_.uSunLevel.value.y = 0; seaU.uUseMirror.value = 0;   // the sun itself is a light, not a picture
    const old = env, sm = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false;
    env = pmrem.fromScene(around, 0, 0.5, 9000, { size: Q.env }); renderer.shadowMap.autoUpdate = sm;
    disc.value = keep; own_.uSunLevel.value.y = level; seaU.uUseMirror.value = 1; around.clear(); scene.add(s); mirrorScene.add(...rock);
    scene.environment = env.texture; old?.dispose();
  }

  /** Everything that follows from the sky: light on matt surfaces, fog, mist, grade. */
  async function relight(m) {
    const s = rig.sky, d = new THREE.Vector3(), c = new THREE.Color(), sum = new THREE.Color(0, 0, 0);
    M.sh.uniforms.uHaze.value = s.haze; paint.draw(M.sh, sh);
    await renderer.readRenderTargetPixelsAsync(sh, 0, 0, 9, 1, shData);
    own_.uSH.value.forEach((v, i) => v.set(shData[i * 4], shData[i * 4 + 1], shData[i * 4 + 2]).multiplyScalar(SH_SCALE[i]));
    own_.uSunLevel.value.set(sunLevel(s.sunDir), s.keyKind === 'sun' ? 1 : 0);
    for (let i = 0; i < 8; i++) { s.horizonColor(d.set(Math.sin(i * 0.785), 0, -Math.cos(i * 0.785)), c); sum.r += c.r / 8; sum.g += c.g / 8; sum.b += c.b / 8; }
    fog.color.copy(sum);
    const day = THREE.MathUtils.smoothstep(m, 0.3, 1); const low = Math.exp(-(((m - 0.42) / 0.17) ** 2));                             // the sun on the horizon: all orange, sky bright, ground dark
    grade.exposure = 1.55 + 0.05 * day - 0.12 * low; grade.contrast = 1.04 - 0.06 * low; grade.saturation = 0.96 - 0.10 * low;
    bakeSurroundings();
    own_.uLamp.value = 9 - 6 * day; own_.uBeam.value = 0.6 * (1 - THREE.MathUtils.smoothstep(m, 0, 0.75)) + 0.006;
    own_.uMist.value.set(0.016 - 0.005 * day, 6.5, 0.45 + 0.05 * day, 0.10);
  }
  await warm; await relight(mood);

  // --- the mirror picture: the scenery as seen from below the sea
  const eye = new THREE.PerspectiveCamera(), p = new THREE.Vector3(), q3 = new THREE.Vector3(), buf = new THREE.Vector2(), bias = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1), black = new THREE.Color(0), oldClear = new THREE.Color();
  eye.matrixAutoUpdate = false; const flip = new THREE.Matrix4().makeScale(1, -1, 1), turn = new THREE.Matrix4();
  function drawMirror(camera) {
    renderer.getDrawingBufferSize(buf); const w = Math.max(8, Math.round(buf.x * Q.mirror)), h = Math.max(8, Math.round(buf.y * Q.mirror)); if (mirror.width !== w || mirror.height !== h) mirror.setSize(w, h);
    // Mirror the camera in the sea, then flip its own y axis: twice mirrored is a proper rotation, so triangles keep their winding.
    camera.updateMatrixWorld(); turn.makeScale(1, -1, 1).setPosition(0, 2 * SEA, 0); eye.matrixWorld.copy(turn).multiply(camera.matrixWorld).multiply(flip); eye.matrixWorldInverse.copy(eye.matrixWorld).invert();
    eye.projectionMatrix.copy(camera.projectionMatrix); eye.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
    seaU.uMirrorM.value.copy(bias).multiply(eye.projectionMatrix).multiply(eye.matrixWorldInverse);
    const old = renderer.getRenderTarget(), alpha = renderer.getClearAlpha(), ac = renderer.autoClear, sm = renderer.shadowMap.autoUpdate; renderer.getClearColor(oldClear);
    renderer.setClearColor(black, 0); renderer.autoClear = true; renderer.shadowMap.autoUpdate = false; renderer.setRenderTarget(mirror); renderer.render(mirrorScene, eye);
    renderer.setRenderTarget(old); renderer.setClearColor(oldClear, alpha); renderer.autoClear = ac; renderer.shadowMap.autoUpdate = sm;
  }
  eye.matrixWorldAutoUpdate = false;

  const last = new THREE.Vector3(), flash = root.children.find((o) => o.name === 'lamp').material.uniforms.uFlash; let gone = false;
  const RINGS = [[-22, -95, 17, 0], [34, -132, 23, 6], [-60, -150, 19, 11], [70, 40, 21, 3], [-58, 74, 26, 9], [12, 130, 18, 14]];
  const world = {
    root, sun: rig.sun, rig, grade, timing, mood, uniforms: own_, mirror, fog,
    async setMood(m) { world.mood = m; await rig.setMood(m); if (world.mood !== m || gone) return; await relight(m); },
    update(dt, t, camera, focus) {
      if (focus) last.copy(focus);
      followSun(rig.sun, last, rig.sky.sunDir, 150);
      own_.uT.value = t;
      for (let i = 0; i < 6; i++) { const r = RINGS[i], a = (t + r[3]) % r[2] / r[2]; rings[i].set(r[0], r[1], a * 34, 0.030 * Math.pow(1 - a, 1.6) * Math.min(1, a * 12)); }
      // the lamp turns once in 24 s: a flash every 12
      const a = (t * Math.PI / 12) % (2 * Math.PI), ex = camera.position.x - LIGHT.x, ez = camera.position.z - LIGHT.z, on = Math.abs(ex * Math.sin(a) + ez * Math.cos(a)) / Math.hypot(ex, ez); own_.uAngle.value = a;
      flash.value = 1 + 14 * Math.pow(on, 700);
      // spray falls and gulls rise from the moment the wind returns, not with its strength
      if (own_.uWake.value > 0.02) { own_.uFall.value += dt * 0.55; own_.uAloft.value += dt; } else own_.uFall.value = own_.uAloft.value = 0;
      own_.uScreen.value.copy(renderer.getDrawingBufferSize(buf));
      drawMirror(camera);
    },
    wake(k) { own_.uWake.value = k; },
    dispose() { gone = true; scene.remove(root); if (scene.environment === env?.texture) scene.environment = null; env?.dispose(); scene.fog = oldFog; rig.dispose(); for (const x of stuff) x.dispose(); paint.dispose(); },
  };
  scene.add(root); lap('total'); onProgress?.(1);
  return world;
}
export default create;
