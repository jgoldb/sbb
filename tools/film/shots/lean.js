// The house leans. Three set-ups: the wall with everything on it (0), the tea and the bird (CUT_B), the way to the door (CUT_C).
// The camera stays level with the sea; the room tips round it.
import { createKitchen } from '../sets/kitchen.js';
import { ease } from '../rig.js';
const lerp = (a, b, k) => a + (b - a) * k, CUT_B = 3.0, CUT_C = 4.9, ROLL = 4.4, X0 = -2.1, A = 1.15, EDGE = 2.0, G = 28;
const T1 = ROLL + Math.sqrt(2 * (EDGE - X0) / A), V1 = A * (T1 - ROLL), LAND = 2.03, T2 = T1 + Math.sqrt(2 * (3.42 - LAND) / G), X2 = EDGE + V1 * (T2 - T1), HOP = 0.15, T3 = T2 + HOP;
/** Where the float is. It rolls the length of the shelf, drops on the quilt, sinks in, hops once and rolls on to the door. */
function float(t) {
  if (t < ROLL) return [X0, 3.42, 0.62];
  if (t < T1) { const x = X0 + 0.5 * A * (t - ROLL) ** 2; return [x, 3.42, 0.62 + 0.10 * ease(x, -1.5, 2)]; }
  if (t < T2) return [EDGE + V1 * (t - T1), 3.42 - 0.5 * G * (t - T1) ** 2, 0.72 + 0.35 * (t - T1)];
  const u = t - T2, x = X2 + 1.25 * u + 0.10 * u * u, z = 0.72 + 0.35 * (T2 - T1) + 0.16 * ease(u, 0, 1.6); if (x > 5.55) { const q = (x - 5.55) / 1.5; return [x, Math.max(0.5, LAND - 0.5 * G * q * q), z]; }
  return [x, LAND + (t < T3 ? 0.09 * 4 * (u / HOP) * (1 - u / HOP) : 0) - 0.05 * Math.exp(-((u / 0.035) ** 2)), z];
}
const leanAt = (t) => 6.5 * ease(t, 1.6, 4.5) + 3 * ease(t, 4.3, 7.6);

export default {
  world: 'estuary', mood: 0.3, clock: 3,
  async setup(F) {
    this.K = await createKitchen(F, { light: 'morning' }); this.K.items.hanging.pivot.visible = false;
    F.ball.set(...float(0)); F.pose(185, { turn: 45 }); F.body(180);
  },
  frame(F, t, dt) {
    const K = this.K, a = leanAt(t); K.tilt(a, 0); K.update(t, dt); F.roll(float(t), dt); const g = F.g.sim.ground, air = (t > T1 + 0.05 && t < T2) || (t > T2 + 0.03 && t < T3 - 0.03); g.on = !air; g.nx = g.nz = 0; g.ny = 1; F.g.sim.s[14] = air ? (t < T2 ? t - T1 : t - T2) : 0;
    if (t < ROLL) F.mode('idle'); else F.mode('play');
    // the pencil goes first, and touches the glass
    { const p = K.items.pencil, s = 0.5 * 1.38 * Math.max(0, t - 3.55) ** 2, x = Math.min(-2.72 + s, X0 - 0.135 + 0.02 * ease(t, ROLL, ROLL + 0.5)); p.position.x = x; p.rotation.set(Math.PI / 2, 0, 0); p.children.forEach((c) => (c.rotation.y = -(p.position.x + 2.72) / 0.0145)); }
    F.once(0.7, () => F.gaze(120, 2)); F.once(1.9, () => F.gaze(250, -12, 8)); F.once(2.7, () => F.gaze(254, -20, -8)); F.once(3.55, () => F.gaze(106, 10, 4)); F.once(4.05, () => F.gaze(196, 8, 10)); F.once(4.22, () => F.blink());
    { const c = F.plan.cue; F.once(c.from - 0.16, () => F.gaze(84, 24, 7)); F.once(c.to + 0.12, () => F.gaze(96, -4)); }   // lifts her head to call, wherever the call falls; then looks where she is going
    const r = K.roll(0);
    if (t < CUT_B) { const k = t / CUT_B; F.look([0.55, 3.75, lerp(6.9, 6.5, k)], [0.55, 3.72, 0.4], { fov: 36, hand: 0.05, blur: 0.12, focus: [-2.1, 3.4, 0.6], roll: r }); }
    else if (t < CUT_C) { const k = (t - CUT_B) / (CUT_C - CUT_B); F.look([lerp(-3.62, -3.5, k), 4.25, 2.7], [-2.52, 3.33, 0.62], { fov: 25, hand: 0.05, blur: 0.5, focus: [-2.3, 3.4, 0.7], roll: r }); }
    else { const k = ease(t, CUT_C - 1.2, 9.6), x = lerp(-0.6, 3.0, k), q = ease(t, 6.2, 8.8); F.look([x, lerp(3.5, 3.1, q), lerp(5.6, 7.1, q)], [x + 0.6, lerp(3.45, 3.12, q), 0.5], { fov: 36, hand: 0.08, blur: 0.2, focus: F.ball, roll: r }); }
  },
};
