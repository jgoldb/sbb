// What is on screen while the ball is rolling. update() runs every frame, so each reading remembers what it last
// showed and leaves the DOM alone until that changes.
import { h, markup, int, clamp, fig } from './dom.js';
import { float, feather, barbPath, pauseMark, viewMark, mapMark } from './glyphs.js';
import { createMinimap } from './minimap.js';

const KNOTS = 1.94384; // 1 unit is 1 metre, so units per second are metres per second
const TOP = 44;
const URGENT = 10;
/** Upper limit in knots of each Beaufort force from 0. */
const FORCE = [[1, 'Calm'], [4, 'Light air'], [7, 'Light breeze'], [11, 'Gentle breeze'], [17, 'Moderate breeze'], [22, 'Fresh breeze'], [28, 'Strong breeze'], [34, 'Near gale'], [41, 'Gale'], [48, 'Severe gale'], [56, 'Storm'], [64, 'Violent storm'], [Infinity, 'Hurricane']];
const force = (kn) => FORCE.findIndex(([top]) => kn < top);

/** Calls set(value) only when value differs from last time. */
const watch = (set) => { let last; return (v) => { if (v !== last) { set(v, last); last = v; } }; };
const text = (el) => watch((v) => { el.textContent = v; });
const shown = (el) => watch((v) => { el.hidden = !v; });

export function createHud({ act, sound, state }) {
  // Clock. Each digit has its own fixed cell, so the figures never jitter as they run.
  const cells = [0, 1, 2].map(() => h('span', { class: 'cell' }));
  const tenth = h('span', { class: 'cell' });
  const left = h('i');
  const clock = h('div', { class: 'hud-clock', role: 'timer', 'aria-label': 'Time left' },
    h('div', { class: 'clock-figures' }, h('span', { class: 'clock-seconds' }, cells, h('span', { class: 'clock-tenth' }, '.', tenth))),
    h('div', { class: 'clock-line' }, left));

  const day = h('div', { class: 'hud-dayno' }), name = h('div', { class: 'hud-name' }), score = h('div', { class: 'hud-score' });
  const place = h('div', { class: 'hud-place' }, day, name, score);

  const got = h('span', { class: 'big' }), total = h('span', { class: 'of' });
  const quill = feather();
  const feathers = h('div', { class: 'hud-feathers' }, quill, got, total);
  const floats = h('div', { class: 'hud-lives', role: 'img' });
  const tally = h('div', { class: 'hud-tally' }, feathers, floats);

  const barb = markup('<svg class="barb" viewBox="-1 0 46 16" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.500" stroke-linecap="round" stroke-linejoin="round"/></svg>');
  const knots = h('span', { role: 'img' }), kn = h('span', { class: 'big' }, knots), wind = h('span', { class: 'hud-force' });
  const index = h('i', { class: 'scale-index' });
  const scale = h('div', { class: 'scale' }, index);
  FORCE.slice(0, 9).forEach(([top], i) => {
    const from = i ? FORCE[i - 1][0] : 0;
    scale.append(h('b', { style: `left:${(from / TOP) * 100}%` }));
    if (i > 2) scale.append(h('span', { style: `left:${((from + Math.min(top, TOP)) / 2 / TOP) * 100}%` }, i));
  });
  const speed = h('div', { class: 'hud-speed' }, h('div', { class: 'speed-read' }, barb, kn, h('span', { class: 'unit' }, 'kn'), wind), scale);

  const map = createMinimap();
  const pause = h('button', { type: 'button', class: 'hud-pause', 'aria-label': 'Pause', onclick: () => act('pause') }, pauseMark());
  // Letting go of the focus at once: Space and arrows belong to the game.
  const tool = (action, key, pad, label, title, mark) => h('button', { type: 'button', class: 'hud-tool', 'aria-label': title, onclick: (e) => { e.currentTarget.blur(); act(action); } },
    mark, h('kbd', { class: 'on-keys' }, key), h('kbd', { class: 'on-pad' }, pad), h('span', null, label));
  const tools = h('div', { class: 'hud-tools' }, tool('view', 'C', 'Y', 'View', 'Change the view', viewMark()), tool('map', 'M', 'Back', 'Map', 'See the whole course', mapMark()));
  const stick = h('div', { class: 'stick', 'aria-hidden': 'true' }, h('i'));
  const hint = h('p', { class: 'hud-hint', hidden: true, role: 'status' });
  const call = h('div', { class: 'call', 'aria-live': 'assertive' });
  const fps = h('div', { class: 'hud-fps', hidden: true });
  const el = h('div', { class: 'hud', 'data-state': 'off' }, h('div', { class: 'hud-scrim' }), place, clock, tally, speed, map.el, stick, hint, call, fps, pause, tools);

  // Setters
  const setInt = watch((v) => { const s = String(v).padStart(3, ' '); cells.forEach((c, i) => { const d = s[i].trim(); if (c.textContent !== d) { c.textContent = d; c.hidden = !d; } }); });
  const setTenth = text(tenth);
  const setLeft = watch((v) => { left.style.transform = `scaleX(${v / 400})`; });
  const setUrgent = watch((v) => clock.classList.toggle('urgent', v));
  const setSecond = watch((v, was) => {
    if (v > URGENT || v < 1 || !(was > v)) return;
    sound('tick');
    clock.classList.remove('beat'); void clock.offsetWidth; clock.classList.add('beat');
  });
  const setDay = text(day), setName = text(name), setScore = text(score), hasScore = shown(score);
  const setGot = watch((v, was) => { got.textContent = v; if (was !== undefined && Number(v) > Number(was)) { quill.classList.remove('took'); void quill.getBoundingClientRect(); quill.classList.add('took'); } });
  const setTotal = text(total);
  const setLives = watch((n) => {
    floats.replaceChildren();
    floats.hidden = n == null;
    if (n == null) return;
    floats.setAttribute('aria-label', `${n} ${n === 1 ? 'float' : 'floats'} left`);
    if (n <= 5) for (let i = 0; i < n; i++) floats.append(float({ lines: 3 }));
    else floats.append(float({ lines: 3 }), h('span', { class: 'big' }, n));
  });
  const setKn = watch((v) => fig(v, knots)), setWind = text(wind);
  const setBarb = watch((v) => barb.firstElementChild.setAttribute('d', barbPath(v)));
  const setIndex = watch((v) => { index.style.transform = `translateX(${v / 4}px)`; });
  let scaleWidth = 0;
  new ResizeObserver(() => { scaleWidth = scale.clientWidth; }).observe(scale);

  // Frame rate: averaged, because a figure that changes every frame cannot be read.
  let frames = 0, since = 0;
  function countFrame(given) {
    fps.hidden = !state.settings.showFps;
    if (fps.hidden) return;
    const now = performance.now();
    frames++;
    if (now - since > 500) { fps.textContent = `${Math.round(given ?? (frames * 1000) / (now - since))} fps`; since = now; frames = 0; }
  }

  let hinting = null, movedFor = 0, lastFrame = 0, callTimer = 0;
  const GENTLY = { keyboard: 'Hold Shift to lean gently. It helps on narrow ground.', mouse: 'Drag only a little to lean gently. With the keys, hold Shift.', touch: 'Drag only a little to lean gently.', gamepad: 'Push the stick only a little to lean gently.' };
  const ROOST = 'No bell here, and nothing to lose. Gather what you can before the time is up.';
  const HINTS = {
    keyboard: 'Lean the world with W A S D or the arrow keys. The ball runs downhill.',
    mouse: 'Lean the world with W A S D, or hold the mouse button and drag. The ball runs downhill.',
    touch: 'Drag anywhere to lean the world. The ball runs downhill.',
    gamepad: 'Lean the world with the left stick. The ball runs downhill.',
  };

  return {
    el,
    setState(s) { el.dataset.state = s; },
    begin({ map: outline, hint: wantHint } = {}) {
      if (outline) map.setOutline(outline);
      if (wantHint === undefined) return; // back from a pause: leave the line as it was
      hint.hidden = !wantHint;
      hinting = wantHint ? ({ gently: GENTLY, roost: { keyboard: ROOST } }[wantHint] ?? HINTS) : null; movedFor = 0; lastFrame = performance.now();
    },
    /** 'ready' stays until 'go'; 'go' clears itself. null removes either. */
    call(which) {
      clearTimeout(callTimer);
      if (!which) { call.replaceChildren(); return; }
      call.replaceChildren(h('div', { class: `call-${which}` }, h('i'), h('strong', null, which === 'ready' ? 'Ready' : 'Go')));
      if (which === 'go') callTimer = setTimeout(() => call.replaceChildren(), 1100);
    },
    update(d) {
      const t = Math.max(0, d.time ?? 0), whole = Math.floor(t + 1e-6);
      setInt(whole); setTenth(String(Math.floor((t - whole) * 10 + 1e-6)));
      setLeft(Math.round(clamp(t / (d.limit || 60), 0, 1) * 400));
      setUrgent(t <= URGENT); setSecond(Math.ceil(t));
      setDay(d.roost ? 'Roost' : d.day == null ? '' : `Day ${d.day}`); setName(d.name ?? '');
      hasScore(d.score != null); if (d.score != null) setScore(int(d.score));
      setGot(d.feathers ?? 0); setTotal(d.feathersTotal ? `of ${d.feathersTotal}` : '');
      setLives(d.lives ?? null);
      const k = Math.max(0, d.speed ?? 0) * KNOTS, shownKn = Math.round(k);
      setKn(shownKn); setWind(FORCE[force(shownKn)][1]); setBarb(Math.round(k / 5) * 5);
      setIndex(Math.round((Math.min(k, TOP) / TOP) * scaleWidth * 4));
      if (d.minimap) map.draw(d.minimap);
      countFrame(d.fps);
      if (hinting) {
        const words = hinting[state.input] ?? hinting.keyboard;
        if (hint.textContent !== words) hint.textContent = words;
        const now = performance.now();
        if (k > 6) movedFor += Math.min(100, now - lastFrame);
        lastFrame = now;
        if (movedFor > 4000) { hinting = null; hint.hidden = true; } // they have the idea
      }
      if ('stick' in d) drawStick(d.stick);
    },
  };

  /** stick: {x, y, dx, dy} with x, y the CSS pixel where the finger went down and dx, dy -1..1; null when lifted. */
  function drawStick(s) {
    stick.classList.toggle('held', !!s);
    stick.style.transform = s ? `translate(${s.x}px, ${s.y}px)` : '';
    stick.firstElementChild.style.transform = s ? `translate(${s.dx * 2.4}rem, ${s.dy * 2.4}rem)` : '';
  }
}
