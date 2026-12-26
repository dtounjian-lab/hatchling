// The tooth beds off Venice. The biggest tooth wins.
//
//   to find     swim low over the gravel: something glints. E held fans the sand away, a second for a small one, four for a big one, so
//               how long it takes is the first thing anybody knows about it
//   to carry    one, in the beak. A bigger one takes its place by itself, a smaller one goes over the shoulder
//   to know     she sees her own. Of the other one's she sees only that there is one, until they have been in her beak or she takes her one look (Q)
//   to swap     a dash into the other one, and both beaks let go: each has what the other had. Then three seconds of peace
//   the end     the last ten seconds nobody digs. Then both teeth on a slate beside a hand, the smaller first
//   alone       sixty seconds against her own biggest, and a stingray under one of the good ones
//
// The rules are in ../teeth-rules.js (the lead's window goes by them, the other one follows), the ground in ../teeth-bed.js, what moves in
// ../teeth-things.js, the slate in ../teeth-show.js, every number in ../tune.js.
import * as THREE from 'three';
import { clamp, damp, lerp, smoothstep, wrapAngle } from '../../core/util.js';
import { toothGeometry, toothMaterial, toothTint } from '../../album/tooth.js';
import { swimSolo, M } from '../../creatures/sealife.js';
import { LightRing } from '../kit.js';
import { TEETH as K } from '../tune.js';
import { Beds, KINDS, layOut, inches, digFor, nearest, canReach, bendTo, toBody, paceOf, makeBot, think } from '../teeth-rules.js';
import { seaSize } from '../teeth-kinds.js';
import { ToothBed } from '../teeth-bed.js';
import { ToothPool, Glints, Silt } from '../teeth-things.js';
import { ToothShow } from '../teeth-show.js';

const TAU = Math.PI * 2, ANY = { k: 1, L: 0.74, tint: 6 }; // (what the other one's tooth looks like while nobody knows better)
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _m = new THREE.Matrix4(), _c = new THREE.Color(), _gold = new THREE.Color(1, 0.84, 0.5);
const slug = (s) => String(s || 'you').toLowerCase().replace(/[^a-z0-9]+/g, '').slice(0, 24) || 'you';
// (held up to the lens a small one looks smaller than it is and a big one bigger; a megalodon needs no help)
const bigger = (L) => (L > 1.2 ? 1.05 : lerp(0.72, 1.4, clamp((L - 0.48) / 0.45, 0, 1)));
const NONE = { forward: false, back: false, left: false, right: false, rise: false, dive: false, dash: false, sprint: false };

export class ToothGame {
  static meta = {
    id: 'teeth', name: 'The tooth beds', tab: 'Teeth', short: 'The biggest shark tooth wins',
    line: 'The biggest tooth wins. Bump into each other and you swap',
    solo: 'One minute. Find the biggest tooth you can',
    keys: 'Hold <b>E</b> at a glint to dig<br><b>Shift</b> into the other one to swap. <b>Q</b> one look at theirs',
    soloKeys: 'Hold <b>E</b> at a glint to dig. A bigger tooth takes longer',
    icon: '', hold: K.hold,
  };
  static K = K; // (for the tests, which try other numbers)

  constructor(play) {
    this.play = play; const G = (this.game = play.game), S = G.scene, w = play.worlds.teeth;
    this.bed = w ? w.bed : new ToothBed(G); this.world = w || null; if (w) w.game = this;
    this.ring = new LightRing(S, '#ffe2a8', 4.5).place(K.at[0], K.at[1], K.ring);
    this.pool = new ToothPool(S); this.glints = new Glints(S); this.silt = new Silt(S); this.show = new ToothShow(G, this.pool);
    this.B = new Beds(this.bed.sites, Math.random);
    // what each of the two has in the beak: a thing of its own, so it hangs from the head and is never a frame late
    this.held = [0, 1].map((i) => { const m = new THREE.Mesh(toothGeometry('bull'), toothMaterial(false, 0.1)); m.name = 'teeth:held' + i; m.visible = false; m.castShadow = true; m.userData.shadowDone = true; m.userData.shadowCast = 1; m.rotation.order = 'YXZ'; S.add(m); return m; });
    const kit = G.fish && G.fish.kit; this.ray = null; if (kit) { const b = (this.ray = swimSolo(kit, 'southern_stingray')); b.mesh.scale.setScalar(M * 1.05); b.mesh.rotation.order = 'YXZ'; b.look.set(0.4, 0.6, 0, 0); b.mesh.frustumCulled = false; b.mesh.name = 'teeth:ray'; b.mesh.visible = false; S.add(b.mesh); }
    this.toss = Array.from({ length: 6 }, () => ({ on: false, p: new THREE.Vector3(), v: new THREE.Vector3(), a: new THREE.Vector3(), t: 0, k: 0, L: 1, tint: 0, ang: 0 })); this.tossN = 0;
    this.fly = [0, 1].map(() => ({ on: false, rise: false, from: new THREE.Vector3(), t: 0, dur: 0.5, k: 0, L: 1, tint: 0 }));
    const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    const box = document.getElementById('hud') || document.body, el = (c, h) => { const d = document.createElement('div'); d.className = c; d.innerHTML = h; box.appendChild(d); return d; };
    this.lastEl = el('teeth-last', '<b></b><small></small>'); this.digEl = el('teeth-dig', '<i><u></u></i><span></span>'); this.gotEl = el('teeth-got', '<b></b><span></span>');
    this.live = false; this.end = null; this.dugBy = [];
    this.lens = { pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 50, lambda: 5, follow: 8 }; this.mid = new THREE.Vector3(); this.near = new THREE.Vector3(); this.homes = new Map(); this.digLens = null;
  }
  get solo() { return !this.play.pair; }
  // (the whole length of this round: whoever is left alone in the middle of one plays it to its end)
  get T() { return this.len; }
  Y(x, z) { return this.bed.Y(x, z); }

  // ---------------------------------------------------------------- a round
  setup() {
    const { play, game: G, B } = this, P = play.P, r = play.random(1), solo = this.solo;
    this.items = layOut(play.random(2)); B.r = play.random(3); B.reset(this.items, solo); this.len = B.time;
    this.t = -9; this.heard = 0; this.live = true; this.end = null; this.dugBy = []; this.stats = { up: [0, 0], toss: [0, 0], swaps: 0, late: 0, ray: 0 }; this.partial = false; this.sayT = 0;
    this.my = { dig: -1, since: 0, dash: null, was: 0, tapT: 0, first: true, lit: false, lensT: 0, swapT: 0, idle: 0, digT: 0, puffT: 0 }; this.known = [null, null]; this.seen = 0; this.spin = 0; this.lastN = null; this.lateSaid = false; this.gotT = 0; this.rayT = -1; this.quietK = 0; this.lensK = 1; this.sndT = [0, 0]; this.asked = 0;
    const flip = !solo && r() < 0.5 ? 1 : 0, s = play.me, a = solo ? 2.6 : (s ^ flip ? Math.PI / 2 : -Math.PI / 2) + 0.3, d = solo ? 7 : K.apart, x = K.at[0] + Math.sin(a) * d, z = K.at[1] + Math.cos(a) * d;
    P.placeAt(_a.set(x, this.Y(x, z) + 3.1, z), a + Math.PI, 'swim'); P.control = false; P.auto = { ...NONE }; P.canBreach = false; P.dashRest = K.dashRest; P.digging = false; P.aimPitch = P.pitch = -0.2;
    this.noFish(24); G.lookFree = true; this.bed.show(true); this.bed.clear(); this.silt.clear(); this.ring.show(1); this.show.close(); this.pool.hide(); this.glints.hide(); for (const o of this.toss) o.on = false; for (const f of this.fly) f.on = false; for (const h of this.held) h.visible = false; if (this.ray) this.ray.mesh.visible = false;
    this.lastEl.className = 'teeth-last'; this.digEl.className = 'teeth-dig'; this.gotEl.className = 'teeth-got'; this.bot = null; this.hud();
  }
  start() { const P = this.play.P; this.game.lookFree = false; P.control = true; this.my.idle = 0; }
  stop() {
    if (!this.live) return; const { game: G } = this, P = this.play.P; this.live = false; this.end = null; this.fishHome();
    if (!this.world) this.bed.show(false); this.bed.clear(); this.silt.clear(); this.ring.show(0); this.show.close(); this.pool.hide(); this.glints.hide(); for (const h of this.held) { h.visible = false; G.scene.add(h); } if (this.ray) this.ray.mesh.visible = false;
    this.lastEl.className = 'teeth-last'; this.digEl.className = 'teeth-dig'; this.gotEl.className = 'teeth-got'; document.body.classList.remove('teeth-over', 'teeth-lit', 'teeth-late', 'teeth-card', 'teeth-two'); this.lensOff();
    P.digging = false; P.control = true; P.auto = { ...NONE }; P.canBreach = true; P.roll = 0; P.spinT = 0; G.lookFree = false;
  }
  beforeAlone() { this.letGo(true); }
  // her partner is gone: the rest of the round against her own biggest
  alone(was) {
    if (was === 1) { this.dugBy = this.dugBy.map((s) => 1 - s); for (const k in this.stats) if (Array.isArray(this.stats[k])) this.stats[k].reverse(); this.fly.reverse(); }
    this.B.alone(was); this.known = [null, null]; this.partial = true; this.held[1].visible = false; this.my.dash = null; this.heard = this.B.q; this.play.pin(0, null); this.len = Math.max(this.len, 0); document.body.classList.remove('teeth-lit', 'teeth-late'); this.lastEl.classList.remove('on');
  }

  // a school of fish between the lens and the slate spoils the picture: before a round, while it is still dark, and at the cut to the slate the
  // schools are put aside, and afterwards they have their homes back. (A sleeping school takes its fish along when its middle was moved)
  noFish(R) {
    const F = this.game.fish; if (!F || !F.schools) return; const [x, z] = K.at; for (const s of F.schools) {
      if (!s.f || s.code !== 0 || s.box || s.route === 'loop') continue; const away = R + Math.min(12, s.ext || 4); let hit = false; const out = (p) => { const dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz) || 1; if (d < away) { p.x = x + (dx / d) * away; p.z = z + (dz / d) * away; } return d < away; };
      _a.copy(s.anchor); if (out(_a)) { hit = true; if (!s.asleep) { s.asleep = true; s.last.copy(s.anchor); } s.anchor.copy(_a); s.target.copy(_a); s.centroid.copy(_a); }
      _a.copy(s.center); if (out(_a)) { hit = true; if (!this.homes.has(s)) this.homes.set(s, s.center.clone()); s.center.copy(_a); } if (hit) s.wait = 6;
    }
  }
  fishHome() { for (const [s, c] of this.homes) s.center.copy(c); this.homes.clear(); }

  // ---------------------------------------------------------------- every frame
  update(dt, t) {
    if (!this.live) return; const { play, game: G, B } = this, P = play.P, run = play.phase === 'run'; this.dt = dt; this.t = t;
    if (this.end) { this.finale(dt); this.draw(dt); return; }
    if (play.lead) { if (t > -8 || this.solo) B.step(dt, run ? t : -1, [0, 1].map((s) => { const T = play.turtle(s); return T ? T.pos : null; })); this.listen(); } else B.guess(dt);
    // ---- the water she is in: a ring, a low lid and the gravel under her
    this.ring.hold(P, dt, 2); const floor = this.Y(P.pos.x, P.pos.z), h = P.pos.y - floor;
    if (h > K.roof) P.vel.y -= (h - K.roof) * 24 * dt; if (h < K.floor) { P.vel.y += (K.floor - h) * 24 * dt; if (h < 0.35) P.pos.y = floor + 0.35; }
    if (run) this.play1(dt, t, floor);
    // ---- while she digs the lens goes round to her side: what comes up is in front of it, and whoever comes from behind is not
    this.my.swapT -= dt; if (this.my.dig >= 0 && this.my.swapT <= 0 && this.digLens) { this.lensAt(...this.digLens); this.digLens = null; }
    if (this.my.dig >= 0) this.my.lensT = Math.max(0.1, this.my.swapT); else this.my.lensT -= dt; if (this.my.lensT > 0 && G.rig.override !== this.lens) G.rig.override = this.lens; else if (this.my.lensT <= 0) this.lensOff();
    if (run && play.lead && t >= this.T) this.finish();
    this.draw(dt); this.hud(dt); this.sounds(dt, t);
    G.rig.distScale = this.lensK = damp(this.lensK, 0.95, 3.5, dt);
  }
  lensOff() { if (this.game.rig.override === this.lens) this.game.rig.override = null; }
  lensAt(x, y, z, yaw) { const [r, b, u] = K.lens, s = Math.sin(yaw), c = Math.cos(yaw), L = this.lens; L.pos.set(x - c * r - s * b, 0, z + s * r - c * b); L.pos.y = Math.max(y + u, this.Y(L.pos.x, L.pos.z) + 0.7); L.look.set(x - s * 0.35, y + 0.75, z - c * 0.35); this.lensYaw = Math.atan2(L.pos.x - x, L.pos.z - z); L.lambda = 5; L.follow = 8; }
  // (a swap is seen from the side in both windows, with the two of them left and right: nobody misses who got what)
  lensBoth(P, Q) { const [d, u, t] = K.both, L = this.lens, m = this.mid.copy(P.pos).add(Q.pos).multiplyScalar(0.5), c = this.game.camera.position; let x = Q.pos.z - P.pos.z, z = P.pos.x - Q.pos.x; const l = Math.hypot(x, z) || 1; x /= l; z /= l; if (x * (c.x - m.x) + z * (c.z - m.z) < 0) { x = -x; z = -z; } this.near.set(m.x + x * 1.7, m.y, m.z + z * 1.7); L.pos.set(m.x + x * d, 0, m.z + z * d); L.pos.y = Math.max(m.y + u, this.Y(L.pos.x, L.pos.z) + 0.9); L.look.copy(m); L.look.y += 0.65; L.lambda = 10; L.follow = 13; this.my.lensT = this.my.swapT = t; }
  // what her keys do
  play1(dt, t, floor) {
    const { play, game: G, B, my } = this, P = play.P, I = G.input, me = play.me, Q = play.other, A = G.audio, quiet = B.quiet(t), stunned = t < B.stun[me] || this.spin > 0; this.spin = Math.max(0, this.spin - dt);
    const n = nearest(B, P, floor), near = n.i, slot = near >= 0 ? B.slots[near] : null, foe = Q ? play.name(1 - me) : ''; my.tapT -= dt;
    // ---- digging
    if (my.dig >= 0) {
      const o = B.slots[my.dig], lost = o.site < 0 || o.item !== my.item || (o.by !== me && t - my.since > 0.7); if (!I.down('KeyE') || lost || quiet || stunned) this.letGo(!lost);
      else {
        const [x, z] = B.sites[o.site], y = this.Y(x, z), yaw = P.yaw, wx = x - Math.sin(yaw) * 1.0, wz = z - Math.cos(yaw) * 1.0; my.digT += dt;
        P.vel.multiplyScalar(Math.exp(-7 * dt)); P.pos.x = damp(P.pos.x, wx, 4, dt); P.pos.z = damp(P.pos.z, wz, 4, dt); P.pos.y = damp(P.pos.y, y + 1.0, 4, dt); const e = wrapAngle(Math.atan2(x - P.pos.x, z - P.pos.z) - yaw); if (Math.hypot(x - P.pos.x, z - P.pos.z) > 0.5) { P.yaw += e * Math.min(1, 3 * dt); P.aimYaw = P.yaw; } P.aimPitch = damp(P.aimPitch, -0.5, 5, dt); P.pitch = damp(P.pitch, -0.42, 5, dt);
      }
    } else if (I.down('KeyE') && slot && !quiet && !stunned && slot.by < 0) { { const [hx, hz] = B.sites[slot.site]; this.digLens = [hx, this.Y(hx, hz), hz, P.yaw]; } my.dig = near; my.item = slot.item; my.since = t; my.digT = 0; my.first = false; P.digging = true; P.control = false; P.auto = { ...NONE }; if (play.lead) B.dig(me, near, t); else play.send('dig', [near, slot.item]); }
    if (I.tap('KeyE') && my.dig < 0 && !stunned && my.tapT <= 0) { my.tapT = 0.7; const why = quiet ? 'Too late to dig. Go and swap' : slot && slot.by >= 0 ? `${foe} is on that one` : n.why === 'high' ? 'Go lower, right down to it' : 'Nothing here. Look for a glint'; this.no(why); }
    // ---- a dash, and whoever is in its way
    const T = this.T; if (Q && !this.solo) {
      const digs = B.slots.some((o) => o.by === 1 - me), has = B.carry[1 - me] >= 0, d = Q.pos.distanceTo(P.pos), free = t >= B.lock, can = my.dig < 0 && !stunned && canReach(P, Q, digs), touch = K.touch[digs ? 1 : 0]; my.lit = can && free && (has || digs) && P.dashCD <= 0;
      if (P.dashT > my.was) { my.dash = { t: 0, near: can, d }; if (d < 6.5 && can) { if (!free) this.no(`No swaps for ${Math.max(1, Math.ceil(B.lock - t))} more`); else if (!has && !digs) this.no(`${foe} has nothing yet`); } }
      if (my.dash) { my.dash.t += dt; if (my.dash.t > K.attack) my.dash = null; else { if (my.dash.near && free) bendTo(P, Q, dt); if (free && (has || digs) && t - this.asked > 0.6 && toBody(P, Q) < touch) { this.asked = t; my.dash = null; if (play.lead) { if (B.bump(me, t)) this.listen(true); } else play.send('bump', 1); this.knock(Q, -0.55); } } }
      if (I.tap('KeyQ')) { if (B.looked[me]) this.no('One look a round. You had it'); else if (!has) this.no(`${foe} has nothing yet`); else if (play.lead) { if (B.look(me, t)) this.listen(true); } else play.send('look', 1); }
      P.mod = paceOf(B, P, Q);
    } else if (I.tap('KeyQ') && this.solo) this.no('Nobody here to look at');
    my.was = P.dashT; if (T - t < 0.05) my.dash = null;
  }
  no(text) { const A = this.game.audio; this.play.say(text, 'bad', 1000); if (A.ready) A.tone(A.now, 'triangle', 330, 250, 0.09, 0.16); }
  // she stops digging. tell: say so to the lead
  letGo(tell) { const { play, my } = this, P = play.P; if (my.dig < 0) return; my.dig = -1; P.digging = false; if (play.phase === 'run') P.control = true; if (tell) { if (play.lead) this.B.stop(play.me); else play.send('stop', 1); } }
  // flung apart: k > 0 away from q
  knock(q, k) { const P = this.play.P; _a.copy(P.pos).sub(q.pos); _a.y = _a.y * 0.3 + 0.5; _a.normalize(); P.vel.multiplyScalar(0.35).addScaledVector(_a, K.push * Math.abs(k)); }

  // ---------------------------------------------------------------- the word: from the lead's rules to both screens
  pack() { return this.B.tell(); }
  apply(d) { if (!d || !this.live || this.end) return; this.B.take(d, (...a) => this.hear(...a)); this.heard = this.B.q; }
  on(k, d, from) {
    if (!this.live || this.end) return; const { play, B } = this, t = this.t; if (k === 'now') { if (!play.lead) this.apply(d); return; } if (!play.lead || from === play.me) return;
    if (k === 'dig') { const o = B.slots[d[0]]; if (o && o.item === d[1]) B.dig(from, d[0], t); } else if (k === 'stop') B.stop(from); else if (k === 'bump') { B.stun[from] = 0; B.bump(from, t); } else if (k === 'look') B.look(from, t); this.listen(true);
  }
  // (the lead hears its own words, and passes them on at once instead of waiting for the next beat of the stream)
  listen() { const { B, play } = this; if (B.q === this.heard) return; const from = this.heard; this.heard = B.q; for (const [q, ...a] of B.log) if (q > from) this.hear(...a); if (play.pair) play.send('now', B.tell()); }

  hear(kind, s, x, y, was, site) {
    const { play, game: G, B } = this, A = G.audio, me = play.me, P = play.P, o = this.items[x];
    if (kind === 'up') {
      const [sx, sz] = B.sites[site], sy = this.Y(sx, sz), keep = y, mine = s === me; this.dugBy[x] = s; this.stats.up[s]++; if (mine) { this.letGo(false); this.my.idle = 0; } if (keep) this.known[s] = null;
      this.bed.leave(sx, sz); this.silt.puff(sx, sy, sz, 7, 0.8 + 0.12 * o.inch); G.particles.sand.burst(_a.set(sx, sy + 0.2, sz), 12, 2.2, 0.8, 0.09, _c.set(0x8d7a5c), 1.4);
      const f = this.fly[s]; f.on = true; f.rise = true; f.t = 0; f.dur = keep ? 1.05 : 0.75; if (mine) this.my.lensT = K.linger + (keep ? 0 : 0.35); f.from.set(sx, sy + 0.2, sz); this.dress(f, mine ? o : null); f.then = keep ? null : o; if (keep && was >= 0) this.throw_(s, this.items[was]);
      if (mine) { this.got(o, keep ? (was < 0 ? 'Your first' : 'Bigger. It stays') : 'Smaller. Over the shoulder', keep ? 'good' : 'bad'); if (A.ready) { const v = clamp(o.inch / 3, 0.15, 1); if (keep) { A.pickup(); [0, 4, 7, 12].slice(0, 2 + Math.round(v * 2)).forEach((n, i) => A.pluck(A.now + 0.1 + i * 0.08, 392 * 2 ** ((n - 5 * (v > 0.8 ? 1 : 0)) / 12), 0.2 + 0.12 * v)); if (o.k === 7) { A.thud(1); A.swell(); } } else { A.tone(A.now, 'triangle', 420, 240, 0.16, 0.2); } } if (o.k === 7) G.rig.shake(0.3); }
      else if (A.ready) A.pluck(A.now, 330, 0.2 * this.loud(_a));
    } else if (kind === 'swap') {
      // both let go, and the two teeth pass each other in the open for everybody to see
      this.stats.swaps++; if (B.quiet(this.t)) this.stats.late++; this.letGo(false); const now = [s === 0 ? x : y, s === 0 ? y : x], had = [now[1], now[0]], Q = play.other;
      for (const i of [0, 1]) { const f = this.fly[i], T = play.turtle(1 - i); f.on = now[i] >= 0; if (!f.on) continue; f.rise = false; f.t = 0; f.dur = 1.25; f.then = null; if (T) this.beak(1 - i, f.from); this.dress(f, this.items[now[i]]); }
      if (Q) this.lensBoth(P, Q);
      this.known = [now[0], now[1]]; const mine = now[me] >= 0 ? this.items[now[me]] : null, old = had[me] >= 0 ? this.items[had[me]] : null, dv = (mine ? mine.inch : 0) - (old ? old.inch : 0);
      if (Q) { this.knock(Q, s === me ? 0.4 : 1); this.spin = s === me ? 0.25 : K.spin * 0.6; P.spinT = s === me ? 0.45 : K.spin; } G.rig.shake(s === me ? 0.16 : 0.3); if (Q) { _a.copy(P.pos).add(Q.pos).multiplyScalar(0.5); G.particles.bubbles.burst(_a, 22, 3, 1.1, 0.11, _c.set(0xffffff), 1.5); G.particles.glow.burst(_a, 14, 2.6, 0.8, 0.12, _gold, 0.4); }
      if (mine) this.got(mine, dv > 0.8 ? 'Hello. This one is yours now' : dv > 0 ? 'A better one' : dv > -0.5 ? 'A little worse' : 'Oh no. This is yours now', dv > 0 ? 'good' : 'bad'); else this.got(null, `${play.name(1 - me)} has yours. You have nothing`, 'bad');
      if (A.ready) { A.flump(0.6); A.pop(0.55); const n = A.now + 0.16; (dv > 0 ? [64, 67, 72] : [60, 57, 51]).forEach((k, i) => A.pluck(n + i * 0.09, 440 * 2 ** ((k - 69) / 12), 0.26)); if (dv <= 0) A.squawk(0.3); }
    } else if (kind === 'knock') {
      this.letGo(false); const Q = play.other; if (Q) this.knock(Q, s === me ? 0.4 : 1); if (s !== me) { P.spinT = 0.5; this.spin = 0.4; } play.say(s === me ? 'Off that hole' : `${play.name(s)} pushed you off`, s === me ? 'good' : 'bad', 1200); G.rig.shake(0.2); if (A.ready) A.flump(0.8);
    } else if (kind === 'look') {
      if (s === me) { this.known[1 - me] = x; this.seen = K.look; this.got(o, `This is what ${play.name(1 - me)} has`, 'theirs'); if (A.ready) A.chime(); } else { play.say(`${play.name(s)} had a look at your tooth`, 'bad', 2000); if (A.ready) { A.tone(A.now, 'sine', 620, 930, 0.14, 0.2); A.tone(A.now + 0.17, 'sine', 930, 620, 0.16, 0.2); } }
    } else if (kind === 'ray') this.rayUp(x);
  }
  dress(f, o) { if (o) { f.k = o.k; f.L = seaSize(o.inch); f.tint = o.tint; } else { f.k = ANY.k; f.L = ANY.L; f.tint = ANY.tint; } }
  // over the shoulder with it
  throw_(s, o) { const T = this.play.turtle(s); if (!T) return; const q = this.toss[this.tossN++ % this.toss.length]; q.on = true; q.t = 0; this.dress(q, o); this.beak(s, q.p); T.forward(_b); const sd = Math.random() < 0.5 ? 1 : -1; q.v.set(-_b.x * 3 + _b.z * 1.5 * sd, 3.9, -_b.z * 3 - _b.x * 1.5 * sd); q.a.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize(); q.ang = 0; this.stats.toss[s]++; const A = this.game.audio; if (A.ready) { const v = this.loud(q.p); A.tone(A.now, 'sine', 300, 760, 0.16, 0.16 * v); } }
  // somebody was lying there already
  rayUp(i) {
    const { play, game: G } = this, P = play.P, R = this.ray, A = G.audio, o = this.B.slots[i]; this.letGo(false); this.stats.ray++; this.rayT = 0; this.my.lensT = 1.25; if (o && o.site >= 0) { const [x, z] = this.B.sites[o.site]; this.rayAt = new THREE.Vector3(x, this.Y(x, z), z); } else this.rayAt = P.pos.clone(); { const l = this.lens.pos; this.rayYaw = Math.atan2(l.x - this.rayAt.x, l.z - this.rayAt.z) - 0.2; } // (straight at whoever is looking)
    if (R) R.mesh.visible = true; this.silt.puff(this.rayAt.x, this.rayAt.y, this.rayAt.z, 16, 1.5); this.spin = K.ray.stun; P.spinT = 0.8; _a.copy(P.pos).sub(this.rayAt).setY(0.8).normalize(); P.vel.addScaledVector(_a, 7); G.rig.shake(0.5); play.say('Somebody lives here', 'bad', 1500); if (A.ready) { A.flump(1.2); A.squawk(0.7); A.wriggle(0.6); }
  }

  // ---------------------------------------------------------------- what is drawn
  // where a tooth sits in somebody's beak: across it, like a stick in a dog's
  beak(s, out) { const h = this.held[s]; if (h.parent && h.parent !== this.game.scene) { h.updateWorldMatrix(true, false); return out.setFromMatrixPosition(h.matrixWorld); } const T = this.play.turtle(s); return T ? out.copy(T.headPos || T.pos) : out; }
  hang(s, dt) {
    const h = this.held[s], T = this.play.turtle(s), c = this.B.carry[s], me = this.play.me; if (!T || !T.model || !T.model.headGroup || c < 0 || this.fly[s].on || (this.end && this.end.up)) { h.visible = false; if (T && T.model && T.model.headGroup && h.parent !== T.model.headGroup) this.seat(h, T); return; }
    if (h.parent !== T.model.headGroup) this.seat(h, T); const o = s === me || this.known[s] === c || this.end ? this.items[c] : null, k = o ? o.k : ANY.k, L = o ? seaSize(o.inch) : ANY.L, tint = o ? o.tint : ANY.tint, g = toothGeometry(KINDS[k].id); if (h.geometry !== g) h.geometry = g;
    if (h.userData.tint !== tint) { h.userData.tint = tint; toothTint(tint, _c); _c.r *= 0.86; _c.g *= 0.66; _c.b *= 0.44; h.material.color.copy(_c); const v = _c.r * 371 + _c.g * 917 + _c.b * 533; h.material.userData.uniforms.uSeed.value = v - Math.floor(v); }
    T.model.headGroup.updateWorldMatrix(true, false); const w = T.model.headGroup.matrixWorld.getMaxScaleOnAxis() || 1, t = this.game.time; h.scale.setScalar(L / w); h.rotation.set(-0.5, Math.PI / 2 + 0.1 * Math.sin(t * 2.3 + s), 0.06 * Math.sin(t * 3.1)); h.visible = true;
  }
  seat(h, T) { const M_ = T.model, H = M_.head, S = this.game.hats.seat(M_), k = S.w * H.scale.x; M_.headGroup.add(h); h.position.set(0, H.position.y - 0.5 * H.scale.y, H.position.z + H.scale.z * 1.0 + k * 0.1); }
  draw(dt) {
    const { play, game: G, B, pool, glints } = this, P = play.P, t = G.time, run = play.phase === 'run', quiet = B.quiet(this.t); pool.begin(); glints.begin(); this.quietK = damp(this.quietK, quiet || this.end ? 1 : 0, 3, dt);
    // ---- the ones in the gravel: a corner of each looks out, and comes up as the sand goes
    if (!(this.end && this.end.up)) B.slots.forEach((o, i) => {
      if (o.site < 0) { return; } const it = this.items[o.item], [x, z] = B.sites[o.site], y = this.Y(x, z), L = seaSize(it.inch), k = smoothstep(0, 1, o.dug), dug = o.by >= 0 && !quiet, d = Math.hypot(P.pos.x - x, P.pos.z - z), seen = 1 - smoothstep(K.see[0], K.see[1], d), born = smoothstep(o.born, o.born + 0.8, this.t);
      const out = 0.17 + 0.05 * Math.sin(it.tint) + k * (L * 0.45), wob = dug ? 0.08 * Math.sin(t * 31 + i) : 0; _q.setFromEuler(_e.set(it.lean + 0.25 * k, it.yaw, wob, 'YXZ')); _s.set(0, 0, -0.55).applyQuaternion(_q); // (its tip: that is what must look out)
      pool.put(it.k, _m.compose(_a.set(x - _s.x * L * 0.5, y + out - _s.y * L - 0.12 * (1 - born), z - _s.z * L * 0.5), _q, _b.setScalar(L)), it.tint);
      if (!quiet) glints.put(x, y + out + 0.06, z, seen * born * (dug ? 0.35 : 1), it.tint * 0.37 + i, 1);
      this.bed.pit(i, x, z, Math.max(0.16 * born, 0.25 * born + 0.75 * k), 0.75 + 0.3 * k);
      if (dug) this.silt.smoke(o.by, x, y, z, dt);
    });
    this.bed.fill(dt, (i) => !!B.slots[i] && B.slots[i].site >= 0);
    // ---- in the water between a hole and a beak, or between two beaks
    this.fly.forEach((f, s) => {
      if (!f.on) return; f.t += dt; const u = Math.min(1, f.t / f.dur), T = play.turtle(s); if (!T || u >= 1) { f.on = false; if (f.then) { const o = f.then; f.then = null; this.throw_(s, o); } return; }
      // (out of the gravel it stands over the hole for a moment and turns, to be looked at)
      if (f.rise) { const up = smoothstep(0, 0.32, u), go = smoothstep(0.72, 1, u); this.beak(s, _a); _b.copy(f.from); _b.y += 0.42 * up + 0.03 * Math.sin(f.t * 7); if (s === play.me) { const ly = this.lensYaw ?? 0; _b.x += Math.sin(ly) * 0.75 * up; _b.z += Math.cos(ly) * 0.75 * up; } _a.lerpVectors(_b, _a, go); _q.setFromEuler(_e.set(1.25 - 1.6 * go, (this.lensYaw ?? 0) - 2.6 * (1 - smoothstep(0.0, 0.5, u)) + 0.5 * Math.sin((u - 0.5) * 5) + go * 2, 0, 'YXZ')); pool.put(f.k, _m.compose(_a, _q, _b.setScalar(f.L * (1 + (bigger(f.L) - 1) * up * (1 - go)))), f.tint); return; }
      // (between two beaks they hang side by side for a moment, face to the lens and in front of the two turtles: that is where everybody sees who got the better of it)
      const cam = G.camera, up = smoothstep(0, 0.26, u), go = smoothstep(0.66, 1, u), cx = cam.matrixWorld.elements; _b.copy(this.near); _b.y += 0.78 + 0.04 * Math.sin(f.t * 9 + s); const O = play.turtle(1 - s) || T, sd = ((T.pos.x - O.pos.x) * cx[0] + (T.pos.z - O.pos.z) * cx[2] < 0 ? -1 : 1) * 0.5; _b.x += cx[0] * sd; _b.z += cx[2] * sd;
      _a.lerpVectors(f.from, _b, up); if (go > 0) { this.beak(s, _s); _a.lerp(_s, go); } _q.setFromEuler(_e.set(1.25 - 1.6 * go, Math.atan2(cam.position.x - _a.x, cam.position.z - _a.z) + (1 - up) * 5 + go * 3, 0, 'YXZ')); pool.put(f.k, _m.compose(_a, _q, _b.setScalar(f.L * (1 + (0.72 * bigger(f.L) - 1) * up * (1 - go)))), f.tint);
    });
    // ---- over the shoulder, down, and gone in the sand
    for (const q of this.toss) { if (!q.on) continue; q.t += dt; const y = this.Y(q.p.x, q.p.z) + 0.07; q.v.y -= 6.5 * dt; q.v.multiplyScalar(Math.exp(-0.9 * dt)); if (q.p.y > y || q.v.y > 0) { q.p.addScaledVector(q.v, dt); q.ang += 9 * dt; } else if (!q.down) { q.down = true; this.silt.puff(q.p.x, y, q.p.z, 3, 0.35); } if (q.t > 2.6) { q.on = q.down = false; continue; } q.down = q.down && q.t > 0.1; pool.put(q.k, _m.compose(q.p, _q.setFromAxisAngle(q.a, q.ang), _b.setScalar(q.L * (1 - smoothstep(2.0, 2.6, q.t)))), q.tint); }
    for (const s of [0, 1]) if (s === 0 || play.pair) this.hang(s, dt); else this.held[s].visible = false;
    if (this.end && this.end.up) this.show.update(dt, (k, v, at) => this.showSound(k, v, at));
    pool.end(); glints.end(); this.silt.update(dt); this.drawRay(dt);
    const gone = this.end ? 0 : 1; this.ringK = damp(this.ringK ?? 1, gone, 4, dt); this.ring.show(this.ringK * (0.55 + 0.45 * this.quietK));
  }
  drawRay(dt) {
    const R = this.ray, B = this.B; if (!R) return; const m = R.mesh; this.rayPh = (this.rayPh || 0);
    if (this.rayT >= 0) { const u = (this.rayT += dt), a = this.rayAt, up = smoothstep(0, K.ray.lift, u), run = Math.max(0, u - 0.15); this.rayPh += dt * TAU * (u < 1.4 ? 2.1 : 1.1); const yaw = this.rayYaw + 0.5 * clamp(run - 1.4, 0, 2.2), far = run * run * 1.6 < 5 ? run * run * 1.6 : 5 + (run - 1.77) * 5.6; m.position.set(a.x + Math.sin(yaw) * far, a.y + 0.1 + 2.0 * up + run * 0.35, a.z + Math.cos(yaw) * far); m.position.y = Math.max(m.position.y, this.Y(m.position.x, m.position.z) + 0.4); m.rotation.set(-0.55 * smoothstep(0, 0.3, u) * (1 - smoothstep(0.6, 1.8, u)), yaw, 0.2 * Math.sin(u * 4)); R.swim.set(this.rayPh, 1.15, 0.15, 0.1); m.visible = u < 7; if (u > 7) this.rayT = -1; return; }
    // (asleep under the sand, all but its outline: whoever looks can see it)
    const o = B.sting >= 0 ? B.slots.find((q) => q.item === B.sting && q.site >= 0) : null; if (!o || this.end) { m.visible = false; return; } const [x, z] = B.sites[o.site]; this.rayPh += dt * 0.7; m.visible = true; m.position.set(x, this.Y(x, z) + 0.045, z); m.rotation.set(0, this.items[o.item].yaw, 0); R.swim.set(this.rayPh, 0.05, 0, 0);
  }

  // ---------------------------------------------------------------- what is written
  got(o, line, kind) { const E = this.gotEl; E.firstChild.textContent = o ? `${KINDS[o.k].name}, ${inches(o.inch)} in` : 'Nothing'; E.lastChild.textContent = line; E.className = `teeth-got ${kind}`; if (kind === 'theirs') E.style.setProperty('--c', this.play.tint(1 - this.play.me)); else E.style.removeProperty('--c'); void E.offsetWidth; E.classList.add('on'); this.gotT = kind === 'theirs' ? K.look : 1.7; }
  hud(dt = 0) {
    const { play, B, my } = this, me = play.me, t = this.t, run = play.phase === 'run', quiet = run && B.quiet(t), left = Math.max(0, Math.ceil(this.T - Math.max(0, t))), Q = play.other, foe = play.pair ? play.name(1 - me) : '';
    if (this.gotT > 0 && (this.gotT -= dt) <= 0) this.gotEl.classList.remove('on'); this.seen = Math.max(0, this.seen - dt);
    // ---- the score: her own in inches, the other one's only when she can know it
    const cell = (s) => { const c = B.carry[s]; return c < 0 ? { v: 'Nothing yet' } : s === me ? { v: `${inches(this.items[c].inch)} in`, hot: true } : { v: this.known[s] === c ? `${inches(this.items[c].inch)} in` : 'A tooth' }; };
    const b = this.solo ? this.mark() : null; play.score(cell(0), this.solo ? (b ? { v: `${inches(b.v)} in`, name: 'Your biggest' } : null) : cell(1), `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`);
    if (!run) { if (!this.end) { play.pin(0, null); play.pin(1, null); } play.keyHint(''); return; }
    // ---- what the key does now
    const P = play.P, near = nearest(B, P, this.Y(P.pos.x, P.pos.z)), sl = near.i >= 0 ? B.slots[near.i] : null; my.idle += dt; document.body.classList.toggle('teeth-lit', my.lit);
    play.keyHint(my.dig >= 0 ? '' : my.lit ? `<b>Shift</b> bump ${esc(foe)}` : sl && sl.by < 0 && !quiet && this.spin <= 0 ? '<b>E</b> hold to dig' : quiet && B.carry[1 - me] >= 0 && t >= B.lock ? '<b>Shift</b> into them to swap' : '');
    // ---- how it comes along. How long it takes is all she knows of its size
    const D = this.digEl, dg = my.dig >= 0 ? B.slots[my.dig] : null; D.classList.toggle('on', !!dg); if (dg) { const s = my.digT, w = s < 1.15 ? 'Digging' : s < 1.9 ? 'Not a small one' : s < 2.9 ? 'This one is big' : 'This one is really big'; if (D.lastChild.textContent !== w) { D.lastChild.textContent = w; const A = this.game.audio; if (s > 1 && A.ready) A.pluck(A.now, w === 'Not a small one' ? 392 : w === 'This one is big' ? 494 : 587, 0.2); } D.firstChild.firstChild.style.width = `${Math.round(clamp(dg.dug, 0, 1) * 100)}%`; }
    // ---- where the other one is, and what they are at. And where to look, for whoever finds nothing
    // (and never across the big words in the middle)
    let clear = !!Q; if (Q && this.gotT > 0) { _b.copy(Q.pos).project(this.game.camera); clear = _b.z < 1 && (Math.abs(_b.x) > 0.5 || _b.y < -0.1); }
    if (Q && !this.solo && clear) { const q = B.slots.find((o) => o.by === 1 - me), big = q && q.dug * digFor(this.items[q.item].inch) > 1.6, has = B.carry[1 - me] >= 0; play.pin(0, _a.copy(Q.pos).setY(Q.pos.y + 1.7), this.seen > 0 && has && this.known[1 - me] === B.carry[1 - me] ? `${foe}: ${inches(B.size(1 - me))} in` : q ? (big ? `${foe} digs up something big` : `${foe} is digging`) : has ? (this.known[1 - me] === B.carry[1 - me] ? `${foe} has ${inches(B.size(1 - me))} in` : `${foe} has a tooth`) : foe, play.tint(1 - me)); } else play.pin(0, null);
    let g = -1, gd = 1e9; if (!quiet && this.gotT <= 0 && my.dig < 0 && (my.first ? t > 0.4 : my.idle > 7)) B.slots.forEach((o, i) => { if (o.site < 0 || o.by >= 0) return; const [x, z] = B.sites[o.site], d = Math.hypot(P.pos.x - x, P.pos.z - z); if (d < gd) { gd = d; g = i; } }); if (g >= 0 && (gd > 4 || my.first)) { const [x, z] = B.sites[B.slots[g].site]; play.pin(1, _a.set(x, this.Y(x, z) + 0.9, z), 'Something glints', '#ffe9b8'); } else play.pin(1, null);
    // ---- the last ten seconds
    const n = this.T - t, L = this.lastEl; if (n <= K.last && n > 0) { const c = Math.ceil(n); if (c !== this.lastN) { this.lastN = c; L.firstChild.textContent = c; L.lastChild.textContent = this.solo ? 'Last seconds' : 'No more digging. Only swaps'; L.classList.add('on'); L.classList.remove('tick'); void L.offsetWidth; L.classList.add('tick'); L.classList.toggle('hot', c <= 3); const A = this.game.audio; if (A.ready) { A.tone(A.now, 'sine', c <= 3 ? 1180 : 880, c <= 3 ? 1180 : 880, 0.05, 0.16); if (c % 2 === 0) A.heartbeat(); } } if (!this.lateSaid && !this.solo) { this.lateSaid = true; document.body.classList.add('teeth-late'); if (this.game.audio.ready) this.game.audio.whistle(0.6, 0.5); } } else if (this.lastN !== null) { this.lastN = null; L.classList.remove('on'); }
  }
  loud(p) { return clamp(1.15 - this.game.camera.position.distanceTo(p) / 34, 0.12, 1); }
  sounds(dt) {
    const { play, B, game: G } = this, A = G.audio; if (!A.ready) return;
    for (const o of B.slots) { if (o.by < 0 || o.site < 0) continue; const s = o.by; if ((this.sndT[s] -= dt) > 0) continue; this.sndT[s] = 0.19; const [x, z] = B.sites[o.site], v = this.loud(_a.set(x, this.Y(x, z), z)); if (s === play.me) { A.dig(); if (Math.random() < 0.5) G.rig.shake(0.018); } else { A.noiseHit(A.now, 0.13, 'bandpass', 900, 420, 0.2 * v, 0.8); } G.particles.sand.burst(_a.set(x, this.Y(x, z) + 0.15, z), 3, 1.6, 0.7, 0.07, _c.set(0x7d6a50), 1.5); }
  }

  // ---------------------------------------------------------------- the end
  mark(s = this.play.me) { const h = this.game.home, r = h && h.get('teeth.best.' + slug(this.play.name(s))); return r && r.v > 0 ? r : null; }
  finish() {
    const { play, B } = this, c = B.carry.map((i) => (i >= 0 ? [this.items[i].k, this.items[i].inch, this.items[i].tint, this.dugBy[i] ?? -1] : 0)), a = B.size(0), b = B.size(1);
    play.finish({ win: this.solo ? null : a === b ? -1 : a > b ? 0 : 1, c, n: { up: this.stats.up, toss: this.stats.toss, swaps: this.stats.swaps, late: this.stats.late, ray: this.stats.ray }, part: this.partial });
  }
  over(res) {
    const { play, game: G } = this, P = play.P, me = play.me; this.letGo(false); this.lensOff(); this.my.lit = false; document.body.classList.remove('teeth-lit', 'teeth-late'); this.lastEl.classList.remove('on'); this.digEl.classList.remove('on'); this.gotEl.classList.remove('on'); play.pin(0, null); play.pin(1, null);
    P.control = false; P.auto = { ...NONE }; P.digging = false; P.mod = 1; P.spinT = 0;
    // the biggest ever of each, as it was before this one, and what it is now. (Each window writes down its own)
    const names = this.solo ? [play.name(0)] : [play.name(0), play.name(1)]; this.was = names.map((_, s) => this.mark(s)); this.best = names.map((_, s) => { const c = res.c[s], w = this.was[s]; return c && (!w || c[1] > w.v) ? { v: c[1], k: c[0], n: c[2], fresh: true } : w; });
    const mine = this.best[me]; if (mine && mine.fresh && G.home) G.home.set('teeth.best.' + slug(play.name(me)), { v: mine.v, k: mine.k, n: mine.n, by: play.name(me) });
    this.end = { t: 0, up: false, res }; if (G.audio.ready) { G.audio.whistle(0.8, 0.9); } play.say('Time. Let us see them', '', 1100);
  }
  finale(dt) {
    document.body.classList.toggle('teeth-card', this.play.cardUp && !!this.end.up); document.body.classList.toggle('teeth-two', !this.solo);
    const { play, game: G, end: E, bed } = this, P = play.P, me = play.me, CUT = K.show[0], I = G.input; E.t += dt; if (E.t > 0.6 && !play.cardUp && (I.tap('KeyR') || I.tap('Enter'))) play.endT = 99; if (E.t < CUT * 0.75) { P.vel.multiplyScalar(Math.exp(-3 * dt)); return; }
    if (!E.up) {
      E.up = true; this.noFish(15); document.body.classList.add('teeth-over'); this.silt.clear(); for (const q of this.toss) q.on = false; for (const f of this.fly) f.on = false; this.held.forEach((h) => (h.visible = false));
      const [x, z] = K.at; let y = -1e9; for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) y = Math.max(y, this.Y(x + i, z + j)); const R = E.res, one = (s) => { const c = R.c[s]; return c ? { k: c[0], inch: c[1], tint: c[2], size: inches(c[1]), kind: KINDS[c[0]].name, name: play.name(s), color: play.tint(s), s } : { none: true, inch: 0, name: play.name(s), color: play.tint(s), s }; };
      const w = this.solo && this.was[0], L = this.solo ? [{ ...one(0), name: 'This time' }, ...(w ? [{ k: w.k, inch: w.v, tint: w.n, size: inches(w.v), kind: KINDS[w.k].name, name: 'Your biggest', color: '#fff', s: 1 }] : [])] : [one(0), one(1)]; L.sort((a, b) => a.inch - b.inch); this.show.open(x, y + 0.02, z, 0.35, L); E.list = L;
    }
    // the two of them look on from behind it
    const L = E.list, i = this.solo ? 1 : L.findIndex((o) => o.s === me), t = G.time; this.show.seat(i, 2, _a); P.mode = 'swim'; P.pos.copy(_a); P.pos.y += 0.05 * Math.sin(t * 1.3 + me); P.vel.set(0, 0, 0); const yaw = Math.atan2(K.at[0] - _a.x, K.at[1] - _a.z); P.yaw = P.aimYaw = yaw + 0.05 * Math.sin(t * 0.6 + me * 2); P.pitch = P.aimPitch = -0.3; P.roll = 0.04 * Math.sin(t + me); P.canBreach = false; P.visible = true;
    const last = L[L.length - 1]; if (!E.snapped && E.t > CUT * 0.75 + K.show[2] + K.turn[1] + 0.6) { E.snapped = true; play.snap(last.none ? 'Not one tooth between us' : `${last.kind}, ${last.size} inches${this.solo ? '' : `. ${last.name}'s`}`); }
  }
  showSound(k, v, at) {
    const A = this.game.audio, r = clamp(v / 3, 0.12, 1.6), E = this.end; if (k === 'land') { this.silt.puff(at.x, at.y, at.z, 3 + Math.round(r * 5), 0.25 + 0.35 * r); if (v > 3) this.game.rig.shake(0.3); }
    if (!A.ready) return; if (k === 'turn') { A.tone(A.now, 'sine', 420, 760, 0.7, 0.07); if (E.list.length > 1 && v === E.list[1].inch) for (let i = 0; i < 9; i++) A.noiseHit(A.now + i * 0.115, 0.07, 'bandpass', 240, 180, 0.13 + i * 0.014, 1.2); } else if (k === 'none') { A.tone(A.now, 'triangle', 300, 170, 0.4, 0.22); } else { A.tone(A.now, 'triangle', 900 - 480 * Math.min(1, r), 300, 0.07, 0.3); A.thud(0.2 + r * 0.45); const big = !E.list[1] || v === E.list[1].inch; if (big) [60, 64, 67, 72].forEach((n, i) => A.pluck(A.now + 0.15 + i * 0.07, 440 * 2 ** ((n - 69) / 12), 0.25)); }
  }
  card(res) {
    const { play, game: G } = this, F = G.treasures, side = res.win === 0 || res.win === 1 ? res.win : 0, c = res.c[side], find = c && F.def('tooth_' + KINDS[c[0]].id) ? 'tooth_' + KINDS[c[0]].id : c ? undefined : null, sz = (x) => (x ? `${inches(x[1])} in` : 'None'), b = this.best || [], best = (s) => (b[s] ? `${inches(b[s].v)} in` : 'None');
    if (res.win == null) {
      const w = this.was && this.was[0], f = b[0] && b[0].fresh; if (this.partial) return { title: c ? `${KINDS[c[0]].name}, ${sz(c)}` : 'Not one tooth', sub: 'Finished for the both of you', cells: [[sz(c), 'this time'], [best(0), 'your biggest ever'], [String(res.n.up[0]), 'teeth dug up']], find };
      return { title: !c ? 'Not one tooth' : f ? (w ? 'Your biggest ever' : `${KINDS[c[0]].name}, ${sz(c)}`) : 'Not your biggest', sub: !c ? 'Swim low, where the gravel is dark' : f ? (w ? `It was ${inches(w.v)} in` : 'One to beat') : `${inches(b[0].v - c[1])} in short of it`, cells: [[sz(c), 'this time'], [best(0), 'your biggest ever'], [String(res.n.up[0]), 'teeth dug up']], find, foot: res.n.ray ? 'The stingray says you woke it' : '' };
    }
    const n = [play.name(0), play.name(1)], w = res.win, l = 1 - w, by = c ? c[3] : -1, d = c && res.c[l] ? c[1] - res.c[l][1] : 0;
    const sub = w < 0 ? 'Neither of you has one' : c[0] === 7 ? 'A megalodon. They are not all that small' : by === l ? `${n[l]} dug it up. ${n[w]} swam off with it` : !res.c[l] ? `${n[l]} came home with nothing` : d < 0.2 ? `By ${inches(d)} of an inch` : res.n.swaps === 0 ? 'And nobody laid a flipper on anybody' : `Dug it up, and still has it`;
    const award = (i) => (by === i && w !== i ? 'Finder, not keeper' : by >= 0 && by !== i && w === i ? 'Lightest flippers' : res.n.toss[i] > res.n.toss[1 - i] ? 'Pickiest beak' : res.n.up[i] > res.n.up[1 - i] ? 'Busiest digger' : 'Best sport');
    return { title: w < 0 ? 'Not one tooth' : `${n[w]} has the biggest`, sub, cells: [[sz(res.c[0]), n[0], 0], [sz(res.c[1]), n[1], 1], [best(0), `${n[0]}'s biggest ever`, 0], [best(1), `${n[1]}'s biggest ever`, 1]], award: [award(0), award(1)], find };
  }

  // ---------------------------------------------------------------- a crude player, for the tests
  robot(dt) {
    const { play, B, game: G } = this, P = play.P, I = G.input, me = play.me; if (!this.live || play.phase !== 'run') return; const b = this.bot || (this.bot = makeBot(Math.random, this.botIs || {}));
    const o = think(b, dt, this.t, B, me, P, play.other, K.at, this.Y(P.pos.x, P.pos.z)); for (const k of ['KeyW', 'KeyE']) I.keys.delete(k); if (o.dig) I.keys.add('KeyE'); else if (o.go) I.keys.add('KeyW'); if (this.my.dig < 0) { P.aimYaw = o.yaw; P.aimPitch = o.pitch; } if (o.dash) I.pressed.add('ShiftLeft'); if (o.look) I.pressed.add('KeyQ');
  }

  // ---------------------------------------------------------------- what is always there: the beds themselves, and the way in from the free sea
  static World = class {
    constructor(play) {
      this.play = play; this.bed = new ToothBed(play.game); this.game = null; const [x, z] = K.at, H = play.game.home;
      play.door({ id: 'teeth', at: new THREE.Vector3(x, this.bed.Y(x, z) + 2.5, z), r: 12, text: 'Dig for shark teeth', when: () => this.bed.group.visible });
      // (the biggest of all stands on its button on the title screen)
      this.tell = () => { let b = 0; for (const k of H.keys('teeth.best.')) b = Math.max(b, (H.get(k) || {}).v || 0); play.badge('teeth', b ? `${inches(b)} in` : ''); }; H.on('teeth.best.', this.tell); this.tell(); this.tellT = 0;
    }
    update(dt) {
      if (this.play.game.state === 'title' && (this.tellT -= dt) <= 0) { this.tellT = 1; this.tell(); }
      const on = (this.game && this.game.live) || this.bed.dist(this.play.game.camera.position) < 80; if (this.bed.group.visible !== on) this.bed.show(on); }
  };
}
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const CSS = `
.teeth-last { position: absolute; left: 50%; top: 58px; transform: translateX(-50%); text-align: center; opacity: 0; transition: opacity 0.3s; pointer-events: none; text-shadow: 0 3px 24px rgba(0,14,24,0.7); white-space: nowrap; }
.teeth-last.on { opacity: 1; } .teeth-last b { display: block; font-family: var(--display); font-weight: 400; font-size: clamp(48px, 5.4vw, 74px); line-height: 0.95; color: #fff; font-variant-numeric: tabular-nums; }
.teeth-last small { display: block; margin-top: 3px; font-size: 14px; font-weight: 500; letter-spacing: 0.02em; color: #ffd98a; } .teeth-last.hot b { color: #ffa48f; }
.teeth-last.tick b { animation: teeth-tick 0.34s cubic-bezier(0.2, 1.7, 0.4, 1); } @keyframes teeth-tick { from { transform: scale(1.38); } to { transform: scale(1); } }
body[data-game=teeth].teeth-late .play-call { top: calc(19vh + 34px); }
.teeth-got { position: absolute; left: 50%; top: 27vh; transform: translate(-50%, 0); text-align: center; white-space: nowrap; opacity: 0; transition: opacity 0.25s; pointer-events: none; color: #fff; text-shadow: 0 2px 20px rgba(0,14,24,0.75), 0 1px 4px rgba(0,14,24,0.6); --c: #fff; }
.teeth-got.good { --c: #ffe6a6; } .teeth-got.bad { --c: #ffb3a1; } .teeth-got.on { opacity: 1; animation: teeth-got 0.32s cubic-bezier(0.2, 1.7, 0.4, 1); }
@keyframes teeth-got { from { transform: translate(-50%, 14px) scale(0.7); } to { transform: translate(-50%, 0) scale(1); } }
.teeth-got b { display: block; font-family: var(--display); font-weight: 400; font-size: clamp(30px, 3.3vw, 44px); line-height: 1.1; color: var(--c); } .teeth-got span { display: block; margin-top: 2px; font-size: 16px; font-weight: 500; }
.teeth-dig { position: absolute; left: 50%; bottom: 122px; transform: translateX(-50%); text-align: center; opacity: 0; transition: opacity 0.2s; pointer-events: none; color: #fff; text-shadow: 0 1px 10px rgba(0,0,0,0.7); }
.teeth-dig.on { opacity: 1; } .teeth-dig i { display: block; width: 190px; height: 7px; margin: 0 auto; border-radius: 5px; background: rgba(4,26,36,0.5); overflow: hidden; } .teeth-dig u { display: block; height: 100%; width: 0; border-radius: 5px; background: linear-gradient(90deg, #ffb43c, #ffe6a6); } .teeth-dig span { display: block; margin-top: 7px; font-size: 17px; font-weight: 500; }
body[data-game=teeth].teeth-lit .play-key { color: #ffe6a6; font-size: 21px; text-shadow: 0 0 16px rgba(255,180,60,0.55), 0 1px 10px rgba(0,0,0,0.7); } body[data-game=teeth].teeth-lit .play-key b { background: rgba(255,190,80,0.34); border-color: #ffd98a; }
body.teeth-over #mDash, body.teeth-over .play-bar { visibility: hidden; }
.teeth-tag { position: absolute; left: 0; top: 0; text-align: center; white-space: nowrap; opacity: 0; pointer-events: none; color: #10303b; text-shadow: 0 0 10px rgba(235,250,250,0.7); --c: #fff; }
.teeth-tag.on { opacity: 1; transition: opacity 0.2s; } body.teeth-card .teeth-tag.on { opacity: 0; }
body[data-game=teeth] .pe-cells b { white-space: nowrap; } body.teeth-two .pe-cells { display: grid; grid-template-columns: repeat(2, minmax(130px, auto)); gap: 12px 30px; } .teeth-tag b { display: inline-block; font-size: 16px; font-weight: 600; line-height: 1.2; padding: 2px 11px 3px; border-radius: 20px; color: var(--c); background: #10303b; text-shadow: none; } .teeth-tag i { display: block; font-style: normal; font-family: var(--display); font-size: clamp(32px, 3.7vw, 50px); line-height: 1.12; font-variant-numeric: tabular-nums; } .teeth-tag span { display: block; font-size: 15px; opacity: 0.9; }`;
