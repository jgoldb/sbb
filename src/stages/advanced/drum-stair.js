// Great drums on level axles, laid as a stair. The timber ones turn your way and hand you down from one to the next;
// the iron ones turn against you and have to be taken at a run.
import { random, add, yawTo, torn, crag, limb, trail, centredGale } from './kit.js';

const DEG = Math.PI / 180, R = 1.9, GRIP = 4, LIP = 0.6, g = { ghost: true, kind: 'decor' };

/**
 * One drum, or half of one. c: middle of its axle; yaw: the way the road goes over it; v: how fast its top moves that way (below 0: against you).
 * The straps stand less than a hand's breadth of paint above the staves: they are there to show how it turns.
 */
function drum(id, c, yaw, l, v, r = R, against = v < 0) {
  const wood = against ? 'iron' : 'timber', band = against ? 'copper' : 'iron', a = yaw * DEG, k3 = Math.ceil(l / 2.3), joint = Array.from({ length: k3 + 1 }, (_, i) => -l / 2 + (l * i) / k3);
  const group = joint.slice(1).map((x, i) => ({ shape: 'post', r, h: x - joint[i], seg: 40, pos: [joint[i], 0, 0], rot: [0, 0, -90], mat: wood })); // built in lengths, a hoop over every joint
  for (const x of joint.map((x, i) => (i ? (i === k3 ? x - 0.16 : x) : x + 0.16))) group.push({ shape: 'post', r: r + 0.007, h: 0.15, seg: 40, pos: [x - 0.075, 0, 0], rot: [0, 0, -90], mat: band, ...g });
  for (let i = 0; i < 10; i++) { const q = i * 36, s = Math.sin(q * DEG), k = Math.cos(q * DEG); group.push({ shape: 'box', size: [l - 0.1, 0.05, i % 5 ? 0.09 : 0.3], pos: [0, k * (r + (i % 5 ? 0.006 : 0.001)), s * (r + (i % 5 ? 0.006 : 0.001))], rot: [q, 0, 0], mat: band, ...g }); }
  // Heads: a boss, spokes and a rim, proud of the wood.
  for (const s of [-1, 1]) {
    group.push({ shape: 'post', r: 0.36, h: 0.3, seg: 18, pos: [s > 0 ? l / 2 : -l / 2 - 0.3, 0, 0], rot: [0, 0, -90], mat: 'iron', ...g });
    for (let i = 0; i < 5; i++) group.push({ shape: 'box', size: [0.1, r * 1.84, 0.16], pos: [s * (l / 2 + 0.03), Math.cos(i * 36 * DEG) * r * 0.92, Math.sin(i * 36 * DEG) * r * 0.92], rot: [i * 36, 0, 0], mat: 'iron', ...g });
  }
  return { id, pos: c, rot: [0, yaw, 0], move: { type: 'spin', axis: [Math.cos(a), 0, -Math.sin(a)], period: (-2 * Math.PI * r) / v }, group };
}

/** What carries an axle: a pair of raking timbers and a stone hung in the air. s: which end. */
function stand(c, yaw, half, seed) {
  const a = yaw * DEG, at = (x, y, z) => [c[0] + x * Math.cos(a) + z * Math.sin(a), c[1] + y, c[2] - x * Math.sin(a) + z * Math.cos(a)], K = random(seed);
  return [-1, 1].map((s) => {
    const x = s * (half + 0.42), deep = 2.7 + K() * 1.2;
    return [limb([at(x * 1.0, -deep, -1.05), at(x, 0.12, -0.05)], 0.15, 0.13, 'timber', g), limb([at(x * 1.0, -deep, 1.05), at(x, 0.12, 0.05)], 0.15, 0.13, 'timber', g), limb([at(x, -deep * 0.62, -0.75), at(x, -deep * 0.62, 0.75)], 0.09, 0.09, 'timber', g),
      { shape: 'post', r: 0.17, h: 0.66, seg: 14, pos: at(x - s * 0.33 * 1.4, 0, 0), rot: [0, yaw, -90 * s], mat: 'iron', ...g }, crag(at(x, -deep + 0.1, 0), 1.15, 2.4 + K() * 2, seed + s).map((p) => ({ ...p, ghost: true }))];
  });
}

function drumStair() {
  const parts = [], route = [], floor = [];
  let at = [0, 0, 0], yaw = 0, n = 0;
  const on = (d, x = 0, up = 0) => { const a = yaw * DEG; return [at[0] - Math.sin(a) * d + Math.cos(a) * x, at[1] + up, at[2] - Math.cos(a) * d - Math.sin(a) * x]; };
  const mark = (d, x = 0) => { const p = on(d, x); floor.push(p); route.push(add(p, [0, 0.5, 0])); };
  /** A solid step, thinned to an iron plate where it meets a drum. */
  const tread = (l, w, seed, { back = true, front = true, mat = 'sandstone' } = {}) => {
    const a = back ? LIP : 0, b = l - (front ? LIP : 0);
    parts.push({ ...torn(w, b - a, seed, { thick: 1, bite: 0.18, mat }), pos: on((a + b) / 2), rot: [0, yaw, 0] }, crag(on((a + b) / 2, 0, -0.95), Math.min(w, b - a) * 0.44, 6 + (seed % 4), seed));
    for (const [use, d] of [[back, LIP / 2], [front, l - LIP / 2]]) if (use) parts.push({ shape: 'box', size: [w - 0.2, 0.07, LIP], pos: on(d), rot: [0, yaw, 0], mat: 'copper' });
    mark(l / 2); at = on(l);
  };
  /** Drums one after another; each lies in the lee of the last. An entry [v, w] is a halved drum: the left half turns at v, the right at w. */
  const drums = (list, l, drop = 0.7) => {
    at = on(0.55, 0, -R);
    list.forEach((v, i) => {
      if (i) at = on(3.4, 0, -2.1);
      const id = `drum${n++}`;
      if (Array.isArray(v)) { const a = yaw * DEG, h = l / 2, off = (x) => add(at, [Math.cos(a) * x, 0, -Math.sin(a) * x]); parts.push(drum(`${id}l`, off(-h / 2 - 0.06), yaw, h - 0.12, v[0]), drum(`${id}r`, off(h / 2 + 0.06), yaw, h - 0.12, v[1])); } else parts.push(drum(id, at, yaw, l, v));
      parts.push(stand(at, yaw, l / 2, 600 + n * 3)); const p = on(0, Array.isArray(v) ? (v[0] > 0 ? -l / 4 : l / 4) : 0, R); floor.push(p); route.push(add(p, [0, 0.5, 0]));
    });
    at = on(Math.sqrt(R * R - (R - drop) ** 2) + 0.2, 0, R - drop);
  };
  /** A log lying end-on, to be run along. v: how fast its top moves to the right. */
  const log = (l, v, r = R) => { const c = on(l / 2 + 0.24, 0, -r - 0.006); parts.push(drum(`drum${n++}`, c, yaw - 90, l, v, r, false), stand(c, yaw - 90, l / 2 - 1.3, 640 + n * 3)); at = on(0.3); mark(0.4); mark(l / 2); mark(l - 0.4); at = on(l + 0.2, 0, -0.05); };
  const turn = (w, a) => { at = on(-w / 2); yaw += a; at = on(w / 2); };
  tread(6.5, 6, 601, { back: false });
  drums([2.6, 2.6, 2.8], 4.8);
  tread(6.4, 6, 602); turn(6, -90);
  drums([-3], 4.4);
  tread(4, 4, 609);
  log(7.5, 1.5, 2.3);
  tread(6, 6, 603, { mat: 'terracotta' });
  // Straight on from here lie the two thinnest logs of all. Between them is a stool, two paces wide, to stop and turn on.
  const main = [at, yaw], r = 0.8, galeRoute = [...route], put = (d) => galeRoute.push(on(d, 0, 0.5));
  const thin = (l, v, i) => { const c = on(l / 2 + 0.25, 0, -r - 0.01); parts.push(drum(`thin${i}`, c, yaw - 90, l, v, r, false), stand(c, yaw - 90, l / 2 - 1.4, 621 + i * 3)); put(0.4); put(l / 2); put(l); at = on(l + 0.5, 0, -0.05); };
  thin(8.5, 3.2, 0);
  const STOOL = 1.28, stool = on(STOOL);
  parts.push({ shape: 'disc', r: STOOL, h: 0.9, seg: 28, pos: stool, mat: 'copper' }, crag(add(stool, [0, -0.8, 0]), 1, 6, 627)); put(STOOL);
  at = stool; yaw -= 90; at = on(STOOL); thin(8, -3.4, 1);
  const pin = on(2.6), gate = { pos: on(3.2), yaw, type: 'gale', skip: 1 };
  parts.push({ shape: 'disc', r: 2.6, h: 1, seg: 36, pos: pin, mat: 'copper' }, crag(add(pin, [0, -0.9, 0]), 2.3, 11, 620)); put(2.6); put(4.4);
  [at, yaw] = main; turn(6, 90);
  const greed = on(0.55, 2, 0.75); // over the iron half
  drums([[3, -3]], 5.4);
  tread(4.6, 4.4, 605);
  drums([-4], 2.8);
  tread(5.4, 5.4, 606, { mat: 'terracotta' }); turn(5.4, 90);
  drums([2.8, 3.2, 3.6, 4], 3);
  tread(6.2, 6, 607); turn(6, -90); at = on(-0.35, 0, -0.006); tread(3, 4.2, 610, { back: false });
  log(8.5, -2.6, 1.9);
  tread(7.5, 6.4, 608, { front: false, mat: 'terracotta' });
  const bell = on(-1.8);
  return {
    parts, start: { pos: [0, 0.5, -1.6], yaw: 0 }, time: 34, killY: at[1] - 9,
    feathers: [trail(floor.slice(0, 5), 6), trail(floor.slice(5, 11), 5), trail(floor.slice(12, 20), 7), trail(floor.slice(22, 25), 4), { bunch: greed }],
    goals: [{ pos: bell, yaw }, gate],
    route: [...route, add(on(-0.6), [0, 0.5, 0])], galeRoute,
  };
}

export default centredGale({ id: 'drum-stair', ...drumStair() });
