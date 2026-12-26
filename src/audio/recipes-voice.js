// Voices for the story: nobody says words, everybody can be told apart with closed eyes.
//   wind   breath over the neck of a bottle: more air than note, slow to start       oda    a low hum with the mouth closed
//   birds  a small round whistle, far below the real call, which is too sharp to listen to for long      goose  a soft talking honk
// Each is baked in seven shapes on the note D and played faster or slower for the other steps, so that everything said is in the key of the music.
import { TAU, buf, rng, noise, biquad, sweepBand, edges } from './dsp.js';
const SR = 32000;

/** Bend of a note in semitones over its length u 0..1. end and ask close a sentence and are longer. */
const SHAPES = {
  flat: (u) => -1.4 * Math.exp(-u * 13), fall: (u) => .7 - 2.1 * Math.pow(u, 1.5), rise: (u) => -1.6 + 2.2 * Math.pow(u, .8), arch: (u) => -1.1 + 1.9 * Math.sin(Math.PI * Math.pow(u, .8)),
  turn: (u) => 1.1 * Math.sin(TAU * u) * (1 - .4 * u), end: (u) => .4 - 2.6 * u * u, ask: (u) => -.8 + 3.6 * Math.pow(u, 1.8),
};
const LONG = { end: 1.7, ask: 1.5 };
/** Rounded start, long rounded end. a: share of the length that is the start. */
const swell = (u, a) => (u < a ? .5 - .5 * Math.cos(Math.PI * u / a) : Math.pow(.5 + .5 * Math.cos(Math.PI * (u - a) / (1 - a)), .8));
const curve = (shape, f0) => (u) => f0 * Math.pow(2, SHAPES[shape](u) / 12);

function wind(shape, seed) {
  const d = .30 * (LONG[shape] ?? 1), x = buf(d, SR), r = rng(seed), f = curve(shape, 587.33), n = x.length; let ph = 0;
  const near = sweepBand(noise(n, r), SR, f, 16), high = sweepBand(noise(n, r), SR, (u) => 2 * f(u), 5), low = biquad(noise(n, r), SR, 'lp', 700);
  for (let i = 0; i < n; i++) { const u = i / n; ph += TAU * f(u) / SR; x[i] = swell(u, .3) * (.30 * Math.sin(ph) + .03 * Math.sin(2 * ph) + 1.5 * near[i] + .16 * high[i] + .07 * low[i]); }
  return { sr: SR, ch: [edges(x, SR, .004, .03)] };
}

/** Mouth shapes for the hum: how much of the second formant gets out. */
const VOWEL = { flat: .05, fall: .22, rise: .12, arch: .30, turn: .2, end: .08, ask: .26 };
function oda(shape) {
  const d = .27 * (LONG[shape] ?? 1), x = buf(d, SR), f = curve(shape, 293.66), n = x.length, v = VOWEL[shape]; let ph = 0;
  for (let i = 0; i < n; i++) {
    const u = i / n, f0 = f(u) * (1 + .006 * u * Math.sin(TAU * 5.2 * i / SR)); ph += TAU * f0 / SR; let s = 0;
    for (let k = 1; k <= 7; k++) { const fk = f0 * k; s += Math.sin(k * ph) * Math.pow(k, -1.7) * (.35 + Math.exp(-(((fk - 380) / 260) ** 2)) + v * 2.4 * Math.exp(-(((fk - 980) / 240) ** 2))); }
    x[i] = swell(u, .24) * s;
  }
  return { sr: SR, ch: [edges(biquad(x, SR, 'lp', 1900), SR, .004, .03)] };
}

/** ripple: depth of a slow trill in semitones; over: the octave above. */
const BIRD = { kingfisher: { over: .05, ripple: 0, d: .17 }, robin: { over: .07, ripple: .55, d: .20 }, goldfinch: { over: .10, ripple: .3, d: .15 } };
function bird(kind, shape, seed) {
  const b = BIRD[kind], d = b.d * (LONG[shape] ?? 1), x = buf(d, SR), r = rng(seed), f = curve(shape, 1174.66), n = x.length, air = sweepBand(noise(n, r), SR, f, 6); let ph = 0;
  for (let i = 0; i < n; i++) { const u = i / n; ph += TAU * f(u) * Math.pow(2, b.ripple * Math.sin(TAU * 21 * i / SR) / 12) / SR; x[i] = swell(u, .16) * (Math.sin(ph) + b.over * Math.sin(2 * ph) + .22 * air[i]); }
  return { sr: SR, ch: [edges(x, SR, .002, .02)] };
}

function goose(shape, seed) {
  const d = .20 * (LONG[shape] ?? 1), x = buf(d, SR), r = rng(seed), f = curve(shape, 293.66), n = x.length, rough = biquad(noise(n, r), SR, 'lp', 45); let ph = 0;
  for (let i = 0; i < n; i++) {
    const u = i / n, f0 = f(u) * (1 + .5 * rough[i]); ph += TAU * f0 / SR; let s = 0;
    for (let k = 1; k <= 9; k++) { const fk = f0 * k; s += Math.sin(k * ph) * (.22 / k + .5 * Math.exp(-(((fk - 820) / 300) ** 2)) + .16 * Math.exp(-(((fk - 1750) / 380) ** 2))); }
    x[i] = swell(u, .2) * s;
  }
  return { sr: SR, ch: [edges(biquad(x, SR, 'lp', 2100), SR, .003, .03)] };
}

export const SHAPE_NAMES = Object.keys(SHAPES);
export const VOICES = {};
SHAPE_NAMES.forEach((s, i) => {
  VOICES[`say.wind.${s}`] = () => wind(s, 700 + i); VOICES[`say.oda.${s}`] = () => oda(s); VOICES[`say.goose.${s}`] = () => goose(s, 740 + i);
  for (const k of Object.keys(BIRD)) VOICES[`say.${k}.${s}`] = () => bird(k, s, 720 + i);
});
/** What a story scene in this world will want. */
export const voicesFor = (world) => ['wind', 'oda', 'kingfisher', ...(world === 'storm' ? ['goose'] : [])].flatMap((v) => SHAPE_NAMES.map((s) => `say.${v}.${s}`));
/** LUFS of a full note of each voice, in front of the score. */
export const VOICE_LEVEL = { wind: -28, oda: -28, bird: -31, goose: -31 };
