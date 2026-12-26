// A palm house, blown flat and carried off with half its glass still in. A pane holds you for half a second. The glazing
// bars between them hold for ever, and are as wide as your hand. Keep moving, and know where the iron is when you turn.
import { polar, lift, box, disc, pad, root, rod, dock } from './kit.js';

const RAD = Math.PI / 180, deco = { ghost: true, kind: 'decor' };

/**
 * A run of glazing that starts at `at` and goes the way of `yaw`, rising by `pitch` degrees. map = one string per row, from the near
 * end: '#' a pane, '.' none. p(col, row) is a stage point on it, in cells from the middle of the near edge. rails: single file, no bar at either end.
 */
function glazing(at, yaw, pitch, map, { cell = 1.9, wide = cell, bar = 0.27, delay = 0.45, rails = false } = {}) {
  const cols = map[0].length, rows = map.length, W = cols * wide, L = rows * cell, cy = Math.cos(yaw * RAD), sy = Math.sin(yaw * RAD), cp = Math.cos(pitch * RAD), sp = Math.sin(pitch * RAD), rot = [pitch, yaw, 0];
  const p = (c, r, dy = 0) => { const x = c * wide, f = r * cell * cp; return [at[0] + x * cy - f * sy, at[1] + r * cell * sp + dy, at[2] - x * sy - f * cy]; };
  const has = (c, r) => map[r]?.[c] === '#', bars = [], panes = [];
  // Bars along the run in whole lengths, bars across cut to fit between them: no two of them share a place.
  for (let c = 0; c <= cols; c++) bars.push(box(c * wide - W / 2, 0, -L / 2, bar, L + (rails ? 0 : bar), 0.24, 'iron'));
  for (let r = rails ? 1 : 0; r <= (rails ? rows - 1 : rows); r++) for (let c = 0; c < cols; c++) bars.push(box((c + 0.5) * wide - W / 2, 0, -r * cell, wide - bar, rails ? 0.16 : bar * 0.8, 0.2, 'iron'));
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) if (has(c, r)) panes.push(box(...p(c + 0.5 - cols / 2, r + 0.5), wide - bar - 0.02, cell - (rails ? 0.18 : bar * 0.8 + 0.02), 0.07, 'glass', { rot, crumble: { delay, respawn: 4 } }));
  // The great ribs under it, bellied like a boat's.
  const ribs = [0.15, 0.5, 0.85].map((k) => ({ shape: 'track', points: [-1, -0.6, 0, 0.6, 1].map((q) => [(q * W) / 2, -0.32 - 0.9 * (1 - q * q), -L * k]), width: 0.2, thick: 0.22, mat: 'iron', ...deco }));
  return { parts: [{ pos: at, rot, group: [bars, ribs] }, panes], p, end: p(0, rows), cell, rows };
}

/** One standing rib of the house over the way, torn off at angle a1. */
const rib = (c, r, yaw, a0, a1) => ({ pos: c, rot: [0, yaw, 0], group: [{ shape: 'track', points: Array.from({ length: 13 }, (_, i) => { const a = (a0 + ((a1 - a0) * i) / 12) * RAD; return [r * Math.cos(a), r * Math.sin(a), 0]; }), width: 0.24, thick: 0.3, mat: 'iron', ...deco }] });

function glasshouse() {
  const S = { cell: 1.9, wide: 1.75, bar: 0.2, delay: 0.34 }, along = (G, list) => list.map(([c, r]) => G.p(c, r));
  // First the long wall, lying on its back: the glass that is left winds from side to side.
  const A = glazing([0, 0, -3.4], 0, 0, ['.#..', '.##.', '..#.', '..##', '...#', '..##', '....', '.##.', '##..', '#...', '##..', '.#..', '.##.', '..#.'], S), wayA = [[-0.5, 0], [-0.5, 0.6], [0, 1.5], [0.5, 2.4], [1, 3.5], [1.5, 4.5], [1, 5.5], [0.1, 6.1], [0, 7], [-0.2, 7.5], [-1, 8.5], [-1.5, 9.5], [-1, 10.5], [-0.5, 11.5], [0, 12.5], [0.5, 13.4], [0.5, 14]];
  const P1 = [A.end[0], 0, A.end[2] - 0.2 - 2.2];
  // Then up over the roof. At the top the glass is all gone, and you cross it on one bar.
  const B1 = glazing([P1[0], 0, P1[2] - 2.4], 0, 14, ['..#.', '..##', '..#.', '..#.'], S), B2 = glazing([B1.end[0], B1.end[1] + 0.05, B1.end[2] - 0.4], 0, -8, ['.##.', '....', '....', '....', '##..', '#...', '##..', '.#..'], S);
  const wayB1 = [[0.5, 0], [0.5, 0.7], [0.9, 1.5], [0.5, 2.4], [0.4, 4]], wayB2 = [[0.05, 0.2], [0, 0.9], [0, 4], [-0.6, 4.5], [-1.4, 5.4], [-1, 6.5], [-0.5, 7.4], [-0.5, 8]];
  const R = [B2.end[0] - 0.5 * S.wide, B2.end[1] - 0.12, B2.end[2] - 3], r = 2.8, a1 = 38, W = 1.34; // between the rails there is always more than a ball's width: what falls in falls through
  const C1 = glazing(dock(R, r, a1, W, 0.06), a1 - 90, 0, ['#', '#', '#', '#'], { cell: 2.1, wide: W, bar: 0.18, delay: 0.36, rails: true }), n1 = C1.end;
  const a2 = 84, K = polar(n1, 1.35, (a1 + a2) / 2), C2 = glazing(polar(K, 1.35, a2, K[1] - 0.05), a2 - 90, -5, ['#', '#', '#', '#', '#'], { cell: 2.1, wide: 1.32, bar: 0.17, delay: 0.34, rails: true }), END = polar(C2.end, 3.5, a2, C2.end[1] - 0.1);
  // The lantern off the top of the dome: glass and nothing else.
  const g1 = 172, G1 = polar(R, r + 0.05, g1), step = 2.1, wide = 1.35, line = [], bends = { 3: -50, 6: 44, 9: -40 }; let q = G1, h = g1;
  for (let k = 0; k < 12; k++) { const b = bends[k]; if (b) h += b; const m = polar(q, step / 2 + (b ? 0.5 : 0), h); line.push([m, h]); q = polar(m, step / 2, h); }
  const G = polar(q, 2.6, h, R[1] - 0.1), start = lift([...along(A, wayA), P1, ...along(B1, wayB1), ...along(B2, wayB2), R]), fe = (G2, list) => list.map(([c, w]) => ({ at: G2.p(c, w, 0.7) }));
  return {
    id: 'glasshouse', time: 28, start: { pos: [-0.5 * S.wide, 0.6, 0.6], yaw: 0 }, killY: -9,
    parts: [
      box(0, 0, 0, 8.2, 6.4, 1, 'marble'), root(0, 0, 0, 3.6, 7), A.parts, box(...P1, 7, 4.4, 0.9, 'marble'), root(...P1, 2.5, 7), B1.parts, B2.parts,
      box(B1.end[0], B1.end[1] + 0.02, B1.end[2] - 0.2, 7.9, 0.36, 0.4, 'iron'),
      disc(...R, r, 0.5, 'iron'), root(R[0], R[1] - 0.2, R[2], 2.3, 9), C1.parts, disc(...K, 1.3, 0.4, 'iron'), root(K[0], K[1] - 0.1, K[2], 1, 5), C2.parts, box(...END, 6.6, 6.8, 1, 'marble', { rot: [0, a2 - 90, 0] }), root(...END, 3.2, 8),
      line.map(([m, a], k) => box(m[0], m[1] - 0.004 * k, m[2], wide, step - 0.03, 0.07, 'glass', { rot: [0, a - 90, 0], crumble: { delay: 0.25, respawn: 4 } })), disc(...G, 2.6, 0.7, 'marble'), root(...G, 2.4, 8),
      [[1, 0, 180], [-8, 0, 128], [-17, 40, 180], [-26, 0, 100]].map(([z, x, y]) => rib([0, -0.6, z - 2], 5.8, 0, x, y)), [[-40, 0, 150], [-49, 20, 180]].map(([z, x, y]) => rib([0, 0.8, z], 6, 0, x, y)),
    ],
    feathers: [fe(A, wayA.slice(2, -1)), fe(B1, wayB1.slice(1, 4)), fe(B2, [[0, 1.5], [0, 2.5], [0, 3.5], ...wayB2.slice(4, 6)]), fe(C1, [[0, 1], [0, 2.5]]), fe(C2, [[0, 2.5]]), { bunch: A.p(-1.5, 8.5, 0.7) }].flat(),
    goals: [{ pos: polar(END, 1.6, a2), yaw: a2 - 90 }, { type: 'gale', skip: 1, pos: polar(G, 0.9, h), yaw: h - 90 }],
    route: [...start, ...lift([C1.p(0, 0), C1.end, K, C2.p(0, 0), C2.end, END, polar(END, 3, a2)])],
    galeRoute: [...start, ...lift([...line.map((v) => v[0]), G, polar(G, 2.3, h)])],
  };
}

export default glasshouse();
