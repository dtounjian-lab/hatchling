// Her shell, her way, for two real windows: a design made on one title screen is worn on the other one's sea, a change arrives too,
// nothing hitches when it is hung, and a daughter has part of what her mother wore.   node tools/paint-test.mjs http://localhost:8787
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const base = process.argv[2] || 'http://localhost:8787', open_ = []; process.on('exit', () => { for (const b of open_) { try { b.process().kill(); } catch (e) { /* closed already */ } } });
const launch = async () => { const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', protocolTimeout: 300000, defaultViewport: { width: 900, height: 600 }, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--window-size=900,600', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] }); open_.push(b); return b; };
const page = async (br, url) => { const p = await br.newPage(), errs = []; p.on('pageerror', (e) => errs.push(String(e).slice(0, 200))); await p.goto(url); await p.waitForFunction(() => window.game && game.state === 'title', { timeout: 120000 }); return { p, errs }; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms)); let failed = 0; const check = (n, ok, info = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${info ? `  (${info})` : ''}`); };
const A = await launch(), B = await launch(), a = await page(A, `${base}/?nolock&mute&q=medium&pid=ptA&begin=midday,clear`);
await a.p.click('#shellBtn'); await wait(600); await a.p.click('[data-p=hibiscus]'); await a.p.click('[data-f=pearl]'); await wait(300); await a.p.keyboard.press('Escape'); await wait(300);
check('the button on the title says what she wears', (await a.p.evaluate(() => document.getElementById('shellName').textContent)) === 'Hibiscus');
await a.p.click('#togetherBtn'); await a.p.waitForFunction(() => game.net.status === 'open', { timeout: 60000 });
const link = await a.p.evaluate(() => document.getElementById('coopLink').value); await a.p.evaluate(() => document.getElementById('beginBtn').click()); await a.p.waitForFunction(() => game.state === 'play' && game.chapter && !game.frozen, { timeout: 120000 });
await a.p.evaluate(() => game.goto(3)); await a.p.waitForFunction(() => game.chapterIndex === 3 && !game.frozen, { timeout: 60000 });
// (she is swimming already when the other one comes: how long the longest frame is while the new shell is hung)
const b = await page(B, `${link}&nolock&mute&q=medium&pid=ptB&shell=quilt.8.2.gold`); await b.p.waitForFunction(() => game.net.status === 'open', { timeout: 60000 });
await a.p.evaluate(() => { window.__m = [0]; let l = performance.now(); const f = (t) => { window.__m[0] = Math.max(window.__m[0], t - l); l = t; if (!window.__end) requestAnimationFrame(f); }; requestAnimationFrame(f); });
await b.p.evaluate(() => document.getElementById('beginBtn').click()); await b.p.waitForFunction(() => game.state === 'play' && game.chapter && !game.frozen && game.chapterIndex === 3, { timeout: 120000 });
await a.p.waitForFunction(() => { const o = game.players.find((p) => p.remote); return o && o.model.design && o.model.design.p === 'quilt'; }, { timeout: 30000 }).catch(() => {}); await wait(1500);
const at = await a.p.evaluate(() => { window.__end = 1; const o = game.players.find((p) => p.remote); return { d: o && o.model.design, worst: Math.round(window.__m[0]) }; });
check('who is out there sees the shell of whoever joins', at.d && at.d.p === 'quilt' && at.d.f === 'gold', JSON.stringify(at));
const bt = await b.p.evaluate(() => { const o = game.players.find((p) => p.remote); return o && o.model.design; }); check('no frame is lost to it', at.worst < 60, `longest frame ${at.worst} ms, two games on one graphics chip`);
check('and the other way round', bt && bt.p === 'hibiscus' && bt.f === 'pearl', JSON.stringify(bt));
await a.p.evaluate(() => { const P = game.player, o = game.players.find((p) => p.remote), V = P.pos.constructor; for (const p of [P]) { p.growth = 0.8; p.invuln = 99; } P.pos.set(0, -5, -170); P.model.setMark('#ff9a5a'); o.model.setMark('#5ad0ff'); });
await b.p.evaluate(() => { const P = game.player; P.growth = 0.8; P.invuln = 99; P.pos.set(2.4, -5, -171); P.yaw = P.aimYaw = Math.PI; }); await wait(900);
await a.p.evaluate(() => { const P = game.player, V = P.pos.constructor; P.yaw = P.aimYaw = Math.PI; P.control = false; game.rig.override = { pos: P.pos.clone().add(new V(1, 2.6, 3.6)), look: P.pos.clone().add(new V(1.1, 0, -0.6)), fov: 45, follow: 50, lambda: 50 }; }); await wait(900);
fs.mkdirSync('.shots/paint', { recursive: true }); await a.p.screenshot({ path: '.shots/paint/pair.png' });
// the end of her life: what the daughter has
const heir = await a.p.evaluate(async () => { game.stats.nested = true; game.stats.site = 'dunes'; game.finish(); await new Promise((r) => setTimeout(r, 1500)); return [localStorage.getItem('hatchling.shell'), JSON.parse(localStorage.getItem('hatchling.lineage'))]; });
check('a daughter has part of what her mother wore', heir[0] === heir[1].shell && /mother/.test(heir[1].shellNote || '') && heir[0] !== 'hibiscus.4.0.pearl', `${heir[0]} · ${heir[1].shellNote}`);
await a.p.goto(`${base}/?nolock&mute&q=low`); await a.p.waitForFunction(() => window.game && game.state === 'title', { timeout: 120000 }); await wait(600);
const line = await a.p.evaluate(() => [document.getElementById('lineageText').textContent, game.player.model.design]); check('and wears it on the next title screen', line[0].includes('mother') && `${line[1].p}.${line[1].a}.${line[1].b}.${line[1].f}` === heir[0], line[0]); await a.p.screenshot({ path: '.shots/paint/daughter.png' });
check('no page errors', a.errs.length + b.errs.length === 0, a.errs.concat(b.errs).slice(0, 3).join(' | ')); console.log(failed ? `${failed} FAILED` : 'ALL PASS'); process.exit(failed ? 1 : 0);
