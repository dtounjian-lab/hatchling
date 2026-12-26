// Playing again, together, in real time: out of a life back to the title, a new life (it begins at the egg, and the one still on the title is told),
// one egg to a turtle, back again, and a game that takes both along.
//   node tools/turn.mjs node tools/again-test.mjs http://localhost:8787
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const base = process.argv[2] || 'http://localhost:8787', out = '.shots/again', open_ = []; fs.mkdirSync(out, { recursive: true });
process.on('exit', () => { for (const b of open_) { try { b.process().kill(); } catch (e) { /* closed already */ } } });
const wait = (ms) => new Promise((r) => setTimeout(r, ms)); let failed = 0; const check = (n, ok, info = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${info !== '' ? `  (${info})` : ''}`); };
const page = async (url) => {
  const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', protocolTimeout: 300000, defaultViewport: { width: 960, height: 600 }, args: ['--mute-audio', '--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] }); open_.push(b);
  const p = await b.newPage(), errs = []; p.on('pageerror', (e) => errs.push(String(e).slice(0, 260))); p.on('dialog', (d) => d.accept()); await p.goto(url); return { p, errs };
};
const until = (q, f, ms = 90000, ...a) => q.p.waitForFunction(f, { timeout: ms }, ...a).then(() => true, () => false);
const title = (q) => until(q, () => window.game && game.state === 'title' && game.ready !== false, 120000), playing = (q, i) => until(q, (i) => game.state === 'play' && game.chapterIndex === i && !game.frozen, 120000, i);
let n = 0; const shot = async (k) => { const i = String(n++).padStart(2, '0'); for (const [q, w] of [[A, 'a'], [B, 'b']]) await q.p.screenshot({ path: `${out}/${i}-${k}-${w}.jpg`, type: 'jpeg', quality: 84 }); };
const see = (q) => q.p.evaluate(() => ({ state: game.state, ch: game.chapterIndex, frozen: !!game.frozen, t: +game.time.toFixed(1), begin: document.getElementById('beginBtn').textContent, status: document.getElementById('coopStatus').textContent, play: game.play && game.play.phase, on: !!(game.play && game.play.on) }));
const home = async (q) => { await Promise.all([q.p.waitForNavigation({ timeout: 60000 }), q.p.evaluate(async () => { const b = document.getElementById('titleBtn'); b.click(); await new Promise((r) => setTimeout(r, 300)); b.click(); })]); };
const A = await page(`${base}/?mute&q=low`); await title(A); await A.p.evaluate(() => document.getElementById('togetherBtn').click()); await until(A, () => game.net.status === 'open');
const B = await page(await A.p.evaluate(() => document.getElementById('coopLink').value)); await title(B); await until(B, () => game.net.status === 'open' && !!game.coop.partner);
for (const [q, s] of [[A, 'Pepper'], [B, 'Olive']]) await q.p.evaluate((s) => { document.getElementById('turtleName').value = s; game.quality.setMode && 0; }, s);
const begin = (q) => q.p.evaluate(() => { document.getElementById('beginBtn').click(); if (game.state === 'title') document.getElementById('bgGo').click(); });
await begin(A); await playing(A, 0); check('the other one is told on the title screen', await until(B, () => /^Join /.test(document.getElementById('beginBtn').textContent), 6000), JSON.stringify(await see(B)));
await wait(400); await shot('told'); await begin(B); check('and joins her in the egg', await playing(B, 0)); await wait(5500); await shot('egg');
const seen = (q) => q.p.evaluate(() => { const r = game.players.find((p) => p.remote); return [!!game.inEgg, r && r.model.group.visible]; }); const e = [await seen(A), await seen(B)]; check('one egg to a turtle: nobody lies across the lens', e.every((x) => x[0] && !x[1]), JSON.stringify(e));
await A.p.evaluate(() => game.goto(3)); check('growing up, both', await playing(A, 3) && await playing(B, 3)); await wait(5000); await shot('grow');
await home(A); await wait(1500); await home(B); await title(A); await title(B); await until(A, () => game.net.status === 'open' && !!game.coop.partner); await until(B, () => game.net.status === 'open' && !!game.coop.partner); await wait(2500); await shot('title'); check('back on the title nobody is told to join', (await see(A)).begin === 'Begin her life' && (await see(B)).begin === 'Begin her life', JSON.stringify([await see(A), await see(B)]));
await begin(A); const ok = await playing(A, 0); check('a new life begins at the egg', ok, JSON.stringify(await see(A))); check('told again', await until(B, () => /^Join /.test(document.getElementById('beginBtn').textContent), 6000)); await begin(B); check('and she comes along', await playing(B, 0), JSON.stringify(await see(B)));
await home(A); await wait(1200); await home(B); await title(A); await title(B); await until(A, () => game.net.status === 'open' && !!game.coop.partner); await until(B, () => game.net.status === 'open' && !!game.coop.partner); await wait(1500);
const press = (q, re) => q.p.evaluate((s) => { const b = [...document.querySelectorAll('button')].find((x) => x.offsetParent && new RegExp(s).test(x.textContent)); if (b) b.click(); return !!b; }, re);
await press(B, '^\\s*Games'); await wait(1200); check('a game from the title', await press(B, 'River race')); const run = (q) => until(q, () => game.state === 'play' && game.play && game.play.phase === 'run', 60000); check('takes both into the round', await run(B) && await run(A), JSON.stringify([await see(A), await see(B)])); await wait(4000); await shot('race');
const t0 = [await see(A), await see(B)]; await wait(1500); const t1 = [await see(A), await see(B)]; check('time goes on in both', t1.every((x, i) => x.t > t0[i].t), `${t0.map((x) => x.t)} ${t1.map((x) => x.t)}`);
await home(A); await wait(1200); await home(B); await title(A); await title(B); await until(A, () => game.net.status === 'open' && !!game.coop.partner); await until(B, () => game.net.status === 'open' && !!game.coop.partner); await wait(1500);
await begin(A); check('after a game, a new life at the egg', await playing(A, 0), JSON.stringify(await see(A))); check('the other one is told', await until(B, () => /^Join /.test(document.getElementById('beginBtn').textContent), 6000), JSON.stringify(await see(B))); await begin(B); check('and comes along', await playing(B, 0), JSON.stringify(await see(B)));
const u0 = [await see(A), await see(B)]; await wait(2000); const u1 = [await see(A), await see(B)]; check('and time goes on in both', u1.every((x, i) => x.t > u0[i].t + 1), `${u0.map((x) => x.t)} ${u1.map((x) => x.t)}`); await shot('life after a game');
check('no page errors', !A.errs.length && !B.errs.length, [...A.errs, ...B.errs].slice(0, 3).join(' | ')); console.log(failed ? `${failed} FAILED` : 'ALL PASS'); process.exit(failed ? 1 : 0);
