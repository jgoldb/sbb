// Down the cliff in steps, from pillar to pillar. Nothing stops you at a turn but you.
// Bonus way: over the edge at the third turn without braking, then the same turn again, tighter, on a wall one brick wide.
import { decor, random, lerp, add, flat, yawTo, toward, span, crag, trail, centredGale } from './kit.js';

function switchback() {
  const P = [[0, 0, 0], [17, -3.6, -9], [-4, -8.2, -20], [17, -13.2, -30], [-3, -18.2, -42], [15, -23.6, -52], [15, -26.6, -68]];
  const r = [4, 3.2, 3.2, 2.7, 2.4, 2.2, 3.6], w = [3.2, 2.7, 2.4, 2, 1.7, 1.45];
  const parts = [], route = [], runs = [];
  P.forEach((p, i) => {
    parts.push({ shape: 'disc', r: r[i], h: 1.1, seg: 40, pos: p, mat: 'sandstone' }, { shape: 'disc', r: r[i] * 0.86, h: 0.7, seg: 28, pos: add(p, [0, -1.08, 0]), mat: 'terracotta', ...decor }, crag(add(p, [0, -1.7, 0]), r[i] * 0.72, 11 - i * 0.6, i + 20));
    if (i) parts.push(span(P[i - 1], r[i - 1], p, r[i], w[i - 1], { mat: 'terracotta' }));
    if (i) { const a = toward(P[i - 1], p, r[i - 1]), b = toward(p, P[i - 1], r[i]); route.push([a[0], P[i - 1][1] + 0.5, a[2]], [b[0], p[1] + 0.5, b[2]]); runs.push([[a[0], P[i - 1][1], a[2]], [b[0], p[1], b[2]]]); }
    if (i < P.length - 1) route.push(add(p, [0, 0.5, 0]));
  });
  // The third turn is the exception: whoever does not brake at all lands on the outlying pillar, and has to turn there
  // harder than anywhere on the road, on to the coping of a wall that goes down to the red flag.
  const out = toward(P[2], P[3], flat(P[2], P[3]) + 11.6), OR = 3.3; out[1] = P[3][1] - 3.2;
  const G = [out[0] - 2, out[1] - 3.4, out[2] - 19], GR = 2.5;
  const pillar = (p, q, seed) => [{ shape: 'disc', r: q, h: 1, seg: 36, pos: p, mat: 'copper' }, crag(add(p, [0, -0.9, 0]), q * 0.86, 10, seed)];
  parts.push(pillar(out, OR, 31), pillar(G, GR, 32), span(out, OR, G, GR, 1.5, { mat: 'terracotta', thick: 1.1 }));
  // What is left of the wall under the coping: courses that end in the air.
  { const R = random(33), n = 7; for (let i = 1; i < n; i++) { const p = lerp(out, G, i / n), h = 1.1 + R() * 2.2; parts.push({ shape: 'box', size: [0.9, h, 2.1], pos: add(p, [0, -1 + 0.12, 0]), rot: [0, yawTo(out, G), 0], mat: 'sandstone', ...decor }); } }
  const last = P[6];
  return {
    parts, start: { pos: [-1.8, 0.5, 0.9], yaw: yawTo(P[0], P[1]) }, time: 45, killY: -40,
    feathers: [runs.map((s) => trail([toward(s[0], s[1], 1.5), toward(s[0], s[1], flat(s[0], s[1]) - 1)].map((q, i) => [q[0], i ? s[1][1] + (s[0][1] - s[1][1]) * (1 / flat(s[0], s[1])) : s[0][1] - (s[0][1] - s[1][1]) * (1.5 / flat(s[0], s[1])), q[2]]), 5)), { bunch: add(out, [0, 0.75, 0]) }, trail([toward(out, G, 6), toward(out, G, 13)], 3)],
    goals: [{ pos: add(last, [0, 0, -1.6]), yaw: 0 }, { pos: toward(G, out, -0.9).map((v, i) => (i === 1 ? G[1] : v)), yaw: yawTo(out, G), type: 'gale', skip: 1 }],
    route: [...route.slice(1), add(last, [0, 0.5, -2.4])],
    galeRoute: [...route.slice(1, 8), add(toward(P[3], out, r[3]), [0, 0.5, 0]).map((v, i) => (i === 1 ? P[3][1] + 0.5 : v)), add(out, [0, 0.5, 0]), add(toward(out, G, OR), [0, 0.5, 0]).map((v, i) => (i === 1 ? out[1] + 0.5 : v)), add(toward(G, out, -1.8), [0, 0.5, 0]).map((v, i) => (i === 1 ? G[1] + 0.5 : v))],
  };
}

export default centredGale({ id: 'switchback', ...switchback() });
