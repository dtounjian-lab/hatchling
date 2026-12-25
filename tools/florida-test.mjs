// The hour and weather of Casey Key, in real Chrome windows: one sky for both, a night chosen by one, games in good light, rain, no net.
//   node tools/turn.mjs node tools/florida-test.mjs <base with a room server>
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const base = process.argv[2], out = '.shots/florida'; fs.mkdirSync(out, { recursive: true });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
const check = (name, ok, info = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${info !== '' ? '  (' + (typeof info === 'string' ? info : JSON.stringify(info)) + ')' : ''}`); };
const open_ = []; process.on('exit', () => { for (const b of open_) { try { b.process().kill(); } catch (e) { /* closed already */ } } });
const launch = async () => { const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new',
  args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--window-size=720,450', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], defaultViewport: { width: 720, height: 450 }, protocolTimeout: 300000 }); open_.push(b); return b; };
const errs = [];
const open = async (b, url, before) => { const p = await b.newPage(); p.on('pageerror', (e) => errs.push(String(e).slice(0, 200))); p.on('console', (m) => { if (m.type() === 'error' && !/favicon|404|ERR_FAILED/.test(m.text())) errs.push(m.text().slice(0, 200)); }); if (before) await before(p); await p.goto(url, { waitUntil: 'load' }); return p; };
const at = (p, f, ms = 120000) => p.waitForFunction(f, { timeout: ms }).then(() => true, () => false);
const sky = (p) => p.evaluate(() => { const F = game.today.florida, S = game.skyClock.now; return { state: game.state, at: game.skyClock.label(), ms: game.skyClock.ms ?? game.skyClock.t ?? 0, el: +S.sunEl.toFixed(1), moon: +S.moonEl.toFixed(1), type: game.skyfx.skyType, night: F.night, sea: game.atmos.nightSea, list: game.today.missions.length, chapter: (document.getElementById('hudChapter') || {}).textContent || '', rain: F.rain.on, seen: F.rain.mesh.visible, w: F.w }; });
const sea = () => window.game && game.state === 'play' && game.chapterIndex === 8 && game.chapter && !game.frozen;
const title = () => window.game && game.state === 'title' && document.querySelector('.today-night');

// ---- alone: the title's button, a game out of the night, and back to the title
{ const b = await launch(), p = await open(b, `${base}/?nolock&mute&q=low&florida=2026-12-25T02:00Z,0,5,60`);
  await at(p, title); await wait(1500);
  check('the title says what it is like there', /60°/.test(await p.evaluate(() => document.querySelector('.sky-now')?.textContent || '')));
  await p.evaluate(() => document.querySelector('.today-night').click());
  check('Night swim: she is at sea', await at(p, sea)); await wait(1500); let s = await sky(p);
  check('it is night, with no list', s.night && s.sea && s.el < -8 && s.list === 0, s);
  await p.evaluate(() => game.play.propose('race')); await at(p, () => ['count', 'run'].includes(game.play.phase)); await wait(1500); s = await sky(p);
  check('a game out of the night is in good light', !s.night && !s.sea && s.el >= 24, s);
  await p.evaluate(() => game.play.quit()); await wait(1200); s = await sky(p);
  check('and afterwards it stays day', s.state === 'play' && s.el >= 24 && !s.sea, s);
  await p.evaluate(() => game.today.leave()); check('back to the title', await at(p, title)); await wait(500); s = await sky(p); check('and the night is not left lying about', !s.sea && !s.night && !s.rain, s);
  await p.evaluate(() => document.querySelector('.today-go').click()); await at(p, sea); await wait(1500); s = await sky(p); check('by day: the end of the afternoon, since it is dark there', !s.night && s.el > 2 && s.el < 16 && s.list === 3, s);
  await p.close();
  const r = await open(b, `${base}/?ch=8&nolock&mute&q=low&florida=2026-08-04T19:20Z,95,95,84`); await at(r, sea);
  await r.evaluate(() => { const P = game.player; P.placeAt(P.pos.clone().set(0, -0.2, -200), Math.PI, 'swim'); game.rig.snap(P); }); await wait(2500); s = await sky(r); check('rain falls above the water', s.rain && s.seen, s);
  await r.evaluate(() => { const P = game.player; P.placeAt(P.pos.clone().set(0, -9, -200), Math.PI, 'swim'); game.rig.snap(P); }); await wait(2500); s = await sky(r); check('and not under it', s.rain && !s.seen);
  await r.close();
  // the service does not answer, or answers nonsense: the outing goes on
  for (const [nm, f] of [['nothing', (q) => q.abort()], ['nonsense', (q) => q.respond({ status: 200, contentType: 'application/json', body: '{"f":"warm"}' })]]) {
    const q = await open(b, `${base}/?ch=8&nolock&mute&q=low`, async (x) => { await x.setRequestInterception(true); x.on('request', (y) => (y.url().includes('/room/weather') ? f(y) : y.continue())); });
    const ok = await at(q, sea); await wait(800); s = await sky(q); check(`the weather service says ${nm}: she is at sea all the same`, ok && s.w === null, s.type); await q.close();
  }
  await b.close(); }

// ---- two of them, in two time zones: the one who was there first has the sky
{ const A = await launch(), B = await launch(), room = 'fl' + Math.random().toString(36).slice(2, 8);
  const a = await open(A, `${base}/?nolock&mute&q=low&room=${room}&pid=alpha&florida=2026-12-25T02:00Z,2,60,58`), b = await open(B, `${base}/?nolock&mute&q=low&room=${room}&pid=bravo&florida=2026-08-04T17:00Z,61,95,84`);
  for (const p of [a, b]) await at(p, () => window.game && game.state === 'title' && game.net.status === 'open');
  await at(a, () => game.net.peers.size === 1); await wait(800);
  await a.evaluate(() => document.querySelector('.today-night').click());
  const ok = await Promise.all([at(a, sea), at(b, sea)]); await wait(2500); let x = await sky(a), y = await sky(b);
  check('one presses Night swim: both are at sea by night', ok[0] && ok[1] && x.night && y.night && x.sea && y.sea, [x.at, y.at]);
  check('the same sky', x.type === y.type && Math.abs(x.el - y.el) < 1 && Math.abs(x.moon - y.moon) < 1, [x.type, y.type, x.el, y.el]);
  await a.screenshot({ path: `${out}/pair-a.jpg`, type: 'jpeg' }); await b.screenshot({ path: `${out}/pair-b.jpg`, type: 'jpeg' });
  await b.evaluate(() => game.play.propose('race')); await Promise.all([a, b].map((p) => at(p, () => ['count', 'run'].includes(game.play.phase)))); await wait(2500); x = await sky(a); y = await sky(b);
  check('a game: good light for both', x.el >= 24 && y.el >= 24 && !x.sea && !y.sea && Math.abs(x.el - y.el) < 1, [x.el, y.el, x.sea, y.sea]);
  await A.close(); await wait(3000); y = await sky(b); check('one leaves: the other swims on', y.state === 'play', y.state);
  await B.close(); }
check('no errors', !errs.length, errs.slice(0, 5).join(' | '));
console.log(failed ? `${failed} FAILED` : 'ALL PASS'); process.exit(failed ? 1 : 0);
