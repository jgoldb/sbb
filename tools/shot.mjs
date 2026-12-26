// Opens a page of the running dev server in headless Chrome (real GPU) and runs steps in order.
//   node tools/shot.mjs dev/bird.html [--size 1600x900] --wait "window.READY" --sleep 500 --shot shots/a.png --eval "view(2)" --shot shots/b.png
// Steps: --wait <js truthy, up to 90 s>  --sleep <ms>  --eval <js, result is printed>  --shot <png|jpg>  --down <Key>  --up <Key>  --press <Key>  --click <css>
// Console errors, warnings and page errors are always printed.
import { chromium } from 'playwright-core';
const a = process.argv.slice(2);
let url = a.shift(), size = [1600, 900];
url = url.replace(/^[A-Z]:\/Program Files\/Git/, ''); // Git Bash rewrites a leading slash
if (!/^(https?:|\/)/.test(url)) url = '/' + url;
if (!/^https?:/.test(url)) url = 'http://localhost:5173' + url;
const steps = [];
for (let i = 0; i < a.length; i += 2) { const k = a[i].replace(/^--/, ''); if (k === 'size') size = a[i + 1].split('x').map(Number); else steps.push([k, a[i + 1]]); }
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--mute-audio'] });
const page = await b.newPage({ viewport: { width: size[0], height: size[1] } });
const seen = new Map();
const say = (t) => { const n = (seen.get(t) ?? 0) + 1; seen.set(t, n); if (n === 1) console.log(t.slice(0, 3000)); };
page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) say(`[${m.type()}] ${m.text()}`); });
page.on('pageerror', (e) => say(`[pageerror] ${e.stack ?? e}`));
let code = 0;
try {
  await page.goto(url, { waitUntil: 'load', timeout: 60000 });
  for (const [k, v] of steps) {
    if (k === 'wait') await page.waitForFunction(v, null, { timeout: 90000, polling: 100 });
    else if (k === 'sleep') await page.waitForTimeout(Number(v));
    else if (k === 'eval') { const r = await page.evaluate(v); if (r !== undefined) console.log(typeof r === 'string' ? r : JSON.stringify(r)); }
    else if (k === 'shot') { await page.screenshot({ path: v, ...(v.endsWith('.jpg') ? { type: 'jpeg', quality: 88 } : {}) }); console.log('saved', v); }
    else if (k === 'down') await page.keyboard.down(v);
    else if (k === 'up') await page.keyboard.up(v);
    else if (k === 'press') await page.keyboard.press(v);
    else if (k === 'click') await page.click(v, { timeout: 8000 });
    else throw new Error(`unknown step ${k}`);
  }
} catch (e) { console.log('[failed]', e.message.slice(0, 1500)); code = 1; }
for (const [t, n] of seen) if (n > 1) console.log(`(x${n}) ${t.slice(0, 120)}`);
await b.close();
process.exit(code);
