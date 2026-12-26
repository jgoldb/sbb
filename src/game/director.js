// Plays the story scenes from src/story/story.js inside the live 3D world. The story names a kind of
// shot; this file holds what the camera does for it, scene by scene (FILM), with general framings (SHOTS)
// for anything not listed. Shots are plain functions of time, so a scene can be skipped at any point.
//
// A shot: { start(g), step(g, k, t), cam(g, k, t), ... } with k = 0..1 through the shot and t seconds.
//   parts    [{ to: share of the shot, start, step, cam }, ...]: several set-ups under one line; hard cuts between them
//   keep     goes on from the last shot instead of resetting the set
//   cut      cut hard into this shot, without the dip to black
//   dip      seconds of black at the start (default 0.35)
//   gain     exposure relative to the world's own
//   world    { id, mood, wake }: another place. It is built behind black while its line is being read
import { Vector3, Quaternion, Matrix4, MathUtils } from 'three';
import { S } from '../sim/stage.js';
import { Geese } from './diorama.js';
import { Speech } from './speech.js';

const { smootherstep: ease, lerp, clamp } = MathUtils;
const DEG = Math.PI / 180, DIP = 0.35;
const A = new Vector3(), B = new Vector3(), C = new Vector3(), Y = new Vector3(0, 1, 0);
const mix = (out, a, b, k) => out.set(lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k));
const at = (v, k) => (Array.isArray(v) ? lerp(v[0], v[1], k) : v);
const readingTime = (s) => (s ? 1.6 + s.split(/\s+/).length * 0.27 : 0);
/** Point in a compass direction (0 = -Z, 90 = +X), level distance d, height y. */
const from = (az, d, y) => [Math.sin(az * DEG) * d, y, -Math.cos(az * DEG) * d];

// ---------------------------------------------------------------- camera moves

/** Straight move from one framing to another. fov, blur and focus may change on the way: give pairs. */
const move = (p0, p1, l0, l1, fov, blur = 0, focus) => (g, k) => {
  const e = ease(k, -0.12, 1.12);
  mix(A, p0, p1, e); mix(B, l0, l1, e);
  g.camera.position.copy(A); g.camera.lookAt(B);
  g.lens(at(fov, e), at(blur, e), focus === undefined ? A.distanceTo(B) : at(focus, e));
};
/** Around the ball. az: compass bearing of the camera from the ball; h: height over its centre; y: height looked at; x: how far the ball stands right of the middle. */
const orbit = (az, r, h, y, fov, blur, x = 0) => (g, k) => {
  const e = ease(k, -0.1, 1.1), a = at(az, e) * DEG, R = at(r, e), b = g.ballWorld, s = at(x, e);
  g.camera.position.set(b.x + Math.sin(a) * R, b.y + at(h, e), b.z - Math.cos(a) * R);
  B.set(b.x - Math.cos(a) * s, b.y + at(y, e), b.z - Math.sin(a) * s); g.camera.lookAt(B);
  g.lens(at(fov, e), at(blur, e), g.camera.position.distanceTo(b) - 0.12);
};

// ---------------------------------------------------------------- the float and the bird

/** Turns the float so that nothing crosses the face. The band and the cord are two hoops at right angles; standing
 *  both on end, half turned to the lens, leaves a clear window between them. az: bearing of the camera from the ball;
 *  turn: 45 = window dead ahead; tip: leans the hoops off the upright; flip: hatch below instead of above. */
const N1 = new Vector3(0, 1, 0), N2 = new Vector3(Math.cos(1.25), 0.1, Math.sin(1.25)).normalize();
const LOCAL = new Matrix4().makeBasis(N1, N2.clone().addScaledVector(N1, -N2.dot(N1)).normalize(), N1.clone().cross(N2).normalize()).invert();
function pose(g, az, { turn = 45, tip = 8, flip = false } = {}) {
  const a = (az + turn) * DEG, q = g.sim.q;
  A.set(Math.sin(a), 0, -Math.cos(a)); C.set(0, flip ? -1 : 1, 0); B.crossVectors(C, A);
  q.setFromRotationMatrix(TM.makeBasis(A, B, C).multiply(LOCAL));
  A.set(Math.sin(az * DEG), 0, -Math.cos(az * DEG)); q.premultiply(QT.setFromAxisAngle(A, tip * DEG)).normalize();
}
const QT = new Quaternion(), TM = new Matrix4();

/** Turns the bird's body towards a compass bearing, at once. */
function body(g, az) { const m = g.birdBall.motion, f = -az * DEG; g.birdState.facing = m.yaw = f; m.yawV = 0; look(g, az); }
/** Turns only the head, the way birds do: one quick turn, then still. up in degrees. */
function look(g, az, up = 0, tilt = 0) { const e = g.birdBall.motion.gaze; e.ty = -az * DEG; e.tp = up * DEG; e.tr = tilt * DEG; e.next = 60; }
const blink = (g) => { g.birdBall.motion.blinkT = 0; };
/** Runs f once, when the shot passes time s. */
const once = (g, t, s, f) => { const k = `at${s}`; if (t >= s && !g.director.done1.has(k)) { g.director.done1.add(k); f(g); } };
/** No splint, both wings her own. mend() at the next reset puts it back. */
const healed = (g) => { g.birdBall.motion.splint = false; g.birdBall.rig.noSplint = true; };

/** Leans the ground without letting the ball go: for shots that keep it out of the picture. */
function tilt(g, x, z) { g.freeBall = true; g.sim.s[S.tx] = x; g.sim.s[S.tz] = z; }

/** Flies her. d: seconds of flight. The path is a function p(d, out), so every take is the same. */
function fly(g, path, d, { bank = 0, climb = 0 } = {}) {
  g.freeBall = true; g.birdState.mode = 'fly';
  path(d, g.ball); path(d + 0.05, A); path(Math.max(0, d - 0.05), B);
  g.vel.subVectors(A, B).divideScalar(0.1);
  const v = C.copy(g.vel).normalize(), side = A.crossVectors(v, Y).normalize();
  g.up.set(0, 1, 0).addScaledVector(side, Math.tan(bank * DEG)).addScaledVector(v, -Math.tan(climb * DEG)).normalize();
  g.ballWorld.copy(g.ball); g.birdBall.root.position.copy(g.ball);
}
/** Glass gone and no pieces in the air: for shots after the break, also when the break was skipped. */
function free(g) { g.birdBall.shatter(); g.birdState.mode = 'fly'; g.birdBall.update(3.3, g.birdState); g.freeBall = true; g.birdBall.motion.w.fly = 1; g.birdBall.motion.s.rise.x = 1; }
const line = (p, az, speed, rise = 0, sway = 0) => (d, o) => o.set(p[0] + Math.sin(az * DEG) * speed * d + Math.cos(az * DEG) * sway * Math.sin(d * 1.7), p[1] + rise * d + 0.10 * Math.sin(d * 2.6), p[2] - Math.cos(az * DEG) * speed * d + Math.sin(az * DEG) * sway * Math.sin(d * 1.7));
/** Camera that travels with her. az: bearing of the camera from the bird. */
const chase = (az, r, h, fov, blur, x = 0, y = 0.2) => orbit(az, r, h, y, fov, blur, x);

const still = (k) => (g) => { g.setWake(k); g.wake = k; };

// ---------------------------------------------------------------- general framings, by kind

export const SHOTS = {
  vista: { cam: {
    estuary: move([-60, -58, 120], [-52, -57, 112], [60, -46, -60], [64, -46, -60], 40),
    canyon: move([-4, 3, 6], [-3, 4.5, 5], from(-50, 200, -8), from(-34, 200, -4), 38),
    storm: move([-12, 3, 14], [-6, 9, 13], [40, 22, -200], [20, 40, -200], 44),
  } },
  debris: { cam: {
    estuary: move([8, -4.5, 8], [5.5, -3.2, 9.5], [-1, -0.8, -5], [-2, -0.2, -5], 40, 0.25),
    canyon: move([-9, -4, 7], [-6.5, -3, 9.5], [1, -0.6, -5], [2, 0, -6], 40, 0.25),
    storm: move([9, -5, 5], [7, -3.4, 8.5], [-2, -0.4, -5], [-2, 1.6, -7], 42, 0.25),
  } },
  water: { cam: move([-118, -63, -52], [-122, -63.5, -58], [-180, -57, -121], [-182, -57, -121], 38) },
  ball: { start: (g) => { pose(g, 150); body(g, 120); }, cam: orbit([155, 140], 3.4, [0.7, 0.5], 0.05, 30, 0.45) },
  bird: { start: (g) => { pose(g, 200); body(g, 190); }, cam: orbit([200, 186], [1.75, 1.55], 0.05, -0.12, 26, 0.6) },
  roll: {
    // The one thing the narrator can do, shown before the player does it.
    step: (g, k) => { const m = 0.24 * ease(k, 0.34, 0.6); g.lean(0, -m); },
    cam: (g, k) => { const b = g.ballWorld; A.set(-5.2, lerp(0.95, 1.5, k), lerp(1.6, -1.2, k)); B.set(b.x, b.y - 0.05, b.z * 0.92 - 0.5); g.camera.position.copy(A); g.camera.lookAt(B); g.lens(34, 0.2, A.distanceTo(b)); },
  },
  bell: { start: (g) => g.ringBell(), cam: move([3.4, 1.3, -10.6], [2.3, 1.7, -11.4], [0.3, 3.4, -16.4], [0.2, 3.5, -16.4], 34, 0.35) },
  wake: { step: (g, k) => g.setWake(ease(k, 0.2, 0.9)), cam: {
    estuary: move([-4, 3, 9], [-2, 8, 15], [16, -8, -120], [30, -22, -200], 42),
    canyon: move([4, 3, 9], [2, 8, 15], [-20, -6, -120], [-30, -16, -200], 42),
    storm: move([-4, 4, 11], [-8, 12, 20], [16, 14, -120], [24, 26, -200], 48),
  } },
  shatter: { start: (g) => g.shatter(), step: (g, k) => { g.timeScale = lerp(0.28, 1, ease(k, 0.5, 0.95)); }, cam: orbit([54, 103], 3.1, [0.5, 0.15], 0.25, 34, 0.3) },
  fly: { keep: true, start: free, step: (g, k, t) => fly(g, line([0, 1.5, 0], -60, 5), t), cam: chase([30, 10], [2, 4], 0.1, 34, 0.3) },
  title: { step: (g) => g.setWake(1), cam: move([-6, 7, 14], [-6, 9, 15], [10, 10, -200], [10, 30, -200], 40) },
};

// ---------------------------------------------------------------- the film

const FILM = {
  // Before sunrise. Flat water, and then the things that should not be standing over it.
  calmOpen: [
    { dip: 1.2, dur: 8.5, gain: 1.1, cam: move([64, -33, 156], [58, -35.5, 144], [150, -58, -150], [150, -58, -150], 36) },
    // The pier, on its way from the sea bed to the sky.
    { gain: 1.4, cam: move([-92, -48, 136], [-84, -51, 144], [-6, -17, 240], [-4, -20, 240], 42) },
    // One wave, held at the moment of breaking.
    { gain: 1.35, dur: 6.5, cam: move([-108, -55, -42], [-119, -59, -55], [-179, -57.5, -121], [-182, -57, -121], [39, 36]) },
    { parts: [
      { to: 0.4, gain: 0.9, cam: move([0, 8, 20], [2, 8.4, 18], [92, -8, -342], [96, -8, -342], [8.6, 8]) },
      { to: 1, gain: 1.7, start: (g) => { pose(g, 96); body(g, 126); look(g, 170, 4); }, step: (g, k, t) => { once(g, t, 5.6, () => look(g, 118, 2)); }, cam: orbit([104, 92], [3.3, 2.7], [0.42, 0.26], 0.06, 28, 0.45, -0.42) },
    ] },
    { gain: 1.7, start: (g) => { pose(g, 72); body(g, 102); look(g, 20, 4); }, step: (g, k, t) => { once(g, t, 2.4, () => look(g, 118, 2)); once(g, t, 4.6, blink); once(g, t, 5.4, () => look(g, 30, -4, 10)); }, cam: orbit([80, 68], [2.0, 1.65], [0.06, -0.02], [-0.06, -0.12], 27, 0.6, 0.12) },
    { gain: 1.5, start: (g) => { pose(g, 270); body(g, 20); look(g, -20, 0); }, ...SHOTS.roll },
  ],
  // Four in the afternoon, as far as anyone can tell without weather. The lamp, the tower it belongs to, and then the bird, leaning.
  calmLamp: [
    { dip: 0.8, gain: 0.95, cam: move([0, 8, 20], [-3, 8.6, 17], [94, 0, -342], [92, 1, -342], [6.8, 6]) },
    { gain: 1.05, cam: move([44, -30, -70], [50, -32, -84], [92, -26, -342], [92, -24, -342], 24) },
    { gain: 1.2, start: (g) => { pose(g, 200); body(g, 178); look(g, 196, 2); }, step: (g, k, t) => { tilt(g, 0.42 * Math.sin(ease(k, 0.12, 0.9) * Math.PI * 1.5), 0); once(g, t, 2.2, blink); once(g, t, 4.8, () => look(g, 214, -4, 9)); }, cam: orbit([198, 192], [1.95, 1.7], [0.05, 0], -0.1, 27, 0.55) },
  ],
  // Clear morning, still flat. The wind arrives in the last shot.
  calmEnd: [
    SHOTS.bell,
    { start: (g) => { g.birdBall.root.visible = false; }, step: (g, k) => tilt(g, -0.42 * ease(k, 0.1, 0.85), 0), cam: move([-1.7, 2.6, 1.6], [-1.6, 2.6, 1.2], [88, -12, -342], [88, -12, -342], 21) },
    { gain: 0.92, start: (g) => { pose(g, 72); body(g, 100); look(g, 150, 4); }, step: (g, k, t) => { once(g, t, 1.5, () => look(g, 116, 2)); once(g, t, 3.4, blink); once(g, t, 4.3, () => look(g, 112, 2, 14)); }, cam: orbit([74, 69], [1.75, 1.5], 0, -0.12, 27, 0.6, 0.06) },
    { step: (g, k) => g.setWake(ease(k, 0.1, 0.75)), cam: move([-3, 2.2, 7], [-5, 9.5, 15], [16, -12, -120], [34, -26, -200], 42) },
  ],
  groundOpen: [
    { dip: 0.8, cam: move([-4, 3, 6], [-3, 4.5, 5], from(-46, 200, -10), from(-28, 200, -4), 40) },
    // A dust devil that has been standing there for a week.
    { cam: move([-24, 6, 0], [-20, 6.5, 0], from(5, 200, 15), from(6.5, 200, 17), 18) },
    { parts: [
      { to: 0.42, start: (g) => { pose(g, -30, { turn: 45 }); body(g, 10); look(g, 40, 3); }, cam: orbit([-34, -26], [1.7, 1.55], [0.16, 0.12], -0.04, 27, 0.55) },
      { to: 1, start: (g) => { pose(g, 270); body(g, 0); look(g, 0); }, step: (g, k) => g.lean(0, -0.22 * ease(k, 0.12, 0.4)), cam: (g, k) => { const b = g.ballWorld; A.set(4.4, lerp(0.75, 1.5, k), lerp(2.6, 0.2, k)); B.set(b.x, b.y + 0.12, b.z * 0.94 - 0.4); g.camera.position.copy(A); g.camera.lookAt(B); g.lens(36, 0.25, A.distanceTo(b)); } },
    ] },
  ],
  // Noon. The road, the sky they are testing, and what comes up it.
  groundRoad: [
    { dip: 0.8, cam: move([5, 3.4, 5], [3.6, 4.2, 4], from(58, 200, -14), from(44, 200, -8), 36) },
    { cam: move([-9, 1.6, 2], [-9, 2.4, 2], from(112, 200, 4), from(118, 200, 26), 40) },
    { start: (g) => { pose(g, 90); body(g, 0); look(g, 0); }, step: (g, k) => g.lean(0, -0.2 * ease(k, 0.2, 0.45)), cam: (g, k) => { const b = g.ballWorld; A.set(-3.8, lerp(0.8, 1.7, ease(k, 0.3, 1)), lerp(-5.2, -7.6, ease(k, 0.2, 1))); B.set(b.x, b.y, b.z); g.camera.position.copy(A); g.camera.lookAt(B); g.lens(lerp(24, 30, k), 0.35, A.distanceTo(b)); } },
  ],
  // A quarter past four, and the note comes in from the north.
  groundFour: [
    { dip: 0.8, gain: 1.1, cam: move([-10, 7, 6], [-9, 7.6, 3], from(12, 200, -12), from(24, 200, -8), 34) },
    { ...SHOTS.bell, gain: 1.15, cam: move([-3.2, 1.6, -11.2], [-2.2, 1.9, -12], [0.3, 3.4, -16.4], [0.25, 3.5, -16.4], 32, 0.35) },
    { gain: 1.2, start: (g) => { pose(g, 240); body(g, 262); look(g, 230, 0); }, step: (g, k, t) => { once(g, t, 1.6, () => look(g, 330, 8)); once(g, t, 3.8, blink); }, cam: orbit([246, 236], [2.3, 2.0], [0.12, 0.04], -0.04, 29, 0.5, 0.2) },
  ],
  // Dusk. Colder and closer with every line.
  groundEnd: [
    { dip: 0.8, gain: 1.15, cam: move([-14, 10, 4], [-12, 11, 2], from(-70, 200, -16), from(-58, 200, -14), 34) },
    { gain: 1.25, cam: move([-2.6, 2.2, -10.6], [-1.9, 2.5, -11.6], [0.3, 3.3, -16.4], [0.25, 3.5, -16.4], 33, 0.35) },
    { gain: 1.3, start: (g) => { pose(g, 116); body(g, 150); look(g, 175, -6); }, step: (g, k, t) => { once(g, t, 4.2, () => look(g, 210, 10)); }, cam: orbit([122, 112], [2.5, 2.1], [0.1, 0.02], 0.02, 32, 0.45, -0.3) },
    { gain: 1.15, step: (g, k) => g.setWake(0.7 * ease(k, 0.2, 0.9)), cam: move([3, 1.2, 5], [4, 2.4, 9], from(6, 200, 16), from(12, 200, 34), 46) },
  ],
  stormOpen: [
    // The lightning is held too.
    { dip: 0.8, cam: move([-4, 3, 6], [-6, 6, 4], from(-66, 200, 14), from(-58, 200, 22), 44) },
    { parts: [
      { to: 0.5, gain: 0.85, cam: move([0, 8, 20], [4, 8, 22], from(138.5, 262, -20), from(141, 262, -19), [20, 18]) },
      { to: 1, cam: move([68, 9, -140], [72, 9.6, -148], from(28, 184, 11.5), from(27, 184, 11.5), 25) },
    ] },
    { parts: [
      { to: 0.62, gain: 1.15, start: (g) => { pose(g, 10); body(g, 45); look(g, 110, 4); }, step: (g, k, t) => { once(g, t, 1.8, () => look(g, 52, 0)); once(g, t, 3.6, blink); once(g, t, 4.6, () => look(g, 330, 2)); }, cam: orbit([14, 6], [1.85, 1.6], 0, -0.12, 27, 0.6, 0.08) },
      { to: 1, gain: 1.1, start: (g) => { pose(g, 30); body(g, 0); look(g, 0); }, step: (g, k) => g.lean(0, -0.5 * ease(k, 0, 0.3)), cam: orbit([48, 30], [2.3, 2.6], [0.1, 0.25], 0.0, 32, 0.35, -0.25) },
    ] },
  ],
  // Other people's things, hanging in rows.
  stormThings: [
    { dip: 0.8, parts: [
      { to: 0.55, gain: 1.05, cam: move([9, -5, 5], [7, -3.4, 8.5], [-2, -0.4, -5], [-2, 1.6, -7], 42, 0.25) },
      { to: 1, gain: 0.95, cam: move([0, 8, 20], [3, 8, 23], from(137, 262, -19), from(139.5, 262, -18), [15, 14]) },
    ] },
    { gain: 1.1, start: (g) => { pose(g, 200); body(g, 170); look(g, 150, 12); }, step: (g, k, t) => { once(g, t, 3, () => look(g, 120, 16)); }, cam: orbit([214, 224], [4.6, 5.4], [-0.1, 0.1], 0.3, 34, 0.4, -0.8) },
    { gain: 1.15, start: (g) => { pose(g, 96); body(g, 60); look(g, 40, 6); }, step: (g, k, t) => { once(g, t, 2.4, () => { body(g, 118); look(g, 130, 4); }); once(g, t, 4.8, blink); }, cam: orbit([100, 92], [1.9, 1.65], [0.02, -0.03], -0.12, 27, 0.6, -0.08) },
  ],
  // Down where the storm stands on the ground, then up it.
  stormGeese: [
    { dip: 0.8, start: healed, cam: move([-5.6, 1.2, -7.6], [-4.6, 1.35, -7], [1.2, 0.5, -14.6], [1.4, 0.55, -14.8], 36, 0.2) },
    { cam: move([7, 2, -6], [6, 3, -4], from(70, 200, -10), from(64, 200, 16), 40) },
    { step: (g, k) => g.setWake(0.6 * ease(k, 0.25, 0.9)), cam: move([3, 1.4, 6], [4, 3.4, 11], from(-6, 200, 8), from(2, 200, 58), 46) },
  ],
  // It has been hanging there the whole way up.
  stormSinging: [
    { dip: 0.8, gain: 1.05, cam: move([-7, 6, 9], [-5, 6.6, 6], from(24, 200, 18), from(34, 200, 24), 38) },
    { gain: 0.9, cam: move([-5, 6.6, 6], [-4, 6.8, 6], from(5.5, 200, 60), from(7, 200, 61), [11, 9]) },
    { gain: 0.72, start: (g) => { healed(g); pose(g, 40); body(g, 74); look(g, 96, 6); }, step: (g, k, t) => { once(g, t, 2.2, () => look(g, 40, 0)); once(g, t, 4.4, blink); once(g, t, 5.6, () => look(g, 70, -8, 8)); }, cam: orbit([44, 36], [1.9, 1.5], [0, -0.03], -0.12, 26, 0.6, 0.06) },
  ],
  stormEnd: [
    { dip: 0.8, parts: [
      { to: 0.5, gain: 0.85, start: (g) => { still(0)(g); healed(g); pose(g, 70); body(g, 45); look(g, 33, 6); }, step: (g, k) => { g.setWake(0.5 * k); }, cam: orbit([82, 74], [2.0, 1.75], 0, -0.1, 27, 0.55, -0.1) },
      { to: 1, gain: 0.72, start: (g) => { healed(g); pose(g, 215); body(g, 33); look(g, 33, 8); g.birdState.mode = 'goal'; }, step: (g, k) => { healed(g); look(g, 33, 8); g.setWake(0.5 + 0.4 * k); }, cam: orbit([217, 212], [3.0, 2.0], [0.42, 0.2], [0.02, 0], 30, 0.4) },
    ] },
    // Slow, against the dark face of the mountain, so that every piece catches the sun.
    { cut: true, gain: 0.8, start: (g) => { pose(g, -80); body(g, 20); healed(g); g.shatter(); g.birdBall.motion.gaze.next = 0; still(0.9)(g); },
      step: (g, k, t) => { g.timeScale = lerp(0.16, 0.42, ease(k, 0.3, 0.9)); const y = 0.5 + 0.95 * ease(k, 0.12, 1.15); g.ball.set(0, y, -0.25 * k * k); g.vel.set(0.1, 0.4, -0.3); g.ballWorld.copy(g.ball); g.birdBall.root.position.copy(g.ball); },
      cam: (g, k) => { const a = lerp(-72, -104, ease(k, -0.2, 1.2)) * DEG, r = lerp(2.5, 1.9, k); g.camera.position.set(Math.sin(a) * r, lerp(0.42, 0.95, k), -Math.cos(a) * r); B.set(0, lerp(0.58, 1.42, ease(k, 0.08, 1.1)), 0); g.camera.lookAt(B); g.lens(36, 0.35, r - 0.1); } },
    { keep: true, cut: true, dur: 11, start: free, parts: [
      { to: 0.34, gain: 0.64, step: (g, k, t) => { g.timeScale = 0.34; fly(g, line([-20, 8, 30], -44, 7, 0.5, 0.3), t * 0.34, { bank: 10, climb: 8 }); }, cam: chase([4, -16], [1.75, 1.45], [-0.1, -0.16], 36, 0.35, [0.14, -0.05], 0.06) },
      { to: 0.66, gain: 0.8, start: (g) => { g.birdBall.motion.gaze.next = 0; }, step: (g, k, t) => { g.timeScale = 0.45; fly(g, line([9, 5, 4], 8, 7, 0.3, 0.35), t * 0.45, { bank: 7 * Math.sin(t * 1.2), climb: 5 }); }, cam: chase([-104, -66], [2.3, 1.8], [0.35, 0.2], 34, 0.3, [-0.3, 0.1], 0.03) },
      { to: 1, gain: 0.74, step: (g, k) => { g.timeScale = 0.6; const d = 3.2 * k + 24 * k * k * k; fly(g, line([-0.35, 5.6, 8.4], 31, 1, 0.12, 0.3), d, { bank: 12 * Math.sin(k * 7), climb: 6 }); }, cam: (g, k) => { const b = g.ballWorld; A.set(lerp(-1.0, 0.2, ease(k, 0, 1.4)), lerp(5.75, 6.3, k), lerp(10, 8.6, ease(k, 0, 1.4))); B.copy(b); B.y += 0.05 + 0.5 * k; g.camera.position.copy(A); g.camera.lookAt(B); g.lens(40, 0.12, A.distanceTo(b)); } },
    ] },
    { dur: 9.5, gain: 0.78, start: (g) => { still(1)(g); g.birdBall.root.visible = false; }, step: (g, k, t) => { g.setWake(1); g.director.geese.place(C.set(-9.6, 1.9, 24.1), A.set(0.36, 0.2, -0.91), 7, t); }, cam: move([-2, 6, 14], [-1, 8.5, 12], from(12, 200, 26), from(22, 200, 50), 46) },
    // Sallow Point, the bell by the door, and the light behind it.
    { world: { id: 'estuary', mood: 1, wake: 1 }, dip: 0.9, dur: 7.5, start: (g) => { g.birdBall.root.visible = false; }, step: (g, k, t) => { g.setWake(1); once(g, t, 0.7, () => g.ringBell()); }, cam: move([-6.9, 2.5, -3.2], [-6.3, 2.6, -4.2], [70, 5, -200], [70, 5, -200], 16.5, 0.12, 14.5) },
    { dip: 0.7, out: 1.4, dur: 9, start: (g) => { free(g); g.birdBall.root.visible = true; }, step: (g, k, t) => { g.setWake(1); g.timeScale = 0.8; fly(g, line([100, -39.6, 105.5], 30, 5 + 3 * k, 0.05, 0.4), t * 0.8, { bank: 8 * Math.sin(t) }); g.director.geese.place(C.set(74, -28, 52), A.set(0.87, 0.06, -0.5), 9, t); }, cam: move([102, -39, 110], [98, -36, 112], [190, -46, -150], [190, -40, -150], 36) },
  ],
};

// ---------------------------------------------------------------- the director

/** The picture behind the title and the menu: words above and left, the bird low on the right, looking past them. For game.js. */
export function titleShot(g, t, tall) {
  const az = 151 + Math.sin(t * 0.05) * 6, a = az * DEG, r = tall ? 5.6 : 3.6, side = tall ? 0 : 1.15, b = g.ballWorld;
  g.camera.position.set(b.x + Math.sin(a) * r, 0.95 + Math.sin(t * 0.07) * 0.06, b.z - Math.cos(a) * r);
  g.camera.lookAt(b.x + Math.cos(a) * side, tall ? 1.15 : 1, b.z + Math.sin(a) * side);
  g.lens(tall ? 46 : 38, 0.4, r - 0.2);
  pose(g, 151); g.birdState.facing = -(az + 33) * DEG;
}

export class Director {
  constructor(host) { this.g = host; this.scene = null; this.done1 = new Set(); this.loading = null; this.geese = null; this.gain = 1; this.speech = new Speech(host); }

  play(id, scene) {
    this.scene = scene; this.id = id; this.i = -1; this.t = 0;
    // Built now, behind the black, so that no shot has to wait for a shader.
    if (id === 'stormEnd') this.geese = new Geese();
    return new Promise((done) => { this.done = done; this.#next(); });
  }

  /** Exposure of a shot, on top of what the world wants: a cinematographer opens the lens a little for a face. */
  #meter() {
    const w = this.g.world; if (!w || w.grade.metered) return;
    const own = w.grade, me = this; w.grade = Object.create(own, { exposure: { get: () => (own.exposure ?? 1) * me.gain }, metered: { value: own } });
  }

  #shot(i) {
    const s = this.scene.shots[i]; if (!s) return null;
    const def = FILM[this.id]?.[i] ?? SHOTS[s.kind], base = def.cam || def.parts ? def : { ...SHOTS[s.kind], ...def };
    return base;
  }

  #next() {
    const g = this.g;
    this.speech.stop(); this.i++; this.t = 0; g.timeScale = 1; this.done1.clear(); this.part = -1;
    const shot = this.scene.shots[this.i];
    if (!shot) { this.stop(); return; }
    const def = this.def = this.#shot(this.i), title = shot.kind === 'title' || (this.scene.title && this.i === 0);
    this.dur = Math.max(shot.dur, def.dur ?? 0, readingTime(shot.line));
    this.next = this.#shot(this.i + 1);
    g.lean(0, 0);
    if (def.world && g.world.id !== def.world.id) {
      g.fade = 1; g.caption(this.#said(shot), title);
      const t0 = performance.now(), my = this.scene;
      this.loading = Promise.resolve().then(() => g.set(def.world.id, def.world.mood)).then(() => {
        this.loading = null; if (this.scene !== my) return;
        // Whoever has been reading in the dark need not read it all again.
        this.dur = Math.max(shot.dur, def.dur ?? 0, readingTime(shot.line) - (performance.now() - t0) / 1000);
        g.last = performance.now(); this.#begin(shot);
      });
      return;
    }
    this.#begin(shot);
    g.caption(this.#said(shot), title);
  }

  /** The words of a shot with whoever says them. */
  #said(shot) { return { line: shot.line, by: shot.by ?? this.scene.by ?? 'wind', cue: shot.cue }; }

  #begin(shot) {
    const g = this.g, def = this.def;
    if (!def.keep) g.resetSet(shot.kind === 'fly' ? 'ball' : shot.kind);
    g.birdBall.root.visible = shot.kind !== 'title';
    g.birdBall.motion.preen.t = -1; g.birdBall.motion.preen.next = 60;
    this.#meter(); this.gain = def.gain ?? 1;
    // Out of sight unless a shot places them; drawn all the same, so they are ready.
    if (this.geese) { if (this.geese.mesh.parent !== g.scene) g.scene.add(this.geese.mesh); this.geese.place(A.set(0, -4000, 0), Y, 0, 0); }
    if (def.world) { g.setWake(def.world.wake ?? 0); g.wake = def.world.wake ?? 0; }
    def.start?.(g);
    g.fade = def.cut ? 0 : 1;
    // Nobody speaks before there is a picture, or on top of the great bell. The picture waits until they have finished.
    const end = this.speech.begin(this.#said(shot), { dur: this.dur, delay: (def.cut ? 0 : def.dip ?? DIP) * 0.8 + (shot.kind === 'bell' ? 1.3 : 0.35) });
    this.dur = Math.max(this.dur, end + 0.45 + (def.out ?? DIP));
  }

  /** Skip the shot, not the scene: people read at different speeds. */
  advance() { if (!this.scene || this.loading) return; this.speech.stop(); this.t = Math.max(this.t, this.dur - DIP); }

  stop() {
    const d = this.done; this.scene = null; this.done = null; this.speech.stop();
    const end = () => {
      const g = this.g, w = g.world;
      this.geese?.dispose(); this.geese = null;
      if (w?.grade.metered) w.grade = w.grade.metered;
      g.timeScale = 1; g.lean(0, 0); g.birdBall.root.visible = true;
      if (d && g.sim && g.view) g.restart();
      g.birdBall.motion.gaze.next = 0; g.birdBall.motion.preen.next = 6;
      d?.();
    };
    // A world that is being built cannot be abandoned half way.
    if (this.loading) this.loading.then(end); else end();
  }

  update(dt) {
    if (!this.scene || this.loading) { if (this.loading) this.g.fade = 1; return; }
    const g = this.g, def = this.def, D = this.dur;
    this.t += dt;
    let k = Math.min(1, this.t / D), cam = def.cam, step = def.step;
    if (def.parts) {
      let i = 0; while (i < def.parts.length - 1 && k >= def.parts[i].to) i++;
      const p = def.parts[i], a = i ? def.parts[i - 1].to : 0;
      if (i !== this.part) { this.part = i; if (p.gain) this.gain = p.gain; p.start?.(g); }
      k = clamp((k - a) / (p.to - a), 0, 1); cam = p.cam; step = p.step ?? step;
    }
    step?.(g, k, this.t);
    cam = typeof cam === 'function' ? cam : cam[g.world.id];
    cam(g, k, this.t);
    this.speech.update(this.t);
    // Dip to black between shots, unless the next one cuts in.
    const dip = def.cut ? 0 : def.dip ?? DIP, out = this.next?.cut ? 0 : def.out ?? DIP;
    g.fade = this.t < dip ? 1 - this.t / dip : this.t > D - out ? Math.min(1, (this.t - D + out) / out) : 0;
    if (this.t >= D) this.#next();
  }
}
