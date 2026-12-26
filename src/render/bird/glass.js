// The net float: thick hand-blown glass, brass band with a hatch, tarred cord, a pressed sprig of
// tansy, the light it throws on the ground, and the shards it becomes.
import {
  SphereGeometry, BufferGeometry, BufferAttribute, DataTexture, RGBAFormat, UnsignedByteType, LinearMipmapLinearFilter, LinearFilter, RepeatWrapping, ClampToEdgeWrapping,
  MeshStandardMaterial, Vector3, Color, CustomBlending, AddEquation, OneFactor, ZeroFactor, SrcColorFactor, DstColorFactor, SrcAlphaFactor, FrontSide, BackSide, DoubleSide, GreaterDepth, Sphere, PlaneGeometry, Mesh, Matrix4,
} from 'three';
import { Builder } from './parts.js';
import { rng } from './feathers.js';

export const R_OUT = 0.5, R_IN = 0.474;

// ---- flaws: seed bubbles, scratches, wear -----------------------------------------------------
// Equirectangular map in shell space. RG = normal offset, B = bubble rim light/dark, A = scuffing.
export function bakeFlaws(W = 2048) {
  const H = W / 2, R = rng(41), f = new Float32Array(W * H * 4);
  const splat = (lon, lat, rx, fn) => {                       // rx in radians of arc; visits texels near (lon, lat)
    const cl = Math.max(0.12, Math.cos(lat)), px = (lon / (Math.PI * 2) + 0.5) * W, py = (lat / Math.PI + 0.5) * H, ex = Math.ceil(rx / cl / (Math.PI * 2) * W) + 1, ey = Math.ceil(rx / Math.PI * H) + 1;
    for (let y = Math.max(0, Math.floor(py - ey)); y <= Math.min(H - 1, py + ey); y++) for (let x = Math.floor(px - ex); x <= px + ex; x++) {
      const dx = (x + 0.5 - px) / W * Math.PI * 2 * cl, dy = (y + 0.5 - py) / H * Math.PI; fn(dx, dy, ((y * W + ((x % W) + W) % W) * 4));
    }
  };
  // bubbles, drawn out a little along the direction the glass was spun
  for (let i = 0; i < 330; i++) {
    const lat = Math.asin(R() * 1.9 - 0.95), lon = (R() - 0.5) * Math.PI * 2, big = R() ** 7, r = 0.0045 + 0.0085 * R() ** 3 + 0.020 * big, st = 1 + R() * 0.9;
    splat(lon, lat, r * st * 1.3, (dx, dy, k) => {
      const d = Math.hypot(dx / st, dy) / r; if (d > 1.25) return;
      const slope = d < 1 ? d * d * d * 0.95 : 0; f[k] += dx / st / r * slope; f[k + 1] += dy / r * slope;
      f[k + 2] = Math.max(f[k + 2], d < 1 ? Math.pow(d, 5) : Math.max(0, 1 - (d - 1) * 4) * 0.6);
    });
  }
  // scratches: short arcs, most of them faint, denser round the middle where it has rolled on shingle
  for (let i = 0; i < 520; i++) {
    let lat = (R() + R() + R() - 1.5) * 0.9, lon = (R() - 0.5) * Math.PI * 2, a = R() * Math.PI * 2; const len = 0.03 + 0.20 * R() ** 2, bend = (R() - 0.5) * 5, amp = 0.10 + 0.55 * R() ** 5, step = 0.0024;
    for (let s = 0; s < len; s += step) {
      const fade = Math.sin(s / len * Math.PI), nx = -Math.sin(a), ny = Math.cos(a); a += bend * step; lat += Math.sin(a) * step; lon += Math.cos(a) * step / Math.max(0.2, Math.cos(lat));
      splat(lon, lat, 0.0022, (dx, dy, k) => { const d = dx * nx + dy * ny, g = Math.max(0, 1 - Math.hypot(dx, dy) / 0.0028) * amp * fade * 0.4; f[k] += nx * Math.sign(d) * g * 0.5; f[k + 1] += ny * Math.sign(d) * g * 0.5; f[k + 3] = Math.min(1, f[k + 3] + g); });
    }
  }
  for (let i = 0; i < 1500; i++) splat((R() - 0.5) * Math.PI * 2, (R() - 0.5) * 2.6, 0.004, (dx, dy, k) => { f[k + 3] = Math.min(1, f[k + 3] + Math.max(0, 1 - Math.hypot(dx, dy) / 0.0035) * 0.5); });  // pits
  const d = new Uint8Array(W * H * 4);
  for (let i = 0; i < f.length; i += 4) { d[i] = Math.max(0, Math.min(255, 127.5 + f[i] * 127.5)); d[i + 1] = Math.max(0, Math.min(255, 127.5 + f[i + 1] * 127.5)); d[i + 2] = Math.min(255, f[i + 2] * 255); d[i + 3] = Math.min(255, f[i + 3] * 255); }
  const t = new DataTexture(d, W, H, RGBAFormat, UnsignedByteType);
  t.wrapS = RepeatWrapping; t.wrapT = ClampToEdgeWrapping; t.minFilter = LinearMipmapLinearFilter; t.magFilter = LinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
  return t;
}

// ---- glass shading -------------------------------------------------------------------------------
const GLASS_PARS = /* glsl */`
varying vec3 vShell; varying mat3 vShellToView;
uniform sampler2D uFlaws; uniform vec3 uAbsorb; varying vec3 uCentre; // ball centre in view space
#define R_OUT ${R_OUT.toFixed(4)}
#define R_IN ${R_IN.toFixed(4)}
const vec3 cGreen = vec3(0.16, 0.44, 0.34);
// How far light travels in the wall on one side of the ball, from the impact parameter of the ray.
// Looking straight through, most of the wall's tint is left out so the bird keeps her colours; it returns towards the rim.
float wallPath(float b) { return sqrt(max(R_OUT * R_OUT - b * b, 0.0)) - sqrt(max(R_IN * R_IN - b * b, 0.0)) - (R_OUT - R_IN) * 0.72; }
// Slow swells left by the blowpipe: gradient of a few sines, in shell space.
vec3 ripple(vec3 p, float k) {
  vec3 g = cos(p.yzx * 7.0 * k + vec3(1.3, 4.1, 0.6)) * 0.55 + cos(p.zxy * 13.0 * k + p.xyz * 5.0 + vec3(2.0, 0.4, 5.2)) * 0.35 + cos(p.xyz * 23.0 * k + p.zxy * 11.0) * 0.20;
  return g;
}
// How far a ray that passes the centre at b (share of the radius) is turned by the whole hollow ball, towards the axis.
// Through the middle almost nothing; near the rim it swings outwards; past the inner wall it is mirrored inside the glass.
float swing(float b) {
  float s1 = min(b, 0.9999), g1 = s1 / 1.5, g2 = min(g1 * R_OUT / R_IN, 1.0), a2 = g2 * 1.5, d = 2.0 * (asin(s1) - asin(g1) + asin(g2));
  return d - (a2 < 1.0 ? 2.0 * asin(a2) : PI);
}
float fresnel(float c, float f0) { return f0 + (1.0 - f0) * pow(1.0 - saturate(c), 5.0); }
float ggx(float nh, float a) { float a2 = a * a, d = nh * nh * (a2 - 1.0) + 1.0; return a2 / (PI * d * d); }
vec3 env(vec3 dirView, float rough) {
  #ifdef USE_ENVMAP
    return textureLod(envMap, envMapRotation * transformDirectionByInverseViewMatrix(dirView, viewMatrix), roughnessToMip(rough)).rgb * envMapIntensity;
  #else
    return vec3(0.0);
  #endif
}
vec4 flaws(vec3 s, out vec3 bump) {
  vec3 p = normalize(s); vec2 uv = vec2(atan(p.z, p.x) / 6.2831853 + 0.5, asin(clamp(p.y, -1.0, 1.0)) / 3.14159265 + 0.5);
  vec2 dx = dFdx(uv), dy = dFdy(uv); dx.x -= floor(dx.x + 0.5); dy.x -= floor(dy.x + 0.5);          // the seam in longitude must not pick the last mip
  vec4 f = textureGrad(uFlaws, uv, dx, dy);
  vec3 east = normalize(vec3(-p.z, 0.0, p.x) + 1e-5), north = cross(p, east);
  bump = east * (f.r - 0.498) * 2.0 - north * (f.g - 0.498) * 2.0;
  return f;
}
`;
// Light loop hook: the highlight of whatever lights the scene has, on two surfaces at once.
const GLASS_LIGHT = /* glsl */`
vec3 gN1, gN2; float gRough; vec3 gSum = vec3(0.0); vec3 gLit = vec3(0.0);
void RE_Direct_Glass(const in IncidentLight L, const in vec3 pos, const in vec3 N, const in vec3 V, const in vec3 cc, const in PhysicalMaterial m, inout ReflectedLight r) {
  vec3 H = normalize(L.direction + V); float f = fresnel(dot(V, H), 0.04);
  // a needle-sharp glint with the soft bloom of a worn surface round it
  float a = saturate(dot(gN1, L.direction)) * (0.7 * ggx(saturate(dot(gN1, H)), gRough) + 0.3 * ggx(saturate(dot(gN1, H)), gRough * 3.5)) + 0.5 * saturate(dot(gN2, L.direction)) * ggx(saturate(dot(gN2, H)), gRough * 2.2);
  gSum += L.color * a * f * 0.25;
  gLit += L.color * (0.35 + 0.65 * saturate(dot(N, L.direction)));
}
`;
const VERT_PARS = 'varying vec3 vShell; varying mat3 vShellToView; varying vec3 uCentre;';

function glassMaterial(uniforms, layer) {
  const m = new MeshStandardMaterial({ roughness: 0.03, metalness: 0, side: layer === 'back' ? BackSide : FrontSide, transparent: true, depthWrite: false });
  m.blending = CustomBlending; m.blendEquation = AddEquation;
  if (layer === 'tint') { m.blendSrc = ZeroFactor; m.blendDst = SrcColorFactor; }      // multiplies what is behind: true coloured absorption
  else { m.blendSrc = OneFactor; m.blendDst = SrcAlphaFactor; }                        // adds reflections, alpha = what still gets through
  m.blendSrcAlpha = ZeroFactor; m.blendDstAlpha = OneFactor;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${VERT_PARS}`).replace('#include <begin_vertex>', 'vec3 transformed = position; vShell = position; vShellToView = normalMatrix; uCentre = modelViewMatrix[3].xyz;');
    if (layer === 'tint') {
      sh.fragmentShader = `#define STANDARD\nvarying vec3 vViewPosition;\n#include <common>\n#include <fog_pars_fragment>\n#include <lights_pars_begin>\nvarying vec3 vNormal;\n${GLASS_PARS.replace(/vec3 env\([\s\S]*?\n}\n/, '')}
        void main() {
          vec3 V = normalize(vViewPosition); vec3 bump; vec4 fl = flaws(vShell, bump);
          float b = length(cross(uCentre, V)); float path = wallPath(b);
          // both walls lie between us and whatever is behind the ball; the bird is behind only one, so split the difference
          vec3 T = exp(-uAbsorb * path * 1.45);
          T *= 1.0 - 0.45 * fl.b - 0.10 * fl.a;
          gl_FragColor = vec4(T, 1.0);
        }`;
      return;
    }
    const back = layer === 'back';
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <lights_physical_pars_fragment>', `#include <lights_physical_pars_fragment>\n${GLASS_PARS}\n${GLASS_LIGHT}\n#undef RE_Direct\n#define RE_Direct RE_Direct_Glass\n#undef RE_IndirectDiffuse\n#undef RE_IndirectSpecular\n`)
      .replace('#include <normal_fragment_maps>', /* glsl */`
        vec3 V = normalize(vViewPosition), bump; vec4 fl = flaws(vShell, bump);
        vec3 Pv = -vViewPosition;
        float face = ${back ? '-1.0' : '1.0'};
        vec3 rip = vShellToView * (ripple(vShell * 1.0, 1.0) * 0.016 + bump * 0.55), rip2 = vShellToView * (ripple(vShell + 3.7, 1.2) * 0.030);
        vec3 nOut = normalize((Pv - uCentre) * face + rip);
        // the second surface of the wall: where this ray crosses the inner sphere, reflecting at its own angle
        float tca = dot(uCentre - Pv, -V), d2 = dot(uCentre - Pv, uCentre - Pv) - tca * tca; float hit = R_IN * R_IN - d2;
        vec3 Pi = Pv - V * (tca - face * sqrt(max(hit, 0.0)));
        float inner = smoothstep(0.0, 0.012, hit);
        vec3 nIn = normalize((Pi - uCentre) * face + rip2 + rip * 0.4);
        normal = nOut; gN1 = nOut; gN2 = nIn; gRough = 0.022 + 0.22 * fl.a;`)
      .replace(/#include <lights_fragment_maps>[\s\S]*#include <opaque_fragment>/, /* glsl */`
        float b = length(cross(uCentre, V)), path = wallPath(b);
        float c1 = dot(nOut, V), c2 = dot(nIn, V);
        float F1 = fresnel(c1, 0.042), F2 = fresnel(c2, 0.042) * inner * (1.0 - F1);
        ${back ? 'F1 *= 0.75; F2 *= 0.75;' : ''}
        vec3 tint = exp(-uAbsorb * path * 1.2);
        vec3 col = env(reflect(-V, nOut), 0.03 + 0.3 * fl.a) * F1 + env(reflect(-V, nIn), 0.05) * F2 * tint;
        col += gSum * mix(vec3(1.0), tint, 0.3);
        // old bottle glass is faintly cloudy: the thick rim carries light and glows its own green
        float murk = 1.0 - exp(-path * ${back ? '2.6' : '3.4'});
        vec3 amb = env(normal, 1.0) + gLit * 0.10;
        col += amb * cGreen * murk * 0.42;
        col += amb * (vec3(0.55, 0.62, 0.58) * fl.a * 0.16 + fl.b * vec3(0.5, 0.62, 0.56) * 0.22);
        ${back ? 'float bend = 0.0;' : `// The outer tenth of the ball is a strong lens. What is seen there is not what lies behind it but the surroundings,
        // squeezed and turned over: that dark-and-bright line is what makes glass look thick.
        float bn = b / R_OUT, bend = smoothstep(0.86, 0.955, bn) * 0.88;
        vec3 off = Pv - uCentre; off = normalize(off - V * dot(off, V) + 1e-6); float sw = swing(bn) + (rip.x + rip.y) * 1.2;
        vec3 thru = -V * cos(sw) - off * sin(sw);
        bend *= mix(0.45, 1.0, smoothstep(-0.75, -0.15, transformDirectionByInverseViewMatrix(thru, viewMatrix).y));   // the floor close by is not in the baked surroundings
        col += env(thru, 0.06) * exp(-uAbsorb * path * 1.45) * bend * (1.0 - F1);`}
        float through = (1.0 - bend) * (1.0 - F1) * (1.0 - F2) * (1.0 - 0.55 * murk) * (1.0 - 0.12 * fl.a - 0.10 * fl.b);
        vec3 outgoingLight = col; diffuseColor.a = through;
        gl_FragColor = vec4(outgoingLight, diffuseColor.a);`)
      .replace('#include <fog_fragment>', `
        #ifdef USE_FOG
          #ifdef FOG_EXP2
            float fogT = exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
          #else
            float fogT = 1.0 - smoothstep(fogNear, fogFar, vFogDepth);
          #endif
          gl_FragColor.rgb *= fogT;             // additive layer: fade it out, the fog itself is already behind it
        #endif`);
  };
  m.customProgramCacheKey = () => `bird-glass-${layer}`;
  return m;
}

export function buildGlass(uniforms, quality) {
  const seg = quality === 'low' ? 40 : 72, g = new SphereGeometry(R_OUT, seg, seg >> 1);
  const make = (layer, order) => { const m = new Mesh(g, glassMaterial(uniforms, layer)); m.renderOrder = order; m.name = `glass-${layer}`; return m; };
  return { geometry: g, meshes: [make('back', 11), make('tint', 12), make('front', 13)] };
}

// ---- fittings ------------------------------------------------------------------------------------
export const METAL = { BRASS: 0, CORD: 1, PLANT: 2, SEAL: 3 };
export const HATCH_AXIS = new Vector3(1, 0, 0);
/** Everything opaque that rolls with the shell, in one mesh. info = (metalness, roughness, kind, 0). */
export function buildFittings(k0 = 1) {
  const B = new Builder(k0), brass = new Color('#b8904a'), dull = new Color('#5d4a26'), verd = new Color('#4e7a68'), tar = new Color('#4a3a28'), tarHi = new Color('#a08a64');
  const TAU = Math.PI * 2, R = rng(5), tmp = new Vector3();
  const setInfo = (from, a, b, c) => { for (let i = from; i < B.count; i++) { B.info[i * 4] = a; B.info[i * 4 + 1] = b; B.info[i * 4 + 2] = c; } };
  let k = B.count;
  // src/game/director.js poses the float by where the band (normal +Y) and the cord (normal (cos 1.25, 0.1, sin 1.25)) lie. Move them together.
  // The band: a shallow strap round the equator (plane y = 0), 32 mm wide, broken only by the hatch ring at +X.
  const hw = 0.016, r0 = R_OUT - 0.0010, r1 = R_OUT + 0.0052;
  B.loft(Math.round(180 * k0), 12, 0, 0, (u, v, o) => {
    const a = u * TAU, t = v * 12 | 0, prof = [[-hw, r0], [-hw, r1 - 0.0034], [-hw * 0.86, r1 - 0.0012], [-hw * 0.55, r1 - 0.0002], [0, r1], [hw * 0.55, r1 - 0.0002], [hw * 0.86, r1 - 0.0012], [hw, r1 - 0.0034], [hw, r0], [hw * 0.5, r0 - 0.001], [0, r0 - 0.001], [-hw * 0.5, r0 - 0.001], [-hw, r0]][t];
    const dent = 0.0006 * Math.sin(a * 23) * Math.sin(a * 7.3);
    o.p.set(Math.cos(a) * (prof[1] + dent), prof[0], -Math.sin(a) * (prof[1] + dent)); o.c.copy(brass);
  }, true, true);
  setInfo(k, 1, 0.34, METAL.BRASS);
  // rivets, in pairs
  k = B.count;
  const boss = (dir, r, h, colour = brass) => {
    const n = dir.clone().normalize(), x = new Vector3(0, 1, 0).cross(n); if (x.lengthSq() < 1e-4) x.set(1, 0, 0); x.normalize(); const y = n.clone().cross(x);
    B.loft(5, 12, 0, 0, (u, v, o) => { const a = v * TAU, q = 1 - u; o.p.copy(n).multiplyScalar(R_OUT + 0.0045 + h * Math.sqrt(Math.max(0, 1 - q * q * 0.98))).addScaledVector(x, Math.cos(a) * r * q).addScaledVector(y, Math.sin(a) * r * q); o.c.copy(colour); });
  };
  for (let i = 0; i < 14; i++) { const a = (i + 0.5) / 14 * TAU; if (Math.abs(Math.sin(a / 2)) < 0.30) continue; for (const s of [-1, 1]) boss(tmp.set(Math.cos(a), s * 0.0165, -Math.sin(a)), 0.0042, 0.0030); }
  setInfo(k, 1, 0.30, METAL.BRASS);
  // The hatch: a round brass frame at +X with a hinge above and a turn-latch below.
  k = B.count;
  const ring = (ang, tube, flat, lift) => B.loft(84, 10, 0, 0, (u, v, o) => {
    const a = u * TAU, b = v * TAU, th = ang + Math.cos(b) * tube / R_OUT, rr = R_OUT + lift + Math.sin(b) * tube * flat;
    o.p.set(Math.cos(th) * rr, Math.sin(th) * Math.sin(a) * rr, Math.sin(th) * Math.cos(a) * rr); o.c.copy(brass);
  });
  ring(0.285, 0.0090, 0.50, 0.0022); ring(0.248, 0.0036, 0.80, 0.0028);
  for (let i = 0; i < 10; i++) { const a = (i + 0.5) / 10 * TAU; boss(tmp.set(Math.cos(0.287), Math.sin(0.287) * Math.sin(a), Math.sin(0.287) * Math.cos(a)), 0.0040, 0.0040); }
  const onHatch = (th, a, h) => new Vector3(Math.cos(th), Math.sin(th) * Math.sin(a), Math.sin(th) * Math.cos(a)).multiplyScalar(R_OUT + h);
  for (const da of [-0.17, 0, 0.17]) B.tube([onHatch(0.268, Math.PI / 2 + da - 0.075, 0.0085), onHatch(0.268, Math.PI / 2 + da + 0.075, 0.0085)], () => 0.0062, 0, 0, brass, 0.3, 3, 10);   // hinge knuckles
  B.tube([onHatch(0.268, Math.PI / 2 - 0.29, 0.0085), onHatch(0.268, Math.PI / 2 + 0.29, 0.0085)], () => 0.0030, 0, 0, dull, 0.4, 3, 8);
  B.tube([onHatch(0.215, -Math.PI / 2, 0.0080), onHatch(0.262, -Math.PI / 2 + 0.03, 0.0100), onHatch(0.330, -Math.PI / 2 + 0.05, 0.0080)], (t) => 0.0052 - 0.0016 * t, 0, 0, brass, 0.3, 10, 8);                    // latch lever
  boss(onHatch(0.262, -Math.PI / 2 + 0.03, 0), 0.0080, 0.0085);
  setInfo(k, 1, 0.32, METAL.BRASS);
  // Pontil seal at the pole: the blob of glass that closed the blow-hole, pressed flat with a stamp.
  k = B.count;
  const sealCol = new Color('#2f6b58');
  B.loft(12, 26, 0, 0, (u, v, o) => { const a = v * TAU, wob = 1 + 0.07 * Math.sin(a * 3 + 1) + 0.04 * Math.sin(a * 7), r = 0.040 * u * wob, h = u < 0.72 ? 0.0060 + 0.0016 * Math.cos(u * 22) : 0.0062 * Math.sqrt(Math.max(0, 1 - ((u - 0.72) / 0.28) ** 2)) - 0.0005; o.p.set(Math.cos(a) * r, 0, -Math.sin(a) * r); o.p.y = Math.sqrt(R_OUT * R_OUT - r * r) + h; o.c.copy(sealCol); });
  setInfo(k, 0, 0.09, METAL.SEAL);
  // Tarred cord: two turns over the poles (off the hatch), one shy of the seal, seized where they cross the band.
  k = B.count;
  const loop = (az, tilt, offset, phase) => {
    const n = new Vector3(Math.cos(az), Math.sin(tilt), Math.sin(az)).normalize(), x = new Vector3(0, 1, 0).addScaledVector(n, -n.y).normalize(), y = n.clone().cross(x);
    const rr = Math.sqrt(R_OUT * R_OUT - offset * offset);
    B.loft(Math.round(260 * k0), k0 < 0.6 ? 5 : 8, 0, 0, (u, v, o) => {                                           // three-strand lay: the section is a trefoil that twists along the rope
      const a = u * TAU, b = v * TAU, wander = 0.003 * Math.sin(a * 3 + phase) + 0.002 * Math.sin(a * 7 + phase * 2);
      const lift = 0.0050 + 0.0062 * (Math.exp(-(((Math.cos(a)) / 0.055) ** 2))), tw = b * 3 + a * (k0 < 0.6 ? 36 : 95), rad = 0.0044 * (1 + 0.20 * Math.cos(tw));
      const c = o.p.copy(x).multiplyScalar(Math.cos(a)).addScaledVector(y, Math.sin(a)).multiplyScalar(rr).addScaledVector(n, offset + wander), len = (R_OUT + lift) / c.length(); c.multiplyScalar(len);
      const out = tmp.copy(c).normalize(), side = n;
      const s = Math.sin(b) * rad, q = Math.cos(b) * rad; c.addScaledVector(side, -s).addScaledVector(out, q);
      o.c.copy(tar).lerp(tarHi, 0.5 + 0.5 * Math.cos(tw)).multiplyScalar(0.8 + 0.35 * Math.sin(a * 41 + phase) ** 2);
    }, true, true);
    for (const s of [0, Math.PI]) {                                                 // seizing at the crossings with the band
      const a = Math.PI / 2 + s, c = new Vector3().copy(x).multiplyScalar(Math.cos(a)).addScaledVector(y, Math.sin(a)).multiplyScalar(rr).addScaledVector(n, offset).normalize();
      const T = new Vector3().crossVectors(n, c).normalize();
      for (let w = -3; w <= 3; w++) {
        const m = c.clone().multiplyScalar(R_OUT + 0.0120).addScaledVector(T, w * 0.0043 + 0.026 * Math.sign(w || 1)).addScaledVector(n, (R() - 0.5) * 0.001);
        m.setLength(R_OUT + 0.0065); const O = m.clone().normalize();
        B.loft(14, 6, 0, 0, (u, v, o) => { const p = u * TAU, b = v * TAU, r = 0.0064 + 0.0018 * Math.cos(b); o.p.copy(m).addScaledVector(n, -Math.sin(p) * r).addScaledVector(O, Math.cos(p) * r * 0.9).addScaledVector(T, Math.sin(b) * 0.0018); o.c.copy(tarHi).multiplyScalar(0.9 + 0.3 * R()); });
      }
    }
  };
  loop(1.25, 0.10, 0.056, 0.4); loop(1.25, 0.10, 0.0675, 2.1);        // laid double, side by side
  setInfo(k, 0, 0.72, METAL.CORD);
  // Tansy, pressed flat against the inside of the hatch by a turn of thread.
  k = B.count;
  const stem = new Color('#5e6b34'), leaf = new Color('#4c5c2c'), gold = new Color('#d79a0c'), goldDark = new Color('#a86c08');
  const inside = (y, z, d = 0) => { const v = new Vector3(0, y, z); v.x = Math.sqrt(Math.max(0.01, (R_IN - 0.003 - d) ** 2 - y * y - z * z)); return v; };
  const buttons = [[0.050, -0.012, 0.0125], [0.056, 0.014, 0.0120], [0.034, 0.030, 0.0118], [0.028, -0.034, 0.0122], [0.068, 0.000, 0.0100], [0.040, 0.006, 0.0125], [0.018, 0.050, 0.0098], [0.012, -0.052, 0.0095]];
  for (const [y, z, r] of buttons) {
    B.tube([inside(-0.045, 0.002, 0.003), inside(-0.010 + y * 0.3, z * 0.35, 0.004), inside(y, z, 0.004)], () => 0.0011, 0, 0, stem, 0.8, 9, 5);
    const c = inside(y, z, 0.009), n = c.clone().normalize().negate(), x = new Vector3(0, 0, 1).addScaledVector(n, -n.z).normalize(), yy = n.clone().cross(x);
    B.loft(9, 14, 0, 0, (u, v, o) => { const a = v * TAU, q = Math.sin(u * Math.PI), h = Math.cos(u * Math.PI) * r * 0.42; const g = 1 + 0.05 * Math.sin(a * 14 + u * 60); o.p.copy(c).addScaledVector(x, Math.cos(a) * r * q * g).addScaledVector(yy, Math.sin(a) * r * q * g).addScaledVector(n, h * g); o.c.copy(gold).lerp(goldDark, 0.5 + 0.5 * Math.sin(u * 40 + a * 13)); });
  }
  for (let i = 0; i < 9; i++) for (const s of [-1, 1]) { const y0 = -0.050 + i * 0.0068, l = 0.030 * (1 - Math.abs(i - 3) / 9); B.tube([inside(y0, 0.002 * s, 0.003), inside(y0 + l * 0.35, s * l * 0.62, 0.003), inside(y0 + l * 0.55, s * l, 0.002)], (t) => 0.0024 * (1 - t * 0.9), 0, 0, leaf, 0.85, 6, 4); }
  setInfo(k, 0, 0.8, METAL.PLANT);
  return B.build();
}
export function fittingsMaterial() {
  const m = new MeshStandardMaterial({ vertexColors: true, metalness: 1, roughness: 1 });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aInfo; varying vec4 vInfo; varying vec3 vRest;').replace('#include <begin_vertex>', 'vec3 transformed = position; vInfo = aInfo; vRest = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec4 vInfo; varying vec3 vRest; float fGrime = 0.0;
      float h31(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
      float vn(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(h31(i), h31(i + vec3(1,0,0)), f.x), mix(h31(i + vec3(0,1,0)), h31(i + vec3(1,1,0)), f.x), f.y), mix(mix(h31(i + vec3(0,0,1)), h31(i + vec3(1,0,1)), f.x), mix(h31(i + vec3(0,1,1)), h31(i + vec3(1,1,1)), f.x), f.y), f.z); }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vInfo.y;')
      .replace('#include <metalnessmap_fragment>', /* glsl */`float metalnessFactor = vInfo.x;
        if (vInfo.z < 0.5) {           // brass: brown toning, verdigris in the corners, bright where it rubs on the ground
          float n = vn(vRest * 38.0) * 0.6 + vn(vRest * 120.0) * 0.4, f = vn(vRest * 520.0);
          float rub = smoothstep(0.5030, 0.5062, length(vRest));
          float tone = saturate(1.25 * n - 0.22 - rub * 0.45);
          diffuseColor.rgb = mix(diffuseColor.rgb * 1.15, vec3(0.190, 0.108, 0.042), tone * 0.75);
          float green = smoothstep(0.52, 0.80, n + 0.35 * (1.0 - rub) - 0.22) * (1.0 - rub);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.075, 0.150, 0.110), green * 0.75);
          metalnessFactor = 1.0 - green * 0.85; roughnessFactor = 0.24 + 0.34 * tone + 0.30 * green + 0.10 * f;
          float line = vn(vec3(atan(vRest.z, vRest.x) * 6.0, vRest.y * 1400.0, 3.0)); roughnessFactor += 0.10 * line;
        } else if (vInfo.z < 1.5) { float n = vn(vRest * 900.0); diffuseColor.rgb *= 0.7 + 0.6 * n; }`);
  };
  m.customProgramCacheKey = () => 'bird-fittings';
  return m;
}

// ---- light and shade on the ground ---------------------------------------------------------------
/** A quad that multiplies the ground under the ball by (light that arrives with the ball there) / (light without it).
 *  Sun and sky are weighed against each other, so under a grey dawn only the contact shade is left, and in sunlight a
 *  hollow glass ball throws what a real one does: a pale green disc, a soft dark line where the wall is seen edge on,
 *  a little light spilled outside it, all blurring with the distance the light has travelled since the glass.
 *  It lies DECAL_SINK below the floor and draws only where something already on screen is nearer than it, so it
 *  colours the floor but never hangs in the air past the edge of a platform. For that it must draw after the stage and
 *  before the ball: it stays in the opaque list and relies on render order. */
export const DECAL_SINK = 0.08;
export function buildDecal(uniforms) {
  const SIZE = 2.1, g = new PlaneGeometry(2 * SIZE, 2 * SIZE); g.rotateX(-Math.PI / 2);
  const m = new MeshStandardMaterial({ depthWrite: false, depthFunc: GreaterDepth, side: FrontSide });
  m.blending = CustomBlending; m.blendSrc = DstColorFactor; m.blendDst = ZeroFactor; m.blendSrcAlpha = ZeroFactor; m.blendDstAlpha = OneFactor;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vG; varying vec3 vWorld; varying mat3 vGv;').replace('#include <begin_vertex>', 'vec3 transformed = position; vG = position; vWorld = (modelMatrix * vec4(position, 1.0)).xyz; vGv = normalMatrix;');
    sh.fragmentShader = `#define STANDARD
      varying vec3 vViewPosition; varying vec3 vG; varying vec3 vWorld; varying mat3 vGv;
      #define SINK ${DECAL_SINK.toFixed(3)}
      uniform vec3 uAbsorb; uniform float uDecal; // strength
      uniform mat3 uShellInv;
      #include <common>
      #include <envmap_common_pars_fragment>
      #include <lights_pars_begin>
      #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0 && defined( SHADOWMAP_TYPE_BASIC )
        #define SHADED
        uniform sampler2D directionalShadowMap[NUM_DIR_LIGHT_SHADOWS]; uniform mat4 directionalShadowMatrix[NUM_DIR_LIGHT_SHADOWS];
      #endif
      void main() {
        // step back up the view ray from the sunken quad to the floor itself
        mat3 toWorld = transpose(mat3(viewMatrix)); vec3 ev = normalize(vViewPosition), eye = transpose(vGv) * ev; float up = SINK / max(eye.y, 0.05);
        vec3 G = vG + eye * up, c = vec3(0.0, 0.5 + SINK, 0.0);
        float d2 = dot(G.xz, G.xz);
        // sky light: glass hides little of it except right at the touching point
        float open = 1.0 - 0.24 * exp(-d2 * 6.0) - 0.30 * exp(-d2 * 30.0) - 0.34 * exp(-d2 * 220.0);
        vec3 sky = vec3(1.0);
        #if defined( USE_ENVMAP ) && defined( ENVMAP_TYPE_PMREM )
          sky = PI * textureLod(envMap, envMapRotation * (toWorld * (vGv * vec3(0.0, 1.0, 0.0))), ENVMAP_MAX_LOD).rgb * envMapIntensity + 1e-4;
        #endif
        vec3 before = sky, after = sky * open;
        #if NUM_DIR_LIGHTS > 0
          vec3 L = normalize(transpose(vGv) * directionalLights[0].direction);
          if (L.y > 0.02) {
            vec3 sun = directionalLights[0].color * L.y, q = c - G;
            float t = max(dot(q, L), 0.0); vec3 e = q - L * dot(q, L); float b = length(e), r = b / 0.5;                     // how far from the centre of the ball this ray passed, and how long ago
            #ifdef SHADED
            { // is the ball itself in the sun? Look just past it, along the same ray
              vec4 sc = directionalShadowMatrix[0] * vec4(vWorld + toWorld * (ev * up + directionalLights[0].direction * (t + 0.66)), 1.0); float lit = 0.0; vec2 px = 1.6 / vec2(textureSize(directionalShadowMap[0], 0));
              for (int i = 0; i < 4; i++) lit += step(sc.z, texture2D(directionalShadowMap[0], sc.xy + px * vec2(i & 1, i >> 1) * 2.0 - px).r);
              if (all(lessThan(abs(sc.xyz - 0.5), vec3(0.5)))) sun *= lit * 0.25;
            }
            #endif
            float blur = 0.035 + 0.085 * t, inside = 1.0 - smoothstep(1.0 - blur, 1.0 + blur, r);
            float br = min(b, 0.485), wall = sqrt(0.25 - br * br) - sqrt(max(${(R_IN * R_IN).toFixed(5)} - br * br, 0.0));
            vec3 T = exp(-uAbsorb * wall * 1.3) * 0.90;                                                                      // four surfaces and the tint
            float ring = max(blur * 1.3, 0.055), dark = exp(-pow((r - 0.94) / ring, 2.0)) * 0.50 * pow(0.055 / ring, 0.6);     // the wall edge on turns light away
            float spill = exp(-pow((r - 1.10 - blur) / (0.08 + blur), 2.0)) * 0.10;                                          // and lays it down outside
            // the lines swim: uneven glass, seen in shell space so they roll with the ball. Sharp near it, gone a ball's width away
            vec3 s = uShellInv * ((-e + L * sqrt(max(0.25 - b * b, 0.0))) * 2.0);
            float w1 = sin(s.x * 5.0 + 1.6 * sin(s.y * 4.0 + 1.0)) + sin(s.y * 6.1 + 1.7 * sin(s.z * 4.7)), w2 = sin(s.z * 6.7 + 1.8 * sin(s.x * 5.2)) + w1 * 0.55, k = 0.9 + 3.0 * blur;
            float lines = pow(max(0.0, 1.0 - abs(w2) * 0.55 / k), 6.0 / k) * 0.55 + pow(max(0.0, 1.0 - abs(w1) * 0.65 / k), 7.0 / k) * 0.30 - 0.10;
            float gather = exp(-pow((r - 0.78) / (0.06 + blur), 2.0)) * 0.16;                                             // a brighter band just inside it
            vec3 lit = T * (1.0 - dark) * (1.0 + gather + lines * 1.7 * exp(-t * 1.2) * (1.0 - r * r * 0.6));
            float reach = 1.0 - smoothstep(0.75, 1.75, sqrt(d2));                                                          // long evening shadows dissolve before the quad ends
            before += sun; after += sun * (mix(vec3(1.0), lit, inside * reach) + (spill - dark * (1.0 - inside) * 0.5) * reach);
          }
        #endif
        vec3 mul = mix(vec3(1.0), after / before, uDecal * smoothstep(${SIZE.toFixed(2)}, ${(SIZE * 0.75).toFixed(2)}, sqrt(d2)));
        gl_FragColor = vec4(mul, 1.0);
      }`;
  };
  m.customProgramCacheKey = () => 'bird-decal';
  const mesh = new Mesh(g, m); mesh.renderOrder = 1; mesh.name = 'ground-light';
  return mesh;
}

// ---- shards -----------------------------------------------------------------------------------------
/** The shell cut into curved shards (spherical Voronoi cells), animated entirely in the vertex shader from the time since the break. */
export function buildShards(uniforms) {
  const R = rng(97), seeds = [], pos = [], nor = [], cen = [], vel = [], axis = [], edge = [], idx = [];
  // clusters of small pieces round the point of impact at the top, big plates elsewhere
  for (let i = 0; i < 120; i++) { const v = new Vector3(R() - 0.5, R() - 0.5, R() - 0.5).normalize(); if (i < 40) v.multiplyScalar(0.32 + 0.25 * R()).add(new Vector3(0.2, 0.9, -0.3)).normalize(); seeds.push(v); }
  const X = new Vector3(), Y = new Vector3(), p = new Vector3();
  const clip = (poly, nx, ny, d) => { const out = []; for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length], da = a[0] * nx + a[1] * ny - d, db = b[0] * nx + b[1] * ny - d; if (da <= 0) out.push(a); if (da * db < 0) { const t = da / (da - db); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); } } return out; };
  for (const s of seeds) {
    X.set(Math.abs(s.y) > 0.9 ? 1 : 0, Math.abs(s.y) > 0.9 ? 0 : 1, 0).cross(s).normalize(); Y.crossVectors(s, X);
    // In the plane tangent at the seed, great-circle bisectors are straight lines, so the cell is an ordinary clipped polygon.
    let poly = [[-1.4, -1.4], [1.4, -1.4], [1.4, 1.4], [-1.4, 1.4]];
    for (const q of seeds) { if (q === s) continue; const nx = q.dot(X), ny = q.dot(Y), d = 1 - q.dot(s); poly = clip(poly, nx, ny, d); if (poly.length < 3) break; }
    if (poly.length < 3) continue;
    // resample the outline, with a chipped edge
    const line = []; for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(L / 0.09)); for (let j = 0; j < n; j++) line.push([a[0] + (b[0] - a[0]) * j / n, a[1] + (b[1] - a[1]) * j / n]); }
    let cx = 0, cy = 0; for (const q of line) { cx += q[0]; cy += q[1]; } cx /= line.length; cy /= line.length;
    const c = new Vector3().copy(s).addScaledVector(X, cx).addScaledVector(Y, cy).normalize().multiplyScalar(0.487);
    const v = c.clone().normalize().multiplyScalar(1.1 + 2.2 * R()).add(new Vector3((R() - 0.5) * 1.4, 0.5 + 1.8 * R(), (R() - 0.5) * 1.4)), ax = new Vector3(R() - 0.5, R() - 0.5, R() - 0.5).normalize().multiplyScalar(3 + 11 * R());
    const put = (q, r, n, e) => { pos.push(q.x * r, q.y * r, q.z * r); nor.push(n.x, n.y, n.z); cen.push(c.x, c.y, c.z); vel.push(v.x, v.y, v.z); axis.push(ax.x, ax.y, ax.z); edge.push(e); return pos.length / 3 - 1; };
    const at = (q, k) => p.copy(s).addScaledVector(X, cx + (q[0] - cx) * k).addScaledVector(Y, cy + (q[1] - cy) * k).normalize();
    const N = line.length, rings = 3, neg = new Vector3();
    for (const [r, sgn] of [[R_OUT, 1], [R_IN, -1]]) {
      const start = pos.length / 3; at([cx, cy], 1); put(p, r, neg.copy(p).multiplyScalar(sgn), 0);
      for (let k = 1; k <= rings; k++) for (const q of line) { at(q, k / rings * 0.988); put(p, r, neg.copy(p).multiplyScalar(sgn), k === rings ? 0.35 : 0); }
      for (let i = 0; i < N; i++) { const j = (i + 1) % N, a = start + 1 + i, b = start + 1 + j; sgn > 0 ? idx.push(start, a, b) : idx.push(start, b, a); for (let k = 0; k < rings - 1; k++) { const a0 = a + k * N, b0 = b + k * N, a1 = a0 + N, b1 = b0 + N; sgn > 0 ? idx.push(a0, a1, b0, b0, a1, b1) : idx.push(a0, b0, a1, b0, b1, a1); } }
    }
    for (let i = 0; i < N; i++) { const q0 = line[i], q1 = line[(i + 1) % N], A = at(q0, 0.988).clone(), Bv = at(q1, 0.988).clone(), n = Bv.clone().sub(A).cross(A).normalize(); const a = put(A, R_OUT, n, 1), b = put(Bv, R_OUT, n, 1), d = put(A, R_IN, n, 1), e = put(Bv, R_IN, n, 1); idx.push(a, d, b, b, d, e); }
  }
  // glitter: slivers too small to see until they turn to the light
  for (let i = 0; i < 700; i++) {
    const c = new Vector3(R() - 0.5, R() - 0.5, R() - 0.5).normalize().multiplyScalar(0.47 + R() * 0.03), n = c.clone().normalize(), r = 0.002 + 0.007 * R() ** 2, v = n.clone().multiplyScalar(0.6 + 4.2 * R()).add(new Vector3((R() - 0.5) * 2, R() * 2.6, (R() - 0.5) * 2)), ax = new Vector3(R() - 0.5, R() - 0.5, R() - 0.5).normalize().multiplyScalar(8 + 26 * R()), k = pos.length / 3;
    X.set(R() - 0.5, R() - 0.5, R() - 0.5).cross(n).normalize(); Y.crossVectors(n, X);
    for (let j = 0; j < 3; j++) { const a = j * 2.1 + R(); pos.push(c.x + (X.x * Math.cos(a) + Y.x * Math.sin(a)) * r, c.y + (X.y * Math.cos(a) + Y.y * Math.sin(a)) * r, c.z + (X.z * Math.cos(a) + Y.z * Math.sin(a)) * r); nor.push(n.x, n.y, n.z); cen.push(c.x, c.y, c.z); vel.push(v.x, v.y, v.z); axis.push(ax.x, ax.y, ax.z); edge.push(0.5); }
    idx.push(k, k + 1, k + 2);
  }
  const g = new BufferGeometry(), at = (n, a, s) => g.setAttribute(n, new BufferAttribute(new Float32Array(a), s));
  at('position', pos, 3); at('normal', nor, 3); at('aCentre', cen, 3); at('aVel', vel, 3); at('aSpin', axis, 3); at('aEdge', edge, 1); g.setIndex(idx); g.boundingSphere = new Sphere(new Vector3(), 12);
  const m = new MeshStandardMaterial({ transparent: true, depthWrite: false, side: DoubleSide, roughness: 0.05 });
  m.blending = CustomBlending; m.blendSrc = OneFactor; m.blendDst = SrcAlphaFactor; m.blendSrcAlpha = ZeroFactor; m.blendDstAlpha = OneFactor;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
      attribute vec3 aCentre; attribute vec3 aVel; attribute vec3 aSpin; attribute float aEdge; uniform float uBreak; uniform mat3 uShell; varying float vEdge;
      vec3 turn(vec3 v, vec3 ax, float a) { float c = cos(a), s = sin(a); return v * c + cross(ax, v) * s + ax * dot(ax, v) * (1.0 - c); }`)
      .replace('#include <beginnormal_vertex>', 'float spin = length(aSpin); vec3 ax = aSpin / spin; float ang = spin * (1.0 - exp(-uBreak * 0.7)) / 0.7; vec3 objectNormal = turn(uShell * normal, ax, ang); vEdge = aEdge;')
      .replace('#include <begin_vertex>', `
        float drag = (1.0 - exp(-uBreak * 1.1)) / 1.1;                      // light pieces lose way in the air, then drop
        vec3 c = uShell * aCentre, transformed = c + turn(uShell * (position - aCentre), ax, ang) + aVel * drag; transformed.y -= 3.2 * uBreak * uBreak * (1.0 - 0.28 * min(uBreak, 1.6));`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <lights_physical_pars_fragment>', `#include <lights_physical_pars_fragment>\nvarying float vEdge; uniform float uBreak;\n${GLASS_PARS}\n${GLASS_LIGHT}\n#undef RE_Direct\n#define RE_Direct RE_Direct_Glass\n#undef RE_IndirectDiffuse\n#undef RE_IndirectSpecular\n`)
      .replace('#include <normal_fragment_maps>', 'gN1 = normal; gN2 = normal; gRough = 0.05; vec3 V = normalize(vViewPosition);')
      .replace(/#include <lights_fragment_maps>[\s\S]*#include <opaque_fragment>/, /* glsl */`
        float F = fresnel(dot(normal, V), 0.08), fade = 1.0 - smoothstep(1.7, 3.0, uBreak);
        vec3 amb = env(normal, 1.0) + gLit * 0.12;
        vec3 col = env(reflect(-V, normal), 0.03) * F + gSum * 2.2 + amb * cGreen * mix(0.04, 0.55, vEdge);
        float cover = saturate(F + mix(0.07, 0.48, vEdge));
        gl_FragColor = vec4(col * fade, 1.0 - cover * fade);`)
      .replace('#include <fog_fragment>', '');
  };
  m.customProgramCacheKey = () => 'bird-shards';
  // varyings the glass header declares but the shards do not need
  const wrap = m.onBeforeCompile; m.onBeforeCompile = (sh) => { wrap(sh); sh.fragmentShader = sh.fragmentShader.replace('varying vec3 vShell; varying mat3 vShellToView;', '').replace('varying vec3 uCentre;', ''); };
  const mesh = new Mesh(g, m); mesh.frustumCulled = false; mesh.visible = false; mesh.renderOrder = 14; mesh.name = 'shards';
  return mesh;
}
