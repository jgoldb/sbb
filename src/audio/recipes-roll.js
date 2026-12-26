// Rolling: a hollow glass float about a metre across on each surface.
// A loop is one steady speed. Grains under the glass strike it at a rate that follows distance, the strikes ring the
// float and the ground, and the player hears both. Four speeds per surface are cross-faded in roller.js.
import { rng, noise, biquad, resonate, drift, loopify, scale } from './dsp.js';

const SR = 24000;
export const ROLL_SPEEDS = [1.3, 3.6, 9, 20];
const SECONDS = [7.9, 6.7, 6.1, 5.3]; // unequal, so the layers never line up the same way twice

// Modes of the float while something is pressing on it: short and broad, a hollow colour and never a note.
const GLASS = [[214, .55, .045], [377, .8, .055], [402, .55, .05], [618, .85, .05], [655, .55, .045], [902, .8, .045], [1270, .75, .04], [1735, .55, .035], [2390, .36, .028], [3180, .2, .02], [4350, .1, .018]];

// grains: strikes per metre. width: contact time in ms (hard = short = bright). hiss: fine scrub [amount, centre Hz, Q].
// body: modes of the ground. joint: [metres between slabs or planks, strength, unevenness]. top: upper limit in Hz. trim: dB.
const S = {
  limestone: { grains: 34, width: .55, glass: 1, hiss: [.16, 1500, .5], body: [[88, 1.2, .05], [143, .9, .045]], joint: [2, .7], top: 3400 },
  slate: { grains: 24, width: .4, glass: 1, hiss: [.13, 2300, .6], body: [[118, .8, .035], [240, .5, .03]], joint: [1.2, .6], top: 4200 },
  marble: { grains: 11, width: .35, glass: 1.25, hiss: [.07, 2700, .7], body: [[104, .8, .04]], joint: [1, .8], top: 4600, trim: -1.5 },
  sandstone: { grains: 60, width: .6, glass: .7, hiss: [.34, 1900, .45], body: [[82, 1, .045], [130, .7, .04]], joint: [0, 0], top: 3800 },
  terracotta: { grains: 26, width: .5, glass: .7, hiss: [.18, 1700, .5], body: [[196, .8, .05], [338, 1, .06], [571, .7, .05], [905, .4, .04]], joint: [.4, .9], top: 3600 },
  basalt: { grains: 42, width: .5, glass: .85, hiss: [.2, 1300, .5], body: [[66, 1.5, .06], [109, 1.1, .05], [177, .5, .04]], joint: [.9, .7], top: 3200 },
  timber: { grains: 22, width: .9, glass: .45, hiss: [.1, 900, .5], body: [[92, .5, .06], [139, .7, .07], [208, 1, .07], [317, 1.1, .065], [468, 1, .05], [730, .75, .04], [1120, .4, .03]], joint: [.3, 1.1], top: 2700 },
  iron: { grains: 26, width: .45, glass: .55, hiss: [.13, 1800, .5], body: [[141, .8, .1], [333, .75, .13], [612, .55, .13], [987, .35, .11], [1496, .22, .09], [2230, .12, .07]], joint: [1.5, .8], top: 3600 },
  steel: { grains: 14, width: .38, glass: .6, hiss: [.09, 2400, .6], body: [[187, .7, .13], [468, .6, .17], [883, .45, .16], [1432, .3, .13], [2210, .16, .1]], joint: [1.5, .7], top: 4200, trim: -1 },
  brass: { grains: 12, width: .4, glass: .8, hiss: [.08, 2100, .6], body: [[312, .6, .12], [745, .5, .15], [1318, .32, .13], [2060, .18, .1]], joint: [0, 0], top: 4000, trim: -1 },
  copper: { grains: 15, width: .5, glass: .7, hiss: [.1, 1700, .5], body: [[258, .7, .09], [604, .5, .1], [1077, .3, .09], [1690, .14, .07]], joint: [.8, .7], top: 3300, trim: -.5 },
  rope: { grains: 18, width: 1.7, glass: .22, hiss: [.2, 700, .5], body: [[88, .5, .05], [142, .8, .05], [231, 1, .045], [390, .8, .035]], joint: [.14, .4, .5], top: 1900, trim: -3 },
  sand: { grains: 150, width: .35, glass: .1, hiss: [.95, 2100, .35], body: [[74, .8, .035]], joint: [0, 0], top: 4600, trim: -3 },
  ice: { grains: 9, width: .3, glass: 1, hiss: [.16, 3300, .55], body: [[97, .8, .06], [530, .35, .08], [1180, .3, .07], [2470, .2, .05]], joint: [0, 0], top: 5200, trim: -1.5, crack: 1.3 },
  glass: { grains: 9, width: .3, glass: 1.4, hiss: [.05, 3000, .7], body: [[530, .5, .07], [1210, .35, .06]], joint: [0, 0], top: 5000, trim: -2 },
};
S.stone = S.limestone; S.gate = S.brass;

/** Any name maps to something we have; unknown floors sound like stone. */
export const surfaceOf = (mat) => (mat === 'stone' ? 'limestone' : mat === 'gate' ? 'brass' : S[mat] ? mat : 'limestone');
export const SURFACES = Object.keys(S).filter((n) => n !== 'stone' && n !== 'gate');
export const surfaceTrim = (n) => S[n].trim ?? 0;

function bake(name, band) {
  const p = S[name], v = ROLL_SPEEDS[band], r = rng(name.length * 977 + name.charCodeAt(1) * 31 + band * 7 + 11), xf = 0.5;
  const n = Math.round((SECONDS[band] + xf) * SR), exc = new Float32Array(n);
  const pulse = (at, amp, ms) => { const w = Math.max(2, ms * SR / 1000), m = Math.ceil(w); for (let i = 0; i < m && at + i < n; i++) exc[at + i] += amp * Math.sin(Math.PI * (i + .5) / w); };
  // Strikes: many small, few large, bunched by a slow roughness curve so it does not sound like steady noise.
  const rough = drift(n, SR, 1.2 + v * .5, r), rate = Math.min(1500, p.grains * Math.pow(v, .85)), width = p.width * Math.pow(v, -.12);
  for (let t = 0; t < n; t -= Math.log(1 - r() * .9999) / rate * SR) {
    const i = t | 0, u = r(); if (r() > .35 + .65 * rough[i]) continue;
    pulse(i, (.12 + .5 * u * u + (u > .985 ? .7 : 0)) * (r() < .5 ? -1 : 1), width * (.7 + r() * .9));
  }
  if (p.joint[0]) for (let d = r(); ; d += p.joint[0] * (1 + (r() - .5) * (p.joint[2] ?? .14))) { // over the joints between slabs or planks
    const i = Math.round(d / v * SR); if (i >= n) break;
    pulse(i, p.joint[1] * (.6 + r() * .5) * Math.min(1, 1.5 / Math.sqrt(v / 2)), width * 3);
  }
  if (p.crack) for (let t = r() * SR; t < n; t += SR * (.2 + r() * 1.6)) pulse(t | 0, p.crack * r(), .3);
  const out = resonate(exc, SR, GLASS, new Float32Array(n), p.glass);
  resonate(exc, SR, p.body, out, .8);
  // Fine scrub, breathing with the roughness.
  const h = biquad(noise(n, r), SR, 'bp', p.hiss[1], p.hiss[2]), hg = p.hiss[0] * (.5 + .5 * Math.sqrt(v / 9));
  for (let i = 0; i < n; i++) out[i] += h[i] * hg * (.45 + .55 * rough[i]) + exc[i] * .12;
  // Slow speeds lose their top: the contact is gentler.
  biquad(out, SR, 'lp', p.top * (.45 + .55 * Math.min(1, v / 9)), .6); biquad(out, SR, 'lp', p.top * 1.5, .6);
  biquad(out, SR, 'hs', 750, .6, 5); biquad(out, SR, 'hp', 105, .6); biquad(out, SR, 'hp', 75, .7); // weight, but not a constant drone biquad(out, SR, 'peak', 2900, .8, -3); // the ear tires at 3 kHz first
  // Tame the rare spikes so ten minutes of it stays easy.
  let e = 0; for (let i = 0; i < n; i++) e += out[i] * out[i]; const k = 1 / (Math.sqrt(e / n) * 3.2);
  for (let i = 0; i < n; i++) out[i] = Math.tanh(out[i] * k);
  return { sr: SR, ch: [scale(loopify(out, SR, xf), 1)] };
}
export const ROLL = {};
for (const s of SURFACES) for (let b = 0; b < 4; b++) ROLL[`roll.${s}.${b}`] = () => bake(s, b);
