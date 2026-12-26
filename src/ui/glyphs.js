// Line drawings. Everything is one ink (currentColor), like an engraved plate.
import { markup } from './dom.js';

const f = (n) => n.toFixed(2);

/**
 * Glass net float. The meridian lines crowd towards the shaded limb, which is how an engraver turns a circle into a sphere.
 * The band sits in its own group so the title screen can roll it while the light stays put.
 */
export function float({ lines = 5, cls = '' } = {}) {
  const R = 20;
  let shade = '';
  for (let i = 0; i < lines; i++) {
    const rx = R * Math.sin(((i + 1.6) / (lines + 1.6)) * Math.PI / 2);
    const y = R * 0.94;
    shade += `<path d="M0 ${f(-y)}A${f(rx)} ${f(R)} 0 0 1 0 ${f(y)}" opacity="${f(0.35 + 0.5 * (i / lines))}"/>`;
  }
  return markup(`<svg class="float ${cls}" viewBox="-24 -24 48 48" aria-hidden="true" fill="none" stroke="currentColor" stroke-linecap="round">
    <circle r="${R}" stroke-width="1.7" fill="currentColor" fill-opacity=".1"/>
    <g transform="rotate(38)" stroke-width=".8">${shade}</g>
    <g class="float-band"><path d="M-19.8 -3Q0 5.5 19.8 -3M-19.8 2.4Q0 11 19.8 2.4" stroke-width="1.3"/>
      <circle cy="-14.6" r="3.4" stroke-width="1.2"/></g>
    <path d="M-13.4 -8.2A15.6 15.6 0 0 1 -7.4 -13.8" stroke-width="2"/></svg>`);
}

/** A flight feather: one curved shaft, a narrow leading vane, a broad trailing vane with two splits. */
export const feather = (cls = '') => markup(`<svg class="feather ${cls}" viewBox="0 0 32 32" aria-hidden="true">
  <path fill="currentColor" d="M29 2.6C20.5 3 12.7 7.6 9 15.4c-1.1 2.4-1.7 4.7-1.9 6.7C11.3 14.6 18.4 7.9 29 2.6Z"/>
  <path fill="currentColor" fill-opacity=".72" d="M29.2 3.4c.3 5.2-1.2 9.6-3.9 13l-3.3.7 1.8 1.1c-1.6 1.6-3.4 2.9-5.4 3.8l-3.2-.2 1.2 1c-2.6.9-5.3 1.2-7.9.9C12.300 16 19 9 29.200 3.400Z"/>
  <path fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" d="M2.800 29.800C4.400 26.900 6 24.300 7.800 21.900"/></svg>`);

/** Two-stroke pause mark for the touch button. */
export const pauseMark = () => markup('<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8.500 5v14M15.500 5v14" stroke="currentColor" stroke-width="2.200" fill="none"/></svg>');

/** An eye for the camera view and a folded sheet for the map, for the touch buttons. */
export const viewMark = () => markup('<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.800" stroke-linejoin="round"><path d="M2.500 12C5.500 7.400 8.600 5.500 12 5.500s6.500 1.900 9.500 6.500c-3 4.600 -6.100 6.500 -9.500 6.500s-6.500 -1.900 -9.500 -6.500Z"/><circle cx="12" cy="12" r="3"/></svg>');
export const mapMark = () => markup('<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.800" stroke-linejoin="round"><path d="M3 6.500L9 4l6 2.500L21 4v13.500L15 20l-6 -2.500L3 20ZM9 4v13.500M15 6.500V20"/></svg>');

/** Wind barb as on a synoptic chart: half feather 5 knots, full feather 10, pennant 50, bare ring for calm. */
export function barbPath(knots) {
  let k = Math.round(knots / 5) * 5, x = 40, d = '';
  if (k === 0) return 'M9 12a5 5 0 1 0 -10 0a5 5 0 1 0 10 0';
  if (k === 5) x = 35; // a lone half feather is set in from the end by convention
  for (; k >= 50; k -= 50) { d += `M${x} 12l3 -9l-8 9`; x -= 9; }
  for (; k >= 10; k -= 10) { d += `M${x} 12l3.500 -9.500`; x -= 5; }
  if (k >= 5) d += `M${x} 12l1.800 -4.900`;
  return `M6.500 12a2.500 2.500 0 1 0 -5 0a2.500 2.500 0 1 0 5 0M6.500 12H40${d}`;
}

const key = (x, y, c, on = '') => `<g class="${on}"><rect x="${x}" y="${y}" width="26" height="26" rx="3.500"/><text x="${x + 13}" y="${y + 18}">${c}</text></g>`;
const arrow = (x, y, r) => `<g transform="translate(${x} ${y})"><rect width="26" height="26" rx="3.500"/><path transform="rotate(${r} 13 13)" d="M13 18.500V8M9 12l4 -4.200l4 4.200"/></g>`;
const plate = (body, x) => markup(`<svg class="plate" viewBox="${x} 0 194 76" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.400" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`);
export const controls = {
  keyboard: () => plate(key(32, 8, 'W') + key(2, 38, 'A') + key(32, 38, 'S') + key(62, 38, 'D') + arrow(138, 8, 0) + arrow(108, 38, -90) + arrow(138, 38, 180) + arrow(168, 38, 90), 1),
  mouse: () => plate('<rect x="83" y="8" width="38" height="58" rx="19"/><path d="M102 8v22M83 30h38"/><path d="M64 37H40M47 30l-7 7l7 7M140 37h24M157 30l7 7l-7 7"/><path d="M85.500 28.500V26C86 17 93 10.500 100.500 10v18.500Z" fill="currentColor" fill-opacity=".45" stroke="none"/>', 39),
  gamepad: () => plate('<path d="M66 14h68c16 0 24 14 28 34c2.500 13 -1 20 -9 20c-8 0 -13 -7 -19 -15h-68c-6 8 -11 15 -19 15c-8 0 -11.500 -7 -9 -20c4 -20 12 -34 28 -34Z"/><circle cx="70" cy="32" r="10"/><circle cx="73.500" cy="29.500" r="5.500" fill="currentColor" fill-opacity=".45"/><circle cx="117" cy="45" r="6"/><path d="M96 26h8"/><circle cx="132" cy="24" r="2.600"/><circle cx="132" cy="38" r="2.600"/><circle cx="125" cy="31" r="2.600"/><circle cx="139" cy="31" r="2.600"/>', 37),
  touch: () => plate('<rect x="42" y="6" width="116" height="64" rx="8"/><circle cx="78" cy="40" r="17" stroke-dasharray="2 4"/><circle cx="87" cy="33" r="7" fill="currentColor" fill-opacity=".45"/><path d="M147 14v6M151 14v6"/>', 41),
};

/** The one idea of the game, drawn: a leaning floor, the angle it leans by, and what the float does about it. */
export const leanPlate = () => {
  const s = markup(`<svg class="lean-plate" viewBox="0 -22 440 160" role="img" aria-label="A floor leaning to the right and a glass float rolling down it" fill="none" stroke="currentColor" stroke-linecap="round">
    <path d="M20 58H420" stroke-dasharray="2 6" opacity=".7"/>
    <g class="lean-floor"><path d="M20 58H420" stroke-width="2"/><path d="M20 63H420" opacity=".5"/><g class="lean-ball"></g></g>
    <path class="lean-arc" d="M340 58A320 320 0 0 1 331 126" opacity=".8"/><path d="M325.500 118.500L331 127L338.500 120.500" opacity=".8"/></svg>`);
  const b = float({ lines: 7 });
  for (const [k, v] of Object.entries({ x: -30, y: 4.4, width: 57.6, height: 57.6 })) b.setAttribute(k, v);
  b.setAttribute('stroke', 'currentColor');
  s.querySelector('.lean-ball').append(b);
  return s;
};
