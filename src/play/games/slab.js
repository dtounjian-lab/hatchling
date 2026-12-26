// Trust me. The hatch of the old freighter is too heavy to stay open by itself: one holds it up, the other goes in for the gold.
//
//   a turn      `st`: rest (the lid is down, somebody takes hold), up (E is held: strength runs out), fall, after. Four turns, by turns
//   the gold    what the runner brings out counts for both. If the lid comes down on them, what they carried flies out through
//               the bars and is whoever's gets there first, and the runner sits behind bars and has to push
//   letting go  is allowed. With nobody under it, it costs: what is left is the other one's
//   alone       four things hold it, from a stone to a sea urchin, and none says how long
//   the word    the lead's window keeps the state (`tell`) and says what changed; the runner's own window says whether they were
//               under it when it came down, for only that one knows
//
// The hatch is ../slab-hatch.js, the numbers ../tune.js.
import * as THREE from 'three';
import { clamp, damp, lerp, smoothstep, wrapAngle } from '../../core/util.js';
import { SLAB as K } from '../tune.js';
import { Hatch } from '../slab-hatch.js';

const ST = ['rest', 'up', 'fall', 'after'], HOW = ['', 'let', 'tired', 'done', 'down'];
const IN = 0, HAD = 1, LOOSE = 2, BOTH = 3, OWN = 4, GONE = 6; // where a piece of gold is (OWN + slot: that one's)
const WITH = ['a good stone', 'an old barrel', 'a sponge', 'a sea urchin'], N = K.coins + 1;
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _d = new THREE.Vector3();
const times = (n) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);

export class TrustMe {
  static meta = {
    id: 'slab', name: 'Trust me', tab: 'Trust me', short: 'One holds the hatch, one goes in', hold: 3.4,
    line: 'One holds the hatch open, the other fetches the gold. What comes out is for both',
    solo: 'Fetch the gold before whatever holds the hatch gives way',
    keys: 'Hold <b>E</b> lift it  ·  let go whenever you like', soloKeys: '<b>E</b> wedge it open',
  };

  constructor(play) {
    this.play = play; this.bodies = true; this.W = play.worlds.slab || (play.worlds.slab = new TrustMe.World(play)); this.H = this.W.H;
    this.gold = Array.from({ length: N }, (_, i) => ({ i, m: null, val: i < K.coins ? K.coin : K.prize, box: new THREE.Vector3(), lie: new THREE.Vector3(), from: new THREE.Vector3(), code: IN, t: 9, spin: i * 1.7 }));
    this.cam = { pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 52, follow: 7, lambda: 5 };
    this.start0 = new THREE.Vector3(); this.outA = new THREE.Vector3(); this.outB = new THREE.Vector3(); this.live = false;
  }

  // ---------------------------------------------------------------- a round
  setup() {
    const { play } = this, G = play.game, r = play.random(4);
    this.live = this.W.playing = true; this.solo = !play.pair; this.part = false; this.over_ = false;
    this.first = r() < 0.5 ? 0 : 1; this.wedge = K.solo.map(([a, b]) => lerp(a, b, r()));
    this.q = 0; this.S = { turn: 0, st: 'rest', t: 0, how: '', shut: false, c: new Array(N).fill(IN), pts: [0, 0], let: [0, 0], both: 0 };
    this.asked = {}; this.pushes = 0; this.outT = -1; this.relT = 0; this.judged = false; this.creaks = 0; this.wasIn = false; this.locks = 0; this.bubT = 0;
    this.H.inside = {}; this.H.lift = 0; this.lay(0);
    const me = play.me, h = this.holder; const s = this.solo ? 0 : me === h ? 1 : -1;
    // the one who lifts beside the corner, the one who goes in before the opening
    if (s > 0) this.H.toWorld(K.wide / 2 + 3.4, 2.2, K.deep / 2 + 2.4, this.start0); else this.H.toWorld(this.solo ? 1.5 : -1.2, 2.6, K.deep / 2 + 7.5, this.start0);
    G.player.placeAt(this.start0, K.yaw + Math.PI + (s > 0 ? 0.6 : 0), 'swim');
    this.frame(-9);
  }
  // the ring nearest to her: both of them lift it
  ring(P) { const l = this.H.toLocal(P.pos, _d); return l.x < 0 ? -1 : 1; }
  get holder() { return this.solo ? -1 : (this.first + this.S.turn) % 2; }
  get runner() { return this.solo ? 0 : 1 - this.holder; }
  // the gold of a turn: heaps all over the floor, the good thing at the very back
  lay(turn) {
    const r = this.play.random(20 + turn), hw = K.wide / 2, hd = K.deep / 2, put = [], H = this.H;
    for (const p of H.prizes) p.visible = false;
    for (const g of this.gold) {
      g.m = g.i < K.coins ? H.coins[g.i] : H.prizes[turn % H.prizes.length]; let best = null, bs = -1;
      for (let t = 0; t < 20; t++) { const x = (r() - 0.5) * 2 * (hw - 1.1), z = g.i < K.coins ? lerp(-hd + 1.1, hd - 1.5, r()) : -hd + 1.05; let q = 9; for (const p of put) q = Math.min(q, Math.hypot(p.x - x, p.z - z)); if (g.i >= K.coins) q += Math.abs(x) * 0.3; if (q > bs) { bs = q; best = { x, z }; } }
      put.push(best); H.toWorld(best.x, 0.06, best.z, g.box); g.code = IN; g.t = 0; g.m.visible = true; g.m.rotation.set(0, r() * 6, 0); this.asked[g.i] = 0;
      // (and where it would come down, if it came to that)
      const a = lerp(-1.25, 1.25, (g.i + r() * 0.8) / N), d = 3 + 3.6 * r(); H.toWorld(Math.sin(a) * (hw + d) * 0.9, 0, hd * 0.4 + Math.cos(a) * d + 1.6, g.lie); g.lie.y = H.S(g.lie.x, g.lie.z) + 0.1;
    }
  }
  start() { const G = this.play.game; if (G.rig.override === this.cam) G.rig.override = null; this.newTurn(); }
  stop() { if (!this.live) return; this.live = this.W.playing = false; this.H.lift = 0; this.H.peek.w = 0; this.H.shake = 0; this.H.inside = {}; for (const p of this.H.props) p.visible = false; this.W.rest(); }

  // ---------------------------------------------------------------- what is true
  tell() { const S = this.S; return { q: this.q, d: [S.turn, ST.indexOf(S.st), Math.round(S.t * 100) / 100, HOW.indexOf(S.how), S.shut ? 1 : 0, ...S.pts, ...S.let, S.both], c: S.c.join('') }; }
  pack() { return this.tell(); }
  apply(d) { if (d.q > this.q) this.turn(d); }
  change(fn) { const was = JSON.stringify(this.tell()); fn(this.S); const now = this.tell(); if (JSON.stringify(now) === was) return; now.q = this.q + 1; this.play.send('st', now); this.turn(now, JSON.parse(was)); }
  turn(d, was = this.tell()) {
    const S = this.S, x = d.d, turn0 = was.d[0], st0 = ST[was.d[1]]; this.q = d.q;
    S.turn = x[0]; S.st = ST[x[1]]; S.t = x[2]; S.how = HOW[x[3]]; S.shut = !!x[4]; S.pts = [x[5], x[6]]; S.let = [x[7], x[8]]; S.both = x[9]; S.c = [...d.c].map(Number);
    if (S.turn !== turn0) { this.lay(S.turn); this.newTurn(); }
    { const up = S.both - was.d[9]; if (up > 0) this.play.say(this.solo ? `+${up}` : `+${up} for each of you`, 'good', 1200); }
    S.c.forEach((c, i) => { const g = this.gold[i]; if (c !== g.code) this.moved(g, c); });
    if (S.st !== st0) this.enter(st0); else if (was.d[4] && !S.shut) this.freed();
  }
  ask(k, i = 0) { if (this.play.lead) this.judge(k, i, this.play.me); else this.play.send('ask', { k, i }); }
  on(k, d, from) { if (k === 'st') { if (d.q > this.q) this.turn(d); } else if (k === 'ask' && this.play.lead) this.judge(d.k, d.i, from); else if (k === 'kick') this.bang(0.7); }
  judge(k, i, s) {
    const S = this.S, t = this.play.t, own = (n) => S.c.reduce((a, c, j) => a + (c === n ? this.gold[j].val : 0), 0); if (this.play.phase !== 'run' || this.over_) return;
    if (k === 'hold' && S.st === 'rest' && (this.solo || s === this.holder)) this.change((S) => { S.st = 'up'; S.t = t - (S.how === 'down' ? this.used || 0 : 0); S.how = ''; S.shut = false; });
    else if (k === 'let' && S.st === 'up' && s === this.holder) { // (nobody under it: it is only down again, and what strength she has used is used)
      const o = this.runner === this.play.me ? this.play.P : this.play.turtle(this.runner), inn = this.runner === this.play.me ? !!this.H.inside.me : !!(o && this.under(o.pos)) || S.c.includes(HAD), used = t - S.t;
      if (inn || used > this.strength - 1.2) this.change((S) => { S.st = 'fall'; S.t = t; S.how = inn ? 'let' : 'tired'; }); else { this.used = used; this.change((S) => { S.st = 'rest'; S.t = t; S.how = 'down'; }); }
    }
    else if (k === 'take' && s === this.runner && S.c[i] === IN && (S.st === 'up' || S.st === 'fall')) this.change((S) => { S.c[i] = HAD; });
    else if (k === 'out' && s === this.runner && S.c.includes(HAD)) this.change((S) => { const v = own(HAD); S.pts = S.pts.map((p, j) => (this.solo && j ? 0 : p + v)); S.both += v; S.c = S.c.map((c) => (c === HAD ? BOTH : c)); });
    else if (k === 'flat' && (S.st === 'fall' || (S.st === 'rest' && S.how === 'down' && i)) && s === this.runner) { if (S.st === 'rest') this.change((S) => { S.how = 'let'; }); this.landed(!!i); }
    else if (k === 'free' && S.shut) this.change((S) => { S.shut = false; });
    else if (k === 'grab' && S.c[i] === LOOSE && !(S.shut && s === this.runner)) this.change((S) => { S.c[i] = OWN + s; S.pts[s] += this.gold[i].val; });
  }
  // it is down. (in: the runner is under it)
  landed(inn) {
    const h = this.holder, r = this.runner; this.change((S) => {
      S.st = 'after'; S.t = this.play.t; S.shut = inn; const left = S.c.some((c) => c === IN);
      if (S.how === 'let' && h >= 0 && (inn || left)) S.let[h]++;
      if (inn) S.c = S.c.map((c) => (c === HAD ? LOOSE : c));
      else if (S.how === 'let' && left) { S.c.forEach((c, i) => { if (c === IN) S.pts[r] += this.gold[i].val; }); S.c = S.c.map((c) => (c === IN ? OWN + r : c)); }
    });
    if (this.S.how === 'let' && h >= 0 && this.S.let[h]) { const G = this.play.game, all = { ...(G.home.get('slab.let') || {}) }, nm = String(this.play.name(h)).slice(0, 24); all[nm] = (all[nm] || 0) + 1; G.home.set('slab.let', all); }
  }
  // the lead's clock
  rule(t) {
    const S = this.S, e = t - S.t; if (t > K.end) { this.finish(); return; }
    if (S.st === 'up') { if (e > this.strength) this.change((S) => { S.st = 'fall'; S.t = t; S.how = 'tired'; }); else if (e > 1 && !S.c.includes(IN) && !S.c.includes(HAD)) this.change((S) => { S.st = 'fall'; S.t = t; S.how = 'done'; }); }
    // (put down again and nobody lifts it: that turn is over)
    else if (S.st === 'rest' && S.how === 'down' && e > K.wait) { if (S.turn + 1 >= K.turns) this.finish(); else this.change((S) => { S.turn++; S.t = t; S.how = ''; S.c = S.c.map(() => IN); }); }
    else if (S.st === 'fall') { if (e > (S.how === 'done' ? K.lower : K.fall) + 0.8) { const o = this.play.turtle(this.runner); if (o) this.H.keep(o, 'far', 0); this.landed(this.runner === this.play.me ? !!this.H.inside.me : !!(o && this.under(o.pos))); } }
    else if (S.st === 'after') {
      if (S.shut && e > K.stuck + 1.2) this.change((S) => { S.shut = false; });
      else if (!S.shut && e > K.pause && (!S.c.includes(LOOSE) || e > K.loose)) { if (S.turn + 1 >= K.turns) this.finish(); else this.change((S) => { S.turn++; S.st = 'rest'; S.t = t; S.how = ''; S.c = S.c.map(() => IN); }); }
    }
  }
  under(p) { const l = this.H.toLocal(p, _d); return Math.abs(l.x) < K.wide / 2 && Math.abs(l.z) < K.deep / 2 && l.y < K.rim; }
  get strength() { return this.solo ? this.wedge[this.S.turn % 4] : K.strength; }
  finish() { if (this.over_) return; this.over_ = true; const S = this.S, [a, b] = S.pts; this.play.finish({ win: this.solo ? null : a === b ? -1 : a > b ? 0 : 1, pts: S.pts, let: S.let, both: S.both, all: (K.coins * K.coin + K.prize) * K.turns }); }

  // ---------------------------------------------------------------- how it looks and sounds when something changes
  past(name) { const n = (this.play.game.home.get('slab.let') || {})[String(name).slice(0, 24)] || 0; return n ? `${name} has let go ${times(n)} so far` : `${name} has never let go`; }
  newTurn() {
    const { play } = this, me = play.me; this.pushes = 0; this.outT = -1; this.judged = false; this.creaks = 0; this.wasIn = false; this.relT = 0; this.side = 0; this.used = 0; this.H.peek.w = 0; this.H.inside.me = false; for (const p of this.H.props) p.visible = false;
    if (this.S.turn === 0 || play.phase !== 'run') return;
    if (!this.solo) play.say(me === this.holder ? 'Now you hold it' : 'Now you go in', '', 1700); this.sound('turn');
  }
  enter(was) {
    const S = this.S, { play } = this, G = play.game, me = play.me, mine = me === this.holder, run = me === this.runner;
    if (S.st === 'rest' && S.how === 'down') { this.bang(0.35); this.dust(0.4); if (mine) play.say('It is shut again', '', 1000); return; }
    if (S.st === 'up') { this.sound('lift'); this.judged = false; this.H.handle(1, _a); G.particles.sand && G.particles.sand.burst(_a.setY(this.H.y + 0.4), 16, 1.6, 1.2, 0.16, undefined, 0.6); if (this.solo) { this.H.props[S.turn % 4].visible = true; play.say(`${WITH[S.turn % 4][0].toUpperCase()}${WITH[S.turn % 4].slice(1)} holds it`, '', 1500); } else if (run) play.say('Go', 'good', 700); }
    else if (S.st === 'fall') { if (S.how !== 'done') this.sound('slip'); if (S.how === 'tired' && this.solo) play.say(`${WITH[S.turn % 4].replace(/^an? /, 'the ')} gives way`.replace(/^t/, 'T'), 'bad', 1100); }
    else if (S.st === 'after') {
      const soft = S.how === 'done'; this.bang(soft ? 0.35 : 1); if (!soft) { G.rig.shake(run && S.shut ? 0.7 : 0.35); this.dust(); }
      for (const p of this.H.props) p.visible = false;
      if (soft) { play.say(this.solo ? 'All of it' : 'All out, for both', 'good', 1500); this.sound('all'); }
      else if (S.shut) {
        this.locks++;
        if (run) play.say(this.solo ? 'Locked in' : S.how === 'let' ? `${play.name(this.holder)} let go` : `Too heavy for ${play.name(this.holder)}`, 'bad', 1600); else if (mine) play.say(S.how === 'let' ? 'Oops' : 'Too heavy', S.how === 'let' ? 'good' : 'bad', 1300);
        const who = play.name(this.runner); setTimeout(() => { if (this.live && this.S.shut) play.snap(`${who}, locked in`); }, 550);
      } else if (S.how === 'let' && S.c.some((c) => c >= OWN && c < GONE)) { play.say(run ? 'What is left is yours' : 'Nobody was in there', run ? 'good' : 'bad', 1700); if (run) this.sound('all'); }
      else if (S.how === 'tired') play.say('Down it comes', '', 1100);
    }
  }
  freed() { this.sound('out'); this.H.kick(0.3); this.dust(0.4); if (this.play.me === this.runner) { this.play.say('Out', 'good', 700); this.slip(); } }
  // out through the front, over the frame, in half a second
  slip() { const P = this.play.P; this.outT = 0; this.outA.copy(P.pos); this.H.toWorld(clamp(this.H.toLocal(P.pos, _d).x, -3, 3), K.rim + 1.1, K.deep / 2 + 2.6, this.outB); }
  moved(g, c) {
    const was = g.code, { play } = this, G = play.game; g.from.copy(g.m.position); g.code = c; g.t = 0; this.asked[g.i] = 0;
    if (c === HAD) { if (play.me === this.runner) this.sound('coin', g.val > 1 ? 1.4 : 1, this.S.c.filter((q) => q === HAD).length); else this.sound('coin', 0.4, 1); G.particles.glow && G.particles.glow.burst(g.m.position, 5, 1, 0.7, 0.1, undefined, 0.5); }
    else if (c === BOTH && was === HAD) this.sound('bank', 0.9, g.i);
    else if (c >= OWN && c < GONE) { const mine = c - OWN === play.me; this.sound(mine ? 'coin' : 'lost', mine ? 1.2 : 0.7, 3); }
  }
  dust(k = 1) { const G = this.play.game, H = this.H; for (let i = 0; i < 10 * k; i++) { const u = (i / 10) * 6.283, x = clamp(Math.cos(u) * 1.6, -1, 1) * (K.wide / 2 + 0.4), z = clamp(Math.sin(u) * 1.6, -1, 1) * (K.deep / 2 + 0.4); H.toWorld(x, 0.5, z, _a); if (G.particles.sand) G.particles.sand.burst(_a, 5, 1.8, 1.5, 0.2, undefined, 0.5); } H.toWorld(0, K.rim, 1, _a); G.particles.bubbles.burst(_a, 26 * k, 3, 1.6, 0.12, undefined, 0.9); }

  // the other one is gone: what is left is done with a stone and a sponge
  alone(was) {
    const S = this.S; this.solo = true; this.part = true; if (was === 1) { S.pts = [S.pts[1], 0]; S.let = [S.let[1], 0]; } S.pts[1] = 0;
    S.c = S.c.map((c) => (c === OWN + was ? OWN : c === OWN + 1 - was ? GONE : c === HAD && !this.H.inside.me ? IN : c)); S.c.forEach((c, i) => { this.gold[i].code = c; });
    if (S.st === 'up' && !this.H.inside.me) { S.st = 'rest'; S.t = this.play.t; } else if (S.st === 'up') { S.t = this.play.t; this.H.props[S.turn % 4].visible = true; } else if (S.st === 'fall') { S.how = 'tired'; S.t = this.play.t; }
    const P = this.play.P; P.control = true; if (this.play.game.rig.override === this.cam) this.play.game.rig.override = null;
  }

  // ---------------------------------------------------------------- every frame
  update(dt, t) {
    const { play } = this, G = play.game, P = play.P, S = this.S, H = this.H, e = Math.max(0, t - S.t), me = play.me;
    // the lid
    this.upT = S.st === 'up' ? (this.upT || 0) + dt : 0; if (S.st !== 'rest') this.wasUp = 1; else this.wasUp = Math.max(0, (this.wasUp || 0) - dt / 0.6);
    const want = S.st === 'up' ? smoothstep(0, K.lift, Math.min(e, this.upT)) : S.st === 'rest' && S.how === 'down' ? this.wasUp ** 2 : S.st === 'fall' ? (S.how === 'done' ? 1 - smoothstep(0, K.lower, e) : Math.max(0, 1 - (e / K.fall) ** 2)) : 0;
    const tire = S.st === 'up' && !this.solo ? clamp(e / this.strength, 0, 1) : 0; H.lift = want * (1 - 0.1 * tire * tire); H.shake = S.st === 'up' ? (this.solo ? this.shudder || 0 : smoothstep(0.55, 1, tire) * 2.2) : 0; this.shudder = damp(this.shudder || 0, 0, 3, dt);
    this.drawGold(dt);
    if (play.phase === 'end') { this.finale(dt); return; }
    if (play.phase === 'wait' || play.phase === 'count') { this.frame(t); P.pos.copy(this.start0); P.vel.set(0, 0, 0); return; }
    if (P.pos.y > -1.6) P.vel.y -= (P.pos.y + 1.6) * 14 * dt;
    { const dx = P.pos.x - K.at[0], dz = P.pos.z - K.at[1], d = Math.hypot(dx, dz), o = d - K.far; if (o > 0) { P.vel.x -= (dx / d) * Math.min(o, 4) * 7 * dt; P.vel.z -= (dz / d) * Math.min(o, 4) * 7 * dt; } }
    if (me === this.holder && !this.solo) this.lifting(dt, P, e); else this.fetching(dt, P, e);
    // whatever lies about
    if (S.st === 'after' && !(S.shut && me === this.runner)) for (const g of this.gold) if (g.code === LOOSE && g.t > 0.5 && !(this.asked[g.i] > play.t) && Math.hypot(g.m.position.x - P.pos.x, g.m.position.z - P.pos.z) < K.grab && Math.abs(g.m.position.y - P.pos.y) < 3) { this.asked[g.i] = play.t + 0.5; this.ask('grab', g.i); }
    if (play.lead && play.phase === 'run') this.rule(play.t);
    if (play.phase === 'run') this.screen(e, tire);
  }
  // E at the corner: up it goes. As long as it is held, she hangs there and watches
  lifting(dt, P, e) {
    const { play } = this, G = play.game, I = G.input, S = this.S, H = this.H, C = this.cam, held = I.down('KeyE', 'Mouse0'); let hint = '';
    if (S.st === 'rest') {
      H.keep(P, 'me', dt); P.control = true; const far = Math.abs(H.toLocal(P.pos, _d).x) > 0.8 || !this.side; if (far) this.side = this.ring(P); const near = H.handle(this.side, _a).distanceTo(P.pos) < K.handle; hint = near ? (S.how === 'down' ? 'Hold <b>E</b> lift it again' : 'Hold <b>E</b> lift it') : '';
      if (near && held && !(this.asked.hold > play.t)) { this.asked.hold = play.t + 0.5; this.ask('hold'); }
    } else if (S.st === 'up') {
      const k = Math.min(1, dt * (this.upT < 0.5 ? 6 : 9)), u = clamp(e / this.strength, 0, 1), sd = this.side || 1; H.handle(sd, _a); P.control = false; P.pos.lerp(_a, k); P.pos.y += 0.02 * smoothstep(0.4, 1, u) * Math.sin(G.time * 31); P.vel.set(0, 0, 0);
      P.yaw += wrapAngle(K.yaw - sd * Math.PI / 2 - P.yaw) * k; P.aimYaw = P.yaw; P.pitch = P.aimPitch = damp(P.pitch, 0.25, 6, dt); P.roll = 0.05 * smoothstep(0.4, 1, u) * Math.sin(G.time * 27);
      hint = 'Let go of <b>E</b> and it falls';
      this.relT = held ? 0 : this.relT + dt; if (this.relT > 0.09 && e > 0.35 && !(this.asked.let > play.t)) { this.asked.let = play.t + 0.6; this.ask('let'); this.sound('slip', 0.5); }
      H.toWorld(sd * (K.wide / 2 + 1.6), 6.4, K.deep / 2 + 5.4, C.pos); H.toWorld(-0.6 * sd, 0.9, 0, C.look); if (G.rig.override !== C) G.rig.override = C;
      if ((this.bubT -= dt) < 0) { this.bubT = lerp(0.5, 0.06, u); G.particles.bubbles.spawn(P.headPos.x, P.headPos.y + 0.1, P.headPos.z, (Math.random() - 0.5) * 0.6, 0.9, (Math.random() - 0.5) * 0.6, 1.6, 0.05 + 0.06 * Math.random()); }
    } else { const see = S.how === 'let' && (S.st === 'fall' || (S.shut && e < K.see)); P.control = true; if (!see && (S.st === 'after' || S.how !== 'done') && G.rig.override === C) G.rig.override = null; // (whoever let go sees it come down on somebody) 
      H.keep(P, 'me', dt); hint = S.st === 'after' && S.c.includes(LOOSE) ? 'Quick, take what flew out' : ''; }
    play.keyHint(hint); play.pin(0, S.st === 'rest' ? H.handle(this.side || 1, _a) : null, 'Take hold', '#fff4d8');
  }
  fetching(dt, P, e) {
    const { play } = this, G = play.game, I = G.input, S = this.S, H = this.H; let hint = '';
    this.above(P, !!H.inside.me && this.outT < 0);
    if (this.outT >= 0) { // (pushed out over the frame)
      this.outT += dt; const u = Math.min(1, this.outT / 0.5), s = u * u * (3 - 2 * u); P.pos.lerpVectors(this.outA, this.outB, s); P.pos.y += Math.sin(u * Math.PI) * 0.9; P.vel.set(0, 0, 0); P.yaw += wrapAngle(K.yaw - P.yaw) * Math.min(1, dt * 9); P.aimYaw = P.yaw; H.inside.me = false; play.keyHint(''); if (u >= 1) { this.outT = -1; P.spinT = 0.6; P.vel.set(Math.sin(K.yaw) * 3, 1, Math.cos(K.yaw) * 3); } return;
    }
    const shut = S.st === 'after' || S.st === 'rest'; H.keep(P, 'me', dt, shut); const inn = !!H.inside.me;
    if (inn && S.st === 'rest' && S.how === 'down' && !this.judged) { this.judged = true; this.ask('flat', 1); }
    P.control = true; P.mod = damp(P.mod, inn ? K.slow : 1, 9, dt); P.turnMod = inn ? K.nimble : 1;
    if (S.st === 'up' || S.st === 'fall') {
      if (inn) for (const g of this.gold) if (g.code === IN && !(this.asked[g.i] > play.t) && Math.hypot(g.box.x - P.pos.x, g.box.z - P.pos.z) < K.reach) { this.asked[g.i] = play.t + 0.5; this.ask('take', g.i); }
      if (!inn && S.c.includes(HAD) && !(this.asked.out > play.t)) { this.asked.out = play.t + 0.4; this.ask('out'); }
      if (S.st === 'fall' && !this.judged && e >= (S.how === 'done' ? K.lower : K.fall)) { this.judged = true; this.ask('flat', inn ? 1 : 0); }
      if (this.solo && S.st === 'up') this.creak(e);
    } else if (S.st === 'after' && S.shut) {
      hint = `<b>E</b> push  ·  ${Math.max(1, K.push - this.pushes)}`;
      if (I.tap('KeyE', 'Mouse0')) { this.pushes++; this.bang(0.7); P.vel.y += 1.5; this.play.send('kick', 0); }
      if ((this.pushes >= K.push || e > K.stuck) && !(this.asked.free > play.t)) { this.asked.free = play.t + 0.5; this.ask('free'); }
    }
    if (S.st === 'rest') {
      if (this.solo) { const near = H.handle(this.ring(P), _a).distanceTo(P.pos) < K.handle; hint = near ? `<b>E</b> wedge it open with ${WITH[S.turn % 4]}` : ''; if (near && I.tap('KeyE', 'Mouse0')) this.ask('hold'); } else hint = S.how === 'down' ? `${play.name(this.holder)} put it down for a moment` : `You go in for the gold  ·  ${this.past(play.name(this.holder))}`;
    }
    if (S.st === 'up' && !inn && !S.c.includes(HAD) && e < 6) { hint = this.solo ? 'Swim over the gold, and out with it' : 'What you bring out counts for both of you'; play.pin(0, H.toWorld(0, K.rim + 0.8, K.deep / 2 + 0.6, _a), 'In here', '#fff4d8'); }
    else if (S.st === 'up' && inn) { hint = S.c.includes(HAD) ? 'It counts once you are out' : S.c.includes(IN) ? 'Touch the gold to take it' : ''; play.pin(0, S.c.includes(HAD) ? H.toWorld(0, K.rim + 0.8, K.deep / 2 + 0.6, _a) : null, 'Out', '#fff4d8'); }
    else play.pin(0, this.solo && S.st === 'rest' ? H.handle(this.ring(P), _a) : null, 'Here', '#fff4d8');
    play.keyHint(hint);
  }
  // under the bars the lens looks down through them, still from behind her: down at the frame it saw nothing but steel
  above(P, on) {
    { const k = this.H.peek, open = on && !this.S.shut && this.S.st !== 'after'; k.x = P.pos.x; k.y = P.pos.y; k.z = P.pos.z; k.w = damp(k.w, open ? 1 : 0, 8, 1 / 60); }
    const G = this.play.game, C = this.cam; if (!on) { if (G.rig.override === C) G.rig.override = null; return; }
    const l = this.H.toLocal(P.pos, _d), a = P.aimYaw; _a.set(P.pos.x - Math.sin(a) * K.lens[0], 0, P.pos.z - Math.cos(a) * K.lens[0]); const q = this.H.toLocal(_a, _b), z = clamp(q.z, -K.deep / 2, K.deep / 2), over = Math.abs(q.x) < K.wide / 2 + 1 && Math.abs(q.z) < K.deep / 2 + 1; void l;
    _a.y = this.H.y + Math.max(K.lens[1], over ? this.H.over(z) + 1.1 : 0); C.pos.copy(_a); C.look.set(P.pos.x + Math.sin(a) * 1.3, this.H.y + 0.6, P.pos.z + Math.cos(a) * 1.3); if (G.rig.override !== C) G.rig.override = C;
  }
  // what holds it for one alone gives a little, and a little more
  creak(e) { const u = e / this.strength, at = [0.45, 0.7, 0.88][this.creaks]; if (at && u > at) { this.creaks++; this.shudder = 1 + this.creaks; this.H.kick(-0.03 * this.creaks); this.sound('groan', 0.6 + 0.2 * this.creaks); const p = this.H.props[this.S.turn % 4]; p.scale.set(1 + 0.07 * this.creaks, 1 - 0.08 * this.creaks, 1 + 0.07 * this.creaks); p.getWorldPosition(_a); this.play.game.particles.sand && this.play.game.particles.sand.burst(_a, 8, 1, 0.9, 0.12, undefined, 0.4); } else if (!this.creaks) this.H.props[this.S.turn % 4].scale.setScalar(1); }
  bang(k = 1) { this.H.kick(0.09 * k); this.sound('clang', k); }

  // ---------------------------------------------------------------- the gold, wherever it is
  drawGold(dt) {
    const { play } = this, R = play.turtle(this.runner), T = play.game.time; let n = 0;
    for (const g of this.gold) {
      const m = g.m; if (!m) continue; g.t += dt; const base = g.i < K.coins ? K.coinSize : 1.15;
      if (g.code === IN) { m.visible = true; m.position.copy(g.box); m.scale.setScalar(base * Math.min(1, g.t * 3)); }
      else if (g.code === HAD) { // on the shell, one on top of the other
        const j = n++, s = R ? R.size || 1.9 : 1.9; if (R) { _a.copy(R.pos); _a.y += s * (0.24 + 0.075 * j) + 0.02 * Math.sin(T * 5 + j); _a.x -= Math.sin(R.yaw) * s * 0.08 * (j % 2 ? 1 : -1); _a.z -= Math.cos(R.yaw) * s * 0.08 * (j % 2 ? 1 : -1); } else _a.copy(g.from);
        const u = Math.min(1, g.t / 0.28); m.position.lerpVectors(g.from, _a, u); if (u < 1) m.position.y += Math.sin(u * Math.PI) * 0.5; m.scale.setScalar(base * lerp(1, 0.62, u)); m.rotation.y += dt * 1.5;
      } else if (g.code === LOOSE) { const u = Math.min(1, g.t / 0.85); m.position.lerpVectors(g.from, g.lie, u); m.position.y += Math.sin(u * Math.PI) * 3.1; m.rotation.x = u < 1 ? g.t * 9 : 0; m.rotation.y += dt * (u < 1 ? 8 : 1.2); const left = K.loose - (play.t - this.S.t); m.scale.setScalar(base * 1.1 * clamp(left / 0.6, 0, 1)); }
      else if (g.code < GONE) { // to whoever has it now, and gone
        const s = g.code === BOTH ? this.runner : g.code - OWN, O = play.turtle(s), u = Math.min(1, g.t / 0.45); if (O) _a.copy(O.pos).setY(O.pos.y + 1.6); else _a.copy(g.from); if (g.code === BOTH && !this.solo) { this.H.handle(1, _b); if (g.i % 2) _a.lerp(_b, u); }
        m.position.lerpVectors(g.from, _a, u); m.position.y += Math.sin(u * Math.PI) * 1.2; m.rotation.y += dt * 12; m.scale.setScalar(base * (1 - u * u)); if (u >= 1) m.visible = false;
      } else m.visible = false;
    }
  }

  // ---------------------------------------------------------------- the screen
  screen(e, tire) {
    const { play } = this, S = this.S, h = this.holder, n = S.c.filter((c) => c === HAD).length;
    const side = (s) => ({ v: String(S.pts[s]), k: s === h && S.st === 'up' ? 1 - tire : null, hot: s === h && tire > 0.65 });
    play.score(side(0), this.solo ? null : side(1), `${S.turn + 1} of ${K.turns}`);
    const o = this.solo ? null : play.turtle(1 - play.me); if (o && S.st !== 'up' && !S.shut) play.pin(1, _a.copy(o.pos).setY(o.pos.y + 1.7), play.name(1 - play.me), play.tint(1 - play.me)); else play.whereIs(1);
    this.warnT = (this.warnT || 0); if (!this.solo && tire > 0.72 && play.t > this.warnT) { this.warnT = play.t + lerp(0.8, 0.35, tire); this.sound('groan', 0.5 + 0.5 * tire); }
    void e; void n;
  }
  // before "go": the hatch from the front, somebody's gold behind the bars
  frame(t) {
    const G = this.play.game, C = this.cam, far = t < -1.35 || t === -9; if (!far) { if (G.rig.override === C) G.rig.override = null; return; }
    const a = 0.35 + 0.05 * Math.sin(G.time * 0.3); this.H.toWorld(Math.sin(a) * 11, 5.4, Math.cos(a) * 11, C.pos); this.H.toWorld(0, 0.6, 0, C.look);
    if (G.rig.override !== C) { G.rig.override = C; G.rig.blend = 1; G.rig.pos.copy(C.pos); G.rig.look.copy(C.look); G.rig.fov = C.fov; }
  }
  // the end of it: whoever has less sits inside
  over() { const P = this.play.P; this.finT = 0; this.cut = this.snapped = false; this.over_ = true; P.mod = P.turnMod = 1; P.control = false; this.H.peek.w = 0; for (let i = 0; i < 2; i++) this.play.pin(i, null); for (const p of this.H.props) p.visible = false; for (const g of this.gold) if (g.code !== IN) { g.code = GONE; } }
  finale(dt) {
    const { play } = this, G = play.game, C = this.cam, H = this.H, P = play.P, r = play.res || {}, T = (this.finT += dt); if (T < 0.15) return;
    const s = play.me, lose = !this.solo && r.win >= 0 && r.win !== s, tie = !this.solo && !(r.win >= 0), x = this.solo ? 0 : tie ? (s ? 1.6 : -1.6) : lose ? -0.4 : 1.3;
    H.toWorld(x, lose ? 0.72 : K.rim + 1.05 + 0.08 * Math.sin(G.time * 1.3 + s), lose ? 1.1 : 0.5, P.pos); P.vel.set(0, 0, 0); P.yaw = P.aimYaw = K.yaw + (lose ? 0.1 : x > 0 ? -0.25 : 0.25); P.pitch = P.aimPitch = lose ? 0.12 : 0.02; P.roll = 0.04 * Math.sin(G.time + s);
    H.toWorld(1.6 + 0.3 * T, 3.7, K.deep / 2 + 5.6 - 0.25 * Math.min(T, 4), C.pos); H.toWorld(0, 1.2, 0.4, C.look);
    if (!this.cut) { this.cut = true; G.rig.override = C; G.rig.pos.copy(C.pos); G.rig.look.copy(C.look); G.rig.fov = C.fov; } G.rig.blend = 1;
    if (!this.snapped && T > 1.7) { this.snapped = true; play.snap(this.solo ? 'The hatch, and who opened it' : tie ? 'Nobody let go' : `${play.name(r.win)} on top, ${play.name(1 - r.win)} below`); }
  }
  card(res) {
    const { play } = this, [a, b] = res.pts, L = res.let, full = res.all;
    if (res.win == null) { const R = this.part ? { best: null } : play.record('slab', a); return { title: a >= full ? 'All of it' : a > full * 0.6 ? 'A good haul' : a ? 'Some of it' : 'Not a coin', sub: this.part ? 'Finished for the both of you' : R.fresh ? (R.was != null ? `Your best yet. It was ${R.was}` : 'Your first haul') : `Your best is ${R.best}`, cells: [[`${a} of ${full}`, 'worth of gold'], [this.locks ? times(this.locks) : 'never', 'locked in']] }; }
    const none = !L[0] && !L[1], cells = [[String(a), play.name(0), 0], [String(b), play.name(1), 1], [String(res.both), 'brought out together']], F = play.game.treasures;
    const who = (i) => (L[i] ? `${play.name(i)} let go ${times(L[i])}` : `${play.name(i)} never let go`);
    if (res.win === -1) return { title: none ? 'You can trust each other' : 'Even', sub: none ? (res.both >= full ? 'All of the gold, and nobody let go' : 'Nobody let go') : `${who(0)}, ${who(1)}`, cells, ...(none ? { find: F.roll(play.random(78)(), { rare: true }) } : {}) };
    return { title: `${play.name(res.win)} has more`, sub: none ? 'And nobody let go' : `${who(0)}, ${who(1)}`, cells };
  }

  // ---------------------------------------------------------------- sounds
  sound(kind, v = 1, i = 0) {
    const A = this.play.game.audio; if (!A || !A.ready) return; const t = A.now, note = (m, at = 0, g = 0.2) => A.pluck(t + at, 440 * 2 ** ((m - 69) / 12), g * v);
    if (kind === 'clang') { for (const [f, d, g] of [[196, 1.1, 0.2], [311, 0.8, 0.14], [523, 0.5, 0.08], [831, 0.3, 0.05]]) A.tone(t, 'triangle', f * (0.98 + 0.04 * Math.random()), f * 0.985, d, g * v); A.noiseHit(t, 0.12, 'bandpass', 1500, 500, 0.4 * v, 0.9); A.tone(t, 'sine', 88, 42, 0.3, 0.42 * v); }
    else if (kind === 'groan') { A.tone(t, 'sawtooth', 74 + 20 * Math.random(), 58, 0.5, 0.05 * v); A.noiseHit(t, 0.4, 'bandpass', 320, 180, 0.2 * v, 5); }
    else if (kind === 'lift') { A.tone(t, 'sawtooth', 52, 96, 0.6, 0.06 * v); A.noiseHit(t, 0.6, 'bandpass', 220, 620, 0.26 * v, 3); }
    else if (kind === 'slip') { A.tone(t, 'sine', 520, 150, 0.45, 0.16 * v); A.noiseHit(t, 0.4, 'bandpass', 900, 260, 0.2 * v, 1.5); }
    else if (kind === 'coin') { note(79 + i * 2, 0, 0.16); note(91 + i * 2, 0.05, 0.1); }
    else if (kind === 'bank') { note(72 + (i % 6) * 2, 0.03 * i, 0.2); note(84 + (i % 6) * 2, 0.03 * i + 0.06, 0.12); }
    else if (kind === 'lost') A.tone(t, 'triangle', 220, 160, 0.16, 0.16 * v);
    else if (kind === 'all') [72, 76, 79, 84].forEach((m, k) => note(m, k * 0.07, 0.2));
    else if (kind === 'turn') { note(67, 0, 0.16); note(72, 0.1, 0.16); }
    else if (kind === 'out') { A.noiseHit(t, 0.3, 'bandpass', 500, 2400, 0.3 * v, 1.2); note(76, 0.05, 0.18); }
  }

  // ---------------------------------------------------------------- a crude player, for the tests: some let go early, some late, some never
  robot(dt) {
    if (this.play.phase !== 'run' || this.over_) return;
    const { play } = this, P = play.P, I = play.game.input, S = this.S, H = this.H, B = (this.bots ||= {})[play.n] ||= { mean: Math.random(), brave: 3 + Math.random() * 3, care: 0.5 + Math.random() * 2, tapT: 0, turn: -1, nerve: 0 };
    for (const k of ['KeyW', 'KeyA', 'KeyD', 'Space', 'KeyC']) I.keys.delete(k);
    if (B.turn !== S.turn) { B.turn = S.turn; B.nerve = Math.random(); B.goal = 1 + Math.round(Math.random() * 4); I.keys.delete('KeyE'); }
    const go = (v, stop = 0.6) => { _b.copy(v).sub(P.pos); const d = Math.hypot(_b.x, _b.z), e = clamp(wrapAngle(Math.atan2(_b.x, _b.z) - P.yaw), -1.3, 1.3); P.aimYaw = P.yaw + damp(wrapAngle(P.aimYaw - P.yaw), e, 9, dt); P.aimPitch = damp(P.aimPitch, clamp(Math.atan2(_b.y, Math.max(d, 0.5)), -0.8, 0.8), 7, dt); if (d > stop && Math.abs(e) < 1.1) I.keys.add('KeyW'); return d; };
    const e = play.t - S.t, me = play.me, had = S.c.filter((c) => c === HAD).length, loose = this.gold.filter((g) => g.code === LOOSE);
    if (S.st === 'after' && S.shut && me === this.runner) { if ((B.tapT -= dt) < 0) { B.tapT = 0.17 + Math.random() * 0.1; I.pressed.add('KeyE'); } return; }
    if (S.st === 'after') { I.keys.delete('KeyE'); const g = loose.sort((a, b) => a.lie.distanceTo(P.pos) - b.lie.distanceTo(P.pos))[0]; if (g) go(g.lie, 0.2); return; }
    if (me === this.holder && !this.solo) {
      if (S.st === 'rest') { if (go(H.handle(1, _a), 1.4) < K.handle - 0.6) I.keys.add('KeyE'); }
      else if (S.st === 'up') { const o = play.turtle(this.runner), drop = B.nerve < B.mean && had >= B.goal && o && this.under(o.pos) && H.toLocal(o.pos, _d).z < 1.6; if (drop) I.keys.delete('KeyE'); else I.keys.add('KeyE'); }
      return;
    }
    if (S.st === 'rest') { if (this.solo) { if (go(H.handle(1, _a), 1) < K.handle - 0.8) I.pressed.add('KeyE'); } else go(H.toWorld(0, 2.6, K.deep / 2 + 4.5, _a), 1.5); return; }
    const inn = !!H.inside.me, box = this.gold.filter((g) => g.code === IN), late = !this.solo && e > K.strength - 1.6 - B.care, full = had >= B.brave || (this.solo && this.creaks >= (B.care < 1 ? 3 : 2)) || late || !box.length;
    if (inn && full) { const l = H.toLocal(P.pos, _d); go(H.toWorld(clamp(l.x, -3.2, 3.2), K.rim + 0.8, K.deep / 2 + 4, _a), 0.2); if (Math.abs(wrapAngle(P.yaw - K.yaw)) < 0.5 && P.dashCD <= 0) I.pressed.add('ShiftLeft'); }
    else if (!inn && (full || (this.solo && this.creaks >= 2))) { if (S.st === 'up' && box.length && !late && !(this.solo && this.creaks >= 2) && !had) go(H.toWorld(0, K.rim + 0.9, 0, _a)); else go(H.toWorld(0, 2.6, K.deep / 2 + 5, _a), 1.5); }
    else if (box.length) { const g = box.sort((a, b) => a.box.distanceTo(P.pos) - b.box.distanceTo(P.pos))[0]; if (inn) go(_a.copy(g.box).setY(H.y + 0.7), 0.3); else { const l = H.toLocal(P.pos, _d); go(l.z > K.deep / 2 ? H.toWorld(clamp(l.x, -3, 3), K.rim + 0.8, K.deep / 2 - 1.4, _a) : H.toWorld(l.x > 0 ? 8 : -8, 3, K.deep / 2 + 4, _a), 0.2); } }
  }

  // ---------------------------------------------------------------- always there, shut, with something glinting under the bars
  static World = class {
    constructor(play) {
      this.play = play; this.H = new Hatch(play.game, play.game.treasures); this.playing = false; this.me = {};
      this.door = play.door({ id: 'slab', at: this.H.handle(1, new THREE.Vector3()), r: 6, text: 'Something glints under the hatch', when: () => !this.playing });
      this.rest();
    }
    rest() { const r = [[-2.6, -1.2], [0.4, 0.9], [2.9, -0.3], [-0.9, -2.1], [1.9, 1.7]], H = this.H; H.coins.forEach((m, i) => { H.toWorld(r[i % 5][0], 0.06, r[i % 5][1], m.position); m.rotation.set(0, i * 2, 0); m.scale.setScalar(K.coinSize); m.visible = true; }); H.prizes.forEach((p, i) => { p.visible = i === 0; if (!i) { H.toWorld(1.2, 0.06, -2.4, p.position); p.scale.setScalar(1.15); } }); this.near = true; }
    update(dt) {
      const G = this.play.game, P = G.player, H = this.H, d = Math.hypot(G.camera.position.x - K.at[0], G.camera.position.z - K.at[1]), on = this.playing || d < 105;
      if (on !== this.on) { this.on = on; H.show(on); if (on && !this.playing) this.rest(); }
      if (!on) return; H.update(dt, G.time);
      if (!this.playing) { H.lift = 0; if (P.mode === 'swim') H.keep(P, 'me', dt, true); }
    }
  };
}
