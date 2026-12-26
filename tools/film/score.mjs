// The sound of the film: music, voices, effects and the mix. Needs ffmpeg on the PATH, Chrome, and the dev server (npm run dev).
//   node tools/film/score.mjs                 everything                                  -> shots/film/master/score.wav (48 kHz, stereo, 24 bit, as long as the film)
//   node tools/film/score.mjs --keep gale,fx  the same, but take these stems as they were rendered last time (voices roll gale fx; "all" for all four)
//   node tools/film/score.mjs --stems         also writes music.wav, voices.wav ... after the mix, each at its level in the film -> shots/film/sound/
// It never composes. The raw music lies in masters/film-*.mp3 (ElevenLabs; what was asked for is in score-plans.mjs) and is only cut and mixed here.
import { spawnSync } from 'node:child_process'; import { createServer } from 'node:http'; import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { FRAMES, FPS, EDIT, shotOf, voicesOf } from '../../src/story/film.js'; import { SPEAKERS } from '../../src/story/speech.js';

const T = FRAMES / FPS, SR = 48000, N = Math.round(T * SR), at = (id, t = 0) => shotOf(id).start + t, mark = (id, m) => at(id, shotOf(id).marks[m]);

// ==================================================================================================================
// WHEN THINGS SOUND. Seconds within the shot. [shot, second, sound, LUFS (loudest 0.4 s), options]
// options: pan -1..1, lp low-pass in Hz, rate (pitch), wet share of the room, room: kitchen (default indoors) | estuary | canyon | storm, dry: 0..1, stop: [seconds it lasts, fade]
// n(a, b, step, wobble) makes a row of seconds.
// ==================================================================================================================
const n = (a, b, step, w = 0) => Array.from({ length: Math.max(0, Math.floor((b - a) / step + 1e-6) + 1) }, (_, i) => +(a + i * step + w * Math.sin(i * 2.4)).toFixed(3));
const SEA = { room: 'estuary', wet: 0.12 }, OUT_ = { room: 'estuary', wet: 0.1 };
/** Every goose that puts a foot down: second of the shot, which bird (its place across the wall is PADX). */
const PADS = [[4.93,0],[5.27,0],[5.34,1],[5.53,7],[5.59,0],[5.68,1],[5.71,2],[5.88,7],[5.91,4],[5.92,0],[5.98,3],[5.99,1],[6.05,2],[6.22,7],[6.25,0],[6.26,4],[6.28,5],[6.31,1],[6.32,3],[6.37,2],[6.45,6],[6.55,7],[6.57,0],[6.6,4],[6.62,5],[6.63,1],[6.63,3],[6.7,2],[6.72,8],[6.79,6],[6.89,7],[6.9,0],[6.9,9],[6.93,4],[6.93,5],[6.94,1],[6.95,3],[7.03,2],[7.05,8],[7.08,10],[7.11,6],[7.22,0],[7.22,7],[7.22,11],[7.24,9],[7.25,5],[7.26,1],[7.27,3],[7.27,4],[7.35,2],[7.35,8],[7.41,10],[7.44,6],[7.55,0],[7.55,9],[7.55,11],[7.56,7],[7.57,5],[7.58,1],[7.58,3],[7.6,4],[7.66,8],[7.68,2],[7.71,10],[7.77,6],[7.85,11],[7.87,0],[7.87,9],[7.88,5],[7.89,1]], PADX = [-0.55, 0.35, -0.75, 0.15, 0.95, -0.45, 0.7, 1.05, -0.05, 0.85, -0.6, 0.45], PADZ = [-1.5, -0.5, 0.4, 1.2, 0.2, 2.1, 2.3, -1.7, 3.2, 3.7, 4.1, 4.7];
const CUES = [
  // I. The gale itself is GALE below. These stick out of it.
  ['gale', 1.5, 'splash.0', -31, { pan: -0.4, ...SEA }], ['gale', 4.6, 'splash.1', -30, { pan: 0.35, ...SEA }], ['gale', 6.15, 'splash.2', -24, { rate: 0.8, ...SEA }],
  // the pier goes: posts at 1.1, 1.9, 2.85, 3.75, 4.75, seas over it between them, a board shuts the lens at 6.8.
  // the bell of the pier rocks (a stroke at each end of its swing), its frame gives at 4.14, it tears off at 4.44, strikes the deck at 4.84 and goes over the edge at 5.27; out of sight by 5.5
  ['tear', 0.7, 'rip', -20, SEA], ['tear', 1.1, 'hammer', -24, { pan: -0.2, ...SEA }], ['tear', 1.9, 'rip.b', -25, { pan: 0.3, rate: 1.1, ...SEA }], ['tear', 2.85, 'hammer', -22, { rate: 0.94, pan: 0.2, ...SEA }], ['tear', 3.75, 'rip', -22, { rate: 0.85, pan: -0.2, ...SEA }], ['tear', 4.75, 'hammer', -25, { rate: 0.88, ...SEA }], ['tear', 4.8, 'rip.b', -26, { rate: 0.8, pan: 0.3, ...SEA }], ['tear', 5.95, 'hammer', -19, { rate: 0.8, ...SEA }],
  ['tear', 1.2, 'slates', -28, { pan: -0.35, ...SEA }], ['tear', 3.2, 'slates', -26, { pan: 0.1, rate: 1.06, ...SEA }], ...[[0.4, 0, -0.5], [2.1, 1, 0.45], [3.05, 2, 0], [4.2, 0, -0.4], [5.15, 1, 0.1]].map(([t, i, pan]) => ['tear', t, `splash.${i}`, -26, { pan, ...SEA }]),
  ...[[1.54, -30], [2.16, -28.5], [2.77, -27], [3.39, -25.5], [4.0, -24]].map(([t, l]) => ['tear', t, 'bell.estuary', l, { pan: 0.15, lp: 3500, wet: 0.1, room: 'estuary' }]),
  ['tear', 4.08, 'groan.1', -24, { rate: 2.1, pan: 0.2, stop: [0.45, 0.3], ...SEA }], ['tear', 4.44, 'snap.1', -25, { rate: 0.6, pan: 0.2, ...SEA }], ['tear', 4.84, 'bell.estuary', -14, { pan: 0.25, wet: 0.15, room: 'estuary', stop: [0.16, 0.45] }], ['tear', 4.84, 'impact.timber.2', -20, { rate: 0.8, pan: 0.25, ...SEA }], ['tear', 5.27, 'bell.estuary', -17, { pan: 0.45, lp: 2800, wet: 0.15, room: 'estuary', stop: [0.2, 0.8] }], ['tear', 6.78, 'bumper.1', -14, {}], ['tear', 6.78, 'impact.timber.2', -16, {}],
  // the lamp passes at 1.2 (nothing but light); the wing goes at 3.5; then the picture runs at a quarter of the speed until about 4.5 and the wind goes under with it (MUFFLE)
  ['thrown', 0.6, 'flick.1', -31, { pan: 0.1 }], ['thrown', 1.5, 'flick.3', -30, { pan: 0.1 }], ['thrown', 3.0, 'flick.2', -28, { pan: 0.05 }], ['thrown', 3.42, 'splash.1', -27, { rate: 1.5, pan: -0.3, stop: [0.15, 0.35] }], ['thrown', 3.5, 'snap.0', -23, { rate: 0.62 }], ['thrown', 3.5, 'bumper.0', -14, {}], ['thrown', 3.56, 'flick.many', -24, { rate: 0.55 }],
  // II. Oda
  ...[1.0, 1.7, 2.4, 3.1, 3.8, 4.5, 5.7, 6.3].map((t, i) => ['tideline', t - 0.01, `shingle.${(i * 5 + 1) % 6}`, [-37, -35.5, -34, -33, -32, -31, -31, -35][i], { pan: 0.18 - 0.02 * i + (i % 2 ? 0.05 : -0.05), wet: 0.06, room: 'estuary' }]), // she stops at 5.7 and brings the other foot up
  ...[1.35, 2.75, 4.15, 5.2, 6.05].map((t, i) => ['tideline', t, `lantern.${i % 3}`, -40 + i * 0.7, { pan: 0.2, wet: 0.08, room: 'estuary' }]), ['tideline', 6.9, 'cloth.1', -36, { pan: 0.1 }], ['tideline', 8.1, 'shingle.3', -35, { rate: 0.85, pan: 0.1, wet: 0.05, room: 'estuary' }],
  // the lantern is put down at 1.1, the hand lies on the stones at 1.25, moves at 4.6, lies flat at 5.35, reaches her at 5.6 and has lifted her by 6.0
  ['found', 0.1, 'cloth.0', -37, { pan: 0.2 }], ['found', 1.09, 'lantern.1', -34, { pan: 0.35, rate: 0.8, ...OUT_ }], ['found', 1.1, 'shingle.2', -35, { pan: 0.35, rate: 0.9, ...OUT_ }], ['found', 1.28, 'shingle.0', -40, { pan: 0.12, rate: 1.25, ...OUT_ }], ['found', 3.2, 'flick.1', -35, {}], ['found', 4.7, 'cloth.1', -36, { pan: 0.1 }], ['found', 5.7, 'shingle.4', -38, { pan: 0.05, rate: 1.2, ...OUT_ }], ['found', 6.0, 'flick.0', -37, {}],
  // the knot is tight at 2.2; her good wing goes out at 3.55 and 3.86 and finds the reel at 4.06, which lies down at 4.36, rolls away and is over the far edge at 5.6
  ['splint', 0.35, 'thread.0', -34, { pan: 0.1, wet: 0.1 }], ['splint', 1.72, 'thread.2', -33, { pan: 0.1, wet: 0.1 }], ['splint', 2.2, 'snap.1', -39, { rate: 1.3, pan: 0.05 }], ['splint', 3.54, 'flick.1', -34, {}], ['splint', 3.86, 'flick.2', -29, { pan: -0.1 }], ['splint', 4.055, 'pencil.tap', -33, { pan: -0.12, wet: 0.15 }], ['splint', 4.355, 'reel', -26, { pan: -0.12, wet: 0.2, stop: [1.08, 0.17] }], ['splint', 5.94, 'impact.timber.1', -29, { rate: 1.1, lp: 2600, pan: -0.1, wet: 0.35 }], ['splint', 6.09, 'impact.timber.0', -36, { rate: 1.2, lp: 2200, pan: -0.1, wet: 0.35 }],
  ['glass', 1.45, 'inhale', -34, { pan: 0.25 }], ['glass', 2.36, 'breath', -26, { pan: 0.15, rate: 0.92 }], ...[[5.2, 0], [6.05, 1], [6.4, 2], [7.1, 3], [7.62, 4]].map(([t, i]) => ['glass', t, `tink.${i}`, -33 - i * 0.6, { pan: -0.25 + 0.12 * i, wet: 0.25 }]),
  ['float', 0.955, 'hatch', -25, { wet: 0.14 }], ['float', 2.25, 'tink.5', -33, { rate: 0.55, wet: 0.3 }], ['float', 1.42, 'cloth.2', -38, { pan: 0.2 }], ['float', 4.95, 'flick.0', -35, {}], ['float', 7.0, 'tink.3', -39, { wet: 0.3, pan: -0.2 }],
  // III. The calm. No wind. What is left is water that does not move, and a clock.
  ...[[0.5, 0, -0.5], [2.9, 3, 0.35], [5.6, 1, -0.2]].map(([t, i, pan]) => ['halcyon', t, `drop.${i}`, -35, { pan, wet: 0.7, room: 'estuary' }]),
  ['fifteenth', 0.9, 'drop.2', -34, { pan: 0.3, wet: 0.8, room: 'estuary' }], // the last one. After this the picture shows that nothing falls any more
  ...PADS.map(([t, b], i) => ['geese', t - 0.004, `web.${(i * 3) % 8}`, -37 - 1.3 * (PADZ[b] + 1.5), { pan: 0.1 + 0.4 * PADX[b], wet: 0.12, room: 'estuary', rate: 1 + 0.05 * Math.sin(i * 3.1) }]), ['geese', 4.2, 'flick.many', -35, { pan: -0.3, wet: 0.1, room: 'estuary' }],
  // IV. The floor leans
  // the room tips from 1.6; the cups swing on their hooks; the pencil rolls at 3.55 and touches the glass at 4.39; then the float goes: off the shelf at 7.07, into the quilt at 7.38, a hop, the floor at 9.5
  ['lean', 1.6, 'groan.1', -26, { wet: 0.2 }], ['lean', 4.4, 'groan.0', -31, { wet: 0.2, pan: 0.2 }], ['lean', 2.3, 'slide', -36, { pan: 0.4, wet: 0.2 }], ['lean', 2.75, 'cup.0', -35, { pan: 0.45, wet: 0.25 }], ['lean', 3.5, 'cup.2', -36, { pan: 0.5, wet: 0.25 }], ['lean', 6.2, 'cup.1', -36, { pan: 0.35, wet: 0.25 }], ['lean', 3.55, 'pencil', -33, { pan: -0.15, wet: 0.12 }], ['lean', 4.385, 'tink.2', -31, { pan: -0.15, rate: 0.6, wet: 0.25 }],
  ['lean', 7.385, 'quilt', -26, { wet: 0.12, pan: 0.05 }], ['lean', 7.535, 'quilt', -29, { rate: 1.15, wet: 0.12, pan: 0.08 }], ['lean', 9.48, 'impact.stone.0', -25, { pan: 0.25, wet: 0.25 }], ['lean', 9.48, 'band.1', -36, { pan: 0.25, wet: 0.3 }],
  // over the edge of the step at 1.1, and three apples start at the knock; Oda comes through the kitchen, is on the stone sill at 2.15, closes up at 2.6 and has the door frame at 2.4
  ...[0.2, 0.69, 1.18, 1.66].map((t, i) => ['door', t, `floor.${i % 4}`, -36 + i, { pan: -0.25, lp: 2200, wet: 0.4 }]),
  ['door', 2.15, 'floor.0', -31, { rate: 1.12, pan: -0.3, ...OUT_ }], ['door', 2.155, 'impact.stone.2', -41, { rate: 0.8, lp: 1800, pan: -0.3, ...OUT_ }], ['door', 2.6, 'floor.3', -36, { rate: 1.12, pan: -0.3, ...OUT_ }], ['door', 2.05, 'cloth.0', -38, { rate: 0.85, pan: -0.25, ...OUT_ }], ['door', 2.41, 'pencil.tap', -39, { rate: 0.55, pan: -0.35, ...OUT_ }],
  ['door', 1.095, 'impact.stone.1', -22, OUT_], ['door', 1.095, 'band.0', -34, OUT_], ['door', 1.225, 'impact.stone.2', -29, OUT_], ['door', 1.295, 'impact.stone.0', -35, OUT_], ...[1.16, 1.3, 1.55].map((t, i) => ['door', t, 'quilt', -41 + i * 0.5, { rate: 1.9 + 0.1 * i, pan: -0.3 }]),
  // V. The way
  ...[['bell.estuary', -29.5, 1], ['bell.great', -29.5, 2], ['bell.great', -24.5, 1]].map(([k, l, rate]) => ['title', 0.8, k, l, { rate, dry: 0.9, lp: 3600, wet: 0.45, room: 'estuary', pan: 0.2 }]), // the bell, once: the harbor bell for the stroke, the great bell under it, with its octave, for the body and the long ring. The music steps aside for it (ride)
  // struck glass, on the notes of the tune, one octave up (D 0.667, F sharp 0.841, A 1, B 1.122 of the baked A5)
  ...[[1, 0.6674, -31], [2, 0.8409, -29.5], [3, 1.3348, -30], [5, 0.8409, -32], [6, 1.1225, -31], [7, 1.3348, -32]].map(([t, rate, l]) => ['glass', t + 0.0, 'chime', l, { rate, wet: 0.35, room: 'estuary', pan: 0.1 - 0.05 * (t % 3) }]), ['title', 4.0, 'chime', -30, { rate: 0.6674, wet: 0.5, room: 'estuary' }], ['title', 4.0, 'chime', -36, { rate: 1, wet: 0.5, room: 'estuary' }],
];
/** What goes on underneath. [from, to (film seconds), sound, LUFS, options] */
const clock = [...n(at('splint') + 0.0, at('glass') - 0.4, 1).map((t) => [t, -39]), ...n(at('float'), at('halcyon') - 0.4, 1).map((t) => [t, -38]), ...n(at('lean') + 0.5, at('lean') + 4.4, 1).map((t) => [t, -36])]; // Oda's clock, once a second and on the beat of the music
const BEDS = [
  [at('tideline', 0.2), at('splint', 0.05), 'lap', -39, { fadeIn: 1.6, fadeOut: 0.12, offset: 2 }],
  [at('glass'), at('float'), 'furnace', -31, { fadeIn: 0.05, fadeOut: 0.05, offset: 4 }],
  [at('halcyon', -0.05), at('lean', 0.05), 'lap', -44, { fadeIn: 0.8, fadeOut: 0.2, lp: 900, offset: 11 }],
  [at('door', -0.05), at('canyon', 0.05), 'lap', -40, { fadeIn: 0.1, fadeOut: 0.4, offset: 6 }],
  [at('canyon'), at('storm'), 'insects', -47, { fadeIn: 0.3, fadeOut: 0.4 }],
  [at('storm', -0.4), at('eye', 0.6), 'pressure', -27, { fadeIn: 0.8, fadeOut: 1.0 }],
  [at('title', 8.6), T - 0.05, 'stir', -37, { fadeIn: 0.9, fadeOut: 1.4 }], // the first breath of wind; the sea sees it at 9.3
  [at('eye', 0.2), T - 0.05, 'lap', -40, { fadeIn: 1.2, fadeOut: 2.2, offset: 15 }],
];
/** The float rolling: seconds of the shot and speeds in m/s. pan: one place, or [[second, place], ...]; the engine keeps it within half a side. */
const ROLLS = [
  { shot: 'lean', mat: 'timber', keys: [[4.4, 0], [5.4, 1.15], [6.4, 2.3], [7.07, 3.07], [7.1, 0]], pan: -0.1, gain: 9 }, { shot: 'lean', mat: 'rope', keys: [[7.56, 0], [7.6, 1.3], [9.19, 1.6], [9.22, 0]], pan: 0.1, gain: 2 }, { shot: 'lean', mat: 'slate', keys: [[9.5, 0], [9.53, 2.2], [9.98, 2.9], [10, 0]], pan: 0.25, gain: 0 },
  { shot: 'door', mat: 'timber', keys: [[0, 0], [0.02, 3.2], [0.92, 3.2], [0.95, 0]], pan: -0.1, gain: 0 }, { shot: 'door', mat: 'sandstone', keys: [[1.24, 0], [1.3, 3.6], [2.4, 5.9], [3.2, 7.6], [3.7, 5], [4.6, 1.8], [5.6, 0.5], [5.65, 0]], pan: [[1.24, -0.2], [2.2, 0.1], [2.9, 0.9], [3.2, 1.3], [5.65, 1]], gain: -4 }, // it passes the camera at 3.2, on the right
  { shot: 'coast', mat: 'timber', keys: [[0, 0], [0.02, 1.25], [6.98, 1.25], [7, 0]], gain: 0 }, // small and far: only just there
  { shot: 'storm', mat: 'basalt', keys: [[0, 0], [0.02, 2], [1, 1.6], [2, 1.15], [3, 0.7], [4, 0.23], [4.5, 0]], gain: 0 },
  { shot: 'eye', mat: 'basalt', keys: [[4.35, 0], [5, 0.48], [6, 1.16], [6.05, 0]], gain: 0 },
  { shot: 'title', mat: 'limestone', keys: [[1, 0], [1.5, 1.3], [8.5, 1.3], [9.5, 0]], gain: -4 }, // very small, far down on the water
  { shot: 'canyon', mat: 'sandstone', keys: [[0, 0], [0.02, 0.85], [5.98, 0.85], [6, 0]], gain: 0 }, // far off on its ledge
];
/** The gale: how near and how bad, 0..1, in film seconds. It steps at the cuts and stops dead at END. */
const END = mark('thrown', 'black'), GALE = { end: END, force: [[0, 0.5], [8.45, 0.62], [8.5, 0.78], [15.45, 0.86], [15.5, 0.92], [19, 1], [21, 1]], swell: [[0, 0], [5.6, 0], [7.4, 0.35], [8.5, 0.5], [9.6, 0], [17.6, 0], [18.6, 0.35], [20.7, 0.8], [21, 0.8]], rope: [[0, 0], [5, 0.12], [8.5, 0.5], [12, 0.8], [15.5, 0.35], [21, 0.9]], chop: [[0, 0], [15.45, 0], [15.55, 0.7], [21, 1]], rain: [[0, 0.8], [8.5, 0.8], [15.5, 0.3], [21, 0.3]], lift: [[0, 6], [8.45, 6], [8.5, 5], [15.45, 3], [15.5, -2], [17.8, -1], [19, 1], [21, 1]] }; // lift: dB, against the voice
/** The wind as she hears it when the picture slows down: [film second, 0..1]. */
const MUFFLE = [[0, 0], [at('tear', 6.8), 0], [at('tear', 6.86), 0.8], [at('tear', 6.98), 0.8], [at('thrown', 0.02), 0], [at('thrown', 3.52), 0], [at('thrown', 3.68), 0.9], [at('thrown', 4.25), 0.9], [at('thrown', 4.9), 0]];
/** Where the voices are. far 0..1 as in src/game/speech.js: off camera is further away. Default: near, in the middle. */
const PLACE = { 'thrown tansy': { far: 0.1, pan: 0.1 }, 'found oda': { far: 0, pan: -0.12 }, 'float oda': { pan: -0.15 }, 'splint oda': { pan: -0.12 }, 'geese geese': { far: 0.2, pan: 0 }, 'door oda': { far: 0.35, pan: -0.25 }, 'eye tansy': { far: 0 }, 'title tansy': { far: 0.3, pan: 0 } };
/** The scale the voices sing on: B minor in the gale and in the storm, D for the rest, and D again as soon as the piano is alone in eye. All of it lies in the D major of the music. */
const WORLDS = [[0, 'storm'], [END + 0.1, 'estuary'], [at('storm', -0.3), 'storm'], [at('eye', -0.3), 'estuary']];

// ==================================================================================================================
// THE MUSIC. Pieces of the raw takes: [take, from, to (seconds of the take), film second, options]
// options: db, ride: [[film second, dB], ...] on top of it, in, out (fades), tempo (rubberband, pitch kept), slow (played slower, pitch falls), hp, lp in Hz, pan
// film-tune is at 60 to the minute, a bar is 4 s and the first beat is at 0.02. film-trot runs in steps of 0.2678 s from 0.022.
// ==================================================================================================================
const BAR = 4, bar = (k) => 0.02 + BAR * k, STEP = 0.2678, step = (k) => 0.022 + STEP * k, ACT2 = at('glass') - 5 * BAR, LEAN = mark('lean', 'lean'), GO = at('door') - 21 * STEP, STRINGS = (at('eye') - at('coast')) / 20;
const PLAY = [
  ['film-gale-1', 2.4, 21.6, 0, { db: -5, in: 1.2, out: 0.012, slow: 2 ** (-2 / 12) }],                                                  // E of the take becomes D
  ['film-tune-1', 0, bar(5), ACT2 - 0.02, { db: -3, in: 0.004, out: 0.05 }], ['film-tune-1', bar(5) - 0.01, bar(7), at('glass') - 0.01, { db: -5.5, in: 0.01, out: 0.05 }], ['film-tune-1', bar(7) - 0.01, bar(9) - 0.04, at('float') - 0.01, { db: -3, in: 0.01, out: 0.5 }],
  ['film-tune-1', bar(7) - 0.01, bar(8) - 0.03, mark('fifteenth', 'cut2') - 0.01, { db: -5, in: 0.01, out: 0.8 }],                      // the question again, and nobody answers
  ...[[0, 0], [0.86, 0], [1.52, 0], [2.02, 0], [2.40, -1]].map(([t, db], i) => ['film-trot-1', step([1, 1, 2, 1, 2][i]) - 0.008, step([1, 1, 2, 1, 2][i] + 1) - 0.012, LEAN + t, { db, in: 0.004, out: 0.05 }]), // it starts by itself
  ['film-trot-1', step(43) - 0.008, step(43 + 21) + (at('coast') - at('door')) - 0.12, GO - 0.008, { db: -4, in: 0.004, out: 0.05 }], // it stops a tenth of a second short of coast, so that the strings come in alone
  ['film-tune-1', bar(16) - 0.02, bar(21) + 0.3, at('coast') - 0.02 * STRINGS, { db: 1.5, ride: [[at('canyon'), 0], [at('canyon', 4.4), -1.5], [at('storm'), 0], [at('storm', 2.3), 1], [at('storm', 2.58), 9], [at('storm', 4), 6.5], [at('eye', -0.03), 6.5], [at('eye'), 0]], in: 0.012, out: 0.42, tempo: 1 / (STRINGS / 1) }], // the biggest the music gets: it opens on coast and stands widest where the storm does, after the last word
  ['film-tune-1', bar(13) - 0.01, bar(13) + 1.98, at('eye') - 0.01, { db: -4, in: 0.01, out: 0.08 }], ['film-tune-1', bar(26) - 0.01, bar(27) - 0.02, at('eye', 2) - 0.01, { db: -3, in: 0.01, out: 0.08 }],
  ['film-tune-1', bar(27) - 0.01, 118, at('title') - 0.01, { db: -1.5, ride: [[mark('title', 'bell') - 0.12, 0], [mark('title', 'bell'), -6], [at('title', 2.4), -6], [at('title', 3.7), 0]], in: 0.01, out: 1.2 }], ['film-tune-1', bar(24) - 0.01, bar(25) - 0.05, at('title', 4) - 0.01, { db: -7, in: 0.01, out: 1.6 }],
];
/** Held chords: a moment of the strings, stretched until it stands still. [take, from, to, film from, film to, options: db, in, out, up (octaves), hp, lp, dip: [from, to, dB]] */
const HOLD = [
  ['film-tune-1', 96.6, 99.2, at('halcyon', -1.5), at('geese', 1), { lufs: -31, in: 3, out: 3.5, lp: 2400, dip: [mark('fifteenth', 'cut2') - 0.6, at('geese', -1), -6] }],
  ['film-tune-1', 96.6, 99.2, at('halcyon', 2), at('geese', 7.6), { lufs: -36, in: 4, out: 5, up: 1, hp: 500 }],
  ['film-tune-1', 96.6, 99.2, at('title', 2.6), T, { lufs: -30, in: 2, out: 3, lp: 3000 }],
];
/** Levels of the parts before they are added up, dB, and how far each gives way to a voice. */
const LEVEL = { music: 0, voices: 8.5, roll: 5, gale: 8, fx: 5 }, YIELD = { music: 8, gale: 8, roll: 6, fx: 11 };
/** The whole film. The title music that follows it is played about 8 LU lower: a film may stand above the game, but not so far that the player reaches for the volume. */
const LOUD = -22, PEAK = -1.8;

// ==================================================================================================================
const args = process.argv.slice(2), flag = (k) => args.includes('--' + k), opt = (k, d) => { const i = args.indexOf('--' + k); return i < 0 ? d : args[i + 1]; };
const WORK = 'shots/film/sound', OUT = 'shots/film/master/score.wav', DEV = opt('port', '5173'), ALL = ['voices', 'roll', 'gale', 'fx'], keep = opt('keep', '') === 'all' ? ALL : opt('keep', '').split(',').filter(Boolean);
mkdirSync(WORK, { recursive: true }); mkdirSync('shots/film/master', { recursive: true });
const dB = (x) => 10 ** (x / 20), clamp = (x, a, b) => Math.min(b, Math.max(a, x)), stem = (k) => `${WORK}/stem-${k}.f32`;
const ff = (a, input) => { const r = spawnSync('ffmpeg', ['-hide_banner', '-nostdin', '-v', 'error', ...a].filter((x) => !(input && x === '-nostdin')), { input, maxBuffer: 1 << 30 }); if (r.status) throw new Error('ffmpeg: ' + String(r.stderr).slice(0, 800)); return r; };
const split = (b) => { const x = new Float32Array(b.buffer, b.byteOffset, b.length >> 2), m = x.length >> 1, L = new Float32Array(m), R = new Float32Array(m); for (let i = 0; i < m; i++) { L[i] = x[2 * i]; R[i] = x[2 * i + 1]; } return [L, R]; };
const join = ([L, R]) => { const x = new Float32Array(L.length * 2); for (let i = 0; i < L.length; i++) { x[2 * i] = L[i]; x[2 * i + 1] = R[i]; } return Buffer.from(x.buffer); };

// ---- What the page renders ---------------------------------------------------------------------------------------
async function stems(names) {
  if (!names.length) return;
  const notes = EDIT.flatMap((s) => (voicesOf(s)?.notes ?? []).map((q) => { const p = PLACE[`${s.id} ${q.who}`] ?? {}; return { at: s.start + q.t, voice: SPEAKERS[q.who].voice, step: q.step, shape: q.shape, amp: q.amp, far: p.far ?? 0, pan: (p.pan ?? 0) + (q.who === 'geese' ? [-0.4, 0.1, 0.45, -0.1][q.bird ?? 0] : 0) }; })).sort((a, b) => a.at - b.at);
  const shots = [...CUES.map(([id, t, name, lufs, o]) => ({ at: at(id, t), name, lufs, room: 'kitchen', ...o })), ...clock.map(([t, l], i) => ({ at: t, name: `tick.${i & 1}`, lufs: l, pan: 0.35, wet: 0.3, room: 'kitchen', lp: 3200 }))];
  const beds = BEDS.map(([from, to, name, lufs, o]) => ({ from, to, name, lufs, ...o })), rolls = ROLLS.map((r) => ({ ...r, keys: r.keys.map(([t, v]) => [at(r.shot, t), v]), pan: Array.isArray(r.pan) ? r.pan.map(([t, v]) => [at(r.shot, t), v]) : r.pan }));
  const server = createServer((q, s) => { const b = []; q.on('data', (d) => b.push(d)); q.on('end', () => { s.writeHead(200, { 'Access-Control-Allow-Origin': '*' }); if (q.method === 'POST') writeFileSync(stem(q.url.slice(1)), Buffer.concat(b)); s.end(); }); }); server.requestTimeout = 0; await new Promise((r) => server.listen(0, 'localhost', r));
  const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--mute-audio'] });
  try {
    const page = await browser.newPage(); page.on('pageerror', (e) => console.log('page error: ' + e.message)); page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/favicon\.ico/.test(m.location().url)) console.log(`page ${m.type()}: ${m.text().slice(0, 600)} ${m.location().url}`); });
    await page.goto(`http://localhost:${DEV}/package.json`); // any small page of the dev server will do, as long as it really comes from there
    const job = { seconds: T, port: server.address().port, voices: { notes, worlds: WORLDS }, rolls, gale: GALE, shots, beds };
    console.log('rendered (ms)', JSON.stringify(await page.evaluate(`import('/tools/film/mix.js').then((m) => m.render(${JSON.stringify({ ...job, stems: names })}))`)));
  } finally { await browser.close(); server.close(); }
}

// ---- The music ---------------------------------------------------------------------------------------------------
const takes = new Map();
/** A stretch of a take as [L, R] at 48 kHz, through ffmpeg for tempo and pitch. */
function take(name, from, to, { tempo, slow, hp, lp } = {}) {
  const key = [name, from, to, tempo, slow, hp, lp].join(); if (takes.has(key)) return takes.get(key);
  const f = [`atrim=${from}:${to}`, 'asetpts=PTS-STARTPTS', ...(slow ? [`asetrate=${Math.round(SR * slow)}`, `aresample=${SR}`] : []), ...(tempo && Math.abs(tempo - 1) > 1e-4 ? [`rubberband=tempo=${tempo}:transients=mixed:pitchq=quality`] : []), ...(hp ? [`highpass=f=${hp}`] : []), ...(lp ? [`lowpass=f=${lp}`] : [])];
  const x = split(ff(['-i', `masters/${name}.mp3`, '-af', `aresample=${SR},${f.join(',')}`, '-ac', '2', '-ar', String(SR), '-f', 'f32le', '-']).stdout); takes.set(key, x); return x;
}
const fades = (i, m, a, b) => { const k = Math.min(1, i / Math.max(1, a), (m - 1 - i) / Math.max(1, b)); return Math.sin(Math.PI / 2 * Math.max(0, k)); };
function fft(re, im) { const m = re.length; for (let i = 1, j = 0; i < m; i++) { let b = m >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } } for (let len = 2; len <= m; len <<= 1) { const h = len >> 1, a = -2 * Math.PI / len; for (let k = 0; k < h; k++) { const c = Math.cos(a * k), s = Math.sin(a * k); for (let i = k; i < m; i += len) { const j = i + h, x = re[j] * c - im[j] * s, y = re[j] * s + im[j] * c; re[j] = re[i] - x; im[j] = im[i] - y; re[i] += x; im[i] += y; } } } }
/** Paul Nasca's way of making a moment last: big windows, magnitudes kept, phases thrown away. up: octaves higher. */
function hold(x, m, up = 0) {
  const W = 65536, H = W / 4, out = [new Float32Array(m + W), new Float32Array(m + W)], win = Float32Array.from({ length: W }, (_, i) => Math.pow(1 - Math.pow((i - W / 2) / (W / 2), 2), 1.25)); let seed = 4242; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, src = x[0].map((v, i) => (v + x[1][i]) / 2), k = 2 ** up;
  for (let p = 0; p < m + H; p += H) {
    const re = new Float32Array(W), im = new Float32Array(W), room = Math.max(0, src.length - W * k), i0 = room * Math.abs(((p / m) * 2.3) % 2 - 1); for (let j = 0; j < W; j++) { const q = i0 + j * k, a = q | 0; re[j] = ((src[a] ?? 0) + ((src[a + 1] ?? 0) - (src[a] ?? 0)) * (q - a)) * win[j]; } fft(re, im);
    const ph = Float32Array.from({ length: W / 2 + 1 }, () => rnd() * 2 * Math.PI), pd = Float32Array.from({ length: W / 2 + 1 }, () => (rnd() - 0.5) * 1.3);
    for (const c of [0, 1]) { const r = new Float32Array(W), q = new Float32Array(W); for (let b = 1; b < W / 2; b++) { const a = Math.hypot(re[b], im[b]), f = ph[b] + (c ? pd[b] : -pd[b]); r[b] = a * Math.cos(f); q[b] = -a * Math.sin(f); r[W - b] = r[b]; q[W - b] = -q[b]; } fft(r, q); for (let j = 0; j < W; j++) if (p + j < out[c].length) out[c][p + j] += r[j] * win[j]; }
  }
  return out.map((o) => o.slice(W / 2, W / 2 + m));
}
const { loudness, biquad } = await import('../../src/audio/dsp.js');
const curve = (K, t) => { let i = K.length - 1; while (i > 0 && K[i][0] > t) i--; const a = K[i], b = K[i + 1]; return b && t > a[0] ? a[1] + (b[1] - a[1]) * (t - a[0]) / (b[0] - a[0]) : a[1]; };
function music() {
  const M = [new Float32Array(N), new Float32Array(N)];
  for (const [name, a, b, when, o] of PLAY) {
    const x = take(name, a, b, o), m = x[0].length, i0 = Math.round(when * SR), g = dB(o.db ?? 0), fi = (o.in ?? 0.01) * SR, fo = (o.out ?? 0.05) * SR, end = Math.min(m, N - i0, name === 'film-gale-1' ? Math.round(END * SR) - i0 : 1e12);
    for (let i = Math.max(0, -i0); i < end; i++) { const k = g * fades(i, end, fi, fo) * (o.ride ? dB(curve(o.ride, (i0 + i) / SR)) : 1); M[0][i0 + i] += x[0][i] * k; M[1][i0 + i] += x[1][i] * k; }
  }
  for (const [name, a, b, from, to, o] of HOLD) {
    const m = Math.round((to - from) * SR), x = hold(take(name, a, b), m, o.up ?? 0); if (o.hp) x.forEach((c) => biquad(c, SR, 'hp', o.hp)); if (o.lp) x.forEach((c) => biquad(c, SR, 'lp', o.lp)); const g = dB(o.lufs - loudness(x, SR).mean), i0 = Math.round(from * SR);
    for (let i = 0; i < m && i0 + i < N; i++) { const t = from + i / SR; let k = g * fades(i, m, o.in * SR, o.out * SR); if (o.dip) { const u = clamp(Math.min(t - o.dip[0], o.dip[1] - t) / 0.8 + 0.5, 0, 1); k *= dB(o.dip[2] * u * u * (3 - 2 * u)); } M[0][i0 + i] += x[0][i] * k; M[1][i0 + i] += x[1][i] * k; }
  }
  return M;
}

// ---- The mix -----------------------------------------------------------------------------------------------------
/** 0..1: is somebody speaking? Opens a little early and closes slowly. */
function speaking([L, R]) { const H = 240, m = Math.ceil(N / H), e = new Float32Array(m), out = new Float32Array(m); for (let k = 0; k < m; k++) { let s = 0; for (let i = k * H; i < Math.min(N, (k + 1) * H); i++) s += L[i] ** 2 + R[i] ** 2; e[k] = clamp((10 * Math.log10(s / H / 2 + 1e-12) + 52) / 16, 0, 1); } let v = 0; for (let k = 0; k < m; k++) { let w = 0; for (let j = 0; j < 24; j++) w = Math.max(w, e[k + j] ?? 0); v += (w - v) * (w > v ? 0.07 : 0.008); out[k] = v; } return (i) => { const p = i / H, a = p | 0, f = p - a; return (out[a] ?? 0) * (1 - f) + (out[a + 1] ?? out[a] ?? 0) * f; }; }
const measure = (f) => { const s = String(spawnSync('ffmpeg', ['-hide_banner', '-nostdin', '-i', f, '-af', 'ebur128=peak=true:framelog=quiet', '-f', 'null', '-']).stderr), t = s.slice(s.lastIndexOf('Summary:')); return { I: +/I:\s+(-?[\d.]+) LUFS/.exec(t)[1], LRA: +/LRA:\s+(-?[\d.]+) LU/.exec(t)[1], TP: +/Peak:\s+(-?[\d.]+) dBFS/.exec(t)[1] }; };

await stems(ALL.filter((k) => !keep.includes(k) || !existsSync(stem(k))));
const S = Object.fromEntries(ALL.map((k) => [k, split(readFileSync(stem(k)))])); S.music = music();
for (const r of ROLLS) { const a = Math.round(at(r.shot, r.keys[0][0]) * SR), b = Math.round(at(r.shot, r.keys.at(-1)[0] + 0.3) * SR), g = dB(r.gain); for (const c of S.roll) for (let i = a; i < Math.min(b, N); i++) c[i] *= g; }
const lift = (t) => { const K = GALE.lift; let i = K.length - 1; while (i > 0 && K[i][0] > t) i--; const a = K[i], b = K[i + 1]; return b ? a[1] + (b[1] - a[1]) * (t - a[0]) / (b[0] - a[0]) : a[1]; }; for (let i = 0; i < Math.min(N, Math.round((END + 0.2) * SR)); i++) { const g = dB(lift(i / SR)); S.gale[0][i] *= g; S.gale[1][i] *= g; }
for (let i = 0; i < N; i++) { const [l, r] = [S.music[0][i], S.music[1][i]], m = (l + r) / 2, d = (l - r) / 2 * 0.75; S.music[0][i] = m + d; S.music[1][i] = m - d; } // a little narrower than it was recorded, so that it folds down well
{ const K = MUFFLE, amount = (t) => { let i = K.length - 1; while (i > 0 && K[i][0] > t) i--; const a = K[i], b = K[i + 1]; return b ? a[1] + (b[1] - a[1]) * (t - a[0]) / (b[0] - a[0]) : a[1]; }; for (const x of S.gale) { const y = biquad(biquad(Float32Array.from(x), SR, 'lp', 260), SR, 'lp', 260); for (let i = 0; i < END * SR; i++) { const k = amount(i / SR); if (k) x[i] += (y[i] * 1.5 - x[i]) * k; } } }
const talk = speaking(S.voices), mix = [new Float32Array(N), new Float32Array(N)], F = Math.round(0.006 * SR), cut = Math.round(END * SR), back = Math.round(at('tideline') * SR);
for (const [k, x] of Object.entries(S)) for (let i = 0; i < N; i++) {
  const dead = i > cut - F && i < back ? Math.max(0, (cut - i) / F) : 1; // everything stops with her, tails and all
  const g = dB(LEVEL[k] - (YIELD[k] ?? 0) * talk(i)) * dead; for (const c of [0, 1]) { x[c][i] *= g; mix[c][i] += x[c][i]; }
}
{ const side = mix[0].map((v, i) => (v - mix[1][i]) / 2), low = biquad(biquad(Float32Array.from(side), SR, 'lp', 130), SR, 'lp', 130); for (let i = 0; i < N; i++) { mix[0][i] -= low[i]; mix[1][i] += low[i]; } } // the bass is in the middle
for (const c of mix) { biquad(c, SR, 'hp', 32); for (let i = 0; i < 240; i++) { c[i] *= i / 240; c[N - 1 - i] *= i / 240; } }
const tmp = `${WORK}/mix.wav`, raw = ['-f', 'f32le', '-ar', String(SR), '-ac', '2', '-i', 'pipe:0'];
ff(['-y', ...raw, '-c:a', 'pcm_f32le', tmp], join(mix)); let gain = LOUD - measure(tmp).I, said;
for (let k = 0; k < 3; k++) { // the limiter works at four times the rate, so that it sees the peaks between the samples
  ff(['-y', '-i', tmp, '-af', `volume=${gain.toFixed(3)}dB,aresample=192000,alimiter=limit=${dB(PEAK).toFixed(4)}:attack=4:release=90:level=disabled,aresample=${SR},atrim=end_sample=${N},apad=whole_len=${N},afade=t=out:st=${T - 0.03}:d=0.03`, '-ar', String(SR), '-c:a', 'pcm_s24le', OUT]); said = measure(OUT); if (Math.abs(LOUD - said.I) < 0.15) break; gain += LOUD - said.I;
}
if (flag('stems')) for (const [k, x] of Object.entries(S)) ff(['-y', ...raw, '-af', `volume=${gain.toFixed(3)}dB`, '-c:a', 'pcm_s24le', `${WORK}/${k}.wav`], join(x));
console.log(`${OUT}: ${T.toFixed(3)} s, ${said.I} LUFS, range ${said.LRA} LU, true peak ${said.TP} dBTP, gain ${gain.toFixed(1)} dB`);
