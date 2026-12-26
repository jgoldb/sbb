// Practice a day: the list of a track on the left, and beside it a photograph of whatever is chosen. The photographs were taken by the game
// itself (tools/stills.mjs; restart the dev server after adding one) from where the overview looks, so that running down the list never has to build a world.
import { h, secs, fig } from './dom.js';
import { feather } from './glyphs.js';

const still = (id) => new URL(`../stills/${id}.webp`, import.meta.url).href;

/** Shows one picture at a time. The old one stays until the new one is ready, however fast they are asked for. */
function frame() {
  const el = h('div', { class: 'still', 'aria-hidden': 'true' }), kept = new Map(); let want = null;
  const load = (id) => {
    if (!kept.has(id)) { const img = new Image(); img.decoding = 'async'; img.alt = ''; img.src = still(id); kept.set(id, img.decode().then(() => img, () => null)); }
    return kept.get(id);
  };
  return {
    el, load,
    async show(id) {
      if (want === id) return; want = id;
      const img = await load(id); if (want !== id) return;
      for (const old of el.children) if (old !== img) { old.classList.remove('on'); setTimeout(() => { if (!old.classList.contains('on')) old.remove(); }, 420); }
      if (!img) return;
      if (img.parentNode !== el) el.append(img); else el.append(img); // on top
      img.getBoundingClientRect(); img.classList.add('on');
    },
  };
}

/** d: {best: {id: {time} | {feathers}}, seen: {sceneId: true}, finished: {trackId: true}, at: id to open the list at} */
export function practice(ctx, d) {
  const { TRACKS, DAYS, SCENES, STORY_ORDER, ON_THE_WAY } = ctx.story, all = Object.values(TRACKS), best = d.best ?? {};
  const picture = frame(), list = h('div', { class: 'days-list', 'data-list': true }), about = h('div', { class: 'about', 'aria-live': 'polite' });
  const trackOf = (id) => all.find((t) => rowsOf(t).some((r) => r.id === id));
  /** Everything in a track in the order it is met. */
  function rowsOf(t) {
    const days = Object.keys(DAYS).filter((id) => DAYS[id].day >= t.days[0] && DAYS[id].day <= t.days[1]).sort((a, b) => DAYS[a].day - DAYS[b].day || !!DAYS[a].roost - !!DAYS[b].roost);
    const [open, end] = STORY_ORDER[t.id], out = [{ id: open, scene: 'How it begins', open: true }];
    for (const id of days) {
      out.push({ id, ...DAYS[id], open: true });
      for (const [scene, after] of Object.entries(ON_THE_WAY[t.id])) if (DAYS[after].day === DAYS[id].day && DAYS[days[days.indexOf(id) + 1]]?.day !== DAYS[id].day) out.push({ id: scene, scene: SCENES[scene].name, open: !!d.seen?.[scene] });
    }
    out.push({ id: end, scene: 'How it ends', open: !!d.finished?.[t.id] });
    return out;
  }

  let track = trackOf(d.at) ?? all[0], chosen = null, rows = [], rest = 0;
  const begin = (r) => ctx.act(r.scene ? 'replayStory' : 'practice', { id: r.id });
  const record = (r) => { const b = best[r.id]; return r.scene || !b ? null : r.roost ? (b.feathers > 0 ? [String(b.feathers), b.feathers === 1 ? 'feather' : 'feathers'] : null) : b.time != null ? [secs(b.time), 'seconds'] : null; };

  function choose(r) {
    if (chosen === r) return;
    chosen = r; picture.show(r.id);
    for (const x of rows) x.el.classList.toggle('chosen', x === r);
    const i = rows.indexOf(r); for (const n of [i + 1, i - 1, i + 2]) if (rows[n]?.open) picture.load(rows[n].id); // the next ones along
    const b = record(r);
    about.replaceChildren(h('div', null,
      h('p', { class: 'about-day' }, r.scene ? track.name : r.roost ? `Roost, after day ${r.day}` : `Day ${r.day}`), h('h2', null, r.scene ?? r.name),
      r.line && h('p', { class: 'line' }, r.line),
      b && h('p', { class: 'about-best' }, 'Your best: ', h('span', { class: 'fig' }, b[0]), ` ${b[1]}`)),
    h('button', { type: 'button', class: 'btn begin', onclick: () => begin(r) }, r.scene ? 'Watch' : 'Begin'));
  }

  function fill(first) {
    rows = rowsOf(track);
    for (const r of rows) {
      const b = record(r);
      r.el = h('button', { type: 'button', class: `day${r.scene ? ' scene' : ''}${r.roost ? ' roost' : ''}`, disabled: !r.open, 'data-first': r === (rows.find((x) => x.id === first) ?? rows[1]),
        // Pointing with a mouse gives the focus too. A pointer only passing, on its way to Begin, must not change what is begun.
        onfocus: () => { clearTimeout(rest); if (ctx.state.input === 'mouse') rest = setTimeout(() => { if (r.el.matches(':hover')) choose(r); }, 110); else choose(r); },
        onpointerdown: () => { r.shown = chosen === r; }, // before the tap gives it the focus
        // A finger has no way of pointing first: one tap looks, a second one goes.
        onclick: () => { if (ctx.state.input === 'touch' && !r.shown) choose(r); else begin(r); } },
      h('span', { class: 'n' }, r.roost ? feather() : r.scene ? null : r.day), h('span', { class: 'what' }, r.scene ?? r.name), h('span', { class: 'time' }, b && fig(b[0])));
    }
    list.replaceChildren(...rows.map((r) => r.el)); list.scrollTop = 0; list.setAttribute('aria-label', track.name);
    for (const t of tabs) t.el.setAttribute('aria-selected', t.track === track);
    chosen = null; choose(rows.find((r) => r.el.hasAttribute('data-first')));
  }
  const tabs = all.map((t) => ({ track: t, el: h('button', { type: 'button', role: 'tab', class: 'tab', onclick: () => { if (track !== t) { track = t; fill(); } } }, h('span', null, t.name.replace(/^The /, '')), h('small', null, `Days ${t.days[0]} to ${t.days[1]}`)) }));
  const el = h('section', { class: 'screen practice', 'aria-label': 'Practice a day' }, picture.el, about,
    h('div', { class: 'practice-side' }, h('header', { class: 'head' }, h('h1', { tabindex: '-1' }, 'Practice a day'), h('p', null, 'Any day you like, with no floats to lose.')),
      h('div', { class: 'tabs', role: 'tablist' }, tabs.map((t) => t.el)), list,
      h('footer', { class: 'foot' }, h('button', { type: 'button', class: 'btn quiet back', onclick: () => ctx.back() }, 'Back'))));
  fill(d.at);
  // Left and right on a day turn to the next track, so that nobody has to climb a list of thirty to reach the tabs.
  const sideways = (sign) => { if (!list.contains(document.activeElement)) return false; const t = all[all.indexOf(track) + sign]; if (t) { track = t; fill(); rows.find((r) => r.el.hasAttribute('data-first')).el.focus(); } return true; };
  return { el, sideways, destroy: () => clearTimeout(rest), mounted: () => rows.find((r) => r.el.hasAttribute('data-first'))?.el.scrollIntoView({ block: 'center' }) };
}
