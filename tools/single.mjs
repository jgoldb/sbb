// Builds the whole game into one HTML file: for hosts that serve pages in a locked-down frame, or to hand somebody a copy.
//   node tools/single.mjs [outfile]          (default dist-single/index.html)
// The music is packed smaller here (Opus at 32 kbit/s), so that the page stays under the 16 MB some hosts allow. Needs ffmpeg.
// For the same reason the opening film stays out: there is half a megabyte left, and even the small one is many times that. Nothing in the page then offers it.
import { build } from 'vite';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
const out = process.argv[2] ?? 'dist-single/index.html';
process.env.VITE_FILM = 'none'; // read in src/ui/film.js
const packed = { name: 'packed-music', enforce: 'pre', async load(id) { if (!/\.mp3\?url$/.test(id)) return null; const { stdout } = await promisify(execFile)('ffmpeg', ['-v', 'error', '-nostdin', '-i', id.slice(0, -4), '-c:a', 'libopus', '-b:a', '32k', '-f', 'ogg', '-'], { encoding: 'buffer', maxBuffer: 1 << 26 }); return `export default "data:audio/ogg;base64,${stdout.toString('base64')}"`; } };
const res = await build({ logLevel: 'warn', plugins: [packed], build: { write: false, assetsInlineLimit: 1e8, cssCodeSplit: false, modulePreload: false, rolldownOptions: { output: { codeSplitting: false } } } });
const files = (Array.isArray(res) ? res[0] : res).output, text = (f) => (f.type === 'chunk' ? f.code : String(f.source));
const js = files.filter((f) => f.type === 'chunk'), css = files.filter((f) => f.fileName.endsWith('.css'));
if (js.length !== 1) throw new Error(`expected one script, got ${js.map((f) => f.fileName)}`);
let html = text(files.find((f) => f.fileName === 'index.html'));
html = html.replace(/<script type="module"[^>]*><\/script>\s*/g, '').replace(/<link rel="(stylesheet|modulepreload)"[^>]*>\s*/g, '');
html = html.replace('</head>', () => `<style>${css.map(text).join('\n')}</style>\n</head>`).replace('</body>', () => `<script type="module">${text(js[0]).replace(/<\/script/gi, '<\\/script')}</script>\n</body>`);
mkdirSync(dirname(out), { recursive: true }); writeFileSync(out, html);
const left = files.filter((f) => f.type === 'asset' && !/\.(css|html)$/.test(f.fileName)).map((f) => f.fileName);
console.log(`${out}: ${(html.length / 1e6).toFixed(2)} MB${left.length ? `, not inlined: ${left}` : ''}`);
