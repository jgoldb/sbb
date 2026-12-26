// What comes after what. Pure: no picture and no page, so the tests can walk every track from end to end.
import { STAGES, TRACK_OF, ORDER, ROOSTS, ROOST_EVERY, OLD_IDS } from '../stages/index.js';
import { ON_THE_WAY, SCENES } from '../story/story.js';

/**
 * What lies between the day just finished (its place in the track, from 0) and the day at `to`: roosts and scenes, in order.
 * A gale gate that flies over some days still comes down at the roosts on the way. At the end of a track there is nothing more.
 */
export function between(track, from, to) {
  const out = [], list = STAGES[track];
  for (let n = from + 1; n <= to && n < list.length; n++) { // n days are behind us
    const roost = n % ROOST_EVERY === 0 && ROOSTS[track][n / ROOST_EVERY - 1];
    if (roost && TRACK_OF[roost]) out.push(roost);
    for (const [scene, day] of Object.entries(ON_THE_WAY[track])) if (day === list[n - 1].id) out.push(scene);
  }
  return out;
}
export const isScene = (id) => id in SCENES;
export const isRoost = (id) => !!TRACK_OF[id]?.roost;

/** How far on the light is, 0..1. The first coast stages start after the darkest part of dawn: people are still learning to read the course. */
export function moodOf(id) {
  const { track, index } = TRACK_OF[id], k = index / (ORDER[track].length - 1);
  return { beginner: 0.22 + 0.78 * k, advanced: 0.74 * k, expert: k }[track];
}

/** The practice list of a track, roosts where they fall. */
export const listOf = (track) => STAGES[track].flatMap((s, i) => [s.id, ...between(track, i, i + 1).filter(isRoost)]);

const NEW = (id) => OLD_IDS[id] ?? id, isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v), num = (v, or) => (Number.isFinite(v) ? v : or);
/**
 * Brings a save up to date and drops what makes no sense. Until version 2 a stage was known by its place ("b04"), a run by a number
 * into tracks of 8, 10 and 12 days. Those stages are all still there, only further apart: a run carries on from the day it had reached.
 * Best times of that version are not carried over: the courses have been rebuilt since. That a bell was rung once is kept.
 */
export function migrate(s) {
  const old = s.version !== 2;
  s.cleared = Object.fromEntries(Object.entries(s.cleared).map(([k, v]) => [NEW(k), !!v]).filter(([k, v]) => v && TRACK_OF[k]));
  s.best = old ? {} : Object.fromEntries(Object.entries(s.best).filter(([k, v]) => TRACK_OF[k] && isObject(v)));
  if (old) for (const t of Object.values(s.tracks)) if (isObject(t)) { t.score = 0; t.time = null; } // set on a shorter track
  s.tracks = Object.fromEntries(Object.entries(s.tracks).filter(([k, v]) => STAGES[k] && isObject(v)));
  const r = s.run;
  if (r) {
    if (old && Number.isInteger(r.index)) { const id = OLD_IDS[`${String(r.track)[0]}${String(r.index + 1).padStart(2, '0')}`]; r.index = id && TRACK_OF[id]?.track === r.track ? TRACK_OF[id].index : -1; r.times = {}; }
    if (!STAGES[r.track]?.[r.index]) s.run = null;
    else {
      for (const [k, v] of Object.entries({ lives: 3, score: 0, feathers: 0, time: 0 })) r[k] = num(r[k], v);
      r.lives = Math.max(1, r.lives); r.times = isObject(r.times) ? r.times : {}; r.carried = Array.isArray(r.carried) ? r.carried.filter((id) => TRACK_OF[id]) : [];
      if (r.ended && r.index !== STAGES[r.track].length - 1) delete r.ended;
      r.todo = Array.isArray(r.todo) ? r.todo.filter((id) => (isScene(id) || isRoost(id))) : [];
    }
  }
  s.version = 2;
  return s;
}
