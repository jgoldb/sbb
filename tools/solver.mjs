// Headless proof that a stage can be finished, and an estimate of how hard it is.
//   beam()   searches stick inputs for a run to the goal. Finding one proves the stage is beatable.
//   human()  plays with reaction delay, shaky aim and short foresight. Its success rate ranks difficulty.
import { compileStage, Sim, S, PLAY, GOAL, DT } from '../src/sim/stage.js';

export class Route {
  constructor(pts) {
    this.p = pts; this.c = [0];
    for (let i = 1; i < pts.length; i++) this.c.push(this.c[i - 1] + Math.hypot(...pts[i].map((v, k) => v - pts[i - 1][k])));
    this.len = this.c[this.c.length - 1];
  }
  /** Nearest arc length to a point, looking only near `from` so parallel legs do not get mixed up. */
  at(x, y, z, from, back = 6, ahead = 12) {
    let best = Infinity, s = from;
    for (let i = 1; i < this.p.length; i++) {
      if (this.c[i] < from - back || this.c[i - 1] > from + ahead) continue;
      const a = this.p[i - 1], b = this.p[i], l = this.c[i] - this.c[i - 1] || 1;
      const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
      const k = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy + (z - a[2]) * dz) / (l * l)));
      const ex = x - a[0] - k * dx, ey = y - a[1] - k * dy, ez = z - a[2] - k * dz, d = ex * ex + ey * ey * 0.6 + ez * ez;
      const q = this.c[i - 1] + k * l;
      if (q < from - back || q > from + ahead) continue;
      if (d < best - 1e-9) { best = d; s = q; this.y = a[1] + k * dy; }
    }
    this.off = Math.sqrt(best); return s;
  }
}

export function routeOf(def, stage) {
  if (!def.route || def.route.length < 1) throw new Error(`${def.id}: needs a route (points from the start to the goal)`);
  return new Route([stage.start.pos, ...def.route]);
}

const DIRS = (n, m) => Array.from({ length: n }, (_, i) => [Math.cos(i / n * 2 * Math.PI) * m, Math.sin(i / n * 2 * Math.PI) * m]);
const ACTIONS = [...DIRS(16, 1), ...DIRS(8, 0.45), [0, 0]];

/** Beam search. Returns {ok, time, inputs, hold, reached, len}. */
export function beam(def, { width = 160, hold = 0.2, limitMs = 60000, wait = true, margin = 0 } = {}) {
  const stage = compileStage(def), sim = new Sim(stage), route = routeOf(def, stage), n = Math.round(hold / DT);
  const want = def.wants ?? 'bell';
  let front = [{ s: sim.save(), g: 0, prev: null, a: null }], best = { g: 0, pos: stage.start.pos };
  const t0 = Date.now(), max = Math.ceil((stage.time - margin) / hold);
  for (let d = 0; d < max; d++) {
    const cells = new Map();
    for (const nd of front) for (let ai = 0; ai < ACTIONS.length; ai++) {
      sim.load(nd.s);
      const [x, z] = ACTIONS[ai];
      let i = 0;
      for (; i < n && sim.s[S.status] === PLAY; i++) sim.step(x, z);
      const st = sim.s[S.status];
      if (st === GOAL && sim.goal.type !== want) continue; // bonus gates prove nothing about the way through
      if (st === GOAL) {
        const inputs = [ai]; for (let q = nd; q.prev; q = q.prev) inputs.push(q.a);
        return { ok: true, time: sim.s[S.t], hold, inputs: inputs.reverse().map((k) => ACTIONS[k]), type: sim.goal?.type, reached: route.len, len: route.len, ms: Date.now() - t0, end: sim.goal?.type };
      }
      if (st !== PLAY) continue;
      const s = sim.s, g = route.at(s[1], s[2], s[3], nd.g), off = route.off;
      if (!sim.ground.on && s[2] < route.y - 2.2 && s[5] < 0) continue; // already lost
      const drop = sim.ground.on ? 0 : 0.6;
      const speed = Math.hypot(s[4], s[6]);
      const score = g - Math.max(0, off - 1) * 0.9 - drop + Math.min(speed, 8) * 0.03;
      const key = `${Math.round(s[1] * 1.4)},${Math.round(s[2])},${Math.round(s[3] * 1.4)},${Math.round(s[4] / 2.5)},${Math.round(s[6] / 2.5)}`;
      const o = cells.get(key);
      if (!o || o.score < score) cells.set(key, { s: sim.save(), g, prev: nd, a: ai, score });
      if (g > best.g) best = { g, pos: [s[1], s[2], s[3]], t: s[0] };
    }
    if (!cells.size) return { ok: false, why: 'every branch fell', at: best, len: route.len, ms: Date.now() - t0 };
    const all = [...cells.values()].sort((a, b) => b.score - a.score);
    // Keep some slower branches alive: moving platforms often need a wait.
    front = all.slice(0, wait ? Math.floor(width * 0.5) : width);
    if (wait && all.length > front.length) { const rest = all.slice(front.length), k = Math.min(rest.length, width - front.length); for (let i = 0; i < k; i++) front.push(rest[Math.floor(i * rest.length / k)]); }
    if (Date.now() - t0 > limitMs) return { ok: false, why: 'search ran out of time', at: best, len: route.len, ms: Date.now() - t0 };
  }
  return { ok: false, why: 'stage clock ran out', at: best, len: route.len, ms: Date.now() - t0 };
}

function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const PLAN = [...DIRS(12, 1), ...DIRS(8, 0.5), [0, 0]];

/** One attempt by a simulated player. skill 0 (new) .. 1 (practised). */
export function human(def, seed = 1, skill = 0.6, stage = compileStage(def)) {
  const sim = new Sim(stage), look = new Sim(stage), route = routeOf(def, stage), R = rng(seed * 7919 + 13);
  const gauss = () => Math.sqrt(-2 * Math.log(1 - R())) * Math.cos(2 * Math.PI * R());
  const every = Math.round(0.1 / DT), delay = 0.2 - 0.09 * skill, aim = (24 - 15 * skill) * Math.PI / 180, dt2 = 1 / 120;
  const top = 7 + 7 * skill, buf = [];
  let g = 0, cur = [0, 0], next = [0, 0], at = -1;
  while (sim.s[S.status] === PLAY) {
    for (let i = 0; i < every && sim.s[S.status] === PLAY; i++) { if (sim.s[S.t] >= at) cur = next; sim.step(cur[0], cur[1]); }
    if (sim.s[S.status] !== PLAY) break;
    g = route.at(sim.s[1], sim.s[2], sim.s[3], g);
    let bs = -1e9, ba = [0, 0];
    for (const a of PLAN) {
      look.load(sim.s);
      const step = (x, z, sec) => { for (let i = 0; i < sec / dt2 && look.s[S.status] === PLAY; i++) look.step(x, z, dt2); };
      step(cur[0], cur[1], delay * 0.7); step(a[0], a[1], 0.4);
      const g1 = route.at(look.s[1], look.s[2], look.s[3], g), off = route.off, v = Math.hypot(look.s[4], look.s[6]);
      // Then try to stop: a careful player only does what can still be saved.
      for (let q = 0; q < 6; q++) { const vv = Math.hypot(look.s[4], look.s[6]) || 1, m = Math.min(1, vv / 3); step(-look.s[4] / vv * m, -look.s[6] / vv * m, 0.12); }
      const st = look.s[S.status], g2 = route.at(look.s[1], look.s[2], look.s[3], g), off2 = route.off;
      let sc = (g1 + g2) / 2 - Math.max(0, Math.max(off, off2) - 0.6) * (0.5 + skill * 0.4) - Math.max(0, v - top) * 0.6;
      if (st === GOAL) sc += look.goal.type === (def.wants ?? look.goal.type) ? 30 : -60; else if (st === 2) sc -= 60;
      const below = route.p.length && look.s[2] < sim.s[2] - 4 && !look.ground.on; if (below) sc -= 40;
      if (sc > bs) { bs = sc; ba = a; }
    }
    const th = Math.atan2(ba[1], ba[0]) + gauss() * aim, m = Math.min(1, Math.hypot(...ba) * (1 + gauss() * 0.15 * (1.2 - skill)));
    if (sim.s[S.t] >= at) { next = [Math.cos(th) * m, Math.sin(th) * m]; at = sim.s[S.t] + delay; }
  }
  return { status: sim.s[S.status], time: sim.s[S.t], g, len: route.len, pos: [sim.s[1], sim.s[2], sim.s[3]] };
}
