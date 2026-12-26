/**
 * The whole interface of Super Bird Ball: plain DOM and CSS over the 3D canvas.
 *
 *   import { createUI } from './ui/index.js';
 *   const ui = createUI(document.querySelector('#ui'), { story, on });   // story = the module namespace of story.js
 *
 * METHODS
 *   ui.show(name, data)   Show a screen (list below). Calling it again for the same screen updates cutscene and boot in place.
 *   ui.hud(data)          Once per frame while playing. Cheap: the DOM is touched only when a shown value changes.
 *   ui.toast(text)        One quiet line near the top for three seconds, or as long as it takes to read. Not over the title, whose name is there.
 *   ui.view(name)         Says which camera view was switched to. Replaces the last one still showing.
 *   ui.pins(list)        Every frame while 'map' is up: names on the picture, [{x, y (0..1 across and down), words}].
 *   ui.voice({who, level, cue, cueLevel})   Every frame of a story scene: who has the word, how loud they are (0..1), and a sound that is not words.
 *   ui.back()             Same as Escape: closes a sub-screen, resumes from pause, skips a cutscene.
 *   ui.nav(dir)           Gamepad: 'up' | 'down' | 'left' | 'right' | 'ok' | 'back' | 'pause'. Send one call per press (add your own repeat).
 *   ui.settings(values)   Set values without opening the screen, e.g. the saved ones at start-up (reducedMotion and showFps act at once).
 *   ui.setInput(kind)     'keyboard' | 'mouse' | 'touch' | 'gamepad': picks the wording of hints. Noticed automatically in most cases.
 *   ui.screen             Name of the current screen; 'hud' while playing.
 *   ui.readingTime(text)  Milliseconds a caption should stay up. Use it as a floor for intro and cutscene lines.
 *   ui.dispose()
 *
 * SCREENS (every field is optional unless marked *)
 *   boot       {progress* 0..1, note: 'Building the sea'}
 *   film       {volume 0..1}                 the opening film with its captions, src/ui/film.js. Plays by itself, looks after keys, pads, skipping and
 *              files that will not play, and tells the game with 'film' how far it has come. It does not go away by itself: show what comes next.
 *   title      {film: bool, late: bool, news}  any key, click or tap → 'confirm' {screen:'title'}, then the menu opens by itself. film: offers to
 *              watch the opening. late: somebody may still be tapping from the screen before. news: a sentence above the buttons
 *   menu       {hasContinue, summary: 'The Long Ground, day 26, 3 floats', film: bool, at: 'film' (begin at that entry)}
 *   tracks     {progress: {beginner: {cleared: 3, best: 41200, total?: 8}, advanced: {...}, expert: {...}}}
 *   practice   {best: {slipway: {time: 23.41}, 'reed-bed': {feathers: 31}}, seen: {calmOpen: true}, finished: {beginner: true}, at: 'ferry'}
 *              seen and finished open the scenes on the way and at the end; at: where the list opens
 *   settings   {values: {quality, master 0..1, music 0..1, sfx 0..1, tiltSense 0.5..1.5, cameraTilt 0..1, reducedMotion, showFps, species}}
 *   howto, credits   {}
 *   pause      {stage: {day, name, roost?}, practice: bool, roost: bool}
 *   map        {day, name, roost?}   over the overview of the course, which the game draws. The picture under it takes the drags. Closing it sends 'resume'.
 *   cutscene   {line, by: a key of SPEAKERS in story/speech.js, skippable (default true), title: bool (shows the wordmark in the picture)}
 *              Call again for each shot. line '' clears the caption; leaving line out keeps it. Follow with ui.voice every frame.
 *   intro      {track: 'beginner', day*, name*, line*, index (from 0), count, roost?}
 *   ready      as 'hud'. "Ready" stays until 'go'.      go  {} "Go" clears itself; ui.screen is 'hud' from here on
 *   hud        {map: Float32Array [x1,z1,x2,z2, ...] stage metres, hint: 'lean' | 'gently' | 'roost'}
 *              hint goes away by itself once the player has got the ball moving. Pass map with 'ready' or 'hud', once per stage.
 *   clear      {time* seconds taken, timeBonus, featherBonus, speedBonus, score (running total after the bonuses), best (previous best
 *               time), isBest, skip (extra days carried), id* (for the bell line), name, practice: bool, last: bool (last day of the track), ahead: 'day' | 'roost'}
 *   roost      {id*, name*, got*, total*, all, extra (floats), gained (points), best, isBest, practice, end, ahead}   after a bonus stage
 *   fell, timeout    {lives} floats left after this one. Leave lives out in practice. No button: time it yourself (about 1.6 s);
 *              Enter, click or tap sends 'retry' to hurry it along.
 *   gameover   {continues (left; undefined = no limit), day}      counts down 10 s, then sends 'quit'
 *   trackclear {track*, score, feathers, time (seconds, whole track), isBest, stages?: [{id, time, carried (flown over by a gale gate)}]}
 *   none       {} hides everything
 *
 * ui.hud(data)
 *   {time (seconds left), limit, speed (units/s; shown as knots and a Beaufort force), feathers, feathersTotal, lives (null hides them),
 *    score (null hides it), day, name, fps?, stick?: {x, y, dx, dy} | null,
 *    minimap: {ball: [x, z], yaw (camera yaw in RADIANS, 0 faces -Z, positive left), goals: [[x, z, 'bell' | 'gale'], ...]}}
 *   stick draws the virtual stick under the finger: x, y = CSS pixels where the touch began, dx, dy = -1..1. null puts it back to rest.
 *
 * ACTIONS sent to on(action, payload)
 *   start {track} · practice {id} · continue {from: 'menu' | 'gameover'} · pause · view · map · resume · retry · leave (a roost) · quit · skip · next
 *   setting {key, value} (live, on every change) · species {name} (sent as well as setting) · replayStory {id: 'calmOpen'}
 *   watch            play the opening film (title and menu)
 *   film {at: 'start' | 'shown' | 'over', why: 'ended' | 'skip' | 'broken'}    the film moves; has been on the screen for two seconds; is over (broken: no file goes on)
 *   confirm {screen: 'title' | 'credits'}   first user gesture on the title, good for audio.unlock(); or credits closed when nothing is behind them
 *   open {screen}    the interface is about to open one of its own screens (menu, tracks, practice, settings, howto, credits).
 *                    Return a data object to refresh what it shows; return nothing and it reuses the data from last time.
 *   sound {name}     'move' | 'ok' | 'back' | 'tick' (last ten seconds, continue countdown) | 'count' (score line lands)
 *
 * After 'resume' the interface puts the HUD back itself. For everything else the game decides what to show next.
 * KEYS: while the HUD is up only Escape, P, C and M are read, and nothing is ever stopped from reaching the game.
 */
import '@fontsource-variable/besley/wght.css';
import '@fontsource-variable/newsreader/opsz.css';
import './style.css';
import { h, readingTime } from './dom.js';
import { createHud } from './hud.js';
import { focusables, move, adjust } from './focus.js';
import * as menuScreens from './screens-menu.js';
import * as playScreens from './screens-play.js';
import { practice } from './screen-practice.js';
import { film } from './film.js';

export { readingTime };
export const DEFAULT_SETTINGS = menuScreens.DEFAULTS;

const { DEFAULTS, ...menus } = menuScreens;
const BUILD = { ...menus, ...playScreens, practice, film };
const SUB = new Set(['tracks', 'practice', 'settings', 'howto', 'credits']); // these can be backed out of
const OVER_PLAY = new Set(['pause', 'map', 'fell', 'timeout']); // the HUD stays behind these
const DIRS = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', KeyW: 'up', KeyS: 'down', KeyA: 'left', KeyD: 'right' };
const NOT_ANY_KEY = /^(F\d+|Tab|Shift|Control|Alt|AltGraph|Meta|CapsLock|NumLock|ScrollLock|PrintScreen|Audio.*|Media.*|Browser.*|ContextMenu|Dead|Unidentified)$/;
const LEAVE_MS = 280;

export function createUI(rootEl, { story, on = () => {} }) {
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const state = { settings: { ...DEFAULTS }, input: matchMedia('(pointer: coarse)').matches ? 'touch' : 'keyboard' };
  const last = {}, remembered = {}, stack = [];
  let name = 'none', cur = null;

  const act = (action, payload = {}) => on(action, payload);
  const sound = (n) => on('sound', { name: n });
  const reduced = () => calm.matches || state.settings.reducedMotion;
  const hud = createHud({ act, sound, state });
  const layer = h('div', { class: 'layer' });
  const toasts = h('div', { class: 'toasts', role: 'status' });
  const root = h('div', { class: 'sbb' }, hud.el, layer, toasts);
  rootEl.append(root);

  const ctx = {
    story, state, sound, reduced,
    go: (screen) => open(screen),
    back,
    applySetting,
    leaveTitle() { act('confirm', { screen: 'title' }); if (name === 'title') open('menu'); },
    /** Rebuild a screen in place, keeping focus on the control that asked for it. */
    redraw(screen, focus) { mount(screen, { ...last[screen], ...act('open', { screen }) }, { quiet: true }); layer.lastElementChild.querySelector(focus)?.focus(); },
    act(action, payload) {
      act(action, payload);
      if (action === 'resume' && (name === 'pause' || name === 'map')) show('hud');
    },
  };

  function applySetting(key, value) {
    state.settings[key] = value;
    root.classList.toggle('calm', reduced());
  }
  const onCalm = () => root.classList.toggle('calm', reduced());
  calm.addEventListener('change', onCalm); onCalm();

  function setInput(kind) {
    if (state.input === kind && root.dataset.input) return;
    state.input = kind;
    root.dataset.input = kind;
  }
  setInput(state.input);

  // ---- Screens ----

  function unmount(quiet) {
    if (!cur) return;
    const old = cur;
    cur = null;
    old.destroy?.();
    if (quiet) { old.el.remove(); return; }
    old.el.classList.add('leaving');
    old.el.inert = true;
    setTimeout(() => old.el.remove(), LEAVE_MS);
  }

  function mount(screen, data = {}, { quiet = false, restore = false } = {}) {
    if (cur && name !== 'none') remembered[name] = focusables(cur.el).indexOf(document.activeElement);
    unmount(quiet);
    name = screen;
    cur = BUILD[screen](ctx, data);
    if (quiet) cur.el.classList.add('still');
    layer.append(cur.el);
    cur.mounted?.(); // the dial needs its size, and arrow keys need the words in place, before the first key press
    if (cur.click) cur.el.addEventListener('click', cur.anyKey);
    const list = focusables(cur.el);
    const target = (restore && list[remembered[screen]]) || cur.el.querySelector('[data-first]') || list[0];
    // On touch nothing should look chosen before it is tapped, so the heading takes the focus for screen readers.
    const heading = cur.el.querySelector('h1[tabindex]');
    // In a story scene any key turns the page, so Skip must not look chosen either. The film sees to it by itself.
    const to = screen === 'cutscene' || screen === 'film' ? null : state.input === 'touch' ? heading ?? target : target ?? heading;
    // Inside another page the browser refuses focus until the first click, and says so in the console.
    if (to) { if (window === window.top || document.hasFocus()) to.focus({ preventScroll: true }); }
    else document.activeElement?.blur?.();
  }

  function show(screen, data = {}) {
    data ??= {};
    if (screen === 'hud' || screen === 'ready' || screen === 'go' || screen === 'none') {
      stack.length = 0;
      unmount();
      if (screen !== 'go') hud.begin(data);
      // Coming back from pause must not wipe a "Go" that is still fading.
      if (screen !== 'hud') hud.call(screen === 'none' ? null : screen);
      name = screen === 'none' ? 'none' : 'hud';
      hud.setState(screen === 'none' ? 'off' : 'on');
      if (root.contains(document.activeElement)) document.activeElement.blur(); // Space and arrows belong to the game now
      return;
    }
    if (!BUILD[screen]) throw new Error(`ui.show: no screen called "${screen}"`);
    last[screen] = { ...data };
    if (name === screen && cur?.update) { cur.update(data); return; }
    if (SUB.has(screen)) { if (name !== screen && (name === 'menu' || name === 'pause' || SUB.has(name))) stack.push(name); } else stack.length = 0;
    hud.call(null); toasts.querySelector('.view')?.remove();
    mount(screen, data);
    frame(screen);
  }

  const frame = (screen) => hud.setState(OVER_PLAY.has(screen) ? (screen === 'pause' || screen === 'map' ? 'dim' : 'on') : 'off');

  /** Opens one of the interface's own screens, asking the game for fresh data first. */
  function open(screen, { returning = false } = {}) {
    const fresh = on('open', { screen });
    if (name === screen) return; // the game answered by showing it itself
    const data = { ...last[screen], ...(fresh && typeof fresh === 'object' && !fresh.then ? fresh : null) };
    if (!returning) { show(screen, data); return; }
    last[screen] = data;
    mount(screen, data, { restore: true });
    frame(screen);
  }

  function back() {
    if (!cur) return;
    if (cur.back) { cur.back(); return; }
    if (stack.length) { open(stack.pop(), { returning: true }); return; }
    if (name === 'credits') { act('confirm', { screen: 'credits' }); return; }
    if (SUB.has(name)) open('menu', { returning: true });
  }

  function toast(text, cls) {
    const up = cls ? 1200 : Math.max(3000, readingTime(text));
    const t = h('p', cls ? { class: cls } : null, text);
    toasts.append(t);
    setTimeout(() => t.classList.add('out'), up);
    setTimeout(() => t.remove(), up + 500);
  }

  // ---- Input ----

  const inScreen = () => cur && cur.el.contains(document.activeElement) && document.activeElement.matches('button, input');

  function press() {
    if (cur.anyKey) { cur.anyKey(); return; }
    if (inScreen()) document.activeElement.click();
    else (cur.el.querySelector('[data-first]') ?? cur.el.querySelector('button:not([hidden])'))?.click();
  }

  function step(dir) {
    if (inScreen() && (dir === 'left' || dir === 'right') && adjust(document.activeElement, dir === 'left' ? -1 : 1)) return;
    if (inScreen() && (dir === 'left' || dir === 'right') && cur.sideways?.(dir === 'left' ? -1 : 1)) { sound('move'); return; }
    const was = document.activeElement;
    if (move(cur.el, dir) && document.activeElement !== was) sound('move');
    else if (dir === 'up' || dir === 'down') scrollBy(dir); // nothing to move to: let a long pane scroll
  }
  const scrollBy = (dir) => cur.el.querySelector('.pane')?.scrollBy({ top: dir === 'up' ? -120 : 120, behavior: reduced() ? 'auto' : 'smooth' });

  /** The title goes on at any key. Only the arrows look for the button, and only Enter, Space or the pad's first button presses it. */
  function onTitle(dir, ok) {
    const b = cur.el.querySelector('button'), on = b && document.activeElement === b;
    if (b && dir) { (on ? cur.el.querySelector('h1') : b).focus({ preventScroll: true }); sound('move'); } else if (on && ok) b.click(); else cur.anyKey();
  }

  function onKey(e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (!cur) {
      if (name === 'hud' && !e.repeat && (e.key === 'Escape' || e.code === 'KeyP')) act('pause');
      else if (name === 'hud' && !e.repeat && (e.code === 'KeyC' || e.code === 'KeyM')) { setInput('keyboard'); sound('ok'); act(e.code === 'KeyC' ? 'view' : 'map'); }
      return;
    }
    if (!NOT_ANY_KEY.test(e.key)) setInput('keyboard');
    if (cur.key) { if (cur.key(e, !NOT_ANY_KEY.test(e.key))) e.preventDefault(); return; }
    if (name === 'title') { if (!e.repeat && !NOT_ANY_KEY.test(e.key)) { e.preventDefault(); onTitle(e.key.startsWith('Arrow'), e.key === 'Enter' || e.key === ' '); } return; }
    if (e.key === 'Escape' || (e.code === 'KeyP' && (name === 'pause' || name === 'map')) || (e.code === 'KeyM' && name === 'map')) { e.preventDefault(); if (!e.repeat) { sound('back'); back(); } return; }
    if (e.key === 'Enter' || e.key === ' ') {
      // Handled here rather than by the browser so that a key held down from the last screen cannot press a button on this one.
      e.preventDefault();
      if (!e.repeat) press();
      return;
    }
    const dir = DIRS[e.code];
    if (dir) { e.preventDefault(); step(dir); }
  }
  // Buttons fire on Space key-up natively; the press was already handled on key-down.
  const onKeyUp = (e) => { if (cur && e.key === ' ' && inScreen()) e.preventDefault(); };

  const onPointer = (e) => setInput(e.pointerType === 'touch' ? 'touch' : 'mouse');
  // With a mouse, what you point at is what is chosen, so there is never a second highlight.
  const onHover = (e) => {
    if (e.pointerType !== 'mouse' || (!e.movementX && !e.movementY)) return;
    setInput('mouse');
    const b = e.target.closest?.('button');
    if (b && !b.disabled && cur?.el.contains(b) && document.activeElement !== b) { b.focus({ preventScroll: true }); sound('move'); }
  };
  const onClick = (e) => {
    const b = e.target.closest?.('button');
    if (b) sound(b.classList.contains('back') ? 'back' : 'ok');
  };
  window.addEventListener('keydown', onKey);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('pointerdown', onPointer);
  root.addEventListener('pointermove', onHover);
  root.addEventListener('click', onClick, true);

  return {
    show, back, setInput, readingTime,
    hud(data) { hud.update(data); },
    nav(dir) {
      setInput('gamepad');
      if (!cur) { if (name === 'hud' && dir === 'pause') act('pause'); return; }
      if (cur.pad) { cur.pad(dir); return; }
      if (name === 'title') { onTitle(DIR_NAMES.has(dir), dir === 'ok'); return; }
      if (dir === 'pause') { if (name === 'pause' || name === 'map') ctx.act('resume'); return; }
      if (dir === 'map' && name === 'map') { sound('back'); back(); return; }
      if (dir === 'ok') press();
      else if (dir === 'back') { sound('back'); back(); } else if (DIR_NAMES.has(dir)) step(dir);
    },
    toast(text) { toast(text); },
    pins(list) { cur?.pins?.(list); },
    voice(v) { cur?.voice?.(v); },
    view(text) { toasts.querySelector('.view')?.remove(); toast(text, 'view'); },
    settings(values) { for (const [k, v] of Object.entries(values)) applySetting(k, v); },
    get screen() { return name; },
    dispose() {
      unmount(true);
      window.removeEventListener('keydown', onKey); window.removeEventListener('keyup', onKeyUp); window.removeEventListener('pointerdown', onPointer);
      calm.removeEventListener('change', onCalm);
      root.remove();
    },
  };
}
const DIR_NAMES = new Set(['up', 'down', 'left', 'right']);
