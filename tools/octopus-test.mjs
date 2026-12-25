// The octopus, "That is not a hat". What tools/play-test.mjs cannot know about it.
//   node tools/octopus-test.mjs <base> deduce            can it be worked out? every wish, from what he says alone (no browser)
//   node tools/octopus-test.mjs <base> balance [rounds]  alone, as fast as the machine goes: tries, seconds
//   node tools/octopus-test.mjs <base> pair [rounds]     two windows, the crude player in both: who wins, thefts, the loser's hat in both, what stays, one leaving mid-try
//   node tools/octopus-test.mjs <base> crabs [rounds]    the nervous crab alone, as fast as the machine goes: seconds, falls and where, how nervous
//   node tools/octopus-test.mjs <base> crabs2 [rounds]   the two brothers in two windows: who wins, bumps, the same in both, one leaving while his crab is off
// Browsers one at a time: node /Users/devontounjian/Sites/turtle_game/tools/turn.mjs node tools/octopus-test.mjs ...
import fs from 'node:fs';
const base = process.argv[2] || 'http://localhost:8793', part = process.argv[3] || 'deduce', N = +(process.argv[4] || 0);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
const check = (name, ok, info = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${info !== '' ? `  (${info})` : ''}`); };
const spread = (L) => { const c = {}; for (const v of L) c[v] = (c[v] || 0) + 1; return `mean ${(L.reduce((a, b) => a + b, 0) / L.length).toFixed(2)}: ${Object.keys(c).map(Number).sort((a, b) => a - b).map((k) => `${k} in ${((100 * c[k]) / L.length).toFixed(0)}%`).join(', ')}`; };

if (part === 'deduce') {
  const src = fs.readFileSync(new URL('../src/play/hats.js', import.meta.url), 'utf8'), HATS = [...src.matchAll(/id: '(\w+)', name: '([^']+)', tall: (\d), round: (\d), shiny: (\d)/g)].map((m) => ({ id: m[1], t: [+m[3], +m[4], +m[5]] }));
  console.log(`${HATS.length} hats`);
  const said = (h, w, skin) => h.t.map((v, k) => (v ? (w.t[k] ? '+' : '-') : '.')).join('') + (skin ? h.t.filter((v, k) => v === w.t[k]).length : '');
  // care: how likely he is to take account of each thing he was told. skin: also counts how red it was
  const play = (care, skin) => {
    const pool = [...HATS], a = Math.floor(Math.random() * 10); let b; do b = Math.floor(Math.random() * 10); while (b === a); let wish = HATS[a], n = 0; const told = [], left = [...pool];
    for (;;) {
      const fits = left.filter((h) => told.every(([q, s]) => Math.random() > care || said(q, h, skin) === s)), from = fits.length ? fits : left, h = from[Math.floor(Math.random() * from.length)]; n++;
      if (n === 1 && h === wish) wish = HATS[b];
      if (h === wish) return n; told.push([h, said(h, wish, skin)]); left.splice(left.indexOf(h), 1);
    }
  };
  const runs = (c, s) => Array.from({ length: 40000 }, () => play(c, s));
  console.log('reads the signs and the skin   ', spread(runs(1, true)));
  console.log('reads the signs only           ', spread(runs(1, false)));
  console.log('forgets a quarter of it        ', spread(runs(0.75, true)));
  console.log('signs only, forgets a quarter  ', spread(runs(0.75, false)));
  console.log('only guesses                   ', spread(runs(0, false)));
  // whatever is brought first, can he always be worked out? The most hats that still look alike after two tries
  let most = 0; for (const w of HATS) for (const x of HATS) for (const y of HATS) if (x !== y && x !== w && y !== w) most = Math.max(most, HATS.filter((h) => h !== x && h !== y && said(x, h, true) === said(x, w, true) && said(y, h, true) === said(y, w, true)).length);
  console.log(`after two tries at most ${most} hats still fit`); process.exit(0);
}

const { default: puppeteer } = await import('puppeteer-core');
const open_ = []; process.on('exit', () => { for (const b of open_) { try { b.process().kill(); } catch (e) { /* closed already */ } } });
const launch = async () => { const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--window-size=640,400', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], defaultViewport: { width: 640, height: 400 }, protocolTimeout: 900000 }); open_.push(b); return b; };
const open = async (br, url) => { const p = await br.newPage(), errs = []; p.on('pageerror', (e) => errs.push(String(e).slice(0, 220))); p.on('console', (m) => { if (m.type() === 'error' && !/favicon|404/.test(m.text())) errs.push(m.text().slice(0, 220)); }); await p.goto(url); return { p, errs }; };
const phase = (q, ph, ms = 90000) => q.p.waitForFunction((x) => window.game && game.play && game.play.phase === x, { timeout: ms }, ph).then(() => true, () => false);

// two windows, two names, one room, and the crude player at both wheels
async function two(id, tag) {
  const room = tag + Math.random().toString(36).slice(2, 8), A = await launch(), B = await launch(), a = await open(A, `${base}/?nolock&mute&q=low&room=${room}&pid=alpha`), b = await open(B, `${base}/?nolock&mute&q=low&room=${room}&pid=bravo`), both = [a, b];
  for (const [x, nm] of [[a, 'Devon'], [b, 'Christine']]) { await x.p.waitForFunction(() => window.game && game.state === 'title' && game.net.status === 'open', { timeout: 120000 }); await x.p.evaluate((n) => { const e = document.getElementById('turtleName'); if (e) { e.value = n; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); } }, nm); }
  await a.p.waitForFunction(() => game.net.peers.size === 1, { timeout: 30000 }); await wait(800);
  await a.p.evaluate((g) => game.play.fromTitle(g), id); await Promise.all(both.map((x) => phase(x, 'count', 150000)));
  for (const x of both) await x.p.evaluate(() => { let was = performance.now(); window.__r = setInterval(() => { const now = performance.now(), L = game.play; if (L.cur && L.cur.robot && L.phase === 'run') L.cur.robot(Math.min(0.05, (now - was) / 1000)); was = now; }, 16); });
  // both begin as far from where they are going, in both windows (a chapter begun by two moves each of them aside)
  const far = await Promise.all(both.map((x) => x.p.evaluate(async () => { await new Promise((r) => { const w = () => (game.play.phase === 'run' || game.play.t > -0.6 ? r() : setTimeout(w, 20)); w(); }); const L = game.play, C = L.cur, V = game.player.pos.constructor, o = C.way ? C.way.at(0, new V()) : new V(L.worlds.octopus.A.group.position.x, 0, L.worlds.octopus.A.group.position.z), t = C.way ? C.way.tan(0, new V()) : null; return [0, 1].map((s) => { const d = L.turtle(s).pos.clone().sub(o).setY(0); return +(t ? d.dot(t) : d.length()).toFixed(2); }); })));
  check('they start level', far.every((l) => Math.abs(l[0] - l[1]) < 0.5), JSON.stringify(far));
  return { a, b, both };
}

if (part === 'balance') {
  const a = await open(await launch(), `${base}/?ch=8&play=octopus&nolock&mute&q=low`); await phase(a, 'run', 120000);
  const R = await a.p.evaluate(async (N) => {
    const L = game.play, out = []; let shy = 0; const draw = game.post.render; game.post.render = () => {}; // (nothing to look at)
    for (let n = 0; n < N; n++) {
      let g = 0; while (L.phase !== 'end' && g++ < 9000) { L.cur.robot(1 / 30); game.step(1 / 30, 1 / 30); if (g % 200 === 0) await new Promise((r) => setTimeout(r, 0)); }
      if (L.phase !== 'end') { shy++; } else out.push({ n: L.res.n[0], t: L.res.t, got: L.res.got, first: L.cur.score(L.cur.tries[0].i) });
      if (n === N - 1) break; L.hideCard(); L.phase = 'wait'; L.seed = Math.floor(Math.random() * 1e9); L.n++; L.res = null; L.cur.stop(); L.cur.setup(); L.setStart(performance.now()); L.t = 0; L.phase = 'run'; L.cur.start();
    }
    game.post.render = draw; return { out, shy };
  }, N || 60);
  const g = R.out.filter((r) => r.got), s = g.map((r) => r.t).sort((x, y) => x - y);
  console.log(`${R.out.length} rounds alone, ${g.length} right, ${R.shy} never ended`); console.log('tries  ', spread(g.map((r) => r.n))); console.log(`seconds  shortest ${s[0]}, middle ${s[s.length >> 1]}, longest ${s[s.length - 1]}`);
  check('every round ends, and he is always found out', !R.shy && g.length === R.out.length); check('never on the first try', g.every((r) => r.n > 1)); check('no errors', !a.errs.length, a.errs.join(' | '));
}

if (part === 'crabs') {
  const a = await open(await launch(), `${base}/?ch=8&play=crabs&nolock&mute&q=low`); await phase(a, 'run', 120000);
  const R = await a.p.evaluate(async (N) => {
    const L = game.play, out = []; let shy = 0; const draw = game.post.render; game.post.render = () => {};
    for (let n = 0; n < N; n++) {
      const C = L.cur, W = C.way, at = [], why = []; let g = 0, sum = 0, m = 0, off = 0; const fall = C.fall; C.fall = (q, y, ...r) => { if (q.mode === 'ride') { at.push(Math.round(W.s(L.P.pos))); why.push(y); } return fall.call(C, q, y, ...r); };
      while (L.phase !== 'end' && g++ < 4000) { C.robot(1 / 30); game.step(1 / 30, 1 / 30); const q = C.C[0]; if (q.mode === 'ride') { sum += q.nerve; m++; } else off++; if (g % 200 === 0) await new Promise((r) => setTimeout(r, 0)); }
      delete C.fall; if (L.phase !== 'end') shy++; else out.push({ ...L.res, at, why, nerve: sum / m, off: off / 30, woke: W.woke >= 0 });
      if (n === N - 1) break; L.hideCard(); L.phase = 'wait'; L.seed = Math.floor(Math.random() * 1e9); L.n++; L.res = null; L.cur.stop(); L.cur.setup(); { const p = L.P.pos, W = L.cur.way, a = p.clone(); W.tan(0, a); const s = n % 2 ? 1.9 : -1.9; p.x += a.z * s; p.z -= a.x * s; } L.setStart(performance.now()); L.t = 0; L.phase = 'run'; L.cur.start();
    }
    game.post.render = draw; return { out, shy };
  }, N || 60);
  { const m = (k) => { const l = R.out.slice(1).filter((r, i) => i % 2 === k); return (l.reduce((x, r) => x + r.t, 0) / l.length).toFixed(1); }; console.log(`from the one side ${m(0)} s, from the other ${m(1)} s`); }
  const g = R.out.filter((r) => r.home), s = g.map((r) => r.t).sort((x, y) => x - y), at = {}; for (const r of R.out) for (const x of r.at) { const k = Math.floor(x / 15) * 15; at[k] = (at[k] || 0) + 1; }
  console.log(`${R.out.length} rounds alone, ${g.length} home in time, ${R.shy} never ended`); console.log(`seconds  shortest ${s[0]}, a quarter under ${s[s.length >> 2]}, middle ${s[s.length >> 1]}, longest ${s[s.length - 1]}`); console.log('falls  ', spread(R.out.map((r) => r.falls[0])), '| off his turtle', (R.out.reduce((x, r) => x + r.off, 0) / Math.max(1, R.out.reduce((x, r) => x + r.falls[0], 0))).toFixed(1), 's each');
  console.log('where   ', JSON.stringify(at), '| woke the shark in', R.out.filter((r) => r.woke).length, '| nerve', (R.out.reduce((x, r) => x + r.nerve, 0) / R.out.length).toFixed(2));
  check('every round ends', !R.shy); check('no errors', !a.errs.length, a.errs.join(' | '));
}

if (part === 'crabs2') {
  const { a, b, both } = await two('crabs', 'crab');
  const say = (x) => x.p.evaluate(() => { const L = game.play, C = L.cur; return { res: L.res, card: document.querySelector('.play-end h2').textContent, sub: document.querySelector('.play-end .pe-sub').textContent, modes: C.C.map((q) => q.mode), kept: game.home.get('crabs.home') }; }), all = [];
  for (let n = 0; n < (N || 5); n++) {
    const e = await Promise.all(both.map((x) => phase(x, 'end', 150000))); await wait(4000); const [p, q] = [await say(a), await say(b)]; all.push(p.res);
    check(`round ${n + 1}: the same in both`, e[0] && e[1] && JSON.stringify([p.res, p.card, p.sub, p.kept]) === JSON.stringify([q.res, q.card, q.sub, q.kept]), `${p.card} / ${p.sub} / ${p.res && p.res.t} s, falls ${JSON.stringify(p.res && p.res.falls)}`);
    if (n === (N || 5) - 1) break; await a.p.keyboard.press('KeyR'); await b.p.keyboard.press('KeyR'); await Promise.all(both.map((x) => phase(x, 'run', 30000)));
  }
  console.log(`${all.length} rounds: ${[0, 1].map((s) => all.filter((r) => r && r.win === s).length).join(' to ')}, home in time ${all.filter((r) => r && r.home).length}, seconds ${all.map((r) => r && r.t).join(' ')}`);
  await a.p.keyboard.press('KeyR'); await b.p.keyboard.press('KeyR'); await Promise.all(both.map((x) => phase(x, 'run', 30000))); await wait(3000);
  // a bump throws the other one's crab, in both windows
  await a.p.evaluate(() => { const C = game.play.cur; C.bumped = game.play.t; game.play.send('bump', [1, 0]); }); await wait(500); const m = await Promise.all(both.map((x) => x.p.evaluate(() => game.play.cur.C.map((q) => q.mode)))); check('a bump throws him off, and both see it', m[0][1] !== 'ride' && m[1][1] !== 'ride', JSON.stringify(m));
  await b.p.evaluate(() => { clearInterval(window.__r); game.play.quit(); }); await wait(1200); const s = await a.p.evaluate(() => ({ ph: game.play.phase, pair: game.play.pair })); check('one leaves: the other goes on', s.ph === 'run' && !s.pair, JSON.stringify(s)); const fin = await phase(a, 'end', 150000); await wait(4000); check('and it still ends', fin, (await say(a)).card);
  const left = await b.p.evaluate(() => ({ off: game.play.phase === 'off', mod: game.player.mod, over: !!game.rig.override, bar: document.querySelector('.crabs-nerve').classList.contains('show'), say: document.querySelector('.crabs-say').classList.contains('show'), onHer: game.player.model.body.children.some((c) => c === game.play.worlds.crabs.crabs[0].node || c === game.play.worlds.crabs.crabs[1].node) }));
  check('no trace of it in the other window', left.off && left.mod === 1 && !left.over && !left.bar && !left.say && !left.onHer, JSON.stringify(left)); check('no errors', !a.errs.length && !b.errs.length, [...a.errs, ...b.errs].slice(0, 6).join(' | '));
}

if (part === 'pair') {
  const { a, b, both } = await two('octopus', 'octo');
  const say = (x) => x.p.evaluate(() => { const L = game.play, C = L.cur, hat = (s) => { const r = game.hats.on(s); return r ? r.id : null; }; return { res: L.res, wish: C.H[C.wish].d.id, tries: C.tries.map((t) => [t.i, t.s]), told: C.told.now, hats: [hat(0), hat(1)], keeps: (game.home.get('octopus.hat') || {}).id, card: document.querySelector('.play-end h2').textContent, sub: document.querySelector('.play-end .pe-sub').textContent }; });
  const all = [];
  for (let n = 0; n < (N || 6); n++) {
    const e = await Promise.all(both.map((x) => phase(x, 'end', 240000))); await wait(4000); const [p, q] = [await say(a), await say(b)]; all.push(p.res);
    check(`round ${n + 1}: the same in both`, e[0] && e[1] && JSON.stringify([p.res, p.wish, p.tries, p.told, p.keeps, p.card]) === JSON.stringify([q.res, q.wish, q.tries, q.told, q.keeps, q.card]), `${p.card} / ${p.sub} / ${p.res && p.res.t} s, ${JSON.stringify(p.res && p.res.n)}, bumps ${JSON.stringify(p.res && p.res.k)}`);
    if (p.res && p.res.win >= 0) { const h = await a.p.evaluate((i) => game.play.cur.H[i].d.id, p.res.worst); check('  the loser wears it in both windows', p.hats[1 - p.res.win] === h && q.hats[1 - p.res.win] === h, `${h}: ${p.hats} / ${q.hats}`); check('  he keeps the right one', p.keeps === p.wish); }
    if (n === (N || 6) - 1) break; await a.p.keyboard.press('KeyR'); await Promise.all(both.map((x) => phase(x, 'run', 30000)));
  }
  const w = [0, 1].map((s) => all.filter((r) => r && r.win === s).length), t = all.map((r) => r.t).sort((x, y) => x - y);
  console.log(`${all.length} rounds: ${w[0]} to ${w[1]}, seconds ${t[0]} to ${t[t.length - 1]}, middle ${t[t.length >> 1]}; tries together`, spread(all.map((r) => r.n[0] + r.n[1])), '; bumps', all.map((r) => r.k[0] + r.k[1]).join(' '));
  // one goes in the middle of a try
  await a.p.keyboard.press('KeyR'); await Promise.all(both.map((x) => phase(x, 'run', 30000))); await a.p.waitForFunction(() => game.play.cur.busy, { timeout: 60000 }).catch(() => {}); await b.p.evaluate(() => game.play.quit()); await wait(1200);
  const s = await a.p.evaluate(() => ({ ph: game.play.phase, pair: game.play.pair, who: game.play.cur.H.map((h) => h.who) })); check('one leaves in the middle of a try: the other goes on', s.ph === 'run' && !s.pair && s.who.every((v) => v < 1), JSON.stringify(s));
  const fin = await phase(a, 'end', 240000); await wait(4000); const p = await say(a); check('and it still ends', fin && !!p.card, p.card);
  const left = await b.p.evaluate(() => { const L = game.play, W = L.worlds.octopus; return { off: L.phase === 'off', shown: Object.values(W.nodes).filter((n) => n.visible).length, id: W.id, mod: game.player.mod, over: !!game.rig.override, pill: document.querySelector('.octopus-told').classList.contains('show') }; });
  check('no trace of it in the other window', left.off && left.shown === (left.id ? 1 : 0) && left.mod === 1 && !left.over && !left.pill, JSON.stringify(left));
  check('no errors', !a.errs.length && !b.errs.length, [...a.errs, ...b.errs].slice(0, 6).join(' | '));
}
console.log(failed ? `${failed} FAILED` : 'ALL PASS'); process.exit(failed ? 1 : 0);
