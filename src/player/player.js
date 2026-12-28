// The player turtle: land scramble, full 3D swimming with momentum and glide,
// breaching, breath, health and continuous growth.
import * as THREE from 'three';
import { TurtleModel } from './turtleModel.js';
import { bedY, groundHeight, beachY, rutDepth } from '../world/terrain.js';
import { resolve as resolveColliders } from '../world/colliders.js';
import { surfaceHeight } from '../world/water.js';
import { clamp, lerp, damp, wrapAngle, TAU, rand, smoothstep } from '../core/util.js';
import { TUNE } from '../tuning.js';
import { Shore } from './shore.js';

const NO_INPUT = { forward: false, back: false, left: false, right: false, rise: false, dive: false, dash: false, sprint: false };

export class Player {
  constructor(game, species) {
    this.game = game;
    this.model = new TurtleModel(species);
    game.scene.add(this.model.group);
    this.species = species;
    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.prevPos = new THREE.Vector3();
    this.yaw = Math.PI; this.pitch = 0; this.roll = 0;
    this.yawRate = 0; this.pitchRate = 0;
    this.aimYaw = Math.PI; this.aimPitch = 0;
    this.mode = 'land';
    this.growth = 0;
    this.health = 100;
    this.breath = 1;
    this.dashCD = 0; this.dashT = 0;
    this.stamina = 1;
    this.stroke = 0; this.amp = 0.3; this.glide = 0.5;
    this.control = true;
    this.auto = { ...NO_INPUT };
    this.alive = true;
    this.invuln = 0;
    this.aloft = 0; this.rushT = 0; this.hopT = 0;
    this.fair = false; this.mod = 1; this.turnMod = 1; this.dashRest = 2.3; this.airHook = null; // [play] a game may make her quicker, nimbler, or fly her itself
    this.safe = false;
    this.hidden = false;
    this.ext = new THREE.Vector3();
    this.landDrift = new THREE.Vector3();
    this.eggs = false;
    this.slowT = 0;
    this.hurtT = 10;
    this.entangled = null;
    this.mouth = new THREE.Vector3();
    this.landSpeed = 0;
    this.atSurface = false;
    this.distance = 0;
    this.bounds = null; // {minX,maxX,minZ,maxZ}
    this.depthLimit = -1e9;
    this.chomp = 0;
    this.digging = false;
    this.headLook = 0;
    this.visible = true;
    this.headPos = new THREE.Vector3();
  }

  setSpecies(sp) {
    this.species = sp;
    this.model.setSpecies(sp);
    this.health = this.maxHealth;
  }

  get size() {
    const s = this.species.stats.size;
    const hatch = 0.34 * (0.85 + 0.15 * s);
    return lerp(hatch, 2.0 * s, Math.pow(this.growth, 0.85));
  }
  get maxSpeed() {
    // [play] (in a game for two both are the same turtle)
    if (this.fair) return 8 * (this.slowT > 0 ? 0.6 : 1) * (this.mod || 1);
    const airBoost = 1 + 0.15 * smoothstep(0.75, 1, this.breath);
    return lerp(2.8, 7.8, this.growth) * this.species.stats.speed * (this.eggs ? 0.9 : 1) * (this.slowT > 0 ? 0.6 : 1) * airBoost * (this.inCurrent ? 1.55 : 1) * (this.linkBoost || 1) * (this.ride || 1) * (this.mod || 1) * (this.trait ? this.trait.speed : 1);
  }
  // how high the hop has her at this moment (the lens behind the wheels asks too)
  hopHigh(size = this.size) { const n = this.hopLen || 0.55; return this.hopT > 0 ? Math.sin((1 - Math.min(1, this.hopT / n)) * Math.PI) * size * 1.5 * Math.min(1, n / 0.5) * lerp(1, 0.05, Math.min(1, this.growth * 1.6)) : 0; }
  get turnRate() { return this.fair ? TUNE.swim.game * (this.turnMod || 1) : lerp(3.0, 1.8, this.growth) * this.species.stats.agility * (this.eggs ? 0.9 : 1) * (this.turnMod || 1); }
  get breathCap() { return lerp(40, 115, this.growth) * this.species.stats.dive * 10; }
  get maxHealth() { return 100 * this.species.stats.health; }
  // (a hatchling's crawl is a scramble of a few body lengths a second: the beach is a long way for her)
  // (a grown turtle covers ground as fast as a hatchling scrambles: a true crawl made the last chapter minutes of sand)
  get landMax() { return lerp(2.05, 2.5, smoothstep(0.3, 1, this.growth)) * Math.sqrt(this.species.stats.speed) * (this.eggs ? 0.85 : 1) * (this.trait ? this.trait.speed : 1); }

  forward(out = new THREE.Vector3()) {
    const cp = Math.cos(this.pitch);
    return out.set(Math.sin(this.yaw) * cp, Math.sin(this.pitch), Math.cos(this.yaw) * cp);
  }
  aimDir(out = new THREE.Vector3()) {
    const cp = Math.cos(this.aimPitch);
    return out.set(Math.sin(this.aimYaw) * cp, Math.sin(this.aimPitch), Math.cos(this.aimYaw) * cp);
  }

  look(dx, dy) {
    if (dy) this.lookedT = 0;
    this.aimYaw -= dx;
    // (coming out of the water looking up or down further than one can on the sand, she is not wrenched back: the view only goes no further)
    const lim = this.mode === 'land' ? [-0.45, 0.75] : [-1.3, 1.3], a = this.aimPitch;
    this.aimPitch = clamp(a - dy, Math.min(a, lim[0]), Math.max(a, lim[1]));
  }

  placeAt(p, yaw, mode) {
    this.pos.copy(p); this.prevPos.copy(p);
    this.vel.set(0, 0, 0);
    this.yaw = this.aimYaw = yaw;
    this.pitch = this.aimPitch = 0;
    this.roll = 0; this.yawRate = 0; this.pitchRate = 0;
    this.landSpeed = 0;
    if (mode) this.mode = mode;
  }

  // (how: what did it, for the words when it is the end of her: main.js, handleDeath)
  hurt(amount, from, how) {
    if (this.invuln > 0 || !this.alive || amount <= 0) return false;
    this.health -= amount; this.lastHurt = how || 'hurt';
    this.invuln = 1.3;
    this.hurtT = 0;
    if (from) {
      const push = this.pos.clone().sub(from).normalize().multiplyScalar(6);
      this.vel.add(push);
    }
    if (this.health <= 0) { this.health = 0; this.alive = false; }
    this.game.onPlayerHurt(amount);
    return true;
  }

  update(dt, input) {
    const I = this.control ? {
      forward: input.forward, back: input.back, left: input.left, right: input.right,
      rise: input.rise, dive: input.dive, dash: input.dash, sprint: input.sprint, turnLeft: input.turnLeft, turnRight: input.turnRight,
    } : this.auto;
    this.prevPos.copy(this.pos);
    this.invuln = Math.max(0, this.invuln - dt); this.rushT = Math.max(0, this.rushT - dt);
    // (a soft tick when the next dash is ready: only after one of her own, and never when a game has put the clock back itself)
    if (this.dashed && this.dashCD > 0 && this.dashCD <= dt) { this.dashed = false; if (this.control && this.mode === 'swim') this.game.onDashReady && this.game.onDashReady(); }
    this.dashCD = Math.max(0, this.dashCD - dt);
    this.kickT = Math.max(0, (this.kickT || 0) - dt); this.bumpT = Math.max(0, (this.bumpT || 0) - dt); this.stretchT = Math.max(0, (this.stretchT || 0) - dt);
    this.dashT = Math.max(0, this.dashT - dt);
    this.slowT = Math.max(0, this.slowT - dt);
    this.lookedT = (this.lookedT ?? 9) + dt;
    this.hurtT += dt;
    this.chomp = Math.max(0, this.chomp - dt * 4);

    // (where the beach meets the sea one hand decides whether she crawls or swims: see shore.js)
    const S = this.shore ||= new Shore(this);
    S.before(dt, I);
    if (this.mode === 'land') this.updateLand(dt, I);
    else if (this.mode === 'air') this.updateAir(dt);
    else if (this.mode === 'swim') this.updateSwim(dt, I);
    // 'locked' mode: position driven externally

    // vitals
    if (this.mode === 'swim' || this.mode === 'air') {
      if (this.atSurface || this.mode === 'air') this.breath = Math.min(1, this.breath + dt * 0.55);
      else this.breath = Math.max(0, this.breath - (dt / this.breathCap) * (this.dashT > 0 ? 1.8 : 1));
      if (this.breath <= 0 && this.alive) {
        this.health -= 7 * dt; this.lastHurt = this.entangled ? 'ghostnet' : 'air';
        if (this.health <= 0) { this.health = 0; this.alive = false; this.game.onPlayerHurt(0); }
      }
    } else this.breath = 1;
    if (this.hurtT > 4 && this.breath > 0 && this.alive) this.health = Math.min(this.maxHealth, this.health + 4 * dt);

    this.distance += this.pos.distanceTo(this.prevPos);
    this.syncModel(dt);
  }

  // the height of the sand under all of her (and in `rise`, how much higher it is at her head than at her tail)
  rideY() {
    const { x, z } = this.pos, e = this.size * 0.5, w = this.size * 0.32, s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    const ha = beachY(x + s * e, z + c * e), hb = beachY(x - s * e, z - c * e);
    this.rise = ha - hb;
    return (beachY(x, z) + ha + hb + beachY(x + c * w, z - s * w) + beachY(x - c * w, z + s * w)) / 5;
  }

  updateLand(dt, I) {
    const S = this.shore, wade = S.on ? S.sea : 0;
    const f = (I.forward ? 1 : 0) - (I.back ? 1 : 0);
    // (the arrow keys turn the view on the spot, A and D step sideways)
    const turn = (I.turnLeft ? 1 : 0) - (I.turnRight ? 1 : 0);
    if (turn) this.aimYaw += turn * 1.7 * dt;
    const s = (I.right && !I.turnRight ? 1 : 0) - (I.left && !I.turnLeft ? 1 : 0);
    const cy = this.aimYaw;
    let mx = Math.sin(cy) * f - Math.cos(cy) * s;
    let mz = Math.cos(cy) * f + Math.sin(cy) * s;
    const len = Math.hypot(mx, mz);
    let target = 0; const belly = this.belly || 0;
    if (this.digging) { this.landSpeed = damp(this.landSpeed, 0, 10, dt); }
    else if (len > 0.01) {
      mx /= len; mz /= len;
      const way = Math.atan2(mx, mz), want = this.bend ? this.bend(way, dt) : way; // (round the stones: play/around.js)
      const diff = wrapAngle(want - this.yaw);
      const tr = lerp(5.0, 2.4, this.growth);
      this.yaw += clamp(diff, -tr * dt, tr * dt);
      let factor = 1;
      if (I.sprint && this.stamina > 0.05) { factor = 1.5; this.stamina = Math.max(0, this.stamina - dt / 2.8); }
      if (this.rushT > 0) factor *= 1.25; // (a close dodge puts a spring in her step)
      factor *= 1 + (TUNE.shore.finds.fast - 1) * belly;
      // (wading she gets along better the more the water carries of her, and no slope holds her back)
      const pace = lerp(this.landMax, Math.max(this.landMax, TUNE.shore.wade.pace), wade), slope = (this.climb || 0) * (1 - wade);
      target = pace * factor * Math.max(0.25, Math.cos(diff)) * (1 - 0.9 * Math.max(0, slope) + 0.3 * Math.max(0, -slope));
    }
    if (!(I.sprint && len > 0.01)) this.stamina = Math.min(1, this.stamina + dt / 2.5);
    // (sliding in on her belly she keeps her speed a while)
    this.landSpeed = damp(this.landSpeed, target, S.slideT > 0 && this.landSpeed > target ? 1.6 : 7, dt);
    // a grown turtle does not glide: she heaves herself forward on each stroke and all but stops between them
    // (a hatchling's quick scramble stays even). The pace over a whole stride is unchanged
    const grownK = smoothstep(0.35, 1, this.growth);
    const beat = this.species.gaitSync ? 1 : 2;
    const heave = 1 + grownK * 0.3 * Math.sin(this.stroke * TAU * beat - 0.6);
    const sp = this.landSpeed * heave;
    // (sliding on her belly she goes on the way she was going, and comes round only by and by)
    this.goYaw = belly > 0 && this.goYaw !== undefined ? this.goYaw + wrapAngle(this.yaw - this.goYaw) * (1 - Math.exp(-lerp(16, 2.4, belly) * dt)) : this.yaw;
    this.pos.x += Math.sin(this.goYaw) * sp * dt + this.landDrift.x * dt;
    this.pos.z += Math.cos(this.goYaw) * sp * dt + this.landDrift.z * dt;
    this.landDrift.set(0, 0, 0);
    if (S.on) { S.carry(sp, len > 0.01 && this.landSpeed > 0.2, dt, _t); this.pos.x += _t.x * dt; this.pos.z += _t.z * dt; }
    // obstacles
    const r = this.size * 0.45, wx = this.pos.x, wz = this.pos.z;
    for (const o of this.game.obstacles) {
      const dx = this.pos.x - o.x, dz = this.pos.z - o.z;
      const d = Math.hypot(dx, dz), m = o.r + r;
      if (d < m && d > 1e-4) { this.pos.x = o.x + (dx / d) * m; this.pos.z = o.z + (dz / d) * m; }
    }
    this.along(wx, wz, len > 0.01 ? sp : 0, r, dt);
    if (this.bounds) {
      this.pos.x = clamp(this.pos.x, this.bounds.minX, this.bounds.maxX);
      this.pos.z = clamp(this.pos.z, this.bounds.minZ, this.bounds.maxZ);
    }
    // she rides the real sand surface: hummocks, footprints and ruts tip and slow her
    // (her plastron rides on the sand: no daylight under the shell. She rests on all the sand under her, not on one grain of
    // it: taken from a single point, the edge of a footprint lifted her by a sixth of her height in one frame)
    const sand = this.rideY() + this.size * 0.062, g = S.ride(sand) + this.aloft, e = this.size * 0.5, ex = Math.sin(this.yaw) * e, ez = Math.cos(this.yaw) * e; // (aloft: something has her by the shell and is trying to lift)
    const most = S.on && !this.aloft ? 2.7 : 4;
    this.groundV = damp(this.groundV || 0, clamp((g - this.pos.y) * 14, -most, most), 22, dt);
    this.pos.y += this.groundV * dt;
    const slopeA = Math.atan2(this.rise, 2 * e), slopeB = Math.atan2(this.rise + rutDepth(this.pos.x + ex, this.pos.z + ez) - rutDepth(this.pos.x - ex, this.pos.z - ez), 2 * e);
    this.pitch = damp(this.pitch, clamp(slopeA, -0.6, 0.6) * (1 - wade), 10, dt);
    this.climb = clamp(slopeB, -0.5, 0.7); // uphill is slow going, downhill a little quicker
    this.vel.set(Math.sin(this.yaw) * sp, 0, Math.cos(this.yaw) * sp);
    // (strides a second: a hatchling takes three or four, a grown turtle one every two seconds or so)
    const freq = (this.digging ? 1.4 : this.landSpeed / (this.size * lerp(1.0, 1.15, grownK))) * (1 - 0.7 * belly);
    this.stroke += dt * lerp(freq + 0.2 * (1 - 0.7 * grownK), len > 0.01 ? 1.35 : 0.3, wade);
    this.amp = damp(this.amp, this.digging ? 1 : clamp(this.landSpeed / (this.landMax * 0.45), 0, 1) * (1 - 0.6 * belly), 8, dt);
    this.roll = Math.sin(this.stroke * TAU * (this.species.gaitSync ? 1 : 2)) * 0.1 * this.amp * (1 - wade) + S.bank + clamp(wrapAngle(this.yaw - this.goYaw) * -0.6, -0.4, 0.4);
    this.glide = damp(this.glide, 0, 4, dt); // (for the part of her that paddles)
    this.yawRate = 0;
    this.atSurface = true;
  }

  // Head on against a long piece of driftwood she stood still for as long as W was held. After a moment she works her way along it, to the nearer
  // end, and turns back once if that way is shut
  along(wx, wz, sp, r, dt) {
    const p = this.pos, O = this.game.obstacles, fx = Math.sin(this.goYaw), fz = Math.cos(this.goYaw), pressed = sp > 0.2 && (p.x - wx) * fx + (p.z - wz) * fz < -0.6 * sp * dt;
    const ahead = () => O.some((o) => { const dx = o.x - p.x, dz = o.z - p.z, a = dx * fx + dz * fz; return a > 0 && a < o.r + r + 0.3 && Math.abs(dx * fz - dz * fx) < o.r + r * 0.9; });
    const held = pressed || (sp > 0.2 && !!this.snagSide && ahead());
    this.snag = held ? Math.min(0.7, (this.snag || 0) + dt) : Math.max(0, (this.snag || 0) - dt * 2);
    if (!this.snag) this.snagSide = 0;
    if (this.snag < 0.45) return;
    const at = () => p.x * fz - p.z * fx;
    if (!this.snagSide) {
      const open = (s) => { for (let k = 0.2; k < 6; k += 0.2) { const x = p.x + fz * s * k + fx * r * 1.6, z = p.z - fx * s * k + fz * r * 1.6; if (!O.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + r)) return k; } return 9; };
      this.snagSide = open(1) <= open(-1) ? 1 : -1; this.snagT = 0; this.snagAt = at();
    }
    this.snagT += dt; if (this.snagT > 0.8) { if (Math.abs(at() - this.snagAt) < sp * 0.15) this.snagSide = -this.snagSide; this.snagT = 0; this.snagAt = at(); }
    const go = sp * 0.8 * this.snagSide * dt, back = sp * 0.6 * dt; p.x += fz * go - fx * back; p.z -= fx * go + fz * back;
  }

  updateSwim(dt, I) {
    const size = this.size;
    const vmax = this.maxSpeed;
    // entangled in a net
    if (this.entangled) {
      this.vel.multiplyScalar(Math.exp(-8 * dt));
      this.pos.addScaledVector(this.vel, dt);
      this.stroke += dt * 3;
      this.amp = 0.36; this.glide = 0; // (bound: short, quick beats, not whole strokes through the twine)
      this.roll = Math.sin(this.stroke * 5) * 0.3;
      return;
    }
    // keep aim leashed to the body so the camera never spins away
    const leash = (this.leash = Math.max(1.15, (this.leash || 1.15) - 1.4 * dt)), S = this.shore;
    this.aimYaw = this.yaw + clamp(wrapAngle(this.aimYaw - this.yaw), -leash, leash);
    // (slow, she comes about quickly, and with S held quicker still)
    const W = TUNE.swim, share = clamp(this.vel.length() / vmax, 0, 1), old = smoothstep(0, 0.6, this.growth);
    const about = I.back && this.dashT <= 0 && (I.left || I.right || Math.abs(wrapAngle(this.aimYaw - this.yaw)) > 0.25);
    const tr = this.turnRate * (1 + lerp(W.slowYoung, W.slow, old) * (1 - share)) * (about ? W.brake : 1);
    const answer = lerp(W.answerYoung, W.answer, old);
    const side = (I.left ? 1 : 0) - (I.right ? 1 : 0);
    if (side) {
      // (a key turns her as fast as she can turn, and no further ahead than that takes. A heavy or egg-laden turtle turns slower than the
      // key asked: the longer it was held the further the aim ran ahead, and she went on turning for a second after it was let go)
      const lead = wrapAngle(this.aimYaw - this.yaw) * side, most = Math.max(lead, tr / 4.5 + 0.06);
      this.aimYaw = this.yaw + side * Math.min(lead + lerp(Math.min(W.keysYoung, tr), tr * W.keys, old) * dt, most);
      this.keyTurn = side;
    } else if (this.keyTurn) {
      // let go: she comes out of the turn there and then
      if (wrapAngle(this.aimYaw - this.yaw) * this.keyTurn > 0) this.aimYaw = this.yaw + this.yawRate / (answer + 1);
      this.keyTurn = 0;
    }
    const vIn = (I.rise ? 1 : 0) - (I.dive ? 1 : 0);
    const pitchTarget = clamp(this.aimPitch + vIn * 0.6, -1.35, 1.35);
    const wantYawRate = clamp(wrapAngle(this.aimYaw - this.yaw) * 4.5, -tr, tr);
    this.yawRate = damp(this.yawRate, wantYawRate, answer, dt);
    this.yaw += this.yawRate * dt;
    const wantPitchRate = clamp((pitchTarget - this.pitch) * 4.0, -tr * 0.85, tr * 0.85);
    this.pitchRate = damp(this.pitchRate, wantPitchRate, 6, dt);
    this.pitch = clamp(this.pitch + this.pitchRate * dt, -1.4, 1.4);
    const speed = this.vel.length();
    const sf = clamp(speed / vmax, 0, 1);
    this.roll = damp(this.roll, clamp(-this.yawRate * (0.22 + 0.32 * sf), -0.95, 0.95), 4, dt);

    const fwd = this.forward(_f);
    const thrusting = I.forward;
    this.pushing = thrusting || this.dashT > 0;
    // stroke cadence syncs to speed; bigger turtles stroke slower
    const cad = thrusting ? lerp(0.75, 1.45, clamp(speed / vmax, 0, 1)) / Math.sqrt(0.6 + size * 0.5) + (this.dashT > 0 ? 0.8 : 0) : 0.28;
    this.stroke += dt * cad;
    // from rest: the first stroke is a strong one, and starts at its strong beat. (Only for the hand on the key, never by itself)
    if (thrusting && !this.wasThrust && this.control && !this.noKick && this.kickT <= 0 && share < W.kick.below && this.dashT <= 0) {
      this.kickT = W.kick.rest; this.kickIn = 0.1; this.kickBy = ((0.42 - (this.stroke % 1)) + 1) % 1;
      this.vel.addScaledVector(fwd, vmax * W.kick.push);
      this.game.onStroke && this.game.onStroke(0.75);
    }
    this.wasThrust = thrusting;
    if (this.kickIn > 0) { const k = Math.min(dt, this.kickIn); this.stroke += this.kickBy * (k / 0.1); this.kickIn -= k; this.lastStroke = Math.floor(this.stroke + 0.5); this.amp = Math.max(this.amp, 0.85); }
    this.amp = damp(this.amp, thrusting ? 1 : I.back ? 0.55 : 0.28, 3, dt);
    this.glide = damp(this.glide, thrusting || this.dashT > 0 ? 0 : clamp(speed / (vmax * 0.35), 0, 0.85), 2.5, dt);
    // each downstroke: a soft whoosh and a puff of bubbles off the flippers
    const strokeN = Math.floor(this.stroke + 0.5);
    if (thrusting && strokeN !== this.lastStroke) this.game.onStroke && this.game.onStroke();
    this.lastStroke = strokeN;
    if (thrusting) {
      const ph = this.stroke * TAU;
      const power = 0.32 + 0.68 * Math.pow(Math.max(0, -Math.cos(ph)), 1.5) * 1.35;
      const acc = this.fair ? 1 : this.species.stats.accel ?? 1;
      // (harder while she is slow, and nothing on top by the time she nears the speed her strokes hold: she is there sooner, not faster)
      const holds = (Math.sqrt(0.0576 + 0.87 * acc) - 0.24) / 0.72, more = W.pull * clamp(1 - share / (holds * 0.92), 0, 1);
      this.vel.addScaledVector(fwd, vmax * 1.05 * power * acc * (1 + more) * dt);
    }
    // S: she brakes, and once she hangs still she sculls backward, slowly: whoever has swum past a thing need not go round for it
    const back = I.back && !thrusting && this.dashT <= 0, on = back ? this.vel.dot(fwd) : 1;
    if (I.back && on > 0) this.vel.multiplyScalar(Math.exp(-(back ? 2.6 : 1.8) * dt));
    if (back && on < 0.5 && on > -0.3 * vmax) this.vel.addScaledVector(fwd, -vmax * 0.7 * dt);
    if (vIn) this.vel.y += vIn * vmax * 0.55 * dt;
    if (I.dash && this.dashCD <= 0) {
      this.vel.addScaledVector(fwd, vmax * 1.15);
      this.dashT = 0.6; this.dashCD = this.dashRest; this.dashed = true; this.stretchT = 0.4;
      this.game.onDash();
    }
    if (this.dashT > 0) this.vel.addScaledVector(fwd, vmax * 1.2 * dt);
    // carve: velocity bends toward the heading like a wing
    const sp = this.vel.length();
    if (sp > 1e-3) {
      _t.copy(fwd).multiplyScalar(on < 0 ? -sp : sp);
      this.vel.lerp(_t, 1 - Math.exp(-lerp(W.carveYoung, W.carve, old) * dt));
    }
    // drag: gentle, for a long glide after every stroke
    const cap = vmax * (this.dashT > 0 ? 2.1 : 1);
    // (hands off the keys: the glide she has earned, and then she settles. She used to sail on for ten lengths by herself, and to
    // somebody steering with the arrow keys that looks like a turtle with a will of her own)
    this.coastT = thrusting || back || this.dashT > 0 || vIn ? 0 : (this.coastT || 0) + dt;
    const k = 0.24 + (0.36 / vmax) * sp + (sp > cap ? (sp - cap) * 0.6 : 0) + TUNE.settle * smoothstep(0.6, 1.8, this.coastT);
    this.vel.multiplyScalar(Math.max(0, 1 - k * dt));
    // external forces (surf, currents, rips)
    this.vel.addScaledVector(this.ext, dt);
    this.ext.set(0, 0, 0);
    this.pos.addScaledVector(this.vel, dt);
    if (S.wave) S.ride1(dt, I); else if (S.on) this.pos.z += S.drift(thrusting) * dt; // (the waves carry her: her own speed is not touched by it)

    // surface
    const t = this.game.time;
    const sy = surfaceHeight(this.pos.x, this.pos.z, t);
    // (at the surface a turtle floats with the dome of her shell just out of the water: held any lower she was
    // invisible from above, a dark animal under a mirror)
    const top = sy - size * (S.on ? lerp(0.13, -TUNE.shore.wade.skim, S.plane) : 0.13);
    if (S.on) S.lift(dt, top);
    if (this.pos.y > top) {
      if (this.vel.y > vmax * 0.36 && this.pitch > 0.24 && this.canBreach !== false) {
        this.airT = 0;
        this.mode = 'air';
        this.game.onBreach(this.pos, this.vel.length());
      } else {
        this.pos.y = top;
        if (this.vel.y > 0) this.vel.y *= 0.3;
      }
    }
    this.atSurface = this.pos.y > sy - size * 0.95;
    // floor
    const g = S.on && this.pos.z > -8 ? beachY(this.pos.x, this.pos.z) : bedY(this.pos.x, this.pos.z);
    const fl = S.floor(g, this.pitch); // (nose down she is longer than she is high: it went into the sand)
    if (this.pos.y < fl) {
      this.pos.y = fl;
      if (this.vel.y < 0) this.vel.y *= -0.1;
      if (!S.on || sy - g > size * 2) this.vel.multiplyScalar(1 - 1.5 * dt);
    }
    // slide around rocks and coral boulders
    const hit = resolveColliders(this.pos, size * 0.35);
    if (hit) {
      const vn = this.vel.x * hit.x + this.vel.y * hit.y + this.vel.z * hit.z;
      if (vn < 0) this.bump(-vn, hit.x, hit.y, hit.z, vmax);
      if (vn < 0) { this.vel.x -= hit.x * vn; this.vel.y -= hit.y * vn; this.vel.z -= hit.z * vn; }
    }
    if (this.game.wreck) { // [wreck] the ship's plates are solid
      _t.copy(this.vel); this.game.wreck.collide(this.pos, Math.min(1.25, size * 0.45), this.vel, this.prevPos); _t.sub(this.vel);
      const hard = _t.length(); if (hard > 0.5) this.bump(hard, -_t.x / hard, -_t.y / hard, -_t.z / hard, vmax);
    }
    if (this.game.wreck && this.game.wreck.breathe(this, size)) this.atSurface = true; // [wreck] an air pocket inside her is a surface too
    this.freeUp(dt, thrusting, size);
    // depth limit (size-gated pressure)
    if (this.pos.y < this.depthLimit) {
      this.vel.y += (this.depthLimit - this.pos.y) * 4 * dt;
    }
    if (this.bounds) {
      const b = this.bounds;
      if (this.pos.x < b.minX) this.vel.x += (b.minX - this.pos.x) * 3 * dt;
      if (this.pos.x > b.maxX) this.vel.x -= (this.pos.x - b.maxX) * 3 * dt;
      if (this.pos.z < b.minZ) this.vel.z += (b.minZ - this.pos.z) * 3 * dt;
      if (this.pos.z > b.maxZ) this.vel.z -= (this.pos.z - b.maxZ) * 3 * dt;
    }
  }

  // Rock, or the ship's side: a soft thud if she came at it with some speed. (nx, ny, nz: which way it pushes her)
  bump(v, nx, ny, nz, vmax) {
    if (this.bumpT > 0 || v < Math.min(TUNE.swim.bump, vmax * 0.45)) return;
    this.bumpT = TUNE.swim.bumpRest;
    _b.copy(this.pos); _b.x -= nx * this.size * 0.4; _b.y -= ny * this.size * 0.4; _b.z -= nz * this.size * 0.4;
    this.game.onBump && this.game.onBump(_b, clamp(v / vmax, 0.3, 1.2));
  }

  // Wedged: she swims and swims and gets nowhere (a notch in the rock, a corner of the ship). She is eased up and back a little first; if
  // that does not do it, she is let through to where she last swam freely. Nobody may ever be stuck
  freeUp(dt, pushing, size) {
    const W = (this.wedge ||= { t: 0, n: 0, at: this.pos.clone(), was: [], mark: 0 });
    if (!pushing || !this.control) { W.t = 0; W.n = 0; W.at.copy(this.pos); return; }
    // (where she has been, once a second, while the way was clear)
    if ((W.mark -= dt) <= 0) { W.mark = 1; if (!W.n && this.vel.length() > this.maxSpeed * 0.45) { W.was.push(this.pos.clone()); if (W.was.length > 6) W.was.shift(); } }
    if ((W.t += dt) < 1.5) return;
    const far = this.pos.distanceTo(W.at);
    W.t = 0; W.at.copy(this.pos);
    if (far > size * 0.45) { W.n = 0; return; }
    const b = this.bounds, edge = b && (this.pos.x < b.minX + 2 || this.pos.x > b.maxX - 2 || this.pos.z < b.minZ + 2 || this.pos.z > b.maxZ - 2);
    if (edge) return; // (that is only the end of these waters)
    W.n++;
    this.forward(_f);
    this.vel.addScaledVector(_f, -this.maxSpeed * 0.35); this.vel.y += this.maxSpeed * 0.45;
    if (W.n >= 3 && W.was.length && !this.fair) {
      this.pos.copy(W.was.pop()); this.vel.set(0, 0, 0); this.aimYaw = this.yaw += Math.PI * 0.75; W.n = 0; W.at.copy(this.pos);
      this.game.onFreed && this.game.onFreed();
    }
  }

  updateAir(dt) {
    this.vel.y -= 15 * dt;
    this.vel.multiplyScalar(1 - 0.08 * dt);
    this.pos.addScaledVector(this.vel, dt);
    const hs = Math.hypot(this.vel.x, this.vel.z);
    this.airT = (this.airT || 0) + dt;
    if (this.airHook) this.airHook(dt, this); // [play] (the breach contest: she turns as she is told)
    else {
      this.pitch = damp(this.pitch, Math.atan2(this.vel.y, hs), 5, dt);
      this.roll = damp(this.roll, Math.sin(this.airT * 4.5) * 0.45, 5, dt);
    }
    this.stroke += dt * 0.6;
    this.amp = damp(this.amp, 0.7, 4, dt);
    this.glide = damp(this.glide, 0.2, 4, dt);
    const sy = surfaceHeight(this.pos.x, this.pos.z, this.game.time);
    if (this.pos.y < sy && this.vel.y < 0) {
      this.mode = 'swim';
      this.roll = wrapAngle(this.roll);
      this.vel.multiplyScalar(0.7);
      this.game.onSplashDown(this.pos, this.vel.length());
    }
    this.atSurface = true;
  }

  syncModel(dt) {
    const m = this.model;
    const size = this.size;
    // (a wall has pushed the lens right up to her, or into her: she turns clear as glass before it is there and comes back the same way,
    // and once it is inside her nothing of her is drawn. Gone and back from one frame to the next she blinked. The other turtle too)
    const rig = this.game.rig, lens = this.mode === 'swim' && rig && rig.view !== 'first' && !(rig.override && rig.blend > 0.5);
    const want = lens ? smoothstep(TUNE.lens.gone, TUNE.lens.glass, this.game.camera.position.distanceTo(this.pos) / size) : this.clear ?? 1; // (clear: a chapter says how much of her is there, hatching.js)
    this.seen = clamp(want, (this.seen ?? 1) - dt * 9, (this.seen ?? 1) + dt * 3.5);
    m.setSeen(this.seen);
    m.group.visible = this.visible && !this.seeThrough && this.seen > 0.015;
    m.group.position.copy(this.pos);
    const S = this.shore;
    m.group.rotation.set(-this.pitch - (S ? S.tilt : 0), this.yaw, this.roll + (S ? S.heel + S.tum : 0), 'YXZ');
    m.group.scale.setScalar(size * (this.displayScale || 1));
    if (this.stretchT > 0) { const k = Math.sin(Math.min(1, (0.4 - this.stretchT) / 0.4) * Math.PI) * TUNE.swim.stretch; m.group.scale.x *= 1 - k * 0.5; m.group.scale.y *= 1 - k * 0.5; m.group.scale.z *= 1 + k; }
    m.setMaturity(this.growth);
    const isLand = this.mode === 'land' || (this.mode === 'locked' && this.lockAnim !== 'swim');
    // popping free of something: one happy hop
    // (a short hop is a small one, and every hop begins on the ground. A mother of two meters heaves herself up a hand's breadth: she was in the air as high as a house)
    if (this.hopT > 0) { if (this.hopT > (this.hopWas || 0)) this.hopLen = this.hopT; m.group.position.y += this.hopHigh(size); this.hopT = Math.max(0, this.hopT - dt); }
    this.hopWas = this.hopT;
    // (sea: how much of her crawls and how much paddles. In between she does something of both: nothing about her changes from one frame to the next)
    const sea = this.sea = S && S.on && this.mode !== 'locked' ? S.sea : isLand ? 0 : 1, dry = 1 - sea;
    const bob = Math.abs(Math.sin(this.stroke * TAU)) * 0.035 * this.amp * dry + Math.sin(this.stroke * TAU) * 0.02 * this.amp * sea;
    m.body.position.y = bob;
    m.body.rotation.x = -Math.cos(this.stroke * TAU) * 0.04 * this.amp * sea;
    // a spin for joy (an emote): one full barrel roll
    if (this.spinT > 0) { this.spinT = Math.max(0, this.spinT - dt); const k = 1 - this.spinT / 0.9; m.body.rotation.z += (k * k * (3 - 2 * k)) * TAU; }
    // on the sand she waddles: the body swings toward whichever front flipper is reaching
    const sync = this.species.gaitSync;
    m.body.rotation.y = sync ? 0 : Math.sin(this.stroke * TAU) * 0.13 * this.amp * dry;
    m.body.rotation.z = sync ? 0 : Math.cos(this.stroke * TAU) * 0.05 * this.amp * dry;
    const headYaw = clamp(wrapAngle(this.aimYaw - this.yaw), -0.6, 0.6) * 0.6;
    // (on the sand she carries her head high, looking for the brightest horizon)
    const headPitch = clamp(this.aimPitch - this.pitch, -0.5, 0.5) * 0.5 + this.chomp * 0.25 + (0.2 + 0.07 * Math.sin(this.stroke * TAU * 2) * this.amp) * dry;
    m.headPivot.position.z = m.rig.neck.p[2] + this.chomp * 0.09;
    // through her own eyes there is no head in the way (the lens sits where her eyes are)
    // (first person, or the lens pressed right up against her in a tight room: her own body is not drawn)
    const fp = !!(rig && (rig.view === 'first' || (rig.tight && this.mode !== 'swim')) && this === this.game.player);
    m.headPivot.visible = !fp;
    // (nor her own shell, which the lens would sit inside when she looks up: only her front flippers reach into view)
    m.shell.visible = !fp; m.tail.visible = !fp; m.rfR.visible = !fp; m.rfL.visible = !fp;
    if (fp) m.flesh.visible = false; else m.flesh.visible = this.species.id !== 'leatherback';
    // wet and glossy in the water; out on the sand she dries and picks up grains
    const inWater = this.mode === 'swim' || this.pos.y < surfaceHeight(this.pos.x, this.pos.z, this.game.time) + size * 0.1;
    // (out of the water she dries in a quarter of a minute of crawling, and dry sand takes to her at once)
    this.wet = inWater ? 1 : Math.max(0, (this.wet ?? 0.15) - dt / 16);
    m.setWet(this.wet);
    m.animate(dt, {
      mode: this.digging ? 'dig' : isLand ? 'land' : 'swim', sea,
      phase: this.stroke % 1, amp: this.amp, glide: this.glide,
      turn: clamp(this.yawRate * 0.5, -1, 1), headYaw, headPitch,
    });
    // where her head is, for the first-person view
    m.group.updateMatrixWorld(true);
    m.headGroup.getWorldPosition(this.headPos);
    // mouth position for eating
    this.forward(_f);
    this.mouth.copy(this.pos).addScaledVector(_f, size * 0.62);
  }
}

const _f = new THREE.Vector3();
const _t = new THREE.Vector3(), _b = new THREE.Vector3();
export { rand, smoothstep };
