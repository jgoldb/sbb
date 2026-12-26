// The top hamper of a full-rigged ship, without the ship. The yards swing about their masts, slowly, as if she were still
// rolling: go out along one, wait for its end to come round to the rope, and cross. The tops are the only places to rest.
import { polar, lift, disc, root, rod, ang } from './kit.js';

const deco = { ghost: true, kind: 'decor' }, mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);

function rigging() {
  const R = 3, sag = (k) => 4 * k * (1 - k);
  // A footrope: four cables side by side, tarred and lashed. Solid as one flat way 1.3 wide. part = which stretch of it, 0..1.
  const cable = (a, b, dip, part = [0, 1], origin = [0, 0, 0]) => {
    const L = Math.hypot(b[0] - a[0], b[2] - a[2]), s = [-(b[2] - a[2]) / L, 0, (b[0] - a[0]) / L], n = Math.max(4, Math.round((L * (part[1] - part[0])) / 1.6));
    const at = (k, o = 0, dy = 0) => { const p = mix(a, b, k); return [p[0] + s[0] * o - origin[0], p[1] - dip * sag(k) + dy - origin[1], p[2] + s[2] * o - origin[2]]; }, ks = Array.from({ length: n + 1 }, (_, i) => part[0] + ((part[1] - part[0]) * i) / n);
    return [[-0.495, -0.165, 0.165, 0.495].map((o) => ({ shape: 'track', points: ks.map((k) => at(k, o)), width: 0.32, thick: 0.32, mat: 'rope' })),
      ks.slice(0, -1).map((k, i) => rod(at((k + ks[i + 1]) / 2, -0.74, -0.2), at((k + ks[i + 1]) / 2, 0.74, -0.2), 0.05, 'timber', { ...deco, seg: 8 }))];
  };
  /** A spar held at the mast M, pointing out at angle a from r0 to r1. sway = degrees to each side. The sail is furled under it. */
  const spar = (id, M, a, [r0, r1], [y0, y1], [w0, w1], sway, period, phase = 0) => ({ id, pos: M, rot: [0, a, 0], move: { type: 'swing', axis: 'y', angle: sway, period, phase }, group: [
    { shape: 'track', points: [{ p: [r0, y0, 0], w: w0 }, { p: [r1, y1, 0], w: w1 }], smooth: false, thick: 0.42, mat: 'timber' },
    rod([r0 + 0.9, y0 - 0.84, 0.1], [r1 - 1.6, y1 - 0.74, 0.1], 0.44, 'rope', { r2: 0.3, ...deco }), rod([r0 + 0.2, y0 - 0.5, 0], [r1 - 0.3, y1 - 0.36, 0], 0.2, 'timber', { r2: 0.13, ...deco }),
    [0.35, 0.93].map((k) => { const r = r0 + (r1 - r0) * k, y = y0 + (y1 - y0) * k; return { shape: 'disc', r: 0.5, inner: 0.41, h: 0.12, seg: 24, pos: [r, y - 0.62, 0], rot: [0, 0, 90], mat: 'iron', ...deco }; }),
  ] });
  // Mast, cap and top. The mast goes on down into nothing; the shrouds that held it stream off below.
  const mast = (M, h, up, gone) => [ // up = 0: gone by the board
    disc(M[0], M[1], M[2], R, 0.42, 'timber'), disc(M[0], M[1] - 0.42, M[2], R * 0.72, 0.3, 'iron', deco), rod([M[0], M[1] - h, M[2]], [M[0], M[1] - 0.3, M[2]], 0.5, 'timber', { r2: 0.42 }), up ? [rod([M[0], M[1] - 0.3, M[2]], [M[0], M[1] + up, M[2]], 0.34, 'timber', { r2: 0.2 }), { shape: 'post', r: 0.46, h: 0.5, pos: [M[0], M[1] - 0.05, M[2]], mat: 'iron' },
      // The topsail yard above, its sail made fast, and the topmast shrouds.
      rod(polar(M, 6.4, up * 14, M[1] + up * 0.8), polar(M, 6.4, up * 14 + 180, M[1] + up * 0.8), 0.17, 'timber', { ...deco, seg: 10 }), rod(polar(M, 5.4, up * 14, M[1] + up * 0.8 - 0.5), polar(M, 5.4, up * 14 + 180, M[1] + up * 0.8 - 0.5), 0.38, 'rope', { ...deco, seg: 12 }),
      [60, 120, 240, 300].map((q) => rod(polar(M, R - 0.1, q, M[1]), polar(M, 0.25, q, M[1] + up * 0.95), 0.035, 'rope', { ...deco, seg: 6 }))] : null,
    Array.from({ length: 9 }, (_, i) => i * 40 + 12).filter((q) => !gone.some((g) => Math.abs(((q - g + 540) % 360) - 180) < 17)).map((q) => rod(polar(M, R - 0.05, q, M[1] - 0.3), polar(M, 0.62, q, M[1] - h * 0.62), 0.05, 'rope', { ...deco, seg: 7 })),
    root(M[0], M[1] - h + 0.8, M[2], 1.6, 6)];
  const A = [0, 0, 0], a1 = 62, L = 12.6, Y1 = polar(A, L, a1, 0.7), d1 = 88, Y2 = polar(Y1, 17, d1, 1.5), a2 = -62, B = [...polar(Y2, L, a2 + 180, 1.1)];
  const a3 = 122, Y3 = polar(B, L, a3, 1.9), d3 = 84, G = 14.4, C = polar(Y3, G, d3, 3.4), a4 = 2, END = polar(C, 24, a4, 4.6);
  const g = 0.24, r1 = polar(Y1, g, d1), r2 = polar(Y2, g, d1 + 180), e0 = polar(C, R + 0.2, a4, C[1]), e1 = polar(END, 3.5, a4 + 180, END[1]), sway = polar([0, 0, 0], 0.55, a4 + 90, 0), n = 4;
  // The last stay swings in four lengths, each a little after the one before.
  const stay = Array.from({ length: n }, (_, i) => { const c = mix(e0, e1, (i + 0.5) / n); return { id: `stay${i}`, pos: [c[0] - sway[0], c[1], c[2] - sway[2]], move: { type: 'slide', by: sway.map((v) => v * 2), period: 4.6, phase: 0.1 - i * 0.07 }, group: cable(e0, e1, 1.5, [i / n + (i ? 0.002 : 0), (i + 1) / n - 0.002], c) }; });
  const stayAt = (k) => { const p = mix(e0, e1, k); return [p[0], p[1] - 1.5 * sag(k), p[2]]; }, ropeAt = (k) => { const p = mix(r1, r2, k); return [p[0], p[1] - 1.3 * sag(k), p[2]]; }, ks = [0, 0.15, 0.3, 0.5, 0.7, 0.85, 1];
  const on = (id, list) => list.map((at) => ({ at, on: id }));
  return {
    id: 'rigging', time: 32, start: { pos: polar([0, 0.6, 0], 1.2, a1 + 180), yaw: a1 - 90 }, killY: -7,
    parts: [
      mast(A, 15, 0, [a1]), spar('fore', A, a1, [R + 0.12, L], [0, 0.7], [1.6, 1.4], 4.5, 6.4), spar('aback', A, a1 + 180, [R + 0.12, 8], [-0.05, 0.3], [1.1, 0.7], 4.5, 6.4),
      cable(r1, r2, 1.3),
      spar('main', B, a2, [R + 0.12, L], [0, 0.4], [1.5, 1.4], 4.5, 6.4, 0.5), mast(B, 18, 9, [a2, a3]), spar('mizzen', B, a3, [R + 0.12, L], [0, 0.8], [1.5, 1.4], 2, 6.4),
      spar('gaff', C, d3 + 180, [R + 0.12, G - 0.25], [0, Y3[1] - C[1]], [1.5, 1.4], 7, 6.4, 0.25), mast(C, 20, 8, [d3 + 180, a4]),
      stay, disc(...END, 3.3, 0.8, 'timber'), root(END[0], END[1] - 0.2, END[2], 3, 9),
    ],
    feathers: [on('fore', [4.5, 7, 9.5].map((r) => [r, 0.75 + r * 0.05, 0])), { line: [ropeAt(0.1), ropeAt(0.4)].map((p) => [p[0], p[1] + 0.75, p[2]]), n: 3 }, { line: [ropeAt(0.6), ropeAt(0.9)].map((p) => [p[0], p[1] + 0.75, p[2]]), n: 3 },
      on('main', [4.5, 7, 9.5].map((r) => [r, 0.75 + r * 0.03, 0])), { ring: { c: [B[0], B[1] + 0.7, B[2]], r: 1.7, n: 4 } }, on('mizzen', [5, 8, 11].map((r) => [r, 0.72 + r * 0.06, 0])), on('gaff', [5, 8, 11].map((r) => [r, 0.75 - r * 0.1, 0])),
      { bunch: [7, 1, 0], on: 'aback' }].flat(),
    goals: [{ pos: polar(END, 1.4, a4), yaw: a4 - 90 }],
    route: lift([polar(A, R, a1), Y1, ...ks.map(ropeAt), Y2, polar(B, R, a2), polar(B, 1.5, 30), polar(B, R, a3, B[1]), Y3, polar(C, R, d3 + 180, C[1]), polar(C, 1.4, -45), ...ks.map(stayAt), END, polar(END, 2.8, a4)]),
  };
}

export default rigging();
