// What the shots of the calm share.
import * as THREE from 'three';
/** The mist of the coast is worked out for an eye seventy metres up. Seen from close to the water its lookup races along the ray wherever the
 *  ground stands as high as the lens, and draws ruled lines. This holds it still. Call in setup(), once per page. */
export function calmMist(F, least = 16) {
  const w = F.world, r = F.renderer, fix = (o) => { const m = o.material; if (!m?.fragmentShader || m.userData.calm) return; m.userData.calm = true; const s = m.fragmentShader.replace('L / max(abs(dh), 1.0)', `L / max(abs(dh), ${least.toFixed(1)})`); if (s !== m.fragmentShader) { m.fragmentShader = s; m.needsUpdate = true; } };
  w.root.children.forEach(fix); mirrored(F, fix); void r;
}
/** Runs f on everything the sea mirrors, as soon as the mirror is drawn (its scene is private to the world). */
export function mirrored(F, f) {
  const w = F.world, r = F.renderer; F.onMirror ??= [];
  if (!F.onMirror.length) { const draw = r.render.bind(r); r.render = (s, c) => { if (F.onMirror.length && r.getRenderTarget() === w.mirror) { F.mirrorScene = s; for (const g of F.onMirror.splice(0)) s.children.forEach(g); r.render = draw; } draw(s, c); }; }
  F.onMirror.push(f);
}
/** Hides all of the coast but the parts named, and their reflections. Names: point neck stacks arch cliff needle skerry sallow lamp halo beam wreck0..3 rubble planks pier wave spray gulls far sea */
export function onlyCoast(F, names) { const keep = new Set(names), f = (o) => { if (!keep.has(o.name)) o.visible = false; }; F.world.root.children.forEach(f); mirrored(F, f); }

// ---------------------------------------------------------------- tools
const V = THREE.Vector3, D = Math.PI / 180, TAU = Math.PI * 2, lerp = (a, b, k) => a + (b - a) * k, clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), ss = (a, b, x) => { const k = clamp((x - a) / (b - a)); return k * k * (3 - 2 * k); };
export const dice = (a) => { const f = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; f.in = (p, q) => p + (q - p) * f(); f.g = () => (f() + f() + f() - 1.5) / 1.5; return f; };
const h3 = (x, y, z) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); };
/** Value noise, -1..1. */
export function vn(x, y, z = 0) { const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), a = x - i, b = y - j, c = z - k, u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b), w = c * c * (3 - 2 * c), q = (d) => lerp(lerp(h3(i, j, k + d), h3(i + 1, j, k + d), u), lerp(h3(i, j + 1, k + d), h3(i + 1, j + 1, k + d), u), v); return lerp(q(0), q(1), w) * 2 - 1; }
const grid = (nu, nv, f, uv) => { const p = [], t = [], I = []; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const q = f(i / nu, j / nv), w = uv(i / nu, j / nv); p.push(...q); t.push(...w); if (i < nu && j < nv) { const a = j * (nu + 1) + i; I.push(a, a + 1, a + nu + 1, a + 1, a + nu + 2, a + nu + 1); } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(t, 2)); g.setIndex(I); g.computeVertexNormals(); return g; };
export const rope = (pts, r, seg = 60, ring = 8) => { const c = new THREE.CatmullRomCurve3(pts.map((p) => new V(...p))), g = new THREE.TubeGeometry(c, seg, r, ring), L = c.getLength(), u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * L, u.getY(i) * Math.max(0.03, Math.round(TAU * r / 0.03) * 0.03)); return g; };
// ---------------------------------------------------------------- cloth
/** Washed cotton and linen. Thin: what lies behind it and the sun on its back shine through. */
function linen(map, { color = '#ffffff', thin = 0.5, weave = 1 } = {}) {
  const m = new THREE.MeshStandardMaterial({ map, color, roughness: 0.92, side: THREE.DoubleSide });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vO;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvO = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vO; float lh(vec3 p) { p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
      float ln(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(mix(lh(i), lh(i + vec3(1,0,0)), f.x), mix(lh(i + vec3(0,1,0)), lh(i + vec3(1,1,0)), f.x), f.y), mix(mix(lh(i + vec3(0,0,1)), lh(i + vec3(1,0,1)), f.x), mix(lh(i + vec3(0,1,1)), lh(i + vec3(1,1,1)), f.x), f.y), f.z); }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      { vec3 p = vO * vec3(9., 14., 26.); float r = ln(p) * .0065 + ln(p * 2.7 + 5.) * .0026 + ln(vO * 170.) * .0006 * ${weave.toFixed(1)}; vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition), r1 = cross(py, normal), r2 = cross(normal, px); float det = dot(px, r1) * faceDirection; vec2 dh = vec2(dFdx(r), dFdy(r)) * (1. - smoothstep(.004, .014, length(fwidth(vO)))); normal = normalize(abs(det) * normal - sign(det) * (dh.x * r1 + dh.y * r2)); }`)
      .replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb *= .90 + .16 * ln(vO * vec3(3., 3., 5.));')
      .replace('#include <opaque_fragment>', `
      #if NUM_DIR_LIGHTS > 0
        float bk = saturate(-dot(normal, directionalLights[0].direction)); outgoingLight += diffuseColor.rgb * diffuseColor.rgb * directionalLights[0].color / PI * (bk + .35 * pow(saturate(-dot(normalize(vViewPosition), directionalLights[0].direction)), 9.)) * ${thin.toFixed(2)} * vec3(1., .97, .91);
      #endif
      outgoingLight += diffuseColor.rgb * diffuseColor.rgb * getIBLIrradiance(-normal) / PI * .45;
      #include <opaque_fragment>`);
  }; m.customProgramCacheKey = () => `film-linen-${thin}-${weave}`; return m;
}
/** A sheet or towel, w along the line and h out from it. stripe: [colour, metres between, metres wide]; hems and a mended patch are painted on. */
function clothMap(w, h, base, { stripes = [], along = false, hem = 0.035 } = {}) {
  const k = 700, c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k); const g = c.getContext('2d'); g.fillStyle = base; g.fillRect(0, 0, c.width, c.height);
  for (const [col, gap, wide, from = 0, to = 99] of stripes) { g.fillStyle = col; const L = along ? h : w; for (let x = from + gap / 2; x < Math.min(L, to); x += gap) along ? g.fillRect(0, (x - wide / 2) * k, c.width, wide * k) : g.fillRect((x - wide / 2) * k, 0, wide * k, c.height); }
  const r = dice(9); for (let i = 0; i < 26000 * w * h; i++) { g.fillStyle = r() > 0.5 ? 'rgba(255,255,255,.05)' : 'rgba(60,50,40,.045)'; const q = r() > 0.5; g.fillRect(r() * c.width, r() * c.height, q ? 1 : 10 + 40 * r(), q ? 10 + 40 * r() : 1); }
  g.fillStyle = 'rgba(70,62,50,.13)'; const e = hem * k; g.fillRect(0, 0, c.width, e); g.fillRect(0, c.height - e, c.width, e); g.fillRect(0, 0, e * 0.5, c.height); g.fillRect(c.width - e * 0.5, 0, e * 0.5, c.height);
  g.strokeStyle = 'rgba(60,54,46,.45)'; g.lineWidth = 1.6; g.setLineDash([5, 4]); for (const y of [e, c.height - e]) { g.beginPath(); g.moveTo(0, y); g.lineTo(c.width, y); g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 16; return t;
}
/** Cloth in a gale, really blown: a net of threads with the wind pushing on every little face of it, run for a few seconds and then stopped dead.
 *  net: { rest: [[x, z]..] metres flat on the table, tris, twin: which vertex lies on the other side of a shirt (or -1), panel: front or back of a shirt; nothing for a single sheet }
 *  pins: [[vertex, Vector3, second it lets go]..]; dir: the way the wind blows. Returns the points, where they are when the world stops. */
function blown(net, pins, dir, { seed = 1, U = 8.5, lift = 0, gust = 0.5, T = 2.4, puff = 0, stiff = 1, kg = 0.17 } = {}) {
  const { rest, tris, twin, panel } = net, n = rest.length, nt = tris.length / 3, P = new Float64Array(n * 3), Q = new Float64Array(n * 3), v = new Float64Array(n * 3), f = new Float64Array(n * 3), im = new Float64Array(n), mass = new Float64Array(n), side = new V(0, 1, 0).cross(dir).multiplyScalar(-1).normalize();
  // how it hangs at the start: flat, straight out from the line
  { const a = pins[0], b = pins[pins.length - 1], za = rest[a[0]][1], zb = rest[b[0]][1], along = b[1].clone().sub(a[1]).normalize(); if (pins.length < 2) along.copy(side); for (let i = 0; i < n; i++) { const [x, z] = rest[i], p = a[1].clone().addScaledVector(along, Math.abs(z - za) * Math.sign((z - za) * (zb - za || 1))).addScaledVector(dir, x * 0.98); P[i * 3] = p.x; P[i * 3 + 1] = p.y - x * 0.15 + (panel ? 0.012 * (net.back[i] ? -1 : 1) : 0); P[i * 3 + 2] = p.z; } }
  const E = new Map(), len = (a, b) => Math.hypot(rest[a][0] - rest[b][0], rest[a][1] - rest[b][1]), C = [];
  for (let t = 0; t < tris.length; t += 3) { const q = [tris[t], tris[t + 1], tris[t + 2]], A = Math.abs((rest[q[1]][0] - rest[q[0]][0]) * (rest[q[2]][1] - rest[q[0]][1]) - (rest[q[2]][0] - rest[q[0]][0]) * (rest[q[1]][1] - rest[q[0]][1])) / 2; for (let k = 0; k < 3; k++) { mass[q[k]] += A * kg / 3; const a = q[k], b = q[(k + 1) % 3], c = q[(k + 2) % 3], key = a < b ? a * n + b : b * n + a, was = E.get(key); if (was) { if (!panel || panel[t / 3] === was[1]) C.push(was[0], c, len(was[0], c), 2.2e-2 / stiff); } else { E.set(key, [c, panel?.[t / 3]]); C.push(a, b, len(a, b), 0); } } }
  for (let i = 0; i < n; i++) im[i] = 1 / mass[i]; const m = C.length / 4, order = Array.from({ length: m }, (_, i) => i), r = dice(seed * 77 + 5); for (let i = m - 1; i > 0; i--) { const j = (r() * (i + 1)) | 0; [order[i], order[j]] = [order[j], order[i]]; }
  const I = new Int32Array(m * 2), R = new Float64Array(m), K = new Float64Array(m); order.forEach((o, i) => { I[i * 2] = C[o * 4]; I[i * 2 + 1] = C[o * 4 + 1]; R[i] = C[o * 4 + 2]; K[i] = C[o * 4 + 3]; });
  const steps = 10, dt = 1 / 60, h = dt / steps, wx = dir.x * U, wy = lift * U, wz = dir.z * U, G1 = new Float64Array(nt), G2 = new Float64Array(nt);
  for (let s = 0, F = Math.round(T / dt); s < F; s++) {
    const t = s * dt, g = 1 + 0.25 * vn(t * 1.7, seed, 8); 
    for (let q = 0; q < nt; q++) { const a = tris[q * 3] * 3, d = P[a] * dir.x + P[a + 2] * dir.z - U * 0.8 * t, e = P[a] * side.x + P[a + 2] * side.z, y = P[a + 1]; G1[q] = gust * U * (vn(d * 1.5, e * 1.1, y * 1.1 + seed * 9) + 0.5 * vn(d * 3.7, e * 2.9, y * 2.5 + seed * 5 + 40)); G2[q] = 0.6 * gust * U * vn(d * 1.3 + 50, e * 1.3, y + seed * 7); }
    const push = () => { f.fill(0); for (let q = 0; q < tris.length; q += 3) {
      const a = tris[q] * 3, b = tris[q + 1] * 3, c = tris[q + 2] * 3;
      const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], sx = P[c] - P[a], sy = P[c + 1] - P[a + 1], sz = P[c + 2] - P[a + 2]; let nx = uy * sz - uz * sy, ny = uz * sx - ux * sz, nz = ux * sy - uy * sx; const l = Math.sqrt(nx * nx + ny * ny + nz * nz) + 1e-12, A = l / 2; nx /= l; ny /= l; nz /= l;
      const r1 = G1[q / 3], r2 = G2[q / 3];
      const qx = wx * g + side.x * r2 - (v[a] + v[b] + v[c]) / 3, qy = wy + r1 - (v[a + 1] + v[b + 1] + v[c + 1]) / 3, qz = wz * g + side.z * r2 - (v[a + 2] + v[b + 2] + v[c + 2]) / 3, vn1 = qx * nx + qy * ny + qz * nz;
      const p = 0.5 * 1.2 * A * 1.1 * Math.abs(vn1) * vn1 * (panel ? 0.6 : 1) + puff * A, k = 0.5 * 1.2 * A * 0.09 * Math.sqrt(qx * qx + qy * qy + qz * qz), X = (p * nx + k * qx) / 3, Yf = (p * ny + k * qy) / 3, Zf = (p * nz + k * qz) / 3;
      f[a] += X; f[b] += X; f[c] += X; f[a + 1] += Yf; f[b + 1] += Yf; f[c + 1] += Yf; f[a + 2] += Zf; f[b + 2] += Zf; f[c + 2] += Zf; } };
    for (let k = 0; k < steps; k++) {
      if (k % 2 === 0) push();
      for (const [i, , off = 1e9] of pins) im[i] = t < off ? 0 : 1 / mass[i];
      for (let i = 0; i < n; i++) { const j = i * 3; Q[j] = P[j]; Q[j + 1] = P[j + 1]; Q[j + 2] = P[j + 2]; if (!im[i]) continue; const a = Math.min(im[i], 1e9) * h; let ax = f[j] * a, ay = f[j + 1] * a - 9.8 * h, az = f[j + 2] * a; v[j] += ax; v[j + 1] += ay; v[j + 2] += az; const sp = Math.sqrt(v[j] * v[j] + v[j + 1] * v[j + 1] + v[j + 2] * v[j + 2]), lim = sp > 18 ? 18 / sp : 1; v[j] *= lim; v[j + 1] *= lim; v[j + 2] *= lim; P[j] += v[j] * h; P[j + 1] += v[j + 1] * h; P[j + 2] += v[j + 2] * h; }
      for (const [i, p, off = 1e9] of pins) if (t < off) { P[i * 3] = p.x; P[i * 3 + 1] = p.y; P[i * 3 + 2] = p.z; }
      for (let i = 0; i < m; i++) { const a = I[i * 2], b = I[i * 2 + 1], A = a * 3, B = b * 3, ia = im[a], ib = im[b], w = ia + ib; if (!w) continue; const x = P[B] - P[A], y = P[B + 1] - P[A + 1], z = P[B + 2] - P[A + 2], l = Math.sqrt(x * x + y * y + z * z) + 1e-12, q = (l - R[i]) / l / (w + K[i] / (h * h)); P[A] += ia * q * x; P[A + 1] += ia * q * y; P[A + 2] += ia * q * z; P[B] -= ib * q * x; P[B + 1] -= ib * q * y; P[B + 2] -= ib * q * z; }
      if (panel && k % 3 === 0) for (let i = 0; i < n; i++) { const b = twin[i]; if (b < 0 || net.back[i]) continue; const N = net.nb[i]; if (!N) continue; const [e, w1, s1, n1] = N.map((o) => o * 3), ux = P[e] - P[w1], uy = P[e + 1] - P[w1 + 1], uz = P[e + 2] - P[w1 + 2], sx = P[n1] - P[s1], sy = P[n1 + 1] - P[s1 + 1], sz = P[n1 + 2] - P[s1 + 2]; let nx = uy * sz - uz * sy, ny = uz * sx - ux * sz, nz = ux * sy - uy * sx; const l = Math.sqrt(nx * nx + ny * ny + nz * nz) + 1e-12; nx /= l; ny /= l; nz /= l; const A = i * 3, B = b * 3, d = (P[A] - P[B]) * nx + (P[A + 1] - P[B + 1]) * ny + (P[A + 2] - P[B + 2]) * nz; if (d < 0.007) { const q = (0.007 - d) * 0.3; if (im[i]) { P[A] += nx * q; P[A + 1] += ny * q; P[A + 2] += nz * q; } if (im[b]) { P[B] -= nx * q; P[B + 1] -= ny * q; P[B + 2] -= nz * q; } } }
      const damp = 0.9995 / h; for (let i = 0; i < n * 3; i++) v[i] = (P[i] - Q[i]) * damp;
    }
  }
  return P;
}
/** A sheet or towel, w along the line and h out from it, flat. */
function sheetNet(w, h, cell) {
  const nu = Math.round(w / cell), nv = Math.round(h / cell), rest = [], tris = [], at = (i, j) => j * (nu + 1) + i; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) rest.push([(j / nv) * h, (i / nu - 0.5) * w]);
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = at(i, j), b = a + 1, c = a + nu + 1, d = c + 1; (i + j) & 1 ? tris.push(a, b, c, b, d, c) : tris.push(a, b, d, a, d, c); } return { rest, tris, nu, nv, at, w, h };
}
/** The same net drawn four times as fine, along smooth curves. */
function sheetMesh({ nu, nv, at }, P, k = 4) {
  const cr = (a, b, c, d, t) => b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a))), end = (i, n) => [i < 0 ? 0 : i > n ? n : i, i < 0 ? 1 : i > n ? n - 1 : -1], g1 = (i, j, c) => P[at(i, j) * 3 + c], g2 = (i, j, c) => { const [a, b] = end(i, nu); return b < 0 ? g1(a, j, c) : 2 * g1(a, j, c) - g1(b, j, c); }, g = (i, j, c) => { const [a, b] = end(j, nv); return b < 0 ? g2(i, a, c) : 2 * g2(i, a, c) - g2(i, b, c); };
  return grid(nu * k, nv * k, (a, b) => { const x = a * nu, y = b * nv, i = Math.min(nu - 1, Math.floor(x + 1e-6)), j = Math.min(nv - 1, Math.floor(y + 1e-6)), t = x - i, s = y - j; return [0, 1, 2].map((c) => { const q = [-1, 0, 1, 2].map((o) => cr(g(i - 1, j + o, c), g(i, j + o, c), g(i + 1, j + o, c), g(i + 2, j + o, c), t)); return cr(...q, s); }); }, (a, b) => [a, 1 - b]);
}
/** A jersey laid flat, tail at x = 0, collar at x = L: a front and a back, sewn at the sides, under the arms and over the shoulders; open at the tail, the neck and both cuffs. */
const JERSEY = { L: 0.60, w: 0.235, arm: 0.40, cuff: 0.155, neck: 0.095, slope: 0.34 };
function shirtNet(cell) {
  const { L, w, arm, cuff, neck, slope } = JERSEY, n = (x) => Math.round(x / cell), nx = n(L), nw = n(w), na = n(arm), nc = n(cuff), nk = n(neck), S = nw + na, rest = [], back = [], twin = [], id = new Map(), tris = [], panel = [], nb = [];
  const cellIn = (i, j, b) => { const a = j < 0 ? -j - 1 : j; if (i < 0 || i >= nx || a >= S) return false; if (a >= nw) return i >= nx - nc; const q = (a + 0.5) / nk; return q >= 1 || (nx - i - 0.5) * cell > (b ? 0.014 : 0.055) * Math.sqrt(1 - q * q); };
  const sewn = (i, j) => { const a = Math.abs(j); return (i === nx && a >= nk) || (a === nw && i <= nx - nc) || (a > nw && i === nx - nc); };
  const V1 = (i, j, b) => { const s = sewn(i, j), key = i * 4096 + (j + 2048) + (b && !s ? 1e8 : 0); let k = id.get(key); if (k == null) { k = rest.length; id.set(key, k); const z = j * cell; rest.push([i * cell - Math.max(0, Math.abs(z) - nw * cell) * slope, z, i * cell]); back.push(b && !s); twin.push(-1); nb.push(null); } return k; };
  for (const b of [false, true]) for (let i = 0; i < nx; i++) for (let j = -S; j < S; j++) if (cellIn(i, j, b)) { const p = V1(i, j, b), q = V1(i, j + 1, b), r = V1(i + 1, j, b), s = V1(i + 1, j + 1, b), t = (i + j) & 1 ? [p, q, r, q, s, r] : [p, q, s, p, s, r]; tris.push(...(b ? t.reverse() : t)); panel.push(b, b); }
  for (const [key, k] of id) if (key >= 1e8) { const o = id.get(key - 1e8); if (o != null) { twin[k] = o; twin[o] = k; const q = key - 1e8, ne = [q + 1, q - 1, q - 4096, q + 4096].map((c) => id.get(c)); if (ne.every((c) => c != null)) nb[o] = ne; } }
  const at = (x, z) => { const i = Math.round(x / cell), j = Math.round(z / cell); return [V1(i, j, false), V1(i, j, true)]; }; return { rest, tris, panel, back, twin, nb, at };
}
/** Draws a jersey: every triangle cut in four, the points eased, so that no thread of the net shows. */
function shirtMesh(net, P) {
  let pos = Array.from({ length: P.length / 3 }, (_, i) => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]]), uv = net.rest.map(([, z, x]) => [z / 1.6 + 0.5, x / 1.6]), tri = net.tris;
  for (let q = 0; q < 1; q++) { const mid = new Map(), n = pos.length, T = [], cnt = new Map(); for (let t = 0; t < tri.length; t += 3) for (let k = 0; k < 3; k++) { const a = tri[t + k], b = tri[t + (k + 1) % 3], c = tri[t + (k + 2) % 3], key = Math.min(a, b) * n + Math.max(a, b); const e = cnt.get(key); e ? e.push(c) : cnt.set(key, [c]); }
    const sum = pos.map(() => [0, 0, 0, 0]), rim = pos.map(() => [0, 0, 0, 0]); for (const [key, o] of cnt) { const a = Math.floor(key / n), b = key % n; for (const [p, r] of [[a, b], [b, a]]) { const s = o.length === 1 ? rim[p] : sum[p]; for (let c = 0; c < 3; c++) s[c] += pos[r][c]; s[3]++; } }
    const np = pos.map((p, i) => { const s = rim[i][3] ? rim[i] : sum[i], k = s[3], be = rim[i][3] ? 0.25 : 0.375; return p.map((x, c) => x * (1 - be) + be * s[c] / k); });
    const M = (a, b) => { const key = Math.min(a, b) * n + Math.max(a, b); let k = mid.get(key); if (k == null) { const o = cnt.get(key); k = np.length; mid.set(key, k); np.push(pos[a].map((x, c) => (o.length === 2 ? 0.375 * (x + pos[b][c]) + 0.125 * (pos[o[0]][c] + pos[o[1]][c]) : (x + pos[b][c]) / 2))); uv.push([(uv[a][0] + uv[b][0]) / 2, (uv[a][1] + uv[b][1]) / 2]); } return k; };
    for (let t = 0; t < tri.length; t += 3) { const [a, b, c] = [tri[t], tri[t + 1], tri[t + 2]], x = M(a, b), y = M(b, c), z = M(c, a); T.push(a, x, z, x, b, y, z, y, c, x, y, z); } pos = np; tri = T; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos.flat(), 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv.flat(), 2)); g.setIndex(tri); g.computeVertexNormals(); return g;
}
/** A fisherman's jersey, striped below the yoke and round the arms. One square is 1.6 m. */
function jerseyMap(base, stripe) {
  const { L, w, cuff } = JERSEY, n = 1600, k = n / 1.6, c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d'), X = (z) => (z + 0.8) * k, Y = (x) => n - x * k, r = dice(3), box = (z0, z1, x0, x1) => g.fillRect(X(z0), Y(x1), (z1 - z0) * k, (x1 - x0) * k); g.fillStyle = base; g.fillRect(0, 0, n, n);
  g.fillStyle = stripe; for (let x = 0.045; x < L - 0.13; x += 0.036) box(-w, w, x, x + 0.013); for (const s of [-1, 1]) for (let z = w + 0.05; z < w + 0.36; z += 0.036) { const a = s * z, b = s * (z + 0.013); box(Math.min(a, b), Math.max(a, b), L - cuff - 0.05, L + 0.05); }
  for (let i = 0; i < 40000; i++) { g.fillStyle = r() > 0.5 ? 'rgba(255,255,255,.05)' : 'rgba(50,44,36,.05)'; const q = r() > 0.5; g.fillRect(r() * n, r() * n, q ? 1 : 24 * r(), q ? 24 * r() : 1); }
  g.strokeStyle = 'rgba(48,44,40,.42)'; g.lineWidth = 1.6; const seam = (a, b, c1, d) => { g.beginPath(); g.moveTo(X(a), Y(b)); g.lineTo(X(c1), Y(d)); g.stroke(); }; seam(-w, 0.022, w, 0.022); for (const s of [-1, 1]) { seam(s * w, L - cuff, s * w, L); seam(s * (w + 0.38), L - cuff, s * (w + 0.38), L); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 16; return t;
}

/** A dolly peg, 11 cm, turned from one piece and slit. Head up, slit down. */
export function peg(open = 0) {
  const P = [], I = [], prof = [[0, 0.056], [0.0045, 0.0555], [0.0082, 0.052], [0.0092, 0.047], [0.0075, 0.042], [0.0058, 0.0385], [0.0064, 0.035], [0.0078, 0.028], [0.0080, 0.010], [0.0078, -0.012], [0.0074, -0.036], [0.0060, -0.052], [0.0044, -0.055]], n = 28;
  prof.forEach(([r, y], j) => { for (let i = 0; i < n; i++) { const a = (i / n) * TAU, slit = ss(0.012, -0.004, y), gap = (0.0016 + 0.0022 * ss(0, -0.055, y) + open * ss(0.012, -0.055, y)) * slit; let x = Math.cos(a) * r, z = Math.sin(a) * r; if (slit > 0) x = Math.sign(x || 1) * Math.max(Math.abs(x), gap); P.push(x + Math.sign(x) * (0.0014 * slit * ss(0, -0.055, y) + open * ss(0.012, -0.055, y)), y, z); if (j) { const q = (j - 1) * n + i, e = (j - 1) * n + (i + 1) % n, web = slit > 0 && (i === 7 || i === 21); if (!web) I.push(q, e, q + n, e, e + n, q + n); if (slit > 0 && (i === 7 || i === 21)) { const o = (j - 1) * n + (i === 7 ? 22 : 8); I.push(q, o, q + n, o, o + n, q + n); } } } });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(P.flatMap((_, i) => (i % 3 ? [] : [P[i + 1], Math.atan2(P[i + 2], P[i]) * 0.008])), 2)); g.setIndex(I); g.computeVertexNormals(); return g;
}
const wood = () => { const c = document.createElement('canvas'); c.width = 64; c.height = 256; const g = c.getContext('2d'), r = dice(4); g.fillStyle = '#d3bb95'; g.fillRect(0, 0, 64, 256); for (let i = 0; i < 260; i++) { g.fillStyle = r() > 0.5 ? 'rgba(90,64,38,.10)' : 'rgba(235,215,180,.10)'; g.fillRect(r() * 64, 0, 0.6 + 2 * r(), 256); } const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; };

/** Winter turf, combed flat by a wind that is no longer there. wind: bearing it blew to. h(x, z): height of the ground. */
export function turf(F, { h, wind, around, reach = 16, n = 80000 }) {
  const g = new THREE.BufferGeometry(), P = [], I = [], C = []; for (let j = 0; j <= 5; j++) { const u = j / 5, a = u * 1.25, x = 0.02 + Math.sin(a) * 0.72 * u ** 0.4 * u, y = Math.sin(Math.min(1.57, u * 2.0)) * 0.42, w = 0.013 * (1 - u ** 1.6); P.push(x, y, -w, x, y, w); C.push(u, u, u, u, u, u); if (j) { const b = j * 2; I.push(b - 2, b - 1, b, b - 1, b + 1, b); } }
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('tip', new THREE.Float32BufferAttribute(C, 3)); g.setIndex(I); g.computeVertexNormals();
  const m = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.75 }); m.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 tip; varying float vTip;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvTip = tip.x;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vTip;').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= mix(.25, 1.25, vTip);').replace('#include <opaque_fragment>', '#if NUM_DIR_LIGHTS > 0\noutgoingLight += diffuseColor.rgb * directionalLights[0].color / PI * saturate(-dot(normal, directionalLights[0].direction)) * .5 * vTip;\n#endif\n#include <opaque_fragment>'); }; m.customProgramCacheKey = () => 'film-turf';
  const mesh = new THREE.InstancedMesh(g, m, n), r = dice(12), M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), c = new THREE.Color(), t = new THREE.Color(); mesh.receiveShadow = true;
  for (let i = 0; i < n; i++) { const d = reach * Math.pow(r(), 0.62), a = r() * TAU, x = around[0] + Math.cos(a) * d, z = around[1] + Math.sin(a) * d, k = 0.5 + 0.5 * vn(x * 0.9, z * 0.9), s = (0.24 + 0.34 * k + 0.22 * r()) * (1 + d * 0.02); e.set(r.g() * 0.2, (90 - wind) * D + r.g() * 0.42 + 0.35 * vn(x * 0.7, z * 0.7, 4), r.g() * 0.18); M.compose(new V(x, h(x, z) - 0.02, z), q.setFromEuler(e), new V(s, s * (0.55 + 0.4 * r()), s * (1.0 + d * 0.06))); mesh.setMatrixAt(i, M); c.set('#6d6a38').lerp(t.set('#a08f5c'), clamp(k * 0.7 + r() * 0.5 - 0.1)).multiplyScalar(0.55 + 0.35 * r()); mesh.setColorAt(i, c); }
  return mesh;
}

/** Oda's line. from, to: tops of the posts; wind: the bearing it blew to when it stopped. sheet() and jersey() peg something to it, `at` metres along from the near post. Returns { root, line(u), out }. */
export function washing(F, { from, to, wind, h }) {
  const root = new THREE.Group(), W = new V(Math.sin(wind * D), 0, -Math.cos(wind * D)), S = new V().crossVectors(W, new V(0, 1, 0)), A = new V(...from), B = new V(...to), L = B.clone().sub(A), len = L.length(), Z = L.clone().normalize(), mats = F.g.materials, add = (g, m, cast = true) => { const o = new THREE.Mesh(g, m); o.castShadow = cast; o.receiveShadow = true; root.add(o); return o; };
  const line = (u) => { const s = 4 * u * (1 - u); return A.clone().addScaledVector(L, u).addScaledVector(W, 0.42 * s).add(new V(0, -0.16 * s, 0)); };
  add(rope(Array.from({ length: 40 }, (_, i) => line(i / 39).toArray()), 0.0055, 240, 7), mats.get('rope'));
  const post = mats.get('timber', { variant: 'along', joints: false }), iron = mats.get('iron');
  for (const p of [A, B]) { const y = h(p.x, p.z) - 0.4, H = p.y + 0.12 - y, g = new THREE.CylinderGeometry(0.048, 0.062, H, 14, 12), a = g.attributes.position, u = g.attributes.uv; for (let i = 0; i < a.count; i++) { const k = 1 + 0.09 * vn(a.getX(i) * 30, a.getY(i) * 2, a.getZ(i) * 30); a.setX(i, a.getX(i) * k); a.setZ(i, a.getZ(i) * k); u.setXY(i, u.getX(i) * 0.36, u.getY(i) * H); } g.computeVertexNormals(); const o = add(g, post); o.position.set(p.x, y + H / 2, p.z); o.rotation.set(0.03, 0, p === A ? 0.045 : -0.03); const k = add(new THREE.TorusGeometry(0.052, 0.006, 8, 24), iron); k.position.set(p.x, p.y, p.z); k.rotation.x = Math.PI / 2; }
  const pegG = peg(), pegM = new THREE.MeshStandardMaterial({ map: wood(), roughness: 0.75, side: THREE.DoubleSide });
  const pin = (at, i = 0) => { const u = at / len, p = add(pegG, pegM), t = line(u + 0.002).sub(line(u - 0.002)); p.position.copy(line(u)).add(new V(0, 0.018, 0)); p.quaternion.setFromUnitVectors(new V(0, 1, 0), W.clone().multiplyScalar(-0.55).add(new V(0, 1, 0)).normalize()).multiply(new THREE.Quaternion().setFromAxisAngle(new V(0, 1, 0), Math.atan2(t.x, t.z) + i)); return p; };
  // cloth is worked out in a space of its own: x downwind, y up, z along the line towards the near post, 0 where `at` is
  const X = new V(1, 0, 0), space = (at) => { const m = new THREE.Matrix4().makeBasis(W, new V(0, 1, 0), S).setPosition(line(at / len)); return { m, inv: m.clone().invert() }; };
  const put = (g, m, s) => { const o = add(g, m); o.matrixAutoUpdate = false; o.matrix.copy(s.m); return o; };
  /** w along the line, h out from it. slack: how much nearer together the pegs are than the cloth is wide. free: [peg, seconds]: that peg has let go so long before the wind stopped. */
  const sheet = (m, at, w, h, { cell = 0.022, pegs = 3, slack = 0.03, free = null, T = 2.4, ...o } = {}) => { const net = sheetNet(w, h, cell), s = space(at), pins = []; for (let i = 0; i < pegs; i++) { const q = pegs > 1 ? i / (pegs - 1) : 0.5, z = (q - 0.5) * w, a = at - z * (1 - slack), let_ = free?.[0] === i; pins.push([net.at(Math.round(q * net.nu), 0), line(a / len).applyMatrix4(s.inv), let_ ? T - free[1] : 1e9]); if (!let_) pin(a, i); } return put(sheetMesh(net, blown(net, pins, X, { T, ...o })), m, s); };
  const jersey = (m, at, { cell = 0.0155, slack = 0.12, reach = 0.17, ...o } = {}) => { const net = shirtNet(cell), s = space(at), pins = []; for (const q of [-1, 1]) { const z = q * reach, a = at - z * (1 - slack), p = line(a / len).applyMatrix4(s.inv); net.at(0, z).forEach((v, i) => pins.push([v, p.clone().add(new V(0, i ? -0.003 : 0.003, 0))])); pin(a, q); } return put(shirtMesh(net, blown(net, pins, X, { puff: 7, ...o })), m, s); };
  const white = linen(clothMap(1.5, 1.9, '#f4f3ef'), { thin: 0.85 }), tick = linen(clothMap(1.25, 1.7, '#e6e2d8', { stripes: [['#5f7288', 0.052, 0.012], ['#8796a4', 0.052, 0.003, 0.012]] }), { thin: 0.7 }), towel = linen(clothMap(0.55, 1.0, '#ebe7dc', { along: true, stripes: [['#8c4a38', 0.05, 0.012, 0.76, 0.93]] }), { thin: 0.7 }), blue = linen(clothMap(1.0, 1.2, '#93a5b4'), { thin: 0.6 }), knit = linen(jerseyMap('#e9e5d8', '#4c5d74'), { thin: 0.4 });
  return { root, line, out: W, len, Z, sheet, jersey, pin, pegG, pegM, cloth: { white, tick, towel, blue, knit } };
}

// ---------------------------------------------------------------- the pier, and what went with it
/** Puts a copy of a group into the sea: the water of the coast only knows its own things. Give the sun the group is lit by (F.world.sun). */
export function inTheSea(F, group) {
  let done = false; mirrored(F, () => { if (done) return; done = true; const s = F.mirrorScene, l = F.world.sun.clone(false); l.castShadow = false; s.environment = F.scene.environment; s.environmentIntensity = 1; const twin = F.twin ??= new THREE.Group(); if (!twin.parent) { twin.add(l, l.target); l.position.copy(F.world.sun.position).sub(F.world.sun.target.position); l.target.position.set(0, 0, 0); s.add(twin); } const c = group.clone(true); group.userData.twin = c; twin.add(c); c.visible = true; twin.updateMatrixWorld(true); });
}
/** A length of timber along x with torn ends (0 sawn .. 1 snapped), uv in metres. */
export function timber(l, h, w, r, a = 0, b = 0) {
  const g = new THREE.BoxGeometry(l, h, w, Math.max(4, Math.round(l * 3)), 3, 4), p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv, k = r() * 50, ou = r() * 9, ov = r() * 9;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i); const e = x / l, nx = Math.abs(n.getX(i)), ny = Math.abs(n.getY(i)); u.setXY(i, ou + (nx > 0.5 ? y : x), ov + (nx > 0.5 ? z : ny > 0.5 ? z : y));
    const t = (e < 0 ? a : b) * ss(0.30, 0.5, Math.abs(e)) * Math.min(1, 1.2 / l + 0.35); if (t > 0) x -= Math.sign(e) * t * (0.05 + 0.75 * Math.abs(vn(y * 30 / Math.max(h, 0.05) * 0.1 + k, z * 14, 3)) * Math.min(1.1, l * 0.25)) * ss(0.44, 0.5, Math.abs(e));
    y += 0.02 * h * vn(x * 1.3, k, z * 5) + 0.012 * vn(x * 0.7, k, 2) * Math.min(1, l / 3); z += 0.02 * w * vn(x * 1.7, y * 9, k); p.setXYZ(i, x, y, z);
  } g.computeVertexNormals(); return g;
}
/** The old pier as the gale let go of it. Its own space: x downwind, deck at y = 0. seed keeps it the same every time. */
export function tornPier(F, { seed = 5, length = 21, slates = 150 } = {}) {
  const root = new THREE.Group(), r = dice(seed), M = F.g.materials, wood1 = M.get('timber', { joints: false }), slate = M.get('slate', { joints: false }), iron = M.get('iron'), brass = M.get('gate'), cord = M.get('rope');
  const add = (g, m, p, e = [0, 0, 0], to = root) => { const o = new THREE.Mesh(g, m); o.position.set(...p); o.rotation.set(...e); o.castShadow = o.receiveShadow = true; to.add(o); return o; }, L = length, W = 3.3, jit = (k) => r.g() * k;
  /** How far the wind had got with a thing at x: nothing at the near end, everything at the far one. */
  const gone = (x) => Math.max(0, (x + L * 0.10) / (L * 0.6)), away = (x, side = 0) => { const u = gone(x); return [u * u * 5.2 + jit(0.5 * u), u * u * 3.6 + Math.abs(r.g()) * 1.3 * u + 0.1 * u, side * u * 0.7 + jit(1.2 * u * u)]; };
  for (const z of [-1.35, 0, 1.35]) { const l = L * r.in(0.74, 0.9); add(timber(l, 0.30, 0.2, r, 0.8, 1), wood1, [-L * 0.5 + l / 2 + jit(0.3), -0.22, z], [0, jit(0.006), 0.004]); }
  for (let x = -L / 2, i = 0; x < L / 2; x += 0.262, i++) { if (r() < 0.07) continue; const u = gone(x), a = away(x), tw = Math.min(1, u * u * 0.9), bit = r() < 0.12 + 0.2 * u; add(timber(W * (bit ? r.in(0.4, 0.75) : r.in(0.95, 1.03)), 0.055, 0.225, r, r() < 0.3 ? 1 : 0.1, bit ? 1 : 0.1), wood1, [x + a[0], 0.0 + a[1], a[2] + jit(0.05) + (bit ? r.g() * 0.5 : 0)], [tw * jit(1.6), Math.PI / 2 + jit(0.02 + 0.5 * tw), tw * r.in(0.1, 1.5)]); }
  for (let i = 0; i <= 5; i++) {
    const x = -L / 2 + 0.7 + i * 3.7; if (x > L / 2 - 1) break; const f = i > 3 ? 1 : 0, a = f ? away(x) : [0, 0, 0];
    add(timber(3.7, 0.28, 0.26, r, 0.1, f), wood1, [x + a[0] * 0.5, -0.50 - a[1] * 0.1, 0], [0, Math.PI / 2 + f * 0.2, f * 0.15]);
    for (const z of [-1.5, 1.5]) { if (r() < 0.1) continue; const h = r.in(2.6, 6.4), g = timber(h, 0.29, 0.29, r, 0.05, 1); add(g, wood1, [x + (f ? 0.8 : 0), 0.62 - h / 2 - f * r.in(0.6, 1.6), z], [0, r.in(0, 3) * f * 0.2, -Math.PI / 2 + jit(0.03 + 0.25 * f)]); if (!f || r() < 0.5) add(timber(1.15, 0.12, 0.12, r, 0, 0.6), wood1, [x + (f ? 0.6 : 0), 0.62, z * 1.02], [0, 0, Math.PI / 2 + jit(0.06)]); }
    if (i < 4) for (const z of [-1.52, 1.52]) if (r() < 0.75) { const l = 3.7; add(timber(l, 0.11, 0.07, r, 0.1, r()), wood1, [x + l / 2, 1.1 + jit(0.03), z], [0, 0, jit(0.03)]); }
    if (i < 4) add(timber(4.6, 0.2, 0.1, r, 0.2, 0.7), wood1, [x + 0.16, -2.0, 0], [0, Math.PI / 2, 0.82 * (i % 2 ? 1 : -1)]);
  }
  // the frame with the harbour bell, turning over as it left; the bell has swung as far as it goes
  const F1 = new THREE.Group(); F1.position.set(L * 0.60, 6.6, -0.4); F1.rotation.set(0.12, -0.55, -0.50); root.add(F1);
  for (const x of [-0.95, 0.95]) { add(timber(3.4, 0.2, 0.2, r, 0.9, 0), wood1, [x, 0, 0], [0, 0, Math.PI / 2], F1); add(timber(1.0, 0.11, 0.11, r, 0, 0), wood1, [x * 0.68, 1.28, 0], [0, 0, x > 0 ? -0.8 : 0.8], F1); }
  add(timber(2.7, 0.22, 0.24, r, 0, 0), wood1, [0, 1.72, 0], [0, 0, 0], F1); add(timber(1.9, 0.14, 0.12, r, 0, 0.5), wood1, [0, -0.62, 0], [0, 0, 0.02], F1);
  { const P = [[0, 0.68], [0.12, 0.67], [0.19, 0.62], [0.215, 0.5], [0.25, 0.30], [0.30, 0.16], [0.37, 0.05], [0.41, 0], [0.435, 0.012], [0.42, 0.06], [0.37, 0.14], [0.31, 0.26], [0.275, 0.42], [0.25, 0.58], [0.22, 0.68], [0.13, 0.735], [0, 0.75]].map(([x, y]) => new THREE.Vector2(x * 1.35, (y - 0.78) * 1.35)), g = new THREE.LatheGeometry(P, 64), u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * 3, u.getY(i) * 2); const b = new THREE.Group(); b.position.set(0, 1.56, 0); b.rotation.set(-1.05, 0, 0.1); F1.add(b); add(g, brass, [0, -0.06, 0], [0, 0, 0], b); add(new THREE.TorusGeometry(0.075, 0.024, 12, 28), iron, [0, -0.03, 0], [0, 0, 0], b); add(new THREE.CylinderGeometry(0.02, 0.026, 0.85, 12), iron, [0.02, -0.62, -0.16], [0.36, 0, 0], b); add(new THREE.SphereGeometry(0.075, 20, 14), iron, [0.02, -1.03, -0.31], [0, 0, 0], b); const R = []; for (let i = 0; i <= 16; i++) { const q = i / 16; R.push([0.02 + 1.7 * q ** 1.5, -1.05 - 0.9 * q + 1.1 * q * q, -0.33 + 0.25 * Math.sin(q * 5)]); } add(rope(R, 0.018), cord, [0, 0, 0], [0, 0, 0], b); }
  // lines still made fast at one end, streaming
  for (const [x, z, l] of [[-7.2, 1.5, 3.4], [-3.4, 1.5, 4.2], [1.2, -1.5, 3.2]]) add(rope(Array.from({ length: 18 }, (_, i) => { const q = i / 17; return [x + l * 0.92 * q, 0.5 + 0.35 * l * q * q - 0.4 * q + 0.10 * Math.sin(q * 9 + x) * q * l * 0.4, z + 0.12 * Math.sin(q * 7) * l * q]; }), 0.022), cord, [0, 0, 0]);
  // slates off the chapel, like a flock
  { const s = new THREE.Shape(); s.moveTo(-0.15, -0.26); s.lineTo(0.15, -0.255); s.lineTo(0.152, 0.2); s.lineTo(0.12, 0.262); s.lineTo(-0.10, 0.258); s.lineTo(-0.148, 0.23); s.closePath(); const o = new THREE.Path(); o.absarc(-0.06, 0.2, 0.009, 0, TAU); s.holes.push(o); const g = new THREE.ExtrudeGeometry(s, { depth: 0.011, bevelEnabled: true, bevelThickness: 0.002, bevelSize: 0.003, bevelSegments: 1 });
    const m = new THREE.InstancedMesh(g, slate, slates), T = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), c = new THREE.Color(); m.castShadow = m.receiveShadow = true; m.frustumCulled = false;
    for (let i = 0; i < slates; i++) { const u = r(), sp = 0.5 + 1.9 * u; e.set(r.in(-1, 1) * 1.5, r.in(-1, 1) * 3, r.in(-0.7, 0.7)); T.compose(new V(-13 + 29 * u + jit(1.0), 7.6 - 7.5 * u + 7.6 * u * u + jit(sp * 1.25), -4.5 + 3.5 * u + jit(sp * 1.3)), q.setFromEuler(e), new V(1.25, 1.25, 1.25).multiplyScalar(r() < 0.2 ? r.in(0.4, 0.8) : 1)); m.setMatrixAt(i, T); m.setColorAt(i, c.setScalar(r.in(0.8, 1.9))); } root.add(m); }
  { const g = timber(0.5, 0.025, 0.05, r, 1, 1), n = 170, m = new THREE.InstancedMesh(g, wood1, n), T = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(); m.castShadow = true; m.frustumCulled = false; for (let i = 0; i < n; i++) { const u = r() ** 0.7, x = -L * 0.1 + u * L * 0.95; e.set(r() * 6, r() * 6, r() * 6); const k = r.in(0.15, 1.1); T.compose(new V(x + jit(1), 0.4 + 6.4 * u * u + jit(2.6 * u + 0.2), jit(2.4 * u + 0.8)), q.setFromEuler(e), new V(k * 1.3, k, k)); m.setMatrixAt(i, T); } root.add(m); }
  return root;
}

/** Drops of sea held in front of the lens: each is a small glass ball that shows the world behind it upside down. list: [x, y, z, radius, stretch] */
export function drops(F, list) {
  const U = F.world.rig.uniforms, m = new THREE.ShaderMaterial({ toneMapped: false, uniforms: { uSkyCube: U.uSkyCube, uSunDir: U.uSunDir, uSunColor: U.uSunColor }, vertexShader: 'varying vec3 vN, vP; void main() { vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.); vP = w.xyz; vN = mat3(modelMatrix) * mat3(instanceMatrix) * (normal / vec3(dot(instanceMatrix[0].xyz, instanceMatrix[0].xyz), dot(instanceMatrix[1].xyz, instanceMatrix[1].xyz), dot(instanceMatrix[2].xyz, instanceMatrix[2].xyz))); gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `varying vec3 vN, vP; uniform samplerCube uSkyCube; uniform vec3 uSunDir, uSunColor;
      vec3 world(vec3 d) { vec3 sky = textureLod(uSkyCube, vec3(d.x, abs(d.y) + .01, d.z), 1.5).rgb, sea = vec3(.012, .075, .062) * dot(textureLod(uSkyCube, vec3(0., 1., 0.), 5.).rgb, vec3(.8)) + sky * (.05 + .75 * pow(1. - clamp(-d.y, 0., 1.), 5.)); return mix(sea, sky, smoothstep(-.06, .06, d.y)); }
      void main() { vec3 N = normalize(vN), I = normalize(vP - cameraPosition), a = refract(I, N, 1. / 1.333), N2 = normalize(N - 2. * dot(a, N) * a), b = refract(a, -N2, 1.333); float c = max(dot(-I, N), 0.), f = .02 + .98 * pow(1. - c, 5.); if (dot(b, b) < .1) b = reflect(a, -N2);
        vec3 o = mix(world(b) * vec3(.93, .98, .97), world(reflect(I, N)), f) + uSunColor * (pow(max(dot(reflect(I, N), uSunDir), 0.), 900.) * 30. + pow(max(dot(b, uSunDir), 0.), 300.) * 6.); gl_FragColor = vec4(o, 1.); }` });
  const g = new THREE.SphereGeometry(1, 48, 32), P = g.attributes.position; for (let i = 0; i < P.count; i++) { const x = P.getX(i), y = P.getY(i), z = P.getZ(i), k = 1 + 0.03 * Math.sin(3 * Math.atan2(y, x)) * (1 - z * z); P.setXYZ(i, x * k, y * k, z * k); } g.computeVertexNormals();
  const o = new THREE.InstancedMesh(g, m, list.length), T = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), r = dice(8); list.forEach(([x, y, z, R, k = 1.1], i) => o.setMatrixAt(i, T.compose(new V(x, y, z), q.setFromEuler(e.set(r.g() * 0.4, r.g() * 0.4, r.g() * 0.8 + 0.5)), new V(R * k, R / Math.sqrt(k), R / Math.sqrt(k))))); o.frustumCulled = false; return o;
}
