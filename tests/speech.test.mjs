// Who says what in the story, and that everything said fits its picture.
import test from 'node:test';
import assert from 'node:assert/strict';
import { SCENES } from '../src/story/story.js';
import { SPEAKERS, CALLS, parts, perform, mouth, syllables } from '../src/story/speech.js';
import { SHAPE_NAMES, VOICES } from '../src/audio/recipes-voice.js';
import { VOICE_LEVEL } from '../src/audio/recipes-voice.js';

const shots = Object.entries(SCENES).flatMap(([id, s]) => s.shots.map((x, i) => ({ at: `${id} ${i}`, by: x.by ?? s.by ?? 'wind', ...x })));
const reading = (s) => (s ? 1.6 + s.split(/\s+/).length * 0.27 : 0);

test('every line has a speaker, every speaker a name and a voice', () => {
  for (const [k, s] of Object.entries(SPEAKERS)) { assert.ok(s.name, k); assert.ok(VOICE_LEVEL[s.voice] < 0, k); }
  for (const x of shots) { assert.ok(SPEAKERS[x.by], x.at); if (x.cue) { assert.ok(SPEAKERS[x.cue.who ?? 'tansy'] && CALLS[x.cue.call] && x.cue.text, x.at); } }
});

test('quoted words belong to Oda and nothing is lost', () => {
  for (const x of shots) { const p = parts(x.line, x.by); assert.equal(p.map((q) => q.text).join(''), x.line, x.at); for (const q of p) assert.equal(q.who, q.text.includes('"') ? 'oda' : x.by, x.at); }
  assert.deepEqual(parts('She said: "Is that you?"', 'narrator').map((p) => p.who), ['narrator', 'oda']);
});

test('the wind is not named before it says who it is', () => {
  const calm = shots.filter((x) => x.at.startsWith('calm')), told = calm.findIndex((x) => /left of the wind/.test(x.line));
  calm.forEach((x, i) => assert.equal(x.by, i < told ? 'narrator' : 'wind', x.at));
});

test('every line is heard, in time, without gabbling', () => {
  for (const x of shots) {
    const dur = Math.max(x.dur, reading(x.line)), p = perform(x, { dur }), n = p.notes; if (!x.line) { assert.equal(n.length, 0); continue; }
    assert.ok(n.length && p.end < dur, `${x.at} ends at ${p.end.toFixed(1)} of ${dur.toFixed(1)}`);
    for (const s of p.spans) assert.ok(n.some((q) => q.who === s.who && q.t >= s.from - 1e-6 && q.t <= s.to), `${x.at} ${s.who}`);
    n.forEach((q, i) => { assert.ok(SHAPE_NAMES.includes(q.shape) && q.step >= 0 && q.step <= 10 && q.amp > 0 && q.amp <= 1, x.at); if (i) assert.ok(q.t - n[i - 1].t > 0.09, x.at); });
    assert.ok(n.length / (p.end - 0.5) < 5, `${x.at} ${(n.length / p.end).toFixed(1)} notes a second`);
  }
});

test('birds call after the words, and only their own bills move', () => {
  for (const x of shots) { const p = perform(x, { dur: 9 }); if (!p.cue) { assert.ok(!p.notes.some((n) => n.who === 'tansy' || n.who === 'geese'), x.at); continue; }
    assert.ok(p.cue.from >= p.spans.at(-1).to, x.at); const bird = (w) => w === p.cue.who; let widest = 0;
    for (let t = 0; t < p.end + 1; t += 0.02) { const k = mouth(p.notes, t, bird).open; assert.ok(k >= 0 && k <= 1); if (t < p.cue.from - 0.02) assert.equal(k, 0, x.at); widest = Math.max(widest, k); }
    assert.ok(widest > 0.3, x.at); assert.equal(mouth(p.notes, p.end + 1, bird).open, 0); }
});

test('the same line always sounds the same; a question goes up', () => {
  assert.deepEqual(perform({ line: 'The wind.' }), perform({ line: 'The wind.' }));
  assert.equal(perform({ line: '"Is that you?"' }).notes.at(-1).shape, 'ask'); assert.equal(perform({ line: 'So I blew.' }).notes.at(-1).shape, 'end');
  assert.deepEqual(['kingfisher', 'gale', 'wind', 'Oda'].map(syllables), [3, 1, 1, 2]);
});

test('the voices are clean', () => {
  for (const [name, make] of Object.entries(VOICES)) { const { ch: [x], sr } = make(); let peak = 0; for (const v of x) { assert.ok(Number.isFinite(v), name); peak = Math.max(peak, Math.abs(v)); } assert.ok(peak > 0.01 && x.length / sr < 0.6 && Math.abs(x[0]) < 1e-4 && Math.abs(x.at(-1)) < peak * 1e-3, name); }
});
