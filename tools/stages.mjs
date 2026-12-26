// Finds stages for the tools straight from their files, so that one broken or half-written stage does not stop work on another.
// Names: an id ("ferry"), a place ("b04" = fourth of the beginner track), a track ("advanced"), "roosts", "all", or a file.
// "ferry:gale" is the same stage played for its gale gate: only that gate counts (ringing the bell is a miss), along def.galeRoute.
import { existsSync } from 'node:fs';
import { resolve, basename } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { ORDER, ROOSTS, ROOST_EVERY } from '../src/stages/order.js';
const DIR = fileURLToPath(new URL('../src/stages/', import.meta.url)), cache = new Map(), roosts = Object.values(ROOSTS).flat();
const fileOf = (id) => [...Object.keys(ORDER), 'roost'].map((d) => `${DIR}${d}/${id}.js`).find(existsSync);

export function expand(args) {
  const out = [];
  for (const q of args.length ? args : ['all']) {
    const [name, way] = q.split(':'), m = /^([bae])(\d+)$/.exec(name), put = (id) => out.push(way ? `${id}:${way}` : id);
    if (name === 'all') out.push(...Object.values(ORDER).flat(), ...roosts);
    else if (ORDER[name]) ORDER[name].forEach(put);
    else if (name === 'roosts') roosts.forEach(put);
    else if (m) put(ORDER[{ b: 'beginner', a: 'advanced', e: 'expert' }[m[1]]][m[2] - 1]);
    else put(name.endsWith('.js') ? basename(name, '.js') : name);
  }
  const have = out.filter((q) => { const ok = fileOf(q.split(':')[0]); if (!ok) console.log(`(no file yet: ${q})`); return ok; });
  return [...new Set(have)];
}
export async function load(q) {
  if (cache.has(q)) return cache.get(q);
  const [id, way] = q.split(':');
  const own = (await import(pathToFileURL(resolve(fileOf(id))).href)).default, def = { time: 60, ...own };
  if (way === 'gale') {
    const goals = def.goals.filter((g) => g.type === 'gale');
    if (!goals.length || !def.galeRoute) throw new Error(`${id}: ${goals.length ? 'has a gale gate but no galeRoute' : 'has no gale gate'}`);
    Object.assign(def, { wants: 'gale', route: def.galeRoute }); // the bell stays: its frame is solid
  }
  cache.set(q, def); return def;
}
export const loaded = (q) => cache.get(q);
export const isRoost = (id) => roosts.includes(id);
/** Where a stage stands: { track, index, count } (a roost: { track, index of the stage before it, roost }). */
export function placeOf(q) {
  const id = q.split(':')[0];
  for (const [track, l] of Object.entries(ORDER)) if (l.includes(id)) return { track, index: l.indexOf(id), count: l.length };
  for (const [track, l] of Object.entries(ROOSTS)) if (l.includes(id)) return { track, index: (l.indexOf(id) + 1) * ROOST_EVERY - 1, roost: true };
  return null;
}
/** Bells rung by the practised simulated player, in percent, that a stage should land within: [least, most]. */
export function target(q) {
  const p = placeOf(q); if (!p || p.roost) return null;
  const [a, b] = { beginner: [90, 58], advanced: [78, 36], expert: [55, 18] }[p.track], m = a + (b - a) * (p.index / (p.count - 1));
  return [Math.round(Math.max(8, m - 11)), Math.round(Math.min(100, m + 11))];
}
