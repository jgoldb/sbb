// The barometer: a menu whose words sit round the rim of a large dial, with a needle that swings to the chosen one.
import { h, markup, loop, clamp } from './dom.js';

const NS = 'http://www.w3.org/2000/svg';

/**
 * items: [{label, sub?, pick(), first?}]. Returns {el, destroy}.
 * The dial's centre is off the left edge, so only the rim and the end of the needle are in view.
 */
export function dialMenu(items, { label, reduced, centre = 0.56 }) {
  const svg = markup('<svg class="dial-face" aria-hidden="true"><g class="dial-rim"></g><g class="dial-needle"><path class="needle-body"/><path class="needle-tip"/></g></svg>');
  const rim = svg.querySelector('.dial-rim'), needle = svg.querySelector('.dial-needle');
  const buttons = items.map((it) => h('button', { type: 'button', class: 'dial-item', 'data-first': it.first, onclick: it.pick, onfocus: () => aim(it) },
    h('span', { class: 'dial-label' }, it.label), it.sub && h('span', { class: 'dial-sub' }, it.sub)));
  const el = h('nav', { class: 'dial', 'aria-label': label }, svg, h('ul', null, buttons.map((b) => h('li', null, b))));

  let pivot = [0, 0], radius = 1, angle = null, speed = 0, target = 0, stop = null, picked = Math.max(0, items.findIndex((i) => i.first));
  const place = () => needle.setAttribute('transform', `translate(${pivot[0]} ${pivot[1]}) rotate(${angle})`);

  function aim(item) {
    picked = items.indexOf(item);
    target = item.angle ?? 0;
    if (angle === null || reduced()) { angle = target; speed = 0; place(); return; }
    // Lightly damped on purpose: a real needle overshoots the mark and comes back.
    stop ??= loop((dt) => {
      speed += ((target - angle) * 210 - speed * 17) * dt;
      angle += speed * dt;
      place();
      if (Math.abs(speed) < 0.02 && Math.abs(target - angle) < 0.004) { stop = null; return false; }
    });
  }

  function layout() {
    const W = el.clientWidth, H = el.clientHeight;
    if (!W || !H) return;
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    const narrow = W < 620;
    const step = Math.min(rem * 4.05, (H * (narrow ? 0.62 : 0.72)) / items.length);
    const edge = narrow ? rem * 2.6 : clamp(W * 0.115, rem * 4, rem * 15);
    radius = Math.max(H * 0.72, step * items.length * 0.9);
    pivot = [edge - radius, H * (H < 500 ? 0.56 : centre)];
    let d = '';
    const ray = (a, r0, r1) => {
      const c = Math.cos(a), s = Math.sin(a);
      d += `M${(pivot[0] + c * r0).toFixed(1)} ${(pivot[1] + s * r0).toFixed(1)}L${(pivot[0] + c * r1).toFixed(1)} ${(pivot[1] + s * r1).toFixed(1)}`;
    };
    const angles = items.map((it, i) => Math.asin(clamp(((i - (items.length - 1) / 2) * step) / radius, -0.95, 0.95)));
    items.forEach((it, i) => {
      it.angle = (angles[i] * 180) / Math.PI;
      const x = pivot[0] + Math.cos(angles[i]) * radius + rem * 1.55, y = pivot[1] + Math.sin(angles[i]) * radius;
      buttons[i].style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translateY(-50%)`;
      ray(angles[i], radius - rem * 0.2, radius + rem * 0.85);
    });
    // Fine graduations continue past the menu in both directions, as they would on the real instrument.
    const fine = (step / radius) / 8;
    for (let a = -fine * 200; a < fine * 200; a += fine) if (Math.abs(a) < 1.2) ray(a, radius - rem * 0.2, radius + rem * 0.28);
    const circle = (r) => `M${pivot[0]} ${pivot[1] - r}A${r} ${r} 0 0 1 ${pivot[0]} ${pivot[1] + r}`;
    rim.replaceChildren();
    for (const [cls, path] of [['rim-line', circle(radius - rem * 0.2)], ['rim-ticks', d]]) {
      const p = document.createElementNS(NS, 'path');
      p.setAttribute('class', cls); p.setAttribute('d', path); rim.append(p);
    }
    const tip = radius - rem * 0.45;
    needle.children[0].setAttribute('d', `M0 -${rem * 0.36}L${tip} -0.6V0.6L0 ${rem * 0.36}Z`);
    needle.children[1].setAttribute('d', `M${tip - rem * 1.5} -1.500L${tip} -0.700V0.700L${tip - rem * 1.5} 1.500Z`);
    target = items[picked].angle; angle = target; speed = 0; place();
  }

  const watch = new ResizeObserver(layout);
  watch.observe(el);
  return { el, layout, destroy() { stop?.(); watch.disconnect(); } };
}
