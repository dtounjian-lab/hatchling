// The old whale (src/play/games/whale.js), beyond what play-test.mjs looks at.
//   node tools/turn.mjs node tools/whale-test.mjs http://localhost:8794 balance|solo|pair|leave|sea [--rounds 60] [--skill 0.8,0.4] [--shots dir]
//   balance   many rounds, two crude players in one window, nothing drawn and no clock: how long, who, how near the ring
//   solo      the same with one
//   pair      a real round in two windows: the same whale, the same result, what is kept (one favor, one find a day, for the two of them)
//   leave     one goes while they scratch, one goes on the blowhole, one goes in the air: the other finishes each time
//   sea       out there after a favor: the door, the hum, and nothing left behind
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const base = process.argv[2] || 'http://localhost:8794', part = process.argv[3] || 'balance', shots = arg('shots', '.shots/whale-test'); fs.mkdirSync(shots, { recursive: true });
const wait = (ms) => new Promise((r) => setTimeout(r, ms)), open_ = [];
let failed = 0; const check = (name, ok, info = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${info !== '' ? '  (' + info + ')' : ''}`); };
process.on('exit', () => { for (const b of open_) { try { b.process().kill(); } catch (e) { /* closed already */ } } });
const launch = async () => { const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--window-size=640,400', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], defaultViewport: { width: 640, height: 400 }, protocolTimeout: 900000 }); open_.push(b); return b; };
const open = async (br, url) => { const p = await br.newPage(), errs = []; p.on('pageerror', (e) => errs.push(String(e).slice(0, 300))); p.on('console', (m) => { if (m.type() === 'error' && !/favicon|404/.test(m.text())) errs.push(m.text().slice(0, 300)); }); await p.goto(url, { waitUntil: 'load' }); return { p, errs }; };
const phase = (q, ph, ms = 90000) => q.p.waitForFunction((x) => window.game && game.play && game.play.phase === x, { timeout: ms }, ph).then(() => true, () => false);
const until = (q, f, ms = 60000) => q.p.waitForFunction(f, { timeout: ms, polling: 50 }).then(() => true, () => false);
const shot = (q, n) => q.p.screenshot({ path: `${shots}/${n}.jpg`, type: 'jpeg', quality: 82 });
const robot = (q, skill = null) => q.p.evaluate((k) => { window.__skill = k; if (window.__r) return; let was = performance.now(); window.__r = setInterval(() => { const now = performance.now(), L = game.play; if (L.cur && L.cur.robot && (L.phase === 'run' || L.phase === 'count')) L.cur.robot(Math.min(0.05, (now - was) / 1000)); was = now; }, 16); }, skill);

// ---- rounds without a picture, in the page
const rounds = async ({ n, solo, skill }) => {
  const L = game.play, g = L.cur, P = game.player, dt = 1 / 60, W = g.constructor.W, out = []; game.paused = true;
  const own = {}, set = (k, d) => { own[k] = 1; Object.defineProperty(L, k, { configurable: true, ...d }); }; let P2 = null, inp2 = null, phase = 'count', res = null;
  if (!solo) {
    inp2 = Object.create(Object.getPrototypeOf(game.input)); inp2.keys = new Set(); inp2.pressed = new Set();
    P2 = new P.constructor(Object.create(game, { input: { value: inp2 } }), game.species); P2.growth = P.growth; for (const k of ['fair', 'mod', 'turnMod', 'dashRest', 'dashCool']) if (k in P) P2[k] = P[k]; P2.name = 'Two';
    set('pair', { get: () => true, set() {} }); set('other', { get: () => P2 }); set('me', { get: () => 0 }); set('lead', { get: () => true }); g.sim = { input: inp2, P: P2 };
  }
  set('send', { value() {} }); set('phase', { get: () => phase, set(v) { phase = v; } }); set('finish', { value(r) { res = r; phase = 'end'; } }); set('snap', { value() {} });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), lens = { min: 99, close: 0, n: 0, inSkin: 0, deep: 9 };
  for (let i = 0; i < n; i++) {
    if (i) { g.stop(); } L.n += 1; L.seed = (Math.random() * 2 ** 31) | 0; phase = 'count'; res = null; g.skill = skill;
    L.pair !== undefined; g.setup(); let t = -2; let go = false, lostAt = 0;
    while (phase !== 'end' && t < 120) {
      game.time += dt; t += dt; L.t = t; if (t >= 0 && !go) { go = true; phase = 'run'; g.start(); }
      g.robot(dt); g.update(dt, t); P.update(dt, game.input); if (P2) P2.update(dt, inp2); game.input.pressed.clear(); if (inp2) inp2.pressed.clear();
      if (go && !g.S.T0) for (const q of P2 ? [P, P2] : [P]) { const k = g.body.gap(q.pos); lens.n++; if (k < 0.55) lens.inSkin++; /* (his skin stands about this far out of the simple shape that is measured) */ lens.deep = Math.min(lens.deep, k); }
    }
    const S = g.S; out.push({ t: +t.toFixed(1), itch: S.T0 ? +S.T0.toFixed(1) : null, res, log: g.log.slice(), land: S.land.map((l) => l && l.slice()) }); if (i % 5 === 4) await sleep(1);
  }
  g.stop(); return { out, lens, W: { ringR: W.ringR, bull: W.bull } };
};
const pct = (a, b) => `${Math.round(100 * a / Math.max(1, b))}%`, mean = (a) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length), sorted = (a) => [...a].sort((x, y) => x - y), q = (a, k) => (a.length ? sorted(a)[Math.min(a.length - 1, Math.floor(k * a.length))] : NaN), f1 = (v) => v.toFixed(1);

if (part === 'balance' || part === 'solo') {
  const br = await launch(), a = await open(br, `${base}/?ch=8&play=whale&nolock&mute&q=low`); check('it starts', await phase(a, 'count')); await wait(800);
  const solo = part === 'solo', skill = arg('skill') ? arg('skill').split(',').map(Number) : null, r = await a.p.evaluate(rounds, { n: +arg('rounds', 60), solo, skill }), R = r.out.filter((x) => x.res), n = R.length;
  check('every round ends', n === r.out.length, `${n} of ${r.out.length}`);
  console.log(`length: ${f1(mean(R.map((x) => x.t)))} s (${f1(q(R.map((x) => x.t), 0.05))} to ${f1(q(R.map((x) => x.t), 0.95))}), the itches ${f1(mean(R.map((x) => x.itch)))} s (${f1(q(R.map((x) => x.itch), 0.05))} to ${f1(q(R.map((x) => x.itch), 0.95))})`);
  const all = R.flatMap((x) => x.log), big = all.filter((l) => l[2] >= 0), slow = big.filter((l) => l[4] < 0.28).length; console.log(`touches: ${f1(all.length / n)} a round, ${f1(mean(big.map((l) => l[5])))} s each, ${pct(slow, big.length)} of them a slow rub, ${pct(all.length - big.length, all.length)} nobody found`);
  const lands = R.flatMap((x) => x.land.filter(Boolean)), clean = lands.filter((l) => l[1] === 0 || l[1] === 3); console.log(`landings: ${f1(mean(clean.map((l) => l[0])))} from the middle (half within ${f1(q(clean.map((l) => l[0]), 0.5))}), ${pct(clean.filter((l) => l[0] < r.W.ringR).length, lands.length)} in the ring, ${pct(clean.filter((l) => l[0] < r.W.bull).length, lands.length)} dead center, ${pct(lands.length - clean.length, lands.length)} flat, in the air ${f1(mean(lands.map((l) => l[7])))} s, ${f1(mean(lands.map((l) => l[4])))} points`);
  console.log(`points: ${f1(mean(R.map((x) => x.res.itch[0] + (solo ? 0 : x.res.itch[1])) ))} a round for scratching, ${f1(mean(R.map((x) => x.land.reduce((s, l) => s + (l ? l[4] : 0), 0))))} for landing, best total ${Math.max(...R.map((x) => Math.max(...x.res.tot)))}`);
  if (!solo) {
    const w = (s) => R.filter((x) => x.res.win === s).length, led = R.filter((x) => x.res.itch[0] !== x.res.itch[1]), back = led.filter((x) => x.res.win >= 0 && x.res.itch[x.res.win] < x.res.itch[1 - x.res.win]).length;
    console.log(`won: ${w(0)} to ${w(1)}, level ${w(-1)}. itches a round: ${f1(mean(R.map((x) => x.res.took[0])))} and ${f1(mean(R.map((x) => x.res.took[1])))}. ahead by ${f1(mean(led.map((x) => Math.abs(x.res.itch[0] - x.res.itch[1]))))} after the itches`);
    // (the two places in the game have to be worth the same: with equal skill these should be level)
    const by = (k, f) => f1(mean(R.map((x) => x.land[k] ? f(x.land[k]) : 0))); console.log(`by place: ${by(0, (l) => l[4])} and ${by(1, (l) => l[4])} points for the landing, on top ${R.filter((x) => x.land[0] && x.land[0][3]).length} and ${R.filter((x) => x.land[1] && x.land[1][3]).length} times, itches ${f1(mean(R.map((x) => x.res.itch[0])))} and ${f1(mean(R.map((x) => x.res.itch[1])))} points`);
    console.log(`behind after the itches and still wins: ${back} of ${led.length} (${pct(back, led.length)}). on top of the other one: ${pct(R.filter((x) => x.land.some((l) => l && l[3])).length, n)} of the rounds. somebody took all three: ${pct(R.filter((x) => Math.max(...x.res.took) === 3).length, n)}`);
  }
  console.log(`inside his skin: ${pct(r.lens.inSkin, r.lens.n)} of the moments, the nearest anybody's middle came: ${(r.lens.deep - 0.55).toFixed(2)}`);
  check('no errors', !a.errs.length, a.errs.slice(0, 4).join(' | ')); await br.close();
}

const two = async () => {
  const A = await launch(), B = await launch(), room = 'whale' + Math.random().toString(36).slice(2, 8), a = await open(A, `${base}/?nolock&mute&q=low&room=${room}&pid=alpha`), b = await open(B, `${base}/?nolock&mute&q=low&room=${room}&pid=bravo`);
  for (const [x, nm] of [[a, 'Devon'], [b, 'Christine']]) { await x.p.waitForFunction(() => window.game && game.state === 'title' && game.net.status === 'open', { timeout: 120000 }); await x.p.evaluate((v) => { const e = document.getElementById('turtleName'); if (e) { e.value = v; e.dispatchEvent(new Event('input')); e.dispatchEvent(new Event('change')); } }, nm); }
  await a.p.waitForFunction(() => game.net.peers.size === 1, { timeout: 30000 }); await wait(800); return { A, B, a, b, close: async () => { await A.close(); await B.close(); } };
};
const both = (f) => Promise.all([f(0), f(1)]);
if (part === 'pair') {
  const T = await two(), W2 = [T.a, T.b]; await T.a.p.evaluate(() => game.play.fromTitle('whale')); const ok = await both((i) => phase(W2[i], 'count', 150000)); check('both are in it', ok[0] && ok[1]); await both((i) => robot(W2[i], [0.85, 0.6][i]));
  await both((i) => phase(W2[i], 'run', 30000)); const gaps = [];
  for (let i = 0; i < 12; i++) { await wait(1500); const v = await both((k) => W2[k].p.evaluate(() => { const g = game.play.cur, b = g.body, p = game.player.pos; return { t: game.play.t, x: b.pos.x, z: b.pos.z, i: g.S.i, step: g.S.step, up: g.S.up, T0: g.S.T0, tot: [...g.tot], ph: game.play.phase, y: p.y, o: game.coop.partner && game.coop.partner.pos.toArray(), p: p.toArray() }; })); if (v[0].ph === 'run' && !v[0].T0 && !v[1].T0) gaps.push(Math.hypot(v[0].x - v[1].x - 0, v[0].z - v[1].z) - 2.1 * Math.abs(v[0].t - v[1].t)); }
  check('he is in the same place in both windows', Math.max(...gaps) < 0.8, gaps.map(f1).join(' ')); await both((i) => until(W2[i], () => game.play.cur.S.up, 90000)); await wait(1500); await both((i) => shot(W2[i], `up-${i}`)); await wait(1600); await both((i) => shot(W2[i], `down-${i}`));
  const e = await both((i) => phase(W2[i], 'end', 90000)); await wait(3400); await both((i) => shot(W2[i], `card-${i}`)); const s = await both((i) => W2[i].p.evaluate(() => ({ res: game.play.res, log: game.play.cur.log.map((l) => l.slice(0, 5).join()), n: game.home.get('whale.n'), day: game.home.get('whale.day') })));
  check('the same end in both', e[0] && e[1] && JSON.stringify(s[0].res) === JSON.stringify(s[1].res), JSON.stringify(s[0].res)); check('the same touches in both', JSON.stringify(s[0].log) === JSON.stringify(s[1].log), `${s[0].log.length}, ${s[1].log.length}`);
  check('one favor counted, for the two of them', s[0].n === 1 && s[1].n === 1, `${s[0].n}, ${s[1].n}`); check('and he gave them something', !!s[0].res.find, s[0].res.find);
  await T.a.p.keyboard.press('KeyR'); await wait(1500); await both((i) => phase(W2[i], 'run', 40000)); await both((i) => phase(W2[i], 'end', 120000)); await wait(3400); const u = await both((i) => W2[i].p.evaluate(() => ({ res: game.play.res, n: game.home.get('whale.n') })));
  check('the second favor of the day leaves nothing', u[0].res && !u[0].res.find && u[0].n === 2 && u[1].n === 2, `${u[0].res && u[0].res.find}, ${u[0].n}, ${u[1].n}`); check('no errors', !T.a.errs.length && !T.b.errs.length, [...T.a.errs, ...T.b.errs].slice(0, 4).join(' | ')); await T.close();
}
if (part === 'leave') {
  // (who goes: once the one who leads, twice the other. when: scratching, on the blowhole, in the air)
  for (const [name, when, who] of [['while they scratch', () => game.play.cur.S.i >= 1, 0], ['on the blowhole', () => game.play.cur.S.T0 > 0 && game.play.cur.t > game.play.cur.S.T0 + 1, 1], ['in the air', () => game.play.cur.S.up && game.player.mode === 'air' && game.play.cur.t > game.play.cur.S.Tb + 1.2, 0]]) {
    const T = await two(), W2 = [T.a, T.b]; await T.a.p.evaluate(() => game.play.fromTitle('whale')); await both((i) => phase(W2[i], 'count', 150000)); await both((i) => robot(W2[i], 0.8)); await both((i) => phase(W2[i], 'run', 30000));
    await until(W2[1 - who], when, 90000); await W2[who].p.evaluate(() => game.play.quit()); const f = await phase(W2[1 - who], 'end', 120000); await wait(3400); const s = await W2[1 - who].p.evaluate(() => ({ res: game.play.res, card: game.play.cardUp })), z = await W2[who].p.evaluate(() => ({ inside: !!game.rig.inside, ov: !!game.rig.override, hook: !!game.player.airHook, mode: game.player.mode, breach: game.player.canBreach, whale: game._oldWhale.group.visible, free: game.lookFree, near: !!game.play.near, y: game.player.pos.y }));
    check(`one goes ${name}: the other finishes`, f && s.res && s.res.win == null && s.card, JSON.stringify(s.res)); check('  and the one who went is back in the sea', !z.ov && !z.hook && z.mode === 'swim' && z.breach && !z.free, JSON.stringify(z)); check('  no errors', !T.a.errs.length && !T.b.errs.length, [...T.a.errs, ...T.b.errs].slice(0, 4).join(' | ')); await T.close();
  }
}
if (part === 'sea') {
  const br = await launch(), a = await open(br, `${base}/?ch=8&play=whale&nolock&mute&q=low`); await phase(a, 'count'); await a.p.evaluate(() => { game.play.quit(); }); await wait(1500);
  const at = (f, x) => a.p.evaluate(f, x), out = () => at(() => { const w = game.play.worlds.whale || Object.values(game.play.worlds).find((v) => v && v.humT !== undefined); return { on: w && w.on, seen: game._oldWhale.group.visible, door: game.play.near && game.play.near.id, inside: !!game.rig.inside, d: game._oldWhale.pos.distanceTo(game.player.pos) }; });
  await at(() => { game.player.placeAt(new game.player.pos.constructor(0, -20, -740), Math.PI, 'swim'); }); await wait(2500); let s = await out(); check('before the first favor he is not there', !s.on && !s.seen, JSON.stringify(s));
  await at(() => { game.home.add('whale.n', 1); game.home.set('whale.day', '2000-01-01'); game.home.set('whale.day', (() => { const d = new Date(); return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-'); })()); }); await wait(2500); s = await out(); check('after it he is out there', s.on && s.seen, JSON.stringify(s)); await shot(a, 'sea-far');
  await at(() => { const b = game._oldWhale, V = game.player.pos.constructor, p = b.surf(1.5, 1.2, new V()), n = new V().copy(p).sub(b.pos).setY(0).normalize(); p.addScaledVector(n, 9); game.player.placeAt(p, Math.atan2(-n.x, -n.z), 'swim'); }); await wait(1500); s = await out(); check('close to him the door is his', s.door === 'whale', JSON.stringify(s)); await shot(a, 'sea-near');
  await at(() => { game.player.placeAt(new game.player.pos.constructor(0, -6, -300), 0, 'swim'); }); await wait(2000); s = await out(); check('and far away he is gone', !s.on && !s.seen && !s.inside, JSON.stringify(s)); // (a new day, nobody has played yet: he was made in the dark, not when she swims up to him)
  const b = await open(br, `${base}/?ch=8&soon&nolock&mute&q=low`); await b.p.waitForFunction(() => window.game && game.state === 'play' && game.today.inOuting && !game.frozen && game.player.mode === 'swim', { timeout: 120000 }).catch(() => {}); await wait(1500);
  const v = await b.p.evaluate(async () => { const made = !!game._oldWhale, V = game.player.pos.constructor; game.player.placeAt(new V(0, -20, -740), Math.PI, 'swim'); await new Promise((r) => setTimeout(r, 2500)); return { made, seen: !!game._oldWhale && game._oldWhale.group.visible, built: Object.keys(game.play.made) }; }); check('the next day he is there from the start', v.made && v.seen, JSON.stringify(v));
  check('no errors', !a.errs.length && !b.errs.length, [...a.errs, ...b.errs].slice(0, 4).join(' | ')); await br.close();
}
console.log(failed ? `${failed} FAILED` : 'ALL PASS'); process.exit(failed ? 1 : 0);
