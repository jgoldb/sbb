// Turns a stage definition into collision bodies, and runs the ball over them.
// No DOM and no renderer in here: the same code runs in the game, in the headless
// solver and in the tests.
import { Matrix4, Quaternion, Euler, Vector3 } from 'three';
import { SHAPES } from './shapes.js';
import { TriBVH } from './bvh.js';
import { compileMotion, evalMotion } from './motion.js';

export const BALL_R = 0.5;
export const DT = 1 / 240;
export const TUNE = {
  gravity: 32,
  maxTilt: 23 * Math.PI / 180,
  tiltTau: 0.085,      // how fast the world follows the stick
  roll: 0.62,          // speed lost per second while touching (sets the top speed)
  restitution: 0.42,
  bounceMin: 1.6,      // impacts slower than this do not bounce
  carry: 0.94,         // how much of a platform's change of speed the ball takes on
  maxSpeed: 48,
};
export const GATE = { half: 1.5, height: 2.9, post: 0.13 };

const rad = Math.PI / 180;
export function transform(pos = [0, 0, 0], rot = [0, 0, 0]) {
  return new Matrix4().compose(new Vector3(...pos), new Quaternion().setFromEuler(new Euler(rot[0] * rad, rot[1] * rad, rot[2] * rad, 'YXZ')), new Vector3(1, 1, 1));
}

export function compileStage(def) {
  const statics = { id: '@static', base: new Matrix4(), move: null, parts: [], crumble: null };
  const bodies = [statics], byId = new Map(), buttons = [];

  const walk = (list, M, body) => {
    for (const d of list) {
      if (!d) continue;
      if (Array.isArray(d)) { walk(d, M, body); continue; }
      const L = M.clone().multiply(transform(d.pos, d.rot));
      let B = body, rel = L;
      if (d.move || d.crumble) {
        if (body !== statics) throw new Error(`${def.id}: moving part "${d.id ?? d.shape}" sits inside another moving group`);
        B = { id: d.id ?? `@m${bodies.length}`, base: L, move: compileMotion(d.move), parts: [], crumble: d.crumble ?? null, def: d };
        bodies.push(B);
        rel = new Matrix4();
      }
      if (d.id) byId.set(d.id, B);
      if (d.group) { walk(d.group, rel, B); continue; }
      const make = SHAPES[d.shape];
      if (!make) throw new Error(`${def.id}: unknown shape "${d.shape}"`);
      const part = { def: d, mesh: make(d), matrix: rel, body: B, button: -1 };
      if (d.button) { part.button = buttons.length; buttons.push(d.button); }
      B.parts.push(part);
    }
  };
  walk(def.parts, new Matrix4(), statics);

  const goals = (def.goals ?? []).map((g) => {
    const B = g.on ? byId.get(g.on) : statics;
    if (!B) throw new Error(`${def.id}: goal is on unknown part "${g.on}"`);
    const M = transform(g.pos, [0, g.yaw ?? 0, 0]);
    const post = (x) => ({ def: { shape: 'post', kind: 'gate', mat: 'gate' }, mesh: SHAPES.post({ r: GATE.post, h: GATE.height, seg: 10 }), matrix: M.clone().multiply(transform([x, 0, 0])), body: B, button: -1, hidden: true });
    const beam = { def: { shape: 'box', kind: 'gate', mat: 'gate' }, mesh: SHAPES.box({ size: [GATE.half * 2 + 0.5, 0.2, 0.2] }), matrix: M.clone().multiply(transform([0, GATE.height + 0.2, 0])), body: B, button: -1, hidden: true };
    B.parts.push(post(-GATE.half), post(GATE.half), beam);
    return { type: g.type ?? 'bell', skip: g.skip ?? 0, body: B, matrix: M, inv: M.clone().invert(), def: g };
  });

  const v = new Vector3();
  let minY = Infinity, box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  bodies.forEach((B, bi) => {
    B.index = bi;
    const tris = [], prop = [];
    B.parts.forEach((p, pi) => {
      const { pos, idx } = p.mesh;
      const out = new Float64Array(pos.length);
      for (let i = 0; i < pos.length; i += 3) {
        v.set(pos[i], pos[i + 1], pos[i + 2]).applyMatrix4(p.matrix);
        out[i] = v.x; out[i + 1] = v.y; out[i + 2] = v.z;
        if (!p.hidden) {
          v.applyMatrix4(B.base);
          minY = Math.min(minY, v.y);
          box = [Math.min(box[0], v.x), Math.min(box[1], v.y), Math.min(box[2], v.z), Math.max(box[3], v.x), Math.max(box[4], v.y), Math.max(box[5], v.z)];
        }
      }
      if (p.def.ghost) return; // drawn, never touched
      for (let i = 0; i < idx.length; i++) tris.push(out[idx[i] * 3], out[idx[i] * 3 + 1], out[idx[i] * 3 + 2]);
      for (let i = 0; i < idx.length; i += 3) prop.push(pi);
    });
    B.bvh = new TriBVH(Float64Array.from(tris));
    B.prop = Int32Array.from(prop);
    B.phys = B.parts.map((p) => {
      const c = p.def.conveyor;
      const cv = c ? new Vector3(...c).transformDirection(p.matrix).multiplyScalar(Math.hypot(...c)) : null;
      return { grip: p.def.grip ?? 1, bounce: p.def.bounce ?? 0, conveyor: cv ? [cv.x, cv.y, cv.z] : null, button: p.button, mat: p.def.mat ?? 'stone', kind: p.def.kind ?? 'floor' };
    });
    const q = new Quaternion(), o = new Vector3(), s = new Vector3();
    B.base.decompose(o, q, s);
    B.bp = [o.x, o.y, o.z]; B.bq = [q.x, q.y, q.z, q.w];
    B.moving = !!(B.move || B.crumble);
    let far = 0;
    for (let i = 0; i < tris.length; i += 3) far = Math.max(far, Math.hypot(tris[i], tris[i + 1], tris[i + 2]));
    B.radius = far;
  });

  const feathers = [];
  for (const f of def.feathers ?? []) {
    const B = f.on ? byId.get(f.on) : statics;
    if (!B) throw new Error(`${def.id}: feather is on unknown part "${f.on}"`);
    const add = (p, worth = 1) => feathers.push({ p: [...p], worth, body: B });
    if (f.at) add(f.at);
    if (f.bunch) add(f.bunch, 10);
    if (f.line) { const [a, b] = f.line, n = f.n ?? 5; for (let i = 0; i < n; i++) { const k = n > 1 ? i / (n - 1) : 0; add([0, 1, 2].map((j) => a[j] + (b[j] - a[j]) * k)); } }
    if (f.ring) { const { c, r, n } = f.ring; for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; add([c[0] + Math.cos(a) * r, c[1], c[2] + Math.sin(a) * r]); } }
  }

  const zones = (def.zones ?? []).map((z) => ({ ...z, inv: transform(z.pos, [0, z.yaw ?? 0, 0]).invert(), force: z.force }));
  const start = { pos: def.start?.pos ?? [0, 1, 0], yaw: def.start?.yaw ?? 0 };
  return { def, bodies, byId, buttons, goals, feathers, zones, start, killY: def.killY ?? minY - 7, bounds: box, time: def.time ?? 60 };
}

// State vector layout. One flat array, so the solver can copy a state in one call.
export const S = { t: 0, x: 1, y: 2, z: 3, vx: 4, vy: 5, vz: 6, tx: 7, tz: 8, body: 9, sx: 10, sy: 11, sz: 12, status: 13, air: 14, HEAD: 15 };
export const PLAY = 0, GOAL = 1, FELL = 2, TIMEOUT = 3;

const MAXC = 256;
const pose = new Float64Array(7), poseP = new Float64Array(7);

export class Sim {
  constructor(stage, { events = false } = {}) {
    this.stage = stage;
    this.crumblers = stage.bodies.filter((b) => b.crumble);
    this.crumblers.forEach((b, i) => { b.ci = i; });
    this.oB = S.HEAD;                                   // button press times
    this.oC = this.oB + stage.buttons.length;           // first touch of crumbling parts
    this.s = new Float64Array(this.oC + this.crumblers.length);
    this.events = events ? [] : null;
    this.feathers = stage.feathers.map(() => false);
    this.q = new Quaternion();                          // rolling, for the picture only
    this.w = new Vector3();
    this.goal = null;
    this.ground = { nx: 0, ny: 1, nz: 0, on: false, mat: 'stone', body: 0, speed: 0 };
    this.free = false;                                  // no clock (practice, attract mode)
    this.M = stage.bodies.map(() => new Float64Array(12));
    this.P = stage.bodies.map(() => new Float64Array(12));
    this.solid = stage.bodies.map(() => true);
    this.cand = stage.bodies.map(() => new Int32Array(MAXC));
    this.cn = new Int32Array(stage.bodies.length);
    this.pressed = (id) => { const i = this.stage.buttons.indexOf(id); return i < 0 ? -1 : this.s[this.oB + i]; };
    this.reset();
  }

  reset() {
    const s = this.s.fill(0), p = this.stage.start.pos;
    s[S.x] = p[0]; s[S.y] = p[1]; s[S.z] = p[2]; s[S.body] = -1;
    for (let i = this.oB; i < s.length; i++) s[i] = -1;
    this.feathers.fill(false);
    this.q.identity(); this.w.set(0, 0, 0); this.goal = null; this.ground.on = false;
    if (this.events) this.events.length = 0;
    this.pose(0);
  }

  save(out = new Float64Array(this.s.length)) { out.set(this.s); return out; }
  load(a) { this.s.set(a); }

  bodyMatrix(B, t, out) {
    let ox = 0, oy = 0, oz = 0, qx = 0, qy = 0, qz = 0, qw = 1;
    if (B.move) { evalMotion(B.move, t, pose, this.pressed); ox = pose[0]; oy = pose[1]; oz = pose[2]; qx = pose[3]; qy = pose[4]; qz = pose[5]; qw = pose[6]; }
    if (B.crumble) {
      const at = this.s[this.oC + B.ci];
      if (at >= 0) { const f = t - at - (B.crumble.delay ?? 0.7); if (f > 0) oy -= 0.5 * 20 * f * f; }
    }
    const b = B.bq, p = B.bp;
    const x = qw * b[0] + qx * b[3] + qy * b[2] - qz * b[1];
    const y = qw * b[1] - qx * b[2] + qy * b[3] + qz * b[0];
    const z = qw * b[2] + qx * b[1] - qy * b[0] + qz * b[3];
    const w = qw * b[3] - qx * b[0] - qy * b[1] - qz * b[2];
    out[0] = 1 - 2 * (y * y + z * z); out[1] = 2 * (x * y - w * z); out[2] = 2 * (x * z + w * y); out[3] = p[0] + ox;
    out[4] = 2 * (x * y + w * z); out[5] = 1 - 2 * (x * x + z * z); out[6] = 2 * (y * z - w * x); out[7] = p[1] + oy;
    out[8] = 2 * (x * z - w * y); out[9] = 2 * (y * z + w * x); out[10] = 1 - 2 * (x * x + y * y); out[11] = p[2] + oz;
    return out;
  }

  /** Refreshes every body matrix for clock t (used by the picture after a step). */
  pose(t = this.s[S.t]) { this.stage.bodies.forEach((B, i) => { if (B.moving || t === 0) this.bodyMatrix(B, t, this.M[i]); }); }

  /**
   * Advances one step. ix, iz is the stick in world directions (length up to 1):
   * the way the world leans, and so the way the ball is pulled.
   */
  step(ix, iz, dt = DT) {
    const s = this.s, st = this.stage, bodies = st.bodies, T = TUNE;
    if (s[S.status] !== PLAY) { ix = 0; iz = 0; }
    const l = Math.hypot(ix, iz);
    if (l > 1) { ix /= l; iz /= l; }
    const k = 1 - Math.exp(-dt / T.tiltTau);
    s[S.tx] += (ix - s[S.tx]) * k; s[S.tz] += (iz - s[S.tz]) * k;
    const m = Math.hypot(s[S.tx], s[S.tz]), ang = m * T.maxTilt;
    const h = m > 1e-9 ? (T.gravity * Math.sin(ang)) / m : 0;
    let vx = s[S.vx] + h * s[S.tx] * dt, vy = s[S.vy] - T.gravity * Math.cos(ang) * dt, vz = s[S.vz] + h * s[S.tz] * dt;
    let x = s[S.x], y = s[S.y], z = s[S.z];
    const px = x, py = y, pz = z, t0 = s[S.t], t = t0 + dt;

    for (const Z of st.zones) {
      const e = Z.inv.elements;
      const lx = e[0] * x + e[4] * y + e[8] * z + e[12], ly = e[1] * x + e[5] * y + e[9] * z + e[13], lz = e[2] * x + e[6] * y + e[10] * z + e[14];
      if (Math.abs(lx) > Z.size[0] / 2 || Math.abs(ly) > Z.size[1] / 2 || Math.abs(lz) > Z.size[2] / 2) continue;
      const g = zoneStrength(Z, t);
      vx += Z.force[0] * g * dt; vy += Z.force[1] * g * dt; vz += Z.force[2] * g * dt;
    }
    const sp = Math.hypot(vx, vy, vz);
    if (sp > T.maxSpeed) { const f = T.maxSpeed / sp; vx *= f; vy *= f; vz *= f; }
    x += vx * dt; y += vy * dt; z += vz * dt;

    // Gather nearby triangles once per step.
    const R = BALL_R;
    let any = 0;
    for (let i = 0; i < bodies.length; i++) {
      const B = bodies[i];
      this.cn[i] = 0;
      let M = this.M[i], lx = x, ly = y, lz = z;
      if (B.moving) {
        if (B.crumble) {
          const at = s[this.oC + B.ci], d = B.crumble.delay ?? 0.7;
          this.solid[i] = !(at >= 0 && t - at > d + 0.35);
          if (B.crumble.respawn && at >= 0 && t - at > d + B.crumble.respawn) { s[this.oC + B.ci] = -1; this.solid[i] = true; }
        }
        this.bodyMatrix(B, t, M);
        if (!this.solid[i]) continue; // the rubble still falls, for the eye
        const dx = x - M[3], dy = y - M[7], dz = z - M[11], far = B.radius + R + 0.1;
        if (dx * dx + dy * dy + dz * dz > far * far) continue;
        lx = M[0] * dx + M[4] * dy + M[8] * dz; ly = M[1] * dx + M[5] * dy + M[9] * dz; lz = M[2] * dx + M[6] * dy + M[10] * dz;
      }
      const n = B.bvh.query(lx, ly, lz, R + 0.06, this.cand[i], MAXC);
      this.cn[i] = n; any += n;
    }

    const G = this.ground;
    G.on = false; G.speed = 0;
    let touched = -1, tsx = 0, tsy = 0, tsz = 0;
    if (any) for (let it = 0; it < 6; it++) {
      // Deepest contact first: a flat floor then hides its own inner edges, so seams never bump the ball.
      let best = 1e-7, bi = -1, bt = -1, nx = 0, ny = 0, nz = 0, qx = 0, qy = 0, qz = 0;
      for (let i = 0; i < bodies.length; i++) {
        const n = this.cn[i];
        if (!n) continue;
        const B = bodies[i], M = this.M[i], tr = B.bvh.tris, C = this.cand[i];
        let lx = x, ly = y, lz = z;
        if (B.moving) { const dx = x - M[3], dy = y - M[7], dz = z - M[11]; lx = M[0] * dx + M[4] * dy + M[8] * dz; ly = M[1] * dx + M[5] * dy + M[9] * dz; lz = M[2] * dx + M[6] * dy + M[10] * dz; }
        for (let c = 0; c < n; c++) {
          closest(lx, ly, lz, tr, C[c] * 9);
          const ex = lx - cp[0], ey = ly - cp[1], ez = lz - cp[2], d = Math.sqrt(ex * ex + ey * ey + ez * ez), dep = R - d;
          if (dep > best && d > 1e-9) { best = dep; bi = i; bt = C[c]; nx = ex / d; ny = ey / d; nz = ez / d; qx = lx; qy = ly; qz = lz; }
        }
      }
      if (bi < 0) break;
      const B = bodies[bi], ph = B.phys[B.prop[bt]];
      let ux = 0, uy = 0, uz = 0;
      if (B.moving) {
        const M = this.M[bi], P = this.bodyMatrix(B, t0, this.P[bi]);
        // Surface velocity at the contact point.
        const kx = qx - nx * R, ky = qy - ny * R, kz = qz - nz * R;
        ux = ((M[0] - P[0]) * kx + (M[1] - P[1]) * ky + (M[2] - P[2]) * kz + M[3] - P[3]) / dt;
        uy = ((M[4] - P[4]) * kx + (M[5] - P[5]) * ky + (M[6] - P[6]) * kz + M[7] - P[7]) / dt;
        uz = ((M[8] - P[8]) * kx + (M[9] - P[9]) * ky + (M[10] - P[10]) * kz + M[11] - P[11]) / dt;
        const wx = M[0] * nx + M[1] * ny + M[2] * nz, wy = M[4] * nx + M[5] * ny + M[6] * nz, wz = M[8] * nx + M[9] * ny + M[10] * nz;
        nx = wx; ny = wy; nz = wz;
      }
      x += nx * best; y += ny * best; z += nz * best;
      if (ny > 0.35 && touched !== bi) {
        // Riding the same body as in the last step: take on its change of speed.
        if (B.moving && s[S.body] === bi) {
          let dx = ux - s[S.sx], dy = uy - s[S.sy], dz = uz - s[S.sz];
          const dn = dx * nx + dy * ny + dz * nz;
          dx -= dn * nx; dy -= dn * ny; dz -= dn * nz;
          if (Math.hypot(dx, dy, dz) < 2) { vx += dx * T.carry; vy += dy * T.carry; vz += dz * T.carry; }
        }
        touched = bi; tsx = ux; tsy = uy; tsz = uz;
      }
      let cvx = 0, cvy = 0, cvz = 0, drag = T.roll * ph.grip;
      if (ph.conveyor) {
        const c = ph.conveyor, M = this.M[bi];
        if (B.moving) { cvx = M[0] * c[0] + M[1] * c[1] + M[2] * c[2]; cvy = M[4] * c[0] + M[5] * c[1] + M[6] * c[2]; cvz = M[8] * c[0] + M[9] * c[1] + M[10] * c[2]; } else { cvx = c[0]; cvy = c[1]; cvz = c[2]; }
        drag = Math.max(drag, 2.2);
      }
      let rx = vx - ux, ry = vy - uy, rz = vz - uz;
      let vn = rx * nx + ry * ny + rz * nz;
      if (vn < 0) {
        const hit = -vn, e = hit > T.bounceMin ? T.restitution : 0;
        rx -= vn * nx; ry -= vn * ny; rz -= vn * nz;
        const f = it === 0 ? Math.exp(-drag * dt) : 1;
        rx = cvx + (rx - cvx) * f; ry = cvy + (ry - cvy) * f; rz = cvz + (rz - cvz) * f;
        let out = hit * e;
        if (ph.bounce && hit > 0.05) { out = Math.max(out, ph.bounce); if (this.events) this.events.push({ type: 'bumper', speed: ph.bounce, x, y, z, nx, ny, nz, body: bi }); }
        rx += nx * out; ry += ny * out; rz += nz * out;
        vx = rx + ux; vy = ry + uy; vz = rz + uz;
        if (this.events && hit > 0.9 && !ph.bounce) this.events.push({ type: 'impact', speed: hit, x: x - nx * R, y: y - ny * R, z: z - nz * R, nx, ny, nz, mat: ph.mat, body: bi });
      }
      if (ny > 0.35 || !G.on) { G.nx = nx; G.ny = ny; G.nz = nz; G.mat = ph.mat; G.body = bi; G.speed = Math.hypot(rx, ry, rz); G.rx = rx; G.ry = ry; G.rz = rz; }
      G.on = true;
      if (B.crumble && s[this.oC + B.ci] < 0) { s[this.oC + B.ci] = t; if (this.events) this.events.push({ type: 'crumble', body: bi, x, y, z }); }
      if (ph.button >= 0 && s[this.oB + ph.button] < 0) { s[this.oB + ph.button] = t; if (this.events) this.events.push({ type: 'button', id: st.buttons[ph.button], body: bi, x, y, z }); }
    }
    s[S.body] = touched; s[S.sx] = tsx; s[S.sy] = tsy; s[S.sz] = tsz;
    s[S.air] = G.on ? 0 : s[S.air] + dt;
    s[S.x] = x; s[S.y] = y; s[S.z] = z; s[S.vx] = vx; s[S.vy] = vy; s[S.vz] = vz; s[S.t] = t;

    if (this.events) {
      if (G.on) this.w.set((G.ny * G.rz - G.nz * G.ry) / R, (G.nz * G.rx - G.nx * G.rz) / R, (G.nx * G.ry - G.ny * G.rx) / R);
      const wl = this.w.length();
      if (wl > 1e-5) this.q.premultiply(TQ.setFromAxisAngle(TV.copy(this.w).divideScalar(wl), wl * dt)).normalize();
      this.#feathers(x, y, z);
    }
    if (s[S.status] === PLAY) {
      this.#goals(px, py, pz, x, y, z, t0);
      if (s[S.status] === PLAY && y < st.killY) { s[S.status] = FELL; if (this.events) this.events.push({ type: 'fall', x, y, z }); }
      if (s[S.status] === PLAY && !this.free && t >= st.time) { s[S.status] = TIMEOUT; if (this.events) this.events.push({ type: 'timeout' }); }
    }
  }

  local(B, x, y, z, out, from = this.M) {
    const M = from[B.index];
    if (!B.moving) { out[0] = x; out[1] = y; out[2] = z; return out; }
    const dx = x - M[3], dy = y - M[7], dz = z - M[11];
    out[0] = M[0] * dx + M[4] * dy + M[8] * dz; out[1] = M[1] * dx + M[5] * dy + M[9] * dz; out[2] = M[2] * dx + M[6] * dy + M[10] * dz;
    return out;
  }

  #goals(px, py, pz, x, y, z, t0) {
    for (const g of this.stage.goals) {
      if (g.body.moving) this.bodyMatrix(g.body, t0, this.P[g.body.index]); // where the gate was before this step: it may be the one that moves
      const a = this.local(g.body, px, py, pz, la, this.P), b = this.local(g.body, x, y, z, lb), e = g.inv.elements;
      const az = e[2] * a[0] + e[6] * a[1] + e[10] * a[2] + e[14], bz = e[2] * b[0] + e[6] * b[1] + e[10] * b[2] + e[14];
      if ((az > 0) === (bz > 0)) continue;
      const bx = e[0] * b[0] + e[4] * b[1] + e[8] * b[2] + e[12], by = e[1] * b[0] + e[5] * b[1] + e[9] * b[2] + e[13];
      if (Math.abs(bx) > GATE.half || by < 0 || by > GATE.height) continue;
      this.s[S.status] = GOAL; this.goal = g;
      if (this.events) this.events.push({ type: 'goal', goal: g, x, y, z, speed: Math.hypot(this.s[S.vx], this.s[S.vy], this.s[S.vz]) });
      return;
    }
  }

  #feathers(x, y, z) {
    if (this.s[S.status] !== PLAY) return;
    const F = this.stage.feathers;
    for (let i = 0; i < F.length; i++) {
      if (this.feathers[i]) continue;
      const p = this.local(F[i].body, x, y, z, la);
      const dx = p[0] - F[i].p[0], dy = p[1] - F[i].p[1], dz = p[2] - F[i].p[2];
      if (dx * dx + dy * dy + dz * dz < 0.95 * 0.95) { this.feathers[i] = true; this.events.push({ type: 'feather', index: i, worth: F[i].worth, x, y, z }); }
    }
  }
}

const TQ = new Quaternion(), TV = new Vector3(), la = [0, 0, 0], lb = [0, 0, 0];

/** 0..1: how hard a wind zone blows at clock t. */
export function zoneStrength(Z, t) {
  const p = Z.pulse;
  if (!p) return 1;
  const u = t / p.period + (p.phase ?? 0), f = u - Math.floor(u), d = p.duty ?? 0.5, e = 0.08;
  if (f > d) return 0;
  return Math.min(1, f / e, (d - f) / e);
}

const cp = new Float64Array(3);
/** Closest point on a triangle (Ericson, Real-Time Collision Detection 5.1.5). */
function closest(px, py, pz, T, o) {
  const ax = T[o], ay = T[o + 1], az = T[o + 2];
  const abx = T[o + 3] - ax, aby = T[o + 4] - ay, abz = T[o + 5] - az, acx = T[o + 6] - ax, acy = T[o + 7] - ay, acz = T[o + 8] - az;
  const apx = px - ax, apy = py - ay, apz = pz - az;
  const d1 = abx * apx + aby * apy + abz * apz, d2 = acx * apx + acy * apy + acz * apz;
  if (d1 <= 0 && d2 <= 0) { cp[0] = ax; cp[1] = ay; cp[2] = az; return; }
  const bpx = apx - abx, bpy = apy - aby, bpz = apz - abz;
  const d3 = abx * bpx + aby * bpy + abz * bpz, d4 = acx * bpx + acy * bpy + acz * bpz;
  if (d3 >= 0 && d4 <= d3) { cp[0] = ax + abx; cp[1] = ay + aby; cp[2] = az + abz; return; }
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) { const v = d1 / (d1 - d3); cp[0] = ax + v * abx; cp[1] = ay + v * aby; cp[2] = az + v * abz; return; }
  const cx = apx - acx, cy = apy - acy, cz = apz - acz;
  const d5 = abx * cx + aby * cy + abz * cz, d6 = acx * cx + acy * cy + acz * cz;
  if (d6 >= 0 && d5 <= d6) { cp[0] = ax + acx; cp[1] = ay + acy; cp[2] = az + acz; return; }
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) { const w = d2 / (d2 - d6); cp[0] = ax + w * acx; cp[1] = ay + w * acy; cp[2] = az + w * acz; return; }
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
    const w = (d4 - d3) / (d4 - d3 + (d5 - d6));
    cp[0] = ax + abx + w * (acx - abx); cp[1] = ay + aby + w * (acy - aby); cp[2] = az + abz + w * (acz - abz); return;
  }
  const den = 1 / (va + vb + vc), v = vb * den, w = vc * den;
  cp[0] = ax + abx * v + acx * w; cp[1] = ay + aby * v + acy * w; cp[2] = az + abz * v + acz * w;
}

const probeC = new Int32Array(MAXC), lp = [0, 0, 0];
/** Distance from a stage-space point to the nearest solid surface, or Infinity if none is within r. For the camera. */
export function clearance(sim, x, y, z, r) {
  let best = Infinity;
  for (const B of sim.stage.bodies) {
    if (!sim.solid[B.index]) continue;
    const p = sim.local(B, x, y, z, lp), n = B.bvh.query(p[0], p[1], p[2], r, probeC, MAXC);
    for (let i = 0; i < n; i++) {
      closest(p[0], p[1], p[2], B.bvh.tris, probeC[i] * 9);
      best = Math.min(best, Math.hypot(p[0] - cp[0], p[1] - cp[1], p[2] - cp[2]));
    }
  }
  return best <= r ? best : Infinity;
}
