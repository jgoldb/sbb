// The wind blows from the left, and then from the right, and then from the left. It is never stronger than you can lean,
// so there is no need to wait for it: keep walking and change sides when it does. Clefts in the rock are the places to breathe.
import { polar, centre, lift, trail, track, root, stack, keel, dock, pad, ang, meander, P } from './kit.js';

function crosswind() {
  const zones = [], parts = [];
  /**
   * An open ridge. The same stretch of air is pushed from either side by turns, all along the ridge at once, so that one beat is
   * enough to learn. gates = metres along it where a cleft gives shelter (half = half its length).
   */
  const ridge = (pts, w, { F, T, gates = [], half = 1.7, phase = 0, straight = false, mat = 'basalt', deep = 2.6 }) => {
    const c = centre(pts, 0.5, { smooth: !straight }), at = [0]; for (let i = 1; i < c.length; i++) at.push(at[i - 1] + Math.hypot(...c[i].map((v, k) => v - c[i - 1][k])));
    const L = at[at.length - 1], pos = (s) => { let i = 1; while (i < c.length - 1 && at[i] < s) i++; const k = (s - at[i - 1]) / (at[i] - at[i - 1]); return c[i - 1].map((v, j) => v + (c[i][j] - v) * k); };
    const open = []; let s = 0; for (const g of [...gates, L + half]) { open.push([s, g - half]); s = g + half; }
    for (const [a, b] of open) { const n = straight ? 1 : Math.max(1, Math.round((b - a) / 4));
      for (let i = 0; i < n; i++) { const p = pos(a + ((b - a) * i) / n), q = pos(a + ((b - a) * (i + 1)) / n), h = ang(p, q), m = p.map((v, k) => (v + q[k]) / 2), r = polar([0, 0, 0], F, h - 90);
        for (const k of [1, -1]) zones.push({ type: 'wind', pos: [m[0], m[1] + 1.4, m[2]], yaw: h - 90, size: [5, 5 + Math.abs(q[1] - p[1]), Math.hypot(q[0] - p[0], q[2] - p[2])], force: [k * r[0], 0, k * r[2]], pulse: { period: T, duty: 0.48, phase: phase + (k > 0 ? 0 : 0.5) } }); } }
    // A cleft: sheaves of standing basalt on both sides of the road.
    for (const g of gates) { const p = pos(g), h = ang(pos(g - 0.6), pos(g + 0.6)); for (const k of [-1, 1]) [[-0.95, 1.4, 2.4, 9], [0.85, 1.45, 3.3, 11], [0.1, 1.4, 1.2, 7, 2.1]].forEach(([l, r, up, deepS, off = 0], i) => { const q = polar(polar(p, l * k, h), k * (w / 2 + r + 0.12 + off), h - 90); parts.push(stack(q[0], p[1] + up - 0.4 * k * (i - 1), q[2], r, deepS, g * 13 + i * 9)); }); }
    parts.push(track(pts, w, mat, { thick: 0.6, smooth: !straight }), keel(pts, w, 'basalt', deep, { smooth: !straight }));
    return { c, pos, L };
  };
  const Z = 34, S = [0, 0, Z], c1 = [0, 2, Z - 42], R = 3;
  const r1 = ridge([dock(S, 3.6, 90, 1.7), dock(c1, R, 270, 1.7)], 1.7, { F: 7.5, T: 3.6, gates: [17.5], straight: true });
  const bend = meander(dock(c1, R, 130, 1.55), 130, 1.55, [{ len: 6, drop: -0.8 }, { r: 15, turn: -112, drop: -4 }, { len: 6, drop: -0.6 }]).points, h2 = 18, tip = P(bend.at(-1));
  const c2 = polar(tip, Math.sqrt(R * R - 0.775 ** 2), h2), r2 = ridge(bend, 1.55, { F: 8, T: 3.4, gates: [20.5] });
  const END = [c2[0] + 8, c2[1] + 3, c2[2] - 34], a3 = ang(c2, END), r3 = ridge([dock(c2, R, a3, 1.25), dock(END, 4, a3 + 180, 1.25)], 1.25, { F: 9, T: 3.2, gates: [14.5], straight: true });
  const G = [c2[0] + 27, c2[1] + 3.5, c2[2] + 8], ag = ang(c2, G), rg = ridge([dock(c2, R, ag, 0.8), dock(G, 2.4, ag + 180, 0.8)], 0.8, { F: 9.5, T: 3, straight: true, mat: 'marble', deep: 1.4 });
  return {
    id: 'crosswind', time: 36, start: { pos: [0, 0.6, Z + 1.2], yaw: 0 }, killY: -12,
    parts: [
      pad(S, 3.6, [[90, 1.7]], 'marble', { chip: 0.2 }), root(...S, 3.4, 8), pad(c1, R, [[270, 1.7], [130, 1.55]], 'marble', { chip: 0.2 }), root(...c1, 2.8, 9, 'basalt', 30),
      pad(c2, R, [[h2 + 180, 1.55], [a3, 1.25], [ag, 0.8]], 'marble', { chip: 0.2 }), root(...c2, 2.8, 9, 'basalt', 60), pad(END, 4, [[a3 + 180, 1.25]], 'marble', { chip: 0.2 }), root(...END, 3.8, 10), pad(G, 2.4, [[ag + 180, 0.8]], 'marble'), root(...G, 2.2, 14), parts],
    zones,
    feathers: [
      trail(r1.c, 6), trail(centre(bend), 7), trail(r3.c, 4),
      // Half way along the bare ridge, where there is nothing to stand behind.
      { bunch: lift([rg.pos(rg.L * 0.52)], 0.7)[0] },
    ].flat(),
    goals: [{ pos: polar(END, 1.6, a3), yaw: a3 - 90 }, { type: 'gale', skip: 2, pos: polar(G, 0.8, ag), yaw: ag - 90 }],
    route: lift([S, ...r1.c, c1, ...centre(bend), c2, ...r3.c, END, polar(END, 3, a3)]),
    galeRoute: lift([S, ...r1.c, c1, ...centre(bend), c2, ...rg.c, G, polar(G, 2, ag)]),
  };
}

export default crosswind();
