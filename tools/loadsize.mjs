// How much a first visit downloads before the title screen is ready, and by the first minute of play.
//   node tools/loadsize.mjs [base]     (a built site: wrangler dev on 8787 by default, or the staging URL)
import puppeteer from 'puppeteer-core';
const base = process.argv[2] || 'http://localhost:8787';
const br = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--window-size=1440,900'], defaultViewport: { width: 1440, height: 900 } });
const p = await br.newPage();
const errs = [];
p.on('pageerror', (e) => errs.push(String(e).slice(0, 300)));
p.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.text().slice(0, 300)); });
await p.setCacheEnabled(false);
const cdp = await p.createCDPSession();
await cdp.send('Network.enable');
const sizes = new Map(), urls = new Map();
cdp.on('Network.responseReceived', (e) => urls.set(e.requestId, e.response.url));
cdp.on('Network.loadingFinished', (e) => sizes.set(e.requestId, e.encodedDataLength));
const report = (label) => {
  const rows = [...sizes].map(([id, n]) => [urls.get(id) || '?', n]).sort((a, b) => b[1] - a[1]);
  const total = rows.reduce((a, r) => a + r[1], 0);
  console.log(`${label}: ${rows.length} requests, ${(total / 1048576).toFixed(1)} MB. Largest: ${rows.slice(0, 6).map(([u, n]) => u.split('/').pop().split('?')[0] + ' ' + (n / 1048576).toFixed(1)).join(', ')}`);
  return total;
};
const t0 = Date.now();
await p.goto(`${base}/?nolock&mute&q=high&fresh`, { waitUntil: 'load' });
await p.waitForFunction(() => window.game && game.state === 'title', { timeout: 180000 });
console.log(`title ready after ${((Date.now() - t0) / 1000).toFixed(1)} s`);
report('to the title');
await p.waitForFunction(() => game.seaLoaded, { timeout: 180000 });
console.log(`the sea arrived after ${((Date.now() - t0) / 1000).toFixed(1)} s`);
report('with the sea');
await p.click('#beginBtn'); await p.evaluate(() => { if (document.getElementById('beginning')?.classList.contains('show')) document.getElementById('bgGo').click(); });
await p.waitForFunction(() => game.state === 'play' && game.chapter, { timeout: 60000 });
await new Promise((r) => setTimeout(r, 20000));
report('after 20 s of play');
console.log('errors and warnings:', errs.length ? errs.slice(0, 6) : 'none');
await br.close();
