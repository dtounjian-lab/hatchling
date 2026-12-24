// Two real Chrome windows in one room. Part 1 checks the co-op features one by one;
// part 2 plays the whole game in one window while the other follows, to the results screen;
// part 3 is the treasure hunt; part 4 (world) checks that the two windows show one world:
// the same clock, swash, siblings, gulls, crabs and sharks, through a change of host and back.
//   node tools/coop-test.mjs http://localhost:8787 world      (one part alone: features | play | hunt | world)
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
        hud: `Siblings ${Math.max(G.crowd.agents.filter((q) => q.active && ['run', 'emerge', 'swim'].includes(q.state)).length, G.crowd.agents.filter((q) => q.data && q.data.reached).length)} of ${G.stats.siblingsTotal || 0}`,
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
  check('the sky turns with the run in both windows alike', W.sky < 12 && sa.sky - sky0 > 60000, `${Math.round((sa.sky - sky0) / 1000)} s of sky went by, the two at most ${f2(W.sky)} s apart`);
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
  await b.p.evaluate(() => { const G = game, P = G.player, c = G.beachLife.crabs.filter((q) => q.state === 'hidden').sort((p, q) => Math.abs(p.home.x - P.pos.x) - Math.abs(q.home.x - P.pos.x))[0]; P.placeAt(new P.pos.constructor(c.home.x + 0.9, c.home.y, c.home.z + 0.3), Math.PI, 'land'); P.invuln = 0; G.rig.snap(P); });
  await b.p.waitForFunction(() => game.chapter.grab, { timeout: 20000 }).catch(() => {});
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
  await a.p.evaluate(() => { const P = game.player; P.growth = 0.9; });
  await a.p.evaluate(() => { window.__said.length = 0; }); await b.p.evaluate(() => { window.__said.length = 0; });
  for (let i = 0; i < 60; i++) {
    const hurt = await b.p.evaluate(() => { const P = game.player, s = game.sharks.slice().sort((p, q) => p.pos.distanceTo(P.pos) - q.pos.distanceTo(P.pos))[0]; if (P.health < P.maxHealth) return true; P.invuln = 0; if (s.pos.distanceTo(P.pos) > 7) P.placeAt(s.pos.clone().add(new P.pos.constructor(3, 1.5, 3)), Math.PI, 'swim'); return false; });
    if (hurt) break;
    await wait(500);
  }
  [sa, sb] = await both();
  check('a shark bites the guest: the host decides it and tells her', (sb.health < 1) && sa.said.includes('w:bite') && !sb.said.includes('w:bite'), JSON.stringify({ health: f2(sb.health), hostSaid: [...new Set(sa.said)], guestSaid: [...new Set(sb.said)] }));
  // the last wave of hatchlings: the host finishes her nest, and the two of them watch one clutch run for the sea
  await a.p.evaluate(() => { game.player.invuln = 999; game.goto(7); });
  await b.p.waitForFunction(() => game.chapterIndex === 7, { timeout: 30000 }).catch(() => {});
  await wait(2500);
  await a.p.evaluate(() => { const P = game.player, n = game.chapter.sites[0]; P.placeAt(new P.pos.constructor(n.x + 0.5, 0, n.z - 1.4), 0, 'land'); game.input.keys.add('Space'); });
  await a.p.waitForFunction(() => game.chapter.stage === 'done' || game.chapter.stage === 'finale', { timeout: 40000 }).catch(() => {});
  await a.p.evaluate(() => game.input.keys.delete('Space'));
  await b.p.waitForFunction(() => game.chapterIndex === 7 && (game.chapter.stage === 'done' || game.chapter.stage === 'finale'), { timeout: 5000 }).catch(() => {});
  const told = await b.p.evaluate(() => game.chapter.stage);
  await a.p.waitForFunction(() => game.crowd.activeCount > 12 && game.crowd.agents.some((q) => q.active && q.state === 'run'), { timeout: 30000 }).catch(() => {});
  // (the wave hatches several a second and word of each goes out with the next round: over the internet two or three
  // can be on their way at one look. Each must still be in both windows a look later, which `far` and the count check)
  const F = { far: 0, lone: 0, n: 0, sky: 0 };
  for (let i = 0; i < 8; i++) { [sa, sb] = await steady(); const g = sibGap(sa, sb); F.far = Math.max(F.far, g.far); F.lone = Math.max(F.lone, g.lone); F.n = Math.max(F.n, sa.sibs.length); F.sky = Math.max(F.sky, Math.abs(sa.sky - sb.sky) / 1000); await wait(380); }
  check('the last wave of hatchlings is one clutch for both', (told === 'done' || told === 'finale') && F.n > 12 && F.far < 0.6 && F.lone <= 3 && F.sky < 4, `her partner's chapter: ${told}, ${F.n} hatchlings, largest gap ${f2(F.far)} units, ${F.lone} seen in one window only at some look, ${f2(F.sky)} s of sky apart`);
  await a.p.waitForFunction(() => game.state === 'results', { timeout: 60000 }).catch(() => {});
  await b.p.waitForFunction(() => game.state === 'results', { timeout: 20000 }).catch(() => {});
  const ends = [await a.p.evaluate(() => [game.state, game.stats.hatchlings || 0, document.getElementById('results') ? 1 : 0]), await b.p.evaluate(() => [game.state, game.stats.hatchlings || 0, 1])];
  check('both lives end together, with the same count of hatchlings', ends[0][0] === 'results' && ends[1][0] === 'results' && ends[0][1] === ends[1][1] && ends[0][1] > 12, JSON.stringify(ends.map((e) => e.slice(0, 2))));
  check('no page errors in the world run', a.errs.length + b.errs.length === 0, a.errs.concat(b.errs).slice(0, 3).join(' | ') || `${stalls} looks set aside because a window had just stood still`);
  await a.p.close(); await b.p.close();
}
console.log(failed ? `\n${failed} FAILED` : '\nALL PASS');
await A.close(); await B.close();
process.exit(failed ? 1 : 0);
