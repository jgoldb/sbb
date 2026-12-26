// Ears by numbers: renders the real engine through an OfflineAudioContext and measures what comes out of the master.
import { createBank, RECIPES } from '../src/audio/bank.js';
import { createEngine } from '../src/audio/engine.js';
import { createScore } from '../src/audio/score.js';
import { loudness, biquad } from '../src/audio/dsp.js';
import { perform, SPEAKERS } from '../src/story/speech.js';

export const RATE = 48000;
export const score_ = createScore(); await Promise.all(score_.names.map(score_.load)); score_.hold = () => Promise.resolve(); // offline time does not wait for a download
export const bank = createBank(); for (const n of Object.keys(RECIPES)) if (!n.startsWith('roll.')) bank.get(n);
const db = (x) => 20 * Math.log10(Math.max(1e-9, x)), r1 = (x) => Math.round(x * 10) / 10;

/** Render `sec` seconds. setup(engine) runs at 0, step(t, dt, engine) runs 60 times a second. */
export async function render(sec, setup, step, seed = 7) {
  // Chrome's compressor opens from silence over the first tenth of a second, so let it settle before the sound.
  const LEAD = .5; sec += LEAD; let fired = false;
  const ctx = new OfflineAudioContext(2, Math.round(sec * RATE), RATE), eng = createEngine(ctx, bank, score_, { seed }), log = { maxVoices: 0, maxNodes: 0, cpu: 0 };
  let lastT = 0, tickAt = 0;
  const frame = () => {
    const t = ctx.currentTime, t0 = performance.now(); if (t >= LEAD - .02) { if (!fired) { fired = true; setup?.(eng); } step?.(t - LEAD, t - lastT, eng); } if (t >= tickAt) { eng.tick(); tickAt = t + .05; } log.cpu += performance.now() - t0; lastT = t;
    const s = eng.stats(); log.maxVoices = Math.max(log.maxVoices, s.voices); log.maxNodes = Math.max(log.maxNodes, s.voiceNodes);
    const next = t + 1 / 60; if (next < sec - .01) ctx.suspend(next).then(() => { frame(); ctx.resume(); });
  };
  frame();
  const out = await ctx.startRendering(); await new Promise((r) => setTimeout(r, 60));
  log.made = eng.stats().made; log.left = eng.stats().voices; eng.dispose(); log.afterDispose = eng.stats().voices;
  const cut = Math.round((LEAD - .03) * RATE); return { ch: [out.getChannelData(0).slice(cut), out.getChannelData(1).slice(cut)], log, eng };
}

export function fft(re, im) {
  const n = re.length; for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
  for (let len = 2; len <= n; len <<= 1) { const a = -2 * Math.PI / len, h = len >> 1; for (let k = 0; k < h; k++) { const c = Math.cos(a * k), s = Math.sin(a * k); for (let i = k; i < n; i += len) { const j = i + h, x = re[j] * c - im[j] * s, y = re[j] * s + im[j] * c; re[j] = re[i] - x; im[j] = im[i] - y; re[i] += x; im[i] += y; } } }
}
const N = 2048, WIN = Float32Array.from({ length: N }, (_, i) => .5 - .5 * Math.cos(2 * Math.PI * i / N));
export function spectra(x, hop = 1024) { const rows = []; for (let i = 0; i + N <= x.length; i += hop) { const re = new Float32Array(N), im = new Float32Array(N); for (let j = 0; j < N; j++) re[j] = x[i + j] * WIN[j]; fft(re, im); const p = new Float32Array(N / 2); for (let j = 0; j < N / 2; j++) p[j] = (re[j] ** 2 + im[j] ** 2) / (N * N / 16); rows.push(p); } return rows; }

export function measure(ch, sr = RATE, all = false) {
  const n = ch[0].length; const at = []; let peak = 0, nan = 0, sum = 0, jump = 0, clicks = 0, clickAt = -1;
  for (const c of ch) {
    let p1 = 0, p2 = 0, e = 1e-9, last = 0;
    for (let i = 0; i < n; i++) {
      const v = c[i]; if (!Number.isFinite(v)) { nan++; continue; } peak = Math.max(peak, Math.abs(v)); sum += v; jump = Math.max(jump, Math.abs(v - p1));
      // A click is one corner in an otherwise smooth curve: a third-difference spike far above its neighbourhood, gone at once.
      const d = Math.abs(v - 2 * p1 + p2); if (d > .012 && d > 14 * e && i - last > 2000) { clicks++; at.push(+(i / sr).toFixed(3)); if (clickAt < 0) clickAt = i / sr; last = i; } e += (d - e) * .02; p2 = p1; p1 = v;
    }
  }
  const L = loudness(ch, sr); let a = 0, b = 0;
  for (const p of spectra(ch[0])) for (let i = 1; i < p.length; i++) { a += p[i] * i; b += p[i]; }
  // Ring: when the 50 ms energy has fallen 20 dB and 40 dB below its top.
  const w = Math.round(sr * .05), E = []; for (let i = 0; i + w <= n; i += w) { let s = 0; for (let j = 0; j < w; j++) s += ch[0][i + j] ** 2; E.push(s); } const top = E.indexOf(Math.max(...E));
  const fall = (q) => { let i = E.length - 1; while (i > top && E[i] < E[top] * q) i--; return r1((i - top) * .05); };
  return { peak: r1(db(peak)), max: r1(L.max), mean: r1(L.mean), centroid: Math.round(a / (b || 1) * sr / N), t20: fall(1e-2), t40: fall(1e-4), dc: +(sum / n / ch.length).toExponential(1), first: +Math.abs(ch[0][0]).toExponential(1), last: +db(Math.max(Math.abs(ch[0][n - 1]), Math.abs(ch[1]?.[n - 1] ?? 0))).toFixed(0), jump: +jump.toFixed(3), clicks, clickAt: +clickAt.toFixed(3), nan, ...(all ? { at } : {}) };
}

/** A line of the story sung by the real engine. The notes that are due are handed over frame by frame, as the game does it. */
const spoken = (shot) => { let p, i; return (t, dt, e) => { if (t < dt * 1.5 || !p) { p = perform(shot, { dur: 9, delay: .1 }); i = 0; } for (; i < p.notes.length && p.notes[i].t <= t; i++) { const n = p.notes[i]; e.say({ ...n, voice: SPEAKERS[n.who].voice }); } }; };

// Every sound, as the player hears it (through the whole mixer). [name, seconds, fire, wanted LUFS (loudest 0.4 s), centroid range]
const ride = (mat, speed) => (t, dt, e) => e.update(dt, { speed: speed * Math.min(1, t / .3), grounded: t < 2.6, mat, pull: 0, wake: 0 });
export const CASES = [
  ...['limestone', 'slate', 'timber', 'iron', 'brass', 'rope', 'sandstone', 'terracotta', 'copper', 'sand', 'basalt', 'ice', 'steel', 'marble', 'glass'].map((m) => [`roll ${m} 8`, 3.2, null, ride(m, 8), [-32, -25], [m === 'rope' ? 120 : 200, 2300]]),
  ...[1, 3, 14, 21].map((v) => [`roll limestone ${v}`, 3.2, null, ride('limestone', v), v < 2 ? [-52, -38] : v < 5 ? [-40, -30] : [-28, -21], [200, 2300]]),
  ...[1.2, 4, 9, 18].map((v) => [`impact limestone ${v}`, 1.2, (e) => e.event({ type: 'impact', speed: v, mat: 'limestone' }), null, v < 2 ? [-44, -36] : v < 5 ? [-34, -26] : [-28, -15], [100, 1900]]),
  ...['timber', 'iron', 'brass', 'ice', 'sand', 'rope'].map((m) => [`impact ${m} 9`, 1.6, (e) => e.event({ type: 'impact', speed: 9, mat: m }), null, [-28, -19], [80, 2000]]),
  ['bumper', 1.2, (e) => e.event({ type: 'bumper', speed: 9 }), null, [-27, -18], [70, 900]],
  ['hammer', 1.8, (e) => e.event('hammer'), null, [-28, -18], [60, 700]],
  ...['estuary', 'canyon', 'storm'].map((w) => [`bell ${w}`, 9, (e) => { e.setWorld(w); e.event({ type: 'goal' }); }, null, [-21, -13], [300, 2600]]),
  ['bell great', 16, (e) => { e.setWorld('estuary'); e.event({ type: 'goal', great: true }); }, null, [-17, -10], [120, 1200]],
  ['bell gale', 9, (e) => e.event({ type: 'goal', gale: true }), null, [-21, -12], [250, 2600]],
  ...['go', 'goal', 'fall'].flatMap((w) => ['kingfisher', 'robin', 'goldfinch'].map((s) => [`bird ${s} ${w}`, 1.8, (e) => { e.setSpecies(s); if (w === 'go') e.event('bird'); else e.voices.play(`bird.${s}.${w}`, e.birdBus, { lufs: -32 }); }, null, [-38, -28], [2200, 7600]])),
  ['feather', 1.6, (e) => e.event({ type: 'feather', worth: 1 }), null, [-36, -28], [400, 4500]],
  ['feather bunch', 2, (e) => e.event({ type: 'feather', worth: 10 }), null, [-30, -22], [400, 4500]],
  ['button', 1.2, (e) => e.event('button'), null, [-30, -22], [80, 1500]],
  ['crumble', 2.2, (e) => e.event('crumble'), null, [-31, -23], [100, 1800]],
  ['creak', 1.8, (e) => e.event('creak'), null, [-38, -28], [150, 1500]],
  ['tick 9', .6, (e) => e.event({ type: 'tick', left: 9 }), null, [-36, -26], [400, 2600]],
  ['tick 1', .6, (e) => e.event({ type: 'tick', left: 1 }), null, [-33, -23], [400, 2600]],
  ['fall', 2.6, (e) => e.event('fall'), null, [-30, -21], [300, 2600]],
  ['timeout', 5, (e) => e.event('timeout'), null, [-32, -20], [100, 2000]],
  ['shatter', 5, (e) => e.event('shatter'), null, [-20, -11], [300, 5000]],
  ...['move', 'ok', 'back', 'no', 'page'].map((u) => [`ui ${u}`, .6, (e) => e.ui(u), null, [-42, -30], [120, 4000]]),
  ...['estuary', 'canyon', 'storm'].map((w) => [`place ${w}`, 14, (e) => e.setWorld(w), null, w === 'storm' ? [-41, -30] : [-54, -36], [50, 5500]]),
  ['wind pull 1', 6, null, (t, dt, e) => e.update(dt, { speed: 0, grounded: true, pull: 1, wake: 0 }), [-46, -36], [150, 1100]],
  ['wind wake 1', 8, null, (t, dt, e) => e.update(dt, { speed: 0, grounded: true, pull: 0, wake: 1 }), [-28, -18], [150, 1500]],
  ['wind speed 20 (air)', 4, null, (t, dt, e) => e.update(dt, { speed: 20, grounded: false, pull: 0, wake: 0 }), [-36, -26], [250, 2200]],
  ...['estuary', 'canyon', 'storm'].flatMap((w) => [['wind', 'The storm is where I left it.', [-32, -24], [450, 1800]], ['oda', '"Go and fetch it, then, Tansy."', [-32, -24], [250, 1100]]].map(([who, line, lufs, cen]) => [`say ${who} ${w}`, 5, (e) => e.setWorld(w), spoken({ line }), lufs, cen])),
  ...['kingfisher', 'robin', 'goldfinch'].map((s) => [`say ${s}`, 3, (e) => e.setSpecies(s), spoken({ line: '', cue: { call: 'sing' } }), [-38, -27], [1100, 3400]]),
  ['say geese', 4, (e) => e.setWorld('storm'), spoken({ line: '', cue: { who: 'geese', call: 'murmur' } }), [-38, -27], [300, 1500]],
  ...['clear', 'fail', 'gameover', 'trackclear'].map((c) => [`music ${c}`, c === 'trackclear' ? 24 : 10, (e) => e.music(c), null, [-34, -19], [120, 1300]]),
];

export async function runCases(filter = '') {
  const rows = [];
  for (const [name, sec, fire, step, lufs, cen] of CASES) {
    if (!name.includes(filter)) continue;
    if (name.startsWith('roll')) for (let b = 0; b < 4; b++) bank.get(`roll.${name.split(' ')[1]}.${b}`);
    const { ch, log } = await render(sec, fire, step), m = measure(ch), bad = [];
    if (m.max < lufs[0] || m.max > lufs[1]) bad.push(`loudness wants ${lufs}`); if (m.centroid < cen[0] || m.centroid > cen[1]) bad.push(`centroid wants ${cen}`);
    if (m.peak > -.2) bad.push('PEAK'); if (m.nan) bad.push('NaN'); if (Math.abs(m.dc) > 1e-3) bad.push('DC'); if (m.clicks && !/tick|shatter|timeout/.test(name)) bad.push(`click@${m.clickAt}`); if (m.first > 1e-3) bad.push('start');
    rows.push({ name, ...m, voices: log.maxVoices, bad: bad.join('; ') });
  }
  return rows;
}

/** The score alone: loudness line, notes made, most voices at once, and seconds of near silence. */
export async function score(cue, sec = 120, urgency = 0, mood = .5, seed = 3) {
  const w = ['canyon', 'storm'].includes(cue) ? cue : 'estuary', r = await render(sec, (e) => { e.setWorld(w, mood); e.setVolumes({ sfx: 0 }); e.music(cue); }, (t, dt, e) => e.update(dt, { speed: 0, grounded: true, urgency }), seed);
  const c = contour(r.ch, 3), m = measure(r.ch); return { ch: r.ch, text: `${cue} u${urgency}: mean ${m.mean} max ${m.max} peak ${m.peak} centroid ${m.centroid} clicks ${m.clicks}@${m.clickAt} notes ${r.log.made} maxVoices ${r.log.maxVoices} nodes ${r.log.maxNodes} left ${r.log.left} cpu ${r.log.cpu.toFixed(0)}ms\n  ${c.join(' ')}` };
}

/** Every baked buffer on its own: ends at zero, no offset, no steps, loops close. */
export function checkBank() {
  const out = [], loops = /^(roll|air|lap|insects|rumble)/;
  for (const name of Object.keys(RECIPES)) {
    const b = bank.get(name), bad = [];
    for (let c = 0; c < b.numberOfChannels; c++) {
      const x = b.getChannelData(c), n = x.length; let nan = 0, sum = 0, peak = 0, d = 0, d2 = 0;
      for (let i = 0; i < n; i++) { const v = x[i]; if (!Number.isFinite(v)) nan++; sum += v; peak = Math.max(peak, Math.abs(v)); if (i) { const j = Math.abs(v - x[i - 1]); d = Math.max(d, j); d2 += j * j; } }
      const rms = Math.sqrt(d2 / n); if (nan) bad.push('NaN'); if (Math.abs(sum / n) > peak * .01) bad.push(`dc ${(sum / n / peak).toFixed(4)}`);
      if (loops.test(name)) { if (Math.abs(x[0] - x[n - 1]) > rms * 4.5) bad.push(`seam ${(Math.abs(x[0] - x[n - 1]) / rms).toFixed(1)}x`); } else { if (Math.abs(x[0]) > 1e-4) bad.push(`start ${x[0]}`); if (Math.abs(x[n - 1]) > peak * 1e-4) bad.push(`end ${x[n - 1] / peak}`); let s = 0; for (let i = n - Math.round(n * .02); i < n; i++) s = Math.max(s, Math.abs(x[i])); if (s > peak * .03) bad.push(`cut tail ${(s / peak).toFixed(3)}`); }
    }
    out.push({ name, ms: +bank.timings[name].toFixed(1), sec: +b.duration.toFixed(2), bad: [...new Set(bad)].join('; ') });
  }
  return out;
}

/** Fundamental near f, by a fine DFT search. Returns the error in cents. */
export function tuning(name, f, rate = 1) {
  const b = bank.get(name), x = b.getChannelData(0), sr = b.sampleRate, n = Math.min(x.length, sr * 2) | 0, i0 = Math.min(x.length - n, sr * .1 | 0) ; let best = 0, at = 0;
  for (let c = -60; c <= 60; c += 2) { const w = 2 * Math.PI * f * Math.pow(2, c / 1200) / sr; let a = 0, q = 0; for (let i = 0; i < n; i += 1) { const v = x[i0 + i] * (.5 - .5 * Math.cos(2 * Math.PI * i / n)); a += v * Math.cos(w * i); q += v * Math.sin(w * i); } const p = a * a + q * q; if (p > best) { best = p; at = c; } }
  return at;
}

/** A minute of play: leaning, rolling over changing floors, falling, knocks, feathers, the last ten seconds, a bell. */
export async function session(world = 'estuary', sec = 60, opt = {}) {
  const F = { estuary: ['limestone', 'timber', 'slate', 'iron'], canyon: ['sandstone', 'terracotta', 'sand', 'timber'], storm: ['basalt', 'ice', 'steel', 'marble'] }[world]; let r = 12345; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647, done = new Set();
  const once = (k, t, at, fn) => { if (t >= at && !done.has(k)) { done.add(k); fn(); } };
  let nextHit = 1, nextFeather = 3, nextMisc = 6;
  return render(sec, (e) => { e.setWorld(world, .5); e.music(world); e.event('go'); }, (t, dt, e) => {
    const speed = 9 + 8 * Math.sin(t * .7) + 3 * Math.sin(t * 1.9), airborne = t % 7.3 > 6.7, left = sec - 8 - t;
    e.update(dt, { speed: Math.max(0, speed), grounded: !airborne && t < sec - 8, mat: F[(t / 6 | 0) % 4], rolling: true, pull: .5 + .5 * Math.sin(t * 1.3), wake: 0, urgency: opt.calm ? 0 : Math.min(1, Math.max(0, 1 - left / 25)), timeLeft: left > 0 && !opt.smooth ? left : undefined });
    if (opt.smooth) return; // rolling, floors, wind and score only: nothing here may click
    if (t > nextHit && t < sec - 8) { nextHit = t + .05 + rnd() * rnd() * 3; e.event({ type: 'impact', speed: 1 + 18 * rnd() ** 2, mat: F[(t / 6 | 0) % 4] }); }
    if (t > nextFeather && t < sec - 8) { nextFeather = t + (rnd() < .7 ? .22 : 3); e.event({ type: 'feather', worth: rnd() < .08 ? 10 : 1 }); }
    if (t > nextMisc && t < sec - 8) { nextMisc = t + 2 + rnd() * 3; e.event(['bumper', 'button', 'crumble', 'creak', 'hammer'][rnd() * 5 | 0]); }
    once('goal', t, sec - 8, () => { e.event({ type: 'goal', great: true }); }); once('clear', t, sec - 6.5, () => e.music('clear'));
  }, opt.seed ?? 7);
}
/** Everything that switches: cues, worlds, pause, ducking, volumes, all at bad moments. Must be free of clicks. */
export function switching() {
  const cues = ['title', 'estuary', 'clear', 'canyon', 'fail', 'canyon', 'cutscene', 'storm', 'gameover', 'credits', 'trackclear', 'none', 'title']; let n = -1;
  return render(40, (e) => { e.setWorld('estuary', 0); e.music('title'); }, (t, dt, e) => {
    e.update(dt, { speed: 9, grounded: (t % 5) < 4, mat: ['limestone', 'ice', 'sand', 'iron'][(t / 1.3 | 0) % 4], pull: t % 3 / 3, wake: t > 30 ? 1 : 0 });
    const k = Math.floor(t / 1.7); if (k === n) return; n = k; e.music(cues[k % cues.length]); if (k % 4 === 1) e.setWorld(['estuary', 'canyon', 'storm'][(k / 4 | 0) % 3], .3); if (k % 5 === 2) e.pause(true); if (k % 5 === 3) e.pause(false); e.duck(k % 3 / 2); e.setVolumes({ master: .5 + .1 * (k % 4), music: .4 + .1 * (k % 5) });
  });
}
/** Twenty busy seconds, then the player leaves. What is still alive at the end? Should be the place's one loop. */
export async function leak() {
  const F = ['limestone', 'timber', 'iron', 'slate'], line = []; let k = -1, off = false;
  const r = await render(48, (e) => { e.setWorld('estuary', .5); e.music('estuary'); }, (t, dt, e) => {
    const s = Math.floor(t); if (s !== k) { k = s; if (s % 4 === 0) line.push(`${s}s:${e.stats().voices}v/${e.stats().voiceNodes}n`); }
    if (t < 20) { e.update(dt, { speed: 10, grounded: t % 2 < 1.7, mat: F[(t | 0) % 4], urgency: 1 }); for (const n of ['impact', 'feather', 'bumper', 'crumble']) e.event({ type: n, speed: 5 + 9 * Math.random(), mat: F[(t | 0) % 4] }); } else if (!off) { off = true; e.music('none'); }
  });
  return `${line.join(' ')}  made ${r.log.made}, most at once ${r.log.maxVoices} (${r.log.maxNodes} nodes), peak ${measure(r.ch).peak} dBFS`;
}
/** Loudness over time, as a line of numbers. */
export function contour(ch, step = 1) { const n = Math.round(step * RATE), o = []; for (let i = 0; i + n <= ch[0].length; i += n) o.push(r1(loudness([ch[0].subarray(i, i + n), ch[1].subarray(i, i + n)], RATE).mean)); return o; }

/** Log-frequency spectrogram, 40 Hz to 16 kHz, 80 dB range. */
export function draw(cv, x, title, sr = RATE) {
  const g = cv.getContext('2d'), W = cv.width, H = cv.height, hop = Math.max(64, Math.floor((x.length - N) / W)), rows = spectra(x, hop), img = g.createImageData(W, H);
  for (let i = 0; i < W; i++) { const p = rows[Math.min(rows.length - 1, Math.floor(i / W * rows.length))]; if (!p) break; for (let y = 0; y < H; y++) { const f = 40 * Math.pow(400, 1 - y / H), k = f / sr * N, j = k | 0, v = Math.max(0, Math.min(1, (10 * Math.log10(p[j] * (1 - k + j) + (p[j + 1] ?? 0) * (k - j) + 1e-14) + 105) / 80)), o = (y * W + i) * 4; img.data[o] = 255 * Math.min(1, v * 1.7); img.data[o + 1] = 255 * Math.max(0, v * 1.5 - .45); img.data[o + 2] = 255 * (v < .4 ? v * 1.3 : Math.max(0, .52 - (v - .4) + Math.max(0, v - .75) * 3)); img.data[o + 3] = 255; } }
  g.putImageData(img, 0, 0); g.fillStyle = '#fff'; g.font = '11px sans-serif'; g.fillText(`${title}  ${(x.length / sr).toFixed(1)}s`, 5, 12);
  g.fillStyle = '#9ab'; for (const f of [100, 1000, 10000]) g.fillText(f >= 1000 ? f / 1000 + 'k' : f, W - 24, H * (1 - Math.log(f / 40) / Math.log(400)) + 4);
}
export { RECIPES, biquad };
