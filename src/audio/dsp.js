// Small offline DSP kit. Every sound in the game is written into Float32Arrays with these, once, then played back.
// Nothing here touches an AudioContext, so sounds can be made before the browser lets us make noise.
export const TAU = Math.PI * 2;
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const dB = (x) => Math.pow(10, x / 20);
export const midi = (m) => 440 * Math.pow(2, (m - 69) / 12);

/** Seeded random, so the sounds that were measured are the sounds that ship. */
export function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export const buf = (sec, sr) => new Float32Array(Math.max(1, Math.round(sec * sr)));
export function noise(n, r) { const x = new Float32Array(n); for (let i = 0; i < n; i++) x[i] = r() * 2 - 1; return x; }
export function add(out, x, g = 1, at = 0) { const n = Math.min(x.length, out.length - at); for (let i = 0; i < n; i++) out[at + i] += x[i] * g; return out; }
export function scale(x, g) { for (let i = 0; i < x.length; i++) x[i] *= g; return x; }

/** RBJ biquad, in place. type: lp hp bp peak hs */
export function biquad(x, sr, type, f, q = 0.7071, gain = 0) {
  const w = TAU * clamp(f, 5, sr * 0.47) / sr, c = Math.cos(w), al = Math.sin(w) / (2 * q), A = Math.pow(10, gain / 40);
  let b0, b1, b2, a0, a1, a2;
  if (type === 'lp') { b1 = 1 - c; b0 = b2 = b1 / 2; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; }
  else if (type === 'hp') { b1 = -(1 + c); b0 = b2 = -b1 / 2; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; }
  else if (type === 'bp') { b0 = al; b1 = 0; b2 = -al; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; }
  else if (type === 'peak') { b0 = 1 + al * A; b1 = -2 * c; b2 = 1 - al * A; a0 = 1 + al / A; a1 = b1; a2 = 1 - al / A; }
  else { // high shelf
    const s = 2 * Math.sqrt(A) * al;
    b0 = A * (A + 1 + (A - 1) * c + s); b1 = -2 * A * (A - 1 + (A + 1) * c); b2 = A * (A + 1 + (A - 1) * c - s);
    a0 = A + 1 - (A - 1) * c + s; a1 = 2 * (A - 1 - (A + 1) * c); a2 = A + 1 - (A - 1) * c - s;
  }
  b0 /= a0; b1 /= a0; b2 /= a0; a1 /= a0; a2 /= a0;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) { const v = x[i], y = b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = v; y2 = y1; y1 = y; x[i] = y; }
  return x;
}

/** Band-pass whose centre moves: freq(t01) in Hz, looked up every 32 samples. In place. */
export function sweepBand(x, sr, freq, q) {
  let lo = 0, bp = 0, g = 0; const k = 1 / q, n = x.length;
  for (let i = 0; i < n; i++) {
    if ((i & 31) === 0) g = Math.tan(Math.PI * clamp(freq(i / n), 20, sr * 0.45) / sr);
    const hp = (x[i] - (k + g) * bp - lo) / (1 + g * (g + k)), b1 = g * hp + bp, l1 = g * b1 + lo;
    bp = g * hp + b1; lo = g * b1 + l1; x[i] = b1 * k;
  }
  return x;
}

/** Multiply by an envelope given as [[time, level], ...] with smooth (cosine) joins. */
export function env(x, sr, pts) {
  let j = 0;
  for (let i = 0; i < x.length; i++) {
    const t = i / sr; while (j < pts.length - 2 && t > pts[j + 1][0]) j++;
    const [t0, a] = pts[j], [t1, b] = pts[j + 1], u = clamp((t - t0) / (t1 - t0 || 1e-6), 0, 1);
    x[i] *= a + (b - a) * (0.5 - 0.5 * Math.cos(Math.PI * u));
  }
  return x;
}
/** Exponential decay with a rounded attack. */
export function decay(x, sr, t60, attack = 0.001) {
  const k = Math.exp(-6.9078 / (t60 * sr)), na = Math.max(1, attack * sr); let e = 1;
  for (let i = 0; i < x.length; i++) { x[i] *= e * (i < na ? 0.5 - 0.5 * Math.cos(Math.PI * i / na) : 1); e *= k; }
  return x;
}

/** Adds one ringing mode: a decaying sine that starts at zero, so it never clicks. */
export function mode(out, sr, f, amp, t60, at = 0) {
  if (f > sr * 0.45 || f < 10) return out;
  const w = TAU * f / sr, r = Math.exp(-6.9078 / (t60 * sr)), k = 2 * r * Math.cos(w), r2 = r * r;
  let y2 = 0, y1 = amp * r * Math.sin(w), i = at;
  const end = Math.min(out.length, at + Math.ceil(t60 * sr * 1.5)); // -90 dB
  if (i < end) out[i++] += 0;
  for (; i < end; i++) { out[i] += y1; const y = k * y1 - r2 * y2; y2 = y1; y1 = y; }
  return out;
}
/** Drives a bank of modes [[f, amp, t60], ...] with an excitation signal and adds the result to out. */
export function resonate(exc, sr, modes, out, g = 1) {
  for (const [f, a, t60] of modes) {
    if (f > sr * 0.45) continue;
    const w = TAU * f / sr, r = Math.exp(-6.9078 / (t60 * sr)), k = 2 * r * Math.cos(w), r2 = r * r, b = a * g * Math.sin(w);
    let y1 = 0, y2 = 0;
    for (let i = 0; i < exc.length; i++) { const y = b * exc[i] + k * y1 - r2 * y2; y2 = y1; y1 = y; out[i] += y; }
  }
  return out;
}

/** Slow random curve in 0..1, about `rate` turns a second; periodic over the length so it can be used in loops. */
export function drift(n, sr, rate, r) {
  const m = Math.max(3, Math.round(n / sr * rate)), p = Array.from({ length: m }, r), out = new Float32Array(n);
  for (let i = 0; i < n; i++) { const u = i / n * m, j = u | 0, f = u - j, s = f * f * (3 - 2 * f); out[i] = p[j % m] * (1 - s) + p[(j + 1) % m] * s; }
  return out;
}
/** Folds the last `x` seconds over the start so that the rest loops without a seam. */
export function loopify(a, sr, x) {
  const nx = Math.round(x * sr), n = a.length - nx, out = a.slice(0, n);
  for (let i = 0; i < nx; i++) { const u = i / nx * Math.PI / 2; out[i] = a[i] * Math.sin(u) + a[n + i] * Math.cos(u); }
  return out;
}
/** Removes the offset and rounds both ends to exactly zero. */
export function edges(x, sr, inn = 0.0004, out = 0.02) {
  const a = Math.max(2, Math.round(inn * sr)), b = Math.min(x.length >> 1, Math.round(out * sr)), n = x.length;
  for (let i = 0; i < a; i++) x[i] *= 0.5 - 0.5 * Math.cos(Math.PI * i / a);
  for (let i = 0; i < b; i++) x[n - 1 - i] *= 0.5 - 0.5 * Math.cos(Math.PI * i / b);
  return x;
}

/** K-weighted loudness (BS.1770, ungated). Returns {max, mean} in LUFS over 400 ms windows. */
export function loudness(chs, sr) {
  const hop = Math.round(sr * 0.1), n = chs[0].length, m = Math.ceil(n / hop), p = new Float64Array(m);
  for (const c of chs) {
    const k = biquad(biquad(Float32Array.from(c), sr, 'hs', 1682, 0.7072, 4), sr, 'hp', 38, 0.5);
    for (let i = 0; i < n; i++) p[(i / hop) | 0] += k[i] * k[i];
  }
  let max = 0, sum = 0;
  for (let i = 0; i < m; i++) { sum += p[i]; const w = (p[i] + (p[i - 1] || 0) + (p[i - 2] || 0) + (p[i - 3] || 0)) / (hop * 4); if (w > max) max = w; }
  const L = (v) => (v > 1e-12 ? -0.691 + 10 * Math.log10(v) : -120);
  return { max: L(max), mean: L(sum / n) };
}
/** Brings a sound to the bank's reference level, so that play levels can be written in LUFS. */
export const REF = -20;
export function level(chs, sr) { const g = dB(REF - loudness(chs, sr).max); for (const c of chs) scale(c, g); return chs; }
