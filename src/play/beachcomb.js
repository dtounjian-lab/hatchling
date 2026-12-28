// The beach as a place to play: what lies there, what the waves bring, and what it is good for (step 1). As soon as she is in the water she
// may come back out of it, as often as she likes.
//   a whole shell  she wears it. The next thing that grabs her gets the shell and not her
//   a shark tooth  for a while everybody on the beach thinks she is a shark: nothing hunts her, and her brothers and sisters keep close behind
//   sea glass      a slide on her belly, half as fast again, with a thread of its color behind her
//   all three      the lucky set: once, whatever has her gets nothing
// Every big wave (one in five) sets things down where it turns: worked out from its number, so the two windows see the same ones. There is one
// of each for the two of them, and whoever is there first has it. Everything else that lies on the beach each finds for herself.
// For others: game.parts.comb.shield(how) asks whether something she carries saves her from a grab (it plays its own scene and is used up);
// comb.shark says whether she is a shark just now, comb.sharkOf(turtle) the same of either one
import * as THREE from 'three';
import { Part } from '../core/part.js';
import { Waves } from './waves.js';
import { FindShow } from './findShow.js';
import { SHORE } from '../world/shells.js';
import { swashFront, swashReach } from '../world/water.js';
import { isBig } from '../world/shoreline.js';
import { clamp, damp, mulberry32 } from '../core/util.js';
import { TUNE } from '../tuning.js';

const GOAL = 'See what the waves left, or swim out when you are ready'; // (it does not promise that nothing is after her)
const KINDS = ['shell', 'tooth', 'glass'];
const NAME = Object.fromEntries(SHORE.map((s) => [s.id, s.name])), RANK = Object.fromEntries(SHORE.map((s) => [s.id, { common: 0, uncommon: 1, rare: 2 }[s.shore]]));
const _v = new THREE.Vector3(), _q = new THREE.Quaternion(), ONE = new THREE.Quaternion();

export class Beachcomb extends Part {
  static id = 'comb';

  constructor(game) {
    super(game);
    this.waves = new Waves(game); this.waves.comb = this;
    this.show = new FindShow(game);
    this.sharkT = 0; this.peerShark = 0; this.glideT = 0;
    this.live = new Map(); this.gone = new Map(); // what the waves have set down, and what of it somebody has
    this.on = this.sea = false; this.told = {}; this.mark = null; this.skip = new Set();
  }

  load() {
    const G = this.game, S = G.shells, W = G.seashells, B = G.album && G.album.finds;
    this.waves.load(); this.show.load(); this.dom();
    // what is found on the beach has its show here (in the sea it is as it was: main.js)
    S.onLand = (s) => this.landed(s);
    S.onGift = (s) => this.touch(s);
    if (W) { W.wants = (k) => this.wants(k); W.onBack = (k) => this.wear(k); W.onGift = (it) => this.touch(it); W.busy = () => this.show.busy; }
    // (the teeth of the field guide lie on the same sand. Their name stands under them as they are held up: the book need not say it as well)
    if (B) { B.mat ||= S.toothMat; const was = B.onTooth; B.onTooth = (def, tooth, isNew) => { if (was) was(def, tooth, isNew); const Q = G.album.toasts; if (Q && Q.length && Q[Q.length - 1][0] === def.toast) Q.pop(); this.fossil(def, tooth); }; }
  }

  get pouch() { const s = this.game.stats; return (s.pouch ||= { shell: null, tooth: null, glass: null, worn: null, lucky: false }); }
  get shark() { return this.sharkT > 0; }
  sharkOf(P) { return P.remote ? this.peerShark > 0 : this.sharkT > 0; }
  get two() { const C = this.game.coop; return !!(C && C.on && C.partner && !C.partner.away); }
  get her() { const p = this.game.coop && this.game.coop.partner; return (p && p.name) || 'She'; }

  // ---------------------------------------------------------------- every frame
  update(dt) {
    if (!this.el) return; // (not loaded yet: straight into the beach by its address)
    const G = this.game, P = G.player, ch = G.chapterIndex, shore = ch >= 1 && ch <= 3;
    this.waves.update(dt);
    const seed = (G.skySeed ?? G.worldSeed) >>> 0; if (seed !== this.seed) { this.seed = seed; G.shells.scatter(seed, G.obstacles); this.live.clear(); this.gone.clear(); this.skip.clear(); }
    this.sharkT = Math.max(0, this.sharkT - dt); this.peerShark = Math.max(0, this.peerShark - dt); this.glideT = Math.max(0, this.glideT - dt);
    P.belly = damp(P.belly || 0, this.glideT > 0 && P.mode === 'land' && !P.grabbed ? 1 : 0, 6, dt); if (P.belly < 0.004) P.belly = 0;
    if (P.belly > 0.3 && P.landSpeed > 1 && Math.random() < dt * 30 * P.belly) { const s = Math.random() < 0.5 ? -1 : 1, c = Math.cos(P.yaw) * s, q = Math.sin(P.yaw) * s, k = P.size * 0.35; G.particles.sand.spawn(P.pos.x + c * k, P.pos.y - 0.03, P.pos.z - q * k, c * 0.6, 0.5 + Math.random() * 0.4, -q * 0.6, 0.45, 0.04, null); }
    this.wearing();
    if (this.sharkT > 0 && shore) G.rig.wary = Math.max(G.rig.wary || 0, this.sharkT > TUNE.shore.finds.shark - 3 ? 2.2 : 0.8); // (from a little higher, so that one sees what she has turned into)
    if (shore) { this.scare(dt); this.brought(dt); this.home(dt); } else this.on = false;
    this.hud();
  }
  late(dt) {
    this.game.rig.shore.picture(this.game, dt); // (the picture where the beach meets the sea: player/shoreLens.js)
    if (this.el) { this.show.late(dt); this.waves.late(); }
  }

  // what she wore when she was last here is on her back again (after a reload); and her partner hears of it, whenever she came
  wearing() {
    const G = this.game, W = G.seashells, p = this.pouch, w = W && W.worn && W.worn[0]; if (!w || !W.mesh) return;
    if (p.worn && !w.kind && !(W.held || []).some((h) => h.back)) W.wear(0, p.worn);
    if (!p.worn && w.kind && !w.fly) W.shed(0, null);
    if (this.two && p.worn && G.time - (this.saidWorn ?? -99) > 8) { this.saidWorn = G.time; this.say('worn', { i: p.worn, q: 1 }); }
  }

  // ---------------------------------------------------------------- a find, and what it does
  landed(s) {
    const G = this.game, S = G.shells, D = G.treasures && G.treasures.def(s.id); s.air = true;
    this.show.moment({ kind: s.kind, id: s.id, name: D ? D.name : s.kind === 'tooth' ? 'Shark tooth' : 'Sea glass', rare: !!(D && D.rare), pos: s.pos, quat: _q.setFromAxisAngle(_v.set(0, 1, 0), s.ph), len: s.kind === 'glass' ? 0.09 : 0.17, unit: s.kind === 'glass' ? 0.42 : 1,
      put: (m) => S.put(s, m), end: () => { S.put(s, null); s.air = false; }, then: () => this.power(s.kind, s.id) });
    this.keep(s.id);
  }
  fossil(def, t) {
    const id = `tooth_${def.id}`, D = this.game.treasures && this.game.treasures.def(id), M = t.mesh; if (!M) return;
    this.show.moment({ kind: 'tooth', id, name: def.name, rare: !!(D && D.rare), pos: _v.set(t.x, t.y || 0, t.z), quat: ONE, len: (t.r || 0.08) * 2, put: (m) => { M.setMatrixAt(t.i, m); M.instanceMatrix.needsUpdate = true; }, end: () => { M.setMatrixAt(t.i, new THREE.Matrix4().makeScale(0, 0, 0)); M.instanceMatrix.needsUpdate = true; }, then: () => this.power('tooth', id) });
    this.keep(id); this.tally('tooth');
  }
  // (what a wave brought and the named teeth of the book count like those that lay there: she found four, and her page said one)
  tally(kind) { const s = this.game.stats, k = kind === 'glass' ? 'glassToo' : 'teethToo'; s[k] = (s[k] || 0) + 1; }
  // (one of a kind in each life goes to the chest, as with the shells)
  keep(id) { const G = this.game; if (G.treasures && G.home && G.treasures.def(id)) G.treasures.give(id, { once: `shore.${this.seed}.${id}`, quiet: true }); }

  power(kind, id) {
    const G = this.game, P = G.player, F = TUNE.shore.finds; if (!(G.chapterIndex >= 1 && G.chapterIndex <= 3)) return; P.health = P.maxHealth; // (a mother on her way to the nest only looks at it)
    if (kind === 'tooth') { this.sharkT = F.shark; this.show.shark(0, F.shark); this.once('tooth', 'Everybody thinks you are a shark', 'gold'); this.say('shark'); }
    else { this.glideT = F.glide; this.show.glide(0, F.glide, id); P.stamina = 1; P.landSpeed = Math.max(P.landSpeed || 0, P.landMax); this.once('glass', 'Slippery! Slide while it lasts', 'good'); this.say('glide', { i: id }); }
    this.pocket(kind, id);
  }
  // does she put this one on? (one at a time, and only a rarer one is worth changing for)
  wants(k) { const w = this.pouch.worn; return !w || RANK[k] > RANK[w]; }
  wear(k) {
    const G = this.game; this.pouch.worn = k; if (G.seashells) G.seashells.wear(0, k);
    this.show.clop(); this.show.rest = TUNE.shore.finds.gap; G.player.hopT = Math.max(G.player.hopT || 0, 0.2); if (G.chapterIndex <= 3) this.once('shell', 'She wears it. The next thing that grabs her gets the shell', 'gold');
    this.saidWorn = G.time; this.say('worn', { i: k }); this.pocket('shell', k);
  }
  once(k, text, how) { if (this.told[k] === this.seed) return; this.told[k] = this.seed; this.toldAt = this.game.time; this.game.ui.toast(text, how); }

  // one of each: the lucky set
  pocket(kind, id) {
    const p = this.pouch, G = this.game; p[kind] = id; this.bump = kind;
    if (p.lucky || !KINDS.every((k) => p[k])) return;
    p.lucky = true; this.bump = 'all';
    [0, 1, 2, 3, 4].forEach((k, i) => G.later(0.25 + i * 0.09, () => G.audio.note(k, 0.26)));
    G.later(G.time - (this.toldAt ?? -9) < 1 ? 3 : 0.25, () => { if (p.lucky) G.ui.toast('Lucky set! Once, whatever grabs her gets nothing', 'gold'); }); // (one thing to read at a time)
    G.later(0.25, () => { G.particles.glow.burst(G.player.pos, 40, 1.8, 1.1, 0.05, { r: 1, g: 0.85, b: 0.45 }, 1.2); });
  }

  // Something has her: on the beach, or a net or a shark out in the sea. Does what she carries save her? Then it is used up, and she is free
  shield(how) {
    const G = this.game, P = G.player, p = this.pouch, wet = P.mode === 'swim'; if (!P.alive || !(p.worn || p.lucky)) return false;
    const who = how || 'thief', near = this.taker(P, how);
    if (p.worn) {
      const k = p.worn; p.worn = null; if (!p.lucky) p.shell = null;
      if (G.seashells) G.seashells.shed(0, near); this.show.clop(1); G.audio.pop(0.8);
      G.ui.toast(`The ${who} got your ${short(k)}. Not you`, 'gold'); P.hopT = 0.4;
    } else {
      p.lucky = false; p.shell = p.tooth = p.glass = null; this.bump = 'all';
      [4, 3, 4].forEach((k, i) => G.later(i * 0.08, () => G.audio.note(k, 0.3))); G.audio.pop(1);
      G.particles.glow.burst(P.pos, 60, 2.6, 1.0, 0.06, { r: 1, g: 0.85, b: 0.45 }, 1.6); P.hopT = 0.55; P.spinT = 0.9;
      G.ui.toast(`Lucky! The ${who} got nothing. The set is used up`, 'gold');
    }
    P.invuln = Math.max(P.invuln, TUNE.grab.peace); P.rushT = TUNE.dodge.rush; P.stamina = 1; G.rig.shake(0.12); if (wet) { P.hopT = 0; G.particles.bubbles.burst(P.pos, 24, 2, 1, 0.06 + P.size * 0.04); } else G.particles.sand.burst(P.pos, 40, 2, 0.8, 0.08, null, 1.9);
    G.stats.saved = (G.stats.saved || 0) + 1; this.say('shed', { h: who }); return true;
  }
  // the one that has hold of a turtle, to give the shell to: the nearest of its kind
  taker(P, how) {
    const L = this.game.beachLife; if (!L || (how !== 'gull' && how !== 'crab')) return null; let b = null, d = 3;
    for (const h of (how === 'gull' ? L.gulls : L.crabs) || []) { const e = h.pos.distanceTo(P.pos); if (e < d) { d = e; b = h; } } return b;
  }

  // while she is a shark, the gulls that stand about take off before her. (That nothing hunts her is said where the hunters look for their
  // marks: chapters/strand.js.) Whoever moves the hunters does it for both turtles
  scare(dt) {
    const G = this.game, L = G.beachLife; if (!(this.sharkT > 0 || this.peerShark > 0) || !G.world.leads || !L || !L.group.visible || (this.scareT = (this.scareT || 0) - dt) > 0) return; this.scareT = 0.3;
    for (const P of G.players) if (this.sharkOf(P)) {
      for (const g of L.gulls || []) if (g.state === 'loaf' && g.pos.distanceTo(P.pos) < TUNE.shore.finds.scare) { g.state = 'flush'; g.t = 0; G.audio.gull(0.6); }
      for (const c of L.crabs || []) if (c.state === 'peek' && c.pos.distanceTo(P.pos) < TUNE.shore.finds.scare) { c.state = 'hidden'; c.t = 0; c.tired = 5; }
    }
  }

  // ---------------------------------------------------------------- what the big waves bring
  // Wave N has set down (k = -2..2, five along the beach) what, and where? Always the same answer
  left(N, k) {
    const r = mulberry32((this.seed ^ Math.imul(N, 2654435761)) >>> 0), L = ['shell', 'tooth', 'glass', 'shell', 'tooth', 'glass'];
    for (let i = 5; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [L[i], L[j]] = [L[j], L[i]]; }
    const of = Array.from({ length: 5 }, () => [r(), r(), r()]), i = k + 2, kind = L[i], x = k * TUNE.shore.finds.every + (of[i][0] - 0.5) * 9, z = swashReach(x, N) - 0.6;
    let idx = 0; for (let j = 0; j < i; j++) if (L[j] === kind) idx++;
    const pool = idx + 2 * (Math.floor(N / 5) & 1); let sh = SHORE[0].id, w = of[i][1] * SHORE.reduce((a, s) => a + s.w, 0); for (const s of SHORE) { w -= s.w; if (w <= 0) { sh = s.id; break; } }
    return { N, k, key: `${N}:${k}`, kind, pool, shell: sh, x, z, yaw: of[i][2] * 6.283 };
  }
  brought(dt) {
    const G = this.game, P = G.player, t = G.time; if ((this.leftT = (this.leftT || 0) - dt) > 0) return; this.leftT = 0.08;
    const near = P.pos.z > -30, seen = new Set(), n0 = swashFront(0, t).n;
    if (near) for (let N = n0 - 1; N <= n0 + 6; N++) if (isBig(N)) for (let k = -2; k <= 2; k++) {
      const e = this.left(N, k); if (e.z < 1.4) continue; const w = swashFront(e.x, t), age = N - w.n;
      const there = age === 0 ? w.s > 0.3 : age > 0 && age < 5 ? true : age === 5 ? w.s < 0.32 && w.f < e.z - 0.2 : false;
      if (!there || this.gone.has(e.key)) continue; seen.add(e.key);
      if (!this.live.has(e.key)) this.setDown(e, age === 0 && w.s < 0.5);
    }
    for (const [key, e] of this.live) if (!seen.has(key)) { this.live.delete(key); if (e.kind === 'shell') G.seashells.fetch(e.pool); else G.shells.fetch(e.pool + (e.kind === 'glass' ? 4 : 0)); }
    if (this.gone.size > 40) this.gone.delete(this.gone.keys().next().value);
  }
  setDown(e, fresh) {
    const G = this.game, P = G.player, ref = e.kind === 'shell' ? G.seashells && G.seashells.bring(e.pool, e.shell, e.x, e.z, e.yaw) : G.shells.bring(e.pool + (e.kind === 'glass' ? 4 : 0), e.x, e.z);
    if (!ref) return; e.ref = ref; this.live.set(e.key, e); if (!fresh) return;
    const d = Math.hypot(e.x - P.pos.x, e.z - P.pos.z); this.show.chime(clamp(1.1 - d / 22, 0, 1));
    G.particles.glow.burst(_v.set(e.x, ref.pos.y + 0.1, e.z), 16, 0.9, 1.2, 0.05, { r: 1, g: 0.95, b: 0.75 }, 1.1);
  }
  // Her own turtle is at one of them. For two there is one of it, and whoever leads the world says who was there first
  touch(ref) {
    const G = this.game; let e = null; for (const v of this.live.values()) if (v.ref === ref) e = v; if (!e || this.gone.has(e.key)) return;
    if (!this.two) { this.gone.set(e.key, 1); this.won(e); return; }
    if (!e.asked) { e.asked = G.time; this.say('want', { n: e.N, c: e.k }); } else if (G.time - e.asked > 0.8) { this.gone.set(e.key, 1); this.won(e); } // (nobody answered)
  }
  won(e) {
    const G = this.game; this.live.delete(e.key);
    if (e.kind === 'shell') { G.seashells.take(e.ref); return; }
    e.ref.got = true; this.landed(e.ref); this.tally(e.kind); const B = G.album && G.album.guide; if (B && e.kind === 'tooth') { B.quiet = true; B.earn('t', e.ref.id.slice(6), true); B.quiet = false; }
  }

  // ---------------------------------------------------------------- going back to the beach: the goal, and which way
  // The beach is what she is about from the moment she stands on it (or a wave has carried her nearly there) until she is well out again: not
  // whenever she turns round among the waves. In Growing Up the beach is there and so is all that lies on it, and her goal stays what it is there
  home(dt) {
    const G = this.game, P = G.player, C = G.chapter, ch = G.chapterIndex, land = P.mode === 'land', z = P.pos.z;
    if (ch === 3) { if (G.sys.shells) G.sys.shells = z > -40 ? 'both' : 'sea'; return; }
    if (!C || C.grab || C.caughtLock) return; // (something has her: whatever she was about waits)
    // (has she herself been in the sea yet? Up on the sand her way is still down to it, whoever swims already)
    if (P.mode === 'swim') this.sea = true; else if (z > 34 || (ch === 1 && !C.floated)) this.sea = false;
    this.landT = land ? (this.landT || 0) + dt : 0;
    // (washed ashore with her nose to the sea she still means to go out)
    if (!this.on) { if ((this.sea || (C.peace && z < 20)) && !C.revealing && ((this.landT > 0.8 && (Math.cos(P.yaw) > 0.3 || z > 1.5)) || (P.shore && P.shore.wave && z > -6))) this.arrive(); }
    else if (z < -12 || C.revealing) this.leave();
    else this.follow(dt);
  }
  arrive() {
    const G = this.game; this.on = true;
    if (G.chapterIndex === 2 && !G.beachLife.group.visible) { G.beachLife.setVisible(true); G.beachLife.reset(); }
    G.sys.shells = 'land'; G.ui.setObjective(GOAL); this.pickT = 0; if (G.guide) G.guide.reset();
  }
  // (and the goal is again whatever this part of her life says it is by now: chapters/strand.js, aim)
  leave() { const G = this.game, C = G.chapter; this.on = false; this.mark = null; if (C && C.aimText) G.ui.setObjective(C.aimText); if (G.guide) G.guide.reset(); }
  // Does she get to what the compass shows? She has stood by it and it is not hers, or crawled about for a long time and come no nearer:
  // then something is in the way of it, and it is shown no more
  follow(dt) {
    const m = this.mark, P = this.game.player; if (!m) return;
    const d = Math.hypot(m.x - P.pos.x, m.z - P.pos.z), T = TUNE.shore.finds.lost; if (m.best === undefined || d < m.best - 0.5) { m.best = d; m.t = 0; }
    if (d < 1.2) m.by = (m.by || 0) + dt; if (P.mode === 'land' && P.landSpeed > 0.4) m.t += dt;
    if (m.by > T[0] || m.t > T[1]) { this.skip.add(m.it); this.mark = null; this.pickT = 0; }
  }
  // where the compass points while she is about it: the nearest thing worth having, and that one until she has it or it is gone. (It was looked for
  // anew every second and a half, and between two that lay about as far off the needle went to and fro.) (null: she is not about it, or on her way out. The chapter knows the way then)
  next() {
    const G = this.game, P = G.player; if (!this.on || (P.mode !== 'land' && Math.cos(P.yaw) < 0 && P.pos.z < -2)) return null;
    const W = G.seashells, m = this.mark, at = (it) => (it.land ? it.pos : it), seen = TUNE.shore.finds.seen;
    const far = m ? Math.hypot(m.x - P.pos.x, m.z - P.pos.z) : 0, lies = m && !m.it.got && !m.it.air && !this.skip.has(m.it) && at(m.it).x === m.x && at(m.it).z === m.z && (!m.shell || W.lies(m.it)) && far < seen * 1.3;
    if ((m && !lies) || G.time > (this.pickT || 0)) { // (still a good way off, only one right beside her comes first)
      this.pickT = G.time + 0.5; let b = null, bd = !lies ? seen : far > 9 ? 3 : -9;
      const see = (it, x, z, plus) => { const d = Math.hypot(x - P.pos.x, z - P.pos.z) + plus; if (!it.got && !it.air && d < bd && !this.skip.has(it)) { bd = d; b = it; } };
      for (const s of G.shells.items) if (s.land) see(s, s.pos.x, s.pos.z, s.gift ? -3 : 0);
      if (W) for (const it of W.items) if (it.pos && W.lies(it)) see(it, it.x, it.z, it.gift ? -3 : RANK[it.kind] ? 0 : 2);
      if (G.album && G.album.finds) for (const t of G.album.finds.teeth || []) see(t, t.x, t.z, 1);
      if (b || !lies) this.mark = b ? { it: b, x: at(b).x, z: at(b).z, shell: !!(W && W.items.includes(b)) } : null;
    }
    const say = 'Shells, teeth and sea glass lie along the wash<br>Every big wave leaves more<br>Crawl into the waves to swim out';
    if (!this.mark) return { key: 'comb', after: 30, say }; // (nothing near: the next big wave brings some)
    return { key: 'comb', at: { x: this.mark.x, z: this.mark.z }, label: 'Something shiny', step: 1, after: 7, say };
  }

  // ---------------------------------------------------------------- between the two windows
  hear(k, d, from) {
    const G = this.game, F = TUNE.shore.finds;
    if (k === 'ride') { if (from !== null) this.waves.hear(d); return; }
    if (k === 'want') { const key = `${d.n}:${d.c}`; if (G.world.leads && !this.gone.has(key)) this.say('has', { n: d.n, c: d.c, s: from === null ? G.net.slot : from }); return; }
    if (k === 'has') {
      const key = `${d.n}:${d.c}`; if (this.gone.has(key)) return; this.gone.set(key, 1); const e = this.live.get(key); if (!e) return;
      if (d.s === G.net.slot) { this.won(e); return; }
      const P = G.player, by = Math.hypot(e.x - P.pos.x, e.z - P.pos.z) < 5; this.live.delete(key); if (e.kind === 'shell') G.seashells.fetch(e.pool); else e.ref.got = true;
      G.particles.glow.burst(_v.set(e.x, e.ref.pos.y + 0.1, e.z), 12, 1, 0.8, 0.045, { r: 1, g: 0.9, b: 0.6 }, 1); if (by) G.ui.toast(`${this.her} was there first`, 'meh');
      return;
    }
    if (from === null) return; // (her own: done already)
    const W = G.seashells;
    if (k === 'worn' && NAME[d.i] && W && W.worn) { if (W.worn[1].kind === d.i && !W.worn[1].fly) return; W.wear(1, d.i); if (!d.q) G.ui.toast(`${this.her} wears ${/^[aeiou]/i.test(NAME[d.i]) ? 'an' : 'a'} ${NAME[d.i].toLowerCase()}`, 'good'); }
    else if (k === 'shed') { const p = G.coop.partner; if (W && p) W.shed(1, this.taker(p, d.h)); if (this.near(p)) this.show.clop(0.5); }
    else if (k === 'shark') { this.peerShark = F.shark; this.show.shark(1, F.shark); if (this.near(G.coop.partner)) G.ui.toast(`${this.her} is a shark for a moment`, 'good'); }
    else if (k === 'glide') this.show.glide(1, F.glide, d.i);
  }
  near(p) { return !!p && p.pos.distanceTo(this.game.player.pos) < 40; }

  // ---------------------------------------------------------------- her pouch: three small places under the goal
  dom() {
    if (this.el) return;
    const st = document.createElement('style'); st.textContent = `.pouch { display: flex; gap: 9px; margin-top: 12px; opacity: 0; transition: opacity 0.5s; height: 38px; } .pouch.show { opacity: 1; }
      .pouch i { position: relative; width: 36px; height: 36px; flex: none; border-radius: 50%; border: 1px solid rgba(214, 236, 246, 0.24); background: rgba(8, 22, 34, 0.34); box-sizing: border-box; transition: border-color 0.4s, box-shadow 0.4s, background 0.4s; }
      .pouch i img { position: absolute; inset: 3px; width: 28px; height: 28px; object-fit: contain; opacity: 0; transform: scale(0.4); transition: opacity 0.3s, transform 0.4s cubic-bezier(0.2, 1.5, 0.4, 1); filter: drop-shadow(0 1px 3px rgba(0, 0, 0, 0.5)); }
      .pouch i.has { border-color: rgba(214, 236, 246, 0.6); } .pouch i.has img { opacity: 1; transform: scale(1); }
      .pouch.lucky i { border-color: #ffd98a; background: rgba(66, 44, 10, 0.4); box-shadow: 0 0 12px rgba(255, 208, 120, 0.5); }
      .pouch i.bump { animation: pouch-bump 0.5s cubic-bezier(0.2, 1.4, 0.4, 1); } @keyframes pouch-bump { 40% { transform: scale(1.32); } }
      .playing .pouch { display: none; }`;
    document.head.append(st);
    this.el = document.createElement('div'); this.el.className = 'pouch'; this.el.setAttribute('aria-hidden', 'true');
    this.at = {}; for (const k of KINDS) { const i = document.createElement('i'), im = document.createElement('img'); im.alt = ''; i.append(im); this.el.append(i); this.at[k] = i; }
    (document.querySelector('.hud-tl') || document.body).append(this.el);
  }
  hud() {
    const p = this.pouch, G = this.game, any = KINDS.some((k) => p[k]) && G.chapterIndex >= 1 && G.chapterIndex <= 3, now = `${any}${p.shell}${p.tooth}${p.glass}${p.lucky}`;
    if (now !== this.drawn) {
      this.drawn = now; this.el.classList.toggle('show', any); this.el.classList.toggle('lucky', !!p.lucky);
      for (const k of KINDS) { const i = this.at[k], im = i.firstChild; if (p[k] && im.dataset.id !== p[k]) { im.dataset.id = p[k]; im.src = G.treasures ? G.treasures.icon(p[k]) : ''; } i.classList.toggle('has', !!p[k]); }
    }
    if (this.bump) { for (const k of KINDS) if (this.bump === 'all' || this.bump === k) { const i = this.at[k]; i.classList.remove('bump'); void i.offsetWidth; i.classList.add('bump'); } this.bump = null; }
  }

  // ---------------------------------------------------------------- coming and going
  onChapter(i, soft) {
    const G = this.game; this.waves.reset();
    if (i === 0) this.told = {};
    // Growing Up begins out at the reef, and the beach is still there, all of it: she may swim home to it while she is small
    if (i === 3 && G.player.bounds) G.player.bounds.maxZ = 64;
    if (soft) return;
    this.on = false; this.mark = null; this.landT = 0; this.clear();
    if (i > 3) { const p = this.pouch, L = KINDS.filter((k) => p[k]); if (i === 4 && L.length) G.ui.toast(`The years have given her ${L.join(L.length > 2 ? ', ' : ' and ').replace(/, (?=\w+$)/, ' and ')} back to the sea`, 'gold'); // (she had it in her pouch until now, and wondered where it was)
      p.shell = p.tooth = p.glass = p.worn = null; p.lucky = false; if (G.seashells) G.seashells.shed(0, null); }
  }
  clear() { const G = this.game; this.sharkT = this.peerShark = this.glideT = 0; G.player.belly = 0; if (this.show.halo) this.show.stop(); for (const e of this.live.values()) { if (e.kind === 'shell') G.seashells.fetch(e.pool); else if (e.ref) e.ref.got = true; } this.live.clear(); }
  onDeath() { this.waves.reset(); this.clear(); }
  rest() { this.waves.reset(); this.clear(); this.on = false; this.mark = null; if (this.el) this.el.classList.remove('show'); this.drawn = ''; for (const who of [0, 1]) if (this.game.seashells) this.game.seashells.shed(who, null); }
}
// 'Horse conch' is a conch, "Lion's paw" stays what it is
const short = (k) => { const n = (NAME[k] || 'shell').toLowerCase(), w = n.split(' '); return ['conch', 'murex', 'tulip', 'cone', 'tellin', 'venus'].includes(w[w.length - 1]) ? (w[w.length - 1] === 'venus' ? 'venus clam' : w[w.length - 1]) : n; };
