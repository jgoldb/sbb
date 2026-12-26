// The chase camera. It stays level: the course leans, the horizon does not.
import { Vector3, MathUtils } from 'three';
import { clearance, GATE } from '../sim/stage.js';

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const { clamp, smoothstep } = MathUtils;
const V = new Vector3(), L = new Vector3(), W = new Vector3();
const ROUND = [1, 0.82, 1.2, 0.66, 0.5];
const LIFTS = [0, 0.7, 1.4, 2.1, 2.8], STEP = 0.55, CLOSEST = 1.0421; // metres: between two looks for walls, and as near to the ball as a wall may push the lens

/** The views the player can switch between. dist: metres behind the ball, height: above it, near: how far ahead of it the lens is aimed. */
export const VIEWS = {
  chase: { name: 'Behind', dist: 4.7, height: 2.25, near: 1.4 },
  high: { name: 'High', dist: 8.6, height: 5.4, near: 2.6 },
  above: { name: 'From above', dist: 3.4, height: 13, near: 2 },
  close: { name: 'Close', dist: 3.3, height: 1.35, near: 1.6 },
};
export const VIEW_IDS = Object.keys(VIEWS);

// Measured with tools/keyplay.mjs: --scenes for the feel, a plain run for what it does to a keyboard player.
export const CAMERA = {
  gain: 2.6,        // how hard the view turns towards the way the ball goes, per radian
  slow: 0.7, full: 6, // metres a second over the floor: below the first the view keeps still, above the second it follows fully
  max: 1.9,         // never turns faster than this, radians a second
  ease: 0.1,        // seconds the turn takes to start and to stop
  jerk: 9,          // and never starts harder than this, radians a second squared
  ride: 0.8,        // how much of a moving floor's own motion is left out when working out where the ball goes
  hold: 0.55, swing: 0.8, // coming straight at the camera: wait this long, then come round over this long
};

export class ChaseCamera {
  constructor(camera) {
    this.camera = camera; this.yaw = 0; this.pos = new Vector3(); this.look = new Vector3(); this.move = new Vector3();
    this.tune = { ...CAMERA };
    this.setView('chase'); this.#settle(); this.baseFov = 58; this.t = 0;
    this.#still();
  }

  #still() { this.pitch = 0; this.slope = 0; this.shake = 0; this.pull = 1; this.lift = 0; this.turn = 0; this.back = 0; this.side = 0; this.ux = this.uz = 0; this.vy = 0; this.fresh = true; this.move.set(0, 0, 0); }

  /** Takes effect at the next snap, or glides over while following. */
  setView(id) { this.view = VIEWS[id] ?? VIEWS.chase; }
  #settle() { this.dist = this.view.dist; this.height = this.view.height; this.near = this.view.near; }

  snap(ball, yaw) {
    this.#settle();
    this.yaw = yaw; this.y = ball.y; this.sim = null; this.gate = null; this.round = 1; this.#still();
    if (this.camera.fov !== this.baseFov) { this.camera.fov = this.baseFov; this.camera.updateProjectionMatrix(); }
    this.place(ball, 0, 0);
  }

  /** ball: world position; v: velocity; toStage: matrix from world to stage space, for the wall test. */
  follow(dt, ball, v, grounded, sim, toStage, calm) {
    if (dt <= 0) return;
    this.sim = sim; this.toStage = toStage;
    const T = this.tune, sp = Math.hypot(v.x, v.z), G = sim?.ground, on = grounded && G?.on;
    // A ball at rest on a ferry or a turntable is not going anywhere: leave the floor's own motion out.
    this.ux = damp(this.ux, on ? v.x - G.rx : 0, 5, dt); this.uz = damp(this.uz, on ? v.z - G.rz : 0, 5, dt);
    const wx = v.x - this.ux * T.ride, wz = v.z - this.uz * T.ride, go = Math.min(Math.hypot(wx, wz), sp);
    let rate = 0;
    if (go > T.slow) {
      let d = wrap(Math.atan2(-wx, -wz) - this.yaw);
      // Coming straight at the camera means "I am braking", not "turn round": hold still for a moment, then
      // come round one way and stay with it.
      const away = Math.abs(d) > 2.1;
      this.back = away ? this.back + dt : Math.max(0, this.back - dt * 3);
      if (!away) this.side = 0;
      else { if (!this.side) this.side = Math.sign(this.turn) || Math.sign(d); if (Math.sign(d) !== this.side && Math.abs(d) > 2.5) d += this.side * 2 * Math.PI; }
      const behind = smoothstep(Math.abs(d), 1.9, 2.5), held = 0.06 + 0.94 * smoothstep(this.back, T.hold, T.hold + T.swing);
      rate = clamp(d * T.gain * smoothstep(go, T.slow, T.full) * (1 + behind * (held - 1)), -T.max, T.max);
    } else this.back = Math.max(0, this.back - dt);
    const da = (rate - this.turn) * (1 - Math.exp(-dt / T.ease));
    this.turn += clamp(da, -T.jerk * dt, T.jerk * dt);
    this.yaw = wrap(this.yaw + this.turn * dt);

    // Height: follow the ball's own climb or fall, and smooth out only the bumps.
    this.vy = damp(this.vy, v.y, grounded ? 9 : 6, dt);
    this.y += this.vy * dt; this.y = clamp(damp(this.y, ball.y, 8, dt), ball.y - 0.7, ball.y + 0.7);
    const slope = sp > 1 ? clamp(v.y / Math.max(sp, 3), -0.6, 0.6) : 0;
    this.slope = damp(this.slope, slope, 6, dt); this.pitch = damp(this.pitch, this.slope, 2.6, dt); // twice, so that it starts gently
    this.shake = damp(this.shake, 0, 7, dt);
    this.t += dt;
    const fov = this.baseFov + (calm ? 0 : clamp((sp - 8) / 14, 0, 1) * 9);
    if (Math.abs(this.camera.fov - fov) > 0.01) { this.camera.fov = damp(this.camera.fov, fov, 3, dt); this.camera.updateProjectionMatrix(); }
    const to = this.view;
    if (this.dist !== to.dist || this.height !== to.height) {
      this.dist = damp(this.dist, to.dist, 5, dt); this.height = damp(this.height, to.height, 5, dt); this.near = damp(this.near, to.near, 5, dt);
      if (Math.abs(this.dist - to.dist) + Math.abs(this.height - to.height) < 0.01) this.#settle();
    }
    L.copy(this.pos);
    this.place(ball, dt, calm ? 0 : this.shake, sim, toStage);
    this.move.lerp(L.sub(this.pos).divideScalar(-dt), 1 - Math.exp(-15 * dt));
  }

  /** The camera's place k (0..1) of the way back from the ball, raised by up. */
  #at(out, ball, k, up) {
    const h = this.height - this.pitch * 2.6 + up, d = this.dist * k;
    return out.set(ball.x + Math.sin(this.yaw) * d, this.y + 0.35 + (h - 0.35) * k + (1 - k) * 0.7, ball.z + Math.cos(this.yaw) * d);
  }
  #reach() { return Math.hypot(this.dist, this.height); }
  #nearest() { return CLOSEST / this.#reach(); }
  /** How far back the way is open, 0..1. */
  #open(ball, sim, toStage, up) {
    const n = Math.ceil(this.#reach() / STEP);
    for (let i = Math.max(1, Math.round(this.#nearest() * n)); i <= n; i++) {
      this.#at(V, ball, i / n, up).applyMatrix4(toStage);
      if (clearance(sim, V.x, V.y, V.z, 0.3) < 0.3) return (i - 1) / n;
    }
    return 1;
  }

  place(ball, dt, shake, sim, toStage) {
    if (sim) {
      // Leaning the course towards the camera raises the floor behind the ball. Go over it if that helps, and come closer if not.
      const nearest = this.#nearest();
      let pull = 0, lift = 0;
      for (const up of LIFTS) { const o = this.#open(ball, sim, toStage, up); if (o > pull + 0.05) { pull = o; lift = up; } if (o === 1) break; }
      pull = Math.max(nearest, pull);
      if (this.fresh) { this.fresh = false; this.lift = lift; this.pull = pull; }
      this.lift = damp(this.lift, lift, lift > this.lift ? 5 : 1.6, dt);
      this.pull = damp(this.pull, pull, pull < this.pull ? 7 : 2, dt);
      // Easing must never leave the lens inside a wall.
      for (let i = 0; i < 8; i++) { this.#at(V, ball, this.pull, this.lift).applyMatrix4(toStage); if (this.pull <= nearest || clearance(sim, V.x, V.y, V.z, 0.2) >= 0.2) break; this.pull = Math.max(nearest, this.pull - 0.08); }
    }
    this.#at(this.pos, ball, this.pull, this.lift);
    // Aim a little ahead of the ball's top: it then sits just below the middle, clear of the dials. From close by, aim nearer.
    const near = this.near * Math.min(1, this.pull * 1.15);
    this.look.set(ball.x - Math.sin(this.yaw) * near, this.y + 0.2 * this.pull + this.pitch * 1.2 * this.pull, ball.z - Math.cos(this.yaw) * near);
    if (shake > 0.001) { this.pos.x += Math.sin(this.t * 71) * shake * 0.05; this.pos.y += Math.sin(this.t * 93 + 1) * shake * 0.06; }
    this.camera.position.copy(this.pos); this.camera.lookAt(this.look);
  }

  /** Falling: glide to a stop and watch it go. */
  watch(dt, ball) {
    this.move.multiplyScalar(Math.exp(-5 * dt)); this.move.y = Math.max(this.move.y, -1);
    this.pos.addScaledVector(this.move, dt);
    this.look.lerp(L.copy(ball), 1 - Math.exp(-6 * dt)); this.camera.position.copy(this.pos); this.camera.lookAt(this.look);
  }

  /** Is the gate that was rung (this.gate: stage to gate space) between this place and the ball? Uses up p. */
  #hidden(p, ball) {
    if (!this.gate) return false;
    p.applyMatrix4(this.toStage).applyMatrix4(this.gate); L.copy(ball).applyMatrix4(this.toStage).applyMatrix4(this.gate);
    if (p.z * L.z > 0) return false;
    const k = p.z / (p.z - L.z || 1e-6), x = p.x + (L.x - p.x) * k, y = p.y + (L.y - p.y) * k;
    return Math.abs(x) < GATE.half + 0.7 && y > -0.5 && y < GATE.height + 1.6;
  }

  /** After the bell: a slow turn around the ball as the wind lifts it. */
  circle(dt, ball, t) {
    // While the gate stands between the lens and the ball, come round faster.
    this.turn = damp(this.turn, this.sim && this.#hidden(W.copy(this.pos), ball) ? 1.25 : 0.32, 3, dt);
    this.yaw += dt * this.turn;
    const r = 4.4 + t * 0.35, h = 1.3 - t * 0.12;
    const at = (yaw, k) => V.set(ball.x + Math.sin(yaw) * r * k, ball.y + h, ball.z + Math.cos(yaw) * r * k);
    // Look a little way round the ring and pass inside or outside of whatever stands there: usually the gate it just came through.
    if (this.sim) {
      let want = 1, most = -1;
      for (const k of ROUND) {
        let free = 0;
        for (const da of [-0.16, -0.06, 0.04, 0.14, 0.24, 0.34]) { at(this.yaw + da, k).applyMatrix4(this.toStage); if (clearance(this.sim, V.x, V.y, V.z, 0.45) >= 0.45) free++; else break; }
        const seen = this.#hidden(at(this.yaw + 0.1, k), ball) ? 0 : 0.5;
        if (free + seen > most) { most = free + seen; want = k; }
        if (free === 6 && seen) break;
      }
      this.round = damp(this.round, want, 2.6, dt);
    }
    this.pos.lerp(at(this.yaw, this.round), 1 - Math.exp(-2.4 * dt)); this.look.lerp(ball, 1 - Math.exp(-5 * dt));
    this.camera.position.copy(this.pos); this.camera.lookAt(this.look);
  }
}

/** Fly-by before a stage: once round the whole course, then down to the ball. k runs 0..1. */
export function flyby(camera, stage, k, fov, view = VIEWS.chase) {
  const s = flight(V, stage, k, arcOf(stage, view), view), b = stage.bounds, p = stage.start.pos, yaw = stage.start.yaw * Math.PI / 180;
  const cx = (b[0] + b[3]) / 2, cy = (b[1] + b[4]) / 2, cz = (b[2] + b[5]) / 2;
  camera.position.copy(V);
  L.set(cx + (p[0] - Math.sin(yaw) * view.near - cx) * s, cy + (p[1] + 0.2 - cy) * s, cz + (p[2] - Math.cos(yaw) * view.near - cz) * s);
  camera.lookAt(L);
  camera.fov = 46 + (fov - 46) * s; camera.updateProjectionMatrix();
}

/** Where the fly-by is at k. arc: metres the way down to the start is bowed upwards; wide: size of the round, 1 = outside everything. */
function flight(out, stage, k, [arc, wide], view) {
  const b = stage.bounds, p = stage.start.pos, yaw = stage.start.yaw * Math.PI / 180;
  const cx = (b[0] + b[3]) / 2, cy = (b[1] + b[4]) / 2, cz = (b[2] + b[5]) / 2;
  const R = Math.max(16, Math.hypot(b[3] - b[0], b[5] - b[2]) * 0.62 * wide);
  const e = k * k * (3 - 2 * k), s = MathUtils.smootherstep(k, 0.35, 1), a = yaw + (1 - e) * 2.3;
  const wx = cx + Math.sin(a) * R, wy = cy + R * (0.36 + 0.1 * (1 - k)), wz = cz + Math.cos(a) * R;
  const nx = p[0] + Math.sin(yaw) * view.dist, ny = p[1] + view.height, nz = p[2] + Math.cos(yaw) * view.dist;
  out.set(wx + (nx - wx) * s, wy + (ny - wy) * s + arc * 6.75 * s * s * (1 - s), wz + (nz - wz) * s);
  return s;
}

/** The plainest way down that clears everything standing near the start. A course ringed by a wall is flown from inside it. Worked out once per stage and view. */
const WAYS = [[0, 1], [3, 1], [6, 1], [10, 1], [0, 0.45], [6, 0.45], [0, 0.36], [6, 0.36], [0, 0.28], [6, 0.28]];
const arcs = new WeakMap();
function arcOf(stage, view) {
  if (!arcs.has(stage)) arcs.set(stage, new Map());
  const known = arcs.get(stage);
  if (!known.has(view)) {
    const still = { stage: { bodies: stage.bodies.slice(0, 1) }, solid: [true], local: (B, x, y, z, o) => { o[0] = x; o[1] = y; o[2] = z; return o; } };
    const hits = (way) => { let n = 0; for (let i = 0; i <= 90; i++) { flight(V, stage, i / 90, way, view); if (clearance(still, V.x, V.y, V.z, 0.6) < 0.6) n++; } return n; };
    let best = WAYS[0], least = Infinity;
    for (const way of WAYS) { const n = hits(way); if (n < least) { least = n; best = way; } if (!n) break; }
    known.set(view, best);
  }
  return known.get(view);
}
