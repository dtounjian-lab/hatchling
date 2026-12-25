// Contact sheets of the shore kit without the game: node tools/turn.mjs node tools/shell-sheet.mjs <base> <out> [ids or all] [near|far|wire]
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const [base = 'http://localhost:5181', out = '.shots/shells', which = 'all', how = 'near'] = process.argv.slice(2); fs.mkdirSync(out, { recursive: true });
const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--window-size=640,400'], defaultViewport: { width: 640, height: 400 } });
try {
  const p = await b.newPage(); p.on('pageerror', (e) => console.log('ERR', String(e))); p.on('console', (m) => { if (m.type() === 'error') console.log(m.text().slice(0, 300)); });
  await p.goto(base + '/tools/shell-stage.html'); await p.waitForFunction(() => window.ready, { timeout: 60000 });
  const jobs = await p.evaluate((which, how) => {
    const N = which === 'all' ? names : which.split(','), r = {}, F = how === 'far' ? 1 : 0;
    if (which === 'all') { for (let i = 0; i < N.length; i += 5) r['sheet_' + how + '_' + i / 5] = sheet(N.slice(i, i + 5), [[0.35, 0.75, 0, F], [3.4, 0.5, 0, F], [0.3, 0.2, 3.1, F]], 380, 290, { wire: how === 'wire' }); }
    else for (const n of N) r[n + (how === 'near' ? '' : '_' + how)] = sheet([n], [[0.35, 0.75, 0, F], [2.2, 0.6, 0, F], [4.2, 0.35, 0, F], [0.3, 0.3, 1.6, F], [0.3, 0.3, 3.1, F], [0.3, 0.3, 4.7, F]], 560, 420, { byView: true, d: 3.2, wire: how === 'wire' });
    return r;
  }, which, how);
  for (const k in jobs) fs.writeFileSync(`${out}/${k}.jpg`, Buffer.from(jobs[k].split(',')[1], 'base64'));
  console.log(Object.keys(jobs).join(' '));
} finally { await b.close(); }
