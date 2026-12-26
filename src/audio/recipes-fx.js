// One-shot sounds: knocks, bells, feathers, stone, glass, wood.
import { rng, buf, noise, biquad, sweepBand, env, decay, mode, resonate, edges, add, drift, TAU } from './dsp.js';
const SR = 48000;
const mono = (x, inn, out) => ({ sr: SR, ch: [edges(x, SR, inn, out)] });

// ---- Impacts -----------------------------------------------------------------------------------------------------
/** The float itself: thick blown glass, struck. Few modes, short, darker than you expect; nothing here says "breaking". */
function clunk(out, r, g, damp = 1) {
  for (const [f, a, t] of [[208, .9, .16], [371, 1, .2], [563, .8, .17], [842, .55, .13], [1236, .36, .1], [1745, .2, .075], [2480, .1, .05], [3390, .045, .035]])
    mode(out, SR, f * (.985 + r() * .03), g * a * (.75 + r() * .5), t * damp * (.9 + r() * .2));
}
/** A soft-edged push of noise: grit, sand, felt. */
function puff(out, r, g, f, q, t60, attack = .001) { add(out, decay(biquad(noise(out.length, r), SR, 'bp', f, q), SR, t60, attack), g); }
function modes(out, r, list, g) { for (const [f, a, t] of list) mode(out, SR, f * (.985 + r() * .03), g * a * (.8 + r() * .4), t); }

const GROUND = {
  stone: { glass: 1, damp: 1, modes: [[84, 1.1, .1], [137, .9, .09], [221, .4, .06]], puff: [.9, 1300, .5, .05] },
  timber: { glass: .45, damp: .8, modes: [[97, 1.2, .16], [168, 1.4, .17], [262, 1.2, .14], [401, .8, .11], [588, .5, .08], [905, .25, .05]], puff: [.4, 800, .5, .04] },
  metal: { glass: .6, damp: .9, modes: [[118, .8, .3], [283, .7, .6], [517, .5, .75], [861, .34, .6], [1322, .2, .5], [1987, .1, .35]], puff: [.4, 1500, .5, .03] },
  brass: { glass: .6, damp: .9, modes: [[131, .7, .18], [604, .4, .8], [1289, .22, .7], [1312, .2, .7], [2231, .1, .5]], puff: [.3, 1500, .5, .03] },
  ice: { glass: .9, damp: .8, modes: [[76, 1, .12], [148, .6, .1], [930, .3, .09], [1710, .22, .07], [2860, .13, .05]], puff: [.5, 2600, .6, .04] },
  sand: { glass: .1, damp: .4, modes: [[71, 1.2, .1], [112, .8, .08]], puff: [2.4, 900, .4, .14] },
  rope: { glass: .16, damp: .5, modes: [[78, 1.2, .13], [126, .9, .1]], puff: [.9, 480, .5, .08] },
};
export const IMPACT_OF = { limestone: 'stone', slate: 'stone', sandstone: 'stone', terracotta: 'stone', basalt: 'stone', marble: 'stone', stone: 'stone', glass: 'stone', timber: 'timber', iron: 'metal', steel: 'metal', gate: 'brass', brass: 'brass', copper: 'brass', ice: 'ice', sand: 'sand', rope: 'rope' };
function impact(kind, i) {
  const p = GROUND[kind], r = rng(100 + i * 17 + kind.length * 5 + kind.charCodeAt(0)), x = buf(kind === 'metal' || kind === 'brass' ? .9 : .42, SR);
  clunk(x, r, p.glass, p.damp); modes(x, r, p.modes, 1); puff(x, r, ...p.puff); biquad(x, SR, 'hs', 900, .6, 4);
  return mono(x, .0012, .06);
}
/** The brass band round the float, ringing after a hard knock. Ring modes: 1 : 2.83 : 5.42. */
function band(i) {
  const r = rng(300 + i), x = buf(1.1, SR);
  for (const [k, a, t] of [[1, 1, .8], [1.012, .8, .85], [2.83, .5, .6], [2.86, .4, .55], [5.42, .16, .35]]) mode(x, SR, 511 * k, a * (.8 + r() * .4), t);
  return mono(x, .002, .1);
}
function bumper(i) { // rope and leather over timber: a big soft drum
  const r = rng(400 + i), x = buf(.6, SR); let ph = 0;
  for (let n = 0; n < x.length; n++) { const t = n / SR; ph += TAU * (74 + 58 * Math.exp(-t * 28)) / SR; x[n] = Math.sin(ph) * Math.exp(-t * 11) * 1.6; }
  modes(x, r, [[164, .8, .16], [243, .55, .12], [377, .4, .09], [610, .2, .06]], 1); puff(x, r, 1.1, 620, .6, .07, .002); clunk(x, r, .35, .8);
  return mono(x, .0015, .08);
}
function hammer() { const r = rng(450), x = buf(1.4, SR); modes(x, r, [[58, 1.6, .35], [96, 1.2, .4], [187, .7, .7], [342, .4, .8], [548, .22, .7], [871, .1, .5]], 1); puff(x, r, 1, 500, .5, .1, .002); return mono(x, .002, .15); }

// ---- Bells -------------------------------------------------------------------------------------------------------
// Bronze bell partials, relative to the prime: [ratio, level, share of the ring time].
const BRONZE = [[.5, .55, 1], [1, .7, .55], [1.19, .85, .5], [1.505, .3, .33], [2, 1, .36], [2.52, .28, .2], [2.66, .22, .18], [3.01, .42, .19], [4.17, .3, .12], [5.43, .2, .085], [6.79, .12, .06], [8.21, .07, .045]];
/**
 * prime Hz, ring = T60 of the hum in seconds, bright 0..1, beat = Hz between the two halves of each partial
 * (no bell is perfectly round). The halves are weighted differently left and right, as if you stood close to it.
 */
function bell({ prime, ring, len, bright, beat, seed, sr = SR, strike = 1, mid = 0 }) {
  const r = rng(seed), L = buf(len, sr), R = buf(len, sr);
  for (const [k, a, t] of BRONZE) {
    const f = prime * k * (1 + (r() - .5) * .004), d = beat * (.6 + r() * .9) * Math.min(1.8, .6 + k * .4), g = a * Math.pow(bright, Math.log2(Math.max(1, k)) * .5), T = ring * t, w = .5 + (r() - .5) * .5;
    mode(L, sr, f - d / 2, g * (1 - w * .5), T); mode(L, sr, f + d / 2, g * .45 * w, T * .96);
    mode(R, sr, f - d / 2, g * .5 * (1 - w * .4), T); mode(R, sr, f + d / 2, g * (.35 + w * .5), T * .96);
  }
  // Strike: a crowd of high modes gone in a moment, and the clapper's own thump.
  for (let i = 0; i < 26; i++) { const f = prime * (3 + r() * 11), a = .16 * strike * bright * r(), T = .05 + r() * .3; mode(L, sr, f, a, T); mode(R, sr, f * 1.002, a, T); }
  if (mid) for (const x of [L, R]) biquad(x, sr, 'hs', 320, .5, mid); // a great bell is known by its middle, not its hum
  const th = decay(biquad(noise(Math.round(.12 * sr), r), sr, 'bp', Math.min(2600, prime * 3.2), .6), sr, .035, .0008); add(L, th, 1.1 * strike); add(R, th, 1.1 * strike);
  return { sr, ch: [edges(L, sr, .0015, len * .12), edges(R, sr, .0015, len * .12)] };
}

// ---- Small things ------------------------------------------------------------------------------------------------
/** A flick of vanes: two or three quick strokes of air. */
function flick(i, strokes) {
  const r = rng(500 + i), len = .11 * strokes + .22, x = buf(len, SR);
  for (let k = 0; k < strokes; k++) {
    const n = noise(Math.round((.13 + r() * .05) * SR), r), up = k % 2 ? 1 : -1, f0 = 2300 + r() * 700;
    sweepBand(n, SR, (u) => f0 * Math.pow(2, up * (u - .4) * 1.1), 1.1); env(n, SR, [[0, 0], [.028, 1], [n.length / SR, 0]]);
    // barbs: a fast light flutter on the air
    const fl = 95 + r() * 40; for (let j = 0; j < n.length; j++) n[j] *= .72 + .28 * Math.sin(TAU * fl * j / SR);
    add(x, n, .9 - k * .15, Math.round((.004 + k * (.085 + r() * .02)) * SR));
  }
  biquad(x, SR, 'lp', 5200, .6); return mono(x, .002, .06);
}
/** The feather's note: a wine glass touched once. Baked at A5 and pitched by playback rate. */
function glint() { const x = buf(1.3, SR); for (const [k, a, t] of [[1, 1, 1.1], [1.0025, .5, 1.2], [2.32, .22, .5], [4.25, .07, .22]]) mode(x, SR, 880 * k, a, t); return mono(x, .006, .2); }

function button() { // a worn brass plate sinking into stone: click, slide, seat
  const r = rng(610), x = buf(.75, SR);
  modes(x, r, [[1480, .25, .07], [2310, .14, .05], [690, .3, .08]], 1);
  const s = env(biquad(noise(Math.round(.2 * SR), r), SR, 'bp', 900, .7), SR, [[0, 0], [.05, .5], [.2, 0]]); add(x, s, .8, Math.round(.02 * SR));
  const b = buf(.5, SR); modes(b, r, [[92, 1.2, .16], [171, 1, .15], [296, .6, .12], [742, .2, .3], [1190, .1, .25]], 1); puff(b, r, .6, 700, .5, .04); add(x, edges(b, SR, .001, .05), 1, Math.round(.17 * SR));
  return mono(x, .001, .08);
}
/** Stone letting go: one crack, then grit and pebbles running off for a second. */
function crumble(i) {
  const r = rng(700 + i), x = buf(1.7, SR), exc = new Float32Array(x.length);
  for (let k = 0; k < 150; k++) { const t = .01 + Math.pow(r(), 1.7) * 1.3, a = (1 - t / 1.5) * (.1 + Math.pow(r(), 3)), w = Math.round((.2 + r() * .9) * SR / 1000), at = Math.round(t * SR); for (let j = 0; j < w; j++) exc[at + j] += a * Math.sin(Math.PI * (j + .5) / w) * (k & 1 ? 1 : -1); }
  resonate(exc, SR, [[310, .7, .03], [540, .9, .03], [870, .8, .025], [1390, .6, .02], [2150, .35, .015], [3300, .15, .012]], x);
  modes(x, r, [[69, 1.4, .2], [118, 1.2, .16], [203, .7, .1]], .8);
  add(x, env(biquad(biquad(noise(x.length, r), SR, 'bp', 1100, .4), SR, 'lp', 3000), SR, [[0, 0], [.03, .5], [.35, .2], [1.6, 0]]), .8);
  return mono(x, .002, .15);
}
/** Timber under load: stick and slip, a slow run of tiny releases ringing the plank. */
function creak(i) {
  const r = rng(800 + i), x = buf(1.3, SR), exc = new Float32Array(x.length), rate = drift(x.length, SR, 3, r); let t = .03;
  while (t < 1.1) { const u = t / 1.1, at = Math.round(t * SR), a = Math.sin(Math.PI * u) * (.5 + .5 * r()); for (let j = 0; j < 40; j++) exc[at + j] += a * Math.sin(Math.PI * (j + .5) / 40); t += 1 / (22 + 50 * rate[at] + 20 * u) * (.93 + r() * .14); }
  resonate(exc, SR, [[178, .9, .035], [322, 1, .035], [545, .9, .03], [890, .6, .022], [1420, .3, .016], [2200, .1, .01]], x);
  return mono(biquad(x, SR, 'hp', 90), .005, .15);
}
/** One beat of a ship's clock: two small knocks of an escapement in a wooden case. */
function tick(i) {
  const r = rng(900 + i), x = buf(.22, SR), hi = i ? 1 : 1.12;
  const knock = (at, g) => { const y = buf(.12, SR); modes(y, r, [[392 * hi, .8, .05], [811 * hi, .8, .04], [1690 * hi, .5, .03], [2870 * hi, .22, .02]], g); puff(y, r, g * .5, 2400, .8, .008, .0005); add(x, edges(y, SR, .0006, .03), 1, Math.round(at * SR)); };
  knock(.002, 1); knock(.031, .45); return mono(x, .0008, .04);
}
/** Falling: air opening up and going away below. */
function whoosh() {
  const r = rng(1000), n = Math.round(2.1 * SR), out = [];
  for (let c = 0; c < 2; c++) {
    const x = sweepBand(noise(n, r), SR, (u) => 260 + 900 * Math.sin(Math.PI * Math.pow(u, .6)) * (1 - .4 * u), .9), g = drift(n, SR, 7, r);
    for (let i = 0; i < n; i++) x[i] *= .65 + .35 * g[i];
    out.push(edges(env(x, SR, [[0, 0], [.5, 1], [.9, .8], [2.1, 0]]), SR, .01, .2));
  }
  return { sr: SR, ch: out };
}
/** The finale. The float gives way at last: a deep crack, a burst, then a long bright fall of pieces. */
function shatter() {
  const r = rng(1100), n = Math.round(3.6 * SR), L = new Float32Array(n), R = new Float32Array(n);
  for (const x of [L, R]) { clunk(x, r, 1.1, 1.1); modes(x, r, [[62, .8, .3], [104, .8, .2]], 1); puff(x, r, 2.2, 3000, .35, .22, .001); }
  for (let k = 0; k < 170; k++) { // pieces: thin glass has high, crowded, short-lived modes; larger ones land later and lower
    const t = k < 45 ? r() * .07 : .06 + Math.pow(r(), 1.6) * 2.5, at = Math.round(t * SR), f = 1500 + 5200 * Math.pow(r(), 1.3), a = .75 * Math.pow(r(), 2) * Math.exp(-t * .9) + .04, p = r(), T = .08 + r() * .34;
    for (const [q, g] of [[1, 1], [1.83 + r() * .2, .5], [2.71 + r() * .3, .25]]) { mode(L, SR, f * q, a * g * (1 - p), T, at); mode(R, SR, f * q, a * g * p, T, at); }
  }
  // The first moment is far louder than the rest; bend it so the whole can be heard.
  for (const x of [L, R]) { biquad(x, SR, 'hs', 6000, .7, -4); for (let i = 0; i < n; i++) x[i] = Math.tanh(x[i] * .55); }
  return { sr: SR, ch: [edges(L, SR, .0012, .4), edges(R, SR, .0012, .4)] };
}
// ---- Interface: paper, a brass latch, a barometer needle. Quiet. ------------------------------------------------
function uiKnock(list, puffArgs, len, seed) { const r = rng(seed), x = buf(len, SR); modes(x, r, list, 1); if (puffArgs) puff(x, r, ...puffArgs); return mono(x, .001, .03); }
function page() { const r = rng(1230), x = noise(Math.round(.34 * SR), r); sweepBand(x, SR, (u) => 1300 + 1500 * u, .7); const g = drift(x.length, SR, 60, r); for (let i = 0; i < x.length; i++) x[i] *= .3 + .7 * g[i]; return mono(env(x, SR, [[0, 0], [.07, 1], [.16, .4], [.21, .7], [.34, 0]]), .002, .05); }

export const FX = {
  'band.0': () => band(0), 'band.1': () => band(1), 'bumper.0': () => bumper(0), 'bumper.1': () => bumper(1), hammer,
  // Primes sit in the key of each world's music: D, B over E, F sharp over B, and the great bell low on D.
  'bell.estuary': () => bell({ prime: 587.3, ring: 6.5, len: 6, bright: .8, beat: .9, seed: 21 }),
  'bell.canyon': () => bell({ prime: 493.9, ring: 6, len: 5.6, bright: .68, beat: 1.3, seed: 34 }),
  'bell.storm': () => bell({ prime: 370, ring: 9, len: 8, bright: .85, beat: .7, seed: 55 }),
  'bell.great': () => bell({ prime: 146.8, ring: 21, len: 15, bright: .92, beat: .32, seed: 89, sr: 24000, strike: .8, mid: 6 }),
  'flick.0': () => flick(0, 2), 'flick.1': () => flick(1, 2), 'flick.2': () => flick(2, 3), 'flick.3': () => flick(3, 2), 'flick.many': () => flick(9, 6), glint,
  button, 'crumble.0': () => crumble(0), 'crumble.1': () => crumble(1), 'creak.0': () => creak(0), 'creak.1': () => creak(1), 'creak.2': () => creak(2),
  'tick.0': () => tick(0), 'tick.1': () => tick(1), whoosh, shatter,
  'ui.move': () => uiKnock([[620, .8, .03], [1240, .5, .022], [2050, .2, .015]], [.25, 1500, .7, .012], .09, 1201),
  'ui.ok': () => uiKnock([[415, .8, .06], [980, .7, .09], [1630, .4, .08], [2590, .16, .05]], [.4, 1600, .7, .015], .2, 1202),
  'ui.back': () => uiKnock([[310, 1, .05], [540, .6, .04], [905, .3, .03]], [.3, 900, .7, .015], .12, 1203),
  'ui.no': () => uiKnock([[148, 1, .09], [233, .7, .07]], [.4, 500, .7, .03], .2, 1204),
  'ui.page': page,
};
for (const k of Object.keys(GROUND)) for (let i = 0; i < 3; i++) FX[`impact.${k}.${i}`] = () => impact(k, i);
