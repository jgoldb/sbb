// HDR render pipeline. See docs/DESIGN.md section 4 for the contract.
//
//   const p = createPipeline(canvas, { quality: 'high' });
//   p.resize(innerWidth, innerHeight, devicePixelRatio);
//   p.params.exposure = 1.1;                    // any param, any frame, no cost
//   p.render(scene, camera, dt);                // instead of renderer.render
//
// Frame: scene (HDR, MSAA) -> half-res ambient occlusion -> bloom pyramid -> [sun shafts] -> [lens: depth
// of field / motion blur] -> grade to 8 bit. Brackets = only while the matching param is above zero.
import { BasicShadowMap, Color, DepthTexture, HalfFloatType, LinearFilter, NearestFilter, NoToneMapping, RGBAFormat, UnsignedByteType, UnsignedIntType, Vector2, WebGLRenderer, WebGLRenderTarget } from 'three';
import { AmbientOcclusion } from './post/ao.js';
import { Bloom, Shafts } from './post/bloom.js';
import { Quad, postTarget } from './post/fsq.js';
import { Grade } from './post/grade.js';
import { Lens } from './post/lens.js';
import { comeBack, showLost } from './post/lost.js';
import { frameUniform, installSoftShadows } from './post/shadows.js';
import { GpuTimer } from './post/timer.js';
import { gpuDone } from './world/gpu.js';

export { installSoftShadows, tuneSunShadow, followSun, SHADOW_MAP_SIZE } from './post/shadows.js';

const QUALITY = {
  low: { dpr: 1, samples: 0, fxaa: true, ao: 'low', transmission: 0.35, top: 0.75 },
  medium: { dpr: 1.5, samples: 2, fxaa: true, ao: 'medium', transmission: 0.5, top: 1 },
  high: { dpr: 2, samples: 4, fxaa: false, ao: 'high', transmission: 0.6, top: 1 },
  ultra: { dpr: 2, samples: 4, fxaa: false, ao: 'ultra', transmission: 1, top: 1 },
};
const STEP = 0.1, MIN_SCALE = 0.6;
const BUDGET_MS = 14.2;   // of 16.7 at 60 fps: the browser's compositor needs the rest

/** Fresh default params. Every one may be changed every frame. */
export const defaultParams = () => ({
  exposure: 1,        // linear multiplier
  tint: [1, 1, 1],    // white balance, multiplies linear light
  contrast: 1,        // exponent around middle grey
  saturation: 1,
  bloom: 0.05,        // share of the light the lens scatters; 0.03 clean glass, 0.12 mist
  vignette: 0.18,     // 0 none, 0.3 strong
  grain: 0.035,       // 0 none, 0.08 fast film
  chroma: 0.0008,     // lateral colour in the corners, share of the frame width
  ao: 1,              // strength of ambient occlusion
  aoRadius: 1.1,      // metres
  focus: 5,           // metres from the camera
  aperture: 0,        // 0 = off; blur disc at infinity as a share of screen height (0.01 to 0.04)
  motionBlur: 0,      // 0 = off; share of the frame the shutter is open (0.3 is plenty)
  fade: 0,            // 1 = black
  flash: 0,           // 1 = white
  sunUv: [0.5, 0.5],  // sun on screen, 0..1 from the bottom left; see sunToScreen()
  sunVisible: 0,      // strength of the sun shafts, 0 = off
  autoExposure: 0,    // 0 = off; 1 = up to about 0.7 stops of slow correction on top of exposure
  autoRate: 0.7,      // per second
});

export function createPipeline(canvas, { quality = 'high' } = {}) {
  installSoftShadows();

  const renderer = new WebGLRenderer({ canvas, antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' });
  renderer.toneMapping = NoToneMapping;       // the grade does it, once
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = BasicShadowMap;   // raw depth, filtered by the PCSS patch
  renderer.info.autoReset = false;            // many render() calls make one frame
  const gl = renderer.getContext();
  const black = new Color(0, 0, 0), oldClear = new Color();

  const quad = new Quad(renderer), ao = new AmbientOcclusion(), bloom = new Bloom(), shafts = new Shafts(), lens = new Lens(), grade = new Grade();
  const timer = new GpuTimer(gl);
  const params = defaultParams();
  const stats = { fps: 60, gpuMs: 0, cpuMs: 0, scale: 1, calls: 0, triangles: 0, width: 0, height: 0, passes: timer.ms };
  const internal = new Vector2(1, 1);

  let q = QUALITY[quality] ? quality : 'high', Q = QUALITY[q];
  let cssW = 0, cssH = 0, dprIn = 1, outW = 0, outH = 0;
  let scene3d = null, ldr = null;             // targets that follow the window
  let scale = Q.top, dynamic = true, budget = BUDGET_MS, profile = false;
  let frame = 0, lost = false, lensIdle = 0, disposed = false, lastDraw = 0, warming = false, primed = '';

  function freeTargets() {
    scene3d?.depthTexture?.dispose(); scene3d?.dispose(); ldr?.dispose();
    scene3d = ldr = null;
  }

  // three reallocates lazily, so changing size costs one slightly long frame. Hence the coarse steps in dynamic resolution.
  function allocate() {
    if (outW < 1 || outH < 1) return;
    const w = Math.max(2, Math.round(outW * scale)), h = Math.max(2, Math.round(outH * scale));
    const samples = Math.min(Q.samples, renderer.capabilities.maxSamples);
    if (scene3d && scene3d.samples !== samples) freeTargets();
    if (!scene3d) {
      const depth = new DepthTexture(w, h, UnsignedIntType);
      depth.minFilter = depth.magFilter = NearestFilter;
      scene3d = new WebGLRenderTarget(w, h, { type: HalfFloatType, format: RGBAFormat, minFilter: LinearFilter, magFilter: LinearFilter, samples, depthTexture: depth, stencilBuffer: false, generateMipmaps: false });
      scene3d.texture.name = 'scene';
    } else scene3d.setSize(w, h);
    if (Q.fxaa) { if (ldr) ldr.setSize(w, h); else ldr = postTarget(w, h, { type: UnsignedByteType }); } else if (ldr) { ldr.dispose(); ldr = null; }
    ao.setSize(w, h); bloom.setSize(w, h); shafts.setSize(w, h); lens.setSize(w, h);
    internal.set(w, h);
    stats.width = w; stats.height = h; stats.scale = scale;
  }

  function resize(w = cssW, h = cssH, dpr = dprIn) {
    cssW = Math.max(0, w || 0); cssH = Math.max(0, h || 0); dprIn = dpr > 0 ? dpr : 1;
    const r = Math.min(dprIn, Q.dpr), W = Math.floor(cssW * r), H = Math.floor(cssH * r);
    canvas.style.width = `${cssW}px`; canvas.style.height = `${cssH}px`;
    if (W === outW && H === outH && (scene3d || !W || !H)) return;
    outW = W; outH = H;
    if (W < 1 || H < 1) return;               // minimised: keep everything, draw nothing
    renderer.setPixelRatio(1);
    renderer.setSize(W, H, false);
    allocate();
  }

  function setQuality(next) {
    if (!QUALITY[next]) return;
    q = next; Q = QUALITY[q];
    ao.setQuality(Q.ao); lens.setQuality(q);
    renderer.transmissionResolutionScale = Q.transmission;
    scale = Q.top; dyn.ceiling = Q.top; dyn.hold = 1.5;
    outW = outH = -1;
    freeTargets();
    resize();
  }

  // --- dynamic resolution -----------------------------------------------------------------
  // GPU time decides when it can be measured. Without a timer, frame time does, and a step that
  // did not help is undone and remembered: then the processor is the slow part, not the pixels.
  const dyn = { hold: 1.5, ceiling: Q.top, retry: 0, slow: 0, fast: 0, before: 0, seen: 0, ms: 0 };
  function setScale(s) {
    s = Math.round(Math.min(Q.top, Math.max(MIN_SCALE, s)) * 100) / 100;
    if (Math.abs(s - scale) < 0.01) return;
    scale = s; dyn.hold = 1.2; dyn.slow = dyn.fast = 0; dyn.ms = 0;
    allocate();
  }
  function adapt(dt) {
    if (!dynamic || q === 'ultra') { if (scale !== Q.top) setScale(Q.top); return; }
    if (dt > 0.25) { dyn.hold = Math.max(dyn.hold, 1); return; } // tab switch or load, not a trend
    if ((dyn.hold -= dt) > 0) return;
    if ((dyn.retry += dt) > 25) { dyn.retry = 0; dyn.ceiling = Q.top; }
    if (timer.available) {
      if (timer.fresh === dyn.seen) return;
      dyn.seen = timer.fresh;
      const now = timer.last.frame;
      dyn.ms = dyn.ms ? dyn.ms + (now - dyn.ms) * 0.06 : now;
      dyn.slow = dyn.ms > budget ? dyn.slow + dt : 0;
      // the next step up must fit with room to spare, assuming the worst: cost all in pixels
      const up = (scale + STEP) / scale;
      dyn.fast = dyn.ms * up * up < budget * 0.88 ? dyn.fast + dt : 0;
      if (dyn.slow > 0.4) setScale(scale * Math.max(0.75, Math.sqrt(budget * 0.92 / dyn.ms)));
      else if (dyn.fast > 2.5 && scale < Q.top) setScale(scale + STEP);
      return;
    }
    dyn.ms = dyn.ms ? dyn.ms + (dt * 1000 - dyn.ms) * 0.05 : dt * 1000;
    if (dyn.before && dyn.ms > dyn.before * 0.96) { dyn.ceiling = Q.top; dyn.before = 0; dyn.hold = 20; scale = Math.min(Q.top, scale + STEP); allocate(); return; }
    dyn.before = 0;
    dyn.slow = dyn.ms > 18.6 ? dyn.slow + dt : 0;
    dyn.fast = dyn.ms < 17.2 ? dyn.fast + dt : 0;
    if (dyn.slow > 0.8 && scale > MIN_SCALE) { const was = dyn.ms; dyn.ceiling = scale - STEP; dyn.retry = 0; setScale(scale - STEP); dyn.before = was; }
    else if (dyn.fast > 4 && scale + STEP <= dyn.ceiling + 1e-3) setScale(scale + STEP);
  }

  // Per-pass timers may not nest, so either the whole frame is timed or each pass is.
  const pass = (label) => { if (profile) { timer.end(); if (label) timer.begin(label); } };

  function render(scene, camera, dt = 1 / 60) {
    if (lost || disposed || outW < 1 || outH < 1 || !scene3d) return;
    const t0 = performance.now(), p = params;
    // Behind a closed curtain there is nothing to draw, and drawing a stage that is being swapped would compile it for a world it never meets.
    if (p.fade >= 1 && !(p.flash > 0) && !warming) { lastDraw = t0; renderer.setRenderTarget(null); renderer.getClearColor(oldClear); const a = renderer.getClearAlpha(); renderer.setClearColor(black, 1); renderer.clear(); renderer.setClearColor(oldClear, a); return; }
    timer.poll();
    // wall time, because the game hands in a clamped dt and zero while paused
    const real = Math.max(1e-4, (t0 - lastDraw) / 1000);
    lastDraw = t0;
    if (real < 1) stats.fps = 1 / (1 / stats.fps + (real - 1 / stats.fps) * 0.05);
    adapt(real);

    const autoClear = renderer.autoClear, clearAlpha = renderer.getClearAlpha();
    renderer.getClearColor(oldClear);
    renderer.info.reset();
    if (!profile) timer.begin('frame');

    // 1. the scene
    pass('scene');
    renderer.setClearColor(black, 1);         // alpha 1 = nothing here for ambient occlusion to darken
    renderer.autoClear = true;
    renderer.setRenderTarget(scene3d);
    frameUniform[0] = 1; frameUniform[1] = 900 / Math.max(p.exposure, 0.01);
    try { renderer.render(scene, camera); } finally { frameUniform[0] = 0; }
    stats.calls = renderer.info.render.calls; stats.triangles = renderer.info.render.triangles;
    renderer.autoClear = false;

    // 2. ambient occlusion
    const color = scene3d.texture, depth = scene3d.depthTexture, useAO = p.ao > 0.001 && camera.isPerspectiveCamera;
    if (useAO) { pass('ao'); ao.radius = p.aoRadius; ao.render(quad, depth, camera, internal.y); }

    // 3. lens, only in cutscenes and menus
    let picture = color, aoLeft = useAO ? p.ao : 0;
    lens.track(camera);
    if (p.aperture > 1e-4 || p.motionBlur > 1e-3) {
      pass('lens');
      picture = lens.render(quad, color, depth, useAO ? ao.texture : null, camera, p);
      aoLeft = 0; lensIdle = 0;
    } else if (lens.targets && ++lensIdle > 240) lens.release();
    lens.endFrame();

    // 4. bloom, meter, shafts
    const metered = p.autoExposure > 0.001;
    let meter = null;
    const needSmall = p.bloom > 1e-4 || metered || p.sunVisible > 0.001;
    if (needSmall) { pass('bloom'); bloom.render(quad, picture); }
    if (metered) meter = bloom.measure(quad, Math.min(dt, 0.1), p.autoRate); else bloom.metered = false;
    const rays = p.sunVisible > 0.001;
    if (rays) { pass('shafts'); shafts.render(quad, bloom.small, depth, p.sunUv, outW / outH); }

    // 5. grade
    pass('grade');
    grade.advance(++frame);
    const m = grade.pick(Q.fxaa, metered), u = m.uniforms, P = camera.projectionMatrix.elements;
    u.tColor.value = picture; u.tDepth.value = depth; u.tAO.value = ao.texture; u.tBloom.value = bloom.texture; u.tShafts.value = shafts.texture; u.tMeter.value = meter;
    u.uProjZ.value.set(P[10], P[14]); u.uAspect.value = outW / outH;
    u.uAO.value = aoLeft; u.uExposure.value = p.exposure; u.uTint.value.set(p.tint[0], p.tint[1], p.tint[2]);
    u.uBloom.value = Math.min(0.6, Math.max(0, p.bloom)); u.uShafts.value = rays ? p.sunVisible : 0;
    u.uVignette.value = p.vignette; u.uSaturation.value = p.saturation; u.uContrast.value = p.contrast; u.uChroma.value = p.chroma;
    u.uFade.value = Math.min(1, Math.max(0, p.fade)); u.uFlash.value = Math.min(1, Math.max(0, p.flash)); u.uAuto.value = p.autoExposure; u.uGrain.value = p.grain;
    u.uSharpen.value = scale < 0.99 ? 0.6 : 0;
    if (Q.fxaa) {
      quad.draw(m, ldr);
      pass('fxaa');
      const f = grade.fxaa.uniforms;
      f.tSrc.value = ldr.texture; f.uGrain.value = p.grain;
      quad.draw(grade.fxaa, null);
    } else quad.draw(m, null);

    timer.end();
    renderer.setRenderTarget(null);
    renderer.autoClear = autoClear;
    renderer.setClearColor(oldClear, clearAlpha);
    if (profile) { let s = 0; for (const k in timer.ms) if (k !== 'frame') s += timer.ms[k]; stats.gpuMs = s; } else stats.gpuMs = timer.ms.frame ?? 0;
    stats.cpuMs += (performance.now() - t0 - stats.cpuMs) * 0.05;
  }

  /**
   * Compiles every material in `scene` for the pipeline's HDR target, and the post passes, without
   * blocking where the browser allows it. Await it behind the loading screen.
   */
  async function prewarm(scene, camera) {
    if (!scene3d || lost) return;
    const old = renderer.getRenderTarget();
    renderer.setRenderTarget(scene3d);
    const jobs = [];
    try {
      jobs.push(renderer.compileAsync(scene, camera));
      const mesh = quad.mesh;
      for (const m of [ao.gtao, ao.blur, bloom.first, bloom.down, bloom.up, bloom.meter, shafts.p1, shafts.p2, ...lens.materials, ...grade.variants, grade.fxaa]) {
        mesh.material = m;
        jobs.push(renderer.compileAsync(quad.scene, quad.camera));
      }
    } finally { renderer.setRenderTarget(old); }
    await Promise.all(jobs);
    if (lost || disposed) return;
    // One real frame behind the curtain, nothing culled: uploads every buffer and texture and compiles the shadow variants. The first time
    // with the lens passes too, because shaders with two targets are compiled once more when first drawn.
    const all = [], was = { fade: params.fade, aperture: params.aperture, motionBlur: params.motionBlur };
    scene.traverseVisible((o) => { if (o.frustumCulled) { o.frustumCulled = false; all.push(o); } });
    if (primed !== q) { primed = q; params.aperture = params.aperture || 0.01; params.motionBlur = params.motionBlur || 0.2; }
    params.fade = 1; warming = true;
    try { render(scene, camera, 1 / 60); } finally { warming = false; Object.assign(params, was); for (const o of all) o.frustumCulled = true; }
    await gpuDone(renderer);
  }

  const api = {
    renderer, params, stats, render, resize, setQuality, prewarm,
    get quality() { return q; },
    /** Size of the picture before enlargement, in pixels. For shaders that size points or lines. */
    internalSize: internal,
    /** false pins the resolution at full. */
    get dynamicResolution() { return dynamic; }, set dynamicResolution(v) { dynamic = !!v; },
    /** GPU milliseconds a frame may take before the resolution drops. */
    get budgetMs() { return budget; }, set budgetMs(v) { budget = v; },
    /** true times each pass separately into stats.passes (development). */
    get profile() { return profile; }, set profile(v) { profile = !!v; timer.clear(); },
    /** Newest unsmoothed timings, by pass (development). */
    lastTimes: timer.last,
    /** What to do about a lost graphics context. Textures that were drawn on the GPU at load are gone, so the default says so and loads the page again. */
    onContextLost: showLost, onContextRestored: comeBack,
    dispose() {
      disposed = true;
      canvas.removeEventListener('webglcontextlost', onLost); canvas.removeEventListener('webglcontextrestored', onRestored);
      freeTargets();
      for (const x of [ao, bloom, shafts, lens, grade, quad, timer]) x.dispose();
      renderer.dispose();
    },
  };

  const onLost = (e) => { e.preventDefault(); lost = true; api.onContextLost?.(); };
  const onRestored = () => {
    timer.reset(gl); stats.passes = timer.ms;
    lost = false; bloom.metered = false; dyn.seen = 0;
    scene3d = ldr = lens.targets = null;      // the old objects died with the old context; there is nothing to free
    allocate();
    api.onContextRestored?.();
  };
  canvas.addEventListener('webglcontextlost', onLost);
  canvas.addEventListener('webglcontextrestored', onRestored); // three registered first, so its state is ready by now

  setQuality(q);
  resize(canvas.clientWidth || canvas.width, canvas.clientHeight || canvas.height, globalThis.devicePixelRatio ?? 1);
  return api;
}

/**
 * Where the sun is on screen. Writes params.sunUv and returns how much of it is in view (0 behind the
 * camera or far outside the frame), to multiply into params.sunVisible. `dir` = unit vector towards the sun.
 */
export function sunToScreen(dir, camera, sunUv) {
  const m = camera.matrixWorldInverse.elements, p = camera.projectionMatrix.elements;
  const x = m[0] * dir.x + m[4] * dir.y + m[8] * dir.z, y = m[1] * dir.x + m[5] * dir.y + m[9] * dir.z, z = m[2] * dir.x + m[6] * dir.y + m[10] * dir.z;
  if (z > -0.05) return 0;
  sunUv[0] = 0.5 - 0.5 * p[0] * x / z; sunUv[1] = 0.5 - 0.5 * p[5] * y / z;
  const off = Math.max(Math.abs(sunUv[0] - 0.5), Math.abs(sunUv[1] - 0.5));
  return Math.max(0, Math.min(1, (1.0 - off) / 0.5));
}
