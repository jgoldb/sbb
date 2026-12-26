// GLSL shared by every bake recipe. Lattice randomness comes from a small random texture,
// not from arithmetic hashes: the recipes are long, and fetches keep the D3D shader compiler quick.
//
// Tiling rule: `per` is the lattice period. Patterns that live in the tile use p (0..1) times an
// integer frequency with per = that frequency. Patterns that live inside one block, plank or tile
// use that block's own metres with per = 256 and never cross its joint, so they tile for free.
export const NOISE = /* glsl */`
precision highp float; precision highp int; precision highp sampler2D;
uniform sampler2D uRand;
#define P256 vec2(256.0)
float sat(float x){ return clamp(x, 0.0, 1.0); }
float ss(float a, float b, float x){ return smoothstep(a, b, x); }
mat2 rot(float a){ float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
vec4 rnd(vec2 c, vec2 per, float s){
  c = mod(c, per);
  int k = int(s);
  return texelFetch(uRand, (ivec2(c) + ivec2(k * 37 + (k >> 3) * 11, k * 101)) & 255, 0);
}
/* Gradient noise, about -1..1 */
float gn(vec2 x, vec2 per, float s){
  vec2 i = floor(x), f = x - i, u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = dot(rnd(i, per, s).xy * 2.0 - 1.0, f);
  float b = dot(rnd(i + vec2(1, 0), per, s).xy * 2.0 - 1.0, f - vec2(1, 0));
  float c = dot(rnd(i + vec2(0, 1), per, s).xy * 2.0 - 1.0, f - vec2(0, 1));
  float d = dot(rnd(i + vec2(1, 1), per, s).xy * 2.0 - 1.0, f - vec2(1, 1));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y) * 1.7;
}
/* Value noise, 0..1, four channels */
vec4 vn(vec2 x, vec2 per, float s){
  vec2 i = floor(x), f = x - i, u = f * f * (3.0 - 2.0 * f);
  return mix(mix(rnd(i, per, s), rnd(i + vec2(1, 0), per, s), u.x), mix(rnd(i + vec2(0, 1), per, s), rnd(i + vec2(1, 1), per, s), u.x), u.y);
}
/* 1-D value noise, 0..1 */
float v1(float x, float per, float s){
  float i = floor(x), f = x - i; f = f * f * (3.0 - 2.0 * f);
  return mix(rnd(vec2(i, 0), vec2(per, 256.0), s).x, rnd(vec2(i + 1.0, 0), vec2(per, 256.0), s).x, f);
}
float fb2(vec2 x, vec2 per, float s){ return gn(x, per, s) * 0.65 + gn(x * 2.0, per * 2.0, s + 1.0) * 0.33; }
float fb3(vec2 x, vec2 per, float s){ return fb2(x, per, s) + gn(x * 4.0, per * 4.0, s + 2.0) * 0.17; }
float fb5(vec2 x, vec2 per, float s){
  float a = 0.6, r = 0.0;
  for (int i = 0; i < 5; i++){ r += a * gn(x, per, s + float(i)); x *= 2.0; per *= 2.0; a *= 0.52; }
  return r;
}
/* Voronoi: x = F1, y = F2 - F1, zw = cell id (wrapped) */
vec4 vor(vec2 x, vec2 per, float jit, float s){
  vec2 i = floor(x), f = x - i, id = vec2(0); float a = 9.0, b = 9.0;
  for (int k = 0; k < 9; k++){
    vec2 g = vec2(float(k % 3) - 1.0, float(k / 3) - 1.0);
    vec2 d = g + 0.5 + (rnd(i + g, per, s).xy - 0.5) * jit - f;
    float q = dot(d, d);
    if (q < a){ b = a; a = q; id = i + g; } else if (q < b) b = q;
  }
  a = sqrt(a); b = sqrt(b);
  return vec4(a, b - a, mod(id, per));
}
/* Distance to the nearest edge of a w x h block, with corners rounded by r */
float blockEdge(vec2 e, float r){ return (e.x < r && e.y < r) ? r - length(r - e) : min(e.x, e.y); }
/* Height of a worn arris: 0 inside, falling to -depth at the edge, as a quarter ellipse */
float arris(float d, float R, float depth){ float t = 1.0 - sat(d / R); return -depth * (1.0 - sqrt(max(0.0, 1.0 - t * t))); }
/* A row split into n jittered blocks. x in 0..n (cyclic). Returns (left, right, index) */
vec3 splitRow(float x, float n, float row, float jit, float s){
  float i = floor(x);
  float l = i + (rnd(vec2(mod(i, n), row), P256, s).x - 0.5) * jit;
  if (x < l){ i -= 1.0; l = i + (rnd(vec2(mod(i, n), row), P256, s).x - 0.5) * jit; }
  float r = i + 1.0 + (rnd(vec2(mod(i + 1.0, n), row), P256, s).x - 0.5) * jit;
  if (x >= r){ i += 1.0; l = r; r = i + 1.0 + (rnd(vec2(mod(i + 1.0, n), row), P256, s).x - 0.5) * jit; }
  return vec3(l, r, mod(i, n));
}
`;
