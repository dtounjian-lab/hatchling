// One world for two. With a partner in the room, one window decides everything that is not a
// player's own turtle: the game clock (waves, swash, tide, everything that drifts), the sky's
// moment and its clouds, the clutch of siblings, the gulls, crabs and sharks, the boats, the
// whale and the dolphins. The other window keeps the same world by running the same motion on
// the same clock, and takes every decision and a steady trickle of corrections from the first.
//
//   who decides   the room's host (the lowest seat), once she is in the chapter. Until then, and
//                 whenever her stream stops (she paused, hid the tab, left), the other carries on
//                 from exactly what she last saw. A host who comes (back) takes the world over the
//                 same way: she asks her partner for all of it, then decides again.
//   the stream    `w` messages: a round five times a second (numbers in hundredths, flat arrays),
//                 and a small one at once when a hunter or a sibling changes its mind. A few `w:`
//                 events carry what concerns one turtle: a grab, a bite, a release.
//   alone         none of this runs and nothing is sent: the game is the solo game.
import * as THREE from 'three';
import { SPECIES } from '../species.js';
import { clutch } from '../chapters/base.js';
import { swashFront } from '../world/water.js';
import { hiding } from '../creatures/predators.js';
import { zoneIndexAt, WORLD } from '../world/terrain.js';
import { clamp, wrapAngle } from '../core/util.js';
import { TODAY } from '../today/day.js';
import { TUNE } from '../tuning.js';

const ROUND = 200; // ms between regular rounds
const QUICK = 50; // the least time between any two messages
const STALE = 1500; // ms without a word from the leader before the follower carries on by herself
const GAP = 1000; // ms away (paused, hidden) after which a window no longer takes for granted that it decides
const ADOPT = 1200; // ms a host waits for her partner's world before she begins with her own
const SIB = ['emerge', 'run', 'lured', 'swim', 'taken'];
// the chapters whose crowd is the room's clutch (elsewhere the crowd is each player's own: the egg chamber, the gathering)
const CLUTCH = [1, 2]; // (the last wave of chapter 7 is worked out in both windows from the same number: chapters/outro.js)
const SEA = [1, 2, 3, 4, 5, 6, TODAY]; // (today's outing is a sea like the others; from the beach one sees the boats)
// The beach and the first water are one place. One of them may still be on the sand while the other swims: whoever decided goes on deciding,
// and what she tells counts for both. Everywhere else a part of her life is a place of its own. (And so is the last wave of hatchlings, if one of them
// has gone into it without the other: sixty nights go by over it, and whoever still digs keeps the night she came in)
const place = (ch, wave = 0) => (ch === 2 ? 1 : ch === 7 && wave ? 70 + wave : ch);
const WHALE = ['loop', 'approach', 'pass'];
const _v = new THREE.Vector3();
const r = Math.round;

export class World {
  constructor(game) {
    const G = (this.game = game);
    this.net = game.net;
    this.role = 'solo'; // solo | lead | follow | adopt (a host taking the world over from her partner)
    this.roleCh = -1;
    this.lastTick = -1e9;
    this.peerAt = -1e9; this.peerCh = this.peerPlace = -1; // when the partner last sent her world, and for which chapter
    this.inbox = [];
    this.sentAt = 0; this.round = 0; this.all = true;
    this.clock = null; // the leader's last word on the time
    this.idx = []; // the leader's number for a sibling -> that sibling here
    this.told = []; // per sibling here: [id, state] as the other window last heard it
    this.rid = 0;
    this.needAt = -1e9;
    this.bites = [];
    this.frame = 0; this.frameAt = 0; this.stalledAt = -1e9;
    this.skySent = ''; this.statsSent = '';
    this.savedNow = 0; this.savedMark = 0; this.wasCh = -1;
    clutch.follows = () => this.follows;
    G.beachLife.say = (kind, data) => this.net.event('w:' + kind, data);
    G.beachLife.agentOf = (i) => { const a = this.idx[i]; return a && a.active ? a : null; };
  }

  get partner() { return this.game.players.find((p) => p.remote) || null; }
  get leads() { return this.role === 'lead' || this.role === 'solo'; }
  // which last wave of hatchlings this window is in: 0 none, or the one both of them see, otherwise 1 and the seat of her out of whose nest it comes
  get wave() { const G = this.game, C = G.chapter; return (G.chapterIndex === 7 && C && C.wave) || 0; }

  // Is another window deciding the world of the chapter she is in? Asked by the chapters' own clock and
  // clutch calls, which may come in the middle of a change of chapter: so it is worked out on the spot.
  get follows() {
    const G = this.game, N = this.net;
    if (G.state !== 'play' || !N.active || !N.peers.size) return false;
    const now = performance.now(), ch = place(G.chapterIndex, this.wave);
    if (this.roleCh === ch && now - this.lastTick < GAP) return !this.leads;
    // not settled for this chapter yet: she follows if her partner is already sending it
    return this.peerPlace === ch && now - this.peerAt < STALE;
  }

  // ---------------------------------------------------------------- who decides
  decide(now) {
    const G = this.game, N = this.net, ch = place(G.chapterIndex, this.wave);
    let role;
    if (!N.active || !N.peers.size) role = 'solo';
    else {
      const kept = this.roleCh === ch && now - this.lastTick < GAP ? this.role : 'new';
      const fresh = this.peerPlace === ch && now - this.peerAt < STALE;
      if (!N.isHost) role = fresh ? 'follow' : 'lead';
      else if (kept === 'lead') role = 'lead';
      else if (kept === 'adopt') role = this.gotAll || now > this.adoptUntil ? 'lead' : 'adopt';
      // (the host, new to this chapter or back from a pause: if her partner has kept the world going, she takes it from her)
      else role = fresh ? 'adopt' : 'lead';
    }
    this.lastTick = now;
    if (role !== this.role || this.roleCh !== ch) this.become(role, ch, now);
  }

  become(role, ch, now) {
    const G = this.game, was = this.role, sameCh = this.roleCh === ch;
    const led = was === 'lead' || was === 'solo';
    this.role = role; this.roleCh = ch;
    if (!this.leads) {
      // someone else's world from here on: ask for all of it (and do not act on words that lay waiting while she was away)
      this.inbox = this.inbox.filter((d) => now - d.at < 400);
      this.gotAll = false; this.luSeen = false;
      if (led) { this.clock = null; this.tally = null; }
      this.need(now, true);
      if (role === 'adopt') this.adoptUntil = now + ADOPT;
      return;
    }
    if (!led && sameCh) {
      // taking over, from exactly what she last saw: the sky goes on as the leader had it going
      const c = this.clock;
      if (c && !G.skyClock.hold) G.skyClock.target = c.tgt ? { ms: c.tgt * 100, rate: c.run } : null;
      if (ch === 1 && G.chapter) G.chapter.lightsOff = G.beach.lures.filter((l) => !l.on).length;
      if (G.whale.passT > 300) G.whale.passT = 90;
    }
    // her own numbers count now, and the other window is to hear everything once
    for (const a of G.crowd.agents) a.data.li = undefined;
    this.idx = []; this.told = []; this.all = true;
    G.beachLife.forgetSent();
    for (const s of G.sharks) s.sent = -1;
  }

  need(now, force) {
    if (!force && now - this.needAt < 1000) return;
    this.needAt = now;
    this.net.event('w:need');
  }

  // ---------------------------------------------------------------- from the room
  onWorld(d) {
    if (!d || typeof d.c !== 'number' || !Array.isArray(d.k)) return;
    const now = performance.now(), k = d.k; if (k.length > 4 && k.every(Number.isFinite)) this.heard = { place: place(d.c, d.v), ms: k[2] * 100, to: k[3] * 100, rate: k[4], at: now };
    this.peerAt = now; this.peerCh = place(d.c); this.peerPlace = place(d.c, d.v);
    d.at = now;
    this.inbox.push(d);
    if (this.inbox.length > 30) this.inbox.shift();
  }

  onEvent(kind, d, from) {
    const G = this.game, C = G.chapter, P = G.player;
    if (kind === 'need') { if (this.role === 'lead') this.all = true; }
    else if (kind === 'grab') {
      // a hunter in the leader's window has this turtle: her own grab handling runs, as if it had happened here
      const can = G.state === 'play' && place(G.chapterIndex) === 1 && !this.leads && C.grabbed && !C.grab && !C.caughtLock && P.invuln <= 0 && P.mode === 'land' && !(C.away > TUNE.grab.away);
      if (can) C.grabbed(d && d.by === 'gull' ? 'gull' : 'crab', { pos: P.pos, vel: P.vel, isPlayer: true, player: P, alive: () => true, invuln: () => P.invuln > 0 });
      // (she cannot be taken just now, or is held already: that hunter is told to let go)
      if (!can || !C.grab) this.net.event('w:free', d);
    } else if (kind === 'free') { if (this.leads) G.beachLife.releaseSlot(from, d && d.by, d && d.i); }
    else if (kind === 'bite') { if (!this.leads && d) this.bites[d.i] = d.d; }
    else if (kind === 'circle') {
      // her partner went deep and her chapter sent the old shark to circle her
      const s = d && G.sharks[d.i];
      if (s && this.leads) { s.pos.set(d.p[0], d.p[1], d.p[2]); s.circle = { t: 45, told: true }; s.state = 'circle'; s.stateT = 0; s.prey = from; }
    } else if (kind === 'finale') this.finaleIn(d);
    else if (kind === 'nest') {
      // her partner's nest is closed: she waits by it for this one
      const Q = this.partner, new_ = !G.passage.mateNest; if (new_) G.passage.mateNest = 1;
      if (new_ && Q && G.state === 'play' && G.chapterIndex === 7 && C && ['surf', 'crawl', 'dig', 'lay', 'cover'].includes(C.stage)) G.ui.toast(`${Q.name}'s nest is covered. She waits for you`, 'good');
    }
  }

  // (called before her turtle is taken out of the game)
  onLeave(slot) {
    const G = this.game, p = G.players.find((q) => q.slot === slot);
    if (p) G.beachLife.drop(p);
    // a shark that was after her breaks off (it does not turn on whoever is left in the same breath)
    for (const s of G.sharks) if (s.prey === slot && (s.state === 'stalk' || s.state === 'charge' || s.state === 'circle')) { s.state = 'retreat'; s.stateT = 0; s.cool = 4; s.circle = null; }
  }

  // ---------------------------------------------------------------- every frame (from coop.js, while playing)
  update(dt) {
    const G = this.game, now = performance.now(), ch = G.chapterIndex, B = G.beachLife;
    this.frame++;
    // Together, game time keeps wall time. The loop never steps more than a twentieth of a second, so a slow
    // frame (a window just opened, a hitch) would leave this window's waves behind the other's: the rest is added here.
    const real = (now - this.frameAt) / 1000;
    this.frameAt = now;
    if (real > 0.25) this.stalledAt = now; // (the two-window test does not compare a window that has just stood still)
    this.decide(now);
    if (this.role !== 'solo' && dt >= 0.0499 && real > dt && real < GAP / 1000) G.time += real - dt;
    const leads = this.leads, mine = leads || !CLUTCH.includes(ch);
    B.lead = leads; B.mySlot = this.net.slot;
    for (const a of G.crowd.agents) a.puppet = !mine;
    if (leads) {
      this.inbox.length = 0;
      if (this.role === 'lead') {
        // how many of the clutch got to the sea is told once, when the run ends, by whoever decides then
        // (she may not have been the one who stepped into the water first)
        if (place(this.wasCh) === 1 && place(ch) !== 1 && (G.stats.siblingsSaved || 0) === this.savedMark) G.stats.siblingsSaved = this.savedNow;
        this.keep(ch);
        this.send(now, ch);
      }
    } else {
      for (const d of this.inbox) if (place(d.c, d.v) === place(ch, this.wave)) this.take(d, now, ch);
      this.inbox.length = 0;
      this.ease(dt, now, ch);
    }
    this.wasCh = ch;
    this.finale(ch);
  }

  // ---------------------------------------------------------------- the sky of the two of them
  // the hour it is now where the other one is, if that is this part of their life (old: how long ago she may have said it), or null
  peerSky(ch, old = STALE) {
    const h = this.heard, now = performance.now(); if (!h || h.place !== place(ch) || now - h.at > old) return null;
    const ms = h.ms + h.rate * (now - h.at); return h.to ? Math.min(h.to, ms) : h.ms;
  }
  // The hour that is told to the other one. The way from one part of her life to the next may turn the sky through whole nights, and if she goes it alone
  // that is seen by nobody else: the other one is told how the sky she left goes on, or, once this one is beside her, the one she has herself
  // (she sat in the open sea at noon while it became night, dusk and day again within five seconds)
  skyOut(S) {
    const G = this.game, F = G.passage, to = (q) => (q && S.ms < q.ms ? q.ms : 0);
    if (F && F.on && F.sky && !F.at) {
      if (G.chapterIndex === F.from) { const w = F.was, ms = w.ms + w.rate * 1000 * (G.time - w.at); return { ms: w.to ? Math.min(w.to, ms) : w.ms, to: w.to, rate: w.rate }; }
      const ms = this.peerSky(G.chapterIndex, 1e9); if (ms !== null) return { ms, to: this.heard.to, rate: this.heard.rate };
    }
    return { ms: S.ms, to: to(S.target), rate: S.target ? S.target.rate : 0 };
  }

  // ---------------------------------------------------------------- the leader's side
  keep(ch) {
    const G = this.game;
    if (!CLUTCH.includes(ch)) return;
    let saved = 0;
    for (const a of G.crowd.agents) {
      // every sibling gets a number of her own that outlives a change of leader (the seat keeps two leaders' numbers apart)
      if (a.active && !a.data.rid) a.data.rid = ++this.rid * 2 + (this.net.slot & 1);
      if (a.data.reached || (a.active && a.state === 'run')) saved++;
    }
    if (place(ch) === 1) { this.savedNow = saved; this.savedMark = G.stats.siblingsSaved || 0; }
  }

  crowdChanged() {
    for (const a of this.game.crowd.agents) {
      const t = this.told[a.i];
      if (!a.active) { if (t) return true; continue; }
      if (!t || t[0] !== a.data.rid || t[1] !== Math.max(0, SIB.indexOf(a.state))) return true;
    }
    return false;
  }

  send(now, ch) {
    const G = this.game, B = G.beachLife, N = this.net, S = G.skyClock;
    const since = now - this.sentAt, due = since >= ROUND, all = this.all;
    const beach = place(ch) === 1 && B.group.visible, crowd = CLUTCH.includes(ch), sea = SEA.includes(ch);
    // the clutch's tally: how many hatched, were lost, reached the sea, and hatched from her own nest at the end
    const st = [G.stats.siblingsTotal || 0, G.stats.siblingsLost || 0, G.stats.siblingsSaved || 0, G.stats.hatchlings || 0], ss = st.join();
    // between rounds only a change of mind goes out
    if (!due && !all && (since < QUICK || !((beach && B.changed) || (crowd && this.crowdChanged()) || (sea && this.sharksChanged()) || ss !== this.statsSent))) return;
    if (due) this.round++;
    const tick = this.round;
    const K = this.skyOut(S);
    // the clock: game time, the room's wall time it was read at, the sky's moment, and where a chapter is running it to
    const d = { c: ch, k: [r(G.time * 1000), r(N.now()), r(K.ms / 100), r(K.to / 100), K.rate, S.on ? 1 : 0] };
    if (this.wave) d.v = this.wave;
    if (all) d.f = 1;
    if (all || ss !== this.statsSent || (due && tick % 5 === 0)) { d.st = st; this.statsSent = ss; }
    if (due || all) {
      // the clouds: when they change, and once a second for good measure
      const F = G.skyfx, o = F.clouds ? F.clouds.localWeatherOffset : null;
      const y = [F.skyType, o ? r(o.x * 1000) / 1000 : 0, o ? r(o.y * 1000) / 1000 : 0, F.flashOn ? 1 : 0], ys = y.join();
      if (all || ys !== this.skySent || tick % 5 === 0) { d.y = y; this.skySent = ys; }
    }
    if (beach) {
      B.pack(d, all, due, tick);
      if (due || all) { let lu = 0; G.beach.lures.forEach((l, i) => { if (l.on) lu |= 1 << i; }); d.lu = lu; }
    }
    if (crowd) this.packCrowd(d, all, due, tick);
    if (sea) this.packSea(d, all, due, tick);
    // the hatchlings that tag along on today's outing: where each one is, every round
    if (ch === TODAY && (due || all) && G.followers) G.followers.pack(d);
    // whatever the chapter itself has to tell (chapters/base.js)
    if ((due || all) && G.chapter && G.chapter.packLife) { const l = G.chapter.packLife(all); if (l) d.l = l; }
    // (a choked line leaves this round out: the next one that goes out tells everything)
    this.all = !N.world(d);
    this.sentAt = now;
  }

  // (which porch light draws her, or which place she has among those who swim ahead: chapters/strand.js)
  lureOf(a) { return a.state === 'swim' ? (a.data.place ?? -1) + 1 : a.state === 'lured' && a.data.lure ? Math.max(0, this.game.beach.lures.findIndex((l) => l.pos === a.data.lure)) : 0; }

  // The clutch. r: a sibling the other window has not met (who she is, and where); s: where one is now
  // (a third of them each round, and any whose state changed); m: who is alive, one bit each.
  packCrowd(d, all, due, tick) {
    const C = this.game.crowd, s = [], ro = [], m = [0, 0, 0, 0];
    let gone = false, reached = 0;
    for (const a of C.agents) {
      const i = a.i;
      let t = this.told[i];
      if (a.data.reached) reached++;
      if (!a.active) { if (t) { this.told[i] = null; gone = true; } continue; }
      if (i < 128) m[i >> 5] |= 1 << (i & 31);
      const code = Math.max(0, SIB.indexOf(a.state));
      if (all || !t || t[0] !== a.data.rid) {
        ro.push(i, a.data.rid, Math.max(0, SPECIES.indexOf(a.sp)), a.m, r(a.size * 1000), r((a.data.seed || 0) * 1000), r((a.data.speed || 0) * 1000), r((a.data.delay || 0) * 100),
          code, r(a.t * 100), r(a.pos.x * 100), r(a.pos.y * 100), r(a.pos.z * 100), r(wrapAngle(a.yaw) * 100), this.lureOf(a));
        this.told[i] = [a.data.rid, code];
      } else if (code !== t[1] || (due && code >= 1 && code <= 3 && (i + tick) % 3 === 0)) {
        s.push(i, code + 8 * this.lureOf(a), r(a.pos.x * 100), r(a.pos.z * 100), r(wrapAngle(a.yaw) * 100));
        t[1] = code;
      }
    }
    if (ro.length) d.r = ro;
    if (s.length) d.s = s;
    if (all || due || gone || ro.length) d.m = m;
    if (all) d.rc = reached;
  }

  // (only the sharks that are being moved, near one turtle or the other, are spoken of)
  sharksChanged() { for (const s of this.game.sharks) if (s.seen >= this.frame - 1 && s.changed) return true; return false; }

  packSea(d, all, due, tick) {
    const G = this.game, h = [];
    G.sharks.forEach((s, i) => { if (s.seen >= this.frame - 1 && (all || due || s.changed)) s.pack(h, i); });
    if (h.length) d.h = h;
    if (!due && !all) return;
    const W = G.whale, D = G.dolphins;
    // the slow things: once a second (the whale more often while it is coming to look at her)
    if (all || tick % (W.mode === 'loop' ? 5 : 2) === 0) d.wh = [r(W.pos.x * 10), r(W.pos.y * 10), r(W.pos.z * 10), r(wrapAngle(W.yaw) * 1000), r(W.pitch * 1000), Math.max(0, WHALE.indexOf(W.mode)), r(W.hold)];
    if (all || tick % 5 === 0) {
      if (G.boats.visible) { d.o = []; for (const b of G.boats.boats) d.o.push(r(b.x * 10), r(b.dir * b.speed * 10)); }
      d.dl = D.active ? [1, r(D.center.x * 10), r(D.center.z * 10), r(D.dir.x * 100), r(D.dir.z * 100)] : [0];
    }
  }

  // ---------------------------------------------------------------- the follower's side
  // the leader's clock: her game seconds and her sky's moment, brought forward to now
  clockIn(k) {
    const G = this.game, N = this.net;
    const c = this.clock || (this.clock = { rate: 0 });
    const lag = clamp((N.now() - k[1]) / 1000, 0, 1), sky = k[2] * 100, dT = k[0] - (c.T ?? k[0]);
    // how fast her sky is turning: a chapter runs it toward a moment, or ties it to how far she has come
    if (k[3] && sky < k[3] * 100) c.rate = k[4];
    else if (dT > 30 && dT < 1500 && Math.abs(sky - c.sky) < 60000) c.rate += ((sky - c.sky) / dT - c.rate) * 0.5;
    else c.rate = 0;
    c.T = k[0]; c.sky = sky; c.tgt = k[3]; c.run = k[4]; c.on = k[5];
    c.t0 = k[0] / 1000 + lag; c.sky0 = sky + c.rate * lag * 1000; c.at = performance.now();
    if (Math.abs(c.t0 - G.time) > 1) G.time = c.t0;
  }

  take(d, now, ch) {
    const G = this.game;
    this.clockIn(d.k);
    // how old this word is, in the game seconds the two windows share
    const old = G.time - d.k[0] / 1000, age = clamp(old, 0, 0.25);
    if (d.y) { G.skyfx.setSkyType(d.y[0], [d.y[1], d.y[2]]); G.skyfx.flashOn = !!d.y[3]; }
    if (d.st) this.tally = d.st;
    if (d.l && d.c === ch && G.chapter && G.chapter.applyLife) G.chapter.applyLife(d.l, age);
    if (CLUTCH.includes(ch)) {
      if (d.r || d.f) this.takeRoster(d.r || [], !!d.f, d.rc, clamp(old, 0, 1));
      if (d.m) this.takeMask(d.m, now);
      if (d.s) this.takeSiblings(d.s, age);
    }
    if (place(ch) === 1) {
      G.beachLife.apply(d, age);
      if (d.lu !== undefined) this.takeLures(d.lu);
    }
    // (a shark this window's own chapter has just sent to circle her keeps that until the leader has heard: see shark)
    if (d.h) for (let k = 0; k + 12 < d.h.length; k += 13) { const s = G.sharks[d.h[k]]; if (s && !(s.holdUntil > now) && !(s.state === 'circle' && s.circle && !s.circle.told)) s.apply(d.h, k, age); }
    if (d.o && G.boats.visible) G.boats.boats.forEach((b, i) => {
      const v = d.o[i * 2 + 1] / 10;
      if (d.o[i * 2] === undefined) return;
      b.dir = v < 0 ? -1 : 1; b.speed = Math.abs(v);
      b.fix = d.o[i * 2] / 10 + v * age - b.x;
      if (Math.abs(b.fix) > 40) { b.x += b.fix; b.fix = 0; }
    });
    if (d.wh) {
      const W = G.whale, w = d.wh;
      // (it only looks for the leader's turtle: here it keeps to the course it is given)
      W.mode = w[5] === 2 ? 'pass' : 'loop'; W.hold = w[6]; W.passT = 999;
      W.fix = (W.fix || new THREE.Vector3()).set(w[0] / 10, w[1] / 10, w[2] / 10).sub(W.pos);
      W.fixYaw = wrapAngle(w[3] / 1000 - W.yaw);
      if (W.fix.lengthSq() > 400) { W.pos.add(W.fix); W.fix.set(0, 0, 0); W.yaw += W.fixYaw; W.fixYaw = 0; W.pitch = w[4] / 1000; }
    }
    if (d.dl) {
      const D = G.dolphins, l = d.dl, P = G.player;
      if (!l[0]) D.active = false;
      else {
        const x = l[1] / 10, z = l[2] / 10;
        // the pod comes by in this window too, on the same line, if she is near enough to see it
        if (!D.active && Math.hypot(x - P.pos.x, z - P.pos.z) < 240) { D.center.set(x, -3, z); D.dir.set(l[3] / 100, 0, l[4] / 100).normalize(); D.place(); D.active = true; }
        else if (D.active) { D.center.x += (x - D.center.x) * 0.3; D.center.z += (z - D.center.z) * 0.3; D.dir.set(l[3] / 100, 0, l[4] / 100).normalize(); }
      }
    }
    if (d.fo && G.followers) G.followers.apply(d.fo, age);
    if (d.f) this.gotAll = true;
  }

  setState(a, st, lure) {
    const L = this.game.beach.lures;
    if (st === 'lured' && L.length) a.data.lure = (L[lure] || L[0]).pos;
    else if (st === 'swim') a.data.place = (lure || 0) - 1;
    a.state = st;
  }

  // siblings she has not met (or all of them, when the whole clutch is told at once)
  takeRoster(ro, whole, reached, age) {
    const G = this.game, C = G.crowd;
    const named = new Set();
    for (let k = 0; k + 14 < ro.length; k += 15) named.add(ro[k + 1]);
    for (let k = 0; k + 14 < ro.length; k += 15) {
      const i = ro[k], rid = ro[k + 1], sp = SPECIES[ro[k + 2]] || G.species, m = ro[k + 3];
      const x = ro[k + 10] / 100, y = ro[k + 11] / 100, z = ro[k + 12] / 100, yaw = ro[k + 13] / 100;
      // she is here already, if this window has been carrying her (nobody is hatched twice when the leader changes)...
      let a = null;
      for (const b of C.agents) if (b.active && b.data.rid === rid) { a = b; break; }
      // ...or one of this window's own, with no place in the leader's clutch, stands close by: she becomes her
      if (!a) {
        let bd = 16;
        for (const b of C.agents) {
          if (!b.active || b.data.li !== undefined || named.has(b.data.rid) || SIB.indexOf(b.state) < 0) continue;
          const dd = (b.pos.x - x) ** 2 + (b.pos.z - z) ** 2;
          if (dd < bd) { bd = dd; a = b; }
        }
      }
      const fresh = !a;
      if (fresh) a = C.spawn(sp, m, _v.set(x, y, z));
      if (!a) continue;
      if (!fresh && (a.sp !== sp || a.m !== m)) C.setSpecies(a, sp, m);
      a.size = ro[k + 4] / 1000;
      Object.assign(a.data, { seed: ro[k + 5] / 1000, speed: ro[k + 6] / 1000, delay: ro[k + 7] / 100, rid, li: i });
      this.setState(a, SIB[ro[k + 8]] || 'run', ro[k + 14]);
      a.t = ro[k + 9] / 100 + age;
      if (fresh) {
        // (she has gone on for as long as the word took to get here)
        const sp = a.state === 'run' ? a.data.speed * 0.9 : a.state === 'swim' ? 2.4 : a.state === 'lured' ? a.data.speed * 0.8 : 0;
        a.pos.x += Math.sin(yaw) * sp * age; a.pos.z += Math.cos(yaw) * sp * age;
        a.yaw = yaw; a.fx = a.fz = 0;
      }
      else {
        // (already walking here: she is eased over to where the leader has her)
        a.fx = x - a.pos.x; a.fz = z - a.pos.z;
        if (a.fx * a.fx + a.fz * a.fz > 16) { a.pos.set(x, y, z); a.fx = a.fz = 0; a.yaw = yaw; }
      }
      this.idx[i] = a;
      this.rid = Math.max(this.rid, rid >> 1);
    }
    if (!whole) return;
    for (const b of C.agents) if (b.active && b.data.li === undefined) b.active = false;
    // those who reached the sea and swam out of sight before this window was watching still count
    if (reached) {
      let n = reached;
      for (const b of C.agents) if (b.data.reached) n--;
      for (const b of C.agents) { if (n <= 0) break; if (!b.active && !b.data.reached) { b.data = { reached: true }; n--; } }
    }
  }

  takeMask(m, now) {
    let missing = false;
    const n = this.game.crowd.agents.length;
    for (let i = 0; i < n && i < 128; i++) {
      const on = (m[i >> 5] >>> (i & 31)) & 1, a = this.idx[i];
      if (!on) { if (a) { if (a.active && a.data.li === i) a.active = false; this.idx[i] = null; } }
      else if (!a) missing = true;
    }
    // (someone is alive over there whom this window never met: ask for the clutch again)
    if (missing) this.need(now);
  }

  takeSiblings(s, age) {
    for (let k = 0; k + 4 < s.length; k += 5) {
      const a = this.idx[s[k]];
      if (!a || !a.active) continue;
      const st = SIB[s[k + 1] & 7] || 'run';
      if (st !== a.state) {
        // (she may have gone on by herself a moment before the leader's did, emerging to running or running to swimming: that stands)
        const ahead = a.t < 1 && ((st === 'emerge' && a.state === 'run') || (st === 'run' && a.state === 'swim'));
        if (!ahead) { this.setState(a, st, s[k + 1] >> 3); a.t = 0; if (st === 'swim') a.data.reached = true; }
      }
      if (a.state === 'swim') a.data.place = (s[k + 1] >> 3) - 1;
      if (a.state === 'taken' || a.state === 'emerge') continue;
      // where the leader has her now: where she was, and on at her pace for as long as the word took
      const sp = a.state === 'swim' ? (a.data.place >= 0 ? a.data.v ?? 1.6 : 2.4) : a.state === 'lured' ? (a.data.speed || 0) * 0.8 : Math.hypot(a.vel.x, a.vel.z);
      const yaw = s[k + 4] / 100;
      a.fx = s[k + 2] / 100 + Math.sin(yaw) * sp * age - a.pos.x; a.fz = s[k + 3] / 100 + Math.cos(yaw) * sp * age - a.pos.z;
      if (a.fx * a.fx + a.fz * a.fz > 9) { a.pos.x += a.fx; a.pos.z += a.fz; a.fx = a.fz = 0; }
      a.yaw += wrapAngle(yaw - a.yaw) * 0.5;
    }
  }

  takeLures(lu) {
    const G = this.game;
    G.beach.lures.forEach((l, i) => {
      const on = !!(lu & (1 << i));
      if (l.on === on) return;
      G.beach.setLure(l, on);
      if (!on && this.luSeen && !G.stats.toldLamp) { G.stats.toldLamp = true; G.ui.toast('A neighbor saw the hatchlings and switched off the porch light', 'good'); }
    });
    this.luSeen = true;
  }

  // every frame while following: the clock is nudged toward the leader's, and what her last word left to correct is eased in
  ease(dt, now, ch) {
    const G = this.game, c = this.clock;
    if (c) {
      const el = (now - c.at) / 1000, want = c.t0 + el, err = want - G.time;
      // game time (the waves) never jerks: at most three tenths faster or slower, a jump only when more than a second off
      G.time = Math.abs(err) > 1 ? want : G.time + clamp(err * 3, -0.3, 0.3) * dt;
      const S = G.skyClock;
      if (!S.hold) {
        S.on = !!c.on; S.target = null;
        // the sky turns here at the pace it turns for the leader, and what is left of the difference is eased away
        let ms = c.sky0 + c.rate * Math.min(el, 0.6) * 1000, run = S.ms + (el < 0.6 ? c.rate * dt * 1000 : 0);
        if (c.tgt && c.rate > 0) { ms = Math.min(ms, c.tgt * 100); run = Math.min(run, Math.max(S.ms, c.tgt * 100)); }
        const off = ms - run;
        S.ms = Math.abs(off) > 30000 ? ms : run + off * Math.min(1, dt * 20);
        if (Math.abs(off) > 6e5 && !(G.passage && G.passage.sky)) { G.skyfx.cutCube(); G.atmos.grade.cut = 2; } // (quite another hour all at once: the mirrors and the meter were still set for the old one, and the picture looked like a negative)
      }
    }
    // the clutch's tally is the leader's (this window's own chapter counts along, a moment early or late)
    if (this.tally) { const s = G.stats, t = this.tally; s.siblingsTotal = t[0]; s.siblingsLost = t[1]; s.siblingsSaved = t[2]; if (t[3]) s.hatchlings = t[3]; }
    if (CLUTCH.includes(ch)) {
      const k = Math.min(1, dt * 8);
      for (const a of G.crowd.agents) if (a.active && (a.fx || a.fz)) { a.pos.x += a.fx * k; a.pos.z += a.fz * k; a.fx *= 1 - k; a.fz *= 1 - k; }
    }
    // (the porch lights are switched off by the leader's clock, not by this window's own count)
    if (place(ch) === 1 && G.chapter) G.chapter.lightsOff = 2;
    if (!SEA.includes(ch)) return;
    if (G.boats.visible) { const k = Math.min(1, dt * 3); for (const b of G.boats.boats) if (b.fix) { b.x += b.fix * k; b.fix *= 1 - k; } }
    const W = G.whale, D = G.dolphins;
    if (W.fix) { const k = Math.min(1, dt * 2); W.pos.addScaledVector(W.fix, k); W.fix.multiplyScalar(1 - k); W.yaw += W.fixYaw * k; W.fixYaw *= 1 - k; }
    // (no visits of this window's own making)
    D.visitT = Math.max(D.visitT, 5);
  }

  // ---------------------------------------------------------------- sharks (called from main.js for each one near a turtle)
  // is the partner's turtle within d of this point? (a shark far from the local turtle still has to be moved for hers)
  near(pos, d) { const Q = this.role !== 'solo' && this.partner; return !!Q && Q.visible && Q.pos.distanceToSquared(pos) < d * d; }

  // One shark's frame. Alone it is the plain call. Together, the leader picks which of the two turtles it is after
  // and tells the other window if it bites hers; the follower swims it as told and takes that bite.
  shark(s, dt, P, active) {
    if (this.role === 'solo') { s.lead = true; return s.update(dt, P, active); }
    const G = this.game, N = this.net, Q = this.partner, i = G.sharks.indexOf(s);
    s.seen = this.frame;
    // (a chapter sent the old shark of the deep to circle the local turtle: it is hers, and the leader is told)
    const sent = s.state === 'circle' && s.circle && !s.circle.told;
    if (sent) { s.circle.told = true; s.prey = N.slot; }
    if (!this.leads) {
      s.lead = false;
      if (sent) { s.holdUntil = performance.now() + 600; N.event('w:circle', { i, p: [r(s.pos.x), r(s.pos.y), r(s.pos.z)] }); }
      s.update(dt, Q && s.prey === Q.slot ? Q : P, false, P);
      const bite = this.bites[i] || 0;
      this.bites[i] = 0;
      return bite;
    }
    s.lead = true;
    let prey = P, on = active;
    if (Q && Q.visible) {
      const qOn = !!G.sys.sharks && Q.ctl && Q.alive && Q.mode === 'swim';
      const busy = s.state === 'stalk' || s.state === 'charge' || s.state === 'circle';
      // on the hunt it keeps to the one it chose; otherwise it minds whichever turtle is nearer
      if (busy ? s.prey === Q.slot : qOn && (!active || s.pos.distanceToSquared(Q.pos) < s.pos.distanceToSquared(P.pos))) {
        prey = Q; on = qOn;
        const zi = zoneIndexAt(Q.pos.z, Q.pos.y);
        Q.hidden = hiding(Q, zi);
      }
    }
    s.prey = prey === P ? N.slot : Q.slot;
    const dmg = s.update(dt, prey, on, P);
    if (dmg && prey !== P) { N.event('w:bite', { i, d: dmg }); return 0; }
    return dmg;
  }

  // ---------------------------------------------------------------- the last wave of hatchlings
  // One event for the room: whoever finishes her nest first starts it for both, out of her nest,
  // so the two of them watch the same clutch run for the sea (and the same dawn come up over it).
  // (if the other one has closed hers as well. Otherwise it is this one's alone. Said before anything else of it is: chapters/nesting.js)
  finale(ch) {
    const G = this.game, C = G.chapter, N = this.net;
    if (ch !== 7 || !C || C.stage !== 'done' || C.waveTold) return;
    C.wave ??= G.passage.mateNest === 1 ? 0 : 1 + (N.slot || 0);
    if (!N.active || !N.peers.size) return;
    C.waveTold = true;
    const s = C.site || { id: 'dunes', x: WORLD.nest.x, z: WORLD.nest.z };
    N.event('w:finale', { id: s.id, x: s.x, z: s.z, h: G.stats.hatched || 0, e: G.stats.eggs || 0, w: C.wave });
  }
  // How far she is with her nest, for the other window (flow/passage.js, sayWhere): 1 it is closed, 2 her last wave runs, 3 her life is told
  get nest() {
    const G = this.game, C = G.chapter, s = G.chapterIndex === 7 && C ? C.stage : '';
    return G.state === 'results' || s === 'told' ? 3 : s === 'done' || s === 'finale' ? 2 : s === 'closed' ? 1 : 0;
  }
  // Is there somebody to wait for, once her own nest is closed? Asked every frame while she waits, `t` seconds by now: the other one is told
  // (and told again, a word can be lost), and is given two minutes and a half. She may have been called to the door. And one who is still in an
  // earlier chapter is not waited for: her own wave is before her. Nor one whose nest was closed long ago. A line that stumbles ends nothing (Passage.mate)
  nestOpen(t) {
    const G = this.game, W = G.passage, Q = W.mate;
    if (!Q || t > 150 || W.mateBehind) return null;
    if (t === 0 || t - this.nestSaid > 4) { this.nestSaid = t; this.net.event('w:nest', {}); }
    return W.mateNest ? null : Q;
  }
  finaleIn(d) {
    const G = this.game, C = G.chapter, P = G.player, W = G.passage; if (!d) return;
    W.mateNest = Math.max(2, W.mateNest || 0);
    if (G.state !== 'play' || G.chapterIndex !== 7 || !C || !C.finale || C.stage === 'finale' || C.stage === 'told') return;
    if (C.stage === 'done') { if (!d.w) C.wave = 0; return; } // (both in the same moment, and the other one knew of this nest: then it is one wave)
    // whoever is still on her way up the beach, or digs, does it to its end: her own wave comes after it. Only one who sleeps is taken along
    if (C.stage !== 'closed' && C.stays()) { if (this.partner) G.ui.toast(`${this.partner.name} goes on ahead. Take your time`, 'good', true); return; }
    const own = C.ownNest(); // (own: she has a nest of her own here, only the wave is not out of hers. If she fell asleep at it, it is finished for her)
    C.wave = d.w || 0; C.waveTold = true; if (C.wave) { this.peerPlace = place(7, C.wave); this.peerAt = performance.now(); } // (she is there already)
    C.site = { id: d.id, x: d.x, z: d.z, hatched: d.h || undefined, eggs: d.e || 0 };
    C.stage = 'done'; C.prog = 0;
    P.digging = false;
    G.ui.prompt(''); G.ui.hold(null); G.ui.tips('');
    C.finale();
    // (she did not finish a nest of her own: nothing of hers is handed on)
    if (!own) G.stats.nested = false;
  }
  // is her own telling of the last wave under way? (then her partner's ending does not cut it short)
  get inFinale() { const G = this.game, C = G.chapter; return G.chapterIndex === 7 && !!C && (C.stage === 'done' || C.stage === 'finale'); }

  // where the swash front is on the sand right now at x (the two-window test compares it)
  swash(x) { return swashFront(x, this.game.time).f; }
}
