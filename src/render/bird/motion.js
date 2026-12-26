// Behaviour: reads the ball's state and writes a pose. Everything is a target chased by a spring or a
// fast exponential, so any input at any frame rate gives continuous movement.
import { Vector3, Quaternion } from 'three';
import { rng } from './feathers.js';

const wrap = (a) => a - Math.PI * 2 * Math.floor(a / (Math.PI * 2) + 0.5);
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const ss = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const damp = (dt, tau) => 1 - Math.exp(-dt / tau);

/** Damped spring on one number; stable at any dt we allow. */
class Spring {
  constructor(freq, ratio, x = 0) { this.w = freq * Math.PI * 2; this.z = ratio; this.x = x; this.v = 0; }
  step(target, dt) {
    const n = dt > 0.012 ? 3 : 1, h = dt / n;
    for (let i = 0; i < n; i++) { this.v = (this.v + this.w * this.w * (target - this.x) * h) / (1 + 2 * this.z * this.w * h); this.x += this.v * h; }
    return this.x;
  }
}

export class Motion {
  constructor(rig) {
    this.rig = rig; this.R = rng(1234); this.time = 0; this.splint = true; this.broken = 0;
    this.yaw = 0; this.yawV = 0; this.up = new Vector3(0, 1, 0); this.vel = new Vector3(); this.acc = new Vector3(); this.phase = 0; this.flapPhase = 0;
    this.air = 0; this.idleFor = 0; this.first = true;
    this.w = { run: 0, air: 0, fall: 0, goal: 0, fly: 0, turn: 0, call: 0 };
    this.s = { lift: new Spring(5.5, 0.42), pitch: new Spring(3.2, 0.8), roll: new Spring(3.5, 0.7), climb: new Spring(1.8, 0.8), slide: new Spring(1.8, 0.8), openL: new Spring(5, 0.75), openR: new Spring(5, 0.75), raise: new Spring(4, 0.7), puff: new Spring(2.2, 0.8, 0.2), tail: new Spring(4, 0.45), bob: new Spring(4.2, 0.55), rise: new Spring(0.45, 0.9) };
    this.gaze = { yaw: 0, pitch: 0, roll: 0, ty: 0, tp: 0, tr: 0, next: 0.6 };
    this.call = 0; this.calling = 0;                              // set from outside, every frame: how wide the bill is (0..1), and whether she is in the middle of a call
    this.blinkT = -1; this.blinkNext = 2; this.preen = { t: -1, next: 5, side: 1 }; this.bobNext = 2.5;
    // what index.js copies into uniforms and transforms
    this.out = { q: new Quaternion(), pos: new Vector3(), blink: 0, puff: 0.2, ruffle: 0, tail: 0, clamp: 0.4730 };
    this._q = new Quaternion(); this._q2 = new Quaternion(); this._v = new Vector3(); this._v2 = new Vector3(); this._f = new Vector3(); this._r = new Vector3();
  }

  _saccade(spreadYaw, spreadPitch, basePitch, lead) {
    const g = this.gaze, R = this.R;
    g.ty = wrap(this.yaw + lead + (R() - 0.5) * 2 * spreadYaw); g.tp = basePitch + (R() - 0.5) * 2 * spreadPitch; g.tr = (R() - 0.5) * 0.36 * Math.min(1, spreadYaw);
    if (this.blinkT < 0 && R() < 0.28) this.blinkT = 0;
  }

  update(dt, st) {
    dt = clamp(dt, 0, 0.05); const t = (this.time += dt), { w, s, out, R } = this, p = this.rig.pose, mode = st.mode ?? 'play';
    const speed = st.speed ?? 0;
    // ---- what is the ball doing
    if (this.first) { this.vel.copy(st.vel); this.up.copy(st.up); this.first = false; if (st.facing != null) this.yaw = st.facing; }
    const v = this._v.copy(st.vel).sub(this.vel).multiplyScalar(dt > 0 ? 1 / dt : 0); if (v.lengthSq() > 3600) v.setLength(60);
    this.acc.lerp(v, damp(dt, 0.10)); this.vel.copy(st.vel);
    this.up.lerp(st.up, damp(dt, 0.12)).normalize();
    const run = ss(0.25, 2.2, speed) * (st.grounded ? 1 : 0.6), gait = mode === 'idle' && speed < 0.25 ? 0 : 1;
    const landed = st.grounded && this.air > 0.16; if (landed) { const hard = clamp(this.air * 2.2, 0.35, 1.3); s.lift.v -= 0.85 * hard; s.openL.v += 2.5 * hard; s.openR.v += 5 * hard; s.puff.v -= 6 * hard; this.blinkT = 0; this.gaze.next = 0.12; }
    this.air = st.grounded ? 0 : Math.max(this.air + dt, st.air ?? 0);
    const ease = (k, target, tau) => { w[k] += (target - w[k]) * damp(dt, tau); return w[k]; };
    const fly = ease('fly', mode === 'fly' ? 1 : 0, 0.16), fall = ease('fall', mode === 'fall' ? 1 : 0, 0.12), goal = ease('goal', mode === 'goal' ? 1 : 0, 0.18);
    ease('run', run * gait * (1 - goal), 0.12); const air = ease('air', this.air > 0.10 && mode !== 'fly' ? 1 : 0, 0.08);
    this.idleFor = speed < 0.3 && st.grounded && (mode === 'idle' || mode === 'play') ? this.idleFor + dt : 0;

    // ---- heading: where the ball goes, or where the game asks
    let want = this.yaw; if (st.facing != null) want = st.facing; else if (speed > 0.55) want = Math.atan2(-st.vel.x, -st.vel.z);
    const err = wrap(want - this.yaw), stiff = 5 + 7 * ss(0.5, 5, speed);
    this.yawV = (this.yawV + stiff * stiff * err * dt) / (1 + 2 * stiff * dt); this.yawV = clamp(this.yawV, -14, 14); this.yaw = wrap(this.yaw + this.yawV * dt);
    const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw), f = this._f.set(-sy, 0, -cy), r = this._r.set(cy, 0, -sy);
    const aF = clamp(this.acc.dot(f), -30, 30), aR = clamp(this.acc.dot(r), -30, 30);
    const hard = ease('turn', ss(5, 13, Math.abs(aR)) + 0.6 * ss(-6, -16, aF), 0.10);

    // ---- the runner climbs a little up the wall she is running at, and round the outside of a bend
    const climb = s.climb.step((clamp(0.010 * speed, 0, 0.14) + clamp(aF * 0.010, -0.14, 0.16)) * (1 - fly), dt);
    const slide = s.slide.step(clamp(-aR * 0.012, -0.20, 0.20) * (1 - fly), dt);
    out.q.setFromUnitVectors(this._v.set(0, 1, 0), this.up);
    this._q.setFromAxisAngle(this._v.set(0, 1, 0), this.yaw); out.q.multiply(this._q);
    this._q.setFromAxisAngle(this._v.set(1, 0, 0), climb); this._q2.setFromAxisAngle(this._v.set(0, 0, 1), slide); out.q.multiply(this._q).multiply(this._q2);

    // ---- steps
    const cad = Math.min(speed / 0.40, 6.2) * gait; this.phase += cad * dt * Math.PI * 2; if (cad < 0.05) this.phase += wrap(Math.round(this.phase / Math.PI) * Math.PI - this.phase) * damp(dt, 0.1);
    const ph = this.phase, stride = 0.052 * ss(0, 2.5, speed) * w.run, scuttle = ss(5, 12, speed) * w.run;
    const bob = (0.0065 * Math.cos(ph * 2) - 0.004) * w.run;
    for (let i = 0; i < 2; i++) {
      const a = ph + i * Math.PI, ft = p.foot[i], sgn = i ? 1 : -1;
      const dangle = Math.max(air * 0.8, fall, fly);
      const x = sgn * (0.036 + 0.010 * goal), z = -0.006 - Math.cos(a) * stride - 0.012 * w.run, lift = Math.max(0, -Math.sin(a)) * 0.026 * w.run;
      const y = -Math.sqrt(Math.max(0, 0.4715 * 0.4715 - x * x - z * z)) + lift;
      ft.set(x * (1 - 0.25 * fly), y + dangle * 0.045 + fly * 0.018, z + dangle * 0.020 + fly * 0.085 + 0.004 * dangle * Math.sin(t * 21 + i * 2));
      p.footPitch[i] = -Math.max(0, -Math.sin(a)) * 0.7 * w.run - dangle * 0.8;
    }
    p.tuck = fly;

    // ---- trunk
    const breathe = Math.sin(t * 5.4), still = 1 - w.run;
    const crouch = -0.010 * scuttle - 0.012 * hard;
    p.lift = clamp(s.lift.step(crouch + 0.006 * goal, dt), -0.045, 0.03) + bob + 0.0012 * breathe * still;
    p.pitch = s.pitch.step(-0.20 * w.run - 0.16 * scuttle - clamp(aF * 0.008, -0.12, 0.2) - 0.42 * fall - 0.12 * air + 0.10 * goal - 0.62 * fly, dt) - climb * 0.85 + 0.02 * Math.sin(ph * 2 + 0.6) * w.run;
    p.roll = s.roll.step(clamp(-aR * 0.014, -0.28, 0.28), dt) - slide * 0.7 + 0.075 * Math.sin(ph) * w.run * (1 - 0.5 * scuttle) + 0.10 * Math.sin(t * 9.1) * fall;
    p.yaw = 0.07 * Math.sin(ph) * w.run; p.sway = 0.006 * Math.sin(ph) * w.run; p.surge = 0.010 * w.run + 0.010 * scuttle;

    // ---- head: hold still, then jump. Real birds move the eyes with the neck, in steps under a tenth of a second.
    const g = this.gaze; g.next -= dt;
    const turnLead = clamp(this.yawV * 0.10, -0.5, 0.5), off = Math.abs(wrap(g.ty - this.yaw));
    const calm = 1 - Math.max(w.run, fall, fly, goal);
    if (g.next <= 0 || off > 0.5 + 0.8 * calm) {
      if (goal > 0.5) { this._saccade(0.22, 0.08, 0.62, 0); g.next = 0.5 + R() * 0.7; }
      else if (fall > 0.5) { this._saccade(0.35, 0.10, -0.75, 0); g.next = 0.25 + R() * 0.3; }
      else if (fly > 0.5) { this._saccade(0.10, 0.05, 0.02, turnLead); g.next = 0.7 + R(); }
      else if (calm > 0.6) { this._saccade(1.05, 0.24, 0.02, 0); g.next = 0.45 + 1.7 * R() ** 2; }
      else { this._saccade(0.20, 0.07, -0.05, turnLead); g.next = 0.35 + R() * 0.8; }
    }
    // preening, when nothing has happened for a while
    const pr = this.preen; let pk = 0;
    if (pr.t >= 0) { pr.t += dt; if (pr.t > 3.6 || this.idleFor <= 0) { pr.t = -1; pr.next = 7 + R() * 9; } else pk = ss(0, 0.18, pr.t) * ss(3.6, 3.35, pr.t); }
    else if (this.idleFor > 1) { pr.next -= dt; if (pr.next <= 0) { pr.t = 0; pr.side = this.splint || R() > 0.4 ? 1 : -1; } }
    const quick = damp(dt, 0.020), local = wrap(g.ty - this.yaw);
    const nib = Math.sin(t * 38) * ss(-0.2, 0.5, Math.sin(t * 2.7));
    g.yaw += (clamp(local, -1.35, 1.35) * (1 - pk) - pr.side * pk * (2.05 + 0.10 * Math.sin(t * 1.9)) - g.yaw) * quick;
    g.pitch += (g.tp * (1 - pk) + pk * (-0.62 + 0.05 * nib) - g.pitch) * quick; g.roll += (g.tr * (1 - pk) + pk * pr.side * 0.35 - g.roll) * quick;
    this.bobNext -= dt; if (this.bobNext < 0) { if (calm > 0.7 && pk === 0) s.bob.v += 0.62; this.bobNext = 2.2 + R() * 5; }      // the kingfisher's quick bob: judging a depth
    p.headYaw = g.yaw; p.headPitch = g.pitch - climb; p.headRoll = g.roll - slide;
    p.headUp = s.bob.step(0, dt) - bob * 0.9 - (p.lift - bob) * 0.35 + 0.012 * goal + pk * -0.018 + 0.03 * fly; p.headFwd = -0.012 * w.run + 0.004 * scuttle - 0.018 * pk - 0.010 * fly;
    p.jaw = -Math.max(pk * 0.10 * (0.5 + 0.5 * nib), goal * 0.26 * ss(0.55, 0.9, Math.sin(t * 8.5)) * ss(0.0, 0.3, Math.sin(t * 1.7)), fall * 0.12, 0.10 * hard * scuttle);

    // ---- calling: she draws herself up, and every note opens the bill, lifts the chin, swells the throat and flicks the tail
    const call = ease('call', this.calling, 0.07), note = this.call;
    p.jaw = Math.min(p.jaw, -0.34 * note); p.headPitch += 0.10 * call + 0.09 * note; p.headUp += 0.007 * call + 0.004 * note; p.lift += 0.003 * call + 0.003 * note; p.pitch += (0.05 * call + 0.03 * note) * (1 - fly);

    // ---- wings
    const flutter = Math.max(air * 0.95, hard * 0.75, fall * 0.6, goal * 0.5);
    this.flapPhase += dt * Math.PI * 2 * (fly > 0.02 ? 6.6 + 1.6 * (1 - ss(0.5, 2.5, this.broken)) : 9.5);
    const fa = this.flapPhase, spread = Math.max(air * 0.50, hard * 0.36, fall * 0.72, goal * 0.58, scuttle * 0.10, pk * 0.10) * (1 - fly) + fly;
    const bias = clamp(aR * 0.02, -0.25, 0.25) * hard;
    const limit = this.splint ? 0.10 + 0.12 * Math.max(fall, goal, air) : 1;       // the splint lets the left wing do little more than shiver
    p.open[0] = clamp(s.openL.step(Math.min(limit, clamp(spread + bias, 0, 1)), dt), 0, this.splint ? 0.26 : 1);
    p.open[1] = clamp(s.openR.step(clamp(spread - bias, 0, 1), dt), 0, 1);
    const raise = s.raise.step(0.30 * air + 0.22 * hard + 0.42 * fall + 0.85 * goal, dt);
    const down = Math.cos(fa), upstroke = ss(0.1, 1, -Math.sin(fa + 0.35));                       // cos falls through the downstroke
    for (let i = 0; i < 2; i++) {
      const o = p.open[i], small = Math.sin(fa + i * 0.5) * (0.30 * flutter) + 0.06 * Math.sin(t * 31 + i) * flutter;
      p.flap[i] = (raise + small) * o * 1.4 * (1 - fly) + fly * (0.22 + 0.98 * down);
      p.wrist[i] = fly * upstroke * 0.62 + (1 - fly) * o * 0.35 * (0.5 + 0.5 * Math.sin(fa + 1.2));
      p.twist[i] = fly * (0.10 - 0.42 * Math.sin(fa)) * 0.6; p.sweep[i] = fly * 0.22 * Math.sin(fa + 0.6);
      p.bend[i] = o * (fly * (1.6 * Math.sin(fa) + 0.5) + (1 - fly) * 0.8 * Math.cos(fa + i * 0.5 + 2.6) * flutter);
    }
    // ---- tail and coat
    p.tailPitch = s.tail.step(0.16 * w.run - 0.25 * goal - 0.20 * hard + 0.22 * fall + 0.28 * fly + (landed ? 1.2 : 0), dt); p.tailYaw = clamp(aR * 0.01, -0.2, 0.2) - 0.05 * Math.sin(ph) * w.run;
    p.tailSpread = out.tail = clamp(0.10 + 0.6 * Math.max(air, hard, fall) + 0.4 * goal + fly * (0.45 + 0.25 * down), 0, 1); p.tailPitch -= 0.16 * note * (1 - fly);
    out.puff = s.puff.step(0.32 * calm + 0.05 + 0.5 * pk - 0.10 * w.run - 0.10 * fly, dt) + 0.05 * breathe * calm + 0.10 * call + 0.22 * note;
    out.ruffle = 0.010 + 0.030 * Math.min(1, flutter) + 0.045 * fly;

    // ---- blink: the third eyelid sweeps across in about a tenth of a second
    this.blinkNext -= dt; if (this.blinkNext < 0 && this.blinkT < 0) { this.blinkT = 0; this.blinkNext = 1.6 + R() * 4.5; }
    if (this.blinkT >= 0) { this.blinkT += dt; out.blink = Math.sin(Math.min(1, this.blinkT / 0.13) * Math.PI); if (this.blinkT > 0.13) { this.blinkT = -1; out.blink = 0; } }
    if (pk > 0.5 && Math.sin(t * 2.7) > 0.3) out.blink = Math.max(out.blink, 0.75);

    // ---- free of the glass: the body comes up to the middle of where the ball was
    const rise = s.rise.step(mode === 'fly' ? 1 : 0, dt);
    out.pos.copy(this.up).multiplyScalar(0.24 * rise + fly * -0.020 * Math.sin(fa + 0.5)); out.clamp = 0.4730 + 4 * Math.max(fly, this.broken > 0 ? 1 : 0);
  }
}
