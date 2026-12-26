// What the storm was dropping when it stopped, still coming down, slowly. Every slab is a short ramp that sinks as fast as
// it climbs: run up one, on to the next, and you stay where you are. Stand still and you go down with the rain.
import { polar, lift, slab, stack, root, pad } from './kit.js';

const RAD = Math.PI / 180;
/**
 * Falls H at one steady speed, then is back at the top almost at once. Every motion runs at an even pace along its line, so two of
 * them share the work: each goes half as far down on a long slant, and since they slant opposite ways only the fall is left of it.
 * The way back leads along `out` into the cliff beside the column, up inside it, and out again at the top.
 */
function rainfall(H, down, up, out, reach, phase) {
  const back = reach + H / 2, wide = Math.sqrt(((back * down) / up / 2) ** 2 - (H / 4) ** 2), o = out.map((v) => (v * reach) / 2);
  return [1, -1].map((s) => ({ type: 'path', closed: true, period: down + up, phase, pts: [[0, 0, 0], [s * wide, -H / 4, 0], [0, -H / 2, 0], [o[0], -H / 2, o[1]], [o[0], 0, o[1]]] }));
}

function rain() {
  const u = 1.3, every = 4, N = 3, up = 1, down = N * every - up, H = u * down, top = 8; // a slab passes any given height every `every` seconds
  const parts = [], route = [], feathers = [], mats = ['marble', 'slate', 'basalt', 'marble', 'timber'];
  /** A flight of columns from the edge of a floor. turn: degrees to the left per column. pace: seconds a runner needs for each. */
  const flight = (from, heading, n, { w, len = 5.6, pitch = 12, turn = 0, side = () => 0, t0, pace = 0.74, seed = 0 }) => {
    let p = from, h = heading, y = from[1] - 0.06; const rise = len * Math.sin(pitch * RAD), flat = len * Math.cos(pitch * RAD), off = [];
    for (let k = 0; k < n; k++) {
      h += turn; const s = side(k), a = polar(p, 0.3 + turn * 0.012, h), c0 = polar(a, flat / 2, h), c = polar(c0, s, h + 90), b = polar(a, flat, h), out = polar([0, 0, 0], 1, h - 90), mid = y + rise / 2, t = t0 + k * pace;
      for (let i = 0; i < N; i++) {
        const id = `${seed}-${k}-${i}`, phase = (top - mid) / u / (down + up) - t / (down + up) + i / N;
        parts.push({ id, shape: 'poly', outline: slab(w, len, seed + k * 3 + i), thick: 0.5, mat: mats[(k * 2 + i * 3 + seed) % 5], pos: [c[0], top, c[2]], rot: [pitch, h - 90, 0], move: rainfall(H, down, up, [out[0], out[2]], 7.5, phase - Math.floor(phase)) });
        if (i % 2 === k % 2 && k % 3 !== 2) feathers.push({ at: [0, 0.7, k % 2 ? -1.2 : 1.2], on: id });
      }
      const q = polar(c0, 7.5, h - 90), r = 3.25 + 0.35 * Math.sin(k * 2.3 + seed);
      parts.push(stack(q[0], top + 3.4 + 2.2 * Math.sin(k * 1.9 + seed), q[2], r, 25 + 4 * Math.sin(k * 1.3), k * 37), stack(...(({ 0: x, 2: z }) => [x, top - 2 + 3 * Math.sin(k * 2.7), z])(polar(q, 4.6, h - 60)), 2.3, 17, k * 21));
      route.push([c[0], mid, c[2]]); off.push(y);
      p = b; y = y + rise - u * pace - 0.05;
    }
    return { p, h, y };
  };
  const floor = (f, r, drop) => { const c = polar([f.p[0], f.y - drop, f.p[2]], r + 0.3, f.h); route.push(c); return c; };
  const home = [0, 0, 0];
  const f1 = flight([0, 0, -3.2], 90, 6, { w: 2.15, t0: 1.7, seed: 1 }), c1 = floor(f1, 2.8, 0.6);
  const f2 = flight(polar(c1, 2.8, 100), 100, 7, { w: 1.66, turn: 12, t0: 7.4, seed: 2 }), c2 = floor(f2, 2.8, 1.1);
  const f3 = flight(polar(c2, 2.8, f2.h + 8), f2.h + 8, 5, { w: 1.56, side: (k) => [0.5, -0.5][k % 2], t0: 13.4, seed: 3 }), c3 = floor(f3, 3.8, 0.95);
  parts.push({ shape: 'box', pos: home, size: [6, 1, 6.4], mat: 'basalt' }, root(0, 0, 0.3, 2.9, 9), pad(c1, 2.8, [], 'marble', { chip: 0 }), root(...c1, 2.6, 13), pad(c2, 2.8, [], 'marble'), root(...c2, 2.6, 13, 'basalt', 40), pad(c3, 3.8, [], 'marble'), root(...c3, 3.6, 13, 'basalt', 70));
  return {
    id: 'rain', time: 40, start: { pos: [0, 0.6, 1.2], yaw: 0 }, killY: -6,
    parts, feathers: [...feathers, { ring: { c: [c1[0], c1[1] + 0.7, c1[2]], r: 1.6, n: 3 } }, { ring: { c: [c2[0], c2[1] + 0.7, c2[2]], r: 1.6, n: 3 } }],
    goals: [{ pos: polar(c3, 1.6, f3.h), yaw: f3.h - 90 }],
    route: lift([[0, 0, -2.4], ...route, polar(c3, 3, f3.h)]),
  };
}

export default rain();
