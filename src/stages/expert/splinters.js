// A pier, thrown upward and stopped. Its planks hang where they were going, each a little askew, and the gaps between them
// want speed: ten metres a second carries you over, five does not. Read the lean of the next plank before you leave this one.
import { polar, lift, box, track, beam, root, rod, ang } from './kit.js';

function splinters() {
  const ghost = { ghost: true, kind: 'decor' }, RAD = Math.PI / 180;
  /**
   * A run of planks laid like a turtle walks: {l: length, w, turn: degrees left before it, up: slope in degrees, roll: > 0 lifts the left edge, gap: air before it, drop: how far lower it starts}.
   */
  const run = (from, heading, legs) => {
    let p = [...from], h = heading; const planks = [], line = [];
    for (const g of legs) {
      const a = polar(p, g.gap, h, p[1] - g.drop); h += g.turn ?? 0;
      const b = polar(a, g.l, h, a[1] + g.l * Math.tan((g.up ?? 0) * RAD));
      planks.push({ a, b, h, ...g }); line.push(a, b); p = b;
    }
    return { planks, line, end: p, h };
  };
  const plank = ({ a, b, w, roll = 0 }) => track([{ p: a, w, bank: roll }, { p: b, w, bank: roll }], w, 'timber', { thick: 0.32, smooth: false });
  const rest = (c, s, yaw) => [{ ...box(...c, s, s, 0.6, 'timber'), rot: [0, yaw, 0] }];
  const S = [0, 0, 0];
  let seed = 7; const rnd = (a = 0, b = 1) => { seed = (seed * 16807) % 2147483647; return a + (b - a) * (seed / 2147483647); };
  // A point beside a plank: u along it (0..1), o metres to the right, dy up. Ignores the few degrees of lean.
  const by = ({ a, b, h }, u, o, dy) => { const q = polar(a.map((v, i) => v + (b[i] - v) * u), o, h - 90); return [q[0], q[1] + dy, q[2]]; };
  // What still hangs on a piece: its bearers, the head of a pile or two, a stump of handrail, and the ends of boards that let go.
  const wreck = (q, i) => { const o = q.w / 2, tilt = (k) => -Math.sin((q.roll ?? 0) * RAD) * k;
    return [[-1, 1].map((k) => beam(by(q, 0.03, k * o * 0.6, -0.3 + tilt(k * o * 0.6)), by(q, 0.97, k * o * 0.6, -0.3 + tilt(k * o * 0.6)), 0.2, 'timber', { thick: 0.34, ...ghost })),
      [[0, -1], [1, 1]].map(([u, k]) => [-0.36, -0.08, 0.2, 0.4].map((e, j) => rod(by(q, u, e * q.w, -0.2 + tilt(e * q.w)), by(q, u + (k * rnd(0.25, 0.75)) / q.l, e * q.w + rnd(-0.12, 0.12), -0.36 - rnd(0, 0.25) + tilt(e * q.w)), 0.075, 'timber', { r2: 0.02, seg: 5, ...ghost }))),
      i % 2 ? null : [rod(by(q, 0.55, -o * 0.3, -0.3), by(q, 0.4, -o - rnd(0.2, 1.1), -rnd(2.4, 4)), 0.24, 'timber', { r2: 0.2, ...ghost }), rod(by(q, 0.6, o * 0.5, -0.3), by(q, 0.72, o + rnd(0.1, 0.8), -rnd(1.4, 2.6)), 0.22, 'timber', { r2: 0.17, ...ghost }), rod(by(q, 0.5, -o - 0.1, -1.4), by(q, 0.66, o + 0.2, -1.2), 0.07, 'iron', ghost)],
      i % 3 === 1 ? [0.2, 0.62].map((u) => rod(by(q, u, o + 0.12, -0.3), by(q, u + 0.02, o + 0.3 + rnd(0, 0.25), rnd(0.7, 1.05)), 0.055, 'timber', ghost)) : null]; };
  // `off` = the pile that broke below the deck, where the way on needs its corner.
  // Four piles through the corners of every place to stop, and what is left of the bracing under it.
  const bent = (c, s, yaw, depth, off) => { const at = (a, b, dy) => { const p = polar(polar(c, a, yaw), b, yaw - 90); return [p[0], c[1] + dy, p[2]]; }, e = s / 2 + 0.18;
    return [[-1, 1].flatMap((a) => [-1, 1].map((b, i) => rod(at(a * e * 0.86, b * e, -depth * (0.72 + 0.28 * Math.sin(a * 2 + b * 3 + c[0]))), at(a * e * 0.86, b * e, off === a * 2 + b ? -0.35 : 0.75 + 0.2 * i), 0.27, 'timber', { r2: 0.24 }))),
      [-1, 1].map((a) => [rod(at(a * e * 0.86, -e, -0.9), at(a * e * 0.86, e, -depth * 0.6), 0.09, 'iron', ghost), rod(at(a * e * 0.86, e, -0.9), at(a * e * 0.86, -e, -depth * 0.6), 0.09, 'iron', ghost), rod(at(a * e * 0.86, -e, -0.85), at(a * e * 0.86, e, -0.85), 0.2, 'timber', ghost)])]; };
  // Loose boards still on their way up, off to the right of the first runs, clear of the road and of the view along it.
  const loose = (q, n) => Array.from({ length: n }, () => { const k = rnd() < 0.7 ? 1 : -1, p = by(q, rnd(-0.1, 1.1), k * rnd(3, 8.5), rnd(-4.5, 1)); return { ...box(...p, rnd(0.2, 0.3), rnd(1, 3), 0.07, 'timber', ghost), rot: [rnd(-60, 60), rnd(0, 360), rnd(-50, 50)] }; });
  // First along the line the pier used to run.
  const r1 = run([0, 0, -3.5], 90, [
    { l: 6.5, w: 1.45, up: 3, roll: 0, gap: 0.05, drop: 0 }, { l: 6, w: 1.4, turn: -14, up: 5, roll: -8, gap: 1.2, drop: 0.3 }, { l: 6, w: 1.24, turn: 29, up: 6, roll: 8, gap: 1.3, drop: 0.3 }, { l: 6, w: 1.2, turn: -24, up: 6, roll: -8, gap: 1.4, drop: 0.3 }]);
  const c1 = polar(r1.end, 1.2 + 2.6, r1.h, r1.end[1] - 0.35), h2 = r1.h - 30;
  // Then up, the way they were flying.
  const r2 = run(polar(c1, 2.6, h2), h2, [
    { l: 6.5, w: 1.4, up: 8, roll: 0, gap: 0.05, drop: 0 }, { l: 5.5, w: 1.22, turn: -23, up: 11, roll: 9, gap: 1.7, drop: 0.1 }, { l: 5.5, w: 1.16, turn: -23, up: 12, roll: 11, gap: 1.8, drop: 0.1 }, { l: 5.5, w: 1.14, turn: -14, up: 12, roll: 11, gap: 1.8, drop: 0.1 }]);
  const c2 = polar(r2.end, 1.4 + 2.6, r2.h, r2.end[1] - 0.1), h3 = r2.h + 62;
  // And down again in long strides.
  const r3 = run(polar(c2, 2.6, h3), h3, [
    { l: 7, w: 1.4, up: -4, roll: 0, gap: 0.05, drop: 0 }, { l: 6.5, w: 1.2, turn: 22, up: -4, roll: -12, gap: 2.4, drop: 1.1 }, { l: 6.5, w: 1.12, turn: 27, up: -4, roll: -13, gap: 2.6, drop: 1.2 }, { l: 6, w: 1.02, turn: -33, up: -2, roll: 11, gap: 2.4, drop: 1 }, { l: 6.5, w: 1.02, turn: 30, up: 2, roll: -10, gap: 2.4, drop: 1 }]);
  const END = polar(r3.end, 1.8 + 3.5, r3.h, r3.end[1] - 0.6);
  const g1 = run(polar(c2, 2.6, r2.h), r2.h, [
    { l: 6, w: 0.9, up: 5, roll: 0, gap: 0.05, drop: 0 }, { l: 5, w: 0.8, turn: 12, up: 8, roll: 11, gap: 1.8, drop: 0.35 }, { l: 5, w: 0.78, turn: -18, up: 8, roll: -10, gap: 1.9, drop: 0.35 }, { l: 5, w: 0.85, turn: 14, up: 7, roll: 8, gap: 1.9, drop: 0.35 }]);
  const G = polar(g1.end, 1.7 + 2, g1.h, g1.end[1] - 0.4);
  const all = [r1, r2, r3, g1];
  return {
    id: 'splinters', time: 32, start: { pos: [0, 0.6, 1.5], yaw: 0 }, killY: -12,
    parts: [box(...S, 7, 7, 0.6, 'timber'), all.map((r) => r.planks.map(plank)), rest(c1, 5.2, r1.h), rest(c2, 5.2, r2.h), rest(END, 7, r3.h), rest(G, 4, g1.h),
      all.map((r, j) => r.planks.map((q, i) => [wreck(q, i + j), loose(q, j === 3 ? 2 : 4)])), bent(S, 7, 90, 7), bent(c1, 5.2, r1.h, 6), bent(c2, 5.2, r2.h, 8, 1), bent(END, 7, r3.h, 7), bent(G, 4, g1.h, 8)],
    feathers: [
      [...r1.planks, ...r2.planks].map((q) => ({ at: by(q, 0.55, 0, 0.7) })), r3.planks.flatMap((q, i) => [{ at: by(q, 0.6, 0, 0.7) }, i ? { at: by(q, -0.12, 0, 1.25) } : null].filter(Boolean)), { bunch: by(g1.planks[1], 0.5, 0, 0.75) }].flat(),
    goals: [{ pos: polar(END, 1.5, r3.h), yaw: r3.h - 90 }, { type: 'gale', skip: 2, pos: polar(G, 0.4, g1.h), yaw: g1.h - 90 }],
    route: lift([[0, 0, -3], ...r1.line, c1, ...r2.line, c2, ...r3.line, END, polar(END, 2.8, r3.h)]),
    galeRoute: lift([[0, 0, -3], ...r1.line, c1, ...r2.line, c2, ...g1.line, G, polar(G, 1.8, g1.h)]),
  };
}

export default splinters();
