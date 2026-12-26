// The bird's bare parts in one mesh: bill, eyes, eyelids, legs, feet, and the matchstick splint.
// Each vertex carries one bone index, a colour, and (roughness, kind) so a single draw call does it all.
import { BufferGeometry, BufferAttribute, Vector3, Matrix4, Quaternion, Color, MeshStandardMaterial, MeshDepthMaterial, Sphere, CatmullRomCurve3 } from 'three';
import { BONE, BONE_GLSL, GATHER, GATHER_PARS, rng } from './feathers.js';

export const KIND = { PLAIN: 0, EYE: 1, BILL: 2, SCALE: 3 };

/** Collects simple surfaces into one indexed geometry. */
export class Builder {
  /** `k` scales the number of segments of everything lofted, for the lower quality levels. */
  constructor(k = 1) { this.k = k; this.pos = []; this.nor = []; this.col = []; this.info = []; this.idx = []; }
  get count() { return this.pos.length / 3; }
  /** Grid of rings: f(u, v, out{p, c, rough}) with u along, v around (closed). Normals are computed from the grid. */
  loft(nu, nv, bone, kind, f, closed = true, exact = false) {
    if (!exact) { nu = Math.max(Math.min(nu, 3), Math.round(nu * this.k)); nv = Math.max(Math.min(nv, 5), Math.round(nv * this.k)); }
    const base = this.count, o = { p: new Vector3(), c: new Color(), rough: 0.5 }, P = [], row = nv + 1;
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
      f(i / nu, j / nv, o); P.push(o.p.clone()); this.pos.push(o.p.x, o.p.y, o.p.z); this.col.push(o.c.r, o.c.g, o.c.b); this.info.push(bone, o.rough, kind, 0);
    }
    const a = new Vector3(), b = new Vector3(), mid = new Vector3(); let out = 0; const n0 = this.nor.length;
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
      if (j === 0) { mid.set(0, 0, 0); for (let k = 0; k < nv; k++) mid.add(P[i * row + k]); mid.multiplyScalar(1 / nv); }
      const at = (x, y) => P[Math.min(nu, Math.max(0, x)) * row + (closed ? (y + nv) % nv : Math.min(nv, Math.max(0, y)))];
      a.copy(at(i + 1, j)).sub(at(i - 1, j)); b.copy(at(i, j + 1)).sub(at(i, j - 1)); a.cross(b).normalize();
      if (!Number.isFinite(a.x) || a.lengthSq() < 0.5) a.set(0, 0, 1);
      this.nor.push(a.x, a.y, a.z); out += a.dot(mid.sub(P[i * row + j])) > 0 ? -1 : 1; mid.add(P[i * row + j]);
    }
    // callers need not care which way round they walk: turn the surface out if it faces its own axis
    const flip = out < 0; if (flip) for (let i = n0; i < this.nor.length; i++) this.nor[i] *= -1;
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const k = base + i * row + j; if (flip) this.idx.push(k, k + 1, k + row, k + 1, k + row + 1, k + row); else this.idx.push(k, k + row, k + 1, k + 1, k + row, k + row + 1); }
    return this;
  }
  /** Tube along points; r(t) radius, c(t, out) colour. */
  tube(points, r, bone, kind, colour, rough = 0.5, nu = 12, nv = 8) {
    const curve = points.length > 2 ? new CatmullRomCurve3(points) : null, c = new Vector3(), t = new Vector3(), n = new Vector3(), b = new Vector3(), ref = new Vector3();
    t.copy(points[points.length - 1]).sub(points[0]).normalize(); ref.set(Math.abs(t.y) > 0.8 ? 1 : 0, Math.abs(t.y) > 0.8 ? 0 : 1, 0);
    return this.loft(nu, nv, bone, kind, (u, v, o) => {
      if (curve) { curve.getPoint(u, c); curve.getTangent(u, t); } else c.lerpVectors(points[0], points[1], u);
      n.crossVectors(ref, t).normalize(); b.crossVectors(t, n);
      const a = -v * Math.PI * 2, rr = r(u, a);
      o.p.copy(c).addScaledVector(n, Math.cos(a) * rr).addScaledVector(b, Math.sin(a) * rr);
      if (typeof colour === 'function') colour(u, o.c); else o.c.copy(colour); o.rough = rough;
    });
  }
  build() {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(this.nor), 3));
    g.setAttribute('color', new BufferAttribute(new Float32Array(this.col), 3)); g.setAttribute('aInfo', new BufferAttribute(new Float32Array(this.info), 4));
    g.setIndex(this.idx); g.boundingSphere = new Sphere(new Vector3(), 1.2);
    return g;
  }
}

function bill(B, shape, look) {
  const b = shape.bill, z0 = -b.f, tipDark = look.lowerTip;
  // profile: height of the culmen and the lower edge along the bill, 1 at the face
  const top = b.kind === 'cone' ? (t) => Math.pow(1 - t, 0.80) : (t) => Math.pow(1 - t, 0.74) * (1 - 0.10 * Math.sin(t * Math.PI));
  const wid = b.kind === 'cone' ? (t) => Math.pow(1 - t, 0.9) : (t) => 0.10 * (1 - t) + 0.90 * Math.pow(1 - t, 1.12);
  const axis = (t) => b.y + b.droop * b.len * t * t;
  const E = -0.16; // start inside the face
  for (const upper of [true, false]) {
    const share = upper ? 0.56 : 0.44, len = upper ? 1 : 0.985;
    B.loft(34, 20, upper ? BONE.HEAD : BONE.JAW, KIND.BILL, (u, v, o) => {
      const t0 = E + (1 - E) * u, t = Math.max(0, Math.min(1, t0)), swell = t0 < 0 ? 1 + t0 * 0.4 : 1;
      const h = b.h * share * top(t) * swell + 0.0004, w = b.w * 0.5 * wid(t) * swell + 0.0004;
      // half section: flat along the gape, a soft roof ridge at the culmen
      const a = v * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
      const y = sa >= 0 ? Math.pow(sa, 0.92) * h : sa * h * 0.10;
      const x = Math.sign(ca) * Math.pow(Math.abs(ca), 0.80) * w * (sa > 0 ? 1 - 0.22 * sa * sa : 1);
      const gap = 0.00055 * (1 - t);                                 // the line of the mouth
      const s = upper ? 1 : -1;
      const nostril = upper ? Math.exp(-(((t - 0.085) / 0.035) ** 2) - (((sa - 0.52) / 0.20) ** 2)) : 0;
      o.p.set((upper ? x : -x) * (1 - 0.10 * nostril), axis(t) + s * (y + gap), z0 - t0 * b.len * len);
      o.rough = 0.36 + 0.16 * (1 - t);
      if (upper) o.c.copy(look.upper).multiplyScalar(1 - 0.75 * nostril);
      else { const k = Math.min(1, Math.max(0, (t - look.tipFrom) / 0.26)); o.c.copy(look.lowerBase).lerp(tipDark, k * k * (3 - 2 * k)); o.c.multiplyScalar(0.62 + 0.38 * Math.min(1, Math.abs(sa) * 1.5) + 0.10 * Math.sin(t * 40 + sa * 3)); }
    });
  }
}

function eyes(B, sculpt, look) {
  const e = sculpt.shape.eye, c = new Vector3(), n = new Vector3(), q = new Quaternion(), m = new Matrix4(), X = new Vector3(), Y = new Vector3();
  for (const s of [-1, 1]) {
    c.set(s * (sculpt.eyeX - e.r * 0.74), e.y, -e.f);
    n.set(s, 0.10, -0.30).normalize();                              // eyes look out and a little forward
    X.set(0, 1, 0).cross(n).normalize(); Y.crossVectors(n, X); m.makeBasis(X, Y, n); q.setFromRotationMatrix(m);
    const first = B.count;
    B.loft(16, 28, BONE.HEAD, KIND.EYE, (u, v, o) => {
      const a = u * Math.PI * 0.62, b = v * Math.PI * 2, r = e.r * (1 + 0.10 * Math.exp(-((a / 0.6) ** 4)));   // the cornea stands a little proud
      o.p.set(Math.sin(a) * Math.cos(b), Math.sin(a) * Math.sin(b), Math.cos(a)).multiplyScalar(r);
      const nas = o.p.x * -s / e.r; o.p.applyQuaternion(q).add(c);
      const iris = Math.min(1, Math.max(0, (a - 0.62) / 0.10));
      o.c.copy(look.iris).multiplyScalar(0.10 + 0.90 * iris * (1 - Math.min(1, Math.max(0, (a - 1.0) / 0.25)))); o.rough = 0.04;
      B._nas = nas;
    });
    // store where on the eye each vertex sits, front (nasal) to back, for the third eyelid
    const end = B.count; for (let i = first; i < end; i++) { const z = B.pos[i * 3 + 2] - c.z; B.info[i * 4 + 3] = -z / e.r; }
    // rim of tiny bare skin beads
    B.loft(40, 8, BONE.HEAD, KIND.PLAIN, (u, v, o) => {
      const a = u * Math.PI * 2, b = v * Math.PI * 2, R = e.r * 0.91, tube = e.r * 0.085 * (1 + 0.08 * Math.sin(a * 22));
      const almond = 1 + 0.12 * Math.abs(Math.cos(a)) ** 3;
      o.p.set(Math.cos(a) * (R * almond + tube * Math.cos(b)), Math.sin(a) * (R * 0.96 + tube * Math.cos(b)), e.r * 0.50 + tube * Math.sin(b)).applyQuaternion(q).add(c);
      o.c.copy(look.eyelid); o.rough = 0.78;
    });
  }
}

function legs(B, shape, look) {
  const L = shape.leg, dark = look.leg.clone().multiplyScalar(0.5);
  for (const s of [0, 1]) {
    // tarsus: unit bone from the ankle down -Y, scaled by the rig
    const knob = (t) => 0.0068 + 0.0024 * Math.exp(-((t / 0.12) ** 2)) + 0.0022 * Math.exp(-(((1 - t) / 0.12) ** 2));
    B.tube([new Vector3(0, 0.016, 0), new Vector3(0, -L.tarsus, 0)], (t, a) => knob(t) * (1 + 0.05 * Math.sin(t * 60)), BONE.TARSUS_L + s, KIND.SCALE, look.leg, 0.5, 16, 9);
    // toes: origin at the ball of the foot, sole at y = 0
    const m = s ? 1 : -1, k = L.foot, toe = (ang, len, r) => {
      const d = new Vector3(Math.sin(ang), 0, -Math.cos(ang)), P = [];
      for (let i = 0; i <= 4; i++) { const t = i / 4; P.push(new Vector3(0, r * (1.05 + 0.9 * Math.sin(t * Math.PI)) * k + (i === 0 ? 0.004 : 0), 0).addScaledVector(d, t * len * k)); }
      const pads = (t) => r * k * (1 - 0.34 * t) * (1 + 0.14 * Math.cos(t * 9 * Math.PI) * (1 - t * 0.5));
      B.tube(P, pads, BONE.FOOT_L + s, KIND.SCALE, (u, c) => c.copy(look.leg).lerp(dark, u * 0.25), 0.5, 14, 8);
      const e = P[4], claw = [e.clone().addScaledVector(d, -0.002), e.clone().addScaledVector(d, 0.007 * k).add(new Vector3(0, 0.0028 * k, 0)), e.clone().addScaledVector(d, 0.0145 * k).add(new Vector3(0, -0.0040 * k, 0))];
      B.tube(claw, (t) => r * k * 0.60 * (1 - t * 0.93), BONE.FOOT_L + s, KIND.PLAIN, look.claw, 0.3, 7, 6);
    };
    toe(m * 0.42, 0.040, 0.0056); toe(m * 0.06, 0.047, 0.0058); toe(-m * 0.42, 0.034, 0.0054); toe(Math.PI - m * 0.12, 0.027, 0.0054);
  }
}

/** A halved matchstick whipped to the folded wing with linen thread. Lives in the wing plane (x out, y back, z up). */
function splint(B, hug) {
  const R = rng(3), wood = new Color('#b98f58'), pale = new Color('#d8b985'), thread = new Color('#d9cdb4'), pinkhead = new Color('#5a1f16');
  const H = (x, y) => hug(x, y) + 0.0205;
  const a = new Vector3(0.050, 0.002, 0), b = new Vector3(0.034, 0.112, 0); a.z = H(a.x, a.y); b.z = H(b.x, b.y);
  const mid = a.clone().lerp(b, 0.5); const bow = Math.max(0, H(mid.x, mid.y) - mid.z);
  a.z += bow * 0.5; b.z += bow * 0.5;
  const d = b.clone().sub(a).normalize(), side = new Vector3(0, 0, 1).cross(d).normalize(), up = d.clone().cross(side);
  B.loft(10, 16, BONE.SPLINT, KIND.PLAIN, (u, v, o) => {              // square section with worn corners
    const t = v * Math.PI * 2, c = Math.cos(t), s = -Math.sin(t), k = 0.0046 / Math.max(Math.abs(c), Math.abs(s)) ** 0.82, end = u < 0.01 || u > 0.99 ? 0.02 : 1;
    o.p.copy(a).lerp(b, Math.min(1, Math.max(0, (u - 0.02) / 0.96))).addScaledVector(side, c * k * end).addScaledVector(up, s * k * end);
    o.c.copy(wood).lerp(pale, 0.5 + 0.5 * Math.sin(v * 31 + u * 2)); if (u > 0.93) o.c.copy(pinkhead).multiplyScalar(0.6); o.rough = 0.75;
  });
  for (const [t0, turns] of [[0.16, 5], [0.50, 6], [0.82, 5]]) for (let i = 0; i < turns; i++) {
    const c = a.clone().lerp(b, t0 + (i - turns / 2) * 0.0185 + (R() - 0.5) * 0.004), P = [], lean = (R() - 0.5) * 0.004;
    for (let j = -5; j <= 5; j++) {                                    // over the stick, then down round the wing on both sides
      const x = j / 5 * 0.047, over = Math.exp(-((x / 0.0075) ** 2)) * 0.0062, p = c.clone().addScaledVector(side, x).addScaledVector(d, lean * j);
      const px = Math.min(0.085, Math.max(-0.03, p.x)); p.z = Math.max(H(px, p.y) - 0.0075 - 0.006 * Math.abs(j / 5), -1) + (Math.abs(x) < 0.012 ? Math.max(0, c.z + over - H(px, p.y) + 0.0075) * Math.exp(-((x / 0.008) ** 4)) : 0);
      P.push(p);
    }
    B.tube(P, () => 0.00095, BONE.SPLINT, KIND.PLAIN, thread, 0.85, 26, 5);
  }
  const k = a.clone().lerp(b, 0.5).addScaledVector(up, 0.0066);       // reef knot and two short ends
  B.tube([k.clone().addScaledVector(side, -0.004), k.clone().addScaledVector(up, 0.003), k.clone().addScaledVector(side, 0.004)], () => 0.0021, BONE.SPLINT, KIND.PLAIN, thread, 0.85, 8, 6);
  for (const s of [-1, 1]) B.tube([k, k.clone().addScaledVector(side, s * 0.010).addScaledVector(up, 0.006), k.clone().addScaledVector(side, s * 0.022).addScaledVector(d, 0.006).addScaledVector(up, 0.001)], () => 0.0009, BONE.SPLINT, KIND.PLAIN, thread, 0.85, 10, 5);
}

export function buildParts(sculpt, look, withSplint, hug, k = 1) {
  const B = new Builder(k);
  bill(B, sculpt.shape, look.bill); eyes(B, sculpt, look); legs(B, sculpt.shape, look);
  if (withSplint) splint(B, hug);
  return B.build();
}

const VERT = /* glsl */`
attribute vec4 aInfo;
${BONE_GLSL}
`;
export function partsMaterial(uniforms) {
  const m = new MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${VERT}\nvarying vec4 vInfo; varying vec3 vRest;`)
      .replace('#include <beginnormal_vertex>', 'mat4 bone = uBones[int(aInfo.x)]; vInfo = aInfo; vRest = position; vec3 objectNormal = mat3(bone) * normal;')
      .replace('#include <begin_vertex>', 'vec3 transformed = insideGlass((bone * vec4(position, 1.0)).xyz);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vInfo; varying vec3 vRest; uniform float uBlink;')
      .replace('#include <lights_physical_pars_fragment>', `#include <lights_physical_pars_fragment>\n${GATHER_PARS}`)
      .replace('#include <aomap_fragment>', GATHER)
      .replace('#include <roughnessmap_fragment>', /* glsl */`
        float roughnessFactor = vInfo.y; int kind = int(vInfo.z + 0.5);
        float lid = 0.0;
        if (kind == ${KIND.EYE}) {                      // nictitating membrane: a milky lid that slides from the bill side backwards
          lid = smoothstep(-0.12, 0.12, vInfo.w - (1.15 - 2.4 * uBlink));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.20, 0.22, 0.23), lid * 0.85); roughnessFactor = mix(roughnessFactor, 0.22, lid);
        } else if (kind == ${KIND.BILL}) {              // growth lines and fishing wear in the horn
          float g = sin(vRest.z * 900.0 + sin(vRest.y * 700.0) * 1.4) * sin(vRest.y * 2300.0 + vRest.z * 90.0);
          diffuseColor.rgb *= 1.0 + 0.16 * g; roughnessFactor += 0.07 * g;
        } else if (kind == ${KIND.SCALE}) {             // scutes
          float g = 0.5 + 0.5 * sin((vRest.z + vRest.y) * 1500.0); diffuseColor.rgb *= 0.86 + 0.18 * smoothstep(0.05, 0.4, g);
        }`)
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
        if (kind == ${KIND.EYE}) { material.roughness = roughnessFactor; material.specularColor = material.specularColorBlended = vec3(mix(0.13, 0.05, lid)); }`);   // a wet cornea: sharp catchlight, a little stronger than plain water
  };
  m.customProgramCacheKey = () => 'bird-parts';
  return m;
}
export function partsDepth(uniforms) {
  const m = new MeshDepthMaterial();
  m.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, uniforms); sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${VERT}`).replace('#include <begin_vertex>', 'vec3 transformed = insideGlass((uBones[int(aInfo.x)] * vec4(position, 1.0)).xyz);'); };
  m.customProgramCacheKey = () => 'bird-parts-depth';
  return m;
}
export function skinMaterial(uniforms) {
  const m = new MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 });
  const V = `attribute vec4 aBone;\n${BONE_GLSL}\nmat4 skinBone() { return uBones[int(aBone.x)] * (1.0 - aBone.z) + uBones[int(aBone.y)] * aBone.z; }`;
  m.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, uniforms); sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${V}`).replace('#include <beginnormal_vertex>', 'mat4 bone = skinBone(); vec3 objectNormal = mat3(bone) * normal;').replace('#include <begin_vertex>', 'vec3 transformed = insideGlass((bone * vec4(position, 1.0)).xyz);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <lights_physical_pars_fragment>', `#include <lights_physical_pars_fragment>\n${GATHER_PARS}`).replace('#include <aomap_fragment>', GATHER); };
  m.customProgramCacheKey = () => 'bird-skin';
  const d = new MeshDepthMaterial();
  d.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, uniforms); sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${V}`).replace('#include <begin_vertex>', 'vec3 transformed = insideGlass((skinBone() * vec4(position, 1.0)).xyz);'); };
  d.customProgramCacheKey = () => 'bird-skin-depth';
  return { material: m, depth: d };
}
