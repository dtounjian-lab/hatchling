// Somebody who idles, wanders off or leaves the goal alone: does every chapter show a clear next step, and does it go again when she gets on?
//   node tools/turn.mjs node tools/nextstep.mjs [base] [--shots dir] [--only 1,3]
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const base = process.argv[2] || 'http://localhost:4173', arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; }, out = arg('shots', '.shots/next'), only = arg('only', '').split(',').filter(Boolean); fs.mkdirSync(out, { recursive: true });
const wait = (t) => new Promise((r) => setTimeout(r, t)); let failed = 0; const check = (n, ok, info = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${info !== '' ? `  (${info})` : ''}`); };
const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', protocolTimeout: 300000, defaultViewport: { width: 1280, height: 720 }, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] }); process.on('exit', () => { try { b.process().kill(); } catch (e) { /* closed */ } });
const p = await b.newPage(), errs = []; p.on('pageerror', (e) => errs.push(String(e).slice(0, 300)));
await p.goto(`${base}/?nolock&mute&q=low&begin=midday,clear`); await p.waitForFunction(() => window.game && game.state === 'title', { timeout: 120000 }); await p.evaluate(() => document.getElementById('beginBtn').click()); await p.waitForFunction(() => game.state === 'play' && game.chapter && !game.frozen, { timeout: 90000 }); await wait(4000);
// time goes on without a picture
const run = (s) => p.evaluate((s) => { for (let i = 0; i < s * 20; i++) game.update(0.05); }, s);
const look = () => p.evaluate(() => ({ g: [game.guide.on, +game.guide.t.toFixed(1), +game.guide.idle.toFixed(1), game.guide.key, game.guide.shown], ask: document.getElementById('hudObjective').classList.contains('ask'), goal: document.getElementById('hudObjective').textContent, tips: document.getElementById('tips').textContent, compass: document.getElementById('hudCompass').classList.contains('hidden') ? '' : document.getElementById('compassLabel').textContent, prompt: document.getElementById('hudPrompt').classList.contains('show') ? document.getElementById('hudPrompt').textContent : '', ch: game.chapterIndex, y: +game.player.pos.y.toFixed(1), z: +game.player.pos.z.toFixed(1) }));
const go = async (i) => { await p.evaluate((i) => game.goto(i), i); await p.waitForFunction((i) => game.chapterIndex === i && !game.frozen && !document.getElementById('fade')?.classList.contains('on'), { timeout: 90000 }, i); await wait(2500); };
const cases = [
  ['0', 'the egg, idle', async () => {}, 30],
  ['1', 'the beach, idle', async () => { await go(1); }, 30],
  ['1p', 'the beach is hers, idle', async () => { await p.evaluate(() => { for (const a of game.crowd.agents) a.active = false; }); await run(3); }, 60],
  ['2', 'the surf, idle', async () => { await go(2); }, 22],
  ['3', 'growing up, idle', async () => { await go(3); await p.evaluate(() => { game.sys.sharks = false; }); }, 50],
  ['3s', 'growing up, back in the reef when it no longer feeds her', async () => { await p.evaluate(() => { const P = game.player; P.growth = 0.4; game.chapter.waters = 2; P.placeAt(P.pos.clone().set(20, -8, -120), 0, 'swim'); }); await run(4); }, 50],
  ['3o', 'growing up, at the end of these waters', async () => { await p.evaluate(() => { const P = game.player; game.chapter.waters = 1; P.growth = 0.31; P.placeAt(P.pos.clone().set(20, -8, -150), 0, 'swim'); }); await run(2); }, 50],
  ['4', 'the gathering, idle', async () => { await go(4); }, 30],
  ['5', 'her mate, idle', async () => { await go(5); }, 40],
  ['6', 'the way home, idle', async () => { await go(6); await p.evaluate(() => { game.sys.sharks = false; }); }, 45],
  ['7', 'the nest, idle', async () => { await go(7); }, 30],
];
for (const [id, name, make, s] of cases) {
  if (only.length && !only.includes(id)) continue; await make(); const was = await look(); await run(s); await wait(500); const q = await look(); await p.screenshot({ path: `${out}/${id}.jpg`, type: 'jpeg', quality: 82 });
  check(`${name}: the next step is shown`, q.ask && !!q.goal && !!q.tips && (id === '0' || id === '4' || !!q.compass || (id === '5' && /choose him/.test(q.prompt))), JSON.stringify([q.g, q.goal, q.tips, q.compass, q.prompt, q.z]));
}
if (!only.length || only.includes('deep')) {
  await p.evaluate(() => { game.player.growth = 0.9; }); await go(3); await p.evaluate(() => { const P = game.player, D = game.deep; game.sys.sharks = false; P.growth = 0.95; const x = 0; P.placeAt(P.pos.clone().set(x, -125, -1085), Math.PI, 'swim'); }); await wait(1500); await p.evaluate(() => { game.player.growth = 1; });
  let first = null, said = 0; for (let t = 0; t < 230 && !first; t += 2) { await p.evaluate(() => { game.player.vel.set(0, 0, 0); }); await run(2); await wait(20); const q = await p.evaluate(() => [game.deep.enough, game.deep.isDown, game.deep.dive ? game.deep.dive.shown.length : 0, game.deep.downT]); if (q[0]) { first = q; said = t; } }
  await wait(1800); await p.screenshot({ path: `${out}/deep.jpg`, type: 'jpeg', quality: 86 }); const q = await look(); check('the deep: after a good look around the way up is shown', !!first && /Swim up/.test(q.goal) && /way up/i.test(q.compass), JSON.stringify([first, q.goal, q.compass]));
  check('and not at once', said > 40, `${said} s`);
  await p.evaluate(() => { const P = game.player; P.placeAt(P.pos.clone().set(0, -60, -980), 0, 'swim'); }); await run(4); await wait(500); const r = await look(); check('up again: that is over, and her life goes on', !/Swim up/.test(r.goal), r.goal); await run(12); await p.waitForFunction(() => game.chapter.meet && game.chapter.meet.on, { timeout: 60000 }).then(() => check('fully grown and up: five come for her', true), () => check('fully grown and up: five come for her', false)); await run(8); await wait(500); const m = await look(); check('and the needle leads to where they meet', await p.evaluate(() => game.chapterIndex === 3) && !!m.goal && !!m.compass, JSON.stringify([m.goal, m.compass])); await p.evaluate(() => { const P = game.player; P.placeAt(P.pos.clone().set(-90, -13, -927), Math.PI, 'swim'); }); await p.waitForFunction(() => game.chapterIndex === 4, { timeout: 60000 }).then(() => check('there the next chapter comes', true), () => check('there the next chapter comes', false));
}
check('no page errors', !errs.length, errs.slice(0, 3).join(' | ')); console.log(failed ? `${failed} FAILED` : 'ALL PASS'); process.exit(failed ? 1 : 0);
