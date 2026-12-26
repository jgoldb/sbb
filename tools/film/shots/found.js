// Tansy on the pebbles without her glass: wet, one wing hanging wrong, and in no mood for it. Lantern light comes over her from the side, then a gloved hand,
// which waits until she has finished, and comes in from below. Lengths here are Oda's metres; M of them make a unit, as next to the float.
import * as THREE from 'three';
import beach, { shingle, grit, weed, hurt, droop } from './tideline.js';
import { createHands } from '../sets/oda.js';
import { ease, wander } from '../rig.js';

const V = THREE.Vector3, D = Math.PI / 180, M = 2.86, lerp = (a, b, k) => a + (b - a) * k;
const height = (x, z) => 0.012 * Math.sin(x * 5 + 1) * Math.cos(z * 4) + 0.02 * Math.exp(-((x + 0.35) ** 2 + (z + 1.15) ** 2) / 0.05) - 0.03 * Math.max(0, -z - 1.6);
const BIRD = [-0.085, -0.80], AZ = 28;

/** The bare fingers lie here in the hard light of the lantern, much nearer than in `splint`: there the knit showed through the skin as lumps. Fine lines, a crease at the last joint, a redder tip; the colour a little less orange, because the lantern is more so. */
function skinOf(m, scale) {
  const was = m.onBeforeCompile, key = m.customProgramCacheKey(); m.onBeforeCompile = (s, r) => { was(s, r); const put = (x, y) => { if (!s.fragmentShader.includes(x)) console.error('skinOf: the hand in sets/oda.js has changed: ' + x); s.fragmentShader = s.fragmentShader.replace(x, () => y); };
    put('void main() {', `float crease(vec3 p) { float x = -p.x, q = x > .021 ? .158 : x > -.005 ? .1706 : x > -.0305 ? .1598 : .1325, d = p.y - q + .0008 * sin(x * 900.) + 9. * (x - (x > .021 ? .0337 : x > -.005 ? .0085 : x > -.0305 ? -.0184 : -.0425)) * (x - (x > .021 ? .0337 : x > -.005 ? .0085 : x > -.0305 ? -.0184 : -.0425));
        return exp(-pow(d / .0007, 2.)) + (.25 + .5 * fract(q * 977.)) * exp(-pow((d + .0021) / .0006, 2.)) + .25 * fract(q * 613.) * exp(-pow((d - .0024) / .0005, 2.)); }
      float skinH(vec3 p, vec3 w) { return .00010 * cloth(tSkin, p * 1.6, vec2(0.), w).g - .00020 * crease(p); }
      void main() {`);
    put('vec3(.42, .235, .17) * cloth(tSkin, vRp, vCuv, cw).r', 'mix(vec3(.37, .235, .175), vec3(.42, .215, .165), smoothstep(.150, .186, vRp.y)) * (.90 + .16 * cloth(tSkin, vRp, vCuv, cw).r + .20 * (mac - .5)) * (1. - .24 * crease(vRp))');
    put('mix(uBump, uBump * .25, bare)', 'uBump * (1. - bare)'); put('* k; vec3 sx', `* k + bare * ${scale.toFixed(3)} * (vec2(skinH(vRp + ax, cw), skinH(vRp + ay, cw)) - skinH(vRp, cw)); vec3 sx`); };
  m.customProgramCacheKey = () => key + '|shore'; m.needsUpdate = true;
}

export default {
  world: 'estuary', mood: 0, wake: 0, clock: 17, settle: 30, sub: 16,
  wing: { open: 0.27, flap: 0, wrist: 0, twist: 0, down: 22, out: 27, roll: 18 },
  async setup(F) {
    F.noStage(); F.noGlass(false); for (const o of F.world.root.children) if (/^(wreck|planks|rubble|pier|wave|spray|gulls|needle|skerry|beam|stacks|arch|cliff)/.test(o.name)) o.visible = false;
    const S = this, g = S.g = new THREE.Group(); g.position.set(-150, -69.7, 95); g.rotation.y = -AZ * D; F.scene.add(g); g.updateMatrixWorld(true);
    S.at = (x, y, z) => new V(x, y, z).multiplyScalar(M).applyMatrix4(g.matrixWorld); S.dir = (x, y, z) => new V(x, y, z).applyAxisAngle(new V(0, 1, 0), g.rotation.y);
    const fan = (d) => d * 0.45 + 0.1, away = (x, z, r) => Math.hypot(x - BIRD[0], z - BIRD[1]) < 0.012 + r * 0.7;
    S.pebbles = shingle({ unit: M, height, seed: 8, wet: 0.5, avoid: away, bands: [{ z0: 0.45, z1: 1.35, half: fan, step: 0.0135, size: [0.010, 0.058], detail: 5, layers: 2, cast: true }, { z0: 1.35, z1: 3.4, half: fan, step: 0.024, size: [0.016, 0.075], detail: 2, layers: 2, cast: true }, { z0: 3.4, z1: 9, half: fan, step: 0.05, size: [0.03, 0.10], detail: 1 }] });
    // where the hand slides in, the stones lie a little deeper: none may stand up between its fingers
    { const m = new THREE.Matrix4(); for (const o of S.pebbles.root.children) for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m); const e = m.elements, x = e[12] / M, z = e[14] / M, top = e[13] / M + Math.hypot(e[4], e[5], e[6]) / M, lim = height(x, z) + 0.017; if (x > -0.20 && x < 0.03 && z > -0.80 && z < -0.70 && top > lim) { e[13] -= (top - lim) * M; o.setMatrixAt(i, m); } } }
    g.add(S.pebbles.root, grit({ unit: M, height, x: [-6, 6], z: [-12, 0.2], seg: [160, 160] }), weed([[-0.24, -0.93, 7, 0.16, 0.26], [0.10, -1.12, 8, 0.2, 0.3], [-0.42, -1.5, 9, 0.3, 0.4], [0.5, -1.9, 9, 0.3, 0.4]], height, M, 5, 0.3));
    g.add(beach.veil(-150, [0.33, 0.355, 0.38], 0.86), beach.veil(-900, [0.36, 0.38, 0.40], 0.8), beach.pewter([0.33, 0.35, 0.37])); g.children.at(-1).position.y = -0.25;
    const L = S.lamp = new THREE.SpotLight(new THREE.Color(1, 0.50, 0.18), 1, 0, 1.08, 0.35, 2); L.target.position.set(0.02 * M, 0.02 * M, -0.86 * M); g.add(L.target); L.castShadow = true; L.shadow.mapSize.set(4096, 4096); // one wide cone: the six faces of a point light's shadow left thin black seams on glove and wing
    L.shadow.camera.updateProjectionMatrix(); L.shadow.camera.near = 0.15; L.shadow.camera.far = 14; L.shadow.normalBias = 0.004; L.shadow.radius = 4; g.add(L);
    S.hands = createHands({ scale: M, gloves: 'bare', cell: 0.0013, fur: 9, arm: 0.44, long: 0.469 }); F.scene.add(S.hands.root); S.hands.R.visible = false; S.hands.L.root.traverse((o) => { if (o.isMesh && !o.isSkinnedMesh) o.castShadow = false; }); // its cuff threw a hard black spot on the wrist
    skinOf(S.hands.L.hand.mesh.material, M);
    hurt(F, (p) => { const t = S.now, b = 0.010 * Math.sin(t * 5.2), cross = ease(t, 2.9, 3.2) * (1 - ease(t, 4.3, 4.9)), jolt = cross * 0.05 * Math.sin(t * 34) * Math.max(0, F.level('tansy') - 0.1), hold = ease(t, 5.35, 5.85);
      p.pitch += -0.16 - 0.10 * cross + b * 0.5; p.roll += 0.13 - 0.05 * cross; p.lift += -0.016 + 0.012 * cross; p.headUp += -0.010 + 0.016 * cross; p.headFwd += 0.020 * cross;
      F.motion.out.ruffle = 0.05; F.motion.out.puff = 0.02 + 0.45 * cross; const w = S.wing; p.open[0] = w.open + 0.05 * cross + 0.4 * b + 0.3 * jolt; p.flap[0] = w.flap; p.wrist[0] = w.wrist; p.twist[0] = w.twist; p.sweep[0] = 0; p.bend[0] = 0; S.drop = { down: w.down * (1 - 0.35 * hold) - 5 * cross + 60 * b, out: w.out + 6 * cross + 90 * jolt, roll: w.roll };
      p.open[1] = 0.03 + 0.30 * cross + 0.35 * hold; p.flap[1] = 0.10 * cross + 0.30 * hold + jolt * 2; p.tailSpread = 0.15 + 0.5 * cross; p.tailPitch += 0.10 - 0.22 * cross; }, (rig) => droop(rig, S.drop));
    // her eye is a wet ball: seen edge on it would mirror the whole pale sky and look blind
    F.bird.root.traverse((o) => { const m = o.material; if (o.name !== 'parts' || !m) return; const was = m.onBeforeCompile; m.onBeforeCompile = (s, r) => { was(s, r); s.fragmentShader = s.fragmentShader.replace('material.roughness = roughnessFactor;', 'material.roughness = roughnessFactor; material.specularF90 = .22;'); }; m.customProgramCacheKey = () => 'bird-parts-shore'; m.needsUpdate = true; });
    F.params.aoRadius = 0.12; F.body(AZ + 216); F.gaze(AZ + 250, -8, 6); // set already while the world settles, or the first frame catches her turning
  },
  start(F) { F.body(AZ + 216); this.frame(F, 0, 0, 0); },
  frame(F, t, dt, k) {
    this.now = t; const S = this, ground = height(...BIRD) + 0.012, under = ease(t, 5.38, 6.2), up = 0.030 * ease(t, 6.05, 7.4), lift = 0.026 * ease(t, 5.45, 6.0) + up; // the fingers raise her as they come beneath her, then the whole hand goes up
    F.ball.copy(S.at(BIRD[0], ground + 0.4655 / M + lift, BIRD[1])); F.lean = S.dir(0.05, 1, 0.03).normalize(); F.mode('idle');
    // where she looks: at the light, up at whoever is behind it, down at the hand, up again
    const g = (s, az, up, tilt = 0) => F.once(s, () => F.gaze(AZ + az, up, tilt)); g(0, 250, -8, 6); g(0.42, 148, 0); g(1.25, 150, 16, -12); g(2.15, 154, 21, 6); g(2.85, 146, 13, -4); g(4.35, 150, -22, 6); g(4.95, 150, 17, -8); g(5.65, 150, -26, 4); F.once(2.1, () => F.blink()); F.once(4.7, () => F.blink());
    // the lantern: carried in from the right, set down at 1.1 s, out of the picture
    const come = ease(t, -0.6, 1.1), f = 1 + 0.05 * Math.sin(t * 11.3) + 0.04 * Math.sin(t * 17.9 + 1) + 0.03 * wander(t * 5); S.lamp.position.set(lerp(1.05, 0.52, come), lerp(0.78, 0.54, come) + 0.01 * Math.sin(t * 6) * (1 - come), lerp(-0.24, -0.34, come)).multiplyScalar(M); { const i = S.n = ((S.n ?? 0) + 1) % 8, r = 0.034 * Math.sqrt((i + 0.5) / 8), a = i * 2.39996; S.lamp.position.add(new V(Math.cos(a) * r * 0.6, Math.sin(a) * r, Math.cos(a) * r * 0.8).multiplyScalar(M)); } // a globe, not a point: every moment another spot of it, so the shutter makes the shadows soft
    S.lamp.intensity = 13 * f * lerp(0.55, 1, come);
    // the hand comes to rest on the stones, turns a little while she speaks. Then it lies down flat, comes along the ground on our side of the hanging wing, goes in under her, and closes only when she stands in it
    const rest = ease(t, 0.1, 1.25), say = F.level('oda'), low = ease(t, 4.75, 5.35), near = ease(t, 4.6, 5.75), shut = ease(t, 6.08, 6.62);
    const p = [lerp(lerp(lerp(0.42, 0.215, rest), 0.125, near), BIRD[0] + 0.045, under), lerp(lerp(0.09, 0.034, rest), 0.037, low) + up + 0.0025 * say + 0.0012 * Math.sin(t * 1.7), lerp(lerp(lerp(-0.74, -0.765, rest), -0.732, near), -0.795, ease(t, 5.7, 6.25))];
    S.hands.L.set({ at: S.at(...p), anchor: 'palm', dir: S.dir(-1, lerp(lerp(-0.10, -0.05, low), 0.02, shut), lerp(-0.16, -0.12, low)), palm: S.dir(-0.1, 1, lerp(0.42, 0.10, low)), pose: { rest: 1 - low, flat: 0.25 * say + low * (1 - shut), cup: 0.3 * (1 - low) + 1.1 * shut }, elbow: S.at(p[0] + 0.30, p[1] + 0.04, p[2] - 0.13 + 0.05 * under) }); S.hands.update(dt);
    F.scene.environmentIntensity = 0.85; F.grade.gain = 1.35;
    F.look(S.at(0.02 - 0.02 * k, 0.165 - 0.01 * k, 0.0 - 0.05 * k), S.at(0.0, 0.062 + 0.008 * k, -0.80), { fov: 17.5, hand: 0.16, blur: 0.75, focus: S.at(BIRD[0], 0.1, BIRD[1] + 0.03), seed: 6 });
  },
};
