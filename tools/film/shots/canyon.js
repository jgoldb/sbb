// The red country, late. Dust that has not come down for weeks; geese going south on foot; and a green spark on a ledge.
import * as THREE from 'three';
import { ease } from '../rig.js';
import { greenGlass, groundReader, bearing, gooseLine, rockMesh, dice, fnoise, vnoise } from '../sets/way.js';
const N = 13, R = dice(8), LINE = Array.from({ length: N }, (_, i) => ({ s: i * 2.1 + R() * .7, side: (R() - .5) * .9, size: 1.55 * R.range(.92, 1.08), phase: R(), neck: R.range(.95, 1.05), pace: 1 }));
const EYE = -44, LEDGE = -54.6, Q = bearing(99, 74, LEDGE), ACROSS = 97 * Math.PI / 180;
/** The air between the lens and the ledge, the same that lies before the country behind it. */
function veil(F, m, k) {
  const c = new THREE.Color(.20, .135, .135), old = m.onBeforeCompile;
  m.onBeforeCompile = (s) => { old(s); s.uniforms.uVeil = { value: new THREE.Vector4(c.r, c.g, c.b, k) }; s.fragmentShader = s.fragmentShader.replace('uniform vec3 uDark', 'uniform vec4 uVeil; uniform vec3 uDark').replace('#include <fog_fragment>', '#include <fog_fragment>\ngl_FragColor.rgb = mix(gl_FragColor.rgb, uVeil.rgb, uVeil.a);'); };
  m.customProgramCacheKey = () => 'way-rock-veil';
}
export default {
  world: 'canyon', mood: 0.7,
  set: { feathers: [], goals: [], start: { pos: [0, 0.5, 60], yaw: 0 }, parts: [{ shape: 'box', size: [4, 1, 30], pos: [0, 0, 60], mat: 'sandstone' }], geese: { yaw: 0, scale: 1, birds: LINE.map((b, i) => ({ at: [0, 0, 60 + i * .5], pose: 'alert' })) } },
  async setup(F) {
    F.grade.tint = [.94, 1.06, .62]; F.grade.gain = .84; F.grade.contrast = 1.14; F.grade.saturation = 1; // ochre and rust: the shot before this one is peach
    const h = this.h = groundReader(F, 150, 0, 260, { size: 2048 });
    const D0 = 189, path = (s, side) => { const a = 80 + s / D0 * 57.3, p = bearing(a, D0 + side), y = h(p.x, p.z), yaw = -(a + 90) / 57.3; return { x: p.x, y, z: p.z, yaw }; };
    this.walk = gooseLine(F, LINE, path); F.noStage(); F.world.root.traverse((o) => { if (o.name === 'motes') o.visible = false; }); await greenGlass(F, [.05, .42, .36], .62);
    // our ledge: beds of sandstone, one worn back behind another. u along it (to the right), v away from us
    this.at = (u, v, y = 0) => new THREE.Vector3(Q.x + Math.cos(ACROSS) * u + Math.sin(ACROSS) * v, LEDGE + y, Q.z + Math.sin(ACROSS) * u - Math.cos(ACROSS) * v);
    // the lip is broken along joints; under it the beds stand back or forward as they are hard or soft
    const chip = (u, k) => { const w = 1.3 + .9 * vnoise(k * 3.7, 1), x = u / w + .3 * vnoise(u * .4, k), i = Math.floor(x), n = (j) => vnoise(j * 7.31 + .5, k * 5.17 + .5); return n(i) + (n(i + 1) - n(i)) * ease(x - i, .72, 1); };
    const top = (u, v) => {
      const big = 2.2 * (vnoise(u * .16, 5) - .5) * 2, end = -5.5 + 2.2 * vnoise(v * .35, 2) + .8 * chip(v, 9), n = fnoise(u * .8, v * .8, 3, 5) - .5, d = Math.max(-2.1 + big + 1.0 * chip(u, 1) - v, (end - u) * .9, v - 6 - 2 * vnoise(u * .2, 8));
      const off = Math.min(1, Math.max(0, v - .7) / 1.3), rub = Math.max(0, fnoise(u * 1.5, v * 1.5, 11, 3) - .56) * 3.2, shelf = .38 * Math.floor(2.2 * fnoise(u * .16 + 3, v * .3, 6, 3) + 1.1 * Math.max(0, v - 1) * .45), flat = .07 * n + off * off * (.8 * n * .6 + rub * .28 + shelf * Math.min(1, Math.max(0, v - .6))); if (d <= 0) return flat;
      let y = 0, x = Math.max(0, d + n * .9 + .22 * (fnoise(u * 2.6, v * 2.6, 4, 3) - .5)); for (let k = 0; k < 14; k++) { const step = .28 + 1.1 * Math.pow(vnoise(k * 2.9, 4), 2) + .35 * chip(u, k + 2), h = (.35 + 1.5 * vnoise(k * 4.3, 7)) * (.92 + .16 * vnoise(u * .5, k * 3.1)); if (x < step) { y -= h * Math.pow(Math.min(1, x / .26), .7) * .92 + h * .08 * x / step; break; } x -= step; y -= h; }
      return flat - y * -1 - n * .15 * Math.min(1, d);
    };
    const rock = rockMesh((u, z) => top(u, -z), [-14, -12, 34, 9], .065, { dark: [.066, .028, .024], light: [.135, .056, .046], beds: 2.6, jag: .16 }); veil(F, rock.material, .20); rock.rotation.y = -ACROSS; rock.position.copy(Q); this.top = top; F.scene.add(rock);
  },
  start(F) { F.pose(280, { turn: 35 }); F.body(190); },
  frame(F, t, dt, k) {
    F.g.sim.ground.on = true; F.g.sim.ground.nx = F.g.sim.ground.nz = 0; F.g.sim.ground.ny = 1;
    this.walk(18 + .95 * t, t); const u = -3.4 + .85 * t; F.roll(this.at(u, .1, this.top(u, .1) + .5), dt);
    const a = 90 + 4 * k; F.look([0, EYE + 3 * k, 0], bearing(a, 200, EYE + 3 * k - 200 * Math.tan((6.2 + .4 * k) / 57.3)), { fov: 12, hand: .02 });
  },
};
