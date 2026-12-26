// Bakes one tiling PBR set on the GPU. Three passes:
//   1 recipe  : albedo + roughness, and height (metres) + metalness + two free masks
//   2 finish  : slope and ambient occlusion from the height; dirt, verdigris and polish that depend on them
//   3 mips    : normal and roughness for every mip level, widening roughness by the normal variance lost
//               in that level, so far surfaces neither sparkle nor turn into mirrors
// Result: A = sRGB albedo + height (or metalness), B = normal.xy, roughness, AO.
//
// The long shaders write one integer target with everything packed into its 128 bits, and small shared shaders
// unpack it. Several targets at once would be simpler, but on Windows the driver layer then compiles the shader
// a second time at its first draw, on the thread that draws the page: 0.3 to 1.4 s of frozen screen for each recipe.
import {
  DataTexture, FloatType, GLSL3, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, Mesh, NearestFilter, NoBlending,
  OrthographicCamera, PlaneGeometry, RawShaderMaterial, RedFormat, RepeatWrapping, RGBAFormat, RGBAIntegerFormat, Scene, SRGBColorSpace,
  UnsignedByteType, UnsignedIntType, WebGLRenderTarget,
} from 'three';
import { NOISE } from './noise.glsl.js';

const VERT = /* glsl */`precision highp float; in vec3 position; out vec2 vP; void main(){ vP = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const recipeFrag = (r, cut) => /* glsl */`${cut ? '#define CUT\n' : ''}${NOISE}
in vec2 vP; out highp uvec4 o;
#define TILE float(${r.tile.toFixed(4)})
vec3 alb = vec3(0.5); float rough = 0.7, metal = 0.0, h = 0.0; vec2 mask = vec2(0.0);
${r.glsl}
uint pack3(vec3 v){ uvec3 u = uvec3(clamp(v, 0.0, 1.0) * vec3(1023.0, 2047.0, 2047.0) + 0.5); return u.x | u.y << 10 | u.z << 21; }
void main(){ surf(vP); alb = max(alb, 0.0); o = uvec4(packHalf2x16(alb.rg), packHalf2x16(vec2(alb.b, rough)), floatBitsToUint(h), pack3(vec3(metal, mask))); }`;

const finishFrag = (r) => /* glsl */`${NOISE}
in vec2 vP; out highp uvec4 o;
uniform highp usampler2D tP; uniform sampler2D tC;
#define TILE float(${r.tile.toFixed(4)})
float H(vec2 p, float lod){ return textureLod(tC, p, lod).r / 32.0; }
float hAt(ivec2 c, int n){ return uintBitsToFloat(texelFetch(tP, (c + n) % n, 0).b); }
void finish(inout vec3 alb, inout float rough, inout float metal, vec2 p, float h, float ao, float cav, float wide, vec2 mask){
${r.finish ?? 'alb *= mix(0.55, 1.0, ao);'}
}
void main(){
  int n = textureSize(tP, 0).x; ivec2 c = ivec2(gl_FragCoord.xy);
  uvec4 raw = texelFetch(tP, c, 0); vec4 a = vec4(unpackHalf2x16(raw.r), unpackHalf2x16(raw.g)), b = vec4(raw.a & 1023u, raw.a >> 10 & 2047u, raw.a >> 21, 0u) / vec4(1023.0, 2047.0, 2047.0, 1.0);
  float h = uintBitsToFloat(raw.b), px = TILE / float(n);
  /* Sobel-weighted slope: less stair-stepping on diagonals than a plain difference. */
  float l = hAt(c + ivec2(-1, 0), n), r = hAt(c + ivec2(1, 0), n), d = hAt(c + ivec2(0, -1), n), u = hAt(c + ivec2(0, 1), n);
  float ld = hAt(c + ivec2(-1, -1), n), rd = hAt(c + ivec2(1, -1), n), lu = hAt(c + ivec2(-1, 1), n), ru = hAt(c + ivec2(1, 1), n);
  vec2 slope = vec2((r - l) * 2.0 + rd - ld + ru - lu, (u - d) * 2.0 + lu - ld + ru - rd) / (8.0 * px);
  /* Horizon occlusion over about 6 cm, and two sizes of cavity. */
  float occ = 0.0, near = 0.0, wide = 0.0;
  for (int i = 0; i < 8; i++){
    float an = (float(i) + 0.5) * 0.7853982; vec2 dir = vec2(cos(an), sin(an)); float hz = 0.0;
    for (int j = 0; j < 4; j++){
      float R = 0.0035 * pow(2.5, float(j)); /* metres */
      float s = H(vP + dir * R / TILE, max(0.0, log2(R / px) - 1.5));
      hz = max(hz, (s - h) / R);
      if (j == 1) near += s; if (j == 3) wide += s;
    }
    occ += hz / sqrt(1.0 + hz * hz);
  }
  float ao = sat(1.0 - occ / 8.0);
  vec3 alb = a.rgb; float rough = a.a, metal = b.r;
  finish(alb, rough, metal, vP, h, ao, h - near / 8.0, h - wide / 8.0, b.gb);
  rough = clamp(rough, 0.03, 1.0);
  float alpha = ${r.metal ? 'metal' : `sat(1.0 + h / float(${(r.depth ?? 0.02).toFixed(5)}))`};
  alb = clamp(alb, 0.0, 1.0); float al = rough * rough;
  o = uvec4(packHalf2x16(alb.rg), packHalf2x16(vec2(alb.b, alpha)), packHalf2x16(slope), packHalf2x16(vec2(al * al, ao)));
}`;

const unpack = (body) => /* glsl */`precision highp float; precision highp int;
in vec2 vP; out vec4 o; uniform highp usampler2D tP;
void main(){ uvec4 r = texelFetch(tP, ivec2(gl_FragCoord.xy), 0); ${body} }`;
const HEIGHT = unpack('o = vec4(uintBitsToFloat(r.b) * 32.0);');
const ALBEDO = unpack('o = vec4(unpackHalf2x16(r.r), unpackHalf2x16(r.g));');
const SLOPE = unpack('vec2 s = unpackHalf2x16(r.b); o = vec4(s, min(dot(s, s), 60.0), unpackHalf2x16(r.a).x);');
const OCCLUSION = unpack('o = vec4(unpackHalf2x16(r.a).y);');

const MIP = /* glsl */`precision highp float; precision highp sampler2D;
in vec2 vP; out vec4 o; uniform sampler2D tM, tAO; uniform float uLod;
void main(){
  vec4 m = textureLod(tM, vP, uLod);
  float var = max(0.0, m.z - dot(m.xy, m.xy));
  vec3 n = normalize(vec3(-m.xy, 1.0));
  float rough = pow(clamp(m.w + min(var, 0.5), 0.0, 1.0), 0.25);
  o = vec4(n.xy * 0.5 + 0.5, rough, textureLod(tAO, vP, uLod).r);
}`;

export function createBaker(renderer) {
  const rand = new Float32Array(256 * 256 * 4);
  let seed = 90210; // fixed, so every machine sees the same stones
  for (let i = 0; i < rand.length; i++) { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; rand[i] = ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
  const uRand = new DataTexture(rand, 256, 256, RGBAFormat, FloatType);
  uRand.wrapS = uRand.wrapT = RepeatWrapping; uRand.needsUpdate = true;

  const cam = new OrthographicCamera(-1, 1, 1, -1, 0, 1), scene = new Scene();
  const quad = new Mesh(new PlaneGeometry(2, 2)); quad.frustumCulled = false; scene.add(quad);
  const mat = (fragmentShader, uniforms, name = 'small') => new RawShaderMaterial({ name: `bake.${name}`, glslVersion: GLSL3, vertexShader: VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false, blending: NoBlending });
  const mip = mat(MIP, { tM: { value: null }, tAO: { value: null }, uLod: { value: 0 } });
  const packed = { value: null }, small = { height: mat(HEIGHT, { tP: packed }), albedo: mat(ALBEDO, { tP: packed }), slope: mat(SLOPE, { tP: packed }), occlusion: mat(OCCLUSION, { tP: packed }), mip };
  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const scratch = new Map(); // work targets by size; freed by trim()

  function target(size, specs) {
    const rt = new WebGLRenderTarget(size, size, { count: specs.length, depthBuffer: false, generateMipmaps: false });
    specs.forEach((s, i) => { const t = rt.textures[i]; Object.assign(t, { format: RGBAFormat, type: UnsignedByteType, minFilter: s.mips ? LinearMipmapLinearFilter : LinearFilter, magFilter: LinearFilter, generateMipmaps: !!s.mips }, s.tex); t.wrapS = t.wrapT = RepeatWrapping; });
    return rt;
  }
  function work(size) {
    const uints = { tex: { type: UnsignedIntType, format: RGBAIntegerFormat, internalFormat: 'RGBA32UI', minFilter: NearestFilter, magFilter: NearestFilter } };
    if (!scratch.has(size)) scratch.set(size, {
      one: target(size, [uints]), two: target(size, [uints]), height: target(size, [{ mips: true, tex: { type: HalfFloatType, format: RedFormat } }]),
      slope: target(size, [{ mips: true, tex: { type: HalfFloatType } }]), occlusion: target(size, [{ mips: true, tex: { format: RedFormat } }]),
    });
    return scratch.get(size);
  }
  function draw(material, rt, level = 0) {
    quad.material = material;
    const s = Math.max(1, rt.width >> level);
    rt.viewport.set(0, 0, s, s); rt.scissor.set(0, 0, s, s);
    renderer.setRenderTarget(rt, 0, level);
    renderer.render(scene, cam);
    rt.viewport.set(0, 0, rt.width, rt.height); rt.scissor.set(0, 0, rt.width, rt.height);
  }
  /** Runs fn with the renderer's own state put back afterwards; bakes can happen mid-game. */
  function guarded(fn) {
    const old = { t: renderer.getRenderTarget(), f: renderer.getActiveCubeFace(), m: renderer.getActiveMipmapLevel(), c: renderer.autoClear, s: renderer.shadowMap.autoUpdate, x: renderer.xr.enabled, r: renderer.info.autoReset };
    renderer.autoClear = false; renderer.shadowMap.autoUpdate = false; renderer.xr.enabled = false; renderer.info.autoReset = false;
    try { fn(); } finally {
      renderer.setRenderTarget(old.t, old.f, old.m);
      renderer.autoClear = old.c; renderer.shadowMap.autoUpdate = old.s; renderer.xr.enabled = old.x; renderer.info.autoReset = old.r;
    }
  }

  /** Allocates the two textures of a set at once (grey until baked), so materials can hold them early. */
  function allocate(size, aniso) {
    const mk = (tex) => { const rt = target(size, [{ mips: true, tex }]); rt.texture.anisotropy = Math.min(aniso, maxAniso); return rt; };
    const A = mk({ colorSpace: SRGBColorSpace }), B = mk({});
    B.texture.mipmapsAutoUpdate = false;
    return { size, A, B, dispose() { A.dispose(); B.dispose(); } };
  }
  function programs(recipe, cut = false, name = 'set') {
    return {
      one: mat(recipeFrag(recipe, cut), { uRand: { value: uRand } }, `${name}-1`),
      two: mat(finishFrag(recipe), { uRand: { value: uRand }, tP: { value: null }, tC: { value: null } }, `${name}-2`),
      dispose() { this.one.dispose(); this.two.dispose(); },
    };
  }
  const compileAll = (list) => { const s = new Scene(); for (const m of list) s.add(new Mesh(quad.geometry, m)); return renderer.compileAsync(s, cam); };
  let common = null;
  /** Compiles in the background where the driver can; resolves when drawing will not stall. */
  const compile = (progs) => Promise.all([common ??= compileAll(Object.values(small)), compileAll([progs.one, progs.two])]);

  /** Resolves when the GPU has caught up, without blocking this thread. */
  async function caughtUp() {
    const gl = renderer.getContext(), f = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); if (!f) return; gl.flush();
    for (let i = 0; i < 2000 && gl.getSyncParameter(f, gl.SYNC_STATUS) !== gl.SIGNALED && !gl.isContextLost(); i++) await new Promise((r) => setTimeout(r, 2));
    gl.deleteSync(f);
  }
  let queue = Promise.resolve();
  /** One set at a time: queueing several would freeze the picture on a slow GPU, and they share the work targets. */
  const run = (progs, set, cancelled) => (queue = queue.then(() => { if (cancelled?.()) return undefined; paint(progs, set); return caughtUp(); }));
  function paint(progs, set) {
    guarded(() => {
      const w = work(set.size);
      draw(progs.one, w.one);
      packed.value = w.one.texture; draw(small.height, w.height);
      progs.two.uniforms.tP.value = w.one.texture; progs.two.uniforms.tC.value = w.height.texture;
      draw(progs.two, w.two);
      packed.value = w.two.texture; draw(small.slope, w.slope); draw(small.occlusion, w.occlusion);
      // The sRGB target encodes on write and its mips are averaged in linear light by the driver.
      draw(small.albedo, set.A);
      mip.uniforms.tM.value = w.slope.texture; mip.uniforms.tAO.value = w.occlusion.texture;
      if (!set.ready) { set.B.texture.mipmapsAutoUpdate = true; mip.uniforms.uLod.value = 0; draw(mip, set.B); set.B.texture.mipmapsAutoUpdate = false; } // allocates the chain
      for (let l = 0; set.size >> l; l++) { mip.uniforms.uLod.value = l; draw(mip, set.B, l); }
      set.ready = true;
    });
  }
  /** One plain pass into an RGBA8 texture with mips: detail and noise maps. Returns the target at once and a promise for its content. */
  function simple(glsl, size, aniso = 4, name = 'map') {
    const rt = target(size, [{ mips: true, tex: {} }]); rt.texture.anisotropy = Math.min(aniso, maxAniso);
    const m = mat(`${NOISE}\nin vec2 vP; out vec4 o;\n${glsl}`, { uRand: { value: uRand } }, name), s = new Scene();
    s.add(new Mesh(quad.geometry, m));
    let gone = false; rt.addEventListener('dispose', () => { gone = true; });
    const done = renderer.compileAsync(s, cam).then(() => { if (!gone) guarded(() => draw(m, rt)); m.dispose(); });
    return { texture: rt.texture, done, dispose: () => rt.dispose() };
  }
  /** Drops the big float work targets. Called once a batch of bakes is done. */
  function trim() { for (const w of scratch.values()) for (const k in w) w[k].dispose(); scratch.clear(); }
  function dispose() { trim(); uRand.dispose(); quad.geometry.dispose(); for (const k in small) small[k].dispose(); }
  return { allocate, programs, compile, run, simple, trim, dispose };
}
