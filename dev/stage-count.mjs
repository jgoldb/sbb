// Counts what each stage view draws, without a browser: node dev/stage-count.mjs [quality] [ids...]
// Also times the build and checks that nothing is NaN.
import { MeshStandardMaterial } from 'three';
const px = new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'data' ? new Uint8ClampedArray(4 * 2048 * 2048) : px), apply: () => px, set: () => true });
globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => px }), createElementNS: () => ({ getContext: () => px }) };
globalThis.ImageData ??= class { constructor(a, b, c) { if (typeof a === 'number') { this.width = a; this.height = b; this.data = new Uint8ClampedArray(a * b * 4); } else { this.data = a; this.width = b; this.height = c; } } };
const { compileStage } = await import('../src/sim/stage.js'), { createStageView } = await import('../src/render/stage/index.js');
const { expand, load, placeOf } = await import('../tools/stages.mjs'), worldOf = (id) => ({ beginner: 'estuary', advanced: 'canyon', expert: 'storm' })[placeOf(id).track];
const stages = await Promise.all(expand(process.argv.slice(3)).map(load));
const quality = process.argv[2] ?? 'high', ids = process.argv.slice(3), cache = new Map();
const materials = { get: (n, o) => { const k = n + (o ? JSON.stringify(o) : ''); if (!cache.has(k)) cache.set(k, new MeshStandardMaterial({ name: n, vertexColors: !!o })); return cache.get(k); } };
for (const def of stages) {
  if (ids.length && !ids.includes(def.id)) continue;
  const stage = compileStage(def), t = performance.now(), view = createStageView(stage, { materials, quality, worldId: worldOf(def.id) }), ms = performance.now() - t, by = {}; let n = 0, calls = 0, nan = 0;
  view.root.traverse((m) => { if (!m.isMesh) return; calls++; const g = m.geometry, c = ((g.index ? g.index.count : g.attributes.position.count) / 3) * (m.isInstancedMesh ? m.count : 1), k = m.name || m.type; by[k] = (by[k] ?? 0) + Math.round(c / 1000); n += c; for (const v of g.attributes.position.array) if (v !== v) { nan++; break; } });
  console.log(def.id, 'ktris', Math.round(n / 1000), 'meshes', calls, 'ms', Math.round(ms), nan ? `NaN in ${nan}` : '', JSON.stringify(by)); view.dispose();
}
