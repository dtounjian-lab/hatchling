// The one moment in which her run can end, whatever ends it: a gull, a crab, a wheel, a board, a foot, a shark, a propeller, a net, no air.
//   game.caught({ who, how, by, pos, carry })   true: she is gone and this has her now. False: not here, not now (put her down gently)
//   game.caught.on                              is it up?
// Never black and never the end of the world: what took her goes away with her, the lens stays behind and glides down to one of her sisters, who
// go on running, and four things can be done: go on as one of the three nearest, start over, play together, play a game. For two it is hers alone: the other
// one plays on, is told in one line, and nothing of the world stands still.
import * as THREE from 'three';
import { TUNE } from '../tuning.js';
import { clamp, lerp, damp, smoothstep, wrapAngle, rand } from '../core/util.js';
import { groundHeight, WORLD } from '../world/terrain.js';
import { surfaceHeight } from '../world/water.js';
import { spawnSibling, sistersLeft } from '../chapters/base.js';
import { firstOf } from '../chapters/acts.js';
import { LANES, NETS } from '../chapters/journey.js';
import { NAMES, TODAY } from '../today/day.js';
import '../ui/caught.css';

const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _d = new THREE.Vector3();
const ease = (k) => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); };
const TILES = ['go', 'over', 'two', 'games'];
//             what is said to her, and to the other one
const SAY = {
  gull: ['The gull took', 'The gull took'], crab: ['A crab took', 'A crab took'], wheel: ['The wheels caught', 'The wheels caught'], board: ['A board caught', 'A board caught'],
  foot: ['A foot caught', 'A foot caught'], hand: ['Somebody picked up', 'Somebody picked up'], shark: ['The shark took', 'A shark took'], propeller: ['A propeller struck', 'A propeller struck'],
  net: ['The net held', 'A net held'], ghostnet: ['The ghost net held', 'A ghost net held'], plastic: ['The plastic was too much for', 'The plastic was too much for'], air: ['No air was left for', 'No air was left for'], hurt: ['The sea took', 'The sea took'],
};
const LAND = ['gull', 'crab', 'wheel', 'board', 'foot', 'hand'];
const HOLDS = ['Space', 'Enter', 'NumpadEnter'];

export class Caught {
  constructor(game) {
    this.game = game; this.on = false; this.stage = 'off'; this.times = 0;
    this.cam = { pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 56, follow: 60, lambda: 0 };
    this.from = { pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 56 }; this.at = new THREE.Vector3(); this.near = []; this.guests = []; this.hush = 0; this.sharp = new THREE.Vector3(); // (where the lens is sharp)
    this.glide = { a: null, pos: new THREE.Vector3(), yaw: 0, pitch: 0, fov: 56, t: 0, long: 1, lift: 0 }; this.spot = { at: new THREE.Vector3(), pos: new THREE.Vector3(), yaw: 0, pitch: 0, far: 1, y: null }; this.free = 0.6; this.shine = 0;
    this.log = [];
    const call = (o) => this.open(o || {});
    Object.defineProperty(call, 'on', { get: () => this.on });
    for (const k of ['update', 'idle', 'hear', 'nearest', 'choose', 'pick', 'close']) call[k] = (...a) => this[k](...a);
    call.me = this; this.call = call;
    window.addEventListener('keydown', (e) => this.key(e), true);
    window.addEventListener('keyup', (e) => { if (this.held) this.held.delete(e.code); }, true);
  }

  get mate() { const c = this.game.coop, Q = c && c.here && c.partner; return Q && Q.out ? Q : null; }
  // (in a room the sisters on the beach and in the first waves are numbered, and one window has the say about them)
  get asks() { const G = this.game; return !!this.mate && !G.world.leads && (G.chapterIndex === 1 || G.chapterIndex === 2); }

  // ---------------------------------------------------------------- the door
  open({ who, how = 'hurt', by = null, pos = null, carry = null, sure = false } = {}) {
    const G = this.game, P = G.player, ch = G.chapterIndex;
    if (who && who !== P) return false; // (the other one's turtle: her own window decides)
    if (this.on || G.state !== 'play' || !G.chapter || !(ch >= 1 && ch <= 6) || ch === 5 || G.travelTo !== null || G.passage.on || G.frozen || (G.play && G.play.on)) return false;
    if (!sure && (P.invuln > 0 || !P.alive)) return false;
    if ((G.caughtTimes = (G.caughtTimes || 0) + 1) <= TUNE.caught.grace) return false; // (tune/flow.js: so often she is only let down again)
    this.on = true; this.stage = 'taken'; this.t = 0; this.ch = G.chapter; this.id = ch; this.how = SAY[how] ? how : 'hurt'; this.by = by; this.carry = carry; this.land = ch <= 2 && (P.mode === 'land' || LAND.includes(how)); // (the first waves too: she can be on the sand again there)
    this.dry = true; this.held = new Set(HOLDS.filter((k) => G.input.keys.has(k))); // (she was hammering Space a moment ago: that chooses nothing)
    this.sel = 0; this.who = 0; this.near = []; this.sent = null; this.side = null; this.seen = false; this.came = false; this.glide.a = null; this.shine = 0; if (!G.ui.hush) { G.ui.hush = true; this.hushed = true; } // (nothing else is told now)
    this.was = P.mode;
    if (pos && carry) P.pos.copy(pos);
    this.at.copy(P.pos); this.sharp.copy(P.pos);
    G.dying = true; G.parts.each('onDeath');
    if (LAND.includes(this.how)) G.stats.caught++; else G.stats.deaths++;
    P.control = false; P.alive = false; P.health = 0; P.vel.set(0, 0, 0); P.landSpeed = 0; P.grabbed = false; P.aloft = 0;
    if (ch <= 2 && (!this.mate || G.world.leads)) G.stats.siblingsLost = (G.stats.siblingsLost || 0) + 1;
    // the lens lets go of her where it is
    const r = G.rig; this.cam.pos.copy(r.pos); this.cam.look.copy(r.look); this.cam.fov = r.fov; r.override = this.cam; r.blend = 1;
    G.ui.prompt(''); G.ui.hold(null); G.ui.tips(''); document.getElementById('toasts').replaceChildren(); // (what was told a moment ago lay over the names of her sisters)
    for (const s of G.sharks) if (s.pos.distanceToSquared(P.pos) < 45 * 45) { s.state = 'retreat'; s.stateT = 0; s.cool = 9; s.circle = null; }
    this.fall();
    if (this.mate) G.net.event('caught', { k: 'out', how: this.how, c: ch });
    document.body.classList.add('caught'); this.with = this.mate; this.told_ = ''; this.build(); this.say(); this.room();
    this.brisk = this.times++ ? 0.62 : 1; // (she knows it by now: quicker from the second time on)
    return true;
  }

  // the instant itself: no blood, no body. Sand or bubbles, and she is out of the picture
  fall() {
    const G = this.game, P = G.player, B = G.particles;
    if (G.audio.hurt && !LAND.includes(this.how)) G.audio.hurt();
    if (this.land) { B.sand.burst(P.pos, this.carry ? 24 : 60, 2, 0.9, 0.08, null, 1.8); if (!this.carry) G.audio.flump(0.8); }
    else B.bubbles.burst(P.pos, 46, 2.2, 1.6, 0.05 + P.size * 0.05);
  }

  // ---------------------------------------------------------------- every frame, just before the lens is set
  update(dt) {
    const G = this.game, P = G.player, C = TUNE.caught, want = this.on && this.stage !== 'fly' ? 1 : 0;
    this.hush = damp(this.hush, want, want ? 2.4 : 3.2, dt); if (this.hush < 0.004) this.hush = 0;
    G.atmos.grade.hush = this.hush; // (the colors step back while she is gone, all but those of the one who is asked for: see post.js)
    this.swimGuests(dt);
    if (this.hushed && (!this.on || this.stage === 'fly')) { G.ui.hush = false; this.hushed = false; }
    if (!this.on) return;
    // (the story has taken her on meanwhile, or she has left: nothing is asked any more)
    if (G.state !== 'play' || G.chapter !== this.ch || G.passage.on) { this.close(true); return; }
    this.t += dt;
    if (this.stage === 'taken' || this.stage === 'choose') { this.goes(dt); this.float(dt); }
    if (!this.seen && this.t > 0.25) { this.seen = true; this.look(); } // (at sea they have a way to come, and are to be there when she is asked)
    if (this.stage === 'taken' && this.t >= Math.min(C.taken, C.tiles) * this.brisk) this.stage = 'rise';
    if (this.seen && this.stage !== 'choose' && this.stage !== 'fly') this.still();
    if (this.stage === 'rise') { this.goes(dt); this.float(dt); if (this.t >= C.tiles * this.brisk) this.tiles(); }
    if (this.stage === 'choose') this.wait(dt);
    if (this.stage === 'ask' && performance.now() - this.sent.at > 700) this.told(false, this.sent.rid);
    if (this.stage === 'ask' || this.stage === 'shut') this.float(dt);
    if (this.stage === 'shut' && (G.passage.covers.shut || this.t - this.shutT > 1.5)) this.land_();
    if (this.stage === 'fly') this.fly(dt);
    const who = this.stage !== 'taken' && this.stage !== 'fly' && this.near[this.who]; this.sharp.lerp(who ? who.a.pos : P.pos, 1 - Math.exp(-dt * 5));
    if (this.on) { this.marks(); this.light(dt); }
  }
  // (the pause panel is open in the middle of it)
  idle() { if (this.on && this.stage === 'choose' && this.mate) { this.left -= 1 / 60; } }

  // she is carried off, or goes down by herself, and is out of sight before anything is asked
  goes(dt) {
    const G = this.game, P = G.player, t = this.t; if (!P.visible) return;
    P.mode = 'locked'; P.lockAnim = this.land ? null : 'swim';
    if (this.carry) { try { this.carry(dt, P.pos); } catch (e) { this.carry = null; } }
    else if (this.how === 'gull') { P.pos.y += dt * (1.6 + t * 4); P.pos.z -= dt * 5; }
    else if (this.how === 'shark') { P.pos.addScaledVector(_v.set(Math.sin(t * 38), Math.cos(t * 31) * 0.6, Math.sin(t * 26)), dt * 3.2 * P.size); if (Math.random() < dt * 40) G.particles.bubbles.spawn(P.pos.x, P.pos.y, P.pos.z, rand(-1, 1), rand(0.5, 2), rand(-1, 1), 1.4, 0.05 + P.size * 0.04); }
    else if (!this.land) { P.pos.y -= dt * (this.how === 'net' ? -0.3 : 0.5 + t * 0.5); P.roll = damp(P.roll, 1.1, 0.8, dt); P.pitch = damp(P.pitch, -0.35, 0.8, dt); P.amp = 0.15; }
    if (!this.land && P.pos.y < groundHeight(P.pos.x, P.pos.z) + P.size * 0.3) P.pos.y = groundHeight(P.pos.x, P.pos.z) + P.size * 0.3;
    const gone = this.carry || this.how === 'gull' ? TUNE.caught.tiles + 0.4 : this.land ? 0.25 : TUNE.caught.taken;
    if (t > gone) { if (!this.land) G.particles.bubbles.burst(P.pos, 40, 1.6, 1.8, 0.05 + P.size * 0.05); P.visible = false; }
  }

  // The lens: a moment more with what took her, then one glide down to the sister she would go on as. There it stays, low and close: she stands in
  // the upper half of the picture with the sea and the light behind her, and the tiles are under her. W and S fly it over to the next one
  float(dt) {
    const G = this.game, c = this.cam, T = TUNE.caught.see, F = this.glide, V = this.spot, n = this.near[this.who], r = G.rig, hold = (T.hold[this.how] ?? (this.land ? T.hold.land : T.hold.sea)) * this.brisk;
    if (!n || this.t < hold) {
      if (G.player.visible || !n) { c.look.lerp(G.player.visible ? G.player.pos : _w.copy(this.at).setY(this.at.y + 0.3), 1 - Math.exp(-dt * 2.6)); if (!this.land || this.how !== 'gull') c.pos.y += dt * 0.12 * (1 - this.t); }
    } else {
      if (F.a !== n.a) {
        _d.copy(c.look).sub(c.pos).normalize(); F.pos.copy(c.pos); F.yaw = Math.atan2(_d.x, _d.z); F.pitch = Math.asin(clamp(_d.y, -1, 1)); F.fov = c.fov; F.t = 0;
        this.stand(n, dt, true); const far = c.pos.distanceTo(V.pos), first = !F.a; F.a = n.a;
        F.long = clamp(far / T.far, 0, T.slow) + (first ? T.glide * this.brisk : T.next); F.long = Math.min(F.long, Math.max(T.slow, T.glide)); F.lift = this.sea ? 0 : Math.min(1.1, far * 0.16) * (first && c.pos.y > V.pos.y + 1.5 ? 0 : 1);
      } else this.stand(n, dt, false);
      F.t += dt; const k = ease(F.t / F.long), q = ease(F.t / (F.long * 0.85)), yaw = F.yaw + wrapAngle(V.yaw - F.yaw) * q, pitch = lerp(F.pitch, V.pitch, q);
      c.pos.lerpVectors(F.pos, V.pos, k); c.pos.y += Math.sin(k * Math.PI) * F.lift; c.fov = lerp(F.fov, T.fov, k); this.shine = k;
      if (k < 1) { const g = groundHeight(c.pos.x, c.pos.z) + 0.16; if (c.pos.y < g) c.pos.y = g; }
      c.look.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).multiplyScalar(V.far).add(c.pos);
    }
    r.override = c; r.blend = 1; r.pos.copy(c.pos); r.look.copy(c.look); r.fov = c.fov; r.punch = 0;
  }
  // (whom the lens follows: nobody crawls in between)
  // (nobody takes one of the three away while she is being looked at)
  spares(a) { return this.on && this.stage !== 'off' && this.near.some((n) => n.a === a); }
  get lensOn() { const n = this.on && this.glide.a && this.stage !== 'fly' && this.near[this.who]; return n ? n.a : null; }
  get sea() { return !(this.land && this.dry !== false); }

  // Where the lens stands for this one, and which way it looks
  stand(n, dt, fresh) {
    const G = this.game, T = TUNE.caught.see, V = this.spot, a = n.a, S = a.size, sea = this.sea, guest = a.data.guest && a.data.slot, tv = Math.tan(T.fov * 0.00872665), asp = innerWidth / Math.max(1, innerHeight);
    if (innerWidth !== this.wide || innerHeight !== this.high) this.room();
    const far = (S * 1.7) / (clamp((T.wide * 1.78) / asp, T.wide, 0.5) * 2 * tv * asp), up = Math.atan((1 - 2 * this.free * T.her) * tv), sky = Math.atan((1 - 2 * this.free * T.sky) * tv);
    // (after her, but not with every wave and every heave: a guest is where she is on her way to)
    if (guest) _v.set(a.data.slot.x, a.data.y, a.data.slot.z); else _v.copy(a.pos);
    if (fresh) V.at.copy(_v); else { V.at.x = damp(V.at.x, _v.x, 9, dt); V.at.z = damp(V.at.z, _v.z, 9, dt); V.at.y = damp(V.at.y, _v.y, 3.5, dt); }
    if (fresh) { V.yaw = guest ? this.side : this.toSea(V.at, far, a); V.y = null; }
    const p = V.pos, hx = Math.sin(V.yaw), hz = Math.cos(V.yaw), y = V.at.y + S * 0.12; p.set(V.at.x - hx * far, y + far * (sea ? T.over : Math.tan(sky - up)), V.at.z - hz * far);
    if (sea) p.y = clamp(p.y, groundHeight(p.x, p.z) + 0.25 + S * 0.2, surfaceHeight(p.x, p.z, G.time) - 0.34 - S * 0.12);
    else {
      let low = Math.max(groundHeight(p.x, p.z) + 0.13, surfaceHeight(p.x, p.z, G.time) + 0.14);
      // (over a log that lies in between, if there was no way round it)
      for (const o of G.obstacles || []) if (o.h > S * 0.4) { const k = this.between(o, V.at, V.yaw, far); if (k.d < o.r + 0.12) low = Math.max(low, V.at.y + Math.min((groundHeight(o.x, o.z) + o.h + 0.1 - V.at.y) / k.t, 1.3)); }
      p.y = Math.max(p.y, low);
    }
    V.y = V.y === null ? p.y : damp(V.y, p.y, 4, dt); p.y = V.y;
    if (sea && G.rig.solid) { _w.set(V.at.x, y, V.at.z); G.rig.solid(_w, p, p); }
    const flat = Math.hypot(V.at.x - p.x, V.at.z - p.z); V.far = Math.max(0.3, Math.hypot(flat, y - p.y)); V.pitch = -(Math.atan2(p.y - y, flat) + up);
  }
  // how far this thing lies from the line between her and the lens, and how far along it
  between(o, at, f, far) { const x = o.x - at.x, z = o.z - at.z, t = clamp(-(x * Math.sin(f) + z * Math.cos(f)) / far, 0.3, 1.15); return { t, d: Math.hypot(x + Math.sin(f) * far * t, z + Math.cos(f) * far * t) }; }
  // Out over the sea, with the moon or a low sun nearly behind her; round whatever lies in between, and rather not through the middle of her sisters
  toSea(at, far, she) {
    const G = this.game, L = G.atmos.lightDir, d = wrapAngle(Math.atan2(L.x, L.z) - Math.PI), o = L.y < 0.8 && Math.abs(d) < 1.3 ? clamp(d * 0.9, -0.6, 0.6) : this.cam.pos.x > at.x ? 0.3 : -0.3;
    const free = (f) => { let r = 9; for (const q of G.obstacles || []) if (q.h > 0.13) r = Math.min(r, this.between(q, at, f, far).d - q.r); for (const q of (G.landmarks && G.landmarks.stands) || []) if (Math.abs(q.x - at.x) < 5 && Math.abs(q.z - at.z) < 5) r = Math.min(r, this.between(q, at, f, far).d - q.r); return r; }; // (nor through a tuft of sea oats)
    const alone = (f) => { let r = 9; for (const q of G.crowd.agents) if (q.active && q !== she && Math.abs(q.pos.z - at.z) < 6 && Math.abs(q.pos.x - at.x) < 6) r = Math.min(r, this.between(q.pos, at, f, far).d - q.size * 0.9); return r; };
    let best = Math.PI + o, most = -99; if (this.sea) return best;
    for (const k of [o, o * 0.3, -o, o + 0.5, o - 0.5, 0.9, -0.9, 1.3, -1.3]) {
      const w = clamp(k, -1.3, 1.3), f = Math.PI + w, r = Math.min(free(f), 0.3) * 6 + clamp(alone(f), -0.4, 0.5) * 2 - Math.abs(w - o) * 0.5; if (r > most) { most = r; best = f; }
    }
    return best;
  }
  // how much of the picture the headline and the tiles leave free (counted from the top)
  room() { this.wide = innerWidth; this.high = innerHeight; const h = this.el.firstChild.getBoundingClientRect(); this.free = clamp((h.top - (this.el.classList.contains('show') ? 0 : 16)) / Math.max(1, innerHeight), 0.3, 0.75); }
  // the lamp of the title screen, warm and small, at her side; and the place that keeps its colors
  light(dt) {
    const G = this.game, L = G.keyLight, T = TUNE.caught.see, g = G.atmos.grade, n = this.near[this.who], fly = this.stage === 'fly', k = fly ? 1 - ease(this.flyT / 0.9) : this.shine, a = fly ? null : n && n.a, V = this.spot, S = a ? a.size : G.player.size, at = a ? a.pos : G.player.pos;
    _v.copy(at).project(G.camera); const h = (g.hushAt ||= { x: 0.5, y: 0.6, r: 0.3 }), ok = _v.z < 1 && Math.abs(_v.x) < 1.2 && Math.abs(_v.y) < 1.2, d = at.distanceTo(G.camera.position);
    if (ok) { const q = 1 - Math.exp(-dt * 6); h.x = lerp(h.x, _v.x * 0.5 + 0.5, q); h.y = lerp(h.y, _v.y * 0.5 + 0.5, q); h.r = lerp(h.r, clamp(S * 0.75 / Math.max(0.3, d) / Math.tan(G.camera.fov * 0.00872665), 0.16, 0.42), q); }
    if (!L || k <= 0.001 || (!a && !fly)) return;
    const off = S * 1.25; L.position.set(at.x - Math.sin(V.yaw) * off * 0.8 + Math.cos(V.yaw) * off * 0.75, at.y + off * 0.5, at.z - Math.cos(V.yaw) * off * 0.8 - Math.sin(V.yaw) * off * 0.75);
    L.color.set(T.warm); L.distance = Math.max(6, S * 6); L.intensity = (this.sea ? T.lampSea : T.lamp) * k * Math.pow(off, 1.2);
  }

  // ---------------------------------------------------------------- who is there
  // the three nearest turtles she can go on as
  nearest(pos) {
    const G = this.game, id = G.chapterIndex, list = [];
    for (const a of G.crowd.agents) {
      if (!a.active || a.data.guest) continue;
      const dry = a.state === 'run' || a.state === 'lured' || a.state === 'emerge';
      if (id <= 2 ? (this.land && this.dry !== false ? !dry || a.pos.z < 3 : dry || a.pos.z < -112 || a.state === 'taken') : a.sp.id !== G.species.id) continue;
      if (this.asks && !a.data.rid) continue;
      list.push({ a, d: Math.hypot(a.pos.x - pos.x, a.pos.z - pos.z) + (a.state === 'emerge' ? 40 : 0) }); // (along the ground: a gull has her far up)
    }
    return list.sort((x, y) => x.d - y.d).slice(0, 3);
  }
  look() {
    const G = this.game, id = this.id;
    let L = this.nearest(this.at);
    // (all of them are in the water already, or those on the sand are half a beach away and others swim right here: then one of those)
    if (id <= 2 && this.land && (!L.length || L[0].d > 22)) { const on = L; this.dry = false; L = this.nearest(this.at); if (on.length ? !L.length || L[0].d > on[0].d * 0.5 : id === 1 && !L.length) { this.dry = true; L = on; } }
    // (too few left on the sand: some are still digging their way out)
    if (id === 1 && L.length < 3 && !this.asks) { const n = WORLD.nest; for (let i = L.length; i < 3; i++) spawnSibling(G.crowd, G.species, new THREE.Vector3(n.x + rand(-0.8, 0.8), 0, n.z + rand(-0.8, 0.4)), 0); L = this.nearest(this.at); }
    this.came = id === 3 || id === 4 || id === 6 || (id === 2 && !(this.land && this.dry) && !this.asks && (!L.length || L[0].d > 12)); // (her sisters are too far out to be seen. And the school never stays: whoever was nearest is out of the picture a moment later)
    if (this.came) L = this.invite();
    const used = new Set([G.turtleName, G.family, this.mate && this.mate.name].map((x) => NAMES.indexOf(x))); // (never her own name, nor one that is taken)
    this.near = L.map(({ a, d }) => { let i = Math.abs((a.data.rid || Math.floor((a.data.seed || Math.random() * 10) * 7))) % NAMES.length; while (used.has(i)) i = (i + 1) % NAMES.length; used.add(i); return { a, d, name: NAMES[i], fact: this.fact(a, d) }; });
  }
  fact(a, d) {
    if (this.land && this.dry !== false) { if (a.state === 'emerge') return 'last one out'; if (a.state === 'lured') return 'lost by the lights'; const n = Math.max(1, Math.round(a.pos.z / 0.9)), v = a.data.speed || 1.6; return `${v > 1.75 ? 'quick' : v < 1.45 ? 'stubborn' : 'strong'} · ${n} steps from the sea`; }
    return this.id <= 2 ? (a.pos.z < -60 ? 'far out already' : 'close by') : this.id === 6 ? 'on her way home too' : this.id === 4 ? 'from the school' : 'just as big as she was';
  }
  // out at sea there is nobody near: three of her size come swimming in past the lens, side by side, and look round at it. In open water: the lens
  // looks out over them, never at the wall of a reef, and never down on their backs
  invite() {
    const G = this.game, P = G.player, S = P.size, T = TUNE.caught.see, c = this.cam.pos, out = [], tv = Math.tan(T.fov * 0.00872665), asp = innerWidth / Math.max(1, innerHeight);
    const far = (S * 1.7) / (clamp((T.wide * 1.78) / asp, T.wide, 0.5) * 2 * tv * asp), rock = (G.reef && G.reef.solids) || [], m = new THREE.Vector3(), p = new THREE.Vector3();
    let dz = 0; if (this.id === 6) for (let k = 0; k < 9 && [...NETS, ...LANES].some((q) => Math.abs(q.z - c.z - dz) < 15 + far); ) { dz = (++k & 1 ? 1 : -1) * Math.ceil(k / 2) * 9; } // (not in a net's way, nor a boat's)
    const f0 = Math.atan2(this.at.x - c.x, this.at.z - c.z), L = { x: c.x, z: c.z + dz };
    const mid = (f) => { const x = L.x + Math.sin(f) * far, z = L.z + Math.cos(f) * far, g = groundHeight(x, z), top = surfaceHeight(x, z, G.time) - S * 1.5 - 0.7; return m.set(x, Math.min(Math.max(this.at.y, g + S * 1.7 + 0.5), top), z); };
    const room = (f) => { mid(f); let r = Math.min(4, m.y - groundHeight(m.x, m.z) - S * 1.2, m.y - groundHeight(L.x, L.z) - S * 0.6); for (const [u, w] of [[0, 0], [0, 2.2], [0, -2.2], [0.35, 0], [0.7, 0], [1, 0], [-0.8, 0]]) { p.set(m.x - Math.sin(f) * far * u - Math.cos(f) * w * S, m.y, m.z - Math.cos(f) * far * u + Math.sin(f) * w * S); for (const q of rock) r = Math.min(r, Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z) - q.r - S * 0.5); } return Math.min(r, 3); };
    let f = f0, best = -99; for (let i = 0; i < 16; i++) { const w = f0 + (i & 1 ? 1 : -1) * Math.ceil(i / 2) * 0.3927, r = room(w) - 0.55 * Math.abs(wrapAngle(w - f0)); if (r > best) { best = r; f = w; } }
    this.side = f; mid(f); const y = m.y, sx = -Math.cos(f), sz = Math.sin(f), fx = Math.sin(f), fz = Math.cos(f);
    for (let i = 0; i < 3; i++) {
      const w = (i - 1) * 2.2 * S, back = i === 1 ? 0 : S * 1.1, x = m.x + sx * w + fx * back, z = m.z + sz * w + fz * back;
      p.set(L.x + sx * (i - 1) * (S * 1.7 + 0.8) - fx * (S * 1.5 + 0.7), y - (i === 1 ? S * 1.5 + 0.5 : S * 0.3), L.z + sz * (i - 1) * (S * 1.7 + 0.8) - fz * (S * 1.5 + 0.7)); p.y = this.wet(p, S); // (from beside the lens and from under it)
      const a = G.crowd.spawn(G.species, P.growth > 0.5 ? 1 : 0, p); if (!a) break;
      a.size = S; a.mode = 'swim'; a.state = 'guest'; a.yaw = f; a.phase = rand(0, 1); a.data = { guest: true, seed: rand(0, 100), slot: new THREE.Vector3(x, 0, z), y: y + S * [0.34, 0, -0.2][i], t: 0, yaw: f + (i - 1) * 0.5, turn: [0.75, -0.6, -0.8][i], mid: i === 1, bow: 0 };
      this.guests.push(a); out.push({ a, d: i === 1 ? 1 : 2 + i });
    }
    return out.sort((x, y) => x.d - y.d);
  }
  // The one she looks at comes to the middle and the other makes room for her, behind her. The lens stays, and all three stay in the picture
  forward(a) {
    const m = this.guests.find((g) => g.active && g.data.mid); if (!m || m === a || !a.data.slot) return;
    for (const k of ['slot', 'y', 'yaw', 'mid']) { const v = a.data[k]; a.data[k] = m.data[k]; m.data[k] = v; } const t = a.data.turn; a.data.turn = -t * 0.75; m.data.turn = -t; a.data.bow = -1; m.data.bow = 1;
  }
  wet(p, S) { return clamp(p.y, groundHeight(p.x, p.z) + S * 0.8, surfaceHeight(p.x, p.z, this.game.time) - S * 0.7); }
  swimGuests(dt) {
    if (!this.guests.length) return;
    const G = this.game, stay = this.on && this.stage !== 'fly';
    for (const a of this.guests) {
      if (!a.active || !a.data.guest) continue;
      const D = a.data; D.t += dt;
      if (stay) { const w = D.t * 0.5 + D.seed, q = a.size * 0.12; _v.copy(D.slot); _v.x += Math.sin(w) * q; _v.z += Math.cos(w * 0.8) * q; _v.y = D.y + Math.sin(D.t * 0.8 + D.seed) * q;
        if (D.bow) { const e = clamp(Math.hypot(D.slot.x - a.pos.x, D.slot.z - a.pos.z) / (a.size * 2.2), 0, 1), h = 4 * e * (1 - e) * a.size * D.bow; _v.x += Math.sin(this.side) * h; _v.z += Math.cos(this.side) * h; if (e < 0.12) D.bow = 0; } }
      else { D.off = (D.off || 0) + dt; _v.set(a.pos.x + Math.sin(D.yaw) * 9, a.pos.y, a.pos.z + Math.cos(D.yaw) * 9); if (D.off > 9 || !G.chapter || G.chapter !== this.ch) { a.active = false; continue; } }
      _v.sub(a.pos); const d = _v.length(), v = Math.min(4.5 + 3 * a.size, d * 1.5); a.vel.lerp(_v.multiplyScalar(v / Math.max(d, 0.01)), 1 - Math.exp(-dt * 3)); a.pos.addScaledVector(a.vel, dt);
      a.pos.y = this.wet(a.pos, a.size);
      const sp = a.vel.length(), C = this.cam.pos, to = !stay || d > a.size * 1.6 ? Math.atan2(a.vel.x, a.vel.z) : Math.atan2(C.x - a.pos.x, C.z - a.pos.z) + D.turn, turn = clamp(wrapAngle(to - a.yaw), -2.6 * dt, 2.6 * dt);
      a.yaw += turn; a.pitch = damp(a.pitch, clamp(a.vel.y / Math.max(sp, 1), -0.5, 0.5), 3, dt); a.roll = damp(a.roll, -turn / Math.max(dt, 1e-3) * 0.25, 3, dt);
      a.phase += dt * (0.32 + sp * 0.12); a.amp = 0.6 + Math.min(0.4, sp * 0.12); a.glide = 0.2;
    }
    this.guests = this.guests.filter((a) => a.active && a.data.guest);
  }

  // ---------------------------------------------------------------- the four tiles
  build() {
    if (this.el) return;
    const el = (this.el = document.createElement('div')); el.id = 'caught'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-hidden', 'true');
    el.innerHTML = `<h2></h2><p class="ct-sub"></p><div class="ct-row">${TILES.map((k, i) => `<button class="ct-tile" data-k="${k}"><kbd>${i + 1}</kbd><b></b><span></span>${i ? '' : '<i class="ct-time"></i>'}</button>`).join('')}</div>`;
    const m = (this.markBox = document.createElement('div')); m.id = 'caughtMarks'; m.innerHTML = '<div class="ct-mark"><i></i><b></b></div>'.repeat(3);
    document.body.append(m, el);
    this.tile = [...el.querySelectorAll('.ct-tile')]; this.mark = [...m.children];
    this.tile.forEach((b, i) => { b.onclick = () => { b.blur(); this.sel = i; this.choose(); }; b.onmouseenter = () => { if (this.stage === 'choose') { this.sel = i; this.draw(); } }; });
    this.mark.forEach((b, i) => { b.onclick = () => this.pick(i); });
  }
  // what has happened, and how many are left (the same number as in the corner of the screen)
  say(word) {
    const G = this.game, h = `${SAY[this.how][0]} ${G.turtleName || 'Nokomis'}`, all = G.stats.siblingsTotal || 0, n = this.id === 1 ? sistersLeft(G) : 0, m = this.mate;
    const sub = this.id === 1 ? (n > 1 ? `${n}${all >= n ? ` of ${all}` : ''} siblings are still on their way` : 'There are more of them') : this.id === 2 ? 'Her sisters are still swimming' : 'She was not alone out here';
    if (word) this.told_ = word; const text = this.told_ || (this.seen && !this.near.length && !(this.id === 1 && n > 1) ? 'The sea has room for another' : sub), [H, S] = this.el.children;
    if (H.textContent !== h) H.textContent = h; if (S.textContent !== text) S.textContent = text; this.el.classList.toggle('timed', !!m);
  }
  tiles() {
    const G = this.game, C = TUNE.caught;
    this.stage = 'choose'; this.left = C.wait; this.shown = this.t; this.sayT = 0.5; this.say();
    this.draw(); this.el.setAttribute('aria-hidden', 'false'); this.el.classList.add('show'); this.markBox.classList.add('show');
    this.wasLocked = G.input.locked; G.input.unlock(); // (the mouse is hers: main.js does not take this for a pause)
    if (G.audio.note) { G.audio.note(0, 0.16); }
  }
  // from the pause panel: this part once more. (What she has grown stays, and nobody else's beach begins anew)
  again() { this.did = 'stuck'; this.hide(); if (this.wasLocked) this.game.input.lock(); this.dry = true; this.seen = true; this.over(true); }
  // where she would begin again, and what it says there
  place() { return this.id === 1 ? 'the nest' : this.id === 2 ? 'the shore' : this.id === 3 ? 'the reef' : this.id === 4 ? 'the school' : 'the deep water'; }
  draw() {
    const m = this.mate, a = this.near[this.who], T = this.tile, set = (i, b, s) => { T[i].querySelector('b').textContent = b; T[i].querySelector('span').textContent = s; };
    set(0, a ? `Go on as ${a.name}` : 'Go on', a ? a.fact : `from ${this.place()}`);
    set(1, 'Start over', m ? `from ${this.place()}` : this.id === 1 ? 'back to the nest, all of them' : this.id === 2 ? 'back to the nest' : `from ${this.place()}`);
    set(2, 'Play together', m && this.mateLate ? `${m.name} is still on her way` : m ? `${m.mode === 'land' ? 'run' : 'swim'} to ${m.name}` : this.game.net.active ? 'the room is open, wait here' : 'ask a friend to join you');
    set(3, 'Mini games', 'a race or two, her place is kept');
    T.forEach((b, i) => b.classList.toggle('on', i === this.sel));
  }
  wait(dt) {
    // (the other one has left, or somebody has come in, while she is thinking: the four tiles know of it, and so does the clock on the first)
    const m = this.mate; if (m !== this.with) { const was = this.with; this.with = m; this.left = TUNE.caught.wait; this.say(m ? `${m.name} is here and plays on` : `${was.name || 'Your friend'} has left. Take your time`); this.draw(); }
    if (m) { this.left -= dt; this.tile[0].style.setProperty('--left', clamp(this.left / TUNE.caught.wait, 0, 1).toFixed(3)); if (this.left <= 0) { this.sel = 0; this.choose(); return; } }
    const new_ = this.still();
    if ((this.sayT -= dt) < 0 || new_) { this.sayT = 0.5; for (const n of this.near) n.fact = this.fact(n.a, n.d); this.say(); this.draw(); }
  }
  // someone she could go on as was taken, or reached the water, while she was thinking
  still() {
    if (!this.near.some((n) => !n.a.active || n.a.state === 'taken' || (!this.sea && n.a.pos.z < 1))) return false;
    const was = this.near[this.who]; this.look2(); const i = this.near.findIndex((n) => was && n.a === was.a); this.who = i >= 0 ? i : 0; return true;
  }
  // (the same names stay with the same turtles)
  look2() { const old = new Map(this.near.map((n) => [n.a, n.name])); if (this.came) { this.near = this.near.filter((n) => n.a.active); return; } this.look(); const used = new Set(this.near.filter((n) => old.has(n.a)).map((n) => old.get(n.a))); for (const n of this.near) if (old.has(n.a)) n.name = old.get(n.a); else if (used.has(n.name)) { n.name = NAMES.find((x) => !used.has(x)) || n.name; used.add(n.name); } }

  // their names and a ring round each, over the picture
  // (whoever is out of the picture has her name at the edge of it, on the side where she is)
  marks() {
    const G = this.game, on = this.stage === 'choose' || this.stage === 'ask', cam = G.camera, W = innerWidth, H = innerHeight, side = [0, 0]; if (!this.mark) return;
    const at = this.near[this.who] ? _d.copy(this.near[this.who].a.pos).project(cam).y : 0, mid = clamp(((1 - at) / 2) * H, H * 0.16, H * this.free - 40);
    this.mark.forEach((e, i) => {
      const n = this.near[i], me = i === this.who; if (!on || !n) { e.style.opacity = 0; e.style.pointerEvents = 'none'; return; }
      _v.copy(n.a.pos); if (n.a.shift) { _v.x += n.a.sx; _v.z += n.a.sz; } if (!this.sea) _v.y += 0.05; // (one that makes way for the lens is drawn a little aside)
      const d = _v.distanceTo(cam.position); _w.copy(_v).applyMatrix4(cam.matrixWorldInverse); _v.project(cam);
      const x = ((_v.x + 1) / 2) * W, y = ((1 - _v.y) / 2) * H, r = clamp((n.a.size * (me ? 2 : 1.7) / Math.max(d, 0.3)) * H / (2 * Math.tan(cam.fov * 0.00873)), 26, W * 0.6);
      const ok = _v.z < 1 && x > 40 && x < W - 40 && y > 34 && y < H * this.free + 6; let px = x, py = y;
      if (!ok) { const s = _w.x < 0 ? 0 : 1; px = s ? W - 26 : 26; py = clamp(mid + side[s]++ * 30, 40, H * this.free - 14); }
      e.style.opacity = ok ? (me ? 1 : 0.7) : me ? 0 : 0.82; e.classList.toggle('on', me); e.classList.toggle('left', !ok && _w.x < 0); e.classList.toggle('right', !ok && _w.x >= 0); e.style.pointerEvents = me ? 'none' : 'auto';
      e.style.transform = `translate(${px.toFixed(1)}px, ${py.toFixed(1)}px)`; e.style.setProperty('--r', `${r.toFixed(0)}px`);
      if (e.lastChild.textContent !== n.name) e.lastChild.textContent = n.name;
      n.px = ok ? px : _w.x < 0 ? -1e3 : W + 1e3; n.sx = ok ? px : null; n.sy = py - r * 0.31;
    });
    // (two names would lie on each other: only that of the chosen one is written)
    if (on) this.near.forEach((n, i) => { const c = this.near[this.who], hit = i !== this.who && this.near.some((m, j) => (m === c || j < i) && m !== n && m.sx !== null && n.sx !== null && Math.abs(m.sx - n.sx) < 74 && Math.abs(m.sy - n.sy) < 40); if (this.mark[i]) this.mark[i].lastChild.style.opacity = hit ? 0 : ''; });
  }

  key(e) {
    if (!this.on || this.stage === 'fly' || this.game.paused || (e.target && e.target.tagName === 'INPUT')) return;
    const k = e.code, G = this.game;
    if (/^(Digit[1-4]|Numpad[1-4]|Key[ADWSGPMTE]|Arrow|Enter|NumpadEnter|Space|Escape)/.test(k)) { e.stopPropagation(); e.preventDefault(); } else return;
    if (k === 'Escape') { if (this.stage === 'choose') G.pause(); return; }
    if (this.stage !== 'choose' || e.repeat) { if (HOLDS.includes(k) && this.held) this.held.add(k); return; }
    const d = /^(?:Digit|Numpad)([1-4])$/.exec(k);
    if (d) { this.sel = +d[1] - 1; this.choose(); return; }
    // (the arrow keys go where the arrows beside the names point: to the sister on that side. The four tiles have A and D, 1 to 4 and the mouse)
    const way = k === 'ArrowLeft' ? -1 : k === 'ArrowRight' ? 1 : 0; if (way && this.near.length > 1) { this.pick(this.beside(way)); return; }
    if (k === 'KeyA' || way < 0) { this.sel = (this.sel + 3) % 4; this.draw(); } else if (k === 'KeyD' || way > 0) { this.sel = (this.sel + 1) % 4; this.draw(); }
    else if (k === 'KeyW' || k === 'ArrowUp') this.pick(this.who + 1); else if (k === 'KeyS' || k === 'ArrowDown') this.pick(this.who - 1);
    else if (HOLDS.includes(k)) { if ((k === 'Space' && this.t - this.shown < TUNE.caught.guard) || (this.held && this.held.has(k))) return; this.choose(); }
  }
  // the next one on that side of the picture, as the names stand there now; past the last of them it goes on from the other side
  beside(way) {
    const c = this.near[this.who], x0 = c && c.px !== undefined ? c.px : innerWidth / 2, L = this.near.map((n, i) => ({ i, d: ((n.px ?? 0) - x0) * way })).filter((q) => q.i !== this.who).sort((a, b) => a.d - b.d);
    return (L.find((q) => q.d > 0) || L[0]).i;
  }
  // the next of the three (W and S, or a click on her ring)
  pick(i) { const n = this.near.length; if (!n || this.stage !== 'choose') return; this.who = (i + n) % n; this.sel = 0; this.forward(this.near[this.who].a); this.draw(); if (this.game.audio.note) this.game.audio.note(1 + this.who, 0.14); }

  // ---------------------------------------------------------------- what she chose
  choose(what = TILES[this.sel]) {
    if (this.stage !== 'choose') return;
    const G = this.game, m = this.mate; this.did = what;
    if (this.wasLocked) G.input.lock();
    if (what === 'games') { this.games(); return; }
    if (what === 'two' && !m) { this.invited(); what = 'go'; }
    if (what === 'go') { const n = this.near[this.who]; if (n) this.take(n); else this.over(true); return; }
    if (what === 'two') { this.toMate(m); return; }
    this.over(!!m);
  }
  // one of the three. (Where the other window has the say about them, it is asked first)
  take(n) {
    const G = this.game;
    if (this.asks) { this.stage = 'ask'; this.sent = { rid: n.a.data.rid, n, at: performance.now(), tries: (this.sent ? this.sent.tries : 0) + 1 }; G.net.event('caught', { k: 'take', rid: n.a.data.rid, c: this.id }); return; }
    this.become(n);
  }
  told(ok, rid) {
    const s = this.sent; if (this.stage !== 'ask' || !s || s.rid !== rid) return;
    if (ok && s.n) { this.become(s.n); return; }
    this.near = this.near.filter((n) => n !== s.n); this.who = 0; // (somebody else has her already: the next one, and no question)
    if (this.near.length && s.tries < 3) this.take(this.near[0]); else this.over(true);
  }
  become(n) {
    const G = this.game, a = n.a, P = G.player, yaw = a.yaw, size = a.size, p = a.pos.clone(), v = a.vel.length();
    a.active = false; if (a.data.guest) a.data.guest = false;
    if (this.dry === false) this.land = false;
    G.callHer(n.name); // (that is who she is now: in the corner, for her friend, in the book)
    this.revive(p, this.land ? Math.PI : yaw, this.land ? 'land' : 'swim');
    P.yaw = yaw; if (this.land) P.landSpeed = Math.min(1.8, v || 1.4); else P.vel.set(Math.sin(yaw), 0, Math.cos(yaw)).multiplyScalar(Math.min(v, 3));
    this.grow = size / Math.max(0.01, P.size); this.takeOff(n.name, 'sister');
  }
  // her own turtle again, whole, at this place
  revive(p, yaw, mode) {
    const G = this.game, P = G.player, r = G.rig; _w.copy(r.pos); _v.copy(r.look);
    try { this.ch.onDeath(); } catch (e) { console.error('after a loss', e); } // (the chapter tidies up what held her)
    if (G.parts.traffic) G.parts.traffic.unflat(); // (a wheel or a board pressed the one before flat, not her)
    G.dying = false; P.lockAnim = null; P.visible = true; P.alive = true; P.health = P.maxHealth; P.breath = 1; P.stamina = 1; P.entangled = null; P.grabbed = false; P.aloft = 0; P.slowT = 0; P.lastHurt = null;
    P.placeAt(p, yaw, mode); if (mode === 'land') P.pos.y = groundHeight(p.x, p.z); else P.pos.y = this.wet(P.pos, P.size); P.prevPos.copy(P.pos);
    P.invuln = TUNE.caught.peace + TUNE.caught.fly; P.auto = { forward: true, back: false, left: false, right: false, rise: false, dive: false, dash: false, sprint: false }; P.control = false;
    r.pos.copy(_w); r.look.copy(_v);
  }
  // the lens goes over to her in one arc, the colors come back, and she is in her hands a little before it is there
  takeOff(name, how) {
    const G = this.game, P = G.player, r = G.rig; this.stage = 'fly'; this.flyT = 0; this.given = false; this.name = name; this.hide();
    this.from.pos.copy(r.pos); this.from.look.copy(r.look); this.from.fov = r.fov; this.far = this.from.pos.distanceTo(P.pos);
    this.long = lerp(TUNE.caught.fly * 0.75, TUNE.caught.fly, smoothstep(3, 14, this.far));
    // (a lens that looks her in the face goes round her, not through her)
    _v.copy(r.pos).sub(P.pos).setY(0).normalize(); const f = { x: Math.sin(P.yaw), z: Math.cos(P.yaw) }, s = _v.x * f.z - _v.z * f.x >= 0 ? 1 : -1; this.round = smoothstep(-0.4, 0.5, _v.x * f.x + _v.z * f.z) * P.size * 3.4 * s; this.bow = { x: f.z, z: -f.x };
    G.audio.chirp(); G.particles.glow.burst(P.pos, 18, 1.4, 0.9, 0.04 + P.size * 0.03);
    if (this.mate) G.net.event('caught', { k: 'back', how, n: name || '' });
    this.log.push({ how: this.how, ch: this.id, did: this.did, t: +this.t.toFixed(2) }); if (this.log.length > 20) this.log.shift();
  }
  fly(dt) {
    const G = this.game, P = G.player, r = G.rig, T = this.long, c = this.cam; this.flyT += dt; const t = this.flyT, k = ease(t / T);
    P.displayScale = lerp(this.grow ?? 1, 1, ease(t / 0.8));
    c.pos.copy(this.from.pos); c.pos.y += Math.sin(k * Math.PI) * clamp(this.far * 0.35, this.land ? 0.8 : 0.5, 6) * (this.land ? 1 : 0.5);
    if (this.round) { const q = Math.sin(k * Math.PI) * this.round; c.pos.x += this.bow.x * q; c.pos.z += this.bow.z * q; }
    if (!this.land) c.pos.y = Math.min(c.pos.y, surfaceHeight(c.pos.x, c.pos.z, G.time) - 0.5);
    c.look.lerpVectors(this.from.look, P.pos, ease(t / (T * 0.55))); c.fov = this.from.fov;
    // (its own place behind her is worked out anew each frame: she is on her way already)
    if (r.desired) { c.look.lerp(r.desiredLook, k); }
    r.override = c; r.blend = 1 - k; c.follow = 60;
    if (!this.given && t > T - 0.35) { this.given = true; P.control = true; P.auto = { ...P.auto, forward: false }; if (this.name) G.ui.toast(`Go on, ${this.name}`, 'good', true); }
    if (t >= T) { r.override = null; r.blend = 0; P.displayScale = 1; this.close(false); }
  }

  // from the beginning of this part. here: only she goes back, the world stays as it is (for two, or if there is nobody to go on as)
  over(here) {
    const G = this.game, P = G.player, n = WORLD.nest;
    if (here) {
      const g = this.id === 4 && G.chapter.groups && G.chapter.groups[0]; // (back among the ones she leads)
      const at = { 1: [n.x + (G.net.slot && this.mate ? 0.5 : 0), 0, n.z - 1.7], 2: [0, -0.3, -1.5], 3: [0, -4, -100], 4: g ? [g.x, g.y, g.z + 7] : [-90, -13, -922], 6: [n.x, -14, -700] }[this.id];
      this.jump(new THREE.Vector3(...at), this.id === 6 ? 0 : Math.PI, this.id === 1 ? 'land' : 'swim', 'start'); return;
    }
    if (this.id <= 2) G.callHer(null); // (a new clutch: the first of them has the name she was given)
    const first = firstOf(this.id) || 1, id = this.id; // (not the egg again: up on the sand, where the run begins)
    this.revive(P.pos.clone(), P.yaw, P.mode === 'locked' ? (this.land ? 'land' : 'swim') : P.mode); P.visible = false;
    this.did = 'over'; this.hide(); this.on = false; this.stage = 'off'; document.body.classList.remove('caught');
    G.goto(first, { alone: true, put: () => {
      P.visible = true; P.displayScale = 1; G.rig.override = null; G.crowd.clear();
      if (id <= 2) { G.stats.siblingsLost = 0; G.stats.siblingsSaved = 0; G.stats.siblingsTotal = 0; P.placeAt(new THREE.Vector3(0, 0, 90), Math.PI, 'land'); }
      if (id === 3) { P.growth = 0; P.placeAt(new THREE.Vector3(0, -4, -100), Math.PI, 'swim'); }
    } });
  }
  // is the other one in an earlier part, out at sea? Nobody goes back there: her eggs would have a second father
  get mateLate() { const c = this.game.passage.mateCh; return this.id >= 3 && c >= 0 && c < this.id; }
  // to the other one's side, wherever she is by now
  toMate(Q) {
    const G = this.game, P = G.player, ch = G.passage.mateCh;
    if (this.mateLate) { G.ui.toast(`${Q.name} is still on her way`, 'good', true); this.over(true); return; }
    if (ch !== undefined && ch >= 0 && ch < TODAY && ch !== this.id && ch >= 1 && ch <= 7) {
      const side = (G.net.slot ? 1 : -1) * Math.max(0.5, P.size * 1.1), put = () => { P.visible = true; P.displayScale = 1; G.rig.override = null; };
      this.revive(P.pos.clone(), P.yaw, this.land ? 'land' : 'swim'); P.visible = false; this.hide(); this.on = false; this.stage = 'off'; document.body.classList.remove('caught');
      G.net.event('caught', { k: 'back', how: 'side', n: '' });
      G.goto(ch, { follow: true, put, then: () => { if (Q.visible && (ch < 4 || ch === 5 || G.passage.mateIs(ch))) { P.placeAt(Q.pos.clone().add(_v.set(side, 0, 0)), Q.yaw, Q.mode === 'land' ? 'land' : 'swim'); G.rig.snap(P); } } }); return;
    }
    const side = (G.net.slot ? 1 : -1) * Math.max(0.5, P.size * 1.1); this.jump(Q.pos.clone().add(_v.set(side, 0, 0)), Q.yaw, Q.mode === 'land' ? 'land' : 'swim', 'side');
  }
  // over there: too far to fly, so the sand or the light goes over the lens for a moment
  jump(p, yaw, mode, how) {
    const G = this.game, C = G.passage.covers; this.to = { p, yaw, mode, how };
    if (p.distanceTo(this.cam.pos) < 16) { this.land_(); return; }
    const kind = mode === 'land' ? 'sand' : 'glare'; G.passage.tint(kind); this.hide(); this.stage = 'shut'; this.shutT = this.t; C.close(kind, 0.4, 0.97); this.covered = true;
  }
  land_() {
    const G = this.game, { p, yaw, mode, how } = this.to; this.land = mode === 'land';
    this.revive(p, yaw, mode); this.grow = 1;
    if (this.covered) { this.covered = false; G.rig.override = null; G.rig.snap(G.player); G.skyfx.cutCube(); G.atmos.grade.cut = 2; G.passage.covers.open(0.7); }
    this.takeOff('', how); if (how !== 'side' && !this.mate) return; if (how === 'side' && this.mate) G.ui.toast(`Beside ${this.mate.name} again`, 'good');
  }
  // the room is opened and she plays on meanwhile
  invited() {
    const G = this.game, N = G.net;
    if (N.status === 'off') G.coop.host();
    const link = N.link ? N.link() : location.href; try { navigator.clipboard.writeText(link).then(() => G.ui.toast('Link copied. Send it to a friend', 'good', true), () => G.ui.toast('Room open. Its link is on the pause panel', 'good', true)); } catch (e) { /* no clipboard here */ }
  }
  // a race or two. Her life is written down first, and waits on the title screen as always
  games() {
    const G = this.game, T = G.today, P = G.player; if (!T) return;
    const n = this.near[this.who], p = n ? n.a.pos.clone() : this.at.clone();
    this.revive(p, Math.PI, this.land ? 'land' : 'swim'); P.control = true; G.remember(); G.offerCarry(); P.visible = false;
    this.hide(); this.on = false; this.stage = 'off'; document.body.classList.remove('caught');
    if (this.mate) G.net.event('caught', { k: 'games' });
    T.outingDay = T.day; T.ledBy = null;
    G.goto(TODAY, { put: () => { P.visible = true; P.displayScale = 1; P.growth = 1; G.rig.override = null; } }).then(() => { if (G.chapterIndex === TODAY && G.play && G.play.showPick) G.play.showPick(true); });
  }

  // Her friend has set out for the next part of their life while she is still being asked (passage.js): she goes along as the sister she is
  // looking at, at the same moment and through the same picture, and the lens sets out from where it stands
  along() {
    const G = this.game, P = G.player, n = this.stage !== 'taken' && this.near[this.who]; if (!this.on || this.id < 3 || this.land || this.stage === 'shut') return false;
    if (this.stage !== 'fly') { if (n) this.become(n); else { this.revive(P.pos.clone(), P.yaw, 'swim'); this.takeOff('', 'side'); } }
    P.displayScale = 1; P.auto = { ...P.auto, forward: false }; P.control = true; this.close(false); return true;
  }

  hide() { if (!this.el) return; this.el.classList.remove('show'); this.markBox.classList.remove('show'); this.el.setAttribute('aria-hidden', 'true'); }
  close(cut) {
    const G = this.game, P = G.player; if (!this.on) return;
    this.hide(); this.on = false; this.stage = 'off'; G.dying = false; this.near = []; document.body.classList.remove('caught');
    if (cut) { // (the story went on without her choice: she is simply there again)
      if (G.rig.override === this.cam) G.rig.override = null; P.visible = true; P.alive = true; P.health = P.maxHealth; P.breath = 1; P.lockAnim = null; P.displayScale = 1; P.entangled = null; if (P.mode === 'locked') P.mode = this.land ? 'land' : 'swim'; P.invuln = Math.max(P.invuln, TUNE.caught.peace);
      if (this.covered) { this.covered = false; G.passage.covers.drop(); }
    }
  }

  // ---------------------------------------------------------------- from the other window (coop.js)
  hear(d, from) {
    const G = this.game, Q = G.coop.partner; if (!d || !Q || G.state !== 'play') return;
    if (d.k === 'out') {
      const s = SAY[d.how] || SAY.hurt; if (G.chapterIndex < TODAY) G.ui.toast(`${s[1]} ${Q.name}. She will be back in a moment`, 'meh', true);
      if (d.c <= 2 && G.world.leads && !this.on) G.stats.siblingsLost = (G.stats.siblingsLost || 0) + 1;
      G.coop.partnerOut = true;
    } else if (d.k === 'back') {
      G.coop.partnerOut = false; if (G.chapterIndex >= TODAY) return;
      const n = typeof d.n === 'string' && NAMES.includes(d.n) ? d.n : ''; G.ui.toast(n && n !== Q.name ? `${Q.name} is back as ${n}` : `${Q.name} is back`, 'good', true); if (n) { Q.name = n; G.coop.refreshPanel(); } G.audio.chirp();
    } else if (d.k === 'games') { G.coop.partnerOut = false; G.ui.toast(`${Q.name} is off to the games`, 'meh', true); }
    else if (d.k === 'take') {
      // (this window has the say: is that sister still free?)
      const a = typeof d.rid === 'number' && d.c === G.chapterIndex && G.crowd.agents.find((x) => x.active && x.data.rid === d.rid), ok = !!a && a.state !== 'taken' && !(this.on && this.stage === 'ask');
      if (ok) a.active = false;
      G.net.event('caught', { k: 'took', rid: d.rid, ok: ok ? 1 : 0 });
    } else if (d.k === 'took') this.told(!!d.ok, d.rid);
  }
}
