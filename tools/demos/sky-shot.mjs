// Headless captures of the sky spike (tools/demos/sky.html) in Chrome with the real GPU
// (ANGLE on Metal), silent. Frames go to .shots/sky/ by default.
//
//   node tools/demos/sky-shot.mjs --eval "await demo.setDate('2026-09-26T16:30:00Z'); await S.settle(); await S.shot('noon')"
//   node tools/demos/sky-shot.mjs --run my-sequence.js --out .shots/sky --url "?q=medium"
//
// In the page script: `demo` (window.demo) and helpers `S`:
//   S.shot(name, width = 1000)   save the canvas as <out>/<name>.jpg, scaled to width
//   S.png(name)                  save the canvas at full size as PNG
//   S.settle(frames = 90)        render frames until clouds, shadows and the sky cube have converged
//   S.sleep(ms)
// The script's return value is printed as JSON, followed by console errors and warnings.
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
import path from 'node:path';

const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, arr) => (v.startsWith('--') ? [...a, [v.slice(2), arr[i + 1] && !arr[i + 1].startsWith('--') ? arr[i + 1] : true]] : a), []));
const base = args.base || 'http://localhost:5173';
const url = base + '/tools/demos/sky.html' + (typeof args.url === 'string' ? args.url : '');
const out = path.resolve(args.out || '.shots/sky');
fs.mkdirSync(out, { recursive: true });
const W = +(args.w || 1440), H = +(args.h || 900);
const code = args.run ? fs.readFileSync(args.run, 'utf8') : args.eval || 'return demo.info()';

const browser = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: 'new',
  args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', `--window-size=${W},${H}`, '--mute-audio', '--autoplay-policy=user-gesture-required', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'],
  defaultViewport: { width: W, height: H, deviceScaleFactor: +(args.dpr || 1) },
  protocolTimeout: 900000,
});
const page = await browser.newPage();
const logs = [];
page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) logs.push(`${m.type()}: ${m.text().slice(0, 600)}`); else if (args.verbose) console.log('[page]', m.text()); });
page.on('pageerror', (e) => logs.push('pageerror: ' + String(e).slice(0, 600)));
await page.exposeFunction('__save', (name, dataUrl) => {
  const m = /^data:image\/(\w+);base64,(.*)$/.exec(dataUrl);
  const file = path.join(out, name.replace(/[^\w.-]/g, '') + '.' + (m[1] === 'jpeg' ? 'jpg' : m[1]));
  fs.writeFileSync(file, Buffer.from(m[2], 'base64'));
  return file;
});
await page.goto(url, { waitUntil: 'load' });
let result;
try {
  result = await page.evaluate(async (code) => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    for (let i = 0; i < 600 && !window.demo; i++) await sleep(50);
    if (!window.demo) throw new Error('window.demo never appeared (module failed to load?)');
    const stats = await demo.ready;
    const S = {
      sleep,
      settle: (frames = 90) => demo.settle(frames),
      shot: (name, width = 1000) => window.__save(name, demo.grab('image/jpeg', 0.92, width)),
      png: (name) => window.__save(name, demo.grab('image/png', 1, 0)),
    };
    window.S = S;
    const fn = new (Object.getPrototypeOf(async function () {}).constructor)('S', 'demo', code);
    const r = await fn(S, window.demo);
    return { r, stats, errors: demo.stats.errors };
  }, code);
} catch (e) {
  result = { error: String(e).slice(0, 3000) };
}
console.log(JSON.stringify(result, null, 1));
if (logs.length) console.log('CONSOLE:\n' + [...new Set(logs)].slice(0, 40).join('\n'));
await browser.close();
