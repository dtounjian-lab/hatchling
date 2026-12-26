// Hide and seek. One of them becomes a thing of the reef; the other has five taps to find out which.
//   a half    10 s at most to hide while the seeker holds her flippers over her eyes, 70 s to be found, the reveal, the
//             dark. Then the same the other way round. Longer hidden wins, and nerve pays: seconds for every light she
//             creeps to (always laid nearer the seeker), and for being swum right past
//   the clue  she giggles, and it comes up as bubbles: a few at 8 s, more and more often toward the end
//   whose word counts   the hider's window has the disguise (what, where, how it moves) and tells the other about it.
//             The seeker's window judges her taps. The lead keeps the halves. The rest follows from the clock
//   alone     three octopuses hide by the same rules, and the clock runs
import * as THREE from 'three';
import { HIDE as H } from '../tune.js';
import { Planter, Extras, Grown, Disguise, AimRing, Edge, Puffer, Blind } from '../hide-props.js';
import { clamp, damp, dampAngle, lerp, wrapAngle } from '../../core/util.js';
import { clearLine } from '../../world/colliders.js';
import { surfaceHeight } from '../../world/water.js';

const WAIT = 0, HIDING = 1, SEEK = 2, SHOW = 3, DARK = 4; // the parts of a half
const MODES = ['none', 'still', 'move', 'pop', 'off'];
const PEEK = ['No peeking', 'No peeking, it said', 'Only sand out there', 'And me', 'It is still only me', 'You could just count'];
const FAR = 1e4; // where a thing is that somebody has crawled under
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3();
const an = (w) => (/^[aeiou]/.test(w) ? 'an ' : 'a ') + w;
const cap = (w) => w[0].toUpperCase() + w.slice(1);
const CSS = `
.hide-veil { position: absolute; inset: 0; background: #020a0e; opacity: 0; pointer-events: none; transition: opacity 0.35s; }
.hide-veil.dim { opacity: 0.6; } .hide-veil.on { opacity: 1; }
.hide-shut { position: absolute; left: 50%; top: 40vh; transform: translate(-50%, -50%); text-align: center; opacity: 0; transition: opacity 0.25s; pointer-events: none; color: #fff; text-shadow: 0 2px 26px rgba(0,10,16,0.9); }
.hide-shut.on { opacity: 1; }
.hide-shut.peek b { opacity: 0; transition: none; }
.hide-shut.peek span { transform: translateY(96px); }
.hide-shut b { transition: opacity 0.3s; display: block; font: 400 124px/1 var(--display); font-variant-numeric: tabular-nums; }
.hide-shut span { display: block; margin-top: 8px; font-size: 19px; color: var(--ink); }
.hide-taps { position: absolute; left: 50%; top: 72px; transform: translateX(-50%); display: flex; align-items: center; gap: 9px; opacity: 0; transition: opacity 0.25s; pointer-events: none; }
.hide-taps.on { opacity: 1; }
.hide-taps i { width: 11px; height: 11px; border-radius: 50%; background: var(--moon); box-shadow: 0 0 10px rgba(255,226,160,0.55), 0 1px 4px rgba(0,20,30,0.6); transition: transform 0.3s, background 0.3s, box-shadow 0.3s; }
.hide-taps i.gone { background: transparent; box-shadow: inset 0 0 0 1.5px rgba(255,255,255,0.4); transform: scale(0.8); }
.hide-dot { position: absolute; left: 50%; top: 50%; width: 7px; height: 7px; margin: -4px; border-radius: 50%; border: 1px solid rgba(0,24,34,0.45); background: rgba(255,255,255,0.8); opacity: 0; transition: opacity 0.25s; pointer-events: none; }
.hide-dot.on { opacity: 0.75; }
.hide-watch { position: absolute; left: 50%; bottom: 128px; padding: 5px 16px 5px 12px; border-radius: 20px; background: rgba(2,24,32,0.42); transform: translateX(-50%); display: flex; align-items: center; gap: 12px; opacity: 0; transition: opacity 0.25s; pointer-events: none; color: #fff; font-size: 16px; white-space: nowrap; text-shadow: 0 1px 10px rgba(0,16,24,0.85); }
.hide-watch.on { opacity: 1; }
.hide-watch svg { width: 32px; height: 22px; overflow: visible; filter: drop-shadow(0 1px 6px rgba(0,20,30,0.7)); }
.hide-watch.hot { color: #ffc2a8; }
.hide-beat { position: absolute; inset: 0; pointer-events: none; opacity: 0; background: radial-gradient(ellipse at center, rgba(60,10,10,0) 52%, rgba(66,10,14,0.62) 100%); }
/* (a mark fades when the lens is near, and here the lens is always near) */
.play-pin.hide-you { opacity: 0.95 !important; }
.play-pin.hide-you span { font-size: 16px; font-weight: 600; text-shadow: 0 1px 3px rgba(0,16,24,0.9), 0 0 12px rgba(0,16,24,0.7); }
canvas.hide-dizzy { animation: hide-dizzy 1.5s ease-in-out; }
/* (scaled enough for its tilt, or the page behind it shows as a black wedge in a corner) */
@keyframes hide-dizzy { 0%, 100% { transform: none; } 14% { transform: scale(1.19) rotate(3.4deg) translate(-1%, 0.8%); } 36% { transform: scale(1.2) rotate(-3.7deg) translate(1%, -0.8%); } 58% { transform: scale(1.16) rotate(2.6deg) translate(-0.8%, 0.6%); } 80% { transform: scale(1.09) rotate(-1.3deg); } }
`;

export class HideSeek {
  static meta = {
    id: 'hide', name: 'Hide and seek', tab: 'Hide', short: 'Become a coral, hold still',
    line: 'Hide as a coral and try not to giggle. Seeking? Watch for bubbles',
    solo: 'Three octopuses are pretending to be coral. Watch for bubbles',
    keys: '<b>E</b> become a thing, or tap one',
    soloKeys: '<b>E</b> tap the one you suspect. Six taps',
    icon: '', hold: 0.7,
  };
  constructor(play) {
    this.play = play;
    const G = (this.game = play.game), S = G.scene;
    this.ownKeys = true; // (hearts and calls over a coral would give her away)
    this.plant = new Planter(G);
    this.ring = new Edge(S); this.ringR = 0;
    this.extras = new Extras(this.plant, S, 4); this.grown = new Grown(this.plant, S, H.at[0], H.at[1], H.radius);
    this.D = [new Disguise(this.plant, S, 'turtle', play.P.species)];
    for (let i = 0; i < H.octopi; i++) this.D.push(new Disguise(this.plant, S, 'octopus'));
    for (const d of this.D) d.onStep = () => this.stepped(d);
    this.aim = new AimRing(this.plant, S);
    this.lure = new AimRing(this.plant, S, 2.4, 1.15); this.dare = null;
    this.puffer = new Puffer(S);
    this.blind = new Blind(S, play.P.species, this.puffer);
    this.eye = { pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 62, follow: 9, lambda: 6 }; this.eyeClip = 1; // the seeker's lens
    this.lens = { pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 52, follow: 9, lambda: 7 };
    this.list = []; this.tapped = new Set();
    this.build();
  }
  build() {
    if (!document.getElementById('hide-css')) { const s = document.createElement('style'); s.id = 'hide-css'; s.textContent = CSS; document.head.appendChild(s); }
    const hud = document.getElementById('hud') || document.body, mk = (cls, html = '') => { const e = document.createElement('div'); e.className = cls; e.innerHTML = html; return e; };
    this.beat = mk('hide-beat'); this.veil = mk('hide-veil'); this.shut = mk('hide-shut', '<b></b><span></span>'); this.dots = mk('hide-taps'); this.dot = mk('hide-dot');
    this.watch = mk('hide-watch', '<svg viewBox="0 0 38 26"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="19" cy="13" r="5" fill="currentColor"/></svg><span></span>');
    hud.prepend(this.beat, this.veil, this.shut); hud.append(this.dot, this.dots, this.watch);
  }

  // ---------------------------------------------------------------- who, when
  get hider() { return this.solo ? -1 : this.half ? 1 - this.first : this.first; }
  get iHide() { return !this.solo && this.play.me === this.hider; }
  get seeker() { return this.solo ? this.play.me : 1 - this.hider; }
  get now() { return this.play.t - this.t0; } // seconds into this part of the half
  get order() { return this.half * 5 + this.ph; }

  setup() {
    const { play } = this;
    this.solo = !play.pair; this.half = 0; this.ph = WAIT; this.t0 = 0; this.ended = false; this.robo = null; this.letGo = false;
    this.first = play.random(1)() < 0.5 ? 0 : 1;
    this.hid = [0, 0]; this.bank = [0, 0]; this.was = [0, 0]; this.caught = [false, false]; this.pops = [0, 0]; this.dared = 0;
    this.found = 0; this.soloAt = 0; this.lastWas = 0; this.takes = [];
    this.ring.place(H.at[0], H.at[1], H.radius);
    this.clear();
    this.scatter(0);
    if (this.solo) this.eyesShut(true, true);
  }

  // everything put down afresh (the same in both windows: play.random and a list of places)
  scatter(salt) {
    const { play } = this, r = play.random(20 + salt), n = H.sites.length / 2, at = [...Array(n).keys()], N = this.plant.recipes.length;
    for (let i = n - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [at[i], at[j]] = [at[j], at[i]]; }
    // (every kind about twice, and a few things close beside another, sometimes one of their own kind)
    const bag = []; for (let v = 0; v < N; v++) bag.push(v); const more = []; for (let v = 0; v < N; v++) more.push(v, v);
    while (bag.length < H.extras + (this.solo ? H.octopi : 0)) bag.push(more.splice(Math.floor(r() * more.length), 1)[0]);
    for (let i = bag.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [bag[i], bag[j]] = [bag[j], bag[i]]; }
    for (let i = 0; i < H.pairs; i += 2) bag[i] = bag[bag.length - 1 - i];
    const out = bag.map((v, i) => {
      const k = i < H.pairs, L = k ? H.beside : H.sites, n = at[k ? bag.length - 1 - i : i] * 2, w = k ? 0.3 : 0.9;
      return { v, x: L[n] + (r() - 0.5) * w, z: L[n + 1] + (r() - 0.5) * w, yaw: r() * 6.283, gone: false };
    });
    this.tapped.clear(); this.target = null; this.taps = this.solo ? H.soloTaps : H.taps;
    for (const d of this.D) d.drop();
    if (this.solo) {
      this.fakes = [];
      for (let i = 0; i < H.octopi; i++) {
        const o = out.splice(Math.floor(r() * out.length), 1)[0], d = this.D[1 + i];
        d.wear(o.v, o.x, o.z, o.yaw); d.landT = 9;
        this.fakes.push({ d, gig: H.giggle[0] + i * 4 + r() * 1.5, hold: 6 + r() * 12, sneak: 7 + r() * 9, go: null, out: false });
      }
    }
    this.list = out; this.extras.set(out); this.extras.show(true); this.grown.show(true);
    // ---- the turtles
    const P = play.P, c = H.at, hide = this.iHide, a = play.random(40 + salt)() * 6.283, d = hide ? 5 : 0;
    const x = c[0] + Math.sin(a) * d, z = c[1] + Math.cos(a) * d;
    P.placeAt(_a.set(x, this.plant.y(x, z) + (hide ? 2.2 : 1.7), z), a, 'swim');
    P.vel.set(0, 0, 0); P.control = true; P.visible = true;
    const o = play.other;
    this.D[0].setSpecies(hide || !o ? P.species : o.species); if (this.D[0].under) this.D[0].under.setDesign((hide || !o ? P : o).model.design);
    this.blind.setSpecies(P.species);
    this.anchor = { x, z, t: 0 }; this.near = false; this.bankT = -99; this.sendT = 0; this.view = 0; this.dizzy = 0; this.heartT = 0; this.gave = 0; this.crampSaid = false; this.said = -1; this.attK = 0; this.snapT = 0;
    this.hideFor = H.hide; this.restT = 0; this.peeks = 0; this.dare = null; this.dareT = H.dare.first; this.crampAt = -99;
    this.remote = null; this.takes = this.takes.filter((d) => d[0] === this.half); this.scareT = 1; this.gawp = 0; this.gig = null;
  }
  // everything this game does to the turtle, the lens and the page, undone
  clear() {
    const { game, play } = this, P = play.P;
    P.visible = true; P.control = true; P.mod = 1; P.turnMod = 1;
    game.lookFree = false; game.rig.override = null; game.hud({ meters: true });
    this.mark(null); this.noDare();
    this.blind.show(false); this.dot.className = 'hide-dot'; this.veil.className = 'hide-veil'; this.shut.className = 'hide-shut'; this.dots.className = 'hide-taps'; this.watch.className = 'hide-watch'; this.beat.style.opacity = 0;
    game.renderer.domElement.classList.remove('hide-dizzy');
  }
  stop() {
    this.clear();
    this.extras.show(false); this.extras.update(); this.grown.show(false);
    for (const d of this.D) d.drop();
    this.letGo = false; this.gawp = 0; this.gig = null;
    this.ring.show(0); this.ringR = 0; this.lure.k = 0; this.lure.mesh.visible = false; this.aim.k = 0; this.aim.mesh.visible = false; this.puffer.t = 9; this.puffer.mesh.visible = false; this.target = null;
  }

  // ---------------------------------------------------------------- the parts of a half
  enter(ph, t0) {
    const { play } = this, hide = this.iHide;
    this.ph = ph; this.t0 = t0; this.said = -1; play.keyHint('');
    if (ph === HIDING) {
      this.veil.classList.remove('on');
      if (hide) { if (!this.half) play.say('Hide', 'good', 1100); }
      else this.eyesShut(true);
    } else if (ph === SEEK) {
      this.anchor.x = this.D[0].x; this.anchor.z = this.D[0].z; this.anchor.t = play.t;
      if (hide) { if (!this.D[0].on) this.become(this.nearestThing(99), true); play.say(`${play.name(this.seeker)} is looking`, '', 1700); } else { this.eyesShut(false); this.eyeLens(0, true); play.say(this.solo ? 'Three of these are octopuses' : 'Ready or not', 'good', 1700); this.sound('go'); }
    } else if (ph === DARK) { this.veil.classList.add('on'); play.say(hide ? 'Your turn to look' : 'Your turn to hide', 'good', 2200); } // (hide: she was the one hiding until now)
  }
  // the seeker's half of the bargain
  eyesShut(v, at = false) {
    const P = this.play.P;
    this.shutEyes = v; this.veil.classList.toggle('dim', v);
    if (v) {
      if (at) { this.blind.show(true); this.veil.classList.add('on'); setTimeout(() => { if (this.shutEyes) this.veil.classList.remove('on'); }, 60); } else { this.veil.style.transition = 'opacity 0.16s'; this.veil.classList.add('on'); this.blindT = 0.2; }
      P.control = false; P.vel.set(0, 0, 0); this.game.hud({ meters: false });
    } else {
      // (dark for a blink, and the patch comes up out of it: her eyes have to get used to the light)
      this.veil.style.transition = 'none'; this.veil.classList.add('on'); void this.veil.offsetWidth; this.veil.style.transition = 'opacity 0.7s'; this.veil.classList.remove('on');
      this.blind.show(false); this.blindT = 0; this.shut.classList.remove('on');
      P.control = true; P.aimPitch = P.pitch = -0.08; this.game.hud({ meters: true });
    }
  }
  // which of two sea fans is she? (only in her own window, of course)
  mark(p) { const { play } = this; play.pin(0, p, 'You', '#fff'); play.pins[0].el.classList.toggle('hide-you', !!p); }
  setText(e, t) { if (e._t !== t) { e._t = t; e.textContent = t; } }

  update(dt, t) {
    const { play, game } = this, P = play.P, live = play.phase === 'run', time = game.time;
    if (!this.solo && !live && play.phase !== 'end') play.keyHint(this.iHide ? 'You hide first' : 'You look first');
    // ---- where in the game we are (each window works out for itself what follows from the clock)
    if (live && !this.solo) {
      if (this.ph === WAIT) this.enter(HIDING, 0);
      else if (this.ph === HIDING && this.now >= this.hideFor) this.enter(SEEK, this.t0 + this.hideFor);
      else if (this.ph === SEEK && play.lead && this.now >= H.seek + (this.iHide ? 0.4 : 0)) this.reveal(false, this.t0 + H.seek); // (a tap at the last moment may still be on its way)
      else if (this.ph === SHOW && this.now >= H.show) { if (this.half === 0) this.enter(DARK, this.t0 + H.show); else if (play.lead) this.finish(); }
      else if (this.ph === DARK && this.now >= H.dark) { const t0 = this.t0 + H.dark; this.half = 1; this.clear(); this.veil.classList.add('on'); this.scatter(1); game.rig.snap(P); this.enter(HIDING, t0); }
    }
    if (live && this.solo && this.ph === WAIT && play.t >= this.soloAt) this.enter(SEEK, this.soloAt);
    // ---- the patch
    this.ringR = damp(this.ringR, play.phase === 'end' ? 0 : 1, 2.5, dt); this.ring.near(P.pos, this.ringR * 0.9);
    if (P.control) this.ring.hold(P, dt);
    this.extras.update();
    if (this.blindT > 0 && (this.blindT -= dt) <= 0 && this.shutEyes) { this.blind.show(true); this.veil.style.transition = 'opacity 0.3s'; this.veil.classList.remove('on'); }
    this.blind.update(time, dt);
    if (this.shutEyes) this.blinded(dt, t);
    // ---- the two parts
    // (a good look at each octopus as it goes: the clock waits)
    if (this.gawp > 0) { this.gawp -= dt; this.t0 += dt; P.vel.multiplyScalar(Math.exp(-5 * dt)); if (this.gawp <= 0 && this.ph === SEEK) { P.control = true; game.rig.override = null; } }
    if (this.solo) { if (this.ph === SEEK && !(this.gawp > 0)) this.octopuses(dt); }
    else if (this.iHide) { if (this.ph === HIDING || this.ph === SEEK) this.hiding(dt); }
    else this.follow(dt);
    if (this.ph === SEEK && !this.iHide && live && !(this.gawp > 0)) this.seeking(dt); else { this.target = null; this.dots.classList.remove('on'); this.dot.classList.remove('on'); }
    if (this.ph !== HIDING && this.ph !== SEEK) this.watch.classList.remove('on');
    if (this.ph === SEEK && !this.solo) this.giggles(dt);
    if (this.ph === SHOW) this.showing(dt);
    if (this.letGo && play.cardUp) { this.letGo = false; game.rig.override = null; P.control = true; }
    const T = this.target;
    if (T) this.aim.at(T.x, T.z, T.r + 0.35);
    this.aim.update(dt, T ? 1 : 0, time);
    this.extras.light(T && T.i >= 0 ? T.i : -1, 1 + 0.3 * this.aim.k);
    for (const d of this.D) { d.light(T && T.d === d ? 1 + Math.round(30 * this.aim.k) / 100 : 1); d.update(dt, time); }
    this.lure.update(dt, this.dare ? 1 : 0, time);
    this.puffer.update(dt, time);
    if (this.dizzy > 0) { this.dizzy -= dt; P.mod = 0.22; P.turnMod = 0.3; if (this.dizzy <= 0) { P.mod = 1; P.turnMod = 1; game.renderer.domElement.classList.remove('hide-dizzy'); } }
    if (this.snapT > 0 && (this.snapT -= dt) <= 0) play.snap(this.caption);
    if (this.iHide && this.D[0].on) game.breathBubbleT = 5; // (a coral does not breathe out)
    this.numbers(t);
  }

  // ---------------------------------------------------------------- the line at the top
  numbers(t) {
    const { play } = this, left = (n) => Math.max(0, Math.ceil(n));
    if (this.solo) {
      const s = this.ph === SEEK ? left(H.solo - this.now) : this.ph === WAIT ? H.solo : left(H.solo - this.lastWas);
      play.score({ v: `${this.found} of ${H.octopi}`, k: this.found / H.octopi }, null, `${s} s`);
      return;
    }
    const side = (s) => {
      let v = this.hid[s] + this.bank[s];
      // (what she has banked is nobody's business but hers until the half is over)
      if (s === this.hider && this.ph === SEEK) v = clamp(this.now, 0, H.seek) + (s === play.me ? this.bank[s] : 0);
      else if (s === this.hider && this.ph < SEEK) v = 0;
      return { v: `${Math.floor(v)} s`, k: v / (H.seek + 20), hot: s === this.hider && this.ph === SEEK };
    };
    play.score(side(0), side(1), this.ph === HIDING ? `Hide ${left(this.hideFor - this.now)}` : this.ph === SEEK ? `${left(H.seek - this.now)} s` : '');
  }

  // ---------------------------------------------------------------- eyes shut
  blinded(dt, t) {
    const { play } = this, P = play.P, left = this.solo ? this.soloAt - t : this.hideFor - this.now;
    P.control = false; P.vel.set(0, 0, 0); P.aimPitch = damp(P.aimPitch, -0.5, 3, dt);
    const n = Math.ceil(left);
    const on = !this.solo && this.ph === HIDING && (this.half || t > 0.85); // (the first time, "Go" stands there for a moment)
    this.shut.classList.toggle('on', on);
    if (on) { this.setText(this.shut.firstChild, String(Math.max(1, n))); this.setText(this.shut.lastChild, PEEK[Math.min(this.peeks, PEEK.length - 1)]); if (n !== this.said) { this.said = n; if (n <= 3 && n > 0) this.sound('tick'); } }
    if (left > 0.4 && this.game.input.tap('KeyE', 'Mouse0')) { this.peeks++; this.blind.peek(); this.sound('peek'); }
    const peek = this.blind.peekT > 0; this.shut.classList.toggle('peek', peek); this.veil.classList.toggle('dim', !peek);
    play.keyHint(left > 1 ? '<b>E</b> Peek' : '');
    // somebody is up to something out there (it says nothing about where: these are made up)
    if ((this.scareT -= dt) <= 0 && left > 0.6) { this.scareT = 0.35 + Math.random() * 1.1; this.sound(Math.random() < 0.75 ? 'scuttle' : 'settle', 0.25 + 0.3 * Math.random()); }
  }

  // ---------------------------------------------------------------- hiding
  nearestThing(reach) {
    const P = this.play.P, D = this.D[0]; let best = null, bd = reach;
    this.list.forEach((o, i) => { const R = this.plant.recipes[o.v], d = Math.hypot(o.x - (D.on ? D.x : P.pos.x), o.z - (D.on ? D.z : P.pos.z)) - R.r; if (d < bd) { bd = d; best = i; } });
    return best;
  }
  rock(x, z) { return this.game.reef.rockY(x, z) > this.plant.y(x, z) + 0.04; }
  // may a thing this wide stand here?
  free(x, z, r, but = null, gap = 0.75) {
    if (Math.hypot(x - H.at[0], z - H.at[1]) > H.radius - 1.6) return false;
    if (this.rock(x, z) || this.rock(x + r * 0.8, z) || this.rock(x - r * 0.8, z) || this.rock(x, z + r * 0.8) || this.rock(x, z - r * 0.8)) return false;
    for (const o of this.list) if (Math.hypot(o.x - x, o.z - z) < (this.plant.recipes[o.v].r + r) * gap) return false;
    for (const d of this.D) if (d !== but && d.on && d.mode !== 'off' && Math.hypot(d.x - x, d.z - z) < (d.recipe.r + r) * gap) return false;
    return true;
  }
  // She crawls under the real thing. (It used to be a copy, and the copy always stood near what it was copied from: whoever
  // tapped two alike close together had her.) What she wore before stays where she left it, so the patch is always just what
  // was dealt, and nothing in it says that somebody is here
  take(i, x, z, yaw) {
    const D = this.D[0], o = this.list[i]; if (!o || o.gone) return false;
    const { v, x: ox, z: oz, yaw: oy } = o;
    if (D.on) { o.v = D.v; o.x = x; o.z = z; o.yaw = yaw; } else { o.gone = true; o.x = o.z = FAR; }
    this.tapped.delete(i); this.extras.set(this.list);
    D.wear(v, ox, oz, oy); return true;
  }
  become(i, quick = false) {
    const { play, game } = this, P = play.P, D = this.D[0], o = this.list[i];
    if (!o || o.gone) return;
    const R = this.plant.recipes[o.v], was = D.on, { x, z } = o, w = [D.x, D.z, wrapAngle(D.yaw)].map((v) => Math.round(v * 200));
    if (was) this.puff(D.pos, 0.6);
    this.take(i, w[0] / 200, w[1] / 200, w[2] / 200); play.send('t', [this.half, i, ...w]);
    P.visible = false; P.control = false; P.vel.set(0, 0, 0); game.lookFree = true; game.hud({ meters: false });
    this.puff(D.pos.set(x, this.plant.y(x, z) + 0.5, z), 1);
    this.sound('become');
    if (!was || this.ph === HIDING) play.say(`You are ${an(R.name)}`, 'good', 1500);
    this.anchor.x = x; this.anchor.z = z; this.anchor.t = play.t; this.crampSaid = false;
    // for a moment she sees what the seeker is going to see
    if (this.ph === HIDING && !quick) {
      const S = play.other, sx = (S ? S.pos.x : H.at[0]) - x, sz = (S ? S.pos.z : H.at[1]) - z, L = Math.hypot(sx, sz) || 1, d = 7.5;
      // (from beside the seeker if she is where the lens would be, on the side where no rock stands)
      let px = sx / L, pz = sz / L;
      if (L < 13) { const side = [0.85, -0.85].map((a) => { const c = Math.cos(a), n = Math.sin(a), X = px * c - pz * n, Z = px * n + pz * c; let open = 0; for (let q = 1.5; q <= d; q++) if (!this.rock(x + X * q, z + Z * q)) open++; return [open, X, Z]; }), b = side[0][0] >= side[1][0] ? side[0] : side[1]; px = b[1]; pz = b[2]; }
      this.lens.look.set(x, this.plant.y(x, z) + R.h * 0.5, z);
      this.lens.pos.set(x + px * d, 0, z + pz * d); this.lens.pos.y = Math.max(this.plant.y(this.lens.pos.x, this.lens.pos.z) + 1.4, this.lens.look.y + 1.8);
      this.lens.fov = 46; game.rig.override = this.lens; this.view = 1.5;
    }
    this.tell(true);
  }
  hiding(dt) {
    const { play, game } = this, P = play.P, D = this.D[0], I = game.input, t = play.t;
    if (!D.on) {
      const i = this.nearestThing(H.become);
      play.keyHint(i != null ? `<b>E</b> Become ${an(this.plant.recipes[this.list[i].v].name)}` : 'Swim up to something on the sand');
      // (what grows on the big rocks belongs to the reef, and nobody can be that: whoever looks there is shown the nearest thing she can be)
      this.lostT = i != null ? 0 : (this.lostT || 0) + dt; const n = this.lostT > 3 ? this.nearestThing(99) : null, o = n != null ? this.list[n] : null;
      play.pin(0, o ? _a.set(o.x, this.plant.y(o.x, o.z) + this.plant.recipes[o.v].h + 0.3, o.z) : null, o ? this.plant.recipes[o.v].name : '', '#f4e6bd');
      if (i != null && I.tap('KeyE', 'Mouse0')) this.become(i);
      else if (this.now > this.hideFor - 0.25 && this.ph === HIDING) this.become(i ?? this.nearestThing(99), true);
      return;
    }
    if (this.view > 0) { this.view -= dt; if (this.view <= 0) P.aimPitch = -0.12; } else this.ownLens();
    // ---- scuttling
    const f = (I.forward ? 1 : 0) - (I.back ? 1 : 0), s = (I.right ? 1 : 0) - (I.left ? 1 : 0), R = D.recipe;
    let go = (f || s) && this.view <= 0 && D.mode !== 'pop';
    if (go) {
      const cy = P.aimYaw; let mx = Math.sin(cy) * f - Math.cos(cy) * s, mz = Math.cos(cy) * f + Math.sin(cy) * s; const L = Math.hypot(mx, mz); mx /= L; mz /= L;
      D.yaw = dampAngle(D.yaw, Math.atan2(mx, mz), 9, dt);
      this.walk(D, mx, mz, H.scuttle * dt);
    }
    if (D.mode !== 'pop') D.setMode(go ? 'move' : 'still');
    else if (D.t >= 1) { D.setMode('still'); this.anchor.x = D.x; this.anchor.z = D.z; this.anchor.t = t; this.puff(D.pos, 0.6); }
    // ---- in place and still: she is ready, and nobody has to wait for the rest of it
    if (this.ph === HIDING) {
      this.restT = D.mode === 'still' && D.up === 0 && this.view <= 0 ? this.restT + dt : 0;
      if (this.restT > H.ready && this.now + 1.1 < this.hideFor) { this.hideFor = Math.round((this.now + 0.6) * 100) / 100; play.send('r', [this.half, this.hideFor]); }
    }
    // ---- a light to creep to
    if (this.ph === SEEK) this.dares(dt);
    // ---- cramp: nobody can hold still for ever
    const A = this.anchor;
    if (this.ph !== SEEK || Math.hypot(D.x - A.x, D.z - A.z) >= H.away) { A.x = D.x; A.z = D.z; A.t = t; }
    const held = t - A.t - H.cramp;
    D.wob = held > 0 && D.mode !== 'pop' ? clamp(held / H.crampFor, 0.05, 1) : 0;
    if (held > 0 || D.mode === 'pop') this.crampAt = this.now;
    if (held > 0 && !this.crampSaid) { this.crampSaid = true; play.say('Cramp. Run for it', 'bad', 1500); this.sound('cramp'); } else if (held <= 0) this.crampSaid = false;
    if (held > H.crampFor + (go ? 1.6 : 0) && D.mode !== 'pop') { D.setMode('pop'); D.wob = 0; this.pops[play.me]++; play.say('It popped off', 'bad', 1200); this.sound('pop'); this.puff(D.pos, 1); }
    // ---- become something else (she had better not be watched)
    const i = D.mode === 'pop' || this.view > 0 ? null : this.nearestThing(1.9);
    if (i != null && I.tap('KeyE', 'Mouse0')) this.become(i);
    play.keyHint(held > 0 ? '<b>W A S D</b> Cramp. Get away from here' : i != null ? `<b>E</b> Become ${an(this.plant.recipes[this.list[i].v].name)}` : go ? '' : this.dare ? `<b>W A S D</b> Creep to the light for +${this.dare.s} s` : this.ph === HIDING ? '<b>W A S D</b> Scuttle, or hold still to begin' : '');
    // ---- the turtle herself is only where the lens looks from
    P.control = false; P.visible = false; P.yaw = P.aimYaw; P.vel.set(0, 0, 0);
    P.pos.set(D.x, this.plant.y(D.x, D.z) + 0.75 + R.h * 0.25, D.z);
    this.mark(_a.set(D.x, this.plant.y(D.x, D.z) + R.h + 0.25, D.z));
    this.tell(false, dt);
    this.watched(dt, go);
  }
  // Above and behind the thing she is under: it stands in the middle of the picture with the sand around it in view
  ownLens() {
    const { game, play } = this, P = play.P, D = this.D[0], E = this.eye, R = D.recipe, up = clamp(0.4 - P.aimPitch, 0.14, 1.25), d = 6 + R.h * 0.8, sy = Math.sin(P.aimYaw), cy = Math.cos(P.aimYaw), y = this.plant.y(D.x, D.z) + R.h * 0.6;
    const x = D.x - sy * Math.cos(up) * d, z = D.z - cy * Math.cos(up) * d;
    E.pos.set(x, Math.max(y + Math.sin(up) * d, this.plant.y(x, z) + 1, game.reef.rockY(x, z) + 1), z); E.look.set(D.x + sy * 2, y + 0.3, D.z + cy * 2);
    game.rig.override = E;
  }
  // Nerve pays: a light on the sand that only she can see, always on the seeker's side of her. She has to run there in the
  // open and settle on it
  dares(dt) {
    const { play } = this, D = this.D[0], S = play.other, d = this.dare, T = H.dare;
    if (!d) {
      if ((this.dareT -= dt) > 0 || D.mode === 'pop' || this.now > H.seek - 4) return;
      let best = null, bs = 1e9;
      for (let i = 0; i < 28; i++) {
        const a = Math.random() * 6.283, w = lerp(T.far[0], T.far[1], Math.random()), x = D.x + Math.sin(a) * w, z = D.z + Math.cos(a) * w; if (!this.free(x, z, D.recipe.r + 0.15, D, 1.1)) continue;
        const away = S ? Math.hypot(S.pos.x - x, S.pos.z - z) : 20; if (away < T.shy) continue;
        const s = away + Math.random() * 5; if (s < bs) { bs = s; best = { x, z, t: 0, s: T.pay.find((p) => away < p[0])[1] }; }
      }
      if (!best) { this.dareT = 0.5; return; }
      this.dare = best; this.lure.at(best.x, best.z, 0.95); this.sound('dare'); return;
    }
    d.t += dt; play.pin(1, _b.set(d.x, this.plant.y(d.x, d.z) + 1.5, d.z), `+${d.s} s`, '#ffdf94'); play.pins[1].el.classList.add('hide-you');
    if (Math.hypot(D.x - d.x, D.z - d.z) < 1.05 && D.mode === 'still' && D.up < 0.1) {
      this.bank[play.me] += d.s; this.dared++; play.say(`+${d.s} s for nerve`, 'good', 1500); this.sound('bank'); this.noDare(); this.dareT = T.rest;
      play.send('b', [this.half, this.bank[play.me], this.pops[play.me]]);
    } else if (d.t > T.lasts && Math.hypot(D.x - d.x, D.z - d.z) > 2.5) { this.noDare(); this.dareT = 0.4; } // (the seeker has moved on: laid afresh)
  }
  noDare() { const { play } = this; this.dare = null; play.pin(1, null); play.pins[1].el.classList.remove('hide-you'); }
  walk(D, mx, mz, step) {
    const r = D.recipe.r, ok = (x, z) => this.free(x, z, r, D, 0.62);
    if (ok(D.x + mx * step, D.z + mz * step)) { D.x += mx * step; D.z += mz * step; return true; }
    // round it, whichever way is open (and out again if she stands where she could not have walked)
    for (const a of [0.6, -0.6, 1.1, -1.1, 1.6, -1.6]) { const c = Math.cos(a), s = Math.sin(a), x = D.x + (mx * c - mz * s) * step, z = D.z + (mx * s + mz * c) * step; if (ok(x, z)) { D.x = x; D.z = z; return true; } }
    if (!ok(D.x, D.z)) { D.x += mx * step; D.z += mz * step; }
    return false;
  }
  // is the seeker near, and is she looking this way?
  watched(dt, moving) {
    const { play, game } = this, S = play.other, D = this.D[0], W = this.watch;
    const on = this.ph === SEEK; W.classList.toggle('on', on);
    if (!on || !S) { this.beat.style.opacity = 0; return; }
    const dx = D.x - S.pos.x, dy = D.pos.y - S.pos.y, dz = D.z - S.pos.z, d = Math.hypot(dx, dy, dz) || 1, cp = Math.cos(S.aimPitch || 0);
    const face = (Math.sin(S.aimYaw) * cp * dx + Math.sin(S.aimPitch || 0) * dy + Math.cos(S.aimYaw) * cp * dz) / d;
    const look = clamp((face - 0.72) / 0.22, 0, 1) * clamp((34 - d) / 16, 0, 1), near = clamp((15 - d) / 11, 0, 1);
    this.attK = damp(this.attK, Math.max(look, near * 0.35), 7, dt);
    // the eye opens as she turns this way
    const o = 1 + 10 * this.attK, pa = W.firstChild.firstChild, key = Math.round(o * 4);
    if (key !== this.eyeKey) { this.eyeKey = key; pa.setAttribute('d', `M2 13 Q19 ${(13 - o * 1.7).toFixed(1)} 36 13 Q19 ${(13 + o * 1.7).toFixed(1)} 2 13Z`); W.firstChild.lastChild.setAttribute('r', (Math.min(5.5, o * 0.62)).toFixed(2)); }
    W.classList.toggle('hot', look > 0.6 && d < 22);
    this.setText(W.lastChild, moving || D.mode === 'pop' ? (look > 0.25 ? 'Your flippers are showing' : 'She is looking the other way').replace('She', play.name(this.seeker)) : look > 0.55 ? (d < 9 ? 'Looking right at you' : 'Looking your way') : near > 0.2 ? `${play.name(this.seeker)} is close` : 'Nobody is looking');
    // her heart
    const fear = clamp(near * 0.8 + (near > 0 ? look * 0.5 : 0), 0, 1);
    this.heartT -= dt;
    if (fear > 0.06 && this.heartT <= 0) { this.heartT = 1.15 - 0.62 * fear; this.sound('heart', 0.3 + 0.7 * fear); this.beatK = fear; }
    this.beatK = Math.max(0, (this.beatK || 0) - dt * 1.7); this.beat.style.opacity = (this.beatK * 0.9).toFixed(3);
    // swum past
    const flat = Math.hypot(dx, dz);
    if (flat < H.pass) this.near = true;
    else if (this.near && flat > H.passOut) {
      this.near = false;
      if (play.t - this.bankT > 4 && play.phase === 'run') { this.bankT = play.t; this.bank[play.me] += H.bank; play.say(`Swam right past you, +${H.bank} s`, 'good', 1900); this.sound('bank'); play.send('b', [this.half, this.bank[play.me], this.pops[play.me]]); }
    }
  }
  // the other window has to show the very same thing in the very same place
  tell(now, dt = 0) {
    const D = this.D[0]; this.sendT -= dt;
    if (!now && D.mode === this.toldMode && this.sendT > 0) return;
    this.sendT = D.mode === 'still' && D.wob === 0 ? 0.5 : 0.075; this.toldMode = D.mode;
    this.play.send('d', [this.half, D.v, Math.round(D.x * 200), Math.round(D.z * 200), Math.round(wrapAngle(D.yaw) * 200), MODES.indexOf(D.mode), Math.round(D.wob * 100)]);
  }
  // (and this is the other window)
  follow(dt) {
    const D = this.D[0], R = this.remote;
    if (this.ph !== HIDING && this.ph !== SEEK) return;
    while (this.takes.length && this.takes[0][0] === this.half) { const [, i, x, z, yaw] = this.takes.shift(), was = D.on; if (was) this.puff(D.pos, 0.6); if (!this.take(i, x / 200, z / 200, yaw / 200)) continue; if (was) this.puff(D.pos.set(D.x, this.plant.y(D.x, D.z) + 0.5, D.z), 1); else D.landT = 9; }
    if (!R || !D.on || D.v !== R.v) return;
    const far = Math.hypot(R.x - D.x, R.z - D.z);
    if (far > 6) { D.x = R.x; D.z = R.z; }
    D.wob = R.wob;
    if (R.mode === 'pop') { if (D.mode !== 'pop') { D.setMode('pop'); this.puff(D.pos, 1); this.sound('pop', this.loud(D)); } }
    else if (R.mode === 'move' || far > 0.05) {
      // (a little under the pace she runs at, so it never stops and starts between two words from her window)
      const step = Math.min(far, dt * H.scuttle * clamp(0.55 + far * 1.5, 0.6, 2.2));
      if (far > 1e-4) { D.x += ((R.x - D.x) / far) * step; D.z += ((R.z - D.z) / far) * step; }
      D.yaw = dampAngle(D.yaw, R.yaw, 11, dt); D.setMode('move');
    } else { if (D.mode === 'pop') this.puff(D.pos, 0.6); D.setMode('still'); if (D.up < 0.4) { D.x = R.x; D.z = R.z; D.yaw = R.yaw; } else D.yaw = dampAngle(D.yaw, R.yaw, 18, dt); }
  }

  // ---------------------------------------------------------------- giggling
  giggles(dt) {
    const n = H.giggle.filter((s) => this.now >= s).length;
    if (n > this.gave) { this.gave = n; const D = this.D[0]; if (D.on && this.now < H.giggle[n - 1] + 2) { this.giggle(D, lerp(H.loud[0], H.loud[1], (n - 1) / (H.giggle.length - 1))); if (this.iHide) this.play.say('You giggled', 'bad', 1300); } }
    this.gigRise(dt);
  }
  giggle(D, big = 1) { D.shiver = 0.7 + 0.8 * big; D.laugh = big; D.laughT = this.play.t; (this.gig || (this.gig = [])).push({ D, t: 0, n: 0, big }); this.sound('giggle', (this.iHide ? 0.8 : this.loud(D, 46)) * (0.45 + 0.55 * big)); }
  // a string of small bubbles, in bursts, one for each hee
  gigRise(dt) {
    const L = this.gig; if (!L) return;
    const B = this.game.particles.bubbles;
    for (let i = L.length - 1; i >= 0; i--) {
      const g = L[i]; g.t += dt;
      if (g.t > g.n * 0.16) { g.n++; const y = g.D.pos.y + g.D.recipe.h * 0.4; for (let k = 0; k < 2 + 5 * g.big; k++) B.spawn(g.D.x + (Math.random() - 0.5) * 0.7, y + Math.random() * 0.4, g.D.z + (Math.random() - 0.5) * 0.7, (Math.random() - 0.5) * 0.5, 1.3 + Math.random() * 0.9, (Math.random() - 0.5) * 0.5, 2.4 + Math.random() * 1.4, (0.17 + Math.random() * 0.2) * (0.65 + 0.45 * g.big)); }
      if (g.n > 3 + 8 * g.big) L.splice(i, 1);
    }
  }

  // ---------------------------------------------------------------- seeking
  // Over her back and a little down: she swims in the lower part of the picture, and what she looks at is never behind her
  eyeLens(dt, now = false) {
    const { game, play } = this, P = play.P, E = this.eye, rig = game.rig, a = P.aimDir(_a), d = P.size * 3.3 + 1.2, up = P.size * 2.1 + 0.75;
    E.pos.copy(P.pos).addScaledVector(a, -d); E.pos.y += up;
    _b.copy(P.pos); _b.y += up * 0.5;
    const free = Math.max(0.3, clearLine(_b, E.pos, 0.4)); this.eyeClip = now ? free : damp(this.eyeClip, free, free < this.eyeClip ? 9 : 3, dt);
    E.pos.lerpVectors(_b, E.pos, this.eyeClip);
    E.pos.y = Math.min(Math.max(E.pos.y, this.plant.y(E.pos.x, E.pos.z) + 0.9, game.reef.rockY(E.pos.x, E.pos.z) + 0.7), surfaceHeight(E.pos.x, E.pos.z, game.time) - 0.45);
    E.look.copy(P.pos).addScaledVector(a, 7); E.look.y += up * 0.55;
    rig.override = E;
    if (now) { rig.blend = 1; rig.pos.copy(E.pos); rig.look.copy(E.look); rig.fov = E.fov; }
  }
  seeking(dt) {
    const { play, game } = this, P = play.P, I = game.input;
    this.dots.classList.add('on');
    const all = this.solo ? H.soloTaps : H.taps, key = `${this.taps}/${all}`;
    if (key !== this.dotKey) { this.dotKey = key; this.dots.innerHTML = Array.from({ length: all }, (_, i) => `<i${i < this.taps ? '' : ' class="gone"'}></i>`).join(''); }
    this.eyeLens(dt); this.dot.classList.add('on');
    // what does she look at? the thing in the middle of the picture, and of two there the one in front. How near she is to it
    // has no say: if that one is out of her reach, nothing is offered in its place
    const cam = game.camera, dir = cam.getWorldDirection(_a), wi = this.target ? this.target.i : -9, wd = this.target ? this.target.d : null;
    let best = null, bs = 1e9;
    const look = (x, z, v, i, d) => {
      const R = this.plant.recipes[v], y = this.plant.y(x, z) + R.h * 0.45, away = Math.hypot(x - P.pos.x, y - P.pos.y, z - P.pos.z);
      if (away > H.reach + 9) return;
      _b.set(x - cam.position.x, y - cam.position.y, z - cam.position.z);
      const far = _b.length(), c = _b.dot(dir) / far; if (c < 0.7) return;
      const off = Math.acos(Math.min(1, c)), wide = Math.atan(Math.max(R.r * 0.85, R.h * 0.5) / far), gap = off - wide;
      if (gap > 0.1) return;
      const s = (gap <= 0 ? off / wide * 0.5 + far * 0.02 : 1 + gap * 10) - (wi === i && wd === d ? 0.12 : 0);
      if (s < bs) { bs = s; best = this.tgt || (this.tgt = {}); best.x = x; best.z = z; best.r = R.r; best.h = R.h; best.v = v; best.i = i; best.d = d; best.far = away > H.reach + R.r; }
    };
    if (this.dizzy <= 0 && this.taps > 0) {
      this.list.forEach((o, i) => { if (!o.gone && !this.tapped.has(i)) look(o.x, o.z, o.v, i, null); });
      for (const d of this.D) if (d.on && d.mode !== 'off') look(d.x, d.z, d.v, -1, d);
    }
    const reach = best && !best.far; this.target = reach ? best : null;
    // (things are solid enough to nudge her round them, and so is a thing with somebody in it)
    const shove = (x, z, R) => { const dx = P.pos.x - x, dz = P.pos.z - z, d = Math.hypot(dx, dz), m = R.r * 0.75 + 0.7; if (d < m && d > 0.01 && P.pos.y < this.plant.y(x, z) + R.h * 0.85 + 0.3) { const k = (1 - d / m) * 60 * dt; P.vel.x += (dx / d) * k; P.vel.z += (dz / d) * k; } };
    for (const o of this.list) shove(o.x, o.z, this.plant.recipes[o.v]);
    for (const d of this.D) if (d.on && d.mode !== 'off') shove(d.x, d.z, d.recipe);
    const press = I.tap('KeyE', 'Mouse0');
    play.keyHint(reach ? `<b>E</b> Tap the ${this.plant.recipes[best.v].name}` : this.now < 14 ? 'Watch for bubbles, and for corals that walk' : best ? `Swim closer to the ${this.plant.recipes[best.v].name}` : '');
    if (reach && press) this.tap(best);
  }
  tap(T) {
    const { play, game } = this, P = play.P;
    // (she darts at it)
    P.vel.addScaledVector(_c.set(T.x - P.pos.x, 0, T.z - P.pos.z).normalize(), 3.5);
    this.sound('tap');
    if (T.d) {
      if (this.solo) return this.gotOne(T.d);
      const at = Math.min(play.t, this.t0 + H.seek);
      play.send('f', [this.half, at - this.t0]);
      return this.reveal(true, at);
    }
    this.taps--; this.tapped.add(T.i); this.target = null;
    this.wrong(T.i, P, true);
    if (!this.solo) { play.send('x', [this.half, T.i, this.taps]); if (this.taps <= 0 && play.lead) this.reveal(false, play.t, true); }
    else if (this.taps <= 0) this.soloEnd();
  }
  // a real one: and it had a tenant
  wrong(i, who, mine) {
    const { play, game } = this, o = this.list[i]; if (!o || !who) return;
    const R = this.plant.recipes[o.v], y = this.plant.y(o.x, o.z);
    who.aimDir ? who.aimDir(_b) : _b.set(Math.sin(who.yaw), 0, Math.cos(who.yaw));
    _c.set(who.pos.x - o.x, 0, who.pos.z - o.z); if (_c.lengthSq() < 0.01) _c.set(1, 0, 0); _c.normalize();
    this.puffer.show(_a.set(o.x, y + R.h * 0.5, o.z), _d.copy(who.pos).addScaledVector(_c, -2.1).setY(Math.max(who.pos.y + 0.35, y + 1.2)), mine ? game.camera.position : who.pos, mine ? 1.35 : 1.1);
    this.puff(_a, 0.8); this.sound('puffer', mine ? 1 : 0.5);
    if (mine) {
      play.say(`Only ${an(R.name)}`, 'bad', 1500); this.dizzy = H.dizzy; P_spin(play.P); game.rig.shake(0.35);
      const c = game.renderer.domElement; c.classList.remove('hide-dizzy'); void c.offsetWidth; c.classList.add('hide-dizzy');
    } else play.say(`${play.name(this.seeker)} tapped ${an(R.name)}`, 'good', 1700);
  }

  // ---------------------------------------------------------------- the reveal
  // found: the seeker got her. out: she ran out of taps
  reveal(found, at, out = false) {
    if (this.ph === SHOW || this.solo) return;
    const { play, game } = this, D = this.D[0], h = this.hider, P = play.P;
    this.hid[h] = found ? clamp(at - this.t0, 0, H.seek) : H.seek; this.caught[h] = found; this.was[h] = D.v; this.out = out;
    this.ph = SHOW; this.t0 = at; this.target = null; play.keyHint(''); this.mark(null); this.noDare(); this.watch.classList.remove('on'); this.beat.style.opacity = 0; this.dizzy = 0; P.mod = P.turnMod = 1; game.renderer.domElement.classList.remove('hide-dizzy');
    if (this.shutEyes) this.eyesShut(false);
    D.wob = 0; D.shiver = 0;
    if (D.on) D.setMode('off');
    this.puff(D.pos, 1.6); this.sound('found', found ? 1 : 0.8);
    if (play.me === h) { P.visible = true; P.pos.set(D.x, this.plant.y(D.x, D.z) + 1.1, D.z); P.yaw = P.aimYaw = D.yaw; P.pitch = P.aimPitch = 0.15; P_spin(P); P.vel.set(0, 1.6, 0); }
    P.control = false; game.lookFree = false; game.hud({ meters: true });
    // both see it from the same side: the one who was found, and the finder behind her or before her
    this.frame(D, play.turtle(this.seeker), found ? 0.95 : 0.5, 6.4);
    this.caption = found ? `Found, as ${an(D.recipe.name)}` : `Never found, as ${an(D.recipe.name)}`; this.snapT = 0.55;
    play.say(found ? (play.me === h ? 'Found' : 'Found you') : out ? 'Out of taps' : 'Never found', found === (play.me !== h) ? 'good' : 'bad', 1500);
    this.told = false;
  }
  // the lens beside a thing, turned `k` away from whoever stands before it
  frame(D, S, k, r) {
    let sx = (S ? S.pos.x : 0) - D.x, sz = (S ? S.pos.z : 0) - D.z; const L = Math.hypot(sx, sz) || 1, O = this.lens; sx /= L; sz /= L;
    // (the side from which no rock and no big thing stands in the way)
    let best = null, bs = -1;
    for (const a of [k, -k, k * 1.6, -k * 1.6, 0.25]) {
      const c = Math.cos(a), s = Math.sin(a), dx = sx * c - sz * s, dz = sx * s + sz * c; let open = 0;
      for (let q = 0.3; q <= 1.01; q += 0.1) { const x = D.x + dx * r * q, z = D.z + dz * r * q; if (!this.rock(x, z) && !this.list.some((o) => Math.hypot(o.x - x, o.z - z) < this.plant.recipes[o.v].r + 0.3)) open++; else if (q > 0.5) open -= 1; }
      if (open > bs) { bs = open; best = [dx, dz]; }
    }
    O.look.set(D.x + sx * 0.9, this.plant.y(D.x, D.z) + 1.35, D.z + sz * 0.9);
    const [dx, dz] = best || [sx, sz], x = D.x + dx * r, z = D.z + dz * r;
    O.pos.set(x, Math.max(this.plant.y(x, z) + 1.2, this.game.reef.rockY(x, z) + 1.2, O.look.y + 0.9), z); O.fov = 56;
    this.game.rig.override = O;
  }
  showing(dt) {
    const { play } = this, P = play.P, h = this.hider;
    if (play.phase !== 'end' || this.letGo) { P.control = false; if (play.me === h) { P.vel.y = damp(P.vel.y, 0, 2, dt); } else P.vel.multiplyScalar(Math.exp(-4 * dt)); }
    if (this.solo) return;
    if (!this.told && this.now > 1.7) { this.told = true; const b = this.bank[h]; play.say(`${play.name(h)} lasted ${Math.floor(this.hid[h])} s${b ? `, +${b} s for nerve` : ''}`, '', 2300); }
  }
  finish() {
    if (this.ended) return; this.ended = true; HideSeek.meta.hold = 0.5;
    const T = [0, 1].map((s) => Math.round((this.hid[s] + this.bank[s]) * 10) / 10);
    this.play.finish({ win: Math.abs(T[0] - T[1]) < 0.15 ? -1 : T[0] > T[1] ? 0 : 1, T, h: this.hid.map((v) => Math.round(v * 10) / 10), b: this.bank, w: this.was, c: this.caught });
  }
  over() {
    const lens = this.game.rig.override;
    this.clear(); this.game.rig.override = lens; this.play.P.control = false; this.letGo = true; this.veil.style.transition = 'opacity 0.3s'; this.dizzy = 0; this.shutEyes = false;
    for (const d of this.D) if (d.mode !== 'off') d.drop();
  }
  card(res) {
    const { play } = this;
    if (res.win == null) {
      const all = res.found === H.octopi, r = all ? play.record('hide', res.time, true) : { best: play.best.hide };
      return { title: all ? `All three in ${res.time.toFixed(1)} s` : `${res.found} of ${H.octopi} found`, sub: all ? (r.fresh ? 'Your fastest yet' : `Your best is ${r.best.toFixed(1)} s`) : res.left ? 'The clock ran out' : 'No taps left', cells: [[res.time.toFixed(1), 'seconds'], [String(res.left), 'taps left'], [String(res.found), 'octopuses']] };
    }
    const n = (s) => play.name(s), thing = (s) => an(this.plant.recipes[res.w[s]].name), both = res.c[0] && res.c[1];
    const line = (s) => (res.c[s] ? `${n(s)} was found as ${thing(s)}` : `Nobody found ${n(s)}, ${thing(s)}`);
    return {
      title: res.win < 0 ? 'A draw' : `${n(res.win)} wins`, sub: both ? `${line(0)}, ${n(1)} as ${thing(1)}` : `${line(0)}. ${line(1)}`,
      cells: [0, 1].flatMap((s) => [[`${Math.floor(res.h[s])} s`, 'hidden', s], ...(res.b[s] ? [[`+${res.b[s]} s`, 'for nerve', s]] : [])]),
    };
  }

  // ---------------------------------------------------------------- alone: three octopuses
  octopuses(dt) {
    const { play } = this, P = play.P, t = this.now;
    if (play.phase !== 'run') return;
    this.gigRise(dt);
    for (const o of this.fakes) {
      const D = o.d; if (o.out) continue;
      const dx = D.x - P.pos.x, dz = D.z - P.pos.z, away = Math.hypot(dx, dz), face = (Math.sin(P.aimYaw) * dx + Math.cos(P.aimYaw) * dz) / (away || 1);
      if (t > o.gig) { o.gig += lerp(H.soloGiggle[0], H.soloGiggle[1], t / H.solo) + Math.random() * 3; if (!o.go) this.giggle(D, lerp(0.5, H.loud[1], t / H.solo)); }
      if (o.go) {
        // running: to where it was going, or until it is stuck
        const gx = o.go.x - D.x, gz = o.go.z - D.z, L = Math.hypot(gx, gz); o.go.t -= dt;
        if (L < 0.15 || o.go.t < 0 || !this.walk(D, gx / L, gz / L, Math.min(L, H.scuttle * dt))) { o.go = null; o.hold = t; D.setMode('still'); D.wob = 0; continue; }
        D.yaw = dampAngle(D.yaw, Math.atan2(gx, gz), 9, dt); D.setMode('move'); continue;
      }
      if (o.hold0 == null) { o.hold0 = true; o.hold = t - (H.cramp - 8) * Math.random(); }
      const held = t - o.hold - H.cramp; D.wob = held > 0 ? clamp(held / H.crampFor, 0.05, 1) : 0;
      if (held > H.crampFor) this.run(o, H.away + 1, 9);
      // it creeps off when it thinks nobody is looking
      else if (t > o.sneak) { if (away > 11 && face < 0.35) { o.sneak = t + 11 + Math.random() * 10; this.run(o, 3, 7); } else o.sneak = t + 0.7; }
    }
    if (this.now >= H.solo) this.soloEnd();
  }
  run(o, a, b) {
    const D = o.d;
    for (let k = 0; k < 24; k++) { const w = Math.random() * 6.283, d = a + Math.random() * (b - a), x = D.x + Math.cos(w) * d, z = D.z + Math.sin(w) * d; if (this.free(x, z, D.recipe.r, D, 1)) { o.go = { x, z, t: 4.5 }; return; } }
    o.hold = this.now;
  }
  gotOne(D) {
    const { play } = this, o = this.fakes.find((f) => f.d === D); if (!o || o.out) return;
    o.out = true; this.found++; D.wob = 0; D.yaw = Math.atan2(D.x - play.P.pos.x, D.z - play.P.pos.z); D.setMode('off');
    this.puff(D.pos, 1.6); this.ink(D.pos); this.sound('found', 0.9); this.game.rig.shake(0.08);
    play.say(this.found < H.octopi ? `Found one, ${H.octopi - this.found} to go` : 'That was all of them', 'good', 1700);
    this.caption = `An octopus, not ${an(D.recipe.name)}`; this.snapT = 0.5;
    this.frame(D, play.P, 0.8, 6); this.gawp = 1.35; play.P.control = false; this.target = null; play.keyHint('');
    if (this.found >= H.octopi) this.soloEnd();
  }
  soloEnd() {
    if (this.ended) return; this.ended = true;
    const { play, game } = this, t = Math.min(H.solo, this.now);
    this.lastWas = t; this.ph = SHOW; this.t0 = play.t; HideSeek.meta.hold = 2.4;
    // whoever is still out there shows itself
    const left = this.fakes.filter((o) => !o.out);
    for (const o of left) { o.d.wob = 0; o.d.setMode('off'); this.puff(o.d.pos, 1.4); this.ink(o.d.pos); }
    if (left.length) { this.frame(left[0].d, play.P, 0.6, 6.4); this.sound('found', 0.6); play.say(left.length > 1 ? 'There they were' : 'There it was', '', 1800); }
    play.finish({ win: null, found: this.found, time: Math.round(t * 10) / 10, left: this.taps });
  }
  // her partner has gone: whatever was going on, it is octopuses now
  alone() {
    const { play, game } = this;
    if (play.phase === 'end') return;
    this.solo = true; this.half = 0; this.ended = false; this.found = 0; this.soloAt = Math.max(0, play.t) + 3; this.remote = null; this.shutEyes = false; this.gig = null;
    this.clear(); this.scatter(7); game.rig.snap(play.P);
    this.ph = WAIT; this.eyesShut(true, true);
  }

  // ---------------------------------------------------------------- a crude player, for tests
  // (it hides at random and runs from a cramp; it looks at one thing after another, notices what moves in front of it more
  // often than not, goes there and taps whatever stands where it saw that)
  robot(dt) {
    const { play, game } = this, P = play.P, I = game.input, K = I.keys, R = this.robo || (this.robo = { skill: 0.35 + Math.random() * 0.5, seen: null, goal: null, wait: 0, walk: 0, dir: 0, think: 0 });
    const w = (v) => (v ? K.add('KeyW') : K.delete('KeyW')), press = () => I.pressed.add('KeyE'), pick = () => { let i; do i = Math.floor(Math.random() * this.list.length); while (this.list[i].gone); return i; };
    const steer = (x, y, z) => { P.aimYaw = dampAngle(P.aimYaw, Math.atan2(x - P.pos.x, z - P.pos.z), 5, dt); P.aimPitch = damp(P.aimPitch, clamp(Math.atan2(y - P.pos.y, Math.hypot(x - P.pos.x, z - P.pos.z)), -0.9, 0.6), 5, dt); };
    if (play.phase !== 'run' || (this.ph !== HIDING && this.ph !== SEEK) || this.shutEyes) { w(false); return; }
    // (the seeker points with the middle of the picture, like anybody)
    const point = (x, y, z) => { const c = game.camera, q = c.position; P.aimYaw = dampAngle(P.aimYaw, Math.atan2(x - P.pos.x, z - P.pos.z), 5, dt); P.aimPitch = clamp(P.aimPitch + (Math.atan2(y - q.y, Math.hypot(x - q.x, z - q.z)) - Math.asin(clamp(c.getWorldDirection(_d).y, -1, 1))) * Math.min(1, 5 * dt), -1.1, 0.6); };
    if (this.iHide) {
      const D = this.D[0];
      if (!D.on) {
        if (R.goal == null) R.goal = pick();
        const o = this.list[R.goal]; steer(o.x, this.plant.y(o.x, o.z) + 1, o.z);
        const d = Math.hypot(o.x - P.pos.x, o.z - P.pos.z); w(d > 2.4);
        if (d < 3 || this.now > this.hideFor - 1.5) { press(); R.walk = Math.random() * 3.5; R.dir = Math.random() * 6.283; }
        return;
      }
      if (this.view > 0) return;
      const held = play.t - this.anchor.t;
      if (this.ph === SEEK && held > H.cramp + 0.3 && R.walk <= 0) { R.walk = 1.9; R.dir = Math.random() * 6.283; }
      if (this.ph === SEEK && this.attK < 0.1 && Math.random() < dt * 0.03) { R.walk = 1 + Math.random() * 1.5; R.dir = Math.random() * 6.283; }
      // a light: some have the nerve for it while the other looks away, some do not
      const L = this.dare;
      if (L && R.dare !== L) { R.dare = L; R.nerve = Math.random() < 0.4 + 0.5 * R.skill; }
      if (L && R.nerve) { const far = Math.hypot(L.x - D.x, L.z - D.z); R.dir = Math.atan2(L.x - D.x, L.z - D.z); R.walk = far > 0.7 && (this.attK < 0.35 || far < 1.6) ? 0.1 : Math.min(R.walk, 0); }
      R.walk -= dt; if (R.walk > 0) P.aimYaw = dampAngle(P.aimYaw, R.dir, 8, dt);
      w(R.walk > 0); return;
    }
    // does anything in front move?
    for (const d of this.D) {
      if (!d.on || d.mode === 'off') continue;
      const dx = d.x - P.pos.x, dz = d.z - P.pos.z, L = Math.hypot(dx, dz), face = (Math.sin(P.aimYaw) * dx + Math.cos(P.aimYaw) * dz) / (L || 1);
      const shows = d.up > 0.3 ? 1 : play.t - (d.laughT ?? -9) < 3 ? 0.15 + 0.5 * Math.min(1, d.laugh) : d.wob > 0.3 ? 0.6 : 0;
      const view = clamp((face - 0.7) / 0.2, 0, 1) * clamp((36 - L) / 16, 0, 1); // (only what is in her picture, and the edges and the haze take from it)
      if (shows && view > 0 && (R.seen && R.seen.d === d ? true : Math.random() < dt * 1.6 * R.skill * shows * view)) R.seen = { d, x: d.x, z: d.z };
    }
    const T = this.target;
    if (R.seen) {
      point(R.seen.x, this.plant.y(R.seen.x, R.seen.z) + 0.7, R.seen.z);
      const L = Math.hypot(R.seen.x - P.pos.x, R.seen.z - P.pos.z); w(L > 5);
      if (L < 7) { R.think += dt; if (T && R.think > 0.5 && Math.hypot(T.x - R.seen.x, T.z - R.seen.z) < 2.4) { press(); R.seen = null; R.think = 0; } else if (R.think > 2.5) { R.seen = null; R.think = 0; } }
      return;
    }
    if (R.goal == null || !this.list[R.goal] || this.list[R.goal].gone) { R.goal = pick(); R.wait = 0.4 + Math.random(); }
    const o = this.list[R.goal]; point(o.x, this.plant.y(o.x, o.z) + 0.9, o.z);
    const L = Math.hypot(o.x - P.pos.x, o.z - P.pos.z); w(L > 5.5);
    if (L < 6.5) { R.wait -= dt; if (R.wait < 0) { if (T && Math.random() < 0.07) press(); R.goal = null; } }
  }

  // ---------------------------------------------------------------- the wire
  pack() { return this.solo ? null : [this.half, this.ph, Math.round(this.t0 * 1000), this.caught[this.hider] ? 1 : 0, Math.round(this.hid[this.hider] * 1000), this.out ? 1 : 0]; }
  apply(d) {
    if (this.solo || !d) return;
    const [half, ph, t0, found, hid, out] = d;
    if (half * 5 + ph <= this.order) return;
    // (the only thing the clock alone does not tell: that a half was over, and how)
    if (ph === SHOW && half === this.half) { this.reveal(!!found, t0 / 1000, !!out); this.hid[this.hider] = hid / 1000; }
  }
  on(k, d) {
    if (this.solo) return;
    if (k === 't') { this.takes.push(d); this.remote = null; return; }
    if (k === 'r') { if (d[0] === this.half && this.ph <= HIDING) this.hideFor = d[1]; return; }
    if (k === 'd') { if (d[0] === this.half && !this.iHide) this.remote = { v: d[1], x: d[2] / 200, z: d[3] / 200, yaw: d[4] / 200, mode: MODES[d[5]], wob: d[6] / 100 }; } else if (k === 'b') { this.bank[1 - this.play.me] = d[1]; this.pops[1 - this.play.me] = d[2]; }
    else if (k === 'f') { if (d[0] === this.half && this.ph === SEEK) this.reveal(true, this.t0 + d[1]); else if (d[0] === this.half && this.ph === SHOW && this.play.lead && !this.caught[this.hider] && !this.out) { this.caught[this.hider] = true; this.hid[this.hider] = d[1]; } }
    else if (k === 'x' && d[0] === this.half) { this.wrong(d[1], this.play.other, false); if (d[2] <= 0 && this.play.lead) this.reveal(false, this.play.t, true); }
  }

  // ---------------------------------------------------------------- dust, ink and noises
  puff(p, k) {
    const G = this.game, y = this.plant.y(p.x, p.z) + 0.15;
    G.particles.sand.burst(_d.set(p.x, y, p.z), Math.round(16 * k), 1.3 * k, 1.1, 0.09, null, 0.5);
    G.particles.bubbles.burst(_d.set(p.x, y + 0.5, p.z), Math.round(14 * k), 1.3 * k, 1.3, 0.09, null, 0.7);
  }
  ink(p) { const c = this.inkC || (this.inkC = new THREE.Color(0.02, 0.02, 0.04)); this.game.particles.sand.burst(_d.set(p.x, p.y + 0.4, p.z), 90, 2.1, 2.2, 0.85, c, 0.4); }
  loud(D, far = 30) { const c = this.game.camera.position; return clamp(1.15 - Math.hypot(c.x - D.x, c.z - D.z) / far, 0.05, 1); }
  stepped(D) {
    if (D.mode === 'still' && D.up === 0) { this.sound('settle', this.loud(D) * 0.7); this.game.particles.sand.burst(_d.set(D.x, this.plant.y(D.x, D.z) + 0.1, D.z), 9, 0.9, 0.9, 0.07, null, 0.3); return; }
    this.sound('step', this.loud(D));
    this.game.particles.sand.burst(_d.set(D.x, this.plant.y(D.x, D.z) + 0.08, D.z), 5, 0.8, 0.8, 0.07, null, 0.35);
  }
  sound(k, v = 1) {
    const A = this.game.audio; if (!A.ready) return; const t = A.now, R = Math.random;
    if (k === 'step') { A.noiseHit(t, 0.05, 'bandpass', 900 + R() * 500, 500, 0.4 * v, 0.9); A.tone(t, 'triangle', 190 + R() * 60, 120, 0.05, 0.16 * v); }
    else if (k === 'scuttle') { const n = 3 + Math.floor(R() * 5); for (let i = 0; i < n; i++) A.noiseHit(t + i * 0.13 + R() * 0.03, 0.05, 'bandpass', 700 + R() * 500, 420, 0.2 * v, 0.9); }
    else if (k === 'settle') { A.noiseHit(t, 0.22, 'lowpass', 900, 200, 0.35 * v, 0.7); A.tone(t, 'sine', 130, 70, 0.12, 0.28 * v); }
    else if (k === 'become') { A.tone(t, 'sine', 330, 880, 0.11, 0.34); A.tone(t + 0.1, 'triangle', 620, 300, 0.14, 0.2); A.noiseHit(t + 0.08, 0.3, 'bandpass', 1200, 400, 0.24, 0.7); }
    else if (k === 'giggle') { for (let i = 0; i < 7; i++) { const a = t + i * 0.115 + (i > 3 ? 0.1 : 0), f = (i > 3 ? 760 : 640) * (1 + 0.05 * (i % 2)) - i * 14; A.tone(a, 'triangle', f, f * 1.32, 0.05, 0.3 * v); A.tone(a + 0.045, 'sine', f * 1.32, f * 0.92, 0.05, 0.2 * v); A.bubble(a + 0.05, 0.1 * v); } }
    else if (k === 'cramp') { A.tone(t, 'sawtooth', 120, 190, 0.35, 0.09); A.tone(t + 0.2, 'triangle', 300, 220, 0.25, 0.14); }
    else if (k === 'pop') A.pop(0.8 * v);
    else if (k === 'peek') { A.noiseHit(t, 0.09, 'bandpass', 500, 900, 0.25, 0.8); A.tone(t + 0.12, 'triangle', 300, 520, 0.09, 0.22); A.bubble(t + 0.2, 0.12); }
    else if (k === 'dare') { A.pluck(t, 880, 0.1); A.pluck(t + 0.09, 1174.7, 0.1); }
    else if (k === 'heart') { A.tone(t, 'sine', 62, 38, 0.13, 0.55 * v); A.tone(t + 0.19, 'sine', 54, 34, 0.15, 0.4 * v); A.knock(t, 0.8 * v); A.knock(t + 0.19, 0.6 * v); }
    else if (k === 'tap') { A.tone(t, 'triangle', 520, 300, 0.05, 0.3); A.noiseHit(t, 0.03, 'highpass', 2400, 1800, 0.15); }
    else if (k === 'puffer') { A.tone(t + 0.06, 'sawtooth', 90, 340, 0.17, 0.2 * v); A.tone(t + 0.22, 'triangle', 460, 90, 0.5, 0.34 * v); A.noiseHit(t + 0.06, 0.18, 'bandpass', 300, 1500, 0.45 * v, 1); for (let i = 0; i < 4; i++) A.bubble(t + 0.3 + i * 0.09, 0.14 * v); }
    else if (k === 'found') { A.pop(0.7 * v); [0, 4, 7, 12].forEach((n, i) => A.pluck(t + 0.12 + i * 0.07, 523.25 * 2 ** (n / 12), 0.2 * v)); }
    else if (k === 'bank') [7, 12, 16].forEach((n, i) => A.pluck(t + i * 0.08, 392 * 2 ** (n / 12), 0.16));
    else if (k === 'tick') A.pluck(t, 392, 0.22);
    else if (k === 'go') [0, 7].forEach((n, i) => A.pluck(t + i * 0.09, 523.25 * 2 ** (n / 12), 0.22));
  }
}
const P_spin = (P) => { P.spinT = 0.9; };
