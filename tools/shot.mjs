// Headless capture tool: opens the game in Chrome (real GPU through ANGLE/Metal),
// runs a script in the page and saves frames. Silent: always loads with ?nolock.
//
//   node tools/shot.mjs --url "/?ch=1&q=high" --run tools/shots/beach.js --out .shots/r1
//   node tools/shot.mjs --url "/?ch=1" --eval "await H.spot('beach'); await H.shot('beach')" --out .shots/x
//
// In the page script: `game`, `bench`, and helpers `H`:
//   H.shot(name, w?)      save the canvas (no UI) as <out>/<name>.jpg
//   H.png(name)           save the canvas as PNG
//   H.page(name)          save the whole page (with UI) as PNG
//   H.spot(name)          bench.setupSpot
//   H.step(sec, dt?)      advance the simulation
//   H.sleep(ms)
// The script's return value is printed as JSON, followed by console errors.
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
import path from 'node:path';

const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, arr) => (v.startsWith('--') ? [...a, [v.slice(2), arr[i + 1] && !arr[i + 1].startsWith('--') ? arr[i + 1] : true]] : a), []));
const base = args.base || 'http://localhost:5173';
let url = args.url || '/?ch=1';
if (!/nolock/.test(url)) url += (url.includes('?') ? '&' : '?') + 'nolock';
const out = path.resolve(args.out || '.shots');
fs.mkdirSync(out, { recursive: true });
const W = +(args.w || 1440), Hh = +(args.h || 900);
const code = args.run ? fs.readFileSync(args.run, 'utf8') : args.eval || '';

const browser = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: args.headed ? false : 'new',
  args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', `--window-size=${W},${Hh}`, '--mute-audio', '--autoplay-policy=user-gesture-required', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'],
  defaultViewport: { width: W, height: Hh, deviceScaleFactor: +(args.dpr || 1) },
  protocolTimeout: 600000,
});
const page = await browser.newPage();
const logs = [];
page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) logs.push(`${m.type()}: ${m.text().slice(0, 400)}`); else if (args.verbose) console.log('[page]', m.text()); });
page.on('pageerror', (e) => logs.push('pageerror: ' + String(e).slice(0, 400)));
await page.exposeFunction('__save', (name, dataUrl) => {
  const m = /^data:image\/(\w+);base64,(.*)$/.exec(dataUrl);
  const file = path.join(out, name.replace(/[^\w.-]/g, '') + '.' + (m[1] === 'jpeg' ? 'jpg' : m[1]));
  fs.writeFileSync(file, Buffer.from(m[2], 'base64'));
  return file;
});
await page.exposeFunction('__pageshot', async (name) => {
  const file = path.join(out, name.replace(/[^\w.-]/g, '') + '.png');
  await page.screenshot({ path: file });
  return file;
});
// A capture must not be reloaded under its feet: the dev server pushes a reload whenever a source file is
// saved (someone else may be editing). Give Vite's client a socket that never speaks.
await page.evaluateOnNewDocument(() => {
  const WS = window.WebSocket;
  window.WebSocket = function (url, protocols) {
    if (String(protocols || '').startsWith('vite')) return { addEventListener() {}, removeEventListener() {}, send() {}, close() {}, readyState: 0 };
    return protocols === undefined ? new WS(url) : new WS(url, protocols);
  };
  window.WebSocket.prototype = WS.prototype;
  for (const k of ['CONNECTING', 'OPEN', 'CLOSING', 'CLOSED']) window.WebSocket[k] = WS[k];
});
await page.goto(base + url, { waitUntil: 'load' });
let result;
try {
  result = await page.evaluate(async (code, wait) => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    for (let i = 0; i < 400 && !(window.game && window.bench && game.player && game.post); i++) await sleep(50);
    if (wait && /[?&]ch=/.test(location.search)) { for (let i = 0; i < 600 && !game.chapter && !document.querySelector('.load-text')?.textContent.includes('wrong'); i++) await sleep(50); }
    if (wait && game.chapter) await bench.ready(game);
    const grab = (type, q, w) => {
      game.post.render(1 / 60);
      const src = game.renderer.domElement;
      const c = document.createElement('canvas');
      c.width = w || src.width; c.height = Math.round(c.width * src.height / src.width);
      c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
      return c.toDataURL(type, q);
    };
    const H = {
      sleep,
      shot: (name, w) => window.__save(name, grab('image/jpeg', 0.92, w)),
      png: (name, w) => window.__save(name, grab('image/png', 1, w)),
      page: (name) => window.__pageshot(name),
      spot: (name) => bench.setupSpot(game, name),
      step: (sec, dt) => game.step(sec, dt),
    };
    window.H = H;
    const fn = new (Object.getPrototypeOf(async function () {}).constructor)('H', 'game', 'bench', code);
    const r = await fn(H, window.game, window.bench);
    return { r, errs: window.__errs || [] };
  }, code, !args.nowait);
} catch (e) {
  result = { error: String(e).slice(0, 2000) };
}
console.log(JSON.stringify(result, null, 1));
if (logs.length) console.log('CONSOLE:\n' + [...new Set(logs)].slice(0, 30).join('\n'));
await browser.close();
