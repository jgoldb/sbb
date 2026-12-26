// Clear early light. One bell, far off; one ring; and a small green light on its way across.
import * as THREE from 'three';
import { ease } from '../rig.js';
import { calmMist } from '../sets/calm.js';
import { seaMirror, floatTwin, greenGlass, bearing, rockMaterial, fnoise, vnoise, dice, buoy } from '../sets/way.js';
const AZ = -8, SEA = -70, EYE = SEA + 10.4, O = bearing(AZ + 6, -95).add(bearing(AZ + 90, 22)), BUOY = bearing(AZ - 4, 330, SEA).add(O), D = 39;
const N = (AZ - 5) * Math.PI / 180, C = bearing(AZ, D, SEA).add(O), TOP = SEA + 1.0;
/** x along the thread, w across it -> world. It wanders. */
const mid = (x) => 5.5 * (vnoise(x * .055, 9) - .5) + 1.6 * (vnoise(x * .16, 2) - .5), at = (x, w, y) => new THREE.Vector3(C.x + Math.cos(N) * x + Math.sin(N) * (w + mid(x)), y, C.z + Math.sin(N) * x - Math.cos(N) * (w + mid(x)));
/** A thread of stone just over the water: what is left of a causeway, laid in blocks, some gone, some let go and never landed. */
function thread(F, mat) {
  const R = dice(31), geos = [], block = (l, h, w, seed) => { const g = new THREE.BoxGeometry(l, h, w, 6, 4, 6), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = Math.max(Math.abs(x) / l, Math.abs(z) / w, Math.abs(y) / h) * 2, c = [Math.abs(x) / l > .49, Math.abs(y) / h > .49, Math.abs(z) / w > .49].filter(Boolean).length, r = 1 - .035 * (c - 1) * k, n = (o) => (vnoise(x * 2.2 + seed, y * 2.2 + o, z * 2.2 + seed * 3) - .5) * .13; p.setXYZ(i, x * r + n(0), y * r + n(5) * .5, z * r + n(9)); } g.computeVertexNormals(); return g; };
  const put = (g, x, w, y, r = [0, 0, 0]) => { const v = at(x, w, y); g.applyMatrix4(new THREE.Matrix4().compose(v, new THREE.Quaternion().setFromEuler(new THREE.Euler(r[0], -N + r[1] - Math.atan(mid(x + .5) - mid(x - .5)), r[2], 'YXZ')), new THREE.Vector3(1, 1, 1))); geos.push(g); };
  for (let x = -62; x < 62;) { const l = R() < .16 ? R.range(1.7, 2.4) : R.range(.55, 1.4), full = 1.0 + 1.1 * vnoise(x * .21, 3), thin = vnoise(x * .12, 7), h = .34 + .1 * R(); put(block(l - .03, h, full * R.range(.85, 1.1), R() * 90), x + l / 2, (R() - .5) * .16, TOP - h / 2 + .05 * (R() - .5), [(R() - .5) * .05, (R() - .5) * .09, (R() - .5) * .03]);
    if (thin > .34) { const h2 = .3 + .3 * R(); put(block(l * R.range(.6, 1.1), h2, full * R.range(.5, 1.0), R() * 90), x + l / 2, (R() - .5) * .3, TOP - .42 - h2 / 2, [0, (R() - .5) * .3, (R() - .5) * .1]); }
    if (R() < .30) { const q = R.range(.25, .7); put(block(q, q * .7, q * .8, R() * 90), x, (R() < .5 ? -1 : 1) * (full * .5 + R.range(.3, 1.6)), TOP - R.range(-.1, .75), [R() * 3, R() * 6, R() * 3]); } x += l; }
  const G = new THREE.Group(); for (const g of geos) { const m = new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = true; G.add(m); } return G;
}
export default {
  world: 'estuary', mood: 0.8, clock: 3, set: { feathers: [], goals: [], start: { pos: [0, 0.5, 60], yaw: 0 }, parts: [{ shape: 'box', size: [2, 1, 2], pos: [0, 0, 60], mat: 'timber' }] },
  async setup(F) {
    F.noStage(); calmMist(F); const sea = this.sea = seaMirror(F); for (const s of [F.world.root, sea.scene]) for (const o of s.children) if (/^(wave|spray|planks|rubble|pier|wreck\d)$/.test(o.name)) o.visible = false; const th = thread(F, rockMaterial({ dark: [.06, .06, .055], light: [.30, .285, .25], jag: .14 })); const low = new THREE.DirectionalLight(0xffd2a0, 1.5); low.position.copy(bearing(AZ + 180 + 55, 100, 42)); F.scene.add(low); F.scene.add(th); sea.add(th);
    const b = buoy(F); b.position.copy(BUOY); F.scene.add(b); sea.add(b);
    const it = this.it = new THREE.Object3D(); F.scene.add(it); sea.add(it, floatTwin()); await greenGlass(F, [.05, .42, .36], .62);
  },
  start(F) { F.pose(AZ + 180, { turn: 35 }); F.body(AZ + 90); },
  frame(F, t, dt, k) {
    F.g.sim.ground.on = true; F.g.sim.ground.nx = F.g.sim.ground.nz = 0; F.g.sim.ground.ny = 1;
    const p = at(-7.5 + 1.0 * t, 0, TOP + .5); F.roll(p, dt); this.it.position.copy(p);
    const a = Math.max(0, t - .8), r = 1 + 42 * a; this.sea.ring(0, BUOY.x, BUOY.z, r, a > 0 ? .11 * Math.min(1, a * 3) * Math.exp(-a * .17) * (1 - ease(r, 90, 245)) : 0); // gone before it comes to the near water, where it would tear the reflections
    F.wake(t > 9.2 ? .17 * (t - 9.2) / 1.3 : 0);
    F.look([O.x, EYE + .6 * k, O.z], bearing(AZ, 200, EYE + .6 * k - 200 * Math.tan(4.0 / 57.3)).add(O), { fov: 28.6, hand: .02 });
  },
};
