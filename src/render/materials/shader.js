// The runtime half: patches MeshStandard/MeshPhysical so one baked set covers a whole stage
// without swimming, stretching or visibly repeating.
//
//  * Mapping. UVs are metres. Where a mesh's UVs are not (unit boxes, scaled instances, dome poles, no UVs),
//    the shader notices from the ratio of UV to position derivatives and projects from object space instead.
//    On upright faces the pattern is turned so courses lie level, whichever way the UVs run.
//  * Repetition. Coursed patterns pick a random row or cell of the texture for each row or cell on the
//    mesh (joints hide the cut), loose ones are bent by low noise, and macro noise in object space tints both.
//  * Relief. Parallax and a short march towards the sun, near the camera only, on high and ultra.
import { ShaderChunk } from 'three';

const VERT_PARS = /* glsl */`
attribute float edge;
varying vec3 vSbbP; varying vec3 vSbbN; varying float vSbbEdge;
`;
const VERT_MAIN = /* glsl */`
{
  /* Object space, but in true metres: the scale of the model and the instance is folded in, the tilt is not. */
  vec3 sbbS = vec3(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz), length(modelMatrix[2].xyz));
  vSbbP = position;
  #ifdef USE_INSTANCING
    sbbS *= vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
    vSbbP = position * sbbS + float(gl_InstanceID) * vec3(7.31, 3.17, 5.73);
  #else
    vSbbP = position * sbbS;
  #endif
  vSbbN = objectNormal / sbbS; vSbbEdge = edge;
}
`;

const f = (x) => Number(x).toFixed(5);
const v3 = (a) => `vec3(${a.map(f).join(', ')})`;

function fragPars(d, q) {
  const r = d.recipe, [nx, ny, , sx] = (!d.cut && r.shuffle) || [0, 0, 0, 0]; // a cut stone already picks its own window of the texture
  return /* glsl */`
uniform sampler2D sbbA, sbbB, sbbD, sbbM;
uniform vec3 sbbWeather; /* wet, dust, frost */
uniform vec3 sbbDust;
varying vec3 vSbbP; varying vec3 vSbbN; varying float vSbbEdge;
#define SBB_TILE ${f(r.tile)}
#define SBB_DEPTH ${f(r.depth)}
#define SBB_RES ${f(Math.log2(q.size))}
vec3 sT, sB, sN; vec2 sUv, sDx, sDy; float sDist, sHeight, sAo, sRough, sMetal, sLod;
vec2 sbbHash(vec2 p){ vec3 a = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); a += dot(a, a.yzx + 33.33); return fract((a.xx + a.yz) * a.zy); }
vec2 sbbRemap(vec2 t){
${nx && ny ? `  vec2 n = vec2(${f(nx)}, ${f(ny)}), g = t * n, c = floor(g); return (floor(sbbHash(c + 517.0) * n) + g - c) / n;`
    : ny ? `  float g = t.y * ${f(ny)}, c = floor(g); vec2 k = sbbHash(vec2(c + 517.0, 3.0)); return vec2(t.x + floor(k.x * ${f(sx)}) / ${f(sx)}, (floor(k.y * ${f(ny)}) + g - c) / ${f(ny)});`
      : '  return t;'}
}
float sbbH(vec2 t){ return textureLod(sbbA, sbbRemap(t), sLod).a; }
${r.metal || !q.relief ? 'float sbbRelief(vec3 l){ return 1.0; }' : /* glsl */`
/* Does the relief itself shade this point? Low sun over coursed stone lives or dies by this. */
float sbbRelief(vec3 l){
  float k = 1.0 - smoothstep(9.0, 17.0, sDist);
  vec3 L = vec3(dot(l, sT), dot(l, sB), dot(l, sN));
  if (k <= 0.0 || L.z < 0.01) return 1.0;
  float run = length(L.xy), top = min((1.0 - sHeight) * SBB_DEPTH / max(L.z, 0.05) * run, 0.16), o = 0.0;
  vec2 dir = L.xy / max(run, 1e-4); float up = L.z / max(run, 1e-4) / SBB_DEPTH;
  for (int i = 1; i <= ${q.relief}; i++){ float s = float(i) / ${f(q.relief)}; s = top * s * (0.35 + 0.65 * s); o = max(o, sbbH(sUv + dir * s / SBB_TILE) - sHeight - s * up - 0.012); }
  return 1.0 - k * clamp(o * 7.0, 0.0, 0.92);
}`}
`;
}

/** Sets sUv, frame and derivatives. Everything downstream works in tile units of sUv. */
function mapping(d) {
  const r = d.recipe;
  return /* glsl */`
  sDist = length(vViewPosition);
  sN = normalize(vNormal);
  #ifdef DOUBLE_SIDED
    sN *= gl_FrontFacing ? 1.0 : -1.0;
  #endif
  vec3 sNo = normalize(vSbbN), dpx = dFdx(vSbbP), dpy = dFdy(vSbbP), dvx = dFdx(-vViewPosition), dvy = dFdy(-vViewPosition);
  vec2 uv0 = vUv, ux = dFdx(vUv), uy = dFdy(vUv);
  bool sAcross = false, sWall = false; /* does "down" run along u; is this a flat upright face? */
  ${r.keepUv ? 'if (abs(ux.x * uy.y - uy.x * ux.y) < 1e-14) { uv0 = vSbbP.xz + vSbbP.yy; ux = dpx.xz + dpx.yy; uy = dpy.xz + dpy.yy; }' : /* glsl */`
  /* Metres of surface per unit of u and of v. Exactly 1 on a well-behaved mesh. */
  float sDet = ux.x * uy.y - uy.x * ux.y, sInv = abs(sDet) > 1e-14 ? 1.0 / sDet : 0.0;
  vec3 sPu = (dpx * uy.y - dpy * ux.y) * sInv, sPv = (dpy * ux.x - dpx * uy.x) * sInv;
  float sLu = length(sPu), sLv = length(sPv);
  bool sBad = ${d.mapping === 'box' ? 'true' : 'min(sLu, sLv) < 0.27 || max(sLu, sLv) > 2.7'};
  if (sBad) {
    vec3 a = abs(sNo) + (texture2D(sbbM, vSbbP.xy * 0.31 + vSbbP.zz * 0.37).xyz - 0.5) * 0.22;
    sWall = a.y < max(a.x, a.z);
    if (!sWall) { uv0 = vec2(vSbbP.x, -vSbbP.z); ux = vec2(dpx.x, -dpx.z); uy = vec2(dpy.x, -dpy.z); }
    else if (a.x > a.z) { uv0 = vSbbP.zy; ux = dpx.zy; uy = dpy.zy; }
    else { uv0 = vSbbP.xy; ux = dpx.xy; uy = dpy.xy; }
  } else {
    /* Upright and not rolling over like the wall of a half-pipe: lay the courses level. */
    sAcross = abs(sPu.y) > abs(sPv.y);
    float rx = abs(dFdx(vSbbN.y)), ry = abs(dFdy(vSbbN.y));
    if (${d.cut ? 'false' : 'true'} && abs(sNo.y) < 0.5 && rx < length(dpx) * 0.12 && ry < length(dpy) * 0.12) {
      sWall = true;
      if (sAcross) { sAcross = false; float s = sPu.y < 0.0 ? -1.0 : 1.0; uv0 = vec2(uv0.y, uv0.x * s); ux = vec2(ux.y, ux.x * s); uy = vec2(uy.y, uy.x * s); }
      else if (sPv.y < 0.0) { uv0.y = -uv0.y; ux.y = -ux.y; uy.y = -uy.y; }
    }
  }`}
  ${d.turn ? 'uv0 = uv0.yx; ux = ux.yx; uy = uy.yx;' : ''}
  float sSide = 1.0 - smoothstep(0.45, 0.7, abs(sNo.y)), sUp = smoothstep(0.55, 0.9, sNo.y);
  vec3 p1 = cross(dvy, sN), p0 = cross(sN, dvx);
  sT = p1 * ux.x + p0 * uy.x; sB = p1 * ux.y + p0 * uy.y;
  sT /= max(length(sT), 1e-9); sB /= max(length(sB), 1e-9);
  vec2 sMetre = uv0;
  float sStretch = ${r.sideStretch ? `mix(1.0, ${f(r.sideStretch)}, sWall ? 1.0 : 0.0)` : '1.0'};
  ${r.sideStretch ? 'uv0.y *= sStretch; ux.y *= sStretch; uy.y *= sStretch;' : ''}
  /* Macro noise, in metres of object space. Never the tilting world. */
  vec2 mq = vSbbP.xz + vSbbP.y * vec2(0.83, 0.57);
  vec4 m1 = texture2D(sbbM, mq / 21.0), m2 = texture2D(sbbM, mq.yx / 5.3 + 0.37);
  ${r.warp ? `uv0 += (m1.xy + m2.yz * 0.35 - 0.675) * ${f(r.warp)};` : ''}
  sUv = uv0 / SBB_TILE; sDx = ux / SBB_TILE; sDy = uy / SBB_TILE;
  sLod = max(0.0, 0.5 * log2(max(min(dot(sDx, sDx), dot(sDy, sDy)) * 4.0, max(dot(sDx, sDx), dot(sDy, sDy)) * 0.2)) + SBB_RES);
`;
}

const parallax = (d, q) => (d.recipe.metal || !q.pom || !d.pom ? '' : /* glsl */`
  {
    vec3 V = normalize(vViewPosition), Vt = vec3(dot(V, sT), dot(V, sB), dot(V, sN));
    /* Fades out with distance and at grazing angles, so outlines stay those of the mesh. */
    float k = (1.0 - smoothstep(7.0, 12.0, sDist)) * smoothstep(0.05, 0.25, Vt.z);
    if (k > 0.0) {
      vec2 dir = -Vt.xy / max(Vt.z, 0.2) * vec2(1.0, sStretch) * SBB_DEPTH * k / SBB_TILE;
      float st = 1.0 / mix(${f(q.pom)}, ${f(q.pom * 0.5)}, Vt.z), z = 0.0, b = 1.0 - sbbH(sUv);
      for (int i = 0; i < ${q.pom}; i++) { if (z >= b) break; z += st; b = 1.0 - sbbH(sUv + dir * z); }
      /* Halve the last interval a few times; steep joints would show the steps otherwise. */
      if (z > 0.0) { float lo = max(z - st, 0.0), hi = z; for (int i = 0; i < 4; i++) { z = 0.5 * (lo + hi); if (z < 1.0 - sbbH(sUv + dir * z)) lo = z; else hi = z; } }
      sUv += dir * max(z, 0.0); sMetre += dir * max(z, 0.0) * SBB_TILE;
    }
  }`);

/** Everything that turns the sampled set into this material's look. */
function surface(d, q) {
  const r = d.recipe;
  return /* glsl */`
  ${r.scatter ? `
  /* Structureless surfaces: cross-fade two randomly shifted copies, regions chosen by slow noise. */
  float sk = textureLod(sbbM, mq / 6.7, 3.0).a * 9.0, si = floor(sk), sw = smoothstep(0.3, 0.7, sk - si);
  vec2 s1 = sUv + sbbHash(vec2(si, 7.0)), s2 = sUv + sbbHash(vec2(si + 1.0, 7.0));
  vec4 tA = mix(textureGrad(sbbA, s1, sDx, sDy), textureGrad(sbbA, s2, sDx, sDy), sw), tB = mix(textureGrad(sbbB, s1, sDx, sDy), textureGrad(sbbB, s2, sDx, sDy), sw);` : `
  vec4 tA = textureGrad(sbbA, sbbRemap(sUv), sDx, sDy), tB = textureGrad(sbbB, sbbRemap(sUv), sDx, sDy);`}
  vec3 alb = tA.rgb; vec3 tn = vec3(tB.xy * 2.0 - 1.0, 0.0); tn.y *= sStretch;
  sRough = tB.z; sAo = tB.w; sHeight = ${r.metal ? '1.0' : 'tA.a'}; sMetal = ${d.metalness ?? (r.metal ? 'tA.a' : '0.0')};
  vec2 sRun = sAcross ? sMetre.yx : sMetre; float streak = texture2D(sbbM, vec2(sRun.x * 0.37, sRun.y * 0.05)).g * 0.6 + texture2D(sbbM, vec2(sRun.x * 1.15 + 0.3, sRun.y * 0.13)).b * 0.4;
  ${d.kind === 'ice' ? ice(q) : ''}
  ${d.kind === 'glass' ? 'float glassSeed = tA.r, glassSalt = tA.g * (0.5 + m2.r); alb = vec3(0.4, 0.45, 0.42) * (glassSeed * 0.5 + glassSalt * 0.04);' : ''}
  ${d.weather ?? ''}
  ${d.kind ? '' : /* glsl */`
  /* Weather common to every solid: damp film, blown dust in the hollows, rime on what faces up. */
  float hollow = ${r.metal ? '1.0 - sAo' : '1.0 - tA.a'};
  float wetK = sbbWeather.x * smoothstep(0.42, 0.72, m2.r * 0.55 + m1.g * 0.55 + hollow * 0.25 + sbbWeather.x * 0.2 - 0.08);
  alb *= 1.0 - ${r.metal ? '0.1' : '0.45'} * wetK; sRough = mix(sRough, ${r.metal ? 'sRough * 0.8' : '0.22 + sRough * 0.25'}, wetK * 0.85); tn.xy *= 1.0 - 0.45 * wetK;
  float dustK = sbbWeather.y * (0.25 + 0.75 * sUp) * smoothstep(0.35, 0.95, m2.g * 0.7 + m1.r * 0.35 + hollow * 0.9);
  alb = mix(alb, sbbDust, dustK * 0.8); sRough = mix(sRough, 0.95, dustK); sMetal *= 1.0 - dustK;
  float rimeK = sbbWeather.z * (0.3 + 0.7 * sUp) * smoothstep(0.5, 0.95, m2.b * 0.65 + m1.b * 0.4 + hollow * 0.55);
  alb = mix(alb, vec3(0.62, 0.67, 0.72), rimeK * 0.75); sRough = mix(sRough, 0.78, rimeK); sMetal *= 1.0 - rimeK;
  /* Arrises: optional per-vertex attribute, 1 at the edge. Reads as 0 when the mesh has none. */
  float edgeK = vSbbEdge > 0.001 ? smoothstep(0.7, 1.0, vSbbEdge + (m2.b - 0.5) * 0.4 + (texture2D(sbbM, sMetre * 1.7).b - 0.5) * 0.5) * smoothstep(0.55, 0.8, vSbbEdge) : 0.0;
  alb = mix(alb, ${v3(d.edge)}, edgeK * ${f(d.edgeMix)}); sRough = mix(sRough, ${f(d.edgeRough)}, edgeK * 0.7); ${r.metal ? 'sMetal = mix(sMetal, 1.0, edgeK * 0.8);' : ''}`}
  ${q.detail ? /* glsl */`
  float dk = 1.0 - smoothstep(1.6, 5.0, sDist);
  if (dk > 0.0) {
    vec4 dt = textureGrad(sbbD, sMetre / ${f(d.detailTile)}, sDx * SBB_TILE / ${f(d.detailTile)}, sDy * SBB_TILE / ${f(d.detailTile)});
    tn.xy += (dt.xy * 2.0 - 1.0) * ${f(d.detail)} * dk; alb *= 1.0 + (dt.z - 0.5) * ${f(d.detailAlb)} * dk; sRough += (dt.w - 0.5) * ${f(d.detailRough ?? 0.16)} * dk;
  }` : ''}
  tn.z = sqrt(max(0.04, 1.0 - dot(tn.xy, tn.xy)));
  sRough = clamp(sRough, 0.03, 1.0);
  diffuseColor.rgb *= max(alb, 0.0);
`;
}

// Clear black ice. The baked maps are sampled again and again along the refracted ray, so a crack
// drawn as a line becomes a pale sheet hanging down into the dark, and bubbles sit at real depths.
const ice = (q) => /* glsl */`
  vec3 Vi = normalize(vViewPosition); vec3 Vt2 = vec3(dot(Vi, sT), dot(Vi, sB), max(dot(Vi, sN), 0.03));
  vec3 rd = refract(-Vt2, normalize(vec3(tn.xy * 0.6, 1.0)), 0.7634); vec2 slide = rd.xy / max(-rd.z, 0.35);
  vec3 glow = vec3(0.0), sigma = vec3(4.6, 1.55, 1.0);
  float frost = clamp(tA.a * smoothstep(0.3, 0.75, m1.r * 0.6 + m2.g * 0.4) * 1.25, 0.0, 1.0), bent = 1.0 / max(-rd.z, 0.35);
  float lod = sLod + 0.3, reachPx = log2(max(length(slide), 1e-3) / SBB_TILE) + SBB_RES;
  for (int i = 0; i < ${q.ice}; i++) {
    float s = (float(i) + 0.4) / ${f(q.ice)}, z = 0.004 + 0.42 * s * s, blur = max(lod, reachPx + log2(0.84 * s / ${f(q.ice)}) - 0.3); /* wide enough to join up with the next step */
    vec2 u = sUv + slide * z / SBB_TILE; vec4 c = textureLod(sbbA, u, blur), e = textureLod(sbbA, u.yx * 1.31 + s * 0.37, lod + s);
    /* Each sheet has its own depth, set by slow noise; it fades out ragged. */
    float reach = 1.0 - smoothstep(0.3, 1.0, s * (0.75 + 0.9 * e.b));
    float k = c.r * reach * exp2(max(0.0, blur - lod) * 0.35) * 0.5 * (0.45 + 0.8 * e.b) + e.g * 0.5 * step(0.08, s) * (1.0 - s) + c.b * c.b * 0.1 * s;
    glow += exp(-sigma * z * bent) * k * (${f(9 / q.ice)});
  }
  glow += pow(tA.r, 4.0) * 0.55; /* the crack's lip at the surface stays crisp */
  glow = glow / (1.0 + glow * 1.1);
  alb = vec3(0.0035, 0.0105, 0.0165) + glow * vec3(0.27, 0.30, 0.315) * (0.4 + 0.8 * m2.r);
  alb = mix(alb, vec3(0.42, 0.465, 0.50), frost * 0.5);
  sRough = mix(0.05 + 0.1 * m2.g * m2.g, sRough, 0.55); tn.xy *= 0.8;
`;

const LIGHTS = ShaderChunk.lights_fragment_begin
  .replace('getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight );\n\t\tdirectLight.color *= sbbRelief( directLight.direction );')
  .replace('getSunLightInfo( sunLight, directLight );', 'getSunLightInfo( sunLight, directLight );\n\t\tdirectLight.color *= sbbRelief( directLight.direction );');

const AO = /* glsl */`
  reflectedLight.indirectDiffuse *= sAo; reflectedLight.directDiffuse *= mix(1.0, sAo, 0.35);
  #if defined( USE_ENVMAP ) && defined( STANDARD )
  {
    float dotNV = saturate(dot(geometryNormal, geometryViewDir));
    /* A bump that tips the mirror direction below the real surface would reflect the sky through the slab. */
    float horizon = saturate(1.0 + 1.4 * dot(reflect(-geometryViewDir, geometryNormal), sN)); horizon *= horizon;
    reflectedLight.indirectSpecular *= computeSpecularOcclusion(dotNV, sAo, material.roughness) * horizon;
  }
  #endif
`;

/** Patches a three.js standard/physical shader for definition `d` (see index.js) at quality `q`. */
export function patch(shader, d, q, uniforms) {
  Object.assign(shader.uniforms, uniforms);
  shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>\n${VERT_PARS}`).replace('#include <fog_vertex>', `#include <fog_vertex>\n${VERT_MAIN}`);
  let s = shader.fragmentShader;
  const swap = (a, b) => { if (!s.includes(a)) console.warn('materials: shader chunk not found', a); s = s.replace(a, b); };
  swap('#include <clipping_planes_pars_fragment>', `#include <clipping_planes_pars_fragment>\n${fragPars(d, q)}`);
  swap('#include <map_fragment>', mapping(d) + parallax(d, q) + surface(d, q));
  swap('#include <roughnessmap_fragment>', 'float roughnessFactor = roughness * sRough;');
  swap('#include <metalnessmap_fragment>', 'float metalnessFactor = metalness * sMetal;');
  swap('#include <normal_fragment_maps>', 'normal = normalize(sT * tn.x + sB * tn.y + sN * tn.z);');
  swap('#include <lights_fragment_begin>', LIGHTS);
  swap('#include <aomap_fragment>', AO);
  if (d.kind === 'glass') {
    // Thin glass: reflections at full strength over a tinted, mostly clear body (premultiplied blend).
    swap('#include <opaque_fragment>', /* glsl */`
      float nv = saturate(dot(normal, geometryViewDir)), path = 1.0 / max(0.18, sqrt(1.0 - (1.0 - nv * nv) / 2.31));
      vec3 through = exp(-vec3(1.15, 0.33, 0.55) * path * 0.7);
      float body = saturate(1.0 - dot(through, vec3(0.3333))) + (glassSeed + glassSalt * 0.15) * 0.2;
      gl_FragColor = vec4(totalDiffuse + vec3(0.0016, 0.0095, 0.007) * path + totalSpecular, saturate(body));`);
    swap('#include <fog_fragment>', ShaderChunk.fog_fragment.replace('fogColor, fogFactor', 'fogColor * gl_FragColor.a, fogFactor'));
  }
  shader.fragmentShader = s;
}

// Tiling micro-relief for close views: normal.xy, albedo and roughness modulation.
const detail = (body, scale) => /* glsl */`
float dh(vec2 p){ ${body} }
void main(){ float e = 1.0 / 512.0, c = dh(vP); vec2 g = vec2(dh(vP + vec2(e, 0)) - dh(vP - vec2(e, 0)), dh(vP + vec2(0, e)) - dh(vP - vec2(0, e))) * ${f(scale)};
  vec3 n = normalize(vec3(-g, 1.0)); o = vec4(n.xy * 0.5 + 0.5, sat(0.5 + c * 0.5), sat(0.5 - c * 0.5)); }`;
export const DETAIL = {
  stone: detail('vec4 v = vor(p * 60.0, vec2(60), 0.95, 3.0); return fb5(p * 14.0, vec2(14), 10.0) * 0.8 + gn(p * 190.0, vec2(190), 20.0) * 0.35 - ss(0.4, 0.1, v.x) * step(0.7, rnd(v.zw, P256, 5.0).x) * 0.9;', 1.6),
  sand: detail('vec4 v = vor(p * 120.0, vec2(120), 0.95, 3.0); return (0.5 - v.x) * 1.3 * (0.4 + rnd(v.zw, P256, 4.0).x) + gn(p * 23.0, vec2(23), 6.0) * 0.3 + rnd(v.zw, P256, 7.0).y * 0.5 - 0.3;', 1.0),
  fibre: detail('return gn(p * vec2(5, 120), vec2(5, 120), 2.0) * 0.6 + gn(p * vec2(11, 210), vec2(11, 210), 4.0) * 0.5 - ss(0.06, 0.0, abs(gn(p * vec2(3, 42), vec2(3, 42), 6.0))) * 0.7;', 0.9),
  scratch: detail('float r = gn(p * 30.0, vec2(30), 1.0) * 0.12; for (int k = 0; k < 5; k++){ vec2 a = k == 0 ? vec2(1, 2) : k == 1 ? vec2(3, -1) : k == 2 ? vec2(-2, 3) : k == 3 ? vec2(1, -4) : vec2(5, 1); vec2 u = vec2(dot(p, a), dot(p, vec2(-a.y, a.x))); float s = float(k) * 5.0 + 10.0; r -= ss(0.03, 0.0, abs(gn(u * vec2(1, 9), vec2(1, 9), s))) * ss(0.15, 0.6, gn(u * vec2(3, 5), vec2(3, 5), s + 1.0)) * 0.6; } return r + gn(p * 200.0, vec2(200), 40.0) * 0.08;', 0.8),
  brush: detail('return gn(p * vec2(2, 230), vec2(2, 230), 2.0) * 0.5 + gn(p * vec2(5, 110), vec2(5, 110), 4.0) * 0.4;', 0.55),
  polish: detail('return fb3(p * 20.0, vec2(20), 2.0) * 0.4 + gn(p * 170.0, vec2(170), 8.0) * 0.12;', 0.35),
};
// Four unrelated tiling fields, centred on 0.5.
export const MACRO = /* glsl */`void main(){ o = vec4(
  0.5 + 0.55 * fb5(vP * 4.0 + fb2(vP * 3.0, vec2(3), 60.0) * 0.4, vec2(4), 1.0), 0.5 + 0.55 * fb5(vP * 5.0, vec2(5), 11.0),
  0.5 + 0.55 * fb5(vP * 7.0 + fb2(vP * 5.0, vec2(5), 70.0) * 0.5, vec2(7), 21.0), 0.5 + 0.5 * fb5(vP * 16.0, vec2(16), 31.0)); }`;
