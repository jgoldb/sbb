// Out of the door, off the step, down the path. Built at bird scale: x along the front of the cottage, z out of the door and down the path, y = 0 on the kitchen floor.
import * as THREE from 'three';
import { ease, hash, wander } from '../rig.js';
import { createOda } from '../sets/oda.js';
import { craft, craftSet, Pile, board, loft, turned, tube, T } from '../sets/kitchen.js';
const V = THREE.Vector3, D = Math.PI / 180, clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), lerp = (a, b, k) => a + (b - a) * k, ss = (a, b, x) => { const k = clamp((x - a) / (b - a)); return k * k * (3 - 2 * k); };
const h2 = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
const vn = (x, y) => { const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b); return lerp(lerp(h2(i, j), h2(i + 1, j), u), lerp(h2(i, j + 1), h2(i + 1, j + 1), u), v); };
const fbm = (x, y, n = 4) => { let s = 0, a = 0.5; for (let i = 0; i < n; i++) { s += a * (vn(x, y) - 0.5); x = x * 2.03 + 17; y = y * 2.03 + 5; a *= 0.5; } return s; };

// ---------------------------------------------------------------- the ground
const STEP = 0.5, EDGE = 1.35, SLOPE = 0.135;
const pathX = (z) => 0.012 * z * z - 0.02 * z;                                     // the middle of the path: it bends towards the sea
/** Height of the turf; the path itself lies a little lower and is smooth where the float rolls. */
function ground(x, z) {
  const px = x - pathX(z), side = Math.abs(px), worn = 1 - ss(0.9, 1.9, side);
  let y = -STEP - SLOPE * Math.max(0, z - 1.0) - 0.0012 * Math.max(0, z - 6) ** 2;
  y += (0.10 + 0.55 * fbm(x * 0.22 + 3, z * 0.22) + 0.22 * fbm(x * 0.9, z * 0.9 + 8)) * (1 - worn) + 0.02 * fbm(x * 2.2, z * 2.2) * worn;
  const o = x - Math.max(0, pathX(z)); y -= 0.36 * Math.max(0, o - 2.4) * ss(2.4, 6, o) + 0.10 * Math.max(0, o - 6) ** 2;      // the shoulder over the sea
  y -= 0.25 * Math.max(0, -9 - z) ** 1.2;
  return y;
}
const roll = (z) => -STEP - SLOPE * Math.max(0, z - 1.0) - 0.0012 * Math.max(0, z - 6) ** 2;

function turf(P, mats) {
  const X0 = -17, X1 = 17, Z0 = -14, Z1 = 34, nx = 300, nz = 420, p = [], c = [], uv = [], I = [];
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) { const x = lerp(X0, X1, i / nx), z = lerp(Z0, Z1, j / nz), worn = 1 - ss(0.75, 1.75, Math.abs(x - pathX(z)) + 0.7 * fbm(x * 1.7, z * 1.7)); p.push(x, ground(x, z), z); c.push(worn, 0, 0); uv.push(x, z); }
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i; I.push(a, a + nx + 1, a + 1, a + 1, a + nx + 1, a + nx + 2); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(I); g.computeVertexNormals();
  // beaten earth with small stones trodden into it; under the grass dark soil and dead stalks
  const soil = craft('soil', `float w = vColor.r, f = f3(P * vec3(2.1, 1., 2.1)), g = f3(P * vec3(9., 3., 9.)), s = f3(P * vec3(34., 8., 34.));
    vec2 q = P.xz * 5.2; vec2 b = floor(q); float best = 9.; float id = 0.; for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) { vec2 k = b + vec2(float(i), float(j)); float r = c2(k + 3.); if (r < .45) continue; vec2 o = k + .2 + .6 * vec2(c2(k), c2(k + 7.)); float d = length((q - o) * vec2(1., .8 + .5 * r)) - .16 - .26 * r * r; if (d < best) { best = d; id = r; } }
    float peb = smoothstep(.06, -.04, best);
    vec3 earth = mix(vec3(.155, .115, .078), vec3(.29, .235, .170), f * .6 + g * .5), stone = mix(vec3(.16, .15, .135), vec3(.33, .31, .28), fract(id * 7.3)) * (.75 + .5 * s);
    alb = mix(vec3(.060, .058, .026) * (.6 + g), mix(earth * (.7 + .6 * s), stone, peb), smoothstep(.15, .6, w)); rg = .92; hh = g * .03 + peb * .014 * smoothstep(.2, .6, w);`);
  P.add(soil, g);
}
/** Sea turf: tufts of narrow blades, last year's straw among the green, all laid over one way by a wind that is gone. */
function grass(n = 26000) {
  const B = 9, S = 3, p = [], nn = [], t = [], I = [];
  for (let b = 0; b < B; b++) { const a = hash(b * 3 + 1) * 6.28, r = 0.10 * Math.sqrt(hash(b * 3 + 2)), H = 0.16 + 0.20 * hash(b * 3 + 3), l = 0.10 + 0.22 * hash(b * 5 + 4), w = 0.007 + 0.006 * hash(b + 50), bx = Math.cos(a) * r, bz = Math.sin(a) * r, dx = Math.cos(a) * l * 0.6 - 0.13, dz = Math.sin(a) * l * 0.6 + 0.06, fx = Math.cos(a * 2.3), fz = Math.sin(a * 2.3);
    const o = p.length / 3; for (let s = 0; s <= S; s++) { const k = s / S, x = bx + dx * k * k, z = bz + dz * k * k, y = H * (k - 0.22 * k * k), ww = w * (1 - k * 0.92); p.push(x - fx * ww, y, z - fz * ww, x + fx * ww, y, z + fz * ww); for (let q = 0; q < 2; q++) { nn.push(dx * 0.6, 1, dz * 0.6); t.push(hash(b + 9), k); } }
    for (let s = 0; s < S; s++) { const a0 = o + s * 2; I.push(a0, a0 + 1, a0 + 2, a0 + 1, a0 + 3, a0 + 2); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nn, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(t, 2)); g.setIndex(I);
  const m = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.75, metalness: 0 }); m.defines = { USE_UV: '' };
  m.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vK;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvK = vec3(uv, 0.);');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vK;').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= mix(vec3(.30, .32, .22), vec3(1.), smoothstep(0., .7, vK.y)) * (.75 + .5 * vK.x); if (vK.x > .62) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.42, .34, .19) * (.35 + .65 * vK.y), .7);')
      .replace('float faceDirection = gl_FrontFacing ? 1.0 : - 1.0;', 'float faceDirection = 1.0;').replace('#include <opaque_fragment>', '#if NUM_DIR_LIGHTS > 0\n outgoingLight += diffuseColor.rgb * vec3(1.05, 1.1, .5) * directionalLights[0].color * .10 * vK.y * vK.y * max(0., dot(normalize(vViewPosition), -directionalLights[0].direction) * .6 + .4);\n#endif\n#include <opaque_fragment>'); };
  const mesh = new THREE.InstancedMesh(g, m, n), M4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), c = new THREE.Color(), cols = ['#83924a', '#97a257', '#6e7f40', '#aaa65c', '#b8a566']; let k = 0;
  for (let i = 0; k < n && i < n * 6; i++) { const z = -4 + 32 * hash(i * 4 + 1) ** 1.0, x = -14 + 27 * hash(i * 4 + 2), side = Math.abs(x - pathX(z)) + 0.8 * fbm(x * 1.7, z * 1.7); if (side < 1.05 + 0.75 * hash(i * 4 + 3) ** 2) continue; if (z < 0.35 && x < 4.9) continue; if (x < 2.6 && x > -2 && z < 1.6) continue;
    const s = (0.75 + 0.75 * hash(i * 4 + 4)) * (0.55 + 0.75 * ss(1.1, 3.2, side)) * (z < 1.4 ? 1.5 : 1); e.set((hash(i + 0.5) - 0.5) * 0.4, (hash(i + 0.7) - 0.5) * 1.5, (hash(i + 0.9) - 0.5) * 0.4); M4.compose(new V(x, ground(x, z) - 0.02, z), q.setFromEuler(e), new V(s, s * (0.8 + 0.5 * hash(i + 0.2)), s)); mesh.setMatrixAt(k, M4); mesh.setColorAt(k, c.set(cols[Math.floor(hash(i + 0.3) * 5)]).multiplyScalar(0.8 + 0.5 * vn(x * 0.5, z * 0.5))); k++; }
  mesh.count = k; mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.name = 'turf'; return mesh;
}

/** Limewash, seen from a few metres: soft-edged, so that it does not crawl. */
const lime = () => craft('limefront', `float a = f3(P * .35), b = f3(P * 1.6 + 7.), f = f3(P * 7.);
  alb *= mix(vec3(.50, .47, .41), vec3(.72, .695, .64), smoothstep(.3, .64, a * .6 + b * .4)); alb *= .9 + .2 * f;
  float fl = smoothstep(.585, .635, f3(P * 1.1 + 31.)); alb = mix(alb, vec3(.40, .335, .235) * (.7 + .6 * f), fl * .7);
  float damp = smoothstep(1.5, -.4, P.y + (b - .5) * 2.4); alb = mix(alb, vec3(.27, .285, .215) * (.7 + .6 * f), damp * .75);
  float run = smoothstep(.56, .72, f2(vec2(P.x * 3.1, P.y * .22))) * smoothstep(7.6, 4., P.y); alb *= 1. - .28 * run;
  hh = f * .030 + b * .03; rg = .95;`);

// ---------------------------------------------------------------- the front of the cottage
function facade(P, mats, g) {
  const DR = [-1.35, 1.35, -1, 5.8], W = [2.45, 4.25, 2.7, 5.2], X0 = -8.6, X1 = 5.6, H = 7.3, st = 0.09;
  const cuts = (a, b, L) => { const s = [a, ...L.filter((x) => x > a && x < b), b].sort((x, y) => x - y), o = []; for (let i = 0; i < s.length - 1; i++) { const n = Math.ceil((s[i + 1] - s[i]) / st); for (let k = 0; k < n; k++) o.push(lerp(s[i], s[i + 1], k / n)); } o.push(b); return o; };
  const us = cuts(X0, X1, [DR[0], DR[1], W[0], W[1]]), vs = cuts(-1.6, H, [DR[3], W[2], W[3]]), p = [], uv = [], I = [];
  const relief = (u, v) => { let a = 9, b = 9; const x = u / 1.15 + 0.5 * Math.floor(v / 0.62), y = v / 0.62; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const k = Math.floor(x) + i, l = Math.floor(y) + j, d = Math.hypot(x - k - 0.15 - 0.7 * h2(k, l), (y - l - 0.15 - 0.7 * h2(k + 40, l)) * 0.9); if (d < a) { b = a; a = d; } else if (d < b) b = d; } return 0.026 * ss(0, 0.6, b - a) + 0.13 * fbm(u * 0.45, v * 0.45) + 0.03 * fbm(u * 2.3, v * 2.3); };
  for (const v of vs) for (const u of us) { let z = relief(u, v); for (const h of [DR, W]) { const e = Math.hypot(Math.max(h[0] - u, u - h[1], 0), Math.max(h[2] - v, v - h[3], 0)); if (e < 0.14) z -= 0.14 - Math.sqrt(0.14 ** 2 - (0.14 - e) ** 2); } const c = Math.max(0, u - (X1 - 0.35)); z -= 0.35 - Math.sqrt(Math.max(0, 0.35 ** 2 - c * c)); p.push(u, v, z); uv.push(u, v); }
  for (let j = 0; j < vs.length - 1; j++) for (let i = 0; i < us.length - 1; i++) { const mu = (us[i] + us[i + 1]) / 2, mv = (vs[j] + vs[j + 1]) / 2; if ([DR, W].some((h) => mu > h[0] && mu < h[1] && mv > h[2] && mv < h[3])) continue; const a = j * us.length + i; I.push(a, a + 1, a + us.length, a + 1, a + us.length + 1, a + us.length); }
  const w = new THREE.BufferGeometry(); w.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); w.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); w.setIndex(I); w.computeVertexNormals(); P.add(mats.lime, w);
  // reveals, one metre of wall
  const box = (m, x, y, z, a, b, c, col) => P.add(m, new THREE.BoxGeometry(x, y, z), T(a, b, c), col);
  box(mats.lime, 0.5, 7, 1.3, DR[0] - 0.24, 2.4, -0.78); box(mats.lime, 0.5, 7, 1.3, DR[1] + 0.24, 2.4, -0.78); box(mats.lime, 3.4, 0.6, 1.3, 0, DR[3] + 0.28, -0.78);
  box(mats.lime, 0.4, 3, 0.8, W[0] - 0.19, 3.9, -0.5); box(mats.lime, 0.4, 3, 0.8, W[1] + 0.19, 3.9, -0.5); box(mats.lime, 2.2, 0.4, 0.8, 3.35, W[3] + 0.19, -0.5);
  // the end wall, going back, and what closes the house to the light
  box(mats.lime, 0.3, H + 1.6, 9, X1 - 0.15, H / 2 - 0.8, -4.85); box(mats.lime, 14, H + 1.6, 0.3, -1.5, H / 2 - 0.8, -9.3);
  // frame and door leaf in chalky blue-grey paint; the leaf stands open inwards on the left
  const blue = '#6f8794'; P.add(mats.paint, board(0.24, 5.8, 0.3, 1), T(-1.22, 2.9, -0.30), blue); P.add(mats.paint, board(0.24, 5.8, 0.3, 1), T(1.22, 2.9, -0.30), blue); P.add(mats.paint, board(2.7, 0.26, 0.3, 0), T(0, 5.66, -0.30), blue);
  for (let i = 0; i < 5; i++) P.add(mats.paint, board(0.44, 5.45, 0.09, 1), T(-1.02, 2.76, -0.62 - i * 0.45, 0, 90, 0), blue); for (const y of [1, 2.8, 4.6]) P.add(mats.paint, board(2.2, 0.34, 0.07, 0), T(-0.94, y, -1.5, 0, 90, 0), blue);
  // window: sill of slate, frame, four panes that show the sky
  P.add(g.materials.get('slate', { variant: 'box' }), new THREE.BoxGeometry(2.3, 0.14, 0.75), T(3.35, W[2] - 0.05, 0.0));
  for (const [x, y, a, b] of [[2.53, 3.95, 0.16, 2.5], [4.17, 3.95, 0.16, 2.5], [3.35, 2.80, 1.8, 0.16], [3.35, 5.12, 1.8, 0.16], [3.35, 3.95, 0.09, 2.4], [3.35, 4.05, 1.7, 0.08]]) P.add(mats.paint, board(a, b, 0.14, a > b ? 0 : 1), T(x, y, -0.38), '#8d9a9c');
  P.add(new THREE.MeshStandardMaterial({ color: '#0b0f12', roughness: 0.05, metalness: 0, envMapIntensity: 1.6 }), new THREE.PlaneGeometry(1.7, 2.4), T(3.35, 3.95, -0.42));
  // slates and gutter
  const sl = []; for (let r = 0; r < 14; r++) for (let i = 0; i < 30; i++) { const x = X0 - 0.2 + (i + (r % 2) * 0.5) * 0.5, s = 0.8 + 0.4 * hash(r * 40 + i); if (x > X1 + 0.15) continue; P.add(g.materials.get('slate', { variant: 'box' }), new THREE.BoxGeometry(0.48, 0.045, 0.95), T(x, H + 0.06 + r * 0.42 + 0.02 * hash(r * 31 + i), 0.45 - r * 0.42, 45 + 2 * hash(i * 7 + r), 2 * (hash(r + i * 3) - 0.5), 0)); }
  P.add(mats.paint, board(X1 - X0 + 0.4, 0.3, 0.1, 0), T((X0 + X1) / 2, H - 0.08, 0.28), '#59676c'); P.add(mats.rust, new THREE.CylinderGeometry(0.13, 0.13, X1 - X0 + 0.5, 12), T((X0 + X1) / 2, H + 0.0, 0.5, 0, 0, 90)); P.add(mats.rust, new THREE.CylinderGeometry(0.09, 0.09, 8.4, 10), T(5.15, 3.2, 0.26));
  // the tower stands against the house
  P.add(mats.lime, loft(90, 60, (u, v, o) => { const a = u * Math.PI * 2, r = 5.3 - 1.3 * v + 0.05 * fbm(u * 40, v * 30); o.p.set(-12.2 + Math.cos(a) * r, -3 + 30 * v, -3 + Math.sin(a) * r); }, { wrap: true, flip: false }));
  // the step: one slab, hollowed by feet
  const slab = new THREE.BoxGeometry(3.7, 0.62, EDGE + 0.15, 60, 6, 24), q = slab.attributes.position; for (let i = 0; i < q.count; i++) { let x = q.getX(i), y = q.getY(i), z = q.getZ(i); const top = ss(0.1, 0.31, y), dip = 0.035 * Math.exp(-((x / 0.8) ** 2)) * top; const ex = Math.max(0, Math.abs(x) - 1.78) + Math.max(0, z - (EDGE + 0.15) / 2 + 0.07); y -= dip + top * ex * 0.6; q.setXYZ(i, x + 0.05 * fbm(z * 2 + 3, y * 2), y + 0.02 * fbm(x * 2, z * 2) * top, z + 0.06 * fbm(x * 1.7, y * 3)); } slab.computeVertexNormals(); P.add(g.materials.get('limestone', { variant: 'box', joints: false }), slab, T(0, -0.31, (EDGE + 0.15) / 2 - 0.15));
  // inside: boards, and hardly any light
  P.add(dim.b, new THREE.BoxGeometry(12, 0.1, 9).translate(-1, -0.06, -4.8)); 
}
/** Dark room with a few things that catch the light of a far window. */
function inside(P, mats) {
  P.add(mats.lime2, new THREE.PlaneGeometry(13, 8), T(-1.4, 3.4, -8.9), '#1c1814'); P.add(mats.lime2, new THREE.BoxGeometry(13, 0.2, 8.6), T(-1.4, 6.7, -4.8), '#15120f');
  P.add(mats.oak, board(3.4, 0.16, 1.5, 0), T(3.0, 2.15, -6.6)); for (const [x, z] of [[1.5, -6], [4.5, -6], [1.5, -7.2], [4.5, -7.2]]) P.add(mats.oak, board(0.2, 2.1, 0.2, 1), T(x, 1.05, z));
}

const pail = () => { const r0 = 0.34, r1 = 0.48, h = 0.92, c = '#8b9196', d = '#5a5f63', G = []; G.push(turned([[0, 0.03, d], [r0, 0.03, d], [r0, 0, c], [r0 + 0.015, 0, c], [r0 + 0.015, 0.05, c], [lerp(r0, r1, 0.33), h * 0.33, c], [lerp(r0, r1, 0.33) + 0.014, h * 0.345, c], [lerp(r0, r1, 0.36), h * 0.36, c], [lerp(r0, r1, 0.7), h * 0.7, c], [lerp(r0, r1, 0.7) + 0.014, h * 0.715, c], [lerp(r0, r1, 0.73), h * 0.73, c], [r1, h, c], [r1 + 0.022, h, c], [r1 + 0.022, h - 0.03, c], [r1 - 0.01, h - 0.03, d], [r1 - 0.012, h, d], [r0 - 0.012, 0.05, d], [0, 0.05, d]], 64)); G.push(tube([[r1 + 0.03, h - 0.09, 0], [r1 * 0.95, h - 0.02, 0.32], [0, h + 0.02, 0.56], [-r1 * 0.95, h - 0.02, 0.32], [-r1 - 0.03, h - 0.09, 0]], 0.014, 50, 8)); return G; };
const appleGeo = (s) => turned(Array.from({ length: 26 }, (_, i) => { const a = i / 25 * Math.PI, r = Math.sin(a) * (1 + 0.10 * Math.cos(a)), y = -Math.cos(a) * 0.92 + 0.22 * Math.exp(-((r / 0.28) ** 2)) * Math.sign(Math.cos(a)); return [Math.max(0, r) * 0.105 * s, y * 0.105 * s, '#' + new THREE.Color('#93301e').lerp(new THREE.Color('#a98a45'), clamp(Math.abs(i / 25 - 0.44) * 2.6 - 0.45) * 0.8 + 0.12 * hash(i)).getHexString()]; }), 32);

/** Looks through another part of the pixel every moment, so that the shutter smooths grass and plaster. */
let turn = 0; const jitter = (F) => { const c = F.renderer.domElement; turn++; F.camera.setViewOffset(c.width, c.height, turn * 0.7548777 % 1 - 0.5, turn * 0.5698403 % 1 - 0.5, c.width, c.height); };
const AZ = 110;                                                                    // where the door looks: compass bearing
let set, oda, loose, dim, path;
export default {
  world: 'estuary', mood: 0.72, clock: 5, settle: 12, sub: 24,                          // the camera backs away and the float overtakes it: fewer moments show as separate hoops
  async setup(F) {
    F.noStage(); const g = F.g; set = new THREE.Group(); set.name = 'front'; set.rotation.y = (180 - AZ) * D; F.scene.add(set);
    const mats = craftSet(); mats.lime = lime(); const P = new Pile(); dim = { a: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }), b: craftSet().oak }; turf(P, mats); facade(P, mats, g); inside(P, { lime2: dim.a, oak: dim.b }); set.add(P.build()); set.add(grass());
    // stones along the path
    { const R = new Pile(), m = g.materials.get('limestone', { variant: 'box', joints: false }); for (let i = 0; i < 46; i++) { const z = 1.9 + i * 0.62 + 0.3 * hash(i), s = i % 2 ? 1 : -1, x = pathX(z) + s * (1.25 + 0.35 * hash(i + 9)), r = 0.10 + 0.17 * hash(i + 21), b = new THREE.IcosahedronGeometry(r, 4), q = b.attributes.position, v = new V(); for (let k = 0; k < q.count; k++) { v.fromBufferAttribute(q, k); const n = 1 + 0.5 * fbm(v.x * 4 / r * 0.3 + i, v.y * 4 / r * 0.3 + v.z * 5, 3); v.multiplyScalar(n); q.setXYZ(k, v.x * 1.25, v.y * 0.62, v.z); } b.computeVertexNormals(); R.add(m, b, T(x, ground(x, z) + r * 0.12, z, 0, hash(i + 3) * 360, 0)); } set.add(R.build()); }
    // loose things: [mesh, x0, z0, start time, direction (degrees from straight down), push, radius]
    for (const m of [dim.a, dim.b]) m.envMapIntensity = 0.03;
    const lamp = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.75, roughness: 0.42 }), skin = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.32, clearcoat: 0.4, clearcoatRoughness: 0.3 }), one = (list, m) => { const p = new Pile(); for (const x of list) p.add(m, x); const G = p.build(); const o = new THREE.Group(); o.add(G); set.add(o); return o; };
    loose = []; const dark = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8, uniforms: { k: { value: 0.62 } }, vertexShader: 'varying vec2 v; void main() { v = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'varying vec2 v; uniform float k; void main() { float r = length(v); gl_FragColor = vec4(0., 0., 0., k * exp(-r * r * 5.) * smoothstep(1., .7, r)); }' }), disc = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
    const put = (o, x, z, at, dir, a, r, kind) => { const s = new THREE.Mesh(disc, dark); s.scale.setScalar(r * 1.25); s.renderOrder = 1; set.add(s); loose.push({ o, x, z, at, dir: dir * D, a, r, kind, s }); };   // the dark under a thing that touches the ground
    { const b = one(pail(), lamp); b.position.set(3.0, ground(3.0, 0.95) + 0.02, 0.95); b.rotation.set(0.1, 0.5, 0.03); }   // it stands. Nothing but the float, and three apples that its landing sets going, may roll here
    for (const [x, z, at, dir, a, s] of [[-0.62, 2.25, 1.16, 5, 2.0, 1.15], [-0.95, 1.95, 1.3, 7, 1.9, 1], [-0.72, 1.72, 1.55, 6, 1.75, 1.08]]) put(one([appleGeo(s)], skin), x, z, at, dir, a, 0.10 * s, 'ball');
    oda = createOda({ scale: F.M, gloves: 'bare', hem: 0.39, belt: true, wrap: true }); F.scene.add(oda.root); oda.root.traverse((o) => { for (const m of [o.material].flat()) if (m?.isMeshStandardMaterial) m.envMapIntensity = 0.7; });
    oda.colour({ coat: [0.37, 0.355, 0.32], scarf: [0.13, 0.15, 0.17], gloves: [0.30, 0.27, 0.22], skin: [0.31, 0.20, 0.155] });   // a canvas working coat: neither of the two that hang on the hooks in lean
    set.updateMatrixWorld(); path = F.path([[0.1, 0, -9], [0, 0, -4], [-0.25, 0, -1.2], [-0.12, 0, 0.62]].map((q) => set.localToWorld(new V(...q))));
    Object.assign(F.grade, { gain: 1 });
  },
  frame(F, t, dt, k) {
    jitter(F);
    // the float: along the boards, over the edge, a knock at 1.1 s, and away
    const g = 28, v0 = 3.2, tE = 1.1 - Math.sqrt(2 * (STEP + 0.03) / g), z0 = EDGE - v0 * tE; let z, y;
    if (t < tE) { z = z0 + v0 * t; y = 0.5 - 0.03 * ss(-0.4, 0.4, z); } else if (t < 1.1) { z = z0 + v0 * t; y = 0.47 - 0.5 * g * (t - tE) ** 2; }
    else { const u = t - 1.1; z = Math.min(20, z0 + v0 * 1.1 + v0 * u + 1.05 * u * u); y = roll(z) + 0.5;   /* unseen behind the camera it waits: the shadows are drawn round the float, and would leave the house with it */ const b = (a, l, h) => { const q = (u - a) / l; if (q > 0 && q < 1) y += h * 4 * q * (1 - q); }; b(0, 0.13, 0.055); b(0.13, 0.07, 0.014); }
    set.updateMatrixWorld(); const L = (x, yy, zz) => set.localToWorld(new V(x, yy, zz)), x = pathX(z) * 0.9;
    F.roll(L(x, y, z), dt);
    for (const o of loose) { const u = Math.max(0, t - o.at), s = 0.5 * o.a * u * u * (1 - 0.35 * Math.exp(-u * 2)), dx = Math.sin(o.dir), dz = Math.cos(o.dir), X = o.x + dx * s, Z = o.z + dz * s, q = o.o.quaternion;
      if (o.kind === 'pail') { q.setFromEuler(new THREE.Euler(0, 0, 0)).setFromAxisAngle(new V(0, 1, 0), 0.35 + o.dir + s * 0.10).multiply(new THREE.Quaternion().setFromAxisAngle(new V(0, 0, 1), Math.PI / 2 - 0.15)).multiply(new THREE.Quaternion().setFromAxisAngle(new V(0, 1, 0), -s / o.r)); o.o.position.set(X, ground(X, Z) + 0.40, Z); }
      else { q.setFromAxisAngle(new V(dz, 0, -dx), s / o.r).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(1.1 + o.x * 2, o.z * 3, 0.5))); o.o.position.set(X, ground(X, Z) + o.r, Z); }
      const gy = ground(X, Z), n = new V(ground(X - 0.2, Z) - ground(X + 0.2, Z), 0.4, ground(X, Z - 0.2) - ground(X, Z + 0.2)).normalize(); o.s.position.set(X, gy + 0.03, Z); o.s.quaternion.setFromUnitVectors(new V(0, 1, 0), n); }
    for (const list of [F.world.root.children, F.mirrorScene?.children ?? []]) for (const o of list) if (/^(wreck|rubble|planks)/.test(o.name)) o.visible = false;   // the world's wreckage floats in the air here
    // Oda: five steps after the bird, the last one onto the sill. One hand takes hold of the house, the other goes out after her and stays out
    { const s = 0.56, S0 = path.length / F.M, stop = Math.floor(S0 / s) * s, v = 1.15; oda.walk(path, stop - Math.max(0, 2.15 - t) * v, { step: s, stop, close: ease(t, 2.1, 2.75) });
      oda.reach('R', L(-1.24, 3.2, -0.06), { k: ease(t, 1.7, 2.5), pose: 'flat', dir: L(-0.7, 1, 0).sub(L(0, 0, 0)), palm: L(0.1, 0, -1).sub(L(0, 0, 0)) });
      const out = ease(t, 1.95, 2.9), on = ease(t, 2.8, 6.4); oda.reach('L', L(1.30 + 0.12 * on, 3.4, 1.85 + 0.1 * on), { k: out, pose: { cup: 0.35, flat: 0.65 }, dir: L(0.85, 0.02, 0.6).sub(L(0, 0, 0)), palm: L(0.55, 0.85, 0.2).sub(L(0, 0, 0)) });
      oda.pose.twist = -9 * out; oda.pose.lean = -7 * out; oda.pose.stoop = 0.16 * out + 0.05 * on; { const far = ease(t, 3.35, 3.95); oda.look(L(lerp(3.4, 8, far), lerp(-1.6, 0.4, far), 9), ease(t, 0.8, 1.6)); }   // she looks after her, and up when she hears her call once more from down the path
      oda.level = F.level('oda'); this.due = (this.due ?? 0) + dt; if (this.due > 1 / 240 - 1e-6) { oda.update(this.due); this.due = 0; } }   // her cloth is worked out in steps of 1/240 s, not finer
    // the camera goes backwards before her, lets her overtake it on the right, and stays with the one who is left behind
    let cz = 4.6; for (let i = 0; i < 60; i++) cz += t / 60 * lerp(3.25, 0.12, ease(t * (i + 0.5) / 60, 1.5, 4.0));
    const e = ease(t, -0.9, 4.6), up = ease(t, 2.0, 5.6), cx = lerp(-0.3, -1.7, e), cam = L(cx, ground(cx, cz) + lerp(0.85, 1.25, e) + 1.9 * up, cz), to = L(lerp(0.25, 0.55, e), lerp(0.7, 1.25, ease(t, 0.8, 2.6)) + 1.1 * up, 0);
    const near = F.ball.distanceTo(cam), far = oda.point('chest').distanceTo(cam), f = ease(t, 2.35, 2.95);
    F.look(cam, to, { fov: 30.5 + 3 * ease(t, 0.9, 2.3) * (1 - ease(t, 2.6, 5.6)), x: lerp(-0.1, -0.28, e), y: 0, hand: 0.12, blur: lerp(0.35, 0.3, e), focus: 1 / lerp(1 / near, 1 / far, f), roll: -1.8 * ease(t, 2.9, 6.6) });
  },
};
