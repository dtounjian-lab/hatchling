// The big sweep, tested where play-test.mjs does not look: is what two windows see the same, is the stretch counted once, and is it a fair game.
//   node tools/turn.mjs node tools/sweep-test.mjs http://localhost:8792 balance [rounds]   hundreds of rounds with two turtles of cardboard, in one window, in a minute
//   ... pair [--slow ms]    two windows play a round (slow: every message from the room comes that late, and unevenly). Tails, scores, what is loose, what is kept
//   ... leave               one goes in the middle of it, the other plays on, and the stretch counts what was brought in
//   ... cost [--q tier]     draw calls and triangles, with and without the game
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const base = process.argv[2], part = process.argv[3] || 'pair', shots = arg('shots', '.shots/play-sweep'); fs.mkdirSync(shots, { recursive: true });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0; const check = (name, ok, info = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${info !== '' ? '  (' + info + ')' : ''}`); };
const open_ = []; process.on('exit', () => { for (const b of open_) { try { b.process().kill(); } catch (e) { /* closed already */ } } });
const launch = async (w = 640, h = 400) => { const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new',
  args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', `--window-size=${w},${h}`, '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], defaultViewport: { width: w, height: h }, protocolTimeout: 600000 }); open_.push(b); return b; };
const open = async (br, url) => { const p = await br.newPage(), errs = []; p.on('pageerror', (e) => errs.push(String(e).slice(0, 260))); p.on('console', (m) => { if (m.type() === 'error' && !/favicon|404/.test(m.text())) errs.push(m.text().slice(0, 260)); }); await p.goto(url); return { p, errs }; };
const phase = (q, ph, ms = 90000) => q.p.waitForFunction((x) => window.game && game.play && game.play.phase === x, { timeout: ms }, ph).then(() => true, () => false);
const robot = (q) => q.p.evaluate(() => { if (window.__r) return; let was = performance.now(); window.__r = setInterval(() => { const now = performance.now(), L = game.play; if (L.cur && L.phase === 'run') L.cur.robot(Math.min(0.1, (now - was) / 1000)); was = now; }, 50); });
// what one window thinks is going on
const view = (q) => q.p.evaluate(() => { const C = game.play.cur; return { t: C.t, me: game.play.me, hands: C.hands.map((H) => ({ tail: H.tail.slice(), score: H.score, pieces: H.pieces, cuts: H.cuts, end: H.tail.length ? H.at[H.tail.length - 1].toArray() : null, pos: C.T(H.s) ? C.T(H.s).pos.toArray() : null })), st: C.items.map((i) => (i.born < C.t ? i.st : 9)), e: C.items.map((i) => i.e), rest: C.items.map((i) => i.rest.toArray()), stats: { ...C.stats }, idx: C.skiff.idx }; });

if (part === 'balance') {
  const N = +(process.argv[4] || 120), br = await launch(), a = await open(br, `${base}/?ch=8&play=sweep&nolock&mute&q=low`); await phase(a, 'run', 120000);
  const out = await a.p.evaluate((N) => {
    // a turtle that is nothing but her numbers (player.js: updateSwim, without the water round her)
    const C = game.play.cur, L = game.play, V3 = game.player.pos.constructor, wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), cl = (v, a, b) => Math.max(a, Math.min(b, v)), dp = (a, b, l, dt) => b + (a - b) * Math.exp(-l * dt), v = new V3();
    class Card {
      constructor() { this.pos = new V3(); this.vel = new V3(); this.size = 2; this.input = { keys: new Set(), pressed: new Set() }; this.dashCD = this.dashT = this.yaw = this.pitch = this.aimYaw = this.aimPitch = this.yr = this.pr = this.stroke = 0; this.mod = this.turnMod = 1; this.dashRest = 2.3; }
      placeAt(p, yaw) { this.pos.copy(p); this.yaw = this.aimYaw = yaw; this.pitch = this.aimPitch = 0; this.dashCD = this.dashT = 0; this.vel.set(0, 0, 0); }
      forward(o) { const c = Math.cos(this.pitch); return o.set(Math.sin(this.yaw) * c, Math.sin(this.pitch), Math.cos(this.yaw) * c); }
      step(dt) {
        const m = 8 * this.mod, tr = 1.95 * this.turnMod; this.dashCD = Math.max(0, this.dashCD - dt); this.dashT = Math.max(0, this.dashT - dt);
        this.aimYaw = this.yaw + cl(wrap(this.aimYaw - this.yaw), -1.15, 1.15); this.yr = dp(this.yr, cl(wrap(this.aimYaw - this.yaw) * 4.5, -tr, tr), 6, dt); this.yaw += this.yr * dt; this.pr = dp(this.pr, cl((this.aimPitch - this.pitch) * 4, -tr * 0.85, tr * 0.85), 6, dt); this.pitch = cl(this.pitch + this.pr * dt, -1.4, 1.4);
        this.forward(v); this.stroke += dt * 0.95; this.vel.addScaledVector(v, m * 1.05 * (0.32 + 0.68 * Math.max(0, -Math.cos(this.stroke * 6.283)) ** 1.5 * 1.35) * dt);
        if (this.input.pressed.has('ShiftLeft') && this.dashCD <= 0) { this.vel.addScaledVector(v, m * 1.15); this.dashT = 0.6; this.dashCD = this.dashRest; } this.input.pressed.clear();
        if (this.dashT > 0) this.vel.addScaledVector(v, m * 1.2 * dt); const sp = this.vel.length(); this.vel.lerp(v.multiplyScalar(sp), 1 - Math.exp(-2.4 * dt)); const cap = m * (this.dashT > 0 ? 2.1 : 1); this.vel.multiplyScalar(Math.max(0, 1 - (0.24 + (0.36 / m) * sp + (sp > cap ? (sp - cap) * 0.6 : 0)) * dt)); this.pos.addScaledVector(this.vel, dt);
        const g = C.floor(this.pos.x, this.pos.z) + 0.64; if (this.pos.y < g) { this.pos.y = g; if (this.vel.y < 0) this.vel.y = 0; }
      }
    }
    const was = [L.phase, L.seed, L.n, L.pair, C.finish, L.say, C.draw], all = { two: [], one: [] };
    for (const mode of ['two', 'one']) for (let r = 0; r < N; r++) {
      C.fakes = mode === 'two' ? [new Card(), new Card()] : [new Card()]; L.seed = (Math.random() * 1e9) | 0; L.n = r + 1; L.phase = 'run'; let done = null; C.finish = () => { done = 1; }; C.fin = null; C.setup(); C.start();
      const tail = [0, 0], fat = [0, 0], q = [0, 0], dt = 1 / 30; let idle = 0;
      for (let t = 0; t < 90.4; t += dt) { if (t < 90) C.robot(dt); for (const f of C.fakes) f.step(dt); C.update(dt, t); if (t < 90) { C.hands.forEach((H, i) => { tail[i] += H.tail.length; fat[i] = Math.max(fat[i], H.tail.length); q[i]++; }); let lo = 0; for (const it of C.items) if (it.st === 0 && it.shown) lo++; idle += lo; } }
      const H = C.hands; all[mode].push({ s: H.map((h) => h.score), p: H.map((h) => h.pieces), long: H.map((h) => h.longest), cuts: H.map((h) => h.cuts), half: H.map((h) => h.half), lost: H.map((h) => h.lost), left: H.map((h) => h.tail.length), best: H.map((h) => h.best), banks: H.map((h) => h.bankSeq), greed: C.bots.map((b) => b.greed), stats: { ...C.stats }, mean: tail.map((x, i) => x / Math.max(1, q[i])), loose: idle / q[0] });
    }
    C.fakes = null; [L.phase, L.seed, L.n, L.pair] = was; delete C.finish; L.quit(); return all;
  }, N);
  const avg = (l) => l.reduce((a, b) => a + b, 0) / Math.max(1, l.length), f1 = (v) => v.toFixed(1), sort = (l) => [...l].sort((a, b) => a - b), q = (l, k) => sort(l)[Math.floor(k * (l.length - 1))];
  for (const [mode, R] of Object.entries(out)) {
    const sides = mode === 'two' ? [0, 1] : [0], flat = (k) => R.flatMap((r) => sides.map((s) => r[k][s]));
    console.log(`\n${mode === 'two' ? 'TWO' : 'ALONE'}, ${R.length} rounds`);
    console.log(`  pieces banked a side ${f1(avg(flat('p')))}  (both ${f1(avg(R.map((r) => r.p[0] + (sides[1] ? r.p[1] : 0))))}), in ${f1(avg(flat('banks')))} trips, points ${f1(avg(flat('s')))}, from ${q(flat('s'), 0.1)} to ${q(flat('s'), 0.9)}`);
    console.log(`  longest tail ${f1(avg(flat('long')))} on average, best single haul ${f1(avg(flat('best')))} points, average length ${f1(avg(flat('mean')))}, still on the line at the end ${f1(avg(flat('left')))}`);
    console.log(`  loose in the water at any time ${f1(avg(R.map((r) => r.loose)))}`);
    if (mode === 'two') {
      const led = R.filter((r) => r.half[0] !== r.half[1]), back = led.filter((r) => (r.half[0] < r.half[1] ? r.s[0] > r.s[1] : r.s[1] > r.s[0]));
      console.log(`  cuts a round ${f1(avg(R.map((r) => r.stats.cuts)))}, knots hit ${f1(avg(R.map((r) => r.stats.knots)))}, rounds without a cut ${R.filter((r) => !r.stats.cuts).length}`);
      console.log(`  behind at 45 s and still won: ${back.length} of ${led.length} (${Math.round((back.length / Math.max(1, led.length)) * 100)} percent), margin ${f1(avg(R.map((r) => Math.abs(r.s[0] - r.s[1]))))} points, draws ${R.filter((r) => r.s[0] === r.s[1]).length}, seat 0 won ${R.filter((r) => r.s[0] > r.s[1]).length}`);
      const G = {}; for (const r of R) for (const s of sides) (G[r.greed[s]] ||= []).push([r.s[s], r.s[s] > r.s[1 - s] ? 1 : 0]); console.log('  by how greedy she is (goes home at n): ' + Object.entries(G).map(([g, l]) => `${g}: ${f1(avg(l.map((x) => x[0])))} points, wins ${Math.round(avg(l.map((x) => x[1])) * 100)}%`).join('  '));
    } else console.log(`  bitten ${f1(avg(R.map((r) => r.stats.bites)))} times, dashed at ${f1(avg(R.map((r) => r.stats.boops)))} times`);
  }
  check('no errors', !a.errs.length, a.errs.join(' | ')); await br.close();
}

if (part === 'cost') {
  const br = await launch(1280, 800), a = await open(br, `${base}/?ch=8&play=sweep&nolock&mute&q=${arg('q', 'high')}`); await phase(a, 'run', 120000); await robot(a); await wait(12000);
  const r = await a.p.evaluate(async () => {
    const R = game.renderer, C = game.play.cur, frame = () => new Promise((r) => requestAnimationFrame(() => r())), was = R.info.autoReset; R.info.autoReset = false;
    // (the very same moment drawn twice in a row, with and without it, so that nothing else has moved)
    const count = () => { R.info.reset(); R.shadowMap.needsUpdate = true; R.render(game.scene, game.camera); return [R.info.render.calls, R.info.render.triangles]; };
    // (everything that carries the name of the sweep is taken out for a moment, and what is missing then is what it costs)
    const mine = []; game.scene.traverse((o) => { if ((o.isMesh || o.isSprite || o.isPoints || o.isGroup) && /^sweep/.test(o.name || '')) mine.push(o); });
    const out = {}, W = C.world, u = C.update; C.update = () => {};
    for (const g of [1, 2.5, 3.5, 4.4]) { W.to(g, 0); await frame(); await frame(); await frame(); const on = count(), vis = mine.map((o) => o.visible); for (const o of mine) o.visible = false; const off = count(); mine.forEach((o, i) => { o.visible = vis[i]; }); out['stage ' + g] = `${on[0] - off[0]} calls, ${Math.round((on[1] - off[1]) / 1000)}k triangles (all: ${on[0]}, ${Math.round(on[1] / 1000)}k)`; }
    C.update = u; R.info.autoReset = was;
    const T = []; for (const o of mine) o.traverse((m) => { if (!m.isMesh || !m.geometry) return; const g = m.geometry, n = (g.index ? g.index.count : g.attributes.position.count) / 3; T.push([Math.round(n * (m.isInstancedMesh ? m.count : 1)), `${m.name || o.name}: ${Math.round(n)}${m.isInstancedMesh ? ' x ' + m.count : ''}${m.castShadow ? ' + shadow' : ''}`]); }); out.most = T.sort((a, b) => b[0] - a[0]).slice(0, 14).map((x) => `${(x[0] / 1000).toFixed(1)}k ${x[1]}`); return out;
  });
  console.log(r); check('no errors', !a.errs.length, a.errs.join(' | ')); await br.close();
}

if (part === 'pair' || part === 'leave') {
  const slow = +arg('slow', 0), A = await launch(960, 600), B = await launch(960, 600), room = 'swp' + Math.random().toString(36).slice(2, 9), U = (p) => `${base}/?soon&nolock&mute&q=${arg('q', 'low')}&room=${room}&pid=${p}`;
  const a = await open(A, U('alpha')), b = await open(B, U('bravo')), tag = slow ? `slow${slow}-` : '';
  for (const [x, n] of [[a, 'Alfa'], [b, 'Bravo']]) { await x.p.waitForFunction(() => window.game && game.state === 'title' && game.net.status === 'open', { timeout: 120000 }); await x.p.evaluate((n) => { const e = document.getElementById('coop-name'); if (e) { e.value = n; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); } }, n); }
  await a.p.waitForFunction(() => game.net.peers.size === 1, { timeout: 30000 });
  if (slow) for (const x of [a, b]) await x.p.evaluate((ms) => { const N = game.net, m = N.message.bind(N); let last = 0; N.message = (raw) => { const at = (last = Math.max(last, performance.now() + ms * (0.5 + Math.random()))); setTimeout(() => m(raw), at - performance.now()); }; }, slow);
  const n0 = await a.p.evaluate(() => +game.home.get('sweep.n') || 0);
  await a.p.evaluate(() => game.play.fromTitle('sweep')); check('both are in it', (await Promise.all([phase(a, 'run', 150000), phase(b, 'run', 150000)])).every(Boolean));
  await robot(a); await robot(b);
  // ---- the same thing in both windows, looked at every second and a half
  let seen = 0, tails = 0, scores = 0, far = [], loose = 0, all = 0, shot = 0; const stop = part === 'leave' ? 34 : 86;
  for (;;) {
    const [x, y] = await Promise.all([view(a), view(b)]); if (x.t > stop) break; if (x.t < 1) { await wait(300); continue; }
    seen++; const same = (i) => JSON.stringify(x.hands[i].tail) === JSON.stringify(y.hands[i].tail); if (same(0) && same(1)) { tails++; for (const i of [0, 1]) if (x.hands[i].end) { const p = x.hands[i].end, q = y.hands[i].end; far.push(Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])); } }
    if (x.hands.every((h, i) => h.score === y.hands[i].score)) scores++; x.st.forEach((s, i) => { all++; if (s === y.st[i] || s === 9 || y.st[i] === 9) loose++; });
    if (part === 'pair' && x.t > 18 + shot * 9 && shot < 7) { shot++; await a.p.screenshot({ path: `${shots}/${tag}two-${shot}-a.jpg`, type: 'jpeg', quality: 82 }); await b.p.screenshot({ path: `${shots}/${tag}two-${shot}-b.jpg`, type: 'jpeg', quality: 82 }); } await wait(1400);
  }
  far.sort((p, q) => p - q); const at = (k) => (far.length ? far[Math.floor(k * (far.length - 1))].toFixed(2) : '-');
  console.log(`looked ${seen} times: the same tails ${tails}, the same scores ${scores}, pieces agreed on ${((loose / all) * 100).toFixed(1)} percent, end of the tail apart by ${at(0.5)} (middle), ${at(0.95)} (worst twentieth)`);
  check('mostly the same tails', tails / seen > (slow > 250 ? 0.45 : 0.6), `${tails}/${seen}`); check('pieces agreed on', loose / all > 0.95);
  if (part === 'leave') {
    await b.p.evaluate(() => game.play.quit()); await wait(1200); const s = await view(a); check('she plays on alone', await a.p.evaluate(() => game.play.phase === 'run' && !game.play.pair && game.play.cur.solo)); await a.p.screenshot({ path: `${shots}/left.jpg`, type: 'jpeg', quality: 82 });
    check('and finishes', await phase(a, 'end', 120000)); await wait(5200); await a.p.screenshot({ path: `${shots}/left-end.jpg`, type: 'jpeg', quality: 82 }); const r = await a.p.evaluate(() => ({ res: game.play.res, n: +game.home.get('sweep.n') || 0, title: game.play.endCard.querySelector('h2').textContent })); console.log(JSON.stringify(r)); check('what was brought in counts', r.n - n0 === r.res.p[0] + r.res.p[1], `${n0} -> ${r.n}`); void s;
  } else {
    const e = await Promise.all([phase(a, 'end', 60000), phase(b, 'end', 60000)]); await wait(7600); for (const [x, n] of [[a, 'a'], [b, 'b']]) await x.p.screenshot({ path: `${shots}/${tag}two-end-${n}.jpg`, type: 'jpeg', quality: 85 });
    const get = (x) => x.p.evaluate(() => ({ res: game.play.res, n: +game.home.get('sweep.n') || 0, g: game.play.worlds.sweep.want })), [x, y] = [await get(a), await get(b)]; console.log(JSON.stringify(x.res));
    check('it ends in both, the same way', e[0] && e[1] && JSON.stringify(x.res) === JSON.stringify(y.res)); check('the stretch counts it once', x.n - n0 === x.res.p[0] + x.res.p[1] && x.n === y.n, `${n0} -> ${x.n}, ${y.n}`); check('and looks the same', x.g === y.g, `${x.g}`);
    const V = [await view(a), await view(b)]; console.log('cuts', JSON.stringify(V.map((v) => v.stats)));
    // ---- by hand, in the next round: one tail of eight, and the other goes through it, then at the knot
    await Promise.all([a.p.keyboard.press('KeyR'), b.p.keyboard.press('KeyR')]); await Promise.all([phase(a, 'run', 40000), phase(b, 'run', 40000)]); for (const x of [a, b]) await x.p.evaluate(() => clearInterval(window.__r));
    for (const [owner, cutter, nm] of [[a, b, 'the other window cuts the lead'], [b, a, 'the lead cuts the other window']]) for (const knot of [false, true]) {
      // (the owner lies in the far corner of the field with a tail of eight, the cutter dashes across it)
      const at = await owner.p.evaluate(() => { const C = game.play.cur, P = game.player, H = C.hands[game.play.me], K = C.skiff.mid, x0 = 35, z0 = -365, a = Math.atan2(x0 - K.x, z0 - K.z); P.placeAt(P.pos.clone().set(x0 + Math.sin(a) * 9, -8, z0 + Math.cos(a) * 9), a + 1.57, 'swim'); H.trail.reset(P.pos, P.yaw); for (const it of C.items) if (H.tail.length < 8 && it.st === 0 && it.shown && it.free < C.t) C.take(game.play.me, it); game.input.keys.clear(); P.vel.set(0, 0, 0); return { p: P.pos.toArray(), yaw: P.yaw, n: H.tail.length }; });
      await wait(900 + slow * 2);
      // (she was put there, she did not swim there: the other window cannot know which way she came)
      await cutter.p.evaluate((yaw) => { const C = game.play.cur, o = 1 - game.play.me; C.hands[o].trail.reset(C.T(o).pos, yaw); }, at.yaw); await wait(150); const before = await view(owner), back = knot ? 2.3 : 7.5; // (nearer to her than the first piece that can be cut, by more than W.reachCut)
      await cutter.p.evaluate(({ p, yaw, back }) => { const P = game.player, x = p[0] - Math.sin(yaw) * back, z = p[2] - Math.cos(yaw) * back, s = yaw + 1.57; const q = P.pos.clone().set(x - Math.sin(s) * 5, p[1] - 0.8, z - Math.cos(s) * 5); P.placeAt(q, s, 'swim'); game.play.cur.hands[game.play.me].trail.reset(q, s); game.play.cur.hands[game.play.me].prev.copy(q); P.dashCD = 0; game.play.cur.hands[game.play.me].tied = -9; game.input.keys.add('KeyW'); }, { ...at, back });
      await wait(120); await cutter.p.evaluate(() => { game.input.pressed.add('ShiftLeft'); }); await wait(450); if (!knot) for (const [x, n] of [[owner, 'owner'], [cutter, 'cutter']]) await x.p.screenshot({ path: `${shots}/${tag}cut-${nm.startsWith('the lead') ? 2 : 1}-${n}.jpg`, type: 'jpeg', quality: 85 });
      await wait(500 + slow * 3); const [o, c] = [await view(owner), await view(cutter)], me = before.me, n1 = o.hands[me].tail.length; await cutter.p.evaluate(() => game.input.keys.clear());
      if (knot) { const tied = await Promise.all([owner, cutter].map((x) => x.p.evaluate((s) => game.play.cur.hands[s].tied > game.play.cur.t - 2.5 - 1.5, 1 - me))); check(`${nm}, at the knot: tied up, nothing comes loose`, n1 === before.hands[me].tail.length && tied.every(Boolean), `${before.hands[me].tail.length} -> ${n1}, ${tied}`); if (nm.startsWith('the other')) await cutter.p.screenshot({ path: `${shots}/${tag}knot.jpg`, type: 'jpeg', quality: 85 }); await wait(1800); } else check(`${nm}: the same in both`, n1 < before.hands[me].tail.length && n1 >= 2 && JSON.stringify(o.hands[me].tail) === JSON.stringify(c.hands[me].tail), `${before.hands[me].tail.length} -> ${n1} / ${c.hands[me].tail.length}`);
    }
  }
  check('no errors', !a.errs.length && !b.errs.length, [...a.errs, ...b.errs].join(' | ')); await A.close(); await B.close();
}
console.log(failed ? `${failed} FAILED` : 'ALL PASS'); process.exit(failed ? 1 : 0);
