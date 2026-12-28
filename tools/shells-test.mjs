// two windows, one room: the same shells in the same places, each with her own finds
import puppeteer from 'puppeteer-core';
const base = process.argv[2] || 'http://localhost:8787', open_ = []; process.on('exit', () => { for (const b of open_) { try { b.process().kill(); } catch (e) {} } });
const launch = async () => { const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', protocolTimeout: 300000, defaultViewport: { width: 640, height: 400 }, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--window-size=640,400', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] }); open_.push(b); return b; };
const page = async (br, url) => { const p = await br.newPage(), errs = []; p.on('pageerror', (e) => errs.push(String(e).slice(0, 200))); await p.goto(url); await p.waitForFunction(() => window.game && game.state === 'title', { timeout: 120000 }); return { p, errs }; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const A = await launch(), B = await launch(), a = await page(A, `${base}/?nolock&mute&q=low&pid=shA&begin=midday,rain`);
await a.p.click('#togetherBtn'); await a.p.waitForFunction(() => game.net.status === 'open', { timeout: 60000 });
const link = await a.p.evaluate(() => document.getElementById('coopLink').value), b = await page(B, `${link}&nolock&mute&q=low&pid=shB&begin=midday,rain`);
await b.p.waitForFunction(() => game.net.status === 'open', { timeout: 60000 }); await wait(1200);
for (const q of [a, b]) { await q.p.click('#beginBtn'); await q.p.waitForFunction(() => game.chapter && !game.frozen && game.state === 'play', { timeout: 120000 }); }
for (const w of [a, b]) await w.p.evaluate(() => { game.goto(1); }); await wait(10000); // (each goes by herself inside the first chapter)
const lay = (q) => q.p.evaluate(() => ({ ch: game.chapterIndex, n: game.seashells.items.length, h: game.seashells.items.map((i) => i.kind[0] + i.x.toFixed(2) + i.z.toFixed(2)).join('').split('').reduce((a, c) => (a * 31 + c.charCodeAt(0)) | 0, 7), got: game.stats.seashells || 0 }));
const l = [await lay(a), await lay(b)]; console.log(l[0].ch === 1 && l[1].ch === 1 && l[0].h === l[1].h && l[0].n > 50 ? 'PASS' : 'FAIL', 'the same shells for both', JSON.stringify(l));
await a.p.evaluate(async () => { const S = game.seashells, P = game.player; for (const it of S.items.slice(0, 3)) { P.pos.x = it.x; P.pos.z = it.z; P.invuln = 9; await new Promise((r) => setTimeout(r, 2600)); } });
const m = [await lay(a), await lay(b)]; console.log(m[0].got >= 3 && m[1].got === 0 ? 'PASS' : 'FAIL', 'each has her own finds', JSON.stringify(m.map((q) => q.got)));
console.log(a.errs.length + b.errs.length ? 'FAIL errors ' + a.errs.concat(b.errs).slice(0, 3).join(' | ') : 'PASS no page errors'); process.exit(0);
