// Monsters in the deep: who comes when, how it is announced, and what it does. The place is in world/deepPlace.js, each
// animal in a file of its own (deepSquid, deepShark, deepEel, deepSiphon, deepLegend), the sounds in deepSound.js.
//
// A dive is a string of beats: one or two signs, silence, a reveal, calm, and round again. One turtle decides them (the
// host when both are down there, else whoever is down) and tells the other in a message with a start time, a place and
// a direction; everything that moves is then worked out from the shared clock, so both see the same. Alone the same
// code runs without a room.
//
// Nothing here can hurt her, nothing holds her, and going up ends it: whatever is there goes back into the dark.
import * as THREE from 'three';
import { clamp, lerp, smoothstep, mulberry32, damp } from '../core/util.js';
import { groundHeight } from '../world/terrain.js';
import { clearLine } from '../world/colliders.js';
import { U } from '../core/shared.js';
import { DeepPlace } from '../world/deepPlace.js';
import { DeepFind } from '../world/deepFind.js';
import { DROP, brinkZ } from '../world/deepGround.js';
import { GLOW, curve, deepMaterial, sheet, join, quiet } from './deepKit.js';
import { Squid } from './deepSquid.js';
import { GoblinShark } from './deepShark.js';
import { GulperEel } from './deepEel.js';
import { Siphonophore } from './deepSiphon.js';
import { Legend, WALL } from './deepLegend.js';
import { DeepSound } from './deepSound.js';

// ---------------------------------------------------------------- the numbers that decide the feeling (seconds and units)
export const DEEP = {
  // she is "down there" from here on (below this and beyond the brink), and up again above the second for so long
  down: { y: -110, z: -1052 }, up: { y: -97, z: -1036, for: 2.5 },
  first: 3.5, // from going over the brink to the first sign
  // how long each sign lasts. pass: something crosses in front of the glow. dark: the small lights go out one after
  // another. low: a call from far off, and the glow breathes. bubbles: a great breath from below. fish: small ones flee
  // upward past her. eye: one eye opens in the black, looks, and shuts
  sign: { pass: 11, dark: 7.5, low: 9, bubbles: 7.5, fish: 6, eye: 9 },
  twoSigns: 0.5, // how often there are two signs before the silence instead of one (never before the first reveal of a dive)
  hush: [4.5, 7], // silence: no music, hardly any water, the glow sinks
  show: { gulper: 27, goblin: 27, squid: 42, siphon: 44, legend: 44 }, // the reveals
  calm: [11, 19], // light and music come back, time to look
  // where each may come (its deepest and shallowest y), and how likely it is there: the deeper, the bigger
  where: { gulper: [-108, -185, 1], goblin: [-108, -232, 1.2], squid: [-138, -270, 1.5], siphon: [-150, -270, 1.5] },
  legend: { below: -196, every: 3, after: 1 }, // the legend: only below this, one dive in so many, after so many others
  hushDeep: 0.96, showHush: 0.55, signHush: 0.35, // how far music and water sink: in the silence, in a reveal, in a sign
  invite: { from: -962, to: -1062, x: 200 }, // the invitation: between these two z, once a life
  line: 'Something is glowing down there. Go and see, if you dare',
  // a good look around: so many reveals, or so long down there. Then the way up is shown (she may stay as long as she likes)
  look: { shows: 2, for: 125, most: 170, again: 50 }, up_: 'The light is waiting above. Swim up whenever you like',
};

// ---------------------------------------------------------------- ways: keys of [t, right, up, forward] seen from her
function way(keys) { const c = [1, 2, 3].map((i) => curve(keys.map((k) => [k[0], k[i]]))); return (t, o) => o.set(c[0](t), c[1](t), c[2](t)); }
const WAY = {
  eel: way([[0, 10, -2, 12], [3, 5.5, -0.6, 10.5], [5.5, 0.6, 0.6, 9.4], [7.4, -2.3, 1.2, 8.2], [8.9, -2.7, 1.4, 7.0], [9.8, -2.2, 1.4, 6.3], [10.9, -0.5, 1.2, 4.9], [12.5, 0.9, 1.1, 4.1], [16, 2.3, 1.1, 3.9], [19.5, 2.6, 0.9, 4.4], [22.5, 4.4, -0.6, 6.2], [27, 12, -4.5, 13]]),
  shark: way([[0, -17, 1.8, 17], [5, -8.5, 1.1, 10], [9, -2.6, 0.7, 6.9], [12, 1.6, 0.5, 6.0], [13.4, 3.2, 0.5, 5.9], [16, 6.3, 1.0, 6.6], [18.6, 7.4, 2.1, 4.6], [21, 3.6, 3.2, 3.1], [24, -4.5, 3.0, 4.2], [28, -18, 1.5, 10]]),
  squid: way([[0, -0.8, 0.8, 12.5], [7, -0.8, 0.7, 11.5], [12.5, -1.2, 0.6, 7.6], [18, -1.2, 0.7, 7.0], [23.5, -0.5, 1.1, 9.2], [31, -0.4, 1.3, 9.3], [35, 0.4, 2.8, 13], [42, 2.5, 10, 34]]),
  squidTo: way([[0, 0.96, 0.03, 0.1], [12.5, 0.96, 0, -0.12], [18, 0.9, 0, -0.3], [23.5, 0.22, -0.06, -1], [31, 0.14, -0.07, -1], [42, 0.02, -0.3, -1]]),
};
const SNAP = 13.4, GULP = 9.0; // when the jaws shoot out; when the hood opens
const bump = (t, a, b, c, d) => smoothstep(a, b, t) * (1 - smoothstep(c, d, t)); // up from a to b, down again from c to d

const _up = new THREE.Color(0.7, 0.95, 1), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), UP = new THREE.Vector3(0, 1, 0), _near = { s: 0, d: 0 };

export class Deep {
  constructor(game) {
    this.game = game; this.place = new DeepPlace(game); this.find = new DeepFind(game, this.place); this.sound = new DeepSound(game);
    this.beat = null; this.dive = null; this.isDown = false; this.mateDown = false; this.k = 0; this.hush = 0; this.log = [];
    this.at = new THREE.Vector3(); this.f = new THREE.Vector3(); this.r = new THREE.Vector3(); this.aim = new THREE.Vector3();
    this.seen = {}; this.upT = 0; this.did = {}; this.seed = null; this.waveT = 0;
  }
  async load(T) {
    const fine = T.id !== 'low', G = this.place.group, beat = () => new Promise((r) => setTimeout(r, 0));
    await this.place.load(T);
    this.squid = new Squid(fine); await beat(); this.shark = new GoblinShark(fine); this.eel = new GulperEel(fine); await beat();
    this.siphon = new Siphonophore(fine); await beat(); this.legend = new Legend(fine); await beat();
    this.school = new School(fine); this.find.load();
    G.add(this.squid.mesh, this.shark.mesh, this.eel.mesh, this.eel.shrimp, this.siphon.mesh, this.legend.mesh, this.legend.fluke, this.school.mesh, this.school.bait);
    this.actors = [this.squid.mesh, this.shark.mesh, this.eel.mesh, this.eel.shrimp, this.siphon.mesh, this.legend.mesh, this.legend.fluke, this.school.mesh, this.school.bait]; this.hide(); this.ready = true;
  }
  get notes() { const S = this.game.stats || (this.game.stats = {}); return S.deep && S.deep.seed === this.seed ? S.deep : (S.deep = { seed: this.seed, dives: 0, last: [], found: false, x: null }); }
  // while something is going on down there the story does not move on by itself
  get holds() { const N = this.game.net, m = N && N.active ? this.game.players.find((p) => p.remote) : null; return this.isDown || !!(m && m.pos.y < DEEP.up.y && m.pos.z < DEEP.up.z); } // (nor while the other one is)

  // ---------------------------------------------------------------- every frame, after the atmosphere
  update(dt, time) {
    const G = this.game, L = this.place, P = G.player; this.dt = dt;
    if (!L.ready || !this.ready) return; // (the place is there a moment before those who live in it)
    const seed = (G.skySeed ?? G.worldSeed) >>> 0;
    if (seed !== this.seed) this.newLife(seed);
    L.update(dt, G.camera, time);
    const here = L.group.visible;
    if (!here) { if (this.awake) this.sleep(); this.invite(); return; }
    if (this.test) { this.test(dt, time); return; }
    this.awake = true;
    this.invite();
    // who is down there, and who decides
    const N = G.net, mate = N && N.active ? G.players.find((p) => p.remote) : null, story = G.state === 'play' && G.chapterIndex >= 3 && G.chapterIndex <= 6;
    const low = story && P.alive && P.pos.y < DEEP.down.y && P.pos.z < DEEP.down.z, high = !story || !P.alive || P.pos.y > DEEP.up.y || P.pos.z > DEEP.up.z;
    if (!this.isDown && low) { this.isDown = true; this.upT = 0; this.notes.been = true; } else if (this.isDown) { this.upT = high ? this.upT + dt : 0; if (this.upT > DEEP.up.for || !story) { this.isDown = false; this.leave(); } }
    this.mateDown = !!mate && mate.pos.y < (this.mateDown ? DEEP.up.y : DEEP.down.y) && mate.pos.z < (this.mateDown ? DEEP.up.z : DEEP.down.z);
    const lead = this.isDown && (!this.mateDown || N.isHost); this.leads = lead;
    this.aim.copy(lead || !this.mateDown ? P.pos : mate.pos);
    if (lead) this.think(time);
    this.run(dt, time);
    if (this.find.update(dt, time)) this.took();
    this.tell(dt); this.showUp(dt, time);
  }
  // After a good look around: one line, spoken once, the way up on the compass and in the goal line (chapters), and now and
  // then a string of small lights that rises past her toward it. Never while something is showing itself
  showUp(dt, time) {
    if (!this.isDown) { this.downT = 0; this.enough = false; return; }
    this.downT = (this.downT || 0) + dt; const L = DEEP.look, b = this.beat, n = this.dive ? this.dive.shown.length : 0, calm = !b || b.k === 'calm' || b.k === 'wait' || b.k === 'end';
    if (!this.enough) { if (calm && ((n >= L.shows && b.k === 'calm') || this.downT > L.for) || this.downT > L.most) { this.enough = true; this.upSaid = this.downT; this.riseT = 7; this.speak(DEEP.up_, 300); } return; }
    if (this.downT > this.upSaid + L.again && calm) { this.upSaid = this.downT; this.riseT = 7; }
    if (this.riseT > 0) {
      this.riseT -= dt; this.riseN = (this.riseN || 0) + dt * 16; const P = this.game.player.pos;
      for (; this.riseN > 1; this.riseN--) { const u = Math.random(); this.game.particles.glow.spawn(P.x + (Math.random() - 0.5) * 1.6, P.y + 1.5 + u * 13, P.z + 1 + u * 7 + (Math.random() - 0.5) * 1.6, 0, 1.6, 0.8, 1.7, 0.09 + 0.05 * u, _up); }
    }
  }
  // one line in the middle of the water
  speak(text, wait = 900) {
    const e = document.createElement('div'); e.className = 'shell-name'; e.style.cssText = 'left:50%;top:27%;transition:opacity 1.6s,transform 1.6s'; e.innerHTML = '<b style="font-size:22px"></b>'; e.firstChild.textContent = text;
    (document.getElementById('hud') || document.body).appendChild(e); setTimeout(() => e.classList.add('show'), wait); setTimeout(() => e.classList.remove('show'), wait + 6700); setTimeout(() => e.remove(), wait + 8700);
  }
  newLife(seed) {
    this.seed = seed; const L = this.place, n = this.notes;
    L.layout(seed); this.find.lay(seed, n.found);
    if (n.x !== null) { L.lead(n.x, n.y); L.trail = L.trailWant = 1; L.leg = L.legWant = n.leg || 0.4; L.lit = L.litWant = n.leg >= 1 ? 1 : 0; }
    this.beat = null; this.dive = null;
  }
  sleep() { this.awake = false; this.beat = null; this.hide(); this.k = 0; this.hush = 0; this.place.heart = 0; this.isDown = this.mateDown = false; this.lampOff(); const A = this.game.audio; if (A) A.hush = 0; if (this.place.outWant) this.place.rekindle(1); }
  hide() { for (const m of this.actors) m.visible = false; }

  // ---------------------------------------------------------------- the invitation: once a life, near the edge
  invite() {
    const G = this.game, P = G.player, n = this.notes, i = G.chapterIndex, C = G.chapter;
    const busy = i === 4 || i === 5; if (n.x !== null) this.place.trailWant = busy ? 0 : 1; if (busy) return; // (with the school and with her mate she has something else to do: no lights, and nothing said)
    if (n.x !== null || !P || G.state !== 'play' || !P.alive || P.mode !== 'swim' || i < 3 || i > 6 || G.travelTo !== null) return;
    if (i === 3 && !(C && P.growth >= (C.deepGate || 0.75))) return;
    const I = DEEP.invite, z = P.pos.z; if (z > I.from || Math.abs(P.pos.x) > I.x || !this.place.ready) return;
    this.open(P.pos.x + clamp(P.vel.x * 2, -8, 8), P.pos.y, z > I.to && !this.isDown); // (over the edge already: the lights are simply there)
    if (G.net && G.net.active) G.net.event('deep', { k: 'invite', x: n.x, y: n.y });
  }
  // the string of light begins where she is and goes over the edge
  open(x, y, say) {
    const n = this.notes, L = this.place; n.x = Math.round(clamp(x, -150, 150) * 10) / 10; n.y = Math.round(clamp(y - 4, -66, -16)); n.leg = 0.42;
    L.lead(n.x, n.y); L.trailWant = 1; L.legWant = n.leg;
    if (!say) return; this.sound.invite();
    this.speak(DEEP.line);
  }
  leg(k) { const n = this.notes; if (n.x === null) return; if (k > (n.leg || 0)) { n.leg = k; this.place.legWant = k; if (k >= 1) this.place.litWant = 1; } }

  // ---------------------------------------------------------------- what comes next (only the one who leads asks)
  think(time) {
    const b = this.beat;
    if (b && b.k !== 'end' && time < b.t0 + b.dur) return;
    if (!this.dive || (b && b.k === 'end')) {
      const n = this.notes, R = mulberry32((this.seed ^ Math.imul(n.dives + 1, 0x9e3779b1)) >>> 0);
      this.dive = { n: n.dives, R, shown: [], signs: [], left: 1, t: time };
      // (never the same first sign as last time)
      const pool = Object.keys(DEEP.sign); for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
      if (n.sign && pool[0] === n.sign) pool.push(pool.shift());
      if (pool[0] === 'eye') pool.push(pool.shift());
      this.dive.pool = pool; n.dives++; n.sign = pool[0]; n.last = n.now || []; n.now = this.dive.shown;
      this.say({ k: 'wait', what: 'wait', dur: DEEP.first }, time); return;
    }
    const D = this.dive, R = D.R, last = b ? b.k : 'calm';
    if (last === 'sign' && D.left <= 0) return this.say({ k: 'hush', what: 'hush', dur: lerp(DEEP.hush[0], DEEP.hush[1], R()) }, time);
    if (last === 'hush') { const who = this.choose(); D.shown.push(who); D.left = R() < DEEP.twoSigns ? 2 : 1; return this.say({ k: 'show', what: who, dur: DEEP.show[who] }, time); }
    // (on her way up already: nothing new begins)
    if ((last === 'calm' || last === 'wait') && this.game.player.pos.y > DEEP.down.y - 4) return this.say({ k: 'calm', what: 'calm', dur: 1.5 }, time);
    if (last === 'show') return this.say({ k: 'calm', what: 'calm', dur: lerp(DEEP.calm[0], DEEP.calm[1], R()) }, time);
    D.left--; const s = D.pool.shift(); D.pool.push(s); D.signs.push(s);
    this.say({ k: 'sign', what: s, dur: DEEP.sign[s] }, time);
  }
  choose() {
    const D = this.dive, y = this.game.player.pos.y, L = DEEP.legend, n = this.notes, i = D.shown.length;
    if (y < L.below && i >= L.after && !D.shown.includes('legend') && (D.n + this.seed) % L.every === 0) return 'legend';
    const w = {}; let sum = 0;
    for (const who in DEEP.where) {
      const [hi, lo, k] = DEEP.where[who]; let v = y < hi && y > lo ? k : 0.02;
      if (D.shown.includes(who)) v *= D.shown[i - 1] === who ? 0 : 0.03;
      if (n.last[i] === who && D.shown.every((a, j) => a === n.last[j])) v *= 0.01; // (never the same order twice in a row)
      if (D.n === 0 && i === 0 && who === 'gulper') v *= 0.25; // (the first of all is one of the big ones, if she is deep enough)
      if (!n.met || !n.met.includes(who)) v *= 2.2;
      sum += w[who] = v;
    }
    let r = D.R() * sum; for (const who in w) { r -= w[who]; if (r <= 0) return who; } return 'goblin';
  }
  // set a beat going: here, and in the other window
  say(b, time) {
    const G = this.game, P = G.player, R = this.dive.R; b.t0 = time; b.s = Math.floor(R() * 1e6);
    const big = b.k === 'show' ? { legend: 34, siphon: 20, squid: 20, goblin: 14, gulper: 10 }[b.what] : 26;
    b.yaw = this.aside(big, b.k === 'sign'); b.p = [P.pos.x, P.pos.y, P.pos.z]; b.v = [P.vel.x, P.vel.y * 0.6, P.vel.z];
    b.left = this.dive.left; b.shown = this.dive.shown.slice(); b.dn = this.dive.n;
    this.start(b);
    if (G.net && G.net.active) G.net.event('deep', b);
  }
  // from the other window
  onEvent(b) {
    if (!b || !b.k || !this.place.ready) return;
    if (b.k === 'invite') { if (this.seed !== null && this.notes.x === null) this.open(+b.x || 0, (+b.y || -40) + 4, this.game.chapterIndex >= 3 && this.game.chapterIndex <= 6); return; }
    if (b.k === 'took') { this.leg(1); return; }
    if (b.k === 'end') { if (this.beat && !this.leads) this.beat = { ...this.beat, k: 'end' }; return; }
    if (this.leads && this.game.net.isHost) return;
    // (only a beat that makes sense is played: it comes from outside)
    const num = (v) => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);
    if (!num(b.p) || !num(b.v) || ![b.t0, b.yaw, b.dur, b.s].every(Number.isFinite) || !(b.k in { wait: 1, sign: 1, hush: 1, show: 1, calm: 1 }) || (b.k === 'show' && !DEEP.show[b.what]) || (b.k === 'sign' && !DEEP.sign[b.what])) return;
    if (this.dive) { this.dive.left = b.left; this.dive.shown = b.shown || []; }
    else { const R = mulberry32((this.seed ^ b.s) >>> 0); this.dive = { n: b.dn, R, shown: b.shown || [], signs: [], left: b.left, pool: Object.keys(DEEP.sign), t: b.t0 }; }
    this.start(b);
  }
  start(b) {
    this.beat = b; this.did = {}; this.laid = false; this.hide(); this.k = Math.max(this.k, 0.001); this.fresh = true;
    if (b.k === 'calm' && b.shown && b.shown.length) this.leg(b.shown.length >= 2 || this.notes.leg >= 0.72 ? 1 : 0.72); // (after each of them the string of light reaches further down)
    if (this.isDown || this.mateDown) this.log.push({ t: +b.t0.toFixed(1), k: b.k, what: b.what, y: +b.p[1].toFixed(0), air: +this.game.player.breath.toFixed(3) });
    if (this.log.length > 200) this.log.shift();
  }
  // she has gone up: it ends softly
  leave() {
    if (!this.mateDown) { if (this.beat && this.beat.k !== 'end') { this.beat = { ...this.beat, k: 'end' }; } this.dive = null; if (this.game.net && this.game.net.active) this.game.net.event('deep', { k: 'end' }); }
    if (this.place.outWant) this.place.rekindle(3);
  }
  // open water to show it in: near where she looks, and rather in front of the glow than in front of the wall
  aside(far, toGlow) {
    const G = this.game, P = G.player.pos, cam = G.camera; cam.getWorldDirection(_a); const y0 = Math.atan2(_a.x, _a.z), g = Math.atan2(GLOW.uDGlow.value.x, GLOW.uDGlow.value.z); let best = y0, cost = 1e9;
    for (let i = 0; i < 15; i++) {
      const y = y0 + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.32, s = Math.sin(y), c = Math.cos(y); let k = Math.abs(y - y0) * (toGlow ? 0.35 : 1) + (1 - Math.cos(y - g)) * (toGlow ? 1.6 : 0.45);
      _b.set(P.x + s * far, P.y, P.z + c * far); k += (1 - clearLine(P, _b, 1.5)) * 3.5;
      for (const d of [0.35, 0.7, 1]) k += Math.max(0, groundHeight(P.x + s * far * d, P.z + c * far * d) + 3 - P.y) * 0.4;
      if (k < cost) { cost = k; best = y; }
    }
    return best;
  }

  // ---------------------------------------------------------------- one frame of whatever is on
  run(dt, time) {
    const b = this.beat, L = this.place, on = !!b && b.k !== 'end' && (this.isDown || this.mateDown);
    this.k = damp(this.k, on ? 1 : 0, on ? 4 : 1.1, dt);
    const t = b ? time - b.t0 : 0, S = b && on ? b.k : 'none';
    const want = S === 'hush' ? DEEP.hushDeep : S === 'show' ? DEEP.showHush : S === 'sign' ? DEEP.signHush : 0;
    this.hush = damp(this.hush, this.isDown ? want : 0, want > this.hush ? 0.9 : 0.4, dt);
    const A = this.game.audio; if (A) A.hush = this.hush;
    let heart = S === 'hush' ? -0.6 : S === 'show' ? -0.3 : S === 'calm' ? 0.12 : 0;
    if (S === 'sign' && b.what === 'low') heart = -0.4 * Math.sin(Math.min(1, t / b.dur) * Math.PI) ** 2;
    L.heart = damp(L.heart, heart, 0.8, dt);
    if (S === 'calm' && L.outWant) L.rekindle(5);
    this.lampWant = 0;
    if (b && t >= 0 && this.k > 0.01) {
      // where it plays: where she was, and a little on in the way she was going
      const drift = 3 * (1 - Math.exp(-t / 3)); this.at.set(b.p[0] + b.v[0] * drift, b.p[1] + b.v[1] * drift, b.p[2] + b.v[2] * drift);
      if (b.floor === undefined) b.floor = b.k === 'show' ? { legend: 15, squid: 5, siphon: 5 }[b.what] || 3 : 3;
      this.at.y = Math.max(this.at.y, groundHeight(this.at.x, this.at.z) + b.floor);
      this.f.set(Math.sin(b.yaw), 0, Math.cos(b.yaw)); this.r.set(-this.f.z, 0, this.f.x);
      const go = this[(b.k === 'show' || (b.k === 'end' && DEEP.show[b.what]) ? 'show_' : 'sign_') + b.what];
      if (go) go.call(this, t, dt, b, time);
    } else if (this.k <= 0.01 && this.fresh) { this.hide(); this.fresh = false; }
    this.lamps(dt);
  }
  w(r, u, f, out) { return out.copy(this.at).addScaledVector(this.r, r).addScaledVector(this.f, f).setY(this.at.y + u); }
  wv(v, out) { return this.w(v.x, v.y, v.z, out); }
  once(name, on, fn) { if (on && !this.did[name]) { this.did[name] = true; fn(); } }
  // turn a body that is built along +z into a direction
  face(o, d, roll = 0) { _b.copy(d).normalize(); _c.crossVectors(UP, _b).normalize(); _d.crossVectors(_b, _c); _m.makeBasis(_c, _d, _b); o.quaternion.setFromRotationMatrix(_m); if (roll) o.quaternion.multiply(_q.setFromAxisAngle(_a.set(0, 0, 1), roll)); }
  // along a way, nose first; gives back how sharply it is turning
  glide(o, path, t, look = 0.35) {
    this.wv(path(t, _a), o.position); this.wv(path(t + look, _a), _b); _b.sub(o.position); const d = this._dir || (this._dir = new THREE.Vector3()); d.copy(_b).normalize();
    this.wv(path(t + look * 3, _a), _c); _c.sub(o.position).normalize(); const turn = d.z * _c.x - d.x * _c.z;
    this.face(o, d, clamp(-turn * 0.8, -0.5, 0.5)); o.updateMatrixWorld(); return turn;
  }
  // she cannot swim into it: a soft push, no more than she can swim against
  solid(p, r) { const P = this.game.player, d = _d.copy(P.pos).sub(p), l = d.length(), R = r + P.size * 0.5; if (l < R && l > 1e-3 && !P.remote) P.pos.addScaledVector(d, ((R - l) / l) * 0.35); }

  // The two lamps that hang by the glowing jellies further up are dark down here. They stand in for the light an animal
  // takes from the water around it: one above it, one behind it. No lamp is added, none is switched on or off.
  lamps(dt) {
    const L = this.game.jellyLamps; if (!L) return; this.lampK = damp(this.lampK || 0, this.lampWant * this.k, 3, dt);
    if (this.lampK < 0.01) { this.lampOff(); return; }
    this.lampOn = true;
    for (let i = 0; i < 2; i++) { const l = L[i]; l.position.copy(i ? this.l2 : this.l1); l.distance = this.lFar; l.color.copy(i ? this.c2 : this.c1); l.intensity = this.lampK * (i ? 0.75 : 1); }
  }
  lampOff() { if (!this.lampOn) return; this.lampOn = false; for (const l of this.game.jellyLamps) { l.distance = 16; l.intensity = 0; } }
  light(p, k, far, warm = 0, up = 6, side = 3) {
    this.l1 ||= new THREE.Vector3(); this.l2 ||= new THREE.Vector3(); this.c1 ||= new THREE.Color(); this.c2 ||= new THREE.Color();
    this.lampWant = k; this.lFar = far; this.l1.copy(p).addScaledVector(this.r, side).addScaledVector(this.f, -up * 0.45); this.l1.y += up; this.l2.copy(p).addScaledVector(this.r, -side * 1.6).addScaledVector(this.f, up * 0.7); this.l2.y -= up * 0.45;
    this.c1.setRGB(lerp(0.5, 1, warm), lerp(0.86, 0.84, warm), lerp(1, 0.8, warm)); this.c2.setRGB(0.1, 0.62, 0.85);
  }

  // ---------------------------------------------------------------- signs
  sign_pass(t, dt, b, time) {
    // whichever it is, it is only a shape: the color of the water, seen because it covers the glow
    this.once('s', true, () => this.sound.pass());
    const kind = b.s % 3, sd = b.s & 1 ? 1 : -1, x = lerp(-1, 1, t / b.dur) * sd, up = ((b.s >> 3) % 5) - 1;
    if (kind === 0) { const Q = this.squid, m = Q.mesh; m.visible = true; Q.show.value = 0; Q.u.uSkin.value.set(0, 0, 0, 0.5); this.w(x * 26, 2 + up + 3 * x, 25, m.position); this.face(m, _a.copy(this.r).multiplyScalar(-sd).addScaledVector(UP, 0.1)); Q.pose.open = 0; Q.pose.wild = 0.4; Q.live(dt, time, null, 0.7); }
    else if (kind === 1) { const Q = this.shark, m = Q.mesh; m.visible = true; Q.show.value = 0; this.w(x * 19, 1 + up + x, 16, m.position); this.face(m, _a.copy(this.r).multiplyScalar(sd)); Q.live(dt, time, 0.35, 0, 0, 0); }
    else { const m = this.legend.fluke; m.visible = true; this.legend.show.value = 0; const q = Math.sin((t / b.dur) * Math.PI); this.w(x * 30, -20 + 20 * q + up, 46, m.position); this.lift(m, sd, -0.2 + 0.75 * q, x * 0.5); }
  }
  // a fluke seen flat on, rising and tilting like a slow wing
  lift(m, sd, tilt, lean) { _b.copy(this.r).multiplyScalar(-sd * Math.cos(tilt)).addScaledVector(UP, Math.sin(tilt)); _c.copy(this.f).multiplyScalar(-1); _c.addScaledVector(_b, -_c.dot(_b)).normalize(); _d.crossVectors(_b, _c); _m.makeBasis(_b, _c, _d); m.quaternion.setFromRotationMatrix(_m); if (lean) m.quaternion.multiply(_q.setFromAxisAngle(_a.set(1, 0, 0), lean)); }
  sign_dark(t, dt, b) { this.once('s', true, () => { this.sound.dark(); this.place.douse(b.dur * 0.85); }); }
  sign_low(t, dt, b) { this.once('s', true, () => this.sound.low(b.s)); }
  sign_bubbles(t, dt, b) {
    this.once('s', true, () => this.sound.bubbles());
    const B = this.game.particles.bubbles, n = t < b.dur * 0.7 ? dt * lerp(26, 90, Math.sin(Math.min(1, t / (b.dur * 0.7)) * Math.PI)) : 0;
    for (let i = Math.floor(n) + (Math.random() < n % 1 ? 1 : 0); i > 0; i--) { const a = Math.random() * 6.283, d = Math.sqrt(Math.random()) * 5; this.w(Math.cos(a) * d, -11 - Math.random() * 3, 5 + Math.sin(a) * d, _a); B.spawn(_a.x, _a.y, _a.z, (Math.random() - 0.5) * 0.4, 2.6 + Math.random() * 1.8, (Math.random() - 0.5) * 0.4, 5 + Math.random() * 2, 0.08 + Math.random() ** 3 * 0.42, null); }
  }
  sign_fish(t, dt, b) {
    this.once('s', true, () => { this.sound.fish(); });
    const S = this.school; S.mesh.visible = t < b.dur + 1; this.w(0, -13, 4.5, S.u.uFrom.value); S.u.uRun.value.set(t, 8.2, this.k, b.s % 97);
  }
  sign_eye(t, dt, b, time) {
    // one eye in the black. It has been there for some time
    const Q = this.squid, m = Q.mesh, sd = b.s & 1 ? 1 : -1, lid = bump(t, 1, 3.4, 6.6, 7.8) * (1 - 0.9 * bump(t, 5, 5.12, 5.16, 5.34)); this.once('s', t > 0.8, () => this.sound.lid());
    m.visible = true; Q.show.value = this.k; Q.u.uFront.value = -9; Q.u.uSkin.value.set(0, 0, lid, 0.52); this.w(sd * 1.5, 1.5, 11, m.position); this.face(m, _a.copy(this.r).multiplyScalar(sd).addScaledVector(this.f, 0.1)); Q.pose.open = 0; Q.pose.wild = 0.2; Q.live(dt, time, this.aim, 0.1);
  }

  // ---------------------------------------------------------------- reveals
  show_gulper(t, dt, b, time) {
    const Q = this.eel, m = Q.mesh, D = b.dur, k = this.k; this.once('s', true, () => this.sound.come('gulper'));
    const turn = this.glide(m, WAY.eel, t);
    const open = bump(t, GULP - 0.3, GULP + 0.9, GULP + 2.3, GULP + 3.1), full = Math.max(open, bump(t, GULP + 1, GULP + 2.4, GULP + 5, GULP + 12)), fed = bump(t, GULP + 1.8, GULP + 3, GULP + 7, GULP + 13);
    m.visible = true; Q.show.value = bump(t, 1.5, 7, D - 5, D - 0.5) * k; Q.u.uLight.value = 1;
    Q.live(dt, time, t < GULP - 1 || t > D - 6 ? 0.45 : 0.16, bump(t, 12, 15, 21, 23) * 0.9 + clamp(turn, 0, 0.3), open, full, fed);
    this.once('g', t > GULP + 1.5, () => this.sound.gulp());
    const S = Q.su; Q.shrimp.visible = t < GULP + 3; S.uAll.value = bump(t, 0.3, 3.5, GULP + 2.6, GULP + 3) * k * 1.2; this.w(-0.3, 1.15, 4.9, _a); S.uAt.value.set(_a.x, _a.y, _a.z, lerp(1.5, 0.75, smoothstep(2, GULP, t))); Q.throat(_a); S.uTo.value.set(_a.x, _a.y, _a.z, smoothstep(GULP + 0.7, GULP + 2.6, t)); S.uPx.value = this.place.lu.uPx.value;
    this.light(m.position, 11 * bump(t, 2, 8, D - 6, D - 1), 14, 0.35, 3.4, 1.6); this.sees('gulper', m.position, t > 5 && t < D - 6);
  }
  show_goblin(t, dt, b, time) {
    const Q = this.shark, m = Q.mesh, D = b.dur, k = this.k; this.once('s', true, () => this.sound.come('goblin'));
    const turn = this.glide(m, WAY.shark, t, 0.5), out = smoothstep(SNAP - 0.12, SNAP, t) * (1 - smoothstep(SNAP + 0.35, SNAP + 2.2, t)), open = smoothstep(SNAP - 0.3, SNAP - 0.04, t) * (1 - 0.8 * smoothstep(SNAP, SNAP + 0.1, t)) * (1 - smoothstep(SNAP + 0.5, SNAP + 1.6, t));
    m.visible = true; Q.show.value = bump(t, 1.5, 7.5, D - 5, D - 0.5) * k; Q.live(dt, time, t > SNAP - 1 && t < SNAP + 1 ? 0.75 : 0.32, clamp(turn * 1.6, -0.7, 0.7), out, open + 0.06 * (0.5 + 0.5 * Math.sin(time * 1.2)));
    this.once('g', t > SNAP - 0.05, () => { this.sound.snap(); this.game.particles.bubbles.burst(Q.mouth(_a), 12, 0.8, 1.6, 0.05); });
    // the fish that was not looking
    const F = this.school.bait, u = this.school.b; F.visible = t > 4 && t < SNAP; if (F.visible) { this.wv(WAY.shark(SNAP, _a), _b); this.wv(WAY.shark(SNAP + 0.3, _a), _c); _c.sub(_b).normalize(); _b.addScaledVector(_c, 4.7).y -= 0.62; const s = t - SNAP; F.position.copy(_b).addScaledVector(this.r, s * 0.5).addScaledVector(this.f, s * -0.32 + Math.sin(t * 1.4) * 0.05); F.position.y += Math.sin(t * 2.1) * 0.06 * Math.min(1, -s); this.face(F, _a.copy(this.r).addScaledVector(this.f, -0.6)); u.uRun.value.set(0, 0, bump(t, 4, 7, 99, 100) * k, 1); }
    this.light(m.position, 17 * bump(t, 2, 8, D - 6, D - 1), 20, 0.9, 4.6, 2.6); this.sees('goblin', m.position, t > 6 && t < D - 6); this.solid(m.position, 0.75);
  }
  show_squid(t, dt, b, time) {
    const Q = this.squid, m = Q.mesh, D = b.dur, k = this.k, U_ = Q.u, sd = b.s & 1 ? 1 : -1; this.once('s', true, () => this.sound.lid()); this.once('c', t > 5.5, () => this.sound.come('squid')); this.once('f', t > 12.5, () => this.sound.flush());
    WAY.squid(t, _a); _a.x *= sd; this.wv(_a, m.position); WAY.squidTo(t, _a); _a.x *= sd; _b.copy(this.r).multiplyScalar(_a.x).addScaledVector(this.f, _a.z).addScaledVector(UP, _a.y); this.face(m, _c.copy(_b), 0.12 * Math.sin(time * 0.4));
    const P = Q.pose; P.open = bump(t, 18.5, 24, 31, 34.5) * 0.92; P.curl = 0.45 + 0.35 * Math.sin(t * 0.5); P.wild = lerp(0.35, 0.6, bump(t, 12, 18, 30, 34)); P.stretch = lerp(1, 0.62, P.open);
    // first the eye, then out of the dark behind it the rest; red when it knows what she is; pale again before it goes
    const lid = smoothstep(0.8, 3.2, t) * (1 - 0.94 * bump(t, 5.4, 5.54, 5.6, 5.85)) * (1 - 0.92 * bump(t, 16, 16.1, 16.16, 16.4)), red = bump(t, 13, 18.5, 28, 33) + 0.35 * bump(t, 34, 35, 36, 38);
    m.visible = true; Q.show.value = k * (1 - smoothstep(D - 5, D - 0.4, t)); U_.uFront.value = lerp(-2, 13, smoothstep(5.5, 11.5, t)); U_.uSkin.value.set(red, 1, lid, lerp(0.62, 0.4, smoothstep(3.5, 5, t)));
    // one tentacle comes over, very slowly, stops short of her, feels the water, and goes back
    const g = bump(t, 21.5, 26, 28.2, 31.5), h = sd > 0 ? 1 : 0; P.reach[1 - h] = null;
    if (g > 0) { const e = P.reach[h] = this._reach || (this._reach = { k: 0, at: new THREE.Vector3() }); e.k = g; _a.copy(this.aim).addScaledVector(this.f, 2.0).addScaledVector(this.r, sd * 1.7); _a.y += 1.0 + 0.12 * Math.sin(time * 1.7); m.updateMatrixWorld(); e.at.copy(_a).applyMatrix4(_m.copy(m.matrixWorld).invert()); if (e.at.length() > 19) e.at.setLength(19); } else P.reach[h] = null;
    Q.live(dt, time, this.aim, t > 32 ? lerp(0.5, 1, smoothstep(32, 36, t)) : 0.22);
    this.light(m.position, 24 * bump(t, 6, 13, D - 8, D - 2), 26, 0.45, 6, 3.2 * sd); this.sees('squid', m.position, t > 4 && t < D - 7); this.solid(m.position, 1.1);
  }
  show_siphon(t, dt, b, time) {
    const Q = this.siphon, D = b.dur, k = this.k, sd = b.s & 1 ? 1 : -1; this.once('s', true, () => this.sound.come('siphon'));
    if (!this.laid) {
      // it comes in out of the dark, goes once and a half round her, climbing, and out again
      this.laid = true; const at = this.at.clone(), IN = 62, turn = 9.6, RR = 10.5, OUT = 62, all = IN + turn * RR + OUT, sp = this.place.spires;
      at.set(b.p[0] + b.v[0] * 3, Math.max(b.p[1] + b.v[1] * 3, groundHeight(b.p[0], b.p[2]) + 5), b.p[2] + b.v[2] * 3);
      Q.lay((q, o) => {
        const l = q * all, a0 = 0.35; let r, u, f;
        if (l < IN) { const s = (IN - l) / IN; r = Math.cos(a0) * RR + s * 40 + 10 * s * (1 - s); f = Math.sin(a0) * RR + s * 34 - 16 * s * (1 - s) - 9 * s; u = -1.2 - 7 * s; }
        else if (l < all - OUT) { const s = (l - IN) / (turn * RR), a = a0 + s * turn, R = RR * (1 - 0.12 * Math.sin(s * 3.1416)); r = Math.cos(a) * R; f = Math.sin(a) * R; u = -1.2 + 8.5 * s + 0.9 * Math.sin(a * 1.5); }
        else { const s = (l - all + OUT) / OUT, a = a0 + turn; r = Math.cos(a) * RR - Math.sin(a) * s * 58 - s * 6; f = Math.sin(a) * RR + Math.cos(a) * s * 58; u = 7.3 + s * 17; }
        o.copy(at).addScaledVector(this.r, r * sd).addScaledVector(this.f, f); o.y += u;
        // (round rocks and off the wall)
        for (const p of sp) { const dx = o.x - p.x, dz = o.z - p.z, d = Math.hypot(dx, dz) || 1, R = p.r + 3.5; if (d < R && o.y < p.top + 2) { o.x += (dx / d) * (R - d); o.z += (dz / d) * (R - d); } }
        for (let i = 0; i < 14 && groundHeight(o.x, o.z) + 3.5 > o.y; i++) { if (o.z > DROP.z - DROP.run - 6) o.z -= 1.6; else o.y += 1.2; }
      });
    }
    const m = Q.mesh; m.visible = true; Q.show.value = bump(t, 0, 5, D - 6, D - 0.3) * k; Q.live(dt, 36 + t * 5.1);
    this.waveT -= dt; const n = Q.nearest(this.aim, _near); if (t > 5 && this.waveT <= 0 && n.s > 0.01) { Q.touch(n.s, n.d < 7 ? 1.15 : 0.8); this.waveT = n.d < 7 ? 3.1 : 4.6; this.sound.wave(this.did.w = (this.did.w || 0) + 1); }
    const T = Q.u.uTrain.value, i = clamp(T.x - n.s * T.y, 0, 1), j = Math.round(i * 127) * 4; _a.set(Q.data[j], Q.data[j + 1], Q.data[j + 2]);
    this.l1 ||= new THREE.Vector3(); this.l2 ||= new THREE.Vector3(); this.c1 ||= new THREE.Color(); this.c2 ||= new THREE.Color(); this.l1.copy(_a); this.l2.copy(_a); this.l2.y -= 1.5; this.c1.setRGB(0.15, 0.6, 1); this.c2.setRGB(1, 0.35, 0.08); this.lFar = 16; this.lampWant = 5 * Q.show.value; // (its own light, on her shell)
    this.sees('siphon', _a, t > 6 && t < D - 6);
  }
  show_legend(t, dt, b, time) {
    const Q = this.legend, m = Q.mesh, D = b.dur, k = this.k, V = Q.u, face = b.s % 3; this.once('s', true, () => this.sound.come('legend'));
    // the wall of it, and which part of it is in front of her (z of its own, front to back)
    let z, gap, near = 1, eye = 0, lit = 0, row = 0, out = -200, up = 0;
    if (face === 0) { // the flank: first the eye goes by, shut, opens just as it is level with her, and then there is no end to it
      const s = smoothstep(0, 1, t / 11); z = lerp(78, WALL.eye + 1.2, s) - Math.max(0, t - 16.5) * 3.1 * smoothstep(16.5, 21, t); gap = lerp(15, 6.6, smoothstep(2, 11, t)) + 20 * smoothstep(30, D, t) ** 2; eye = bump(t, 10, 12.6, 16.6, 18.4); lit = 1; up = 0.4;
    } else if (face === 1) { // the eye: what seemed to be rock looks at her
      z = WALL.eye + 0.4 * Math.sin(t * 0.3) - Math.max(0, t - 25) * 3.6 * smoothstep(25, 31, t); gap = lerp(8.2, 6.2, smoothstep(4, 18, t)); eye = bump(t, 6, 10.5, 21, 24) * (1 - 0.96 * bump(t, 15, 15.4, 15.5, 16.1)); lit = 1; near = bump(t, 9, 19, 30, 42) * 0.8 + 0.1; up = 0.5;
    } else { // the line: what seemed to be the ground out there rises and slides on, and the lights along its side go out one after another
      z = lerp(38, -30, Math.min(1.1, t / (D * 0.9))); gap = lerp(30, 20, smoothstep(0, 18, t)); near = 0.35; row = bump(t, 5, 11, D - 8, D - 5); out = -(z + lerp(40, -34, clamp((t - 15) / 17, 0, 1))); up = lerp(-27, -10, smoothstep(0, 13, t));
    }
    up -= 46 * smoothstep(D - 15, D, t) ** 1.6; // (it goes down, not by: nobody sees where it ends)
    const dist = gap + Q.eyeX, sd = b.s & 8 ? 1 : -1; // (which way it goes)
    _b.copy(this.f).multiplyScalar(-1); _c.copy(this.r).multiplyScalar(sd); _d.crossVectors(_c, _b); // (its own x toward her, z the way it goes)
    m.visible = t < D; _m.makeBasis(_b, _d, _c); m.quaternion.setFromRotationMatrix(_m); this.w(0, up, dist, m.position); m.position.addScaledVector(_c, -z); m.scale.y = sd > 0 ? -1 : 1; m.updateMatrixWorld(); // (to the right it is its own mirror image, or it would swim on its back)
    Q.show.value = k; V.uEye.value.x = eye; V.uEye.value.y = lerp(0.52, 0.34, smoothstep(0.7, 1, eye)); V.uEyeLit.value = lit * (0.35 + 0.65 * eye) * 0.85 * k; V.uRow.value.set(out, row * k, 0, 0); V.uAim.value.copy(this.w(0, 0, 0, _a)); V.uReach.value.set(face === 2 ? 40 : 21, near * bump(t, 2, 9, D - 7, D - 1), 1, 0); Q.gaze(dt, this.aim);
    this.once('l', eye > 0.03, () => this.sound.lid()); this.once('h', t > 21, () => this.sound.low(b.s));
    // she cannot swim through it: it is a wall
    const P = this.game.player; _a.copy(P.pos).applyMatrix4(_m.copy(m.matrixWorld).invert()); if (_a.z < 70 && _a.z > -80) { const R = Q.eyeX * 1.05 + 1.6, l = Math.hypot(_a.x, _a.y); if (l < R && l > 4) P.pos.addScaledVector(this.f, -Math.min(0.25, (R - l) * 0.2)); }
    // and at the very end, far out, one fluke
    const F = Q.fluke, e = t - (D - 9); F.visible = e > 0 && face !== 1; if (F.visible) { const q = Math.sin(clamp(e / 9, 0, 1) * Math.PI); this.w(-sd * lerp(4, 18, e / 9), -24 + 25 * q, 40, F.position); this.lift(F, -sd, -0.3 + 0.8 * q, e * 0.05 * sd); }
    if (face === 2) this.light(this.w(0, 0, gap - 3, _a), 9 * near * bump(t, 4, 12, D - 9, D - 2), 24, 0.1, 6, 5); else this.light(this.w(sd * -2, 1, gap - 1.2, _a), 16 * near * bump(t, 4, 12, D - 12, D - 4), 26, 0.3, 7.5, 7);
    this.sees('legend', this.w(0, 0, gap, _a), t > 10 && t < D - 6);
  }

  // ---------------------------------------------------------------- the book, the find
  // one of them holding still for the field guide (album/studio.js): bodies of their own, made when the book is opened
  portrait(id) {
    const box = (m, a, b) => { m.geometry.boundingBox = new THREE.Box3(new THREE.Vector3(...a), new THREE.Vector3(...b)); m.visible = true; return m; };
    if (id === 'gulper') { const Q = new GulperEel(true); Q.show.value = 1; Q.live(0.3, 2, 0.6, 0.75, 0.9, 1, 0.25); return { obj: box(Q.mesh, [-0.6, -0.95, -3.4], [0.6, 0.85, 1.35]), view: 'low', pad: 1.02 }; }
    if (id === 'goblin') { const Q = new GoblinShark(true); Q.show.value = 1; Q.live(0.2, 1, 0.3, 0.1, 0.55, 0.8); return { obj: box(Q.mesh, [-0.6, -0.95, -4.3], [0.6, 1.05, 4.3]), view: 'side', pad: 1.02 }; }
    if (id === 'squid') { const Q = new Squid(true); Q.show.value = 1; Q.u.uSkin.value.set(0.75, 1, 1, 0.5); Q.u.uFront.value = 40; Q.pose.open = 0.16; Q.pose.curl = 0.8; Q.pose.wild = 0.8; Q.pose.stretch = 0.6; Q.mesh.position.set(0, 0, 0); for (let i = 0; i < 9; i++) Q.live(0.4, 3 + i * 0.4, _a.set(9, 1, 1), 0.3); return { obj: box(Q.mesh, [-1, -1.3, -4.7], [1, 1.3, 11.4]), view: 'side', pad: 1.02 }; }
    if (id === 'siphon') { const Q = new Siphonophore(true); Q.show.value = 2.6; Q.plate(); Q.lay((k, o) => { const a = k * 13 + 0.6, r = 6 + 5.5 * k; o.set(Math.sin(a) * r * 0.4, 5 - 11 * k + Math.cos(a) * r * 0.5, Math.cos(a + 0.5) * r); }); Q.live(0, Q.pathLong * 0.97); Q.u.uTrain.value.y = Math.min(Q.u.uTrain.value.y, 0.94); return { obj: box(Q.mesh, [-3, -13, -11], [3, 7.5, 11]), view: 'side', pad: 0.98 }; }
    if (id === 'legend') { const Q = new Legend(true, true), e = Q.eyeX, z = WALL.eye; Q.show.value = 1; Q.u.uEye.value.set(0.92, 0.4, 0.1, 0); Q.u.uEyeLit.value = 0.8; Q.u.uAim.value.set(e, 400, 0); Q.u.uReach.value.set(1e4, 1, 1, 0); return { obj: box(Q.mesh, [e - 0.4, -1.9, z - 3.1], [e + 0.2, 2.5, z + 3.1]), view: 'side', pad: 0.9 }; }
    return null;
  }
  // it counts as met when she has had it in front of her for a while; the note about it waits for the calm
  sees(who, p, on) {
    if (!on || !this.isDown || (this.seen[who] || 0) > 1.5) return; const cam = this.game.camera; _d.copy(p).project(cam);
    if (_d.z < 1 && Math.abs(_d.x) < 1 && Math.abs(_d.y) < 1) this.seen[who] = (this.seen[who] || 0) + this.dt;
  }
  tell(dt) {
    if (this.beat && this.beat.k === 'show') { this.tellT = 0; return; } this.tellT = (this.tellT || 0) + dt; if (this.tellT < 3.5) return;
    for (const who in this.seen) if (this.seen[who] > 1.2 && this.seen[who] < 50) {
      this.seen[who] = 99; const n = this.notes, book = this.game.album && this.game.album.guide; (n.met ||= []).includes(who) || n.met.push(who);
      if (book && !book.has('c', 'deep_' + who)) { book.earn('c', 'deep_' + who); this.tellT = 0; return; }
    }
  }
  took() {
    const G = this.game, n = this.notes, id = this.find.id; n.found = true; this.sound.find(); this.leg(1);
    if (G.treasures && G.home) G.treasures.give(id, { once: `deep.${this.seed}`, quiet: true });
    if (G.net && G.net.active) G.net.event('deep', { k: 'took' });
  }
}

// ---------------------------------------------------------------- the small ones that flee: a school worked out in the shader, and one fish of the same make alone
class School {
  constructor(fine) {
    const W = curve([[0, 0.01], [0.12, 0.05], [0.35, 0.075], [0.6, 0.06], [0.85, 0.022], [1, 0.015]]), H = curve([[0, 0.012], [0.12, 0.075], [0.35, 0.125], [0.6, 0.095], [0.85, 0.032], [1, 0.03]]);
    const body = sheet(fine ? 8 : 6, fine ? 9 : 6, (u, v) => { const a = -u * 6.2832, s = 1 - v; return [Math.cos(a) * W(s), Math.sin(a) * H(s), 0.42 - s * 0.76]; }, {}, true);
    const tail = sheet(1, 4, (u, v) => { const y = (v - 0.5) * 2; return [0, y * 0.13 * (0.25 + 0.75 * u), -0.33 - u * (0.1 + 0.09 * Math.abs(y))]; }), fin = sheet(3, 1, (u, v) => [0, 0.1 + v * 0.07 * Math.sin(u * 2.6 + 0.4), 0.1 - u * 0.2]);
    const g = join([body, tail, fin]); g.deleteAttribute('uv');
    const opts = (u, many) => ({ key: many ? 'deepschool' : 'deepbait', rim: 0.5, uniforms: u,
      vertexHead: 'uniform vec3 uFrom; uniform vec4 uRun; varying float vK;', // run: seconds, speed, strength, a number
      vertexTransform: `{ float id = ${many ? 'instanceMatrix[3].w * 0.0 + float(gl_InstanceID)' : '3.0'}, h = fract(sin(id * 12.9898 + uRun.w) * 43758.5453), h2 = fract(h * 91.7), h3 = fract(h * 317.3); float t = uTime * (9.0 + 4.0 * h) + h * 30.0; transformed.x += sin(t + transformed.z * 6.0) * 0.05 * (0.4 - transformed.z); vK = uRun.z;
        ${many ? `float go = uRun.x - h * 2.4, s = uRun.y * (0.8 + 0.4 * h2), a = h3 * 6.2832, r = 1.2 + 4.6 * sqrt(h2); vec3 at = uFrom + vec3(cos(a) * r, go * s, sin(a) * r) + vec3(sin(go * 2.1 + h * 40.0), 0.0, cos(go * 1.7 + h * 50.0)) * 0.7; r *= 1.0;
        vec3 d = normalize(vec3(sin(go * 2.1 + h * 40.0 + 1.6) * 0.3 + cos(a) * 0.14, 1.0, cos(go * 1.7 + h * 50.0 + 1.6) * 0.3 + sin(a) * 0.14)), q = normalize(cross(d, vec3(sin(a + 1.0), 0.0, cos(a + 1.0)))), w = cross(d, q); float sc = 0.7 + 0.6 * h2; if (go < 0.0 || go * s > 34.0) sc = 0.0;
        transformed = at + (q * transformed.x + w * transformed.y + d * transformed.z) * sc;` : ''} }`,
      fragHead: 'varying float vK;', fragDiffuse: 'diffuseColor.rgb = mix(vec3(0.36, 0.44, 0.5), vec3(0.07, 0.08, 0.11), smoothstep(-0.03, 0.05, vObj.y)); { float e = length(vec2(vObj.z - 0.3, vObj.y - 0.02)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.6, 0.62, 0.55), smoothstep(0.036, 0.03, e)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.01), smoothstep(0.024, 0.018, e)); }',
      // (a row of small lamps along the belly, and one behind the eye)
      fragEmissive: '{ float c = fract(vObj.z * 11.0) - 0.5; float r = length(vec2(c / 11.0, vObj.y + 0.055 - 0.03 * abs(vObj.z))); totalEmissiveRadiance += (vec3(0.12, 0.75, 1.0) * smoothstep(0.017, 0.006, r) * 1.3 * step(-0.3, vObj.z) + vec3(0.03, 0.06, 0.08)) * vK; }' });
    this.u = { uFrom: { value: new THREE.Vector3() }, uRun: { value: new THREE.Vector4(-9, 8, 0, 0) } }; this.b = { uFrom: { value: new THREE.Vector3() }, uRun: { value: new THREE.Vector4() } };
    this.mesh = quiet(new THREE.InstancedMesh(g, deepMaterial({ color: 0xffffff, roughness: 0.35, side: THREE.DoubleSide }, opts(this.u, true)), fine ? 54 : 30)); for (let i = 0; i < this.mesh.count; i++) this.mesh.setMatrixAt(i, _m.identity()); this.mesh.frustumCulled = false; this.mesh.name = 'fleeing fish';
    this.bait = quiet(new THREE.Mesh(g, deepMaterial({ color: 0xffffff, roughness: 0.35, side: THREE.DoubleSide }, opts(this.b, false)))); this.bait.frustumCulled = false; this.bait.visible = false; this.bait.scale.setScalar(1.15); this.bait.name = 'one fish';
  }
}
