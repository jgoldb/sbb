// Tiling noise with the low frequencies taken out: neighbours differ as much as possible, so a small blur
// removes it and the eye reads it as fine grain rather than blotches. Four independent channels.
import { DataTexture, NearestFilter, RepeatWrapping, RGBAFormat } from 'three';

/** n x n (power of two), bell-shaped around 0.5 with a deviation of 0.2: film grain and dither. */
export function noiseTexture(n) {
  const N = n * n, out = new Uint8Array(N * 4), raw = new Float32Array(N), hp = new Float32Array(N);
  let s = 0x9e3779b9; // fixed seed: screenshots are repeatable
  const rnd = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  for (let ch = 0; ch < 4; ch++) {
    for (let i = 0; i < N; i++) raw[i] = rnd() + rnd() + rnd() - 1.5;
    let energy = 0;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      let sum = 0;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) sum += raw[((y + j) & (n - 1)) * n + ((x + i) & (n - 1))];
      const v = hp[y * n + x] = raw[y * n + x] - sum / 9;
      energy += v * v;
    }
    const k = 0.2 / Math.sqrt(energy / N);
    for (let i = 0; i < N; i++) out[i * 4 + ch] = Math.max(0, Math.min(255, Math.round((hp[i] * k + 0.5) * 255)));
  }
  const t = new DataTexture(out, n, n, RGBAFormat);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.minFilter = t.magFilter = NearestFilter;
  t.needsUpdate = true;
  return t;
}
