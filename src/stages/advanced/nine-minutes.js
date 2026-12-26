// The Annick, as big as a street. Nine lengths of deck that drop behind you, and the clock.
import { lerp, add, flat, yawTo, torn, crag, limb, sawn, smooth, along, centred } from './kit.js';

function nineMinutes() {
  const W = [[-3, 0, -4.2], [-10.5, 0.1, -11], [-14.5, 0.2, -24], [-14, 0.5, -39], [-9, 1.2, -53], [-1.2, 2.4, -66]];
  const curve = (P) => (k) => { // Catmull-Rom through the points, ends repeated
    const f = Math.min(P.length - 1.0001, k * (P.length - 1)), i = Math.floor(f), t = f - i, g = (j) => P[Math.max(0, Math.min(P.length - 1, j))];
    return [0, 1, 2].map((c) => 0.5 * (2 * g(i)[c] + (g(i + 1)[c] - g(i - 1)[c]) * t + (2 * g(i - 1)[c] - 5 * g(i)[c] + 4 * g(i + 1)[c] - g(i + 2)[c]) * t * t + (3 * g(i)[c] - g(i - 1)[c] - 3 * g(i + 1)[c] + g(i + 2)[c]) * t ** 3));
  };
  const parts = [], route = [], feathers = [];
  // Lays spans of falling plates between solid rests along a line of evenly spaced stations.
  // Plates come back after five seconds, so whoever waits on a rest is late but never stranded.
  const lay = (st, plan, { w, thick = 0.32, delay, hop }) => {
    let i = 0;
    for (const [kind, n] of plan) {
      for (let q = 0; q < n; q++, i++) {
        const s = st[i], e = st[i + 1], c = s.p.map((v, k) => (v + e.p[k]) / 2), l = flat(s.p, e.p), pitch = Math.atan2(e.p[1] - s.p[1], l) * 180 / Math.PI;
        const yaw = yawTo(s.p, e.p), solid = kind === 'rest';
        // Planks stop short enough that their corners do not run into the next one on a curve.
        const bend = Math.max(...[st[i - 1], st[i + 2]].map((o, k) => (o ? Math.abs((k ? yawTo(e.p, o.p) : yawTo(o.p, s.p)) - yaw) : 0))), short = 0.06 + w * Math.tan((bend * Math.PI) / 360);
        route.push(add(e.p, [0, 0.5, 0]));
        if (kind === 'hop') { const keep = 1 - hop / l, half = lerp(s.p, e.p, keep / 2); parts.push({ shape: 'box', size: [w, thick, l * keep], pos: half, rot: [pitch, yaw, 0], mat: 'timber', crumble: { delay, respawn: 5 } }); continue; }
        parts.push({ shape: 'box', size: [solid ? w + 0.7 : w, solid ? 0.9 : thick, l - (solid ? 0 : short)], pos: c, rot: [pitch, yaw, 0], mat: solid ? 'limestone' : 'timber', ...(solid ? {} : { crumble: { delay, respawn: 5 } }) });
        if (solid && q === 0) parts.push(crag(add(c, [0, -0.8, 0]), w * 0.42, 3.6, parts.length));
        if (!solid && q % 2 === 1) feathers.push({ at: add(c, [0, 0.7, 0]) });
      }
    }
  };
  const side = along(curve(W), 2.6);
  lay(side, [['deck', 5], ['rest', 1], ['deck', 5], ['rest', 1], ['deck', 2], ['hop', 1], ['deck', 2], ['rest', 1], ['deck', 5], ['rest', 1], ['deck', side.length - 1 - 24]], { w: 2.4, delay: 0.3, hop: 0.95 });
  const lead = [Math.cos((yawTo(side[0].p, side[1].p) * Math.PI) / 180), -Math.sin((yawTo(side[0].p, side[1].p) * Math.PI) / 180)]; // across the first plank
  // Bow: turn hard and come back along the keel.
  const bow = [0, 2.4, -69.4];
  parts.push({ shape: 'poly', outline: [[-3.4, 3.5], [-3.1, -0.6], [-1.6, -4], [0, -5.6], [1.6, -4], [3.1, -0.6], [3.4, 3.5]], thick: 1, pos: bow, mat: 'limestone' }, crag(add(bow, [0, -0.9, 0.4]), 2.6, 7, 82));
  route.push(add(bow, [0.4, 0.5, 0.4]));
  const keel = along((k) => [2.2 * (1 - k), 2.4 - 2.4 * k, -65.9 + 47.9 * k], 2.52);
  lay(keel, [['deck', 5], ['rest', 1], ['deck', 2], ['hop', 1], ['deck', 2], ['rest', 1], ['deck', 3], ['hop', 1], ['deck', keel.length - 1 - 16]], { w: 1.5, delay: 0.26, hop: 1.15 });
  parts.push(torn(6.4, 7.5, 83, { pos: [0, 0, -14.25], thick: 1, mat: 'sandstone' }), crag([0, -0.9, -14], 2.6, 8, 83));
  parts.push({ shape: 'poly', outline: [[3.2, 2.3], [3.3, -3.6], [W[0][0] + 1.7 * lead[0], W[0][2] + 1.7 * lead[1]], [W[0][0] - 1.7 * lead[0], W[0][2] - 1.7 * lead[1]], [-3.4, 2.1]], thick: 1, mat: 'sandstone' }, crag([0, -0.9, -1], 2.6, 7, 81));
  // Ribs of the hull, from rail to rail under the whole course, and what is left of the mast.
  for (let i = 0; i < 9; i++) {
    const k = 0.06 + (i / 8) * 0.86, p = curve(W)(k), h = 6.5 * Math.sin(Math.PI * (0.18 + k * 0.7)), x = -p[0] - 1.7;
    const pts = Array.from({ length: 13 }, (_, j) => { const t = -1 + (2 * j) / 12; return [t * (x + 2.6), p[1] - 1.6 - h * (1 - t * t * t * t)]; }).concat(i % 3 === 1 ? [] : [[x + 3.1, p[1] + 1.6 + (i % 2)]]);
    parts.push({ group: [sawn(smooth(pts, 40), 0.55, 0.42, 'timber', { ghost: true })], pos: [0, 0, p[2]] });
  }
  parts.push({ shape: 'post', r: 0.42, r2: 0.2, h: 17, seg: 18, pos: [0, -0.5, -11.8], rot: [2, 0, 5], mat: 'timber' }, limb([[-6.6, 10.6, -11.5], [0, 11.9, -11.45], [4.4, 12.6, -11.4]], 0.16, 0.12, 'timber'));
  return {
    parts, feathers: [feathers, { bunch: add(bow, [0, 0.75, -3]) }], start: { pos: [1.6, 0.5, -0.4], yaw: 48 }, time: 34, killY: -16,
    goals: [{ pos: [0, 0, -14.6], yaw: 180 }],
    route: [add(W[0], [0, 0.5, 0]), ...route, [0, 0.5, -17], [0, 0.5, -13.6]],
  };
}

export default centred({ id: 'nine-minutes', ...nineMinutes() });
