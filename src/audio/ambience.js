// Place and wind. The world is windless, so what moves the air is the player: `pull` is a breath, `wake` is weather.
import { clamp, dB } from './dsp.js';

// bed: [sound, LUFS]. calls: rare things, [sounds, LUFS, min s, max s, low-pass Hz, reverb share]
const PLACES = {
  estuary: { bed: ['lap', -43], calls: [[['geese.0', 'geese.1', 'geese.2'], -44, 16, 45, 1100, 1], [['bell.estuary'], -47, 20, 55, 900, 1, .62]] },
  canyon: { bed: ['insects', -49], calls: [[['rock.0', 'rock.1', 'rock.2'], -42, 7, 26, 2600, .9]] },
  storm: { bed: ['rumble', -37], calls: [[['ice.0', 'ice.1', 'ice.2'], -39, 8, 26, 2400, .9], [['bell.storm'], -48, 35, 90, 700, 1, .5]] },
};
export const placeSounds = (id) => { const p = PLACES[id] ?? PLACES.estuary; return [p.bed[0], 'air', ...p.calls.flatMap((c) => c[0])]; };

export function createAmbience(ctx, bank, voices, dest, send, rand) {
  let id = '', bed = null, bus = null, timers = [], last = -1, t = rand() * 100, breath = 0, wake = 0;

  // ---- Wind: one noise, heard twice for width, through three resonances that wander like something thinking.
  const wind = { out: ctx.createGain(), src: [], f: [], nodes: [] };
  wind.out.connect(dest); const ws = ctx.createGain(); ws.gain.value = .35; wind.out.connect(ws); ws.connect(send);
  // [home Hz, wander in octaves, Q, share of breath, share of weather]
  const BANDS = [[210, .5, 1.1, .8, 1], [430, .7, 2.6, 1, .75], [880, .8, 5.5, .16, .34], [1750, .5, .7, .02, .3]];
  let speedF = null, speedG = null;
  function startWind() {
    for (let c = 0; c < 2; c++) {
      const s = ctx.createBufferSource(), p = ctx.createStereoPanner(); s.buffer = bank.get('air'); s.loop = true; p.pan.value = c ? .7 : -.7; s.start(0, c ? 5.7 : .9); p.connect(wind.out);
      wind.src.push(s); wind.nodes.push(s, p);
      BANDS.forEach((b, i) => { const f = ctx.createBiquadFilter(), g = ctx.createGain(); f.type = 'bandpass'; f.frequency.value = b[0]; f.Q.value = b[2]; g.gain.value = 0; s.connect(f).connect(g).connect(p); wind.f.push({ f, g, b, c, i }); wind.nodes.push(f, g); });
    }
    // Air past the ball when it is quick. A separate path, because it belongs to the ball and not the world.
    speedF = ctx.createBiquadFilter(); speedF.type = 'bandpass'; speedF.Q.value = .55; speedF.frequency.value = 400; speedG = ctx.createGain(); speedG.gain.value = 0;
    wind.src[0].connect(speedF).connect(speedG).connect(dest); wind.nodes.push(speedF, speedG);
  }

  function place(next, now) {
    if (next === id) return;
    if (bed) { bed.stop(.9); const b = bus; bed.src.addEventListener('ended', () => b.disconnect()); }
    id = next; const p = PLACES[id] ?? PLACES.estuary;
    bus = ctx.createGain(); bus.gain.setValueAtTime(0, now); bus.gain.linearRampToValueAtTime(1, now + 3); bus.connect(dest);
    bed = voices.play(p.bed[0], bus, { loop: true, lufs: p.bed[1], must: true, offset: rand() * 9 });
    timers = p.calls.map((c) => now + c[2] * (.3 + rand() * .7));
  }

  function tick(now) {
    const p = PLACES[id]; if (!p) return;
    p.calls.forEach((c, i) => {
      if (now < timers[i]) return;
      timers[i] = now + c[2] + rand() * (c[3] - c[2]);
      const pan = (rand() - .5) * 1.5, name = c[0][rand() * c[0].length | 0], o = { lufs: c[1] - rand() * 5, lp: c[4] * (.8 + rand() * .4), pan, rate: (c[6] ?? 1) * (.94 + rand() * .12) };
      // Far away: mostly room, little direct sound.
      voices.play(name, send, { ...o, lufs: o.lufs + 7 * c[5] }); voices.play(name, dest, { ...o, lufs: o.lufs - 4 });
      if (id === 'canyon') voices.play(name, send, { ...o, lufs: o.lufs - 5, at: now + .7 + rand() * .5, lp: 900, pan: -pan });
    });
  }

  /** pull 0..1, wake 0..1, speed in m/s */
  function update(dt, now, pull, wk, speed) {
    t += dt;
    // A breath in is slower than letting go.
    breath += (clamp(pull, 0, 1) - breath) * (1 - Math.exp(-dt / (pull > breath ? .5 : .9))); wake += (clamp(wk, 0, 1) - wake) * (1 - Math.exp(-dt / .8));
    if (now - last < .05) return; last = now;
    if (!wind.src.length) { if (!bank.has('air')) return; startWind(); }
    const gust = .55 + .3 * Math.sin(t * .37) + .22 * Math.sin(t * .91 + 1.3) + .16 * Math.sin(t * 2.13 + .4);
    for (const { f, g, b, c, i } of wind.f) {
      const w = Math.sin(t * (.21 + i * .083) + i * 2.1 + c * .8) * .6 + Math.sin(t * (.57 + i * .11) + c * 1.7) * .4;
      f.frequency.setTargetAtTime(b[0] * Math.pow(2, b[1] * (w * .5 + wake * .45 + breath * .25)), now, .15);
      const br = breath * breath * dB(-20.5) * b[3] * (.75 + .25 * w), we = Math.pow(wake, 1.5) * dB(-1) * b[4] * clamp(gust + .25 * w, .15, 1.5);
      g.gain.setTargetAtTime(br + we, now, .12);
    }
    const s = clamp((speed - 5) / 15, 0, 1.3); speedF.frequency.setTargetAtTime(380 + 900 * s, now, .12); speedG.gain.setTargetAtTime(s * s * dB(-10.5), now, .12);
  }
  return {
    place, tick, update, get id() { return id; },
    dispose() { bed?.stop(.01); bus?.disconnect(); for (const s of wind.src) s.stop(); for (const n of [...wind.nodes, wind.out, ws]) n.disconnect(); },
  };
}
