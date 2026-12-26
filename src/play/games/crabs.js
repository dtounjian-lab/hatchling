// Are we there? A nervous crab rides home on her back, before his tea gets cold.
//
//   his nerve    one number, 0 to 1, and everything about him shows it. It climbs with her pace, with quick turns, up high and
//                when something swims over; it falls when she glides. At 1 he lets go. A dash throws him at once
//   the skill    stroke and glide: fast enough for the tea, smooth enough for him
//   off          he falls, he runs in circles on the sand, she scoops him up (E). Eight seconds or so
//   the way      ../crabs-way.js: a current, a manta that passes low, a bend between the rocks, a nurse shark asleep
//   for two      two brothers, one front door. Each window plays its own crab and says how he is ten times a second ('c');
//                a bump is judged by the one who bumps and carried out by the one who is bumped. The lead says who was home first
//
// He himself is in ../crabs-actor.js, every number in ../tune.js.
import * as THREE from 'three';
import { clamp, damp, lerp, smoothstep, wrapAngle } from '../../core/util.js';
import { CRABS as K } from '../tune.js';
import { NervousCrab } from '../crabs-actor.js';
import { CrabWay } from '../crabs-way.js';

const MODES = ['ride', 'fall', 'run', 'hop', 'walk', 'wave'], RATE = 0.1;
const TAU = Math.PI * 2, day = () => new Date().toLocaleDateString('en-CA');
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _f = new THREE.Vector3(), _q = new THREE.Quaternion();
// what he says, and when. Short, and never two things at once
const WORDS = {
  idle: ['Are we there?', 'Is it far?', 'Are we there now?', 'What was that?', 'Do you know the way?', 'I left the kettle on', 'And now?'],
  fast: ['Slower', 'Too fast', 'Must we?', 'I am not a racing crab'], turn: ['Not the corners', 'Whoa', 'Which way is up?'], high: ['Too high', 'I can see everything', 'Down, please'],
  ray: ['Is it gone?', 'Tell me when it is gone', 'I am a stone'], hush: ['Shh', 'Do not wake her'], woke: ['She is awake', 'Go, go, go'], flow: ['It is pushing me', 'Lean, lean'],
  run: ['Help', 'I live here now', 'Everything is sand'], back: ['Never again', 'Nobody saw that', 'I was going to do that anyway'], bump: ['That was my brother', 'Rude'],
  near: ['I see my door', 'Home, home, home'], tea: ['My tea', 'It will be cold'], cold: ['Cold'], good: ['Still warm'],
};

export class CrabRun {
  static meta = {
    id: 'crabs', name: 'Are we there?', tab: 'Crab run', short: 'A nervous passenger', low: true, hold: 2.3,
    line: 'Two nervous brothers, one front door. First one home wins',
    solo: 'Take him home. He falls off if you hurry',
    keys: '<b>E</b> scoop him up',
  };

  constructor(play) {
    this.play = play; const G = play.game;
    this.W = play.worlds.crabs || (play.worlds.crabs = new CrabRun.World(play)); this.way = this.W.way;
    if (!document.getElementById('crabs-css')) { const s = document.createElement('style'); s.id = 'crabs-css'; s.textContent = CSS; document.head.appendChild(s); }
    const hud = document.getElementById('hud') || document.body, mk = (cls, html = '') => { const e = document.createElement('div'); e.className = cls; e.innerHTML = html; hud.appendChild(e); return e; };
    this.bubble = mk('crabs-say'); this.bar = mk('crabs-nerve', '<span>How scared he is</span><i><u></u></i>'); this.fill = this.bar.querySelector('u');
    this.start0 = new THREE.Vector3(); this.cam = { pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 44, follow: 60, lambda: 60 };
    this.C = this.W.crabs.map((c, s) => ({ s, c, mode: 'ride', nerve: 0, cover: 0, pos: new THREE.Vector3(), v: new THREE.Vector3(), to: new THREE.Vector3(), spot: new THREE.Vector3(), ang: 0, dir: 1, t: 0, safe: 0, falls: 0, at: 0, spin: 0, from: new THREE.Vector3(), scream: 0, lastV: new THREE.Vector3(), yaw: 0 }));
    this.live = false;
  }

  // ---------------------------------------------------------------- a round
  setup() {
    const { play } = this, G = play.game; this.live = this.W.playing = true; this.solo = !play.pair;
    this.way.show(true, true); this.way.reset(); this.shell = G.treasures.roll(play.random(8)(), { kind: 'shell' });
    this.home = null; this.wordT = 0; this.sayT = 0; this.words = {}; this.sent = 0; this.bumped = -9; this.done = this.sentHome = false; this.warned = false; this.near = false; this.yr = 0; this.hushT = 0; this.part = false;
    this.way.at(0, _a); this.way.tan(0, _b); const yaw = Math.atan2(_b.x, _b.z);
    for (const q of this.C) {
      const on = q.s === 0 || !this.solo; q.c = this.W.crabs[q.s]; Object.assign(q, { mode: 'ride', nerve: K.start, cover: 0, t: 0, safe: 0, falls: 0, at: 0, scream: 0, heard: false }); q.c.nerve = K.start; q.c.cover = 0; q.c.scrT = 0; q.c.hug = 0; q.c.look = null; q.c.node.visible = on; q.c.node.removeFromParent();
    }
    const side = this.solo ? 0 : (play.me + play.n) % 2 ? 1.9 : -1.9, // (they change sides every round: the current is kinder to one of them)
      x = _a.x + _b.z * side, z = _a.z - _b.x * side; G.player.placeAt(this.start0.set(x, this.way.floor(x, z) + 1.9, z), yaw, 'swim'); this.yaw0 = yaw;
    this.bar.classList.remove('show'); this.hush(); this.frame(-9);
  }
  start() { this.play.game.rig.override = null; this.bar.classList.add('show'); this.sayT = 2.2; }
  stop() {
    if (!this.live) return; this.live = this.W.playing = false; this.play.game.rig.wide = 0; this.bar.classList.remove('show'); this.hush(); this.way.reset();
    for (const q of this.C) { q.c.node.removeFromParent(); q.c.scrT = 0; q.c.cover = 0; q.c.nerve = 0; q.c.dome = 0; q.c.push.set(0, 0, 0); q.c.lift = 0; }
    this.way.show(true); this.W.sit();
  }

  // ---------------------------------------------------------------- where he is
  // on her back: part of that turtle. He sits the wrong way round, because he will not look where he is going: so whoever swims
  // has his face before them all the way
  mount(q) {
    const T = this.play.turtle(q.s), n = q.c.node; if (!T || !T.model) { n.visible = false; return; } const M = T.model, S = M.rig && M.rig.shell, k = K.size / (M.group.scale.x || 1);
    if (n.parent !== M.body) { M.body.add(n); n.rotation.set(0, Math.PI, 0); } n.visible = true; n.scale.setScalar(k); n.position.set(0, S ? S.p[1] + S.s[1] * 0.93 : 0.18, 0); q.c.dome = 0.3; q.c.mode = 'ride';
  }
  free(q) { const n = q.c.node, G = this.play.game; if (n.parent === G.scene) return; if (n.parent) { n.getWorldPosition(q.pos); n.getWorldQuaternion(_q); _f.set(0, 0, 1).applyQuaternion(_q); q.yaw = Math.atan2(_f.x, _f.z); } G.scene.add(n); n.position.copy(q.pos); n.rotation.set(0, q.yaw, 0); n.scale.setScalar(K.size); q.c.dome = 0; }
  headAt(q, v) { return q.c.node.localToWorld(v.set(0, 0.55, 0.3)); }

  // he lets go. why: 'nerve', 'dash', 'bump'
  fall(q, why, x = 0, z = 0) {
    const T = this.play.turtle(q.s), mine = q.s === this.play.me; if (q.mode !== 'ride' || !T) return; this.free(q); q.mode = 'fall'; q.t = 0; q.falls++; q.nerve = 1; q.cover = 0; q.spin = Math.random() < 0.5 ? 1 : -1;
    q.v.copy(T.vel).multiplyScalar(0.45); q.v.y = 2.4; q.v.x += x + (Math.random() - 0.5); q.v.z += z + (Math.random() - 0.5); this.voice('aaah', mine ? 1 : 0.5); this.play.game.particles.bubbles.burst(q.pos, 12, 1.6, 1.2, 0.08, undefined, 0.5);
    if (mine) { this.play.game.rig.shake(0.22); this.play.say(why === 'bump' ? `${this.play.name(1 - q.s)} bumped him off` : why === 'dash' ? 'No dashing' : 'He let go', 'bad', 1300); this.hush(); this.sent = 0; }
  }
  // the crab this window plays
  mine(q, dt) {
    const { play } = this, P = play.P, G = play.game, W = this.way; q.t += dt; q.safe = Math.max(0, q.safe - dt);
    if (q.mode === 'ride') {
      const v = P.vel.length(); this.yr = damp(this.yr, Math.abs(P.yawRate || 0), 10, dt);
      const h = P.pos.y - W.floor(P.pos.x, P.pos.z), fl = W.push(P.pos), easy = K.easy + 1.4 * fl, up = v > easy ? K.fast * ((v - easy) / (8 * K.ride - K.easy)) ** 1.4 : -K.calm * (1 - v / easy); // (being carried by the water is not her doing)
      let d = up, why = up > 0.12 ? 'fast' : ''; const tn = K.turn * Math.max(0, this.yr - K.turnEasy) * clamp(v / 4, 0, 1.2); if (tn > 0.05) { d = Math.max(0, d) + tn; if (tn > 0.25) why = 'turn'; }
      const hi = h - K.high; if (hi > 0) { d = Math.max(0, d) + K.highMore * (0.5 + hi); if (hi > 0.6) why = 'high'; }
      if (fl > 0.05) { d += K.flow.nerve * fl; if (!this.words.flow) this.speak('flow'); }
      // something passes over: he would rather not look. Lying still under it is all right
      let cov = 0; if (W.ray) { const r = Math.hypot(W.rp.x - P.pos.x, W.rp.z - P.pos.z); if (r < K.ray.near) { cov = 1; const f = clamp((v - 1.8) / 2.8, 0, 1); d = Math.max(d, -0.12) + K.ray.nerve * f; if (f > 0.4) why = 'ray'; if (q.cover < 0.5) this.speak('ray', true); } }
      // and somebody asleep
      if (W.shark && W.woke < 0) { const r = Math.hypot(W.bed.x - P.pos.x, W.bed.z - P.pos.z); if (r < K.shark.hear + 7 && !this.words.hush) this.speak('hush', true); if (r < K.shark.hear && (v > K.shark.loud || q.scream > 0)) { if (W.wake()) { play.send('woke', 1); this.woken(); } } }
      if (this.near) d -= 0.05; q.cover = cov; q.nerve = clamp(q.nerve + d * dt, 0, 1); q.scream = Math.max(0, q.scream - dt);
      if (tn > 0.3 && q.nerve > 0.35 && q.scream <= 0) { q.scream = 0.8; q.c.scream(0.7); this.voice('eek', 1); } // (he screams in the corners)
      if (why && q.nerve > 0.5) this.speak(why);
      if (P.dashT > 0) this.fall(q, 'dash'); else if (q.nerve >= 1) this.fall(q, 'nerve', -(P.yawRate || 0) * Math.cos(P.yaw), (P.yawRate || 0) * Math.sin(P.yaw));
    } else if (q.mode === 'fall') {
      q.v.y -= 5.2 * dt; q.v.multiplyScalar(Math.exp(-0.9 * dt)); q.pos.addScaledVector(q.v, dt); const g = W.floor(q.pos.x, q.pos.z); if (q.pos.y < g) { q.pos.y = g; q.mode = 'run'; q.t = 0; q.spot.copy(q.pos); q.ang = Math.random() * TAU; q.dir = q.spin; this.voice('thud', 1); G.particles.sand && G.particles.sand.burst(q.pos, 16, 1.4, 1, 0.14, undefined, 0.6); this.speak('run', true); this.sent = 0; }
    } else if (q.mode === 'run') {
      this.circle(q, dt); if (Math.random() < dt * 0.35) q.dir *= -1; const d = P.pos.distanceTo(_a.copy(q.pos).setY(q.pos.y + 0.5)), I = G.input; q.reach = d < K.scoop;
      if (q.reach && I.tap('KeyE', 'Mouse0')) { q.mode = 'hop'; q.t = 0; q.from.copy(q.pos); this.voice('up', 1); this.sent = 0; }
    } else if (q.mode === 'hop') { this.hop(q); if (q.t > 0.42) { q.mode = 'ride'; q.nerve = K.back; q.safe = K.safe; q.c.hug = 1; this.mount(q); this.speak('back', true); this.voice('on', 1); this.sent = 0; } }
  }
  circle(q, dt) { q.ang += dt * q.dir * 3.1; const r = K.ring + 0.5 * Math.sin(q.ang * 0.7); _b.set(q.spot.x + Math.sin(q.ang) * r, 0, q.spot.z + Math.cos(q.ang) * r); q.pos.x = damp(q.pos.x, _b.x, 9, dt); q.pos.z = damp(q.pos.z, _b.z, 9, dt); q.pos.y = this.way.floor(q.pos.x, q.pos.z); q.yaw = q.ang; }
  hop(q) { const T = this.play.turtle(q.s), u = clamp(q.t / 0.42, 0, 1); if (!T) return; _b.copy(T.pos); _b.y += 0.42; q.pos.lerpVectors(q.from, _b, u * u * (3 - 2 * u)); q.pos.y += Math.sin(u * Math.PI) * 0.9; q.yaw = q.yaw + wrapAngle(T.yaw + Math.PI - q.yaw) * u; }
  // the other one's, as her window tells it
  theirs(q, dt) { q.t += dt; q.safe = Math.max(0, q.safe - dt); if (q.mode === 'ride') return; if (q.mode === 'run') { this.circle(q, dt); if (q.pos.distanceTo(q.to) > 3) q.pos.copy(q.to); } else q.pos.lerp(q.to, 1 - Math.exp(-12 * dt)); }

  // how he looks, whoever's he is
  pose(q, dt) {
    const c = q.c, T = this.play.turtle(q.s); if (q.s === 1 && this.solo) return;
    if (q.mode === 'ride') { this.mount(q); if (T) { _a.copy(T.vel).sub(q.lastV); q.lastV.copy(T.vel); const f = T.yaw, ax = (_a.x * Math.cos(f) - _a.z * Math.sin(f)) / Math.max(dt, 0.008), az = (_a.x * Math.sin(f) + _a.z * Math.cos(f)) / Math.max(dt, 0.008); c.push.set(clamp(ax * 0.06, -1, 1), 0, clamp(az * 0.06, -1, 1)); } }
    else { this.free(q); c.mode = q.mode === 'hop' ? 'fall' : q.mode; c.push.set(0, 0, 0); const n = c.node; n.position.copy(q.pos); if (q.mode === 'fall') n.rotation.set(Math.sin(q.t * 7) * 0.8 * q.spin, q.yaw + q.t * 5 * q.spin, Math.sin(q.t * 9) * 0.6); else n.rotation.set(0, q.yaw, 0); }
    c.nerve = q.nerve; c.cover = q.cover; c.peep = q.cover && Math.sin(this.play.game.time * 1.7 + q.s) > 0.55 ? 1 : 0; c.hug = damp(c.hug, q.mode === 'ride' && q.nerve > 0.82 && !q.cover ? 0.7 : 0, 2.2, dt);
    // (what frightens him most is what he looks at)
    const W = this.way; let look = null; if (q.mode === 'ride' && W.ray) { const p = c.node.getWorldPosition(_a); if (W.rp.distanceTo(p) < 17) look = W.rp; else if (W.shark && W.woke < 7 && W.shark.mesh.position.distanceTo(p) < 13) look = W.shark.mesh.position; else if (this.play.t > 0 && this.way.door.distanceTo(p) < 24) look = this.way.door; } c.look = this.play.phase === 'run' ? look : this.cam.pos;
    c.update(dt);
  }
  woken() { const P = this.play.P, r = this.way.bed.distanceTo(P.pos), q = this.C[this.play.me]; this.voice('shark', clamp(1.3 - r / 30, 0.1, 1)); this.play.game.particles.sand && this.play.game.particles.sand.burst(this.way.bed, 40, 2.6, 1.8, 0.24, undefined, 1); if (r < 12 && q.mode === 'ride') { q.nerve = Math.min(0.97, q.nerve + K.shark.nerve); q.scream = 0.9; q.c.scream(0.9); this.voice('eek', 1); this.speak('woke', true); } }

  // ---------------------------------------------------------------- the two windows
  tell() { const q = this.C[this.play.me], r = (v) => Math.round(v * 20) / 20; this.play.send('c', [MODES.indexOf(q.mode), Math.round(q.nerve * 50) / 50, q.cover ? 1 : 0, r(q.pos.x), r(q.pos.y), r(q.pos.z), Math.round(q.at), q.falls, q.scream > 0 ? 1 : 0, q.safe > 0 ? 1 : 0, r(q.spot.x), r(q.spot.z)]); }
  on(k, d, from) {
    const q = this.C[from]; if (!q || from === this.play.me) return;
    if (k === 'c') {
      const m = MODES[d[0]] || 'ride', was = q.mode; q.nerve = d[1]; q.cover = d[2]; q.to.set(d[3], d[4], d[5]); q.at = d[6]; q.falls = d[7]; q.safe = d[9] ? 0.5 : 0; if (d[8] && !q.heard) { q.c.scream(0.7); this.voice('eek', 0.4); } q.heard = !!d[8];
      if (m !== was) { if (was === 'ride' && m !== 'ride') { this.free(q); q.spin = 1; this.voice('aaah', 0.5); } if (m === 'run') { q.spot.set(d[10], 0, d[11]); q.pos.copy(q.to); q.dir = 1; } if (m === 'hop') q.from.copy(q.pos); q.mode = m; q.t = 0; if (m === 'ride') { q.c.hug = 1; this.mount(q); } }
    } else if (k === 'woke') { if (this.way.wake()) this.woken(); }
    else if (k === 'bump') { const me = this.C[this.play.me]; if (me.mode === 'ride' && me.safe <= 0 && this.play.phase === 'run') { this.play.P.vel.addScaledVector(_a.set(d[0], 0, d[1]), 4); this.fall(me, 'bump', d[0] * 2.4, d[1] * 2.4); } }
    else if (k === 'home') this.arrived(from, d);
  }
  ram(q, P) {
    const o = this.C[1 - q.s], T = this.play.turtle(o.s), t = this.play.t; if (!T || o.mode !== 'ride' || o.safe > 0 || t < 3 || t - this.bumped < 1) return;
    _a.copy(T.pos).sub(P.pos); const d = _a.length(); if (d > K.bump) return; _a.multiplyScalar(1 / Math.max(d, 0.01)); const fast = _a.dot(P.vel) - _a.dot(T.vel); if (fast < K.bumpFast) return;
    this.bumped = t; this.play.send('bump', [Math.round(_a.x * 100) / 100, Math.round(_a.z * 100) / 100]); P.vel.addScaledVector(_a, -3); q.nerve = Math.min(0.95, q.nerve + K.bumpCost); this.speak('bump', true); this.voice('bonk', 1); this.play.game.rig.shake(0.2);
  }
  // somebody is at the door. A moment's grace: the other one may have been there first, and her word is still on its way
  arrived(s, t) { if (this.home && this.home.t <= t) return; this.home = { s, t, wait: this.home ? this.home.wait : 0.35 }; }
  rule(dt, t) {
    if (this.home) { if (this.solo || (this.home.wait -= dt) <= 0) this.end(this.home.s, true, this.home.t); return; }
    if (t >= K.tea) { const [a, b] = this.C; this.end(this.solo ? 0 : Math.abs(a.at - b.at) < 2 ? -1 : a.at > b.at ? 0 : 1, false, K.tea); }
  }
  end(s, home, t) { if (this.done) return; this.done = true; this.play.finish({ win: this.solo ? null : s, home, t: Math.round(t * 10) / 10, left: this.C.map((q) => Math.max(0, Math.round(this.way.len - q.at))), falls: this.C.map((q) => q.falls) }); }
  alone(was) {
    // (his brother lets himself down and is not heard of again)
    this.solo = this.part = true; const [a, b] = this.C;
    if (was === 1) { for (const k of ['mode', 'nerve', 'cover', 't', 'safe', 'falls', 'at', 'spin', 'ang', 'dir', 'yaw', 'scream']) a[k] = b[k]; for (const k of ['pos', 'v', 'spot', 'from', 'lastV']) a[k].copy(b[k]); [a.c, b.c] = [b.c, a.c]; } // (the same crab, on the same back)
    b.c.node.visible = false; b.c.node.removeFromParent(); b.mode = 'ride'; this.home = null;
  }

  // ---------------------------------------------------------------- every frame
  update(dt, t) {
    const { play } = this, P = play.P, G = play.game, W = this.way, run = play.phase === 'run', q = this.C[play.me];
    W.update(dt, Math.max(t, -6), G.time);
    if (play.phase === 'end') { this.finale(dt); return; }
    if (!run) { for (const c of this.C) this.pose(c, dt); this.frame(t); P.pos.copy(this.start0); P.pos.y += Math.sin(G.time * 1.1 + play.me) * 0.05; P.vel.set(0, 0, 0); return; } // (held there: a chapter begun by two moves each of them aside)
    if (G.rig.override === this.cam) G.rig.override = null; G.rig.wide = K.lens; // (a longer lens than usual: he is small, and he is what there is to see)
    P.mod = damp(P.mod, q.mode === 'ride' ? K.ride : K.chase, 4, dt);
    const f = W.push(P.pos); if (f > 0) P.vel.addScaledVector(W.fd, K.flow.push * f * 2.2 * dt);
    if (P.pos.y > -1.4) P.vel.y -= (P.pos.y + 1.4) * 14 * dt;
    q.at = W.s(P.pos);
    this.mine(q, dt); if (!this.solo) { this.theirs(this.C[1 - play.me], dt); this.ram(q, P); }
    for (const c of this.C) this.pose(c, dt);
    // home
    const d = Math.hypot(P.pos.x - W.door.x, P.pos.z - W.door.z); if (!this.near && d < 26) { this.near = true; this.speak('near', true); } W.ajar = d < 13 && q.mode === 'ride' ? 0.35 : 0;
    if (q.mode === 'ride' && d < K.home && P.pos.y < W.door.y + 5 && !this.sentHome) { this.sentHome = true; play.send('home', play.t); this.arrived(play.me, play.t); }
    if (play.lead) this.rule(dt, play.t); if (play.phase !== 'run') return;
    if (!this.solo && (this.sent -= dt) <= 0) { this.sent = RATE; this.tell(); }
    this.screen(dt, t, q);
  }
  screen(dt, t, q) {
    const { play } = this, W = this.way, left = Math.max(0, K.tea - t), c = Math.ceil(left), off = q.mode !== 'ride';
    const say = (o) => { const d = Math.max(0, Math.round(W.len - o.at)); return { v: o.mode === 'ride' ? `${d}` : 'off', k: clamp(o.at / W.len, 0, 1), hot: left < 20 && o.mode === 'ride' }; };
    play.score(say(this.C[0]), this.solo ? null : say(this.C[1]), `Tea ${Math.floor(c / 60)}:${String(c % 60).padStart(2, '0')}`);
    // the way: his door, and between here and there a mark a little ahead on the shells. When he is off: him
    if (off) { play.pin(0, q.mode === 'run' ? _a.copy(q.pos).setY(q.pos.y + 1.3) : null, 'Him', '#ffb08a'); play.pin(1, null); }
    else { const s = q.at + 15, end = s > W.len - 3; W.at(Math.min(s, W.len), _a); _a.y += end ? 3.6 : 1.4; play.pin(0, _a, end ? 'Home' : 'To his home', '#ffe2a8'); play.pin(1, null); }
    play.whereIs(2);
    play.keyHint(q.mode === 'run' ? (q.reach ? '<b>E</b> Scoop him up' : 'He is running in circles') : '');
    this.fill.style.width = `${Math.round(q.nerve * 100)}%`; const h = 1 - q.nerve; this.fill.style.background = h > 0.5 ? '#8ff0dc' : h > 0.22 ? '#ffd66b' : '#ff7a5c'; this.bar.classList.toggle('show', !off); this.bar.classList.toggle('bad', q.nerve > 0.78);
    if (left < 20 && !this.warned) { this.warned = true; this.speak('tea', true); }
    // his small talk
    this.sayT -= dt; if (this.sayT <= 0 && !off) { this.speak('idle'); this.sayT = 7 + Math.random() * 5; }
    this.bub(dt, q);
  }
  // ---- words beside him, one at a time
  speak(kind, now = false) {
    if (this.wordT > (now ? 1.1 : -1.6)) return; const L = WORDS[kind], i = ((this.words[kind] ?? Math.floor(Math.random() * L.length)) + 1) % L.length; this.words[kind] = i; this.bubble.textContent = L[i]; this.bubble.classList.add('show'); this.wordT = 1.7 + L[i].length * 0.03; this.sayT = Math.max(this.sayT, 4.5); this.voice('talk', 0.7, L[i].length);
  }
  hush() { this.wordT = -9; this.bubble.classList.remove('show'); }
  bub(dt, q) {
    this.wordT -= dt; if (this.wordT <= 0) this.bubble.classList.remove('show'); const p = this.headAt(q, _a).project(this.play.game.camera); if (p.z > 1) { this.bubble.style.opacity = 0; return; } this.bubble.style.opacity = '';
    const x = clamp((p.x * 0.5 + 0.5) * innerWidth + 46, 20, innerWidth - 230), y = clamp((-p.y * 0.5 + 0.5) * innerHeight - 6, innerHeight * 0.36, innerHeight - 170); this.bubble.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
    if (this.wordT > 0) { const G = this.play; G.shyX = x + 80; G.shyY = y + 48; } // (a name mark makes room for what he says)
  }

  // before "go": him, from close behind, looking back at whoever is to carry him
  frame(t) {
    const G = this.play.game, C = this.cam; if (!(t < -1.35 || t === -9)) { if (G.rig.override === C) G.rig.override = null; return; }
    const P = this.play.P, r = this.solo ? 3.9 : 7.6, a = this.yaw0 + Math.PI - (this.solo ? 0.3 : 0); C.fov = 44; if (this.solo) _a.copy(P.pos); else this.way.at(0, _a).setY(P.pos.y);
    C.pos.set(_a.x + Math.sin(a) * r, _a.y + 1.25, _a.z + Math.cos(a) * r); C.look.set(_a.x, _a.y + (this.solo ? 1.1 : 1.35), _a.z);
    if (G.rig.override !== C) { G.rig.override = C; G.rig.blend = 1; G.rig.pos.copy(C.pos); G.rig.look.copy(C.look); G.rig.fov = C.fov; }
    // (he looks into the lens. He thinks about what is to come. He would rather not)
    if (t > -9) for (const q of this.C) { q.nerve = K.start + 0.55 * smoothstep(-4.6 + q.s * 0.3, -3.2, t) - 0.45 * smoothstep(-1.9, -1.35, t); q.cover = t > -3.3 + q.s * 0.35 && t < -2 ? 1 : 0; }
  }
  over(res) {
    const { play } = this, G = play.game; this.done = true; this.finT = 0; this.cut = this.snapped = false; this.hush(); this.bar.classList.remove('show'); play.P.mod = 1; this.fin = this.solo ? 0 : res.win < 0 ? 0 : res.win; this.said = 0; this.sentHome = false;
    if (play.lead && res.home) G.home.set('crabs.home', { day: day(), by: String(play.name(this.fin)).slice(0, 24) });
    play.keyHint(''); play.pin(0, null); play.pin(1, null); play.game.rig.wide = 0; if (res.home) this.voice('home', 1);
  }
  // at the door: he gets down, waves, and is gone
  finale(dt) {
    const { play } = this, G = play.game, W = this.way, C = this.cam, T = (this.finT += dt), res = play.res || {}, P = play.P; if (T < 0.15) { for (const q of this.C) this.pose(q, dt); return; }
    const e = T - 0.15, s = play.me, first = s === this.fin, y = W.home.position.y; this.C.forEach((q) => { if (q.s === this.fin) return; q.mode = 'ride'; q.cover = 0; q.nerve = 0.62; });
    // the one who brought him lies by the door, the other farther out
    W.step_(first ? -4.1 : 4.3, 1.1, _a); P.pos.set(_a.x, Math.max(_a.y + 1.5, y + 1.9) + 0.1 * Math.sin(G.time * 1.2 + s), _a.z); P.vel.set(0, 0, 0); P.yaw = P.aimYaw = W.doorYaw + (first ? 1.1 : -1.1); P.pitch = P.aimPitch = 0; P.roll = 0.04 * Math.sin(G.time + s);
    const q = this.C[this.fin], c = q.c; this.free(q); q.mode = 'walk'; c.nerve = res.home ? 0.1 : 0.55; c.cover = 0; c.scrT = 0; c.hug = 0; c.look = C.pos; c.lift = 0;
    // sideways to the mat, one look back, and in
    const z = e < 0.6 ? lerp(4.4, 2.75, smoothstep(0, 0.6, e)) : e < 1.5 ? 2.75 : lerp(2.75, 0.4, smoothstep(1.5, 1.92, e)), wv = e >= 0.6 && e < 1.5; W.step_(e < 0.6 ? lerp(-0.9, 0, smoothstep(0, 0.6, e)) : 0, z, q.pos); if (z < 2.6) q.pos.y = Math.max(q.pos.y, y + 0.46);
    c.mode = wv && res.home ? 'wave' : wv ? 'ride' : 'walk'; c.speed = wv ? 0 : 3; const face = wv ? W.doorYaw + 0.25 : W.doorYaw + Math.PI / 2; q.yaw = e < 0.05 ? face : q.yaw + wrapAngle(face - q.yaw) * (1 - Math.exp(-14 * dt)); c.node.visible = e < 1.9; c.node.position.copy(q.pos); c.node.rotation.set(0, q.yaw, 0); c.update(dt);
    this.C.forEach((o) => { if (o !== q) this.pose(o, dt); });
    W.ajar = e > 0.45 && e < 1.92 ? 1 : 0; if (e > 2.05 && this.said < 2) { this.said = 2; this.voice(res.home ? 'click' : 'slam', 1); if (!res.home) G.rig.shake(0.2); }
    if (wv && this.said < 1) { this.said = 1; this.wordT = -9; this.speak(res.home ? 'good' : 'cold', true); }
    W.step_(this.solo ? 2.2 : 0.7, 9.2, C.pos); C.pos.y = Math.max(C.pos.y + 1.2, y + 2.3); W.step_(this.solo ? -0.9 : 0.1, 1.8, C.look); C.look.y = y + 1.75; C.fov = this.solo ? 46 : 54; if (!this.cut) { this.cut = true; G.rig.override = C; G.rig.pos.copy(C.pos); G.rig.look.copy(C.look); G.rig.fov = C.fov; } G.rig.blend = 1; this.bub(dt, q);
    if (!this.snapped && e > 1.15) { this.snapped = true; play.snap(res.home ? 'Home, and the tea still warm' : 'Home. The tea was cold'); }
  }

  card(res) {
    const { play } = this, sec = (v) => `${v.toFixed(1)} s`, f = res.falls, off = (n) => (n === 0 ? 'He never let go' : n === 1 ? 'He let go once' : n === 2 ? 'He let go twice' : `He let go ${n} times`), find = this.shell;
    if (res.win == null) {
      if (!res.home) return { title: 'Cold tea', sub: `${res.left[0]} more to his door`, cells: [[String(f[0]), 'times he let go'], [String(res.left[0]), 'still to go']], find: null };
      const b = this.part ? { best: null } : play.record('crabs', res.t, true); return { title: off(f[0]), sub: this.part ? 'Finished for the both of you' : b.fresh ? (b.was ? `Your best yet. It was ${sec(b.was)}` : 'He pays with his second best shell') : `Your best is ${sec(b.best)}`, cells: [[sec(res.t), 'to his door'], [`${Math.round(K.tea - res.t)} s`, 'before the tea was cold']], find };
    }
    const w = res.win, title = !res.home ? (w < 0 ? 'Cold tea for both' : `${play.name(w)} was nearer`) : `${play.name(w)} had him home first`, sub = !res.home ? 'The tea was cold' : `His brother had ${res.left[1 - w]} to go`;
    return { title, sub, cells: [[res.home ? sec(res.t) : '1:30', 'on the clock'], [String(f[0]), `${play.name(0)} lost him`, 0], [String(f[1]), `${play.name(1)} lost him`, 1]], find, award: [0, 1].map((i) => (f[i] < f[1 - i] ? 'Smoothest ride' : i === w ? 'Fastest home' : f[i] > f[1 - i] ? 'Most dropped' : 'Best sport')) };
  }

  // ---------------------------------------------------------------- sounds: a thin, dry voice
  voice(kind, v = 1, n = 0) {
    const A = this.play.game.audio; if (!A || !A.ready) return; const t = A.now, T = (at, f0, f1, d, g) => { A.tone(t + at, 'triangle', f0, f1, d, g * v); A.tone(t + at, 'square', f0 * 2, f1 * 2, d, g * 0.12 * v); };
    if (kind === 'talk') { for (let i = 0; i < clamp(Math.round(n / 3), 2, 7); i++) { const f = 620 + Math.random() * 260; T(i * 0.085, f, f * (0.9 + Math.random() * 0.25), 0.055, 0.1); } }
    else if (kind === 'eek') { for (let i = 0; i < 6; i++) T(i * 0.085, 1150 + (i % 2) * 210 - i * 14, 1230 + (i % 2) * 210 - i * 14, 0.09, 0.13); }
    else if (kind === 'aaah') { for (let i = 0; i < 12; i++) T(i * 0.075, 1280 - i * 52 + (i % 2) * 120, 1240 - i * 52 + (i % 2) * 120, 0.08, 0.14); }
    else if (kind === 'up') { T(0, 520, 940, 0.16, 0.16); A.noiseHit(t, 0.2, 'bandpass', 500, 1700, 0.2 * v, 1); }
    else if (kind === 'on') { for (let i = 0; i < 4; i++) A.noiseHit(t + i * 0.035, 0.02, 'bandpass', 2600 - i * 200, 2000, 0.22 * v, 4); T(0.16, 700, 560, 0.18, 0.1); }
    else if (kind === 'thud') { A.noiseHit(t, 0.12, 'lowpass', 700, 180, 0.32 * v, 0.8); T(0.02, 900, 500, 0.09, 0.12); }
    else if (kind === 'bonk') { A.tone(t, 'sine', 260, 120, 0.12, 0.4 * v); A.noiseHit(t, 0.05, 'bandpass', 1500, 900, 0.25 * v, 2); }
    else if (kind === 'shark') { A.noiseHit(t, 0.9, 'lowpass', 520, 120, 0.5 * v, 0.7); A.tone(t, 'sine', 70, 44, 0.8, 0.4 * v); }
    else if (kind === 'click' || kind === 'slam') { const g = kind === 'slam' ? 1.7 : 1; A.noiseHit(t, 0.05, 'bandpass', 1900, 800, 0.24 * v * g, 2); A.tone(t, 'sine', 190, 96, 0.13, 0.26 * v * g); }
    else if (kind === 'home') { [67, 71, 74, 79].forEach((m, i) => A.pluck(t + i * 0.09, 440 * 2 ** ((m - 69) / 12), 0.2 * v)); }
  }

  // ---------------------------------------------------------------- a crude player, for the tests: strokes until he is too frightened, glides until he is not, and now and then forgets
  robot(dt) {
    if (this.play.phase !== 'run' || this.done) return; const { play } = this, P = play.P, I = play.game.input, W = this.way, q = this.C[play.me], R = Math.random;
    const B = (this.bots ||= {})[play.n] ||= { hot: 0.6 + 0.36 * R(), cool: 0.25 + 0.3 * R(), late: 0.15 + 0.4 * R(), aim: 0.06 + 0.22 * R(), ph: R() * 9, care: R(), mean: R(), go: true, see: 0 };
    for (const k of ['KeyW', 'KeyA', 'KeyD', 'Space', 'KeyC']) I.keys.delete(k); B.see = damp(B.see, q.nerve, 1 / B.late, dt); let go = true;
    if (q.mode === 'ride') {
      W.at(q.at + 6.5, _a); _a.y += 1.8; const o = this.solo ? null : this.C[1 - play.me], T = o && play.turtle(1 - play.me);
      if (T && o.mode === 'ride' && B.mean > 0.45 && q.nerve < 0.5 && T.pos.distanceTo(P.pos) < 6) _a.copy(T.pos);
      if (B.see > B.hot) B.go = false; else if (B.see < B.cool) B.go = true; go = B.go;
      const v = P.vel.length(); if (B.care > 0.3 && W.ray && Math.hypot(W.rp.x - P.pos.x, W.rp.z - P.pos.z) < K.ray.near && v > 2.2) go = false; if (B.care > 0.4 && W.shark && W.woke < 0 && W.bed.distanceTo(P.pos) < K.shark.hear + 2.5 && v > K.shark.loud - 0.6) go = false;
    } else { _a.copy(q.pos); _a.y += 0.9; const d = _a.distanceTo(P.pos); go = d > 2.2; if (q.reach && R() < dt * 5) I.pressed.add('KeyE'); }
    if (go) I.keys.add('KeyW'); _b.copy(_a).sub(P.pos); const yaw = Math.atan2(_b.x, _b.z) + B.aim * Math.sin(play.t * 1.4 + B.ph), pit = clamp(Math.atan2(_b.y, Math.hypot(_b.x, _b.z)), -0.7, 0.7), e = clamp(wrapAngle(yaw - P.yaw), -1, 1);
    P.aimYaw = P.yaw + damp(wrapAngle(P.aimYaw - P.yaw), e, 5, dt); P.aimPitch = damp(P.aimPitch, pit, 5, dt);
  }

  // ---------------------------------------------------------------- what stays: the two of them at the start of the way, not setting out; or by their teapot, on the day they were brought there
  static World = class {
    constructor(play) {
      this.play = play; const G = play.game; this.way = new CrabWay(G); this.crabs = [new NervousCrab(0), new NervousCrab(1)]; this.playing = false; this.spots = [new THREE.Vector3(), new THREE.Vector3()]; this.look = new THREE.Vector3(); this.scareT = 0;
      this.door = play.door({ id: 'crabs', at: new THREE.Vector3(), r: 7, text: 'Two crabs who want to go home', when: () => !this.playing && this.way.group.visible });
      G.home.on('crabs.', () => { if (!this.playing) this.sit(); }); this.sit();
    }
    sit() {
      const r = this.play.game.home.get('crabs.home'), W = this.way, there = (this.there = !!(r && r.day === day())); this.door.text = there ? 'They went out again. Take them home?' : 'Two crabs who want to go home';
      W.at(0, _a); W.tan(0, _b); const yaw = there ? W.doorYaw : Math.atan2(_b.x, _b.z) + 2.6;
      this.crabs.forEach((c, i) => { const p = this.spots[i], s = i ? 0.85 : -0.85; if (there) W.step_(1.9 + i * 1.7, 3.0 + i * 0.5, p); else { p.set(_a.x + _b.z * s, 0, _a.z - _b.x * s); p.y = W.floor(p.x, p.z); } this.play.game.scene.add(c.node); c.node.position.copy(p); c.node.rotation.set(0, yaw + (i ? 0.35 : -0.35), 0); c.node.scale.setScalar(K.size); c.mode = 'ride'; c.nerve = there ? 0 : 0.2; c.cover = 0; c.dome = 0; c.hug = 0; c.node.visible = true; c.look = null; });
      this.door.at.copy(this.spots[0]).add(this.spots[1]).multiplyScalar(0.5); this.door.at.y += 1;
    }
    update(dt) {
      if (this.playing) return; const G = this.play.game, P = G.player, W = this.way, cam = G.camera.position; let far = 1e9; for (let i = 0; i < W.pts.length; i += 12) far = Math.min(far, W.pts[i].distanceTo(cam)); const on = far < 75; if (W.group.visible !== on) W.show(on); if (on) { W.update(dt, G.time % 1e4, G.time); W.group.visible = W.inSight(G); } // (not drawn while it is behind her or to the side)
      const d = this.spots[0].distanceTo(P.pos), near = d < 60; for (const c of this.crabs) c.node.visible = near; if (!near) return;
      // they hear her come: eyes up, then flat on the sand, then one eye again
      this.look.copy(P.headPos || P.pos); const v = P.vel.length(), scare = d < 9 && v > 5 ? 1 : 0; this.scareT = scare ? 1.6 : this.scareT - dt;
      this.crabs.forEach((c, i) => { c.look = d < 16 ? this.look : null; c.nerve = this.there ? (d < 9 ? 0 : 0.05) : this.scareT > 0 ? 0.95 : d < 9 ? 0.4 : 0.2; c.cover = this.scareT > 0.5 && !this.there ? 1 : 0; c.peep = i; c.mode = this.there && d < 12 && i === 0 ? 'wave' : 'ride'; c.update(dt); });
    }
  };
}

const CSS = `
.crabs-say { position: absolute; left: 0; top: 0; padding: 6px 13px 7px; border-radius: 14px 14px 14px 3px; font-size: 16px; line-height: 1.2; white-space: nowrap; color: #0d2b35; background: rgba(255,248,232,0.94); box-shadow: 0 4px 18px rgba(0,20,30,0.28); opacity: 0; pointer-events: none; will-change: transform; }
.crabs-say:not(.show) { opacity: 0 !important; } .crabs-say.show { opacity: 1; }
.crabs-nerve { position: absolute; left: 50%; bottom: 122px; padding: 6px 14px; border-radius: 20px; background: rgba(4,26,36,0.42); transform: translateX(-50%); display: flex; align-items: center; gap: 10px; font-size: 13px; color: #fff; opacity: 0; transition: opacity 0.3s; text-shadow: 0 1px 8px rgba(0,0,0,0.6); pointer-events: none; }
.crabs-nerve.show { opacity: 1; } .crabs-nerve i { display: block; width: 130px; height: 6px; border-radius: 4px; background: rgba(255,255,255,0.18); overflow: hidden; } .crabs-nerve u { display: block; height: 100%; width: 0; border-radius: 4px; background: #8ff0dc; }
.crabs-nerve.bad { animation: crabs-shake 0.16s linear infinite; }
@keyframes crabs-shake { 0%, 100% { transform: translateX(-50%); } 50% { transform: translateX(calc(-50% + 2px)); } }`;
