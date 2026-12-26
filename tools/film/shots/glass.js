// The gather, the breath, the sphere.
import { workshop, gather } from '../sets/workshop.js';
import { createOda } from '../sets/oda.js';
import { ease } from '../rig.js';
import * as THREE from 'three';
const lerp = (a, b, k) => a + (b - a) * k, AX = new THREE.Vector3(0.775, 0.085, -0.62).normalize();
let W, G, B, oda, feet;
/** With her head over the pipe the stand of the coat collar looks out behind the scarf and catches the fire: its back goes in under the wool. */
function tuck(root) { root.traverse((o) => { const p = o.geometry?.attributes.position; if (p?.count !== 730) return; for (let i = 0; i < p.count; i++) { const k = ease(p.getZ(i), -0.02, 0.06) * ease(p.getY(i), 1.402, 1.43); p.setXYZ(i, p.getX(i) * (1 - 0.3 * k), p.getY(i) - 0.02 * k, p.getZ(i) * (1 - 0.36 * k)); } p.needsUpdate = true; o.geometry.computeVertexNormals(); }); }
/** Smooth curve through [t, value] pairs. */
const curve = (K) => ({ at(t) { if (t <= K[0][0]) return K[0][1]; const i = K.findIndex((q) => q[0] > t); if (i < 0) return K.at(-1)[1]; const s = (j) => { const a = K[Math.max(0, j - 1)], b = K[Math.min(K.length - 1, j + 1)]; return (b[1] - a[1]) / (b[0] - a[0]); }, a = K[i - 1], b = K[i], h = b[0] - a[0], x = (t - a[0]) / h; return (2 * x ** 3 - 3 * x * x + 1) * a[1] + (x ** 3 - 2 * x * x + x) * h * s(i - 1) + (3 * x * x - 2 * x ** 3) * b[1] + (x ** 3 - x * x) * h * s(i); } });
const heat = curve([[0, 1.25], [2.4, 1.08], [3.2, 0.82], [4, 0.52], [5, 0.26], [6, 0.02], [7, -0.25], [8, -0.4]]);
export default {
  world: 'estuary', mood: 0.1, settle: 4,
  setup(F) {
    F.indoors({ float: false });
    W = workshop(F, { furnace: [-0.6, 0.35, -8] });
    B = W.backdrop(0.075); G = gather(F, { axis: AX.toArray(), mouth: W.mouth, wallZ: -8 });
    // Oda at the other end of the pipe. Her feet go where they must for the pipe to end in the glass
    oda = createOda({ scale: F.M, gloves: 'bare', ground: () => feet?.y ?? -4 }); F.scene.add(oda.root); tuck(oda.root); feet = new THREE.Vector3(3.5, -4, -2.2);
    const back = new THREE.SpotLight('#ff8a3c', 240, 0, 0.6, 0.8, 2); back.position.set(2.7, 2.0, -6.6); back.target.position.set(3.0, 0.3, -2.4); F.scene.add(back, back.target);   // the fire, on the edge of cheek, cap and shoulder
    Object.assign(F.grade, { exposure: 0.9, contrast: 1.05, saturation: 1, bloom: 0.09, vignette: 0.25 });
  },
  start(F) { for (let i = 0; i < 240; i++) oda.update(1 / 60); },                // the coat hangs still before the first frame
  frame(F, t, dt, k) {
    const u = G.u, b = Math.max(0, t - 2.45);
    // the bubble: a small one at once, then the glass gives way, then it is done
    const g = ease(b, -0.35, 3.1), ri = 0.474 * g, R0 = 0.264, R = Math.cbrt(R0 ** 3 + ri ** 3);
    u.uRi.value = ri; u.uR.value = R; u.uStretch.value = lerp(1.28, 1, ease(g, 0, 0.8)); u.uC.value = lerp(0.24, 0, ease(g, 0, 1)); u.uCi.value = u.uC.value + 0.03 * (1 - g);
    u.uSpin.value = t * 1.9; u.uHeat.value = heat.at(t); u.uGreen.value = ease(t, 4.6, 7); u.uLump.value = 1 - 0.93 * g; u.uNeck.value = lerp(0.085, 0.06, g);
    const puff = 0.9 * ease(t, 2.05, 2.5) * (1 - ease(t, 4.6, 5.6)), tip = AX.clone().multiplyScalar(0.66);
    for (let i = 0; i < (feet.done ? 1 : 6); i++) { oda.place(feet.toArray(), 231); oda.blow({ tip, spin: t * 1.9 * 57.2958, breath: Math.max(puff, 0.55 * ease(t, 1.3, 2.2) * (1 - ease(t, 2.4, 3))) }); oda.update(feet.done ? dt : 0); if (!feet.done) feet.add(AX.clone().multiplyScalar(0.66 + 3.43).sub(oda.point('lips'))); } feet.done = true;
    const s = (1 - 0.8 * g) * 0.05; u.uSag.value.set(0, -1, 0).applyQuaternion(G.quaternion.clone().invert()).setY(0).multiplyScalar(s * (1 + 0.15 * Math.sin(t * 1.9)));
    G.light.intensity = 9 * Math.exp(-3.2 * (1 - u.uHeat.value)); W.frame(t);
    F.look([0.62 - 0.18 * k, 0.22 - 0.06 * k, 2.95 - 0.12 * k], [0, 0, 0], { fov: 27, x: -0.47, y: -0.05, hand: 0.1, blur: 4.2 });
    B.render(); G.render();
  },
};
