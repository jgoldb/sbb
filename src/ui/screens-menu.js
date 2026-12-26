// Screens you sit in: boot, title, menus, tables, settings. Each builder takes (ctx, data) and returns
// {el, update?(data), destroy?(), back?()}. ctx = {story, act, go, back, sound, state, reduced}.
import { h, markup, loop, clamp, int, fig } from './dom.js';
import { float, controls, leanPlate } from './glyphs.js';
import { dialMenu } from './dial.js';
import { DEFAULTS as GAME_DEFAULTS } from '../game/save.js';

const NAME = 'Super Bird Ball';
export const DEFAULTS = GAME_DEFAULTS.settings;

const head = (text, more) => h('header', { class: 'head' }, h('h1', { tabindex: '-1' }, text), more);
/** The part of a screen that may scroll when the window is too small for it. The heading and the buttons stay outside. */
const pane = (...inside) => h('div', { class: 'pane' }, inside);
const backButton = (ctx, label = 'Back') => h('button', { type: 'button', class: 'btn quiet back', onclick: () => ctx.back() }, label);

// ---- Boot -------------------------------------------------------------------------------------------------------

/** A barometer that climbs from Stormy to Very dry as things load. The needle eases to the true progress and never goes back. */
export function boot(ctx, data) {
  const WORDS = ['Stormy', 'Rain', 'Change', 'Fair', 'Very dry'];
  const A0 = -120, A1 = 120;
  const at = (r, deg) => { const a = ((deg - 90) * Math.PI) / 180; return [r * Math.cos(a), r * Math.sin(a)]; };
  let ticks = '', words = '';
  for (let i = 0; i <= 80; i++) {
    const deg = A0 + (i / 80) * (A1 - A0), long = i % 20 === 0, mid = i % 10 === 0;
    const [x0, y0] = at(150, deg), [x1, y1] = at(long ? 166 : mid ? 161 : 156, deg);
    ticks += `M${x0.toFixed(2)} ${y0.toFixed(2)}L${x1.toFixed(2)} ${y1.toFixed(2)}`;
  }
  WORDS.forEach((w, i) => {
    const deg = A0 + (i / 4) * (A1 - A0);
    // Words past the horizontal are set the other way up so none of them reads upside down.
    const under = Math.abs(deg) > 100, r = under ? 133 : 122;
    const [ax, ay] = at(r, under ? deg + 40 : deg - 40), [bx, by] = at(r, under ? deg - 40 : deg + 40);
    words += `<path id="bw${i}" d="M${ax} ${ay}A${r} ${r} 0 0 ${under ? 0 : 1} ${bx} ${by}"/><text><textPath href="#bw${i}" startOffset="50%">${w}</textPath></text>`;
  });
  const face = markup(`<svg class="boot-dial" viewBox="-176 -176 352 300" aria-hidden="true">
    <path class="ring" d="M${at(150, A0).join(' ')}A150 150 0 1 1 ${at(150, A1).join(' ')}"/><path class="ticks" d="${ticks}"/><g class="words">${words}</g>
    <g class="needle"><path class="needle-body" d="M-2.400 34L-0.600 -146H0.600L2.400 34Z"/><path class="needle-tip" d="M-1.150 -112L-0.700 -146H0.700L1.150 -112Z"/><circle r="26" cy="0" class="hub-ring"/><circle r="5.500" class="hub"/></g></svg>`);
  const needle = face.querySelector('.needle'), note = h('p', { class: 'boot-note' });
  const el = h('section', { class: 'screen boot', role: 'progressbar', 'aria-label': 'Loading', 'aria-valuemin': 0, 'aria-valuemax': 100 }, face, h('h1', { class: 'boot-name' }, NAME), note);
  let goal = 0, now = 0, vel = 0;
  const stop = loop((dt) => {
    vel += ((goal - now) * 90 - vel * 15) * dt;
    now += vel * dt;
    needle.setAttribute('transform', `rotate(${(A0 + clamp(now, 0, 1.01) * (A1 - A0)).toFixed(2)})`);
  });
  const update = (d) => {
    goal = Math.max(goal, clamp(d.progress ?? 0, 0, 1));
    el.setAttribute('aria-valuenow', Math.round(goal * 100));
    note.textContent = d.note ?? 'Loading';
  };
  update(data);
  return { el, update, destroy: stop };
}

// ---- Title ------------------------------------------------------------------------------------------------------

/** The wordmark stands on a rule that leans with the pointer, and a glass float rolls along it: the game, before the game. */
export function title(ctx, d) {
  const ball = float({ lines: 8 }), band = ball.querySelector('.float-band');
  const rail = h('div', { class: 'title-rail', 'aria-hidden': 'true' }, ball);
  const lean = h('div', { class: 'title-lean' }, h('h1', { class: 'wordmark', tabindex: '-1', 'data-first': true, 'aria-label': NAME }, NAME.split(' ').map((w) => h('span', { 'aria-hidden': 'true' }, w))), rail);
  const press = h('p', { class: 'press' }, ctx.state.input === 'touch' ? 'Tap to begin' : 'Press any key');
  // The rest of the title is one large button, so this one keeps its click to itself; and what the mouse has only passed over must not answer to "any key".
  const watch = d.film && h('button', { type: 'button', class: 'btn quiet watch', onclick: (e) => { e.stopPropagation(); if (!early()) ctx.act('watch'); }, onpointerleave: () => lean.firstChild.focus({ preventScroll: true }) }, 'Watch the opening');
  const el = h('section', { class: 'screen title', 'aria-label': NAME }, lean, h('div', { class: 'title-foot' }, d.news && h('p', { class: 'news', role: 'status' }, d.news), press, watch));
  const since = performance.now(), early = () => d.late && performance.now() - since < 600;

  let aim = null, angle = 0, x = 0.5, v = 0;
  const point = (e) => { aim = (e.clientX / innerWidth - 0.5) * 2; };
  el.addEventListener('pointermove', point);
  const pose = () => {
    const w = rail.clientWidth, d = ball.clientWidth || 1;
    lean.style.transform = `rotate(${angle.toFixed(3)}deg)`;
    ball.style.transform = `translateX(${(x * (w - d)).toFixed(1)}px)`;
    band.setAttribute('transform', `rotate(${((x * (w - d)) / (d * 0.417) * 57.3).toFixed(1)})`);
  };
  let stop = () => {};
  if (ctx.reduced()) { angle = -1.6; x = 0.04; requestAnimationFrame(pose); } else {
    stop = loop((dt, t) => {
      // Before the pointer has moved, the rule sways by itself.
      const want = aim === null ? Math.sin(t * 0.55) * 1.9 : aim * 2.6;
      angle += (want - angle) * Math.min(1, dt * 2.6);
      v = (v + Math.sin((angle * Math.PI) / 180) * 9 * dt) * (1 - 0.12 * dt);
      x += v * dt;
      if (x < 0 || x > 1) { x = clamp(x, 0, 1); v *= -0.28; }
      pose();
    });
  }
  const begin = () => { if (!early()) ctx.leaveTitle(); };
  el.addEventListener('click', begin);
  return { el, destroy: stop, anyKey: begin };
}

// ---- Dial menus: main and pause ---------------------------------------------------------------------------------

export function menu(ctx, d) {
  const items = [
    d.hasContinue && { label: 'Continue', sub: d.summary, pick: () => ctx.act('continue', { from: 'menu' }) },
    { label: d.hasContinue ? 'New journey' : 'Set out', pick: () => ctx.go('tracks') },
    { label: 'Practice a day', pick: () => ctx.go('practice') },
    { label: 'How to play', pick: () => ctx.go('howto') },
    { label: 'Settings', pick: () => ctx.go('settings') },
    d.film && { label: 'Watch the opening', pick: () => ctx.act('watch'), film: true },
    { label: 'Credits', pick: () => ctx.go('credits') },
  ].filter(Boolean);
  (items.find((i) => i.film && d.at === 'film') ?? items[0]).first = true;
  const dial = dialMenu(items, { label: 'Main menu', reduced: ctx.reduced, centre: 0.57 });
  const el = h('section', { class: 'screen menu side-scrim' }, h('h1', { class: 'menu-mark', tabindex: '-1' }, NAME), dial.el, keyHint(ctx, 'Choose with the arrows, then Enter'));
  return { el, mounted: dial.layout, destroy: dial.destroy };
}

export function pause(ctx, d) {
  const dial = dialMenu([
    { label: 'Carry on', pick: () => ctx.act('resume'), first: true },
    d.roost && !d.practice ? { label: 'Leave the roost', sub: 'You keep what you have', pick: () => ctx.act('leave') } : { label: 'Start again', sub: d.practice || d.lives == null ? null : d.lives === 1 ? 'Costs your last float' : 'Costs a float', pick: () => ctx.act('retry') },
    { label: 'How to play', pick: () => ctx.go('howto') },
    { label: 'Settings', pick: () => ctx.go('settings') },
    { label: d.practice ? 'List of days' : 'Main menu', pick: () => ctx.act('quit') },
  ], { label: 'Paused', reduced: ctx.reduced });
  const s = d.stage ?? {};
  const el = h('section', { class: 'screen menu pause side-scrim dim', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Paused' },
    h('header', { class: 'pause-head' }, h('h1', { tabindex: '-1' }, 'Paused'), s.name && h('p', null, `${s.roost ? 'Roost' : `Day ${s.day}`}, ${s.name}`)), dial.el);
  return { el, mounted: dial.layout, destroy: dial.destroy, back: () => ctx.act('resume') };
}

const keyHint = (ctx, words) => h('p', { class: 'key-hint' }, words);

// ---- Track choice -----------------------------------------------------------------------------------------------

/**
 * One tide per day, rising with the difficulty of the track. The days already rung are inked in; the rest is pencil.
 * Alternate tides are unequal, as real ones are.
 */
function tideCurve(track, days, done, steep) {
  const W = 260, H = 64, N = days * 14;
  const y = (i) => { const u = i / N, k = u * days; const a = (0.3 + 0.7 * u) * steep * (Math.floor(k) % 2 ? 0.72 : 1); return H - 6 - (0.5 - 0.5 * Math.cos(k * Math.PI * 2)) * a * (H - 14); };
  const line = (n) => { let d = ''; for (let i = 0; i <= n; i++) d += `${i ? 'L' : 'M'}${((i / N) * W).toFixed(1)} ${y(i).toFixed(1)}`; return d; };
  const cut = Math.round((done / days) * N), x = ((cut / N) * W).toFixed(1);
  return markup(`<svg class="tide" viewBox="-4 0 268 66" aria-hidden="true" fill="none">
    <path class="tide-base" d="M0 ${H}H${W}"/><path class="tide-all" d="${line(N)}"/>
    ${done ? `<path class="tide-fill" d="${line(cut)}L${x} ${H}L0 ${H}Z"/><path class="tide-done" d="${line(cut)}"/>` : ''}
    ${done < days ? `<circle class="tide-now" cx="${x}" cy="${y(cut).toFixed(1)}" r="3"/>` : ''}</svg>`);
}

export function tracks(ctx, d) {
  const steep = { beginner: 0.42, advanced: 0.7, expert: 1 };
  const rows = Object.values(ctx.story.TRACKS).map((t, i) => {
    const p = d.progress?.[t.id] ?? {}, total = p.total ?? t.days[1] - t.days[0] + 1, done = clamp(p.cleared ?? 0, 0, total);
    return h('button', { type: 'button', class: 'track', role: 'listitem', 'data-first': i === 0, onclick: () => ctx.act('start', { track: t.id }) },
      h('span', { class: 'track-days' }, `${t.days[0]}`, h('small', null, `to ${t.days[1]}`)),
      h('span', { class: 'track-what' }, h('span', { class: 'track-name' }, t.name), h('span', { class: 'track-level' }, t.level, i === 0 && h('em', null, 'Start here')), h('span', { class: 'track-blurb' }, t.blurb)),
      h('span', { class: 'track-tide' }, tideCurve(t.id, total, done, steep[t.id] ?? 0.7), h('small', null, done === total ? 'Every bell rung' : done ? `${done} of ${total} bells rung` : `${total} bells`)),
      h('span', { class: 'track-best' }, p.best ? h('span', { class: 'fig' }, fig(int(p.best))) : h('span', { class: 'none' }, 'No score yet')));
  });
  const el = h('section', { class: 'screen sheet tracks', 'aria-label': 'Choose a track' }, head('Set out', d.summary && h('p', null, `Setting out again ends the journey you are on: ${d.summary}.`)),
    pane(h('div', { class: 'track-heads', 'aria-hidden': 'true' }, h('span', null, 'Days'), h('span', null, 'Track'), h('span', null, 'Tides'), h('span', null, 'Best score')),
      h('div', { class: 'track-list', role: 'list' }, rows)), h('footer', { class: 'foot' }, backButton(ctx)));
  return { el };
}

// ---- Settings ---------------------------------------------------------------------------------------------------

const pct = (v) => `${Math.round(v * 100)}`;
const GROUPS = [
  ['Handling', [
    { key: 'tiltSense', type: 'range', label: 'Lean sensitivity', min: 0.5, max: 1.5, step: 0.01, show: pct, note: 'How far the world leans for the same push. 100 is how the days were built.' },
    { key: 'view', type: 'choice', label: 'Camera', options: [['chase', 'Behind'], ['high', 'High'], ['above', 'From above'], ['close', 'Close']] },
    { key: 'cameraTilt', type: 'range', label: 'Lean of the view', min: 0, max: 1, step: 0.01, show: pct, note: 'How much of the lean you see. Lower it if the horizon makes you queasy.' },
    { key: 'reducedMotion', type: 'switch', label: 'Reduce motion', note: 'Calmer camera moves and no sliding or swinging in the menus.' },
  ]],
  ['Sound', [
    { key: 'master', type: 'range', label: 'Everything', min: 0, max: 1, step: 0.01, show: pct },
    { key: 'music', type: 'range', label: 'Music', min: 0, max: 1, step: 0.01, show: pct },
    { key: 'sfx', type: 'range', label: 'Glass, stone and bells', min: 0, max: 1, step: 0.01, show: pct },
  ]],
  ['Picture', [
    { key: 'quality', type: 'choice', label: 'Quality', options: [['auto', 'Auto'], ['low', 'Low'], ['medium', 'Medium'], ['high', 'High'], ['ultra', 'Ultra']], note: 'If the picture stutters, go down one. The scenery follows at the next day, the bird when you reload.' },
    { key: 'showFps', type: 'switch', label: 'Show frame rate' },
  ]],
  ['In the float', [
    { key: 'species', type: 'choice', label: 'Bird', options: [['kingfisher', 'Kingfisher'], ['robin', 'Robin'], ['goldfinch', 'Goldfinch']] },
  ]],
];

export function settings(ctx, d) {
  Object.assign(ctx.state.settings, d.values);
  const values = ctx.state.settings;
  const set = (key, value) => {
    ctx.applySetting(key, value);
    ctx.act('setting', { key, value });
    if (key === 'species') ctx.act('species', { name: value });
  };
  const row = (s, i) => {
    const id = `set-${s.key}`, note = s.note && h('p', { class: 'note', id: `${id}-note` }, s.note), described = s.note ? `${id}-note` : null;
    if (s.type === 'range') {
      const out = h('output', { for: id }, s.show(values[s.key]));
      const input = h('input', { type: 'range', id, min: s.min, max: s.max, step: s.step, 'data-nudge': (s.max - s.min) / 20, value: values[s.key], 'aria-describedby': described, 'data-first': i === 0 });
      const paint = () => { const v = Number(input.value); out.textContent = s.show(v); input.setAttribute('aria-valuetext', s.show(v)); input.style.setProperty('--at', (v - s.min) / (s.max - s.min)); };
      input.addEventListener('input', () => { paint(); set(s.key, Number(input.value)); });
      paint();
      return h('div', { class: 'set' }, h('label', { for: id }, s.label), h('div', { class: 'ctl' }, input, out), note);
    }
    if (s.type === 'switch') {
      const input = h('input', { type: 'checkbox', role: 'switch', id, checked: !!values[s.key], 'aria-describedby': described });
      const word = h('span', { class: 'word', 'aria-hidden': 'true' });
      const paint = () => { word.textContent = input.checked ? 'On' : 'Off'; };
      input.addEventListener('change', () => { paint(); ctx.sound('ok'); set(s.key, input.checked); });
      paint();
      return h('div', { class: 'set' }, h('label', { for: id }, s.label), h('div', { class: 'ctl' }, h('label', { class: 'switch' }, input, h('i'), word)), note);
    }
    return h('fieldset', { class: 'set', 'aria-describedby': described }, h('legend', null, s.label), h('div', { class: 'ctl choices' }, s.options.map(([value, label]) =>
      h('label', null, h('input', { type: 'radio', name: id, value, checked: values[s.key] === value, onchange: () => { ctx.sound('ok'); set(s.key, value); } }), h('span', null, label)))), note);
  };
  let n = 0;
  const el = h('section', { class: 'screen sheet settings', 'data-linear': true, 'aria-label': 'Settings' }, head('Settings'),
    pane(h('div', { class: 'groups' }, GROUPS.map(([name, list]) => h('section', { class: 'group' }, h('h2', null, name), list.map((s) => row(s, n++)))))),
    h('footer', { class: 'foot' }, backButton(ctx), h('button', { type: 'button', class: 'btn quiet', onclick: () => {
      for (const [k, v] of Object.entries(DEFAULTS)) if (values[k] !== v) set(k, v);
      ctx.redraw('settings', '.foot .btn:last-child');
    } }, 'Restore the defaults')));
  return { el };
}

// ---- How to play, credits ---------------------------------------------------------------------------------------

export function howto(ctx) {
  const ways = [
    ['keyboard', 'Keyboard', 'W A S D or the arrow keys. Hold Shift to lean gently. C changes the view, M shows the whole course, Escape or P pauses.'],
    ['mouse', 'Mouse', 'Hold the button and drag the way you want the world to lean. Let go to level it. View and Map, above the small chart, change the camera and show the whole course.'],
    ['gamepad', 'Gamepad', 'Left stick to lean, a little or a lot. Y changes the view, Back shows the whole course, Start pauses.'],
    ['touch', 'Touch', 'Put a thumb down anywhere and drag. Pause, view and map are at the top right.'],
  ];
  const el = h('section', { class: 'screen sheet howto', 'aria-label': 'How to play' }, head('How to play'),
    pane(h('div', { class: 'howto-top' }, leanPlate(), h('div', { class: 'howto-words' },
      h('p', null, 'You never touch the ball. You lean the world, and the ball runs downhill.'),
      h('p', null, 'Reach the bell before the clock runs out. Time left over is worth points, and so is speed at the bell.'),
      h('p', null, 'Every fall costs a float. Feathers are worth points, and fifty of them give one more float.'),
      h('p', null, 'A green bell with a torn sail is a gale gate: much harder to reach, and it carries you past a day or more.'),
      h('p', null, 'After every fifth day but the last comes a roost: feathers, no bell, and falling is free.'))),
    h('dl', { class: 'ways' }, ways.map(([k, name, words]) => h('div', { 'data-way': k, class: ctx.state.input === k ? 'yours' : null }, h('dt', null, name), controls[k](), h('dd', null, words))))),
    h('footer', { class: 'foot' }, backButton(ctx)));
  el.querySelector('.back').dataset.first = '';
  return { el };
}

export function credits(ctx) {
  const [first, ...rest] = ctx.story.CREDITS;
  const el = h('section', { class: 'screen credits side-scrim', 'aria-label': 'Credits' }, h('div', { class: 'credits-in' }, h('h1', { tabindex: '-1' }, first[0]),
    pane(first[1] && h('p', null, first[1]), h('dl', null, rest.filter(([a]) => a).map(([a, b]) => h('div', null, h('dt', null, a), h('dd', null, b)))),
      rest.filter(([a]) => !a).map(([, b]) => h('p', null, b))), h('footer', { class: 'foot' }, backButton(ctx, 'Back to the menu'))));
  return { el };
}
