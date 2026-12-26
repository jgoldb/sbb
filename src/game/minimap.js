// Outline of the walkable floor: edges that belong to only one upward triangle, and have no more floor beyond them.
import { Matrix4, Vector3 } from 'three';
import { TAG } from '../sim/shapes.js';

const CELL = 2, BEYOND = 0.1, STEP = 0.35, PIECE = 0.7; // metres: grid, how far past an edge to look, a drop worth drawing, the length tested at a time

/** Parts that count as ground on the chart. */
const isGround = (p) => !(p.hidden || p.def.ghost || p.def.thick < 0.05 || ['bumper', 'hammer', 'gate', 'decor'].includes(p.def.kind) || (['post', 'dome'].includes(p.def.shape) && !p.def.floor));

/** Body to stage, where the simulation has it now. */
const place = (out, B, sim) => (B.moving ? out.set(...sim.M[B.index], 0, 0, 0, 1) : out.copy(B.base));
const gone = (B, sim) => !sim.solid[B.index];

/** Corners of the ground as it lies now, [x,y,z, ...] in stage metres: what an overview has to fit in. */
export const groundPoints = (stage, sim) => corners(stage, sim, isGround);
/** The same for solid things that stand about without being ground, such as a ring of pillars. */
export const wallPoints = (stage, sim) => corners(stage, sim, (p) => !isGround(p) && !p.hidden && !p.def.ghost && !['gate', 'hammer'].includes(p.def.kind));

function corners(stage, sim, wanted) {
  const out = [], v = new Vector3(), M = new Matrix4();
  for (const B of stage.bodies) for (const p of B.parts) {
    if (!wanted(p) || gone(B, sim)) continue;
    place(M, B, sim).multiply(p.matrix);
    const { pos } = p.mesh;
    for (let i = 0; i < pos.length; i += 3) { v.set(pos[i], pos[i + 1], pos[i + 2]).applyMatrix4(M); out.push(v.x, v.y, v.z); }
  }
  return out;
}

export function outline(stage) {
  const out = [], v = new Vector3(), M = new Matrix4(), edges = [], grid = new Map();
  const cell = (i, j) => `${i},${j}`;
  for (const B of stage.bodies) for (const p of B.parts) {
    if (!isGround(p)) continue;
    M.multiplyMatrices(B.base, p.matrix);
    const { pos, idx, tag } = p.mesh, own = new Map(), P = [];
    for (let i = 0; i < pos.length; i += 3) { v.set(pos[i], pos[i + 1], pos[i + 2]).applyMatrix4(M); P.push([v.x, v.y, v.z, `${Math.round(v.x * 100)},${Math.round(v.y * 100)},${Math.round(v.z * 100)}`]); }
    for (let t = 0; t < tag.length; t++) {
      if (tag[t] !== TAG.TOP) continue;
      const T = [P[idx[t * 3]], P[idx[t * 3 + 1]], P[idx[t * 3 + 2]]], tri = { B, T };
      const lo = (k) => Math.floor(Math.min(T[0][k], T[1][k], T[2][k]) / CELL), hi = (k) => Math.floor(Math.max(T[0][k], T[1][k], T[2][k]) / CELL);
      for (let i = lo(0); i <= hi(0); i++) for (let j = lo(2); j <= hi(2); j++) { const c = cell(i, j); if (grid.has(c)) grid.get(c).push(tri); else grid.set(c, [tri]); }
      for (let k = 0; k < 3; k++) {
        const a = T[k], b = T[(k + 1) % 3];
        if (a[3] === b[3]) continue;
        const id = a[3] < b[3] ? `${a[3]}|${b[3]}` : `${b[3]}|${a[3]}`;
        if (own.has(id)) own.set(id, null); else own.set(id, [B, a, b, T[(k + 2) % 3]]);
      }
    }
    for (const e of own.values()) if (e) edges.push(e);
  }

  /** Is there floor of the same body at this spot, at about this height? */
  const floorAt = (B, x, y, z) => (grid.get(cell(Math.floor(x / CELL), Math.floor(z / CELL))) ?? []).some(({ B: b, T: [p, q, r] }) => {
    if (b !== B) return false;
    const d = (q[2] - r[2]) * (p[0] - r[0]) + (r[0] - q[0]) * (p[2] - r[2]);
    if (Math.abs(d) < 1e-9) return false;
    const s = ((q[2] - r[2]) * (x - r[0]) + (r[0] - q[0]) * (z - r[2])) / d, t = ((r[2] - p[2]) * (x - r[0]) + (p[0] - r[0]) * (z - r[2])) / d;
    return s >= 0 && t >= 0 && s + t <= 1 && Math.abs(s * p[1] + t * q[1] + (1 - s - t) * r[1] - y) < STEP;
  });

  for (const [B, a, b, c] of edges) {
    const dx = b[0] - a[0], dz = b[2] - a[2], L = Math.hypot(dx, dz);
    if (L < 1e-4) continue;
    let nx = -dz / L, nz = dx / L;
    if ((c[0] - a[0]) * nx + (c[2] - a[2]) * nz > 0) { nx = -nx; nz = -nz; } // away from the triangle
    const n = Math.ceil(L / PIECE); let from = -1;
    for (let i = 0; i <= n; i++) {
      const u = (i + 0.5) / n, seam = i === n || floorAt(B, a[0] + dx * u + nx * BEYOND, a[1] + (b[1] - a[1]) * u, a[2] + dz * u + nz * BEYOND);
      if (!seam && from < 0) from = i;
      else if (seam && from >= 0) { out.push(a[0] + (dx * from) / n, a[2] + (dz * from) / n, a[0] + (dx * i) / n, a[2] + (dz * i) / n); from = -1; }
    }
  }
  return Float32Array.from(out);
}
