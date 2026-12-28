// Two of them growing up, in two real windows: what one eats feeds both, a mark shows where the other one is, whoever is at the ship
// alone has the chart and the list, a shark is told of before it comes, and there is a way back to the title.
//   node tools/pair-test.mjs http://localhost:8787
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const base = process.argv[2] || 'http://localhost:8787', out = '.shots/pair', open_ = []; fs.mkdirSync(out, { recursive: true });
process.on('exit', () => { for (const b of open_) { try { b.process().kill(); } catch (e) { /* closed already */ } } });
const launch = async () => { const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', protocolTimeout: 300000, defaultViewport: { width: 960, height: 600 }, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--window-size=960,600', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] }); open_.push(b); return b; };
const page = async (br, url) => { const p = await br.newPage(), errs = []; p.on('pageerror', (e) => errs.push(String(e).slice(0, 260))); await p.goto(url); await p.waitForFunction(() => window.game && game.state === 'title', { timeout: 120000 }); return { p, errs }; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms)); let failed = 0; const check = (n, ok, info = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${info !== '' ? `  (${info})` : ''}`); };
const until = (q, f, ms = 40000, ...a) => q.p.waitForFunction(f, { timeout: ms }, ...a).then(() => true, () => false);
let n = 0; const shot = async (name) => { const i = String(n++).padStart(2, '0'); await Promise.all([A, B].map((q, k) => q.p.screenshot({ path: `${out}/${i}-${name}-${k ? 'b' : 'a'}.jpg`, type: 'jpeg', quality: 86 }))); };
const put = (q, x, y, z, g) => q.p.evaluate((x, y, z, g) => { const P = game.player; if (g !== null) P.growth = g; P.invuln = 0; P.breath = 1; P.health = P.maxHealth; P.placeAt(P.pos.clone().set(x, y, z), Math.PI, 'swim'); P.vel.set(0, 0, 0); game.rig.snap(P); }, x, y, z, g ?? null);
const G = (q) => q.p.evaluate(() => game.player.growth), text = (q, sel) => q.p.evaluate((s) => { const e = document.querySelector(s); return e ? e.textContent : ''; }, sel);
const toasts = (q) => q.p.evaluate(() => { if (!window.__t) { window.__t = []; const u = game.ui, o = u.toast.bind(u); u.toast = (m, k) => { window.__t.push(m); return o(m, k); }; } return window.__t.splice(0); });

const A = await page(await launch(), `${base}/?nolock&mute&q=medium&pid=prA&begin=midday,clear&shell=hibiscus.4.0.natural`); await A.p.click('#togetherBtn'); await until(A, () => game.net.status === 'open');
const link = await A.p.evaluate(() => document.getElementById('coopLink').value), B = await page(await launch(), `${link}&nolock&mute&q=medium&pid=prB&shell=quilt.8.2.natural`); await until(B, () => game.net.status === 'open' && !!game.coop.partner);
// B has the small screen open while A sets out
await B.p.evaluate(() => { game.begins.given = null; document.getElementById('beginBtn').click(); }); await wait(700);
await A.p.evaluate(() => document.getElementById('beginBtn').click()); await until(A, () => game.state === 'play' && game.chapter && !game.frozen, 120000); await wait(800);
const join = [await text(B, '#bgGo'), await text(B, '.bg-line')]; check('the screen says that the other one has begun', /^Join /.test(join[0]), join.join(' / ')); await shot('join');
await B.p.evaluate(() => document.getElementById('bgGo').click()); await until(B, () => game.state === 'play' && game.chapter && !game.frozen, 120000);
await B.p.evaluate(() => { game.idle = 60; }); // (nobody is fetched out of her egg before a whole minute without a key: Chapter.stays)
await A.p.evaluate(() => game.goto(3)); await until(A, () => game.chapterIndex === 3 && !game.frozen); await until(B, () => game.chapterIndex === 3 && !game.frozen); await wait(1500);
for (const q of [A, B]) { await toasts(q); await q.p.evaluate(() => { game.sys.sharks = false; }); }
await put(A, 0, -4, -120, 0.1); await put(B, 5, -4, -120, 0.1); await wait(900);
const eat = (q) => q.p.evaluate(() => game.handleEat({ type: 'crab', zone: 'reef', pos: game.player.pos.clone(), idx: 0 }));
await eat(A); await wait(500); let a = await G(A), b = await G(B); check('a meal of one feeds both', a > 0.12 && Math.abs(a - b) < 0.004, `${a.toFixed(3)} ${b.toFixed(3)}`); check('and she is told once', (await toasts(B)).some((t) => /feeds you both/.test(t)));
await B.p.evaluate(() => { game.player.growth = 0.06; }); await wait(3200); a = await G(A); b = await G(B); check('nobody is left behind', Math.abs(a - b) < 0.01, `${a.toFixed(3)} ${b.toFixed(3)}`);
const mark = (q) => q.p.evaluate(() => { const e = document.querySelector('.mate-tag'); return e && e.classList.contains('on') ? e.textContent : ''; });
check('close together there is no mark', !(await mark(A)) && !(await mark(B)));
await put(B, 60, -5, -170); await wait(900); let m = [await mark(A), await mark(B)]; check('far apart there is one in both windows', m.every((t) => /\d+ m$/.test(t)), m.join(' / ')); await shot('mark');
await A.p.evaluate(() => { const P = game.player; P.placeAt(P.pos, 0, 'swim'); game.rig.snap(P); }); await wait(700); await shot('mark-behind');
// the ship
const W = await A.p.evaluate(() => { const w = game.wreck.rooms[0].center; const s = game.hunt; return [s.wreck.group ? 0 : 0, w.x, w.y, w.z]; });
await A.p.evaluate(() => { game.player.growth = 0.3; }); await put(A, W[1] + 14, -14, W[3] + 6, 0.3); await wait(1800);
const roles = (q) => q.p.evaluate(() => [game.hunt.state, game.hunt.hasChart, game.hunt.hasList].join()); let r = [await roles(A)]; check('alone at the ship she has the chart and the list', r[0] === 'hunt,true,true', r[0]); await shot('ship-alone');
await put(B, W[1] + 18, -14, W[3] + 6, 0.3); await wait(1800); r = [await roles(A), await roles(B)]; check('both there: one each', r[0] !== r[1] && r.every((x) => /true/.test(x) && /false/.test(x)), r.join(' / ')); await shot('ship-both');
// a shark
await put(A, 0, -4, -200, 0.2); await put(B, 10, -4, -200, 0.2); await wait(700); for (const q of [A, B]) { await toasts(q); await q.p.evaluate(() => { game.sys.sharks = true; }); }
for (const q of [A, B]) await q.p.evaluate(() => { const s = game.sharks.find((x) => x.T.dmg === 28); s.pos.set(-4, -4, -186); s.home && s.home.set(-4, -4, -186); s.cool = 0; s.state = 'patrol'; s.stateT = 0; window.__log = []; const f = () => { const e = document.querySelector('.fin-tag'); window.__log.push([performance.now(), s.state, s.prey, !!(e && e.classList.contains('on')), +s.pos.distanceTo(game.player.pos).toFixed(1)]); if (window.__log.length < 900) requestAnimationFrame(f); }; f(); });
await wait(1500); await shot('shark'); await wait(4500); const ta = await toasts(A), tb = await toasts(B), all = ta.concat(tb).join(' | '); check('a shark is told of in both windows', /has seen her/.test(all) && /is after/.test(all), all);
const log = await A.p.evaluate(() => window.__log), first = log.find((l) => l[1] === 'stalk'), rush = log.find((l) => l[1] === 'charge'); check('and seconds before it comes', first && (!rush || rush[0] - first[0] > 1700), first ? `${rush ? ((rush[0] - first[0]) / 1000).toFixed(1) : 'no rush'} s` : 'never'); check('with a fin to show from where', log.some((l) => l[3]) || (await B.p.evaluate(() => !!document.querySelector('.fin-tag'))));
// the way back to the title
await B.p.evaluate(() => { game.pause(); }); await wait(300); await shot('pause'); await B.p.evaluate(() => { const b = document.getElementById('titleBtn'); b.click(); }); check('it asks once more', /again/.test(await text(B, '#titleBtn')));
await Promise.all([B.p.waitForNavigation({ timeout: 20000 }), B.p.evaluate(() => { document.getElementById('titleBtn').click(); })]); check('and then she is at the title, in the same room', await until(B, () => window.game && game.state === 'title' && game.net.status === 'open', 60000), await B.p.evaluate(() => location.search));
const errs = A.errs.concat(B.errs); check('no page errors', !errs.length, errs.slice(0, 3).join(' | ')); console.log(failed ? `${failed} FAILED` : 'ALL PASS'); process.exit(failed ? 1 : 0);
