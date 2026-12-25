// The big sweep: Snake, for two in the same tank. Ninety seconds on one littered stretch of reef.
//   the tail    touch a piece of rubbish and it ties on right behind you, everything else moves back one. A tail of n is worth
//               1 + 2 + ... + n: one long one is worth much more than two short ones, and it is slower, and easier to cut
//   the net     through the skiff's hoop, and all of it counts. Twice in a round the skiff moves on
//   the cut     a dash through the line cuts it: everything behind the cut is loose, for whoever is there first. The first two
//               pieces are the knot: hit that and you are the one tied up. Nobody cuts within ten of the net
//   whose word  each window says what is on its own tail and what it banked, and judges its own cuts, by what it sees. The lead settles
//               what is loose. Every piece has a number that goes up each time it comes loose, so an old word is known for an old word.
//               Where the pieces come down, and when, follows from the seed: nothing of that is sent
//   alone       triggerfish want the tail
//   for good    every piece carried off counts for the stretch itself (sweep-world.js)
import * as THREE from 'three';
import { SWEEP as W } from '../tune.js';
import { SweepWorld, stageOf, grown, STAGE } from '../sweep-world.js';
import { rubbishOf, KINDS, KIND, pick } from '../sweep-rubbish.js';
import { Trail, TailLine, Snarl, slot, sag } from '../sweep-tail.js';
import { Skiff } from '../sweep-skiff.js';
import { Triggers } from '../sweep-trigger.js';
import { LightRing } from '../kit.js';
import { groundHeight } from '../../world/terrain.js';
import { clamp, damp, lerp, mulberry32, smoothstep, wrapAngle } from '../../core/util.js';

const LOOSE = 0, HELD = 1, GONE = 2; // where a piece is
const RARE = ['seat', 'basket', 'gnome'];
const _far = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3(), _f = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler();
const GLINT = new THREE.Color('#fff2c8'), GOLD = '#ffd873', NONE = { forward: false };
const tri = (n) => (n * (n + 1)) / 2;
const many = (n, w = 'piece') => `${n} ${w}${n === 1 ? '' : 's'}`;
const r10 = (v) => Math.round(v * 10);
// how near two stretches of line come (up and down counts less: nobody can judge that through a lens behind a turtle)
function gapOf(a, b, c, d, flat) {
  const ux = b.x - a.x, uy = (b.y - a.y) * flat, uz = b.z - a.z, vx = d.x - c.x, vy = (d.y - c.y) * flat, vz = d.z - c.z, wx = a.x - c.x, wy = (a.y - c.y) * flat, wz = a.z - c.z;
  const A = ux * ux + uy * uy + uz * uz, B = ux * vx + uy * vy + uz * vz, C = vx * vx + vy * vy + vz * vz, D = ux * wx + uy * wy + uz * wz, E = vx * wx + vy * wy + vz * wz, den = A * C - B * B;
  let s = den > 1e-6 ? clamp((B * E - C * D) / den, 0, 1) : 0; const t = C > 1e-6 ? clamp((B * s + E) / C, 0, 1) : 0; if (A > 1e-6) s = clamp((B * t - D) / A, 0, 1);
  return Math.hypot(wx + ux * s - vx * t, wy + uy * s - vy * t, wz + uz * s - vz * t);
}
const CSS = `
.play-pin.sweep-mine { opacity: 0.96 !important; } .play-pin.sweep-mine i { display: none; }
.play-pin.sweep-mine span { font-size: 19px; font-weight: 600; top: -30px; text-shadow: 0 1px 3px rgba(0,16,24,0.95), 0 0 14px rgba(0,16,24,0.8); transition: font-size 0.2s; }
.play-pin.sweep-mine.fat span { font-size: 25px; }
.play-pin.sweep-mine.bump span { animation: sweep-bump 0.28s ease-out; } @keyframes sweep-bump { 0% { transform: translateX(-50%) scale(1.35); } 100% { transform: translateX(-50%) scale(1); } }
.play-pin.sweep-them span { font-size: 15px; font-weight: 600; text-shadow: 0 1px 3px rgba(0,16,24,0.95), 0 0 12px rgba(0,16,24,0.85); } .play-pin.sweep-them.fat span { font-size: 19px; }
.sweep-ba { display: none; flex: none; gap: 0; } .play-end.sweep-two .sweep-ba { display: flex; } .play-end.sweep-two .pe-print { display: none; }
.sweep-ba figure { margin: 0; padding: 8px 8px 0; background: #fbf6e9; box-shadow: 0 14px 40px rgba(0,0,0,0.5); } .sweep-ba canvas { display: block; width: 236px; height: 158px; }
.sweep-ba figure:first-child { transform: rotate(-3.2deg) translate(4px, -14px); } .sweep-ba figure:last-child { transform: rotate(2.4deg) translate(-8px, 16px); }
.sweep-ba figcaption { padding: 5px 0 7px; text-align: center; font: 400 15px/1 var(--display); color: #3b4a4c; }
.sweep-way { display: none; margin: 15px auto 0; width: 330px; } .play-end.sweep-on .sweep-way { display: block; }
.sweep-way i { position: relative; display: block; height: 7px; border-radius: 5px; background: rgba(255,255,255,0.15); overflow: hidden; } .sweep-way u { position: absolute; inset: 0 auto 0 0; border-radius: 5px; background: linear-gradient(90deg, #d9c58f, #7fd6a0 45%, #62cfe0); }
.sweep-way i::before, .sweep-way i::after { content: ''; position: absolute; z-index: 1; top: 0; bottom: 0; width: 2px; background: rgba(5,18,26,0.85); left: 33.2%; } .sweep-way i::after { left: 66.5%; }
.sweep-way span { display: block; margin-top: 7px; font-size: 13px; color: var(--ink); }
@media (max-width: 1000px) { .sweep-ba canvas { width: 176px; height: 118px; } }
`;

export class BigSweep {
  static World = SweepWorld;
  static meta = { id: 'sweep', name: 'Big sweep', tab: 'Sweep', short: 'Rubbish on a string',
    line: 'Touch rubbish and it follows you. Through the net to bank it. Dash through a tail to cut it',
    solo: 'Touch rubbish and it follows you. Bring it through the net. Mind the triggerfish',
    keys: '<b>Shift</b> dash', hold: 2.35 }; // (hold: seconds from the end to the card. The whole of finale() has to fit in there: nobody who wants another go is kept waiting)
  constructor(play) {
    this.play = play; const G = (this.game = play.game), S = G.scene;
    this.world = play.worlds.sweep || null; this.rubbish = rubbishOf(G); this.skiff = new Skiff(G); this.triggers = new Triggers(G); this.ring = new LightRing(S, '#8ff0dc', 6);
    this.hands = [0, 1].map((s) => ({ s, tail: [], at: Array.from({ length: W.most }, () => new THREE.Vector3()), trail: new Trail(), line: new TailLine(S, play.tint(s)), snarl: new Snarl(S), prev: new THREE.Vector3() }));
    this.items = []; this.cam = { pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 58, follow: 99, lambda: 99 };
    this.fakes = null; // (tests only: two turtles of cardboard, to play a hundred rounds in a minute)
    const st = document.createElement('style'); st.textContent = CSS; document.head.append(st);
    const E = play.endCard, fig = (w) => { const f = document.createElement('figure'), c = document.createElement('canvas'), t = document.createElement('figcaption'); c.width = 472; c.height = 316; t.textContent = w; f.append(c, t); return [f, c]; };
    this.ba = document.createElement('div'); this.ba.className = 'sweep-ba'; const [f0, c0] = fig('Before'), [f1, c1] = fig('Now'); this.ba.append(f0, f1); this.shots = [c0, c1]; E.prepend(this.ba);
    this.way = document.createElement('div'); this.way.className = 'sweep-way'; this.way.innerHTML = '<i><u></u></i><span></span>'; E.querySelector('.pe-cells').after(this.way);
  }
  T(s) { return this.fakes ? this.fakes[s] : this.play.turtle(s); }
  real(s) { return !this.fakes && s === this.play.me; }
  floor(x, z) { const g = groundHeight(x, z), R = this.game.reef; if (!R || !R.rockY) return g; const k = R.rockY(x, z); return k > g ? k : g; }

  // ---------------------------------------------------------------- setting out
  setup() {
    const { play } = this, G = this.game, r = play.random(1);
    this.solo = this.fakes ? this.fakes.length < 2 : !play.pair; this.local = this.fakes ? this.fakes.map((f, i) => i) : [play.me]; this.fin = null; this.t = -9;
    if (this.world) { this.world.held = this.world.busy = true; this.world.litterShown(false); this.world.show(true); }
    this.rubbish.show(true); this.skiff.show(true); this.skiff.reset(play.random(2)); this.triggers.stop();
    this.ring.place(W.at[0], W.at[1], W.radius + 2); this.ringK = 0;
    this.scatter();
    const q = W.nets[this.skiff.order[0]], a = Math.atan2(q[0], q[1]), flip = r() < 0.5 ? 1 : -1;
    for (const H of this.hands) {
      Object.assign(H, { score: 0, pieces: 0, longest: 0, cuts: 0, lost: 0, best: 0, tied: -9, v: 0, seen: -1, banks: [], bankSeq: 0, bankSeen: 0, dash: -9, didCut: false, wasDash: 0, half: 0, rattle: 0, warnT: 0, sentT: 0 });
      H.tail.length = 0; H.line.hide(); H.snarl.k = 0; H.snarl.mesh.visible = false;
      // (one on each side, as far from the net as each other)
      const b = a + (H.s ? 1 : -1) * flip * 1.75, x = W.at[0] + Math.sin(b) * 13, z = W.at[1] + Math.cos(b) * 13; H.home = [x, z, Math.atan2(W.at[0] + q[0] * 0.3 - x, W.at[1] + q[1] * 0.3 - z)];
    }
    for (const s of this.local) { const P = this.T(s), [x, z, yaw] = this.hands[s].home; P.placeAt(_a.set(x, groundHeight(x, z) + 3.4, z), yaw, 'swim'); P.vel.set(0, 0, 0); if (this.real(s)) { P.control = false; P.auto = NONE; P.canBreach = false; P.aimPitch = 0; } }
    for (const H of this.hands) { const T = this.T(H.s); H.trail.reset(_a.set(H.home[0], T ? T.pos.y : -8, H.home[1]), H.home[2]); if (T) H.prev.copy(T.pos); }
    this.looseSeq = 0; this.looseSeen = 0; this.batches = []; this.cutSeq = 0; this.cutSeen = [0, 0]; this.pending = []; this.roll = 0; this.kT = 0; this.lensK = 1; this.said = {}; this.hintK = false; this.lastTick = 99; this.sackN = 0; this.halfT = false; this.stats = { cuts: 0, knots: 0, bites: 0, boops: 0 };
    if (!this.fakes) { G.lookFree = true; play.endCard.classList.remove('sweep-two'); }
    this.bots = [this.bot(), this.bot()];
    this.place(1 / 60);
  }
  // every piece of the round, where and when: the same list in both windows
  scatter() {
    const { play } = this, seed = play.random(3), base = (seed() * 1e9) | 0, near = [], order = this.skiff.order; this.items.length = 0;
    const rocks = this.world ? [...this.world.rocks, ...this.world.stones] : [], n = W.start + Math.floor(W.last / W.every), rare = W.rare.map(([a, b]) => a + (b - a) * seed()), kinds = seed() < 0.5 ? RARE : [RARE[1], RARE[0], RARE[2]]; // (the gnome is always the last)
    for (let i = 0; i < n + 3; i++) {
      const r = mulberry32((base + i * 7919) >>> 0), odd = i >= n, born = odd ? rare[i - n] : i < W.start ? -99 : (i - W.start + 1) * W.every, net = W.nets[order[clamp(Math.floor(Math.max(0, born + 2) / W.stay), 0, 2)]];
      let x = 0, z = 0;
      for (let k = 0; k < 30; k++) {
        const a = r() * 6.2832, d = Math.sqrt(r()) * (odd ? 9 : W.radius - 1.2); x = Math.sin(a) * d; z = Math.cos(a) * d;
        if (Math.hypot(x - net[0], z - net[1]) < 5.5 || rocks.some((R) => R.balls.some((c) => Math.hypot(W.at[0] + x - c.x, W.at[1] + z - c.z) < c.r + 0.9))) continue;
        if (near.slice(-14).some((q) => Math.hypot(q[0] - x, q[1] - z) < 2.8)) continue;
        break;
      }
      near.push([x, z]); x += W.at[0]; z += W.at[1];
      const k = odd ? KIND[kinds[i - n]] : pick(r()), K = KINDS[k];
      this.items.push({ i, k, worth: K.worth || 0, odd, born, own: r(), tint: Math.floor(r() * 12), e: 0, st: LOOSE, by: -1, free: -9, t0: -9, sack: -1, bank: -9, grab: -9, s: 0, claim: -9,
        rest: new THREE.Vector3(x, this.floor(x, z) + lerp(W.low, W.high, r() ** 1.2), z), from: new THREE.Vector3(), vis: new THREE.Vector3(x, -999, z), shown: false });
    }
  }
  start() {
    this.game.lookFree = false; for (const s of this.local) { const P = this.T(s); P.control = true; }
    if (this.solo) this.triggers.start(0, (x, z) => this.floor(x, z));
  }
  worth(ids) { let w = tri(ids.length); for (const i of ids) w += this.items[i].worth; return w; }

  // ---------------------------------------------------------------- every frame
  update(dt, t) {
    const { play } = this, run = play.phase === 'run' && t < W.time, live = play.phase === 'run'; this.t = t;
    if (this.fin) { this.finale(dt); return; }
    const I = this.game.input; if (live && !this.fakes && (I.pressed.has('KeyE') || I.pressed.has('Mouse0'))) I.pressed.add('ShiftLeft');
    // (whoever has more to bring is the one the hoop turns to)
    let who = null, wd = 1e9; for (const H of this.hands) { const T = this.T(H.s); if (T && H.tail.length) { const d = T.pos.distanceTo(this.skiff.mid) - H.tail.length; if (d < wd) { wd = d; who = T.pos; } } }
    this.skiff.set(t, dt, who || (this.T(0) || this.game.player).pos);
    this.place(dt);
    if (run) for (const s of this.local) this.rules(s, dt);
    else if (live) for (const s of this.local) this.keepIn(s, dt);
    if (this.triggers.on && live) this.fishes(dt, t, run);
    if (!this.halfT && t >= W.time / 2) { this.halfT = true; for (const H of this.hands) H.half = H.score; }
    if (!this.fakes) { this.talk(dt, live); this.draw(dt, t); this.screen(dt, t, run); this.noise(dt, t); }
    // (a moment's grace: the other window's last haul may still be on its way)
    if (live && play.lead && t >= W.time + (play.pair ? 0.45 : 0.1)) this.finish();
  }
  finish() {
    const H = this.hands, a = H[0], b = H[1], two = !this.solo;
    const n0 = +(this.game.home && this.game.home.get('sweep.n')) || 0;
    this.play.finish({ win: two ? (a.score === b.score ? -1 : a.score > b.score ? 0 : 1) : null, s: [a.score, b.score], p: [a.pieces, b.pieces], long: [a.longest, b.longest], cuts: [a.cuts, b.cuts], lost: [a.lost, b.lost], half: [a.half, b.half], left: [a.tail.length, b.tail.length], best: [a.best, b.best], n0 });
  }

  // where everything is: the path each has swum, what hangs on it, what sinks, what tumbles
  place(dt) {
    const t = this.t;
    for (const H of this.hands) {
      const T = this.T(H.s); if (!T) continue;
      H.trail.push(T.pos);
      const sp = T.vel ? T.vel.length() : 6;
      for (let i = 0; i < H.tail.length; i++) {
        const it = this.items[H.tail[i]], want = slot(i); it.s = it.s ? damp(it.s, want, 9, dt) : want;
        H.trail.at(it.s, _a); _a.y -= sag(it.s) + 0.1 * Math.sin(t * 2.3 + it.own * 20); _a.x += 0.09 * Math.sin(t * 3.1 + it.own * 40) * Math.min(1, sp / 6); _a.y = Math.max(_a.y, groundHeight(_a.x, _a.z) + 0.35);
        const k = smoothstep(0, 1, (t - it.grab) / 0.34); it.vis.lerpVectors(it.from, _a, k); H.at[i].copy(it.vis);
      }
    }
    for (const it of this.items) {
      if (it.st === LOOSE) {
        const age = t - it.born; it.shown = age > 0; if (!it.shown) continue;
        if (it.t0 > -9) { const k = clamp((t - it.t0) / 0.9, 0, 1), e = 1 - (1 - k) ** 2.4; it.vis.lerpVectors(it.from, it.rest, e); it.vis.y += Math.sin(k * Math.PI) * 0.8; } else {
          const k = clamp(age / W.fall, 0, 1); it.vis.copy(it.rest); if (k < 1) { const e = 1 - (1 - k) ** 1.5; it.vis.y = lerp(-0.8, it.rest.y, e); it.vis.x += Math.sin(k * 9 + it.own * 9) * 0.9 * (1 - k); }
        }
        it.vis.y += 0.14 * Math.sin(t * 1.3 + it.own * 30);
      } else if (it.st === GONE && it.bank > -9) {
        // off the line, into the hoop, down into the sack
        const k = (t - it.bank) / 0.5; it.shown = k < 5 || it.sack >= 0; if (k < 0) continue;
        _b.copy(this.skiff.mid); if (it.sack >= 0) { const a = it.sack * 2.4, d = 0.28 * Math.sqrt(it.sack % 13) * 1.05; _c.set(Math.cos(a) * d, -W.hoop * 0.75 - 2.0 + Math.floor(it.sack / 7) * 0.42 + 0.12 * (it.sack % 3), Math.sin(a) * d * 0.8).applyQuaternion(this.skiff.net.quaternion).add(_b); } else _c.copy(_b);
        if (k < 1) it.vis.lerpVectors(it.from, _b, smoothstep(0, 1, k)); else it.vis.lerpVectors(_b, _c, Math.min(1, (k - 1) * 1.4));
        if (!it.rang && k > 0.8) { it.rang = true; this.plink(it); }
        if (it.sack >= 0 && this.skiff.full === 0) { it.sack = -1; it.shown = false; it.bank = -9; }
      } else it.shown = it.st === HELD;
    }
  }

  // ---------------------------------------------------------------- one turtle's part, in the window she is steered from
  keepIn(s, dt) {
    const P = this.T(s), over = this.fakes ? 0 : this.ring.hold(P, dt), lo = groundHeight(P.pos.x, P.pos.z) + 1.1; if (this.real(s)) this.outK = over;
    if (P.pos.y > W.roof) { P.vel.y = Math.min(P.vel.y, 0) - (P.pos.y - W.roof) * 9 * dt; P.pos.y = damp(P.pos.y, W.roof, 6, dt); } if (P.pos.y < lo) P.vel.y = Math.max(P.vel.y, 0);
  }
  rules(s, dt) {
    const H = this.hands[s], P = this.T(s), t = this.t, n = H.tail.length, tied = t < H.tied;
    this.keepIn(s, dt);
    P.mod = (1 - W.slower * n) * (tied ? W.tangled : 1); P.turnMod = tied ? 0.45 : 1; P.dashRest = W.dashRest + W.dashLoad * n;
    if (tied) { P.dashCD = Math.max(P.dashCD, 0.4); P.dashT = 0; if (P.spinT !== undefined && this.real(s)) P.roll = (P.roll || 0) + Math.sin(t * 9) * 0.05; }
    const fresh = P.dashT > H.wasDash + 0.3; if (fresh) { H.dash = t; H.didCut = false; if (!this.fakes) this.play.send('d', 1); } H.wasDash = P.dashT;
    P.forward(_f); _d.copy(P.pos).addScaledVector(_f, P.size * 0.36);
    // ---- a piece touched is a piece tied on
    if (!tied) for (const it of this.items) {
      if (it.st !== LOOSE || !it.shown || t < it.free) continue;
      const dx = it.vis.x - _d.x, dy = (it.vis.y - _d.y) * 0.8, dz = it.vis.z - _d.z, d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > W.pull * W.pull) continue;
      if (H.tail.length >= W.most) { if (d2 < 4 && this.real(s)) this.once('full', 'That is all you can pull', '', 6); continue; }
      if (d2 < W.touch * W.touch) this.take(s, it); else it.rest.addScaledVector(_a.copy(_d).sub(it.vis), dt * 1.3 * (it.t0 > -9 && t - it.t0 < 0.9 ? 0 : 1));
    }
    // ---- the net
    if (H.tail.length && !tied && this.skiff.open && this.inNet(P.pos)) this.bank(s);
    // ---- the other one's line
    if (!this.solo && (P.dashT > 0 || t - H.dash < 0.66) && !H.didCut && !tied) this.blade(s, P, H);
    H.prev.copy(P.pos);
    // (a dash at a line that did nothing says why)
    if (!this.solo && this.real(s)) { const V = this.hands[1 - s], on = t - H.dash < 0.66; if (on) { for (let j = 0; j < V.tail.length; j++) H.miss = Math.min(H.miss ?? 99, P.pos.distanceTo(V.at[j])); } else { if (H.miss < 4.5 && !H.didCut && !tied) this.once('miss', V.tail.length <= W.safe ? 'The first two cannot be cut' : 'Just past it', '', 1.5); H.miss = 99; } }
  }
  take(s, it) {
    const H = this.hands[s]; it.st = HELD; it.by = s; it.from.copy(it.vis); it.grab = this.t; it.claim = this.t; it.s = W.first;
    H.tail.unshift(it.i); H.longest = Math.max(H.longest, H.tail.length); H.v++; this.kT = 0; H.bump = 1;
    if (this.fakes) return;
    const A = this.game.audio, n = H.tail.length, S = this.game.particles;
    S.bubbles.burst(it.vis, 5, 0.9, 0.9, 0.13, undefined, 0.7);
    if (A.ready) { A.pluck(A.now, 392 * 2 ** ([0, 2, 4, 7, 9, 12, 14, 16, 19, 21][n - 1] / 12), 0.13); this.clink(0.3, 1); }
    if (it.odd) this.play.say(KINDS[it.k].name, 'good', 1300); else if (n === W.most) this.play.say('Ten. Now get it home', 'good', 1500);
  }
  // through the hoop, over its rim or into the net that hangs from it: whoever got that far has brought it home
  inNet(p) { const M = this.skiff.mid, y = p.y - M.y; return Math.hypot(p.x - M.x, p.z - M.z) < W.reach && y > -4.6 && y < W.hoop + 1; }
  bank(s) {
    const H = this.hands[s], ids = H.tail.slice(), w = this.worth(ids); H.tail.length = 0;
    H.score += w; H.pieces += ids.length; H.best = Math.max(H.best, w); H.banks.push([++H.bankSeq, w, ...ids]); if (H.banks.length > 3) H.banks.shift(); H.v++; this.kT = 0;
    this.stow(ids, H); if (this.fakes) return;
    // (a piece caught on the way through the hoop does not talk over the haul it came with)
    const sum = this.t - (this.bigAt ?? -9) < 2.2 ? (this.bigW += w) : 0, big = ids.length > 4; if (big) { this.bigAt = this.t; this.bigW = w; }
    this.play.say(big ? `${ids.length >= W.most ? 'A full line' : `${ids.length} pieces`}, ${w} points` : sum ? `${sum} points` : `+${w}`, big || sum ? 'gold' : 'good', big || sum ? 2000 : 1500);
    if (big) { this.game.rig.shake(0.12); const M = this.skiff.mid, B = this.game.particles.bubbles; for (let i = 0; i < 8 + ids.length * 5; i++) { const a = Math.random() * 6.283, q = 1.5 + Math.random() * 3; B.spawn(M.x + Math.cos(a) * 1.6, M.y + Math.sin(a) * 1.6, M.z, Math.cos(a) * q, Math.sin(a) * q + 1.2, (Math.random() - 0.5) * 3, 1.5 + Math.random(), 0.08 + 0.12 * Math.random()); } const A = this.game.audio; if (A.ready) [60, 64, 67, 72, 76].forEach((k, i) => A.pluck(A.now + 0.5 + i * 0.07, 440 * 2 ** ((k - 69) / 12), 0.18)); }
  }
  // (both windows: what was on the line goes into the sack)
  stow(ids, H) { ids.forEach((id, i) => { const it = this.items[id]; it.st = GONE; it.by = H.s; it.from.copy(it.vis); it.bank = this.t + i * 0.085; it.rang = false; it.note = i; it.sack = this.skiff.full < 26 ? this.skiff.full : -1; this.skiff.full++; }); }

  // her dash against the other one's line
  blade(s, P, H) {
    const V = this.hands[1 - s], Q = this.T(1 - s), n = V.tail.length; if (!Q || !n) return;
    _a.copy(H.prev); _b.copy(P.pos).addScaledVector(_f, P.size * 0.42);
    let best = -1, bd = 9; Q.forward ? Q.forward(_c) : _c.set(Math.sin(Q.yaw), 0, Math.cos(Q.yaw)); _d.copy(Q.pos).addScaledVector(_c, -Q.size * 0.36);
    for (let j = 0; j < n; j++) { const d = gapOf(_a, _b, _d, V.at[j], W.flat), lim = j < W.safe ? W.reachKnot : W.reachCut; if (d < lim && d - (j < W.safe ? 0 : 0.25) < bd) { bd = d; best = j; } _d.copy(V.at[j]); }
    if (best < 0 || n <= W.safe) return;
    // (straight for the knot: then it is the knot she meets. The line behind it is caught from further off, and always gave way first,
    // so that a dash at the other one's very tail had no risk in it)
    if (best >= W.safe) { _far.copy(P.pos).addScaledVector(_f, P.size * 0.42 + W.ahead); _d.copy(Q.pos).addScaledVector(_c, -Q.size * 0.36); let kd = 9; for (let j = 0; j < W.safe; j++) { kd = Math.min(kd, gapOf(_a, _far, _d, V.at[j], W.flat)); _d.copy(V.at[j]); } if (kd < W.reachKnot && gapOf(_a, _b, V.at[W.safe - 1], V.at[W.safe], W.flat) > kd) return; }
    const at = V.at[best]; if (this.skiff.calm(at)) { if (this.real(s)) this.once('calm', 'No cutting by the net', '', 5); return; }
    H.didCut = true;
    if (best < W.safe) { // the knot
      H.tied = this.t + W.tangle; H.v++; this.kT = 0; this.stats.knots++; P.vel.multiplyScalar(0.15); if (this.fakes) return;
      if (this.real(s)) { this.play.say('You hit the knot', 'bad', 1500); this.game.rig.shake(0.35); } this.boing(P.pos); V.line.shake = 1; return;
    }
    const id = V.tail[best], q = ++this.cutSeq; if (this.play.lead || this.fakes) { this.settle(s, 1 - s, id, q); return; }
    // (the lead has the last word: until it comes, the line only jumps)
    this.pending.push({ q, id, e: this.items[id].e, at: this.t, n: 0 }); this.play.send('c', [q, id, this.items[id].e]); this.snap(at, 0.8); V.line.shake = 1;
  }
  // ---------------------------------------------------------------- the lead: what is loose now, and where it comes to lie
  settle(c, v, id, q) {
    const V = this.hands[v], k = V.tail.indexOf(id); if (k < W.safe) return 0;
    const ids = V.tail.slice(k), L = []; for (const i of ids) { const it = this.items[i]; it.e++; this.spill(it); L.push(i, it.e, r10(it.from.x), r10(it.from.y), r10(it.from.z), r10(it.rest.x), r10(it.rest.y), r10(it.rest.z)); }
    const B = { q: ++this.looseSeq, c, v, t: this.t, L }; this.batches.push(B); if (this.batches.length > 4) this.batches.shift();
    this.loosen(B, true); this.play.send('l', [B.q, c, v, r10(B.t), ...L]); return ids.length;
  }
  spill(it) {
    const a = Math.random() * 6.2832, d = lerp(W.spill[0], W.spill[1], Math.random()); it.from.copy(it.vis); let x = it.vis.x + Math.sin(a) * d, z = it.vis.z + Math.cos(a) * d;
    const ox = x - W.at[0], oz = z - W.at[1], r = Math.hypot(ox, oz), R = W.radius - 1; if (r > R) { x = W.at[0] + (ox / r) * R; z = W.at[1] + (oz / r) * R; }
    if (this.world) for (const Q of this.world.rocks) for (const b of Q.balls) { const dx = x - b.x, dz = z - b.z, l = Math.hypot(dx, dz) || 1, m = b.r + 0.9; if (l < m) { x = b.x + (dx / l) * m; z = b.z + (dz / l) * m; } }
    const g = this.floor(x, z); it.rest.set(x, clamp(it.vis.y + (Math.random() - 0.4) * 1.6, g + W.low, g + W.high), z);
  }
  // the line is cut: what came off it is nobody's. mine: this window worked it out itself
  loosen(B, mine = false) {
    const V = this.hands[B.v], n = B.L.length / 8, t0 = Math.max(this.t - 0.4, B.t); this.looseSeen = Math.max(this.looseSeen, B.q); let got = 0;
    for (let i = 0; i < n; i++) {
      const [id, e, fx, fy, fz, x, y, z] = B.L.slice(i * 8, i * 8 + 8), it = this.items[id]; if (!it || (!mine && e <= it.e)) continue;
      if (it.st === GONE) { it.e = e; continue; } // (she had it in the net already: her word)
      if (!mine) { it.from.copy(it.st === HELD ? it.vis : _a.set(fx / 10, fy / 10, fz / 10)); it.rest.set(x / 10, y / 10, z / 10); }
      for (const H of this.hands) { const k = H.tail.indexOf(id); if (k >= 0) H.tail.splice(k, 1); }
      it.e = e; it.st = LOOSE; it.by = -1; it.t0 = t0; it.free = t0 + W.loose; it.s = 0; it.claim = -9; if (!got++) _c.copy(it.from);
    }
    if (B.c >= 0) { this.hands[B.c].cuts++; } V.lost += n; V.v++; this.kT = 0; this.stats.cuts++;
    if (this.fakes || !got) return;
    V.line.shake = 1; this.snap(_c, 1); const { play } = this;
    if (B.v === play.me) { play.say(B.c >= 0 ? `${play.name(B.c)} cut you. ${n} loose` : `Bitten off. ${n} loose`, 'bad', 1500); this.game.rig.shake(0.3); } else play.say(`Snip. ${n} loose`, 'good', 1400);
  }

  // ---------------------------------------------------------------- the two windows
  // her own word on her own tail: at once when it changes, and a few times a second in case one was lost
  talk(dt, live) {
    const { play } = this; if (!play.pair || !live) return;
    for (const p of this.pending) if (this.t - p.at > 0.5 && p.n < 6) { p.at = this.t; p.n++; play.send('c', [p.q, p.id, p.e]); }
    if ((this.kT -= dt) > 0) return; this.kT = 0.2;
    const H = this.hands[play.me], h = []; for (const i of H.tail) h.push(i, this.items[i].e);
    play.send('k', { v: H.v, s: [H.score, H.pieces, H.longest, H.best, r10(H.tied)], h, b: H.banks });
  }
  on(k, d, from) {
    const s = 1 - this.play.me, H = this.hands[s]; if (this.fin) return;
    if (k === 'd') { H.dash = this.t; return; }
    if (k === 'c') { if (this.play.lead && d[0] > this.cutSeen[s]) { this.cutSeen[s] = d[0]; const it = this.items[d[1]]; if (it && it.e === d[2]) this.settle(s, this.play.me, d[1], d[0]); } return; }
    if (k === 'l') { this.heard({ q: d[0], c: d[1], v: d[2], t: d[3] / 10, L: d.slice(4) }); return; }
    if (k !== 'k' || !d || d.v < H.seen) return;
    H.seen = d.v; const was = H.tied; [H.score, H.pieces, H.longest, H.best] = d.s; H.tied = d.s[4] / 10; if (H.tied > was + 1 && H.tied > this.t) { const T = this.T(s); if (T) this.boing(T.pos); this.hands[this.play.me].line.shake = 1; this.play.say(`${this.play.name(s)} hit the knot`, 'good', 1500); }
    // ---- what it has brought in
    for (const [q, w, ...ids] of d.b) if (q > H.bankSeen) {
      H.bankSeen = q; const L = ids.filter((i) => { const it = this.items[i]; return it && !(it.st === HELD && it.by !== s) && it.st !== GONE; });
      for (const i of L) { const j = H.tail.indexOf(i); if (j >= 0) H.tail.splice(j, 1); } this.stow(L, H); if (ids.length > 4) this.play.say(`${this.play.name(s)} banks ${w}`, 'bad', 1300);
    }
    // ---- what is on its tail. A piece both have reached for is the lead's
    const mine = this.hands[this.play.me], now = [];
    for (let j = 0; j < d.h.length; j += 2) {
      const it = this.items[d.h[j]], e = d.h[j + 1]; if (!it || e < it.e || it.st === GONE) continue;
      if (it.st === HELD && it.by === this.play.me) { if (this.play.lead) continue; const q = mine.tail.indexOf(it.i); if (q >= 0) { mine.tail.splice(q, 1); mine.v++; } }
      if (it.st !== HELD || it.by !== s) { it.from.copy(it.vis); it.grab = this.t; it.s = W.first; const T = this.T(s); if (T && !this.fakes) this.clink(0.2, this.far(T.pos)); }
      it.e = e; it.st = HELD; it.by = s; now.push(it.i);
    }
    for (const i of H.tail) if (!now.includes(i)) { const it = this.items[i]; if (it.st === HELD && it.by === s) { it.st = GONE; it.bank = -9; it.shown = false; } } // (it is not on its tail and not in the net: the lead's stream will say where it is)
    H.tail.length = 0; for (const i of now) H.tail.push(i);
  }
  heard(B) { if (B.q <= this.looseSeen) return; this.pending.length = 0; this.loosen(B); }
  // the lead's word on what is loose: the last cuts, and all the pieces that ever moved, a few at a time (a window that was gone for a while catches up in two seconds)
  pack() {
    const L = this.batches.filter((B) => this.t - B.t < 2).map((B) => [B.q, B.c, B.v, r10(B.t), ...B.L]), r = [];
    for (let k = 0; k < this.items.length && r.length < 24; k++) { const it = this.items[this.roll = (this.roll + 1) % this.items.length]; if (it.e || it.st) r.push(it.i, it.e, it.st, it.by, r10(it.rest.x), r10(it.rest.y), r10(it.rest.z), it.st === LOOSE ? r10(it.free) : 0); }
    return { l: L, r, c: this.cutSeen[1 - this.play.me] };
  }
  apply(d) {
    for (const b of d.l) this.heard({ q: b[0], c: b[1], v: b[2], t: b[3] / 10, L: b.slice(4) });
    this.pending = this.pending.filter((p) => p.q > d.c);
    const me = this.play.me, H = this.hands[me];
    for (let k = 0; k < d.r.length; k += 8) {
      const [id, e, st, by, x, y, z, free] = d.r.slice(k, k + 8), it = this.items[id]; if (!it || e < it.e) continue;
      const mine = it.st === HELD && it.by === me;
      if (e === it.e && (st === it.st || (mine && (st === LOOSE || by === me)) || (it.st === GONE && it.by === me))) continue; // (what she has just taken, the lead may not know yet)
      if (mine) { const q = H.tail.indexOf(id); if (q >= 0) { H.tail.splice(q, 1); H.v++; } }
      it.e = e; if (st === LOOSE) { it.st = LOOSE; it.by = -1; it.rest.set(x / 10, y / 10, z / 10); it.free = free / 10; it.t0 = -9; it.from.copy(it.rest); it.born = Math.min(it.born, this.t - W.fall); } else if (st === GONE && it.st !== GONE) { it.st = GONE; it.by = by; it.bank = -9; it.shown = false; const O = this.hands[1 - me], q = O.tail.indexOf(id); if (q >= 0) O.tail.splice(q, 1); }
    }
  }
  // her partner has gone: what was on that tail comes loose, and the triggerfish have noticed
  alone(was) {
    const O = this.hands[1 - was]; for (const i of O.tail) { const it = this.items[i]; it.e++; this.spill(it); it.st = LOOSE; it.by = -1; it.t0 = this.t; it.free = this.t + W.loose; } O.tail.length = 0; O.line.hide(); O.snarl.mesh.visible = false;
    if (was === 1) { const [a, b] = this.hands, keep = ['tail', 'at', 'trail', 'prev', 'score', 'pieces', 'longest', 'cuts', 'lost', 'best', 'tied', 'dash', 'didCut', 'wasDash', 'half', 'banks', 'bankSeq', 'home']; for (const k of keep) [a[k], b[k]] = [b[k], a[k]]; for (const it of this.items) if (it.by >= 0) it.by = 1 - it.by; b.line.hide(); b.snarl.mesh.visible = false; }
    this.solo = true; this.left = this.play.phase === 'run'; this.local = [0]; this.pending.length = 0; this.play.pin(2, null); if (this.play.phase === 'run') this.triggers.start(Math.max(0, this.t), (x, z) => this.floor(x, z));
  }

  // ---------------------------------------------------------------- alone: the triggerfish
  fishes(dt, t, run) {
    const { play } = this, H = this.hands[play.me], P = this.T(play.me), S = (this.S ||= { floor: (x, z) => this.floor(x, z), calm: (p) => this.skiff.calm(p, W.shy),
      warn: (f) => { this.clack(f.pos); this.once('trig', 'It wants your tail', 'bad', 25); },
      bite: (f, i) => { const V = this.hands[play.me], id = V.tail[i]; if (id === undefined || i < W.safe) return; this.stats.bites++; this.settle(-1, play.me, id, 0); const it = this.items[id]; it.st = HELD; it.by = 5; f.has = id; },
      drop: (f) => { const it = this.items[f.has]; f.has = -1; if (!it) return; it.e++; this.spill(it); it.st = LOOSE; it.by = -1; it.t0 = this.t; it.free = this.t + 0.3; },
      keep: (f) => { const it = this.items[f.has]; f.has = -1; if (it) { it.st = GONE; it.by = 5; it.bank = -9; it.shown = false; } },
      booped: (f) => { this.stats.boops++; if (this.fakes) return; play.say('Boop', 'good', 900); this.boing(f.pos); this.game.particles.bubbles.burst(f.pos, 14, 2.4, 1, 0.2, undefined, 0.6); this.game.rig.shake(0.12); },
      balked: () => this.once('balk', 'It will not come near the net', 'good', 40) });
    S.t = t; S.P = P; S.n = H.tail.length; S.at = H.at; S.dash = P.dashT > 0; S.quiet = !run; this.triggers.update(dt, S);
    for (const f of this.triggers.list) if (f.has >= 0) { const it = this.items[f.has]; this.triggers.mouth(f, it.vis); it.shown = true; it.rest.copy(it.vis); }
  }

  // ---------------------------------------------------------------- what is seen
  draw(dt, t) {
    const { play } = this, R = this.rubbish, G = this.game, me = play.me, time = G.time; R.begin(false);
    for (const it of this.items) {
      if (!it.shown) continue;
      const o = it.own, held = it.st === HELD, tum = it.st === LOOSE && t - it.t0 < 0.9 ? (0.9 - (t - it.t0)) * 9 : 0;
      if (held) _e.set(0.5 * Math.sin(time * 2.6 + o * 30), o * 6 + 0.6 * Math.sin(time * 1.7 + o * 20), 0.5 * Math.sin(time * 2.1 + o * 50)); else _e.set(0.35 * Math.sin(time * 0.7 + o * 30) + (KINDS[it.k].lie || 0) * 0.45 + tum, o * 6 + time * (0.25 + o * 0.3), 0.3 * Math.sin(time * 0.55 + o * 50) + tum * 0.7);
      R.put(it.k, it.vis, _q.setFromEuler(_e), (it.odd ? 1.35 : 1.12) * (it.st === GONE && t - it.bank > 0.5 ? 0.85 : 1), it.tint, o);
      // (a glint now and then: that is what says it can be taken)
      if (it.st === LOOSE && t > it.free && Math.random() < dt * (it.odd ? 7 : 0.75)) G.particles.glow.spawn(it.vis.x + (Math.random() - 0.5) * 0.7, it.vis.y + (Math.random() - 0.2) * 0.6, it.vis.z + (Math.random() - 0.5) * 0.7, 0, 0.12, 0, 0.8, it.odd ? 0.2 : 0.13, GLINT);
      if (it.st === LOOSE && it.born > 0 && t - it.born < W.fall && Math.random() < dt * 14) G.particles.bubbles.spawn(it.vis.x, it.vis.y + 0.3, it.vis.z, 0, 1.4, 0, 1, 0.1);
    }
    R.end();
    for (const H of this.hands) {
      const T = this.T(H.s), n = T ? H.tail.length : 0, open = n > W.safe && !this.skiff.calm(H.at[n - 1]); let near = false;
      if (H.s === me && open) { const Q = this.solo ? null : this.T(1 - me); if (Q) { for (let i = W.safe; i < n; i += 2) if (Q.pos.distanceTo(H.at[i]) < 9 && t - this.hands[1 - me].dash > 2) near = true; } else near = this.triggers.list.some((f) => f.state === 'go'); }
      if (T) H.line.draw(dt, time, T, H.trail, H.at, n, open, near); else H.line.hide(); H.near = near;
      if (T && (!this.solo || H.s === me)) H.snarl.draw(dt, T, t < H.tied, time);
    }
    this.ringK = damp(this.ringK, 0.35 + 0.8 * Math.min(1, (this.outK || 0) + smoothstep(W.radius - 5, W.radius + 1, Math.hypot(play.P.pos.x - W.at[0], play.P.pos.z - W.at[1]))), 4, dt); this.ring.show(this.ringK);
    if (this.skiff.going && Math.random() < dt * 40) { const b = this.skiff.boat.position, a = this.skiff.course; G.particles.bubbles.spawn(b.x - Math.sin(a) * 9 + (Math.random() - 0.5), -1.2, b.z - Math.cos(a) * 9 + (Math.random() - 0.5), 0, -0.6, 0, 1.4, 0.3); }
  }
  screen(dt, t, run) {
    const { play } = this, G = this.game, me = play.me, H = this.hands[me], P = play.P, n = H.tail.length, K = this.skiff;
    const s = (i) => ({ v: String(this.hands[i].score), k: null, hot: this.hands[i].tail.length > 5 }), left = Math.max(0, Math.ceil(W.time - Math.max(0, t)));
    play.score(s(0), this.solo ? null : s(1), `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`);
    // ---- the marks: the net, where it goes next, the other one's haul, her own
    _a.copy(K.mid); { const c = G.camera, q = _b.copy(_a).setY(_a.y + W.hoop + 0.6).project(c); if (q.z < 1 && q.y < 0.62) _a.y += W.hoop + 0.6; } // (over the hoop, or in it while the top of it is out of the picture)
    play.pin(0, t < W.time ? _a : null, K.open ? (n > 0 ? 'Bring it here' : t < 6 ? 'The net' : '') : 'Moving', '#ffe9b4');
    play.pin(1, K.sign && run ? K.nextAt : null, `The net moves here in ${Math.max(1, Math.ceil(K.soon))}`, '#ffb066');
    if (!this.solo) { const V = this.hands[1 - me], Q = this.T(1 - me), m = V.tail.length; if (Q) { _b.copy(m > 1 ? V.at[Math.floor(m / 2)] : Q.pos); _b.y += 0.9; } play.pin(2, Q ? _b : null, m ? `${many(m)}, ${this.worth(V.tail)}` : play.name(1 - me), play.tint(1 - me)); const E = play.pins[2]; if (E) { E.el.classList.add('sweep-them'); E.el.classList.toggle('fat', m > 5); } }
    if (n) { _c.copy(H.at[0]); _c.y += 0.55; } play.pin(3, n && !this.fin ? _c : null, n ? `${n === W.most ? 'Full' : many(n)}, ${this.worth(H.tail)}` : '', play.tint(me));
    const E = play.pins[3].el; E.classList.toggle('sweep-mine', n > 0 && !this.fin); E.classList.toggle('fat', n > 6); if (H.bump) { H.bump = 0; E.classList.remove('bump'); void E.offsetWidth; E.classList.add('bump'); }
    const odd = run ? this.items.find((i) => i.odd && i.st === LOOSE && i.shown && t - i.born < 14) : null; if (odd) { _d.copy(odd.vis); _d.y += 0.8; if (this.oddSaid !== odd.i) { this.oddSaid = odd.i; const A = G.audio; if (A.ready) [880, 1174.7, 1568].forEach((f, i) => A.pluck(A.now + i * 0.07, f, 0.13)); A.splash && A.splash(0.4); } } play.pin(4, odd ? _d : null, odd ? `${KINDS[odd.k].name}, +${odd.worth}` : '', GOLD);
    // ---- greed: the lens draws back as it grows
    this.lensK = damp(this.lensK, 1 + W.lens * n, 2.2, dt); G.rig.distScale = this.lensK;
    // ---- the key lights up when a dash from here would go through the line
    let can = false; if (run && !this.solo && P.dashCD <= 0 && t > H.tied) { const V = this.hands[1 - me], m = V.tail.length; if (m > W.safe && !K.calm(V.at[m - 1])) { P.forward(_f); _a.copy(P.pos); _b.copy(P.pos).addScaledVector(_f, 8.5); for (let j = W.safe; j < m && !can; j++) can = gapOf(_a, _b, V.at[j - 1], V.at[j], W.flat) < W.reachCut + 0.3; } }
    if (run && this.solo && P.dashCD <= 0) can = this.triggers.list.some((f) => (f.state === 'go' || f.state === 'carry') && f.pos.distanceTo(P.pos) < 5);
    if (can !== this.hintK) { this.hintK = can; if (can && G.audio.ready) G.audio.pluck(G.audio.now, 987.8, 0.06); } play.keyHint(can ? (this.solo ? '<b>Shift</b> Dash at it' : '<b>Shift</b> Cut it') : '');
    // ---- a word when it matters
    if (run && K.soon < W.sign && this.said.move !== K.idx) { this.said.move = K.idx; play.say('The net is moving on', '', 1600); const A = G.audio; if (A.ready) [523, 659].forEach((f, i) => A.tone(A.now + i * 0.16, 'square', f / 2, f / 2, 0.13, 0.05)); }
    if (run && left <= 10 && this.lastTick !== left) { if (this.lastTick > 10) play.say(n ? 'Ten seconds. Bring it home' : 'Ten seconds', 'bad', 1600); this.lastTick = left; if (left <= 5 && left > 0) play.tick(left); else G.audio.heartbeat && G.audio.heartbeat(); }
  }
  // the same few words not more than once in so many seconds
  once(k, text, kind, sec) { if (this.fakes || this.t - (this.said[k] ?? -99) < sec) return; this.said[k] = this.t; this.play.say(text, kind, 1400); }

  // ---------------------------------------------------------------- what is heard
  far(p) { return clamp(1 - p.distanceTo(this.play.P.pos) / 38, 0, 1); }
  clink(v, k) { const A = this.game.audio; if (!A.ready || k <= 0.02) return; const t = A.now, f = 1500 + Math.random() * 1900; A.tone(t, 'triangle', f, f * 0.94, 0.06, v * k * 0.16); A.noiseHit(t, 0.05, 'bandpass', 3600, 2400, v * k * 0.3, 5); }
  snap(p, v) { const A = this.game.audio, k = this.far(p) * v; this.game.particles.bubbles.burst(p, 12, 2.6, 0.9, 0.16, undefined, 0.5); this.game.particles.glow.burst(p, 10, 3, 0.4, 0.14, GLINT); if (!A.ready || k <= 0) return; const t = A.now; A.noiseHit(t, 0.07, 'highpass', 3200, 1800, 0.55 * k); A.tone(t, 'triangle', 760, 96, 0.34, 0.3 * k); A.tone(t + 0.02, 'sine', 392, 61, 0.5, 0.26 * k); for (let i = 0; i < 7; i++) { const f = 1300 + Math.random() * 2200, q = t + 0.1 + i * 0.07 + Math.random() * 0.04; A.tone(q, 'triangle', f, f * 0.9, 0.07, 0.07 * k * (1 - i / 9)); } }
  boing(p) { const A = this.game.audio, k = this.far(p); if (!A.ready) return; const t = A.now; for (let i = 0; i < 5; i++) A.tone(t + i * 0.09, 'triangle', 170 + (i % 2) * 90, 300 - (i % 2) * 110, 0.1, 0.2 * k * (1 - i / 6)); A.noiseHit(t, 0.4, 'bandpass', 500, 220, 0.25 * k, 2); }
  clack(p) { const A = this.game.audio, k = 0.4 + 0.6 * this.far(p); if (!A.ready || this.fakes) return; const t = A.now; for (let i = 0; i < 6; i++) { A.noiseHit(t + i * 0.085, 0.03, 'bandpass', 1900, 1500, 0.5 * k, 6); A.tone(t + i * 0.085, 'square', 210, 150, 0.03, 0.09 * k); } }
  plink(it) { const A = this.game.audio; if (!A.ready || this.fakes) return; const k = 0.3 + 0.7 * this.far(this.skiff.mid); A.pluck(A.now, 523.25 * 2 ** ([0, 2, 4, 7, 9, 12, 14, 16, 19, 24][Math.min(9, it.note)] / 12), 0.15 * k); this.clink(0.4, k); this.game.particles.bubbles.burst(this.skiff.mid, 3, 1.4, 0.8, 0.12, undefined, 0.8); }
  // a long tail is a loud one
  noise(dt, t) {
    for (const H of this.hands) { const T = this.T(H.s), n = H.tail.length; if (!T || n < 2) continue; const sp = T.vel ? T.vel.length() : 5; if ((H.rattle -= dt * (0.35 + n * 0.42) * Math.min(1.6, sp / 6)) <= 0) { H.rattle = 0.45 + Math.random() * 0.65; this.clink(0.1 + 0.035 * n, H.s === this.play.me ? 0.8 : this.far(H.at[n - 1])); } }
    if (this.skiff.going && (this.motor = (this.motor || 0) - dt) <= 0) { this.motor = 0.085; const A = this.game.audio; if (A.ready) A.tone(A.now, 'sawtooth', 74, 66, 0.1, 0.05 + 0.1 * this.far(this.skiff.mid)); }
  }

  // ---------------------------------------------------------------- the end: the net goes up, and the lens goes where the whole stretch can be seen
  over(res) {
    const { play } = this, add = res.p[0] + res.p[1], n1 = res.n0 + add, fresh = stageOf(n1) > stageOf(res.n0), H = this.game.home;
    this.fin = { t: 0, res, n1, add, fresh, step: 0 };
    if (H && add) H.once(`sweep:${play.seed}.${play.n}`, (h) => h.add('sweep.n', add));
    const P = play.P; P.control = false; P.auto = NONE; P.mod = 1; for (let i = 0; i < 5; i++) play.pin(i, null); this.plain();
    const me = play.me, left = res.left[me]; play.say(left > 3 ? `Still ${left} on the line` : 'Net up', left > 3 ? 'bad' : '', 900);
  }
  finale(dt) {
    const F = this.fin, { play } = this, G = this.game, w = this.world, T = (F.t += dt), C = this.cam, P = play.P, CUT = 0.55;
    if (F.step === 0) { this.t = W.time + T; this.skiff.set(this.t, dt, null); this.place(dt); this.draw(dt, this.t); if (T < CUT) return; F.step = 1; this.clearField(); if (w) { w.busy = false; w.to(grown(F.res.n0), 0); w.litterShown(true); } }
    const x = W.at[0], z = W.at[1], y = W.bed, e = Math.min(5, T - CUT); C.pos.set(x - 0.6 + e * 0.2, y + 6.7, z + 22.5 - e * 0.3); C.look.set(x, y + 1.6, z);
    if (G.rig.override !== C) { G.rig.override = C; G.rig.blend = 1; G.rig.pos.copy(C.pos); G.rig.look.copy(C.look); G.rig.fov = C.fov; G.rig.distScale = 1; } G.rig.blend = 1;
    // the two of them hang there and look at it
    const sd = play.pair ? (play.me ? 1 : -1) : 0; P.mode = 'swim'; P.pos.set(x + 2.2 + sd * 1.7, y + 5.3 + 0.12 * Math.sin(T * 1.4 + sd), z + 13); P.vel.set(0, 0, 0); P.yaw = P.aimYaw = Math.PI + sd * 0.12; P.pitch = P.aimPitch = -0.12; P.roll = 0.05 * Math.sin(T + sd);
    if (F.fresh && F.step === 1 && T > 0.8) { F.step = 2; this.grab(0); }
    if (F.step < 3 && T > 0.85) { F.step = 3; if (w) w.to(grown(F.n1), F.fresh ? 1.2 : 0.9); if (F.fresh) { play.say(STAGE[stageOf(F.n1)], 'good', 1800); const A = G.audio; if (A.ready) [55, 62, 67, 71, 74, 79].forEach((k, i) => A.pluck(A.now + i * 0.17, 440 * 2 ** ((k - 69) / 12), 0.2)); } }
    if (F.step === 3 && T > (F.fresh ? 2.15 : 1.9)) { F.step = 4; if (F.fresh) this.grab(1); play.snap(F.fresh ? `The stretch: ${STAGE[stageOf(F.n1)].toLowerCase()}` : F.res.win == null ? `${F.res.p[0]} pieces off the reef` : `${F.add} pieces off the reef between them`); }
  }
  // the marks are everybody's: ours look like themselves again
  plain() { for (const p of this.play.pins) if (p) p.el.classList.remove('sweep-mine', 'sweep-them', 'fat', 'bump'); }
  // (right after this frame is drawn, while the picture is still there)
  grab(i) { const c = this.shots[i], g = c.getContext('2d'), src = this.game.renderer.domElement; Promise.resolve().then(() => { const k = Math.max(c.width / src.width, c.height / src.height), w = src.width * k, h = src.height * k; g.drawImage(src, (c.width - w) / 2, (c.height - h) / 2, w, h); }); }
  clearField() { this.skiff.show(false); this.triggers.stop(); this.ring.show(0); this.rubbish.begin(false); this.rubbish.end(); for (const H of this.hands) { H.tail.length = 0; H.line.hide(); H.snarl.mesh.visible = false; } for (const it of this.items) it.shown = false; }

  card(res) {
    const { play } = this, E = play.endCard, F = this.fin || { n1: res.n0, fresh: false }, n = F.n1, s = stageOf(n), U = this.way;
    E.classList.add('sweep-on'); E.classList.toggle('sweep-two', F.fresh);
    U.querySelector('u').style.width = `${Math.min(100, (n / (3 * W.per)) * 100)}%`; U.querySelector('span').textContent = F.fresh ? `${STAGE[s]}. It stays that way` : s >= 4 ? `${n} pieces off this reef so far` : `${s * W.per - n} more pieces until ${['', 'the grass comes back', 'the small fish move in', 'everybody is home again'][s] || 'something comes back'}`;
    if (res.win == null) {
      if (this.left) return { title: `${res.s[0]} points`, sub: 'Finished for the both of you', cells: [[res.p[0], 'pieces off the reef'], [res.long[0], 'longest tail']] };
      const b = play.record('sweep', res.s[0]);
      return { title: b.fresh && b.was ? 'Your best haul yet' : `${res.s[0]} points`, sub: res.left[0] > 3 ? `With ${res.left[0]} still on the line when the net went up` : b.fresh ? (b.was ? `${res.s[0]}. It was ${b.was}` : 'A haul to beat') : `Your best is ${b.best}`, cells: [[res.p[0], 'pieces off the reef'], [res.long[0], 'longest tail'], [res.lost[0], 'bitten off']] };
    }
    const w = res.win, l = 1 - w, a = play.name(0), b = play.name(1), c = res.cuts, top = c[0] === c[1] ? -1 : c[0] > c[1] ? 0 : 1, times = (k) => (k === 1 ? 'once' : k === 2 ? 'twice' : `${k} times`);
    const sub = w >= 0 && res.left[l] > 3 ? `${play.name(l)} still had ${res.left[l]} on the line when the net went up` : top >= 0 ? `${play.name(top)} cut ${play.name(1 - top)} loose ${times(c[top])}` : c[0] ? `You cut each other loose ${times(c[0])} each` : 'Not one line was cut. How civil';
    return { title: w === -1 ? 'Dead even' : `${play.name(w)} wins`, sub, cells: [[res.s[0], a, 0], [res.s[1], b, 1], [Math.max(...res.long), 'longest tail'], [res.p[0] + res.p[1], 'pieces off the reef']] };
  }
  stop() {
    const G = this.game, w = this.world, got = this.hands[0].pieces + this.hands[1].pieces;
    // (alone and off in the middle of it: what was brought in was brought in)
    if (this.solo && !this.fakes && !this.fin && got && G.home) G.home.once(`sweep:${this.play.seed}.${this.play.n}`, (h) => h.add('sweep.n', got));
    this.clearField(); this.fin = null; this.left = false; G.lookFree = false; const P = this.play.P; P.canBreach = true; P.auto = { forward: false }; P.roll = 0;
    this.play.endCard.classList.remove('sweep-two', 'sweep-on'); this.plain();
    if (w) { w.held = w.busy = false; w.litterShown(true); w.to(grown(+(G.home && G.home.get('sweep.n')) || 0), 0); w.wrote = -1; }
  }

  // ---------------------------------------------------------------- a crude player, for the tests: greedy to its own degree, a little late, not quite straight
  bot() { const R = Math.random; return { greed: 4 + Math.floor(R() * 6.9), mean: 0.25 + 0.75 * R(), aim: 0.05 + 0.13 * R(), react: 0.15 + 0.25 * R(), ph: R() * 9, goal: -1, think: 0, saw: 0, brave: R() }; }
  robot(dt) { if (this.play.phase === 'run' && !this.fin) for (const s of this.local) this.play1(s, dt); }
  play1(s, dt) {
    const P = this.T(s), H = this.hands[s], B = this.bots[s], t = this.t, K = this.skiff, I = this.fakes ? P.input : this.game.input, n = H.tail.length, left = W.time - t; if (!P) return;
    I.keys.add('KeyW'); let dash = false; const net = K.sign && K.soon < P.pos.distanceTo(K.mid) / 7 ? K.nextAt : K.open || K.idx === 0 ? K.mid : _c.copy(K.mid).setY(K.floor(K.idx)), home = P.pos.distanceTo(net) / (7.6 * (1 - W.slower * n)) + 1.4;
    // ---- home with it: when it is long enough for her taste, when time is short, or when somebody is after it
    const go = n && (n >= B.greed || left < home + 1.5 + 2 * B.brave || (n > 2 && P.pos.distanceTo(net) < 7));
    let to = null;
    if (go) to = net; else {
      // ---- the other one's line, if it is worth it
      const Q = this.solo ? null : this.T(1 - s), V = this.hands[1 - s], m = V.tail.length;
      if (Q && m > W.safe + 1 && !K.calm(V.at[m - 1]) && P.dashCD < 0.8) { const j = Math.min(m - 1, W.safe + Math.floor((m - W.safe) * 0.4)), d = P.pos.distanceTo(V.at[j]); if (d < 9 + 13 * B.mean) { to = _a.copy(V.at[Math.max(0, j - 1)]); if (P.dashCD <= 0 && t > H.tied) { P.forward(_f); _b.copy(P.pos).addScaledVector(_f, 7.5); let hit = 9; for (let q = W.safe; q < m; q++) hit = Math.min(hit, gapOf(P.pos, _b, V.at[q - 1], V.at[q], W.flat)); if (hit < 1.1) { if ((B.saw += dt) > B.react) { dash = true; B.saw = 0; } } else B.saw = 0; } } }
      if (this.solo) for (const f of this.triggers.list) if (f.state === 'go' && f.pos.distanceTo(P.pos) < 6 && P.dashCD <= 0 && B.mean > 0.5) { to = f.pos; P.forward(_f); if (_f.dot(_b.copy(f.pos).sub(P.pos).normalize()) > 0.8) dash = true; }
      if (!to) { // ---- the nearest piece, by way of where she is pointing
        let best = 1e9; P.forward(_f); for (const it of this.items) { if (it.st !== LOOSE || !it.shown || it.vis.y > W.roof + 1) continue; _b.copy(it.vis).sub(P.pos); const d = _b.length(), c = _b.dot(_f) / Math.max(d, 0.1), q = d * (1.45 - 0.45 * c) - (it.odd ? 9 : 0) - (it.i === B.goal ? 1.5 : 0); if (q < best) { best = q; to = it.vis; B.next = it.i; } } B.goal = B.next;
      }
    }
    if (!to) to = K.mid; _b.copy(to).sub(P.pos); const d = _b.length();
    // (round the boulders, not into them)
    if (this.world) for (const R of this.world.rocks) for (const c of R.balls) { const dx = c.x - P.pos.x, dz = c.z - P.pos.z, l = Math.hypot(dx, dz), u = (dx * _b.x + dz * _b.z) / Math.max(0.1, Math.hypot(_b.x, _b.z)); if (P.pos.y < R.y + R.h + 1.4 && u > 0 && u < Math.min(7, d) && l < c.r + 7) { const px = dx - (_b.x / d) * u, pz = dz - (_b.z / d) * u, q = Math.hypot(px, pz); if (q < c.r + 1.5) { const g = ((c.r + 1.5 - q) / Math.max(0.3, q)) * 1.4; _b.x -= px * g; _b.z -= pz * g; _b.y += 1.2; } } }
    const yaw = Math.atan2(_b.x, _b.z) + B.aim * Math.sin(t * 1.9 + B.ph), pit = clamp(Math.atan2(_b.y, Math.hypot(_b.x, _b.z)), -0.95, 0.95) + 0.5 * B.aim * Math.sin(t * 2.7 + B.ph);
    P.aimYaw = P.yaw + damp(wrapAngle(P.aimYaw - P.yaw), clamp(wrapAngle(yaw - P.yaw), -1.1, 1.1), 10, dt); P.aimPitch = damp(P.aimPitch, pit, 8, dt);
    if (dash) I.pressed.add('ShiftLeft');
  }
}
