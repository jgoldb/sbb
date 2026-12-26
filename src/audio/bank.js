// The bank: recipes in, AudioBuffers out. Baked on first use, or ahead of time in small slices so no frame hitches.
import { level } from './dsp.js';
import { FX } from './recipes-fx.js';
import { BIRDS } from './recipes-birds.js';
import { ROLL } from './recipes-roll.js';
import { AIR } from './recipes-air.js';
import { VOICES } from './recipes-voice.js';

/** name -> () => { sr, ch: [Float32Array, ...] } */
export const RECIPES = { ...FX, ...BIRDS, ...ROLL, ...AIR, ...VOICES };

export function createBank() {
  const cache = new Map(), queue = [], waiting = [];
  const timings = {};
  let timer = 0, dead = false;
  function get(name) {
    let b = cache.get(name);
    if (b) return b;
    const make = RECIPES[name];
    if (!make) throw new Error(`audio: no recipe "${name}"`);
    const t0 = performance.now(), { sr, ch } = make();
    level(ch, sr); // everything sits at REF loudness; callers ask for a level in LUFS
    b = new AudioBuffer({ length: ch[0].length, numberOfChannels: ch.length, sampleRate: sr });
    ch.forEach((c, i) => b.copyToChannel(c, i));
    cache.set(name, b); timings[name] = performance.now() - t0;
    return b;
  }
  function work() {
    timer = 0;
    const t0 = performance.now();
    // One item always, more only while we are within a few milliseconds.
    while (queue.length && !dead) { const n = queue.shift(); if (!cache.has(n)) { get(n); if (performance.now() - t0 > 5) break; } }
    if (queue.length && !dead) timer = setTimeout(work, 12);
    else while (waiting.length) waiting.pop()();
  }
  return {
    get, has: (n) => cache.has(n), timings,
    /** Ask for sounds to be ready soon. `urgent` jumps the queue. Resolves when the queue is empty. */
    queue(names, urgent) {
      if (dead) return Promise.resolve();
      const add = names.filter((n) => !cache.has(n) && !(queue.includes(n) && !urgent));
      if (urgent) queue.unshift(...add); else queue.push(...add);
      if (!timer && !dead) timer = setTimeout(work, 0);
      return new Promise((ok) => waiting.push(ok));
    },
    /** Forget sounds of a world we have left. */
    drop(test) { for (const n of [...cache.keys()]) if (test(n)) cache.delete(n); },
    bytes() { let s = 0; for (const b of cache.values()) s += b.length * b.numberOfChannels * 4; return s; },
    dispose() { dead = true; clearTimeout(timer); queue.length = 0; cache.clear(); while (waiting.length) waiting.pop()(); },
  };
}
