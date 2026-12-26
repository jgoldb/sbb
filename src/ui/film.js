// The opening film: a video as large as it fits, and in the black below it the captions, the same ones as in the scenes of the game.
// What is said when comes from src/story/film.js, by the time the video itself shows, so waiting and jumping need no special care.
// The file begins with INTRO seconds of the studio's own intro; the times of the captions count from the first shot after it.
import { h, loop, readingTime } from './dom.js';
import { cutscene } from './screens-play.js';
import { EDIT, LEAD as INTRO, voicesOf } from '../story/film.js';
import { mouth } from '../story/speech.js';

/** Where the film is. null in a build that goes without it (VITE_FILM=none, see tools/single.mjs): then nothing offers it. */
export const FILM = (import.meta.env ?? {}).VITE_FILM === 'none' ? null : { large: 'film/opening.mp4', small: 'film/opening-small.mp4' };

// ---- Captions ---------------------------------------------------------------------------------------------------

const LEAD = 0.4, LINGER = 0.8; // a line is there a moment before its first note, and stays a moment after the last

/** Every caption with its times in the film. It stays until it can have been read but goes at the cut, unless the next shot begins with a silence. */
export const CAPTIONS = EDIT.map((s, i) => {
  const p = voicesOf(s); if (!p) return null;
  const line = s.say.line ?? '', cut = s.start + s.dur, next = EDIT[i + 1], quiet = next ? next.say?.from ?? next.dur : 0;
  const cue = p.cue && { text: p.cue.text, who: p.cue.who, on: s.start + p.cue.from, off: Math.min(cut, s.start + Math.max(p.cue.to + LINGER, p.cue.from + 1.8)) };
  if (!line) return cue && { line, start: s.start, on: cue.on, off: cue.off, cue, spans: [], notes: p.notes };
  const on = s.start + Math.max(0, s.say.from - LEAD), read = Math.max(on + readingTime(line) / 1000, s.start + p.spans.at(-1).to + LINGER, cue?.off ?? 0);
  // Never a gap of a blink before the cut, nor a line that hangs over it by a blink.
  const off = read < cut - 1 ? read : read > cut + 0.4 && quiet >= 1 ? Math.min(read, cut + quiet - LEAD - 0.2) : cut;
  return { line, by: s.say.by, start: s.start, on, off, cue, spans: p.spans, notes: p.notes };
}).filter(Boolean);

const isBird = (w) => w === 'tansy' || w === 'geese', isVoice = (w) => !isBird(w), SILENCE = { line: '', by: undefined, who: null, level: 0, cue: null, cueLevel: 0 };

/** What stands under the picture at second t of the film, who has the word and how loud they are: what the caption of a scene wants to know. */
export function captionAt(t) {
  const c = CAPTIONS.find((x) => t >= x.on && t < x.off); if (!c) return SILENCE;
  const u = t - c.start, heard = c.cue && t >= c.cue.on && t < c.cue.off;
  let who = c.spans[0]?.who ?? null; for (const s of c.spans) if (u >= s.from - 0.1) who = s.who;
  return { line: c.line, by: c.by, who, level: mouth(c.notes, u, isVoice).open, cue: heard ? c.cue.text : null, cueLevel: heard ? mouth(c.notes, u, isBird).open : 0 };
}

// ---- The player -------------------------------------------------------------------------------------------------

const PATIENCE = 6;    // seconds without a new picture before the large file makes way for the small one; the last file has them only while nothing arrives, then the game goes on without the film
const HALTING = 4;     // seconds of waiting, all in all, after which the large file is too large for this line
const AGAIN = INTRO + 6; // sound that arrives during the intro or in the first seconds of the story is worth starting over for
const EARLY = 6;       // on a host that cannot jump, the other file has to start from the beginning: only this early
const AWAKE = 3500;    // milliseconds Skip stays up after the last movement

/**
 * The small file for phones and slow lines, the large one for everybody else; the other one is what is left if the first will not play.
 * How fast the line is (downlink) is not asked: a browser on its first visit has not measured it and says 1.35 on the fastest.
 */
function files() {
  const net = navigator.connection ?? {}, slow = net.saveData || /2g|3g/.test(net.effectiveType ?? '');
  const phone = matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 500;
  return slow || phone ? [FILM.small, FILM.large] : [FILM.large, FILM.small];
}

/** data: {volume: 0..1}. Tells the game with 'film' {at: 'start' | 'shown' | 'over', why?: 'ended' | 'skip' | 'broken'}. */
export function film(ctx, d) {
  // The caption box of the scenes, with its Skip: here only the bars round it are different.
  const captions = cutscene({ ...ctx, act: () => { if (chosen || performance.now() - woke > 250) finish('skip'); } }, { line: '' }), foot = captions.el.querySelector('.foot-bar'), skip = foot.querySelector('.skip');
  skip.append(h('kbd', { 'aria-hidden': 'true' }, 'Esc'));
  const video = h('video', { playsinline: true, preload: 'auto', disablepictureinpicture: true, disableremoteplayback: true, tabindex: '-1', 'aria-label': 'The opening film' });
  const note = h('p', { class: 'film-note', role: 'status' }), el = h('section', { class: 'screen film', 'aria-label': 'The opening' }, video, foot, note);
  const list = files(); let n = 0;
  let over = false, started = false, told = false, shown = 0; // shown: seconds that have really been on the screen
  let silent = false, refused = false;                       // the browser wants to be touched first: before there is sound, or before anything moves
  let last = -1, still = 0, idle = 0, waited = 0, painted = 0; // still: seconds without a new picture; idle: and without anything arriving either; waited: all in all
  let jumps = false;                                         // whether this host lets a film be entered in the middle: without range requests it cannot
  let until = 0, woke = 0, asked = -1e9, chosen = false;     // Skip: up until when, since when, when a key last asked for it, whether it was reached with Tab

  video.volume = Math.min(1, d.volume) ** 1.6; video.muted = !(d.volume > 0); // the curve of the game's own mixer

  function load(at = 0) { video.src = list[n]; if (at > 0.5) video.addEventListener('loadedmetadata', () => { video.currentTime = at; }, { once: true }); go(); }
  function go() {
    if (over || document.hidden) return;
    video.play().then(() => { if (!started) { started = true; ctx.act('film', { at: 'start' }); } }, (e) => {
      if (over || e.name !== 'NotAllowedError') return; // a file that will not play is seen to by 'error' and by the watch below
      if (video.muted) { refused = true; return; }
      silent = video.muted = true; go();
    });
  }
  /** Is there another file, and can it go on from here? Nobody should see the film begin again in the middle of it. */
  const other = () => n + 1 < list.length && (jumps || last < EARLY);
  /** That file is no good. The other one, from the same place; without another, on to the game. */
  function fail() { still = idle = waited = 0; if (other()) { n++; load(Math.max(0, last)); } else finish('broken'); }
  /** A line that is too slow for the large file may carry the small one, never the other way round. */
  function wait() {
    if (list[n] === FILM.large && list[n + 1] === FILM.small && other()) { if (still > PATIENCE || (waited > HALTING && last > 0)) fail(); } else if (idle > PATIENCE) finish('broken');
  }
  function finish(why) { if (over) return; over = true; ctx.act('film', { at: 'over', why }); }

  /** The first touch brings the sound and nothing else. Returns true when it was used up. */
  function touch() {
    if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return false; // Escape and some pads do not count as one
    if (refused) { refused = silent = false; video.muted = !(d.volume > 0); go(); return true; }
    if (video.paused && started && !video.ended) { go(); return true; }                     // stopped by a media key
    if (!silent) return false;
    silent = video.muted = false; if (video.currentTime < AGAIN) video.currentTime = 0;
    go(); return true;
  }

  function awake() { const now = performance.now(); if (!el.classList.contains('awake')) { woke = now; el.classList.add('awake'); } until = now + AWAKE; }
  function doze() { el.classList.remove('awake'); chosen = false; if (document.activeElement === skip) skip.blur(); }
  /** One key shows Skip, and only the next one can use it. */
  function ask() { awake(); asked = performance.now(); }
  const again = () => performance.now() - asked < AWAKE;

  const paint = (t) => { const c = captionAt(t - INTRO); captions.update({ line: c.line, by: c.by }); captions.voice(c); painted = performance.now(); };
  const byFrame = 'requestVideoFrameCallback' in video, onFrame = (_, m) => { if (over) return; paint(m.mediaTime); video.requestVideoFrameCallback(onFrame); };
  if (byFrame) video.requestVideoFrameCallback(onFrame);

  const words = () => {
    const touching = ctx.state.input === 'touch', press = (a) => `${touching ? 'Tap' : 'Press any key'} ${a}`;
    return refused ? press('to begin') : silent ? press('for sound') : started && video.paused && !video.ended ? press('to go on') : still > 1.5 ? 'Waiting for the picture' : '';
  };
  const stop = loop((dt) => {
    const now = performance.now(), t = video.currentTime;
    if (video.readyState) { const s = video.seekable; jumps = s.length > 0 && s.end(s.length - 1) > video.duration - 1; }
    if (t !== last) { if (last >= 0) shown += Math.min(0.5, Math.max(0, t - last)); last = t; still = idle = 0; if (!byFrame || now - painted > 250) paint(t); } else if (!video.paused && !video.ended) { still += dt; idle += dt; waited += dt; }
    if (still > 0.3) { const c = captionAt(t - INTRO); captions.voice({ ...c, level: 0, cueLevel: 0 }); } // the picture waits, so nobody is speaking
    if (!told && shown > 2) { told = true; ctx.act('film', { at: 'shown' }); }
    const say = words(); if (note.textContent !== say) note.textContent = say;
    if (ctx.reduced() || refused || still > 1.5 || chosen) awake(); else if (now > until) doze();
    wait();
  });

  video.addEventListener('ended', () => finish('ended'));
  video.addEventListener('error', () => { if (!over) fail(); });
  video.addEventListener('progress', () => { idle = 0; }); // something has arrived
  const onHide = () => { if (document.hidden) video.pause(); else if (!refused) go(); };
  document.addEventListener('visibilitychange', onHide);
  el.addEventListener('pointermove', (e) => { if (e.pointerType !== 'mouse' || e.movementX || e.movementY) awake(); });
  el.addEventListener('click', (e) => { if (!e.target.closest('.skip') && !touch()) awake(); });
  skip.addEventListener('pointerleave', () => { if (!chosen) skip.blur(); });
  awake(); load();

  return {
    el,
    /** plain: false for keys that are no answer to "any key", like Shift. Returns true when the browser should not act on it too. */
    key(e, plain) {
      if (e.key === 'Tab') { touch(); ask(); chosen = true; if (document.activeElement === skip) return false; skip.focus(); return true; }
      if (!plain) return false;
      if (e.repeat) return true;
      if (chosen && (e.key === 'Enter' || e.key === ' ')) skip.click();
      else if (e.key === 'Escape') { if (again()) finish('skip'); else ask(); } else if (!touch()) ask();
      return true;
    },
    pad(k) { if (touch()) return; if (again() && (k === 'ok' || k === 'back')) finish('skip'); else { ask(); skip.focus(); } },
    back() { finish('skip'); },
    destroy() {
      over = true; stop(); document.removeEventListener('visibilitychange', onHide);
      const v = video.volume; // the sound leaves with the picture; on a busy machine the first t can lie before nought
      loop((dt, t) => { video.volume = v * Math.min(1, Math.max(0, 1 - t / 0.24)); if (t < 0.24) return true; video.pause(); video.removeAttribute('src'); video.load(); return false; });
    },
  };
}
