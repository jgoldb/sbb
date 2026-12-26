// Railway torn up with the ground still in mind. The ball sinks between the rails and they hold it: through a bend they will
// carry you faster than any floor would, up to a point. Where the line forks, one of the two goes nowhere. Where one rail
// is gone, lean on the other.
import { frames } from '../../sim/shapes.js';
import { polar, lift, box, track, beam, root, rod, meander, P } from './kit.js';

// The ball rests on both inner edges with its middle 0.392 over the rail heads, 0.108 less than on a flat floor.
const GAUGE = 0.62, HEAD = 0.13, OFF = (GAUGE + HEAD) / 2, SINK = 0.112;

function branchLine() {
  const RAD = Math.PI / 180, ghost = { ghost: true, kind: 'decor' };
  const add = (a, b, k) => a.map((v, i) => v + b[i] * k);
  /** Everything about a stretch of line: frames of its middle at rail height, and points beside it. */
  const line = (points) => {
    const fr = frames({ points, smooth: true }), len = fr[fr.length - 1].len;
    const f = (s) => { let i = 1; while (i < fr.length - 1 && fr[i].len < s) i++; const a = fr[i - 1], b = fr[i], k = (s - a.len) / (b.len - a.len || 1), mix = (u, v) => u.map((q, j) => q + (v[j] - q) * k); return { o: mix(a.o, b.o), s: mix(a.s, b.s), n: mix(a.n, b.n), t: mix(a.t, b.t) }; };
    return { len, f, at: (s, x, y = 0) => { const q = f(s); return add(add(q.o, q.s, x), q.n, y); }, bank: (s) => (Math.asin(Math.max(-1, Math.min(1, -f(s).s[1]))) * 180) / Math.PI };
  };
  const strip = (L, s0, s1, x, y, w, mat, thick, step = 0.6, more = {}) => { const n = Math.max(1, Math.round((s1 - s0) / step)), off = typeof x === 'function' ? x : () => x;
    return { shape: 'track', smooth: false, width: w, thick, mat, ...more, points: Array.from({ length: n + 1 }, (_, i) => { const s = s0 + ((s1 - s0) * i) / n; return { p: L.at(s, off(s), y), bank: L.bank(s) }; }) }; };
  /**
   * Lays the line: missing = { l: [[from, to], ...], r: [...] } are the stretches where a rail was torn off. mouth = metres at the start over which
   * the rails close in from the sides; tail = metres of deck under the end.
   */
  const lay = (L, { l = [], r = [], mouth = 3.6, tail = 1, broken = false } = {}) => {
    const out = [];
    for (const [side, gone] of [[-1, l], [1, r]]) {
      let s = 0; const flare = (a, b) => (q) => { const k = Math.max(0, 1 - (q - a) / (s === 0 ? mouth : 1.6)), e = Math.max(0, 1 - (b - q) / 1.2); return side * (OFF + 0.75 * k * k + (b < L.len ? 0.25 * e * e : 0)); };
      for (const [a, b] of [...gone, [L.len, L.len]]) { if (a - s > 0.5) out.push(strip(L, s, a, flare(s, a), 0, HEAD, 'steel', 0.24), strip(L, s, a, flare(s, a), -0.2, 0.26, 'iron', 0.07, 0.6, ghost)); s = b; }
      // With one rail gone, a plank beside the other is all there is. It stops short of where the lost rail was.
      for (const [a, b] of gone) out.push(strip(L, a - 1.4, b + 1.8, side * -0.06, -SINK, 0.36, 'timber', 0.2));
    }
    if (mouth) out.push(track([{ p: L.at(0, 0, -SINK), w: 2.5 }, { p: L.at(mouth, 0, -SINK), w: 1.1 }, { p: L.at(mouth + 1, 0, -SINK), w: 1 }], 2, 'timber', { thick: 0.2, smooth: false }));
    if (tail) out.push(track([{ p: L.at(L.len - tail, 0, -SINK), w: 0.6 }, { p: L.at(L.len, 0, -SINK), w: 0.6 }], 0.6, 'timber', { thick: 0.2, smooth: false }));
    // The sleepers are drawn only: solid, their ends would hold up a ball that has jumped the rail, neither lost nor saved.
    for (let s = mouth ? 1.8 : 0.4; s < L.len - 0.3; s += 1.05) { const w = 0.86 + 0.1 * Math.sin(s * 5.1); out.push(beam(L.at(s, -w, -0.27 - 0.03), L.at(s, w - 0.08 * Math.sin(s * 3), -0.27 - 0.03), 0.27, 'timber', { thick: 0.18, ...ghost })); }
    out.push(strip(L, 0.6, L.len - (broken ? 2.5 : 0.3), 0, -0.47, 0.5, 'iron', 0.62, 1.2));
    return out;
  };
  const deck = (c, w, d, yaw, r = 2.6) => [{ ...box(c[0], c[1] - SINK, c[2], w, d, 0.5, 'timber'), rot: [0, yaw - 90, 0] }, root(c[0], c[1] - 0.5, c[2], r, 7, 'basalt', yaw)];
  const ahead = (p, h, k) => polar(p, k, h);
  // First leg: out of the station, a dip, a wide bend left.
  const Y = 6, Z = 40, a = meander([0, Y, Z - 3.4], 90, 1, [{ len: 6, drop: 0.3 }, { len: 9, drop: 1.6 }, { len: 6, drop: -0.6 }, { r: 8.6, turn: 80, drop: -0.6, bank: -8 }, { len: 4 }]), A = line(a.points.map((q) => ({ ...q, w: 1 })));
  const p1 = P(a.points.at(-1)), h1 = a.heading, d1 = ahead(p1, h1, 2.6);
  // Fork one: the straight way is broken off. The line goes on to the right.
  const side = (c, h, o) => polar(c, o, h - 90);
  const s1 = side(ahead(p1, h1, 5.2), h1, 1), w1 = side(ahead(p1, h1, 5.2), h1, -2.5); // so far apart that a ball between two mouths falls instead of sitting there
  const b = meander(s1, h1, 1, [{ len: 7 }, { r: 7.8, turn: -120, drop: -1.4, bank: 9 }, { len: 6, drop: 1 }, { len: 6, drop: -1 }]), B = line(b.points);
  const wrong1 = line(meander(w1, h1, 1, [{ len: 6 }, { r: 14, turn: 24, drop: 0.4 }]).points);
  const p2 = P(b.points.at(-1)), h2 = b.heading, d2 = ahead(p2, h2, 2.6), s2 = side(ahead(p2, h2, 5.2), h2, -1), w2 = side(ahead(p2, h2, 5.2), h2, 2.5);
  const c = meander(s2, h2, 1, [{ len: 4 }, { r: 9, turn: 70, drop: 0.6, bank: -8 }, { len: 4 }, { r: 7, turn: -80, drop: 0.8, bank: 5 }, { len: 5, drop: -0.4 }]), C = line(c.points);
  const wrong2 = line(meander(w2, h2, 1, [{ len: 6 }, { r: 12, turn: -30, drop: -0.5 }]).points);
  const p3 = P(c.points.at(-1)), h3 = c.heading, d3 = ahead(p3, h3, 2.6);
  // Last leg: over the top of a hump, where the rails can only hold what is not already flying, then first one rail gone and then the other.
  const s3 = ahead(p3, h3, 5.2), d = meander(s3, h3, 1, [{ len: 4 }, { r: 8, turn: -75, drop: 0.8, bank: 10 }, { len: 6, drop: -2 }, { len: 6, drop: 2.2 }, { len: 4, drop: 0.2 }, { r: 7.4, turn: 65, bank: -4 }, { r: 7.4, turn: -62, bank: 4 }, { len: 3 }]), D = line(d.points);
  const p4 = P(d.points.at(-1)), h4 = d.heading, END = ahead(p4, h4, 4);
  // A signal, its arm at danger for the way that is broken off.
  const signal = (c, h, o, k, arm) => { const q = side(ahead(c, h, k), h, o), y = q[1], n = side([0, 0, 0], h, 1); return [rod([q[0], y - 2, q[2]], [q[0], y + 4.6, q[2]], 0.11, 'timber', { r2: 0.08, ...ghost }), rod([q[0], y + 4.2, q[2]], [q[0] + n[0] * arm * 1.25, y + 4.2 + (arm > 0 ? -0.55 : 0), q[2] + n[2] * arm * 1.25], 0.09, 'copper', { r2: 0.13, ...ghost }), { shape: 'dome', r: 0.13, pos: [q[0] - n[0] * arm * 0.22, y + 4.2, q[2] - n[2] * arm * 0.22], mat: 'glass', seg: 12, rings: 8, ...ghost }, rod([q[0], y - 0.6, q[2]], [q[0] - n[0] * o * 0.4, y - 0.6, q[2] - n[2] * o * 0.4], 0.09, 'iron', ghost)]; };
  // Goods wagon, tipped off the end of a line. Drawn only, and never over the road.
  const wagon = (pos, rot) => ({ pos, rot, group: [box(0, 0, 0, 1.9, 4.2, 0.16, 'timber', ghost), [-1, 1].map((k) => [box(k * 0.92, 1, 0, 0.1, 4.2, 1, 'timber', ghost), box(0, 1, k * 2.06, 1.76, 0.1, 1, 'timber', ghost), box(k * 0.5, -0.16, 0, 0.16, 4.5, 0.34, 'iron', ghost), rod([-0.62, -0.55, k * 1.3], [0.62, -0.55, k * 1.3], 0.07, 'steel', ghost),
    [-1, 1].map((j) => ({ shape: 'post', pos: [j * 0.38 - 0.06, -0.55, k * 1.3], rot: [0, 0, -90], r: 0.42, h: 0.12, seg: 24, mat: 'iron', ...ghost })), [-1.4, 0, 1.4].map((z) => box(k * 0.99, 1.02, z, 0.06, 0.14, 1.04, 'iron', ghost)), rod([k * 0.55, -0.32, -2.25], [k * 0.55, -0.32, -2.6], 0.13, 'iron', ghost)])] });
  const along = (L, n = 2.5) => Array.from({ length: Math.round(L.len / n) + 1 }, (_, i) => L.at((L.len * i) / Math.round(L.len / n), 0, -SINK));
  return {
    id: 'branch-line', time: 42, start: { pos: [0, Y + 0.6, Z + 1.5], yaw: 0 }, killY: -9,
    parts: [
      deck([0, Y, Z], 5, 6.8, 90), lay(A, { r: [[22.5, 31]] }),
      deck(side(d1, h1, -0.75), 7, 5.2, h1), lay(B, { r: [[11.5, 19]], l: [[24, 28.5]] }), lay(wrong1, { broken: true, tail: 0 }),
      deck(side(d2, h2, 0.75), 7, 5.2, h2), lay(C, { r: [[7.5, 15.5]], l: [[21, 28]] }), lay(wrong2, { broken: true, tail: 0 }),
      deck(d3, 4.8, 5.2, h3), lay(D, { l: [[21, 26.5], [42, 47]], r: [[31.5, 38]] }), deck(END, 7.4, 7, h4, 3.4),
      signal(d1, h1, 3.3, 1.6, -1), signal(d2, h2, -3.3, 1.6, 1), signal([0, Y, Z], 90, 3.2, 2.4, 1),
      wagon(add(wrong1.at(wrong1.len, 0), [Math.cos(h1 * RAD) * 6, -2.6, -Math.sin(h1 * RAD) * 6 + 1.5], 1), [38, h1 + 60, 24]), wagon(add(wrong2.at(wrong2.len, 0), [4.5, -3.5, -3], 1), [-50, h2 + 10, 160]),
    ],
    feathers: [
      [[A, 6], [B, 6], [C, 5], [D, 7]].flatMap(([L, n]) => Array.from({ length: n }, (_, i) => ({ at: L.at((L.len * (i + 0.7)) / n, 0, 0.6) }))), { bunch: wrong1.at(wrong1.len - 0.7, 0, 0.6) }].flat(), // the bunch: out to the end of the broken line, and back again
    goals: [{ pos: add(ahead(END, h4, 1.2), [0, -SINK, 0], 1), yaw: h4 - 90 }],
    route: lift([...along(A), [d1[0], d1[1] - SINK, d1[2]], ...along(B), [d2[0], d2[1] - SINK, d2[2]], ...along(C), [d3[0], d3[1] - SINK, d3[2]], ...along(D), ahead(END, h4, 2.8)]),
  };
}

export default branchLine();
