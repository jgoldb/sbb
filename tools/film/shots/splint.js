// Night, one lamp. The last knot on a splint made of half a match. She is told to keep still, and gives her opinion.
import * as THREE from 'three';
import { createKitchen, loft, turned, tube, board, Pile, T } from '../sets/kitchen.js';
import { createHands } from '../sets/oda.js';
import { ease, wander } from '../rig.js';
const V = THREE.Vector3, TAU = Math.PI * 2, lerp = (a, b, k) => a + (b - a) * k, TOP = 2.15, CLOTH = 0.062, B = new V(-1.0, TOP + CLOTH + 0.468, 5.0);
const SWEEP = 0.45, TWIST = -1.0, KNOT = 2.2, FLICK = 3.86, FALL = 4.06, DOWN = 0.30;                      // the knot is tight, the good wing goes out, the reel is touched, and how long it takes to go over
const DIM = 0.40;                                                                            // the lamp is a hand's breadth from her: at full strength her orange burns out to pink
let fling = [0, 0, 0], hold = new V(); let K, hands, thread, mat, reel, knot = new V(), m4 = new THREE.Matrix4();

/** A tea towel folded three times. */
function towel(P, mats, x, z, w, d, ry) {
  const M = T(x, TOP, z, 0, ry); for (let i = 0; i < 3; i++) { const y0 = 0.012 + i * 0.017, W = w / 2 - 0.02 * i, Dp = d / 2 - 0.012 * i;
    P.add(mats.cloth, loft(120, 60, (u, v, o) => { const a = u * TAU, c = Math.cos(a), s = Math.sin(a), sq = (q, e) => Math.sign(q) * Math.abs(q) ** e, e = Math.sin(v * Math.PI) ** 0.12, zz = sq(c, 0.22) * Dp, xx = -Math.cos(v * Math.PI) * W, wr = 0.007 * Math.sin(xx * 7 + zz * 3 + i) * Math.sin(zz * 9 + i * 2) + 0.004 * Math.sin(xx * 23 + zz * 11);
      o.p.set(sq(-Math.cos(v * Math.PI), 0.5) * W, y0 + sq(s, 0.4) * 0.0085 * e + (s > 0 ? wr * (0.4 + i * 0.3) : 0), zz * (0.985 + 0.015 * e)); const q = Math.abs(o.p.x) / W; o.c.set((q > 0.80 && q < 0.835) || (q > 0.86 && q < 0.92) || (q > 0.945 && q < 0.96) ? '#4a5d72' : '#cfc6b0'); }, { wrap: true, uv: (u, v, p) => [p.x, p.z + p.y] }), M); }
}
function dress(k) {
  const P = new Pile(), { glazed, match, wax, cloth, enamel } = k.mats, sbb = (n) => k.F.g.materials.get(n); void glazed; void enamel;
  towel(P, k.mats, B.x + 0.08, B.z + 0.03, 1.30, 0.80, 7);
  // the box of matches, some of them out, one of them cut in half
  const box = T(B.x - 0.76, TOP, B.z + 0.10, 0, 24); P.add(wax, board(0.17, 0.050, 0.108, 0, 0.003), box.clone().multiply(T(0, 0.026, 0)), '#8d4a2c'); P.add(wax, board(0.13, 0.003, 0.075, 0, 0.001), box.clone().multiply(T(0, 0.0515, 0)), '#c9b98f'); P.add(wax, board(0.06, 0.0035, 0.045, 0, 0.001), box.clone().multiply(T(0.01, 0.0525, 0)), '#5a2a1c'); P.add(match, board(0.155, 0.036, 0.096, 0, 0.003), box.clone().multiply(T(0.075, 0.026, 0)), '#c8a878');
  const stick = (x, z, ry, l = 0.135, y = 0.007, head = true) => { const M = T(x, TOP + y, z, 0, ry); P.add(match, board(l, 0.0125, 0.0125, 0, 0.002), M, '#d9b57c'); if (head) P.add(wax, new THREE.SphereGeometry(0.0105, 14, 10).scale(1.7, 1, 1), M.clone().multiply(T(l / 2, 0, 0)), '#5a1a12'); };
  stick(B.x - 0.63, B.z + 0.24, 63); stick(B.x - 0.36, B.z + 0.21, 14, 0.135, CLOTH + 0.010); stick(B.x - 0.30, B.z + 0.12, -38, 0.066, CLOTH + 0.010);
  // scissors
  { const st = sbb('steel'), ir = sbb('iron'), S = T(B.x - 0.30, TOP + CLOTH + 0.016, B.z + 0.36, 0, 196); for (const s of [-1, 1]) { const A = S.clone().multiply(T(0, s * 0.004, 0, 0, s * 7, 0)); P.add(st, board(0.30, 0.007, 0.030, 0, 0.003), A.clone().multiply(T(0.15, 0, s * 0.004))); P.add(ir, tube([[0, 0, 0], [-0.08, 0.002, s * 0.010], [-0.15, 0.002, s * 0.03]], 0.011, 14, 8), A); P.add(ir, new THREE.TorusGeometry(0.050, 0.011, 10, 36).rotateX(Math.PI / 2).scale(1.35, 1, 0.9), A.clone().multiply(T(-0.215, 0.002, s * 0.052))); } P.add(sbb('brass'), new THREE.CylinderGeometry(0.012, 0.012, 0.024, 18), S); }
  k.root.add(P.build());
  // the reel of sail thread: stands on end behind her good wing
  { const Q = new Pile(), r = 0.088, h = 0.285, wood = '#a9793f', g = turned([[0.012, 0], [r, 0], [r * 1.04, 0.010], [r, 0.022], [r * 0.60, 0.046], [r * 0.60, h - 0.046], [r, h - 0.022], [r * 1.04, h - 0.010], [r, h], [0.012, h]], 40); Q.add(match, g, undefined, wood);
    const n = 22, w = []; for (let i = 0; i <= n * 6; i++) { const y = 0.036 + (h - 0.072) * i / (n * 6); w.push([r * (0.86 + 0.035 * Math.cos(i / 6 * TAU)) - 0.012 * Math.abs(i / (n * 3) - 1) ** 6, y, i % 6 === 3 ? '#8f8468' : '#cfc3a4']); } Q.add(cloth, turned(w, 40)); const o = Q.build(), base = new THREE.Group(), roll = new THREE.Group(); roll.add(o); base.add(roll); k.root.add(base); reel = { base, roll, o, r: r * 1.04, h }; }
}
/** The reel: stands, is pushed over its rim, lies down, bounces once and rolls in a short curve. */
function reelAt(t) {
  const x0 = B.x - 0.24, z0 = B.z - 0.50, dir = -0.12, u = t - FALL, r = reel.r; let a = 0, s = 0;                                      // dir: the way it falls, from +x towards -z
  if (u > 0) { a = u < DOWN ? 90 * (0.12 * (u / DOWN) + 0.88 * (u / DOWN) ** 2.6) : 90 - 5.5 * Math.max(0, Math.sin((u - DOWN) / 0.11 * Math.PI)) * (u - DOWN < 0.11 ? 1 : 0); const w = Math.max(0, u - DOWN); s = -0.70 * w + 0.03 * w * w; }
  const over = Math.max(0, 3.70 - (z0 + s)) / 0.62, y = over > 0 ? -Math.min(2.05, 14 * over * over) : 0;                                                      // and goes over the far edge of the table
  // tips about the edge of its foot, falling to the left; then rolls towards us
  const A = a * Math.PI / 180; reel.base.position.set(x0 - r, TOP + y, z0 + s); reel.base.rotation.set(0, dir, 0); reel.roll.rotation.set(0, 0, A); reel.o.position.set(r, 0, 0); reel.o.rotation.set(0, -s / r, 0);
}

export default {
  world: 'estuary', mood: 0.2, settle: 40,
  async setup(F) {
    F.ball.copy(B); K = await createKitchen(F, { light: 'lamp', lamp: 'table', lampAt: [-2.32, TOP, 5.62], aim: B.toArray(), probe: [B.x, B.y + 0.1, B.z + 0.4], dress }); K.items.hanging.pivot.visible = false; K.items.chair.visible = false; K.items.dust.visible = false; K.items.lamp.rotation.y = 2.2; F.grade.tint = [0.98, 1, 1.05]; F.grade.gain = 1.38; F.grade.saturation = 0.94;
    F.noGlass(true); hands = createHands({ scale: F.M, gloves: 'bare' }); F.scene.add(hands.root);
    mat = new THREE.MeshStandardMaterial({ color: '#d9cdb4', roughness: 0.85 }); thread = [0, 1].map(() => { const m = new THREE.Mesh(new THREE.BufferGeometry(), mat); m.castShadow = true; m.frustumCulled = false; F.scene.add(m); return m; });
    { const m = F.motion, own = m.update; m.update = function (...a) { own.apply(this, a); const p = this.rig.pose, [one, two, up] = fling, k = Math.max(0.6 * one, two); if (k > 0) { p.open[1] = Math.max(p.open[1], k); p.flap[1] = 0.5 * one + up * two; p.sweep[1] = SWEEP * k; p.twist[1] = TWIST * Math.max(one, two); p.roll += 0.05 * two; } }; }
    F.body(228); F.gaze(262, 10); F.mode('idle');
  },
  start() { hands.reset(); },                                                     // the sleeves are laid afresh on arms that are where they belong
  frame(F, t, dt, k) {
    F.ball.copy(B); K.tilt(0, 0); K.update(t, dt); K.lights.lamp.intensity *= DIM; K.lights.fill.intensity *= DIM; reelAt(t);
    // where the knot is: it lives in the plane of her left wing
    const rig = F.motion.rig, W = rig.wing[0]; F.bird.bird.updateMatrixWorld(true); knot.set(0.043, 0.057, rig.fit.hug(0.043, 0.057) + 0.030).applyMatrix4(W).applyMatrix4(F.bird.bird.matrixWorld);
    // Tansy: looks at the lamp, at the hands; is spoken to; says what she thinks of it; and has nothing to do with the reel
    F.once(0.55, () => F.gaze(206, -26, 8)); F.once(1.35, () => F.gaze(250, 8, -4)); F.once(2.05, () => F.gaze(190, -20, -10)); F.once(2.42, () => { F.gaze(157, 16, 9); F.blink(); }); F.once(3.44, () => { F.turn(204); F.gaze(159, 13, 0); });
    for (const s of [3.56, FLICK]) F.once(s, () => { const m = F.motion.s; m.lift.v += 0.16; m.tail.v += 3; });
    // the good wing: up and half out on the first word, then flung right out on the last, its blue side to us; that is the one that finds the reel
    fling = [ease(t, 3.52, 3.60) * (1 - ease(t, 3.68, 3.84)), ease(t, FLICK, FALL) * (1 - ease(t, 4.17, 4.44)), lerp(0.80, -0.05, ease(t, FALL - 0.10, FALL + 0.02)) + 0.40 * ease(t, FALL + 0.03, FALL + 0.17)];   // up, down on the reel, off it again and away
    F.once(4.60, () => { F.turn(230); F.gaze(268, -8, 4); }); F.once(4.98, () => F.gaze(284, -14, 10)); F.once(5.62, () => { F.gaze(160, 14, 0); }); F.once(6.16, () => F.blink());
    // the hands: the left one steadies her from behind, the right one draws the thread tight and then stays where it is
    const pull = ease(t, -0.8, 0.9) * (1 - 0.55 * ease(t, 1.05, 1.5)) + 0.65 * ease(t, 1.55, KNOT), off = 0.035 + 0.085 * pull, tr = 0.0025, still = 1 - 0.7 * ease(t, KNOT, 2.6), up = 0.05 * ease(t, FLICK - 0.02, FLICK + 0.12) * (1 - ease(t, 4.9, 5.8));
    if (t < 2.6) hold.copy(knot); const p = hold.clone().add(new V(0.62, 0.90, -0.10).multiplyScalar(off + 0.04 + up * 0.6)).add(new V(wander(t * 2.1, 1), wander(t * 1.8, 2), wander(t * 2, 3)).multiplyScalar(tr * still));
    hands.R.set({ at: p, anchor: 'pinch', dir: new V(-0.80, -0.22, 0.42), palm: new V(-0.30, -0.90, -0.10), pose: { pinch: 1 }, elbow: new V(B.x + 1.9, B.y + 0.80, B.z - 0.45) });
    const back = B.clone().add(new V(0.40, -0.33, 0.12)).add(new V(1, 0.3, -0.4).multiplyScalar(up * 0.7)).add(new V(wander(t * 1.4, 5), wander(t * 1.6, 6), 0).multiplyScalar(tr * still));
    hands.L.set({ at: back, anchor: 'palm', dir: new V(-0.90, 0.02, -0.22), palm: new V(-0.35, -0.20, -0.90), pose: { cup: 1 }, elbow: new V(B.x + 1.7, B.y - 0.30, B.z + 0.55) }); hands.update(dt);
    // two ends of thread: one in her fingers, one hanging
    const a = hands.R.pinch, mid = knot.clone().lerp(a, 0.5).add(new V(0, -0.02 * (1 - pull), 0)); thread[0].geometry.dispose(); thread[0].geometry = new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(knot, mid, a), 24, 0.0021, 6); thread[1].geometry.dispose(); thread[1].geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([a.clone(), a.clone().add(new V(0.02, -0.05, 0.03)), a.clone().add(new V(0.015, -0.17, 0.11)), a.clone().add(new V(-0.05, -0.27, 0.19)).setY(TOP + CLOTH + 0.004)]), 40, 0.0021, 6);
    const e = ease(k, -0.25, 1.2), c = new V(B.x + lerp(0.02, -0.04, e), B.y + lerp(0.16, 0.10, e), B.z + lerp(2.10, 1.78, e)); F.look(c, [B.x + 0.06, B.y - 0.14, B.z], { fov: 25, x: 0.0, y: -0.02, blur: 0.6, focus: c.distanceTo(knot), hand: 0.1 });
  },
};
