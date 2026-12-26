// Has the score composed by ElevenLabs and masters it for the game. Needs ffmpeg on the path and a key in the environment:
//   node --env-file=../gtr-origins/.env tools/music.mjs [names...] [--force] [--master]
// Without names: every piece that is still missing. --force composes again (costs credits). --master only repeats the mastering.
// What came back untouched is kept in masters/ (not in git); what the game plays is src/audio/score/<name>.mp3.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { existsSync, mkdirSync, rmSync, statSync, writeFileSync } from 'node:fs';

const RAW = 'masters', OUT = 'src/audio/score', MODEL = 'music_v2_5';
const HOUSE = 'Instrumental only, no vocals, no choir. Intimate, close-miked acoustic chamber recording with natural room sound. Restrained, unhurried, plain and exact, with real silences between phrases; never sentimental, never epic, no trailer drums, no synthesizer leads, no drum kit.';
const TUNE = 'The main motif is a simple four-line tune on felt piano that asks a question, asks it again a little lower, and then goes home.';
const BED = 'It plays under a game for a long time, so keep a steady, even, low intensity with no big climax. Begin quietly from near silence and end by letting the last notes ring out naturally.';

// The keys are those of each world's bells: D, E and B. seconds: length asked for. lufs: every piece leaves here equally loud; the game sets the mix.
const PIECES = {
  title: { seconds: 120, prompt: `Opening theme for a quiet story about a hurt kingfisher in a windless world. D major, 54 BPM. Felt upright piano over slow bowed strings (viola, cello, double bass), with a few soft notes of struck glass. ${TUNE} State the tune within the first ten seconds, let the strings answer, then return to it warmer. Still, clear, a little lonely, hopeful. Begin quietly and end by letting the last notes ring out. ${HOUSE}` },
  'estuary-1': { seconds: 120, prompt: `Calm grey sea before dawn, no wind at all. D major, 56 BPM. Sparse felt piano, long quiet cello and viola notes, occasional struck glass like light on water. Gentle forward motion, a light curiosity. ${BED} ${HOUSE}` },
  'estuary-2': { seconds: 120, prompt: `Clear early morning on a flat, bright sea. D major with a lydian colour, 63 BPM. Softly rocking felt piano figure in the left hand, plucked viola, warm cello line, small touches of struck glass. A little brighter and more playful, still calm. ${BED} ${HOUSE}` },
  'canyon-1': { seconds: 120, prompt: `In E minor, tonic E, with an open low E string as a drone throughout, 66 BPM. Walking through red rock country in late gold light with dust hanging in still air. Dry plucked gut-string guitar and pizzicato cello in a patient walking pattern, low bowed double bass, a few felt piano notes, very light hand percussion on wood. Dry, warm, spacious. ${BED} ${HOUSE}` },
  'canyon-2': { seconds: 120, prompt: `In E minor, tonic E, 60 BPM. Deep dusk in a desert canyon; somebody remembers something they regret. A solo viola melody with a grainy bow in the middle register, playing from the first bar, answered by gut-string guitar and bowed vibraphone, with a soft pulse on a muted frame drum. Thoughtful, steady, melodic; no drone introduction. Keep a steady, even, moderate intensity from the first second, with no fade-in and no big climax, and end by letting the last notes ring out. ${HOUSE}` },
  'storm-1': { seconds: 120, prompt: `High above the clouds at night, inside a hurricane that stopped mid-turn; cold basalt and ice. B minor, 60 BPM. Low tremolo cellos and double basses held very quietly, icy string harmonics, struck glass, sparse felt piano, a restrained repeating low string figure that gives steady tension. Vast, cold, suspended. ${BED} ${HOUSE}` },
  'storm-2': { seconds: 120, prompt: `First light over a frozen storm; danger, and resolve. B minor, 72 BPM. A patient ostinato of muted cellos and pizzicato bass, felt piano in octaves, long violin harmonics, glass tones. More motion and determination than before but always held back. ${BED} ${HOUSE}` },
  'cutscene-estuary': { seconds: 90, prompt: `Quiet underscore for a spoken story in a lighthouse kitchen before dawn. D major, 50 BPM, almost free time. Very sparse felt piano and warm, slow low strings, leaving a great deal of space. Tender but plain. ${BED} ${HOUSE}` },
  'cutscene-canyon': { seconds: 90, prompt: `In G major, tonic G, with F sharp throughout and never F natural, 52 BPM. Quiet, melancholy underscore for a story told at dusk in the desert, about a boat that was lost at sea. A solo cello plays a slow, singing melody from the first bar, moving stepwise through many different notes, answered between phrases by a gut-string guitar picking gentle broken chords that change every bar (G, D, E minor, B minor). Sober, remorseful, spacious. No drone, no sustained pedal note, no fade-in. Keep a steady, low intensity with no big climax, and end on G by letting the last notes ring out. ${HOUSE}` },
  'cutscene-storm': { seconds: 90, prompt: `Quiet underscore for the last part of a story, high in a frozen storm, as courage slowly returns. B minor turning towards D major at the end, 50 BPM. Glassy string harmonics, felt piano, low strings that gradually warm. ${BED} ${HOUSE}` },
  credits: { seconds: 150, prompt: `In D major, bright and major throughout, 60 BPM. Closing music after a long journey: the wind blows again and the healed bird flies. ${TUNE} It starts at once, at a clear full level, on solo felt piano, is soon joined by viola and cello, then a small string ensemble with struck glass and plucked strings carries it, open and full of air, before the piano finishes it alone. Warm, earned, bittersweet. Let the last chord ring out. ${HOUSE}` },
  'clear-estuary': { seconds: 12, prompt: `A short musical cue: a small arrival. D major. A rising felt piano phrase resolving to the tonic with warm strings and one struck glass note, starting immediately on the first beat, complete within six seconds, then ringing out to silence. ${HOUSE}` },
  'clear-canyon': { seconds: 12, prompt: `A short musical cue: a small arrival. In E major, ending on a low open E chord. A rising gut-string guitar phrase from B up to E, resolving to the tonic E with warm low strings and one felt piano note, starting immediately on the first beat, complete within six seconds, then ringing out to silence. ${HOUSE}` },
  'clear-storm': { seconds: 12, prompt: `A short musical cue: a small arrival out of the cold. B minor resolving to B major. A rising felt piano phrase with string harmonics opening into a warm chord and one struck glass note, starting immediately on the first beat, complete within six seconds, then ringing out to silence. ${HOUSE}` },
  fail: { seconds: 8, prompt: `A very short musical cue: a small fall, not a tragedy. In B minor. Three descending low felt piano notes, F sharp, D, B, over one soft, low bowed string note, starting immediately on the first beat, complete within four seconds, then ringing out to silence. ${HOUSE}` },
  gameover: { seconds: 14, prompt: `A short musical cue: tired, sitting down, not defeated. B minor. One slow descending phrase on low felt piano over one long, dark, quiet cello chord, starting immediately, complete within nine seconds, never starting again, then ringing out to silence. ${HOUSE}` },
  trackclear: { seconds: 30, prompt: `A short complete piece: a long road finished. D major, 58 BPM. ${TUNE} Play the whole tune once with everything: felt piano, full warm strings, struck glass, plucked bass; proud but plain. Start immediately and finish on the tonic, ringing out to silence. ${HOUSE}` },
  pressure: { seconds: 24, prompt: 'Percussion only: a low, soft, muffled heartbeat pulse on a felt-damped bass drum and quiet fingertips on wood, 96 BPM, perfectly steady, starting immediately on the first beat, gradually a little denser until the end. No melody, no chords, no pitched instruments, no cymbals, no vocals. Dry, close, tense but restrained.' },
};

const argv = process.argv.slice(2), force = argv.includes('--force'), only = argv.includes('--master'), asked = argv.filter((a) => !a.startsWith('--'));
for (const n of asked) if (!PIECES[n]) { console.error(`no piece called "${n}"; there are: ${Object.keys(PIECES).join(' ')}`); process.exit(1); }
mkdirSync(RAW, { recursive: true }); mkdirSync(OUT, { recursive: true });
const run = promisify(execFile), ff = (args) => run('ffmpeg', ['-hide_banner', '-nostdin', '-y', ...args], { maxBuffer: 1 << 26 });
/** Integrated loudness in LUFS and true peak in dB, by EBU R128. */
async function measure(file) {
  const said = (await ff(['-i', file, '-af', 'ebur128=peak=true:framelog=quiet', '-f', 'null', '-'])).stderr, sum = said.slice(said.lastIndexOf('Summary:')), I = Number(/I:\s+(-?[\d.]+) LUFS/.exec(sum)?.[1]), TP = Number(/Peak:\s+(-?[\d.]+) dBFS/.exec(sum)?.[1]);
  if (!Number.isFinite(I) || !Number.isFinite(TP) || I < -60) throw new Error(`cannot measure ${file} (silent?)`);
  return { I, TP };
}

async function compose(name, tries = 4) {
  const { seconds, prompt } = PIECES[name], key = process.env.ELEVENLABS_API_KEY;
  if (!key) throw new Error('ELEVENLABS_API_KEY is not set');
  const res = await fetch('https://api.elevenlabs.io/v1/music?output_format=mp3_48000_192', { method: 'POST', headers: { 'xi-api-key': key, 'content-type': 'application/json' }, body: JSON.stringify({ prompt, music_length_ms: seconds * 1000, model_id: MODEL, force_instrumental: true }) });
  if (res.status === 429 && tries > 1) { await new Promise((r) => setTimeout(r, 6000)); return compose(name, tries - 1); }
  if (!res.ok) throw new Error(`${res.status} ${(await res.text()).slice(0, 500)}`);
  writeFileSync(`${RAW}/${name}.mp3`, Buffer.from(await res.arrayBuffer()));
  const cost = res.headers.get('character-cost'); return cost ? `${cost} credits` : 'cost not stated';
}

/** Cuts silence from both ends, brings the piece to -20 LUFS with peaks under -1.5 dB, rounds the ends off. One gain for the whole piece: its dynamics are its own. */
async function master(name) {
  const src = `${RAW}/${name}.mp3`, cue = PIECES[name].seconds <= 30, wav = `${RAW}/${name}.wav`;
  const cut = `silenceremove=start_periods=1:start_threshold=-55dB:start_silence=0.02`;
  await ff(['-i', src, '-af', `highpass=f=30,${cut},areverse,${cut},areverse`, '-ar', '44100', '-c:a', 'pcm_f32le', wav]);
  const sec = Number((await run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', wav])).stdout);
  const { I, TP } = await measure(wav), gain = -20 - I, limit = TP + gain > -1.5 ? ',alimiter=limit=0.84:attack=5:release=120:level=disabled' : '', out = Math.min(cue ? 1.2 : 3, sec / 4);
  await ff(['-i', wav, '-af', `volume=${gain.toFixed(2)}dB${limit},afade=t=in:d=${cue ? 0.005 : 0.05},afade=t=out:st=${(sec - out).toFixed(3)}:d=${out.toFixed(3)}`, '-map_metadata', '-1', '-c:a', 'libmp3lame', '-b:a', '128k', `${OUT}/${name}.mp3`]);
  rmSync(wav);
  return `${sec.toFixed(1)} s, was ${I} LUFS, ${(statSync(`${OUT}/${name}.mp3`).size / 1e6).toFixed(2)} MB`;
}

const todo = asked.length ? asked : Object.keys(PIECES).filter((n) => force || only || !existsSync(`${OUT}/${n}.mp3`));
let bad = 0, stop = false;
async function worker() {
  while (todo.length && !stop) {
    const name = todo.shift();
    try {
      const paid = !only && (force || !existsSync(`${RAW}/${name}.mp3`)) ? await compose(name) : 'kept';
      console.log(`${name}: ${paid}; ${await master(name)}`);
    } catch (e) { bad++; console.error(`${name}: FAILED ${e.message}`); if (/^40[123]|quota/.test(e.message)) stop = true; } // no credit or no permission: the rest would fail the same way
  }
}
await Promise.all([worker(), worker()]); // two at a time, which is what the smaller plans allow
process.exitCode = bad ? 1 : 0;
