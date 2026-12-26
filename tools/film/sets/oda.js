// Oda Marrin, keeper of Sallow Light, for the film. Made to be seen against light, from behind, from the side at a distance, or as sleeves
// and hands at the edge of the picture. All poses side by side: tools/film/sets/oda.test.html (its header says how to look at it).
//
//   import { createOda, createHands } from '../sets/oda.js';
//
// SPACE. She is 1.66 m tall and built at 1 unit = 1 m. scale: 1 on the coast, F.M (2.86) next to the float and in rooms. Every point you hand
// over (places, targets, paths) is in the units of the SCENE; the scaling is done here. Bearings as in the rig: 0 = -Z, 90 = +X. Angles in degrees.
// TIME. Coat and sleeves are real cloth, worked out in steps of 1/240 s: call update(dt) once per frame(), AFTER setting the pose, with the dt
// you were given. The pose itself must follow from t. A pose may start anywhere: the first update() lets the cloth fall into place; after a
// cut in time or place inside one shot call reset().
//
// THE WHOLE WOMAN
//   const oda = createOda({ scale: F.M, ground: (x, z) => y, gloves: 'wool'|'bare' }); F.scene.add(oda.root);     // bare = fingerless gloves
//   createOda({ ..., hem: 0.46, belt: true, wrap: true }): other clothes. hem: metres from the ground to the coat's edge; belt: tied in at the waist; wrap: scarf up over mouth and nose, cap down to the brows
//   oda.place([x, y, z], az)                     feet on this spot, facing az
//   oda.walk(path, s, { step, stop, close })     along F.path(): s metres of HERS from its start (constant speed: s = v * t; easy pace 0.8 m/s). Foot n comes down at s = n * step (0.56 m),
//                                                even n = left. stop: the last footfall (a multiple of step); then close 0..1 brings the other foot up beside it
//   oda.pose.stoop, .crouch      0..1            bend from the hips / go down on the haunches. Together they reach the ground
//   oda.pose.lean, .twist                        degrees: sideways (+ to her right), and shoulders against hips (+ to her right)
//   oda.look(point | null)                       turns the head there. Or pose.headYaw, .headPitch, .headTilt in degrees
//   oda.reach('L'|'R', point, { k, pose, dir, palm, anchor, elbow })   k 0..1 from wherever the hand hangs to the target. See HANDS for the rest. reach('L', null) lets go
//   oda.level = F.level('oda')                   a small sign that she is speaking
//   oda.lantern: { side: 'R'|'L'|null, raise: 0..1, lit: 0..1, power, glow, light, flame }     .side puts it in that hand, raise lifts it before her. light is a THREE.PointLight
//   oda.blow({ tip, spin, breath, k })           glassblower's pipe at her lips, its far end at `tip`; spin in degrees; breath 0..1 fills cheeks and shoulders, back. oda.pipe.tip: an Object3D at the far end, turning with it
//   oda.colour({ coat, scarf, cap, gloves, skin })     linear colours, if a scene needs others
//
// HANDS ONLY, for close pictures: finer, with wool fibres and a sleeve
//   const hands = createHands({ scale: F.M, gloves: 'wool' }); F.scene.add(hands.root);        // arm: metres of forearm (0.345), long: metres of sleeve on it (arm * 1.194; less = fewer folds)
//   hands.L, hands.R (hide one with .visible = false)
//   hands.R.set({ at, anchor: 'palm'|'pinch'|'grip'|'wrist', dir, palm, pose, elbow });  hands.update(dt)
//     at      where that part of the hand is     dir: wrist to knuckles     palm: where the palm looks (both are vectors in scene space)
//     pose    'rest' 'flat' 'cup' 'grip' 'pinch' 'point' 'steady', or a mixture { rest: .4, pinch: .6 }
//     elbow   a point, if the forearm should come from somewhere special. Otherwise it follows the hand, a little lower
//   hands.R.pinch, hands.R.palm   Vector3 in scene units: between thumb and forefinger; middle of the palm. For threads and things held
//   hands.tie(at, k, { size })    both hands tie a thread at `at`: k 0..1 = once round, cross, pull tight. Then draw the thread from L.pinch to `at` to R.pinch
import * as THREE from 'three';

const V = THREE.Vector3, Q = THREE.Quaternion, D = Math.PI / 180, UP = new V(0, 1, 0);
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), lerp = (a, b, k) => a + (b - a) * k, ss = (a, b, x) => { const k = clamp((x - a) / (b - a)); return k * k * (3 - 2 * k); };
const rng = (s) => () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const vec = (a) => (Array.isArray(a) ? new V(...a) : a.clone());
const basis = (x, y, z) => new Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
/** Turns -Y to `dir` with as little twist as possible, starting from q0. */
const swing = (q0, dir) => { const d = new V(0, -1, 0).applyQuaternion(q0); return new Q().setFromUnitVectors(d, dir).multiply(q0); };

// ---------------------------------------------------------------- cloth pictures: r how light, g how high, b fibre length, a fibre lean. All tile

let tex = null;
function textures() {
  if (tex) return tex; const R = rng(7);
  const make = (n, fill) => { const d = new Uint8Array(n * n * 4); fill(d, n); const t = new THREE.DataTexture(d, n, n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t; };
  const strokes = (n, count, len, curl) => { // loose fibres lying on each other
    const h = new Float32Array(n * n).fill(0.35);
    for (let k = 0; k < count; k++) { let x = R() * n, y = R() * n, a = R() * 7; const b = 0.25 + 0.75 * R(), c = (R() - 0.5) * curl, l = len * (0.5 + R()); for (let i = 0; i < l; i++) { x += Math.cos(a); y += Math.sin(a); a += c; const q = ((y | 0) + n * 8) % n * n + ((x | 0) + n * 8) % n; h[q] = lerp(h[q], b, 0.55); } }
    return h;
  };
  const finish = (d, n, h, light) => { const R2 = rng(99); for (let i = 0; i < n * n; i++) { const v = clamp(h[i]); d[i * 4] = 255 * clamp(light(v, i)); d[i * 4 + 1] = 255 * v; d[i * 4 + 2] = 255 * R2(); d[i * 4 + 3] = 255 * R2(); } };
  tex = {
    // heavy melton: 9 cm
    wool: make(1024, (d, n) => { const h = strokes(n, 26000, 26, 0.12); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) h[y * n + x] = h[y * n + x] * 0.8 + 0.1 + 0.10 * 0; const W = 38; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const a = (x + y) / n * W % 1, b = (x - y + n) / n * W * 0.5 % 1; h[y * n + x] = clamp(h[y * n + x] * 0.78 + 0.26 * Math.sin(a * Math.PI) ** 0.7 * (0.75 + 0.25 * Math.sin(b * Math.PI * 2)) - 0.08); } for (let k = 0; k < 260; k++) { let x = R() * n, y = R() * n, a = R() * 7; const l = 8 + R() * 26; for (let i = 0; i < l; i++) { x += Math.cos(a); y += Math.sin(a); a += (R() - 0.5) * 0.5; for (let e = -1; e <= 1; e++) for (let f = -1; f <= 1; f++) { const q = (((y + e) | 0) + 4 * n) % n * n + (((x + f) | 0) + 4 * n) % n; h[q] = lerp(h[q], 1, 0.3); } } } finish(d, n, h, (v) => 0.30 + 1.05 * v * v); }),
    // stocking stitch: 12 by 16 stitches on 5.4 cm
    knit: make(512, (d, n) => { const f = strokes(n, 9000, 14, 0.25), h = new Float32Array(n * n); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const u = x / n * 12 % 1, v = y / n * 16, s = Math.abs(u - 0.5) * 2, side = u > 0.5 ? 1 : 0; let top = 0;
      for (let k = -1; k <= 1; k++) { const t = v % 1 + k + 0.25 * side * 0, c = 0.24 + 0.55 * t, a = (s - c) / 0.50, b = (t - 0.5) / 0.86, e = 1 - a * a - b * b; if (e > 0) top = Math.max(top, Math.sqrt(e) * (0.94 + 0.06 * Math.sin((t * 2.2 + a * 0.9) * 6.283))); }
      h[y * n + x] = top * 0.8 + f[y * n + x] * 0.2; } finish(d, n, h, (v) => 0.18 + 0.95 * v); }),
    macro: make(256, (d, n) => { const g = [4, 8, 16, 32].map((c) => [c, Float32Array.from({ length: c * c }, R)]); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { let s = 0, w = 0; for (const [c, v] of g) { const X = x / n * c, Y = y / n * c, i = X | 0, j = Y | 0, a = ss(0, 1, X - i), b = ss(0, 1, Y - j), q = (p, r) => v[(r % c) * c + p % c], k = 1 / Math.sqrt(c); s += k * lerp(lerp(q(i, j), q(i + 1, j), a), lerp(q(i, j + 1), q(i + 1, j + 1), a), b); w += k; } d.fill(255 * clamp((s / w - 0.5) * 1.9 + 0.5), (y * n + x) * 4, (y * n + x) * 4 + 4); } }),
    // skin of an old hand: 5 cm
    skin: make(512, (d, n) => { const h = strokes(n, 2600, 40, 0.05); finish(d, n, h, (v) => 0.8 + 0.3 * v); }),
  };
  return tex;
}

/** Cloth, knitwear, skin. tri: pattern laid on from three sides of the rest position (sculpted things), else uv in metres. fuzz: > 0 makes it a layer of standing fibres at that height (0..1 of `pile` metres). */
function fabric(kind, { colour, tri = false, scale = 1, sheen = 1, rough = 0.95, bump = 0.0006, fuzz = 0, pile = 0.002, zone = false, side = THREE.FrontSide, puff = false, hem = 0 } = {}) {
  const m = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(...colour), roughness: rough, metalness: 0, side, sheen, sheenRoughness: 0.45, sheenColor: new THREE.Color(0.12, 0.112, 0.105) }), T = textures(), tile = { wool: 0.09, knit: 0.054, skin: 0.05 }[kind];
  if (kind === 'skin') { m.sheen = 0; m.roughness = 0.55; }
  const u = m.userData.u = { tCloth: { value: T[kind] }, tSkin: { value: T.skin }, uTile: { value: 1 / tile }, uBump: { value: bump * scale }, uH: { value: fuzz }, uPile: { value: pile }, uPuff: { value: 0 }, tMacro: { value: T.macro }, uHem: { value: hem } };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vRp, vRn; varying vec2 vCuv; varying float vZone; uniform float uH, uPile, uPuff;\n${zone ? 'attribute float zone;' : ''}${puff ? 'attribute float cheek;' : ''}`)
      .replace('#include <begin_vertex>', `vec3 transformed = position + normal * uH * uPile; vRp = position; vRn = normal; vCuv = uv; vZone = ${zone ? 'zone' : '0.'};${puff ? 'transformed += normal * cheek * uPuff;' : ''}`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vRp, vRn; varying vec2 vCuv; varying float vZone; uniform sampler2D tCloth, tSkin, tMacro; uniform float uTile, uBump, uH, uHem;
      vec4 cloth(sampler2D t, vec3 p, vec2 c, vec3 w) { ${tri ? 'return texture2D(t, p.xy * uTile) * w.z + texture2D(t, p.zy * uTile) * w.x + texture2D(t, p.xz * uTile) * w.y;' : 'return texture2D(t, c * uTile);'} }`)
      .replace('#include <map_fragment>', `vec3 cw = pow(abs(normalize(vRn)), vec3(5.)); cw /= cw.x + cw.y + cw.z; vec4 cl = cloth(tCloth, vRp, vCuv, cw); float bare = smoothstep(.45, .55, vZone);
      ${fuzz ? `{ vec2 lean = (cl.ba - .5) * .012 * uH; vec4 fb = cloth(tCloth, vRp * 1.7 + vec3(lean, lean.x), vCuv * 1.7 + lean, cw); if (bare > .5 || fb.b * fb.b < uH * .92 + .04) discard; diffuseColor.rgb *= .8 + 1.1 * uH; }` : 'diffuseColor.rgb *= cl.r;'}
      float mac = texture2D(tMacro, ${tri ? 'vRp.xy * 5. + vRp.z * 3.' : 'vCuv * 1.6'}).r, wet = uHem > 0. ? smoothstep(uHem - .30, uHem - .02, vCuv.y + (mac - .5) * .45) : 0.; diffuseColor.rgb *= (.55 + .9 * mac) * (1. - .55 * wet);
      ${zone ? 'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.42, .235, .17) * cloth(tSkin, vRp, vCuv, cw).r, bare);' : ''}`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(roughness, .42, wet * .8);').replace('#include <normal_fragment_maps>', `{ vec3 ax = dFdx(vRp), ay = dFdy(vRp); vec2 cx = dFdx(vCuv), cy = dFdy(vCuv); float h0 = cl.g; ${zone ? 'float k = mix(uBump, uBump * .25, bare);' : 'float k = uBump;'}
        vec2 dH = vec2(cloth(tCloth, vRp + ax, vCuv + cx, cw).g - h0, cloth(tCloth, vRp + ay, vCuv + cy, cw).g - h0) * k; vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1) * faceDirection;
        vec3 g = sign(det) * (dH.x * r1 + dH.y * r2); normal = normalize(abs(det) * normal - g); }`);

  };
  m.customProgramCacheKey = () => `oda|${kind}|${tri}|${fuzz > 0}|${zone}|${puff}`; return m;
}
/** Stands fibres on a mesh: a few thin layers of cut-out cloth over it. */
function furry(mesh, kind, o, layers = 7) {
  const g = new THREE.Group();
  for (let i = 1; i <= layers; i++) { const mat = fabric(kind, { ...o, fuzz: i / layers }), f = mesh.isSkinnedMesh ? new THREE.SkinnedMesh(mesh.geometry, mat) : new THREE.Mesh(mesh.geometry, mat); if (f.isSkinnedMesh) f.bind(mesh.skeleton, mesh.bindMatrix); f.frustumCulled = false; f.receiveShadow = true; g.add(f); }
  return g;
}

// ---------------------------------------------------------------- shapes from distance fields

const len = Math.hypot, smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
const cap = (x, y, z, a, b, ra, rb) => { const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], px = x - a[0], py = y - a[1], pz = z - a[2], t = clamp((px * dx + py * dy + pz * dz) / (dx * dx + dy * dy + dz * dz)); return len(px - dx * t, py - dy * t, pz - dz * t) - lerp(ra, rb, t); };
const ell = (x, y, z, c, r) => { const px = x - c[0], py = y - c[1], pz = z - c[2], k0 = len(px / r[0], py / r[1], pz / r[2]), k1 = len(px / (r[0] * r[0]), py / (r[1] * r[1]), pz / (r[2] * r[2])); return k1 < 1e-9 ? -Math.min(...r) : k0 * (k0 - 1) / k1; };
/** Surface nets, then every vertex is moved onto the surface and gets the true normal. */
function sculpt(f, lo, hi, h) {
  const n = lo.map((a, i) => Math.ceil((hi[i] - a) / h) + 1), [nx, ny, nz] = n, F = new Float32Array(nx * ny * nz), B = 5, at = (i, j, k) => (k * ny + j) * nx + i;
  for (let k = 0; k < nz; k += B) for (let j = 0; j < ny; j += B) for (let i = 0; i < nx; i += B) {
    const c = (B - 1) / 2, d = f(lo[0] + (i + c) * h, lo[1] + (j + c) * h, lo[2] + (k + c) * h), far = Math.abs(d) > h * B * 1.3;
    for (let r = k; r < Math.min(nz, k + B); r++) for (let q = j; q < Math.min(ny, j + B); q++) for (let p = i; p < Math.min(nx, i + B); p++) F[at(p, q, r)] = far ? d : f(lo[0] + p * h, lo[1] + q * h, lo[2] + r * h);
  }
  const id = new Int32Array(F.length).fill(-1), P = [], I = [], E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]], C = Array.from({ length: 8 }, (_, i) => [i & 1, (i >> 1) & 1, (i >> 2) & 1]);
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const v = C.map((c) => F[at(i + c[0], j + c[1], k + c[2])]); let m = 0; for (let q = 0; q < 8; q++) if (v[q] < 0) m++; if (!m || m === 8) continue;
    let x = 0, y = 0, z = 0, w = 0; for (const [a, b] of E) if (v[a] < 0 !== v[b] < 0) { const t = v[a] / (v[a] - v[b]); x += lerp(C[a][0], C[b][0], t); y += lerp(C[a][1], C[b][1], t); z += lerp(C[a][2], C[b][2], t); w++; }
    id[at(i, j, k)] = P.length / 3; P.push(lo[0] + (i + x / w) * h, lo[1] + (j + y / w) * h, lo[2] + (k + z / w) * h);
  }
  const quad = (a, b, c, d, flip) => { if (flip) I.push(a, c, b, a, d, c); else I.push(a, b, c, a, c, d); };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const s = F[at(i, j, k)] < 0;
    if (s !== F[at(i + 1, j, k)] < 0) quad(id[at(i, j - 1, k - 1)], id[at(i, j, k - 1)], id[at(i, j, k)], id[at(i, j - 1, k)], !s);
    if (s !== F[at(i, j + 1, k)] < 0) quad(id[at(i - 1, j, k - 1)], id[at(i - 1, j, k)], id[at(i, j, k)], id[at(i, j, k - 1)], !s);
    if (s !== F[at(i, j, k + 1)] < 0) quad(id[at(i - 1, j - 1, k)], id[at(i, j - 1, k)], id[at(i, j, k)], id[at(i - 1, j, k)], !s);
  }
  const N = new Float32Array(P.length), e = h * 0.4, grad = (x, y, z) => { const a = f(x + e, y, z) - f(x - e, y, z), b = f(x, y + e, z) - f(x, y - e, z), c = f(x, y, z + e) - f(x, y, z - e), l = len(a, b, c) || 1; return [a / l, b / l, c / l]; };
  for (let q = 0; q < P.length; q += 3) { for (let s = 0; s < 2; s++) { const d = f(P[q], P[q + 1], P[q + 2]), g = grad(P[q], P[q + 1], P[q + 2]); for (let a = 0; a < 3; a++) P[q + a] -= g[a] * clamp(d, -h, h) * 0.9; } N.set(grad(P[q], P[q + 1], P[q + 2]), q); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(P.length / 3 * 2), 2)); g.setIndex(I); return g;
}

// ---------------------------------------------------------------- hands. Hand space: wrist at 0, +Y to the fingers, +Z out of the palm, thumb towards +X on the right hand and -X on the left

const FING = [ // base, lengths, radius at base and tip, spread
  { b: [0.029, 0.091, 0.000], l: [0.043, 0.027, 0.021], r: [0.0100, 0.0082], s: 4 }, { b: [0.0085, 0.096, -0.002], l: [0.047, 0.031, 0.022], r: [0.0102, 0.0083], s: 0 },
  { b: [-0.0125, 0.091, -0.001], l: [0.043, 0.029, 0.022], r: [0.0097, 0.0079], s: -5 }, { b: [-0.0315, 0.081, 0.003], l: [0.034, 0.021, 0.019], r: [0.0088, 0.0071], s: -12 },
];
const THUMB = { b: [0.024, 0.022, 0.008], l: [0.044, 0.033, 0.027], r: [0.0150, 0.0098], d: [0.60, 0.72, 0.36], f: [-0.62, 0.18, 0.76] };
const same = (a) => [a, a, a, a], POSES = {
  rest: { f: [[18, 26, 14], [22, 32, 16], [26, 34, 16], [30, 34, 16]], t: [6, 0, 10, 12] },
  flat: { f: same([4, 7, 4]), t: [-6, -4, 2, 2], s: 1.25 },
  cup: { f: [[34, 30, 16], [32, 31, 17], [34, 31, 17], [38, 33, 18]], t: [10, -14, 8, 10], s: 0.5 },
  grip: { f: [[70, 84, 40], [74, 88, 42], [76, 88, 42], [78, 86, 42]], t: [34, 12, 28, 34], s: 0.3 },
  pinch: { f: [[50, 44, 20], [54, 50, 28], [48, 54, 28], [44, 54, 26]], t: [30, 4, 16, 14], s: 0.6 },
  point: { f: [[16, 12, 8], [64, 80, 40], [70, 84, 40], [72, 82, 40]], t: [32, 8, 24, 26], s: 0.5 },
  steady: { f: [[36, 24, 12], [42, 30, 16], [48, 38, 20], [52, 42, 20]], t: [14, -10, 10, 14], s: 0.8 },
};
const mixPose = (p) => { if (typeof p === 'string') return POSES[p] ?? POSES.rest; const out = { f: [0, 1, 2, 3].map(() => [0, 0, 0]), t: [0, 0, 0, 0], s: 0 }; let w = 0; for (const k in p) { const q = POSES[k], a = p[k]; if (!q || !a) continue; w += a; q.f.forEach((f, i) => f.forEach((x, j) => { out.f[i][j] += x * a; })); q.t.forEach((x, j) => { out.t[j] += x * a; }); out.s += (q.s ?? 1) * a; } if (w) { out.f.forEach((f) => f.forEach((_, j) => { f[j] /= w; })); out.t.forEach((_, j) => { out.t[j] /= w; }); out.s /= w; } return out; };

function handBones(side) {
  const root = new THREE.Bone(), all = [root], fingers = [], X = new V(1, 0, 0), Z = new V(0, 0, 1);
  const chain = (b, l, q0) => { const c = []; let up = root; for (let i = 0; i < 3; i++) { const o = new THREE.Bone(); o.position.set(...(i ? [0, l[i - 1], 0] : b)); up.add(o); all.push(o); c.push(o); up = o; } const tip = new THREE.Object3D(); tip.position.y = l[2]; up.add(tip); fingers.push({ c, q0, tip, l }); }, fore = new THREE.Bone(); root.add(fore);
  for (const f of FING) chain([f.b[0] * side, f.b[1], f.b[2]], f.l, new Q().setFromAxisAngle(Z, -side * f.s * D));
  { const y = new V(THUMB.d[0] * side, THUMB.d[1], THUMB.d[2]).normalize(), z = new V(THUMB.f[0] * side, THUMB.f[1], THUMB.f[2]); z.addScaledVector(y, -z.dot(y)).normalize(); chain([THUMB.b[0] * side, THUMB.b[1], THUMB.b[2]], THUMB.l, basis(new V().crossVectors(y, z), y, z)); }
  all.push(fore); const q = new Q(); const set = (p) => { fingers.forEach((f, i) => { if (i < 4) { f.c[0].quaternion.setFromAxisAngle(Z, -side * FING[i].s * (p.s ?? 1) * D).multiply(q.setFromAxisAngle(X, p.f[i][0] * D)); for (const j of [1, 2]) f.c[j].quaternion.setFromAxisAngle(X, p.f[i][j] * D); } else { f.c[0].quaternion.copy(f.q0).multiply(q.setFromAxisAngle(Z, side * p.t[1] * D)).multiply(q.setFromAxisAngle(X, p.t[0] * D)); f.c[1].quaternion.setFromAxisAngle(X, p.t[2] * D); f.c[2].quaternion.setFromAxisAngle(X, p.t[3] * D); } }); };
  return { root, all, fingers, set, fore };
}
const handGeo = new Map();
/** One hand in its rest pose with its weights. bare: gloves without fingertips. */
function handGeometry(side, bare, cell) {
  const key = `${side}${bare}${cell}`; if (handGeo.has(key)) return handGeo.get(key);
  const H = handBones(side); H.set({ f: same([10, 14, 8]), t: [4, 0, 6, 6] }); H.root.updateMatrixWorld(true);
  const P = (o) => new V().setFromMatrixPosition(o.matrixWorld).toArray(), chains = H.fingers.map((f, i) => ({ p: [...f.c.map(P), P(f.tip)], l: f.l, r: (FING[i] ?? THUMB).r })), S = side;
  const cut = [0.040, 0.043, 0.040, 0.031, 0.046 + 0.026];                  // where a fingerless glove ends, along the finger
  const along = (c, x, y, z) => { let best = 1e9, s = 0, t0 = 0, L = 0; for (let i = 0; i < 3; i++) { const a = c.p[i], b = c.p[i + 1], dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], q = ((x - a[0]) * dx + (y - a[1]) * dy + (z - a[2]) * dz) / (c.l[i] * c.l[i]), t = clamp(q, i ? 0 : -1, 1), d = len(x - a[0] - dx * t, y - a[1] - dy * t, z - a[2] - dz * t); if (d < best) { best = d; s = L + (i ? t : t) * c.l[i]; t0 = t; } L += c.l[i]; } void t0; return [best, s, L]; };
  const finger = (i, x, y, z) => { const c = chains[i], [d, s, L] = along(c, x, y, z), k = clamp(s / L), r = lerp(c.r[0], c.r[1], k), joint = i < 4 ? 0.0007 * (Math.exp(-(((s - c.l[0]) / 0.007) ** 2)) + Math.exp(-(((s - c.l[0] - c.l[1]) / 0.006) ** 2))) : 0.001 * Math.exp(-(((s - c.l[0] - c.l[1]) / 0.008) ** 2)); let g = 0.0019; if (bare) g = s < cut[i] ? 0.0021 + 0.0011 * Math.exp(-(((s - cut[i] + 0.003) / 0.0026) ** 2)) : -0.0002; return (s < 0 ? len(d, 0) : d) - r - joint - g; };
  const palm = (x, y, z) => { let d = cap(x, y, z, [0.012 * S, 0.004, 0], [-0.012 * S, 0.004, 0], 0.0215, 0.0215); const k = 0.014;
    for (const [i, w] of [[0, 0.013], [1, 0.013], [2, 0.0125], [3, 0.012]]) { const b = FING[i].b; d = smin(d, cap(x, y, z, [(0.014 - 0.0095 * i) * S, 0.012, 0], [b[0] * S, b[1] - 0.004, b[2]], 0.0175, w), k); }
    d = smin(d, cap(x, y, z, [0.017 * S, 0.018, 0.010], [0.029 * S, 0.052, 0.014], 0.0165, 0.012), 0.014); d = smin(d, cap(x, y, z, [-0.024 * S, 0.018, 0.008], [-0.029 * S, 0.056, 0.007], 0.0135, 0.011), 0.012);
    const cuff = cap(x, y, z, [0, 0.004, 0], [0, -0.075, 0], 0.0285, 0.034) * 0.98; return smin(d, cuff, 0.014) - 0.0012; };
  const field = (x, y, z) => { let d = palm(x, y, z); for (let i = 0; i < 5; i++) d = smin(d, finger(i, x, y, z), i < 4 ? 0.0075 : 0.013); return d; };
  const g = sculpt(field, S > 0 ? [-0.058, -0.086, -0.045] : [-0.094, -0.086, -0.045], S > 0 ? [0.094, 0.212, 0.075] : [0.058, 0.212, 0.075], cell), pos = g.attributes.position, n = pos.count, si = new Uint16Array(n * 4), sw = new Float32Array(n * 4), zone = new Float32Array(n);
  for (let v = 0; v < n; v++) {
    const x = pos.getX(v), y = pos.getY(v), z = pos.getZ(v); let bi = 0, bd = 1e9, bs = 0; for (let i = 0; i < 5; i++) { const [d, s] = along(chains[i], x, y, z), e = d - chains[i].r[0]; if (e < bd) { bd = e; bi = i; bs = s; } }
    const c = chains[bi], near = 1 - ss(0.003, bi === 4 ? 0.024 : 0.015, bd), r = bi === 4 ? 0.015 : 0.0125, w1 = ss(-r, r, bs) * near, w2 = ss(c.l[0] - 0.008, c.l[0] + 0.008, bs), w3 = ss(c.l[0] + c.l[1] - 0.007, c.l[0] + c.l[1] + 0.007, bs), b = 1 + bi * 3;
    if (y < 0.004) { const w = 1 - ss(-0.034, 0.004, y); si.set([0, 16, 0, 0], v * 4); sw.set([1 - w, w, 0, 0], v * 4); } else { si.set([0, b, b + 1, b + 2], v * 4); sw.set([1 - w1, w1 * (1 - w2), w1 * w2 * (1 - w3), w1 * w2 * w3], v * 4); } zone[v] = bare && near > 0.3 ? ss(cut[bi] - 0.0006, cut[bi] + 0.0006, bs) : 0;
  }
  g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4)); g.setAttribute('zone', new THREE.BufferAttribute(zone, 1));
  const out = { g, inv: H.all.map((b) => b.matrixWorld.clone().invert()) }; handGeo.set(key, out); return out;
}
const WOOL = { coat: [0.030, 0.034, 0.044], scarf: [0.165, 0.150, 0.125], cap: [0.040, 0.050, 0.066], gloves: [0.200, 0.180, 0.150], hair: [0.22, 0.21, 0.195], boots: [0.018, 0.016, 0.014] };

class Hand {
  constructor(side, { gloves = 'wool', cell = 0.003, fur = 0, scale = 1, colour = WOOL.gloves } = {}) {
    const bare = gloves === 'bare', { g, inv } = handGeometry(side, bare, cell), H = this.H = handBones(side); this.side = side; this.bare = bare; this.p = new V(); this.q = new Q();
    const o = { colour, tri: true, scale, zone: true, bump: 0.0011, sheen: 0.7, pile: 0.0021 }, m = this.mesh = new THREE.SkinnedMesh(g, fabric('knit', o)); this.mats = [m.material];
    m.add(H.root); m.bind(new THREE.Skeleton(H.all, inv), new THREE.Matrix4()); m.frustumCulled = false; m.castShadow = m.receiveShadow = true;
    this.root = new THREE.Group(); this.root.add(m); if (fur) { const f = furry(m, 'knit', o, fur); f.children.forEach((c) => this.mats.push(c.material)); this.root.add(f); }
    this.pose('rest'); this.pinchLocal = new V(); this.pinch = new V(); this.palm = new V();
  }
  pose(p) { this.H.set(mixPose(p)); this.H.root.updateMatrixWorld(true); }
  /** Where a part of the hand lies in hand space, for the pose it has now. */
  anchor(name) {
    if (name === 'wrist') return new V(); if (name === 'grip') return new V(0, 0.094, 0.026); if (name !== 'pinch') return new V(0, 0.058, 0.022);
    const inv = this.mesh.matrixWorld.clone().invert(), tip = (i) => { const f = this.H.fingers[i]; return new V(0, f.l[2] * 0.72, 0.008).applyMatrix4(f.c[2].matrixWorld).applyMatrix4(inv); }; return tip(0).lerp(tip(4), 0.5);
  }
  /** Wrist at p, turned by q (metres of hers). */
  put(p, q) { this.p.copy(p); this.q.copy(q); this.root.position.copy(p); this.root.quaternion.copy(q); this.root.updateMatrixWorld(true); }
  /** Bends the wrist: the knitted cuff follows the forearm that comes from `elbow`. */
  bend(elbow) { const d = elbow.clone().sub(this.p).normalize().applyQuaternion(this.q.clone().invert()); this.H.fore.quaternion.setFromUnitVectors(new V(0, -1, 0), d); }
  points() { this.pinch.copy(this.anchor('pinch').applyMatrix4(this.mesh.matrixWorld)); this.palm.copy(this.anchor('palm').applyMatrix4(this.mesh.matrixWorld)); }
}
/** Attitude of a hand from two directions. */
const handQ = (dir, palm) => { const y = vec(dir).normalize(), z = vec(palm); z.addScaledVector(y, -z.dot(y)); if (z.lengthSq() < 1e-6) z.set(0, 0, 1).addScaledVector(y, -y.z); z.normalize(); return basis(new V().crossVectors(y, z), y, z); };

// ---------------------------------------------------------------- cloth: position based, many small steps

const H = 1 / 240;
class Cloth {
  /** A tube open at both ends, slit along the seam where tie(j) is false. shape(i, j): rest position in metres; pin(j): carried by the body. */
  constructor({ cols, rows, shape, pin, tie = () => true, fine = 2, stretch = 1, bend = 0.06, shear = 0.25, thick = 0.004, fold = 0.03, drag = 0.9, material }) {
    const n = this.n = cols + 1, N = n * rows; Object.assign(this, { cols, rows, pin, fine, thick, fold, drag, tied: Array.from({ length: rows }, (_, j) => tie(j)) });
    this.rest = new Float32Array(N * 3); this.p = new Float32Array(N * 3); this.o = new Float32Array(N * 3); this.w = new Uint8Array(N); this.reach = new Float32Array(N); this.hold = new Int32Array(N); this.pins = []; this.uv = new Float32Array(N * 2);
    for (let j = 0; j < rows; j++) for (let i = 0; i < n; i++) { const k = j * n + i; this.rest.set(shape(i, j), k * 3); this.w[k] = pin(j) ? 0 : 1; if (pin(j)) this.pins.push(k); }
    this.pins = Int32Array.from(this.pins); this.pinA = new Float32Array(this.pins.length * 3); this.pinB = new Float32Array(this.pins.length * 3);
    const d = (a, b) => len(this.rest[a * 3] - this.rest[b * 3], this.rest[a * 3 + 1] - this.rest[b * 3 + 1], this.rest[a * 3 + 2] - this.rest[b * 3 + 2]), A = [], L = [], K = [], add = (a, b, k, f = 1) => { if (this.w[a] + this.w[b] === 0) return; A.push(a, b); L.push(d(a, b) * f); K.push(k); };
    for (let j = 0; j < rows; j++) for (let i = 0; i < n; i++) {
      const k = j * n + i; if (i < cols) add(k, k + 1, 1, stretch); if (j < rows - 1) { add(k, k + n, 1); if (i < cols) { add(k, k + n + 1, shear); add(k + 1, k + n, shear); } }
      if (i < cols - 1) add(k, k + 2, bend); else if (i === cols - 1 && this.tied[j]) add(k, j * n + 1, bend); if (j < rows - 2) add(k, k + 2 * n, bend * 1.4);
      if (j) { const up = k - n; if (!this.w[k]) { this.reach[k] = 0; this.hold[k] = k; } else { this.reach[k] = this.reach[up] + d(k, up); this.hold[k] = this.hold[up]; } } else this.hold[k] = k;
      this.uv[k * 2] = i * d(Math.floor(rows / 2) * n, Math.floor(rows / 2) * n + 1); this.uv[k * 2 + 1] = j ? this.uv[(k - n) * 2 + 1] + d(k, k - n) : 0;
    }
    this.ca = Int32Array.from(A); this.cl = Float32Array.from(L); this.ck = Float32Array.from(K); this.floor = null; this.#mesh(material);
  }
  /** Puts the whole cloth where place(rest) says. */
  lay(place) { const v = new V(); for (let k = 0; k < this.w.length; k++) { place(v.fromArray(this.rest, k * 3), (k / this.n) | 0); v.toArray(this.p, k * 3); v.toArray(this.o, k * 3); } this.pins.forEach((k, i) => { for (let a = 0; a < 3; a++) this.pinA[i * 3 + a] = this.pinB[i * 3 + a] = this.p[k * 3 + a]; }); }
  /** place(rest, row): where the carried part is now. */
  carry(place) { this.pinA.set(this.pinB); const v = new V(); this.pins.forEach((k, i) => { place(v.fromArray(this.rest, k * 3), (k / this.n) | 0); v.toArray(this.pinB, i * 3); }); }
  /** One step; f 0..1 = how far between the last and this position of the body. col: [{ a, b, a0, b0, ra, rb }] */
  step(f, col, pull) {
    const { p, o, w, ca, cl, ck, n, rows, cols } = this, N = w.length, damp = Math.exp(-this.drag * H), g = 9.81 * H * H;
    for (let k = 0, q = 0; k < N; k++, q += 3) if (w[k]) { const x = p[q], y = p[q + 1], z = p[q + 2]; let vx = (x - o[q]) * damp, vy = (y - o[q + 1]) * damp, vz = (z - o[q + 2]) * damp; const v = vx * vx + vy * vy + vz * vz; if (v > 9e-4) { const s = 0.03 / Math.sqrt(v); vx *= s; vy *= s; vz *= s; } o[q] = x; o[q + 1] = y; o[q + 2] = z; p[q] = x + vx; p[q + 1] = y + vy - g; p[q + 2] = z + vz; }
    for (let i = 0; i < this.pins.length; i++) { const q = this.pins[i] * 3; for (let a = 0; a < 3; a++) { o[q + a] = p[q + a]; p[q + a] = this.pinA[i * 3 + a] + (this.pinB[i * 3 + a] - this.pinA[i * 3 + a]) * f; } }
    for (let it = 0; it < 2; it++) {
      for (let c = 0, e = 0; c < cl.length; c++, e += 2) { const a = ca[e] * 3, b = ca[e + 1] * 3, wa = w[ca[e]], wb = w[ca[e + 1]], dx = p[b] - p[a], dy = p[b + 1] - p[a + 1], dz = p[b + 2] - p[a + 2], d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-9, s = (d - cl[c]) / d * ck[c] / (wa + wb); if (wa) { p[a] += dx * s; p[a + 1] += dy * s; p[a + 2] += dz * s; } if (wb) { p[b] -= dx * s; p[b + 1] -= dy * s; p[b + 2] -= dz * s; } }
      for (let j = 0; j < rows; j++) if (this.tied[j] && w[j * n]) { const a = j * n * 3, b = (j * n + cols) * 3; for (let q = 0; q < 3; q++) p[a + q] = p[b + q] = (p[a + q] + p[b + q]) / 2; }
    }
    for (let k = 0, q = 0; k < N; k++, q += 3) if (w[k]) { const h = this.hold[k] * 3, dx = p[q] - p[h], dy = p[q + 1] - p[h + 1], dz = p[q + 2] - p[h + 2], d = Math.sqrt(dx * dx + dy * dy + dz * dz), m = this.reach[k] * 1.01; if (d > m) { const s = m / d; p[q] = p[h] + dx * s; p[q + 1] = p[h + 1] + dy * s; p[q + 2] = p[h + 2] + dz * s; } }
    pull?.(p, o, f);
    for (const c of col) {
      const ax = lerp(c.a0.x, c.a.x, f), ay = lerp(c.a0.y, c.a.y, f), az = lerp(c.a0.z, c.a.z, f), bx = lerp(c.b0.x, c.b.x, f) - ax, by = lerp(c.b0.y, c.b.y, f) - ay, bz = lerp(c.b0.z, c.b.z, f) - az, L = 1 / (bx * bx + by * by + bz * bz + 1e-9), R = Math.max(c.ra, c.rb) + this.thick;
      const mx = ax + bx / 2, my = ay + by / 2, mz = az + bz / 2, far = (R + Math.sqrt(1 / L) / 2) ** 2, sx = (c.a.x - c.a0.x) * c.dt, sy = (c.a.y - c.a0.y) * c.dt, sz = (c.a.z - c.a0.z) * c.dt;
      for (let k = 0, q = 0; k < N; k++, q += 3) if (w[k]) {
        const x = p[q], y = p[q + 1], z = p[q + 2], ex = x - mx, ey = y - my, ez = z - mz; if (ex * ex + ey * ey + ez * ez > far) continue;
        const px = x - ax, py = y - ay, pz = z - az; let t = (px * bx + py * by + pz * bz) * L; t = t < 0 ? 0 : t > 1 ? 1 : t; const dx = px - bx * t, dy = py - by * t, dz = pz - bz * t, r = c.ra + (c.rb - c.ra) * t + this.thick, d2 = dx * dx + dy * dy + dz * dz; if (d2 >= r * r || d2 < 1e-12) continue;
        const d = Math.sqrt(d2), s = (r - d) / d; p[q] += dx * s; p[q + 1] += dy * s; p[q + 2] += dz * s; const m = 0.35; o[q] += (p[q] - sx - o[q]) * m; o[q + 1] += (p[q + 1] - sy - o[q + 1]) * m; o[q + 2] += (p[q + 2] - sz - o[q + 2]) * m;
      }
    }
    if (this.floor) for (let k = 0, q = 0; k < N; k++, q += 3) if (w[k] && p[q + 1] < this.floorTop) { const y = this.floor(p[q], p[q + 2]) + 0.008; if (p[q + 1] < y) { p[q + 1] = y; o[q] = lerp(o[q], p[q], 0.5); o[q + 2] = lerp(o[q + 2], p[q + 2], 0.5); } }
  }
  #mesh(material) {
    const { fine, cols, rows, n } = this, C = this.C = cols * fine + 1, Rw = this.R = (rows - 1) * fine + 1, T = Rw + 2, g = new THREE.BufferGeometry(), I = []; this.pos = new Float32Array(C * T * 3); this.nor = new Float32Array(C * T * 3); this.tmp = new Float32Array(C * rows * 3); const uv = new Float32Array(C * T * 2);
    const W = this.W = Array.from({ length: fine }, (_, k) => { const t = k / fine, a = t * t, b = a * t; return [-0.5 * b + a - 0.5 * t, 1.5 * b - 2.5 * a + 1, -1.5 * b + 2 * a + 0.5 * t, 0.5 * b - 0.5 * a]; }); void W;
    for (let j = 0; j < T; j++) for (let i = 0; i < C; i++) { const jj = Math.min(j, Rw - 1) / fine, a = Math.floor(jj), b = Math.min(rows - 1, a + 1); uv[(j * C + i) * 2] = this.uv[(cols * 0 + a * n) * 2] + this.uv[(Math.floor(rows / 2) * n + cols) * 2] * i / (C - 1); uv[(j * C + i) * 2 + 1] = lerp(this.uv[a * n * 2 + 1], this.uv[b * n * 2 + 1], jj - a) + Math.max(0, j - Rw + 1) * 0.012; }
    for (let j = 0; j < T - 1; j++) for (let i = 0; i < C - 1; i++) { const a = j * C + i; I.push(a, a + C, a + 1, a + 1, a + C, a + C + 1); }
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('normal', new THREE.BufferAttribute(this.nor, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(I);
    this.mesh = new THREE.Mesh(g, material); this.mesh.frustumCulled = false; this.mesh.castShadow = this.mesh.receiveShadow = true;
  }
  /** Smooths the net into the mesh that is drawn. */
  draw() {
    const { p, n, cols, rows, fine, W, C, R, tmp, pos, nor } = this;
    for (let j = 0; j < rows; j++) { const wrap = this.tied[j], b = j * n; for (let i = 0; i < C; i++) { const c = Math.min(cols - 1, Math.floor(i / fine)), k = W[i - c * fine] ?? null, q = (j * C + i) * 3; if (!k) { for (let a = 0; a < 3; a++) tmp[q + a] = p[(b + cols) * 3 + a]; continue; } const i0 = c ? c - 1 : wrap ? cols - 1 : 0, i3 = c + 2 <= cols ? c + 2 : wrap ? 1 : cols; for (let a = 0; a < 3; a++) tmp[q + a] = p[(b + i0) * 3 + a] * k[0] + p[(b + c) * 3 + a] * k[1] + p[(b + c + 1) * 3 + a] * k[2] + p[(b + i3) * 3 + a] * k[3]; } }
    for (let j = 0; j < R; j++) { const c = Math.min(rows - 2, Math.floor(j / fine)), k = W[j - c * fine] ?? [0, 0, 1, 0], r0 = Math.max(0, c - 1) * C * 3, r1 = c * C * 3, r2 = (c + 1) * C * 3, r3 = Math.min(rows - 1, c + 2) * C * 3, q = j * C * 3; for (let i = 0; i < C * 3; i++) pos[q + i] = tmp[r0 + i] * k[0] + tmp[r1 + i] * k[1] + tmp[r2 + i] * k[2] + tmp[r3 + i] * k[3]; }
    for (let j = 0; j < R; j++) { const wrap = this.tied[Math.min(rows - 1, Math.floor(j / fine))]; for (let i = 0; i < C; i++) { const q = (j * C + i) * 3, l = (i ? q - 3 : wrap ? (j * C + C - 2) * 3 : q), r = (i < C - 1 ? q + 3 : wrap ? (j * C + 1) * 3 : q), u = j ? q - C * 3 : q, d = j < R - 1 ? q + C * 3 : q, ax = pos[r] - pos[l], ay = pos[r + 1] - pos[l + 1], az = pos[r + 2] - pos[l + 2], bx = pos[d] - pos[u], by = pos[d + 1] - pos[u + 1], bz = pos[d + 2] - pos[u + 2], x = by * az - bz * ay, y = bz * ax - bx * az, z = bx * ay - by * ax, m = 1 / (Math.sqrt(x * x + y * y + z * z) || 1); nor[q] = x * m; nor[q + 1] = y * m; nor[q + 2] = z * m; } }
    // the edge is turned in: cloth has a thickness there
    const e = (R - 1) * C * 3, u = (R - 1 - fine) * C * 3; for (let i = 0; i < C * 3; i += 3) { const dx = pos[u + i] - pos[e + i], dy = pos[u + i + 1] - pos[e + i + 1], dz = pos[u + i + 2] - pos[e + i + 2], l = this.fold / (len(dx, dy, dz) || 1), th = 0.005; for (let a = 0; a < 3; a++) { const N = nor[e + i + a], q1 = e + C * 3 + i + a, q2 = q1 + C * 3, dn = [dx, dy, dz][a] * l; pos[q1] = pos[e + i + a] - N * th; nor[q1] = -dn / this.fold * 0.7 - N * 0.7; pos[q2] = pos[e + i + a] - N * th * 1.6 + dn; nor[q2] = -N; } }
    this.mesh.geometry.attributes.position.needsUpdate = this.mesh.geometry.attributes.normal.needsUpdate = true;
  }
}
/** Sleeve: hangs along -Y from its upper end. */
const sleeve = (o) => { const { cols, rows, long, top, elbow, cuff } = o; return new Cloth({ ...o, shape: (i, j) => { const v = j / (rows - 1), r = v < 0.5 ? lerp(top, elbow, v * 2) : lerp(elbow, cuff, v * 2 - 1), a = i / cols * 2 * Math.PI + Math.PI / 2; const n = (o.jitter ?? 0.002) * (Math.sin(i * 1.9 + j * 2.3) + Math.sin(i * 0.7 - j * 1.1 + 2)); return [Math.cos(a) * (r + n), -v * long, -Math.sin(a) * (r + n)]; }, pin: (j) => j < (o.held ?? 2) }); };
class Ball { constructor(ra, rb = ra) { this.a = new V(); this.b = new V(); this.a0 = new V(); this.b0 = new V(); this.ra = ra; this.rb = rb; this.dt = 1; } next(n) { this.a0.copy(this.a); this.b0.copy(this.b); this.dt = 1 / n; } still() { this.a0.copy(this.a); this.b0.copy(this.b); } }

// ---------------------------------------------------------------- hands alone

export function createHands({ scale = 1, gloves = 'wool', cell = 0.0016, fur = 8, ground = null, arm: reach = 0.345, long = reach * 1.194 } = {}) {
  const root = new THREE.Group(); root.scale.setScalar(scale); const mats = [];
  const one = (side) => {
    const h = new Hand(side, { gloves, cell, fur, scale }), c = { colour: WOOL.coat, scale, bump: 0.0009, side: THREE.DoubleSide, pile: 0.0024 }, s = sleeve({ cols: 44, rows: 50, long, top: 0.057, elbow: 0.052, cuff: 0.046, fine: 3, bend: 0.075, jitter: 0.003, material: fabric('wool', c) }), arm = new Ball(0.042, 0.033), palm = new Ball(0.030, 0.030); if (ground) { s.floor = ground; s.floorTop = 1e9; }
    const g = new THREE.Group(); g.add(h.root, s.mesh, furry(s.mesh, 'wool', c, fur)); root.add(g); const out = { root: g, hand: h, pinch: new V(), palm: new V(), W: new V(), E: new V(), q: new Q(), first: true, get visible() { return g.visible; }, set visible(v) { g.visible = v; } };
    out.set = ({ at, anchor = 'palm', dir = [0, 0, -1], palm: look = [0, -1, 0], pose = 'rest', elbow = null }) => {
      out.q.copy(handQ(dir, look)); h.pose(pose); h.root.position.set(0, 0, 0); h.root.quaternion.identity(); h.root.updateMatrixWorld(true); const wasS = new THREE.Matrix4().copy(root.matrixWorld).invert(); void wasS;
      const m = h.mesh.matrixWorld.clone(), a = h.anchor(anchor); void m; out.W.copy(vec(at).divideScalar(scale)).sub(a.applyQuaternion(out.q)); h.put(out.W, out.q);
      if (elbow) out.E.copy(vec(elbow).divideScalar(scale)).sub(out.W).setLength(reach).add(out.W); else out.E.copy(out.W).addScaledVector(vec(dir).normalize(), -0.33).add(new V(0, -0.07, 0)).sub(out.W).setLength(reach).add(out.W);
      h.bend(out.E); h.points(); out.pinch.copy(h.pinch); out.palm.copy(h.palm); return out;
    };
    const frame = () => { const d = out.W.clone().sub(out.E).normalize(); return swing(out.q.clone(), d); };
    out.lay = () => { const q = frame(); s.lay((v) => v.applyQuaternion(q).add(out.E)); arm.a.copy(out.E); arm.b.copy(out.W); palm.a.copy(out.W); palm.b.copy(new V(0, 0.05, 0).applyQuaternion(out.q).add(out.W)); arm.still(); palm.still(); };
    out.move = (n) => { const q = frame(); s.carry((v) => v.applyQuaternion(q).add(out.E)); arm.next(n); palm.next(n); arm.a.copy(out.E); arm.b.copy(out.W); palm.a.copy(out.W); palm.b.copy(new V(0, 0.05, 0).applyQuaternion(out.q).add(out.W)); };
    out.step = (f) => s.step(f, [arm, palm], cuffPull(s, arm)); out.draw = () => s.draw(); out.dir = dirOf(out); mats.push(...h.mats); return out;
  };
  const R = one(1), L = one(-1), both = [L, R];
  return {
    root, L, R, THREE,
    reset() { for (const h of both) h.first = true; },
    update(dt) {
      for (const h of both) if (h.visible) { if (h.first) { h.first = false; h.lay(); for (let i = 0; i < 200; i++) h.step(1); } const n = Math.max(1, Math.round(dt / H)); h.move(n); for (let i = 1; i <= n; i++) h.step(i / n); h.draw(); }
    },
    tie(at, k, { size = 0.045 } = {}) {
      at = vec(at); const S = scale * size, a = k * Math.PI * 2, close = ss(0, 0.12, k), pull = ss(0.8, 1, k), r = lerp(1, 0.55, ss(0.1, 0.35, k)) + pull * 0.7;
      L.set({ at: at.clone().add(new V(-S * r * (1 + 0.1 * Math.sin(a)), S * (0.25 + 0.12 * Math.sin(a * 2)), S * 0.2)), anchor: 'pinch', dir: [0.62, -0.42, -0.5], palm: [0.35, -0.75, 0.5], pose: 'pinch' });
      R.set({ at: at.clone().add(new V(S * r * Math.cos(a * close), S * (0.3 + 0.55 * Math.sin(a) * (1 - pull)), S * (0.2 - 0.7 * Math.sin(a) * (1 - pull)))), anchor: 'pinch', dir: [-0.62, -0.42, -0.5], palm: [-0.35, -0.75, 0.5], pose: 'pinch' });
    },
  };
}
const dirOf = (o) => () => new V(0, 1, 0).applyQuaternion(o.q);
/** Keeps a cuff from sliding up the arm: friction of the lining. */
const cuffPull = (s, arm) => (p) => { const dx = arm.b.x - arm.a.x, dy = arm.b.y - arm.a.y, dz = arm.b.z - arm.a.z, l = 1 / (len(dx, dy, dz) || 1), ux = dx * l, uy = dy * l, uz = dz * l; for (let j = s.rows - 3; j < s.rows; j++) for (let i = 0; i < s.n; i++) { const q = (j * s.n + i) * 3, a = (p[q] - arm.b.x) * ux + (p[q + 1] - arm.b.y) * uy + (p[q + 2] - arm.b.z) * uz, w = 0.004 + (j - s.rows + 1) * 0.013; if (a < w || a > w + 0.006) { const m = (a < w ? w - a : w + 0.006 - a) * 0.12; p[q] += ux * m; p[q + 1] += uy * m; p[q + 2] += uz * m; } } };

// ---------------------------------------------------------------- lantern and pipe

const metal = (c, r, m = 1) => new THREE.MeshStandardMaterial({ color: new THREE.Color(...c), roughness: r, metalness: m });
const lathe = (pts, mat, seg = 40) => { const m = new THREE.Mesh(new THREE.LatheGeometry(pts.map((p) => new THREE.Vector2(...p)), seg), mat); m.castShadow = false; m.receiveShadow = true; return m; };
const wire = (pts, r, mat, closed = false, seg = 48) => new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new V(...p)), closed), seg, r, 7, closed), mat);
/** Storm lantern, 32 cm; the top of its handle is the origin. Flame colour and light follow `lit`. */
function makeLantern(scale) {
  const g = new THREE.Group(), tin = metal([0.11, 0.105, 0.095], 0.42), brass = metal([0.42, 0.29, 0.12], 0.34), y = -0.375;
  g.add(lathe([[0, 0], [0.072, 0], [0.078, 0.004], [0.079, 0.040], [0.074, 0.048], [0.050, 0.056], [0.034, 0.060], [0.034, 0.072], [0.040, 0.074], [0.040, 0.082], [0, 0.083]].map(([r, h]) => [r, h + y]), tin), lathe([[0.030, 0.083], [0.030, 0.090], [0.012, 0.100], [0.010, 0.108], [0.006, 0.109]].map(([r, h]) => [r, h + y]), brass), lathe([[0.041, 0.200], [0.043, 0.206], [0.030, 0.216], [0.030, 0.236], [0.050, 0.240], [0.052, 0.246], [0.034, 0.262], [0.022, 0.270], [0, 0.272]].map(([r, h]) => [r, h + y]), tin));
  for (const s of [-1, 1]) g.add(wire([[0.060 * s, y + 0.05, 0], [0.082 * s, y + 0.09, 0], [0.083 * s, y + 0.18, 0], [0.070 * s, y + 0.236, 0], [0.030 * s, y + 0.250, 0]], 0.0062, tin));
  for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + 0.78, c = Math.cos(a), s = Math.sin(a); g.add(wire([[0.040 * c, y + 0.082, 0.040 * s], [0.058 * c, y + 0.12, 0.058 * s], [0.058 * c, y + 0.16, 0.058 * s], [0.042 * c, y + 0.202, 0.042 * s]], 0.0013, tin, false, 20)); }
  g.add(wire(Array.from({ length: 12 }, (_, i) => [0.0585 * Math.cos(i * Math.PI / 6), y + 0.14, 0.0585 * Math.sin(i * Math.PI / 6)]), 0.0013, tin, true));
  const bail = wire([[-0.083, y + 0.215, 0], [-0.086, y + 0.27, 0], [-0.055, y + 0.355, 0], [0, y + 0.375, 0], [0.055, y + 0.355, 0], [0.086, y + 0.27, 0], [0.083, y + 0.215, 0]], 0.0018, tin); g.add(bail);
  const globe = lathe([[0.036, 0.082], [0.048, 0.105], [0.053, 0.135], [0.050, 0.165], [0.040, 0.190], [0.037, 0.204]].map(([r, h]) => [r, h + y]), new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.10, depthWrite: false, side: THREE.DoubleSide, emissive: new THREE.Color(1, 0.47, 0.15) })); g.add(globe);
  const u = { uLit: { value: 1 }, uT: { value: 0 } }, flame = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 16), new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: 'varying vec3 vN, vV; varying float vY; uniform float uT; void main() { vec3 p = position; vY = p.y * .5 + .5; float s = mix(1., .06, pow(vY, 1.5)) * mix(.62, 1., smoothstep(0., .3, vY)); p.xz *= s; p.x += .22 * vY * vY * sin(uT * 3.1) ; p.z += .16 * vY * vY * sin(uT * 4.3 + 1.); vec4 m = modelViewMatrix * vec4(p, 1.); vN = normalize(normalMatrix * vec3(position.x, position.y * .4, position.z)); vV = normalize(-m.xyz); gl_Position = projectionMatrix * m; }',
    fragmentShader: 'varying vec3 vN, vV; varying float vY; uniform float uLit; void main() { float f = pow(max(dot(normalize(vN), vV), 0.), 1.4); vec3 c = mix(vec3(.12, .22, .9) * .35, vec3(1., .50, .13) * 16., smoothstep(.10, .34, vY)); gl_FragColor = vec4(c * f * uLit, 1.); }' }));
  flame.scale.set(0.0085, 0.019, 0.0055); flame.position.y = y + 0.124; g.add(flame);
  const light = new THREE.PointLight(new THREE.Color(1, 0.52, 0.19), 1, 0, 2); light.position.y = y + 0.135; g.add(light); light.shadow.mapSize.set(1024, 1024); light.shadow.camera.near = 0.09 * scale; light.shadow.camera.far = 9 * scale; light.shadow.normalBias = 0.02; light.shadow.radius = 3;
  return { root: g, flame, light, u, tin, globe };
}
function makePipe() {
  const g = new THREE.Group(), steel = metal([0.20, 0.19, 0.18], 0.38), cork = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.13, 0.075, 0.04), roughness: 0.85 }), body = new THREE.Group(), tube = (r1, r2, a, b, m) => { const c = new THREE.Mesh(new THREE.CylinderGeometry(r2, r1, b - a, 20), m); c.position.y = (a + b) / 2; c.castShadow = c.receiveShadow = true; body.add(c); };
  tube(0.0065, 0.0065, 0, 1.18, steel); tube(0.0095, 0.0075, 0, 0.035, metal([0.42, 0.29, 0.12], 0.3)); tube(0.0135, 0.0135, 0.16, 0.42, cork); tube(0.0088, 0.0105, 1.13, 1.20, steel); for (const h of [0.5, 0.62, 1.1]) { const n = new THREE.Mesh(new THREE.TorusGeometry(0.0068, 0.0012, 6, 20).rotateX(Math.PI / 2), steel); n.position.y = h; body.add(n); }
  const tip = new THREE.Object3D(); tip.position.y = 1.2; body.add(tip); g.add(body); return { root: g, body, tip, length: 1.2 };
}

// ---------------------------------------------------------------- the woman

const HEAD = (() => { let g = null; return () => { if (g) return g;
  const f = (x0, y, z) => { const x = Math.abs(x0); let d = ell(x, y, z, [0, 0.088, 0.010], [0.073, 0.080, 0.092]); d = smin(d, ell(x, y, z, [0, 0.030, -0.040], [0.057, 0.078, 0.050]), 0.03); d = smin(d, cap(x, y, z, [0.046, -0.004, -0.008], [0.012, -0.040, -0.074], 0.017, 0.014), 0.03); d = smin(d, ell(x, y, z, [0, -0.040, -0.080], [0.017, 0.014, 0.015]), 0.018);
    d = smin(d, cap(x, y, z, [0.006, 0.066, -0.084], [0.034, 0.066, -0.074], 0.010, 0.009), 0.016); d = smin(d, ell(x, y, z, [0.036, 0.018, -0.066], [0.020, 0.019, 0.017]), 0.022); d = Math.max(d, -(ell(x, y, z, [0.031, 0.047, -0.100], [0.014, 0.010, 0.017]) - 0.001)); d = smin(d, ell(x, y, z, [0.031, 0.046, -0.076], [0.0135, 0.0125, 0.0135]), 0.004);
    d = smin(d, cap(x, y, z, [0, 0.060, -0.086], [0, 0.021, -0.111], 0.0070, 0.0098), 0.012); d = smin(d, ell(x, y, z, [0.0095, 0.015, -0.099], [0.0068, 0.0062, 0.0095]), 0.007); d = smin(d, cap(x, y, z, [0, -0.0100, -0.0935], [0.021, -0.0125, -0.082], 0.0062, 0.0038), 0.007); d = smin(d, cap(x, y, z, [0, -0.0215, -0.0915], [0.017, -0.0195, -0.082], 0.0066, 0.0038), 0.007);
    d = smin(d, cap(x, y, z, [0, 0.02, 0.022], [0, -0.13, 0.040], 0.050, 0.056), 0.03); return smin(d, ell(x, y, z, [0.076, 0.036, 0.012], [0.008, 0.028, 0.017]), 0.006); };
  g = sculpt(f, [-0.1, -0.13, -0.135], [0.1, 0.18, 0.12], 0.0032); const p = g.attributes.position, c = new Float32Array(p.count); for (let i = 0; i < p.count; i++) c[i] = Math.exp(-(((Math.abs(p.getX(i)) - 0.040) / 0.017) ** 2) - (((p.getY(i) + 0.010) / 0.021) ** 2)) * ss(-0.015, -0.045, p.getZ(i)); g.setAttribute('cheek', new THREE.BufferAttribute(c, 1)); return g; }; })();
const HAIR = (() => { let g = null; return () => g ??= sculpt((x, y, z) => { let d = Math.max(ell(x, y, z, [0, 0.070, 0.016], [0.0795, 0.082, 0.094]), -(z + 0.022 + 0.5 * (y - 0.03))); d = Math.max(d, -(y + 0.014)); d = smin(d, ell(x, y, z, [0, 0.010, 0.100], [0.034, 0.026, 0.024]), 0.016); return d; }, [-0.09, -0.04, -0.06], [0.09, 0.16, 0.16], 0.003); })();
/** Watch cap with a turned-up rib, pulled down at the back. */
function capGeometry(low = 0) {
  const S = 128, R = 44, P = [], U = [], I = [], prof = [];                 // [height above the rim along the skull 0..1, how far out in m]
  for (let i = 0; i <= R; i++) { const v = i / R; prof.push(v < 0.06 ? [0.02, 0.004 + v / 0.06 * 0.010] : v < 0.34 ? [(v - 0.06) / 0.28 * 0.42, 0.0135 + 0.0025 * Math.sin((v - 0.06) / 0.28 * Math.PI)] : v < 0.38 ? [0.42 - (v - 0.34) / 0.04 * 0.03, 0.0135 - (v - 0.34) / 0.04 * 0.0065] : [0.39 + (v - 0.38) / 0.62 * 0.61, 0.0075 + 0.004 * Math.sin((v - 0.38) / 0.62 * Math.PI)]); }
  for (let i = 0; i <= R; i++) for (let j = 0; j <= S; j++) { const a = j / S * 2 * Math.PI, cx = Math.sin(a), cz = Math.cos(a), rim = 0.052 - 0.034 * cz - low * (0.021 + 0.004 * cz), e0 = Math.asin(clamp((rim - 0.088) / 0.082, -1, 1)), e = lerp(e0, Math.PI / 2, prof[i][0]), o = prof[i][1] + low * 0.006 * (1 - ss(0.3, 0.7, prof[i][0])) + (i / R < 0.34 ? 0.0010 * Math.cos(a * 42) : 0.0004 * Math.cos(a * 42)), top = ss(0.4, 1, prof[i][0]), slack = 0.014 * top; P.push((0.075 + o) * cx * Math.cos(e), 0.088 + (0.082 + o) * Math.sin(e) + slack * 0.6 + 0.003 * Math.sin(a * 3 + 1) * top * Math.cos(e), 0.010 + (0.094 + o) * cz * Math.cos(e) + slack * 1.2); U.push(j / S * 0.58, i / R * 0.24); }
  for (let i = 0; i < R; i++) for (let j = 0; j < S; j++) { const a = i * (S + 1) + j, b = a + S + 1; I.push(a, a + 1, b, b, a + 1, b + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals(); { const n = g.attributes.normal, v = new V(); for (let i = 0; i <= R; i++) { const a = i * (S + 1), b = a + S; v.fromBufferAttribute(n, a).add(new V().fromBufferAttribute(n, b)).normalize(); n.setXYZ(a, v.x, v.y, v.z); n.setXYZ(b, v.x, v.y, v.z); } } return g;
}
/** One more turn of the scarf, up over mouth and nose; goes with the head. */
function wrapGeometry() {
  const S = 120, R = 22, P = [], U = [], I = []; for (let i = 0; i <= R; i++) for (let j = 0; j <= S; j++) { const v = i / R, a = j / S * 2 * Math.PI, cx = Math.sin(a), cz = Math.cos(a), f = 0.5 - 0.5 * cz, y = lerp(lerp(-0.075, -0.060, f), lerp(-0.010, 0.033, f ** 1.5) + 0.004 * Math.sin(a * 2 + 1), v), roll = Math.sin(Math.PI * Math.min(1, v * 1.12)) ** 0.5, fold = 0.0050 * Math.sin(v * 15 + 2.2 * Math.sin(a + 0.6) + 1) + 0.0025 * Math.sin(v * 31 + a * 3), o = 0.010 + 0.010 * roll + fold * roll - 0.016 * ss(0.93, 1, v); P.push(cx * (lerp(0.076, 0.070, f) + o), y, 0.004 + cz * (cz < 0 ? 0.106 + 0.020 * Math.exp(-(((y - 0.020) / 0.026) ** 2)) * Math.exp(-((cx / 0.45) ** 2)) : 0.090) + cz * o); U.push(j / S * 0.62, v * 0.14); }
  for (let i = 0; i < R; i++) for (let j = 0; j < S; j++) { const a = i * (S + 1) + j, b = a + S + 1; I.push(a, a + 1, b, b, a + 1, b + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals(); return g;
}
/** Two turns of a thick knitted scarf. Origin at the root of the neck. */
function scarfGeometry() {
  const R = rng(5), pts = []; for (let i = 0; i <= 40; i++) { const t = i / 40, a = t * Math.PI * 4.3 + 2.4, r = 0.079 + 0.007 * Math.sin(a * 1.7) + t * 0.006, up = 0.012 + 0.040 * t + 0.010 * Math.sin(a * 1.3 + 1); pts.push(new V(Math.sin(a) * r * 1.06, up + 0.016 * Math.cos(a), Math.cos(a) * r * 0.98 + 0.002)); }
  const curve = new THREE.CatmullRomCurve3(pts), g = new THREE.TubeGeometry(curve, 260, 0.029, 18), p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv; const ph = Array.from({ length: 5 }, () => R() * 9);
  for (let i = 0; i < p.count; i++) { const u = uv.getX(i), v = uv.getY(i) * Math.PI * 2, w = 0.0045 * Math.sin(u * 47 + ph[0] + 2 * Math.sin(v)) + 0.0035 * Math.sin(u * 23 + v * 2 + ph[1]) + 0.002 * Math.sin(u * 90 + v * 3 + ph[2]), y = n.getY(i); p.setXYZ(i, p.getX(i) + n.getX(i) * w, p.getY(i) + y * (w + 0.007), p.getZ(i) + n.getZ(i) * (w - 0.004)); uv.setXY(i, uv.getY(i) * 0.18, u * curve.getLength()); }
  g.computeVertexNormals(); return g;
}
const COAT0 = [[1.440, 0.072, 0.068, 0.006], [1.415, 0.112, 0.082, 0.010], [1.388, 0.158, 0.096, 0.013], [1.350, 0.196, 0.110, 0.013], [1.290, 0.212, 0.126, 0.010], [1.180, 0.210, 0.142, 0.002], [1.020, 0.206, 0.152, 0.000], [0.880, 0.222, 0.172, 0.004], [0.700, 0.246, 0.200, 0.006], [0.500, 0.272, 0.228, 0.008], [0.260, 0.302, 0.258, 0.010]];
function coatShape(cols, rows, hem = 0) {
  let COAT = COAT0; if (hem) { const i = COAT0.findIndex((c) => c[0] < hem), a = COAT0[i - 1], b = COAT0[i], k = (a[0] - hem) / (a[0] - b[0]); COAT = [...COAT0.slice(0, i), a.map((v, q) => lerp(v, b[q], k))]; }
  const L = [0]; for (let i = 1; i < COAT.length; i++) L.push(L[i - 1] + len(COAT[i][0] - COAT[i - 1][0], COAT[i][1] - COAT[i - 1][1])); const all = L.at(-1);
  return { all, at: (j) => { const s = j / (rows - 1) * all; let i = 1; while (i < L.length - 1 && L[i] < s) i++; const k = (s - L[i - 1]) / (L[i] - L[i - 1]); return COAT[i].map((v, a) => lerp(COAT[i - 1][a], v, k)); }, point(i, j) { const [y, x, z, o] = this.at(j), a = i / cols * 2 * Math.PI, s = Math.sin(a), c = Math.cos(a), e = 2 / 2.35; return [Math.sign(s) * Math.abs(s) ** e * x, y, Math.sign(c) * Math.abs(c) ** e * z + o]; } }; // seam at the back, +Z
}
const REST = { chest: new V(0, 1.22, 0), shoulder: new V(0.180, 1.322, 0.008) }, ARM = [0.285, 0.258], LEG = [0.408, 0.408];
/** Middle joint of two bones from a to b, bent towards `pole`. Moves b into reach. */
function joint(a, b, [l1, l2], pole) { const d = b.clone().sub(a); let L = d.length(); const m = l1 + l2 - 0.004; if (L > m) { b.copy(a).addScaledVector(d, m / L); d.setLength(m); L = m; } d.divideScalar(L); const x = (l1 * l1 - l2 * l2 + L * L) / (2 * L), h = Math.sqrt(Math.max(0, l1 * l1 - x * x)), p = pole.clone().addScaledVector(d, -pole.dot(d)); if (p.lengthSq() < 1e-8) p.set(0.01, 0, 1); p.normalize(); return a.clone().addScaledVector(d, x).addScaledVector(p, h); }

export function createOda({ scale = 1, ground = () => 0, gloves = 'wool', handCell = 0.003, coat: coatCols = 76, fur = 0, hem = 0, belt = false, wrap = false } = {}) {
  const root = new THREE.Group(); root.name = 'oda'; root.scale.setScalar(scale); const hi = (x, z) => ground(x * scale, z * scale) / scale;
  const pose = { stoop: 0, crouch: 0, lean: 0, twist: 0, headYaw: 0, headPitch: 0, headTilt: 0 }, state = { at: new V(), az: 0, walk: null, look: null, L: null, R: null, blow: null };
  // ---- wardrobe
  const cw = { colour: WOOL.coat, scale, bump: 0.0012, side: THREE.DoubleSide }, coatMat = fabric('wool', cw), skirtMat = fabric('wool', { ...cw, hem: hem ? 1.37 - (hem - 0.26) : 1.37 }), knit = (c, tri = false, x = {}) => fabric('knit', { colour: c, tri, scale, bump: 0.0011, ...x }), rows = 70, shape = coatShape(coatCols, rows, hem), pinned = (j) => shape.at(j)[0] > 1.265;
  const coat = new Cloth({ cols: coatCols, rows, shape: (i, j) => shape.point(i, j), pin: pinned, tie: (j) => shape.at(j)[0] > 0.62, fine: 2, bend: 0.10, shear: 0.3, thick: 0.010, material: skirtMat }); coat.floor = hi; root.add(coat.mesh); if (fur) root.add(furry(coat.mesh, 'wool', cw, fur));
  const arms = {}; for (const [k, side] of [['L', -1], ['R', 1]]) { const s = sleeve({ cols: 26, rows: 36, long: 0.600, held: 5, top: 0.070, elbow: 0.064, cuff: 0.054, bend: 0.16, thick: 0.006, material: coatMat }), hand = new Hand(side, { gloves, cell: handCell, scale, fur }); root.add(s.mesh, hand.root); if (fur) root.add(furry(s.mesh, 'wool', cw, fur)); arms[k] = { side, s, hand, up: new Ball(0.050, 0.044), low: new Ball(0.041, 0.032), S: new V(), E: new V(), W: new V(), q: new Q(), frame: new Q(), swing: 0 }; }
  const at = (g, m, parent = root) => { const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; parent.add(o); return o; };
  const head = new THREE.Group(), neck = new THREE.Group(); root.add(head, neck);
  const face = at(HEAD(), fabric('skin', { colour: [0.36, 0.205, 0.15], tri: true, scale, bump: 0.0004, puff: true }), head); at(HAIR(), fabric('skin', { colour: WOOL.hair, tri: true, scale, bump: 0.0009 }), head); const capMat = knit(WOOL.cap), capMesh = at(capGeometry(wrap ? 1 : 0), capMat, head); if (fur) head.add(furry(capMesh, 'knit', { colour: WOOL.cap, scale }, fur));
  { const R = rng(31), P = [], N = []; for (let i = 0; i < 110; i++) { const a = (R() - 0.5) * 2.6, back = Math.cos(a), p = new V(Math.sin(a) * 0.080, 0.028 - 0.02 * R(), 0.012 + back * 0.095); if (R() < 0.45) p.set((R() - 0.5) * 0.06, 0.010 + (R() - 0.5) * 0.04, 0.119); const d = new V(p.x * 6 + (R() - 0.5), (R() - 0.6) * 1.1, 0.5 + R() * 0.8).normalize(), l = 0.010 + 0.022 * R(), bend = new V(R() - 0.5, -0.5 * R(), R() - 0.5), w = 0.00024; let q = p.clone(); for (let s = 0; s < 5; s++) { const n = q.clone().addScaledVector(d, l / 5); d.addScaledVector(bend, 0.18).normalize(); const x = new V().crossVectors(d, UP).normalize().multiplyScalar(w * (1 - s / 5.5)), y = new V().crossVectors(d, x).setLength(w * (1 - s / 5.5)); for (const [u, v] of [[x, y], [y, x.clone().negate()], [x.clone().negate(), y.clone().negate()], [y.clone().negate(), x]]) for (const [b, o] of [[q, u], [q, v], [n, u], [n, u], [q, v], [n, v]]) { P.push(b.x + o.x, b.y + o.y, b.z + o.z); N.push(o.x / w, o.y / w, o.z / w); } q = n; } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); const h = at(g, new THREE.MeshStandardMaterial({ color: new THREE.Color(0.5, 0.48, 0.45), roughness: 0.5 }), head); h.castShadow = false; }
  const scarfMat = knit(WOOL.scarf); const scarfMesh = at(scarfGeometry(), scarfMat, neck); if (fur) neck.add(furry(scarfMesh, 'knit', { colour: WOOL.scarf, scale, pile: 0.003 }, fur));
  if (wrap) { at(wrapGeometry(), scarfMat, head).material.side = THREE.DoubleSide; const flat = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1); flat.needsUpdate = true; face.material.userData.u.tMacro.value = flat; }
  const collarBase = new THREE.Group(); root.add(collarBase); { const S = 72, R = 9, P = [], U = [], I = []; for (let j = 0; j <= R; j++) for (let i = 0; i <= S; i++) { const v = j / R, a = (0.09 + 0.82 * i / S) * 2 * Math.PI, c = -Math.cos(a), s = Math.sin(a), h = v * (0.066 + 0.016 * c), out = 0.012 + 0.034 * v * v + 0.006 * Math.sin(a * 3 + 1) * v; P.push(-s * (0.094 + out), 1.402 + h - 0.012 * (1 - Math.abs(c)), 0.012 + c * (0.086 + out)); U.push(i / S * 0.6, v * 0.08); } for (let j = 0; j < R; j++) for (let i = 0; i < S; i++) { const a = j * (S + 1) + i, b = a + S + 1; I.push(a, b, a + 1, a + 1, b, b + 1); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals(); at(g, coatMat, collarBase); }
  // legs: seen between hem and ground
  const dark = fabric('wool', { colour: [0.022, 0.021, 0.020], scale }), leather = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(...WOOL.boots), roughness: 0.46, clearcoat: 0.25, clearcoatRoughness: 0.5 });
  const bootFoot = sculpt((x, y, z) => { let d = cap(x, y, z, [0, 0.040, 0.030], [0, 0.030, -0.115], 0.038, 0.030); d = smin(d, ell(x, y, z, [0, 0.031, -0.128], [0.042, 0.031, 0.050]), 0.03); d = smin(d, cap(x, y, z, [0, 0.05, 0.012], [0, 0.14, 0.012], 0.044, 0.047), 0.03); d = Math.max(d, 0.014 - y); const sole = Math.max(Math.min(len(Math.max(Math.abs(x) - 0.026, 0), Math.max(z - 0.04, -z - 0.142, 0)) - 0.017), Math.abs(y - 0.009) - 0.009); return Math.min(d, sole - 0.0015); }, [-0.065, -0.01, -0.21], [0.065, 0.17, 0.09], 0.005);
  const legs = [-1, 1].map((side) => { const limb = (r1, r2, L, m) => { const g = new THREE.CylinderGeometry(r1, r2, L, 20, 8, true); g.translate(0, -L / 2, 0); return at(g, m); }; return { side, thigh: limb(0.085, 0.066, 0.45, dark), shin: limb(0.064, 0.056, 0.30, dark), knee: at(new THREE.SphereGeometry(0.066, 20, 14), dark), shaft: limb(hem ? 0.075 : 0.062, hem ? 0.053 : 0.049, 0.25, leather), foot: at(bootFoot, leather), H: new V(), K: new V(), A: new V(), cT: new Ball(0.092, 0.072), cS: new Ball(0.070, 0.060) }; });
  const inner = at(new THREE.CapsuleGeometry(0.085, 0.36, 6, 20).scale(1.35, 1, 0.95), new THREE.MeshStandardMaterial({ color: 0x050505, roughness: 1 }));
  const buttons = Array.from({ length: 5 }, () => at(new THREE.SphereGeometry(0.0125, 16, 8).scale(1, 1, 0.42), metal([0.10, 0.075, 0.045], 0.4, 0.6)));
  const torso = [new Ball(0.112, 0.112), new Ball(0.112, 0.112), new Ball(0.120, 0.128), new Ball(0.120, 0.128), new Ball(0.058, 0.058), new Ball(0.105, 0.105)], bodyCol = [...torso, ...legs.flatMap((l) => [l.cT, l.cS])], slim = torso.slice(0, 4).map((t) => Object.assign(Object.create(t), { ra: 0.092, rb: 0.092 })), sleeveCol = Object.fromEntries(Object.entries(arms).map(([k, a]) => [k, [a.up, a.low, slim[a.side < 0 ? 0 : 1], slim[a.side < 0 ? 2 : 3]]]));
  // ---- a belt: draws the cloth in at one height, and lies on it
  const strap = belt ? { j: Array.from({ length: rows }, (_, j) => j).reduce((a, j) => (Math.abs(shape.at(j)[0] - 1.045) < Math.abs(shape.at(a)[0] - 1.045) ? j : a), 0), c: new V(), mesh: at(new THREE.BufferGeometry(), new THREE.MeshPhysicalMaterial({ color: new THREE.Color(0.045, 0.028, 0.017), roughness: 0.55, clearcoat: 0.15, side: THREE.DoubleSide })) } : null;
  if (strap) { for (const i of [2, 3]) torso[i].ra = 0.098; const C = coat.C, I = [], P = strap.P = new Float32Array(C * 4 * 3); for (let k = 0; k < 3; k++) for (let i = 0; i < C - 1; i++) { const a = k * C + i, b = a + C; I.push(a, b, a + 1, a + 1, b, b + 1); } strap.mesh.geometry.setAttribute('position', new THREE.BufferAttribute(P, 3).setUsage(THREE.DynamicDrawUsage)); strap.mesh.geometry.setIndex(I); strap.mesh.frustumCulled = false; }
  const drawIn = strap && ((p) => { const n = coat.n; for (let j = strap.j - 1; j <= strap.j + 1; j++) { let x = 0, z = 0; for (let i = 0; i < coat.cols; i++) { const q = (j * n + i) * 3; x += p[q]; z += p[q + 2]; } x /= coat.cols; z /= coat.cols; const e = 0.835; for (let i = 0; i < n; i++) { const k = j * n + i, q = k * 3, R = len(coat.rest[q], coat.rest[q + 2]) * e, dx = p[q] - x, dz = p[q + 2] - z, d = len(dx, dz); if (d > R) { const m = 1 - (1 - R / d) * 0.5; p[q] = x + dx * m; p[q + 2] = z + dz * m; } } } });
  function drawStrap() { const C = coat.C, P = strap.P, j0 = strap.j * coat.fine, pos = coat.pos, nor = coat.nor; for (let k = 0; k < 4; k++) for (let i = 0; i < C; i++) { const q = ((j0 + (k < 2 ? -2 : 2)) * C + i) * 3, o = k === 0 || k === 3 ? 0.002 : 0.012, t = (k * C + i) * 3; P[t] = pos[q] + nor[q] * o; P[t + 1] = pos[q + 1] + nor[q + 1] * o; P[t + 2] = pos[q + 2] + nor[q + 2] * o; } strap.mesh.geometry.attributes.position.needsUpdate = true; strap.mesh.geometry.computeVertexNormals(); }
  // ---- things she carries
  const lamp = makeLantern(scale), pipe = makePipe(); lamp.root.visible = pipe.root.visible = false; root.add(lamp.root, pipe.root);
  const lantern = { side: null, raise: 0, lit: 1, power: 9, glow: 5, light: lamp.light, flame: lamp.flame, root: lamp.root, tin: lamp.tin, sway: new V(), v: new V(), last: null };
  const Fr = { pelvis: { p: new V(), q: new Q() }, chest: { p: new V(), q: new Q() } }, ext = { p: new V(), q: new Q() }; let time = 0, first = true, level = 0; const speak = { x: 0, v: 0 };

  /** Bones for the pose as it is now, softened by `k` (0 = simply standing: the cloth is laid on that). */
  function bones(k, dt) {
    const P = pose, W = state.walk, stoop = P.stoop * k, crouch = P.crouch * k, breath = (state.blow ? 0.2 : 1) * Math.sin(time * 1.55), br = state.blow ? state.blow.breath * k : 0; let base = state.at.clone(), az = state.az, ph = -1, close = 1, dirAt = null;
    if (W) { const L = W.path.length / scale, u = (s) => clamp(s / L, 0, 1); ph = W.s / W.step; close = W.close; const s = W.s - 0.5 * W.step * (1 - close); base = W.path.at(u(s)).divideScalar(scale); const over = s < 0 ? s : s > L ? s - L : 0; dirAt = (x) => { const d = W.path.dir(u(x)); d.y = 0; return d.normalize(); }; const d = dirAt(s); base.addScaledVector(d, over); az = Math.atan2(d.x, -d.z) / D; base.y = hi(base.x, base.z); }
    const yaw = new Q().setFromAxisAngle(UP, -az * D), r = new V(1, 0, 0).applyQuaternion(yaw), fwd = new V(0, 0, -1).applyQuaternion(yaw), fr = W ? ph - Math.floor(ph) : 0, n = Math.floor(ph), walking = W ? 1 - close : 0;
    // ---- feet. Before she is dressed they stand side by side: a leg that starts in mid-stride would hang out of the coat
    const spot = (l, m) => { if (!W) return null; const s = Math.min(m * W.step, W.stop + (m * W.step > W.stop + 0.01 ? 0.02 : 0)), L = W.path.length / scale, q = W.path.at(clamp(s / L)).divideScalar(scale), d = dirAt(clamp(s, 0, L)); if (s < 0) q.addScaledVector(d, s); if (s > L) q.addScaledVector(d, s - L); q.addScaledVector(new V(-d.z, 0, d.x), l.side * 0.075); return [q, d]; };
    let bob = 0, sway = 0, turn = 0;
    for (const l of legs) {
      let foot, d = fwd.clone(), pitch = 0, lift = 0, splay = l.side * 9;
      if (W) {
        const mine = ((n % 2) + 2) % 2 === (l.side < 0 ? 0 : 1);                       // did this foot come down last?
        if (mine) { const [q, e] = spot(l, n); foot = q; d = e; pitch = 14 * (1 - ss(0, 0.16, fr)) * walking; } else {
          const done = W.close > 0 ? W.close : fr, a = spot(l, n - 1), b = W.close > 0 ? spot(l, n + 1) : spot(l, n + 1), go = W.close > 0 ? ss(0.1, 0.9, done) : ss(0.18, 1, fr), e = go < 0.5 ? 2 * go * go : 1 - 2 * (1 - go) ** 2; void e;
          foot = a[0].lerp(b[0], W.close > 0 ? go : lerp(go, clamp((fr - 0.18) / 0.82), 0.45)); d = a[1].lerp(b[1], go).normalize(); lift = Math.sin(Math.PI * clamp(go)) ** 1.2 * 0.055; pitch = W.close > 0 ? -18 * Math.sin(Math.PI * go) : -34 * ss(0.02, 0.24, fr) * (1 - ss(0.3, 0.62, fr)) + 14 * ss(0.7, 0.98, fr);
        }
        foot.y = hi(foot.x, foot.z) + lift;
      } else { foot = base.clone().addScaledVector(r, l.side * (0.105 + 0.03 * crouch)).addScaledVector(fwd, (l.side < 0 ? 0.03 : -0.02) + crouch * (l.side < 0 ? 0.10 : -0.12)); foot.y = hi(foot.x, foot.z); pitch = crouch * (l.side < 0 ? 0 : -38); splay = l.side * 11; }
      if (k < 1) { const f0 = base.clone().addScaledVector(r, l.side * 0.105); f0.y = hi(f0.x, f0.z); foot.lerp(f0, 1 - k); pitch *= k; } l.d = d; l.pitch = pitch; l.fp = foot; l.fq = new Q().setFromAxisAngle(UP, Math.atan2(-d.x, -d.z) - splay * D).multiply(new Q().setFromAxisAngle(new V(1, 0, 0), pitch * D));
      const heel = pitch < 0 ? new V(0, 0, -0.105) : new V(0, 0, 0.05); foot.add(heel).sub(heel.clone().applyQuaternion(new Q().setFromAxisAngle(new V(1, 0, 0), pitch * D)).applyQuaternion(new Q())); l.A.copy(new V(0, 0.105, 0.012).applyQuaternion(l.fq).add(foot));
    }
    if (W) { bob = (0.020 * -Math.cos(fr * 2 * Math.PI) - 0.012) * walking; const st = ((n % 2) + 2) % 2 === 0 ? -1 : 1; sway = 0.026 * st * Math.sin(Math.PI * fr) * walking; turn = 7 * st * Math.cos(Math.PI * fr) * walking; }
    // ---- trunk
    const low = Math.min(...legs.map((l) => l.fp.y)), pel = Fr.pelvis, ch = Fr.chest; pel.p.copy(base).setY(lerp(base.y, low, 0.6) + 0.925 + bob - 0.52 * crouch - 0.10 * stoop * (1 - crouch)); pel.p.addScaledVector(r, sway).addScaledVector(fwd, -0.16 * stoop * (1 - 0.5 * crouch) - 0.05 * crouch);
    const E = (p, y, z) => yaw.clone().multiply(new Q().setFromEuler(new THREE.Euler(-p * D, -y * D, -z * D, 'YXZ'))), sp = speak.x, tw = P.twist * k, ln = P.lean * k, roll = W ? sway * 90 : 0;
    pel.q.copy(E(2 + stoop * 38 + crouch * 6, -turn + tw * 0.2, roll * 0.6 + ln * 0.35)); const mid = E(5 + stoop * 62 + crouch * 20, tw * 0.6, ln * 0.7); ch.q.copy(E(9 + stoop * 72 + crouch * 26 + sp * 1.3 - br * 5 + walking * 2, turn * 0.8 + tw, -roll * 0.4 + ln));
    const up = (q, y, z = 0) => new V(0, y, z).applyQuaternion(q); ch.p.copy(pel.p).add(up(pel.q, 0.115)).add(up(mid, 0.10)).add(up(ch.q, 0.085)); const raise = 0.0035 * breath + 0.004 * sp + 0.016 * br;
    // ---- head: held level, looks where it is told
    const nb = ch.p.clone().add(up(ch.q, 0.175 + raise * 0.5, 0.004)), nq = E(24 + stoop * 58 + crouch * 14, tw + P.headYaw * k * 0.35, ln * 0.6), hp = nb.clone().add(up(nq, 0.088)); let hy = P.headYaw * k, hx = P.headPitch * k; const hw = az * 1;
    if (state.look) { const d = state.look.clone().divideScalar(scale).sub(hp).sub(new V(0, 0.05, 0)), a = Math.atan2(d.x, -d.z) / D - hw, w = ((a + 540) % 360) - 180, m = clamp(w - tw, -72, 72) + tw; hy = lerp(hy, m, k * state.lookK); hx = lerp(hx, clamp(Math.atan2(d.y, len(d.x, d.z)) / D, -78, 40), k * state.lookK); }
    const hq = E(-hx + 4 + stoop * 26 * (1 - (state.look ? state.lookK : 0)) + sp * 2.4 - br * 2, hy, P.headTilt * k + 1.5 * sp * Math.sin(time * 2.1)); head.position.copy(hp).addScaledVector(fwd, -0.004); head.quaternion.copy(hq); neck.position.copy(nb).add(up(nq, 0.004)); neck.quaternion.copy(nq); face.material.userData.u.uPuff.value = br * 0.011;
    collarBase.position.copy(ch.p); collarBase.quaternion.copy(ch.q); collarBase.children[0].position.set(0, -REST.chest.y + raise, 0); inner.position.copy(pel.p).lerp(ch.p, 0.55); inner.quaternion.copy(mid);
    // ---- arms
    const lips = new V(0, -0.016, -0.106).applyQuaternion(hq).add(head.position); if (state.blow) { const tip = state.blow.tip.clone().divideScalar(scale), d = tip.sub(lips).normalize(); pipe.root.position.copy(lips).addScaledVector(d, -0.006); pipe.root.quaternion.setFromUnitVectors(UP, d); pipe.body.rotation.y = state.blow.spin * D; state.blow.d = d; }
    for (const [name, a] of Object.entries(arms)) {
      const s = a.side, me = state[name], lampHand = lantern.side === name; a.S.copy(REST.shoulder).setX(s * REST.shoulder.x).sub(REST.chest); a.S.y += raise; const swingK = W ? walking * 13 * Math.cos(Math.PI * (ph + (s < 0 ? 0 : 1))) * (lampHand ? 0.25 : 1) : 0;
      let hang = new V(s * 0.068, -0.515, -0.045 - 0.02 * crouch); hang.applyAxisAngle(new V(1, 0, 0), (swingK - 4) * D); const S = a.S.clone().applyQuaternion(ch.q).add(ch.p), bq = yaw.clone(); if (stoop > 0) hang.applyAxisAngle(new V(1, 0, 0), 12 * stoop * D); let T = hang.applyQuaternion(bq).add(S), hd = null, hp2 = null, fingers = 'rest', pole = new V(s * 0.22, -0.2, 1);
      if (crouch > 0 && !me) { const K = legs[s < 0 ? 0 : 1]; const knee = pel.p.clone().addScaledVector(fwd, 0.38).addScaledVector(r, s * 0.15).setY(pel.p.y + 0.09); void K; T.lerp(knee, ss(0.3, 0.9, crouch)); }
      if (lampHand) { const c = new V(s * lerp(0.115, 0.08, lantern.raise), lerp(-0.47, -0.06, lantern.raise), lerp(-0.12, -0.42, lantern.raise)); c.applyAxisAngle(new V(1, 0, 0), swingK * D); T = c.applyQuaternion(bq).add(S); fingers = 'grip'; hd = new V(0, lerp(-1, 0.35, lantern.raise), lerp(-0.25, -1, lantern.raise)).applyQuaternion(bq); hp2 = new V(-s * lerp(1, 0.4, lantern.raise), lerp(0, -0.7, lantern.raise), 0).applyQuaternion(bq); }
      if (state.blow) { const b = name === 'R', d = state.blow.d, along = b ? 0.24 : 0.56, side = new V().crossVectors(d, UP).normalize(), dn = new V().crossVectors(side, d); const hdir = side.clone().multiplyScalar(-s).addScaledVector(d, 0.30).addScaledVector(dn, 0.25), pl = b ? dn.clone().multiplyScalar(-1) : dn.clone(); a.hand.pose('grip'); const qh = handQ(hdir, pl), an = a.hand.anchor('grip'); T.copy(lips).addScaledVector(d, along).sub(an.applyQuaternion(qh)); hd = hdir; hp2 = pl; fingers = 'grip'; pole = new V(s * 1.0, -0.6, 0.25); }
      let K = 0, q = null; if (me) { K = me.k * k; const f = me.pose ?? 'rest'; a.hand.pose(f); q = handQ(me.dir ?? me.at.clone().divideScalar(scale).sub(S).normalize(), me.palm ?? new V(0, -1, 0)); const an = a.hand.anchor(me.anchor).applyQuaternion(q); const want = me.at.clone().divideScalar(scale).sub(an); const e = K * K * (3 - 2 * K); T.lerp(want, e); T.addScaledVector(UP, 0.05 * Math.sin(Math.PI * e)); if (me.elbow) pole = me.elbow.clone(); fingers = typeof f === 'string' ? { [lampHand ? 'grip' : 'rest']: 1 - e, [f]: (f === 'rest' ? 0 : 0) + e } : f; if (f === 'rest') fingers = 'rest'; K = e; }
      if (k < 1) T.lerp(new V(s * 0.03, -0.53, 0).applyQuaternion(ch.q).add(S), 1 - k);
      a.S.copy(S); a.W.copy(T); a.E.copy(joint(a.S, a.W, ARM, pole.applyQuaternion(bq))); const fore = a.W.clone().sub(a.E).normalize(), own = handQ(hd ?? fore.clone().add(new V(0, -0.15, 0)), hp2 ?? new V(-s, 0, 0.25).applyQuaternion(bq)); a.q.copy(q ? own.slerp(q, K) : own); a.hand.pose(fingers); a.hand.put(a.W, a.q); a.hand.bend(a.E);
      const dir = a.E.clone().sub(a.S).normalize(), loc = dir.clone().multiplyScalar(0.72).add(new V(s * 0.28, -0.05, 0).applyQuaternion(ch.q)).normalize(); a.frame.copy(swing(ch.q, dir)); a.rings = [0, 1, 2, 3, 4].map((j) => { const q = j / 4, d = new V(s, -0.22, 0).applyQuaternion(ch.q).multiplyScalar(1 - q).addScaledVector(dir, q).normalize(); return [new V(-s * 0.026 * (1 - q), -0.004 * (1 - q), 0).applyQuaternion(ch.q).add(a.S).addScaledVector(d, 0.030 * q), swing(ch.q, d)]; }); void loc; a.up.a.copy(a.S); a.up.b.copy(a.E); a.low.a.copy(a.E); a.low.b.copy(a.W);
    }
    // ---- colliders and legs
    const C = (q, p, x, y, z) => new V(x, y, z).applyQuaternion(q).add(p); for (const s of [0, 1]) { const x = s ? 0.078 : -0.078; torso[s].a.copy(C(ch.q, ch.p, x, 0.055, 0.004)); torso[s].b.copy(C(ch.q, ch.p, x * 0.95, -0.13, 0.0)); torso[2 + s].a.copy(C(pel.q, pel.p, x * 0.95, 0.09, 0)); torso[2 + s].b.copy(C(pel.q, pel.p, x, -0.045, 0.012)); } torso[4].a.copy(C(ch.q, ch.p, -0.15, 0.125, 0.008)); torso[4].b.copy(C(ch.q, ch.p, 0.15, 0.125, 0.008)); torso[5].a.copy(ch.p); torso[5].b.copy(pel.p);
    for (const l of legs) { l.H.copy(C(pel.q, pel.p, l.side * 0.092, -0.03, 0)); const A = l.A.clone(), kn = new V(l.side * (0.10 + 0.35 * crouch), 0.1, -1).applyQuaternion(yaw); l.K.copy(joint(l.H, A, LEG, kn)); l.cT.a.copy(l.H); l.cT.b.copy(l.K); l.cS.a.copy(l.K); l.cS.b.copy(l.A);
      const put = (o, a, b) => { o.position.copy(a); o.quaternion.copy(swing(yaw, b.clone().sub(a).normalize())); }; put(l.thigh, l.H, l.K); put(l.shin, l.K, l.A); put(l.shaft, l.A.clone().lerp(l.K, 0.62), l.A); l.knee.position.copy(l.K); l.foot.position.copy(l.fp); l.foot.quaternion.copy(l.fq); }
    void dt;
  }
  const pinCoat = (v) => { const lift = arms.L.S.clone(); void lift; return v.sub(REST.chest).applyQuaternion(Fr.chest.q).add(Fr.chest.p); };
  const cols = () => [...bodyCol, arms.L.up, arms.L.low, arms.R.up, arms.R.low];
  function advance(n) { coat.carry(pinCoat); for (const a of Object.values(arms)) a.s.carry(cuff(a)); for (let i = 1; i <= n; i++) { coat.step(i / n, bodyCol, drawIn || undefined); for (const [k, a] of Object.entries(arms)) a.s.step(i / n, sleeveCol[k], around(a)); } }
  /** Rest position of a sleeve to where it is carried: rings that turn from the armhole into the arm. */
  const cuff = (a) => (v, j) => { if (j < 5) { const [c, q] = a.rings[j]; v.y = 0; v.multiplyScalar([0.80, 0.93, 1, 1, 1][j]); return v.applyQuaternion(q).add(c); } v.y += 0.055; return v.applyQuaternion(a.frame).add(a.S); };
  /** The sleeve goes with the arm: no ring of it may drift off the bone it goes round. */
  const around = (a) => { const pull = cuffPull(a.s, a.low), s = a.s, n = s.n, c = new V(), u = a.up, l = a.low; return (p, o, f) => { pull(p); for (let j = 5; j < s.rows; j++) { const t = (j - 4) / (s.rows - 5) * (ARM[0] + ARM[1]), [A, k] = t < ARM[0] ? [u, t / ARM[0]] : [l, (t - ARM[0]) / ARM[1]]; let x = 0, y = 0, z = 0; for (let i = 0; i < n; i++) { const q = (j * n + i) * 3; x += p[q]; y += p[q + 1]; z += p[q + 2]; } c.lerpVectors(A.a0, A.a, f).lerp(new V().lerpVectors(A.b0, A.b, f), k); const ax = A.b.x - A.a.x, ay = A.b.y - A.a.y, az = A.b.z - A.a.z, L = 1 / (ax * ax + ay * ay + az * az); x = c.x - x / n; y = c.y - y / n; z = c.z - z / n; const g = (x * ax + y * ay + z * az) * L; x -= ax * g; y -= ay * g; z -= az * g; const d = len(x, y, z); if (d < 0.026) continue; const m = (d - 0.026) / d; for (let i = 0; i < n; i++) { const q = (j * n + i) * 3; p[q] += x * m; p[q + 1] += y * m; p[q + 2] += z * m; } } }; };
  function moved(k, dt, n) { for (const c of cols()) c.next(n); bones(k, dt); }

  function hangLamp(dt) {
    const L = lantern, a = arms[L.side]; L.root.visible = !!a; if (!a) return; const g = a.hand.anchor('grip').applyQuaternion(a.hand.q).add(a.hand.p); if (!L.last) { L.last = g.clone(); L.sway.set(0, 0, 0); L.v.set(0, 0, 0); L.pv = new V(); }
    if (dt > 0) { const n = Math.max(1, Math.round(dt / H)), v = g.clone().sub(L.last).divideScalar(dt), acc = v.clone().sub(L.pv).divideScalar(dt).clampLength(0, 12); L.pv.copy(v); L.last.copy(g); for (let i = 0; i < n; i++) { const h = dt / n; L.v.x += (-acc.x / 0.24 - 9.81 / 0.24 * L.sway.x - 1.4 * L.v.x) * h; L.v.z += (-acc.z / 0.24 - 9.81 / 0.24 * L.sway.z - 1.4 * L.v.z) * h; L.sway.addScaledVector(L.v, h); L.sway.clampLength(0, 0.6); } }
    const down = new V(L.sway.x, -1, L.sway.z).normalize(), yaw = new Q().setFromAxisAngle(UP, -state.az * D + Math.atan2(0, 1)); L.root.position.copy(g); L.root.quaternion.copy(swing(yaw, down));
    const f = 1 + 0.05 * Math.sin(time * 11.3) + 0.04 * Math.sin(time * 17.9 + 1) + 0.03 * Math.sin(time * 5.1 + 2); lamp.u.uLit.value = L.lit * f; lamp.u.uT.value = time; lamp.flame.scale.y = 0.019 * (0.96 + 0.08 * f); lamp.light.intensity = L.power * L.lit * f * scale * scale * 0.1; lamp.flame.visible = L.lit > 0.001; lamp.globe.material.emissiveIntensity = L.lit * f * L.glow;
  }

  const api = {
    root, pose, lantern, pipe, head, arms, coat, legs, state,
    place(p, az = state.az) { state.at.copy(vec(p)).divideScalar(scale); state.az = az; state.walk = null; return api; },
    walk(path, s, { step = 0.56, stop = 1e9, close = 0 } = {}) { state.walk = { path, s: Math.min(s, stop), step, stop, close }; const d = path.dir(clamp(s * scale / path.length)); state.az = Math.atan2(d.x, -d.z) / D; return api; },
    look(p, k = 1) { state.look = p ? vec(p) : null; state.lookK = k; return api; },
    reach(name, p, { k = 1, pose: f = 'rest', dir = null, palm = null, anchor = 'palm', elbow = null } = {}) { state[name] = p ? { at: vec(p), k, pose: f, dir: dir && vec(dir), palm: palm && vec(palm), anchor, elbow: elbow && vec(elbow) } : null; return api; },
    blow(o) { state.blow = o ? { spin: 0, breath: 0, ...o, tip: vec(o.tip) } : null; pipe.root.visible = !!o; return api; },
    set level(v) { level = v; }, get level() { return level; },
    colour(c) { if (c.coat) for (const m of [coatMat, skirtMat]) m.color.setRGB(...c.coat); if (c.skin) face.material.color.setRGB(...c.skin); if (c.scarf) scarfMat.color.setRGB(...c.scarf); if (c.cap) capMat.color.setRGB(...c.cap); if (c.gloves) for (const a of Object.values(arms)) for (const m of a.hand.mats) m.color.setRGB(...c.gloves); return api; },
    /** Where a thing of hers is, in scene units: 'lips', 'head', 'flame', 'chest', 'pinchL', 'pinchR', 'palmL', 'palmR'. */
    point(what) { if (what === 'flame') { root.updateMatrixWorld(true); return lamp.light.getWorldPosition(new V()); } if (what === 'lips') return new V(0, -0.016, -0.106).applyQuaternion(head.quaternion).add(head.position).multiplyScalar(scale); if (what === 'head') return new V(0, 0.06, 0).applyQuaternion(head.quaternion).add(head.position).multiplyScalar(scale); if (what === 'chest') return Fr.chest.p.clone().multiplyScalar(scale); const h = arms[what.at(-1)].hand; h.points(); return h[what.slice(0, -1)].clone(); },
    reset() { first = true; },
    update(dt) {
      if (first) { // stand up straight first, dress, then go into the pose
        first = false; lantern.last = null; speak.x = speak.v = 0; bones(0, 0); for (const c of cols()) c.still(); coat.lay(pinCoat); for (const a of Object.values(arms)) a.s.lay(cuff(a));
        for (let i = 1; i <= 180; i++) { coat.floorTop = Fr.pelvis.p.y; moved(ss(0, 1, i / 180), 0, 2); advance(2); } for (let i = 0; i < 90; i++) { moved(1, 0, 2); advance(2); }
      }
      time += dt; { const n = Math.max(1, Math.round(dt / H)); for (let i = 0; i < n; i++) { speak.v += ((level - speak.x) * 160 - speak.v * 20) * dt / n; speak.x += speak.v * dt / n; } }
      const n = Math.max(1, Math.round(dt / H)); coat.floorTop = Fr.pelvis.p.y; moved(1, dt, n); advance(n); coat.draw(); if (strap) drawStrap(); for (const a of Object.values(arms)) a.s.draw(); hangLamp(dt);
      // buttons sit on the cloth, down the front
      buttons.forEach((b, i) => { const j = 12 + i * 8, c = Math.round(coat.cols / 2) * coat.fine + 5, q = (Math.min(coat.R - 1, j * coat.fine) * coat.C + c) * 3; b.position.fromArray(coat.pos, q).addScaledVector(new V().fromArray(coat.nor, q), belt ? 0.007 : 0.003); b.quaternion.setFromUnitVectors(new V(0, 0, 1), new V().fromArray(coat.nor, q)); });
      return api;
    },
  };
  state.lookK = 1; void ext; return api;
}
export const ODA_POSES = Object.keys(POSES);
