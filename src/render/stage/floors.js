// Answers questions about the neighbourhood while a stage is being dressed: does another floor
// carry on past this edge, is anything passable below, is this top buried under another part?
import { Vector3 } from 'three';
import { TAG } from '../../sim/shapes.js';

const CELL = 2.5, key = (i, j) => i * 73856093 ^ j * 19349663;

/** Upward-facing triangles in a hash grid over x and z. */
class Floors {
  constructor() { this.t = []; this.grid = new Map(); }
  add(part, matrix) {
    const { pos, idx, tag } = part.mesh, v = new Vector3(), P = new Float32Array(pos.length);
    for (let i = 0; i < pos.length; i += 3) { v.set(pos[i], pos[i + 1], pos[i + 2]).applyMatrix4(matrix); P[i] = v.x; P[i + 1] = v.y; P[i + 2] = v.z; }
    for (let k = 0; k < tag.length; k++) {
      if (tag[k] === TAG.UNDER) continue;
      const a = idx[k * 3] * 3, b = idx[k * 3 + 1] * 3, c = idx[k * 3 + 2] * 3;
      const ny = (P[b + 2] - P[a + 2]) * (P[c] - P[a]) - (P[b] - P[a]) * (P[c + 2] - P[a + 2]);
      if (ny < 1e-5) continue;
      const T = [part, P[a], P[a + 1], P[a + 2], P[b], P[b + 1], P[b + 2], P[c], P[c + 1], P[c + 2], ny];
      const x0 = Math.floor(Math.min(T[1], T[4], T[7]) / CELL), x1 = Math.floor(Math.max(T[1], T[4], T[7]) / CELL), z0 = Math.floor(Math.min(T[3], T[6], T[9]) / CELL), z1 = Math.floor(Math.max(T[3], T[6], T[9]) / CELL);
      for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) { const q = key(i, j); let l = this.grid.get(q); if (!l) this.grid.set(q, (l = [])); l.push(T); }
    }
  }
  /** Calls fn(height, part) for every floor above or below a point; stops when it returns true. */
  at(x, z, fn) {
    const l = this.grid.get(key(Math.floor(x / CELL), Math.floor(z / CELL))); if (!l) return false;
    for (const T of l) {
      const w0 = (T[4] - x) * (T[9] - z) - (T[7] - x) * (T[6] - z), w1 = (T[7] - x) * (T[3] - z) - (T[1] - x) * (T[9] - z), w2 = (T[1] - x) * (T[6] - z) - (T[4] - x) * (T[3] - z);
      if (w0 > 1e-6 || w1 > 1e-6 || w2 > 1e-6) continue;
      const s = w0 + w1 + w2 || -1; if (fn((T[2] * w0 + T[5] * w1 + T[8] * w2) / s, T[0])) return true;
    }
    return false;
  }
}

export function createFloors(stage, sim) {
  const own = stage.bodies.map((B) => { const f = new Floors(); for (const p of B.parts) if (!p.hidden && !p.def.ghost) f.add(p, p.matrix); return f; });
  // Everything in stage space, movers sampled along their motion, to keep hanging things out of the way.
  const all = new Floors(), M = new Float64Array(12), v = new Vector3();
  for (const p of stage.bodies[0].parts) if (!p.hidden && !p.def.ghost) all.add(p, p.matrix);
  for (const B of stage.bodies.slice(1)) {
    const T = Math.max(1, ...(B.move ?? []).map((m) => Math.abs(m.period))), n = B.move ? 10 : 1, W = B.base.clone();
    for (let i = 0; i < n; i++) {
      sim.bodyMatrix(B, (T * i) / n, M); W.set(M[0], M[1], M[2], M[3], M[4], M[5], M[6], M[7], M[8], M[9], M[10], M[11], 0, 0, 0, 1);
      for (const p of B.parts) if (!p.hidden && !p.def.ghost) all.add(p, W.clone().multiply(p.matrix));
    }
  }
  return {
    /** Another part of the same body continues the floor at this local point. */
    continues(part, p, tol = 0.12) { v.set(p[0], p[1], p[2]).applyMatrix4(part.matrix); const y = v.y; return own[part.body.index].at(v.x, v.z, (h, q) => q.def !== part.def && Math.abs(h - y) < tol); },
    covered(part, p) { v.set(p[0], p[1], p[2]).applyMatrix4(part.matrix); const y = v.y; return own[part.body.index].at(v.x, v.z, (h, q) => q.def !== part.def && h > y - 0.02 && h < y + 1.05); },
    /** Free height under a stage-space point before the next floor, or 99. */
    below(x, y, z) { let best = 99; all.at(x, z, (h) => { if (h < y - 1.4 && y - h < best) best = y - h; return false; }); return best; },
    /** Is this stage point somewhere the ball or the camera could be? */
    busy(x, y, z, wide = 1.6) {
      for (let i = 0; i < 5; i++) { const a = i * 1.257, r = i ? wide : 0; if (all.at(x + Math.cos(a) * r, z + Math.sin(a) * r, (h) => h < y + 0.35 && y - h < 6)) return true; }
      return false;
    },
  };
}
