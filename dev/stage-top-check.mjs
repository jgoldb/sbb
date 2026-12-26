// Does what is drawn agree with what the ball rolls on? For random points of every walkable facet of the fixed parts,
// looks for the nearest drawn surface along the facet's normal. Joints are deeper by design (2 to 4 cm, 2 cm wide).
// node dev/stage-top-check.mjs [ids...]
import { Matrix4, MeshStandardMaterial, Vector3 } from 'three';
const px = new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'data' ? new Uint8ClampedArray(4 * 2048 * 2048) : px), apply: () => px, set: () => true });
globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => px }), createElementNS: () => ({ getContext: () => px }) };
globalThis.ImageData ??= class { constructor(a, b, c) { this.data = typeof a === 'number' ? new Uint8ClampedArray(a * b * 4) : a; } };
const { compileStage, Sim } = await import('../src/sim/stage.js'), { createStageView } = await import('../src/render/stage/index.js'), { createFloors } = await import('../src/render/stage/floors.js'), { TAG } = await import('../src/sim/shapes.js');
const { expand, load, placeOf } = await import('../tools/stages.mjs'), worldOf = (id) => ({ beginner: 'estuary', advanced: 'canyon', expert: 'storm' })[placeOf(id).track];
const stages = await Promise.all(expand(process.argv.slice(2)).map(load)), ids = process.argv.slice(2), cache = new Map();
const materials = { get: (n, o) => { const k = n + (o ? 1 : 0); if (!cache.has(k)) cache.set(k, new MeshStandardMaterial({ vertexColors: !!o })); return cache.get(k); } };
const G = 0.5, key = (x, y, z) => `${x},${y},${z}`;
for (const def of stages) {
  if (ids.length && !ids.includes(def.id)) continue;
  const stage = compileStage(def), view = createStageView(stage, { materials, quality: 'high', worldId: worldOf(def.id) }), grid = new Map(), tris = [];
  for (const m of view.root.children) { // fixed, merged parts only
    if (!m.isMesh || m.isInstancedMesh || !m.name) continue; const p = m.geometry.attributes.position.array, ix = m.geometry.index.array;
    for (let i = 0; i < ix.length; i += 3) { const t = [0, 1, 2].map((k) => [p[ix[i + k] * 3], p[ix[i + k] * 3 + 1], p[ix[i + k] * 3 + 2]]), lo = [0, 1, 2].map((a) => Math.floor(Math.min(t[0][a], t[1][a], t[2][a]) / G)), hi = [0, 1, 2].map((a) => Math.floor(Math.max(t[0][a], t[1][a], t[2][a]) / G)); t.name = m.name; const id = tris.push(t) - 1; for (let a = lo[0]; a <= hi[0]; a++) for (let b = lo[1]; b <= hi[1]; b++) for (let c = lo[2]; c <= hi[2]; c++) { const k = key(a, b, c); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(id); } }
  }
  const floors = createFloors(stage, new Sim(stage)), INV = new Matrix4();
  // World-space collision triangles of the fixed parts. Going straight up from a point inside a solid, the first face met faces up.
  const solid = stage.bodies[0].parts.filter((p) => !p.def.ghost).map((part) => { const m = part.mesh, V = new Vector3(), P = []; for (let i = 0; i < m.pos.length; i += 3) { V.set(m.pos[i], m.pos[i + 1], m.pos[i + 2]).applyMatrix4(part.matrix); P.push([V.x, V.y, V.z]); } const T = []; for (let i = 0; i < m.idx.length; i += 3) T.push([P[m.idx[i]], P[m.idx[i + 1]], P[m.idx[i + 2]]]); return { part, T }; });
  const buried = (self, o) => solid.some(({ part, T }) => {
    if (part === self) return false; let best = Infinity, up = false;
    for (const [A, B, C] of T) {
      const d = (B[0] - A[0]) * (C[2] - A[2]) - (B[2] - A[2]) * (C[0] - A[0]); if (Math.abs(d) < 1e-9) continue;
      const u = ((o[0] - A[0]) * (C[2] - A[2]) - (o[2] - A[2]) * (C[0] - A[0])) / d, v = ((B[0] - A[0]) * (o[2] - A[2]) - (B[2] - A[2]) * (o[0] - A[0])) / d; if (u < 0 || v < 0 || u + v > 1) continue;
      const y = A[1] + u * (B[1] - A[1]) + v * (C[1] - A[1]) - o[1]; if (y > 0.02 && y < best) { best = y; up = d < 0; }
    }
    return up;
  });
  let who = '';
  const hit = (o, n) => { // signed heights of surfaces crossing the normal line within 0.15
    const out = [], seen = new Set(); for (const s of [-0.12, 0, 0.12]) for (const id of grid.get(key(...o.map((v, a) => Math.floor((v + n[a] * s) / G)))) ?? []) { if (seen.has(id)) continue; seen.add(id); const [A, B, C] = tris[id], e1 = B.map((v, a) => v - A[a]), e2 = C.map((v, a) => v - A[a]), h = [n[1] * e2[2] - n[2] * e2[1], n[2] * e2[0] - n[0] * e2[2], n[0] * e2[1] - n[1] * e2[0]], det = e1[0] * h[0] + e1[1] * h[1] + e1[2] * h[2]; if (Math.abs(det) < 1e-12) continue; const S = o.map((v, a) => v - A[a]), u = (S[0] * h[0] + S[1] * h[1] + S[2] * h[2]) / det; if (u < 0 || u > 1) continue; const q = [S[1] * e1[2] - S[2] * e1[1], S[2] * e1[0] - S[0] * e1[2], S[0] * e1[1] - S[1] * e1[0]], v = (n[0] * q[0] + n[1] * q[1] + n[2] * q[2]) / det; if (v < 0 || u + v > 1) continue; const t = (e2[0] * q[0] + e2[1] * q[1] + e2[2] * q[2]) / det; if (Math.abs(t) < 0.15) { out.push(t); if (t > 0.012) who = tris[id].name; } } return out;
  };
  let n = 0, ok = 0, joint = 0, hole = 0, proud = 0; const bad = {}, V = new Vector3();
  for (const part of stage.bodies[0].parts) {
    if (part.hidden || part.def.ghost || part.def.button || part.def.bounce) continue; const m = part.mesh, W = (i) => { V.set(m.pos[i * 3], m.pos[i * 3 + 1], m.pos[i * 3 + 2]).applyMatrix4(part.matrix); return [V.x, V.y, V.z]; };
    const top = []; for (let t = 0; t < m.tag.length; t++) if (m.tag[t] === TAG.TOP) top.push(t);
    for (let k = 0; k < Math.min(400, top.length * 6); k++) {
      const t = top[(Math.random() * top.length) | 0], [A, B, C] = [0, 1, 2].map((q) => W(m.idx[t * 3 + q])); let u = Math.random(), v = Math.random(); if (u + v > 1) { u = 1 - u; v = 1 - v; }
      const o = A.map((a, i) => a + (B[i] - a) * u + (C[i] - a) * v), e1 = B.map((b, i) => b - A[i]), e2 = C.map((b, i) => b - A[i]); let N = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]]; const l = Math.hypot(...N); if (l < 1e-9) continue; N = N.map((q) => q / l); if (N[1] < 0.6) continue;
      if (floors.covered(part, INV.copy(part.matrix).invert() && V.set(...o).applyMatrix4(INV).toArray())) continue; // under another floor
      if (buried(part, o)) continue; // inside another part, where no ball can be
      const h = hit(o, N); n++; const kind = !h.length ? 'hole' : Math.max(...h) > 0.012 ? 'proud' : Math.max(...h) > -0.01 ? 'ok' : 'joint';
      if (kind === 'ok') ok++; else { if (kind === 'joint') joint++; else { if (kind === 'hole') hole++; else proud++; const b = `${kind}:${part.def.mat}/${part.def.shape}`; bad[b] = (bad[b] ?? 0) + 1; if (process.env.WHERE && b.includes(process.env.WHERE)) console.log(b, 'by', who, o.map((v) => v.toFixed(2)).join(' '), 'n', N.map((v) => v.toFixed(2)).join(' '), h.map((v) => v.toFixed(3)).join(' '), 'thick', part.def.thick, 'w', part.def.width); } }
    }
  }
  const pc = (x) => ((100 * x) / n).toFixed(1); console.log(def.id, `match ${pc(ok)}% joints ${pc(joint)}% holes ${pc(hole)}% proud ${pc(proud)}%`, Object.entries(bad).sort((a, b) => b[1] - a[1]).slice(0, 4).map((e) => e.join(' ')).join(', ')); view.dispose();
}
