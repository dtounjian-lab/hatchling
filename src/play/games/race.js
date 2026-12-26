// River race. One closed loop of quick water round the reef garden, two laps. The river carries whoever stays in it; a
// wake pulls along whoever tucks in behind, and fills a ring that flings her past; a squid picked up on the way leaves
// its ink in the face of whoever is tucked in; Shift goes sideways and shoves. Near the end of each lap the river
// parts: over the wall in the sun, or the short, narrow way through the stone arch.
//
// Each window swims its own turtle, judges its own touches (squid, ink, a shove given) and times its own finish. The
// lead says who is in front, waits for both times and says who won.
//   ../race-course.js  where the river runs        ../race-rules.js   what it does to a turtle, and the test swimmer
//   ../race-river.js   what it looks like          ../race-things.js  wakes, squid, ink, the pale turtle, the ring
import * as THREE from 'three';
import { RACE as T } from '../tune.js';
import { River } from '../race-course.js';
import { racer, resetRacer, follow, carry, canSling, sling, mayInk, inReach, swimmer, steer } from '../race-rules.js';
import { RiverLook } from '../race-river.js';
import { Wake, Squids, Ink, Ghost, WakeRing } from '../race-things.js';
import { resolve as touchRock } from '../../world/colliders.js';
import { clamp, damp, lerp, smoothstep, wrapAngle } from '../../core/util.js';

const EVERY = 0.075; // (how often race-rules.js drops a place of a wake)
const LATE = 0.13; // the other one is seen about this long ago: allowed for in who is in front
const SEAT = 2.4; // how far from the middle each of them starts
const REC = 1 / 6; // the pale turtle: a place this often
const SQUID_AT = [34, 152, 262]; // where they stand, three pairs a lap
const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _f = new THREE.Vector3();
const clock = (t) => { const c = Math.round(t * 100), m = Math.floor(c / 6000), s = (c - m * 6000) / 100; return `${m}:${s < 10 ? '0' : ''}${s.toFixed(2)}`; };
const tie = (s) => s.replace(/ /g, '\u00a0'); // (the score line is one line, whatever it says)
const MEDAL = ['Shell', 'Silver', 'Gold'];

export class RiverRace {
  static meta = {
    id: 'race', name: 'River race', short: 'Two laps, wakes and ink',
    line: 'Keep to the brightest water. Tuck in behind to be pulled along',
    solo: 'Keep to the brightest water', // (setup() adds who is there to beat)
    keys: '<b>Shift</b> sidestep, or shove <b>E</b> fling past',
    soloKeys: '<b>Shift</b> sidestep <b>E</b> fling past, when the ring is full',
    icon: '', hold: 2.4,
  };

  constructor(play) {
    this.play = play;
    const G = play.game, S = G.scene, river = this.river = new River();
    this.look = new RiverLook(S, river);
    this.wakes = [new Wake(this.look.group), new Wake(this.look.group)]; // mine, the other's
    this.squids = new Squids(this.look.group, 8);
    this.ink = new Ink(this.look.group);
    this.ghost = new Ghost(S, G.species);
    this.ring = new WakeRing();
    this.q = racer(); this.o = racer(); // what the race knows of me, and of the other one
    this.foe = { q: this.o, pos: new THREE.Vector3(), pale: false };
    this.spots = [];
    for (const s of SQUID_AT) for (const side of [-1, 1]) this.spots.push({ s, side, pos: river.main.at(s, side * 2.3, 0.3), yaw: river.main.heading(s) + Math.PI + side * 1.1, back: 0, k: 0, ph: this.spots.length * 1.9 });
    this.len = river.len; this.goal = river.len * T.laps;
    this.start0 = new THREE.Vector3(); this.step = new THREE.Vector3(); // (step: how far the other one came since the last frame)
    this.hand = {}; this.out = {};
    this.mouth = river.cut.at(9);
    this.keep = (p) => this.keepLens(p); this.lensSt = {}; this.inkSt = {};
    this.still = [0, 0]; this.pace = [9, 9]; // how long each of them has hardly moved, and how fast they go: mine, the other's
    this.shot = { pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 46, lambda: 60, follow: 60 };
    this.rest = { pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 56, lambda: 2, follow: 2.2 };
  }

  // ---------------------------------------------------------------- a round
  setup() {
    const { play, river } = this, G = play.game, P = play.P, M = river.main;
    this.pair = play.pair; this.slot = play.me; this.lead = play.lead;
    this.seat = this.pair ? (this.slot ? 1 : -1) * SEAT : 0;
    M.at(-2.6, this.seat, 0, this.start0);
    P.placeAt(this.start0, M.heading(0), 'swim');
    this.couldBreach = P.canBreach; P.canBreach = false;
    resetRacer(this.q, river, this.start0, -2.6);
    M.at(-2.6, -this.seat, 0, this.foe.pos); resetRacer(this.o, river, this.foe.pos, -2.6);
    this.stats = this.empty(); this.theirs = this.empty();
    this.fin = [null, null]; // mine, the other's
    this.laps = []; this.first = 0; this.sendT = 0; this.gapSaid = ''; this.gapT = 0; this.apart = 0; this.most = null; this.waitLeft = 0; this.was = null;
    this.beatT = 0; this.hushT = 0; this.cheer = 0; this.tail = 0; this.rock = 0; this.outSaid = false; this.inArch = false;
    for (const z of this.spots) { z.back = 0; z.k = this.pair ? 1 : 0; }
    this.ink.clear();
    this.bot = null; this.left = false; this.noGhost = false; this.snapped = false;
    this.front = 0; this.word = [0, 0, 0]; this.still.fill(0); this.pace.fill(9); this.saidStop = [false, false]; this.leadT = 0; this.shotT = -1; this.near = 0; this.tookT = 9;
    this.rec = []; this.recT = 0;
    this.pickGhost();
    if (!this.pair) RiverRace.meta.solo = this.track ? `Keep to the brightest water. Your best swims beside you, home in ${clock(this.toBeat)}` : `Keep to the brightest water. The pale turtle swims it in ${clock(this.toBeat)}`;
    this.look.show(true);
    this.squids.mesh.visible = this.pair;
    this.draw(0, -9);
  }
  empty() { return { outs: 0, bumps: 0, slings: 0, inked: 0, squid: 0, arch: 0, rocks: 0 }; }

  start() {
    const A = this.play.game.audio, P = this.play.P;
    this.cheer = 1;
    if (A.ready) { A.swell(); A.noiseHit(A.now, 1.1, 'bandpass', 240, 1700, 0.4, 0.8); }
    this.play.game.particles.bubbles.burst(P.pos, 24, 2.4, 1.3, 0.09, null, 0.4);
    P.forward(_f); P.vel.addScaledVector(_f, 4);
  }

  update(dt, t) {
    const { play, river, q, o, foe } = this, G = play.game, P = play.P, phase = play.phase, run = phase === 'run' || phase === 'end';
    // ---- where everybody is
    const other = this.pair ? play.other : null;
    if (other) { this.step.copy(other.pos).sub(foe.pos); if (this.step.lengthSq() > 4) this.step.set(0, 0, 0); foe.pos.copy(other.pos); }
    this.moveGhost(dt, t);
    this.seen = !!other || this.ghost.k > 0.01;
    if (run) { follow(q, river, P.pos, dt, false); if (this.seen) follow(o, river, foe.pos, dt); this.watchPace(dt); }
    this.gap = this.seen ? q.dist - (o.dist + (this.pair ? o.speed * LATE : 0)) : null; // (above 0: I am in front)
    if (!run) {
      // on the line: she may look about her, and paddles on the spot
      P.pos.copy(this.start0); P.pos.y += Math.sin(G.time * 1.3 + this.seat) * 0.07; P.vel.multiplyScalar(0.0);
      P.aimYaw += wrapAngle(river.main.heading(0) - P.aimYaw) * Math.min(1, dt * 1.5); P.yaw = P.aimYaw;
    } else this.swim(dt, t);
    this.touchSquid(dt, t);
    this.ink.update(dt);
    if (run) this.touchInk();
    this.words(dt, t, run);
    if (run && phase === 'run') this.timing(dt, t);
    this.sounds(dt, t, run);
    this.lens(dt, run);
    this.clearView(dt);
    this.draw(dt, t);
    this.record(dt, t);
  }

  // who has stopped (gone from the keys, or stuck): the other one is told, and need not wait for her at the end
  watchPace(dt) {
    if (!(dt > 0) || this.play.phase !== 'run') return;
    const P = this.play.P, mv = [this.was ? this.was.distanceTo(P.pos) : 0, this.step.length()];
    (this.was || (this.was = new THREE.Vector3())).copy(P.pos);
    for (const i of [0, 1]) {
      this.pace[i] = damp(this.pace[i], Math.min(20, mv[i] / dt), 1.4, dt);
      this.still[i] = this.pace[i] < T.stopPace && this.fin[i] == null ? this.still[i] + dt : 0;
      if (!this.still[i]) this.saidStop[i] = false;
    }
    if (this.pair && this.still[1] > T.stopSay && !this.saidStop[1]) { this.saidStop[1] = true; this.play.say(`${this.play.name(1 - this.slot)} has stopped`, '', 1800); }
  }

  // my own turtle: what I press, what the water does
  swim(dt, t) {
    const { play, q, river } = this, G = play.game, P = play.P, I = G.input, A = G.audio, foe = this.seen ? this.foe : null;
    const mine = this.hand, out = this.out;
    if (this.fin[0] != null && this.tail <= 0) q.loose = 0.2; // (home: the river lets go of her under the arch)
    mine.dash = I.dash; mine.left = I.left; mine.right = I.right; mine.forward = I.forward || !P.control;
    const wasArch = q.st.way === 1 && q.st.at > 25 && q.st.at < 42;
    carry(P, q, river, dt, foe && !(this.fin[0] || this.fin[1]) ? foe : null, mine, out);
    // (home, each to her own side of the river, so they lie next to each other and not in one another)
    if (this.pair && this.fin[0] != null && !q.st.way) { const M = river.main, s = q.st.near, k = (this.seat * 0.9 - q.st.across) * Math.min(1, dt * 1.6); P.pos.x += M.read(M.nx, s) * k; P.pos.z += M.read(M.nz, s) * k; }
    if (out.side && A.ready) A.noiseHit(A.now, 0.3, 'bandpass', 500, 1500, 0.28, 1.4);
    if (out.side) { P.roll += out.side * 0.55; }
    if (out.bump) {
      // a shove landed: hers to feel, mine to hear
      this.stats.bumps++; play.send('bump', out.bump);
      this.thump(_v.copy(P.pos).lerp(this.foe.pos, 0.5), 1);
    }
    if (out.clip) { play.say('Clipped the side', 'bad', 1000); this.thump(P.pos, 0.8); this.stats.rocks++; }
    if (out.left && A.ready) A.noiseHit(A.now, 0.5, 'lowpass', 900, 200, 0.22, 0.6);
    if (out.lost && play.phase === 'run' && !this.fin[0]) {
      river.main.at(q.st.near, 0, 0, _v); P.placeAt(_v, river.main.heading(q.st.near), 'swim'); q.outT = 0; q.out = false; q.grip = 0.4;
      G.particles.bubbles.burst(P.pos, 24, 2.4, 1.3, 0.09); play.say('The river has you back', '', 1300);
    }
    if (out.back && A.ready) A.noiseHit(A.now, 0.5, 'bandpass', 300, 1500, 0.3, 0.9);
    this.stats.outs = q.outs;
    // the one key
    const fresh = I.tap('KeyE', 'Mouse0');
    if (fresh && play.phase === 'run' && !this.fin[0] && t > 0.3) {
      if (canSling(q, foe)) this.fling();
      else if (mayInk(q)) this.letInk();
    }
    // the rocks
    _v.copy(P.pos); const hit = touchRock(_v, P.size * 0.35 + 0.05);
    if (hit && this.rock <= 0) { this.stats.rocks++; q.grip *= 0.35; P.vel.multiplyScalar(0.62); this.thump(_w.copy(P.pos).addScaledVector(_f.set(hit.x, hit.y, hit.z), -0.7), 0.7); this.rock = 0.7; } else if (hit) this.rock = Math.max(this.rock, 0.25);
    this.rock = Math.max(0, this.rock - dt);
    if (!wasArch && q.st.way === 1 && q.st.at > 38 && q.st.at < 44) this.inArch = true;
    if (this.inArch && q.st.at > 44) { this.inArch = false; this.stats.arch++; }
  }
  fling() {
    const { play, q } = this, G = play.game, A = G.audio, P = play.P;
    sling(q); this.stats.slings++;
    play.send('fling', 1); play.say('Whoosh', 'good', 700);
    if (A.ready) { A.noiseHit(A.now, 0.9, 'bandpass', 300, 3200, 0.6, 1.0); A.tone(A.now, 'sine', 180, 620, 0.45, 0.16); }
    P.forward(_f); _v.copy(P.pos).addScaledVector(_f, -P.size * 0.5);
    G.particles.bubbles.burst(_v, 26, 3, 1.1, 0.09);
  }
  letInk() {
    const { play, q } = this, P = play.P;
    q.squid = 0;
    P.forward(_f); _v.copy(P.pos).addScaledVector(_f, -P.size * 0.75);
    const c = [_v.x, _v.y, _v.z].map((n) => Math.round(n * 100) / 100);
    this.dropInk(c, 0); play.send('ink', c);
  }
  // It is judged here, by the one it is meant for. Whoever is close behind meets it, the nearer the sooner; anybody farther
  // off can still blunder into the cloud, or go round it
  meetInk(z) {
    const { q, o } = this, st = this.inkSt, gap = -(this.gap ?? 0);
    st.near = null; st.way = 0; this.river.locate(z.pos, st);
    z.s = st.s; z.due = inReach(gap, st, q.st) || inReach(gap, o.st, q.st) ? clamp((gap - 1.5) / Math.max(7, q.speed), 0.04, 0.6) : null;
  }
  dropInk(c, by) {
    const G = this.play.game, A = G.audio, z = this.ink.let(_v.set(c[0], c[1], c[2]), by), d = Math.min(1, 12 / (4 + z.pos.distanceTo(G.camera.position)));
    if (A.ready) { A.noiseHit(A.now, 0.45, 'lowpass', 1400, 160, 0.6 * d, 0.8); A.tone(A.now, 'sine', 210, 70, 0.28, 0.35 * d); }
    G.particles.bubbles.burst(z.pos, 8, 1.6, 1, 0.07);
    return z;
  }
  thump(at, k) {
    const G = this.play.game, A = G.audio;
    G.rig.shake(0.22 * k); G.particles.bubbles.burst(at, Math.round(16 * k), 2.6, 0.9, 0.08);
    if (A.ready) A.flump(0.8 * k);
  }

  // ---------------------------------------------------------------- squid and ink
  touchSquid(dt, t) {
    const { play, q, spots } = this, P = play.P, G = play.game;
    if (!this.pair) return;
    for (let i = 0; i < spots.length; i++) {
      const z = spots[i];
      if (z.back > 0) z.back -= dt;
      z.k = damp(z.k, z.back > 0 ? 0 : 1, z.back > 0 ? 18 : 3, dt);
      if (play.phase === 'run' && !q.squid && !this.fin[0] && z.back <= 0 && z.pos.distanceTo(P.pos) < T.squidTake + (P.size - 2) * 0.4) {
        q.squid = 1; this.tookT = 0; z.back = T.squidBack; this.stats.squid++; play.send('sq', i);
        const A = G.audio; if (A.ready) { A.pop(0.5); A.wriggle(0.4); }
        G.particles.bubbles.burst(z.pos, 10, 1.5, 0.9, 0.06);
        if (!this.saidInk) { this.saidInk = true; play.say('You have a squid', 'good', 1100); }
      }
    }
  }
  touchInk() {
    const { play, q } = this, P = play.P, A = play.game.audio;
    for (const c of this.ink.list) {
      if (c.by !== 1 || c.hit) continue;
      let past = q.st.s - c.s; if (past < -this.len / 2) past += this.len; else if (past > this.len / 2) past -= this.len;
      const in_ = !this.fin[0] && c.age <= T.inkFor && (c.due != null ? c.age >= c.due : c.pos.distanceTo(P.pos) < T.inkWide);
      if (!in_) {
        // (whoever let it go hears about it either way)
        if (c.due == null && (past > 2.5 || c.age > T.inkFor || this.fin[0])) { c.hit = true; play.send('miss', 1); }
        continue;
      }
      c.hit = true; q.charge = 0; q.ready = 0; this.stats.inked++;
      play.lens.throw('ink', T.inkBlind); play.send('hit', 1);
      play.say('Ink', 'bad', 700);
      if (A.ready) { A.noiseHit(A.now, 0.5, 'lowpass', 2200, 220, 0.7, 0.7); A.squawk(0.25); }
    }
  }

  // ---------------------------------------------------------------- the line, the laps, the end
  timing(dt, t) {
    const { play, q, fin } = this;
    // over the line at the end of a lap: the moment itself, between two frames
    const n = Math.floor(q.dist / this.len);
    if (n > this.laps.length && q.dist > this.len) {
      const at = t - (q.dist - n * this.len) / Math.max(4, q.speed);
      this.laps.push(at); this.cheer = 1;
      if (n >= T.laps) this.home(at);
      else {
        play.say('Last lap', 'good', 1400);
        const A = play.game.audio; if (A.ready) [523.25, 659.25, 783.99].forEach((f, i) => A.pluck(A.now + i * 0.08, f, 0.26));
      }
    }
    // word of how I am doing: often, so nothing is lost with a dropped line
    this.sendT -= dt;
    if (this.pair && this.sendT <= 0) { this.sendT = 0.3; this.tell(); }
    if (!play.lead) return;
    if (!this.pair) { if (fin[0] != null) this.end(); return; }
    if (fin[0] != null && fin[1] != null) this.end();
    else if (fin[0] != null || fin[1] != null) { this.first += dt; if (this.waits() <= 0) this.end(); }
  }
  // seconds the one at home still waits. Nobody is kept for somebody who is not coming
  waits() {
    const i = this.fin[0] == null ? 0 : 1;
    if (this.still[i] > T.stopSay) return T.waitStopped - Math.min(this.first, this.still[i] - T.stopSay);
    if (!this.first || this.most == null) this.most = (this.goal - (i ? this.o : this.q).dist) / 12.5 > T.waitSecond ? T.waitFar : T.waitSecond;
    return this.most - this.first;
  }
  tell() { const s = this.stats; this.play.send('d', [Math.round(this.q.dist * 10) / 10, this.fin[0] == null ? 0 : this.fin[0], this.q.squid, s.outs, s.bumps, s.slings, s.inked, s.squid, s.arch, s.rocks]); }
  home(at) {
    const { play } = this, P = play.P, G = play.game, A = G.audio;
    this.fin[0] = Math.round(at * 1000) / 1000;
    this.tell(); this.sendT = 0.3;
    // ("First" only when it is beyond doubt: her time may still be on its way)
    const won = this.fin[1] == null ? !this.pair || this.o.dist + this.o.speed * LATE < this.goal - 4 : this.fin[0] < this.fin[1];
    P.spinT = 0.9; this.shotT = 0;
    G.particles.bubbles.burst(P.pos, 40, 3.4, 1.6, 0.1, null, 0.6);
    if (A.ready) { [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => A.pluck(A.now + i * 0.07, f, 0.28)); A.noiseHit(A.now, 1.2, 'highpass', 1500, 3200, 0.16, 0.6); }
    play.say(this.pair ? (won ? 'First' : 'Home') : clock(this.fin[0]), 'good', 1800);
    P.control = false; P.auto = { forward: true };
    this.tail = 0.45; // (she swims on through the arch for a moment, then lets go)
  }
  end() {
    const { play, fin, slot } = this;
    if (this.left) { play.finish({ win: null, left: true, t: [Math.round(fin[0] * 100) / 100], laps: [], medal: -1 }); return; } // (nobody's best: some of it was swum in a wake)
    if (!this.pair) {
      const time = Math.round(fin[0] * 100) / 100, r = play.record('race', time, true);
      let medal = -1; T.medals.forEach((m, i) => { if (time <= m) medal = i; });
      if (r.fresh) this.keepGhost(time);
      play.finish({ win: null, t: [time], laps: this.laps.map((x) => Math.round(x * 100) / 100), medal, fresh: r.fresh, was: r.was ?? null, pale: this.track ? null : Math.round(this.toBeat * 100) / 100 });
      return;
    }
    const t = slot ? [fin[1], fin[0]] : [fin[0], fin[1]], s = slot ? [this.theirs, this.stats] : [this.stats, this.theirs], d = slot ? [this.o.dist, this.q.dist] : [this.q.dist, this.o.dist];
    const r2 = (x) => (x == null ? null : Math.round(x * 100) / 100);
    for (const i of [0, 1]) t[i] = r2(t[i]);
    const win = t[0] != null && t[1] != null ? (t[0] === t[1] ? -1 : t[0] < t[1] ? 0 : 1) : t[0] != null ? 0 : t[1] != null ? 1 : d[0] > d[1] ? 0 : 1;
    play.finish({ win, t, by: t[0] != null && t[1] != null ? r2(Math.abs(t[0] - t[1])) : null, still: this.still[fin[0] == null ? 0 : 1] > T.stopSay, s: s.map((x) => ({ ...x })) });
  }
  // both windows, the moment it is over
  over(res) {
    this.ring.hide(); this.play.pin(0, null); this.play.pin(1, null); this.play.pin(2, null);
    const P = this.play.P;
    if (P.control) { P.control = false; P.auto = { forward: false }; }
    if (this.shotT < 0) this.shotT = 0; // (she never made it to the line: her picture is wherever she is)
    if (this.pair && res.win === this.slot) P.spinT = 0.9;
  }
  card(res) {
    const { play } = this;
    if (res.left) return { title: 'Home', sub: 'You swam the rest of it alone', cells: [[clock(res.t[0]), 'your time']] };
    if (res.win == null) {
      const next = T.medals[res.medal + 1], cells = [[clock(res.t[0]), res.fresh ? 'your best' : 'your time']];
      if (res.laps.length > 1) cells.push([clock(res.laps[0]), 'first lap'], [clock(res.laps[1] - res.laps[0]), 'second lap']);
      if (next) cells.push([clock(next), `for ${MEDAL[res.medal + 1].toLowerCase()}`]);
      return {
        title: res.medal < 0 ? 'Home' : MEDAL[res.medal],
        sub: res.fresh ? (res.was ? `${(res.was - res.t[0]).toFixed(2)} s quicker than before. That is your new ghost` : `${Math.abs(res.pale - res.t[0]).toFixed(2)} s ${res.t[0] < res.pale ? 'ahead of' : 'behind'} the pale turtle. Next time you race yourself`) : `${(res.t[0] - play.best.race).toFixed(2)} s behind your best`,
        cells,
      };
    }
    const names = [play.name(0), play.name(1)];
    const by = res.by == null ? `${names[1 - res.win]} ${res.still ? 'stopped on the way' : 'did not make it to the line'}` : res.by < 0.2 ? 'By a beak' : `By ${res.by.toFixed(2)} seconds`;
    const aw = this.awards(res.s);
    return {
      title: res.win < 0 ? 'A dead heat' : `${names[res.win]} wins`,
      sub: res.win < 0 ? 'To the hundredth' : by,
      cells: [0, 1].map((i) => [res.t[i] == null ? 'Still out there' : clock(res.t[i]), `${names[i]}, ${aw[i]}`, i]),
    };
  }
  // one silly word for each: whatever she did more of than the other
  awards(s) {
    const L = [['bumps', 'sharpest elbows', 0.7], ['inked', 'saw the least', 2.2], ['outs', 'took the scenic way', 1.3], ['arch', 'threads needles', 2], ['rocks', 'hugs rocks', 1.5], ['slings', 'best hitchhiker', 1.4], ['squid', 'squid collector', 0.8]];
    const best = (i, not) => { let b = null, bv = 0; for (const [k, w, m] of L) { const v = (s[i][k] - s[1 - i][k] * 0.8) * m; if (w !== not && s[i][k] > 0 && v > bv) { bv = v; b = w; } } return b; };
    const a = best(0), b = best(1, a);
    return [a || 'lovely manners', b || (a ? 'lovely manners' : 'swam it by the book')];
  }

  // ---------------------------------------------------------------- the pale turtle
  pickGhost() {
    const G = this.play.game;
    this.foe.pale = !this.pair;
    const g = this.play.best['race.ghost'];
    this.ghost.dress((this.pair && this.play.other && this.play.other.species) || G.species);
    if (!this.pair && g && g.p && g.p.length > 30) {
      const n = g.p.length / 3, a = this.track = { n, x: new Float32Array(n), y: new Float32Array(n), z: new Float32Array(n), own: true };
      let x = 0, y = 0, z = 0;
      for (let i = 0; i < n; i++) { x += g.p[i * 3]; y += g.p[i * 3 + 1]; z += g.p[i * 3 + 2]; a.x[i] = x / 20; a.y[i] = y / 20; a.z[i] = z / 20; }
    } else this.track = null;
    this.toBeat = this.track ? g.t : lerp(T.medals[0] + 4, T.medals[2], T.pace); // (seconds)
    this.ghost.show(0); this.ghost.glass(null);
    this.ghostYaw = this.river.main.heading(0); this.ghostRoll = 0; this.ghostPitch = 0;
  }
  // where it was t seconds after "go"
  ghostAt(t, out) {
    const a = this.track, M = this.river.main;
    if (!a) {
      // (nobody has swum it yet: a steady turtle down a clean line, a little slower than the shell asks)
      const all = this.toBeat, v = this.goal / (all - 0.9), s = -2.6 + v * (Math.max(0, t) - 0.9 * (1 - Math.exp(-Math.max(0, t) / 0.9)));
      const bend = clamp((M.read(M.k, s + 5) + M.read(M.k, s + 11)) * 7, -1, 1);
      return M.at(s, -bend * 2 + 1.2 * Math.sin(s * 0.043), Math.sin(s * 0.09) * 0.4, out);
    }
    const f = clamp(t / REC, 0, a.n - 1.001), i = Math.floor(f), u = f - i, c = (k) => Math.max(0, Math.min(a.n - 1, k));
    const cr = (L) => { const p0 = L[c(i - 1)], p1 = L[i], p2 = L[c(i + 1)], p3 = L[c(i + 2)]; return 0.5 * (2 * p1 + (p2 - p0) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u * u + (3 * p1 - p0 - 3 * p2 + p3) * u * u * u); };
    return out.set(cr(a.x), cr(a.y), cr(a.z));
  }
  moveGhost(dt, t) {
    if (this.pair || this.noGhost) return;
    const g = this.ghost, end = this.track ? (this.track.n - 1) * REC : 1e9, k = smoothstep(-4, -2, t) * (1 - smoothstep(end + 0.2, end + 1.2, t));
    this.ghostAt(t, _v); this.ghostAt(t + 0.12, _w);
    // (it waits on the line beside her)
    if (t < 1.2) { const M = this.river.main, aside = (1 - smoothstep(-0.2, 1.2, t)) * 2.6; _v.x += M.nx[0] * aside; _v.z += M.nz[0] * aside; _w.x += M.nx[0] * aside; _w.z += M.nz[0] * aside; }
    _w.sub(_v);
    if (_w.length() > 0.05) {
      const yaw = Math.atan2(_w.x, _w.z), turn = wrapAngle(yaw - this.ghostYaw);
      this.ghostYaw += turn * Math.min(1, dt * 6); this.ghostRoll = damp(this.ghostRoll, clamp(-turn * 1.6, -0.8, 0.8), 4, dt);
      this.ghostPitch = damp(this.ghostPitch, clamp(Math.atan2(_w.y, Math.hypot(_w.x, _w.z)), -0.5, 0.5), 5, dt);
    }
    g.put(dt, _v, this.ghostYaw, this.ghostPitch, this.ghostRoll, this.play.P.size);
    // (it fades when she is inside it, so it never blinds her)
    const near = _v.distanceTo(this.play.game.camera.position);
    this.near = damp(this.near, this.inTheWay(_v, this.play.P.size, t > 0) ? 1 : 0, 8, dt);
    g.show(k * smoothstep(1.6, 5, near) * (0.95 - 0.78 * this.near));
    this.foe.pos.copy(_v);
  }
  record(dt, t) {
    if (this.pair || t < 0 || !this.rec || this.play.phase !== 'run') return;
    const n = Math.floor(t / REC);
    while (this.rec.length / 3 <= n && this.rec.length < 2400) this.rec.push(this.play.P.pos.x, this.play.P.pos.y, this.play.P.pos.z);
  }
  keepGhost(time) {
    // each place as its step from the one before, in twentieths of a unit: about five thousand letters for a run
    const r = this.rec, p = [], was = [0, 0, 0];
    if (time > 200 || r.length < 90) return;
    for (let i = 0; i < r.length; i++) { const v = Math.round(r[i] * 20), k = i % 3; p.push(v - was[k]); was[k] = v; }
    this.play.keep('race.ghost', { t: time, p });
  }

  // ---------------------------------------------------------------- what is said
  // One answer for both windows: the lead decides who is in front and by how much, and sends it. (Each of them sees the
  // other a little late, so side by side both would think themselves second)
  pack() { return this.pair ? [this.front, this.apart || 0, this.fin[0] != null || this.fin[1] != null ? Math.max(0, Math.ceil(this.waits())) : 0] : null; }
  apply(d) { this.word = d; }
  judge(dt) {
    const { play, slot, fin } = this, g = this.gap ?? 0, a = fin[0], b = fin[1];
    if (play.phase === 'end') { if (play.res && play.res.win >= 0) this.front = play.res.win + 1; return; }
    if (!this.lead) { [this.front, this.apart, this.waitLeft] = this.word; return; }
    if (a != null || b != null) { if ((a != null && b != null) || this.first > 0.4) this.front = (b == null || (a != null && a < b) ? slot : 1 - slot) + 1; return; }
    // (a nose in front has to be a real one, or the places flicker)
    if (Math.abs(g) > 0.7) this.front = (g > 0 ? slot : 1 - slot) + 1;
    this.gapT -= dt;
    if (this.gapT <= 0) { this.gapT = 0.25; this.apart = this.front && (g > 0) === (this.front - 1 === slot) ? Math.round(Math.abs(g) / 2) : 0; }
  }
  words(dt, t, run) {
    // (a lap is over when the arch has gone by in the picture, and the lens is behind her)
    const { play, q, o } = this, P = play.P, prog = (d) => clamp(d / this.goal, 0, 1), lap = clamp(Math.floor(Math.max(0, q.dist - 4) / this.len) + 1, 1, T.laps);
    let mid = `Lap ${lap} of ${T.laps}`;
    if (this.pair) {
      const them = play.name(1 - this.slot);
      if (run) {
        this.judge(dt);
        const n = this.apart || 0, first = this.front === this.slot + 1, wait = this.lead ? Math.max(0, Math.ceil(this.first ? this.waits() : 0)) : this.waitLeft || 0;
        if (play.phase === 'end') { /* the card says it */ } else if (this.fin[0] == null && this.fin[1] == null) mid += `  ·  ${this.still[1] > T.stopSay ? `${them} has stopped` : n < 1 ? 'beak to beak' : `${n} length${n > 1 ? 's' : ''} ${first ? 'ahead' : 'behind'}`}`;
        else if (this.fin[0] != null && this.fin[1] == null) mid = this.still[1] > T.stopSay ? `${them} has stopped` : `Waiting for ${them}${wait ? `  ·  ${wait}` : ''}`;
        else if (this.fin[0] == null) mid = `${them} is home${wait ? `  ·  ${wait}` : ''}`;
      }
      const cell = (i, d) => ({ v: run && this.front ? (this.front === i + 1 ? '1st' : '2nd') : '', k: prog(d), hot: run && this.front === i + 1 });
      const a = cell(this.slot, q.dist), b = cell(1 - this.slot, o.dist);
      play.score(this.slot ? b : a, this.slot ? a : b, tie(mid));
    } else {
      if (run && this.ghost.k > 0 && !this.fin[0]) {
        this.gapT -= dt;
        if (this.gapT <= 0) { this.gapT = 0.25; const s = (this.gap || 0) / 12.6; this.gapSaid = Math.abs(s) < 0.15 ? 'level' : `${Math.abs(s).toFixed(1)} s ${s > 0 ? 'ahead' : 'behind'}`; }
        mid += `  ·  ${this.gapSaid}`;
      }
      play.score({ v: (this.fin[0] ?? Math.max(0, t)).toFixed(1), k: prog(q.dist) }, null, tie(mid));
    }
    if (!run) { play.keyHint(''); return; }
    const live = play.phase === 'run' && this.fin[0] == null, foe = this.seen ? this.foe : null;
    // the one key that matters now
    const fling = live && canSling(q, foe), g = this.gap;
    if (!live) play.keyHint('');
    else if (fling) play.keyHint('<b>E</b> Fling past');
    else if (q.squid && mayInk(q) && g != null && inReach(g, q.st, this.o.st)) play.keyHint(`<b>E</b> Ink for ${play.name(1 - this.slot)}`);
    else if (q.squid && this.tookT < 4) play.keyHint('Keep it until you have somebody close behind');
    else if (this.still[0] > 2.5) play.keyHint('<b>W</b> Swim');
    else play.keyHint('');
    this.tookT += dt;
    // out in front with nobody to follow: once, what there is to do there
    if (live && this.pair && g > 5 && !this.saidQuick && (this.leadT += dt) > 3) { this.saidQuick = true; play.say('The brightest water is the quickest', '', 2000); }
    // the ring in a wake
    this.ring.draw(q.charge, live && (q.charge > 0.04 || q.inWake > 0.4), P.pos, play.game.camera);
    // out of the river
    if (live && q.outT > T.outSay && !this.outSaid) { this.outSaid = true; play.say('Out of the river', 'bad', 1500); }
    if (q.outT === 0) this.outSaid = false;
    if (live && q.outT > T.outSay * 0.6) play.pin(1, this.river.main.at(q.st.near + 14, 0, 0, _v), 'River', '#8ff0dc'); else play.pin(1, null);
    // the short way, while it can still be taken
    const sf = q.st.s, F = this.river.forkS;
    play.pin(2, live && sf > F - 48 && sf < F + 3 && q.st.way === 0 ? this.mouth : null, 'Short way', '#fff4d8');
    // the other one
    if (foe && live && Math.abs(g) > 5 && !(q.outT > T.outSay * 0.6)) play.pin(0, _v.copy(foe.pos).setY(foe.pos.y + 0.6), this.pair ? play.name(1 - this.slot) : this.track ? 'Your best' : 'Pale turtle', this.pair ? play.tint(1 - this.slot) : '#cfeeff'); else play.pin(0, null);
  }

  // ---------------------------------------------------------------- what is heard
  sounds(dt, t, run) {
    const { play, q } = this, A = play.game.audio;
    if (!A.ready || !run) return;
    // the water going by, louder the faster
    this.hushT -= dt;
    if (this.hushT <= 0 && this.fin[0] == null) { this.hushT = 0.42; const v = clamp(q.speed / 13, 0, 1.6); if (q.grip > 0.2) A.noiseHit(A.now, 0.95, 'bandpass', 260 + v * 260, 220 + v * 300, 0.05 * v * q.grip, 0.6); }
    // the last stretch: her heart, quicker the nearer the line, and the music up
    const left = this.goal - q.dist;
    if (left < T.last && left > 0 && play.phase === 'run') {
      this.beatT -= dt; A.intensity = Math.max(A.intensity, lerp(A.intensity, 1, Math.min(1, dt * 1.6)));
      if (this.beatT <= 0) { this.beatT = lerp(0.46, 0.85, left / T.last); A.heartbeat(); }
    }
  }

  // ---------------------------------------------------------------- the lens
  lens(dt, run) {
    const { q, play } = this, rig = play.game.rig, P = play.P, M = this.river.main, away = this.shotT >= 0;
    rig.wide = run && !away ? 6 * q.grip + 17 * clamp(q.slingT / (T.slingFor * 0.5), 0, 1) + 2.5 * q.quick : 0;
    rig.distScale = damp(rig.distScale, run && !away ? (q.st.way ? 0.74 : 0.94) : 1, 3, dt);
    const keep = run && !away;
    if (keep !== (rig.inside === this.keep)) { if (keep) rig.inside = this.keep; else { rig.inside = null; rig.tight = false; } }
    if (!away) return;
    // home: the lens is in front of her for a second, close, with the arch behind her, and that is the picture on the card
    const was = this.shotT; this.shotT += dt;
    if (this.tail > 0 && (this.tail -= dt) <= 0) P.auto = { forward: false };
    if (was < 1.1) {
      const o = this.shot, other = this.seen && this.pair && this.foe.pos.distanceTo(P.pos) < 6 ? this.foe.pos : null, h = Math.sin(P.yaw), c = Math.cos(P.yaw), sz = P.size;
      // (both of them in it, if they came in together: from the side of the one whose picture it is)
      if (was === 0) this.side = other && (other.x - P.pos.x) * -c + (other.z - P.pos.z) * h > 0 ? -1 : 1;
      o.look.copy(P.pos); if (other) o.look.lerp(other, 0.35);
      const back = other ? P.pos.distanceTo(other) * 0.35 : 0, f = sz * 1.55 + back, w = sz * 1.0 * this.side;
      o.pos.set(P.pos.x + h * f - c * w, P.pos.y + sz * 0.3, P.pos.z + c * f + h * w);
      rig.override = o; rig.blend = 1; rig.pos.copy(o.pos); rig.look.copy(o.look); rig.fov = o.fov;
      if (this.shotT > 0.16 && !this.snapped) { this.snapped = true; play.snap('River race'); }
    } else {
      // then it draws back a little way on, looking at the arch: whoever is second comes out of it toward the lens
      const o = this.rest;
      // (with two of them there, a little farther off, in the middle)
      const two = this.pair && this.fin[0] != null; M.at(q.st.near + (two ? 8.5 : 6.5), two ? 0.6 * this.side : 2.8 * this.side, two ? 1.6 : 1.1, o.pos); o.look.copy(P.pos);
      if (this.look.gate.distanceTo(P.pos) < 30) o.look.lerp(this.look.gate, 0.3);
      rig.override = o;
    }
  }
  // Where the lens may be while she races. In the arch it stays in the water of the stream, or it would go through the
  // rock behind her; anywhere, it rises over her rather than come up against her shell
  keepLens(p) {
    const P = this.play.P, st = this.lensSt, C = this.river.cut;
    if (this.play.game.rig.view === 'first') return;
    if (this.q.st.way) {
      C.locate(p, null, st);
      const k = smoothstep(6, 15, st.s) * smoothstep(C.len - 6, C.len - 15, st.s) * (st.r < 6 ? 1 : 0);
      if (k > 0) {
        const w = Math.max(0.3, st.w - 1), ac = clamp(st.across, -w, w), up = clamp(st.up, -st.h + 0.5, st.h - 0.35);
        p.x += C.read(C.nx, st.s) * (ac - st.across) * k; p.z += C.read(C.nz, st.s) * (ac - st.across) * k; p.y += (up - st.up) * k;
        if (k > 0.5) return;
      }
    }
    const near = P.size * 1.7, dx = p.x - P.pos.x, dy = p.y - P.pos.y, dz = p.z - P.pos.z, d = dx * dx + dz * dz;
    if (d + dy * dy < near * near) p.y = Math.min(-0.4, P.pos.y + Math.sqrt(Math.max(0, near * near - d)));
  }
  // is a turtle at p between her and the lens?
  inTheWay(p, sz, racing) {
    const more = this.near > 0.3 ? 0.5 : 0; _f.copy(p).sub(this.play.game.camera.position); _w.copy(this.play.P.pos).sub(this.play.game.camera.position);
    const L = _w.length() || 1, along = _f.dot(_w) / L, off = Math.sqrt(Math.max(0, _f.lengthSq() - along * along));
    return racing && this.shotT < 0 && along > -sz && along < L - sz * 0.65 + more && off < sz * 1.05 + more;
  }
  // Somebody tucked in behind her is between her and the lens: there she is drawn as the pale turtle, clear as glass
  clearView(dt) {
    const { play, foe, ghost } = this, other = this.pair ? play.other : null;
    if (!this.pair) return;
    if (!other) { this.near = 0; ghost.show(0); return; }
    const sz = other.size, in_ = this.inTheWay(foe.pos, sz, play.phase === 'run');
    this.near = damp(this.near, in_ ? 1 : 0, in_ ? 14 : 7, dt);
    if (this.near > 0.02) ghost.glass(play.tint(1 - play.me)), ghost.put(dt, foe.pos, other.yaw, other.pitch, other.roll, sz);
    ghost.show(this.near > 0.02 ? Math.min(1, this.near * 1.8) * 0.5 : 0);
    other.seeThrough = this.near > 0.55; // (asked by whoever draws her: hidden here she was back before the frame was drawn, a turtle and her glass twin with eight flippers)
  }

  // ---------------------------------------------------------------- the picture
  draw(dt, t) {
    const { play, q, o, look, foe } = this, G = play.game, P = play.P, run = play.phase === 'run' || play.phase === 'end';
    this.cheer = damp(this.cheer, 0, 0.8, dt);
    const lastLap = q.dist > this.len;
    look.update(dt, q.dist, { s: q.st.way ? q.st.at : q.st.near ?? 0, u: q.st.u ?? 0, way: q.st.way ?? 0, quick: run ? q.quick : 0 }, 1, Math.max(this.cheer, lastLap ? 0.6 : 0));
    this.wakes[0].update(dt, q, P.pos, run && this.pair ? 0.3 * q.grip * smoothstep(3, 7, q.speed) : 0, 0, EVERY);
    this.wakes[1].update(dt, o, foe.pos, run && this.seen ? (this.pair ? 1 - 0.75 * this.near : 0.8 * this.ghost.k) * (o.r < 1.2 ? 1 : 0.3) * smoothstep(3, 7, o.speed) : 0, q.inWake * (q.charge >= 1 ? 1 : 0.5), EVERY);
    // the squid in the river, half turned to the stream, and the ones being carried
    if (this.pair) {
      const S = this.squids, time = G.time;
      this.spots.forEach((z, i) => {
        if (z.k < 0.02) { S.hide(i); return; }
        _v.copy(z.pos); _v.y += Math.sin(time * 1.1 + z.ph) * 0.14; _v.x += Math.sin(time * 0.7 + z.ph * 2) * 0.12;
        S.put(i, _v, z.yaw + Math.sin(time * 0.5 + z.ph) * 0.25, 0.08 * Math.sin(time * 0.9 + z.ph), 0, 2.3 * z.k); S.ring(i, _v, q.squid ? z.k * 0.35 : z.k); // (no use to her while she has one)
      });
      // (both of them are moved on after this is drawn up, by about as much as in the last frame)
      const ride = (i, has, body, by, k) => {
        if (!has || !body) { S.hide(i); return; }
        // held to the back of the shell by its arms, streaming out behind
        const sz = body.size; body.forward(_f); const wob = Math.sin(time * 3.1 + i) * 0.16;
        _v.copy(body.pos).addScaledVector(by, k).addScaledVector(_f, -sz * 0.36); _v.y += sz * 0.2;
        S.put(i, _v, body.yaw + wob, body.pitch - 0.22 + Math.sin(time * 2.3) * 0.07, body.roll, 1.05);
      };
      ride(6, q.squid, P, P.vel, dt); ride(7, o.squid && this.near < 0.5, play.other, this.step, 1);
      S.done(dt);
    }
  }

  // ---------------------------------------------------------------- the other window
  on(k, d) {
    const { play, q, o } = this, P = play.P, A = play.game.audio;
    if (k === 'd') {
      // (counted here from what is seen of her; she herself knows best where she is, if the two ever part)
      const at = d[0] + o.speed * 0.15; if (Math.abs(at - o.dist) > 8) o.dist = at;
      o.squid = d[2]; const s = this.theirs; [s.outs, s.bumps, s.slings, s.inked, s.squid, s.arch, s.rocks] = d.slice(3);
      if (d[1] && this.fin[1] == null) {
        this.fin[1] = d[1]; this.cheer = 1;
        if (this.fin[0] == null) { play.say(`${play.name(1 - this.slot)} is home`, 'bad', 1500); if (A.ready) A.chirp(); }
      }
    } else if (k === 'sq') { const z = this.spots[d]; if (z) { z.back = T.squidBack; o.squid = 1; } } else if (k === 'ink') { o.squid = 0; this.meetInk(this.dropInk(d, 1)); } else if (k === 'miss') { play.say('Missed', 'bad', 900); } else if (k === 'hit') {
      play.say(`Right in ${play.name(1 - this.slot)}'s face`, 'good', 1300); if (A.ready) A.squawk(0.4);
    } else if (k === 'bump') {
      if (this.fin[0] != null) return;
      q.shoveT = T.bumpFor; q.shove = d > 0 ? 1 : -1; P.roll -= q.shove * 0.7;
      this.thump(_v.copy(P.pos), 1.3); play.say('Shoved', 'bad', 600);
    } else if (k === 'fling') {
      if (A.ready) A.noiseHit(A.now, 0.8, 'bandpass', 2400, 400, 0.4, 1.0);
      if (play.other) play.game.particles.bubbles.burst(play.other.pos, 22, 3, 1.1, 0.09);
    }
  }

  // her partner is gone: the rest of it against the clock, from where she is
  alone() {
    this.pair = false; this.slot = 0; this.seen = false;
    this.squids.mesh.visible = false; this.play.pin(0, null); this.q.squid = 0; this.q.charge = 0;
    resetRacer(this.o, this.river, this.foe.pos, this.q.dist);
    this.pickGhost();
    this.left = this.play.phase === 'run';
    if (this.left) { this.rec = null; this.track = null; this.noGhost = true; } // (half a race is nobody's ghost, and none swims the rest)
  }

  stop() {
    const P = this.play.P;
    this.look.show(false); this.ghost.show(0); this.ink.clear(); this.ring.hide();
    for (const w of this.wakes) w.mesh.visible = false;
    this.squids.mesh.visible = false; this.snapped = false;
    const rig = this.play.game.rig; if (rig.inside === this.keep) { rig.inside = null; rig.tight = false; }
    P.canBreach = this.couldBreach ?? true; P.auto = { forward: false };
    this.robotKeys(false);
  }

  // ---------------------------------------------------------------- a swimmer for the tests
  // It presses the keys and moves the aim, like a hand would. skill: 0 (hopeless) to 1; window.__skill sets it
  robotKeys(on) { const K = this.play.game.input.keys; if (this.botOn && !on) for (const k of ['KeyW', 'KeyA', 'KeyD']) K.delete(k); this.botOn = on; }
  robot(dt) {
    const { play, q } = this, I = play.game.input, P = play.P;
    if (this.fin[0] != null || play.phase !== 'run') { this.robotKeys(false); return; }
    if (!this.bot) this.bot = swimmer(typeof window !== 'undefined' && window.__skill != null ? window.__skill : 0.35 + Math.random() * 0.6, Math.random);
    this.robotKeys(true);
    this.world || (this.world = { squid: (s, ac) => { let best = null, bd = 26; for (const z of this.spots) { if (z.back > 0) continue; let d = z.s - s; if (d < -this.len / 2) d += this.len; const a = z.side * 2.3; if (d > 1 && (d < bd - 0.5 || (d < bd + 0.5 && Math.abs(a - ac) < Math.abs(best - ac)))) { bd = d; best = a; } } return best; } });
    const H = steer(this.bot, P, q, this.river, dt, this.pair && this.seen ? this.foe : null, this.pair ? this.world : null);
    I.keys.add('KeyW');
    if (H.dash) I.pressed.add('ShiftLeft');
    if (H.e) I.pressed.add('KeyE');
  }
}
