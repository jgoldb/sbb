// The roosts: how many feathers do simulated players bring home, and can all of them be had?
import { compileStage, Sim, S, PLAY, DT, FELL } from '../src/sim/stage.js';
import { Route } from './solver.mjs';
import { KeyPlayer, Rig, toWorld } from './keyplay.mjs';

const DIRS = (n, m) => Array.from({ length: n }, (_, i) => [Math.cos(i / n * 2 * Math.PI) * m, Math.sin(i / n * 2 * Math.PI) * m]);
const ACTIONS = [...DIRS(16, 1), ...DIRS(8, 0.45), [0, 0]], o = [0, 0, 0];
export const total = (stage) => stage.feathers.reduce((a, f) => a + f.worth, 0);
const got = (sim) => { let n = 0; const F = sim.stage.feathers; for (let i = 0; i < F.length; i++) if (sim.feathers[i]) n += F[i].worth; return n; };
/** Metres to the nearest feather still out (a bunch looks a little nearer than it is). */
function nearest(sim) {
  const s = sim.s, F = sim.stage.feathers; let best = 1e9;
  for (let i = 0; i < F.length; i++) { if (sim.feathers[i]) continue; const p = sim.local(F[i].body, s[1], s[2], s[3], o), f = F[i].p; best = Math.min(best, Math.hypot(p[0] - f[0], p[1] - f[1], p[2] - f[2]) - (F[i].worth > 1 ? 4 : 0)); }
  return best;
}
const dry = (sim) => { sim.events.length = 0; };

/** Beam search for the fullest run. Returns {worth, of, time, inputs, hold}. The search is greedy: what it brings home is a lower limit. */
export function gather(def, { width = 200, hold = 0.2, limitMs = 55000, pull = 0.9 } = {}) {
  const stage = compileStage(def), sim = new Sim(stage, { events: true }), of = total(stage), n = Math.round(hold / DT), t0 = Date.now();
  const F0 = () => { const f = sim.feathers.slice(); return f; };
  const route = def.route?.length ? new Route([stage.start.pos, ...def.route]) : null;
  let front = [{ s: sim.save(), f: F0(), c: 0, g: 0, prev: null, a: null }], best = front[0];
  for (let d = 0; d < Math.floor(stage.time / hold) && best.c < of; d++) {
    const cells = new Map();
    for (const nd of front) for (let ai = 0; ai < ACTIONS.length; ai++) {
      sim.load(nd.s); for (let i = 0; i < nd.f.length; i++) sim.feathers[i] = nd.f[i];
      const [x, z] = ACTIONS[ai];
      for (let i = 0; i < n && sim.s[S.status] === PLAY; i++) sim.step(x, z);
      dry(sim);
      const s = sim.s, c = got(sim);
      if (c > best.c) best = { s: null, c, t: s[0], prev: nd, a: ai };
      if (s[S.status] !== PLAY) continue;
      const g = route ? route.at(s[1], s[2], s[3], nd.g) : 0;
      const score = c * 4 - nearest(sim) * pull + (route ? g * 0.5 : 0) - (s[S.air] > 0.5 ? 1 : 0);
      const key = `${c},${Math.round(s[1] * 1.2)},${Math.round(s[2])},${Math.round(s[3] * 1.2)},${Math.round(s[4] / 3)},${Math.round(s[6] / 3)}`, q = cells.get(key);
      if (!q || q.score < score) cells.set(key, { s: sim.save(), f: F0(), c, g, prev: nd, a: ai, score });
    }
    if (!cells.size || Date.now() - t0 > limitMs) break;
    const all = [...cells.values()].sort((a, b) => b.score - a.score); front = all.slice(0, width >> 1);
    const rest = all.slice(front.length), k = Math.min(rest.length, width - front.length); for (let i = 0; i < k; i++) front.push(rest[Math.floor(i * rest.length / k)]);
  }
  const inputs = []; for (let q = best; q.prev; q = q.prev) inputs.push(ACTIONS[q.a]);
  return { ok: best.c >= of, worth: best.c, of, time: best.t ?? 0, hold, inputs: inputs.reverse(), ms: Date.now() - t0 };
}

/** A person with a keyboard after feathers: the KeyPlayer's hands and eyes, going for whatever is nearest and safe. */
class Forager extends KeyPlayer {
  constructor(sim, stage, seed, skill, set) { super({ id: 'x', route: [stage.start.pos, [0, 0, 0]] }, stage, seed, skill, set); this.sim = sim; this.look = new Sim(stage, { events: true }); }
  decide(s, yawTrue) {
    const { look, skill, sim } = this, L = look.s, yaw = yawTrue + this.gauss() * (24 - 15 * skill) * Math.PI / 180, had = got(sim);
    const step = (a, sec) => { for (let i = 0; i < sec * 120 && L[S.status] === PLAY; i++) look.step(a[0], a[1], 1 / 120); dry(look); };
    const dirs = this.keys.map((k) => toWorld(k, yaw + this.swing * (this.delay + 0.1))), now = toWorld(this.held, yaw);
    let bs = -1e9, best = this.keys[0];
    for (let i = 0; i < this.keys.length; i++) {
      look.load(s); for (let j = 0; j < sim.feathers.length; j++) look.feathers[j] = sim.feathers[j];
      step(now, this.delay * 0.7); step(dirs[i], 0.45);
      let sc = (got(look) - had) * 3 - Math.min(60, nearest(look)) - Math.max(0, Math.hypot(L[4], L[6]) - this.top) * 0.6;
      for (let q = 0; q < 6; q++) { const v = Math.hypot(L[4], L[6]); let bd = [0, 0], bb = 0.3; if (v > 1) for (const d of dirs) { const c = -(d[0] * L[4] + d[1] * L[6]) / v; if (c > bb) { bb = c; bd = d; } } step(bd, 0.12); }
      sc += (got(look) - had) * 0.8; if (L[S.status] === FELL || (L[2] < s[2] - 4 && !look.ground.on)) sc -= 60;
      if (this.keys[i] === this.held) sc += 0.02;
      if (sc > bs) { bs = sc; best = this.keys[i]; }
    }
    return best;
  }
}
export function forage(Chase, def, seed, skill, set = 'keys') {
  const stage = compileStage(def), sim = new Sim(stage, { events: true }), rig = new Rig(Chase, sim, stage.start.yaw * Math.PI / 180), who = new Forager(sim, stage, seed, skill, set), of = total(stage);
  while (sim.s[S.status] === PLAY && got(sim) < of) { const w = toWorld(who.tick(sim.s, rig.chase.yaw), rig.chase.yaw); rig.frame(w[0], w[1]); }
  return { worth: got(sim), of, fell: sim.s[S.status] === FELL, time: sim.s[S.t] };
}
