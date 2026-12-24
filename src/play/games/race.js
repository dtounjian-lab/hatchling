// River race. One closed loop of quick water round the reef garden, two laps. The river carries whoever stays in it; a
// wake pulls along whoever tucks in behind, and fills a ring that flings her past; a squid picked up on the way leaves
// its ink in the face of whoever is tucked in; Shift goes sideways and shoves. Near the end of each lap the river
// parts: over the wall in the sun, or the short, narrow way through the stone arch.
//
// Each window swims its own turtle, judges its own touches (squid, ink, a shove given) and times its own finish. The
// lead only waits for both times and says who won.
//   ../race-course.js  where the river runs        ../race-rules.js   what it does to a turtle, and the test swimmer
//   ../race-river.js   what it looks like          ../race-things.js  wakes, squid, ink, the pale turtle, the ring
import * as THREE from 'three';
import { RACE as T } from '../tune.js';
import { River } from '../race-course.js';
import { racer, resetRacer, follow, carry, canSling, sling, swimmer, steer } from '../race-rules.js';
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
    line: 'Stay in the river. Tuck in behind to be pulled along',
    solo: 'Stay in the river. Beat your own ghost',
    keys: '<b>Shift</b> sidestep, or shove <b>E</b> fling past',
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
    this.laps = []; this.first = 0; this.sendT = 0; this.place = 0; this.lapSaid = 0; this.gapSaid = ''; this.gapT = 0;
    this.beatT = 0; this.hushT = 0; this.cheer = 0; this.tail = 0; this.rock = 0; this.carried = 0; this.outSaid = false; this.inkedT = 0; this.hinted = 0; this.watch = 0; this.flingSaid = 0;
    for (const z of this.spots) { z.back = 0; z.k = this.pair ? 1 : 0; }
    this.ink.clear();
    this.bot = null; this.left = false; this.noGhost = false;
    this.rec = []; this.recT = 0;
    this.pickGhost();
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
    if (run) { follow(q, river, P.pos, dt); if (this.seen) follow(o, river, foe.pos, dt); }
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
    this.draw(dt, t);
    this.record(dt, t);
  }

  // my own turtle: what I press, what the water does
  swim(dt, t) {
    const { play, q, river } = this, G = play.game, P = play.P, I = G.input, A = G.audio, foe = this.seen ? this.foe : null;
    const mine = this.hand, out = this.out;
    if (this.fin[0] != null && this.tail <= 0) q.loose = 0.2; // (home: the river lets go of her under the arch)
    mine.dash = I.dash; mine.left = I.left; mine.right = I.right;
    const wasArch = q.st.way === 1 && q.st.at > 25 && q.st.at < 42;
    carry(P, q, river, dt, foe && !(this.fin[0] || this.fin[1]) ? foe : null, mine, out);
    if (out.side && A.ready) A.noiseHit(A.now, 0.3, 'bandpass', 500, 1500, 0.28, 1.4);
    if (out.side) { P.roll += out.side * 0.55; }
    if (out.bump) {
      // a shove landed: hers to feel, mine to hear
      this.stats.bumps++; play.send('bump', out.bump);
      this.thump(_v.copy(P.pos).lerp(this.foe.pos, 0.5), 1);
    }
    if (out.clip) { play.say('Clipped the side', 'bad', 1000); this.thump(P.pos, 0.8); this.stats.rocks++; }
    if (out.left && A.ready) A.noiseHit(A.now, 0.5, 'lowpass', 900, 200, 0.22, 0.6);
    if (out.back && A.ready) A.noiseHit(A.now, 0.5, 'bandpass', 300, 1500, 0.3, 0.9);
    this.stats.outs = q.outs;
    // the one key
    const fresh = I.tap('KeyE', 'Mouse0');
    if (fresh && play.phase === 'run' && !this.fin[0] && t > 0.3) {
      if (canSling(q, foe)) this.fling();
      else if (q.squid) this.letInk();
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
  dropInk(c, by) {
    const G = this.play.game, A = G.audio, z = this.ink.let(_v.set(c[0], c[1], c[2]), by), d = Math.min(1, 12 / (4 + z.pos.distanceTo(G.camera.position)));
    if (A.ready) { A.noiseHit(A.now, 0.45, 'lowpass', 1400, 160, 0.6 * d, 0.8); A.tone(A.now, 'sine', 210, 70, 0.28, 0.35 * d); }
    G.particles.bubbles.burst(z.pos, 8, 1.6, 1, 0.07);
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
        q.squid = 1; z.back = T.squidBack; this.stats.squid++; play.send('sq', i);
        this.carried = 0.6;
        const A = G.audio; if (A.ready) { A.pop(0.5); A.wriggle(0.4); }
        G.particles.bubbles.burst(z.pos, 10, 1.5, 0.9, 0.06);
        if (!this.saidInk) { this.saidInk = true; play.say('You have a squid', 'good', 1100); }
      }
    }
  }
  touchInk() {
    const { play, q } = this, P = play.P, A = play.game.audio;
    for (const c of this.ink.list) {
      if (c.by !== 1 || c.hit || c.age < T.inkAfter || c.age > T.inkFor || this.fin[0]) continue;
      if (c.pos.distanceTo(P.pos) > T.inkWide) continue;
      c.hit = true; q.charge = 0; this.stats.inked++;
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
    else if (fin[0] != null || fin[1] != null) { if ((this.first += dt) > T.waitSecond) this.end(); }
  }
  tell() { const s = this.stats; this.play.send('d', [Math.round(this.q.dist * 10) / 10, this.fin[0] == null ? 0 : this.fin[0], this.q.squid, s.outs, s.bumps, s.slings, s.inked, s.squid, s.arch, s.rocks]); }
  home(at) {
    const { play } = this, P = play.P, G = play.game, A = G.audio;
    this.fin[0] = Math.round(at * 1000) / 1000;
    this.tell(); this.sendT = 0.3;
    const won = this.fin[1] == null || this.fin[0] < this.fin[1];
    P.spinT = 0.9;
    if (won) this.photo();
    G.particles.bubbles.burst(P.pos, 40, 3.4, 1.6, 0.1, null, 0.6);
    if (A.ready) { [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => A.pluck(A.now + i * 0.07, f, 0.28)); A.noiseHit(A.now, 1.2, 'highpass', 1500, 3200, 0.16, 0.6); }
    play.say(this.pair ? (won ? 'First' : 'Home') : clock(this.fin[0]), 'good', 1800);
    P.control = false; P.auto = { forward: true };
    this.tail = 0.45; // (she swims on through the arch for a moment, then lets go)
  }
  photo() { if (!this.snapped) this.play.snap('River race'); this.snapped = true; }
  end() {
    const { play, fin, slot } = this;
    if (this.left) { play.finish({ win: null, left: true, t: [Math.round(fin[0] * 100) / 100], laps: [], medal: -1 }); return; } // (nobody's best: some of it was swum in a wake)
    if (!this.pair) {
      const time = Math.round(fin[0] * 100) / 100, r = play.record('race', time, true);
      let medal = -1; T.medals.forEach((m, i) => { if (time <= m) medal = i; });
      if (r.fresh) this.keepGhost(time);
      play.finish({ win: null, t: [time], laps: this.laps.map((x) => Math.round(x * 100) / 100), medal, fresh: r.fresh, was: r.was ?? null });
      return;
    }
    const t = slot ? [fin[1], fin[0]] : [fin[0], fin[1]], s = slot ? [this.theirs, this.stats] : [this.stats, this.theirs], d = slot ? [this.o.dist, this.q.dist] : [this.q.dist, this.o.dist];
    const r2 = (x) => (x == null ? null : Math.round(x * 100) / 100);
    const win = t[0] != null && t[1] != null ? (Math.abs(t[0] - t[1]) < 0.001 ? -1 : t[0] < t[1] ? 0 : 1) : t[0] != null ? 0 : t[1] != null ? 1 : d[0] > d[1] ? 0 : 1;
    play.finish({ win, t: t.map(r2), by: t[0] != null && t[1] != null ? Math.abs(t[0] - t[1]) : null, s: s.map((x) => ({ ...x })) });
  }
  // both windows, the moment it is over
  over(res) {
    this.ring.hide(); this.play.pin(0, null); this.play.pin(1, null); this.play.pin(2, null);
    const P = this.play.P;
    if (P.control) { P.control = false; P.auto = { forward: false }; }
    if (this.pair && res.win === this.slot) P.spinT = 0.9;
  }
  card(res) {
    const { play } = this;
    if (res.left) return { title: 'Home', sub: 'You swam the rest of it alone', cells: [[clock(res.t[0]), 'your time']] };
    if (res.win == null) {
      const next = T.medals[res.medal + 1], cells = [[clock(res.t[0]), res.fresh ? 'your best yet' : 'your time']];
      if (res.laps.length > 1) cells.push([clock(res.laps[0]), 'first lap'], [clock(res.laps[1] - res.laps[0]), 'second lap']);
      if (next) cells.push([clock(next), `for ${MEDAL[res.medal + 1].toLowerCase()}`]);
      return {
        title: res.medal < 0 ? 'Home' : MEDAL[res.medal],
        sub: res.fresh ? (res.was ? `${(res.was - res.t[0]).toFixed(2)} s quicker than before. That was your new ghost` : 'Next time that is the ghost to beat') : `${(res.t[0] - play.best.race).toFixed(2)} s behind your best`,
        cells,
      };
    }
    const names = [play.name(0), play.name(1)];
    const by = res.by == null ? `${names[1 - res.win]} did not make it to the line` : res.by < 0.2 ? 'By a beak' : `By ${res.by.toFixed(2)} seconds`;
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
    this.ghost.dress(G.species);
    this.trackT = 0;
    if (g && g.p && g.p.length > 30) {
      const n = g.p.length / 3, a = this.track = { n, x: new Float32Array(n), y: new Float32Array(n), z: new Float32Array(n), own: true };
      let x = 0, y = 0, z = 0;
      for (let i = 0; i < n; i++) { x += g.p[i * 3]; y += g.p[i * 3 + 1]; z += g.p[i * 3 + 2]; a.x[i] = x / 20; a.y[i] = y / 20; a.z[i] = z / 20; }
    } else this.track = null;
    this.ghost.show(0);
    this.ghostYaw = this.river.main.heading(0); this.ghostRoll = 0; this.ghostPitch = 0;
  }
  // where it was t seconds after "go"
  ghostAt(t, out) {
    const a = this.track, M = this.river.main;
    if (!a) {
      // (nobody has swum it yet: a steady turtle down a clean line, a little slower than the shell asks)
      const all = lerp(T.medals[0] + 4, T.medals[2], T.pace), v = this.goal / (all - 0.9), s = -2.6 + v * (Math.max(0, t) - 0.9 * (1 - Math.exp(-Math.max(0, t) / 0.9)));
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
    if (t <= 0) _v.x += 0; // (it waits on the line beside her)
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
    g.show(k * smoothstep(1.6, 5, near) * 0.95);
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
  words(dt, t, run) {
    const { play, q, o } = this, P = play.P, prog = (d) => clamp(d / this.goal, 0, 1), lap = clamp(Math.floor(Math.max(0, q.dist) / this.len) + 1, 1, T.laps);
    let mid = `Lap ${lap} of ${T.laps}`;
    if (this.pair) {
      const g = this.gap ?? 0;
      // (a nose in front has to be a real one, or the places flicker)
      if (run && !this.fin[0] && !this.fin[1]) { if (this.place === 0 || Math.abs(g) > 0.7) this.place = g >= 0 ? 1 : 2; } else if (this.fin[0] != null || this.fin[1] != null) this.place = this.fin[1] == null || (this.fin[0] != null && this.fin[0] < this.fin[1]) ? 1 : 2;
      if (run) {
        this.gapT -= dt;
        if (this.gapT <= 0) {
          this.gapT = 0.25; const n = Math.round(Math.abs(g) / 2);
          this.gapSaid = n < 1 ? 'beak to beak' : `${n} length${n > 1 ? 's' : ''} ${g > 0 ? 'ahead' : 'behind'}`;
        }
        if (!this.fin[0] && !this.fin[1]) mid += `  ·  ${this.gapSaid}`;
        else if (this.fin[0] != null && this.fin[1] == null) mid = `Waiting for ${play.name(1 - this.slot)}  ·  ${Math.max(0, Math.ceil(T.waitSecond - (t - this.fin[0])))}`;
        else if (this.fin[1] != null && this.fin[0] == null) mid = `${play.name(1 - this.slot)} is home  ·  ${Math.max(0, Math.ceil(T.waitSecond - (t - this.fin[1])))}`;
      }
      const a = { v: run ? (this.place === 1 ? '1st' : '2nd') : '', k: prog(q.dist), hot: this.place === 1 && run }, b = { v: run ? (this.place === 1 ? '2nd' : '1st') : '', k: prog(o.dist), hot: this.place === 2 && run };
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
    else if (q.squid) play.keyHint(g != null && g > 1 && g < 14 ? `<b>E</b> Ink for ${play.name(1 - this.slot)}` : '<b>E</b> Let the ink go');
    else play.keyHint('');
    // the ring in a wake
    this.ring.draw(q.charge, live && (q.charge > 0.04 || q.inWake > 0.4), P.pos, play.game.camera);
    // out of the river
    if (live && q.outT > T.outSay && !this.outSaid) { this.outSaid = true; play.say('Out of the river', 'bad', 1500); }
    if (q.outT === 0) this.outSaid = false;
    if (live && q.outT > T.outSay * 0.6) { const M = this.river.main, L = Math.min(9, 3 + Math.abs(q.st.across)); play.pin(1, M.at(q.st.near + L, 0, 0, _v), 'River', '#8ff0dc'); } else play.pin(1, null);
    // the short way, while it can still be taken
    const sf = q.st.s, F = this.river.forkS;
    play.pin(2, live && sf > F - 48 && sf < F + 3 && q.st.way === 0 ? this.mouth : null, 'Short way', '#ffd98a');
    // the other one
    if (foe && live && Math.abs(g) > 5) play.pin(0, _v.copy(foe.pos).setY(foe.pos.y + 0.6), this.pair ? play.name(1 - this.slot) : this.track ? 'Your best' : 'The pace', this.pair ? play.tint(1 - this.slot) : '#cfeeff'); else play.pin(0, null);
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
    const { q, play } = this, rig = play.game.rig, P = play.P;
    // (the rig has no say for a game in how wide the lens is, so it is leaned on: it settles this much wider)
    const wide = run && !this.fin[0] ? 6 * q.grip + 17 * clamp(q.slingT / (T.slingFor * 0.5), 0, 1) : 0;
    rig.fov += wide * (1 - Math.exp(-4 * dt));
    rig.distScale = damp(rig.distScale, run && !this.fin[0] ? (q.st.way ? 0.74 : 0.94) : 1, 3, dt);
    // home: she lets go, and the lens turns round to see who else comes over the line
    if (this.fin[0] != null) {
      this.watch += dt;
      if (this.tail > 0 && (this.tail -= dt) <= 0) P.auto = { forward: false };
      if (this.watch > 0.7) {
        const M = this.river.main, o = this.view || (this.view = { pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 58, lambda: 2.2, follow: 2.6 });
        M.at(27, -2.6, 0.5, o.pos); M.at(1, 0, 0.4, o.look);
        o.look.lerp(P.pos, 0.6); // (she rests a little way behind the line, with the arch and whoever comes through it at her back)
        rig.override = o;
      }
    }
  }

  // ---------------------------------------------------------------- the picture
  draw(dt, t) {
    const { play, q, o, look, foe } = this, G = play.game, P = play.P, run = play.phase === 'run' || play.phase === 'end';
    this.cheer = damp(this.cheer, 0, 0.8, dt);
    const lastLap = q.dist > this.len;
    look.update(dt, q.dist, { s: q.st.way ? q.st.at : q.st.near ?? 0, u: q.st.u ?? 0, way: q.st.way ?? 0 }, 1, Math.max(this.cheer, lastLap ? 0.6 : 0));
    this.wakes[0].update(dt, q, P.pos, run && this.pair ? 0.3 * q.grip : 0, 0, EVERY);
    this.wakes[1].update(dt, o, foe.pos, run && this.seen ? (this.pair ? 1 : 0.8 * this.ghost.k) * (o.r < 1.2 ? 1 : 0.3) : 0, q.inWake * (q.charge >= 1 ? 1 : 0.5), EVERY);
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
      ride(6, q.squid, P, P.vel, dt); ride(7, o.squid, play.other, this.step, 1);
      S.done(dt);
    }
  }

  // ---------------------------------------------------------------- the other window
  on(k, d) {
    const { play, q, o } = this, P = play.P, A = play.game.audio;
    if (k === 'd') {
      const L = this.len;
      // (counted here from what is seen of her; this only puts right a lap that was lost with a dropped line)
      if (Math.abs(d[0] - o.dist) > L * 0.6) o.dist += Math.round((d[0] - o.dist) / L) * L;
      o.squid = d[2]; const s = this.theirs; [s.outs, s.bumps, s.slings, s.inked, s.squid, s.arch, s.rocks] = d.slice(3);
      if (d[1] && this.fin[1] == null) {
        this.fin[1] = d[1]; this.cheer = 1;
        if (this.fin[0] == null) { this.photo(); play.say(`${play.name(1 - this.slot)} is home`, 'bad', 1500); if (A.ready) A.chirp(); }
      }
    } else if (k === 'sq') { const z = this.spots[d]; if (z) { z.back = T.squidBack; o.squid = 1; } } else if (k === 'ink') { o.squid = 0; this.dropInk(d, 1); } else if (k === 'hit') {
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
