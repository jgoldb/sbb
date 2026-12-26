// Beams from one stone needle to the next, each a little narrower. The last one has a corner in it and no rest.
import { polar, centre, lift, trail, beam, root, dock, pad, ang } from './kit.js';

function needle() {
  const N = [[7, 1, -13], [-5, 2.4, -20], [6, 4, -30], [-7, 5.6, -36], [5, 7.4, -47], [-3, 8.4, -58]], END = [6, 9.5, -84], r = 2.6;
  const W = [2.3, 2.15, 2, 1.9, 1.8, 1.7];
  const stops = [[0, 0, 0], ...N], docks = N.map(() => []), beams = [], line = [];
  for (let i = 0; i < N.length; i++) {
    const p = stops[i], q = stops[i + 1], w = W[i];
    const from = dock(p, i ? r : 4, ang(p, q), w), a2 = ang(q, p), to = dock(q, r, a2, w);
    if (i) docks[i - 1].push([ang(p, q), w]);
    docks[i].push([a2, w]);
    beams.push(beam(from, to, w, i % 2 ? 'timber' : 'iron')); line.push(from, to, q);
  }
  const a0 = ang(stops[0], N[0]), last = N[N.length - 1], bend = [7, 9, -68], w = 1.6;
  docks[5].push([ang(last, bend), w]);
  const crooked = [dock(last, r, ang(last, bend), w), bend, [-1, 9.3, -74], dock(END, 3.6, ang(END, [-1, 0, -74]), w)];
  // The brave way: the crooked beam again, but a rail, twice as long, with three corners in it and nothing to stop on.
  const G = [-39, 8.5, -49], p3 = N[3], rw = 0.76, k1 = [-15.5, 6.3, -45], k2 = [-22.5, 7, -36.5], k3 = [-30.5, 7.7, -47], g1 = ang(p3, k1), ga = ang(k3, G);
  docks[3].push([g1, rw]);
  const rail = [dock(p3, r, g1, rw), k1, k2, k3, dock(G, 2.6, ga + 180, rw)];
  return {
    id: 'needle', time: 44, start: { pos: polar([0, 0.6, 0], 2, a0 + 180), yaw: a0 - 90 }, killY: -10,
    parts: [
      pad([0, 0, 0], 4, [[a0, W[0]]], 'basalt', { chip: 0.3 }), root(0, 0, 0, 3.8, 9),
      N.map((c, i) => [pad(c, r, docks[i], 'marble', { thick: 0.5, n: 24 }), root(c[0], c[1] - 0.1, c[2], 1.6, 13 + (i % 3) * 3, 'basalt', i * 40)]),
      beams, { shape: 'track', points: crooked, width: w, thick: 0.5, smooth: false, mat: 'iron' },
      { shape: 'track', points: rail, width: rw, thick: 0.45, smooth: false, mat: 'steel' },
      pad(G, 2.6, [[ga + 180, rw]], 'marble', { thick: 0.6 }), root(G[0], G[1], G[2], 2.3, 18),
      pad(END, 3.6, [[ang(END, [-1, 0, -74]), w]], 'marble', { thick: 0.8 }), root(...END, 3.3, 16),
    ],
    feathers: [beams.map((b, i) => ({ line: lift(b.points, 0.7).map((p, k, l) => p.map((v, j) => v + (l[1 - k][j] - v) * 0.22)), n: i < 2 ? 4 : 3 })), trail(crooked, 9, { smooth: false }), { bunch: [k2[0], k2[1] + 0.7, k2[2]] }].flat(2),
    goals: [{ pos: [6, 9.5, -85.6], yaw: 0 }, { type: 'gale', skip: 1, pos: polar(G, 1, ga), yaw: ga - 90 }],
    route: lift([...line, ...crooked, END, [6, 9.5, -87]]),
    galeRoute: lift([...line.slice(0, 12), ...centre(rail, 3, { smooth: false }), G, polar(G, 2.4, ga)]),
  };
}

export default needle();
