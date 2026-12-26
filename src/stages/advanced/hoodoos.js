// Pillars of soft rock under hard caps, rising and sinking as if something slow were breathing under them.
// First two and two against each other, then a field with the swell running across it, then one long wave that goes your way:
// step off a crest just behind it and the next pillar is always coming up to meet you.
import { add, random, torn, crag, walker, centred } from './kit.js';

function hoodoos() {
  const parts = [], feathers = [], route = [];
  const step = (p) => route.push(add(p, [0, 0.5, 0]));
  let n = 0;
  // Under each cap a thick bed at nearly full width: whoever stands low beside a high one must meet a wall there, not slip in below it.
  /** One pillar. c: middle of its top at half height; it goes `amp` up and down from there. phase 0: at the bottom when the clock starts. */
  const pillar = (c, { r, amp, period, phase, yaw = 0, long = 8, seed = ++n, feather, mat }) => {
    const R = random(seed * 7 + 3), skirt = amp * 2 - 0.3, id = `h${++n}`, k = 12, m = mat ?? (R() < 0.35 ? 'terracotta' : R() < 0.45 ? 'limestone' : 'sandstone'), turn = ((15 - yaw) * Math.PI) / 180;
    // The cap: a flat boulder of twelve sides, turned so that neighbours meet along a side and not at a corner.
    const cap = Array.from({ length: k }, (_, i) => { const a = turn + (i / k) * Math.PI * 2, q = r * (1.005 + R() * 0.03); return [Math.cos(a) * q, Math.sin(a) * q]; });
    const h = [0.9 + R() * 0.8, 1.2 + R() * 1.4, long * (0.5 + R() * 0.5), 1.6], g = [r * 0.92, r * (0.56 + R() * 0.1), r * (0.8 + R() * 0.12), r * (0.58 + R() * 0.14), r * 0.12];
    let y = -0.5 - skirt;
    parts.push({ id, pos: add(c, [0, -amp, 0]), move: { type: 'slide', by: [0, amp * 2, 0], period, phase }, group: [
      { shape: 'poly', outline: cap, thick: 0.6, mat: m }, { shape: 'poly', outline: cap.map(([x, z]) => [x * 0.97, z * 0.97]), thick: skirt, pos: [0, -0.58, 0], mat: m === 'terracotta' ? 'sandstone' : 'terracotta', kind: 'decor' },
      ...h.map((dh, i) => { y -= dh - 0.04; return { shape: 'post', r: g[i + 1], r2: g[i], h: dh, seg: 11, pos: [0, y, 0], rot: [0, R() * 90, 0], mat: i % 2 ? 'terracotta' : 'sandstone', kind: 'decor', ghost: true }; }),
    ] });
    if (feather) feathers.push({ [feather === 10 ? 'bunch' : 'at']: [0, 0.72, 0], on: id });
    return id;
  };
  const mesa = (w, r, seed, { gap = 0.3, turn = 0, down = 0, mat = 'terracotta' } = {}) => { const c = w.go(gap + r, 0, -down).at; parts.push({ shape: 'disc', r, h: 1.1, seg: 44, pos: c, mat }, crag(add(c, [0, -1, 0]), r * 0.84, 12, seed)); step(c); w.turn(turn).go(r); return c; };

  const w = walker([0, 0, -3.7]);
  parts.push(torn(7.6, 8, 201, { pos: [0, 0, 0.3], thick: 1.2, mat: 'terracotta' }), crag([0, -1.1, 0.3], 3, 9, 201));
  // In step two by two: when one is up its neighbour is down, and twice in every breath they are level.
  { const r = 2.05, gap = 0.28; for (let i = 0; i < 4; i++) { const c = w.go(gap + r, i % 2 ? 0.25 : -0.25).at; pillar(c, { r, yaw: w.yaw, amp: 0.8, period: 4, phase: i % 2 ? 0.775 : 0.275, feather: 1 }); step(c); w.go(r, i % 2 ? -0.25 : 0.25); } }
  mesa(w, 2.8, 202, { turn: 52 });
  // The field. The swell comes in from one side and leaves by the other. It narrows again at its far end, so that no way through it is a dead end.
  { const r = 1.38, d = 2 * r + 0.26, row = d * 0.866, rows = 8, out = { '0,1': 1, '2,3': 1, '-1,2': 1, '1,5': 1, '-1,5': 0 }; w.go(0.3 + r);
    for (let j = 0; j < rows; j++) for (let i = -2; i <= 2; i++) {
      const x = (i + (j % 2 ? 0.5 : 0)) * d; if (Math.abs(x) > (j === rows - 1 ? 0.6 : 1.6) * d || out[`${i},${j}`]) continue;
      const edge = Math.abs(x) > 1.2 * d; pillar(w.on(j * row, x), { r, yaw: w.yaw, amp: 1.05, period: 4, phase: -(x * 0.8 + j * row * 0.55) / 15, feather: edge && j === 4 && x > 0 ? 10 : !edge && (i + j) % 2 ? 1 : 0 });
    }
    for (let j = 0; j < rows; j += 2) step(w.on(j * row)); w.go((rows - 1) * row + r); }
  mesa(w, 3.1, 203, { turn: -82, down: 0.5 });
  // The long wave: it runs the way you are going, a little slower than you can.
  { const r = 1.08, gap = 0.25, N = 19, wave = 17, period = 2.5; let s = 0; for (let i = 0; i < N; i++) { w.turn(Math.sin((i / N) * Math.PI * 2) * 5.5); const c = w.go(gap + r).at; s += gap + 2 * r; pillar(c, { r, yaw: w.yaw, amp: 1.05, period, phase: -s / wave, feather: i % 2, long: 7 }); step(c); w.go(r); } }
  const E = w.go(4.2).at; parts.push({ ...torn(7.4, 8, 204, { thick: 1.2, mat: 'terracotta' }), pos: E, rot: [0, w.yaw, 0] }, crag(add(E, [0, -1.1, 0]), 3, 9, 204)); step(w.on(2.4));
  return { parts, feathers, route, start: { pos: [0, 0.5, 2.6], yaw: 0 }, time: 64, killY: -12, goals: [{ pos: w.on(1), yaw: w.yaw }] };
}

export default centred({ id: 'hoodoos', ...hoodoos() });
