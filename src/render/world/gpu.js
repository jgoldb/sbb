// Small GPU chores the sky and the worlds share.
import { BackSide, BoxGeometry, Camera, HalfFloatType, Mesh, PMREMGenerator, Scene, ShaderMaterial, WebGLCubeRenderTarget, WebGLRenderTarget } from 'three';

const kept = new WeakMap();

/**
 * One reflection filter per renderer, never thrown away: a new one for each sky compiles the same three programs again,
 * and those of the old one die while the browser still asks about them ("glGetProgramiv: Program object expected").
 * Resolves once its programs are compiled, so that using it does not hold up the page.
 */
export function reflections(renderer) {
  let job = kept.get(renderer);
  if (!job) kept.set(renderer, (job = prepare(renderer)));
  return job;
}

async function prepare(renderer) {
  const pm = new PMREMGenerator(renderer), jobs = [], cube = new WebGLCubeRenderTarget(4, { type: HalfFloatType });
  // The generator makes its shaders when first used. Let it run through once with a renderer that compiles instead of drawing.
  const stand = new Proxy(renderer, {
    get(r, k) { if (k === 'render') return (scene, camera) => { jobs.push(r.compileAsync(scene, camera)); }; const v = Reflect.get(r, k); return typeof v === 'function' ? v.bind(r) : v; },
    set(r, k, v) { r[k] = v; return true; },
  });
  const rt = renderer.getRenderTarget(), face = renderer.getActiveCubeFace(), level = renderer.getActiveMipmapLevel();
  pm._renderer = stand;
  try {
    pm.fromCubemap(cube.texture).dispose();
    const box = new Mesh(new BoxGeometry(), new ShaderMaterial({ side: BackSide })), scene = new Scene(); scene.add(box);
    pm.fromScene(scene, 0.1).dispose(); box.geometry.dispose(); box.material.dispose();
  } finally { pm._renderer = renderer; renderer.setRenderTarget(rt, face, level); cube.dispose(); }
  await Promise.all(jobs);
  return pm;
}

/** Runs fn with a linear target bound: three keys programs on the colour space they write, so without one it would compile the wrong variant. */
export function linear(renderer, fn) {
  const rt = renderer.getRenderTarget(), face = renderer.getActiveCubeFace(), level = renderer.getActiveMipmapLevel(), t = new WebGLRenderTarget(4, 4, { type: HalfFloatType, depthBuffer: false });
  renderer.setRenderTarget(t);
  try { return fn(); } finally { renderer.setRenderTarget(rt, face, level); t.dispose(); }
}
/** Compiles full-screen passes side by side, off the main thread where the driver can. */
export function compilePasses(renderer, geometry, materials) {
  const cam = new Camera();
  return linear(renderer, () => Promise.all(materials.map((m) => { const s = new Scene(), q = new Mesh(geometry, m); q.frustumCulled = false; s.add(q); return renderer.compileAsync(s, cam); })));
}

const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
/** Resolves when the GPU has finished what it was given. */
export async function gpuDone(renderer) {
  const gl = renderer.getContext(), s = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  if (!s) return;
  gl.flush();
  for (let i = 0; i < 6000 && !gl.isContextLost(); i++) { if (gl.getSyncParameter(s, gl.SYNC_STATUS) === gl.SIGNALED) break; await sleep(1); }
  gl.deleteSync(s);
}
