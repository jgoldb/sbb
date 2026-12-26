// The sea, stood up twice and stopped. Its wall is steeper than the world can lean, so nothing rests on it: speed is what
// holds you up there. Round the first spout one way, off its rim along a tongue of ice, round the second the other way.
import { polar, centre, lift, trail, track, root, pad, P } from './kit.js';

function waterspout() {
  const K = 0.6, lean = (Math.atan(K) * 180) / Math.PI, RAD = Math.PI / 180; // slope of the upper wall
  const spout = (O, foot, seam, top, turn) => { // turn: 1 = you go round to the left, -1 = to the right
    // Height of the wall over the lip of the throat: a bowl that steepens until the seam, then straight.
    const a = 0.3, b = (K - a) / (seam - foot), Y = (r) => { const q = Math.min(r, seam) - foot; return a * q + (b * q * q) / 2 + K * Math.max(0, r - seam); };
    const at = (r, s, up = 0) => polar([O[0], O[1] + Y(r) + up, O[2]], r, s), mid = (seam + top) / 2, wide = (top - seam) / Math.cos(lean * RAD);
    /** Points of a sheet of the upper wall between two bearings. */
    const band = (s0, s1) => { const n = Math.ceil(Math.abs(s1 - s0) / 7); return Array.from({ length: n + 1 }, (_, i) => ({ p: at(mid, s0 + ((s1 - s0) * i) / n), bank: -turn * lean, w: wide })); };
    const prof = Array.from({ length: 15 }, (_, i) => { const r = foot + ((seam - foot) * i) / 14; return [r, Y(r)]; });
    // Where it came from: the trunk goes on down, thinning and twisting, until the cloud has it. Seen through, never touched.
    const twist = (k, r, dy) => Array.from({ length: 15 }, (_, i) => { const q = i / 14; return { p: polar([O[0] + 2.4 * Math.sin(q * 2.6), O[1] + dy - 27 * q, O[2] + 2 * Math.sin(q * 1.9)], r * (1 - 0.68 * q ** 0.7), k * 72 + turn * q * 300), w: 3.6 - 2.2 * q, bank: turn * 82 }; });
    return { O, at, Y, mid, wide, band, seam, top, parts: [
      { shape: 'lathe', pos: O, profile: prof, thick: 0.45, seg: 128, mat: 'ice' },
      { shape: 'lathe', pos: O, profile: [[seam - 0.5, Y(seam - 0.5) - 0.14], [seam + 0.6, Y(seam + 0.6) - 0.14]], thick: 0.3, seg: 96, mat: 'ice', ghost: true, kind: 'decor' }, // no daylight along the seam
      [0, 1, 2, 3, 4].map((k) => ({ shape: 'track', points: twist(k, foot + 1.5, -0.8), thick: 0.35, mat: 'ice', ghost: true, kind: 'decor' }))] };
  };
  const A = spout([8, 0, -18], 4.1, 10.6, 14.6, 1), out = 570;
  const along = (p, deg) => (d, up = 0) => { const q = polar(p, d, deg); return [q[0], p[1] + up, q[2]]; };
  const off = along(A.at(A.mid, out), out + 90), gap = 27, r2 = 11.9, drop = 0.6;
  const seam2 = 10, top2 = 13.8, y2 = off(0)[1] - drop, O2 = polar(off(gap), r2, out); // the second spout lies on the right of the tongue
  const B = spout([O2[0], 0, O2[2]], 4.6, seam2, top2, -1); B.O[1] = y2 - B.Y(r2);
  const in2 = out - 180, end2 = in2 - 215, sheet = (pts) => track(pts, 4, 'ice', { thick: 0.45 });
  const tongue = [...A.band(out - 74, out), { p: off(4.5, 0.05), bank: -lean * 0.8, w: 4.6 }, { p: off(9, 0.1), bank: -lean * 0.35, w: 3.6 }, { p: off(13.5, 0), bank: 0, w: 3.2 }, { p: off(18, -0.2), bank: lean * 0.35, w: 3.6 }, { p: off(22.5, -0.45), bank: lean * 0.8, w: 4.4 }, ...B.band(in2, in2 - 62)];
  const leave = along(B.at(B.mid, end2), end2 - 90), last = [...B.band(end2 + 66, end2), { p: leave(4.5, 0.05), bank: lean * 0.8, w: 4 }, { p: leave(9, 0.15), bank: lean * 0.35, w: 3 }, { p: leave(13.5, 0.2), bank: 0, w: 2.6 }, { p: leave(18, 0.2), bank: 0, w: 2.4 }];
  const END = leave(21.4, 0.2), hd = end2 - 90;
  // Rings of foam at constant height: on black ice they are what shows the slope.
  const foam = (V, r, s0, s1) => { const n = Math.ceil(Math.abs(s1 - s0) / 4), k = Math.min(r, V.seam - 0.2), pitch = (Math.atan((V.Y(k + 0.1) - V.Y(k - 0.1)) / 0.2) * 180) / Math.PI, a = r > V.seam ? lean : pitch, d = Math.sign(s1 - s0); return track(Array.from({ length: n + 1 }, (_, i) => ({ p: V.at(r, s0 + ((s1 - s0) * i) / n, 0.012), bank: -d * a })), 0.14, 'marble', { thick: 0.03, ghost: true, kind: 'decor' }); };
  const quay = polar([A.O[0], A.Y(A.seam) + A.O[1], A.O[2]], A.seam + 1.75, 270);
  const line1 = [[272, 10.2], [288, 9.8], [310, 9.6], [335, 9.6], [365, 9.6], [395, 9.7], [425, 10], [455, 10.3], [480, 10.7], [505, 11.5], [528, 12.1], [550, 12.5], [568, 12.6]].map(([a, r]) => A.at(r, a));
  const line2 = [[0, 11.9], [-20, 11.7], [-45, 10.8], [-68, 9.7], [-95, 9.3], [-120, 9.5], [-145, 10.1], [-168, 11.2], [-190, 11.8], [-213, 11.9]].map(([a, r]) => B.at(r, in2 + a));
  return {
    id: 'waterspout', time: 34, start: { pos: [quay[0] - 1.3, quay[1] + 0.55, quay[2]], yaw: -90 }, killY: -13,
    parts: [
      A.parts, B.parts, foam(A, 7.4, 0, 360), foam(A, A.seam - 0.1, 0, 360), foam(A, A.top - 0.35, 291, 372), foam(A, A.top - 0.35, 412, 462), foam(A, A.top - 0.35, out - 74, out), foam(B, 7.4, 0, 360), foam(B, B.seam - 0.1, 0, 360), foam(B, B.top - 0.35, in2, in2 - 62), foam(B, B.top - 0.35, end2 + 66, end2), sheet(A.band(291, 372)), sheet(A.band(412, 462)), sheet(tongue), sheet(last),
      { shape: 'box', pos: quay, size: [6.4, 0.6, 3.5], mat: 'basalt' }, root(quay[0] - 0.4, quay[1] - 0.2, quay[2] + 0.4, 2, 9),
      pad(END, 3.6, [[hd + 180, 2.4]], 'marble', { chip: 0.2 }), root(...END, 3.3, 11),
    ],
    feathers: [trail(line1, 12, { from: 0.1, to: 0.98 }), trail(line2, 9), { bunch: A.at(5.3, 20, 0.7) }].flat(),
    goals: [{ pos: polar(END, 1.8, hd), yaw: hd - 90 }],
    route: lift([...centre(line1, 2.5), ...[4.5, 9, 13.5, 18, 22.5].map((d) => off(d)), ...centre(line2, 2.5), ...last.slice(-4).map(P), END, polar(END, 3.2, hd)]),
  };
}

export default waterspout();
