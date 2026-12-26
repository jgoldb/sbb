// The last wave: a sheet of sea thrown up against a wall, stopped as it curls over the road.
// def.wave = { path: [[x, y, z], ...] }: the top outer edge of the wall, walked so that the road lies on the right.
// Drawn only. It leaves the road and the camera's way along it free, so the ball passes underneath.
// The sheet is water with a skin of foam that tears into lace; froth, spray and drops are camera-facing cards cut from one baked picture.
import { BufferGeometry, CatmullRomCurve3, ClampToEdgeWrapping, DoubleSide, Float32BufferAttribute, Group, DataTexture, DataUtils, HalfFloatType, IcosahedronGeometry, InstancedBufferAttribute, InstancedBufferGeometry, InstancedMesh, LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh, MeshStandardMaterial, Quaternion, RGBAFormat, RepeatWrapping, Sphere, Vector3 } from 'three';

const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const dice = (a) => () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
// Sections in metres: [towards the road, up from the rim]. Up the back, over the lip (LIP of the way along), down the hollow face to the foot of the wall.
const CURL = [[-4.6, -6.5], [-4.3, -4.2], [-3.9, -2], [-3.3, 0.2], [-2.4, 2.4], [-1.1, 4.5], [0.7, 5.95], [2.6, 6.5], [4.3, 6.2], [5.4, 5.45], [5.85, 4.75], [5.3, 5.2], [4.2, 5.6], [2.8, 5.55], [1.5, 4.95], [0.45, 3.85], [-0.3, 2.4], [-0.62, 0.9], [-0.7, -1], [-0.72, -3.6], [-0.75, -6.2]];
const RISE = [[-3.6, -6.2], [-3.4, -5], [-3.1, -3.8], [-2.8, -2.6], [-2.4, -1.5], [-2.0, -0.5], [-1.6, 0.3], [-1.25, 0.85], [-0.98, 1.15], [-0.8, 1.27], [-0.68, 1.3], [-0.62, 1.2], [-0.6, 1.0], [-0.6, 0.7], [-0.6, 0.3], [-0.62, -0.3], [-0.64, -1], [-0.66, -2], [-0.68, -3.2], [-0.7, -4.6], [-0.72, -6]];
const LIP = 0.5;

const NOISE = /* glsl */`
varying vec2 vW; varying vec3 vK;   // vW: metres along the wall, metres along the sheet. vK: foam, thickness, how whole the sheet is
uniform sampler2D tFlow, tFoam;
float wf(vec2 p) { return texture2D(tFlow, p / 16.0).r; }
/** Foam as it lies on water: a white skin with round holes of every size, which close as q goes from 0 to 1. x: how much foam, y: its relief. */
vec2 lace(vec2 p, float q) {
  p += 0.22 * vec2(wf(p * 2.3), wf(p * 2.3 + 7.0));
  vec3 A = texture2D(tFoam, p * vec2(0.46, 0.27)).rgb, B = texture2D(tFoam, p * vec2(1.55, 1.05) + 0.37).rgb;
  q = clamp(q, 0.0, 1.0); float a = mix(0.60, 0.02, q), b = mix(0.62, 0.0, q), big = smoothstep(a, a + 0.14, A.r), small = smoothstep(b, b + 0.24, B.g);
  float c = big * mix(small, 1.0, 0.35 * q) * smoothstep(0.22, 0.5, q + (B.b - 0.5) * 0.25);
  return vec2(c, c * (0.18 + 0.30 * min(A.r, 0.9) + 0.62 * A.b + 0.16 * B.b));
}
/** Threads: thin where two fields cross, so foam reads as a net and not as cloud. */
float wl(vec2 p, float w) { vec2 q = p + 1.4 * vec2(wf(p * 0.7), wf(p * 0.7 + 31.0)); return 1.0 - smoothstep(0.0, w, abs(wf(q) - 0.48)); }
float waterH(vec2 p) { return wf(p * vec2(1.5, 0.30)) * 0.55 + wf(p * vec2(4.6, 0.9) + 11.0) * 0.17 + wf(p * vec2(9.0, 5.0)) * 0.03; }
float foamQ(vec2 p, float k) { return k * 1.05 + (wf(p * vec2(0.9, 0.35)) - 0.5) * 1.1 + (wf(p * vec2(3.1, 1.3) + 5.0) - 0.5) * 0.7 - 0.12; }`;

/** Five octaves of noise, 16 units to the tile. A texture, so far water settles instead of shimmering. */
function flow(r) {
  const n = 512, out = new Float32Array(n * n), data = new Uint16Array(n * n * 4);
  for (let o = 0, cells = 16, a = 0.5; o < 5; o++, cells *= 2, a /= 2) {
    const g = Float32Array.from({ length: cells * cells }, r), w = n / cells;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const X = x / w, Y = y / w, x0 = X | 0, y0 = Y | 0, f = (t) => t * t * t * (t * (t * 6 - 15) + 10), u = f(X - x0), v = f(Y - y0), x1 = (x0 + 1) % cells, y1 = (y0 + 1) % cells;
      const p = g[y0 * cells + x0], q = g[y1 * cells + x0]; out[y * n + x] += a * ((p + (g[y0 * cells + x1] - p) * u) * (1 - v) + (q + (g[y1 * cells + x1] - q) * u) * v);
    }
  }
  for (let k = 0; k < out.length; k++) { data[k * 4] = DataUtils.toHalfFloat(out[k]); data[k * 4 + 3] = 15360; }
  const t = new DataTexture(data, n, n, RGBAFormat, HalfFloatType); t.wrapS = t.wrapT = RepeatWrapping; t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t;
}

/** Holes and bubbles, tiling. r, g: distance to the nearest hole, 0.5 at its rim, large and small holes; b: heaped bubbles. */
function holes(r) {
  const n = 512, big = new Float32Array(n * n).fill(1), small = new Float32Array(n * n).fill(1), froth = new Float32Array(n * n), data = new Uint8Array(n * n * 4);
  const stamp = (R, reach, fn) => { const cx = r() * n, cy = r() * n, m = Math.ceil(R * reach), sq = 0.75 + 0.5 * r(); for (let y = -m; y <= m; y++) for (let x = -m; x <= m; x++) { const d = Math.hypot(x * sq, y / sq) / R; if (d < reach) fn(((Math.round(cy) + y) & (n - 1)) * n + ((Math.round(cx) + x) & (n - 1)), d); } };
  for (let i = 0; i < 150; i++) stamp(n * (0.014 + 0.075 * r() ** 2.2), 2, (k, d) => { big[k] = Math.min(big[k], d / 2); });
  for (let i = 0; i < 900; i++) stamp(n * (0.005 + 0.020 * r() ** 2.4), 2, (k, d) => { small[k] = Math.min(small[k], d / 2); });
  for (let i = 0; i < 5200; i++) { const R = 2 + 7 * r() ** 3, top = 0.35 + 0.65 * r(); stamp(R, 1, (k, d) => { froth[k] = Math.max(froth[k], top * Math.sqrt(1 - d * d)); }); }
  for (let k = 0; k < n * n; k++) { data[k * 4] = big[k] * 255; data[k * 4 + 1] = small[k] * 255; data[k * 4 + 2] = froth[k] * 255; data[k * 4 + 3] = 255; }
  return mip(new DataTexture(data, n, n, RGBAFormat), RepeatWrapping);
}
const mip = (t, wrap) => { t.wrapS = t.wrapT = wrap; t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t; };

const TILE = 256, COLS = 4;
/** Thrown water as a fast shutter sees it: eight pictures of drops, strings and froth. rg: normal, b: how deep inside the heap, a: cover. Top row heaped, bottom row flung apart. */
function* splashes(r) {
  const W = TILE * COLS, H = TILE * 2, data = new Uint8Array(W * H * 4), z = new Float32Array(TILE * TILE), g = () => (r() + r() + r() - 1.5) / 1.5;
  for (let t = 0; t < COLS * 2; t++) {
    const X = (t % COLS) * TILE, Y = Math.floor(t / COLS) * TILE, loose = t >= COLS; z.fill(0);
    for (let k = 0; k < TILE * TILE; k++) { const o = ((Y + Math.floor(k / TILE)) * W + X + (k % TILE)) * 4; data[o] = data[o + 1] = 128; data[o + 2] = 200; }
    const drop = (cx, cy, R, high, lx = 1, ly = 1) => {
      const m = Math.ceil(R * Math.max(lx, ly) + 1), e = Math.hypot(cx - 128, cy - 128) / 124; if (e > 1) return;
      for (let y = Math.max(0, Math.floor(cy - m)); y <= Math.min(255, cy + m); y++) for (let x = Math.max(0, Math.floor(cx - m)); x <= Math.min(255, cx + m); x++) {
        const u = (x - cx) / (R * lx), v = (y - cy) / (R * ly), d = Math.hypot(u, v), cover = Math.min(1, Math.max(0, (1 - d) * R + 0.5)); if (cover <= 0) continue;
        const o = ((Y + y) * W + X + x) * 4, h = high + R * 0.02 * Math.sqrt(Math.max(0, 1 - d * d)), i = y * TILE + x, a = Math.max(data[o + 3], cover * 255 * Math.min(1, (1 - e) * 5)); data[o + 3] = a;
        if (h > z[i] && cover > 0.4) { z[i] = h; data[o] = 128 + 120 * Math.max(-1, Math.min(1, u)); data[o + 1] = 128 + 120 * Math.max(-1, Math.min(1, v)); data[o + 2] = 255 * Math.min(1, 0.45 + 0.55 * high); }
      }
    };
    yield;
    const lumps = Array.from({ length: loose ? 5 : 9 }, () => [128 + g() * (loose ? 90 : 62), 128 + g() * (loose ? 95 : 66), 18 + 34 * r()]);
    for (let i = 0; i < (loose ? 420 : 2300); i++) { // froth: heaps of small bubbles, the high ones last
      const q = lumps[Math.floor(r() * lumps.length)], a = r() * 6.283, d = Math.sqrt(r()) * (loose ? 1.5 : 1.05) + (r() < 0.2 ? r() * 0.8 : 0), high = Math.max(0, 1 - d * 0.75) * (0.5 + 0.5 * r());
      drop(q[0] + Math.cos(a) * d * q[2], q[1] + Math.sin(a) * d * q[2] * 1.25, 1.1 + (loose ? 2.6 : 4.6) * r() ** 2.4, high);
    }
    for (let i = 0; i < (loose ? 13 : 9); i++) { // strings: thrown threads that bead and break
      const q = lumps[i % lumps.length]; let x = q[0] + g() * q[2], y = q[1], dx = g() * 0.7, R = 1.4 + 2.2 * r(); const l = 30 + 90 * r();
      for (let s = 0; s < l; s += 1.2) { const b = s / l; x += dx; y += 1.2; dx += g() * 0.06; if (b > 0.55 && Math.sin(s * 0.5) < b * 1.6 - 1) continue; drop(x, y, Math.max(0.8, R * (1 - 0.6 * b) * (1 + 0.45 * Math.sin(s * 0.5))), 0.5 + 0.3 * r()); }
    }
    for (let i = 0; i < (loose ? 260 : 130); i++) { const a = r() * 6.283, d = (loose ? 118 : 116) * Math.sqrt(r()), R = 0.7 + 2.7 * r() ** 4; drop(128 + Math.cos(a) * d, 128 + Math.sin(a) * d, R, 0.6 + 0.4 * r(), 1, 1 + 0.6 * r()); }
  }
  return mip(new DataTexture(data, W, H, RGBAFormat), ClampToEdgeWrapping);
}

/** Froth and spray: cards that face the camera, long side along the throw. */
function spray(map) {
  const m = new MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0, transparent: true, depthWrite: false, side: DoubleSide, forceSinglePass: true });
  m.onBeforeCompile = (s) => {
    s.uniforms.tSplash = { value: map };
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      attribute vec3 iAt, iDir, iOut; attribute vec4 iLook; varying vec2 vS; varying vec3 vAxis, vOut; varying vec3 vThin;`)
      .replace('#include <project_vertex>', `
        vec4 mvPosition = modelViewMatrix * vec4(iAt, 1.0); vec3 dv = normalize(normalMatrix * iDir); vOut = normalize(normalMatrix * iOut);
        float len = length(dv.xy); vec2 ax = normalize(dv.xy + vec2(1e-3, 0.0)), si = vec2(ax.y, -ax.x) * (fract(iLook.y * 7.31) < 0.5 ? 1.0 : -1.0); vAxis = vec3(ax, 0.0);
        mvPosition.xy += (si * position.x + ax * position.y * mix(1.0, iLook.z, len)) * iLook.x;
        mvPosition.z += iLook.x * 0.35; // stands a little proud of the water it lies on
        float tile = floor(iLook.y); vS = (vec2(mod(tile, 4.0), floor(tile / 4.0)) + clamp(position.xy + 0.5, 0.004, 0.996)) / vec2(4.0, 2.0);
        vThin = vec3(iLook.w * smoothstep(0.8, 2.2, -mvPosition.z), si.x * ax.y - si.y * ax.x, length(iOut));
        gl_Position = projectionMatrix * mvPosition;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D tSplash; varying vec2 vS; varying vec3 vAxis, vOut; varying vec3 vThin;')
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nvec4 sp = texture2D(tSplash, vS); sp.a *= vThin.x; if (sp.a < 0.012) discard;')
      .replace('#include <opaque_fragment>', `
        vec2 e = sp.xy * 2.0 - 1.0; vec3 side = vec3(vAxis.y, -vAxis.x, 0.0) * vThin.y, ball = side * e.x + vAxis * e.y; ball.z = sqrt(max(0.0, 1.0 - dot(ball.xy, ball.xy)));
        vec3 N = normalize(ball * 0.8 + normalize(vOut)), V = geometryViewDir, sunC = vec3(0.0), sunD = vec3(0.0, 1.0, 0.0);
        #if NUM_DIR_LIGHTS > 0
          sunC = directionalLights[0].color / PI; sunD = directionalLights[0].direction;
        #endif
        // Air and water in equal parts scatter nearly everything: white, bright towards the sun, and never black in the shade.
        float glow = pow(max(dot(-V, sunD), 0.0), 4.0), lit = max(dot(N, sunD) * 0.7 + 0.3, 0.0);
        float open_ = vThin.z * mix(0.55, 1.0, sp.b); vec3 sky = getIBLIrradiance(N) / PI, c = (sky * mix(vec3(0.40, 0.52, 0.54), vec3(1.04), open_) + sunC * (lit * 0.85 * open_ * open_ + 0.05 + 0.9 * glow * (1.15 - 0.6 * sp.a))) * vec3(0.93, 0.945, 0.95);
        c += sunC * 2.2 * pow(max(dot(normalize(ball), normalize(V + sunD)), 0.0), 60.0);
        outgoingLight = c; diffuseColor.a = sp.a;
        #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'stage-spray';
  return m;
}

/** A drop shows the world behind it, small and upside down. */
function drops() {
  const m = new MeshStandardMaterial({ color: 0xffffff, roughness: 0.03, metalness: 0 });
  m.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', `
      vec3 N = normal, V = geometryViewDir, sunC = vec3(0.0), sunD = vec3(0.0, 1.0, 0.0);
      #if NUM_DIR_LIGHTS > 0
        sunC = directionalLights[0].color / PI; sunD = directionalLights[0].direction;
      #endif
      float nv = clamp(dot(N, V), 0.0, 1.0), F = 0.02 + 0.98 * pow(1.0 - nv, 5.0); vec3 T = normalize(-V - N * nv * 1.25);
      outgoingLight = mix(getIBLRadiance(-T, -T, 0.12) * vec3(0.90, 0.97, 0.96), getIBLRadiance(V, N, 0.05), F) + sunC * (pow(max(dot(T, sunD), 0.0), 24.0) * 2.0 + pow(max(dot(N, normalize(V + sunD)), 0.0), 300.0) * 8.0);
      #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'stage-drops';
  return m;
}

function water(noiseMap, foamMap) {
  const m = new MeshStandardMaterial({ color: 0xffffff, roughness: 0.06, metalness: 0, side: DoubleSide });
  m.onBeforeCompile = (s) => {
    s.uniforms.tFlow = { value: noiseMap }; s.uniforms.tFoam = { value: foamMap };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 kind; varying vec2 vW; varying vec3 vK;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = uv; vK = kind;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${NOISE}`)
      // Edges tear into threads and holes instead of fading.
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
        float wTear = wf(vW * vec2(1.9, 0.75) + 3.0) * 0.44 + wf(vW * vec2(6.5, 3.4)) * 0.24 + (0.9 - texture2D(tFoam, vW * vec2(0.62, 0.40)).b) * 0.40; if (vK.z < wTear * 1.25 - 0.12) discard;`)
      .replace('#include <normal_fragment_maps>', `
        { vec3 px = dFdx(vViewPosition), py = dFdy(vViewPosition); float e = max(length(fwidth(vW)), 0.02), fq = foamQ(vW, vK.x), h0 = waterH(vW), hu = (waterH(vW + vec2(e, 0.0)) - h0) / e, hv = (waterH(vW + vec2(0.0, e)) - h0) / e;
          // Foam stands up from the water; its relief is finer than the swell's.
          float g = clamp(e, 0.006, 0.05), l0 = lace(vW, fq).y; hu = mix(hu, hu * 0.4, l0) + (lace(vW + vec2(g, 0.0), fq).y - l0) / g * 0.06; hv = mix(hv, hv * 0.4, l0) + (lace(vW + vec2(0.0, g), fq).y - l0) / g * 0.06;
          vec2 dx = dFdx(vW), dy = dFdy(vW); float det = dx.x * dy.y - dx.y * dy.x; det = abs(det) < 1e-9 ? 1e-9 : det;
          vec3 T = normalize(-(px * dy.y - py * dx.y) / det), B = normalize(-(py * dx.x - px * dy.x) / det);
          normal = normalize(normal - (T * hu * 0.55 + B * hv * 0.8) * smoothstep(0.7, 0.05, e)); }`)
      .replace('#include <opaque_fragment>', `
        vec3 N = normal, V = geometryViewDir, sunC = vec3(0.0), sunD = vec3(0.0, 1.0, 0.0);
        #if NUM_DIR_LIGHTS > 0
          sunC = directionalLights[0].color / PI; sunD = directionalLights[0].direction;
        #endif
        float a = wf(vW * vec2(0.5, 0.16)), b = wf(vW * vec2(2.6, 0.8)), f = wf(vW * vec2(9.0, 5.0)), d = wf(vW * vec2(38.0, 22.0)), q = vK.x + (a - 0.5) * 0.7;
        vec2 lc = lace(vW, foamQ(vW, vK.x));
        float edge = 1.0 - smoothstep(0.0, 0.20, vK.z - (wTear * 1.25 - 0.12));
        // Foam: a net of threads that closes into a mat where the water is torn most, with the holes still showing.
        float net = max(wl(vW * vec2(1.5, 1.0), 0.05 + 0.10 * max(q, 0.0)), max(wl(vW * vec2(3.9, 2.9) + 5.0, 0.07 + 0.08 * max(q, 0.0)) * 0.9, wl(vW * vec2(10.0, 8.0), 0.10) * 0.7));
        float thread = net * smoothstep(0.12, 0.62, q + (f - 0.5) * 0.5) * (0.5 + 0.7 * d) * (1.0 - smoothstep(0.45, 0.8, vK.x)), foam = clamp(max(thread, lc.x) + edge * (0.35 + 0.65 * lc.y), 0.0, 1.0);
        float nv = clamp(dot(N, V), 0.0, 1.0), F = 0.02 + 0.98 * pow(1.0 - nv, 5.0);
        vec3 sky = getIBLRadiance(V, N, 0.05), up = getIBLIrradiance(normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz)) / PI, behind = getIBLIrradiance(-V) / PI;
        // Light comes through where the sheet is thin, and only green gets far.
        float depth = vK.y * (0.75 + 0.5 * a) / max(nv, 0.35), glow = pow(max(dot(-V, sunD), 0.0), 3.0);
        vec3 through = exp(-vec3(1.10, 0.34, 0.42) * depth * 5.5) * (behind * 0.9 + up * 0.25 + sunC * (0.10 + 0.8 * glow));
        vec3 c = up * vec3(0.012, 0.034, 0.036) * (0.6 + 0.8 * b) + through * vec3(0.62, 0.40, 0.39);
        c = mix(c, sky, F) + sunC * PI * pow(max(dot(N, normalize(V + sunD)), 0.0), 900.0) * 3.0;
        // Froth is bubbles: light goes in, wanders and comes out on every side. Only the pits between the heaps are dim, and those are sea-coloured.
        float heap = smoothstep(0.25, 0.85, lc.y); vec3 white = vec3(0.93, 0.945, 0.95) * ((getIBLIrradiance(N) / PI * 0.8 + up * 0.25 + behind * 0.12) * mix(vec3(0.50, 0.63, 0.64), vec3(1.05), heap) + sunC * (max(dot(N, sunD) * 0.75 + 0.25, 0.0) * 0.7 * mix(0.55, 1.0, heap) + 0.08 + 0.55 * glow * (1.2 - heap * 0.6)));
        outgoingLight = mix(c, white, foam * mix(0.72, 1.0, heap)); diffuseColor.a = 1.0;
        #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'stage-wave';
  return m;
}

/** Returns { root, dispose }. detail 0.4..1.25 like the rest of the stage. A generator: 0.2 s of work in slices of 50 ms at most, so a stage can be built behind a story card. */
export function* buildWave(def, detail = 1) {
  const root = new Group(), r = dice(41), nu = Math.round(190 * Math.min(1, detail)), nv = Math.round(130 * Math.min(1, detail));
  const curve = new CatmullRomCurve3(def.path.map((p) => new Vector3(...p))), L = curve.getLength(), pt = new Vector3(), tan = new Vector3(), mid = curve.getPointAt(0.5);
  const line = (P) => { const c = new CatmullRomCurve3(P.map(([z, y]) => new Vector3(z, y, 0))); return Array.from({ length: nv + 1 }, (_, j) => c.getPoint(j / nv)); }, A = line(RISE), B = line(CURL);
  const wob = Array.from({ length: 22 }, () => [r() * 6.28, r() * 6.28, r()]), noise = (x, y) => { let s = 0; wob.forEach((w, i) => { s += Math.sin(x * (0.2 + i * 0.16) + w[0] + y * (w[2] - 0.5) * 1.5) * Math.sin(y * (0.3 + i * 0.12) + w[1]) / (1 + i * 0.5); }); return s; };
  /** How far the wave has come at t: it breaks first at the near end and is still climbing at the far one. */
  const grown = (t) => ss(0, 0.2, t) * (1 - ss(0.5, 1, t)) * (1 + 0.05 * Math.sin(t * 19));
  /** Point of the sheet, in stage space. o: {towards, up} */
  const place = (t, z, y, out) => { curve.getPointAt(Math.min(1, Math.max(0, t)), pt); curve.getTangentAt(Math.min(1, Math.max(0, t)), tan); const l = Math.hypot(tan.x, tan.z); return out.set(pt.x - (tan.z / l) * z, pt.y + y, pt.z + (tan.x / l) * z); };
  const section = (t, j, x) => { const k = grown(t), v = j / nv, tip = Math.exp(-(((v - LIP) / 0.07) ** 2)), kk = Math.max(0, k - tip * 0.05 * (1 + Math.sin(x * 1.3 + 1.4 * Math.sin(x * 0.7))) - tip * 0.018 * Math.sin(x * 5.3 + 2 * Math.sin(x * 1.7))); return [A[j].x + (B[j].x - A[j].x) * kk, A[j].y + (B[j].y - A[j].y) * kk, tip, k]; };
  const p = [], u = [], a = [], q = [], V = new Vector3();
  for (let i = 0; i <= nu; i++) {
    if (i % 32 === 31) yield;
    const t = i / nu, x = t * L; let run = 0, pz = null, py = 0;
    for (let j = 0; j <= nv; j++) {
      const v = j / nv, [z, y, tip, k] = section(t, j, x), n = noise(x, v * 22), thin = Math.exp(-(((v - LIP) / 0.17) ** 2));
      if (pz !== null) run += Math.hypot(z - pz, y - py); pz = z; py = y;
      const inside = v > LIP ? 0.45 : 1; // the hollow face is drawn tight, the back is lumpy
      place(t, z + n * 0.17 * inside, y + n * 0.10 * inside - tip * 0.05 * (1 + Math.sin(x * 3.7 + Math.sin(x * 2.1))), V); p.push(V.x - mid.x, V.y - mid.y, V.z - mid.z);
      u.push(x, v < LIP ? run : run + 40);
      const foam = tip * (0.45 + 0.75 * k) + 0.55 * ss(0.30, 0.46, v) * (1 - ss(LIP, 0.6, v)) * k + 0.30 * (1 - ss(0.1, 0.35, v)) + 0.42 * ss(0.8, 0.95, v) + 0.6 * (1 - ss(0.03, 0.16, t)) + 0.35 * ss(0.8, 1, t);
      const thick = 0.04 + 0.96 * (1 - thin * (0.45 + 0.55 * k));
      const whole = Math.min(ss(-0.02, 0.17, v), ss(0, 0.13, 1 - v), ss(0, 0.11, t), ss(0, 0.16, 1 - t)) * (1 - (0.25 + 0.55 * k) * Math.exp(-(((v - LIP) / (v < LIP ? 0.06 : 0.05)) ** 2))) - (j === Math.round(LIP * nv) ? 0.5 : 0);
      a.push(Math.min(1, foam), thick, whole);
    }
  }
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const s = i * (nv + 1) + j, e = s + nv + 1; q.push(s, e, s + 1, e, e + 1, s + 1); }
  const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(p, 3)); g.setAttribute('uv', new Float32BufferAttribute(u, 2)); g.setAttribute('kind', new Float32BufferAttribute(a, 3)); g.setIndex(q); g.computeVertexNormals();
  yield; const map = flow(r); yield; const foam = holes(r); yield; const mat = water(map, foam), sheet = new Mesh(g, mat); sheet.name = 'wave'; sheet.position.copy(mid); sheet.receiveShadow = false; root.add(sheet);

  // What came off it. Froth heaped on the crest and hanging from the lip, spray leaving both, white water where the foot tore from the sea.
  const g3 = () => (r() + r() + r() - 1.5) * 0.8, D = new Vector3(), O = new Vector3(), few = Math.min(1, detail), J = Math.round(LIP * nv);
  const across = (t, z, y, out) => { curve.getTangentAt(Math.min(1, Math.max(0, t)), tan); const l = Math.hypot(tan.x, tan.z); return out.set(-(tan.z / l) * z, y, (tan.x / l) * z).normalize(); };
  /** Which way the sheet faces at row j, as [towards, up], away from the water. */
  const facing = (t, j, x) => { const a = section(t, Math.max(0, j - 2), x), b = section(t, Math.min(nv, j + 2), x), l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; };
  const at = [], dir = [], out = [], look = [], card = (t, z, y, d, o, size, tile, long, a, shade = 1) => {
    if (z > 0.1) { const lip = section(t, J, t * L)[1], low = z > 2.4 ? Math.max(2.6, Math.min(3.7, lip - 0.25)) : Math.min(3.7, lip - 0.35); if (y - size * 0.6 < low) return; } // the road, and the view along it, stay clear
    place(t, z, y, V); at.push(V.x - mid.x, V.y - mid.y, V.z - mid.z); across(t, d[0], d[1], D); dir.push(D.x, D.y, D.z); across(t, o[0], o[1], O).multiplyScalar(Math.min(1, Math.max(0.15, shade * (0.85 + 0.3 * r())))); out.push(O.x, O.y, O.z); look.push(size, tile + 0.98 * r(), long, a); };
  const big = 1 / Math.sqrt(0.35 + 0.65 * few), heaped = () => Math.floor(r() * COLS), flung = () => COLS + Math.floor(r() * COLS), along = () => 0.05 + 0.82 * r();
  const many = (n, fn) => { for (let i = Math.round(n * few); i > 0; i--) fn(); };
  // Foam comes in heaps with open water between: how much of it there is at x metres along and v up the sheet, about -1..1.5.
  const heap = (x, v) => 0.62 * noise(x * 1.25, v * 26) + 0.45 * noise(x * 3.1 + 9, v * 60);
  yield; many(3000, () => { // the lip: a torn curtain, dark behind and bright in front
    const t = 0.03 + 0.93 * r(), x = t * L, k = grown(t), [z, y] = section(t, J, x), h = heap(x, 0.5), near = r(), fall = r() ** 1.6; if (r() > 0.4 + k || h + r() * 2.2 < 0.1) return;
    card(t, z - 0.16 + near * 0.34 + fall * 0.12, y + 0.34 - fall * (0.5 + 0.32 * Math.max(0, h)) + g3() * 0.1, [0.35, -1], [0.7, 0.15], (0.13 + 0.34 * r() ** 2.2) * (1 - 0.35 * fall) * big, r() < 0.75 - fall * 0.5 ? heaped() : flung(), 1.2 + 0.6 * r(), 0.95, 0.25 + 0.6 * near + 0.25 * h - 0.25 * fall);
  });
  yield; many(4200, () => { // heaps on the crest and down its front, in streaks with the flow
    const t = 0.03 + 0.93 * r(), x = t * L, k = grown(t), v = 0.27 + 0.225 * r() ** 0.7, h = heap(x, v) + 0.55 * k + 2.8 * (v - 0.42) + 0.75 * (1 - ss(0.12, 0.34, t)); if (h < 0.42 + 0.35 * r()) return;
    const j = Math.round(v * nv), [z, y] = section(t, j, x), f = facing(t, j, x), e = Math.min(1, (h - 0.42) * 1.3), s = (0.05 + 0.13 * e + 0.32 * e * r() ** 3) * big, up = r() * 0.16 * e;
    card(t, z + f[0] * up, y + f[1] * up, [f[1], -f[0]], f, s, e < 0.35 ? flung() : heaped(), 1.5 + 1.1 * r(), 0.5 + 0.45 * e, 0.4 + 0.3 * e + up * 2.4);
  });
  yield; many(800, () => { const t = along(), x = t * L, k = grown(t), b = r() ** 1.5, [z, y] = section(t, J, x); if (r() < k + 0.1 && heap(x, 0.5) + r() > 0.3) card(t, z + 0.1 + b * 1.5 * k + g3() * 0.2, y - 0.1 - b * 1.1 + g3() * 0.25, [0.7, -0.6 - b], [0.4, 0.4], (0.2 + 0.4 * r()) * big, flung(), 1.3 + 0.6 * r(), 0.95 - 0.55 * b, 0.9); });
  many(620, () => { // spindrift: torn off backwards in gusts
    const t = along(), x = t * L, k = grown(t), b = r() ** 2, j = Math.round((0.42 + 0.07 * r()) * nv), [z, y] = section(t, j, x), gust = heap(x * 0.6, 0.4); if (r() > k + 0.1 || gust < 0.2) return;
    card(t, z - b * 3 * gust + g3() * 0.35, y + 0.12 + b * 1.4 * gust + Math.abs(g3()) * 0.3, [-1, 0.35 + g3() * 0.5], [-0.2, 1], (0.2 + 0.7 * r() ** 2) * big, flung(), 1.2 + 0.7 * r(), 0.8 - 0.6 * b, 0.95);
  });
  yield; many(1100, () => { const t = 0.02 + 0.96 * r(), x = t * L, b = r() ** 1.6, back = r() < 0.65, h = heap(x, 0.02), [z, y] = section(t, Math.round((back ? 0.05 + 0.05 * r() : 0.93 + 0.03 * r()) * nv), x); if (h + r() < 0.15) return; card(t, z + g3() * 0.2 + (back ? 0.5 * b : -0.1), y - b * 2 + g3() * 0.4, [0.1 + g3() * 0.4, 1], [back ? -0.8 : 0.6, 0.4], (0.2 + 0.45 * r()) * big, b < 0.35 ? heaped() : flung(), 1.2 + 0.7 * r(), 0.95 - 0.5 * b, 0.45 + 0.6 * b + 0.2 * h); });
  many(1500, () => { // both ends, where the sheet runs out into white water
    const first = r() < 0.6, a = r() ** 1.3, t = first ? 0.004 + 0.13 * a : 0.996 - 0.17 * a, x = t * L, v = r(), h = heap(x, v), j = Math.round(v * nv), [z, y] = section(t, j, x), f = facing(t, j, x); if (h + 0.9 * (1 - a) < 0.2) return;
    const up = 0.02 + r() * 0.18; card(t, z + f[0] * up, y + f[1] * up + g3() * 0.1, [-0.3 + g3(), 1], f, (0.14 + 0.36 * r() ** 2) * big, r() < 0.75 ? heaped() : flung(), 1.2 + 0.5 * r(), 0.95 - 0.4 * a, 0.35 + up * 2.6 + 0.2 * h);
  });
  const cards = new InstancedBufferGeometry(); cards.setAttribute('position', new Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3)); cards.setAttribute('normal', new Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3)); cards.setIndex([0, 1, 2, 0, 2, 3]);
  for (const [n, list, w] of [['iAt', at, 3], ['iDir', dir, 3], ['iOut', out, 3], ['iLook', look, 4]]) cards.setAttribute(n, new InstancedBufferAttribute(new Float32Array(list), w));
  cards.instanceCount = look.length / 4; cards.boundingSphere = new Sphere(new Vector3(0, 0, 0), L * 0.5 + 9);
  const splash = yield* splashes(r), fine = spray(splash), mist = new Mesh(cards, fine); mist.name = 'froth'; mist.position.copy(mid); root.add(mist);

  const bead = new IcosahedronGeometry(1, 2), clear = drops(), M = new Matrix4(), Q = new Quaternion(), S = new Vector3(), Y = new Vector3(0, 1, 0);
  const throwOff = (n, geo, m, size) => {
    const I = new InstancedMesh(geo, m, n); I.name = 'spray'; I.position.copy(mid);
    for (let i = 0; i < n; i++) {
      const way = r(), t = 0.06 + 0.78 * r(), x = t * L, k = grown(t); let z, y, b = r() ** 1.7;
      if (way < 0.55) { const [lz, ly] = section(t, J, x); z = lz + 0.05 + b * 1.9 * k + g3() * 0.25; y = ly - 0.1 - b * 1.1 + g3() * 0.35; across(t, 0.8, -0.5 - b, D); }
      else if (way < 0.85) { const j = Math.round((0.3 + 0.16 * r()) * nv), [lz, ly] = section(t, j, x); z = lz - b * 3.4 + g3() * 0.3; y = ly + 0.15 + b * 1.5 + g3() * 0.3; across(t, -0.7, 0.6, D); }
      else { z = -4.4 + 3.4 * r() + g3() * 0.4; y = -5.6 - b * 3 + g3(); across(t, 0.1, 1, D); }
      if (z > 0.1 && y < 3.7) { i--; continue; } // nothing at the height of the camera
      place(t, z, y, V).sub(mid); const s = size * (0.4 + 1.3 * r() ** 6) * (1 - 0.45 * b), long = 1 + 0.5 * r() ** 2;
      Q.setFromUnitVectors(Y, D); S.set(s, s * long, s); I.setMatrixAt(i, M.compose(V, Q, S));
    }
    I.computeBoundingSphere(); root.add(I); return I;
  };
  yield; const sets = [throwOff(Math.round(2200 * few), bead, clear, 0.0095)];
  return { root, dispose() { for (const o of [g, mat, map, foam, cards, splash, fine, bead, clear, ...sets]) o.dispose(); root.removeFromParent(); } };
}
