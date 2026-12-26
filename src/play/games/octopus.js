// That is not a hat. A grumpy octopus in a jar wants one particular hat out of ten, and will not say which.
//
//   his wish     one of game.hats.list. It is never the first that he is brought: if it was, he has already changed his mind
//                (nothing had been told yet, so nothing that is told later is a lie)
//   what he says a hat has up to three signs (tall, round, shiny). When he has it on, each of ITS signs turns gold (he wants
//                that) or is struck out (he does not); what he has told stays on the screen. His skin says how many of the
//                three are as he wants them, also those the hat has not: pale and prickly none, deep red and smooth all
//   a hat        `st`: sand, held (in a beak), try (he has it), worn (on a turtle's head), done (he said no, it lies by the jar)
//   the word     the lead's window keeps the ten and says what changed (`tell`), and repeats it in the stream. Both windows then
//                do the same with it (`turn`): his acting runs from the moment the try began, on the round's own clock
//   the theft    is judged on the screen of the one who bumps
//
// He himself is in ../octopus-actor.js, what he does with a hat in ../octopus-acts.js, the numbers in ../tune.js.
import * as THREE from 'three';
import { clamp, damp, lerp, smoothstep, wrapAngle } from '../../core/util.js';
import { addCollider } from '../../world/colliders.js';
import { OCTOPUS as K } from '../tune.js';
import { OctopusActor } from '../octopus-actor.js';
import { AT, tryOn, bliss, giveUp, fidget } from '../octopus-acts.js';
import { TRAITS, ToldPill, SignLights, signsOf } from '../octopus-signs.js';

const ST = ['sand', 'held', 'try', 'worn', 'done'], SKIN = ['#e8efec', '#c9b090', '#e8822e', '#e0301c'], IDLE = '#96512f';
const TAU = Math.PI * 2, day = () => new Date().toLocaleDateString('en-CA');
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _f = new THREE.Vector3();
const the = (d) => `the ${d.name.toLowerCase()}`;

export class OctopusHat {
  static meta = {
    id: 'octopus', name: 'That is not a hat', tab: 'Octopus', short: 'A grumpy octopus wants a hat', low: true, hold: 3.8,
    line: 'He wants one particular hat. First to bring the right one wins',
    solo: 'He wants one particular hat. Watch his skin: red is warm',
    keys: '<b>E</b> pick up, offer',
  };

  constructor(play) {
    this.play = play;
    const G = play.game;
    this.W = play.worlds.octopus || (play.worlds.octopus = new OctopusHat.World(play));
    this.A = this.W.A;
    this.H = G.hats.list.map((d, i) => ({ i, d, node: this.W.nodes[d.id], st: 'sand', who: -1, x: 0, y: 0, z: 0, yaw: 0, tilt: 0, fly: null, at: new THREE.Vector3() }));
    this.told = new ToldPill(); this.lights = new SignLights(G.scene);
    this.eyes = [new THREE.Vector3(), new THREE.Vector3()]; // where the two of them have theirs
    this.start0 = new THREE.Vector3(); this.cam = { pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 46, follow: 60, lambda: 60 };
    this.live = false;
  }

  // ---------------------------------------------------------------- a round
  setup() {
    const { play } = this, G = play.game, r = play.random(3);
    this.live = this.W.playing = true;
    this.solo = !play.pair;
    this.q = 0; this.tries = []; this.busy = null; this.took = [0, 0]; this.mercy = [-9, -9]; this.over_ = null; this.want = false; this.hope = null; this.hopeT = 0; this.bumped = -9; this.idleT = 4; this.nagT = 0; this.bubT = 0; this.heat = -1; this.heatT = 0; this.part = false; this.hand = null;
    // his wish, and the one he takes to if the first try happens to be right
    const o = this.H.map((h) => h.i); for (let i = o.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [o[i], o[j]] = [o[j], o[i]]; } this.wishes = o;
    this.lay(r);
    this.W.bare(); this.A.rest(); this.A.mood('idle', 9); this.A.act([]); this.lights.clear();
    this.told.show(false); this.told.skin(IDLE); for (let i = 0; i < 3; i++) this.told.set(i, 0);
    // side by side before him
    for (const s of this.solo ? [0] : [0, 1]) if (s === play.me) {
      const a = K.yaw + (this.solo ? 0 : s ? 0.13 : -0.13), x = K.x + Math.sin(a) * K.start, z = K.z + Math.cos(a) * K.start, y = this.A.foot + 2.3;
      G.player.placeAt(this.start0.set(x, Math.max(y, this.A.floor(x, z) + 1.6), z), a + Math.PI, 'swim');
    }
    this.frame(-9);
  }
  // the ten, spread round him on open sand, none right behind another
  lay(r) {
    const put = [], F = (x, z) => this.A.floor(x, z), R = this.play.game.reef;
    const sx = K.x + Math.sin(K.yaw) * K.start, sz = K.z + Math.cos(K.yaw) * K.start, turn = r() * TAU, slots = this.H.map((_, i) => i).sort(() => r() - 0.5);
    for (const h of this.H) {
      const far = h.d.id === 'bucket'; let best = null, bs = -1e9;
      for (let t = 0; t < 26; t++) {
        const a = turn + ((slots[h.i] + 0.15 + 0.7 * r()) / 10) * TAU, d = far ? lerp(K.bucketFar, K.far + 1, r()) : lerp(K.near, K.far, Math.sqrt(r())), x = K.x + Math.sin(a) * d, z = K.z + Math.cos(a) * d;
        const rock = R ? R.rockY(x, z) > R.surface(x, z) - 0.05 : false, slope = Math.abs(F(x + 0.6, z) - F(x - 0.6, z)) + Math.abs(F(x, z + 0.6) - F(x, z - 0.6));
        let gap = Math.hypot(x - sx, z - sz) - 1; for (const p of put) gap = Math.min(gap, Math.hypot(p.x - x, p.z - z));
        const sc = Math.min(gap, K.apart) - (rock ? 9 : 0) - slope * 4 + r() * 0.2; if (sc > bs) { bs = sc; best = { x, z }; }
      }
      put.push(best); const n = h.node;
      Object.assign(h, { st: 'sand', who: -1, where: '', moved: false, x: best.x, z: best.z, y: F(best.x, best.z), yaw: r() * TAU, tilt: 0.12 + 0.2 * r(), fly: null });
      this.play.game.scene.add(n); n.visible = true; this.rest(h);
    }
  }
  // lying in the sand, a little askew, a little sunk
  rest(h) { h.node.position.set(h.x, h.y - 0.06, h.z); h.node.rotation.set(Math.sin(h.yaw) * h.tilt, h.yaw, Math.cos(h.yaw) * h.tilt); h.node.scale.setScalar(1.25); }

  start() { this.told.show(true); this.play.game.rig.override = null; this.A.look(null); this.still = 0; this.watch = false; }
  stop() {
    if (!this.live) return; this.live = this.W.playing = false;
    this.told.show(false); this.lights.clear();
    for (const h of this.H) { h.fly = null; if (this.A.load === h.node || this.A.hat === h.node) this.A.drop(); h.node.visible = false; h.node.scale.setScalar(1); this.play.game.scene.add(h.node); }
    this.hush(true); this.A.rest(); this.A.act([]); this.W.dress(true);
  }
  // her hat of the day comes off while his are being tried
  hush(show) { const G = this.play.game; for (const T of [G.player, G.coop.partner]) { const w = T && T.model && G.hats.worn.get(T.model); if (w) w.node.visible = show || !this.H.some((h) => h.st === 'worn' && this.play.turtle(h.who) === T); } }

  // ---------------------------------------------------------------- what is true
  get wish() { const [a, b] = this.wishes; return this.tries.length && this.tries[0].i === a ? b : a; }
  held(s) { return this.H.find((h) => h.st === 'held' && h.who === s) || null; }
  score(i) { const a = this.H[i].d, w = this.H[this.wish].d; return TRAITS.reduce((n, k) => n + (a[k] === w[k] ? 1 : 0), 0); }
  // 1: he wants it, -1: he does not, 0: not asked yet
  known(k, upto = this.tries.length) { for (let n = 0; n < upto; n++) if (this.H[this.tries[n].i].d[k]) return this.H[this.wish].d[k] ? 1 : -1; return 0; }

  // the whole of it in a few numbers
  tell() { return { q: this.q, h: this.H.map((h) => ST.indexOf(h.st) * 3 + h.who + 1), x: this.H.filter((h) => h.moved).map((h) => [h.i, Math.round(h.x * 10) / 10, Math.round(h.z * 10) / 10]), t: this.tries.map((t) => [t.i, t.s]), b: this.busy ? [this.busy.i, this.busy.s, Math.round(this.busy.t * 100) / 100] : 0, k: this.took }; }
  pack() { return this.tell(); }
  apply(d) { if (d.q > this.q) this.turn(d); }
  // the lead changed something: do it here as well as there
  change(fn) { const was = this.tell(); fn(); const now = this.tell(); now.q = was.q + 1; this.undo(was); this.play.send('st', now); this.turn(now); }
  undo(d) { d.h.forEach((c, i) => { this.H[i].st = ST[Math.floor(c / 3)]; this.H[i].who = (c % 3) - 1; }); this.tries = d.t.map(([i, s]) => ({ i, s })); this.busy = d.b ? { i: d.b[0], s: d.b[1], t: d.b[2] } : null; this.took = d.k; }
  turn(d) {
    const was = this.H.map((h) => [h.st, h.who]), b0 = this.busy;
    for (const [i, x, z] of d.x) { const h = this.H[i]; if (!h.moved || Math.hypot(h.x - x, h.z - z) > 0.3) { h.moved = true; h.x = x; h.z = z; h.y = this.A.floor(x, z); } }
    this.q = d.q; this.undo(d); this.hope = null;
    if (this.busy && (!b0 || b0.i !== this.busy.i)) this.show(this.busy);
    this.H.forEach((h, i) => { const [st, who] = was[i]; if (h.st !== st || h.who !== who) this.moved(h, st, who); });
  }
  // one of the ten has gone from one place to another: how that looks and sounds
  moved(h, st, who) {
    const { play } = this, G = play.game, me = play.me;
    if (h.st === 'held') {
      h.fly = null; this.put(h, h.who, 'beak');
      if (st === 'held') { // stolen
        const v = play.turtle(who); this.sound('steal', h.who === me ? 1 : 0.8);
        if (h.who === me) play.say('Mine now', 'good', 1000); else if (who === me) { play.say(`${play.name(h.who)} took it`, 'bad', 1300); G.rig.shake(0.35); }
        if (v) G.particles.bubbles.burst(v.headPos || v.pos, 14, 2, 1.2, 0.09, undefined, 0.4);
      } else { this.sound('take', h.who === me ? 1 : 0.4); G.particles.sand && G.particles.sand.burst(_a.set(h.x, h.y + 0.1, h.z), 10, 1.2, 0.9, 0.12, undefined, 0.5); }
    } else if (h.st === 'worn') { if (!h.fly && h.where !== 'head') this.fling(h); }
    else if (h.st === 'done') { const n = this.H.filter((q) => q.st === 'done').length - 1, a = K.yaw + 2.2 + n * 0.62; h.x = K.x + Math.sin(a) * (2.6 + (n % 2) * 0.7); h.z = K.z + Math.cos(a) * (2.6 + (n % 2) * 0.7); h.y = this.A.floor(h.x, h.z); this.toss(h, () => this.rest(h)); }
    else if (h.st === 'sand') { this.toss(h, () => this.rest(h)); if (who === me && st === 'held') { G.rig.shake(0.35); play.say('Knocked loose', 'bad', 1000); } this.sound('steal', 0.7); }
  }
  // in a beak, or on a head: part of that turtle from now on
  put(h, s, where) {
    const T = this.play.turtle(s); if (!T || !T.model || !T.model.headGroup) return false; const M = T.model, S = this.play.game.hats.seat(M), H = M.head, k = S.w * H.scale.x * 0.98, n = h.node; M.headGroup.add(n);
    if (where === 'beak') { n.position.set(0, H.position.y - 0.2 * H.scale.y, H.position.z + H.scale.z * 1.35 + k * 0.62); n.scale.setScalar(k * 1.3); n.rotation.set(0.2, 0.4, 0.12); } // (held high and well out: from behind her own shell hid it)
    else { n.position.set(0, (S.y - 0.1) * H.scale.y + H.position.y, -0.22 * H.scale.z + H.position.z); n.scale.setScalar(k * 1.15); n.rotation.set(-0.12, 0, 0.14); }
    h.where = where; return true;
  }
  // through the water in a bow, turning over: onto the sand...
  toss(h, then) { const n = h.node; this.play.game.scene.attach(n); h.fly = { t: 0, T: 0.75, from: n.position.clone(), to: () => _b.set(h.x, h.y, h.z), up: 1.6, then, s0: n.scale.x, s1: 1.25 }; }
  // ... or onto somebody's head, wherever that has got to
  fling(h) {
    const n = h.node, s = h.st === 'worn' ? h.who : this.busy ? this.busy.s : 0; this.play.game.scene.attach(n);
    h.fly = { t: 0, T: AT.land - AT.fling, from: n.position.clone(), to: () => { const T = this.play.turtle(s); return _b.copy(T ? T.headPos || T.pos : this.A.group.position); }, up: 1.1, s0: n.scale.x, s1: 1.25, then: () => {
      const G = this.play.game; if (!this.put(h, s, 'head')) { n.visible = false; return; }
      const T = this.play.turtle(s); G.particles.bubbles.burst(T.headPos || T.pos, 12, 1.6, 1.1, 0.08, undefined, 0.5); this.sound('land', s === this.play.me ? 1 : 0.5); if (s === this.play.me) { G.rig.shake(0.3); T.vel.y -= 1.6; } this.hush(false);
    } };
  }
  // a try begins, for both
  show(b) {
    const h = this.H[b.i], d = h.d, W = this.H[this.wish].d;
    this.eyesOf(b.s); this.lights.clear(); this.lights.lay([0, 1, 2].filter((i) => d[TRAITS[i]]));
    h.at.setFromMatrixPosition(h.node.matrixWorld); h.where = ''; this.play.game.scene.attach(h.node);
    this.heatT = 0;
    tryOn(this.A, {
      node: h.node, from: h.at, eyes: this.eyes[b.s], score: this.score(b.i), right: b.i === this.wish, name: d.name, late: clamp(this.play.t - b.t, 0, 1.2),
      light: (i) => { const k = TRAITS[i]; if (!d[k]) return; const yes = !!W[k]; this.lights.light(i, yes); this.told.set(i, yes ? 1 : -1); this.sound(yes ? 'yes' : 'not', 1, i); },
      say: (t, kind) => this.play.say(t, kind, 1500),
      fling: () => this.fling(h), keep: () => {},
    });
  }

  // ---------------------------------------------------------------- what somebody asks for. The lead's window decides
  ask(k, i = 0) { if (this.play.lead) this.judge(k, i, this.play.me); else this.play.send('ask', { k, i }); }
  on(k, d, from) { if (k === 'st') { if (d.q > this.q) this.turn(d); } else if (k === 'ask' && this.play.lead) this.judge(d.k, d.i, from); else if (k === 'bump') this.pushed(d); }
  judge(k, i, s) {
    const t = this.play.t, mine = this.held(s); if (this.play.phase !== 'run' || this.over_) return;
    if (k === 'take') { const h = this.H[i]; if (h && h.st === 'sand' && !mine) this.change(() => { h.st = 'held'; h.who = s; }); }
    else if (k === 'offer') { if (mine && !this.busy) this.change(() => { mine.st = 'try'; mine.who = -1; this.busy = { i: mine.i, s, t }; this.tries.push({ i: mine.i, s }); }); }
    else if (k === 'bump') {
      const v = 1 - s, h = this.held(v), V = this.play.turtle(v); if (!h || !V || t - this.mercy[v] < K.peace || this.fromHim(V.pos) < K.safe) return;
      this.mercy[v] = t; if (!mine) this.mercy[s] = t; // (nor is it snatched straight back)
      const F = this.play.turtle(s);
      this.change(() => { this.took = this.took.map((n, q) => n + (q === s ? 1 : 0)); if (!mine) { h.who = s; } else { h.st = 'sand'; h.who = -1; h.moved = true; h.x = V.pos.x + 1.2 * Math.sin(V.yaw + 1.6); h.z = V.pos.z + 1.2 * Math.cos(V.yaw + 1.6); h.y = this.A.floor(h.x, h.z); } });
      if (F) { _a.copy(V.pos).sub(F.pos).normalize(); const p = { v, x: _a.x, y: _a.y * 0.4, z: _a.z }; this.play.send('bump', p); this.pushed(p); }
    }
  }
  pushed(d) { const P = this.play.P; if (d.v === this.play.me) { P.vel.x += d.x * K.bumpPush; P.vel.y += d.y * K.bumpPush; P.vel.z += d.z * K.bumpPush; P.spinT = 0.5; } }
  fromHim(p) { return Math.hypot(p.x - K.x, p.z - K.z); }

  // the lead's clock
  rule(t) {
    const b = this.busy;
    if (b) {
      const e = t - b.t, right = b.i === this.wish;
      if (right && e >= AT.keep) { this.end(b.s); return; }
      if (!right && e >= AT.land) this.change(() => { for (const h of this.H) if (h.st === 'worn' && h.who === b.s) { h.st = 'done'; h.who = -1; } this.H[b.i].st = 'worn'; this.H[b.i].who = b.s; this.busy = null; });
    } else if (t > K.end) this.end(-1);
  }
  end(win) {
    if (this.over_) return; const n = [0, 1].map((s) => this.tries.filter((q) => q.s === s).length), lose = 1 - win;
    // the one who lost goes home in the worst he was brought by them (or the worst there is)
    let worst = null; if (!this.solo && win >= 0) { const own = this.tries.filter((q) => q.s === lose).map((q) => q.i), from = own.length ? own : this.H.map((h) => h.i).filter((i) => i !== this.wish); worst = from.reduce((a, b) => (this.score(b) < this.score(a) ? b : a)); }
    this.over_ = true; this.play.finish({ win: this.solo ? null : win, got: win >= 0, i: this.wish, n, t: Math.round(this.play.t * 10) / 10, k: this.took, worst });
  }
  over(res) {
    const { play } = this, G = play.game; this.over_ = true; for (const i of [0, 1, 2]) play.pin(i, null); play.keyHint(''); this.told.show(false); this.lights.clear(); this.finT = 0; this.snapped = this.cut = false; play.P.mod = 1;
    const s = res.got ? (this.tries.length ? this.tries[this.tries.length - 1].s : 0) : play.me; this.fin = this.solo ? 0 : s;
    if (res.got) {
      const h = this.H[res.i]; if (this.A.hat !== h.node) { h.node.visible = true; this.A.wear(h.node); } h.st = 'try';
      bliss(this.A, this.eyes[this.fin]);
      if (play.lead) {
        G.home.set('octopus.hat', { id: this.H[res.i].d.id, day: day(), by: String(play.name(this.fin)).slice(0, 24) });
        if (res.worst != null) G.hats.wear(1 - res.win, this.H[res.worst].d.id, 'octopus');
      }
    } else giveUp(this.A, this.eyes[play.me]);
  }

  // the other one is gone: what she had falls to the sand, and this one goes on with what is known
  alone(was) {
    this.solo = true; this.part = true;
    for (const h of this.H) if (h.who >= 0) { const mine = h.who === was; if (mine) h.who = 0; else if (h.st === 'held') { h.st = 'sand'; h.who = -1; h.fly = null; this.play.game.scene.add(h.node); this.rest(h); } else { h.st = 'done'; h.who = -1; h.fly = null; h.node.visible = false; this.play.game.scene.add(h.node); } }
    for (const q of this.tries) q.s = 0; this.took = [0, 0]; if (this.busy) this.busy.s = 0;
    const e = this.eyes[was]; if (was === 1) this.eyes = [e, this.eyes[0]];
  }

  // ---------------------------------------------------------------- every frame
  eyesOf(s) { const T = this.play.turtle(s); if (T) { this.eyes[s].copy(T.headPos || T.pos); } return this.eyes[s]; }
  update(dt, t) {
    const { play } = this, G = play.game, P = play.P, run = play.phase === 'run';
    this.eyesOf(0); if (!this.solo) this.eyesOf(1);
    for (const h of this.H) this.move(h, dt);
    this.lights.update(dt, this.A.crownAt(_a, 1.75));
    if (play.phase === 'end') { this.finale(dt); return; }
    if (play.phase === 'wait' || play.phase === 'count') { this.frame(t); P.pos.copy(this.start0); P.vel.set(0, 0, 0); return; } // (held there: a chapter begun by two moves each of them aside)
    this.stage(dt, P);
    const mine = this.held(play.me), d = this.fromHim(P.pos);
    P.mod = damp(P.mod, mine ? K.carry : 1, 5, dt);
    // (a soft lid, so nobody goes up for air in the middle of it)
    if (P.pos.y > -1.6) P.vel.y -= (P.pos.y + 1.6) * 14 * dt;
    const out = d - (K.far + 13); if (out > 0) { P.vel.x -= ((P.pos.x - K.x) / d) * Math.min(out, 4) * 7 * dt; P.vel.z -= ((P.pos.z - K.z) / d) * Math.min(out, 4) * 7 * dt; }
    if (run) { this.hands(P, mine, d, dt); if (!this.solo) this.ram(P); if (play.lead) this.rule(play.t); if (play.phase !== 'run') return; }
    this.mind(dt, t); this.screen(dt, t, mine, d);
  }
  // Whoever has brought him something and lies still gets a seat in the front row. The first touch of a key ends it
  stage(dt, P) {
    const G = this.play.game, I = G.input, C = this.cam, b = this.busy, moves = I.down('KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'KeyC', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'ArrowDown') || I.sprint || P.dashT > 0;
    this.still = moves ? 0 : (this.still || 0) + dt;
    const on = this.still > 0.3 && this.fromHim(P.pos) < 11 && (b || (this.watch && this.A.busy())); this.watch = !!(on && (b || this.watch));
    if (!on) { if (G.rig.override === C) G.rig.override = null; return; }
    if (G.rig.override !== C) {
      // (from her side of him, a little to one side, so she is in it too)
      const a = Math.atan2(P.pos.x - K.x, P.pos.z - K.z) + 0.42, r = 7.5; C.pos.set(K.x + Math.sin(a) * r, 0, K.z + Math.cos(a) * r); C.pos.y = Math.max(this.A.foot + 3.1, this.A.floor(C.pos.x, C.pos.z) + 1.2); C.look.set(K.x, this.A.foot + 3.2, K.z); C.follow = C.lambda = 3.2; G.rig.override = C;
    }
  }
  // E, and what it would do now
  hands(P, mine, d, dt) {
    const { play } = this, I = play.game.input, press = I.tap('KeyE', 'Mouse0'); let hint = '';
    if (this.hope) { this.hopeT -= dt; if (this.hopeT <= 0) this.hope = null; }
    this.close = null;
    if (mine) {
      const near = d < K.offer && P.pos.y < this.A.foot + 9;
      if (near && this.busy) { hint = 'One at a time'; if (press) this.want = true; }
      else if (near) { hint = `<b>E</b> Offer ${the(mine.d)}`; if (press || this.want) { this.want = false; this.ask('offer'); this.sound('offer'); } }
      else { this.want = false; hint = `${mine.d.name}${signsOf(mine.d)}`; }
    } else {
      this.want = false; let bd = K.take, h0 = null, nd = 15; P.forward(_f);
      for (const h of this.H) if (h.st === 'sand' && !h.fly) { _a.set(h.x, h.y + 0.5, h.z).sub(P.pos); const q = _a.length(); if (q < bd) { bd = q; h0 = h; } const w = q * (1.6 - _a.dot(_f) / Math.max(q, 0.1)); if (w < nd) { nd = w; this.close = h; } }
      if (h0) { this.close = h0; hint = `<b>E</b> ${h0.d.name}${signsOf(h0.d)}`; if (press && !this.hope) { this.hope = h0; this.hopeT = 0.7; this.ask('take', h0.i); } }
    }
    play.keyHint(hint);
  }
  // into the one who has a hat
  ram(P) {
    const o = 1 - this.play.me, Q = this.play.turtle(o), t = this.play.t; if (!Q || !this.held(o) || t - this.bumped < 0.4) return;
    _a.copy(Q.pos).sub(P.pos); const q = _a.length(); if (q > K.bump) return; _a.multiplyScalar(1 / Math.max(q, 0.01)); const fast = _a.dot(P.vel) - (Q.vel ? _a.dot(Q.vel) : 0);
    if (fast < K.bumpFast || this.fromHim(Q.pos) < K.safe) return; this.bumped = t; P.vel.addScaledVector(_a, -3); this.ask('bump');
  }
  move(h, dt) {
    const f = h.fly, n = h.node;
    if (f) {
      f.t += dt; const u = Math.min(1, f.t / f.T), e = u * u * (3 - 2 * u) * 0.5 + u * 0.5; n.position.lerpVectors(f.from, f.to(), e); n.position.y += Math.sin(u * Math.PI) * f.up; n.rotation.x += dt * 9; n.rotation.z += dt * 5; n.scale.setScalar(lerp(f.s0, f.s1, u));
      if (Math.random() < dt * 24) { const B = this.play.game.particles.bubbles; B.spawn(n.position.x, n.position.y, n.position.z, 0, 0.5, 0, 1.2, 0.07); }
      if (u >= 1) { h.fly = null; f.then(); }
    } else if ((h.st === 'held' || h.st === 'worn')) {
      // (part of that turtle: if her window came back with a new body, it goes along)
      const T = this.play.turtle(h.who); if (T && T.model && n.parent !== T.model.headGroup && !(this.A.load === n)) this.put(h, h.who, h.st === 'held' ? 'beak' : 'head');
      const t = this.play.game.time; if (h.st === 'worn') n.rotation.set(-0.12 + 0.05 * Math.sin(t * 2.1), 0, 0.14 + 0.06 * Math.sin(t * 1.7)); else n.rotation.set(0.35 + 0.08 * Math.sin(t * 2.6), 0.4, 0.12 + 0.1 * Math.sin(t * 1.9));
    }
  }
  // what goes on in him while nobody asks him anything
  mind(dt, t) {
    const A = this.A, { play } = this; if (A.busy()) { this.idleT = 2.5; this.nagT = 0; return; }
    // somebody comes with a hat: an arm goes out for it, whatever he thinks of them
    let who = null, wd = 13; for (const s of this.solo ? [0] : [0, 1]) { const h = this.held(s), T = play.turtle(s); if (h && T) { const d = this.fromHim(T.pos); if (d < wd) { wd = d; who = h; } } }
    if (who && !this.busy) {
      who.at.setFromMatrixPosition(who.node.matrixWorld); const i = A.hand(who.at);
      if (this.hand !== i) { if (this.hand != null) A.reach(this.hand, null); this.hand = i; A.reach(i, (this.palm ||= new THREE.Vector3()).copy(who.at), 6); A.look(who.at); A.face('keen'); A.voice('hm', 0.6); }
      _a.copy(who.at).sub(A.group.position); _a.y -= 2.2; const L = _a.length(); this.palm.copy(A.group.position); this.palm.y += 2.2; this.palm.addScaledVector(_a, Math.min(1, 3.1 / L)); this.idleT = 2; return;
    }
    if (this.hand != null) { A.reach(this.hand, null); this.hand = null; A.look(null); A.face('flat'); }
    // he has been patient long enough: he looks at it, and looks at it
    if (t > K.nag && (this.nagT -= dt) < 0) {
      this.nagT = 7; const w = this.H[this.wish]; if (w.st === 'sand') { const at = (this.point ||= new THREE.Vector3()).set(w.x, w.y + 0.4, w.z), i = A.hand(at); A.act([[0, () => { A.look(at); A.face('stare'); A.voice('huff', 0.7); A.puff(4); }], [0.5, () => A.reach(i, at, 6)], [2.6, () => { A.reach(i, null); A.look(null); }], [3.2, () => A.face('flat')]]); return; }
    }
    if ((this.idleT -= dt) < 0) { this.idleT = 3.5 + Math.random() * 4; fidget(A); }
  }

  // ---------------------------------------------------------------- the screen
  screen(dt, t, mine, d) {
    const { play } = this, G = play.game;
    if (this.busy) { const e = play.t - this.busy.t; if (e > AT.skin) { this.heat = this.score(this.busy.i); this.told.skin(SKIN[this.heat]); this.heatT = 0; } }
    else if (this.heat >= 0 && !this.A.busy() && (this.heatT += dt) > 5) { this.heat = -1; this.A.mood('idle', 1.2); }
    const n = (s) => this.tries.filter((q) => q.s === s).length, w = (s) => (n(s) ? `${n(s)} tried` : ''), c = Math.max(0, Math.floor(t)), mid = `${Math.floor(c / 60)}:${String(c % 60).padStart(2, '0')}`;
    play.score({ v: w(0), hot: !!this.held(0) }, this.solo ? null : { v: w(1), hot: !!this.held(1) }, mid);
    // him, for whoever has something for him; else the nearest hat, by name; and the one who has the other
    play.pin(0, mine && d > 11 ? this.A.crownAt(_a, 0.9) : null, 'Show him', '#ffb08a');
    const h = !mine && !this.watch && G.rig.override !== this.cam && this.close; play.pin(1, h ? _a.set(h.x, h.y + 1.6, h.z) : null, h ? h.d.name : '', '#fff');
    const o = 1 - play.me, q = this.solo ? null : this.held(o), T = q && play.turtle(o); if (T) play.pin(2, _a.copy(T.pos).setY(T.pos.y + 1.9), q.d.name, play.tint(o)); else play.whereIs(2);
    // where bubbles rise, there is a hat
    if ((this.bubT -= dt) < 0) { this.bubT = 0.07; const k = this.H[Math.floor(Math.random() * 10)]; if (k.st === 'sand' && !k.fly) G.particles.bubbles.spawn(k.x + (Math.random() - 0.5) * 0.5, k.y + 0.7, k.z + (Math.random() - 0.5) * 0.5, 0, 0.9 + Math.random() * 0.5, 0, 3.2, 0.06 + Math.random() * 0.09); }
  }
  // before "go": him, from close by. Then back to her, in time
  frame(t) {
    const G = this.play.game, C = this.cam, A = this.A, far = t < -1.35 || t === -9;
    if (!far) { if (G.rig.override === C) G.rig.override = null; return; }
    const a = K.yaw + 0.42 + (this.play.game.time * 0.02) % 0.1, r = 6.2; C.pos.set(K.x + Math.sin(a) * r, A.foot + 2.5, K.z + Math.cos(a) * r); C.look.set(K.x, A.foot + 2.35, K.z);
    if (G.rig.override !== C) { G.rig.override = C; G.rig.blend = 1; G.rig.pos.copy(C.pos); G.rig.look.copy(C.look); G.rig.fov = C.fov; A.look(C.pos); A.act([[0.4, () => A.face('stare')], [1.3, () => { A.arm[0].tapOn = 1; }], [2.6, () => { A.arm[0].tapOn = 0; A.voice('huff', 0.8); A.puff(6); A.face('flat'); }], [3.2, () => A.look(null)]]); }
  }
  // the end of it: he in the middle, whoever brought it beside him
  finale(dt) {
    const { play } = this, G = play.game, C = this.cam, A = this.A, T = (this.finT += dt), r = play.res || {}; if (T < 0.2) return;
    const a = K.yaw + 0.3, P = play.P, s = play.me, side = this.solo ? 1 : s === this.fin ? 1 : -1.25, x = K.x + Math.sin(a) * 1.4 + Math.cos(a) * 2.7 * side, z = K.z + Math.cos(a) * 1.4 - Math.sin(a) * 2.7 * side;
    P.pos.set(x, A.foot + 2.5 + 0.12 * Math.sin(G.time * 1.2 + s), z); P.vel.set(0, 0, 0); P.yaw = P.aimYaw = a - side * 0.75; P.pitch = P.aimPitch = 0.05; P.roll = 0.05 * Math.sin(G.time + s);
    const cr = 7.4 - 0.7 * smoothstep(0, 2.4, T); C.pos.set(K.x + Math.sin(a) * cr, A.foot + 3.0, K.z + Math.cos(a) * cr); C.look.set(K.x + Math.cos(a) * (this.solo ? 0.9 : 0), A.foot + 2.75, K.z - Math.sin(a) * (this.solo ? 0.9 : 0));
    if (!this.cut) { this.cut = true; A.facing(_a.copy(C.pos)); G.rig.override = C; G.rig.pos.copy(C.pos); G.rig.look.copy(C.look); G.rig.fov = C.fov; } G.rig.blend = 1;
    if (!this.snapped && T > 2.1) { this.snapped = true; play.snap(r.got ? `${this.H[r.i].d.name}. He would not take it off` : 'He wanted a hat. He did not get one'); }
  }

  card(res) {
    const { play } = this, w = this.H[res.i].d, low = the(w), sec = (v) => `${Math.round(v)} s`, tries = res.n[0] + res.n[1];
    if (!res.got) return { title: 'He gives up on you', sub: `It was ${low} he wanted`, cells: [[String(tries), 'hats tried'], [sec(res.t), 'of his time']], find: null };
    if (res.win == null) {
      const v = tries * 1000 + Math.min(999, res.t), b = this.part ? { best: null } : play.record('octopus', Math.round(v * 10) / 10, true), say = (q) => `${Math.floor(q / 1000)} ${Math.floor(q / 1000) === 1 ? 'hat' : 'hats'}, ${Math.round(q % 1000)} s`;
      return { title: `${low[0].toUpperCase()}${low.slice(1)}, of course`, sub: this.part ? 'Finished for the both of you' : b.fresh ? (b.was ? `Your best yet. It was ${say(b.was)}` : 'He keeps it on') : `Your best is ${say(b.best)}`, cells: [[String(tries), 'hats tried'], [sec(res.t), 'it took']] };
    }
    const lose = 1 - res.win, bad = the(this.H[res.worst].d), k = res.k;
    const award = (i) => (k[i] > k[1 - i] ? 'Quickest beak' : i === res.win ? 'Reads him like a book' : res.n[i] > res.n[1 - i] ? 'Most hats offered' : 'Best sport');
    return { title: `${play.name(res.win)} knew it was ${low}`, sub: `${play.name(lose)} wears ${bad} until tomorrow`, cells: [[String(res.n[0]), `${play.name(0)} tried`, 0], [String(res.n[1]), `${play.name(1)} tried`, 1], [sec(res.t), 'it took']], award: [award(0), award(1)] };
  }

  // ---------------------------------------------------------------- sounds
  sound(kind, v = 1, i = 0) {
    const A = this.play.game.audio; if (!A || !A.ready) return; const t = A.now, note = (m, at = 0, g = 0.2) => A.pluck(t + at, 440 * 2 ** ((m - 69) / 12), g * v);
    if (kind === 'take') { note(67); note(74, 0.07); A.noiseHit(t, 0.08, 'lowpass', 900, 300, 0.16 * v, 0.8); }
    else if (kind === 'offer') note(72, 0, 0.16);
    else if (kind === 'steal') { A.noiseHit(t, 0.14, 'bandpass', 900, 3800, 0.34 * v, 1.6); A.tone(t + 0.02, 'sine', 380, 1300, 0.12, 0.24 * v); note(79, 0.1, 0.13); }
    else if (kind === 'yes') { note(72 + i * 4, 0, 0.24); note(84 + i * 4, 0.05, 0.12); }
    else if (kind === 'not') A.tone(t, 'triangle', 208, 150, 0.16, 0.2 * v);
    else if (kind === 'land') { A.tone(t, 'sine', 210, 74, 0.16, 0.44 * v); A.noiseHit(t, 0.09, 'lowpass', 1300, 300, 0.3 * v, 0.8); A.tone(t + 0.12, 'triangle', 330, 294, 0.1, 0.1 * v); }
  }

  // ---------------------------------------------------------------- a crude player, for the tests: remembers most of what it saw, picks what still fits, and sometimes goes for the other one's hat
  robot(dt) {
    if (this.play.phase !== 'run' || this.over_) return;
    const { play } = this, P = play.P, I = play.game.input, me = play.me, B = (this.bots ||= {})[play.n] ||= { mind: 0.55 + 0.45 * Math.random(), greed: Math.random(), aim: 0.1 + 0.2 * Math.random(), ph: Math.random() * 9, wait: 0, goal: null, n: -1 };
    for (const k of ['KeyW', 'KeyA', 'KeyD', 'Space', 'KeyC']) I.keys.delete(k);
    I.keys.add('KeyW'); const mine = this.held(me); let to = null, slow = false;
    if (this.play.game.time < B.wait) return;
    if (mine) { to = _a.set(K.x, this.A.foot + 3.4, K.z); if (this.fromHim(P.pos) < K.offer - 1.6) { slow = true; if (!this.busy) I.pressed.add('KeyE'); } }
    else {
      const o = this.solo ? null : this.held(1 - me), Q = o && play.turtle(1 - me);
      if (Q && B.greed > 0.35 && this.fromHim(Q.pos) > K.safe + 1 && Q.pos.distanceTo(P.pos) < 16) { to = _a.copy(Q.pos).addScaledVector(Q.vel, 0.35); if (P.dashCD <= 0 && Q.pos.distanceTo(P.pos) < 5) I.pressed.add('ShiftLeft'); }
      else {
        if (B.n !== this.tries.length || !B.goal || B.goal.st !== 'sand') {
          B.n = this.tries.length; const sure = (h) => TRAITS.every((k) => Math.random() > B.mind || !this.known(k) || (this.known(k) > 0) === !!h.d[k]);
          const L = this.H.filter((h) => h.st === 'sand' && h !== B.goal), F = L.filter(sure), set = F.length ? F : L; B.goal = set.reduce((a, h) => { const c = Math.hypot(h.x - P.pos.x, h.z - P.pos.z) * (0.6 + 0.8 * Math.random()); return !a || c < a.c ? { h, c } : a; }, null)?.h || null; if (this.tries.length) B.wait = play.game.time + 0.3 + Math.random() * 0.9;
        }
        if (B.goal) { to = _a.set(B.goal.x, B.goal.y + 1.3, B.goal.z); if (Math.hypot(B.goal.x - P.pos.x, B.goal.z - P.pos.z) < K.take - 0.9) { slow = true; I.pressed.add('KeyE'); } }
      }
    }
    if (!to) return; if (slow) I.keys.delete('KeyW');
    _b.copy(to).sub(P.pos); const yaw = Math.atan2(_b.x, _b.z) + B.aim * Math.sin(play.t * 1.7 + B.ph), pit = clamp(Math.atan2(_b.y, Math.hypot(_b.x, _b.z)), -0.9, 0.9), e = clamp(wrapAngle(yaw - P.yaw), -1.1, 1.1);
    P.aimYaw = P.yaw + damp(wrapAngle(P.aimYaw - P.yaw), e, 9, dt); P.aimPitch = damp(P.aimPitch, pit, 7, dt);
  }

  // ---------------------------------------------------------------- what stays: he sits there in the hat he was brought
  static World = class {
    constructor(play) {
      this.play = play; const G = play.game;
      this.A = new OctopusActor(G, K.x, K.z, K.yaw);
      this.nodes = {}; for (const d of G.hats.list) { const n = this.nodes[d.id] = G.hats.make(d.id); n.visible = false; G.scene.add(n); }
      addCollider(K.x, this.A.foot + 0.95, K.z, 1.02); addCollider(K.x, this.A.foot + 2.9, K.z, 0.62, 1.5);
      this.playing = false; this.rest = 6; this.idle = 5; this.id = null; this.eyes = new THREE.Vector3(); this.from = new THREE.Vector3();
      this.door = play.door({ id: 'octopus', at: new THREE.Vector3(K.x + Math.sin(K.yaw) * 2, this.A.foot + 2.4, K.z + Math.cos(K.yaw) * 2), r: 8, text: 'He wants a hat', when: () => !this.playing });
      G.home.on('octopus.', () => { if (!this.playing) this.dress(); });
      this.dress(true);
    }
    get got() { const r = this.play.game.home.get('octopus.hat'); return r && this.nodes[r.id] ? r : null; }
    bare() { const n = this.A.drop(); if (n) { n.visible = false; this.play.game.scene.add(n); } this.id = null; this.A.tipOn = 0; }
    dress(all) {
      const r = this.got, id = r ? r.id : null; if (r) this.door.text = r.day === day() ? 'He might want another' : 'He wants another hat'; else this.door.text = 'He wants a hat';
      if (id === this.id && !all) return; this.bare(); this.id = id; if (id) { const n = this.nodes[id]; n.visible = true; this.A.wear(n); }
    }
    update(dt) {
      const G = this.play.game, P = G.player, o = G.coop.partner, A = this.A, d = P.pos.distanceTo(A.group.position), e = o && o.model ? o.pos.distanceTo(A.group.position) : 1e9, T = e < d ? o : P, near = Math.min(d, e);
      this.eyes.copy(T.headPos || T.pos);
      if (!this.playing && near < 60) {
        this.rest -= dt; this.idle -= dt;
        if (this.id && this.rest < 0 && near < K.greet && !A.busy()) { this.rest = K.greetRest; this.idle = 8; A.greet(this.eyes); }
        else if (this.idle < 0 && !A.busy()) { this.idle = 5 + Math.random() * 6; fidget(A); }
        else if (!A.busy()) A.face(near < 7 ? 'stare' : 'flat');
      }
      A.update(dt, near < 26 ? this.eyes : null);
    }
  };
}
