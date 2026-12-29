// What two of them have in common: one trapped turtle, one sky, one word about where the other one is. The real classes in node, seconds.
//   node tools/pair-test.mjs [--part ridley,nets,...]
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : process.argv[i + 1]; }, J = JSON.stringify; let failed = 0;
const only = arg('part', ''), part = (n) => !only || only.split(',').includes(n);
const check = (n, ok, info = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${info ? `  (${info})` : ''}`); };
const { load, two, game, any, player, vite } = await import('./stub-game.mjs'), THREE = await import('three');
const tap = (G) => Object.defineProperty(G.input, 'action', { configurable: true, get: () => { if (G.tapped) { G.tapped = false; G.tapAt = G.time; } return G.tapAt === G.time; } }); // (a tap lasts the whole frame, however often it is asked for, as in core/input.js)
const see = (T) => T.sides.forEach((G, i) => { const Q = T.sides[1 - i].player, q = G.players[1]; q.pos.copy(Q.pos); q.entangled = Q.entangled ? {} : null; });

const { Nets } = await load('/src/creatures/standingNets.js'), { NETS } = await load('/src/chapters/journey.js'), { TUNE } = await load('/src/tuning.js');
// (the standing nets as they catch, without what is drawn of them)
const hang = (G) => { const N = Object.assign(Object.create(Nets.prototype), { visible: true, group: {}, time: {}, lit: {}, nets: NETS.map((n) => ({ ...n, one: {} })) }); G.nets = N; G.boats = any('boats', { boats: [], update: () => ({ drone: 0, pitch: 0, damage: 0 }) }); G.parts.way = { offer(id, o) { this.q = o; }, drop() { this.q = null; }, rest() {} }; return G; };

if (part('ridley')) {
  const at = (G, y = -10) => { const R = G.chapter.rescue; G.player.pos.set(R.pos.x + 2.4, y, R.pos.z - 1.8); G.player.yaw = Math.atan2(-2.4, 1.8); G.player.vel.set(0, 0, 0); };
  const start = async () => { const T = two({ at: [6, 6], full: [6] }); T.sides.forEach((G) => tap(hang(G))); await T.run(1); return T; }, st = (T) => T.sides.map((G) => [G.chapter.rescue.state, G.chapter.rescue.taps]);
  { const T = await start(); let n = 0; await T.run(6, (t, s) => { at(T.ann); T.bea.player.pos.set(60, -10, -600); if (Math.floor(s * 2) > n && n < 8) { n++; T.ann.tapped = true; } });
    check('one tears her free, and she is free for both', J(st(T)) === '[["free",8],["free",8]]' && T.ann.stats.rescued === true && T.bea.stats.rescued !== true, J([st(T), T.ann.ui.toasts, T.bea.ui.toasts]));
    check('   and both know who it was', T.ann.ui.toasts.some((t) => /^You freed/.test(t)) && T.bea.ui.toasts.some((t) => /^Ann freed/.test(t)) && !/Free/.test(T.bea.ui.objective)); }
  { // from six meters off, or with her back to her, she tears nothing; right beside her and looking at her she does. And then the freed one comes past her, before her eyes
    const tries = {}; for (const [name, x, turn] of [['six meters off', 6.7, 0], ['her back to her', 2.8, Math.PI], ['beside her', 2.8, 0]]) { const T = await start(), P = T.ann.player, R = T.ann.chapter.rescue; T.bea.player.pos.set(60, -10, -600); let n = 0; await T.run(3, (t, s) => { P.pos.set(R.pos.x - x, R.pos.y, R.pos.z); P.yaw = Math.PI / 2 + turn; P.vel.set(0, 0, 0); if (n < 5) { n++; T.ann.tapped = true; } }); tries[name] = [R.taps, typeof T.ann.ui.promptText === 'string' ? T.ann.ui.promptText : '']; }
    check('she has to be right beside her, and see her, to tear the net', tries['six meters off'][0] === 0 && tries['her back to her'][0] === 0 && !tries['six meters off'][1] && tries['beside her'][0] === 5, J(tries));
    const out = []; for (const yaw of [0, 1.6, 3.1, -1.6]) { const T = await start(), P = T.ann.player, R = T.ann.chapter.rescue; T.bea.player.pos.set(60, -10, -600); let n = 0, near = 99, seen = 0, apart = 0; const f = [Math.sin(yaw), Math.cos(yaw)], p0 = [R.pos.x - f[0] * 3.4, R.pos.z - f[1] * 3.4];
      await T.run(9, () => { P.pos.set(p0[0], R.state === 'free' ? P.pos.y : R.pos.y, p0[1]); P.yaw = yaw; P.vel.set(0, 0, 0); if (n < 8) { n++; T.ann.tapped = true; } if (R.state !== 'free') return; const x = R.pos.x - P.pos.x, z = R.pos.z - P.pos.z, on = x * f[0] + z * f[1] + 6.5, side = Math.abs(x * f[1] - z * f[0]), l = Math.hypot(x, z); near = Math.min(near, l); if (on > 1 && side / on < 0.85 && l < 40) seen += 1 / 30; apart = Math.max(apart, R.pos.distanceTo(T.bea.chapter.rescue.pos)); }); out.push([yaw, +near.toFixed(1), +seen.toFixed(1), +apart.toFixed(1)]); }
    check('the freed one comes past her, and stays before her eyes for four seconds and more, whichever way she looks', out.every(([, near, seen, apart]) => near > 1.8 && near < 3.5 && seen > 4 && apart < 1), J(out)); }
  { const T = await start(); let n = 0, t0 = 0; await T.run(6, (t, s) => { T.sides.forEach((G) => at(G)); if (Math.floor(s * 2) > n) { n++; T.ann.tapped = T.bea.tapped = true; } if (!t0 && T.ann.chapter.rescue.state === 'free') t0 = s; });
    check('both pull: half the time', t0 > 1.4 && t0 < 2.4 && st(T).every((q) => q[0] === 'free') && T.sides.every((G) => G.ui.toasts.some((t) => /^Together/.test(t)) && G.stats.rescued === true), J([+t0.toFixed(1), T.ann.ui.toasts, T.bea.ui.toasts])); }
  { const T = await start(); let n = 0; await T.run(3, () => { at(T.bea); T.ann.player.pos.set(60, -10, -600); if (n < 3) { n++; T.bea.tapped = true; } }); const three = J(st(T)); await T.run(20, () => { at(T.bea); if (n < 8) { n++; T.bea.tapped = true; } }); const gone = J(st(T));
    T.bea.change(6); await T.run(1); const again = J(st(T)); check('begun by one it stands so for both, and whoever loads the game again finds her gone as she left her', /3.*3/.test(three) && /gone.*gone/.test(gone) && again === gone, J([three, gone, again])); }
  { // (the line was down: this one has done more than the one who tells of the world knows)
    const T = await start(); T.bea.chapter.rescue.taps = 5; await T.run(1); const five = J(st(T)); T.bea.chapter.loose(); await T.run(1); check('what was done while the line was down counts too', /5.*5/.test(five) && st(T).every((q) => q[0] === 'free'), J([five, st(T)])); }
}

if (part('nets')) {
  // she goes where the needle points and as deep as the words say, eight units a second, and otherwise four deep
  const follow = (G, dt, v = 8) => { const P = G.player, q = G.parts.way.q; if (!q || P.entangled) return; const dx = q.pos.x - P.pos.x, dz = q.pos.z - P.pos.z, l = Math.hypot(dx, dz) || 1, y = q.pos.y ?? -4; P.yaw = Math.atan2(dx, dz); P.pos.x += (dx / l) * v * dt; P.pos.z += (dz / l) * v * dt; P.pos.y += Math.max(-4 * dt, Math.min(4 * dt, y - P.pos.y)); };
  for (const x of [0, -70, 60, 95]) { const T = two({ at: [6, 6], full: [6] }), G = hang(T.ann), said = new Set(); hang(T.bea); G.player.pos.set(x, -4, -680); G.chapter.rescue.state = 'gone'; G.stats.nets = 0; let far = -999;
    await T.run(75, () => { follow(G, 1 / 30); far = Math.max(far, G.player.pos.z); if (G.parts.way.q) said.add(G.parts.way.q.label); }); check(`from ${x} to the side, straight after the needle: past all three nets, and none has her`, G.stats.nets === 0 && far > -110, J([G.stats.nets, G.player.pos.toArray().map(Math.round), [...said]])); }
  { const T = two({ at: [6, 6], full: [6] }), G = hang(T.ann); hang(T.bea); tap(G); G.player.pos.set(0, -5, -540); G.chapter.rescue.state = 'gone'; G.stats.nets = 0; let n = 0, out = 0;
    await T.run(14, (t, s) => { const P = G.player; P.invuln = Math.max(0, P.invuln - 1 / 30); if (P.entangled && s > 2 && n < 8) { n++; G.tapped = true; } else if (!P.entangled) P.pos.z += (n ? 5 : 8) / 30; if (n >= 8 && !P.entangled) out += 1 / 30; });
    check('free again she swims on through the hole, and the same net does not take her twice', G.stats.nets === 1 && G.player.pos.z > -500, J([G.stats.nets, G.player.pos.z.toFixed(0)]));
    G.player.pos.set(0, -5, -537); G.player.invuln = 0; await T.run(2, () => { G.player.pos.z += 2 / 30; }); check('   but it does when she comes back to it', G.stats.nets === 2); }
  { const T = two({ at: [6, 6], full: [6] }); T.sides.forEach((G) => { tap(hang(G)); G.chapter.rescue.state = 'gone'; G.stats.nets = 0; }); const [A, B] = T.sides; A.player.pos.set(0, -5, -537); B.player.pos.set(3, -5, -560);
    await T.run(12, (t, s) => { see(T); T.sides.forEach((G) => { G.player.invuln = Math.max(0, G.player.invuln - 1 / 30); }); if (s < 1) A.player.pos.z += 3 / 30; if (!B.player.entangled && B.player.pos.z < -535) B.player.pos.z += 8 / 30; });
    check('whoever swims into the net to free the other one is not caught by it', !!A.player.entangled && !B.player.entangled && B.stats.nets === 0 && A.stats.nets === 1, J([A.stats.nets, B.stats.nets]));
    A.coop.takeRescue = () => true; await T.run(1 / 30, () => see(T)); A.coop.takeRescue = () => false; await T.run(8, () => { see(T); T.sides.forEach((G) => { G.player.invuln = Math.max(0, G.player.invuln - 1 / 30); }); }); check('   nor either of them once they are out, hands off the keys', T.sides.every((G) => !G.player.entangled) && A.stats.nets === 1 && B.stats.nets === 0, J([A.stats.nets, B.stats.nets])); }
}

if (part('home')) {
  const T = two({ at: [6, 6], full: [6] }), [A, B] = T.sides; T.sides.forEach((G) => { hang(G); G.chapter.rescue.state = 'gone'; G.player.bounds = { minX: -200, maxX: 200, minZ: -740, maxZ: 8 }; }); A.player.pos.set(0, -4, -100); B.player.pos.set(0, -4, -320);
  const wall = (G, v) => { const P = G.player, z = P.pos.z + v / 30; P.pos.z = P.bounds ? Math.min(z, P.bounds.maxZ + 3) : z; }, prompt = [], line = []; let asked = 0;
  await T.run(8, (t, s) => { see(T); wall(A, 8); if (/^Press/.test(A.ui.promptText) && !asked) asked = s; }); const q = A.parts.way.q; prompt.push(A.ui.promptText); line.push(A.ui.objective);
  check('at the beach alone: at once a word for the goal, soon what E does, the needle back to the other one', /^The beach waits for you both.*Bea$/.test(line[0]) && prompt[0] === 'Press E to go ashore alone' && asked < 6 && q.label === 'Bea' && A.chapterIndex === 6, J([line, prompt, +asked.toFixed(1), q.label, A.player.pos.z]));
  check('   and she is held where the name of the place does not change', A.player.pos.z < -80 && A.player.pos.z > -96, J(A.player.pos.z));
  await T.run(14, () => { see(T); if (A.chapter.held) A.player.pos.z -= 0.6; }); check('swum back to her the way home is the way home again', A.parts.way.q.label === 'Home' && /^Swim home/.test(A.ui.objective) && !A.ui.promptText, J([A.parts.way.q.label, A.ui.objective, A.ui.promptText]));
  B.player.pos.z = -120; A.player.pos.z = -118; await T.run(9, () => { see(T); wall(A, 8); wall(B, 8); }); check('and at the beach together nobody waits', A.chapterIndex === 7 && B.chapterIndex === 7, J([A.log, B.log]));
  // she holds W before the beach for as long as the beach waits, the other one far behind: she swims about there and never stands on the spot, whichever way she came
  { const out = []; let ok = true; for (const [x, yaw] of [[0, 0], [30, 0.5], [-60, -0.6], [170, 0.2], [-185, -1.2]]) { const V = two({ at: [6, 6], full: [6] }), D = V.ann, P = D.player, at = []; V.sides.forEach((G) => { hang(G); G.chapter.rescue.state = 'gone'; }); P.bounds = { minX: -200, maxX: 200, minZ: -740, maxZ: 8 }; P.pos.set(x, -4, -110); P.yaw = P.aimYaw = yaw; P.pushing = true; V.bea.player.pos.set(0, -4, -420);
      await V.run(42, (t, s) => { see(V); const b = P.bounds; P.vel.set(Math.sin(P.yaw), 0, Math.cos(P.yaw)).multiplyScalar(7); P.pos.addScaledVector(P.vel, 1 / 30); P.pos.x = Math.min(b.maxX, Math.max(b.minX, P.pos.x)); P.pos.z = Math.min(b.maxZ, Math.max(b.minZ, P.pos.z)); at.push([P.pos.x, P.pos.z]); });
      let still = 0, most = 0; for (let i = 30; i < at.length; i++) { const go = Math.hypot(at[i][0] - at[i - 30][0], at[i][1] - at[i - 30][1]); still = go < 2.5 ? still + 1 / 30 : 0; most = Math.max(most, still); } out.push([x, yaw, 'on the spot at most', +most.toFixed(1), 'ends', at.at(-1).map(Math.round)]); out.at(-1).push(D.ui.promptText); if (most > 1 || D.chapterIndex !== 6 || !/^Press E/.test(D.ui.promptText)) ok = false; }
    check('holding W before the beach she comes round and swims about, and never stands on the spot', ok, J(out)); }
  const U = two({ at: [6, 6], full: [6] }), C = U.ann; U.sides.forEach((G) => { hang(G); G.chapter.rescue.state = 'gone'; }); C.player.pos.set(0, -4, -95); U.bea.player.pos.set(0, -4, -400); await U.run(12, (t, s) => { see(U); if (s > 6) C.input.pressed.add('KeyE'); }); check('E: she goes, and the other one keeps her way home', C.chapterIndex === 7 && U.bea.chapterIndex === 6, J([U.ann.log, U.bea.log])); check('   and she is told that the other one has gone ashore', U.bea.ui.toasts.some((t) => t === 'Ann has gone ashore. The beach waits for you too') && !C.ui.toasts.some((t) => /gone ashore/.test(t)), J(U.bea.ui.toasts));
}

if (part('taken')) {
  for (const [from, to, says] of [[2, 3, 'Ann is through the waves. You go on together'], [6, 7, 'Ann has reached the beach. You go on together']]) {
    const T = two({ at: [from, from] }), soft = [[], []]; T.sides.forEach((G, i) => { G.ui.soft = (t) => { if (t) soft[i].push(t); }; G.input.keys.add('KeyW'); }); T.ann.goto(to); await T.run(9);
    check(`taken along to part ${to}: the slower one is told, once, and the other one not`, T.bea.chapterIndex === to && soft[1].join() === says && !soft[0].some((t) => /together/.test(t)), J(soft)); }
}

if (part('sky')) {
  // the real worlds with the real clock of the sky and the real films, and a wire between them
  const { World } = await load('/src/net/world.js'), { SkyClock, LIGHT, skyAt } = await load('/src/world/ephemeris.js'), now = performance.now.bind(performance); let clock = 0;
  const skies = (at) => {
    const T = two({ at }), wire = []; performance.now = () => T.clock;
    T.sides.forEach((G, i) => {
      const S = (G.skyClock = new SkyClock()), F = G.passage; for (const k of ['skyStep', 'runSky', 'leaveSky']) delete F[k]; F.turnMoon = () => {}; G.shots = []; G.cuts = 0; G.boats = any('boats', { visible: false, boats: [] }); G.dolphins = { visitT: 0 }; G.whale = any('whale', { fix: null });
      G.skyfx = any('fx', { skyType: 'dusk', clouds: null, cutCube() { G.cuts++; } }); Object.assign(G.net, { isHost: !i, world: (d) => (wire.push({ to: 1 - i, at: T.clock + 60, d: JSON.parse(J(d)) }), true) });
      const W = (G.world = new World(G)); W.update = function (dt) { this.decide(T.clock); if (this.leads) { this.inbox.length = 0; if (this.role === 'lead') this.send(T.clock, G.chapterIndex); } else { for (const d of this.inbox) if (d.c === G.chapterIndex) { this.clockIn(d.k); if (d.f) this.gotAll = true; } this.inbox.length = 0; this.ease(dt, T.clock, G.chapterIndex); } };
      W.packSea = W.packCrowd = () => {}; G.chapter.packLife = null; W.need = () => wire.push({ to: 1 - i, at: T.clock + 60, need: 1 });
      G.setLight = (n) => { if (F.holdsSky) return; if (!W.follows) { S.set(LIGHT[n][0]); S.runTo(LIGHT[n][0] + 3 * 3600e3, LIGHT[n][1]); } };
      const change = G.change; G.change = (k, o) => { change(k, o); G.chapter.packLife = null; G.setLight(['hatching', 'run', 'surf', 'growing', 'gathering', 'gathering', 'journey', 'nesting'][k]); }; const [m, q] = LIGHT[['hatching', 'run', 'surf', 'growing', 'gathering', 'gathering', 'journey', 'nesting'][at[i]]]; S.set(m); S.runTo(m + 3 * 3600e3, q);
    });
    const run = (sec, each) => T.run(sec, (t, s) => { if (each) each(t, s); for (let i = 0; i < wire.length; i++) if (wire[i].at <= T.clock) { const m = wire.splice(i--, 1)[0], G = T.sides[m.to]; if (m.need) { if (G.world.role === 'lead') G.world.all = true; } else G.world.onWorld(m.d); }
      for (const G of T.sides) { G.idle = 0; G.skyClock.update(1 / 30); G.world.update(1 / 30); G.passage.skyStep(1 / 30); G.shots.push(G.skyClock.ms); } });
    return { T, run };
  };
  const el = (ms) => +skyAt(ms).sunEl.toFixed(1), most = (L) => { let m = 0; for (let i = 1; i < L.length; i++) m = Math.max(m, Math.abs(L[i] - L[i - 1])); return m / 60e3; };
  // (what turned the other one's sky: whoever leads the world goes on alone)
  for (const lead of [0, 1]) for (const [from, to] of [[6, 7], [3, 4]]) {
    const { T, run } = skies([from, from]), A = T.sides[lead], B = T.sides[1 - lead]; A.idle = B.idle = 0; await run(8); B.shots.length = 0; const before = B.skyClock.ms; A.goto(to, { alone: true }); await run(20);
    check(`one goes on alone from part ${from} to ${to} (seat ${lead}): the other one's sky goes on as it was`, A.chapterIndex === to && B.chapterIndex === from && most(B.shots) < 0.6 && B.skyClock.ms - before < 20 * 7 * 1000 && B.skyClock.ms > before, J([el(before), el(B.skyClock.ms), 'biggest step in minutes', +most(B.shots).toFixed(2), 'hers', el(A.skyClock.ms)]));
    A.shots.length = 0; await run(240); A.shots.length = 0; const hers = A.skyClock.ms; B.goto(to, { alone: true }); await run(14); const off = Math.abs(A.skyClock.ms - B.skyClock.ms) / 60e3;
    check('   and when she comes after, her film ends under the sky the other one has, which does not stir', B.chapterIndex === to && off < 0.6 && most(A.shots) < 0.6 && A.skyClock.ms - hers < 14 * 7 * 1000, J(['minutes between them', +off.toFixed(2), 'biggest step', +most(A.shots).toFixed(2), el(A.skyClock.ms), el(B.skyClock.ms)]));
  }
  { const { T, run } = skies([6, 6]); await run(5); T.ann.goto(7); await run(3); const mid = Math.abs(T.ann.skyClock.ms - T.bea.skyClock.ms) / 60e3; await run(9); check('together the one film runs in both, minute for minute', mid < 2 && Math.abs(T.ann.skyClock.ms - T.bea.skyClock.ms) < 40e3 && T.bea.chapterIndex === 7, J([+mid.toFixed(2)])); }
  performance.now = now;
}

if (part('rip')) {
  const { Currents } = await load('/src/world/currents.js'), C = new Currents(any('scene')), at = (x, z) => new THREE.Vector3(x, -6, z), of = (x, z, i) => { const r = C.ripFor(at(x, z), i); return r ? Math.round(r.z) : null; };
  check('a rip the other one has named is no goal any more once it lies behind her, 34 m short of the weed line', [[-60, 3], [40, 4], [70, 5]].every(([x, i]) => of(x, -386, i) === null), J([of(-60, -386, 3), of(40, -386, 4)]));
  check('   and still is while it runs beside her', [[-100, 3], [70, 4], [130, 5]].every(([x, i]) => of(x, -300, i) !== null) && of(70, -360, 4) !== null, J([of(-100, -300, 3), of(70, -360, 4)]));
}

if (part('meet')) {
  const { MEET, Meeting } = await load('/src/chapters/meeting.js'), T = two({ at: [3, 3] }), [A, B] = T.sides, said = []; T.sides.forEach((G) => { const C = G.chapter, m = (C.meet = new Meeting(C)), say = C.say; C.grown = true; m.on = true; m.school = { update() {}, clear() {} }; m.drive = () => {}; C.stays = () => false; C.hear = function (k) { if (k === 'waits') m.word(k); }; if (G === A) C.say = function (k, d) { if (k === 'waits') said.push(k); say.call(this, k, d); }; });
  const step = async (s, x) => T.run(s, () => { see(T); B.player.pos.set(300, -4, -500); A.player.pos.set(MEET.x + x, -6, MEET.z); A.chapter.meet.update(1 / 30); });
  await step(1.5, 36); await step(3, 48); const edge = said.length; await step(1.5, 36); await step(1, 48); check('who only touches the edge of the gathering and swims on is not said to wait there', edge === 0 && !said.length, J(said));
  await step(5, 30); check('   and who stays is, once', said.length === 1 && B.ui.toasts.filter((t) => t === 'Ann is waiting at the gathering').length === 1, J([said, B.ui.toasts]));
  const C = A.chapter, g = C.meet.g; C.goal = 'meet'; C.meet.wait = ''; g.x = A.player.pos.x + 12; g.y = -6; g.z = A.player.pos.z; const near = C.next().say; g.x += 200; const far = C.next().say; check('the five are named only where she can see them', /^Five/.test(near) && !/Five/.test(far), J([near, far]));
  C.meet.mateAt = 1; const deep = C.meet.line; C.meet.mateAt = 0; const own = C.meet.line; check('while the other one is on her way into the deep the line says so', /^Bea is on her way into the deep\. The gathering waits/.test(deep) && !/deep/.test(own), J([deep, own])); }

if (part('late')) {
  // one of them has gone on with the school, the other one comes to the meeting place later: she is set down at her side, also when the film is over, and is still there after it
  for (const seat of [0, 1]) for (const v of [0, 8]) {
    const T = two({ at: seat ? [4, 3] : [3, 4], full: [4] }), G = T.sides[seat], F = T.sides[1 - seat]; await T.run(2, () => see(T)); F.player.pos.set(-59, -20, -915); G.player.pos.set(-90, -14, -915); let t = 0, over = null; F.player.pos.z += 100 * (v ? 1 : 0); G.passage.mateT = -1e9; // (she has been there for a while)
    G.goto(4); await T.run(16, () => { t += 1 / 30; const P = G.player, Q = F.player; Q.yaw = 0.35 * Math.sin(t * 0.4); Q.vel.set(Math.sin(Q.yaw), 0, Math.cos(Q.yaw)).multiplyScalar(v); Q.pos.addScaledVector(Q.vel, 1 / 30); see(T); for (const s of T.sides) { const o = T.sides[1 - T.sides.indexOf(s)].player, r = s.players[1]; r.vel.copy(o.vel); r.yaw = o.yaw; }
      if (P.auto && P.auto.forward) P.vel.addScaledVector(P.forward(), 4 / 30); P.vel.multiplyScalar(1 - 0.6 / 30).addScaledVector(P.ext, 1 / 30); P.ext.set(0, 0, 0); P.pos.addScaledVector(P.vel, 1 / 30);
      if (G.chapterIndex === 4 && !G.passage.on) { const d = P.pos.distanceTo(Q.pos); over ??= d; } });
    check(`seat ${seat}, her friend ${v ? 'swims on' : 'waits'}: whoever comes later is at her side when the years have gone by`, G.chapterIndex === 4 && F.chapterIndex === 4 && over !== null && over < 20 && G.player.mod === 1, J([G.chapterIndex, F.chapterIndex, 'apart as the film ends', over && +over.toFixed(1)])); }
}

if (part('shark')) {
  // the tiger, three passes: she always has a mark that says where it is, words that say which way to turn, and a ring that closes as it is there
  const { edgePlace } = await load('/src/ui/edge.js'), run = async (o) => {
    const T = two({ at: [4, 4], full: [4] }); T.sides.forEach((G) => { G.sharks = [any('shark', { type: 'tiger', home: { z: -1000 }, pos: new THREE.Vector3(), fix: new THREE.Vector3(), T: { len: 4 }, yaw: 0, pitch: 0, roll: 0, pickWaypoint() {} })]; G.keys = new Set(); G.input.down = (k) => G.keys.has(k); G.ring = null; G.ui.hold = (p) => { G.ring = p; }; }); T.sides.forEach((G) => G.change(4));
    const G = T.ann, C = G.chapter, P = G.player; P.pos.set(-88, -14, -926); T.bea.player.pos.set(-300, -12, -900); await T.run(1, () => see(T)); C.say('phase', { p: 2, t: G.time }); let dark = 0, early = 0, closed = [], was = null, n = -1; const lines = new Set(), prompts = new Set();
    await T.run(60, () => { see(T); if (C.phase !== 'tiger') return; const s = C.tiger, p = C.pass, t = G.time - p.t0, a = Math.atan2(s.pos.x - P.pos.x, s.pos.z - P.pos.z), e = Math.atan2(Math.sin(a - P.yaw), Math.cos(a - P.yaw));
      if (t > -3.9 && !C.over && !s.rush) dark++; lines.add(G.ui.objective); if (G.ui.promptText) prompts.add(G.ui.promptText);
      // (she goes by the words alone: turns the way they say, and holds for as long as they say so)
      const say = G.ui.promptText || ''; if (o.follow) { if (p.n !== n) P.yaw = a + (p.n % 2 ? -2.2 : 2.2); const w = /^Turn (left|right)/.exec(say); if (w) { if ((w[1] === 'left') !== e > 0 && Math.abs(e) < 2.6) early++; P.yaw += (w[1] === 'left' ? 1 : -1) * 1.6 / 30; } } else P.yaw = a;
      const down = o.short ? t > 3.4 && t < 4.6 : /^(Hold Space|Hold on|Too soon)/.test(say); if (down && !G.keys.has('Space')) G.input.pressed.add('Space'); down ? G.keys.add('Space') : G.keys.delete('Space');
      if (p.n !== n) { n = p.n; was = 0; } if (G.ring !== null && p.met === null) was = Math.max(was, G.ring); if (p.met !== null && was !== null) { closed.push(+was.toFixed(2)); was = null; } });
    return { held: C.pass.held, tries: C.pass.tries, dark, early, closed, lines: [...lines], prompts: [...prompts], toasts: G.ui.toasts, phase: C.phase };
  };
  const a = await run({ follow: true }); check('by the words alone she turns to it and holds them together, three times', a.held === 3 && a.tries === 3 && !a.early && a.prompts.some((t) => /^Turn left/.test(t)) && a.prompts.some((t) => /^Turn right/.test(t)) && a.phase !== 'tiger', J(a)); check('   there is always a mark where it is, the ring closes as it comes, and at the end it is said that it is over', !a.dark && a.closed.every((r) => r > 0.96) && a.lines.includes('It gives up. They are safe'), J([a.dark, a.closed, a.lines]));
  const b = await run({ short: true }); check('let go of too soon: she is told so', b.held === 0 && b.prompts.some((t) => /^Too soon/.test(t)) && b.toasts.some((t) => /^Let go too soon/.test(t)) && !b.dark, J(b));
  const cam = new THREE.PerspectiveCamera(60, 1.6, 0.1, 500), at = {}, v = new THREE.Vector3(); cam.updateMatrixWorld(); let jumps = 0, last = null; for (let i = 0; i < 400; i++) { const w = Math.sin(i * 0.5) * 0.35 + Math.sin(i * 0.13) * 0.1; edgePlace(cam, v.set(Math.sin(w) * 30, 1, Math.cos(w) * 30), 0, at); if (last && Math.sign(at.x - innerWidth / 2) !== last) jumps++; last = Math.sign(at.x - innerWidth / 2); }
  check('right at her back the mark stays at its side of the picture', jumps === 0, `${jumps} jumps`); edgePlace(cam, v.set(25, 1, 15), 0, at); const r = at.x > innerWidth / 2; edgePlace(cam, v.set(-25, 1, 15), 0, at); check('   and goes over when it is well round on the other one', r && at.x < innerWidth / 2);
}

if (part('river')) {
  const { RiverRun } = await load('/src/creatures/riverRun.js'), T = two({ at: [4, 4], full: [4] }), [A, B] = T.sides; T.sides.forEach((G) => { G.chapter.river = new RiverRun(new THREE.Group()); G.parts.way = { q: null, offers: 0, offer(id, o) { if (id === 'gate') { if (!this.q || this.q.key !== o.key) this.offers++; this.q = o; } }, drop(id) { if (id === 'gate') this.q = null; }, rest() {} }; });
  await T.run(3, () => see(T)); T.ann.chapter.say('phase', { p: 1, t: T.ann.time }); const R = A.chapter.river, end = R.at(R.len - 6); await T.run(3, () => { see(T); A.player.pos.copy(R.gates[0].pos); B.player.pos.copy(R.gates[0].pos); }); const before = [A.ui.objective, A.parts.way.q && A.parts.way.q.label];
  await T.run(4, () => { see(T); A.player.pos.copy(end); B.player.pos.copy(R.gates[1].pos); }); check('through the river before the other one: she is told so, and the needle goes back to her', /Lead them through$/.test(before[0]) && A.ui.objective === 'She is through. Wait here for Bea' && A.parts.way.q && A.parts.way.q.label === 'Bea' && /Lead them/.test(B.ui.objective) && A.chapter.phase === 'river', J([before, A.ui.objective, A.parts.way.q && A.parts.way.q.label, B.ui.objective, A.chapter.phase]));
  await T.run(4, () => { see(T); A.player.pos.copy(end); B.player.pos.copy(end); }); check('   and once both are through it goes on', A.chapter.phase === 'tiger' && B.chapter.phase === 'tiger' && !A.parts.way.q, J([A.chapter.phase, B.chapter.phase])); }

if (part('dance')) {
  const { Dance, song } = await load('/src/play/rhythm.js'), { Mate } = await load('/src/chapters/mate.js'), said = [], G = any('G', { time: 0, net: { slot: 0 }, input: { keys: new Set(), tap: () => G.now, down: () => false }, ui: any('ui', { prompt: (s) => said.push(s) }), audio: any('audio', { ready: false }), particles: { bubbles: { burst: () => { G.bubbles = (G.bubbles || 0) + 1; } } } });
  const C = Object.assign(Object.create(Mate.prototype), { game: G, dance: new Dance(), close: [0.5, 0.5], hits: {}, say() {}, flare() {}, trail() {}, rings: any('rings') }), P = { mouth: new THREE.Vector3() }, word = (off, n) => { let last = '', t0 = song.notes[n].t; for (let t = t0 - 0.6; t < t0 + 0.6; t += 1 / 60) { G.time = t; G.now = Math.abs(t - t0 - off) < 0.0084; C.keys(t, P, null); if (G.time < C.askewT) last = C.askew; } C.askewT = 0; C.askew = ''; return last; };
  const got = [word(-0.4, 6), word(-0.25, 7), word(0, 8), word(0.25, 9), word(0.4, 12)]; check('a key beside the beat is told which way, one on it is not', J(got) === J(['A little too early', 'Nearly. A little early', '', 'Nearly. A little late', 'A little too late']) && G.bubbles >= 2, J([got, G.bubbles])); }

if (part('sand')) {
  const T = two({ at: [1, 1] }), [A, B] = T.sides, d = () => Math.hypot(A.player.pos.x - B.player.pos.x, A.player.pos.z - B.player.pos.z); T.sides.forEach((G) => { const P = G.player; P.mode = 'land'; P.size = 0.3; P.control = true; P.lockAnim = null; P.grabbed = null; P.landDrift = new THREE.Vector3(); G.players[1].size = 0.3; G.players[1].grabbed = null; });
  A.player.pos.set(0, 1, 0); B.player.pos.set(0.05, 1, 0.02); await T.run(3, () => { see(T); T.sides.forEach((G) => { G.players[1].mode = 'land'; const P = G.player; G.coop.asunder(P, G.players[1]); P.pos.addScaledVector(P.landDrift, 1 / 30); P.landDrift.set(0, 0, 0); }); }); check('two on the sand slide out of each other', d() > 0.22 && d() < 0.3, J(+d().toFixed(2))); }

if (part('mate')) {
  // a lens that follows as the game's own does, her own gliding, and the keys
  const setup = async () => { const T = two({ at: [5, 5], full: [5] }); T.sides.forEach((G) => { G.species = { stats: { size: 1 } }; G.school = null; G.change(5); T.wire.length = 0;
      const c = new THREE.PerspectiveCamera(60, 1000 / 600, 0.1, 900); G.camera = c; G.rig.override = null; G.rig.blend = 0; G.keys = new Set(); G.input.down = (k) => G.keys.has(k); G.toHim = []; G.said = [];
      G.parts.way = { offer(id, o) { this.q = o; }, drop() { this.q = null; }, rest() { this.q = null; } }; const say = G.chapter.say; G.chapter.say = function (k, d) { G.said.push(k); say.call(this, k, d); }; }); await T.run(12, () => drive(T)); return T; };
  const ease = (a, b, k) => a.lerp(b, k), look = new WeakMap(), drive = (T) => { see(T); T.sides.forEach((G, i) => { T.sides[1 - i].players[1].yaw = G.player.yaw; T.sides[1 - i].players[1].vel.copy(G.player.vel); const P = G.player, r = G.rig, o = r.override, dt = 1 / 30, c = G.camera; P.pos.addScaledVector(P.vel, dt);
    const p = P.pos.clone().sub(P.forward().multiplyScalar(6)).add(new THREE.Vector3(0, 1.6, 0)), l = P.pos.clone(); let f = 6, fov = 60; if (o) { r.blend += (1 - r.blend) * (1 - Math.exp(-(o.lambda ?? 2) * dt)); p.lerp(o.pos, r.blend); l.lerp(o.look, r.blend); f = o.follow; fov = o.fov; } else r.blend = 0;
    const L = look.get(G) || l.clone(); look.set(G, L); ease(c.position, p, 1 - Math.exp(-f * dt)); ease(L, l, 1 - Math.exp(-f * dt)); c.fov = fov; c.lookAt(L); c.updateMatrixWorld(); c.updateProjectionMatrix(); }); };
  const inPic = (G, m) => { const v = m.pos.clone().project(G.camera); return v.z < 1 && Math.abs(v.x) < 1 && Math.abs(v.y) < 1; };
  // she swims up to him at speed, presses as soon as the words are there, and glides on
  for (const id of ['swift', 'golden', 'rover', 'strong']) for (const seat of [0, 1]) {
    const T = await setup(), G = T.sides[seat], O = T.sides[1 - seat], C = G.chapter, P = G.player, m = C.of(id), v = new THREE.Vector3(); O.player.pos.set(C.c.x + 60, -14, C.c.z); let unseen = 0, words = 0, held = false, lost = false, away = 0;
    await T.run(40, (t, s) => { if (C.mine) return; v.copy(m.pos).sub(P.pos); const d = v.length(); if (!C.near) { P.yaw = Math.atan2(v.x, v.z); P.vel.copy(v).multiplyScalar(8.5 / d); } else P.vel.lerp(P.forward().multiplyScalar(6.5), 1 - Math.exp(-2 / 30)); // (and swims on past him, as one who came with W does)
      drive(T); if (C.near && /^Hold/.test(G.ui.promptText || '')) { words++; if (!inPic(G, C.near)) unseen++; if (!G.keys.has('Space')) { G.keys.add('Space'); G.input.pressed.add('Space'); held = true; } } if (held && !C.near && !C.mine) { lost = true; G.keys.delete('Space'); held = false; } if (held) { const h = C.near || m; away = Math.max(away, h.pos.distanceTo(O.chapter.of(h.id).pos)); } if (G.keys.has('Space') && G.input.rise) lost = 'up'; });
    check(`${id}, seat ${seat}: the words only with him in the picture, and held to the end he is hers`, C.mine && !lost && unseen === 0 && words > 0 && C.mine && O.chapter.of(C.mine.id).owner === seat && away < 3, J([C.mine && C.mine.id, 'lost', lost, 'unseen', unseen, 'of', words, 'apart', +away.toFixed(1)])); }
  // She swims up to one of them and on, as somebody who holds W does; or turns her back to him; or stops beside him. How long is his card there, is he in the picture for all of it, at whose pace, and is she free of him afterwards?
  for (const [how, ids] of [['on', ['swift', 'golden', 'rover', 'strong', 'diver', 'gentle']], ['off', ['swift', 'golden', 'strong']], ['stops', ['golden', 'gentle']], ['bends', ['golden', 'rover']]]) { const out = []; let ok = true;
    for (const id of ids) { const T = await setup(), G = T.ann, C = G.chapter, P = G.player, m = C.of(id), v = new THREE.Vector3(); T.bea.player.pos.set(C.c.x + 60, -14, C.c.z); let up = 0, unseen = 0, t0 = 0, end = 0, far = 0, who = null, saw = 0, apart = 0, yaw = 0;
      await T.run(45, (t, s) => { if (end) return; v.copy(m.pos).sub(P.pos); const h = C.near; if (h && !t0) { t0 = s; yaw = P.yaw; } if (!t0) P.yaw = Math.atan2(v.x, v.z); else if (how === 'off' && s > t0 + 3.5 && saw) P.yaw += Math.sign(Math.sin(P.yaw - Math.atan2(who.pos.x - P.pos.x, who.pos.z - P.pos.z)) || 1) * (Math.abs(P.yaw - yaw) < 2.4 ? 2 / 30 : 0); else if (how === 'bends') P.yaw = yaw + 0.5 * Math.sin((s - t0) * 0.8);
        const sp = how === 'stops' && h && P.pos.distanceTo(h.pos) < 6 ? 0 : 7.4 * (P.mod || 1); P.vel.lerp(P.forward().multiplyScalar(sp), 1 - Math.exp(-2.4 / 30)); if (!t0) P.vel.y = v.y * 0.5; else P.vel.y *= 0.9;
        drive(T); if (C.cardOf) { who = C.cardOf; saw ||= s; up += 1 / 30; if (!inPic(G, who)) unseen++; if (s > t0 + 3) { far = Math.max(far, who.pos.distanceTo(P.pos)); apart = Math.max(apart, who.pos.distanceTo(T.bea.chapter.of(who.id).pos)); } } if (t0 && !h) end = s; });
      out.push([who && who.id, 'card after', +(saw - t0).toFixed(1), 'up', +up.toFixed(1), 'gone after', end && +(end - t0).toFixed(1), 'farthest', +far.toFixed(1), 'apart', +apart.toFixed(1), unseen]); const long = how === 'off' ? 1 : how === 'stops' ? 30 : 6; if (up < long || unseen > 0 || (how === 'on' && (!end || end - t0 > 14)) || (how === 'off' && (!end || end - t0 > 6.5)) || (how === 'stops' && end) || apart > 2 || far > 9) ok = false; }
    check({ on: 'she swims on: he swims beside her, his card can be read for six seconds and more, and then she is free of him', off: 'she turns her back to him: he goes', stops: 'she stops: he stays with her for as long as she likes', bends: 'she swims in bends: he stays at her side' }[how], ok, J(out)); }
  // both of them swim up to the same one: he is with the first, at one and the same place in both windows, the other one may read his card and ask him too, and only one gets him
  { const T = await setup(), [A, B] = T.sides, v = new THREE.Vector3(), card = [0, 0]; let apart = 0, t0 = 0; await T.run(24, (t, s) => { T.sides.forEach((G, i) => { const C = G.chapter, P = G.player, m = C.of('golden'); if (C.mine) return; v.copy(m.pos).sub(P.pos); const d = v.length(); P.yaw = Math.atan2(v.x, v.z); P.vel.copy(v).multiplyScalar(d > 5 ? 6 / d : 0); if (C.cardOf === m) card[i] += 1 / 30;
      if (card[0] > 1 && card[1] > 1) { t0 ||= s; if (!G.keys.has('Space')) { G.keys.add('Space'); G.input.pressed.add('Space'); } } }); drive(T); if (A.chapter.co[0] && B.chapter.co[1] && s > 8) apart = Math.max(apart, A.chapter.of('golden').pos.distanceTo(B.chapter.of('golden').pos)); });
    const own = T.sides.map((G) => G.chapter.of('golden').owner), mine = T.sides.map((G) => G.chapter.mine && G.chapter.mine.id); check('both swim up to the same one and ask him at the same moment: he is in one place in both windows, and one of them has him', card.every((c) => c > 1) && own[0] >= 0 && own[0] === own[1] && mine.filter((q) => q === 'golden').length === 1 && apart < 2, J([card.map((c) => +c.toFixed(1)), own, mine, 'apart', +apart.toFixed(1)])); }
  // two of them beside her, changing places all the time, and she swims on slowly: whoever is on the card as the key goes down is the one she asks, whenever it goes down. Let go early she is free
  { let wrong = 0, other = 0, asked = 0, early = 0, least = 9; const at = [];
    for (let k = 0; k < 24; k++) {
      const T = await setup(), G = T.ann, C = G.chapter, P = G.player, a = C.of('strong'), b = C.of('gentle'), S = C.S; T.bea.player.pos.set(C.c.x + 60, -14, C.c.z); let card = null, t0 = 0, down = 0, up = 0, was = null, since = 0; const press = 3 + k * 0.17, short = k % 4 === 3;
      await T.run(9, (t, s) => { if (C.mine) return; P.vel.set(Math.sin(P.yaw), 0, Math.cos(P.yaw)).multiplyScalar(2);
        // (each comes nearer than the other one for a second and a half, by more than she is long)
        for (const [m, side] of [[a, 1], [b, -1]]) { const near = (Math.floor(s / 1.5) % 2 === 0) === (side > 0), r = near ? 1.6 * S : 2.5 * S; m.with = P; m.owner = -1; m.pos.set(P.pos.x + Math.cos(P.yaw) * side * r + Math.sin(P.yaw) * 3, P.pos.y, P.pos.z - Math.sin(P.yaw) * side * r + Math.cos(P.yaw) * 3); }
        drive(T); if (C.cardOf !== was) { if (was && s > 1.5) least = Math.min(least, s - since); was = C.cardOf; since = s; }
        if (!down && s > press && C.cardOf) { down = s; card = C.cardOf; G.keys.add('Space'); G.input.pressed.add('Space'); } if (down && !up && short && s > down + 0.6) { up = s; G.keys.delete('Space'); } if (down && !up && C.cardOf && C.cardOf !== card) other++; });
      if (short) { if (C.mine) early++; } else { asked++; at.push(C.mine && C.mine.id); if (C.mine !== card) wrong++; }
    }
    check('two of them changing places beside her: the one on the card as the key goes down is hers, and let go early nobody is', !wrong && !other && !early && new Set(at).size === 2, J({ wrong, 'another card while it was down': other, 'let go and chosen': early, asked, at: [...new Set(at)], 'a card stands at least': +least.toFixed(1) })); }
  { // the needle: swimming straight on, and turning
    const T = await setup(), G = T.ann, C = G.chapter, P = G.player; let n = 0, last = null; T.bea.player.pos.set(C.c.x + 60, -14, C.c.z); P.vel.set(0, 0, 0); await T.run(20, () => { drive(T); P.pos.set(C.c.x, C.c.y + 9, C.c.z); const q = G.parts.way.q; if (q && q.key !== last) { n++; last = q.key; } }); const first = last;
    const to = C.six.filter((m) => !m.met && m.id !== first); await T.run(6, () => { drive(T); P.pos.set(C.c.x, C.c.y + 9, C.c.z); const m = to[0]; P.yaw = Math.atan2(m.pos.x - P.pos.x, m.pos.z - P.pos.z); last = G.parts.way.q && G.parts.way.q.key; });
    check('the needle stays with one of them for as long as she likes, and goes over to the one she turns to', n === 1 && last !== null, J([n, first, 'turned to', to[0].id, last])); }
}

await vite.close(); console.log(failed ? `${failed} FAILED` : 'ALL PASS'); process.exit(failed ? 1 : 0);
