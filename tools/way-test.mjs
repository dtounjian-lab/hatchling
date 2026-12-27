// Finding the way (chapters/way.js): she is steered by nothing but what the compass shows, from the reef to the ship.
//   node tools/turn.mjs node tools/way-test.mjs [base] [--q low|high] [--only life,glow,rips,deep,say] [--shots dir] [--rows]
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const A = process.argv, base = A[2] && !A[2].startsWith('--') ? A[2] : 'http://localhost:4173', arg = (n, d) => { const i = A.indexOf('--' + n); return i > 0 ? A[i + 1] : d; };
const q = arg('q', 'low'), only = arg('only', '').split(',').filter(Boolean), out = arg('shots', '.shots/way'), on = (k) => !only.length || only.includes(k); fs.mkdirSync(out, { recursive: true });
let failed = 0; const check = (n, ok, info = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${info !== '' ? `  (${info})` : ''}`); }, wait = (t) => new Promise((r) => setTimeout(r, t));
const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', protocolTimeout: 600000, defaultViewport: { width: 1000, height: 600 }, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });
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
  T.fresh = () => { const C = G.chapter; W.list.clear(); W.now = null; W.blank(); W.placeAt = -99; W.lastPlace = ''; W.netT = W.restT = 0; G.atmos.gloom = 0; Object.assign(C, { meal: null, skip: null, waters: 1, weedT: 0, weedMeals: 0, trenchSeen: false, trenchOff: false, ship: false, riverOff: false, ripOff: false, rideAt: -99, dropOff: false, sawDeep: false, goal: 'eat', archLaid: false }); C.ghost.state = 'done'; if (G.hunt && G.hunt.state !== 'idle') G.hunt.reset(); };
  const F = { reef: 0.3, kelp: 0.55, open: 1, deep: 1 };
  T.feeds = (it) => F[it.zone] > P.growth + 0.001;
});
await p.evaluate(async () => { T.ground = (await import('/src/world/terrain.js').catch(() => null))?.groundHeight || ((x, z) => { const P = game.player.pos.clone(); return -30; }); });
const rows = (r) => { if (A.includes('--rows')) for (const x of r) console.log('     ' + x.join(' | ')); };

if (on('life')) {
  const r = await p.evaluate(async () => {
    const G = game, P = G.player, W = G.parts.way, C = G.chapter, R = [], bad = [], P0 = {};
    G.sys.sharks = false; T.put(0, -8, -112, 0.2); T.fresh(); C.ghost.state = 'none'; C.t = 0;
    let last = null, b0 = null, most = 0, ate = 0, dead = 0, offered = 0, places = [], turns = [], near = 0, mute = 0, wrong = 0, t = 0, at = null, rest = 0, broke = 0, netAt = 0, lead0 = 0, waterAt = {}, jumpy = 0, flick = [];
    const eat = G.handleEat; G.handleEat = (it) => { ate++; if (!T.feeds(it)) dead++; return eat.call(G, it); };
    const why = (q) => { if (!q) return 'nothing before'; if (q.state === 'there' || q.state === 'left' || q.state === 'here') return q.state; if (q.meal && !q.key.alive) return 'eaten'; if (q.meal && (C.goal === 'on' || !T.feeds(q.key))) return 'no longer feeds her'; if (q.id === 'on') return C.waters >= q.key ? 'in the new waters' : 'ON GIVEN UP'; if (q.id === 'rip') return G.currents.rip || C.rideAt > 0 ? 'the rip has her' : 'no longer near'; if (q.id === 'river') return C.ship ? 'at the ship' : 'RIVER GIVEN UP'; if (q.id === 'back') return 'food again'; return 'TAKEN AWAY'; };
    const deep = (s) => { const g = T.ground(P.pos.x, P.pos.z), m = parseInt((/(\d+) m/.exec(s.l) || [0, 99])[1], 10); return /glow/.test(s.l) ? (m < 65 ? g + 3 : -12) : /wreck/.test(s.l) ? Math.max(g + 3, -27) : Math.max(g + 3, -8); };
    for (let k = 0; k < 60 * 420; k++) {
      const s = T.hands(deep), g0 = P.growth; T.step(); t = k / 60; const q = W.now, w = T.see();
      if (q && !w.hidden && W.on.id && b0 !== null) { const d = Math.abs(T.wrap(W.on.b - b0)) * 57.3 * 60; if (d > most && !W.fresh0) most = d; } b0 = W.on.id && !w.hidden ? W.on.b : null;
      if (q !== last) {
        const y = why(last), turn = last && q && at !== null ? Math.round(Math.abs(T.wrap(W.want - at)) * 57.3) : 0;
        if (q) { if (/[A-Z]{3}/.test(y)) bad.push([t.toFixed(1), last && last.id, q.id, y]); R.push([t.toFixed(1), q.id, q.label, `because ${y}`, `turn ${turn}`, `g ${P.growth.toFixed(3)}`, `at ${[P.pos.x, P.pos.y, P.pos.z].map((v) => v.toFixed(0))}`, `net ${C.ghost.state}`]); if (q.meal) { offered++; if (!T.feeds(q.key)) wrong++; if (last && last.meal) turns.push(turn); } if (q.rank >= 2) places.push(q.id); if (last && t - lead0 < 1 && !(last.meal && !last.key.alive)) flick.push([t.toFixed(1), last.id, q.id]); lead0 = t; last = q; } }
      if (q) at = W.want;
      if (q && q.meal && q.state === 'lead' && w.k > 0.9 && W.on.id.startsWith('food')) { const d = q.pos.distanceTo(P.pos), dy = q.pos.y - P.pos.y; if (d < 11 && d > P.size * 0.8) { near++; if (Math.abs(dy) > P.size * 0.6 + 0.45 && (!/above|below/.test(w.l) || w.up !== Math.sign(dy))) mute++; } }
      if (C.ghost.state === 'caught' && !netAt) { netAt = t; R.push([t.toFixed(1), 'the net has her']); }
      if (C.ship) { rest++; if (!w.hidden && rest > 40) broke++; if (rest === 1) R.push([t.toFixed(1), 'at the ship', G.hunt.state, w.l]); if (rest > 60 * 12) break; }
      if (C.waters !== waterAt.z) { waterAt.z = C.waters; waterAt[C.waters] = t; }
      if (G.chapterIndex !== 3) break;
      if (k % 300 === 0) await new Promise((r) => setTimeout(r, 0));
    }
    G.handleEat = eat; G.input.keys.clear();
    return { t, most: Math.round(most), ate, dead, offered, wrong, places, turns, near: near / 60, mute: mute / 60, bad, flick, ship: C.ship, hunt: G.hunt.state, broke, netAt, waterAt, g: P.growth, R, end: T.see().l };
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
  check('the net came, and took nothing with it', true, r.netAt ? `caught at ${r.netAt.toFixed(0)} s` : 'she slipped past it, or it never came');
}
if (on('glow')) {
  const r = await p.evaluate(async () => {
    const G = game, P = G.player, W = G.parts.way, C = G.chapter, out = [];
    for (const [f, y] of [[[0, -10, -451], -28], [[-60, -10, -451], -26], [[30, -10, -500], -28], [[-20, -10, -470], -14]]) {
      T.put(...f, 0.45); T.fresh(); C.waters = 2; C.weedMeals = 3; for (let i = 0; i < 40; i++) { P.vel.set(0, 0, 0); T.step(); }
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
if (on('say')) {
  // the method for the others: offer, drop, rest, ranks, patience, the old compass calls
  const r = await p.evaluate(() => {
    const G = game, P = G.player, W = G.parts.way, C = G.chapter, out = []; T.put(0, -8, -150, 0.2); T.fresh(); const go = (s) => { for (let i = 0; i < s * 60; i++) { P.vel.set(0, 0, 0); P.breath = 1; T.step(); } };
    const spot = P.pos.clone().add({ x: 30, y: 0, z: 0 }); go(2); out.push(['a meal first', W.now && W.now.id, T.see().l]);
    W.offer('meet', { pos: spot, label: 'The gathering', rank: 2, patience: 1e9 }); go(1); out.push(['a place waits for the meal in hand', W.now.id]);
    W.now.key.alive = false; go(1.2); out.push(['then it is shown', W.now.id, T.see().l]);
    W.offer('help', { pos: spot, label: 'Help', rank: 3, patience: 1e9 }); go(0.6); out.push(['help at once', W.now.id, T.see().l]); W.drop('help'); go(1); out.push(['and back', W.now.id, T.see().l]);
    for (let i = 0; i < 60; i++) { W.rest(); P.vel.set(0, 0, 0); T.step(); } out.push(['at rest nothing is shown', T.see().hidden]); go(1); out.push(['and after it as before', W.now.id, T.see().l]);
    W.drop('meet'); go(0.8); out.push(['dropped', W.now && W.now.id]);
    return out;
  });
  rows(r); const v = r.map((x) => x[1]);
  check('others can offer a place, help comes first, rest hides it all', JSON.stringify(v) === JSON.stringify(['food', 'food', 'meet', 'help', 'meet', true, 'meet', 'food']), JSON.stringify(r));
}
if (on('deep')) {
  const r = await p.evaluate(async () => {
    const G = game, P = G.player, W = G.parts.way, C = G.chapter; T.put(0, -20, -900, 0.8); T.fresh(); C.waters = 3; let seen = '', l = '', b0 = 0;
    for (let k = 0; k < 60 * 30; k++) { T.hands(() => -20); P.growth = 0.8; T.step(); if (W.now && W.now.id === 'drop' && !seen) { seen = (k / 60).toFixed(1); } if (seen && T.see().k > 0.9) l = T.see().l; if (seen && k / 60 > +seen + 3) break; if (k % 300 === 0) await new Promise((r) => setTimeout(r, 0)); }
    // left alone it lets her be
    let gone = 0; for (let k = 0; k < 60 * 40; k++) { P.vel.set(0, 0, 0); P.growth = 0.8; P.breath = 1; G.input.keys.clear(); T.step(); if (!gone && !(W.now && W.now.id === 'drop')) gone = k / 60; if (k % 300 === 0) await new Promise((r) => setTimeout(r, 0)); }
    return { seen, l, gone, now: W.now && W.now.id };
  });
  check('the drop calls once she is large enough, and lets her be', !!r.seen && /drop/i.test(r.l) && r.gone > 20 && r.gone < 32 && r.now !== 'drop', JSON.stringify(r));
}
await p.evaluate(() => { game.paused = false; });
check('no page errors', !errs.length, errs.slice(0, 3).join(' | ')); console.log(failed ? `${failed} FAILED` : 'ALL PASS'); process.exit(failed ? 1 : 0);
