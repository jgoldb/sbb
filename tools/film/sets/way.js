// What the shots of Act V share: the Standing Storm seen whole, ground heights under any world, walking geese, a harbour bell, and the sea's memory of a stage.
import * as THREE from 'three';
import { NOISE_GLSL } from '/src/render/world/sky.js';
import { reflections } from '/src/render/world/gpu.js';
import { Geo, beam, tube, turned } from '/src/render/stage/geo.js';
import { followSun } from '/src/render/post/shadows.js';

const D = Math.PI / 180, V = (value) => ({ value });
export const bearing = (az, d, y = 0) => new THREE.Vector3(Math.sin(az * D) * d, y, -Math.cos(az * D) * d);
export const dice = (a) => { const f = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; f.range = (p, q) => p + (q - p) * f(); return f; };
const breathe = () => new Promise((r) => setTimeout(r));

/** Runs f with the renderer's state put back afterwards. */
function aside(r, f) {
  const rt = r.getRenderTarget(), ac = r.autoClear, sm = r.shadowMap.autoUpdate, c = r.getClearColor(new THREE.Color()), a = r.getClearAlpha(); r.autoClear = false; r.shadowMap.autoUpdate = false;
  try { return f(); } finally { r.setRenderTarget(rt); r.autoClear = ac; r.shadowMap.autoUpdate = sm; r.setClearColor(c, a); }
}
const FULL = 'out vec2 vUv; void main() { vUv = position.xy * .5 + .5; gl_Position = vec4(position.xy, 1., 1.); }';
const tri = () => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)); return g; };

// ---------------------------------------------------------------- the storm

// Everything in kilometres. One spiral of cloud, two arms wide, each turn of it higher than the last towards the middle, stopped while it was turning.
// It is painted once, slowly, into a picture laid out by bearing and height, and then hung behind the scene. Nothing in it moves, so nobody can tell.
const STORM = /* glsl */`
precision highp float; precision highp int; precision highp sampler3D;
layout(location = 0) out highp vec4 o; in vec2 vUv;
${NOISE_GLSL}
uniform sampler3D tVol; uniform vec4 uWindow; uniform vec3 uEye, uMoon, uMoonE, uDawn, uDawnE, uZen; uniform vec2 uMid, uSize; uniform float uPass, uTurn; uniform vec3 uBolts[60]; uniform int uBoltN; uniform vec4 uGlow[8];
#define PI 3.14159265
const float TW = 9.5;                       // how tightly it is wound
vec4 vol(vec3 p, float lod) { return textureLod(tVol, p, lod); }
float gRise, gLip;
/** Positive inside. y up from the sea of cloud. */
float field(vec3 p, float px, int fine) {
  vec2 q = p.xz - uMid; float r0 = length(q) + 1e-3, r = r0 * (1. - .045 * min(p.y, 5.)), th = atan(q.x, -q.y), lr = log(max(r, .2));
  float a0 = th + 2.2 * lr; vec3 u = vec3(r * cos(a0), p.y, r * sin(a0));      // noise is drawn out along the turn
  vec4 A = vol(u / 7.0 + .13, log2(max(px * 13.0, 1.))), B = vol(vec3(p.x, p.y * 1.15, p.z) / 1.7, log2(max(px * 56., 1.)));
  // streaks that run round with it, climbing a little: what the wind combed before it stopped
  vec4 K = vol(vec3(th / (2. * PI) * 3., (p.y * 1.25 + r * .55) / 1.35 + th / (2. * PI), r / 2.6), log2(max(px * 60., 1.)));
  float G = vol(u / 19. + .4, 0.).a, ph = (2. * th + TW * lr) / (2. * PI) + uTurn + (A.a - .5) * .42 + .05 * p.y, s = fract(ph);
  // a turn: a long slope up to the lip, then a cliff
  float lip = .74, up = pow(s / lip, 1.25), prof = s < lip ? up : 1. - smoothstep(lip, 1., s);
  float env = .05 + 4.7 * exp(-pow(r / 3.3, 1.0)), eye = smoothstep(.2, 1.3, r), amp = (.60 * (1. - smoothstep(8., 15., r)) + 1.05 * exp(-r / 4.)) * (.35 + 1.3 * G);
  float outer = 1. - smoothstep(9.5, 17., r);
  float H = (env * mix(.35, 1., eye) + amp * (prof - .5) * eye) * mix(.35, 1., outer) + .15 + (G - .5) * 1.1 * smoothstep(5., 11., r);
  gRise = clamp(p.y / max(H, .1), 0., 1.); gLip = prof;
  float d = (A.r - .5) * .34 + (A.g - .45) * .22, on = smoothstep(.15, .75, B.r), comb = (K.r - .5) * .50 + (K.g - .45) * .30 + (K.b - .4) * .12;
  d += comb * mix(.55, 1., smoothstep(.3, 2., H)) + (B.r - .45) * .20 + on * (B.g - .4) * .13;
  if (fine > 0) { vec4 C = vol(p.zxy / .55 + .3, log2(max(px * 175., 1.))); d += ((C.r - .45) * .085 + (C.g - .4) * .05 + (C.b - .4) * .025) * mix(.5, 1., on); }
  float size = mix(.5, 1., smoothstep(.0, 1.6, H)) * (1. - .45 * smoothstep(6., 14., r));
  return (H - p.y) * .7 + d * size;
}
float hg(float c, float g) { return (1. - g * g) / (4. * PI * pow(1. + g * g - 2. * g * c, 1.5)); }
float phase(float c, float tau) { float a = 1., b = 1., g = 1., s = 0.; for (int i = 0; i < 6; i++) { s += a * mix(hg(c, .80 * g), hg(c, -.25 * g), .35) * exp(-tau * b); a *= .56; b *= .42; g *= .55; } return s; }
vec3 sky(vec3 d) {
  float up = max(d.y, 0.), side = dot(normalize(d.xz), normalize(uDawn.xz));
  vec3 c = mix(uZen * 2.0, uZen * .45, pow(up, .45));
  float low = exp(-up * 13.), glow = pow(max(side * .5 + .5, 0.), 9.);
  c += uDawnE * (low * glow * .035 + exp(-up * 34.) * pow(glow, 2.5) * .16) + vec3(.07, .15, .26) * .17 * exp(-up * 5.) * (.2 + .8 * glow);
  // stars, thinning towards the light
  vec3 g = d * 210.; vec3 i = floor(g), h = hash33(i), f = g - i - .2 - .6 * h; float st = step(.985, hash13(i + 91.)) * exp(-dot(f, f) * 26.) * pow(hash13(i + 7.), 3.);
  c += vec3(.85, .92, 1.) * st * 3.2 * smoothstep(.10, .38, up) * (1. - .75 * glow);
  // the moon has a small halo but no rays
  float m = acos(clamp(dot(d, uMoon), -1., 1.)) / .0112; float face = 1. - smoothstep(.96, 1.03, m); c = mix(c, vec3(1., .97, .9) * 1.9 * (.72 + .28 * fbm(d * 260., 4)), face); c += vec3(.55, .65, .85) * (.055 * exp(-m * .10) + .10 * exp(-m * .55));
  return c;
}
float seg(vec3 p, vec3 a, vec3 b, out float k) { vec3 q = b - a; k = clamp(dot(p - a, q) / dot(q, q), 0., 1.); return length(p - a - q * k); }
void main() {
  vec2 jit = hash33(vec3(gl_FragCoord.xy, uPass)).xy, uv = (gl_FragCoord.xy + jit - .5) / uSize; vec3 J = hash33(vec3(gl_FragCoord.yx + 500., uPass + 77.));
  float az = mix(uWindow.x, uWindow.y, uv.x), el = mix(uWindow.z, uWindow.w, uv.y); vec3 d = vec3(sin(az) * cos(el), sin(el), -cos(az) * cos(el));
  float pxk = (uWindow.y - uWindow.x) / uSize.x; vec3 bg = sky(d), C = vec3(0.); float T = 1., t = .25, dist = 0., before = -1., tb = t, mu = dot(d, uMoon), md = dot(d, uDawn), TT = 1.;
  const float SIG = 34.;
  for (int i = 0; i < 260; i++) {
    vec3 p = uEye + d * t; if (t > 60. || (d.y > 0. && p.y > 8.) || T < .01) break;
    float px = t * pxk, F = field(p, px, 1);
    if (F <= 0.) { before = F; tb = t; t += clamp(-F * .55, .008 + t * .0022, 1.6) * (.85 + .3 * J.x); continue; }
    if (before < 0.) { t = mix(tb, t, before / (before - F)); before = 0.; }
    float ds = .012 + t * .0022; p = uEye + d * (t + ds * J.y); F = field(p, px, 1); if (F <= 0.) { t += ds; continue; }
    float rise = gRise, lipK = gLip, den = SIG * smoothstep(0., .05 + px * 2., F);
    float tau = 0., tau2 = 0., l = 0., dl = .035 + px; for (int j = 0; j < 7; j++) { float G = field(p + uMoon * (l + dl * (.3 + .5 * J.z)), max(px, dl * .4), j < 3 ? 1 : 0); tau += SIG * smoothstep(0., .06 + dl * .5, G) * dl; l += dl; dl *= 1.95; }
    l = 0.; dl = .05 + px; for (int j = 0; j < 6; j++) { float G = field(p + uDawn * (l + dl * (.3 + .5 * J.x)), max(px, dl * .4), j < 2 ? 1 : 0); tau2 += SIG * smoothstep(0., .06 + dl * .5, G) * dl; l += dl; dl *= 2.1; }
    float powder = 1. - exp(-(tau + F * SIG * .5) * 1.2 - .35), powder2 = 1. - exp(-(tau2 + F * SIG * .5) * 1.2 - .45);
    vec3 S = uMoonE * phase(mu, tau) * mix(powder, 1., smoothstep(-.2, .7, mu)) + uDawnE * phase(md, tau2) * mix(powder2, 1., smoothstep(-.2, .7, md));
    float open = exp(-F * 5.) * mix(.18, 1., rise * rise); S += uZen * mix(.10, 1.15, open);
    for (int j = 0; j < 8; j++) { vec3 g = p - uGlow[j].xyz; float q = dot(g, g); S += vec3(1., .56, .27) * uGlow[j].w * exp(-F * 4.) / (.03 + q * 3.0 + q * q * 9.); }
    float st = exp(-den * ds), w = T * (1. - st); C += w * S * exp(-t / 110.) + w * (1. - exp(-t / 110.)) * sky(normalize(vec3(d.x, max(d.y, .012), d.z))) * .9; T *= st; t += ds;
  }
  C += T * bg;
  // the bolts themselves, as far as cloud lets them be seen: painted with the depth of the first cloud in the way
  if (uBoltN > 0) { float best = 1e9; for (int i = 0; i < uBoltN; i++) { vec3 a = uBolts[i * 2] - uEye, b = uBolts[i * 2 + 1] - uEye; if (dot(a, a) < 1e-4) continue;
      // closest approach of the ray to the segment
      vec3 v = b - a; float A2 = dot(v, v), B1 = dot(v, d), Cc = dot(v, a), Dd = dot(d, a), den = max(A2 - B1 * B1, 1e-6), k = clamp((B1 * Dd - Cc) / den, 0., 1.); vec3 q = a + v * k; float s = dot(q, d), e = length(q - d * s), w = s * pxk; 
      // is there cloud before it?
      best = min(best, e / (w * 1.1)); if (e < w * 14.) { float Tb = 1., u = .3; for (int j = 0; j < 60; j++) { if (u > s - .05) break; float F = field(uEye + d * u, u * pxk, 0); if (F > 0.) { Tb *= exp(-F * 9.); if (Tb < .02) break; } u += clamp(-F * .6, .05, 1.2); } C += vec3(1., .82, .60) * Tb * (26. * exp(-pow(e / (w * 1.15), 2.)) + 1.6 * exp(-e / (w * 3.2))); }
  } }
  o = vec4(min(C, vec3(60.)), 1.);
}`;

const HANG_V = 'out vec3 vD; void main() { gl_Position = vec4(position.xy, 1., 1.); vec4 v = inverse(projectionMatrix) * vec4(position.xy, 1., 1.); vD = transpose(mat3(viewMatrix)) * (v.xyz / v.w); }';
const HANG_F = /* glsl */`layout(location = 0) out highp vec4 o; in vec3 vD; uniform sampler2D tMap; uniform vec4 uWindow; uniform float uGain, uSeed; float n(vec2 p) { return fract(52.9829189 * fract(dot(p + uSeed * 5.588238, vec2(.06711056, .00583715)))); }
void main() { vec3 d = normalize(vD); float mid = (uWindow.x + uWindow.y) * .5, az = atan(d.x, -d.z) - mid; az -= 6.2831853 * floor(az / 6.2831853 + .5); vec2 uv = vec2((az + mid - uWindow.x) / (uWindow.y - uWindow.x), (asin(clamp(d.y, -1., 1.)) - uWindow.z) / (uWindow.w - uWindow.z)); o = vec4(textureLod(tMap, clamp(uv, .001, .999), 0.).rgb * uGain * (1. + .024 * (n(gl_FragCoord.xy) - .5)), 1.); }`;

/** Paints the storm and hangs it where the sky was. az: bearing of its middle, dist and height of the eye in km, window in degrees [az from, az to, el from, el to], size of the picture, passes. */
export async function hangStorm(F, { az = 30, dist = 11, high = 2.7, window: win = [-60, 60, -40, 40], size = [3000, 2000], passes = 6, turn = 0, moon = null, moonE = 3, dawnAz = 45, dawnEl = 2, dawnE = [4, 1.9, 0.8], zenith = [0.03, 0.055, 0.12], glows = [], bolts = [] } = {}) {
  const r = F.renderer, vol = F.world.parts.peaks.children[0].material.uniforms.tVol.value, out = new THREE.WebGLRenderTarget(size[0], size[1], { type: THREE.FloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
  r.extensions.get('EXT_color_buffer_float'); r.extensions.get('EXT_float_blend'); r.extensions.get('OES_texture_float_linear');
  const mid = bearing(az, dist), segs = Array.from({ length: 60 }, () => new THREE.Vector3()), gl = Array.from({ length: 8 }, () => new THREE.Vector4());
  // glows and bolts are given from the middle of the storm: [bearing, distance, height, power]
  glows.slice(0, 8).forEach(([a, d, y, w], i) => { const p = bearing(a, d, y); gl[i].set(p.x + mid.x, p.y, p.z + mid.z, w); });
  let n = 0; bolts.forEach(([A, B, seed, rough = 0.22, forks = 2]) => {
    const rnd = dice(seed), pt = ([a, d, y]) => bearing(a, d, y).add(mid), jag = (a, b, m, k) => { let p = [a, b], w = a.distanceTo(b) * k; for (let i = 0; i < m; i++) { const q = [p[0]]; for (let j = 1; j < p.length; j++) q.push(p[j - 1].clone().lerp(p[j], 0.5).add(new THREE.Vector3(rnd() - 0.5, (rnd() - 0.5) * 0.5, rnd() - 0.5).multiplyScalar(w)), p[j]); p = q; w *= 0.52; } return p; };
    const lay = (p) => { for (let i = 1; i < p.length && n < 30; i++, n++) { segs[n * 2].copy(p[i - 1]); segs[n * 2 + 1].copy(p[i]); } };
    const main = jag(pt(A), pt(B), 4, rough); lay(main); for (let i = 0; i < forks; i++) { const s = main[3 + Math.floor(rnd() * 8)], l = pt(A).distanceTo(pt(B)) * 0.3; lay(jag(s, s.clone().add(new THREE.Vector3((rnd() - 0.5) * 1.6 * l, -l * 0.6, (rnd() - 0.5) * 1.6 * l)), 2, 0.3)); }
  });
  const W = new THREE.Vector4(...win.map((x) => x * D)), moonD = (moon ?? F.world.rig.sky.sunDir).clone().normalize();
  const m = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: FULL, fragmentShader: STORM, depthTest: false, depthWrite: false, toneMapped: false, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor,
    uniforms: { tVol: V(vol), uWindow: V(W), uEye: V(new THREE.Vector3(0, high, 0)), uMoon: V(moonD), uMoonE: V(new THREE.Vector3(0.80, 0.92, 1.1).multiplyScalar(moonE)), uDawn: V(bearing(dawnAz, 1, Math.tan(dawnEl * D)).normalize()), uDawnE: V(new THREE.Vector3(...dawnE)), uZen: V(new THREE.Vector3(...zenith)), uMid: V(new THREE.Vector2(mid.x, mid.z)), uSize: V(new THREE.Vector2(...size)), uPass: V(0), uTurn: V(turn), uBolts: V(segs), uBoltN: V(n), uGlow: V(gl) } });
  const scene = new THREE.Scene(), quad = new THREE.Mesh(tri(), m), cam = new THREE.Camera(); quad.frustumCulled = false; scene.add(quad); await r.compileAsync(scene, cam);
  aside(r, () => { r.setRenderTarget(out); r.setClearColor(0, 0); r.clear(true, false, false); });
  const nx = 6, ny = 5, g = r.getContext(); out.scissorTest = true;
  for (let k = 0; k < passes; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const x = Math.floor(size[0] * i / nx), y = Math.floor(size[1] * j / ny); out.scissor.set(x, y, Math.floor(size[0] * (i + 1) / nx) - x, Math.floor(size[1] * (j + 1) / ny) - y); m.uniforms.uPass.value = k;
    aside(r, () => { r.setRenderTarget(out); r.render(scene, cam); }); g.finish(); if (i === nx - 1) await breathe();
  }
  out.scissorTest = false; m.dispose();
  const hm = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: HANG_V, fragmentShader: HANG_F, depthTest: false, depthWrite: false, toneMapped: false, uniforms: { tMap: V(out.texture), uWindow: V(W), uGain: V(1 / passes), uSeed: V(0) } });
  const mesh = new THREE.Mesh(quad.geometry, hm); mesh.name = 'hung-storm'; mesh.onBeforeRender = () => { hm.uniforms.uSeed.value = (hm.uniforms.uSeed.value + 1) % 61; }; mesh.frustumCulled = false; mesh.renderOrder = -999.5; F.scene.add(mesh);
  F.world.rig.sky.mesh.visible = false; for (const k of ['deck', 'peaks', 'bolt', 'wreck', 'rain']) F.world.parts[k].visible = false;
  return { mesh, target: out, mid };
}

/** Moves the key light of a world: dir points to the light. Also tells the ready-made wreckage of the storm. */
export function keyLight(F, dir, color, intensity) {
  const w = F.world, old = w.update.bind(w), sun = w.sun, d = dir.clone().normalize(); sun.color.set(...color); sun.shadow.normalBias = 0.07; sun.shadow.bias = -0.0006;
  w.update = (...a) => { old(...a); followSun(sun, a[3], d, 130); sun.intensity = intensity; sun.updateMatrixWorld(); };
}
/** Reflections and light from all sides, taken from whatever is hung behind the scene (which must reach all the way round). */
export async function skyLight(F, mesh, { size = 256, intensity = 1 } = {}) {
  const pm = await reflections(F.renderer), s = new THREE.Scene(), at = mesh.parent; s.add(mesh); const env = aside(F.renderer, () => { F.renderer.autoClear = true; return pm.fromScene(s, 0, 0.1, 100, { size }); }); at?.add(mesh);
  const cube = new THREE.WebGLCubeRenderTarget(128, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); s.add(mesh); aside(F.renderer, () => { F.renderer.autoClear = true; new THREE.CubeCamera(0.1, 100, cube).update(F.renderer, s); }); at?.add(mesh);
  F.scene.environment = env.texture; F.scene.environmentIntensity = intensity; F.wayCube = cube.texture; return env;
}

/** Wreckage of the storm from the game's own moulds, laid out by hand: rows of it, standing in the air. kind 0 slate, 1 plank, 2 stone, 3 mast, 4 ship's rib. */
export function wreckage(F, { sunDir, sunColor }) {
  const w = F.world.parts.wreck, im = []; let harbour, piano; w.traverse((o) => { if (o.isInstancedMesh) im.push(o); if (o.name === 'harbour') harbour = o; if (o.name === 'piano') piano = o; });
  const one = (v, type) => { const t = new THREE.DataTexture(new Float32Array(v), 1, 1, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; return t; }, clear = one([0, 0, 0, 1]), far = one([1e5, 2e5, 0, 0]);
  const mat = (m) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: m.vertexShader, fragmentShader: m.fragmentShader, side: THREE.DoubleSide, defines: { ...m.defines }, uniforms: { ...m.uniforms, tDeck: V(clear), tDeckDist: V(far), uSunDir: V(sunDir.clone().normalize()), uSunColor: V(new THREE.Vector3(...sunColor)), uBoltE: V(new THREE.Vector3()), uHazeBeta: V(new THREE.Vector3(6e-4, 6e-4, 7e-4)), ...(F.wayCube ? { uSkyCube: V(F.wayCube), uHaze: V(F.wayCube), uSkyLod: V(4.5) } : {}) } });
  const M = mat(im[0].material), root = new THREE.Group(); F.scene.add(root);
  return { root, harbour, piano,
    /** items: [x, y, z, rx, ry, rz, scale] */
    row(kind, items) { const g = im[kind].geometry, o = new THREE.InstancedMesh(g, M, items.length), m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3(); items.forEach((a, i) => o.setMatrixAt(i, m.compose(p.set(a[0], a[1], a[2]), q.setFromEuler(e.set(a[3], a[4], a[5], 'YXZ')), s.setScalar(a[6])))); o.frustumCulled = false; root.add(o); return o; },
    /** The piece of harbour, with its light and its pier. */
    quay(which, pos, rot, scale) { const src = which === 'piano' ? piano : harbour, d = { ...src.material.defines }; delete d.SHADOW; const m = mat(src.material); m.defines = d; const o = new THREE.Mesh(src.geometry, m); o.position.set(...pos); o.rotation.set(...rot); o.scale.setScalar(scale); o.frustumCulled = false; root.add(o); return o; },
  };
}

// ---------------------------------------------------------------- rock

const wrap3 = (h) => { const x = Math.sin(h) * 43758.5453; return x - Math.floor(x); }, h3 = (x, y, z) => wrap3(x * 127.1 + y * 311.7 + z * 74.7 + 19.19), fd = (t) => t * t * t * (t * (t * 6 - 15) + 10);
export const vnoise = (x, y, z = 0) => { const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), u = fd(x - i), v = fd(y - j), w = fd(z - k), m = (a, b, t) => a + (b - a) * t; return m(m(m(h3(i, j, k), h3(i + 1, j, k), u), m(h3(i, j + 1, k), h3(i + 1, j + 1, k), u), v), m(m(h3(i, j, k + 1), h3(i + 1, j, k + 1), u), m(h3(i, j + 1, k + 1), h3(i + 1, j + 1, k + 1), u), v), w); };
export const fnoise = (x, y, z = 0, n = 4) => { let a = 0.5, s = 0, w = 0; for (let i = 0; i < n; i++) { s += a * vnoise(x, y, z); w += a; x = x * 2.03 + 7.1; y = y * 2.03 + 3.3; z = z * 2.03 + 1.7; a *= 0.5; } return s / w; };

/** Bare rock as weather leaves it. top(x, z) -> height; the mesh covers [x0, z0, x1, z1] in cells of `cell`; skip(x, z) leaves cells out. Colours are linear. snow: 0..1. */
export function rockMesh(top, [x0, z0, x1, z1], cell, { dark = [.030, .031, .035], light = [.105, .10, .098], snow = 0, beds = 0, rough = .92, jag = .5, name = 'rock' } = {}) {
  const nx = Math.round((x1 - x0) / cell), nz = Math.round((z1 - z0) / cell), P = new Float32Array((nx + 1) * (nz + 1) * 3), I = [];
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) { const k = (j * (nx + 1) + i) * 3, x = x0 + (x1 - x0) * i / nx, z = z0 + (z1 - z0) * j / nz; P[k] = x; P[k + 1] = top(x, z); P[k + 2] = z; if (i && j) { const a = k / 3, b = a - 1, c = a - nx - 2, d = a - nx - 1; I.push(c, b, a, c, a, d); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals();
  const m = rockMaterial({ dark, light, snow, beds, rough, jag }), o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; o.name = name; return o;
}
export function rockMaterial({ dark, light, snow = 0, beds = 0, rough = .92, jag = .5, scale = 1 }) {
  const m = new THREE.MeshStandardMaterial({ roughness: rough, side: THREE.DoubleSide });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uDark: V(new THREE.Vector3(...dark)), uLight: V(new THREE.Vector3(...light)), uSnow: V(snow), uBeds: V(beds), uJag: V(jag), uScale: V(scale) });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRock, vRockN;').replace('#include <begin_vertex>', '#include <begin_vertex>\n#ifdef USE_INSTANCING\nvRock = (modelMatrix * instanceMatrix * vec4(position, 1.)).xyz; vRockN = mat3(modelMatrix) * mat3(instanceMatrix) * normal;\n#else\nvRock = (modelMatrix * vec4(position, 1.)).xyz; vRockN = mat3(modelMatrix) * normal;\n#endif');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vRock, vRockN; uniform vec3 uDark, uLight; uniform float uSnow, uBeds, uJag, uScale;
      ${NOISE_GLSL}
      float rockH(vec3 p) { float r = ridged(p * .55, 4) * .5 + ridged(p * vec3(1.9, 2.6, 1.9) + 9., 4) * .28; return r + fbm(p * 7., 3) * .12 + fbm(p * 21., 2) * .05; }`)
      .replace('#include <color_fragment>', `vec3 rp = vRock * uScale; float rh = rockH(rp); vec3 gN = normalize(vRockN);
        float tone = smoothstep(.28, .78, rh * .62 + fbm(rp * .35 + 4., 4) * .5); vec3 rc = mix(uDark, uLight, tone); if (uBeds > 0.) { float b = fbm(vec3(rp.y * uBeds + .4 * fbm(rp * .3, 3), rp.xz * .02), 3); rc *= mix(.62, 1.35, smoothstep(.35, .65, b)); }
        rc *= mix(.55, 1.1, smoothstep(.25, .6, rh)); float sn = uSnow * smoothstep(.62, .82, gN.y + (rh - .5) * .55 + (fbm(rp * .8 + 30., 3) - .5) * .7); rc = mix(rc, vec3(.66, .70, .76), sn); diffuseColor.rgb = rc;`)
      .replace('#include <normal_fragment_maps>', `{ float e = max(.015, length(vViewPosition) * .0011) * uScale; vec3 gr = vec3(rockH(rp + vec3(e, 0., 0.)), rockH(rp + vec3(0., e, 0.)), rockH(rp + vec3(0., 0., e))) - rh; gr *= uJag * (1. - .7 * sn) * uScale / e;
        vec3 nw = normalize(gN - (gr - dot(gr, gN) * gN)); normal = normalize((viewMatrix * vec4(nw, 0.)).xyz) * faceDirection; }`);
  };
  m.customProgramCacheKey = () => 'way-rock'; return m;
}

/** A light in the eye: the bird's bare parts (eyes, bill, feet) reflect a soft bright patch of sky in direction dir, and nothing else does. */
export async function catchLight(F, dir, { power = 26, size = 0.2, sky = [.05, .07, .11] } = {}) {
  const pm = await reflections(F.renderer), s = new THREE.Scene(), box = new THREE.Mesh(new THREE.SphereGeometry(8, 24, 16), new THREE.MeshBasicMaterial({ side: THREE.BackSide })), card = new THREE.Mesh(new THREE.CircleGeometry(4 * size, 32), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  box.material.color.setRGB(...sky); card.material.color.setRGB(power, power * .93, power * .84); card.position.copy(dir).setLength(4); card.lookAt(0, 0, 0); s.add(box, card);
  const env = aside(F.renderer, () => { F.renderer.autoClear = true; return pm.fromScene(s, 0, 0.1, 100, { size: 256 }); }); let n = 0;
  F.scene.traverse((o) => { if (o.name === 'parts' && o.isMesh) { o.material.envMap = env.texture; o.material.envMapIntensity = 1; o.material.needsUpdate = true; n++; } }); return n;
}

// ---------------------------------------------------------------- the sea and what stands over it

/** Lets things of ours be seen in the mirror sea. add(object) puts a twin of it into the mirror picture; ring(i, x, z, radius, height) sets the rings on the water. */
export function seaMirror(F, { light = 1 } = {}) {
  const w = F.world, r = F.renderer, sea = F.scene.getObjectByName('sea') ?? w.root.children.find((o) => o.name === 'sea'); let scene = null;
  { const old = r.render; r.render = function (s, c) { if (r.getRenderTarget() === w.mirror) scene = s; return old.call(r, s, c); }; F.camera.updateMatrixWorld(); w.update(0, F.g.clock ?? 0, F.camera, F.ball); r.render = old; }
  if (!scene) throw new Error('no mirror scene');
  const sun = new THREE.DirectionalLight(w.sun.color, w.sun.intensity * light), sky = new THREE.HemisphereLight(0x9fb4c8, 0x54606a, 1); scene.add(sun, sun.target, sky); scene.environment = F.scene.environment; scene.environmentIntensity = F.scene.environmentIntensity;
  const twins = [], rings = Array.from({ length: 6 }, () => new THREE.Vector4(0, 0, 0, 0)), uRing = sea.material.uniforms.uRing, old = w.update.bind(w), later = [];
  const sync = () => { sun.position.copy(w.sun.position); sun.target.position.copy(w.sun.target.position); sun.updateMatrixWorld(); sun.target.updateMatrixWorld(); for (const [a, b] of twins) { a.updateWorldMatrix(true, false); b.matrix.copy(a.matrixWorld); b.matrixAutoUpdate = false; b.updateMatrixWorld(true); b.visible = a.visible; } };
  w.update = (...a) => { sync(); old(...a); uRing.value.forEach((v, i) => v.copy(rings[i])); for (const f of later) f(...a); };
  return { scene, sea, rings, later, add(o, twin = null) { const t = twin ?? o.clone(true); twins.push([o, t]); scene.add(t); return t; }, ring(i, x, z, rad, h) { rings[i].set(x, z, rad, h); } };
}
/** What the float looks like in the water far below: hoops, a green edge, a small dark bird. */
export function floatTwin() {
  const g = new THREE.Group(), hoop = (rx, ry, c) => { const m = new THREE.Mesh(new THREE.TorusGeometry(.5, .022, 8, 48), new THREE.MeshStandardMaterial({ color: c, roughness: .5, metalness: .3 })); m.rotation.set(rx, ry, 0); g.add(m); };
  hoop(0, .4, 0x6a4a22); hoop(1.35, .2, 0x3a2c1c); const b = new THREE.Mesh(new THREE.SphereGeometry(.15, 16, 12), new THREE.MeshStandardMaterial({ color: 0x1d5a78, roughness: .8 })); b.scale.set(.8, 1.5, .8); b.position.y = -.22; g.add(b);
  g.add(new THREE.Mesh(new THREE.SphereGeometry(.5, 24, 16), new THREE.MeshStandardMaterial({ color: 0x86b8a4, transparent: true, opacity: .26, roughness: .1 }))); return g;
}
/** Old wood: grey, silvered on top, black and weedy towards wet ends. Vertex colour carries the tone. */
export function woodMaterial({ grain = 1, wet = -1e9 } = {}) {
  const m = new THREE.MeshStandardMaterial({ roughness: .86, vertexColors: true });
  m.onBeforeCompile = (s) => { Object.assign(s.uniforms, { uGrain: V(grain), uWet: V(wet) });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vP; varying vec2 vW; attribute vec2 uv1w;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = (modelMatrix * vec4(position, 1.)).xyz; vW = uv;').replace('attribute vec2 uv1w;', '');
    if (!/varying vec2 vUv/.test(s.vertexShader)) s.vertexShader = s.vertexShader.replace('vW = uv;', 'vW = uv;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vP; varying vec2 vW; uniform float uGrain, uWet; ${NOISE_GLSL}
      float grainH(vec2 u) { u *= uGrain; float a = fbm(vec3(u.x * 1.1, u.y * 26., u.x * .3), 4), b = ridged(vec3(u.x * .7, u.y * 13., 3.), 3); return a * .6 + b * .5; }`)
      .replace('#include <color_fragment>', '#include <color_fragment>\nfloat gh = grainH(vW); diffuseColor.rgb *= mix(.45, 1.35, smoothstep(.25, .75, gh)); float gw = smoothstep(uWet + 1.6, uWet - .6, vP.y + 1.2 * (fbm(vP * 1.7, 3) - .5)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.035, .045, .022) * (.6 + gh), gw);')
      .replace('#include <normal_fragment_maps>', '{ vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition), a = cross(py, normal), b = cross(normal, px); float det = dot(px, a) * faceDirection, k = .010 * exp(-length(vViewPosition) * .06); vec2 dh = vec2(dFdx(gh), dFdy(gh)) * k; normal = normalize(abs(det) * normal - sign(det) * (dh.x * a + dh.y * b)); }');
  };
  m.customProgramCacheKey = () => 'way-wood'; return m;
}
const EUL = new THREE.Euler(), QU = new THREE.Quaternion(), MA = new THREE.Matrix4(), PO = new THREE.Vector3(), ONE = new THREE.Vector3(1, 1, 1);
/** One timber, l long along x, lying at p with rotation r. */
export function timber(g, p, [l, h, w], r = [0, 0, 0], tone = 1) { g.use(MA.compose(PO.set(...p), QU.setFromEuler(EUL.set(r[0], r[1], r[2], 'YZX')), ONE)); g.tint(.30 * tone, .265 * tone, .225 * tone); beam(g, -l / 2, -h / 2, -w / 2, l / 2, h / 2, w / 2, Math.min(h, w) * .09, 'x', .5); }

/** A length of pier with nothing under it. Runs along x from x0 to x1, deck top at y = 0. gaps: [[x, half width], ...] where the deck has come apart. */
export function brokenPier(F, { x0 = -24, x1 = 26, wide = 3.4, seed = 5, gaps = [[-9, 1.1], [11, 1.5]], legs = 5.5, fall = 7.5, rail = .55, wet = -1e9 } = {}) {
  const R = dice(seed), g = new Geo(40000), out = new THREE.Group(), gap = (x) => { let k = 0; for (const [c, w] of gaps) k = Math.max(k, 1 - Math.abs(x - c) / (w * 2.2)); return Math.max(0, k); }, edge = (x) => Math.max(0, 1 - Math.min(x - x0, x1 - x) / 3);
  for (let x = x0; x < x1; x += .27) { const k = gap(x), e = edge(x); if (R() < .05 + .30 * e) continue; const sag = k * k; timber(g, [x + (R() - .5) * .03, -.045 - (R() * .02) - sag * R() * .02, (R() - .5) * .18], [wide + (R() - .5) * .5 - e * R() * 1.6, .07, .235], [(R() - .5) * .02 * (1 + 6 * e), Math.PI / 2 + (R() - .5) * (.02 + .12 * k), (R() - .5) * .012], .75 + .6 * R()); }
  // stringers under the boards, in lengths, with the broken ones hanging out over the gaps
  for (const z of [-wide * .38, 0, wide * .38]) for (let x = x0 + .6; x < x1 - 1;) { const l = Math.min(R.range(4, 6.5), x1 - x), m = x + l / 2; if (gap(m) < .3) timber(g, [m, -.24, z + (R() - .5) * .05], [l, .30, .20], [0, (R() - .5) * .008, (R() - .5) * .01], .55 + .3 * R()); x += l + (R() < .3 ? .25 : .02); }
  const bents = []; for (let x = x0 + 1.4; x < x1 - 1; x += 3.9 + (R() - .5) * .3) if (gap(x) < .55) bents.push(x);
  for (const x of bents) { timber(g, [x, -.52, 0], [wide + 1.1, .30, .30], [0, Math.PI / 2 + (R() - .5) * .03, (R() - .5) * .02], .6);
    const L = []; for (const s of [-1, 1]) { const l = legs * R.range(.45, 1.15), lean = s * .07 + (R() - .5) * .03; L.push(l); g.tint(.20, .175, .15); g.use(MA.identity()); const pts = [], top = [x + (R() - .5) * .1, s < 0 && R() < .5 ? .95 : -.2, s * (wide * .5 - .05)]; for (let i = 0; i <= 8; i++) { const u = i / 8; pts.push([top[0] + (vnoise(x, u * 3, s) - .5) * .12, top[1] - l * u, top[2] + lean * l * u]); } tube(g, pts, (u) => .165 * (1 - .10 * u) * (u > .97 ? .55 : 1) * (1 + .12 * vnoise(x * 3, u * 9, s)), { seg: 12 }); }
    const l = Math.min(...L) * .8; if (l > 2 && R() < .8) timber(g, [x + .17, -.5 - l * .5, 0], [Math.hypot(wide, l), .20, .09], [0, Math.PI / 2, (R() < .5 ? 1 : -1) * Math.atan2(l, wide)], .6); if (l > 2.6 && R() < .5) timber(g, [x - .17, -.6 - l * .5, 0], [Math.hypot(wide, l), .20, .09], [0, Math.PI / 2, -Math.atan2(l, wide)], .55); }
  // the rail, where there still is one
  for (let i = 0; i < bents.length - 1; i++) if (R() < rail && bents[i + 1] - bents[i] < 5) { const a = bents[i], b = bents[i + 1]; timber(g, [(a + b) / 2, .86, -wide * .5 + .02], [b - a + .3, .13, .07], [0, 0, (R() - .5) * .03], .8); for (const x of [a, (a + b) / 2]) timber(g, [x, .4, -wide * .5 + .04], [1.0, .10, .10], [0, 0, Math.PI / 2 + (R() - .5) * .05], .7); }
  // what fell and never got there: thick below the breaks, one after the other
  for (const [c, w] of [...gaps, [x0, 1.6], [x1, 1.6]]) for (let i = 0; i < 26; i++) { const u = R(), y = -.5 - fall * u * u - .4 * R(), big = R() < .2; timber(g, [c + (R() - .5) * w * (1.6 + 2.2 * u), y, (R() - .5) * wide * 1.3], big ? [R.range(1.5, 3.2), .24, .2] : [R.range(.4, 2.2), .07, .23], [R.range(-1.5, 1.5), R() * 6.3, R.range(-1.3, 1.3)], .5 + .6 * R()); }
  const m = new THREE.Mesh(g.build(), woodMaterial({ wet })); m.castShadow = m.receiveShadow = true; out.add(m); return out;
}

const BELL = [[0, 0.7], [0.13, 0.69], [0.19, 0.64], [0.215, 0.5], [0.245, 0.32], [0.3, 0.17], [0.37, 0.055], [0.405, 0.004], [0.428, 0], [0.437, 0.018, 1], [0.424, 0.062, 1], [0.396, 0.105], [0.402, 0.112, 1], [0.398, 0.122, 1], [0.375, 0.132], [0.372, 0.14, 1], [0.362, 0.148, 1], [0.336, 0.19], [0.3, 0.27], [0.277, 0.36], [0.264, 0.45], [0.27, 0.456, 1], [0.27, 0.466, 1], [0.262, 0.472], [0.256, 0.545], [0.264, 0.551, 1], [0.264, 0.561, 1], [0.254, 0.567], [0.25, 0.6], [0.238, 0.645, 0.6], [0.205, 0.69, 0.6], [0.15, 0.717], [0.1, 0.728], [0.1, 0.75], [0, 0.755]];
/** A harbour bell in its frame: lip of the bell at y = 0, beam above, two posts going down `post`. Nothing in it moves. */
export function harbourBell(F, { size = 1.5, span = 2.6, post = 7, sides = [-1, 1] } = {}) {
  const o = new THREE.Group(), g = new Geo(), w = new Geo(), i = new Geo(), H = .755 * size, mats = F.g.materials;
  g.tint(1); turned(g, BELL.map(([r, y, e]) => [r * size, y * size, e]), { seg: 96, sharp: .55, shade: (R, y) => (y < .66 * size && R < .4 * size && R > 0 ? .9 : 1) }); turned(g, [[0, -.09], [.05, -.085], [.082, -.04], [.085, 0], [.06, .05], [.026, .09], [.022, .5 * size], [0, .5 * size]], { seg: 28 });
  if (sides.length > 1) timber(w, [0, H + .34, 0], [span + 1.1, .34, .32], [0, 0, 0], .62); else timber(w, [-sides[0] * -.10 * span, H + .34, 0], [span * 1.02 + .5, .34, .32], [0, 0, .012], .62); timber(w, [0, H + .115, 0], [.95 * size, .20, .22], [0, 0, 0], .55);
  for (const s of sides) { timber(w, [s * span / 2, H + .2 - post / 2, 0], [post + .4, .30, .30], [0, 0, Math.PI / 2], .60); timber(w, [s * (span / 2 - .42), H - .14, 0], [1.05, .16, .15], [0, 0, s * -.80], .55); }
  i.tint(1); for (const x of [-.12, .12]) { i.use(new THREE.Matrix4()); tube(i, [[x, H - .02, -.0], [x, H + .06, .15], [x, H + .3, .19], [x, H + .54, .12], [x, H + .54, -.12], [x, H + .3, -.19], [x, H + .06, -.15], [x, H - .02, 0]], .022, { seg: 10 }); }
  for (const s of sides) for (const y of [H + .28, H + .42]) turned(i, [[0, .165], [.03, .165], [.045, .18], [.03, .20], [0, .205]].map(([r, z]) => [r, z]), { seg: 12, at: [s * span / 2, y - .02, 0] });
  const rope = []; for (let k = 0; k <= 40; k++) { const u = k / 40; rope.push([.012 * Math.sin(u * 9), -.09 - 1.9 * u, .012 * Math.cos(u * 7)]); } const rg = new Geo(); rg.tint(.52, .42, .30); for (let s = 0; s < 3; s++) tube(rg, rope.map(([x, y, z], k) => { const a = k * .9 + s * 2.094; return [x + .011 * Math.cos(a), y, z + .011 * Math.sin(a)]; }), .012, { seg: 8 });
  const bell = new THREE.Mesh(g.build(), mats.get('gate') ?? mats.get('brass')); bell.name = 'bell'; const add = (geo, m) => { const x = new THREE.Mesh(geo, m); x.castShadow = x.receiveShadow = true; o.add(x); return x; }; bell.castShadow = bell.receiveShadow = true; o.add(bell); add(w.build(), woodMaterial()); add(i.build(), mats.get('iron')); add(rg.build(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .95 }));
  return o;
}

/** A bell buoy, floating: drum, cage of four legs, a small bell under the cap. */
export function buoy(F, { size = 1.6 } = {}) {
  const o = new THREE.Group(), g = new Geo(), b = new Geo(); g.tint(.20, .035, .02);
  turned(g, [[0, -1.2], [1.3, -1.1], [1.5, -.8], [1.5, .55, 1], [1.42, .66, 1], [.2, .78], [0, .78]], { seg: 40 });
  for (let i = 0; i < 4; i++) { const a = i / 4 * 6.2832 + .5; tube(g, [[Math.cos(a) * 1.15, .6, Math.sin(a) * 1.15], [Math.cos(a) * .34, 4.0, Math.sin(a) * .34]], .06, { seg: 8 }); }
  for (const [y, r] of [[2.1, .82], [4.0, .36]]) { const p = []; for (let i = 0; i <= 24; i++) p.push([Math.cos(i / 24 * 6.2832) * r, y, Math.sin(i / 24 * 6.2832) * r]); tube(g, p, .05, { seg: 6 }); }
  turned(g, [[.40, 4.0], [.42, 4.08], [.05, 4.7], [0, 4.7]], { seg: 24 }); b.tint(.35, .26, .12); turned(b, BELL.map(([r, y]) => [r * 1.5, 2.6 + y * 1.5]), { seg: 40 });
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .7 }); for (const x of [g, b]) { const q = new THREE.Mesh(x.build(), m); q.castShadow = true; o.add(q); } o.scale.setScalar(size); o.rotation.z = .07; return o;
}

/** Heights of whatever the world draws, read from above: returns h(x, z) over a square of side `span` round [cx, cz]. */
export function groundReader(F, cx, cz, span, { from = 200, depth = 400, size = 1024, only = null } = {}) {
  const r = F.renderer, rt = new THREE.WebGLRenderTarget(size, size, { depthTexture: new THREE.DepthTexture(size, size, THREE.FloatType) }), out = new THREE.WebGLRenderTarget(size, size, { type: THREE.FloatType }), cam = new THREE.OrthographicCamera(-span / 2, span / 2, span / 2, -span / 2, 0, depth);
  cam.position.set(cx, from, cz); cam.up.set(0, 0, -1); cam.lookAt(cx, 0, cz); cam.updateMatrixWorld(); const hid = []; F.world.root.traverse((o) => { if (o !== F.world.root && o.visible && ((only && o.isMesh && !only(o)) || o.isPoints || o.material?.transparent || o.material?.depthWrite === false)) { hid.push(o); o.visible = false; } });
  const px = new Float32Array(size * size * 4), sc = F.world.root.parent, others = sc.children.filter((o) => o !== F.world.root && o.visible); others.forEach((o) => { o.visible = false; });
  aside(r, () => { r.autoClear = true; r.setRenderTarget(rt); r.render(sc, cam); const q = new THREE.Mesh(tri(), new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: FULL, fragmentShader: 'precision highp float; uniform sampler2D tD; out vec4 o; void main() { o = vec4(texelFetch(tD, ivec2(gl_FragCoord.xy), 0).r); }', uniforms: { tD: V(rt.depthTexture) }, depthTest: false, depthWrite: false })); q.frustumCulled = false; const s = new THREE.Scene(); s.add(q); r.setRenderTarget(out); r.render(s, new THREE.Camera()); r.readRenderTargetPixels(out, 0, 0, size, size, px); });
  hid.forEach((o) => { o.visible = true; }); others.forEach((o) => { o.visible = true; }); rt.dispose(); out.dispose();
  const at = (i, j) => from - depth * px[(Math.min(size - 1, Math.max(0, j)) * size + Math.min(size - 1, Math.max(0, i))) * 4];
  return (x, z) => { const u = ((x - cx) / span + .5) * size - .5, v = (.5 - (z - cz) / span) * size - .5, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j; return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b; };
}

/** Geese on foot in a line. The shot's set must hold geese (F.view.geese). list: [{ s: metres behind the first, side, size, phase }]; walk(distance) puts them along path(s) -> { x, y, z, yaw }. */
export function gooseLine(F, list, path) {
  const geese = F.view.geese, mesh = geese.root, REACH = .30, DUTY = .64, CYCLE = REACH / DUTY, HIP = .222, WALK = [0, .440, -.275, 0, .480, -.170, 0, .625, -.262, .10, 0], g = mesh.geometry.attributes;
  geese.update = () => {}; geese.say = () => {}; mesh.frustumCulled = false; F.scene.add(mesh); mesh.position.set(0, 0, 0); mesh.rotation.set(0, 0, 0); mesh.updateMatrixWorld();
  for (const m of [mesh.material, mesh.customDepthMaterial]) if (m) { const was = m.onBeforeCompile, key = m.customProgramCacheKey(); m.onBeforeCompile = (s, r) => { was(s, r); s.vertexShader = s.vertexShader.replace('up = (1.0 - left) * aGait.w', 'up = left > 0.5 ? max(0.0, -aGait.w) : max(0.0, aGait.w)').replace('y * (1.0 - abs(a) * 0.09)', 'y'); }; m.customProgramCacheKey = () => key + '-way'; m.needsUpdate = true; }
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), P = new THREE.Vector3(), S = new THREE.Vector3();
  return (dist, t) => { list.forEach((b, i) => {
    const d = dist * (b.pace ?? 1) - b.s, p = path(d, b.side), u = d / b.size, leg = (o) => { const f = (((u / CYCLE + b.phase + o) % 1) + 1) % 1; if (f < DUTY) return [REACH * (.5 - f / DUTY), 0]; const q = (f - DUTY) / (1 - DUTY); return [REACH * (-.5 + q * q * (3 - 2 * q)), Math.sin(Math.PI * q)]; };
    const L = leg(0), Rr = leg(.5), ph = (u / CYCLE + b.phase) * 2 * Math.PI, roll = .075 * Math.cos(ph), bob = .007 * Math.cos(ph * 2 + .6), sw = (o) => -Math.atan(o / HIP), n = [...WALK]; n[7] *= b.neck ?? 1; const look = .35 * Math.sin(t * .7 + i * 2.1) * Math.sin(i * 7.7);
    mesh.setMatrixAt(i, M.compose(P.set(p.x, p.y, p.z), Q.setFromEuler(E.set(0, p.yaw + .05 * Math.sin(ph), roll, 'YXZ')), S.setScalar(b.size)));
    g.aN1.setXYZW(i, n[0], n[1], n[2], 0); g.aN2.setXYZW(i, n[3], n[4], n[5], -.02 + bob); g.aN3.setXYZW(i, n[6] - roll * .15, n[7] + bob * .5, n[8] - .016 * Math.sin(ph * 2 - .5), n[9]); g.aGait.setXYZW(i, n[10] + look, sw(L[0]), sw(Rr[0]), .34 * (Rr[1] - L[1])); g.aSay?.setX(i, 0);
  }); for (const k of ['aN1', 'aN2', 'aN3', 'aGait', 'aSay']) if (g[k]) g[k].needsUpdate = true; mesh.instanceMatrix.needsUpdate = true; };
}

/** Tints what the glass reflects, for when the float is a few dozen pixels high and must still be seen to be green. */
export async function greenGlass(F, sky = [.05, .52, .42], intensity = 2) {
  const pm = await reflections(F.renderer), s = new THREE.Scene(), box = new THREE.Mesh(new THREE.SphereGeometry(8, 24, 16), new THREE.MeshBasicMaterial({ side: THREE.BackSide })); box.material.color.setRGB(...sky); s.add(box);
  const env = aside(F.renderer, () => { F.renderer.autoClear = true; return pm.fromScene(s, 0, 0.1, 100, { size: 64 }); }); F.bird.glass.traverse((o) => { if (/^glass-(front|back)/.test(o.name)) { o.material.envMap = env.texture; o.material.envMapIntensity = intensity; o.material.needsUpdate = true; } });
}

/** Thicker glass, k times as thick for [red, green, blue]: more of its green in what is seen through it. For a float against a bright sky, where nothing it reflects can show. */
export function deepGlass(F, k) { const s = { uniforms: {}, vertexShader: '', fragmentShader: '' }; F.bird.glass.children.find((o) => o.name === 'glass-tint').material.onBeforeCompile(s); s.uniforms.uAbsorb.value.multiply(new THREE.Color(...k)); }
