// Grey dawn after the gale. Oda comes along the tideline with a lantern, sees something small and blue among the pebbles, stops and bends down to it.
// The beach is built here, at sea level of the game's own coast, 650 m from the lighthouse: x to the right, -z towards the light, camera near 0.
// shingle(), wrack and mist are shared with `found`.
import * as THREE from 'three';
import { NOISE_GLSL } from '/src/render/world/sky.js';
import { createOda } from '../sets/oda.js';
import { ease, wander, hash } from '../rig.js';

const V = THREE.Vector3, D = Math.PI / 180, lerp = (a, b, k) => a + (b - a) * k, clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const random = (s) => () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const bumps = (x, z) => Math.sin(x * 1.7 + z * 0.6) * 0.4 + Math.sin(x * 0.5 - z * 1.3 + 2) * 0.35 + Math.sin(x * 3.1 + z * 2.3 + 1) * 0.15 + Math.sin(-x * 2.2 + z * 4.1) * 0.1;

/** A worn stone: a squashed sphere with a few soft flats. */
function stone(seed, detail) {
  const g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position, v = new V(), R = random(seed), cuts = Array.from({ length: 5 }, () => [new V(R() - 0.5, (R() - 0.5) * 0.9, R() - 0.5).normalize(), 0.74 + 0.2 * R()]), ph = [R() * 9, R() * 9, R() * 9];
  const f = (d) => { let r = 1 + 0.07 * Math.sin(d.x * 2.6 + ph[0]) * Math.cos(d.z * 2.1 + ph[1]) + 0.05 * Math.sin(d.y * 3.9 + ph[2]); for (const [n, h] of cuts) { const c = d.dot(n); if (c > 0.05) { const m = h / c, k = 0.22, e = Math.max(k - Math.abs(r - m), 0) / k; r = Math.min(r, m) - e * e * k * 0.25; } } return r; };
  const N = new Float32Array(p.count * 3), a = new V(), b = new V(), t = new V(), u = new V(), e = 0.02;
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).normalize(); t.set(Math.abs(v.y) < 0.9 ? 0 : 1, Math.abs(v.y) < 0.9 ? 1 : 0, 0).cross(v).normalize(); u.crossVectors(v, t); const at = (o, x, y) => { o.copy(v).addScaledVector(t, x).addScaledVector(u, y).normalize(); return o.multiplyScalar(f(o)); }; const o = at(new V(), 0, 0), A = at(a, e, 0).sub(o), B = at(b, 0, e).sub(o), n = new V().crossVectors(A, B).normalize(); if (n.dot(v) < 0) n.negate(); n.toArray(N, i * 3); p.setXYZ(i, o.x, o.y, o.z); }
  g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); return g;
}
/** Stone with speckle, veins and water on it. unit: scene units per metre. */
function stoneMaterial(unit, wet, instanced = true) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, metalness: 0 }), u = m.userData.u = { uUnit: { value: unit }, uWet: { value: wet } };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vS; varying vec4 vI; uniform float uUnit;').replace('#include <begin_vertex>', `#include <begin_vertex>
      ${instanced ? 'vec3 sc = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz)) / uUnit; vS = position * sc; vI = fract(sin(vec4(1.3, 2.7, 4.1, 5.9) * float(gl_InstanceID + 7)) * 4375.5453); vS += vI.xyz * 3.;' : 'vS = (modelMatrix * vec4(position, 1.)).xyz / uUnit; vI = vec4(.5);'}`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${NOISE_GLSL}\nvarying vec3 vS; varying vec4 vI; uniform float uWet; float sWet;`).replace('#include <color_fragment>', `#include <color_fragment>
      { float px = length(fwidth(vS)), fine = 1. - smoothstep(.0006, .003, px), a = gradNoise(vS * 55.), b = mix(.5, gradNoise(vS * 420.), fine), c = mix(.5, gradNoise(vS * 1500.), 1. - smoothstep(.0002, .0009, px));
        diffuseColor.rgb *= .62 + .76 * a; diffuseColor.rgb *= 1. + (b - .5) * (.4 + 1.3 * vI.x * vI.x) + (c - .5) * .5;
        if (vI.y > .72) { vec3 n = normalize(vI.zxy - .5); float d = abs(dot(vS, n) * 60. + (a - .5) * 2.2 + (gradNoise(vS * 130.) - .5) * .6 - (vI.w - .5) * 2.); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.52, .50, .46), (1. - smoothstep(.10, .20, d)) * .75); }
        sWet = clamp(uWet + (vI.z - .5) * .5 + (a - .5) * .7, 0., 1.); diffuseColor.rgb *= mix(vec3(1.), vec3(.55, .54, .53), sWet); }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(.86, .30 + .16 * vI.x, sWet) + (gradNoise(vS * 300.) - .5) * .12;');
  };
  m.customProgramCacheKey = () => `shingle${instanced}`; return m;
}
/** Tansy as the gale left her. f(pose, rig) has the last word on her bones, after her own movements. */
export function hurt(F, f, after = null) { const rig = F.bird.rig, solve = rig.solve.bind(rig); F.motion.broken = 1e-4; F.motion.bobNext = 1e9; rig.solve = () => { f(rig.pose, rig); solve(); after?.(rig); }; }
/** The hurt left wing, half folded, hanging from the shoulder: call it on the rig after solve(). Degrees: down (tip towards the ground), out (away from the flank), roll (about its own length, + shows more of its upper side). */
const TURN = new THREE.Matrix4(), PART = new THREE.Matrix4();
export function droop(rig, { down = 0, out = 0, roll = 0 }) {
  const w = rig.wing[0], e = w.elements, x = e[12], y = e[13], z = e[14], long = new V(e[4], e[5], e[6]).normalize();
  TURN.makeTranslation(x, y, z).multiply(PART.makeRotationZ(-out * D)).multiply(PART.makeRotationX(down * D)).multiply(PART.makeRotationAxis(long, roll * D)).multiply(PART.makeTranslation(-x, -y, -z)); w.premultiply(TURN);
}
// linear colours of a mixed beach: mostly grey, some brown and slate, a few pale
const ROCK = [[0.17, 0.165, 0.155], [0.13, 0.13, 0.13], [0.21, 0.195, 0.17], [0.085, 0.09, 0.10], [0.16, 0.12, 0.09], [0.24, 0.21, 0.165], [0.36, 0.345, 0.31], [0.11, 0.075, 0.06]], ODDS = [0.27, 0.22, 0.15, 0.13, 0.09, 0.07, 0.03, 0.04];
/** Pebbles over an area. bands: [{ z0, z1 (near, far, as distances along -z), half(d) half width there, step: distance between stones, size: [min, max] m, detail, layers }]. height(x, z) and all lengths in metres; the result is in scene units. */
export function shingle({ unit = 1, height, bands, seed = 3, wet = 0.75, avoid = null }) {
  const root = new THREE.Group(), mat = stoneMaterial(unit, wet), R = random(seed), m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), col = new THREE.Color();
  for (const b of bands) {
    const kinds = Array.from({ length: 6 }, (_, i) => stone(seed * 31 + i, b.detail)), lists = kinds.map(() => []);
    for (let layer = 0; layer < (b.layers ?? 1); layer++) for (let z = b.z0; z < b.z1; z += b.step) { const h = b.half(z); for (let x = -h; x < h; x += b.step) {
      const X = x + (R() - 0.5) * b.step * 1.3, Z = -(z + (R() - 0.5) * b.step * 1.3), patch = clamp(0.5 + 0.5 * bumps(X * 0.9 + 5, Z * 0.9)), k = R() ** 2.6, r = lerp(b.size[0], b.size[1], k * lerp(0.35, 1, patch)) * 0.5; if (avoid?.(X, Z, r)) continue;
      const flat = 0.42 + 0.35 * R(), y = height(X, Z) + r * flat * (layer ? 0.75 : 0.15) + (layer ? 0.004 : 0); e.set((R() - 0.5) * 0.7, R() * 6.3, (R() - 0.5) * 0.7); q.setFromEuler(e);
      let o = R(), c = 0; while (c < 7 && (o -= ODDS[c]) > 0) c++; const t = (1.05 + 0.75 * R()) * (layer ? 1 : 0.75); lists[(R() * 6) | 0].push([m.compose(new V(X, y, Z).multiplyScalar(unit), q, new V(r * (0.8 + 0.5 * R()), r * flat, r).multiplyScalar(unit)).clone(), ROCK[c].map((v, a) => v * t * [1.14, 1, 0.84][a])]);
    } }
    kinds.forEach((g, i) => { const l = lists[i]; if (!l.length) return; const o = new THREE.InstancedMesh(g, mat, l.length); l.forEach(([a, c], j) => { o.setMatrixAt(j, a); o.setColorAt(j, col.setRGB(...c)); }); o.frustumCulled = false; o.receiveShadow = true; o.castShadow = b.cast ?? false; root.add(o); });
  }
  return { root, mat };
}
/** The grit under the stones. */
export function grit({ unit = 1, height, x, z, seg, colour = [0.05, 0.046, 0.04] }) {
  const g = new THREE.PlaneGeometry(x[1] - x[0], z[1] - z[0], ...seg).rotateX(-Math.PI / 2).translate((x[0] + x[1]) / 2, 0, (z[0] + z[1]) / 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, height(p.getX(i), p.getZ(i))); g.computeVertexNormals(); g.scale(unit, unit, unit);
  const m = stoneMaterial(unit, 0.9, false); m.color.setRGB(...colour); const o = new THREE.Mesh(g, m); o.receiveShadow = true; o.frustumCulled = false; return o;
}
/** Kelp: long wet straps, lying as the sea dropped them. */
export function weed(list, height, unit = 1, seed = 11, wide = 1) {
  const R = random(seed), P = [], N = [], C = [], I = [];
  for (const [x0, z0, n, spread, long] of list) for (let k = 0; k < n; k++) {
    let x = x0 + (R() - 0.5) * spread, z = z0 + (R() - 0.5) * spread * 0.8, a = R() * 6.3, turn = (R() - 0.5) * 2; const L = long * (0.4 + 0.8 * R()), w = (0.006 + 0.016 * R() * R()) * wide, S = 26, base = P.length / 3, up = (0.006 + 0.03 * R()) * wide, ph = R() * 9, tone = 0.6 + 0.8 * R();
    for (let i = 0; i <= S; i++) { const s = i / S, st = L / S; turn += (R() - 0.5) * 1.6; a += turn * st * 5; x += Math.cos(a) * st; z += Math.sin(a) * st; const tw = Math.sin(s * 7 + ph) * 0.38 + 0.12 * Math.sin(s * 19 + ph), ww = w * Math.sin(Math.PI * Math.min(1, 0.12 + s * 0.95)) ** 0.5, y = height(x, z) + 0.013 + up * (0.5 + 0.5 * Math.sin(s * 11 + ph * 2)); for (const e of [-1, 0, 1]) { P.push((x - Math.sin(a) * ww * e * Math.cos(tw)) * unit, (y + ww * e * Math.sin(tw) + (e ? 0 : 0.0018)) * unit, (z + Math.cos(a) * ww * e * Math.cos(tw)) * unit); const nn = new V(Math.sin(a) * Math.sin(tw) - Math.sin(a) * e * 0.5, Math.cos(tw), -Math.cos(a) * Math.sin(tw) + Math.cos(a) * e * 0.5).normalize(); if (nn.y < 0) nn.negate(); N.push(nn.x, nn.y, nn.z); C.push(0.040 * tone, 0.026 * tone, 0.010 * tone); } if (i) for (const e of [0, 1]) { const q = base + i * 3 + e; I.push(q - 3, q, q - 2, q - 2, q, q + 1); } }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setIndex(I);
  const o = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, envMapIntensity: 0.45, side: THREE.DoubleSide })); o.receiveShadow = true; o.castShadow = true; o.frustumCulled = false; return o;
}
/** A bank of mist standing across the view: soft at every edge, thickest low down. */
export function mistBank({ w, h, at, colour, dense, seed = 1, stretch = 1 }) {
  const u = { uC: { value: new THREE.Color(...colour) }, uD: { value: dense }, uT: { value: 0 }, uS: { value: seed * 7.7 }, uA: { value: new THREE.Vector2(w / h * stretch, 1) } }, m = new THREE.Mesh(new THREE.PlaneGeometry(w, h).translate(0, h / 2, 0), new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, vertexShader: 'varying vec2 vU; void main() { vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `${NOISE_GLSL} varying vec2 vU; uniform vec3 uC; uniform float uD, uT, uS; uniform vec2 uA; void main() { vec2 p = vU * uA * 1.6 + uS; float n = fbm(vec3(p.x + uT * .02, p.y * 1.7, uT * .03 + uS), 4), edge = smoothstep(0., .22, vU.x) * smoothstep(1., .78, vU.x), top = 1. - smoothstep(.12, .95, vU.y + (n - .5) * .9); float a = uD * edge * top * smoothstep(.22, .78, n + .22 * (1. - vU.y)); a += (hash12(gl_FragCoord.xy) - .5) / 255.; gl_FragColor = vec4(uC, clamp(a, 0., 1.)); }` }));
  m.position.set(...at); m.renderOrder = 5; m.frustumCulled = false; m.userData.u = u; return m;
}

// ---------------------------------------------------------------- this beach

export const SEA = -70, LIGHT = [88, -342], AZ = 21, FAR = 490, OFF = 7;                    // the camera stands FAR metres from the tower, which lies in direction AZ
const LINE = [0.42, -0.91];                                                  // the way the waterline runs
const inland = (x, z) => (x + 3.2) * -LINE[1] + (z + 9.5) * LINE[0];          // metres from the water, up the beach
const height = (x, z) => { const s = inland(x, z); return 0.045 * s + 0.05 * Math.exp(-(((s - 4.4) / 0.9) ** 2)) + 0.022 * bumps(x, z) * clamp(s / 2); };
const STEP = 0.56, STOP = 9 * STEP, WAY = (() => { const e = new V(1.02, 0, -7.7), d = new V(-LINE[0], 0, -LINE[1]).normalize(), a = e.clone().addScaledVector(d, -STOP); return { a, d }; })();
const BIRD = [-0.275, -2.52];

export default {
  world: 'estuary', mood: 0, wake: 0, clock: 7.4, settle: 30,
  async setup(F) {
    F.noStage(); for (const o of F.world.root.children) if (/^(wreck|planks|rubble|pier|wave|spray|gulls|needle|skerry)/.test(o.name)) o.visible = false; F.noGlass(false); const S = this, g = S.g = new THREE.Group(); g.position.set(LIGHT[0] - Math.sin(AZ * D) * FAR, SEA, LIGHT[1] + Math.cos(AZ * D) * FAR); g.rotation.y = -(AZ + OFF) * D; F.scene.add(g); g.updateMatrixWorld(true);
    S.at = (x, y, z) => new V(x, y, z).applyMatrix4(g.matrixWorld); S.on = (x, z, up = 0) => S.at(x, height(x, z) + up, z); S.dir = (x, y, z) => new V(x, y, z).applyAxisAngle(new V(0, 1, 0), g.rotation.y);
    const fan = (k, m) => (d) => d * k + m, nearBird = (x, z, r) => Math.hypot(x - BIRD[0], (z - BIRD[1] - 0.03) * 0.8) < 0.062 + r * 0.5;
    S.pebbles = shingle({ height, avoid: nearBird, wet: 0.72, bands: [
      { z0: 1.35, z1: 2.9, half: fan(0.44, 0.25), step: 0.0165, size: [0.011, 0.062], detail: 4, layers: 2, cast: true }, { z0: 2.9, z1: 4.4, half: fan(0.40, 0.7), step: 0.024, size: [0.016, 0.075], detail: 3, layers: 2 }, { z0: 4.4, z1: 6.6, half: fan(0.42, 0.7), step: 0.027, size: [0.018, 0.08], detail: 2, layers: 2 },
      { z0: 6.6, z1: 13, half: fan(0.42, 0.8), step: 0.042, size: [0.026, 0.11], detail: 1, layers: 2 }, { z0: 13, z1: 34, half: fan(0.40, 1.6), step: 0.085, size: [0.055, 0.18], detail: 0, layers: 1 }] });
    g.add(S.pebbles.root, grit({ height, x: [-22, 26], z: [-42, 2], seg: [160, 160] }));
    g.add(weed([[1.5, -6.4, 26, 1.1, 0.8], [0.4, -4.9, 16, 0.7, 0.6], [-1.15, -4.3, 12, 0.5, 0.45], [2.7, -9.6, 30, 1.5, 0.9], [3.9, -12.4, 30, 1.8, 1]], height));
    S.dress(F, g);
    S.mist = [mistBank({ w: 60, h: 7, at: [3, -0.4, -26], colour: [0.30, 0.325, 0.35], dense: 0.75, seed: 1 }), mistBank({ w: 30, h: 3.4, at: [2, -0.3, -15.2], colour: [0.29, 0.315, 0.34], dense: 0.42, seed: 2 }), mistBank({ w: 420, h: 46, at: [-20, -2, -230], colour: [0.31, 0.335, 0.36], dense: 0.8, seed: 3 }), S.veil(-150, [0.33, 0.355, 0.38], 0.62), S.veil(-900, [0.36, 0.38, 0.40], 0.55), S.pewter([0.33, 0.35, 0.37])]; g.add(...S.mist);
    const oda = S.oda = createOda({ scale: 1, gloves: 'bare', ground: (x, z) => { const p = g.worldToLocal(new V(x, 0, z)); return SEA + height(p.x, p.z) + 0.012; } }); F.scene.add(oda.root); oda.lantern.side = 'R'; oda.lantern.power = 2.8;
    const a = S.at(WAY.a.x, 0, WAY.a.z), d = S.dir(WAY.d.x, 0, WAY.d.z), L = STOP + 2; S.path = { length: L, at: (u, o = new V()) => o.copy(a).addScaledVector(d, u * L), dir: (u, o = new V()) => o.copy(d) };
    F.bird.root.scale.setScalar(1 / F.M); oda.colour({ skin: [0.16, 0.09, 0.065] });
    // Tansy lies low on the stones, soaked, the hurt wing down beside her. When the light comes she gets her head up
    hurt(F, (p) => { const t = S.now, wake = ease(t, 6.15, 6.45), b = 0.012 * Math.sin(t * 2.6), shiver = 0.03 * Math.exp(-(((t - 5.75) / 0.2) ** 2)) * Math.sin(t * 60);
      p.pitch += -0.42 + 0.16 * wake + b; p.roll += 0.10; p.lift += -0.045 + 0.010 * wake; p.headUp += -0.030 + 0.034 * wake; p.headFwd += 0.016 - 0.006 * wake; p.tuck = 1; F.motion.out.ruffle = 0.06; F.motion.out.puff = 0.10 + 0.10 * wake;
      p.open[0] = 0.30 + b + shiver; p.flap[0] = p.wrist[0] = p.twist[0] = p.sweep[0] = p.bend[0] = 0; p.open[1] = 0.05; p.tailSpread = 0.2; }, (rig) => droop(rig, { down: 14, out: 30, roll: 26 }));
    const W = S.glow = new THREE.SpotLight(new THREE.Color(1, 0.56, 0.24), 0, 0, 0.20, 1, 2); W.position.set(BIRD[0] + 1.15, height(...BIRD) + 0.85, BIRD[1] + 0.35); W.target.position.set(BIRD[0], height(...BIRD) + 0.05, BIRD[1]); W.castShadow = true; W.shadow.mapSize.set(2048, 2048); W.shadow.camera.near = 0.3; W.shadow.camera.far = 3; W.shadow.normalBias = 0.002; W.shadow.radius = 4; g.add(W, W.target);
    F.params.aoRadius = 0.25;
  },
  /** Grey morning: even mist over everything behind this distance, thinner overhead. */
  veil(z, c, a) { const w = -z * 1.4, m = new THREE.Mesh(new THREE.PlaneGeometry(w, -z * 0.7), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uC: { value: new THREE.Color(...c) }, uA: { value: a } }, vertexShader: 'varying vec2 v; void main() { v = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: `${NOISE_GLSL} varying vec2 v; uniform vec3 uC; uniform float uA; void main() { float e = (v.y - .5) * .7, n = fbm(vec2(v.x * 9., v.y * 22.) + uA * 40., 4); gl_FragColor = vec4(uC, clamp(uA * mix(1.12, .80, smoothstep(0., .17, e)) + (n - .5) * .22 + (hash12(gl_FragCoord.xy) - .5) / 200., 0., 1.)); }` })); m.position.set(0, 0.4, z); m.renderOrder = 6; m.frustumCulled = false; m.userData.u = { uT: { value: 0 } }; return m; },
  /** The skin of the water near the shore: it mirrors the mist, not the clear sky above it. */
  pewter(c) { const m = new THREE.Mesh(new THREE.PlaneGeometry(900, 460).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: -60, uniforms: { uC: { value: new THREE.Color(...c) }, uT: { value: 0 } }, vertexShader: 'varying vec3 p; void main() { p = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: `${NOISE_GLSL} varying vec3 p; uniform vec3 uC; uniform float uT; void main() { float d = 236. - p.z, far = smoothstep(20., 380., d), n = fbm(vec2(p.x * .05, p.z * .35) + uT * .01, 3), f = fbm(vec2(p.x * .6, p.z * 2.6) - uT * .02, 3); vec3 c = uC * (mix(.70, 1.02, far) + (n - .5) * .34 + (f - .5) * .16 * (1. - far)) + (hash12(gl_FragCoord.xy) - .5) / 300.; gl_FragColor = vec4(c, 1.); }` })); m.position.set(0, 0.012, -224); m.renderOrder = 5.5; m.frustumCulled = false; m.userData.u = m.material.uniforms; return m; },
  /** What the sea threw up. */
  dress(F, g) {
    const M = F.g.materials, on = (o, x, z, up = 0, r = [0, 0, 0]) => { o.position.set(x, height(x, z) + up, z); o.rotation.set(...r.map((v) => v * D)); o.castShadow = o.receiveShadow = true; g.add(o); return o; };
    const plank = (l, w, h, x, z, up, r) => { const b = new THREE.BoxGeometry(l, h, w, 24, 1, 3), p = b.attributes.position; for (let i = 0; i < p.count; i++) if (Math.abs(p.getX(i)) > l / 2 - 1e-3) p.setX(i, p.getX(i) - Math.sign(p.getX(i)) * 0.09 * hash(p.getZ(i) * 91 + p.getX(i))); b.computeVertexNormals(); return on(new THREE.Mesh(b, M.get('timber')), x, z, up, r); };
    plank(1.9, 0.19, 0.045, 2.35, -7.9, 0.09, [4, 28, 5]); plank(1.2, 0.15, 0.04, -1.75, -6.6, 0.05, [-5, -24, -3]); plank(2.6, 0.22, 0.06, 3.6, -13, 0.12, [3, -38, 4]); plank(0.9, 0.12, 0.035, 0.55, -5.5, 0.035, [6, 62, 2]);
    const rope = (pts, r) => { const c = new THREE.CatmullRomCurve3(pts.map(([x, z, y = 0]) => new V(x, height(x, z) + 0.022 + y, z))), t = new THREE.TubeGeometry(c, 200, r, 10), uv = t.attributes.uv, L = c.getLength(); for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * L, uv.getY(i) * Math.max(1, Math.round(2 * Math.PI * r / 0.03)) * 0.03); const m = new THREE.Mesh(t, M.get('rope')); m.castShadow = m.receiveShadow = true; g.add(m); };
    rope([[-1.5, -5.4], [-1.2, -5.15, 0.02], [-1.32, -4.85], [-1.62, -5.0, 0.03], [-1.5, -5.32, 0.03], [-1.15, -5.3], [-0.95, -4.95], [-0.7, -4.85, 0.01], [-0.35, -5.1], [0.1, -5.0]], 0.0125); rope([[1.8, -7.2], [2.2, -7.5, 0.1], [2.7, -7.6, 0.02], [3.2, -8.3], [3.0, -9.1]], 0.014);
    const cork = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.17, 0.095, 0.05), roughness: 0.75 }); for (const [x, z, a] of [[-0.42, -4.75, 30], [0.22, -4.55, 100], [1.35, -5.9, 60], [-1.4, -5.75, 10], [2.0, -8.6, 140]]) { const c = new THREE.CylinderGeometry(0.042, 0.042, 0.05, 24, 1); on(new THREE.Mesh(c, cork), x, z, 0.035, [78, a, 12]); }
    const glass = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(0.10, 0.23, 0.19), roughness: 0.07, metalness: 0, transparent: true, opacity: 0.62, envMapIntensity: 1.5 }); for (const [x, z, r] of [[-1.28, -4.98, 0.075], [1.72, -6.5, 0.065], [3.1, -10.6, 0.09]]) { on(new THREE.Mesh(new THREE.SphereGeometry(r, 48, 32), glass), x, z, r * 0.72); const seal = on(new THREE.Mesh(new THREE.SphereGeometry(r * 0.22, 20, 12).scale(1, 0.4, 1), glass), x, z, r * 1.70); g.children.at(-2).renderOrder = 7; seal.renderOrder = 8; }                                       // after mist and veils, or the bare sunrise behind them shows in the glass
  },
  start(F) { this.oda.reset(); this.frame(F, 0, 0, 0); },
  frame(F, t, dt) {
    this.now = t; const S = this, oda = S.oda, v = 0.80, t1 = 4.7, t2 = 5.7;                // even pace until t1, at rest at t2
    const s = STOP - (t < t1 ? v * (t1 - t) + v * (t2 - t1) / 2 : t < t2 ? v * (t2 - t) ** 2 / (2 * (t2 - t1)) : 0);
    oda.walk(S.path, s, { step: STEP, stop: STOP, close: ease(t, t2 - 0.05, t2 + 0.6) });
    const see = ease(t, 4.3, 5.0), down = ease(t, 6.7, 10.2); oda.look(S.on(...BIRD, 0.05), see); oda.pose.headPitch = -20; oda.pose.stoop = 0.10 * ease(t, 5.0, 6.2) + 0.75 * down; oda.pose.crouch = 0.25 * down; oda.pose.twist = -8 * see; oda.lantern.raise = 0.12 + 0.22 * ease(t, 5.0, 6.6);
    oda.update(dt); for (const m of S.mist) m.userData.u.uT.value = t;
    // Tansy: small and still. A breath, a shiver; then the light reaches her
    F.ball.copy(S.on(...BIRD, 0.4655 / F.M + 0.012)); F.body(AZ + OFF + 236); F.gaze(...(t < 6.2 ? [AZ + OFF + 254, -20, 12] : t < 7.5 ? [AZ + OFF + 262, 10, 2] : [AZ + OFF + 272, 15, -9])); F.lean = S.dir(0, 1, 0.05).normalize(); F.motion.blinkNext = 9; F.once(7.9, () => F.blink());
    S.glow.intensity = 4.8 * ease(t, 4.9, 6.6) * (1 + 0.05 * Math.sin(t * 11.3) + 0.04 * Math.sin(t * 17.9 + 1));
    // the lens comes forward and sinks: for the first half of the shot she lies below the picture
    const k = t / 9, sink = ease(t, 1.5, 7.6), look = ease(t, 4.9, 6.5), h0 = height(0, 0), from = S.at(0.10 - 0.08 * k, h0 + lerp(0.34, 0.135, sink), 0.25 - 1.25 * k), to = S.at(0.17, h0 + lerp(1.02, 0.47, sink), -12); F.scene.environmentIntensity = 1.5;
    F.look(from, to, { fov: lerp(18, 21.5, sink), hand: 0.10, blur: 0.9, focus: lerp(oda.point('chest').distanceTo(from), S.on(...BIRD, 0.06).distanceTo(from), look), seed: 4 });
  },
};
void wander;
