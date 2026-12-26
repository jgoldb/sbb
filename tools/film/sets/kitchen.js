// Oda's kitchen in the lighthouse cottage, at bird scale (F.M = 2.86 units to the metre; the float is 1 across).
//
//   import { createKitchen } from '/tools/film/sets/kitchen.js';
//   async setup(F) { this.K = await createKitchen(F, { light: 'morning' });  ... }     // calls F.indoors() itself, bakes the bounce light and the reflections
//   frame(F, t, dt)  { this.K.tilt(0, 0); this.K.update(t, dt); ... }                 // every moment, before F.look()
//
// PLAN   x to the right, z towards the room, floor y = 0, ceiling 6.6. The room is x -6.2..6.2, z 0..10.
//   back wall (z = 0)    from left to right: the shelf (top y 2.92, front edge z 1.15, x -5.7..2.0) running through a deep window (x -3.6..-0.9, y 2.92..5.5, sea),
//                        plate rack and blue-striped cups over its right half, bench with a quilt (top y 1.55, x 2.15..5.5), over it THE TWO HOOKS (x 3.05 hers, 4.3 his)
//   right wall (x 6.2)   the door, z 0.9..3.6, 5.8 high, morning sun behind it; the stove at z 7.8
//   left wall (x -6.2)   the big window that lights the room, z 3..5.9: keep it out of the picture or at its edge
//   middle               oak table, top y 2.15, centre (-0.6, 5.0), 5.2 x 2.6; hanging lamp over it
// options  light: 'morning' (sun through the door, cool window light) | 'dusk' (blue windows, lamp lit) | 'lamp' (night, lamp only)
//          door: degrees it stands open into the room (default 168 in the morning: back against the wall; else 0)      lamp: 'hang' | 'table'     lampAt: [x, y, z] foot of the lamp when it stands on the table
//          aim: point the lamplight and its good shadows are for                  probe: point the reflections are made for (default: over the shelf)
//          dress(K): called before the light is baked: add things to K.root here, hide things you do not want (K.items.*)
// returns  root, lights { sun, sky[], lamp, fill }, shelf / table { top, x0, x1, z0, z1 }, window, door { set(deg) }, hooks [{ pivot }], items { cup, tea, pencil, lamp, coats, ... }
//          tilt(x, z): leans the house, in degrees: x > 0 = its right side goes down, z > 0 = the side towards us goes down. The ROOM STAYS WHERE IT IS (so do its light and the float's path);
//          gravity turns instead: hanging things, the tea, the sea outside. K.roll(yaw) is the camera roll in degrees that keeps the camera level with the sea (yaw as in F.look: 0 = towards -Z). K.up = up.
//          mats: craft materials to dress with (oak, lime, cloth, glazed, ...), add(material, geometry, matrix?) before the bake through dress
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { frameUniform } from '/src/render/post/shadows.js';
import { LightProbeGridWebGL } from 'three/addons/lighting/LightProbeGridWebGL.js';

const V = THREE.Vector3, D = Math.PI / 180, TAU = Math.PI * 2, clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), lerp = (a, b, k) => a + (b - a) * k, ss = (a, b, x) => { const k = clamp((x - a) / (b - a)); return k * k * (3 - 2 * k); };
const rng = (s) => () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const h2 = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
const vn = (x, y) => { const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b); return lerp(lerp(h2(i, j), h2(i + 1, j), u), lerp(h2(i, j + 1), h2(i + 1, j + 1), u), v); };
const fbm = (x, y, n = 4) => { let s = 0, a = 0.5; for (let i = 0; i < n; i++) { s += a * (vn(x, y) - 0.5); x = x * 2.03 + 17; y = y * 2.03 + 5; a *= 0.5; } return s; };
const col = (h) => new THREE.Color(h);

// ---------------------------------------------------------------- the light that bounces
/** Rooms are lit by a grid of probes; what the probes say replaces the light of the sky in every lit material, the bird's too. */
let patched = false;
export function installProbeLight() {
  if (patched) return; patched = true; const C = THREE.ShaderChunk;
  C.lightprobes_pars_fragment = C.lightprobes_pars_fragment.replace('return all( greaterThanEqual', 'return true || all( greaterThanEqual');   // outside the grid: the nearest probes, not darkness
  // the grain in the soft shadows changes from moment to moment (frameUniform[2]), so that the shutter averages it away
  C.shadowmap_pars_fragment = C.shadowmap_pars_fragment.split('fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) )').join('fract( dot( gl_FragCoord.xy + sbbFrame.z * 5.588238, vec2( 0.06711056, 0.00583715 ) ) )');
  C.lights_fragment_maps = C.lights_fragment_maps.replace('iblIrradiance += getIBLIrradiance( geometryNormal );', '\n#if NUM_LIGHT_PROBE_GRIDS > 0\n iblIrradiance += irradiance; irradiance = vec3( 0.0 );\n#else\n iblIrradiance += getIBLIrradiance( geometryNormal );\n#endif\n');
}

// ---------------------------------------------------------------- surfaces
const NOISE = /* glsl */`
varying vec3 vCp; varying vec3 vCn; varying vec2 vCu;
float c1(float x) { return fract(sin(x * 127.1) * 43758.5453); }
float c2(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float c3(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(c2(i), c2(i + vec2(1, 0)), f.x), mix(c2(i + vec2(0, 1)), c2(i + 1.), f.x), f.y); }
float n3(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(mix(c3(i), c3(i + vec3(1, 0, 0)), f.x), mix(c3(i + vec3(0, 1, 0)), c3(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(c3(i + vec3(0, 0, 1)), c3(i + vec3(1, 0, 1)), f.x), mix(c3(i + vec3(0, 1, 1)), c3(i + 1.), f.x), f.y), f.z); }
float f2(vec2 p) { float s = 0., a = .5; for (int i = 0; i < 5; i++) { s += a * n2(p); p = p * 2.03 + 17.; a *= .5; } return s; }
float f3(vec3 p) { float s = 0., a = .5; for (int i = 0; i < 5; i++) { s += a * n3(p); p = p * 2.03 + 17.; a *= .5; } return s; }
/* the same, but what is finer than a pixel (w: how far p goes in one) gives way to its mean: no dots, nothing crawls */
float f2w(vec2 p, vec2 w) { float s = 0., a = .5, q = max(w.x, w.y); for (int i = 0; i < 5; i++) { float k = 1. - smoothstep(.22, .70, q); s += a * (k > 0. ? mix(.5, n2(p), k) : .5); p = p * 2.03 + 17.; q *= 2.03; a *= .5; } return s; }
float f3w(vec3 p, float q) { float s = 0., a = .5; for (int i = 0; i < 5; i++) { float k = 1. - smoothstep(.22, .70, q); s += a * (k > 0. ? mix(.5, n3(p), k) : .5); p = p * 2.03 + 17.; q *= 2.03; a *= .5; } return s; }
/* an edge at least a pixel and a half wide */
float edge(float a, float b, float v) { float e = fwidth(v) * .75, m = (a + b) * .5, h = max((b - a) * .5, e); return smoothstep(m - h, m + h, v); }
vec3 cBump(vec3 pos, vec3 N, float h, float face) { vec3 X = dFdx(pos), Y = dFdy(pos), r1 = cross(Y, N), r2 = cross(N, X); float d = dot(X, r1) * face; if (abs(d) < 1e-14) return N; vec3 g = sign(d) * (dFdx(h) * r1 + dFdy(h) * r2); return normalize(abs(d) * N - g); }
`;
/** A material painted by a few lines of GLSL. In scope: P (object space), N, U (uv; boards: x across, y along the grain), px (size of a pixel in units), fw (how far U goes in a pixel), thin (1 close by, 0 where the relief of an edge would be finer than a pixel). Write alb, rg, mt, hh (height in units). */
export function craft(name, body, { rough = 0.8, metal = 0, end = '', ...more } = {}) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1, ...more }); m.name = name; m.defaultAttributeValues = { color: [1, 1, 1], uv: [0, 0] };
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vCp; varying vec3 vCn; varying vec2 vCu;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvCp = position; vCn = normal; vCu = uv;');
    if (!s.vertexShader.includes('attribute vec2 uv')) m.defines = { ...m.defines, USE_UV: '' };
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\nvec3 P = vCp, N = normalize(vCn), alb = diffuseColor.rgb; vec2 U = vCu; float rg = ${rough.toFixed(3)}, mt = ${metal.toFixed(3)}, hh = 0., px = length(fwidth(vCp)), thin = smoothstep(.0075, .0020, px); vec2 fw = fwidth(vCu);\n{ ${body} }\ndiffuseColor.rgb = max(alb, 0.);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(rg, .04, 1.);').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = mt;')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = cBump(-vViewPosition, normal, hh, faceDirection);').replace('#include <opaque_fragment>', `${end}\n#include <opaque_fragment>`);
  };
  m.defines = { ...m.defines, USE_UV: '' }; m.customProgramCacheKey = () => `craft|${name}|${body.length}|${end.length}`; return m;
}
export function craftSet() {
  return {
    // many coats of lime over rubble: soft, chalky, never quite one colour; it flakes near the floor and shows an older, yellower coat
    lime: craft('lime', `float a = f3(P * .55), b = f3(P * 2.3 + 7.), f = f3(P * 13.), g = n3(P * vec3(60., 22., 60.));
      alb *= mix(vec3(.60, .555, .47), vec3(.78, .745, .67), smoothstep(.3, .62, a * .6 + b * .4)); alb *= .93 + .14 * f;
      float damp = smoothstep(1.7, .1, P.y + (b - .5) * 2.2); alb = mix(alb, vec3(.33, .335, .275), damp * .55);
      float fl = edge(.655, .675, f3(P * 1.3 + 57.) + damp * .10); alb = mix(alb, vec3(.47, .40, .29) * (.7 + .6 * f), fl * .45);
      float cr = 1. - smoothstep(.0, .012 + px * .3, abs(f3(P * vec3(1.1, .7, 1.1) + 50.) - .5)); cr *= smoothstep(.52, .6, f3(P * .8 + 90.)); alb *= 1. - .35 * cr;
      hh = f * .020 + g * .0035 * smoothstep(.02, .004, px) - (fl * .010 + cr * .008) * mix(.35, 1., thin); rg = .93;`),
    // oak, a hundred years of hands and scrubbing. Vertex colour red channel over 1 is not used; darker colour = older wood
    oak: craft('oak', `float w = f2(vec2(U.x * 2.2, U.y * .35)), r = f2w(vec2(U.x * 11. + w * 5., U.y * .55), fw * vec2(14., .55)), l = f2w(vec2(U.x * 70., U.y * 1.7 + w * 3.), fw * vec2(70., 1.7)), p = n2(vec2(U.x * 150., U.y * 3.5)), fine = smoothstep(.0045, .0016, px);
      alb *= mix(vec3(.105, .058, .029), vec3(.335, .205, .112), smoothstep(.25, .72, r * .62 + l * .38)); alb *= 1. - .20 * smoothstep(.55, .9, p) * fine;
      vec2 k = vec2(U.x * .9, U.y * .28); vec2 kc = floor(k); float kd = length((k - kc - vec2(.3 + .4 * c2(kc), .3 + .4 * c2(kc + 9.))) * vec2(1.1, 3.6)); if (c2(kc + 3.) > .72) alb *= mix(.38, 1., smoothstep(.02, .16, kd));
      float gr = smoothstep(.45, .7, f3(P * 1.4)); alb = mix(alb, alb * vec3(.55, .52, .5), gr * .5);
      rg = .52 + .22 * r + .12 * gr; hh = l * .0045 + r * .005 - smoothstep(.55, .9, p) * .0011 * fine;`),
    // the table: the same wood, scrubbed pale, with the rings of cups
    top: craft('top', `float w = f2(vec2(U.x * 2.2, U.y * .35)), r = f2w(vec2(U.x * 9. + w * 5., U.y * .5), fw * vec2(12., .5)), l = f2w(vec2(U.x * 60., U.y * 1.5 + w * 3.), fw * vec2(60., 1.5)), p = n2(vec2(U.x * 150., U.y * 3.5)), fine = smoothstep(.0045, .0016, px);
      alb *= mix(vec3(.17, .100, .054), vec3(.42, .285, .170), smoothstep(.25, .75, r * .55 + l * .45)); alb *= 1. - .16 * smoothstep(.55, .9, p) * fine;
      float st = 0.; for (int i = 0; i < 9; i++) { float fi = float(i); vec2 c = vec2(-3. + 4.9 * c1(fi + 1.3), 3.9 + 2.2 * c1(fi + 8.7)); float R = .13 + .035 * c1(fi + 4.), d = length(P.xz - c), an = atan(P.z - c.y, P.x - c.x); st += (.35 + .65 * c1(fi + 20.)) * smoothstep(.016, .003, abs(d - R - .004 * sin(an * 3. + fi))) * smoothstep(.3, .6, n2(vec2(an * 1.3 + fi * 5., fi)) + .15); }
      if (N.y > .5) { alb *= 1. - .45 * min(st, 1.); alb *= 1. - .35 * smoothstep(.56, .72, f3(P * 1.9 + 4.)); float sc = f2(vec2(P.x * 1.2 + P.z * 2., P.z * 40. - P.x * 14.)); alb *= 1. + .16 * smoothstep(.66, .7, sc) * fine; }
      rg = .50 + .2 * r; hh = l * .0050 + r * .006 - smoothstep(.55, .9, p) * .0012 * fine;`),
    lime2: craft('board', `float r = f2w(vec2(U.x * 8., U.y * .5), fw * vec2(8., .5)), l = f2w(vec2(U.x * 60., U.y * 1.4), fw * vec2(60., 1.4)), f = f3(P * 5.); alb *= vec3(.52, .49, .425) * (.72 + .5 * r) ; float wear = edge(.55, .68, f * .7 + l * .35); alb = mix(alb, vec3(.21, .15, .10), wear * .6); hh = l * .004 - wear * .003; rg = .82;`),
    // painted wood, chalky blue-grey, gone at the edges and where hands go
    paint: craft('paint', `float r = f2w(vec2(U.x * 9., U.y * .6), fw * vec2(9., .6)), l = f2w(vec2(U.x * 70., U.y * 1.6), fw * vec2(70., 1.6)), f = f3w(P * 3.1, px * 3.1), g = f3w(P * 14., px * 14.); vec3 wood = mix(vec3(.15, .10, .065), vec3(.36, .255, .165), l); float gone = edge(.565, .60, f * .55 + g * .28 + l * .22); alb = mix(alb * (.80 + .4 * r) * (.92 + .16 * g), wood, gone); hh = l * .003 - gone * .006 * thin; rg = mix(.58, .8, gone);`),
    // glazed earthenware: the colour comes from the vertices; crazed and chipped at the rims (uv.y = 1 marks a rim)
    glazed: craft('glazed', `float f = f3(P * 9.), s = f3w(P * 40., px * 40.); alb *= .94 + .12 * f; float cr = 1. - smoothstep(0., .02, abs(n3(P * 26.) - .5)); alb *= 1. - .10 * cr * smoothstep(.01, .003, px); float chip = edge(.72, .74, U.y * .42 + f3(P * 7. + 3.) * .62 + s * .1); alb = mix(alb, vec3(.42, .33, .24), chip); rg = mix(.13 + .10 * f, .85, chip); hh = f * .004 - chip * .006 * thin;`, { envMapIntensity: 1 }),
    enamel: craft('enamel', `float f = f3(P * 6.), s = f3w(P * 22. + 5., px * 22.); alb *= .93 + .12 * f; float chip = edge(.70, .715, U.y * .30 + f * .55 + s * .30); alb = mix(alb, vec3(.030, .024, .021), chip); alb = mix(alb, vec3(.19, .08, .035), edge(.66, .70, U.y * .30 + f * .55 + s * .30) * (1. - chip) * .7); rg = mix(.16 + .1 * s, .8, chip); hh = f * .003 - chip * .006 * thin;`),
    // wool and linen: U in units; the weave shows close by
    cloth: craft('cloth', `float fine = smoothstep(.0032, .0010, px), w = sin(U.x * 520.) * sin(U.y * 520.), f = f3(P * 5.), g = n2(U * vec2(90., 90.)); alb *= .82 + .36 * f; alb *= 1. - .16 * w * fine - .22 * (g - .5) * smoothstep(.03, .008, px); hh = w * .0011 * fine + g * .003 + f * .012; rg = .95;`, { side: THREE.DoubleSide, end: 'outgoingLight += diffuseColor.rgb * (reflectedLight.indirectDiffuse / max(diffuseColor.rgb, vec3(.02))) * pow(1. - saturate(dot(normal, normalize(vViewPosition))), 3.) * .25;' }),
    // oilskin: waxed cotton, creased and dusty on the shoulders
    oilskin: craft('oilskin', `float f = f3(P * vec3(3., 2., 3.)), c = f3(P * vec3(14., 9., 14.) + f * 3.), g = f3(P * 40.); float cr = 1. - smoothstep(0., .07, abs(c - .5)); alb *= .72 + .55 * f; alb = mix(alb, alb * 1.9 + .012, cr * .45); float dust = smoothstep(.15, .85, N.y + .35 * f) * .55 + smoothstep(.5, .75, g * .4 + f * .6) * .22; alb = mix(alb, vec3(.33, .30, .255), dust * .36); rg = mix(.52, .95, dust); hh = f * .016 + c * .012 + g * .002;`, { side: THREE.DoubleSide }),
    rust: craft('rust', `float f = f3(P * 4.), g = f3(P * 21.); alb *= mix(vec3(.030, .028, .027), vec3(.055, .043, .036), f); float r = smoothstep(.55, .68, f * .5 + g * .5); alb = mix(alb, vec3(.12, .05, .024), r * .6); rg = mix(.48, .85, r) + .1 * g; mt = .35 * (1. - r); hh = g * .006 + f * .006;`),
    match: craft('match', `float l = f2(vec2(U.x * 60., U.y * 2.)); alb *= .8 + .4 * l; hh = l * .002; rg = .8;`),
    wax: craft('wax', `float f = f3(P * 7.); alb *= .9 + .2 * f; rg = .45 + .2 * f; hh = f * .004;`),
  };
}

// ---------------------------------------------------------------- shapes
/** Tidies a geometry so that all of one material can be one mesh. */
export function ready(g, m, colour) {
  g = g.index ? g : g.clone(); if (!g.index) { const n = g.attributes.position.count; g.setIndex([...Array(n).keys()]); }
  for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k); const n = g.attributes.position.count;
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(n * 2), 2));
  const c = new THREE.Color(colour ?? 0xffffff); if (!g.attributes.color) g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(n * 3).fill(1), 3)); else if (g.attributes.color.itemSize !== 3) throw new Error('colour'); if (colour != null) { const a = g.attributes.color; for (let i = 0; i < n; i++) a.setXYZ(i, a.getX(i) * c.r, a.getY(i) * c.g, a.getZ(i) * c.b); }
  g.morphAttributes = {}; g.clearGroups(); if (m) g.applyMatrix4(m); return g;
}
let seed = 1; const R0 = rng(77);
/** A board with worn arrises. grain: the axis it was sawn along. */
export function board(w, h, d, grain = 0, r = 0.02, tint = 1) {
  const g = new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.1, h / 2.1, d / 2.1)), p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv, o = [R0() * 60, R0() * 60], k = tint * (0.86 + 0.28 * R0()), c = new Float32Array(p.count * 3).fill(k), a = [(grain + 1) % 3, (grain + 2) % 3], get = (b, i, j) => b.getComponent(i, j);
  for (let i = 0; i < p.count; i++) { const na = Math.abs(get(n, i, a[0])) > Math.abs(get(n, i, a[1])) ? a[1] : a[0]; uv.setXY(i, o[0] + get(p, i, na) + (na === a[0] ? 0 : 7.3), o[1] + get(p, i, grain)); }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g;
}
/** Grid over u, v in 0..1. f(u, v, out) writes out.p, and may write out.c. wrap: u closes on itself. */
export function loft(nu, nv, f, { wrap = false, uv = null, flip = false } = {}) {
  const P = [], C = [], T = [], I = [], o = { p: new V(), c: new THREE.Color(1, 1, 1) }, W = nu + 1;
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { o.c.setRGB(1, 1, 1); f(i / nu, j / nv, o); P.push(o.p.x, o.p.y, o.p.z); C.push(o.c.r, o.c.g, o.c.b); const t = uv ? uv(i / nu, j / nv, o.p) : [i / nu, j / nv]; T.push(t[0], t[1]); }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * W + i, b = a + 1, c = a + W, d = c + 1; if (flip) I.push(a, b, c, b, d, c); else I.push(a, c, b, b, c, d); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(T, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setIndex(I); g.computeVertexNormals();
  if (wrap) { const n = g.attributes.normal, a = new V(), b = new V(); for (let j = 0; j <= nv; j++) { const i = j * W, k = i + nu; a.fromBufferAttribute(n, i); b.fromBufferAttribute(n, k); a.add(b).normalize(); n.setXYZ(i, a.x, a.y, a.z); n.setXYZ(k, a.x, a.y, a.z); } }
  return g;
}
/** Turned things. prof: [r, y, colour?, rim?]; give a point twice for a sharp change. Outside first, from the foot up, then inside down. */
export function turned(prof, seg = 48) {
  const P = [], C = [], T = [], I = [], c = new THREE.Color(); const n = prof.length;
  for (let j = 0; j < n; j++) for (let i = 0; i <= seg; i++) { const a = (i / seg) * TAU; P.push(Math.cos(a) * prof[j][0], prof[j][1], Math.sin(a) * prof[j][0]); c.set(prof[j][2] ?? 0xffffff); C.push(c.r, c.g, c.b); T.push(i / seg, prof[j][3] ?? 0); }
  for (let j = 0; j < n - 1; j++) for (let i = 0; i < seg; i++) { const a = j * (seg + 1) + i, b = a + 1, d = a + seg + 1, e = d + 1; I.push(a, d, b, b, d, e); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(T, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setIndex(I);
  // normals from the profile, smooth across doubled points of one place
  const N = []; const nr = (j) => { let a = j - 1, b = j + 1; while (a > 0 && Math.hypot(prof[a][0] - prof[j][0], prof[a][1] - prof[j][1]) < 1e-5) a--; while (b < n - 1 && Math.hypot(prof[b][0] - prof[j][0], prof[b][1] - prof[j][1]) < 1e-5) b++; a = Math.max(0, a); b = Math.min(n - 1, b); const x = prof[b][0] - prof[a][0], y = prof[b][1] - prof[a][1], l = Math.hypot(x, y) || 1; return [y / l, -x / l]; };
  for (let j = 0; j < n; j++) { const [x, y] = nr(j); for (let i = 0; i <= seg; i++) { const a = (i / seg) * TAU; N.push(Math.cos(a) * x, y, Math.sin(a) * x); } } g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); return g;
}
export const tube = (pts, r, seg = 40, ring = 8, uvk = 1) => { const c = new THREE.CatmullRomCurve3(pts.map((p) => (Array.isArray(p) ? new V(...p) : p))), g = new THREE.TubeGeometry(c, seg, r, ring), L = c.getLength(), u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * L * uvk, u.getY(i) * 0.06); return g; };
export const T = (x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = 1) => new THREE.Matrix4().compose(new V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx * D, ry * D, rz * D)), typeof s === 'number' ? new V(s, s, s) : new V(...s));

/** Collects geometry by material, then makes one mesh of each. */
export class Pile {
  constructor() { this.m = new Map(); }
  add(mat, g, m, colour) { if (!this.m.has(mat)) this.m.set(mat, []); this.m.get(mat).push(ready(g, m, colour)); return this; }
  build(cast = true) { const G = new THREE.Group(); for (const [mat, list] of this.m) { const o = new THREE.Mesh(mergeGeometries(list), mat); o.castShadow = cast && !mat.transparent; o.receiveShadow = true; o.name = mat.name; if (mat.transparent) o.renderOrder = 3; G.add(o); } return G; }
}

/** A rough wall. at(u, v, d) puts wall coordinates into the room, d = depth into the wall. holes: { u0, u1, v0, v1, deep, splay, foot } */
function wall(at, w0, w1, h0, h1, holes, { step = 0.085, rough = 1, s = 0 } = {}) {
  const cuts = (a, b, extra) => { const L = [a, b, ...extra].sort((x, y) => x - y), out = []; for (let i = 0; i < L.length - 1; i++) { const n = Math.max(1, Math.ceil((L[i + 1] - L[i]) / step)); for (let k = 0; k < n; k++) out.push(lerp(L[i], L[i + 1], k / n)); } out.push(b); return out; };
  const us = cuts(w0, w1, holes.flatMap((h) => [h.u0, h.u1])), vs = cuts(h0, h1, holes.flatMap((h) => [h.v0, h.v1]).filter((v) => v > h0 && v < h1)), RR = 0.13;
  // rubble under lime: the stones are felt more than seen
  const relief = (u, v) => { let best = 9, sec = 9; const x = u / 0.92 + s, y = v / 0.62 + s * 3; const i = Math.floor(x), j = Math.floor(y); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const cx = i + a + 0.15 + 0.7 * h2(i + a, j + b + s), cy = j + b + 0.15 + 0.7 * h2(i + a + 40, j + b + s), d = Math.hypot(x - cx, (y - cy) * 0.9); if (d < best) { sec = best; best = d; } else if (d < sec) sec = d; } return rough * (0.014 * ss(0, 0.6, sec - best) + 0.10 * fbm(u * 0.7 + s, v * 0.7, 2) + 0.030 * fbm(u * 3.1, v * 3.1 + s)); };
  const P = [], T2 = [], I = [], p = new V(), W = us.length, put = (u, v, d) => { at(u, v, d, p); P.push(p.x, p.y, p.z); T2.push(u, v); };
  for (const v of vs) for (const u of us) { let d = 0.03 - relief(u, v); for (const h of holes) { const du = Math.max(h.u0 - u, u - h.u1, 0), dv = Math.max(h.v0 - v, v - h.v1, 0), e = Math.hypot(du, dv); if (e < RR) d = lerp(d, 0.03, 1 - e / RR) + RR - Math.sqrt(Math.max(0, RR * RR - (RR - e) ** 2)); } put(u, v, d); }
  for (let j = 0; j < vs.length - 1; j++) for (let i = 0; i < W - 1; i++) { const mu = (us[i] + us[i + 1]) / 2, mv = (vs[j] + vs[j + 1]) / 2; if (holes.some((h) => mu > h.u0 && mu < h.u1 && mv > h.v0 && mv < h.v1)) continue; const a = j * W + i; I.push(a, a + 1, a + W, a + 1, a + W + 1, a + W); }
  for (const h of holes) { // the reveal: a strip round the opening, going in
    const cu = (h.u0 + h.u1) / 2, ring = [], n = (a, b) => Math.max(2, Math.ceil(Math.abs(b - a) / step)), side = (ua, va, ub, vb) => { const k = n(ua + va, ub + vb); for (let i = 0; i <= k; i++) ring.push([lerp(ua, ub, i / k), lerp(va, vb, i / k), Math.sign(va - vb), Math.sign(ub - ua)]); };
    side(h.u1, h.v0, h.u1, h.v1); side(h.u1, h.v1, h.u0, h.v1); side(h.u0, h.v1, h.u0, h.v0); if (!h.foot) side(h.u0, h.v0, h.u1, h.v0);
    const nd = Math.max(3, Math.ceil(h.deep / step)), base = P.length / 3, M = ring.length;
    for (let k = 0; k <= nd; k++) for (const [u, v] of ring) { const q = k / nd, d = RR + (h.deep - RR) * q, sp = 1 - (h.splay ?? 0) * q / Math.abs(h.u1 - cu), r = relief(u * 1.3 + d, v + d * 1.7) * 0.8 * Math.min(1, q * 6); put(cu + (u - cu) * sp + (Math.abs(u - cu) > 0.98 * (h.u1 - cu) ? Math.sign(cu - u) * r * -1 : 0), v + (v > h.v1 - 1e-4 ? r : 0), d + 0.0); }
    for (let k = 0; k < nd; k++) for (let i = 0; i < M - 1; i++) { if (Math.hypot(ring[i][0] - ring[i + 1][0], ring[i][1] - ring[i + 1][1]) < 1e-6) continue; const a = base + k * M + i; I.push(a, a + 1, a + M, a + 1, a + M + 1, a + M); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(T2, 2)); g.setIndex(I); g.computeVertexNormals(); return g;
}

/** A coat on a hook. Origin at the hook. L: length, W: half width at the hem, sleeve: length, folds. */
function coat({ L, W, sleeve, folds, s, colour, lining }) {
  const out = [], c = new THREE.Color(colour), inn = new THREE.Color(lining);
  const half = (v) => lerp(0.10, 0.40, ss(0, 0.10, v)) * lerp(1, W / 0.40, ss(0.12, 1, v) ** 1.15), deep = (v) => lerp(0.05, 0.17, ss(0, 0.14, v)) * lerp(1, 1.25, v);
  out.push(loft(220, 90, (u, v, o) => { const a = u * TAU, y = -L * v - 0.05 * Math.cos(a * 2) * v, f = ss(0.10, 0.9, v), front = Math.sin(a);
    const fold = f * (0.060 * Math.sin(a * folds + s + 1.4 * v) + 0.034 * Math.sin(a * (folds * 2 + 1) - s * 2 + 2.6 * v)) + 0.018 * fbm(u * 7 + s, v * 6) * (0.4 + f);
    const x = Math.cos(a) * (half(v) + fold), z = front * (deep(v) + fold * 1.1) + deep(v) + 0.05;
    const seam = Math.exp(-(((u - 0.215 + 0.008 * Math.sin(v * 7)) / 0.0045) ** 2)) * ss(0.06, 0.1, v); o.p.set(x, y, Math.max(0.035, z - seam * 0.022)); o.c.copy(c).multiplyScalar(1 - 0.35 * seam); if (v > 0.985) o.c.lerp(inn, 0.5); }, { wrap: true, flip: true, uv: (u, v) => [u * 2.4, v * L] }));
  // collar: a stand of cloth folded over the hook
  out.push(loft(60, 14, (u, v, o) => { const a = u * TAU, r = 0.155 + 0.055 * Math.sin(v * Math.PI) + 0.05 * v; o.p.set(Math.cos(a) * r * 1.25, 0.045 - 0.20 * v + 0.02 * Math.sin(a * 3 + s) - 0.10 * Math.max(0, Math.sin(a)) * v, Math.sin(a) * r * 0.62 + 0.20); o.c.copy(c).multiplyScalar(1.12); }, { wrap: true, flip: true, uv: (u, v) => [u * 1.2, v * 0.3] }));
  for (const m of [-1, 1]) out.push(loft(40, 60, (u, v, o) => { const a = u * TAU, r = lerp(0.150, 0.098, ss(0, 0.8, v)) * (0.25 + 0.75 * ss(0, 0.09, v)) * (1 + 0.10 * Math.sin(a * 3 + v * 9 + s) * Math.sin(v * 14 + s) + 0.10 * ss(0.93, 0.95, v)), cx = m * (lerp(0.25, 0.50 + (W - 0.45) * 0.55, ss(0, 0.5, v) ** 0.7)), cy = -0.20 - sleeve * v, cz = 0.22 + 0.10 * Math.sin(v * 2.4) + 0.03 * m; o.p.set(cx + Math.cos(a) * r, cy + 0.05 * Math.cos(a) * m * -(1 - v), Math.max(0.03, cz + Math.sin(a) * r * 0.9)); o.c.copy(c).multiplyScalar(v > 0.94 ? 0.9 : 1.03); }, { wrap: true, flip: true, uv: (u, v) => [u * 0.8, v * sleeve] }));
  return out;
}

const LIGHT = {
  morning: { sun: [1.0, 0.80, 0.58], sunI: 17, dir: [0.80, 0.45, 0.50], sky: [0.80, 0.90, 1.0], key: 115, side: 26, doorSky: 16, view: 0.52, lamp: 0, exposure: 1.3, contrast: 1.10, saturation: 1.02, tint: [1.03, 1, 0.94], bloom: 0.05, vignette: 0.24, zen: [0.42, 0.60, 0.86], hor: [1.25, 1.12, 0.95], glow: [1.8, 1.2, 0.7], door: 168 },
  dusk: { sun: [1.0, 0.45, 0.2], sunI: 0, dir: [0.80, 0.50, 0.36], sky: [0.40, 0.56, 1.0], key: 4.2, side: 1.2, doorSky: 0, view: 0.35, lamp: 8, exposure: 1.9, contrast: 1.08, saturation: 0.98, tint: [1, 0.98, 0.95], bloom: 0.06, vignette: 0.3, zen: [0.09, 0.14, 0.30], hor: [0.50, 0.36, 0.36], glow: [0.9, 0.35, 0.16], door: 0 },
  lamp: { sun: [1, 1, 1], sunI: 0, dir: [0.80, 0.50, 0.36], sky: [0.35, 0.5, 1.0], key: 0.35, side: 0.1, doorSky: 0, view: 1, lamp: 10, exposure: 1.5, contrast: 1.10, saturation: 0.98, tint: [1, 0.985, 0.95], bloom: 0.06, vignette: 0.34, zen: [0.004, 0.007, 0.014], hor: [0.010, 0.014, 0.022], glow: [0, 0, 0], door: 0 },
};

export async function createKitchen(F, { light = 'morning', door: open = null, lamp: lampMode = null, lampAt = [-2.35, 2.16, 4.55], aim = null, probe = [-1.6, 3.5, 0.75], dress = null, quick = false } = {}) {
  installProbeLight(); let t0 = performance.now(); const lap = (w) => { const n = performance.now(); if (K.verbose) console.log(`# kitchen ${w} ${Math.round(n - t0)} ms`); t0 = n; }; const g = F.g, L = LIGHT[light], mats = craftSet(), M = F.M, root = new THREE.Group(), R = rng(5); root.name = 'kitchen'; seed = 1; F.scene.add(root);
  F.indoors({ env: null, float: F.bird.root.visible }); g.materials.setWeather({ wet: 0, dust: 0.06, frost: 0 });
  const sbb = (n, o) => g.materials.get(n, o), iron = sbb('iron'), brass = sbb('brass'), rope = sbb('rope'), slate = sbb('slate'), glass = sbb('glass');
  const K = { root, mats, F, items: {}, lights: {}, up: new V(0, 1, 0), light, verbose: false }, pile = new Pile(), shell = [], own = [];
  K.add = (mat, geo, m, colour) => pile.add(mat, geo, m, colour);
  const hide = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide }), block = (x0, x1, y0, y1, z0, z1) => shell.push(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).toNonIndexed().translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2));

  // ---- walls. Window and door openings: W1 back, W2 left, door right
  const X = 6.2, Z = 10, H = 6.6, W1 = { u0: -3.6, u1: -0.9, v0: 2.86, v1: 5.5 }, W2 = { u0: 3.0, u1: 5.9, v0: 2.7, v1: 5.6 }, DR = { u0: 0.9, u1: 3.6, v0: 0, v1: 5.8 };
  pile.add(mats.lime, wall((u, v, d, p) => p.set(u, v, -d), -X - 0.3, X + 0.3, 0, H + 0.2, [{ ...W1, deep: 1.7, splay: 0.28 }], { s: 1 }));
  pile.add(mats.lime, wall((u, v, d, p) => p.set(-X - d, v, Z - u), -0.3, Z + 0.3, 0, H + 0.2, [{ u0: Z - W2.u1, u1: Z - W2.u0, v0: W2.v0, v1: W2.v1, deep: 1.7, splay: 0.28 }], { s: 2 }));
  pile.add(mats.lime, wall((u, v, d, p) => p.set(X + d, v, u), -0.3, Z + 0.3, 0, H + 0.2, [{ ...DR, deep: 1.0, splay: 0, foot: true }], { s: 3 }));
  pile.add(mats.lime, wall((u, v, d, p) => p.set(-u, v, Z + d), -X - 0.3, X + 0.3, 0, H + 0.2, [], { s: 4, step: 0.14 }));
  { const t = 1.7, y1 = H + 1; block(-X - t, W1.u0, -1, y1, -t, 0); block(W1.u1, X + 1, -1, y1, -t, 0); block(W1.u0, W1.u1, -1, W1.v0, -t, 0); block(W1.u0, W1.u1, W1.v1, y1, -t, 0);
    block(-X - t, -X, -1, y1, 0, W2.u0); block(-X - t, -X, -1, y1, W2.u1, Z + 1); block(-X - t, -X, -1, W2.v0, W2.u0, W2.u1); block(-X - t, -X, W2.v1, y1, W2.u0, W2.u1);
    block(X + 0.04, X + 1, -1, y1, 0, DR.u0 - 0.03); block(X + 0.04, X + 1, -1, y1, DR.u1 + 0.03, Z + 1); block(X + 0.04, X + 1, DR.v1 + 0.03, y1, DR.u0, DR.u1); block(-X - t, X + 1, -1, y1, Z + 0.1, Z + 1); block(-X - t, X + 1, H + 0.3, y1 + 0.4, -t, Z + 1); }
  // flagstones, with a hollow worn towards the door
  { const gs = loft(60, 48, (u, v, o) => { const x = lerp(-X - 0.3, X + 1.1, u), z = lerp(-0.3, Z + 0.3, v); o.p.set(x, 0.02 * fbm(x * 0.8, z * 0.8) - 0.05 * Math.exp(-((z - 2.2) ** 2) / 1.4) * ss(3, 7, x), z); }, { uv: (u, v, p) => [p.x / 1.9, p.z / 1.9] }); pile.add(slate, gs, undefined, '#b3a996'); }
  // beams and the boards over them
  for (let i = 0; i < 5; i++) pile.add(mats.oak, board(0.42, 0.52, Z + 0.2, 2, 0.05, 0.62), T(-4.95 + i * 2.5, H - 0.22, Z / 2, 0, 0, 0.6 * (R() - 0.5)));
  for (let i = 0; i < 20; i++) pile.add(mats.lime2, board(2 * X, 0.08, 0.49, 0, 0.015), T(0, H + 0.07, 0.25 + i * 0.5));

  // ---- windows: frame, bars, panes, one of them mended
  const frame = (w, h, z, m) => { const A = (x, y, a, b, d, gr) => pile.add(mats.paint, board(a, b, d, gr, 0.02), m.clone().multiply(T(x, y, z)), '#8d9a99'); A(0, 0.07, w, 0.14, 0.22, 0); A(0, h - 0.06, w, 0.12, 0.2, 0); A(-w / 2 + 0.06, h / 2, 0.12, h, 0.2, 1); A(w / 2 - 0.06, h / 2, 0.12, h, 0.2, 1); A(0, h / 2, 0.055, h - 0.1, 0.10, 1); for (const k of [1 / 3, 2 / 3]) A(0, h * k, w - 0.1, 0.05, 0.09, 0); };
  const wm1 = T((W1.u0 + W1.u1) / 2, W1.v0 + 0.06, -1.28), wm2 = T(-X - 1.28, W2.v0, (W2.u0 + W2.u1) / 2, 0, 90); frame(2.26, 2.56, 0, wm1); frame(2.46, 2.9, 0, wm2);
  const pane = new THREE.MeshStandardMaterial({ color: 0x9fb0a8, roughness: 0.10, metalness: 0, transparent: true, opacity: 0.10, depthWrite: false }); own.push(pane);
  pane.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vQ;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvQ = uv;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${NOISE.replace('varying vec3 vCp; varying vec3 vCn; varying vec2 vCu;', 'varying vec2 vQ;')}`).replace('#include <color_fragment>', '#include <color_fragment>\n vec2 q = vQ * vec2(2., 3.), e = abs(fract(q) - .5) * 2.; float salt = smoothstep(.55, 1.05, max(e.x, e.y) * .75 + .5 * f2(vQ * 9.)); diffuseColor.rgb = vec3(.62, .64, .62); diffuseColor.a = .020 + salt * .10 + .03 * smoothstep(.55, .75, f2(vQ * vec2(26., 5.)));'); }; pane.customProgramCacheKey = () => 'kitchen-pane'; pane.defines = { ...pane.defines, USE_UV: '' };
  K.window = { x0: W1.u0, x1: W1.u1, y0: 2.92, y1: W1.v1, z: -1.28, glass: new THREE.Mesh(new THREE.PlaneGeometry(2.2, 2.5), pane) }; K.window.glass.position.set(-2.25, 2.92 + 1.28, -1.28); K.window.glass.renderOrder = 1; root.add(K.window.glass);
  const g2 = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 2.8), pane); g2.position.set(-X - 1.28, 4.15, 4.45); g2.rotation.y = Math.PI / 2; root.add(g2); pile.add(mats.oak, board(1.5, 0.12, 3.1, 2, 0.03, 0.9), T(-X - 0.62, W2.v0 - 0.02, 4.45));

  // ---- the shelf, one thick plank from the corner through the window to the bench
  const SY = 2.92; K.shelf = { top: SY, x0: -5.7, x1: 2.0, z0: 0, z1: 1.15 };
  pile.add(mats.top, board(7.75, 0.17, 1.12, 0, 0.035, 0.92), T(-1.85, SY - 0.085, 0.60)); pile.add(mats.top, board(2.62, 0.17, 1.4, 0, 0.03, 0.8), T(-2.25, SY - 0.09, -0.62));
  for (const x of [-5.1, -0.4, 1.6]) { pile.add(iron, tube([[x, SY - 0.19, 0.03], [x, SY - 0.19, 0.95]], 0.035, 8, 8)); pile.add(iron, tube([[x, SY - 0.95, 0.03], [x, SY - 0.75, 0.10], [x, SY - 0.35, 0.55], [x, SY - 0.2, 0.92]], 0.032, 24, 8)); pile.add(iron, tube([[x, SY - 0.12, 0.035], [x, SY - 1.05, 0.035]], 0.04, 6, 8)); }

  // ---- crockery
  const BL = '#33506b', WH = '#e9e3d3', IN = '#e4dcc9', ST = '#c9bda3';
  const cupProf = (r, h, foot = true) => { const p = [[0.0001, 0.012, ST], [r * 0.60, 0.012, ST], [r * 0.62, 0, ST], [r * 0.70, 0, ST], [r * 0.72, 0.02, WH], [r * 0.93, h * 0.12, WH]]; const n = 4; for (let i = 0; i < n; i++) { const a = h * (0.17 + i * 0.195), b = a + h * 0.115; p.push([r * 0.985, a, WH], [r * 0.985, a, BL], [r, a + 0.004, BL], [r, b - 0.004, BL], [r * 0.985, b, BL], [r * 0.985, b, WH]); } p.push([r * 0.985, h * 0.93, WH, 0.4], [r * 0.99, h * 0.985, WH, 1], [r * 0.965, h, WH, 1], [r * 0.93, h * 0.985, IN, 1], [r * 0.90, h * 0.9, IN], [r * 0.90, h * 0.25, IN], [r * 0.80, h * 0.10, IN], [r * 0.5, h * 0.065, IN], [0.0001, h * 0.06, IN]); return p; };
  const cupGeo = (r = 0.135, h = 0.27) => { const c = turned(cupProf(r, h), 56), hd = tube([[r * 0.92, h * 0.80, 0], [r * 1.35, h * 0.86, 0], [r * 1.72, h * 0.60, 0], [r * 1.45, h * 0.30, 0], [r * 0.90, h * 0.20, 0]], 0.021, 30, 10); return [c, hd]; };
  const cupInto = (P, m, r, h) => { const [c, hd] = cupGeo(r, h); P.add(mats.glazed, c, m); P.add(mats.glazed, hd, m, WH); };
  const plate = (r) => turned([[0.0001, 0.02, ST], [r * 0.55, 0.018, WH], [r * 0.57, 0, ST], [r * 0.62, 0, ST], [r * 0.64, 0.02, WH], [r * 0.99, 0.075, WH, 0.6], [r, 0.085, WH, 1], [r * 0.985, 0.09, BL, 0.6], [r * 0.93, 0.082, BL], [r * 0.93, 0.082, WH], [r * 0.88, 0.076, WH], [r * 0.88, 0.076, BL], [r * 0.85, 0.072, BL], [r * 0.85, 0.072, WH], [r * 0.66, 0.042, IN], [r * 0.58, 0.034, IN], [0.0001, 0.032, IN]], 64);
  // the plate rack over the right half of the shelf, and the cups under it on their own hooks
  const rk = { x0: -0.55, x1: 1.95, y: 4.52 }, rw = rk.x1 - rk.x0, rc = (rk.x0 + rk.x1) / 2;
  pile.add(mats.paint, board(rw, 0.07, 0.62, 0, 0.015), T(rc, rk.y, 0.36), '#7e8c8b'); pile.add(mats.paint, board(rw, 0.07, 0.5, 0, 0.015), T(rc, rk.y + 1.12, 0.3), '#7e8c8b'); for (const x of [rk.x0 + 0.03, rk.x1 - 0.03]) pile.add(mats.paint, board(0.07, 1.25, 0.6, 1, 0.015), T(x, rk.y + 0.56, 0.35), '#7e8c8b'); for (const y of [0.12, 0.60]) pile.add(mats.paint, board(rw, 0.05, 0.04, 0, 0.012), T(rc, rk.y + y, 0.60), '#7e8c8b');
  for (let i = 0; i < 6; i++) { if (i === 4) continue; pile.add(mats.glazed, plate(0.40 + 0.04 * R()), T(rk.x0 + 0.44 + i * 0.33, rk.y + 0.47, 0.15 + 0.10 * (i % 3), 78, 90 * R(), R() * 0)); }
  const swing = []; const pivot = (x, y, z, f, z0, build, parent = root) => { const o = new THREE.Group(), P = new Pile(); o.position.set(x, y, z); build(P, o); o.add(P.build()); parent.add(o); const s = { pivot: o, f, z: z0, x: 0, vx: 0, y: 0, vy: 0 }; swing.push(s); return s; };
  K.items.cups = [0, 1, 2, 3, 4].map((i) => { const x = rk.x0 + 0.34 + i * 0.46; pile.add(brass, tube([[x, rk.y - 0.03, 0.36], [x, rk.y - 0.10, 0.36], [x, rk.y - 0.155, 0.345], [x, rk.y - 0.145, 0.30]], 0.012, 14, 7)); return pivot(x, rk.y - 0.135, 0.345, 1.55 + 0.12 * R(), 0.10 + 0.04 * R(), (P) => { const m = T(0, 0, 0, 0, 0, 0).multiply(T(0.06, -0.20, 0, 0, 0, 78)).multiply(T(-0.215, -0.17, 0)).multiply(T(0, 0, 0, 0, 180 * 0, 0)); cupInto(P, T(0, 0, 0, 0, 88 + 18 * R(), 0).multiply(T(-0.02, 0, 0, 0, 0, 96)).multiply(T(-0.235, -0.16, 0)), 0.135, 0.27); void m; }); });

  // the cup that is in use: tea in it, on a saucer, on the shelf in front of the window
  { const G = new THREE.Group(), P = new Pile(); G.position.set(-3.12, SY, 0.66); P.add(mats.glazed, plate(0.235), T(0, 0, 0, 0, 20)); cupInto(P, T(0, 0.036, 0, 0, 205), 0.150, 0.275); G.add(P.build()); root.add(G); K.items.cup = G;
    const tea = new THREE.MeshStandardMaterial({ color: '#4a1c06', roughness: 0.03, metalness: 0 }); own.push(tea); const d = new THREE.Mesh(new THREE.CircleGeometry(0.1395, 64).rotateX(-Math.PI / 2), tea); d.position.y = 0.036 + 0.232; d.receiveShadow = true; G.add(d); K.items.tea = d; }
  // a flat carpenter's pencil on the shelf
  { const P = new Pile(), hex = new THREE.CylinderGeometry(0.0145, 0.0145, 0.40, 6), tip = new THREE.CylinderGeometry(0.0145, 0.003, 0.055, 6); P.add(mats.wax, hex, undefined, '#7a2a1c'); P.add(mats.match, tip, T(0, -0.2275, 0), '#c49a66'); P.add(mats.wax, new THREE.CylinderGeometry(0.0145, 0.0145, 0.02, 6), T(0, 0.21, 0), '#1d1a18'); const G = P.build(); G.position.set(-2.72, SY + 0.0145, 0.80); G.rotation.set(Math.PI / 2, 0, 0); root.add(G); K.items.pencil = G; }

  // jars, floats, the coil: left of the window, and between things
  const jar = (x, z, r, h, fill, fc, lid = true) => { pile.add(glass, turned([[r * 0.9, 0], [r, 0.02], [r, h * 0.80], [r * 0.72, h * 0.90], [r * 0.72, h]], 40), T(x, SY, z)); if (fill) pile.add(mats.wax, turned([[0.0001, 0.02], [r * 0.93, 0.02], [r * 0.95, 0.05], [r * 0.95, h * fill], [r * 0.6, h * fill + 0.02], [0.0001, h * fill + 0.03]], 36), T(x, SY, z), fc); if (lid) pile.add(mats.oak, turned([[r * 0.68, h * 0.93], [r * 0.68, h], [r * 0.78, h], [r * 0.78, h + 0.06], [r * 0.7, h + 0.08], [0.0001, h + 0.085]], 32), T(x, SY, z), '#e0b890'); };
  jar(-5.35, 0.42, 0.20, 0.62, 0.55, '#c8bca0'); jar(-4.92, 0.30, 0.17, 0.50, 0.7, '#5a3420'); jar(-4.55, 0.55, 0.15, 0.40, 0.35, '#b98a3a');
  const spare = sbb('glass', { color: 0xffffff }); for (const [x, y, z, r] of [[-5.25, SY + 0.21, 0.86, 0.21], [-4.88, SY + 0.17, 0.92, 0.17]]) pile.add(spare, new THREE.SphereGeometry(r, 40, 28), T(x, y, z));
  // green floats in a net on the wall, a coil of rope beside them
  { const c = [[-4.85, 4.35, 0.36, 0.30], [-4.50, 4.10, 0.34, 0.26], [-5.12, 4.02, 0.33, 0.27]]; const gf = new THREE.MeshPhysicalMaterial({ color: '#2f5a49', roughness: 0.08, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.05 }); own.push(gf); gf.name = 'greenfloat'; for (const [x, y, z, r] of c) { pile.add(gf, new THREE.SphereGeometry(r, 36, 24), T(x, y, z)); for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI, P = []; for (let i = 0; i <= 20; i++) { const b = i / 20 * TAU; P.push([x + (r + 0.008) * Math.cos(b) * Math.cos(a), y + (r + 0.008) * Math.sin(b), z + (r + 0.008) * Math.cos(b) * Math.sin(a)]); } pile.add(rope, tube(P, 0.011, 40, 5, 3)); } pile.add(rope, tube([[x, y + r, z], [(x - 4.82) / 2, y + r + 0.25, 0.22].map((q, i) => (i === 0 ? (x + -4.82) / 2 : q)), [-4.82, 5.18, 0.12]], 0.011, 14, 5, 3)); } pile.add(iron, tube([[-4.82, 5.14, -0.03], [-4.82, 5.14, 0.16], [-4.82, 5.22, 0.18]], 0.022, 10, 7)); }
  const coil = (x, y, r, n, P = pile) => { for (let i = 0; i < n; i++) { const q = [], e = 1 + 0.35 * R(), ph = R() * 6; for (let k = 0; k <= 26; k++) { const a = k / 26 * TAU; q.push([Math.sin(a) * (r + 0.02 * Math.sin(a * 2 + ph)), -r * e * (1 - Math.cos(a)) + 0.03, 0.07 + 0.05 * i + 0.035 * Math.sin(a * 2 + ph)]); } P.add(rope, tube(q, 0.030, 90, 8, 2.2), T(x, y, 0.02)); } };

  // ---- hooks, the two coats, the bench
  pile.add(mats.oak, board(2.75, 0.30, 0.10, 0, 0.025, 0.72), T(3.72, 5.22, 0.10)); const hookAt = [[3.05, 5.18], [4.30, 5.18]];
  for (const x of [2.62, 3.05, 4.30, 4.88]) { pile.add(iron, tube([[x, 5.30, 0.13], [x, 5.12, 0.18], [x, 5.07, 0.30], [x, 5.16, 0.38], [x, 5.22, 0.37]], 0.024, 24, 8)); pile.add(iron, tube([[x, 5.30, 0.13], [x, 5.36, 0.26], [x, 5.44, 0.30]], 0.022, 14, 8)); }
  const hers = pivot(hookAt[0][0], 5.10, 0.24, 0.62, 0.10, (P) => { for (const q of coat({ L: 2.35, W: 0.60, sleeve: 1.62, folds: 5, s: 0.7, colour: '#2f3a3f', lining: '#4a4438' })) P.add(mats.cloth, q); for (let i = 0; i < 4; i++) P.add(mats.wax, new THREE.SphereGeometry(0.034, 14, 10).scale(1, 1, 0.45), T(0.085, -0.52 - i * 0.40, 0.50 + 0.035 * i), '#1c1712'); });
  const his = pivot(hookAt[1][0], 5.10, 0.24, 0.55, 0.09, (P) => { for (const q of coat({ L: 3.25, W: 0.68, sleeve: 1.86, folds: 5, s: 1.9, colour: '#40361f', lining: '#3a3022' })) P.add(mats.oilskin, q); });
  K.items.coats = [hers, his]; K.hooks = [hers, his]; pivot(4.88, 5.06, 0.26, 0.9, 0.12, (P) => coil(0, 0.06, 0.34, 4, P)); K.items.coil = swing.at(-1);
  { const y = 1.35, x0 = 2.15, x1 = 5.5, xc = (x0 + x1) / 2; K.bench = { top: 1.55, x0, x1, z0: 0.05, z1: 1.5 }; for (let i = 0; i < 3; i++) pile.add(mats.oak, board(x1 - x0, 0.11, 0.47, 0, 0.03, 0.95), T(xc, y - 0.055, 0.32 + i * 0.48)); for (const x of [x0 + 0.18, x1 - 0.18]) { pile.add(mats.oak, board(0.14, y - 0.1, 1.3, 1, 0.03, 0.8), T(x, (y - 0.1) / 2, 0.78)); } pile.add(mats.oak, board(x1 - x0 - 0.3, 0.26, 0.08, 0, 0.02, 0.8), T(xc, y - 0.24, 1.36));
    // a quilt folded on it, sat flat over the years: what the float comes down on
    const q0 = 2.32, q1 = 4.95, qc = (q0 + q1) / 2, ql = q1 - q0; for (let i = 0; i < 3; i++) { const top = 0.075, yb = y + i * 0.068; pile.add(mats.cloth, loft(90, 40, (u, v, o) => { const a = u * TAU, sq = (c, e) => Math.sign(c) * Math.abs(c) ** e, w = ql / 2 - 0.03 * i + 0.03 * fbm(v * 4 + i * 9, 2), dz = 0.62 - 0.015 * i, k = Math.sin(v * Math.PI) ** 0.22; void w; const x = Math.cos(v * Math.PI) * -1; o.p.set(qc + sq(x, 0.35) * w, yb + top * 0.55 + sq(Math.sin(a), 0.6) * top * 0.55 * (0.35 + 0.65 * k) + (Math.sin(a) > 0 ? 0.030 * fbm(sq(x, 0.35) * w * 2.6 + i, Math.cos(a) * 3.3) + 0.006 * Math.abs(Math.sin((sq(x, 0.35) * w) * 9)) : 0), 0.80 + sq(Math.cos(a), 0.5) * dz * (0.94 + 0.06 * k)); const X2 = o.p.x, Z2 = o.p.z, ch = (Math.floor(X2 / 0.26) + Math.floor(Z2 / 0.26)) & 1; o.c.set(i === 2 ? (ch ? '#8d8676' : '#5a4a44') : i ? '#7c7566' : '#59584f'); }, { wrap: true, uv: (u, v, p) => [p.x, p.z + p.y] })); } }

  // ---- the door: planks, ledges, a latch. It opens into the room and lies back along the right wall
  { const G = new THREE.Group(), P = new Pile(); G.position.set(X + 0.02, 0, DR.u1 - 0.03); for (let i = 0; i < 5; i++) P.add(mats.paint, board(0.13, 5.66, 0.525, 1, 0.02, 0.95), T(0, 2.87, -0.28 - i * 0.532), '#5d6f6c'); for (const y of [0.8, 2.9, 5.0]) P.add(mats.paint, board(0.10, 0.36, 2.5, 2, 0.025, 0.95), T(-0.11, y, -1.34), '#5d6f6c'); for (const y of [0.8, 5.0]) { P.add(iron, tube([[-0.18, y, -0.02], [-0.18, y, -1.9]], 0.045, 10, 8), new THREE.Matrix4().makeScale(1, 1, 1)); } P.add(iron, tube([[-0.18, 2.75, -2.46], [-0.27, 2.82, -2.46], [-0.27, 3.12, -2.46], [-0.18, 3.2, -2.46]], 0.026, 18, 8)); P.add(iron, board(0.05, 0.05, 0.6, 2, 0.015), T(-0.19, 3.3, -2.42)); G.add(P.build()); root.add(G); K.door = { leaf: G, x: X, z0: DR.u0, z1: DR.u1, h: DR.v1, set: (deg) => { G.rotation.y = deg * D; } }; K.door.set(open ?? L.door);
    for (const z of [DR.u0 + 0.06, DR.u1 + 0.02]) pile.add(mats.paint, board(0.16, 5.85, 0.14, 1, 0.02), T(X + 0.18, 2.92, z), '#8d9a99'); pile.add(mats.paint, board(0.16, 0.14, 2.8, 2, 0.02), T(X + 0.18, 5.80, 2.25), '#8d9a99'); pile.add(sbb('limestone', { joints: false }), board(1.5, 0.24, 3.0, 2, 0.05), T(X + 0.75, -0.10, 2.25)); }

  // ---- table and chair
  { const y = 2.15, cx = -0.6, cz = 5.0; K.table = { top: y, x0: cx - 2.6, x1: cx + 2.6, z0: cz - 1.3, z1: cz + 1.3 }; for (let i = 0; i < 4; i++) pile.add(mats.top, board(5.2, 0.17, 0.645, 0, 0.022), T(cx, y - 0.085 - 0.004 * (i % 2), cz - 0.975 + i * 0.65)); pile.add(mats.oak, board(4.7, 0.34, 0.09, 0, 0.015, 0.8), T(cx, y - 0.34, cz - 1.1)); pile.add(mats.oak, board(4.7, 0.34, 0.09, 0, 0.015, 0.8), T(cx, y - 0.34, cz + 1.1)); for (const a of [-1, 1]) { pile.add(mats.oak, board(0.09, 0.34, 2.1, 2, 0.015, 0.8), T(cx + a * 2.3, y - 0.34, cz)); for (const b of [-1, 1]) pile.add(mats.oak, board(0.26, y - 0.17, 0.26, 1, 0.04, 0.8), T(cx + a * 2.3, (y - 0.17) / 2, cz + b * 1.08)); } }
  { const P = new Pile(), y = 1.3; for (const a of [-0.55, 0.55]) { P.add(mats.oak, board(0.11, 2.7, 0.11, 1, 0.03, 0.7), T(a, 1.35, 0.55, -4)); P.add(mats.oak, board(0.11, y, 0.11, 1, 0.03, 0.7), T(a, y / 2, -0.52)); } for (const q of [1.75, 2.1, 2.45]) P.add(mats.oak, board(1.1, 0.17, 0.05, 0, 0.02, 0.7), T(0, q, 0.60)); P.add(mats.oak, board(1.25, 0.09, 1.2, 0, 0.03, 0.75), T(0, y, 0)); const G = P.build(); G.position.set(0.7, 0, 7.05); G.rotation.y = 0.35; root.add(G); K.items.chair = G; }

  // ---- the stove at the right wall, its pipe, a kettle
  { const x = 5.2, z = 7.7; pile.add(mats.rust, board(1.7, 1.9, 2.1, 1, 0.05), T(x, 1.25, z)); pile.add(mats.rust, board(1.9, 0.10, 2.35, 0, 0.03), T(x, 2.24, z)); for (const a of [-0.6, 0.6]) for (const b of [-0.8, 0.8]) pile.add(mats.rust, new THREE.CylinderGeometry(0.09, 0.06, 0.32, 12), T(x + a, 0.15, z + b)); pile.add(mats.rust, board(0.07, 0.75, 0.85, 1, 0.03), T(x - 0.87, 1.55, z - 0.45)); pile.add(mats.rust, board(0.07, 0.95, 0.85, 1, 0.03), T(x - 0.87, 1.40, z + 0.52)); pile.add(brass, tube([[x - 1.02, 2.12, z - 1.05], [x - 1.02, 2.12, z + 1.05]], 0.028, 8, 10)); pile.add(mats.rust, new THREE.CylinderGeometry(0.24, 0.24, 4.4, 28), T(x + 0.35, 4.45, z + 0.5)); for (const y of [2.5, 4.4]) pile.add(mats.rust, new THREE.CylinderGeometry(0.27, 0.27, 0.10, 28), T(x + 0.35, y, z + 0.5));
    pile.add(mats.enamel, turned([[0.0001, 0, '#46596a'], [0.40, 0, '#46596a'], [0.44, 0.05, '#46596a', 0.7], [0.42, 0.28, '#46596a'], [0.30, 0.50, '#46596a'], [0.20, 0.56, '#46596a', 0.5], [0.19, 0.60, '#23211f', 0.5], [0.05, 0.64, '#46596a'], [0.05, 0.70, '#1a1816'], [0.0001, 0.72, '#1a1816']], 48), T(x - 0.2, 2.29, z - 0.5)); pile.add(mats.enamel, tube([[x - 0.55, 2.52, z - 0.5], [x - 0.80, 2.66, z - 0.5], [x - 0.92, 2.88, z - 0.5]], 0.055, 16, 10), undefined, '#46596a'); pile.add(iron, tube([[x - 0.2, 2.75, z - 0.86], [x - 0.2, 3.12, z - 0.7], [x - 0.2, 3.12, z - 0.3], [x - 0.2, 2.75, z - 0.14]], 0.022, 26, 8)); }

  // ---- the paraffin lamp: brass font, chimney, flame. Origin at its foot
  const mode = lampMode ?? (light === 'lamp' ? 'table' : 'hang'), lit = L.lamp > 0; const LG = new THREE.Group(); K.items.lamp = LG;
  { const P = new Pile(); P.add(brass, turned([[0.0001, 0], [0.24, 0], [0.245, 0.02], [0.23, 0.05], [0.12, 0.09], [0.075, 0.15], [0.07, 0.20], [0.10, 0.24], [0.21, 0.29], [0.245, 0.37], [0.22, 0.45], [0.12, 0.50], [0.10, 0.51], [0.10, 0.56], [0.13, 0.57], [0.13, 0.63], [0.115, 0.65], [0.05, 0.655], [0.045, 0.70], [0.0001, 0.70]], 56)); P.add(brass, tube([[0.12, 0.60, 0], [0.22, 0.60, 0]], 0.009, 6, 7)); P.add(brass, new THREE.CylinderGeometry(0.036, 0.036, 0.014, 20), T(0.225, 0.60, 0, 0, 0, 90)); LG.add(P.build());
    const gl = turned([[0.110, 0.63], [0.112, 0.70], [0.158, 0.80], [0.160, 0.86], [0.120, 0.98], [0.082, 1.12], [0.075, 1.42], [0.078, 1.44]], 48), chim = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.06, transparent: true, opacity: 1, depthWrite: false, side: THREE.DoubleSide }); chim.name = 'chimney'; own.push(chim); chim.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', 'float nv = abs(dot(normal, normalize(vViewPosition))), rim = pow(1. - nv, 2.5); outgoingLight = totalSpecular + rim * reflectedLight.indirectDiffuse * .35; diffuseColor.a = .03 + .42 * rim;\n#include <opaque_fragment>'); }; chim.customProgramCacheKey = () => 'kitchen-chimney'; const c = new THREE.Mesh(gl, chim); c.renderOrder = 4; LG.add(c); own.push(gl);
    const fl = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { k: { value: lit ? 1 : 0 }, t: { value: 0 } }, vertexShader: 'varying vec3 n, v; varying float y; uniform float t; void main() { vec3 p = position; float q = smoothstep(0., .19, p.y - .69); p.x += q * q * .008 * sin(t * 5.1 + p.y * 9.); y = q; vec4 m = modelViewMatrix * vec4(p, 1.); n = normalMatrix * normal; v = -m.xyz; gl_Position = projectionMatrix * m; }', fragmentShader: 'varying vec3 n, v; varying float y; uniform float k; void main() { float f = abs(dot(normalize(n), normalize(v))); vec3 c = mix(vec3(.10, .22, .9) * .8, vec3(1., .50, .13) * 34., smoothstep(.02, .30, y)); c = mix(c, vec3(1., .62, .24) * 60., smoothstep(.2, .6, y) * f); gl_FragColor = vec4(c * k * pow(f, 1.3), 1.); }' }); const fm = new THREE.Mesh(turned([[0.045, 0.69], [0.058, 0.72], [0.056, 0.76], [0.034, 0.82], [0.010, 0.88], [0.0001, 0.90]], 28), fl); fm.scale.z = 0.55; fm.renderOrder = 3; fm.visible = lit; LG.add(fm); K.items.flame = fl; K.flameMesh = fm; own.push(fl); }
  const hx = 0.55, hz = 4.3, hy = H - 0.48; let hung = null;
  hung = pivot(hx, hy, hz, 0.42, 0.07, (P, o) => { const dy = -(hy - 4.12); P.add(iron, tube([[0, 0.02, 0], [0, dy + 1.75, 0]], 0.014, 6, 6)); for (const a of [-1, 1]) P.add(iron, tube([[0, dy + 1.75, 0], [a * 0.20, dy + 1.62, 0], [a * 0.33, dy + 1.2, 0], [a * 0.33, dy + 0.5, 0], [a * 0.25, dy + 0.30, 0]], 0.014, 30, 6)); P.add(iron, new THREE.TorusGeometry(0.235, 0.015, 8, 40), T(0, dy + 0.29, 0, 90)); P.add(mats.enamel, turned([[0.10, dy + 1.56, '#59675f'], [0.13, dy + 1.55, '#59675f', 0.6], [0.72, dy + 1.18, '#59675f'], [0.76, dy + 1.12, '#59675f', 1], [0.75, dy + 1.12, '#ded7c4', 1], [0.70, dy + 1.17, '#ded7c4'], [0.12, dy + 1.53, '#ded7c4'], [0.09, dy + 1.545, '#ded7c4']], 64)); if (mode === 'hang') { LG.position.set(0, dy, 0); o.add(LG); } });
  K.items.hanging = hung; if (mode === 'table') { LG.position.set(...lampAt); root.add(LG); } pile.add(iron, tube([[hx, H - 0.3, hz], [hx, hy - 0.02, hz], [hx + 0.03, hy - 0.05, hz]], 0.02, 10, 7));

  // ---- outside: the sky, the sea, a far head of land. Always level
  const ext = new THREE.Mesh(new THREE.SphereGeometry(300, 48, 32), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { up: { value: new V(0, 1, 0) }, zen: { value: new V(...L.zen) }, hor: { value: new V(...L.hor) }, glow: { value: new V(...L.glow) }, sun: { value: new V(...L.dir).normalize() }, k: { value: L.view * 2.0 }, t: { value: 0 }, Q: { value: new THREE.Matrix3() } },
    vertexShader: 'varying vec3 d; void main() { d = position; gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.); gl_Position.z = gl_Position.w * .99999; }',
    fragmentShader: `${NOISE.replace('varying vec3 vCp; varying vec3 vCn; varying vec2 vCu;', '')} varying vec3 d; uniform mat3 Q; uniform vec3 zen, hor, glow, sun; uniform float k, t;
      vec3 sky(vec3 r) { float y = max(r.y, 0.), s = max(dot(normalize(vec3(r.x, r.y * .6, r.z)), normalize(vec3(sun.x, .05, sun.z))), 0.); vec3 c = mix(hor, zen, 1. - exp(-y * 3.4)); c += glow * pow(s, 5.) * exp(-y * 4.) * .55; vec2 q = r.xz / (y + .12); float cl = smoothstep(.50, .78, f2(q * vec2(.35, 1.1) + 3.)) * exp(-y * 1.2); return mix(c, hor * 1.12 + glow * .10, cl * .55); }
      void main() { vec3 r = normalize(Q * d); vec3 c; float w = fwidth(r.y) + 1e-5;
        vec3 up = sky(r); float az = atan(r.x, -r.z); float land = .018 * smoothstep(-1.05, -.55, az) * smoothstep(.05, -.42, az) * (.55 + .9 * f2(vec2(az * 9., 1.))) - .0005; up = mix(up, mix(hor * .62, zen * .55, .5), smoothstep(-w, w, land - r.y) * .75);
        vec3 m = r; m.y = abs(r.y) + .004; float dist = 6. / max(-r.y, 1e-3), rip = (f2(r.xz * dist * vec2(.9, 2.6)) - .5) * .05; vec3 dn = sky(normalize(m + vec3(rip, abs(rip) * .6, 0.))); float F = .05 + .95 * pow(1. - min(abs(r.y) * 1.15, 1.), 5.); dn = mix(vec3(.045, .085, .100) * hor, dn * vec3(.60, .68, .74), F); dn = mix(dn, hor * .80, exp(min(r.y, 0.) * 220.) * .35);
        c = mix(dn, up, smoothstep(-w, w, r.y)); gl_FragColor = vec4(c * k, 1.); }` })); ext.frustumCulled = false; ext.renderOrder = -10; root.add(ext); own.push(ext.geometry, ext.material);
  // the step and the turf outside the door
  pile.add(sbb('limestone'), loft(20, 20, (u, v, o) => o.p.set(lerp(X + 1.4, 30, u), -0.28 - 0.6 * u * u * 4, lerp(-12, 20, v)), { uv: (u, v, p) => [p.x, p.z] }), undefined, '#c9bf9c');

  // ---- light
  const LT = K.lights, lamp = (l) => { l.shadow.normalBias = 0; l.shadow.bias = 0; root.add(l); if (l.target) root.add(l.target); return l; };
  LT.sky = []; const sky = (pos, to, I, ang, size, jit, r = 5) => { if (!(I > 0)) return; const l = lamp(new THREE.SpotLight(new THREE.Color(...L.sky), I, 0, ang * D, 0.55, 2)); l.position.set(...pos); l.target.position.set(...to); l.castShadow = true; l.shadow.mapSize.set(size, size); l.shadow.radius = r; l.shadow.camera.near = 0.15; l.shadow.camera.far = 24; l.userData = { home: new V(...pos), jit }; LT.sky.push(l); return l; };
  for (let i = 0; i < 3; i++) sky([-X - 0.95, 3.55 + 0.75 * [0, 1.9, 1][i], 3.55 + 0.9 * i], [-1.5, 2.6, 4.45], L.key / 3, 68, 2048, [0, 0.42, 0.42], 7);
  sky([-2.25, 4.45, -0.95], [-2.1, 2.7, 4], L.side, 66, 1024, [0.7, 0.6, 0], 6); sky([X + 0.55, 4.0, 2.25], [2, 1.4, 3.2], L.doorSky, 66, 1024, [0, 0.9, 0.8], 6);
  if (L.sunI > 0) { const s = LT.sun = lamp(new THREE.DirectionalLight(new THREE.Color(...L.sun), L.sunI)), d = new V(...L.dir).normalize(), c = new V(0, 3, 4); s.position.copy(c).addScaledVector(d, 30); s.target.position.copy(c); s.castShadow = true; s.shadow.mapSize.set(8192, 8192); s.shadow.radius = 1.8; const q = s.shadow.camera; q.left = q.bottom = -10; q.right = q.top = 10; q.near = 5; q.far = 50; q.updateProjectionMatrix(); s.shadow.normalBias = 0.01; }
  if (lit) { const w = new THREE.Color(1, 0.50, 0.185), k = lamp(new THREE.SpotLight(w, L.lamp, 0, 62 * D, 0.5, 2)); k.castShadow = true; k.shadow.mapSize.set(2048, 2048); k.shadow.radius = 5; k.shadow.camera.near = 0.24; k.shadow.camera.far = 16; k.userData = { home: new V(), jit: [0.05, 0.09, 0.05] }; LT.lamp = k; const p = lamp(new THREE.PointLight(w, L.lamp * 0.42, 0, 2)); p.castShadow = true; p.shadow.mapSize.set(1024, 1024); p.shadow.camera.near = 0.24; p.shadow.camera.far = 20; LT.fill = p; }

  if (dress) await dress(K); root.add(pile.build()); { const s = new THREE.Mesh(mergeGeometries(shell), hide); s.castShadow = true; s.name = 'shell'; root.add(s); }
  // dust in the light
  { const n = 420, P = new Float32Array(n * 3), S = new Float32Array(n); for (let i = 0; i < n; i++) { P.set([lerp(-5.8, 6, R()), lerp(0.4, 6.2, R()), lerp(0.3, 9, R())], i * 3); S[i] = R(); } const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.BufferAttribute(P, 3)); q.setAttribute('s', new THREE.BufferAttribute(S, 1));
    const d = new V(...L.dir).normalize(), m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { t: { value: 0 }, sun: { value: d }, sc: { value: new THREE.Color(...L.sun).multiplyScalar(L.sunI > 0 ? 0.9 : 0) }, sk: { value: new THREE.Color(...L.sky).multiplyScalar(L.key * 0.0012) }, lp: { value: new THREE.Vector4(0, 0, 0, L.lamp * 0.10) }, h: { value: 804 } },
      vertexShader: 'attribute float s; uniform float t, h; uniform vec3 sun, sc, sk; uniform vec4 lp; varying vec3 c; void main() { vec3 p = position + vec3(sin(t * .31 + s * 40.), sin(t * .23 + s * 71.) - .4 * sin(t * .1), cos(t * .27 + s * 53.)) * .16; vec4 v = modelViewMatrix * vec4(p, 1.); float k = (6.2 - p.x) / sun.x; vec3 q = p + sun * k; float in1 = step(.95, q.z) * step(q.z, 3.55) * step(q.y, 5.75); vec3 e = p - lp.xyz; c = (sc * in1 + sk * exp(-(p.x + 6.2) * .35) + vec3(1., .5, .18) * lp.w / (dot(e, e) + .4)) * (.25 + s); float r = .0065 + .006 * s; float a = r * projectionMatrix[1][1] * h / -v.z; gl_PointSize = max(a, 1.2); c *= min(1., a * a / 1.44); gl_Position = projectionMatrix * v; }',
      fragmentShader: 'varying vec3 c; void main() { float d = length(gl_PointCoord - .5); gl_FragColor = vec4(c * smoothstep(.5, .1, d), 1.); }' }); const o = new THREE.Points(q, m); o.frustumCulled = false; o.renderOrder = 6; root.add(o); K.items.dust = o; own.push(q, m); }

  // ---- gravity, and the things that obey it
  let gx = 0, gz = 0; const M3 = new THREE.Matrix4(), size = F.renderer.getSize(new THREE.Vector2());
  K.tilt = (x = 0, z = 0) => { gx = x * D; gz = z * D; K.up.set(-Math.sin(gx), Math.cos(gx) * Math.cos(gz), -Math.sin(gz)).normalize(); F.lean = K.up; };
  K.roll = (yaw = 0) => { const a = yaw * D; return -(Math.cos(a) * gx - Math.sin(a) * gz) / D * -1; };
  const S2 = [[0, 0, 0], [0.5, -0.5, 0.33], [-0.5, 0.17, -0.5], [0.17, 0.5, -0.17], [-0.25, -0.33, 0.5], [0.33, 0.33, -0.33], [-0.5, -0.17, 0.17], [0.0, -0.4, 0.4]], tmp = new V();
  /** t: second of the shot. Swings what hangs, levels the tea and the sea, moves the lights about in their windows (that is what makes their shadows soft). */
  K.update = (t, dt = 1 / 240) => {
    const n = Math.max(1, Math.ceil(dt / 0.004)), h = dt / n; for (const s of swing) { const w = s.f * TAU; for (let i = 0; i < n; i++) { s.vx += (w * w * (gx - s.x) - 2 * s.z * w * s.vx) * h; s.x += s.vx * h; s.vy += (w * w * (gz - s.y) - 2 * s.z * w * s.vy) * h; s.y += s.vy * h; } s.pivot.rotation.set(-s.y, 0, s.x); }
    K.items.tea.rotation.set(-gz, 0, gx); ext.material.uniforms.Q.value.setFromMatrix4(M3.makeRotationFromEuler(new THREE.Euler(gz, 0, -gx))); ext.material.uniforms.t.value = t; K.items.flame.uniforms.t.value = t; K.items.dust.material.uniforms.t.value = t; K.items.dust.material.uniforms.h.value = size.y / 2;
    const j = S2[Math.round((t * 30 - Math.floor(t * 30 + 1e-6)) * 8) & 7]; frameUniform[2] = Math.round((t * 30 - Math.floor(t * 30 + 1e-6)) * 32) & 31; for (const l of LT.sky) l.position.set(l.userData.home.x + j[0] * l.userData.jit[0], l.userData.home.y + j[1] * l.userData.jit[1], l.userData.home.z + j[2] * l.userData.jit[2]);
    if (LT.lamp) { LG.updateWorldMatrix(true, false); tmp.set(0, 0.80, 0).applyMatrix4(LG.matrixWorld); const f = 1 + 0.02 * Math.sin(t * 7.3) + 0.015 * Math.sin(t * 12.1 + 1), a = aim ?? [-0.6, 2.15, 5.2]; LT.lamp.position.copy(tmp).add(new V(j[0] * 0.05, j[1] * 0.10, j[2] * 0.05)); LT.lamp.target.position.set(...(a.isVector3 ? a.toArray() : a)); LT.fill.position.copy(LT.lamp.position); LT.lamp.intensity = L.lamp * f; LT.fill.intensity = L.lamp * 0.42 * f; K.items.dust.material.uniforms.lp.value.set(tmp.x, tmp.y, tmp.z, L.lamp * 0.10); }
    const w = F.world.sun; if (w) { F.camera.getWorldDirection(tmp); w.position.copy(w.target.position).addScaledVector(tmp, -100); }                       // no shafts from a sun that is not here
  };
  K.level = L; Object.assign(F.grade, { exposure: L.exposure, contrast: L.contrast, saturation: L.saturation, tint: L.tint, bloom: L.bloom, vignette: L.vignette });

  lap('built');
  // ---- bake: bounce light, then what the glass sees
  K.tilt(0, 0); K.update(0, 0); g.materials.warm(['iron', 'brass', 'rope', 'slate', 'glass', 'limestone']); await g.materials.ready; lap('materials');
  K.bake = async (at = probe) => {
    const r = F.renderer, seen = F.bird.root.visible, keep = [ext, K.items.dust, K.flameMesh, K.window.glass, g2], was = keep.map((o) => o.visible); F.bird.root.visible = false; const bg = F.scene.background; F.scene.background = new THREE.Color(0);
    if (!K.grid) { K.grid = new LightProbeGridWebGL(12.2, 6.4, 9.8, 8, 5, 7); K.grid.position.set(0, 3.28, 5.0); F.scene.add(K.grid); }
    // everything is compiled once, in the background, for the picture and the bake alike: same lights, same kind of target, reflections of the same size
    const cube = () => new THREE.WebGLCubeRenderTarget(512, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }), pm = new THREE.PMREMGenerator(r), dark = cube(), black = pm.fromCubemap(dark.texture), like = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
    F.scene.environment = black.texture; F.scene.environmentIntensity = 1; K.grid._ensureTextures(); r.setRenderTarget(like); const job = r.compileAsync(F.scene, F.camera); r.setRenderTarget(null); await job; lap('compiled'); keep.forEach((o) => (o.visible = false)); K.grid.bake(r, F.scene, { cubemapSize: 12, near: 0.05, far: 60, bounces: 2 }); r.getContext().finish(); lap('bounce'); keep.forEach((o, i) => (o.visible = was[i]));
    const rt = cube(), cc = new THREE.CubeCamera(0.05, 400, rt); cc.position.set(...at); const ac = r.autoClear; r.autoClear = true; F.scene.add(cc); cc.update(r, F.scene); F.scene.remove(cc); r.autoClear = ac;
    const e = pm.fromCubemap(rt.texture); K.env?.dispose(); K.env = e; F.scene.environment = e.texture; F.scene.environmentIntensity = 1; pm.dispose(); rt.dispose(); black.dispose(); dark.dispose(); like.dispose(); lap('reflections'); F.scene.background = bg; F.bird.root.visible = seen; };
  await K.bake();
  K.dispose = () => { F.scene.remove(root, K.grid); root.traverse((o) => o.geometry?.dispose()); for (const m of Object.values(mats)) m.dispose(); for (const o of own) o.dispose(); K.grid.dispose(); K.env.dispose(); };
  return K;
}
