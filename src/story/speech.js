// Turns a line of the story into something that can be sung: who says which part of it, and a short list of notes.
// Nobody here speaks English aloud. Every speaker has a voice (src/audio/recipes-voice.js) and the words are only read.
//
// The rule the player learns: a name over the words, with its mark moving, means somebody is saying them.
// [Brackets] mean a sound that is not words. Words with neither, like the card before a day, are written, not spoken.

/** name: over the caption. voice: which instrument. slow: how unhurried. from: the step of the scale a sentence comes home to. */
export const SPEAKERS = {
  narrator: { name: 'The narrator', voice: 'wind', slow: 1.12, from: 1 }, // the wind, before it has said so
  wind: { name: 'The wind', voice: 'wind', slow: 1.12, from: 1 },
  oda: { name: 'Oda', voice: 'oda', slow: 1.2, from: 1 },
  tansy: { name: 'Tansy', voice: 'bird' },
  geese: { name: 'The geese', voice: 'goose' },
};

/** What the birds can say: [seconds after the last note began, length, step of the scale, shape, strength]. */
export const CALLS = {
  call: [[0, .16, 5, 'arch', .9], [.24, .2, 4, 'fall', 1]],
  ask: [[0, .13, 4, 'flat', .8], [.2, .24, 6, 'ask', 1]],
  scold: [[0, .1, 6, 'fall', .9], [.15, .1, 5, 'fall', 1], [.15, .1, 6, 'fall', .9], [.24, .2, 4, 'end', 1]],
  soft: [[0, .2, 4, 'arch', .5], [.36, .26, 3, 'fall', .45]],
  sing: [[0, .16, 4, 'rise', .8], [.22, .14, 6, 'flat', .9], [.18, .16, 5, 'turn', .9], [.26, .14, 7, 'arch', 1], [.2, .3, 5, 'end', .9]],
  murmur: [[0, .2, 2, 'arch', .7], [.42, .16, 0, 'flat', .6], [.2, .2, 1, 'fall', .7], [.55, .2, 3, 'arch', .8], [.3, .24, 0, 'end', .6]],
  passing: [[0, .22, 3, 'arch', .7], [.3, .2, 1, 'fall', .6], [.5, .22, 4, 'arch', .8], [.26, .2, 2, 'fall', .6], [.6, .22, 3, 'arch', .5]],
};

// Words nobody leans on. Leaving them out is what makes it sound like speech and not like typing.
const SMALL = new Set('a an the and or but so of to in on at by for from with as it its is was be are were been has had have he she they them her him his that this there than then i me my we us you your not no do did does up out if would will can could which who'.split(' '));
const hash = (s) => { let h = 7; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

/** The parts of a line by speaker. What stands in double quotation marks is said by `quoted`, the rest by `by`. */
export function parts(line, by = 'wind', quoted = 'oda') {
  return (line ?? '').split(/("[^"]*")/).filter((s) => s.trim()).map((text) => ({ who: text.startsWith('"') ? quoted : by, text }));
}

export function syllables(word) {
  const w = word.toLowerCase().replace(/[^a-z]/g, '').replace(/([^aeiouy]l|[^aeiouy])e$/, (m, c) => (c.length > 1 ? m : c));
  return Math.max(1, (w.match(/[aeiouy]+/g) ?? []).length);
}

/** One speaker's words as notes, starting at 0. The same word always has the same turn in it, so names can be recognized. */
function say(text, who) {
  const { slow, from } = SPEAKERS[who], notes = []; let t = 0;
  for (const sentence of text.match(/[^.?!:]+[.?!:]*/g) ?? []) {
    const tokens = sentence.match(/[\p{L}\d'’-]+|,/gu) ?? [], all = tokens.filter((w) => w !== ','); if (!all.length) continue;
    const strong = all.filter((w) => !SMALL.has(w.toLowerCase())), last = all.at(-1), asks = /\?/.test(sentence);
    const keep = new Set(strong.length ? [...strong, last] : all); let done = 0;
    tokens.forEach((w, i) => {
      if (w === ',') { t += .16 * slow; return; }
      if (!keep.has(w)) { t += .035 * slow; return; }
      const end = i === tokens.length - 1, h = hash(w.toLowerCase()), n = Math.min(2, syllables(w)), sink = 4 * (1 - done++ / keep.size);
      for (let k = 0; k < n; k++) {
        const close = end && k === n - 1, step = clamp(Math.round(from + (close ? (asks ? 4 : 0) : sink + (h % 3) - 1 + (k ? (h & 8 ? 1 : -1) : 0))), 0, 8);
        const shape = close ? (asks ? 'ask' : 'end') : ['flat', 'arch', 'fall', 'rise', 'turn'][(h >>> 4) % (k ? 3 : 5)], d = (close ? .32 : k ? .13 : .17) * slow;
        notes.push({ who, t, d, step, shape, amp: k ? .75 : .8 + .2 * ((h >>> 7) % 3) / 2 }); t += d + .015;
      }
      t += .05 * slow;
    });
    t += .26 * slow;
  }
  return { notes, len: Math.max(0, t - .26 * slow) };
}

/**
 * The whole of a shot. dur: how long the picture stands; delay: when the first word may come.
 * → { notes: [{who, t, d, step, shape, amp, bird?}], spans: [{who, from, to}] one per part of the line, cue: {text, from, to} | null, end }
 */
export function perform({ line, by = 'wind', quoted = 'oda', cue = null }, { dur = 8, delay = .5 } = {}) {
  const said = parts(line, by, quoted).map((p) => ({ who: p.who, ...say(p.text, p.who) })), GAP = .3, call = cue && CALLS[cue.call ?? 'call'];
  const callLen = call ? call.reduce((a, c) => a + c[0], 0) + call.at(-1)[1] : 0, len = said.reduce((a, s) => a + s.len, 0) + GAP * Math.max(0, said.length - 1);
  // Hurry a little rather than hold up the picture, but never gabble.
  const room = dur - delay - .7 - (call ? callLen + .45 : 0), k = len ? clamp(room / len, .72, 1) : 1, notes = [], spans = []; let t = delay;
  for (const s of said) { for (const n of s.notes) notes.push({ ...n, t: t + n.t * k, d: n.d * Math.max(k, .85) }); spans.push({ who: s.who, from: t, to: t + s.len * k }); t += (s.len + GAP) * k; }
  if (said.length) t -= GAP * k;
  let heard = null;
  if (call) {
    let c = t + (said.length ? .45 : 0); heard = { text: cue.text, who: cue.who ?? 'tansy', from: c, to: c + callLen };
    call.forEach(([dt, d, step, shape, amp], i) => { c += dt; notes.push({ who: heard.who, t: c, d, step, shape, amp: amp * (cue.amp ?? 1), ...(cue.birds ? { bird: cue.birds[i % cue.birds.length] } : {}) }); });
    t = heard.to;
  }
  return { notes, spans, cue: heard, end: t };
}

/** How wide the bill is at time t, 0..1, for the speakers `who` accepts; and the note that is sounding. */
export function mouth(notes, t, who) {
  let open = 0, note = null;
  for (const n of notes) { if (n.t > t) break; const u = (t - n.t) / (n.d + .05); if (u >= 1 || !who(n.who)) continue; const k = Math.sin(Math.PI * Math.pow(u, .6)) * n.amp; if (k >= open) { open = k; note = n; } }
  return { open, note };
}
