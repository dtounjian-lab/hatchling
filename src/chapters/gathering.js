// Chapter id 4, The Gathering.
import * as THREE from 'three';
import { Chapter } from './base.js';
import { groundHeight } from '../world/terrain.js';
import { SPECIES } from '../species.js';
import { rand, clamp, smoothstep, damp, dampAngle, wrapAngle } from '../core/util.js';

const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _u = new THREE.Vector3();

// ============================================================== V The Gathering
export class Gathering extends Chapter {
  static meta = { title: 'The Gathering', sub: 'You are not alone out here', mood: 'gathering' };

  enter() {
    const G = this.game, P = G.player;
    // a June afternoon, years later
    G.setLight('gathering');
    G.setSky('dusk');
    P.control = true;
    P.growth = 1;
    P.depthLimit = -1e9;
    P.bounds = { minX: -215, maxX: 215, minZ: -1370, maxZ: -60 };
    G.sys.food = true; G.sys.sharks = false;
    G.crowd.clear();
    // (years later, in clear sunlit water over the open Gulf, wherever it was that she finished growing: left where she was,
    // the gathering and all that follows played out in the black of the deep)
    P.placeAt(new THREE.Vector3(0, -13, -840), Math.PI, 'swim');
    P.breath = 1; P.health = P.maxHealth;
    G.rig.override = null; G.rig.snap(P);
    const fwd = P.forward(new THREE.Vector3()); fwd.y = 0; fwd.normalize();
    const center = P.pos.clone().addScaledVector(fwd, 70);
    center.x = clamp(center.x, -150, 150);
    center.z = clamp(center.z, -1300, -120);
    center.y = clamp(P.pos.y, -20, -8);
    const gh = groundHeight(center.x, center.z);
    if (center.y < gh + 8) center.y = Math.min(-6, gh + 8);
    this.center = center;
    this.boids = [];
    const N = 60;
    for (let i = 0; i < N; i++) {
      const sp = SPECIES[i % SPECIES.length];
      const p = center.clone().add(new THREE.Vector3(rand(-14, 14), rand(-5, 5), rand(-14, 14)));
      const a = G.crowd.spawn(sp, 1, p);
      if (!a) break;
      a.size = 2.0 * sp.stats.size * rand(0.85, 1.02);
      a.mode = 'swim';
      a.vel.set(rand(-1, 1), 0, rand(-1, 1)).normalize().multiplyScalar(3);
      a.phase = rand(0, 1);
      a.data = { slot: new THREE.Vector3(((i % 7) - 3) * 4.2, (Math.floor(i / 7) % 3 - 1) * 3.2, -7 - Math.floor(i / 21) * 6.5), prevYaw: 0 };
      this.boids.push(a);
    }
    this.harmony = 0;
    G.hud({ meters: true, growth: false, diet: false });
    G.ui.harmony(0);
    G.ui.setObjective('A gathering of turtles. Swim to them');
    G.ui.tips('Swim into the school<br>Lead them in long, gentle turns<br>They will follow you');
    G.showCard(Gathering.meta);
    G.audio.intensity = 0.55;
    this.joined = false;
  }

  // The end of the years that went by (flow/passage.js): the lens lies under her and looks up, and the school comes toward her and over her
  // between her and the light, first one, then three, then all of them. Afterwards they are a school like any other
  crossing(on) {
    const P = this.game.player;
    if (!on) { this.cross = 0; return; }
    this.cross = 1; const f = P.forward(_u).setY(0).normalize();
    this.boids.forEach((a, i) => {
      const far = i < 1 ? 11 : i < 4 ? 18 + i * 1.5 : i < 16 ? 27 + (i - 4) * 1.1 : 42 + (i - 16) * 0.8, side = i < 1 ? 1.2 : ((i * 7.31) % 1 - 0.5) * (i < 4 ? 8 : i < 16 ? 15 : 30);
      a.pos.set(P.pos.x + f.x * far + f.z * side, clamp(P.pos.y + 3.2 + ((i * 3.77) % 1) * 5, -P.pos.y > 8 ? -9.5 : P.pos.y, -1.8), P.pos.z + f.z * far - f.x * side);
      a.vel.copy(f).multiplyScalar(-2.4 - ((i * 5.13) % 1) * 0.8); a.yaw = Math.atan2(a.vel.x, a.vel.z); a.pitch = a.roll = 0;
    });
  }

  update(dt) {
    super.update(dt);
    const G = this.game, P = G.player;
    if (this.cross) {
      // (straight on over her, each at her own pace)
      for (const a of this.boids) { if (!a.active) continue; a.pos.addScaledVector(a.vel, dt); a.phase += dt * (0.35 + a.vel.length() * 0.08); a.amp = 0.8; a.glide = damp(a.glide, 0.2, 2, dt); a.roll = Math.sin(this.t * 0.8 + a.i) * 0.12; }
      return;
    }
    const pf = P.forward(new THREE.Vector3());
    // (they follow where she was heading a moment ago: measured against her nose of this instant, every turn and dive she was asked for counted against her)
    const lead = (this.lead ||= pf.clone()); lead.lerp(pf, 1 - Math.exp(-1.6 * dt)); _u.copy(lead).normalize();
    const pSpeed = P.vel.length();
    let aligned = 0, near = 0;
    const cy = Math.cos(P.yaw), sy = Math.sin(P.yaw);
    for (const a of this.boids) {
      if (!a.active) continue;
      const acc = _v.set(0, 0, 0);
      let sep = new THREE.Vector3(), ali = new THREE.Vector3(), coh = new THREE.Vector3(), n = 0;
      for (const b of this.boids) {
        if (b === a || !b.active) continue;
        const dx = a.pos.x - b.pos.x, dy = a.pos.y - b.pos.y, dz = a.pos.z - b.pos.z;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < 100) {
          n++;
          ali.add(b.vel); coh.add(b.pos);
          if (d2 < 12) { const d = Math.sqrt(d2) + 1e-3; sep.x += dx / d / d; sep.y += dy / d / d; sep.z += dz / d / d; }
        }
      }
      if (n) {
        ali.divideScalar(n).sub(a.vel).multiplyScalar(0.6);
        coh.divideScalar(n).sub(a.pos).multiplyScalar(0.25);
        acc.add(ali).add(coh);
      }
      acc.addScaledVector(sep, 9);
      const toP = _w.copy(P.pos).sub(a.pos);
      const dP = toP.length();
      if (dP < 45) {
        // formation slot around the leader, rotated with her heading
        const s = a.data.slot;
        const tx = P.pos.x + s.x * cy + s.z * sy;
        const tz = P.pos.z - s.x * sy + s.z * cy;
        const ty = P.pos.y + s.y + pf.y * s.z;
        const slot = new THREE.Vector3(tx - a.pos.x, ty - a.pos.y, tz - a.pos.z);
        acc.addScaledVector(slot, 0.9);
        acc.addScaledVector(P.vel.clone().sub(a.vel), 1.3); // mirror her turns and dives
        if (dP < 3.2) acc.addScaledVector(toP, -3 / Math.max(dP, 0.5));
        near++;
        if (a.vel.lengthSq() > 1 && a.vel.clone().normalize().dot(_u) > 0.68) aligned++;
      } else {
        acc.addScaledVector(toP.normalize(), 2.5);
      }
      a.vel.addScaledVector(acc, dt);
      const maxS = Math.max(3, P.maxSpeed * 1.2);
      const sp = a.vel.length();
      if (sp > maxS) a.vel.multiplyScalar(maxS / sp);
      if (sp < 1.8) a.vel.multiplyScalar(1.8 / Math.max(sp, 0.01));
      a.pos.addScaledVector(a.vel, dt);
      const gh = groundHeight(a.pos.x, a.pos.z) + a.size * 0.6;
      if (a.pos.y < gh) { a.pos.y = gh; a.vel.y = Math.abs(a.vel.y); }
      if (a.pos.y > -a.size * 0.4) { a.pos.y = -a.size * 0.4; a.vel.y = -Math.abs(a.vel.y) * 0.5; }
      const v = a.vel;
      const yaw = Math.atan2(v.x, v.z);
      const turn = wrapAngle(yaw - a.yaw) / Math.max(dt, 1e-4);
      a.yaw = dampAngle(a.yaw, yaw, 5, dt);
      a.pitch = damp(a.pitch, Math.asin(clamp(v.y / Math.max(v.length(), 1e-3), -0.9, 0.9)), 4, dt);
      a.roll = damp(a.roll, clamp(-turn * 0.3, -0.8, 0.8), 3, dt);
      const accel = acc.dot(v) > 0;
      a.amp = damp(a.amp, accel ? 1 : 0.4, 2, dt);
      a.glide = damp(a.glide, accel ? 0 : 0.6, 2, dt);
      a.phase += dt * (0.35 + v.length() * 0.08);
      a.turn = clamp(turn * 0.2, -1, 1);
    }
    const N = this.boids.length;
    if (near > N * 0.3 && !this.joined) {
      this.joined = true;
      G.ui.setObjective('Lead them in long, gentle turns');
      G.audio.swell();
    }
    const frac = aligned / N;
    this.dbg = { aligned, near, pSpeed, frac };
    // (after a while they fall in with her more readily, and what is won stays won: nobody has to lead them for ever)
    const kind = smoothstep(60, 130, this.t); this.frac = frac;
    if (frac > 0.45 - 0.2 * kind && pSpeed > P.maxSpeed * (0.3 - 0.12 * kind)) this.harmony = Math.min(1, this.harmony + dt / 20);
    else this.harmony = Math.max(0, this.harmony - (dt / 70) * (1 - kind));
    G.ui.harmony(this.harmony);
    G.audio.intensity = 0.5 + this.harmony * 0.5;
    if (this.harmony >= 1 && !this.doneFlag) {
      this.doneFlag = true;
      G.ui.toast('In perfect harmony', 'gold');
      G.audio.chime();
      G.later(1.5, () => G.goto(5));
    }
  }

  next() {
    if (this.doneFlag) return null; const P = this.game.player; let n = 0; const c = (this._mid ||= new THREE.Vector3()).set(0, 0, 0);
    for (const a of this.boids) if (a.active) { c.add(a.pos); n++; } if (n) c.divideScalar(n);
    const far = c.distanceTo(P.pos) > 40;
    return far ? { key: 'to', at: c, label: 'The gathering', prog: this.harmony, after: 18, say: 'Swim to the school with <b>W</b><br>They will follow her' }
      : { key: 'lead', prog: this.harmony, grain: 0.04, after: 18, say: 'Keep swimming with <b>W</b> and turn gently<br>The line fills while they swim as one' };
  }

  exit() { this.game.ui.harmony(null); }
}
