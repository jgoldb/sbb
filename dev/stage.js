// Test page for src/render/stage. ?id=x01&world=estuary&q=high&fly=1&mats=stub&bare=1 (bare = plain sky, no world module)
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import samples from './sample-stages.js';
import kit from './stage-kit.js';
import { compileStage, Sim, S } from '../src/sim/stage.js';
import { createStageView } from '../src/render/stage/index.js';

const q = new URLSearchParams(location.search), id = q.get('id') ?? 'x01', quality = q.get('q') ?? 'high';
const mats = import.meta.glob('../src/render/materials/index.js');
let list = [...samples, ...kit];
// By address and not through a glob: the dev server would not notice a stage file made after it started. &dir=expert saves guessing.
const here = import.meta.url, dirs = q.get('dir') ? [q.get('dir')] : ['beginner', 'advanced', 'expert', 'roost'];
let track = q.get('dir');
if (!list.some((s) => s.id === id)) for (const d of dirs) { const url = new URL(`../src/stages/${d}/${id}.js`, here).href, r = await fetch(url, { method: 'HEAD' }); if (r.ok && /javascript/.test(r.headers.get('content-type') ?? '')) { list.push((await import(/* @vite-ignore */ url)).default); track = d; break; } }
const def = list.find((s) => s.id === id) ?? list[0], world = q.get('world') ?? { beginner: 'estuary', advanced: 'canyon', expert: 'storm' }[track] ?? 'estuary';

const canvas = document.getElementById('c'), renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setSize(innerWidth, innerHeight); renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.shadowMap.enabled = true;
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.1, 3000), tilt = new THREE.Group(); scene.add(tilt);

// Stand-in light and sky per world: a real sun, a graded sky, image light baked from the same sky.
const L = { estuary: { sun: [0.5, 0.32, 0.6], c: 0xffe2bd, i: 3.6, up: [0.3, 0.42, 0.6], hor: [0.8, 0.74, 0.68], low: [0.24, 0.29, 0.32] }, canyon: { sun: [0.7, 0.4, 0.35], c: 0xffc48a, i: 4.2, up: [0.2, 0.34, 0.6], hor: [0.95, 0.68, 0.46], low: [0.36, 0.2, 0.12] }, storm: { sun: [-0.5, 0.5, 0.5], c: 0xcfe0ff, i: 1.8, up: [0.1, 0.14, 0.2], hor: [0.34, 0.4, 0.46], low: [0.2, 0.23, 0.27] } }[world];
const sky = new THREE.Mesh(new THREE.SphereGeometry(1500, 48, 24), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: { u: { value: new THREE.Vector3(...L.up) }, h: { value: new THREE.Vector3(...L.hor) }, l: { value: new THREE.Vector3(...L.low) }, s: { value: new THREE.Vector3(...L.sun).normalize() }, k: { value: L.i } },
  vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: 'varying vec3 d; uniform vec3 u, h, l, s; uniform float k; void main(){ vec3 n = normalize(d); vec3 c = n.y > 0.0 ? mix(h, u, pow(n.y, 0.45)) : mix(h * 0.8, l, pow(min(1.0, -n.y * 3.0), 0.5)); float a = max(0.0, dot(n, s)); c += k * vec3(1.0, 0.85, 0.65) * (pow(a, 900.0) * 8.0 + pow(a, 12.0) * 0.08); gl_FragColor = vec4(c, 1.0); #include <tonemapping_fragment>\n #include <colorspace_fragment>\n }'.replace(/ #include/g, '\n#include') }));
scene.add(sky);
const pm = new THREE.PMREMGenerator(renderer); { const s = new THREE.Scene(), m = sky.clone(); s.add(m); scene.environment = pm.fromScene(s, 0, 0.1, 2000).texture; }
scene.fog = new THREE.Fog(new THREE.Color(...L.hor).multiplyScalar(0.8), 60, 700);
const sun = new THREE.DirectionalLight(L.c, L.i); sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096); Object.assign(sun.shadow.camera, { left: -32, right: 32, top: 32, bottom: -32, near: 1, far: 220 }); sun.shadow.bias = -0.0002; sun.shadow.normalBias = 0.02; scene.add(sun, sun.target);

const key = Object.keys(mats)[0]; let materials;
if (key && q.get('mats') !== 'stub') { const m = await mats[key](); materials = m.createMaterials(renderer, { quality }); await materials.ready; } else materials = (await import('./stage-stub-materials.js')).stub();

const stage = compileStage(def), sim = new Sim(stage, { events: true }); sim.free = true;
const t0 = performance.now(), view = createStageView(stage, { materials, quality, worldId: world }); const buildMs = performance.now() - t0;
tilt.add(view.root);
const ball = new THREE.Mesh(new THREE.SphereGeometry(0.5, 40, 24), new THREE.MeshPhysicalMaterial({ color: 0x9fd6c6, roughness: 0.03, transparent: true, opacity: 0.35 })); ball.castShadow = false; tilt.add(ball);
const orbit = new OrbitControls(cam, canvas);

const route = (def.route ?? []).map((p) => new THREE.Vector3(...p)); route.unshift(new THREE.Vector3(...stage.start.pos));
if (route.length < 2) route.push(route[0].clone().add(new THREE.Vector3(0, 0, -5))); // a roost need not have a way through
const curve = new THREE.CatmullRomCurve3(route, false, 'centripetal');
const focus = new THREE.Vector3(...stage.start.pos), dir = new THREE.Vector3(); let held = true, fly = q.get('fly') === '1' ? 0 : -1, stick = [0, 0];
function light() { sun.target.position.copy(focus); sun.position.copy(focus).addScaledVector(dir.set(...L.sun).normalize(), 90); }
/** Game camera at fraction u of the route: 4.5 behind, 2 above. back/up override. */
window.at = (u, back = 4.6, up = 2.0, side = 0, look = 0.35) => { const p = curve.getPointAt(Math.min(0.999, u)), t = curve.getTangentAt(Math.min(0.999, u)); t.y = 0; t.normalize(); focus.copy(p); ball.position.copy(p); cam.position.set(p.x - t.x * back - t.z * side, p.y + up, p.z - t.z * back + t.x * side); orbit.target.set(p.x + t.x * 1.5, p.y + look, p.z + t.z * 1.5); orbit.update(); };
window.look = (p, t, showBall = false) => { cam.position.set(...p); orbit.target.set(...t); focus.set(...t); ball.visible = showBall; orbit.update(); };
window.run = (sec, ix = 0, iz = 0) => { for (let i = 0; i < sec * 240; i++) step(ix, iz); };
window.put = (x, y, z, vx = 0, vy = 0, vz = 0) => { sim.s[S.x] = x; sim.s[S.y] = y; sim.s[S.z] = z; sim.s[S.vx] = vx; sim.s[S.vy] = vy; sim.s[S.vz] = vz; held = false; };
window.hold = (b) => { held = b; };
Object.assign(window, { THREE, sim, view, stage, cam, scene, renderer, S, focus, ball });
const eye = new THREE.Vector3(); let acc = 0, pending = 0;
function step(ix, iz) {
  const s = sim.s, save = held ? [s[S.x], s[S.y], s[S.z]] : null; sim.step(ix, iz, 1 / 240);
  if (save) { [s[S.x], s[S.y], s[S.z]] = save; s[S.vx] = s[S.vy] = s[S.vz] = 0; s[S.status] = 0; }
  for (const e of sim.events) { window.lastEvent = e.type; view.onEvent(e); } sim.events.length = 0; pending += 1 / 240;
}
const gl = renderer.getContext(), px = new Uint8Array(4);
/** Mean cost of n frames, forced to finish by a read-back; `skip` hides the stage to isolate it. */
window.cost = (n = 60) => {
  const time = () => { renderer.render(scene, cam); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); const a = performance.now(); for (let i = 0; i < n; i++) { sun.shadow.needsUpdate = true; renderer.render(scene, cam); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); } return (performance.now() - a) / n; };
  const full = time(), calls = renderer.info.render.calls, tris = renderer.info.render.triangles; view.root.visible = false; const empty = time(); view.root.visible = true;
  const a = performance.now(); for (let i = 0; i < 200; i++) view.update(sim, sim.s[S.t], 1 / 60, eye); const cpu = (performance.now() - a) / 200;
  let vis = 0, tri = 0; renderer.shadowMap.autoUpdate = false; renderer.render(scene, cam); vis = renderer.info.render.calls; tri = renderer.info.render.triangles; renderer.shadowMap.autoUpdate = true;
  return { stageMs: +(full - empty).toFixed(2), emptyMs: +empty.toFixed(2), callsWithShadow: calls, trisWithShadow: tris, callsMain: vis, trisMain: tri, updateMs: +cpu.toFixed(3), buildMs: Math.round(buildMs), size: `${canvas.width}x${canvas.height}` };
};
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now; acc += dt;
  while (acc > 1 / 240) { step(stick[0], stick[1]); acc -= 1 / 240; }
  if (fly >= 0) { fly = (fly + dt / 60) % 1; window.at(fly); }
  if (!held) { ball.position.set(sim.s[S.x], sim.s[S.y], sim.s[S.z]); }
  light(); eye.copy(cam.position); view.update(sim, sim.s[S.t], pending, eye); pending = 0; renderer.render(scene, cam);
  document.getElementById('t').textContent = `${def.id} ${world} ${quality}`;
  requestAnimationFrame(frame);
}
onresize = () => { renderer.setSize(innerWidth, innerHeight); cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); };
window.at(0.02); requestAnimationFrame(frame);
await materials.ready; // the stage has asked for more than the page did; without this the first picture shows them black
setTimeout(() => { window.READY = true; }, 400);
