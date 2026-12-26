// Small sets for the title screen and the story scenes: a torn piece of the course per
// world, with the ball resting near the origin and a bell gate behind it. And the geese.
import { BufferGeometry, Color, DoubleSide, DynamicDrawUsage, Float32BufferAttribute, InstancedBufferAttribute, InstancedMesh, Matrix4, MeshStandardMaterial, Quaternion, Vector3 } from 'three';

const M = { estuary: ['limestone', 'timber', 'slate'], canyon: ['sandstone', 'timber', 'terracotta'], storm: ['basalt', 'timber', 'marble'] };

export function diorama(world) {
  const [a, b, c] = M[world];
  return {
    id: `set-${world}`, time: 1e9, killY: -60, start: { pos: [0, 0.5, 0], yaw: 0 },
    parts: [
      { shape: 'poly', outline: [[-3.4, 2.6], [-2.2, 3.3], [1.4, 3], [3.2, 3.6], [3.6, 1], [3.1, -2], [3.5, -5], [-2.8, -5], [-3.7, -2.2], [-3.1, 0.4]], thick: 1.2, mat: a },
      { shape: 'box', size: [3.4, 0.35, 7], pos: [0.2, 0, -8.52], mat: b },
      { shape: 'box', size: [7, 1.1, 7], pos: [0.2, 0, -15.55], mat: a },
      { shape: 'track', points: [[0.2, 0, -19.06], [0.6, 0.3, -26], [5, 1.4, -33], [12, 2.5, -36]], width: 3.4, thick: 0.8, mat: c },
      { shape: 'box', size: [2.6, 0.7, 2.1], pos: [-7.5, -1.6, -6], rot: [9, 24, -14], mat: a },
      { shape: 'box', size: [1.7, 0.6, 2.9], pos: [7.8, 1.2, -9], rot: [-16, 50, 11], mat: a },
    ],
    feathers: [{ at: [1.6, 0.7, -3.4] }, { at: [-0.5, 0.75, -9] }, { at: [0.4, 0.75, -12] }],
    goals: [{ pos: [0.2, 0, -16.4], yaw: 0 }],
    route: [[0, 0.5, -10], [0.2, 0.5, -17]],
  };
}

// ---------------------------------------------------------------- grey geese

const lerp = (a, b, k) => a + (b - a) * k;
/** One greylag, 0.85 m from bill to tail, flying along -Z. aWing = (share of the half span, how far behind the shoulder line); zero on the body. */
function gooseGeometry() {
  const P = [], C = [], W = [], I = [], col = new Color();
  const put = (x, y, z, c, s = 0, h = 0) => { P.push(x, y, z); col.set(c); C.push(col.r, col.g, col.b); W.push(s, h); return P.length / 3 - 1; };
  // body, neck and head: rings along z [z, height of the middle, half width, half height, colour above, colour below]
  const R = [
    [-0.475, 0.012, 0.004, 0.004, '#c98a5a', '#c98a5a'], [-0.45, 0.014, 0.014, 0.012, '#c98a5a', '#c98a5a'], [-0.415, 0.022, 0.020, 0.022, '#c08555', '#c08555'], [-0.40, 0.026, 0.027, 0.032, '#75695b', '#7d7264'],
    [-0.365, 0.028, 0.034, 0.039, '#6f6558', '#7d7264'], [-0.33, 0.020, 0.028, 0.032, '#6f6558', '#81776a'], [-0.26, 0.008, 0.026, 0.028, '#71675b', '#857b6e'], [-0.18, -0.002, 0.034, 0.036, '#736a5e', '#8b8276'],
    [-0.11, -0.010, 0.062, 0.062, '#6e665b', '#958d82'], [-0.03, -0.014, 0.088, 0.086, '#665f56', '#9b9489'], [0.07, -0.014, 0.096, 0.094, '#5f5951', '#a19a90'], [0.18, -0.008, 0.082, 0.080, '#5b554e', '#c9c6c0'],
    [0.27, 0.000, 0.054, 0.052, '#8f8c88', '#ebe9e5'], [0.33, 0.006, 0.040, 0.026, '#e0deda', '#efeeeb'], [0.40, 0.008, 0.052, 0.008, '#6a645c', '#dcdad6'], [0.425, 0.008, 0.044, 0.003, '#e6e4e0', '#e6e4e0'],
  ];
  const n = 12;
  R.forEach(([z, y, w, h, up, low], j) => {
    for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2, s = Math.sin(a), k = 0.5 - 0.5 * Math.min(1, Math.max(-1, s * 1.6 + 0.2)); put(Math.cos(a) * w, y + s * h, z, new Color(up).lerp(new Color(low), k)); }
    if (j) for (let i = 0; i < n; i++) { const a = (j - 1) * n + i, b = (j - 1) * n + (i + 1) % n; I.push(a, b, a + n, b, b + n, a + n); }
  });
  // wings: pale forewing, dark flight feathers, the outer ones standing apart like fingers
  const NS = 16, chord = (s) => (s < 0.5 ? lerp(0.235, 0.225, s * 2) : lerp(0.225, 0.075, Math.pow((s - 0.5) * 2, 1.5))), lead = (s) => (s < 0.45 ? -0.055 - 0.085 * Math.sin(s / 0.45 * 1.57) : lerp(-0.14, 0.045, Math.pow((s - 0.45) / 0.55, 1.35)));
  for (const side of [-1, 1]) {
    const base = P.length / 3;
    for (let i = 0; i <= NS; i++) {
      const s = i / NS, x = side * (0.055 + 0.765 * s), c = chord(s), l = lead(s), frayed = s > 0.55 ? (i % 2 ? 0.05 : -0.012) * (s - 0.4) * 1.4 : 0;
      for (let j = 0; j <= 4; j++) {
        const t = [0, 0.14, 0.42, 0.62, 1][j], z = l + c * t - (j === 4 ? frayed : 0), camber = 0.03 * Math.sin(Math.PI * Math.pow(t, 0.6)) * (1 - 0.6 * s);
        put(x, 0.045 + camber, z, j < 2 ? '#a9adad' : j === 2 ? (s > 0.5 ? '#7f7f7c' : '#8d8880') : '#34302c', side * s, t);
        if (i && j) { const q = base + i * 5 + j; if (side > 0) I.push(q - 6, q - 5, q, q - 6, q, q - 1); else I.push(q - 6, q, q - 5, q - 6, q - 1, q); }
      }
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(P, 3)); g.setAttribute('color', new Float32BufferAttribute(C, 3)); g.setAttribute('aWing', new Float32BufferAttribute(W, 2)); g.setIndex(I); g.computeVertexNormals();
  return g;
}

/** A flock in skeins. place(t) puts every bird where it belongs t seconds into the flight; the wings beat on their own clock. */
export class Geese {
  constructor(n = 54, scale = 1.05) {
    this.n = n; this.scale = scale; this.u = { uBeat: { value: 0 } };
    let s = 77; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    // Three skeins, each a lopsided V; a bird flies in the upwash off the tip of the one ahead.
    this.seat = []; const skeins = [[0, 0, 0, 23, 0.62], [-17, 5, 15, 17, 0.35], [15, -4, 25, 14, 0.7]];
    for (const [x, y, z, m, split] of skeins) { let a = 0, b = 0; for (let i = 0; i < m && this.seat.length < n; i++) { const left = i && rnd() < split, j = i ? (left ? ++a : ++b) : 0, d = left ? -1 : 1; this.seat.push([x + d * j * 1.45 + (rnd() - 0.5) * 0.6, y + (rnd() - 0.5) * 0.7 + j * 0.05, z + j * 1.5 + (rnd() - 0.5) * 0.7, rnd() * 6.28, rnd()]); } }
    this.n = this.seat.length;
    const mat = new MeshStandardMaterial({ vertexColors: true, roughness: 0.86, side: DoubleSide });
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, this.u);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
        attribute vec2 aWing, aBeat; uniform float uBeat;
        // The arm beats from the shoulder; the hand follows late and folds a little on the way up.
        vec3 beat(vec3 p) {
          float s = abs(aWing.x), a = uBeat * (0.93 + 0.14 * aBeat.y) + aBeat.x; if (s < 1e-4) return p + vec3(0.0, -0.018 * sin(a), 0.0);
          float w = s * 0.765, k1 = 0.10 + 0.52 * sin(a), k2 = k1 + 0.42 * sin(a - 0.95) + 0.10, arm = min(w, 0.36), hand = max(0.0, w - 0.36);
          float x = arm * cos(k1) + hand * cos(k2), y = arm * sin(k1) + hand * sin(k2), up = max(0.0, cos(a));
          return vec3(sign(p.x) * (0.055 + x), p.y + y - 0.018 * sin(a) - (aWing.y - 0.2) * 0.10 * cos(a) * s, p.z + up * 0.07 * s * s);
        }`)
        .replace('#include <beginnormal_vertex>', `vec3 objectNormal = normal; if (abs(aWing.x) > 1e-4) { float da = 0.02; vec3 b0 = beat(position), bx = beat(position) - vec3(sign(position.x) * 0.055, 0.0, 0.0); vec2 r = normalize(vec2(abs(bx.x), bx.y - 0.045)); objectNormal = normalize(vec3(-sign(position.x) * r.y, r.x, 0.0) + 0.6 * vec3(normal.x, 0.0, normal.z)) * (normal.y < 0.0 ? -1.0 : 1.0); }`)
        .replace('#include <begin_vertex>', 'vec3 transformed = beat(position);');
    };
    mat.customProgramCacheKey = () => 'geese';
    this.mesh = new InstancedMesh(gooseGeometry(), mat, this.n); this.mesh.name = 'geese'; this.mesh.frustumCulled = false; this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.geometry.setAttribute('aBeat', new InstancedBufferAttribute(new Float32Array(this.seat.flatMap((q) => [q[3], q[4]])), 2));
    this.m = new Matrix4(); this.q = new Quaternion(); this.p = new Vector3(); this.f = new Vector3(); this.sc = new Vector3(); this.e = new Matrix4();
  }

  /** origin: where the leader is at t = 0; heading: way of travel (unit vector); speed in m/s; t: seconds. */
  place(origin, heading, speed, t) {
    const { m, p, f, e } = this, up = UP, right = this.r ??= new Vector3();
    f.copy(heading).normalize(); right.crossVectors(f, up).normalize();
    e.lookAt(ZERO, f, up); this.q.setFromRotationMatrix(e);
    this.u.uBeat.value = t * 19;
    for (let i = 0; i < this.n; i++) {
      const [x, y, z, ph, own] = this.seat[i], drift = Math.sin(t * 0.7 + ph) * 0.35, bob = Math.sin(t * 0.9 + ph * 2) * 0.22;
      p.copy(origin).addScaledVector(f, speed * t - z + Math.sin(t * 0.5 + ph) * 0.4).addScaledVector(right, x + drift); p.y += y + bob;
      m.compose(p, this.q, this.sc.setScalar(this.scale * (0.94 + 0.12 * own))); this.mesh.setMatrixAt(i, m);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose() { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); this.mesh.material.dispose(); this.mesh.dispose(); }
}
const UP = new Vector3(0, 1, 0), ZERO = new Vector3();
