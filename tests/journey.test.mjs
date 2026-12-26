// The order of play, the words that go with it, saves from before the tracks grew, and the photographs of the practice list.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { STAGES, ORDER, ROOSTS, TRACK_OF, resolveId, stageById } from '../src/stages/index.js';
import { DAYS, TRACKS, SCENES, STORY_ORDER, ON_THE_WAY } from '../src/story/story.js';
import { between, listOf, migrate, moodOf, isRoost, isScene } from '../src/game/journey.js';
import { SHOTS } from '../src/game/director.js';
import { DEFAULTS } from '../src/game/save.js';
import { everything, fingerprint, taken } from '../tools/stills.mjs';

test('ten, twenty and thirty stages, a roost every five days except after the last', () => {
  assert.deepEqual(Object.values(STAGES).map((l) => l.length), [10, 20, 30]);
  for (const [t, l] of Object.entries(ROOSTS)) { assert.equal(l.length, STAGES[t].length / 5 - 1); for (const id of l) { const d = stageById(id); assert.ok(d?.bonus && !d.goals.length && d.time >= 20 && d.time <= 45, id); } }
  const ids = [...Object.values(ORDER), ...Object.values(ROOSTS)].flat(); assert.equal(new Set(ids).size, ids.length);
});

test('every day has its words, days run on without a gap', () => {
  let day = 15;
  for (const [t, l] of Object.entries(ORDER)) { assert.equal(TRACKS[t].days[0], day); for (const id of l) { const d = DAYS[id]; assert.equal(d.day, day++, id); assert.ok(d.name && d.line && (d.bell || id === 'halcyon'), id); } assert.equal(TRACKS[t].days[1], day - 1); }
  for (const l of Object.values(ROOSTS)) for (const id of l) assert.ok(DAYS[id].name && DAYS[id].line && DAYS[id].bell && DAYS[id].roost, id);
  for (const s of Object.values(SCENES)) for (const x of s.shots) assert.ok(SHOTS[x.kind], x.kind);
});

test('walking a track meets every day, roost and scene once, in order', () => {
  for (const [t, l] of Object.entries(ORDER)) {
    const met = []; for (let i = 0; i < l.length; i++) met.push(l[i], ...between(t, i, i + 1));
    assert.deepEqual(met.filter(isRoost), ROOSTS[t]); assert.deepEqual(met.filter(isScene).sort(), Object.keys(ON_THE_WAY[t]).sort());
    for (const [i, r] of ROOSTS[t].entries()) assert.equal(met[met.indexOf(r) - 1], l[i * 5 + 4]);
    for (const [s, after] of Object.entries(ON_THE_WAY[t])) assert.ok([after, ROOSTS[t].find((r) => DAYS[r].day === DAYS[after].day)].includes(met[met.indexOf(s) - 1]), s);
    assert.deepEqual(listOf(t), met.filter((id) => !isScene(id)));
    for (const s of STORY_ORDER[t]) assert.ok(SCENES[s]);
  }
});

test('a gale gate that flies over a boundary still comes down at the roost', () => {
  for (const t of Object.keys(ORDER)) STAGES[t].forEach((d, i) => { for (const g of d.goals) if (g.type === 'gale') { const to = i + 1 + (g.skip ?? 0); assert.ok(to < STAGES[t].length, `${d.id} skips past the end`); const ways = between(t, i, to).filter(isRoost).length; assert.equal(ways, Math.floor(to / 5) - Math.floor(i / 5), d.id); } });
});

test('the light only ever goes one way', () => { for (const t of Object.keys(ORDER)) { const m = ORDER[t].map(moodOf); m.forEach((x, i) => assert.ok(x >= 0 && x <= 1 && (!i || x > m[i - 1]))); } });

test('places and ids open stages; nonsense does not', () => { assert.equal(resolveId('b01'), 'slipway'); assert.equal(resolveId('e30'), 'halcyon'); assert.equal(resolveId('ferry'), 'ferry'); assert.equal(resolveId('reed-bed'), 'reed-bed'); for (const q of [null, '', 'b00', 'b11', 'x01', 'toString', '__proto__', 'constructor']) assert.equal(resolveId(q), null, String(q)); });

const save = (more) => ({ ...structuredClone(DEFAULTS), version: 1, ...more });
test('a run from before the tracks grew goes on from the same day', () => {
  const s = migrate(save({ run: { track: 'expert', index: 4, lives: 2, score: 9, feathers: 60, time: 1 }, cleared: { b01: true, e05: true }, best: { b01: { time: 3 } }, tracks: { beginner: { score: 5, done: true, feathers: 1, time: 9 } } }));
  assert.equal(STAGES.expert[s.run.index].id, 'needle'); assert.equal(s.run.lives, 2); assert.deepEqual(s.run.todo, []);
  assert.deepEqual(s.cleared, { slipway: true, needle: true }); assert.deepEqual(s.best, {}); assert.equal(s.tracks.beginner.done, true); assert.equal(s.version, 2);
});
test('damaged saves are mended or dropped', () => {
  for (const run of [{ track: 'nowhere', index: 0 }, { track: 'beginner', index: 77 }, { track: 'beginner', index: 'x' }, {}, { track: 'constructor', index: 0 }]) { assert.equal(migrate(save({ run: { ...run } })).run, null); assert.equal(migrate(save({ version: 2, run: { ...run } })).run, null); }
  const r = migrate(save({ version: 2, run: { track: 'beginner', index: 5, todo: ['reed-bed', 'calmLamp', 'zz', 3, null], lives: -1, score: 'a', times: 4 }, best: { ferry: 3, slipway: { time: 2 } }, tracks: { beginner: 7 }, cleared: { ferry: true, zz: true } }));
  assert.deepEqual(r.run, { track: 'beginner', index: 5, todo: ['reed-bed', 'calmLamp'], lives: 1, score: 0, feathers: 0, time: 0, times: {}, carried: [] }); assert.deepEqual(r.best, { slipway: { time: 2 } }); assert.deepEqual(r.tracks, {}); assert.deepEqual(r.cleared, { ferry: true });
});

test('every photograph of the practice list shows the stage as it is now (node tools/stills.mjs)', () => {
  const book = taken(), old = everything().filter((id) => book[id] !== fingerprint(id) || !existsSync(new URL(`../src/stills/${id}.webp`, import.meta.url)));
  assert.deepEqual(old, []);
});
