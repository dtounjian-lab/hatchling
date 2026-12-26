// Keep-away. A strand of golden kelp, two turtles who both want it, and a pod of dolphins who had it first.
//
//   the duel     whoever has it cannot dash, only roll out of the way (half a second when nobody can touch her, then four to
//                wait). Whoever wants it has the dash. A dash that meets a roll goes sailing past, head over heels
//   the dash     the key only lights up when a dash from here would reach the kelp (`can`). It then bends up or down toward it
//                (`steer`), and one that misses says why (`missed`)
//   the clock    the last twenty seconds count double, and time does not run out on whoever is behind and has it
//   a touch      is judged on the screen of the one who touches. The kelp is then stretched between the two for a moment (tug)
//                before it goes over: a roll in that moment still saves it, and it hides the time the word takes to travel
//   the word     the lead's window says who has it (`turn`, sent at once and repeated in the stream), and moves the dolphins
//   own          0, 1: a turtle, by seat. 2, 3, 4: a dolphin. 5: loose. 6: in the water between two dolphins
//   the pod      starts with it and shows off, comes for it when a turtle has had it too long, and brings it back at once to where
//                the two of them are. Loose, it drifts toward them. Alone, the three of them hunt her in turns
//
// The strand itself is in ../keepaway-kelp.js, the dolphins in ../keepaway-pod.js, every number in ../tune.js.
import * as THREE from 'three';
import { groundHeight } from '../../world/terrain.js';
import { surfaceHeight } from '../../world/water.js';
import { clamp, damp, lerp, smoothstep, wrapAngle } from '../../core/util.js';
import { LightRing } from '../kit.js';
import { KEEP as K } from '../tune.js';
import { GoldenKelp } from '../keepaway-kelp.js';
import { KeepPod } from '../keepaway-pod.js';

const LOOSE = 5, AIR = 6, TAU = Math.PI * 2;
const GOLD = '#ffcf5e';
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _f = new THREE.Vector3(), _u = new THREE.Vector3(), _g = new THREE.Color(1, 0.72, 0.3);
const hand = () => ({ roll: -9, side: 1, rest: 0, tumble: 0, tumbleT: 9, way: 1, dash: -9, wasDash: 0, burst: 0, wait: 0, shown: -9, try: null, hid: false });
// how near a point is to an animal's long axis (back: behind its middle, front: before it)
const toBody = (v, pos, fwd, back, front) => { const k = clamp(_c.copy(v).sub(pos).dot(fwd), -back, front); return _c.copy(pos).addScaledVector(fwd, k).distanceTo(v); };

export class KeepAway {
  static meta = {
    id: 'keepaway', name: 'Keep-away', short: 'Golden kelp and a wild pod',
    line: 'Get the golden kelp. Hang on to it for 20 seconds',
    solo: 'Get the golden kelp. Keep it from the pod for 20 seconds',
    keys: '<b>E</b> dashes at it, when the key lights up<br>Once it is yours, <b>E</b> rolls you out of the way',
    soloKeys: '<b>E</b> dashes at it, when the key lights up<br>Once it is yours, <b>E</b> rolls you out of a dolphin’s way',
    icon: '', hold: 2.4, // (R only works once the card is up: nobody should have to wait for it)
  };

  static K = K; // (for the tests, which try other numbers)

  constructor(play) {
    this.play = play;
    const S = play.game.scene;
    this.ring = new LightRing(S, '#ffdf9a', 6).place(K.x, K.z, K.r);
    this.kelp = new GoldenKelp(S);
    this.pod = new KeepPod(play.game);
    this.hands = [hand(), hand()];
    this.hold = [0, 0];
    this.free = new THREE.Vector3(); this.freeV = new THREE.Vector3(); this.from = new THREE.Vector3(); this.at = new THREE.Vector3(); this.drop = new THREE.Vector3(); this.mid = new THREE.Vector3();
    this.crown = { pos: new THREE.Vector3(), up: new THREE.Vector3(), fwd: new THREE.Vector3(), r: 0.3 };
    this.over3 = { x: 0, z: 0, a: 0, top: 0, t: 0 };
    this.cam = { pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 50, lambda: 60, follow: 60 };
    this.shell = { pos: null, fwd: new THREE.Vector3(), up: new THREE.Vector3(), rad: new THREE.Vector3() };
    this.none = { forward: false, back: false, left: false, right: false, rise: false, dive: false, dash: false, sprint: false };
    // what is this game's alone on the screen: where the danger is behind her, and a word on the dash bar
    const st = document.createElement('style');
    st.textContent = `.keepaway-near { position: absolute; left: 50%; top: 53%; width: 0; height: 0; opacity: 0; pointer-events: none; }
      .keepaway-near svg { position: absolute; left: -210px; top: -210px; width: 420px; height: 420px; overflow: visible; filter: drop-shadow(0 0 10px var(--c)); }
      .keepaway-near path { fill: none; stroke: var(--c); stroke-linecap: round; }
      body[data-game=keepaway] #mDash span { font-size: 0; } body[data-game=keepaway] #mDash span::after { content: 'Dash'; font-size: 10px; } body[data-game=keepaway].keepaway-mine #mDash span::after { content: 'Roll'; }
      body[data-game=keepaway].keepaway-mine #mDash i { background: linear-gradient(90deg, #ffb43c, #ffe6a6); } body.keepaway-over #mDash { visibility: hidden; }
      body[data-game=keepaway].keepaway-lit .play-key { color: #ffe6a6; font-size: 21px; text-shadow: 0 0 16px rgba(255,180,60,0.55), 0 1px 10px rgba(0,0,0,0.7); } body[data-game=keepaway].keepaway-lit .play-key b { background: rgba(255,190,80,0.34); border-color: #ffd98a; }
      body[data-game=keepaway].keepaway-lit #mDash i { background: linear-gradient(90deg, #ffb43c, #ffe6a6); }
      .keepaway-last { position: absolute; left: 50%; top: 58px; transform: translateX(-50%); text-align: center; opacity: 0; transition: opacity 0.3s; pointer-events: none; text-shadow: 0 3px 24px rgba(0,14,24,0.7); white-space: nowrap; }
      .keepaway-last.on { opacity: 1; } .keepaway-last b { display: block; font-family: var(--display); font-weight: 400; font-size: clamp(48px, 5.4vw, 74px); line-height: 0.95; color: #fff; font-variant-numeric: tabular-nums; }
      .keepaway-last small { display: block; margin-top: 3px; font-size: 14px; font-weight: 500; letter-spacing: 0.02em; color: #ffd98a; } .keepaway-last.hot b { color: #ffa48f; } .keepaway-last.words b { font-size: clamp(34px, 3.6vw, 50px); color: #ffd98a; }
      .keepaway-last.tick b { animation: keepaway-tick 0.34s cubic-bezier(0.2, 1.7, 0.4, 1); } @keyframes keepaway-tick { from { transform: scale(1.38); } to { transform: scale(1); } }
      body[data-game=keepaway].keepaway-late .play-call { top: calc(19vh + 34px); }`;
    document.head.appendChild(st);
    this.near = document.createElement('div'); this.near.className = 'keepaway-near';
    this.near.innerHTML = '<svg viewBox="-210 -210 420 420"><path d="M-62 -178 A188 188 0 0 1 62 -178" stroke-width="5"/><path d="M-30 -196 A198 198 0 0 1 30 -196" stroke-width="3" opacity=".6"/></svg>';
    (document.getElementById('hud') || document.body).appendChild(this.near);
    this.nearC = '';
    this.lastEl = document.createElement('div'); this.lastEl.className = 'keepaway-last'; this.lastEl.innerHTML = '<b></b><small></small>';
    (document.getElementById('hud') || document.body).appendChild(this.lastEl);
    this.sim = null; // (tests only: a second turtle played in this same window, { input })
  }
  get solo() { return !this.play.pair; }
  get local() { return this.sim ? [0, 1] : [this.play.me]; }
  inp(s) { return this.sim && s !== this.play.me ? this.sim.input : this.play.game.input; }
  late20(t) { return !this.solo && t >= K.time - K.last; } // (seconds count double from here on)
  body(own) { return own < 2 ? this.play.turtle(own) : own < 5 ? this.pod.list[own - 2] : null; }

  // ---------------------------------------------------------------- a round
  setup() {
    const { play } = this, G = play.game, P = play.P, r = play.random(1);
    this.t = -9; this.own = 2; this.seq = 0; this.wild = 0; this.lock = 0; this.bar = -1; this.barT = 0; this.held = 0; this.tug = null; this.tugT = 0; this.tugBy = -1;
    this.hold[0] = this.hold[1] = 0; this.hands.forEach((h) => Object.assign(h, hand()));
    this.rnd = r; this.fromT = 9; this.end = null; this.beat = 0; this.warned = [false, false]; this.jobs = ['', '', '']; this.lines = [];
    this.podT = K.careful - 1; this.podFor = K.first + this.podT; this.mode = 'show'; this.passT = -1.2; this.lazy = false; this.guarded = this.hurry = false; this.toss = null; this.gapT = K.solo.first; this.turnOf = 0; this.dt = 1 / 60; this.lensK = 1; this.wasReady = true; this.soloFrom = 0; this.partial = false; this.ripe = false; this.litT = 0; this.lit = false; this.seekK = 0; this.lastN = null; this.lateSaid = false;
    this.n = { takes: [0, 0], miss: [0, 0], rolls: [0, 0], robbed: [0, 0], pod: 0, changes: 0, holds: [], met: 0, dashed: 0, asleep: 0, half: -1 };
    // the two of them on opposite sides of the ring, the pod between. (who gets which side is a toss-up, the same in both windows: the kelp starts nearer to one of them)
    const flip = !this.solo && r() < 0.5 ? 1 : 0;
    for (const s of this.local) {
      const Q = play.turtle(s), a = this.solo ? 0.6 : 0.6 + (s ^ flip) * Math.PI, x = K.x + Math.sin(a) * K.apart, z = K.z + Math.cos(a) * K.apart;
      Q.placeAt(_a.set(x, -6.2, z), a + Math.PI, 'swim');
      Q.control = false; Q.auto = this.none; Q.canBreach = false; Q.dashRest = K.dashRest;
    }
    G.lookFree = true; // (she may look about while she waits)
    this.pod.reset(r);
    this.free.copy(this.pod.list[0].snout); this.from.copy(this.free); this.at.copy(this.free);
    this.kelp.reset(this.at, _f.copy(this.pod.list[0].fwd));
    this.kelp.show(true); this.ring.show(1); this.ringK = 1; this.live = true;
    this.mid.set(K.x, -6, K.z); this.kelp.aim = this.kelp.seek = 0;
    G.dolphins.lend(() => play.guard('late'));
    this.bots = [this.bot(), this.bot()];
    P.aimPitch = 0.02;
  }
  start() {
    this.play.game.lookFree = false;
    for (const s of this.local) this.play.turtle(s).control = true;
    this.passT = 0.6;
  }
  stop() {
    const { play } = this, G = play.game, P = play.P;
    if (!this.live) return;
    this.live = false; this.end = null;
    this.kelp.show(false); this.ring.show(0); this.near.style.opacity = 0; this.lastEl.className = 'keepaway-last';
    document.body.classList.remove('keepaway-mine', 'keepaway-over', 'keepaway-lit', 'keepaway-late');
    G.lookFree = false; P.canBreach = true; P.auto = { ...this.none }; P.roll = 0;
    G.dolphins.lend(null, this.pod.list);
  }
  // her partner has gone: the pod turns on her instead
  alone(was) {
    if (was === 1) { this.hands.reverse(); this.hold.reverse(); this.own = this.own < 2 ? 1 - this.own : this.own; this.bar = this.bar < 0 ? -1 : 1 - this.bar; }
    this.tug = null; this.tugBy = -1; this.partial = true; this.guarded = this.hurry = false; this.hold[1] = 0; this.lines.length = 0;
    for (const d of this.pod.list) if (d.job === 'call' || d.job === 'come' || d.job === 'past') this.pod.give(d, 'watch');
    if (this.own === 1) this.turn({ q: this.seq + 1, own: LOOSE, how: 'drop' });
    else if (this.own === AIR) { this.own = LOOSE; this.toss = null; }
    if (this.own >= 2 && this.own < 5) { this.mode = 'show'; this.podT = 0; this.podFor = 3; this.passT = 0.4; for (const d of this.pod.list) this.pod.give(d, 'show'); }
    this.gapT = K.solo.first;
  }

  // ---------------------------------------------------------------- every frame
  update(dt, t) {
    const { play } = this, G = play.game;
    if (!this.live) return;
    this.dt = dt; this.t = t;
    const run = play.phase === 'run';
    this.lock = Math.max(0, this.lock - dt); this.barT = Math.max(0, this.barT - dt); this.tugT = Math.max(0, this.tugT - dt); if (this.tugT <= 0) this.tugBy = -1;
    if (this.end) { this.finale(dt); return; }
    if (run) for (const s of this.local) this.think(s, dt, t); else for (const s of this.local) this.still(s, dt);
    for (let s = 0; s < 2; s++) if (!this.local.includes(s)) { const h = this.hands[s]; h.tumble = Math.max(0, h.tumble - dt); h.tumbleT += dt; h.rest = Math.max(0, h.rest - dt); }
    if (run && this.own < 2) { this.held += dt; if (this.lock <= 0) this.hold[this.own] = Math.min(K.goal, this.hold[this.own] + dt * (this.late20(t) ? 2 : 1)); } // (the second in which nobody can take it does not count)
    if (play.lead) this.rule(dt, t, run); else this.pod.follow(dt, t, this.free);
    if (this.end) return; // (that was the last second)
    this.watchPod(dt, t);
    this.screen(dt, t, run);
  }

  // the wait before "go": she hangs in the water and looks on
  still(s, dt) { const P = this.play.turtle(s); if (!P) return; P.vel.multiplyScalar(Math.exp(-2 * dt)); P.vel.y += Math.sin(this.play.game.time * 1.1 + s) * 0.12 * dt; }

  // one turtle that is played in this window
  think(s, dt, t) {
    const { play } = this, G = play.game, H = this.hands[s], P = play.turtle(s), I = this.inp(s), mine = this.own === s, me = s === play.me;
    H.rest = Math.max(0, H.rest - dt); H.wait = Math.max(0, H.wait - dt); H.burst = Math.max(0, H.burst - dt); H.tumbleT += dt;
    this.ring.hold(P, dt, 3);
    // (a soft lid under the surface: the lens stays below with her)
    const over = P.pos.y + K.roof; if (over > -0.6) P.vel.y -= (over + 0.6) * 26 * dt;
    // (and a soft floor over the sand. The lens hangs behind her and, when she looks up, below her: where there is no room for it she looks up only as far as there is)
    const h = P.pos.y - groundHeight(P.pos.x, P.pos.z); if (h < K.floor) P.vel.y += (K.floor - h) * 24 * dt;
    const most = Math.asin(clamp((h + 0.9) / (8.3 * this.lensK), 0.2, 1)); if (P.aimPitch > most) P.aimPitch = damp(P.aimPitch, most, 6, dt);
    // (close behind, in the other one's wake, the water carries a hunter along: she gains a little even between two dashes)
    const F = this.own === 1 - s && !this.solo ? play.turtle(this.own) : null;
    let tow = 0; if (F) { _a.copy(F.pos).sub(P.pos); const d = _a.length(); if (d < K.wakeFar && _a.dot(P.forward(_f)) > 0.6 * d) tow = 1; }
    P.mod = H.burst > 0 ? K.burstBy : damp(P.mod, tow ? K.wake + K.wakeMore * clamp((this.hold[1 - s] - this.hold[s]) / 8, 0, 1) : 1, 3, dt);
    if (P.dashT > H.wasDash + 0.3) { H.dash = t; this.dashed(s); play.send('dash', { t }); if (!mine) this.tried(s, t, P, H); }
    H.wasDash = P.dashT;
    if (P.dashT > 0 && !mine && H.tumble <= 0) this.steer(s, P, dt);
    if (H.try) this.missed(s, t, P, H);
    // head over heels: out of her hands, still flying
    if (H.tumble > 0) {
      H.tumble -= dt;
      const k = 1 - Math.max(0, H.tumble) / K.tumble, held = H.tumble > K.tumble - K.daze;
      P.control = !held; P.auto = this.none;
      if (held) { P.aimYaw += H.way * 2.6 * Math.sin(k * 9) * dt; P.aimPitch = damp(P.aimPitch, 0.1, 1.5, dt); P.vel.multiplyScalar(Math.exp(-1.0 * dt)); }
      if (Math.random() < dt * 26) G.particles.bubbles.burst(P.pos, 1, 1.6, 1.1, 0.13);
      if (H.tumble <= 0) { P.control = true; H.tumble = 0; }
    }
    // the one action: E, a click (or Shift). A dash for whoever wants it, a roll for whoever has it
    const act = I.pressed.has('KeyE') || I.pressed.has('Mouse0') || I.pressed.has('ShiftLeft') || I.pressed.has('ShiftRight');
    if (mine) {
      I.pressed.delete('ShiftLeft'); I.pressed.delete('ShiftRight'); P.dashT = 0; H.wasDash = 0;
      if (act && H.rest <= 0 && H.tumble <= 0) this.roll(s, t, I, P, H);
      P.dashCD = 2.3 * Math.min(0.98, H.rest / K.rollRest); // (the bar over the word Roll)
    } else if (act && H.tumble <= 0) I.pressed.add('ShiftLeft');
    // the roll carries her out of the line
    const r = t - H.roll;
    if (r < 0.3) { _u.set(Math.cos(P.yaw), 0, -Math.sin(P.yaw)); P.ext.addScaledVector(_u, H.side * K.rollSide * 3); P.ext.y += H.way * K.rollUp * 3; }
    if (this.play.phase === 'run') this.touch(s, t, P, H);
    // (it is somewhere behind her: she comes about more quickly)
    let back = 0; if (!mine && H.tumble <= 0) { _a.copy(this.at).sub(P.pos).setY(0); const l = _a.length(); P.forward(_f).setY(0).normalize(); if (l > 2) back = smoothstep(0.75, 0.1, _a.dot(_f) / l); }
    P.turnMod = 1 + 0.6 * back;
  }

  // ---------------------------------------------------------------- the dash
  // what is there to be caught, and how fast it is going
  prey(v) { const Q = this.own < 2 ? this.play.turtle(this.own) : null; return Q ? v.copy(Q.pos) : v.copy(this.at); }
  preyV(v) { const Q = this.body(this.own); return Q ? v.copy(Q.vel) : v.set(0, 0, 0); }
  // Would a dash from here reach it? Where it will be, tenth by tenth of a second, against how far the dash has carried her by then
  can(s) {
    const P = this.play.turtle(s), H = this.hands[s], o = this.own;
    if (!P || o === s || o === AIR || this.guarded || this.end || H.tumble > 0 || H.wait > 0 || this.tugBy >= 0 || (o > 1 && o < 5 && !this.ripe)) return false; // (a dolphin that is on its guard tosses it on before she is there)
    const from = Math.max(this.lock, this.bar === s ? this.barT : 0);
    this.prey(_a).sub(P.mouth); this.preyV(_b);
    for (let k = 1; k <= 9; k++) {
      const T = k * 0.1; if (T < from) continue;
      _u.copy(_a).addScaledVector(_b, T); const d = _u.length();
      if (d > K.dashPace * 0.97 * T + K.reachDash) continue;
      return d < 1.6 || (Math.abs(wrapAngle(Math.atan2(_u.x, _u.z) - P.yaw)) < K.aimSide + 1.1 / d && Math.abs(Math.asin(clamp(_u.y / d, -1, 1)) - P.pitch) < K.aimUp);
    }
    return false;
  }
  // under way it bends toward the kelp: up or down as far as it takes, sideways only a little
  steer(s, P, dt) {
    const v = P.vel.length(); if (v > K.dashPace) P.vel.multiplyScalar(damp(v, K.dashPace, 12, dt) / v);
    if (this.guarded || this.own === AIR) return;
    this.prey(_a).sub(P.mouth); const l = _a.length(); if (l > 13 || l < 0.7) return;
    _a.addScaledVector(this.preyV(_b), Math.min(0.6, l / K.dashPace)); const d = Math.max(0.1, _a.length());
    const side = wrapAngle(Math.atan2(_a.x, _a.z) - P.yaw), up = Math.asin(clamp(_a.y / d, -1, 1)) - P.pitch;
    if (Math.abs(side) > 0.75) return;
    const a = clamp(side, -K.bendSide * dt, K.bendSide * dt), b = clamp(up, -K.bend * dt, K.bend * dt);
    P.yaw += a; P.aimYaw += a; P.pitch = clamp(P.pitch + b, -1.3, 1.3); P.aimPitch = clamp(P.aimPitch + b * 0.75, -1.3, 1.3);
    const w = P.vel.length(); P.vel.lerp(P.forward(_f).multiplyScalar(w), 1 - Math.exp(-11 * dt));
  }
  // every dash of hers is watched, and one that comes to nothing says why
  tried(s, t, P, H) { this.prey(_a).sub(P.mouth); const d = _a.length(); H.try = d < 15 && _a.dot(P.forward(_f)) > 0.55 * d ? { at: t, q: this.seq, own: this.own, best: 1e9, up: 0, side: 0, ahead: 0 } : null; }
  missed(s, t, P, H) {
    const q = H.try, me = s === this.play.me;
    if (this.tugBy === s || H.tumble > 0 || this.guarded || this.own === s) { H.try = null; return; }
    if (this.seq !== q.q) { H.try = null; if (me && q.own > 1 && q.own < 5 && this.own === AIR && q.best < 7) this.play.say('They tossed it on', '', 900); return; }
    this.prey(_a).sub(P.mouth); const d = _a.length();
    if (d < q.best) { q.best = d; q.up = _a.y; q.ahead = _a.dot(P.forward(_f)); q.side = Math.sqrt(Math.max(0, d * d - q.up * q.up - q.ahead * q.ahead)); }
    if (t - q.at < 0.8 && d < q.best + 2.2) return;
    H.try = null; if (!me || q.best > 8) return;
    // (hers for the taking, but not yet: or it was still ahead of her when the dash was spent)
    const early = q.best < K.reachDash + 0.2 || q.ahead > Math.max(1.4, Math.abs(q.up), q.side);
    this.play.say(early ? 'Too early' : Math.abs(q.up) > q.side ? (q.up > 0 ? 'Too low' : 'Too high') : 'Too wide', '', 1000); // (its height over her: positive, and she went under it)
  }
  roll(s, t, I, P, H) {
    const Q = this.threat(s);
    // which way: as she steers, or else away from whoever is coming
    _u.set(Math.cos(P.yaw), 0, -Math.sin(P.yaw)); // (her left)
    let side = I.left ? 1 : I.right ? -1 : 0, way = I.rise ? 1 : I.dive ? -1 : 0;
    if (Q) { _a.copy(P.pos).sub(Q.pos); if (!side) side = _a.dot(_u) >= 0 ? 1 : -1; }
    if (!side) side = Math.random() < 0.5 ? 1 : -1;
    const bed = groundHeight(P.pos.x, P.pos.z), mid = (bed - K.roof) / 2;
    if (!way) way = P.pos.y > mid ? -1 : 1;
    H.roll = t; H.side = side; H.way = way; H.rest = K.rollRest;
    this.n.rolls[s]++;
    this.play.send('roll', { t, side, way });
    this.rolled(s, P);
  }
  // who is after the one with the kelp (the nearest thing that is)
  threat(s) {
    let best = null, bd = 40;
    const Q = this.solo ? null : this.play.turtle(1 - s), P = this.play.turtle(s);
    if (Q && P) { const d = Q.pos.distanceTo(P.pos); if (d < bd) { bd = d; best = Q; } }
    if (P) for (const d of this.pod.list) if (d.job === 'come' || d.job === 'call') { const l = d.pos.distanceTo(P.pos); if (l < bd) { bd = l; best = d; } }
    return best;
  }

  // has she got hold of it? (asked on her own screen)
  touch(s, t, P, H) {
    // (they have taken it back and mean to keep it for a while: whoever tries gets it flicked over her head)
    if (this.guarded && this.own < 5 && this.own > 1 && H.wait <= 0 && H.tumble <= 0) {
      const d = this.pod.list[this.own - 2];
      if (toBody(P.mouth, d.pos, d.fwd, 1, 2.6) < K.reach + 0.8) { H.wait = 0.9; if (this.play.lead) this.tease(); else this.play.send('tease', {}); }
      return;
    }
    if (this.guarded) return;
    if (this.own === s || H.tumble > 0 || H.wait > 0 || this.lock > 0 || this.tugBy >= 0 || (this.bar === s && this.barT > 0)) return;
    const dash = t - H.dash < K.attack, reach = dash ? K.reachDash : K.reach;
    let hit = false;
    if (this.own < 2) {
      const Q = this.play.turtle(this.own); if (!Q) return;
      const rolling = t - this.hands[this.own].roll < K.safe;
      if (rolling && !dash) return;
      hit = rolling ? P.pos.distanceTo(Q.pos) < K.meet : Math.min(toBody(P.mouth, Q.pos, Q.forward(_f), 0.9, 0.9), this.kelp.near(P.mouth)) < reach;
    } else if (this.own < 5) {
      const d = this.pod.list[this.own - 2];
      hit = Math.min(toBody(P.mouth, d.pos, d.fwd, 0.4, 2.6) - 0.5, this.kelp.near(P.mouth)) < reach;
    } else hit = Math.min(this.kelp.near(P.mouth), this.at.distanceTo(P.pos) - 0.7) < reach + 0.6;
    if (!hit) return;
    H.wait = 0.4;
    const c = { q: this.seq, s, t: Math.round(t * 1000) / 1000, dash };
    this.pull(s);
    if (this.play.lead) this.claim(c); else this.play.send('touch', c);
  }

  tease() { if (this.guarded && this.own > 1 && this.own < 5 && this.passT > 0.12) { this.hurry = true; this.play.send('haha', {}); this.laugh(0.9); } }

  // ---------------------------------------------------------------- the lead's word
  claim(c) {
    if (this.play.phase !== 'run' || this.lock > 0 || this.guarded || c.s === this.own || (this.bar === c.s && this.barT > 0)) return;
    if (this.own < 2 ? c.q !== this.seq : c.q < this.wild) return;
    // both had it at once: whoever was first by the round's clock
    if (this.tug) { if (c.t < this.tug.t) { this.tug.s = c.s; this.tug.t = c.t; this.tug.dash = c.dash; } return; }
    const lag = this.play.pair && !this.sim ? clamp(this.play.game.net.rtt / 1000, 0, 0.15) + 0.03 : 0;
    this.tug = { s: c.s, t: c.t, dash: c.dash, at: this.own < 2 ? c.t + K.tug + (this.local.includes(this.own) ? 0 : lag) : this.t + (this.sim ? 0 : lag) };
    if (this.own < 2) { this.pull(c.s); this.play.send('tug', { s: c.s }); }
  }
  settle() {
    const g = this.tug; this.tug = null;
    if (this.own < 2) {
      const r = this.hands[this.own].roll;
      if (r > g.t - K.safe && r <= g.t + K.tug) { const o = { s: g.s, by: this.own, dash: g.dash, way: Math.random() < 0.5 ? 1 : -1 }; this.play.send('slip', o); this.slip(o); return; }
      if (g.dash && g.s < 2) { this.n.dashed++; if (this.hands[this.own].rest <= 0) this.n.asleep++; }
    }
    this.change(g.s, this.own < 2 ? (g.s < 2 ? 'grab' : 'pod') : 'wild');
  }
  change(own, how) { const o = { q: this.seq + 1, own, how, from: this.own }; this.play.send('own', o); this.turn(o); }

  // who has it now, in both windows
  turn(o) {
    if (o.q <= this.seq) return;
    const was = this.own, me = this.play.me, A = this.play.game.audio;
    this.seq = o.q; this.own = o.own; this.from.copy(this.at); this.fromT = 0; this.tugBy = -1; this.tugT = 0; this.tug = null;
    if (o.own < 2 || o.own === LOOSE) this.guarded = false; else if (was < 2) this.guarded = !this.solo;
    if (was < 2) { this.wild = o.q; if (this.held > 0.25) this.n.holds.push(Math.round(this.held * 100) / 100); }
    if (o.how !== 'toss' && o.how !== 'catch' && o.how !== 'drop') this.n.changes++;
    this.held = 0; this.lock = o.how === 'pod' ? K.podPeace : o.how === 'toss' || o.how === 'catch' ? this.lock : o.how === 'drop' ? K.dropPeace : 0;
    if (o.own < 2) {
      const H = this.hands[o.own], T = this.play.turtle(o.own);
      this.lock = K.peace; H.burst = K.burst; H.rest = 0; H.roll = -9; this.wasReady = true;
      this.n.takes[o.own]++;
      if (T) this.play.game.particles.glow.burst(T.mouth, 12, 2.2, 0.7, 0.16, _g);
      this.snatch(o.own === me ? 0.9 : 0.5);
      if (was >= 2 || o.how !== 'grab') { if (o.own === me) this.play.say('You have it', 'good', 1100); else this.play.say(`${this.play.name(o.own)} has it`, '', 1100); }
    }
    if (was < 2 && (o.how === 'grab' || o.how === 'pod')) {
      // the robbed one goes round like a top
      const T = this.play.turtle(was);
      this.bar = was; this.barT = K.back; this.n.robbed[was]++;
      if (T) { T.spinT = 0.9; if (this.local.includes(was)) { T.dashCD = K.afterLoss; T.vel.multiplyScalar(0.72); } this.play.game.particles.bubbles.burst(T.pos, 14, 2.2, 1.2, 0.14); }
      if (was === me) { this.play.game.rig.shake(0.5); this.play.say(o.how === 'pod' ? 'The pod has it back' : 'Stolen', 'bad', 1300); this.robbed(); }
      else if (o.how === 'pod') this.play.say('The pod has it back', '', 1300); else if (o.own === me) this.play.say('Got it', 'good', 1100);
    }
    if (o.how === 'pod') this.n.pod++;
    if (o.how === 'drop' && this.play.phase === 'run') { this.play.say('Up for grabs', '', 1100); if (A.ready) { A.tone(A.now, 'sine', 880, 440, 0.4, 0.12); } }
    if (o.how === 'toss' && A.ready) A.tone(A.now, 'sine', 620, 1180, 0.32, 0.05 * this.loud(this.at));
    this.jobDone(o, was);
  }
  // the pod's side of a change (only the lead moves them)
  jobDone(o, was) {
    if (!this.play.lead) return;
    const L = this.pod.list;
    if (o.own < 2) {
      this.toss = null; this.mode = 'watch'; this.gapT = lerp(K.solo.gap[0], K.solo.gap[1], this.hold[0] / K.goal) + 0.6;
      for (const d of L) { d.tries = 0; if (d.job !== 'past') this.pod.give(d, 'watch'); }
    } else if (o.how === 'pod') {
      this.mode = 'show'; this.podT = 0; this.podFor = lerp(K.play[0], K.play[1], this.rnd()); this.passT = 1.1; this.lazy = false;
      for (const d of L) { d.tries = 0; this.pod.give(d, 'show'); }
    } else if (o.how === 'drop') {
      this.mode = 'loose'; this.podT = 0;
      for (const d of L) this.pod.give(d, 'watch');
      if (was >= 2 && was < 5) { const d = L[was - 2]; d.nextLeap = 0.2; this.freeV.copy(d.vel).multiplyScalar(0.25); this.freeV.y += 1.2; } else this.freeV.set(0, 1, 0);
      this.free.copy(this.at);
    }
  }
  // a dash that met a roll
  slip(o) {
    const { play } = this, me = play.me, T = o.s < 2 ? play.turtle(o.s) : null;
    this.tug = null; this.tugBy = -1; this.tugT = 0;
    if (o.s < 2) {
      const H = this.hands[o.s]; H.wait = 0.55;
      if (o.dash) {
        this.n.miss[o.s]++; this.n.met++;
        H.tumble = K.tumble; H.tumbleT = 0; H.way = o.way;
        if (T) { if (this.local.includes(o.s)) { T.dashT = Math.max(T.dashT, 0.2); T.dashCD = Math.max(T.dashCD, K.afterMiss); } play.game.particles.bubbles.burst(T.pos, 26, 3, 1.5, 0.17); }
        this.whee(o.s === me ? 1 : 0.7);
        if (o.s === me) { play.game.rig.shake(0.35); play.say('Right past', 'bad', 1200); }
      }
    } else { if (play.lead) this.pod.pass(this.pod.list[o.s - 2]); this.laugh(0.7); this.n.dodged = (this.n.dodged || 0) + 1; }
    // (a roll that beat something comes back sooner than one thrown away)
    if (o.by < 2 && (o.dash || o.s >= 2)) this.hands[o.by].rest = Math.min(this.hands[o.by].rest, K.rollWon);
    if (o.by === me) play.say('Slipped away', 'good', 1100);
  }

  // the lead, every frame: seconds, the pod, the end
  rule(dt, t, run) {
    const { play } = this, L = this.pod.list, W = this.watchers || (this.watchers = { near: (d) => this.nearest(d), pace: (d) => this.pace(d) });
    if (run && this.tug && t >= this.tug.at) this.settle();
    if (this.own === AIR && this.toss) this.fly(dt);
    else if (this.own === LOOSE) this.sink(dt);
    else if (this.own >= 2 && this.own < 5) { this.free.copy(this.at); this.showOff(dt, t, run); }
    this.between(_u); this.mid.lerp(_u, 1 - Math.exp(-1.4 * dt)); W.mid = this.mid; W.guarded = this.guarded;
    this.ripe = this.lazy || (this.mode === 'bring' && !this.guarded);
    if (run && this.own < 2) this.referee(dt);
    W.t = t; W.solo = this.solo; W.has = this.own >= 2 && this.own < 5 ? this.own - 2 : -1; W.lazy = this.lazy; W.drop = this.drop; W.quiet = false; W.turtles = play.pair ? this.both || (this.both = [null, null]) : this.both1 || (this.both1 = [null]); for (let s = 0; s < W.turtles.length; s++) W.turtles[s] = play.turtle(s); W.turn = this.solo ? K.solo.turn : K.comeTurn;
    W.mark = this.own < 2 ? play.turtle(this.own) : null;
    this.pod.drive(dt, W);
    if (run && this.own < 2 && W.mark && !this.tug && this.lock <= 0) for (const d of L) if (d.job === 'come') {
      // a dolphin's touch goes the same way as anybody's
      const m = Math.min(toBody(d.snout, W.mark.pos, W.mark.forward(_f), 0.8, 0.9), this.kelp.near(d.snout) + 0.4), rolling = t - this.hands[this.own].roll < K.safe;
      if (m < K.bite || (rolling && d.pos.distanceTo(W.mark.pos) < K.meet)) { this.claim({ q: this.seq, s: 2 + d.i, t, dash: true }); break; }
    }
    if (!run) return;
    const h = this.hold;
    if (this.n.half < 0 && Math.max(h[0], h[1]) >= K.goal / 2) this.n.half = h[0] > h[1] ? 0 : 1;
    if (this.solo) { if (h[0] >= K.goal || t > K.solo.most) this.stopAt(null, t); return; }
    const o = this.own, on = t >= K.time && t < K.time + K.more && o < 2 && h[o] < h[1 - o] + 0.1; // (whoever is behind and has it: as long as nobody takes it from her, it is not over)
    if (h[0] >= K.goal || h[1] >= K.goal || (t >= K.time && !on)) this.stopAt(Math.abs(h[0] - h[1]) < 0.05 ? -1 : h[0] > h[1] ? 0 : 1, t);
  }
  stopAt(win, t) {
    if (this.own < 2 && this.held > 0.25) this.n.holds.push(Math.round(this.held * 100) / 100);
    const r = (v) => Math.round(v * 10) / 10, n = this.n;
    this.play.finish({ win, hold: [r(this.hold[0]), r(this.hold[1])], miss: n.miss, takes: n.takes, robbed: n.robbed, rolls: n.rolls, dodged: n.dodged || 0, t: Math.round(t * 100) / 100, part: this.partial });
  }
  // how far the nearest turtle is from the line between two points, its ends included
  clear(a, b) { let l = 1e9; _a.copy(b).sub(a); const n = Math.max(1e-3, _a.lengthSq()); for (let s = 0; s < (this.solo ? 1 : 2); s++) { const T = this.play.turtle(s); if (T) l = Math.min(l, _b.copy(T.pos).sub(a).addScaledVector(_a, -clamp(_b.dot(_a) / n, 0, 1)).length()); } return l; }
  nearest(d) { let b = 1e9; for (let s = 0; s < (this.solo ? 1 : 2); s++) { const T = this.play.turtle(s); if (T) b = Math.min(b, T.pos.distanceTo(d.pos)); } return b; }
  pace(d) { return this.solo ? lerp(K.solo.pace[0], K.solo.pace[1], this.hold[0] / K.goal) : K.come + K.comeMore * d.tries; }

  // where it is wanted: between the two of them, a little nearer to whoever is behind. Alone: a few strokes before her nose
  between(v) {
    const A = this.play.turtle(0), B = this.solo ? null : this.play.turtle(1);
    if (!A) return v.copy(this.at);
    if (B) v.copy(A.pos).lerp(B.pos, 0.5 + K.help * clamp((this.hold[0] - this.hold[1]) / 8, -1, 1)); else { A.forward(_f).setY(0).normalize(); v.copy(A.pos).addScaledVector(_f, K.ahead); }
    const x = v.x - K.x, z = v.z - K.z, r = Math.hypot(x, z); if (r > K.mid) { v.x = K.x + x * K.mid / r; v.z = K.z + z * K.mid / r; }
    v.y = clamp(v.y, groundHeight(v.x, v.z) + 3.2, -3.4);
    return v;
  }
  // they have it: a toss, a catch, a moment of showing off, another toss. Then one of them brings it
  showOff(dt, t, run) {
    const L = this.pod.list, d = L[this.own - 2];
    if (run) this.podT += dt;
    // (the first catch after they have taken it back is a careful one. After that they begin to enjoy themselves)
    this.passT += dt; this.lazy = !this.guarded && this.passT > 0.1 && this.passT < K.careless && this.podT > K.careful;
    if (this.mode === 'bring') {
      this.between(this.drop);
      if (d.pos.distanceTo(this.drop) < 4 || d.jobT > K.carry) this.change(LOOSE, 'drop');
      return;
    }
    if (run && this.podT > this.podFor) {
      this.between(this.drop); this.mode = 'bring'; this.pod.give(d, 'bring');
      return;
    }
    // (with a turtle right behind it, it does not wait)
    if (this.hurry || this.passT > (this.lazy ? 9 : this.nearest(d) < K.shy ? 0.35 : K.careless + 0.35 + 0.4 * d.i)) {
      // along the line that is freest of turtles (when they are careful. Showing off, they throw it anywhere)
      let to = -1, best = -1;
      for (const q of L) if (q !== d && q.job === 'show') { const f = this.clear(d.snout, q.snout) + this.rnd() * 3; if (f > best) { best = f; to = q.i; } }
      if (to < 0) return;
      this.toss = { to, t: 0, dur: clamp(d.snout.distanceTo(L[to].snout) / K.toss, 0.4, 1.25), from: this.at.clone() };
      this.hurry = false; this.change(AIR, 'toss');
    }
  }
  fly(dt) {
    const T = this.toss, to = this.pod.list[T.to].snout, k = clamp((T.t += dt) / T.dur, 0, 1), e = k * (1.25 - 0.25 * k);
    this.free.lerpVectors(T.from, to, Math.min(1, e)); this.free.y += Math.sin(k * Math.PI) * 1.6;
    if (k >= 1) { const d = this.pod.list[T.to]; this.toss = null; this.change(2 + d.i, 'catch'); this.passT = 0; this.pod.trickOn(d, this.rnd() < 0.55); }
  }
  // loose: it turns over in the water, and drifts toward them (the nearer one draws it more), quicker and quicker
  sink(dt) {
    this.freeV.multiplyScalar(Math.exp(-1.4 * dt)); this.freeV.y -= 0.3 * dt; this.free.addScaledVector(this.freeV, dt);
    let n = 0; _a.set(0, 0, 0);
    for (let s = 0; s < (this.solo ? 1 : 2); s++) { const T = this.play.turtle(s); if (!T) continue; const w = 1 / (T.mouth.distanceToSquared(this.free) + 3); _a.addScaledVector(T.mouth, w); n += w; }
    if (n > 0) { _a.multiplyScalar(1 / n).sub(this.free); const l = _a.length(); if (l > 0.3) this.free.addScaledVector(_a, Math.min(l, 1) * Math.min(K.drift[2], K.drift[0] + K.drift[1] * this.podT) * dt / l); }
    const lo = groundHeight(this.free.x, this.free.z) + 1.6; if (this.free.y < lo) this.free.y = damp(this.free.y, lo, 3, dt);
    if (this.free.y > -3) this.free.y = damp(this.free.y, -3, 3, dt);
    // (nobody wants it? They do)
    if ((this.podT += dt) > 12) { let b = this.pod.list[0]; for (const d of this.pod.list) if (d.pos.distanceTo(this.free) < b.pos.distanceTo(this.free)) b = d; if (b.job !== 'leap') { this.change(2 + b.i, 'pod'); } }
  }
  // a turtle has it. Two of them: after a while one dolphin has had enough. Alone: they come in turns
  referee(dt) {
    const L = this.pod.list, busy = L.find((d) => d.job === 'call' || d.job === 'come' || (!this.solo && d.job === 'past'));
    if (busy) {
      const w = this.solo ? lerp(K.solo.warn[0], K.solo.warn[1], this.hold[0] / K.goal) : K.warn;
      if (busy.job === 'call' && busy.jobT > w) this.pod.give(busy, 'come');
      if (busy.job === 'come' && busy.jobT > 4.5) this.pod.give(busy, this.solo ? 'watch' : 'come');
      return;
    }
    if (this.late20(this.t)) return; // (the last seconds are between the two of them)
    if (this.solo) { if ((this.gapT -= dt) > 0) return; this.gapT = lerp(K.solo.gap[0], K.solo.gap[1], this.hold[0] / K.goal); } else if (this.held < K.patience - clamp((this.hold[this.own] - this.hold[1 - this.own]) * K.pickOn, 0, K.pickMost)) return; // (they pick on whoever is ahead)
    // the next in turn (alone), or whoever is at a good distance
    const T = this.play.turtle(this.own); if (!T) return;
    let d = null;
    if (this.solo) { for (let k = 1; k <= 3 && !d; k++) { const q = L[(this.turnOf + k) % 3]; if (q.job === 'watch') { d = q; this.turnOf = q.i; } } } else {
      let best = 1e9; for (const q of L) if (q.job === 'watch') { const f = Math.abs(q.pos.distanceTo(T.pos) - 15); if (f < best) { best = f; d = q; } }
    }
    if (d) this.pod.give(d, 'call');
  }

  // ---------------------------------------------------------------- the stream
  pack() {
    const r = Math.round, o = [this.seq, this.own, r(this.hold[0] * 100), r(this.hold[1] * 100), r(this.held * 100), r(this.t * 1000), this.ripe ? 1 : 0, r(this.free.x * 50), r(this.free.y * 50), r(this.free.z * 50)];
    this.pod.pack(o);
    return o;
  }
  apply(d) {
    if (!this.live || this.end) return;
    if (d[0] > this.seq) this.turn({ q: d[0], own: d[1], how: 'word', from: this.own }); // (it missed the telling)
    for (let i = 0; i < 2; i++) { const v = d[2 + i] / 100; this.hold[i] = Math.abs(v - this.hold[i]) > 0.6 ? v : this.hold[i] + (v - this.hold[i]) * 0.15; }
    this.held = d[4] / 100; this.ripe = !!d[6];
    this.pod.take({ t: d[5] / 1000, k: d.slice(7, 10), d: d.slice(10) });
  }
  on(k, d, from) {
    if (!this.live || !d) return;
    const H = this.hands[from];
    if (k === 'touch') { if (this.play.lead) this.claim(d); } else if (k === 'own') this.turn(d); else if (k === 'slip') this.slip(d); else if (k === 'tug') this.pull(d.s); else if (k === 'tease') { if (this.play.lead) this.tease(); } else if (k === 'haha') this.laugh(0.9);
    else if (k === 'roll' && H) { H.roll = d.t; H.shown = this.t; H.side = d.side; H.way = d.way; H.rest = K.rollRest; this.n.rolls[from]++; const T = this.play.turtle(from); if (T) this.rolled(from, T); } else if (k === 'dash' && H) { H.dash = d.t; this.dashed(from); }
  }

  // ---------------------------------------------------------------- what is seen and heard of it
  loud(p) { return clamp(1.15 - p.distanceTo(this.play.game.camera.position) / 60, 0.15, 1); }
  rolled(s, T) {
    const A = this.play.game.audio, v = this.loud(T.pos);
    this.play.game.particles.bubbles.burst(T.pos, 18, 2.4, 1.1, 0.13);
    if (A.ready) { const t = A.now; A.noiseHit(t, 0.3, 'bandpass', 500, 2400, 0.45 * v, 1.3); A.tone(t, 'triangle', 330, 780, 0.2, 0.1 * v); A.tone(t + 0.16, 'triangle', 780, 420, 0.2, 0.08 * v); }
  }
  dashed(s) {
    if (s === this.play.me) return;
    const T = this.play.turtle(s), A = this.play.game.audio; if (!T) return;
    this.play.game.particles.bubbles.burst(_a.copy(T.pos).addScaledVector(T.forward(_f), -1), 18, 2.4, 1.1, 0.14);
    if (A.ready) A.noiseHit(A.now, 0.55, 'bandpass', 260, 2600, 0.7 * this.loud(T.pos), 1.1);
  }
  // beak and kelp: it is stretched between the two of them
  pull(s) {
    if (this.tugBy === s) return;
    this.tugBy = s; this.tugT = K.tug + 0.25;
    const A = this.play.game.audio;
    if (A.ready) A.tone(A.now, 'triangle', 240, 520, 0.16, 0.12);
    this.play.game.particles.bubbles.burst(this.at, 6, 1.6, 0.8, 0.1);
  }
  snatch(v) { const A = this.play.game.audio; if (!A.ready) return; const t = A.now; A.noiseHit(t, 0.14, 'bandpass', 900, 4200, 0.4 * v, 1.6); A.tone(t + 0.02, 'sine', 380, 1500, 0.12, 0.3 * v); [76, 83].forEach((n, i) => A.pluck(t + 0.1 + i * 0.07, 440 * 2 ** ((n - 69) / 12), 0.14 * v)); }
  robbed() { const A = this.play.game.audio; if (!A.ready) return; const t = A.now; [[392, 330], [330, 262], [262, 150]].forEach(([a, b], i) => A.tone(t + 0.12 + i * 0.15, 'triangle', a, b, i === 2 ? 0.45 : 0.16, 0.2)); }
  // the sound of missing: a slide whistle down and up, then something wobbling to a stop
  whee(v) {
    const A = this.play.game.audio; if (!A.ready) return;
    const t = A.now;
    A.tone(t, 'sine', 1500, 420, 0.5, 0.17 * v); A.tone(t + 0.5, 'sine', 420, 980, 0.3, 0.14 * v);
    for (let i = 0; i < 7; i++) A.tone(t + 0.82 + i * 0.1, 'triangle', 330 - i * 22, 240 - i * 18, 0.1, (0.17 - i * 0.018) * v);
    for (let i = 0; i < 6; i++) A.bubble(t + 0.1 + i * 0.13, 0.1 * v);
  }
  laugh(v) { const A = this.play.game.audio; if (!A.ready) return; const t = A.now; for (let i = 0; i < 6; i++) A.tone(t + i * 0.085, 'sine', 2300 - i * 130, 3100 - i * 160, 0.06, 0.06 * v); }

  // both windows: a dolphin that has made up its mind is heard clicking, faster and faster, and draws a line of bubbles to her
  watchPod(dt, t) {
    const G = this.play.game, A = G.audio, T = this.own < 2 ? this.play.turtle(this.own) : null;
    for (const d of this.pod.list) {
      if (d.job !== this.jobs[d.i]) {
        const was = this.jobs[d.i]; this.jobs[d.i] = d.job; d.line = 0;
        if (d.job === 'call') {
          if (A.ready) { let q = A.now, gap = 0.15; for (let i = 0; i < 32; i++) { A.noiseHit(q, 0.012, 'highpass', 3200 + i * 130, 3000 + i * 120, 0.32); A.tone(q, 'sine', 900 + i * 70, 900 + i * 60, 0.02, 0.09); q += gap; gap = Math.max(0.026, gap * 0.89); } }
          if (!this.solo) this.play.say(this.own === this.play.me ? 'The pod wants it back' : 'The pod is after it', this.own === this.play.me ? 'bad' : '', 1300);
        } else if (d.job === 'past' && was === 'come' && this.solo === false) this.laugh(0.6);
      }
      if (T && d.job === 'call') {
        // the line runs out from its beak to her, a little ahead of it
        d.line = Math.min(1, (d.line || 0) + dt * 1.1);
        for (let i = 0; i < 2; i++) { const k = Math.random() * d.line; _a.lerpVectors(d.snout, T.pos, k); G.particles.bubbles.spawn(_a.x + (Math.random() - 0.5) * 0.3, _a.y, _a.z + (Math.random() - 0.5) * 0.3, 0, -0.5, 0, 0.8, 0.15); }
      } else if (d.job === 'come') for (let i = 0; i < 2; i++) { _a.copy(d.pos).addScaledVector(d.fwd, -Math.random() * 3); G.particles.bubbles.spawn(_a.x, _a.y + 0.4, _a.z, (Math.random() - 0.5) * 0.6, 0, (Math.random() - 0.5) * 0.6, 1.3, 0.17); }
    }
  }

  // after the turtles have moved (the dolphins ask, on their way to be drawn): rolls, tumbles, the strand
  late() {
    if (!this.live) return;
    const { play } = this, G = play.game, dt = this.dt, t = this.t ?? 0;
    for (let s = 0; s < 2; s++) {
      const T = play.turtle(s), H = this.hands[s]; if (!T || !T.model) continue;
      const b = T.model.body.rotation, r = t - (s === play.me || this.sim ? H.roll : H.shown ?? -9), k = r / 0.55;
      if (k >= 0 && k < 1) b.z += -H.side * smoothstep(0, 1, 0.12 + 0.88 * k) * TAU;
      if (H.tumble > 0) {
        // twice over, and once round, slower and slower, all four flippers out
        const q = clamp(H.tumbleT / K.tumble, 0, 1), e = 1 - (1 - q) ** 2.2;
        b.x += e * 2 * TAU; b.z += H.way * e * TAU; T.amp = 1;
        if (s === play.me) G.rig.roll = 0.42 * H.way * Math.sin(H.tumbleT * 6.2) * Math.exp(-H.tumbleT * 1.5);
      }
    }
    // (whoever swims right into the lens is left out until she is past: a shell from edge to edge shows nobody anything)
    if (!this.end) for (let s = 0; s < 2; s++) { const T = s === play.me ? null : play.turtle(s), H = this.hands[s]; if (!T || !T.model) continue; H.hid = G.camera.position.distanceTo(T.pos) < (H.hid ? 4.1 : 3.4); if (H.hid) T.model.group.visible = false; }
    // where its near end is
    this.fromT += dt;
    const o = this.body(this.own);
    if (this.own < 2) { if (o) _a.copy(o.mouth); else _a.copy(this.at); } else if (this.own < 5) _a.copy(o.snout); else _a.copy(this.free);
    if (this.fromT < 0.24 && this.own !== AIR) { const k = smoothstep(0, 1, this.fromT / 0.24); _b.lerpVectors(this.from, _a, k); _b.y += Math.sin(k * Math.PI) * 0.7; this.at.copy(_b); } else this.at.copy(_a);
    const S = this.kelp; S.head.copy(this.at);
    // (over whose back it streams)
    if (o && this.fromT > 0.24) {
      const B = this.shell;
      B.pos = o.pos;
      if (this.own < 2) { o.forward(B.fwd); B.rad.set(0.5, 0.3, 0.62).multiplyScalar(o.size); } else { B.fwd.copy(o.fwd); B.rad.set(0.85, 0.95, 2.7).multiplyScalar(o.size); }
      _u.set(0, 1, 0); B.up.copy(_u).addScaledVector(B.fwd, -B.fwd.y).normalize();
      S.body = B;
    } else S.body = null;
    const T2 = this.tugBy >= 0 && this.tugBy !== this.own ? this.body(this.tugBy) : null;
    S.tail = T2 ? T2.mouth || T2.snout : null;
    if (S.tail && S.tail.distanceTo(this.at) > 4.5) S.tail = null;
    const C = this.end && this.end.up ? this.crownAt() : null;
    if (C) { S.body = S.tail = null; S.glow = -0.3; if (!this.end.worn || this.end.worn.distanceTo(C.pos) > 1) { S.reset(C.pos, C.up); S.crownK = 0.9; } (this.end.worn ||= new THREE.Vector3()).copy(C.pos); }
    S.update(dt, C);
    this.pod.draw();
  }

  screen(dt, t, run) {
    const { play } = this, G = play.game, me = play.me, mine = this.own === me && run, P = play.P, H = this.hands[me];
    // seconds. (the pod's own turn shows as nobody's)
    const s = (i) => ({ v: this.hold[i].toFixed(1), k: this.hold[i] / K.goal, hot: this.own === i });
    const left = Math.max(0, Math.ceil(K.time - Math.max(0, t)));
    play.score(s(0), this.solo ? null : s(1), this.solo ? `${Math.max(0, t).toFixed(0)} s` : `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`);
    // whoever has it, wherever they are
    const name = this.own < 2 ? (this.own === me ? 'You' : play.name(this.own)) : this.own < 5 ? 'The pod' : this.own === LOOSE ? 'Golden kelp' : '';
    _a.copy(this.at); _a.y += this.own === me ? 1.1 : 0.9;
    play.pin(0, _a, name, this.own < 2 ? play.tint(this.own) : '#fff'); // (white: gold was as good as the yellow of one of them)
    if (run && this.own !== 1 - me) play.whereIs(1); // (she has it: that mark is hers already)
    // the kelp is bright while its holder can still roll, and dull while she cannot: both of them can read it
    let ready = 1;
    if (this.own < 2) { const h = this.hands[this.own]; ready = h.rest > 0 ? 0.1 + 0.25 * (1 - h.rest / K.rollRest) : 1; }
    this.kelp.glow = damp(this.kelp.glow, ready, ready > 0.9 ? 7 : 12, dt);
    if (mine && ready === 1 && !this.wasReady) { const A = G.audio; if (A.ready) A.pluck(A.now, 1318.5, 0.08); G.particles.glow.burst(this.at, 6, 1.4, 0.6, 0.12, _g); }
    this.wasReady = ready === 1;
    if (this.own < 5 && Math.random() < dt * (3 + 5 * ready)) { this.kelp.node(8 + Math.floor(Math.random() * 12), _b); G.particles.glow.spawn(_b.x, _b.y, _b.z, 0, 0.15, 0, 1.1, 0.09, _g); }
    document.body.classList.toggle('keepaway-mine', mine);
    // the key lights up only when a dash from here would reach it, and a circle closes round the kelp
    this.litT = run && !mine && P.dashCD <= 0 && this.can(me) ? 0.2 : run && !mine && P.dashCD <= 0 ? this.litT - dt : 0;
    const lit = this.litT > 0;
    if (lit !== this.lit) { this.lit = lit; document.body.classList.toggle('keepaway-lit', lit); if (lit && G.audio.ready) G.audio.pluck(G.audio.now, 987.8, 0.07); }
    this.kelp.aim = damp(this.kelp.aim, lit ? 1 : 0, lit ? 18 : 10, dt); this.kelp.seek = damp(this.kelp.seek, run && this.own > 1 ? 1 : 0, 4, dt);
    play.keyHint(!run || H.tumble > 0 ? '' : mine ? (H.rest > 0 ? '' : '<b>E</b> Roll away') : lit ? '<b>E</b> Dash' : '');
    // the lens stands farther back behind the one who has it: she has to see who is after her
    this.lensK = damp(this.lensK, mine ? K.lens : K.lensHunt, 1.6, dt); G.rig.distScale = this.lensK;
    this.danger(mine ? this.threat(me) : null, P, dt, run && !mine && this.own !== AIR);
    this.lastWords(t, run, mine);
    // the last seconds: a heart, faster and faster, and a word for the other one
    if (run && this.own < 2) {
      const k = this.hold[this.own] - (K.goal - K.near);
      if (k > 0) {
        if ((this.beat -= dt) <= 0) { this.beat = lerp(0.92, 0.42, k / K.near); G.audio.heartbeat(); if (mine) G.rig.shake(0.05); }
        if (!this.warned[this.own]) { this.warned[this.own] = true; const two = this.late20(t); if (mine) play.say(two ? 'Almost there' : 'Five more seconds', 'good', 1500); else play.say(two ? `${play.name(this.own)} is almost there` : `${play.name(this.own)} needs five more seconds`, 'bad', 1700); }
      } else this.beat = 0;
    }
  }
  // the last twenty seconds: a big number, and every second counts double
  lastWords(t, run, mine) {
    const on = run && this.late20(t), left = Math.ceil(K.time - t), n = !on ? null : left > 0 ? String(left) : mine ? 'Hold on' : 'Last chance', E = this.lastEl;
    if (on && !this.lateSaid) { this.lateSaid = true; const A = this.play.game.audio; this.play.say('Every second counts double', 'good', 2200); if (A.ready) [659.3, 880, 1318.5].forEach((f, i) => A.pluck(A.now + i * 0.09, f, 0.16)); }
    if (n === this.lastN) return;
    this.lastN = n; document.body.classList.toggle('keepaway-late', on);
    if (n === null) { E.className = 'keepaway-last'; return; }
    E.firstChild.textContent = n; E.lastChild.textContent = left > 0 ? 'counts double' : mine ? 'until you are ahead' : 'take it';
    E.className = `keepaway-last on${left <= 5 && left > 0 ? ' hot' : ''}${left <= 0 ? ' words' : ''}`;
    if (left <= 5) { void E.offsetWidth; E.classList.add('tick'); if (left > 0) this.play.tick(left); }
  }
  // a stroke of light on the side the danger comes from, nearer and brighter. For whoever wants the kelp: where it is, while it is out of the picture
  danger(Q, P, dt, seek = false) {
    const E = this.near; let k = 0;
    if (seek) {
      const yaw = this.play.game.rig.look, c = this.play.game.camera.position, ang = wrapAngle(Math.atan2(yaw.x - c.x, yaw.z - c.z) - Math.atan2(this.at.x - P.pos.x, this.at.z - P.pos.z));
      k = smoothstep(0.62, 0.95, Math.abs(ang));
      const col = this.own < 2 ? this.play.tint(this.own) : GOLD; if (col !== this.nearC) { this.nearC = col; E.style.setProperty('--c', col); }
      if (k > 0) E.style.transform = `rotate(${ang.toFixed(3)}rad) scale(0.86)`;
    } else if (Q) {
      const d = Q.pos.distanceTo(P.pos), h = this.solo ? null : this.hands[1 - this.play.me], dash = Q.snout ? Q.job === 'come' : this.t - h.dash < 0.8;
      k = smoothstep(17, 5, d) * (dash ? 1 : 0.45);
      const yaw = this.play.game.rig.look, c = this.play.game.camera.position, ang = Math.atan2(yaw.x - c.x, yaw.z - c.z) - Math.atan2(Q.pos.x - P.pos.x, Q.pos.z - P.pos.z);
      const col = Q.snout ? '#e9fbff' : dash ? '#ff9d86' : this.play.tint(1 - this.play.me);
      if (col !== this.nearC) { this.nearC = col; E.style.setProperty('--c', col); }
      E.style.transform = `rotate(${wrapAngle(ang).toFixed(3)}rad) scale(${lerp(1.12, 0.74, smoothstep(14, 3, d)).toFixed(3)})`;
    }
    this.nearK = damp(this.nearK || 0, k, k > (this.nearK || 0) ? 16 : 6, dt);
    E.style.opacity = this.nearK < 0.02 ? 0 : this.nearK.toFixed(2);
  }

  // ---------------------------------------------------------------- the end
  over(res) {
    const { play } = this, w = res.win === 0 || res.win === 1 ? res.win : this.solo ? 0 : this.own < 2 ? this.own : 0;
    this.end = { t: 0, up: false, w, snapped: false, draw: res.win === -1 };
    this.tug = null; this.tugBy = -1; this.near.style.opacity = 0; this.nearK = 0;
    document.body.classList.remove('keepaway-mine', 'keepaway-lit', 'keepaway-late'); this.lastEl.classList.remove('on'); this.lastN = null; this.kelp.aim = this.kelp.seek = 0; this.lit = false;
    play.pin(0, null);
    for (const s of this.local) { const P = play.turtle(s); P.control = false; P.auto = this.none; P.mod = 1; }
    for (const h of this.hands) { h.tumble = 0; h.roll = h.shown = -9; } // (also the other window's turtle: she must not hang there mid-tumble)
    play.say(res.win === -1 ? 'Dead even' : this.solo ? (res.hold[0] >= K.goal ? 'It is yours' : 'They got bored') : w === play.me ? 'It is yours' : `${play.name(w)} keeps it`, w === play.me ? 'good' : 'bad', 1500);
  }
  finale(dt) {
    const { play } = this, G = play.game, E = this.end, R = this.over3, T = E.t += dt;
    const CUT = 0.65, SNAP = 1.6; // (seconds: to the cut up to the surface, and from there to the print)
    if (!E.up) {
      if (play.lead) this.pod.drive(dt, { t: this.t, turtles: [], has: -1, mark: null, near: () => 99, pace: () => 9, turn: 1.5, drop: this.drop, quiet: true }); else this.pod.follow(dt, this.t, this.free);
      G.rig.distScale = this.lensK = damp(this.lensK, 0.8, 2.5, dt);
      if (T < CUT) return;
      E.up = true; E.t0 = T; document.body.classList.add('keepaway-over');
      // up to the light: the winner in the middle with the kelp for a crown, the other one beside, the pod round them both
      this.own = E.w; this.from.copy(this.at); this.fromT = 9;
      R.x = K.x; R.z = K.z; E.cam = 2.5; // (which side the lens is on)
      R.a = E.cam + Math.PI - (this.solo ? 0 : 0.19); R.top = SNAP; // (behind the middle of the picture)
      for (const d of this.pod.list) { d.stage = ''; d.job = 'ring'; d.up = false; }
      this.ring.show(0);
    }
    const e = R.t = T - E.t0, t = G.time;
    for (const s of this.local) {
      const P = play.turtle(s), win = s === E.w, a = E.cam + 2.0, x = R.x + (win ? 0 : Math.sin(a) * 2.35), z = R.z + (win ? 0 : Math.cos(a) * 2.35), sy = surfaceHeight(x, z, t);
      P.mode = 'swim'; P.pos.set(x, sy + P.size * (win ? 0.03 : 0.015), z); P.vel.set(0, 0, 0);
      P.yaw = P.aimYaw = win ? E.cam + 0.32 + 0.05 * Math.sin(t * 0.7) : E.cam - 0.6; // (the other one looks on)
      P.pitch = win ? 0.2 + 0.03 * Math.sin(t * 1.3) : 0.17; P.aimPitch = win ? 0.35 : 0.3; P.roll = 0.04 * Math.sin(t * 1.1 + s);
      P.canBreach = false;
    }
    for (const d of this.pod.list) { this.pod.ring(d, dt, { end: R }); this.pod.pose(d, dt); }
    const C = this.cam, sy = surfaceHeight(R.x, R.z, t) * 0.35, cr = 3.95 - 0.3 * smoothstep(0, SNAP, e);
    C.pos.set(R.x + Math.sin(E.cam) * cr, sy + 1.0, R.z + Math.cos(E.cam) * cr); C.look.set(R.x, sy + 0.85, R.z);
    // (two of them: the middle of the picture is between them, and no flipper under water comes near its edge, where the water smears it)
    if (!this.solo) { C.look.x += Math.cos(E.cam) * 0.5; C.look.z -= Math.sin(E.cam) * 0.5; }
    if (G.rig.override !== C) { G.rig.override = C; G.rig.blend = 1; G.rig.pos.copy(C.pos); G.rig.look.copy(C.look); G.rig.fov = C.fov; G.rig.roll = 0; }
    G.rig.blend = 1;
    if (!E.snapped && e >= SNAP) { E.snapped = true; const r = play.res || {}; play.snap(this.solo ? 'The golden kelp, kept from the pod' : r.win === -1 ? 'Dead even over the golden kelp' : `${play.name(E.w)} kept the golden kelp`); if (G.audio.ready) this.laugh(1); }
  }
  crownAt() {
    const T = this.play.turtle(this.end.w), C = this.crown; if (!T) return null;
    T.forward(C.fwd); C.up.set(0, 1, 0).addScaledVector(C.fwd, -C.fwd.y).normalize();
    C.pos.copy(T.headPos).addScaledVector(C.up, T.size * 0.1).addScaledVector(C.fwd, -T.size * 0.01); C.r = T.size * 0.085;
    return C;
  }

  card(res) {
    const { play } = this, n = (v) => (v == null ? '0' : String(v));
    if (res.win == null) {
      const done = res.hold[0] >= K.goal;
      if (res.part) return { title: done ? 'You kept it' : 'They got it back', sub: 'Finished for the both of you', cells: [[res.hold[0].toFixed(1), 'seconds held'], [n(res.robbed[0]), 'times robbed'], [n(res.rolls[0]), 'rolls']] };
      const b = done ? play.record('keepaway', Math.round(res.t * 10) / 10, true) : { best: play.best.keepaway };
      return { title: done ? 'You kept it' : 'They never let you', sub: !done ? 'Twenty seconds in all is what it takes' : b.fresh ? (b.was ? `Your best yet. It was ${b.was.toFixed(1)}` : 'A time to beat') : `Your best is ${b.best.toFixed(1)}`, cells: [[res.t.toFixed(1), 'seconds it took'], [n(res.robbed[0]), 'times they took it back'], [n(res.dodged), 'dolphins rolled past']] };
    }
    const m = res.miss, a = play.name(0), b = play.name(1), top = m[0] === m[1] ? -1 : m[0] > m[1] ? 0 : 1;
    const times = (k) => (k === 1 ? 'once' : k === 2 ? 'twice' : `${k} times`);
    const fun = top >= 0 ? `${play.name(top)} sailed right past ${times(m[top])}` : m[0] ? `Each of you sailed right past ${times(m[0])}` : 'Not one dash was dodged';
    const award = (i) => (m[i] > 2 ? 'Head over heels' : res.takes[i] > res.takes[1 - i] ? 'Stickiest beak' : res.robbed[1 - i] > res.robbed[i] ? 'Slipperiest shell' : 'Best sport');
    return { title: res.win === -1 ? 'Dead even' : `${play.name(res.win)} keeps it`, sub: fun, cells: [[res.hold[0].toFixed(1), a, 0], [res.hold[1].toFixed(1), b, 1], [n(res.takes[0] + res.takes[1]), 'times it was taken']], award: [award(0), award(1)] };
  }

  // ---------------------------------------------------------------- a crude player, for the tests: it steers, dashes and rolls the way a person does, a little late and not quite straight
  bot() {
    const R = Math.random;
    return { react: 0.2 + 0.16 * R(), aim: 0.08 + 0.2 * R(), dashAt: 4.6 + 4 * R(), nerve: 0.62 + 0.33 * R(), err: 0.1 + 0.14 * R(), sly: R(), ph: R() * 9, seen: -9, press: 1e9, think: 0, turn: R() < 0.5 ? 1 : -1 };
  }
  robot(dt) { if (this.live && this.play.phase === 'run') for (const s of this.local) this.play1(s, dt); }
  play1(s, dt) {
    const P = this.play.turtle(s), I = this.inp(s), B = this.bots[s], t = this.t, H = this.hands[s];
    if (!P) return;
    for (const k of ['KeyW', 'KeyA', 'KeyD', 'Space', 'KeyC']) I.keys.delete(k);
    I.keys.add('KeyW');
    let wx = 0, wy = 0, wz = 0;
    if (this.own === s) {
      const Q = this.solo ? null : this.play.turtle(1 - s), cx = P.pos.x - K.x, cz = P.pos.z - K.z, r = Math.hypot(cx, cz);
      P.forward(_f); wx = _f.x * 0.9; wz = _f.z * 0.9;
      const flee = (q, w) => { _a.copy(P.pos).sub(q.pos); const d = Math.max(1.5, _a.length()); _a.multiplyScalar(w / d); const g = Math.min(1.6, 9 / d); wx += _a.x * g; wz += _a.z * g; wy += _a.y * 0.5 * g; };
      if (Q) flee(Q, 1);
      for (const d of this.pod.list) if (d.job === 'come' || d.job === 'call') flee(d, 0.9);
      // the edge turns her along it, whichever way she is going already
      if (r > 19) { const k = (r - 19) / 9, side = Math.sign(_f.x * cz - _f.z * cx) || B.turn; wx += (-cx / r) * k * 1.3 + side * (cz / r) * k; wz += (-cz / r) * k * 1.3 - side * (cx / r) * k; }
      wy += clamp((-6.5 - P.pos.y) * 0.05, -0.3, 0.3) + 0.25 * Math.sin(t * 0.9 + B.ph);
      // she sees a dash, or a dolphin, and picks her moment
      const plan = (id, d, v) => { if (B.seen === id) return; B.seen = id; if (Math.random() < B.nerve) B.press = t + Math.max(B.react, (d - 1.6) / v - 0.28 + (Math.random() + Math.random() - 1) * 2 * B.err); };
      if (Q) { const h = this.hands[1 - s], d = Q.pos.distanceTo(P.pos); if (t - h.dash < 0.3 && d < 11) plan(h.dash, d, 9); else if (d < 3 && this.lock <= 0 && B.near !== this.seq) { B.near = this.seq; if (Math.random() < B.nerve * 0.6) B.press = t + B.react; } }
      for (const q of this.pod.list) if (q.job === 'come') { const d = q.pos.distanceTo(P.pos); if (d < 11 && q.jobT > 0.1) plan(q.i * 100 + q.tries + this.seq * 1000, d, 8); }
      if (t >= B.press) { B.press = 1e9; if (H.rest <= 0) I.pressed.add('KeyE'); }
    } else {
      B.press = 1e9;
      const Q = this.body(this.own), v = Q ? Q.vel : this.freeV;
      _a.copy(this.at); if (this.own < 2) _a.copy(Q.pos);
      const d = _a.distanceTo(P.pos), lead = Math.min(0.9, d / 15); _a.addScaledVector(v, lead).sub(P.pos);
      wx = _a.x; wy = _a.y; wz = _a.z;
      P.forward(_f); const facing = _f.dot(_b.copy(_a).normalize()), can = this.can(s);
      // (the key has lit up. The sly one waits until the roll is spent, or comes very close first)
      const spent = this.own < 2 && this.hands[this.own].rest > 0.5, at = this.own < 2 && !spent && B.sly > 0.6 ? 3.6 : B.dashAt;
      // (and far behind, a dash is how she closes in)
      if (P.dashCD <= 0 && ((can && d < at + 1) || (d > 13 && facing > 0.93))) { if ((B.think += dt) > B.react * 0.6) { B.think = 0; I.pressed.add('KeyE'); } } else B.think = 0;
    }
    const yaw = Math.atan2(wx, wz) + B.aim * Math.sin(t * 1.7 + B.ph), pit = clamp(Math.atan2(wy, Math.hypot(wx, wz)), -0.9, 0.9) + B.aim * 0.5 * Math.sin(t * 2.3 + B.ph);
    const e = clamp(wrapAngle(yaw - P.yaw), -1.1, 1.1);
    P.aimYaw = P.yaw + damp(wrapAngle(P.aimYaw - P.yaw), e, 9, dt); P.aimPitch = damp(P.aimPitch, pit, 7, dt);
  }
}
