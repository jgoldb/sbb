// Feathers: a baked vane texture, the contour coat (instanced cards on the skin) and the wing and
// tail feathers (instanced cards on a small 2D wing skeleton solved in the vertex shader).
import {
  BufferGeometry, BufferAttribute, InstancedBufferGeometry, InstancedInterleavedBuffer, InterleavedBufferAttribute, DataArrayTexture,
  LinearMipmapLinearFilter, LinearFilter, ClampToEdgeWrapping, MeshStandardMaterial, MeshDepthMaterial, DoubleSide, Vector3, Color, Sphere, Matrix4, Quaternion,
} from 'three';
import { gradient, occlusion } from './sculpt.js';
import { PAT, VANE } from './plumage.js';

const TAU = Math.PI * 2;
export function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const hash = (a, b = 0) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// ---- vane texture: R coverage, G barb light/dark, B barb side-slope, A shaft --------------------
export const SHAFT_X = 0.34; // flight feathers have a narrow outer web: the shaft is off centre
export function bakeVanes() {
  const W = 128, H = 256, spec = [
    { strands: 31, splay: 0.68, len: 0.30, x0: 0 },             // contour: firm, with a softly frayed tip
    { strands: 21, splay: 0.60, len: 0.46, x0: 0 },             // hair-like head feather
    { n: 74, slope: 0.16, fringe: 0.03, open: 0.10, x0: SHAFT_X }, // flight
    { strands: 21, splay: 0.62, len: 0.50, x0: 0 },             // loose silky belly plume
  ];
  const data = new Uint8Array(W * H * 4 * spec.length);
  spec.forEach((s, layer) => {
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const x = (i + 0.5) / W * 2 - 1, y = (j + 0.5) / H, k = (layer * W * H + j * W + i) * 4;
      let alpha, shade, slope, shaft = 0;
      if (s.strands) {
        // Barbs without hooks: long separate filaments fanning from the base, each ending at its own length.
        const fan = (1 - s.splay) + s.splay * ss(-0.15, 0.95, y), q = x / fan * s.strands * 0.5 + 0.35 * Math.sin(y * 5 + x * 3), id = Math.floor(q), fr = q - id;
        const h1 = hash(id, layer * 9), h2 = hash(id + 31, layer * 5), rx = Math.abs(id + 0.5) / (s.strands * 0.5);
        const end = 0.99 - s.len * rx * rx - (layer === VANE.CONTOUR ? 0.12 : 0.30) * h1 * h1, g = Math.abs(fr - 0.5) * 2, thin = ss(end - (layer === VANE.CONTOUR ? 0.20 : 0.45), end, y);
        alpha = ss(0, 0.05, end - y) * (1 - thin * ss(0.25, 0.75, g)) * ss(1.02, 0.9, rx);
        shade = 0.5 + 0.20 * (0.5 - g) + 0.34 * (h2 - 0.5); slope = (fr - 0.5) * 0.9;
        if (rx < 0.12) shaft = 0.4;
      } else {
        const side = x > s.x0 ? 1 : 0, reach = side ? 1 - s.x0 : 1 + s.x0, dx = Math.abs(x - s.x0) / reach;   // 0 shaft .. 1 full edge
        const b = (y - dx * s.slope) * s.n + hash(layer, side) * 3, id = Math.floor(b), fr = b - id;
        const h1 = hash(id, side + layer * 7), h2 = hash(id + 50, side + layer * 3);
        let w;                                                                                                  // half width of the vane at y
        { const tip = side ? 0.70 : 0.84; w = (0.55 + 0.45 * ss(0, 0.2, y)) * (y > tip ? Math.sqrt(Math.max(0, 1 - ((y - tip) / (1 - tip)) ** 2.0)) : 1); }
        w *= 1 - s.fringe * h1;
        const g = Math.abs(fr - 0.5) * 2, edge = Math.max(dx / Math.max(w, 0.02), ss(0.75, 1, y));
        alpha = ss(0, 0.07, w - dx) * (1 - s.open * ss(0.70, 1.0, edge) * ss(0.35, 0.85, g + (h2 - 0.5) * 0.4));
        if (layer === VANE.FLIGHT && h2 < 0.05 && y > 0.35) alpha *= 1 - ss(0.35, 1, dx) * ss(0.2, 0.5, fr) * ss(1, 0.7, fr);    // a split where barbs came unzipped
        shaft = ss(0.055 * (1.15 - y), 0.02, Math.abs(x - s.x0)) * ss(1, 0.9, y);
        if (y < 0.95) alpha = Math.max(alpha, shaft);
        const amp = layer === VANE.FLIGHT ? 0.55 : 0.8;
        shade = 0.5 + amp * (0.24 * (0.5 - g) + 0.26 * (h1 - 0.5)); slope = (fr - 0.5) * (side ? 1 : -1) * amp;
      }
      shade += 0.06 * (hash(i, j) - 0.5);
      data[k] = alpha * 255; data[k + 1] = Math.min(1, Math.max(0, shade)) * 255; data[k + 2] = (0.5 + 0.5 * slope) * 255; data[k + 3] = shaft * 255;
    }
  });
  const t = new DataArrayTexture(data, W, H, spec.length);
  t.minFilter = LinearMipmapLinearFilter; t.magFilter = LinearFilter; t.wrapS = t.wrapT = ClampToEdgeWrapping; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
  return t;
}

function cardGeometry(nx, ny) {
  const pos = [], nor = [], idx = [];
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { pos.push(i / nx * 2 - 1, j / ny, 0); nor.push(0, 0, 1); }
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, b = a + nx + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
  return { pos: new BufferAttribute(new Float32Array(pos), 3), nor: new BufferAttribute(new Float32Array(nor), 3), idx: new BufferAttribute(new Uint16Array(idx), 1) };
}
function instanced(card, rows, names) {
  const g = new InstancedBufferGeometry(), stride = names.length * 4;
  g.setAttribute('position', card.pos); g.setAttribute('normal', card.nor); g.setIndex(card.idx);
  const buf = new InstancedInterleavedBuffer(new Float32Array(rows), stride, 1);
  names.forEach((n, i) => g.setAttribute(n, new InterleavedBufferAttribute(buf, 4, i * 4)));
  g.instanceCount = rows.length / stride;
  g.boundingSphere = new Sphere(new Vector3(), 1.2);
  return g;
}

/** Bone indices used by every bird shader (see rig.js). */
export const BONE = { BODY: 0, NECK: 1, HEAD: 2, TAIL: 3, JAW: 4, TARSUS_L: 5, TARSUS_R: 6, FOOT_L: 7, FOOT_R: 8, SPLINT: 9, EYE: 10, COUNT: 11 };
/** Two bones and the weight of the second, by position along the body. */
export function weights(shape, u, out) {
  const [a, b, c] = shape.neckU;
  if (u < b) { out[0] = BONE.NECK; out[1] = BONE.HEAD; out[2] = 1 - ss(a, b, u); }
  else if (u < shape.tailU - 0.08) { out[0] = BONE.BODY; out[1] = BONE.NECK; out[2] = 1 - ss(b, c, u); }
  else { out[0] = BONE.BODY; out[1] = BONE.TAIL; out[2] = ss(shape.tailU - 0.08, 1, u); }
  return out;
}

const fresh = () => ({ A: new Color(), B: new Color(), under: new Color(), pattern: 0, irid: 0, layer: 0, len: 1, wid: 1, puff: 1 });
function query(shape, p, u, a, r1, r2, q) {
  q.x = p.x; q.y = p.y; q.f = -p.z; q.u = u; q.a = a; q.da = -p.z - shape.eye.f; q.db = p.y - shape.eye.y; q.dl = Math.abs(p.x); q.rnd = r1; q.rnd2 = r2;
  return q;
}

/** Skin under the coat: same colours, darker and browner, so gaps read as depth. */
const chin = (u, a) => ss(1.5, 2.1, Math.abs(a)) * ss(0.24, 0.31, u) * ss(0.56, 0.47, u);
export function buildSkin(sculpt, plume, down, seg = [84, 56]) {
  const [U, A] = seg, pos = [], nor = [], col = [], bone = [], idx = [], p = new Vector3(), n = new Vector3(), w = [0, 0, 0], o = fresh(), q = {};
  for (let i = 0; i <= U; i++) for (let j = 0; j <= A; j++) {
    const u = 0.004 + 0.992 * Math.pow(i / U, 1.15), a = -Math.PI + TAU * j / A;
    sculpt.at(u, a, p); gradient(sculpt.field, p.x, p.y, p.z, n);
    const fold = chin(u, a), ao = Math.max(occlusion(sculpt.field, p, n), 0.8 * fold);
    plume.contour(query(sculpt.shape, p, u, a, 0.5, 0.5, q), o);
    if (i === 0) sculpt.spine.getPoint(0, p); else if (i === U) sculpt.spine.getPoint(1, p); // close both ends
    weights(sculpt.shape, u, w);
    const e = sculpt.shape.eye, bare = Math.max(fold, 0.7 * ss(2.4, 1.2, Math.hypot(Math.abs(p.x) - sculpt.eyeX, p.y - e.y, -p.z - e.f) / e.r));   // where the coat is thinnest
    o.A.lerp(down, 0.35 * (1 - bare)).multiplyScalar((0.42 + 0.40 * bare) * Math.max(ao, bare * 0.8));
    const s = 0.0022; pos.push(p.x - n.x * s, p.y - n.y * s, p.z - n.z * s); nor.push(n.x, n.y, n.z); col.push(o.A.r, o.A.g, o.A.b); bone.push(w[0], w[1], w[2], ao);
    if (i < U && j < A) { const k = i * (A + 1) + j, m = k + A + 1; idx.push(k, m, k + 1, k + 1, m, m + 1); }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3));
  g.setAttribute('color', new BufferAttribute(new Float32Array(col), 3)); g.setAttribute('aBone', new BufferAttribute(new Float32Array(bone), 4));
  g.setIndex(idx); g.boundingSphere = new Sphere(new Vector3(), 1.2);
  return g;
}

/** The contour coat. Rows run round the body like tiles, each row offset by half a feather. */
export function buildCoat(sculpt, plume, density, fit, card = [2, 3], seed = 7) {
  const R = rng(seed), rows = [], shape = sculpt.shape, p = new Vector3(), p2 = new Vector3(), n = new Vector3(), F = new Vector3(), T = new Vector3(), tip = new Vector3();
  const m = new Matrix4(), quat = new Quaternion(), w = [0, 0, 0], o = fresh(), q = {}, eye = new Vector3(), away = new Vector3();
  // Feathers are thrown on row by row and kept only if no neighbour is too close, so the cover stays even
  // where the grid stretches round the outside of the neck.
  const cell = 0.012, bins = new Map(), key = (x, y, z) => ((Math.floor(x / cell) + 64) << 14) | ((Math.floor(y / cell) + 64) << 7) | (Math.floor(z / cell) + 64);
  let u = 0.004, row = 0;
  while (u < 0.985) {
    // small scaly feathers on the face, longer on the nape, full size on the body
    const L0 = 0.0125 + 0.0085 * ss(0.05, 0.25, u) + 0.013 * ss(0.24, 0.46, u) + 0.010 * ss(0.45, 0.62, u);
    let circ = 0; sculpt.at(u, -Math.PI, p2);
    for (let k = 1; k <= 24; k++) { sculpt.at(u, -Math.PI + TAU * k / 24, p); circ += p.distanceTo(p2); p2.copy(p); }
    const cols = Math.max(9, Math.round(circ / (L0 * 0.40) * density));
    for (let j = 0; j < cols; j++) {
      const r1 = R(), r2 = R(), a = -Math.PI + TAU * (j + (row & 1) * 0.5 + (R() - 0.5) * 0.45) / cols, uu = u + (R() - 0.5) * 0.004;
      sculpt.at(uu, a, p);
      const gapF = L0 * 0.29 / density, gapT = L0 * 0.40 / density;
      sculpt.at(uu + 0.03, a, p2); F.copy(p2).sub(p).normalize();
      let free = true;
      for (let i = -1; i <= 1 && free; i++) for (let k = -1; k <= 1 && free; k++) for (let l = -1; l <= 1 && free; l++) {
        const b = bins.get(key(p.x + i * cell, p.y + k * cell, p.z + l * cell)); if (!b) continue;
        for (let e = 0; e < b.length; e += 3) { const dx = b[e] - p.x, dy = b[e + 1] - p.y, dz = b[e + 2] - p.z, df = dx * F.x + dy * F.y + dz * F.z, dt = dx * dx + dy * dy + dz * dz - df * df; if (df * df / (gapF * gapF) + dt / (gapT * gapT) < 1) { free = false; break; } }
      }
      if (!free) continue;
      const kk = key(p.x, p.y, p.z); if (!bins.has(kk)) bins.set(kk, []); bins.get(kk).push(p.x, p.y, p.z);
      gradient(sculpt.field, p.x, p.y, p.z, n); F.addScaledVector(n, -F.dot(n)).normalize();
      eye.set(Math.sign(p.x) * sculpt.eyeX, shape.eye.y, -shape.eye.f); away.copy(p).sub(eye);
      const de = away.length(), er = shape.eye.r;
      if (de < er * 0.97) continue;
      const near = Math.max(0, 1 - (de - er) / 0.012);
      F.addScaledVector(away.multiplyScalar(1 / de), near * 0.9);
      F.addScaledVector(n, -F.dot(n)).normalize();
      F.applyAxisAngle(n, (R() - 0.5) * 0.24);                                     // no two lie quite alike
      T.crossVectors(F, n);
      plume.contour(query(shape, p, uu, a, r1, r2, q), o);
      // the coat lies flat and thin where the folded wing presses on it
      const wx = (Math.abs(p.x) - fit.S.x) * fit.X.x + (p.y - fit.S.y) * fit.X.y + (p.z - fit.S.z) * fit.X.z, wy = (Math.abs(p.x) - fit.S.x) * fit.Y.x + (p.y - fit.S.y) * fit.Y.y + (p.z - fit.S.z) * fit.Y.z;
      const under = ss(0.000, 0.016, wx) * ss(0.088, 0.070, wx) * ss(-0.02, 0.012, wy) * ss(0.25, 0.20, wy);
      const ab = Math.abs(a), scap = (1 - under) * ss(0.45, 0.65, ab) * ss(1.35, 1.1, ab) * ss(0.40, 0.46, uu) * ss(0.66, 0.60, uu);
      const fold = chin(uu, a);                                                      // under the chin the rows bunch up: long throat feathers close the crease
      const L = L0 * o.len * (1 + 0.60 * fold) * (0.90 + 0.20 * R()) * (1 - 0.35 * under) * (1 - near * 0.62) * (1 + scap * 0.7), W = L0 * o.wid * (0.74 + 0.2 * R()) * (1 - near * 0.15) * (1 + scap * 0.25);
      tip.copy(p).addScaledVector(F, L * 0.97);
      const d = sculpt.field(tip.x, tip.y, tip.z);
      const lift = (L0 * (0.085 + 0.045 * R() * o.puff) + (R() > 0.975 ? L0 * 0.12 : 0)) * (1 - 0.75 * under) + scap * 0.013;   // now and then one is out of place
      quat.setFromRotationMatrix(m.makeBasis(T, F, n));
      weights(shape, uu, w);
      const ao = Math.max(occlusion(sculpt.field, p, n), 0.78 * fold);
      rows.push(p.x, p.y, p.z, o.layer, quat.x, quat.y, quat.z, quat.w, L, W, lift - d, 0.05 + 0.08 * R(), w[0], w[1], w[2], r1, o.A.r, o.A.g, o.A.b, o.pattern, o.B.r, o.B.g, o.B.b, o.irid, ao, o.puff * (1 - under), uu, r2);
    }
    u += L0 * 0.11 / density / sculpt.length; row++;
  }
  return instanced(cardGeometry(...card), rows, ['iPos', 'iQuat', 'iSize', 'iBone', 'iColA', 'iColB', 'iMisc']);
}

/** Wing and tail feathers. Coordinates in the wing plane: x out along the arm, y back, w up through the plane. Angles from +x towards +y. */
export function buildWings(shape, plume, card = [2, 5], seed = 11) {
  const R = rng(seed), rows = [], o = fresh(), W = shape.wing, D = Math.PI / 180;
  const add = (side, kind, i, n, seg, t, chord, h, L, wid, a0, a1, curve, under = 0) => {
    const v = R(); plume.wing(kind, i, n, o, v);
    const j = (R() - 0.5) * 3;
    rows.push(seg, t, chord, h, (a0 + j * 0.5) * D, (a1 + j) * D, curve, side, L * (0.97 + 0.06 * R()), wid, 0.18 + R() * 0.1, under, o.A.r, o.A.g, o.A.b, o.pattern, o.B.r, o.B.g, o.B.b, o.irid, o.under.r, o.under.g, o.under.b, o.layer);
  };
  const primLen = [0.70, 0.73, 0.77, 0.82, 0.87, 0.92, 0.965, 1, 0.985, 0.90];
  for (let side = 0; side < 2; side++) {
    for (let i = 0; i < 10; i++) add(side, 'primary', i, 10, 2, 0.08 + i * 0.1, 0, (9 - i) * 0.00055, W.prim * primLen[i], 0.034 - i * 0.0007, 95 - i * 0.35, 80 - i * 8.1, 0.05);
    for (let i = 0; i < 11; i++) add(side, 'secondary', i, 11, 1, 1 - i * 0.09, 0, 0.0062 + i * 0.0006, W.sec * (1.0 + 0.04 * Math.sin(i)), 0.030, 95 - i * 0.5, 84 + i * 1.2, 0.04);
    for (let i = 0; i < 4; i++) add(side, 'tertial', i, 4, 0, 0.98 - i * 0.16, 0, 0.0135 + i * 0.0011, W.sec * (0.98 - i * 0.12), 0.032, 88 - i * 0.6, 98 + i * 2, 0.02);
    for (let i = 0; i < 9; i++) add(side, 'greater', i, 9, 2, 0.05 + i * 0.105, 0.006, 0.0078 + (8 - i) * 0.0003, W.prim * 0.27, 0.021, 94 - i * 0.5, 79 - i * 8.2, 0.04);
    for (let i = 0; i < 12; i++) add(side, 'greater', i, 12, 1, 1 - i * 0.085, 0.004, 0.0142 + i * 0.0003, W.sec * 0.50, 0.024, 95 - i * 0.5, 84 + i * 1.2, 0.03);
    for (let r = 0; r < 6; r++) {
      const n = 14 - r;
      for (let i = 0; i < n; i++) { const t = 1 - (i + (r & 1) * 0.5) / n; add(side, 'covert', i, n, 1, t, 0.010 + r * 0.0098 * (1 - 0.45 * t) + (R() - 0.5) * 0.003, 0.0168 + r * 0.0011 + (i & 1) * 0.0003, 0.034 - r * 0.0017, 0.0205 - r * 0.0008, 93 + (R() - 0.5) * 8, 86 + i + (R() - 0.5) * 8, 0); }
    }
    for (let r = 0; r < 3; r++) for (let i = 0; i < 6; i++) add(side, 'covert', i, 6, 2, 0.02 + (i + (r & 1) * 0.5) / 6, 0.010 + r * 0.008, 0.0125 + r * 0.0012, 0.030 - r * 0.004, 0.017, 93, 72 - i * 9, 0);
    for (let r = 0; r < 4; r++) for (let i = 0; i < 6; i++) add(side, 'covert', i, 6, 0, (i + (r & 1) * 0.5) / 6, 0.002 + r * 0.011, 0.0172 + r * 0.0012, 0.040, 0.024, 90 + (R() - 0.5) * 6, 96 + (R() - 0.5) * 6, 0);
    for (let i = 0; i < 3; i++) add(side, 'greater', i, 3, 2, 0.02, 0.004 - i * 0.004, 0.0150 + i * 0.0006, 0.040 - i * 0.007, 0.014, 92, 30 - i * 6, 0.05);       // alula
    // lining under the arm
    for (let r = 0; r < 4; r++) for (let i = 0; i < 12; i++) add(side, 'under', i, 12, 1, 1 - i / 12, -0.012 + r * 0.013, -0.003 - r * 0.0008, 0.044, 0.026, 93, 88 + i, 0, 1);
    for (let r = 0; r < 2; r++) for (let i = 0; i < 6; i++) add(side, 'under', i, 6, 2, i / 6, 0.002 + r * 0.012, -0.003, 0.042, 0.022, 93, 72 - i * 9, 0, 1);
    for (let r = 0; r < 2; r++) for (let i = 0; i < 5; i++) add(side, 'under', i, 5, 0, i / 5, 0.0 + r * 0.02, -0.003, 0.050, 0.028, 90, 95, 0, 1);
  }
  // tail: segment 3, side 2 picks the tail matrix; t = -1..1 across the fan
  const T = shape.tail;
  for (let i = 0; i < T.n; i++) { const t = (i / (T.n - 1)) * 2 - 1, c = 1 - Math.abs(t); add(2, 'tail', i, T.n, 3, t, 0, c * 0.0045, T.len * (0.92 + 0.08 * c) + 0.045, T.w, 90 - t * 4, 90 - t * 34, 0); }
  return instanced(cardGeometry(...card), rows, ['iSeg', 'iAng', 'iSize', 'iColA', 'iColB', 'iUnder']);
}

// ---- shaders --------------------------------------------------------------------------------
export const BONE_GLSL = /* glsl */`
uniform mat4 uBones[${BONE.COUNT}];
uniform float uClamp;
// Inside the float nothing may pass through the glass: feathers slide along it instead.
vec3 insideGlass(vec3 p) { float r = length(p); return r > uClamp ? p * (uClamp / r) : p; }
`;
const VARY = /* glsl */`
varying vec3 vVane; varying vec4 vColA; varying vec4 vColB; varying vec4 vUnd; varying vec3 vInfo; varying vec3 vShaft;
`;
const COAT_PARS = /* glsl */`
attribute vec4 iPos; attribute vec4 iQuat; attribute vec4 iSize; attribute vec4 iBone; attribute vec4 iColA; attribute vec4 iColB; attribute vec4 iMisc;
uniform float uPuff; uniform vec4 uRuffle; // xyz = time phase, amount, speed
${BONE_GLSL}
vec3 qrot(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
void coat(out vec3 P, out vec3 N, out vec3 S) {
  mat4 B = uBones[int(iBone.x)] * (1.0 - iBone.z) + uBones[int(iBone.y)] * iBone.z;
  vec3 T = qrot(iQuat, vec3(1,0,0)), F = qrot(iQuat, vec3(0,1,0)), U = qrot(iQuat, vec3(0,0,1));
  float x = position.x, y = position.y, L = iSize.x, W = iSize.y;
  float puff = uPuff * L * 0.16 * iMisc.y + uRuffle.y * L * (0.5 + 0.5 * sin(uRuffle.x * (17.0 + 9.0 * iBone.w) + iMisc.w * 40.0));
  float up = 0.0008 * y + iSize.z * y * y + puff * y - iSize.w * x * x * W * 0.5;
  P = iPos.xyz + T * (x * W * 0.5) + F * (y * L) + U * up;
  bool silky = iPos.w == 1.0 || iPos.w == 3.0;
  N = normalize(U + T * (x * (silky ? 0.20 : 0.42)) + F * 0.08 * y);
  P = insideGlass((B * vec4(P, 1.0)).xyz); N = normalize(mat3(B) * N); S = mat3(B) * F;
}`;
const WING_PARS = /* glsl */`
attribute vec4 iSeg; attribute vec4 iAng; attribute vec4 iSize; attribute vec4 iColA; attribute vec4 iColB; attribute vec4 iUnder;
uniform mat4 uWing[3];   // shoulder left, shoulder right, tail: plane -> bird space
uniform vec4 uJoint[2];  // elbow.xy, wrist.xy
uniform vec4 uHand[2];   // hand tip.xy, openness 0..1, bend of the vanes under load
uniform sampler2D uHug; // height of the body surface under the folded wing, over the wing plane
float hug(vec2 c) { return texture2D(uHug, vec2((c.x + 0.04) / 0.16, (c.y + 0.07) / 0.35)).r; }
uniform float uTailSpread;
${BONE_GLSL}
void wing(out vec3 P, out vec3 N, out vec3 S) {
  int s = int(iAng.w), g = int(iSeg.x);
  vec2 elbow, wrist, tip; float k, bend;
  if (s < 2) { elbow = uJoint[s].xy; wrist = uJoint[s].zw; tip = uHand[s].xy; k = uHand[s].z; bend = uHand[s].w; } else { elbow = wrist = tip = vec2(0.0); k = uTailSpread; bend = 0.0; }
  vec2 base = g == 0 ? elbow * iSeg.y : g == 1 ? mix(elbow, wrist, iSeg.y) : g == 2 ? mix(wrist, tip, iSeg.y) : vec2(iSeg.y * 0.012, -0.045);
  float a = mix(iAng.x, iAng.y, k);
  vec2 d = vec2(cos(a), sin(a)), n = vec2(-d.y, d.x);
  float x = position.x, y = position.y, L = iSize.x, W = iSize.y;
  vec2 q = base + d * (y * L - iSeg.z) + n * (x * W * 0.5 + iAng.z * L * y * y);
  float h = iSeg.w * (g == 3 ? 1.0 : mix(0.8, 0.45, k)) - iSize.z * 0.4 * x * x * W * 0.5 * (1.0 - 0.7 * k);
  vec2 slope = vec2(0.0);
  if (g < 3) {
    float f = 1.0 - smoothstep(0.0, 0.55, k);
    float h0 = hug(q);
    h += f * h0; slope = f * vec2(hug(q + vec2(0.006, 0.0)) - h0, hug(q + vec2(0.0, 0.010)) - h0) / vec2(0.006, 0.010);
    float r = y * L;
    h += bend * r * r * 3.4 - k * 0.55 * q.y * max(q.y, 0.0);          // airfoil camber and tips lifting under load
    slope.y -= k * 0.9 * max(q.y, 0.0);
  } else { h -= iSeg.y * iSeg.y * 0.005 * (1.0 - 0.5 * k); slope.x = -iSeg.y * 0.30; }
  mat3 M = mat3(uWing[s]);
  P = insideGlass((uWing[s] * vec4(q, h, 1.0)).xyz);
  vec3 nl = normalize(vec3(-slope, 1.0) + vec3(n, 0.0) * (x * (iSize.w > 0.5 ? -0.5 : 0.40)));
  N = normalize(M * nl); S = M * vec3(d, 0.0);
}`;

/** What the float does to the light inside it. Thick bubbly glass scatters light from every side on to the bird, and the
 *  eye opens up in the dark: so the shaded side gets a share of the sky overhead, and more of it the darker the day. */
export const GATHER_PARS = 'uniform float uGather;';
export const GATHER = /* glsl */`
  vec3 gathered = vec3(0.0);
  #if defined( USE_ENVMAP ) && defined( ENVMAP_TYPE_PMREM )
  {
    const vec3 lum = vec3(0.2126, 0.7152, 0.0722);
    vec3 sky = getIBLIrradiance(normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz));
    float day = dot(sky, lum);
    #if NUM_DIR_LIGHTS > 0
      day += 0.35 * dot(directionalLights[0].color, lum);
    #endif
    float dusk = uGather / (1.0 + day * day * 0.18);
    // still a top light: the belly stays darker than the back
    float over = 0.5 + 0.5 * transformNormalByInverseViewMatrix(normal, viewMatrix).y;
    vec3 wrap = mix(iblIrradiance, max(iblIrradiance * (0.45 + 0.55 * over), sky * (0.25 + 0.75 * over)), 0.15 + 0.50 * dusk);
    gathered = wrap * (1.0 + 0.85 * dusk);
    reflectedLight.indirectDiffuse = gathered * RECIPROCAL_PI * material.diffuseContribution;
  }
  #endif
`;
const FEATHER_FRAG_PARS = /* glsl */`
${VARY}
uniform mediump sampler2DArray uVanes;
vec3 fShaft; float fThin; float fIrid; vec3 fSpec;
void RE_Direct_Feather(const in IncidentLight L, const in vec3 pos, const in vec3 N, const in vec3 V, const in vec3 cc, const in PhysicalMaterial m, inout ReflectedLight r) {
  float nl = dot(N, L.direction), w = saturate((nl + 0.18) / 1.18);
  r.directDiffuse += L.color * w * BRDF_Lambert(m.diffuseContribution);
  // light coming through the thin edges when the sun is behind the bird
  float through = pow(saturate(dot(-V, L.direction)), 3.0) * saturate(0.55 - nl);
  r.directDiffuse += L.color * through * fThin * m.diffuseContribution * 0.35;
  // barbs are fibres lying along the shaft: the highlight is a band across them, not a spot
  vec3 H = normalize(L.direction + V); float th = dot(fShaft, H), s2 = max(0.0, 1.0 - th * th), nh = saturate(dot(N, H));
  float band = pow(s2, 14.0) * (0.35 + 0.65 * pow(nh, 6.0)) * saturate(nl * 2.0 + 0.15);
  r.directSpecular += L.color * band * fSpec * 0.42;
}
`;
const FEATHER_COLOR = /* glsl */`
  vec4 vane = texture(uVanes, vVane);
  diffuseColor.a = vane.r;
  float fy = vVane.y, fx = vVane.x * 2.0 - 1.0; int pat = int(vColA.w + 0.5);
  vec3 fc = vColA.rgb;
  if (pat == ${PAT.BAR}) { // a pale band near the tip, bowed with the feather, frayed along the barbs and never twice the same
    float r1 = fract(vInfo.y * 5.7), r2 = fract(vInfo.y * 13.1), bw = 0.020 + 0.060 * r1, w = 0.40 + 0.45 * r2;
    float band = smoothstep(bw + 0.10, bw * 0.4, abs(fy - 0.80 + 0.05 * r2 + fx * fx * 0.30 + (vane.g - 0.5) * 0.16));
    fc = mix(fc, vColB.rgb, band * smoothstep(w, w * 0.35, abs(fx)) * (0.45 + 0.55 * r1)); }
  else if (pat == ${PAT.SPOT}) { float sz = 0.65 + 0.5 * fract(vInfo.y * 7.3); float d = (0.99 - fy) / (0.20 * sz); fc = mix(fc, vColB.rgb, smoothstep(0.0, 0.25, d) * smoothstep(1.1, 0.7, d + abs(fx) / (0.42 * sz) * (0.35 + 0.65 * d)) * 0.9); }
  else if (pat == ${PAT.VANE}) fc = mix(vColB.rgb, fc, smoothstep(-0.02, 0.05, fx - ${SHAFT_X.toFixed(2)} + 0.55 * vInfo.z));
  else if (pat == ${PAT.BASE}) fc = mix(vColB.rgb, fc, smoothstep(0.50, 0.53, fy + 0.02 * sin(fx * 9.0)));
  else if (pat == ${PAT.EDGE}) fc = mix(fc, vColB.rgb, smoothstep(0.7, 0.95, max(abs(fx), fy)));
  float fIr = vColB.w;
  bool fBelow = vUnd.w > 0.5 && !(dot(vNormal, vViewPosition) > 0.0);
  if (fBelow) { fc = vUnd.rgb; fIr = 0.0; }
  fc *= 0.50 + 1.0 * vane.g;
  fc = mix(fc, fc * 0.35 + 0.006, vane.a * (vUnd.w > 0.5 ? 0.75 : 0.10));                       // dark shaft
  fc *= vUnd.w > 0.5 ? mix(0.62, 1.06, smoothstep(0.05, 0.9, fy)) : mix(vVane.z == 0.0 ? 0.56 : vVane.z == 1.0 ? 0.80 : 0.68, 1.04, smoothstep(0.30, 0.85, fy)); // the covered part of a feather is in its neighbours' shade
  diffuseColor.rgb = fc; fIrid = fIr;
`;
const FEATHER_NORMAL = /* glsl */`
  normal = normalize(vNormal);
  if (fBelow) normal = -normal;
  fShaft = normalize(vShaft);
  { vec3 across = cross(fShaft, normal); normal = normalize(normal + across * (vane.b - 0.5) * 0.85);
    fShaft = normalize(fShaft + across * fx * 0.55); }      // barbs sweep outwards from the shaft
  fThin = vUnd.w > 0.5 ? 0.6 : smoothstep(0.4, 1.0, fy);
`;
const FEATHER_LIGHT = /* glsl */`
  #include <lights_physical_fragment>
  { // Structural blue: made by the spacing of spongy keratin, so it slides to violet-blue and dims as the view grazes.
    float cv = saturate(dot(normal, normalize(vViewPosition)));
    float face = smoothstep(0.05, 0.80, cv);
    vec3 graze = material.diffuseColor * vec3(1.35, 0.42, 0.80) + vec3(0.004, 0.0, 0.02);
    vec3 full = material.diffuseColor * vec3(0.85, 1.12, 1.08);
    vec3 sc = mix(graze, full, face);
    material.diffuseContribution = mix(material.diffuseColor, sc, fIrid);
    fSpec = mix(vec3(0.045), 0.05 + 0.55 * sc, fIrid);
    material.specularColor = mix(vec3(0.03), 0.03 + 0.16 * sc, fIrid); material.specularColorBlended = material.specularColor;
    material.specularF90 = 0.22; material.roughness = 0.62;
  }
`;
const DIRECT = '\n#undef RE_Direct\n#define RE_Direct RE_Direct_Feather\n';

function patch(mat, uniforms, kind) {
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    const coat = kind === 'coat';
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${VARY}\n${coat ? COAT_PARS : WING_PARS}`)
      .replace('#include <beginnormal_vertex>', `vec3 fP, objectNormal, fS; ${coat ? 'coat' : 'wing'}(fP, objectNormal, fS);
        vShaft = normalMatrix * fS; vColA = iColA; vColB = iColB;
        ${coat ? 'vVane = vec3(position.x * 0.5 + 0.5, position.y, iPos.w); vUnd = vec4(0.0); vInfo = vec3(iMisc.x, iMisc.w, 0.0);'
          : `vVane = vec3((iSeg.x > 2.5 && iSeg.y < 0.0 ? position.x : -position.x) * 0.5 + 0.5, position.y, iUnder.w); vUnd = vec4(iUnder.rgb, 1.0); vInfo = vec3(1.0, fract(iSize.z * 97.0), iUnder.w == ${VANE.FLIGHT}.0 ? 0.0 : 1.0);
             if (iSize.w > 0.5) vUnd.rgb = iColA.rgb;`}`)
      .replace('#include <begin_vertex>', 'vec3 transformed = fP;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <lights_physical_pars_fragment>', `#include <lights_physical_pars_fragment>\n${GATHER_PARS}${FEATHER_FRAG_PARS}${DIRECT}`)
      .replace('#include <color_fragment>', FEATHER_COLOR)
      .replace('#include <normal_fragment_maps>', FEATHER_NORMAL)
      .replace('#include <lights_physical_fragment>', FEATHER_LIGHT)
      .replace('#include <aomap_fragment>', `${GATHER}
        // the blue is a mirror stack, not a dye: sky light alone is enough to switch it on
        { float lit = smoothstep(0.0, 0.75, saturate(dot(normal, normalize(vViewPosition)))); reflectedLight.indirectDiffuse += gathered * RECIPROCAL_PI * material.diffuseContribution * fIrid * lit * 0.75; }
        reflectedLight.indirectDiffuse *= vInfo.x; reflectedLight.indirectSpecular *= vInfo.x * vInfo.x; reflectedLight.directDiffuse *= 0.35 + 0.65 * vInfo.x;`);
  };
  mat.customProgramCacheKey = () => `bird-${kind}`;
  return mat;
}
export function featherMaterial(uniforms, kind) {
  const m = new MeshStandardMaterial({ roughness: 0.6, metalness: 0, side: DoubleSide, alphaTest: 0.34 });
  m.alphaToCoverage = true;       // soft barb edges where the target is multisampled
  m.shadowSide = DoubleSide;
  return patch(m, uniforms, kind);
}
/** Depth-only twin so the shadow follows the same pose. */
export function featherDepth(uniforms, kind) {
  const m = new MeshDepthMaterial({ side: DoubleSide });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${kind === 'coat' ? COAT_PARS : WING_PARS}`)
      .replace('#include <begin_vertex>', `vec3 transformed, fN, fS; ${kind === 'coat' ? 'coat' : 'wing'}(transformed, fN, fS);`);
  };
  m.customProgramCacheKey = () => `bird-depth-${kind}`;
  return m;
}
