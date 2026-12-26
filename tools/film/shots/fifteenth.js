// The wind has been switched off in the middle of a gesture. Three pictures; only the camera moves.
import * as THREE from 'three';
import { calmMist, dice, drops, inTheSea, peg, tornPier, turf, washing, vn } from '/tools/film/sets/calm.js';
const lerp = (a, b, k) => a + (b - a) * k, mix = (a, b, k) => a.map((v, i) => lerp(v, b[i], k));

export default {
  world: 'estuary', mood: 0.86, clock: 3,
  async setup(F) {
    F.noStage(); F.noFloat(); calmMist(F); const s = F.scene; this.sets = [];
    { const w = F.world, update = w.update; w.update = (dt, t, camera, focus) => update.call(w, 0, 3, camera, focus); } // no ripple, no turn of the lamp: the world's clock has stopped too
    // ---- 1. Oda's line, on the cliff across the water from the light
    const O = [102, -27, -243], hill = (x, z) => { const a = x - O[0], b = z - O[2], d = Math.hypot(a, b); return O[1] + 0.22 * vn(x * 0.35, z * 0.35) + 0.06 * vn(x * 1.3, z * 1.3, 2) - 0.0022 * d * d - Math.max(0, d - 16) ** 2 * 0.03; };
    const wash = new THREE.Group(); s.add(wash); this.sets.push(wash);
    { const g = new THREE.PlaneGeometry(90, 90, 180, 180).rotateX(-Math.PI / 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i) + O[0], z = p.getZ(i) + O[2]; p.setXYZ(i, x, hill(x, z), z); } g.computeVertexNormals(); const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: '#2a2716', roughness: 1 })); m.receiveShadow = true; wash.add(m); }
    const wind = 66, W = washing(F, { from: [O[0] + 0.6, O[1] + 2.15, O[2] + 0.6], to: [O[0] - 5.2, O[1] + 2.2, O[2] - 6.6], wind, h: hill }); wash.add(W.root); this.W = W; this.O = O;
    wash.add(turf(F, { h: hill, wind, around: [O[0], O[2]] }));
    const c = W.cloth;
    W.sheet(c.white, 1.15, 1.5, 1.9, { seed: 3 }); W.sheet(c.towel, 2.75, 0.55, 0.95, { seed: 38, cell: 0.0165, pegs: 2, free: [1, 0.1] }); W.jersey(c.knit, 3.95, { seed: 9 }); W.sheet(c.blue, 5.25, 1.05, 1.4, { seed: 9 }); W.pin(7.2); W.pin(7.65, 1);
    this.peg = new THREE.Mesh(peg(0.0032), W.pegM); this.peg.castShadow = true; wash.add(this.peg);
    // ---- 2. the wave has the world to itself, but for a few drops it threw this far
    const r = dice(23), E = this.E = [-158, -66.2, -99], look = this.L2 = [-184, -61.5, -118], d = new THREE.Vector3(...look).sub(new THREE.Vector3(...E)).normalize(), side = new THREE.Vector3(-d.z, 0, d.x).normalize(), up = new THREE.Vector3().crossVectors(side, d), list = [], put = (dist, x, y, R, k) => { const v = new THREE.Vector3(...E).addScaledVector(d, dist).addScaledVector(side, x * dist).addScaledVector(up, y * dist); list.push([v.x, v.y, v.z, R, k]); };
    put(1.5, 0.40, 0.13, 0.046, 1.05); put(1.7, 0.52, 0.20, 0.019, 1.12); put(1.9, 0.30, 0.24, 0.012, 1.2); put(1.75, 0.60, 0.05, 0.010); for (let i = 0; i < 85; i++) { const u = r(), D1 = 1.8 + 9 * u; put(D1, -0.15 + 0.95 * r() + 0.1 * r.g(), 0.02 + 0.40 * r() - 0.1 * u, 0.004 + 0.022 * Math.pow(r(), 3), 1 + 0.28 * r()); }
    const wet = drops(F, list); s.add(wet); this.sets.push(wet);
    // ---- 3. the pier
    const pier = tornPier(F); pier.position.set(...(this.P = [40, -62.4, 40])); pier.rotation.set(-0.10, -1.86, 0.10, 'YXZ'); s.add(pier); this.sets.push(pier); inTheSea(F, pier);
  },
  frame(F, t) {
    const { cut2, cut3 } = F.marks, n = t < cut2 - 1e-4 ? 0 : t < cut3 - 1e-4 ? 1 : 2, on = (names, yes) => { for (const list of [F.world.root.children, F.mirrorScene?.children ?? []]) for (const o of list) if (names.test(o.name)) o.visible = yes; };
    this.sets.forEach((o, i) => { o.visible = i === n; if (o.userData.twin) o.userData.twin.visible = i === n; }); on(/wreck|rubble|planks/, false); on(/^(neck|stacks|arch|cliff|needle|skerry|pier|point|sallow|lamp)$/, n < 2); F.world.uniforms.uLamp.value = 2.2;
    F.grade.saturation = 0.86; F.grade.contrast = 1.03;
    if (n === 0) {
      const O = this.O, k = t / cut2; F.grade.exposure = 1.7; F.ball.set(O[0] - 2, O[1] + 1, O[2] - 2);
      this.peg.position.copy(this.W.line(2.46 / this.W.len)).add(F.v(0.03, 0.105, -0.01)).lerp(F.v(O[0] - 1.65, O[1] + 0.97, O[2] + 1.65), 0.24); this.peg.rotation.set(0.25, 0.25, -0.75);
      F.look(mix([O[0] - 1.75, O[1] + 0.95, O[2] + 1.75], [O[0] - 1.55, O[1] + 1.0, O[2] + 1.55], k), [O[0] - 1.6, O[1] + 1.75, O[2] - 2], { fov: 40, hand: 0.05, blur: 0.08, focus: 3 });
    } else if (n === 1) {
      const k = (t - cut2) / (cut3 - cut2), E = this.E; F.grade.exposure = 1.75; F.ball.set(...E); F.look(mix([E[0] + 0.12, E[1], E[2] - 0.10], [E[0] - 0.22, E[1] + 0.05, E[2] + 0.12], k), this.L2, { fov: 46, hand: 0.05, blur: 0.035, focus: 3 });
    } else {
      const k = (t - cut3) / (F.S.dur - cut3), P = this.P, a = lerp(303, 306.5, k); F.grade.exposure = 1.6; F.ball.set(...P); const c = F.around([P[0], -66.2, P[2]], a, 0, 40); F.look(c, [P[0], -66.2, P[2]], { fov: 40, x: 0.04, y: -0.10, hand: 0.05 });
    }
  },
};
