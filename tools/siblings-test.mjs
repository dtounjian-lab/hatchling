// The first swim in two real windows: do both see the same brothers and sisters go before them, wherever the two are?
//   node tools/turn.mjs node tools/siblings-test.mjs http://localhost:8787
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const base = process.argv[2] || 'http://localhost:8787', out = '.shots/sibs', open_ = []; fs.mkdirSync(out, { recursive: true });
process.on('exit', () => { for (const b of open_) { try { b.process().kill(); } catch (e) { /* closed already */ } } });
const launch = async () => { const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', protocolTimeout: 300000, defaultViewport: { width: 960, height: 600 }, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--window-size=960,600', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] }); open_.push(b); return b; };
const page = async (br, url) => { const p = await br.newPage(), errs = []; p.on('pageerror', (e) => errs.push(String(e).slice(0, 260))); await p.goto(url); await p.waitForFunction(() => window.game && game.state === 'title', { timeout: 120000 }); return { p, errs }; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms)); let failed = 0; const check = (n, ok, info = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${info !== '' ? `  (${info})` : ''}`); };
const until = (q, f, ms = 40000, ...a) => q.p.waitForFunction(f, { timeout: ms }, ...a).then(() => true, () => false);
let n = 0; const shot = async (name) => { const i = String(n++).padStart(2, '0'); await Promise.all([A, B].map((q, k) => q.p.screenshot({ path: `${out}/${i}-${name}-${k ? 'b' : 'a'}.jpg`, type: 'jpeg', quality: 86 }))); };
const put = (q, x, y, z, g) => q.p.evaluate((x, y, z, g) => { const P = game.player; if (g !== null) P.growth = g; P.invuln = 0; P.breath = 1; P.health = P.maxHealth; P.placeAt(P.pos.clone().set(x, y, z), Math.PI, 'swim'); P.vel.set(0, 0, 0); game.rig.snap(P); }, x, y, z, g ?? null);
const G = (q) => q.p.evaluate(() => game.player.growth), text = (q, sel) => q.p.evaluate((s) => { const e = document.querySelector(s); return e ? e.textContent : ''; }, sel);
const toasts = (q) => q.p.evaluate(() => { if (!window.__t) { window.__t = []; const u = game.ui, o = u.toast.bind(u); u.toast = (m, k) => { window.__t.push(m); return o(m, k); }; } return window.__t.splice(0); });

const A = await page(await launch(), `${base}/?nolock&mute&q=medium&pid=prA&begin=moon,clear&shell=hibiscus.4.0.natural`); await A.p.click('#togetherBtn'); await until(A, () => game.net.status === 'open');
const link = await A.p.evaluate(() => document.getElementById('coopLink').value), B = await page(await launch(), `${link}&nolock&mute&q=medium&pid=prB&shell=quilt.8.2.natural`); await until(B, () => game.net.status === 'open' && !!game.coop.partner);
// B has the small screen open while A sets out
await B.p.evaluate(() => { game.begins.given = null; document.getElementById('beginBtn').click(); }); await wait(700);
await A.p.evaluate(() => document.getElementById('beginBtn').click()); await until(A, () => game.state === 'play' && game.chapter && !game.frozen, 120000); await wait(800);
await until(B, () => /^Join /.test(document.getElementById('bgGo').textContent), 6000); const join = [await text(B, '#bgGo'), await text(B, '.bg-line')]; check('the screen says that the other one has begun', /^Join /.test(join[0]), join.join(' / ')); await shot('join');
await B.p.evaluate(() => document.getElementById('bgGo').click()); await until(B, () => game.state === 'play' && game.chapter && !game.frozen, 120000);
// (inside the first part of their life nobody is taken along: each swims out by herself)
await A.p.evaluate(() => game.goto(2)); await wait(1500); await B.p.evaluate(() => game.goto(2)); await until(A, () => game.chapterIndex === 2 && !game.frozen); await until(B, () => game.chapterIndex === 2 && !game.frozen); await wait(1500);
const see = (q) => q.p.evaluate(() => { const o = {}; for (const a of game.crowd.agents) if (a.active) o[(a.data.seed ?? 0).toFixed(3)] = a.pos.toArray(); return { z: +game.player.pos.z.toFixed(1), o }; });
for (const [go, sec] of [['A', 4], ['A', 4], ['AB', 5], ['AB', 5], ['', 5], ['B', 6], ['AB', 3]]) { // (she no longer stands still at every wave: in eight seconds she was in the reef, and they had gone ahead into it)
  const on = [A, B].filter((q, k) => go.includes('AB'[k])); for (const q of on) await q.p.keyboard.down('KeyW');
  await wait(sec * 1000); const [x, y] = await Promise.all([see(A), see(B)]); let far = 0, n = 0; // (their numbers go over the line in thousandths: the same one is the one within two of them)
  for (const k in x.o) { const m = Object.keys(y.o).find((j) => Math.abs(j - k) < 0.0021); if (m) { n++; far = Math.max(far, Math.hypot(...x.o[k].map((v, i) => v - y.o[m][i]))); } }
  if (n !== 6) console.log('     here', Object.keys(x.o).join(' '), '| there', Object.keys(y.o).join(' '));
  check(`${go || 'both rest'}: the same six in both windows`, n === 6 && Object.keys(y.o).length === 6 && far < 3, `she at ${x.z}, the other at ${y.z}, ${n} the same, at most ${far.toFixed(1)} apart`); await shot(go || 'rest');
  for (const q of on) await q.p.keyboard.up('KeyW');
}
for (const e of A.errs.concat(B.errs)) check('no errors', false, e); console.log(failed ? `${failed} FAILED` : 'ALL PASS'); process.exit(failed ? 1 : 0);
