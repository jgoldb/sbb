// Small DOM helpers and number formats shared by every screen.

/** h('button', {class:'btn', onclick}, 'text', node, [more]) → element. Null and false children are skipped. */
export function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'style') el.style.cssText = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat(9).filter((c) => c != null && c !== false));
  return el;
}

/** Markup we wrote ourselves (never data) → element. */
export function markup(html) {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}

export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const int = (n) => Math.round(n ?? 0).toLocaleString('en-GB');
export const secs = (s) => (Number.isFinite(s) ? s.toFixed(2) : '');
/**
 * Figures that line up in columns. Besley's own tabular zero is drawn too light for its weight, so each digit gets a
 * fixed cell instead. The whole number is given to screen readers as one label.
 */
export function fig(text, el = h('span', { role: 'img' })) {
  el.className = 'cells';
  el.setAttribute('aria-label', text);
  el.replaceChildren(...[...String(text)].map((c) => (/\d/.test(c) ? h('b', null, c) : c)));
  return el;
}
/** Seconds as m:ss once a minute has passed, for totals over a whole track. */
export const longTime = (s) => (s < 60 ? `${s.toFixed(1)} s` : `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`);
export const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Milliseconds a caption needs to be read without hurry: about 15 characters a second plus time to find it. */
export const readingTime = (text) => 1400 + (text?.length ?? 0) * 62;

/** Runs fn(dt seconds, elapsed seconds) every frame until it returns false. Returns a stop function. */
export function loop(fn) {
  let id = 0, last = performance.now(), t = 0;
  const tick = (now) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now; t += dt;
    if (fn(dt, t) !== false) id = requestAnimationFrame(tick);
  };
  id = requestAnimationFrame(tick);
  return () => cancelAnimationFrame(id);
}
