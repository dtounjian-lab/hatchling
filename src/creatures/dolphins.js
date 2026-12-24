// A pod of bottlenose dolphins, like the residents of nearby Sarasota Bay. They cruise past now and
// then, porpoising at the surface. And a few manatees that graze the seagrass shallows and come up to breathe.
import * as THREE from 'three';
import { groundHeight } from '../world/terrain.js';
import { rand, clamp, damp, mulberry32 } from '../core/util.js';
import { M, loadSeaKit, speciesOf, SwimBatch, writeSwimmer, beatHz, seabedY } from './sealife.js';

const G = 14; // how hard gravity takes a leaping dolphin back (units per second squared)
const _t = new THREE.Vector3(), _s = new THREE.Vector3(), _f = new THREE.Vector3();

export class Dolphins {
  constructor(scene, count = 5) {
    this.scene = scene;
    this.sp = speciesOf('dolphin');
    // until the models arrive there is nothing to draw (the pod still travels, so the game can hear it)
    this.mesh = new THREE.Group();
    this.batch = null;
    this.list = [];
    for (let i = 0; i < count; i++) {
      // a place in the pod: across, up, along its line of travel; the last one is a calf at its mother's flank
      // (staggered like geese, each a body width clear of the next)
      const calf = count > 3 && i === count - 1;
      const row = Math.ceil(i / 2), sideOf = i % 2 ? 1 : -1;
      const off = calf ? new THREE.Vector3(1.7, 0.5, -1.2) : new THREE.Vector3(sideOf * row * rand(3.0, 4.0), rand(-1.1, 1.1), -row * rand(3.2, 4.6));
      this.list.push({
        pos: new THREE.Vector3(0, -3, -200), vel: new THREE.Vector3(0, 0, -6), off, calf,
        fwd: new THREE.Vector3(0, 0, -1), speed: 7, state: 'cruise', leapAt: -1, air: 0,
        pitchRate: 0, roll: 0, bend: 0, arch: 0, amp: 1, ph: rand(0, 6.28), seed: rand(0, 1),
        size: calf ? 0.6 : rand(0.92, 1.08),
      });
    }
    this.center = new THREE.Vector3(0, -3, -200);
    this.dir = new THREE.Vector3(1, 0, 0);
    this.visitT = 20;
    this.waveT = 2;
    this.active = false;
    this.manatees = null;
    this.particles = null;
    this.led = null; // [play] a game has the pod (see lend)
  }

  // [play] A game takes the pod over: it stops travelling by itself, and once a frame, after the turtles have moved, `led()`
  // draws its dolphins with draw(). lend(null, herd) gives it back: whoever was in the game ({ pos, fwd, speed }) swims on
  // from where it is, the rest of the pod a little way behind.
  lend(led, herd = null) {
    const had = this.led;
    this.led = led;
    if (led) { this.active = false; return; }
    if (!had || !herd || !herd.length) return;
    this.center.set(0, 0, 0); this.dir.set(0, 0, 0);
    for (const h of herd) { this.center.addScaledVector(h.pos, 1 / herd.length); this.dir.add(h.fwd); }
    this.center.y = -3; this.dir.y = 0;
    if (this.dir.lengthSq() < 0.05) this.dir.set(1, 0, 0);
    this.dir.normalize();
    this.place();
    this.list.forEach((d, i) => {
      const h = herd[i];
      if (h) { d.pos.copy(h.pos); if (d.pos.y > -1) d.pos.y = -1; d.fwd.copy(h.fwd); d.speed = h.speed; d.vel.copy(d.fwd).multiplyScalar(d.speed); } else d.pos.addScaledVector(this.dir, -45);
    });
    this.active = true;
    this.visitT = rand(70, 110);
  }
  draw(p, f, roll, size, ph, amp, bend, arch, seed) { if (this.batch) writeSwimmer(this.batch, p.x, p.y, p.z, f.x, f.y, f.z, roll, M * size, ph, amp, bend, arch, seed, 1, 0); }

  // tier: quality tier, seed: world seed (where the manatees live), game: optional, for the splash of a leap
  async load(tier, seed = 1, game = null) {
    let kit;
    try { kit = await loadSeaKit(tier); } catch (e) { console.warn('dolphin models did not load', e); return false; }
    this.particles = game && game.particles ? game.particles : null;
    this.batch = new SwimBatch(this.scene, kit, this.sp, this.list.length);
    this.batch.begin(); this.batch.end();
    this.mesh = this.batch.mesh;
    this.manatees = new Manatees(this.scene, kit, tier, seed);
    return true;
  }

  splash(p, n) {
    if (this.particles && this.particles.splash) this.particles.splash.burst(_s.set(p.x, 0.05, p.z), n, 2.2, 0.8, 0.14, null, 2.4);
  }

  // returns distance from the pod to the player (for sound)
  update(dt, time, player, allowed) {
    dt = Math.max(dt, 1e-4); // (a paused frame has no length; the rates below divide by it)
    if (this.manatees) this.manatees.update(dt, time, player.game && player.game.camera ? player.game.camera.position : player.pos);
    if (this.led) { if (this.batch) this.batch.begin(); this.led(); if (this.batch) this.batch.end(); return 1e9; } // [play]
    this.visitT -= dt;
    const pp = player.pos;
    if (allowed && this.visitT <= 0 && pp.z < -90 && pp.z > -1000) {
      // swing the pod's path across in front of her
      const f = player.forward(new THREE.Vector3()); f.y = 0; f.normalize();
      const side = new THREE.Vector3(f.z, 0, -f.x);
      const s = Math.random() < 0.5 ? 1 : -1;
      this.center.copy(pp).addScaledVector(f, rand(25, 40)).addScaledVector(side, 70 * s);
      this.center.y = -3;
      this.dir.copy(side).multiplyScalar(-s);
      this.place();
      this.active = true;
      this.visitT = rand(70, 110);
    }
    if (this.batch) this.batch.begin();
    if (!this.active) { if (this.batch) this.batch.end(); return 1e9; }
    this.center.addScaledVector(this.dir, 7 * dt);
    this.center.x = clamp(this.center.x, -200, 200);
    if (this.center.distanceTo(pp) > 260) { this.active = false; if (this.batch) this.batch.end(); return 1e9; }
    // they come up to breathe together, one a moment after the other
    this.waveT -= dt;
    if (this.waveT <= 0) {
      this.waveT = rand(5, 9);
      let k = 0;
      for (const d of this.list) if (Math.random() < 0.8) d.leapAt = 0.25 + (k++) * rand(0.3, 0.55) + (d.calf ? 0.2 : 0);
    }
    const dir = this.dir, sx = dir.z, sz = -dir.x; // the pod's own left
    let i = 0;
    for (const d of this.list) {
      const p = d.pos, f = d.fwd;
      // its place in the pod, rising and falling a little as it swims
      _t.set(this.center.x + sx * d.off.x + dir.x * d.off.z, this.center.y + d.off.y + Math.sin(time * 0.9 + i * 1.7) * 0.8, this.center.z + sz * d.off.x + dir.z * d.off.z);
      const g = groundHeight(_t.x, _t.z) + 2;
      if (_t.y < g) _t.y = g;
      if (_t.y > -1.2) _t.y = -1.2;
      if (d.leapAt >= 0) { d.leapAt -= dt; if (d.leapAt < 0 && d.state === 'cruise' && g < -3.5) d.state = 'rise'; }
      let want = 7, pr = 0;
      const oldY = f.y;
      if (d.state === 'air') {
        // out of the water: nothing to push against, the arc is the leap
        d.vel.y -= G * dt;
        p.addScaledVector(d.vel, dt);
        d.speed = d.vel.length();
        f.copy(d.vel).multiplyScalar(1 / Math.max(d.speed, 0.01));
        if (p.y < -0.15 && d.vel.y < 0) { d.state = 'dive'; d.air = 0.9; this.splash(p, d.calf ? 8 : 18); }
      } else {
        // steer toward its place and along with the pod
        _f.copy(_t).sub(p);
        const lag = _f.dot(dir);
        _f.multiplyScalar(0.22).add(dir);
        if (d.state === 'rise') { _f.y = 0; _f.normalize(); _f.y = 0.75; want = 11; }
        else if (d.state === 'dive') { d.air -= dt; _f.y = Math.min(_f.y, -0.25 * Math.max(0, d.air)); if (d.air <= 0) d.state = 'cruise'; want = 8; }
        else want = clamp(7 + lag * 0.6, 5.5, 10);
        _f.normalize();
        const k = 1 - Math.exp(-(d.state === 'rise' ? 3.2 : 2.2) * dt);
        const fx0 = f.x, fz0 = f.z;
        f.x += (_f.x - f.x) * k; f.y += (_f.y - f.y) * k; f.z += (_f.z - f.z) * k;
        f.normalize();
        const h2 = fx0 * fx0 + fz0 * fz0;
        const yawRate = h2 > 1e-6 ? (fz0 * f.x - fx0 * f.z) / (h2 * dt) : 0;
        d.bend = damp(d.bend, clamp(yawRate * this.sp.bend, -0.4, 0.4), 5, dt);
        d.roll = damp(d.roll, clamp(-yawRate * this.sp.bank, -0.6, 0.6), 4, dt);
        d.speed = damp(d.speed, want, d.state === 'rise' ? 3 : 1.5, dt);
        d.vel.copy(f).multiplyScalar(d.speed);
        p.addScaledVector(d.vel, dt);
        if (d.state !== 'rise' && p.y > -0.9 * d.size) p.y = -0.9 * d.size; // only a leap breaks the surface
        if (d.state === 'rise' && p.y > -0.05) { d.state = 'air'; this.splash(p, d.calf ? 6 : 14); }
      }
      pr = (f.y - oldY) / dt;
      d.pitchRate = damp(d.pitchRate, pr, 6, dt);
      // the body follows the curve of its path: arched over the top of a leap
      d.arch = damp(d.arch, clamp(-d.pitchRate * 0.07, -0.1, 0.14), 6, dt);
      const inAir = d.state === 'air';
      d.amp = damp(d.amp, inAir ? 0.2 : clamp(0.5 + 0.5 * d.speed / 7, 0.6, 1.25), 6, dt);
      d.ph += dt * beatHz(this.sp, d.speed, d.size) * Math.PI * 2 * (inAir ? 0.4 : 1);
      if (d.ph > 6283.18) d.ph -= 6283.18;
      if (this.batch) writeSwimmer(this.batch, p.x, p.y, p.z, f.x, f.y, f.z, d.roll, M * d.size, d.ph, d.amp, d.bend, d.arch, d.seed, 1, 0);
      i++;
    }
    if (this.batch) this.batch.end();
    return this.center.distanceTo(pp);
  }

  // line the pod up on its path (start of a visit)
  place() {
    const dir = this.dir, sx = dir.z, sz = -dir.x;
    for (const d of this.list) {
      d.pos.set(this.center.x + sx * d.off.x + dir.x * d.off.z, this.center.y + d.off.y, this.center.z + sz * d.off.x + dir.z * d.off.z);
      d.fwd.copy(dir); d.vel.copy(dir).multiplyScalar(7); d.speed = 7;
      d.state = 'cruise'; d.leapAt = -1; d.roll = d.bend = d.arch = d.pitchRate = 0;
    }
    this.waveT = rand(1.5, 3);
  }
}

// West Indian manatees in the grass flats inside the bar (z -30 to -75). Mostly they graze, nose down,
// creeping forward; every minute or so one drifts up, puts its nostrils through the surface, and sinks back.
class Manatees {
  constructor(scene, kit, tier, seed) {
    this.sp = speciesOf('manatee');
    const n = !tier || tier.id === 'high' ? 3 : tier.id === 'medium' ? 2 : 1;
    this.batch = new SwimBatch(scene, kit, this.sp, n);
    this.batch.begin(); this.batch.end();
    const rnd = (this.rnd = mulberry32((seed ^ 0x3a9a7ee) >>> 0));
    this.list = [];
    let home = null;
    for (let i = 0; i < n; i++) {
      // the third is a calf that keeps to its mother's side
      const calf = i === 2;
      if (!calf) {
        for (let t = 0; t < 20; t++) {
          const x = (rnd() * 2 - 1) * 135, z = -46 - rnd() * 26;
          if (home && Math.abs(x - home.x) < 45) continue;
          if (groundHeight(x, z) > -3.3) continue; // room to lie on the bottom with water over its back
          home = { x, z };
          break;
        }
        if (!home) home = { x: 30, z: -62 };
      }
      const size = calf ? 0.58 : 0.95 + rnd() * 0.12;
      const a = rnd() * 6.283;
      this.list.push({
        home: { x: home.x + (calf ? 2 : 0), z: home.z + (calf ? 1 : 0) }, calf, size,
        pos: new THREE.Vector3(home.x + (calf ? 2 : 0), 0, home.z + (calf ? 1 : 0)), yaw: a, pitch: -0.2, speed: 0.2,
        state: 'graze', t: 18 + rnd() * 50, ph: rnd() * 6.28, amp: 0.2, bend: 0, arch: 0, seed: rnd(), wander: rnd() * 100,
      });
      const m = this.list[i];
      m.pos.y = seabedY(m.pos.x, m.pos.z) + this.belly(m);
    }
  }

  // how high its middle rides when the belly is on the sand
  belly(m) { return 0.5 * M * m.size; }

  update(dt, time, cam) {
    dt = Math.max(dt, 1e-4);
    const b = this.batch;
    b.begin();
    for (let i = 0; i < this.list.length; i++) {
      const m = this.list[i], p = m.pos;
      if ((p.x - cam.x) ** 2 + (p.z - cam.z) ** 2 > 150 * 150) continue;
      const g = seabedY(p.x, p.z), bottom = g + this.belly(m);
      // the surface position: back awash, snout tipped up to breathe
      const top = -0.5 * M * m.size;
      m.t -= dt;
      let wantSpeed = 0.22, wantPitch = -0.16, turn = 0.12;
      const mom = m.calf ? this.list[0] : null;
      if (mom && m.state === 'graze' && mom.state !== 'graze') { m.state = 'rise'; m.t = 0; } // the calf goes up with her
      if (m.state === 'graze') {
        // creep forward cropping grass, wandering, never far from its patch
        m.wander += dt;
        let want = m.yaw + Math.sin(m.wander * 0.13 + m.seed * 9) * 0.6;
        const hx = (mom ? mom.pos.x + 2.2 : m.home.x) - p.x, hz = (mom ? mom.pos.z + 1 : m.home.z) - p.z, hd = Math.hypot(hx, hz);
        if (hd > (mom ? 2.5 : 9)) want = Math.atan2(hx, hz);
        let dy = want - m.yaw;
        dy = Math.atan2(Math.sin(dy), Math.cos(dy));
        m.yaw += clamp(dy, -turn * dt, turn * dt);
        if (m.t <= 0) m.state = 'rise';
      } else if (m.state === 'rise') {
        wantSpeed = 0.9; wantPitch = 0.42;
        if (p.y >= top - 0.25) { m.state = 'breathe'; m.t = 3 + this.rnd() * 2.5; }
      } else if (m.state === 'breathe') {
        wantSpeed = 0.08; wantPitch = 0.2;
        if (m.t <= 0) { m.state = 'sink'; }
      } else {
        wantSpeed = 0.7; wantPitch = -0.38;
        if (p.y <= bottom + 0.5) { m.state = 'graze'; m.t = 45 + this.rnd() * 55; }
      }
      const oldPitch = m.pitch;
      m.pitch = damp(m.pitch, wantPitch, 0.9, dt);
      m.speed = damp(m.speed, wantSpeed, 0.8, dt);
      const cp = Math.cos(m.pitch), sp = Math.sin(m.pitch);
      const fx = Math.sin(m.yaw) * cp, fz = Math.cos(m.yaw) * cp;
      p.x += fx * m.speed * dt; p.z += fz * m.speed * dt; p.y += sp * m.speed * dt * 1.6;
      if (m.state === 'graze') p.y = damp(p.y, bottom, 1.5, dt);
      if (m.state === 'breathe') p.y = damp(p.y, top + Math.sin(time * 0.9 + m.seed * 6) * 0.05, 1.2, dt);
      p.y = clamp(p.y, bottom, top);
      // slow paddle strokes when it travels, almost none while it feeds
      m.ph += dt * Math.PI * 2 * beatHz(this.sp, m.speed, m.size);
      m.amp = damp(m.amp, clamp(0.15 + m.speed * 1.0, 0.15, 1.1), 1.5, dt);
      m.arch = damp(m.arch, clamp(-(m.pitch - oldPitch) / dt * 0.25, -0.08, 0.08), 3, dt);
      writeSwimmer(b, p.x, p.y, p.z, fx, sp, fz, 0, M * m.size, m.ph, m.amp, 0, m.arch, m.seed, 1, 0);
    }
    b.end();
  }
}
