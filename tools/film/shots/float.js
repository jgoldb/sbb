// The first evening in the glass: the hatch goes down, the hands go away, and somebody is at home.
import { createKitchen } from '../sets/kitchen.js';
import { createHands } from '../sets/oda.js';
import * as THREE from 'three';
import { ease } from '../rig.js';
const V = THREE.Vector3, lerp = (a, b, k) => a + (b - a) * k, B = new V(-1.85, 2.925 + 0.5, 0.60);
/** Looks through another part of the pixel every moment, so that the shutter smooths feather edges too. */
let turn = 0; const jitter = (F) => { const c = F.renderer.domElement; turn++; F.camera.setViewOffset(c.width, c.height, turn * 0.7548777 % 1 - 0.5, turn * 0.5698403 % 1 - 0.5, c.width, c.height); };
let step = 0, tap = 0;
// the way the arm comes: SIDE is right in the picture, NEAR is towards the camera
const SIDE = new V(0.72, 0, -0.69), NEAR = new V(0.69, 0, 0.72), dirOf = (a, b, c) => new V().addScaledVector(SIDE, a).addScaledVector(NEAR, b).add(new V(0, c, 0)).normalize().toArray();
const ARM = dirOf(0.75, 0.55, 0.62), DIR = dirOf(-0.85, -0.25, -0.42), PALM = dirOf(0.466, -0.255, -0.79);
let K, hands, lid, ring, mist;

/** The little door of the float: a brass hoop with a pane in it, hung where the game's float has its hinge. Closed it lies on the hatch ring. */
function hatch(F) {
  const g = new THREE.Group(), th = 0.236, at = (t, a, h) => new V(Math.cos(t), Math.sin(t) * Math.sin(a), Math.sin(t) * Math.cos(a)).multiplyScalar(0.5 + h), hinge = at(0.268, Math.PI / 2, 0.0085);
  const pts = Array.from({ length: 60 }, (_, i) => at(th, i / 60 * Math.PI * 2, 0.007).sub(hinge)), hoop = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 120, 0.0085, 10, true), F.g.materials.get('brass')); hoop.castShadow = true;
  const dome = new THREE.SphereGeometry(0.503, 40, 10, 0, Math.PI * 2, 0, th); dome.rotateZ(-Math.PI / 2); dome.translate(-hinge.x, -hinge.y, -hinge.z);
  const pane = new THREE.Mesh(dome, new THREE.MeshPhysicalMaterial({ color: '#9fd0c0', transparent: true, opacity: 0.16, roughness: 0.05, metalness: 0, side: THREE.DoubleSide, depthWrite: false })); pane.renderOrder = 14;
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.017, 20, 14), F.g.materials.get('brass')); knob.position.copy(at(th + 0.012, -Math.PI / 2, 0.042).sub(hinge)); knob.castShadow = true; const stem = new THREE.Mesh(new THREE.TubeGeometry(new THREE.LineCurve3(at(th, -Math.PI / 2, 0.006).sub(hinge), knob.position), 1, 0.007, 10), knob.material);
  const leaf = new THREE.Group(); leaf.add(hoop, pane, knob, stem); leaf.position.copy(hinge); g.add(leaf); F.scene.add(g);
  return { g, leaf, knob, set(q, open) { g.position.copy(F.ball); g.quaternion.copy(q); leaf.rotation.set(0, 0, open); g.updateMatrixWorld(true); return knob.getWorldPosition(new V()); } };
}

export default {
  world: 'estuary', mood: 0.2, settle: 30,
  async setup(F) {
    F.ball.copy(B);
    ring = new THREE.Group(); { const r = [], n = 200; for (let i = 0; i <= n; i++) { const a = i / n * Math.PI * 2 * 2.15, k = i / n; const end = ease(k, 0.90, 1), R = 0.300 + 0.035 * k; r.push(new V(Math.cos(a) * R, 0.052 + 0.075 * k + 0.004 * Math.sin(a * 5) - 0.105 * end - 0.10 * (1 - ease(k, 0, 0.06)), Math.sin(a) * R)); } const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(r), 420, 0.050, 14, false), u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * 4.4 / F.M * 1.4, u.getY(i) * 0.12); const m = new THREE.Mesh(g, F.g.materials.get('rope')); m.castShadow = m.receiveShadow = true; ring.add(m); ring.position.set(B.x, 2.92, B.z); ring.rotation.y = 2.6; }
    K = await createKitchen(F, { light: 'dusk', aim: B.toArray(), probe: [B.x, B.y, B.z + 0.5], dress: (k) => { k.root.add(ring); } });
    lid = hatch(F); hands = createHands({ scale: F.M, gloves: 'bare', arm: 0.52, long: 0.542 }); F.scene.add(hands.root); hands.L.visible = false;
    K.lights.lamp.intensity *= 0.2; K.lights.fill.intensity *= 0.16; K.lights.lamp.shadow.radius = K.lights.fill.shadow.radius = 9; K.lights.lamp.castShadow = K.lights.fill.castShadow = false; for (const l of K.lights.sky) l.intensity *= 2.2;
    K.root.traverse((o) => { const u = o.material?.uniforms; if (u?.zen && u?.hor) { u.zen.value.set(0.045, 0.085, 0.20); u.hor.value.set(0.17, 0.25, 0.42); u.glow.value.set(0.20, 0.13, 0.13); } });   // the last blue
    for (const k of ['cup', 'pencil', 'tea']) { const o = K.items[k]; if (o?.isObject3D) o.position.x -= 0.75; }
    // the lamp is somewhere behind us on the right; this is its good side
    const key = new THREE.SpotLight('#ffb475', 74, 0, 0.42, 0.9, 2); key.position.set(B.x + 2.6, 5.2, 3.9); key.target.position.copy(B); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.camera.near = 0.5; key.shadow.camera.far = 12; key.shadow.radius = 7; F.scene.add(key, key.target);
    F.bird.bird.traverse((o) => { o.castShadow = false; if (o.material?.customProgramCacheKey?.() !== 'bird-parts') return; const m = o.material, was = m.onBeforeCompile; m.onBeforeCompile = (s, r) => { was.call(m, s, r); s.fragmentShader = s.fragmentShader.replace('material.roughness = roughnessFactor; material.specularColor = material.specularColorBlended = vec3(mix(0.13, 0.05, lid));', 'material.roughness = max(roughnessFactor, .13); material.specularColor = material.specularColorBlended = vec3(mix(0.36, 0.05, lid));'); }; m.customProgramCacheKey = () => 'bird-parts-lamplit'; m.needsUpdate = true; });   /* a wetter eye: the lamp stays in it at this size */   // the lamp would throw a hard black bird on the wall behind her
    F.grade.gain = 0.66; F.grade.contrast = 1.1; { const r = F.bird.rig, solve = r.solve.bind(r); r.solve = (...a) => { const f = r.pose.foot[1], y = f.y, z = f.z; f.y += step * (0.055 - 0.018 * tap); f.z -= step * (0.075 + 0.030 * tap); const o = solve(...a); f.y = y; f.z = z; return o; }; }
    const dusk = new THREE.SpotLight('#86abff', 16, 0, 0.35, 0.9, 2); dusk.position.set(B.x + 1.6, B.y + 1.5, B.z - 2.2); dusk.target.position.copy(B); F.scene.add(dusk, dusk.target);   /* the window, along her back and in her eye */
    mist = new THREE.Mesh(new THREE.SphereGeometry(0.488, 48, 32), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.BackSide, uniforms: { c: { value: new V(0, 0, -1) }, k: { value: 0 } }, vertexShader: 'varying vec3 p; void main() { p = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'varying vec3 p; uniform vec3 c; uniform float k; void main() { float d = acos(clamp(dot(normalize(p), c), -1., 1.)); gl_FragColor = vec4(vec3(.50, .55, .62), k * .8 * smoothstep(.42, .05, d)); }' })); mist.position.copy(B); mist.renderOrder = 13; F.scene.add(mist);
    F.body(165); F.gaze(150, 6); F.mode('idle');
  },
  start() { hands.reset(); },
  frame(F, t, dt, k) {
    jitter(F); F.ball.copy(B); F.pose(136, { turn: 45, tip: 6 }); K.tilt(0, 0); K.update(t, dt);
    const q = F.g.sim.q, open = 1.75 * (1 - ease(t, 0.35, 1.2) ** 1.4), knob = lid.set(q, t < 1.2 ? Math.max(0.0, open) : 0);
    // her right hand has the knob between finger and thumb, brings the hatch down, stays a moment and goes back the way it came. She stands beside us on the right
    const away = ease(t, 1.45, 2.7), arm = new V(...ARM), out = ease(t, 1.38, 1.75);
    hands.R.set({ at: knob.clone().add(new V(0, 0.012, 0)).addScaledVector(arm, away * 1.9), anchor: 'pinch', dir: new V(...DIR), palm: new V(...PALM), pose: { pinch: 1 - out, rest: out }, elbow: knob.clone().addScaledVector(arm, 3 + away * 1.9) });
    hands.update(dt);
    // Tansy. One foot goes out and taps the glass, twice
    step = ease(t, 1.95, 2.15) * (1 - ease(t, 2.62, 2.8)); tap = Math.max(0, Math.sin((t - 2.15) / 0.21 * Math.PI)) * (t > 2.15 && t < 2.57 ? 1 : 0);
    F.once(0.45, () => F.gaze(120, 34, 6)); F.once(1.24, () => { F.gaze(172, 4); F.blink(); }); F.once(1.9, () => F.gaze(168, -34, 8)); F.once(2.75, () => F.gaze(92, 24, -6)); F.once(3.9, () => F.gaze(96, 27, 9)); F.once(4.4, () => F.blink()); F.once(4.9, () => { F.turn(66); F.gaze(28, 4, 0); }); F.once(6.7, () => F.blink());
    { const a = 14 * Math.PI / 180; mist.material.uniforms.c.value.set(Math.sin(a), 0.02, -Math.cos(a)).normalize(); mist.material.uniforms.k.value = ease(t, 5.35, 5.9) * Math.exp(-0.75 * Math.max(0, t - 5.9)); }   // her breath on the pane
    const e = ease(k, -0.2, 1.05), r = lerp(4.05, 1.42, e), T0 = new V(B.x, B.y - lerp(0.0, 0.20, e), B.z), cam = F.around(T0, lerp(136, 131, e), lerp(10, 3, e), r);
    F.look(cam, T0, { fov: 27, x: lerp(-0.2, -0.3, e), y: lerp(-0.27, 0.0, e), blur: lerp(0.7, 1.1, e), focus: r - 0.06 });
  },
};
