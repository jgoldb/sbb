// Turns a pose (a handful of numbers) into bone matrices and wing-plane uniforms.
// Bones are stored as "rest position -> posed position" matrices, so the shaders need no bind pose.
import { Vector3, Quaternion, Matrix4, Euler, DataTexture, DataUtils, RedFormat, HalfFloatType, LinearFilter } from 'three';
import { BONE } from './feathers.js';
import { gradient } from './sculpt.js';

const D = Math.PI / 180;
const ONE = new Vector3(1, 1, 1);

/** Lays the folded wing on the flank: finds the wing plane and maps the height of the body under it. */
export function fitWing(sculpt) {
  const s = sculpt.shape, S = sculpt.at(s.wing.at[0], s.wing.at[1], new Vector3()), n = new Vector3(), p = new Vector3(), end = new Vector3();
  sculpt.at(0.945, 0.62, end);
  const Y = end.clone().sub(S).normalize(), W = new Vector3();
  for (const [u, a] of [[0.50, 1.35], [0.62, 1.35], [0.72, 1.25]]) { sculpt.at(u, a, p); gradient(sculpt.field, p.x, p.y, p.z, n); W.add(n); }
  W.addScaledVector(Y, -W.dot(Y)).normalize();
  const X = new Vector3().crossVectors(Y, W); if (X.y > 0) X.negate();        // out along the arm = down the flank when folded
  // Height map of the body over the wing plane. Where the plane runs past the body the last height carries on.
  const NX = 24, NY = 36, X0 = -0.04, XW = 0.16, Y0 = -0.07, YW = 0.35, o = new Vector3(), dir = W.clone().negate();
  let h = new Float32Array(NX * NY).fill(NaN);
  for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
    o.copy(S).addScaledVector(X, X0 + (i + 0.5) / NX * XW).addScaledVector(Y, Y0 + (j + 0.5) / NY * YW).addScaledVector(W, 0.12);
    const t = sculpt.cast(o, dir, 0.20); if (t > 0) h[j * NX + i] = 0.12 - t;
  }
  for (let pass = 0; pass < 60; pass++) { const n = h.slice(); for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) if (Number.isNaN(h[j * NX + i])) { let a = 0, c = 0; for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const q = h[Math.min(NY - 1, Math.max(0, j + dj)) * NX + Math.min(NX - 1, Math.max(0, i + di))]; if (!Number.isNaN(q)) { a += q; c++; } } if (c) n[j * NX + i] = a / c - 0.0012; } h = n; }
  // a wing is stiffer than the flank: smooth, but never let it sink into the body
  const raw = h.slice();
  for (let pass = 0; pass < 14; pass++) { const n = h.slice(); for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { const g = (a, b) => h[Math.min(NY - 1, Math.max(0, j + b)) * NX + Math.min(NX - 1, Math.max(0, i + a))]; n[j * NX + i] = Math.max(raw[j * NX + i], (g(1, 0) + g(-1, 0) + g(0, 1) + g(0, -1) + 2 * g(0, 0)) / 6); } h = n; }
  // its edges tuck in: the bend of the wing under the breast feathers, the top edge under the scapulars
  for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { const x = X0 + (i + 0.5) / NX * XW, y = Y0 + (j + 0.5) / NY * YW; h[j * NX + i] -= Math.max(0, 0.030 - y) * 0.42 + Math.max(0, 0.012 - x) * 0.45 + Math.max(0, x - 0.070) * 0.25 + Math.max(0, y - 0.15) * 0.05; }
  const half = new Uint16Array(NX * NY); for (let i = 0; i < half.length; i++) { h[i] += 0.0075; half[i] = DataUtils.toHalfFloat(h[i]); }          // room for the coat underneath
  const map = new DataTexture(half, NX, NY, RedFormat, HalfFloatType); map.minFilter = map.magFilter = LinearFilter; map.needsUpdate = true;
  const hug = (x, y) => { const u = Math.min(NX - 1.001, Math.max(0, (x - X0) / XW * NX - 0.5)), v = Math.min(NY - 1.001, Math.max(0, (y - Y0) / YW * NY - 0.5)), i = u | 0, j = v | 0, a = u - i, b = v - j; return (h[j * NX + i] * (1 - a) + h[j * NX + i + 1] * a) * (1 - b) + (h[(j + 1) * NX + i] * (1 - a) + h[(j + 1) * NX + i + 1] * a) * b; };
  const folded = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(X, Y, W.clone().negate()));
  return { S, X, Y, W, folded, map, hug };
}

export class Rig {
  constructor(sculpt, wingFit) {
    this.shape = sculpt.shape; this.fit = wingFit;
    this.bones = Array.from({ length: BONE.COUNT }, () => new Matrix4());
    this.wing = [new Matrix4(), new Matrix4(), new Matrix4()];
    this.joint = [{ x: 0, y: 0, z: 0, w: 0 }, { x: 0, y: 0, z: 0, w: 0 }];
    this.hand = [{ x: 0, y: 0, z: 0, w: 0 }, { x: 0, y: 0, z: 0, w: 0 }];
    const P = this.shape.pivots, v = ([f, y]) => new Vector3(0, y, -f);
    this.P = { body: v(P.body), neck: v(P.neck), head: v(P.head), tail: v(P.tail), jaw: v(P.jaw), hip: new Vector3(P.hip[0], P.hip[2], -P.hip[1]) };
    // everything a pose can say; angles in radians, distances in ball units
    this.pose = {
      lift: 0, sway: 0, surge: 0, pitch: 0, roll: 0, yaw: 0,             // trunk
      headYaw: 0, headPitch: 0, headRoll: 0, headUp: 0, headFwd: 0, jaw: 0,
      tailPitch: 0, tailYaw: 0, tailSpread: 0,
      open: [0, 0], flap: [0, 0], wrist: [0, 0], twist: [0, 0], sweep: [0, 0], bend: [0, 0],
      foot: [new Vector3(-0.036, -0.4655, -0.004), new Vector3(0.036, -0.4655, -0.004)], footPitch: [0, 0], tuck: 0,
    };
    this.q = { body: new Quaternion(), head: new Quaternion(), neck: new Quaternion(), tail: new Quaternion(), a: new Quaternion(), b: new Quaternion() };
    this.v = { a: new Vector3(), b: new Vector3(), c: new Vector3(), d: new Vector3(), head: new Vector3(), neck: new Vector3() };
    this.e = new Euler(0, 0, 0, 'YXZ'); this.m = new Matrix4(); this.m2 = new Matrix4();
    this.spread = [new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(new Vector3(1, 0, 0), new Vector3(0, 0, 1), new Vector3(0, -1, 0)))];
    this.flipW = new Matrix4().makeScale(1, 1, -1); this.mirror = new Matrix4().makeScale(-1, 1, 1);
    this.tailRest = new Matrix4();
    { // tail plane at rest: out to the right, back along the tail, up
      const t = sculpt.spine.getTangentAt(0.97), Y = new Vector3(0, t.y * 0.86, t.z).normalize(), U = new Vector3(0, Y.z, -Y.y), o = sculpt.spine.getPointAt(0.985);
      this.tailRest.makeBasis(new Vector3(1, 0, 0), Y, U).setPosition(o.x, o.y + 0.006, o.z);
    }
    this.unit = 1;
  }

  /** bone matrix = move pivot to `at`, turn by q, take rest pivot back to the origin */
  _bone(i, at, q, pivot) { this.bones[i].compose(at, q, ONE).multiply(this.m.makeTranslation(-pivot.x, -pivot.y, -pivot.z)); }

  solve() {
    const { pose: p, P, q, v, e, bones } = this;
    q.body.setFromEuler(e.set(p.pitch, p.yaw, p.roll, 'YXZ'));
    v.a.copy(P.body); v.a.x += p.sway; v.a.y += p.lift; v.a.z -= p.surge;
    this._bone(BONE.BODY, v.a, q.body, P.body);
    const body = bones[BONE.BODY];
    // The head keeps its own attitude (birds stabilise it) and the neck splits the difference.
    q.head.setFromEuler(e.set(p.headPitch, p.headYaw, p.headRoll, 'YXZ'));
    v.head.copy(P.head).applyMatrix4(body); v.head.y += p.headUp; v.head.z -= p.headFwd;
    v.b.copy(P.neck).applyMatrix4(body); v.neck.copy(v.b).lerp(v.head, 0.22);
    q.neck.copy(q.body).slerp(q.head, 0.5);
    v.d.copy(P.neck).lerp(P.head, 0.22);
    this._bone(BONE.NECK, v.neck, q.neck, v.d); this._bone(BONE.HEAD, v.head, q.head, P.head);
    q.a.setFromEuler(e.set(p.jaw, 0, 0)); q.a.premultiply(q.head); v.c.copy(P.jaw).applyMatrix4(bones[BONE.HEAD]); this._bone(BONE.JAW, v.c, q.a, P.jaw);
    q.a.setFromEuler(e.set(p.tailPitch, p.tailYaw, 0)); q.a.premultiply(q.body); v.c.copy(P.tail).applyMatrix4(body); this._bone(BONE.TAIL, v.c, q.a, P.tail);
    this.wing[2].multiplyMatrices(bones[BONE.TAIL], this.tailRest);
    this._legs(body); this._wings(body);
    if (this.noSplint) bones[BONE.SPLINT].makeScale(0, 0, 0); else bones[BONE.SPLINT].copy(this.wing[0]);
  }

  _legs(body) {
    const { pose: p, P, q, v } = this, L = this.shape.leg;
    for (let s = 0; s < 2; s++) {
      const hip = v.a.copy(P.hip); hip.x *= s ? 1 : -1; hip.applyMatrix4(body);
      const f = p.foot[s], up = v.b.copy(f).multiplyScalar(-1).normalize();                          // the sole follows the curve of the glass
      const sole = v.c.copy(f).addScaledVector(up, 0.0075);
      // ankle: tarsus leans back from the foot towards a point behind the hip
      const d = v.d.copy(hip); d.z += 0.026 + 0.03 * p.tuck; d.sub(sole).normalize();
      const len = Math.min(L.tarsus, Math.max(0.018, sole.distanceTo(hip) * 0.98));
      const ankle = v.d.multiplyScalar(len).add(sole);
      const T = v.a.copy(sole).sub(ankle).normalize();
      q.a.setFromUnitVectors(v.b.set(0, -1, 0), T);
      this.bones[BONE.TARSUS_L + s].compose(ankle, q.a, ONE);
      this.bones[BONE.TARSUS_L + s].multiply(this.m.makeScale(1, len / L.tarsus, 1));
      v.b.copy(f).multiplyScalar(-1).normalize(); if (p.tuck > 0) v.b.lerp(v.a.set(0, 0.35, 0.94), p.tuck).normalize();
      q.b.setFromUnitVectors(v.a.set(0, 1, 0), v.b); q.a.setFromAxisAngle(v.a.set(1, 0, 0), p.footPitch[s]); q.b.multiply(q.a);
      this.bones[BONE.FOOT_L + s].compose(f, q.b, ONE);
    }
  }

  _wings(body) {
    const { pose: p, q, v } = this, W = this.shape.wing, S = this.fit.S;
    for (let s = 0; s < 2; s++) {
      const k = p.open[s], fl = Math.min(1, k * 1.15), w = p.wrist[s];
      // joint angles in the wing plane: folded Z shape opening to a nearly straight arm
      const a1 = (91 + (12 - 91) * k) * D, a2 = (-50 + (-14 + 50) * k - w * 34) * D, a3 = (91 + (16 - 91) * k + w * 62) * D;
      const J = this.joint[s], H = this.hand[s];
      J.x = Math.cos(a1) * W.hum; J.y = Math.sin(a1) * W.hum; J.z = J.x + Math.cos(a2) * W.fore; J.w = J.y + Math.sin(a2) * W.fore;
      H.x = J.z + Math.cos(a3) * W.hand; H.y = J.w + Math.sin(a3) * W.hand; H.z = Math.max(0, k - w * 0.35 * k); H.w = p.bend[s];
      // shoulder: right-hand wing, then mirrored for the left
      q.a.setFromEuler(this.e.set(0.62 + p.twist[s], p.sweep[s], p.flap[s], 'ZYX')).multiply(this.spread[0]);        // 0.62: chord runs along the reared trunk
      q.b.copy(this.fit.folded).slerp(q.a, fl * fl * (3 - 2 * fl));
      const m = this.wing[s].compose(v.a.set(S.x * (1 - 0.12 * k), S.y + 0.018 * k, S.z - 0.004 * k), q.b, ONE).multiply(this.flipW);
      if (s === 0) m.premultiply(this.mirror);
      m.premultiply(body);
    }
  }
}
