// The rolling sound: four loops for the present surface, cross-faded by speed, and a short cross-fade between surfaces.
import { clamp, dB } from './dsp.js';
import { ROLL_SPEEDS, surfaceOf, surfaceTrim } from './recipes-roll.js';

const BASE = dB(-5.5); // sits under the bells and level with the score

export function createRoller(ctx, bank, voices, dest) {
  // loops -> tone (low-pass) -> turn (once-a-revolution pulse) -> level -> pan -> dest
  const tone = ctx.createBiquadFilter(); tone.type = 'lowpass'; tone.frequency.value = 800; tone.Q.value = -2;
  const turn = ctx.createGain(), level = ctx.createGain(), pan = ctx.createStereoPanner(), lfo = ctx.createOscillator(), depth = ctx.createGain();
  level.gain.value = 0; depth.gain.value = .1; lfo.frequency.value = .5;
  tone.connect(turn).connect(level).connect(pan).connect(dest); lfo.connect(depth).connect(turn.gain); lfo.start();
  let cur = null, name = '', t = 0, last = -1, quiet = 0, was = false;

  const names = (s) => ROLL_SPEEDS.map((_, b) => `roll.${s}.${b}`);
  function surface(s, now) {
    if (s === name && cur) return;
    if (!names(s).every(bank.has)) { bank.queue(names(s), true); if (cur || !names('limestone').every(bank.has)) return; s = 'limestone'; } // never hitch: keep the old floor until the new one is baked
    if (cur) for (const v of cur.v) v.stop(.035);
    name = s; const bus = ctx.createGain(); bus.gain.value = 1; bus.connect(tone);
    cur = { bus, v: names(s).map((n) => voices.play(n, bus, { loop: true, silent: true, must: true, offset: Math.random() * 4 })) };
    const old = cur; cur.v[0].src.addEventListener('ended', () => old.bus.disconnect());
    last = now - 1;
  }
  function stop() { if (cur) for (const v of cur.v) v.stop(.05); cur = null; name = ''; }

  return {
    get surface() { return name; },
    /** st: {speed, grounded, mat, rolling, pan} */
    update(dt, now, st) {
      t += dt;
      const v = st.speed ?? 0, k = st.rolling === false ? 0 : typeof st.rolling === 'number' ? clamp(st.rolling, 0, 1) : 1;
      const on = st.grounded && v > .12 && k > 0;
      if (on) { quiet = 0; surface(surfaceOf(st.mat), now); } else if ((quiet += dt) > 6) stop(); // resting: give the four loops back
      if (on === was && now - last < .028) return; // 35 updates a second is plenty for the ear
      last = now; was = on;
      // Loudness climbs with speed, then levels off so that top speed is not tiring.
      const g = on ? k * BASE * Math.min(1.45, Math.pow(v / 10, .85)) * clamp((v - .12) / .5, 0, 1) : 0;
      level.gain.setTargetAtTime(g, now, on ? .05 : .022);
      if (!cur || !on) return;
      const wander = Math.sin(t * .31) * .5 + Math.sin(t * .83 + 2) * .3 + Math.sin(t * 1.9 + 4) * .2; // no two seconds quite alike
      tone.frequency.setTargetAtTime(clamp(700 + v * 330, 700, 6500) * (1 + .13 * wander), now, .08);
      pan.pan.setTargetAtTime(clamp((st.pan ?? 0) * .35 + wander * .05, -.5, .5), now, .15);
      lfo.frequency.setTargetAtTime(clamp(v / Math.PI, .1, 7), now, .1); depth.gain.setTargetAtTime(.13 / (1 + v * .06), now, .2);
      const trim = dB(surfaceTrim(name));
      for (let b = 0; b < 4; b++) {
        // Position on a log speed axis; neighbours overlap with equal power.
        const c = Math.log(ROLL_SPEEDS[b]), lo = b ? c - Math.log(ROLL_SPEEDS[b - 1]) : 9, hi = b < 3 ? Math.log(ROLL_SPEEDS[b + 1]) - c : 9, x = Math.log(Math.max(.1, v)) - c;
        const w = Math.cos(Math.min(1, Math.abs(x < 0 ? x / lo : x / hi)) * Math.PI / 2), d = cur.v[b];
        d.gain.setTargetAtTime(w * trim, now, .06);
        d.src.playbackRate.setTargetAtTime(clamp(Math.pow(Math.max(.2, v) / ROLL_SPEEDS[b], .3), .7, 1.5), now, .06);
      }
    },
    level, stop,
    dispose() { stop(); lfo.stop(); for (const n of [tone, turn, level, pan, lfo, depth]) n.disconnect(); },
  };
}
