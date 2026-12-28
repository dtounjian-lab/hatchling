// Chapter id 4, The Gathering: she leads them. Twelve wait where she comes in and three times eight have lost their way: she calls them in.
// A river runs from there toward the light, and she leads the whole school through it. At its end a tiger shark has been waiting, and
// thirty six shells drawn close together are more than it can bite. Then they rise.
//
//   call > river > tiger > end
//
// One window decides (net/world.js): where the groups are, who has been found, when the tiger comes and whether they held. What a turtle does
// is said with a word and both windows do the same with it. What stands is streamed as well, so whoever comes back finds it as it is.
import * as THREE from 'three';
import { Chapter } from './base.js';
import { MEET } from './meeting.js';
import { School, Group } from '../creatures/school.js';
import { GATES } from '../creatures/riverRun.js';
import { TUNE } from '../tuning.js';
import { groundHeight } from '../world/terrain.js';
import { clamp, lerp, smoothstep, damp, dampAngle, wrapAngle } from '../core/util.js';

const PHASES = ['call', 'river', 'tiger', 'end'], STEP = { call: 'calling', river: 'running', tiger: 'hunted', end: 'rising' };
// (one caught in the current beside the place, one down where it is dim, one asleep at the top)
const LOST = [['stream', -60, -20, -930], ['mill', -58, -44, -856], ['sleep', -126, 0, -1002]];
const PALE = [0.62, 0.95, 1], GOLD = [1, 0.84, 0.5];
const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _u = new THREE.Vector3();
const bez = (k, a, b, c, d) => { const q = 1 - k; return q * q * q * a + 3 * q * q * k * b + 3 * q * k * k * c + k * k * k * d; };

// The way of the tiger round the middle of the school, t seconds into a pass: [x, y, z] from there. a: where it turns in, s: which way round it goes,
// first: it comes out of the haze. met: null (still coming), true (they held: it slides along the shells and off) or false (straight through)
const OFF = 52, IN = 11, AWAY = 4.2, LEAD = 2.6, GONE = TUNE.school.warn + TUNE.school.turn + TUNE.school.run + AWAY;
export function tigerAt(t, a, s, met, out, first = false, T = TUNE.school) {
  const come = T.warn + T.turn + T.run, R = T.circle, w = 8.6 / R, f = a + s * 0.55;
  if (t < T.warn) { const q = a + s * (t - T.warn) * w, k = first ? smoothstep(0, -4.5, t) : smoothstep(0, -LEAD, t), r = R + (first ? 40 : OFF - R) * k; return out.set(Math.sin(q) * r, lerp(3.4, -4, k) - 0.7 * Math.max(0, t), Math.cos(q) * r); }
  if (met === null || t < come) {
    const k = clamp((t - T.warn) / (T.turn + T.run), 0, 1), u = k * (0.78 + 0.22 * k * k), px = Math.sin(a) * R, pz = Math.cos(a) * R, tx = s * Math.cos(a) * 10, tz = -s * Math.sin(a) * 10;
    return out.set(bez(u, px, px + tx, Math.sin(f) * 21, Math.sin(f) * IN), lerp(1.3, 0.2, u), bez(u, pz, pz + tz, Math.cos(f) * 21, Math.cos(f) * IN));
  }
  // (and far out it goes on round them, the way it was going, until it comes in again)
  const h = met ? f + s * 1.35 : f + Math.PI + s * 0.5, over = t - come - AWAY; if (over > 0) { const q = h + (s * over * 8.6) / OFF; return out.set(Math.sin(q) * OFF, -4, Math.cos(q) * OFF); }
  const k = clamp((t - come) / AWAY, 0, 1), u = k * (1.25 - 0.25 * k), sx = Math.sin(f), sz = Math.cos(f), tx = s * Math.cos(f), tz = -s * Math.sin(f), ex = Math.sin(h) * OFF, ez = Math.cos(h) * OFF, cx = ex - s * Math.cos(h) * 15, cz = ez + s * Math.sin(h) * 15;
  if (met) return out.set(bez(u, sx * IN, sx * (IN - 1.4) + tx * 8, cx, ex), bez(u, 0.2, 1.2, -4, -4), bez(u, sz * IN, sz * (IN - 1.4) + tz * 8, cz, ez));
  return out.set(bez(u, sx * IN, -sx * 8 + tx * 1.5, cx, ex), bez(u, 0.2, 3.2, 1, -4), bez(u, sz * IN, -sz * 8 + tz * 1.5, cz, ez));
}

// ("Stuck?", for two: only she begins this part anew. What the two of them have done together stays done, and she is set down beside the other one. The one
// who leads began all of it anew, and threw the other one back from the tiger to the first call)
let kept = null;

export class Gathering extends Chapter {
  static meta = { title: 'The Gathering', sub: 'You are not alone out here', mood: 'gathering' };

  enter() {
    const G = this.game, P = G.player, T = TUNE.school;
    // a June afternoon, years later
    G.setLight('gathering'); G.setSky('dusk');
    P.control = true; P.growth = 1; P.depthLimit = -1e9; P.bounds = { minX: -215, maxX: 215, minZ: -1370, maxZ: -60 };
    G.sys.food = true; G.sys.sharks = false; G.sys.currents = true;
    G.crowd.clear();
    // (she stays where she is, if she has come to them. Whoever is brought here from somewhere else is set down beside them, or beside the other one)
    // (the other one has gone on with them already: then to her side, wherever they have got to)
    const life = kept, Q = G.passage.mate, far = Q && G.passage.mateCh === 4 && Q.mode !== 'land' && Q.pos.z < -300 && (life || Q.pos.distanceTo(P.pos) > (performance.now() - (G.passage.mateT || 0) > 6000 ? 14 : 60)); kept = null; // (there for a while: she swims on with them during the film, and whoever came to the place they set out from was left a hundred behind)
    const o = G.passage.on && G.passage.mate && G.passage.opts && G.passage.opts.place, near = o && Math.hypot(o.x - MEET.x, o.z - MEET.z) < 60; // (where the two of them set out)
    // (and that is her place from now on: the film put her back to where she had set out from, a hundred and ten behind the two of them)
    this.beside = far ? Q : null; if (far) { P.placeAt(new THREE.Vector3(Q.pos.x + (G.net.slot ? 1 : -1) * 2.6, Math.min(Q.pos.y, -2), Q.pos.z), Q.yaw, 'swim'); if (G.passage.on && G.passage.opts) { G.passage.opts.place = null; G.passage.opts.yaw = Q.yaw; } }
    else if (Math.hypot(P.pos.x - MEET.x, P.pos.z - MEET.z) > 60 || P.pos.y < -60 || (o && !near)) {
      const side = (G.net.slot ? 1 : -1) * (G.passage.mate ? 1.8 : 0);
      P.placeAt(near ? new THREE.Vector3(o.x + side, o.y, o.z) : new THREE.Vector3(MEET.x + side, MEET.y + 1, MEET.z + 34), Math.PI, 'swim');
    }
    P.mode = P.mode === 'air' ? 'air' : 'swim'; P.breath = 1; P.health = P.maxHealth;
    G.rig.override = null; G.rig.snap(P);
    this.groups = [new Group('mill', MEET.x, MEET.y, MEET.z), ...LOST.map((l) => new Group(...l))];
    this.school = G.school = new School(G, T.n, (G.skySeed ?? G.worldSeed) + 5, this.groups, (i) => (i < T.wait ? 0 : 1 + Math.min(2, Math.floor((i - T.wait) / T.group)))).spawn();
    this.phase = 'wait'; this.t0 = G.time; this.joined = 0; this.gates = 0; this.shown = T.wait; this.heard = [0, 0, 0, 0]; this.lastJoin = G.time; this.who = null;
    this.callT = -9; this.calls = {}; this.called = 0; this.spaceT = 0; this.tapped = false; this.later = [];
    this.pass = { n: 0, t0: 0, a: 0, s: 1, met: null, held: 0, tries: 0 }; this.holds = {}; this.holdT = 0; this.restT = 0; this.turned = -1; this.fetchK = 0; this.outT = 0;
    this.river = G.cast.river; this.rings = G.cast.rings; this.stung = false; this.runT = 0;
    this.tiger = G.sharks.find((s) => s.type === 'tiger' && s.home.z < -900) || G.sharks.find((s) => s.type === 'tiger');
    G.hud({ meters: true, growth: false, diet: false }); G.ui.calm = true;
    G.ui.setObjective(''); G.ui.tips('');
    G.showCard(Gathering.meta);
    G.audio.intensity = 0.5;
    // (a tap of Space is a call, held it takes her up as everywhere. While the tiger is there it draws the school close)
    const I = G.input, me = this;
    Object.defineProperty(I, 'rise', { configurable: true, get() { return me.phase === 'tiger' || me.phase === 'end' ? false : this.down('Space') && me.spaceT > 0.25; } });
    if (life) this.applyLife(life, 0);
  }

  // the end of the years that went by (flow/passage.js)
  crossing(on) { this.school.crossing(on, this.game.player); if (!on && this.phase === 'wait') this.t0 = this.game.time; }

  // ---------------------------------------------------------------- small things
  soon(s, fn) { this.later.push([this.game.time + s, fn]); }
  get folk() { const G = this.game; return G.players.filter((p) => p.alive !== false && (!p.remote || (p.visible && p.mode !== 'land' && G.passage.mateCh === 4))); }
  slotOf(p) { return p.remote ? p.slot : this.game.net.slot || 0; }
  bySlot(s) { return this.game.players.find((p) => this.slotOf(p) === s) || this.game.player; }
  get since() { return this.game.time - this.t0; }
  // how far she is from the middle of the school
  apart(p) { const g = this.groups[0]; return Math.hypot(p.pos.x - g.x, p.pos.y - g.y, p.pos.z - g.z); }
  // Nobody is left behind: where the others have gone on, a current takes her after them, whatever she does or does not do (k: 0 to 1)
  fetch(dt, P, to, k) {
    const G = this.game, I = G.input; this.fetchK = damp(this.fetchK, k, 2, dt); const q = this.fetchK; if (q < 0.02) return;
    _v.copy(to).sub(P.pos); const l = _v.length(); if (l > 1) P.ext.addScaledVector(_v, (TUNE.school.fetch * q) / l); P.mod = Math.max(P.mod, 1 + q); P.breath = Math.max(P.breath, 0.4); G.rodeAt = G.time;
    if (!I.left && !I.right) P.aimYaw += clamp(wrapAngle(Math.atan2(_v.x, _v.z) - P.aimYaw), -1, 1) * dt * 1.6 * q;
    if (Math.random() < dt * 16 * q) { _w.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(12).add(P.pos); _v.multiplyScalar(11 / Math.max(l, 1)); G.particles.bubbles.spawn(_w.x, _w.y, _w.z, _v.x, _v.y + 0.3, _v.z, 1.4, 0.05 + Math.random() * 0.07); }
  }
  // Set down beside the other one, who does not wait: she goes along at her side while the film runs, and what is still missing afterwards a current makes good
  keepUp(dt, P) {
    const G = this.game, Q = this.beside, film = G.passage.on, there = () => { this.beside = null; P.mod = 1; }; if (Q !== G.passage.mate || Q.alive === false || Q.mode === 'land' || (film ? 0 : (this.besideT = (this.besideT || 0) + dt)) > 9) return there();
    _v.set(Q.pos.x + (G.net.slot ? 1 : -1) * 2.6, Math.min(Q.pos.y, -P.size * 0.6), Q.pos.z).sub(P.pos); const l = _v.length(); if (!film && l < 12) return there(); if (l > 90) return;
    _v.multiplyScalar(film ? 4 : 2.2).addScaledVector(_w.copy(Q.vel).sub(P.vel), film ? 4 : 1.4).clampLength(0, film ? 90 : 45); P.ext.add(_v); P.mod = 1.6; if (!film) G.rodeAt = G.time;
  }
  count() { return this.school.list.filter((m) => m.g === 0).length; }

  begin(phase, t0, from = null) {
    if (this.phase === phase) { this.t0 = t0; return; }
    const G = this.game, late = G.time - t0 > 3; this.phase = phase; this.t0 = t0; G.ui.prompt(''); G.ui.hold(null); G.parts.way.drop('lost'); G.parts.way.drop('gate');
    if (phase === 'call') this.lastJoin = t0;
    if (phase === 'river') { G.sys.currents = false; this.river.show(true); this.runT = 0; if (!late) { G.audio.chime(); G.audio.swell(); this.flash(18); } G.audio.intensity = 0.55; }
    else { G.sys.currents = phase === 'call'; this.river.show(false); }
    if (phase === 'tiger') { this.takeTiger(); if (!late) { G.audio.heartbeat(); G.audio.tone && G.audio.ready && G.audio.tone(G.audio.now, 'sine', 62, 38, 2.6, 0.5); } G.audio.intensity = 0.9; }
    if (phase === 'end') this.up(late);
  }
  // the ones round her light up for a moment
  flash(n) { const G = this.game; let k = 0; for (const m of this.school.list) if (m.g === 0 && m.a && k++ < n) this.soon(k * 0.05, () => { if (m.a) G.particles.glow.burst(m.a.pos, 5, 0.9, 1, 0.12); }); }

  // ---------------------------------------------------------------- every frame
  update(dt) {
    super.update(dt);
    const G = this.game, P = G.player, S = this.school, lead = G.world.leads, I = G.input;
    this.spaceT = I.down('Space') ? this.spaceT + dt : 0;
    for (let i = this.later.length - 1; i >= 0; i--) if (G.time >= this.later[i][0]) { const f = this.later[i][1]; this.later.splice(i, 1); f(); }
    if (this.beside) this.keepUp(dt, P); if (S.cross) { S.update(dt); return; }
    S.home(G.camera);
    if (this.phase === 'wait') { if (!G.passage.on && lead) this.say('phase', { p: 0, t: G.time }); }
    this.leader(dt, lead); if (lead) for (let g = 1; g < 4; g++) if (!(this.joined & (1 << g))) this.drift(g, dt);
    const f = STEP[this.phase]; if (f) this[f](dt, lead, P);
    S.update(dt); this.river.update(dt, this.nextGate); this.rings.update(dt);
    if (this.phase !== 'end') G.rig.distScale = damp(G.rig.distScale, this.phase === 'tiger' ? 1.3 : 1, 1.4, dt);
  }

  // the heart of the school goes with whoever is ahead of the two of them. It is a tug of war, and either may win it
  leader(dt, lead) {
    const G = this.game, g = this.groups[0], F = this.folk; if (this.phase === 'end') return;
    if (lead) {
      const sx = Math.sin(g.yaw), sz = Math.cos(g.yaw), reach = this.phase === 'wait' || this.since < 6 ? 60 : 110; let best = null, bv = -1e9;
      for (const p of F) { const d = Math.hypot(p.pos.x - g.x, p.pos.y - g.y, p.pos.z - g.z); if (d > reach) continue; const v = (p.pos.x - g.x) * sx + (p.pos.z - g.z) * sz + (p === this.who ? 2.5 : 0) - Math.max(0, d - 30); if (v > bv) { bv = v; best = p; } }
      if (best !== this.who && (!this.who || !F.includes(this.who) || (this.whoT = (this.whoT || 0) + dt) > 0.8)) { this.who = best; this.whoT = 0; } else if (best === this.who) this.whoT = 0;
    }
    const w = this.who; if (!w) { if (lead) { g.kind = 'mill'; g.go(g.x, g.y, g.z, 1, 1, dt); } return; }
    const sp = w.vel.length(); if (lead) g.kind = 'heart';
    // (the other window reckons the same between two words of the one who leads)
    if (lead || g.kind === 'heart') { g.go(w.pos.x + w.vel.x * 0.42, Math.min(w.pos.y + w.vel.y * 0.42, -1.5), w.pos.z + w.vel.z * 0.42, sp + 7, 2.4, dt); g.yaw = dampAngle(g.yaw, w.yaw, this.phase === 'tiger' ? 3 : 1.5, dt); }
    g.pitch = damp(g.pitch, clamp(w.pitch, -0.8, 0.8) * 0.7, 1.5, dt);
    // (gentle turns: they keep close behind her. Hard ones, and they string out)
    const rate = Math.abs(wrapAngle(w.yaw - (w._was ?? w.yaw))) / Math.max(dt, 1e-4); w._was = w.yaw; g.wide = damp(g.wide, clamp(rate / 1.3, 0, 1) * 0.9 + (sp < 1.5 ? 0.5 : 0), 1.2, dt);
  }
  // the lost ones, each in its own way. Once they have heard her they come a little nearer to where she called from
  drift(i, dt) {
    const g = this.groups[i], l = LOST[i - 1], at = this.heard[i] && this.heardAt && this.heardAt[i];
    if (at) { if (g.kind !== 'mill') g.kind = 'mill'; g.go(at.x, Math.min(at.y, -5), at.z, 2.4, 0.6, dt); } else g.go(l[1], l[2], l[3], 2, 0.4, dt);
  }

  // ---------------------------------------------------------------- first: call them in
  get lost() { return [1, 2, 3].filter((g) => !(this.joined & (1 << g))); }
  calling(dt, lead, P) {
    const G = this.game, T = TUNE.school, way = G.parts.way, lost = this.lost;
    if (!lost.length) { way.drop('lost'); if (this.allT === undefined) this.allT = G.time; if (lead && G.time - this.allT > 3.4) this.say('phase', { p: 1, t: G.time }); this.tally(); return; }
    // which of them is nearest (the one she is on her way to stays the one, until another is nearer by a good deal)
    const d = (g) => { const q = this.groups[g]; return Math.hypot(q.x - P.pos.x, q.y - P.pos.y, q.z - P.pos.z); };
    let to = lost.reduce((a, b) => (d(b) < d(a) ? b : a)); if (this.to && lost.includes(this.to) && d(this.to) < d(to) + 14) to = this.to; this.to = to; const near = d(to);
    way.offer('lost', { key: to, pos: this.groups[to], label: 'Lost turtles', rank: 2, patience: 1e9 });
    // Space
    if (P.control && P.alive && G.input.tap('Space') && G.time - this.callT > T.gap && !(G.caught && G.caught.on)) { this.callT = G.time; this.called++; const p = P.pos; this.say('ask', { p: [p.x, p.y, p.z].map((v) => Math.round(v * 10) / 10), t: +G.time.toFixed(2) }); }
    // (they answer the first call and come at the second. That was not said: whoever had been answered saw the words go and nothing happen, and thought she was too far off)
    const again = this.heard[to] > 0, ask = near < T.call + (this.asks ? 5 : 0) && (again ? G.time - this.callT > 1.2 : this.called < 2 || G.time - this.callT > 7) && (again ? 'again' : 'call');
    if (ask !== this.asks) { this.asks = ask; G.ui.prompt(!ask ? '' : again ? 'They heard her. Press Space again' : 'Press Space to call them'); }
    // (nobody has to find them all: after a while they find her. Sooner for somebody who only looks on)
    // (for two it is reckoned from both of them, and while one of them is on her last way to a group it hardly goes on: the call is hers)
    const I = G.input, busy = this.folk.filter((p) => (p === P ? I.forward || I.back || I.left || I.right || I.down('Space') : p.vel.length() > 1.5) || G.time - (this.calls[this.slotOf(p)] ?? -99) < 8), gap = (p, g) => { const q = this.groups[g]; return Math.hypot(q.x - p.pos.x, q.y - p.pos.y, q.z - p.pos.z); };
    this.idleT = busy.length ? 0 : (this.idleT || 0) + dt; const close = busy.some((p) => lost.some((g) => gap(p, g) < T.near)); this.nearT = close ? (this.nearT || 0) + dt : 0;
    this.waited = (this.waited || 0) + dt * (this.idleT > 15 ? 2.5 : close && this.nearT < 50 ? 0.2 : 1);
    // (and it is never the group somebody is just swimming to that comes by itself, as long as there is another)
    if (lead && this.waited > T.alone) { const away = (g) => Math.min(...busy.map((p) => gap(p, g))); this.say('join', { g: busy.length ? lost.reduce((a, b) => (away(b) > away(a) ? b : a)) : to, own: 1 }); }
    this.tally();
  }
  // Are they all with the other one, and she herself far from them? Then she is told so, and the needle goes to them ("All 36 are here" stood over empty
  // water, 170 meters from the nearest of them)
  get theirs() {
    const G = this.game, P = G.player, g = this.groups[0], Q = this.folk.find((p) => p !== P); if (!Q || !g) return null;
    const d = (p) => Math.hypot(g.x - p.pos.x, g.y - p.pos.y, g.z - p.pos.z), me = d(P); this.lone = me > (this.lone ? 45 : 70) && d(Q) < me; return this.lone ? Q : null;
  }
  // the number climbs one by one, with a soft note for each
  tally() {
    const G = this.game, n = this.count(); if (this.shown < n && !(this.stepT > G.time)) { this.shown++; this.stepT = G.time + 0.14; G.audio.note((this.shown * 2) % 5, 0.12); }
    G.ui.setObjective(this.shown < TUNE.school.n ? `Call the lost ones  ·  ${this.shown} of ${TUNE.school.n}` : this.theirs ? `All ${TUNE.school.n} are with ${this.theirs.name}. Swim to them` : `All ${TUNE.school.n} are here`);
  }

  // ---------------------------------------------------------------- second: through the river
  get nextGate() { if (this.phase !== 'river') return -1; const s = this.river.near(this.game.player.pos).s, q = this.river.gates.find((g) => g.s > s + 1 && !(this.gates & (1 << g.i))); return q ? q.i : -1; }
  running(dt, lead, P) {
    const G = this.game, T = TUNE.school, way = G.parts.way, R = this.river, n = R.near(P.pos), S = this.school, inside = smoothstep(T.reach + 5, T.reach - 3, n.d) * smoothstep(-0.5, 6, n.s) * smoothstep(R.len + 8, R.len - 8, n.s);
    // it carries her, and a little faster if she swims along with it; and it turns her nose the way it goes, unless she has a mind of her own
    const was = this.runS ?? n.s, I = G.input; this.runS = n.s; this.inRiver = damp(this.inRiver || 0, inside, 2.2, dt);
    const along = Math.sin(P.yaw) * n.t.x + Math.cos(P.yaw) * n.t.z; P.mod = 1 + 0.85 * this.inRiver * smoothstep(-0.1, 0.7, along); G.rig.wide = 8 * this.inRiver;
    P.ext.addScaledVector(n.t, T.river * this.inRiver);
    // (hands off the keys: it takes her along the middle, and as fast as if she swam)
    const lazy = damp(this.lazy || 0, I.forward || I.back || I.left || I.right || I.rise || I.dive ? 0 : 1, 1.2, dt); this.lazy = lazy; if (lazy > 0.02 && this.inRiver > 0.05) { P.ext.addScaledVector(n.t, 26 * lazy * this.inRiver); P.ext.addScaledVector(_v.copy(n.c).sub(P.pos), 1.1 * lazy * this.inRiver); }
    if (this.inRiver > 0.3) { G.rodeAt = G.time; if (!I.left && !I.right && P.control) P.aimYaw += clamp(wrapAngle(Math.atan2(n.t.x, n.t.z) - P.aimYaw), -0.7, 0.7) * dt * 0.8 * this.inRiver; if (Math.random() < dt * 9) { _v.copy(P.pos).add(_w.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(16)); G.particles.bubbles.spawn(_v.x, _v.y, _v.z, n.t.x * 9, 0.4, n.t.z * 9, 1.6, 0.05 + Math.random() * 0.07); } }
    // the gates: met or not met, the way goes on
    for (const q of R.gates) {
      if (this.gates & (1 << q.i) || !(was < q.s && n.s >= q.s) || n.s - was > 20) continue;
      const d = _v.copy(P.pos).sub(q.pos).addScaledVector(q.t, -_v.dot(q.t)).length(); if (d < T.gate + P.size * 0.35) this.say('gate', { i: q.i });
    }
    // the needle: to the next shaft of light. (The first one was called the river, and as she passed it, beside it or through it, the name changed as if she had been there)
    const g = this.nextGate, end = n.s > R.len - 16 && n.d < 40, gate = R.gates[g];
    const with_ = n.s < R.len * 0.6 && this.theirs, h = this.groups[0]; // (she has them, and she herself is still somewhere else)
    if (with_) way.offer('gate', { key: 'herd', pos: (this.herdAt ||= new THREE.Vector3()).set(h.x, h.y, h.z), label: 'The school', rank: 2.5, patience: 1e9 });
    else if (gate) way.offer('gate', { key: g, pos: gate.pos, label: 'The light', rank: 2.5, patience: 1e9 });
    // (nobody is left standing beside it: after a while it reaches for her, sooner if she does nothing. And once the other one is through, it takes her
    // along with all its strength)
    const all = this.folk, thru = (p) => { const q = p === P ? n : R.near(p.pos, (this._q ||= { s: 0, d: 0, t: new THREE.Vector3(), c: new THREE.Vector3() })); return q.s > R.len - 16 && q.d < 60; }, there = all.filter(thru), late = there.length > 0 && !there.includes(P);
    // (she is through and the other one is not: said, and the needle goes back to her. It stayed "Lead them through", with nothing left to swim to)
    const slow = there.includes(P) && all.find((p) => p !== P && !there.includes(p)); if (!gate) { if (slow) way.offer('gate', { key: 'her', pos: slow.pos, label: slow.name, rank: 2.5, patience: 1e9 }); else way.drop('gate'); }
    G.ui.setObjective(with_ ? `All ${TUNE.school.n} are with ${with_.name}. Swim to them` : slow ? `She is through. Wait here for ${slow.name}` : 'The river runs toward the light. Lead them through');
    this.outT = !inside && lazy > 0.5 && n.s < R.len - 20 ? this.outT + dt : 0; this.fetchK = damp(this.fetchK, late ? 1 : 0, 1.5, dt);
    if (!inside && n.s < R.len - 20) { const k = Math.max(smoothstep(24, 34, this.since) * 8, smoothstep(5, 9, this.outT) * 16, this.fetchK * 34); if (k > 0.1) { _v.copy(n.s < 20 ? R.gates[0].pos : n.c).sub(P.pos); const l = _v.length(); if (l > 3) P.ext.addScaledVector(_v, k / l); } }
    if (this.fetchK > 0.02) { P.ext.addScaledVector(n.t, 22 * this.fetchK * this.inRiver); P.mod = Math.max(P.mod, 1 + this.fetchK); }
    if (lead) {
      // the nettles in the middle of it
      const c = this.groups[0]; if (!this.stung && Math.hypot(c.x - R.nettles.x, c.y - R.nettles.y, c.z - R.nettles.z) < 7) this.say('sting', {});
      // (the tiger comes for all of them: whoever is through waits for the other one, who is on her way)
      const most = all.every((p) => thru(p) || this.apart(p) < 60) ? 9 : T.await;
      if (there.length) this.runT += dt; if ((there.length && (there.length === all.length || this.runT > most) && this.runT > 0.8) || this.since > 110 + (there.length ? T.await : 0) || (end && all.length < 2)) this.say('phase', { p: 2, t: G.time + 0.6 });
    }
  }

  // ---------------------------------------------------------------- third: the tiger
  takeTiger() {
    const G = this.game, s = this.tiger, p = this.pass; if (!s) return;
    p.n = 0; p.t0 = this.t0 + 4.4; p.s = 1; p.met = null; p.held = 0; p.tries = 0; p.need = TUNE.school.passes; const g = this.groups[0]; p.a = Math.round(wrapAngle(g.yaw + 0.5) * 100) / 100;
    this.told = -1; s.fury = 0;
    s.script = (q, dt) => this.swimTiger(q, dt); tigerAt(-4.4, p.a, p.s, null, _v, true); s.pos.set(g.x + _v.x, g.y + _v.y, g.z + _v.z); s.yaw = Math.atan2(-_v.x, -_v.z);
  }
  swimTiger(s, dt) {
    const G = this.game, g = this.groups[0], p = this.pass, T = TUNE.school, t = G.time - p.t0, first = p.n === 0;
    if (this.phase === 'tiger' || t < GONE) {
      tigerAt(t, p.a, p.s, p.met, _u, first); tigerAt(t + 0.1, p.a, p.s, p.met, _w, first).sub(_u).multiplyScalar(10);
      const top = -s.T.len * 0.12, k = 1 - Math.exp(-7 * dt), x = g.x + _u.x, y = Math.min(top, g.y + _u.y), z = g.z + _u.z;
      if ((x - s.pos.x) ** 2 + (z - s.pos.z) ** 2 > 900) s.pos.set(x, y, z); else { s.pos.x += (x - s.pos.x) * k; s.pos.y += (y - s.pos.y) * k; s.pos.z += (z - s.pos.z) * k; }
      s.yaw = dampAngle(s.yaw, Math.atan2(_w.x, _w.z), 6, dt); s.pitch = damp(s.pitch, clamp(_w.y / Math.max(3, _w.length()), -0.5, 0.5), 3, dt); s.speed = clamp(_w.length(), 3, 15);
      s.rush = this.phase === 'tiger' && t > -4 && !this.over; // (that is what the arrow goes by, main.js: from the first word on until it gives up, also while it goes round in the haze. For five seconds there was nothing in sight, and nothing said where to look)
      s.fury = p.met === null ? (t > T.warn + T.turn ? 1 : t > T.warn ? 0.7 : 0.35) : 0.1; s.roll = damp(s.roll, 0, 3, dt);
    } else { s.rush = false; s.fury = 0; s.speed = 7; s.pos.x += Math.sin(s.yaw) * 7 * dt; s.pos.z += Math.cos(s.yaw) * 7 * dt; s.pos.y -= dt * 0.8; if (s.pos.distanceToSquared(G.player.pos) > 130 * 130) this.letTiger(); }
  }
  letTiger() { const s = this.tiger; if (s && s.script) { s.script = null; s.rush = false; s.fury = 0; s.state = 'patrol'; s.stateT = 0; s.fix.set(0, 0, 0); s.fixYaw = 0; s.pickWaypoint(); } }

  // the last pass is decided: it gives up
  get over() { const p = this.pass; return p.met !== null && (p.held >= p.need || p.tries >= TUNE.school.most); }
  // to which side she has to turn to have it before her. (Right behind her it stays the side it was)
  sideTo(P) { const s = this.tiger, a = s ? wrapAngle(Math.atan2(s.pos.x - P.pos.x, s.pos.z - P.pos.z) - P.yaw) : 0, F = this.game.finAt; if (F && F.way && Math.abs(a) > 2.2) this.turnTo = F.way < 0 ? 'left' : 'right'; /* (at her back the words go by the side its fin stands at: that stood at the left, and they said right) */ else if (!this.turnTo || Math.abs(a) < Math.PI - 0.5) this.turnTo = a > 0 ? 'left' : 'right'; return this.turnTo; }
  hold_(P, dt, t) {
    const G = this.game, T = TUNE.school, down = G.input.down('Space') && P.control && P.alive, mine = this.slotOf(P);
    // (while it is on its way in she can hold them close for as long as she likes, from the first word about it on. In between it tires her, and the key has to be let go of)
    const p = this.pass, coming = p.met === null, come = T.warn + T.turn + T.run; if (this.turned !== p.n) { this.turned = p.n; this.holdT = 0; this.restT = 0; this.spent = this.early = false; }
    this.restT = Math.max(0, this.restT - dt);
    // (let go a moment early, as the ring looked closed: it counts)
    const late = coming && this.holding && !down && P.control && P.alive && t > come - T.early, on = (down || late) && this.restT <= 0 && !this.spent && (coming || this.holdT < T.hold);
    if (on) { if (!this.holding) this.from = t; this.holdT += dt; } else { if (this.holding) { this.restT = coming ? 0.3 : Math.min(T.rest, 0.4 + this.holdT * 0.5); if (coming && !down && t > T.warn) this.early = true; } this.holdT = 0; }
    if (down && !on && this.restT <= 0) this.spent = true; if (!down) this.spent = false; // (it has to be let go of before it can be held again)
    if (on !== !!this.holding) { this.holding = on; this.saidHold = G.time; this.say('hold', { on: on ? 1 : 0, s: mine }); } else if (on && G.time - this.saidHold > T.hold - 1) { this.saidHold = G.time; this.say('hold', { on: 2, s: mine }); }
    // (the ring closes as the shark is there, and not before: until then the key is held. It ran empty, and nobody could tell when to let go)
    const a = Math.max(T.warn, this.from ?? 0); const shut = p.met === true && t < come + 0.9 && this.ringOn; this.ringOn = (on && coming) || shut; G.ui.hold(on && coming ? clamp((t - a) / Math.max(0.5, come - a), 0.04, 1) : shut ? 1 : null, shut ? 'count shut' : 'count'); // (closed, it stays a moment and turns to gold: that is what she has waited for)
  }
  hunted(dt, lead, P) {
    const G = this.game, T = TUNE.school, g = this.groups[0], p = this.pass, s = this.tiger, t = G.time - p.t0, come = T.warn + T.turn + T.run;
    P.breath = Math.max(P.breath, 0.45); // (she does not have to think of air in the middle of it)
    if (!G.atmos.noShafts) this.clear(TUNE.school.dim.tiger, dt);
    this.hold_(P, dt, t); const near = this.apart(P) < (this.fetching ? 24 : T.apart); this.fetching = !near; P.mod = 1; this.fetch(dt, P, _w.set(g.x, g.y, g.z), near ? 0 : 1);
    // (only of those who are here, and near: a window that is closed holds nothing any more. Once it has met them they stay so while it slides along)
    const holders = this.folk.filter((w) => this.holds[this.slotOf(w)] > G.time && this.apart(w) < T.apart), tight = holders.length > 0 || (p.met === true && t < come + 1.5), q = g.tight; g.tight = clamp(g.tight + (tight ? dt / T.tight : -dt / 0.9), 0, 1);
    if (q < 0.98 && g.tight >= 0.98) G.audio.thud(0.2);
    // (what to do is said when it is time to do it)
// (and by one voice: while the middle of the screen says what to do, the corner only says what is happening. "Hold Space" stood in the one and "Turn left" in the other)
    G.ui.setObjective(!near ? 'A tiger shark. The current carries her to the others' : this.over ? 'It gives up. They are safe' : p.met ? `They held together. ${p.need - p.held > 1 ? 'Twice' : 'Once'} more` : p.met === false ? 'It is coming back. Turn to the fin' : t > 0.5 ? (p.n ? 'It is coming again' : 'A tiger shark is coming') : p.n ? 'It is coming again. Turn to the fin' : 'A tiger shark. Turn to the fin'); // (and how often still: every pass is like the one before)
    // what the ear and the heart say: slower while it circles, and faster the nearer it comes
    if (p.met === null && t > -3) { this.hbT = (this.hbT ?? 0) - dt; if (this.hbT <= 0) { this.hbT = t < T.warn ? 1.15 : t < T.warn + T.turn ? 0.8 : 0.5; G.audio.heartbeat(); } }
    if (this.told !== p.n && t > T.warn) { this.told = p.n; if (G.audio.ready) G.audio.tone(G.audio.now, 'sawtooth', 48, 84, T.turn + T.run, 0.09); G.audio.swell(); }
    if (s) this.school.fear = p.met !== null || t < T.warn ? null : { pos: s.pos, r: lerp(8.5, 2.9, g.tight) };
    // (which way the shells close up: toward it. From its way and not from its body, so it is the same in both windows)
    if (s) { tigerAt(t, p.a, p.s, p.met, _u, p.n === 0); g.face = g.face === undefined || g.tight < 0.02 ? Math.atan2(_u.x, _u.z) : dampAngle(g.face, Math.atan2(_u.x, _u.z), 5, dt); }
    // is she looking at it? (And while the other one holds them she is asked to hold with her: that is worth a pass less. She was told nothing at all, for as long as the other one held)
    const off = (w) => Math.abs(wrapAngle(Math.atan2(s.pos.x - w.pos.x, s.pos.z - w.pos.z) - w.yaw)) * 57.3, far = !!s && off(P) > (this.saidP && /^Turn/.test(this.saidP) ? T.face - 12 : T.face);
    let say = ''; if (p.met === null && near && t > 0.5 && t < come) say = far ? `Turn ${this.sideTo(P)} to face it` : t < T.warn ? '' : this.holding ? 'Hold on until the ring closes' : this.spent ? 'Let go, then hold Space' : holders.some((w) => w !== P) ? `Hold Space with ${holders.find((w) => w !== P).name || 'her'}` : this.early ? 'Too soon. Hold Space until the ring closes' : 'Hold Space until the ring closes'; if (say !== this.saidP) { this.saidP = say; G.ui.prompt(say); }
    if (!lead || !s) return;
    if (p.met === null && t >= come) {
      const ok = g.tight > 0.72 && holders.some((w) => off(w) < T.face + 6);
      this.say('met', { ok: ok ? 1 : 0, two: ok && holders.length > 1 ? 1 : 0 });
    } else if (p.met !== null && t > come + (p.met ? AWAY : T.back)) {
      const over = p.held >= p.need || p.tries >= T.most; if (over) { this.say('phase', { p: 3, t: G.time }); return; }
      // (it comes in again from wherever it has got to)
      const w = 8.6 / T.circle; tigerAt(t, p.a, p.s, p.met, _u); const from = Math.atan2(_u.x, _u.z), t0 = G.time + LEAD; this.say('pass', { n: p.n + 1, t: +t0.toFixed(2), s: p.s, a: Math.round(wrapAngle(from + p.s * (T.warn + LEAD) * w) * 100) / 100 });
    }
  }

  // ---------------------------------------------------------------- fourth: up, all of them
  up(late) {
    const G = this.game, P = G.player, g = this.groups[0]; this.school.fear = null; g.tight = 0; G.rig.wide = 0; P.mod = 1; this.holds = {}; this.holding = false;
    G.stats.led = Math.round((0.5 * (popcount(this.gates) / GATES) + 0.5 * (this.pass.held / Math.max(this.pass.need || 3, this.pass.tries || 1))) * 100) / 100;
    this.endAt = { x: g.x, y: clamp(g.y, -26, -12), z: g.z }; if (late) return;
    G.ui.setObjective(''); this.gate0 = P.pos.clone(); P.control = false; P.auto = { forward: false, back: false, left: false, right: false, rise: false, dive: false, dash: false, sprint: false };
    this.lens = G.rig.override = { pos: G.rig.pos.clone(), look: P.pos.clone(), fov: 60, follow: 1.6, lambda: 1.7 }; G.audio.swell(); G.audio.whale && this.soon(1.5, () => G.audio.whale());
  }
  // (on the tiers that draw the light through the water there is plenty of it: against it the shells and the shark were all one pale turquoise)
  clear([ray, fog], dt) { const G = this.game; G.godrayBoost = damp(G.godrayBoost, ray, 0.8, dt); G.atmos.fogBoost = damp(G.atmos.fogBoost, fog, 0.8, dt); }
  rising(dt, lead, P) {
    const G = this.game, t = this.since, g = this.groups[0], c = this.endAt; if (!c) return;
    if (lead) { g.kind = 'spiral'; g.go(c.x, lerp(c.y, -4.6, smoothstep(0.5, 9, t)), c.z, 4, 1.6, dt); }
    if (G.atmos.noShafts) G.godrayBoost = 1.6 * smoothstep(0, 4, t); else this.clear(TUNE.school.dim.end, dt); G.audio.intensity = lerp(0.8, 1, smoothstep(0, 5, t)); P.breath = Math.max(P.breath, 0.5); G.rig.distScale = damp(G.rig.distScale, 1, 2, dt);
    // she winds up with them, in the middle of it
    if (this.lens) {
      const two = this.folk.length > 1, side = two ? (G.net.slot ? 1 : -1) : 0, a = t * 0.55 + side * 1.57, r = two ? 2.4 : 1.2;
      _v.set(c.x + Math.sin(a) * r, Math.min(g.y + 2.4, -P.size * 0.3), c.z + Math.cos(a) * r).sub(P.pos); const l = _v.length(); P.mod = 1; P.ext.addScaledVector(_v, clamp(l, 0, 6) * 1.5 / Math.max(l, 0.3)); this.fetch(dt, P, _w.copy(_v).add(P.pos), l > 26 ? 1 : 0); P.vel.multiplyScalar(1 - Math.min(0.9, dt * 1.2));
      P.aimYaw = P.yaw + 0.5; P.aimPitch = damp(P.aimPitch, t < 9 ? 0.75 : 0.1, 2, dt); P.auto.forward = t < 9.5;
      // the lens goes down under them and looks up, turning slowly, and comes up to them at the end
      const o = this.lens, q = 0.9 + t * 0.09, up = smoothstep(9.5, 14.5, t); _v.set(c.x + Math.sin(q) * lerp(7.5, 10, up), lerp(g.y - 13.5, -3.2, up), c.z + Math.cos(q) * lerp(7.5, 10, up)); const gh = groundHeight(_v.x, _v.z) + 2; if (_v.y < gh) _v.y = gh;
      o.pos.lerp(_v, 1 - Math.exp(-1.5 * dt)); o.look.lerp(_w.set(c.x, lerp(g.y + 5, -1.5, up), c.z), 1 - Math.exp(-2.2 * dt)); o.fov = lerp(64, 56, up);
    }
    if (t > 9 && !this.aired) { this.aired = true; for (let i = 0; i < 12; i++) this.soon(0.2 + i * 0.085, () => this.blow()); }
    if (t > 10.6 && !this.saidAll) { this.saidAll = true; G.ui.toast(`${this.school.list.length} of ${TUNE.school.n} came through`, 'gold', true); G.audio.chime(); }
    if (t > 12.6 && !this.saidWay) { this.saidWay = true; G.ui.soft('They will know the way now', 3600); }
    if (t > 16 && !this.doneFlag && !G.passage.on) { this.doneFlag = true; G.goto(5); }
  }
  // one of them breathes out at the top
  blow() { const G = this.game, L = this.school.list.filter((m) => m.a); if (!L.length) return; const m = L[Math.floor(Math.random() * L.length)], p = m.a.pos; if (G.audio.ready) { const A = G.audio; A.noiseHit(A.now, 0.34, 'bandpass', 900, 420, 0.13, 0.7); } G.particles.splash.burst(_v.set(p.x, -0.1, p.z), 5, 1.2, 0.7, 0.05, null, 1.6); }

  // ---------------------------------------------------------------- words, here and over there
  hear(k, d, from) {
    const G = this.game, T = TUNE.school, P = G.player;
    if (k === 'phase') this.begin(PHASES[d.p] || 'call', d.t);
    else if (k === 'ask') {
      if (!Array.isArray(d.p) || !d.p.every(Number.isFinite)) return; const p = new THREE.Vector3(...d.p), slot = from === null ? G.net.slot || 0 : from, near = p.distanceTo(P.pos) < 70, C = this.calls;
      if (near) { G.audio.chirp(); this.rings.open(p, 0.8, T.call, 1.25, PALE, 0.75, { thick: 0.035 }); this.rings.open(p, 0.5, T.call * 0.55, 1.1, PALE, 0.4, { thick: 0.04, delay: 0.16 }); }
      const both = Object.entries(C).some(([s, t]) => +s !== slot && Math.abs(G.time - t) < T.both); C[slot] = G.time;
      if (!G.world.leads || this.phase !== 'call') return; let any = false;
      for (const g of this.lost) { const q = this.groups[g]; if (Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z) > T.call + 7) continue; any = true; if (both || this.heard[g] + 1 >= T.calls) this.say('join', { g, two: both ? 1 : 0 }); else this.say('answer', { g, p: d.p }); break; }
      if (!any) this.soon(0.6, () => { if (Math.random() < 0.6) G.audio.chirp(); });
    } else if (k === 'answer') {
      const q = this.groups[d.g]; if (!q) return; this.heard[d.g]++; (this.heardAt ||= [])[d.g] = Array.isArray(d.p) ? { x: d.p[0], y: d.p[1], z: d.p[2] } : null;
      for (let i = 0; i < 3; i++) this.soon(0.45 + i * 0.22, () => G.audio.chirp()); const c = new THREE.Vector3(q.x, q.y, q.z); this.soon(0.45, () => this.rings.open(c, 1, 9, 1.1, GOLD, 0.5, { thick: 0.06 }));
      if (d.g === 3) this.soon(0.3, () => { G.audio.splash(0.35); this.blow(); });
    } else if (k === 'join') {
      if (!(d.g > 0 && d.g < 4) || this.joined & (1 << d.g)) return; this.joined |= 1 << d.g; this.waited = T.alone * 0.55; this.lastJoin = G.time;
      const q = this.groups[d.g], c = new THREE.Vector3(q.x, q.y, q.z); for (const m of this.school.list) if (m.g === d.g && m.a) this.soon(0.1 + m.luck * 0.8, () => { if (m.a) G.particles.glow.burst(m.a.pos, 8, 1.1, 1.1, 0.13); });
      this.school.move(d.g, 0); this.rings.open(c, 2, 15, 1.4, GOLD, 0.8, { thick: 0.05 });
      if (d.two) { [0, 2, 4].forEach((n, i) => this.soon(i * 0.05, () => G.audio.note(n, 0.22))); G.ui.toast('Both at once', 'gold'); } else G.audio.chime();
      if (d.own) G.ui.soft('They have found their own way to her', 3400); G.audio.intensity = Math.min(0.62, G.audio.intensity + 0.04); G.ui.prompt(''); this.asks = false;
    } else if (k === 'gate') {
      if (!(d.i >= 0 && d.i < GATES) || this.gates & (1 << d.i)) return; this.gates |= 1 << d.i; const q = this.river.gates[d.i], n = popcount(this.gates); q.gone = true;
      this.rings.open(q.pos, 5.5, 13, 1.1, GOLD, 0.9, { thick: 0.05 }); G.audio.note(Math.min(4, n - 1), 0.24); if (n > 2) G.audio.note(Math.min(4, n - 3), 0.14); G.audio.dash(); G.audio.intensity = 0.55 + n * 0.055; this.flash(10);
      G.particles.bubbles.burst(q.pos, 26, 4, 1.4, 0.12); if (n === GATES) { this.soon(0.5, () => { G.ui.toast('Not one left behind', 'gold'); G.audio.chime(); }); }
    } else if (k === 'sting') { this.stung = true; const c = this.river.nettles; this.school.scatter(c, T.nettle, 3); for (let i = 0; i < 3; i++) this.soon(i * 0.12, () => G.audio.chirp()); G.particles.glow.burst(c, 16, 2.4, 1, 0.12); }
    else if (k === 'hold') { this.holds[d.s] = d.on ? G.time + T.hold + 0.5 : 0; if (d.on === 1) { G.audio.stroke && G.audio.stroke(1); const w = this.bySlot(d.s); this.rings.open(w.pos.clone(), 15, 6.5, 0.6, PALE, 0.4, { thick: 0.05 }); } }
    else if (k === 'pass') { const p = this.pass; if (d.n <= p.n) return; p.n = d.n; p.t0 = d.t; p.a = d.a; p.s = d.s; p.met = null; }
    else if (k === 'met') {
      const p = this.pass, s = this.tiger, g = this.groups[0]; if (p.met !== null) return; p.met = !!d.ok; p.tries++; G.ui.prompt(''); this.saidP = ''; const at = s ? s.pos.clone() : new THREE.Vector3(g.x, g.y, g.z);
      if (d.ok) { p.held++; if (d.two) p.need = Math.max(2, p.need - 1); G.audio.thud(1); G.audio.thud(0.6); G.particles.bubbles.burst(at, 60, 5, 1.4, 0.12); this.rings.open(at, 2, 16, 1, GOLD, 0.7, { thick: 0.05 }); G.rig.shake(0.35); G.ui.toast(d.two ? 'Together they hold' : 'They hold', 'gold'); [0, 2, 4].forEach((n, i) => this.soon(0.25 + i * 0.09, () => G.audio.note(n, 0.2))); }
      else { this.school.scatter(at, T.flee, null, 0.9); G.audio.thud(0.7); G.audio.dash(); G.rig.shake(0.7); G.particles.bubbles.burst(at, 70, 7, 1.6, 0.12); G.ui.toast(p.tries >= T.most ? 'It has had enough' : this.early && !this.holding ? 'Let go too soon. It breaks through' : 'It breaks through. They gather again', 'meh'); }
    }
  }

  packLife() {
    const p = this.pass, r = Math.round, a = [PHASES.indexOf(this.phase), r(this.t0 * 100), this.joined, this.gates, this.who ? this.slotOf(this.who) : -1, p.n, r(p.t0 * 100), r(p.a * 100), p.s, p.met === null ? 2 : p.met ? 1 : 0, p.held, p.tries, p.need || 3, this.heard[1] | (this.heard[2] << 2) | (this.heard[3] << 4)];
    for (const g of this.groups) g.pack(a); return a;
  }
  applyLife(a, age) {
    if (!Array.isArray(a) || a.length < 14 + 4 * Group.N) return; const p = this.pass, ph = PHASES[a[0]];
    if (ph && ph !== this.phase && !(this.phase === 'end')) this.begin(ph, a[1] / 100);
    // (whoever has just come: those who had been found are with them already)
    for (let g = 1; g < 4; g++) if (a[2] & (1 << g) && !(this.joined & (1 << g))) { this.joined |= 1 << g; this.school.move(g, 0); if (this.t < 3) this.shown = this.count(); }
    this.gates |= a[3]; for (const q of this.river.gates) if (this.gates & (1 << q.i)) q.gone = true;
    this.who = a[4] < 0 ? null : this.bySlot(a[4]); this.heard[1] = a[13] & 3; this.heard[2] = (a[13] >> 2) & 3; this.heard[3] = (a[13] >> 4) & 3;
    if (ph === 'tiger') { p.n = a[5]; p.t0 = a[6] / 100; p.a = a[7] / 100; p.s = a[8]; p.met = a[9] === 2 ? null : a[9] === 1; p.held = a[10]; p.tries = a[11]; p.need = a[12]; }
    for (let i = 0; i < 4; i++) this.groups[i].apply(a, 14 + i * Group.N, age, !this.linked); this.linked = true;
  }

  // ---------------------------------------------------------------- who does not know what to do (guide.js)
  next() {
    const p = this.phase;
    if (p === 'call') { const g = this.groups[this.to || this.lost[0]]; return g && this.lost.length ? { key: 'call' + this.to, at: g, prog: this.joined + this.called * 0.01, grain: 0.005, after: 22, say: 'Swim to the lost ones with <b>W</b><br>and press <b>Space</b> to call them' } : null; }
    if (p === 'river') { const q = this.river.gates[Math.max(0, this.nextGate)]; return { key: 'river', at: q.pos, prog: popcount(this.gates), after: 20, say: 'Swim into the shafts of light<br>The river carries her' }; }
    // (the tiger: the middle of the screen says all of it, at the moment it is time to do it)
    return null;
  }
  onDeath() { const G = this.game, g = this.groups[0]; G.respawnAt(new THREE.Vector3(g.x, Math.min(-4, g.y), g.z), g.yaw); }

  exit() {
    const G = this.game, P = G.player; kept = G.travelTo === 4 && G.passage.mate && G.passage.mateCh === 4 ? this.packLife() : null; delete G.input.rise; G.ui.hold(null); G.ui.prompt(''); G.ui.tips(''); G.parts.way.drop('lost'); G.parts.way.drop('gate');
    P.mod = 1; G.rig.wide = 0; G.rig.distScale = 1; if (G.rig.override === this.lens) G.rig.override = null; G.godrayBoost = 0; G.atmos.fogBoost = 0; G.sys.currents = false; P.control = true;
    this.river.hide(); this.rings.rest(); this.letTiger(); this.school.fear = null; G.ui.calm = false;
    if (G.travelTo !== 5) { this.school.clear(); G.school = null; }
  }
}
const popcount = (m) => { let n = 0; for (let i = 0; i < 8; i++) if (m & (1 << i)) n++; return n; };
