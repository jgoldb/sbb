// Small birds. All of them are pure whistles bent quickly, so each call is a list of gliding tones.
import { TAU, buf, rng, noise, biquad, edges } from './dsp.js';
const SR = 48000;

/** One whistle. freq(u), amp(u) for u 0..1; `rich` adds a trace of second harmonic. */
function whistle(out, at, dur, freq, amp, rich = .04) {
  const n = Math.round(dur * SR), i0 = Math.round(at * SR); let ph = 0;
  for (let i = 0; i < n && i0 + i < out.length; i++) {
    const u = i / n, a = amp(u); ph += TAU * freq(u) / SR;
    out[i0 + i] += a * (Math.sin(ph) + rich * Math.sin(2 * ph));
  }
}
const hump = (u, s = .2) => Math.sin(Math.PI * Math.pow(u, .7)) * (1 - s * u);

/** Kingfisher, Alcedo atthis: a thin sharp falling "chee", said two to four times. */
function chee(seed, times) {
  const r = rng(seed), out = buf(.17 * times + .15, SR);
  let t = .004;
  for (let k = 0; k < times; k++) {
    const top = 6900 + r() * 350 - k * 90, d = .078 + r() * .02, a = 1 - k * .16 - r() * .1;
    // a quick scoop up, a held top, then the fall
    whistle(out, t, d, (u) => top * (u < .12 ? .9 + u / .12 * .1 : 1 - .17 * Math.pow((u - .12) / .88, 1.7)) + 40 * Math.sin(u * 40), (u) => a * hump(u), .03);
    t += d + .055 + r() * .03;
  }
  breath(out, r, 6200, .02);
  return { sr: SR, ch: [edges(out, SR, .001, .03)] };
}
/** The trace of air that stops a synthetic whistle sounding like a test tone. */
function breath(out, r, f, g) { const b = biquad(noise(out.length, r), SR, 'bp', f, 2); let e = 0; for (let i = 0; i < out.length; i++) { e += (Math.abs(out[i]) - e) * .004; out[i] += b[i] * e * g * 20; } }

/** Robin: a few liquid, falling and rippling notes, unhurried. */
function robin(seed) {
  const r = rng(seed), out = buf(1.25, SR); let t = .005;
  for (let k = 0; k < 6 && t < 1.05; k++) {
    const f = 2900 + r() * 1900, a = .55 + .45 * r(), d = .06 + r() * .12, bend = (r() - .65) * .45, trill = r() < .35 ? 26 + r() * 10 : 0;
    whistle(out, t, d, (u) => f * (1 + bend * u + (trill ? .07 * Math.sin(TAU * trill * u * d) : 0)), (u) => a * hump(u, .5) * (k < 1 ? .6 : 1), .06);
    t += d + .02 + r() * .07;
  }
  breath(out, r, 4000, .015);
  return { sr: SR, ch: [biquad(edges(out, SR, .001, .04), SR, 'lp', 9000)] };
}
/** Goldfinch: a tinkling "tswitt-witt-witt". */
function goldfinch(seed) {
  const r = rng(seed), out = buf(.75, SR); let t = .005; const n = 4 + (r() * 2 | 0);
  for (let k = 0; k < n; k++) {
    const f = 3500 + r() * 900 + (k & 1) * 700, d = .045 + r() * .02;
    whistle(out, t, d, (u) => f * (1 + .32 * Math.sin(Math.PI * u) - .12 * u), (u) => (1 - k * .1) * hump(u, .3), .08);
    t += d + .035 + r() * .025;
  }
  breath(out, r, 4500, .015);
  return { sr: SR, ch: [edges(out, SR, .001, .04)] };
}
export const BIRDS = {
  'bird.kingfisher.go': () => chee(3, 2), 'bird.kingfisher.goal': () => chee(8, 4), 'bird.kingfisher.fall': () => chee(21, 1),
  'bird.robin.go': () => robin(5), 'bird.robin.goal': () => robin(17), 'bird.robin.fall': () => robin(40),
  'bird.goldfinch.go': () => goldfinch(4), 'bird.goldfinch.goal': () => goldfinch(9), 'bird.goldfinch.fall': () => goldfinch(31),
};
