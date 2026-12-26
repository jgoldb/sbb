// The Annick, gathered up plank by plank and hung back on the last wave she met. She is a street long and she has not stopped
// rolling. From the stern, past the wheelhouse, over the open hold, and up to the bow, where her own bell is.
import { lift, box, track, beam, centre } from './kit.js';
import { sawn, smooth, rope, limb } from '../advanced/kit.js';

function annick() {
  const line = (pts) => (z) => { let i = 1; while (i < pts.length - 1 && z < pts[i][0]) i++; const [z0, a] = pts[i - 1], [z1, b] = pts[i], k = Math.min(1, Math.max(0, (z - z0) / (z1 - z0))); return a + (b - a) * k * k * (3 - 2 * k) * 0.35 + (b - a) * k * 0.65; };
  const half = line([[47, 6.4], [38, 8.8], [22, 10.3], [-6, 10.8], [-29, 9.9], [-43, 6.7], [-55, 2.9], [-63, 0.5]]); // from the keel line to the rail
  const deep = line([[47, 3.4], [38, 7], [20, 8.8], [-33, 8.6], [-51, 6.8], [-59, 3.6], [-63, 0.6]]); // from the deck to the keel
  const Z = 8, UP = 1.5, fore = -38; // Z: where she lies along the stage; the deck in the bow is raised by UP
  /** Deck between two stations, with bites torn out of its sides: [z from, z to, x that is left], negative x for port. */
  const deck = (z0, z1, bites, y, holes = []) => {
    const side = (s) => { const out = [], n = Math.round((z0 - z1) / 1.15); for (let i = 0; i <= n; i++) { const z = z0 + ((z1 - z0) * i) / n; let x = half(z); for (const [a, b, left] of bites) if (Math.sign(left) === s && z < a && z > b) x = Math.min(x, Math.abs(left) + 0.16 * Math.sin(i * 2.7) - 0.16); out.push([s * x, z]); } return out; };
    return { shape: 'poly', pos: [0, y, 0], outline: [...side(1), ...side(-1).reverse()], holes, thick: 0.42, mat: 'timber' };
  };
  const rag = (x0, x1, z0, z1, k = 0) => [[x0, z0], [(x0 + x1) / 2, z0 + 0.25 * Math.sin(k)], [x1, z0], [x1 + 0.2 * Math.sin(k * 2 + 1), (z0 + z1) / 2], [x1, z1], [(x0 + x1) / 2, z1 - 0.3 * Math.sin(k + 2)], [x0, z1], [x0 - 0.2 * Math.sin(k * 3), (z0 + z1) / 2]];
  // Section of the hull at a station: q = 0 at the rail, 1 at the keel.
  const skin = (z, q, s) => { const a = (q * Math.PI) / 2; return [s * half(z) * Math.cos(a) ** 0.62, -deep(z) * Math.sin(a) ** 1.25 - 0.2]; };
  const wide = 0.56, strakes = [];
  for (const s of [-1, 1]) for (let k = 0; k < 11; k++) {
    const q = 0.03 + k * 0.088, gone = [[3, 9, -14], [4, 24, 10], [6, 2, -28], [7, 30, 2], [8, 14, -34], [9, 34, -36], [10, 20, -42]].filter(([j]) => (j + (s > 0 ? 1 : 0)) % 11 === k); // planks nobody found
    const run = (a, b) => { const n = Math.max(2, Math.round((a - b) / 5)); strakes.push({ shape: 'track', width: wide, thick: 0.14, mat: 'timber', ghost: true, kind: 'decor', points: Array.from({ length: n + 1 }, (_, i) => { const z = a + ((b - a) * i) / n, p = skin(z, q, s), u = skin(z, q - 0.02, s), v = skin(z, q + 0.02, s), nx = -(v[1] - u[1]) * s, ny = (v[0] - u[0]) * s; return { p: [p[0], p[1], z], bank: s * ((Math.atan2(nx, ny) * 180) / Math.PI) }; }) }); };
    if (gone.length) { run(46.5, gone[0][1]); run(gone[0][2], -61.5); } else run(46.5, -61.8);
  }
  const ribs = Array.from({ length: 27 }, (_, i) => { const z = 45 - i * 4, P = (s) => [1, 0.8, 0.6, 0.4, 0.2, 0.06].map((q) => skin(z, q, s)), top = i % 5 === 2 ? 0.2 : z < fore ? UP + 1 : 1.25; const L = [[-half(z) - 0.05, top], ...P(-1).reverse(), ...P(1).slice(1), [half(z) + 0.05, top - (i % 3 ? 0 : 0.8)]].map(([x, y]) => [x * 0.985, y]); return { pos: [0, 0, z], group: [sawn(smooth(L, 34), 0.42, 0.36, 'timber', { ghost: true })] }; });
  // Rail and bulwark, where they are left.
  const rail = [[1, 46, 31], [1, 17, 8], [1, -28, -37], [-1, 46, 38], [-1, 33, 28.6], [-1, 17, 13], [-1, -27, -37]].map(([s, a, b]) => { const n = Math.max(2, Math.round((a - b) / 2.5)); return { shape: 'track', width: 0.3, thick: 1.12, mat: 'timber', points: Array.from({ length: n + 1 }, (_, i) => { const z = a + ((b - a) * i) / n; return [s * (half(z) - 0.12), 1.05, z]; }) }; });
  // The wheelhouse: panelled below, a band of windows, and a roof with the lamp on it.
  const H = { x: 5, z0: 30, z1: 19 }, mz = (H.z0 + H.z1) / 2, post = (x, z, h, y = 0, r = 0.22) => box(x, y + h, z, r * 2, r * 2, h, 'timber'), sash = [];
  for (const x of [-H.x + 0.2, H.x - 0.2]) for (let i = 0; i <= 5; i++) sash.push(post(x, H.z1 + 0.2 + (i * (H.z0 - H.z1 - 0.4)) / 5, 1.7, 2.6, 0.14));
  for (const z of [H.z0 - 0.2, H.z1 + 0.2]) for (let i = 1; i < 5; i++) sash.push(post(-H.x + 0.2 + (i * (2 * H.x - 0.4)) / 5, z, 1.7, 2.6, 0.14));
  const wall = (w, pos, rot) => ({ shape: 'poly', pos, rot, outline: [[-w / 2, -2.6], [w / 2, -2.6], [w / 2, 0], [-w / 2, 0]], thick: 0.16, mat: 'timber' });
  const house = [
    wall(H.x * 2, [0, 0, H.z0], [90, 0, 0]), wall(H.x * 2, [0, 0, H.z1], [90, 180, 0]), wall(H.z0 - H.z1, [H.x, 0, mz], [90, 90, 0]), wall(H.z0 - H.z1, [-H.x, 0, mz], [90, -90, 0]),
    [[-H.x, H.z0], [H.x, H.z0], [-H.x, H.z1], [H.x, H.z1]].map(([x, z]) => post(x * 0.97, z + (z > mz ? -0.15 : 0.15), 4.3, 0, 0.2)), box(0, 2.72, H.z0 - 0.1, H.x * 2 + 0.3, 0.5, 0.14, 'timber'), box(0, 2.72, H.z1 + 0.1, H.x * 2 + 0.3, 0.5, 0.14, 'timber'), [-1, 1].map((s) => box(s * (H.x - 0.1), 2.72, mz, 0.5, H.z0 - H.z1 - 0.5, 0.14, 'timber')), sash,
    box(0, 4.62, mz - 0.3, H.x * 2 + 1.1, H.z0 - H.z1 + 1.5, 0.34, 'timber'), { shape: 'post', pos: [1.8, 4.6, H.z0 - 2.6], rot: [6, 0, 0], r: 0.95, r2: 0.85, h: 5, mat: 'iron', seg: 24 }, { shape: 'post', pos: [1.8, 8.3, H.z0 - 2.28], rot: [6, 0, 0], r: 0.99, h: 0.7, mat: 'copper', seg: 24, ghost: true, kind: 'decor' },
    { shape: 'post', pos: [-1.4, 4.6, H.z1 + 1.2], r: 0.12, h: 2.2, mat: 'iron' }, { shape: 'post', pos: [-1.4, 6.8, H.z1 + 1.2], r: 0.42, h: 0.75, mat: 'glass', ghost: true, kind: 'decor' }, { shape: 'lathe', pos: [-1.4, 7.55, H.z1 + 1.2], profile: [[0, 0.4], [0.3, 0.2], [0.55, 0]], thick: 0.08, seg: 24, mat: 'brass', ghost: true, kind: 'decor' }];
  // Mast, derrick and what hangs from them.
  const M = [0, 0, -31.6], head = [0, 30, -30.6], tip = [2.6, 14.5, -5], ghost = { ghost: true, kind: 'decor' };
  const mast = [
    { shape: 'post', pos: M, rot: [2, 0, 0], r: 0.72, r2: 0.36, h: 30, seg: 22, mat: 'timber' }, limb([[0, 5.6, -30.6], [1.3, 10, -18], tip], 0.3, 0.17, 'timber', ghost), limb([[-6.2, 21, -30.9], [0, 21.8, -30.8], [6.2, 21, -30.9]], 0.14, 0.16, 'timber', ghost),
    [[-1, -26], [-1, -31.5], [-1, -37], [1, -26], [1, -31.5], [1, -37]].map(([s, z]) => rope([[s * (half(z) - 0.1), 1.1, z], [s * half(z) * 0.5, 13.4, (z - 30.6) / 2], [s * 0.3, 27.5, -30.6]], 0.1)),
    rope([head, [0, 17, -46], [0, 3.4, -61.6]], 0.12), rope([head, [0.3, 17, -8], [0, 5.4, 19]], 0.12), rope([[0, 26, -30.7], [1.4, 20, -18], tip], 0.09)];
  // The net, still slung from the derrick over the starboard rail, with a few glass floats in it like Oda's.
  const net = (u, v) => { const a = u * 2 - 1; return [tip[0] + 2.6 + v * 4.6 + 0.5 * Math.sin(v * 5 + u * 3), tip[1] - 0.3 - v * (11 + 2 * u) - 1.6 * Math.sin(Math.PI * v) * (1 - a * a), tip[2] + a * (1.2 + 5.6 * v) + 0.4 * Math.sin(v * 7)]; };
  const nets = [Array.from({ length: 10 }, (_, i) => rope(Array.from({ length: 6 }, (_, j) => net(i / 9, j / 5)), 0.07)), Array.from({ length: 9 }, (_, j) => rope(Array.from({ length: 6 }, (_, i) => net(i / 5, (j + 0.4) / 8.6)), 0.06)), rope([tip, net(0, 0)], 0.1), rope([tip, net(1, 0)], 0.1),
    [[0.1, 0.95], [0.3, 0.8], [0.52, 0.97], [0.7, 0.72], [0.92, 0.9]].map(([u, v]) => ({ shape: 'dome', r: 0.42, pos: net(u, v), mat: 'glass', seg: 24, rings: 14, ...ghost }))];
  const winch = (x, y, z, w) => [{ shape: 'post', pos: [x - w / 2, y + 0.75, z], rot: [0, 0, -90], r: 0.5, h: w, mat: 'iron', seg: 24 }, [-1, 1].map((s) => box(x + (s * w) / 2, y + 1.35, z, 0.26, 1.3, 1.35, 'iron')), { shape: 'post', pos: [x - w * 0.28, y + 0.75, z], rot: [0, 0, -90], r: 0.62, h: w * 0.56, mat: 'rope', seg: 24, ghost: true, kind: 'decor' }];
  const hold = [12, -26], beams = [[[-3.2, 0, 12.3], [-3.2, 0, 0.9]], [[3.4, 0, -0.9], [3.4, 0, -12.1]], [[-2.8, 0, -13.9], [-2.8, 0, -26.3]]], [king, queen, jack] = beams;
  const ramp = [[3.9, 0, -31.4], [3.9, UP, fore + 0.1]];
  const deckParts = [
    deck(46.6, hold[0], [[29.6, 18.6, -7.3], [30.4, 18.2, 5.1], [37.4, 34, -6.6]], 0, [rag(-3.4, 1.6, 37.4, 34, 1), rag(3.6, 6.6, 40, 35.6, 2)]),
    deck(hold[1], fore, [], 0, [rag(-5.6, -1.6, -31.4, -36, 3)]), deck(fore, -62.4, [[-43.4, -47.6, 1.4], [-48.4, -52.6, -0.9]], UP),
    { shape: 'poly', pos: [0, UP - 0.3, fore - 0.12], rot: [-90, 0, 0], outline: [[-half(fore), 0], [half(fore), 0], [half(fore) * 0.98, -1.2], [-half(fore) * 0.98, -1.2]], thick: 0.16, mat: 'timber', ...ghost },
    // Over the hold only the hatch beams are left. The middle one never had a plank on it.
    beams.map((b, i) => beam(...b, [1.7, 1.6, 1.5][i], 'timber', { thick: 0.4 })), [0, -13].map((z) => box(0, 0, z, 2 * half(z) - 0.4, 1.9, 0.5, 'timber')), [[12.3, 0.9], [-0.9, -12.1], [-13.9, -26.3]].map(([a, b]) => beam([0.2, 0, a], [0.2, 0, b], 0.62, 'iron', { thick: 0.5 })),
    track(ramp, 2.3, 'timber', { smooth: false, thick: 0.25 }), winch(-1.2, 0, 14.6, 2.6), winch(-4, UP, -42, 2.2),
    [[-8.6, 42], [8, 33], [8.6, 14.6], [-8.6, -28.4], [7.4, -36]].map(([x, z]) => ({ shape: 'post', pos: [x, -0.05, z], r: 0.24, r2: 0.3, h: 0.8, mat: 'iron', seg: 16 })),
  ];
  const stem = [limb([[0, -8.9, 22], [0, -8.9, -33], [0, -7.4, -49], [0, -4.2, -58], [0, 0.4, -62.8], [0, 4.1, -64.4]], 0.34, 0.3, 'timber', ghost), limb([[0, -8.9, 22], [0, -7.4, 38], [0, -3.6, 46.6], [0, 1.2, 47.4]], 0.34, 0.3, 'timber', ghost), { shape: 'poly', pos: [0, -4.4, 45.4], rot: [90, 0, 0], outline: [[-1.2, 0], [1.2, 0], [1.2, 4.4], [-1.2, 4.4]], thick: 0.2, mat: 'timber', ...ghost }];
  const way = [[0, 0, 38.6], [-4.2, 0, 36.4], [-6.3, 0, 31.6], [-6.3, 0, 25], [-6.3, 0, 18.6], [-4, 0, 14.4], ...king, [-2.6, 0, 0], [2.8, 0, 0], ...queen, [2.6, 0, -13], [-2, 0, -13], ...jack, [-1, 0, -28], [2.6, 0, -29], ...ramp, [2, UP, -40.6], [-1.4, UP, -44], [-1.4, UP, -47], [0.9, UP, -49.4], [1, UP, -52], [0, UP, -55]];
  const on = (p, h = 0.7) => ({ at: [p[0], p[1] + h, p[2]], on: 'annick' }), row = (a, b, n) => ({ line: [a, b].map((p) => [p[0], p[1] + 0.7, p[2]]), n, on: 'annick' });
  return {
    id: 'annick', time: 38, start: { pos: [0, 0.6, 42.6 + Z], yaw: 0 }, killY: -13,
    parts: [{ id: 'annick', pos: [0, 0, Z], move: [{ type: 'swing', axis: 'x', angle: 1.6, period: 11, phase: 0 }, { type: 'swing', axis: 'z', angle: 9, period: 7.4, phase: 0 }], group: [deckParts, house, mast, nets, rail, ribs, strakes, stem] }],
    feathers: [row(way[1], way[2], 3), row([-6.4, 0, 29], [-6.4, 0, 19], 5), row([-3.2, 0, 11], [-3.2, 0, 3], 3), row([3.4, 0, -3], [3.4, 0, -11], 3), row([-2.8, 0, -16], [-2.8, 0, -25], 3), row([3.9, 0.3, -32.4], [3.9, 1.2, -36.6], 2), on([-1.6, UP, -45.4]), on([1, UP, -50.6]), on([0, UP, -54]), { bunch: [0.2, 0.7, -6.6], on: 'annick' }].flat(),
    goals: [{ pos: [0, UP, -55.4], yaw: 0, on: 'annick' }],
    route: lift([...way, [0, UP, -57.6]].map(([x, y, z]) => [x, y, z + Z])),
    wave: { path: [[-16, -2.4, 40], [-16.8, -2, 20], [-17, -1.6, -2], [-16, -2, -26], [-11.5, -2.6, -50]].map(([x, y, z]) => [x, y, z + Z]) },
  };
}

export default annick();
