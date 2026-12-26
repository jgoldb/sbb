// The rooms the sounds are heard in.
import { rng, noise, biquad, edges, add, decay } from './dsp.js';

/**
 * Rooms for the convolver. dark: how much faster the top dies. taps: distinct returns [seconds, level] (canyon walls).
 * Made at the context's own rate, because a ConvolverNode insists on it.
 */
const ROOMS = // t60 in seconds
  { estuary: { t60: 3.4, dark: 2.2, pre: .03, taps: [] }, canyon: { t60: 2.3, dark: 1.9, pre: .045, taps: [[.31, .55], [.52, .42], [.83, .28], [1.27, .16]] }, storm: { t60: 5, dark: 3.4, pre: .05, taps: [] } };
export function makeRoom(id, ctxRate) {
  const p = ROOMS[id] ?? ROOMS.estuary, r = rng(4000 + id.length), n = Math.round((p.t60 * 1.1 + p.pre) * ctxRate), b = new AudioBuffer({ length: n, numberOfChannels: 2, sampleRate: ctxRate });
  for (let c = 0; c < 2; c++) {
    const x = new Float32Array(n), pre = Math.round(p.pre * ctxRate);
    const lo = biquad(noise(n, r), ctxRate, 'lp', 900, .5), hi = biquad(biquad(noise(n, r), ctxRate, 'hp', 900, .5), ctxRate, 'lp', 5000, .5);
    const kl = Math.exp(-6.9078 / (p.t60 * ctxRate)), kh = Math.exp(-6.9078 / (p.t60 / p.dark * ctxRate)); let el = 1, eh = .55;
    for (let i = pre; i < n; i++) { const a = Math.min(1, (i - pre) / (.02 * ctxRate)); x[i] = a * (lo[i] * el + hi[i] * eh); el *= kl; eh *= kh; }
    for (const [t, g] of p.taps) { const at = Math.round((t + (c ? .011 : 0) + r() * .004) * ctxRate), w = decay(biquad(noise(Math.round(.09 * ctxRate), r), ctxRate, 'lp', 1800), ctxRate, .07, .004); add(x, w, g * 4, at); }
    b.copyToChannel(edges(biquad(x, ctxRate, 'hp', 110), ctxRate, .001, .6), c);
  }
  return b;
}
