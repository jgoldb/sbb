// The pier, seen along its deck from the end that still stands. The wind comes down it towards the lens and takes it to pieces: boards, posts, the bell,
// and from the chapel on the rock behind, the roof. The last thing past the lens shuts it.
import * as THREE from 'three';
import { gale, dice } from '../sets/gale.js';
import { hash, wander, ease } from '../rig.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

const T0 = 41, DECK = 5.6, W = 4.2, LAMP = [-96, 74, -470], D = Math.PI / 180, V = (x, y, z) => new THREE.Vector3(x, y, z), clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), S = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
let G, beam, moonlight, parts, bell, frame, water;
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), P = V(), ONE = V(1, 1, 1), NONE = new THREE.Matrix4().makeScale(0, 0, 0), E = new THREE.Euler();

/** A length of sawn timber along x, worn out of true, the grain running along it. ragged: how torn the ends are. */
function plank(w, h, d, seed, ragged = 0, seg = 10, warp = 1) {
  const g = new THREE.BoxGeometry(w, h, d, seg, 1, 2), p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv, du = hash(seed) * 9, dv = hash(seed + 3) * 9;
  for (let i = 0; i < p.count; i++) { let x = p.getX(i), y = p.getY(i), z = p.getZ(i); const nx = Math.abs(n.getX(i)), ny = Math.abs(n.getY(i)); if (nx > 0.5) uv.setXY(i, z + du, y + dv); else uv.setXY(i, x + du, (ny > 0.5 ? z : y) + dv);
    const k = Math.round(x * 7), end = Math.abs(x) > w / 2 - 1e-3 ? Math.sign(x) : 0; y += (hash(k + seed) - 0.5) * h * 0.18 * warp; z += (hash(k + seed + 40) - 0.5) * d * 0.07 * warp; if (end) x += end * ragged * (hash(Math.round(z * 31) + Math.round(y * 57) + seed + end) - 0.55) * w * 0.12; p.setXYZ(i, x, y, z); }
  g.computeVertexNormals(); return g;
}
const up = (g) => { g.rotateZ(Math.PI / 2); return g; };

/** Something that is torn off at t0 and flies past the lens. place(tau) -> matrix. */
class Loose {
  constructor(o) { Object.assign(this, { turns: 9, rattle: 0.5, hinge: 0.16, dur: 1.2, lift: 1.4, curl: 0 }, o); this.axis = V(...(o.axis ?? [1, 0.25, 0.1])).normalize(); }
  at(t, m) {
    const s = this, tau = t - s.t0, r = s.rattle * S(-0.7, 0, tau) * (tau < 0 ? 1 : 0); Q.copy(s.q);
    if (tau <= 0 && s.unseen) return m.copy(NONE); if (tau <= 0) { if (r > 0) { const a = Math.sin(t * 61 + s.seed * 9) * Math.sin(t * 23 + s.seed); Q2.setFromAxisAngle(V(0, 0, 1), a * 0.045 * r); Q.premultiply(Q2); P.copy(s.p); P.y += Math.abs(a) * 0.06 * r; } else P.copy(s.p); return m.compose(P, Q, ONE); }
    // one end comes up first and the other holds for a moment
    const h = clamp(tau / s.hinge), a = h * h * s.open; Q2.setFromAxisAngle(V(0, 0, 1), a * s.side); Q.premultiply(Q2); P.copy(s.p); P.x += s.side * -s.half * (1 - Math.cos(a)) * -1 * 0; P.y += Math.sin(a) * s.half;
    const f = Math.max(0, tau - s.hinge * 0.6), k = f / s.dur, u = k < 1 ? Math.pow(k, 1.75) : 1 + 1.75 * (k - 1); if (f > 0) { P.x += (s.to.x - s.p.x) * u + s.curl * Math.sin(Math.min(k, 1) * Math.PI); P.y += (s.to.y - s.p.y) * u + s.lift * 4 * Math.max(-0.4, k * (1 - k)); P.z += (s.to.z - s.p.z) * u; const w = s.turns * (f + 0.25 * (Math.exp(-4 * f) - 1)); Q2.setFromAxisAngle(s.axis, w); Q.premultiply(Q2); }
    return m.compose(P, Q, ONE);
  }
}

// ---- the lens, and the bell that goes over in the light: both are asked for before the take too, so that nothing crosses the bell while it falls
const sagAt = (t) => ease(t, 4.7, 5.3) * 0.32 + ease(t, 5.9, 6.4) * 0.25, eyeAt = (t, o) => o.set(0.25, DECK + 1.12 - sagAt(t), 0.4 + 0.10 * t);
// The frame gives at FALL, the bell comes off it at LOOSE, lands on the deck at LAND, when the beam stands on it, jumps once and is over the side at EDGE.
const FALL = 4.14, LOOSE = 4.44, LAND = 4.84, EDGE = 5.27, BIG = 1.2, MID = V(0, -0.33 * BIG, 0), AT = V(1.02, DECK + 0.40, -6.75), OUT = V(2.26, DECK + 0.30, -6.45);
const hung = { p: V(), q: new THREE.Quaternion() }, swung = new THREE.Quaternion(), c0 = V(), HOOK = V();
function hook(t) {                                                 // where it is while it still hangs: the middle of the bell, and how it is turned
  const f = t - FALL, a = f > 0 ? Math.min(1.65, 2.1 * f * f + 0.2 * f) : 0.02 * Math.sin(t * 19) * S(0.8, FALL - 0.1, t), g = Math.max(0, f - 0.62);
  frame.position.set(0.95 + (f > 0 ? 0.3 * a : 0) + 3.2 * g, DECK + 0.03 + 1.2 * g - 7.5 * g * g, -7.9 + 3.0 * g * g + 1.2 * g); frame.rotation.set(g * 2.2, 0.35 + 0.4 * a, -a - g * 2.6);
  E.set(0.35 * Math.sin(t * 6.3 + 1), 0, (0.55 + 0.2 * S(3.2, FALL, t)) * Math.sin(t * 5.1) * S(0, 1.6, t) * (1 - S(0, 0.3, f)) + a * 0.7); hung.q.setFromEuler(E).premultiply(frame.quaternion);
  hung.p.copy(MID).applyQuaternion(hung.q).add(HOOK.set(0, 2.36, 0).applyQuaternion(frame.quaternion)).add(frame.position); return hung;
}
const GLOW = { value: 0 };                                           // what the lit deck and the spray throw back on the bell, and on nothing else
const brassy = (m) => { m.onBeforeCompile = (h) => { h.uniforms.uGlow = GLOW; h.fragmentShader = h.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uGlow;').replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  { vec3 L = normalize(vec3(-0.62, -0.42, 0.66)), e = normalize(vViewPosition); float d = max(dot(normal, L), 0.0), q = max(dot(reflect(-L, normal), e), 0.0); totalEmissiveRadiance += uGlow * vColor.rgb * (vec3(0.050, 0.026, 0.009) * (0.15 + d) + vec3(0.19, 0.098, 0.033) * pow(q, 7.0) + vec3(1.30, 0.88, 0.44) * pow(q, 60.0)); }`); }; return m; };
const lies = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.05, 0.42, -1.45, 'YXZ')), rolls = new THREE.Quaternion();
function hang(t) {
  if (t <= LOOSE) hook(t); else {
    hook(LOOSE); c0.copy(hung.p); swung.copy(hung.q); hook(t); const p = hung.p, D1 = LAND - LOOSE, D2 = EDGE - LAND;
    if (t < LAND) { const u = (t - LOOSE) / D1; p.lerpVectors(c0, AT, u); p.y = c0.y + (AT.y - c0.y) * (0.35 * u + 0.65 * u * u); hung.q.copy(swung).slerp(lies, u); }
    else { const u = (t - LAND) / D2, over = Math.max(0, t - EDGE); p.lerpVectors(AT, OUT, u); p.y = AT.y + (OUT.y - AT.y) * u + 4 * 0.26 * u * (1 - u); if (over) p.y = OUT.y - 2.6 * over - 4.9 * over * over; hung.q.copy(lies); rolls.setFromAxisAngle(V(0.05, 0.05, -1).normalize(), 3.6 * (t - LAND)); hung.q.premultiply(rolls); }
  }
  bell.quaternion.copy(hung.q); bell.position.copy(MID).applyQuaternion(hung.q).negate().add(hung.p); return hung.p;
}
/** Finds another way past the lens for whatever would cross the bell between a and b. axis, long: which way the piece lies and how far. */
function clearOf(parts, a = 4.0, b = 5.45) {
  const way = [], eye = V(), c = V(), d = V(), X = [V(1, 0, 0), V(0, 1, 0), V(0, 0, 1)]; let moved = 0; const left = [];
  for (let t = a; t <= b; t += 1 / 60) { const e = eyeAt(t, V()), p = hang(t).clone().sub(e), far = p.length(); way.push({ t, e, dir: p.normalize(), far }); }
  const hits = (o) => { let n = 0; for (const w of way) { if (w.t < o.t0 || w.t > o.t0 + o.dur * 1.9) continue; o.at(w.t, M); c.setFromMatrixPosition(M); d.copy(X[o.axis3]).transformDirection(M);
    for (let i = -4; i <= 4; i++) { eye.copy(c).addScaledVector(d, i / 4 * o.long).sub(w.e); const far = eye.length(); if (eye.z > -0.2) continue; const off = Math.acos(clamp(eye.dot(w.dir) / far, -1, 1)); if (off < 0.55 / w.far + 0.13 / far + (far < w.far ? 0.03 : 0)) { n++; break; } } } return n; };
  for (const { body: o } of parts) { if (!o.long || o.t0 > b || o.t0 + o.dur * 1.9 < a) continue; let n = hits(o); if (!n) continue; moved++; let best = { n, to: o.to, curl: o.curl, lift: o.lift, dur: o.dur }; const dur = o.dur;
    for (let k = 1; k < 160 && best.n; k++) { const h = (j) => hash(o.seed * 1.7 + k * 5.3 + j * 11.9), side = h(1) < 0.72 ? -1 : 1; o.to = V(side * ((o.axis3 ? 2.6 : 1.1) + 4.5 * h(2)), DECK + 0.2 + 3.6 * h(3), 1.5); o.curl = (h(4) - 0.5) * 5; o.lift = 0.2 + 2 * h(5); o.dur = dur * (0.8 + 0.5 * h(6)); n = hits(o); if (n < best.n) best = { n, to: o.to, curl: o.curl, lift: o.lift, dur: o.dur }; }
    Object.assign(o, { to: best.to, curl: best.curl, lift: best.lift, dur: best.dur }); if (best.n) left.push([+o.t0.toFixed(2), o.long, best.n]); }
  return { moved, left };
}

export default {
  world: 'estuary', mood: 0, sub: 20,
  async setup(F) {
    G = await gale(F, { wind: 172, hs: 8.4, peak: 74, seed: 11, lamp: LAMP, landTurn: -150, turn: 7.8, phase: 0, core: 0.012, gust: 27, race: 70, dense: 0.5, foamAt: [0, -100], spread: 130 });
    G.o.phase = Math.atan2(0 - LAMP[0], -(-8 - LAMP[2])) / D - (T0 + 0.95) * 360 / 7.8;
    F.look([0, 7, 0], [0, 6.6, -30], { fov: 40 }); await G.env(1.0);
    const g = F.g.materials, tim = g.get('timber', { joints: false }), slate = g.get('slate', { joints: false, side: THREE.DoubleSide }), stone = g.get('limestone'), brass = g.get('brass'), iron = g.get('iron'); g.setWeather({ wet: 1, dust: 0, frost: 0 }); await g.ready;
    const scene = F.scene, r = dice(5); parts = []; G.S.uSpume.value = 0.8;
    beam = new THREE.DirectionalLight(0xffd699, 0); beam.position.set(...LAMP); beam.castShadow = true; beam.shadow.mapSize.set(2048, 2048); Object.assign(beam.shadow.camera, { left: -11, right: 11, top: 13, bottom: -13, near: 430, far: 530 }); beam.shadow.normalBias = 0.015; beam.shadow.radius = 2; beam.target.position.set(0, DECK, -13); scene.add(beam, beam.target);
    moonlight = new THREE.DirectionalLight(0x9db9d8, 0.75); moonlight.position.set(-34, 30, 22); scene.add(moonlight); scene.fog = new THREE.FogExp2(0x0b1016, 0.006);
    // instanced pieces of a few shapes
    const kind = (geos, mat, n) => geos.map((geo) => { const m = new THREE.InstancedMesh(geo, mat, n); m.count = 0; m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); G.root.add(m); return m; });
    const put = (set, body) => { const m = set[(r() * set.length) | 0], i = m.count++; [body.axis3, body.long] = set.lies ?? [0, 0]; parts.push({ m, i, body }); return body; };
    const boards = kind([1, 2, 3, 4, 5, 6].map((s) => plank(W, 0.065, 0.235, s * 7, 0.25)), tim, 60), chips = kind([1, 2, 3].map((s) => plank(0.42, 0.022, 0.035, s * 5, 2.2, 4)), tim, 420), tiles = kind([1, 2, 3].map((s) => plank(0.44, 0.018, 0.62, s * 3, 0.10, 3)), slate, 420), posts = kind([1, 2].map((s) => up(plank(3.4, 0.27, 0.27, s * 11, 0.0, 6, 0.18))), tim, 20), stubs = kind([up(plank(9, 0.32, 0.32, 91, 0.35, 24, 0.3))], tim, 20), rails = kind([1, 2].map((s) => { const x = plank(5.9, 0.13, 0.085, s * 13, 0.3, 12, 0.5); x.rotateY(Math.PI / 2); return x; }), tim, 24), beams = kind([1, 2].map((s) => { const x = plank(5.95, 0.28, 0.2, s * 17, 0.35, 12, 0.3); x.rotateY(Math.PI / 2); return x; }), tim, 30);
    boards.lies = [0, W / 2]; posts.lies = [1, 1.7]; rails.lies = beams.lies = [2, 2.95]; chips.lies = [0, 0.2];
    // where things cross the plane of the lens: a ring around it, never through it
    const past = (i, min = 0.9, wide = 3.2) => { const a = hash(i * 3.3) * 6.283, d = min + hash(i * 7.1) * wide; return V(Math.cos(a) * d * 1.5, DECK + 1.2 + Math.abs(Math.sin(a)) * d * 0.9 - (Math.sin(a) < -0.5 ? 0.9 : 0), 1.5); };
    // ---- the deck. The tear runs down it towards the lens, in gusts
    const front = (z) => { const u = clamp((-z - 2.4) / 31); return 0.7 + 5.35 * Math.pow(1 - u, 0.82); }; let k = 0;
    for (let z = 4.5; z > -36; z -= 0.262, k++) {
      const near = z > -2.6, q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, (r() - 0.5) * 0.02, (r() - 0.5) * 0.008)); let t0 = near ? 99 : front(z); if (!near) { t0 = Math.max(0.7, t0 + (r() - 0.5) * 0.7); t0 = t0 - 0.10 * Math.sin(t0 * 7.5); }
      if (k === 52) t0 = 0.7;                                      // the first: in plain sight, on the mark
      const b = new Loose({ seed: k, p: V((r() - 0.5) * 0.10, DECK + (r() - 0.5) * 0.012, z), q, t0, half: W / 2, side: r() < 0.5 ? 1 : -1, open: 0.7 + r() * 0.6, hinge: 0.13 + r() * 0.14, dur: 0.55 + -z * 0.021 + r() * 0.2, to: past(k), lift: 0.3 + r() * r() * 1.7, curl: (r() - 0.5) * 3, turns: (6 + r() * 9) * (r() < 0.2 ? -1 : 1), axis: [1, (r() - 0.5) * 0.9, (r() - 0.5) * 0.9] }); put(boards, b);
      if (t0 < 90) for (let j = 0; j < 5; j++) put(chips, new Loose({ seed: k + j, rattle: 0, unseen: true, p: V((r() - 0.5) * W, DECK - 0.05, z), q: new THREE.Quaternion().setFromEuler(E.set(r() * 6, r() * 6, r() * 6)), t0: t0 + r() * 0.12, half: 0, side: 1, open: 0, hinge: 0.02, dur: 0.6 + -z * 0.024 + r() * 0.4, to: past(k * 11 + j, 0.5, 4), lift: 0.5 + r() * 2.4, turns: 18 + r() * 20, axis: [r(), r(), r()] }));
    }
    // ---- posts, rails, beams
    const bays = [-33, -27, -21, -15, -9, -3, 3], snap = [1.1, 1.9, 2.85, 3.75, 4.75, 99, 99];
    bays.forEach((z, i) => { for (const s of [-1, 1]) { const t0 = snap[i] + (s > 0 ? 0.12 : 0), q = new THREE.Quaternion().setFromEuler(new THREE.Euler((r() - 0.5) * 0.05, r(), (r() - 0.5) * 0.05)); put(posts, new Loose({ seed: i * 9 + s, rattle: 1.2, p: V(s * 2.02, DECK - 0.35, z), q, t0, half: 0.6, side: -s, open: 0.75, hinge: 0.34, dur: 0.95 + -z * 0.02, to: V(s * (3.2 + r() * 2.5), DECK - 0.4 + r() * 2, 2), lift: 0.5, turns: 5 + r() * 3, axis: [1, 0.4 * s, 0.5] })); const st = new Loose({ seed: i, rattle: 0, p: V(s * 2.02, DECK - 6.4, z), q, t0: 99 }); put(stubs, st);
      if (i < 6) for (const h of [0.98, 0.52]) put(rails, new Loose({ seed: i * 5 + h, rattle: 1.5, p: V(s * 2.02, DECK + h, z + 3), q: new THREE.Quaternion(), t0: i === 5 ? 99 : snap[i] - 0.25 + r() * 0.4, half: 0.3, side: s, open: 0.5, hinge: 0.2, dur: 0.8 + -z * 0.02, to: V(s * (1.9 + r() * 2.4), DECK + 0.7 + r() * 2.0, 1.5), lift: 0.5 + r() * 0.6, turns: 7 + r() * 5, axis: [0.3, 1, 0.5 * s] })); }
      if (i < 6) for (const x of [-1.6, 0, 1.6]) put(beams, new Loose({ seed: i * 3 + x, rattle: 0.4, p: V(x, DECK - 0.19, z + 3), q: new THREE.Quaternion(), t0: i === 5 ? 99 : snap[i] + 0.55 + r() * 0.5, half: 0.5, side: x < 0 ? 1 : -1, open: 0.5, hinge: 0.3, dur: 1.2 + -z * 0.02, to: V((r() - 0.5) * 7, DECK - 2.6 - r() * 1.5, 2), lift: 0.4, turns: 3 + r() * 3, axis: [1, 0.2, 0.2] })); });
    // ---- the chapel on its rock, its long side to us
    const C = V(-10.5, DECK + 3.4, -45), LEN = 13, DEP = 7, H = 3.9, RISE = 4.6, cg = new THREE.Group(); cg.position.copy(C); cg.rotation.y = 0.16; G.root.add(cg); const solid = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = false; m.receiveShadow = false; cg.add(m); return m; };
    const metres = (geo) => { const p = geo.attributes.position, n = geo.attributes.normal, u = geo.attributes.uv; for (let i = 0; i < p.count; i++) { const a = Math.abs(n.getX(i)), b = Math.abs(n.getY(i)); u.setXY(i, a > 0.6 ? p.getZ(i) : p.getX(i), b > 0.6 ? p.getZ(i) : p.getY(i)); } return geo; }, dark = new THREE.MeshStandardMaterial({ color: 0x05070a, roughness: 0.4 });
    solid(metres(new THREE.BoxGeometry(LEN, H + 6, DEP)), stone, 0, H / 2 - 3, 0); { const s = new THREE.Shape([new THREE.Vector2(-DEP / 2, 0), new THREE.Vector2(DEP / 2, 0), new THREE.Vector2(0, RISE)]); for (const x of [-LEN / 2, LEN / 2 - 0.6]) { const e = metres(new THREE.ExtrudeGeometry(s, { depth: 0.6, bevelEnabled: false }).rotateY(Math.PI / 2)); solid(e, stone, x, H, 0); } }
    for (const x of [-4.2, -1.4, 1.4, 4.2]) { solid(new THREE.BoxGeometry(0.75, 1.9, 0.12), dark, x, 1.9, DEP / 2 + 0.01); solid(metres(new THREE.BoxGeometry(1.05, 0.22, 0.3)), stone, x, 0.85, DEP / 2 + 0.05); }
    { const b = solid(metres(new THREE.BoxGeometry(0.55, 3.0, 0.7)), stone, LEN / 2 - 0.3, H + RISE + 0.3, -0.85); b.clone(); const c = b.clone(); c.position.z = 0.85; cg.add(c); solid(metres(new THREE.BoxGeometry(0.75, 0.4, 2.7)), stone, LEN / 2 - 0.3, H + RISE + 1.9, 0); }
    const pitch = Math.atan2(RISE, DEP / 2), run = Math.hypot(RISE, DEP / 2); for (const s of [-1, 1]) for (let i = 0; i < 9; i++) { const m = solid(plank(0.13, 0.16, run, i + 5, 0, 2, 0.2), tim, -LEN / 2 + 0.7 + i * (LEN - 1.4) / 8, H + RISE / 2 - 0.16, s * DEP / 4); m.rotation.x = s * pitch; } for (let i = 0; i < 9; i++) { const m = solid(plank(LEN - 0.4, 0.05, 0.10, i, 0.05), tim, 0, 0, 0), v = (i + 0.5) / 9; m.position.set(0, H + RISE * (1 - v) - 0.05, DEP / 2 * v); m.rotation.x = pitch; }
    cg.updateMatrixWorld(true); const cq = new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, 0, 0)).premultiply(cg.quaternion); let n = 0;
    for (let row = 0; row < 12; row++) for (let c = 0; c < 30; c++, n++) { const v = (row + 0.5) / 12, x = -LEN / 2 + 0.2 + (c + (row % 2) * 0.5) * 0.425; if (x > LEN / 2 - 0.2) continue; const p = V(x, H + RISE * (1 - v) + 0.06 + 0.02 * r(), DEP / 2 * v + 0.05).applyMatrix4(cg.matrixWorld), t0 = 0.9 + 4.6 * Math.pow(clamp((x + LEN / 2) / LEN * 0.72 + v * 0.22 + (r() - 0.5) * 0.24), 0.9);
      put(tiles, new Loose({ seed: n, rattle: 1, p, q: cq.clone(), t0, half: 0.2, side: 1, open: 0.8, hinge: 0.1, dur: 1.35 + r() * 0.6, to: (() => { const a = 0.15 + r() * 2.9, d = 1.5 + r() * r() * 6; return V(0.25 + Math.cos(a) * d * 1.3, DECK + 0.9 + Math.sin(a) * d, 2); })(), lift: 1.5 + r() * 3.5, curl: (r() - 0.5) * 5, turns: 10 + r() * 16, axis: [r() - 0.5, r() - 0.5, r() - 0.5] })); }
    { let rock = new THREE.IcosahedronGeometry(1, 60); rock.deleteAttribute("normal"); rock.deleteAttribute("uv"); rock = mergeVertices(rock, 1e-4); rock.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array(rock.attributes.position.count * 2), 2)); const p = rock.attributes.position; const f = (x, y, z) => Math.sin(x * 3.1 + y * 2) * Math.sin(y * 4.3 + z) * 0.5 + Math.sin(x * 9 + z * 7) * Math.sin(y * 11 - z * 5) * 0.22 + Math.sin(x * 23 + y * 17) * Math.sin(z * 21 - y * 9) * 0.1 + Math.abs(Math.sin(x * 41 + z * 13 + y * 5)) * Math.sin(y * 37 + x * 19) * 0.07; for (let i = 0; i < p.count; i++) { let x = p.getX(i), y = p.getY(i), z = p.getZ(i); const k = 1 + 0.20 * f(x, y, z), top = Math.min(y * 14 * k, 9 + 0.8 * f(x * 3, 1, z * 3)); p.setXYZ(i, x * 24 * k, top, z * 12 * k); } rock.computeVertexNormals(); const u = rock.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, p.getX(i) + p.getZ(i) * 0.5, p.getY(i)); const m = new THREE.Mesh(rock, g.get('limestone', { joints: false, color: 0x5a5c60 })); m.position.set(C.x + 1, 0.2, C.z - 1); G.root.add(m); }
    // ---- the bell of the pier in its frame
    frame = new THREE.Group(); bell = new THREE.Group(); const wood = (w, a, b, s, x, y, z, rz = 0) => { const m = new THREE.Mesh(plank(w, a, b, s, 0.05), tim); m.position.set(x, y, z); m.rotation.z = rz; m.castShadow = m.receiveShadow = true; frame.add(m); };
    for (const s of [-1, 1]) { wood(2.5, 0.17, 0.17, 21 + s, s * 0.62, 1.25, 0, Math.PI / 2 + s * 0.06); wood(1.1, 0.10, 0.10, 31 + s, s * 0.40, 2.12, 0, s * -0.8); } wood(1.75, 0.18, 0.2, 41, 0, 2.52, 0); { const q = new THREE.Mesh(plank(2.0, 0.05, 0.55, 44, 0.02), slate); q.position.set(0, 2.72, 0); q.rotation.x = 0.12; frame.add(q); }
    { const pts = [[0.0, 0], [0.10, 0], [0.13, -0.03], [0.17, -0.10], [0.20, -0.25], [0.235, -0.40], [0.30, -0.52], [0.36, -0.60], [0.355, -0.63], [0.31, -0.60], [0.2, -0.40], [0.15, -0.15], [0.0, -0.06]].map(([a, b]) => new THREE.Vector2(a, b)), l = new THREE.LatheGeometry(pts, 56), dim = [1, 1, 1, 1, 1, 1, 1, 1, 1, 0.55, 0.16, 0.06, 0.03]; l.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: 57 * 13 * 3 }, (_, i) => dim[((i / 3) | 0) % 13]), 3)); const m = new THREE.Mesh(l, brassy(new THREE.MeshStandardMaterial({ color: 0x8a6234, metalness: 0.88, roughness: 0.38, vertexColors: true, side: THREE.DoubleSide }))); m.castShadow = true; bell.add(m); const c = new THREE.Mesh(new THREE.SphereGeometry(0.075, 16, 12), iron); c.position.y = -0.58; bell.add(c); bell.scale.setScalar(BIG); G.root.add(bell); }
    G.root.add(frame); this.cleared = clearOf(parts);
    // ---- the board that shuts the lens
    water = G.bursts([{ x: -5.5, y: 1.5, z: -17, t: T0 + 0.35, across: 7, along: 9, up: 17, wind: 0.5 }, { x: 5, y: 1.5, z: -12, t: T0 + 2.05, across: 6, along: 8, up: 19, wind: 0.6 }, { x: 0, y: 1.5, z: -26, t: T0 + 3.0, across: 14, along: 6, up: 21, wind: 0.7 }, { x: -4.5, y: 1.5, z: -8, t: T0 + 4.15, across: 6, along: 6, up: 18, wind: 0.55 }, { x: 1.5, y: 1.0, z: -13, t: T0 + 5.1, across: 9, along: 6, up: 20, wind: 0.8 }, { x: -12, y: 2, z: -40, t: T0 + 1.2, across: 20, along: 5, up: 20, wind: 0.6 }, { x: -6, y: 2, z: -41, t: T0 + 4.4, across: 22, along: 5, up: 22, wind: 0.6 }, { x: 10, y: 1.5, z: -24, t: T0 + 5.6, across: 10, along: 8, up: 18, wind: 0.7 }], 16000);
    this.lid = new THREE.Mesh(plank(7.5, 0.10, 2.6, 71, 0.15), new THREE.MeshStandardMaterial({ color: 0x020202, roughness: 1 })); G.root.add(this.lid);
  },
  start() { G.warm(T0); },
  frame(F, t, dt) {
    const T = T0 + t, sag = sagAt(t), jolt = [0.72, 2.85, 3.75, 4.75, 5.95].reduce((a, h) => a + (t > h ? Math.exp(-(t - h) * 5) * Math.sin((t - h) * 41) : 0), 0);
    F.look([0.25 + 0.03 * wander(t * 3, 2), DECK + 1.12 - sag + jolt * 0.05, 0.4 + 0.10 * t], [-1.6 + 0.12 * t, DECK + 2.0 - sag * 1.6 + jolt * 0.10, -20], { fov: 41, hand: 1.6, roll: -2 - 5 * ease(t, 4.7, 5.4) + jolt * 0.9, seed: 8 });
    for (const p of parts) p.m.setMatrixAt(p.i, t > p.body.t0 + (p.body.dur ?? 9) * 1.9 ? NONE : p.body.at(t, M)); for (const m of new Set(parts.map((p) => p.m))) m.instanceMatrix.needsUpdate = true;
    hang(t);                                          // the bell rocks, its frame goes over the side
    { const u = (t - 6.18) / 0.62, x = this.lid; x.visible = u > 0; if (u > 0) { const k = Math.pow(clamp(u), 1.5); x.position.set(-2.2 + 2.35 * k, DECK - 0.4 + 1.35 * k + 0.6 * Math.sin(k * Math.PI), -14 + 14.02 * k); x.rotation.set(-1.0 + 2.55 * k, 0.4 * (1 - k), 2.2 * (1 - k)); } }
    const I = G.S.uBeam.value * (() => { const a = G.armAt(0, -8); return Math.exp(-a * a / 0.018) + 0.10 * Math.exp(-a * a / 0.12); })(); beam.intensity = 4.2 * I; { const a = G.armAt(0, -8); GLOW.value = G.S.uBeam.value * (0.05 + Math.exp(-a * a / 0.06)) * S(FALL - 0.6, LOOSE, t); } F.scene.fog.color.setRGB(0.010 + 0.05 * I, 0.0145 + 0.045 * I, 0.020 + 0.036 * I);
    G.update(T, t > 0 ? dt : 0); F.grade.gain = 1.32; F.grade.contrast = 1.22; F.fade = t > 6.82 ? 1 : 0;
  },
};
