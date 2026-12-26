// Her face, and what she is looking at: beside her, and in the glass over her.
import * as THREE from 'three';
import { catchLight, hangStorm, skyLight, keyLight, bearing, rockMesh, fnoise } from '../sets/way.js';
import { LOOK, dull } from './storm.js';
const CLOUD = { ...LOOK, bolts: [] };                              // the same storm; the bolts stood in the shot before, and from here only straight stubs of them would show
const C = -17;                                                     // where the camera looks; the storm stands at 0
const top = (x, z) => { const r = Math.hypot(x, z), d = Math.max(0, Math.hypot(x - 1.2, z - 3) - 5.6); return (fnoise(x * .9 + 3, z * .9, 1, 5) - .5) * .30 * Math.min(1, Math.max(0, r - .35)) - .02 - d * d * 1.5; };
export default {
  world: 'storm', mood: 0.5, set: { feathers: [], goals: [], start: { pos: [0, 0.5, 60], yaw: 0 }, parts: [{ shape: 'box', size: [2, 1, 2], pos: [0, 0, 60], mat: 'basalt' }] },
  async setup(F) {
    const quick = F.renderer.domElement.width < 1500, all = await hangStorm(F, { ...CLOUD, window: [-180, 180, -89, 89], size: [3072, 1536], passes: 3 }), env = await skyLight(F, all.mesh, { size: 512, intensity: .9 }); all.mesh.removeFromParent();
    await hangStorm(F, { ...CLOUD, high: 3.4, dist: 9.5, window: [-60, 50, -24, 28], size: quick ? [1900, 900] : [2900, 1370], passes: quick ? 3 : 8 });
    F.noStage(); F.pose(C + 180, { turn: 38, tip: 14 }); F.body(C + 118); F.gaze(C + 118, 2); keyLight(F, bearing(-62, 1, .55), [.72, .86, 1], 2.4); F.grade.tint = [1, 1, 1]; F.scene.fog = null;
    F.bird.glass.traverse((o) => { if (o.material?.name !== undefined && /glass-(front|back)/.test(o.name)) { o.material.envMap = env.texture; o.material.envMapIntensity = 2.6; dull(o.material, .10); } });
    const warm = new THREE.DirectionalLight(0xffcfa8, 2.5); warm.position.copy(bearing(C + 180 - 38, 10, 6.5)); F.scene.add(warm); warm.target.position.set(0, 0, 0);
    await catchLight(F, bearing(C + 180 - 24, 1, .75)); F.scene.add(rockMesh(top, [-12, -5, 14, 14], 0.07, { snow: 0, jag: .4, dark: [.022, .024, .030], light: [.062, .063, .070] }));
  },
  start(F) { F.pose(C + 180, { turn: 38, tip: 14 }); F.body(C + 118); F.gaze(C + 118, 2); },
  frame(F, t, dt, k) {
    F.g.sim.ground.on = true; F.g.sim.ground.nx = F.g.sim.ground.nz = 0; F.g.sim.ground.ny = 1;
    F.once(.4, () => F.gaze(C + 112, 24, 5)); F.once(1.45, () => F.gaze(C + 98, 16, -3)); F.once(2.1, () => F.blink()); F.once(2.45, () => F.gaze(C + 106, 18)); F.once(3.75, () => { F.turn(C + 62); F.gaze(C + 62, 8); });
    const s = Math.max(0, t - 4.3), go = 0.34 * s * s, a = (C + 62) * Math.PI / 180; F.roll([Math.sin(a) * go, .5, -Math.cos(a) * go], dt);
    F.look(F.around([0, .5, 0], C + 180 - 5 + 6 * k, 1 - 2 * k, 1.42 - .14 * k), [0.02 + Math.sin(a) * go * .72, .47, -Math.cos(a) * go * .72], { fov: 25, x: -.2, y: -.12, blur: .22, hand: .08 });
  },
};
