// Hatchlings that tag along behind the turtles during Today, like ducklings. Two when she is alone,
// three for a pair, one more once the garden has seen seven stamps. No chores: they cannot be lost or
// hurt, they want nothing, and they are the same hatchlings every day (names and looks come from the
// garden's seed, or the room's).
//
//   look        a mix of the two turtles' species (alone: her own, each a little different)
//   behavior    a loose line behind the nearer turtle, each following the one ahead with a little lag and
//               wobble; a hurry when left behind; up to the surface when she breathes; tucked in under her
//               when a shark shows; a wander toward a jellyfish or a planted plot when she idles; and a wait
//               at the freighter's doorway while she is inside
//   together    both windows run the same motion; the window that decides the world (net/world.js) adds
//               where each one is to its rounds, and the other eases toward that
//
// They are agents of the instanced turtle crowd (creatures/turtleCrowd.js), so they cost one more
// instance each in draw calls that are already there.
import * as THREE from 'three';
import { clamp, lerp, damp, dampAngle, wrapAngle, mulberry32, TAU } from '../core/util.js';
import { groundHeight, WRECK_SITE } from '../world/terrain.js';
import { surfaceHeight } from '../world/water.js';
import { SPECIES, speciesColors } from '../species.js';
import { NAMES, hash, shuffled } from './day.js';
import { Tags } from './tags.js';

const SIZE = 0.46; // a little larger than life, so they read beside a grown turtle
const GAP = 1.15; // how far each keeps behind the one ahead
const COMPANY = 170; // seconds the freed ridley stays with them
const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _f = new THREE.Vector3(), _c1 = {}, _c2 = {}, _col = new THREE.Color();
const r = Math.round;

export class Followers {
  constructor(game, today) {
    this.game = game; this.today = today;
    this.list = []; // { a (crowd agent), name, i, vel, cur, wob }
    this.guest = null; // the ridley she freed, for a while
    this.on = false;
    this.lead = null; // the turtle they are behind
    this.leadSlot = -1;
    this.door = new THREE.Vector3(); this.hasDoor = false;
    this.idleT = 0; this.curT = 2; this.tuck = 0;
    this.tags = new Tags(5, 'name');
    this.lookKey = '';
    this.told = null; // what the leading window last said (co-op)
  }

  get names() {
    const seed = this.game.garden ? this.game.garden.seed : 1;
    if (this._names && this._seed === seed) return this._names;
    this._seed = seed;
    return (this._names = shuffled(NAMES, mulberry32(hash(seed ^ 0x51ed))).slice(0, 4));
  }
  // two alone, three together, one more after seven stamps
  get want() { const T = this.today; return (T.pair ? 3 : 2) + (T.stampsEver >= 7 ? 1 : 0); }

  // ---------------------------------------------------------------- who they are
  // the two species they take after: the room's first seat and its second (alone: her own, twice)
  parents() {
    const G = this.game, N = G.net, who = this.today.pair ? G.coop.partner : null;
    if (!who) return [G.species, G.species];
    return N.slot === 0 ? [G.species, who.species] : [who.species, G.species];
  }
  dress(f) {
    const G = this.game, C = G.crowd, a = f.a, [A, B] = this.parents(), mixed = A !== B;
    const rr = mulberry32(hash(this.game.garden.seed + f.i * 7919));
    // the shell and head of one parent, the colors of both
    const sp = mixed ? (f.i % 2 ? B : A) : A, other = sp === A ? B : A;
    C.setSpecies(a, sp, 0);
    // (hatchling proportions, with enough of the grown colors showing to tell whose they are)
    const ca = speciesColors(sp, 0.42, _c1), cb = speciesColors(other, 0.42, _c2);
    const t = mixed ? [0.3, 0.55, 0.42, 0.68][f.i % 4] : 0, light = 0.9 + 0.32 * rr(), warm = (rr() - 0.5) * 0.16;
    const mix = (k) => { _col.copy(ca[k]).lerp(cb[k], t).multiplyScalar(light); _col.r *= 1 + warm; _col.b *= 1 - warm; return _col; };
    const i = a.i;
    let c = mix('shellA'); C.aColA.setXYZ(i, c.r, c.g, c.b);
    c = mix('shellB'); C.aColB.setXYZ(i, c.r, c.g, c.b);
    c = mix('plastron'); C.aColC.setXYZ(i, c.r, c.g, c.b);
    c = mix('skinA'); C.aSkinA.setXYZ(i, c.r, c.g, c.b);
    c = mix('skinB'); C.aSkinB.setXYZ(i, c.r, c.g, c.b);
    for (const at of [C.aColA, C.aColB, C.aColC, C.aSkinA, C.aSkinB]) at.needsUpdate = true;
    a.size = SIZE * (0.9 + 0.2 * rr()) * (0.9 + 0.1 * sp.stats.size);
  }

  spawnOne(i, near) {
    const G = this.game, P = near || G.player;
    _v.copy(P.pos).addScaledVector(P.forward(_f), -(P.size + 1 + i * GAP)); _v.y = Math.min(_v.y - 0.2, -0.4);
    const a = G.crowd.spawn(G.species, 0, _v);
    if (!a) return null;
    a.mode = 'swim'; a.state = 'follower'; a.data = { today: 'follower', i }; a.yaw = P.yaw; a.phase = i * 0.27;
    const f = { a, i, name: this.names[i] || NAMES[i], vel: new THREE.Vector3(), cur: null, wob: i * 1.9 + 0.4, fix: new THREE.Vector3(), hurry: 0 };
    this.dress(f);
    return f;
  }

  begin() {
    this.on = true; this.lead = null; this.leadSlot = -1; this.hasDoor = false; this.told = null; this.guest = null;
    this.list = [];
    this.fit();
  }
  // as many as there should be, dressed for whoever is here
  fit() {
    const want = this.want, [A, B] = this.parents(), key = `${A.id}|${B.id}|${this.game.garden.seed}`;
    while (this.list.length > want) { const f = this.list.pop(); f.a.active = false; }
    while (this.list.length < want) { const f = this.spawnOne(this.list.length, this.lead); if (!f) break; this.list.push(f); if (this.game.time > 2 && this.game.state === 'play') this.game.particles.bubbles.burst(f.a.pos, 8, 0.8, 1, 0.04); }
    if (key !== this.lookKey) { this.lookKey = key; this._names = null; this.list.forEach((f, i) => { f.name = this.names[i] || NAMES[i]; this.dress(f); }); }
  }
  end() {
    this.on = false;
    for (const f of this.list) if (f.a.data && f.a.data.today === 'follower') f.a.active = false;
    this.list = [];
    if (this.guest && this.guest.a) this.guest.a.active = false;
    this.guest = null;
    this.tags.hide();
  }

  // the ridley freed from the net: a loop for joy, then a place at the end of the line for a while
  adopt(agent, freedAt, fresh) {
    agent.data = { today: 'guest' }; agent.state = 'guest';
    this.guest = { a: agent, f: freedAt, loop: fresh ? 0 : 99, vel: new THREE.Vector3(), fix: new THREE.Vector3(), leaving: 0, c: agent.pos.clone() };
  }

  // ---------------------------------------------------------------- which turtle, and where the door is
  choose() {
    const G = this.game, W = G.wreck && G.wreck.ready ? G.wreck : null;
    const head = this.list.length ? this.list[0].a.pos : G.player.pos;
    let best = null, bs = 1e18;
    for (const p of G.players) {
      if (p !== G.player && (!p.visible || !this.today.pair)) continue;
      if (p.mode !== 'swim' && p.mode !== 'air') continue;
      // (the one out in open water, before the one inside the ship; and no hopping between them for a hair's difference)
      let s = p.pos.distanceToSquared(head) * (p === this.lead ? 0.6 : 1);
      if (W && Math.hypot(p.pos.x - WRECK_SITE.x, p.pos.z - WRECK_SITE.z) < 60 && W.roomAt(p.pos, 1.1)) s += 1e6;
      if (s < bs) { bs = s; best = p; }
    }
    return best || G.player;
  }
  slotOf(p) { const N = this.game.net; return p === this.game.player ? (N.active ? N.slot : 0) : p.slot; }
  bySlot(s) { const G = this.game, N = G.net; return G.players.find((p) => (p === G.player ? (N.active ? N.slot : 0) : p.slot) === s) || null; }

  // ---------------------------------------------------------------- every frame of an outing
  update(dt) {
    const G = this.game, t = G.time, W = G.wreck && G.wreck.ready ? G.wreck : null;
    if (!this.on) return;
    if (this.list.length !== this.want) this.fit();
    else if ((this._fitT = (this._fitT || 0) - dt) <= 0) { this._fitT = 1; this.fit(); }
    // the leading window's choice of turtle stands in both; alone, or leading, it is made here
    const follows = G.world && !G.world.leads;
    let L = follows && this.told && performance.now() - this.told.at < 1500 ? this.bySlot(this.told.slot) : null;
    if (!L) L = this.choose();
    this.lead = L; this.leadSlot = this.slotOf(L);
    // (inside, by a generous measure: the gaps between her rooms are still the ship)
    const nearShip = W && Math.hypot(L.pos.x - WRECK_SITE.x, L.pos.z - WRECK_SITE.z) < 60;
    const inside = !!(nearShip && W.roomAt(L.pos, 1.1));
    // where she was when she was last in open water: that is the doorway they wait at
    if (!inside) { this.door.copy(L.pos); this.hasDoor = true; }
    // a shark close by: tuck in under her
    let shark = false;
    for (const s of G.sharks || []) if (s.pos.distanceToSquared(L.pos) < 24 * 24) { shark = true; break; }
    this.tuck = damp(this.tuck, shark ? 1 : 0, shark ? 4 : 1.2, dt);
    const sp = L.vel ? L.vel.length() : 0;
    this.idleT = sp < 1.1 ? this.idleT + dt : 0;
    const fwd = L.forward ? L.forward(_f) : _f.set(Math.sin(L.yaw), 0, Math.cos(L.yaw));
    const sy = surfaceHeight(L.pos.x, L.pos.z, t), atTop = !!L.atSurface && L.pos.y > sy - L.size;
    // someone wanders off to look at something when she idles
    this.curT -= dt;
    if (this.idleT > 1.6 && !inside && this.tuck < 0.3 && this.curT <= 0) {
      this.curT = 2.6;
      const k = Math.floor(t / 2.6) % Math.max(1, this.list.length), f = this.list[k];
      if (f && !f.cur) { const at = this.interest(f.a.pos); if (at) f.cur = { pos: at.clone(), t: 5.5, a: Math.random() * TAU }; }
    }
    let prev = null;
    const n = this.list.length;
    for (let i = 0; i < n; i++) {
      const f = this.list[i], a = f.a;
      if (!a.active) { a.active = true; }
      const tgt = _v;
      let gap = lerp(GAP + a.size * 0.5, 0.6, this.tuck);
      if (inside && this.hasDoor) {
        // waiting at the doorway: a loose knot, looking in after her
        const ang = (i / n) * TAU + t * 0.25;
        tgt.set(this.door.x + Math.cos(ang) * 1.1, this.door.y + Math.sin(t * 0.8 + f.wob) * 0.3 + (i % 2) * 0.4, this.door.z + Math.sin(ang) * 1.1);
        f.cur = null;
      } else if (f.cur && this.idleT > 0.5 && this.tuck < 0.3) {
        f.cur.t -= dt; f.cur.a += dt * 0.9;
        tgt.set(f.cur.pos.x + Math.cos(f.cur.a) * 0.9, f.cur.pos.y + 0.35 + Math.sin(f.cur.a * 1.7) * 0.2, f.cur.pos.z + Math.sin(f.cur.a) * 0.9);
        if (f.cur.t <= 0 || f.cur.pos.distanceToSquared(L.pos) > 14 * 14) f.cur = null;
      } else {
        f.cur = null;
        if (this.tuck > 0.5) {
          // under her shell, close as they can get
          const ang = (i / n) * TAU;
          tgt.copy(L.pos).addScaledVector(fwd, -0.2 * L.size); tgt.x += Math.cos(ang) * 0.55; tgt.z += Math.sin(ang) * 0.55; tgt.y -= L.size * 0.32 + 0.1;
        } else if (!prev) {
          // (behind her and a little under her keel, off to one side: out of the line between the lens and her shell)
          tgt.copy(L.pos).addScaledVector(fwd, -(L.size * 0.75 + 0.9));
          tgt.y -= L.size * 0.3; tgt.x += fwd.z * L.size * 0.38; tgt.z -= fwd.x * L.size * 0.38;
        } else {
          // behind the one ahead, on the line from her to me
          _w.copy(a.pos).sub(prev.pos); const d = _w.length() || 1;
          tgt.copy(prev.pos).addScaledVector(_w, gap / d);
        }
        // a little wobble of her own
        const wk = 1 - this.tuck;
        tgt.x += Math.sin(t * 1.3 + f.wob) * 0.22 * wk; tgt.z += Math.cos(t * 1.1 + f.wob * 1.7) * 0.22 * wk; tgt.y += Math.sin(t * 0.9 + f.wob * 0.6) * 0.16 * wk;
        if (atTop) tgt.y = Math.max(tgt.y, sy);
      }
      this.swim(f, tgt, dt, L, t);
      prev = a;
    }
    this.updateGuest(dt, L, prev, fwd, t);
    this.label(dt);
  }

  // one small turtle heads for a point: quick when far, easing in when near, never out of the water or into the sand
  swim(f, tgt, dt, L, t, size = 1) {
    const a = f.a, G = this.game;
    const far = a.pos.distanceTo(L.pos);
    // never lost: left far behind (a rescue, a long glide), she is simply there again
    if (far > 75) { a.pos.copy(L.pos).addScaledVector(_w.set(Math.sin(L.yaw), 0, Math.cos(L.yaw)), -(L.size + 1.2 + f.i * 0.8)); a.pos.y = Math.min(a.pos.y, -0.4); f.vel.set(0, 0, 0); f.fix.set(0, 0, 0); G.particles.bubbles.burst(a.pos, 6, 0.6, 1, 0.04); return; }
    f.hurry = damp(f.hurry, far > 13 ? 1 : 0, 2, dt);
    const vmax = (L.maxSpeed || 8) * lerp(1.12, 1.9, f.hurry) * size;
    _w.copy(tgt).sub(a.pos);
    const d = _w.length();
    const want = Math.min(vmax, d * 3.4);
    if (d > 1e-4) _w.multiplyScalar(want / d);
    f.vel.lerp(_w, 1 - Math.exp(-5 * dt));
    a.pos.addScaledVector(f.vel, dt);
    // (the leading window's word on where she is, eased in)
    if (f.fix.lengthSq() > 1e-6) { const k = Math.min(1, dt * 4); a.pos.addScaledVector(f.fix, k); f.fix.multiplyScalar(1 - k); }
    const sy = surfaceHeight(a.pos.x, a.pos.z, t), g = groundHeight(a.pos.x, a.pos.z);
    // (at the surface she floats as her mother does: the dome of her shell out, the rest under)
    a.pos.y = clamp(a.pos.y, g + a.size * 0.4, sy - a.size * 0.3 - 0.07);
    const v = f.vel, s = v.length();
    if (s > 0.15) {
      const yaw = Math.atan2(v.x, v.z), turn = wrapAngle(yaw - a.yaw);
      a.yaw = dampAngle(a.yaw, yaw, 7, dt);
      a.pitch = damp(a.pitch, Math.asin(clamp(v.y / s, -0.8, 0.8)), 5, dt);
      a.roll = damp(a.roll, clamp(-turn * 1.4, -0.7, 0.7), 4, dt);
      a.turn = clamp(turn * 1.5, -1, 1);
    } else { a.yaw = dampAngle(a.yaw, Math.atan2(L.pos.x - a.pos.x, L.pos.z - a.pos.z), 1.5, dt); a.pitch = damp(a.pitch, 0, 3, dt); a.roll = damp(a.roll, 0, 3, dt); a.turn = 0; }
    // small flippers, quick strokes: quicker still in a hurry
    a.phase += dt * (0.8 + s * 0.42 + f.hurry * 0.8);
    a.amp = damp(a.amp, s > 0.4 ? 1 : 0.45, 4, dt);
    a.glide = damp(a.glide, s > 0.4 ? 0 : 0.5, 3, dt);
    a.mode = 'swim';
    a.vel.copy(v);
  }

  updateGuest(dt, L, prev, fwd, t) {
    const g = this.guest, G = this.game;
    if (!g) return;
    const a = g.a;
    if (!a.active) { this.guest = null; return; }
    g.loop += dt;
    const left = COMPANY - (this.today.now() - g.f) / 1000;
    if (left <= 0 && g.loop > 6) g.leaving += dt;
    const tgt = _v;
    if (g.leaving > 0) {
      // off to sea, in her own time
      tgt.set(a.pos.x - 6, Math.min(a.pos.y, -6) - 1.5, a.pos.z - 30);
      if (g.leaving > 14 || a.pos.distanceTo(L.pos) > 55) { a.active = false; this.guest = null; return; }
      if (g.leaving < dt * 1.5 && G.state === 'play' && !this.today.pausedUI) G.ui.toast('The ridley turns for open water', 'meh');
    } else if (g.loop < 5.2) {
      // the happy loop: round the turtle who freed her, over and under
      const w = g.loop * 2.1, R = 2.6 + L.size;
      tgt.set(L.pos.x + Math.cos(w) * R, L.pos.y + Math.sin(w * 2) * 1.3 + 0.4, L.pos.z + Math.sin(w) * R);
      a.roll = damp(a.roll, Math.sin(w * 2) * 0.9, 6, dt);
    } else {
      const ahead = prev || L, gap = GAP + 1.0;
      if (prev) { _w.copy(a.pos).sub(prev.pos); const d = _w.length() || 1; tgt.copy(prev.pos).addScaledVector(_w, gap / d); }
      else tgt.copy(L.pos).addScaledVector(fwd, -(L.size + 1.6));
      tgt.y += Math.sin(t * 0.7) * 0.25; tgt.x += Math.sin(t * 0.9 + 2) * 0.3;
      void ahead;
    }
    const f = (g.f2 ||= { a, i: 4, vel: g.vel, fix: g.fix, hurry: 0 });
    this.swim(f, tgt, dt, L, t, g.loop < 5.2 ? 1.5 : 1);
  }

  // something worth a look near a point: a jellyfish, or a plot with something growing in it
  interest(pos) {
    const G = this.game, J = G.jellies, Gd = G.garden;
    if (Gd && Gd.built && Gd.shown) {
      let best = null, bd = 9 * 9;
      Gd.state.plots.forEach((p, i) => { if (!p) return; const d = Gd.plots[i].distanceToSquared(pos); if (d < bd) { bd = d; best = Gd.plots[i]; } });
      if (best) return _w.copy(best).setY(best.y + 0.9);
    }
    if (J && J.nearest) { const n = J.nearest(pos, 9); if (n && n.pos.y < -0.6) return _w.copy(n.pos).setY(n.pos.y + 0.2); }
    return null;
  }

  // a name when the lens is close
  label(dt) {
    const G = this.game, cam = G.camera, T = this.tags;
    T.begin();
    if (G.state === 'play' && !(G.photo && G.photo.on) && !G.paused) {
      for (const f of this.list) {
        const d = f.a.pos.distanceTo(cam.position);
        if (d < 6.5) T.show(f.i, f.a.pos, f.name, cam, clamp((6.5 - d) / 2.2, 0, 1) * 0.92, f.a.size * 0.75);
      }
    }
    T.end();
    void dt;
  }

  // ---------------------------------------------------------------- one world for two (net/world.js calls these)
  // the leading window: whom they follow, and where each one is (hundredths)
  pack(d) {
    if (!this.on || !this.list.length) return;
    const o = [this.leadSlot, this.list.length];
    for (const f of this.list) o.push(r(f.a.pos.x * 100), r(f.a.pos.y * 100), r(f.a.pos.z * 100));
    const g = this.guest;
    if (g && g.a.active) o.push(r(g.a.pos.x * 100), r(g.a.pos.y * 100), r(g.a.pos.z * 100));
    d.fo = o;
  }
  // the following window: ease toward where the leader has them (each has gone on for as long as the word took)
  apply(o, age) {
    if (!this.on || !Array.isArray(o)) return;
    this.told = { slot: o[0], at: performance.now() };
    const n = Math.min(o[1], this.list.length);
    const take = (f, k) => {
      if (o[k + 2] === undefined) return;
      const a = f.a, v = f.vel;
      f.fix.set(o[k] / 100 + v.x * age - a.pos.x, o[k + 1] / 100 + v.y * age - a.pos.y, o[k + 2] / 100 + v.z * age - a.pos.z);
      if (f.fix.lengthSq() > 49) { a.pos.add(f.fix); f.fix.set(0, 0, 0); }
    };
    for (let i = 0; i < n; i++) take(this.list[i], 2 + i * 3);
    const g = this.guest;
    if (g && g.a.active && g.f2) take(g.f2, 2 + o[1] * 3);
  }
}
