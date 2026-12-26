// Everything the red country taught, going up, round a tower to the top step.
import { add, yawTo, polar, toward, torn, link, rim, SUNK, span, crag, tower, trail, centred } from './kit.js';

function kiteStair() {
  const C = [0, 0, 0], R = 17, at = (deg, y, r = R) => polar(C, r, deg, y);
  const parts = [], arc = (a, b, ya, yb, n) => Array.from({ length: n + 1 }, (_, i) => at(a + ((b - a) * i) / n, ya + ((yb - ya) * i) / n));
  // Landings where you wait are worn hollow: the rim rises a little, so a ball left alone stays put.
  const LIP = 0.36, bowl = (r) => ({ shape: 'lathe', profile: [0, 0.3, 0.5, 0.65, 0.8, 0.9, 1].map((k) => [r * k, -LIP * (1 - k * k)]), seg: 40 });
  const step2 = (p, r, seed) => { parts.push({ ...bowl(r), thick: 1, pos: p, mat: 'limestone' }, crag(add(p, [0, -1, 0]), r * 0.8, 7, seed)); return p; }, step = (deg, y, r, seed) => step2(at(deg, y), r, seed);
  // Start and first climb.
  parts.push({ ...torn(6.5, 8, 121, { thick: 1.2, mat: 'terracotta' }), pos: add(at(-90, 0), [1.5, 0, 0]), rot: [0, -90, 0] }, crag(add(at(-90, 0), [1.5, -1.1, 0]), 2.7, 7, 121));
  const P1 = step(-14, 3, 3.5, 122), up = [[5.5, 0, R - 0.1], ...arc(-65, -27, 0.45, 2.9, 4)], foot = at(-25.4, 3 - SUNK);
  // Ferries and lifts are shallow cradles for the same reason.
  const cradle = (w, l) => ({ shape: 'field', size: [w, l], seg: [8, 10], thick: 0.4, mat: 'timber', fn: (x, z) => -LIP + LIP * Math.min(1, (2 * x / w) ** 4 + (2 * z / l) ** 2) });
  parts.push({ shape: 'track', points: [...up, foot], width: 3.4, thick: 0.7, mat: 'limestone' });
  // Ferry one: you roll on heading at a rail, ride along it, and leave through the open side at the second landing.
  const FL = 4.4, f0 = add(P1, [0, 0, -(3.5 + 0.2 + FL / 2)]), run1 = 9.4, f1 = add(f0, [0, 0, -run1]), P2 = step2([f1[0] - FL / 2 - 0.2 - 3.3, 3, f1[2]], 3.3, 123);
  parts.push({ id: 'ferry', pos: f0, move: { type: 'slide', by: [0, 0, -run1], period: 8.6, dwell: 0.46, phase: 0.6 }, group: [
    cradle(FL, FL), { shape: 'box', size: [FL, 0.85, 0.24], pos: [0, 0.45, -FL / 2 - 0.12], mat: 'iron' }, { shape: 'box', size: [0.24, 0.85, FL + 0.24], pos: [FL / 2 + 0.12, 0.45, -0.12], mat: 'iron' },
  ] });
  // The kite stair: seven slabs, each tipped up to a lip a little above the next.
  const P3 = step(142, 8.4, 3.6, 124), n = 7, a0 = 56.5, a1 = 129.5, stair = [];
  for (let i = 0; i < n; i++) {
    const s = at(a0 + ((a1 - a0) * i) / n, 3 + (5.4 * i) / n - (i ? 0.1 : 0)), e = at(a0 + ((a1 - a0) * (i + 0.88)) / n, 3 + (5.4 * (i + 1)) / n + (i === n - 1 ? 0.06 : 0.08));
    const slab = { ...link([0, 0, 0], e.map((v, k) => v - s[k]), [2.7, 2.5, 2.3, 2.2, 2.1, 2, 1.8][i], { thick: 0.5, mat: i % 2 ? 'timber' : 'limestone' }), pos: s };
    if (i % 2) { // every second slab sways in and out like a kite on a short string
      const out = polar([0, 0, 0], [0, 0.7, 0, 0.95, 0, 1.15][i], (a0 + a1) / 2 - 36.5 + (73 * (i + 0.5)) / n), by = out.map((v) => v * 2);
      parts.push({ ...slab, id: `kite${i}`, pos: s.map((v, k) => v - out[k]), move: { type: 'slide', by, period: 4.4 - i * 0.2, phase: i * 0.13 } });
    } else parts.push(slab);
    stair.push(s, e);
  }
  // The button sits out on a stage of its own. Pressing it starts the lift: there are three
  // seconds to cross the second bridge before it leaves, or a full round to wait.
  const out = at(168, 8.4, R + 3), lift = at(194, 8.4, R + 3.5), LR = 2.3, P4 = toward(lift, at(208, 8.4, R + 0.5), LR + 0.22 + 2.8);
  P4[1] = 17;
  parts.push(span(P3, 3.6, out, 2.2, 1.7, { thick: 0.5, mat: 'limestone' }), { shape: 'disc', r: 2.2, h: 0.8, seg: 32, pos: out, mat: 'copper' }, crag(add(out, [0, -0.7, 0]), 1.6, 5, 125), { shape: 'disc', r: 1.75, h: 0.12, seg: 32, pos: add(out, [0, 0.07, 0]), mat: 'brass', button: 'lift', kind: 'button' });
  const q0 = add(toward(out, lift, rim(2.2, 1.7)), [0, -SUNK, 0]), q1 = add(toward(lift, out, LR + 0.25), [0, -SUNK, 0]);
  parts.push(link(q0, q1, 1.7, { thick: 0.5, mat: 'limestone' }), { id: 'lift', pos: lift, move: { type: 'slide', by: [0, 8.6, 0], period: 10, dwell: 0.54, phase: 0.87, when: 'lift' }, group: [{ ...bowl(LR), thick: 0.4, mat: 'timber' }] });
  step2(P4, 2.8, 126);
  // Ferry two climbs as it crosses, railed like the first. It runs off the same button, timed to be waiting when the lift gets there.
  const g0 = add(P4, [0, 0, 2.8 + 0.2 + FL / 2]), run2 = [0, 3, 5.2], g1 = add(g0, run2), P5 = step2([g1[0] + FL / 2 + 0.2 + 2.8, 20, g1[2]], 2.8, 127);
  parts.push({ id: 'ferry2', pos: g0, move: { type: 'slide', by: run2, period: 10, dwell: 0.54, phase: 0.317, when: 'lift' }, group: [
    cradle(FL, FL), { shape: 'box', size: [FL, 0.85, 0.24], pos: [0, 0.45, FL / 2 + 0.12], mat: 'iron' }, { shape: 'box', size: [0.24, 0.85, FL + 0.24], pos: [-FL / 2 - 0.12, 0.45, 0.12], mat: 'iron' },
  ] });
  // Last beam, in to the head of the tower.
  const top = [0, 21.5, 0], b0 = toward(P5, top, rim(2.8, 1)), b1 = toward(top, P5, rim(3.4, 1)); b0[1] = 20 - SUNK; b1[1] = 21.5 - SUNK;
  parts.push(link(b0, b1, 1, { mat: 'limestone', thick: 0.5 }), { shape: 'disc', r: 3.4, h: 1, seg: 44, pos: top, mat: 'limestone' },
    tower([0, 20.55, 0], 2.7, 3.7, 27, 9, 'sandstone', 129), crag([0, -6.3, 0], 3.4, 9, 128));
  // Kites on strings that go straight up. They hang beyond the outer edge of a landing, off the way and off the camera's path.
  const g = { ghost: true, kind: 'decor' };
  const kite = (p, h, turn, k = 1) => {
    parts.push({ shape: 'post', r: 0.02, h, seg: 6, pos: p, mat: 'rope', ...g }, { pos: add(p, [0, h, 0]), rot: [62, turn, 9], group: [
      { shape: 'poly', outline: [[0, -1.5 * k], [1.15 * k, -0.2 * k], [0, 2.3 * k], [-1.15 * k, -0.2 * k]], thick: 0.03, mat: 'copper', ...g },
      { shape: 'box', size: [0.07, 0.07, 3.9 * k], pos: [0, 0.07, 0.4 * k], mat: 'timber', ...g }, { shape: 'box', size: [2.36 * k, 0.07, 0.07], pos: [0, 0.07, -0.2 * k], mat: 'timber', ...g },
    ] });
    // The tail still holds the bend of the last gust.
    const a = (turn * Math.PI) / 180, t = add(p, [Math.sin(a) * 1.08 * k, h - 2 * k, Math.cos(a) * 1.08 * k]);
    parts.push({ shape: 'track', smooth: true, width: 0.05, thick: 0.05, mat: 'rope', points: Array.from({ length: 9 }, (_, i) => add(t, [Math.sin(a) * i * 0.42 + 0.22 * Math.sin(i * 1.3), -0.3 * i - 0.02 * i * i, Math.cos(a) * i * 0.42 + 0.22 * Math.cos(i * 1.7)])), ...g });
  };
  const edge = (p, r, deg) => polar(p, r, deg);
  kite(edge(top, 3.3, 40), 8.5, 200, 1.25); kite(edge(top, 3.3, 118), 12, 185); kite(edge(P3, 3.5, 130), 8, 170, 1.1); kite(edge(P1, 3.4, 300), 7.5, 215, 1.1); kite(edge(P5, 2.7, 250), 7, 190);
  const T = add(top, [0, 0.5, 0]), inward = yawTo(P5, top), route = [[5.5, 0.5, R], ...arc(-65, -27, 0.95, 3.4, 4), add(P1, [0, 0.5, 0]), add(f0, [0, 0.3, 0]), add(f1, [0, 0.3, 0]), add(P2, [0, 0.5, 0]), ...stair.map((p) => add(p, [0, 0.5, 0])),
    add(P3, [0, 0.5, 0]), add(out, [0, 0.5, 0]), add(lift, [0, 0.5, 0]), add(lift, [0, 9.1, 0]), add(P4, [0, 0.5, 0]), add(g0, [0, 0.3, 0]), add(g1, [0, 0.3, 0]), add(P5, [0, 0.5, 0]), add(b0, [0, 0.5, 0]), T, add(toward(top, P5, -1.4), [0, 0.5, 0]).map((v, i) => (i === 1 ? 22 : v))];
  return {
    parts, start: { pos: add(at(-90, 0.5), [-0.5, 0, 0]), yaw: -90 }, time: 74, killY: -10,
    feathers: [trail(up, 7), [[-1, 0], [0, 0], [1, 0]].map(([x, z]) => ({ at: [x, 0.7, z], on: 'ferry' })), trail(stair.slice(0, 13), 10), { bunch: add(out, [0, 0.9, 0]) }, { at: [0, 0.7, 0], on: 'lift' }, { at: [0, 0.7, 0], on: 'ferry2' }, trail([b0, b1], 6)],
    goals: [{ pos: toward(top, P5, -0.8).map((v, i) => (i === 1 ? 21.5 : v)), yaw: inward }],
    route,
  };
}

export default centred({ id: 'kite-stair', ...kiteStair() });
