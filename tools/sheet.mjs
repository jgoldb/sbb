// Contact sheet: node tools/sheet.mjs out.jpg <columns> <cell width> img img ...
import { chromium } from 'playwright-core';
import { readFileSync } from 'node:fs';
const [out, cols, w, ...files] = process.argv.slice(2);
const b = await chromium.launch({ channel: 'chrome' }), p = await b.newPage({ viewport: { width: cols * w, height: 100 } });
await p.setContent(`<body style="margin:0;background:#111;display:grid;grid-template-columns:repeat(${cols},${w}px);font:14px sans-serif;color:#fff">${files.map((f) => `<div style="position:relative"><img style="width:100%;display:block" src="data:image/jpeg;base64,${readFileSync(f).toString('base64')}"><b style="position:absolute;left:4px;bottom:3px;background:#000a;padding:1px 5px">${f.split('/').pop()}</b></div>`).join('')}`);
await p.waitForFunction(() => [...document.images].every((i) => i.complete));
await p.screenshot({ path: out, fullPage: true, type: 'jpeg', quality: 86 });
await b.close();
