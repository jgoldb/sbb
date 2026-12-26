// A small pool of loose chips: what a cracked floor sheds when the ball touches it.
import { InstancedMesh, Matrix4, Quaternion, Vector3, DynamicDrawUsage } from 'three';
import { Geo, fracture, writeLump } from './geo.js';

const N = 150;
export function createGrit(ctx, mat) {
  const g = new Geo(256); g.tint(1.1); writeLump(g, fracture(ctx.r, 1, 0.6, 0.8, 3), [0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1], 1); const geo = g.build(), m = new InstancedMesh(geo, ctx.mats.get(mat), N);
  m.instanceMatrix.setUsage(DynamicDrawUsage); m.frustumCulled = false; m.castShadow = true; m.visible = false; ctx.root.add(m); ctx.owned.push(geo, m);
  const p = new Float32Array(N * 8), M = new Matrix4(), q = new Quaternion(), v = new Vector3(), s = new Vector3(), ax = new Vector3(); let next = 0, live = 0; // x y z vx vy vz size age
  p.fill(9);
  return {
    burst(x, y, z, n, wide) { const r = Math.random; for (let i = 0; i < n; i++) { const k = next * 8; next = (next + 1) % N; p[k] = x + (r() - 0.5) * wide; p[k + 1] = y; p[k + 2] = z + (r() - 0.5) * wide; p[k + 3] = (r() - 0.5) * 1.6; p[k + 4] = r() * 0.9 - 0.7; p[k + 5] = (r() - 0.5) * 1.6; p[k + 6] = 0.012 + 0.05 * r() * r(); p[k + 7] = -r() * 0.25; } live = 2.4; m.visible = true; },
    update(dt) {
      if (live <= 0) { if (m.visible) m.visible = false; return; } live -= dt;
      for (let i = 0; i < N; i++) { const k = i * 8, a = (p[k + 7] += dt); if (a > 0 && a < 3) { p[k + 4] -= 16 * dt; p[k] += p[k + 3] * dt; p[k + 1] += p[k + 4] * dt; p[k + 2] += p[k + 5] * dt; } const z = a > 0 && a < 1.8 ? p[k + 6] : 0; q.setFromAxisAngle(ax.set(Math.sin(i), Math.cos(i * 3), Math.sin(i * 7)).normalize(), a * 9); m.setMatrixAt(i, M.compose(v.set(p[k], p[k + 1], p[k + 2]), q, s.setScalar(z || 1e-5))); }
      m.instanceMatrix.needsUpdate = true;
    },
  };
}
