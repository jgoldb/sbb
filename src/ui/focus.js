// Moving between controls by arrow keys, WASD or gamepad, using where things are on screen rather than their DOM order.

const PICK = 'button:not([disabled]), input:not([disabled]), [data-focus]';

/** Everything that can hold focus. A radio group counts once, at its checked option. */
export function focusables(root) {
  return [...root.querySelectorAll(PICK)].filter((el) => {
    if (el.type === 'radio' && !el.checked) return false;
    return el.getClientRects().length > 0;
  });
}

const gap = (a0, a1, b0, b1) => Math.max(0, a0 - b1, b0 - a1);

/** Focuses the nearest control in a direction; wraps vertically within the same column. Returns the element or null. */
export function move(root, dir) {
  const all = focusables(root);
  if (!all.length) return null;
  const from = document.activeElement;
  if (!all.includes(from)) return grab(root.querySelector('[data-first]') ?? all[0]);
  // Forms use reading order: sliders and switches keep left and right for themselves, so a second column could not be reached.
  if (root.matches('[data-linear]') && !['left', 'right'].includes(dir)) return grab(all[(all.indexOf(from) + (dir === 'up' ? -1 : 1) + all.length) % all.length]);
  const a = from.getBoundingClientRect();
  const vertical = dir === 'up' || dir === 'down';
  const sign = dir === 'up' || dir === 'left' ? -1 : 1;
  const mid = (r) => (vertical ? r.top + r.height / 2 : r.left + r.width / 2);
  const across = (r) => (vertical ? r.left + r.width / 2 : r.top + r.height / 2);
  // In a list that scrolls, what is just out of sight comes before what happens to lie nearer on the screen below or above the list.
  const list = vertical && from.closest('[data-list]');
  if (list) { const own = all.filter((el) => list.contains(el)), next = own[own.indexOf(from) + sign]; if (next) return grab(next); }
  let best = null, bestScore = Infinity, wrap = null, wrapScore = Infinity;
  for (const el of all) {
    if (el === from) continue;
    const b = el.getBoundingClientRect();
    const along = (mid(b) - mid(a)) * sign;
    const side = vertical ? gap(a.left, a.right, b.left, b.right) : gap(a.top, a.bottom, b.top, b.bottom);
    if (along > 2) {
      // The last term settles ties between neighbours that touch, such as table rows.
      const score = along + side * 3 + Math.abs(across(b) - across(a)) * (vertical ? 0.02 : 0.5);
      if (score < bestScore) { best = el; bestScore = score; }
    } else if (vertical && side === 0 && along < wrapScore) { wrap = el; wrapScore = along; }
  }
  // Sideways moves must stay on roughly the same line, or a press of "right" jumps to an unrelated row.
  if (!vertical && best) {
    const b = best.getBoundingClientRect();
    if (gap(a.top, a.bottom, b.top, b.bottom) > a.height * 1.5) best = null;
  }
  return grab(best ?? wrap);
}

export function grab(el) {
  if (!el) return null;
  el.focus({ preventScroll: true });
  el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  return el;
}

/** Left and right on a slider, a radio group or a switch. Returns true when the control used the press. */
export function adjust(el, sign) {
  if (el?.type === 'range') {
    const before = el.value;
    el.value = Number(el.value) + sign * Number(el.dataset.nudge ?? el.step);
    if (el.value !== before) el.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  }
  if (el?.type === 'radio') {
    const set = [...el.closest('fieldset').querySelectorAll('input')];
    const next = set[set.indexOf(el) + sign];
    if (next) { next.focus(); next.click(); }
    return true;
  }
  if (el?.type === 'checkbox') {
    if (el.checked !== sign > 0) el.click();
    return true;
  }
  return false;
}
