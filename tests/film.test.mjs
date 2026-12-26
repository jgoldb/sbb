// The words under the opening film: there in time, long enough to be read, gone at the cut.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { EDIT, SECONDS, voicesOf } from '../src/story/film.js';
import { CAPTIONS, FILM, captionAt } from '../src/ui/film.js';
import { readingTime } from '../src/ui/dom.js';

test('every line of the film is shown while it is said', () => {
  for (const s of EDIT) { const p = voicesOf(s); if (!s.say?.line) continue;
    for (const v of p.spans) { const c = captionAt(s.start + (v.from + v.to) / 2); assert.equal(c.line, s.say.line, s.id); assert.equal(c.who, v.who, s.id); }
    if (p.cue) assert.equal(captionAt(s.start + p.cue.from + 0.05).cue, `${p.cue.text}`, s.id); }
});

test('a line can be read, and is never in the way of the next', () => {
  CAPTIONS.forEach((c, i) => {
    const next = CAPTIONS[i + 1], shot = EDIT.find((s) => s.start === c.start), after = EDIT[EDIT.indexOf(shot) + 1], cut = c.start + shot.dur;
    assert.ok(c.off > c.on && c.off <= (next?.on ?? SECONDS), c.line);
    if (c.line) assert.ok(c.off - c.on > readingTime(c.line) / 1000 * 0.93, `${c.line}: ${(c.off - c.on).toFixed(1)} s`);
    if ((after?.say?.from ?? 9) < 1) assert.ok(c.off <= cut + 1e-6, `${c.line} hangs over the cut`);
  });
});

test('between lines nothing is left standing, at any time of the film', () => {
  for (let t = -1; t < SECONDS + 1; t += 0.05) { const c = captionAt(t); assert.ok(c.level >= 0 && c.level <= 1 && c.cueLevel >= 0 && c.cueLevel <= 1); if (!CAPTIONS.some((x) => t >= x.on && t < x.off)) assert.ok(!c.line && !c.cue && !c.who); }
});

test('the wind is called the narrator throughout, and only Oda is quoted', () => { for (const c of CAPTIONS) for (const s of c.spans) assert.ok(['narrator', 'oda'].includes(s.who), c.line); });

const standIn = Object.values(FILM).some((f) => !existsSync(`public/${f}`) || readFileSync(`public/${f}`).includes('STAND-IN'));
test('the film in public/film is the real one', { todo: standIn && 'still the stand-in' }, () => assert.ok(!standIn, 'public/film holds the stand-in: run tools/film/cut.mjs before anybody ships this'));
