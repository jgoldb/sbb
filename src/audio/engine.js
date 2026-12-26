// Everything that needs a clock, wired together. Runs the same on a live AudioContext and on an OfflineAudioContext,
// which is how dev/audio.html measures the real mix instead of a copy of it.
import { clamp, dB, rng } from './dsp.js';
import { createVoices, stereo } from './voices.js';
import { createRoller } from './roller.js';
import { createAmbience, placeSounds } from './ambience.js';
import { createMusic } from './music.js';
import { makeRoom } from './room.js';
import { IMPACT_OF } from './recipes-fx.js';
import { surfaceOf } from './recipes-roll.js';
import { voicesFor, VOICE_LEVEL } from './recipes-voice.js';

const FLOORS = { estuary: ['limestone', 'timber', 'slate', 'iron', 'brass', 'rope'], canyon: ['sandstone', 'terracotta', 'sand', 'timber', 'copper', 'rope'], storm: ['basalt', 'ice', 'steel', 'iron', 'marble', 'brass'] };
const COMMON = ['impact.stone', 'impact.timber', 'impact.metal', 'impact.brass'].flatMap((n) => [0, 1, 2].map((i) => `${n}.${i}`)).concat(['flick.0', 'flick.1', 'flick.2', 'flick.3', 'flick.many', 'glint', 'band.0', 'band.1', 'bumper.0', 'bumper.1', 'tick.0', 'tick.1', 'button', 'whoosh', 'crumble.0', 'crumble.1', 'ui.move', 'ui.ok', 'ui.back', 'ui.no', 'ui.page', 'creak.0', 'creak.1', 'creak.2', 'hammer', 'bird.kingfisher.go', 'bird.kingfisher.goal', 'bird.kingfisher.fall']);
const roll = (s) => [0, 1, 2, 3].map((b) => `roll.${s}.${b}`);

/** What a world needs, most urgent first. */
export function soundsFor(id) {
  const f = FLOORS[id] ?? FLOORS.estuary;
  return [...COMMON.filter((n) => n.startsWith('ui')), ...placeSounds(id), ...roll(f[0]), ...COMMON, `bell.${id}`, ...f.slice(1).flatMap(roll), ...(id === 'storm' ? ['ice', 'shatter'] : id === 'canyon' ? ['sand'] : []).flatMap((n) => (n === 'shatter' ? n : [0, 1, 2].map((i) => `impact.${n}.${i}`))), 'bell.great', ...voicesFor(id)];
}
const MAKEUP = 2.8, ROOM_GAIN = { estuary: 1, canyon: 1, storm: 1 };
// Feathers climb these steps of the world's scale (semitones above A5's nearest tonic).
const LADDER = { estuary: [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24], canyon: [0, 3, 5, 7, 10, 12, 15, 17, 19, 22, 24], storm: [0, 2, 3, 7, 8, 12, 14, 15, 19, 20, 24] };
const TONIC = { estuary: -7, canyon: -5, storm: -10 }; // D5, E5, B4 against the baked A5

export function createEngine(ctx, bank, score, { destination = ctx.destination, seed = 1 } = {}) {
  const rand = rng(seed), gain = (v = 1) => { const g = ctx.createGain(); g.gain.value = v; return g; };
  // ---- Mixer. sfx + place -> duck -> |            music -> duck -> pause filter -> | -> sum -> cut below 28 Hz -> master -> limiter -> soft ceiling
  const sfx = gain(), air = gain(), sfxVol = gain(), airDuck = gain(), musicBus = gain(), musicDuck = gain(), musicVol = gain(), musicLp = ctx.createBiquadFilter(), hold = gain(), sum = gain(), hp = ctx.createBiquadFilter(), lim = ctx.createDynamicsCompressor(), comp = gain(), ceil = ctx.createWaveShaper(), master = gain(), send = gain(), wet = gain(1);
  for (const n of [musicLp, hp, lim, master]) stereo(n);
  musicLp.type = 'lowpass'; musicLp.frequency.value = 16000; musicLp.Q.value = -3; hp.type = 'highpass'; hp.frequency.value = 28;
  lim.threshold.value = -7; lim.ratio.value = 14; lim.knee.value = 6; lim.attack.value = .003; lim.release.value = .18;
  // The spec makes the compressor add make-up gain, (1 / gain at 0 dBFS) ^ 0.6. Take it off again so quiet sounds pass unchanged.
  comp.gain.value = dB(-MAKEUP);
  // Last resort: straight up to 0.8, then bends so that it can never pass 0.97.
  const N = 2049, curve = new Float32Array(N); for (let i = 0; i < N; i++) { const x = (i / (N - 1) * 2 - 1) * 2, a = Math.abs(x); curve[i] = Math.sign(x) * (a < .8 ? a : .8 + .17 * Math.tanh((a - .8) / .17)); } ceil.curve = curve;
  const ceilIn = gain(.5);
  sfx.connect(sfxVol); air.connect(airDuck).connect(sfxVol); sfxVol.connect(hold).connect(sum);
  musicBus.connect(musicDuck).connect(musicLp).connect(musicVol).connect(sum);
  sum.connect(hp).connect(master).connect(lim).connect(comp).connect(ceilIn).connect(ceil).connect(destination); // volume before the limiter, so no setting can clip
  // Interface sounds skip the pause gate: menus are used while the world is stopped.
  const uiVol = gain(), uiBus = gain(); uiBus.connect(uiVol).connect(sum);
  // ---- One room for every sound but the music, which was recorded in its own. Swapped with a cross-fade when the world changes.
  const sfxSend = gain(1), sendVol = gain(1); send.connect(sendVol).connect(sfxSend).connect(wet); wet.gain.value = 1;
  let room = null, roomId = '';
  function setRoom(id) {
    if (id === roomId) return; roomId = id; const now = ctx.currentTime, c = ctx.createConvolver(), g = gain(0); c.buffer = makeRoom(id, ctx.sampleRate); wet.connect(c).connect(g).connect(sum);
    g.gain.setTargetAtTime(ROOM_GAIN[id] ?? 1, now, .5);
    if (room) { const o = room; o.g.gain.setTargetAtTime(0, now, .4); retired.push({ at: now + 3, off: () => { wet.disconnect(o.c); o.c.disconnect(); o.g.disconnect(); } }); }
    room = { c, g };
  }
  const retired = [];

  const voices = createVoices(ctx, bank), rolls = gain(), far = gain(.12);
  rolls.connect(sfx); rolls.connect(far).connect(send);
  const roller = createRoller(ctx, bank, voices, rolls), place = createAmbience(ctx, bank, voices, air, send, rand), music = createMusic(ctx, score, musicBus);

  let world = 'estuary', mood = 0, species = 'kingfisher', paused = false, duckK = 0, lastTick = ctx.currentTime, lastUpdate = -9, streak = 0, streakAt = -9, lastTickSec = -1, st = {}, tickN = 0;
  const cool = new Map();
  /** True at most once per `gap` seconds for each key. */
  const ready = (key, gap) => { const now = ctx.currentTime; if (now - (cool.get(key) ?? -99) < gap) return false; cool.set(key, now); return true; };
  /** Dry plus a share of the room. */
  function hit(name, lufs, o = {}) { const v = voices.play(name, sfx, { ...o, lufs }); if (v && o.wet) { const g = gain(o.wet); v.nodes[v.nodes.length - 1].connect(g); g.connect(send); v.nodes.push(g); } return v; }

  function duckFor(sec, amount) { const now = ctx.currentTime, g = musicDuck.gain; g.cancelScheduledValues(now); g.setTargetAtTime(dB(-amount) * dB(-12 * duckK), now, .06); g.setTargetAtTime(dB(-12 * duckK), now + sec, 1.2); }

  function impact(e, k) {
    const v = clamp((e.speed ?? 6) * k, 0, 24); if (v < .9) return;
    const key = 'impact'; // allow a harder knock through the gate early, never a stream of small ones
    if (!ready(key, .075) && v < (impact.last ?? 0) * 1.5) return; if (!ready('impact!', .03)) return; impact.last = v;
    const kind = IMPACT_OF[e.mat] ?? 'stone', x = clamp(Math.log2(v) / Math.log2(22), 0, 1.05), lufs = -40 + 23 * x, pan = (e.pan ?? 0) * .5;
    hit(`impact.${kind}.${rand() * 3 | 0}`, lufs, { rate: .94 + rand() * .12, lp: 700 + v * 420, pan, wet: .16 });
    if (v > 5.5 && kind !== 'sand' && kind !== 'rope') hit(`band.${rand() * 2 | 0}`, lufs - 13 + Math.min(4, (v - 5.5) * .4), { rate: .97 + rand() * .06, pan, wet: .3 });
  }
  function bird(when, delay = 0) { const s = ['kingfisher', 'robin', 'goldfinch'].includes(species) ? species : 'kingfisher'; hit(`bird.${s}.${when}`, when === 'goal' ? -31 : -33, { at: ctx.currentTime + delay, rate: .98 + rand() * .04, wet: .35, pan: (rand() - .5) * .3 }); }
  function feather(e) {
    const now = ctx.currentTime, many = (e.worth ?? 1) >= 10 || e.bunch, L = LADDER[world], base = TONIC[world];
    streak = now - streakAt < 2.2 ? streak + 1 : 0; streakAt = now;
    // Up the ladder, then rock between the top steps rather than going on for ever.
    const step = streak < L.length ? streak : L.length - 1 - (streak % 3), semis = (i) => Math.pow(2, (base + L[clamp(i, 0, L.length - 1)]) / 12);
    if (many) { hit('flick.many', -28, { rate: .95, wet: .2 }); [0, 2, 3, 5].forEach((i, n) => hit('glint', -33 - n, { at: now + .05 + n * .085, rate: semis(i + Math.min(3, step)), wet: .6, pan: (n - 1.5) * .15 })); return; }
    if (!ready('feather', .035)) return;
    hit(`flick.${rand() * 4 | 0}`, -32, { rate: .92 + rand() * .16, wet: .15 }); hit('glint', -37, { at: now + .015, rate: semis(step), wet: .5 });
  }
  function goal(e) {
    const now = ctx.currentTime, great = e.great || e.greatbell || e.bell === 'great' || e.flag === 'greatbell' || ['sallow-light', 'kite-stair', 'halcyon'].includes(e.stage), rate = { estuary: 1, canyon: 1.122, storm: .84 }[world];
    if (great) {
      hit('bell.great', -15, { rate, wet: .35, must: true }); hit('bell.great', -20, { at: now + 3.6, rate, wet: .5, must: true, lp: 2600 });
      duckFor(5, 9); echo('bell.great', rate, 1.9, -36);
    } else { const gale = e.gale || e.kind === 'gale'; hit(`bell.${world}`, -18, { rate: gale ? .749 : 1, wet: .3, must: true }); if (gale) hit(`bell.${world}`, -22, { at: now + .42, wet: .4, must: true }); duckFor(2, 6); echo(`bell.${world}`, gale ? .749 : 1, 1.15, -37); }
    bird('goal', great ? 1.6 : .75);
  }
  /** A bell coming back off something a long way away. */
  function echo(name, rate, delay, lufs) { const at = ctx.currentTime; for (let i = 0; i < (world === 'canyon' ? 3 : 1); i++) voices.play(name, send, { at: at + delay * (1 + i * .8), rate, lufs: lufs + 6 - i * 6, lp: 1000 - i * 200, pan: i % 2 ? -.6 : .6 }); }

  const EVENTS = {
    impact, goal, feather,
    greatbell: () => goal({ great: true }),
    bumper(e, k) { if (ready('bumper', .09)) hit(`bumper.${rand() * 2 | 0}`, clamp(-27 + (e.speed ?? 9) * .5 * k, -30, -19), { rate: .95 + rand() * .1, wet: .15, pan: (e.pan ?? 0) * .5 }); },
    button() { if (ready('button', .1)) hit('button', -26, { wet: .3 }); },
    crumble() { if (ready('crumble', .12)) hit(`crumble.${rand() * 2 | 0}`, -27, { rate: .88 + rand() * .24, wet: .25 }); },
    creak(e, k) { if (ready('creak', .5)) hit(`creak.${rand() * 3 | 0}`, -36 + 4 * clamp(k, 0, 1), { rate: .8 + rand() * .35, wet: .3, pan: e.pan ?? (rand() - .5) }); },
    hammer(e, k) { if (ready('hammer', .15)) hit('hammer', -26 + 4 * clamp(k, 0, 1), { rate: .95 + rand() * .1, wet: .4, pan: e.pan ?? 0 }); },
    tick(e, k) { const left = clamp(e.left ?? 6, 0, 10); if (ready('tick', .2)) hit(`tick.${tickN++ & 1}`, -31 + (10 - left) * .5 * k, { wet: .12 }); },
    fall() { hit('whoosh', -26, { wet: .3 }); bird('fall', .12); },
    timeout() { hit('tick.1', -25, { rate: .8, wet: .3 }); hit(`bell.${world}`, -33, { at: ctx.currentTime + .35, rate: .5, lp: 500, wet: .8 }); },
    shatter() { hit('shatter', -15, { wet: .45, must: true }); duckFor(4, 8); },
    go() { bird('go'); hit('tick.0', -32, { wet: .2 }); },
    ready() { hit('tick.1', -34, { wet: .2 }); },
    bird: () => bird('go'),
  };
  const UI = { move: -38, hover: -38, tick: -38, ok: -33, confirm: -33, select: -33, back: -35, cancel: -35, no: -34, error: -34, page: -36, open: -36 };
  const UI_SOUND = { hover: 'move', tick: 'move', confirm: 'ok', select: 'ok', cancel: 'back', error: 'no', open: 'page' };

  setRoom('estuary');
  const api = {
    voices, bank, roller, birdBus: sfx,
    setVolumes(v) { const now = ctx.currentTime, s = (g, x) => { if (x !== undefined) g.gain.setTargetAtTime((clamp(x, 0, 1) / .8) ** 1.6, now, .03); }; s(master, v.master); s(musicVol, v.music); s(sfxVol, v.sfx); s(uiVol, v.sfx); s(sendVol, v.sfx); }, // curved to the ear; 0.8 on every slider is the mix as designed, 1 is 3 dB more
    setSpecies(s) { species = s; },
    setWorld(id, m = 0) { if (!LADDER[id]) id = 'estuary'; world = id; mood = m; setRoom(id); place.place(id, ctx.currentTime); music.setWorld(id, mood); },
    update(dt, s) {
      st = s; lastUpdate = ctx.currentTime; const now = lastUpdate; dt = Math.min(dt, .1);
      roller.update(dt, now, s); place.update(dt, now, s.pull ?? 0, s.wake ?? 0, s.speed ?? 0); music.urgency = s.urgency;
      if (s.timeLeft !== undefined && s.timeLeft <= 10 && s.timeLeft > 0) { const sec = Math.ceil(s.timeLeft); if (sec !== lastTickSec) { lastTickSec = sec; EVENTS.tick({ left: sec }, 1); } } else lastTickSec = -1;
    },
    event(e, k = 1) { const o = typeof e === 'string' ? { type: e } : e; (EVENTS[o.type] ?? (() => {}))(o, k); },
    /** One note of somebody speaking. n: {voice: 'wind' | 'oda' | 'bird' | 'goose', step of the world's scale, shape, amp 0..1, pan, far 0..1} */
    say(n) {
      const L = LADDER[world], v = n.voice === 'bird' ? (['robin', 'goldfinch'].includes(species) ? species : 'kingfisher') : n.voice, far = n.far ?? 0; // the voices are baked on D, seven below the A of the ladder
      hit(`say.${v}.${n.shape}`, VOICE_LEVEL[n.voice] + 20 * Math.log10(clamp(n.amp ?? 1, .1, 1)) - 6 * far, { rate: Math.pow(2, (TONIC[world] + 7 + L[clamp(n.step, 0, L.length - 1)]) / 12), pan: n.pan ?? 0, wet: .22 + .5 * far, ...(far ? { lp: 5000 - 3200 * far } : {}) });
    },
    ui(name) { const s = UI_SOUND[name] ?? (UI[name] ? name : 'move'); if (ready('ui', .03)) voices.play(`ui.${s}`, uiBus, { lufs: UI[name] ?? -38, rate: .97 + rand() * .06 }); },
    music: (cue) => music.start(cue),
    /** 0 = no ducking, 1 = music down 12 dB and the place down 8 dB (captions, menus over play). */
    duck(k) { duckK = clamp(k, 0, 1); const now = ctx.currentTime; musicDuck.gain.cancelScheduledValues(now); musicDuck.gain.setTargetAtTime(dB(-12 * duckK), now, .25); airDuck.gain.setTargetAtTime(dB(-8 * duckK), now, .25); },
    /** The world stops; the music stays, small and behind a door. */
    pause(b) { paused = !!b; const now = ctx.currentTime; hold.gain.setTargetAtTime(paused ? 0 : 1, now, paused ? .05 : .12); musicLp.frequency.setTargetAtTime(paused ? 650 : 16000, now, .15); sfxSend.gain.setTargetAtTime(paused ? 0 : 1, now, .08); },
    /** Called on a timer, whether or not the game is calling update(). */
    tick() {
      const now = ctx.currentTime, dt = Math.min(1, now - lastTick); lastTick = now;
      if (now - lastUpdate > .3 && lastUpdate >= 0) { roller.update(dt, now, { speed: 0, grounded: false }); place.update(dt, now, 0, paused ? 0 : st.wake ?? 0, 0); } // nobody is driving: let the ball fall silent
      if (!paused) place.tick(now);
      music.tick(now, dt);
      for (let i = retired.length - 1; i >= 0; i--) if (now > retired[i].at) retired.splice(i, 1)[0].off();
    },
    stats() { let nodes = 0; for (const v of voices.live) nodes += v.nodes.length; return { voices: voices.size, voiceNodes: nodes, made: voices.made, bankMB: +(bank.bytes() / 1048576).toFixed(1), scoreMB: +(score.bytes() / 1048576).toFixed(1), music: music.playing }; },
    dispose() { music.dispose(); roller.dispose(); place.dispose(); voices.dispose(); for (const n of [sfx, air, sfxVol, airDuck, musicBus, musicDuck, musicVol, musicLp, hold, sum, hp, lim, comp, ceilIn, ceil, master, send, sendVol, sfxSend, wet, rolls, far, uiVol, uiBus, room.c, room.g]) n.disconnect(); },
  };
  return api;
}
