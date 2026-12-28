// The six pack ring, for two real windows: it comes, only the other one can get it off, both pull on the beat, it snaps, both are free.
//   node tools/ring-test.mjs http://localhost:8787 [look]      (look: many pictures of every moment, .shots/ring)
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const base = process.argv[2] || 'http://localhost:8787', look = process.argv[3] === 'look', small = process.argv[4] === 'small', // (small: two young ones of the odd species)
  out = '.shots/ring', open_ = []; fs.mkdirSync(out, { recursive: true });
process.on('exit', () => { for (const b of open_) { try { b.process().kill(); } catch (e) { /* closed already */ } } });
const launch = async () => { const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', protocolTimeout: 300000, defaultViewport: { width: 960, height: 600 }, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--window-size=960,600', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] }); open_.push(b); return b; };
const page = async (br, url) => { const p = await br.newPage(), errs = []; p.on('pageerror', (e) => errs.push(String(e).slice(0, 260))); await p.goto(url); await p.waitForFunction(() => window.game && game.state === 'title', { timeout: 120000 }); return { p, errs }; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms)); let failed = 0; const check = (n, ok, info = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${info !== '' ? `  (${info})` : ''}`); };
const st = (q) => q.p.evaluate(() => { const R = game.sixpack, P = game.player; return { st: R.st, wear: R.iWear, s: +(R.s || 0).toFixed(2), mode: P.mode, ctl: P.control, hp: Math.round(P.health / P.maxHealth * 100) }; });
const until = (q, f, ms = 40000, ...a) => q.p.waitForFunction(f, { timeout: ms }, ...a).then(() => true, () => false);
let n = 0; const shot = async (name) => { const i = String(n++).padStart(2, '0'); await Promise.all([A, B].map((q, k) => q.p.screenshot({ path: `${out}/${i}-${name}-${k ? 'b' : 'a'}.jpg`, type: 'jpeg', quality: 86 }))); };
const place = (g = small ? 0.12 : 0.7) => Promise.all([[A, 0], [B, 1]].map(([q, k]) => q.p.evaluate((k, g) => { const P = game.player; P.growth = g; P.invuln = 9; P.breath = 1; P.placeAt(P.pos.clone().set(k * (g < 0.3 ? 1.4 : 4.5), -7, -150), Math.PI, 'swim'); game.rig.snap(P); }, k, g)));
const robot = (q, sd, late = 0) => q.p.evaluate((sd, late) => { clearInterval(window.__rb); let k = 0, at = null; window.__rb = setInterval(async () => { const R = game.sixpack; if (R.st !== 'pull') { k = 0; at = null; return; } const t = R.now() - R.t0; if (!window.__beat) return; if (at === null) at = window.__beat(k) + (Math.random() + Math.random() - 1) * 2 * sd; if (t >= at + late) { game.input.pressed.add('Space'); k++; while (window.__beat(k) < t) k++; at = window.__beat(k) + (Math.random() + Math.random() - 1) * 2 * sd; } }, 12); }, sd, late);

const A = await page(await launch(), `${base}/?nolock&mute&q=medium&pid=rgA&begin=midday,clear&ring=0&shell=hibiscus.4.0.natural${small ? '&sp=leatherback' : ''}`); await A.p.click('#togetherBtn'); await until(A, () => game.net.status === 'open');
const link = await A.p.evaluate(() => document.getElementById('coopLink').value), B = await page(await launch(), `${link}&nolock&mute&q=medium&pid=rgB&ring=0&shell=quilt.8.2.natural${small ? '&sp=kemps' : ''}`); await until(B, () => game.net.status === 'open');
for (const q of [A, B]) await q.p.evaluate(() => { const b = game.sixpack; window.__beat = (k) => { const [a, z, d] = [1.08, 0.74, 0.04], m = Math.min(k, Math.ceil((a - z) / d)); return m * a - (d * m * (m - 1)) / 2 + (k - m) * z; }; void b; });
await A.p.evaluate(() => document.getElementById('beginBtn').click()); await until(A, () => game.state === 'play' && game.chapter && !game.frozen, 120000);
await until(B, () => !!game.begins.begun, 8000); await B.p.evaluate(() => document.getElementById('beginBtn').click()); await until(B, () => game.state === 'play' && game.chapter && !game.frozen, 120000);
await A.p.evaluate(() => game.goto(3)); await until(A, () => game.chapterIndex === 3 && !game.frozen); await B.p.evaluate(() => { if (game.chapterIndex !== 3) game.goto(3, { alone: true }); }); await until(B, () => game.chapterIndex === 3 && !game.frozen); await wait(1500); await place();
if (!look) await A.p.evaluate(() => { window.__m = []; let l = performance.now(); const f = (t) => { window.__m.push(t - l); l = t; if (!window.__end) requestAnimationFrame(f); }; requestAnimationFrame(f); });
check('it comes when they swim side by side', await until(A, () => game.sixpack.st === 'come', 20000)); await wait(900); await shot('comes');
check('and sits round her head', (await until(A, () => game.sixpack.st === 'on', 8000)) && (await until(B, () => game.sixpack.st === 'on', 4000))); await wait(700); await shot('sits'); if (look) { await wait(1500); await shot('sits2'); }
let a = await st(A), b = await st(B); const [W, H] = a.wear ? [A, B] : [B, A]; check('on one of them only, the same one in both windows', a.wear !== b.wear, JSON.stringify([a.wear, b.wear]));
await W.p.keyboard.press('Space'); await wait(400); check('whoever wears it cannot get it off alone', (await st(W)).st === 'on'); check('nothing hurts', (await st(W)).hp === 100);
// she swims with it, and the other one comes and bites, with real keys
await H.p.evaluate(() => { const P = game.player, o = game.players.find((p) => p.remote); P.placeAt(o.pos.clone().add(new P.pos.constructor(2.2, 0.3, -1.4)), P.yaw, 'swim'); }); await wait(700); await shot('near');
check('close by she is asked to bite', await H.p.evaluate(() => document.getElementById('hudPrompt').classList.contains('show') && document.getElementById('hudPrompt').textContent), await H.p.evaluate(() => document.getElementById('hudPrompt').textContent));
await H.p.keyboard.press('Space'); check('she bites', (await until(A, () => game.sixpack.st === 'pull', 5000)) && (await until(B, () => game.sixpack.st === 'pull', 3000)));
await robot(W, 0.02); await robot(H, 0.02, 0.09); // (she who bit makes the last pull with her own key: that is the one that left the button behind)
await H.p.evaluate(() => { const R = game.sixpack, u = R.update, s = R.snap; R.update = function (dt) { window.__own = 1; u.call(R, dt); window.__own = 0; }; R.snap = function (d) { window.__by = window.__own; s.call(R, d); }; }); const t0 = Date.now(); let last = 0;
for (let i = 0; i < 120; i++) { const s = await st(H); if (s.st !== 'pull') break; if (s.s > last + (look ? 0.12 : 0.3)) { last = s.s; await shot(`pull${Math.round(s.s * 100)}`); } await wait(60); }
const snapped = await until(W, () => game.sixpack.st === 'snap', 60000); check('it stretches and snaps', snapped, `${((Date.now() - t0) / 1000).toFixed(1)} s, ${await W.p.evaluate(() => game.sixpack.pulls)} pulls`);
await wait(120); await shot('snap'); await wait(250); await shot('snap2'); if (look) { await wait(350); await shot('snap3'); await wait(400); await shot('snap4'); }
await wait(2600); await shot('after'); a = await st(A); b = await st(B); check('both are in their own hands again, unhurt', [a, b].every((x) => x.mode === 'swim' && x.ctl && x.hp === 100), JSON.stringify([a, b]));
check('and it is gone', await until(A, () => game.sixpack.st === 'off' && !game.sixpack.sheet.mesh.visible, 6000)); if (!look) { const f = await A.p.evaluate(() => { window.__end = 1; const m = window.__m.slice(2).sort((a, b) => a - b); return { n: m.length, p99: m[Math.floor(m.length * 0.99)], max: m[m.length - 1], over: m.filter((x) => x > 33.5).length }; }); check('smooth from the first moment to the last', f.over <= 2, `${f.n} frames, p99 ${f.p99.toFixed(1)}, longest ${f.max.toFixed(0)} ms, two games on one graphics chip`); }
check('the lens is hers again', await A.p.evaluate(() => !game.rig.override));
check('the last pull was her own key', await H.p.evaluate(() => window.__by === 1));
for (const q of [A, B]) check(`${q === A ? 'A' : 'B'}: the button is gone as well`, await q.p.evaluate(() => { const e = document.getElementById('ringbeat'); return !e.classList.contains('show') && +getComputedStyle(e).opacity < 0.05 && !document.body.classList.contains('ringing'); }));
if (!look) {
  // the other one leaves: it slips off by itself
  const again = () => A.p.evaluate(() => { const P = game.player; game.sixpack.say({ a: 'come', s: game.net.slot, p: [P.pos.x, P.pos.y + 2, P.pos.z - 5] }); });
  await place(); await wait(400); await again(); await until(A, () => game.sixpack.st === 'on', 8000); await wait(500);
  // a game begins: away with it
  await A.p.evaluate(() => { const L = game.play; Object.defineProperty(L, 'on', { value: true, configurable: true }); }); await wait(300); check('a game begins: it is off', (await st(A)).st === 'off'); await A.p.evaluate(() => { delete game.play.on; });
  await B.p.evaluate(() => game.sixpack.drop()); await wait(300); await again(); await until(B, () => game.sixpack.st === 'on', 8000);
  await B.p.evaluate(() => { game.sixpack.press(); }); await H.p.evaluate(() => 0); await B.p.close(); check('the other one is gone: it slips off by itself', await until(A, () => game.sixpack.st === 'slip' || game.sixpack.st === 'off', 20000)); a = await st(A); check('and she swims on', a.mode === 'swim' && a.ctl);
}
const errs = A.errs.concat(B.errs); check('no page errors', !errs.length, errs.slice(0, 3).join(' | ')); console.log(failed ? `${failed} FAILED` : 'ALL PASS'); process.exit(failed ? 1 : 0);
