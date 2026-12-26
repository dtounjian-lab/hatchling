// The cove: a hollow of pale sand in a ring of tall stones that belongs to the two of them, for good.
//   putting down  E over the sand and she hangs still above it, whatever she found in her flippers. The mouse or the arrows
//                 say where, E lets go, Q brings the next thing out of the chest. Space, W, Esc, R or doing nothing: she swims on
//   kept          every thing is a record of its own in game.home ("cove.i.<key>"). Putting one down takes it out of the
//                 chest and writes the record in one and the same message; taking one up does both back, and only for
//                 whoever is first. A thing in her flippers is still in the chest. So nothing can be lost, whatever breaks
//   the crab      once a day, when nobody is near, it walks off wearing one of their things and hides (record "cove.crab").
//                 First to touch it gets a point and a find, and the thing goes back where it lay
// It is a place and not a game: T or the title screen only bring them to the way in, and the round is over before it starts.
import * as THREE from 'three';
import { COVE as C } from '../tune.js';
import { CovePlace } from '../cove-place.js';
import { CoveThings, CoveTracks } from '../cove-things.js';
import { CrabBody, CrabMind, STATES } from '../cove-crab.js';
import { Tags } from '../../today/tags.js';
import { dayRandom, dateLabel } from '../../today/day.js';
import { resolve } from '../../world/colliders.js';
import { groundHeight } from '../../world/terrain.js';
import { clamp, damp, smoothstep, wrapAngle } from '../../core/util.js';

const V = () => new THREE.Vector3();
const _a = V(), _b = V(), _gold = new THREE.Color(1, 0.85, 0.5), NONE = Object.freeze({});
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const low = (s) => s[0].toLowerCase() + s.slice(1);
const fin = (...n) => n.every(Number.isFinite), cm = (v) => Math.round(v * 100) / 100;
// what it would rather be seen in
const VAIN = { duck: 9, gnome: 9, cup: 6, lantern: 6, bell: 6, flipflop: 7, sailboat: 7, compass: 4, crown_conch: 3, sand_dollar: 3 };
const FIRST = ['glass_cobalt', 'duck', 'scallop'];
const CSS = `
.cove-watch { position: absolute; left: 50%; bottom: 128px; transform: translateX(-50%); padding: 5px 16px; border-radius: 18px; background: rgba(4,26,36,0.42); color: #fff; font-size: 15px; white-space: nowrap; opacity: 0; transition: opacity 0.3s; pointer-events: none; text-shadow: 0 1px 8px rgba(0,0,0,0.6); }
.cove-watch.on { opacity: 1; } .cove-watch b { font-weight: 500; font-variant-numeric: tabular-nums; color: var(--moon); margin-left: 7px; }
.cove-flash { position: fixed; inset: 0; z-index: 40; background: #fffdf4; opacity: 0; pointer-events: none; transition: opacity 0.5s; }
.cove-print { position: fixed; left: 50%; top: 46%; z-index: 41; width: min(560px, 62vw); padding: 12px 12px 0; background: #fffdf6; color: #24333a; font-family: var(--display); font-size: 19px; line-height: 46px; text-align: center; box-shadow: 0 24px 60px rgba(0,20,30,0.5); opacity: 0; transform: translate(-50%, -40%) rotate(-7deg) scale(0.86); transition: opacity 0.35s, transform 0.5s cubic-bezier(0.2, 1.3, 0.4, 1); pointer-events: none; }
.cove-print.on { opacity: 1; transform: translate(-50%, -50%) rotate(-2.5deg); } .cove-print img { display: block; width: 100%; }
body.cove-shot #hud, body.cove-shot .today-tag { opacity: 0 !important; transition: none !important; }
body.in-cove #hudObjective, body.in-cove #hudCompass, body.in-cove #tips, body.in-cove .today-list, body.in-cove .today-tag:not(.cove-tag) { opacity: 0 !important; transition: opacity 0.3s; }
.today-tag.cove-tag { font-family: var(--display); font-size: 17px; color: #fff8e6; }
.play-key i.cove-gap { display: inline-block; width: 22px; }`;
const GAP = '<i class="cove-gap"></i>';

class CoveWorld {
  constructor(play) {
    this.play = play; const G = (this.game = play.game);
    this.place = new CovePlace(G); const p = this.place, floor = (x, z) => p.floorY(x, z);
    this.things = new CoveThings(G, p.group, p); this.tracks = new CoveTracks(p.group);
    this.body = new CrabBody(G.scene, floor); this.mind = new CrabMind(p); this.mind.heard = (st) => this.crabSays(st);
    this.items = new Map(); this.drops = new Map(); this.wait = new Map(); this.last = {}; // (what lies there, what is on its way down, what the room has not answered yet)
    this.tags = new Tags(4, 'cove-tag'); this.hand = null; this.her = null; this.shot = null; this.lent = null; this.flight = null;
    this.mx = this.my = 0; this.tick = 0; this.sendT = 0; this.crabT = 0; this.watchT = 0; this.away = 99; this.told = ''; this.clock = null; this.day = ''; this.feel = { hide: 1, tall: 0, low: 0, bare: 0, own: 1, hands: 0, look: null }; this.homeT = 0; this.shelf = [];
    this.eyeMe = { pos: null, fwd: V() }; this.eyeHer = { pos: null, fwd: V() }; this.eyes = []; this.lens = { pos: V(), look: V(), fov: 56, follow: 7, lambda: 5 };
    if (!document.getElementById('cove-css')) { const s = document.createElement('style'); s.id = 'cove-css'; s.textContent = CSS; document.head.append(s); }
    const el = (c, box) => { const d = document.createElement('div'); d.className = c; box.append(d); return d; };
    this.watch = el('cove-watch', document.getElementById('hud') || document.body); this.flash = el('cove-flash', document.body); this.print = el('cove-print', document.body); this.print.innerHTML = '<img alt=""><span></span>';
    G.home.on('cove.', (k, v, mine) => this.told_(k, v, mine)); G.home.on('find.', (k, v, mine) => this.short(k, v, mine));
    // (the wire between the two windows carries any word; this one is ours)
    const N = G.net, was = N.on.ev; N.on.ev = (kind, d, from) => { if (kind === 'cv') this.heard(d); else if (was) was(kind, d, from); };
    document.addEventListener('mousemove', (e) => { if (this.hand) { this.mx += e.movementX || 0; this.my += e.movementY || 0; } });
    window.addEventListener('keydown', (e) => { if (this.hand && ['Escape', 'KeyR', 'KeyP', 'KeyG', 'KeyT', 'KeyV', 'KeyM', 'Tab', 'Enter', 'Backspace'].includes(e.code)) this.end(); });
    document.addEventListener('pointerlockchange', () => { if (this.hand && !document.pointerLockElement) this.end(); });
    this.clear(); this.larder(true); this.read();
  }
  // whatever lay here to be found before the stones came is moved out from under them
  clear() {
    const S = this.game.shells, p = this.place; if (!S || !S.items) return; const at = S.spark && S.spark.geometry.attributes.position;
    S.items.forEach((q, i) => { if (q.land || p.dist(q.pos) > C.ring + 11) return; _a.copy(q.pos); if (!resolve(_a, 0.7)) return; resolve(_a, 0.7); q.pos.set(_a.x, p.floorY(_a.x, _a.z) + 0.25, _a.z); if (at) { at.setXYZ(i, q.pos.x, q.pos.y + 0.25, q.pos.z); at.needsUpdate = true; } });
  }
  // and in a life nothing to eat may lie under the new sand or in a stone, with the compass pointing at it for ever
  larder(all = false) {
    const F = this.game.food, p = this.place; if (!F || !F.items || !(all || (F.visible && p.dist(this.game.player.pos) < 110))) return;
    for (const it of F.items) {
      const h = it.home, d = p.dist(h); if (d > C.ring + 12) continue; const bed = groundHeight(h.x, h.z), f = d < C.ring + 0.8 ? p.floorY(h.x, h.z) : bed;
      if (it.onFloor && f - bed > it.size * 0.3) { const k = (C.ring + 11) / Math.max(d, 0.1); h.set(p.x + (h.x - p.x) * k, 0, p.z + (h.z - p.z) * k); h.y = groundHeight(h.x, h.z); it.pos.copy(h); } else if (h.y < f + it.size * 0.4 && !it.onFloor) { h.y = f + it.size * 0.6; it.pos.y = Math.max(it.pos.y, h.y); }
      if (all) { for (let i = 0; i < 5 && resolve(h, it.size * 0.4); i++) if (it.onFloor) h.y = groundHeight(h.x, h.z); it.pos.copy(h); }
    }
  }
  get home() { return this.game.home; }
  get T() { return this.game.treasures; }
  get today() { return this.game.today; }
  get partner() { const o = this.game.coop.partner; return o && this.today.partnerIn && o.visible !== false ? o : null; }
  get free() {
    const G = this.game, L = this.play, T = this.today, P = G.player;
    return T.inOuting && G.state === 'play' && !L.on && !L.busy && !L.picking && !G.paused && !T.endOpen && !(G.photo && G.photo.on) && !(G.album && G.album.isOpen) && P.mode === 'swim' && P.alive && !P.entangled;
  }

  // ---------------------------------------------------------------- what is kept
  valid(v) { return v && this.T.def(v.i) && fin(v.x, v.z, v.r) && Math.hypot(v.x, v.z) < C.ring + 2; }
  read() {
    this.items.clear();
    if (this.home.ready) for (const k of this.home.keys('cove.i.')) { const v = this.home.get(k); if (this.valid(v)) this.items.set(k, v); }
    for (const k of [...this.wait.keys()]) if (this.items.has(k)) this.wait.delete(k);
    this.crabFrom(false);
  }
  told_(k, v, mine) {
    if (k === '*') { this.gave = false; this.read(); return; }
    if (k.startsWith('cove.i.')) {
      if (v && this.valid(v)) { const w = this.wait.get(k); this.wait.delete(k); if (!this.items.has(k) && this.place.on) this.drops.set(k, w ? w.t : 0); if (!w && !mine) this.landSound(v.i, 0.6); this.items.set(k, v); } else {
        const had = this.items.get(k); this.items.delete(k); this.drops.delete(k);
        const q = this.asked; if (had && q && q.k === k) { this.asked = null; if (mine) { if (this.hand) { this.hand.id = q.id; this.hand.rise = 0; } this.sound('up'); } else this.game.ui.toast(`${this.nameHer()} was quicker`, 'good'); } else if (had && this.place.on) this.sound('up', 0.5);
      }
    } else if (k === 'cove.crab') this.crabFrom(true, mine);
  }
  nameHer() { const o = this.game.coop.partner; return (o && o.name) || 'Your partner'; }
  // (both let go of the last one of a kind in the same breath: whoever took the chest below nothing picks hers up again)
  short(k, v, mine) { if (!(v < 0) || !mine) return; const id = k.slice(5), key = this.last[id]; if (key) { this.last[id] = null; this.home.once('cove.up.' + key.slice(7), (h) => { h.set(key, null); h.add('find.' + id, 1); }); } }
  left(id) { let n = this.T.count(id); for (const w of this.wait.values()) if (w.id === id) n--; return n; }
  chest() { return this.T.have().filter((t) => this.left(t.id) > 0).map((t) => t.id); }
  owner(v) { return v.n ? `${v.n}'s ${low(this.T.def(v.i).name)}` : this.T.def(v.i).name; }

  // ---------------------------------------------------------------- putting things down
  begin() {
    const G = this.game, P = G.player, p = this.place, yaw = P.yaw; this.hand = { id: null, x: P.pos.x + Math.sin(yaw) * 2.6 - p.x, z: P.pos.z + Math.cos(yaw) * 2.6 - p.z, yaw, t: 0, idle: 0, mouse: 0, up: 0, edge: 0, vx: 0, vz: 0, rise: 0, gx: 0, gz: 0, breath: P.breath, auto: P.auto, point: null, sway: 0 };
    this.hand.id = this.chest()[0] || null; this.reach(); this.mx = this.my = 0; P.control = false; P.auto = NONE; G.lookFree = false; this.aim(1); G.rig.override = this.lens; this.sound('open');
  }
  reach() { const H = this.hand, d = Math.hypot(H.x, H.z); if (d > C.floor) { H.x *= C.floor / d; H.z *= C.floor / d; return true; } return false; }
  // everything as it was: she swims
  end() {
    const G = this.game, P = G.player, H = this.hand; if (!H) return; this.hand = null; this.play.keyHint(''); this.say_ = '';
    if (G.rig.override === this.lens) G.rig.override = null;
    P.auto = H.auto; if (this.today.inOuting) { P.control = true; P.aimYaw = P.yaw; P.aimPitch = P.pitch; }
    if (this.today.inRoom) G.net.event('cv', { k: 'h', i: 0 });
  }
  hold(dt) {
    const G = this.game, P = G.player, I = G.input, H = this.hand, p = this.place; H.t += dt; H.idle += dt; H.mouse = Math.max(0, H.mouse - dt); H.rise = Math.min(1, H.rise + dt * 3.2);
    if (I.rise || I.dive || I.dash) return this.end();
    // ---- where to. A mouse says so by itself, and then W is for swimming on; without one W is the way across the sand
    const mx = this.mx, my = this.my; this.mx = this.my = 0; if (Math.abs(mx) + Math.abs(my) > 0.5) { H.idle = 0; H.moved = (H.moved || 0) + Math.abs(mx) + Math.abs(my); if (H.moved > 14) H.mouse = 5; }
    const up = I.forward, kx = (I.right ? 1 : 0) - (I.left ? 1 : 0), ky = (up && !H.mouse ? 1 : 0) - (I.back ? 1 : 0); H.up = up ? H.up + dt : 0; if (up || kx || ky) H.idle = 0;
    if (H.mouse && H.up > C.letGo) return this.end();
    H.vx = damp(H.vx, kx * C.keys, 12, dt); H.vz = damp(H.vz, ky * C.keys, 12, dt);
    const s = I.sensitivity || 1, right = H.vx * dt + mx * C.mouse * s, on = H.vz * dt - my * C.mouse * s, sy = Math.sin(H.yaw), cy = Math.cos(H.yaw);
    const f = 1 - Math.exp(-9 * dt), gx = H.gx * f, gz = H.gz * f; H.gx -= gx; H.gz -= gz; // (what is left of the step aside)
    H.x += sy * on - cy * right + gx; H.z += cy * on + sy * right + gz; const edge = this.reach();
    H.edge = edge && ky > 0 ? H.edge + dt : 0; if (H.edge > C.edgeFor || H.idle > C.idle) return this.end();
    // (near the stones the view comes round behind it, so that nobody ever looks at the back of a rock)
    const d = Math.hypot(H.x, H.z); if (d > 1) H.yaw += wrapAngle(Math.atan2(H.x, H.z) - H.yaw) * smoothstep(0.35, 1, d / C.floor) * Math.min(1, dt * C.turn * (Math.abs(on) + Math.abs(right) > 1e-4 ? 1 : 0.25));
    // ---- she hangs behind it, and turns to it
    const k = P.size / 2, x = p.x + H.x, z = p.z + H.z, y = p.floorY(x, z);
    _a.set(x - sy * C.hover * k, y + C.high0 * k + 0.07 * Math.sin(H.t * 1.4), z - cy * C.hover * k).sub(P.pos).multiplyScalar(3.4); if (_a.length() > 8) _a.setLength(8); P.vel.copy(_a);
    P.aimYaw = P.yaw + clamp(wrapAngle(Math.atan2(x - P.pos.x, z - P.pos.z) - P.yaw), -1.1, 1.1); P.aimPitch = -0.16; P.breath = Math.max(P.breath, H.breath);
    this.aim(dt);
    // ---- something there already?
    let best = null, bd = C.over; for (const [key, v] of this.items) { if (key === this.lent) continue; const q = Math.hypot(v.x - H.x - H.gx, v.z - H.z - H.gz); if (q < bd) { bd = q; best = key; } } H.point = best;
    if (H.id && this.left(H.id) < 1) H.id = this.chest()[0] || null;
    if (I.tap('KeyQ')) { H.idle = 0; const L = this.chest(); if (L.length > 1) { H.id = L[(L.indexOf(H.id) + 1) % L.length]; H.rise = 0; this.sound('next'); } else if (!H.id && L.length) H.id = L[0]; }
    if (I.tap('KeyE', 'Mouse0')) { H.idle = 0; if (H.point) this.takeUp(H.point); else if (H.id) this.putDown(); else return this.end(); }
    const L = this.chest().length, go = `${GAP}<b>Space</b> swim on`; // (W works too, but with arrows alone it first goes across the sand; Space is true for everybody)
    this.hint(H.point ? `<b>E</b> take it up` : H.id ? `<b>E</b> set it down${L > 1 ? `${GAP}<b>Q</b> another` : ''}${go}` : this.items.size ? `The chest is empty${go}` : `Nothing left${go}`);
    this.sendT -= dt; if (this.today.inRoom && this.sendT <= 0) { this.sendT = 0.11; G.net.event('cv', { k: 'h', i: H.id && !H.point ? H.id : 1, x: cm(H.x), z: cm(H.z) }); }
    return undefined;
  }
  aim(dt) {
    const H = this.hand, p = this.place, P = this.game.player, k = Math.max(0.5, P.size / 2), x = p.x + H.x, z = p.z + H.z, L = this.lens; let lx = H.x - Math.sin(H.yaw) * C.back * k, lz = H.z - Math.cos(H.yaw) * C.back * k;
    const d = Math.hypot(lx, lz), most = C.ring - 1.7, over = Math.max(0, d - most); if (over) { lx *= most / d; lz *= most / d; } // (inside the ring, and higher instead)
    L.pos.set(p.x + lx, p.floorY(x, z) + C.up * k + over * 0.55, p.z + lz); L.look.set(x + Math.sin(H.yaw) * 0.6, p.floorY(x, z) + 0.45, z + Math.cos(H.yaw) * 0.6);
  }
  putDown() {
    const H = this.hand, id = H.id, G = this.game; H.x += H.gx; H.z += H.gz; H.gx = H.gz = 0; // (quick fingers: straight to the free spot)
    if (this.items.size + this.wait.size >= C.most || this.home.keys().length > 385) { // (a home holds 400 records: one that would not fit must never cost her the find)
      G.ui.toast('The cove is full. Take something up first', 'good', true); return; }
    // (it faces whoever put it there, give or take: a row of things all square to each other looks like a shop)
    const key = `cove.i.${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`, v = { i: id, x: cm(H.x), z: cm(H.z), r: cm(wrapAngle(H.yaw + Math.PI + (Math.random() - 0.5) * 0.8)), n: String(G.turtleName || '').slice(0, 16) };
    this.wait.set(key, { id, v, t: 0, at: 0 }); this.last[id] = key; H.rise = 0; this.landSound(id);
    this.home.do([['add', 'find.' + id, -1], ['set', key, v]]);
    if (this.left(id) < 1) H.id = this.chest()[0] || null;
    this.aside();
  }
  // the next one goes beside it: a step to wherever there is most room, or a second E would only take the first up again
  aside() {
    const H = this.hand; let best = -1; H.gx = H.gz = 0;
    for (let i = 0; i < 8; i++) {
      const a = H.yaw - Math.PI / 2 + (i * Math.PI) / 4, x = Math.sin(a) * C.aside, z = Math.cos(a) * C.aside; if (Math.hypot(H.x + x, H.z + z) > C.floor) continue;
      let near = 3; for (const v of this.items.values()) near = Math.min(near, Math.hypot(v.x - H.x - x, v.z - H.z - z)); for (const w of this.wait.values()) near = Math.min(near, Math.hypot(w.v.x - H.x - x, w.v.z - H.z - z));
      const s = near - i * 0.02; if (s > best) { best = s; H.gx = x; H.gz = z; }
    }
  }
  takeUp(k) {
    const v = this.items.get(k); if (!v || (this.asked && this.asked.k === k)) return; this.asked = { k, id: v.i };
    this.home.once('cove.up.' + k.slice(7), (h) => { h.set(k, null); h.add('find.' + v.i, 1); });
  }
  hint(t) { this.say_ = t; this.play.keyHint(t); }

  // ---------------------------------------------------------------- the crab, and its day
  // the record: { d: the day, k: the key of what it wears, x, z: where it hid, c: { n, s, f } who caught it, in how long, for what }
  tickDay() {
    const T = this.today, G = this.game, H = this.home; if (!H.ready) return; this.day = this.day_(); if (!this.day) return;
    // the first time there is nothing in the chest and nothing on the sand: three things to begin with
    if (this.free && this.place.dist(G.player.pos) < C.ring + 14 && !this.items.size && !this.T.have().length && !this.gave) { this.gave = true; H.once('cove.first', (h) => { for (const id of FIRST) h.add('find.' + id, 1); }); G.ui.toast('The sea left you three things', 'gold', true); }
    const R = H.get('cove.crab'), o = this.partner, near = (T.inOuting && this.place.dist(G.player.pos) < C.crab.leave) || (o && this.place.dist(o.pos) < C.crab.leave);
    if (!near && this.items.size && !(R && R.d === this.day) && (!T.inRoom || G.net.isHost)) this.borrow(R);
    if (G.state === 'title') this.play.badge('cove', this.items.size && !(R && R.d === this.day && R.c) ? 'Crab out' : '');
  }
  borrow(was) {
    const r = dayRandom(this.day, 414), L = [...this.items].filter(([k]) => this.items.size < 2 || !was || k !== was.k).map(([k, v]) => [k, (VAIN[v.i] || 1.5) * (0.3 + r())]).sort((a, b) => b[1] - a[1]); if (!L.length) return;
    const q = this.hideout(r); this.home.once('cove.crab.' + this.day, (h) => h.set('cove.crab', { d: this.day, k: L[0][0], x: cm(q.x), z: cm(q.z) }));
  }
  // beside a stone if there is one, never inside one, out of the shallows
  hideout(r) {
    const p = this.place, K = C.crab; let best = null, bs = -1;
    for (let i = 0; i < 60; i++) {
      const a = C.gap + (r() - 0.5) * 3.8, d = K.from + (K.to - K.from) * r(), x = p.x + Math.sin(a) * d, z = p.z + Math.cos(a) * d, y = p.surf(x, z); if (y > -5 || y < -16) continue;
      _a.set(x, y + 0.3, z); if (resolve(_a, 0.9)) continue; _a.set(x, y + 0.3, z); const by = resolve(_a, 3) ? 1 : 0, s = by + r() * 0.8; if (s > bs) { bs = s; best = { x, z }; }
    }
    return best || p.gate(K.from + 4, 0, V());
  }
  crabFrom(news, mine = false) {
    const R = this.home.ready ? this.home.get('cove.crab') : null, out = !!(R && R.d === this.day_() && R.k && !R.c && fin(R.x, R.z) && this.items.has(R.k)), M = this.mind, p = this.place;
    if (out && this.lent !== R.k) {
      this.lent = R.k; this.worn = this.items.get(R.k).i; M.put(R.x, R.z, Math.atan2(p.x - R.x, p.z - R.z) + 0.6, false); this.clock = null; this.told = ''; this.body.placed = false; this.crabT = 0; this.word = null;
      const v = this.items.get(R.k), g = p.gate(C.ring, 0.4, V()), h = p.gate(C.ring + 5, -0.6, V()), q = { x: p.x + v.x, z: p.z + v.z }, e = { x: h.x + (R.x - h.x) * 0.72, z: h.z + (R.z - h.z) * 0.72 };
      this.tracks.lay([q, g, h, e], (x, z) => p.floorY(x, z), (x, z) => !resolve(_b.set(x, p.floorY(x, z) + 0.2, z), 0.2));
    } else if (!out && this.lent) {
      const k = this.lent, v = this.items.get(k); this.lent = null; this.tracks.hide(); this.watch.classList.remove('on');
      if (R && R.c && news && v) { this.flight = { k, id: v.i, x: M.pos.x, y: M.pos.y + 0.8, z: M.pos.z, t: 0 }; M.go('up'); this.caughtBy(R.c, mine); } else M.st = 'gone';
      this.worn = null; this.homeT = 14;
    }
  }
  day_() { const T = this.today; if (this.dayIs) return this.dayIs; /* (tests: another day) */ return T ? (T.inOuting && T.outingDay) || T.day : ''; }
  // my own touch, judged in my own window. The room says whose was first
  touch() {
    const G = this.game, P = G.player, M = this.mind; if (!this.lent || !M.runs || M.st === 'up' || this.claimed === this.day) return;
    const d = Math.min(P.mouth.distanceTo(M.pos), P.pos.distanceTo(M.pos)); if (d > C.crab.catch) return;
    this.claimed = this.day; setTimeout(() => { this.claimed = null; }, 4000); // (if the word never gets through, she may try again)
    const R = this.home.get('cove.crab'), s = cm(this.clock || 0), f = this.T.roll(Math.random()), slot = this.today.inRoom ? G.net.slot : 0;
    this.home.once('cove.caught.' + R.d, (h) => { h.set('cove.crab', { ...R, c: { n: String(G.turtleName || '').slice(0, 16), s, f } }); h.add('cove.pt.' + slot, 1); h.add('find.' + f, 1); });
  }
  caughtBy(c, mine) {
    const G = this.game, L = this.play; if (!this.today.inOuting) return; this.sound('caught');
    const secs = Math.max(1, Math.round(c.s)), long = `${secs} second${secs === 1 ? '' : 's'}`; L.say(mine ? 'Caught' : `${c.n || this.nameHer()} caught the crab`, 'good', 1900);
    if (this.today.inRoom) { const N = [0, 1].map((s) => (s === G.net.slot ? G.turtleName : this.nameHer())), n = (s) => +this.home.get('cove.pt.' + s) || 0; G.ui.toast(`${N[0]} ${n(0)}  ·  ${N[1]} ${n(1)}`, 'gold', true); } else { const b = L.record('cove', secs, true); G.ui.toast(b.fresh ? (b.was ? `${long}. Your best` : long) : `${long}. Your best is ${b.best}`, 'gold', true); }
    if (mine) this.T.say(c.f, 'It dropped this');
    G.particles.sand.burst(_a.copy(this.mind.pos), 26, 1.6, 1.1, 0.12, null, 0.8);
  }
  // both see the same crab: one window moves it (the room's host if she is near enough to see it, or else the other)
  crab(dt) {
    const G = this.game, P = G.player, M = this.mind, B = this.body, o = this.partner, F = this.feel, K = C.crab, busy = this.lent || M.st === 'up' || M.st === 'bare'; this.crabT -= dt;
    if (!busy && M.st === 'gone') { this.homeT -= dt; if (this.homeT < 0 && this.home.ready && !(this.lent)) { const a = C.gap + 2.2, d = C.floor - 0.4; M.put(this.place.x + Math.sin(a) * d, this.place.z + Math.cos(a) * d, a + Math.PI, true); } }
    const lens = M.pos.distanceTo(G.camera.position); if (lens > 60 || M.st === 'gone') { B.hidden(); return; }
    this.eyes.length = 0; const mineNear = this.today.inOuting && P.mode === 'swim', herNear = o && o.pos.distanceTo(M.pos) < 60;
    if (mineNear) { this.eyeMe.pos = P.pos; P.aimDir(this.eyeMe.fwd); this.eyes.push(this.eyeMe); }
    if (herNear) { this.eyeHer.pos = o.pos; const c = Math.cos(o.pitch || 0); this.eyeHer.fwd.set(Math.sin(o.yaw) * c, Math.sin(o.pitch || 0), Math.cos(o.yaw) * c); this.eyes.push(this.eyeHer); }
    const sim = !herNear || G.net.isHost || this.crabT < -2.5; // (she has gone quiet: carry on from where it stood)
    if (sim) {
      M.think(dt, this.eyes, this.shelf); if (herNear && this.crabT <= 0) { this.crabT = 0.1; G.net.event('cv', { k: 'c', d: [STATES.indexOf(M.st), cm(M.pos.x), cm(M.pos.z), cm(M.yaw), M.runs] }); }
    } else { M.t += dt; const q = this.word; if (q) { const f = 1 - Math.exp(-11 * dt); M.pos.x += (q.x + q.vx * 0.05 - M.pos.x) * f; M.pos.z += (q.z + q.vz * 0.05 - M.pos.z) * f; M.pos.y = this.place.floorY(M.pos.x, M.pos.z); M.yaw += wrapAngle(q.yaw - M.yaw) * f; } }
    const st = M.st, near = this.eyes.reduce((b, q) => Math.min(b, q.pos.distanceTo(M.pos)), 99);
    F.hide = st === 'sit' ? (near < (M.home ? K.shy : K.duck) + 1 || M.t < 0.6 || !M.home ? 1 : 0.45) : 0; F.tall = st === 'tip' ? 1 : st === 'still' ? 0.8 : 0; F.low = st === 'run' || st === 'bare' ? 1 : 0; F.hands = st === 'up' ? 1 : st === 'start' ? 0.55 : 0; F.bare = st === 'up' || st === 'bare' ? 1 : 0; F.own = M.home && !this.lent && !F.bare ? 1 : 0;
    F.look = mineNear || herNear ? (herNear && (!mineNear || o.pos.distanceTo(M.pos) < P.pos.distanceTo(M.pos)) ? o.pos : P.pos) : null;
    B.update(dt, M, F);
    if (st === 'run' && Math.random() < dt * 22) G.particles.sand.spawn(M.pos.x, M.pos.y + 0.1, M.pos.z, (Math.random() - 0.5) * 0.8, 0.5 + Math.random() * 0.5, (Math.random() - 0.5) * 0.8, 0.8, 0.1);
    if (st === 'tip' || st === 'run' || st === 'bare') { const n = Math.floor(B.ph * 2); if (n !== this.stepN) { this.stepN = n; this.sound(st === 'tip' ? 'tip' : 'patter', clamp(1.2 - near / 26, 0, 1)); } }
    // a small sign of life, for whoever is looking on the wrong side of the rock
    if (this.lent && (this.hintT = (this.hintT ?? K.hint) - dt) < 0) { this.hintT = K.hint * (0.7 + Math.random() * 0.6); if (near > 6) { G.particles.sand.burst(_a.copy(M.pos), 9, 0.7, 1.6, 0.14, null, 0.9); G.particles.bubbles.burst(_a, 3, 0.3, 2.4, 0.06, null, 0.6); this.sound('tick', clamp(1.3 - near / 34, 0.1, 1)); } }
  }
  crabSays(st) { const G = this.game, M = this.mind, near = G.player.pos.distanceTo(M.pos), v = clamp(1.3 - near / 24, 0, 1); if (st === 'jink') { this.sound('eek', v * 0.8); return; } if (st === 'start') { this.sound('eek', v); if (this.clock === null && near < 22) this.clock = 0; } if (st === 'sit' && M.t !== undefined && near < 24) this.sound('in', v); if (st === 'gone' && near < 60) { G.particles.sand.burst(_a.copy(M.pos), 24, 1.2, 1.4, 0.14, null, 0.9); this.homeT = 25; } }

  // ---------------------------------------------------------------- the other window
  heard(d) {
    if (!d) return;
    if (d.k === 'shot') { if (this.free && this.place.dist(this.game.player.pos) < C.ring + 2) { this.picture(); this.sound('shutter'); this.game.ui.toast(`${this.nameHer()} took a postcard. One for you too, G opens the scrapbook`, 'gold', true); } return; }
    if (d.k === 'h') { if (!d.i) this.her = null; else if (fin(d.x, d.z)) { const q = this.her || (this.her = { x: d.x, z: d.z, rise: 0 }); if (q.id !== d.i) { q.id = d.i; q.rise = 0; } q.tx = d.x; q.tz = d.z; q.t = 0; } } else if (d.k === 'c' && Array.isArray(d.d) && fin(...d.d)) {
      const [s, x, z, yaw, runs] = d.d, M = this.mind, w = this.word && Math.hypot(this.word.x - x, this.word.z - z) < 4 ? this.word : null, n = performance.now(); if (this.game.net.isHost || !STATES[s]) return;
      const el = w ? clamp((n - w.n) / 1000, 0.05, 0.5) : 1; this.word = { x, z, yaw, n, vx: w && el < 0.4 ? (x - w.x) / el : 0, vz: w && el < 0.4 ? (z - w.z) / el : 0 }; this.crabT = 0; M.runs = runs; if (M.st === 'gone' || Math.hypot(M.pos.x - x, M.pos.z - z) > 6) M.pos.set(x, this.place.floorY(x, z), z);
      // (the end of it is written down in the room's own book: a late word does not undo it)
      if (!(this.flight || M.st === 'up' || M.st === 'bare') || s === 0) M.go(STATES[s]);
    }
  }

  // ---------------------------------------------------------------- a picture of it for the scrapbook
  postcard() {
    this.end(); const G = this.game, p = this.place, L = this.lens, g = p.gate(C.ring - 2.6, -2.2, _b); this.shot = { t: 0, taken: false };
    L.pos.set(g.x, p.y + 4.7, g.z); L.look.set(p.x - p.out.x * 1.6, p.y + 1.1, p.z - p.out.z * 1.6); L.fov = 60;
    // (as near as it all fits: from the gate her finds were specks on empty sand)
    { const V = [...this.items.values()]; if (V.length) { let x = 0, z = 0, r = 0; for (const v of V) { const a = p.x + v.x, b = p.z + v.z; x += a / V.length; z += b / V.length; } for (const v of V) { const a = p.x + v.x, b = p.z + v.z; r = Math.max(r, Math.hypot(a - x, b - z)); }
      const dx = g.x - x, dz = g.z - z, d = Math.hypot(dx, dz) || 1, far = Math.min(d, Math.max(4.2, r * 1.25 + 3)); L.pos.set(x + (dx / d) * far, 0, z + (dz / d) * far); L.pos.y = Math.max(p.floorY(L.pos.x, L.pos.z) + 1.4, p.y + 1.5 + far * 0.28); L.look.set(x - (dx / d) * 0.6, p.y + 0.7, z - (dz / d) * 0.6); } } G.player.control = false; this.auto = G.player.auto; G.player.auto = NONE;
    G.rig.override = L; G.rig.blend = 1; G.rig.pos.copy(L.pos); G.rig.look.copy(L.look); G.rig.fov = 60; document.body.classList.add('cove-shot'); this.play.keyHint('');
  }
  // the print, held up for a moment. (The other one gets the same moment as she saw it: a postcard belongs to both)
  picture() {
    const o = this.partner, G = this.game, cap = `The cove, ${dateLabel(this.day_())}${o ? `. ${G.turtleName} and ${o.name}` : ''}`;
    this.play.snap(cap, (url) => { const E = this.print; E.firstChild.src = url; E.lastChild.textContent = cap; setTimeout(() => E.classList.add('on'), 500); clearTimeout(this.printT); this.printT = setTimeout(() => E.classList.remove('on'), 3600); });
  }
  develop(dt) {
    const S = this.shot, G = this.game, P = G.player; S.t += dt; G.rig.blend = 1;
    if (!S.taken && S.t > 0.35) { S.taken = true; const o = this.partner; this.picture(); if (this.today.inRoom && o) G.net.event('cv', { k: 'shot' }); }
    if (S.t > 0.5 && !S.lit) { S.lit = true; this.flash.style.transition = 'none'; this.flash.style.opacity = 0.75; void this.flash.offsetWidth; this.flash.style.transition = 'opacity 0.6s'; this.flash.style.opacity = 0; this.sound('shutter'); }
    if (S.t < 1.15 && this.today.inOuting && !this.play.on) return;
    this.shot = null; document.body.classList.remove('cove-shot'); if (G.rig.override === this.lens) G.rig.override = null; this.lens.fov = 56; P.auto = this.auto; if (this.today.inOuting) { P.control = true; G.rig.blend = 0; G.rig.snap(P); G.ui.toast('A postcard for the scrapbook. G opens it', 'gold', true); }
  }

  // ---------------------------------------------------------------- every frame, wherever she is
  update(dt) {
    const G = this.game, P = G.player, p = this.place, o = this.partner; this.tick -= dt; if (this.tick < 0) { this.tick = 1; this.tickDay(); this.larder(); this.shelf.length = 0; if (this.place.on) for (const [k, v] of this.items) if (k !== this.lent) this.shelf.push({ x: this.place.x + v.x, z: this.place.z + v.z }); // (what the crab likes to look at)
      if (this.day !== this.was) { this.was = this.day; this.crabFrom(false); } }
    if (this.hand && !this.free) this.end();
    if (this.shot) this.develop(dt);
    const d = p.dist(P.pos), here = p.update(G.camera.position, G.state === 'play' ? P.pos : null, P.size, o ? o.pos : null, o ? o.size || 2 : 2, G);
    for (const [k, w] of this.wait) { w.t += dt; if ((w.at += dt) > 25) this.wait.delete(k); } // (no answer: it never left the chest)
    if (this.asked && (this.asked.t = (this.asked.t || 0) + dt) > 4) this.asked = null;
    if (this.clock !== null && this.lent) this.clock += dt;
    this.away = d < C.ring ? 0 : this.away + dt;
    // (in here nothing is to be done today: the day's list, its compass and the little ones' names wait outside)
    const home = d < C.ring + 2 && this.today.inOuting && !this.play.on; if (home !== this.quietIn) { this.quietIn = home; document.body.classList.toggle('in-cove', home); }
    if (!here) { if (this.shown) { this.shown = false; this.body.hidden(); this.tags.hide(); this.watch.classList.remove('on'); if (this.say_) { this.say_ = ''; this.play.keyHint(''); } } if (this.her && (this.her.t = (this.her.t || 0) + dt) > 1.6) this.her = null; return; }
    this.shown = true;
    // (the sand lies deeper here than the bed she swims over knows)
    if (d < C.ring && P.mode === 'swim') { const y = p.floorY(P.pos.x, P.pos.z) + 0.34 * P.size; if (P.pos.y < y) { P.pos.y = y; if (P.vel.y < 0) P.vel.y = 0; } }
    const held = !!this.hand; if (held) this.hold(dt); // (the E that lets her swim on must not pick the next thing up in the same breath)
    const free = this.free && !this.shot, inside = d < C.floor + 1.4 && P.pos.y < p.y + 6.2 && P.pos.y < -0.9;
    if (free && inside && !held) {
      if (this.inT === undefined || this.outT > 45 || (this.lent && this.told !== this.lent)) this.welcome(); this.outT = 0; this.inT = 1;
      if (P.control && !this.play.near) { const n = this.chest().length; const on = this.closeTo ? low(this.T.def(this.closeTo.i).name) : ''; this.hint(n || this.items.size ? `<b>E</b> ${on ? `pick up the ${on}` : n ? 'put something down' : 'move things'}${GAP}<b>B</b> postcard` : '<b>B</b> postcard'); if (G.input.tap('KeyE') && (n || this.items.size)) { const c = this.closeTo; this.begin(); if (c && this.items.has(c.k)) { this.hand.x = c.x; this.hand.z = c.z; this.takeUp(c.k); } } else if (G.input.tap('KeyB')) this.postcard(); }
    } else { this.outT = (this.outT ?? 99) + dt; if (this.say_ && !this.hand && !held) { this.say_ = ''; if (!this.play.near && !this.play.on) this.play.keyHint(''); } }
    this.crab(dt); if (this.today.inOuting && !this.play.on) this.touch();
    this.draw(dt); this.words(d, free);
  }
  welcome() {
    const G = this.game, n = this.items.size; if (this.lent) { const v = this.items.get(this.lent), mine = v && v.n === G.turtleName; if (this.told !== this.lent && v) { this.told = this.lent; if (this.clock === null) this.clock = 0; this.play.say(`The crab took ${mine || !v.n ? (mine ? 'your' : 'the') : `${v.n}'s`} ${low(this.T.def(v.i).name)}`, '', 2600); this.sound('gone'); } return; }
    G.ui.banner('The cove', n ? `${n === 1 ? 'One thing' : `${n} things`} and a crab` : 'Yours, if the crab agrees', 3600); this.sound('open');
  }
  draw(dt) {
    const D = this.things, p = this.place, X = p.x, Z = p.z, H = this.hand, M = this.mind, B = this.body; D.begin();
    for (const g of p.glass) D.add(g.id, g.x, p.floorY(g.x, g.z) - 0.05, g.z, g.yaw, g.s, 0.12, 0.1, p.floorY(g.x, g.z), 0.8);
    const lie = (v, k, t) => { // (down from where it hung, one small bounce, and still)
      const x = X + v.x, z = Z + v.z, f = p.floorY(x, z); let y = 0, s = 1; if (t !== undefined) { const u = t / C.fall; y = u < 1 ? C.hang * (1 - u * u) : u < 1.7 ? 0.14 * Math.sin(((u - 1) / 0.7) * Math.PI) : 0; if (u > 1) s = 1 - 0.07 * Math.max(0, 1 - (u - 1) * 2); } if (H && H.point === k) y += 0.1 + 0.05 * Math.sin(H.t * 5);
      D.add(v.i, x, f + y, z, v.r, s, 0, 0, f);
    };
    for (const [k, t] of this.drops) { if (t < C.fall && t + dt >= C.fall) this.puff(this.items.get(k)); if (t + dt > 1.5) this.drops.delete(k); else this.drops.set(k, t + dt); }
    for (const [k, v] of this.items) if (k !== this.lent && !(this.flight && this.flight.k === k)) lie(v, k, this.drops.get(k));
    for (const w of this.wait.values()) lie(w.v, '', w.t);
    // in her flippers, and in the other one's
    const hang = (id, x, z, rise, yaw, tint, t) => { const f = p.floorY(X + x, Z + z), up = C.hang * (0.55 + 0.45 * rise) + 0.05 * Math.sin(t * 2.1); D.spot(X + x, f, Z + z, 1.5, tint.r, tint.g, tint.b, 1.75); if (id && id !== 1) D.add(id, X + x, f + up, Z + z, yaw, 0.6 + 0.4 * rise, 0.1 * Math.sin(t * 1.7), 0.08 * Math.sin(t * 1.3), f); };
    if (H) hang(H.point ? null : H.id, H.x, H.z, H.rise, H.yaw + Math.PI, this.mineTint ||= new THREE.Color('#ffe9b8'), H.t);
    const q = this.her; if (q) { q.t += dt; if (q.t > 1.6 || !this.partner) this.her = null; else { const f = 1 - Math.exp(-10 * dt); q.x += (q.tx - q.x) * f; q.z += (q.tz - q.z) * f; q.rise = Math.min(1, q.rise + dt * 3); hang(this.T.def(q.id) ? q.id : null, q.x, q.z, q.rise, Math.atan2(q.x, q.z) + Math.PI, (this.herTint ||= new THREE.Color()).set(this.play.tint(1 - this.play.me)), this.game.time); } }
    // on the crab's back
    if (B.placed && M.st !== 'gone') {
      const f = p.floorY(M.pos.x, M.pos.z); D.spot(M.pos.x, f, M.pos.z, 1.25, 0.01, 0.03, 0.05, 0.42 * (1 - 0.4 * B.hide));
      if (this.lent && this.worn) { const b = -0.17 * C.crab.size * (1 - 0.35 * B.hide); D.add(this.worn, M.pos.x + Math.sin(M.yaw) * b, f + B.wearY, M.pos.z + Math.cos(M.yaw) * b, M.yaw, C.crab.wear + (1 - C.crab.wear) * B.hide * 0.6, B.tip, B.rollS, f, B.hide); }
    }
    // and on its way back to where it belongs
    const F = this.flight; if (F) { F.t += dt / 1.7; const v = this.items.get(F.k); if (!v || F.t >= 1) { this.flight = null; if (v) { this.drops.set(F.k, C.fall * 0.5); this.landSound(v.i); } } else { const u = smoothstep(0, 1, F.t), x = F.x + (X + v.x - F.x) * u, z = F.z + (Z + v.z - F.z) * u, y = F.y + (p.floorY(X + v.x, Z + v.z) + C.hang - F.y) * u + Math.sin(u * Math.PI) * 8.5; D.add(F.id, x, y, z, v.r + (1 - u) * 9, 1, 0, 0, y, 0); if (Math.random() < dt * 40) this.game.particles.glow.spawn(x, y + 0.3, z, 0, -0.1, 0, 1.1, 0.09, _gold); } }
    D.end();
  }
  puff(v) { if (!v) return; const p = this.place, x = p.x + v.x, z = p.z + v.z; this.game.particles.sand.burst(_a.set(x, p.floorY(x, z) + 0.08, z), 10, 0.7, 0.9, 0.09, null, 0.35); }
  words(d, free) {
    const T = this.tags, cam = this.game.camera, P = this.game.player, H = this.hand, p = this.place; T.begin();
    const over = (v, a = 1) => { const x = p.x + v.x, z = p.z + v.z; T.show(0, _a.set(x, p.floorY(x, z) + this.things.high(v.i) + 0.28, z), esc(this.owner(v)), cam, a); };
    if (H) { if (H.point && this.items.has(H.point)) over(this.items.get(H.point)); else if (H.id) { const x = p.x + H.x, z = p.z + H.z; T.show(1, _a.set(x, p.floorY(x, z) + C.hang + this.things.high(H.id) + 0.25, z), esc(this.T.def(H.id).name), cam, 0.92); } } else if (free && d < C.ring + 2) {
      let b = null, bs = C.close, bk = null; P.aimDir(_b); for (const [k, v] of this.items) { if (k === this.lent) continue; _a.set(p.x + v.x, p.y + 0.4, p.z + v.z).sub(P.mouth); const l = _a.length(), s = l * (1.7 - 0.7 * (_a.dot(_b) / Math.max(l, 0.1))); if (s < bs) { bs = s; b = v; bk = k; } } this.closeTo = b ? { k: bk, i: b.i, x: b.x, z: b.z } : null; if (b) over(b, smoothstep(C.close, C.close - 1.2, bs));
    }
    if (this.her && this.partner) { const q = this.her, x = p.x + q.x, z = p.z + q.z; T.show(2, _a.set(x, p.floorY(x, z) + C.hang + 1.25, z), esc(this.nameHer()), cam, 0.8); }
    T.end();
    const on = !!(this.lent && this.clock !== null && free && this.clock < 240 && this.mind.pos.distanceTo(P.pos) < 80); if (on) { const s = Math.floor(this.clock); if (s !== this.sec) { this.sec = s; this.watch.innerHTML = `Find the crab<b>${s} s</b>`; } } if (on !== this.watchOn) { this.watchOn = on; this.watch.classList.toggle('on', on); }
  }

  // ---------------------------------------------------------------- sounds, all of them small
  landSound(id, v = 1) { const t = this.T.def(id), A = this.game.audio; if (!A.ready || !t) return; const n = A.now + C.fall; if (t.kind === 'glass') [79, 86, 91].forEach((k, i) => A.pluck(n + i * 0.06, 440 * 2 ** ((k - 69) / 12), 0.16 * v)); else { A.tone(n, 'sine', id === 'bell' ? 620 : 210, id === 'bell' ? 600 : 90, id === 'bell' ? 0.9 : 0.12, 0.3 * v); A.noiseHit(n, 0.16, 'lowpass', 900, 260, 0.22 * v, 0.7); } if (id === 'duck') { A.tone(n + 0.05, 'square', 720, 980, 0.07, 0.05 * v); A.tone(n + 0.14, 'square', 900, 640, 0.09, 0.04 * v); } }
  sound(k, v = 1) {
    const A = this.game.audio; if (!A.ready || v < 0.03) return; const t = A.now, pl = (m, at = 0, g = 0.16) => A.pluck(t + at, 440 * 2 ** ((m - 69) / 12), g * v);
    if (k === 'up') { pl(72); pl(79, 0.06); } else if (k === 'next') pl(76, 0, 0.12); else if (k === 'open') { pl(67); pl(74, 0.09); pl(79, 0.18); } else if (k === 'tip') pl(this.stepN % 2 ? 86 : 83, 0, 0.09); else if (k === 'patter') A.noiseHit(t, 0.03, 'highpass', 3000, 2400, 0.12 * v); else if (k === 'eek') { A.tone(t, 'triangle', 900, 1700, 0.09, 0.2 * v); A.tone(t + 0.1, 'triangle', 1500, 1100, 0.08, 0.14 * v); } else if (k === 'in') { A.tone(t, 'sine', 420, 200, 0.07, 0.24 * v); A.noiseHit(t, 0.04, 'bandpass', 1800, 900, 0.2 * v, 1.2); } else if (k === 'tick') { A.noiseHit(t, 0.025, 'highpass', 3400, 2800, 0.2 * v); A.noiseHit(t + 0.13, 0.025, 'highpass', 3400, 2800, 0.16 * v); } else if (k === 'caught') { A.pop(0.8 * v); [72, 76, 79, 84].forEach((m, i) => pl(m, 0.12 + i * 0.08, 0.2)); } else if (k === 'gone') { pl(67, 0, 0.2); pl(63, 0.16, 0.2); pl(60, 0.34, 0.22); } else if (k === 'shutter') { A.noiseHit(t, 0.03, 'highpass', 2600, 2000, 0.4 * v); A.noiseHit(t + 0.07, 0.05, 'bandpass', 1500, 900, 0.3 * v); }
  }
  // (T or the title screen brought her: say hello as if she had been away)
  arrive() { this.outT = 99; this.inT = undefined; }
}

export class Cove {
  static meta = { id: 'cove', name: 'The cove', tab: 'The cove', short: 'Your own place, and what you found', place: true, line: 'Put it where you like it', solo: 'Put it where you like it', keys: '<b>E</b> set it down' };
  static World = CoveWorld;
  constructor(play) { this.play = play; }
  setup() {
    const L = this.play, W = L.worlds.cove; this.done = false; if (!W) return;
    // (inside, with the gate behind them: put down before it, two testers never knew it was the cove)
    L.P.placeAt(W.place.gate(C.ring - 8, L.pair ? (L.me ? 1.7 : -1.7) : 0, V()), C.gap + Math.PI, 'swim'); W.arrive();
  }
  // nothing to count down to: back to the free sea in the first frame, only somewhere else
  update() {
    if (this.done) return; this.done = true; const L = this.play, u = L.game.ui; u.toast = () => {}; // (it would say how to play again)
    try { L.leave(false); } finally { delete u.toast; }
  }
  card() { return { title: 'The cove', find: null, again: false }; }
  stop() {}
}
