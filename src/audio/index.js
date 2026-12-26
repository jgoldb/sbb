// createAudio(): the one door into the sound of the game. The sounds are made in code, see recipes-*.js; the music is recorded, see score.js.
//
// The browser will not let a page sound until the player touches something, so nothing is opened before unlock().
// Until then this object remembers what was asked (world, cue, volumes, ducking) and does it the moment it can.
// One-shot events that arrive while blocked are dropped, not saved up.
import { createBank } from './bank.js';
import { createEngine, soundsFor } from './engine.js';
import { createScore } from './score.js';

export function createAudio() {
  const Ctx = globalThis.AudioContext ?? globalThis.webkitAudioContext, want = { volumes: { master: .8, music: .8, sfx: .8 }, world: null, mood: 0, cue: 'none', duck: 0, paused: false, species: 'kingfisher' };
  let ctx = null, eng = null, timer = 0, dead = false, hidden = false, sleep = 0, bank = null, score = null;
  try { bank = createBank(); score = createScore(); score.load('title'); } catch { /* no Web Audio here: every call below is then a no-op */ }
  let ready = bank && globalThis.AudioBuffer ? bank.queue(soundsFor('estuary')) : Promise.resolve();
  const live = () => eng && ctx.state === 'running' && !hidden;

  function open() {
    if (eng || dead || !Ctx || !bank) return;
    try { ctx = new Ctx({ latencyHint: 'interactive' }); eng = createEngine(ctx, bank, score, { seed: (Math.random() * 1e9) | 0 }); } catch (e) { console.info('audio unavailable:', e.message); ctx?.close?.(); ctx = eng = null; return; }
    eng.setVolumes(want.volumes); eng.setSpecies(want.species); if (want.world) eng.setWorld(want.world, want.mood); eng.duck(want.duck); eng.pause(want.paused); eng.music(want.cue);
    // The score and the ambience keep their own time, so they go on in menus where nobody calls update().
    timer = setInterval(() => { if (live()) eng.tick(); }, 50);
  }
  /** Call from any click or key. Safe to call as often as you like. */
  function unlock() {
    if (dead) return Promise.resolve(false);
    open(); if (!ctx) return Promise.resolve(false);
    if (ctx.state !== 'running' && !hidden) return ctx.resume().then(() => true, () => false); // also brings back iOS after a phone call
    return Promise.resolve(true);
  }
  function onHide() {
    hidden = document.hidden; if (!ctx) return; clearTimeout(sleep);
    if (hidden) sleep = setTimeout(() => { if (hidden && ctx) ctx.suspend().catch(() => {}); }, 60); else ctx.resume().catch(() => {});
  }
  const GESTURES = ['pointerdown', 'pointerup', 'touchend', 'keydown'], doc = globalThis.document;
  // Listen for ourselves as well, so a forgotten unlock() cannot leave the game silent.
  if (doc) { for (const g of GESTURES) doc.addEventListener(g, unlock, { capture: true, passive: true }); doc.addEventListener('visibilitychange', onHide); hidden = doc.hidden; }

  return {
    unlock,
    /** Resolves when the first world's sounds are made. Nothing breaks if you do not wait. */
    get ready() { return ready; },
    /** 0..1 each; any may be left out. */
    setVolumes(v) { Object.assign(want.volumes, v); eng?.setVolumes(v); },
    setWorld(id, mood = 0) {
      if (id !== want.world && bank) { ready = bank.queue(soundsFor(id), true); const keep = new Set(soundsFor(id)); bank.drop((n) => n.startsWith('roll.') && !keep.has(n)); } // floors are the big ones: 2.4 MB each
      want.world = id; want.mood = mood; eng?.setWorld(id, mood);
    },
    /** Start making a world's sounds before it is needed, e.g. while its track card is up. */
    prepare(id) { return bank ? bank.queue(soundsFor(id)) : Promise.resolve(); },
    /** Every frame while playing. st: {speed, grounded, mat, air, rolling, pull 0..1, wake 0..1, urgency 0..1, pan?, timeLeft?} */
    update(dt, st) { if (live()) eng.update(dt, st); },
    /** A sim event, or its name. intensity scales the force of knocks. */
    event(e, intensity = 1) { if (live() && e) eng.event(e, intensity); },
    /** One note of a voice in the story; see engine.js. */
    say(n) { if (live()) eng.say(n); },
    ui(name) { if (live()) eng.ui(name); },
    /** title estuary canyon storm cutscene clear fail gameover trackclear credits none */
    music(cue) { want.cue = ['clear', 'fail', 'gameover', 'trackclear'].includes(cue) && !live() ? 'none' : cue; eng?.music(want.cue); },
    duck(k) { want.duck = k; eng?.duck(k); },
    pause(b) { want.paused = b; eng?.pause(b); },
    setSpecies(s) { want.species = s; eng?.setSpecies(s); },
    stats: () => ({ state: ctx?.state ?? 'closed', ...eng?.stats() }),
    dispose() {
      dead = true; clearInterval(timer); clearTimeout(sleep);
      if (doc) { for (const g of GESTURES) doc.removeEventListener(g, unlock, { capture: true }); doc.removeEventListener('visibilitychange', onHide); }
      eng?.dispose(); bank?.dispose(); score?.dispose(); ctx?.close().catch(() => {}); eng = ctx = null;
    },
  };
}
