// The opening film on paper: every shot, how long it stands, what is said over it. Plain data, read by the tools that shoot and
// score it (tools/film) and by the player that puts the captions under it (src/ui/film.js), so sound, picture and words cannot drift apart.
//
// It comes before everything else, so it must not give away what the tracks tell later: that the narrator is the wind, why the wind
// stopped, and who was in the boat. Two things are shown and never remarked on: a light on the water that goes out, and the second coat.
//
// say: { line, by, cue } as in story.js (words in double quotation marks are Oda's), from: when the first word may come.
// The bird has no name before Oda gives her one in float, so the captions do not use it before then either.
// marks: { what: second of the shot }: the picture does it then, and the sound lands on it.
import { perform } from './speech.js';

export const FPS = 30, W = 1920, H = 804; // 2.39 : 1
export const EDIT = [
  // I. The last gale. The only wind in the film.
  { id: 'gale', dur: 8.5, in: 1.6, marks: { boatOut: 6.7 }, say: { from: 2, by: 'narrator', line: 'The last gale of the year came in on a Tuesday night.' } },
  { id: 'tear', dur: 7, marks: { rip: 0.7 }, say: { from: 0.7, by: 'narrator', line: 'It took the pier, and the chapel roof. There were other things. I will come to those.' } },
  { id: 'thrown', dur: 6, marks: { flash: 1.2, hit: 3.5, black: 5.3 }, say: { from: 0.3, by: 'narrator', line: 'It took a kingfisher by one wing.', cue: { text: 'The kingfisher calls', call: 'call' } } },
  // II. Oda.
  { id: 'tideline', dur: 9, in: 1.4, say: { from: 1.4, by: 'narrator', line: 'Oda Marrin keeps the light at Sallow Point. In the morning she walks the tideline, and mends what she finds.' } },
  { id: 'found', dur: 6.5, say: { from: 0.8, by: 'oda', line: '"Well. You have looked better."', cue: { text: 'The kingfisher scolds', call: 'scold' } } },
  { id: 'splint', dur: 6.5, say: { from: 0.5, by: 'narrator', line: 'A match for a splint, and sail thread. "Keep still."', cue: { text: 'The kingfisher scolds', call: 'scold' } } },
  { id: 'glass', dur: 8, marks: { breath: 2.4 }, say: { from: 1, by: 'narrator', line: 'The bird would not keep still. So Oda blew her a room.' } },
  { id: 'float', dur: 8, marks: { hatch: 1.2 }, say: { from: 1.6, by: 'narrator', line: 'She called her Tansy. "Fourteen days. Then we will see."', cue: { text: 'Tansy calls, softly', call: 'soft' } } },
  // III. The calm.
  { id: 'halcyon', dur: 7.5, say: { from: 0.8, by: 'narrator', line: 'The wind lies down every December, for fourteen days. Then it gets up again.' } },
  { id: 'fifteenth', dur: 8, marks: { cut2: 3, cut3: 5.8 }, say: { from: 1.2, by: 'narrator', line: 'On the fifteenth day it did not.' } },
  { id: 'geese', dur: 8, marks: { walk: 4.6 }, say: { from: 0.7, by: 'narrator', line: 'The geese waited for it a while. Then they walked.', cue: { text: 'The geese murmur', who: 'geese', call: 'murmur', birds: [0, 1, 3, 0, 2] } } },
  // IV. The floor leans.
  { id: 'lean', dur: 10, marks: { lean: 1.6, roll: 4.4, gone: 9.2 }, say: { from: 2, by: 'narrator', line: 'That same morning, very slightly, the floor of the lighthouse leaned.', cue: { text: 'Tansy calls', call: 'ask' } } },
  { id: 'door', dur: 6, marks: { step: 1.1 }, say: { from: 2.2, by: 'oda', line: '"Tansy?"', cue: { text: 'Tansy calls', call: 'call' } } },
  // V. The way.
  { id: 'coast', dur: 7, say: { from: 0.8, by: 'narrator', line: 'There is a bell in every harbor from here to the storm. The wind used to ring them.' } },
  { id: 'canyon', dur: 6, say: { from: 0.6, by: 'narrator', line: 'Somebody else will have to, now.' } },
  { id: 'storm', dur: 6.5, say: { from: 0.8, by: 'narrator', line: 'It is a long way, for a bird in a ball.' } },
  { id: 'eye', dur: 6, say: { from: 1.2, by: 'narrator', line: 'She did not ask how far.', cue: { text: 'Tansy calls', call: 'call' } } },
  { id: 'title', dur: 10.5, out: 1.6, marks: { bell: 0.8, word: 2.2, wordOut: 8.8 }, say: { from: 6.4, cue: { text: 'Tansy sings', call: 'sing' } } },
];
/** Seconds of the studio's own intro (the hammered steel, as before Wingborne) that stand in front of the first shot in the finished file.
 * All other times here count from the first shot: a second t of the film is second LEAD + t of the file. */
export const LEAD = 10;
{ let f = 0; for (const s of EDIT) { s.start = f / FPS; s.frames = Math.round(s.dur * FPS); f += s.frames; } }
export const FRAMES = EDIT.reduce((n, s) => n + s.frames, 0), SECONDS = FRAMES / FPS;
export const shotOf = (id) => EDIT.find((s) => s.id === id);

/** What is said in a shot, note by note, in seconds of that shot. The same function gives the player, the picture and the sound their timing. */
export function voicesOf(s) {
  if (!s.say) return null; const { from, ...said } = s.say;
  return perform({ line: '', ...said }, { dur: s.dur, delay: from });
}
