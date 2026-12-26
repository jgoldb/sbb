// Tansy alone in it. Hardly a speck against cloud and sea; then the beam comes round and she is the only colour in the world. She calls. A gust takes
// the left wing and she is gone, over and over, down into the dark. The hit runs in slow motion: the shot has its own clock, w(t).
import * as THREE from 'three';
import { gale } from '../sets/gale.js';
import { ease, wander } from '../rig.js';

const T0 = 24, D = Math.PI / 180, V = (x, y, z) => new THREE.Vector3(x, y, z), clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), S = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
const HIT = 3.5, rate = (t) => 1 - 0.74 * S(HIT + 0.02, HIT + 0.12, t) * (1 - S(HIT + 0.75, HIT + 1.35, t)), STEP = 1 / 480, clock = [0]; for (let i = 0; i < 6.5 / STEP; i++) clock.push(clock[i] + rate(i * STEP) * STEP);
const w = (t) => { if (t <= 0) return t; const x = t / STEP, i = Math.min(clock.length - 2, Math.floor(x)); return clock[i] + (clock[i + 1] - clock[i]) * (x - i); }, WH = w(HIT);
const LAMP = [-330, 70, 215], START = V(0, 24, 0), GO = V(-4.2, 0, 0.7);
// where she is at w: holding her own against it, just, in jerks; then thrown
const held = (u, o = V(0, 0, 0)) => o.set(START.x + GO.x * u + 0.30 * wander(u * 2.3, 1) + 0.10 * wander(u * 6.1, 2), START.y + 0.34 * wander(u * 1.9, 3) + 0.13 * wander(u * 5.3, 4) - 0.02 * u, START.z + GO.z * u + 0.22 * wander(u * 2.1, 5));
const where = (u) => { const p = held(Math.min(u, WH + 0.10 * (1 - Math.exp(-Math.max(0, u - WH) / 0.10)))); const f = Math.max(0, u - WH); if (f > 0) { const g = f - (1 - Math.exp(-5 * f)) / 5; p.x += 13 * g + 0.6 * (1 - Math.exp(-9 * f)); p.y += 0.22 * (1 - Math.exp(-8 * f)) - 6.5 * f * f - 2.0 * g; p.z -= 24 * g; } return p; };
let G, sun, rim, gust;
// The gust, made visible: a torn streak of spray, hardly thicker than she is, that comes down the wind into her at the hit and breaks on her.
// Everything in it is a thread lying along its own flight: the stream (iB.w < .62), what splashes off her (< .94), and a few rags of finer spray.
const GUST_V = /* glsl */`uniform vec3 uHitAt, uGo; uniform float uF, uLitUp; attribute vec4 iA, iB; varying vec2 vC; varying float vA, vRag, vSeed; varying vec3 vI;
float g(float a, float b) { return sqrt(-2.0 * log(max(a, 1e-4))) * cos(6.2831853 * b); }
void main() { vC = position.xy; vSeed = iB.z; vRag = 0.0; vA = 0.0; vec3 P, v, side = normalize(cross(uGo, vec3(0.0, 0.0, 1.0))), deep = cross(side, uGo); float wide, len;
  bool splash = iB.w >= 0.62 && iB.w < 0.94; vRag = iB.w >= 0.94 ? 1.0 : 0.0;
  if (!splash) { float late = iA.x * iA.x * 0.15 - 0.010, sp = 19.0 * (0.8 + 0.45 * iA.y), run = sp * (uF - late), th = 0.016 + 0.070 * iA.x, knot = sin(iA.x * 23.0) * 0.045 + sin(iA.x * 57.0 + 1.0) * 0.022, torn = smoothstep(0.30, 0.62, 0.5 + 0.5 * sin(late * 260.0 + 4.0 * iA.z)); // it comes in shreds
    float past = max(run, 0.0), open = 1.0 + 1.1 * past; P = uHitAt + uGo * run + (side * (g(iA.z, iA.w) * th + knot) + deep * g(iB.x, iB.y) * 0.10) * open; P.y -= past * past * 0.03; v = uGo * sp; vA = smoothstep(-4.5, -1.5, run) * exp(-past * 1.9) * (0.35 + 0.65 * iB.x) * (0.12 + 0.88 * torn);
    wide = vRag > 0.5 ? 0.050 + 0.045 * iB.x : 0.0016 + 0.0032 * iB.y * iB.y; len = vRag > 0.5 ? 0.30 + 0.35 * iB.y : 0.035 + 0.11 * iA.w; if (vRag > 0.5) vA *= 0.15; }
  else { float tau = uF - 0.055 * iA.x * iA.x; if (tau < 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; } float an = 6.2831853 * iA.y, q = 2.2 + 6.5 * iA.z * iA.z, dr = 7.0, k = (1.0 - exp(-dr * tau)) / dr; vec3 o = normalize(side * cos(an) + deep * sin(an) * 0.8 - uGo * (0.55 - 0.9 * iA.w));
    v = o * q * exp(-dr * tau) + uGo * 15.0 * (1.0 - exp(-dr * tau)); P = uHitAt - uGo * 0.05 + o * 0.045 + o * q * k + uGo * 15.0 * (tau - k); P.y -= 3.0 * tau * tau; vA = smoothstep(0.0, 0.006, tau) * exp(-tau * 7.0) * (0.4 + 0.6 * iB.x); wide = 0.0014 + 0.0030 * iB.y * iB.y; len = 0.006 + length(v) * 0.0042 * (0.6 + 0.8 * iB.x); }
  vec3 V = normalize(P - cameraPosition), ax = v - V * dot(v, V); ax = normalize(ax); vec3 ay = normalize(cross(V, ax)); vec4 at = projectionMatrix * viewMatrix * vec4(P + ax * position.x * len + ay * position.y * wide, 1.0); vI = uLitUp * vec3(1.0, 0.86, 0.66) + vec3(0.035, 0.046, 0.060); gl_Position = at; }`;
const GUST_F = /* glsl */`uniform sampler2D uFoamT; varying vec2 vC; varying float vA, vRag, vSeed; varying vec3 vI;
void main() { float a = vA * (1.0 - vC.y * vC.y) * (1.0 - vC.x * vC.x); if (vRag > 0.5) { vec4 n = texture2D(uFoamT, vC * vec2(0.10, 0.045) + vSeed * vec2(7.3, 3.1)); a *= smoothstep(0.42, 0.80, n.b * 0.55 + n.a * 0.45); } if (a < 0.002) discard; gl_FragColor = vec4(vI * a, a * 0.7); }`;
export default {
  world: 'estuary', mood: 0, sub: 12,
  async setup(F) {
    G = await gale(F, { wind: 82, hs: 13, seed: 8, lamp: LAMP, land: 0, turn: 9.6, core: 0.016, race: 75, gust: 28, moon: [0.35, 0.40, -0.85], float: true, base: 95, cover: 0.62, spread: 130, yaw: 0, foamAt: [0, -120], hand: 0 });
    G.o.phase = Math.atan2(START.x + GO.x * 1.3 - LAMP[0], -(START.z - LAMP[2])) / D - (T0 + 1.32) * 360 / 9.6;
    F.noGlass(); F.look([0, 24, 24], [0, 24, 0], { fov: 34 }); await G.env(1.25);
    sun = new THREE.DirectionalLight(0xffdcae, 0); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -0.9, right: 0.9, top: 0.9, bottom: -0.9, near: 1, far: 20 }); sun.shadow.normalBias = 0.004; rim = new THREE.DirectionalLight(0x9fc0e6, 0.5); F.scene.add(sun, sun.target, rim, rim.target);
    const rig = F.bird.rig, solve = rig.solve.bind(rig), q = new THREE.Quaternion(), ax = V(0, 0, 0);
    rig.solve = () => {                                            // what the wind does to the pose the game gives her
      const p = rig.pose, u = w(F.t), f = u - WH, out = F.motion.out, fight = 1 - S(-0.02, 0.05, f);
      p.roll += fight * (0.30 * wander(u * 4.1, 7) + 0.10 * Math.sin(u * 23)); p.pitch -= fight * (0.42 + 0.16 * wander(u * 3.3, 9)); p.headPitch += fight * 0.05; p.tailYaw += 0.25 * wander(u * 5, 11); p.tailSpread = Math.max(p.tailSpread, 0.6);
      p.flap[0] += fight * 0.22 * wander(u * 7, 13); p.flap[1] -= fight * 0.22 * wander(u * 6.4, 14);
      if (f > -0.03) { const k = S(-0.03, 0.055, f), s = S(0.05, 0.5, f), sh = Math.sin(u * 47) * 0.12 * (1 - 0.5 * s);
        p.flap[0] += (1.62 - 0.55 * s + sh - p.flap[0]) * k; p.open[0] += (0.62 - 0.12 * s - p.open[0]) * k; p.wrist[0] += (1.25 + sh - p.wrist[0]) * k; p.twist[0] += (0.75 - p.twist[0]) * k; p.sweep[0] += (0.35 - p.sweep[0]) * k; p.bend[0] += (2.2 - p.bend[0]) * k;
        p.flap[1] += (0.55 + 0.5 * Math.sin(u * 19) - p.flap[1]) * k * 0.8; p.bend[1] += (-1.6 - p.bend[1]) * k * 0.7; p.headPitch += k * 0.25 * Math.sin(u * 9);
        if (f > 0) { const a = 10.5 * (f - (1 - Math.exp(-7 * f)) / 7) + 0.55 * S(0, 0.12, f); ax.set(0.55, 0.25, -0.85).normalize(); q.setFromAxisAngle(ax, -a); out.q.premultiply(q); q.setFromAxisAngle(V(0, 1, 0), 2.4 * f); out.q.premultiply(q); } }
      solve();
    };
    gust = { uHitAt: { value: where(WH) }, uGo: { value: V(0.95, -0.27, -0.16).normalize() }, uF: { value: -1 }, uLitUp: { value: 0 }, uFoamT: G.seaU.uFoamT };
    gust.mesh = G.mesh(G.many(620, G.plane, ['iA', 'iB']), new THREE.ShaderMaterial({ vertexShader: GUST_V, fragmentShader: GUST_F, uniforms: { uHitAt: gust.uHitAt, uGo: gust.uGo, uF: gust.uF, uLitUp: gust.uLitUp, uFoamT: gust.uFoamT }, ...G.add }), 12);
    F.body(GO.x < 0 ? 279 : 90); F.gaze(272, 4);
  },
  start(F) { G.warm(T0); F.body(279); },
  frame(F, t, dt) {
    const u = w(t), T = T0 + u, p = where(u), h = held(Math.min(u, WH + 0.05)), f = Math.max(0, u - WH); F.speed = rate(t);
    // the lens closes in on her at an even pace, stands off a little when she calls, and is left behind when she goes
    const d = 1.55 + 15 * Math.exp(-1.75 * t) * (1 - S(1.7, 2.3, t)) + 0.10 * t + 0.5 * S(HIT, HIT + 0.6, t), c = held(Math.max(0, Math.min(u, WH + 0.05) - 0.03)), aim = c.clone().lerp(p, 0.55 * S(HIT + 0.1, HIT + 1.0, t)); void h;
    F.look([c.x - 0.12 * d, c.y + 0.22 - 0.035 * d, c.z + 0.98 * d], [aim.x, aim.y + 0.03, aim.z], { fov: 34, hand: 1.4, seed: 5, x: 0.05 + 0.10 * S(0.9, 2.0, t), y: 0.03, roll: 4 * wander(t * 1.3, 6) + 7 * S(HIT, HIT + 0.2, t), blur: 0.22 * S(1.2, 2.0, t) * (1 - S(HIT + 0.4, HIT + 0.9, t)) });
    F.fly((x) => where(w(x)), { bank: -14 + 12 * wander(t * 2.2, 8), climb: 6 + 8 * wander(t * 1.7, 9) }); F.gaze(272 + (t > 1.9 && t < 3.3 ? 24 : 0), 4);
    if (t < 2.0) F.once(1.45, () => F.blink());
    const a = G.armAt(p.x, p.z), I = Math.max(Math.exp(-a * a / 0.022), 0.62 * S(1.05, 1.25, t)) * (1 - S(HIT + 0.95, HIT + 1.65, t)), away = 1 - 0.75 * S(6, 26, f * 24);
    sun.position.set(...LAMP).sub(p).normalize().multiplyScalar(8).add(p); sun.target.position.copy(p); sun.intensity = 3.3 * I * away; rim.position.copy(p).add(V(6, 7, -9)); rim.target.position.copy(p); rim.intensity = 0.55 * (1 - S(HIT + 0.8, HIT + 1.5, t));
    gust.uF.value = u - WH; gust.mesh.visible = u > WH - 0.3; gust.uLitUp.value = 0.50 * I;
    G.update(T, t > 0 ? dt * F.speed : 0); F.grade.gain = 1.28 * (1 - 0.75 * S(4.5, 5.25, t)); F.grade.contrast = 1.22; F.grade.saturation = 1.06; F.fade = t >= 5.27 ? 1 : 0.9 * S(4.95, 5.27, t);
  },
};
