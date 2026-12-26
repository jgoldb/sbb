// The Standing Storm, seen whole. A rock with nothing round it but air; the float comes to its edge and stops.
import * as THREE from 'three';
import { greenGlass, hangStorm, skyLight, keyLight, wreckage, bearing, dice, rockMesh, fnoise, vnoise } from '../sets/way.js';

export const MOON = bearing(-27, 1, Math.tan(8.2 / 57.3)), DAWN = bearing(24, 1, 0.07);
export const LOOK = { az: 0, dist: 13, high: 4.2, moon: MOON, moonE: 1.15, dawnAz: 24, dawnEl: 2.2, dawnE: [2.5, .98, .36], zenith: [.006, .015, .034],
  glows: [[176, 4.4, 1.6, 2.2], [172, 3.2, 2.4, 1.2], [222, 3.0, 2.6, 1.0]], bolts: [[[174, 4.0, 3.0], [178, 5.4, .3], 4, .2, 3], [[224, 2.9, 3.9], [220, 3.6, 2.2], 9, .25, 1]] };
/** Leaves the lamps out of the glass: only sky and cloud are reflected in it, and no lamp can pass for a second moon. She keeps their light. floor: how bright the
 *  reflection of what lies straight below may be; the painted storm has a hot spot there, and in the picture there is rock. */
export const dull = (m, floor = 60) => { const was = m.onBeforeCompile, key = m.customProgramCacheKey(); m.onBeforeCompile = (s, r) => { was.call(m, s, r); s.fragmentShader = s.fragmentShader.replace('col += gSum * mix(vec3(1.0), tint, 0.3);', '').replace(/return textureLod\(envMap, (.*?), roughnessToMip\(rough\)\)\.rgb \* envMapIntensity;/, `vec3 ew = $1; return min(textureLod(envMap, ew, roughnessToMip(rough)).rgb, vec3(mix(${floor.toFixed(2)}, 60., smoothstep(-.9, -.5, ew.y / length(ew))))) * envMapIntensity;`); }; m.customProgramCacheKey = () => key + '-dull' + floor; m.needsUpdate = true; };
// The crest of the rock comes from behind us on the left and ends in a beak over the drop.
const crest = (z) => 2.6 - 0.34 * (z + 10) - 0.006 * (z + 10) ** 2 + Math.sin(z * 0.3) * 0.35, half = (z) => 1.0 + 0.24 * Math.max(0, z + 10.5) + 0.8 * Math.sin(Math.max(0, z + 10.5) * 0.4);
const way = (x, z) => Math.exp(-(((x - crest(z)) / 0.8) ** 2)), saw = (u) => { const s = u - Math.floor(u); return s < .82 ? s / .82 : (1 - s) / .18; };
function top(x, z) {
  const c = crest(z), n1 = fnoise(x * .22 + 3, z * .22, 1, 4), w = half(z) * (0.75 + 0.7 * vnoise(x > c ? 3 : 9, z * 0.4)), out = Math.abs(x - c) - w, tip = -11.6 - z + 0.10 * (x - c) ** 2, d = Math.max(out, tip), k = way(x, z), off = Math.min(1, Math.abs(x - c) / 2.4);
  // beds of rock, tipped up and broken off one after another
  const slabs = saw(x * .24 - z * .17 + 2.2 * n1) * .85 + saw(x * .61 - z * .33 + 3.1 * n1 + .4) * .30, fine = (fnoise(x * 1.3, z * 1.3, 4, 4) - .5) * .5;
  const y = .05 * (z + 10) + (slabs - .5 + fine) * (1 - .93 * k) * (.35 + .9 * off) + (n1 - .5) * 1.6 * off + k * .06 * (fnoise(x * .9, z * .9, 2) - .5);
  const step = Math.max(0, d + (fnoise(x * .9, z * .9, 8, 4) - .5) * 1.5), cliff = step * (2.0 + 4 * vnoise(x * .3, z * .3, 5)) + Math.floor(step * 1.1 + vnoise(x * .7, z * .7) * .9) * .8;
  return y - Math.min(30, cliff);
}
// She is on the skyline from the first frame, against the lit cloud, and rolls the last few yards to the edge.
const START = -5.2, STOP = -10.4, along = (t) => START + (STOP - START) * (1 - Math.pow(1 - Math.min(1, Math.max(0, (t + .5) / 5.0)), 2));
export default {
  world: 'storm', mood: 0.5, clock: 0,
  set: { feathers: [], goals: [], start: { pos: [0, 0.5, 60], yaw: 0 }, parts: [{ shape: 'box', size: [2, 1, 2], pos: [0, 0, 60], mat: 'basalt' }] },
  async setup(F) {
    const quick = F.renderer.domElement.width < 1500, all = await hangStorm(F, { ...LOOK, window: [-180, 180, -89, 89], size: [1536, 768], passes: 2 }); await skyLight(F, all.mesh, { intensity: 1 }); all.mesh.removeFromParent();
    await hangStorm(F, { ...LOOK, window: [-50, 50, -34, 24], size: quick ? [2000, 1160] : [3400, 1972], passes: quick ? 3 : 10 });
    F.noStage(); keyLight(F, bearing(-34, 1, .30), [.72, .87, 1], 1.7); F.grade.tint = [1, 1, 1]; F.scene.fog = null;
    const dawn = new THREE.DirectionalLight(0xffa066, 1.5); dawn.position.copy(DAWN).multiplyScalar(100); F.scene.add(dawn);
    F.scene.add(rockMesh(top, [-26, -15, 16, 30], 0.12, { snow: .55, jag: .55 }));
    const W = wreckage(F, { sunDir: DAWN, sunColor: [1.0, .5, .25] }), R = dice(12);
    // rows of it, each one throw of the storm: dense and heavy at one end, thinning as it goes round and in
    for (const [y0, y1, d0, d1, a0, a1, n, wide] of [[-14, -2, 70, 330, -40, 10, 260, 7], [30, 26, 110, 420, 46, -6, 300, 9], [-34, -20, 90, 380, 42, 4, 300, 9], [8, 14, 160, 460, -46, -10, 200, 9]]) {
      const pick = [[], [], [], [], []];
      for (let i = 0; i < n; i++) { const u = Math.pow(R(), .8), a = a0 + (a1 - a0) * u, d = d0 + (d1 - d0) * u, w = wide * (.5 + 1.6 * u), g = () => (R() + R() + R() - 1.5) * w, p = bearing(a, d + g() * 2, y0 + (y1 - y0) * u + g()), k = [0, 0, 0, 1, 1, 2, 2, 3, 4, 0][Math.floor(R() * 10)]; pick[k].push([p.x, p.y, p.z, R.range(-.6, .6), -a / 57.3 + R.range(-.6, .6) + (R() < .2 ? 1.5 : 0), R.range(-.5, .5), k === 0 ? R.range(1, 2.6) : k === 2 ? R.range(.3, 1.7) : R.range(.5, 1.3)]); }
      pick.forEach((p, k) => p.length && W.row(k, p));
    }
    await greenGlass(F, [.05, .42, .36], .62); F.bird.glass.traverse((o) => { if (/^glass-(front|back)/.test(o.name)) dull(o.material); }); this.glim = new THREE.PointLight(0xffb878, 2.6, 1.8, 2); F.scene.add(this.glim);
  },
  start(F) { F.pose(200); F.body(0); },
  frame(F, t, dt, k) {
    F.g.sim.ground.on = true; F.g.sim.ground.nx = F.g.sim.ground.nz = 0; F.g.sim.ground.ny = 1;
    const z = along(t); F.roll([crest(z), top(crest(z), z) + 0.5, z], dt); this.glim.position.copy(F.ball).add(new THREE.Vector3(.25, .15, .75)); if (t > 4.4) F.mode('idle'); F.once(4.8, () => F.turn(62));
    const eye = [4.5 - 1.0 * k, 4.9 + 2.1 * k, 14.7 - .8 * k]; F.look(eye, [eye[0] - 2.4 + .6 * k, eye[1] - 4.0 - 1.8 * k, eye[2] - 51 + k], { fov: 34, hand: 0.05 });
  },
};
