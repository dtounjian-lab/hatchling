// The day at sea under any hour and weather of Casey Key: node tools/shots/florida.mjs <base> [names, comma] [--q high] [--w 960 --h 600]
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const base = process.argv[2], only = process.argv[3] && !process.argv[3].startsWith('--') ? process.argv[3].split(',') : null, out = arg('out', '.shots/florida'); fs.mkdirSync(out, { recursive: true });
const CASES = {
  noon: '2026-12-25T17:00Z,1,20,72', gray: '2026-12-25T18:00Z,61,95,64', late: '2026-12-25T21:10Z,2,30,70', dusk: '2026-12-26T02:00Z,1,20,66', duskgray: '2026-12-26T02:00Z,3,90,60', summer: '2026-07-04T23:20Z,95,70,86', rain: '2026-08-04T19:20Z,61,95,84',
  full: '2026-12-25T02:00Z,0,5,60&night', half: '2027-01-15T02:00Z,2,50,58&night', none: '2027-01-08T02:00Z,0,0,55&night',
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--disable-background-timer-throttling'], defaultViewport: { width: +arg('w', 960), height: +arg('h', 600), deviceScaleFactor: 1 } });
process.on('exit', () => { try { b.process().kill(); } catch (e) { /* closed */ } });
if (process.argv.includes('--title')) { const p = await b.newPage(); await p.goto(`${base}/?nolock&mute&q=high&florida=${CASES.half.replace('&night', '')}`); await p.waitForFunction(() => window.game && game.state === 'title', { timeout: 120000 }); await wait(6000); await p.screenshot({ path: `${out}/title.jpg`, type: 'jpeg', quality: 88 }); await p.close(); }
for (const k of only || Object.keys(CASES)) {
  const p = await b.newPage(); p.on('pageerror', (e) => console.log(k, 'ERROR', String(e).slice(0, 200)));
  await p.goto(`${base}/?ch=8&nolock&mute&q=${arg('q', 'high')}&today=2026-12-25&florida=${CASES[k]}`, { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => window.game && game.state === 'play' && game.chapter && !game.frozen && game.chapterIndex === 8, { timeout: 120000 }); await wait(2600);
  await p.screenshot({ path: `${out}/${k}-0.jpg`, type: 'jpeg', quality: 86 });
  const spot = async (n, x, z, d, yaw, pitch) => { // (d: under the surface; none: near the sand)
    await p.evaluate(async (x, z, d, yaw, pitch) => { const { groundHeight } = game.__ground || {}; const P = game.player, y = d == null ? -7 : -d; P.placeAt(P.pos.clone().set(x, y, z), yaw, 'swim'); P.pitch = P.aimPitch = pitch; game.rig.snap(P); void groundHeight; }, x, z, d, yaw, pitch);
    await wait(2200); await p.screenshot({ path: `${out}/${k}-${n}.jpg`, type: 'jpeg', quality: 86 });
  };
  await spot(1, 0, -150, 6, Math.PI, 0.05); await spot(2, 30, -330, 9, Math.PI * 0.6, -0.1); await spot(3, 0, -200, 0.3, Math.PI, 0.02);
  console.log(k, await p.evaluate(() => ({ sky: game.skyfx.skyType, at: game.skyClock.label(), el: +game.skyClock.now.sunEl.toFixed(1), moon: +game.skyClock.now.moonEl.toFixed(1), day: +game.day.toFixed(2) })));
  await p.close();
}
await b.close(); process.exit(0);
