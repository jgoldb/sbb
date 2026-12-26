// A rope bridge with a wave running along it.
// Bonus way: a third span with a higher, quicker wave that has shaken out every third slat. The gaps are crossed off a crest, into the trough ahead.
import { TAU, add, flat, yawTo, polar, toward, random, torn, crag, rope, centredGale } from './kit.js';

function slackBridge() {
  // A slat hangs on the end of a long lever, so one small swing lifts it on a true sine; a second swing
  // pitches it to the slope of the wave at that place. Neighbours therefore always meet edge to edge.
  const ARM = 30, PITCH = 1.3, GAP = 0.14;
  const slats = ({ from, to, width, amp, wave, period, sag = 0, skip = [], dir = 1, seed = 1, id, pitch = PITCH, soft = false }) => {
    const L = flat(from, to), n = Math.round(L / pitch), dep = L / n, yaw = yawTo(from, to), a = (yaw * Math.PI) / 180, R = random(seed);
    const right = [Math.cos(a), 0, -Math.sin(a)], back = [Math.sin(a), 0, Math.cos(a)], out = [];
    for (let i = 0; i < n; i++) {
      if (skip.includes(i)) continue;
      const k = (i + 0.5) / n, s = k * L, e = Math.sin(Math.PI * k), A = amp * Math.min(1, soft ? 2 * e * e : 1.7 * e); // soft: hardly any step at the landings
      const y = from[1] + (to[1] - from[1]) * k - sag * 4 * k * (1 - k), slope = (to[1] - from[1]) / L - (sag * 4 * (1 - 2 * k)) / L;
      const p = toward(from, to, s); p[1] = y;
      const w = width - R() * 0.24, phase = (-dir * s) / wave + 10;
      out.push({
        id: `${id}${i}`, pos: add(p, right.map((v) => -v * ARM)), rot: [Math.atan(slope) * 180 / Math.PI, yaw, 0],
        move: [{ type: 'swing', axis: back, angle: Math.asin(A / ARM) * 180 / Math.PI, period, phase }, { type: 'swing', axis: right, angle: Math.atan((TAU * A) / wave) * 180 / Math.PI, period, phase: phase - 0.25 * dir }],
        group: [
          { shape: 'box', size: [w, 0.2, dep - GAP], pos: [ARM, 0, 0], mat: 'timber' },
          ...[-1, 1].map((q) => ({ shape: 'box', size: [0.13, 0.13, dep + 0.02], pos: [ARM + q * (width / 2 - 0.3), -0.21, 0], mat: 'rope', kind: 'decor' })),
        ],
      });
    }
    return out;
  };
  const S = [0, 0, 0], a0 = [0, 0, -4], a1 = [0, 1, -36], I = [0, 1, -40.4], b0 = toward(I, [-20, 1, -66], 4.4), b1 = toward(I, [-20, 1, -66], 4.4 + 31), T = toward(I, [-20, 1, -66], 4.4 + 31 + 4);
  b0[1] = 1; b1[1] = 3; T[1] = 3;
  const GL = 21, g0 = polar(I, 4.4, 12), g1 = polar(I, 4.4 + GL, 12), G = polar(I, 4.4 + GL + 2.9, 12); g1[1] = G[1] = 1;
  const yB = yawTo(b0, b1);
  // Masts stand on the rock, clear of the way on and of the camera that follows.
  const inset = (p, q, d) => { const m = toward(p, q, d); m[1] = p[1]; return m; }, m0 = inset(a0, S, 0.6), m1 = inset(a1, I, 2), n0 = inset(b0, I, 2), n1 = inset(b1, T, 0.6);
  // Main cables, slung from masts, holding up nothing any more.
  const cable = (p, q, off, dip) => { const yaw = (yawTo(p, q) * Math.PI) / 180, side = [Math.cos(yaw) * off, 0, -Math.sin(yaw) * off]; return rope(Array.from({ length: 13 }, (_, i) => { const k = i / 12; return add(add(p.map((v, j) => v + (q[j] - v) * k), side), [0, 6.4 - dip * 4 * k * (1 - k), 0]); }), 0.15); };
  const mast = (p, yaw, off, h = 7) => [-1, 1].map((s) => { const a = (yaw * Math.PI) / 180; return { shape: 'post', r: 0.29, r2: 0.2, h, seg: 14, pos: add(p, [Math.cos(a) * off * s, -0.4, -Math.sin(a) * off * s]), mat: 'timber' }; });
  const parts = [
    torn(8, 8, 61, { pos: S, thick: 1.4, mat: 'sandstone' }), crag([0, -1.3, 0.2], 3.4, 10, 61),
    slats({ from: a0, to: a1, width: 2.3, amp: 0.8, wave: 14, period: 3.2, sag: 1.6, seed: 5, id: 'p' }),
    { shape: 'disc', r: 4.4, h: 1.2, seg: 44, pos: I, mat: 'sandstone' }, crag(add(I, [0, -1.1, 0]), 3.6, 16, 62),
    slats({ from: b0, to: b1, width: 1.7, amp: 1.05, wave: 13, period: 2.6, sag: 1.4, pitch: 1, skip: [12, 21], seed: 6, id: 'q' }),
    { ...torn(8, 8, 63, { thick: 1.4, mat: 'sandstone' }), pos: T, rot: [0, yB, 0] }, crag(add(T, [0, -1.3, 0]), 3.4, 10, 63),
    // The third span lost most of itself. What is left still rides the wave.
    slats({ from: g0, to: g1, width: 1.4, amp: 1.4, wave: 10, period: 2.3, sag: 1, soft: true, pitch: 1.62, skip: [2, 5, 8, 10], seed: 7, id: 'g' }),
    { shape: 'disc', r: 2.9, h: 1, seg: 36, pos: G, mat: 'copper' }, crag(add(G, [0, -0.9, 0]), 2.5, 9, 64),
    mast(m0, 0, 3.1), mast(m1, 0, 3.1), mast(n0, yB, 3.1), mast(n1, yB, 3.1),
    [-3.1, 3.1].map((o) => [cable(m0, m1, o, 4.2), cable(n0, n1, o, 3.8)]),
  ];
  // One of its two cables still holds, from posts set against the side of the rock; the other has parted and stands where the gale left it.
  const gYaw = yawTo(g0, g1), h0 = inset(g0, g1, 0.12), h1 = inset(g1, g0, 0.1), gs = (o) => { const a = (gYaw * Math.PI) / 180; return [Math.cos(a) * o, 0, -Math.sin(a) * o]; };
  parts.push(rope(Array.from({ length: 13 }, (_, i) => { const k = i / 12; return add(add(h0.map((v, j) => v + (h1[j] - v) * k), gs(-2.6)), [0, 5.4 - 10 * k * (1 - k), 0]); }), 0.13),
    rope([[0, 5.4], [0.14, 4.1], [0.28, 3.9], [0.38, 4.8], [0.44, 6.3], [0.43, 7.6], [0.47, 8.4]].map(([k, y]) => add(add(h0.map((v, j) => v + (h1[j] - v) * k), gs(2.6)), [0, y, 0])), 0.13),
    [[h0, 1], [h0, -1], [h1, -1]].map(([p, q]) => ({ shape: 'post', r: 0.22, r2: 0.15, h: 6, seg: 12, pos: add(p, add(gs(2.6 * q), [0, -0.5, 0])), mat: 'timber', kind: 'decor', ghost: true })));
  const back = yawTo(I, T), gy = yawTo(I, G);
  return {
    parts, start: { pos: [0, 0.5, 2.2], yaw: 0 }, time: 26, killY: -11,
    feathers: [[2, 5, 8, 11, 14, 17, 20, 23].map((i) => ({ at: [ARM, 0.7, 0], on: `p${i}` })), [3, 7, 11, 15, 19, 23, 27].map((i) => ({ at: [ARM, 0.7, 0], on: `q${i}` })), { ring: { c: add(I, [0, 0.7, 0]), r: 2.6, n: 6 } }, { bunch: add(G, [0, 0.75, 0]) }, [3, 6, 9].map((i) => ({ at: [ARM, 0.7, 0], on: `g${i}` }))],
    goals: [{ pos: toward(T, I, -1.4).map((v, i) => (i === 1 ? 3 : v)), yaw: back }, { pos: toward(G, I, 0.3), yaw: gy, type: 'gale', skip: 2 }],
    route: [[0, 0.5, -4], [0, -0.6, -20], [0, 1.5, -36], add(I, [0, 0.5, 0]), add(b0, [0, 0.5, 0]), add(toward(b0, b1, 15.5), [0, -0.9 + 0, 0]), add(b1, [0, 0.5, 0]), add(toward(T, I, -2.4), [0, 0.5, 0])].map((p, i) => (i === 7 ? [p[0], 3.5, p[2]] : p)),
    galeRoute: [[0, 0.5, -4], [0, -0.6, -20], [0, 1.5, -36], add(I, [0, 0.5, 0]), add(g0, [0, 0.5, 0]), add(toward(g0, g1, GL / 2), [0, -0.4, 0]), add(g1, [0, 0.5, 0]), add(toward(G, I, -0.8), [0, 0.5, 0])],
  };
}

export default centredGale({ id: 'slack-bridge', ...slackBridge() });
