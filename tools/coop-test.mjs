// Two real Chrome windows in one room. Part 1 checks the co-op features one by one;
// part 2 plays the whole game in one window while the other follows, to the results screen.
//   npm run build && (npx wrangler dev -c wrangler.next.jsonc --port 8787 &) && node tools/coop-test.mjs
//   node tools/coop-test.mjs https://hatchling-next.my-labs.workers.dev      (against staging)
import puppeteer from 'puppeteer-core';
const base = process.argv[2] || 'http://localhost:8787';
const only = process.argv[3] || 'all';
const launch = () => puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new',
  args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--window-size=960,600', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'],
  defaultViewport: { width: 960, height: 600 }, protocolTimeout: 600000,
});
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const results = []; let failed = 0;
const check = (name, ok, info = '') => { results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${info ? '  (' + info + ')' : ''}`); if (!ok) failed++; console.log(results[results.length - 1]); };
const page = async (br, url) => { const p = await br.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(String(e).slice(0, 200))); p.on('console', (m) => { if (m.type() === 'error' && !/favicon|404/.test(m.text())) errs.push('console: ' + m.text().slice(0, 200)); }); await p.goto(url); return { p, errs }; };
const inRoom = (pg) => pg.p.waitForFunction(() => window.game && game.net && game.net.status === 'open', { timeout: 90000 });
const playing = (pg) => pg.p.waitForFunction(() => window.game && game.chapter && game.state === 'play', { timeout: 90000 });
const A = await launch(), B = await launch();

if (only === 'all' || only === 'features') {
  const room = 'feat' + Math.random().toString(36).slice(2, 8);
  const a = await page(A, `${base}/?ch=1&nolock&mute&q=low&room=${room}&pid=alpha&sp=loggerhead`);
  const b = await page(B, `${base}/?ch=1&nolock&mute&q=low&room=${room}&pid=bravo&sp=green`);
  await playing(a); await playing(b); await inRoom(a); await inRoom(b); await wait(2000);
  const seen = (pg) => pg.p.evaluate(() => { const r = game.players.find((q) => q.remote); return r ? { sp: r.species.id, vis: r.visible, x: r.pos.x, z: r.pos.z, name: r.name } : null; });
  const sa = await seen(a), sb = await seen(b);
  check('each sees the other, as her own species', !!(sa && sb && sa.vis && sb.vis && sa.sp === 'green' && sb.sp === 'loggerhead'), JSON.stringify([sa && sa.sp, sb && sb.sp]));
  check('they hatch side by side, not inside each other', !!(sa && sb) && Math.abs(sa.x - (await a.p.evaluate(() => game.player.pos.x))) > 0.3);
  // smooth remote movement: A walks, B samples her position every frame and looks for jumps
  await a.p.evaluate(() => { game.player.invuln = 999; game.input.keys.add('KeyW'); });
  const motion = await b.p.evaluate(() => new Promise((res) => { const r = game.players.find((q) => q.remote); const z = []; const t0 = performance.now(); const tick = () => { z.push(r.pos.z); if (performance.now() - t0 < 3000) requestAnimationFrame(tick); else { let big = 0, moved = Math.abs(z[z.length - 1] - z[0]); for (let i = 1; i < z.length; i++) big = Math.max(big, Math.abs(z[i] - z[i - 1])); res({ n: z.length, moved, big }); } }; tick(); }));
  await a.p.evaluate(() => game.input.keys.delete('KeyW'));
  check('remote movement is smooth', motion.moved > 2 && motion.big < 0.6, JSON.stringify(motion));
  // talking
  await a.p.evaluate(() => { game.coop.emote('heart'); });
  await wait(600);
  check('a heart from one is seen by the other', (await b.p.evaluate(() => game.coop.pops.length)) > 0);
  await wait(900);
  await b.p.evaluate(() => { game.coop.emote('spin'); });
  await wait(500);
  check('a spin from one is seen by the other', (await a.p.evaluate(() => { const r = game.players.find((q) => q.remote); return r.spinT || 0; })) > 0);
  // rescue from a crab: A is grabbed, B goes to her and taps
  await a.p.evaluate(() => { game.player.invuln = 0; game.chapter.grabbed('crab', { isPlayer: true, player: game.player }); });
  await wait(700);
  check('the partner sees that she is caught', await b.p.evaluate(() => { const r = game.players.find((q) => q.remote); return !!r.grabbed; }));
  await b.p.evaluate(() => { const r = game.players.find((q) => q.remote); game.player.invuln = 999; game.player.pos.set(r.pos.x + 0.5, r.pos.y, r.pos.z + 0.4); });
  await wait(400);
  await b.p.evaluate(() => { game.input.pressed.add('Space'); });
  await wait(1200);
  const freed = await a.p.evaluate(() => ({ grab: !!game.chapter.grab, grabbed: !!game.player.grabbed, caught: game.stats.caught }));
  check('a tap beside her frees her from the crab', !freed.grab && !freed.grabbed && !freed.caught, JSON.stringify(freed));
  // on to the reef: one leads, the other follows; then flippers
  await a.p.evaluate(() => { game.goto(3); });
  await b.p.waitForFunction(() => game.chapterIndex === 3, { timeout: 30000 }).catch(() => {});
  check('when one moves on, the other is taken along', (await b.p.evaluate(() => game.chapterIndex)) === 3);
  await wait(2500);
  await b.p.evaluate(() => { const r = game.players.find((q) => q.remote); game.player.pos.set(r.pos.x + 0.5, r.pos.y, r.pos.z); game.player.vel.set(0, 0, 0); game.input.keys.add('KeyF'); });
  await a.p.evaluate(() => { game.input.keys.add('KeyF'); });
  await wait(2500);
  const la = await a.p.evaluate(() => ({ k: game.coop.linkK, boost: game.player.linkBoost, d: game.player.pos.distanceTo(game.players.find((q) => q.remote).pos) }));
  const lb = await b.p.evaluate(() => ({ k: game.coop.linkK, boost: game.player.linkBoost }));
  check('holding flippers makes both faster', la.k > 0.5 && lb.k > 0.5 && la.boost > 1.2 && lb.boost > 1.2, JSON.stringify([la, lb]));
  await a.p.evaluate(() => game.input.keys.delete('KeyF')); await b.p.evaluate(() => game.input.keys.delete('KeyF'));
  // rescue from a net
  await a.p.evaluate(() => { game.player.entangled = { ghost: true }; });
  await wait(700);
  check('the partner sees her in a net', await b.p.evaluate(() => !!game.players.find((q) => q.remote).entangled));
  await a.p.evaluate(() => { game.player.entangled = null; });
  // B reloads: same seat, same chapter
  const seat = await b.p.evaluate(() => game.net.slot);
  await b.p.reload();
  await playing(b); await inRoom(b);
  await b.p.waitForFunction(() => game.chapterIndex === 3, { timeout: 30000 }).catch(() => {});
  await wait(1500);
  const rb = await b.p.evaluate(() => ({ slot: game.net.slot, ch: game.chapterIndex, players: game.players.length })), ra = await a.p.evaluate(() => ({ players: game.players.length, ch: game.chapterIndex }));
  check('a reload rejoins the same seat in the room’s chapter', rb.slot === seat && rb.ch === 3 && rb.players === 2 && ra.players === 2, JSON.stringify([rb, ra]));
  // A leaves: B is told, and stays in her game
  await a.p.close(); await wait(1500);
  check('a clean goodbye when one leaves', (await b.p.evaluate(() => game.players.length)) === 1 && (await b.p.evaluate(() => game.state)) === 'play');
  check('no page errors in the feature run', a.errs.length + b.errs.length === 0, a.errs.concat(b.errs).slice(0, 3).join(' | '));
  await b.p.close();
}

if (only === 'all' || only === 'play') {
  // the invitation, from the title screen
  const a = await page(A, `${base}/?nolock&mute&q=low&pid=alpha2`);
  await a.p.waitForFunction(() => window.game && game.state === 'title', { timeout: 90000 });
  await a.p.click('#togetherBtn');
  await inRoom(a);
  const link = await a.p.evaluate(() => document.getElementById('coopLink').value);
  check('“Play together” makes a private link', /[?&]room=[a-z0-9]{6,16}/.test(link), link.replace(/room=.*/, 'room=...'));
  const b = await page(B, link + '&nolock&mute&q=low&pid=bravo2');
  await b.p.waitForFunction(() => window.game && game.state === 'title', { timeout: 90000 });
  await inRoom(b); await wait(1500);
  check('the host sees her partner arrive on the title screen', /is here/.test(await a.p.evaluate(() => document.getElementById('coopStatus').textContent)));
  await a.p.click('#beginBtn'); await playing(a); await wait(1200);
  await b.p.evaluate(() => { game.cycleSpecies(1); });
  await b.p.click('#beginBtn'); await playing(b); await wait(1500);
  check('both begin in the egg', (await a.p.evaluate(() => game.chapterIndex)) === 0 && (await b.p.evaluate(() => game.chapterIndex)) === 0);
  // A plays her whole life; B is carried along chapter by chapter
  const trace = [];
  const watcher = (async () => { for (let i = 0; i < 400; i++) { const ca = await a.p.evaluate(() => [game.chapterIndex, game.state]).catch(() => null), cb = await b.p.evaluate(() => [game.chapterIndex, game.state]).catch(() => null); if (!ca || !cb) break; trace.push([ca[0], cb[0]]); if (ca[1] === 'results' && cb[1] === 'results') break; await wait(1000); } })();
  const played = await a.p.evaluate(async () => { const r = await bench.play(game, 300000); return { stage: r.stage, of: r.of, state: r.state, errs: r.errs }; });
  await b.p.waitForFunction(() => game.state === 'results', { timeout: 60000 }).catch(() => {});
  await watcher;
  check('one window plays all eight chapters to the results', played.state === 'results' && played.stage === played.of, JSON.stringify(played).slice(0, 200));
  const chapters = [...new Set(trace.map((t) => t[1]))];
  const lag = trace.filter((t) => t[1] < t[0]).length;
  check('the other window follows through every chapter', (await b.p.evaluate(() => game.state)) === 'results' && chapters.length >= 6, `B chapters ${chapters.join(',')}  seconds behind ${lag}`);
  check('no page errors in the playthrough', a.errs.length + b.errs.length === 0, a.errs.concat(b.errs).slice(0, 3).join(' | '));
}
console.log(failed ? `\n${failed} FAILED` : '\nALL PASS');
await A.close(); await B.close();
process.exit(failed ? 1 : 0);
