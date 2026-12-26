// Greylag geese on foot, resting where they came down. Drawn only: nothing collides with them.
// def.geese = { yaw, scale, birds: [{ at: [x, y, z], yaw, pose: 'stand' | 'alert' | 'one' | 'sit' | 'tuck' | 'graze', walk: metres, rim: [x, z, r] }] }
//   at: on or near any drawn surface, the feet find it (within 0.8). yaw in degrees, 0 = -Z, which is south here and the way everyone is going.
//   walk: goes that far, waits, turns and comes back. rim: the round floor it shares with the ball; it steps aside when the ball comes close.
// One instanced mesh. The bodies are rigid; necks are bent along a curve in the vertex shader from a few numbers per bird.
import { BufferGeometry, Color, DoubleSide, DynamicDrawUsage, Float32BufferAttribute, InstancedBufferAttribute, InstancedMesh, Matrix4, MeshDepthMaterial, MeshStandardMaterial, Quaternion, RGBADepthPacking, Vector3 } from 'three';

const lerp = (a, b, k) => a + (b - a) * k, clamp = (x, a, b) => Math.min(b, Math.max(a, x)), ss = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const dice = (a) => () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const BODY = 0, NECK = 1, HEAD = 2, WING = 3, LEFT = 4, RIGHT = 5, HIP = 0.222;

// Trunk from breast to tail, metres, feet at y = 0: [z, middle, half width, up, down, colour above, colour below]
const TRUNK = [
  [-0.278, 0.312, 0.0003, 0.0003, 0.0003, '#8c8071', '#8c8071'], [-0.271, 0.312, 0.040, 0.046, 0.044, '#8a7e6f', '#90857a'], [-0.247, 0.312, 0.074, 0.084, 0.080, '#887c6d', '#968b7d'], [-0.200, 0.312, 0.101, 0.106, 0.106, '#83776a', '#9c9183'],
  [-0.140, 0.310, 0.118, 0.110, 0.121, '#6d6256', '#a39889'], [-0.060, 0.307, 0.125, 0.113, 0.127, '#645a4f', '#a99f91'], [0.030, 0.306, 0.123, 0.110, 0.124, '#5f564b', '#a89d8f'], [0.110, 0.309, 0.113, 0.101, 0.110, '#5e554b', '#b3aa9d'],
  [0.180, 0.315, 0.096, 0.088, 0.088, '#635a50', '#d6d0c6'], [0.240, 0.324, 0.074, 0.070, 0.062, '#7f7a72', '#edeae4'], [0.290, 0.333, 0.055, 0.050, 0.042, '#d9d5cd', '#f0eeea'], [0.330, 0.340, 0.050, 0.030, 0.026, '#dedbd4', '#efedea'],
  [0.350, 0.343, 0.052, 0.022, 0.018, '#6f6961', '#dcd8d1'], [0.410, 0.348, 0.056, 0.012, 0.010, '#605a52', '#b8b2a9'], [0.450, 0.350, 0.054, 0.007, 0.006, '#e3e0da', '#e6e3de'], [0.468, 0.351, 0.046, 0.002, 0.002, '#ebe8e3', '#ebe8e3'],
];
const trunkAt = (z) => { let i = 1; while (i < TRUNK.length - 1 && TRUNK[i][0] < z) i++; const a = TRUNK[i - 1], b = TRUNK[i], k = clamp((z - a[0]) / (b[0] - a[0]), 0, 1), s = k * k * (3 - 2 * k) * 0.35 + k * 0.65; return [1, 2, 3, 4].map((j) => lerp(a[j], b[j], s)); };

function gooseGeometry(fine) {
  const P = [], C = [], K = [], I = [], col = new Color(), low = new Color(), at = () => P.length / 3;
  const put = (x, y, z, c, part, u = 0, pu = 0, pv = 0) => { P.push(x, y, z); C.push(c.r, c.g, c.b); K.push(part, u, pu, pv); return at() - 1; };
  const skin = (base, rows, n, closed) => { for (let j = 1; j < rows; j++) for (let i = 0; i < (closed ? n : n - 1); i++) { const a = base + (j - 1) * n + i, b = base + (j - 1) * n + (i + 1) % n; I.push(a, b, a + n, b, b + n, a + n); } };
  const N = fine ? 20 : 12;
  { const base = at(); let run = 0; // trunk
    for (const [z, y, w, u, d, top, under] of TRUNK) { for (let i = 0; i < N; i++) { const a = (i / N) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), k = ss(-0.55, 0.35, s); put(c * w, y + s * (s > 0 ? u : d), z, col.set(under).lerp(low.set(top), k), BODY, 0, z, Math.atan2(Math.abs(c), -s) * Math.max(w, 0.03)); } run++; }
    skin(base, run, N, true); }
  { const base = at(), rows = fine ? 17 : 9, n = fine ? 14 : 9; // neck: x, y are offsets across the curve, u runs along it
    for (let j = 0; j < rows; j++) { const u = j / (rows - 1), r = 0.0275 + 0.055 * Math.pow(1 - u, 2.6) + 0.004 * ss(0.5, 0, u); for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2, front = 0.5 - 0.5 * Math.sin(a); put(Math.cos(a) * r, Math.sin(a) * r * 1.06, 0, col.set('#7d7163').lerp(low.set('#9b8f80'), front * (1 - 0.6 * u)).lerp(low.set('#93887a'), 1 - ss(0.3, 0.85, u)), NECK, u, a, u * 0.42); } }
    skin(base, rows, n, true); }
  { const n = fine ? 14 : 9, F = '#7a6c5d', B = '#d0752f', T = '#e6d3bb'; // head and bill, looking along -z from the end of the neck
    const rings = [[0.040, -0.004, 0.003, 0.003, F], [0.033, -0.002, 0.018, 0.019, F], [0.014, 0.003, 0.0265, 0.0275, F], [-0.008, 0.005, 0.0275, 0.0285, F], [-0.028, 0.002, 0.0235, 0.0255, F], [-0.045, -0.002, 0.0185, 0.0215, F], [-0.046, -0.002, 0.0180, 0.0210, B], [-0.060, -0.006, 0.0155, 0.0165, B], [-0.080, -0.011, 0.0125, 0.0105, B], [-0.095, -0.014, 0.0095, 0.0070, B], [-0.0955, -0.014, 0.0092, 0.0068, T], [-0.104, -0.017, 0.0020, 0.0020, T]], base = at();
    for (const [z, y, w, h, c] of rings) for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; put(Math.cos(a) * w, y + Math.sin(a) * h, z, col.set(c), HEAD, c === F ? 0 : 1, Math.cos(a), z); }
    skin(base, rings.length, n, true);
    for (const s of [-1, 1]) for (const [r, out, c] of [[0.0074, 0.0205, '#b9662c'], [0.0060, 0.0228, '#0d0a08']]) { const e = at(), m = 7; for (let j = 0; j <= 3; j++) for (let i = 0; i < m; i++) { const a = (i / m) * 6.283, q = (j / 3) * 1.57; put(s * (out + Math.cos(q) * r * 0.75), 0.0115 + Math.sin(a) * Math.sin(q) * r, -0.016 + Math.cos(a) * Math.sin(q) * r, col.set(c), HEAD, 2); } skin(e, 4, m, true); } }
  { const rows = fine ? 24 : 13, n = fine ? 9 : 6; // folded wings, lying on the trunk like two shells
    for (const side of [-1, 1]) {
      const base = at();
      for (let j = 0; j < rows; j++) {
        const s = j / (rows - 1), z = lerp(-0.182, 0.432, s), [y, w, u, d] = trunkAt(z), hang = ss(0.62, 1, s);
        const top = lerp(40, 82, ss(0, 0.2, s)) + 4 * s, bottom = s < 0.35 ? lerp(34, -20, Math.sin(Math.min(1, s / 0.3) * 1.57)) : lerp(-20, 66, ss(0.35, 1, s) ** 1.3), off = 0.006 + 0.013 * ss(0, 0.12, s) * (1 - 0.6 * s);
        const W = Math.max(w, 0.045 * (1 - 0.45 * hang)), H = Math.max(u, 0.036), mid = lerp(y, 0.338, hang);
        for (let i = 0; i < n + 1; i++) {
          const t = Math.min(1, i / (n - 1)), a = (lerp(top, bottom, t) * Math.PI) / 180, lip = i === n ? 0 : 1, puff = off * lip * (0.75 + 0.5 * Math.sin(Math.PI * Math.min(1, t * 1.02)));
          const c = Math.cos(a), q = Math.sin(a), x = side * (c * (W + puff) - (hang > 0 ? 0.010 * hang : 0)), yy = mid + q * ((q > 0 ? H : d) + puff) + (side > 0 ? 0.004 * hang : 0);
          const dark = ss(0.60, 0.80, s), blade = ss(0.86, 1, t) * ss(0.12, 0.3, s) * (1 - ss(0.72, 0.85, s));
          col.set('#6b6156').lerp(low.set('#8f9291'), (1 - ss(0.03, 0.16, s)) * 0.75).lerp(low.set('#574e45'), ss(0.25, 0.6, s)).lerp(low.set('#25211e'), dark * (1 - 0.35 * (1 - t) * (1 - ss(0.8, 0.95, s)))).lerp(low.set('#e4dfd6'), blade * 0.8);
          put(x, yy, z, col, WING, s, z, t * lerp(0.05, 0.19, Math.sin(Math.PI * Math.min(1, s * 1.1 + 0.1))));
        }
      }
      skin(base, rows, n + 1, false);
      if (side < 0) for (let k = I.length - (rows - 1) * n * 6; k < I.length; k += 3) { const q = I[k + 1]; I[k + 1] = I[k + 2]; I[k + 2] = q; }
    } }
  { const n = fine ? 7 : 5, pink = '#b97868', knee = '#a5685a'; // legs, from the hip down
    for (const [side, part] of [[-1, LEFT], [1, RIGHT]]) {
      const base = at(), rings = [[0.03, 0, 0.050, '#b0a595'], [-0.02, 0.006, 0.042, '#b0a595'], [-0.050, 0.016, 0.024, '#a89c8b'], [-0.078, 0.021, 0.0125, '#a08c7c'], [-0.084, 0.022, 0.0105, knee], [-0.096, 0.024, 0.0118, knee], [-0.114, 0.020, 0.0088, pink], [-0.17, 0.009, 0.0080, pink], [-0.208, 0.002, 0.0100, knee], [-0.222, 0, 0.006, knee]];
      for (const [y, z, r, c] of rings) for (let i = 0; i < n; i++) { const a = -(i / n) * Math.PI * 2; put(side * 0.052 + Math.cos(a) * r, y, z + Math.sin(a) * r * 1.15, col.set(c), part, y < -0.2 ? 1 : 0, 2, 0); }
      skin(base, rings.length, n, true);
      // The foot: three toes with the web drawn in between them, and a small hind toe.
      const G = -HIP, web = [[0, 0.012, 0.012], [-0.044, 0.003, -0.066], [-0.021, 0.004, -0.058], [0, 0.003, -0.086], [0.021, 0.004, -0.058], [0.044, 0.003, -0.066]].map(([x, y, z], i) => put(side * 0.052 + x + side * 0.006 * (z < -0.04 ? 1 : 0), G + y, z, col.set(i % 2 ? knee : pink), part, 1, 2, 0));
      for (let i = 1; i < 5; i++) I.push(web[0], web[i + 1], web[i]);
      const h = [[-0.006, 0.012, 0.004], [0.006, 0.012, 0.004], [0, 0.002, 0.032]].map(([x, y, z]) => put(side * 0.052 + x, G + y, z, col.set(knee), part, 1, 2, 0)); I.push(h[0], h[1], h[2]);
    } }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(P, 3)); g.setAttribute('color', new Float32BufferAttribute(C, 3)); g.setAttribute('aPart', new Float32BufferAttribute(K, 4)); g.setIndex(I); g.computeVertexNormals();
  return g;
}

const BEND = /* glsl */`
attribute float aSay; // how wide the bill is, 0..1
attribute vec4 aPart, aN1, aN2, aN3, aGait;   // aN1..3: the neck's curve and [sit, trunk pitch, head pitch]; aGait: head yaw, left swing, right swing, right leg up
vec3 turnX(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(p.x, c * p.y - s * p.z, s * p.y + c * p.z); }
vec3 turnY(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(c * p.x + s * p.z, p.y, c * p.z - s * p.x); }
void goose(inout vec3 p, inout vec3 n) {
  float part = aPart.x, sit = aN1.w, tip = aN2.w; vec3 hip = vec3(0.0, 0.30, 0.0);
  if (part > 3.5) {
    float left = step(part, 4.5), a = mix(aGait.z, aGait.y, left), up = (1.0 - left) * aGait.w, y = p.y;
    p.z -= tan(a) * y; p.y = y * (1.0 - abs(a) * 0.09);
    p.y = mix(p.y, p.y * 0.30 - 0.01, up); p.z += up * -0.02 * step(y, -0.1);
    p = mix(p, vec3(p.x * 0.8, p.y * 0.2 + 0.03, p.z * 0.5), clamp(sit * 6.0, 0.0, 1.0)); p.y += ${HIP.toFixed(3)} - sit;
    return;
  }
  if (part < 0.5 || part > 2.5) { p = turnX(p - hip, tip) + hip; n = turnX(n, tip); p.y -= sit; if (sit > 0.0) p.y = max(p.y, 0.012 * p.x * p.x * 60.0); return; }
  vec3 A = turnX(vec3(0.0, 0.330, -0.158) - hip, tip) + hip; A.y -= sit;
  vec3 B = aN1.xyz, C = aN2.xyz, D = aN3.xyz;
  if (part < 1.5) {
    float u = aPart.y, v = 1.0 - u; vec3 c = A * v * v * v + B * 3.0 * v * v * u + C * 3.0 * v * u * u + D * u * u * u;
    vec3 T = normalize((B - A) * v * v + (C - B) * 2.0 * v * u + (D - C) * u * u), X = normalize(vec3(1.0, 0.0, 0.0) - T * T.x), Y = cross(X, T); // Y looks to the back of the neck
    n = -normalize(normalize(X * p.x + Y * p.y) + T * 0.1 * (1.0 - smoothstep(0.05, 0.45, u))); p = c + X * p.x + Y * p.y;
  } else {
    if (aPart.y == 1.0) { float hinge = smoothstep(0.046, 0.062, -p.z), under = step(p.y, -0.0045 + (p.z + 0.046) * 0.24) * 2.0 - 1.0; p.y -= under * hinge * (-p.z - 0.046) * aSay * (under > 0.0 ? 0.36 : 0.12); } // the lower half drops, the upper lifts a little
    p = turnY(turnX(p, -aN3.w), aGait.x) + D; n = turnY(turnX(n, -aN3.w), aGait.x); }
}`;

function plumage() {
  const m = new MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0, side: DoubleSide });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${BEND}\nvarying vec4 vPart; varying vec3 vRest; varying float vSay;`)
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normal, bent = position; goose(bent, objectNormal); vSay = aSay; vPart = aPart; vRest = position;').replace('#include <begin_vertex>', 'vec3 transformed = bent;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec4 vPart; varying vec3 vRest; varying float vSay;
      float gh(vec2 p) { return fract(sin(dot(p, vec2(12.99, 78.23))) * 43758.5); }
      /** Overlapping feathers, tips towards +x. x: distance to the tip in feather lengths, y: shade the one in front throws, z: a number of its own, w: 0 at the shaft, 1 at the edge */
      vec4 rows(vec2 q) {
        q.x -= 0.25; float k = floor(q.x), a = q.y + 0.5 * mod(k - 1.0, 2.0), b = q.y + 0.5 * mod(k, 2.0), da = fract(a) - 0.5, db = fract(b) - 0.5, na = gh(vec2(k - 1.0, floor(a))), nb = gh(vec2(k, floor(b)));
        float front = k + 0.18 + 0.12 * na + 0.30 * (1.0 - 16.0 * da * da * da * da);
        if (q.x < front) return vec4(front - q.x, 0.0, na, abs(da) * 2.0);
        return vec4(k + 1.18 + 0.12 * nb + 0.30 * (1.0 - 16.0 * db * db * db * db) - q.x, 1.0 - smoothstep(0.0, 0.35, q.x - front), nb, abs(db) * 2.0);
      }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float part = floor(vPart.x + 0.5), rough_ = 0.82, wet = 0.0, soft = 1.0, relief = 0.0; vec3 fc = diffuseColor.rgb;
        if (part == 3.0) { // wing: rows of grey-brown feathers with pale worn edges, longer towards the tail, then the dark flight feathers
          float s = vPart.y; vec2 q = s < 0.5 ? vec2(vPart.z / 0.040, vPart.w / 0.036) : vec2(vPart.z / 0.085, vPart.w / 0.030 + 0.3), w = fwidth(q); float seen = (1.0 - smoothstep(0.35, 1.1, max(w.x, w.y))) * smoothstep(0.05, 0.17, s);
          vec4 f = rows(q); float edge = (1.0 - smoothstep(0.0, 0.34, f.x)) * (0.75 + 0.5 * f.z) * (1.0 - 0.8 * smoothstep(0.72, 0.84, s)), shaft = (1.0 - smoothstep(0.03, 0.12, f.w)) * 0.10;
          fc = mix(fc, fc * (0.86 + 0.28 * f.z) * (1.0 - 0.45 * f.y) * (1.0 - shaft) + edge * vec3(0.20, 0.172, 0.140), seen); fc = mix(fc * 1.12 + 0.02 * (1.0 - smoothstep(0.7, 0.85, s)), fc, seen);
        } else if (part == 0.0) { // trunk: soft small feathers, and wide pale bars along the flank
          float a = vPart.w, flank = smoothstep(0.10, 0.15, a) * (1.0 - smoothstep(0.24, 0.27, a)) * smoothstep(-0.20, -0.08, vPart.z) * (1.0 - smoothstep(0.14, 0.2, vPart.z)); vec2 q = vec2(vPart.z / mix(0.026, 0.052, flank), a / mix(0.024, 0.060, flank)), w = fwidth(q); float seen = 1.0 - smoothstep(0.35, 1.1, max(w.x, w.y)); if (vPart.z > 0.23) seen *= 0.25; seen *= smoothstep(-0.25, -0.12, vPart.z);
          vec4 f = rows(q); float edge = 1.0 - smoothstep(0.0, 0.40, f.x);
          fc = mix(fc, fc * 0.62, flank * 0.8); fc = mix(fc, fc * (0.92 + 0.16 * f.z) * (1.0 - 0.22 * f.y) + edge * mix(0.045, 0.20, flank) * vec3(1.0, 0.92, 0.8), seen);
          float spot = smoothstep(0.62, 0.7, gh(floor(vec2(vPart.z / 0.045, vRest.x / 0.04)))) * (1.0 - smoothstep(0.05, 0.1, a)) * step(vPart.z, 0.1) * step(-0.16, vPart.z); fc *= 1.0 - 0.35 * spot;
        } else if (part == 1.0) { // neck: feathers lie in furrows
          float fur = sin(vPart.z * 13.0 + sin(vPart.w * 27.0) * 0.9 + sin(vPart.w * 71.0 + vPart.z * 3.0) * 0.5 + vPart.w * 11.0), seen = 1.0 - smoothstep(0.5, 2.0, fwidth(vPart.z * 13.0)); fc *= 1.0 + seen * 0.13 * fur * smoothstep(0.16, 0.34, vPart.w); relief = seen * fur * 0.0006 * smoothstep(0.16, 0.34, vPart.w);
        } else if (part == 2.0) {
          if (vPart.y > 1.5) { rough_ = 0.06; soft = 0.0; } else if (vPart.y > 0.5) { rough_ = 0.38; soft = 0.0; fc *= 0.9 + 0.15 * smoothstep(-0.02, 0.0, vRest.y); fc = mix(fc, fc * 0.35, (1.0 - smoothstep(0.0005, 0.0018, abs(vRest.y + 0.008 + (vRest.z + 0.046) * -0.12))) * 0.7); fc = mix(fc, vec3(0.030, 0.010, 0.009), smoothstep(0.02, 0.12, vSay) * smoothstep(0.905, 0.93, abs(vPart.z)) * step(vRest.y, -0.0025 + (vRest.z + 0.046) * 0.25)); }
          else fc *= 0.92 + 0.16 * gh(floor(vRest.xy * 260.0) + floor(vRest.z * 200.0));
        } else { rough_ = 0.5; soft = step(-0.066, vRest.y); }
        diffuseColor.rgb = fc;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = rough_;')
      .replace('#include <normal_fragment_maps>', `
        { vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition); vec3 r1 = cross(py, normal), r2 = cross(normal, px); float det = dot(px, r1) * faceDirection; vec2 dh = vec2(dFdx(relief), dFdy(relief)); normal = normalize(abs(det) * normal - sign(det) * (dh.x * r1 + dh.y * r2)); }`)
      .replace('#include <opaque_fragment>', `
        #if NUM_DIR_LIGHTS > 0
          // Down and worn edges let low sun through: a pale line round a bird that stands against the light.
          float rimK = pow(1.0 - clamp(abs(dot(normal, geometryViewDir)), 0.0, 1.0), 3.0) * pow(max(dot(-geometryViewDir, directionalLights[0].direction), 0.0), 2.0) * soft;
          outgoingLight += directionalLights[0].color / PI * (diffuseColor.rgb * 0.9 + 0.10) * rimK * 0.8;
        #endif
        #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'stage-goose';
  return m;
}
function shade() {
  const m = new MeshDepthMaterial({ depthPacking: RGBADepthPacking, side: DoubleSide });
  m.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${BEND}`).replace('#include <begin_vertex>', 'vec3 transformed = position, unused = vec3(0.0, 1.0, 0.0); goose(transformed, unused);'); };
  m.customProgramCacheKey = () => 'stage-goose-depth';
  return m;
}

// The neck's two handles and its end [x, y, z] for a standing bird, then how the head is held: down, round.
const POSE = {
  alert: [0, 0.47, -0.232, 0, 0.56, -0.178, 0, 0.752, -0.210, 0.02, 0],
  stand: [0, 0.445, -0.262, 0, 0.475, -0.135, 0, 0.612, -0.205, 0.10, 0],
  low: [0, 0.415, -0.262, 0, 0.440, -0.130, 0, 0.520, -0.205, 0.08, 0],
  graze: [0, 0.36, -0.330, 0, 0.25, -0.430, 0, 0.098, -0.375, 1.05, 0],
  tuck: [0.02, 0.45, -0.275, 0.07, 0.56, -0.170, 0.046, 0.447, -0.045, 0.30, 2.75],
};
const SIT = 0.168;

/** Height of the drawn or solid floor nearest to a point, looking 0.8 up and down. */
function footing(parts, x, y, z) {
  let best = null; const a = new Vector3(), b = new Vector3(), c = new Vector3();
  for (const p of parts) {
    const e = p.matrix.elements; if (p.hidden || Math.abs(e[13] - y) > 40) continue; const { pos, idx } = p.mesh;
    for (let i = 0; i < idx.length; i += 3) {
      const q = (k, o) => o.fromArray(pos, idx[i + k] * 3).applyMatrix4(p.matrix); q(0, a); q(1, b); q(2, c);
      const w0 = (b.x - x) * (c.z - z) - (c.x - x) * (b.z - z), w1 = (c.x - x) * (a.z - z) - (a.x - x) * (c.z - z), w2 = (a.x - x) * (b.z - z) - (b.x - x) * (a.z - z), s = w0 + w1 + w2;
      if (Math.abs(s) < 1e-7 || w0 / s < 0 || w1 / s < 0 || w2 / s < 0) continue;
      const h = (a.y * w0 + b.y * w1 + c.y * w2) / s; if (Math.abs(h - y) < 0.8 && (best === null || h > best)) best = h;
    }
  }
  return best;
}

export function createGeese(def, stage, quality = 'high') {
  const r = dice(4021), size = def.scale ?? 1.3, geo = gooseGeometry(quality !== 'low'), mat = plumage(), depth = shade(), n = def.birds.length;
  const mesh = new InstancedMesh(geo, mat, n); mesh.name = 'geese'; mesh.castShadow = mesh.receiveShadow = true; mesh.customDepthMaterial = depth; mesh.instanceMatrix.setUsage(DynamicDrawUsage);
  const buf = ['aN1', 'aN2', 'aN3', 'aGait'].map((name) => { const q = new InstancedBufferAttribute(new Float32Array(n * 4), 4); q.setUsage(DynamicDrawUsage); geo.setAttribute(name, q); return q; });
  const open = new InstancedBufferAttribute(new Float32Array(n), 1); open.setUsage(DynamicDrawUsage); geo.setAttribute('aSay', open);
  const M = new Matrix4(), Q = new Quaternion(), V = new Vector3(), S = new Vector3(), UP = new Vector3(0, 1, 0), parts = stage.bodies[0].parts;
  const birds = def.birds.map((d) => {
    const [x, y, z] = d.at, yaw = ((d.yaw ?? def.yaw ?? 0) * Math.PI) / 180, pose = d.pose ?? 'stand';
    const foot = (w) => footing(parts, x - Math.sin(yaw) * w, y, z - Math.cos(yaw) * w), y0 = foot(0) ?? y;
    return { d, x, y: y0, ys: d.walk ? Array.from({ length: 9 }, (_, i) => foot((i / 8) * d.walk) ?? y0) : null, z, yaw, size: size * (0.93 + 0.14 * r()), sit: pose === 'sit' || (pose === 'tuck' && d.down !== false) ? 1 : 0, one: pose === 'one' || (pose === 'tuck' && d.down === false) ? 1 : 0, rest: pose === 'tuck' ? 'tuck' : pose === 'graze' ? 'graze' : pose === 'alert' ? 'alert' : pose === 'sit' ? 'low' : 'stand', ph: r() * 100, own: r(), rate: 0.8 + 0.5 * r() };
  });
  /** Everything that changes. now: seconds on the birds' own clock. */
  let clock = 0, bell = null;
  function start() { bell = null; for (const b of birds) { b.cur = [...POSE[b.rest]]; b.look = 0; b.lookTo = 0; b.next = clock + b.own * 4; b.busy = b.rest; b.went = b.d.walk ? b.own * b.d.walk : 0; b.back = 0; b.wait = 0; b.turn = 0; b.step = 0; b.dx = b.dz = 0; b.pace = 0; b.said = 9; b.len = 1; b.loud = 0; b.up = 0; } }
  function move(b, dt, ball) {
    let pace = 0;
    if (b.d.walk && !bell) { // out, a pause, about turn, and back
      if (b.wait > 0) b.wait -= dt;
      else { const want = b.back ? Math.PI : 0; if (Math.abs(b.turn - want) > 0.02) { b.turn += clamp(want - b.turn, -0.9 * dt, 0.9 * dt); pace = 0.5; } else { b.went += 0.17 * dt * (b.back ? -1 : 1); pace = 1; if (b.back ? b.went <= 0 : b.went >= b.d.walk) { b.back = 1 - b.back; b.wait = 3 + 6 * r(); } } }
    }
    let wx = 0, wz = 0; const X = b.x - Math.sin(b.yaw) * b.went, Z = b.z - Math.cos(b.yaw) * b.went;
    if (b.d.rim && ball) { // room for the ball: sideways and back, but not over the edge
      const hx = X - ball[0], hz = Z - ball[2], l = Math.hypot(hx, hz), R = 1.25 * b.size / 1.3;
      if (l < R && Math.abs(ball[1] - b.y) < 1.6) {
        const k = (R - l) / (l || 1); wx = hx * k; wz = hz * k; const [cx, cz, cr] = b.d.rim, px = X + wx - cx, pz = Z + wz - cz, pl = Math.hypot(px, pz), most = cr - 0.3;
        if (pl > most) { const side = Math.sign(hx * -pz + hz * px) || 1, a = side * Math.acos(clamp(1 - (R * R) / (2 * most * most), -1, 1)) * 0.9, bx = ball[0] - cx, bz = ball[2] - cz, bl = Math.hypot(bx, bz) || 1, ux = (bx * Math.cos(a) - bz * Math.sin(a)) / bl, uz = (bx * Math.sin(a) + bz * Math.cos(a)) / bl; wx = cx + ux * most - X; wz = cz + uz * most - Z; }
      }
    }
    const ex = wx - b.dx, ez = wz - b.dz, el = Math.hypot(ex, ez), v = Math.min(el, (wx || wz ? 3.2 : 0.35) * dt); if (el > 1e-4) { b.dx += (ex / el) * v; b.dz += (ez / el) * v; if (v > 0.1 * dt) pace = Math.max(pace, wx || wz ? 3 : 1); }
    b.pace += (pace - b.pace) * (1 - Math.exp(-8 * dt)); b.step += dt * (3.4 + 2.2 * b.pace) * (b.pace > 0.02 ? 1 : 0);
  }
  function think(b, dt, now) {
    const up = bell && now > bell.t + b.delay; let to = up ? 'alert' : b.rest;
    if (!up && now > b.next) { // look about; a grazing or sleeping bird now and then raises its head
      b.next = now + 1.6 + 4.5 * r(); b.lookTo = r() < 0.45 ? 0 : (r() - 0.5) * 1.7; b.busy = b.rest === 'tuck' ? 'tuck' : r() < (b.rest === 'graze' ? 0.35 : 0.14) ? 'alert' : b.rest;
    }
    if (!up) to = b.pace > 0.4 && b.rest !== 'low' ? (b.pace > 1.5 ? 'alert' : 'stand') : b.busy; else if (now > b.next) { b.next = now + 0.8 + 2.2 * r(); b.lookTo = b.toBell + (r() - 0.5) * 0.9; }
    const T = POSE[to], k = 1 - Math.exp(-dt * (up ? 6.5 : 2.6) * b.rate); for (let i = 0; i < 11; i++) b.cur[i] += (T[i] - b.cur[i]) * k;
    const want = to === 'tuck' || to === 'graze' ? 0 : b.lookTo; b.look += clamp((want - b.look) * (1 - Math.exp(-9 * dt)), -5 * dt, 5 * dt);
  }
  function write() {
    for (let i = 0; i < n; i++) {
      const b = birds[i], c = b.cur, w = b.went, f = b.yaw, g = b.yaw + b.turn, sway = b.pace > 0.02 ? Math.min(1, b.pace) : 0, breath = Math.sin(clock * 1.7 + b.ph) * 0.0022, nod = Math.sin(b.step) * 0.012 * sway;
      let y = b.y; if (b.ys) { const q = clamp(w / b.d.walk, 0, 1) * 8, j = Math.min(7, Math.floor(q)); y = lerp(b.ys[j], b.ys[j + 1], q - j); }
      V.set(b.x + b.dx - Math.sin(f) * w, y, b.z + b.dz - Math.cos(f) * w); Q.setFromAxisAngle(UP, g); mesh.setMatrixAt(i, M.compose(V, Q, S.setScalar(b.size)));
      const say = b.said < b.len ? Math.sin(Math.PI * Math.pow(b.said / b.len, 0.6)) * b.loud : 0, reach = 0.05 * b.up + 0.018 * say; open.array[i] = say;
      const down = b.sit * SIT, a = Math.sin(clock * 0.31 + b.ph) * 0.006, pitch = 0.05 + (b.sit ? -0.02 : 0) - 0.10 * clamp((0.35 - c[7]) / 0.25, 0, 1) * (1 - b.sit), lift = b.one * (sway > 0.1 ? 1 - sway : 1);
      const flat = b.sit && c[7] < 0.3 ? 0 : down;
      buf[0].setXYZW(i, c[0] + a, c[1] - flat + breath, c[2], down); buf[1].setXYZW(i, c[3] + a, c[4] - flat + breath + reach * 0.4, c[5] + nod, pitch); buf[2].setXYZW(i, c[6] + a * 1.6, c[7] - flat + breath + reach, c[8] + nod * 1.6 - reach * 0.5, c[9] - 0.10 * b.up - 0.12 * say);
      const swing = Math.sin(b.step) * 0.36 * sway; buf[3].setXYZW(i, c[10] + b.look, swing, -swing, lift);
    }
    mesh.instanceMatrix.needsUpdate = true; for (const q of buf) q.needsUpdate = true; open.needsUpdate = true;
  }
  start(); write(); mesh.computeBoundingSphere(); mesh.boundingSphere.radius += 2.5;
  return {
    root: mesh,
    update(ball, dt) { if (dt <= 0) return; clock += dt; for (const b of birds) { b.said += dt; b.up += ((b.said < b.len + 0.5 ? 1 : 0) - b.up) * (1 - Math.exp(-9 * dt)); move(b, dt, ball); think(b, dt, clock); } write(); },
    /** One note from bird i, `len` seconds long: the neck goes up and the bill opens. */
    say(i, len, loud = 1) { const b = birds[i % n]; b.said = 0; b.len = len + 0.05; b.loud = loud; if (b.rest === 'tuck' || b.rest === 'graze') b.busy = 'alert'; b.next = Math.max(b.next, clock + 1); },
    hush() { for (const b of birds) b.said = 9; },
    /** The bell at p rang: every head comes up, the near ones first. */
    ring(p) {
      bell = { t: clock };
      for (const b of birds) { const dx = p[0] - b.x, dz = p[2] - b.z, a = Math.atan2(-dx, -dz) - b.yaw - b.turn; b.delay = 0.25 + Math.hypot(dx, dz) * 0.018 + 0.55 * b.own; b.toBell = clamp(Math.atan2(Math.sin(a), Math.cos(a)), -1.5, 1.5); b.lookTo = b.toBell; b.next = clock + b.delay + 1.2 + r(); }
    },
    reset: start,
    dispose() { geo.dispose(); mat.dispose(); depth.dispose(); mesh.dispose(); mesh.removeFromParent(); },
  };
}
