// Two real Chrome windows in one room. Part 1 checks the co-op features one by one;
// part 2 plays the whole game in one window while the other follows, to the results screen;
// part 3 is the treasure hunt; part 4 (world) checks that the two windows show one world:
// the same clock, swash, siblings, gulls, crabs and sharks, through a change of host and back;
// part 5 (today) is the day's outing for two: one start takes both, missions and stamps are the room's,
// the reef run wants both turtles, and the reef garden is kept by the room through leaving and coming back.
//   node tools/coop-test.mjs http://localhost:8787 world      (one part alone: features | play | hunt | world | today)
//   npm run build && (npx wrangler dev -c wrangler.next.jsonc --port 8787 &) && node tools/coop-test.mjs
//   node tools/coop-test.mjs https://hatchling-next.my-labs.workers.dev      (against staging)
import puppeteer from 'puppeteer-core';
const base = process.argv[2] || 'http://localhost:8787';
const only = process.argv[3] || 'all';
const open_ = []; // (every browser this test opens is closed with it, also when it fails)
process.on('exit', () => { for (const b of open_) { try { b.process().kill(); } catch (e) { /* closed already */ } } });
const launch = async () => { const b = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new',
  args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--window-size=960,600', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'],
  defaultViewport: { width: 960, height: 600 }, protocolTimeout: 600000,
}); open_.push(b); return b; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const results = []; let failed = 0;
const check = (name, ok, info = '') => { results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${info ? '  (' + info + ')' : ''}`); if (!ok) failed++; console.log(results[results.length - 1]); };
const page = async (br, url) => { const p = await br.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(String(e.stack || e).slice(0, 420))); p.on('console', (m) => { if (m.type() === 'error' && !/favicon|404/.test(m.text())) errs.push('console: ' + m.text().slice(0, 200)); }); await p.goto(url); return { p, errs }; };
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
  // (the jump came from the beach: put her in open water over the reef, as the story would have)
  await a.p.evaluate(() => { const P = game.player; P.placeAt(new P.pos.constructor(0, -6, -120), Math.PI, 'swim'); P.vel.set(0, 0, 0); });
  await wait(1500);
  // (the other window may still be busy with the sea it just loaded: it must have seen her arrive before it goes to her side)
  await b.p.waitForFunction(() => { const r = game.players.find((q) => q.remote); return r && Math.abs(r.pos.z + 120) < 3; }, { timeout: 20000 }).catch(() => {});
  await b.p.evaluate(() => { const r = game.players.find((q) => q.remote), P = game.player; P.placeAt(new P.pos.constructor(r.pos.x + 0.5, r.pos.y, r.pos.z), Math.PI, 'swim'); P.vel.set(0, 0, 0); game.input.keys.add('KeyF'); });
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
  // the book is shared: what one has met is in the other's field guide, and her hitchhiker rides on her turtle in both windows
  {
    const before = await b.p.evaluate(() => Object.keys(game.album.exportState().c).length);
    const id = await a.p.evaluate(() => { const A = game.album; const st = A.exportState(); A.wear.set('sprig'); const pick = ['manta', 'whale_shark', 'rices_whale', 'anglerfish', 'goliath_grouper'].find((k) => !st.c[k]); const ok = pick ? A.guide.earn('c', pick) : null; return { pick, ok: !!ok, wear: A.currentAccessory(), n: Object.keys(A.exportState().c).length }; });
    await b.p.waitForFunction((n) => Object.keys(game.album.exportState().c).length > n, { timeout: 15000 }, before).catch(() => {});
    await b.p.waitForFunction(() => { const q = game.players.find((p) => p.remote); return q && q.model && q.model.accessoryId === 'sprig'; }, { timeout: 15000 }).catch(() => {});
    const got = await b.p.evaluate(() => { const q = game.players.find((p) => p.remote); return { n: Object.keys(game.album.exportState().c).length, wear: q && q.model ? q.model.accessoryId || null : null }; });
    check('one field guide for two: a page earned by one is in the other’s book', got.n > before, JSON.stringify({ before, after: got.n, earned: id }));
    check('her hitchhiker rides on her turtle in her partner’s window', id.wear === 'sprig' && got.wear === 'sprig', JSON.stringify({ hers: id.wear, seen: got.wear }));
  }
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
  await a.p.click('#beginBtn'); await a.p.evaluate(() => { if (document.getElementById('beginning')?.classList.contains('show')) document.getElementById('bgGo').click(); }); await playing(a); await wait(1200);
  await b.p.evaluate(() => { game.cycleSpecies(1); });
  await b.p.click('#beginBtn'); await b.p.evaluate(() => { if (document.getElementById('beginning')?.classList.contains('show')) document.getElementById('bgGo').click(); }); await playing(b); await wait(1500);
  check('both begin in the egg', (await a.p.evaluate(() => game.chapterIndex)) === 0 && (await b.p.evaluate(() => game.chapterIndex)) === 0);
  // A plays her whole life; B is carried along chapter by chapter (on the screen: out of her egg and into the sea each goes by herself)
  // (whoever has touched no key for a whole minute is taken along, and nobody sooner: B's minute is over already. See Chapter.stays)
  await b.p.evaluate(() => { game.idle = 60; });
  const trace = [];
  const watcher = (async () => { for (let i = 0; i < 400; i++) { const ca = await a.p.evaluate(() => [game.chapterIndex, game.state]).catch(() => null), cb = await b.p.evaluate(() => [game.chapterIndex, game.state]).catch(() => null); if (!ca || !cb) break; trace.push([ca[0], cb[0]]); if (ca[1] === 'results' && cb[1] === 'results') break; await wait(1000); } })();
  const played = await a.p.evaluate(async () => { const r = await bench.play(game, 300000); return { stage: r.stage, of: r.of, state: r.state, errs: r.errs }; });
  await b.p.waitForFunction(() => game.state === 'results', { timeout: 60000 }).catch(() => {});
  await watcher;
  check('one window plays all eight chapters to the results', played.state === 'results' && played.stage === played.of, JSON.stringify(played).slice(0, 200));
  const chapters = [...new Set(trace.map((t) => t[1]))];
  const lag = trace.filter((t) => t[1] < t[0]).length;
  check('the other window follows through every chapter', (await b.p.evaluate(() => game.state)) === 'results' && chapters.length >= 5 && [3, 6, 7].every((c) => chapters.includes(c)), `B chapters ${chapters.join(',')}  seconds behind ${lag}`);
  check('no page errors in the playthrough', a.errs.length + b.errs.length === 0, a.errs.concat(b.errs).slice(0, 3).join(' | '));
}
if (only === 'all' || only === 'hunt') {
  // the freighter: one holds the chart, the other the list; finds, the song and the door are shared
  const room = 'hunt' + Math.random().toString(36).slice(2, 8);
  const a = await page(A, `${base}/?ch=3&g=0.7&nolock&mute&q=low&room=${room}&pid=alpha3&sp=loggerhead`);
  const b = await page(B, `${base}/?ch=3&g=0.7&nolock&mute&q=low&room=${room}&pid=bravo3&sp=green`);
  await playing(a); await playing(b); await inRoom(a); await inRoom(b); await wait(2500);
  const go = (pg) => pg.p.evaluate(() => { const P = game.player, W = game.wreck; P.invuln = 999; P.growth = 0.7; const at = W.toWorld(new P.pos.constructor(-17, 8, -24)); P.placeAt(at, 0, 'swim'); game.rig.snap(P); });
  await a.p.waitForFunction(() => game.wreck && game.wreck.ready && game.hunt, { timeout: 60000 }); await b.p.waitForFunction(() => game.wreck && game.wreck.ready && game.hunt, { timeout: 60000 });
  await go(a); await go(b); await wait(2500);
  const st = (pg) => pg.p.evaluate(() => ({ state: game.hunt.state, items: game.hunt.items.map((it) => it.spot.id + ':' + it.note).join(','), song: game.hunt.song.join(''), found: game.hunt.found.size, chart: game.hunt.hasChart, list: game.hunt.hasList, slot: game.net.slot, door: game.wreck.doorOpen }));
  let sa = await st(a), sb = await st(b);
  check('both windows begin the same hunt', sa.state === 'hunt' && sb.state === 'hunt' && sa.items === sb.items && sa.song === sb.song && sa.items.length > 10, sa.items);
  check('one holds the chart, the other the list', (sa.chart !== sb.chart) && (sa.list !== sb.list) && (sa.chart || sa.list) && (sb.chart || sb.list), JSON.stringify([[sa.slot, sa.chart, sa.list], [sb.slot, sb.chart, sb.list]]));
  // A finds three, B finds two
  const take = (pg, i) => pg.p.evaluate((i) => { const it = game.hunt.items[i], P = game.player; P.placeAt(it.spot.pos.clone().add(new P.pos.constructor(0, 0.5, 0)), 0, 'swim'); }, i);
  for (const i of [0, 1, 2]) { await take(a, i); await wait(700); }
  sb = await st(b);
  check('what one finds, the other has too', sb.found === 3, `B sees ${sb.found} of 3`);
  for (const i of [3, 4]) { await take(b, i); await wait(700); }
  await wait(800);
  sa = await st(a); sb = await st(b);
  check('five finds turn the hunt into the song for both', sa.state === 'song' && sb.state === 'song' && sa.found === 5, JSON.stringify([sa.state, sb.state]));
  // B rejoins mid-hunt: she gets what is already found
  await b.p.reload(); await playing(b); await inRoom(b);
  await b.p.waitForFunction(() => game.wreck && game.wreck.ready && game.hunt, { timeout: 60000 });
  await go(b); await wait(3000);
  sb = await st(b);
  check('a reload comes back to the same hunt, already at the song', sb.state === 'song' && sb.found === 5 && sb.items === sa.items, JSON.stringify([sb.state, sb.found]));
  // the two sing it together: A takes the first three notes, B the last two
  const singOne = (pg, k) => pg.p.evaluate(async (k) => { const H = game.hunt, P = game.player, n = H.song[k], c = H.choir[n]; for (let i = 0; i < 90 && H.songAt <= k && H.state === 'song'; i++) { P.pos.copy(c.pos); P.vel.set(0, 0, 0); await new Promise((r) => setTimeout(r, 33)); } P.placeAt(H.choirBase.clone().add(new P.pos.constructor(0, 7, 0)), 0, 'swim'); return H.songAt; }, k);
  for (const k of [0, 1, 2]) { await singOne(a, k); await wait(1100); }
  sb = await b.p.evaluate(() => game.hunt.songAt);
  check('notes sung by one count for the other', sb === 3, `B hears ${sb} of 3`);
  for (const k of [3, 4]) { await singOne(b, k); await wait(1100); }
  await wait(4500);
  sa = await st(a); sb = await st(b);
  check('the song opens the captain\'s door in both windows', sa.state === 'open' && sb.state === 'open' && sa.door && sb.door, JSON.stringify([sa.state, sb.state, sa.door, sb.door]));
  await a.p.evaluate(() => { const d = game.wreck.treasure.find((t) => t.id === 'captains_desk'), P = game.player; P.placeAt(d.pos.clone().add(new P.pos.constructor(0, 0.6, 0)), 0, 'swim'); });
  await wait(2000);
  sa = await st(a); sb = await st(b);
  check('the ship\'s log ends the hunt for both', sa.state === 'done' && sb.state === 'done', JSON.stringify([sa.state, sb.state]));
  check('no page errors in the hunt', a.errs.length + b.errs.length === 0, a.errs.concat(b.errs).slice(0, 3).join(' | '));
  await a.p.close(); await b.p.close();
}
if (only === 'all' || only === 'world') {
  // one world: what is not a player's own turtle is the same in both windows
  const room = 'wrld' + Math.random().toString(36).slice(2, 8);
  const url = (pid, sp) => `${base}/?ch=1&nolock&mute&q=low&room=${room}&pid=${pid}&sp=${sp}`;
  let a = await page(A, url('alphaW', 'loggerhead'));
  // (the first window must hold the first seat before the second opens: over the internet the second can win the race
  // to the room, and then she is the host and every check below names the wrong window)
  await inRoom(a);
  const b = await page(B, url('bravoW', 'green'));
  // both windows read their world in the first frame after the same wall-clock instant (they share this machine's clock)
  const read = (pg, at) => pg.p.evaluate((at) => new Promise((res) => {
    const tick = () => {
      if (Date.now() < at) return requestAnimationFrame(tick);
      const G = game, W = G.world, L = G.beachLife, P = G.player, R = G.players.find((q) => q.remote);
      res({
        time: G.time, sky: G.skyClock.ms, skyType: G.skyfx.skyType, role: W.role, ch: G.chapterIndex, slot: G.net.slot, host: G.net.isHost,
        swash: [-25, 0, 25].map((x) => W.swash(x)),
        sibs: G.crowd.agents.filter((q) => q.active).map((q) => [q.data.rid, q.pos.x, q.pos.z, q.state]),
        gulls: L.gulls.map((g) => [g.pos.x, g.pos.y, g.pos.z, g.state, g.vel.x, g.vel.y, g.vel.z]),
        crabs: L.crabs.map((c) => [c.pos.x, 0, c.pos.z, c.state, c.carry && c.carry.isPlayer ? L.idOf(c.carry) : 0]),
        sharks: G.sharks.map((q) => [q.pos.x, q.pos.y, q.pos.z, q.state, Math.sin(q.yaw) * Math.cos(q.pitch) * q.speed, Math.sin(q.pitch) * q.speed, Math.cos(q.yaw) * Math.cos(q.pitch) * q.speed, q.seen >= W.frame - 2 ? 1 : 0]),
        boats: G.boats.boats.map((q) => q.x), whale: [G.whale.pos.x, G.whale.pos.y, G.whale.pos.z],
        stats: [G.stats.siblingsTotal || 0, G.stats.siblingsLost || 0],
        // (the line the run's HUD shows: "Siblings n of m")
        hud: `Siblings ${G.crowd.agents.filter((q) => (q.data && q.data.reached) || (q.active && !(q.data && q.data.guest) && ['run', 'emerge', 'lured', 'swim'].includes(q.state))).length} of ${G.stats.siblingsTotal || 0}`,
        me: [P.pos.x, P.pos.y, P.pos.z], her: R ? [R.pos.x, R.pos.y, R.pos.z] : null, grabbed: !!P.grabbed, herGrabbed: !!(R && R.grabbed),
        grab: G.chapter && G.chapter.grab ? G.chapter.grab.by : null, caught: G.stats.caught, health: P.health / P.maxHealth,
        sent: { ...G.net.sent }, said: (window.__said || []).slice(), fps: G.fps,
        // (this window stood still for a quarter second or more in the last second and a half: a hitch of the machine, not of the game)
        stalled: performance.now() - W.stalledAt < 1500,
      });
    };
    tick();
  }), at);
  const both = async () => { const at = Date.now() + 120; return Promise.all([read(a, at), read(b, at)]); };
  // for the looks that compare where things are: both windows running freely (a window that has just stood still shows
  // the world as it was; it catches up within a second). Looks set aside are counted and reported.
  let stalls = 0;
  const steady = async () => { for (let i = 0; i < 12; i++) { const r = await both(); if (!r[0].stalled && !r[1].stalled) return r; stalls++; await wait(400); } return both(); };
  const dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
  // "At the same moment" means at the same game time. The two readings are a frame apart at most (the game times
  // say by how much): something fast, like a gull coming in off the water, is brought on by its own speed for that long.
  const gap = (p, q, dt) => Math.hypot(p[0] - q[0] - q[4] * dt, p[1] - q[1] - q[5] * dt, p[2] - q[2] - q[6] * dt);
  const f2 = (v) => Math.round(v * 100) / 100;
  // siblings are told apart by the number each was given when she hatched (it outlives a change of host)
  const sibGap = (x, y) => { const m = new Map(y.sibs.map((s) => [s[0], s])); let far = 0, lone = 0, other = 0; for (const s of x.sibs) { const t = m.get(s[0]); if (!t) { lone++; continue; } far = Math.max(far, Math.hypot(s[1] - t[1], s[2] - t[2])); if (s[3] !== t[3]) other++; } return { far, lone: lone + (y.sibs.length - (x.sibs.length - lone)), other }; };
  // what became of one window's siblings between two looks: how many are the same ones, how many are new (none should be:
  // nobody is hatched again), how many went back up the beach (none should: a reset would put them at the nest), how far the rest moved
  const since = (was, now) => { const m = new Map(was.sibs.map((s) => [s[0], s])); const o = { kept: 0, fresh: 0, back: 0, jump: 0 }; for (const s of now.sibs) { const t = m.get(s[0]); if (!t) { o.fresh++; continue; } o.kept++; if (['taken', 'lured'].includes(s[3]) || ['taken', 'lured'].includes(t[3])) continue; if (s[2] > t[2] + 1.5) o.back++; o.jump = Math.max(o.jump, Math.hypot(s[1] - t[1], s[2] - t[2])); } return o; };
  const prep = (pg) => pg.p.evaluate(() => { game.player.invuln = 999; window.__said = []; const e = game.net.event.bind(game.net); game.net.event = (k, d) => { window.__said.push(k); e(k, d); }; });
  await playing(a); await playing(b); await inRoom(a); await inRoom(b);
  await prep(a); await prep(b);
  await wait(10000);
  let [sa, sb] = await steady();
  check('the host decides the world and her partner follows', sa.role === 'lead' && sb.role === 'follow' && sa.host && !sb.host, JSON.stringify([sa.role, sb.role]));
  check('one game clock: the same game time after ten seconds together', Math.abs(sa.time - sb.time) < 0.2, `${f2(sa.time)} and ${f2(sb.time)}, ${Math.round(Math.abs(sa.time - sb.time) * 1000)} ms apart`);
  check('one sky: the same moment and the same clouds', Math.abs(sa.sky - sb.sky) < 4000 && sa.skyType === sb.skyType, `${f2(Math.abs(sa.sky - sb.sky) / 1000)} s of sky apart, ${sa.skyType} and ${sb.skyType}`);
  // the run: the host crawls for the sea (the sky turns and the gulls come), both are left alone by the hunters, and the world is read twice a second
  await a.p.evaluate(() => game.input.keys.add('KeyW'));
  const bytes0 = sa.sent, bytesB = sb.sent, t0 = Date.now(), sky0 = sa.sky;
  const W = { swash: 0, clock: 0, sky: 0, sib: 0, lone: [], sibState: 0, sibN: 0, gull: 0, gullAt: '', crab: 0, crabAt: '', hunterSame: 0, hunterAll: 0, hunterBusy: 0, n: 0, alive: [] };
  const measure = (x, y) => {
    W.n++;
    W.clock = Math.max(W.clock, Math.abs(x.time - y.time));
    // (the sky turns a minute for every second she crawls: the two readings are compared at the same game time, see gap)
    const pace = W.last && x.time > W.last.time ? (x.sky - W.last.sky) / (x.time - W.last.time) : 0;
    W.sky = Math.max(W.sky, Math.abs(x.sky - y.sky - pace * (x.time - y.time)) / 1000); W.last = x;
    for (let i = 0; i < 3; i++) W.swash = Math.max(W.swash, Math.abs(x.swash[i] - y.swash[i]));
    const g = sibGap(x, y);
    W.sib = Math.max(W.sib, g.far); W.lone.push(g.lone); W.sibState += g.other; W.sibN += x.sibs.length;
    x.gulls.forEach((h, i) => { const g = gap(h, y.gulls[i], x.time - y.time); if (g > W.gull) { W.gull = g; W.gullAt = h[3]; } W.hunterAll++; if (h[3] === y.gulls[i][3]) W.hunterSame++; if (!['away', 'loaf', 'patrol'].includes(h[3])) W.hunterBusy++; });
    x.crabs.forEach((h, i) => { const g = dist(h, y.crabs[i]); if (g > W.crab) { W.crab = g; W.crabAt = h[3]; } W.hunterAll++; if (h[3] === y.crabs[i][3]) W.hunterSame++; if (h[3] !== 'hidden') W.hunterBusy++; });
    W.alive.push([x.sibs.length, y.sibs.length, x.stats.join() + ' ' + x.hud, y.stats.join() + ' ' + y.hud]);
  };
  for (let i = 0; i < 20; i++) { [sa, sb] = await steady(); measure(sa, sb); await wait(380); }
  await a.p.evaluate(() => game.input.keys.delete('KeyW'));
  const secs = (Date.now() - t0) / 1000;
  check('the swash front is at the same place at the same moment', W.swash < 0.25, `largest gap ${f2(W.swash)} units over ${W.n} looks, clocks at most ${Math.round(W.clock * 1000)} ms apart`);
  // (the sky runs about a minute for every second of her crawl, in pulses with her strokes: a tenth of a second is six seconds of sky)
  check('the sky drifts slowly, and alike in both windows', W.sky < 2 && sa.sky - sky0 > 0 && sa.sky - sky0 < 120000, `${Math.round((sa.sky - sky0) / 1000)} s of sky went by, the two at most ${f2(W.sky)} s apart`);
  // (one that a gull has just flown off with is gone a twentieth of a second sooner in the window that decides: never for two looks running)
  check('every sibling is within 0.6 units in both windows through ten seconds of the run', W.sib < 0.6 && !W.lone.some((n, i) => n > 1 || (n && W.lone[i + 1])), `largest gap ${f2(W.sib)} units, ${sa.sibs.length} siblings, in another state ${W.sibState} of ${W.sibN} looks, in one window only ${W.lone.filter(Boolean).length} of ${W.lone.length} looks`);
  {
    // (a loss the host has just decided is a twentieth of a second on its way: a look may catch it in flight, never two looks running)
    const off = W.alive.map((n) => n[0] !== n[1] || n[2] !== n[3]), twice = off.some((v, i) => v && off[i + 1]);
    check('the same number of siblings alive, and the same tally', !twice && off.filter(Boolean).length <= 3 && !off[off.length - 1] && W.alive[0][0] > 0, `${W.alive[0].slice(0, 2)} at first, ${W.alive[W.alive.length - 1].slice(0, 2)} at last, total and lost ${sa.stats} and ${sb.stats}, "${sa.hud}" and "${sb.hud}", ${off.filter(Boolean).length} of ${off.length} looks caught a change on its way`);
  }
  // (a hunter that has just changed its mind is a twentieth of a second ahead in the window that decides)
  check('gulls and crabs are within 1 unit and doing the same thing', W.gull < 1 && W.crab < 1 && W.hunterSame / W.hunterAll > 0.97 && W.hunterBusy > 5, `gulls ${f2(W.gull)} units (in a ${W.gullAt}), crabs ${f2(W.crab)} units (in a ${W.crabAt}), same state in ${W.hunterSame} of ${W.hunterAll} looks, ${W.hunterBusy} of them on the move`);
  const rate = (x, y, s) => ({ world: Math.round((y.world - x.world) / s), all: Math.round((y.all - x.all) / s) });
  const beachRate = rate(bytes0, sa.sent, secs);
  check('the host sends under 10 KB a second on the beach', beachRate.all < 10000, `world ${beachRate.world} B/s, with her own turtle ${beachRate.all} B/s; her partner sent ${sb.sent.world - bytesB.world} characters of world in that time`);
  // a crab takes the guest: she waits by a burrow, the host's window decides, both see the crab on her, and the host frees her
  // (most crabs only wave, and a gull may be quicker: she tries one burrow after the other, and the gulls are kept busy)
  for (let i = 0; i < 7 && !(await b.p.evaluate(() => !!game.chapter.grab)); i++) {
    await a.p.evaluate(() => { for (const g of game.beachLife.gulls) g.cool = 99; });
    await b.p.keyboard.press('KeyD', { delay: 60 }); // (somebody is there: whoever has had her hands off the keys for twelve seconds is let be, run.js)
    await b.p.evaluate((i) => { const G = game, P = G.player, L = G.beachLife.crabs.filter((q) => q.state === 'hidden').sort((p, q) => Math.abs(p.home.x - P.pos.x) - Math.abs(q.home.x - P.pos.x)), c = L[i % L.length]; P.placeAt(new P.pos.constructor(c.home.x + 0.4, c.home.y, c.home.z + 2.4), Math.PI, 'land'); P.invuln = 0; G.rig.snap(P); }, i);
    await b.p.waitForFunction(() => game.chapter.grab, { timeout: 7000 }).catch(() => {});
  }
  await wait(500);
  [sa, sb] = await both();
  const hold = sa.crabs.findIndex((c) => c[3] === 'hold' && c[4] === 2);
  check('a crab takes the guest: the host decides it and tells her', hold >= 0 && sb.grab === 'crab' && sb.grabbed && sa.said.includes('w:grab') && !sb.said.includes('w:grab') && sb.role === 'follow', JSON.stringify({ crab: hold, grab: sb.grab, hostSaid: sa.said.filter((k) => k !== 'w:need'), guestSaid: sb.said.filter((k) => k !== 'w:need') }));
  check('both see the crab on her', hold >= 0 && sa.herGrabbed && sb.crabs[hold][3] === 'hold' && dist(sa.crabs[hold], [sa.her[0], 0, sa.her[2]]) < 0.8 && dist(sb.crabs[hold], [sb.me[0], 0, sb.me[2]]) < 0.8, hold >= 0 ? `crab to her: ${f2(dist(sa.crabs[hold], [sa.her[0], 0, sa.her[2]]))} units in the host's window, ${f2(dist(sb.crabs[hold], [sb.me[0], 0, sb.me[2]]))} in her own` : 'no crab holds her');
  await a.p.evaluate(() => { const r = game.players.find((q) => q.remote), P = game.player; P.pos.set(r.pos.x + 0.5, r.pos.y, r.pos.z + 0.4); });
  await wait(400);
  await a.p.evaluate(() => { game.input.pressed.add('Space'); });
  await wait(1200);
  [sa, sb] = await both();
  check('a tap beside her still frees her, and the crab lets go in both windows', !sb.grab && !sb.grabbed && sb.caught === 0 && hold >= 0 && sa.crabs[hold][3] !== 'hold' && sb.crabs[hold][3] !== 'hold', JSON.stringify({ grab: sb.grab, caught: sb.caught, crab: hold >= 0 ? [sa.crabs[hold][3], sb.crabs[hold][3]] : null }));
  await b.p.evaluate(() => { game.player.invuln = 999; });
  // the host stands still for three seconds (paused, or her tab hidden): the guest keeps the world going, and the host takes it back
  {
    const was = (await steady())[1];
    await a.p.evaluate(() => { game.paused = true; });
    await wait(3000);
    const mid = await read(b, Date.now() + 100);
    await a.p.evaluate(() => { game.paused = false; });
    await wait(2000);
    [sa, sb] = await both();
    const g = sibGap(sa, sb), o = since(was, sb);
    check('the host stalls: the guest keeps the world going, and the host takes it back', mid.role === 'lead' && sa.role === 'lead' && sb.role === 'follow' && Math.abs(sa.time - sb.time) < 0.2 && g.far < 0.6 && !o.fresh && !o.back && mid.time > was.time + 2.5, `the guest was "${mid.role}" meanwhile, then ${sa.role} and ${sb.role}, ${Math.round(Math.abs(sa.time - sb.time) * 1000)} ms apart, siblings at most ${f2(g.far)} units apart, none hatched again, none back up the beach`);
  }
  // the host leaves: the guest carries on from what she last saw
  const before = (await both())[1];
  await a.p.close();
  await wait(1500);
  const at1 = Date.now() + 100;
  let after = await read(b, at1);
  {
    const o = since(before, after);
    check('the host leaves: the guest carries on, siblings still where they were', after.role === 'solo' && after.host && o.kept >= before.sibs.length - 3 && o.kept > 0 && !o.fresh && !o.back && o.jump < 4.5 && Math.abs(after.time - before.time - 1.7) < 0.6, `${o.kept} of ${before.sibs.length} still there, none new, none back up the beach, the furthest moved ${f2(o.jump)} units in ${f2(after.time - before.time)} s of game time`);
  }
  await wait(1000);
  const alone = await read(b, Date.now() + 100);
  check('alone in the room, nothing of the world is sent', alone.sent.world === after.sent.world, `${alone.sent.world - after.sent.world} characters in a second`);
  // the first player comes back: the room makes her the host again, and she takes the world over from her partner
  a = await page(A, url('alphaW', 'loggerhead'));
  await playing(a); await inRoom(a);
  const back = Date.now();
  await prep(a);
  await wait(Math.max(0, 3000 - (Date.now() - back)));
  [sa, sb] = await steady();
  {
    const g = sibGap(sa, sb), o = since(alone, sb);
    check('she rejoins as the host and both agree again within 3 s', sa.role === 'lead' && sb.role === 'follow' && Math.abs(sa.time - sb.time) < 0.2 && g.far < 0.6 && g.lone === 0 && sa.sibs.length === sb.sibs.length && sa.sibs.length > 0, `${Math.round(Math.abs(sa.time - sb.time) * 1000)} ms apart, siblings ${sa.sibs.length} and ${sb.sibs.length}, largest gap ${f2(g.far)} units, ${f2((Date.now() - back) / 1000)} s after she began`);
    check('nothing was reset for the one who stayed', o.kept > 0 && !o.fresh && !o.back && sb.time > alone.time + 3 && sb.time < alone.time + 30, `${o.kept} of her ${alone.sibs.length} siblings went on (the others reached the sea or were lost), none hatched again, none back up the beach, game time ${f2(alone.time)} then ${f2(sb.time)}`);
  }
  // the sea: the same sharks in the same places, and a bite on the guest is the host's to decide
  await a.p.evaluate(() => { game.goto(3); });
  await a.p.waitForFunction(() => game.chapterIndex === 3, { timeout: 90000 }).catch(() => {});
  await b.p.waitForFunction(() => game.chapterIndex === 3, { timeout: 90000 }).catch(() => {});
  await wait(1500);
  // both small enough to be hunted and out of harm's way, put where the nearest shark will notice them
  const sea = (pg, at) => pg.p.evaluate((at) => { const P = game.player; P.growth = 0; P.invuln = 999; P.placeAt(new P.pos.constructor(at[0], at[1], at[2]), Math.PI, 'swim'); P.vel.set(0, 0, 0); game.rig.snap(P); }, at);
  await sea(a, [-50, -8, -190]); await sea(b, [-47, -8, -190]);
  await wait(2500);
  const fin = await a.p.evaluate(() => { const P = game.player, s = game.sharks.slice().sort((p, q) => p.pos.distanceTo(P.pos) - q.pos.distanceTo(P.pos))[0]; return [s.pos.x, s.pos.y, s.pos.z]; });
  await sea(a, [fin[0] + 9, fin[1], fin[2] + 5]); await sea(b, [fin[0] + 11, fin[1], fin[2] + 8]);
  await wait(500);
  const S = { far: 0, at: '', same: 0, all: 0, busy: 0, whale: 0 };
  const sent0 = (await both())[0].sent, s0 = Date.now();
  for (let i = 0; i < 24; i++) {
    [sa, sb] = await steady();
    sa.sharks.forEach((h, k) => { if (!h[7] || !sb.sharks[k][7]) return; const g = gap(h, sb.sharks[k], sa.time - sb.time); if (g > S.far) { S.far = g; S.at = h[3]; } S.all++; if (h[3] === sb.sharks[k][3]) S.same++; if (h[3] !== 'patrol') S.busy++; });
    S.whale = Math.max(S.whale, dist(sa.whale, sb.whale));
    await wait(380);
  }
  const seaRate = rate(sent0, sa.sent, (Date.now() - s0) / 1000);
  check('sharks are within 2 units in both windows and doing the same thing', S.all > 0 && S.far < 2 && S.same / S.all > 0.95, `largest gap ${f2(S.far)} units (on ${S.at}), same state in ${S.same} of ${S.all} looks (${S.busy} on the hunt), the whale ${f2(S.whale)} units apart`);
  check('the same clock at sea', Math.abs(sa.time - sb.time) < 0.2 && Math.abs(sa.sky - sb.sky) < 4000, `${Math.round(Math.abs(sa.time - sb.time) * 1000)} ms and ${f2(Math.abs(sa.sky - sb.sky) / 1000)} s of sky apart`);
  check('the host sends under 10 KB a second at sea', seaRate.all < 10000, `world ${seaRate.world} B/s, with her own turtle ${seaRate.all} B/s`);
  // the host gets out of the way and cannot be bitten; the guest waits where a shark will find her
  // (by being out of reach: made to be nearly grown she drew the guest up after her, and no shark hunts a grown turtle)
  await a.p.evaluate(() => { const P = game.player; P.invuln = 90; });
  await a.p.evaluate(() => { window.__said.length = 0; }); await b.p.evaluate(() => { window.__said.length = 0; });
  for (let i = 0; i < 60; i++) {
    const hurt = await b.p.evaluate(() => { const P = game.player, s = game.sharks.slice().sort((p, q) => p.pos.distanceTo(P.pos) - q.pos.distanceTo(P.pos))[0]; if (P.health < P.maxHealth) return true; P.invuln = 0; if (s.pos.distanceTo(P.pos) > 7) P.placeAt(s.pos.clone().add(new P.pos.constructor(3, 1.5, 3)), Math.PI, 'swim'); return false; });
    if (hurt) break;
    await wait(500);
  }
  [sa, sb] = await both();
  check('a shark bites the guest: the host decides it and tells her', (sb.health < 1) && sa.said.includes('w:bite') && !sb.said.includes('w:bite'), JSON.stringify({ health: f2(sb.health), hostSaid: [...new Set(sa.said)], guestSaid: [...new Set(sb.said)] }));
  // the last wave of hatchlings: the host closes her nest and waits for the guest to close hers, and the two of them watch one clutch run for the sea
  await a.p.evaluate(() => { game.player.invuln = 999; game.goto(7); });
  await b.p.waitForFunction(() => game.chapterIndex === 7, { timeout: 30000 }).catch(() => {});
  await wait(2500);
  await a.p.evaluate(() => { const P = game.player, n = game.chapter.sites[0]; P.placeAt(new P.pos.constructor(n.x + 0.5, 0, n.z - 1.4), 0, 'land'); game.input.keys.add('Space'); });
  await a.p.waitForFunction(() => game.chapter.stage === 'closed', { timeout: 90000 }).catch(() => {});
  await a.p.evaluate(() => game.input.keys.delete('Space'));
  await wait(3000);
  const w8 = [await a.p.evaluate(() => game.chapter.stage + ', ' + document.getElementById('tips').textContent), await b.p.evaluate(() => game.chapter.stage)];
  // (the guest hears it from seat 0, which is somebody too: the place is taken, there is a hole, and it is closed)
  const heard = (pg, id) => pg.p.evaluate((id) => { const C = game.chapter, s = C.sites.find((q) => q.id === id), q = C.dug.find((d) => !d.mine); return [s ? s.by || '' : null, !!q, !!(q && q.shut), C.mate]; }, id), h1 = await heard(b, await a.p.evaluate(() => game.stats.site));
  await b.p.evaluate(() => { const P = game.player, n = game.chapter.sites[1]; P.placeAt(new P.pos.constructor(n.x + 0.5, 0, n.z - 1.4), 0, 'land'); game.input.keys.add('Space'); });
  await b.p.waitForFunction(() => ['closed', 'done', 'finale'].includes(game.chapter.stage), { timeout: 90000 }).catch(() => {});
  await b.p.evaluate(() => game.input.keys.delete('Space'));
  await a.p.waitForFunction(() => ['done', 'finale'].includes(game.chapter.stage), { timeout: 5000 }).catch(() => {});
  const nests = [await a.p.evaluate(() => [game.chapter.stage, game.stats.nested, game.stats.site]), await b.p.evaluate(() => [game.chapter.stage, game.stats.nested, game.stats.site])];
  check('who closes her nest first waits for the other, and each has a nest of her own', w8[0].startsWith('closed') && ['surf', 'crawl'].includes(w8[1]) && nests.every((n) => n[1] && ['done', 'finale'].includes(n[0])) && nests[0][2] !== nests[1][2], JSON.stringify([w8, nests]));
  const h2 = await heard(a, nests[1][2]); check('each window knows the nest of the other one: whose place it is, the hole, and that it is closed', [h1, h2].every((h) => h[0] && h[1] && h[2] && h[3] === 'closed'), JSON.stringify([h1, h2]));
  await b.p.waitForFunction(() => game.chapterIndex === 7 && (game.chapter.stage === 'done' || game.chapter.stage === 'finale'), { timeout: 5000 }).catch(() => {});
  const told = await b.p.evaluate(() => game.chapter.stage);
  await a.p.waitForFunction(() => game.crowd.activeCount > 12 && game.crowd.agents.some((q) => q.active && q.state === 'run'), { timeout: 90000 }).catch(() => {});
  // (the wave hatches several a second and word of each goes out with the next round: over the internet two or three
  // can be on their way at one look. Each must still be in both windows a look later, which `far` and the count check)
  const F = { far: 0, lone: 0, n: 0, sky: 0 };
  for (let i = 0; i < 8; i++) { [sa, sb] = await steady(); const g = sibGap(sa, sb); F.far = Math.max(F.far, g.far); F.lone = Math.max(F.lone, g.lone); F.n = Math.max(F.n, sa.sibs.length); F.sky = Math.max(F.sky, Math.abs(sa.sky - sb.sky) / 1000); await wait(380); }
  check('the last wave of hatchlings is one clutch for both', (told === 'done' || told === 'finale') && F.n > 12 && F.far < 0.6 && F.lone <= 3 && F.sky < 4, `her partner's chapter: ${told}, ${F.n} hatchlings, largest gap ${f2(F.far)} units, ${F.lone} seen in one window only at some look, ${f2(F.sky)} s of sky apart`);
  await a.p.waitForFunction(() => game.state === 'results', { timeout: 110000 }).catch(() => {});
  await b.p.waitForFunction(() => game.state === 'results', { timeout: 20000 }).catch(() => {});
  const ends = [await a.p.evaluate(() => [game.state, game.stats.hatchlings || 0, document.getElementById('results') ? 1 : 0]), await b.p.evaluate(() => [game.state, game.stats.hatchlings || 0, 1])];
  check('both lives end together, with the same count of hatchlings', ends[0][0] === 'results' && ends[1][0] === 'results' && ends[0][1] === ends[1][1] && ends[0][1] > 12, JSON.stringify(ends.map((e) => e.slice(0, 2))));
  check('no page errors in the world run', a.errs.length + b.errs.length === 0, a.errs.concat(b.errs).slice(0, 3).join(' | ') || `${stalls} looks set aside because a window had just stood still`);
  await a.p.close(); await b.p.close();
}
if (only === 'all' || only === 'today') {
  // today's outing for two. (NET=ws://localhost:8787 lets the pages come from another server, such as the dev server)
  const room = 'tday' + Math.random().toString(36).slice(2, 8);
  const net = process.env.NET ? `&net=${encodeURIComponent(process.env.NET)}` : '';
  const url = (pid, sp, day, r = room) => `${base}/?nolock&mute&q=low${r ? `&room=${r}` : ''}&pid=${pid}&sp=${sp}&today=${day}${net}`;
  const title = (pg) => pg.p.waitForFunction(() => window.game && game.state === 'title' && game.today && game.today.card, { timeout: 90000 });
  const out = (pg) => pg.p.waitForFunction(() => window.game && game.state === 'play' && game.chapterIndex === 8 && game.today.missions.length === 3 && game.chapter && game.chapter.ready, { timeout: 150000 }).catch(() => {});
  const card = (pg) => pg.p.evaluate(() => { const T = game.today; return { day: T.day, host: game.net.isHost, names: [...T.card.querySelectorAll('.today-m span')].map((e) => e.textContent).join(', '), on: T.card.querySelectorAll('.today-m.on').length, foot: T.cardFoot.textContent }; });
  const st = (pg) => pg.p.evaluate(() => {
    const G = game, T = G.today, F = G.followers, run = T.missions.find((m) => m.id === 'run'), tune = T.missions.find((m) => m.id === 'tune'), rid = T.missions.find((m) => m.id === 'ridley');
    return {
      ch: G.chapterIndex, state: G.state, day: T.outingDay, pair: T.pair, slot: G.net.slot, role: G.world.role, time: G.time,
      ids: T.missions.map((m) => m.id).join(), done: T.missions.map((m) => (m.done ? 1 : 0)).join(''), rows: document.querySelectorAll('.today-list .tl-row.done').length,
      sig: JSON.stringify([run ? run.lay().map((p) => [Math.round(p.x), Math.round(p.z)]) : 0, tune ? tune.phrase : 0, rid ? rid.where().toArray().map(Math.round) : 0]),
      run: run ? [run.count, run.state.a | 0, run.state.b | 0] : null, tune: tune ? tune.p : null, strands: rid ? rid.freed : null,
      cut: G.garden.cuttings, earned: G.garden.earned, plots: G.garden.state.plots.map((p) => (p ? p.k + ' ' + p.by : '')), relics: G.garden.state.relics.length,
      end: !!T.endOpen, paused: G.paused, total: T.store.total, me: [G.player.pos.x, G.player.pos.y, G.player.pos.z],
      fol: F.list.map((f) => [f.name, f.a.pos.x, f.a.pos.y, f.a.pos.z]), lead: F.leadSlot, guest: !!F.guest,
    };
  });
  const both = () => Promise.all([st(a), st(b)]);
  const f2 = (v) => Math.round(v * 100) / 100;
  // hold E beside a strand until it parts
  const bite = (pg, k) => pg.p.evaluate(async (k) => {
    const G = game, P = G.player, m = G.today.missions.find((q) => q.id === 'ridley'), at = m.where(), b = m.strands[k].bite, V = P.pos.constructor;
    P.placeAt(new V(b.x + (b.x - at.x) * 0.3, b.y + 0.6, b.z + (b.z - at.z) * 0.3), 0, 'swim'); P.vel.set(0, 0, 0); G.rig.snap(P);
    await new Promise((r) => setTimeout(r, 300));
    G.input.keys.add('KeyE');
    for (let i = 0; i < 120 && !(m.state.s & (1 << k)); i++) await new Promise((r) => setTimeout(r, 50));
    G.input.keys.delete('KeyE');
    return m.freed;
  }, k);
  // swim a ring of the reef run
  const ring = (pg, k) => pg.p.evaluate(async (k) => {
    const G = game, P = G.player, m = G.today.missions.find((q) => q.id === 'run'), p = m.lay()[k], V = P.pos.constructor, me = m.me;
    P.placeAt(new V(p.x, p.y, p.z), Math.PI, 'swim'); P.vel.set(0, 0, 0); G.rig.snap(P);
    for (let i = 0; i < 60 && !(m.state[me] & (1 << k)); i++) await new Promise((r) => setTimeout(r, 50));
    return m.count;
  }, k);
  // ring the next note of the tune on one of the trench's singers
  const note = (pg) => pg.p.evaluate(async () => {
    const G = game, P = G.player, m = G.today.missions.find((q) => q.id === 'tune'), V = P.pos.constructor, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    if (m.done) return 4;
    if (!(P.pos.z < -540 && P.pos.z > -640 && P.pos.y < -12)) { P.placeAt(new V(-14, -29.5, -584), 2.2, 'swim'); G.rig.snap(P); await sleep(2500); }
    for (let i = 0; i < 50 && !m.mark(); i++) await sleep(100);
    const was = m.p, want = m.phrase[m.p];
    let e = null, bd = 1e9;
    for (let tries = 0; tries < 30 && !e; tries++) {
      for (const s of m.singers) { if (s.note !== want || !s.s.fresh || s.s.fade[s.i] < 0.6) continue; const o = s.i * 3, d = Math.hypot(s.s.pos[o] - P.pos.x, s.s.pos[o + 2] - P.pos.z); if (d < bd) { bd = d; e = s; } }
      if (!e) await sleep(200);
    }
    if (!e) return -1;
    for (let i = 0; i < 90 && m.p === was && !m.done; i++) { const o = e.i * 3; P.pos.set(e.s.pos[o], e.s.pos[o + 1], e.s.pos[o + 2]); P.vel.set(0, 0, 0); await sleep(33); }
    P.placeAt(new V(-14, -16, -584), 2.2, 'swim'); G.rig.snap(P);
    await sleep(500);
    return m.p;
  });
  // put her beside a plot of the garden
  const atPlot = (pg, i) => pg.p.evaluate(async (i) => {
    const G = game, P = G.player, Gd = G.garden, at = Gd.plots[i], V = P.pos.constructor;
    P.placeAt(new V(at.x + 0.5, at.y + 1.3, at.z + 1.4), Math.PI, 'swim'); P.vel.set(0, 0, 0); G.rig.snap(P);
    for (let k = 0; k < 40 && Gd.near !== i; k++) await new Promise((r) => setTimeout(r, 50));
    return Gd.near;
  }, i);
  const pressE = (pg) => pg.p.evaluate(() => { game.input.pressed.add('KeyE'); });

  // ---- the title: the host's day is the room's day (the guest's own calendar says the 23rd)
  const seen = [];
  const open = async (br, u) => { const pg = await page(br, u); seen.push(pg); return pg; };
  let a = await open(A, url('alphaT', 'loggerhead', '2026-12-24'));
  // (the first window holds the first seat before the second opens, so it is the host wherever the room server is)
  await title(a); await inRoom(a);
  let b = await open(B, url('bravoT', 'green', '2026-12-23'));
  await title(b); await inRoom(b); await wait(2500);
  let ca = await card(a), cb = await card(b);
  check('the room’s day is its host’s: both cards show the same day and the same three missions', ca.host && !cb.host && ca.day === '2026-12-24' && cb.day === '2026-12-24' && ca.names === cb.names && ca.names.split(',').length === 3, `${ca.day} and ${cb.day}: ${cb.names}`);
  // ---- one start takes both: the guest presses the button
  await b.p.click('.today-go');
  await out(a); await out(b); await wait(4500);
  let [sa, sb] = await both();
  check('both windows enter Today from one start', sa.ch === 8 && sb.ch === 8 && sa.day === '2026-12-24' && sb.day === '2026-12-24' && sa.pair && sb.pair, JSON.stringify([[sa.ch, sa.day, sa.pair], [sb.ch, sb.day, sb.pair]]));
  check('the same three missions, laid out the same way in both', sa.ids === sb.ids && sa.sig === sb.sig && sa.ids.split(',').length === 3, sa.ids);
  check('side by side at the surface, and one of them decides the world', Math.hypot(sa.me[0] - sb.me[0], sa.me[2] - sb.me[2]) < 12 && Math.hypot(sa.me[0] - sb.me[0], sa.me[2] - sb.me[2]) > 0.8 && [sa.role, sb.role].sort().join() === 'follow,lead', `${f2(Math.hypot(sa.me[0] - sb.me[0], sa.me[2] - sb.me[2]))} units apart, ${sa.role} and ${sb.role}`);
  // ---- the hatchlings: three for a pair, the same ones in both windows, in about the same places
  {
    const gap = (x, y) => Math.max(...x.fol.map((f, i) => (y.fol[i] ? Math.hypot(f[1] - y.fol[i][1], f[2] - y.fol[i][2], f[3] - y.fol[i][3]) : 99)));
    // (both turtles swim out together for a while, then stop)
    for (const pg of [a, b]) await pg.p.evaluate(() => { game.player.aimYaw = Math.PI; game.input.keys.add('KeyW'); });
    let far = 0;
    for (let i = 0; i < 8; i++) { await wait(500); [sa, sb] = await both(); far = Math.max(far, gap(sa, sb)); }
    for (const pg of [a, b]) await pg.p.evaluate(() => game.input.keys.delete('KeyW'));
    await wait(2500);
    [sa, sb] = await both();
    check('three hatchlings follow the pair, the same three in both windows', sa.fol.length === 3 && sb.fol.length === 3 && sa.fol.map((f) => f[0]).join() === sb.fol.map((f) => f[0]).join() && sa.lead === sb.lead, `${sa.fol.map((f) => f[0]).join(', ')}, behind seat ${sa.lead} and ${sb.lead}`);
    check('the hatchlings are in about the same places in both windows', far < 4 && gap(sa, sb) < 2, `at most ${f2(far)} units apart while swimming, ${f2(gap(sa, sb))} at rest`);
  }
  // ---- free the ridley: two strands at once, one each, then the last. The stamp is the room's
  const strands = await Promise.all([bite(a, 0), bite(b, 1)]);
  await wait(700);
  [sa, sb] = await both();
  check('two turtles work two strands at once, and each sees the other’s gone', sa.strands === 2 && sb.strands === 2, `strands gone: ${sa.strands} and ${sb.strands} (${strands})`);
  await bite(a, 2);
  await wait(1500);
  [sa, sb] = await both();
  check('a mission finished by one shows as stamped for both', sa.done[0] === '1' && sb.done[0] === '1' && sa.rows === 1 && sb.rows === 1 && sa.guest && sb.guest, `done ${sa.done} and ${sb.done}, stamped rows ${sa.rows} and ${sb.rows}`);
  check('the stamp earns the room one cutting, once', sa.cut === 1 && sb.cut === 1 && sa.earned === 1 && sb.earned === 1, `cuttings ${sa.cut} and ${sb.cut}`);
  // ---- the reef run wants both: the host swims all six alone, and none counts until her partner has swum it too
  for (let k = 0; k < 6; k++) await ring(a, k);
  await wait(800);
  [sa, sb] = await both();
  check('the reef run needs both: six rings swum by one count for nothing yet', sa.run[0] === 0 && sb.run[0] === 0 && sa.run[1 + sa.slot] === 63 && sb.run[1 + sa.slot] === 63 && sa.done[1] === '0', JSON.stringify([sa.run, sb.run]));
  for (let k = 0; k < 3; k++) await ring(b, k);
  await wait(800);
  [sa, sb] = await both();
  check('a ring counts once her partner has swum it too, however long she waited', sa.run[0] === 3 && sb.run[0] === 3, JSON.stringify([sa.run, sb.run]));
  for (let k = 3; k < 6; k++) await ring(b, k);
  await wait(1200);
  [sa, sb] = await both();
  check('six rings swum by both finish the run for both', sa.done[1] === '1' && sb.done[1] === '1' && sa.cut === 2 && sb.cut === 2, `done ${sa.done} and ${sb.done}, cuttings ${sa.cut} and ${sb.cut}`);
  // ---- the tune: the host rings two notes, her partner the other two
  const n1 = [await note(a), await note(a)];
  await wait(600);
  [sa, sb] = await both();
  check('notes rung by one carry the tune on for the other', sa.tune === 2 && sb.tune === 2, `the host rang ${n1}, they stand at ${sa.tune} and ${sb.tune}`);
  const n2 = [await note(b), await note(b)];
  await b.p.waitForFunction(() => game.today.endOpen, { timeout: 15000 }).catch(() => {});
  await a.p.waitForFunction(() => game.today.endOpen, { timeout: 15000 }).catch(() => {});
  [sa, sb] = await both();
  check('three stamps finish the day for both: the card, and three cuttings', sa.done === '111' && sb.done === '111' && sa.end && sb.end && sa.cut === 3 && sb.cut === 3 && sa.total === 3 && sb.total === 3, `done ${sa.done} and ${sb.done} (her partner rang ${n2}), cards ${sa.end} and ${sb.end}, cuttings ${sa.cut} and ${sb.cut}`);
  for (const pg of [a, b]) await pg.p.click('.today-end [data-k=stay]');
  await wait(600);
  // ---- the garden: what one plants, the other sees; a plot belongs to whoever planted first
  await atPlot(a, 0); await pressE(a);
  for (const pg of [b, a]) await pg.p.waitForFunction(() => game.garden.state.plots[0], { timeout: 8000 }).catch(() => {});
  [sa, sb] = await both();
  check('a planted plot appears for the partner', !!sa.plots[0] && sa.plots[0] === sb.plots[0] && sa.cut === 2 && sb.cut === 2, `plot 0: "${sa.plots[0]}" and "${sb.plots[0]}", cuttings ${sa.cut} and ${sb.cut}`);
  await Promise.all([atPlot(a, 1), atPlot(b, 1)]);
  await Promise.all([pressE(a), pressE(b)]);
  await wait(1500);
  [sa, sb] = await both();
  check('both plant the same plot at once: it belongs to one of them, and one cutting is spent', !!sa.plots[1] && sa.plots[1] === sb.plots[1] && sa.cut === 1 && sb.cut === 1 && sa.plots.filter(Boolean).length === 2, `plot 1: "${sa.plots[1]}", cuttings ${sa.cut} and ${sb.cut}`);
  // ---- a finished treasure hunt: two cuttings and a relic for the room's garden, however many windows say so
  await a.p.evaluate(() => { game.hunt.state = 'open'; game.hunt.finish(); });
  await b.p.waitForFunction(() => game.garden.state.relics.length === 1, { timeout: 8000 }).catch(() => {});
  await wait(800);
  [sa, sb] = await both();
  check('a finished hunt brings the room two cuttings and a relic, once', sa.relics === 1 && sb.relics === 1 && sa.cut === 3 && sb.cut === 3, `relics ${sa.relics} and ${sb.relics}, cuttings ${sa.cut} and ${sb.cut}`);
  const kept = sa.plots.join('|'), names = sa.fol.map((f) => f[0]).join();
  // ---- both leave. Another day they come back to the same room: the garden is as they left it
  await a.p.close(); await b.p.close(); await wait(2000);
  a = await open(A, url('alphaU', 'loggerhead', '2026-12-24'));
  await title(a); await inRoom(a);
  b = await open(B, url('bravoU', 'green', '2026-12-24'));
  await title(b); await inRoom(b); await wait(2000);
  const back = (pg) => pg.p.evaluate(() => ({ plots: game.garden.state.plots.map((p) => (p ? p.k + ' ' + p.by : '')).join('|'), cut: game.garden.cuttings, earned: game.garden.earned, relics: game.garden.state.relics.length, room: game.net.code }));
  let ga = await back(a), gb = await back(b);
  ca = await card(a); cb = await card(b);
  check('the garden survives both leaving and rejoining the same room', ga.plots === kept && gb.plots === kept && ga.cut === 3 && gb.cut === 3 && ga.earned === 3, `plots "${ga.plots.replace(/\|+$/, '')}", cuttings ${ga.cut} and ${gb.cut}, stamps ever ${ga.earned}`);
  check('and so do the relic and the day’s stamps, on both cards', ca.on === 3 && cb.on === 3 && ga.relics === 1 && gb.relics === 1, `${ca.on} and ${cb.on} stamped: ${ca.foot}`);
  // ---- the way back to the room: a page with no room in its address opens in the last one; "Swim apart" is her own sea, with a button back
  await b.p.close();
  b = await open(B, url('bravoV', 'green', '2026-12-25', ''));
  await title(b); await inRoom(b); await wait(1500);
  gb = await back(b);
  check('the game opens in the room she was last in, garden and all', gb.room === room && gb.plots === kept, `room ${gb.room === room ? 'the same' : gb.room}`);
  await Promise.all([b.p.waitForNavigation({ timeout: 60000 }), b.p.click('.coop-apart')]);
  await title(b); await wait(800);
  const own = await b.p.evaluate(() => ({ code: game.net.code || '', plots: game.garden.state.plots.filter(Boolean).length }));
  const offered = await b.p.evaluate(() => { const e = document.getElementById('reefBtn'); return e && e.offsetParent ? e.textContent : ''; });
  if (offered) { await b.p.click('#reefBtn'); await inRoom(b); await wait(1500); }
  gb = await back(b);
  check('“Swim apart” is a sea of her own, and “Back to our reef” leads back', !own.code && !own.plots && offered === 'Back to our reef' && gb.room === room && gb.plots === kept, `alone: ${JSON.stringify(own)}, button "${offered}"`);
  // ---- the next day in the same room. The host goes out alone; her partner, in a life of her own, is offered the way
  await a.p.close(); await b.p.close(); await wait(1000);
  a = await open(A, url('alphaW', 'loggerhead', '2026-12-25'));
  await title(a); await inRoom(a); await wait(2000);
  ca = await card(a);
  check('a new day in the same room: new missions, no stamps yet', ca.day === '2026-12-25' && ca.on === 0 && ca.names.split(',').length === 3, `${ca.names}`);
  await a.p.click('.today-go');
  await out(a); await wait(3000);
  sa = await st(a);
  check('alone in the room she still goes out, with two of the same hatchlings', sa.ch === 8 && !sa.pair && sa.fol.length === 2 && sa.fol.map((f) => f[0]).join() === names.split(',').slice(0, 2).join(), `${sa.fol.map((f) => f[0]).join(', ')}`);
  b = await open(B, url('bravoW', 'green', '2026-12-25') + '&ch=1');
  await playing(b); await inRoom(b); await wait(3000);
  const offer = await b.p.evaluate(() => { const T = game.today; T.pauseButtons(); return { ch: game.chapterIndex, there: T.partnerIn, join: !T.joinBtn.classList.contains('hidden'), text: T.joinBtn.textContent }; });
  sa = await st(a);
  check('a partner in a life of her own is not pulled out of it: her pause panel offers the way', offer.ch === 1 && sa.ch === 8 && offer.there && offer.join && /^Join .+ at today’s sea$|^Join .+ at today's sea$/.test(offer.text), JSON.stringify(offer));
  await b.p.evaluate(() => { game.pause(); game.today.joinBtn.click(); });
  await out(b); await wait(3500);
  [sa, sb] = await both();
  check('she joins the outing at her partner’s side, and the third hatchling comes along', sb.ch === 8 && sb.day === '2026-12-25' && sa.pair && sb.pair && Math.hypot(sa.me[0] - sb.me[0], sa.me[1] - sb.me[1], sa.me[2] - sb.me[2]) < 10 && sa.fol.map((f) => f[0]).join() === names && sb.fol.map((f) => f[0]).join() === names, `${f2(Math.hypot(sa.me[0] - sb.me[0], sa.me[1] - sb.me[1], sa.me[2] - sb.me[2]))} units from her, hatchlings ${sb.fol.map((f) => f[0]).join(', ')}`);
  // ---- one of them leaves partway through the reef run, and the other finishes alone
  for (let k = 0; k < 2; k++) await ring(b, k);
  for (let k = 0; k < 6; k++) await ring(a, k);
  await wait(800);
  sa = await st(a);
  const together = sa.run[0];
  await b.p.close();
  await a.p.waitForFunction(() => game.today.missions.find((m) => m.id === 'run').done, { timeout: 8000 }).catch(() => {});
  await wait(600);
  sa = await st(a);
  check('her partner leaves: the rings she swam count, and she finishes alone', together === 2 && sa.run[0] === 6 && sa.done[sa.ids.split(',').indexOf('run')] === '1' && !sa.pair && sa.fol.length === 2, `${together} rings counted while they were two, ${sa.run[0]} once she was alone, ${sa.fol.length} hatchlings stay with her`);
  { const errs = seen.flatMap((pg) => pg.errs); check('no page errors in the today run', errs.length === 0, errs.slice(0, 3).join(' | ')); }
  await a.p.close();
}
console.log(failed ? `\n${failed} FAILED` : '\nALL PASS');
await A.close(); await B.close();
process.exit(failed ? 1 : 0);
