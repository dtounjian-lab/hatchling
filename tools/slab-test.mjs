// "Trust me", round after round, two crude players against each other: how long, who wins, how often somebody lets go.
//   node tools/turn.mjs node tools/slab-test.mjs http://localhost:8787 [rounds]
import puppeteer from 'puppeteer-core';
const base = process.argv[2], rounds = +(process.argv[3] || 6), wait = (ms) => new Promise((r) => setTimeout(r, ms)), open_ = [];
process.on('exit', () => { for (const b of open_) { try { b.process().kill(); } catch (e) { /* closed */ } } });
const open = async (pid, room) => { const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--window-size=640,400', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], defaultViewport: { width: 640, height: 400 } }); open_.push(b);
  const p = await b.newPage(); p.errs = []; p.on('pageerror', (e) => p.errs.push(String(e).slice(0, 200))); p.on('console', (m) => { if (m.type() === 'error' && !/favicon|404/.test(m.text())) p.errs.push(m.text().slice(0, 200)); }); await p.goto(`${base}/?nolock&mute&q=low&room=${room}&pid=${pid}`); await p.waitForFunction(() => window.game && game.state === 'title' && game.net.status === 'open', { timeout: 120000 }); return p; };
const room = 'slab' + Math.random().toString(36).slice(2, 8), a = await open('alpha', room), b = await open('bravo', room), T = [];
for (const [p, n] of [[a, 'Devon'], [b, 'Christine']]) await p.evaluate((n) => { const e = document.getElementById('turtleName'); e.value = n; game.coop.rename(); let was = performance.now(); setInterval(() => { const t = performance.now(), L = game.play; if (L.phase === 'run' && L.cur) L.cur.robot((t - was) / 1000); was = t; }, 50); }, n);
await wait(900); await a.evaluate(() => game.play.fromTitle('slab'));
for (let i = 1; i <= rounds; i++) {
  await Promise.all([a, b].map((p) => p.waitForFunction((n) => game.play.phase === 'end' && game.play.n === n && game.play.cardUp, { timeout: 300000 }, i)));
  const [x, y] = await Promise.all([a, b].map((p) => p.evaluate(() => ({ r: game.play.res, t: +game.play.t.toFixed(1), card: game.play.endCard.querySelector('h2').textContent + ' / ' + game.play.endCard.querySelector('.pe-sub').textContent })))); T.push(x);
  console.log(`${JSON.stringify(x.r) === JSON.stringify(y.r) && x.card === y.card ? 'same' : 'DIFFERENT'}  ${x.t} s  ${x.card}  ${x.r.pts.join(' : ')}  together ${x.r.both} of ${x.r.all}  let go ${x.r.let.join(' : ')}`);
  if (i < rounds) { await wait(500); await a.keyboard.press('KeyR'); }
}
console.log(`errors: ${[...a.errs, ...b.errs].join(' | ') || 'none'}`); for (const p of [a, b]) await p.browser().close(); process.exit(0);
