// What a frame costs the graphics chip, tier by tier and size by size, so that a weaker one can be worked out from it:
//   node tools/turn.mjs node tools/cost.mjs http://localhost:8787
// Prints milliseconds a frame (timer queries where the browser has them, else drawn and waited for) and what the speed check says here.
import puppeteer from 'puppeteer-core';
const base = process.argv[2] || 'http://localhost:8787';
const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', protocolTimeout: 600000, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'] });
const PRETEND = () => { const P = WebGL2RenderingContext.prototype, gp = P.getParameter; P.getParameter = function (k) { return k === 0x9246 ? 'some chip' : gp.call(this, k); }; };
try {
  for (const [q, W, H, d] of [['low', 683, 384, 1], ['low', 1366, 768, 1], ['low', 1920, 1080, 1], ['medium', 1366, 768, 1], ['medium', 1920, 1080, 1], ['high', 1920, 1080, 1], ['high', 1728, 1000, 2]]) {
    const p = await b.newPage(); await p.setViewport({ width: W, height: H, deviceScaleFactor: d }); await p.evaluateOnNewDocument(PRETEND);
    if (q === 'low' && W === 683) { await p.goto(`${base}/?mute&nolock`); await p.waitForFunction(() => window.game && game.quality && game.quality.gpu, { timeout: 100000 }); console.log('speed check: ' + await p.evaluate(() => `${game.quality.gpu.ms && game.quality.gpu.ms.toFixed(3)} ms, ${game.quality.auto}`)); }
    await p.goto(`${base}/?ch=3&nolock&mute&fresh&q=${q}`);
    await p.waitForFunction(() => window.game && window.bench && game.chapter && !game.frozen, { timeout: 200000 });
    const r = await p.evaluate(async () => {
      const out = {};
      for (const s of ['seaSchool', 'seaBarracuda', 'wreckApproach', 'seaBaitBall']) { await bench.setupSpot(game, s); await new Promise((x) => setTimeout(x, 300)); const m = await bench.measure(game, 12); out[s] = Object.fromEntries(Object.entries(m).filter(([, v]) => typeof v === 'number').map(([k, v]) => [k, +v.toFixed(2)])); }
      return { w: game.renderer.domElement.width, h: game.renderer.domElement.height, out };
    });
    console.log(q, r.w, 'x', r.h, JSON.stringify(r.out)); await p.close();
  }
} catch (e) { console.log('failed: ' + String(e).slice(0, 300)); }
await b.close();
