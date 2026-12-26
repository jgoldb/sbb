// The bell gate at the end of a stage: two posts, a yoke, a cast bell in a frame above it, and
// strips of old sailcloth across the opening. A gale gate is the same thing after a hard life:
// silvered wood, a green bell, and a torn tan sail wrapped round it that still streams sideways.
import { BufferAttribute, BufferGeometry, CanvasTexture, Color, DoubleSide, Group, Mesh, MeshStandardMaterial, RepeatWrapping, Vector3 } from 'three';
import { Geo, turned, tube, beam } from './geo.js';
import { strut, rivet, lashing, climb } from './dress.js';

// Inside from the crown down, round the lip, then up the outside with its mouldings. Real proportions:
// height about 0.9 of the mouth's width, sound bow thickest, waist drawn in.
const BELL = [[0, 0.7], [0.13, 0.69], [0.19, 0.64], [0.215, 0.5], [0.245, 0.32], [0.3, 0.17], [0.37, 0.055], [0.405, 0.004], [0.428, 0], [0.437, 0.018, 1], [0.424, 0.062, 1], [0.396, 0.105], [0.402, 0.112, 1], [0.398, 0.122, 1], [0.375, 0.132], [0.372, 0.14, 1], [0.362, 0.148, 1], [0.336, 0.19], [0.3, 0.27], [0.277, 0.36], [0.264, 0.45], [0.27, 0.456, 1], [0.27, 0.466, 1], [0.262, 0.472], [0.256, 0.545], [0.264, 0.551, 1], [0.264, 0.561, 1], [0.254, 0.567], [0.25, 0.6], [0.238, 0.645, 0.6], [0.205, 0.69, 0.6], [0.15, 0.717], [0.1, 0.728], [0.1, 0.75], [0, 0.755]];
const PIVOT = 4.2, SIZE = 1.14, CROWN = 0.86 * SIZE; // height of the headstock's axis, and how far the lip hangs below it

function inscription(text, own) {
  const c = document.createElement('canvas'); c.width = 2048; c.height = 96;
  const x = c.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, 2048, 96); x.fillStyle = '#fff'; x.textBaseline = 'middle'; x.textAlign = 'center'; x.font = '600 74px "Cormorant SC", "Times New Roman", serif';
  const n = text.length; for (let i = 0; i < n; i++) x.fillText(text[i], ((i + 0.5) / n) * 2048, 51); // evenly spaced, as from single letter stamps
  const t = new CanvasTexture(c); t.wrapS = RepeatWrapping; t.anisotropy = 8; own.push(t); return t;
}

/** Sailcloth: weave, seams and stains in the fragment stage, bending in the vertex stage. */
function clothMaterial(color, { strips }) {
  const m = new MeshStandardMaterial({ color: new Color(...color), roughness: 0.88, side: DoubleSide });
  const u = { uKick: { value: 0 }, uTime: { value: 0 }, uBall: { value: new Vector3(0, 0, 99) } };
  m.userData.u = u;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      attribute vec4 aCloth; varying vec4 vCloth; uniform float uKick, uTime; uniform vec3 uBall;
      ${strips ? `vec3 hang(vec4 c, float across){
        /* c: distance down, strip centre, phase, length. A strip bends as an arc, so it keeps its length. */
        float near = exp(-pow((c.y - uBall.x) * 1.05, 2.0)), push = near * smoothstep(1.15, 0.0, abs(uBall.z)) * step(uBall.y, 3.2);
        float k = uKick * (0.35 + 1.1 * near) * (0.85 + 0.3 * sin(c.z * 7.0)) - sign(uBall.z) * push * 0.9 + 0.035 * sin(uTime * 0.8 + c.z * 5.0) + 0.05 * sin(c.z * 13.0);
        k = abs(k) < 1e-3 ? 1e-3 : k; float a = k * c.x, side = (c.y - uBall.x) * near * (abs(uKick) * 0.35 + push * 0.55) * c.x;
        float tw = 0.35 * sin(c.z * 9.0) * c.x + abs(uKick) * 0.8 * sin(c.x * 3.0 + c.z * 4.0 + uTime * 5.0) * c.x * 0.4, w = across;
        return vec3(c.y + side + w * cos(tw), -sin(a) / k, (1.0 - cos(a)) / k + w * sin(tw) + w * w * 1.6);
      }` : ''}`)
      .replace('#include <beginnormal_vertex>', strips ? `float cw = position.x; vec3 p0 = hang(aCloth, cw), pa = hang(aCloth + vec4(0.03, 0, 0, 0), cw), pb = hang(aCloth, cw + 0.02);
        vec3 objectNormal = normalize(cross(pb - p0, pa - p0) + vec3(0.0, 0.0, 1e-6));` : '#include <beginnormal_vertex>')
      .replace('#include <begin_vertex>', strips ? 'vec3 transformed = p0 + vec3(0.0, position.y, position.z); vCloth = aCloth;' : 'vec3 transformed = position; vCloth = aCloth;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec4 vCloth;
      float ch(vec2 p){ vec3 q = fract(p.xyx * vec3(.1031, .103, .0973)); q += dot(q, q.yzx + 33.3); return fract((q.x + q.y) * q.z); }
      float cn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(ch(i), ch(i + vec2(1, 0)), f.x), mix(ch(i + vec2(0, 1)), ch(i + 1.), f.x), f.y); }`)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
      vec2 cq = vUv; float worn = cn(cq * vec2(3., 9.) + vCloth.z * 7.) * .6 + cn(cq * vec2(19., 31.)) * .4;
      ${strips ? 'if (vCloth.x > vCloth.w - 0.05 - 0.09 * cn(vec2(cq.x * 55., vCloth.z * 9.))) discard;'
    : 'float rag = vCloth.x; float lane = cq.y * 5.5 + .55 * sin(cq.x * 2.3 + vCloth.z) + .2 * cn(cq * 9.), slit = abs(fract(lane) - .5), root = .35 + .5 * ch(vec2(floor(lane), 7.)); if (rag > .6 + .42 * ch(vec2(floor(lane + .5), 3.)) - .12 * cn(cq * vec2(3., 40.)) || slit < .34 * smoothstep(root, 1.05, rag) || vCloth.y < .06 * cn(cq * vec2(14., 3.)) ) discard;'}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      float px = length(fwidth(cq)) * 420.; float weave = mix((.82 + .18 * sin(cq.x * 1500.) * sin(cq.y * 1500.)), .9, clamp(px * .5, 0., 1.));
      float seam = smoothstep(.006, .003, abs(fract(cq.y / .46) - .5) * .46);
      diffuseColor.rgb *= weave * (.62 + .62 * worn) * (1. - .35 * seam); diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(.55, .5, .42), smoothstep(.55, .8, cn(cq * vec2(1.7, 2.3) + vCloth.z * 3.)) * .7);`)
      // Thin cloth glows a little with the light behind it.
      .replace('#include <opaque_fragment>', '#if NUM_DIR_LIGHTS > 0\n float bk = saturate(-dot(normal, directionalLights[0].direction)); outgoingLight += diffuseColor.rgb * directionalLights[0].color * bk * .16;\n #endif\n#include <opaque_fragment>');
    s.vertexShader = '#define USE_UV\n' + s.vertexShader; s.fragmentShader = '#define USE_UV\n' + s.fragmentShader;
  };
  m.customProgramCacheKey = () => `stage-cloth-${strips}`;
  return m;
}

function stripGeometry(r, count) {
  const P = [], N = [], C = [], U = [], I = [], seg = 16;
  for (let i = 0; i < count; i++) {
    const x = ((i + 0.5) / count - 0.5) * 2.5 + (r() - 0.5) * 0.05, w = r.range(0.075, 0.125), L = r.range(1.15, 1.95) * (0.86 + 0.14 * Math.cos(x * 2)), ph = r() * 6, z = (r() - 0.5) * 0.05;
    for (let j = 0; j <= seg; j++) for (let k = 0; k < 3; k++) { const a = (k - 1) * w * (1 - 0.12 * (j / seg)); P.push(a, 2.86, z); N.push(0, 0, 1); C.push((L * j) / seg, x, ph, L); U.push(a + ph, (L * j) / seg + ph * 0.3); if (j && k) { const q = P.length / 3 - 1; I.push(q - 4, q - 3, q, q - 4, q, q - 1); } }
  }
  return cloth(P, N, C, U, I);
}
function cloth(P, N, C, U, I) {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(P), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(N), 3)); g.setAttribute('aCloth', new BufferAttribute(new Float32Array(C), 4)); g.setAttribute('uv', new BufferAttribute(new Float32Array(U), 2)); g.setIndex(I);
  return g;
}

/** Sheets of torn sail caught in a gale and stopped: rope-tight at the wrap, thrashing towards the free end. */
function sailGeometry(r) {
  const P = [], N = [], C = [], U = [], I = [];
  const sheet = (x0, y0, z0, len, h, drop, lift, ph, amp) => {
    const nx = 34, ny = 12;
    const at = (i, j) => { const a = i / nx, b = j / ny, s = len * a, grow = Math.pow(a, 1.2), h2 = h * (1 - 0.35 * a);
      const wave = Math.sin(s * 3.1 - b * 1.3 + ph) * 0.2 + Math.sin(s * 7.3 + b * 2.6 + ph * 2) * 0.075 + Math.sin(s * 15 - b * 5 + ph) * 0.02;
      return [x0 + s * 0.985 + Math.sin(s * 4 + ph) * 0.03 * grow, y0 + (b - 0.5) * h2 * (0.55 + 0.45 * Math.min(1, a * 5)) - drop * grow + lift * Math.sin(s * 2.1 + ph) * 0.1 * grow + (b < 0.5 ? -0.12 : 0.05) * Math.sin(s * 5.2 + ph) * grow, z0 + wave * amp * (0.16 + grow)]; };
    for (let i = 0; i <= nx; i++) for (let j = 0; j <= ny; j++) {
      const p = at(i, j), a = at(i + 0.05, j), b = at(i, j + 0.05), e = a.map((v, k) => v - p[k]), f = b.map((v, k) => v - p[k]);
      const n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]], l = Math.hypot(...n) || 1;
      P.push(...p); N.push(n[0] / l, n[1] / l, n[2] / l); C.push(i / nx, Math.min(j / ny, 1 - j / ny) * h * 2, ph, len); U.push((len * i) / nx, (h * j) / ny + ph);
      if (i && j) { const q = P.length / 3 - 1, w = ny + 1; I.push(q - w - 1, q - w, q, q - w - 1, q, q - 1); }
    }
  };
  sheet(1.46, 2.98, 0.13, 4.6, 1.15, 0.35, 1, r() * 6, 1.1); sheet(1.5, 3.72, -0.1, 3.5, 0.72, -0.1, 1, r() * 6, 0.9); sheet(1.52, 2.2, 0.05, 2.7, 0.46, 0.15, 1, r() * 6, 0.8); sheet(-1.5, 3.35, 0.1, 2.6, 0.5, 0.12, 1, r() * 6, 0.7);
  return cloth(P, N, C, U, I);
}

export function createGates(ctx, stage) {
  const { r, owned, mats } = ctx, gates = [];
  if (!stage.goals.length) return { update() {}, ring() {}, reset() {} };
  // Shared castings.
  const bell = new Geo(); bell.tint(1); turned(bell, BELL, { seg: 56, sharp: 0.55, shade: (R, y) => (y < 0.66 && R < 0.4 && R > 0 ? 0.92 : 1) });
  for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.283, c = Math.cos(a), s = Math.sin(a), q = []; for (let k = 0; k <= 8; k++) { const t = (k / 8) * Math.PI; q.push([c * (0.045 + 0.055 * Math.sin(t)), 0.745 + 0.115 * (1 - Math.cos(t)) * 0.5, s * (0.045 + 0.055 * Math.sin(t))]); } tube(bell, q, 0.015, { seg: 6 }); }
  const bellG = bell.build(), clap = new Geo();
  turned(clap, [[0, -0.02], [0.012, 0], [0.012, 0.05], [0.03, 0.075], [0.058, 0.115, 1], [0.062, 0.14, 1], [0.05, 0.175], [0.02, 0.215], [0.013, 0.26], [0.012, 0.66], [0, 0.67]], { seg: 14, sharp: 0.4 }); // origin at its lowest point
  const clapG = clap.build(), head = new Geo(); head.fit = mats.fit('timber');
  beam(head, -0.62, -0.075, -0.1, 0.62, 0.13, 0.1, 0.02, 'x', 1); const headG = head.build();
  const irons = new Geo(); for (const x of [-0.16, 0.16]) { beam(irons, x - 0.022, -0.13, -0.108, x + 0.022, 0.14, 0.108, 0.005, 'y'); rivet(irons, [x, 0.02, 0.108], [0, 0, 1], 0.014); rivet(irons, [x, 0.02, -0.108], [0, 0, -1], 0.014); }
  for (const s of [-1, 1]) { tube(irons, [[s * 0.6, 0, 0], [s * 1.36, 0, 0]], 0.026, { seg: 10 }); turned(irons, [[0.026, -0.02], [0.034, -0.02], [0.034, 0.02], [0.026, 0.02]], { seg: 10, at: [s * 0.7, 0, 0] }); }
  const ironG = irons.build(); owned.push(bellG, clapG, headG, ironG);
  const letters = inscription('THE WIND HAS MY TONGUE ✶ RING ME AND IT WILL ANSWER ✶ ', owned);
  const bandMat = (color, rough) => mats.own(new MeshStandardMaterial({ color, metalness: 1, roughness: rough, bumpMap: letters, bumpScale: 1.6, roughnessMap: null }));
  const band = new BufferGeometry(); { const P = [], N = [], U = [], I = [], n = 64; for (let i = 0; i <= n; i++) { const a = (i / n) * 6.28319, c = Math.cos(a), s = Math.sin(a); for (const [R, y, v] of [[0.2632, 0.474, 0], [0.2572, 0.543, 1]]) { P.push(c * R, y, s * R); N.push(c, 0.09, s); U.push((-i / n) * 1, v); } if (i) { const q = i * 2; I.push(q - 2, q - 1, q + 1, q - 2, q + 1, q); } } band.setAttribute('position', new BufferAttribute(new Float32Array(P), 3)); band.setAttribute('normal', new BufferAttribute(new Float32Array(N), 3)); band.setAttribute('uv', new BufferAttribute(new Float32Array(U), 2)); band.setIndex(I); owned.push(band); }

  for (const goal of stage.goals) {
    const old = goal.type === 'gale', part = { matrix: goal.matrix, body: goal.body, def: { mat: 'gate' } }, W = ctx.geo('timber', part), B = ctx.geo(old ? 'copper' : 'gate', part), I = ctx.geo('iron', part), M = goal.matrix;
    const wood = () => { const k = r.range(0.92, 1.08); if (old) W.tint(1.55 * k, 1.62 * k, 1.68 * k); else W.tint(0.62 * k, 0.56 * k, 0.5 * k); };
    for (const s of [-1, 1]) {
      const x = s * 1.5, at = [x, 0, 0]; let a = W.n; wood();
      turned(W, [[0.122, 0], [0.122, 0.5], [0.12, 1.4], [0.121, 2.2], [0.118, 2.9], [0.112, 3.6], [0.11, 4.36, 0.8], [0.09, 4.4, 1], [0, 4.41]], { seg: 14, at, wobble: old ? 0.02 : 0.008, sharp: 0.3 }); climb(W, a, r);
      B.tint(old ? 1 : 1.05); // bronze shoe, collars and finial
      turned(B, [[0.15, 0], [0.165, 0.012, 1], [0.165, 0.05, 1], [0.142, 0.075], [0.134, 0.3], [0.146, 0.315, 1], [0.146, 0.345, 1], [0.124, 0.36]], { seg: 24, at });
      for (const y of [1.5, 2.72]) turned(B, [[0.12, y], [0.134, y + 0.008, 1], [0.134, y + 0.062, 1], [0.12, y + 0.07]], { seg: 24, at });
      turned(B, [[0.11, 4.36], [0.135, 4.37, 1], [0.135, 4.41, 1], [0.06, 4.45], [0.042, 4.49], [0.068, 4.55, 1], [0.05, 4.61, 1], [0, 4.63]], { seg: 20, at });
      // Bearing for the headstock, and a knee between post and yoke.
      B.tint(1); beam(B, x - 0.07, PIVOT - 0.07, -0.055, x + 0.07, PIVOT + 0.07, 0.055, 0.01, 'x', 1);
      wood(); strut(W, M, [x - s * 0.06, 2.42, 0], [x - s * 0.52, 2.93, 0], [0, 0, 1], 0.075, 0.085, 0.012, 1);
      strut(W, M, [x - s * 0.05, 3.12, 0], [x - s * 0.05, 3.121, 0], [0, 0, 1], 0.01, 0.01);
    }
    wood(); beam(W, -1.75, 2.905, -0.095, 1.75, 3.095, 0.095, 0.016, 'x', 1);
    B.tint(1.05); for (const s of [-1, 1]) { beam(B, s * 1.75 - 0.045, 2.895, -0.105, s * 1.75 + 0.02, 3.105, 0.105, 0.012, 'y', 1); for (const x of [0.62, 1.32]) { I.tint(1); beam(I, s * x - 0.02, 2.897, -0.102, s * x + 0.02, 3.103, 0.102, 0.005, 'y'); rivet(I, [s * x, 3.0, 0.102], [0, 0, 1], 0.013); rivet(I, [s * x, 3.0, -0.102], [0, 0, -1], 0.013); } }
    // Rod the cloth hangs from.
    I.tint(0.9); tube(I, [[-1.34, 2.868, 0], [1.34, 2.868, 0]], 0.011, { seg: 6 });
    if (old) { const R = ctx.geo('rope', part); for (const [x, y, n] of [[1.5, 2.55, 7], [1.5, 3.3, 9], [-1.5, 3.2, 6]]) { const q = new Geo(); lashing(q, r, 0.122, 0, n, 0.017); for (let i = 0; i < q.n; i++) { q.pos[i * 3] += x; q.pos[i * 3 + 1] += y; } copyInto(R, q); } }

    // Moving pieces.
    const G = new Group(); G.matrixAutoUpdate = false; G.matrix.copy(M); ctx.groups[goal.body.index].add(G);
    const swing = new Group(); swing.position.y = PIVOT; G.add(swing);
    const mesh = (geo, mat, parent, y = 0) => { const m = new Mesh(geo, mat); m.castShadow = m.receiveShadow = true; m.position.y = y; parent.add(m); return m; };
    const cast = (geo, mat) => mesh(geo, mat, swing, -CROWN).scale.setScalar(SIZE);
    cast(bellG, mats.get(old ? 'copper' : 'gate')); cast(band, bandMat(old ? 0x4d6a58 : 0x6b4524, old ? 0.62 : 0.4)); mesh(headG, mats.get('timber'), swing); mesh(ironG, mats.get('iron'), swing);
    const tongue = new Group(); tongue.position.y = -0.2; swing.add(tongue); mesh(clapG, mats.get('iron'), tongue, -0.67);
    const cm = mats.own(clothMaterial(old ? [0.3, 0.085, 0.04] : [0.6, 0.53, 0.41], { strips: true })), cg = stripGeometry(r, 13); owned.push(cg);
    cg.boundingSphere = null; const strips = mesh(cg, cm, G); strips.frustumCulled = false; strips.receiveShadow = true; strips.castShadow = false;
    if (old) { const sm = mats.own(clothMaterial([0.33, 0.088, 0.038], { strips: false })), sg = sailGeometry(r); owned.push(sg); mesh(sg, sm, G); }
    // Bell rope down the outside of a post, with its woollen grip.
    const rp = new Geo(), side = -1.72, pts = []; for (let i = 0; i <= 22; i++) { const k = i / 22; pts.push([side + 0.05 * Math.sin(k * 2.2), PIVOT - 0.1 - k * 3.05, 0.12 + 0.03 * Math.sin(k * 5)]); }
    tube(rp, pts, 0.013, { seg: 6 }); rp.tint(1.3, 0.55, 0.42); tube(rp, pts.slice(12, 16), (f) => 0.018 + 0.014 * Math.sin(Math.PI * f), { seg: 8 }); rp.tint(1);
    tube(rp, [[side, PIVOT - 0.1, 0.12], [side + 0.2, PIVOT + 0.02, 0.1], [side + 0.42, PIVOT + 0.03, 0.05]], 0.012, { seg: 6 });
    const rg = rp.build(); owned.push(rg); mesh(rg, mats.get('rope'), G);
    gates.push({ goal, swing, tongue, u: cm.userData.u, a: 0, v: 0, ta: 0, tv: 0, kick: 0, kv: 0, on: false });
  }

  const p = new Vector3(), L = [0, 0, 0];
  return {
    ring(e) {
      const g = gates.find((q) => q.goal === e.goal); if (!g) return;
      sideOf(g); const k = Math.min(1.5, 0.75 + (e.speed ?? 8) / 16); g.v += g.dir * 5.2 * k; g.kv = g.dir * 11 * k;
    },
    reset() { for (const g of gates) g.a = g.v = g.ta = g.tv = g.kick = g.kv = 0; },
    update(sim, t, dt) {
      const s = sim.s;
      for (const g of gates) {
        sim.local(g.goal.body, s[1], s[2], s[3], L); p.set(L[0], L[1], L[2]).applyMatrix4(g.goal.inv); g.u.uBall.value.copy(p); g.last = p.z;
        // Compound pendulum: the bell about its headstock, the clapper inside it, a little friction in both.
        for (let left = dt; left > 0; left -= 0.008) {
          const h = Math.min(0.008, left);
          g.v += (-15.5 * Math.sin(g.a) - 0.42 * g.v) * h; g.a += g.v * h;
          g.tv += (-21 * Math.sin(g.ta) - 0.5 * g.tv) * h; g.ta += g.tv * h;
          const gap = g.ta - g.a; if (Math.abs(gap) > 0.42) { g.ta = g.a + Math.sign(gap) * 0.42; g.tv = g.v - (g.tv - g.v) * 0.35; }
          g.kv += (-26 * g.kick - 1.5 * g.kv) * h; g.kick += g.kv * h;
        }
        g.swing.rotation.x = g.a; g.tongue.rotation.x = g.ta - g.a; g.u.uKick.value = Math.max(-1.7, Math.min(1.7, g.kick)); g.u.uTime.value = t;
      }
    },
  };
  /** The bell swings the way the ball was going. */
  function sideOf(g) { g.dir = (g.last ?? 1) > 0 ? -1 : 1; }
}

/** Appends one buffer to another, through the target's current transform. */
export function copyInto(g, q) {
  const b = g.n; for (let i = 0; i < q.n; i++) { g.r = q.col[i * 3]; g.g = q.col[i * 3 + 1]; g.b = q.col[i * 3 + 2]; g.vert(q.pos[i * 3], q.pos[i * 3 + 1], q.pos[i * 3 + 2], q.nor[i * 3], q.nor[i * 3 + 1], q.nor[i * 3 + 2], q.uv[i * 2], q.uv[i * 2 + 1], q.edge[i]); }
  for (let i = 0; i < q.ni; i += 3) g.tri(b + q.idx[i], b + q.idx[i + 1], b + q.idx[i + 2]);
}
