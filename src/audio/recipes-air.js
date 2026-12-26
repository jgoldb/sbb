// Air and place: wind noise, water, insects, held thunder, and the rare things you hear a long way off.
import { rng, buf, noise, biquad, env, drift, loopify, add, mode, resonate, edges, decay, sweepBand, TAU } from './dsp.js';
const SR = 24000;

/** Pink-ish noise, the raw stuff of the wind filters. */
function air() {
  const r = rng(2000), n = Math.round(13.5 * SR), x = new Float32Array(n); let a = 0, b = 0, c = 0;
  for (let i = 0; i < n; i++) { const w = r() * 2 - 1; a = .99765 * a + w * .099; b = .963 * b + w * .2965; c = .57 * c + w * 1.0526; x[i] = a + b + c + w * .1848; }
  return { sr: SR, ch: [loopify(biquad(x, SR, 'hp', 40), SR, .5)] };
}
/** Flat water touching stone: slow soft swells with a few bubbles in each. */
function lap() {
  const SR = 16000; // nothing here above 3 kHz
  const r = rng(2100), xf = 1, n = Math.round((22 + xf) * SR), ch = [];
  const L = new Float32Array(n), R = new Float32Array(n);
  for (let t = .3; t < 21.5; t += .9 + r() * 2.3) {
    const d = .8 + r() * .7, w = noise(Math.round(d * SR), r), f = 340 + r() * 300, g = .35 + r() * .65, p = .2 + r() * .6, at = Math.round(t * SR);
    sweepBand(w, SR, (u) => f * (1 + .7 * Math.sin(Math.PI * u)), 1); env(w, SR, [[0, 0], [d * .35, g], [d, 0]]);
    const slop = drift(w.length, SR, 8, r); for (let i = 0; i < w.length; i++) w[i] *= .15 + .85 * slop[i] * slop[i]; // broken up, or it sounds like breathing
    add(L, w, (1 - p) * .55, at); add(R, w, p * .55, at);
    for (let k = 0, m = 5 + (r() * 14 | 0); k < m; k++) { // bubbles: short tones that rise as the bubble nears the surface
      const b = buf(.02 + r() * .06, SR), f0 = 380 + 1100 * r() * r(), l = .12 + .55 * r() * r(), rise = .15 + r() * .5; let ph = 0;
      for (let i = 0; i < b.length; i++) { const u = i / b.length; ph += TAU * f0 * (1 + rise * u) / SR; b[i] = Math.sin(ph) * Math.sin(Math.PI * Math.min(1, u * 5) / 2) * Math.exp(-u * 4) * (1 - u); }
      const o = at + Math.round((d * (.2 + r() * .7)) * SR), q = p + (r() - .5) * .2; add(L, b, g * l * (1 - q), o); add(R, b, g * l * q, o);
    }
  }
  for (const x of [L, R]) { add(x, biquad(biquad(noise(n, r), SR, 'lp', 320, .6), SR, 'hp', 70), .1); ch.push(loopify(biquad(x, SR, 'lp', 2600, .6), SR, xf)); }
  return { sr: SR, ch };
}
/** Dry ground at dusk: two or three thin crickets a long way apart, over almost nothing. */
function insects() {
  const r = rng(2200), xf = 1, n = Math.round((19 + xf) * SR), L = new Float32Array(n), R = new Float32Array(n);
  for (const [f, rate, pulses, p, g] of [[4350, 1.55, 4, .25, .5], [4720, 1.18, 3, .8, .34], [5150, 13, 1, .5, .12]]) {
    const swell = drift(n, SR, .25, r);
    for (let t = r(); t < 19.8; t += 1 / rate * (.92 + r() * .16)) for (let k = 0; k < pulses; k++) {
      const at = Math.round((t + k * .021) * SR), m = Math.round(.015 * SR), a = g * (.2 + .8 * swell[Math.min(n - 1, at)]) * (.7 + .3 * k / pulses);
      for (let i = 0; i < m && at + i < n; i++) { const v = a * Math.sin(TAU * f * i / SR) * Math.sin(Math.PI * i / m) ** 2; L[at + i] += v * (1 - p); R[at + i] += v * p; }
    }
  }
  for (const x of [L, R]) add(x, biquad(biquad(noise(n, r), SR, 'bp', 480, .3), SR, 'lp', 1500), .035);
  return { sr: SR, ch: [loopify(L, SR, xf), loopify(R, SR, xf)] };
}
/** A storm that stopped: thunder that never finishes. Enough low-mid for small speakers. */
function rumble() {
  const r = rng(2300), xf = 1.5, sr = 12000, n = Math.round((29 + xf) * sr), ch = [];
  const slow = drift(n, sr, .22, r);
  for (let c = 0; c < 2; c++) {
    const lo = biquad(biquad(biquad(noise(n, r), sr, 'lp', 95, .8), sr, 'lp', 120, .7), sr, 'hp', 32), mid = biquad(biquad(noise(n, r), sr, 'bp', 210, .7), sr, 'lp', 420), roll = drift(n, sr, 2.2, r);
    const x = new Float32Array(n); for (let i = 0; i < n; i++) x[i] = lo[i] * 3 * (.45 + .55 * slow[i]) + mid[i] * .3 * (.25 + .75 * slow[i] * roll[i]);
    ch.push(loopify(x, sr, xf));
  }
  return { sr, ch };
}
/** Greylag geese on foot, talking. A reed-like source through a long throat. */
function geese(i) {
  const r = rng(2400 + i), x = buf(2.6, SR), N = 1 + i;
  for (let g = 0; g < N; g++) {
    let t = .03 + g * .55 + r() * .2; const base = 330 + r() * 90, notes = 2 + (r() * 2 | 0), a0 = .6 + r() * .4;
    for (let k = 0; k < notes; k++) {
      const d = k ? .13 + r() * .05 : .22 + r() * .08, m = Math.round(d * SR), at = Math.round(t * SR), s = new Float32Array(m); let ph = 0;
      for (let j = 0; j < m; j++) { // the voice cracks upward and drops back, as geese do
        const u = j / m, f = base * (u < .18 ? .78 : u > .75 ? .86 : 1.12) * (1 + .012 * Math.sin(u * 60)); ph += f / SR; const c = ph % 1;
        s[j] = (c < .3 ? Math.sin(Math.PI * c / .3) : -.35) * Math.sin(Math.PI * Math.pow(u, .6)) + (r() - .5) * .12;
      }
      const v = new Float32Array(m); resonate(s, SR, [[640, .5, .012], [1120, 1, .012], [1780, .6, .01], [2700, .25, .008]], v); edges(v, SR, .008, .03);
      add(x, v, a0 * (k ? .7 : 1), at); t += d + .05 + r() * .04;
    }
  }
  return { sr: SR, ch: [edges(biquad(biquad(x, SR, 'lp', 1500, .6), SR, 'hp', 200), SR, .003, .2)] };
}
/** Rock cooling: one or two dry ticks. */
function rock(i) {
  const r = rng(2500 + i), x = buf(.6, SR);
  for (let k = 0, t = .003; k < 1 + i; k++, t += .06 + r() * .16) for (const [f, a, T] of [[690, .7, .03], [1240, 1, .025], [2130, .6, .018], [3600, .25, .012]]) mode(x, SR, f * (.85 + r() * .3), a * (1 - k * .3), T, Math.round(t * SR));
  return { sr: SR, ch: [edges(x, SR, .0008, .05)] };
}
/** Ice under strain. Bending waves in a plate spread out, so the crack arrives high first and slides down. */
function ice(i) {
  const r = rng(2600 + i), x = buf(2.8, SR);
  for (let k = 0; k < 2 + i; k++) {
    const at = Math.round((.02 + k * (.35 + r() * .5)) * SR), m = Math.round((.5 + r() * .5) * SR), hi = 1500 + r() * 1100, lo = 140 + r() * 90, a = 1 - k * .25; let ph = 0;
    for (let j = 0; j < m && at + j < x.length; j++) { const t = j / SR, f = lo + (hi - lo) / (1 + t * 34); ph += TAU * f / SR; x[at + j] += a * Math.sin(ph) * Math.exp(-t * 7) * Math.min(1, j / 60) * (1 - j / m); }
  }
  const g = biquad(noise(x.length, r), SR, 'bp', 170, 5), d = drift(x.length, SR, 9, r); for (let j = 0; j < x.length; j++) x[j] += g[j] * d[j] * d[j] * .9 * Math.sin(Math.PI * j / x.length);
  return { sr: SR, ch: [edges(x, SR, .004, .4)] };
}
export const AIR = { air, lap, insects, rumble, 'geese.0': () => geese(0), 'geese.1': () => geese(1), 'geese.2': () => geese(2), 'rock.0': () => rock(0), 'rock.1': () => rock(1), 'rock.2': () => rock(2), 'ice.0': () => ice(0), 'ice.1': () => ice(1), 'ice.2': () => ice(2) };
