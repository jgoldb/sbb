// Once and a bit round the great tower, and through everything the coast has taught: kerbed stone, open jetty, a lift, a turntable,
// rocks with a broken neck between them, a bank with its wall only at the top, and the lamp gallery.
import { polar, yawOf, arc, ribbon, kerb, kerbOn, link, stack, neck, brokenNeck, breakMarks, strut, pad, landing, box, post, roots, flap } from './kit.js';

const make = () => {
  const G = 0.22, K = { mat: 'slate', h: 0.35 };
  const A = ribbon({ width: 6, thick: 1.4, mat: 'limestone', points: [{ p: [-14, 0, 23], w: 7 }, { p: [-14, 0, 16], w: 7 }, { p: [-14, 0.25, 11.5], w: 6.4 }, { p: [-14, 1, 6.5], w: 5.8 }, ...arc(0, 0, 14, 180, 246, 9, (k) => 1.6 + 1.7 * Math.min(1, k * 1.15), (k) => ({ w: 5.6 - 1 * k }))] });
  const yB = 3.3, B = ribbon({ width: 3.5, thick: 0.35, mat: 'timber', points: arc(0, 0, 14, 244.6, 298, 8, (k) => yB - 0.006 + 0.506 * k * k * (3 - 2 * k)) }); // starts just under the stone
  const y1 = 3.8, y2 = 8, gap = G / 14 / Math.PI * 180, a0 = 298 + gap, a1 = 318;
  const ct = polar(0, 0, 14, 345), Rt = 4.7, r1 = { c: polar(0, 0, 13.6, 384, y2), r: 3 }, r2 = { c: polar(0, 0, 13.3, 424, y2 + 0.4), r: 2.8 }, n1 = neck(r1, r2, 2, { bow: -0.3 });
  // Last climb, banked, winding in towards the gallery and turning on to it.
  const yT = 11.7, r3 = { c: polar(0, 0, 12.8, 460, y2 + 0.8), r: 2.8 }, n2 = neck(r2, r3, 1.4, { bow: -0.4 }), yF = y2 + 0.8;
  const Fp = arc(0, 0, (k) => 12.6 - 1.6 * k, 477, 556, 8, (k) => yF + 0.04 + (yT - yF - 0.04) * Math.min(1, k * 1.04), (k) => ({ bank: 9 * Math.min(1, 4 * k, 4 - 4 * k) }));
  const F = ribbon({ width: 2.5, thick: 0.9, mat: 'limestone', points: [
    { p: polar(0, 0, 12.7, 469, yF - 0.05) }, { p: polar(0, 0, 12.7, 473, yF + 0.01) }, ...Fp,
    ...landing([0, yT, 0], 6.8, polar(0, 0, 9, 578)).reduce((o, p, i) => [...o, ...(i ? [] : [{ p: polar(0, 0, 10.4, 566, yT + 0.03) }]), { p }], []),
  ] });
  const Rg = 6.8, entry = 219, gate = 60, gp = polar(0, 0, 4.5, gate, yT);
  const corbel = (a, r, y, w = 0.5) => strut(polar(0, 0, 6.2, a, y - 5), polar(0, 0, r, a, y - 1), w, 'timber');
  const bellAt = polar(0, 0, 8.7, gate - 34, yT);
  return {
    id: 'sallow-light',
    time: 80, start: { pos: [-14, 0.5, 19.5], yaw: 0 }, killY: -10,
    parts: [
      // The tower: solid, tapering, with slate string courses.
      { shape: 'post', pos: [0, -13, 0], r: 7.6, r2: 5.6, h: yT + 11, seg: 48, mat: 'limestone' }, { shape: 'post', pos: [0, yT - 2.05, 0], r: 5.6, r2: Rg - 0.35, h: 1.45, seg: 48, mat: 'limestone' },
      [-6, -1, 4, 8.6].map((y) => { const R = 7.6 - (2 * (y + 13)) / 23.2; return { shape: 'post', pos: [0, y, 0], r: R + 0.22, r2: R + 0.14, h: 0.45, seg: 48, mat: 'slate', ghost: true }; }),
      { shape: 'post', pos: [0.4, -20, 0], r: 3, r2: 7.8, h: 7.2, seg: 20, mat: 'slate', ghost: true, rot: [3, 0, -3] },
      // Lamp gallery and lantern.
      { shape: 'disc', pos: [0, yT, 0], r: Rg, h: 0.6, mat: 'limestone' },
      { shape: 'post', pos: [0, yT + 0.35, 0], r: 2.26, r2: 2.2, h: 0.55, mat: 'slate' }, { shape: 'post', pos: [0, yT, 0], r: 2.3, r2: 2.28, h: 0.4, mat: 'slate' }, Array.from({ length: 8 }, (_, i) => post(polar(0, 0, 1.95, i * 45, yT + 0.9), 0.09, 2.6, 'iron', { seg: 10 })),
      { shape: 'post', pos: [0, yT + 0.9, 0], r: 0.8, r2: 0.8, h: 2, mat: 'brass' }, { shape: 'lathe', pos: [0, yT + 3.5, 0], profile: [[0, 1.9], [0.9, 1.35], [1.8, 0.4], [2.5, 0]], thick: 0.14, mat: 'brass', ghost: true }, post([0, yT + 5.3, 0], 0.08, 1.6, 'iron', { seg: 10, ghost: true }),
      kerbOn(arc(0, 0, Rg, entry + 17, entry + 343, 60, yT), 0.12, { h: 0.8, w: 0.26, mat: 'iron', deep: 0.3 }),
      // The great bell, hung out over the water from a timber arm.
      strut(polar(0, 0, 6.5, gate - 34, yT + 3.6), polar(0, 0, 9.6, gate - 34, yT + 3.6), 0.34), strut(polar(0, 0, 6.85, gate - 34, yT - 0.6), polar(0, 0, 6.8, gate - 34, yT + 3.8), 0.34),
      { shape: 'lathe', pos: [bellAt[0], yT + 0.9, bellAt[2]], profile: [[0, 2.3], [0.3, 2.28], [0.52, 2.2], [0.66, 2.06], [0.75, 1.88], [0.8, 1.65], [0.84, 1.35], [0.89, 1.05], [0.96, 0.75], [1.06, 0.45], [1.19, 0.2], [1.35, 0]], thick: 0.12, mat: 'brass', ghost: true, cast: true }, post([bellAt[0], yT + 3, bellAt[2]], 0.1, 0.5, 'iron', { ghost: true, seg: 10 }),
      // 1: kerbed stone.
      A.part, kerb(A, -1, 0, A.len, K), kerb(A, 1, 0, A.len, K), kerbOn([[-17.5, 0, 23], [-10.5, 0, 23]], 0.16, K), roots(A, 4, 22, 8, 5, 7), corbel(196, 14, 2), corbel(216, 14, 2.7), corbel(236, 14, 3.2),
      // 2: jetty, open on the seaward side.
      B.part, kerb(B, 1, 0, B.len, { h: 0.32, w: 0.26, mat: 'timber' }), kerb(B, -1, B.len - 6, B.len, { h: 0.32, w: 0.26, mat: 'timber' }), [254, 272, 290].map((a) => corbel(a, 14.4, yB, 0.36)),
      // 3: lift, two decks high, between iron guides.
      { id: 'lift', pos: [0, y1, 0], move: { type: 'slide', by: [0, y2 - y1, 0], period: 9, dwell: 0.5, phase: 0.6 }, group: [
        // Dished like the ferries, so a ball left alone stays in the middle.
        { shape: 'track', width: 4.4, thick: 0.3, mat: 'timber', points: arc(0, 0, 14, a0, a1, 8, (k) => -0.22 * Math.min(1, 2.6 * Math.min(k, 1 - k)) ** 2) },
        kerbOn(arc(0, 0, 16.2, a0, a1, 5, 0), -0.12, { h: 0.45, w: 0.24, mat: 'iron', deep: 0.6 }), kerbOn(arc(0, 0, 11.8, a0, a1, 5, 0), 0.12, { h: 0.45, w: 0.24, mat: 'iron', deep: 0.6 }),
      ] },
      // A gate on the jetty end that is down only while the lift is.
      // It stands in the gap, just past the planks, so it always lifts a ball back and never forward.
      flap(polar(0, 0, 14, 298.47, y1), 3.4, 9, 0.1, 0.95, null, 180 - 298.47),
      [a0 + 5, a1 - 5].map((a) => [post(polar(0, 0, 16.8, a, y1 - 5), 0.16, 10.5, 'iron', { seg: 12 }), post(polar(0, 0, 16.8, a, y1 + 5.5), 0.24, 0.2, 'brass', { seg: 12 })]),
      // The pier under the upper landing closes the shaft: nobody can roll off the far side at the bottom.
      box(polar(0, 0, 14, a1 + gap + 3.1, y2 - 0.98), [1.5, y2 - y1 + 0.6, 4.2], 'limestone', { rot: [0, 90 - (a1 + gap + 3.1), 0] }),
      box(polar(0, 0, 14, a1 + gap + 3.1, y1 - 0.9), [1.3, 2.6, 3.2], 'slate', { rot: [3, 90 - (a1 + gap + 3.1), 5], ghost: true }),
      // 4: turntable.
      pad([ct[0], ct[2]], Rt + G, Math.atan2(polar(0, 0, 14, a1)[2] - ct[2], polar(0, 0, 14, a1)[0] - ct[0]) * 180 / Math.PI, 4, polar(0, 0, 12, a1 + gap), polar(0, 0, 16, a1 + gap), y2, { thick: 1, mat: 'limestone' }), corbel(a1 + 3, 13, y2),
      { id: 'table', pos: [ct[0], y2, ct[2]], move: { type: 'spin', axis: 'y', period: -12 }, group: [
        { shape: 'disc', r: Rt, h: 0.5, mat: 'timber' }, { shape: 'lathe', pos: [0, -0.12, 0], profile: [[Rt - 0.4, 0], [Rt + 0.08, 0]], thick: 0.45, mat: 'iron', ghost: true }, { shape: 'post', r: 0.8, r2: 0.6, h: 0.9, mat: 'brass' },
        { shape: 'post', pos: [0, -2.4, 0], r: 0.7, r2: 3, h: 1.9, mat: 'timber', ghost: true },
      ] },
      corbel(345, 13, y2 - 1.4, 0.7),
      // 5: rocks and necks.
      link([ct[0], ct[2]], Rt + G, [r1.c[0], r1.c[2]], r1.r, 3, y2, { thick: 0.9, mat: 'limestone' }), stack(r1.c, r1.r, { seed: 31, depth: 4 }), brokenNeck(n1, 1.7, 1.5, 0.08), breakMarks(n1, 1.7, 1.5), stack(r2.c, r2.r, { seed: 32, depth: 4 }), n2.part, stack(r3.c, r3.r, { seed: 33, depth: 4 }),
      // 6: the last climb.
      F.part, kerb(F, -1, F.len - 14, F.len - 0.9, { mat: 'slate', h: 0.95, w: 0.45 }), [486, 510, 534].map((a, i) => strut(polar(0, 0, 6, a, yF - 4 + i), polar(0, 0, 11, a, yF - 0.6 + i), 0.5)),
    ],
    feathers: [
      ...A.trail(10, A.len - 2, 5), ...B.trail(2, B.len - 2, 5, -0.6), { bunch: B.at(6.4, -1.6, 0.7) }, { ring: { c: [0, 0.7, 0], r: 2.8, n: 4 }, on: 'table' }, ...n1.trail(1.5, n1.len - 1.5, 3), ...n2.trail(1.5, n2.len - 1.5, 3), ...F.trail(3, F.len - 5, 5),
    ],
    goals: [{ pos: gp, yaw: yawOf(...[Math.sin(gate * Math.PI / 180), -Math.cos(gate * Math.PI / 180)]) }],
    route: [
      ...A.path(8, A.len), ...B.path(1, B.len - 1), polar(0, 0, 14, 308, y1 + 0.5), polar(0, 0, 14, 308, y2 + 0.5), polar(0, 0, 14, 321, y2 + 0.5),
      ...arc(ct[0], ct[2], 3, 240, 455, 9, y2 + 0.5),
      [r1.c[0], y2 + 0.5, r1.c[2]], ...n1.path(0.8, n1.len - 0.8), [r2.c[0], r2.c[1] + 0.5, r2.c[2]], ...n2.path(0.8, n2.len - 0.8), [r3.c[0], r3.c[1] + 0.5, r3.c[2]], ...F.path(1.5, F.len - 0.6, 2),
      ...arc(0, 0, 4.5, entry + 12, gate + 360 - 14, 9, yT + 0.5),
    ],
  };
};

export default make();
