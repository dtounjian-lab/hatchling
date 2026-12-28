// From one part of her life to the next in one picture, with no dark between them. Game.goto asks here first (takes); what cannot be done
// this way (a game, the day at sea, a tab in the background) goes through the dark as before.
//
//   lead    the lens and the sea do something that belongs to the story. Nothing has changed yet
//   close   where the place itself jumps, something comes over the lens: sand, foam, light through the water (covers.js)
//   under   out of one chapter and into the next (Game.change), and a few frames until they run evenly again
//   open    the cover goes off, the lens is moving already
//   ease    the lens goes back behind her, with the keys in her hands again from its first moment
//
// The world, the other turtle, the fish and the music go on all the while: nothing stands still. For two, a word goes round with a moment a
// little ahead, and both begin at that very moment of the room's clock, under the same sky.
import * as THREE from 'three';
import { TUNE } from '../tuning.js';
import { U } from '../core/shared.js';
import { classifyLayers } from '../core/scenepass.js';
import { clamp, lerp, smoothstep, damp, dampAngle, wrapAngle } from '../core/util.js';
import { groundHeight, WORLD } from '../world/terrain.js';
import { surfaceHeight } from '../world/water.js';
import { LIGHT, MOMENT, skyAt } from '../world/ephemeris.js';
import { TODAY } from '../today/day.js';
import { actOf } from '../chapters/acts.js';
import { Covers, paintFor } from './covers.js';
import { course, courseAt, courseLength } from './sky-course.js';

const HOUR = 3600e3, MIN = 60e3;
const STILL = { forward: false, back: false, left: false, right: false, rise: false, dive: false, dash: false, sprint: false };
const _p = new THREE.Vector3(), _l = new THREE.Vector3(), _f = new THREE.Vector3(), _s = new THREE.Vector3(), _w = new THREE.Vector3();
const ease = (k) => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); };
// (slow, quick, slow, but never standing at either end: a sky that starts from nothing looks stuck. Through whole nights flatter still:
// a day may not go by in less than a second and a half)
const waving = (a) => (k) => { k = clamp(k, 0, 1); return k - (a / (2 * Math.PI)) * Math.sin(k * 2 * Math.PI); };
const drift = waving(0.7), days = waving(0.45);

export class Passage {
  constructor(game) {
    this.game = game; this.covers = new Covers(); paintFor((k) => this.paintMs(k));
    this.on = false; this.to = null; this.from = null; this.stage = 'off'; this.t = 0; this.s = 0;
    this.sky = null; this.k = 0; this.fov = 62; this.over = { pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 62, follow: 60, lambda: 0 };
    this.gates = {}; this.there = {}; this.mateNest = 0; this.easeT = 0; this.log = []; game.ui.between = () => this.on; // (what is said on the way stands low on the left, clear of her)
  }

  // the sand before the title is up, for whoever presses Begin at once. The foam and the light come minutes later: not while the sea is loading, and in
  // small pieces once she is playing
  paintMs(kind) {
    const G = this.game, play = G.state === 'play'; if (G.trying) return 0;
    if (kind === 'sand') return play ? 24 : G.state === 'title' ? 6 : 14; // (she waits for it, or nothing moves yet)
    if (kind === this.covers.wanted) return 6;
    return !G.seaLoaded || (play && !G.warmed) ? 0 : play ? 2 : 6;
  }

  // ---------------------------------------------------------------- the door
  takes(i, opts = {}) {
    const G = this.game, from = G.chapterIndex;
    if (opts.hard || document.hidden || G.state !== 'play' || i >= TODAY || from >= TODAY || (G.play && G.play.on)) return false;
    return !G.chapter || !!G.warmed; // (from the title also when everything has still to be built)
  }

  // is somebody else here to go with? (Also while her line stumbles: coop.js, kept)
  get mate() { const Q = this.game.coop && this.game.coop.kept && this.game.coop.partner; return Q && Q.out ? Q : null; }

  go(i, opts = {}) {
    const G = this.game, from = G.chapterIndex, Q = this.mate;
    // from chapter to chapter they go together. Inside a chapter each goes when she is there (4 to 5 and 6 to 7 are for both). And whoever has gone
    // through a gate without the other one goes on without her: she comes when she is there (Chapter.stays)
    const L = this.byHerself, lone = !!L && L.ch === G.chapter && !(Q && L.ready && L.ready(Q)), both = !!Q && !lone && !opts.follow && !opts.alone && i >= 3 && from !== undefined && i > from;
    let at = opts.at || null; const ms = opts.ms || G.skyClock.ms;
    if (both && !at) {
      at = G.net.now() + TUNE.pass.word * 1000; const p = G.player.pos;
      G.net.event('pass', { i, from, at: Math.round(at), ms: Math.round(ms), p: [p.x, p.y, p.z].map((v) => Math.round(v * 10) / 10), y: Math.round(wrapAngle(G.player.yaw) * 100) / 100 });
      opts = { ...opts, place: p.clone(), yaw: G.player.yaw };
    }
    return this.begin(i, from, { ...opts, at, ms });
  }

  begin(i, from, o) {
    const G = this.game;
    this.settleLast();
    G.travelTo = i; G.travelOpts = o;
    { const S = G.skyClock, q = S.target; this.was = { ms: S.ms, to: q ? q.ms : 0, rate: q ? q.rate : 0, at: G.time }; } // (how the sky was going on: net/world.js, skyOut)
    this.on = true; this.to = i; this.from = from; this.opts = o; this.at = o.at; this.ms = o.ms;
    this.t = o.at ? (G.net.now() - o.at) / 1000 : 0; this.s = 0; this.stage = 'wait';
    this.paired = !!o.at || !!o.follow;
    this.script = this.choose(from, i, o);
    this.lens = 0; this.base = null; this.busy = null; this.hands = true; this.closing = false; this.round = false; this.hand = 0;
    return new Promise((r) => { this.over_ = r; });
  }

  // A word from the other window (coop.js): she has set out for the next part of their life
  onEvent(d) {
    const G = this.game, ch = G.chapterIndex, N = G.net;
    if (!d || typeof d.i !== 'number' || !(d.i > 0 && d.i < TODAY) || G.state !== 'play' || ch === undefined || ch >= TODAY) return;
    if (this.on && this.to === d.i) { if (this.at && d.at < this.at && this.stage !== 'open') { this.at = d.at; this.ms = d.ms; Object.assign(this.opts, this.whereOf(d)); } return; } // (both set out in the same moment: the earlier word counts, and her place and heading with it)
    if (d.i <= ch || G.travelTo !== null) return;
    if (G.chapter.stays(d.from)) return; // (what she is doing is hers alone: she comes when she is done with it)
    const away = G.paused || (G.photo && G.photo.on) || (G.album && G.album.isOpen), late = (N.now() - d.at) / 1000 > TUNE.pass.late;
    if (ch !== d.from || away || late || (G.caught.on && !G.caught.me.along())) { G.coop.follow(d.i, d.from); return; }
    this.go(d.i, { at: d.at, ms: d.ms, ...this.whereOf(d), second: true });
  }

  // on the way: to the one who is taken along, who has set out and that they go together
  word(done, alone = '') { const Q = this.opts.second && this.mate, w = Q ? `${Q.name} ${done}. You go on together` : alone; if (w) this.game.ui.soft(w, 4200); }

  whereOf(d) { return { place: Array.isArray(d.p) && d.p.length === 3 && d.p.every(Number.isFinite) ? new THREE.Vector3(...d.p) : null, yaw: Math.abs(d.y) < 7 ? d.y : undefined }; }

  // ---------------------------------------------------------------- places where both must go on together
  // Asked every frame by whoever has got there. True: go. name: which place; ready: is the other one there too (she says so herself, or it can
  // be seen); where: what to say of her. own: no clock opens it, only her own key. Nobody waits here for one who is still in an earlier chapter
  // (and never a wall without a word: go says what her key will do, and whoever stands there asks holds() for the goal line and the needle)
  gate(name, ready, where, own = false, go = 'go on alone') {
    const G = this.game, Q = this.mate, P = TUNE.pass;
    let g = this.gates[name];
    if (!Q || (ready && ready(Q)) || this.mateCh > G.chapterIndex || this.mateBehind || (!own && this.there[name] === G.chapterIndex)) { this.unGate(name); this.byHerself = null; return true; }
    if (!g || g.ch !== G.chapter) { g = this.gates[name] = { ch: G.chapter, from: G.time }; G.ui.toast(`${Q.name} is ${where}. The sea waits for you both`, 'good'); G.net.event('gate', { n: name, c: G.chapterIndex }); }
    if (G.time - (g.at ?? G.time) > 3) { g.from = G.time; if (g.asked) this.unGate(name); } // (she has been away from it: asked anew, and not carried through because the clock ran on)
    const t = G.time - g.from; g.at = G.time; if (Q.vel && Q.vel.length() > 0.15) g.busy = G.time; // (it does not open by itself as long as the other one is on her way: one swam off into the day while her friend came down the moonlit beach)
    if (t > P.gate) { if (!g.asked) { g.asked = true; G.ui.prompt(`Press E to ${go}`); } if (G.input.tap('KeyE') || (!own && t > P.goes && G.time - (g.busy ?? g.from) > P.still)) { this.unGate(name); g.gone = true; G.ui.toast(`${Q.name} comes after you`, 'good'); } }
    this.byHerself = g.gone ? { ch: G.chapter, ready } : null; return !!g.gone;
  }
  // The end of the surf: there the first part of their life is over, and the open sea is for both. (The one who swam out alone waits at the last
  // wave, so surf.js needs to know nothing of it: its own end begins at 84)
  surfGate() {
    const G = this.game, C = G.chapter, P = G.player; if (G.chapterIndex !== 2 || !C || C.revealing || !P.bounds) return;
    if (P.pos.z > -76) { if (this.gates.out && this.gates.out.ch === C) this.unGate('out'); if (P.bounds.minZ === -83) P.bounds.minZ = -120; return; }
    const ch = this.mateCh; P.bounds.minZ = this.gate('out', (Q) => ch === 2 && Q.pos.z < -52, ch === 0 ? 'still in the nest' : ch === 1 ? 'still on the sand' : 'still in the waves', false, 'swim out alone') ? -120 : -83;
  }
  // the other one, for as long as a gate is shut for her sake
  holds(name) { const g = this.gates[name]; return g && g.ch === this.game.chapter && !g.gone && this.game.time - g.at < 0.5 ? this.mate : null; }
  unGate(name) { const g = this.gates[name]; if (g && g.asked) { g.asked = false; this.game.ui.prompt(''); } }
  onGate(d) { if (!d || typeof d.n !== 'string' || d.n.length > 20 || typeof d.c !== 'number') return; if (d.n === 'at') { if (this.mateAt !== d.c) this.mateT = performance.now(); this.mateAt = d.c; this.mateNest = d.w || 0; this.game.coop.partnerDone = d.w === 3; } else this.there[d.n] = d.c; }
  // which part of their life the other one is in, and how far she is with her nest (net/world.js, nest). She says so herself: the world only comes from the
  // one who leads it, and then only sometimes. Also to one who is still at her title screen, or "Join" leads her to wherever the room was last
  sayWhere(now) {
    const G = this.game, c = G.chapterIndex, w = G.world.nest; if (!this.mate) { this.mateAt = undefined; this.mateNest = 0; }
    if (!G.coop.here || c === undefined) { this.said = null; return; }
    if (!now && this.said === c && this.saidW === w && G.time - this.saidT < 5 && G.time >= this.saidT) return;
    this.said = c; this.saidW = w; this.saidT = G.time; G.net.event('gate', { n: 'at', c, w });
  }
  get mateCh() { return this.mateAt ?? this.game.world.peerCh; }
  // is she still in an earlier chapter than this one (one of the four that are shown)? As long as nobody knows, she is not
  get mateBehind() { const c = this.mateCh; return c >= 0 && c < TODAY && actOf(c) < actOf(this.game.chapterIndex); }
  // (and long enough that her turtle here is there as well: it is drawn a moment late)
  mateIs(ch) { return this.mateCh === ch && performance.now() - (this.mateT || 0) > 700; }

  // ---------------------------------------------------------------- every frame, before the world is drawn: the sky
  // (set by hand along its course, never by a faster clock: that one is held to a walk, see MAX_RATE)
  skyStep(dt) {
    const G = this.game, K = this.sky, g = G.atmos.grade;
    if (!K) { if (this.quickT > 0 && (this.quickT -= dt) <= 0) g.quick = 0; return; }
    K.t += dt; if (K.clock) { const w = (G.net.now() - K.clock) / 1000; if (Math.abs(w - K.t) > 0.5) K.t = w; else K.t += (w - K.t) * Math.min(1, dt * 5); }
    if (K.t < 0) return;
    const k = clamp(K.t / K.dur, 0, 1), S = G.skyClock;
    if (!S.hold) {
      const was = S.ms, ms = courseAt(K.segs, K.how(k) * K.long);
      // (at a midnight the date is another one: the moon and the stars go over to their new places instead of standing there in the next frame)
      const seg = this.segOf(K, K.how(k) * K.long); if (seg !== K.seg) { if (K.seg !== undefined) { G.skyfx.leap(K.segs[seg - 1][1], K.segs[seg][0], Math.min(1.2, K.dur * (1 - k))); if (K.night) K.night(seg, was); } K.seg = seg; }
      S.ms = ms; S.target = null; S.on = true; S.refresh(); this.turnMoon(S); G.day = S.day; U.uDay.value = S.day;
    }
    // the mirrors and the light all round are made anew again and again, and the meter keeps up. Otherwise the picture is still lit and set for an
    // hour ago: torn skies, and sand like milk in the dusk
    const P = TUNE.pass; g.quick = P.quick; this.quickT = 0.6;
    if ((K.n = (K.n || 0) + 1) % P.cube === 1) G.skyfx.cutCube();
    G.skyCube.envT = 0; // (the light all round is measured again with every new sky, or the sand is still gray from the last one)
    if (K.each) K.each(k, S.ms, dt);
    if (k >= 1) { this.sky = null; G.skyfx.cutCube(); if (K.name) this.leaveSky(K.name); if (K.done) K.done(); }
  }
  segOf(K, gone) { let i = 0; for (; i < K.segs.length - 1; i++) { const L = K.segs[i][1] - K.segs[i][0]; if (gone <= L) break; gone -= L; } return i; }
  turnMoon(S) { const q = this.game.skyfx.leapTurn; if (q) { S.now.moon.applyQuaternion(q); S.now.moonEl = Math.asin(clamp(S.now.moon.y, -1, 1)) * 57.29578; } }
  // the light of the next chapter goes on from here at its own pace
  leaveSky(name) { const G = this.game, [ms, rate] = LIGHT[name], S = G.skyClock; if (S.hold || G.world.follows) return; S.runTo(Math.max(ms, S.ms) + 3 * HOUR, rate); }
  // Run the sky from where it is to the light of `name` (or to the moment `goal`), through so many nights
  runSky(name, dur, { nights = 0, from = null, goal = null, segs = null, clock = null, delay = 0, how = null, each = null, night = null, done = null, always = false } = {}) {
    const G = this.game, now = from ?? G.skyClock.ms; segs ||= course(now, goal ?? this.hour(name), nights, always);
    if (!segs.length) { if (name) this.leaveSky(name); if (done) done(); return null; }
    this.sky = { name, segs, long: courseLength(segs), dur, t: -delay, clock: clock ? clock + delay * 1000 : null, how: how || (segs.length > 1 ? days : drift), each, night, done };
    return this.sky;
  }
  // The hour at which the next part of her life begins. If the other one is there already it is the hour it is with her: one sky for both
  hour(name) { return (this.at ? null : this.game.world.peerSky(this.to)) ?? LIGHT[name][0]; }
  // the hour it will be, t seconds after such a sky has set out
  hourOf(segs, dur, t, how) { const L = courseLength(segs); how ||= segs.length > 1 ? days : drift; return segs.length ? courseAt(segs, how(t / dur) * L) : this.ms; }
  // (a chapter's own setLight, while the sky is on its way there by hand)
  get holdsSky() { return this.on && !!(this.script && this.script.sky); }

  // ---------------------------------------------------------------- every frame, just before the lens is set
  update(dt) {
    this.covers.step(); this.sayWhere(); this.nestMates(dt); if (!this.on) { this.surfGate(); if (this.missed) this.rejoin(dt); }
    if (this.on) this.step(dt); else if (this.easeT > 0) this.easeLens(dt);
    this.ready();
  }

  step(dt) {
    const G = this.game, P = G.player, R = this.script;
    this.t += dt;
    if (this.at) { const off = (G.net.now() - this.at) / 1000 - this.t; this.t += Math.abs(off) > 1 ? off : off * Math.min(1, dt * 5); }
    if (this.t < 0) return;
    if (this.stage === 'wait') {
      this.stage = 'lead'; this.t0 = performance.now(); this.yaw = P.yaw; this.began = G.net.now ? G.net.now() : 0;
      if (R.hush !== false) { document.body.classList.add('passing'); G.ui.holdNotes(true); }
      const r = G.rig; if ((r.override && r.override !== this.over && r.blend > 0.05) || this.from === undefined) this.base = { pos: r.pos.clone().sub(P.pos), look: r.look.clone().sub(P.pos), fov: r.fov };
      if (R.start) R.start();
    }
    P.invuln = Math.max(P.invuln, 0.5); P.breath = Math.max(P.breath, 0.35); // (nothing can happen to her on the way, nor does her air run out)
    if (this.stage === 'lead') {
      if (R.lead) R.lead(this.t, dt);
      const C = this.covers;
      // (just after the title the frames can be long, for the sea is still loading: by the clock of the frames the sand came two seconds late)
      if (R.real) this.t = Math.max(this.t, (performance.now() - this.t0) / 1000);
      // (not painted yet, just after the title: the lens goes on as it was until it is)
      if (R.cover && !this.closing && this.t >= R.at - R.close && C.close(R.cover, R.close, R.peak)) { this.closing = true; if (R.closes) R.closes(); }
      const over = !R.cover || C.shut; // (the light through the water too: it is not all of the picture, but it is as much as it will be)
      if (this.t >= R.at && over) { this.stage = 'under'; this.s = 0; this.underT = 0; this.swap(); if (!R.cover) this.lift(); }
    } else if (this.stage === 'under') {
      this.underT += dt; if (R.cover !== 'glare') { G.atmos.grade.cut = 2; G.skyCube.envT = 0; }
      // (the cube takes the sun of the frame before: filled only once, in the first frame of the new hour, it was still the old night, and the sea
      // stayed black for most of a second after the foam had gone)
      if (this.cuts > 0) { this.cuts--; G.skyfx.cutCube(); G.skyCube.envT = 0; }
      if (R.under) R.under(dt);
      const T = TUNE.pass, enough = R.cover === 'glare' ? this.underT >= (R.hold ?? 0.12) : this.underT >= T.least && (G.calm >= T.calm || this.underT >= T.most);
      if (!this.busy && enough) this.lift();
    }
    if (this.stage === 'open') {
      this.s += dt;
      if (R.after) R.after(this.s, dt);
      if (this.s >= R.back) this.end();
    }
    if (this.on) this.setLens();
  }

  // the change itself, in one go, with nothing of it to be seen
  swap() {
    const G = this.game, Q = G.quality, R = this.script; let i = G.travelTo ?? this.to;
    const job = async () => {
      if (R.before) await R.before();
      if (G.state !== 'play') return;
      i = G.travelTo ?? i; this.to = i; const o = G.travelOpts || {};
      const want = G.chapter ? Q.judge() : null;
      if (want && want.step !== undefined) G.applyScale(); else if (want) await G.rebuild(want.tier);
      const t0 = performance.now();
      this.lens = 0; this.base = null; if (this.from === undefined) G.rig.override = null;
      if (o.put) o.put();
      G.change(i, o); if (G.seashells) G.seashells.forget();
      this.hands = G.player.control;
      if (R.hands !== 'chapter') G.player.control = false;
      classifyLayers(G.scene, G.water.mesh); G.sunShadow.classify(G.scene);
      if (R.cover && R.cover !== 'glare') { G.skyfx.cutCube(); G.atmos.grade.cut = 2; G.skyfx.release(); this.covers.turn(this.tone(R.cover, R.then ?? null, i === 0), 0.5); }
      if (R.swapped) R.swapped();
      if (R.settle) { try { await G.settle(R.settle); } catch (e) { console.error('settling chapter', i, e); } }
      G.remember(); Q.begin(); G.calm = 0; this.there = {}; this.cuts = R.cover === 'glare' && !R.cut ? 0 : 3;
      this.log.push({ from: this.from, to: i, t: +this.t.toFixed(2), ms: Math.round((performance.now() - t0) * 10) / 10 }); if (this.log.length > 20) this.log.shift();
    };
    // (what can be done at once is done at once: only the first time out is there anything to wait for)
    const mine = job().catch((e) => console.error('passage', this.from, i, e)).finally(() => { if (this.busy === mine) this.busy = null; });
    this.busy = R.before || R.settle || (G.chapter && this.wantsTier()) ? mine : null;
  }
  wantsTier() { const Q = this.game.quality; return Q.mode === 'auto' && Q.poor(12) && Q.frames / Q.time < 30; }

  lift() {
    const R = this.script; this.stage = 'open'; this.s = 0;
    if (R.cover) this.covers.open(R.open ?? TUNE.pass.open);
    this.game.skyfx.release();
    if (R.opens) R.opens();
  }

  end() {
    const G = this.game, i = this.to, R = this.script, again = G.travelTo;
    this.on = false; this.stage = 'off'; this.closing = false;
    document.body.classList.remove('passing'); G.ui.holdNotes(false);
    if (R.hands !== 'chapter') { G.player.auto = { ...STILL }; G.player.control = this.hands; }
    this.easeT = this.k > 0.001 ? (R.ease ?? TUNE.pass.ease) : 0; this.easeLong = this.easeT; this.k0 = this.k;
    // (what the way still has to put right is put right now, whoever has the lens next: behind the pause panel there is no easing back, and the school
    // went on crossing for good)
    if (R.after) R.after(this.easeT ? this.s : 99, 0); if (!this.easeT) this.letLens();
    const o = G.travelOpts; G.travelTo = null; G.quality.begin();
    const done = this.over_; this.over_ = null; if (done) done();
    if (again !== null && again !== i) G.goto(again, o); // (somebody asked for another place in the middle of it)
  }

  // One of the two is not looking (paused, in the book, taking a picture): it is done at once, behind whatever she has open
  hurry() {
    if (!this.on || !this.paired || this.busy) return;
    const G = this.game; this.missed = this.mate ? 3 : 0; if (this.stage === 'wait') { this.stage = 'lead'; this.yaw = G.player.yaw; }
    if (this.stage === 'lead') { this.stage = 'under'; this.swap(); if (this.busy) return; }
    if (this.sky) { const K = this.sky; K.clock = null; K.t = K.dur; this.skyStep(1e-3); } else if (this.script.sky) { const n = this.script.sky; if (!G.world.follows) G.skyClock.set(this.hour(n)); this.leaveSky(n); }
    G.skyfx.leaping = null; this.covers.drop(); G.skyfx.release(); this.k = 0; this.lens = 0; this.end(); G.rig.override = null; G.rig.snap(G.player); G.skyfx.cutCube(); G.atmos.grade.cut = 2;
  }
  // She was taken along behind the pause panel or in the middle of a picture. Back at the wheel she is beside the other one, who has swum on meanwhile
  rejoin(dt) {
    const G = this.game, P = G.player, Q = this.mate, ch = G.chapterIndex; if (G.paused || (G.photo && G.photo.on) || G.frozen) return;
    this.missed -= dt; if (this.missed > 0 && Q && (!P.control || !this.mateIs(ch))) return; // (her window has not said yet that it is there too)
    this.missed = 0; if (!Q || !Q.visible || ch < 2 || ch >= TODAY || G.caught.on || !P.control || !this.mateIs(ch) || Q.pos.distanceTo(P.pos) < 12) return;
    _p.copy(Q.pos); _p.x += (G.net.slot ? 1 : -1) * Math.max(0.5, P.size * 1.1); P.placeAt(_p, Q.yaw, Q.mode === 'land' ? 'land' : 'swim'); P.vel.set(0, 0, 0); G.rig.snap(P); G.skyfx.cutCube(); G.atmos.grade.cut = 2;
  }
  // back to the title, or the end of everything in the middle of one
  stop() {
    const G = this.game;
    if (this.on || this.easeT > 0) { this.on = false; this.stage = 'off'; this.closing = false; this.easeT = 0; this.sky = null; G.atmos.grade.quick = 0; G.travelTo = null; G.skyfx.release(); this.letLens(); const d = this.over_; this.over_ = null; if (d) d(); }
    this.covers.drop(); document.body.classList.remove('passing'); G.ui.holdNotes(false);
  }
  settleLast() { if (this.easeT > 0) { this.easeT = 0; this.letLens(); } this.closing = false; }

  // ---------------------------------------------------------------- the lens
  // The passage's own picture: where from, at what, how wide, and how much of the lens is its (0..1). With a held lens before it (the end of the
  // surf, the dance) it starts from that one instead of from behind her
  aim(pos, look, fov, k) { this.lens = 1; this.over.pos.copy(pos); this.over.look.copy(look); this.fov = fov; this.k = clamp(k, 0, 1); }
  setLens() {
    const G = this.game, r = G.rig, o = this.over, P = G.player; if (this.round) { this.round = false; if (this.lens) { this.hold(o.pos, o.look, this.fov, 1); return; } }
    if (!this.lens) { if (this.k > 0) { this.k = 0; if (r.override === o) r.override = null; } return; }
    let k = this.k, fov = this.fov;
    if (this.base) { const e = this.k, b = this.base; o.pos.lerpVectors(_w.copy(b.pos).add(P.pos), o.pos, e); o.look.lerpVectors(_w.copy(b.look).add(P.pos), o.look, e); fov = lerp(b.fov, fov, e); k = 1; }
    this.hold(o.pos, o.look, fov, k);
  }
  hold(pos, look, fov, k) {
    const r = this.game.rig, o = this.over; o.fov = fov; r.override = o; r.blend = k; r.punch = 0;
    if (k > 0.999) { r.pos.copy(pos); r.look.copy(look); r.fov = damp(r.fov, fov, 6, 1 / 60); }
  }
  // once it is her lens again: from the last picture back to its own place behind her, moving along with her
  easeLens(dt) {
    const G = this.game, R = this.script; this.easeT = Math.max(0, this.easeT - dt); this.t += dt; this.s += dt;
    if (G.state !== 'play' || (G.rig.override && G.rig.override !== this.over)) { this.easeT = 0; this.lens = 0; this.k = 0; return; } // (somebody else has it now)
    this.base = null; if (R.after) R.after(this.s, dt);
    const k = this.round ? 1 : this.k0 * (1 - ease(1 - this.easeT / this.easeLong)); this.round = false;
    if (this.easeT <= 0) { this.letLens(); return; }
    this.hold(this.over.pos, this.over.look, this.fov, k);
  }
  letLens() { const r = this.game.rig; if (r.override === this.over || r.override === this.game.caught.me.cam) { r.override = null; r.blend = 0; } this.k = 0; this.lens = 0; this.base = null; }

  // At her side and under her, looking up: her belly, the skin of the sea and the light, and no place, no date and no reef anywhere in it.
  // k: how far the lens has come from where it was, or from behind her, round to there. It goes round her in a curve, turning evenly all the way.
  // (It used to go straight down behind her. From there her tail is on top in the picture and her head at the bottom, so every new part of her
  // life began with a turtle upside down)
  lookUp(k, far = 1) {
    const G = this.game, P = G.player, R = G.rig, T = TUNE.pass.shot, z = P.size * far, Q = this.mate, two = Q && Q.visible && Q.pos.distanceTo(P.pos) < P.size * 7 ? T.two : 1;
    this.yaw = dampAngle(this.yaw ?? P.yaw, P.yaw, 5, 1 / 60); this.round = true;
    if (!this.on) k = Math.min(k, 1 - ease(1 - this.easeT / Math.max(1e-3, this.easeLong)));
    else if (k < 1 && !this.base) this.base = { pos: R.pos.clone().sub(P.pos), look: R.look.clone().sub(P.pos), fov: R.fov };
    const b = this.base; if (b) { _p.copy(b.pos); _l.copy(b.look); } else { _p.copy(R.free0).sub(P.pos); _l.copy(R.freeLook).sub(P.pos); }
    _l.sub(_p); const r = Math.hypot(_p.x, _p.z), back = this.yaw + Math.PI, a = r > P.size * 0.6 ? wrapAngle(Math.atan2(_p.x, _p.z) - back) : 0;
    // (where she stands in the picture, from the middle of it: that is what goes over evenly. She is in it all the way, however far off the lens was)
    const turn = wrapAngle(Math.atan2(_l.x, _l.z) - this.yaw - a), tilt = Math.atan2(_l.y, Math.hypot(_l.x, _l.z)) - Math.atan2(-_p.y, r);
    // (away from the other one, so that both of them are in it)
    if ((this.on && k < 0.02) || !this.hand) this.hand = two > 1 ? (Math.sin(this.yaw - Math.PI / 2) * (Q.pos.x - P.pos.x) + Math.cos(this.yaw - Math.PI / 2) * (Q.pos.z - P.pos.z) > 0 ? -1 : 1) : a < 0 ? -1 : 1;
    const to = T.turn * this.hand, az = back + lerp(a, to, k), d = lerp(r, T.side * z * two, k), y = lerp(_p.y, -T.down * z * two, k);
    const h = az - Math.PI + lerp(turn, 0, k), e = Math.atan2(-y, d) + lerp(tilt, T.tilt - Math.atan2(T.down, T.side), k);
    _p.set(P.pos.x + Math.sin(az) * d, P.pos.y + y, P.pos.z + Math.cos(az) * d);
    _l.set(Math.sin(h) * Math.cos(e), Math.sin(e), Math.cos(h) * Math.cos(e)).multiplyScalar(P.size * 5).add(_p);
    this.aim(_p, _l, lerp(b ? b.fov : R.baseFov, T.fov, k), 1);
  }
  // she rows on by herself, a little upward
  // (and stays in the water: seen from right under her, a leap was a dark thing up in the air)
  rowOn(up = 0.12) { const P = this.game.player, high = P.pos.y > -P.size * 1.5; P.control = false; P.auto = { ...STILL, forward: true }; P.aimPitch = damp(P.aimPitch, high ? -0.06 : up, high ? 8 : 2, 1 / 60); if (high && P.vel.y > 0) P.vel.y *= 0.8; }

  // The two of them turn the same way while they row on. (Each by her own nose, two who had looked different ways were 120 units apart when the years
  // were over)
  sameWay(dt) { const P = this.game.player, y = this.opts.yaw; if (this.mate && y !== undefined) P.aimYaw += clamp(wrapAngle(y - P.aimYaw), -1, 1) * Math.min(1, dt * 2.2); }
  // both of them at the same spot, side by side (whoever set out gives the place and the heading). reach: only if she is about there anyway
  sideBySide(reach = 1e9) {
    const G = this.game, P = G.player, at = this.opts.place; if (!at || !this.mate || Math.hypot(at.x - P.pos.x, at.z - P.pos.z) > reach) return;
    const y = this.opts.yaw ?? P.yaw, side = (G.net.slot ? 1 : -1) * Math.max(0.35, P.size * 0.95);
    P.pos.set(at.x - Math.cos(y) * side, reach < 1e9 ? P.pos.y : at.y, at.z + Math.sin(y) * side); P.prevPos.copy(P.pos); P.yaw = P.aimYaw = this.yaw = y;
  }

  // ---------------------------------------------------------------- the light of the hour on a cover
  // (of the hour it will be seen at: over a night sky a cover in the colors of the day was a flash)
  tone(kind, ms = null, inNest = false) {
    const el = (ms ? skyAt(ms) : this.game.skyClock.now).sunEl, d = smoothstep(-7, 6, el), low = smoothstep(-7, 0, el) * (1 - smoothstep(3, 16, el)), m = (a, b, k) => a.map((v, i) => lerp(v, b[i], k));
    let c = kind === 'sand' ? (inNest ? [0.62, 0.45, 0.3] : m([0.3, 0.34, 0.42], [1, 0.95, 0.87], d)) : kind === 'foam' ? m([0.31, 0.38, 0.5], [0.97, 0.99, 1], d) : m([0.1, 0.2, 0.36], [1, 1, 1], d);
    if (!inNest) c = m(c, kind === 'sand' ? [0.86, 0.62, 0.48] : kind === 'foam' ? [1, 0.86, 0.8] : [0.9, 0.74, 0.68], low * (kind === 'foam' ? 0.5 : 0.6)); // (white water at sunset is still the lightest thing there is)
    return c;
  }
  tint(kind, ms, inNest) { this.covers.tint(kind, this.tone(kind, ms, inNest)); }
  // (a few seconds before it can be wanted, so nothing is painted in the moment itself)
  arm(kind, inNest) { if (this.covers.on) return; const t = this.game.time; if (this.armed === kind && t - this.armT < 5 && t >= this.armT) return; this.armed = kind; this.armT = t; this.tint(kind, null, inNest); }

  // ---------------------------------------------------------------- the ways
  choose(from, to, o) {
    const W = this.ways();
    if (from === undefined) return to === 0 ? W.egg() : W.arrive(to);
    if (!o.follow) {
      if (from === 0 && to === 1) return W.nest();
      if (from === 1 && to === 2) return W.wash();
      if (from === 2 && to === 3) return W.reef();
      if (from === 3 && to === 4) return W.years();
      if (from === 4 && to === 5) return W.suitors();
      if (from === 5 && to === 6) return W.eggs();
      if (from === 6 && to === 7) return W.beach();
    }
    return W.any(from, to);
  }

  // the first time out: everything is built while she is in the sand already
  async build() {
    const G = this.game;
    if (G.warmed) return;
    const L = G.ui.el.loading; L.classList.add('nest'); G.frozen = true;
    try { await G.gather(); } finally { G.frozen = false; setTimeout(() => L.classList.remove('nest'), 950); }
  }

  ways() {
    const G = this.game, T = TUNE.pass, P = G.player;
    return {
      // ---- the title: down to the little one on the nest, and on into the sand under her
      egg: () => {
        const n = WORLD.nest, y = groundHeight(n.x, n.z), at = new THREE.Vector3(n.x - 0.02, y + 0.13, n.z + 0.62), to = new THREE.Vector3(n.x, y - 0.12, n.z), H = G.nestInterior;
        let glow = 0.3;
        return { cover: 'sand', at: 0.9, close: T.close, open: 1.1, back: 2.6, hands: 'chapter', settle: 900, real: true,
          start: () => this.tint('sand'),
          lead: (t) => this.aim(at, to, 40, ease(t / 0.95)),
          before: () => { this.covers.turn(this.tone('sand', null, true), 0.6); return this.build(); },
          swapped: () => { glow = H.eggU.uGlow.value; H.eggU.uGlow.value = glow * 0.25; },
          opens: () => { if (G.audio.thud) G.audio.thud(0.25); },
          // (her own heart, the first light there is)
          after: (s) => { if (G.chapterIndex !== 0) return; const E = H.eggU; E.uGlow.value = glow * (0.25 + 0.75 * ease(s / 2.6)); if (s < 1) E.uPulse.value = Math.max(E.uPulse.value, 0.55 * Math.max(0, Math.sin(s * Math.PI * 1.6)) ** 2); } };
      },
      // ---- the title, into a life that is under way
      arrive: (to) => ({ cover: to === 1 || to === 7 ? 'sand' : 'foam', at: 0.6, close: T.close, open: 1.1, back: 0.4, hands: to === 5 ? 'chapter' : 'mine', settle: 1800,
        start: () => this.tint(to === 1 || to === 7 ? 'sand' : 'foam'), before: () => this.build() }),
      // ---- out of the nest: her last heave, looking up the shaft; the roof comes down over the lens, and the same sky stands there over the sand
      nest: () => {
        const n = WORLD.nest, up = new THREE.Vector3(), at = new THREE.Vector3(), y = () => groundHeight(n.x, n.z);
        const sky = () => { at.set(n.x - 0.05, y() + 0.27, n.z + 0.02); up.copy(at).add(_w.set(0, Math.sin(1.05), -Math.cos(1.05)).multiplyScalar(3)); this.aim(at, up, 66, 1); };
        return { cover: 'sand', at: 0.34, close: 0.3, open: T.open, back: 0.5, ease: 1.35,
          start: () => { this.tint('sand', null, true); this.lone(); },
          swapped: () => { G.lookFree = false; for (let i = 0; i < 26; i++) G.particles.sand.spawn(n.x + (Math.random() - 0.5) * 0.5, y() + 0.05, n.z + (Math.random() - 0.5) * 0.5, (Math.random() - 0.5) * 0.6, 0.5 + Math.random() * 0.9, (Math.random() - 0.5) * 0.6, 0.9, 0.02 + Math.random() * 0.03); sky(); },
          under: sky, after: sky };
      },
      // ---- the water line. (The beach and the first swim are one: whoever swims out goes on in play. This is for the one who is sent there at once)
      wash: () => ({ cover: 'foam', at: 0.4, close: 0.38, open: 0.7, back: 0.25, hush: false, start: () => this.tint('foam'),
        swapped: () => G.rig.snap(P) }), // (the lens is there already when the foam opens: it used to come flying in from the beach behind it)
      // ---- the sea opens: under her, looking up, while the morning comes
      reef: () => {
        const now = this.ms, segs = course(now, this.hour('growing'), 0), night = segs.length > 1, run = night ? 5 : 3, at = night ? 2.9 : 2.5, two = !!this.mate;
        return { cover: two ? 'glare' : null, peak: 0.5, hold: 0.05, close: 0.3, open: 0.6, at, back: 0.8 + run + 0.3 - at, ease: 2, sky: 'growing',
          start: () => { if (two) this.tint('glare', this.hourOf(segs, run, at - 0.8)); G.skyfx.hold(); this.word('is through the waves', 'The sea opens before her'); this.runSky('growing', run, { from: now, clock: this.at, delay: 0.8 }); },
          lead: (t, dt) => { this.rowOn(0.16); this.sameWay(dt); this.lookUp(ease(t / T.rise)); },
          swapped: () => { this.sideBySide(); P.vel.set(Math.sin(P.yaw), 0.1, Math.cos(P.yaw)).multiplyScalar(P.maxSpeed * 0.5); this.lookUp(1); },
          after: () => { if (this.on) this.rowOn(0.1); this.lookUp(1); } };
      },
      // ---- the years: two nights go over her, and when the third day is here she is grown, and not alone
      years: () => {
        const from = this.ms, segs = course(from, this.hour('gathering'), 2, true), long = courseLength(segs), run = 6.5, deep = P.pos.y < -45, t0 = 1.1;
        // (the first midnight: there the date, the place and the school change, under one soft wave of light. Out of the deep, where no light
        // ever comes, the water itself goes bright round her, and the first night is over when she looks up)
        let u = 0; while (u < 1 && days(u) * long < segs[0][1] - segs[0][0]) u += 0.004;
        const at = deep ? 2 : clamp(t0 + u * run, 2.6, 4.2), g0 = P.growth, grow = at + 1.8; let was = false;
        const dawn = () => { const r = run - (at - t0); this.runSky('gathering', r, { segs: segs.slice(1), clock: this.at, delay: at }); this.sky.t = 0; };
        return { cover: 'glare', peak: deep ? 0.97 : 0.62, close: deep ? 0.8 : 0.5, hold: deep ? 0.3 : 0.1, open: 0.8, at, back: t0 + run - at + 0.1, ease: 2.1, sky: 'gathering',
          start: () => { this.tint('glare', deep ? null : this.hourOf(segs, run, at - t0)); G.skyfx.hold(); G.ui.setObjective(''); if (!deep) this.runSky('gathering', run, { from, clock: this.at, delay: t0, nights: 2, always: true }); G.audio.swell(); G.ui.soft('The years go by', 4200); },
          lead: (t, dt) => { this.rowOn(0.5); this.sameWay(dt); if (P.pos.y < -9) P.vel.y += dt * Math.min(30, -P.pos.y * 0.7); P.growth = lerp(g0, 1, ease(t / grow)); this.lookUp(ease(t / Math.min(T.rise, at))); this.play(dt); },
          swapped: () => { was = true; P.growth = lerp(g0, 1, ease(at / grow)); this.sideBySide(150); G.whale.away(P.pos); P.vel.set(Math.sin(P.yaw), 0, Math.cos(P.yaw)).multiplyScalar(P.maxSpeed * 0.45); if (G.chapter.crossing) G.chapter.crossing(true); this.lookUp(1); G.skyfx.release(); if (deep) dawn(); },
          after: (s, dt) => { if (this.on) { this.rowOn(0.06); P.growth = lerp(g0, 1, ease((at + s) / grow)); this.play(dt); } else if (was) { was = false; P.growth = 1; if (G.chapter.crossing) G.chapter.crossing(false); } this.lookUp(1); } };
      },
      // ---- two turn from the school toward her: nothing to hide
      suitors: () => ({ cover: null, at: 0, back: 0, hush: false, hands: 'chapter' }),
      // ---- out of the dance, and home
      eggs: () => {
        const segs = course(this.ms, this.hour('journey'));
        return { cover: 'glare', peak: T.glare, close: 0.45, hold: 0.14, open: 0.9, at: 3.4, back: 0.9, ease: 2.1, sky: 'journey',
          start: () => { this.tint('glare', this.hourOf(segs, 3, 2.7)); G.skyfx.hold(); this.runSky('journey', 3, { from: this.ms, clock: this.at, delay: 0.7 }); G.ui.soft('She carries the next generation', 3000); },
          lead: (t) => this.lookUp(ease(t / 2.4), 1.15),
          swapped: () => { P.vel.set(0, 0, P.maxSpeed * 0.5); this.yaw = P.yaw; this.lookUp(1, 1.15); },
          after: () => { if (this.on) this.rowOn(0.02); this.lookUp(1, 1.15); } };
      },
      // ---- the home beach: a swell takes her, breaks over the lens, and lays her down in the wash. The last blue goes, and the moon comes up over the dunes
      beach: () => {
        const S = P.size, red = MOMENT.sunset + 10 * MIN, blue = MOMENT.sunset + 62 * MIN; let waved = false;
        const low = () => { _f.set(Math.sin(P.yaw), 0, Math.cos(P.yaw)); _p.copy(P.pos).addScaledVector(_f, -S * 2.3); _p.x += S * 0.9; _p.y = Math.max(groundHeight(_p.x, _p.z), surfaceHeight(_p.x, _p.z, G.time)) + S * 0.36; _l.copy(P.pos).addScaledVector(_f, S * 5); _l.y += S * 1.15; this.aim(_p, _l, 56, 1); };
        return { cover: 'foam', at: 1.5, close: T.close, open: 1.1, back: 3.7, ease: 1.6, sky: 'nesting', then: blue,
          // (the sun goes down while she comes in. The gray half hour after it, when it is darkest, passes under the foam)
          start: () => { this.tint('foam', Math.min(this.ms, red)); if (G.audio.wave) G.audio.wave(0.7); this.word('has reached the beach'); if (this.ms < red - 3 * MIN) this.runSky(null, 1.4, { from: this.ms, goal: red, clock: this.at }); },
          lead: (t, dt) => { this.rowOn(0.12); P.vel.z += dt * 6 * ease(t / 1.2); if (t > 0.7 && !waved) { waved = true; if (G.audio.wave) G.audio.wave(1); } },
          closes: () => { this.covers.turn(this.tone('foam', red), 0.4); if (G.audio.splash) G.audio.splash(0.8); },
          swapped: () => {
            this.runSky('nesting', 4, { from: blue, clock: this.at, delay: (this.at ? this.t : 0) + 0.35 });
            const K = G.skyClock; if (!K.hold) { K.ms = blue; K.target = null; K.refresh(); G.day = K.day; U.uDay.value = K.day; }
            low();
          },
          under: () => { const K = G.skyClock; if (this.sky && this.sky.t < 0 && !K.hold) { K.ms = blue; K.target = null; K.refresh(); } low(); },
          after: () => { if (this.on) P.auto = { ...STILL }; low(); } };
      },
      // ---- anything else: brought to the other one's side, a part begun again
      any: (from, to) => {
        const wet = (i) => i >= 2 && i <= 6, sea = wet(from) && wet(to) && P.mode !== 'land', cover = to <= 1 ? 'sand' : sea ? 'glare' : 'foam';
        return { cover, cut: true, peak: 0.97, hold: 0.25, close: sea ? 0.6 : 0.45, at: sea ? 1.15 : 0.5, open: 0.9, back: sea ? 0.5 : 0.3, ease: 1.1, hands: to === 0 || to === 5 ? 'chapter' : 'mine',
          start: () => this.tint(cover),
          lead: (t) => { if (sea) { this.rowOn(0.1); this.lookUp(ease(t / 1.15) * 0.9); } },
          swapped: () => { G.skyfx.cutCube(); G.atmos.grade.cut = 2; if (!G.rig.override) G.rig.snap(P); } };
      },
    };
  }

  // while the years go by there is something to do: A and D roll her over, Space blows a ring
  play(dt) {
    const G = this.game, P = G.player, I = G.input;
    if (I.tap('KeyA', 'ArrowLeft', 'KeyD', 'ArrowRight') && !(P.spinT > 0)) { P.spinT = 0.9; G.audio.chirp(); if (this.mate) G.net.event('emote', { k: 'spin' }); }
    if (I.action && !(this.ringT > G.time)) { this.ringT = G.time + 0.7; const B = G.particles.bubbles, S = P.size; for (let i = 0; i < 26; i++) { const a = (i / 26) * 6.2832; B.spawn(P.pos.x + Math.cos(a) * S * 0.75, P.pos.y + S * 0.2, P.pos.z + Math.sin(a) * S * 0.75, Math.cos(a) * 0.5, 1.4, Math.sin(a) * 0.5, 1.8, 0.05 + S * 0.03); } }
  }

  // ---------------------------------------------------------------- two in one nest
  // is the other one out of the nest already, on the sand or in the first waves?
  get mateOut() { return !!this.mate && this.mateCh >= 1 && this.mateCh <= 2; }
  // The clutch belongs to whoever is on the sand first: the second one comes up alone, among the sisters who are running there already
  lone() { const C = this.game.chapter; if (!this.mateOut || !C || !C.climbers) return; for (const c of C.climbers) c.a.active = false; C.climbers = []; }
  // and while she is still climbing: a word, and she climbs faster
  nestMates(dt) {
    const G = this.game, C = G.chapter;
    if (G.chapterIndex !== 0 || !C || C.stage !== 'chamber' || !this.mateOut) return;
    if (!C.toldOut) { C.toldOut = true; G.ui.toast(`${this.mate.name} is out. Climb`, 'good'); }
    if (G.input.forward || G.input.actionHeld) C.prog = Math.min(1, C.prog + (dt / 7) * (TUNE.pass.climb - 1));
  }

  // which cover may be wanted soon, tinted for the hour ahead of time
  ready() {
    const G = this.game, ch = G.chapterIndex, P = G.player; if (this.on || G.state !== 'play') return;
    if (ch === 0) this.arm('sand', true); else if (ch === 6 && P.pos.z > -90) this.arm('foam'); else if ((ch === 3 && P.growth > 0.9) || ch === 5 || ch === 2) this.arm('glare');
  }
}
