// A bottle for you. One of them writes a line, puts in a gift or a prank, hides the bottle in the sand, and the sea keeps
// a picture of the spot: the only clue. Whenever the other one opens the game it is waiting, and they swim out with the
// picture and look. Nobody has to be there at the same time. Alone, the sea leaves one a day.
//
//   play.x   { m: 'hide', line, put, item }     off with a bottle (bottle-ui.js, the panel, asks for all of it first)
//            { m: 'find', k }                   the one that waits, by its name in game.home (bottle-post.js)
//            { m: 'sea' }                       the sea's own of the day (bottle-places.js)
//            null                               whatever waits, or the sea's own
import * as THREE from 'three';
import { clamp, lerp, damp, dampAngle, wrapAngle, smoothstep, mulberry32 } from '../../core/util.js';
import { dayNumber, hash } from '../../today/day.js';
import { BOTTLE as T } from '../tune.js';
import { BottleSea } from '../bottle-sea.js';
import { BottleThing, SandWork, SpotRing, Glint, Ducks, BigBubble, LENGTH } from '../bottle-things.js';
import { BottlePost, BETS, betOf, clock } from '../bottle-post.js';
import { BottleHud, BottlePanel, BOTTLE_SVG, dress, howItWent, lower, esc, art } from '../bottle-ui.js';
import { SEA_PLACES, seaPicture } from '../bottle-places.js';

const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _n = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
const SAND = new THREE.Color('#d8c8a2'), FOAM = new THREE.Color('#dff6f4'), GOLD = new THREE.Color('#ffe2a0'), INK = new THREE.Color('#1a1428');
const NOTHING = ['Sand', 'More sand', 'A pebble. And sand', 'A crab, not amused', 'Somebody lost a hook', 'Good sand, but only sand', 'An old shell, nobody home', 'Still sand', 'A very surprised worm'];
const SHORT = ['Under 1', '1 to 3', 'Over 3'];
const pick = (L, i) => L[((i % L.length) + L.length) % L.length];

// ---------------------------------------------------------------- what is always there: the line on the title screen, the word at sea
class BottleWorld {
  constructor(play) {
    this.play = play; const G = (this.game = play.game); dress();
    this.post = BottlePost.of(play); this.sea = new BottleSea(G); this.dirty = true; this.t = 0; this.told = new Set(); this.wasOut = false;
    this.strip = document.createElement('button'); this.strip.className = 'bottle-strip hidden';
    const row = document.querySelector('.sea-row') || document.getElementById('guideBtn'); if (row) row.before(this.strip);
    this.strip.onclick = () => { this.strip.blur(); const w = this.post.waiting(), n = this.post.news(); if (w) { if (n) this.post.heard(n); play.fromTitle('bottle', { m: 'find', k: w.k }); } else play.fromTitle('bottle'); };
    const name = document.getElementById('turtleName'); if (name) name.addEventListener('input', () => { this.dirty = true; });
    G.home.on('bottle.', () => { this.dirty = true; });
  }
  refresh() {
    const { post, play, game: G } = this, w = post.waiting(), n = post.news(), S = this.strip;
    const h = n && howItWent(n), html = w ? `<b>A bottle from ${esc(w.by)}</b><small>${h ? `${esc(h.head)}, and left you this` : esc(w.area)}</small>|Go and look` : n ? `<b>${esc(h.head)}</b><small>${esc(h.bet)}</small>|How it went` : '';
    if (html !== this.html) { this.html = html; S.classList.toggle('hidden', !html); const [a, b] = html.split('|'); if (html) S.innerHTML = `${BOTTLE_SVG}<span>${a}</span><em>${b}</em>`; if (G.ui.fitTitle) G.ui.fitTitle(); }
    play.badge('bottle', w ? `From ${w.by}` : n ? 'Found' : '');
    // out at sea a word is enough, and once is enough
    const out = G.today.inOuting && !play.on && !play.busy;
    if (out && G.home.ready) {
      const say = (id, text) => { if (this.told.has(id)) return; this.told.add(id); G.ui.toast(text, 'gold', true); if (G.audio.ready) G.audio.chime(); };
      if (w) say(w.id, `A bottle from ${w.by} is out here. T, then Bottle`);
      if (n && !this.told.has('r' + n.id)) {
        this.told.add('r' + n.id); const h = howItWent(n), A = G.audio, o = G.coop.partner; if (n.put === 'burp') { Bottle.prototype.belch.call(this); if (o) G.particles.bubbles.burst(o.pos, 26, 3, 1.8, 0.3, undefined, 1.6); } else if (A.ready) A.chime();
        G.ui.banner(n.put === 'burp' ? `${n.by} got your burp` : `${n.by} found it`, `In ${h.head.split(' in ').pop()}${h.tail}. ${h.bet}`, 6500);
      }
    }
  }
  update(dt) {
    const { play, game: G } = this, c = play.cur; this.t -= dt;
    if (this.dirty || this.t <= 0) { this.t = 1.5; this.dirty = false; if (G.home.ready) { this.post.sign(); this.refresh(); } }
    if (c instanceof Bottle) c.later(dt);
    const B = G.bottlePanel; if (B && B.on && (play.busy || (G.state === 'play') !== !!B.atSea)) B.close(true); // (the other one has called them to a game, or the sea has begun)
  }
}

export class Bottle {
  static World = BottleWorld;
  static meta = {
    id: 'bottle', name: 'A bottle', tab: 'Bottle', short: 'Hide a line and a gift in the sea', own: true, place: true,
    line: '',
    solo: 'Hide it well, or find the one that is waiting',
    keys: '<b>E</b> tuck it into the sand',
  };
  static asks(play, go) { return BottlePanel.of(play).open(go); }

  constructor(play) {
    this.play = play;
    const G = (this.game = play.game), S = G.scene;
    this.post = BottlePost.of(play); this.sea = play.worlds.bottle ? play.worlds.bottle.sea : new BottleSea(G);
    this.things = [new BottleThing(S), new BottleThing(S), new BottleThing(S)]; this.b = this.things[0];
    this.work = new SandWork(S, G.terrain.mat); this.ring = new SpotRing(S); this.glint = new Glint(S); this.bubble = new BigBubble(S);
    this.ducks = new Ducks(S, (G.treasures.shape.duck || G.treasures.shape.glass_sea)[0], T.ducks);
    this.hud = new BottleHud(play);
    this.spot = new THREE.Vector3(); this.aim = new THREE.Vector3(); this.normal = new THREE.Vector3(0, 1, 0); this.lay = new THREE.Vector3(0, 1, 0); this.neck = new THREE.Vector3(); this.stand = new THREE.Vector3();
    this.lens = { pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 48, follow: 6, lambda: 6 };
    this.corks = this.things.map(() => ({ on: false, p: new THREE.Vector3(), v: new THREE.Vector3(), a: 0 }));
    this.extra = null; this.extras = new Map(); // (the gift or the hat of this round, made in the dark and kept)
    this.canvas = document.createElement('canvas'); this.canvas.width = 480; this.canvas.height = 300;
    this.sway = { x: 0, z: 0, dx: 0, dz: 0, vx: 0, vz: 0 }; this.r = Math.random;
  }

  // ---------------------------------------------------------------- before a round
  setup() {
    const { play, game: G, post } = this, P = play.P, m = Bottle.meta; let x = play.x;
    this.clear(); this.ownKeys = true; this.r = play.random(3);
    if (!x) { const w = post.waiting(); x = w ? { m: 'find', k: w.k } : { m: 'sea' }; }
    this.letter = null; this.res = null; this.pic = null; this.said = 0; this.holes = 0; this.passed = 0; this.was = 0; this.close = false; this.t0 = 0; this.sec = 0; this.k = 0; this.lostT = 0; this.digT = 0; this.u = 0; this.st = '';
    if (x.m === 'find') { const b = post.bottle(x.k); if (b) { this.letter = b; this.t0 = post.tried(b.id); } else x = { m: 'sea', gone: true }; }
    this.mode = x.m === 'hide' ? 'hide' : 'find'; this.fromSea = x.m === 'sea';
    if (this.mode === 'hide') {
      const who = post.other(); this.x = x; this.st = 'carry'; this.who = who;
      m.name = who ? `A bottle for ${who}` : 'A bottle to hide'; m.solo = 'Hide it near something worth a picture'; m.keys = '<b>E</b> tuck it into the sand'; m.hold = 1.1;
      this.b.reset(); this.okay = null; this.checkT = 0; for (const k in this.sway) this.sway[k] = 0;
      return;
    }
    if (this.fromSea) {
      const i = x.i ?? post.daily(SEA_PLACES.length), S = SEA_PLACES[i]; this.place = S;
      this.letter = { by: S.by, line: S.line, put: 'gift', item: null, at: S.at, yaw: S.yaw ?? i * 1.7, area: S.area, sea: true, id: 'sea' + i };
      this.pic = seaPicture(S.id); this.hud.picture(this.pic);
    } else { this.hud.picture(null); const b = this.letter; post.picture(b, (u) => { if (this.letter === b) { this.pic = u; this.hud.picture(u); } }); }
    const L = this.letter;
    // (the sea's own starts from the same place for both of them, all day: their times can be compared)
    const r = this.fromSea ? mulberry32(hash(dayNumber(post.today()) * 31 + 7)) : play.random(1);
    m.name = this.fromSea ? "The sea's own bottle" : `A bottle from ${L.by}`; m.solo = L.area; m.keys = '<b>Q</b> look closer <b>E</b> dig'; m.hold = 0.6;
    const X = L.at[0], Z = L.at[L.at.length - 1]; this.spot.set(X, this.sea.sand(X, Z), Z); this.sea.facing(X, Z, this.lay); this.yaw = L.yaw || 0;
    const s = this.sea.start(this.spot, r); P.placeAt(s.pos, s.yaw, 'swim');
    if (!L.item && (L.put === 'gift' || !L.put)) L.item = G.treasures.roll(play.random(77)());
    if (L.put === 'gift' && !G.treasures.def(L.item)) L.item = 'glass_sea';
    this.b.reset(); this.lie(); this.st = 'look';
    // what comes out of it, made now, while it is dark
    const id = L.put === 'hat' ? 'hat:' + (G.hats.def(L.item) ? L.item : 'cone') : L.put === 'gift' ? L.item : null;
    if (id && !this.extras.has(id)) { const o = id.startsWith('hat:') ? G.hats.make(id.slice(4)) : G.treasures.make(id); o.visible = false; G.scene.add(o); this.extras.set(id, o); }
    this.extra = id ? this.extras.get(id) : null;
  }
  // in the sand, with no more of it to be seen than the neck
  lie(sink = 1, lean = 0.46) { _v.copy(this.spot); _v.y += lerp(0.2, -0.98, sink); this.b.put(_v, this.yaw, lean * sink); this.work.pile(this.spot, 0.55 * sink, this.lay); this.tip(); }
  tip(b = this.b, out = this.neck) { return out.set(0, LENGTH * 0.94 * (b.group.scale.y / LENGTH), 0).applyQuaternion(b.group.quaternion).add(b.group.position); }

  start() { if (this.mode === 'find') { this.hud.warmth(0); this.hud.showClue(true, this.letter.area); } }

  // ---------------------------------------------------------------- every frame
  update(dt, t) {
    this.dt = dt; this.clockT = t;
    if (this.mode === 'hide') this.hiding(dt, t); else this.finding(dt, t);
    this.flyCorks(dt);
    if (this.cutT > 0) { this.cutT -= dt; this.game.atmos.grade.cut = 2; } // (after a cut the eye takes the light as it is)
    if (this.st === 'end') this.after(dt);
  }
  // once she has moved: what she carries, and who must not be in the picture (called by the world, after everybody has been placed)
  later(dt) {
    const P = this.play.P, o = this.game.coop.partner;
    if (this.mode === 'hide' && this.st === 'carry') {
      // upright on her shell, like a glass on a waiter's tray: it leans behind every turn and dash, and never quite falls
      const S = P.model.shell, g = S.geometry, W = this.sway, b = this.b.group; if (!g.boundingBox) g.computeBoundingBox(); const B = g.boundingBox;
      _v.set(0, B.max.y * 0.985, lerp(B.min.z, B.max.z, 0.47)); S.localToWorld(_v); S.getWorldQuaternion(_q); _n.copy(_up).applyQuaternion(_q);
      const h = Math.max(dt, 1 / 240); for (const k of ['x', 'z']) { const push = clamp((P.vel[k] - W['v' + k]) / h, -14, 14); W['v' + k] = P.vel[k]; W['d' + k] += (-46 * W[k] - 3.4 * W['d' + k] - push * 1.5) * Math.min(dt, 0.04); W[k] = clamp(W[k] + W['d' + k] * Math.min(dt, 0.04), -0.55, 0.55); }
      _n.x += W.x; _n.z += W.z; b.position.copy(_v); b.quaternion.setFromUnitVectors(_up, _n.normalize()).multiply(_q.setFromAxisAngle(_up, P.yaw + 0.7)); b.visible = true;
    }
    if (this.st === 'photo') { if (o && o.model) o.model.group.visible = false; this.b.hide(); this.work.heap.visible = false; }
  }
  near(P) { return P.pos.y - this.aim.y < T.low + P.size * 0.2; }
  aimSpot(P) { const d = P.size * 0.62 + 0.45; this.aim.set(P.pos.x + Math.sin(P.yaw) * d, 0, P.pos.z + Math.cos(P.yaw) * d); this.aim.y = this.sea.sand(this.aim.x, this.aim.z); }
  tapped(...k) { return this.game.input.tap(...k); }

  // ---------------------------------------------------------------- hiding it
  hiding(dt, t) {
    const { play, hud, game: G } = this, P = play.P, A = G.audio;
    if (this.st === 'carry') {
      this.aimSpot(P); const low = this.near(P);
      if (low) {
        this.checkT -= dt; if (this.checkT <= 0) { this.checkT = 0.1; this.okay = this.sea.check(this.aim); this.sea.facing(this.aim.x, this.aim.z, this.normal); }
        const c = this.okay; _v.copy(this.aim); _v.y += 0.07; this.ring.show(_v, c.ok, this.normal, dt);
        if (t > -3) play.keyHint(c.ok ? `<b>E</b> Tuck it in &nbsp;·&nbsp; ${c.word}` : c.word.charAt(0).toUpperCase() + c.word.slice(1));
        if (c.ok && this.ringing !== c.mark) { this.ringing = c.mark; if (A.ready && t > 0) A.pluck(A.now, 783.99, 0.1); } else if (!c.ok) this.ringing = null;
      } else { this.ring.hide(); if (t > 0) play.keyHint(t < 14 ? 'Somewhere they would know again, down on the sand' : ''); }
      if (t >= 0 && this.tapped('KeyE', 'Mouse0')) {
        if (!low) play.say('Down on the sand', 'bad', 900);
        else if (!this.okay.ok) { play.say(this.okay.word.charAt(0).toUpperCase() + this.okay.word.slice(1), 'bad', 1100); if (A.ready) A.thud(0.4); } else this.tuck();
      }
    } else if (this.st === 'tuck') this.tucking(dt);
    else if (this.st === 'photo') this.photo(dt);
    else if (this.st === 'bet') this.betting(dt);
  }
  tuck() {
    const { play, game: G } = this, P = play.P, m = this.okay.mark;
    this.st = 'tuck'; this.u = 0; this.puffT = 0; this.spot.copy(this.aim); this.yaw = P.yaw + 0.7; this.sea.facing(this.spot.x, this.spot.z, this.lay); this.mark = { ...m };
    this.ring.hide(); play.keyHint(''); P.control = false; P.auto = { forward: false }; P.digging = true;
    this.from = { p: this.b.group.position.clone(), q: this.b.group.quaternion.clone() };
    const f = 1.05 + P.size * 0.85; this.face = P.yaw; this.stand.set(this.spot.x - Math.sin(P.yaw) * f, this.spot.y + 0.75 + P.size * 0.2, this.spot.z - Math.cos(P.yaw) * f);
    this.closeUp(3.9, 0.95, 0.5);
    if (G.audio.ready) G.audio.flump(0.4);
  }
  // a low lens beside the spot, from wherever there is a clear view of it
  closeUp(d, h, lookUp, base = null) {
    const P = this.play.P, L = this.lens, back = Math.atan2(P.pos.x - this.spot.x, P.pos.z - this.spot.z), green = this.sea.growth(this.spot); let best = -1e9;
    _w.copy(this.spot); _w.y += 0.6;
    for (const o of base || [1.25, -1.25, 1.7, -1.7, 0.85, -0.85, 2.3, -2.3, 3.1]) {
      const a = back + o; _v.set(this.spot.x + Math.sin(a) * d, 0, this.spot.z + Math.cos(a) * d); _v.y = this.sea.sand(_v.x, _v.z) + h;
      const hid = this.sea.behind(_v, _w, green) + this.sea.behind(_v, _n.copy(this.stand), green), s = (this.sea.sees(_v, _w, 0.25) ? 4 : 0) + (this.sea.sees(_v, _n, 0.35) ? 2 : 0) - Math.min(3, hid * 0.8) - (this.sea.rock(_v.x, _v.z) > _v.y - 0.5 ? 4 : 0) - Math.abs(Math.abs(o) - 1.3) * 0.5;
      if (s > best) { best = s; L.pos.copy(_v); }
    }
    L.look.copy(this.spot); L.look.y += lookUp; L.fov = 46; L.follow = 5; L.lambda = 7; this.game.rig.override = L;
  }
  puff(p, n = 7, k = 1) { const S = this.game.particles.sand; for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, s = (0.8 + Math.random() * 1.9) * k; S.spawn(p.x + Math.cos(a) * 0.25, p.y + 0.12, p.z + Math.sin(a) * 0.25, Math.cos(a) * s, 1.3 + Math.random() * 2.2 * k, Math.sin(a) * s, 0.7 + Math.random() * 0.8, 0.1 + Math.random() * 0.16, SAND); } }
  hover(dt, y = 1.5) {
    const P = this.play.P; P.vel.multiplyScalar(Math.exp(-6 * dt)); const want = this.spot.y + y * Math.max(1, P.size * 0.55); P.vel.y += (want - P.pos.y) * 5 * dt;
    P.aimPitch = damp(P.aimPitch, -0.22, 4, dt); P.pitch = damp(P.pitch, -0.12, 4, dt); P.roll = damp(P.roll, 0, 5, dt);
  }
  tucking(dt) {
    const G = this.game, A = G.audio, P = this.play.P; this.u += dt; const u = this.u, d = 1.75, hop = 0.6;
    this.watch(dt, this.spot.y);
    // off the shell, over her head, upright on the spot, and down into it with a wriggle
    _v.copy(this.spot); _v.y += 0.25;
    if (u < hop) { const k = smoothstep(0, hop, u); this.b.put(_v, this.yaw, 0.46); _w.copy(this.b.group.position); this.b.group.position.lerpVectors(this.from.p, _w, k); this.b.group.position.y += Math.sin(k * Math.PI) * 0.75; _q.copy(this.b.group.quaternion); this.b.group.quaternion.slerpQuaternions(this.from.q, _q, k); }
    else {
      const k = clamp((u - hop) / (d - hop), 0, 1), deep = 1 - (1 - k) ** 2, shake = (1 - k) * 0.12;
      _v.copy(this.spot); _v.y += lerp(0.25, -0.98, deep); _v.x += Math.sin(u * 31) * shake * 0.4; this.b.put(_v, this.yaw + Math.sin(u * 23) * shake * 2, 0.46 + Math.sin(u * 27) * shake); this.work.pile(this.spot, 0.55 * smoothstep(0.1, 1, k), this.lay);
    }
    this.puffT -= dt;
    if (u > hop && u < d && this.puffT <= 0) { this.puffT = 0.13; this.puff(this.spot, 6, 0.8); if (A.ready && (this.dn = (this.dn || 0) + 1) % 2) A.dig(); }
    // the last of the sand comes down on it, and the glass winks once
    if (u >= d) {
      P.digging = false;
      if (this.puffT <= 0 && u < T.tuck - 0.5) { this.puffT = 0.05; const a = Math.random() * 6.28, r = Math.random() * 0.6; G.particles.sand.spawn(this.spot.x + Math.cos(a) * r, this.spot.y + 0.8 + Math.random() * 0.5, this.spot.z + Math.sin(a) * r, 0, -0.1, 0, 0.8, 0.045 + Math.random() * 0.05, SAND); }
      const w = u - d - 0.55; this.tip(); this.glint.show(this.neck, w > 0 && w < 0.7 ? Math.sin((w / 0.7) * Math.PI) : 0, 0.8);
      if (w > 0 && !this.winked) { this.winked = true; if (A.ready) { A.pluck(A.now, 1567.98, 0.12); A.pluck(A.now + 0.09, 2093, 0.08); } }
    }
    if (u >= T.tuck) this.setUp();
  }
  // the picture: from a few steps back, with nobody in it
  setUp() {
    const { play, game: G } = this, P = play.P;
    this.st = 'photo'; this.shots = this.sea.shots(this.spot, this.mark, P.yaw); this.i = 0; this.glint.hide(); P.visible = false; this.point(0);
    this.hud.finder.classList.add('show'); this.settleT = 0.5; this.keep = false; if (G.audio.ready) G.audio.pluck(G.audio.now, 880, 0.12);
    play.keyHint(`<b>E</b> Keep this one${this.shots.length > 1 ? ' &nbsp; <b>Q</b> Another angle' : ''}`);
  }
  point(i) {
    const s = this.shots[i], L = this.lens, R = this.game.rig; L.pos.copy(s.pos); L.look.copy(s.look); L.fov = s.fov; L.follow = 20; L.lambda = 60;
    R.override = L; R.blend = 1; R.pos.copy(L.pos); R.look.copy(L.look); R.fov = L.fov; this.cutT = 0.14;
  }
  photo(dt) {
    const A = this.game.audio, P = this.play.P; P.visible = false; this.hover(dt); this.settleT -= dt; this.game.rig.blend = 1;
    if (this.keep) return; // (waiting for the frame to be drawn: framed)
    if (this.tapped('KeyQ') && this.shots.length > 1) { this.i = (this.i + 1) % this.shots.length; this.point(this.i); this.settleT = 0.4; if (A.ready) A.noiseHit(A.now, 0.05, 'highpass', 2600, 1800, 0.16); }
    if (this.settleT <= 0 && this.tapped('KeyE', 'Mouse0', 'Enter')) this.keep = true;
  }
  // (the world calls this right after a frame has been drawn: only then does the canvas hold a picture)
  framed() {
    if (this.st !== 'photo' || !this.keep) return;
    this.keep = false; this.pic = this.grab(); this.taken = this.shots[this.i];
    const { play, hud, game: G } = this, P = play.P, R = G.rig, A = G.audio;
    hud.shutter(); if (A.ready) { A.noiseHit(A.now, 0.05, 'highpass', 3200, 2400, 0.4); A.noiseHit(A.now + 0.11, 0.07, 'highpass', 2200, 1500, 0.3); }
    hud.finder.classList.remove('show'); hud.picture(this.pic); hud.showClue(true, this.sea.area(this.spot.x, this.spot.z), 'All they get to see'); hud.keepsake();
    P.visible = true; R.override = null; R.blend = 0; R.snap(P); this.cutT = 0.14; this.lie();
    this.st = 'bet'; this.u = 0; this.chosen = null; play.keyHint(''); setTimeout(() => { if (this.st === 'bet') hud.askBet(true, this.who); }, 420);
  }
  grab() {
    const src = this.game.renderer.domElement, x = this.canvas.getContext('2d', { willReadFrequently: true });
    // (the frame on the screen is eight tenths of the window high, and sixteen to ten)
    const h = Math.min(src.height * 0.8, src.width / 1.6), w = h * 1.6; x.drawImage(src, (src.width - w) / 2, (src.height - h) / 2, w, h, 0, 0, 480, 300);
    // deep water and late light make a murky print: stretched a little, never past what is there
    const D = x.getImageData(0, 0, 480, 300), d = D.data, H = new Uint32Array(256); for (let i = 0; i < d.length; i += 16) H[(d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11) | 0]++;
    const n = d.length / 16; let lo = 0, hi = 255, s = 0; while (lo < 200 && (s += H[lo]) < n * 0.01) lo++; s = 0; while (hi > lo + 1 && (s += H[hi]) < n * 0.01) hi--;
    lo = Math.min(lo, 70) * 0.55; const k = clamp(208 / Math.max(1, hi - lo), 1, 2.4);
    if (k > 1.04 || lo > 8) { for (let i = 0; i < d.length; i += 4) { d[i] = (d[i] - lo) * k + 6; d[i + 1] = (d[i + 1] - lo) * k + 6; d[i + 2] = (d[i + 2] - lo) * k + 6; } x.putImageData(D, 0, 0); }
    let u = '', q = 0.84; do { u = this.canvas.toDataURL('image/jpeg', q); q -= 0.07; } while (u.length > T.picKB * 1024 && q > 0.2);
    return u;
  }
  betting(dt) {
    const { play, hud, game: G } = this, P = play.P, A = G.audio; this.u += dt; this.hover(dt, 1.7);
    if (this.chosen == null) {
      if (this.u < 0.5) return;
      const i = this.tapped('Digit1', 'Numpad1') ? 0 : this.tapped('Digit2', 'Numpad2') ? 1 : this.tapped('Digit3', 'Numpad3') ? 2 : -1; if (i < 0) return;
      this.chosen = i; this.u = 0; if (A.ready) [0, 4, 7].slice(0, i + 1).forEach((k, j) => A.pluck(A.now + j * 0.07, 523.25 * 2 ** (k / 12), 0.2));
      hud.bet.querySelectorAll('.bb-row div').forEach((d, j) => { d.style.opacity = j === i ? 1 : 0.25; });
      const S = this.spot, r2 = (v) => Math.round(v * 100) / 100;
      this.sent = this.post.hide({ line: this.x.line, put: this.x.put, item: this.x.item || null, at: [r2(S.x), r2(S.y), r2(S.z)], yaw: r2(wrapAngle(this.yaw)), area: this.sea.area(S.x, S.z), mark: this.mark.name, bet: i }, this.pic);
    } else if (this.u > 0.7) { hud.askBet(false); hud.showClue(false); this.st = 'end'; P.control = true; play.finish({ win: null }); }
  }

  // ---------------------------------------------------------------- finding it
  finding(dt, t) {
    const { play, hud, game: G } = this, P = play.P, A = G.audio;
    if (this.st === 'look' || this.st === 'dig') {
      this.sec = this.t0 + Math.max(0, t); hud.time(clock(this.sec));
      hud.look(t > 0 && G.input.down('KeyQ')); this.warm(dt, t); this.wink(dt); this.help(dt, t);
    }
    if (this.st === 'look') {
      this.aimSpot(P); const low = this.near(P);
      play.keyHint(t > 0 && low && (t < 40 || this.k > 1) ? '<b>E</b> Dig' : '');
      if (t >= 0 && this.tapped('KeyE', 'Mouse0')) {
        if (!low) play.say('Down on the sand', 'bad', 900);
        else if (this.sea.rock(this.aim.x, this.aim.z) > this.aim.y + 0.05) { play.say('Rock', 'bad', 700); if (A.ready) { A.tone(A.now, 'triangle', 740, 620, 0.06, 0.25); A.thud(0.3); } } else { this.st = 'dig'; this.digT = 0; this.puffT = 0; P.control = false; P.auto = { forward: false }; P.digging = true; play.keyHint(''); }
      }
    } else if (this.st === 'dig') this.digging(dt);
    else if (this.st === 'open') this.opening(dt);
  }
  warm(dt, t) {
    const { play } = this, P = play.P, A = this.game.audio, d = Math.hypot(P.pos.x - this.spot.x, P.pos.z - this.spot.z); this.far = d;
    // (a little further out than in, or it would flicker on the line)
    let k = 0; for (let i = 0; i < 3; i++) if (d < T.warm[i] * (this.k > i ? 1.08 : 1)) k = i + 1;
    if (k !== this.k && t > 0) {
      const up = k > this.k; this.k = k; this.hud.warmth(k); play.say(up ? ['', 'Warm', 'Warmer', 'Hot'][k] : 'Colder', up ? 'good' : 'bad', 900);
      if (A.ready) (up ? [0, 4, 7, 12].slice(0, k + 1) : [5, 0]).forEach((s, i) => A.pluck(A.now + i * 0.08, 392 * 2 ** (s / 12), 0.2));
    } else if (t <= 0) this.k = k;
    this.lostT -= dt; if (d > T.lost && this.lostT <= 0 && t > 4) { this.lostT = 12; play.say('Colder and colder', 'bad', 1300); }
    if (d < T.over[0]) this.close = true; else if (d > T.over[1] && this.close) { this.close = false; this.passed++; }
  }
  wink(dt) {
    // light on the neck of the bottle: now and then, for those who come near
    const P = this.play.P, d = P.pos.distanceTo(this.spot); this.winkT = (this.winkT || 0) + dt; const w = this.winkT % 1.7; this.tip();
    this.glint.show(this.neck, d < T.glint && w < 0.55 ? Math.sin((w / 0.55) * Math.PI) * smoothstep(T.glint, T.glint - 4, d) * 0.9 : 0, 0.75);
  }
  help(dt, t) {
    const { play, game: G } = this, s = this.sec;
    if (s > T.bubbles && t > 2) {
      if (!this.said) { this.said = 1; play.say('It has started to bubble', 'good', 2200); if (G.audio.ready) for (let i = 0; i < 4; i++) G.audio.bubble(G.audio.now + i * 0.13, 0.25); }
      this.bubT = (this.bubT || 0) - dt;
      if (this.bubT <= 0) { this.bubT = 0.09 + Math.random() * 0.07; const D = -this.spot.y; G.particles.bubbles.spawn(this.neck.x + (Math.random() - 0.5) * 0.12, this.neck.y + 0.05, this.neck.z + (Math.random() - 0.5) * 0.12, 0, 1.2, 0, Math.min(9, 1.5 + D * 0.42), 0.13 + Math.random() * 0.14, FOAM); }
    }
    if (s > T.mercy && t > 2) { _v.copy(this.spot); _v.y += 1; play.pin(0, _v, 'About here', '#ffd98a'); }
  }
  digging(dt) {
    const { play, game: G } = this, P = play.P, A = G.audio; this.digT += dt; this.puffT -= dt;
    P.vel.multiplyScalar(Math.exp(-7 * dt)); P.aimPitch = damp(P.aimPitch, -0.35, 6, dt); P.pitch = damp(P.pitch, -0.3, 6, dt);
    if (this.puffT <= 0) { this.puffT = 0.12; this.puff(this.aim, 7, 1); this.game.rig.shake(0.02); if (A.ready && (this.dn = (this.dn || 0) + 1) % 2) A.dig(); }
    if (this.digT < T.dig) return;
    this.holes++; P.digging = false; const d = Math.hypot(this.aim.x - this.spot.x, this.aim.z - this.spot.z);
    if (d < T.hit) { this.open(); return; }
    P.control = true; this.st = 'look'; _v.copy(this.aim); _v.y -= 0.02; this.work.hole(_v, 0.85 + this.r() * 0.25, this.r() * 6, this.sea.facing(_v.x, _v.z, _n));
    play.say(d < T.close ? (d < (T.hit + T.close) / 2 ? 'So close' : 'Close') : pick(NOTHING, this.nothing = (this.nothing ?? Math.floor(this.r() * 9)) + 1), d < T.close ? 'good' : 'bad', 1100);
    if (A.ready) A.flump(0.35);
  }

  // ---------------------------------------------------------------- opening it
  open() {
    const { play, hud, game: G } = this, P = play.P;
    this.st = 'open'; this.u = 0; this.ph = 'rise'; this.puffT = 0; hud.showClue(false); play.keyHint(''); play.pin(0, null); this.glint.hide(); P.auto = { forward: false }; P.control = false;
    // face to face with it, a little way off
    const a = Math.atan2(P.pos.x - this.spot.x, P.pos.z - this.spot.z), d = 1.3 + P.size * 0.85; this.stand.set(this.spot.x + Math.sin(a) * d, this.spot.y + 0.95 + P.size * 0.18, this.spot.z + Math.cos(a) * d); this.face = a + Math.PI;
    this.closeUp(4.2 + P.size * 0.5, 1.45, 1.6, [1.35, -1.35, 1.75, -1.75, 0.95, -0.95, 2.2, -2.2]); const L = this.lens; _v.copy(this.stand).sub(this.spot).multiplyScalar(0.42); L.look.x += _v.x; L.look.z += _v.z; L.follow = 3.2; L.lambda = 3.5; L.fov = 50;
    if (G.audio.ready) G.audio.swell();
    this.nest = this.letter.put === 'nest' ? 0 : -1; this.lead = this.b;
  }
  // she keeps her place and watches it
  watch(dt, y) { const P = this.play.P; P.vel.x = damp(P.vel.x, (this.stand.x - P.pos.x) * 2.6, 6, dt); P.vel.y = damp(P.vel.y, (this.stand.y - P.pos.y) * 2.6, 6, dt); P.vel.z = damp(P.vel.z, (this.stand.z - P.pos.z) * 2.6, 6, dt); P.aimYaw = dampAngle(P.aimYaw, this.face, 5, dt); P.yaw = dampAngle(P.yaw, this.face, 4, dt); const p = clamp(Math.atan2(y - P.pos.y, 2.6), -0.5, 0.7); P.aimPitch = damp(P.aimPitch, p, 5, dt); P.pitch = damp(P.pitch, p * 0.4, 4, dt); P.roll = damp(P.roll, 0, 4, dt); }
  opening(dt) {
    const { play, hud, game: G } = this, A = G.audio, P = play.P, L = this.letter; this.u += dt; let u = this.u;
    if (this.ph !== 'put' || L.put !== 'burp') this.watch(dt, this.neck.y);
    const hang = (b, base, k = 1) => { _v.copy(this.spot); _v.y += base + 0.05 * Math.sin(G.time * 1.9); b.put(_v, this.yaw, 0.07 * Math.sin(G.time * 1.4) * k, G.time * 0.7); this.tip(b); };
    if (this.ph === 'rise') {
      const k = smoothstep(0, 1, u / T.rise), up = 1 - (1 - k) ** 3; this.lie(1 - up, 0.46); this.b.group.position.y = this.spot.y + lerp(-0.98, 0.62, up); this.b.group.position.x += Math.sin(u * 40) * 0.03 * (1 - k); this.work.pile(this.spot, 0.55 * (1 - k), this.lay); this.tip();
      this.puffT -= dt; if (this.puffT <= 0) { this.puffT = 0.08; this.puff(k < 0.4 ? this.spot : this.b.group.position, k < 0.4 ? 8 : 3, k < 0.4 ? 1.1 : 0.4); if (A.ready && u < 0.5 && (this.dn = (this.dn || 0) + 1) % 2) A.dig(); }
      if (u >= T.rise) { this.ph = 'cork'; this.u = 0; this.wr = 0; }
      return;
    }
    if (this.ph === 'cork') {
      const b = this.lead, small = b.group.scale.y / LENGTH, wait = this.nest > 0 ? T.cork * 0.62 : T.cork; hang(b, this.nest > 0 ? 0.62 + this.nest * 0.62 : 0.62);
      // it trembles, stops, and thinks about it
      const k = clamp(u / wait, 0, 1), sh = k < 0.72 ? k * 0.09 : 0.012; b.cork.rotation.z = Math.sin(u * 52) * sh * 3; b.cork.position.y = 0.94 + (k < 0.72 ? k * 0.045 : 0.034); b.group.rotation.z += Math.sin(u * 47) * sh;
      const w = [0.12, 0.36, 0.58][this.wr]; if (w != null && k > w) { if (A.ready) A.wriggle(this.wr * 0.5 + (1 - small)); this.wr++; }
      if (u >= wait) this.pop();
      return;
    }
    if (this.ph === 'nest') { // out of the neck comes another bottle
      const k = smoothstep(0, 0.75, u), a = this.things[this.nest - 1], b = this.things[this.nest], base = 0.62 + (this.nest - 1) * 0.62; hang(b, base + lerp(0.25, 0.62, k)); b.group.scale.setScalar(LENGTH * this.size(this.nest) * lerp(0.25, 1, k));
      _v.copy(this.spot); _v.x += Math.cos(this.face) * k * 1.0 * (this.nest % 2 ? 1 : -1); _v.z -= Math.sin(this.face) * k * 1.0 * (this.nest % 2 ? 1 : -1); _v.y += lerp(base, 0.12, k * k); a.put(_v, this.yaw, k * 1.35);
      if (u > 0.8) { this.lead = b; this.ph = 'cork'; this.u = 0; this.wr = 0; }
      return;
    }
    if (this.ph !== 'put') hang(this.lead, this.nest > 0 ? 0.62 + this.nest * 0.62 : 0.62, 0.6);
    if (this.ph === 'paper') { // the roll slides out and comes up to the glass
      const b = this.lead, k = smoothstep(0.1, 0.85, u); b.paper.position.set(0.02 * (1 - k), 0.05 + k * 1.1, 0.03 * (1 - k)); b.paper.rotation.set(0.1 * (1 - k), 0.4 + k * 3, -0.08 + k * 0.5); b.paper.scale.setScalar(1 + k * 0.5);
      if (u > 0.92) { b.paper.visible = false; hud.unroll(L.line, L.by, this.nest > 0); if (A.ready) A.noiseHit(A.now, 0.5, 'bandpass', 2600, 900, 0.16, 0.8); this.ph = 'read'; this.u = 0; this.w = 0; this.done = 0; }
      return;
    }
    if (this.ph === 'read') {
      if (this.nest > 0 && u > 0.9 && !this.grown) { this.grown = true; hud.grow(); if (A.ready) A.pluck(A.now, 523.25, 0.12); }
      const from = this.nest > 0 ? 1.4 : 0.65; if (u > from) this.w += dt * T.write;
      const k = hud.write(this.w); if (k && A.ready && Math.random() < 0.8) A.noiseHit(A.now, 0.045, 'bandpass', 2300 + Math.random() * 1500, 1700, 0.05, 1.6);
      if (this.tapped('KeyE', 'Enter', 'Space', 'Mouse0') && u > 0.4) { if (!hud.written) { this.w = 1e4; hud.write(1e4); this.done = 0; } else if (this.done > 0.25) { this.next(); return; } }
      if (hud.written) { this.done += dt; if (this.done > 0.7) play.keyHint(`<b>E</b> ${this.nest > 0 ? 'So that was that' : 'What else is in there'}`); if (this.done > 11) this.next(); }
      return;
    }
    if (this.ph === 'put') this.putting(dt, u);
  }
  size(i) { return [1, 0.58, 0.34][i] || 1; }
  // the cork goes. This is the moment it counts as found, whatever happens to the window after it
  pop() {
    const { play, game: G } = this, A = G.audio, P = play.P, b = this.lead, i = this.things.indexOf(b), c = this.corks[i], L = this.letter, high = Math.max(0, this.nest);
    if (!this.res) this.settle();
    this.tip(b); b.cork.visible = true; c.on = true; c.thing = b; c.y = 0.98; c.v.set((Math.random() - 0.5) * 0.9, 9.5, (Math.random() - 0.5) * 0.9); c.p.set(0, 0.98, 0); c.t = 0;
    const s = b.group.scale.y / LENGTH; G.particles.bubbles.burst(this.neck, Math.round(34 * s) + 8, 2.4 * s + 0.6, 1.5, 0.13 * s + 0.04, FOAM, 2.2); G.particles.glow.burst(this.neck, Math.round(16 * s) + 4, 1.8, 1, 0.12, GOLD, 0.8); G.rig.shake(0.09 * s);
    if (A.ready) { const t = A.now, k = 1 + high * 0.6; A.tone(t, 'sine', 260 * k, 1150 * k, 0.085, 0.45 * s); A.noiseHit(t, 0.05, 'highpass', 1800, 1200, 0.4 * s); for (let j = 0; j < 5; j++) A.bubble(t + 0.09 + j * 0.06, 0.16); }
    P.vel.addScaledVector(_v.set(-Math.sin(this.face), 0.25, -Math.cos(this.face)), 3.4 * s); P.chomp = 0.6;
    if (this.nest >= 0 && this.nest < 2) { this.nest++; const n = this.things[this.nest]; n.reset(0.2); this.lens.look.lerp(_w.copy(this.neck), 0.4); this.lens.pos.lerp(this.neck, 0.15); this.lens.follow = 1.8; this.ph = 'nest'; } else this.ph = 'paper';
    this.u = 0;
  }
  settle() {
    const { post, play, game: G } = this, L = this.letter;
    this.found = true;
    if (this.fromSea) { this.res = { theirs: post.other() ? post.seaTime(post.other()) : null }; post.seaFound(this.sec); this.best = play.record('bottle', Math.round(this.sec), true); } else this.res = post.found(L, { sec: this.sec, over: this.passed, holes: this.holes });
    // (what the card will show as found is given here already: a window closed in the middle of the letter loses nothing)
    this.prize = L.put === 'gift' ? L.item : L.put === 'ducks' ? 'duck' : undefined;
    if (this.prize) G.treasures.give(this.prize, { once: `${play.seed}.${play.n}`, quiet: true });
    if (L.put === 'hat') G.hats.wear(G.coop.partner ? G.net.slot : 0, null); // (its place is on the head already: it only has to come down on it)
  }
  flyCorks(dt) {
    for (const c of this.corks) { if (!c.on) continue; c.t += dt; c.v.multiplyScalar(Math.exp(-2.6 * dt)); c.v.y += 1.1 * dt; c.p.addScaledVector(c.v, dt / LENGTH); const m = c.thing.cork; m.position.copy(c.p); m.rotation.set(c.t * 7, 0, c.t * 5); if (c.t < 0.9 && Math.random() < 0.6) { m.getWorldPosition(_v); this.game.particles.bubbles.spawn(_v.x, _v.y, _v.z, 0, 0.6, 0, 0.8, 0.05, FOAM); } if (c.t > 4) { c.on = false; m.visible = false; } }
  }

  // ---- what else is in there
  next() {
    const { play, hud, game: G } = this, L = this.letter; hud.putDown(); play.keyHint(''); this.ph = 'put'; this.u = 0; this.step = 0; this.sq = 0; if (G.audio.ready) G.audio.noiseHit(G.audio.now, 0.3, 'bandpass', 1200, 2600, 0.12, 0.8);
    this.kind = this.nest > 0 ? 'nest' : L.put || 'gift'; if (this.kind === 'ducks') { this.ducks.start(); this.lens.look.y += 0.9; this.lens.fov = 64; this.lens.follow = 1.6; }
  }
  putting(dt, u) {
    const { play, hud, game: G, letter: L } = this, A = G.audio, P = play.P, b = this.b, X = this.extra, k = this.kind, once = (n) => { if (this.step >= n) return false; this.step = n; return true; };
    const shake = (s) => { _v.copy(this.spot); _v.y += 0.62; _v.x += Math.sin(u * 44) * 0.05 * s; b.put(_v, this.yaw, Math.sin(u * 37) * 0.2 * s, G.time * 0.7); this.tip(b); }, by = this.fromSea ? 'From the sea' : `From ${L.by}`;
    if (k === 'gift') {
      shake(clamp(0.5 - u, 0, 0.5)); const q = smoothstep(0.3, 1.5, u); if (!X) { this.finale(); return; }
      if (u > 0.3) { X.visible = true; _w.copy(this.neck); _w.y += lerp(-0.1, 0.55, q) + 0.06 * Math.sin(G.time * 2); X.position.copy(_w); X.scale.setScalar(lerp(0.12, 1.2, q)); X.rotation.set(0.28, G.time * 1.1, 0.12); if (Math.random() < 0.5) G.particles.glow.spawn(_w.x + (Math.random() - 0.5) * 1.1, _w.y + Math.random() * 0.9, _w.z + (Math.random() - 0.5) * 1.1, 0, 0.3, 0, 0.9, 0.09, GOLD); }
      if (u > 0.3 && once(1) && A.ready) [60, 64, 67, 72, 76, 79].forEach((m, i) => A.pluck(A.now + i * 0.13, 440 * 2 ** ((m - 69) / 12), 0.2));
      if (u > 1.15 && once(2)) { const D = G.treasures.def(L.item); hud.gotIt(D.rare ? `${by}, and a rare one` : by, D.name); G.particles.glow.burst(_w, 26, 2, 1.3, 0.13, GOLD, 0.5); if (A.ready && D.rare) A.chime(); this.cheer(); }
      if (u > 3.6) this.finale();
    } else if (k === 'ink') {
      shake(clamp(u / 0.75, 0, 1) * (u < 0.85 ? 1 : 0));
      if (u > 0.05 && once(1) && A.ready) for (let i = 0; i < 6; i++) A.bubble(A.now + i * 0.11, 0.25);
      if (u > 0.85 && once(2)) { play.lens.throw('ink', T.ink); G.particles.bubbles.burst(this.neck, 26, 3, 1.4, 0.2, INK, 1.5); G.rig.shake(0.22); P.vel.addScaledVector(_v.set(-Math.sin(this.face), 0.4, -Math.cos(this.face)), 6); if (A.ready) { A.noiseHit(A.now, 0.42, 'lowpass', 2600, 240, 0.8, 1.1); A.squawk(0.5); } }
      if (u > 1.7 && once(3)) hud.gotIt(by, 'With love');
      if (u > 5.2) this.finale();
    } else if (k === 'hat') {
      shake(clamp(0.6 - u, 0, 0.6)); if (!X) { this.finale(); return; }
      const up = smoothstep(0.45, 1.3, u), over = smoothstep(1.55, 2.15, u), fall = clamp((u - 2.3) / 0.22, 0, 1), sz = P.size * 0.36;
      if (u > 0.45 && u < 2.52) { X.visible = true; _w.copy(this.neck); _w.y += up * 0.75; _v.copy(P.headPos); _v.y += lerp(1.25, 0.22, fall * fall) * P.size * 0.55; _w.lerp(_v, over); X.position.copy(_w); X.scale.setScalar(lerp(0.12, 1, up) * lerp(0.62, sz, over)); X.rotation.set(0, u * 6 * (1 - over), Math.sin(u * 9) * 0.2 * (1 - fall)); }
      if (u > 0.45 && once(1) && A.ready) { A.pop(0.7); A.whistle(0.5, 0.9); }
      if (u > 2.52 && once(2)) { X.visible = false; G.hats.wear(G.coop.partner ? G.net.slot : 0, G.hats.def(L.item) ? L.item : 'cone', L.by); if (A.ready) { A.flump(0.9); A.squawk(0.35); } P.vel.y -= 2.2; G.particles.bubbles.burst(P.headPos, 14, 1.4, 1, 0.08, FOAM, 0.8); }
      if (u > 2.9 && once(3)) hud.gotIt(by, 'Yours until tomorrow');
      if (u > 5) this.finale();
    } else if (k === 'ducks') {
      const n = this.ducks.next; shake(u < 3 ? 0.5 : 0);
      this.sq -= dt; const every = u < 1.3 ? 0.42 : u < 2.1 ? 0.12 : 0.052;
      if (u > 0.35 && n < T.ducks - 1 && this.sq <= 0) { this.sq = every; this.ducks.out(this.neck, this.r); if (A.ready && (n < 9 || n % 2)) this.squeak(0.8 + this.r() * 0.5, n < 4 ? 0.3 : 0.16); G.particles.bubbles.burst(this.neck, 3, 0.8, 0.8, 0.07, FOAM, 1); this.lastD = u; }
      if (n === T.ducks - 1 && u > this.lastD + 1.1 && once(1)) { this.ducks.out(this.neck, this.r); const d = this.ducks.d[n]; d.v.copy(P.headPos).sub(this.neck).multiplyScalar(1.9); d.v.y += 2.6; if (A.ready) { this.squeak(0.45, 0.5); A.pop(0.8); } this.bonk = 0; }
      this.ducks.update(dt, G.time, P.headPos, P.size * 0.17, (d) => { if (A.ready) this.squeak(d.s > 1 ? 0.5 : 1, 0.22); P.roll += (this.r() - 0.5) * 0.25; if (d.s > 1) { P.vel.y -= 1.2; G.rig.shake(0.05); } });
      if (this.step >= 1 && u > this.lastD + 2 && once(2)) hud.gotIt(by, 'A duck, and all of its friends');
      if (this.step >= 2 && u > this.lastD + 4.6) this.finale();
    } else if (k === 'burp') {
      // nothing. nothing. and then it has been in there a very long time
      const g = clamp((u - 0.5) / 0.8, 0, 1); shake(u < 1.35 ? g * 0.5 : u < 2.5 ? 0.9 * (2.5 - u) : 0); b.group.scale.set(LENGTH * (1 + 0.32 * g * (u < 1.35 ? 1 : Math.max(0, 1 - (u - 1.35) * 4))), LENGTH, LENGTH * (1 + 0.32 * g * (u < 1.35 ? 1 : Math.max(0, 1 - (u - 1.35) * 4))));
      if (u < 1.5) this.watch(dt, this.neck.y);
      if (u > 0.5 && once(1) && A.ready) for (let i = 0; i < 5; i++) A.bubble(A.now + 0.1 + i * 0.17, 0.14 + i * 0.03);
      if (u > 1.35 && once(2)) { this.belch(); G.rig.shake(0.3); }
      if (u > 1.35) {
        const q = smoothstep(0, 1.1, u - 1.35), away = Math.max(0, u - 2.7); _w.copy(this.neck).lerp(P.pos, smoothstep(0.1, 0.9, u - 1.35)); if (away > 0) { _w.copy(this.burst || _w); _w.y += away * 3.4 + away * away; } else (this.burst ||= new THREE.Vector3()).copy(_w);
        this.bubble.show(_w, lerp(0.15, P.size * 1.25, q) * (1 + 0.04 * Math.sin(u * 17)), clamp(3.9 - u, 0, 1) * 0.95); if (u < 2.3 && Math.random() < 0.7) G.particles.bubbles.burst(this.neck, 2, 2, 1.2, 0.14, FOAM, 1.4);
        if (u < 2.7) { P.vel.y = damp(P.vel.y, 1.9, 5, dt); if (!(P.spinT > 0)) P.spinT = 0.9; P.pitch = damp(P.pitch, 0.5 * Math.sin(u * 5), 5, dt); } else this.watch(dt, this.neck.y);
      }
      if (u > 2.75 && once(3)) { hud.gotIt(by, 'Excuse me'); if (A.ready) A.pop(0.9); }
      if (u > 5) this.finale();
    } else this.finale();
  }
  cheer() { const P = this.play.P; if (!(P.spinT > 0)) P.spinT = 0.9; }
  squeak(k, v) { const A = this.game.audio, t = A.now; A.tone(t, 'square', 720 * k, 1240 * k, 0.05, 0.1 * v); A.tone(t + 0.055, 'square', 1240 * k, 800 * k, 0.08, 0.09 * v); A.tone(t, 'sine', 1440 * k, 2300 * k, 0.09, 0.12 * v); }
  belch() {
    const A = this.game.audio; if (!A.ready) return; const t = A.now;
    for (let i = 0; i < 26; i++) { const f = 118 - i * 2.1 + Math.random() * 16 + (i > 18 ? (i - 18) * 7 : 0); A.tone(t + i * 0.047, 'sawtooth', f, f * 0.72, 0.062, 0.3 * (1 - i / 34)); }
    A.noiseHit(t, 1.2, 'lowpass', 520, 190, 0.5, 2.2); for (let i = 0; i < 9; i++) A.bubble(t + 0.2 + i * 0.12, 0.25);
  }
  finale() { if (this.st === 'end') return; this.st = 'end'; this.hud.gotIt('', ''); this.play.finish({ win: null }); }

  // ---------------------------------------------------------------- the card, and what can be done from it
  card() {
    const { play, post, hud } = this, who = post.other(), print = play.endCard.querySelector('.pe-print'), keys = [];
    if (this.pic) { print.style.backgroundImage = `url("${this.pic}")`; print.classList.add('has'); }
    this.letGo = true;
    if (this.mode === 'hide') {
      hud.endKeys('<span class="c"><kbd>C</kbd>copy a line to send them</span>');
      return { title: 'It is in the sand', sub: `Whenever ${who || 'the other one'} opens the game, it is waiting`, cells: [[SHORT[this.chosen ?? 1], 'minutes, you say']], again: false };
    }
    const L = this.letter, cells = [[clock(this.sec), 'to find it'], [this.holes, this.holes === 1 ? 'hole dug' : 'holes dug'], [String(this.passed), this.passed === 1 ? 'time over it' : 'times over it']];
    if (this.fromSea) {
      const B = this.best || {}, O = this.res && this.res.theirs;
      return { title: `Found in ${clock(this.sec)}`, sub: B.fresh ? (B.was != null ? 'Your quickest yet' : 'The first of many') : `Your quickest is ${clock(B.best)}`, cells, find: this.prize, again: false, foot: O != null ? `${who} took ${clock(O)} today` : who ? `${who} has not found today's yet` : 'Another one washes in tomorrow' };
    }
    const mine = this.res && this.res.win !== L.by; if (!post.out() && this.game.home.inRoom) keys.push(`<span><kbd>B</kbd>write one back</span>`);
    hud.endKeys(keys.join(''));
    return { title: `Found in ${clock(this.sec)}`, sub: `${L.by} said ${lower(BETS[L.bet] || BETS[1])}. ${mine ? 'The point is yours' : `A point for ${L.by}`}`, cells, find: this.prize, again: false, foot: `Between you two: ${post.tally()}` };
  }
  after() {
    const { play, game: G } = this, P = play.P; if (!play.cardUp) { if (this.mode === 'find') this.watch(this.dt, this.neck.y); return; }
    if (this.letGo) { this.letGo = false; G.rig.override = null; P.control = true; }
    if (BottlePanel.of(play).on || play.picking) return;
    if (this.mode === 'hide' && this.tapped('KeyC')) this.post.copyLine().then((ok) => { const q = this.hud.keys.querySelector('.c'); if (q) q.innerHTML = ok ? 'Copied, now paste it to them' : '<kbd>C</kbd>the browser would not copy it, try again'; if (ok && G.audio.ready) G.audio.pluck(G.audio.now, 987.77, 0.2); });
    if (this.mode === 'find' && !this.fromSea && this.tapped('KeyB') && this.game.home.inRoom) Bottle.asks(play, (y) => play.propose('bottle', y));
  }

  alone() { /* (it was always for one) */ }
  // everything put away, nothing left behind
  clear() {
    for (const [i, b] of this.things.entries()) b.reset(this.size(i)); for (const c of this.corks) c.on = false; this.work.clear(); this.ring.hide(); this.glint.hide(); this.bubble.hide(); this.ducks.hide(); for (const o of this.extras.values()) o.visible = false;
    this.hud.clear(); this.hud.bet.querySelectorAll('.bb-row div').forEach((d) => { d.style.opacity = 1; });
    this.keep = false; this.winked = false; this.grown = false; this.found = false; this.cutT = 0; this.ringing = null; this.nest = -1; this.burst = null; this.winkT = 0; this.bubT = 0; this.letGo = false; this.nothing = undefined; this.prize = undefined; this.best = null; this.lead = this.b;
  }
  stop() {
    const P = this.play.P, m = Bottle.meta;
    if (this.mode === 'find' && !this.fromSea && !this.found && this.letter && this.sec > 1) this.post.try(this.letter.id, this.sec);
    // (the hat was being carried through the air when they left: it is on the head all the same)
    if (this.found && this.letter && this.letter.put === 'hat' && !this.game.hats.on(this.game.coop.partner ? this.game.net.slot : 0)) this.game.hats.wear(this.game.coop.partner ? this.game.net.slot : 0, this.game.hats.def(this.letter.item) ? this.letter.item : 'cone', this.letter.by);
    this.clear(); this.st = ''; P.digging = false; P.auto = { forward: false }; P.visible = true; this.ownKeys = false; this.robotKeys(false);
    m.name = 'A bottle'; m.solo = 'Hide it well, or find the one that is waiting';
  }

  // ---------------------------------------------------------------- a player for the tests
  // It holds W, turns its head and presses the keys, like a hand would. window.__skill (0 to 1): how well it reads the picture
  robotKeys(on) { const K = this.game.input.keys; if (this.botOn && !on) for (const k of ['KeyW', 'KeyQ']) K.delete(k); this.botOn = on; }
  robot(dt) {
    const { play, game: G, sea } = this, P = play.P, I = G.input, R = Math.random, press = (k) => I.pressed.add(k);
    if (play.phase !== 'run') { this.robotKeys(false); return; }
    if (this.bot !== play.n) { this.bot = play.n; this.botT = 0; this.goal = null; this.waitT = 0.6 + R(); this.wander = 0; this.skill = window.__skill ?? 0.25 + R() * 0.7; this.sure = false; this.botWas = null; this.botK = 0; }
    this.botT += dt; this.waitT -= dt;
    const swim = (g, low) => {
      this.robotKeys(true); I.keys.add('KeyW'); const dx = g.x - P.pos.x, dz = g.z - P.pos.z, d = Math.hypot(dx, dz), yaw = Math.atan2(dx, dz); this.wander += dt * 0.7;
      let top = -99; for (const k of [2, 5, 9]) { const x = P.pos.x + Math.sin(P.yaw) * k, z = P.pos.z + Math.cos(P.yaw) * k; top = Math.max(top, sea.sand(x, z), Math.min(sea.rock(x, z), sea.sand(x, z) + 9)); }
      const want = low && d < 9 ? sea.sand(P.pos.x, P.pos.z) + 1.4 : top + 2.8; P.aimYaw += wrapAngle(yaw + 0.12 * Math.sin(this.wander * 2.1) * Math.min(1, d / 10) - P.aimYaw) * Math.min(1, dt * 4); P.aimPitch += (clamp((want - P.pos.y) * 0.28, -0.9, 0.9) - P.aimPitch) * Math.min(1, dt * 5);
      if (d > 45 && R() < dt * 0.5) press('ShiftLeft'); return d;
    };
    if (this.mode === 'hide') {
      if (this.st === 'carry') {
        if (!this.goal || this.botT > 40) {
          this.botT = 0; this.goal = null;
          for (let i = 0; i < 400 && !this.goal; i++) { const m = sea.marks[Math.floor(R() * sea.marks.length)], a = R() * 6.283, d = m.r + 1.5 + R() * 9; _v.set(m.x + Math.sin(a) * d, 0, m.z + Math.cos(a) * d); if (Math.hypot(_v.x - P.pos.x, _v.z - P.pos.z) < 130 && sea.check(_v).ok) this.goal = _v.clone(); }
        }
        if (this.goal && swim(this.goal, true) < 3.5) { I.keys.delete('KeyW'); if (this.near(P) && this.okay && this.okay.ok && R() < dt * 4) press('KeyE'); }
      } else { this.robotKeys(false); if (this.st === 'photo' && this.settleT < -0.5 && R() < dt * 2) press(R() < 0.35 ? 'KeyQ' : 'KeyE'); else if (this.st === 'bet' && this.u > 1 && R() < dt * 1.5) press(['Digit1', 'Digit2', 'Digit3'][Math.floor(R() * 3)]); }
      return;
    }
    if (this.st === 'look') {
      // It knows the place when it sees it: the better the eye, the further off. Until then it goes from rock to rock, and
      // turns round when the picture cools
      const eye = 9 + this.skill * 30; this.eyeT = (this.eyeT || 0) - dt;
      if (this.eyeT <= 0) { this.eyeT = 0.4; if (!this.sure && this.far < eye && (this.far < 11 || sea.sees(G.camera.position, _w.copy(this.spot).setY(this.spot.y + 1.2), 0.1)) && R() < 0.12 + this.skill * 0.4) { this.sure = true; this.goal = null; } }
      // (the thread of bubbles is seen from afar, and the mark after it from everywhere)
      if (!this.sure && ((this.sec > T.bubbles && this.far < 60) || this.sec > T.mercy)) { this.sure = true; this.goal = null; }
      if (!this.botWas) { this.botWas = [P.pos.clone()]; this.botIn = P.pos.clone(); this.botYaw = P.yaw; }
      if (this.k >= (this.botK || 0)) { if (this.k) this.botIn.copy(P.pos); } else if (!this.sure) this.goal = this.botIn.clone(); // colder: back to where it was warm
      this.botK = this.k;
      if (!this.goal || this.waitT < -26) {
        this.waitT = 0;
        if (this.sure) { const e = this.far < 12 ? 1.1 : 4.5 * (1.1 - this.skill); this.goal = new THREE.Vector3(this.spot.x + (R() - 0.5) * 2 * e, 0, this.spot.z + (R() - 0.5) * 2 * e); }
        else {
          // somewhere it has not been: ahead of where it began while the picture is cold, round about here once it is not
          const from = this.k ? P.pos : this.botWas[0], far = [150, 60, 32, 12][this.k]; let bs = 1e9; this.botWas.push(P.pos.clone());
          for (let i = 0; i < 80; i++) { const a = this.k ? R() * 6.283 : this.botYaw + (R() - 0.5) * 2.2, d = far * (0.3 + R() * 0.7), x = clamp(from.x + Math.sin(a) * d, -200, 200), z = clamp(from.z + Math.cos(a) * d, -740, -52); let near = 40, been = 1e9; for (const m of sea.marks) near = Math.min(near, Math.abs(Math.hypot(m.x - x, m.z - z) - m.r - 5)); for (const w of this.botWas) been = Math.min(been, Math.hypot(w.x - x, w.z - z)); const q = near + R() * 6 + Math.max(0, far * 0.4 - been) * 1.5 + Math.hypot(P.pos.x - x, P.pos.z - z) * 0.12; if (q < bs) { bs = q; this.goal = new THREE.Vector3(x, 0, z); } }
        }
      }
      const d = swim(this.goal, this.sure);
      if (d < 3 || (this.sure && Math.hypot(this.aim.x - this.goal.x, this.aim.z - this.goal.z) < 1.4)) { if (this.sure) { I.keys.delete('KeyW'); if (this.near(P)) { press('KeyE'); this.goal = null; } } else this.goal = null; }
    } else { this.robotKeys(false); if (this.st === 'open' && this.ph === 'read' && this.done > 1.4) press('KeyE'); }
  }
}
const _q = new THREE.Quaternion();
