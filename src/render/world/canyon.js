// The Long Ground: red plateau country at the end of the day, with the dust of the last gale still hanging in it.
//
// Everything is made on the GPU at load:
//   1. PLAN    three nested square maps (1, 4 and 16 km wide) of the land: formations built from one shared
//              staircase of hard and soft beds, so every cliff and bench lies at the same height everywhere.
//   2. CARVE   gullies, ledges, washes, the slot and the wagon road on top of the plan.
//   3. MESH    one polar grid around the origin (the player never leaves the middle). A few hundred relaxation passes
//              slide its vertices towards cliffs until all cells look about the same size from the course, then
//              the rock is pushed sideways into ledges and blocks, which a plain height field cannot do.
//   4. LIGHT   for the current sun: shadow height (above it a point is sunlit), ambient occlusion, the dust between
//              the course and every point, tree shadows, dust cards. Only this part is redone by setMood().
// Per frame there is one terrain shader, a few instanced draws, and nothing is allocated.
//
// SPACE: metres, azimuth like a compass, 0 = -Z, 90 = +X. The sun sets at azimuth -62; see DAY for its way there.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { AERIAL_GLSL, NOISE_GLSL, createSkyRig } from './sky.js';
import { gpuDone, reflections } from './gpu.js';

const DEG = Math.PI / 180, TAU = Math.PI * 2;
const QUALITY = { // map: texels per level; cols, rows: terrain mesh; tile: detail textures; relax: passes at full size
  low: { map: 1024, cols: 1536, rows: 512, tile: 512, relax: 20, shade: 1024, scrub: 10000, trees: 1100, rocks: 500, motes: 0 },
  medium: { map: 1536, cols: 2304, rows: 768, tile: 1024, relax: 24, shade: 2048, scrub: 30000, trees: 2000, rocks: 900, motes: 500 },
  high: { map: 2048, cols: 3072, rows: 1024, tile: 1024, relax: 32, shade: 4096, scrub: 60000, trees: 3200, rocks: 1400, motes: 900 },
  ultra: { map: 2048, cols: 4608, rows: 1280, tile: 2048, relax: 40, shade: 4096, scrub: 90000, trees: 4200, rocks: 2000, motes: 1400 },
};
const HALF = [512, 2048, 8192];          // half width of the three maps
const SECTORS = 24, R0 = 40, RMAX = 8000; // mesh radius r(s) = R0 * (exp(K * s) - 1)
const FLOOR = -72;

// ---------------------------------------------------------------- the lie of the land

const polar = (az, dist) => [Math.sin(az * DEG) * dist, -Math.cos(az * DEG) * dist];
/**
 * One formation. `along` is the half length, `across` the half width of the foot of its main cliff (height 4),
 * `lie` the compass direction of its long axis, `top` its cap. Tops on bed boundaries look right: -14.4 (white bench), 78, 112, 232.
 * `wear` scales how much its outline wanders; keep it small for spires.
 */
const rock = (az, dist, along, across, lie, top, wear = 1) => { const [x, z] = polar(az, dist); return { a: [x, z, along, across], b: [Math.sin(lie * DEG), -Math.cos(lie * DEG), top, wear] }; };
const FORMATIONS = [
  // ahead: calm. One pair of buttes off the axis, a low bench with the wind pump, a far plateau
  rock(15, 830, 58, 44, 60, 112, 0.5), rock(8.5, 905, 13, 10, 20, 66, 0.06), rock(25, 1080, 40, 30, 10, 84, 0.4), rock(-4, 1750, 90, 60, 80, 112, 0.7),
  rock(-31, 335, 125, 44, -36, -14.4, 0.45), rock(-17, 3500, 560, 260, 70, 112, 1.2), rock(4, 5200, 900, 400, 95, 112, 1.4), rock(27, 4200, 700, 400, 110, 150, 1.2),
  // right: the great wall, front-lit
  rock(66, 650, 400, 190, 164, 112, 1), rock(48, 480, 60, 36, 40, 84, 0.45), rock(83, 1250, 700, 330, 170, 232, 1.2), rock(40, 1500, 160, 90, 20, 112, 1),
  // right behind: ranks of fins on a bench
  rock(118, 470, 175, 150, 30, -14.4, 0.5),
  ...[-3, -2, -1, 0, 1, 2, 3].map((i) => { const [x, z] = polar(118, 480); const c = polar(120, 40 * i); return { a: [x + c[0] + (i % 2) * 14, z + c[1], 125 - 13 * Math.abs(i) + (i & 1) * 18, 14 + ((i * 5 + 21) % 4)], b: [Math.sin(30 * DEG), -Math.cos(30 * DEG), [30, 58, 74, 66, 72, 44, 26][i + 3], 0.05] }; }),
  // behind: benches with the slot, the switchbacks, the high plateau
  rock(196, 215, 175, 120, 100, -43.4, 0.45), rock(172, 560, 250, 120, 85, -14.4, 0.8), rock(186, 1180, 640, 300, 95, 232, 1.2), rock(152, 900, 90, 60, 40, 112, 0.7),
  // left behind: thin towers against the light
  rock(-128, 430, 16, 14, 10, 84, 0.05), rock(-122.5, 445, 13, 12, 70, 58, 0.05), rock(-137, 475, 36, 19, 95, 74, 0.05), rock(-133, 520, 120, 90, 60, -14.4, 0.5),
  // left: a shadowed headland, and layers of mesas towards the sun
  rock(-110, 720, 260, 130, 60, 112, 0.9), rock(-92, 1700, 420, 200, 70, 112, 1), rock(-81, 2500, 300, 160, 30, 84, 1), rock(-73, 3800, 420, 200, 40, 84, 1), rock(-53, 3500, 300, 120, 20, 78, 0.8), rock(-46, 2100, 130, 70, 50, 84, 0.8), rock(-38, 3000, 500, 200, 60, 112, 1),
  rock(-152, 1500, 260, 150, 20, 112, 1),
];
/** Smooth line through points given as [azimuth, distance]. */
const line = (n, ...pts) => new THREE.CatmullRomCurve3(pts.map(([a, d]) => { const [x, z] = polar(a, d); return new THREE.Vector3(x, 0, z); }), false, 'centripetal').getPoints(n - 1).map((v) => new THREE.Vector2(v.x, v.z));
const RIVER = line(56, [146, 4200], [139, 2500], [148, 1500], [134, 1000], [146, 640], [138, 300], [100, 150], [60, 70], [-30, 62], [-75, 150], [-62, 300], [-76, 520], [-60, 820], [-66, 1300], [-58, 2000], [-64, 3000], [-60, 5200], [-62, 7600]);
const SLOT = line(40, [152, 128], [166, 112], [176, 150], [187, 128], [196, 165], [206, 140], [214, 190], [205, 235], [213, 300], [206, 345]);
const ROAD = line(64, [-46, 1500], [-38, 900], [-10, 420], [30, 215], [72, 196], [96, 232], [107, 285], [119, 305], [121, 312], [109, 309], [104, 314], [106, 320], [119, 324], [123, 331], [118, 336], [107, 335], [104, 342], [109, 350], [121, 352], [124, 372], [119, 420]);

/** The bed sequence: [height at the top of the bed, tangent of its natural slope]. Hard beds stand, soft ones lie back. */
const BEDS = [[-72, 0.05], [-66, 0.1], [-58, 0.28], [-43.5, 0.55], [-40, 4], [-21, 0.62], [-14, 6], [4, 0.72], [78, 9], [84, 1.0], [112, 4.5], [150, 0.85], [232, 5], [320, 0.5]];

// ---------------------------------------------------------------- strata

/** Colour of every bed (linear albedo) with hardness in alpha, 0.18 m per texel, so all rock in the world shares one section. */
const STRATA_Y = [-110, 258];
function makeStrata() {
  const N = 2048, data = new Uint8Array(N * 4);
  let s = 7; const rnd = () => ((s = Math.imul(s ^ (s >>> 15), 2246822519) + 0x9e3779b9 | 0) >>> 0) / 4294967296;
  // [top, colour, how much thin beds vary, thickness of thin beds, second colour]
  const U = [
    [-60, [0.300, 0.128, 0.072], 0.2, 2.2, [0.38, 0.2, 0.125]], [-43.5, [0.265, 0.102, 0.058], 0.24, 2.6, [0.36, 0.175, 0.105]], [-40, [0.40, 0.235, 0.15], 0.1, 1.2, [0.45, 0.28, 0.19]],
    [-21, [0.250, 0.092, 0.052], 0.26, 2.2, [0.345, 0.155, 0.09]], [-14, [0.53, 0.40, 0.275], 0.08, 1.6, [0.47, 0.31, 0.20]], [4, [0.215, 0.092, 0.060], 0.3, 1.7, [0.36, 0.21, 0.14]],
    [30, [0.375, 0.150, 0.074], 0.1, 5, [0.42, 0.185, 0.095]], [78, [0.425, 0.182, 0.088], 0.1, 7, [0.47, 0.225, 0.12]], [84, [0.23, 0.13, 0.10], 0.2, 1.2, [0.33, 0.26, 0.21]],
    [112, [0.33, 0.145, 0.085], 0.24, 2.4, [0.46, 0.27, 0.17]], [150, [0.29, 0.18, 0.12], 0.25, 3.0, [0.40, 0.31, 0.22]], [260, [0.54, 0.36, 0.225], 0.08, 9, [0.58, 0.42, 0.28]],
  ];
  let y = STRATA_Y[0], u = 0;
  while (y < STRATA_Y[1]) {
    while (u < U.length - 1 && y >= U[u][0]) u++;
    const [, c, vary, thick, c2] = U[u], t = thick * (0.35 + 1.5 * rnd() ** 2), k = rnd(), v = 1 + (rnd() - 0.5) * 2 * vary, second = k > 0.68 ? 0.4 + 0.6 * rnd() : 0.12 * rnd();
    const top = Math.min(y + t, u < U.length - 1 ? U[u][0] : 1e9), hard = Math.min(1, Math.max(0, second * 0.7 + rnd() * 0.6));
    const a = Math.floor((y - STRATA_Y[0]) / (STRATA_Y[1] - STRATA_Y[0]) * N), b = Math.min(N, Math.ceil((top - STRATA_Y[0]) / (STRATA_Y[1] - STRATA_Y[0]) * N));
    for (let i = Math.max(a, 0); i < b; i++) {
      const f = (i - a) / Math.max(b - a, 1), foot = 1 - 0.22 * Math.exp(-f * 5) * (hard > 0.4 ? 0.3 : 1);   // a little darker where a bed meets the one below
      for (let j = 0; j < 3; j++) data[i * 4 + j] = Math.round(255 * Math.sqrt(Math.min(1, (c[j] + (c2[j] - c[j]) * second) * v * foot)));  // sqrt: 8 bits are enough in the darks
      data[i * 4 + 3] = Math.round(255 * hard);
    }
    y = Math.max(top, y + 0.05);
  }
  const t = new THREE.DataTexture(data, N, 1, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.needsUpdate = true;
  return t;
}

// ---------------------------------------------------------------- GLSL shared by bakes and materials

/** As in sky.js, but the haze cube is our own: see HAZE_FRAG. */
const AIR_GLSL = AERIAL_GLSL.replace('max(dir.y, 0.012)', 'dir.y');
const f1 = (v) => (Number.isInteger(v) ? `${v}.0` : `${v}`);
const COMMON = /* glsl */`
#define PI 3.14159265
#define TAU 6.2831853
const float R0 = ${f1(R0)}, RMAX = ${f1(RMAX)}, KR = ${Math.log(RMAX / R0 + 1)};
float radiusOf(float s) { return R0 * (exp(KR * s) - 1.0); }
vec2 dirOfU(float u) { return vec2(sin(u * TAU), -cos(u * TAU)); }
float bedCoord(float y) { return (y - ${f1(STRATA_Y[0])}) / ${f1(STRATA_Y[1] - STRATA_Y[0])}; }
`;
/** Any of the three nested maps at a point in the world. Levels cross-fade over a narrow rim. */
const LEVELS = (name, comps) => /* glsl */`
uniform sampler2D ${name}0, ${name}1, ${name}2;
${comps === 1 ? 'float' : `vec${comps}`} ${name}At(vec2 p) {
  float m = max(abs(p.x), abs(p.y)); vec4 v;
  if (m < 500.0) { v = textureLod(${name}0, p / 1024.0 + 0.5, 0.0); if (m > 440.0) v = mix(v, textureLod(${name}1, p / 4096.0 + 0.5, 0.0), (m - 440.0) / 60.0); }
  else if (m < 2000.0) { v = textureLod(${name}1, p / 4096.0 + 0.5, 0.0); if (m > 1760.0) v = mix(v, textureLod(${name}2, p / 16384.0 + 0.5, 0.0), (m - 1760.0) / 240.0); }
  else v = textureLod(${name}2, p / 16384.0 + 0.5, 0.0);
  return v.${'xyzw'.slice(0, comps)};
}`;
const WORLEY = /* glsl */`
/** x = distance to the nearest point, y = to the second, z = random id. */
vec3 worley(vec2 p) {
  vec2 i = floor(p), f = p - i; vec3 r = vec3(8.0, 8.0, 0.0);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = vec2(x, y); vec3 h = hash32(i + g); vec2 v = g + h.xy - f; float d = dot(v, v); if (d < r.x) r = vec3(d, r.x, h.z); else if (d < r.y) r.y = d; }
  return vec3(sqrt(r.xy), r.z);
}
vec3 worley(vec3 p) {
  vec3 i = floor(p), f = p - i, r = vec3(8.0, 8.0, 0.0);
  for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec3 g = vec3(x, y, z), h = hash33(i + g), v = g + h - f; float d = dot(v, v); if (d < r.x) r = vec3(d, r.x, hash13(i + g + 31.0)); else if (d < r.y) r.y = d; }
  return vec3(sqrt(r.xy), r.z);
}`;
const VERT = /* glsl */`out vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const HEAD = `precision highp float; precision highp int; precision highp sampler3D; in vec2 vUv; layout(location = 0) out vec4 o;\n${COMMON}`;

// ---------------------------------------------------------------- 1. plan

const PLAN_FRAG = HEAD + NOISE_GLSL + WORLEY + /* glsl */`
uniform float uHalf;
uniform vec4 uFa[${FORMATIONS.length}], uFb[${FORMATIONS.length}];
uniform vec2 uRiver[${RIVER.length}], uSlot[${SLOT.length}];
const vec2 BED[${BEDS.length}] = vec2[](${BEDS.map(([y, t]) => `vec2(${f1(y)}, ${f1(t)})`).join(', ')});
/** Height at distance d inside (or, negative, outside) the foot of the main cliff at height 4. */
float stairs(float d) {
  float y = 4.0, up = step(0.0, d), k = abs(d); bool done = false;
  if (up > 0.5) { for (int i = 8; i < ${BEDS.length} && !done; i++) { float run = (BED[i].x - y) / BED[i].y; done = k < run; y = done ? y + k * BED[i].y : BED[i].x; k -= run; } }
  else { for (int i = 7; i > 0 && !done; i--) { float run = (y - BED[i - 1].x) / BED[i].y; done = k < run; y = done ? y - k * BED[i].y : BED[i - 1].x; k -= run; } }
  return y;
}
float boxDist(vec2 p, vec4 a, vec4 b) {
  vec2 q = p - a.xy; q = vec2(dot(q, b.xy), dot(q, vec2(-b.y, b.x)));
  float r = min(a.z, a.w) * 0.7; vec2 e = abs(q) - a.zw + r;
  return length(max(e, 0.0)) + min(max(e.x, e.y), 0.0) - r;
}
float riverDist(vec2 p) { float d = 1e9; for (int i = 0; i < ${RIVER.length - 1}; i++) { vec2 a = uRiver[i], v = uRiver[i + 1] - a, q = p - a; d = min(d, length(q - v * clamp(dot(q, v) / dot(v, v), 0.0, 1.0))); } return d; }
float slotDist(vec2 p) { float d = 1e9; for (int i = 0; i < ${SLOT.length - 1}; i++) { vec2 a = uSlot[i], v = uSlot[i + 1] - a, q = p - a; d = min(d, length(q - v * clamp(dot(q, v) / dot(v, v), 0.0, 1.0))); } return d; }
void main() {
  vec2 p = (vUv * 2.0 - 1.0) * uHalf; float r = length(p);
  // Cliffs retreat by falling away in bites, which leaves sharp headlands between round bays.
  vec2 w = p + 26.0 * (vec2(fbm(p / 90.0, 3), fbm(p / 90.0 + 40.0, 3)) - 0.5);
  float slow = fbm(p / 260.0 + 9.0, 3) * 2.0 - 1.0;
  float bays = worley(w / 118.0).x - 0.52, small = worley(w / 41.0 + 7.0).x - 0.5, joint = worley(w / 13.0 + 3.0).x - 0.45;
  float lay = 0.72 + 0.75 * fbm(p / 170.0 + 77.0, 2);          // some slopes stand steeper than others
  // floor: a broad basin with low swells, rising towards the edges of the country
  float fl = ${f1(FLOOR)} + 9.0 * (fbm(p / 340.0 + 3.0, 4) - 0.5) + 26.0 * smoothstep(700.0, 5200.0, r) + 7.0 * (fbm(p / 900.0, 2) - 0.45) * smoothstep(300.0, 1500.0, r);
  float H = -1e3, best = -1e3;
  for (int i = 0; i < ${FORMATIONS.length}; i++) {
    vec4 a = uFa[i], b = uFb[i]; float d = -boxDist(p, a, b);
    if (d < -330.0) continue;
    float up = smoothstep(-45.0, 0.0, d + b.w * 40.0 * bays);   // the finer notches belong to the cliffs, not to the slopes below
    // and they fade towards the middle, or the flat tops would come out as badlands
    d += (b.w * (34.0 * slow + 58.0 * bays * (0.55 + 0.45 * up) + 21.0 * small * up) + min(b.w * 2.0, 1.0) * 3.2 * joint * up * up) * (1.0 - smoothstep(18.0, 105.0, d));
    float cap = b.z + min(b.w, 0.6) * 5.0 * (fbm(p / 45.0 + float(i) * 7.0, 3) - 0.4);
    if (a.w < 17.0 && a.z > 60.0) cap -= 34.0 * smoothstep(0.42, 0.72, fbm(p / 62.0 + float(i) * 5.0, 2));   // fins are gapped and stepped along their backs
    float h = stairs(d < 0.0 ? d * lay : d); h = -log(exp(-0.28 * (h - cap)) + 1.0) / 0.28 + cap;   // rounded rim
    H = max(H, h); if (b.z > 50.0) best = max(best, d);          // only a real cliff sheds a bank of rubble
  }
  // beyond the hand-made country: mesas from noise, kept low where the sun goes down
  if (r > 2300.0) {
    float az = atan(p.x, -p.y) * 57.29578, sunward = smoothstep(26.0, 9.0, abs(az + 62.0));
    float n = fbm(p / 2100.0 + 21.0, 4), d = (n - 0.53 - 0.12 * sunward) * 1900.0 + 40.0 * bays + 30.0 * slow - 700.0 * smoothstep(3300.0, 2300.0, r);
    float k = valueNoise(p / 2600.0 + 5.0), cap = mix(k < 0.35 ? 84.0 : k < 0.7 ? 112.0 : 232.0, 78.0, step(0.05, sunward));
    float h = min(stairs(d < 0.0 ? d * lay : d), cap); if (h > H) { H = h; best = max(best, d); }
  }
  // Fallen rock banks up under the cliffs in cones, highest below the bays where most of it came down.
  float cone = 1.0 - worley(w / 52.0 + 19.0).x, bank = best < 0.0 ? 1.0 + 17.0 * cone + best * (0.66 - 0.0012 * min(-best, 200.0)) : -1e3;
  float talus = smoothstep(-1.5, 2.5, bank - H) * smoothstep(-60.0, -46.0, H) * step(-6.0, H - bank + 12.0);
  float slope = best > -120.0 && best < 6.0 ? 1.0 : 0.0;
  if (slope > 0.0 && H > -60.0 && bank > H) H = mix(H, bank, 0.92); else talus = 0.0;
  H = max(H, fl) + 3.0 * exp(-abs(H - fl) * 0.35);               // soft toe
  // the wash: a flat bed of sand between cut banks, wandering, older terraces beside it
  vec2 q = p + 20.0 * (vec2(fbm(p / 60.0 + 11.0, 3), fbm(p / 60.0 + 51.0, 3)) - 0.5) + 60.0 * (vec2(fbm(p / 260.0 + 13.0, 2), fbm(p / 260.0 + 53.0, 2)) - 0.5) * smoothstep(300.0, 900.0, r);
  float dr = riverDist(q) - 5.0 * (valueNoise(p / 34.0) - 0.5), wide = 15.0 + 9.0 * valueNoise(p / 150.0 + 2.0) + 14.0 * smoothstep(300.0, 1500.0, r);
  float bed = ${f1(FLOOR - 7)} + 6.0 * smoothstep(1000.0, 6000.0, r), bank2 = bed + smoothstep(wide, wide + 5.0, dr) * 4.2 + smoothstep(wide + 20.0, wide + 27.0, dr + 16.0 * (valueNoise(p / 48.0 + 5.0) - 0.5)) * 4.0 + max(dr - wide - 30.0, 0.0) * 0.35 + max(dr - wide - 62.0 + 46.0 * (fbm(p / 64.0 + 31.0, 3) - 0.5), 0.0) * 4.0;
  H = min(H, bank2);
  // the slot: a crack a few metres wide through the low bench
  vec2 sp = p + 11.0 * (vec2(fbm(p / 26.0 + 4.0, 3), fbm(p / 26.0 + 64.0, 3)) - 0.5);
  float ds = slotDist(sp), sw = 1.9 + 3.4 * pow(valueNoise(p / 21.0 + 8.0), 2.0), cut = 1.0 - smoothstep(sw, sw + 1.4, ds);
  H = mix(H, min(H, -84.0), cut) - 2.4 * exp(-max(ds - sw, 0.0) * 0.22) * step(-55.0, H);
  o = vec4(H, talus, dr - wide, ds - sw);
}`;

// ---------------------------------------------------------------- 2. carve

const CARVE_FRAG = HEAD.replace('out vec4 o;', 'out vec4 o; layout(location = 1) out vec4 oMask;') + NOISE_GLSL + /* glsl */`
uniform sampler2D uPlan; uniform float uHalf; uniform vec2 uRoad[${ROAD.length}];
vec4 plan(vec2 p) { return textureLod(uPlan, p / (2.0 * uHalf) + 0.5, 0.0); }
/** One octave of gullies: soft stripes that run along the fall line, cell by cell. Returns height -1..1 and its gradient. */
vec3 gully(vec2 p, vec2 across) {
  vec2 i = floor(p), f = p - i; vec3 s = vec3(0.0); float w = 0.0;
  for (int y = -1; y <= 2; y++) for (int x = -1; x <= 2; x++) {
    vec2 g = vec2(x, y), v = f - g - 0.55 * (hash22(i + g) - 0.5); float k = exp(-2.4 * dot(v, v)), a = dot(v, across) * TAU;
    s += k * vec3(cos(a), -sin(a) * across * TAU); w += k;
  }
  return s / w;
}
void main() {
  vec2 p = (vUv * 2.0 - 1.0) * uHalf; float texel = uHalf * 2.0 / float(textureSize(uPlan, 0).x);
  vec4 P = plan(p); float H = P.x, e = max(4.5, texel * 1.2);
  vec2 g = vec2(plan(p + vec2(e, 0.0)).x - plan(p - vec2(e, 0.0)).x, plan(p + vec2(0.0, e)).x - plan(p - vec2(0.0, e)).x) / (2.0 * e);
  float s = length(g), soft = smoothstep(0.10, 0.5, s) * (1.0 - smoothstep(1.1, 2.4, s)) * (1.0 - 0.9 * smoothstep(8.0, 24.0, H) * smoothstep(84.0, 74.0, H)),   // massive sandstone does not gully
     gentle = smoothstep(0.004, 0.05, s) * (1.0 - soft);
  // gullies, coarse to fine; each octave feels the slope the coarser ones have made, so they branch
  float dry = smoothstep(-3.0, 6.0, P.z), sum = 0.0, total = 0.0, flow = 0.0, amp = soft * (3.6 - 1.6 * P.y) * (0.6 + 0.8 * valueNoise(p / 70.0 + 9.0)) + gentle * 0.28 * dry + 0.05, len = 31.0; vec2 grad = g, pw = p + 14.0 * (vec2(fbm(p / 55.0, 2), fbm(p / 55.0 + 9.0, 2)) - 0.5);
  for (int i = 0; i < 6; i++) {
    if (len < texel * 2.5) break;
    float gl = length(grad); vec2 across = gl > 1e-4 ? vec2(-grad.y, grad.x) / gl : vec2(1.0, 0.0);
    vec3 v = gully(pw / len + float(i) * 13.7, across);
    sum += amp * v.x; total += amp; flow += amp * max(-v.x, 0.0); grad += amp / len * v.yz * 0.9 * (soft * 0.7 + 0.35); amp *= 0.52; len *= 0.5;
  }
  H += min(sum - total * 0.8, 0.25) * dry;                         // rain only takes away: the ridges keep the old surface
  // thin hard beds make steps on the slopes wherever fallen rock has not buried them
  float thick = 3.1 + 1.6 * valueNoise(vec2(floor(H / 9.0), 3.0)), y = H + 1.5 * (fbm(p / 70.0, 2) - 0.5), st = y / thick, fr = fract(st);
  float bare = (1.0 - P.y) * smoothstep(0.38, 0.62, fbm(p / 38.0 + 30.0, 3)); float step1 = (floor(st) + smoothstep(0.28, 0.72, fr)) * thick;
  H += (step1 - y) * soft * bare * 0.85 * step(texel, 2.5);
  // bars and braids in the sand
  float inBed = 1.0 - dry; H += inBed * 1.1 * (ridged(p * vec2(0.03, 0.03) + 0.6 * fbm(p / 40.0, 2), 3) - 0.6);
  // hummocks and rubble on flat ground
  H += (1.0 - soft) * dry * (0.9 * (fbm(p / 17.0, 4) - 0.5) + 0.25 * (fbm(p / 3.7, 2) - 0.5) * step(texel, 1.0)) * (1.0 - smoothstep(1.2, 2.5, s));
  // wagon road: level across, cut into the hill
  float dw = 1e9; vec2 on = p;
  for (int i = 0; i < ${ROAD.length - 1}; i++) { vec2 a = uRoad[i], v = uRoad[i + 1] - a, c = a + v * clamp(dot(p - a, v) / dot(v, v), 0.0, 1.0); float d = distance(p, c); if (d < dw) { dw = d; on = c; } }
  float road = 1.0 - smoothstep(2.4, 6.5, dw); if (texel < 3.0) H = mix(H, 0.34 * plan(on).x + 0.33 * plan(on + vec2(6.0, 0.0)).x + 0.33 * plan(on - vec2(3.0, 5.0)).x - 0.25, road);
  o = vec4(H, 0.0, 0.0, 1.0);
  float bars = smoothstep(0.40, 0.62, fbm(p / 36.0 + 5.0, 3));
  oMask = vec4(P.y, inBed * (1.0 - 0.42 * bars), (1.0 - smoothstep(1.8, 3.4, dw)) * step(P.w, 1e8), clamp(flow * 0.3, 0.0, 1.0));
}`;

// ---------------------------------------------------------------- 3. mesh

// State: u (turns), s (0..1), height. A vertex moves to the mean of its neighbours, weighted by how large the edge to each looks
// from the course. Weights are positive, so the grid cannot fold.
const RELAX_FRAG = HEAD + LEVELS('uH', 1) + /* glsl */`
uniform sampler2D uState; uniform int uMode; uniform vec2 uSize;
vec4 at(ivec2 c) { int n = int(uSize.x), k = c.x < 0 ? -1 : c.x >= n ? 1 : 0; vec4 v = texelFetch(uState, ivec2(c.x - k * n, clamp(c.y, 0, int(uSize.y) - 1)), 0); v.x += float(k); return v; }
float heightAt(vec2 us) { return uHAt(dirOfU(us.x) * radiusOf(us.y)); }
vec3 pull(vec4 a, vec4 b) {
  float ra = radiusOf(a.y), rb = radiusOf(b.y), r = 0.5 * (ra + rb), dr = rb - ra, dh = b.z - a.z;
  float across = (b.x - a.x) * TAU * r, flat1 = clamp(75.0 / (r + 1.0), 0.16, 1.0);
  if (dh * dr < 0.0) dh *= 0.3;                                   // slopes that face away are hardly ever seen
  float seen = length(vec3(across, dr * flat1, dh)) / (r + ${f1(R0)}), cells = length((b.xy - a.xy) * uSize) + 0.05;
  float w = seen / cells + 0.02 / uSize.y;
  return vec3(b.xy, 1.0) * w;
}
void main() {
  ivec2 c = ivec2(gl_FragCoord.xy);
  if (uMode == 0) { vec2 us = vec2(float(c.x) / uSize.x, float(c.y) / (uSize.y - 1.0)); o = vec4(us, heightAt(us), 1.0); return; }
  if (uMode == 1) {  // take over a grid of half the size
    vec2 half1 = uSize * 0.5, q = vec2(float(c.x) * 0.5, float(c.y) / (uSize.y - 1.0) * (half1.y - 1.0)); ivec2 i = ivec2(floor(q)); vec2 f = q - vec2(i), a[4];
    for (int k = 0; k < 4; k++) { ivec2 d = i + ivec2(k & 1, k >> 1); bool wrap = d.x >= int(half1.x); a[k] = texelFetch(uState, ivec2(wrap ? 0 : d.x, min(d.y, int(half1.y) - 1)), 0).xy + vec2(wrap ? 1.0 : 0.0, 0.0); }
    vec2 us = mix(mix(a[0], a[1], f.x), mix(a[2], a[3], f.x), f.y); o = vec4(us, heightAt(us), 1.0); return;
  }
  vec4 m = at(c);
  if (uMode == 3) {  // last of all, whoever is highest in its column climbs to the true summit between its neighbours; otherwise small tops come out as teeth
    o = m; if (c.y == 0 || c.y == int(uSize.y) - 1) return;
    vec4 a = at(c - ivec2(0, 1)), b = at(c + ivec2(0, 1)); if (m.z < max(a.z, b.z) || m.z < 4.0) return;
    vec4 best = m; for (int i = -11; i <= 11; i++) { vec2 us = mix(m.xy, i < 0 ? a.xy : b.xy, abs(float(i)) / 12.0); float h = heightAt(us); if (h > best.z) best = vec4(us, h, 1.0); }
    if (best.z > m.z + 1.5) o = best;
    return;
  }
  if (c.y == 0 || c.y == int(uSize.y) - 1) { o = m; return; }
  vec3 s = pull(m, at(c + ivec2(1, 0))) + pull(m, at(c - ivec2(1, 0))) + pull(m, at(c + ivec2(0, 1))) + pull(m, at(c - ivec2(0, 1)));
  vec2 us = mix(m.xy, s.xy / s.z, 0.8);
  // around the origin there are no cliffs and the columns run together: leave the grid alone there
  float home = float(c.x) / uSize.x; us.x = mix(home, us.x, smoothstep(60.0, 150.0, radiusOf(m.y)));
  o = vec4(us, heightAt(us), 1.0);
}`;

const SHAPE_FRAG = HEAD + NOISE_GLSL + WORLEY + LEVELS('uH', 1) + LEVELS('uM', 4) + /* glsl */`
uniform sampler2D uState, uStrata;
/** Height without the spikes that a coarse map leaves along a rim: nothing may stand above both its neighbours. */
float blunt(vec2 p, float d) { float y = uHAt(p), y0 = y; for (int i = 0; i < 4; i++) { float a = float(i) * 0.785398; vec2 v = vec2(cos(a), sin(a)) * d; y = min(y, max(uHAt(p + v), uHAt(p - v)) + 0.8); } return mix(y0, y, smoothstep(2.0, 10.0, y0)); }
void main() {
  vec4 st = texelFetch(uState, ivec2(gl_FragCoord.xy), 0); vec2 p = dirOfU(st.x) * radiusOf(st.y); float r = length(p), y = blunt(p, clamp(r * 0.007, 4.0, 9.0)), e = max(1.2, r * 0.0035);
  vec2 g = vec2(uHAt(p + vec2(e, 0.0)) - uHAt(p - vec2(e, 0.0)), uHAt(p + vec2(0.0, e)) - uHAt(p - vec2(0.0, e))) / (2.0 * e);
  float s = length(g), steep = smoothstep(1.2, 3.0, s), far = 1.0 / (1.0 + r / 1600.0); vec2 n = s > 1e-4 ? -g / s : vec2(0.0);
  // the whole country dips a little and the beds roll: enough to keep lines from being ruled
  float bed = y + 3.0 * (fbm(p / 420.0 + 5.0, 2) - 0.5) + 0.8 * (fbm(p / 60.0 + 2.0, 2) - 0.5);
  float hard = textureLod(uStrata, vec2(bedCoord(bed), 0.5), 1.5).a, big = smoothstep(2.0, 12.0, y) * (1.0 - smoothstep(76.0, 80.0, y));
  // the massive sandstone parts along upright joints; the thin beds break into ledges
  vec3 a = worley(vec3(p.x, y * 0.22, p.y) / 17.0), b = worley(vec3(p.x, y * 0.5, p.y) / 6.3 + 9.0);
  float blocks = (a.z - 0.5) * 5.0 - 2.6 * (1.0 - smoothstep(0.0, 0.16, a.y - a.x)), chips = (b.z - 0.5) * 1.7 - 0.9 * (1.0 - smoothstep(0.0, 0.2, b.y - b.x));
  float arch = smoothstep(0.60, 0.74, fbm(vec3(p.x, y * 0.7, p.y) / 44.0, 2)) * big * smoothstep(70.0, 40.0, y);   // shallow alcoves
  float deep = smoothstep(-5.0, 0.0, uHAt(p - n * 8.0) - y);            // is there rock behind the face? thin fins would be torn to shreds
  deep *= smoothstep(0.5, 7.0, uHAt(p - n * 3.0) - y);                  // and leave the rim itself in place, or it grows teeth
  float out1 = steep * mix(0.10, 1.0, deep) * (blocks * mix(0.35, 1.0, big) + chips * smoothstep(1500.0, 500.0, r) + (hard - 0.45) * mix(4.2, 1.6, big) - 7.0 * arch) * far * mix(0.22, 1.0, smoothstep(-46.0, -8.0, y));
  p += n * out1;
  o = vec4(p.x, y - 0.12 * max(out1, 0.0), p.y, bed); }`;

// Per vertex data: normal, occlusion, recess | cover, sand, road, sunlight
const SURFACE_FRAG = HEAD.replace('out vec4 o;', 'out vec4 o; layout(location = 1) out vec4 oMask;') + LEVELS('uH', 1) + LEVELS('uM', 4) + /* glsl */`
uniform sampler2D uPos;
vec4 at(ivec2 c) { ivec2 n = textureSize(uPos, 0); return texelFetch(uPos, ivec2((c.x + n.x) % n.x, clamp(c.y, 0, n.y - 1)), 0); }
void main() {
  ivec2 c = ivec2(gl_FragCoord.xy); vec4 P = at(c); vec3 p = P.xyz; float r = length(p.xz);
  vec3 du = at(c + ivec2(1, 0)).xyz - at(c - ivec2(1, 0)).xyz, dv = at(c + ivec2(0, 1)).xyz - at(c - ivec2(0, 1)).xyz, n = cross(du, dv); n = n.y < 0.0 && length(n.xz) < 1e-6 ? vec3(0, 1, 0) : normalize(n);
  if (r < 30.0) { float e = 1.0; n = normalize(vec3(uHAt(p.xz - vec2(e, 0.0)) - uHAt(p.xz + vec2(e, 0.0)), 2.0 * e, uHAt(p.xz - vec2(0.0, e)) - uHAt(p.xz + vec2(0.0, e)))); }
  // sky seen from here: horizon angle in 12 directions
  float open = 0.0, rot = fract(sin(dot(vec2(c), vec2(12.9898, 78.233))) * 43758.5453) * 0.5;
  for (int i = 0; i < 12; i++) {
    float a = (float(i) + 0.25) / 12.0 * TAU, hz = 0.0; vec2 d = vec2(cos(a), sin(a));
    float t = 2.5; for (int j = 0; j < 14; j++) { hz = max(hz, (uHAt(p.xz + d * t) - p.y - 0.4) / t); t *= 1.5; }
    float sn = hz / sqrt(1.0 + hz * hz); open += 1.0 - sn * sn;
  }
  float ao = open / 12.0, recess = 0.0;
  // fine creases: a point that lies behind the plane of its neighbours
  for (int k = 1; k <= 3; k += 2) { vec3 m = (at(c + ivec2(k, 0)).xyz + at(c - ivec2(k, 0)).xyz + at(c + ivec2(0, k)).xyz + at(c - ivec2(0, k)).xyz) * 0.25; recess += dot(m - p, n) / (0.5 + 0.004 * r * float(k)); }
  o = vec4(n.x, n.z, ao, clamp(0.5 + 0.22 * recess, 0.0, 1.0));   // y is never negative by much; the sign is lost only under overhangs
  oMask = uMAt(p.xz);
}`;

// ---------------------------------------------------------------- 4. light

// x = height above which a point is in the sun, y = how far away the thing is that shades it
const SUN_GLSL = LEVELS('uS', 2) + /* glsl */`
uniform float uGlow;     // after sunset the light comes from half the sky and shadows all but go
uniform vec2 uSunSoft;   // half width of the penumbra per metre of throw, least half width
float sunAt(vec3 p) { vec2 s = uSAt(p.xz); float w = uSunSoft.y + s.y * uSunSoft.x; return mix(smoothstep(-w, w, p.y - s.x + 0.3), 0.72, uGlow); }
/** The same for a point in the dust. Light creeps sideways in there, so the shadow of a cliff has no edge. */
float airSun(vec2 q, float y) { return mix(smoothstep(-24.0, 24.0, y - uSAt(q).x), 0.72, uGlow); }`;
const SHADOW_FRAG = HEAD + LEVELS('uH', 1) + /* glsl */`
uniform float uHalf; uniform vec3 uToSun;
void main() {
  vec2 p = (vUv * 2.0 - 1.0) * uHalf, d = normalize(uToSun.xz); float k = uToSun.y / length(uToSun.xz), t = 1.5, S = -1e3, far = 0.0, cell = uHalf / 512.0;
  for (int i = 0; i < 330; i++) { float h = uHAt(p + d * t) - t * k; if (h > S) { S = h; far = t; } t += max(cell * 0.7, t * 0.0125); if (t > 7000.0) break; }
  o = vec4(S, far, 0.0, 1.0);
}`;
const DUST_GLSL = /* glsl */`
/** Fine dust that settled out in layers: thick over the floor, thinning upwards, in long sheets. Per metre. */
float hung(vec3 p) {
  float h = p.y + 74.0, sheets = fbm(vec3(p.x, p.y * 5.0, p.z) / 260.0 + 3.0, 3), r = length(p.xz);
  return (0.00080 * exp(-max(h, 0.0) / 15.0) + 0.00010 * exp(-max(h, 0.0) / 60.0)) * (0.10 + 3.4 * smoothstep(0.52, 0.72, sheets)) * smoothstep(60.0, 260.0, r) * (1.0 - 0.55 * smoothstep(1500.0, 5000.0, r));
}`;
// Dust between the middle of the course and every point of the land: x = what gets through, y = lit share of the dust.
const PATH_FRAG = HEAD + NOISE_GLSL + SUN_GLSL + DUST_GLSL + /* glsl */`
uniform sampler2D uPos;
void main() {
  vec3 a = vec3(0.0, 8.0, 0.0), b = texture(uPos, vUv).xyz, d = b - a; float L = length(d), T = 1.0, lit = 0.0, sum = 0.0;
  for (int i = 0; i < 40; i++) {
    float x0 = pow(float(i) / 40.0, 1.5), x1 = pow(float(i + 1) / 40.0, 1.5); vec3 p = a + d * 0.5 * (x0 + x1);
    float k = hung(p) * L * (x1 - x0), w = T * (1.0 - exp(-k)); float t = float(i) * 2.39996323; lit += w * airSun(p.xz + 42.0 * vec2(cos(t), sin(t)), p.y); sum += w; T *= exp(-k);
  }
  o = vec4(T, sum > 1e-5 ? lit / sum : 1.0, 0.0, 1.0);
}`;
// Light arriving from the whole sky, by direction of the surface. Below the horizon there is red ground instead of sky.
const IRR_FRAG = HEAD + /* glsl */`
uniform samplerCube uHaze; uniform int uFace; uniform vec3 uGroundGlow;
vec3 faceDir(vec2 q) { return normalize(uFace == 0 ? vec3(1, -q.y, -q.x) : uFace == 1 ? vec3(-1, -q.y, q.x) : uFace == 2 ? vec3(q.x, 1, q.y) : uFace == 3 ? vec3(q.x, -1, -q.y) : uFace == 4 ? vec3(q.x, -q.y, 1) : vec3(-q.x, -q.y, -1)); }
void main() {
  vec3 n = faceDir(vUv * 2.0 - 1.0), s = vec3(0.0); float w = 0.0;
  for (int i = 0; i < 400; i++) {
    float z = 1.0 - (float(i) + 0.5) / 200.0, a = float(i) * 2.39996323, q = sqrt(1.0 - z * z); vec3 d = vec3(cos(a) * q, z, sin(a) * q); float c = max(dot(n, d), 0.0);
    s += c * (z > 0.0 ? textureLod(uHaze, d, 0.0).rgb : uGroundGlow); w += c;
  }
  o = vec4(s / w, 1.0);
}`;

// Colour of far haze by direction. The sky's own haze cube repeats the horizon downwards, so one small dark cloud there draws a
// band down the whole valley. Here the horizon is smeared sideways, the more the further one looks down.
const HAZE_FRAG = HEAD + /* glsl */`
uniform samplerCube uSky; uniform int uFace; uniform vec3 uSunAt, uBlue; uniform float uDeep;
vec3 faceDir(vec2 q) { return normalize(uFace == 0 ? vec3(1, -q.y, -q.x) : uFace == 1 ? vec3(-1, -q.y, q.x) : uFace == 2 ? vec3(q.x, 1, q.y) : uFace == 3 ? vec3(q.x, -1, -q.y) : uFace == 4 ? vec3(q.x, -q.y, 1) : vec3(-q.x, -q.y, -1)); }
void main() {
  vec3 d = faceDir(vUv * 2.0 - 1.0), s = vec3(0.0); float a = atan(d.z, d.x), w = 0.0, wide = mix(0.30, 0.62, smoothstep(0.05, -0.30, d.y)), y = max(d.y * 0.45, 0.012), q = sqrt(1.0 - y * y);
  for (int i = -7; i <= 7; i++) { float t = float(i) / 7.0, k = exp(-2.5 * t * t), b = a + t * wide; s += k * textureLod(uSky, vec3(cos(b) * q, y, sin(b) * q), 0.0).rgb; w += k; }
  // Seen away from the sun the air between is lit by the blue half of the sky: far planes go pale and cool, and only the sun's quarter stays gold.
  float c = dot(normalize(d.xz), normalize(uSunAt.xz)); s /= w; float low = smoothstep(-0.03, -0.30, d.y) * uDeep; s *= 1.0 - 0.38 * smoothstep(0.55, 1.0, c) - 0.22 * low;
  o = vec4(mix(s, uBlue * dot(s, vec3(0.2126, 0.7152, 0.0722)), max(0.62 * smoothstep(0.95, 0.1, c), 0.85 * low)), 1.0);   // late in the day the valley lies in shade, and so does the air in it
}`;
// The land with all edges rubbed off, so dust thins out where it nears the ground or a cliff instead of being cut by it.
const SOFT_FRAG = HEAD + LEVELS('uH', 1) + /* glsl */`
void main() { vec2 p = (vUv * 2.0 - 1.0) * 2600.0; float s = 0.0, m = -1e3; for (int i = 0; i < 48; i++) { float a = float(i) * 2.39996323, r = 34.0 * sqrt((float(i) + 0.5) / 48.0), h = uHAt(p + r * vec2(cos(a), sin(a))); s += h; m = max(m, h); } o = vec4(mix(s / 48.0, m, 0.35)); }`;

// ---------------------------------------------------------------- detail textures (tile seamlessly)

const TILE_FRAG = HEAD + NOISE_GLSL + /* glsl */`
uniform int uKind;
vec3 ph(vec2 i, vec2 per, float s) { return hash33(vec3(mod(i, per), s)); }
float pn(vec2 p, vec2 per, float s) { p *= per; vec2 i = floor(p), f = sbbFade(p - i); return mix(mix(ph(i, per, s).x, ph(i + vec2(1, 0), per, s).x, f.x), mix(ph(i + vec2(0, 1), per, s).x, ph(i + vec2(1, 1), per, s).x, f.x), f.y); }
float pf(vec2 p, vec2 per, float s, int n) { float a = 0.5, v = 0.0, w = 0.0; for (int i = 0; i < n; i++) { v += a * pn(p, per, s + float(i)); w += a; per *= 2.0; a *= 0.55; } return v / w; }
vec3 pw(vec2 p, vec2 per, float s) { p *= per; vec2 i = floor(p), f = p - i; vec3 r = vec3(8.0, 8.0, 0.0); for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = vec2(x, y); vec3 h = ph(i + g, per, s); vec2 v = g + h.xy - f; float d = dot(v, v); if (d < r.x) r = vec3(d, r.x, h.z); else if (d < r.y) r.y = d; } return vec3(sqrt(r.xy), r.z); }
/** Rock parts along its beds and along upright joints, so it breaks like rough masonry. x = joint, y = bedding gap, z = how proud the block stands. */
vec3 courses(vec2 p, float rows, float cols, float s) {
  float y = p.y * rows, j = floor(y), f = y - j, lo, hi;
  lo = 0.30 * (ph(vec2(1.0, mod(j, rows)), vec2(1e4), s).x - 0.5); hi = 0.30 * (ph(vec2(1.0, mod(j + 1.0, rows)), vec2(1e4), s).x - 0.5);
  if (f < lo) { j -= 1.0; hi = lo; f += 1.0; hi += 1.0; lo = 0.30 * (ph(vec2(1.0, mod(j, rows)), vec2(1e4), s).x - 0.5); } else if (f > 1.0 + hi) { j += 1.0; f -= 1.0; lo = hi; hi = 1.0 + 0.30 * (ph(vec2(1.0, mod(j + 1.0, rows)), vec2(1e4), s).x - 0.5); } else hi += 1.0;
  float row = mod(j, rows), n = max(2.0, floor(cols * (0.55 + 0.9 * ph(vec2(3.0, row), vec2(1e4), s).y))), x = p.x * n + ph(vec2(2.0, row), vec2(1e4), s).z * 9.0, i = floor(x), g = x - i;
  float a = 0.5 * (ph(vec2(mod(i, n), row), vec2(1e4), s + 1.0).x - 0.5), b = 1.0 + 0.5 * (ph(vec2(mod(i + 1.0, n), row), vec2(1e4), s + 1.0).x - 0.5);
  if (g < a) { i -= 1.0; g += 1.0; b = a + 1.0; a = 0.5 * (ph(vec2(mod(i, n), row), vec2(1e4), s + 1.0).x - 0.5); } else if (g > b) { i += 1.0; g -= 1.0; a = b - 1.0; b = 1.0 + 0.5 * (ph(vec2(mod(i + 1.0, n), row), vec2(1e4), s + 1.0).x - 0.5); }
  float edge = min(g - a, b - g) * rows / n * 2.0, gap = min(f - lo, hi - f);           // both in bed heights
  return vec3(1.0 - smoothstep(0.0, 0.10, edge), 1.0 - smoothstep(0.0, 0.09, gap), ph(vec2(mod(i, n), row), vec2(1e4), s + 2.0).y);
}
void main() {
  vec2 p = vUv;
  if (uKind == 0) {  // cliff, 40 m wide and 20 m high: thin beds, upright cracks, spalled blocks
    vec2 q = p + vec2(0.010, 0.014) * (vec2(pf(p, vec2(6, 6), 60.0, 4), pf(p, vec2(6, 6), 70.0, 4)) - 0.5);
    float beds = 0.5 * pn(vec2(0.5, q.y), vec2(1, 14), 1.0) + 0.3 * pn(vec2(q.x, q.y), vec2(3, 40), 2.0) + 0.2 * pn(vec2(q.x, q.y), vec2(6, 110), 3.0);
    vec3 big = courses(q, 6.0, 7.0, 5.0), mid = courses(q + 0.37, 17.0, 20.0, 6.0), sml = courses(q + 0.11, 46.0, 52.0, 7.0);
    float gate = smoothstep(0.40, 0.62, pf(p, vec2(5, 4), 20.0, 3)), gate2 = smoothstep(0.42, 0.6, pf(p, vec2(9, 8), 26.0, 3));
    float h = 0.26 * beds + 0.20 * big.z + 0.15 * gate * mid.z + 0.07 * gate2 * sml.z + 0.26 * pf(p, vec2(16, 20), 30.0, 6);
    h -= 0.16 * big.x + 0.12 * gate * mid.x + 0.05 * gate2 * sml.x + 0.07 * mid.y * (0.4 + 0.6 * gate) + 0.06 * big.y;
    float streak = pf(p, vec2(46, 2), 40.0, 4) * 0.7 + 0.3 * pf(p, vec2(150, 3), 44.0, 3);
    o = vec4(h, streak, 0.0, 1.0);
  } else {           // ground, 28 m square: soil, gravel, stones; second channel = tufts of dry growth
    vec3 a = pw(p, vec2(60, 60), 1.0), b = pw(p, vec2(150, 150), 2.0), t = pw(p, vec2(17, 17), 3.0);
    float drift = pf(p, vec2(7, 7), 10.0, 5), fine = pf(p, vec2(64, 64), 14.0, 3), stones = smoothstep(0.45, 0.62, pf(p, vec2(5, 5), 24.0, 4));
    float h = 0.45 * drift + 0.22 * fine;
    h += stones * (0.34 * step(0.55, a.z) * sqrt(max(0.0, 1.0 - a.x * a.x * 7.0)) + 0.14 * step(0.4, b.z) * sqrt(max(0.0, 1.0 - b.x * b.x * 7.0)));
    float size = 0.10 + 0.26 * t.z * t.z, tuft = 1.0 - smoothstep(size * 0.55, size, t.x + 0.16 * (pf(p, vec2(110, 110), 34.0, 2) - 0.5));
    o = vec4(h, tuft * step(0.25, t.z), 0.0, 1.0);
  }
}`;
const TILE_NORMAL_FRAG = HEAD + /* glsl */`
uniform sampler2D uSrc; uniform vec2 uGain;
void main() {
  ivec2 c = ivec2(gl_FragCoord.xy), n = textureSize(uSrc, 0);
  #define TX(i, j) texelFetch(uSrc, (c + ivec2(i, j) + n) % n, 0).x
  vec2 g = vec2(TX(-1, 0) - TX(1, 0), TX(0, -1) - TX(0, 1)) * uGain * float(n.x) / 1024.0;
  o = vec4(clamp(g * 0.5 + 0.5, 0.0, 1.0), texelFetch(uSrc, c, 0).xy);
}`;

// ---------------------------------------------------------------- terrain material

/** Light and air for everything that stands on the land. */
const LIGHT_GLSL = /* glsl */`
uniform samplerCube uIrr; uniform vec3 uDustLight, uDustAmb;
vec3 skyLight(vec3 n) { return textureLod(uIrr, n, 0.0).rgb * vec3(1.02, 1.14, 1.42); }
/** Dust scatters forwards: dull with the sun behind you, blazing when you look into it. */
float dustPhase(float c) { return 0.42 + 1.1 * pow(max(0.5 + 0.5 * c, 0.0), 5.0) + 1.0 * pow(max(c, 0.0), 24.0); }
vec3 dustColor(vec3 dir, float lit) { return uDustLight * dustPhase(dot(dir, uSunDir)) * lit + uDustAmb + hazeColor(dir) * mix(vec3(0.62, 0.64, 0.70), vec3(0.86, 0.76, 0.66), lit); }
vec3 throughDust(vec3 col, vec2 path, vec3 dir) { return col * path.x + (1.0 - path.x) * dustColor(dir, path.y); }
`;
const LAND_VERT = /* glsl */`
precision highp sampler2D;
uniform sampler2D uPos; uniform ivec2 uGrid;
out vec3 vPos; out vec2 vUvs; out float vBed;
void main() {
  // Vertices live in a texture; the index buffer addresses it. The sector's first column travels in modelMatrix.
  int col = gl_VertexID % ${'SECT1'}, row = gl_VertexID / ${'SECT1'}, first = int(modelMatrix[3][0] + 0.5), c = first + col;
  vec4 P = texelFetch(uPos, ivec2(c % uGrid.x, row), 0); vPos = P.xyz; vBed = P.w; vUvs = (vec2(c, row) + 0.5) / vec2(uGrid);
  gl_Position = projectionMatrix * viewMatrix * vec4(P.xyz, 1.0);
  gl_Position.z = min(gl_Position.z, gl_Position.w * 0.999999);   // never cut by a near far plane
}`;
const LAND_FRAG = /* glsl */`
precision highp float; precision highp int;
in vec3 vPos; in vec2 vUvs; in float vBed;
uniform sampler2D uSurf, uMask, uSun, uPath, uStrata, uCliff, uGround, uShade;
uniform float uTime;
${COMMON}${AIR_GLSL}${LIGHT_GLSL}
layout(location = 0) out highp vec4 o;
#define gl_FragColor o
void main() {
  vec3 p = vPos, toEye = cameraPosition - p; float dist = length(toEye); vec3 dir = -toEye / dist;
  vec4 S = texture(uSurf, vUvs), M = texture(uMask, vUvs); vec2 path = texture(uPath, vUvs).xy; float sun = texture(uSun, vUvs).x;
  vec3 N = normalize(vec3(S.x, sqrt(max(1.0 - S.x * S.x - S.y * S.y, 0.0)), S.y)); float ao = S.z, recess = S.w;
  float steep = smoothstep(0.80, 0.55, N.y), sand = smoothstep(0.45, 0.95, M.y), talus = M.x * (1.0 - steep), road = M.z;
  // --- rock: every bed keeps its colour wherever it comes to the surface
  vec4 bed = texture(uStrata, vec2(bedCoord(vBed), 0.5)); vec3 rock = bed.rgb * bed.rgb;
  vec3 wash = textureLod(uStrata, vec2(bedCoord(vBed + 5.0), 0.5), 6.0).rgb; wash *= wash;     // what has crept down the slope mixes the beds above it
  vec2 w = N.xz * N.xz; w = w * w; w /= w.x + w.y + 1e-5;
  vec4 cx = texture(uCliff, vec2(p.z / 40.0, vBed / 20.0)), cz = texture(uCliff, vec2(p.x / 40.0, vBed / 20.0));
  vec4 cl = cx * w.x + cz * w.y; vec2 bx = (cx.xy * 2.0 - 1.0) * w.x, bz = (cz.xy * 2.0 - 1.0) * w.y;
  vec3 rockN = vec3(bz.x, bx.y + bz.y, bx.x);
  // --- loose ground
  vec4 g1 = texture(uGround, p.xz / 28.0), g2 = texture(uGround, mat2(0.8, 0.6, -0.6, 0.8) * p.xz / 131.0); vec2 gn = ((g1.xy * 2.0 - 1.0) * (0.35 + 0.65 * smoothstep(0.4, 0.62, g2.z)) + 0.35 * (g2.xy * 2.0 - 1.0)) * (1.0 - 0.45 * sand);
  vec3 soil = mix(vec3(0.42, 0.225, 0.135), vec3(0.52, 0.335, 0.225), g2.z), sandC = mix(vec3(0.44, 0.29, 0.195), vec3(0.52, 0.375, 0.27), g1.z);
  float bareS = smoothstep(0.93, 0.80, N.y) * (1.0 - talus) * smoothstep(0.35, 0.62, g2.z);
  soil = mix(soil, wash, 0.6 * smoothstep(0.99, 0.9, N.y)); soil = mix(soil, rock, 0.12 + 0.6 * bareS); soil *= (0.78 + 0.44 * g1.z) * (0.74 + 0.52 * g2.z);
  float tuft = max(g1.w * smoothstep(0.42, 0.62, g2.z), smoothstep(400.0, 900.0, dist) * g2.w * 0.9) * (1.0 - sand) * (1.0 - road) * (1.0 - steep) * (1.0 - 0.6 * talus);
  soil = mix(soil, vec3(0.20, 0.185, 0.115), tuft * 0.75);
  soil = mix(soil, sandC, sand); soil = mix(soil, vec3(0.47, 0.285, 0.185), road * 0.65);
  // --- desert varnish: black films where rain runs down from the rims
  float streak = textureLod(uCliff, vec2(vUvs.x * 13.0, p.y / 420.0), 1.0).w * 0.6 + 0.4 * texture(uCliff, vec2(vUvs.x * 41.0, p.y / 260.0)).w;
  float varnish = smoothstep(0.50, 0.66, streak) * smoothstep(0.62, 0.3, N.y) * smoothstep(-2.0, 14.0, p.y);
  rock *= (0.62 + 0.72 * cl.z) * (0.72 + 0.56 * recess);
  rock = mix(rock, rock * vec3(0.30, 0.25, 0.27) + 0.008, varnish * 0.72);
  vec3 alb = mix(soil, rock, steep);
  N = normalize(N + mix(vec3(gn.x, 0.0, gn.y) * 0.42, rockN * 1.1, steep));
  // --- light
  vec2 foot = texture(uShade, p.xz / 1800.0 + 0.5).xy; sun *= foot.x; ao *= foot.y;                                      // trees, stones, poles
  float nl = max(dot(N, uSunDir), 0.0), cav = mix(0.75 + 0.5 * g1.z, 0.55 + 0.8 * cl.z, steep) * (0.55 + 0.9 * recess);
  float around = textureLod(uSun, vUvs, 5.0).x;                                      // how much of the land nearby is lit
  vec3 L = uSunColor * (nl * sun / PI) + skyLight(normalize(N + vec3(0.0, 1.0 - ao, 0.0))) * ao * min(cav, 1.15);
  L += uSunColor * vec3(0.34, 0.155, 0.08) * around * (0.10 + 0.14 * (1.0 - N.y)) * (1.2 - ao * 0.6) * uSunDir.y * 2.2;   // red light thrown back by lit ground
  vec3 col = alb * L;
  col = throughDust(col, path, dir);
  o = vec4(aerial(col, p, cameraPosition), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// ---------------------------------------------------------------- things that stand on the land

/** Ground height, sunlight and dust for vertex shaders, so nothing has to be read back to place an instance. */
const STAND_GLSL = NOISE_GLSL + LEVELS('uH', 1) + LEVELS('uM', 4) + SUN_GLSL + DUST_GLSL + /* glsl */`
vec2 pathTo(vec3 b) {
  vec3 a = vec3(0.0, 8.0, 0.0), d = b - a; float L = length(d), T = 1.0, lit = 0.0, sum = 0.0;
  for (int i = 0; i < 6; i++) { float x0 = float(i) / 6.0, x1 = float(i + 1) / 6.0; vec3 p = a + d * 0.5 * (x0 + x1); float k = hung(p) * L / 6.0, w = T * (1.0 - exp(-k)); lit += w * airSun(p.xz, p.y); sum += w; T *= exp(-k); }
  return vec2(T, sum > 1e-5 ? lit / sum : 1.0);
}
vec3 groundN(vec2 p, float e) { return normalize(vec3(uHAt(p - vec2(e, 0.0)) - uHAt(p + vec2(e, 0.0)), 2.0 * e, uHAt(p - vec2(0.0, e)) - uHAt(p + vec2(0.0, e)))); }
/** Does a plant (kind < 4) or a stone (kind 4) want to be here? luck is its own random number. */
bool rooted(vec2 p, float kind, float luck, float size) {
  vec4 m = uMAt(p); float y = uHAt(p), n = groundN(p, 2.0).y;
  if (m.y > 0.3 || m.z > 0.1 || y < -80.0) return false;
  if (kind > 3.5) return y < 16.0 && n > 0.62 && n < 0.995 && (m.x > 0.25 || luck < 0.16);
  float drop = min(min(uHAt(p + vec2(6.0, 0.0)), uHAt(p - vec2(6.0, 0.0))), min(uHAt(p + vec2(0.0, 6.0)), uHAt(p - vec2(0.0, 6.0)))); if (y - drop > 4.5) return false; // not on the very brink
  float patch1 = smoothstep(0.42, 0.60, fbm(p / 75.0 + kind * 9.0, 2)) * (0.10 + 1.25 * smoothstep(0.46, 0.60, fbm(p / 17.0 + kind * 5.0, 2))) + 0.45 * m.w; // growth follows water
  return n > (kind < 1.5 ? 0.80 : 0.72) && luck < patch1 * (1.0 - 0.6 * m.x);
}`;
/** Shared finish: sun, sky, light off the red ground, then dust and air. */
const STAND_LIGHT = AIR_GLSL + LIGHT_GLSL + /* glsl */`
vec3 stand(vec3 alb, vec3 N, float nl, float sun, float ao, vec3 p, vec2 path) {
  vec3 L = uSunColor * (nl * sun / PI) + skyLight(N) * ao + uSunColor * vec3(0.34, 0.155, 0.08) * 0.30 * uSunDir.y * sun * (0.6 - 0.4 * N.y), dir = normalize(p - cameraPosition);
  return aerial(throughDust(alb * L, path, dir), p, cameraPosition);
}`;
const OUT = 'layout(location = 0) out highp vec4 o;\n#define gl_FragColor o\n';
const ENDING = '\n  #include <tonemapping_fragment>\n  #include <colorspace_fragment>\n}';

/** Where every instance stands and how it is lit, worked out once per mood. w = size, 0 = nothing grows here | sun, dust path, kind. */
const SITE_FRAG = HEAD.replace('out vec4 o;', 'out vec4 o; layout(location = 1) out vec4 oLit;') + STAND_GLSL + /* glsl */`
uniform sampler2D uSeeds; uniform float uKindShift;
void main() {
  vec4 q = texelFetch(uSeeds, ivec2(gl_FragCoord.xy), 0); float kind = uKindShift > 3.5 ? 4.0 : uKindShift + step(uKindShift < 1.0 ? 0.62 : 0.80, fract(q.w * 3.77)); vec3 p = vec3(q.x, uHAt(q.xy), q.y);
  bool ok = q.z > 0.0 && rooted(q.xy, kind, fract(q.w * 7.31), q.z); vec2 path = ok ? pathTo(p) : vec2(1.0);
  o = vec4(p, ok ? q.z : 0.0); oLit = vec4(sunAt(p + vec3(0.0, q.z * 0.5, 0.0)), path, kind);
}`;
const SITE_GLSL = 'uniform sampler2D uSite, uSiteLit; uniform int uFirst; vec4 site(out vec4 lit) { int id = gl_InstanceID + uFirst; ivec2 c = ivec2(id % 256, id / 256); lit = texelFetch(uSiteLit, c, 0); return texelFetch(uSite, c, 0); }\n';

// Plants are pictures of small real models, taken from two heights, with their normals, so the sun lights them properly.
const PLANT_VERT = /* glsl */`
precision highp sampler2D;
in vec4 aSeed;            // x, z, size, random
uniform float uTime, uWake, uGlow; out vec3 vPos; out vec2 vUvs; out vec4 vTint; out vec2 vPath; flat out mat3 vBasis; out float vSun;
${COMMON}${SITE_GLSL}
void main() {
  vec4 lit, S = site(lit); float kind = lit.w; vec2 q = position.xy;
  gl_Position = vec4(0.0, 0.0, -2.0, 1.0); vPos = vec3(0.0); vUvs = vec2(0.0); vTint = vec4(0.0); vPath = vec2(1.0); vBasis = mat3(1.0); vSun = 0.0;
  if (S.w == 0.0) return;
  vec3 base = S.xyz - vec3(0.0, 0.06 * aSeed.z, 0.0), v = cameraPosition - base; float d = length(v); v /= d;
  float high = step(0.42, v.y);                                   // which of the two pictures
  vec3 right = normalize(vec3(v.z, 0.0, -v.x)), up = normalize(cross(v, right)); up = mix(vec3(0.0, 1.0, 0.0), up, high);
  float s = aSeed.z, sway = uWake * q.y * s * 0.035 * (sin(uTime * 3.1 + aSeed.x) + 0.6 * sin(uTime * 7.3 + aSeed.y * 1.7));
  float flip = fract(aSeed.w * 13.1) < 0.5 ? -1.0 : 1.0;
  vPos = base + right * (q.x * s * 0.72 + sway) + up * ((q.y - 0.04) * s * 1.44 * 0.75 * 1.3334);
  vUvs = vec2((kind + 0.5 + 0.5 * q.x * flip) / 4.0, (high + q.y) / 2.0); vBasis = mat3(right * flip, up, normalize(cross(right, up)));
  vSun = lit.x; vPath = lit.yz;
  vec3 leaf = kind < 0.5 ? vec3(0.150, 0.152, 0.082) : kind < 1.5 ? vec3(0.180, 0.168, 0.096) : kind < 2.5 ? vec3(0.235, 0.215, 0.150) : vec3(0.33, 0.245, 0.140);
  leaf = mix(leaf, vec3(0.25, 0.17, 0.11), 0.65 * smoothstep(70.0, 320.0, d));   // from afar the red ground shows through the twigs
  leaf *= 1.0 + 1.1 * uGlow;   // at dusk an open crown takes light from all round
  vTint = vec4(leaf * (0.72 + 0.5 * fract(aSeed.w * 23.7)), kind);
  gl_Position = projectionMatrix * viewMatrix * vec4(vPos, 1.0);
}`;
const PLANT_FRAG = /* glsl */`
precision highp float; precision highp int;
in vec3 vPos; in vec2 vUvs; in vec4 vTint; in vec2 vPath; flat in mat3 vBasis; in float vSun; uniform sampler2D uPlants;
${COMMON}${STAND_LIGHT}${OUT}
void main() {
  vec4 t = texture(uPlants, vUvs); float a = clamp((t.a - 0.42) / max(fwidth(t.a), 0.02) + 0.5, 0.0, 1.0); if (vTint.w > 2.5) { vec2 c = vec2(fract(vUvs.x * 4.0) * 2.0 - 1.0, fract(vUvs.y * 2.0) * 2.0 - 0.8); a *= smoothstep(0.95, 0.45, length(c)); } // thin stalks average out to a grey square
  if (a < 0.06) discard;
  vec2 n = t.xy * 2.0 - 1.0; vec3 N = normalize(vBasis * vec3(n, sqrt(max(1.0 - dot(n, n), 0.05))));
  float c = dot(N, uSunDir), nl = max(c, 0.0) * 0.8 + 0.2 * max(0.6 + 0.4 * c, 0.0), through = pow(max(dot(normalize(vPos - cameraPosition), uSunDir), 0.0), 4.0) * 0.5;
  o = vec4(stand(vTint.rgb, normalize(N + vec3(0.0, 0.6, 0.0)), (nl + through) * (0.35 + 0.65 * t.b), vSun, 0.45 + 0.55 * t.b, vPos, vPath), a);${ENDING}`;
const ATLAS_VERT = 'in float aAo; out vec3 vN; out float vA; void main() { vN = normalMatrix * normal; vA = aAo; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
const ATLAS_FRAG = 'precision highp float; in vec3 vN; in float vA; layout(location = 0) out vec4 o; void main() { vec3 n = normalize(vN); if (n.z < 0.0) n = -n; o = vec4(n.xy * 0.5 + 0.5, vA, 1.0); }';

// Shadows of plants and stones, painted flat into one map of the ground, since the shadow map only covers the course.
const SPLAT_VERT = /* glsl */`
precision highp sampler2D; in vec4 aSeed; uniform float uStone, uFoot; uniform vec3 uToSun; out vec2 vUvs; out float vLong; out float vStone;
${COMMON}${LEVELS('uH', 1)}${SITE_GLSL}
void main() {
  vec4 lit, S = site(lit); float kind = lit.w; vec2 q = position.xy; gl_Position = vec4(0.0, 0.0, -2.0, 1.0); vUvs = vec2(0.0); vLong = 0.0; vStone = uStone;
  if (S.w == 0.0) return;
  float s = aSeed.z, tanE = uToSun.y / length(uToSun.xz); vec2 away = -normalize(uToSun.xz), side = vec2(-away.y, away.x);
  // on a slope that falls away from the sun the shadow stretches, on a rising one it shortens
  float rise = (uHAt(aSeed.xy + away * 8.0) - uHAt(aSeed.xy)) / 8.0, len = min(s * (uStone > 0.5 ? 1.1 : 1.0) / max(tanE + rise, 0.05), s * 13.0);
  vec2 p = aSeed.xy + side * q.x * s * (uStone > 0.5 ? 1.0 : 0.72) + away * (q.y * len - 0.12 * s); vLong = q.y;
  vUvs = uStone > 0.5 ? vec2(q.x, q.y) : vec2((kind + 0.5 + 0.5 * q.x) / 4.0, q.y * 0.5); gl_Position = vec4(p / 900.0, 0.0, 1.0);
  if (uFoot > 0.5) { vUvs = vec2(q.x, q.y * 2.0 - 1.0); gl_Position = vec4((aSeed.xy + vUvs * s * (uStone > 0.5 ? 1.5 : 0.85)) / 900.0, 0.0, 1.0); }
}`;
const SPLAT_FRAG = /* glsl */`
precision highp float; in vec2 vUvs; in float vLong, vStone; uniform sampler2D uPlants; uniform float uFoot; layout(location = 0) out vec4 o;   // red: shadow, green: sky lost at the foot
void main() { if (uFoot > 0.5) { float d = 1.0 - min(length(vUvs), 1.0); o = vec4(1.0, 1.0 - 0.72 * d * d * (3.0 - 2.0 * d), 1.0, 1.0); return; } float a = vStone > 0.5 ? smoothstep(1.0, 0.72, length(vec2(vUvs.x, vUvs.y))) : textureLod(uPlants, vUvs, 2.0 + 2.5 * vLong).a; o = vec4(1.0 - 0.92 * smoothstep(0.1, 0.65, a) * (1.0 - 0.35 * vLong), 1.0, 1.0, 1.0); }`;

const STONE_VERT = /* glsl */`
precision highp sampler2D; in vec4 aSeed; out vec3 vPos, vN, vRock; out vec2 vPath; out float vSun, vLow;
uniform sampler2D uStrata;
${COMMON}${SITE_GLSL}
void main() {
  gl_Position = vec4(0.0, 0.0, -2.0, 1.0); vPos = vN = vRock = vec3(0.0); vPath = vec2(1.0); vSun = vLow = 0.0;
  vec4 lit, S = site(lit); if (S.w == 0.0) return;
  float s = aSeed.z, a = aSeed.w * 97.0, b = fract(aSeed.w * 5.3) * 1.2 - 0.6; mat3 T = mat3(cos(a), 0.0, sin(a), 0.0, 1.0, 0.0, -sin(a), 0.0, cos(a)) * mat3(1.0, 0.0, 0.0, 0.0, cos(b), sin(b), 0.0, -sin(b), cos(b));
  vec3 base = S.xyz + vec3(0.0, 0.18 * s, 0.0), stretch = vec3(1.0, 0.62 + 0.4 * fract(aSeed.w * 11.0), 0.8);
  vPos = base + T * (position * stretch) * s; vN = T * normalize(normal / stretch); vLow = clamp((vPos.y - base.y) / s + 0.5, 0.0, 1.0); vSun = lit.x; vPath = lit.yz;
  float k = fract(aSeed.w * 17.0); vec3 c = textureLod(uStrata, vec2(bedCoord(k < 0.16 ? -17.0 : k < 0.3 ? 96.0 : 34.0 + 36.0 * k), 0.5), 2.0).rgb; vRock = c * c * (0.8 + 0.4 * fract(aSeed.w * 29.0));
  gl_Position = projectionMatrix * viewMatrix * vec4(vPos, 1.0);
}`;
const STONE_FRAG = /* glsl */`
precision highp float; precision highp int; in vec3 vPos, vN, vRock; in vec2 vPath; in float vSun, vLow; uniform sampler2D uCliff;
${COMMON}${STAND_LIGHT}${OUT}
void main() {
  vec4 t = texture(uCliff, vec2(vPos.x + vPos.z, vPos.y * 1.6) / 11.0); vec3 N = normalize(normalize(vN) + vec3((t.x - 0.5) * 0.9, (t.y - 0.5) * 0.9, (t.x - 0.5) * 0.9));
  o = vec4(stand(vRock * (0.46 + 0.62 * t.z), N, max(dot(N, uSunDir), 0.0), vSun, 0.35 + 0.65 * vLow, vPos, vPath), 1.0);${ENDING}`;

// Man-made things: painted per vertex, placed once on the processor
const PROP_VERT = /* glsl */`
precision highp sampler2D; in vec3 color; out vec3 vPos, vN, vCol; out vec2 vPath; out float vSun;
${COMMON}${STAND_GLSL}
void main() { vec4 p = modelMatrix * vec4(position, 1.0); vPos = p.xyz; vN = mat3(modelMatrix) * normal; vCol = color; vSun = sunAt(p.xyz + vec3(0.0, 0.3, 0.0)); vPath = pathTo(p.xyz); gl_Position = projectionMatrix * viewMatrix * p; }`;
const PROP_FRAG = /* glsl */`
precision highp float; precision highp int; in vec3 vPos, vN, vCol; in vec2 vPath; in float vSun;
${COMMON}${STAND_LIGHT}${OUT}
void main() { vec3 N = normalize(vN); if (!gl_FrontFacing) N = -N; o = vec4(stand(vCol, N, max(dot(N, uSunDir), 0.0), vSun, 0.8, vPos, vPath), 1.0);${ENDING}`;
const WIRE_VERT = 'out vec3 vPos; void main() { vPos = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }';
const WIRE_FRAG = /* glsl */`
precision highp float; precision highp int; in vec3 vPos;
${COMMON}${AIR_GLSL}${LIGHT_GLSL}${OUT}
void main() { float d = length(vPos - cameraPosition); o = vec4(aerial(vec3(0.02) + uSunColor * 0.004, vPos, cameraPosition), min(0.8, 32.0 / d));${ENDING}`; // thinner than a pixel, so it fades instead of shrinking

// ---------------------------------------------------------------- hung dust

// What the last gale was carrying. Every card is a small cloud, marched once from the middle of the course with the sun's real
// direction and its own shadow, then shown as a picture. It never moves, so nobody can tell; when the wind wakes the picture flows.
/** [kind, azimuth, distance, width, height, foot above the ground, seed, strength]. Kinds: 0 sheet, 1 billow, 2 dust devil, 3 wheel dust. */
const CARDS = [
  [0, -74, 2300, 1300, 300, 10, 1, 0.8], [0, -50, 1700, 1000, 210, 0, 2, 0.8], [0, 4, 2300, 1200, 230, 0, 3, 0.6], [1, 33, 1250, 520, 210, -14, 4, 0.75],
  [0, 21, 680, 520, 100, -10, 5, 0.55], [1, -58, 900, 420, 150, -12, 6, 0.8], [0, -80, 560, 420, 120, 14, 7, 0.65], [2, -4, 560, 150, 175, -4, 8, 1],
  [0, 47, 345, 330, 62, -6, 9, 0.5], [0, 84, 345, 280, 66, -8, 10, 0.5], [1, 132, 900, 460, 170, -12, 11, 0.75], [0, 143, 560, 380, 80, 4, 12, 0.7],
  [0, 180, 420, 420, 85, 16, 13, 0.55], [1, -152, 720, 380, 150, -10, 14, 0.7], [0, -124, 335, 270, 52, -4, 15, 0.5], [2, 137, 1050, 190, 230, -4, 16, 0.85],
];
// Behind a wagon that is no longer there: one trail over the flat before the climb, the oldest end the widest and thinnest.
{
  const from = ROAD.findIndex((p) => p.x > 180 && p.length() > 205), leg = ROAD.slice(from, from + 26).filter((p) => p.length() < 326).slice(0, 4).reverse();
  leg.forEach((p, i) => { const k = i / leg.length; CARDS.push([3, Math.atan2(p.x, -p.y) / DEG, p.length() - 2, 34 + 40 * k, 7 + 8 * k, -2.5, 30 + i * 1.7, 0.26 - 0.17 * k]); });
}
const VOLUME_FRAG = HEAD + NOISE_GLSL + /* glsl */`
uniform float uSlice;
float vn(vec3 p, float per, float s) { vec3 i = floor(p), f = sbbFade(p - i); float r = 0.0; for (int k = 0; k < 8; k++) { vec3 g = vec3(k & 1, (k >> 1) & 1, k >> 2), w = mix(1.0 - f, f, g); r += w.x * w.y * w.z * hash33(mod(i + g, per) + s).x; } return r; }
float wo(vec3 p, float per, float s) { vec3 i = floor(p), f = p - i; float d = 8.0; for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec3 g = vec3(x, y, z), v = g + hash33(mod(i + g, per) + s) - f; d = min(d, dot(v, v)); } return 1.0 - min(sqrt(d), 1.0); }
void main() {
  vec3 p = vec3(vUv, uSlice); float a = 0.5, n = 0.0, k = 6.0; for (int i = 0; i < 4; i++) { n += a * vn(p * k, k, float(i) * 40.0); a *= 0.5; k *= 2.0; }
  o = vec4(n / 0.9375, 0.62 * wo(p * 5.0, 5.0, 300.0) + 0.27 * wo(p * 10.0, 10.0, 350.0) + 0.11 * wo(p * 20.0, 20.0, 400.0), 0.0, 1.0);
}`;
const CARD_FRAG = HEAD + LEVELS('uH', 1) + SUN_GLSL + /* glsl */`
uniform sampler3D uNoise; uniform sampler2D uSoft; uniform vec4 uCard, uPlace; uniform float uFootY; uniform vec3 uLocalSun;   // kind, seed, width / height, strength | azimuth, distance, width, height
/** x -1..1 along the card, y 0..1 up, z -1..1 in depth. */
float dens(vec3 p) {
  int kind = int(uCard.x + 0.5); float asp = uCard.z, sd = uCard.y * 0.37, r0 = 0.0; vec3 q = vec3(p.x * asp, p.y, p.z * asp * 0.5);
  if (kind == 0) {        // thrown sheets: long, thin, combed by the wind, trailing fine dust below them
    float curl = sin(sd * 17.0), bend = p.y - 0.42 - 0.13 * p.x * curl - 0.08 * sin(p.x * 2.7 + sd * 9.0) - 0.12 * p.x * p.x * cos(sd * 23.0);
    vec3 w = vec3(q.x * 0.13, bend * 1.3 - q.x * 0.015, q.z * 0.35) + sd; vec4 n = textureLod(uNoise, w, 0.0), m = textureLod(uNoise, w * vec3(2.3, 3.7, 2.6) + 0.3, 0.0), k = textureLod(uNoise, w * vec3(6.0, 11.0, 6.0) + 0.7, 0.0);
    float body = bend > 0.0 ? exp(-bend * bend / 0.035) : exp(bend / 0.17), e = smoothstep(1.0, 0.30, abs(p.x)) * smoothstep(1.0, 0.4, abs(p.z)) * smoothstep(0.0, 0.2, p.y) * smoothstep(1.0, 0.7, p.y);
    r0 = max(0.0, n.x * 0.55 + m.x * 0.40 + k.x * 0.16 - 0.50 + 0.10 * body) * body * e * 6.0;
  } else if (kind == 1 || kind == 3) {        // billow: boiling front, higher at one end. Puff: the same, small and round
    bool puff = kind == 3; vec3 c = vec3(q.x / asp * 1.12, puff ? (p.y - 0.42) / 0.44 : (p.y - 0.02) / (0.62 - 0.26 * p.x), p.z * 1.05); float r = length(c), g = puff ? 0.30 : 0.42;
    vec4 n = textureLod(uNoise, q * g + sd, 0.0), m = textureLod(uNoise, q * g * 2.7 + sd * 2.0, 0.0), k = textureLod(uNoise, q * g * 6.9 + sd, 0.0);
    float f = 1.0 - r + (n.y - 0.45) * 0.95 + (m.y - 0.45) * 0.34 + (k.x - 0.5) * 0.12; r0 = smoothstep(0.02, puff ? 1.1 : 0.32, f) * smoothstep(-0.02, puff ? 0.3 : 0.06, p.y) * smoothstep(1.0, 0.7, abs(p.x)) * (puff ? 4.5 : 3.4) * (1.15 - 0.6 * p.y);
  } else {                // dust devil: a hollow rope of dust that leans, wide at the top, with a skirt
    float h = p.y, cx = 0.16 * sin(h * 3.2 + sd * 5.0) * h + 0.10 * h * h, cz = 0.10 * cos(h * 4.1 + sd) * h; vec2 v = vec2(p.x * asp - cx, p.z * asp * 0.5 - cz); float r = length(v), a = atan(v.y, v.x);
    float R = 0.020 + 0.075 * pow(h, 1.5) + 0.010 * sin(h * 23.0 + a); vec4 n = textureLod(uNoise, vec3(cos(a - h * 11.0) * 0.16, h * 0.9, sin(a - h * 11.0) * 0.16) + sd, 0.0), m = textureLod(uNoise, vec3(cos(a - h * 19.0) * 0.4, h * 3.4, sin(a - h * 19.0) * 0.4) + sd, 0.0);
    float wall = exp(-pow((r - R) / (0.45 * R + 0.012), 2.0)) + 0.4 * smoothstep(R, 0.0, r), rope = wall * smoothstep(0.34 + 0.06 * h, 0.58 + 0.06 * h, n.x * 0.5 + m.x * 0.5) * (6.0 - 3.6 * h);
    float skirt = smoothstep(0.42, 0.06, r + 0.25 * (m.y - 0.4)) * smoothstep(0.13, 0.0, h + 0.10 * (n.x - 0.5)) * 1.3; r0 = (rope * smoothstep(1.0, 0.62, h + 0.5 * (n.x - 0.5)) + skirt) * 6.0;
  }
  return r0;
}
void main() {
  // devils stand upright in a lying picture
  vec3 out3 = vec3(sin(uPlace.x), 0.0, -cos(uPlace.x)), side3 = vec3(-out3.z, 0.0, out3.x), at3 = out3 * uPlace.y; float seen = 0.0;
  at3.y = (uCard.x > 2.5 ? uHAt(at3.xz) : max(texture(uSoft, at3.xz / 5200.0 + 0.5).x, -78.0)) + uFootY;
  vec2 u = uCard.x > 1.5 && uCard.x < 2.5 ? vec2(vUv.y, vUv.x) : vUv; float asp = uCard.z, T = 1.0, lit = 0.0, amb = 0.0, st = 2.0 / 48.0, len = st * asp * 0.5;
  vec3 L = vec3(uLocalSun.x / asp, uLocalSun.y, uLocalSun.z / (asp * 0.5)); float jit = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
  for (int i = 0; i < 48; i++) {
    vec3 p = vec3(u.x * 2.0 - 1.0, u.y, 1.0 - (float(i) + jit) * st); float d = dens(p) * uCard.w; if (d < 0.004) continue;
    float s = 0.0; for (int j = 0; j < 5; j++) { float t = 0.03 + 0.05 * float(j * j); s += dens(p + L * t) * uCard.w * (0.05 + 0.05 * float(j)) ; }
    // a mesa's shadow falls through the depth of the cloud, so its edge comes out soft
    vec3 q3 = at3 + side3 * p.x * uPlace.z * 0.5 - out3 * p.z * uPlace.z * 0.25; float sun = airSun(q3.xz, q3.y + p.y * uPlace.w);
    float w = T * (1.0 - exp(-d * len * 2.2)); seen += w * sun; lit += w * sun * (0.72 * exp(-s * 2.0) + 0.28 * exp(-s * 0.5)); amb += w * (0.45 + 0.55 * smoothstep(0.0, 0.9, p.y)); T *= exp(-d * len * 2.2); if (T < 0.01) break;
  }
  float a = 1.0 - T; o = vec4(a > 1e-4 ? lit / a : 0.7, a > 1e-4 ? amb / a : 0.7, a > 1e-4 ? seen / a : 0.7, a);
}`;
const DUST_VERT = /* glsl */`
precision highp sampler2D; in vec4 aCard, aMore; uniform sampler2D uSoft; uniform float uFlow; out vec3 vPos; out vec2 vUvs; flat out vec4 vInfo; out vec2 vPath;
${COMMON}${STAND_GLSL}
void main() {
  float az = aCard.y * 0.01745329, w = aMore.x, h = aMore.y; vec3 c = vec3(sin(az) * aCard.z, 0.0, -cos(az) * aCard.z); c.y = (aCard.x > 2.5 ? uHAt(c.xz) : max(texture(uSoft, c.xz / 5200.0 + 0.5).x, -78.0)) + aMore.z;
  vec2 q = position.xy; vec3 v = normalize(vec3(cameraPosition.x - c.x, 0.0, cameraPosition.z - c.z)), right = vec3(v.z, 0.0, -v.x);
  c.xz += vec2(0.8, 0.6) * 45.0 * (1.0 - exp(-0.13 * uFlow)) *   // it drifts off, but never as far as the course
     (aCard.x > 1.5 && aCard.x < 2.5 ? 0.5 : 1.0);
  vPos = c + right * q.x * w * 0.5 + vec3(0.0, q.y * h, 0.0); vUvs = vec2(q.x * 0.5 + 0.5, q.y); vInfo = vec4(aCard.x, aCard.w, h, aMore.w); vPath = pathTo(c + vec3(0.0, h * 0.5, 0.0));
  gl_Position = projectionMatrix * viewMatrix * vec4(vPos, 1.0); gl_Position.z = min(gl_Position.z, gl_Position.w * 0.999999);
}`;
const DUST_FRAG = /* glsl */`
precision highp float; precision highp int; precision highp sampler2DArray; precision highp sampler2D; in vec3 vPos; in vec2 vUvs, vPath; flat in vec4 vInfo; uniform sampler2DArray uCards; uniform sampler2D uSoft; uniform float uFlow, uWake;
${COMMON}${SUN_GLSL}${AIR_GLSL}${LIGHT_GLSL}${OUT}
vec4 card(vec2 u) { vec2 e = smoothstep(vec2(0.0), vec2(0.02), u) * smoothstep(vec2(1.0), vec2(0.98), u); vec4 t = texture(uCards, vec3(vInfo.x > 1.5 && vInfo.x < 2.5 ? u.yx : u, vInfo.y)); t.a *= e.x * e.y; return t; }
void main() {
  // two copies of the picture slide out of step and fade into each other, so it can stream for ever
  bool devil = vInfo.x > 1.5 && vInfo.x < 2.5; float x = vUvs.x * 2.0 - 1.0, f = uFlow * (devil ? 1.1 : 0.16); vec2 vel = devil ? vec2(0.10 * (0.3 + vUvs.y), 0.05) : vec2(0.14, 0.02 + 0.03 * sin(vUvs.x * 9.0));
  float p1 = fract(f), p2 = fract(f + 0.5), w = f > 0.0 ? abs(p1 * 2.0 - 1.0) * min(f * 4.0, 1.0) : 0.0; vec4 t = card(vUvs - vel * p1), t2 = w > 0.0 ? card(vUvs - vel * (p2 - 0.5) * 1.0) : t; t = mix(t, t2, w);
  vec2 rim = smoothstep(vec2(0.0), vec2(0.2, 0.08), vUvs) * smoothstep(vec2(1.0), vec2(0.8, 0.92), vUvs); t.a *= mix(1.0, rim.x * rim.y, min(f * 4.0, 1.0)) * (0.45 + 0.55 * exp(-0.03 * uFlow)); // what streams out of the frame must thin out first
  float above = vPos.y - texture(uSoft, vPos.xz / 5200.0 + 0.5).x, a = t.a * (vInfo.x > 2.5 ? 1.0 : smoothstep(vInfo.x < 0.5 ? -4.0 : -6.0, vInfo.x < 0.5 ? vInfo.z * 0.3 : 3.0, above)) * smoothstep(30.0, 120.0, length(vPos - cameraPosition)); if (a < 0.003) discard;
  vec3 dir = normalize(vPos - cameraPosition);
  vec3 col = uDustLight * (0.9 + 1.5 * dustPhase(dot(dir, uSunDir))) * t.r + uDustAmb * t.g * 2.0 + hazeColor(dir) * vec3(0.66, 0.54, 0.44) * t.g * (0.55 + 0.35 * t.b);
  col /= 1.0 + 0.30 * max(col.r, col.g);   // before the sun a thick cloud glows, it does not burn out
  col = throughDust(col, vec2(mix(vPath.x, 1.0, 0.4), vPath.y), dir); o = vec4(aerial(col, vPos, cameraPosition), a);${ENDING}`;

// Grit standing in the air round the camera. The box of points wraps, so there is always some nearby, and each speck keeps its place.
const MOTE_VERT = /* glsl */`
uniform float uFlow, uPx; out float vA; 
void main() {
  vec3 box = vec3(44.0, 26.0, 44.0), p = position * box + vec3(0.8, -0.05, 0.6) * uFlow * (3.0 + 3.0 * fract(position.x * 91.7)); p = mod(p - cameraPosition + box * 0.5, box) - box * 0.5 + cameraPosition;
  vec4 m = viewMatrix * vec4(p, 1.0); float d = -m.z, s = (0.006 + 0.018 * pow(fract(position.y * 57.3), 6.0)) * projectionMatrix[1][1] * uPx / max(d, 0.1);
  vA = smoothstep(0.8, 2.5, d) * smoothstep(21.0, 12.0, d) * min(s * s, 1.0); gl_PointSize = max(s, 1.0) + 0.6; gl_Position = projectionMatrix * m;
}`;
const MOTE_FRAG = /* glsl */`
precision highp float; precision highp int; in float vA; uniform vec3 uView;
${COMMON}${AIR_GLSL}${LIGHT_GLSL}${OUT}
void main() { vec2 q = gl_PointCoord * 2.0 - 1.0; float a = vA * smoothstep(1.0, 0.3, length(q)); if (a < 0.004) discard; o = vec4(uDustLight * (0.8 + 1.6 * dustPhase(dot(uView, uSunDir))) + uDustAmb * 2.0, a * 0.32);${ENDING}`;

// ---------------------------------------------------------------- models made on the processor

function random(seed) { let s = seed >>> 0; return () => { s = s + 0x6d2b79f5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
/** Four plants about one unit across, one unit high at most: round juniper, windblown juniper, sagebrush, dry grass. */
function plantModel(kind) {
  const R = random(40 + kind), P = [], N = [], A = [], v = () => { const z = R() * 2 - 1, a = R() * TAU, q = Math.sqrt(1 - z * z); return [q * Math.cos(a), z, q * Math.sin(a)]; };
  const tri = (a, b, c, n, ao) => { P.push(...a, ...b, ...c); for (let i = 0; i < 3; i++) { N.push(...n); A.push(ao); } };
  const leaf = (c, n, size, ao, along) => { const d = along ?? v(), e = v(), s = [0, 1, 2].map((i) => c[i] + e[i] * size * 0.45); tri([0, 1, 2].map((i) => c[i] - d[i] * size), s, [0, 1, 2].map((i) => c[i] + d[i] * size), n, ao); };
  const limb = (a, b, ra, rb) => { for (let i = 0; i < 6; i++) { const t0 = i / 6 * TAU, t1 = (i + 1) / 6 * TAU, o = (p, r, t) => [p[0] + Math.cos(t) * r, p[1], p[2] + Math.sin(t) * r], n = [Math.cos(t0), 0.1, Math.sin(t0)]; tri(o(a, ra, t0), o(a, ra, t1), o(b, rb, t0), n, 0.55); tri(o(b, rb, t0), o(a, ra, t1), o(b, rb, t1), n, 0.55); } };
  if (kind < 2) {
    const lean = kind ? 0.22 : 0.03, n = kind ? 11 : 17;
    let p = [0, 0, 0]; for (let i = 0; i < 4; i++) { const q = [p[0] + lean * 0.35 + (R() - 0.5) * 0.08, p[1] + 0.13, p[2] + (R() - 0.5) * 0.08]; limb(p, q, 0.055 - i * 0.009, 0.046 - i * 0.009); p = q; }
    for (let i = 0; i < n; i++) {
      const a = i * 2.4 + R(), h = 0.16 + 0.66 * ((i + R()) / n), rad = (kind ? 0.30 : 0.36) * Math.sqrt(Math.max(0.05, 1 - ((h - 0.36) / 0.56) ** 2)) * (0.55 + 0.5 * R()), c = [Math.cos(a) * rad + lean * h * 1.3, h, Math.sin(a) * rad], s = (kind ? 0.105 : 0.135) + 0.07 * R();
      limb([lean * 0.4, 0.2, 0], c, 0.014, 0.006);
      for (let j = 0; j < 420; j++) { const d = v(), r = s * (0.45 + 0.55 * R() ** 0.4) * (0.85 + 0.3 * R()), q = [c[0] + d[0] * r, c[1] + d[1] * r * 0.8, c[2] + d[2] * r], o = [q[0] - lean * h, (q[1] - 0.3) * 0.9, q[2]], l = Math.hypot(...o) || 1; leaf(q, d.map((x, k) => x * 0.75 + o[k] / l * 0.45), 0.018 + 0.014 * R(), Math.min(1, 0.18 + 0.5 * r / s * (0.6 + 0.4 * d[1]) + 0.55 * l)); }
    }
  } else if (kind === 2) {
    for (let i = 0; i < 4200; i++) { const d = v(); d[1] = Math.abs(d[1]); const r = 0.42 * R() ** 0.45 * (0.8 + 0.25 * Math.sin(d[0] * 5 + d[2] * 7)), q = [d[0] * r, d[1] * r * 0.95 + 0.02, d[2] * r]; leaf(q, d, 0.022 + 0.016 * R(), 0.15 + 0.85 * (r / 0.42) ** 1.5 * (0.5 + 0.5 * d[1]), [d[0] * 0.5, 0.8, d[2] * 0.5]); }
  } else {
    for (let i = 0; i < 900; i++) { const a = R() * TAU, r0 = 0.24 * Math.sqrt(R()), t = 0.03 + 0.26 * R() ** 1.5, h = 0.18 + 0.36 * R(), b = [Math.cos(a) * r0, 0, Math.sin(a) * r0], m = [b[0] + Math.cos(a) * t * 0.35, h * 0.65, b[2] + Math.sin(a) * t * 0.35], e = [b[0] + Math.cos(a) * t * 0.75, h, b[2] + Math.sin(a) * t * 0.75], w = 0.007, s = [-Math.sin(a) * w, 0, Math.cos(a) * w], n = [Math.cos(a) * 0.5, 0.7, Math.sin(a) * 0.5], add = (p, k) => p.map((x, j) => x + s[j] * k); tri(add(b, -1), add(b, 1), m, n, 0.4); tri(add(m, -1), add(m, 1), e, n, 1); tri(add(b, -1), add(m, 1), add(m, -1), n, 0.6); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('aAo', new THREE.Float32BufferAttribute(A, 1)); return g;
}
/** A ball cut by random planes: that is how blocks of sandstone look after a fall. */
function stoneModel(seed, detail) {
  const R = random(seed), g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position, d = new THREE.Vector3(), cuts = Array.from({ length: 13 }, () => [new THREE.Vector3(R() - 0.5, R() - 0.5, R() - 0.5).normalize(), 0.5 + 0.35 * R()]), q = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { q.fromBufferAttribute(p, i); for (const [n, k] of cuts) { const o = q.dot(n) - k; if (o > 0) q.addScaledVector(n, -o); } p.setXYZ(i, q.x, q.y, q.z); }
  // smooth across small steps, sharp across edges
  g.computeVertexNormals(); const n = g.attributes.normal; for (let i = 0; i < p.count; i++) { q.fromBufferAttribute(p, i); d.set(0, 0, 0); for (const [c, k] of cuts) if (q.dot(c) > k - 0.02) d.add(c); if (d.lengthSq() > 0.1) { d.normalize(); n.setXYZ(i, d.x, d.y, d.z); } }
  g.deleteAttribute('uv'); return g;
}
const paint = (g, c, m) => { const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set(c, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.deleteAttribute('uv'); if (m) g.applyMatrix4(m); return g.index ? g.toNonIndexed() : g; };
/** Square bar between two points. */
const bar = (a, b, w, c) => { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), m = new THREE.Matrix4().compose(A.clone().add(B).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()), new THREE.Vector3(1, 1, 1)); return paint(new THREE.BoxGeometry(w, d.length(), w), c, m); };
const WOOD = [0.115, 0.082, 0.058], STEEL = [0.20, 0.185, 0.165], RUST = [0.16, 0.075, 0.04];
/** The wind pump: lattice tower, platform, tank. The wheel is a second model that can turn. */
function pumpModel() {
  const g = [], H = 13, at = (h) => 1.75 * (1 - h / H * 0.8), leg = (i, h) => { const a = (i + 0.5) / 4 * TAU; return [Math.cos(a) * at(h) * 1.25, h, Math.sin(a) * at(h) * 1.25]; };
  for (let i = 0; i < 4; i++) { g.push(bar(leg(i, 0), leg(i, H), 0.13, WOOD)); for (let k = 0; k < 5; k++) { const a = k * H / 5, b = (k + 1) * H / 5; g.push(bar(leg(i, b), leg(i + 1, b), 0.07, WOOD), bar(leg(i, a), leg(i + 1, b), 0.05, STEEL), bar(leg(i + 1, a), leg(i, b), 0.05, STEEL)); } }
  g.push(paint(new THREE.BoxGeometry(2.1, 0.08, 2.1), WOOD, new THREE.Matrix4().makeTranslation(0, H - 1.3, 0)), bar([0, 0, 0], [0, H, 0], 0.05, RUST));
  g.push(paint(new THREE.CylinderGeometry(2.6, 2.7, 2.3, 28, 1), [0.13, 0.095, 0.07], new THREE.Matrix4().makeTranslation(5.6, 1.15, 1.2)), paint(new THREE.CylinderGeometry(2.45, 2.45, 0.05, 28, 1), [0.02, 0.025, 0.03], new THREE.Matrix4().makeTranslation(5.6, 2.33, 1.2)), bar([0, 1.0, 0], [5.0, 2.45, 1.1], 0.08, RUST));
  for (const y of [0.35, 1.15, 1.95]) g.push(paint(new THREE.TorusGeometry(2.68, 0.03, 4, 28).rotateX(Math.PI / 2), RUST, new THREE.Matrix4().makeTranslation(5.6, y, 1.2)));
  const wheel = [], tail = []; for (let i = 0; i < 18; i++) { const a = i / 18 * TAU, m = new THREE.Matrix4().makeRotationZ(a).multiply(new THREE.Matrix4().makeTranslation(0, 1.62, 0)).multiply(new THREE.Matrix4().makeRotationY(0.62)), p = new THREE.PlaneGeometry(0.44, 1.5, 1, 1), q = p.attributes.position; for (let k = 0; k < 4; k++) if (q.getY(k) < 0) q.setX(k, q.getX(k) * 0.42); if (i !== 5 && i !== 11) wheel.push(paint(p, i % 5 === 2 ? RUST : STEEL, m)); if (i % 3 === 0) wheel.push(bar([0, 0, 0], [Math.sin(a) * 2.4, Math.cos(a) * 2.4, 0], 0.035, RUST)); }
  for (const r of [1.0, 2.1]) wheel.push(paint(new THREE.TorusGeometry(r, 0.025, 4, 40), RUST));
  wheel.push(paint(new THREE.CylinderGeometry(0.16, 0.16, 0.5, 10).rotateX(Math.PI / 2), RUST));
  tail.push(bar([0, 0, 0], [0, 0, -3.1], 0.07, RUST)); const fin = new THREE.PlaneGeometry(1.7, 1.05); fin.rotateY(Math.PI / 2); tail.push(paint(fin, [0.24, 0.2, 0.165], new THREE.Matrix4().makeTranslation(0, 0.05, -3.3)));
  return { tower: mergeGeometries(g.concat(tail.map((x) => x.applyMatrix4(new THREE.Matrix4().makeRotationY(0.7).setPosition(0, H + 0.35, 0))))), wheel: mergeGeometries(wheel), height: H + 0.35, yaw: 0.7 };
}

// ---------------------------------------------------------------- baking helpers

const V = (value) => ({ value });
const pass = (fragmentShader, uniforms, extra) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.NoBlending, ...extra });
const target = (w, h, o = {}) => new THREE.WebGLRenderTarget(w, h, { depthBuffer: false, type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false, ...o });

/** Runs full-target passes without disturbing whoever else is using the renderer. */
class Painter {
  constructor(renderer) {
    this.r = renderer; this.scene = new THREE.Scene(); this.cam = new THREE.Camera();
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.mesh = new THREE.Mesh(g); this.mesh.frustumCulled = false; this.scene.add(this.mesh);
  }
  guard(fn) {
    const r = this.r, rt = r.getRenderTarget(), f = r.getActiveCubeFace(), m = r.getActiveMipmapLevel(), ac = r.autoClear, xr = r.xr.enabled, sh = r.shadowMap.autoUpdate, tm = r.toneMapping;
    r.autoClear = false; r.xr.enabled = false; r.shadowMap.autoUpdate = false; r.toneMapping = THREE.NoToneMapping;
    try { fn(r); } finally { r.setRenderTarget(rt, f, m); r.autoClear = ac; r.xr.enabled = xr; r.shadowMap.autoUpdate = sh; r.toneMapping = tm; }
  }
  draw(material, rt, layer = 0) { this.guard((r) => { this.mesh.material = material; r.setRenderTarget(rt, layer); r.render(this.scene, this.cam); }); }
  /** Lets the driver compile everything side by side instead of one after another. */
  async compile(materials) {
    const rt = target(4, 4), jobs = [];
    this.guard((r) => { r.setRenderTarget(rt); for (const m of materials) { this.mesh.material = m; jobs.push(r.compileAsync(this.scene, this.cam)); } });
    await Promise.all(jobs); rt.dispose();
  }
  dispose() { this.mesh.geometry.dispose(); }
}

const NEAR = 250; // each sector is two meshes, nearer and farther than this
/** Index buffer for one sector. Columns run together near the origin, so inner rings use only every 2nd, 4th ... of them. */
function sectorIndex(cols, rows) {
  const n = cols / SECTORS, W = n + 1, idx = [], stepOf = (j) => { const r = R0 * (Math.exp(Math.log(RMAX / R0 + 1) * j / (rows - 1)) - 1); let s = 1; while (s < n && (r * TAU / cols) * s < 0.0022 * (r + 60)) s *= 2; return n % s ? s / 2 : s; };
  let split = 0; const inner = (j) => R0 * (Math.exp(Math.log(RMAX / R0 + 1) * j / (rows - 1)) - 1) < NEAR;
  for (let j = 0; j < rows - 1; j++) {
    if (inner(j)) split = -1; else if (split < 0) split = idx.length;
    const a = stepOf(j), b = stepOf(j + 1), base = j * W, up = base + W; // a >= b: rings get finer outwards
    for (let i = 0; i < n; i += a) {
      if (a === b) idx.push(base + i, base + i + a, up + i, up + i, base + i + a, up + i + a);
      else { for (let k = 0; k < a; k += b) idx.push(k < a / 2 ? base + i : base + i + a, up + i + k + b, up + i + k); idx.push(base + i, base + i + a, up + i + a / 2); }
    }
  }
  return { index: new THREE.BufferAttribute(new Uint32Array(idx), 1), split };
}

// ---------------------------------------------------------------- the light of the day

/** [mood, height of the sun, its bearing, brightness of the sky]. High enough for sun on the valley floor until late: that is what separates it from its shadows. */
const DAY = [[0, 16, -82, 0.19], [0.33, 11.5, -77, 0.185], [0.66, 6, -70, 0.17], [0.76, 2.6, -67, 0.15], [1, -4.8, -62, 0.11]];
/** The hero light by mood. The thin cloud before the sun costs it more than a photographer would wait for, the last sun most of all. */
const sunGain = (m) => 1.6 + 0.9 * THREE.MathUtils.smoothstep(m, 0.3, 0.75) - 0.9 * THREE.MathUtils.smoothstep(m, 0.8, 0.95);
function day(m) {
  let i = 0; while (i < DAY.length - 2 && m > DAY[i + 1][0]) i++;
  const a = DAY[i], b = DAY[i + 1], k = Math.min(1, Math.max(0, (m - a[0]) / (b[0] - a[0]))), at = (j) => a[j] + (b[j] - a[j]) * k;
  const dusk = THREE.MathUtils.smoothstep(m, 0.3, 0.72), late = THREE.MathUtils.smoothstep(m, 0.76, 1);   // the last sun wants rose in the air, not mustard; after it the blue hour
  return { sun: { elevation: at(1), azimuth: at(2) }, exposure: { key: at(3) }, air: { tint: [1, 0.93 - 0.11 * dusk, 0.82 + 0.05 * dusk], ozone: [1 + 0.9 * late, 1.72 + 0.75 * dusk * (1 - late), 0.085 - 0.03 * late] }, haze: { visibility: 9, height: 420 } };
}

// ---------------------------------------------------------------- the world

export default async function create(renderer, scene, { quality = 'high', mood = 0, onProgress } = {}) {
  const Q = QUALITY[quality] ?? QUALITY.high, t0 = performance.now(), stats = { ms: {} };
  const root = new THREE.Group(); root.name = 'world-canyon'; scene.add(root);
  const keep = [], own = (x) => { keep.push(x); return x; };   // everything to free in dispose()
  const lap = async (name) => { await gpuDone(renderer); stats.ms[name] = Math.round(performance.now() - t0); };
  const oldFog = scene.fog;

  // The air: clearer than real haze would be far off, thicker near by, so that depth reads across a few hundred metres.
  const params = day(mood), rigJob = createSkyRig(renderer, scene, 'canyon', { quality, mood, probe: false, shadowExtent: 36, params, onProgress: (k) => onProgress?.(k * 0.6) });
  const painter = new Painter(renderer), filterJob = reflections(renderer);
  for (const j of [rigJob, filterJob]) j.catch(() => {});

  // --- programs
  const lv = (n) => ({ [`${n}0`]: V(null), [`${n}1`]: V(null), [`${n}2`]: V(null) }), H = lv('uH'), M = lv('uM'), S = { ...lv('uS'), uSunSoft: V(new THREE.Vector2(0.01, 0.6)), uGlow: V(0) };
  const strata = own(makeStrata());
  const planM = pass(PLAN_FRAG, { uHalf: V(1), uFa: V(FORMATIONS.map((f) => new THREE.Vector4(...f.a))), uFb: V(FORMATIONS.map((f) => new THREE.Vector4(...f.b))), uRiver: V(RIVER), uSlot: V(SLOT) });
  const carveM = pass(CARVE_FRAG, { uPlan: V(null), uHalf: V(1), uRoad: V(ROAD) });
  const relaxM = pass(RELAX_FRAG, { ...H, uState: V(null), uMode: V(0), uSize: V(new THREE.Vector2()) });
  const shapeM = pass(SHAPE_FRAG, { ...H, ...M, uState: V(null), uStrata: V(strata) });
  const surfM = pass(SURFACE_FRAG, { ...H, ...M, uPos: V(null) });
  const tileM = pass(TILE_FRAG, { uKind: V(0) }), tileN = pass(TILE_NORMAL_FRAG, { uSrc: V(null), uGain: V(new THREE.Vector2()) });
  const shadowM = pass(SHADOW_FRAG, { ...H, uHalf: V(1), uToSun: V(new THREE.Vector3()) });
  const sunM = pass(HEAD + SUN_GLSL + 'uniform sampler2D uPos; void main() { o = vec4(sunAt(texelFetch(uPos, ivec2(gl_FragCoord.xy), 0).xyz + vec3(0.0, 0.2, 0.0)), 0.0, 0.0, 1.0); }', { ...S, uPos: V(null) });
  const pathM = pass(PATH_FRAG, { ...S, uPos: V(null) });
  const softM = pass(SOFT_FRAG, { ...H }), hazeM = pass(HAZE_FRAG, { uSky: V(null), uFace: V(0), uSunAt: V(new THREE.Vector3()), uDeep: V(0), uBlue: V(new THREE.Vector3(0.80, 1.02, 1.34)) });
  const irrM = pass(IRR_FRAG, { uHaze: V(null), uFace: V(0), uGroundGlow: V(new THREE.Vector3()) });
  const passes = [planM, carveM, relaxM, shapeM, surfM, tileM, tileN, shadowM, sunM, pathM, irrM, softM, hazeM];
  Object.entries({ planM, carveM, relaxM, shapeM, surfM, tileM, tileN, shadowM, sunM, pathM, irrM, softM, hazeM }).forEach(([k, m]) => { m.name = `canyon.${k}`; });
  await painter.compile(passes); await lap('compile');

  // --- 1, 2: the maps
  const N = Q.map, single = { format: THREE.RedFormat, type: THREE.FloatType }, plan = target(N, N, { type: THREE.FloatType });
  const maps = HALF.map((half, i) => {
    const rt = own(new THREE.WebGLRenderTarget(N, N, { count: 2, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false }));
    Object.assign(rt.textures[0], single); rt.textures[1].type = THREE.UnsignedByteType;
    planM.uniforms.uHalf.value = carveM.uniforms.uHalf.value = half; carveM.uniforms.uPlan.value = plan.texture;
    painter.draw(planM, plan); painter.draw(carveM, rt);
    H[`uH${i}`].value = rt.textures[0]; M[`uM${i}`].value = rt.textures[1];
    return rt;
  });
  plan.dispose(); await lap('maps');

  // --- 3: the mesh
  const near = { type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter };
  let state = null;
  for (let k = 3; k >= 0; k--) {
    const w = Q.cols >> k, h = Q.rows >> k; let a = target(w, h, near), b = target(w, h, near);
    relaxM.uniforms.uSize.value.set(w, h); relaxM.uniforms.uMode.value = state ? 1 : 0; relaxM.uniforms.uState.value = state?.texture ?? null;
    painter.draw(relaxM, a); state?.dispose(); relaxM.uniforms.uMode.value = 2;
    for (let i = 0, n = k === 0 ? Q.relax : [0, 60, 140, 400][k]; i < n; i++) { relaxM.uniforms.uState.value = a.texture; painter.draw(relaxM, b); [a, b] = [b, a]; }
    if (k === 0) { relaxM.uniforms.uMode.value = 3; relaxM.uniforms.uState.value = a.texture; painter.draw(relaxM, b); [a, b] = [b, a]; }
    b.dispose(); state = a;
  }
  const { cols, rows } = Q, pos = own(target(cols, rows, { type: THREE.FloatType, wrapS: THREE.RepeatWrapping }));
  shapeM.uniforms.uState.value = state.texture; painter.draw(shapeM, pos); state.dispose();
  const surf = own(new THREE.WebGLRenderTarget(cols, rows, { count: 2, depthBuffer: false, type: THREE.HalfFloatType, wrapS: THREE.RepeatWrapping, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, anisotropy: 4 }));
  surf.textures[1].type = THREE.UnsignedByteType;
  surfM.uniforms.uPos.value = pos.texture; painter.draw(surfM, surf); await lap('mesh');

  // --- detail textures
  const tiles = [[0, 9, 9], [1, 7, 7]].map(([kind, gx, gy]) => {
    const raw = target(Q.tile, Q.tile), out = own(target(Q.tile, Q.tile, { type: THREE.UnsignedByteType, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: 8 }));
    tileM.uniforms.uKind.value = kind; painter.draw(tileM, raw); tileN.uniforms.uSrc.value = raw.texture; tileN.uniforms.uGain.value.set(gx, gy); painter.draw(tileN, out); raw.dispose(); return out.texture;
  });

  // --- 4: light. Targets live as long as the world, their contents follow the mood
  const shadowMaps = HALF.map((_, i) => { const rt = own(target(N, N, { format: THREE.RGFormat, type: THREE.FloatType })); S[`uS${i}`].value = rt.texture; return rt; });
  const sunT = own(target(cols, rows, { format: THREE.RedFormat, type: THREE.UnsignedByteType, wrapS: THREE.RepeatWrapping, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: 4 }));
  const pathT = own(target(cols >> 1, rows >> 1, { format: THREE.RGFormat, wrapS: THREE.RepeatWrapping, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true }));
  const irr = own(new THREE.WebGLCubeRenderTarget(16, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: false }));
  const haze = own(new THREE.WebGLCubeRenderTarget(64, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: false }));
  const rig = await rigJob, air = { ...rig.uniforms, uHaze: V(haze.texture) }; await lap('sky');
  const light = { uIrr: V(irr.texture), uDustLight: V(new THREE.Vector3()), uDustAmb: V(new THREE.Vector3()) };
  const fog = new THREE.FogExp2(0xffffff, 0.0026), tmp = new THREE.Color(), fwd = new THREE.Vector3(); scene.fog = fog;

  function bakeLight() {
    const gain = sunGain(rig.mood); rig.sun.intensity *= gain; rig.uniforms.uSunColor.value.multiplyScalar(gain);   // a fresh sky has set both
    const sky = rig.sky, d = sky.sunDir, glow = sky.keyKind === 'glow';
    shadowM.uniforms.uToSun.value.copy(d); hazeM.uniforms.uSunAt.value.copy(d); hazeM.uniforms.uDeep.value = THREE.MathUtils.smoothstep(rig.mood, 0.35, 0.72); S.uGlow.value = glow ? 0.65 : 0; S.uSunSoft.value.set(glow ? 0.16 : 0.011, glow ? 6 : 0.8);
    HALF.forEach((h, i) => { shadowM.uniforms.uHalf.value = h; painter.draw(shadowM, shadowMaps[i]); });
    sunM.uniforms.uPos.value = pathM.uniforms.uPos.value = pos.texture; painter.draw(sunM, sunT); painter.draw(pathM, pathT);
    const c = sky.sunColor.clone().multiplyScalar(gain), k = sky.skyColor;
    irrM.uniforms.uHaze.value = sky.haze; irrM.uniforms.uGroundGlow.value.set((k.r + c.r * d.y * 0.2) * 0.30, (k.g + c.g * d.y * 0.2) * 0.14, (k.b + c.b * d.y * 0.2) * 0.08);
    for (let f = 0; f < 6; f++) { irrM.uniforms.uFace.value = hazeM.uniforms.uFace.value = f; hazeM.uniforms.uSky.value = sky.haze; painter.draw(hazeM, haze, f); painter.draw(irrM, irr, f); }
    light.uDustLight.value.set(c.r * 0.86, c.g * 0.62, c.b * 0.42).multiplyScalar(0.115 * Math.min(1, 1.6 / gain)); light.uDustAmb.value.set(k.r * 0.10, k.g * 0.10, k.b * 0.11);
  }
  bakeLight(); await lap('light');

  // --- plants, stones and their shadows
  const softT = own(target(512, 512, { ...single })); painter.draw(softM, softT);
  const stand = { ...air, ...light, ...H, ...M, ...S, uTime: V(0), uWake: V(0), uFlow: V(0) };
  const plants = own(target(Q.tile, Q.tile >> 1, { type: THREE.UnsignedByteType, depthBuffer: true, samples: 4, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 2 }));
  {
    const m = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: ATLAS_VERT, fragmentShader: ATLAS_FRAG, side: THREE.DoubleSide, blending: THREE.NoBlending }), sc = new THREE.Scene(), cam = new THREE.OrthographicCamera(-0.5, 0.5, 0.96, -0.04, 0.1, 10), c = new THREE.Color(), cell = Q.tile / 4;
    painter.guard((r) => {
      r.getClearColor(c); const al = r.getClearAlpha(); r.setClearColor(0x808080, 0); r.setRenderTarget(plants); r.clear();
      for (let k = 0; k < 4; k++) for (let row = 0; row < 2; row++) {
        const g = plantModel(k), e = row ? 48 * DEG : 8 * DEG, mesh = new THREE.Mesh(g, m), hp = row ? 0.36 : 0; sc.add(mesh);
        cam.position.set(0, hp + Math.sin(e) * 4, Math.cos(e) * 4); cam.lookAt(0, hp, 0); if (row) { cam.top = 0.5; cam.bottom = -0.5; } else { cam.top = 0.96; cam.bottom = -0.04; } cam.updateProjectionMatrix(); cam.updateMatrixWorld();
        plants.viewport.set(k * cell, row * cell, cell, cell); r.setRenderTarget(plants); r.render(sc, cam); sc.remove(mesh); g.dispose();
      }
      plants.viewport.set(0, 0, Q.tile, Q.tile >> 1); r.setRenderTarget(plants); r.setClearColor(c, al);
    });
    m.dispose();
  }
  /** Random places, denser near the course. Each instance decides in its own shader whether the ground there suits it. */
  function seeds(n, seed, r0, r1, s0, s1, power) {
    const R = random(seed), a = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) { const r = Math.sqrt(r0 * r0 + (r1 * r1 - r0 * r0) * R() ** 1.6), t = R() * TAU; a.set([Math.sin(t) * r, Math.cos(t) * r, s0 + (s1 - s0) * R() ** power, R()], i * 4); }
    return a;
  }
  const siteM = pass(SITE_FRAG, { ...H, ...M, ...S, uSeeds: V(null), uKindShift: V(0) }), sites = []; passes.push(siteM);
  /** Instances of one sort: their attribute, and the textures that say where each one ended up. */
  function group(n, kind, ...how) {
    const h = Math.ceil(n / 256), a = seeds(h * 256, ...how), tex = own(new THREE.DataTexture(a, 256, h, THREE.RGBAFormat, THREE.FloatType)); tex.needsUpdate = true;
    const rt = own(new THREE.WebGLRenderTarget(256, h, { count: 2, depthBuffer: false, generateMipmaps: false, ...near })); rt.textures[1].type = THREE.HalfFloatType;
    sites.push({ kind, tex, rt }); return { aSeed: new THREE.InstancedBufferAttribute(a, 4), uniforms: { uSite: V(rt.textures[0]), uSiteLit: V(rt.textures[1]) }, n };
  }
  const bakeSites = () => { for (const x of sites) { siteM.uniforms.uSeeds.value = x.tex; siteM.uniforms.uKindShift.value = x.kind; painter.draw(siteM, x.rt); } };
  /** Puts the nearest n first in the seeds of a group and says how many lie within r. */
  const nearFirst = (at, n, r) => { const a = at.aSeed.array, d = (i) => a[i * 4] ** 2 + a[i * 4 + 1] ** 2, order = Array.from({ length: n }, (_, i) => i).sort((i, j) => d(i) - d(j)), b = a.slice(); order.forEach((from, to) => a.set(b.subarray(from * 4, from * 4 + 4), to * 4)); let k = 0; while (k < n && d(k) < r * r) k++; return k; };
  const instanced = (base, attrs, n) => { const g = own(new THREE.InstancedBufferGeometry()); if (base.index) g.setIndex(base.index); for (const k of ['position', 'normal']) if (base.attributes[k]) g.setAttribute(k, base.attributes[k]); for (const k in attrs) g.setAttribute(k, attrs[k]); g.instanceCount = n; return g; };
  const card = new THREE.BufferGeometry(); card.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]), 3)); card.setIndex([0, 1, 2, 0, 2, 3]);
  const add = (g, m, name, order = 0) => { const x = new THREE.Mesh(g, m); x.name = name; x.frustumCulled = false; x.renderOrder = order; root.add(x); return x; };
  const shader = (vertexShader, fragmentShader, uniforms, o = {}) => own(new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader, fragmentShader, uniforms, ...o }));
  const splats = new THREE.Scene(), splat = (g, at, stone) => { for (const foot of [0, 1]) { const x = new THREE.Mesh(g, shader(SPLAT_VERT, SPLAT_FRAG, { ...stand, uToSun: rig.uniforms.uSunDir, ...at.uniforms, uStone: V(stone), uFoot: V(foot), uPlants: V(plants.texture) }, { side: THREE.DoubleSide, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor })); x.frustumCulled = false; x.userData.foot = foot; splats.add(x); } };
  for (const [n, seed, r0, r1, s0, s1, pw, kind, name] of [[Q.trees, 11, 60, 1000, 1.3, 5.0, 2.0, 0, 'junipers'], [Q.scrub, 12, 40, 560, 0.45, 1.5, 1.8, 2, 'scrub']]) {
    const at = group(n, kind, seed, r0, r1, s0, s1, pw), g = instanced(card, { aSeed: at.aSeed }, n);
    add(g, shader(PLANT_VERT, PLANT_FRAG, { ...stand, ...at.uniforms, uPlants: V(plants.texture) }, { alphaToCoverage: true, side: THREE.DoubleSide }), name); splat(g, at, 0);
  }
  for (let k = 0; k < 3; k++) { const at = group(Q.rocks, 4, 21 + k, 70, 760, 0.5, 5.2, 4), a = { aSeed: at.aSeed }; const m = nearFirst(at, Q.rocks, 200), U = { ...stand, ...at.uniforms, uStrata: V(strata), uCliff: V(tiles[0]) };
    // Beyond 200 m a stone is a few dozen pixels at most: a quarter of the triangles will do.
    add(instanced(stoneModel(5 + k, quality === 'low' ? 1 : 3), a, m), shader(STONE_VERT, STONE_FRAG, { ...U, uFirst: V(0) }), 'stones');
    add(instanced(stoneModel(5 + k, 1), { aSeed: new THREE.InstancedBufferAttribute(at.aSeed.array.slice(m * 4), 4) }, Q.rocks - m), shader(STONE_VERT, STONE_FRAG, { ...U, uFirst: V(m) }), 'far-stones'); splat(instanced(card, a, Q.rocks), at, 1); }
  const shadeT = own(target(Q.shade, Q.shade, { type: THREE.UnsignedByteType, format: THREE.RGFormat, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 4 })), fixed = new THREE.Camera();

  // --- telegraph line and wind pump
  /** Ground heights for the few things placed on the processor. */
  async function heights(pts) {
    const n = pts.length, d = new Float32Array(n * 4); pts.forEach(([x, z], i) => { d[i * 4] = x; d[i * 4 + 1] = z; });
    const t = new THREE.DataTexture(d, n, 1, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; const rt = target(n, 1, near), out = new Float32Array(n * 4);
    const m = pass(HEAD + LEVELS('uH', 1) + 'uniform sampler2D uPts; void main() { o = vec4(uHAt(texelFetch(uPts, ivec2(gl_FragCoord.xy), 0).xy)); }', { ...H, uPts: V(t) });
    painter.draw(m, rt); await renderer.readRenderTargetPixelsAsync(rt, 0, 0, n, 1, out); rt.dispose(); t.dispose(); m.dispose(); return Array.from({ length: n }, (_, i) => out[i * 4]);
  }
  const lineAt = line(200, [-47, 1500], [-40, 900], [-13.5, 420], [26, 200], [88, 172], [131, 236]), poles = []; let gone = 0;
  for (let i = 1; i < lineAt.length; i++) { gone += lineAt[i].distanceTo(lineAt[i - 1]); if (gone > 46) { gone = 0; poles.push([lineAt[i].x, lineAt[i].y]); } }
  const pumpAt = polar(-24.5, 262), ys = await heights([...poles, pumpAt, [pumpAt[0] + 5, pumpAt[1]]]), propM = shader(PROP_VERT, PROP_FRAG, stand, { side: THREE.DoubleSide });
  {
    const parts = [], wires = [], R = random(3), tops = [];
    poles.forEach(([x, z], i) => {
      const a = poles[Math.max(i - 1, 0)], b = poles[Math.min(i + 1, poles.length - 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]), sx = -(b[1] - a[1]) / l, sz = (b[0] - a[0]) / l, lx = (R() - 0.5) * 0.7, lz = (R() - 0.5) * 0.7, y = ys[i] - 0.4, h = 8.6;
      const top = [x + lx, y + h, z + lz], on = (k, dy) => [top[0] + sx * k, top[1] + dy, top[2] + sz * k];
      parts.push(paint(new THREE.CylinderGeometry(0.11, 0.17, h, 7), WOOD, new THREE.Matrix4().compose(new THREE.Vector3(x + lx / 2, y + h / 2, z + lz / 2), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(lx, h, lz).normalize()), new THREE.Vector3(1, 1, 1))), bar(on(-1.15, -0.55), on(1.15, -0.55), 0.11, WOOD));
      const pins = [-1.05, -0.45, 0.45, 1.05].map((k) => { parts.push(bar(on(k, -0.5), on(k, -0.28), 0.07, [0.10, 0.13, 0.12])); return on(k, -0.28); }); tops.push(pins);
      if (i && i !== 9) pins.forEach((p, k) => { const o = tops[i - 1][k], sag = 1.1 + 0.3 * k * R(); for (let j = 0; j < 10; j++) for (const t of [j / 10, (j + 1) / 10]) wires.push(o[0] + (p[0] - o[0]) * t, o[1] + (p[1] - o[1]) * t - sag * 4 * t * (1 - t), o[2] + (p[2] - o[2]) * t); });
    });
    add(own(mergeGeometries(parts)), propM, 'telegraph'); parts.forEach((g) => g.dispose());
    const wg = own(new THREE.BufferGeometry()); wg.setAttribute('position', new THREE.Float32BufferAttribute(wires, 3));
    const w = new THREE.LineSegments(wg, shader(WIRE_VERT, WIRE_FRAG, { ...air, ...light }, { transparent: true, depthWrite: false })); w.frustumCulled = false; w.name = 'wires'; root.add(w);
  }
  const model = pumpModel(), pumpY = Math.min(ys[poles.length], ys[poles.length + 1]) - 0.15, wheel = new THREE.Mesh(own(model.wheel), propM); wheel.frustumCulled = false; wheel.name = 'wheel';
  add(own(model.tower), propM, 'wind-pump').position.set(pumpAt[0], pumpY, pumpAt[1]);
  wheel.rotation.order = 'YXZ'; wheel.position.set(pumpAt[0] + Math.sin(model.yaw) * 0.55, pumpY + model.height, pumpAt[1] + Math.cos(model.yaw) * 0.55); wheel.rotation.y = model.yaw; wheel.rotation.z = 0.21; root.add(wheel);

  // --- hung dust
  const noise = own(new THREE.WebGL3DRenderTarget(64, 64, 64, { depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false })); noise.texture.wrapS = noise.texture.wrapT = noise.texture.wrapR = THREE.RepeatWrapping;
  const volM = pass(VOLUME_FRAG, { uSlice: V(0) }), cardM = pass(CARD_FRAG, { ...H, ...S, uSoft: V(softT.texture), uPlace: V(new THREE.Vector4()), uFootY: V(0), uNoise: V(noise.texture), uCard: V(new THREE.Vector4()), uLocalSun: V(new THREE.Vector3()) }); passes.push(volM, cardM);
  const bakeNoise = () => { for (let i = 0; i < 64; i++) { volM.uniforms.uSlice.value = (i + 0.5) / 64; painter.draw(volM, noise, i); } };
  const cards = [...CARDS].sort((a, b) => b[2] - a[2]), cardT = own(new THREE.WebGLArrayRenderTarget(512, 256, cards.length, { depthBuffer: false, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true })); // far ones first, so they blend in order
  {
    const a = new Float32Array(cards.length * 4), b = new Float32Array(cards.length * 4); cards.forEach(([k, az, d, w, h, foot, , str], i) => { a.set([k, az, d, i], i * 4); b.set([w, h, foot, str], i * 4); });
    add(instanced(card, { aCard: new THREE.InstancedBufferAttribute(a, 4), aMore: new THREE.InstancedBufferAttribute(b, 4) }, cards.length), shader(DUST_VERT, DUST_FRAG, { ...stand, uCards: V(cardT.texture), uSoft: V(softT.texture) }, { transparent: true, depthWrite: false, side: THREE.DoubleSide }), 'dust', 5);
  }
  const moteU = { ...air, ...light, uFlow: stand.uFlow, uPx: V(900), uView: V(fwd) };
  if (Q.motes) {
    const R = random(77), g = own(new THREE.BufferGeometry()); g.setAttribute('position', new THREE.Float32BufferAttribute(Array.from({ length: Q.motes * 3 }, () => R()), 3));
    const x = new THREE.Points(g, shader(MOTE_VERT, MOTE_FRAG, moteU, { transparent: true, depthWrite: false })); x.frustumCulled = false; x.renderOrder = 6; x.name = 'motes'; root.add(x);
  }

  /** Suggested pipeline settings; the object stays the same and its numbers follow the mood. */
  const look = { exposure: 1.45, tint: [1.03, 1, 0.95], contrast: 1.06, saturation: 1.04 };
  function grade(m) { look.exposure = 1.7 + 0.35 * m; look.contrast = 1.06 + 0.02 * m; look.tint[2] = 0.95 + 0.05 * m; look.tint[0] = 1.03 - 0.01 * m; look.tint[1] = 1 - 0.03 * m; }

  // What glass and brass on the course reflect: the finished country, not just the sky
  const probe = own(new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType, generateMipmaps: false })), probeCam = new THREE.CubeCamera(1, 9000, probe), hidden = [], pm = await filterJob; let env = null; probeCam.position.set(0, 5, 0);
  function bakeThings() {
    const d = rig.sky.sunDir, l = new THREE.Vector3(); bakeSites();
    painter.guard((r) => { const c = new THREE.Color(); r.getClearColor(c); const al = r.getClearAlpha(); r.setClearColor(0xffffff, 1); r.setRenderTarget(shadeT); r.clear(); for (const x of splats.children) x.visible = x.userData.foot === 1 || rig.sky.keyKind !== 'glow'; r.render(splats, fixed); r.setClearColor(c, al); });
    cards.forEach(([k, az, dist, w, h, foot, seed, str], i) => {
      // local frame of the card: x to the right as seen from the course, y up, z towards the course
      const a = az * DEG; l.set(d.x * Math.cos(a) + d.z * Math.sin(a), d.y, -(d.x * Math.sin(a) - d.z * Math.cos(a)));
      cardM.uniforms.uCard.value.set(k, seed, w / h, str); cardM.uniforms.uLocalSun.value.copy(l); cardM.uniforms.uPlace.value.set(a, dist, w, h); cardM.uniforms.uFootY.value = foot; painter.draw(cardM, cardT, i);
    });
    const sky = rig.sky.mesh, disc = sky.material.uniforms.uDiscColor.value, was = disc.clone(); disc.set(0, 0, 0); // no sun disc: it would leave sparks in every reflection
    // drawn inside the real scene, with everything else hidden: another scene has other lights, and every program would compile twice
    for (const c of scene.children) if (c.visible && c !== sky && c !== root && !c.isLight) { c.visible = false; hidden.push(c); }
    for (const m of sectors) m.visible = true;
    painter.guard((r) => { r.autoClear = true; probeCam.update(r, scene); }); disc.copy(was); for (const c of hidden) c.visible = true; hidden.length = 0;
    const next = pm.fromCubemap(probe.texture); env?.dispose(); env = next; scene.environment = env.texture; scene.environmentIntensity = 1.25;   // the sun is lifted too: keeps detail in the shaded side of the course
  }

  // --- terrain
  const landM = own(new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, vertexShader: LAND_VERT.replaceAll('SECT1', String(cols / SECTORS + 1)), fragmentShader: LAND_FRAG,
    uniforms: { ...air, ...light, uPos: V(pos.texture), uGrid: V(new THREE.Vector2(cols, rows)), uSurf: V(surf.textures[0]), uMask: V(surf.textures[1]), uSun: V(sunT.texture), uPath: V(pathT.texture), uStrata: V(strata), uCliff: V(tiles[0]), uGround: V(tiles[1]), uShade: V(shadeT.texture) },
  }));
  const { index, split } = sectorIndex(cols, rows), landG = [[0, split], [split, index.count - split]].map(([a, n]) => { const g = own(new THREE.BufferGeometry()); g.setIndex(index); g.setDrawRange(a, n); return g; });
  const sectors = [];
  for (let i = 0; i < SECTORS; i++) for (const far of [0, 1]) {
    const m = new THREE.Mesh(landG[far], landM); m.frustumCulled = false; m.matrixAutoUpdate = false; m.matrixWorldAutoUpdate = false; m.matrixWorld.makeTranslation(i * cols / SECTORS, 0, 0); m.name = `land-${i}-${far}`;
    // Hull of the wedge, for culling: the usual bounding sphere of a wedge would cover half the world. The camera stands near the tip
    // of all of them, so what lies far out is a piece of its own that does not reach there.
    const R = far ? RMAX : NEAR, hull = far ? [] : [[0, 0]]; for (const [k, r] of [...(far ? [[-0.08, NEAR * 0.8], [1.08, NEAR * 0.8]] : []), [-0.08, R * 1.05], [0.5, R * 1.05], [1.08, R * 1.05]]) { const a = (i + k) / SECTORS * TAU; hull.push([Math.sin(a) * r, -Math.cos(a) * r]); }
    m.userData.hull = hull.flatMap(([x, z]) => [new THREE.Vector3(x, -130, z), new THREE.Vector3(x, 330, z)]);
    sectors.push(m); root.add(m);
  }
  const frustum = new THREE.Frustum(), vp = new THREE.Matrix4();
  function cull(camera) {
    frustum.setFromProjectionMatrix(vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    for (const m of sectors) {
      let seen = true;
      for (let i = 0; i < 4 && seen; i++) { let any = false; for (const v of m.userData.hull) if (frustum.planes[i].distanceToPoint(v) > 0) { any = true; break; } seen = any; }
      m.visible = seen;
    }
  }

  const shaderJobs = []; painter.guard((r) => { r.setRenderTarget(probe); shaderJobs.push(r.compileAsync(root, fixed, scene)); r.setRenderTarget(shadeT); shaderJobs.push(r.compileAsync(splats, fixed)); });
  await Promise.all([...shaderJobs, painter.compile([volM, cardM, siteM])]); await lap('programs');
  bakeNoise(); grade(mood); bakeThings(); await lap('things');

  let pull = 0, spin = 0, windT = 0;
  const world = {
    root, sun: rig.sun, rig, stats,
    grade: look,
    get mood() { return rig.mood; },
    async setMood(m) { Object.assign(params, day(m)); await rig.setMood(m); grade(m); bakeLight(); bakeThings(); await gpuDone(renderer); },
    update(dt, t, camera, focus) {
      rig.update(focus); camera.updateMatrixWorld(); cull(camera);
      camera.getWorldDirection(fwd); rig.sky.horizonColor(fwd, tmp); fog.color.copy(tmp);
      stand.uTime.value = t; stand.uWake.value = pull; stand.uFlow.value = windT += dt * pull; spin += (pull * 2.6 - spin) * Math.min(1, dt * 0.35); wheel.rotation.z -= spin * dt; // the wheel is heavy: it starts late and runs on
    },
    /** 0 = the air stands still, 1 = the wind is back. The dust keeps what it has streamed when the wind drops again. */
    wake(k) { pull = Math.min(1, Math.max(0, k)); },
    dispose() {
      for (const x of keep) x.dispose(); if (scene.environment === env?.texture) scene.environment = null; env?.dispose(); for (const m of passes) m.dispose(); painter.dispose(); rig.dispose(); scene.remove(root); scene.fog = oldFog;
    },
  };
  stats.ms.total = Math.round(performance.now() - t0);
  return world;
}
export { create };
