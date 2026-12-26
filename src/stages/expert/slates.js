// The roof of a church, torn off whole and broken in five. Along the ridge; across a length of it that has rolled over
// until one pitch is nearly flat, where the loose slates go when you touch them; through the bell-cote and over the gap;
// and last a pitch with nothing but loose slates on it. The transept went its own way: its ridge is loose from end to end.
import { lift, box, root, slab, rod } from './kit.js';

const RAD = Math.PI / 180, PITCH = 34;

/**
 * A length of roof with its ridge from a to b (top of the ridge). w = width of the ridge roll, s = length of the slopes [left, right],
 * bare = side whose slates are laid one by one (-1 left, 1 right), roll > 0 lifts the right side.
 * at(x, z): stage point on the bare slope, x metres down it, z metres from a.
 */
function roof(a, b, { w = 1.6, s = [4.6, 4.6], roll = 0, bare = 0, ridge = true, truss = 3.4 } = {}) {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], L = Math.hypot(...d), yaw = Math.atan2(-d[0], -d[2]), pit = Math.asin(d[1] / L), p = PITCH * RAD, c = Math.cos(p), k = Math.sin(p), rl = roll * RAD, rot = [pit / RAD, yaw / RAD, roll];
  const side = (g, len) => ({ shape: 'box', size: [len, 0.32, L], pos: [g * (w / 2 + (len / 2) * c), (-len / 2) * k, -L / 2], rot: [0, 0, -g * PITCH], mat: 'slate' });
  const out = [], n = Math.max(2, Math.round(L / truss)), wood = { ghost: true, kind: 'decor', seg: 8 }, joist = (p, q) => ({ shape: 'track', points: [p, q], smooth: false, width: 0.2, thick: 0.24, mat: 'timber', ...wood });
  if (ridge) out.push(box(0, 0, -L / 2, w, L, 0.42, 'copper'));
  for (const g of [-1, 1]) if (s[(g + 1) / 2] && g !== bare) out.push(side(g, s[(g + 1) / 2]));
  // Trusses: rafters, a tie and a king post, black with age. The tie has snapped in every third.
  for (let i = 0; i <= n; i++) {
    const z = -0.35 - ((L - 0.7) * i) / n, foot = (g, len) => [g * (w / 2 + len * 0.94 * c), -len * 0.94 * k - 0.52, z], l = foot(-1, s[0] || 1.2), r = foot(1, s[1] || 1.2);
    out.push(joist([0, -0.5, z], l), joist([0, -0.5, z], r), rod([0, -0.6, z], [0, Math.min(l[1], r[1]) - 0.1, z], 0.12, 'timber', wood));
    out.push(i % 3 === 1 ? joist(l, [l[0] * 0.35, l[1] - 0.25, z]) : joist(l, r));
  }
  const put = (x, y, z) => { // the same turns as rot
    const x1 = x * Math.cos(rl) - y * Math.sin(rl), y1 = x * Math.sin(rl) + y * Math.cos(rl), y2 = y1 * Math.cos(pit) - z * Math.sin(pit), z2 = y1 * Math.sin(pit) + z * Math.cos(pit);
    return [a[0] + x1 * Math.cos(yaw) + z2 * Math.sin(yaw), a[1] + y2, a[2] - x1 * Math.sin(yaw) + z2 * Math.cos(yaw)];
  }, at = (x, z) => put((bare || 1) * (w / 2 + x * c), -x * k, -z);
  let seed = 3;
  return { part: { pos: a, rot, group: out }, rot, L, at, top: (z) => put(0, 0, -z),
    /** Slates that hold, and slates that do not: [x, z, width, depth] on the bare slope. */
    firm: (list) => list.map(([x, z, w2, d2]) => ({ shape: 'box', size: [w2, 0.32, d2], pos: at(x, z), rot: [rot[0], rot[1], roll - bare * PITCH], mat: 'slate' })),
    loose: (list, delay, w2 = 1.96, d2 = 1.96) => list.map(([x, z]) => ({ shape: 'poly', outline: slab(w2, d2, seed++), thick: 0.2, pos: at(x, z), rot: [rot[0], rot[1], roll - bare * PITCH], mat: 'slate', crumble: { delay, respawn: 4 } })) };
}

function slates() {
  const T = 14, A = roof([0, T, -3.6], [0, T - 1.1, -15], { w: 1.35 }), A2 = roof([0.1, T - 1.25, -15.2], [4.6, T - 0.3, -26.5], { w: 1.2 });
  // The second length has rolled 17 degrees: its right-hand pitch falls 17 degrees, the other hangs almost sheer.
  const b0 = [2, T - 0.4, -27.1], B = roof(b0, [b0[0], b0[1], b0[2] - 24], { w: 1.2, s: [3.4, 6.4], roll: 17.5, bare: 1 });
  const cote = B.at(2.4, 26.45), [cx, cy, cz] = [cote[0], cote[1] - 0.35, cote[2]];
  const C = roof([cx, cy - 0.55, cz - 4.35], [cx + 7, cy - 1.2, cz - 17], { w: 1.15 }), c1 = C.top(C.L), P = [c1[0] + 1, c1[1] - 0.08, c1[2] - 1.9];
  // The last length rolled the other way. Every slate on it is loose.
  const d0 = [P[0] + 6.4, P[1] - 0.05, P[2] - 2.45], D = roof(d0, [d0[0] + 1.5, d0[1] - 0.4, d0[2] - 16], { w: 1.2, s: [6.4, 3.4], roll: -21, bare: -1 }), e = D.at(3.2, 19), END = [e[0], e[1] - 0.4, e[2]];
  // The transept, gone off to the left with its gable.
  const g0 = [cx - 2.45, cy - 0.12, cz + 0.6], gm = [g0[0] - 12.5, g0[1] + 0.9, g0[2] - 4], G = roof(g0, gm, { ridge: false, w: 0.8, s: [3.6, 3.6] }), H = roof([gm[0] - 0.12, gm[1] - 0.06, gm[2] + 0.08], [gm[0] - 12.5, gm[1] + 1.1, gm[2] + 5.5], { ridge: false, w: 0.8, s: [3.6, 3.6] }), g1 = H.top(H.L), GE = [g1[0] - 1.9, g1[1] - 0.05, g1[2] + 0.8];
  const tiles = [G, H].flatMap((q) => Array.from({ length: 8 }, (_, i) => { const l = q.L / 8, p = q.top(l * (i + 0.5)); return { shape: 'poly', outline: slab(0.92, l - 0.04, i + 2), thick: 0.3, pos: [p[0], p[1] + 0.02, p[2]], rot: q.rot, mat: 'copper', crumble: { delay: 0.21, respawn: 4 } }; }));
  const pier = (x) => [box(cx + x, cy + 3.5, cz - 1.95, 0.8, 0.9, 3.5, 'marble'), box(cx + x, cy + 3.75, cz - 1.95, 1.05, 1.15, 0.25, 'marble')];
  const lane = (i) => 2.9 + 1.25 * Math.sin(i * 1.05);
  return {
    id: 'slates', time: 28, start: { pos: [0, T + 0.6, 1], yaw: 0 }, killY: 0,
    parts: [
      box(0, T, 0, 6, 7, 1.1, 'marble'), root(0, T, 0, 3.2, 7), A.part, A2.part, B.part,
      B.firm([[2.6, 1.9, 5.2, 3.8], [1.4, 9.35, 2.5, 2.4], [4.6, 15.25, 2.5, 2.4], [2.4, 22.3, 4.8, 3.4]]),
      B.loose([[1.1, 4.8], [3.1, 4.8], [5.1, 4.8], [0.9, 7.05], [2.9, 7.05], [1.5, 11.65], [3.5, 11.65], [2.3, 13], [5.4, 13], [4.2, 17.6], [2.2, 17.6], [2.2, 15.4], [3.4, 19.6], [1.4, 19.6]].filter((q) => q[1] !== 13), 0.36),
      B.loose([[4.4, 13.3]], 0.33, 2.4, 1.3),
      box(cx, cy, cz, 4.8, 5, 0.9, 'marble'), root(cx, cy, cz, 2.4, 6), pier(-1.75), pier(1.75), box(cx, cy + 4.35, cz - 1.95, 4.9, 1, 0.6, 'marble'),
      C.part, box(...P, 4.6, 4.4, 0.9, 'marble', { rot: [0, C.rot[1], 0] }), root(...P, 2.2, 7),
      D.part, D.loose(Array.from({ length: 16 }, (_, i) => [lane(i >> 1) + (i & 1 ? 0.72 : -0.72), 1.05 + (i >> 1) * 2]), 0.34, 1.4),
      box(...END, 6.5, 6.5, 1, 'marble'), root(...END, 3.2, 8),
      G.part, H.part, tiles, box(...GE, 5, 5, 0.9, 'marble', { rot: [0, H.rot[1], 0] }), root(...GE, 2.4, 9),
    ],
    feathers: [{ bunch: lift([G.top(8)], 0.7)[0] }, { line: lift([A.top(1), A.top(A.L - 1)], 0.7), n: 5 }, { line: lift([A2.top(1), A2.top(A2.L - 1)], 0.7), n: 5 }, lift([B.at(2.6, 2), B.at(1.5, 9.3), B.at(4.4, 15.2), B.at(2.4, 22)], 0.7).map((at) => ({ at })), { line: lift([C.top(1), C.top(C.L - 1)], 0.7), n: 5 },
      Array.from({ length: 6 }, (_, i) => ({ at: lift([D.at(lane(i + 1), 3 + i * 2)], 0.7)[0] }))].flat(),
    goals: [{ pos: [END[0], END[1], END[2] - 1.6], yaw: 0 }, { type: 'gale', skip: 1, pos: [GE[0] - 0.7, GE[1], GE[2] + 0.35], yaw: H.rot[1] }],
    route: lift([A.top(0), A.top(A.L), A2.top(0), A2.top(A2.L), B.at(2.6, 2), B.at(1.3, 9.35), B.at(4.6, 15.25), B.at(2.6, 21.9), [cx, cy, cz + 1.5], [cx, cy, cz - 2.4], C.top(1), C.top(C.L), P, ...Array.from({ length: 8 }, (_, i) => D.at(lane(i), 1.05 + i * 2)), END, [END[0], END[1], END[2] - 3]]),
    galeRoute: lift([A.top(0), A.top(A.L), A2.top(0), A2.top(A2.L), B.at(2.6, 2), B.at(1.3, 9.35), B.at(4.6, 15.25), B.at(2.6, 21.9), [cx, cy, cz + 1.2], G.top(0), G.top(G.L), H.top(0), H.top(H.L), GE, [GE[0] - 2, GE[1], GE[2] + 0.9]]),
  };
}

export default slates();
