// The beach and the first water, played with real keys and measured frame by frame: does anything jump, blink or stop between the sand and
// the open sea, and does she get on? Needs the dev server (all but the last) and, for "two", a built game with its room server.
//   node tools/turn.mjs node tools/shore-test.mjs [--q low|medium|high|low,high|both] [--base http://localhost:5173] [--room http://localhost:8787] [--pics dir] [trip] [still] [along] [home] [waves] [finds] [two]
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const base = arg('base', 'http://localhost:5173'), room = arg('room', 'http://localhost:8787'), pics = arg('pics', ''), Q = arg('q', 'both') === 'both' ? ['low', 'high'] : arg('q').split(',');
if (Q.some((q) => !['low', 'medium', 'high'].includes(q))) { console.log('--q is low, medium, high (or some of them, with commas between), or both'); process.exit(2); }
const ALL = ['trip', 'still', 'along', 'home', 'waves', 'finds', 'two'], asked = ALL.filter((k) => process.argv.slice(2).includes(k)), parts = asked.length ? asked : ALL.slice(0, 6);
const open_ = []; process.on('exit', () => { for (const b of open_) { try { b.process().kill(); } catch (e) { /* closed already */ } } });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0; const check = (n, ok, info = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${info !== '' ? `  (${info})` : ''}`); return ok; };
const W = +arg('w', 960), H = +arg('h', 600);
async function launch() {
  const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', protocolTimeout: 600000, defaultViewport: { width: W, height: H },
    args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', `--window-size=${W},${H}`, '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] });
  open_.push(b); return b;
}
// one page of the dev server, standing on the beach, with a recorder of every frame
async function beach(q, begin = 'moon') {
  const b = await launch(), p = await b.newPage(), errs = [];
  p.on('pageerror', (e) => errs.push(String(e).slice(0, 300))); p.on('console', (m) => { if (m.type() === 'error' && !/404/.test(m.text())) errs.push(m.text().slice(0, 300)); });
  // (nobody else's edit reloads the page in the middle of a run)
  await p.evaluateOnNewDocument(() => { const WS = window.WebSocket; window.WebSocket = function (u, pr) { if (String(pr || '').startsWith('vite')) return { addEventListener() {}, removeEventListener() {}, send() {}, close() {}, readyState: 0 }; return pr === undefined ? new WS(u) : new WS(u, pr); }; window.WebSocket.prototype = WS.prototype; for (const k of ['CONNECTING', 'OPEN', 'CLOSING', 'CLOSED']) window.WebSocket[k] = WS[k]; });
  await p.goto(`${base}/?ch=1&nolock&mute&fresh&q=${q}&begin=${begin}&sp=loggerhead`, { waitUntil: 'load' });
  await p.waitForFunction(() => window.game && game.state === 'play' && game.chapter && !game.frozen && (game.ui.fadeValue || 0) === 0, { timeout: 180000 });
  await p.evaluate(async () => {
    const W = await import('/src/world/water.js'), T = await import('/src/world/terrain.js');
    window.REC = { rows: [], on: false, W, T, says: [] };
    let last = 0, was = null;
    const say = () => { const t = [...document.querySelectorAll('.toast, #objective, #prompt, #softLine.show')].map((e) => e.textContent.trim()).filter(Boolean).join(' | '); if (t !== was) { was = t; REC.says.push([+game.time.toFixed(2), t.slice(0, 200)]); } };
    const f = (ts) => {
      requestAnimationFrame(f); if (!REC.on || game.time === last) return;
      const G = game, P = G.player, c = G.camera, t = G.time, d = new P.pos.constructor(); c.getWorldDirection(d); last = t;
      if (REC.rows.length % 6 === 0) say();
      REC.rows.push({ ts, t, ch: G.chapterIndex, mode: P.mode, x: P.pos.x, y: P.pos.y, z: P.pos.z, surf: W.surfaceHeight(P.pos.x, P.pos.z, t), sand: T.beachY(P.pos.x, P.pos.z), size: P.size,
        cx: c.position.x, cy: c.position.y, cz: c.position.z, over: c.position.y - W.surfaceHeight(c.position.x, c.position.z, t), under: G.atmos.underwater ? 1 : 0, dist: c.position.distanceTo(P.pos) / P.size, tilt: Math.asin(d.y), turn: Math.atan2(d.x, d.z), clip: G.rig.clip ?? 1,
        frozen: G.frozen ? 1 : 0, fade: G.ui.fadeValue || 0, ctl: P.control ? 1 : 0, held: P.grabbed ? 1 : 0, seen: P.seen ?? 1, sky: G.skyClock.ms, sea: P.sea ?? 0, pitch: P.pitch, aim: P.aimPitch, slide: P.shore && P.shore.slideT > 0 ? 1 : 0, deep: P.shore ? P.shore.deep : 0, both: G.seashells && G.seashells.showing && G.parts.comb.show.held ? 1 : 0, scr: new P.pos.constructor().copy(P.pos).project(c).y });
    }; requestAnimationFrame(f);
    // (what is measured here is water, not luck with the gulls)
    window.SAFE = setInterval(() => { game.player.invuln = 3; }, 500);
    game.parts.traffic.set('off'); // (nor with the riders: one that passes close shakes the picture, and is meant to)
  });
  return { b, p, errs };
}
const put = (p, x, z, yaw = Math.PI, mode = 'land') => p.evaluate((x, z, yaw, mode) => { const P = game.player, y = mode === 'land' ? REC.T.groundHeight(x, z) : REC.W.surfaceHeight(x, z, game.time) - 0.05; P.placeAt(P.pos.clone().set(x, y, z), yaw, mode); P.vel.set(0, 0, 0); P.landSpeed = 0; P.stamina = 1; game.rig.snap(P); REC.rows.length = 0; REC.says.length = 0; REC.on = true; }, x, z, yaw, mode);
const take = (p) => p.evaluate(() => ({ rows: REC.rows.splice(0), says: REC.says.splice(0) }));
const until = (p, f, ms, ...a) => p.waitForFunction(f, { timeout: ms, polling: 30 }, ...a).then(() => true, () => false);
const film = (p, dir, ms) => { if (!pics) return async () => {}; fs.mkdirSync(`${pics}/${dir}`, { recursive: true }); for (const f of fs.readdirSync(`${pics}/${dir}`)) fs.unlinkSync(`${pics}/${dir}/${f}`); let n = 0, on = true; const run = (async () => { while (on) { const t0 = Date.now(), m = await p.evaluate(() => `t${game.time.toFixed(1)}_z${game.player.pos.z.toFixed(1)}`); await p.screenshot({ path: `${pics}/${dir}/${String(n++).padStart(3, '0')}_${m}.jpg`, type: 'jpeg', quality: 74 }); await wait(Math.max(0, ms - (Date.now() - t0))); } })(); return async () => { on = false; await run; }; };
// What a run was like. Steps are of one frame of a sixtieth; a late frame counts as the several it stands for
function judge(R, from = 0) {
  const m = { n: R.length, y: 0, lens: 0, jerk: 0, tilt: 0, cross: 0, fade: 0, frozen: 0, late: 0, thin: 0, slow: 0, near: 9, distLo: 99, distHi: 0, seen: 1, low: 9 }, at = {};
  const most = (k, v, r) => { if (v > m[k]) { m[k] = v; at[k] = r.z; } };
  let slow = 0; m.crossZ = [];
  for (let i = 1; i < R.length; i++) {
    const a = R[i - 1], b = R[i], dt = b.t - a.t, n = Math.max(1, dt * 60); if (b.t - R[0].t < from) continue;
    most('y', Math.abs(b.y - a.y) / n, b); most('lens', Math.hypot(b.cx - a.cx, b.cy - a.cy, b.cz - a.cz) / n, b); most('tilt', Math.abs(b.tilt - a.tilt) * 57.3 / n, b);
    // (the lens may go as fast as she does. A jump is what it does beyond that, or a sudden change of pace)
    m.fast = Math.max(m.fast || 0, Math.hypot(b.x - a.x, b.z - a.z) / n); if (i > 1) { const o = R[i - 2], p = Math.max(1, (a.t - o.t) * 60); most('jerk', Math.hypot((b.cx - a.cx) / n - (a.cx - o.cx) / p, (b.cy - a.cy) / n - (a.cy - o.cy) / p, (b.cz - a.cz) / n - (a.cz - o.cz) / p), b); }
    if (a.under !== b.under) { m.cross++; m.crossZ.push(+b.z.toFixed(1)); }
    m.fade = Math.max(m.fade, b.fade); m.frozen += b.frozen; if (b.ts - a.ts > 34) m.late++;
    if (b.mode === 'swim' && b.surf - b.sand < 0.1) m.thin += dt;
    const v = Math.hypot(b.x - a.x, b.z - a.z) / Math.max(1e-4, dt); slow = v < 1.2 && b.z < 1 ? slow + dt : 0; m.slow = Math.max(m.slow, slow);
    if (!b.under) m.near = Math.min(m.near, b.over);
    m.distLo = Math.min(m.distLo, b.dist); m.distHi = Math.max(m.distHi, b.dist); m.seen = Math.min(m.seen, b.seen); m.low = Math.min(m.low, b.scr); // (scr: where she is on the screen, -1 the lower edge)
  }
  m.at = at; return m;
}
const f2 = (v) => v.toFixed(v < 1 ? 3 : 2), line = (m) => `her y ${f2(m.y)}, lens ${f2(m.lens)} (she ${f2(m.fast)}), jerk ${f2(m.jerk)}, tilt ${f2(m.tilt)} deg, ${m.cross} crossing${m.cross === 1 ? '' : 's'}${m.cross ? ' at z ' + m.crossZ.slice(0, 6).join(', ') : ''}, slow ${f2(m.slow)} s, dist ${m.distLo.toFixed(1)} to ${m.distHi.toFixed(1)}, lowest on the screen ${m.low.toFixed(2)}, late ${m.late}`;

for (const q of parts.some((k) => k !== 'two') ? Q : []) {
  const { b, p, errs } = await beach(q); console.log(`-- ${q}`);
  { const id = await p.evaluate(() => game.quality.tier.id); check(`${q}: and that is how it is drawn`, id === q, id); }
  if (parts.includes('trip')) {
    // 1. W from the sand to the open water, no other key
    await put(p, 0, 13); const stop = film(p, `trip-${q}`, +arg("ms", 700));
    await p.keyboard.down('KeyW'); const out = await until(p, () => game.player.pos.z < -50, 60000); await p.keyboard.up('KeyW'); await stop();
    const { rows, says } = await take(p), m = judge(rows, 0.5), w = rows.find((r) => r.z < 0), e = rows[rows.length - 1], ch = rows.find((r) => r.ch === 2);
    if (process.argv.includes('--say')) console.log(says.map((s) => s.join('  ')).join('\n')); if (pics) fs.writeFileSync(`${pics}/trip-${q}.json`, JSON.stringify(rows));
    check(`${q} trip: out through the waves with one key`, out && e.t - w.t < 26, `${(e.t - w.t).toFixed(1)} s from the waterline to z -50`);
    check(`${q} trip: no dark, no standstill`, m.fade <= 0.02 && m.frozen === 0, `fade ${m.fade}, frozen ${m.frozen}`);
    check(`${q} trip: the next part begins out there by itself`, ch && ch.z < -13.5 && ch.z > -16, ch && ch.z.toFixed(1));
    check(`${q} trip: nothing jumps`, m.y <= 0.05 && m.lens <= Math.max(0.06, m.fast + 0.012) && m.jerk <= 0.02 && m.tilt <= 1, line(m) + `  ${JSON.stringify(m.at, (k, v) => (typeof v === 'number' ? +v.toFixed(1) : v))}`);
    check(`${q} trip: the lens stays over the water until she is beyond the bar`, m.crossZ.every((z) => z < -40) && m.cross <= 1, m.crossZ.join(', '));
    check(`${q} trip: she is never lost at the lower edge of the picture`, m.low > -0.8, m.low.toFixed(2));
    check(`${q} trip: she always gets on, and never swims in a puddle`, m.slow <= 0.4 && m.thin === 0, `under 1.2 a second for ${f2(m.slow)} s, swimming in a hand's breadth ${f2(m.thin)} s`);
  }
  if (parts.includes('still')) for (const z of [-2, -8, -16, -26, -40]) {
    // 2. floating, no key at all
    await put(p, 0, z, Math.PI, 'swim'); await wait(12000); const { rows } = await take(p), m = judge(rows, 0.4);
    check(`${q} still at ${z}`, m.cross === 0 && m.lens < 0.05 && m.low > -0.8, line(m) + `, ends at ${rows[rows.length - 1].z.toFixed(1)}`);
  }
  if (parts.includes('along')) for (const z of [3, 1.4, -0.6]) {
    // 5. along the wash (at its lower edge the waves carry her a good half length up the sand in 24 lengths of way, as they should)
    await put(p, -8, z, Math.PI / 2); await wait(500); await p.keyboard.down('KeyW'); await wait(12000); await p.keyboard.up('KeyW');
    const { rows } = await take(p), m = judge(rows, 0.5), e = rows[rows.length - 1];
    check(`${q} along the wash at ${z}`, Math.abs(e.z - z) < 0.8 && m.lens <= 0.06, `ends at ${e.z.toFixed(2)}, ${(e.x - rows[0].x).toFixed(1)} along, ${line(m)}`);
  }
  if (parts.includes('along')) {
    // ... and as fast as she can down the dry dune: no wave under her up there
    await put(p, 1.5, 50); await p.evaluate(() => { game.player.rushT = 9; }); await p.keyboard.down('ShiftLeft'); await p.keyboard.down('KeyW'); await until(p, () => game.player.pos.z < 24, 20000); await p.keyboard.up('KeyW'); await p.keyboard.up('ShiftLeft');
    const { rows, says } = await take(p), deep = Math.max(...rows.map((r) => r.deep)); check(`${q} down the dry dune there is no water under her`, rows.length > 60 && deep < 0.02 && !says.some((s) => /wave lifts/.test(s[1])), `felt ${deep.toFixed(2)} lengths at the most`);
  }
  if (parts.includes('home')) {
    // 4. back to the beach
    await put(p, 0, -45, 0, 'swim'); const stop = film(p, `home-${q}`, +arg("ms", 700));
    await p.keyboard.down('KeyW'); const ok = await until(p, () => game.player.pos.z > 10, 40000); await p.keyboard.up('KeyW'); await stop();
    const { rows } = await take(p), m = judge(rows, 0.5), e = rows[rows.length - 1], a = rows.find((r) => r.mode === 'land');
    if (pics) fs.writeFileSync(`${pics}/home-${q}.json`, JSON.stringify(rows));
    check(`${q} home: from the open water to the dry sand`, ok && e.mode === 'land' && e.t - rows[0].t < 25, `${(e.t - rows[0].t).toFixed(1)} s, on her feet at z ${a && a.z.toFixed(1)}`);
    check(`${q} home: nothing jumps`, m.y <= 0.05 && m.lens <= Math.max(0.06, m.fast + 0.012) && m.jerk <= 0.02 && m.tilt <= 1 && m.cross <= 1 && m.low > -0.8, line(m) + `  ${JSON.stringify(m.at, (k, v) => (typeof v === 'number' ? +v.toFixed(1) : v))}`);
  }
  if (parts.includes('waves')) {
    // 3. the waves as a game. Under three of them: C half a second before each crest, let go behind it
    await put(p, 0, -12, Math.PI, 'swim'); await p.evaluate(() => { game.stats.under = 0; game.stats.ride = 0; game.stats.waves = 0; }); let stop = film(p, `under-${q}`, +arg('ms', 250));
    await p.keyboard.down('KeyW');
    const into = (lo, hi) => p.waitForFunction((lo, hi) => { const w = game.parts.comb.waves, P = game.player, i = REC.W.surfPhase(P.pos.x, P.pos.z, game.time) * 30 / Math.max(2, 5.2 - (w.vz || 0)); return i > lo && i < hi; }, { timeout: 12000, polling: 'raf' }, lo, hi);
    await into(1, 9); // (not the one that is upon her the moment she is put there)
    for (let i = 0; i < 3; i++) { await into(0.3, 0.55); await p.keyboard.down('KeyC'); await into(1.5, 9); await p.keyboard.up('KeyC'); }
    await wait(700); await p.keyboard.up('KeyW'); await stop();
    let { rows, says } = await take(p), m = judge(rows, 0.5); const under = await p.evaluate(() => game.stats.under);
    check(`${q} waves: under three in a row`, under >= 3 && says.some((s) => /Three in a row/.test(s[1])), `best row ${under}, ends at z ${rows[rows.length - 1].z.toFixed(1)}`);
    check(`${q} waves: the lens stays above while she goes under`, m.crossZ.every((z) => z < -38) && m.jerk <= (m.cross ? 0.065 : 0.03) && m.tilt <= 1.6, line(m)); // (going through the surface, past the bar, it steps over the skin of the water: three centimeters on either side)
    // one tap of C and nothing else, early in the ring and late in it. And a tap that is too soon says so
    await put(p, 3, -12, Math.PI, 'swim'); await p.evaluate(() => { game.stats.under = 0; game.stats.waves = 0; game.parts.comb.waves.tried = false; }); await p.keyboard.down('KeyW'); await into(1.6, 9); let went = 0; const words = [];
    for (const [hi, lo] of [[1.9, 1.7], [0.95, 0.8], [0.6, 0.45], [0.3, 0.2]]) { await into(lo, hi); const n0 = await p.evaluate(() => game.parts.comb.waves.row); await p.keyboard.down('KeyC'); await wait(70); await p.keyboard.up('KeyC'); await into(2.4, 9); await wait(250); const n1 = await p.evaluate(() => game.parts.comb.waves.row); if (n1 > n0) went++; words.push(n1 > n0 ? 'under' : 'no'); }
    await p.keyboard.up('KeyW'); { const { says } = await take(p); check(`${q} waves: a tap of C is enough, and one that is too soon is told so`, went === 3 && words[0] === 'no' && says.some((s) => /A moment too soon/.test(s[1])), words.join(', ')); }
    // on one of them, home. (from under the open sky: out there the lens stays under if it was under)
    await put(p, 2, -20, 0, 'swim'); await wait(500); await put(p, 2, -42, 0, 'swim'); await until(p, () => { const u = REC.W.surfPhase(game.player.pos.x, game.player.pos.z, game.time); return u > 0.4 && u < 0.6; }, 12000); await take(p); stop = film(p, `ride-${q}`, +arg('ms', 250)); await p.keyboard.down('KeyW'); const on = await until(p, () => game.player.shore.wave, 14000); await wait(2500); await p.keyboard.down('KeyA'); await wait(1200); await p.keyboard.up('KeyA');
    const land = await until(p, () => game.player.mode === 'land' && game.player.pos.z > 1.5, 20000); await p.keyboard.up('KeyW'); await stop(); ({ rows, says } = await take(p)); m = judge(rows, 0.5); const ride = await p.evaluate(() => game.stats.ride);
    if (pics) fs.writeFileSync(`${pics}/ride-${q}.json`, JSON.stringify(rows));
    check(`${q} waves: she rides one onto the sand`, on && land && ride > 40, `${ride} lengths, ${says.map((s) => s[1]).join(' / ').slice(0, 160)}`);
    check(`${q} waves: and nothing jumps on the way`, m.cross === 0 && m.jerk <= 0.03 && m.y <= 0.06 && m.tilt <= 1.2, line(m) + `  ${JSON.stringify(m.at, (k, v) => (typeof v === 'number' ? +v.toFixed(1) : v))}`);
    // sideways to a big one
    await put(p, -14, -24, Math.PI / 2, 'swim'); await p.keyboard.down('KeyW'); const roll = await until(p, () => game.parts.comb.waves.tumbledAt > 0, 45000); stop = film(p, `tumble-${q}`, 200); await wait(2500); await p.keyboard.up('KeyW'); await stop(); ({ rows } = await take(p)); m = judge(rows, 0.5);
    check(`${q} waves: tumbled by a big one, once, and the lens keeps its head`, roll && m.cross === 0 && m.tilt <= 1.8, line(m));
  }
  if (parts.includes('finds')) {
    // 6. back on the sand with something to find: one of each kind, the lucky set, and what they are good for
    await put(p, 0, -16, 0, 'swim'); await p.keyboard.down('KeyW'); await until(p, () => game.chapterIndex === 2, 4000); await until(p, () => game.player.mode === 'land' && game.player.pos.z > 2, 20000); await p.keyboard.up('KeyW'); await wait(900);
    const now = await p.evaluate(() => ({ goal: document.getElementById('hudObjective').textContent, on: game.parts.comb.on, next: game.chapter.next(), ch: game.chapterIndex })); await wait(400);
    check(`${q} finds: the beach is hers again, and the compass points at something`, now.on && now.ch === 2 && /waves left/.test(now.goal) && now.next.key === 'comb', `${now.goal}, ${now.next.label}`);
    // as long as brothers and sisters run something may be after her, and once the last of them is off the sand that is over, whenever it is
    const calm = await p.evaluate(async () => { const G = game, C = G.chapter, was = !!C.peace, run = G.crowd.agents.some((a) => a.active && (a.state === 'run' || a.state === 'emerge')); for (const a of G.crowd.agents) if (a.state === 'run' || a.state === 'emerge') a.active = false; await new Promise((r) => setTimeout(r, 400)); return { was, run, now: !!C.peace }; });
    check(`${q} finds: who hunts there is the same rule as before she swam out`, calm.was === !calm.run && calm.now, JSON.stringify(calm));
    // what the compass shows is there, and to be had: she is put down beside it, and it must be hers
    const had = []; for (let i = 0; i < 6; i++) {
      const at = await p.evaluate(() => { const N = game.chapter.next(), m = game.parts.comb.mark; window.MARK = m && m.it; return N && N.at ? { ...N.at, what: m.it.kind } : null; }); if (!at) break;
      await put(p, at.x, at.z - 0.75, 0); await p.keyboard.down('KeyW'); had.push([at.what, await until(p, () => MARK.got, 2500)]); await p.keyboard.up('KeyW'); await until(p, () => !game.seashells.held.length && !game.parts.comb.show.busy && !game.parts.comb.show.queue.length, 9000);
    }
    const away = await p.evaluate(() => game.seashells.items.filter((it) => !it.got && !game.seashells.lies(it)).length); check(`${q} finds: what the compass shows is there, and hers when she gets to it`, had.length >= 4 && had.every((h) => h[1]), `${had.map((h) => h.join(' ')).join(', ')}; ${away} shells are not laid out on this tier`);
    await p.evaluate(() => { const c = game.parts.comb; for (const k of ['shell', 'tooth', 'glass', 'worn']) c.pouch[k] = null; c.pouch.lucky = false; game.seashells.shed(0, null); c.clear(); }); await wait(2800);
    for (const kind of ['tooth', 'glass', 'shell']) {
      const at = await p.evaluate((kind) => { const L = kind === 'shell' ? game.seashells.items : game.shells.items, P = game.player.pos; const all = L.filter((s) => !s.got && (kind === 'shell' ? s.pos && s.shown !== false && !s.gift : s.land && !s.gift && s.kind === kind && s.pos.z < 24)).map((s) => ({ x: s.pos.x, z: s.pos.z, i: L.indexOf(s) })).filter((s) => !game.obstacles.some((o) => Math.hypot(o.x - s.x, o.z - s.z + 1) < o.r + 1)); return all.sort((a, b) => Math.hypot(a.x - P.x, a.z - P.z) - Math.hypot(b.x - P.x, b.z - P.z))[0]; }, kind);
      if (!check(`${q} finds: there is a ${kind} to find`, !!at)) continue;
      await put(p, at.x, at.z - 1.7, 0); const stop = film(p, `find-${kind}-${q}`, +arg('ms', 250)); await wait(300); await p.keyboard.down('KeyW'); const got = await until(p, (kind, i) => (kind === 'shell' ? game.seashells.items : game.shells.items)[i].got, 5000, kind, at.i); await wait(700); await p.keyboard.up('KeyW');
      const does = await until(p, (kind) => { const c = game.parts.comb; return kind === 'tooth' ? c.shark && c.sharkOf(game.player) : kind === 'glass' ? c.glideT > 0 : !!game.stats.pouch.worn && !!game.seashells.worn[0].kind; }, 5000, kind);
      if (kind === 'glass') { await p.keyboard.down('KeyW'); await wait(1200); const v = await p.evaluate(() => [game.player.landSpeed, game.player.landMax]); check(`${q} finds: she slides`, v[0] > v[1] * 1.4, `${v[0].toFixed(1)} instead of ${v[1].toFixed(1)}`); await p.keyboard.up('KeyW'); }
      await wait(kind === 'tooth' ? 1800 : 1200); await stop(); check(`${q} finds: the ${kind} is picked up and does its thing`, got && does);
    }
    { const { rows } = await take(p); check(`${q} finds: one thing is held up at a time`, !rows.some((r) => r.both)); }
    await wait(1200); const set = await p.evaluate(() => ({ ...game.stats.pouch, shown: document.querySelector('.pouch').className, chest: ['tooth', 'glass'].map((k) => game.treasures.count(game.stats.pouch[k])) }));
    check(`${q} finds: one of each makes the lucky set`, set.lucky && /lucky/.test(set.shown) && set.chest.every((n) => n > 0), JSON.stringify(set));
    const grab = () => p.evaluate(() => { const P = game.player, C = game.chapter; clearInterval(window.SAFE); P.invuln = 0; C.grabbed('gull', { isPlayer: true, player: P, pos: P.pos, vel: P.vel }); return new Promise((done) => { const t0 = game.time, look = setInterval(() => { const g = C.grab; if (g && !(g.asked && game.time - t0 > 1.2) && game.time - t0 < 6) return; clearInterval(look); const r = { held: !!g, worn: game.stats.pouch.worn, lucky: game.stats.pouch.lucky, safe: P.invuln > 0 }; if (g) C.popFree(true); done(r); }, 20); }); }); // (it takes hold first, and finds a moment later that it only has her shell)
    const g1 = await grab(); await wait(600); const g2 = await grab(); await wait(600); const g3 = await grab();
    check(`${q} finds: the shell takes the first grab, the set the second, the third one has her`, !g1.held && !g1.worn && g1.lucky && g1.safe && !g2.held && !g2.lucky && g3.held, JSON.stringify([g1, g2, g3])); await take(p);
    // what a big wave leaves
    await put(p, 0, 6, Math.PI); const gift = await p.waitForFunction(() => { const c = game.parts.comb; for (const e of c.live.values()) if (Math.abs(e.x) < 24 && e.z > 2.5 && e.N - REC.W.swashFront(e.x, game.time).n < 4) return { x: e.x, z: e.z, kind: e.kind, key: e.key }; return false; /* (not one that the next wave takes away again) */ }, { timeout: 40000, polling: 200 }).then((h) => h.jsonValue(), () => null);
    if (check(`${q} finds: the big waves leave something`, !!gift)) { await put(p, gift.x, gift.z + 1.6, Math.PI); await p.keyboard.down('KeyW'); const had = await until(p, (k) => game.parts.comb.gone.has(k), 5000, gift.key); check(`${q} finds: and she picks it up`, had, had ? gift.kind : `${gift.kind} at ${gift.x.toFixed(1)} ${gift.z.toFixed(1)}, she ${await p.evaluate((k) => `${game.player.pos.x.toFixed(1)} ${game.player.pos.z.toFixed(1)} ${game.player.mode}, still there ${game.parts.comb.live.has(k)}`, gift.key)}`); }
    // and out again: the old goal is back
    await p.keyboard.down('KeyW'); await until(p, () => game.player.pos.z < -13, 25000); await wait(500); await p.keyboard.up('KeyW'); const out = await p.evaluate(() => ({ on: game.parts.comb.on, goal: document.getElementById('hudObjective').textContent, ch: game.chapterIndex })); check(`${q} finds: out to sea again, and the old goal with her`, !out.on && !/beach is yours/.test(out.goal) && out.ch === 2, out.goal); await take(p);
  }
  check(`${q} no errors in the page`, !errs.length, errs.slice(0, 3).join(' | '));
  await b.close();
}
if (parts.includes('two')) {
  // 7. For two, in two real windows with a room between them (a built game): the waves are the same, so is what they leave, and one of the two has it
  console.log('-- two'); const errs = [], page = async (url) => { const b = await launch(), p = await b.newPage(); p.on('pageerror', (e) => errs.push(String(e).slice(0, 260))); await p.goto(url); await p.waitForFunction(() => window.game && game.state === 'title', { timeout: 120000 }); return p; };
  const A = await page(`${room}/?nolock&mute&q=medium&pid=shA&begin=sunrise,clear&shell=hibiscus.4.0.natural`); await A.click('#togetherBtn'); await until(A, () => game.net.status === 'open', 40000);
  const B = await page(`${await A.evaluate(() => document.getElementById('coopLink').value)}&nolock&mute&q=medium&pid=shB&shell=quilt.8.2.natural`); await until(B, () => game.net.status === 'open' && !!game.coop.partner, 40000);
  const AB = [A, B], both = (f, ...a) => Promise.all(AB.map((p) => p.evaluate(f, ...a))), all = async (f, ms, ...a) => (await Promise.all(AB.map((p) => until(p, f, ms, ...a)))).every(Boolean);
  const shot = async (n) => { if (pics) { fs.mkdirSync(`${pics}/two`, { recursive: true }); await Promise.all(AB.map((p, k) => p.screenshot({ path: `${pics}/two/${n}-${'ab'[k]}.jpg`, type: 'jpeg', quality: 86 }))); } };
  await B.evaluate(() => { game.begins.given = null; document.getElementById('beginBtn').click(); }); await wait(700); await A.evaluate(() => document.getElementById('beginBtn').click()); await until(A, () => game.state === 'play' && game.chapter && !game.frozen, 120000); await wait(800);
  await B.evaluate(() => document.getElementById('bgGo').click()); await until(B, () => game.state === 'play' && game.chapter && !game.frozen, 120000);
  // (since one chapter is one place for the two of them, whoever is still in the egg is not taken along: then she is sent herself)
  await A.evaluate(() => game.goto(1)); if (!await until(B, () => game.chapterIndex === 1, 6000)) await B.evaluate(() => game.goto(1)); await all(() => game.chapterIndex === 1 && !game.frozen && (game.ui.fadeValue || 0) === 0, 60000); await wait(1200);
  await both(() => { window.SAFE = setInterval(() => { game.player.invuln = 3; }, 500); window.SAID = []; const u = game.ui, o = u.toast.bind(u); u.toast = (m, k) => { SAID.push(m); return o(m, k); }; window.DARK = 0; const f = () => { requestAnimationFrame(f); if (game.frozen || (game.ui.fadeValue || 0) > 0.02) DARK++; }; f(); });
  const go = (p, x, z, yaw, mode) => p.evaluate((x, z, yaw, mode) => { const P = game.player; P.placeAt(P.pos.clone().set(x, mode === 'swim' ? -0.1 : 0.6, z), yaw, mode); P.vel.set(0, 0, 0); P.landSpeed = 0; game.rig.snap(P); }, x, z, yaw, mode);
  // one of them swims out, the other one is still up on the sand
  await go(A, 0, -9, Math.PI, 'swim'); await go(B, 3, 9, Math.PI, 'land'); await A.keyboard.down('KeyW'); await until(A, () => game.chapterIndex === 2, 9000); await wait(3000); await A.keyboard.up('KeyW');
  const on = await both(() => ({ ch: game.chapterIndex, dark: DARK, z: +game.player.pos.z.toFixed(1) })); check('two: one swims on, and nobody is pulled along', on[0].ch === 2 && on[0].dark === 0 && on[1].dark === 0 && on[1].z > 6, JSON.stringify(on) + (on[1].dark ? '  (until net/coop.js goes by the chapters on the screen)' : '')); await shot('out');
  await all(() => !game.frozen && (game.ui.fadeValue || 0) === 0, 30000); await wait(800);
  // the same crest in both windows
  const t = await both(() => ({ t: game.time, now: performance.timeOrigin + performance.now() })); check('two: the same waves', Math.abs((t[0].t - t[0].now / 1000) - (t[1].t - t[1].now / 1000)) < 0.06, `${(((t[0].t - t[0].now / 1000) - (t[1].t - t[1].now / 1000)) * 1000).toFixed(0)} ms apart`);
  // back on the sand: what the big waves leave
  await go(A, -2, 7, Math.PI, 'land'); await go(B, 2, 7, Math.PI, 'land'); await all(() => [...game.parts.comb.live.values()].some((e) => e.z > 2), 45000); await wait(400);
  const L = await both(() => [...game.parts.comb.live.values()].map((e) => `${e.key} ${e.kind} ${e.kind === 'shell' ? e.shell : e.ref.id} ${e.x.toFixed(2)} ${e.z.toFixed(2)}`).sort()); check('two: they leave the same things in the same places', L[0].length > 0 && L[0].join() === L[1].join(), `${L[0].length} of them, ${L[0][0]}`);
  const g = await A.evaluate(() => { const c = game.parts.comb, a = [...c.live.values()].sort((a, b) => Math.abs(a.x) - Math.abs(b.x))[0]; return { x: a.x, z: a.z, key: a.key, kind: a.kind }; });
  await both(() => { SAID.length = 0; window.N0 = [game.shells.teeth + game.shells.glass, game.stats.seashells || 0, JSON.stringify(game.stats.pouch || {})].join(); }); await go(A, g.x - 0.9, g.z, Math.PI / 2, 'land'); await go(B, g.x + 0.9, g.z, -Math.PI / 2, 'land'); await Promise.all(AB.map((p) => p.keyboard.down('KeyW'))); await wait(1100); await Promise.all(AB.map((p) => p.keyboard.up('KeyW'))); await wait(3200);
  const W = await both((key) => ({ gone: game.parts.comb.gone.has(key), mine: JSON.stringify(game.stats.pouch || {}) !== N0.slice(N0.indexOf('{')) && !SAID.some((t) => /was there first/.test(t)), said: SAID.join(' / ') }), g.key); check('two: one of them has it', W.every((w) => w.gone) && W.filter((w) => w.mine).length === 1, JSON.stringify(W)); await shot('gift');
  // what the one wears and turns into, the other sees
  await A.evaluate(() => { game.parts.comb.pouch.worn = null; game.parts.comb.wear('lace_murex'); }); await go(A, 0, 9, Math.PI / 2, 'land'); await go(B, 0.4, 10.6, Math.PI, 'land'); await wait(1500);
  check('two: she sees the shell on the other one', await until(B, () => game.seashells.worn[1].kind === 'lace_murex', 4000)); await shot('worn');
  await A.evaluate(() => game.parts.comb.power('tooth', 'tooth_bull')); await wait(1500); check('two: and that the other one is a shark', await B.evaluate(() => game.parts.comb.peerShark > 9 && game.parts.comb.show.who[1].sharkA > 0.6 && !game.parts.comb.shark)); await shot('shark');
  await A.evaluate(() => game.parts.comb.shield('gull')); await wait(500); check('two: and it is gone from there when a thief has it', await until(B, () => !game.seashells.worn[1].kind, 6000)); await shot('shed');
  check('two: no errors', !errs.length, errs.slice(0, 3).join(' | '));
}
console.log(failed ? `${failed} failed` : 'all well'); process.exit(failed ? 1 : 0);
