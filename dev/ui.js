// Test bench for the interface: dev/ui.html?screen=<name>&bg=dawn|canyon|storm|<image url>&touch&calm
import { createUI } from '../src/ui/index.js';
import * as story from '../src/story/story.js';

const q = new URLSearchParams(location.search), screen = q.get('screen') ?? 'title', bg = q.get('bg') ?? 'dawn';

// ---- A picture to sit on: noise clouds, a horizon, and dark stone. Only meant to have the tones of a photograph. ----
const rnd = new Uint8Array(65536).map((_, i) => (Math.sin(i * 127.1) * 43758.5 % 1 + 1) % 1 * 255);
const n2 = (x, y) => { const X = Math.floor(x), Y = Math.floor(y), u = x - X, v = y - Y, s = (t) => t * t * (3 - 2 * t), a = (i, j) => rnd[((X + i) & 255) + ((Y + j) & 255) * 256] / 255; const p = s(u), r = s(v); return (a(0, 0) * (1 - p) + a(1, 0) * p) * (1 - r) + (a(0, 1) * (1 - p) + a(1, 1) * p) * r; };
const fbm = (x, y) => { let v = 0, a = 0.5; for (let i = 0; i < 6; i++) { v += a * n2(x, y); x = x * 2.03 + 11; y = y * 2.03 + 7; a *= 0.5; } return v; };
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * Math.min(1, Math.max(0, t)));
const LOOK = {
  dawn: { top: [150, 172, 190], low: [246, 226, 202], cloud: [232, 214, 206], sea: [188, 194, 196], rock: [74, 74, 74] },
  canyon: { top: [92, 104, 128], low: [246, 190, 128], cloud: [226, 158, 112], sea: [150, 84, 54], rock: [104, 52, 34] },
  storm: { top: [10, 13, 19], low: [66, 78, 92], cloud: [74, 84, 98], sea: [20, 26, 33], rock: [7, 9, 12] },
};
const cv = document.querySelector('#bg');
if (LOOK[bg]) {
  const L = LOOK[bg], W = cv.width = 960, H = cv.height = Math.round((960 * innerHeight) / innerWidth), g = cv.getContext('2d'), im = g.createImageData(W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = (x / W) * (W / H), v = y / H, hz = 0.6; let c;
    const ridge = hz - 0.32 * Math.max(0, fbm(u * 1.9 + 3, 2) - 0.52) * 3;
    if (v < hz) {
      const d = (hz - v) / hz, k = fbm(u * 2.4 / (0.35 + d), 6 * d + 3);
      c = mix(L.low, L.top, d * 1.15); c = mix(c, L.cloud, (k - 0.42) * 2.4 * (1 - d * 0.3));
      if (v > ridge) c = mix(mix(L.rock, L.low, 0.35), L.rock, (v - ridge) * 9 * fbm(u * 24, v * 40) + 0.2);
    } else {
      const d = (v - hz) / (1 - hz); c = mix(L.low, L.sea, d * 1.7); c = mix(c, L.top, (fbm(u * 3 / (0.1 + d), 1 / (0.06 + d) * 3) - 0.45) * 1.6);
      if (Math.abs(u - (W / H) * 0.5) < 0.1 + d * 0.55) c = mix(L.rock, mix(L.rock, L.low, 0.55), fbm(u * 26, 9 / (0.1 + d) + v * 20) * 1.5 - 0.15);
    }
    const i = (y * W + x) * 4, e = (Math.random() - 0.5) * 9; im.data[i] = c[0] + e; im.data[i + 1] = c[1] + e; im.data[i + 2] = c[2] + e; im.data[i + 3] = 255;
  }
  g.putImageData(im, 0, 0);
} else { const i = new Image(); i.id = 'bg'; i.src = bg; cv.replaceWith(i); await i.decode(); }

// ---- Sample data ----
const log = (window.LOG = []);
const DATA = {
  boot: { progress: 0.62, note: 'Blowing the glass' }, title: {}, menu: { hasContinue: !q.has('new'), summary: 'The Long Ground, day 26, 3 floats' },
  tracks: { progress: { beginner: { cleared: 8, best: 48250 }, advanced: { cleared: 4, best: 21400 }, expert: {} } },
  practice: { best: { slipway: { time: 18.42 }, 'long-jetty': { time: 24.07 }, ferry: { time: 40.11 }, 'reed-bed': { feathers: 31 }, 'dry-harbor': { time: 26.18 } }, seen: { calmLamp: true }, finished: { beginner: true } },
  settings: { values: {} }, howto: {}, credits: {}, pause: { stage: { day: 24, name: 'Switchback' } },
  cutscene: { line: story.SCENES.calmOpen.shots[3].line, skippable: true, title: q.has('mark') },
  intro: { track: 'beginner', day: 16, line: story.DAYS['long-jetty'].line, name: 'The Long Jetty', index: 1, count: 10 },
  clear: { time: 23.41, timeBonus: 3650, featherBonus: 1200, speedBonus: 840, score: 18490, best: 25.02, isBest: true, day: 16, name: 'The Long Jetty', skip: q.has('skip') ? 2 : 0, practice: q.has('practice') },
  fell: { lives: 2 }, timeout: { lives: 1 }, gameover: { continues: 2, day: 26 },
  trackclear: { track: q.get('track') ?? 'beginner', score: 48250, feathers: 173, time: 512, isBest: true, stages: Object.keys(story.DAYS).map((id, i) => ({ id, time: 18 + ((i * 7.37) % 31) })) },
};
const seg = []; for (let i = 0; i < 60; i++) { const f = (i) => [Math.sin(i * 0.16) * 14, -i * 1.6], a = f(i), b = f(i + 1); for (const o of [-3, 3]) seg.push(a[0] + o, a[1], b[0] + o, b[1]); }
seg.push(-3, 0, 3, 0);

const ui = (window.ui = createUI(document.querySelector('#ui'), { story, on: (a, p) => { if (a !== 'sound') log.push([a, p]); return a === 'open' ? DATA[p.screen] : undefined; } }));
window.calls = log;
if (q.has('touch')) ui.setInput('touch');
if (q.has('calm')) ui.settings({ reducedMotion: true });
const playing = ['hud', 'ready', 'go', 'fell', 'timeout', 'pause'].includes(screen);
if (playing) ui.show(screen === 'ready' ? 'ready' : 'hud', { map: new Float32Array(seg), hint: q.has('hint') });
let t = Number(q.get('time') ?? 42.7), last = performance.now(), speed = Number(q.get('speed') ?? 10.4);
const step = (now) => {
  const dt = (now - last) / 1000; last = now;
  if (playing && !q.has('hold')) t = Math.max(0, t - dt);
  const s0 = performance.now();
  if (playing) ui.hud({ time: t, limit: 60, speed: q.has('hold') ? speed : speed + Math.sin(now / 900) * 5, feathers: 7, feathersTotal: 20, lives: 3, score: 12840, day: 16, name: 'The Long Jetty', stick: q.has('stick') ? { x: 110, y: innerHeight - 160, dx: 0.6, dy: -0.5 } : null, minimap: { ball: [4, -14], yaw: -0.5 + (q.has('hold') ? 0 : Math.sin(now / 1500) * 0.4), goals: [[-6, -34, 'bell'], [40, -10, 'gale']] } });
  window.hudMs = (window.hudMs ?? 0) * 0.98 + (performance.now() - s0) * 0.02;
  requestAnimationFrame(step);
};
requestAnimationFrame(step);
if (!['hud', 'ready'].includes(screen)) ui.show(screen, DATA[screen] ?? {});
if (q.has('toast')) ui.toast('Best time for day 16');
await document.fonts.ready;
window.READY = true;
