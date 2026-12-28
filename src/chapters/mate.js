// Chapter id 5, Finding a Mate. Six males come out of the school, and she swims from one to the other as long as she likes: nobody is chosen for
// her, by no key, no clock and no other player. Then the two of them dance, Space on the beat, shown like a film, and drift together in the light.
//
//   choose > chosen > dance > drift > gone
//
// From `chosen` on everything is reckoned from one moment (t0, on the clock both windows share), so for two both pairs dance to the same beat,
// and whoever comes back in the middle of it finds it where it is. Between the windows go only: who has asked for whom, who goes with whom, when
// the dance begins, and which beats were met. Nothing in here asks for more of the other one than that she may be late.
import * as THREE from 'three';
import '../ui/mate.css';
import { Chapter } from './base.js';
import { MEET } from './meeting.js';
import { School, Group } from '../creatures/school.js';
import { SIX, Suitor } from '../creatures/suitors.js';
import { song, beatsAt, Dance, words } from '../play/rhythm.js';
import { TUNE } from '../tuning.js';
import { U } from '../core/shared.js';
import { groundHeight } from '../world/terrain.js';
import { clamp, lerp, smoothstep, damp, dampAngle, wrapAngle, mulberry32, TAU } from '../core/util.js';

const PALE = [0.58, 0.88, 1], GOLD = [1, 0.7, 0.24], ROSE = [1, 0.58, 0.46], STILL = { forward: false, back: false, left: false, right: false, rise: false, dive: false, dash: false, sprint: false };
const COME = 4.6, GO = 1.45, DRIFT = song.long + 2.6; // (seconds in which they come together before the count, and when they begin to drift)
const mtof = (m) => 440 * 2 ** ((m - 69) / 12), ease = (k) => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); };
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3();

export class Mate extends Chapter {
  static meta = { title: 'Finding a Mate', sub: 'Six turn from the school toward you', mood: 'gathering' };

  enter() {
    const G = this.game, P = G.player, S = (this.S = 2 * G.species.stats.size);
    G.hud({ meters: false, growth: false, diet: false }); G.ui.calm = true; G.ui.tips(''); G.ui.prompt(''); G.showCard(Mate.meta);
    G.sys.sharks = false; G.sys.currents = false; G.sys.food = true;
    P.growth = 1; P.control = true; if (P.mode !== 'air') P.mode = 'swim'; P.lockAnim = null; P.bounds = P.bounds || { minX: -215, maxX: 215, minZ: -1370, maxZ: -60 };
    const c = (this.c = new THREE.Vector3(clamp(P.pos.x, -150, 160), -13.5, clamp(P.pos.z, -1006, -780))); if (groundHeight(c.x, c.z) > -40) c.set(MEET.x, -13.5, MEET.z);
    if (P.pos.distanceTo(c) > 60) { P.placeAt(new THREE.Vector3(c.x + (G.net.slot ? 1 : -1) * 2, c.y, c.z + 6), Math.PI, 'swim'); G.rig.snap(P); }
    // the school draws back and goes round them, far out
    const seed = (G.skySeed ?? G.worldSeed) + 5; if (!G.school || !G.school.list.length) { G.crowd.clear(); G.school = new School(G, TUNE.school.n, seed, [new Group('ring', c.x, c.y + 1, c.z)]).spawn(); }
    this.school = G.school; this.g = this.school.groups[0]; this.school.fear = null; for (const m of this.school.list) m.g = 0; this.g.kind = 'ring'; this.g.tight = 0;
    // the six, in another order round the ring in every life, coming in out of the haze
    const R = mulberry32((seed * 31) >>> 0), order = SIX.map((_, i) => i); for (let i = 5; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
    this.six = SIX.map((d, i) => new Suitor(G, d, i, (order.indexOf(i) / 6) * TAU + 0.5));
    for (const m of this.six) { m.place(c, TUNE.mate.ring, 0, m.pos); _a.copy(m.pos).sub(c).setY(0).normalize(); m.pos.addScaledVector(_a, 34 + m.i * 5); if (m.id === 'diver') m.pos.y = -52; m.vel.copy(_a).multiplyScalar(-4); m.yaw = Math.atan2(-_a.x, -_a.z); m.draw(0.016); }
    this.song = song; this.stage = 'choose'; this.t0 = [0, 0]; this.owner = [null, null]; this.mine = null; this.dance = new Dance(); this.asks = []; this.askT = -99; this.asked = null; this.holdT = 0; this.near = null; this.co = [null, null]; this.close = [0, 0]; this.R = TUNE.mate.ring; this.since = G.time; this.beatN = 0; this.barN = -1; this.hits = [];
    this.rings = G.cast.rings; this.body = { her: { last: new THREE.Vector3(), roll: 0 }, him: { last: new THREE.Vector3(), roll: 0 } };
    this.card = document.createElement('div'); this.card.className = 'suitor-card glass'; document.body.appendChild(this.card); this.cardOf = null;
    G.audio.intensity = 0.7;
    // (beside one of them Space is for him; everywhere else it takes her up)
    const me = this; Object.defineProperty(G.input, 'rise', { configurable: true, get() { const on = this.down('Space'); if (!on) me.forHim = false; return me.near || me.forHim || me.stage !== 'choose' ? false : on; } }); // (forHim: a key that was meant for him takes her nowhere if he goes, until she lets go of it)
  }

  slotOf(p) { return p.remote ? p.slot : this.game.net.slot || 0; }
  get me() { return this.game.net.slot || 0; }
  // the other one, if she is in this part of their life too
  get mate() { const G = this.game, Q = G.passage.mate; return Q && G.passage.mateCh === 5 && Q.alive !== false ? Q : null; }
  get folk() { return this.mate ? [this.game.player, this.mate] : [this.game.player]; }
  // seconds of the dance gone by (before the count: below nought)
  clock(slot = this.me) { return this.t0[slot] ? this.game.time - this.t0[slot] : -99; }

  update(dt) {
    super.update(dt);
    const G = this.game, P = G.player, lead = G.world.leads, T = TUNE.mate; P.breath = Math.max(P.breath, 0.45); // (she holds her breath as long as this takes)
    if (lead) this.settle();
    // who has nobody to answer her takes the matter into her own hands
    if (this.asked && G.time - this.askT > 1.5) { const id = this.asked; this.asked = null; if (this.of(id).owner < 0) this.say('his', { id, s: this.me }); }
    const t = this.clock(); if (this.mine) this.stage = t < -COME ? 'chosen' : t < DRIFT ? 'dance' : this.stage === 'gone' ? 'gone' : 'drift';
    this.attend(dt, P, lead); if (this.stage === 'choose' || this.stage === 'chosen') this.meetThem(dt, P);
    this.R = damp(this.R, this.folk.every((p) => this.owner[this.slotOf(p)]) ? 24 : T.ring, 0.9, dt);
    for (const m of this.six) { if (m.owner >= 0 && this.danced(m, dt)) continue; m.update(dt, this.E || this.c, this.R, m.owner >= 0 ? null : m.with, P, m.owner < 0 && m.comes >= 0 ? this.folk.find((p) => this.slotOf(p) === m.comes) : null, m.with ? this.sideOf(m) : 0); for (const p of this.folk) if (m.owner < 0) m.room(p, dt); if (m.owner < 0 && !m.with) m.shun(G.camera.position, dt); const F = this.school.stage; if (F && m !== this.near) m.clear(F.p, F.from || G.rig.pos, F.r + 2, dt); }
    if (this.mine && t >= -COME) this.film(dt, t, P);
    for (const m of this.six) m.draw(dt);
    // (the school rings them round, and once they dance it goes along with them and keeps out of the picture)
    const E = (this.E ||= this.c.clone()), all = this.folk.every((p) => this.t0[this.slotOf(p)]), on = all && this.stage !== 'choose' && t > -COME; if (on) { const two = this.folk.length > 1; this.figure(this.clock(two ? 0 : this.me), two ? 0 : this.me, 1, _her, _him, _q); if (two) _q.add(_a.set(6.2, 0.7, 2)); E.lerp(_q, 1 - Math.exp(-1.2 * dt)); } else E.copy(this.c);
    this.g.x = E.x; this.g.y = E.y + 1; this.g.z = E.z; this.g.r0 = damp(this.g.r0 ?? 22, on ? 21 : 22, 0.6, dt); this.school.stage = this.mine && t > -COME && this.mid ? (this.stageAt ||= { p: this.mid, r: 12 }) : this.pair && this.near ? (this.pairAt ||= { p: new THREE.Vector3(), from: new THREE.Vector3(), r: 5.5 }) : null; if (this.pairAt && this.school.stage === this.pairAt) { this.pairAt.p.copy(this.near.pos).add(P.pos).multiplyScalar(0.5); this.pairAt.from.copy(this.pair.pos); }
    this.school.update(dt); this.rings.update(dt);
  }
  of(id) { return this.six.find((m) => m.id === id); }
  // where the light comes from (down here, bent by the sea): from its side everything has its colors, and against it everything is dark
  get sun() { if (!this.sunAt) { const s = U.uFogSun.value; this.sunAt = new THREE.Vector3(s.x, Math.max(s.y, 0.5), s.z); if (Math.hypot(s.x, s.z) < 0.08) this.sunAt.z = -0.5; this.sunAt.normalize(); } return this.sunAt; }
  // The two of them are looked at across the line between them, from behind her: he swims a little ahead at her side, so both are in the picture, and
  // left stays left under her keys (seen from in front A turned her to the right)
  across(m, p, out, side = m.side) { const a = Math.atan2(m.pos.x - p.pos.x, m.pos.z - p.pos.z) + (side * Math.PI) / 2; return out.set(Math.sin(a), 0, Math.cos(a)); }
  sideOf(m) { this.across(m, m.with, _c); return _c.x * Math.cos(m.yaw) - _c.z * Math.sin(m.yaw) > 0 ? -1 : 1; }
  // Is he in the picture, and not behind her? Only then is anything said of him. (He was announced while the lens was still on its way: one read of the swift one and saw blue)
  shown(m) {
    const c = this.game.camera; _a.copy(m.pos).project(c); _b.copy(this.game.player.pos).project(c);
    return _a.z < 1 && Math.abs(_a.x) < 0.92 && Math.abs(_a.y) < 0.86 && Math.hypot((_a.x - _b.x) * (c.aspect || 1.6), _a.y - _b.y) > 0.34;
  }
  // near one of them: both in one picture. She swims as before, and as soon as she goes on the lens is behind her alone again
  both(m, P) {
    const G = this.game, S = this.S; if (!m || this.mine) { if (this.pair && G.rig.override === this.pair) G.rig.override = null; this.pair = null; return; }
    const o = (this.pair ||= { pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 50, follow: 3.6, lambda: 2.3 }); if (!G.rig.override) G.rig.override = o; if (G.rig.override !== o) return;
    this.across(m, P, _c, (this.co[this.me] || m).side); _a.copy(m.pos).add(P.pos).multiplyScalar(0.5);
    // (as far off as it takes to have both of them whole in the picture, above his card)
    const flat = Math.hypot(m.pos.x - P.pos.x, m.pos.z - P.pos.z), d = Math.max(2.6 * S + 0.42 * m.pos.distanceTo(P.pos), (0.5 * Math.abs(m.pos.y - P.pos.y) + 0.45 * S) / 0.28, (0.5 * flat + 0.6 * S) / (0.37 * (G.camera.aspect || 1.6))); o.look.copy(_a); o.look.y -= 0.14 * d; o.pos.copy(_a).addScaledVector(_c, d); o.pos.y = Math.min(o.pos.y + 1.05 * S, -0.8); _b.copy(P.pos).sub(m.pos).setY(0).normalize(); o.pos.addScaledVector(_b, 0.5 * S);
    // (the lens comes after them by a share of a second: she glided out of the picture, and he with her)
    _b.copy(P.vel).add(m.vel).multiplyScalar(0.5 / o.follow); o.pos.add(_b); o.look.add(_b); o.pos.y = Math.min(o.pos.y, -0.8);
  }

  // ================================================================ she meets them
  // (whatever a window is busy with itself: the same in both)
  attend(dt, P, lead) {
    const G = this.game, T = TUNE.mate, S = this.S, F = this.folk;
    // (the ring comes after her, slowly, if she swims off: nobody has to look for them)
    if (lead && !this.t0[0] && !this.t0[1]) { let far = 1e9, who = null; for (const p of F) { const d = Math.hypot(p.pos.x - this.c.x, p.pos.z - this.c.z); if (d < far) { far = d; who = p; } } if (far > 24) { const k = Math.min(1, (lerp(3, 5, clamp((far - 24) / 20, 0, 1)) * dt) / far); this.c.x += (who.pos.x - this.c.x) * k; this.c.z += clamp(who.pos.z, -1006, -780) === who.pos.z ? (who.pos.z - this.c.z) * k : 0; } }
    this.keep(dt, P); const at = (s) => F.find((p) => this.slotOf(p) === s) || null;
    for (const m of this.six) { m.with = false; if (m.comes >= 0) { m.comeT += dt; const c = this.co[m.comes]; if (m.comeT > 20 || m.owner >= 0 || this.owner[m.comes] || c) m.comes = -1; } }
    // (both of them may have stopped for the same one: then he swims beside whoever was first, and the other one is there as well and may ask him too)
    const [a, b] = this.co, two = a && b && a.m === b.m && at(0) && at(1), late = two ? (a.at <= b.at ? 1 : 0) : -1;
    for (const s of [0, 1]) { const c = this.co[s], p = c && at(s); if (!c) continue; c.lost = p ? 0 : (c.lost || 0) + dt; if (c.lost > 3 || c.m.owner >= 0) { this.co[s] = null; continue; } if (p && s !== late) { c.m.with = p; c.m.side = c.side; } }
  }
  // how far he lies beside her nose
  aside(m, P) { return wrapAngle(Math.atan2(m.pos.x - P.pos.x, m.pos.z - P.pos.z) - P.yaw); }
  // Which of the six swims beside her: one at a time, and only her own window decides it for her. (Both windows used to judge it from where everybody
  // was, and he stood where she had passed him: his card was gone after a second.) He comes along at her side at her pace, and she is free of him by
  // swimming away: a dash, off to the other side, to another one, or simply on, once there was time to read who he is
  keep(dt, P) {
    const G = this.game, T = TUNE.mate, S = this.S, s = this.me, c = this.co[s], sp = P.vel.length(); if (this.mine || this.owner[s]) return;
    const asks = this.holdT > 0 || !!this.asked; let to = null, bd = 1e9;
    for (const m of this.six) {
      if (m.owner >= 0 || (c && c.m === m) || G.time < m.cool) continue; const d = m.pos.distanceTo(P.pos), off = Math.abs(this.aside(m, P)), hers = this.co[1 - s] && this.co[1 - s].m === m;
      // (near her and before her, or a little further off if she comes straight at him: then he turns to her in good time. Swimming past at speed, on her way to another one, she is left alone, and most of all by one she has met, or who is with the other one)
      if ((d < T.near * S && off < (hers ? 0.4 : sp > 3 ? (m.met ? 0.45 : 0.8) : 1.35)) || (!c && d < T.sees * S && off < 0.5 && sp > 1.5)) { if (d < bd) { bd = d; to = m; } }
    }
    if (!c) { this.otherT = 0; if (to) this.take(to, P, to.comes === s); return; }
    c.t += dt; const m = c.m, d = m.pos.distanceTo(P.pos), off = Math.abs(this.aside(m, P)); if (asks) { this.otherT = 0; return; }
    // (another one takes his place if he is clearly nearer for a good moment, or if it is him she turns to)
    this.otherT = to && sp > 1.2 && (d - bd > T.other * S || (c.t > T.join && off > 0.75 && Math.abs(this.aside(to, P)) < 0.4)) ? (this.otherT || 0) + dt : 0; if (this.otherT >= T.sure) { this.otherT = 0; this.take(to, P); return; }
    // (she presses on: W, let go of since she has seen who he is and then held for a moment, means "not him", and he goes at once. She was told to swim on, held it
    // for one second and for two, and nothing came of it, for the first nine of them were his. Whoever has held it all the way here has not said anything yet)
    const on = G.input.forward; if (!on || this.near !== m || !this.saw) { c.press = 0; if (!on && this.near === m && this.saw) c.told = true; } else if (c.told) c.press += dt; if (this.near === m && this.saw) c.read += dt;
    c.away = c.t > T.join && sp > 1.5 && off > 2.1 ? c.away + dt : 0; c.on = sp > 2.2 ? c.on + dt : 0;
    if (d > T.leave * S * (c.t < T.join ? 1.5 : 1) || (P.dashT > 0 && c.t > 1.5) || c.away > 0.7 || (c.press > T.press && c.read > T.read) || (c.t > T.stay && c.on > 1.5) || (c.came && c.t > 13)) { m.cool = G.time + (c.came ? 12 : 7); this.say('with', { id: null, s }); }
  }
  // (on which side: where he is. If he is straight ahead: so that the two of them are seen from where the light comes from)
  take(m, P, came = false) { const a = this.aside(m, P), q = P.yaw + 2.6, sun = this.sun, v = Math.abs(a) > 0.3 ? Math.sign(a) : Math.sin(q) * sun.x + Math.cos(q) * sun.z >= Math.sin(q - 5.2) * sun.x + Math.cos(q - 5.2) * sun.z ? 1 : -1; this.say('with', { id: m.id, s: this.me, v, at: Math.round(this.mate ? this.game.net.now() : this.game.time * 1000), came: came ? 1 : 0 }); }
  company(s, m, v, at, came) {
    const c = this.co[s], p = c && c.m !== m && c.m.owner < 0 ? this.folk.find((q) => this.slotOf(q) === s) : null; if (p) c.m.leave(p, c.side); // (off to his own side, and not across the lens on its way back behind her)
    this.co[s] = null; if (!m || m.owner >= 0 || this.owner[s]) return;
    this.co[s] = { m, at, side: v < 0 ? -1 : 1, came: !!came, t: 0, away: 0, on: 0, press: 0, read: 0, told: false }; m.comes = -1; if (m.dipT > 4) { m.bow(); if (s === this.me) this.game.audio.chirp(); }
  }
  meetThem(dt, P) {
    const G = this.game, T = TUNE.mate, way = G.parts.way;
    // (somebody who keeps still, or does not know how to go to them: then they come to her, one after the other, and bow, and swim on)
    this.stillT = this.mine || this.near || P.vel.length() > 0.8 ? 0 : (this.stillT || 0) + dt; if (this.stillT > (this.visited ? 5 : 14) && this.t > 18 && !this.six.some((m) => m.comes === this.me)) { let to = null, bd = 1e9; for (const m of this.six) { if (m.owner >= 0 || m.with || m.comes >= 0 || G.time < m.cool) continue; const d = m.pos.distanceTo(P.pos) + (m.met ? 90 : 0); if (d < bd) { bd = d; to = m; } } if (to) { this.visited = true; this.say('come', { id: to.id, s: this.me }); } }
    const down = G.input.down('Space'), tap = G.input.tap('Space'), was = this.near, his = () => (!this.mine && this.co[this.me] ? this.co[this.me].m : null); let near = his();
    // (the one whose card is on the screen as the key goes down is the one she asks, also while his card is just going. The wrong one was hers for good, chosen by a key that was meant for another)
    const card = this.cardOf || (G.time - this.cardAt < 0.5 ? this.cardWas : null); let back = tap && card && card !== near && card.owner < 0 && !this.mine && card.pos.distanceTo(P.pos) < T.leave * this.S; if (back) { this.take(card, P); near = his(); back = near === card; }
    if (near !== this.near) { this.near = near; this.nearT = 0; this.holdT = 0; this.fresh = false; this.saw = false; G.ui.hold(null); if (near) G.ui.soft(''); else G.ui.prompt(''); }
    if (back) { this.nearT = 9; this.saw = true; }
    this.both(near, P);
    // (first she sees him: until the lens has both of them, no key means anything, and nothing is said of one who is not in the picture. And a key that was down before she came to him is not for him)
    this.nearT += dt; this.lostT = near && this.shown(near) ? 0 : (this.lostT || 0) + dt;
    const seen = (this.saw = !!near && ((this.nearT > 0.7 && (G.rig.override !== this.pair || G.rig.blend > 0.8) && this.lostT < (this.saw ? 0.35 : 1e-3)) || (down && this.fresh && near === was))); if (near && tap) { this.forHim = true; this.fresh = seen; this.holdT = 0; } if (!down) this.fresh = false;
    if (seen && !near.met) { near.met = true; G.audio.note(this.six.filter((m) => m.met).length - 1, 0.16); }
    // (the two of them swim side by side quietly, not as fast as she can)
    P.mod = damp(P.mod, near ? T.calm : 1, 2.2, dt);
    this.showCard(seen ? near : null);
    if (near) G.ui.prompt(!seen ? '' : down && !this.fresh ? 'Let go, then hold Space to choose him' : 'Hold Space to choose him');
    // (a quiet ring of his own color round each of them: these six, and not the school)
    if (!this.mine) for (const m of this.six) if (m.owner < 0 && m !== near) { const d = m.pos.distanceTo(P.pos); this.rings.put(m.pos, m.size * 0.86, m.d.glow, (m.met ? 0.2 : 0.42) * (0.8 + 0.2 * Math.sin(G.time * 1.6 + m.i)) * smoothstep(3, 7, d) * smoothstep(60, 24, d), { thick: 0.035, fill: 0.1 }); }
    if (this.stage === 'chosen') { this.waiting(); return; }
    const met = this.six.filter((m) => m.met).length; G.ui.setObjective(this.t < 3 ? '' : met ? `Six males have come  ·  met ${met} of 6` : 'Six males have come. Meet them');
    // Space, held for a second: him
    if (seen && down && this.fresh && P.control && this.t > 1.5 && !this.asked) this.holdT += dt; else this.holdT = Math.max(0, this.holdT - dt * 3);
    if (this.holdT > 0) P.vel.multiplyScalar(Math.exp(-2.2 * dt));
    G.ui.hold(near && this.holdT > 0.02 ? Math.min(1, this.holdT / T.hold) : null);
    if (near && this.holdT >= T.hold) { this.holdT = 0; this.fresh = false; G.ui.hold(null); this.asked = near.id; this.askT = G.time; this.say('ask', { id: near.id, s: this.me, at: Math.round(this.mate ? G.net.now() : G.time * 1000) }); }
    // The needle: to the nearest one she has not met, and it stays with him until she has, or has turned to another one, or he has gone far off and
    // another is much nearer. (It went to whoever was nearest, and they swim all round her. Then it stayed with one who was 50 m away.) And rather to one who is free than to one beside the other one
    if (near) way.rest(); else {
      const off = (m) => Math.abs(this.aside(m, P)), dist = (m) => m.pos.distanceTo(P.pos); let to = null, bd = 1e9, aim = null, ba = 0.5; for (const m of this.six) { if (m.owner >= 0 || (m.met && met < 6)) continue; const d = dist(m) + 2 * off(m) + (m.with ? 24 : 0), a = off(m); if (d < bd) { bd = d; to = m; } if (a < ba && d < 34) { ba = a; aim = m; } }
      const was = this.to, keep = was && was.owner < 0 && !was.met; this.toT = (this.toT || 0) + dt;
      if (keep) { this.turnT = aim && aim !== was && off(was) > 1.2 ? (this.turnT || 0) + dt : 0; this.farT = to !== was && dist(was) > 26 && dist(to) < 0.65 * dist(was) ? (this.farT || 0) + dt : 0; to = this.turnT > 0.9 ? aim : this.farT > 1.5 && this.toT > 6 ? to : was; }
      if (to !== was) { this.toT = this.turnT = this.farT = 0; this.to = to; } if (to && met < 6) way.offer('suitor', { key: to.id, pos: to.pos, label: 'One of the six', rank: 2, patience: 1e9 }); else way.drop('suitor');
    }
  }
  // (what he has to give stands always in the same place, under the two of them)
  showCard(m) {
    const e = this.card; if (m !== this.cardOf) { if (this.cardOf) { this.cardWas = this.cardOf; this.cardAt = this.game.time; } this.cardOf = m; if (m) { this.otherT = 0; const d = m.d; e.innerHTML = ''; e.append(Object.assign(document.createElement('b'), { textContent: d.name }), Object.assign(document.createElement('p'), { textContent: d.line })); const q = document.createElement('div'); q.className = 'sc-eggs'; q.append(Object.assign(document.createElement('span'), { textContent: 'Eggs' })); for (let i = 0; i < 5; i++) { const k = document.createElement('i'); if (i < d.eggs) k.className = 'on'; q.append(k); } e.append(q); } e.classList.toggle('show', !!m); }
  }
  // she has chosen, the other one has not: he swims at her side, and she may begin alone
  waiting() {
    const G = this.game, T = TUNE.mate, Q = this.mate, w = G.time - this.chosenT, other = Q && !this.owner[this.slotOf(Q)]; if (this.clock() > -90 || !other) { G.ui.setObjective(''); if (this.askE) { this.askE = false; G.ui.prompt(''); } return; }
    G.ui.setObjective(`${Q.name} is still choosing. He will wait with you`);
    if (w > T.wait && !this.askE) { this.askE = true; G.ui.prompt('Press E to dance now'); }
    if (w > T.wait && (G.input.tap('KeyE') || w > T.goes)) { this.askE = false; G.ui.prompt(''); this.say('dance', { m: 1 << this.me, t: +(G.time + COME + 0.8).toFixed(2) }); }
  }

  // The one who leads the world decides who goes with whom (the earlier one, after a moment in which the other word may still come in), and when they dance
  settle() {
    const G = this.game; for (const a of this.asks) if (!a.done && G.time >= a.t) { a.done = true; const m = this.of(a.id); if (m && m.owner < 0) { const all = this.asks.filter((q) => q.id === a.id), first = all.reduce((x, y) => (y.at < x.at || (y.at === x.at && y.s < x.s) ? y : x)); for (const q of all) q.done = true; this.say('his', { id: a.id, s: first.s }); } }
    this.asks = this.asks.filter((a) => !a.done);
    const slots = this.folk.map((p) => this.slotOf(p)); if (!slots.every((s) => this.owner[s])) return; let mask = 0; for (const s of slots) if (!this.t0[s]) mask |= 1 << s;
    if (mask && G.time > (this.lastHis || 0) + 0.6) this.say('dance', { m: mask, t: +(G.time + COME + 1.4).toFixed(2) });
  }

  hear(k, d, from) {
    const G = this.game;
    if (k === 'ask') { if (G.world.leads && this.of(d.id)) this.asks.push({ id: d.id, s: d.s, at: d.at, t: G.time + (this.mate ? 0.18 : 0) }); }
    else if (k === 'his') this.give(d.id, d.s);
    else if (k === 'with') this.company(d.s, d.id ? this.of(d.id) : null, d.v, d.at, d.came);
    else if (k === 'come') { const m = this.of(d.id); if (m && m.owner < 0) { m.comes = d.s; m.comeT = 0; } }
    else if (k === 'dance') { for (const s of [0, 1]) if (d.m & (1 << s) && !this.t0[s] && Number.isFinite(d.t)) this.t0[s] = d.t; }
    else if (k === 'hit' && from !== null) {
      // the other one has met a beat: her note comes a third above, and if both met it, it is a chord and the two rings touch
      const n = song.notes[d.n]; if (!n) return; this.close[from] = Math.min(1, this.close[from] + 0.12); const both = this.hits[d.n]; this.theirs = d.n; if (G.audio.ready) { const A = G.audio; A.pluck(A.now, mtof(n.f + (both ? 5 : -7)), both ? 0.1 : 0.045); }
      this.flare(from, both ? GOLD : PALE, both ? 1 : 0.5); if (both) this.together(n.n);
    } else if (k === 'breath' && from !== null) this.breathe(this.owner[from], from);
    else if (k === 'went' && from !== null && !this.locked && this.mate && this.stays()) G.ui.toast(`${this.mate.name} has set out for home. Take your time`, 'good', true); // (whoever dances is told nothing: she sees them go)
  }
  // he goes with her
  give(id, s) {
    const G = this.game, m = this.of(id); if (!m || m.owner >= 0 || this.owner[s]) return; m.owner = s; m.with = false; this.owner[s] = m; this.co[s] = null; if (this.co[1 - s] && this.co[1 - s].m === m) this.co[1 - s] = null; this.lastHis = G.time; m.bow(); if (this.asked && (s === this.me || this.asked === id)) this.asked = null;
    if (s === this.me) {
      this.mine = m; m.met = true; this.near = null; this.showCard(null); this.chosenT = G.time; G.stats.sire = id; this.stage = 'chosen'; G.ui.prompt(''); G.ui.hold(null); G.ui.setObjective(''); G.parts.way.drop('suitor'); G.parts.way.rest();
      G.ui.toast(`${m.d.name} is her mate`, 'gold'); G.audio.chirp(); G.audio.chime(); this.rings.open(m.pos.clone(), 1.5, 8, 1.6, GOLD, 0.8, { thick: 0.06 }); G.particles.glow.burst(m.pos, 24, 1.6, 1.6, 0.14); for (const o of this.six) if (o !== m) o.bow();
    } else if (this.mate) {
      const who = this.mate.name; if (this.near === m || G.time - this.askT < 2.5) { this.near = null; this.showCard(null); G.ui.prompt(''); G.ui.toast(`${who} was quicker. He bows to you and goes with her`, 'good'); m.bow(); } else G.ui.toast(`${m.d.name} goes with ${who}`, 'good');
    }
  }

  // ================================================================ the dance
  // Where the two of them are at the time t, as the film has it: q the middle between them, her and him from there. c: how close they have come (0 to 1)
  figure(t, slot, c, her, him, q) {
    const S = this.S, side = slot ? 1 : 0, [A, B, C] = song.parts, T = TUNE.mate, big = this.owner[slot] ? this.owner[slot].size / S : 1;
    const u = Math.max(-COME, t), go = GO * Math.min(u, A.to) + 0.5 * Math.max(0, Math.min(u, C.to) - A.to) + 0.35 * Math.max(0, u - C.to), up = ease((u - C.from) / (C.to - C.from)), down = ease((u - DRIFT) / 12);
    q.set(this.c.x - 14 + go + side * 12.5, lerp(this.c.y, -5.2, up) - down * 0.9 + side * 1.4, this.c.z + side * 4); // (the second pair has a place of its own)
    // side by side, one stroke for the two of them
    const surge = Math.sin(beatsAt(u) * TAU) * 0.2, d1 = lerp(0.95, 0.62, c) * S * (0.5 + 0.5 * big);
    const h1 = _a.set(surge + 0.25 * S, -0.16 * S + Math.sin(u * 0.9) * 0.25, d1 * 0.62), m1 = _b.set(surge - 0.2 * S, 0.34 * S + Math.sin(u * 0.9 + 1.2) * 0.25, -d1 * 0.62);
    // round each other: half a turn in every bar, slow, quick, slow
    const turn = (x) => { const f = Math.floor(x), r = x - f; return Math.PI * (f + r - 0.11 * Math.sin(r * TAU)); }, bar = (u - B.from) / (4 * T.beat), an = turn(bar) + 0.5 * Math.PI, r2 = lerp(1.45, 0.8, c) * S * (0.6 + 0.4 * big), k3 = smoothstep(B.to - 1, C.from + 2.5, u), r3 = lerp(r2, 0.74 * S * (0.6 + 0.4 * big) * lerp(1.25, 1, c), k3), lift = Math.sin(an) * 0.22 * S;
    her.set(Math.cos(an) * r3, lift, Math.sin(an) * r3); him.set(-Math.cos(an) * r3, -lift + 0.08 * S, -Math.sin(an) * r3);
    const k2 = ease((u - A.to + 0.4) / 2.6); her.lerpVectors(h1, her, k2); him.lerpVectors(m1, him, k2);
    // and at rest: he above her
    const k4 = ease((u - DRIFT + 2.2) / 4.5); if (k4 > 0) { _c.set(0.1 * S, -0.16 * S, 0); her.lerp(_c, k4); _c.set(-0.16 * S, 0.2 * S + 0.1 * S * big + Math.sin(u * 0.6) * 0.05, 0.02 * S); if (k4 < 0.98) him.y += Math.sin(k4 * Math.PI) * 0.55 * S; him.lerp(_c, k4); }
    this.k4 = k4; return q;
  }
  // a body goes where the figure has it: its nose along the way it is going, banking into the turn
  pose(b, a, to, dt, yaw = null) {
    const v = _d.copy(to).sub(b.last).divideScalar(Math.max(dt, 1e-4)); if (!b.on) { v.set(0, 0, 0); b.on = true; } b.last.copy(to); const sp = v.length(), y0 = a.yaw; let want = sp > 0.35 ? Math.atan2(v.x, v.z) : a.yaw; if (yaw !== null) want = yaw;
    a.yaw = dampAngle(a.yaw, want, yaw !== null ? 1.6 : 5, dt); const turn = wrapAngle(a.yaw - y0) / Math.max(dt, 1e-4);
    a.pitch = damp(a.pitch, clamp(Math.asin(clamp(v.y / Math.max(sp, 1), -1, 1)), -0.7, 0.7) * (yaw !== null ? 0.4 : 1), 3, dt); a.roll = damp(a.roll, clamp(-turn * 0.42, -0.8, 0.8), 3, dt); a.pos.copy(to); if (a.vel) a.vel.copy(v).clampLength(0, 9); return turn;
  }
  // the one who goes with somebody: with her in the dance, at her side before it. (false: nobody has him yet)
  danced(m, dt) {
    const G = this.game, s = m.owner, t = this.clock(s), p = s === this.me ? G.player : this.mate, b = (m.body ||= { last: new THREE.Vector3() }); if (!p) { m.away = (m.away || 0) + dt; return false; }
    if (t < -COME) { const yaw = p.yaw, S = this.S; _a.set(p.pos.x + Math.cos(yaw) * S * 1.35 - Math.sin(yaw) * 0.5, p.pos.y + 0.4, p.pos.z - Math.sin(yaw) * S * 1.35 - Math.cos(yaw) * 0.5).sub(m.pos); m.vel.lerp(_a.multiplyScalar(1.1).add(p.vel).clampLength(0, 8), 1 - Math.exp(-2 * dt)); m.pos.addScaledVector(m.vel, dt); const sp = m.vel.length(); m.yaw = dampAngle(m.yaw, sp > 1 ? Math.atan2(m.vel.x, m.vel.z) : yaw, 2.4, dt); m.pitch = damp(m.pitch, 0, 2, dt); m.roll = damp(m.roll, 0, 2, dt); m.phase += dt * (0.3 + sp * 0.06); m.amp = damp(m.amp, 0.6, 2, dt); m.glide = damp(m.glide, 0.4, 2, dt); m.headYaw = damp(m.headYaw, 0, 2, dt); m.bound(G.time); b.on = false; return true; }
    if (!m.from) { m.from = m.pos.clone(); b.on = false; }
    this.figure(t, s, this.close[s], _her, _him, _q); _him.add(_q); const k = ease((t + COME) / (COME - 0.5)); if (k < 1) _him.lerpVectors(m.from, _him, k);
    if (this.goneT && s === this.me) { this.off = (this.off || 0) + dt; _him.add(_a.set(-0.4, 0.1, -1).multiplyScalar(2.6 * ease(this.off / 3) * this.off)); }
    const turn = this.pose(b, m, _him, dt, this.k4 > 0.5 && !this.goneT ? Math.PI / 2 : null); m.turn = damp(m.turn, clamp(turn * 0.3, -1, 1), 4, dt); const calm = this.k4;
    m.phase = beatsAt(t) * lerp(1, 0.5, calm) + 0.5; m.amp = damp(m.amp, lerp(0.95, 0.3, calm), 2, dt); m.glide = damp(m.glide, lerp(0.05, 0.6, calm), 2, dt); m.headYaw = damp(m.headYaw, 0, 2, dt); return true;
  }

  film(dt, t, P) {
    const G = this.game, S = this.S, D = this.dance, me = this.me, m = this.mine, b = this.body.her;
    if (!this.locked) { this.locked = true; b.from = P.pos.clone(); b.on = false; P.control = false; P.auto = { ...STILL }; P.mode = 'locked'; P.lockAnim = 'swim'; this.pair = null; document.body.classList.add('film'); this.quiet = G.ui.hush; G.ui.hush = true; this.lens = G.rig.override = { pos: G.rig.pos.clone(), look: P.pos.clone(), fov: 58, follow: 3, lambda: 1.6 }; G.audio.swell(); G.ui.setObjective(''); G.ui.prompt(''); G.ui.tips(''); G.parts.way.drop('suitor'); if (t > 1) { this.stage = 'dance'; D.step(t); this.beatN = song.beats.length; song.beats.forEach((q, i) => { if (q.t > t + 0.1 && i < this.beatN) this.beatN = i; }); } }
    G.parts.way.rest(); const c = (this.close[me] = clamp(this.close[me] - dt * 0.012, 0, 1));
    // ---- her
    this.figure(t, me, c, _her, _him, _q); const mid = (this.mid ||= new THREE.Vector3()).copy(_q); _her.add(_q); const k = ease((t + COME) / (COME - 0.5)); if (k < 1) _her.lerpVectors(b.from, _her, k); this.pose(b, P, _her, dt, this.k4 > 0.5 ? Math.PI / 2 : null); P.aimYaw = P.yaw; P.aimPitch = P.pitch;
    P.stroke = beatsAt(t) * lerp(1, 0.5, this.k4) + 0.5; P.amp = damp(P.amp, lerp(0.95, 0.3, this.k4), 2, dt); P.glide = damp(P.glide, lerp(0.05, 0.6, this.k4), 2, dt);
    this.beats(t); if (t > -1.2 && t < song.long + 0.6) this.keys(t, P, mid); this.lensOf(t, t < 0 ? _d.copy(P.pos).add(m.pos).multiplyScalar(0.5).lerp(mid, ease((t + COME) / COME)) : mid); // (at first it goes by where they really are)
    if (this.close[1 - me]) this.close[1 - me] = clamp(this.close[1 - me] - dt * 0.012, 0, 1);
    const last = song.parts[2]; this.light(dt, t, last); G.audio.intensity = t < DRIFT ? lerp(0.6, 1, smoothstep(0, last.to, t)) : lerp(1, 0.6, smoothstep(DRIFT, DRIFT + 9, t));
    // ---- the light round them: a ring that stays, and one that closes on it and touches it on the beat
    const r0 = 1.72 * S * (0.7 + 0.3 * m.size / S); if (t > -0.6 && t < song.long + 0.4) {
      this.glow = damp(this.glow || 0, 0, 3.2, dt); const pulse = 0.5 + 0.5 * Math.cos(beatsAt(t) * TAU), hold = D.held; this.rings.put(mid, r0 * (1 + 0.012 * pulse), hold || this.glow > 0.35 ? GOLD : PALE, 0.3 + 0.12 * pulse + 0.55 * this.glow + (hold ? 0.25 : 0), { thick: 0.022 + 0.016 * this.glow, fill: 0.12 * this.glow });
      const ahead = 1.6; const come = (at, long) => { const w = at - t; if (w > ahead || w < -0.05) return; const q = w / ahead; this.rings.put(mid, r0 * (1 + 1.25 * Math.max(0, q)), long ? GOLD : PALE, 0.85 * smoothstep(1, 0.62, q), { thick: long ? 0.044 : 0.027, fill: 0 }); };
      for (const q of song.beats) if (q.count) come(q.t, 0); for (const n of song.notes) if (D.got[n.n] === null) come(n.t, n.end);
      if (hold) this.rings.put(mid, r0 * 1.09, GOLD, 0.9, { thick: 0.036, round: clamp((t - hold.t) / (hold.end - hold.t), 0.02, 0.998), fill: 0 });
    }
    const o = 1 - me; if (this.owner[o] && this.t0[o] && this.mate) { const w = this.clock(o); if (w > 0 && w < song.long) { this.glow2 = damp(this.glow2 || 0, 0, 3, dt); this.figure(w, o, this.close[o], _her, _him, _q); this.rings.put(_q, r0, this.glow2 > 0.35 ? GOLD : PALE, 0.16 + 0.5 * this.glow2, { thick: 0.03, fill: 0.08 * this.glow2 }); this.figure(t, me, c, _her, _him, _q); } }
    // ---- the end of the tune, the drifting, and on
    if (t > song.long + 0.3 && !this.told) { this.told = true; G.stats.dance = Math.round(D.score * 100) / 100; G.ui.soft(words(D.score), 2200); G.ui.prompt(''); G.audio.chime(); }
    if (t > DRIFT) this.drift(t);
  }

  // The light: on the tiers that draw it through the water it stands between the lens and the two of them, and against the sun both were one milky
  // turquoise. So it steps back while they dance, most in the shots from below, and the water is a little clearer. Elsewhere it grows toward the end
  light(dt, t, last) {
    const G = this.game, D = TUNE.mate.dim, k = smoothstep(-COME, 0, t), under = this.shot in { 2: 1, 6: 1, 8: 1, 10: 1 }; if (G.atmos.noShafts) { G.godrayBoost = 0.4 * smoothstep(last.from - 3, last.to, t); return; }
    const [ray, fog] = under ? D.under : D.side; G.godrayBoost = ray * k; G.atmos.fogBoost = fog * k;
  }

  // Which key, and when: said once, and shown in the water
  keys(t, P, mid) {
    const G = this.game, D = this.dance, [A, B] = song.parts; let say = '';
    if (t < A.from + 3 * TUNE.mate.beat || (D.score === 0 && t < A.to)) say = 'Press Space when the rings meet'; else if (t > A.to && t < B.from + 4 * TUNE.mate.beat) say = 'Tap, tap, and hold'; if (G.time < this.askewT) say = this.askew; if (say !== this.said) { this.said = say; G.ui.prompt(say); }
    if (G.input.tap('Space')) this.press(t, P);
    if (D.held && !G.input.down('Space')) D.release(t); const h = D.held; D.step(t); if (h && !D.held && D.done === h) { D.done = null; this.flare(this.me, GOLD, 0.7); G.particles.bubbles.burst(mid, 14, 1.6, 1.4, 0.08); }
  }
  press(t, P) {
    const G = this.game, r = this.dance.press(t), A = G.audio;
    // (beside the beat: how, in kind words and for a moment. A key that just missed had no answer at all, and one learned nothing from it)
    const d = r ? (r.q === 'near' ? r.d : 0) : this.beside(t); if (d) { this.askew = `${r ? 'Nearly. A little' : 'A little too'} ${d < 0 ? 'early' : 'late'}`; this.askewT = G.time + 0.95; } else this.askewT = 0;
    if (!r) { if (d || t <= song.start) G.particles.bubbles.burst(P.mouth, 4, 0.8, 0.9, 0.05); if (t > song.start) this.close[this.me] = Math.max(0, this.close[this.me] - 0.02); else { if (A.ready) A.pluck(A.now, mtof(62), 0.03); } return; }
    const good = r.q === 'together', n = r.note; this.hits[n.n] = good; this.close[this.me] = Math.min(1, this.close[this.me] + (good ? 0.075 : 0.03)); this.say('hit', { n: n.n, q: good ? 1 : 0 });
    // (a press a little before the beat sounds on the beat)
    if (A.ready) { const at = A.now + clamp(n.t - t, 0, 0.17), v = good ? 0.15 : 0.08; A.pluck(at, mtof(n.f), v); A.pluck(at + 0.004, mtof(n.f + 12), v * 0.45); if (good) A.pluck(at + 0.012, mtof(n.f - 12), v * 0.5); if (n.end) A.tone(at, 'triangle', mtof(n.f - 12), mtof(n.f - 12) * 1.002, (n.end - n.t) * 1.15, 0.05, A.musicBus); }
    this.flare(this.me, good ? GOLD : PALE, good ? 1 : 0.45); if (this.theirs === n.n) this.together(n.n); if (good) this.trail(P, this.mine);
  }
  // how far beside the nearest ring that is still hers a key was: before it less than nought, after it more. (Nought: none is near enough to speak of)
  beside(t) { let b = 0, bd = 0.62; for (const n of song.notes) { if (this.dance.got[n.n] > 0) continue; const d = t - n.t; if (Math.abs(d) < bd) { bd = Math.abs(d); b = d; } } return b; }
  flare(slot, color, k) { if (slot === this.me) this.glow = Math.max(this.glow || 0, k); else this.glow2 = Math.max(this.glow2 || 0, k); if (k < 0.4) return; this.figure(this.clock(slot), slot, this.close[slot], _her, _him, _q); const r0 = 1.72 * this.S; this.rings.open(_q, r0, r0 * (1.2 + 0.25 * k), 0.55, color, 0.45 * k, { thick: 0.03 }); }
  together(n) { if (this.lastBoth === n) return; this.lastBoth = n; const G = this.game, A = G.audio, f = song.notes[n].f; if (A.ready) for (const q of [0, 4, 7]) A.pluck(A.now + 0.02 * q / 4, mtof(f + q), 0.07); const p = this.me; for (const s of [p, 1 - p]) if (this.owner[s] && this.t0[s]) { this.figure(this.clock(s), s, this.close[s], _her, _him, _q); this.rings.open(_q, 1.8 * this.S, 7.5 * this.S, 1.5, ROSE, 0.6, { thick: 0.025 }); } }
  // a line of light off the tips of their front flippers
  trail(P, m) { const G = this.game; for (const [p, yaw, s] of [[P.pos, P.yaw, P.size], [m.pos, m.yaw, m.size]]) for (const side of [-1, 1]) for (let i = 0; i < 5; i++) { const k = 0.55 + i * 0.09; G.particles.glow.spawn(p.x + Math.cos(yaw) * side * s * k - Math.sin(yaw) * s * 0.12 * i, p.y - 0.08 * s, p.z - Math.sin(yaw) * side * s * k - Math.cos(yaw) * s * 0.12 * i, -Math.sin(yaw) * 0.5, 0.12, -Math.cos(yaw) * 0.5, 1.2 + i * 0.15, 0.09 * (1.2 - i * 0.12), GLOW); } }

  // what lies under her tune: a soft drum on every beat and a chord a bar, written a little ahead of the clock
  beats(t) {
    const G = this.game, A = G.audio, B = song.beats; while (this.beatN < B.length && B[this.beatN].t < t + 0.22) { const q = B[this.beatN++]; if (!A.ready || q.t < t - 0.05) continue; const at = A.now + Math.max(0, q.t - t), first = q.i === 0; A.tone(at, 'sine', first ? 74 : 62, 41, 0.24, first ? 0.3 : 0.19); if (q.count) { A.pluck(at, mtof(q.i === 3 ? 74 : 62), 0.05); continue; } const [bass, a, b] = q.chord; if (first) { A.tone(at, 'sine', mtof(bass), mtof(bass), 2.6, 0.13, A.musicBus); A.pluck(at, mtof(a), 0.035); } else A.pluck(at, mtof(q.i % 2 ? b : a), 0.022); }
  }

  // ---- the film. On the first beat of a bar there may be a cut, never anywhere else
  lensOf(t, q) {
    const G = this.game, o = this.lens, S = this.S, [A, B, C] = song.parts; let n = 0; const bar = (p) => Math.min(p.bars - 1, Math.floor((p.at.findLastIndex((x) => x <= t + 1e-3)) / 4));
    if (t >= C.from) n = 7 + bar(C); else if (t >= B.from) n = 3 + bar(B); else if (t >= A.from) n = bar(A); if (t >= C.to + 0.9) n = 10;
    const cut = n !== this.shot; if (cut) { this.shot = n; this.shotT = t; if (n > 0) G.sys.food = false; } // (nothing drifts through the picture)
     const s = t - this.shotT, P = _a, L = _b.copy(q), sun = this.sun, az = Math.atan2(sun.x, sun.z); let fov = 34; // (every shot moves a little: a lens in the water never stands quite still)
    // round them: a nought is the side the light comes from, where they have their colors. And under them, with the sun behind them
    const round = (a, r, y) => P.set(q.x + Math.sin(az + a) * r * S, q.y + y * S, q.z + Math.cos(az + a) * r * S), under = (r, a = 0) => P.set(q.x - Math.sin(az + a) * r * S * 0.62, q.y - r * S * 0.79, q.z - Math.cos(az + a) * r * S * 0.62);
    switch (n) {
      case 0: round(0.3 - s * 0.03, 5.2, 0.35); fov = 56; break; // wide: they cross the picture
      case 1: round(-0.85 + s * 0.05, 4.1, 0.3); fov = 60; break; // nearer, ahead of them
      case 2: under(4.1 - s * 0.03, 0.25); fov = 62; break; // from below, against the light
      case 3: round(0.2 + s * 0.04, 2.6, 4.4); fov = 56; break; // from above, the deep under them
      case 4: round(-0.9 + s * 0.24, 4.4, -0.2); fov = 60; break; // half round them
      case 5: round(0.5, 6 - s * 0.06, 0.5); fov = 48; break; // long, everything still
      case 6: under(4.1, -0.3 + s * 0.05); fov = 62; break;
      case 7: round(1 - s * 0.12, 4.3, -0.7); L.y += 0.1 * S; fov = 60; break;
      case 8: under(4.3, 0.2); L.y += 0.25 * S; fov = 62; break; // up into the light with them
      case 9: round(-0.5 + s * 0.05, 4.5, -1); L.y += 0.12 * S; fov = 60; break;
      default: round(Math.PI - 0.9 + s * 0.012, 3.3 + Math.min(1.6, s * 0.1), -1.3 - Math.min(0.7, s * 0.04)); L.y += (0.3 + Math.min(0.4, s * 0.025)) * S; fov = 58; // the light behind them, and the lens draws back, and back
    }
    const g = groundHeight(P.x, P.z) + 1.5; if (P.y < g) P.y = g; if (P.y > -0.9) P.y = -0.9; o.pos.copy(P); o.look.copy(L); o.fov = fov; o.follow = 30;
    // (into the first one it swims, out of her own hands. After that a cut is a cut)
    if (t < 0) { o.follow = 2.2; o.lambda = 1.6; } else { o.lambda = 40; if (cut && n > 0 && G.rig.pos) { G.rig.blend = 1; G.rig.pos.copy(P); (G.rig.look ||= new THREE.Vector3()).copy(L); G.rig.fov = fov; } else if (s < 1.6 && n === 0) o.follow = lerp(2.2, 30, s / 1.6); }
    const lines = { 1: 'They cross whole oceans to meet here', 5: 'He may never touch land again', 8: 'She will nest where she hatched' }; if (cut && lines[n] && t >= 0) this.lineAt = [t + 0.9, lines[n]]; if (this.lineAt && t > this.lineAt[0] + 4) this.lineAt = null; if (this.lineAt && t > this.lineAt[0] && !this.said) { // (one line at a time)
      G.ui.soft(this.lineAt[1], 3400); this.lineAt = null; }
  }

  // ================================================================ and they drift
  drift(t) {
    const G = this.game, w = t - DRIFT, D = TUNE.mate.drift; if (!this.drifts) { this.drifts = true; G.ui.soft('They drift together, breath by breath', 4400); }
    // twice they come up for air a little, and she may take the breath with him
    const at = w > 5.4 && w < 8.2 ? 1 : w > 9.4 && w < 12.2 ? 2 : 0; if (at !== this.airs) { this.airs = at; if (this.took !== at || !at) G.ui.prompt(at ? 'Press Space to breathe together' : ''); }
    if (at && this.took !== at && G.input.tap('Space')) { this.took = at; G.ui.prompt(''); this.breathe(this.mine, this.me); this.say('breath', {}); }
    // (for two: whoever has danced first drifts on until the other one has too, or sets out for home alone, by a key. The other one is not fetched out
    // of her choosing or her dance by anything: she comes when she is done)
    if (w <= D || this.goneT || G.passage.on) return; const Q = this.mate, s = Q ? this.slotOf(Q) : -1, on = Q && (this.t0[s] ? this.clock(s) < DRIFT + D - 0.5 : true); if (!on) { this.end(); return; }
    if (this.waitAt === undefined) { this.waitAt = t; document.body.classList.remove('film'); } G.ui.setObjective(`${Q.name} is still ${this.t0[s] || this.owner[s] ? 'dancing' : 'choosing'}. The sea waits for you both`);
    if (t - this.waitAt > 12) { if (!this.askGo) { this.askGo = true; G.ui.prompt('Press E to go home now'); } if (G.input.tap('KeyE')) { this.say('went'); this.end(true); } }
  }
  // (nobody is fetched out of her choosing, not even by one who was here with her. And once she has him, asleep or not, this is hers to the end, from
  // where she goes home by herself: only in the last second of it is the word of one who has danced beside her as good as her own)
  stays(from) { return this.mine ? from !== 5 || (this.stage !== 'gone' && this.clock() < DRIFT + TUNE.mate.drift - 1) : this.wakes(); }
  breathe(m, slot) { const G = this.game, A = G.audio, p = slot === this.me ? G.player : this.mate; for (const q of [p, m]) if (q) G.particles.bubbles.burst(_c.copy(q.pos).add(_d.set(Math.sin(q.yaw), 0.1, Math.cos(q.yaw)).multiplyScalar(this.S * 0.6)), 14, 0.7, 2.4, 0.09, null, 0.8); if (A.ready) { A.noiseHit(A.now, 1.1, 'bandpass', 420, 260, 0.12, 0.6); A.pluck(A.now, mtof(62), 0.05); A.pluck(A.now + 0.12, mtof(69), 0.05); } if (slot === this.me) this.rings.open(this.mid.clone(), 1.6 * this.S, 3.4 * this.S, 2, PALE, 0.4, { thick: 0.03 }); }

  // (the rest is the way home: flow/passage.js, eggs)
  end(alone = false) { const G = this.game, P = G.player; this.goneT = G.time; this.stage = 'gone'; G.ui.prompt(''); G.audio.chime(); P.eggs = true; P.model.setGlow(0.45); G.goto(6, alone ? { alone: true } : {}); }

  packLife() { const r = Math.round, c = this.c; return [r(c.x * 10), r(c.z * 10), ...this.six.map((m) => m.owner), ...this.six.map((m) => r(m.s * 10)), r(this.t0[0] * 100), r(this.t0[1] * 100),
    // (who swims beside the one who leads, and on which side: for somebody who comes later. Where he is there each window works out from where she is)
    this.co[this.me] ? this.co[this.me].m.i : -1, this.co[this.me] ? this.co[this.me].side : 0, this.co[this.me] ? this.co[this.me].at : 0]; }
  applyLife(a) {
    if (!Array.isArray(a) || a.length < 16) return; if (this.stage === 'choose' || this.stage === 'chosen') { this.c.x += (a[0] / 10 - this.c.x) * 0.4; this.c.z += (a[1] / 10 - this.c.z) * 0.4; if (this.t < 2) { this.c.x = a[0] / 10; this.c.z = a[1] / 10; } } else { this.c.x = a[0] / 10; this.c.z = a[1] / 10; }
    // (somebody who has just come finds them where they are, and does not see them swim in once more)
    const late = !this.linked; this.linked = true;
    this.six.forEach((m, i) => { const o = a[2 + i], s = a[8 + i] / 10; if (late && s > 6) { m.s = s; m.place(this.c, this.R, s, m.pos); m.vel.set(0, 0, 0); } if (o >= 0 && m.owner < 0) this.give(m.id, o); if (Math.abs(s - m.s) > 1.5) m.s = s; else m.s += (s - m.s) * 0.3; }); for (const s of [0, 1]) if (a[14 + s] > 0 && !this.t0[s]) this.t0[s] = a[14 + s] / 100;
    if (a.length > 17) { const s = 1 - this.me, m = this.six[a[16]] || null, c = this.co[s]; if ((c ? c.m : null) !== m) this.company(s, m, a[17], a[18] || 0); }
  }

  // who does not know what to do (guide.js)
  next() {
    if (this.stage !== 'choose') return null; const met = this.six.filter((m) => m.met).length; if (this.near) return { key: 'him', prog: this.holdT > 0 ? 1 : 0, after: 14, say: 'Swim on with <b>W</b><br>if he is not the one' };
    return { key: 'six', at: this.to ? this.to.pos : undefined, prog: met, after: 25, say: 'Swim close to one of them with <b>W</b><br>A and D turn her' };
  }

  exit() {
    const G = this.game, P = G.player; delete G.input.rise; G.ui.calm = false; if (this.locked) { document.body.classList.remove('film'); G.ui.hush = this.quiet || false; } if (this.pair && G.rig.override === this.pair) G.rig.override = null; this.school.stage = null; if (G.rig.override === this.lens) G.rig.override = null; P.lockAnim = null; P.control = true; P.mod = 1; if (P.mode === 'locked') P.mode = 'swim'; G.godrayBoost = 0; G.atmos.fogBoost = 0;
    this.card.remove(); this.rings.rest(); for (const m of this.six) G.cast.home(m.model); this.school.clear(); G.school = null; G.crowd.clear(); G.parts.way.drop('suitor'); G.ui.prompt(''); G.ui.hold(null); if (this.mine && G.stats.dance === undefined) G.stats.dance = Math.round(this.dance.score * 100) / 100;
  }
}
const GLOW = new THREE.Color(1, 0.86, 0.55), _her = new THREE.Vector3(), _him = new THREE.Vector3(), _q = new THREE.Vector3();
