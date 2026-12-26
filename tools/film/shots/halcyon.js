// Fourteen days in one breath. The camera stands still, the sea lies flat, only the light goes round.
// The skies of one day are baked beforehand (KEYS). Every moment is drawn twice, once under each of the two nearest skies, with the sun exactly
// where it belongs, and the two pictures are mixed in linear light. The shutter stays open all the time, so the sun leaves a trace.
import * as THREE from 'three';
import { bakeSky, skyPreset } from '/src/render/world/sky.js';
import { calmMist, onlyCoast } from '/tools/film/sets/calm.js';

const D = Math.PI / 180, lerp = (a, b, k) => a + (b - a) * k, ss = (a, b, x) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k); };
const DAY = 0.66;                                                         // share of a round that is daylight
const NOON = 109;                                                         // the bearing of the lighthouse from the camera
/** Where the sun stands, p = 0..1 from sunrise to sunrise. */
function sunAt(p) {
  p -= Math.floor(p);
  if (p < DAY) { const u = p / DAY; return { az: NOON - 72 + 144 * u, el: -2.5 + 15 * Math.sin(Math.PI * u) }; }
  const u = (p - DAY) / (1 - DAY); return { az: u < 0.5 ? NOON + 72 + 14 * u : NOON - 72 - 14 * (1 - u), el: -2.5 - 5.5 * Math.sin(Math.PI * u) };
}
const KEYS = [...Array.from({ length: 17 }, (_, i) => (i / 16) * DAY), ...[0.2, 0.42, 0.58, 0.8].map((u) => DAY + (1 - DAY) * u)];
const END = 4 + 0.232 * DAY, T1 = 6.1;                                    // where the light comes to rest, and when
/** Days gone by at second t: under way at the cut, then slower and slower until it is only a morning. */
const days = (t) => { const k = Math.min(1, t / T1), s = 0.30 * DAY; return t < T1 ? lerp(s, END, 1 - Math.pow(1 - k, 1.75) * (1 - 0.25 * k * (1 - k))) : END; };

export default {
  world: 'estuary', mood: 0.8, clock: 3, sub: 16, shutter: 1,
  async setup(F) {
    const w = F.world, r = F.renderer, rig = w.rig, own = w.uniforms, U = rig.uniforms, t0 = performance.now(); F.noStage(); F.noFloat();
    // only the point and its light: the rest of the coast would crowd the picture
    onlyCoast(F, ['point', 'sallow', 'lamp', 'halo', 'beam', 'far', 'sea']); calmMist(F);
    // one day of skies
    const base = skyPreset('estuary', 0.9); this.keys = []; let job;
    rig.setMood = async () => { const s = job; rig.sky = s; U.uHaze.value = s.haze; U.uSkyCube.value = s.cube; U.uSunDir.value.copy(s.sunDir); U.uSunColor.value.set(s.sunColor.r, s.sunColor.g, s.sunColor.b); };
    F.scene.remove(rig.sky.mesh);
    for (const p of KEYS) {
      const a = sunAt(p), n = 1 - ss(-7, 1, a.el), q = structuredClone(base); q.sun = { ...q.sun, azimuth: a.az, elevation: a.el }; q.night = 0.12 * ss(-4, -8, a.el); q.exposure = { key: lerp(0.27, 0.125, n), ev: 0 }; q.air.ozone = [lerp(1, 2, n), lerp(1.72, 1.75, n), lerp(0.085, 0.05, n)];
      job = await bakeSky(r, q, { quality: 'high', probe: false }); await w.setMood(0.8); F.scene.remove(job.mesh); job.mesh.visible = false; F.scene.add(job.mesh);
      this.keys.push({ p, sky: job, sh: own.uSH.value.map((v) => v.clone()), color: U.uSunColor.value.clone(), dir: job.sunDir.clone(), kind: job.keyKind, level: own.uSunLevel.value.x, disc: job.mesh.material.uniforms.uDiscColor.value.clone() });
    }
    F.note = { bakes: Math.round(performance.now() - t0), kinds: this.keys.map((k) => k.kind[0]).join('') };
    this.birds = new Pair(); F.scene.add(this.birds.root);
    // two pictures and the glass they are laid on
    const s = r.getDrawingBufferSize(new THREE.Vector2()), rt = () => { const t = new THREE.WebGLRenderTarget(s.x, s.y, { type: THREE.HalfFloatType, samples: 4 }); t.depthTexture = new THREE.DepthTexture(s.x, s.y, THREE.UnsignedIntType); return t; };
    const A = rt(), B = rt(), g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    const quad = this.quad = new THREE.Mesh(g, new THREE.ShaderMaterial({ depthFunc: THREE.AlwaysDepth, toneMapped: false, uniforms: { tA: { value: A.texture }, tB: { value: B.texture }, tD: { value: A.depthTexture }, k: { value: 0 } }, vertexShader: 'void main() { gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: 'uniform sampler2D tA, tB, tD; uniform float k; void main() { ivec2 p = ivec2(gl_FragCoord.xy); gl_FragColor = vec4(mix(texelFetch(tA, p, 0).rgb, texelFetch(tB, p, 0).rgb, k), 1.); gl_FragDepth = texelFetch(tD, p, 0).r; }' }));
    quad.frustumCulled = false; quad.renderOrder = -2000; F.scene.add(quad);
    const update = w.update, me = this;
    w.update = (dt, t, camera, focus) => {
      const a = me.a, b = me.b, k = me.k, dir = me.dir; if (!a) return;
      own.uSH.value.forEach((v, i) => v.lerpVectors(a.sh[i], b.sh[i], k)); U.uSunColor.value.lerpVectors(a.color, b.color, k); U.uSunDir.value.copy(dir); own.uSunLevel.value.set(me.level, me.up); rig.sky.sunDir.copy(dir);
      own.uLamp.value = me.lamp; own.uBeam.value = me.beam; own.uMist.value.set(me.mist, 6.5, 0.46, 0.10);
      const kids = me.birds.root; quad.visible = false; if (kids) kids.visible = false; w.root.visible = true;
      U.uHaze.value = a.sky.haze; update(dt, t, camera, focus);
      const old = r.getRenderTarget(), sm = r.shadowMap.autoUpdate; r.shadowMap.autoUpdate = false;
      for (const [q, target] of [[a, A], [b, B]]) { U.uHaze.value = q.sky.haze; U.uSkyCube.value = q.sky.cube; q.sky.mesh.visible = true; const m = q.sky.mesh.material.uniforms; m.uDisc.value.copy(me.sun); m.uDiscColor.value.lerpVectors(a.disc, b.disc, k); r.setRenderTarget(target); r.render(F.scene, camera); q.sky.mesh.visible = false; if (a === b) { quad.material.uniforms.k.value = 0; } }
      r.setRenderTarget(old); r.shadowMap.autoUpdate = sm; quad.material.uniforms.k.value = a === b ? 0 : k; quad.visible = true; if (kids) kids.visible = true; w.root.visible = false;
    };
  },
  frame(F, t) {
    const p = days(t), f = p - Math.floor(p), K = this.keys, s = sunAt(p); let i = K.length - 1; while (i > 0 && K[i].p > f) i--;
    const a = this.a = K[i], b = this.b = K[(i + 1) % K.length], z = i === K.length - 1 ? 1 : b.p, k = this.k = (f - a.p) / (z - a.p), dir = (az, el) => new THREE.Vector3(Math.sin(az * D) * Math.cos(el * D), Math.sin(el * D), -Math.cos(az * D) * Math.cos(el * D));
    const day = ss(-3, 2, s.el), key = dir(s.az, Math.max(1.8, s.el)); this.sun = dir(s.az, s.el); this.dir = key; this.up = ss(-0.6, 0.4, s.el);
    // the coast knows its own shadows only for a morning sun; later in the day the shape of the rock alone has to do
    this.level = lerp(lerp(a.level, b.level, k), 1.1, ss(50, 95, s.az));
    this.lamp = lerp(9, 2.6, day); this.beam = lerp(0.42, 0.004, day); this.mist = 0.010 + 0.004 * Math.sin(p * 2.3);
    F.grade.exposure = 1.5; F.grade.contrast = 1.03; F.grade.saturation = lerp(0.62, 0.86, ss(2, 8, s.el)) + 0.12 * ss(-3, -7, s.el); F.grade.vignette = 0.12;
    const at = [88 - 400 * Math.sin(NOON * D), -66.4, -342 + 400 * Math.cos(NOON * D)]; F.look(at, [88, -66.4, -342], { fov: 29, x: -0.02, y: -0.06, hand: 0 });
    // The birds are not on the clock of the sky. (Their share of the shutter is short, or they would be nothing but a smear.)
    const n = Math.floor(t * 30 + 1e-6) / 30, tb = n + (t - n) * 0.35, l = new THREE.Vector3(Math.sin(NOON * D), 0, -Math.cos(NOON * D)), side = new THREE.Vector3(-l.z, 0, l.x);
    this.birds.place(tb, (i, q) => { const u = q - 5.15 - i * 0.16; return new THREE.Vector3(at[0], 0, at[2]).addScaledVector(l, 25 + 2.2 * i - 1.5 * u).addScaledVector(side, 17.5 - 14.5 * u).setY(-70 + 0.85 + 0.25 * i + 0.10 * Math.sin(q * 4.1 + i)); }, -70, new THREE.Color(0.52, 0.52, 0.52), 1.7);
  },
};

// ---- two kingfishers, going past once: at this distance a bill, a blue back, an orange belly and a blur of wings
function halcyon() {
  const P = [], C = [], W = [], I = [], c = new THREE.Color(), put = (x, y, z, col, w = 0) => { P.push(x, y, z); c.set(col); C.push(c.r, c.g, c.b); W.push(w); return P.length / 3 - 1; };
  const R = [[-0.105, 0, 0.001, '#15161a', '#15161a'], [-0.068, 0.001, 0.005, '#1a1b20', '#3a2a22'], [-0.064, 0.003, 0.014, '#1c5f7c', '#b9753c'], [-0.045, 0.005, 0.021, '#1c6d8c', '#e8d9c4'], [-0.022, 0.002, 0.021, '#1b7396', '#c86f2c'], [0.005, 0, 0.026, '#1d9cc4', '#c9682a'], [0.035, 0, 0.022, '#25b4dc', '#c46a30'], [0.060, 0.002, 0.011, '#1f9ccc', '#b06a3a'], [0.088, 0.003, 0.004, '#1a5f86', '#4a4a50']], n = 10;
  R.forEach(([z, y, r, up, low], j) => { for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; put(Math.cos(a) * r, y + Math.sin(a) * r, z, Math.sin(a) > -0.1 ? up : low); if (j) { const q = (j - 1) * n + i, e = (j - 1) * n + (i + 1) % n; I.push(q, e, q + n, e, e + n, q + n); } } });
  for (const s of [-1, 1]) { const b = P.length / 3; for (const [x, a, z] of [[0.015, -0.022, 0.035], [0.05, -0.034, 0.030], [0.09, -0.022, 0.032], [0.125, 0.012, 0.030]]) { put(s * x, 0.012, a, '#1a6c88', s * x); put(s * x, 0.010, z, '#123a50', s * x); } for (let i = 0; i < 3; i++) { const q = b + i * 2; I.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setAttribute('wing', new THREE.Float32BufferAttribute(W, 1)); g.setIndex(I); return g;
}
class Pair {
  constructor() {
    this.root = new THREE.Group(); this.birds = []; const g = halcyon();
    for (let i = 0; i < 2; i++) { const u = { uA: { value: 0 }, uL: { value: new THREE.Color() } }, make = (dim) => { const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ side: THREE.DoubleSide, vertexColors: true, transparent: dim < 1, depthTest: dim === 1, toneMapped: false, uniforms: { ...u, uDim: { value: dim } }, vertexShader: 'attribute float wing; uniform float uA; varying vec3 vC; void main() { vec3 p = position; float w = abs(wing); if (w > 0.) { float a = uA; p.x = sign(wing) * (0.012 + (w - 0.012) * cos(a)); p.y += w * sin(a); } vC = color; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.); }', fragmentShader: 'uniform vec3 uL; uniform float uDim; varying vec3 vC; void main() { gl_FragColor = vec4(vC * uL, uDim); }' })); m.frustumCulled = false; m.renderOrder = 5; this.root.add(m); return m; }; this.birds.push({ u, up: make(1), down: make(0.5) }); }
  }
  /** at(i, t): where bird i is; sea: height of the water; light: colour of a white thing. */
  place(t, at, sea, light, size) { this.birds.forEach((b, i) => { const p = at(i, t), q = at(i, t + 0.02); for (const [m, s] of [[b.up, 1], [b.down, -1]]) { m.position.set(p.x, sea + s * (p.y - sea), p.z); m.rotation.set(0, Math.atan2(p.x - q.x, p.z - q.z), 0); m.scale.set(size, s * size, size); } b.u.uA.value = 0.25 + 0.95 * Math.sin(t * 2 * Math.PI * 9.3 + i * 2.1); b.u.uL.value.copy(light); }); }
}
