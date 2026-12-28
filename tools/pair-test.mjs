// What two of them have in common: one trapped turtle, one sky, one word about where the other one is. The real classes in node, seconds.
//   node tools/pair-test.mjs [--part ridley,nets,...]
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : process.argv[i + 1]; }, J = JSON.stringify; let failed = 0;
const only = arg('part', ''), part = (n) => !only || only.split(',').includes(n);
const check = (n, ok, info = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${info ? `  (${info})` : ''}`); };
const { load, two, game, any, player, vite } = await import('./stub-game.mjs'), THREE = await import('three');
const tap = (G) => Object.defineProperty(G.input, 'action', { configurable: true, get: () => { const on = G.tapped; G.tapped = false; return !!on; } });
const see = (T) => T.sides.forEach((G, i) => { const Q = T.sides[1 - i].player, q = G.players[1]; q.pos.copy(Q.pos); q.entangled = Q.entangled ? {} : null; });

const { Nets } = await load('/src/creatures/standingNets.js'), { NETS } = await load('/src/chapters/journey.js'), { TUNE } = await load('/src/tuning.js');
// (the standing nets as they catch, without what is drawn of them)
const hang = (G) => { const N = Object.assign(Object.create(Nets.prototype), { visible: true, group: {}, time: {}, lit: {}, nets: NETS.map((n) => ({ ...n, one: {} })) }); G.nets = N; G.boats = any('boats', { boats: [], update: () => ({ drone: 0, pitch: 0, damage: 0 }) }); G.parts.way = { offer(id, o) { this.q = o; }, drop() { this.q = null; }, rest() {} }; return G; };

if (part('ridley')) {
  const at = (G, y = -10) => { const R = G.chapter.rescue; G.player.pos.set(R.pos.x + 3, y, R.pos.z - 2); G.player.vel.set(0, 0, 0); };
  const start = async () => { const T = two({ at: [6, 6], full: [6] }); T.sides.forEach((G) => tap(hang(G))); await T.run(1); return T; }, st = (T) => T.sides.map((G) => [G.chapter.rescue.state, G.chapter.rescue.taps]);
  { const T = await start(); let n = 0; await T.run(6, (t, s) => { at(T.ann); T.bea.player.pos.set(60, -10, -600); if (Math.floor(s * 2) > n && n < 8) { n++; T.ann.tapped = true; } });
    check('one tears her free, and she is free for both', J(st(T)) === '[["free",8],["free",8]]' && T.ann.stats.rescued === true && T.bea.stats.rescued !== true, J([st(T), T.ann.ui.toasts, T.bea.ui.toasts]));
    check('   and both know who it was', T.ann.ui.toasts.some((t) => /^You freed/.test(t)) && T.bea.ui.toasts.some((t) => /^Ann freed/.test(t)) && !/Free/.test(T.bea.ui.objective)); }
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
  for (const x of [0, -70, 60, 95]) { const T = two({ at: [6, 6], full: [6] }), G = hang(T.ann), said = new Set(); hang(T.bea); G.player.pos.set(x, -4, -680); G.chapter.rescue.state = 'gone'; G.stats.nets = 0;
    await T.run(75, () => { follow(G, 1 / 30); if (G.parts.way.q) said.add(G.parts.way.q.label); }); check(`from ${x} to the side, straight after the needle: past all three nets, and none has her`, G.stats.nets === 0 && G.player.pos.z > -110, J([G.stats.nets, G.player.pos.toArray().map(Math.round), [...said]])); }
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
  const U = two({ at: [6, 6], full: [6] }), C = U.ann; U.sides.forEach((G) => { hang(G); G.chapter.rescue.state = 'gone'; }); C.player.pos.set(0, -4, -95); U.bea.player.pos.set(0, -4, -400); await U.run(12, (t, s) => { see(U); if (s > 6) C.input.pressed.add('KeyE'); }); check('E: she goes, and the other one keeps her way home', C.chapterIndex === 7 && U.bea.chapterIndex === 6, J([U.ann.log, U.bea.log]));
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

await vite.close(); console.log(failed ? `${failed} FAILED` : 'ALL PASS'); process.exit(failed ? 1 : 0);
