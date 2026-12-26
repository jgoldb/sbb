// Low over the water in the last gale. Sallow Light turns on its point; far out there is one warm light on a boat. It is there, it is there again,
// and at 6.7 s a sea comes between and when the beam goes over the place there is only water.
import { gale } from '../sets/gale.js';
const T0 = 65.6, EYE = [200, 0], BOAT = [176.5, -148.2], LAMP = [262, 72, -620], D = Math.PI / 180;   // hour and places picked by trying many: when the seas hide the boat is no accident
let G, eye;
export default {
  world: 'estuary', mood: 0, sub: 12,
  async setup(F) {
    G = await gale(F, { boat: true, lamp: LAMP, landTurn: 16, foamAt: [EYE[0], -125], phase: Math.atan2(BOAT[0] - LAMP[0], -(BOAT[1] - LAMP[2])) / D - (T0 + 7.72) * 360 / 11.2 });
    F.look([EYE[0], 8, 0], [EYE[0], 5, -100], { fov: 30 }); eye = null;
  },
  start() { G.warm(T0); },
  frame(F, t, dt) {
    const T = T0 + t, s = G.at(EYE[0], EYE[1], T), b = G.at(BOAT[0], BOAT[1], T), c = G.craft;
    F.look([EYE[0], s.y * 0.85 + 5.5, 0], [EYE[0] - 26 + 1.2 * t, 24, -600], { fov: 30, hand: 0.55, roll: s.nx * -5 + 0.8, seed: 3 });
    c.position.set(BOAT[0], b.y + 0.1, BOAT[1]); c.rotation.set(b.nz * 0.9, 1.15 + 0.12 * Math.sin(t * 0.7), -b.nx * 1.1 + 0.1 * Math.sin(t * 2.1), 'YXZ'); c.updateMatrixWorld();
    const there = t < F.marks.boatOut + 0.12; c.visible = there; G.craftGlow.uPow.value = there ? 1 : 0; G.seaU.uBoat.value.set(BOAT[0], b.y + 5, BOAT[1], there ? 1 : 0);
    G.update(T, t > 0 ? dt : 0); F.grade.gain = 1.38; F.grade.contrast = 1.24; F.grade.saturation = 1.05;
  },
};
