// The moment after she was caught (src/flow/caught.js): every way of dying, all four tiles, the keys, the time it takes, and what the other one sees.
//   node tools/caught-test.mjs --base http://localhost:5173 --q low --cpu 1 --shots .shots/caught
//   node tools/caught-test.mjs --two http://localhost:8787        two windows in a room
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : process.argv[i + 1]; };
const base = arg('two', null) || arg('base', 'http://localhost:5173'), q = arg('q', 'low'), cpu = +arg('cpu', 1), out = arg('shots', '.shots/caught'), open_ = [];
fs.mkdirSync(out, { recursive: true });
process.on('exit', () => { for (const b of open_) { try { b.process().kill(); } catch (e) { /* closed already */ } } });
const wait = (ms) => new Promise((r) => setTimeout(r, ms)); let failed = 0;
const check = (n, ok, info = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${info ? `  (${info})` : ''}`); };
const launch = async () => { const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', protocolTimeout: 300000, defaultViewport: { width: 1000, height: 600, deviceScaleFactor: 1 }, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--window-size=1000,600', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] }); open_.push(b); return b; };
const page = async (br, url) => { const p = await br.newPage(), errs = []; p.on('pageerror', (e) => errs.push(String(e.stack || e).slice(0, 400))); p.on('console', (m) => { if (m.type() === 'error' && !/favicon|404|Failed to load/.test(m.text())) errs.push(m.text().slice(0, 300)); });
  await p.evaluateOnNewDocument(() => { const W = (window.__w = { gap: 0, dark: 0, on: false, t0: 0 }); let last = 0; const f = (t) => { requestAnimationFrame(f); if (W.on) { W.gap = Math.max(W.gap, t - last); const e = document.getElementById('fade'); if (e) W.dark = Math.max(W.dark, +getComputedStyle(e).opacity); } last = t; }; requestAnimationFrame(f); });
  await p.goto(url, { waitUntil: 'load' }); return { p, errs }; };
const ready = (p) => p.waitForFunction(() => window.game && game.state === 'play' && game.chapter && !game.frozen && game.ui.fadeValue < 0.05 && !(game.passage && game.passage.on), { timeout: 200000 });
const st = (p) => p.evaluate(() => { const P = game.player; return { on: game.caught.on, stage: game.caught.me.stage, ch: game.chapterIndex, alive: P.alive, ctl: P.control, vis: P.visible, mode: P.mode, pos: P.pos.toArray().map((v) => +v.toFixed(1)), inv: +P.invuln.toFixed(1), near: game.caught.me.near.map((n) => n.name), state: game.state, link: game.net.status, rig: !!game.rig.override, dying: game.dying, tiles: document.querySelectorAll('#caught.show .ct-tile').length }; });
const J = JSON.stringify;

async function one() {
  const b = await launch(), go = async (ch) => { await p.evaluate((c) => game.goto(c, { hard: true }), ch); await p.waitForFunction((c) => game.chapterIndex === c && !game.frozen && game.travelTo === null && game.ui.fadeValue < 0.05, { timeout: 60000 }, ch); await wait(1500); };
  const { p, errs } = await page(b, `${base}/?ch=1&nolock&carry&mute&fresh&q=${q}`); await ready(p); await wait(2500);
  if (cpu > 1) await (await p.createCDPSession()).send('Emulation.setCPUThrottlingRate', { rate: cpu });
  // each way of losing her: what the danger track calls on land, and what the sea does by itself
  const land = (how) => p.evaluate((how) => { __w.gap = __w.dark = 0; __w.on = true; __w.t0 = performance.now(); const P = game.player; P.invuln = 0; const up = how === 'gull' ? (dt, pos) => { pos.y += dt * 5; pos.z -= dt * 6; pos.x += dt * 2; } : how === 'crab' ? (dt, pos) => { pos.x += dt * 0.9; } : null; return game.caught({ who: P, how, by: null, pos: null, carry: up }); }, how);
  const sea = (how) => p.evaluate((how) => { __w.gap = __w.dark = 0; __w.on = true; __w.t0 = performance.now(); const P = game.player; P.invuln = 0; P.health = 1; if (how === 'air') { P.pos.y = Math.min(P.pos.y, -5); P.breath = 0; P.health = 0.6; } else P.hurt(999, null, how); return true; }, how);
  const shot = (n) => p.screenshot({ path: `${out}/${n}-${q}.jpg`, type: 'jpeg', quality: 82 });
  const tiles = (ms = 6000) => p.waitForFunction(() => game.caught.me.stage === 'choose', { timeout: ms }).then(() => p.evaluate(() => performance.now() - __w.t0)).catch(() => 0);
  const free = (ms = 9000) => p.waitForFunction(() => !game.caught.on && game.player.control && game.player.alive, { timeout: ms }).then(() => p.evaluate(() => performance.now() - __w.t0)).catch(() => 0);

  let said = null; const given = await p.evaluate(() => game.turtleName);
  for (const [i, how] of ['gull', 'crab', 'wheel', 'board', 'foot'].entries()) {
    const n0 = await p.evaluate(() => game.stats.caught), took = await land(how); if (i === 0) { await wait(500); await shot('gull-1'); }
    const t1 = await tiles(), a = await st(p); if (i < 2) { await wait(450); await shot(`${how}-2`); } if (i === 0) check('the mouse is hers and the game is not paused', !(await p.evaluate(() => game.paused || game.input.locked)));
    const names = a.near; if (i === 0) said = await p.evaluate(() => [/(\d+) of (\d+)/.exec(document.querySelector('#caught').textContent), /(\d+) of (\d+)/.exec(document.body.textContent.slice(document.body.textContent.indexOf('Siblings')))].map((m) => m && m[0]));
    await p.keyboard.press('Enter'); await wait(i ? 100 : 700); if (i === 0) await shot('gull-3'); const t2 = await free(), z = await st(p), w = await p.evaluate(() => { __w.on = false; return [__w.gap, __w.dark, game.stats.caught]; });
    check(`${how}: the moment comes, with four tiles and three names`, took && t1 > 0 && a.tiles === 4 && names.length === 3 && new Set(names).size === 3, J([Math.round(t1), names]));
    check(`${how}: Enter, and she runs again as one of them`, t2 > 0 && z.alive && z.ctl && z.vis && z.mode === 'land' && !z.rig && z.inv > 2, `${((t2) / 1000).toFixed(1)} s with the pictures taken, ${J(z.pos)}`);
    if (i === 0) { const c = await p.evaluate(() => [document.getElementById('hudName').textContent, game.turtleName]); check('and that is her name now', c[1] === names[0] && c[0].startsWith(names[0]) && names[0] !== given, J([given, c])); check('the same number of sisters as in the corner', said[0] && said[0] === said[1], J(said)); }
    check(`${how}: never dark, even, counted`, w[1] <= 0.05 && w[0] < (cpu > 1 ? 60 : 40) + (i < 2 ? 400 : 0) && w[2] === n0 + 1, `longest frame ${w[0].toFixed(0)} ms, black ${w[1]}`);
    await wait(600);
  }
  // how quick it can be, for one who just wants to go on
  await land('gull'); const h = setInterval(() => { p.keyboard.press('Enter').catch(() => {}); }, 120); const quick = await free(); clearInterval(h); await p.evaluate(() => { __w.on = false; });
  check('hammering Enter: in her hands again within 3.6 s', quick > 0 && quick < 3600, `${(quick / 1000).toFixed(2)} s`); await wait(500);
  // she was hammering Space when it took her: that chooses nothing until she has let go and it has stood a moment
  await p.keyboard.down('Space'); await land('gull'); await tiles(); await wait(300); check('a held Space chooses nothing', (await st(p)).stage === 'choose'); await p.keyboard.up('Space'); await wait(900);
  // W goes to the next one, and she is the one it becomes
  const n1 = (await st(p)).near; await p.keyboard.press('KeyW'); await wait(250); const pick = await p.evaluate(() => game.caught.me.near[game.caught.me.who].name); await shot('pick');
  const tag = await p.evaluate(() => { const e = document.querySelector('.ct-mark.on'); return [e && +e.style.opacity, document.querySelector('.ct-tile b').textContent]; }); await p.keyboard.press('Space'); await free(); check('W takes the next one', pick === n1[1] && tag[1] === `Go on as ${pick}`, J([n1, pick, tag]));
  await wait(400); await land('crab'); await tiles(); await p.keyboard.press('Escape'); await wait(300); const pa = await p.evaluate(() => game.paused); await p.evaluate(() => game.resume()); await wait(400); check('Escape is still the pause', pa && (await st(p)).stage === 'choose');
  // start over
  await p.keyboard.press('Digit2'); await wait(400); await p.waitForFunction(() => !game.passage.on && game.chapterIndex === 1 && game.player.control, { timeout: 20000 }).catch(() => {}); let s = await st(p);
  const all = await p.evaluate(() => [game.stats.siblingsLost || 0, game.crowd.agents.filter((a) => a.active).length]); check('Start over: at the nest, with all of them', !s.on && s.ch === 1 && s.vis && s.ctl && s.pos[2] > 40 && all[0] === 0 && all[1] >= 8, J([s, all])); await wait(1200);

  check('and the first of them has the name she was given', await p.evaluate((n) => game.turtleName === n && document.getElementById('hudName').textContent.startsWith(n), given));
  // a real wheel presses her flat, and the sister right beside her is not flat for it
  await p.evaluate(() => { const P = game.player, a = game.crowd.agents.filter((q) => q.active && q.state === 'run').sort((x, y) => x.pos.distanceTo(P.pos) - y.pos.distanceTo(P.pos))[0]; if (a) a.pos.set(P.pos.x + 0.7, P.pos.y, P.pos.z); P.invuln = 0; game.parts.traffic.hit('wheel', P.pos.clone(), { x: 1, z: 0 }); }); const t9 = await tiles();
  await p.keyboard.press('Enter'); await free(); const fl = await p.evaluate(() => [game.parts.traffic.flat, +(game.player.model.group.scale.y / game.player.model.group.scale.x).toFixed(2)]); check('the wheel pressed the one before flat, not her', t9 > 0 && !fl[0] && fl[1] > 0.9, J([t9, fl])); await wait(500);
  // the way out of the pause panel, in the middle of being asked
  await land('crab'); await tiles(); await p.keyboard.press('Escape'); await wait(300); await p.evaluate(() => document.getElementById('stuckBtn').click()); await wait(400); await free(); await wait(300); s = await st(p); check('Stuck, while she is asked: nothing is left standing', !s.on && !s.tiles && s.vis && s.ctl && s.alive && s.ch === 1 && s.pos[2] > 40, J(s)); await wait(600);

  // the sea: all of it leads to the same moment
  for (const [ch, how, at] of [[2, 'shark'], [3, 'shark'], [3, 'air'], [3, 'net'], [4, 'propeller'], [4, 'plastic'], [6, 'net'], [6, 'propeller']]) {
    if ((await st(p)).ch !== ch) await go(ch);
    await p.evaluate((c) => { const P = game.player.pos; if (c === 6) P.set(0, -10, -470); if (c === 2) P.set(0, -2.5, -52); if (c === 3) P.set(0, -6, -110); }, ch); await wait(600);
    const eggs = await p.evaluate(() => [game.player.eggs, game.player.growth]);
    await sea(how); if (ch !== 4) await wait(600); if (how === 'shark') await shot(`sea${ch}-1`); const t1 = await tiles(), a = await st(p); await wait(900); await shot(`sea${ch}-${how}-2`); await p.keyboard.press('Enter'); const t2 = await free(), z = await st(p), w = await p.evaluate(() => { __w.on = false; return [__w.dark, game.player.eggs, game.player.growth]; });
    const far = ch !== 6 || (await p.evaluate(() => [-535, -405, -310, -600, -470, -340, -210].every((v) => Math.abs(game.player.pos.z - v) > 8)));
    check(`chapter ${ch}, ${how}: the same moment, and she swims on`, t1 > 0 && a.near.length > 0 && t2 > 0 && z.alive && z.vis && z.mode === 'swim' && w[0] <= 0.05 && !z.rig && z.pos[1] < 0, J([a.near, z.pos]));
    check(`   as big as she was, with what she carried, and not beside the next danger`, w[1] === eggs[0] && Math.abs(w[2] - eggs[1]) < 0.02 && far); await wait(800);
  }
  // with a real mouse: it is free as long as she is asked, whatever she clicks on, and hers again when she goes on
  { const m = await page(b, `${base}/?ch=1&carry&mute&fresh&q=${q}`), x = m.p; await ready(x); await wait(1500); const lk = () => x.evaluate(() => [!!document.pointerLockElement, game.caught.me.stage, game.paused]); await x.bringToFront(); await x.mouse.click(500, 200); await wait(500); const l0 = await lk();
    await x.evaluate(() => { const P = game.player; P.invuln = 0; game.caught({ who: P, how: 'crab', by: null, pos: null }); }); await x.waitForFunction(() => game.caught.me.stage === 'choose', { timeout: 8000 }).catch(() => {}); await wait(500); const l1 = await lk(); await x.mouse.click(500, 60); await wait(300); const l2 = await lk(); await x.keyboard.press('Escape'); await wait(300); const l3 = await lk(); await x.click('#resumeBtn').catch(() => x.evaluate(() => game.resume())); await wait(500); const l4 = await lk();
    const box = await x.evaluate(() => { const r = document.querySelector('#caught .ct-tile').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }); await x.mouse.click(...box); await x.waitForFunction(() => !game.caught.on && game.player.control, { timeout: 9000 }).catch(() => {}); await wait(300); const l5 = await lk();
    check('the mouse is free while she is asked, after a click on the picture and after the pause as well', l0[0] && !l1[0] && !l2[0] && l2[1] === 'choose' && l3[2] && !l4[0] && !l4[2] && l4[1] === 'choose', J([l0, l1, l2, l3, l4])); check('a click on a tile, and it is hers again', l5[0] && l5[1] === 'off', J(l5)); errs.push(...m.errs); await x.close(); await p.bringToFront(); await wait(500); }
  // play together: a room is opened and she goes on
  await go(1); await land('gull'); await tiles(); await p.keyboard.press('Digit3'); const t3 = await free(); await wait(2500); s = await st(p);
  if (arg('room', null)) check('Play together: the room is open and she runs on', t3 > 0 && s.link === 'open' && s.ch === 1, J(s)); else check('Play together: she runs on (no room server here)', t3 > 0 && s.ch === 1 && s.ctl, J([s.link, s.ch]));
  await p.evaluate(() => { game.net.leave ? game.net.leave() : 0; }).catch(() => {});
  // mini games: today's games, and her place is kept
  await wait(500); await land('gull'); await tiles(); await p.keyboard.press('Digit4'); await p.waitForFunction(() => game.chapterIndex === 8 && !game.frozen && game.ui.fadeValue < 0.05, { timeout: 40000 }).catch(() => {}); await wait(1500); await shot('games');
  const g = await p.evaluate(() => ({ ch: game.chapterIndex, vis: game.player.visible, pick: !!document.querySelector('#playPick.show, .play-pick.show, #games.show'), kept: (JSON.parse(localStorage.getItem('hatchling.at') || '{}')).ch })); check('Mini games: today, with her life kept', g.ch === 8 && g.vis && g.kept === 1, J(g));
  check('no errors on the page', !errs.filter((e) => !/WebSocket connection/.test(e)).length, errs.slice(0, 3).join(' | ')); await b.close();
}

async function two() {
  const A = await launch(), B = await launch(), room = 'caught' + Math.random().toString(36).slice(2, 8), u = (pid, sp, ch = 1) => `${base}/?ch=${ch}&nolock&mute&q=low&room=${room}&pid=${pid}&sp=${sp}`;
  const a = await page(A, u('alphaC', 'loggerhead')), b = await page(B, u('bravoC', 'green')); await ready(a.p); await ready(b.p); for (const x of [a, b]) await x.p.waitForFunction(() => game.coop.here && game.coop.partner, { timeout: 60000 }); await wait(3500);
  const take = (x, how) => x.p.evaluate((how) => { const P = game.player; P.invuln = 0; P.pos.z = Math.min(P.pos.z, 60); if (game.chapterIndex === 1) return game.caught({ who: P, how, carry: how === 'gull' ? (dt, pos) => { pos.y += dt * 5; } : null }); P.hurt(999, null, how); return true; }, how);
  const see = (x) => x.p.evaluate(() => { const Q = game.coop.partner; return { ch: game.chapterIndex, on: game.caught.on, paused: game.paused, fade: game.ui.fadeValue, ctl: game.player.control, z: +game.player.pos.z.toFixed(2), vis: Q ? Q.visible : null, qz: Q ? +Q.pos.z.toFixed(1) : null, lost: game.stats.siblingsLost || 0, n: game.crowd.agents.filter((q) => q.active && q.data.rid).length, lead: game.world.leads, toast: [...document.querySelectorAll('#toasts > *')].map((e) => e.textContent).join(' / ') }; });
  for (const [who, other, name] of [[a, b, 'the one who leads'], [b, a, 'the one who follows']]) {
    await a.p.evaluate(() => { game.player.invuln = 99; }); await b.p.evaluate(() => { game.player.invuln = 99; });
    const o0 = await see(other); await other.p.evaluate(() => { game.input.keys.add('KeyW'); }); const lead = (await see(who)).lead; const ok = await take(who, 'gull'); await wait(1500); const o1 = await see(other);
    check(`${name} is caught: the other one runs on and is told`, ok && o1.ctl && !o1.paused && o1.fade < 0.05 && !o1.on && Math.abs(o1.z - o0.z) > 0.8 && /gull took/i.test(o1.toast), J([lead, o0.z, o1.z, o1.toast]));
    await who.p.waitForFunction(() => game.caught.me.stage === 'choose', { timeout: 6000 }).catch(() => {}); await wait(900); const m0 = await see(other), w0 = await see(who); check(`   the other one cannot see her meanwhile`, m0.vis === false, J(m0.vis)); await other.p.screenshot({ path: `${out}/two-other.jpg`, type: 'jpeg', quality: 80 }); await who.p.screenshot({ path: `${out}/two-caught.jpg`, type: 'jpeg', quality: 80 });
    await who.p.keyboard.press('Digit1'); await who.p.waitForFunction(() => !game.caught.on && game.player.control, { timeout: 9000 }).catch(() => {}); await wait(900); const [w1, o2] = [await see(who), await see(other)]; await other.p.evaluate(() => { game.input.keys.delete('KeyW'); });
    check(`   she is back as one of the sisters, in both windows`, !w1.on && w1.ctl && o2.vis === true && Math.abs(o2.qz - w1.z) < 1.5 && /is back/.test(o2.toast), J([w1.z, o2.qz, o2.toast])); check(`   one sister fewer, the same in both`, Math.abs(w1.n - o2.n) <= 1 && w1.n < w0.n + 1, J([w0.n, w1.n, o2.n]));
    await wait(1500);
  }
  // she does not choose: after twenty seconds she goes on by herself
  await take(b, 'gull'); await wait(3000); const t0 = Date.now(); await b.p.waitForFunction(() => !game.caught.on && game.player.control, { timeout: 30000 }).catch(() => {}); check('nobody waits longer than she has to', Date.now() - t0 > 14000 && Date.now() - t0 < 25000, `${((Date.now() - t0) / 1000 + 3).toFixed(0)} s`);
  // to the other one's side
  await a.p.evaluate(() => { game.player.invuln = 99; }); await wait(1200); await take(b, 'crab'); await b.p.waitForFunction(() => game.caught.me.stage === 'choose', { timeout: 6000 }).catch(() => {}); await b.p.keyboard.press('Digit3'); await b.p.waitForFunction(() => !game.caught.on && game.player.control, { timeout: 9000 }).catch(() => {}); await wait(700);
  const d = await b.p.evaluate(() => game.coop.partner.pos.distanceTo(game.player.pos)); check('Swim to her: right beside her', d < 3, d.toFixed(1));
  // the story goes on while she is choosing: she comes along, whole
  await a.p.evaluate(() => { game.goto(2, { alone: true }); }); await b.p.evaluate(() => { game.goto(2, { alone: true }); }); await wait(5000); await b.p.evaluate(() => { game.player.invuln = 0; }); await a.p.evaluate(() => { game.player.invuln = 99; }); await take(b, 'shark'); await wait(2500); await a.p.evaluate(() => { game.goto(3); }); await wait(9500); const [e, f] = [await see(a), await see(b)], al = await b.p.evaluate(() => [game.player.alive, game.player.visible, game.dying, game.player.mode]);
  check('the sea opens while she is choosing: she is there too, and whole', e.ch === 3 && f.ch === 3 && !f.on && f.ctl && al[0] && al[1] && !al[2] && al[3] === 'swim', J([e.ch, f, al]));
  // and in the sea
  await a.p.evaluate(() => { game.player.invuln = 99; }); await take(b, 'shark'); await wait(1500); const h = await see(a); check('a shark takes her: the other one swims on and is told', h.ctl && h.fade < 0.05 && /shark took/i.test(h.toast), h.toast); await b.p.waitForFunction(() => game.caught.me.stage === 'choose', { timeout: 6000 }).catch(() => {}); await wait(400); await b.p.keyboard.press('Digit2'); await b.p.waitForFunction(() => !game.caught.on && game.player.control, { timeout: 9000 }).catch(() => {}); const v = await see(b); check('Start over for two: only she goes back, to the start of this part', v.ch === 3 && v.ctl && Math.abs(v.z + 100) < 8 && (await see(a)).ch === 3, J([v.z]));
  // the other one leaves while she is thinking: no clock any more, and nobody to swim to
  await wait(600); await take(b, 'shark'); await b.p.waitForFunction(() => game.caught.me.stage === 'choose', { timeout: 6000 }).catch(() => {}); await wait(500); const face = () => b.p.evaluate(() => [document.getElementById('caught').classList.contains('timed'), document.querySelectorAll('#caught .ct-tile')[2].textContent, document.getElementById('caught').textContent.includes('has left')]); const f0 = await face(); await a.p.evaluate(() => { game.net.close(); }); await wait(2500); const f1 = await face();
  check('the other one leaves while she is asked: the tiles know of it', f0[0] && /swim to|run to/.test(f0[1]) && !f1[0] && !/swim to|run to/.test(f1[1]) && f1[2], J([f0, f1])); await b.p.keyboard.press('Digit1'); await b.p.waitForFunction(() => !game.caught.on && game.player.control, { timeout: 9000 }).catch(() => {}); check('   and she goes on', !(await see(b)).on);
  check('two windows: no errors', !a.errs.length && !b.errs.length, a.errs.concat(b.errs).slice(0, 3).join(' | '));
}
if (arg('two', null)) await two(); else await one();
console.log(failed ? `${failed} FAILED` : 'ALL PASS'); process.exit(failed ? 1 : 0);
