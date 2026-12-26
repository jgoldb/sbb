// The cutting room: fades, the wordmark, picture against sound, and the prints that ship.
//   node tools/film/cut.mjs            shots/film/master/*.mkv + score.wav -> public/film/opening.mp4 and opening-small.mp4
//   node tools/film/cut.mjs --draft    small and quick -> shots/film/draft.mp4; a missing master is replaced by its preview, or by black. --burn puts the captions in the picture too
//   --ident ../bird-sim2   fetches the ten seconds of the studio intro from the finished masters of Wingborne (needed once; that project is only read)
//   --crf 26   --fresh makes every part again; otherwise shots whose master has not changed are taken from the last cut
import { chromium } from 'playwright-core'; import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto'; import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'; import { join, resolve } from 'node:path';
import { EDIT, FPS, FRAMES, LEAD, SECONDS, W, H, shotOf } from '../../src/story/film.js';

const args = process.argv.slice(2), flag = (n) => args.includes('--' + n), opt = (n, d) => { const i = args.indexOf('--' + n); return i < 0 ? d : args[i + 1]; };
const draft = flag('draft'), burn = draft && flag('burn'), crf = opt('crf', '26'), film = resolve('shots/film'), master = join(film, 'master'), tmp = join(film, draft ? 'cut-draft' : 'cut'), t0 = Date.now();
const words = join(film, 'word');
if (flag('fresh')) for (const d of [tmp, words]) rmSync(d, { recursive: true, force: true });
for (const d of [tmp, words]) mkdirSync(d, { recursive: true }); mkdirSync('public/film', { recursive: true });
const run = (cmd, a) => new Promise((ok, no) => { const p = spawn(cmd, a, { stdio: ['ignore', 'pipe', 'pipe'] }); let o = '', e = ''; p.stdout.on('data', (d) => { o += d; }); p.stderr.on('data', (d) => { e += d; }); p.on('close', (c) => (c ? no(new Error(`${cmd}: ${e.slice(-900)}`)) : ok(o))); });
const ff = (...a) => run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...a]), count = async (f) => +(await run('ffprobe', ['-v', 'error', '-select_streams', 'v', '-count_packets', '-show_entries', 'stream=nb_read_packets', '-of', 'csv=p=0', f])).replace(/\D/g, '');
const pool = async (list, n, f) => { const q = [...list]; await Promise.all(Array.from({ length: n }, async () => { while (q.length) await f(q.shift()); })); };
const BT = ['-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709'], soft = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };

/** The studio intro stands in front of the film. Its picture is made smaller, its sound is the start of the other film's mix, set as far from this film's level as it was from that one's. */
const IDENT = { id: 'ident', dur: LEAD, frames: LEAD * FPS }, REEL = [IDENT, ...EDIT], TOTAL = IDENT.frames + FRAMES, QUIETER = 'volume=-6dB';
async function ident(from) {
  const src = join(resolve(from), 'shots/film/master');
  await Promise.all([ff('-i', join(src, 'ident.mkv'), '-vf', `scale=${W}:${H}:flags=lanczos:in_color_matrix=bt709:out_color_matrix=bt709`, '-frames:v', String(IDENT.frames), '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '5', '-pix_fmt', 'yuv444p', ...BT, join(master, 'ident.mkv')),
    ff('-t', String(LEAD), '-i', join(src, 'score.wav'), '-af', `afade=t=out:st=${LEAD - 0.35}:d=0.3`, '-c:a', 'pcm_s24le', join(master, 'ident.wav'))]);
}

/** The name, set in the typeface of the game. It opens a little as it stands there: the letters part, nothing else moves. */
async function wordmark() {
  const S = shotOf('title'), key = createHash('md5').update(JSON.stringify(S.marks) + readFileSync('tools/film/word.html', 'utf8') + wordmark).digest('hex'), done = join(words, 'done'); if (existsSync(done) && readFileSync(done, 'utf8') === key) return;
  const N = Math.round((S.marks.wordOut - S.marks.word) * FPS), G = 4, len = N / FPS, b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    await Promise.all(Array.from({ length: G }, async (_, g) => {
      const p = await b.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 }); await p.goto('http://localhost:5173/tools/film/word.html'); await p.waitForFunction('window.READY');
      for (let f = g; f < N; f += G) { const t = f / FPS; await p.evaluate(([a, l]) => { const w = document.getElementById('w'); w.style.opacity = a; w.style.letterSpacing = `${l}em`; w.style.paddingLeft = `${Math.max(0, l)}em`; }, [soft(t / 1.4) * soft((len - t) / 0.9), -0.035 + 0.03 * (1 - Math.exp(-t / 2.6))]); await p.screenshot({ path: join(words, `word.${String(f).padStart(4, '0')}.png`), omitBackground: true }); }
    }));
    writeFileSync(done, key);
  } finally { await b.close(); }
}

/** One shot at its exact length, with its fades and, for the title, the name. */
async function part(s) {
  const real = join(master, s.id + '.mkv'), look = join(film, s.id + '.preview.mp4'), src = existsSync(real) ? real : existsSync(look) ? look : null, to = join(tmp, s.id + '.mkv');
  const key = JSON.stringify([s, src, src && statSync(src).mtimeMs, s.marks?.word && readFileSync(join(words, 'done'), 'utf8')]), note = to + '.key'; if (existsSync(to) && existsSync(note) && readFileSync(note, 'utf8') === key) return;
  if (!src && !draft) throw new Error('no master of ' + s.id); if (src !== real) console.log(`  stand-in for ${s.id} ${src ? '(preview)' : '(black)'}`);
  const inp = src ? ['-i', src] : ['-f', 'lavfi', '-i', `color=black:s=${W}x${H}:r=${FPS}:d=${s.dur + 1}`], chain = [`[0:v]fps=${FPS},tpad=stop_mode=clone:stop_duration=1,trim=end_frame=${s.frames},setpts=PTS-STARTPTS,scale=${W}:${H}:flags=lanczos,format=yuv444p[v0]`]; let v = 'v0';
  if (s.marks?.word) { inp.push('-framerate', String(FPS), '-i', join(words, 'word.%04d.png')); chain.push(`[1:v]scale=out_color_matrix=bt709,format=yuva444p,setpts=PTS+${s.marks.word}/TB[w]`, `[${v}][w]overlay=eof_action=pass:format=yuv444[v1]`); v = 'v1'; }
  if (s.in) { chain.push(`[${v}]fade=t=in:st=0:d=${s.in}[fi]`); v = 'fi'; } if (s.out) { chain.push(`[${v}]fade=t=out:st=${s.dur - s.out}:d=${s.out}[fo]`); v = 'fo'; }
  const wet = join(tmp, s.id + '.new.mkv');
  try { await ff(...inp, '-filter_complex', chain.join(';'), '-map', `[${v}]`, '-frames:v', String(s.frames), '-r', String(FPS), '-c:v', 'libx264', '-threads', '5', '-preset', 'ultrafast', '-crf', draft ? '14' : '5', '-pix_fmt', 'yuv444p', ...BT, wet);
    const c = await count(wet); if (c !== s.frames) throw new Error(`${s.id}: ${c} frames, not ${s.frames}`);
  } catch (e) { if (draft && existsSync(to)) return console.log(`  ${s.id} is being shot just now: the last take stays in this draft`); throw e; }
  renameSync(wet, to); writeFileSync(note, key);
}

if (opt('ident')) await ident(opt('ident'));
await wordmark(); await pool(REEL, 5, part);
const list = join(tmp, 'list.txt'); writeFileSync(list, REEL.map((s) => `file '${join(tmp, s.id + '.mkv').replace(/\\/g, '/')}'`).join('\n'));
const wav = join(tmp, 'sound.wav'), sound = ['ident.wav', 'score.wav'].every((f) => existsSync(join(master, f))), lines = []; if (!sound && !draft) throw new Error('no ident.wav or no score.wav');
if (sound) await ff('-i', join(master, 'ident.wav'), '-i', join(master, 'score.wav'), '-filter_complex', `[0:a]${QUIETER},apad,atrim=end_sample=${LEAD * 48000}[a];[1:a]afade=t=in:d=${EDIT[0].in}:curve=qsin,apad,atrim=end_sample=${SECONDS * 48000}[b];[a][b]concat=n=2:v=0:a=1[o]`, '-map', '[o]', '-c:a', 'pcm_s24le', wav);
if (burn) { // captions in the picture, only for looking at a draft
  const at = (t) => { const h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60; return `${h}:${String(m).padStart(2, '0')}:${(t % 60).toFixed(2).padStart(5, '0')}`; };
  for (const s of EDIT) if (s.say) lines.push(`Dialogue: 0,${at(LEAD + s.start + s.say.from)},${at(LEAD + s.start + s.dur - 0.05)},D,,0,0,0,,${s.say.line ?? ''}${s.say.cue ? ` [${s.say.cue.text}]` : ''}`);
  writeFileSync(join(tmp, 'c.ass'), `[Script Info]\nPlayResX: 1920\nPlayResY: 1000\n[V4+ Styles]\nFormat: Name,Fontname,Fontsize,PrimaryColour,Alignment,MarginV,MarginL,MarginR\nStyle: D,Georgia,40,&H00E0E8F0,2,60,200,200\n[Events]\nFormat: Layer,Start,End,Style,Name,MarginL,MarginR,MarginV,Effect,Text\n${lines.join('\n')}\n`);
}
async function print(out, width, q, preset, more = []) {
  const height = Math.round(width * H / W / 2) * 2, vf = [`scale=${width}:${height}:flags=lanczos`, ...(burn ? [`pad=${width}:${Math.round(width * 1000 / 1920 / 2) * 2}:0:0`, 'ass=shots/film/cut-draft/c.ass'] : [])].join(',');
  await ff('-f', 'concat', '-safe', '0', '-i', list, ...(sound ? ['-i', wav] : []), '-map', '0:v', ...(sound ? ['-map', '1:a', '-c:a', 'aac', '-b:a', width > 1000 ? '224k' : '128k', '-ar', '48000'] : []), '-vf', vf, '-frames:v', String(TOTAL), '-r', String(FPS), '-c:v', 'libx264', '-profile:v', 'high', '-preset', preset, '-crf', q, ...more, '-g', '60', '-pix_fmt', 'yuv420p', ...BT, '-color_range', 'tv', '-movflags', '+faststart', out);
  const c = await count(out); if (c !== TOTAL) throw new Error(`${out}: ${c} frames, not ${TOTAL}`); console.log(`${out}: ${width}x${height}, ${(statSync(out).size / 1048576).toFixed(1)} MB, ${sound ? 'with' : 'WITHOUT'} sound`);
}
if (draft) await print(join(film, 'draft.mp4'), 1280, '21', 'veryfast');
else await Promise.all([print(resolve('public/film/opening.mp4'), W, crf, 'slow', ['-tune', 'film', '-aq-mode', '3', '-maxrate', '6M', '-bufsize', '12M']), print(resolve('public/film/opening-small.mp4'), 960, '25', 'slow', ['-aq-mode', '3', '-maxrate', '2M', '-bufsize', '4M'])]);
console.log(`${LEAD} + ${SECONDS} s of film in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
