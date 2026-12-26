// Can a person play this with a KEYBOARD and the real chase camera?
//   node tools/keyplay.mjs [ids...] [--runs 24] [--skill 0.9] [--jobs 8] [--shift] [--no-stick] [--json out.json]
//       Headless: Sim + ChaseCamera at 60 frames a second. The player may only hold one of the 9 key states, relative to
//       where the camera points right now, with a reaction delay and at least 80 ms per key state. "stick" is human() from solver.mjs.
//       Also measures the camera: framing, how much of the next 10 m of route is on screen, turn rates, clipping.
//   ... --shift  also a player who uses Shift for a gentler lean   --pad  the same player with an analogue stick   --err '{"lag":0.03}'  a slower display or hand
//   ... --react 0.18  the whole reaction time in seconds (default 0.2 - 0.09 * skill; people need 0.2 or so, less what they can see coming)
//   ... --brief  only the success rates, the better of keys and keys with Shift, and where that player loses
//   ... --camera <file.js>    another camera module, to compare   --tune '{"rate":3}'   change fields of the camera
//   node tools/keyplay.mjs --scenes [--camera file]     synthetic camera tests: braking, bumps, turntable, half-pipe, tower ...
//   node tools/keyplay.mjs ferry dry-harbor --page [--runs 3] [--lockstep] [--shots dir]
//       The real game in headless Chrome with real key events. --lockstep steps the page frame by frame, so it can be compared
//       digit for digit with the headless run of the same seed; without it the page runs in real time.
//   node tools/keyplay.mjs --input
//       Every way of steering in the real page: keys, diagonals, Shift, focus loss, mouse, touch, mocked gamepads.
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { writeFileSync, mkdirSync } from 'node:fs';
import { PerspectiveCamera, Vector3, Quaternion, Matrix4 } from 'three';
import { compileStage, Sim, S, PLAY, GOAL, FELL, TUNE, clearance } from '../src/sim/stage.js';
import { expand, isRoost, load, loaded as stageById } from './stages.mjs';
import { human, routeOf } from './solver.mjs';

const FRAME = 1 / 60, SUB = 4, LOOK_DT = 1 / 120, DEG = 180 / Math.PI;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const rng = (seed) => { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };

/** Key states: [x right, y forward, fine]. Index 0 is "no key". */
const KEYS9 = [[0, 0], [0, 1], [1, 1], [1, 0], [1, -1], [0, -1], [-1, -1], [-1, 0], [-1, 1]].map(([x, y]) => ({ x, y, slow: false }));
const KEYS17 = [...KEYS9, ...KEYS9.slice(1).map((k) => ({ ...k, slow: true }))];
/** The same player with an analogue stick (20 leans, still relative to the camera): shows what the keys alone cost. */
const PAD = [KEYS9[0], ...Array.from({ length: 12 }, (_, i) => ({ x: Math.cos(i * Math.PI / 6), y: Math.sin(i * Math.PI / 6), m: 1 })), ...Array.from({ length: 8 }, (_, i) => ({ x: Math.cos(i * Math.PI / 4), y: Math.sin(i * Math.PI / 4), m: 0.5 }))];
const SETS = { keys: KEYS9, shift: KEYS17, pad: PAD };
export const codesOf = (k) => [k.y > 0 && 'ArrowUp', k.y < 0 && 'ArrowDown', k.x < 0 && 'ArrowLeft', k.x > 0 && 'ArrowRight', k.slow && 'ShiftLeft'].filter(Boolean);
/** The same sum as game.js: keys, camera yaw -> pull in world directions. */
export const toWorld = (k, yaw, fine = 0.45) => {
  const l = Math.hypot(k.x, k.y); if (!l) return [0, 0];
  const m = (k.m ?? (k.slow ? fine : 1)) / l, r = k.x * m, f = k.y * m;
  return [-Math.sin(yaw) * f + Math.cos(yaw) * r, -Math.cos(yaw) * f - Math.sin(yaw) * r];
};

/**
 * How wrong the player reads the picture. The default is as good as human(): with an analogue stick and a camera that never
 * turns ("--pad") both get the same results, so what is left is the cost of the keys and of the camera.
 * --err '{"pos":1,"vel":1,"lapse":1}' adds misjudged places and speeds and moments of inattention.
 */
export const ERR = { yaw: 1, pos: 0, vel: 0, lapse: 0, time: 1, foresee: 1, lag: 0 };

/** The simulated person. tick() is called often with what is on screen and says which keys are down. */
export class KeyPlayer {
  constructor(def, stage, seed, skill, set = 'keys') {
    this.look = new Sim(stage); this.route = routeOf(def, stage); this.R = rng(seed * 7919 + 13);
    this.skill = skill; this.keys = SETS[set];
    this.delay = 0.2 - 0.09 * skill; this.top = 7 + 7 * skill;
    this.g = 0; this.held = this.keys[0]; this.heldAt = -1; this.next = null; this.nextAt = 0; this.plan = -1; this.changes = 0; this.seen = null; this.swing = 0;
  }
  gauss() { return Math.sqrt(-2 * Math.log(1 - this.R())) * Math.cos(2 * Math.PI * this.R()); }

  tick(s, yaw) {
    const t = s[S.t];
    // Anyone can see the view swinging and allow for it a little way ahead.
    if (this.seen && t > this.seen[0]) this.swing += (wrap(yaw - this.seen[1]) / (t - this.seen[0]) - this.swing) * Math.min(1, (t - this.seen[0]) * 12);
    this.seen = [t, yaw];
    // A decision takes effect after the reaction time, and no key state lasts less than 80 ms.
    if (this.next && t >= this.nextAt && t - this.heldAt >= 0.08) { if (this.next !== this.held) { this.held = this.next; this.heldAt = t; this.changes++; } this.next = null; }
    if (!this.next && t >= this.plan) { this.plan = t + 0.1; this.next = this.decide(s, yaw); this.nextAt = t + Math.max(0.06, this.delay + ERR.lag + this.gauss() * 0.03 * ERR.time); }
    return this.held;
  }

  decide(s, yawTrue) {
    const { look, route, skill } = this, L = look.s, blur = 1.2 - skill;
    if (this.R() < 0.1 * blur * ERR.lapse) return this.held; // a lapse: nothing changes this time
    // Nobody reads angle, place and speed off a leaning course exactly. human() has the same error, in its thumb.
    const yaw = yawTrue + this.gauss() * (24 - 15 * skill) / DEG * ERR.yaw;
    s = Float64Array.from(s); s[S.x] += this.gauss() * 0.25 * blur * ERR.pos; s[S.z] += this.gauss() * 0.25 * blur * ERR.pos;
    { const k = 1 + this.gauss() * 0.3 * blur * ERR.vel; s[S.vx] *= k; s[S.vz] *= k; }
    this.g = route.at(s[1], s[2], s[3], this.g);
    const step = (a, sec) => { for (let i = 0; i < sec / LOOK_DT && L[S.status] === PLAY; i++) look.step(a[0], a[1], LOOK_DT); };
    const ahead = yaw + this.swing * (this.delay + 0.1) * ERR.foresee, dirs = this.keys.map((k) => toWorld(k, ahead)), now = toWorld(this.held, yaw + this.swing * this.delay * 0.35 * ERR.foresee);
    let bs = -1e9, best = this.keys[0];
    for (let i = 0; i < this.keys.length; i++) {
      look.load(s); step(now, (this.delay + ERR.lag) * 0.7); step(dirs[i], 0.4);
      const g1 = route.at(L[1], L[2], L[3], this.g), off = route.off, v = Math.hypot(L[4], L[6]);
      // Then try to stop, with keys again. Somebody who dares only sees where they would fly to.
      if (this.dare) step([0, 0], 0.35);
      else for (let q = 0; q < 6; q++) {
        const vv = Math.hypot(L[4], L[6]);
        let bd = [0, 0], bb = 0.3;
        if (vv > 1) for (const d of dirs) { const c = -(d[0] * L[4] + d[1] * L[6]) / vv; if (c > bb) { bb = c; bd = d; } }
        step(bd, 0.12);
      }
      const st = L[S.status], g2 = route.at(L[1], L[2], L[3], this.g), off2 = route.off;
      let sc = (g1 + g2) / 2 - Math.max(0, Math.max(off, off2) - 0.6) * (0.5 + skill * 0.4) - Math.max(0, v - this.top) * 0.6;
      if (st === GOAL) sc += look.goal.type === (look.stage.def.wants ?? look.goal.type) ? 30 : -60; else if (st === FELL) sc -= 60;
      if (L[2] < s[2] - 4 && !look.ground.on) sc -= 40;
      if (this.keys[i] === this.held) sc += 0.02; // fingers are lazy
      if (sc > bs) { bs = sc; best = this.keys[i]; }
    }
    return best;
  }
}

/** What game.js does with the picture: lean the course about the ball, then move the camera. */
export class Rig {
  constructor(Chase, sim, yaw, tune) {
    this.sim = sim; this.camera = new PerspectiveCamera(58, 16 / 9, 0.12, 9000); this.chase = new Chase(this.camera);
    if (tune) Object.assign(this.chase.tune ?? this.chase, tune);
    this.ball = new Vector3(); this.vel = new Vector3(); this.q = new Quaternion(); this.tilt = new Matrix4(); this.toStage = new Matrix4(); this.p = new Vector3();
    this.pose(); this.chase.snap(this.ball, yaw);
    for (let i = 0; i < 75; i++) this.chase.follow(FRAME, this.ball, this.vel, true, sim, this.toStage, true); // the "ready" pause
  }
  pose() {
    const s = this.sim.s, m = Math.hypot(s[S.tx], s[S.tz]), a = m * TUNE.maxTilt;
    this.ball.set(s[S.x], s[S.y], s[S.z]); this.vel.set(s[S.vx], s[S.vy], s[S.vz]);
    const g = new Vector3(0, -1, 0); if (m > 1e-6) g.set(Math.sin(a) * s[S.tx] / m, -Math.cos(a), Math.sin(a) * s[S.tz] / m);
    this.q.setFromUnitVectors(g, new Vector3(0, -1, 0));
    this.p.copy(this.ball).applyQuaternion(this.q).negate().add(this.ball);
    this.tilt.compose(this.p, this.q, new Vector3(1, 1, 1)); this.toStage.copy(this.tilt).invert();
  }
  frame(ix, iz) {
    for (let i = 0; i < SUB; i++) this.sim.step(ix, iz, FRAME / SUB);
    for (const e of this.sim.events ?? []) { if (e.type === 'impact') this.chase.shake = Math.max(this.chase.shake, Math.min(1, e.speed / 14) * 1.2); if (e.type === 'bumper') this.chase.shake = Math.max(this.chase.shake, 0.9); }
    if (this.sim.events) this.sim.events.length = 0;
    this.pose();
    this.chase.follow(FRAME, this.ball, this.vel, this.sim.ground.on, this.sim, this.toStage, false);
    this.camera.updateMatrixWorld(); this.camera.matrixWorldInverse.copy(this.camera.matrixWorld).invert();
  }
}

/** Collects camera numbers frame by frame. */
export class Meter {
  constructor(rig, route) { this.rig = rig; this.route = route; this.n = 0; this.a = {}; this.rates = []; this.accs = []; this.pq = null; this.pw = 0; this.yawWas = rig.chase.yaw; this.yr = 0; this.ys = []; this.yawAcc = []; this.pulls = 0; }
  add(k, v) { this.a[k] = (this.a[k] ?? 0) + v; }
  frame(g) {
    const { rig } = this, c = rig.camera, sim = rig.sim, v = new Vector3(), l = new Vector3();
    this.n++;
    v.copy(rig.ball).project(c);
    const y = (1 - v.y) / 2; this.ys.push(y);
    this.add('band', y >= 0.45 && y <= 0.75 && Math.abs(v.x) < 0.5 ? 1 : 0);
    // How fast the view turns, and how abruptly that changes.
    if (this.pq) { const w = this.pq.angleTo(c.quaternion) * DEG / FRAME; this.rates.push(w); }
    this.pq = (this.pq ?? new Quaternion()).copy(c.quaternion);
    const yr = wrap(rig.chase.yaw - this.yawWas) * DEG / FRAME; this.yawWas = rig.chase.yaw; this.yawAcc.push(Math.abs(yr - this.yr) / FRAME); this.yr = yr; this.accs.push(Math.abs(yr));
    // Camera against the stage: how near is the nearest surface, and is something between camera and ball?
    l.copy(c.position).applyMatrix4(rig.toStage);
    const near = clearance(sim, l.x, l.y, l.z, 0.17);
    this.add('clip', near < 0.17 ? 1 : 0);
    let hid = 0; const far = l.distanceTo(rig.ball);
    for (let d = 0.75; d < far - 0.1 && !hid; d += 0.2) { v.copy(rig.ball).lerp(l, d / far); if (clearance(sim, v.x, v.y, v.z, 0.1) < 0.1) hid = 1; }
    this.add('hid', hid);
    this.add('short', (rig.chase.pull ?? 1) < 0.75 ? 1 : 0);
    if (this.route) {
      const R = this.route, e = c.matrixWorldInverse;
      let seen = 0, all = 0, i = 1;
      for (let d = 2; d <= 10; d += 2) {
        const at = Math.min(R.len, g + d); if (g + d > R.len + 2) break;
        while (i < R.p.length - 1 && R.c[i] < at) i++;
        const a = R.p[i - 1], b = R.p[i], k = (at - R.c[i - 1]) / (R.c[i] - R.c[i - 1] || 1);
        v.set(a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k);
        if (d === 6) { const want = Math.atan2(-(v.x - rig.ball.x), -(v.z - rig.ball.z)); this.add('miss', Math.abs(wrap(want - rig.chase.yaw)) * DEG); this.add('missN', 1); }
        v.applyMatrix4(rig.tilt).applyMatrix4(e); all++;
        if (v.z < -0.2) { v.applyMatrix4(c.projectionMatrix); if (Math.abs(v.x) < 0.97 && Math.abs(v.y) < 0.97) seen++; }
      }
      if (all) { this.add('route', seen / all); this.add('routeN', 1); }
    }
  }
  result() {
    const q = (L, p) => { if (!L.length) return 0; const s = Float64Array.from(L).sort(); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; }, a = this.a, n = this.n || 1;
    return { n, band: a.band / n, clip: a.clip / n, hid: a.hid / n, short: a.short / n, route: a.route / (a.routeN || 1), miss: a.miss / (a.missN || 1), yaw95: q(this.accs, 0.95), yawMax: q(this.accs, 1), acc95: q(this.yawAcc, 0.95), acc99: q(this.yawAcc, 0.99), view95: q(this.rates, 0.95), view99: q(this.rates, 0.99), y05: q(this.ys, 0.05), y95: q(this.ys, 0.95) };
  }
}

/** dare: a speed. The player holds that pace and never asks whether they could still stop. */
export function keyRun(Chase, id, seed, skill, { set = 'keys', tune = null, meter = true, trace = false, dare = 0 } = {}) {
  const def = stageById(id), stage = compileStage(def), sim = new Sim(stage, { events: true });
  const rig = new Rig(Chase, sim, stage.start.yaw / DEG, tune), who = Object.assign(new KeyPlayer(def, stage, seed, skill, set), dare ? { dare, top: dare } : {}), m = meter ? new Meter(rig, who.route) : null, tr = [];
  while (sim.s[S.status] === PLAY) {
    const k = who.tick(sim.s, rig.chase.yaw), w = toWorld(k, rig.chase.yaw);
    if (trace) tr.push([sim.s[S.t], sim.s[S.x], sim.s[S.y], sim.s[S.z], rig.chase.yaw]);
    rig.frame(w[0], w[1]);
    m?.frame(who.g);
  }
  return { status: sim.s[S.status], type: sim.goal?.type, time: sim.s[S.t], g: who.g, len: who.route.len, pos: [sim.s[S.x], sim.s[S.y], sim.s[S.z]], changes: who.changes, cam: m?.result(), trace: tr };
}

const loadCamera = async (f) => (await import(f ? pathToFileURL(resolve(f)).href : '../src/game/camera.js')).ChaseCamera;

// ---------------------------------------------------------------- synthetic scenes

/** Each scene: a stage, a script (t, yaw) -> [right, forward], seconds. Prints what the view does. */
const flat = (more = [], w = 60) => [{ shape: 'box', size: [w, 1, 120], pos: [0, 0, -30] }, ...more];
const SCENES = {
  'stand still': { parts: flat(), sec: 4, in: () => [0, 0] },
  'roll ahead': { parts: flat(), sec: 4, in: () => [0, 1] },
  'turn 90 at speed': { parts: flat(), sec: 6, in: (t) => (t < 2 ? [0, 1] : [1, 0.3]) },
  'brake to a stop': { parts: flat(), sec: 6, in: (t, y, v) => (t < 1.6 ? [0, 1] : v > 0.8 ? [0, -1] : [0, 0]) },
  'back up 3 s': { parts: flat(), sec: 6, in: (t) => (t < 1 ? [0, 1] : [0, -1]) },
  'left right left': { parts: flat(), sec: 8, in: (t) => [Math.floor(t / 0.6) % 2 ? 1 : -1, 1] },
  'tiny nudges': { parts: flat(), sec: 6, in: (t) => (t % 1 < 0.12 ? [[1, 0], [0, 1], [-1, 0], [0, -1]][Math.floor(t) % 4] : [0, 0]) },
  'wall bump': { parts: flat([{ shape: 'box', size: [20, 5, 1], pos: [0, 4, -14] }]), sec: 6, in: (t) => (t < 2.4 ? [0, 1] : [0, 0]) },
  'wall behind': { parts: flat([{ shape: 'box', size: [20, 6, 1], pos: [0, 5, 2.2] }]), sec: 4, in: (t) => (t < 1 ? [0, 0] : [0, 1]) },
  'turntable at rest': { parts: [{ shape: 'disc', r: 9, h: 1, move: { type: 'spin', axis: 'y', period: 10 } }], start: [4, 0.6, 0], sec: 8, in: () => [0, 0] },
  'lift': { parts: [{ shape: 'box', size: [6, 1, 6], move: { type: 'slide', by: [0, 8, 0], period: 9, dwell: 0.3 } }], sec: 9, in: () => [0, 0] },
  'steep drop 20 deg': { parts: [{ shape: 'box', size: [5, 1, 60], rot: [-20, 0, 0], pos: [0, -9, -24] }, { shape: 'box', size: [8, 1, 8], pos: [0, 1.35, 5.5] }], start: [0, 2.2, 5], sec: 5, in: () => [0, 1] },
  'climb 14 deg': { parts: [{ shape: 'box', size: [5, 1, 80], rot: [14, 0, 0], pos: [0, 0, -30] }], start: [0, -6.4, 0], sec: 5, in: () => [0, 1] },
  'half-pipe swing': { parts: [{ shape: 'pipe', points: [[0, 0, 4], [0, -1, -40], [0, -2, -90]], radius: 3.2, arc: 180 }], start: [0, 0.6, 2], sec: 8, in: (t) => [Math.sin(t * 2.2), 0.8] },
  'tower spiral': { parts: [{ shape: 'track', points: Array.from({ length: 60 }, (_, i) => [Math.cos(i / 8) * 7, i * 0.13, Math.sin(i / 8) * 7]), width: 3.4, walls: 0.6 }, { shape: 'post', r: 4.6, h: 12, pos: [0, -2, 0] }], start: [6.9, 0.75, 1], yaw: 180, sec: 9, in: (t, y, v, s) => { const want = Math.atan2(s[S.x], s[S.z]) + 0, ty = Math.atan2(s[S.z], -s[S.x]); const d = wrap(want - y); return [0, 0, d, ty]; }, orbit: true },
  'fall off': { parts: [{ shape: 'box', size: [6, 1, 14], pos: [0, 0, -4] }], sec: 3, in: () => [0, 1] },
};
function scenes(Chase, tune) {
  const rows = [];
  for (const [name, d] of Object.entries(SCENES)) {
    const def = { id: name, time: 99, killY: -40, start: { pos: d.start ?? [0, 0.6, 0], yaw: d.yaw ?? 0 }, parts: d.parts };
    const stage = compileStage(def), sim = new Sim(stage, { events: true }), rig = new Rig(Chase, sim, stage.start.yaw / DEG, tune), m = new Meter(rig, null);
    let turned = 0, was = rig.chase.yaw, lag = 0, over = 0;
    while (sim.s[S.t] < d.sec && sim.s[S.status] === PLAY) {
      const s = sim.s, y = rig.chase.yaw, v = Math.hypot(s[S.vx], s[S.vz]);
      let w;
      if (d.orbit) { // steer along the ring, holding radius 7 and 6 units/s
        const r = Math.hypot(s[S.x], s[S.z]), tx = -s[S.z] / r, tz = s[S.x] / r, e = (7 - r) * 3, vt = s[S.vx] * tx + s[S.vz] * tz, f = (6 - vt) * 0.6, c = -(vt * vt) / r / 12.5;
        w = [tx * f + (s[S.x] / r) * (e * 0.3 + c), tz * f + (s[S.z] / r) * (e * 0.3 + c)];
      } else { const [r, f] = d.in(s[S.t], y, v, s), l = Math.max(1, Math.hypot(r, f)); w = [(-Math.sin(y) * f + Math.cos(y) * r) / l, (-Math.cos(y) * f - Math.sin(y) * r) / l]; }
      rig.frame(w[0], w[1]); m.frame(0);
      const dy = wrap(rig.chase.yaw - was); turned += Math.abs(dy); was = rig.chase.yaw;
      if (v > 3) { const e = Math.abs(wrap(Math.atan2(-s[S.vx], -s[S.vz]) - rig.chase.yaw)) * DEG; lag = Math.max(lag, e); over = e; }
    }
    const r = m.result();
    rows.push({ scene: name, 'turned°': Math.round(turned * DEG), 'max lag°': Math.round(lag), 'end lag°': Math.round(over), 'yaw max °/s': Math.round(r.yawMax), 'acc99 °/s²': Math.round(r.acc99), 'view99 °/s': Math.round(r.view99), 'ball y': `${r.y05.toFixed(2)}-${r.y95.toFixed(2)}`, 'band%': Math.round(r.band * 100), 'clip%': Math.round(r.clip * 100), 'hidden%': Math.round(r.hid * 100), 'short%': Math.round(r.short * 100) });
  }
  console.table(rows);
}

// ---------------------------------------------------------------- the real page

async function page(ids, { runs, skill, set, lockstep, shots, Chase }) {
  const { chromium } = await import('playwright-core');
  if (shots) mkdirSync(shots, { recursive: true });
  const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--autoplay-policy=no-user-gesture-required'] });
  const queue = [...ids];
  const one = async () => {
    for (let id; (id = queue.shift());) {
      const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
      const errs = new Set(); p.on('pageerror', (e) => { const m = e.message.slice(0, 300); if (!errs.has(m)) { errs.add(m); console.log(`[pageerror] ${m}`); } });
      await p.addInitScript(() => { try { localStorage.setItem('super-bird-ball.v1', JSON.stringify({ settings: { quality: 'medium' } })); } catch { /* blocked */ } });
      await p.goto(`http://localhost:5173/?stage=${id}`);
      await p.waitForFunction(() => window.game?.state === 'intro', null, { timeout: 120000 });
      const def = stageById(id), res = [];
      for (let seed = 1; seed <= runs; seed++) {
        const stage = compileStage(def), who = new KeyPlayer(def, stage, seed, skill, set);
        let down = [], shot = 0;
        const press = async (k) => { const want = codesOf(k); for (const c of down) if (!want.includes(c)) await p.keyboard.up(c); for (const c of want) if (!down.includes(c)) await p.keyboard.down(c); down = want; };
        const read = () => p.evaluate(() => ({ s: [...game.sim.s], yaw: game.chase.yaw, state: game.state, fps: game.pipeline.stats.fps }));
        let r, worst = 0, fps = [];
        if (lockstep) {
          const ref = keyRun(Chase, id, seed, skill, { set, meter: false, trace: true });
          await p.evaluate(() => { game.hidden = true; });
          await p.waitForTimeout(80);
          await p.evaluate(() => { game.ready(); for (let i = 0; i < 400 && game.state === 'ready'; i++) game.frame(1 / 60); });
          for (let i = 0; ; i++) {
            r = await read();
            if (r.state !== 'play') break;
            const q = ref.trace[i]; if (q && r.s[0] < 12) worst = Math.max(worst, Math.hypot(q[1] - r.s[1], q[2] - r.s[2], q[3] - r.s[3]));
            await press(who.tick(Float64Array.from(r.s), r.yaw));
            await p.evaluate(() => game.frame(1 / 60));
            if (shots && i % 90 === 60 && shot < 12) await p.screenshot({ path: `${shots}/${id}-${seed}-${String(++shot).padStart(2, '0')}.jpg`, type: 'jpeg', quality: 85 });
          }
          await p.evaluate(() => { game.hidden = false; });
          res.push({ seed, ok: ['goal', 'clear'].includes(r.state), t: r.s[0], g: who.g, ref: ref.status === GOAL, worst });
        } else {
          await p.evaluate(() => game.ready());
          await p.waitForFunction(() => game.state === 'play');
          for (;;) {
            r = await read();
            if (r.state !== 'play') break;
            fps.push(r.fps);
            await press(who.tick(Float64Array.from(r.s), r.yaw));
            if (shots && r.s[0] > shot * 2 + 1 && shot < 12) await p.screenshot({ path: `${shots}/${id}-${seed}-${String(++shot).padStart(2, '0')}.jpg`, type: 'jpeg', quality: 85 });
            await p.waitForTimeout(12);
          }
          res.push({ seed, ok: ['goal', 'clear'].includes(r.state), t: r.s[0], g: who.g, fps: fps.sort((x, y) => x - y)[fps.length >> 1] });
        }
        await press(KEYS9[0]);
        await p.waitForTimeout(200);
      }
      const won = res.filter((x) => x.ok).length;
      console.log(`${id} page${lockstep ? ' (lockstep)' : ''}: ${won}/${res.length} bells | ${res.map((x) => `#${x.seed} ${x.ok ? "bell" : `lost at ${x.g?.toFixed(0)}m`} ${x.t.toFixed(1)}s${x.fps ? ` ${x.fps.toFixed(0)}fps` : ''}${x.worst !== undefined ? ` (headless ${x.ref ? 'bell' : 'lost'}, apart ${x.worst.toExponential(1)})` : ''}`).join(', ')}`);
      await p.close();
    }
  };
  await Promise.all([one(), one()]);
  await b.close();
}

// ---------------------------------------------------------------- input devices

async function inputs() {
  const { chromium } = await import('playwright-core');
  const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage({ viewport: { width: 1000, height: 600 }, hasTouch: true }), K = p.keyboard, M = p.mouse, cdp = await p.context().newCDPSession(p);
  p.on('pageerror', (e) => console.log('[pageerror]', e.message.slice(0, 300)));
  await p.addInitScript(() => {
    localStorage.setItem('super-bird-ball.v1', JSON.stringify({ settings: { quality: 'low' } }));
    const pads = (window.pads = []); navigator.getGamepads = () => pads;
    window.pad = (i, axes, buttons = []) => { pads[i] = { index: i, connected: true, axes, buttons: Array.from({ length: 17 }, (_, k) => ({ pressed: buttons.includes(k) })) }; };
  });
  await p.goto('http://localhost:5173/?stage=slipway');
  await p.waitForFunction(() => window.game?.state === 'intro', null, { timeout: 120000 });
  const start = async () => { await p.evaluate(() => { game.paused = false; game.ready(); }); await p.waitForFunction(() => game.state === 'play'); await p.evaluate(() => { game.sim.free = true; game.sim.step = () => {}; }); };
  await start();
  let bad = 0;
  const lean = async () => { await p.waitForTimeout(90); return p.evaluate(() => [game.input.x, game.input.y, game.input.source, game.paused, game.state]); };
  const is = async (what, x, y, extra) => { const g = await lean(), ok = Math.abs(g[0] - x) < 0.03 && Math.abs(g[1] - y) < 0.03 && (!extra || extra(g)); if (!ok) bad++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}: ${g[0].toFixed(2)}, ${g[1].toFixed(2)} (${g[2]}${g[3] ? ', paused' : ''})`); };
  const q = Math.SQRT1_2;
  await K.down('ArrowUp'); await is('up', 0, 1);
  await K.down('ArrowRight'); await is('up + right', q, q);
  await K.down('KeyW'); await is('W as well: still a true diagonal', q, q); await K.up('KeyW');
  await K.down('ShiftLeft'); await is('with Shift', q * 0.45, q * 0.45); await K.up('ShiftLeft');
  await K.down('ArrowLeft'); await is('left before right is let go: left wins', -q, q);
  await K.up('ArrowLeft'); await is('left up again: right is still held', q, q);
  await K.up('ArrowUp'); await is('up let go', 1, 0); await K.up('ArrowRight'); await is('nothing held', 0, 0);
  for (const [k, x, y] of [['KeyW', 0, 1], ['KeyA', -1, 0], ['KeyS', 0, -1], ['KeyD', 1, 0]]) { await K.down(k); await is(k, x, y); await K.up(k); }
  await K.down('ArrowUp'); await p.evaluate(() => dispatchEvent(new Event('blur'))); await is('focus lost with up held', 0, 0); await K.up('ArrowUp');
  await K.down('ArrowUp'); await K.press('Escape'); await is('paused with up held', 0, 0, (g) => g[3]); await K.up('ArrowUp'); await K.press('Escape'); await is('resumed after letting go', 0, 0, (g) => !g[3]);
  await M.move(500, 300); await M.down(); await is('mouse down', 0, 0); await M.move(560, 300, { steps: 4 }); await is('mouse 60 px right', 0.41, 0);
  await M.move(500, 100, { steps: 6 }); const far = await lean(); await M.move(500, 160, { steps: 6 }); const back = await lean();
  console.log(`${far[1] > 0.8 && back[1] < 0.75 ? 'ok  ' : (bad++, 'FAIL')} mouse far up, then 60 px back: ${far[1].toFixed(2)} -> ${back[1].toFixed(2)} (the anchor trails)`);
  await M.up(); await is('mouse up', 0, 0);
  await M.down({ button: 'right' }); await M.move(600, 300); await is('right button does nothing', 0, 0); await M.up({ button: 'right' });
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y, id]) => ({ x, y, id })) });
  await touch('touchStart', [[300, 400, 1]]); await touch('touchMove', [[300, 340, 1]]); await touch('touchMove', [[300, 200, 1]]); await is('touch far up', 0, 1, (g) => g[2] === 'touch');
  await touch('touchStart', [[300, 200, 1], [700, 400, 2]]); await touch('touchMove', [[300, 200, 1], [900, 400, 2]]); await is('a second finger changes nothing', 0, 1);
  await touch('touchEnd', []); await is('touch end', 0, 0);
  await p.evaluate(() => pad(0, [0.09, -0.08])); await is('pad at rest, inside the dead zone', 0, 0);
  await p.evaluate(() => pad(1, [0, -1])); await is('second pad, stick up', 0, 1, (g) => g[2] === 'gamepad');
  await p.evaluate(() => { pad(1, [0.707, 0.707]); }); await is('stick down right', q * 0.698 / 0.707 * 1.0, -q * 0.698 / 0.707 * 1.0);
  await p.evaluate(() => { pad(1, [0, 0], [14]); }); await is('d-pad left', -1, 0);
  await p.evaluate(() => { pad(1, [0.25, 0]); }); await K.down('ArrowUp'); await is('drifting stick against a held key: the key wins', 0, 1); await K.up('ArrowUp');
  await p.evaluate(() => { pad(1, [0, 0], [9]); }); await is('Start pauses', 0, 0, (g) => g[3]);
  await p.evaluate(() => { pad(1, [0, 0]); }); await p.waitForTimeout(80); await p.evaluate(() => { pad(1, [0, 0], [9]); }); await is('Start resumes', 0, 0, (g) => !g[3]);
  await p.evaluate(() => { pad(1, [0, -1]); }); await lean(); await p.evaluate(() => { pads.length = 0; dispatchEvent(new Event('gamepaddisconnected')); }); await is('pad unplugged in play: pauses', 0, 0, (g) => g[3]);
  await b.close();
  console.log(bad ? `${bad} input problem(s)` : 'all input checks pass'); process.exitCode = bad ? 1 : 0;
}

// ---------------------------------------------------------------- command line

if (!isMainThread && workerData?.keyplay) {
  const Chase = await loadCamera(workerData.camera);
  Object.assign(ERR, workerData.err);
  parentPort.on('message', async (j) => {
    if (!j) { process.exit(0); }
    let r;
    try { await load(j.id); r = j.mode === 'stick' ? human(stageById(j.id), j.seed, j.skill) : keyRun(Chase, j.id, j.seed, j.skill, { set: j.mode, tune: workerData.tune, meter: workerData.meter }); } catch (e) { r = { error: String(e.stack ?? e) }; }
    parentPort.postMessage({ ...j, r });
  });
} else if (isMainThread && process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const argv = process.argv.slice(2), opt = (n, d) => { const i = argv.indexOf(`--${n}`); return i < 0 ? d : argv.splice(i, 2)[1]; }, bool = (n) => { const i = argv.indexOf(`--${n}`); if (i < 0) return false; argv.splice(i, 1); return true; };
  const jobs = Number(opt('jobs', 8)), skill = Number(opt('skill', 0.9)), camera = opt('camera', ''), tune = JSON.parse(opt('tune', 'null')), err = JSON.parse(opt('err', 'null')), json = opt('json', ''), shots = opt('shots', '');
  const shift = bool('shift'), pad = bool('pad'), noStick = bool('no-stick'), isPage = bool('page'), lockstep = bool('lockstep'), isScenes = bool('scenes'), isInput = bool('input'), brief = bool('brief'), react = Number(opt('react', 0)), runs = Number(opt('runs', isPage ? 3 : 24));
  Object.assign(ERR, err); if (react) ERR.lag = react - (0.2 - 0.09 * skill);
  const ids = isScenes || isInput ? [] : expand(argv).filter((id) => !isRoost(id)), Chase = await loadCamera(camera);
  for (const id of ids) await load(id);
  if (isScenes) scenes(Chase, tune);
  else if (isInput) await inputs();
  else if (isPage) await page(ids, { runs, skill, set: shift ? 'shift' : 'keys', lockstep, shots, Chase });
  else report: {
    const queue = [], out = Object.fromEntries(ids.map((id) => [id, { keys: [], shift: [], pad: [], stick: [] }]));
    for (const id of ids) for (let seed = 1; seed <= runs; seed++) for (const mode of ['keys', ...(shift ? ['shift'] : []), ...(pad ? ['pad'] : []), ...(noStick ? [] : ['stick'])]) queue.push({ id, seed, mode, skill });
    await Promise.all(Array.from({ length: Math.min(jobs, queue.length) }, () => new Promise((done, fail) => {
      const w = new Worker(new URL(import.meta.url), { workerData: { keyplay: true, camera, tune, err: ERR, meter: !brief } });
      const feed = () => { const j = queue.shift(); if (j) w.postMessage(j); else { w.terminate(); done(); } };
      w.on('message', (m) => { if (m.r.error) { console.log(m.id, m.r.error); } else out[m.id][m.mode].push(m.r); feed(); }); w.on('error', fail); feed();
    })));
    const rate = (L) => (L.length ? Math.round(100 * L.filter((x) => x.status === GOAL).length / L.length) : null), avg = (L, f) => L.reduce((a, x) => a + f(x), 0) / (L.length || 1);
    const p = (v, n = 4) => String(v ?? '-').padStart(n);
    if (brief) {
      console.log(`reaction ${(0.2 - 0.09 * skill + ERR.lag).toFixed(2)} s, skill ${skill}, ${runs} tries each\nstage                keys shift  best   time (median, slowest) | where the better player loses (metres along the route)`);
      const rows = [];
      for (const id of ids) {
        const k = rate(out[id].keys), s = rate(out[id].shift), L = (s ?? -1) > k ? out[id].shift : out[id].keys, win = L.filter((x) => x.status === GOAL).map((x) => x.time).sort((a, b) => a - b), lost = {};
        for (const x of L) if (x.status !== GOAL) { const m = `${Math.round(x.g / 5) * 5}m${x.status === 3 ? '(clock)' : ''}`; lost[m] = (lost[m] ?? 0) + 1; }
        rows.push({ id, keys: k, shift: s, best: Math.max(k, s ?? 0), runs: out[id] });
        console.log(`${id.padEnd(20)}${p(k)} ${p(s, 5)} ${p(Math.max(k, s ?? 0), 5)}  ${p(win[win.length >> 1]?.toFixed(1), 5)} ${p(win.at(-1)?.toFixed(1), 5)} | ${Object.entries(lost).sort((a, b) => parseInt(a[0]) - parseInt(b[0])).map(([a, v]) => `${a}:${v}`).join(' ')}`);
      }
      if (json) writeFileSync(json, JSON.stringify(rows));
      break report;
    }
    console.log('stage                keys stick shift   pad  time  taps/s | band% route% miss° | yaw95 yawMax acc99 view99 | clip% hidden% short% | where keys lose (metres along the route)');
    const sum = [];
    for (const id of ids) {
      const { keys, stick, shift: sh, pad: an } = out[id], c = (k) => avg(keys, (x) => x.cam[k]), win = keys.filter((x) => x.status === GOAL).map((x) => x.time).sort((a, b) => a - b), lost = {};
      for (const x of keys) if (x.status !== GOAL) { const k = `${Math.round(x.g / 5) * 5}m${x.status === 3 ? '(clock)' : ''}`; lost[k] = (lost[k] ?? 0) + 1; }
      const row = { id, keys: rate(keys), stick: rate(stick), shift: rate(sh), pad: rate(an), time: win[win.length >> 1], band: c('band'), route: c('route'), miss: c('miss'), yaw95: c('yaw95'), yawMax: Math.max(...keys.map((x) => x.cam.yawMax)), acc99: c('acc99'), view99: c('view99'), clip: c('clip'), hid: c('hid'), short: c('short'), lost };
      sum.push(row);
      console.log(`${id.padEnd(20)}${p(row.keys)} ${p(row.stick, 5)} ${p(row.shift, 5)} ${p(row.pad, 5)} ${p(row.time?.toFixed(1), 5)} ${p(avg(keys, (x) => x.changes / x.time).toFixed(1), 6)}  | ${p((row.band * 100).toFixed(0), 5)} ${p((row.route * 100).toFixed(0), 6)} ${p(row.miss.toFixed(0), 5)} | ${p(row.yaw95.toFixed(0), 5)} ${p(row.yawMax.toFixed(0), 6)} ${p(row.acc99.toFixed(0), 5)} ${p(row.view99.toFixed(0), 6)} | ${p((row.clip * 100).toFixed(1), 5)} ${p((row.hid * 100).toFixed(1), 7)} ${p((row.short * 100).toFixed(1), 6)} | ${Object.entries(lost).sort((a, b) => parseInt(a[0]) - parseInt(b[0])).map(([k, v]) => `${k}:${v}`).join(' ')}`);
    }
    const mean = (k) => avg(sum, (x) => x[k] ?? 0);
    console.log(`mean                ${p(mean('keys').toFixed(0))} ${p(mean('stick').toFixed(0), 5)} ${p(mean('shift').toFixed(0), 5)} ${p(mean('pad').toFixed(0), 5)}               | ${p((mean('band') * 100).toFixed(0), 5)} ${p((mean('route') * 100).toFixed(0), 6)} ${p(mean('miss').toFixed(0), 5)} | ${p(mean('yaw95').toFixed(0), 5)} ${p(Math.max(...sum.map((x) => x.yawMax)).toFixed(0), 6)} ${p(mean('acc99').toFixed(0), 5)} ${p(mean('view99').toFixed(0), 6)} | ${p((mean('clip') * 100).toFixed(1), 5)} ${p((mean('hid') * 100).toFixed(1), 7)} ${p((mean('short') * 100).toFixed(1), 6)}`);
    if (json) writeFileSync(json, JSON.stringify(sum, null, 1));
  }
}
