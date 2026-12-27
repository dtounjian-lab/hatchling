// How her life begins, for two real windows in one room: the one who opened it chooses, the other one sees what was chosen, both have the
// same sky and the same rain, and the first one at the water swims on, with nobody waiting and nothing dark. Then alone: the choice is remembered, every hour begins.
//   node tools/begin-test.mjs http://localhost:8787
import puppeteer from 'puppeteer-core';
const base = process.argv[2] || 'http://localhost:8787', open_ = [];
process.on('exit', () => { for (const b of open_) { try { b.process().kill(); } catch (e) { /* closed already */ } } });
const launch = async () => { const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', protocolTimeout: 300000, defaultViewport: { width: 900, height: 600 },
  args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--window-size=900,600', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] }); open_.push(b); return b; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms)); let failed = 0;
const check = (n, ok, info = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${info ? `  (${info})` : ''}`); };
const page = async (br, url) => { const p = await br.newPage(), errs = []; p.on('pageerror', (e) => errs.push(String(e).slice(0, 200))); await p.goto(url); await p.waitForFunction(() => window.game && game.state === 'title', { timeout: 120000 }); await wait(800); return { p, errs }; };
const A = await launch(), B = await launch();
const a = await page(A, `${base}/?nolock&mute&q=low&pid=alphaB`);
await a.p.click('#togetherBtn'); await a.p.waitForFunction(() => game.net.status === 'open', { timeout: 60000 });
check('no stake of the nest stands in the title', !(await a.p.evaluate(() => game.landmarks.stakes.visible)));
const link = await a.p.evaluate(() => document.getElementById('coopLink').value);
const b = await page(B, `${link}&nolock&mute&q=low&pid=bravoB`); await b.p.waitForFunction(() => game.net.status === 'open', { timeout: 60000 }); await wait(1200);
await a.p.click('#beginBtn'); await wait(700); await b.p.click('#beginBtn'); await wait(700);
await a.p.click('[data-t=sunset]'); await a.p.click('[data-w=storm]'); await wait(900);
const sees = await b.p.evaluate(() => ({ on: [...document.querySelectorAll('.bg-tile.on')].map((e) => e.dataset.t || e.dataset.w).join(','), off: document.querySelector('.bg-tile').disabled, line: document.querySelector('.bg-line').textContent }));
check('the other one sees what was chosen, and cannot change it', sees.on === 'sunset,storm' && sees.off, JSON.stringify(sees));
await a.p.click('#bgGo'); await a.p.waitForFunction(() => game.chapter && !game.frozen, { timeout: 120000 });
await b.p.click('#bgGo'); await b.p.waitForFunction(() => game.chapter && !game.frozen, { timeout: 120000 });
await a.p.evaluate(() => game.goto(1)); await b.p.evaluate(() => game.goto(1)); await wait(9000); // (each comes out of the nest by herself: nobody is pulled along)
const st = (q) => q.p.evaluate(() => ({ ch: game.chapterIndex, t: Math.round(game.skyClock.ms / 1000), sky: game.skyfx.skyType, rain: game.today.florida.rain.on, storm: game.today.florida.storm, bolt: +(game.today.florida.bolt || {}).t?.toFixed(1), n: game.begins.now.t + ',' + game.begins.now.w, sub: document.getElementById('cardSub').textContent }));
const [sa, sb] = await Promise.all([st(a), st(b)]);
check('the nest is marked once she runs', await a.p.evaluate(() => game.landmarks.stakes.visible));
check('both are on the same beach under the same sky', sa.ch === 1 && sb.ch === 1 && Math.abs(sa.t - sb.t) < 6 && sa.sky === sb.sky && sa.n === 'sunset,storm' && sb.n === sa.n, JSON.stringify([sa, sb]));
check('the same rain and the same lightning', sa.rain && sb.rain && sa.storm && sb.storm && (Math.abs(sa.bolt - sb.bolt) < 0.6 || Math.max(sa.bolt, sb.bolt) > 6), `${sa.bolt} ${sb.bolt}`);
// A runs into the water while B is still up the beach
const sea = (q, on) => q.p.evaluate((on) => { clearInterval(window.__s); if (on) window.__s = setInterval(() => { if (game.chapterIndex !== 1) return clearInterval(window.__s); const P = game.player; P.invuln = 9; P.aimYaw = Math.PI; game.input.keys.add('KeyW'); if (P.pos.z > 4) P.pos.z = 4; }, 50); }, on);
await b.p.evaluate(() => { window.__b = setInterval(() => { game.player.invuln = 9; }, 100); });
await a.p.evaluate(() => { window.__dark = 0; const f = () => { if (game.frozen || (game.ui.fadeValue || 0) > 0.02) window.__dark++; if (game.chapterIndex === 1) requestAnimationFrame(f); }; f(); });
await sea(a, true); await a.p.waitForFunction(() => game.chapterIndex === 2, { timeout: 40000 }).catch(() => {});
const w1 = await st(a), wt = await a.p.evaluate(() => [window.__dark, +game.player.pos.z.toFixed(1)]);
check('the first one swims out as she comes to it: no waiting, no dark', w1.ch === 2 && wt[0] === 0 && wt[1] < -13, JSON.stringify([w1.ch, ...wt]));
await sea(b, true); await b.p.waitForFunction(() => game.chapterIndex === 2, { timeout: 30000 }).catch(() => {}); await wait(3500);
const [ea, eb] = await Promise.all([st(a), st(b)]); check('and the other one is out there soon after', ea.ch === 2 && eb.ch === 2, JSON.stringify([ea.ch, eb.ch, ea.sub]));
await a.p.evaluate(() => game.goto(3)); await wait(9000);
const [ga, gb] = await Promise.all([st(a), st(b)]); check('it is dry again in the chapters after', !ga.rain && !gb.rain && ga.ch === 3 && gb.ch === 3 && (await a.p.evaluate(() => game.post.exposure.uniforms.uFlash.value)) === 0, JSON.stringify([ga.ch, gb.ch]));
check('no page errors', a.errs.length + b.errs.length === 0, a.errs.concat(b.errs).slice(0, 3).join(' | '));
await b.p.close(); await a.p.goto(`${base}/?nolock&mute&q=low`); await a.p.waitForFunction(() => window.game && game.state === 'title', { timeout: 120000 }); await wait(500);
await a.p.keyboard.press('Enter'); await wait(500);
check('alone: the last choice is remembered', (await a.p.evaluate(() => [...document.querySelectorAll('.bg-tile.on')].map((e) => e.dataset.t || e.dataset.w).join(','))) === 'sunset,storm');
await a.p.keyboard.press('ArrowRight'); await a.p.keyboard.press('ArrowUp'); await a.p.keyboard.press('Enter'); await a.p.waitForFunction(() => game.chapter && !game.frozen, { timeout: 120000 });
check('keys alone choose and begin', (await a.p.evaluate(() => game.begins.now.t + ',' + game.begins.now.w)) === 'night,rain');
console.log(failed ? `${failed} FAILED` : 'ALL PASS'); process.exit(failed ? 1 : 0);
