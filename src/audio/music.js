// Plays the recorded score: which piece belongs to which moment, and how one gives way to the next.
// A world has two pieces that take turns. It remembers where it was, so a fall or a bell interrupts the music and does not start it again.
import { clamp, dB, REF } from './dsp.js';

const WORLDS = ['estuary', 'canyon', 'storm'], STINGS = ['clear', 'fail', 'gameover', 'trackclear'];
// LUFS over the whole piece, at volume 0.8. The bells, birds and floors are mixed against these.
const LEVEL = { title: -29, estuary: -31.5, canyon: -31.5, storm: -31.5, cutscene: -32.5, credits: -28, clear: -27.5, fail: -31, gameover: -30, trackclear: -26.5, pressure: -28 };
const OVERLAP = 2.5; // seconds by which a piece comes in over the last notes of the one before
const LATE = { clear: 1.2, fail: .8, gameover: 4, trackclear: 4 }; // a sting that is not there by now has missed its moment

/** The pieces of a cue, in the order they take turns. */
const piecesOf = (cue, world) => (WORLDS.includes(cue) ? [`${cue}-1`, `${cue}-2`] : cue === 'clear' || cue === 'cutscene' ? [`${cue}-${world}`] : cue === 'none' ? [] : [cue]);

export function createMusic(ctx, score, dest) {
  let world = 'estuary', mood = 0, cue = 'none', scene = null, urgency = 0, wanted = 0, pressure = null;
  const marks = new Map(), dying = []; // marks: world -> { i, offset }

  /** One playing of one piece. */
  function play(name, level, { offset = 0, fade = .01 } = {}) {
    const buffer = score.get(name), src = ctx.createBufferSource(), gain = ctx.createGain(), now = ctx.currentTime;
    if (offset > buffer.duration - 8) offset = 0;
    src.buffer = buffer; src.connect(gain).connect(dest);
    gain.gain.value = 0; gain.gain.setTargetAtTime(dB(level - REF), now, fade / 3); // targets, not ramps: a cancelled ramp jumps, and a jump is a click
    src.start(now, offset);
    const p = { name, src, gain, began: now - offset, ends: now - offset + buffer.duration, over: false };
    src.onended = () => { p.over = true; };
    return p;
  }
  const free = (p) => { p.src.onended = null; try { p.src.stop(); } catch { /* ended already */ } p.src.disconnect(); p.gain.disconnect(); };
  function fadeOut(p, tc) { const now = ctx.currentTime; p.gain.gain.cancelScheduledValues(now); p.gain.gain.setTargetAtTime(0, now, tc); dying.push({ p, at: now + tc * 7 }); }

  function close(s, tc) {
    if (!s?.now) return;
    if (WORLDS.includes(s.cue)) marks.set(s.cue, { i: s.i, offset: Math.max(0, ctx.currentTime - s.now.began - 1) }); // a second back, under the fade
    fadeOut(s.now, tc);
  }

  /** Only what may be needed soon stays in memory. */
  function hold() {
    const s = scene, names = new Set(s ? [s.list[s.i], ...(s.next !== undefined ? [s.list[s.next]] : [])] : []);
    if (WORLDS.includes(cue) || STINGS.includes(cue)) { names.add(`${world}-${(marks.get(world)?.i ?? first()) + 1}`); names.add(`clear-${world}`); names.add('fail'); names.add('pressure'); }
    names.delete(undefined); score.hold([...names]);
  }
  /** The first piece of a world belongs to its early light, the second to what comes after. */
  const first = () => (mood < .5 ? 0 : 1);

  function start(name) {
    const sting = STINGS.includes(name);
    if (name === cue && !sting) return; // asking again for what is already playing changes nothing
    const old = scene; close(old, sting ? .35 : .8); scene = null; cue = name;
    if (WORLDS.includes(name)) world = name;
    const list = piecesOf(name, world);
    if (list.length) {
      const m = WORLDS.includes(name) ? marks.get(name) ?? { i: first(), offset: 0 } : { i: 0, offset: 0 };
      scene = { cue: name, list, i: m.i, offset: m.offset, fade: sting ? .01 : old ? 2 : m.offset ? 2.5 : .3, sting, asked: ctx.currentTime, now: null, next: undefined };
    }
    hold(); begin();
  }
  /** Starts the piece of the present scene as soon as it is there. */
  function begin() {
    const s = scene; if (!s || s.now || s.done) return;
    if (s.sting && ctx.currentTime - s.asked > LATE[s.cue]) { s.done = true; return; }
    const name = s.list[s.i]; if (score.get(name)) s.now = play(name, LEVEL[s.cue], s); else score.load(name);
  }

  /** Under time pressure a low pulse gathers over the piece. It follows urgency at once. */
  function press() {
    const on = WORLDS.includes(cue) && urgency > .05;
    if (on && !pressure && score.get('pressure')) pressure = play('pressure', -80);
    if (!pressure) return;
    if (!on || pressure.over) { fadeOut(pressure, .15); pressure = null; } else pressure.gain.gain.setTargetAtTime(dB(LEVEL.pressure - REF) * clamp(urgency * 1.1, 0, 1), ctx.currentTime, .2);
  }

  return {
    start, get cue() { return cue; },
    /** For the test bench: what is sounding and from where. */
    get playing() { return scene?.now && !scene.now.over ? { name: scene.now.name, at: ctx.currentTime - scene.now.began } : null; },
    setWorld(id, m = 0) { if (WORLDS.includes(id)) world = id; mood = clamp(m, 0, 1); },
    set urgency(v) { wanted = clamp(v || 0, 0, 1); },
    tick(now, dt) {
      urgency += (wanted - urgency) * (1 - Math.exp(-dt / .5));
      for (let i = dying.length - 1; i >= 0; i--) if (now > dying[i].at) free(dying.splice(i, 1)[0].p);
      begin(); press();
      const s = scene; if (!s?.now) return;
      if (s.sting) { if (s.now.over) { free(s.now); s.now = null; s.done = true; } return; } // then only the place is heard, until the player goes on
      const left = s.now.ends - now;
      if (left < 20 && s.next === undefined) { s.next = (s.i + 1) % s.list.length; hold(); }
      if (left < OVERLAP && !score.get(s.list[s.next])) score.load(s.list[s.next]); // still on its way: silence until it is here
      else if (left < OVERLAP) { dying.push({ p: s.now, at: s.now.ends + .1 }); s.i = s.next; s.next = undefined; s.now = play(s.list[s.i], LEVEL[s.cue]); hold(); }
    },
    dispose() { for (const p of [scene?.now, pressure, ...dying.map((d) => d.p)]) if (p) free(p); scene = pressure = null; dying.length = 0; },
  };
}
