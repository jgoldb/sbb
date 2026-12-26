// The simplest player there is: holds the ball at a pace, aims for a point some way along the road, and never looks at an edge.
// Together with the practised player of keyplay.mjs told to dare (no thought of stopping) it is the test of a gale gate.
// The careful player never takes a jump that needs full speed, so without this one a gale gate can look out of reach and be a gift.
//   bold(ChaseCamera, def, seed, cap)   cap = the speed they hold (99: flat out)
import { compileStage, Sim, S, PLAY } from '../src/sim/stage.js';
import { routeOf } from './solver.mjs';
import { Rig, toWorld } from './keyplay.mjs';

/** What rate.mjs tries on a gale gate: the daring player at these speeds, then this one flat out. */
export const DARES = [8, 11, 15, 99], PACES = [8, 11, 14, 99];
const DEG = 180 / Math.PI, KEYS = []; for (const x of [-1, 0, 1]) for (const y of [-1, 0, 1]) if (x || y) KEYS.push({ x, y });
const NONE = { x: 0, y: 0 }, stages = new Map();
const rng = (a) => () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

export function bold(Camera, def, seed, cap) {
  if (!stages.has(def)) stages.set(def, compileStage(def));
  const stage = stages.get(def), route = routeOf(def, stage), R = rng(seed * 7919), gauss = () => Math.sqrt(-2 * Math.log(1 - R())) * Math.cos(2 * Math.PI * R());
  const sim = new Sim(stage, { events: true }), rig = new Rig(Camera, sim, stage.start.yaw / DEG, null), s = sim.s, coming = [];
  const point = (m) => { let i = 1; while (i < route.c.length - 1 && route.c[i] < m) i++; const k = Math.min(1, (m - route.c[i - 1]) / (route.c[i] - route.c[i - 1] || 1)), a = route.p[i - 1], b = route.p[i]; return [a[0] + (b[0] - a[0]) * k, a[2] + (b[2] - a[2]) * k]; };
  let g = 0, held = NONE, plan = 0;
  while (s[S.status] === PLAY) {
    const t = s[S.t];
    if (t >= plan) {
      plan = t + 0.1; g = route.at(s[S.x], s[S.y], s[S.z], g);
      const v = Math.hypot(s[S.vx], s[S.vz]), to = point(g + Math.max(3, Math.min(7, v * 0.5))); let wx = to[0] - s[S.x], wz = to[1] - s[S.z]; const l = Math.hypot(wx, wz) || 1, want = Math.min(cap, v + 3);
      const ax = (wx / l) * want - s[S.vx], az = (wz / l) * want - s[S.vz], al = Math.hypot(ax, az), e = (gauss() * 10.5) / DEG, bx = ax * Math.cos(e) - az * Math.sin(e), bz = ax * Math.sin(e) + az * Math.cos(e);
      let best = NONE, top = -Infinity;
      if (al >= 0.6) for (const k of KEYS) { const w = toWorld(k, rig.chase.yaw), d = (w[0] * bx + w[1] * bz) / Math.hypot(w[0], w[1]); if (d > top) { top = d; best = k; } }
      coming.push([t + 0.18 + gauss() * 0.03, best]);
    }
    while (coming.length && t >= coming[0][0]) held = coming.shift()[1];
    const w = toWorld(held, rig.chase.yaw); rig.frame(w[0], w[1]);
  }
  return { status: s[S.status] === 1 && sim.goal.type !== (def.wants ?? 'bell') ? 0 : s[S.status], time: s[S.t], g, len: route.len };
}
