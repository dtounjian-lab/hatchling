// Where the sand ends and the sea begins: one body for both. She crawls, the water lifts her, she paddles, she swims, and back again, with
// nothing in between that one could see. This alone changes her from land to swim and back, wherever `on` says so (the beach of the first
// chapters and the way out through the waves). The player asks it for four things each frame: what mode she is in, how the water carries
// her, how high it holds her, and how she lies on it. The lens has its own half (shoreLens.js). Numbers: tune/shore.js
import { Level, flow, stillDepth } from '../world/shoreline.js';
import { WAVE, surfaceHeight, surfPhase } from '../world/water.js';
import { beachY } from '../world/terrain.js';
import { clamp, damp, lerp, smoothstep, wrapAngle } from '../core/util.js';
import { TUNE } from '../tuning.js';

const HERE = [1, 2, 3]; // the run, the surf, growing up
// the higher of two lines, without a corner where they meet
const smax = (a, b, k) => { const h = Math.max(0, k - Math.abs(a - b)) / k; return Math.max(a, b) + h * h * k * 0.25; };

export class Shore {
  constructor(player) {
    this.P = player;
    this.level = new Level();
    this.on = false;
    this.sea = 0; // how much of her world is water, 0 to 1: her flippers, and whatever else must not switch
    this.deep = 0; // how deep the water is here, as she feels it, in lengths of hers
    this.up = 0; // how much the sea holds her up by itself
    this.flow = 0; // how it carries her (z)
    this.pull = 0; // a wave coming up behind her draws her toward it (play/waves.js)
    this.deepT = this.thinT = 0; this.slideT = 0; this.duckT = 0;
    this.tilt = this.heel = 0; this.dz = this.dx = 0; // how she lies on the wave
    this.wave = null; // the one she is riding in on (play/waves.js)
    this.tumT = 0; this.tumS = 1; this.tum = 0; // head over heels in a big one
    this.bank = 0; // what is left of the bank she swam in with, when she is on the sand again
    this.plane = 0; // how much she skims: fast over thin water, or on a wave, she lies on top of it and not in it
  }

  // is this the shore, and is she free to be carried?
  zone() {
    const G = this.game || (this.game = this.P.game), P = this.P;
    return G.state === 'play' && HERE.includes(G.chapterIndex) && !P.fair && !P.eggs && P.pos.z > -60 && P.pos.z < 80 && (P.mode === 'land' || P.mode === 'swim' || P.mode === 'air');
  }

  // what she feels of it where she is: the water under her, the sand, and how deep the one stands on the other
  feel(dt) {
    const P = this.P, t = P.game.time, { x, z } = P.pos, was = this.on;
    this.on = this.zone();
    if (!this.on) {
      this.sea = P.mode === 'land' || P.mode === 'locked' ? 0 : 1; this.up = 0; this.flow = 0; this.level.y = null; this.plane = 0;
      this.tilt = damp(this.tilt, 0, 6, dt); this.heel = damp(this.heel, 0, 6, dt);
      return false;
    }
    this.level.step(x, z, t, dt); this.surf = surfaceHeight(x, z, t); this.sand = beachY(x, z);
    this.deep = (this.level.y - this.sand) / P.size;
    if (!was) this.sea = P.mode === 'land' ? 0 : 1;
    return true;
  }

  // how she lies on it: half crawling and half paddling where it is thin, and on the slope of the wave under her, by as much as there is of it
  lie(dt) {
    const P = this.P, F = TUNE.shore.float, size = P.size, t = P.game.time, { x, z } = P.pos;
    const want = P.mode === 'land' ? smoothstep(0.2, 0.95, this.deep) : lerp(0.55, 1, smoothstep(0.4, 0.95, this.deep)), most = dt / TUNE.shore.wade.blend;
    this.sea += clamp(want - this.sea, -most, most);
    const near = P.mode === 'air' ? 0 : smoothstep(1.6, 0.5, (this.level.y - P.pos.y) / size) * smoothstep(0.12, 0.5, this.deep) * smoothstep(-70, -50, z);
    let a = 0, b = 0;
    if (near > 0.01) {
      const e = size * 0.75, s = Math.sin(P.yaw), c = Math.cos(P.yaw), h = (dx, dz) => Math.max(surfaceHeight(x + dx, z + dz, t), beachY(x + dx, z + dz));
      a = clamp(Math.atan2(h(s * e, c * e) - h(-s * e, -c * e), 2 * e) * F.tilt, -F.tiltMost, F.tiltMost) * near;
      b = clamp(Math.atan2(h(c * e, -s * e) - h(-c * e, s * e), 2 * e) * F.heel, -F.heelMost, F.heelMost) * near;
    }
    this.tilt = damp(this.tilt, a, 7, dt); this.heel = damp(this.heel, b, 7, dt);
  }

  // before she moves
  before(dt, I) {
    const P = this.P, T = TUNE.shore, { x, z } = P.pos;
    // (a tap of C under a wave: she goes on down by herself until it is over her. play/waves.js says when)
    if (this.duckT > 0) { this.duckT = P.control ? this.duckT - dt : 0; if (P.control) I.dive = true; }
    this.dive = !!I.dive;
    if (!this.feel(dt)) return;
    const W = T.wade, held = P.grabbed || P.digging || P.entangled;
    // she swims once the water has really lifted her, and stands again once it has really left her
    if (P.mode === 'land' && !held) {
      this.thinT = 0; this.deepT = this.deep > W.in ? this.deepT + dt : 0;
      if (this.deepT > W.inFor) this.afloat();
    } else if (P.mode === 'swim' && !held && z > -30) {
      const sea = Math.cos(P.yaw) < -0.2; // (facing the sea she stays afloat over the thin water between two waves)
      this.deepT = 0; this.thinT = this.deep < (sea ? W.outSea : W.out) ? this.thinT + dt : 0;
      if (this.thinT > W.outFor) this.ashore();
    } else this.deepT = this.thinT = 0;
    this.lie(dt);
    // how the water runs under her (a wave goes over whoever is well under it)
    const under = P.mode === 'swim' ? smoothstep(0.6, 1.8, (this.level.y - P.pos.y) / P.size) : 0;
    this.flow = damp(this.flow, held ? 0 : flow(x, z, P.game.time, P.size) * (1 - 0.85 * under) - this.pull * (1 - under), 12, dt);
    if (this.tumT > 0) { this.tumT = Math.max(0, this.tumT - dt); const k = Math.sin((1 - this.tumT) * Math.PI); this.tum = k * T.tumble.roll * this.tumS; this.flow += k * T.tumble.back * dt * 12; } else this.tum = 0;
    if (P.mode !== 'swim') this.wave = null;
    const fast = P.mode === 'land' ? P.landSpeed : Math.hypot(P.vel.x, P.vel.z), skim = held || this.dive ? 0 : this.wave ? 1 : smoothstep(2.5, 3.3, fast) * smoothstep(1.6, 0.8, this.deep) * smoothstep(0.02, 0.12, this.deep);
    this.plane = damp(this.plane, skim, skim > this.plane ? 5 : 2.2, dt);
    // does she mean to go down?
    const F = T.float, nose = smoothstep(F.noseEnd, F.nose, P.aimPitch);
    this.up = damp(this.up, (I.dive ? 0 : 1) * nose * smoothstep(F.to, F.from, z), I.dive ? 14 : 5, dt);
    this.slideT = Math.max(0, this.slideT - dt);
    // (coming off the sand she looks a little up, at the bright horizon. On the water her nose settles by itself: with nobody touching the
    // mouse she then goes under where the waves end, and not somewhere far out)
    if (this.nodT > 0) { this.nodT -= dt; if (P.lookedT > 0.5 && P.control && P.aimPitch > F.rest) P.aimPitch = damp(P.aimPitch, F.rest, 1.6, dt); }
    this.bank = damp(this.bank, 0, 7, dt);
  }

  // The other turtle: where she is and whether she swims comes over the line, how the water moves her is worked out here. She is drawn a
  // little in the past, and the waves are not: riding on them she is set onto the wave that is there now (ago: how far in the past, seconds)
  watch(dt, ago) {
    const P = this.P;
    if (!this.feel(dt)) return;
    if (P.mode === 'swim' && P.pos.z > -50) {
      const past = surfaceHeight(P.pos.x, P.pos.z, P.game.time - ago), k = smoothstep(1.8, 0.7, (past - P.pos.y) / P.size) * smoothstep(-50, -38, P.pos.z);
      P.pos.y = Math.max(P.pos.y + (this.surf - past) * k, Math.min(P.pos.y, this.sand + P.size * 0.062));
    }
    this.lie(dt);
  }

  // The sea has her: her speed and her heading go with her
  afloat() {
    const P = this.P, s = Math.sin(P.yaw), c = Math.cos(P.yaw), v = P.landSpeed;
    this.deepT = 0;
    P.mode = 'swim'; P.vel.set(s * v + this.dx, 0, c * v + this.dz); this.dx = this.dz = 0;
    P.yawRate = P.pitchRate = 0; P.coastT = 0; P.wasThrust = true; P.kickT = Math.max(P.kickT || 0, 0.6); P.kickIn = 0;
    // (her view may point anywhere on the sand; in the water it is on a leash. The leash is long at first, and draws in)
    P.leash = Math.max(1.15, Math.abs(wrapAngle(P.aimYaw - P.yaw)));
    P.lastStroke = Math.floor(P.stroke + 0.5);
    this.bank = 0; this.nodT = Math.cos(P.yaw) < -0.3 ? 3 : 0;
  }

  // The sand has her again: what speed she came with carries her on a little way, on her belly
  ashore() {
    const P = this.P, s = Math.sin(P.yaw), c = Math.cos(P.yaw), v = P.vel.x * s + P.vel.z * c;
    this.thinT = 0;
    P.mode = 'land'; P.landSpeed = Math.max(0, v); this.dx = P.vel.x - s * v; this.dz = P.vel.z - c * v;
    P.groundV = clamp(P.vel.y, -0.5, 0.5); this.slideT = 0.25 + clamp((v - 2.5) * 0.35, 0, 1.2);
    this.bank = P.roll; P.goYaw = P.yaw;
  }

  // On her feet, how the water moves her this frame (x, z) while she herself crawls at v
  carry(v, pushing, dt, out) {
    const P = this.P, F = TUNE.shore.flow, c = Math.cos(P.yaw), s = Math.sin(P.yaw);
    let f = this.flow;
    if (pushing) {
      // (along the wash she keeps to her line; up or down the beach the water helps her or holds her, but she always gets on)
      f *= lerp(F.side, 1, c * c);
      const along = f * c, least = Math.min(v, F.pace) - v;
      if (along < least && Math.abs(c) > 0.05) f = least / c;
    }
    this.dx = damp(this.dx, 0, 4, dt); this.dz = damp(this.dz, 0, 4, dt);
    out.x = this.dx; out.z = this.dz + f;
    this.ground = v * c + out.z; return out;
  }

  // The same while she swims: never slower over the ground than a turtle that means to get somewhere
  drift(pushing) {
    const P = this.P, F = TUNE.shore.flow; let f = this.flow;
    if (!pushing) return f;
    const c = Math.cos(P.yaw), v = P.vel.x * Math.sin(P.yaw) + P.vel.z * c, along = f * c, least = Math.min(v, F.swim) - v;
    return along < least && Math.abs(c) > 0.05 ? least / c : f;
  }

  // rolled over by a big one, and carried back a little
  tumble(side) { this.tumT = 1; this.tumS = side; }

  // On a wave, a little way down its face: it takes her along at its own pace, and she steers along it. (After she has moved by herself: what
  // was too little or too much of that is made good here)
  ride1(dt, I) {
    const P = this.P, W = this.wave, R = TUNE.shore.ride, u = surfPhase(P.pos.x, P.pos.z, P.game.time), off = u > 0.5 ? u - 1 : u;
    W.v = damp(W.v ?? P.vel.z, clamp(WAVE.c - (off - R.face) * WAVE.L * 1.7, 2.5, 8), 6, dt);
    W.side = damp(W.side, (I.left ? 1 : 0) - (I.right ? 1 : 0), 5, dt);
    const vx = W.side * R.carve; P.pos.z += (W.v - P.vel.z) * dt; P.pos.x += (vx - P.vel.x) * dt; P.vel.z = W.v; P.vel.x = vx;
    const k = 1 - Math.exp(-4 * dt), to = W.side * 0.42; P.yaw += wrapAngle(to - P.yaw) * k; P.aimYaw += wrapAngle(to * 0.6 - P.aimYaw) * k; P.yawRate *= 1 - k;
    P.roll = damp(P.roll, -W.side * 0.38, 5, dt);
    W.idle = I.forward ? 0 : (W.idle || 0) + dt; if (W.idle > 0.8) W.z0 = P.pos.z, W.x0 = P.pos.x, this.wave = null; // (she lets it go)
  }

  // how high she rides on the sand, or on the water over it (sand: the ground under all of her)
  ride(sand) {
    if (!this.on) return sand;
    const W = TUNE.shore.wade, size = this.P.size;
    return smax(sand, lerp(Math.min(this.level.y, this.surf), this.surf, this.plane * 0.8) - size * lerp(W.lift, -W.skim, this.plane), W.soft * size / 0.34);
  }

  // where the sea bed stops her: in thin water she lies on it, in deep water she keeps off it
  floor(bed, pitch) {
    const size = this.P.size, full = 0.34 + 0.2 * Math.abs(Math.sin(pitch));
    return bed + size * (this.on ? lerp(0.062, full, smoothstep(0.5, 1.5, (this.surf - bed) / size)) : full);
  }

  // the sea lifts her: a little every frame, to just under the skin of the water (top: where the real one is now)
  lift(dt, top) {
    if (!(this.up > 0.001)) return;
    const P = this.P, F = TUNE.shore.float, want = Math.min(top, this.level.y - P.size * lerp(TUNE.shore.wade.lift, -TUNE.shore.wade.skim, this.plane));
    if (P.pos.y < want) {
      P.pos.y += Math.min((want - P.pos.y) * (1 - Math.exp(-F.rate * dt)), F.most * dt) * this.up;
      if (P.vel.y < 0) P.vel.y *= 1 - this.up * Math.min(1, F.rate * dt);
    }
  }

  // how deep it would be here with no waves
  get still() { return stillDepth(this.P.pos.x, this.P.pos.z); }
}
