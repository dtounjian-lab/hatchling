// The four wheeler and the skimboarders. Steps the beach by hand, faster than real time, and says what it found; ends with an error if something is not so.
//   node tools/turn.mjs node tools/traffic-test.mjs --base http://localhost:5184 [--q low,high] [--runs 120]
// When they come and how much warning there is; whether a rut ever lies ahead of the axle that makes it; how often somebody is hit who
// never looks, and who listens; that a hit goes through the one door (safe, shield, caught, and what happens if nobody catches her).
import { launch, args } from './pace.mjs';
// With --room url (a room server: npx wrangler dev -c wrangler.next.jsonc --port 5194) two windows are compared instead.
const base = args.base || 'http://localhost:4173', runs = +(args.runs || 120);
let bad = 0; const ok = (is, what) => { if (!is) bad++; console.log(`${is ? 'ok  ' : 'NOT '} ${what}`); };
if (args.room) {
  const room = 'traf' + Math.random().toString(36).slice(2, 8), W = [], wait = (ms) => new Promise((r) => setTimeout(r, ms));
  for (const id of ['alpha', 'bravo']) { const b = await launch(), p = await b.newPage(); await p.setViewport({ width: 640, height: 400 }); W.push({ b, p }); await p.goto(`${args.room}/?ch=1&nolock&mute&q=low&room=${room}&pid=${id}&begin=midday`, { waitUntil: 'load' }); }
  for (const w of W) await w.p.waitForFunction(() => window.game && game.state === 'play' && game.chapter && !game.frozen && game.net.status === 'open' && game.parts.traffic.quad, { timeout: 240000 });
  await wait(5000);
  // each window writes down where it has the machine and the people, by the clock on this one computer
  for (const w of W) await w.p.evaluate(() => { const G = game, V = G.parts.traffic; G.player.invuln = 999; G.player.placeAt(G.player.pos.clone().set(G.net.isHost ? -4 : 4, 0, 40), Math.PI, 'land'); window.log = { q: [], f: [] }; const u = V.update.bind(V); V.update = (dt) => { u(dt); G.player.invuln = 999; const t = Date.now(), Q = V.quad.state, F = V.folk.state[0]; if (Q.active) log.q.push([t, Q.pos.x, Q.pos.z]); if (F.active) log.f.push([t, F.pos.x, F.pos.z]); }; });
  const lead = await W[0].p.evaluate(() => game.net.isHost) ? 0 : 1, A = W[lead], B = W[1 - lead];
  await A.p.evaluate(() => { const V = game.parts.traffic; V.nextDrive = game.time + 0.2; V.nextSkim = 1e9; V.say('skim', { n: ++V.n, t0: game.time, x: -27, z: 3.2, dir: 1, count: 2, seed: 7 }); }); await wait(12000);
  const la = await A.p.evaluate(() => log), lb = await B.p.evaluate(() => log);
  const far = (a, b) => { let worst = 0, n = 0, sum = 0, j = 0; for (const [t, x, z] of a) { while (j < b.length - 1 && b[j + 1][0] < t) j++; const p = b[j], q = b[j + 1]; if (!q || p[0] > t || q[0] - p[0] > 200) continue; const k = (t - p[0]) / Math.max(1, q[0] - p[0]), d = Math.hypot(p[1] + (q[1] - p[1]) * k - x, p[2] + (q[2] - p[2]) * k - z); worst = Math.max(worst, d); sum += d; n++; } return { n, worst, mean: sum / Math.max(1, n) }; };
  const Q = far(la.q, lb.q), F = far(la.f, lb.f);
  ok(Q.n > 100 && Q.mean < 0.35, `both see the machine in the same place: ${Q.mean.toFixed(2)} apart in the middle, ${Q.worst.toFixed(2)} at most (${Q.n} frames; it goes 11 a second, a frame is 0.18)`); ok(F.n > 100 && F.mean < 0.2, `and the skimboarders: ${F.mean.toFixed(2)}, ${F.worst.toFixed(2)} at most (${F.n} frames)`);
  // a gull has the one, and she does not fight: the other one stands by, is late, and pulls once she is off the ground, four times a second
  await A.p.evaluate(() => { const G = game, L = G.beachLife, P = G.player, C = G.chapter, g = L.gulls[0]; G.parts.traffic.clear(); G.parts.traffic.nextDrive = G.parts.traffic.nextSkim = 1e9; C.t = -1e3; P.placeAt(P.pos.clone().set(0, 0, 40), Math.PI, 'land'); const t = C.buildTargets().find((x) => x.isPlayer && x.player === P); g.state = 'hold'; g.t = 0; g.target = g.carry = t; g.pos.set(0, P.pos.y + 0.5, 40); C.grabbed('gull', t); window.res = { from: G.time, free: 0, far: 0, high: 0, lost: false }; const pop = C.popFree; C.popFree = function (own) { res.free = G.time - res.from; res.own = own; C.popFree = pop; return pop.call(this, own); }; const u = G.parts.traffic.update; G.parts.traffic.update = function (dt) { u.call(this, dt); if (C.grab && !res.free) { res.high = Math.max(res.high, C.grab.y); res.far = Math.max(res.far, Math.hypot(P.pos.x, P.pos.z - 40)); } }; });
  await B.p.evaluate(() => { const G = game, P = G.player; P.placeAt(P.pos.clone().set(1.2, 0, 40.5), Math.PI, 'land'); P.control = true; window.pulls = 0; const o = G.players.find((p) => p.remote); window.iv = setInterval(() => { if (o.grabbed && o.pos.y - P.pos.y > 0.6) { G.input.pressed.add('Space'); pulls++; } }, 250); }); await wait(8500);
  const H = await A.p.evaluate(() => res), pulls = await B.p.evaluate(() => { clearInterval(window.iv); return pulls; }); ok(H.free > 1 && H.own && H.free < 6, `a friend pulls her down from under a gull, though she herself does nothing: free after ${H.free.toFixed(1)} s and ${pulls} pulls, ${H.high.toFixed(1)} up, no more than ${H.far.toFixed(1)} from the spot`);
  // the one who leads goes away in the middle of a pass
  await A.p.evaluate(() => { game.parts.traffic.nextDrive = game.time + 0.1; }); await wait(3500); const x0 = await B.p.evaluate(() => { const Q = game.parts.traffic.quad.state; return { on: Q.active, x: Q.pos.x, dir: Q.dir.x, t: Date.now() }; }); await A.b.close(); await wait(2500);
  const x1 = await B.p.evaluate(() => { const Q = game.parts.traffic.quad.state; return { on: Q.active, x: Q.pos.x, t: Date.now() }; }), v = (x1.x - x0.x) / ((x1.t - x0.t) / 1000) * Math.sign(x0.dir);
  ok(x0.on && x1.on && v > 9.5 && v < 12.5, `it drives on when the leader leaves: ${v.toFixed(1)} a second`);
  const led = await B.p.waitForFunction(() => game.net.isHost || !game.net.joined, { timeout: 40000 }).then(() => true, () => false); const n = await B.p.evaluate(() => { const V = game.parts.traffic; V.nextDrive = game.time + 0.3; window.log.q.length = 0; return V.n; }); await wait(17000); // (the pass that is on takes 14 s)
  ok(led && await B.p.evaluate((n) => game.parts.traffic.n > n && log.q.length > 50, n), 'and the one who stayed sends the next');
  await B.b.close(); console.log(bad ? `${bad} NOT AS IT SHOULD BE` : 'ALL WELL'); process.exit(bad ? 1 : 0);
}
for (const q of (args.q || 'low,high').split(',')) {
  const b = await launch(), p = await b.newPage(); await p.setViewport({ width: 640, height: 400 }); const errs = [];
  p.on('pageerror', (e) => errs.push(String(e).slice(0, 200))); p.on('console', (m) => { if (m.type() === 'error' && !/404/.test(m.text())) errs.push(m.text().slice(0, 200)); });
  const load = async (begin) => { await p.goto(`${base}/?ch=1&nolock&mute&fresh&q=${q}&begin=${begin}`, { waitUntil: 'load' }); await p.waitForFunction(() => window.game && game.state === 'play' && game.chapter && !game.frozen && game.warmed, { timeout: 240000 }); };
  const kit = () => p.evaluate(() => {
    const G = game, P = G.player, C = G.chapter, V = G.parts.traffic; G.paused = true; C.ready = true; C.intro = 0; window.dt = 1 / 60;
    Object.defineProperty(C, 'peace', { get: () => false, set() {}, configurable: true }); G.beachLife.update = () => {}; for (const a of G.crowd.agents) a.active = false;
    window.tick = (step) => { G.time += dt; G.skyClock.update(dt); if (step) step(); P.update(dt, G.input); V.update(dt); G.input.pressed.clear(); };
    window.fresh = (z, x = 0) => { V.clear(); V.nextDrive = V.nextSkim = 0; P.placeAt(P.pos.clone().set(x, 0, z), Math.PI, 'land'); P.control = true; P.invuln = 0; V.pace = 0; P.mercy = 0; C.dodges = 0; G.input.keys.clear(); };
  });
  console.log(`---- ${q}`); await load('moon'); await kit();

  const S = await p.evaluate(() => {
    const G = game, P = G.player, V = G.parts.traffic, T = G.tracks, Q = V.quad.state, R = { at: [], warn: [], seen: [], glow: [], ahead: -9, ruts: 0, off: 0, lights: 0, lit: 0, dark: 0, skims: 0, bad: 0, lines: [] };
    const lights = () => { let n = 0; G.scene.traverse((o) => { if (o.isLight) n++; }); return n; }; const n0 = lights();
    const rut = T.rut, drive = V.drive, quad = G.audio.quad; let loud = 0, heard = 0, seen = 0, glow = 0, near = 1e9; const sand = () => G.jellyLamps.reduce((n, l) => { const e = l.position.distanceTo(P.pos); return n + l.intensity * e ** -l.decay * Math.max(0, 1 - (e / l.distance) ** 4) ** 2 * Math.max(0, l.position.y - P.pos.y) / e; }, 0); // (what of its light falls on the sand where she lies)
    T.rut = function (x, z, yaw) { R.ruts++; const W = [Q.wheels[2], Q.wheels[3]], a = (w) => (x - w.x) * Q.dir.x + (z - w.z) * Q.dir.z + 0.86, s = (w) => Math.abs((x - w.x) * -Q.dir.z + (z - w.z) * Q.dir.x), w = s(W[0]) < s(W[1]) ? W[0] : W[1]; R.ahead = Math.max(R.ahead, a(w)); R.off = Math.max(R.off, s(w)); return rut.call(this, x, z, yaw); };
    G.audio.quad = (v) => { loud = v; }; V.drive = function (d) { R.at.push(G.time); heard = seen = glow = 0; near = 1e9; R.passing = true; R.lines.push(+V.lastLine.bad.toFixed(2)); return drive.call(this, d); };
    fresh(30, 3); const t0 = G.time; P.control = false;
    while (G.time - t0 < 900) { P.invuln = 9; tick(); const d = Math.hypot(Q.pos.x - P.pos.x, Q.pos.z - P.pos.z);
      if (Q.active) { if (!heard && loud > 0.2) heard = G.time; const k = G.jellyLamps[0].intensity; if (!seen && k > 1) seen = G.time; if (!glow && sand() > 0.1) glow = G.time; R.lit = Math.max(R.lit, k); if (d < near) near = d; else if (near < 1e8 && R.passing) { R.passing = false; R.warn.push(G.time - heard); R.seen.push(G.time - seen); R.glow.push(G.time - glow); } } else if (G.jellyLamps[0].intensity > 0) R.dark++;
      if (V.lane && !(G.skyClock.now.sunEl > -4)) R.skims++; }
    R.first = R.at[0] - t0; R.gaps = R.at.slice(1).map((t, i) => t - R.at[i]); R.lights = lights() - n0; T.rut = rut; V.drive = drive; G.audio.quad = quad; return R;
  });
  const mm = (a) => `${Math.min(...a).toFixed(1)} to ${Math.max(...a).toFixed(1)}`;
  ok(S.first > 7.9 && S.first < 8.2, `the first one sets out ${S.first.toFixed(1)} s after she may move`);
  ok(Math.min(...S.gaps) >= 30 && Math.max(...S.gaps) <= 60.5, `${S.at.length} in 15 minutes, ${mm(S.gaps)} s from one to the next`);
  ok(Math.min(...S.warn) > 4.5, `heard ${mm(S.warn)} s before it is there`); ok(Math.min(...S.seen) > 2.5, `its lamps lit ${mm(S.seen)} s before`); ok(Math.min(...S.glow) > 4, `and their light on the sand round her ${mm(S.glow)} s before`);
  // is it really to be heard? What comes out of the speakers of a laptop (nothing under 200 Hz) is measured: the machine against the surf, the wind and the music that go on beside it
  const E = await p.evaluate(async (speed, hear) => {
    const RATE = 48000, SEC = 5, T0 = 3; const run = async (what, at) => {
      const ctx = new OfflineAudioContext(2, RATE * SEC, RATE), A = new game.audio.constructor(); A.muted = false; A.init(ctx); A.out.disconnect(); let n = ctx.createGain(); A.out.connect(n);
      for (let i = 0; i < 2; i++) { const h = ctx.createBiquadFilter(); h.type = 'highpass'; h.frequency.value = 200; h.Q.value = 0.707; n.connect(h); n = h; } n.connect(ctx.destination); if (what === 'it') A.nextChord = Infinity; else A.quadPan.disconnect();
      const st = { under: 0, surf: 1, wind: 1, depth: 0, engine: 0, enginePitch: 0, rush: 0, bank: 0, mood: 'night', intensity: 0.4 }, N = SEC * 60 - 1, v = Math.max(0, 1 - at * speed / hear), near = Math.max(0, 1 - at * speed / 16);
      const go = (k) => ctx.suspend(Math.max(k / 60, k ? 128 / RATE : 0)).then(() => { A.quad(v, 1.11, 0.6, near, 1); A.update(1 / 60, st); if (what === 'it') { A.ambBus.gain.value = 0; A.musicBus.gain.value = 0; } if (k < N) go(k + 1); ctx.resume(); }); go(0);
      const buf = await ctx.startRendering(); let s = 0, c = 0; for (let q = 0; q < 2; q++) { const x = buf.getChannelData(q); for (let i = T0 * RATE; i < x.length; i++) { s += x[i] * x[i]; c++; } } return 10 * Math.log10(s / c + 1e-14); };
    const out = {}; for (const at of [5, 3.5, 2, 0.3]) out[at] = (await run('it', at)) - (await run('rest', at)); return out;
  }, 11, 72);
  ok(E[5] > -8 && E[3.5] > 1 && E[2] > 3 && E[0.3] > 5, `on a laptop, against everything else that sounds: ${Object.entries(E).sort((a, b) => b[0] - a[0]).map(([s, v]) => `${v > 0 ? '+' : ''}${v.toFixed(1)} dB ${s} s before it is there`).join(', ')}`);
  ok(S.ahead <= 0.12 && S.ruts > 500, `${S.ruts} pieces of rut, none ahead of the tire (the nearest ${S.ahead.toFixed(2)}), at most ${S.off.toFixed(2)} beside the wheel`);
  ok(S.lights === 0 && S.dark === 0 && S.lit > 5, `no light added, the lent lamps up to ${S.lit.toFixed(0)} while it is here and 0 when it is not`);
  ok(S.skims === 0, 'nobody skims by night'); console.log(`     how much of a rock its line touches at worst: ${Math.max(...S.lines)}`);
  const N = await p.evaluate(() => { // a thousand lines, as the plan asks for them: does one go through something as tall as a wheel?
    const G = game, V = G.parts.traffic, T = V.lastLine && 78, tall = [...new Set([...(G.obstacles || []), ...(G.cover || [])])].filter((o) => o && (o.h || 0) > 1 && (o.r || 0) > 0.3 && Math.abs(o.x) < 74), R = { tall: tall.length, through: 0, moved: 0, n: 0 };
    for (let i = 0; i < 1000; i++) { const at = 14 + Math.random() * 30, px = (Math.random() - 0.5) * 40, side = i % 2 ? 1 : -1, [z0, z1] = V.line(at, px, side, i % 3 ? at + 5 : null); R.n++; R.moved = Math.max(R.moved, Math.abs(V.lastLine.a - at)); if (tall.some((o) => { const k = (o.x + side * T) / (2 * side * T); return Math.abs(o.z - (z0 + (z1 - z0) * k)) < o.r + 2.2; })) R.through++; }
    return R; });
  ok(N.through === 0, `${N.n} lines past ${N.tall} tall things: ${N.through} go through one (a line is moved by ${N.moved.toFixed(1)} at most for it)`);

  const L = await p.evaluate(() => { // the words about it: once in a life, and how long before the wheels are where she is
    const G = game, P = G.player, V = G.parts.traffic, Q = V.quad.state, toast = G.ui.toast, R = { said: [], text: new Set(), again: 0 }; let at = 0;
    const prompt = G.ui.prompt; G.ui.prompt = G.ui.toast = (t) => { if (/way of the wheels/.test(t)) { R.text.add(t); if (at) R.again++; at = G.time; } };
    for (let i = 0; i < 24; i++) { fresh(20 + i, (i % 5 - 2) * 7); delete G.stats.toldWheels; at = 0; P.aimYaw = Math.PI + (i % 3 - 1); P.invuln = 60; V.nextDrive = 1e9; const dir = i % 2 ? 1 : -1; for (let k = 0; k < 2; k++) { V.say('drive', { n: ++V.n, t0: G.time, dir, z0: 20 + i, z1: 20 + i, seed: 5 }); let was = -1; for (let n = 0; n < 60 * 16; n++) { P.invuln = 60; tick(); const on = (P.pos.x - Q.pos.x) * dir; if (Q.active && was > 0 && on <= 0 && at && !k) R.said.push(G.time - at); was = Q.active ? on : -1; } } }
    G.ui.toast = toast; G.ui.prompt = prompt; return { said: R.said, again: R.again, text: [...R.text] }; });
  ok(L.said.length === 24 && Math.min(...L.said) > 4 && !L.again, `the words come ${mm(L.said)} s before the wheels, once in a life: ${L.text.join(' / ')}`);

  for (const how of ['walk', 'listen']) {
    const R = await p.evaluate((how, runs) => {
      const G = game, P = G.player, V = G.parts.traffic, Q = V.quad.state, R = { pass: 0, wheel: 0, over: 0, close: 0, board: 0, long: 0 }; const hit = V.hit, near = V.near; // (the clock runs on into the morning, and then there are boards in the wash as well: those are not wheels)
      V.hit = function (h) { R[h === 'wheel' ? 'wheel' : 'board']++; P.invuln = 0.5; }; V.near = function (h) { if (h !== 'board') R[h === 'over' ? 'over' : 'close']++; };
      for (let r = 0; r < runs; r++) { fresh(56, (Math.random() - 0.5) * 30); const t0 = G.time; let was = false;
        while (P.pos.z > 4 && G.time - t0 < 90) {
          let go = true;
          if (how === 'listen' && Q.active) { // she hears it, looks where it comes from, and waits if its line lies just before her and she would not be over it in time
            const dx = P.pos.x - Q.pos.x, on = dx * Q.dir.x, off = P.pos.z - (Q.pos.z + (Q.dir.z / Q.dir.x) * dx); if (on > -5 && on < 34) go = !(off > 0 && off < 5.5) || on / 11 > (off + 2.6) / 2; }
          G.input.keys.clear(); if (go) G.input.keys.add('KeyW'); P.aimYaw = Math.PI; tick(); if (Q.active && !was) R.pass++; was = Q.active; }
        R.long += G.time - t0; }
      V.hit = hit; V.near = near; G.input.keys.clear(); R.long /= runs; return R;
    }, how, runs);
    const pc = (n) => `${Math.round(100 * n / R.pass)}%`; const share = R.wheel / R.pass;
    ok(how === 'walk' ? share > 0.08 && share < 0.4 : share < 0.05, `${how}: ${R.pass} passes in ${runs} runs of ${R.long.toFixed(0)} s, a wheel gets her in ${pc(R.wheel)}, it goes over her in ${pc(R.over)}, close by in ${pc(R.close)} (and ${R.board} times a board, once it is morning)`);
  }

  const D = await p.evaluate(() => {
    const G = game, P = G.player, V = G.parts.traffic, B = G.parts.comb, R = {}; const run = (set, sec = 11) => { fresh(30, 0); P.control = true; if (set) set(); V.nextDrive = 1e9; V.say('drive', { n: ++V.n, t0: G.time, dir: 1, z0: 28.24, z1: 28.24, seed: 5 }); const t0 = G.time, log = []; let low = 1; while (G.time - t0 < sec) { tick(); if (V.flat && !log.length) log.push(G.time - t0); const m = P.model.group; low = Math.min(low, m.scale.y / m.scale.x); } return { hit: log[0] || 0, low, control: P.control, inv: P.invuln, flat: V.flat }; };
    const cg = G.caught, sh = B.shield, st = G.stats.caught || 0; let got = null; G.caught = undefined; delete G.caught;
    R.drop = run(); R.n = (G.stats.caught || 0) - st;
    G.caught = (w) => { got = w; return true; }; R.caught = run(null, 9); R.got = got && { how: got.how, who: got.who === P, pos: !!got.pos, by: got.by }; V.unflat(); got = null;
    B.shield = () => true; R.shield = run(); R.shieldGot = got; B.shield = sh; R.safe = run(() => { P.invuln = 60; }); R.safeGot = got; delete G.caught; if (cg) G.caught = cg; return R;
  });
  ok(D.drop.hit > 0 && D.drop.low < 0.45 && D.drop.control && D.n === 1, `nobody catches her: pressed flat at ${D.drop.hit.toFixed(1)} s (${D.drop.low.toFixed(2)} as high as wide), out again and free`);
  ok(D.got && D.got.how === 'wheel' && D.got.who && D.got.pos, `the caught screen is asked: ${JSON.stringify(D.got)}`);
  ok(!D.shieldGot && D.shield.control && !D.shield.hit, 'a shield takes it for her'); ok(!D.safeGot && !D.safe.hit, 'she who just got away is let be');

  await load('midday'); await kit();
  const K = await p.evaluate(() => {
    const G = game, P = G.player, V = G.parts.traffic, F = V.folk, R = { at: [], phases: {}, vis: [], low: 9 }, start = F.start; fresh(6, 3); const t0 = G.time; F.start = function (o) { R.at.push(G.time - t0); return start.call(this, o); };
    P.control = false; let since = 0; while (G.time - t0 < 600) { P.invuln = 9; tick(); const s = F.state[0]; if (s.active) { if (!since) since = G.time; if (s.phase === 'run' && since > 0) { R.vis.push(G.time - since); since = -1; } const o = (R.phases[s.phase] ||= [1e9, -1e9]); o[0] = Math.min(o[0], s.speed); o[1] = Math.max(o[1], s.speed); } else since = 0; }
    F.start = start;
    const cg = G.caught; // (put back after every run: without it the loop of the game trips over its own caught screen)
    const lane = (px, pz, sec) => { fresh(pz, px); V.nextSkim = V.nextDrive = 1e9; P.control = false; let how = null, got = null; const cl = G.chapter.closeCall; G.chapter.closeCall = () => { got = 'close'; }; G.caught = (w) => { how = w.how; return true; }; V.say('skim', { n: ++V.n, t0: G.time, x: 0, z: 1.5, dir: 1, count: 1, seed: 3 }); const t0 = G.time; let near = 0; const nr = V.near; V.near = () => { near++; }; while (G.time - t0 < sec) tick(); V.near = nr; V.unflat(); G.caught = cg; G.chapter.closeCall = cl; return { how, got, near }; };
    R.foot = lane(8, 1.5, 22); R.board = lane(28, 1.5, 22); R.by = lane(28, 3.7, 22); R.walk = lane(-20, 1.5, 9); R.away = lane(28, 12, 22); return R;
  });
  ok(K.at[0] > 5.5 && K.at[0] < 9, `by day the first skimboarder comes after ${K.at[0].toFixed(0)} s, ${K.at.length} in 10 minutes`); ok(Math.min(...K.vis) >= 10, `seen for ${mm(K.vis)} s before the run begins`);
  ok(K.foot.how === 'foot' && K.board.how === 'board', `in the way of the feet: ${K.foot.how}, of the board: ${K.board.how}`); ok(!K.by.how && K.by.near === 1 && !K.away.how && !K.away.near, 'beside the board: a near miss, farther up nothing'); ok(!K.walk.how && K.walk.got === 'close', 'somebody who only walks makes her tumble, no more');
  for (const how of ['walk', 'look']) { // whole runs by day, from the dunes to the water, with nobody else about
    const R = await p.evaluate((how, runs) => {
      const G = game, P = G.player, V = G.parts.traffic, F = V.folk, R = { met: 0, hit: 0, close: 0, came: 0, long: 0 }, hit = V.hit, near = V.near, plan = V.drive; V.hit = function (h) { R.hit++; done = true; }; V.near = function (h) { if (h === 'board') R.close++; }; V.drive = () => {}; let done = false;
      for (let r = 0; r < runs; r++) { fresh(56, (Math.random() - 0.5) * 16); done = false; const t0 = G.time; let met = false, came = false;
        while (!done && P.mode === 'land' && P.pos.z > -0.5 && G.time - t0 < 80) { let go = true;
          for (const s of F.state) if (s.active) { came = true; const d = Math.hypot(s.pos.x - P.pos.x, s.pos.z - P.pos.z), on = (P.pos.x - s.pos.x) * s.dir.x, off = P.pos.z - s.pos.z; if (d < 16 && /run|drop|skim/.test(s.phase)) met = true; if (how === 'look' && /ready|run|drop|skim/.test(s.phase) && on > -3 && on < 34 && off > 0.9 && off < 3.2) go = false; }
          G.input.keys.clear(); if (go) G.input.keys.add('KeyW'); P.aimYaw = Math.PI; tick(); }
        R.met += met; R.came += came; R.long += G.time - t0; }
      V.hit = hit; V.near = near; delete V.drive; void plan; G.input.keys.clear(); R.long /= runs; return R;
    }, how, Math.round(runs * 0.7));
    const n = Math.round(runs * 0.7); ok(how === 'walk' ? R.met > n * 0.6 && R.hit > n * 0.05 && R.hit < n * 0.3 : R.hit <= n * 0.04, `${how}, by day: in ${R.met} of ${n} runs somebody skims past her within 16, ${R.hit} are hit, ${R.close} close (a run is ${R.long.toFixed(0)} s)`);
  }
  console.log('     units a second: ' + Object.entries(K.phases).map(([k, v]) => `${k} ${v.map((x) => x.toFixed(1)).join('-')}`).join(' · '));
  ok(!errs.length, `no errors ${errs.slice(0, 3).join(' | ')}`); await b.close();
}
console.log(bad ? `${bad} NOT AS IT SHOULD BE` : 'ALL WELL'); process.exit(bad ? 1 : 0);
