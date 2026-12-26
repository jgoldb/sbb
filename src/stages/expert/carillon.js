// A belfry with no tower. Every bell swings east and west and none of them sounds; it is the road that turns under them.
// Going north they cross in front of you: go while the bell is up. Going east they swing along the road: slip in under the
// near lip as it lifts and let the bell walk you through. The heavier the bell, the slower it goes.
import { centre, lift, trail, box, track, beam, root, rod } from './kit.js';

function carillon() {
  const parts = [], ghost = { ghost: true, kind: 'decor' };
  /** r = radius at the lip, L = from the pin to the lip, amp = degrees to each side. */
  const bell = ([x, y, z], r, L, amp, phase, id) => {
    const P = Math.hypot(L, r) + 0.16, T = 1.62 * Math.sqrt(L), h = r * 1.62, k = L - h, at = (f, g) => [r * f, -k - h * g];
    parts.push({ id, move: { type: 'swing', axis: 'z', angle: amp, period: T, phase }, pos: [x, y + P, z], group: [
      { shape: 'lathe', profile: [[0, -k], at(0.3, 0.02), at(0.5, 0.1), at(0.57, 0.22), at(0.62, 0.42), at(0.7, 0.64), at(0.82, 0.83), at(0.97, 0.97), at(1, 1)], thick: 0.2, seg: 56, mat: 'brass' },
      box(0, 0.32, 0, 0.62, 2 * r + 0.7, 0.62, 'timber'), { shape: 'post', pos: [0, -k - 0.02, 0], r: 0.24, h: k, seg: 14, mat: 'iron' },
      { shape: 'disc', pos: [0, 0, r + 0.42], rot: [90, 0, 0], r: r * 0.92, inner: r * 0.82, h: 0.14, seg: 48, mat: 'timber', ...ghost }, [0, 60, 120].map((a) => ({ ...box(0, 0.05, r + 0.35, r * 1.7, 0.1, 0.1, 'timber', ghost), rot: [0, 0, a] })),
      // The clapper broke short: that is why it can go on for ever without anybody hearing.
      rod([0, -k - 0.2, 0], [0, -k - h * 0.52, 0], 0.07, 'iron')] });
    // Its rope, blown out sideways and left there.
    parts.push({ shape: 'track', points: [[x + r * 0.9, y + P - 0.1, z + r + 0.42], [x + r * 0.95, y + 0.6, z + r + 0.5], [x + r + 0.6, y - 1.6, z + r + 0.1], [x + r + 1.9, y - 2.5, z + r - 0.6]], width: 0.07, thick: 0.07, mat: 'rope', ...ghost });
    // A pair of trestles carry the pin. Their sills are round, so that nothing which falls past the road can come to rest on them.
    for (const s of [-1, 1]) { const zz = z + s * (r + 0.72), f = 0.42 * P + 0.55, up = [x, y + P, zz];
      parts.push([-1, 1].map((q) => rod([x + q * f, y - 1.3, zz], [x + q * 0.12, y + P + 0.25, zz], 0.2, 'timber', { r2: 0.16 })), rod([x - f - 0.6, y - 1.25, zz], [x + f + 0.6, y - 1.25, zz], 0.22, 'timber'), box(x, y + P + 0.42, zz, 1, 0.5, 0.42, 'iron'), box(x, y + P * 0.72, zz, 2 * f * 0.36, 0.2, 0.24, 'timber', ghost)); }
  };
  // Small ones stand mouth down where they landed. Solid, but out of the way.
  const small = ([x, y, z], r, yaw) => [{ shape: 'lathe', pos: [x, y + 1.62 * r, z], rot: [0, yaw, 0], profile: [[0, 0], [0.32 * r, -0.05 * r], [0.52 * r, -0.2 * r], [0.6 * r, -0.65 * r], [0.76 * r, -1.2 * r], [r, -1.52 * r]], thick: 0.1 * r, seg: 30, mat: 'brass' }, { shape: 'post', pos: [x, y + 1.6 * r, z], r: 0.12 * r, h: 0.3 * r, seg: 10, mat: 'iron' }];
  const c1 = [0, 0, -34], c2 = [31, 2, -34], c3 = [31, 2, -62], c4 = [58, 4, -62];
  const floor = (p, s) => [box(...p, s, s, 1, 'marble'), root(p[0], p[1] - 0.3, p[2], s * 0.52, 7, 'basalt', p[0] + p[2])];
  // Broader where you come off the stone, because you come off it turning.
  const road = (a, b, w, k = 2.4 / Math.hypot(b[0] - a[0], b[2] - a[2])) => [track([{ p: a, w: w + 0.9 }, { p: a.map((v, i) => v + (b[i] - v) * k), w }, b], w, 'timber', { thick: 0.5, smooth: false }), [-1, 1].map((k) => { const n = a[0] === b[0] ? [k * w * 0.36, 0] : [0, k * w * 0.36]; return beam([a[0] + n[0], a[1] - 0.48, a[2] + n[1]], [b[0] + n[0], b[1] - 0.48, b[2] + n[1]], 0.3, 'timber', { thick: 0.55 }); })];
  const up1 = [[3, 0, -34], [28, 2, -34]], up2 = [[34, 2, -62], [55, 4, -62]], y1 = (x) => (2 * (x - 3)) / 25, y2 = (x) => 2 + (2 * (x - 34)) / 21;
  bell([0, 0, -9.5], 1.5, 3.4, 52, 0.0); bell([0, 0, -17.5], 1.65, 3.8, 52, 0.0); bell([0, 0, -26], 1.8, 4.2, 52, 0.0);
  bell([15.5, y1(15.5) + 0.35, -34], 2.4, 5, 42, 0, 'tenor');
  bell([31, 2, -43], 1.9, 4.6, 52, 0); bell([31, 2, -52.5], 2, 5, 52, 0);
  bell([44.5, y2(44.5) + 0.45, -62], 2.9, 6.2, 42, 0, 'bourdon');
  return {
    id: 'carillon', time: 48, start: { pos: [0, 0.6, 1.5], yaw: 0 }, killY: -11,
    parts: [
      floor([0, 0, 0], 7), road([0, 0, -3.5], [0, 0, -31], 1.7), floor(c1, 6), road(...up1, 1.6), floor(c2, 6), road([31, 2, -37], [31, 2, -59], 1.45), floor(c3, 6), road(...up2, 1.5), floor(c4, 7), parts,
      // Hand bells and a clapper that were on their way somewhere else.
      small([-2.1, 0, -35.9], 0.62, 12), small([-1.2, 0, -36.4], 0.4, 70), small([33.2, 2, -63.9], 0.7, -20), small([60.7, 4, -64.6], 0.5, 40),
    ],
    feathers: [
      { line: [[0, 0.7, -5.4], [0, 0.7, -30]], n: 7 }, { line: [[5, 0.9, -34], [25, 2.45, -34]], n: 5 }, { line: [[31, 2.7, -38], [31, 2.7, -58]], n: 5 }, { line: [[36, 2.9, -62], [53, 4.5, -62]], n: 4 },
      { bunch: [0, -6.2, 0], on: 'bourdon' }], // hung where the clapper was: you get it only by walking with the bell
    goals: [{ pos: [c4[0] + 1.5, c4[1], c4[2]], yaw: -90 }],
    route: lift([[0, 0, -31], c1, [3, 0, -34], [28, 2, -34], c2, [31, 2, -37], [31, 2, -59], c3, [34, 2, -62], [55, 4, -62], c4, [c4[0] + 3, c4[1], c4[2]]]),
  };
}

export default carillon();
