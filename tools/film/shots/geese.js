// The geese on the harbor wall. They have been looking south for the wind; then one of them puts its head down.
// The birds are the game's own (src/render/stage/geese.js). How they stand, look and walk is worked out here, from the time of the shot alone:
// a foot that is on the ground stays where it is, because the stride is counted in metres and not in seconds.
import * as THREE from 'three';
import { calmMist, dice, onlyCoast, rope } from '/tools/film/sets/calm.js';

const lerp = (a, b, k) => a + (b - a) * k, clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), ss = (a, b, x) => { const k = clamp((x - a) / (b - a)); return k * k * (3 - 2 * k); };
const SIZE = 1.3, HIP = 0.222, REACH = 0.30, DUTY = 0.64, CYCLE = REACH / DUTY, TOP = -67.7;
// neck: two handles and the end of it [x, y, z] three times, then how far the bill points down and to the side
const SKY = [0, 0.47, -0.226, 0, 0.57, -0.160, 0, 0.752, -0.190, -0.50, 0], DOWN = [0, 0.400, -0.300, 0, 0.400, -0.270, 0, 0.455, -0.375, 0.42, 0], WALK = [0, 0.440, -0.275, 0, 0.480, -0.170, 0, 0.625, -0.262, 0.10, 0];
// [x across the wall, z along it, second it sets off, pace, height of the neck, size]. The first four speak.
const FLOCK = [
  [-0.55, -1.55, 0.00, 0.72, 1.00, 1.04], [0.35, -0.55, 0.42, 0.74, 0.97, 0.97], [-0.75, 0.45, 0.78, 0.72, 1.02, 1.02], [0.15, 1.25, 1.06, 0.74, 0.98, 1.0], [0.95, 0.20, 0.98, 0.70, 1.0, 0.98], [-0.45, 2.15, 1.36, 0.74, 0.99, 0.96],
  [0.70, 2.30, 1.52, 0.72, 1.03, 1.03], [1.05, -1.75, 0.60, 0.70, 0.98, 0.95], [-0.05, 3.25, 1.80, 0.76, 1.0, 1.0], [0.85, 3.70, 1.98, 0.74, 0.97, 0.97], [-0.60, 4.10, 2.16, 0.76, 1.0, 1.02], [0.45, 4.75, 2.30, 0.76, 1.0, 0.98],
];

export default {
  world: 'estuary', mood: 0.8, clock: 3,
  set: {
    id: 'film-geese', parts: [{ shape: 'box', size: [3.4, 2.9, 46], pos: [0, 0, 0], mat: 'limestone' }],
    feathers: [], goals: [], route: [[0, 0.5, -10], [0, 0.5, -17]], start: { pos: [0, 0.5, 18], yaw: 0 },
    geese: { yaw: 0, scale: SIZE, birds: FLOCK.map(([x, z]) => ({ at: [x, 0, z], pose: 'alert' })) },
  },
  async setup(F) {
    F.noFloat(); onlyCoast(F, ['far', 'sea']); calmMist(F); F.view.root.position.y = TOP;
    const geese = F.view.geese, mesh = this.mesh = geese.root; geese.update = () => {}; geese.say = () => {}; mesh.frustumCulled = false;
    // either leg may be lifted (the game only ever lifts the right one), and a leg that swings keeps its foot on the floor
    for (const m of [mesh.material, mesh.customDepthMaterial]) { const was = m.onBeforeCompile, key = m.customProgramCacheKey(); m.onBeforeCompile = (s, r) => { was(s, r); const a = s.vertexShader; s.vertexShader = a.replace('up = (1.0 - left) * aGait.w', 'up = left > 0.5 ? max(0.0, -aGait.w) : max(0.0, aGait.w)').replace('y * (1.0 - abs(a) * 0.09)', 'y'); if (s.vertexShader === a) console.error('the geese have changed'); }; m.customProgramCacheKey = () => key + '-film'; m.needsUpdate = true; }
    { const P = [[0.30, 0], [0.30, 0.05], [0.21, 0.075], [0.155, 0.13], [0.135, 0.24], [0.135, 0.36], [0.16, 0.43], [0.235, 0.475], [0.255, 0.515], [0.235, 0.56], [0.15, 0.59], [0, 0.60]].map(([x, y]) => new THREE.Vector2(x, y)), g = new THREE.LatheGeometry(new THREE.SplineCurve(P).getPoints(60), 48), u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * 1.1, u.getY(i) * 0.9); const put = (o, y) => { o.position.set(1.25, TOP + y, 2.9); o.castShadow = o.receiveShadow = true; F.scene.add(o); }; put(new THREE.Mesh(g, F.g.materials.get('iron')), -0.005); const c = []; for (let i = 0; i <= 90; i++) { const q = i / 90, a = q * 6.283 * 2.6, R = 0.165; c.push([Math.cos(a) * R, 0.17 + 0.055 * a / 6.283, Math.sin(a) * R]); } c.push([0.35, 0.10, 0.5], [0.5, 0.03, 0.9], [0.9, 0.02, 1.4]); put(new THREE.Mesh(rope(c, 0.026, 400), F.g.materials.get('rope')), 0); }
    const r = dice(77); this.birds = FLOCK.map(([x, z, wait, pace, neck, size], i) => {
      const looks = []; let t = -1 + r() * 1.5; while (t < 9) { looks.push([t, r() < 0.5 ? r.g() * 0.10 : r.g() * 0.38, r.g() * 0.10]); t += 0.9 + 2.2 * r(); } // small turns of the head, quick, with long stillness between
      return { i, x, z, go: F.marks.walk + wait, pace, neck, size: SIZE * size, looks, yaw: r.g() * 0.16, ph: r() * 9, ease: 0.45 };
    });
    this.notes = (F.plan?.notes ?? []).filter((n) => n.who === 'geese').map((n) => ({ t: n.t, d: n.d + 0.05, amp: n.amp ?? 1, i: n.bird ?? 0 }));
    F.note = { notes: this.notes.map((n) => [+n.t.toFixed(2), +n.d.toFixed(2), n.i]) };
  },
  frame(F, t) {
    const mesh = this.mesh, g = mesh.geometry.attributes, M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), S = new THREE.Vector3();
    for (const b of this.birds) {
      const T = t - b.go, R = b.ease, d = T <= 0 ? 0 : b.pace * (T < R ? T * T / (2 * R) : T - R / 2), on = ss(-0.02, 0.16, T);
      // into line: the middle of the wall, turning as the way turns
      const lane = -0.15 + 0.12 * Math.sin(b.i * 2.3), way = 3.2, k = ss(0, way, d), x = lerp(b.x, lane, k), slope = (lane - b.x) * (d < way ? 6 * (d / way) * (1 - d / way) / way : 0), turn = lerp(b.yaw, 0, ss(0, 0.4, d)) + Math.atan(-slope);
      // the legs: [metres in front of the hip, how high]
      const leg = (o) => { const f = (d / CYCLE + DUTY / 2 + o) % 1; if (f < DUTY) return [REACH * (0.5 - f / DUTY), 0]; const u = (f - DUTY) / (1 - DUTY); return [REACH * (-0.5 + u * u * (3 - 2 * u)), Math.sin(Math.PI * u)]; };
      const L = leg(0), P = leg(0.5), phase = (d / CYCLE) * 2 * Math.PI, roll = on * 0.075 * Math.cos(phase), bob = on * 0.007 * Math.cos(phase * 2 + 0.6), swing = (o) => -Math.atan(o / (HIP * b.size));
      E.set(0, turn + on * 0.05 * Math.sin(phase), roll, 'YXZ'); mesh.setMatrixAt(b.i, M.compose(V.set(x - Math.sin(turn) * 0 + on * 0.018 * Math.cos(phase), 0, b.z - d), Q.setFromEuler(E), S.setScalar(b.size)));
      // the neck: up at the sky, then down, then as a goose carries it that has somewhere to go
      const a = ss(-0.62, -0.05, T), c = ss(0.15, 0.95, T), n = SKY.map((v, j) => lerp(lerp(v, DOWN[j], a), WALK[j], c)); n[7] = lerp(n[7] * (b.neck * 1.0), n[7], a);
      let look = 0, tip = 0; for (const [s, y, p] of b.looks) { const q = ss(s, s + 0.13, t); look = lerp(look, y, q); tip = lerp(tip, p, q); } look *= 1 - 0.75 * a; tip *= 1 - a;
      let say = 0, reach = 0; for (const o of this.notes) if (o.i === b.i) { const u = t - o.t; if (u > 0 && u < o.d) say = Math.max(say, Math.sin(Math.PI * Math.pow(u / o.d, 0.6)) * clamp(o.amp, 0.4, 1)); reach = Math.max(reach, ss(-0.12, 0.05, u) * (1 - ss(o.d + 0.15, o.d + 0.6, u))); }
      const breath = 0.0022 * Math.sin(t * 1.7 + b.ph), drift = 0.004 * Math.sin(t * 0.5 + b.ph), thrust = on * c * 0.016 * Math.sin(phase * 2 - 0.5), up = 0.030 * reach * (1 - a) + 0.014 * say, still = -roll * 0.5;
      g.aN1.setXYZW(b.i, n[0] + drift, n[1] + breath, n[2], 0); g.aN2.setXYZW(b.i, n[3] + drift, n[4] + breath + up * 0.4, n[5] - thrust * 0.4, lerp(0.07, -0.02, a) + bob); g.aN3.setXYZW(b.i, n[6] + drift * 1.6 + still * 0.3, n[7] + breath + up + bob * 0.5, n[8] - thrust - up * 0.4, n[9] + tip - 0.10 * say);
      g.aGait.setXYZW(b.i, n[10] + look, swing(L[0]) * ss(-0.02, 0.0, T), swing(P[0]) * ss(-0.02, 0, T), on * 0.34 * (P[1] - L[1])); g.aSay.setX(b.i, say);
    }
    for (const n of ['aN1', 'aN2', 'aN3', 'aGait', 'aSay']) g[n].needsUpdate = true; mesh.instanceMatrix.needsUpdate = true;
    F.ball.set(0, TOP + 0.5, 0); F.grade.exposure = 1.8; F.grade.saturation = 0.84; F.grade.contrast = 1.03; F.world.uniforms.uMist.value.x = 0.012;
    const k = t / F.S.dur; F.look([-4.5 + 0.2 * k, TOP + 0.30, -3.9 - 0.25 * k], [0.1, TOP + 0.92, -0.05], { fov: 26, hand: 0.10, blur: 0.18, focus: [-0.5, TOP + 0.9, -1.2] });
  },
};
