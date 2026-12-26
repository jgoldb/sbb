// Bridges the shared material set to the stage: asks for the jointless, tinted variants the laid
// geometry needs, and owns the few small materials only the stage uses.
import { Color, DoubleSide, MeshPhysicalMaterial, MeshStandardMaterial } from 'three';

// The stage cuts real stones and real planks, so painted joints would show a second pattern. Rough sandstone is the
// exception: its painted blocks are right for walls and undersides, and only paving ('sandstone-top') is laid stone by stone.
const ask = (name) => (name === 'sandstone' ? ['sandstone', { vertexColors: true }] : [name.replace('-top', ''), { joints: false, vertexColors: true }]);

/** Cheap broken-up look for small growths: tone by position, wear on edges. */
function grown(color, roughness, extra = {}) {
  const m = new MeshStandardMaterial({ color: new Color(...color), roughness, vertexColors: true, ...extra });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vGrow;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGrow = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vGrow;\nfloat gh(vec3 p){ p = fract(p * vec3(.1031, .103, .0973)); p += dot(p, p.yzx + 33.3); return fract((p.x + p.y) * p.z); }\nfloat gn(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(mix(gh(i), gh(i + vec3(1,0,0)), f.x), mix(gh(i + vec3(0,1,0)), gh(i + vec3(1,1,0)), f.x), f.y), mix(mix(gh(i + vec3(0,0,1)), gh(i + vec3(1,0,1)), f.x), mix(gh(i + vec3(0,1,1)), gh(i + 1.), f.x), f.y), f.z); }')
      .replace('#include <color_fragment>', '#include <color_fragment>\nfloat gk = gn(vGrow * 9.) * .6 + gn(vGrow * 41.) * .4; diffuseColor.rgb *= .55 + .9 * gk;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(roughness * (.75 + .5 * gk), .04, 1.);');
  };
  m.customProgramCacheKey = () => 'stage-grown';
  return m;
}
const OWN = {
  icicle: () => grown([0.62, 0.72, 0.78], 0.1, { transparent: true, opacity: 0.72, envMapIntensity: 1.3 }),
  weed: () => grown([0.17, 0.125, 0.03], 0.7, { side: DoubleSide, envMapIntensity: 0.35 }),
  shell: () => grown([0.36, 0.33, 0.27], 0.75),
  root: () => grown([0.17, 0.115, 0.07], 0.92),
  straw: () => grown([0.36, 0.27, 0.14], 0.85, { side: DoubleSide }),
  drop: () => new MeshPhysicalMaterial({ color: 0xdfeef2, roughness: 0.02, metalness: 0, ior: 1.33, transparent: true, opacity: 0.34, depthWrite: false }),
};

/** Sets the driver to work on every recipe a stage will want; also the way to warm up the next stage while its story card is up. */
export const prepare = (materials, names) => materials.warm([...names].map(ask));

/** names: the materials the stage's parts ask for. */
export function stageMaterials(materials, names = new Set()) {
  const cache = new Map(), own = [], holds = [], hold = (list) => { if (materials.hold) holds.push(materials.hold(list)); }; // dev tools pass a stand-in without hold and fit
  hold([...names].map(ask));
  return {
    get(name) {
      let m = cache.get(name); if (m) return m;
      if (OWN[name]) own.push(m = OWN[name]()); else { m = materials.get(...ask(name)); if (!names.has(name)) hold([ask(name)]); }
      cache.set(name, m); return m;
    },
    own(m) { own.push(m); return m; },
    /** May this material's surface be cut into separate stones, or does it already show joints? */
    jointed: () => true,
    /** [tile, lane] in metres that each stone's UVs must stay inside, or null. */
    fit: (name) => (name === 'sandstone' ? null : materials.fit?.(name.replace('-top', '')) ?? null),
    dispose() { for (const m of own) m.dispose(); for (const letGo of holds) letGo(); cache.clear(); },
  };
}
