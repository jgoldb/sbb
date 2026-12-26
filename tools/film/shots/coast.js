// Sunrise. A length of broken pier with nothing under it, and the float going along it, small, twice: once in the air and once in the sea.
import * as THREE from 'three';
import { calmMist } from '../sets/calm.js';
import { seaMirror, floatTwin, greenGlass, deepGlass, brokenPier, harbourBell, bearing } from '../sets/way.js';
const AZ = 47, SEA = -70, EYE = SEA + 1.5, DECK = SEA + 7.0, P = bearing(AZ + 3, 92, DECK), YAW = (12 - AZ) * Math.PI / 180;
const along = (x, y = 0, z = 0) => new THREE.Vector3(x, y, z).applyAxisAngle(new THREE.Vector3(0, 1, 0), YAW).add(P);
export default {
  world: 'estuary', mood: 0.46, clock: 3, set: { feathers: [], goals: [], start: { pos: [0, 0.5, 60], yaw: 0 }, parts: [{ shape: 'box', size: [2, 1, 2], pos: [0, 0, 60], mat: 'timber' }] },
  async setup(F) {
    F.noStage(); calmMist(F); F.grade.exposure = .88; F.grade.contrast = 1.08; const sea = this.sea = seaMirror(F), pier = brokenPier(F, { x0: -34, x1: 23, gaps: [[-13, 1.2], [6.5, 1.5]], legs: 4.0, fall: 4.6, rail: 0, wet: DECK - 2.8 }); pier.position.copy(P); pier.rotation.y = YAW; F.scene.add(pier); sea.add(pier); sea.sea.material.uniforms.uSunLevel.value.y = 0; await greenGlass(F, [.05, .42, .36], .8); deepGlass(F, [5.5, 5, 2.4]); // the sun stands behind the headland: no glitter on the water
    const bell = harbourBell(F, { sides: [-1], span: 3.0 }); bell.position.copy(bearing(AZ - 7.6, 16.5, EYE + .35)); bell.rotation.y = (-AZ + 28) * Math.PI / 180; F.scene.add(bell); sea.add(bell);
    this.twin = floatTwin(); const it = new THREE.Object3D(); F.scene.add(it); sea.add(it, this.twin); this.it = it;
  },
  start(F) { F.pose(AZ + 180, { turn: 35 }); F.body(AZ + 90); },
  frame(F, t, dt, k) {
    F.g.sim.ground.on = true; F.g.sim.ground.nx = F.g.sim.ground.nz = 0; F.g.sim.ground.ny = 1;
    const p = along(-4.75 + 1.25 * t, .5, -.2); F.roll(p, dt); this.it.position.copy(p);
    const s = bearing(AZ + 90, -.6 + 1.3 * k, 0); F.look([s.x, EYE + .25 * k, s.z], bearing(AZ, 66, EYE + .45), { fov: 12, blur: .055, focus: p, hand: .02 });
  },
};
