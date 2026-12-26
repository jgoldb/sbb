// Super Bird Ball materials: sixteen weathered surfaces, baked on the GPU, UVs in metres.
//
//   const M = createMaterials(renderer, { quality: 'high' });
//   mesh.material = M.get('limestone');            // usable at once; bakes in the background
//   await M.ready;                                 // everything asked for so far is baked
//
// get(name, opts): opts.variant 'along' turns the pattern a quarter (courses or grain follow v),
// 'box' ignores the mesh's UVs and projects from object space. opts.side, opts.color and opts.vertexColors are passed on.
// opts.joints false: the same stone or timber as one uninterrupted face, for meshes whose stones and planks are cut for
// real. fit(name) says how much of the texture one such piece may use; materials that paint no joints ignore it.
// Timber posts want 'along'. Rope runs along u; make v go round a multiple of 0.03 m.
// Pipes from the simulation want arcUVs(mesh) first, or their steep walls are stretched.
// An optional float attribute "edge" (1 at an arris, 0 about 3 cm in) shows wear there.
import { AddEquation, CustomBlending, MeshPhysicalMaterial, MeshStandardMaterial, OneFactor, OneMinusSrcAlphaFactor, Vector3, FrontSide } from 'three';
import { createBaker } from './bake.js';
import { DETAIL, MACRO, patch } from './shader.js';
import * as stone from './recipes-stone.js';
import * as other from './recipes-other.js';

const R = { ...stone, ...other };

// Runtime look on top of the baked set. `weather` is GLSL run in object space with alb, sRough, sMetal,
// tn, m1/m2 (macro noise about 21 m and 5 m), streak (runs down upright faces), sSide, sUp in scope.
const tone = (k, a, b) => `alb *= mix(vec3(${a}), vec3(${b}), smoothstep(0.25, 0.75, m1.r * 0.65 + m2.g * 0.35)); alb *= 1.0 + (m2.r - 0.5) * ${k};`;
const DEFS = {
  limestone: { pom: true, edge: [0.46, 0.41, 0.32], edgeMix: 0.55, edgeRough: 0.92, detailTile: 0.33, detail: 0.3, detailAlb: 0.3,
    weather: `${tone('0.35', '0.8, 0.82, 0.84', '1.14, 1.08, 1.0')}
  /* Tide and rain: black-green runs down the sides, pale salt above them, a green tinge in damp hollows on top. */
  float run = smoothstep(0.42, 0.72, streak * 0.75 + m2.b * 0.3) * sSide; alb = mix(alb, alb * vec3(0.36, 0.39, 0.33), run * 0.75); sRough -= run * 0.12;
  alb = mix(alb, vec3(0.42, 0.40, 0.36), smoothstep(0.6, 0.85, 1.0 - streak * 0.7 + m2.r * 0.3 - 0.25) * sSide * 0.25);
  float alg = smoothstep(0.52, 0.8, m1.b * 0.7 + m2.a * 0.35 + (1.0 - tA.a) * 0.3); alb = mix(alb, alb * vec3(0.66, 0.73, 0.5), alg * 0.6);` },
  slate: { pom: true, edge: [0.17, 0.175, 0.18], edgeMix: 0.55, edgeRough: 0.8, detailTile: 0.3, detail: 0.22, detailAlb: 0.24,
    weather: `${tone('0.4', '0.78, 0.82, 0.88', '1.2, 1.14, 1.06')}
  alb = mix(alb, alb * vec3(0.6, 0.62, 0.62), smoothstep(0.5, 0.75, streak) * sSide * 0.6);
  alb = mix(alb, vec3(0.13, 0.135, 0.12), smoothstep(0.6, 0.85, m2.b * 0.75 + m1.b * 0.3) * 0.3);` },
  timber: { pom: true, edge: [0.33, 0.30, 0.255], edgeMix: 0.45, edgeRough: 0.88, detailTile: 0.22, detail: 0.26, detailAlb: 0.3,
    weather: `${tone('0.3', '0.8, 0.79, 0.77', '1.16, 1.15, 1.13')}
  alb = mix(alb, alb * vec3(0.55, 0.56, 0.5), smoothstep(0.5, 0.78, streak * 0.6 + m2.b * 0.45) * sSide * 0.6);` },
  brass: { edge: [0.84, 0.68, 0.37], edgeMix: 0.8, edgeRough: 0.17, detailTile: 0.24, detail: 0.13, detailAlb: 0.1,
    weather: `${tone('0.25', '0.72, 0.68, 0.62', '1.1, 1.1, 1.08')} sRough += (m2.g - 0.5) * 0.22;` },
  copper: { edge: [0.85, 0.5, 0.36], edgeMix: 0.75, edgeRough: 0.22, detailTile: 0.24, detail: 0.13, detailAlb: 0.1,
    weather: `${tone('0.25', '0.76, 0.76, 0.76', '1.1, 1.08, 1.06')} sRough += (m2.g - 0.5) * 0.2;
  float vg = smoothstep(0.42, 0.95, streak * 0.75 + m2.a * 0.35 + (texture2D(sbbM, sMetre * vec2(1.3, 0.5)).a - 0.5) * 0.55) * sSide * 0.75; alb = mix(alb, vec3(0.13, 0.225, 0.185), vg); sMetal *= 1.0 - vg; sRough = mix(sRough, 0.88, vg);` },
  iron: { edge: [0.40, 0.39, 0.38], edgeMix: 0.6, edgeRough: 0.34, detailTile: 0.25, detail: 0.2, detailAlb: 0.24,
    weather: `${tone('0.3', '0.8, 0.78, 0.76', '1.14, 1.12, 1.1')}
  float rs = smoothstep(0.45, 0.72, streak * 0.7 + m2.b * 0.35) * sSide * 0.7; alb = mix(alb, vec3(0.14, 0.055, 0.024), rs); sMetal *= 1.0 - rs; sRough = mix(sRough, 0.9, rs);` },
  gate: { edge: [0.55, 0.36, 0.18], edgeMix: 0.75, edgeRough: 0.24, detailTile: 0.24, detail: 0.12, detailAlb: 0.1,
    weather: `${tone('0.25', '0.78, 0.8, 0.82', '1.12, 1.08, 1.04')} sRough += (m2.g - 0.5) * 0.16;
  float vg = smoothstep(0.55, 0.78, streak) * sSide * 0.45; alb = mix(alb, vec3(0.09, 0.155, 0.125), vg); sMetal *= 1.0 - vg; sRough = mix(sRough, 0.85, vg);` },
  steel: { edge: [0.62, 0.615, 0.6], edgeMix: 0.6, edgeRough: 0.3, detailTile: 0.25, detail: 0.1, detailAlb: 0.06,
    weather: `${tone('0.2', '0.82, 0.83, 0.85', '1.08, 1.07, 1.05')} sRough += (m2.g - 0.5) * 0.2;
  float rs = smoothstep(0.58, 0.8, streak) * sSide * 0.45; alb = mix(alb, vec3(0.13, 0.06, 0.03), rs); sMetal *= 1.0 - rs; sRough = mix(sRough, 0.85, rs);` },
  rope: { edge: [0.4, 0.3, 0.18], edgeMix: 0.2, edgeRough: 0.95, detailTile: 0.12, detail: 0.2, detailAlb: 0.25, weather: tone('0.4', '0.72, 0.7, 0.68', '1.15, 1.14, 1.1') },
  sandstone: { pom: true, edge: [0.46, 0.25, 0.145], edgeMix: 0.5, edgeRough: 0.93, detailTile: 0.24, detail: 0.3, detailAlb: 0.34,
    weather: `${tone('0.35', '0.78, 0.76, 0.76', '1.16, 1.1, 1.04')}
  /* Desert varnish: manganese-black curtains on upright rock, a thin film elsewhere. */
  float vr = smoothstep(0.42, 0.7, streak * 0.8 + m1.b * 0.3) * sSide + smoothstep(0.62, 0.85, m1.b * 0.6 + m2.r * 0.45) * 0.35 * sUp; alb = mix(alb, vec3(0.055, 0.03, 0.023), min(vr, 1.0) * 0.45 * (0.4 + 0.6 * tA.a)); sRough -= vr * 0.08;` },
  terracotta: { pom: false, edge: [0.47, 0.235, 0.13], edgeMix: 0.55, edgeRough: 0.9, detailTile: 0.24, detail: 0.2, detailAlb: 0.26,
    weather: `${tone('0.35', '0.76, 0.76, 0.78', '1.14, 1.1, 1.06')}
  alb = mix(alb, alb * vec3(0.5, 0.48, 0.46), smoothstep(0.55, 0.8, m2.b * 0.6 + streak * sSide * 0.5 + m1.g * 0.3) * 0.6);` },
  sand: { pom: false, edge: [0.42, 0.27, 0.165], edgeMix: 0.1, edgeRough: 0.95, detailTile: 0.16, detail: 0.32, detailAlb: 0.5, weather: tone('0.25', '0.86, 0.84, 0.82', '1.1, 1.08, 1.04') },
  basalt: { pom: true, edge: [0.13, 0.13, 0.13], edgeMix: 0.55, edgeRough: 0.85, detailTile: 0.3, detail: 0.3, detailAlb: 0.34,
    weather: `${tone('0.4', '0.74, 0.77, 0.82', '1.22, 1.16, 1.08')}
  alb = mix(alb, alb * vec3(1.5, 1.05, 0.75), smoothstep(0.55, 0.8, m1.b * 0.6 + m2.g * 0.45) * 0.5);` },
  marble: { pom: false, edge: [0.74, 0.73, 0.70], edgeMix: 0.3, edgeRough: 0.42, detailTile: 0.2, detail: 0.05, detailAlb: 0.05,
    weather: `${tone('0.14', '0.88, 0.89, 0.9', '1.05, 1.04, 1.01')} sRough += (m2.g - 0.5) * 0.2; alb = mix(alb, alb * vec3(0.66, 0.62, 0.52), smoothstep(0.5, 0.75, streak) * sSide * 0.5);` },
  ice: { kind: 'ice', physical: { ior: 1.31 }, metalness: '0.0', edge: [0, 0, 0], edgeMix: 0, edgeRough: 0, detailTile: 0.35, detail: 0.05, detailAlb: 0, detailRough: 0.1 },
  glass: { kind: 'glass', physical: { ior: 1.52 }, edge: [0, 0, 0], edgeMix: 0, edgeRough: 0, detailTile: 0.3, detail: 0.03, detailAlb: 0, detailRough: 0.06 },
};
export const MATERIAL_NAMES = Object.keys(DEFS);
export { arcUVs } from './uv.js';

// size: texture edge of the main sets; pom, relief, ice: step counts (0 = off).
const QUALITY = {
  low: { size: 512, aniso: 4, pom: 0, relief: 0, ice: 5, detail: false },
  medium: { size: 1024, aniso: 8, pom: 0, relief: 0, ice: 8, detail: true },
  high: { size: 2048, aniso: 8, pom: 16, relief: 6, ice: 11, detail: true },
  ultra: { size: 2048, aniso: 16, pom: 28, relief: 10, ice: 16, detail: true },
};

const SPARE = 4; // baked sets nobody uses that stay for the next stage. A set is about 45 MB of video memory at 2048

export function createMaterials(renderer, { quality = 'high' } = {}) {
  let Q = QUALITY[quality] ?? QUALITY.high;
  const baker = createBaker(renderer);
  const slots = new Map(), cache = new Map(), details = new Map(), warned = new Set();
  const weather = { value: new Vector3(0.3, 0, 0) }, dust = { value: new Vector3(0.36, 0.2, 0.115) };
  const macro = baker.simple(MACRO, 512, 4, 'macro');
  let pending = 0, ready = macro.done, dead = false;

  const detailTex = (kind) => {
    if (!details.has(kind)) { const d = baker.simple(DETAIL[kind], 512, 4, `detail-${kind}`); details.set(kind, d); ready = Promise.all([ready, d.done]).then(() => {}); }
    return details.get(kind).texture;
  };

  const sizeOf = (name) => Math.max(256, Q.size * R[name].size);
  /** The baked textures behind a material. Slots stay for good, their textures come and go: materials hold the uniform objects. */
  function slotFor(name, cut) {
    const key = cut ? `${name}-cut` : name;
    let s = slots.get(key);
    if (!s) slots.set(key, (s = { key, name, cut, size: sizeOf(name), set: null, users: 0, A: { value: null }, B: { value: null } }));
    if (!s.set) bake(s);
    else { slots.delete(key); slots.set(key, s); } // newest last
    return s;
  }
  /** swap: go on showing the old textures until the new ones are drawn. */
  function bake(s, swap = false) {
    const old = swap ? s.set : null, show = () => { s.A.value = set.A.texture; s.B.value = set.B.texture; };
    const set = s.set = baker.allocate(s.size, Q.aniso), progs = baker.programs(R[s.name], s.cut, s.key);
    if (!old) show();
    pending++;
    const done = baker.compile(progs).then(async () => { if (dead || s.set !== set) return; await baker.run(progs, set, () => dead || s.set !== set); if (old && !dead && s.set === set) show(); })
      .finally(() => { old?.dispose(); progs.dispose(); if (--pending === 0) baker.trim(); });
    ready = Promise.all([ready, done]).then(() => {});
  }
  function drop(s) { s.set?.dispose(); s.set = s.A.value = s.B.value = null; }

  const known = (name) => {
    if (DEFS[name]) return name;
    if (!warned.has(name)) { warned.add(name); console.warn(`materials: no "${name}", using limestone`); }
    return 'limestone';
  };
  function get(name, { variant = 'default', side = FrontSide, color, joints = true, vertexColors = false } = {}) {
    name = known(name);
    const recipe = R[name], cut = !joints && !!recipe.cut, slot = slotFor(name, cut);
    const key = `${slot.key}|${variant}|${side}|${color ?? ''}|${vertexColors}`;
    if (cache.has(key)) return cache.get(key);
    const d = { ...DEFS[name], recipe, cut, turn: variant === 'along', mapping: variant === 'box' ? 'box' : 'uv' };
    const uniforms = { sbbA: slot.A, sbbB: slot.B, sbbD: { value: detailTex(recipe.detail) }, sbbM: { value: macro.texture }, sbbWeather: weather, sbbDust: dust };
    const m = d.physical ? new MeshPhysicalMaterial({ roughness: 1, metalness: 1, side, vertexColors, ...d.physical }) : new MeshStandardMaterial({ roughness: 1, metalness: 1, side, vertexColors });
    if (color !== undefined) m.color.set(color);
    m.name = `sbb-${slot.key}`;
    m.defines = { ...m.defines, USE_UV: '' };
    // WebGL keeps one default per attribute slot, and other materials write to it. Pin ours.
    m.defaultAttributeValues = { edge: [0], uv: [0, 0], color: [1, 1, 1] };
    if (d.kind === 'glass') Object.assign(m, { transparent: true, depthWrite: false, blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor });
    m.onBeforeCompile = (shader) => patch(shader, d, { ...Q, size: slot.size }, uniforms);
    m.customProgramCacheKey = () => `sbb|${slot.key}|${d.turn}|${d.mapping}|${quality}`;
    cache.set(key, m);
    return m;
  }

  return {
    get,
    /** Resolves when every set asked for so far is baked. Ask again after more get() calls. */
    get ready() { const p = ready; return p.then(() => (p === ready ? undefined : ready)); },
    /** Bakes ahead of use. names: strings or [name, opts]. */
    warm(names) { for (const n of names) typeof n === 'string' ? get(n) : get(...n); return this.ready; },
    /** For joints: false. [tile, lane] in metres that one piece's UVs must stay inside (lane 0 = the whole tile), or null when the material paints no joints. */
    fit: (name) => (R[name]?.cut ? [R[name].tile, R[name].cut.lane] : null),
    /** Takes the same names as warm() and holds their textures until the function it returns is called. Then a few stay for whoever comes next and the oldest are freed; materials already handed out bake again when asked for. */
    hold(names) {
      const mine = new Set(names.map((n) => (typeof n === 'string' ? [n] : n)).map(([n, o]) => { get(n, o); const k = known(n); return slotFor(k, o?.joints === false && !!R[k].cut); }));
      for (const s of mine) s.users++;
      const spare = [...slots.values()].filter((s) => s.set && !s.users); for (const s of spare.slice(0, Math.max(0, spare.length - SPARE))) drop(s);
      let held = true; return () => { if (held) for (const s of mine) s.users--; held = false; };
    },
    /** wet, dust, frost: 0..1 each, shared by all materials and free to animate. dustColor: linear [r, g, b]. */
    setWeather({ wet, dust: du, frost, dustColor } = {}) {
      if (wet !== undefined) weather.value.x = wet; if (du !== undefined) weather.value.y = du; if (frost !== undefined) weather.value.z = frost;
      if (dustColor) dust.value.fromArray(dustColor);
    },
    /** Bakes what is in use again at another size and changes the shaders. The old look stays until then. */
    setQuality(next) {
      if (!QUALITY[next] || next === quality) return this.ready;
      quality = next; Q = QUALITY[next];
      for (const s of slots.values()) { s.size = sizeOf(s.name); if (s.set) s.users ? bake(s, true) : drop(s); }
      for (const m of cache.values()) m.needsUpdate = true;
      return this.ready;
    },
    get quality() { return quality; },
    /** Frees the textures of sets not named and not held, for use between worlds. */
    keepOnly(names) { const keep = new Set(names); for (const s of slots.values()) if (!keep.has(s.name) && !s.users) drop(s); },
    get bytes() { let b = 0; for (const s of slots.values()) if (s.set) b += s.size * s.size * 8 * 4 / 3; return b; },
    baker, slots,
    dispose() {
      dead = true;
      for (const m of cache.values()) m.dispose(); for (const s of slots.values()) drop(s); for (const t of details.values()) t.dispose();
      macro.dispose(); baker.dispose(); cache.clear(); slots.clear(); details.clear();
    },
  };
}
