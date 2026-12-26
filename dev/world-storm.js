// The Standing Storm on its own, through the game's post chain.
//   ?mood= &quality= &view=<preset> &yaw= &pitch= &fov= &slabs=0 &wake=
// window: view(name) look(yaw, pitch, fov, x, y, z) setMood(m) wake(k) flash(k) cost() parts()
import * as THREE from 'three';
import { createPipeline } from '../src/render/pipeline.js';
import create from '../src/render/world/storm.js';

const q = new URLSearchParams(location.search), num = (k, d) => (q.has(k) ? +q.get(k) : d);
const quality = q.get('quality') ?? 'high';
const pipe = createPipeline(document.getElementById('c'), { quality }); pipe.dynamicResolution = false; pipe.resize(innerWidth, innerHeight, devicePixelRatio);
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(58, innerWidth / innerHeight, 0.12, 9000), focus = new THREE.Vector3(0, 0.5, 0);
const world = await create(pipe.renderer, scene, { quality, mood: num('mood', 0) });

// Grey stand-ins for a course: something to judge light, haze and calm background with.
if (num('slabs', 1)) {
  const grey = new THREE.MeshStandardMaterial({ color: 0x77736c, roughness: 0.85 }), dark = new THREE.MeshStandardMaterial({ color: 0x33353a, roughness: 0.7 });
  const box = (w, h, d, x, y, z, m = grey, ry = 0) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y - h / 2, z); b.rotation.y = ry; b.castShadow = b.receiveShadow = true; scene.add(b); };
  box(8, 1, 12, 0, 0, -2); box(3, 0.6, 12, 1, 0, -15, dark); box(8, 1, 8, 1, 0, -26); box(3, 0.6, 22, 8, 2, -40, grey, -0.4); box(9, 1, 9, 14, 4, -56); box(3, 0.6, 30, 14, 4, -76, dark); box(10, 1, 10, 14, 4, -98); box(6, 1, 6, -20, -3, -30, grey, 0.4); box(0.6, 5, 0.6, -3, 5, -6, dark);
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.5, 48, 24), new THREE.MeshStandardMaterial({ color: 0xbfc4c4, roughness: 0.25, metalness: 0 })); ball.position.set(0, 0.5, 0); ball.castShadow = ball.receiveShadow = true; scene.add(ball);
}

const D = Math.PI / 180;
const VIEWS = { // yaw (left positive), pitch, fov, x, y, z
  game: [0, -14, 58, 0, 3, 6], left: [70, -10, 58, 0, 3, 6], back: [180, -10, 58, 0, 3, 6], right: [-70, -10, 58, 0, 3, 6],
  vista: [-11.5, 5, 44, -12, 3, 14], high: [0, -25, 58, 0, 50, 60], down: [30, -50, 58, 0, 20, 0], sky: [20, 25, 70, 0, 3, 6],
};
let t = 0, still = true;
window.look = (yaw, pitch, fov = 58, x = 0, y = 3, z = 6) => { cam.position.set(x, y, z); cam.rotation.set(pitch * D, yaw * D, 0, 'YXZ'); cam.fov = fov; cam.updateProjectionMatrix(); };
window.view = (n) => look(...VIEWS[n]);
const frame = (dt = 1 / 60) => { t += dt; cam.updateMatrixWorld(); world.update(dt, t, cam, focus); const G = world.grade, P = pipe.params; P.exposure = G.exposure ?? 1; P.contrast = G.contrast ?? 1; P.saturation = G.saturation ?? 1; if (G.tint) P.tint = G.tint; if (G.bloom !== undefined) P.bloom = G.bloom; if (G.vignette !== undefined) P.vignette = G.vignette; pipe.render(scene, cam, dt); };
window.settle = async (n = 24) => { for (let i = 0; i < n; i++) { frame(); await new Promise(requestAnimationFrame); } };
view(q.get('view') ?? 'game');
if (q.has('yaw')) look(num('yaw', 0), num('pitch', -8), num('fov', 58));
if (q.has('wake')) world.wake(num('wake', 0));
Object.assign(window, { world, scene, cam, pipe, THREE, frame, setMood: (m) => world.setMood(m), wake: (k) => world.wake(k), flash: (k) => world.flash(k) });

/** Milliseconds of GPU time: world.update (off-screen passes) and the scene pass, with and without the world. */
window.cost = async (w = 2560, h = 1440) => {
  still = false; pipe.resize(w, h, 1); pipe.profile = true;
  const gl = pipe.renderer.getContext(), x = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  // Several frames in a row without waiting: a GPU that idles between frames drops its clock and every pass looks twice as dear.
  const run = async (n = 40) => {
    const up = [], sc = [], open = [];
    const reap = () => { while (open.length && gl.getQueryParameter(open[0], gl.QUERY_RESULT_AVAILABLE)) { const k = open.shift(); up.push(gl.getQueryParameter(k, gl.QUERY_RESULT) / 1e6); gl.deleteQuery(k); } };
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < 4; j++) { const k = gl.createQuery(); gl.beginQuery(x.TIME_ELAPSED_EXT, k); world.update(1 / 60, t += 1 / 60, cam, focus); gl.endQuery(x.TIME_ELAPSED_EXT); open.push(k); pipe.render(scene, cam, 1 / 60); }
      do { await new Promise((o) => setTimeout(o, 0)); reap(); } while (open.length > 6);      // never more than two rounds ahead of the GPU
      if (i > 5) sc.push(pipe.lastTimes.scene ?? 0);
    }
    const med = (v) => v.slice(v.length >> 2).sort((p, r) => p - r)[Math.floor(v.length * 0.375)]; return { update: +med(up).toFixed(2), scene: +med(sc).toFixed(2), calls: pipe.stats.calls, tris: pipe.stats.triangles };
  };
  const all = await run(), out = { all };
  for (const [k, o] of Object.entries(world.parts ?? {})) { o.visible = false; const r = await run(24); out['without ' + k] = r.scene; o.visible = true; }
  scene.traverse((o) => { if (o === world.root) o.visible = false; }); out.withoutWorld = (await run(24)).scene; world.root.visible = true;
  pipe.profile = false; pipe.resize(innerWidth, innerHeight, devicePixelRatio); still = true; return out;
};
for (let i = 0; i < 30; i++) { frame(); await new Promise(requestAnimationFrame); }
(function loop() { if (still) frame(); requestAnimationFrame(loop); })();
window.READY = true;
