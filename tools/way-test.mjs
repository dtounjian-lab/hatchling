// Finding the way (chapters/way.js): she is steered by nothing but what the compass shows, from the reef to the ship.
//   node tools/turn.mjs node tools/way-test.mjs [base] [--q low|high] [--only life,glow,rips,held,shut,river,blue,deep,say,mind,whole] [--shots dir] [--rows]
//   ... [base with a room server] --only two    both windows, real time: do they name the same places, does nobody wait for one who has been there
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const A = process.argv, base = A[2] && !A[2].startsWith('--') ? A[2] : 'http://localhost:4173', arg = (n, d) => { const i = A.indexOf('--' + n); return i > 0 ? A[i + 1] : d; };
const q = arg('q', 'low'), only = arg('only', '').split(',').filter(Boolean), out = arg('shots', '.shots/way'), on = (k) => (only.length ? only.includes(k) : k !== 'whole' && k !== 'two'); fs.mkdirSync(out, { recursive: true });
let failed = 0; const check = (n, ok, info = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${info !== '' ? `  (${info})` : ''}`); }, wait = (t) => new Promise((r) => setTimeout(r, t));
const opts = { executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', protocolTimeout: 600000, defaultViewport: { width: 1000, height: 600 }, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] };
if (on('two')) {
  // two windows, one Low and one High, in real time. Each swims by its own compass
  const room = 'way' + Math.random().toString(36).slice(2, 8), errs = [], all = []; process.on('exit', () => { for (const x of all) try { x.process().kill(); } catch (e) { /* closed */ } });
  const open = async (pid, sp, q) => { const b = await puppeteer.launch({ ...opts, args: [...opts.args, '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows'] }); all.push(b); const p = await b.newPage(); p.on('pageerror', (e) => errs.push(String(e).slice(0, 300))); await p.goto(`${base}/?nolock&mute&fresh&q=${q}&ch=3&room=${room}&pid=${pid}&sp=${sp}`); await p.waitForFunction(() => window.game && game.state === 'play' && game.chapterIndex === 3 && !game.frozen && game.parts && game.coop.partner, { timeout: 180000 }).catch(() => errs.push(pid + ' did not get in'));
    await p.evaluate(() => { const G = game, P = G.player, W = G.parts.way, V = P.pos.constructor, needle = document.getElementById('compassNeedle'), label = document.getElementById('compassLabel'), box = document.getElementById('hudCompass'); G.sys.sharks = false; const H = (window.H = { go: false, log: [], put: (x, y, z, g) => { P.growth = g; P.entangled = null; P.placeAt(new V(x, y, z), Math.PI, 'swim'); G.rig.snap(P); } }); G.chapter.ghost && (G.chapter.ghost.state = 'done');
      setInterval(() => { P.breath = 1; P.health = P.maxHealth; const q = W.now; H.log.push({ t: performance.now(), id: q && q.rank >= 2 && q.state === 'lead' ? q.id : '', s: q ? q.state : '', l: box.classList.contains('hidden') ? '' : label.textContent }); if (!H.go) { G.input.keys.clear(); return; }
        const m = /rotate\((-?[\d.]+)rad\)/.exec(needle.style.transform || ''), l = label.textContent; G.input.keys.add('KeyW'); if (box.classList.contains('hidden')) return; P.aimYaw = P.yaw + Math.max(-0.5, Math.min(0.5, m ? -Math.atan2(Math.sin(+m[1]), Math.cos(+m[1])) : 0)); const far = parseInt((/(\d+) m/.exec(l) || [0, 99])[1], 10), up = /above/.test(l) ? 1 : /below/.test(l) ? -1 : 0, want = /glow/.test(l) && far < 65 ? -28 : /wreck/.test(l) ? -26 : -9; P.aimPitch = Math.max(-0.7, Math.min(0.7, up ? up * 0.4 : (want - P.pos.y) * 0.2)); }, 50); });
    return p; };
  const [a, c] = await Promise.all([open('alpha', 'loggerhead', 'low'), open('bravo', 'green', 'high')]); await wait(2500);
  // 1: out of the reef, both: the same place in both windows
  await a.evaluate(() => { H.put(-8, -8, -190, 0.31); H.go = true; }); await c.evaluate(() => { H.put(6, -8, -186, 0.31); H.go = true; }); await wait(1000); for (const p of [a, c]) await p.evaluate(() => { H.log.length = 0; H.t0 = performance.now(); }); await wait(45000);
  const [la, lc] = [await a.evaluate(() => H.log.map((x) => [x.t - H.t0, x.id])), await c.evaluate(() => H.log.map((x) => [x.t - H.t0, x.id]))]; let odd = 0, n = 0; for (const [t, id] of la) { let m = null; for (const y of lc) if (!m || Math.abs(y[0] - t) < Math.abs(m[0] - t)) m = y; if (id || (m && m[1])) { n++; if (id && m && m[1] && id !== m[1]) odd++; } }
  check('both windows are led to the same place', n > 100 && odd < n * 0.06, `${n} looks at a place, ${odd} different: ${[...new Set(la.map((x) => x[1]))].join(' ')} / ${[...new Set(lc.map((x) => x[1]))].join(' ')}`);
  // 2: one has been to the glow and goes on, the other comes to it later: nobody waits
  const near = [0, -10, -452]; await c.evaluate((s) => { H.go = false; H.put(s[0] + 6, -8, -300, 0.45); }, near); await a.evaluate((s) => { const C = game.chapter; H.put(...s, 0.45); C.waters = 2; C.weedMeals = 3; C.weedT = 40; H.go = true; }, near);
  const seenA = await a.waitForFunction(() => game.chapter.trenchSeen, { timeout: 60000 }).then(() => 1, () => 0); await a.evaluate(() => { H.go = false; H.put(0, -8, -250, 0.45); }); await wait(1500);
  await c.evaluate((s) => { const C = game.chapter; H.put(s[0], s[1], s[2], 0.45); C.waters = 2; C.weedMeals = 3; C.weedT = 40; H.log.length = 0; H.go = true; }, near); const seenC = await c.waitForFunction(() => game.chapter.trenchSeen, { timeout: 60000 }).then(() => 1, () => 0); await wait(2500);
  const hc = await c.evaluate(() => ({ here: H.log.filter((x) => x.s === 'here').length / 20, waits: H.log.filter((x) => /Waiting/i.test(x.l)).length, end: H.log[H.log.length - 1] })); check('whoever comes to the glow second does not wait for the one who has been there', seenA && seenC && !hc.waits && hc.here < 4, JSON.stringify([seenA, seenC, hc]));
  check('no errors in the two windows', !errs.length, errs.slice(0, 3).join(' | ')); if (only.length === 1) { console.log(failed ? `${failed} FAILED` : 'ALL PASS'); process.exit(failed ? 1 : 0); }
}
const b = await puppeteer.launch(opts);
process.on('exit', () => { try { b.process().kill(); } catch (e) { /* closed */ } });
const p = await b.newPage(), errs = []; p.on('pageerror', (e) => errs.push(String(e).slice(0, 300))); p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load|WebSocket/.test(m.text())) errs.push(m.text().slice(0, 300)); });
await p.evaluateOnNewDocument(() => { const WS = window.WebSocket; window.WebSocket = function (u, k) { if (String(k || '').startsWith('vite')) return { addEventListener() {}, removeEventListener() {}, send() {}, close() {}, readyState: 0 }; return k === undefined ? new WS(u) : new WS(u, k); }; window.WebSocket.prototype = WS.prototype; });
await p.goto(`${base}/?nolock&mute&q=${q}&ch=3`); await p.waitForFunction(() => window.game && game.state === 'play' && game.chapter && game.chapterIndex === 3 && !game.frozen && game.food && game.parts.way, { timeout: 180000 }); await wait(2500);

await p.evaluate(() => {
  const G = game, P = G.player, V = P.pos.constructor, W = G.parts.way, wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), T = (window.T = { rows: [], V, wrap });
  G.paused = true; // (the picture stands still, only this test moves time)
  const box = document.getElementById('hudCompass'), needle = document.getElementById('compassNeedle'), label = document.getElementById('compassLabel'), lift = document.querySelector('.way-lift');
  // what somebody at the screen can see of it
  T.see = () => { const h = box.classList.contains('hidden'), m = /rotate\((-?[\d.]+)rad\)/.exec(needle.style.transform || ''); return { hidden: h, a: m ? +m[1] : 0, l: h ? '' : label.textContent, up: /\bon\b/.test(lift.className) ? (/down/.test(lift.className) ? -1 : 1) : 0, k: +(label.style.opacity || 1) }; };
  // and how she would swim by it: turn until the needle points up, go down when it says below, up when it says above; to the glow and the ship she dives
  T.hands = (deep) => {
    const s = T.see(), I = G.input; I.keys.add('KeyW'); P.breath = 1; P.health = P.maxHealth; P.invuln = 1;
    if (P.entangled && Math.random() < 0.12) I.pressed.add('Space');
    if (s.hidden) return s;
    P.aimYaw = P.yaw + Math.max(-0.5, Math.min(0.5, wrap(-s.a)));
    const gh = T.ground(P.pos.x, P.pos.z), want = s.up ? P.pos.y + s.up * 5 : deep ? deep(s) : Math.max(gh + 3, -9);
    P.aimPitch = Math.max(-0.75, Math.min(0.75, (want - P.pos.y) * (s.up ? 0.12 : 0.25)));
    return s;
  };
  T.step = (dt = 1 / 60) => { G.paused = false; G.update(dt); G.input.endFrame(); G.paused = true; };
  T.put = (x, y, z, g, yaw = Math.PI) => { P.growth = g; P.entangled = null; P.placeAt(new V(x, y, z), yaw, 'swim'); P.vel.set(0, 0, 0); P.ext.set(0, 0, 0); G.rig.snap(P); G.input.keys.clear(); };
  T.fresh = () => { const C = G.chapter; W.list.clear(); W.now = null; W.blank(); W.placeAt = -99; W.lastPlace = ''; W.netT = W.restT = W.hushT = 0; G.atmos.gloom = 0; Object.assign(C, { meal: null, skip: null, waters: 1, weedT: 0, weedMeals: 0, trenchSeen: false, trenchRest: null, ship: false, shipDone: false, riverRest: null, ripRest: 0, rideAt: -99, dropOff: false, sawDeep: false, goal: 'eat', archLaid: false }); C.ghost.state = 'done'; if (G.hunt && G.hunt.state !== 'idle') G.hunt.reset(); };
  // (the goal line: on the screen it fades for a quarter of a second of real time)
  const so = G.ui.setObjective.bind(G.ui); G.ui.setObjective = (x) => { T.goal = x; return so(x); };
  const F = { reef: 0.3, kelp: 0.55, open: 1, deep: 1 };
  T.feeds = (it) => F[it.zone] > P.growth + 0.001;
});
await p.evaluate(async () => { T.ground = (await import('/src/world/terrain.js').catch(() => null))?.groundHeight; });
if (!(await p.evaluate(() => !!T.ground))) { console.log('FAIL  this test needs the dev server (vite), it asks the sources how deep the sea is'); process.exit(1); }
const rows = (r) => { if (A.includes('--rows')) for (const x of r) console.log('     ' + x.join(' | ')); };

if (on('life')) {
  const r = await p.evaluate(async () => {
    const G = game, P = G.player, W = G.parts.way, C = G.chapter, R = [], bad = [], P0 = {};
    G.sys.sharks = false; T.put(0, -8, -112, 0.2); T.fresh(); C.ghost.state = 'none'; C.t = 0;
    let last = null, b0 = null, most = 0, ate = 0, dead = 0, offered = 0, places = [], turns = [], near = 0, mute = 0, wrong = 0, t = 0, at = null, rest = 0, broke = 0, netAt = 0, lead0 = 0, waterAt = {}, jumpy = 0, flick = [], freeAt = 0, early = [], named = {}, placeWas = '', weedAt = 0;
    const eat = G.handleEat; G.handleEat = (it) => { ate++; if (!T.feeds(it)) dead++; return eat.call(G, it); };
    const why = (q) => { if (!q) return 'nothing before'; if (q.state === 'there' || q.state === 'left' || q.state === 'here') return q.state; if (q.meal && !q.key.alive) return 'eaten'; if (q.meal && (C.goal === 'on' || !T.feeds(q.key))) return 'no longer feeds her'; if (q.id === 'on') return C.waters >= q.key ? 'in the new waters' : 'ON GIVEN UP'; if (q.id === 'rip') return G.currents.rip || C.rideAt > 0 ? 'the rip has her' : 'no longer near'; if (q.id === 'river') return C.ship ? 'at the ship' : 'RIVER GIVEN UP'; if (q.id === 'back') return 'food again'; if (q.meal && W.now && W.now.meal && q.key.pos.distanceTo(P.pos) > 18 && W.now.d < (q.key.pos.distanceTo(P.pos) > 90 ? 90 : 10)) return 'one right before her'; if (q.meal && W.now && W.now.meal) { // (nearer, before her and within a few of her lengths; or she has swum on, and it lies far behind)
      const md = q.key.pos.distanceTo(P.pos), on = (k) => k.pos.clone().sub(P.pos).normalize().dot(P.forward()); if (W.now.d < md && W.now.d < 5 * P.size + 3 && on(W.now.key) > 0.5) return 'one right before her'; if (md > (q.least ?? 1e9) + 4.5 && on(q.key) < -0.1) return 'left behind'; } return 'TAKEN AWAY'; };
    const deep = (s) => { const g = T.ground(P.pos.x, P.pos.z), m = parseInt((/(\d+) m/.exec(s.l) || [0, 99])[1], 10); return /glow/.test(s.l) ? (m < 65 ? g + 3 : -12) : /wreck/.test(s.l) ? Math.max(g + 3, -27) : Math.max(g + 3, -8); };
    for (let k = 0; k < 60 * 420; k++) {
      const s = T.hands(deep), g0 = P.growth; T.step(); t = k / 60; const q = W.now, w = T.see();
      if (q && !w.hidden && W.on.id && b0 !== null) { const d = Math.abs(T.wrap(W.on.b - b0)) * 57.3 * 60; if (d > most && !W.fresh0) most = d; } b0 = W.on.id && !w.hidden ? W.on.b : null;
      if (q !== last) {
        const y = why(last), turn = last && q && at !== null ? Math.round(Math.abs(T.wrap(W.want - at)) * 57.3) : 0;
        if (q) { if (/[A-Z]{3}/.test(y)) bad.push([t.toFixed(1), last && last.id, q.id, y]); R.push([t.toFixed(1), q.id, q.label, `because ${y}`, `turn ${turn}`, `g ${P.growth.toFixed(3)}`, `at ${[P.pos.x, P.pos.y, P.pos.z].map((v) => v.toFixed(0))}`, `net ${C.ghost.state}`]); if (q.meal) { offered++; if (!T.feeds(q.key)) wrong++; if (last && last.meal) turns.push(turn); } if (q.rank >= 2) places.push(q.id); if (last && t - lead0 < 1 && !(last.meal && !last.key.alive)) flick.push([t.toFixed(1), last.id, q.id]); lead0 = t; last = q; } }
      if (q) at = W.want;
      if (q && q.meal && q.state === 'lead' && w.k > 0.9 && W.on.id.startsWith('food')) { const d = q.pos.distanceTo(P.pos), dy = q.pos.y - P.pos.y; if (d < 11 && d > P.size * 0.8) { near++; if (Math.abs(dy) > P.size * 0.6 + 0.45 && (!/above|below/.test(w.l) || w.up !== Math.sign(dy))) mute++; } }
      if (C.ghost.state === 'caught' && !netAt) { netAt = t; R.push([t.toFixed(1), 'the net has her', q ? q.id : 'nothing shown']); }
      if (netAt && !freeAt && !P.entangled) { freeAt = t; R.push([t.toFixed(1), 'she is free']); }
      const place = q && q.rank >= 2 && q.rank < 3 && q.state === 'lead' ? q.id : ''; if (place && place !== placeWas && !named[place]) { named[place] = t; if (C.ghost.state === 'drift') early.push([t.toFixed(1), place, 'while the net came at her']); } placeWas = place || placeWas;
      if (freeAt && t - freeAt < 19 && place && G.food.items.some((it) => it === C.meal)) early.push([t.toFixed(1), place, 'after the net']);
      if (C.waters === 2 && !weedAt) weedAt = t;
      if (C.ship) { rest++; if (!w.hidden && rest > 40) broke++; if (rest === 1) R.push([t.toFixed(1), 'at the ship', G.hunt.state, w.l]); if (rest > 60 * 12) break; }
      if (C.waters !== waterAt.z) { waterAt.z = C.waters; waterAt[C.waters] = t; }
      if (G.chapterIndex !== 3) break;
      if (k % 300 === 0) await new Promise((r) => setTimeout(r, 0));
    }
    G.handleEat = eat; G.input.keys.clear();
    return { t, most: Math.round(most), ate, dead, offered, wrong, places, turns, near: near / 60, mute: mute / 60, bad, flick, ship: C.ship, hunt: G.hunt.state, broke, netAt, waterAt, g: P.growth, R, end: T.see().l, freeAt, early: early.slice(0, 4), glowAt: named.glow || 0, weedAt };
  });
  rows(r.R);
  check('by the compass alone she comes from the reef to the ship', r.ship && r.hunt === 'hunt', `${r.t.toFixed(0)} s, ${r.ate} meals, growth ${r.g.toFixed(2)}, in the weed at ${(r.waterAt[2] || 0).toFixed(0)} s`);
  check('no target is taken away before it is eaten, reached or let be', !r.bad.length, JSON.stringify(r.bad.slice(0, 6)));
  check('nothing flickers: whatever is shown stands for a second at least', !r.flick.length, JSON.stringify(r.flick.slice(0, 5)));
  check('the needle never turns faster than an eye can follow', r.most <= 222, `${r.most} degrees a second at most`);
  check('at most four places on the way', new Set(r.places).size === r.places.length && r.places.length <= 4, r.places.join(' > '));
  check('the glow comes before the wreck, and the wreck straight after it', r.places.indexOf('river') === r.places.indexOf('glow') + 1 && r.places.includes('glow'), r.places.join(' > '));
  check('never sent to food that is worth nothing', r.wrong === 0, `${r.offered} meals shown, ${r.dead} of the ${r.ate} she ate were worth a tenth (met on the way)`);
  check('from meal to meal she is led on, not to and fro', r.turns.filter((x) => x > 90).length <= Math.max(3, r.turns.length * 0.25), `${r.turns.filter((x) => x > 90).length} of ${r.turns.length} turn her right round`);
  check('near food it always says above or below when it is', r.near > 3 && r.mute < 0.15, `${r.near.toFixed(1)} s near food, ${r.mute.toFixed(2)} s without the word`);
  check('at the ship the compass rests', r.broke === 0, `${r.broke} frames shown`);
  check('no place is named while the net comes at her, nor for 20 s after it', !r.early.length, r.netAt ? `caught at ${r.netAt.toFixed(0)} s, free at ${r.freeAt.toFixed(0)} s, the glow named at ${r.glowAt.toFixed(0)} s ${JSON.stringify(r.early)}` : `she slipped past it, or it never came. The glow at ${r.glowAt.toFixed(0)} s`);
  check('she sees something of the weed line before the glow is named', r.glowAt - r.weedAt > 25, `${(r.glowAt - r.weedAt).toFixed(0)} s in the weed`);
}
if (on('glow')) {
  const r = await p.evaluate(async () => {
    const G = game, P = G.player, W = G.parts.way, C = G.chapter, out = [];
    for (const [f, y] of [[[0, -10, -451], -28], [[-60, -10, -451], -26], [[30, -10, -500], -28], [[-20, -10, -470], -14]]) {
      T.put(...f, 0.45); T.fresh(); C.waters = 2; C.weedMeals = 3; C.weedT = 40; for (let i = 0; i < 40; i++) { P.vel.set(0, 0, 0); T.step(); }
      let was = '', d = 0, how = '', n = 0, dist0 = 0, seen = [];
      for (let k = 0; k < 60 * 45; k++) {
        T.hands((s) => (/glow/.test(s.l) ? Math.max(T.ground(P.pos.x, P.pos.z) + 1.6, y) : -9)); P.growth = 0.45; T.step(); if (k % 300 === 0) await new Promise((r) => setTimeout(r, 0));
        const q = W.now, id = q ? q.id : ''; if (id && id !== was) { seen.push(id); was = id; } if (q && q.id === 'glow' && q.state === 'here' && !how) { how = 'here'; const w = W.at, D = Math.hypot(q.pos.x - P.pos.x, q.pos.y - P.pos.y, q.pos.z - P.pos.z); d = D; } if (id === 'river') { n = q.d; break; } }
      out.push({ from: f, dive: y, seen, d: +d.toFixed(1), left: Math.round(n), label: T.see().l });
    }
    G.input.keys.clear(); return out;
  });
  for (const g of r) check(`the glow is held until she is there, from ${g.from}, diving to ${g.dive}`, g.seen.includes('glow') && g.seen.at(-1) === 'river' && g.d > 0 && g.d <= 14.1, `${g.d} from it, then the way to the ship is ${g.left}  ·  ${g.seen.join(' > ')}`);
}
if (on('rips')) {
  const r = await p.evaluate(async () => {
    const G = game, P = G.player, W = G.parts.way, C = G.chapter, out = [];
    for (const c of G.currents.list.filter((c) => c.rip)) {
      const s = c.samples[14], n = c.samples[20]; T.put(0, -8, -80, 0.2); for (let i = 0; i < 30; i++) T.step(); T.put(s.x + 20, s.y, s.z + 12, 0.31, Math.atan2(n.x - s.x - 20, n.z - s.z - 12)); T.fresh(); C.rideAt = -99; let busy = 0, soft = 0, far = 0, t = 0, first = '', got = 0, said = [], top = 0; const toast = G.ui.toast; G.ui.toast = (x, k) => { said.push(x); return toast.call(G.ui, x, k); };
      for (let i = 0; i < 20; i++) T.step();
      for (let k = 0; k < 60 * 60; k++) {
        const w = T.see(); if (!first && w.l && w.k > 0.8) first = w.l; T.hands();
        // (once in it: by the needle still, and up and down with the streaks, as anybody would)
        if (got || G.currents.riding > 0.2) { let bi = 0, bd = 1e9; for (let i = 0; i < c.samples.length; i++) { const d = c.samples[i].distanceToSquared(P.pos); if (d < bd) { bd = d; bi = i; } } const a = c.samples[Math.min(c.samples.length - 1, bi + 10)]; P.aimPitch = Math.max(-0.5, Math.min(0.5, (a.y - P.pos.y) * 0.15)); if (!got) got = k; far = Math.max(far, Math.sqrt(bd)); }
        T.step(); if (got) { if (G.nearIt) busy++; if (G.currents.riding < 0.5) soft++; } top = Math.max(top, P.vel.length() + P.ext.length()); if (P.pos.z < -455) { t = k / 60; break; } if (k % 300 === 0) await new Promise((r) => setTimeout(r, 0));
      }
      G.ui.toast = toast; out.push({ i: c.i, first, got: +(got / 60).toFixed(1), t: +t.toFixed(1), z: Math.round(P.pos.z), from: Math.round(s.z + 12), said, top: +top.toFixed(1), label: T.see().l, net: C.ghost.state, busy: +(busy / 60).toFixed(1), soft: +(soft / 60).toFixed(1), far: +far.toFixed(1) });
    }
    // and for one who is too small for the weed line: it must not press her against the edge of her waters
    const c = G.currents.list.find((c) => c.rip); T.put(c.samples[60].x, c.samples[60].y, c.samples[60].z, 0.2); T.fresh(); let edge = 0; for (let k = 0; k < 60 * 40; k++) { let bi = 0, bd = 1e9; for (let i = 0; i < c.samples.length; i++) { const d = c.samples[i].distanceToSquared(P.pos); if (d < bd) { bd = d; bi = i; } } const a = c.samples[Math.min(c.samples.length - 1, bi + 10)]; G.input.keys.add('KeyW'); P.breath = 1; P.growth = 0.2; P.aimYaw = Math.atan2(a.x - P.pos.x, a.z - P.pos.z); T.step(); if (P.pos.z < -400 && G.currents.riding > 0.5) edge++; }
    G.input.keys.clear(); return { out, edge: edge / 60, ez: P.pos.z };
  });
  for (const g of r.out) { check(`rip ${g.i} is shown and carries her out to the weed line`, /rip/i.test(g.first) && g.z <= -455 && g.t - g.got < 35, `"${g.first}", in it after ${g.got} s, from z ${g.from} past -455 in ${g.t} s, up to ${g.top} units a second, ${g.soft} s of it let go (${g.busy} s for something to pick up), at most ${g.far} off its middle, "${g.label}"`); check('   it says so once, and "Riding the current" does not come on top', g.said.filter((x) => /rip/i.test(x)).length === 1 && !g.said.some((x) => /Riding/.test(x)), g.said.join(' / ')); }
  check('too small for the weed line: the rip lets go before the edge', r.edge < 1, `${r.edge.toFixed(1)} s pressed on, she ends at z ${r.ez.toFixed(0)}`);
}
if (on('held')) {
  // W and nothing else, in each rip, from the middle of it and from either side: it takes her all the way, and nothing hunts her there
  const r = await p.evaluate(async () => {
    const G = game, P = G.player, C = G.chapter, out = [], X = G.currents.list.filter((c) => c.rip); G.sys.sharks = true;
    for (const c of X) for (const off of [0, -4, 4]) {
      const s = c.samples[20], t = c.tangents[20], l = Math.hypot(t.x, t.z); T.put(s.x + (t.z / l) * off, s.y, s.z - (t.x / l) * off, 0.31, Math.atan2(t.x, t.z)); T.fresh(); let ride = 0, end = 0, hunted = 0, k = 0;
      for (; k < 60 * 45; k++) { P.breath = 1; P.health = P.maxHealth; P.growth = 0.31; G.input.keys.add('KeyW'); T.step(); if (G.currents.rip) { ride++; if (G.sharks.some((s) => s.state === 'stalk' || s.state === 'charge')) hunted++; } if (P.pos.z < -450) { end = k / 60; break; } if (k % 300 === 0) await new Promise((r) => setTimeout(r, 0)); }
      out.push({ i: c.i, off, ride: +(ride / 60).toFixed(1), end: +end.toFixed(1), x: Math.round(P.pos.x), z: Math.round(P.pos.z), hunted: +(hunted / 60).toFixed(1) });
    }
    // and whoever steers out of it is let go
    const c = X[1], s = c.samples[80]; T.put(s.x, s.y, s.z, 0.31, Math.atan2(c.tangents[80].x, c.tangents[80].z)); T.fresh(); for (let k = 0; k < 90; k++) { P.breath = 1; G.input.keys.add('KeyW'); T.step(); } const was = !!G.currents.rip; for (let k = 0; k < 150; k++) { P.breath = 1; G.input.keys.add('KeyW'); if (k < 70) G.input.keys.add('KeyA'); else G.input.keys.delete('KeyA'); T.step(); }
    G.sys.sharks = false; G.input.keys.clear(); return { out, was, free: !G.currents.rip };
  });
  rows(r.out.map((x) => [JSON.stringify(x)]));
  check('holding W alone each rip takes her all the way to the weed line', r.out.every((x) => x.end > 0), `${r.out.filter((x) => x.end > 0).length} of ${r.out.length}, in ${Math.min(...r.out.map((x) => x.end))} to ${Math.max(...r.out.map((x) => x.end))} s ${JSON.stringify(r.out.filter((x) => !x.end).slice(0, 3))}`);
  check('nothing hunts her while it has her', r.out.every((x) => x.hunted < 0.5), JSON.stringify(r.out.map((x) => x.hunted)));
  check('steering out of it she is let go', r.was && r.free, JSON.stringify([r.was, r.free]));
}
if (on('shut')) {
  // at the ship with the open Gulf still shut to her
  const r = await p.evaluate(async () => {
    const G = game, P = G.player, W = G.parts.way, C = G.chapter, o = { said: [], banners: [] }, obj = () => T.goal, toast = G.ui.toast, banner = G.ui.banner; G.ui.toast = (x, k) => { o.said.push(x); return toast.call(G.ui, x, k); }; G.ui.banner = (x, y) => { o.banners.push(x); return banner.call(G.ui, x, y); };
    T.put(56, -16, -630, 0.4); T.fresh(); C.waters = 2; C.trenchSeen = true; C.visited = new Set([1, 2]); C.t = 60; const hold = () => { P.growth = 0.4; P.breath = 1; P.health = P.maxHealth; P.invuln = 1; };
    for (let k = 0; k < 60 * 30 && !C.ship; k++) { hold(); T.hands(() => -24); T.step(); if (k % 300 === 0) await new Promise((r) => setTimeout(r, 0)); }
    o.ship = C.ship; for (let k = 0; k < 40; k++) { hold(); T.step(); } o.goal = obj(); let t = 0; T.put(64, -18, -690, 0.4); for (let k = 0; k < 60 * 20; k++) { hold(); P.aimYaw = Math.PI; P.aimPitch = 0; G.input.keys.add('KeyW'); T.step(); if (W.now && W.now.meal && !t) { t = k / 60; o.after = obj(); } if (k % 300 === 0) await new Promise((r) => setTimeout(r, 0)); }
    G.input.keys.clear(); o.meal = +t.toFixed(1); o.z = Math.round(P.pos.z); G.ui.toast = toast; G.ui.banner = banner; o.grow = o.said.filter((x) => /Grow to/.test(x)).length; return o;
  });
  check('too small for the open Gulf: at the ship she is told to look around or eat', r.ship && /eat to grow/.test(r.goal), `"${r.goal}"`);
  check('a little way past it she is shown a meal', r.meal > 0 && r.meal < 12 && /Eat/.test(r.after), `after ${r.meal} s, "${r.after}"`);
  check('and its border neither greets her with a banner nor nags', !r.banners.some((x) => /Gulf/.test(x)) && r.grow <= 2, `${r.banners.join(' / ') || 'no banner'}, told to grow ${r.grow} times in 20 s`);
}
if (on('river')) {
  // the river of jellyfish runs down in the trench: from above she is told to dive for it
  const r = await p.evaluate(async () => {
    const G = game, P = G.player, W = G.parts.way, C = G.chapter, o = {}, obj = () => T.goal; const go = (y) => { T.put(-20, y, -578, 0.4); T.fresh(); C.waters = 2; C.trenchSeen = true; C.t = 60; C.inRiver = false; for (let k = 0; k < 200; k++) { P.growth = 0.4; P.breath = 1; P.vel.set(0, 0, 0); T.step(); } return { id: W.now && W.now.id, l: T.see().l, up: T.see().up, goal: obj() }; };
    o.high = go(-7); o.low = go(T.ground(-20, -578) + 4); return o;
  });
  check('from above the river the needle says below, and the line says dive', r.high.id === 'river' && /below/.test(r.high.l) && r.high.up < 0 && /^Dive/.test(r.high.goal), JSON.stringify(r.high));
  check('down in it neither', r.low.id === 'river' && !/below/.test(r.low.l) && !r.low.up && /^Follow/.test(r.low.goal), JSON.stringify(r.low));
}
if (on('blue')) {
  // the open Gulf, by the needle alone: she sees something of it, and the drop is named before she is grown
  const r = await p.evaluate(async () => {
    const G = game, P = G.player, W = G.parts.way, C = G.chapter, o = {}, go = G.goto; G.goto = () => {}; T.put(10, -12, -735, 0.55); T.fresh(); C.waters = 3; C.trenchSeen = C.shipDone = true; let far = 0;
    for (let k = 0; k < 60 * 200; k++) { T.hands((s) => (/drop/i.test(s.l) ? -14 : Math.max(T.ground(P.pos.x, P.pos.z) + 3, -12))); T.step(); far = Math.min(far, P.pos.z); if (!o.big && P.growth >= C.deepGate) { o.big = +(k / 60).toFixed(1); o.z = Math.round(far); } if (!o.drop && W.now && W.now.id === 'drop') { o.drop = +(k / 60).toFixed(1); o.g = +P.growth.toFixed(2); } if (P.pos.z < -1040 || P.growth >= 0.999) { o.end = +(k / 60).toFixed(1); break; } if (k % 300 === 0) await new Promise((r) => setTimeout(r, 0)); }
    o.last = [Math.round(P.pos.z), +P.growth.toFixed(2)];
    // meals on her way to it do not make her grown
    G.grow(0.6, 1); o.kept = +P.growth.toFixed(2); G.goto = go; G.input.keys.clear(); return o;
  });
  check('in the open Gulf the meals lead her out through the blue', r.z < -815 && (-735 - r.z) / r.big > 2.6, `at z ${r.z} by the time she is large enough for the drop, after ${r.big} s: ${((-735 - r.z) / r.big).toFixed(1)} units outward a second`); // (outward, not to and fro. How far she is by then depends on how quickly she eats)
  check('and the drop is named at once', r.drop > 0 && r.drop - r.big < 8 && r.g < 0.9, `${(r.drop - r.big).toFixed(1)} s later, growth ${r.g}`);
  check('on her way there she does not outgrow it', r.last[0] < -1030 && r.last[1] < 0.99 && r.kept < 0.99, JSON.stringify(r));
}
if (on('mind')) {
  // what somebody does who does not do as she is told: turns away and comes back, takes her hands off the keys, swims past the ship
  const r = await p.evaluate(async () => {
    const G = game, P = G.player, W = G.parts.way, C = G.chapter, o = {}, rest = () => new Promise((r) => setTimeout(r, 0)), id = () => (W.now ? W.now.id : '');
    const swim = async (s, fn, stop) => { for (let k = 0; k < s * 60; k++) { fn(k); T.step(); if (stop && stop(k)) return k / 60; if (k % 300 === 0) await rest(); } return s; };
    const setGlow = () => { T.put(0, -10, -452, 0.45); T.fresh(); C.waters = 2; C.weedMeals = 3; C.weedT = 40; };
    const hold = (g) => { P.growth = g; P.breath = 1; P.health = P.maxHealth; P.invuln = 1; };
    // 1: 30 s the other way, and back
    setGlow(); await swim(10, () => { hold(0.45); T.hands(); }, () => id() === 'glow'); const far0 = W.now.d;
    await swim(30, () => { hold(0.45); T.hands(() => -9); P.aimYaw = P.yaw + Math.max(-0.5, Math.min(0.5, T.wrap(Math.PI - 0.02 - T.see().a))); }); const far1 = W.now ? W.now.d : -1;
    o.back = +(await swim(90, () => { hold(0.45); T.hands(() => -12); }, () => C.trenchSeen || id() !== 'glow')).toFixed(1); o.backSeen = C.trenchSeen; o.far = [Math.round(far0), Math.round(far1)];
    // 2: 60 s the other way: it is let be, she eats, and is told of it again
    setGlow(); await swim(10, () => { hold(0.45); T.hands(); }, () => id() === 'glow');
    o.gone = +(await swim(70, () => { hold(0.45); T.hands(() => -9); P.aimYaw = P.yaw + Math.max(-0.5, Math.min(0.5, T.wrap(Math.PI - 0.02 - T.see().a))); }, () => id() !== 'glow')).toFixed(1);
    o.again = +(await swim(90, () => { hold(0.45); T.hands(); }, () => id() === 'glow')).toFixed(1); o.againId = id();
    // 3: hands off the keys for 40 s: the same thing is shown all the time
    T.put(0, -8, -112, 0.2); T.fresh(); for (let i = 0; i < 60; i++) { hold(0.2); T.step(); } let ch = 0, k0 = W.now && W.now.key; await swim(40, () => { G.input.keys.clear(); hold(0.2); }, () => { const k = W.now && W.now.key; if (k !== k0) { ch++; k0 = k; } return false; }); o.idle = ch;
    // 4: 20 s of rest beside the rip, then on: still the rip. And let be for good, it is shown again later
    const c = G.currents.list.filter((c) => c.rip)[1], s = c.samples[14]; T.put(s.x + 24, s.y, s.z + 24, 0.31); T.fresh(); await swim(3, () => hold(0.31)); o.rip0 = id(); await swim(20, () => { G.input.keys.clear(); hold(0.31); }); o.rip1 = id();
    C.ripRest = 0.5; W.drop('rip'); await swim(0.4, () => { hold(0.31); P.vel.set(0, 0, 0); }); o.rip2 = id(); await swim(6, () => { hold(0.31); P.vel.set(0, 0, 0); G.input.keys.clear(); }); o.rip3 = id();
    // 5: grown out of the weed, on her way to the open Gulf past the ship she knows already: the compass stays
    T.put(64, -14, -600, 0.55); T.fresh(); C.waters = 2; C.trenchSeen = true; C.shipDone = true; let hid = 0; await swim(26, () => { hold(0.55); T.hands(() => -14); }, () => { if (P.pos.z < -625 && T.see().hidden) hid++; return P.pos.z < -735; }); o.past = [hid, Math.round(P.pos.z)];
    // 6: two meals short at the ship: they are not a long way back
    T.put(64, -14, -700, 0.47); T.fresh(); C.waters = 2; C.trenchSeen = C.shipDone = true; let worst = 0; await swim(20, () => { hold(0.47); P.vel.set(0, 0, 0); G.input.keys.clear(); }, () => { if (W.now && W.now.meal && W.now.shownT > 0.5) worst = Math.max(worst, W.now.d); return false; }); o.meal = Math.round(worst);
    G.input.keys.clear(); return o;
  });
  check('she turns away from the glow for half a minute and comes back: it is still what she is led to', r.backSeen, `from ${r.far[0]} to ${r.far[1]} units away, there after ${r.back} s`);
  check('and let be for good it is named again after a few more meals', r.gone < 65 && r.againId === 'glow', `let be after ${r.gone} s, again ${r.again} s later`);
  check('nobody touches the keys for 40 s: what is shown stays', r.idle === 0, `${r.idle} changes`);
  check('a rest beside the rip does not lose it, and let be it comes back', r.rip0 === 'rip' && r.rip1 === 'rip' && r.rip2 === 'on' && r.rip3 === 'rip', JSON.stringify([r.rip0, r.rip1, r.rip2, r.rip3]));
  check('past the ship on the way to the next waters the compass stays', r.past[0] < 30, `hidden for ${r.past[0]} frames, she came to z ${r.past[1]}`);
  check('two meals short at the ship: they lie near her', r.meal > 0 && r.meal < 70, `${r.meal} units at most`);
}
if (on('say')) {
  // the method for the others: offer, drop, rest, ranks, patience, the old compass calls
  const r = await p.evaluate(() => {
    const G = game, P = G.player, W = G.parts.way, C = G.chapter, out = []; T.put(0, -8, -150, 0.2); T.fresh(); const go = (s) => { for (let i = 0; i < s * 60; i++) { P.vel.set(0, 0, 0); P.breath = 1; T.step(); } };
    const spot = P.pos.clone().add({ x: 30, y: 0, z: 0 }); go(2); out.push(['a meal first', W.now && W.now.id, T.see().l]);
    W.offer('spot', { pos: spot, label: 'The gathering', rank: 2, patience: 1e9 }); go(1); out.push(['a place waits for the meal in hand', W.now.id]);
    W.now.key.alive = false; go(1.2); out.push(['then it is shown', W.now.id, T.see().l]);
    W.offer('help', { pos: spot, label: 'Help', rank: 3, patience: 1e9 }); go(0.6); out.push(['help at once', W.now.id, T.see().l]); W.drop('help'); go(1); out.push(['and back', W.now.id, T.see().l]);
    for (let i = 0; i < 60; i++) { W.rest(); P.vel.set(0, 0, 0); T.step(); } out.push(['at rest nothing is shown', T.see().hidden]); go(1); out.push(['and after it as before', W.now.id, T.see().l]);
    W.drop('spot'); go(0.8); out.push(['dropped', W.now && W.now.id]);
    return out;
  });
  rows(r); const v = r.map((x) => x[1]);
  check('others can offer a place, help comes first, rest hides it all', JSON.stringify(v) === JSON.stringify(['food', 'food', 'spot', 'help', 'spot', true, 'spot', 'food']), JSON.stringify(r));
}
if (on('deep')) {
  const r = await p.evaluate(async () => {
    const G = game, P = G.player, W = G.parts.way, C = G.chapter; T.put(0, -20, -900, 0.8); T.fresh(); C.waters = 3; let seen = '', l = '', b0 = 0;
    for (let k = 0; k < 60 * 30; k++) { T.hands(() => -20); P.growth = 0.8; T.step(); if (W.now && W.now.id === 'drop' && !seen) { seen = (k / 60).toFixed(1); } if (seen && T.see().k > 0.9) l = T.see().l; if (seen && k / 60 > +seen + 3) break; if (k % 300 === 0) await new Promise((r) => setTimeout(r, 0)); }
    // (she swims, only not there: with no key held its patience does not run)
    let gone = 0; for (let k = 0; k < 60 * 40; k++) { P.vel.set(0, 0, 0); P.growth = 0.8; P.breath = 1; G.input.keys.clear(); G.input.keys.add('KeyW'); T.step(); if (!gone && !(W.now && W.now.id === 'drop')) gone = k / 60; if (k % 300 === 0) await new Promise((r) => setTimeout(r, 0)); }
    return { seen, l, gone, now: W.now && W.now.id };
  });
  check('the drop calls once she is large enough, and lets her be', !!r.seen && /drop/i.test(r.l) && r.gone > 20 && r.gone < 32 && r.now !== 'drop', JSON.stringify(r));
}
if (on('whole')) {
  // from the reef to fully grown, steered by the compass: how long each part of the chapter lasts
  const r = await p.evaluate(async () => {
    const G = game, P = G.player, W = G.parts.way, C = G.chapter, at = {}, seen = []; G.sys.sharks = false; T.put(0, -8, -100, 0); T.fresh(); C.ghost.state = 'none'; C.t = 0; let t = 0, was = '', meals = G.stats.eaten, held = 0;
    const deep = (s) => { const g = T.ground(P.pos.x, P.pos.z), m = parseInt((/(\d+) m/.exec(s.l) || [0, 99])[1], 10); return /glow/.test(s.l) ? (m < 65 ? g + 3 : -12) : /wreck/.test(s.l) ? Math.max(g + 3, -27) : /drop/i.test(s.l) ? -14 : Math.max(g + 3, -8); };
    const go = G.goto; G.goto = () => {}; for (let k = 0; k < 60 * 900 && P.growth < 0.999; k++) {
      const s = T.hands(deep); if (s.hidden && C.ship) { P.aimYaw = P.yaw + 0.02; held += 1 / 60; if (held > 8) { P.placeAt(new T.V(20, -10, -690), Math.PI, 'swim'); held = -99; } } T.step(); t = k / 60; const g = P.growth;
      for (const [n, v] of [['juvenile', 0.25], ['out of the reef', 0.3], ['out of the weed', 0.55], ['large enough for the drop', C.deepGate], ['grown', 0.999]]) if (g >= v - 0.001 && !at[n]) at[n] = Math.round(t);
      const id = W.now ? W.now.id : ''; if (id && id !== was && id !== 'food') seen.push(`${id} ${Math.round(t)}`); if (id) was = id; if (k % 300 === 0) await new Promise((r) => setTimeout(r, 0));
    }
    G.goto = go; G.input.keys.clear(); return { t, at, seen, meals: G.stats.eaten - meals };
  });
  check('a whole growing up by the compass alone', r.at.grown > 0, `${JSON.stringify(r.at)}, ${r.meals} meals  ·  ${r.seen.join(' > ')}`);
}
await p.evaluate(() => { game.paused = false; });
check('no page errors', !errs.length, errs.slice(0, 3).join(' | ')); console.log(failed ? `${failed} FAILED` : 'ALL PASS'); process.exit(failed ? 1 : 0);
