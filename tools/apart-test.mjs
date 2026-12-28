// Two who get out of step. The rule (chapters/base.js, stays): each lives her own life at her own pace. She is taken along only when she has not
// touched a key for a whole minute, or by her own wish; coming late never costs her a chapter, her mate or the father of her eggs; and whoever is ahead
// waits for nobody who is chapters behind. Whoever is really together still goes on together.
//   node tools/apart-test.mjs                                                     the real classes in node, seconds
//   node tools/apart-test.mjs --base http://localhost:8787 --part apart,again     two real windows in a room (npm run build, wrangler dev)
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : process.argv[i + 1]; };
const base = arg('base', ''), parts = arg('part', base ? 'apart,again' : 'rule').split(','), J = JSON.stringify; let failed = 0;
const check = (n, ok, info = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${info ? `  (${info})` : ''}`); };
const NAME = ['the egg', 'the beach', 'the surf', 'Growing Up', 'the Gathering', 'the dance', 'the Journey', 'the nest'];

if (parts.includes('rule')) {
  const { load, two, game, any, player, real, vite } = await import('./stub-game.mjs'), THREE = await import('three');
  const was = (G) => G.log.map((l) => l[0]).join();
  { // (two pieces of work that bring numbers under one name: the later file wins, and the other one has none. So the compass once lost its own to the Milky Way)
    const { readdirSync } = await import('node:fs'), by = {}; for (const f of readdirSync(new URL('../src/tune', import.meta.url))) for (const k of Object.keys((await load(`/src/tune/${f}`)).default)) (by[k] ||= []).push(f);
    const twice = Object.entries(by).filter(([, f]) => f.length > 1); check('no two files of numbers (src/tune) use one name', !twice.length, J(twice)); }
  // ---- one is ahead, by one, two, three chapters, and the other one comes in her own time
  for (const [ann, from, to] of [[4, 2, 3], [5, 2, 3], [6, 2, 3], [7, 2, 3], [5, 3, 4], [6, 3, 4], [7, 3, 4], [6, 4, 5], [7, 4, 5], [7, 5, 6]]) {
    const T = two({ at: [ann, from] }); T.bea.goto(to); await T.run(40);
    const own = was(T.bea) === String(to); await T.run(45); const late = T.bea.chapterIndex;
    check(`she comes to ${NAME[to]} with the other one in ${NAME[ann]}, hands in her lap: hers for forty seconds, and after a whole minute she is brought along`, own && late === ann && T.ann.chapterIndex === ann, J([T.bea.log, 'Ann', T.ann.log]));
    const U = two({ at: [ann, from] }); U.bea.goto(to); await U.run(60, () => U.bea.input.keys.add('KeyW')); U.bea.input.keys.clear(); await U.run(90);
    check('   and if she has touched a key there it is hers to the end', was(U.bea) === String(to) && U.ann.chapterIndex === ann, J([U.bea.log, 'Ann', U.ann.log]));
  }
  { // the one who sleeps through all of it is not given a new minute in every part
    const T = two({ at: [3, 3] }); T.bea.idle = 70; for (const i of [4, 5, 6, 7]) { T.ann.goto(i); await T.run(16, () => T.ann.input.keys.add('KeyW')); } check('asleep, she is taken along through every part of it', was(T.bea) === '4,5,6,7', J(T.bea.log));
  }
  // ---- really together: the same moment, also with the pause panel open
  for (const [from, to] of [[2, 3], [3, 4], [4, 5], [6, 7]]) for (const paused of [false, true]) {
    const T = two({ at: [from, from] }); T.sides.forEach((G) => G.input.keys.add('KeyW')); if (paused) T.bea.paused = true; T.ann.goto(to); await T.run(9); T.bea.paused = false; await T.run(6);
    const [a, b] = [T.ann.log[0], T.bea.log[0]]; check(`together from ${NAME[from]} to ${NAME[to]}${paused ? ', one with the pause panel open' : ''}`, a && b && a[0] === to && b[0] === to && (paused || Math.abs(a[1] - b[1]) < 0.3) && was(T.bea) === String(to), J([T.ann.log, T.bea.log]));
  }
  { // out of the dance: one who is still choosing is not fetched out of it, one who has danced goes home with her
    const T = two({ at: [5, 5] }); T.ann.goto(6); await T.run(12); check('one goes home out of the dance: the other one, who has just come and touched nothing, goes on choosing', !T.bea.log.length, J(T.bea.log));
    const C = T.bea.chapter; C.mine = C.six[0]; C.t0[1] = T.bea.time; T.bea.idle = 300; check('and once she has him she has her dance too, asleep or not', C.stays() && C.stays(6) && C.stays(5)); C.t0[1] = T.bea.time - 500; check('at the very end of it the two of them go home together', !C.stays(5) && C.stays(6));
  }
  // ---- the pause in the middle of the years
  for (const stage of ['wait', 'lead', 'open']) {
    const T = two({ at: [3, 3] }); let done = false; T.ann.player.growth = T.bea.player.growth = 0.95; T.ann.goto(4); await T.run(30, () => { if (!done && T.bea.passage.on && T.bea.passage.stage === stage) { done = true; T.bea.paused = true; } else if (done && T.bea.paused && !T.bea.passage.on) T.bea.paused = false; });
    const C = T.bea.chapter, r = T.bea.rig; check(`a pause while the years go by (${stage}): the school is with her, and the Gathering goes on`, done && T.bea.chapterIndex === 4 && !C.school.cross && C.phase === T.ann.chapter.phase && C.phase !== 'wait' && T.bea.player.growth === 1 && r.override === null && T.bea.player.control, J([C.phase, T.ann.chapter.phase, !!C.school.cross, T.bea.player.growth]));
  }
  // ---- nobody waits for one who is chapters behind
  const home = (Q) => Q.pos.z > -150, tries = async (ann, bea, name, sec, key) => { const T = two({ at: [ann, bea], room: ann }); T.ann.players[1].pos.set(0, -12, -700); let at = null; await T.run(sec, (t, s) => { if (key && s > key) T.ann.input.pressed.add('KeyE'); if (at === null && T.ann.passage.gate(name, home, 'still on her way')) { at = s; T.at = s; T.ann.goto(ann + 1); } }); T.opened = at; return T; };
  for (const [ann, bea, name] of [[6, 5, 'home'], [6, 4, 'home'], [6, 3, 'home'], [3, 2, 'meet'], [3, 0, 'meet']]) { const T = await tries(ann, bea, name, 8); check(`with the other one still in ${NAME[bea]} the way on from ${NAME[ann]} is open at once`, T.opened === 0 && T.ann.chapterIndex === ann + 1 && T.bea.chapterIndex === bea, J([T.opened, T.ann.log, T.bea.log])); }
  { const T = await tries(6, 6, 'home', 30, 14); check('on the same way home she is waited for, until a key; and then the rest of the way is still hers', T.opened > 12 && T.ann.chapterIndex === 7 && T.bea.chapterIndex === 6, J([T.opened, T.ann.log, T.bea.log])); }
  { // (whatever the game writes down on one of its parts must not bear the name of something that part can do)
    const hides = (o) => { const all = new Set(); for (let q = Object.getPrototypeOf(o); q && q !== Object.prototype; q = Object.getPrototypeOf(q)) for (const [k, d] of Object.entries(Object.getOwnPropertyDescriptors(q))) if (typeof d.value === 'function') all.add(k); return Object.keys(o).filter((k) => all.has(k) && typeof o[k] !== 'function'); };
    const T = await tries(6, 6, 'home', 30, 14), found = T.sides.flatMap((G) => [G.passage, G.coop, G.chapter].flatMap(hides)); check('behind a gate that was opened by a key every part can still do what it could', !found.length, J(found)); }
  { const T = two({ at: [7, 4] }), W = Object.create(real.World.prototype); W.net = T.ann.net; W.game = T.ann; W.mateNested = false; Object.defineProperty(W, 'partner', { value: T.ann.players[1] }); const waits = (c) => { T.ann.passage.mateAt = c; let t = 0; while (t < 400 && W.nestOpen(t)) t += 0.5; return t; }; T.ann.net.shared.ch = 7;
    check('her nest is closed: she waits for one who is on the last way home or on the beach, and for nobody who is farther back', [0, 1, 2, 3, 4, 5].every((c) => waits(c) === 0) && waits(6) > 100 && waits(7) > 100, J([0, 1, 2, 3, 4, 5, 6, 7].map(waits))); }
  { // the other one's life is told to its end
    const T = two({ at: [7, 6] }), G = T.bea; G.idle = 5; check('the other one has come to the end of her story: that does not end this one on her way home', G.chapter.stays()); G.idle = 61; check('   unless she is asleep', !G.chapter.stays());
  }
  // ---- a life carried on, and the room's welcome in the middle of it
  for (const [carried, from, want] of [[{ ch: 4 }, undefined, 4], [null, undefined, 6], [null, 3, 4]]) { const T = two({ at: [6, 3] }), G = T.bea; G.travelTo = 4; G.chapterIndex = from; if (from === undefined) G.chapter = null; G.carried = carried; G.coop.follow(6); check(`the room says "chapter 6" while ${carried ? 'a life is being carried on' : from === undefined ? 'a new life has just been begun' : 'she is between two chapters'}: ${want === 4 ? 'she goes where she was going' : 'she joins the other one'}`, G.travelTo === want, String(G.travelTo)); }
  // ---- caught, and "swim to the other one"
  const { Caught } = await load('/src/flow/caught.js');
  for (const [id, mate, want] of [[6, 5, 'here'], [4, 3, 'here'], [6, 4, 'here'], [3, 5, 5], [4, 6, 6], [3, 3, 'side'], [2, 1, 1]]) {
    const T = two({ at: [mate, id] }), G = T.bea, C = Object.create(Caught.prototype); let did = null; Object.assign(C, { game: G, id, land: id < 2, over: (h) => { did = h ? 'here' : 'over'; }, jump: () => { did = 'side'; }, revive() {}, hide() {}, near: [], who: 0, sel: 0 }); C.tile = [0, 1, 2, 3].map(() => { const e = { b: {}, span: {} }; return { e, querySelector: (k) => e[k], classList: { toggle() {} } }; }); G.goto = (i) => { did = i; };
    C.draw(); C.toMate(G.players[1]); check(`caught in ${NAME[id]} with the other one in ${NAME[mate]}: "swim to her" ${want === 'here' ? 'does not lead back' : want === 'side' ? 'is right beside her' : 'leads there'}`, did === want && (want === 'here') === /still on her way$/.test(C.tile[2].e.span.textContent), J([did, C.tile[2].e.span.textContent]));
  }
  { const T = two({ at: [5, 3] }); T.bea.player.growth = 0.4; T.bea.goto(5, { follow: true }); await T.run(12); check('small, and at the side of one who is choosing: she is grown there', T.bea.chapterIndex === 5 && T.bea.player.growth === 1, String(T.bea.player.growth)); }
  { const side = (c) => !!two({ at: [c, 3] }).bea.coop.mate3; check('growing up they share their meals and catch up with each other, side by side only', side(3) && ![0, 1, 2, 4, 5, 6, 7].some(side), J([0, 1, 2, 3, 4, 5, 6, 7].map(side))); }
  // ---- on the beach
  const beach = (slot, over = {}) => { const G = game({ chapterIndex: 7, ...over }), dims = [], holes = []; G.net = any('net', { active: slot !== null, slot: slot || 0, event() {} }); G.world = any('world', { leads: !slot, nestOpen: () => null }); G.coop = any('coop', { on: slot !== null, partner: null }); G.beach = any('beach', { lures: [], pit: {} }); G.landmarks = any('lm');
    G.parts = any('parts', { comb: null, patrol: any('patrol', { watch: any('watch', { v: { on: false, go: null }, act: '', pos: new THREE.Vector3() }), kit: any('kit', { pos: new THREE.Vector3(), other: (...a) => holes.push(a), dug: 0, fall: [], tear: any('tear', {}) }), lights: any('lights', { dim: (i) => dims.push(i), show() {}, set() {} }) }) }); G.camera = new THREE.PerspectiveCamera(60, 1.6, 0.1, 500); G.scene = any('scene'); return { G, dims, holes }; };
  for (const from of [0, 1]) {
    const { G, dims, holes } = beach(1 - from), C = (G.chapter = new real.Nesting(G)); C.enter(); C.stage = 'crawl'; G.player.pos.set(0, 1, 30); G.player.mode = 'land'; const s = C.sites[0], own = { x: 5, z: 50 };
    C.hear('hole', own, null); C.hear('dig', { id: s.id, by: 'Ann' }, from); C.hear('hole', { x: s.x, z: s.z }, from); C.hear('curl', { n: 1, x0: 0, d: 1, t0: 100, v: 2 }, from); C.hear('shut', {}, from); C.surf.update = () => {}; G.time += 5; C.update(1 / 60); G.player.pos.set(s.x, 1, s.z); C.update(1 / 60);
    check(`the other one sits in seat ${from}: her place is taken, her hole and her wave are hers, and her closed nest closes no other`, s.by === 'Ann' && dims.length === 1 && holes.length > 0 && !!C.surf.theirs && C.stage !== 'dig' && C.mate === 'closed' && !C.dug[0].shut && C.dug[1].shut, J([s.by, dims, holes.length, !!C.surf.theirs, C.stage, C.mate, C.dug.map((q) => [q.mine, !!q.shut])]));
  }
  { // the five places, with and without a shell in her pocket
    const order = (stats) => { const { G } = beach(null, { stats: { eaten: 10, plastic: 0, ...stats } }), C = new real.Nesting(G); C.enter(); return [C.sites.map((s) => s.id).join(' '), G.stats]; }, seen = new Set(); let kept = true;
    for (let i = 0; i < 12; i++) { const shell = { seed: 123456 + i, got: [1] }, [o, s] = order({ shore: shell }); seen.add(o); kept &&= s.shore === shell && order(s)[0] === o; } check('the places to nest lie in another order in another life, shells or not, and stay so in this one', seen.size > 3 && kept, `${seen.size} orders in 12 lives`);
  }
  { // "Stuck?" while she digs: the chapter once more, and she comes ashore as the first time
    const { Player } = await load('/src/player/player.js'), { G } = beach(null); G.wreck = null;
    const P = Object.create(Player.prototype), q = player(); for (const k of ['size', 'maxSpeed', 'maxHealth', 'placeAt', 'forward', 'aimDir', 'shore']) delete q[k];
    Object.assign(P, q, { game: G, species: { id: 'loggerhead', gaitSync: false, stats: { size: 1, speed: 1, agility: 1, dive: 1, health: 1, accel: 1 } }, growth: 1, pitchRate: 0, yawRate: 0, dashCD: 0, dashT: 0, stamina: 1, glide: 0, depthLimit: -1e9, hurtT: 9, aloft: 0, rushT: 0, hopT: 0, slowT: 0, landDrift: new THREE.Vector3(), dashRest: 2.3, turnMod: 1, landSpeed: 0, distance: 0, chomp: 0, syncModel() {}, digging: false });
    P.model = any('model', { eyeSpec: null, body: any('b', { rotation: new THREE.Euler(), position: new THREE.Vector3() }) }); G.player = P; G.players = [P]; Object.assign(G.input, { forward: true, consumeMouse() {} });
    const life = () => { const C = (G.chapter = new real.Nesting(G)); C.enter(); let t = 0, n = 0; for (; t < 200 && n < 20; t += 1 / 30) { G.time += 1 / 30; P.update(1 / 30, G.input); C.update(1 / 30); if (C.stage === 'dig') n++; P.aimYaw *= 0.97; } return [C, C.stage, P.mode, Math.round(t), P.digging]; };
    const a = life(); P.control = true; a[0].exit(); const free = !P.digging, b = life(); b[0].exit(); check('"Stuck?" while she digs: she comes ashore again and digs', a[1] === 'dig' && a[4] && free && b[1] === 'dig' && b[2] === 'land' && b[3] < 90, J([a.slice(1), b.slice(1)]));
  }
  // ---- what she sees of herself, and what she is told of her eggs
  const { SelfView } = await load('/src/player/selfView.js'), own = (ch, mode, lockAnim, view = 'first') => SelfView.prototype.mine.call(Object.assign(Object.create(SelfView.prototype), { game: { chapterIndex: ch, rig: { view } } }), { mode, lockAnim });
  check('through her own eyes: the folded body in the egg and in the nest, and never in open water', own(0, 'locked', 'swim') && own(0, 'locked', null) && own(1, 'land', null) && !own(5, 'locked', 'swim') && !own(3, 'locked', 'swim') && !own(5, 'swim', null) && !own(0, 'locked', 'swim', 'third'));
  const { eggsSoFar } = await load('/src/chapters/meeting.js'), { eggsOf } = await load('/src/play/clutch.js'); let same = true; for (const eaten of [0, 10, 22, 30, 60]) for (const fed of [0, 4, 9]) for (const plastic of [0, 3, 9]) { const { G } = beach(null, { stats: { eaten, fed, plastic } }), f = real.Nesting.prototype.facts.call({ game: G }, null); same &&= eggsSoFar(G.stats) === eggsOf({ meals: f.meals, plastic: f.plastic }); }
  check('the eggs in the ring are the eggs of the nest, with what the other one brought her', same && eggsSoFar({ eaten: 22, fed: 10 }) === 103, String(eggsSoFar({ eaten: 22, fed: 10 })));
  await vite.close();
}
if (parts.includes('apart') || parts.includes('again')) {
  const { launch, wait } = await import('./life-bot.mjs'), fs = (await import('node:fs')).default, out = arg('shots', '.shots/apart'); fs.mkdirSync(out, { recursive: true });
  const open = async (room, pid, sp) => { // (from the title and not by ?ch=, so that a life can be carried on after a reload)
    const b = await launch(800, 500), p = await b.newPage(), errs = []; p.on('pageerror', (e) => errs.push(String(e.stack || e).slice(0, 400))); p.on('console', (m) => { if (m.type() === 'error' && !/favicon|404|Failed to load|WebSocket/.test(m.text())) errs.push(m.text().slice(0, 300)); });
    const x = { p, b, errs, ev: (f, ...a) => p.evaluate(f, ...a), until: (f, ms, ...a) => p.waitForFunction(f, { timeout: ms }, ...a).then(() => true).catch(() => false), shot: (n) => p.screenshot({ path: `${out}/${n}.jpg`, type: 'jpeg', quality: 85 }) };
    x.title = async () => { await x.until(() => window.game && game.state === 'title' && game.net.status === 'open', 120000); await wait(1200); };
    x.plays = (ch) => x.until((c) => window.game && game.state === 'play' && game.chapterIndex === c && !game.frozen && game.travelTo === null && !game.passage.on && game.coop.partner && game.coop.partner.out, 90000, ch);
    x.go = async (ch, o = {}) => { await x.ev((c, o) => { game.player.invuln = 999; game.goto(c, { alone: true, hard: true, ...o }); }, ch, o); return x.plays(ch); };
    x.st = () => x.ev(() => { const P = game.player, C = game.chapter; return { ch: game.chapterIndex, travel: game.travelTo, room: game.net.shared.ch, idle: Math.round(game.idle), g: +P.growth.toFixed(2), eggs: !!P.eggs, sire: game.stats.sire || null, stage: C.stage || C.phase || null, mode: P.mode, ctl: P.control, at: P.pos.toArray().map(Math.round), mate: game.passage.mateCh, state: game.state }; });
    x.hands = () => x.ev(() => { game.input.keys.clear(); game.idle = 5; game.chapter.keyed = game.chapter.woke = false; }); // (she has just let go of the keys)
    await p.goto(`${base}/?nolock&carry&mute&q=low&room=${room}&pid=${pid}&sp=${sp}`, { waitUntil: 'load' }); await x.title(); return x;
  };
  const pair = async (ch, g) => { const room = 'apart' + Math.random().toString(36).slice(2, 8), a = await open(room, 'annA' + room, 'loggerhead'), b = await open(room, 'beaA' + room, 'green'); for (const x of [a, b]) { await x.ev((c, g) => game.startGame(c, g), ch, g); await x.until((c) => game.chapterIndex === c && !game.frozen && game.travelTo === null, 90000, ch); await x.ev(() => { game.player.invuln = 999; }); } await a.plays(ch); await b.plays(ch); await wait(1500); return [a, b]; };
  const both = (a, b) => Promise.all([a.st(), b.st()]), close = async (a, b) => { check('no errors in the two windows', !a.errs.length && !b.errs.length, a.errs.concat(b.errs).slice(0, 3).join(' | ')); await a.b.close(); await b.b.close(); };

  if (parts.includes('apart')) {
    const [a, b] = await pair(3, 0.95); let m, n;
    // the years, for both of them, and one of them opens the pause panel in the middle
    await a.ev(() => { game.goto(4); }); await b.until(() => game.passage.on && game.passage.t > 1.4, 9000); await b.ev(() => game.pause()); await wait(5000); await b.ev(() => game.resume()); await a.plays(4); await wait(3500); [m, n] = await both(a, b);
    const cross = await b.ev(() => [!!game.chapter.school.cross, game.objText || document.getElementById('hudObjective').textContent, !!game.rig.override]); check('a pause in the middle of the years: both are in the Gathering, and it goes on for both', m.ch === 4 && n.ch === 4 && n.stage === 'call' && m.stage === n.stage && n.g === 1 && n.ctl && !cross[0] && cross[1], J([m, n, cross])); await b.shot('years-paused');
    // one goes on, two parts ahead, and three. The other one has her hands in her lap
    await b.hands(); await a.ev(() => { game.player.invuln = 999; game.goto(6, { alone: true }); }); await a.plays(6); await b.hands(); await wait(11000); [m, n] = await both(a, b); check('the other one is in the Journey, and she stays in the Gathering, hands in her lap', m.ch === 6 && n.ch === 4, J([m, n]));
    await b.ev(() => { game.goto(5); }); await b.plays(5); await b.hands(); await wait(9000); [m, n] = await both(a, b); check('she comes to the dance after her, and nobody fetches her out of it', m.ch === 6 && n.ch === 5 && n.stage === 'choose', J([m, n])); await b.shot('dance-behind');
    // the other one stands before the beach, and does not wait for somebody in the dance
    await a.ev(() => { const P = game.player; P.placeAt(P.pos.clone().set(0, -2, -99), 0, 'swim'); }); await a.p.keyboard.down('KeyW'); const quick = await a.until(() => game.chapterIndex === 7, 9000); await a.p.keyboard.up('KeyW'); await wait(3000); [m, n] = await both(a, b); check('the beach is open to the one who is ahead', quick && n.ch === 5, J([m, n]));
    await b.ev(() => { const C = game.chapter; C.say('ask', { id: 'golden', s: C.me, at: 1 }); }); await b.until(() => game.chapter.clock && game.chapter.clock() > -3, 40000); await b.ev(() => { const C = game.chapter; C.t0[C.me] = game.time - C.song.long - 9; }); await b.plays(6); await b.p.keyboard.down('KeyW'); await wait(9000); await b.p.keyboard.up('KeyW'); [m, n] = await both(a, b);
    check('she has her mate and goes home by herself, and the way home is hers', m.ch === 7 && n.ch === 6 && n.sire === 'golden' && n.eggs && n.at[2] < -300, J([m, n]));
    await b.ev(() => { const P = game.player; P.placeAt(P.pos.clone().set(0, -2, -99), 0, 'swim'); }); await b.p.keyboard.down('KeyW'); await b.until(() => game.chapterIndex === 7, 9000); await b.p.keyboard.up('KeyW'); await b.plays(7); [m, n] = await both(a, b); check('and they are on the beach together', m.ch === 7 && n.ch === 7, J([m, n]));
    // the one in seat 0 digs. The other one sees it, digs too, and is stuck
    const dig = (x, i) => x.ev((i) => { const P = game.player, s = game.chapter.sites[i]; P.placeAt(P.pos.clone().set(s.x + 0.5, 0, s.z - 1.6), 0, 'land'); return s.id; }, i), [host, guest] = (await a.ev(() => game.net.slot)) === 0 ? [a, b] : [b, a];
    const id = await dig(host, 0); await host.until(() => game.chapter.stage === 'dig', 9000); await wait(1500); const seen = await guest.ev((id) => { const C = game.chapter, s = C.sites.find((q) => q.id === id); return [s && s.by, C.mate, C.dug.map((q) => q.mine)]; }, id); check('the guest sees whose place it is', !!seen[0] && seen[1] === 'dig' && J(seen[2]) === '[false]', J([id, seen]));
    await dig(guest, 1); await guest.until(() => game.chapter.stage === 'dig', 9000); await guest.p.keyboard.down('Space'); await wait(2500); await guest.p.keyboard.up('Space'); const was = await guest.ev(() => [game.chapter.stage, game.player.digging]); await guest.ev(() => { game.pause(); document.getElementById('stuckBtn').click(); }); await wait(2500); await guest.plays(7); const free = await guest.ev(() => [game.player.digging, game.player.mode, game.chapter.stage, Math.round(game.player.pos.z)]);
    await guest.p.keyboard.down('KeyW'); const land = await guest.until(() => game.player.mode === 'land' && game.chapter.stage !== 'surf', 70000); await wait(600); await guest.p.keyboard.up('KeyW'); n = await guest.st(); check('"Stuck?" while she digs: she swims in once more, and comes ashore', was[1] && !free[0] && free[1] === 'swim' && land && n.mode === 'land', J([was, free, n])); await guest.shot('stuck-ashore'); await close(a, b);
  }
  if (parts.includes('again')) {
    const [a, b] = await pair(3, 0.5); let m, n; await a.go(6); await wait(1000);
    const again = async (ch, prep) => { if ((await b.st()).ch !== ch) await b.go(ch); if (prep) await b.ev(prep); await wait(600); await b.ev(() => { game.stats.led = 1; game.remember(); }); const before = await b.st(); await b.p.reload({ waitUntil: 'load' }); await b.title(); await b.shot(`title-${ch}`); await b.ev(() => document.getElementById('carryBtn').click()); const there = await b.plays(ch); await wait(8000); return [there, before, await a.st(), await b.st()]; };
    { const [t, w, m, n] = await again(3, () => { const P = game.player; P.growth = 0.5; P.placeAt(P.pos.clone().set(-20, -8, -420), Math.PI, 'swim'); }); check('a reload in Growing Up, the other one in the Journey: she is where she was, as big as she was', t && n.ch === 3 && Math.abs(n.g - w.g) < 0.1 && Math.hypot(n.at[0] - w.at[0], n.at[2] - w.at[2]) < 80 && m.ch === 6, J([w, n, m])); }
    for (const ch of [4, 5]) { const [t, , m, n] = await again(ch); check(`a reload in ${NAME[ch]}: she is there again, and stays`, t && n.ch === ch && m.ch === 6, J([n, m])); }
    // the other way round: the one who is ahead reloads in the dance, by way of the Gathering, where the other one still is
    await a.go(4); await a.ev(() => { game.idle = 0; }); { const [t, , m, n] = await again(5); check('a reload in the dance does not take the other one out of the Gathering', t && n.ch === 5 && m.ch === 4, J([n, m])); }
    // caught, and to the other one's side
    const caught = async (how) => { await b.ev((how) => { const P = game.player; P.invuln = 0; P.hurt(999, null, how); }, how); await b.until(() => game.caught.me.stage === 'choose', 9000); await wait(700); const said = await b.ev(() => document.querySelectorAll('#caught .ct-tile')[2].textContent); await b.shot(`caught-${how}`); await b.p.keyboard.press('Digit3'); await wait(1500); await b.until(() => !game.caught.on && game.player.control && !game.passage.on && game.travelTo === null, 15000); await wait(5000); return said; };
    await a.go(5); await a.ev(() => { game.idle = 0; }); await b.go(3); await b.ev(() => { game.player.growth = 0.4; }); await wait(500); let said = await caught('shark'); [m, n] = await both(a, b); check('caught in Growing Up with the other one in the dance, and to her side: she is grown', /swim to/.test(said) && n.ch === 5 && n.g === 1 && m.ch === 5, J([said, n, m])); await b.shot('beside-the-dance');
    await b.go(6); await a.ev(() => { game.idle = 0; }); await wait(500); said = await caught('net'); [m, n] = await both(a, b); check('caught in the Journey with the other one in the dance: she goes on with the Journey', /still on her way/.test(said) && n.ch === 6 && n.ctl && n.mode === 'swim' && m.ch === 5, J([said, n, m]));
    // her nest is closed while the other one is still dancing
    await b.go(7); await b.ev(() => { const s = game.chapter.sites[0], P = game.player; P.placeAt(P.pos.clone().set(s.x + 0.5, 0, s.z - 1.6), 0, 'land'); }); await b.until(() => game.chapter.stage === 'dig', 15000); await wait(1500); await b.ev(() => { game.chapter.stage = 'cover'; game.chapter.prog = 0.86; }); await b.p.keyboard.down('Space'); const shut = await b.until(() => ['closed', 'done'].includes(game.chapter.stage), 20000), on = await b.until(() => game.chapter.stage === 'done', 3000); await b.p.keyboard.up('Space'); await wait(1500); [m, n] = await both(a, b);
    check('her nest is closed and the other one still in the dance: the nights go by at once', shut && on && m.ch === 5 && m.state === 'play', J([n, m])); await close(a, b);
  }
}
console.log(failed ? `${failed} FAILED` : 'ALL PASS'); process.exit(failed ? 1 : 0);
