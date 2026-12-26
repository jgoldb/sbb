// The page side of tools/film/score.mjs: everything in the film's sound that is not music, rendered faster than it plays.
// The voices and the rolling float come out of the game's own engine; the rest is played here, from the game's recipes and from those below.
//   render(job) -> renders each stem of the job and posts it to score.mjs as interleaved 32-bit floats
import { createBank } from '/src/audio/bank.js';
import { createEngine } from '/src/audio/engine.js';
import { createVoices } from '/src/audio/voices.js';
import { makeRoom } from '/src/audio/room.js';
import { TAU, buf, rng, noise, add, biquad, sweepBand, env, decay, mode, resonate, drift, edges, level, clamp, loopify } from '/src/audio/dsp.js';

const RATE = 48000, SR = 48000, lerp = (a, b, k) => a + (b - a) * k, ss = (a, b, x) => { const k = clamp((x - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };
const mono = (x, inn = .001, out = .05) => ({ sr: SR, ch: [edges(x, SR, inn, out)] });
const knock = (x, r, list, g = 1, at = 0) => { for (const [f, a, t] of list) mode(x, SR, f * (.98 + r() * .04), g * a * (.8 + r() * .4), t, at); };
function pink(n, r) { const x = new Float32Array(n); let a = 0, b = 0, c = 0; for (let i = 0; i < n; i++) { const w = r() * 2 - 1; a = .99765 * a + w * .099; b = .963 * b + w * .2965; c = .57 * c + w * 1.0526; x[i] = (a + b + c + w * .1848) * .3; } return x; }

// ---- On foot -----------------------------------------------------------------------------------------------------
/** A boot on wet shingle: heel, roll, toe. Stones click against each other and settle a moment later. */
function shingle(i) {
  const r = rng(3000 + i), x = buf(.75, SR), at = (t) => Math.round(t * SR);
  for (const [t0, w, m, g] of [[.004, .07, 26, 1], [.13 + r() * .03, .12, 34, .75], [.3, .3, 9, .22]]) for (let k = 0; k < m; k++) {
    const t = t0 + w * r() ** 1.4, f = 700 + 2600 * r() ** 1.6, a = g * (.12 + .6 * r() ** 3); for (const [q, b] of [[1, 1], [1.62 + r() * .2, .5], [2.7, .2]]) mode(x, SR, f * q, a * b, .012 + .03 * r(), at(t));
  }
  const n = noise(x.length, r), d = drift(x.length, SR, 70, r); biquad(n, SR, 'bp', 1500, .5); for (let j = 0; j < n.length; j++) n[j] *= d[j] * d[j]; env(n, SR, [[0, 0], [.02, 1], [.09, .3], [.15, .8], [.28, .15], [.75, 0]]); add(x, n, 1.3);
  const th = decay(biquad(noise(at(.2), r), SR, 'lp', 170), SR, .09, .004); add(x, th, 2.6); return mono(x, .002, .1);
}
/** A boot on a stone floor indoors. */
function floorStep(i) { const r = rng(3050 + i), x = buf(.4, SR); knock(x, r, [[88, 1.2, .08], [152, .8, .07], [310, .4, .04], [720, .15, .02]]); const s = env(biquad(noise(x.length, r), SR, 'bp', 1200, .6), SR, [[0, 0], [.01, .5], [.05, .1], [.12, .25], [.2, 0]]); add(x, s, .8); return mono(x, .002, .08); }
/** Webbed feet on wet ground: a soft flat slap and a little suction. */
function web(i) { const r = rng(3100 + i), x = buf(.22, SR); add(x, decay(biquad(noise(x.length, r), SR, 'bp', 520 + r() * 260, .8), SR, .06, .002), 2); add(x, decay(biquad(noise(x.length, r), SR, 'bp', 2300, .7), SR, .03, .001), .5); const s = sweepBand(noise(Math.round(.07 * SR), r), SR, (u) => 700 + 1300 * u, 4); env(s, SR, [[0, 0], [.03, 1], [.07, 0]]); add(x, s, .5, Math.round(.09 * SR)); knock(x, r, [[130, .5, .04]]); return mono(x, .0015, .04); }

// ---- Oda's things ------------------------------------------------------------------------------------------------
/** The wire handle of a lantern, swung once: a dry little squeak and a clink. */
function lantern(i) {
  const r = rng(3150 + i), x = buf(.5, SR), n = Math.round(.16 * SR), f0 = 1150 + r() * 250; let ph = 0;
  for (let j = 0; j < n; j++) { const u = j / n, f = f0 * (1 + .22 * Math.sin(Math.PI * u) + .02 * Math.sin(u * 90)); ph += f / SR; x[j] += .3 * Math.sin(Math.PI * u) ** 2 * (2 * (ph % 1) - 1) * (.6 + .4 * Math.sin(TAU * 60 * j / SR)); }
  biquad(x, SR, 'bp', f0 * 1.6, .8); knock(x, r, [[1830, .1, .12], [2960, .07, .1], [4410, .04, .07]], 1, Math.round((.15 + r() * .04) * SR)); return mono(x, .004, .1);
}
function snap(i) { const r = rng(3200 + i), x = buf(.3, SR); for (const [t, g] of [[.003, .5], [.019, 1], [.034, .3]]) { knock(x, r, [[940, .8, .025], [1720, 1, .02], [2900, .6, .014], [4700, .3, .008]], g, Math.round(t * SR)); add(x, decay(biquad(noise(Math.round(.04 * SR), r), SR, 'hp', 1800), SR, .012, .0004), g * .8, Math.round(t * SR)); } return mono(x, .0006, .05); }
/** Waxed thread drawn through and pulled tight. */
function thread(i) { const r = rng(3220 + i), n = Math.round((.42 + r() * .15) * SR), x = sweepBand(noise(n, r), SR, (u) => 1900 + 1700 * u * u, 2.2); const g = drift(n, SR, 90, r); for (let j = 0; j < n; j++) { const u = j / n; x[j] *= Math.sin(Math.PI * u ** .8) * (.45 + .55 * g[j]) * (.7 + .3 * Math.sin(TAU * 74 * j / SR * (1 + u))); } return mono(x, .01, .05); }
function cloth(i) { const r = rng(3240 + i), n = Math.round(.7 * SR), x = biquad(biquad(noise(n, r), SR, 'bp', 750, .5), SR, 'lp', 2600), g = drift(n, SR, 14, r); for (let j = 0; j < n; j++) x[j] *= g[j] ** 2 * Math.sin(Math.PI * j / n); return mono(x, .02, .15); }
/** The furnace: air going in and coming out again as flame. A loop. */
function furnace() {
  const r = rng(3300), xf = 1, n = Math.round((11 + xf) * SR), ch = [];
  for (let c = 0; c < 2; c++) { const lo = biquad(biquad(noise(n, r), SR, 'lp', 210), SR, 'hp', 60), mid = biquad(noise(n, r), SR, 'bp', 460, .7), hi = biquad(noise(n, r), SR, 'bp', 1300, .6), a = drift(n, SR, 9, r), b = drift(n, SR, 1.1, r), x = new Float32Array(n); for (let i = 0; i < n; i++) { const f = .45 + .35 * a[i] + .35 * b[i]; x[i] = lo[i] * 2.4 * f + mid[i] * .75 * f * f + hi[i] * .12 * f * f; } ch.push(loopify(x, SR, xf)); }
  return { sr: SR, ch };
}
/** One long breath down a blowpipe, with the pipe ringing round it. */
function breath() {
  const r = rng(3320), n = Math.round(2.7 * SR), a = sweepBand(noise(n, r), SR, (u) => 640 + 260 * Math.sin(Math.PI * u), 1.2), b = biquad(noise(n, r), SR, 'bp', 1900, .7), x = new Float32Array(n);
  for (let i = 0; i < n; i++) x[i] = a[i] + b[i] * .22; env(x, SR, [[0, 0], [.35, .85], [1.3, 1], [2, .55], [2.7, 0]]);
  const y = Float32Array.from(x); for (const [f, g] of [[218, .9], [437, .8], [655, .55], [874, .3]]) { const z = Float32Array.from(x); biquad(z, SR, 'bp', f, 16); add(y, z, g * 1.6); } return mono(y, .02, .3);
}
function inhale() { const r = rng(3330), n = Math.round(.75 * SR), x = sweepBand(noise(n, r), SR, (u) => 1100 + 900 * u, 1); env(x, SR, [[0, 0], [.4, .8], [.62, 1], [.75, 0]]); return mono(x, .02, .06); }
/** Glass that cools: a tick so small and so high that it might be imagined. */
function tink(i) { const r = rng(3340 + i), x = buf(.35, SR); knock(x, r, [[2650 + r() * 500, 1, .09], [4300 + r() * 700, .7, .07], [6900 + r() * 600, .35, .04]], 1, 20); add(x, decay(biquad(noise(200, r), SR, 'hp', 3000), SR, .003, .0002), .5); return mono(x, .0004, .06); }
/** Struck glass, pitched by rate; baked at A5. Fuller than the feather's glint. */
function chime() { const x = buf(3.2, SR); for (const [k, a, t] of [[1, 1, 3], [1.002, .5, 3.1], [2.02, .10, 1.4], [2.756, .24, .9], [5.404, .09, .35]]) mode(x, SR, 880 * k, a, t); return mono(x, .004, .5); }
/** The little brass hatch of the float: hinge, latch, and the hollow glass behind it. */
function hatch() {
  const r = rng(3360), x = buf(.8, SR), n = Math.round(.2 * SR); let ph = 0; for (let j = 0; j < n; j++) { const u = j / n; ph += (900 + 260 * u) / SR; x[j] = .05 * Math.sin(Math.PI * u) * (2 * (ph % 1) - 1) * (.5 + .5 * Math.sin(TAU * 38 * j / SR)); }
  const at = Math.round(.24 * SR); knock(x, r, [[1480, .5, .1], [2310, .4, .08], [3870, .22, .05], [690, .4, .07]], 1, at); knock(x, r, [[1610, .25, .06], [2700, .2, .05]], 1, at + Math.round(.045 * SR)); knock(x, r, [[371, .5, .22], [563, .4, .18], [842, .25, .14]], .6, at); return mono(x, .004, .1);
}

// ---- The calm ----------------------------------------------------------------------------------------------------
/** A drop falling into still water: a click, then the bubble under it. */
function drop(i) { const r = rng(3400 + i), x = buf(.4, SR), f0 = 620 + r() * 520, n = Math.round(.13 * SR); let ph = 0; for (let j = 0; j < n; j++) { const u = j / n; ph += TAU * f0 * (1 + .75 * u * u) / SR; x[j + 900] += Math.sin(ph) * Math.exp(-u * 5) * Math.min(1, j / 90) * (1 - u); } knock(x, r, [[f0 * 3.1, .12, .02]], 1, 60); return mono(x, .001, .1); }
/** Crockery, hit by crockery. */
function cup(i) { const r = rng(3440 + i), x = buf(.7, SR), k = .92 + r() * .16; knock(x, r, [[1240 * k, .8, .14], [2130 * k, 1, .2], [3480 * k, .6, .14], [5230 * k, .3, .08]], 1, 40); add(x, decay(biquad(noise(400, r), SR, 'bp', 3000, .7), SR, .006, .0004), .5); return mono(x, .0006, .1); }
/** A cup that begins to slide along a shelf: rubbing, then a chatter that hurries. */
function slide() {
  const r = rng(3460), n = Math.round(2.4 * SR), x = biquad(biquad(noise(n, r), SR, 'bp', 1050, .8), SR, 'lp', 3000), g = drift(n, SR, 26, r); for (let j = 0; j < n; j++) { const u = j / n; x[j] *= .5 * g[j] * Math.sin(Math.PI * u ** 1.2); }
  for (let t = .5, dt = .24; t < 2.1; t += dt, dt = Math.max(.055, dt * .86)) knock(x, r, [[1310, .4, .05], [2240, .45, .07], [3610, .25, .05]], .25 + .5 * r() * (t / 2.1), Math.round(t * SR)); return mono(x, .01, .2);
}
/** A floor taking a new weight: long, low, slow to begin. */
function groan(i) {
  const r = rng(3480 + i), T = 3.4, x = buf(T, SR), exc = new Float32Array(x.length), rate = drift(x.length, SR, 2.2, r); let t = .05;
  while (t < T - .3) { const u = t / T, at = Math.round(t * SR), a = Math.sin(Math.PI * u ** .8) * (.4 + .6 * r()); for (let j = 0; j < 60; j++) exc[at + j] += a * Math.sin(Math.PI * (j + .5) / 60); t += 1 / (11 + 34 * rate[at] * (.4 + u)) * (.9 + r() * .2); }
  resonate(exc, SR, [[96, 1, .06], [148, 1.2, .06], [231, 1.1, .05], [366, .9, .045], [590, .55, .035], [980, .3, .025], [1560, .14, .016]], x); return mono(biquad(x, SR, 'hp', 70), .02, .3);
}
function dust(i) { const r = rng(3500 + i), n = Math.round(2.6 * SR), x = new Float32Array(n); for (let k = 0; k < 420; k++) { const t = r() ** 1.5 * 2.3, at = Math.round(t * SR), w = 10 + (r() * 26 | 0), a = (.15 + r() ** 3) * (1 - t / 2.6) * (r() < .5 ? -1 : 1); for (let j = 0; j < w && at + j < n; j++) x[at + j] += a * Math.sin(Math.PI * (j + .5) / w); } biquad(x, SR, 'bp', 2400, .5); return mono(biquad(x, SR, 'lp', 5200), .005, .4); }
/** The standing storm, a long way off: no hiss, no rumble one could point at, only the ears closing. A loop. */
function pressure() {
  const r = rng(3520), xf = 2, n = Math.round((14 + xf) * SR), ch = []; const slow = drift(n, SR, .35, r);
  for (let c = 0; c < 2; c++) { const a = biquad(biquad(noise(n, r), SR, 'lp', 74), SR, 'hp', 36), b = biquad(biquad(noise(n, r), SR, 'bp', 146.8, 5), SR, 'lp', 300), d = biquad(noise(n, r), SR, 'bp', 220, 6), x = new Float32Array(n); for (let i = 0; i < n; i++) x[i] = a[i] * 3 * (.6 + .4 * slow[i]) + b[i] * 1.1 * (.35 + .65 * slow[i]) + d[i] * .5 * slow[i]; ch.push(loopify(x, SR, xf)); }
  return { sr: SR, ch };
}

/** Something heavy landing in something soft. */
function quilt() { const r = rng(3540), x = buf(.4, SR); let ph = 0; for (let j = 0; j < x.length; j++) { const t = j / SR; ph += TAU * (62 + 60 * Math.exp(-t * 26)) / SR; x[j] = Math.sin(ph) * Math.exp(-t * 15); } add(x, decay(biquad(noise(x.length, r), SR, 'bp', 420, .6), SR, .11, .006), 1.6); return mono(x, .003, .08); }
/** A six-sided pencil finding its way down a shelf, 0.84 s. */
function pencil() { const r = rng(3550), x = buf(.95, SR); for (let k = 1; k < 34; k++) { const t = Math.sqrt(2 * k * .0147 / 1.38); if (t > .84) break; knock(x, r, [[1150, .5, .018], [2080, .8, .014], [3300, .5, .01]], .35 + .65 * t, Math.round(t * SR)); } add(x, env(biquad(noise(x.length, r), SR, 'bp', 1900, .8), SR, [[0, 0], [.8, .3], [.86, 0], [.95, 0]]), .35); return mono(x, .001, .05); }
/** A wooden reel of thread: over on its side, one bounce, and away across the table. */
function reel() { const r = rng(3555), n = Math.round(2.4 * SR), x = new Float32Array(n), exc = new Float32Array(n), W = [[318, 1, .06], [560, 1, .05], [905, .7, .035], [1480, .4, .02], [2300, .2, .012]]; knock(x, r, W, 1.6, 60); knock(x, r, W, .7, Math.round(.11 * SR)); for (let k = 0; k < 260; k++) { const t = .12 + 2.1 * k / 260 + .006 * r(), at = Math.round(t * SR), a = (.05 + .12 * r() ** 2) * (1 - t / 2.4) * (.7 + .3 * Math.sin(TAU * 3.4 * t)); for (let j = 0; j < 30; j++) exc[at + j] += a * Math.sin(Math.PI * (j + .5) / 30) * (k & 1 ? 1 : -1); } resonate(exc, SR, W, x, .9); return mono(x, .001, .4); }
function tapWood() { const r = rng(3556), x = buf(.2, SR); knock(x, r, [[760, .8, .03], [1310, .8, .025], [2400, .4, .015]], 1, 20); return mono(x, .0008, .05); }
/** Air that has just remembered. A loop. */
function stir() { const r = rng(3570), xf = 1, n = Math.round((7 + xf) * SR), ch = []; for (let c = 0; c < 2; c++) { const a = sweepBand(pink(n, r), SR, (u) => 420 * 2 ** (.5 * Math.sin(TAU * u * 2 + c)), 1.6), b = biquad(pink(n, r), SR, 'bp', 1100, .7), x = new Float32Array(n); for (let i = 0; i < n; i++) x[i] = a[i] + .3 * b[i]; ch.push(loopify(x, SR, xf)); } return { sr: SR, ch }; }
/** An empty pail that turns over on its side and goes. */
function pail() {
  const r = rng(3560), T = 2.9, n = Math.round(T * SR), x = new Float32Array(n), exc = new Float32Array(n), g = drift(n, SR, 11, r); for (let k = 0; k < 420; k++) { const t = T * r() ** .7, at = Math.min(n - 60, Math.round(t * SR)), w = 14 + (r() * 30 | 0), a = (.1 + r() ** 3) * (t / T) ** .8 * g[at]; for (let j = 0; j < w; j++) exc[at + j] += a * Math.sin(Math.PI * (j + .5) / w) * (k & 1 ? 1 : -1); }
  resonate(exc, SR, [[236, 1, .22], [418, .9, .3], [771, .7, .28], [1190, .5, .2], [1835, .3, .14], [2770, .15, .1]], x); return mono(env(x, SR, [[0, .2], [.6, .5], [2.2, 1], [T, .5]]), .01, .4);
}
// ---- The gale ----------------------------------------------------------------------------------------------------
/** Thunder close by: the tearing first, then what the cloud makes of it. */
function thunder(i) {
  const r = rng(3600 + i), n = Math.round(5 * SR), out = [];
  const taps = Array.from({ length: 16 }, () => [r() ** 1.6 * 2.6, .25 + r() * .75]).concat([[0, 1.3], [.05, 1], [.11, .8]]);
  for (let c = 0; c < 2; c++) { const x = new Float32Array(n); for (const [t, g] of taps) { const w = noise(Math.round(.9 * SR), r); biquad(w, SR, 'lp', 2800 * Math.exp(-t * 1.5) + 130); decay(w, SR, .22 + t * .28, .003 + t * .03); add(x, w, g * (1 + t * .5) * 1.4, Math.round((t + c * .004) * SR)); } add(x, env(biquad(noise(n, r), SR, 'lp', 130), SR, [[0, 0], [.2, 1], [2, .7], [5, 0]]), 1.6); for (let j = 0; j < n; j++) x[j] = Math.tanh(x[j] * .8); out.push(edges(x, SR, .001, 1.2)); }
  return { sr: SR, ch: out };
}
/** Planks leaving: nails first, then the board, then the next one. */
function rip() {
  const r = rng(3640), n = Math.round(3.4 * SR), L = new Float32Array(n), R = new Float32Array(n), WOOD = [[164, 1, .05], [287, 1, .05], [463, .9, .045], [760, .7, .03], [1240, .5, .022], [2050, .3, .014]];
  for (const [t, g, p] of [[.0, 1, .4], [.34, .55, .7], [.62, 1.1, .3], [1.12, .5, .75], [1.5, .85, .55], [2.15, .45, .2]]) {
    const at = Math.round(t * SR), m = Math.round(.42 * SR), x = new Float32Array(m), exc = new Float32Array(m); let u = 0; while (u < .3) { const j0 = Math.round(u * SR), a = (.3 + r()) * (u / .3) ** .7; for (let j = 0; j < 26 && j0 + j < m; j++) exc[j0 + j] += a * Math.sin(Math.PI * (j + .5) / 26); u += (.02 * (1 - u / .36) + .0025) * (.6 + r() * .8); }
    resonate(exc, SR, WOOD, x, 1); let ph = 0; const f0 = 1500 + r() * 900; for (let j = 0; j < .26 * SR; j++) { const v = j / (.26 * SR); ph += f0 * (1 + .5 * v + .03 * Math.sin(v * 70)) / SR; x[j] += .22 * Math.sin(Math.PI * v) * (2 * (ph % 1) - 1); } // the nail
    const c = Math.round(.3 * SR); knock(x, r, WOOD, 1.5, c); add(x, decay(biquad(noise(Math.round(.1 * SR), r), SR, 'bp', 1500, .4), SR, .05, .0008), 2.6, c); edges(x, SR, .003, .05); add(L, x, g * (1 - p), at); add(R, x, g * p, at);
  }
  for (const x of [L, R]) { biquad(x, SR, 'lp', 6000); for (let j = 0; j < n; j++) x[j] = Math.tanh(x[j] * .7); edges(x, SR, .002, .3); } return { sr: SR, ch: [L, R] };
}
/** A sea that breaks against something: the blow, the sheet going up, the rain of it coming down. */
function splash(i) {
  const r = rng(3650 + i), n = Math.round(2.6 * SR), out = []; for (let c = 0; c < 2; c++) { const x = sweepBand(noise(n, r), SR, (u) => 420 + 2300 * Math.sin(Math.PI * Math.min(1, u * 1.6)) * (1 - .5 * u), .6), g = drift(n, SR, 16, r); for (let j = 0; j < n; j++) x[j] *= .55 + .45 * g[j]; env(x, SR, [[0, 0], [.09 + .05 * r(), 1], [.5, .6], [1.2, .28], [2.6, 0]]); add(x, env(biquad(noise(n, r), SR, 'lp', 160), SR, [[0, 0], [.05, 1], [.5, .1], [2.6, 0]]), 1.6); out.push(edges(x, SR, .01, .4)); } return { sr: SR, ch: out };
}
/** Slates off a roof, by the dozen, turning in the air and hitting each other. */
function slates() {
  const r = rng(3660), n = Math.round(4 * SR), L = new Float32Array(n), R = new Float32Array(n);
  for (let k = 0; k < 95; k++) { const t = .02 + 3.5 * r() ** .9, at = Math.round(t * SR), p = r(), a = (.12 + .9 * r() ** 2.5) * Math.sin(Math.PI * clamp(t / 3.7, .08, 1)) ** .6, f = 720 + 1500 * r(), T = .03 + .06 * r(); for (const [q, g] of [[1, 1], [1.58, .8], [2.44, .5], [3.6, .25]]) { mode(L, SR, f * q, a * g * (1 - p), T, at); mode(R, SR, f * q, a * g * p, T, at); } }
  for (const x of [L, R]) edges(x, SR, .002, .4); return { sr: SR, ch: [L, R] };
}
/** The whole gale in one piece, T seconds, with the cuts of the picture in it. force(t): how close and how bad, 0..1. rope(t), chop(t): the same for the ropes and for the air round a thrown bird. */
function gale(T, { force, swell, rope, chop, rain }) {
  const n = Math.round(T * SR), ch = [], g0 = rng(3700), gA = drift(n, SR, .42, g0), gB = drift(n, SR, 1.3, g0), gC = drift(n, SR, .8, g0), surge = drift(n, SR, .3, g0), own = [1.7, .9, 2.6].map((q) => drift(n, SR, q, g0)), at = (d, u) => d[Math.min(n - 1, u * n | 0)];
  const G = (i) => { const t = i / SR; return clamp(Math.max(-.12 + .8 * gA[i] + .5 * gB[i], swell(t) * (.85 + .3 * gB[i])), .04, 1) * lerp(.65, 1.1, force(t)); }; const gust = new Float32Array(n); for (let i = 0; i < n; i++) gust[i] = G(i);
  for (let c = 0; c < 2; c++) {
    const r = rng(3710 + c), src = () => pink(n, r), x = new Float32Array(n);
    const roar = biquad(biquad(src(), SR, 'lp', 230), SR, 'hp', 45), body = sweepBand(src(), SR, (u) => 300 * 2 ** (1.5 * at(gust, u)), .8), howl = sweepBand(src(), SR, (u) => 380 * 2 ** (.95 * at(gC, u) + .3 * at(gust, u) + c * .01), 11), moan = sweepBand(src(), SR, (u) => 205 * 2 ** (.7 * at(gA, u)), 7), hiss = biquad(biquad(src(), SR, 'hp', 1900), SR, 'lp', 8500), sea = biquad(src(), SR, 'lp', 620), seaHi = biquad(src(), SR, 'bp', 2100, .5);
    const line = [0, 1, 2].map((k) => sweepBand(src(), SR, (u) => [620, 860, 1310][k] * 2 ** ([.7, .35, .5][k] * at(gust, u) + .22 * at(own[k], u) - .1), [30, 38, 26][k])), drops = new Float32Array(n);
    for (let k = 0, m = 900 * T; k < m; k++) { const i0 = r() * (n - 90) | 0, a = r() ** 4 * (r() < .5 ? -1 : 1), w = 8 + r() * 24 | 0; for (let j = 0; j < w; j++) drops[i0 + j] += a * Math.sin(Math.PI * (j + .5) / w); } biquad(drops, SR, 'bp', 2900, .5);
    for (let i = 0; i < n; i++) {
      const t = i / SR, g = gust[i], f = force(t), s = surge[i] ** 2, ch0 = chop(t), beat = 1 - ch0 * .55 * (.5 + .5 * Math.sin(TAU * 7.3 * t + 1.3 * Math.sin(t * 5))) * (.6 + .4 * gB[i]), rp = rope(t) * Math.min(1, g * 1.15) ** 2.4;
      x[i] = (roar[i] * 1.5 * (.5 + .7 * g) + body[i] * 1.7 * (.3 + g) * f ** .4 + howl[i] * 11 * g ** 2.2 + moan[i] * 5 * g + hiss[i] * .55 * g ** 1.6 * (.4 + f) + (sea[i] * 1.1 + seaHi[i] * .3 * s) * s * (1.1 - f * .6)) * beat + drops[i] * 1.1 * rain(t) + (line[0][i] * 34 + line[1][i] * 30 + line[2][i] * 20) * rp;
      x[i] *= lerp(.55, 1.15, f);
    }
    ch.push(x);
  }
  return { sr: SR, ch };
}

const many = (name, k, f) => Object.fromEntries(Array.from({ length: k }, (_, i) => [`${name}.${i}`, () => f(i)]));
const OWN = { ...many('shingle', 6, shingle), ...many('floor', 4, floorStep), ...many('web', 8, web), ...many('lantern', 3, lantern), ...many('snap', 2, snap), ...many('thread', 3, thread), ...many('cloth', 3, cloth), furnace, breath, inhale, ...many('tink', 6, tink), chime, hatch, ...many('drop', 6, drop), ...many('cup', 4, cup), slide, ...many('groan', 2, groan), ...many('dust', 2, dust), pressure, ...many('thunder', 2, thunder), rip, 'rip.b': rip, ...many('splash', 3, splash), slates, quilt, pencil, 'pencil.tap': tapWood, reel, stir, pail };

const toBuffer = ({ sr, ch }) => { const b = new AudioBuffer({ length: ch[0].length, numberOfChannels: ch.length, sampleRate: sr }); ch.forEach((c, i) => b.copyToChannel(c, i)); return b; };
/** The game's bank, with the film's own sounds beside it. mute(name): hand out silence instead (an engine that starts a place's bed by itself). */
function filmBank(real, mute = () => false) {
  const own = new Map(), nothing = new AudioBuffer({ length: 480, numberOfChannels: 1, sampleRate: RATE });
  const get = (n) => { if (mute(n)) return nothing; if (!OWN[n]) return real.get(n); if (!own.has(n)) { const s = OWN[n](); level(s.ch, s.sr); own.set(n, toBuffer(s)); } return own.get(n); };
  return { ...real, get, has: () => true, queue: () => Promise.resolve() };
}
/** Calls step(t) about 200 times a second of an offline render, so that whatever lives by the clock is on time to 5 ms. */
async function run(ctx, seconds, step, rate = 200) { const next = (t) => { step(t); const u = Math.round((t + 1 / rate) * RATE / 128) * 128 / RATE; if (u < seconds - .01) ctx.suspend(u).then(() => { next(ctx.currentTime); ctx.resume(); }); }; next(0); const b = await ctx.startRendering(); return [b.getChannelData(0), b.getChannelData(1)]; }
const noScore = { get: () => null, load: async () => null, hold: async () => {}, bytes: () => 0 };
/** The oval of the first small room: Oda's kitchen, stone and wood, twelve square metres. */
function kitchen(ctx) { const r = rng(3900), n = Math.round(.8 * RATE), b = new AudioBuffer({ length: n, numberOfChannels: 2, sampleRate: RATE }); for (let c = 0; c < 2; c++) { const x = biquad(biquad(noise(n, r), RATE, 'lp', 3400), RATE, 'hp', 160); decay(x, RATE, .62, .004); for (const [t, g] of [[.007, 5], [.013, 4], [.021, 3]]) { const at = Math.round((t + c * .0021) * RATE); x[at] += g; } b.copyToChannel(edges(x, RATE, .0005, .2), c); } return b; }

const STEMS = {
  /** Every note of every shot, sung by the engine of the game. */
  async voices({ seconds, voices }, real) {
    const ctx = new OfflineAudioContext(2, Math.round(seconds * RATE), RATE), eng = createEngine(ctx, filmBank(real, (n) => !n.startsWith('say.')), noScore, { seed: 11 }); let i = 0, w = 0;
    return run(ctx, seconds, (t) => { for (; w < voices.worlds.length && voices.worlds[w][0] <= t; w++) eng.setWorld(voices.worlds[w][1]); for (; i < voices.notes.length && voices.notes[i].at <= t; i++) eng.say(voices.notes[i]); if (Math.round(t * 200) % 10 === 0) eng.tick(); });
  },
  /** The float rolling, by the engine of the game. rolls: [{from, to, mat, keys: [[t, speed], ...], gain}] in film time */
  async roll({ seconds, rolls }, real) {
    const place = (p, t) => { if (!Array.isArray(p)) return p; const j = p.findIndex((k) => k[0] > t); if (j < 1) return p.at(j)[1]; const [a, v] = p[j - 1], [b, w] = p[j]; return lerp(v, w, (t - a) / (b - a)); };
    const ctx = new OfflineAudioContext(2, Math.round(seconds * RATE), RATE), eng = createEngine(ctx, filmBank(real, (n) => !n.startsWith('roll.')), noScore, { seed: 12 }); let last = 0; for (const r of rolls) for (let b = 0; b < 4; b++) real.get(`roll.${r.mat}.${b}`);
    return run(ctx, seconds, (t) => { const r = rolls.find((q) => t >= q.keys[0][0] && t < q.keys.at(-1)[0]); let speed = 0; if (r) { const j = r.keys.findIndex((k) => k[0] > t), [a, v] = r.keys[j - 1], [b, w] = r.keys[j]; speed = lerp(v, w, (t - a) / (b - a)); } eng.update(t - last, { speed, grounded: speed > .05, mat: r?.mat ?? 'timber', rolling: true, pan: place(r?.pan ?? 0, t), pull: 0, wake: 0 }); last = t; }, 100);
  },
  async gale({ seconds, gale: g }) {
    const curve = (K) => (t) => { let i = K.length - 1; while (i > 0 && K[i][0] > t) i--; const a = K[i], b = K[i + 1]; if (!b) return a[1]; return lerp(a[1], b[1], (t - a[0]) / (b[0] - a[0])); }, s = gale(g.end + .2, { force: curve(g.force), swell: curve(g.swell), rope: curve(g.rope), chop: curve(g.chop), rain: curve(g.rain) }), n = Math.round(seconds * RATE);
    level(s.ch, SR); return s.ch.map((c) => { const x = new Float32Array(n); x.set(c.subarray(0, Math.min(n, c.length))); return x; });
  },
  /** One-shots and beds. shots: [{at, name, lufs, pan, lp, rate, wet, room, stop: [hold, fade]}] beds: [{from, to, name, lufs, lp, rate, fadeIn, fadeOut, wet, room, offset}] */
  async fx({ seconds, shots, beds }, real) {
    const ctx = new OfflineAudioContext(2, Math.round(seconds * RATE), RATE), bank = filmBank(real), v = createVoices(ctx, bank, 1e9), rooms = {}, out = ctx.createGain(); out.connect(ctx.destination);
    const room = (id) => { if (!rooms[id]) { const c = ctx.createConvolver(); c.buffer = id === 'kitchen' ? kitchen(ctx) : makeRoom(id, RATE); c.connect(out); rooms[id] = c; } return rooms[id]; };
    const send = (node, wet, id) => { if (!wet) return; const g = ctx.createGain(); g.gain.value = wet; node.connect(g).connect(room(id ?? 'estuary')); };
    for (const s of shots) { const bus = ctx.createGain(); bus.gain.value = s.dry ?? 1; const pre = ctx.createGain(); pre.connect(bus).connect(out); v.play(s.name, pre, { at: s.at, lufs: s.lufs, pan: s.pan, lp: s.lp, rate: s.rate, must: true, shape: s.stop && { attack: .0004, hold: s.stop[0], release: s.stop[1] } }); send(pre, s.wet, s.room); }
    for (const b of beds) { const bus = ctx.createGain(); bus.connect(out); v.play(b.name, bus, { at: b.from, lufs: b.lufs, lp: b.lp, rate: b.rate, loop: true, must: true, offset: b.offset ?? 0, shape: { attack: b.fadeIn ?? .05, hold: b.to - b.from - (b.fadeIn ?? .05) - (b.fadeOut ?? .05), release: b.fadeOut ?? .05 } }); send(bus, b.wet, b.room); }
    const b = await ctx.startRendering(); return [b.getChannelData(0), b.getChannelData(1)];
  },
};
export async function render(job) {
  let s = 77; Math.random = () => (s = (s * 16807) % 2147483647) / 2147483647; // the roller asks for a random start; the same film every time
  const real = createBank(), told = {};
  for (const name of job.stems) { const t0 = performance.now(), [L, R] = await STEMS[name](job, real), x = new Float32Array(L.length * 2); for (let i = 0; i < L.length; i++) { x[2 * i] = L[i]; x[2 * i + 1] = R[i]; } const r = await fetch(`http://localhost:${job.port}/${name}`, { method: 'POST', body: x.buffer }); if (!r.ok) throw new Error(`${name}: ${r.status}`); told[name] = Math.round(performance.now() - t0); }
  return told;
}
