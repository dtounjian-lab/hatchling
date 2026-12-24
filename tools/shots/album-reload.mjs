// Does the album survive a reload? ([album], tools/notes/album.md)
// Headless and silent, like tools/shot.mjs (the dev server must be running on 5173):
//   node tools/shots/album-reload.mjs
// One page: a tooth is crawled over, a shell is found, a photograph is kept, a hitchhiker is chosen. The page is
// reloaded and asked again. Prints both answers and whether they match.
import puppeteer from 'puppeteer-core';

const base = process.env.BASE || 'http://localhost:5173';
const browser = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: 'new',
  args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--window-size=1280,800', '--mute-audio', '--autoplay-policy=user-gesture-required', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'],
  defaultViewport: { width: 1280, height: 800, deviceScaleFactor: 1 },
  protocolTimeout: 600000,
});
const page = await browser.newPage();
const logs = [];
page.on('pageerror', (e) => logs.push('pageerror: ' + String(e).slice(0, 300)));
// (a capture must not be reloaded under its feet by someone else's save, nor drop PNGs into Downloads)
await page.evaluateOnNewDocument(() => {
  const WS = window.WebSocket;
  window.WebSocket = function (url, protocols) {
    if (String(protocols || '').startsWith('vite')) return { addEventListener() {}, removeEventListener() {}, send() {}, close() {}, readyState: 0 };
    return protocols === undefined ? new WS(url) : new WS(url, protocols);
  };
  window.WebSocket.prototype = WS.prototype;
  HTMLAnchorElement.prototype.click = function () {};
});
const ready = () => page.evaluate(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  for (let i = 0; i < 600 && !(window.game && window.bench && game.player && game.post && game.chapter && game.album); i++) await sleep(50);
  await bench.ready(game);
  await game.album.scrap.ready;
});
const ask = () => page.evaluate(async () => {
  const A = game.album;
  for (let i = 0; i < 20; i++) game.step(1 / 30);
  A.open('scrapbook');
  for (let i = 0; i < 20; i++) { game.step(1 / 30); await new Promise((r) => setTimeout(r, 30)); }
  const prints = document.querySelectorAll('#album .print').length;
  A.close();
  const st = A.exportState();
  return {
    progress: A.guide.progress, creatures: Object.keys(st.c).sort(), shells: Object.keys(st.s).sort(), teeth: Object.keys(st.t).sort(),
    wearing: A.currentAccessory(), onHerModel: game.player.model.accessoryId || null, riderDrawn: !!(game.player.model.accessory && game.player.model.accessory.node.parent),
    printsKept: A.scrap.items.length, printsShown: prints, caption: A.scrap.items[0] ? A.scrap.items[0].caption : null, persistent: A.scrap.persistent,
    errs: (window.__errs || []).slice(0, 6),
  };
});

await page.goto(base + '/?ch=1&nolock&mute', { waitUntil: 'load' });
await ready();
await page.evaluate(async () => {
  const G = game, P = G.player, A = G.album, I = G.input, V = P.pos.constructor;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const T = await import('/src/world/terrain.js');
  const run = async (sec) => { for (let t = 0; t < sec; t += 0.25) { G.step(0.25); await sleep(2); } };
  G.chapter.caughtLock = true; P.invuln = 999;
  await run(1);
  // a tooth, crawled over
  const t = A.finds.teeth[0];
  P.placeAt(new V(t.x, T.groundHeight(t.x, t.z + 0.8) + 0.03, t.z + 0.8), Math.PI, 'land'); G.rig.snap(P);
  I.keys.add('KeyW');
  for (let k = 0; k < 24 && !t.got; k++) await run(0.25);
  I.keys.delete('KeyW');
  await run(2);
  // a photograph, kept
  G.photo.enter(); G.photo.update(1 / 60); G.photo.save();
  for (let i = 0; i < 80 && !A.scrap.items.length; i++) await sleep(50);
  G.photo.exit();
  // a hitchhiker
  A.setAccessory('sprig');
  await run(0.5);
});
const before = await ask();
await page.reload({ waitUntil: 'load' });
await ready();
const after = await ask();
const same = JSON.stringify({ ...before, errs: 0 }) === JSON.stringify({ ...after, errs: 0 });
console.log(JSON.stringify({ before, after, same, logs }, null, 1));
await browser.close();
