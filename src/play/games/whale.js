// A little to the left. A very old whale at the edge of the deep has an itch he cannot reach.
//
//   the itch    it glows on his back. Whoever hits it first takes it, and the faster the better. He is hard to please: the first touch
//               only gets "A little to the left", and the glow slides across him, often to right in front of the one who came second
//   the lens    never inside him, and he is never between it and the turtle (whale-body.js)
//   the thanks  after the last one he takes the two of them on his blowhole, comes up, and blows
//   the cut     he blows at the edge of the deep, and they come out of the spray over the reef, with the island in front of them. Nobody
//               can see that far under water, and the white of the blow hides it
//   the flight  both go up on the same clock and hang there face to face. Coming down each is her own: steer for the ring of golden weed,
//               drop or spread flat, spin. Coming down on top of the other one counts double, so there is something to be said for being late
//   a touch     is judged on the screen of whoever touches, and settled by the lead, who waits a moment in case the other was there earlier.
//               A landing is judged on the screen of whoever lands, at once
//
// The whale is in ../whale-body.js, the blow, the ring and everything else that is drawn in ../whale-set.js, every number in ../tune.js.
import * as THREE from 'three';
import { groundHeight } from '../../world/terrain.js';
import { surfaceHeight } from '../../world/water.js';
import { clamp, damp, lerp, smoothstep, wrapAngle, TAU } from '../../core/util.js';
import { dayKey, dayRandom } from '../../today/day.js';
import { OldBody } from '../whale-body.js';
import { WhaleSet } from '../whale-set.js';
import { WHALE as W } from '../tune.js';

const HALF = Math.PI / 2, DEG = 180 / Math.PI, GOLD = '#ffd08a';
const CLEAN = 0, BELLY = 1, BACK = 2, TAIL = 3; // how somebody came down
const DIST = 0, KIND = 1, FLIPS = 2, TOP = 3, PTS = 4, X = 5, Z = 6; // a landing, as it is sent
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _n = new THREE.Vector3(), _v = new THREE.Vector3(), _w = new THREE.Vector3();
const r1 = (v) => Math.round(v * 10) / 10, r3 = (v) => Math.round(v * 1000) / 1000;
// how long somebody is up there who touches nothing (the drift that carries her past the ring is worked out from it)
const fallTime = (h, g, term) => { let y = h, v = 0, t = 0; while (y > 0 && t < 12) { v -= g * (1 - (v / term) ** 2) / 120; y += v / 120; t += 1 / 120; } return t; };
// what a landing pays
export function worth(d, kind, flips, top) {
  if (kind === BELLY || kind === BACK) return W.belly * (top ? 2 : 1);
  const base = d <= W.bull ? W.middle : d <= W.ringR ? lerp(W.middle - 4, W.edge, (d - W.bull) / (W.ringR - W.bull)) : Math.max(W.least, W.miss - (d - W.ringR) * W.fade);
  return Math.round((base + Math.min(flips, W.flips) * W.flip) * (top ? 2 : 1));
}

export class OldWhale {
  static meta = {
    id: 'whale', name: 'A little to the left', tab: 'Whale', short: 'Scratch an old whale\'s back',
    line: 'Find the itch and hit it. Then hold on',
    solo: 'Find the itch and hit it. Then hold on',
    keys: '<b>Shift</b> hit the itch',
    hold: 3.4,
  };
  static W = W; // (for the tests)

  constructor(play) {
    this.play = play; const G = this.game = play.game;
    this.body = OldBody.of(G); this.set = new WhaleSet(G);
    this.path = new Float32Array(3 * 1601); this.wpos = new THREE.Vector3(); this.spot = new THREE.Vector3(); this.snorm = new THREE.Vector3();
    this.ov = { pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 60, lambda: 1000, follow: 1000 }; this.dir = new THREE.Vector3(0, -0.2, 1);
    this.none = { forward: false, back: false, left: false, right: false, rise: false, dive: false, dash: false, sprint: false };
    this.fly = [0, 1].map((s) => (dt, P) => this.flight(dt, P, s));
    this.sim = null; // (tests only: a second turtle in this same window, { input, P })
    const st = document.createElement('style');
    st.textContent = `.whale-says { position: absolute; left: 50%; bottom: 21vh; transform: translateX(-50%); font-family: var(--display); font-size: clamp(30px, 3.7vw, 54px); line-height: 1.1; letter-spacing: 0.02em; white-space: nowrap; color: #f6ead0; opacity: 0; pointer-events: none; text-shadow: 0 2px 26px rgba(0,16,26,0.85), 0 0 60px rgba(0,16,26,0.6); }
      .whale-says.show { animation: whale-says var(--d, 2.4s) cubic-bezier(0.2, 0.7, 0.3, 1) forwards; } @keyframes whale-says { 0% { opacity: 0; letter-spacing: 0; transform: translateX(-50%) translateY(10px); } 14% { opacity: 1; transform: translateX(-50%); } 76% { opacity: 1; } 100% { opacity: 0; letter-spacing: 0.05em; transform: translateX(-50%) translateY(-4px); } }
      .whale-pts { position: absolute; left: 0; top: 0; font-family: var(--display); font-size: 40px; color: var(--c, #fff); opacity: 0; pointer-events: none; text-shadow: 0 2px 16px rgba(0,14,24,0.85); white-space: nowrap; } .whale-pts span { display: inline-block; transform: translate(-50%, -50%); }
      .whale-pts.show span { animation: whale-pts 1.5s cubic-bezier(0.2, 1.2, 0.4, 1) forwards; } .whale-pts.show { opacity: 1; } @keyframes whale-pts { 0% { opacity: 0; transform: translate(-50%, -20%) scale(0.5); } 16% { opacity: 1; transform: translate(-50%, -70%) scale(1.12); } 30% { transform: translate(-50%, -76%) scale(1); } 74% { opacity: 1; } 100% { opacity: 0; transform: translate(-50%, -150%) scale(1); } }
      .whale-veil { position: absolute; inset: 0; pointer-events: none; opacity: 0; visibility: hidden; background: radial-gradient(ellipse at 50% 60%, #ffffff 0%, #eef8fb 38%, #cfe6ee 72%, #a9cfdc 100%); }`;
    document.head.appendChild(st);
    const hud = document.getElementById('hud') || document.body, mk = (c, h = '') => { const d = document.createElement('div'); d.className = c; d.innerHTML = h; hud.append(d); return d; };
    this.veil = mk('whale-veil'); hud.prepend(this.veil); this.says = mk('whale-says'); this.pops = [mk('whale-pts', '<span></span>'), mk('whale-pts', '<span></span>')];
    this.hands = [this.hand(), this.hand()]; this.tot = [0, 0]; this.S = this.fresh();
  }
  hand() { return { peak: 0, out: true, again: 0, sent: -9, wrong: -99, side: 0, from: new THREE.Vector3(), yaw: 0, held: false, last: false, F: null }; }
  fresh() { return { i: 0, step: 0, z: W.first, a: 0, at: 0, last: null, claim: null, T0: 0, Tb: 0, up: false, land: [null, null], ended: false, groan: -99, gk: 0, ga: 0 }; }
  get solo() { return !this.play.pair; }
  get local() { return this.sim ? [0, 1] : [this.play.me]; }
  inp(s) { return this.sim && s !== this.play.me ? this.sim.input : this.game.input; }
  tell(k, d) { this.play.send(k, d); this.on(k, d, this.play.me); }

  // ---------------------------------------------------------------- a round
  setup() {
    const { play, body } = this, r = play.random(1);
    this.t = -9; this.live = true; this.hold(false); this.S = this.fresh(); this.S.at = 0; this.tot = [0, 0]; this.pt = { itch: [0, 0], took: [0, 0], small: [0, 0], speed: [0, 0] }; this.rnd = play.random(2); this.cutT = 0; this.endT = 0; this.veilK = 0; this.dealt = false; this.wasPair = play.pair; this.bots = [null, null]; this.snapped = false; this.after = 0; this.fluke = 0; this.off = null; this.toldHold = this.wind = false; this.log = [];
    // ---- his way along the edge: a long lazy S, worked out beforehand so that both windows have him in the same place
    let x = W.at[0], z = W.at[2], y = W.head; const ph = r() * TAU, sw = W.sway * (0.7 + 0.5 * r());
    for (let i = 0; i <= 1600; i++) { const t = i / 10; y = W.head + sw * (Math.sin(t * 0.13 + ph) - Math.sin(ph)); this.path.set([x, z, y], i * 3); x += Math.sin(y) * W.cruise * 0.1; z += Math.cos(y) * W.cruise * 0.1; }
    body.show(true); body.lidWant = 0.72; body.stroke = 0.8; body.arch = 0; body.pitch = body.roll = 0; body.jump(); this.swimHim(0, -9); body.update(1 / 60); body.lidK = 0.72;
    Object.assign(body.spot, { z: W.first, a: 0, zW: W.first, aW: 0, slide: 1, k: 0, want: 0 });
    this.set.strew(play.random(3), (k, out) => { const i = Math.round(k * 700) * 3; out.set(this.path[i], 0, this.path[i + 1]); });
    this.set.show('deep');
    // the other whale keeps to the far side of the Gulf while this one is being scratched
    const G = this.game, o = G.whale; if (o && o.pos) { o.pos.set(o.center.x, -34, o.center.z - o.radius * 0.8); o.yaw = -HALF; o.mode = 'loop'; o.passT = 200; }
    // ---- one at each eye, and he takes a look at them
    this.hands = [this.hand(), this.hand()]; const flip = r() < 0.5; this.hands.forEach((h, s) => { h.side = flip ? 1 - s : s; }); // (who gets which side of him is the round's luck)
    for (const s of this.local) {
      const P = play.turtle(s), h = this.hands[s], side = h.side ? -1 : 1;
      if (!P) continue;
      _a.set(side * (0.75 + W.beside), 0.05, 2.9).applyMatrix4(body.group.matrixWorld); _b.set(0, 0.05, 3.0).applyMatrix4(body.group.matrixWorld);
      P.placeAt(_a, Math.atan2(_b.x - _a.x, _b.z - _a.z), 'swim'); P.aimPitch = P.pitch = 0; P.control = false; P.auto = this.none; P.canBreach = false; P.dashCD = 0; P.airHook = null; P.chomp = 0; P.slowT = 0; h.out = true;
    }
    this.duo = play.pair; // (who is on which side of the blowhole, also when one of them goes on the way up)
    G.lookFree = true; G.rig.inside = body.keep;
  }
  start() { this.game.lookFree = false; for (const s of this.local) { const P = this.play.turtle(s); if (P) P.control = true; } }
  stop() {
    if (!this.live) return; this.live = false;
    const G = this.game, P = this.play.P;
    this.hold(false); this.body.show(false); this.set.show(null); G.rig.inside = null; G.rig.tight = false; G.lookFree = false; this.veil.style.visibility = 'hidden'; this.veil.style.opacity = 0; this.says.classList.remove('show'); for (const p of this.pops) p.classList.remove('show');
    P.canBreach = true; P.dashCD = 0; P.airHook = null; P.chomp = 0; P.spinT = 0; P.auto = { forward: false }; P.pitch = clamp(wrapAngle(P.pitch), -1.2, 1.2); P.roll = wrapAngle(P.roll); P.aimPitch = 0;
    if (P.mode === 'air') { P.mode = 'swim'; P.pos.y = Math.min(P.pos.y, -0.5); P.vel.set(0, 0, 0); }
  }
  // her partner left: the turtle in this window takes the first seat, and what has been earned stays earned
  alone(was) {
    if (was === 1) { for (const a of [this.tot, this.pt.itch, this.pt.took, this.pt.small, this.pt.speed, this.S.land, this.hands]) a.reverse(); if (this.off) this.off.reverse(); }
    this.hold(false); if (!this.S.T0) this.duo = false; this.tot[1] = 0; this.S.claim = null; this.S.land[1] = null; const h = this.hands[0]; if (h.F) this.play.P.airHook = this.fly[0]; h.sent = -9;
  }

  // ---------------------------------------------------------------- him
  wayAt(t, out) { const q = clamp(t, 0, 159.9) * 10, i = Math.floor(q), f = q - i, p = this.path; out.set(lerp(p[i * 3], p[i * 3 + 3], f), 0, lerp(p[i * 3 + 1], p[i * 3 + 4], f)); return lerp(p[i * 3 + 2], p[i * 3 + 5], f); }
  // where he is at a moment of the round: the same in both windows but for what a groan does to him
  swimHim(dt, t) {
    const { S, body } = this, p = this.wpos;
    // ---- a groan goes right through him: the side that was scratched comes up to meet it, the back hollows, the tail forgets to swim
    const g = t - S.groan, len = 1.1 + 1.5 * S.gk, env = g < 0 || g > len + 1.2 ? 0 : smoothstep(0, 0.22, g) * smoothstep(len + 1.2, len * 0.55, g) * (0.4 + 0.6 * S.gk); this.env = env;
    if (S.up) {
      // ---- at the surface, awash, blown out
      const k = t - S.Tb, sink = smoothstep(W.climb + W.still + 7, W.climb + W.still + 15, k); p.set(W.blow[0] - W.holeZ * W.size, -2.95 - 0.55 * smoothstep(0, 1.5, k) + 0.25 * Math.sin(k * 0.8) - sink * 9, W.blow[1]);
      body.place(p, HALF, -0.05 * sink + 0.012 * Math.sin(k * 0.7), 0.03 * Math.sin(k * 0.55)); body.stroke = 0.35; body.speed = 1.2; body.arch = 0.06; body.lidWant = k < 3 ? 0.75 : 0.35; return;
    }
    const T = Math.max(0, t), at = T < 2 ? T * T / 4 : T - 1, yaw = this.wayAt(at, p); p.y = W.at[1] + 0.5 * Math.sin(T * 0.4); let pitch = 0, roll = Math.sin(T * 0.31) * 0.05;
    if (S.T0 && t > S.T0) { // ---- up he comes, with the two of them on him
      const k = clamp((t - S.T0) / W.hold, 0, 1), e = k * k * (3 - 2 * k), full = smoothstep(0.72, 1, k); p.y = lerp(p.y, W.holdY, e); pitch = 0.2 * Math.sin(Math.PI * Math.min(1, k * 1.15)); body.arch = damp(body.arch, 0.16 * full, 4, dt); body.stroke = lerp(1.25, 0.2, full); body.lidWant = lerp(0.3, 0.95, full);
      p.x += (Math.random() - 0.5) * 0.1 * full; p.y += (Math.random() - 0.5) * 0.12 * full;
    } else { body.arch = damp(body.arch, 0.34 * env, 7, dt); body.stroke = damp(body.stroke, lerp(1, 0.25, env), 5, dt); if (t > 0) body.lidWant = lerp(0.3, 0.9, env); }
    roll += env * 0.3 * Math.sign(S.ga || 1) * Math.min(1, Math.abs(S.ga) + 0.2) + env * 0.05 * Math.sin(g * 21);
    body.speed = W.cruise; body.place(p, yaw, pitch, roll);
  }

  // ---------------------------------------------------------------- every frame
  update(dt, t) {
    const { play, body, set, S, game: G } = this; this.t = t; if (!this.live) return;
    if (this.cutT > 0) { this.cutT -= dt; G.atmos.grade.cut = 2; }
    if (!S.up && S.T0 && t >= S.Tb && play.phase !== 'end') this.blow(t);
    this.swimHim(dt, t); body.look([play.turtle(0), play.turtle(1)].map((P) => P && P.pos), dt); body.update(dt); set.update(dt); this.drawVeil(dt, t);
    if (t < 0) this.meet(t); if (S.up) this.sky(dt, t); else if (S.T0 && t >= S.T0) this.holdOn(dt, t); else this.scratch(dt, t);
    this.bar(t);
    if (play.lead && play.phase === 'run') this.run(t);
  }
  bar(t) {
    const S = this.S, on = !S.T0, hot = (s) => S.up && !!S.land[s] && S.land[s][TOP];
    this.play.score({ v: `${this.tot[0]}`, hot: hot(0) }, this.solo ? null : { v: `${this.tot[1]}`, hot: hot(1) }, on && t > 0 ? `Itch ${Math.min(S.i + 1, W.asks.length)} of ${W.asks.length}` : '');
  }

  // before "go": eye to eye with him. he was asleep, more or less; it opens, finds her, and thinks about it
  meet(t) {
    const { play, body, ov: o, game: G } = this, R = G.rig, side = this.hands[play.me].side ? -1 : 1; body.lidWant = t < -4.4 ? 0.72 : t < -1.6 ? 0.12 : 0.3;
    if (t > -1.7) { if (R.override === o) { R.override = null; G.rig.inside = body.keep; } return; }
    const d = clamp((t + 5.2) / 3.5, 0, 1); G.rig.inside = null; o.pos.set(side * (2.5 + 0.35 * d), 0.12 + 0.05 * d, 6.1 + 0.35 * d).applyMatrix4(body.group.matrixWorld); o.look.set(side * 1.62, -0.08, 3.1).applyMatrix4(body.group.matrixWorld); o.fov = 46; o.lambda = 1000; o.follow = 1000;
    if (R.override !== o) { R.override = o; R.blend = 1; R.pos.copy(o.pos); R.look.copy(o.look); R.fov = o.fov; this.cutT = 0.12; }
  }

  // ---------------------------------------------------------------- the itches
  scratch(dt, t) {
    const { play, body, S, game: G } = this, I = body.spot, open = t > -1.6 && t >= S.at - 0.5 && !S.T0 && play.phase !== 'end'; I.want = open ? 1 : 0;
    const p = I.p; if (this.env > 0.02) G.rig.shake(0.075 * this.env);
    play.pin(0, open ? _a.copy(p).addScaledVector(I.n, 0.9) : null, '', GOLD); if (play.phase === 'run' && !S.T0) play.whereIs(1);
    // ---- the flukes push water, and whoever is over them is lifted by it
    const f = body.offY(1) * W.size, fv = dt > 0 ? clamp((f - this.fluke) / dt, -8, 8) : 0; this.fluke = f;
    let hint = '';
    for (const s of this.local) {
      const P = play.turtle(s), h = this.hands[s], N = this.inp(s); if (!P || t < 0) { if (P) { P.vel.multiplyScalar(Math.exp(-4 * dt)); body.block(P, dt); } continue; }
      if (N.tap('KeyE') && P.dashCD <= 0) N.pressed.add('ShiftLeft'); // (E dashes too, as it does in keep-away)
      _v.copy(P.vel).sub(body.drift(P.pos, _b)); const sp = _v.length(); h.peak = Math.max(sp, h.peak - 40 * dt);
      const d = P.pos.distanceTo(p), live = open && t >= S.at && I.slide >= 1;
      // ---- a dash that means the itch finds it
      _w.copy(p).addScaledVector(I.n, W.pad * 0.7).sub(P.pos); const far = _w.length(); _w.divideScalar(far || 1); const aim = sp > 0.5 ? _v.dot(_w) / sp : 0;
      if (live && (P.dashT > 0 || sp > 9.5) && far < W.see && aim > 0.45) { const v = P.vel.length(); P.vel.addScaledVector(_w, v * W.bend * dt * smoothstep(0.45, 0.8, aim)).setLength(v); }
      const run = body.block(P, dt); _a.copy(P.pos).applyMatrix4(body.inv); if (_a.z < -3.4 && Math.abs(_a.x) < 2.4 && body.gap(P.pos) < 7) P.vel.y += fv * dt * 2.2 * smoothstep(-3.4, -5.4, _a.z);
      if (d > W.reach + 0.5 || P.dashT > 0.45) h.out = true;
      if (live && d < W.reach && h.out && sp > 0.8 && t > h.sent + 0.4 && play.phase === 'run') {
        h.sent = t; h.out = false; const k = clamp((h.peak - W.slow) / (W.fast - W.slow), 0, 1);
        if (s === play.me) { this.sound('touch', k); G.rig.shake(0.05 + 0.14 * k); } this.dust(p, I.n, k);
        this.claimed(s, [S.i, S.step, s, r3(k), r3(t), r1(h.peak)]);
      } else if (run > W.thump && d > 4.6 && t > h.wrong + W.wrong && t > S.groan + 1.5) { h.wrong = t; this.tell('no', [s]); }
      if (s === play.me && live && P.dashCD <= 0) { P.aimDir(_b); if (_b.dot(_w) > 0.72 && far < 15) hint = '<b>Shift</b> hit it'; }
    }
    if (t >= 0) play.keyHint(hint);
    if (this.env > 0.3 && Math.random() < dt * 26) { body.hole(_a, _n); G.particles.bubbles.spawn(_a.x + (Math.random() - 0.5), _a.y, _a.z + (Math.random() - 0.5), (Math.random() - 0.5) * 2, 1.6, (Math.random() - 0.5) * 2, 2.2, 0.1 + 0.14 * Math.random()); }
    if (Math.abs(body.yawV) > 0.012 && Math.random() < dt * 14) { body.surf(-5.7, Math.random() < 0.5 ? HALF : -HALF, _a); G.particles.bubbles.spawn(_a.x, _a.y, _a.z, 0, 0.2, 0, 2.4, 0.09); }
  }
  // what a flipper knocks off him: old skin, and the bubbles that were caught under it
  dust(p, n, k) {
    const B = this.game.particles; for (let i = 0; i < 10 + 26 * k; i++) { const a = Math.random() * TAU, q = Math.random() * (1.5 + 3 * k); B.bubbles.spawn(p.x, p.y, p.z, n.x * 2 + Math.cos(a) * q, n.y * 2 + Math.sin(a) * q, n.z * 2 + Math.sin(a * 1.7) * q, 1.1 + Math.random(), 0.06 + 0.09 * Math.random()); if (i % 3 === 0) B.sand.spawn(p.x, p.y, p.z, Math.cos(a) * q, 1 + Math.random() * 2, Math.sin(a) * q, 1.4, 0.07); }
  }
  // somebody says she touched it: to the lead, who settles it
  claimed(s, d) { if (this.play.lead) this.claim(d); else this.play.send('hit', d); }
  claim(d) { const S = this.S; if (d[0] !== S.i || d[1] !== S.step || S.T0) return; if (!S.claim || d[4] < S.claim[4]) S.claim = d; if (S.settle === undefined || S.settle < 0) S.settle = this.solo || this.sim ? 0 : 0.11; }
  // the lead's window: what happens next
  run(t) {
    const S = this.S, dt = 1 / 60;
    if (!S.T0) {
      if (S.claim) { S.settle -= this.lastT !== undefined ? Math.max(0, t - this.lastT) : dt; if (S.settle <= 0) { const c = S.claim; this.take(c[2], c[3], t, c[5]); } } else if (t - S.at > (this.solo ? W.tireSolo : W.tire)) this.take(-1, 0, t, 0);
    } else if (S.up && !S.ended) {
      const L = S.land, k = t - S.Tb, all = this.solo ? !!L[0] : !!L[0] && !!L[1];
      if (all) this.after += Math.max(0, t - (this.lastT ?? t)); if (this.after > W.settle || k > W.late) { S.ended = true; this.play.finish(this.result()); }
    }
    this.lastT = t;
  }
  take(s, k, t, sp) {
    const S = this.S, more = W.asks[S.i], last = S.step >= more.length || s < 0; let pts = 0, z = S.z, a = S.a, at = t;
    if (s >= 0) { pts = last ? W.big[0] + W.big[1] * k : W.small[0] + W.small[1] * k; if (this.solo && last) pts += Math.max(0, W.quick - Math.max(0, t - S.at)); pts = Math.round(pts); }
    let i = S.i, step = S.step + 1;
    if (!last) { // across his back, and a way along it
      const w = more[S.step]; let to = this.rnd() < 0.5 ? -W.along : W.along; if (S.z + to < -2 || S.z + to > 4.3) to = -to; a = w * W.over; z = S.z + to; at = t + Math.max(W.again, W.slideFor);
    } else {
      i++; step = 0; at = t + (s < 0 ? 1.2 : W.pause);
      if (i < W.asks.length) { const n = this.next(i, s); z = n[0]; a = n[1]; }
    }
    this.tell('took', [S.i, S.step, s, pts, r3(k), r3(t), last ? 1 : 0, i, step, r3(z), r3(a), r3(at), r1(sp)]);
  }
  // the next one is well away from the last, and nearer to whoever is behind
  next(i) {
    const S = this.S, { play, body } = this, b = this.solo ? 0 : this.tot[0] === this.tot[1] ? -1 : this.tot[0] < this.tot[1] ? 0 : 1, A = play.turtle(b), B = play.turtle(1 - b); let best = null, bd = 1e9;
    for (const z of W.spots) {
      if (Math.abs(z - S.z) * W.size < W.apart) continue; body.surf(z, 0, _a); const near = b >= 0 && A && B && !this.solo ? A.pos.distanceTo(_a) - B.pos.distanceTo(_a) : 0, v = near + this.rnd() * (b < 0 || this.solo ? 30 : 5); if (v < bd) { bd = v; best = z; } }
    if (best === null) best = S.z > 1 ? W.spots[0] : W.spots[W.spots.length - 1];
    const asks = W.asks[i]; let a = asks.length ? -asks[0] * W.over : (this.rnd() < 0.5 ? -1 : 1) * 0.5;
    if (!asks.length && A && !this.solo && b >= 0) { _b.copy(A.pos).applyMatrix4(body.inv); a = (_b.x > 0 ? 1 : -1) * 0.6; }
    return [best, a];
  }

  // ---------------------------------------------------------------- word from either window (this one's own words come here too)
  on(k, d) {
    const { play, S, body, game: G } = this; if (!this.live) return;
    if (k === 'hit') { if (play.lead) this.claim(d); return; }
    if (k === 'no') { if (S.T0) return; this.say('The other left', 1.9); this.sound('no'); return; }
    if (k === 'took') {
      const [i, step, s, pts, kk, t, last, ni, ns, z, a, at, sp] = d; if (i !== S.i || step !== S.step || S.T0) return;
      const I = body.spot; this.log.push([i, step, s, pts, kk, r1(t - S.at)]);
      if (s >= 0) {
        this.tot[s] += pts; this.pt.itch[s] += pts; if (last) this.pt.took[s]++; else this.pt.small[s]++; this.pt.speed[s] = Math.max(this.pt.speed[s], sp); this.popup(s, pts, I.p, last ? (kk > 0.7 ? 'Full speed' : kk > 0.28 ? 'A good scratch' : 'Too gentle') : 'Nearly');
        S.groan = this.t; S.gk = last ? 0.35 + 0.65 * kk : 0.12 + 0.25 * kk; S.ga = S.a; this.sound(last ? 'bliss' : 'hum', kk);
        if (last) {
          this.say(kk > 0.28 ? 'Ohhh. There' : 'Mmm. There', 2.6); this.set.hop(I.p, 0.35 + 0.65 * kk); this.shiver(kk);
          if (this.local.includes(s)) { const P = play.turtle(s); P.vel.addScaledVector(I.n, W.toss * (0.4 + 0.6 * kk)); if (kk > 0.5) P.spinT = 0.9; }
        } else this.say(W.asks[i][step] > 0 ? 'A little to the left' : 'The other left', 2.2);
      } else this.say('Too late. Never mind', 2.1);
      S.claim = null; S.settle = -1; this.hands.forEach((h) => { h.out = !last && s >= 0 ? false : true; h.sent = -9; });
      S.last = [S.z, S.a]; S.i = ni; S.step = ns; S.at = at;
      if (ni >= W.asks.length) { S.T0 = t + (s < 0 ? 0.6 : W.bliss); S.Tb = S.T0 + W.hold; S.z = z; S.a = a; I.want = 0; play.keyHint(''); play.pin(0, null); return; }
      S.z = z; S.a = a;
      if (last) { I.want = 0; I.z = I.zW = z; I.a = I.aW = a; I.k = 0; I.slide = 1; } else { I.z0 = I.z; I.a0 = I.a; I.zW = z; I.aW = a; I.slide = 0; }
      return;
    }
    if (k === 'land') {
      const [s, L] = d; if (S.land[s] || !S.up) return; S.land[s] = L; this.tot[s] += L[PTS]; const mine = s === play.me, o = play.turtle(1 - s), flat = L[KIND] === BELLY || L[KIND] === BACK;
      this.set.splash(L[X], L[Z], flat ? 1.7 : L[KIND] === TAIL ? 1.1 : 0.75); this.sound(flat ? 'slap' : 'splash'); G.rig.shake(flat ? 0.45 : 0.2); if (L[DIST] < W.ringR) this.set.pop(); _a.set(L[X], 1.4, L[Z]); this.popup(s, L[PTS], _a, L[DIST] > W.ringR && !flat ? `${Math.round(L[DIST])} feet off` : '');
      const who = play.name(1 - s), good = L[DIST] <= W.bull, word = L[TOP] ? `On top of ${who}. Double` : flat ? 'Belly flop' : good ? 'Dead center' : L[DIST] <= W.ringR ? 'In the ring' : L[DIST] < W.ringR + 3 ? 'So close' : 'Outside the ring';
      if (mine || L[TOP] || flat) play.say(L[TOP] && !mine ? `${play.name(s)} landed on you. Double` : mine ? word : `${play.name(s)}: ${word.toLowerCase()}`, flat || word === 'Outside the ring' ? 'bad' : 'good', 2200);
      if (L[TOP]) { this.sound('bonk'); if (this.local.includes(1 - s) && o) { o.vel.y = -8; o.spinT = 0.9; if (1 - s === play.me) { play.lens.throw('water', 1.6); G.rig.shake(0.6); } } }
      if (mine && good) this.sound('good');
    }
  }
  say(text, sec) { const e = this.says; e.textContent = text; e.style.setProperty('--d', `${sec}s`); e.classList.remove('show'); void e.offsetWidth; e.classList.add('show'); this.said = text; }
  popup(s, pts, at, why = '') {
    const e = this.pops[s], c = this.game.camera; _v.copy(at).project(c); if (_v.z > 1) _v.set(0, 0.1, 0); e.style.setProperty('--c', this.play.tint(s)); e.firstChild.textContent = why ? `+${pts}  ·  ${why}` : `+${pts}`;
    e.style.transform = `translate(${((clamp(_v.x, -0.8, 0.8) + 1) / 2) * innerWidth}px, ${((1 - clamp(_v.y, -0.6, 0.6)) / 2) * innerHeight}px)`; e.classList.remove('show'); void e.offsetWidth; e.classList.add('show');
  }
  // the whole sea feels it: sand lifts off the slope
  shiver(k) {
    const P = this.play.P.pos, B = this.game.particles.sand; for (let i = 0; i < 60 + 90 * k; i++) { const a = Math.random() * TAU, r = 4 + Math.random() * 30, x = P.x + Math.cos(a) * r, z = P.z + Math.sin(a) * r, y = groundHeight(x, z); B.spawn(x, y + 0.2, z, (Math.random() - 0.5) * 1.5, 2 + Math.random() * 3 * (0.5 + k), (Math.random() - 0.5) * 1.5, 1.6 + Math.random(), 0.2 + 0.25 * Math.random()); }
  }

  // ---------------------------------------------------------------- on his blowhole, going up
  seat(s, out) { const b = this.body; b.hole(out, _n); if (this.duo) { _b.set(this.hands[s].side ? -1 : 1, 0, 0).transformDirection(b.group.matrixWorld); out.addScaledVector(_b, 1.18); } return out.addScaledVector(_n, 0.62); }
  sit(P, s, t) {
    const { body, S } = this, k = t - S.T0, u = clamp(k / W.hold, 0, 1), h = this.hands[s];
    if (!h.held) { h.held = true; h.from.copy(P.pos); h.yaw = P.yaw; h.pitch = P.pitch; P.control = false; P.auto = this.none; P.spinT = 0; }
    const e = smoothstep(0, 1, Math.min(1, k / 0.95)); this.seat(s, _a);
    P.pos.lerpVectors(h.from, _a, e).addScaledVector(_n, Math.sin(Math.PI * e) * 3.2 * Math.min(1, h.from.distanceTo(_a) / 9)); P.prevPos.copy(P.pos); P.vel.set(0, 0, 0);
    const face = !this.duo ? body.yaw + Math.PI : Math.atan2(-_b.x, -_b.z); // (alone: toward the lens. two: at each other)
    P.yaw = P.aimYaw = h.yaw + wrapAngle(face - h.yaw) * e; P.pitch = P.aimPitch = lerp(h.pitch, 0.12 + 0.05 * Math.sin(t * 40) * smoothstep(0.6, 1, u), e); P.roll = damp(P.roll, 0.05 * Math.sin(t * 47 + h.side) * smoothstep(0.5, 1, u), 12, 1 / 60); P.amp = 0.5; P.glide = 0.2;
  }
  // What comes over the line is a tenth of a second old: on the blowhole and going up, the other one would sink into his head and trail
  // behind. So long as both of them are being carried, this window carries the other one too, by the same clock
  hold(on) {
    const o = this.play.other; if (on ? this.held === o : !this.held) return; if (this.held) { delete this.held.update; this.held = null; } if (!on || !o || !o.remote) return;
    this.held = o; const s = 1 - this.play.me, own = Object.getPrototypeOf(o).update;
    o.update = (dt) => {
      own.call(o, dt); const S = this.S, t = this.t; if (!this.live || !S.T0 || t < S.T0) return;
      if (!S.up) this.sit(o, s, t); else { const k = t - S.Tb, hang = W.climb + W.still + (this.hands[s].last ? W.last : 0), q = smoothstep(hang, hang + 0.35, k); if (q >= 1) { this.hold(false); return; } _w.copy(o.pos); const y = o.yaw, p = o.pitch, l = o.roll; this.rise(o, s, Math.min(k, hang)); o.pos.lerp(_w, q); o.yaw += wrapAngle(y - o.yaw) * q; o.pitch += wrapAngle(p - o.pitch) * q; o.roll += wrapAngle(l - o.roll) * q; }
      o.syncModel(0);
    };
  }
  holdOn(dt, t) {
    const { play, S, body, game: G } = this, k = t - S.T0, u = clamp(k / W.hold, 0, 1); play.pin(0, null);
    if (!this.toldHold) { this.toldHold = true; this.say('Hold on', 2.2); this.sound('build'); }
    for (const s of this.local) { const P = play.turtle(s); if (P) this.sit(P, s, t); }
    this.hold(true);
    // ---- bubbles, more and more of them, and the picture begins to shake
    const n = dt * (20 + 260 * u * u); for (let i = 0; i < n || Math.random() < n % 1 && i <= n; i++) { body.hole(_a, _n); const a = Math.random() * TAU, q = Math.random() * 0.8; G.particles.bubbles.spawn(_a.x + Math.cos(a) * q, _a.y + 0.1, _a.z + Math.sin(a) * q, Math.cos(a) * (1 + 3 * u), 3 + 5 * u * Math.random(), Math.sin(a) * (1 + 3 * u), 1.2, 0.07 + 0.16 * Math.random() * (0.4 + u)); }
    G.rig.shake(0.015 + 0.16 * u * u);
    // ---- the lens: first the whole of him rising, off his shoulder, with two small turtles on his head; then in to the two of them
    const o = this.ov; body.hole(_a, _n); _b.set(0, 0, 1).transformDirection(body.group.matrixWorld); _w.set(1, 0, 0).transformDirection(body.group.matrixWorld); const e = smoothstep(0, 1, Math.min(1, k / 1.1)), near = smoothstep(0.3, 0.92, u), side = lerp(12.5, 3.2, near) * (this.hands[play.me].side ? -1 : 1);
    G.rig.inside = null; G.rig.tight = false; o.pos.copy(_a).addScaledVector(_b, lerp(15, 6.4, near)).addScaledVector(_w, side); o.pos.y += lerp(4.2, 1.0, near); const top = surfaceHeight(o.pos.x, o.pos.z, G.time) - 0.55; if (o.pos.y > top) o.pos.y = top; const cl = body.gap(o.pos); if (cl < 1) o.pos.addScaledVector(body.normal(o.pos, _v), 1 - cl); o.look.copy(_a).addScaledVector(_b, lerp(-6, 0, near)); o.look.y += lerp(-0.6, 0.55, near); o.fov = lerp(62, 48, near); o.lambda = 3.2 + 60 * e * e; o.follow = 4 + 40 * e; G.rig.override = o;
    play.keyHint(k > 0.5 ? '<b>A</b> <b>D</b> steer &nbsp; <b>W</b> drop &nbsp; <b>S</b> float &nbsp; <b>Space</b> spin' : '');
  }
  drawVeil(dt, t) {
    const S = this.S, k = S.T0 ? t - S.Tb : -9, v = k < -0.2 ? 0 : k < 0 ? (k + 0.2) / 0.2 : smoothstep(0.62, 0.12, k); if (v === this.veilK) return; this.veilK = v; this.veil.style.visibility = v > 0.003 ? 'visible' : 'hidden'; this.veil.style.opacity = v.toFixed(3);
  }

  // ---------------------------------------------------------------- the blow
  blow(t) {
    const { play, S, body, set, game: G } = this; S.up = true; body.jump(); this.swimHim(0, t); body.update(1 / 60); set.show('sky'); G.rig.inside = null; G.rig.tight = false; body.spot.want = body.spot.k = 0;
    body.hole(_a); this.base = _a.clone(); set.blow(_a, W.high); set.crown(_a.x, _a.z, 1.9); this.sound('blow');
    const T = fallTime(W.high, W.g, W.term), r = play.random(9), side = r() < 0.5 ? 1 : -1; this.off = this.off || [0, 1].map((s) => { const m = lerp(W.off[0], W.off[1], r()), a = (s ? -1 : 1) * side * (0.6 + 0.7 * r()); return [Math.sin(a) * m, Math.cos(a) * m * (r() < 0.5 ? 1 : -1) * 0.8]; });
    if (!this.solo) { const m = (Math.hypot(...this.off[0]) + Math.hypot(...this.off[1])) / 2; for (const o of this.off) { const q = m / Math.hypot(o[0], o[1]); o[0] *= q; o[1] *= q; } } // (both have as far to go)
    for (let s = 0; s < 2; s++) this.hands[s].last = !this.solo && this.tot[s] < this.tot[1 - s]; // (whoever is behind comes down last)
    for (const s of this.local) {
      const P = play.turtle(s), h = this.hands[s]; if (!P) continue; const sx = !this.duo ? 0 : h.side ? -W.spread : W.spread;
      h.F = { v: new THREE.Vector3(), rot: 0, w: 0, dir: 0, flips: 0, fw: false, mx: 0, aim: 0, free: false, yaw: 0, dx: (W.ring[0] + this.off[s][0] - this.base.x - sx) / (T - 1 / W.grip), dz: (W.ring[1] + this.off[s][1] - this.base.z) / (T - 1 / W.grip), down: 0 };
      P.mode = 'air'; P.airHook = this.fly[s]; P.control = false; P.canBreach = false; P.pos.copy(this.base); P.pos.y += 1; P.prevPos.copy(P.pos); P.vel.set(0, 0, 0); P.spinT = 0; P.airT = 0;
    }
    G.lookFree = true; this.dir.set(0, -0.2, 1); this.sky1 = false; this.skyCam(0, t, true); if (G.stats && !G.stats.breaches) G.stats.breaches = 1; play.keyHint('');
  }
  // up on the water: the two of them round each other, and then still, face to face
  rise(P, s, k) {
    const h = this.hands[s], still = W.still + (h.last ? W.last : 0), u = clamp(k / W.climb, 0, 1), q = 1 - (1 - u) ** W.rush, rest = (1 - u) ** 1.6, a = (h.side && this.duo ? Math.PI : 0) - rest * TAU * 1.6, R = !this.duo ? 0 : lerp(0.9, W.spread, smoothstep(0, 1, u)), y0 = this.base.y + 1, b = Math.max(0, k - W.climb);
    P.pos.set(this.base.x + Math.cos(a) * R, y0 + (W.high - y0) * q + 0.35 * Math.sin(b * Math.PI / still) - 0.1 * b, this.base.z + Math.sin(a) * R + b * 0.6);
    const go = smoothstep(W.climb + still * 0.45, W.climb + still + 0.15, k), look = !this.duo ? -rest * TAU * 2 : Math.atan2(-Math.cos(a), -Math.sin(a));
    P.yaw = P.aimYaw = !this.duo ? look : look + wrapAngle(0 - look) * go; P.pitch = 1.25 * rest + 0.1 * Math.sin(k * 5) * (1 - rest); P.roll = 0.5 * rest * Math.sin(k * 9 + h.side * 2); P.glide = 0; P.amp = 0.9; P.chomp = 0;
  }
  // one turtle's way through the air, instead of the free sea's (player.js: updateAir has just moved it, and that is taken back)
  flight(dt, P, s) {
    const h = this.hands[s], F = h.F, S = this.S; if (!F || F.down) return; const k = this.t - S.Tb, v = F.v, me = s === this.play.me;
    P.pos.copy(P.prevPos); const hang = W.climb + W.still + (h.last ? W.last : 0);
    if (k < hang) {
      this.rise(P, s, k); P.vel.copy(P.pos).sub(P.prevPos).divideScalar(Math.max(dt, 1e-3)); if (P.vel.length() > 90) P.vel.setLength(90);
      F.yaw = P.yaw; P.aimPitch = 0; P.stroke += dt * 0.7; F.aim = P.aimYaw; v.set(0, 0, 0.6);
      if (me) this.skyCam(dt, this.t); return;
    }
    // ---- and down, each on her own
    const I = this.inp(s); if (!I.forward) F.fw = true; F.free = true;
    const pull = I.down('Space'), wide = I.back && !pull, drop = I.forward && F.fw && !pull; if (me && !this.sim) { F.mx = clamp(F.mx + wrapAngle(P.aimYaw - F.aim) * 2.4, -1, 1) * Math.exp(-0.9 * dt); }
    const lat = pull ? 0 : clamp((I.left ? 1 : 0) - (I.right ? 1 : 0) + F.mx, -1, 1), g = pull ? W.gTuck : drop ? W.gDrop : wide ? W.gWide : W.g, top = pull ? W.termTuck : drop ? W.termDrop : wide ? W.termWide : W.term;
    v.y -= g * (1 - (Math.min(0, v.y) / top) ** 2) * dt;
    if (!pull) { v.x = damp(v.x, F.dx + lat * W.side, W.grip, dt); v.z = damp(v.z, F.dz + (drop ? W.ahead : wide ? -W.brake : 0), W.grip, dt); }
    P.pos.addScaledVector(v, dt); P.vel.copy(v);
    if (wide && pull) F.dir = 1; else if (!F.dir || drop) F.dir = I.back ? 1 : -1;
    let want, rate; if (pull) { want = F.dir * W.tuck; rate = 13; } else if (wide) { want = clamp((-0.06 - wrapAngle(P.pitch)) * 4, -3.4, 3.4); rate = 8; } else { const e = wrapAngle(Math.atan2(v.y, Math.hypot(v.x, v.z)) - P.pitch), l = drop ? W.level * 1.5 : W.level; want = clamp(e * 3.4, -l, l); rate = 9; }
    F.w = damp(F.w, want, rate, dt); P.pitch += F.w * dt; F.rot += F.w * dt; F.tucked = pull;
    F.yaw += wrapAngle(Math.atan2(v.x, Math.max(2, v.z)) - F.yaw) * Math.min(1, dt * 5); P.yaw = P.aimYaw = F.yaw; F.aim = P.aimYaw; P.aimPitch = P.pitch; P.roll = damp(P.roll, -lat * 0.5, 6, dt);
    P.glide = damp(P.glide, pull ? 1 : 0, 16, dt); P.amp = damp(P.amp, pull ? 0 : wide ? 1 : 0.75, 14, dt); P.chomp = -0.9 * P.glide; P.stroke += dt * (wide ? 1.3 : 0.5);
    const n = Math.floor((Math.abs(F.rot) + 0.5) / TAU); if (n > F.flips) { F.flips = n; if (me) this.sound('flip', n); }
    const sy = surfaceHeight(P.pos.x, P.pos.z, this.game.time); if (P.pos.y < sy + 0.05 && v.y < 0) this.touchdown(P, s, F, sy);
    if (me) this.skyCam(dt, this.t);
  }
  touchdown(P, s, F) {
    const { play, S } = this, v = F.v, L = v.length(), cp = Math.cos(P.pitch), sp = Math.sin(P.pitch), off = Math.acos(clamp((Math.sin(P.yaw) * cp * v.x + sp * v.y + Math.cos(P.yaw) * cp * v.z) / L, -1, 1)) * DEG, under = -Math.sin(P.yaw) * sp * v.x + cp * v.y - Math.cos(P.yaw) * sp * v.z;
    const kind = off < W.flop[0] ? CLEAN : off > W.flop[1] ? TAIL : under < 0 ? BELLY : BACK, d = Math.hypot(P.pos.x - W.ring[0], P.pos.z - W.ring[1]), o = this.solo ? null : play.turtle(1 - s), top = o && S.land[1 - s] && o.mode !== 'air' && Math.hypot(o.pos.x - P.pos.x, o.pos.z - P.pos.z) < W.topR ? 1 : 0;
    F.down = this.t; F.kind = kind; F.d = d; F.keep = kind === CLEAN ? 0.5 : kind === TAIL ? 0.3 : 0.06; P.vel.copy(v).multiplyScalar(F.keep); P.vel.y = Math.max(P.vel.y, -11); P.mode = 'swim'; P.airHook = null; v.copy(P.vel); P.vel.y = 1e-4; F.first = true; if (s === play.me) this.game.lookFree = false;
    this.tell('land', [s, [Math.round(d * 100) / 100, kind, Math.min(F.flips, 9), top, worth(d, kind, F.flips, top), r1(P.pos.x), r1(P.pos.z), Math.round((this.t - S.Tb) * 100) / 100]]);
  }

  // ---------------------------------------------------------------- from the blow to the card
  sky(dt, t) {
    const { play, S, set, game: G } = this, k = t - S.Tb, me = play.P;
    for (let s = 0; s < 2; s++) { const P = play.turtle(s); if (!P || s && this.solo) { set.shades[s].visible = false; continue; } set.shade(s, P, P.mode === 'air' && k > W.climb * 0.5 ? 1 : 0); }
    const F = this.hands[play.me].F, down = F && F.down;
    play.pin(0, !down && k > W.climb * 0.7 ? _a.set(W.ring[0], 0.6, W.ring[1]) : null, k < W.climb + W.still + 1.4 ? 'Land here' : '', GOLD);
    if (!down && k > W.climb && k < W.climb + W.still + 1.4) play.keyHint('<b>A</b> <b>D</b> steer &nbsp; <b>W</b> drop &nbsp; <b>S</b> float &nbsp; <b>Space</b> spin'); else play.keyHint('');
    if (k > W.climb + 0.18 && !this.snapped) { this.snapped = true; play.snap(play.pair ? `Up on a whale's breath: ${play.name(0)} and ${play.name(1)}` : 'Up on a whale\'s breath'); }
    if (k > W.climb + W.still * 0.8 && !this.wind) { this.wind = true; this.sound('fall'); }
    if (k > 0.1 && k < W.climb + 0.5) { // spray all the way up, and a cloud of it falling back past them
      const n = 9; for (let i = 0; i < n; i++) { const a = Math.random() * TAU, q = 1 + Math.random() * 2.6, y = Math.max(2, me.pos.y - 1.5 - Math.random() * 5); G.particles.splash.spawn(this.base.x + Math.cos(a) * q, y, this.base.z + Math.sin(a) * q, Math.cos(a) * (2 + 3 * Math.random()), 5 + Math.random() * 9 * (1 - k / 2.2), Math.sin(a) * (2 + 3 * Math.random()), 1.1 + Math.random(), 0.05 + 0.11 * Math.random()); }
    }
    // ---- down: she comes up again, and may paddle out from under the other one
    for (const s of this.local) {
      const P = play.turtle(s), f = this.hands[s].F; if (!P || !f || !f.down) continue; const I = this.inp(s), q = this.t - f.down, open = play.phase === 'run' && !(S.land[0] && S.land[1]) && !this.solo;
      if (f.first) { f.first = false; P.vel.copy(f.v); let p = wrapAngle(P.pitch), y = P.yaw; if (Math.abs(p) > HALF) { p = Math.sign(p) * (Math.PI - Math.abs(p)); y += Math.PI; P.roll = wrapAngle(P.roll + Math.PI); } P.pitch = P.aimPitch = clamp(p, -1.4, 1.4); P.yaw = P.aimYaw = wrapAngle(y); P.pitchRate = P.yawRate = 0; P.chomp = 0; }
      P.control = false; P.auto = this.none; P.aimPitch = damp(P.aimPitch, 0.08, 3, dt); if (Math.abs(wrapAngle(P.roll)) > 0.02) P.roll = damp(wrapAngle(P.roll), 0, 3, dt);
      const lx = open ? (I.left ? 1 : 0) - (I.right ? 1 : 0) : 0, lz = open ? (I.forward ? 1 : 0) - (I.back ? 1 : 0) : 0, w = q > 0.25 ? 1 : 0; P.vel.x = damp(P.vel.x, lx * W.paddle * w, 4, dt); P.vel.z = damp(P.vel.z, lz * W.paddle * w, 4, dt); if (lx || lz) P.aimYaw = P.yaw + clamp(wrapAngle(Math.atan2(lx, lz) - P.yaw), -1.1, 1.1);
      else if (!open) { const o = play.turtle(1 - s), to = o && !this.solo && o.mode !== 'air' ? Math.atan2(o.pos.x - P.pos.x, o.pos.z - P.pos.z) : Math.PI; P.aimYaw = P.yaw + clamp(wrapAngle(to - P.yaw), -1, 1); }
      const top = surfaceHeight(P.pos.x, P.pos.z, G.time) - P.size * 0.1; if (q > 0.3) P.vel.y = damp(P.vel.y, clamp((top - P.pos.y) * 3, -4, 5), 6, dt);
    }
    if (down) this.skyCam(dt, t);
    if (!F && play.phase !== 'end') this.skyCam(dt, t);
  }
  // the lens, from the blow to the card. it never turns away from the island
  skyCam(dt, t, cut = false) {
    const { S, ov: o, play, game: G } = this, k = t - S.Tb, P = play.P, F = this.hands[play.me].F, R = G.rig, down = F && F.down;
    if (!down) {
      // going up it hangs a little below and behind them; at the top it looks out over everything; and then it falls behind her, along her own
      // way down: where she is on the screen is where she is going, so to hit the ring is to cover it
      const c = smoothstep(W.climb + W.still * 0.7, W.climb + W.still + 0.9, k), u = clamp(k / W.climb, 0, 1), mx = lerp(this.base ? this.base.x : P.pos.x, P.pos.x, c), D = lerp(10.5, 8.6, c);
      _v.set(F ? F.v.x * 0.55 : 0, F ? F.v.y : 0, Math.max(5.5, F ? F.v.z : 6)).normalize(); if (_v.y < -0.87) { _v.y = -0.87; _v.normalize(); }
      const pit = lerp(0.16, -0.19, smoothstep(0.1, 1, u)); _w.set(0, Math.sin(pit), Math.cos(pit)).lerp(_v, c).normalize(); if (cut || dt <= 0) this.dir.copy(_w); else this.dir.lerp(_w, 1 - Math.exp(-7 * dt)).normalize();
      const up = lerp(1.5, 2.3, c); o.pos.set(mx, P.pos.y, P.pos.z).addScaledVector(this.dir, -D); o.pos.y += up; o.look.copy(o.pos).addScaledVector(this.dir, 20); o.look.y -= lerp(0, 1.2, c); o.fov = lerp(66, 62, c) + 8 * (1 - u); o.pos.y = Math.max(o.pos.y, 1.2);
    } else {
      // ---- down: from low over the water, up at whoever is still coming
      const q = play.turtle(1 - play.me), air = q && !this.solo && q.mode === 'air', hy = air ? clamp(q.pos.y * 0.42, 0, 12) : 0, cx = lerp(W.ring[0], P.pos.x, 0.5), cz = lerp(W.ring[1], P.pos.z, 0.5), a = 0.1 * Math.min(6, t - F.down);
      const far = this.solo ? 9.5 : 11; _v.set(cx - Math.sin(a) * far, 3.6 + 0.3 * Math.sin(t * 0.5), cz - Math.cos(a) * far); _w.set(cx, 0.6 + hy, cz + 1); if (F.cam === undefined) F.cam = 1; const q2 = 1 - Math.exp(-3.4 * dt); o.pos.lerp(_v, q2); o.look.lerp(_w, q2 * 1.2); o.fov = damp(o.fov, 58, 3, dt); const sy = surfaceHeight(o.pos.x, o.pos.z, G.time) + 0.7; if (o.pos.y < sy) o.pos.y = sy;
    }
    o.lambda = 1000; o.follow = 1000; R.override = o; if (cut) { this.cutT = 0.12; R.blend = 1; R.pos.copy(o.pos); R.look.copy(o.look); R.fov = o.fov; R.lensUnder = false; R.sideT = 9; }
  }

  // ---------------------------------------------------------------- how it ended
  result() {
    const [a, b] = this.tot, pair = this.play.pair, L = this.S.land.map((l) => l && l.slice(0, 5)), G = this.game, day = dayKey();
    // (one favor a day leaves something, stuck in the growth on his back: the lead knows whether today has had one)
    const first = G.home && G.home.get('whale.day') !== day, find = first && G.treasures ? this.gift() : null;
    return { win: pair ? (a === b ? -1 : a > b ? 0 : 1) : null, tot: [a, b], itch: [...this.pt.itch], took: [...this.pt.took], land: L, solo: !pair && !this.wasPair, find, day };
  }
  gift() { const r = this.play.random(5)(); return r < 0.75 ? this.game.treasures.roll(r / 0.75, { kind: 'ship', rare: false }) : this.game.treasures.roll((r - 0.75) / 0.25, { kind: 'ship', rare: true }); }
  over(res) { this.say(res.find ? 'Something for you' : 'Much better', 2.6); this.sound('thanks'); this.play.pin(0, null); }
  card(res) {
    const { play } = this, H = this.game.home; if (H && !this.dealt) { this.dealt = true; H.once(`whale.${play.seed}.${play.n}`, (h) => { h.add('whale.n', 1); h.set('whale.day', res.day); }); }
    const how = (l) => (!l ? 'never came down' : l[KIND] === BELLY || l[KIND] === BACK ? 'belly flop' : l[DIST] <= W.bull ? 'dead center' : l[DIST] <= W.ringR ? 'in the ring' : `${r1(l[DIST])} from the middle`);
    if (res.win == null) {
      const l = res.land[0], tot = res.tot[0], rec = res.solo ? play.record('whale', tot) : null;
      return { title: !res.solo ? 'Finished for the both of you' : !l || l[DIST] > W.ringR ? 'He feels much better' : l[DIST] <= W.bull ? 'Right in the middle' : 'He feels like a calf again', sub: res.find ? 'He had something of yours stuck to his back' : '', cells: [[res.itch[0], 'for the scratching'], [l ? l[PTS] : 0, l ? how(l) : 'landing'], [rec ? rec.best : tot, rec ? rec.fresh ? 'your best yet' : 'your best' : 'in all']], find: res.find };
    }
    const w = res.win, name = (s) => play.name(s), top = res.land.findIndex((l) => l && l[TOP]);
    const sub = top >= 0 ? `${name(top)} came down on top of ${name(1 - top)}` : w >= 0 && res.itch[w] < res.itch[1 - w] ? `${name(1 - w)} had the touch, ${name(w)} had the aim` : res.find ? 'He had something of yours stuck to his back' : 'He feels much better';
    return { title: w < 0 ? 'Nothing between you' : `${name(w)} wins`, sub, cells: [0, 1].map((s) => [res.tot[s], `${res.land[s] ? res.land[s][PTS] : 0} for the landing`, s]), find: res.find };
  }

  // ---- the lead's word on the shared things, for a window that missed something
  pack() { const S = this.S; return [S.i, S.step, r3(S.z), r3(S.a), r3(S.at), r3(S.T0), this.tot[0], this.tot[1]]; }
  apply(d) {
    const S = this.S, behind = d[0] > S.i || d[0] === S.i && d[1] > S.step || d[5] && !S.T0; if (!behind) { this.lag = 0; return; }
    if ((this.lag = (this.lag || 0) + 1) < 12) return; // (its own word is still on the way, most likely)
    this.lag = 0; const I = this.body.spot; [S.i, S.step, S.z, S.a, S.at] = d; S.claim = null; I.z = I.zW = S.z; I.a = I.aW = S.a; I.slide = 1; if (d[5]) { S.T0 = d[5]; S.Tb = S.T0 + W.hold; } this.tot[0] = d[6]; this.tot[1] = d[7];
  }

  // ---------------------------------------------------------------- sounds
  // his voice: two low strings a hair apart through a throat that opens and closes
  moan(f0, f1, f2, dur, vol, open = 420) {
    const A = this.game.audio; if (!A.ready || !A.ctx) return; const c = A.ctx, t = A.now, g = c.createGain(), f = c.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 4; f.frequency.setValueAtTime(open * 0.45, t); f.frequency.linearRampToValueAtTime(open, t + dur * 0.35); f.frequency.linearRampToValueAtTime(open * 0.35, t + dur);
    vol *= 0.5; g.gain.value = 0; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + Math.min(0.35, dur * 0.25)); g.gain.setValueAtTime(vol, t + dur * 0.55); // (measured: at full it stood 10 dB over everything else in the sea) g.gain.linearRampToValueAtTime(0, t + dur);
    for (const [m, ty, v] of [[1, 'sawtooth', 0.5], [1.008, 'sawtooth', 0.42], [2.01, 'triangle', 0.3], [0.5, 'sine', 0.7]]) { const o = c.createOscillator(), q = c.createGain(); o.type = ty; q.gain.value = v; o.frequency.setValueAtTime(f0 * m, t); o.frequency.linearRampToValueAtTime(f1 * m, t + dur * 0.38); o.frequency.linearRampToValueAtTime(f2 * m, t + dur); o.connect(q).connect(f); o.start(t); o.stop(t + dur + 0.05); }
    f.connect(g); g.connect(A.sfxBus); if (A.revSend) g.connect(A.revSend);
  }
  // a noise that swells instead of striking
  swell(dur, f0, f1, vol, type = 'bandpass', peak = 0.85) {
    const A = this.game.audio; if (!A.ready || !A.ctx || !A.white) return; const c = A.ctx, t = A.now, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = A.white; s.loop = true; f.type = type; f.Q.value = 0.8; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur); g.gain.value = 0; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + dur * peak); g.gain.linearRampToValueAtTime(0.0001, t + dur); s.connect(f).connect(g).connect(A.sfxBus); s.start(t, Math.random()); s.stop(t + dur + 0.05);
  }
  sound(k, v = 0) {
    const A = this.game.audio; if (!A.ready) return; const t = A.now, N = (n) => 440 * 2 ** ((n - 69) / 12);
    switch (k) {
      case 'touch': A.tone(t, 'sine', 150 + 60 * v, 52, 0.22, 0.35 + 0.35 * v); A.noiseHit(t, 0.24, 'bandpass', 900 + 900 * v, 300, 0.25 + 0.4 * v, 0.7); for (let i = 0; i < 4 + 6 * v; i++) A.bubble(t + 0.05 + i * 0.045, 0.1); break;
      case 'hum': this.moan(66, 84, 74, 1.1 + 0.4 * v, 0.3 + 0.12 * v, 330); break;
      case 'bliss': this.moan(58 + 10 * v, 92 + 34 * v, 41, 1.9 + 1.5 * v, 0.33 + 0.18 * v, 420 + 420 * v); if (v > 0.5) { A.noiseHit(t + 0.1, 2.2, 'lowpass', 260, 60, 0.4 * v, 0.7); [57, 64, 69].forEach((n, i) => A.pluck(t + 0.25 + i * 0.12, N(n), 0.14)); } else [57, 61].forEach((n, i) => A.pluck(t + 0.2 + i * 0.14, N(n), 0.1)); break;
      case 'no': this.moan(82, 70, 56, 0.75, 0.32, 300); break;
      case 'build': this.moan(40, 52, 98, W.hold, 0.42, 500); this.swell(W.hold, 60, 420, 0.5, 'lowpass', 0.97); for (let i = 0; i < 22; i++) A.bubble(t + 0.4 + (1 - (1 - i / 22) ** 2) * (W.hold - 0.5), 0.07 + i * 0.006); break;
      case 'blow': this.swell(2.3, 2400, 380, 0.34, 'lowpass', 0.1); A.noiseHit(t, 1.9, 'lowpass', 3000, 280, 0.5, 0.4); A.noiseHit(t, 1.5, 'bandpass', 800, 1900, 0.32, 0.6); A.noiseHit(t + 0.1, 2.2, 'highpass', 4200, 3000, 0.035); A.tone(t, 'sine', 92, 28, 1.1, 0.6); A.tone(t, 'triangle', 210, 70, 0.7, 0.16); A.splash(0.7); [62, 69, 74, 78, 81].forEach((n, i) => A.pluck(t + 0.35 + i * 0.17, N(n), 0.16)); break;
      case 'fall': this.swell(3.2, 380, 1500, 0.26, 'bandpass', 0.92); break;
      case 'flip': A.noiseHit(t, 0.2, 'bandpass', 500, 1700, 0.3, 2.2); A.pluck(t, N(67 + v * 4), 0.24); A.pluck(t + 0.05, N(74 + v * 4), 0.15); break;
      case 'splash': A.splash(0.9); A.noiseHit(t, 0.4, 'lowpass', 900, 160, 0.4); break;
      case 'slap': A.noiseHit(t, 0.1, 'bandpass', 2000, 600, 0.6, 0.5); A.tone(t, 'sine', 190, 48, 0.26, 0.45); A.splash(0.8); A.noiseHit(t + 0.12, 0.9, 'lowpass', 900, 160, 0.4); break;
      case 'bonk': A.tone(t, 'sine', 320, 120, 0.16, 0.42); A.noiseHit(t, 0.09, 'bandpass', 1500, 500, 0.5, 0.9); [76, 79, 84].forEach((n, i) => A.pluck(t + 0.12 + i * 0.07, N(n), 0.2)); break;
      case 'good': [72, 76, 79, 84].forEach((n, i) => A.pluck(t + 0.1 + i * 0.07, N(n), 0.22)); break;
      case 'thanks': this.moan(54, 72, 60, 1.8, 0.34, 380); break;
      case 'song': this.moan(62, 88, 70, 3.2, 0.3 * v, 340); break;
      default:
    }
  }

  // ---------------------------------------------------------------- a crude player, for the tests: the keys and the aim a person has
  robot(dt) { for (const s of this.local) this.bot(dt, s); }
  bot(dt, s) {
    const { play, S, body } = this, P = play.turtle(s), I = this.inp(s), K = I.keys, t = this.t; if (!P || play.phase !== 'run') { K.clear(); return; }
    const skill = (this.skill && this.skill[s]) ?? (typeof window !== 'undefined' && window.__skill != null ? window.__skill : null), B = this.bots[s] && this.bots[s].n === play.n ? this.bots[s] : (K.clear(), this.bots[s] = { n: play.n, q: skill ?? 0.25 + Math.random() * 0.7, see: 0, key: '', wob: Math.random() * 9, ex: 0, ey: 0, flips: Math.random() < 0.4 ? 0 : Math.random() < 0.6 ? 1 : 2, wide: Math.random() < 0.35, flop: Math.random() < 0.12, err: null, slow: Math.random() < 0.25 }), hold = (k, v) => { if (v) K.add(k); else K.delete(k); };
    if (S.up) {
      const F = this.hands[s].F; if (!F || F.down || !F.free) { K.clear(); if (F && F.down && !this.solo && S.land[1 - s] === null && Math.random() < 0.5) hold('KeyA', this.t - F.down > 0.5 && B.q > 0.6); return; }
      if (!B.err) { const e = 0.2 + 6.5 * (1 - B.q) * Math.random(), a = Math.random() * TAU; B.err = [Math.cos(a) * e, Math.sin(a) * e]; B.until = -9; }
      const need = B.flips * TAU - 0.9, y = P.pos.y; if (B.flips && Math.abs(F.rot) < need && y < 30 && y > 7) { hold('Space', true); hold('KeyA', false); hold('KeyD', false); hold('KeyS', false); hold('KeyW', false); return; } hold('Space', false);
      // where she would come down if she went on like this, and what to do about it. (looked at a few times a second, as a person does)
      if (t < B.until) return; B.until = t + 0.12 + 0.22 * (1 - B.q);
      let tx = W.ring[0] + B.err[0], tz = W.ring[1] + B.err[1]; const o = this.solo ? null : play.turtle(1 - s); if (o && S.land[1 - s] && B.q > 0.4 && Math.hypot(o.pos.x - W.ring[0], o.pos.z - W.ring[1]) < 7) { tx = o.pos.x; tz = o.pos.z; }
      const v = F.v, left = Math.max(0.1, (v.y + Math.sqrt(v.y * v.y + 2 * 5 * Math.max(0, y))) / 5), ex = tx - (P.pos.x + (F.dx * 0.6 + v.x * 0.4) * left), ez = tz - (P.pos.z + (F.dz * 0.6 + v.z * 0.4) * left);
      hold('KeyA', ex > 1.0); hold('KeyD', ex < -1.0); const wide = ez < -1.8 || B.wide && y > 14 && ez < 3; hold('KeyS', wide && (y > 7 || B.flop)); hold('KeyW', ez > 1.8 && !wide); return;
    }
    if (S.T0) { K.clear(); return; }
    // ---- round him and at it. a new place is noticed a moment late, and nobody aims perfectly
    const key = `${S.i}.${S.step}`; if (B.key !== key) { B.key = key; B.see = Math.max(S.at - 0.4, t) + 0.25 + 0.7 * (1 - B.q) * Math.random(); B.gx = P.aimYaw; B.gy = P.aimPitch; B.dash = 8 + Math.random() * 6; B.lazy = Math.random() < 0.12 + 0.35 * (1 - B.q); }
    B.wob += dt; const p = body.spot.p, n = body.spot.n; hold('KeyW', true); if (t < B.see) { hold('KeyW', body.gap(P.pos) < 5); return; }
    _a.copy(p).addScaledVector(n, 0.6); const d = P.pos.distanceTo(_a); body.trace(P.pos, _a, d);
    // (he is in the way: over the top of him, or round the side it is on)
    let blocked = false; for (let i = 1; i < 6; i++) { _b.lerpVectors(P.pos, _a, i / 6.5); if (body.gap(_b) < 0.5) { blocked = true; break; } }
    if (blocked) { _a.copy(p).addScaledVector(n, 5); _a.y += 3.5; if (P.pos.distanceTo(_a) < 2.5) _a.copy(p); }
    _b.copy(_a).sub(P.pos); const wy = Math.atan2(_b.x, _b.z) + 0.16 * (1 - B.q) * Math.sin(B.wob * 1.7), wp = Math.atan2(_b.y, Math.hypot(_b.x, _b.z)) + 0.12 * (1 - B.q) * Math.sin(B.wob * 2.3 + 1), r = (2.6 + 3 * B.q) * dt;
    P.aimYaw += clamp(wrapAngle(wy - P.aimYaw), -r, r); P.aimPitch += clamp(wp - P.aimPitch, -r, r); P.forward(_v); const on = _v.dot(_b.normalize());
    if (!blocked && !B.lazy && d < B.dash && on > 0.9 - 0.12 * (1 - B.q) && P.dashCD <= 0 && t >= S.at - 0.25) I.pressed.add('ShiftLeft');
  }

  // ---------------------------------------------------------------- the sea outside the game
  static World = class {
    constructor(play) {
      this.play = play; this.game = play.game; this.at = new THREE.Vector3(0, -500, 0); this.p = new THREE.Vector3(); this.humT = 6; this.on = false; this.day = ''; this.about = false;
      play.door({ id: 'whale', at: this.at, r: 15, text: 'He has an itch', when: () => this.on });
    }
    // some days he is there and some days not, the same days for both of them, and only once they have done him a favor
    out() {
      const H = this.game.home, d = dayKey(); if (!H || !H.ready || !(H.get('whale.n') > 0)) return false;
      if (d !== this.day) { this.day = d; this.about = dayRandom(d, 41)() < W.days; } return this.about || H.get('whale.day') === d;
    }
    update(dt) {
      const { play, game: G } = this, P = G.player; if (play.cur && play.cur instanceof OldWhale) { this.on = false; return; }
      if ((this.look = (this.look || 0) - dt) < 0) { this.look = 0.5; const near = !play.on && G.today.inOuting && P.mode === 'swim' && P.pos.z < -600 && this.out(); if (near !== this.near) { this.near = near; if (!near) this.leave(); } }
      // (he is made in the dark before the day begins, never while somebody is swimming)
      if (!this.body && (G._oldWhale || G.frozen && G.fish && G.fish.kit && G.today.inOuting && this.out())) this.body = OldBody.of(G);
      if (!this.near || !this.body) return;
      if (play.on) { this.near = false; this.leave(); return; }
      // a slow round along the edge, by the room's clock: he is in the same place in both windows
      const R = 56, a = ((G.net ? G.net.now() : Date.now()) / 1000 * 1.9 / R) % TAU, p = this.p.set(Math.sin(a) * R, -20 + 2 * Math.sin(a * 3), -802 + Math.cos(a) * R), d = p.distanceTo(P.pos);
      if (d > 170) { if (this.on) this.leave(); return; }
      const B = this.body; if (!this.on) { this.on = true; B.show(true); B.jump(); B.lidWant = 0.3; B.stroke = 1; }
      B.speed = 1.9; B.place(p, a + HALF, 0, 0.05 * Math.sin(a * 9)); B.look([P.pos, G.coop.partner && G.coop.partner.pos], dt); B.update(dt); B.eye(0, this.at); this.at.copy(P.pos).sub(p).setLength(Math.min(d, 9)).add(p);
      if (d < 40) { B.block(P, dt); if (!G.rig.inside) { G.rig.inside = B.keep; this.kept = true; } } else if (this.kept) this.free();
      // he hums to whoever comes by
      this.humT -= dt; if (d < W.near && this.humT < 0) { this.humT = W.hum; B.lidWant = 0.6; (this.voice ||= Object.assign(Object.create(OldWhale.prototype), { game: G })).sound('song', 1); this.hush = 3; } if (this.hush > 0 && (this.hush -= dt) <= 0) B.lidWant = 0.3;
    }
    free() { if (this.kept) { const R = this.game.rig; if (R.inside === this.body.keep) { R.inside = null; R.tight = false; } this.kept = false; } }
    leave() { this.free(); this.on = false; if (this.body && !(this.play.cur instanceof OldWhale)) this.body.show(false); }
  };
}
