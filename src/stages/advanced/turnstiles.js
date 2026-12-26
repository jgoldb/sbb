// A toll road for people who are no longer there. Turnstiles still go round, doors still swing:
// step in behind an arm and walk round with it, or see the moment and go straight through.
import { add, polar, torn, link, rim, SUNK, crag, walker, sector, trail, centred } from './kit.js';

function turnstiles() {
  const parts = [], feathers = [], route = [];
  const step = (p) => route.push(add(p, [0, 0.5, 0]));
  /** Causeway from where the walker stands. rise: metres up at its end. */
  const road = (w, len, width, { rise = 0, mat = 'limestone', seed = 1, rot = true } = {}) => {
    const a = w.on(0, 0, -SUNK), b = w.on(len, 0, rise - SUNK);
    parts.push(rise ? link(a, b, width, { mat, thick: 0.9 }) : { ...torn(width, len, seed, { thick: 0.9, bite: 0.16, mat }), pos: w.on(len / 2, 0, -SUNK), rot: [0, w.yaw, 0] });
    if (rot) parts.push(crag(w.on(len * 0.5, 0, rise / 2 - 0.8), width * 0.44, 5, seed));
    step(w.on(len / 2, 0, rise / 2)); w.go(len, 0, rise);
  };
  /**
   * Round landing with an axle and arms that go round. turn: which way the road leaves; sweep follows the arms.
   * period > 0 goes round to the left, so one walks round the right-hand side. cage: an iron rail along that side.
   */
  const stile = (w, id, { R = 3.3, arms = 4, period, phase = 0, turn = 0, wIn, wOut, cage = false, mat = 'terracotta', seed, deep = 11, walk = 1.85, share = 1 }) => {
    const c = w.go(rim(R, wIn)).at, from = w.yaw - 90, s = Math.sign(period), sweep = s > 0 ? 180 + turn : -(180 - turn), len = R - 0.15;
    parts.push({ shape: 'disc', r: R, h: 1.1, seg: 48, pos: c, mat }, { shape: 'disc', r: R + 0.14, inner: R - 0.5, h: 0.24, seg: 48, pos: add(c, [0, -0.5, 0]), mat: 'copper', kind: 'decor' }, crag(add(c, [0, -1, 0]), R * 0.82, deep, seed));
    parts.push({ shape: 'disc', r: 0.95, h: 0.12, seg: 28, pos: add(c, [0, 0.1, 0]), mat: 'iron', kind: 'decor', ghost: true });
    parts.push({ id, pos: c, move: { type: 'spin', axis: 'y', period, phase }, group: [
      { shape: 'post', r: 0.5, r2: 0.42, h: 1.15, seg: 20, mat: 'iron' }, { shape: 'dome', r: 0.34, seg: 20, rings: 12, pos: [0, 1.2, 0], mat: 'brass', kind: 'decor' },
      ...Array.from({ length: arms }, (_, i) => { const d = (i * 360) / arms; return [
        { shape: 'box', size: [len - 0.4, 0.46, 0.26], pos: polar([0, 0.74, 0], (len + 0.4) / 2, d), rot: [0, d, 0], mat: 'timber', kind: 'sweep' },
        { shape: 'box', size: [0.2, 0.56, 0.36], pos: polar([0, 0.79, 0], len - 0.3, d), rot: [0, d, 0], mat: 'copper', kind: 'sweep' },
        { shape: 'box', size: [0.12, 0.54, 0.33], pos: polar([0, 0.78, 0], len * 0.55, d), rot: [0, d, 0], mat: 'iron', kind: 'decor' },
      ]; }).flat(),
    ] });
    if (cage) { const a0 = from + s * 38, a1 = from + sweep - s * 38, [lo, hi] = s > 0 ? [a0, a1] : [a1, a0], o = sector(R - 0.02, R + 0.16, lo, hi);
      parts.push({ shape: 'poly', outline: o, thick: 0.2, pos: add(c, [0, 0.72, 0]), mat: 'iron' }); for (let a = lo + 3; a < hi; a += (hi - lo - 6) / 5.001) parts.push({ shape: 'post', r: 0.06, h: 0.8, seg: 8, pos: polar(c, R + 0.07, a, c[1] - 0.2), mat: 'iron', kind: 'decor' }); }
    const n = Math.max(4, Math.round(Math.abs(sweep) / 26)), ring = Array.from({ length: n + 1 }, (_, i) => polar(c, i === 0 || i === n ? walk + 0.5 : walk, from + (sweep * i) / n));
    ring.forEach(step); w.turn(turn).go(rim(R, wOut) * share);
    return { c, ring, far: polar(c, 2.5, from - s * 90) }; // far: the side where the arms come towards you
  };
  /** A door on a post beside the road, swinging right through. side: 1 hangs on the right. d: metres from the walker, who does not move. */
  const door = (w, id, { d, width, side, period, phase = 0, angle = 82 }) => {
    const h = w.on(d, side * (width / 2 + 0.14)), l = width + 0.1, f = -side;
    const base = w.yaw; // the leaf lies along local x, from the hinge over the road
    parts.push({ id, pos: h, rot: [0, base, 0], move: { type: 'swing', axis: 'y', angle, period, phase }, group: [
      ...[0, 1, 2, 3].map((i) => ({ shape: 'box', size: [l / 4 - 0.02, 1.16 - (i % 2) * 0.05, 0.1], pos: [f * (0.12 + (l * (i + 0.5)) / 4), 1.32 - (i % 3) * 0.03, 0], mat: 'timber', kind: 'sweep' })),
      ...[0.42, 1.2].map((y) => ({ shape: 'box', size: [l + 0.1, 0.12, 0.2], pos: [f * (l / 2 + 0.06), y, 0], mat: 'iron', kind: 'sweep' })),
    ] });
    // Frame: two posts on brackets, clear of the leaf, with a beam well above the eye that follows.
    for (const s of [-1, 1]) parts.push({ shape: 'post', r: 0.17, r2: 0.13, h: 5.2, seg: 12, pos: w.on(d, s * (width / 2 + (s === side ? 0.14 : 0.34)), -0.7), mat: 'timber', kind: 'decor', ghost: s !== side }, { shape: 'box', size: [0.7, 0.3, 0.6], pos: w.on(d, s * (width / 2 + 0.05), -0.3), rot: [0, w.yaw, 0], mat: 'iron', kind: 'decor', ghost: true });
    parts.push({ shape: 'box', size: [width + 1.6, 0.32, 0.34], pos: w.on(d, 0.1 * -side, 4.55), rot: [0, w.yaw, 2 * side], mat: 'timber', kind: 'decor', ghost: true });
  };

  const w = walker([0, 0, -3.8]);
  parts.push(torn(7.6, 8, 181, { pos: [0, 0, 0.2], thick: 1.2, mat: 'sandstone' }), crag([0, -1.1, 0.2], 3, 9, 181));
  w.go(-0.1); road(w, 7, 2.4, { seed: 182 });
  const t1 = stile(w, 't1', { period: 7.6, wIn: 2.4, wOut: 2, cage: true, seed: 183 });
  door(w, 'd1', { d: 4.4, width: 2, side: 1, period: 3.6 }); door(w, 'd2', { d: 8.6, width: 2, side: -1, period: 3.6, phase: 0.3 }); road(w, 12.4, 2, { seed: 184 });
  const t2 = stile(w, 't2', { R: 3.6, walk: 2, period: 6.6, turn: 90, wIn: 2, wOut: 1.8, seed: 185, arms: 3 });
  road(w, 11, 1.8, { rise: 1.6, seed: 186, mat: 'sandstone' });
  // Two that go against each other, rim to rim: from the arms of one into the arms of the next.
  const t3 = stile(w, 't3', { R: 3.1, period: 5.4, arms: 3, wIn: 1.8, wOut: 2.2, seed: 187 });
  w.go(0.02, 0, -SUNK); const t4 = stile(w, 't4', { R: 3.1, period: -5.4, arms: 3, turn: -60, wIn: 2.2, wOut: 1.75, seed: 188, mat: 'sandstone' });
  [[3.4, 1, 0], [7, -1, 0.22], [10.6, 1, 0.44]].forEach(([d, side, phase], i) => door(w, `d${i + 3}`, { d, width: 1.75, side, period: 3, phase })); road(w, 14, 1.75, { seed: 189 });
  const E = w.go(3.8).at; parts.push({ ...torn(7.4, 8, 190, { thick: 1.2, mat: 'sandstone' }), pos: E, rot: [0, w.yaw, 0] }, crag(add(E, [0, -1.1, 0]), 3, 9, 190)); step(w.on(2.4));
  feathers.push(...[t1, t2, t3, t4].map((t) => trail(t.ring.slice(1, -1), 5)), { bunch: add(t3.far, [0, 0.75, 0]) });
  return { parts, feathers, route, start: { pos: [0, 0.5, 2.4], yaw: 0 }, time: 50, killY: -12, goals: [{ pos: w.on(1), yaw: w.yaw }] };
}

export default centred({ id: 'turnstiles', ...turnstiles() });
