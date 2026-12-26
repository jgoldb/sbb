// Proves every stage beatable, records the runs in src/stages/runs, and measures how hard everything is. The tracks and the roosts run side by side.
//   npm run verify            all of it, a few minutes;  npm run verify -- --quick   fewer tries
import { spawn } from 'node:child_process';
const extra = process.argv.slice(2);
const run = (t) => new Promise((ok) => {
  let out = '';
  const p = spawn(process.execPath, ['tools/rate.mjs', t, '--save', '--jobs', '7', '--ms', '240000', ...extra]);
  p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { out += d; });
  p.on('close', (code) => { console.log(`\n${t}\n${out}`); ok(code); });
});
const codes = await Promise.all(['beginner', 'advanced', 'expert', 'roosts'].map(run));
process.exit(codes.some(Boolean) ? 1 : 0);
