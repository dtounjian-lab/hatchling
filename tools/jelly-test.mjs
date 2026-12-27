// Passing through jellyfish (play/jelly-ride.js): the push, the chain, the sting, and that none of it is unfair.
//   node tools/turn.mjs node tools/jelly-test.mjs [base] [--q low|high] [--shots dir]
//   node tools/turn.mjs node tools/jelly-test.mjs --room [base with a room server]     two windows, one Low and one High
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const A = process.argv, base = A.slice(2).find((a) => a.startsWith('http')) || 'http://localhost:4173', arg = (n, d) => { const i = A.indexOf('--' + n); return i > 0 ? A[i + 1] : d; }, q = arg('q', 'low'), out = arg('shots', '.shots/jelly'), room = A.includes('--room'); fs.mkdirSync(out, { recursive: true });
let failed = 0; const check = (n, ok, info = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${info !== '' ? `  (${info})` : ''}`); }, wait = (t) => new Promise((r) => setTimeout(r, t));
const errs = [], all = [], opts = { executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', protocolTimeout: 600000, defaultViewport: { width: 1000, height: 600 }, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows'] };
process.on('exit', () => { for (const b of all) try { b.process().kill(); } catch (e) { /* closed */ } });
const open = async (url) => { const b = await puppeteer.launch(opts); all.push(b); const p = await b.newPage(); p.on('pageerror', (e) => errs.push(String(e).slice(0, 300))); p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load|WebSocket/.test(m.text())) errs.push(m.text().slice(0, 300)); }); await p.goto(url); await p.waitForFunction(() => window.game && game.state === 'play' && game.chapterIndex === 3 && !game.frozen && game.parts && game.parts.jelly.garland, { timeout: 180000 }); await wait(1500); return p; };
const tools = (p) => p.evaluate(() => {
  const G = game, P = G.player, V = P.pos.constructor, J = G.jellies, R = G.parts.jelly, T = (window.T = { V, wrap: (a) => Math.atan2(Math.sin(a), Math.cos(a)) }); G.sys.sharks = false; if (G.chapter.ghost) G.chapter.ghost.state = 'done';
  T.step = (dt = 1 / 60) => { P.breath = 1; G.paused = false; G.update(dt); G.input.endFrame(); G.paused = true; };
  T.put = (x, y, z, yaw = Math.PI, pitch = 0) => { P.placeAt(new V(x, y, z), yaw, 'swim'); P.pitch = P.aimPitch = pitch; P.vel.set(0, 0, 0); P.ext.set(0, 0, 0); G.rig.snap(P); G.input.keys.clear(); };
  T.at = (s, i) => new V(s.pos[i * 3], s.pos[i * 3 + 1], s.pos[i * 3 + 2]);
  // straight through one: from so far before it, along a way
  T.through = (s, i, yaw, far = 1.6, sec = 1.5) => { const c0 = R.c, m0 = R.met.size, a = T.at(s, i); T.put(a.x - Math.sin(yaw) * far, a.y, a.z - Math.cos(yaw) * far, yaw); P.vel.set(Math.sin(yaw), 0, Math.cos(yaw)).multiplyScalar(P.maxSpeed * 0.9); const id = s.index * 1024 + i, had = R.met.get(id); for (let k = 0; k < sec * 60; k++) { const b = T.at(s, i); P.aimYaw = Math.atan2(b.x - P.pos.x, b.z - P.pos.z); G.input.keys.add('KeyW'); T.step(); if (R.met.get(id) !== had) return true; } return false; };
  T.calm = (s) => { G.input.keys.clear(); for (let k = 0; k < s * 60; k++) T.step(); };
});
if (!room) {
  const p = await open(`${base}/?nolock&mute&q=${q}&ch=3`); await tools(p);
  const r = await p.evaluate(async () => {
    const G = game, P = G.player, J = G.jellies, R = G.parts.jelly, S = R.garland, o = {}; G.paused = true; P.growth = 0.3;
    o.rings = 'rings' in J; o.kinds = J.swarms.map((s) => s.kind).join(','); const notes = J.trench.map((s) => [s.kind, ...new Set(s.note)]); o.notes = notes;
    // three in a row
    T.put(...T.at(S, 0).add(new T.V(3, 0, 3)).toArray()); T.calm(0.3); R.blank(); const free = P.maxSpeed / (P.ride || 1); o.up = []; P.dashCD = 9;
    const idx = [...Array(S.n).keys()].filter((i) => S.fade[i] > 0.9 && i % 3 === 0).slice(0, 7); let n = 0; for (const i of idx) { const b = P.pos.clone(); if (T.through(S, i, 0)) { n++; o.up.push(+(R.now).toFixed(2)); if (n === 3) { o.dash = P.dashCD <= 0.02; } } }
    o.n = n; o.c = R.c; o.top = +(P.maxSpeed / free / (P.inCurrent ? 1.55 : 1)).toFixed(2);
    // with flippers and a river on top
    P.linkBoost = 1.32; const lb = Object.getOwnPropertyDescriptor(P, 'linkBoost'); P.inCurrent = true; R.up = 1.55; R.hold = 1; R.update(1 / 600); o.most = +((P.ride * P.linkBoost * 1.55)).toFixed(2); P.linkBoost = 1; P.inCurrent = false;
    T.calm(5); o.after = [R.c, +P.ride.toFixed(2), +G.rig.wide.toFixed(1)];
    // the same one again at once
    const i0 = idx[1]; R.met.clear(); o.once = T.through(S, i0, 0); o.twice = T.through(S, i0, 0, 1.6, 1.2); T.calm(3);
    // the ones that sting
    const N = J.swarms.find((s) => s.kind === 'nettle' && !s.stream); T.put(...T.at(N, 0).add(new T.V(9, 0, 0)).toArray()); T.calm(0.5); const sting = (full) => { const a = T.at(N, 0); T.put(a.x - 1.2, a.y, a.z, Math.PI / 2); P.vel.set(P.maxSpeed, 0, 0); let had = R.restT, hit = false; for (let k = 0; k < 90 && !hit; k++) { if (full) P.health = full; G.input.keys.add('KeyW'); T.step(); if (R.restT > had + 1) hit = true; had = R.restT; } return hit; };
    P.invuln = 0; P.health = 80; R.c = 4; R.left = 2; o.stung = sting(80); o.hurt = +(80 - P.health).toFixed(1); o.slow = +P.ride.toFixed(2); o.broke = R.c; T.calm(4.5); o.back = +P.ride.toFixed(2);
    let least = 1e9; P.health = 24; for (let k = 0; k < 4; k++) { P.invuln = 0; if (P.health > 24) P.health = 24; sting(); least = Math.min(least, P.health); T.calm(4.2); } o.least = +least.toFixed(1); o.alive = P.alive;
    // and in a game nothing at all
    const pl = G.play, d = pl && Object.getOwnPropertyDescriptor(Object.getPrototypeOf(pl), 'on'); if (pl) { const was = pl.on; Object.defineProperty(pl, 'on', { value: true, configurable: true, writable: true }); const c0 = R.met.size; o.game = [R.on]; delete pl.on; if (!d) pl.on = was; }
    return o;
  });
  check('no circle is drawn any more', !r.rings);
  check('seven in a row make a chain, and each is faster', r.n >= 5 && r.c === r.n && r.up[0] === 1.18 && r.up[2] === 1.4 && r.up[4] === 1.55, `${r.n} passed, chain ${r.c}, speeds ${r.up.join(' ')}`);
  check('the third gives her dash back', r.dash === true);
  check('never faster than twice her top speed, with a river and flippers', r.most <= 2.06, `x ${r.most}`);
  check('it ends by itself', r.after[0] === 0 && r.after[1] === 1 && r.after[2] < 0.3, r.after.join(' '));
  check('the same one does not count twice', r.once && !r.twice);
  check('an orange one stings: a little health, slower for a moment, the chain is over', r.stung && Math.abs(r.hurt - 3) < 0.15 && r.slow === 0.7 && r.broke === 0 && r.back === 1, JSON.stringify([r.stung, r.hurt, r.slow, r.broke, r.back]));
  check('a sting never takes her last strength', r.least >= 20 && r.alive, `never under ${r.least}`);
  check('no orange one carries a note of the tune', r.notes.every(([k, ...n]) => (k === 'nettle' ? n.every((x) => x === -1) : n.some((x) => x >= 0))), JSON.stringify(r.notes));
  check('nothing of it in a game', r.game && r.game[0] === false);

  // what somebody gets who only lets the rip carry her, and what somebody gets who steers for them in a bloom
  const w = await p.evaluate(async () => {
    const G = game, P = G.player, J = G.jellies, R = G.parts.jelly, o = {}, best = (fn, s) => { let m = 0, n = 0, c = 0, sp = 0, t = 0; for (let k = 0; k < s * 60; k++) { fn(); T.step(); if (R.c > c) n++; c = R.c; m = Math.max(m, c); sp += P.vel.length(); t++; } G.input.keys.clear(); return { most: m, passed: n, speed: +(sp / t).toFixed(1) }; };
    const next = (kinds) => { let bd = 1e9, b = null; const f = P.forward(); for (const s of J.swarms) { if (!s.fresh || !s.active || s.K.sting) continue; for (let i = 0; i < s.n; i++) { if (s.fade[i] < 0.5) continue; const id = s.index * 1024 + i, t = R.met.get(id); if (t !== undefined && G.time - t < 7) continue; const a = T.at(s, i).sub(P.pos), d = a.length(), c = a.dot(f) / d; if (d > 16 || c < 0.3) continue; const k = d * (1.6 - c); if (k < bd) { bd = k; b = a; } } } return b; };
    P.growth = 0.3; P.invuln = 1; const rip = G.currents.list.filter((c) => c.rip)[0], s0 = rip.samples[14]; T.put(s0.x, s0.y, s0.z, Math.atan2(rip.tangents[14].x, rip.tangents[14].z)); R.blank();
    const along = (steer) => () => { let bi = 0, bd = 1e9; for (let i = 0; i < rip.samples.length; i++) { const d = rip.samples[i].distanceToSquared(P.pos); if (d < bd) { bd = d; bi = i; } } const a = rip.samples[Math.min(rip.samples.length - 1, bi + 6)].clone().sub(P.pos), b = steer && next(); const v = b || a; G.input.keys.add('KeyW'); P.aimYaw = P.yaw + Math.max(-0.5, Math.min(0.5, T.wrap(Math.atan2(v.x, v.z) - P.yaw))); P.aimPitch = Math.max(-0.6, Math.min(0.6, Math.atan2(v.y, Math.hypot(v.x, v.z)))); };
    o.carried = best(along(false), 25); T.put(s0.x, s0.y, s0.z, Math.atan2(rip.tangents[14].x, rip.tangents[14].z)); R.blank(); o.steered = best(along(true), 25);
    P.growth = 0.6; P.bounds.minZ = -1040; T.put(84, -12, -880); R.blank(); await new Promise((r) => setTimeout(r, 0)); o.bloom = best(() => { const b = next() || new T.V(84, -12, -905).sub(P.pos); G.input.keys.add('KeyW'); P.aimYaw = P.yaw + Math.max(-0.5, Math.min(0.5, T.wrap(Math.atan2(b.x, b.z) - P.yaw))); P.aimPitch = Math.max(-0.8, Math.min(0.8, Math.atan2(b.y, Math.hypot(b.x, b.z)))); }, 30);
    const t0 = performance.now(); for (let k = 0; k < 1000; k++) R.update(0); o.us = +((performance.now() - t0)).toFixed(0); return o;
  });
  check('carried by a rip she comes by some of the garland', w.carried.passed >= 3, JSON.stringify(w.carried));
  check('steering for them there makes a real chain', w.steered.most >= 5, JSON.stringify(w.steered));
  check('in a bloom of the open Gulf too', w.bloom.most >= 5, JSON.stringify(w.bloom));
  check('it costs next to nothing', w.us < 60, `${w.us} millionths of a second a frame`);
  // the count beside her, and what is said at the end of it
  const n = await p.evaluate(async () => {
    const G = game, P = G.player, R = G.parts.jelly, S = R.garland, E = document.querySelector('.jride'), o = { shown: [], said: [] }, toast = G.ui.toast; G.ui.toast = (x, k) => { o.said.push(x); return toast.call(G.ui, x, k); };
    P.growth = 0.3; P.bounds.minZ = -480; T.put(...T.at(S, 0).add(new T.V(3, 0, 3)).toArray()); T.calm(5); R.blank(); R.best = 0; R.met.clear(); o.said.length = 0;
    for (const i of [...Array(S.n).keys()].filter((i) => S.fade[i] > 0.9 && i % 3 === 0).slice(0, 4)) { T.through(S, i, 0); T.step(); o.shown.push([R.c, E.classList.contains('on') ? E.firstChild.textContent : '']); }
    const b = E.getBoundingClientRect(); o.box = [b.left, b.top, b.right, b.bottom].map(Math.round); T.calm(6); o.gone = !E.classList.contains('on'); G.ui.toast = toast; return o;
  });
  check('from the second one on she sees how many it are, and it goes with the chain', n.shown.every(([c, t]) => t === (c > 1 ? String(c) : '')) && n.gone && n.box[0] > 0 && n.box[2] < 1000 && n.box[1] > 0 && n.box[3] < 600, JSON.stringify(n));
  check('a chain of three or four is worth a word', n.said.some((x) => /in a row|longest/.test(x)), n.said.join(' / '));
  // the threads of both kinds sting as far down as they are drawn, but for the last wisp, and each kind is named for what it looks like
  const th = await p.evaluate(async () => {
    const G = game, P = G.player, J = G.jellies, R = G.parts.jelly, o = {}, toast = G.ui.toast; let said = []; G.ui.toast = (x, k) => { said.push(x); return toast.call(G.ui, x, k); }; P.growth = 0.3;
    for (const kind of ['nettle', 'manowar']) { const s = J.swarms.find((s) => s.kind === kind && !s.stream), L = { nettle: 1.067, manowar: 1.345 }[kind] * s.scale[0]; said = []; R.told = {}; P.bounds.minZ = -1040;
      const at = (part) => { T.put(...T.at(s, 0).add(new T.V(12, -3, 0)).toArray()); T.calm(1); R.restT = 0; P.invuln = 0; P.health = P.maxHealth; const a = T.at(s, 0), y = a.y - L * part; T.put(a.x - 1.6, y, a.z, Math.PI / 2); let hit = false; for (let k = 0; k < 90 && !hit; k++) { P.pos.y = y; P.aimPitch = P.pitch = 0; G.input.keys.add('KeyW'); T.step(); if (R.restT > 3) hit = true; } return hit; };
      o[kind] = { mid: at(0.4), low: at(0.75), under: at(1.3), said: said.filter((x) => /sting/i.test(x)) }; await new Promise((r) => setTimeout(r, 0)); }
    G.ui.toast = toast; return o;
  });
  for (const k in th) check(`${k}: its threads sting as they are drawn, and below them she is safe`, th[k].mid && th[k].low && !th[k].under, JSON.stringify(th[k]));
  check('each kind has its own words', /Orange/.test(th.nettle.said[0]) && /man o' war/.test(th.manowar.said[0]), JSON.stringify([th.nettle.said, th.manowar.said]));
  // pictures: before, in, and after one; the orange one as she comes near
  await p.evaluate(() => { const G = game, P = G.player, R = G.parts.jelly, S = R.garland; P.growth = 0.35; P.bounds.minZ = -480; R.blank(); const i = [...Array(S.n).keys()].find((i) => S.fade[i] > 0.9); T.put(...T.at(S, i).add(new T.V(0, 0, 8)).toArray()); T.calm(0.4); T.through(S, i, Math.PI, 2.6, 2); T.i = i; G.rig.snap(P); });
  const shot = async (n) => { await p.evaluate(() => { game.paused = false; }); await wait(50); await p.evaluate(() => { game.paused = true; }); await wait(60); await p.screenshot({ path: `${out}/${q}-${n}.jpg`, type: 'jpeg', quality: 82 }); };
  await p.evaluate(() => { T.step(); T.step(); T.step(); }); await shot('pass-0'); await p.evaluate(() => { for (let k = 0; k < 10; k++) T.step(); }); await shot('pass-1'); await p.evaluate(() => { for (let k = 0; k < 14; k++) T.step(); }); await shot('pass-2');
  await p.evaluate(() => { const G = game, P = G.player, R = G.parts.jelly, S = R.garland, L = [...Array(S.n).keys()].filter((i) => S.fade[i] > 0.9).slice(0, 5); for (const i of L) T.through(S, i, Math.PI, 2.2, 1.5); G.rig.snap(P); for (let k = 0; k < 8; k++) { G.input.keys.add('KeyW'); T.step(); } G.input.keys.clear(); }); await shot('chain-5');
  await p.evaluate(() => { const G = game, P = G.player, N = G.jellies.swarms.find((s) => s.kind === 'nettle' && !s.stream); T.put(...T.at(N, 0).add(new T.V(0, 0, 9)).toArray()); T.calm(0.5); const a = T.at(N, 0); T.put(a.x + 0.7, a.y - 0.8, a.z + 3.4, Math.PI); T.calm(1.2); G.rig.snap(P); T.step(); }); await shot('nettle');
  await p.evaluate(() => { const G = game, P = G.player, N = G.jellies.swarms.find((s) => s.kind === 'manowar'); P.bounds.minZ = -1040; T.put(...T.at(N, 0).add(new T.V(0, -3, 9)).toArray()); T.calm(0.5); const a = T.at(N, 0); T.put(a.x + 0.9, a.y - 2.6, a.z + 4.2, Math.PI, 0.25); T.calm(1.2); G.rig.snap(P); T.step(); }); await shot('manowar');
} else {
  const rm = 'jel' + Math.random().toString(36).slice(2, 8), u = (pid, sp, k) => `${base}/?nolock&mute&fresh&q=${k}&ch=3&room=${rm}&pid=${pid}&sp=${sp}`;
  const [a, b] = await Promise.all([open(u('alpha', 'loggerhead', 'low')), open(u('bravo', 'green', 'high'))]); for (const p of [a, b]) { await tools(p); await p.waitForFunction(() => game.coop.partner, { timeout: 60000 }); } await wait(1500);
  // both in the same garland, side by side. A goes through one: it gives in B's window, and B's chain grows by it
  const spot = await a.evaluate(() => { const G = game, S = G.parts.jelly.garland, i = [...Array(S.n).keys()].filter((i) => S.fade[i] > 0.9)[0], x = T.at(S, i); game.player.growth = 0.35; T.put(x.x + 4, x.y, x.z + 4); return x.toArray(); });
  await b.evaluate((x) => { game.player.growth = 0.35; T.put(x[0] - 4, x[1], x[2] + 5); }, spot); await wait(1500);
  await b.evaluate(() => { const R = game.parts.jelly, J = game.jellies, t = J.touch.bind(J); window.seen = []; J.touch = (id) => { const n = t(id); seen.push({ kind: n && n.kind, at: n && n.pos.toArray() }); return n; }; const h = R.heard.bind(R); window.heard = []; R.heard = (d) => { heard.push(d); R.c = Math.max(R.c, 2); R.left = 2; const c0 = R.c; h(d); heard[heard.length - 1].grew = R.c - c0; }; });
  const did = await a.evaluate(async () => { const G = game, P = G.player, R = G.parts.jelly, S = R.garland; let n = 0; const L = [...Array(S.n).keys()].filter((i) => S.fade[i] > 0.9).slice(0, 1); for (const i of L) { const x = T.at(S, i); T.put(x.x, x.y, x.z + 2, Math.PI); G.paused = false; const t0 = performance.now(); while (performance.now() - t0 < 2500 && !R.met.has(S.index * 1024 + i)) { const y = T.at(S, i); G.input.keys.add('KeyW'); P.aimYaw = Math.atan2(y.x - P.pos.x, y.z - P.pos.z); P.aimPitch = Math.atan2(y.y - P.pos.y, Math.hypot(y.x - P.pos.x, y.z - P.pos.z)); await new Promise((r) => setTimeout(r, 30)); } G.input.keys.clear(); if (R.met.has(S.index * 1024 + i)) n++; } return { n, c: R.c }; });
  await wait(1200); const got = await b.evaluate(() => ({ heard, seen, p: game.player.pos.toArray() }));
  const h = got.heard[0], s = got.seen[0], near = h && s ? Math.hypot(...h.p.map((v, i) => v - s.at[i])) : 99;
  check('she passes one in her window (Low)', did.n === 1, JSON.stringify(did)); check('the other window (High) hears of it, and one of the same kind gives there at the same place', !!h && !!s && s.kind === h.k && near < 2.6, `${near.toFixed(1)} units off`); check('side by side it counts for both chains', !!h && h.grew === 1, JSON.stringify(h || null));
}
check('no errors', !errs.length, errs.slice(0, 3).join(' | ')); console.log(failed ? `${failed} FAILED` : 'ALL PASS'); process.exit(failed ? 1 : 0);
