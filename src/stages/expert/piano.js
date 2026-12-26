// A concert grand, playing itself. Seen from above it is still a piano: the keyboard down one side, the bent side, the tail.
// The keys go down in a run up the scale. First octave: they are hinged at the back, so a key that is down tips you off its
// front. Second octave: they climb, and a key only lets you on while it is low, so go at the pace of the run. Then the rim.
import { lift, trail, centre, box, track, root, pad, dock, rod, ang } from './kit.js';

function piano() {
  const K = 2.4, N = 8, S = 0.1;                       // width of a white key, keys in an octave, how far each lies under the last
  const T1 = 2.7, wave1 = 7, tip = 12, long = 7;       // first octave: seconds per run, keys in one wave, how far a key goes down in degrees, length
  const T2 = 2.8, wave2 = 7, dip = 1.7, up = 0.4, M = 10, deep = 2.7; // second octave: strokes and steps in metres
  const z1 = (i) => -3.75 - K * (i + 0.5), y1 = (i) => -S * i;
  const lane = 5.4, back = 2.2;                        // where you roll on the first octave; the middle of the black keys
  const ivory = (w, d, h, x = 0) => [box(x, 0, 0, w, d - 0.06, 0.16, 'marble'), box(x, -0.17, 0, w - 0.08, d - 0.14, h, 'timber')];
  const octave1 = Array.from({ length: N }, (_, i) => ({ id: `w${i}`, pos: [0, y1(i), z1(i)], rot: [0, 0, -tip / 2], move: { type: 'swing', axis: 'z', angle: tip / 2, period: T1, phase: -i / wave1 + 0.55 }, group: ivory(long, K, 0.55, long / 2) }));
  // Black keys: higher, narrow, and they do not play. One has been knocked round to lie where there never was one.
  const black1 = Array.from({ length: N - 1 }, (_, i) => box(back, 0.95 - S * i, z1(i) - K / 2, 4, 1.62, 1.1, 'slate', { rot: [0, i === 2 ? 9 : 0, 0] }));
  const R1 = [lane - 1.1, y1(N) - 0.02, z1(N - 1) - K / 2 - 2.35], z2 = (i) => R1[2] - 2.35 - K * (i + 0.5), y2 = (i) => R1[1] - dip + 0.25 + up * i, x2 = R1[0];
  const octave2 = Array.from({ length: M }, (_, i) => ({ id: `u${i}`, pos: [x2, y2(i), z2(i)], move: { type: 'slide', by: [0, dip, 0], period: T2, phase: -i / wave2 }, group: [
    ivory(deep, K, 0.8), [0, 1, 3, 4, 5, 7, 8].includes(i) ? box(-deep / 2 - 1.35, 0.5, -K / 2, 2.6, 1.3, 1.3, 'slate') : null] }));
  const top = y2(M - 1) + dip - 0.12, R2 = [x2 - 0.6, top, z2(M - 1) - K / 2 - 3.22];
  // The bent side of the case, down to the tail.
  const rim0 = [R2[0] - 2.2, top, R2[2] + 0.2], W = 1.28, END = [-40, top - 3.6, -13];
  const bend = [[-4, top - 0.1, R2[2] + 0.9], [-10, top - 0.7, -50.5], [-16.5, top - 1.4, -43], [-21, top - 2, -34], [-26.5, top - 2.6, -26.5], [-33, top - 3.2, -21.6], [-37.6, top - 3.5, -18]];
  const e = ang(END, bend[6]), rim = [dock(R2, 3, 180 - 8, W), ...bend, dock(END, 3.4, e, W)], mid = centre(rim, 1);
  // Frame and strings lie inside the case; where a string ends is read off the rim, so the harp has a harp's shape.
  const reach = (z) => mid.reduce((b, p) => (Math.abs(p[2] - z) < Math.abs(b[2] - z) ? p : b))[0], low = -2.4, dark = { ghost: true, kind: 'decor' };
  const strings = Array.from({ length: 34 }, (_, i) => { const z = -9 - i * 1.28, a = Math.max(reach(z), -36) + 1.3; return a < -4 ? rod([-1.4, low + 1, z], [a, low + 1 + (i % 9 === 4 ? 1.7 : 0), z + (i % 9 === 4 ? 1.6 : 0)], i < 12 ? 0.055 : 0.032, i < 12 ? 'copper' : 'steel', { ...dark, seg: 6 }) : null; });
  const ribs = [-8, -17, -27, -38].map((z) => { const a = Math.max(reach(z), -37) + 1; return { shape: 'track', points: [[-1, low + 0.7, z], [a, low + 0.7, z]], width: 0.65, thick: 0.6, mat: 'brass', ...dark }; });
  return {
    id: 'piano', time: 40, start: { pos: [lane - 0.8, 0.6, -0.2], yaw: 0 }, killY: -11,
    parts: [
      box(lane - 1.6, 0, 0, 7, 7.2, 1, 'timber'), root(lane - 1.6, -0.3, 0, 3, 7),
      // A board up to the black keys.
      { shape: 'track', points: [[back, 0.004, 0.6], [back, 1.0, -5.12]], smooth: false, width: 1.6, thick: 0.18, mat: 'timber' },
      octave1, black1, box(-0.55, 1.9, z1(3.5), 0.7, K * N + 0.3, 3.4, 'timber'),
      box(...R1, 5, 4.4, 0.9, 'timber'), root(R1[0], R1[1] - 0.3, R1[2], 2.3, 7), octave2,
      pad(R2, 3, [[172, W]], 'timber', { thick: 0.9 }), root(R2[0], R2[1] - 0.3, R2[2], 2.6, 9),
      track(rim, W, 'timber', { thick: 1.9 }), pad(END, 3.4, [[e, W]], 'timber', { thick: 1 }), root(END[0], END[1] - 0.3, END[2], 3, 9),
      strings, ribs,
      // The lid, still up on its prop, behind the bass strings.
      rod([-19, low, -20], [-17, 8.6, 3.2], 0.16, 'timber', { ...dark, seg: 8 }),
      { shape: 'poly', outline: [[0, 0], [34, 0], [34, 9], [24, 17], [12, 19], [0, 15]], thick: 0.35, pos: [-37, -0.4, -4.5], rot: [-42, 0, 0], mat: 'timber', ...dark },
    ],
    feathers: [
      { line: [[lane, 0.75, -1.8], [lane, 0.3, z1(N - 1)]], n: 6 }, { line: [[back, 1.7, z1(0) - K / 2], [back, 1.05, z1(6) - K / 2]], n: 4 }, Array.from({ length: M / 2 }, (_, i) => ({ at: [0, 0.75, 0], on: `u${i * 2 + 1}` })), trail(rim, 9)].flat(),
    goals: [{ pos: [END[0] - 1, END[1], END[2] + 1.1], yaw: ang(bend[6], END) - 90 }],
    route: lift([[lane, 0, -3], [lane, y1(N - 1), z1(N - 1)], [R1[0] + 0.3, R1[1], R1[2] + 1], [x2, R1[1], R1[2] - 1.5], [x2, top, z2(M - 1)], R2, ...centre(rim), END, [END[0] - 1.9, END[1], END[2] + 2.1]]),
  };
}

export default piano();
