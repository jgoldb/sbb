// Screens that sit on top of the running world: captions, the stage card, results. Same shape as screens-menu.js.
import { h, markup, loop, clamp, int, secs, longTime, plural, fig } from './dom.js';
import { float, feather } from './glyphs.js';
import { SPEAKERS, parts } from '../story/speech.js';

const btn = (label, onclick, props) => h('button', { type: 'button', class: 'btn', onclick, ...props }, label);
/** A thin rule that ripples while somebody is speaking and lies flat when they are not. The waves differ, like the voices. */
const WAVES = { wind: 'M0 6 C8 -2 16 -2 24 6 S40 14 48 6', oda: 'M0 6 Q4 -2 8 6 T16 6 T24 6 T32 6 T40 6 T48 6', bird: 'M0 6 L9 6 L12 0 L16 12 L20 0 L24 12 L28 0 L32 12 L36 6 L48 6' };
const trace = (kind) => markup(`<svg class="trace" viewBox="0 0 48 12" preserveAspectRatio="none" aria-hidden="true"><path d="${WAVES[kind]}" vector-effect="non-scaling-stroke"/></svg>`);
const waveOf = (who) => { const v = SPEAKERS[who].voice; return v === 'goose' ? 'bird' : v; };
const ripple = (el, level) => { const v = Math.round(level * 20) / 20; if (el && el.level !== v) { el.level = v; el.style.setProperty('--say', v); } };

export function cutscene(ctx, data) {
  const box = h('div', { class: 'caption', 'aria-live': 'polite' }), heard = h('div', { class: 'heard', 'aria-live': 'polite' });
  const skip = h('button', { type: 'button', class: 'btn quiet skip', onclick: () => ctx.act('skip') }, 'Skip');
  const mark = h('div', { class: 'scene-mark' }, 'Super Bird Ball');
  const el = h('section', { class: 'screen cutscene', 'aria-label': 'Story' }, h('div', { class: 'bar top' }), h('div', { class: 'bar foot-bar' }, heard, box, skip), mark);
  let line, now = null, cue = null;

  /** Restarts nothing, removes nothing: the old line fades under the new one so the eye is never left with a blank. */
  function say(text, by = 'wind') {
    for (const old of box.children) { old.classList.add('out'); setTimeout(() => old.remove(), 450); }
    now = null; if (!text) return;
    const said = parts(text, by), names = [...new Set(said.map((p) => p.who))];
    // Every speaker's name lies in the same place; the one who has the word is shown.
    const plates = Object.fromEntries(names.map((who) => [who, h('span', { class: 'plate-name', 'data-who': who }, trace(waveOf(who)), h('b', null, SPEAKERS[who].name), trace(waveOf(who)))]));
    box.append(h('p', null, h('span', { class: 'speaker' }, Object.values(plates)), said.map((p) => h('span', { class: 'said', 'data-who': p.who }, p.text))));
    now = { plates, who: null }; turn(said[0].who);
  }
  function turn(who) { if (!now?.plates[who] || now.who === who) return; now.who = who; for (const [k, p] of Object.entries(now.plates)) { p.classList.toggle('on', k === who); p.setAttribute('aria-hidden', k !== who); ripple(p, 0); } }
  function hear(text) {
    if (text === cue?.text) return;
    if (cue) { const old = cue.el; old.classList.add('out'); setTimeout(() => old.remove(), 450); cue = null; }
    if (text) { cue = { text, el: h('p', null, trace('bird'), h('span', null, `[${text}]`), trace('bird')) }; heard.append(cue.el); }
  }

  const update = (d) => {
    if (d.line !== undefined && d.line !== line) { line = d.line; hear(null); say(line, d.by); }
    skip.hidden = d.skippable === false;
    mark.classList.toggle('on', !!d.title);
  };
  update(data);
  return {
    el, update, back: () => { if (!skip.hidden) ctx.act('skip'); },
    voice(v) { if (v.who) turn(v.who); ripple(now?.plates[now.who], v.level); hear(v.cue); ripple(cue?.el, v.cueLevel); },
  };
}

export function intro(ctx, d) {
  const track = ctx.story.TRACKS[d.track];
  const el = h('section', { class: `screen intro low-scrim${d.roost ? ' at-roost' : ''}`, 'aria-label': d.roost ? `A roost, ${d.name}` : `Day ${d.day}, ${d.name}` },
    h('div', { class: 'intro-in' },
      d.roost ? h('div', { class: 'intro-day roost' }, h('small', null, 'Roost'), feather()) : h('div', { class: 'intro-day' }, h('small', null, 'Day'), h('span', null, d.day)),
      h('div', { class: 'intro-what' }, h('h1', { tabindex: '-1' }, d.name), h('p', { class: 'line' }, d.line),
        h('div', { class: 'intro-foot' }, track && h('span', null, track.name), d.count && dayTicks(d.index, d.count, d.roost), d.roost && h('span', null, 'Feathers only. Falling costs nothing.'), btn('Begin', () => ctx.act('skip'), { class: 'btn quiet' })))));
  return { el, back: () => ctx.act('skip') };
}

/** Where this day falls in the track: one tick per day, like the edge of a rule. index counts from 0. A roost lies between two: a feather's breadth after the day it follows. */
function dayTicks(index = 0, count, roost) {
  const ticks = Array.from({ length: count }, (_, i) => h('i', { class: i < index || (roost && i === index) ? 'done' : i === index ? 'now' : null }));
  if (roost) ticks.splice(index + 1, 0, h('i', { class: 'now roost' }));
  return h('span', { class: `day-ticks${count > 12 ? ' many' : ''}`, role: 'img', 'aria-label': roost ? `after ${index + 1} of ${count}` : `${index + 1} of ${count}` }, ticks);
}

export function clear(ctx, d) {
  const entry = ctx.story.DAYS[d.id];
  const rows = [['Time left', d.timeBonus], ['Feathers', d.featherBonus], ['Speed at the bell', d.speedBonus], ['Gale gate', d.skipBonus || null]].filter(([, v]) => v != null);
  const figures = rows.map(([label, v]) => ({ v, cell: fig('0'), label }));
  const total = fig('0');
  const sum = rows.reduce((a, [, v]) => a + v, 0), before = (d.score ?? sum) - sum;
  const table = h('dl', { class: 'reckon' }, figures.map((f) => h('div', null, h('dt', null, f.label), h('dd', null, f.cell))), h('div', { class: 'sum' }, h('dt', null, 'Score'), h('dd', null, total)));
  const time = h('p', { class: 'clear-time' }, h('span', { class: 'fig' }, secs(d.time)), h('span', null, ' seconds'),
    d.isBest ? h('strong', null, 'Best time') : d.best != null && h('span', { class: 'was' }, `Best ${secs(d.best)}`));
  const rings = h('div', { class: 'rings', 'aria-hidden': 'true' }, [0, 1, 2, 3].map((i) => h('i', { style: `--i:${i}` })));

  let counting = !ctx.reduced(), stop = () => {};
  const finish = () => { counting = false; stop(); figures.forEach((f) => { fig(int(f.v), f.cell); }); fig(int(before + sum), total); el.classList.add('counted'); };
  const next = () => (counting ? finish() : ctx.act('next'));
  const el = h('section', { class: 'screen clear low-scrim', 'aria-label': 'Bell rung' }, rings,
    h('div', { class: 'clear-in' },
      h('div', { class: 'clear-what' }, h('h1', { tabindex: '-1' }, d.name ?? entry?.name ?? 'Bell rung'), entry?.bell && h('p', { class: 'line' }, entry.bell), time,
        d.skip > 0 && h('p', { class: 'carried' }, `The gale gate carried you ${plural(d.skip, 'extra day', 'extra days')}.`)),
      table,
      h('div', { class: 'actions' }, btn(onward(d), next, { 'data-first': true }), d.practice && btn('Again', () => ctx.act('retry'), { class: 'btn quiet' }), d.practice && !d.end && btn('List of days', () => ctx.act('quit'), { class: 'btn quiet' }))));

  if (counting) {
    let clicked = -1;
    stop = loop((dt, t) => {
      let running = 0;
      figures.forEach((f, i) => { const u = clamp((t - 0.35 - i * 0.22) / 0.4, 0, 1), e = 1 - (1 - u) ** 3; const n = Math.round(f.v * e); fig(int(n), f.cell); running += n; if (u > 0 && u < 1 && i > clicked) { clicked = i; ctx.sound('count'); } });
      fig(int(before + running), total);
      if (t > 0.8 + figures.length * 0.22) { finish(); return false; }
    });
  } else finish();
  return { el, destroy: () => stop(), next };
}

/** What the button after a result says. */
const onward = (d) => (d.last ? 'Turn the page' : d.end ? 'List of days' : d.ahead === 'roost' ? 'To the roost' : 'Next day');

/** After a roost: how many feathers, out of how many, and what they were good for. */
export function roost(ctx, d) {
  const entry = ctx.story.DAYS[d.id], got = fig('0'), next = () => (counting ? finish() : ctx.act('next'));
  const tally = h('div', { class: 'roost-tally' }, feather(), h('p', null, h('span', { class: 'big' }, got), h('span', { class: 'of' }, ` of ${d.total}`)), h('i', { class: 'roost-line' }, h('i')));
  const bar = tally.querySelector('.roost-line i'), share = d.total ? d.got / d.total : 0;
  const words = [d.all && (d.practice ? 'Every one of them.' : 'Every one of them. That is a float for the asking.'), d.extra > 0 && plural(d.extra, 'more float'), d.practice && !d.isBest && d.best > 0 && `Best ${d.best}`, d.isBest && d.best > 0 && 'Your best here', !d.practice && `${int(d.gained)} points`].filter(Boolean);
  let counting = !ctx.reduced() && d.got > 0, stop = () => {};
  const finish = () => { counting = false; stop(); fig(int(d.got), got); bar.style.transform = `scaleX(${share})`; el.classList.add('counted'); };
  const el = h('section', { class: 'screen clear roost-end low-scrim', 'aria-label': 'Out of the roost' }, h('div', { class: 'clear-in' },
    h('div', { class: 'clear-what' }, h('h1', { tabindex: '-1' }, d.name), entry?.bell && h('p', { class: 'line' }, entry.bell), h('ul', { class: 'roost-words' }, words.map((w) => h('li', null, w)))),
    tally,
    h('div', { class: 'actions' }, btn(onward(d), next, { 'data-first': true }), d.practice && btn('Again', () => ctx.act('retry'), { class: 'btn quiet' }), d.practice && !d.end && btn('List of days', () => ctx.act('quit'), { class: 'btn quiet' }))));
  if (counting) {
    let said = 0;
    stop = loop((dt, t) => {
      const u = clamp((t - 0.35) / 1.1, 0, 1), e = 1 - (1 - u) ** 3, n = Math.round(d.got * e);
      fig(int(n), got); bar.style.transform = `scaleX(${share * e})`;
      if (n >= said + 10) { said = n; ctx.sound('count'); }
      if (u === 1) { finish(); return false; }
    });
  } else finish();
  return { el, destroy: () => stop(), next };
}

/** Over the overview of the course: its name, how to look round, and where things are. The picture itself takes the drags. */
export function map(ctx, d) {
  const HOW = { keyboard: 'Look round with the arrow keys, or drag.', mouse: 'Drag to look round.', touch: 'Drag to look round.', gamepad: 'Look round with the left stick.' };
  const how = h('p', { class: 'map-how' }), layer = h('div', { class: 'pins', 'aria-hidden': 'true' }), pins = [];
  const close = () => ctx.act('resume');
  const el = h('section', { class: 'screen course-map', role: 'dialog', 'aria-modal': 'true', 'aria-label': `${d.roost ? 'Roost' : `Day ${d.day}`}, ${d.name}, the whole course` },
    layer, h('header', null, h('p', null, d.roost ? 'Roost' : `Day ${d.day}`), h('h1', { tabindex: '-1' }, d.name)),
    h('footer', null, btn('Carry on', close, { 'data-first': true }), how));
  let input;
  /** list: [{x, y (0..1 across and down the picture), words}] */
  const place = (list) => {
    if (input !== ctx.state.input) { input = ctx.state.input; how.textContent = HOW[input] ?? HOW.keyboard; }
    while (pins.length < list.length) { const p = h('span', null, h('b')); pins.push(p); layer.append(p); }
    pins.forEach((p, i) => {
      const q = list[i]; p.hidden = !q; if (!q) return;
      if (p.firstChild.textContent !== q.words) { p.firstChild.textContent = q.words; p.className = q.words === 'You' ? 'you' : ''; }
      p.style.transform = `translate(${(q.x * layer.clientWidth).toFixed(1)}px, ${(q.y * layer.clientHeight).toFixed(1)}px)`;
    });
  };
  place([]);
  return { el, pins: place, back: close };
}

/** Falling and running out of time share a card: what happened, and what is left. */
function mishap(ctx, d, words) {
  const n = d.lives;
  const el = h('section', { class: 'screen mishap', role: 'status', 'aria-label': words },
    h('h1', { tabindex: '-1' }, words),
    n != null && h('p', null, h('span', { class: 'floats', 'aria-hidden': 'true' }, Array.from({ length: Math.min(n, 6) }, () => float({ lines: 3 })), n < 6 && float({ lines: 3, cls: 'gone' })),
      h('span', null, n > 0 ? `${plural(n, 'float')} left` : 'That was the last float')));
  return { el, anyKey: () => ctx.act('retry'), click: true };
}
export const fell = (ctx, d) => mishap(ctx, d, 'Over the edge');
export const timeout = (ctx, d) => mishap(ctx, d, 'Out of time');

const COUNTDOWN = 10;
export function gameover(ctx, d) {
  const can = d.continues == null || d.continues > 0;
  const figure = h('span', { class: 'count-fig' }, String(COUNTDOWN));
  const sweep = h('i', { class: 'count-line' });
  let left = COUNTDOWN, done = false;
  const once = (action, payload) => { if (!done) { done = true; stop(); ctx.act(action, payload); } };
  const el = h('section', { class: 'screen gameover full-scrim', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'No floats left' },
    h('h1', { tabindex: '-1' }, 'No floats left'),
    d.day != null && h('p', { class: 'line' }, `You got as far as day ${d.day}.`),
    can && h('div', { class: 'count', role: 'timer', 'aria-label': 'Time to decide' }, figure, h('div', { class: 'count-rule' }, sweep)),
    h('div', { class: 'actions' },
      can && btn('Go on from here', () => once('continue', { from: 'gameover' }), { 'data-first': true }),
      btn(can ? 'Stop for today' : 'Back to the menu', () => once('quit'), { class: 'btn quiet', 'data-first': !can })),
    can && d.continues != null && h('p', { class: 'small' }, d.continues === 1 ? 'You can do this once more.' : `You can do this ${d.continues} more times.`),
    can && d.continues == null && h('p', { class: 'small' }, 'Three new floats, the same day. The score starts again from nothing.'));
  const stop = can ? loop((dt) => {
    left = Math.max(0, left - dt); // dt is capped, so a hidden tab does not run the count out
    const s = String(Math.ceil(left));
    if (figure.textContent !== s) { figure.textContent = s; ctx.sound('tick'); }
    sweep.style.transform = `scaleX(${left / COUNTDOWN})`;
    if (left <= 0) { once('quit'); return false; }
  }) : () => {};
  return { el, destroy: stop, back: () => {} };
}

/** The end of a track: a page of the log. The one time the interface is an object, because it is a thing you have earned. */
export function trackclear(ctx, d) {
  const t = ctx.story.TRACKS[d.track], times = Object.fromEntries((d.stages ?? []).map((s) => [s.id, s]));
  const days = Object.entries(ctx.story.DAYS).filter(([, x]) => !x.roost && x.day >= t.days[0] && x.day <= t.days[1]);
  const el = h('section', { class: 'screen logbook', 'aria-label': `${t.name}, complete` },
    h('article', { class: 'page' },
      h('header', null, h('h1', { tabindex: '-1' }, t.name), h('p', null, `Days ${t.days[0]} to ${t.days[1]}`)),
      h('div', { class: 'pane' }, h('table', { class: d.stages ? '' : 'no-times' }, h('thead', null, h('tr', null, h('th', null, 'Day'), h('th', null, 'Place'), h('th', null, 'Remarks'), h('th', null, 'Seconds'))),
        h('tbody', null, days.map(([id, x], i) => h('tr', { style: `--i:${i}` }, h('td', null, x.day), h('td', null, x.name), h('td', null, times[id]?.carried ? 'Carried past on a gale.' : x.bell), h('td', null, times[id]?.time != null && fig(secs(times[id].time)))))))),
      h('dl', { class: 'totals' }, [['Score', int(d.score), d.isBest && 'Best yet'], ['Feathers', int(d.feathers)], ['Time', longTime(d.time ?? 0)]].map(([k, v, mark]) => h('div', null, h('dt', null, k), h('dd', null, v, mark && h('em', null, mark))))),
      h('footer', null, btn('Turn the page', () => ctx.act('next'), { 'data-first': true }))));
  return { el, back: () => ctx.act('next') };
}
