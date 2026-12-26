// The games for two, in real Chrome windows. What it checks is the frame around them (src/play/play.js): picked on the title
// screen by one, both go; the same moment of "go"; the same result; R again; one leaves and the other finishes alone.
//   npx vite build && (npx wrangler dev -c wrangler.next.jsonc --port 8787 &) && node tools/play-test.mjs http://localhost:8787 race
//   ... <base> <id of the game> [pair|solo|all] [--shots dir] [--show "expression"]
// The turtles are steered by window.game.play.cur.robot(dt) if the game has one (a crude player, for tests only).
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const base = process.argv[2], id = process.argv[3], part = /^(pair|solo|all)$/.test(process.argv[4] || '') ? process.argv[4] : 'all';
const shots = arg('shots', `.shots/play-${id}`); fs.mkdirSync(shots, { recursive: true });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
const check = (name, ok, info = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${info !== '' ? '  (' + info + ')' : ''}`); };
const open_ = []; // (every browser this test opens is closed with it, also when it fails)
process.on('exit', () => { for (const b of open_) { try { b.process().kill(); } catch (e) { /* closed already */ } } });
const launch = async () => { const b = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new',
  args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--window-size=1200,750', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'],
  defaultViewport: { width: 1200, height: 750 }, protocolTimeout: 600000,
}); open_.push(b); return b; };
const open = async (br, url) => { const p = await br.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(String(e).slice(0, 220))); p.on('console', (m) => { if (m.type() === 'error' && !/favicon|404/.test(m.text())) errs.push(m.text().slice(0, 220)); }); await p.goto(url); return { p, errs }; };
const phase = (q, ph, ms = 90000) => q.p.waitForFunction((x) => window.game && game.play && game.play.phase === x, { timeout: ms }, ph).then(() => true, () => false);
// (the card with the result: some games show something first, the tooth beds lay both teeth on a slate)
const carded = async (q) => { await wait(4500); await q.p.waitForFunction(() => document.querySelector('.play-end.show h2')?.textContent, { timeout: 25000 }).then(() => wait(600), () => 0); };
const st = (q) => q.p.evaluate(() => { const L = game.play; return { phase: L.phase, n: L.n, seed: L.seed, t: L.t, t0: L.t0, pair: L.pair, lead: L.lead, me: L.me, id: L.cur && L.cur.constructor.meta.id, res: L.res, card: document.querySelector('.play-end.show h2')?.textContent || '', tally: document.querySelector('.pe-tally')?.textContent || '' }; });
const shot = (q, n) => q.p.screenshot({ path: `${shots}/${n}.jpg`, type: 'jpeg', quality: 82 });
const robot = (q) => q.p.evaluate(() => { if (window.__r) return; let was = performance.now(); window.__r = setInterval(() => { const now = performance.now(), L = game.play; if (L.cur && L.cur.robot && (L.phase === 'run' || L.phase === 'count')) L.cur.robot((now - was) / 1000); was = now; }, 50); });

if (part !== 'pair') {
  const br = await launch(), a = await open(br, `${base}/?ch=8&play=${id}&nolock&mute&q=${arg('q', 'medium')}`);
  check('alone: it starts', await phase(a, 'count')); await wait(900); await shot(a, 'solo-0-intro');
  await robot(a);
  check('alone: go', await phase(a, 'run', 20000));
  for (let i = 1; i <= 3; i++) { await wait(6000); if ((await st(a)).phase === 'run') await shot(a, `solo-${i}`); }
  const done = await phase(a, "end", 240000); await carded(a); await shot(a, 'solo-9-end');
  let s = await st(a); check('alone: it ends, with a card', done && !!s.card, s.card);
  await a.p.keyboard.press('KeyR');
  check('alone: R plays again', await phase(a, 'run', 20000)); s = await st(a); check('alone: a new round', s.n === 2, s.n);
  await a.p.evaluate(() => game.play.quit()); await wait(600);
  check('alone: out of the game, back to the sea', (await st(a)).phase === 'off' && await a.p.evaluate(() => !document.body.classList.contains('playing') && game.sys.food === true && game.player.mod === 1 && !game.player.fair && game.player.visible));
  check('alone: no errors', !a.errs.length, a.errs.join(' | ')); await br.close();
}
if (part !== 'solo') {
  const A = await launch(), B = await launch(), room = 'play' + Math.random().toString(36).slice(2, 8), q = arg('q', 'low');
  const a = await open(A, `${base}/?nolock&mute&q=${q}&room=${room}&pid=alpha`), b = await open(B, `${base}/?nolock&mute&q=${q}&room=${room}&pid=bravo`);
  for (const [x, nm] of [[a, 'Devon'], [b, 'Christine']]) { await x.p.waitForFunction(() => window.game && game.state === 'title' && game.net.status === 'open', { timeout: 120000 }); await x.p.evaluate((n) => { const e = document.getElementById('turtleName'); e.value = n; game.coop.rename(); }, nm); }
  await a.p.waitForFunction(() => game.net.peers.size === 1, { timeout: 30000 }); await wait(800); await shot(a, 'title');
  await a.p.evaluate((x) => game.play.fromTitle(x), id);
  const ok = await Promise.all([phase(a, 'count', 150000), phase(b, 'count', 150000)]);
  check('one picks on the title screen, both are in it', ok[0] && ok[1]);
  let sa = await st(a), sb = await st(b); await wait(700); await shot(a, 'pair-0-a'); await shot(b, 'pair-0-b');
  check('the same round for both', sa.n === sb.n && sa.seed === sb.seed && sa.pair && sb.pair && sa.lead !== sb.lead && Math.abs(sa.t0 - sb.t0) < 1, JSON.stringify([sa.n, sb.n, sa.pair, sb.pair]));
  await robot(a); await robot(b);
  await phase(a, 'run', 20000); await phase(b, 'run', 20000);
  const [ta, tb] = await Promise.all([a.p.evaluate(() => game.play.now() - game.play.t0 - game.play.t * 1000), b.p.evaluate(() => game.play.now() - game.play.t0 - game.play.t * 1000)]);
  check('both on the round\'s clock', Math.abs(ta) < 120 && Math.abs(tb) < 120, `${Math.round(ta)} ms, ${Math.round(tb)} ms`);
  for (let i = 1; i <= 4; i++) { await wait(6500); if ((await st(a)).phase === 'run') { await shot(a, `pair-${i}-a`); await shot(b, `pair-${i}-b`); } }
  const e = await Promise.all([phase(a, 'end', 300000), phase(b, "end", 300000)]); await Promise.all([carded(a), carded(b)]);
  sa = await st(a); sb = await st(b); await shot(a, 'pair-9-a'); await shot(b, 'pair-9-b');
  check('it ends in both, the same way', e[0] && e[1] && JSON.stringify(sa.res) === JSON.stringify(sb.res) && !!sa.card && !!sb.card, `${sa.card} / ${sb.card}`);
  check('the tally is the room\'s', !!sa.tally && sa.tally.length === sb.tally.length, sa.tally);
  // again: both press at the same moment
  await Promise.all([a.p.keyboard.press('KeyR'), b.p.keyboard.press('KeyR')]);
  await Promise.all([phase(a, 'run', 30000), phase(b, 'run', 30000)]); sa = await st(a); sb = await st(b);
  check('R in both at once is one new round', sa.phase === 'run' && sb.phase === 'run' && sa.seed === sb.seed && sa.n === sb.n, JSON.stringify([sa.phase, sb.phase, sa.n, sb.n]));
  const stale = (x) => x.p.evaluate(() => game.play.endCard.classList.contains('show') || game.play.cardUp);
  check('the last round\'s card is gone in both', !(await stale(a)) && !(await stale(b)));
  // one of them goes
  await wait(1500); await b.p.evaluate(() => game.play.quit()); await wait(900); sa = await st(a);
  check('one leaves, the other plays on alone', sa.phase === 'run' && !sa.pair && sa.lead, sa.phase);
  await wait(2500); await shot(a, 'left-a');
  const fin = await phase(a, "end", 240000); await carded(a); sa = await st(a); check('and finishes', fin && !!sa.card, sa.card);
  // she comes back in from the free sea with T
  await b.p.keyboard.press('KeyT'); await wait(500); await shot(b, 'pick'); await b.p.evaluate((x) => document.querySelector(`.pp-t[data-id="${x}"] kbd`).textContent, id).then((n) => b.p.keyboard.press(/\d/.test(n) ? `Digit${n}` : `Key${n}`));
  await Promise.all([phase(a, 'run', 30000), phase(b, 'run', 30000)]); sa = await st(a); sb = await st(b);
  check('T and a number: both are in a new round', sa.pair && sb.pair && sa.seed === sb.seed && sa.phase === 'run' && sb.phase === 'run', JSON.stringify([sa.phase, sb.phase, sa.pair, sb.pair]));
  check('no errors', !a.errs.length && !b.errs.length, [...a.errs, ...b.errs].join(' | ')); await A.close(); await B.close();
}
console.log(failed ? `${failed} FAILED` : 'ALL PASS'); process.exit(failed ? 1 : 0);
