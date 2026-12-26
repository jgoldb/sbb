// Rough stand-ins so dev/stage.html works before src/render/materials exists.
import { MeshStandardMaterial, Color } from 'three';
const T = { limestone: [0.36, 0.32, 0.25, 0.85], slate: [0.075, 0.08, 0.09, 0.55], timber: [0.2, 0.15, 0.1, 0.8], brass: [0.7, 0.5, 0.22, 0.35, 1], iron: [0.12, 0.1, 0.09, 0.6, 0.7], rope: [0.3, 0.22, 0.13, 0.95], sandstone: [0.32, 0.14, 0.08, 0.9], terracotta: [0.35, 0.14, 0.08, 0.8], copper: [0.6, 0.32, 0.22, 0.4, 1], sand: [0.4, 0.28, 0.17, 1], basalt: [0.05, 0.05, 0.055, 0.6], ice: [0.55, 0.68, 0.74, 0.15], steel: [0.4, 0.42, 0.44, 0.35, 1], marble: [0.65, 0.64, 0.6, 0.3], glass: [0.3, 0.45, 0.4, 0.05], gate: [0.25, 0.18, 0.1, 0.4, 1] };
export function stub() {
  const m = new Map();
  return { ready: Promise.resolve(), dispose() {}, get(n) {
    if (m.has(n)) return m.get(n); const [r, g, b, k, metal = 0] = T[n] ?? T.limestone, a = new MeshStandardMaterial({ color: new Color(r, g, b), roughness: k, metalness: metal, vertexColors: true });
    a.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float edge; varying float vE; varying vec2 vQ;').replace('#include <uv_vertex>', '#include <uv_vertex>\nvE = edge; vQ = uv;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vE; varying vec2 vQ; float h2(vec2 p){ return fract(sin(dot(p, vec2(12.98, 78.23))) * 43758.5); } float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + 1.), f.x), f.y); }').replace('#include <color_fragment>', '#include <color_fragment>\nfloat q = n2(vQ * 3.) * .5 + n2(vQ * 13.) * .3 + n2(vQ * 60.) * .2; diffuseColor.rgb *= .65 + .7 * q; diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.5 + .03, vE * smoothstep(.3, .6, q));'); };
    m.set(n, a); return a; } };
}
