// Third-person camera: spring follow with slight lag, FOV widening on dash,
// terrain and surface avoidance, footstep shake and cinematic overrides.
import * as THREE from 'three';
import { bedY, groundHeight, beachY } from '../world/terrain.js';
import { resolve as resolveColliders, clearLine } from '../world/colliders.js';
import { surfaceHeight, drawnSurface } from '../world/water.js';
import { clamp, lerp, damp, dampV3, smoothstep, noise2 } from '../core/util.js';
import { TUNE } from '../tuning.js';
import { ShoreLens } from './shoreLens.js';

const _d = new THREE.Vector3(), _t = new THREE.Vector3(), _p = new THREE.Vector3(), _l = new THREE.Vector3(), _p2 = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _w = new THREE.Vector3(), _wl = new THREE.Vector3();

// where the lens may ride inside the ship: so much higher than straight behind her, so much to one side (radians)
const SPOTS = [[0, 0], [0.38, 0], [0.75, 0], [1.05, 0], [-0.32, 0], [0.25, 0.55], [0.25, -0.55], [0.6, 0.5], [0.6, -0.5]];

export class CameraRig {
  constructor(camera) {
    this.cam = camera;
    this.pos = new THREE.Vector3(0, 5, 70);
    this.look = new THREE.Vector3(0, 0, 50);
    this.fov = 60;
    this.shakeAmt = 0;
    this.shakeT = 0;
    this.override = null; // { pos, look, fov, lambda }
    this.blend = 0; this.free0 = new THREE.Vector3(); this.freeLook = new THREE.Vector3();
    this.roll = 0;
    this.distScale = 1;
    this.view = 'third'; // 'third' | 'first'
    this.noClip = false; // underground (the nest chamber): no terrain or waterline constraints
    this.tight = false;
    this.top = null; // (x, z) => how high the drawn rock stands at the great drop (world/deepPlace.js)
    this.whale = null; // creatures/whale.js: a body the lens stays out of, and never behind
    this.beast = null; // { pos, yaw, pitch, speed, len, at }: a shark near the lens, and whether it is going for her (0..1)
    this.shove = new THREE.Vector3(); this.beastK = 0;
    this.ship = null; // (point) => is it inside the wreck: there the lens rides nearer, sees wider and looks for the roomiest place behind her
    this.ring = new Float32Array(8).fill(1); this.ringI = 0; this.among = false; this.openT = 0; this.shipK = 0; this.lift = this.side = 0; this.spot = 0; this.spotT = 0; this.score = new Float32Array(SPOTS.length);
    this.solid = null; // (from, to, out) => the farthest point from `from` toward `to` that is clear of solids
    this.wide = 0; // [play] degrees a game adds to how wide the lens is (speed)
    this.wary = 0; this.waryK = 0; // something on the beach is after her: the lens draws back and up, to show the sand around her
    this.inside = null; // (point) => the nearest point to it inside the space the lens may be in (the nest chamber)
    this.shore = new ShoreLens(); // where the beach meets the sea
    this.nudge = new THREE.Vector3(); this.nudgeV = new THREE.Vector3(); this.aside = new THREE.Vector3(); // how far it stands aside for something on the sand
    this.props = null; // [{x, z, r, h}]: things standing on the sand that the lens should clear
  }

  shake(a) { this.shakeAmt = Math.max(this.shakeAmt, a); }
  dash(size) { if (this.override) return; this.punch = TUNE.swim.lens * (this.view === 'first' ? 0.5 : 1); this.shake(TUNE.swim.shake * size); }

  snap(player) {
    this.sideT = 9; this.shore.y = null; this.shore.on = false; this.shore.step(0, player, this.time || 0, this, true); if (!this.shore.on) this.chooseSide(0, player, this.time || 0);
    this.cross = this.lensUnder ? 1 : 0;
    this.clip = undefined; this.sunk = undefined; this.holdT = 0; this.crowd = 0; this.among = false; this.ring.fill(1); this.score.fill(0); this.shipK = this.ship && player.mode === 'swim' && this.ship(player.pos) ? 1 : 0; this.lift = this.side = 0; this.spot = 0; this.easeT = 0; this.sp = player.vel.length(); this.shove.set(0, 0, 0); this.beastK = 0;
    this.compute(player, 1 / 60);
    this.pos.copy(this.desired);
    this.look.copy(this.desiredLook);
    this.wayRound(0, player);
  }

  compute(player, dt) {
    const size = player.size;
    const des = (this.desired ||= new THREE.Vector3());
    const dl = (this.desiredLook ||= new THREE.Vector3());
    // two pictures of her, one on the sand and one in the water, and where the one becomes the other a share of each
    const Z = this.shore, sea = Z.share;
    if (sea > 0) this.seaFrame(player, dt, des, dl);
    if (sea < 1) {
      if (sea > 0) { _w.copy(des); _wl.copy(dl); const l = this.lambda, f = this.baseFov; this.landFrame(player, dt, des, dl); des.lerp(_w, sea); dl.lerp(_wl, sea); this.lambda = lerp(this.lambda, l, sea); this.baseFov = lerp(this.baseFov, f, sea); }
      else this.landFrame(player, dt, des, dl);
      // (low over the wash: a wave that is on its way lifts it in time)
      if (Z.on && player.pos.z < 14) Z.clear(des, dl, dt, this.time || 0);
    }
    this.pullIn(player, dt, des, sea < 0.5);
  }

  landFrame(player, dt, des, dl) {
    const size = player.size;
    const g = player.growth;
    {
      // on the sand the lens rides at hatchling height: low behind her shoulder, looking
      // along the beach, so pebbles are boulders and the dunes are a mountain range
      const yaw = player.aimYaw;
      const sy = Math.sin(yaw), cy = Math.cos(yaw);
      if (this.view === 'first') {
        // through her own eyes: just behind the crown of her head, beak at the bottom of the frame
        const s = size * (player.displayScale || 1);
        const a = player.aimDir(_d), h = player.headPos;
        des.set(h.x - a.x * s * 0.1, h.y + s * 0.19 - a.y * s * 0.1, h.z - a.z * s * 0.1);
        dl.set(des.x + a.x * 3, des.y + a.y * 3, des.z + a.z * 3);
        this.lambda = 16;
        this.baseFov = 74;
      } else {
        if (this.inside) {
          // in the nest: the lens swings round her along the line she looks, as near as the walls of the shaft ask
          const a = player.aimDir(_d), dist = size * 1.75;
          _t.copy(player.pos); _t.y += size * 0.1;
          des.copy(_t).addScaledVector(a, -dist); des.y += size * 0.35;
          this.inside(des);
          dl.copy(_t).addScaledVector(a, size * 1.6);
          this.lambda = 9; this.baseFov = 66;
        } else {
        this.waryK = damp(this.waryK, this.wary, this.wary ? 3.2 : 1.3, dt);
        const dist = size * lerp(2.1, 2.8, g) * this.distScale * (1 + 0.75 * this.waryK);
        // (high enough to read her back as a turtle's: the scutes, both flippers, the head beyond)
        const el = clamp(0.3 - player.aimPitch * 0.85, 0.03, 1.0) + 0.26 * Math.min(1.25, this.waryK);
        _t.copy(player.pos); _t.y += size * 0.22;
        des.set(_t.x - sy * Math.cos(el) * dist, _t.y + Math.sin(el) * dist, _t.z - cy * Math.cos(el) * dist);
        // look past her toward where she is heading; the horizon sits in the upper third
        dl.set(_t.x + sy * size * 2.4, _t.y + size * 0.15 + Math.max(0, player.aimPitch) * dist * 1.6, _t.z + cy * size * 2.4);
        this.lambda = 11;
        this.baseFov = 52;
        }
      }
    }
  }

  seaFrame(player, dt, des, dl) {
    const size = player.size, Z = this.shore;
    {
      // (her speed as the lens feels it: it does not twitch with every stroke, nor with a kick from rest)
      const sp = (this.sp = damp(this.sp ?? player.vel.length(), player.vel.length(), 1.8, dt));
      const dir = player.mode === 'air' ? _d.copy(player.vel).normalize().lerp(player.aimDir(_p), 0.5).normalize() : player.aimDir(_d);
      // (a hatchling in the water is as large in the frame as a grown turtle is: the fixed part of the distance
      // shrinks with her, or she is a speck in the surf)
      const grown = clamp((size - 0.34) / 0.9, 0, 1);
      let dist = (size * lerp(2.7, 3.3, grown) + lerp(0.3, 0.9, grown) + sp * 0.1 * lerp(0.35, 1, grown)) * this.distScale;
      // (a shark going for her: from further off, or its flank is all there is to see)
      const B = this.beast, near = B && B.at ? smoothstep(B.len * 2.4, B.len * 1.2, B.pos.distanceTo(player.pos)) * B.at : 0;
      this.beastK = damp(this.beastK, near, near > this.beastK ? 4 : 0.9, dt); if (B) this.beastLen = B.len;
      if (this.beastK > 0.002) dist = lerp(dist, Math.max(dist, this.beastLen * TUNE.lens.back), this.beastK);
      _t.copy(player.pos);
      // inside the wreck: nearer, so that walls seldom come between them, and wider, so that the room is still there to see
      const aboard = !!this.ship && player.mode === 'swim' && this.ship(player.pos), L_ = TUNE.lens;
      this.shipK = damp(this.shipK, aboard ? 1 : 0, 1.8, dt); if (this.shipK < 0.002) this.shipK = 0;
      if (this.shipK) dist = lerp(dist, size * L_.ship + 0.3, this.shipK);
      des.copy(_t).addScaledVector(dir, -dist);
      des.y += lerp(size * 0.75 + 0.2, size * 0.45 + 0.1, this.shipK);
      if (this.shipK) this.roomiest(_t, des, size, dt, aboard);
      dl.copy(_t).addScaledVector(dir, size * 2.6);
      // floating at the surface: lift the lens above the waterline to show sky and sea
      const sY = surfaceHeight(_t.x, _t.z, this.time || 0);
      // (a small turtle paddling just under the surface is still a turtle at the surface: the lens stays in the
      // air and sees her through the water, instead of looking along the underside of the waves)
      // (and from the one side to the other it goes in one movement: the place above and the place below, and a share of each for half a second.
      // It used to be thrown across, a third of a meter in a frame)
      const down = smoothstep(0, 1, (this.cross ??= this.lensUnder ? 1 : 0));
      if (player.mode === 'swim' || Z.on || down > 0) {
        // (a little higher for a hatchling: the lens has to see her over the crest of the next wave)
        // (and higher over a grown one that lies still with the swell going over her: looked at so flat the water was all mirror, and she was gone from the
        // picture for seconds. It stays up there from wave to wave and does not bob with them. Over one that swims on top it is as low as ever, and it does not
        // rise first when she dives)
        const under = clamp(sY - player.pos.y - size * 0.13 - 0.08, 0, 1) * smoothstep(-1.5, -0.4, player.vel.y), was = this.sunk ?? under, off = Z.on || player.mode !== 'swim'; this.sunk = off ? damp(was, 0, 3, dt) : damp(was, under, under > was ? 1.5 : 0.12, dt);
        const flat = Math.hypot(des.x - _t.x, des.z - _t.z), low = Math.max(des.y, sY + size * 0.7 + 0.35 + 0.28 * (1 - clamp((size - 0.34) / 0.9, 0, 1)));
        const above = Math.max(low, player.pos.y + flat * TUNE.lens.rise * smoothstep(0, TUNE.lens.sunk, this.sunk)), below = down > 0 ? Math.min(des.y, surfaceHeight(des.x, des.z, this.time || 0) - 0.4) : 0;
        // (up and over, not up and away: she stays as large)
        if (above > low && flat > 0.1) { const a = low - player.pos.y, b = above - player.pos.y, k = lerp(Math.sqrt(Math.max(0.6, 1 - (b * b - a * a) / (flat * flat))), 1, down); des.x = _t.x + (des.x - _t.x) * k; des.z = _t.z + (des.z - _t.z) * k; }
        des.y = lerp(above, below, down); dl.y = lerp(Math.max(dl.y, sY + size * 0.2), dl.y, down);
      }
      // (a hatchling's frenzy is many body lengths a second: the lens keeps up with her, or she shrinks to a dot)
      this.lambda = lerp(10.5, 5.5, grown) + 5 * Math.max(this.nearK || 0, this.shipK) * grown; // (that near, it may not fall behind either)
      this.baseFov = 60 + L_.shipWide * this.shipK + clamp(sp / player.maxSpeed, 0, 1.5) * 5 * (1 - this.shipK) + (this.nearK = damp(this.nearK || 0, this.among ? 1 : 0, 0.9, dt)) * 5 + (player.inCurrent ? 9 : 0) + clamp(-player.vel.y / player.maxSpeed, 0, 1) * 6;
      // (over the waves near the beach it has a height and a view of its own; going down with her it gives way to the one above, all of it together)
      const own = Z.on ? Z.top * (1 - down) : 0;
      if (Z.on) { Z.frame(player, dt, this.time || 0, _a, _b, grown); des.lerp(_a, own); dl.lerp(_b, own); this.baseFov = lerp(this.baseFov, TUNE.shore.lens.fov + clamp(sp / player.maxSpeed, 0, 1.5) * 4, own); this.lambda = lerp(this.lambda, 9, own); }
      this.own = own;
    }
  }

  pullIn(player, dt, des, land) {
    const size = player.size, Z = this.shore;
    // terrain: pull in if the line to the camera dips into the ground
    const tgt = _p2.copy(player.pos); tgt.y += size * 0.3 * (1 - Z.share);
    // (exactly where the line meets the ground, and the lens moves in and out gently: found in sixths it jumped a pace
    // nearer or farther every time the bed rose a little)
    this.full = tgt.distanceTo(des);
    let clip = this.noClip || (land && this.view === 'first') ? 1 : this.free(tgt, des, land, size);
    if (land || (Z.on && this.own > 0.5)) { this.clip = damp(this.clip ?? 1, clip, clip < (this.clip ?? 1) ? 9 : 3, dt); this.among = false; }
    else {
      // In, wait, and slowly out again. Between rocks something comes between them every second or two: a lens that drew back
      // each time the way was clear for a moment went in and out like a bellows
      const L = TUNE.lens, was = this.clip ?? clip;
      let soon = clip;
      if (!this.noClip && player.mode === 'swim') {
        // (and where the two of them will be in a moment, on the turn she is making)
        const w = player.yawRate * L.soon * 0.7, c = Math.cos(w), s = Math.sin(w), ox = des.x - tgt.x, oz = des.z - tgt.z;
        _a.copy(tgt).addScaledVector(player.vel, L.soon);
        // (as far as she can get: a point beyond the wall she swims toward says nothing about the room she is in)
        if (this.solid) { this.solid(tgt, _a, _b); _a.copy(_b).lerp(tgt, 0.15); }
        // (nor does she swim into the sand: hugging the sea bed, nose down, she was always about to be under it, and the lens sat on her back)
        _a.y = Math.max(_a.y, bedY(_a.x, _a.z) + Math.min(size * 0.34, tgt.y - bedY(tgt.x, tgt.z)));
        _b.set(_a.x + ox * c + oz * s, _a.y + des.y - tgt.y, _a.z + oz * c - ox * s);
        soon = Math.min(clip, this.free(_a, _b, false, size));
      }
      // Among rocks: one steady distance, nearer to her, until she is in open water again. Drawing back whenever the way was clear for a
      // moment, and coming in at the next rock, was the pumping. One look a frame, eight ways round her in turn, says whether there is rock about
      if (!this.noClip && player.mode === 'swim' && !this.shipK) {
        const i = (this.ringI = (this.ringI + 1) & 7), a = i * Math.PI / 4, R = this.full * L.about; _b.set(tgt.x + Math.sin(a) * R, tgt.y + Math.max(0.2, des.y - tgt.y) * 0.5, tgt.z + Math.cos(a) * R);
        this.ring[i] = this.free(tgt, _b, false, size);
        let room = soon; for (const q of this.ring) room = Math.min(room, q);
        if (!this.among && soon < 0.9) { this.among = true; this.openT = 0; this.level = L.close; }
        // (two such distances: one past a single rock, a nearer one where it is really narrow. From the second there is no way back to the first)
        if (this.among) { this.openT = room > 0.97 ? this.openT + dt : 0; if (soon < L.close * 0.72) this.level = L.closer; if (this.openT > L.open) this.among = false; soon = Math.min(Math.max(soon, L.least), this.level); }
      } else this.among = false;
      // (the crowd: how often something has come between them lately. Among many rocks it stays close, instead of trying again and again)
      this.crowd = Math.max(0, (this.crowd || 0) - dt / 9);
      if (soon < was - 0.06 && this.holdT <= 0) this.crowd = Math.min(1, this.crowd + 0.45);
      if (soon < was + 0.04) this.holdT = L.hold + L.crowd * this.crowd + (this.among || this.shipK ? L.stay : 0); else this.holdT = Math.max(0, (this.holdT || 0) - dt);
      if (soon < was) { this.clip = damp(was, soon, clip < was - 0.02 ? 6.5 : 3, dt); this.easeT = 0; }
      else if (this.holdT <= 0) { this.easeT = Math.min(1, (this.easeT || 0) + dt / 0.8); this.clip = was + Math.min((soon - was) * (1 - Math.exp(-1.6 * dt)), L.out * (this.bedOnly ? 3 : 1) * (1 - 0.5 * this.crowd) * this.easeT * dt); }
      else this.clip = was;
    }
    if (this.clip < 0.995) des.lerpVectors(tgt, des, this.clip).y += size * lerp(0.25, 0.5, Z.share) * Math.min(1, (1 - this.clip) * 2.5);
    // solid things in the water (the wreck's plates): the lens comes in along its line to her rather than pass through
    if (this.solid && !land && !this.noClip) this.solid(tgt, des, des);
    // on the beach, never let a rock or a log stand between the lens and her: come in closer and rise over it
    if (land && this.obstacles && this.view !== 'first' && !this.noClip) {
      const ax = tgt.x, az = tgt.z, bx = des.x - ax, bz = des.z - az;
      const L2 = bx * bx + bz * bz;
      let best = 1, top = 0;
      if (L2 > 1e-6) for (const o of this.obstacles) {
        if (!o.h || o.h < size * 0.5) continue;
        // closest approach of the segment (her -> lens) to the obstacle's center
        const t = clamp(((o.x - ax) * bx + (o.z - az) * bz) / L2, 0, 1);
        const dx = ax + bx * t - o.x, dz = az + bz * t - o.z, rr = o.r + size * 0.2;
        if (dx * dx + dz * dz < rr * rr && t > 0.12) { const tin = Math.max(0.3, t - rr / Math.sqrt(L2)); if (tin < best) { best = tin; top = o.h; } }
      }
      if (best < 1) { des.set(ax + bx * best, Math.max(des.y, tgt.y + (des.y - tgt.y) * best + size * 0.35), az + bz * best); }
    }
  }

  // Stones, driftwood and washed up things on the sand: the lens goes round them, or up over them, and never sits in one. It is a step aside from
  // the way it would go, and it is taken early (where the lens will be in a moment is what counts) and gently. When the lens itself was
  // pushed, two stones close together threw it to and fro between them, and it shot up over a log in one frame
  wayRound(dt, player) {
    const W = this.aside.set(0, 0, 0), on = (player.mode === 'land' || player.mode === 'locked') && !this.noClip && this.view !== 'first' && !(this.override && this.blend > 0.5);
    if (on) {
      const size = player.size, x = this.pos.x + player.vel.x * 0.26, z = this.pos.z + player.vel.z * 0.26, hx = player.pos.x + player.vel.x * 0.26, hz = player.pos.z + player.vel.z * 0.26, pad = 0.12 + size * 0.25;
      if (this.obstacles) for (let i = 0; i < 2; i++) for (const list of [this.obstacles, this.avoid]) if (list) for (const o of list) {
        const dx = x + W.x - o.x, dz = z + W.z - o.z, m = o.r * (list === this.avoid ? 0.8 : 1) + pad, d2 = dx * dx + dz * dz;
        if (d2 < m * m && d2 > 1e-6) { const k = m / Math.sqrt(d2) - 1; W.x += dx * k; W.z += dz * k; }
      }
      if (this.props) {
        let lift = 0;
        for (const o of this.props) { if (!o.h) continue; const dx = o.x - x - W.x, dz = o.z - z - W.z, reach = o.r + 0.7; if (Math.abs(dx) > reach || Math.abs(dz) > reach) continue; const d = Math.hypot(dx, dz); if (d < reach) lift = Math.max(lift, (o.h + 0.14) * smoothstep(0, 1, (reach - d) / 0.55)); }
        if (lift > 0) W.y = Math.max(0, beachY(x + W.x, z + W.z) + lift - this.pos.y);
      }
      // ... but never shoved up against her: if something behind her squeezes the lens, it rises over it instead
      const dx = x + W.x - hx, dz = z + W.z - hz, d = Math.hypot(dx, dz), least = size * 1.9;
      if (d < least) { if (d > 1e-4) { W.x += dx * (least / d - 1); W.z += dz * (least / d - 1); } W.y = Math.max(W.y, player.pos.y + size * (0.9 + 1.2 * (1 - d / least)) - this.pos.y); }
    }
    const N = this.nudge, v = this.nudgeV;
    if (dt <= 0 || (this.override && this.blend >= 1)) { N.copy(W); v.set(0, 0, 0); return; }
    dt = Math.min(dt, 0.05);
    for (const k of ['x', 'y', 'z']) { v[k] = clamp(v[k] + ((W[k] - N[k]) * 81 - v[k] * 18) * dt, -2.2, 2.2); N[k] += v[k] * dt; if (Math.abs(N[k]) < 1e-5 && !W[k]) N[k] = v[k] = 0; }
  }

  // Inside the ship: of a few places behind her, a little higher or to one side, the one with the most room. One is tried each frame,
  // and she keeps the one she has until another is clearly better
  roomiest(tgt, des, size, dt, aboard) {
    const place = (lift, side, out) => { const x = des.x - tgt.x, y = des.y - tgt.y, z = des.z - tgt.z, h = Math.hypot(x, z) || 1e-4, R = Math.hypot(h, y), e = clamp(Math.atan2(y, h) + lift, -1.15, 1.2), w = Math.atan2(x, z) + side; return out.set(tgt.x + Math.sin(w) * Math.cos(e) * R, tgt.y + Math.sin(e) * R, tgt.z + Math.cos(w) * Math.cos(e) * R); };
    if (aboard && this.solid) {
      const i = (this.spotI = ((this.spotI || 0) + 1) % SPOTS.length); place(SPOTS[i][0], SPOTS[i][1], _a); this.solid(tgt, _a, _b);
      this.score[i] = damp(this.score[i], _b.distanceTo(tgt) / Math.max(0.1, _a.distanceTo(tgt)) - (i ? 0.06 : 0), 18, dt * 6);
      this.spotT += dt; let best = this.spot; for (let k = 0; k < SPOTS.length; k++) if (this.score[k] > this.score[best]) best = k;
      const poor = this.score[this.spot] < 0.45; // (squeezed: then sooner)
      if (best !== this.spot && this.spotT > TUNE.lens.spot * (poor ? 0.3 : 1) && this.score[best] > this.score[this.spot] + (poor ? 0.07 : 0.14)) { this.spot = best; this.spotT = 0; }
    } else this.spot = 0;
    this.lift = damp(this.lift, SPOTS[this.spot][0], 2.2, dt); this.side = damp(this.side, SPOTS[this.spot][1], 2.2, dt);
    if (Math.abs(this.lift) + Math.abs(this.side) > 0.002) { place(this.lift * this.shipK, this.side * this.shipK, _a); des.copy(_a); }
  }

  // How much of the line from her to the lens is clear of the sea bed, rocks and the ship's plates (0..1, never nearer than a quarter)
  free(tgt, des, land, size) {
    let clip = 1, before = 1;
    // (a lens in the air over a hatchling in a hand's depth of water needs no more room above the bed than she has herself: asked for half
    // a meter it was pulled right into her shell, for the whole first second of the surf)
    // (and no more under water: a hatchling on the sea bed had the lens in her neck for most of her first swim)
    const room = land ? size * 0.1 : Math.min(0.4 + size * 0.15, Math.max(size * 0.08, (tgt.y - bedY(tgt.x, tgt.z)) * 0.85));
    // (at the great drop the rock stands well in front of the ground: what is drawn there counts, unless she is under a ledge of it herself)
    const rock = this.top && tgt.y < -88 && tgt.z < -1030 && tgt.y > this.top(tgt.x, tgt.z) ? this.top : null;
    for (let k = 1; k <= 10; k++) {
      const f = k / 10;
      _p.lerpVectors(tgt, des, f);
      const over = _p.y - ((rock ? Math.max(bedY(_p.x, _p.z), rock(_p.x, _p.z)) : bedY(_p.x, _p.z)) + room);
      if (over < 0) { clip = Math.max(0.25, before > 0 && k > 1 ? (k - 1 + before / (before - over)) / 10 : 0); break; }
      before = over;
    }
    if (land) return clip;
    const bed = clip;
    clip = Math.min(clip, Math.max(0.25, clearLine(tgt, des, 0.25 + size * 0.08)));
    if (this.whale) clip = Math.min(clip, Math.max(0.25, this.whale.clear(tgt, des, 0.3 + size * 0.08)));
    if (this.solid) { this.solid(tgt, des, _p); clip = Math.min(clip, Math.max(0.22, size * (this.shipK > 0.5 ? 1.05 : 2.1) / Math.max(1e-3, this.full), _p.distanceTo(tgt) / Math.max(1e-3, des.distanceTo(tgt)))); } // (nearer than that only while a wall really holds it there)
    this.bedOnly = clip >= bed; // (nothing but the sand was in the way: it may draw back sooner)
    return clip;
  }

  // Can she be seen from where the lens is? (A bite out of a picture of nothing but whale is no fault of hers: main.js asks before it counts)
  sees(player) { return this.view === 'first' || (!this.tight && this.free(player.pos, this.cam.position, false, player.size) > 0.8); }

  // A shark never swims through the lens, nor so close past it that its side is the whole picture: the lens gives way, up and aside,
  // before it is there (along its body, and along the way it will come in the next moment)
  giveWay(dt, player) {
    const B = this.beast; _a.set(0, 0, 0);
    if (B && player.mode === 'swim' && !(this.override && this.blend > 0.5) && this.view !== 'first') {
      const cp = Math.cos(B.pitch), fx = Math.sin(B.yaw) * cp, fy = Math.sin(B.pitch), fz = Math.cos(B.yaw) * cp, R = B.len * TUNE.lens.beast;
      // (from where it wants to be, not from where it has been pushed to: or it would swing there and back)
      const D = this.desired, px = D.x - B.pos.x, py = D.y - B.pos.y, pz = D.z - B.pos.z, t = clamp(px * fx + py * fy + pz * fz, -B.len * 0.55, B.len * 0.55 + B.speed * 0.45);
      _a.set(px - fx * t, py - fy * t, pz - fz * t);
      const d = _a.length();
      if (d < R) { _a.y += R * 0.35; if (_a.lengthSq() < 1e-4) _a.y = 1; _a.normalize().multiplyScalar(R - d); } else _a.set(0, 0, 0);
    }
    // (nor is it ever inside the whale: it slides along that great flank with room to spare)
    if (this.whale && player.mode === 'swim' && !(this.override && this.blend > 0.5) && this.view !== 'first') { _b.copy(this.desired).add(_a); _w.copy(_b); if (this.whale.push(_b, 0.9 + player.size * 0.3)) _a.add(_b.sub(_w)); }
    const more = _a.lengthSq() > this.shove.lengthSq();
    dampV3(this.shove, _a, more ? 7 : 1.2, dt);
  }

  // Is she only just out of the water, and back in it in a moment? (A small one that swims up at the surface pops out of it a hand high: the lens went up after her and fell
  // back through the skin with her, twice within a tenth of a second. A real leap takes it along)
  hops(player) { const air = player.mode === 'air'; if (air && !this.flies) this.leaps = player.vel.y > 2.4; this.flies = air; return air && !this.leaps; }

  // Which side of the surface the lens belongs on. She bobs through it with every swell and the lens must not: it changes
  // its mind only when she is clearly up or clearly down, and not twice in a second. (Judged afresh each frame it was
  // thrown from one side to the other and back, half a screen at a time.)
  chooseSide(dt, player, time) {
    this.sideT = (this.sideT || 0) + dt;
    if (player.mode !== 'swim') { if (this.lensUnder && !this.hops(player)) { this.lensUnder = false; this.sideT = 0; } return; }
    const depth = surfaceHeight(player.pos.x, player.pos.z, time) - player.pos.y;
    // (it goes under as soon as her back does: from the air a turtle a hand below the surface is lost in the reflections. And both ways it
    // asks how deep she swims without the swell too, or a turtle that held her course just under it was above and below with every wave)
    const low = -player.pos.y, up = Math.max(player.size * 0.26, 0.24), down = Math.max(player.size * 0.46, 0.44);
    const want = this.lensUnder ? depth > up || low > (up + down) / 2 : depth > down && low > down;
    // (a dip and up again is no change of side: only one who clearly goes down takes the lens along at once. In and out within a second, the picture flipped)
    const sure = want && (depth > down * 2.2 || player.aimPitch < -0.38); this.wantT = want === !!this.lensUnder ? 0 : (this.wantT || 0) + dt;
    if (want !== !!this.lensUnder && (!dt || (this.sideT > (sure ? 0.9 : TUNE.shore.lens.side) && this.wantT > (sure ? 0 : 0.3)))) { this.lensUnder = want; this.sideT = this.wantT = 0; }
  }

  update(dt, player, time) {
    this.time = time; if (player.mode !== 'air') this.flies = false;
    const Z = this.shore; Z.step(dt, player, time, this);
    if (!Z.on) this.chooseSide(dt, player, time);
    { const k = this.lensUnder ? 1 : 0, c = this.cross ?? k; this.cross = c + clamp(k - c, -dt / TUNE.shore.lens.cross, dt / TUNE.shore.lens.cross); }
    const settled = this.cross === (this.lensUnder ? 1 : 0);
    this.compute(player, dt);
    let lambda = this.lambda;
    let fov = this.baseFov + player.dashT * 4 + this.wide;
    if (this.override) {
      this.blend = damp(this.blend, 1, this.override.lambda ?? 2, dt);
    } else this.blend = damp(this.blend, 0, 2.5, dt);
    this.free0.copy(this.desired); this.freeLook.copy(this.desiredLook); // (where it would be if nobody else held it: flow/passage.js brings it back there)
    if (this.blend > 0.001 && this.override) {
      this.desired.lerp(this.override.pos, this.blend);
      this.desiredLook.lerp(this.override.look, this.blend);
      fov = lerp(fov, this.override.fov ?? fov, this.blend);
      lambda = lerp(lambda, this.override.follow ?? 3, this.blend);
    }
    if (player.mode === 'swim') { this.giveWay(dt, player); if (this.shove.lengthSq() > 1e-5) this.desired.add(this.shove); } else this.shove.set(0, 0, 0);
    dampV3(this.pos, this.desired, lambda + Math.min(6, this.shove.length() * 4), dt);
    dampV3(this.look, this.desiredLook, lambda * 1.6, dt);
    if (this.inside) this.inside(this.pos);

    // (and after the smoothing too: a lens that lags behind a turn must not be left inside a wall)
    let pulled = false;
    if (this.solid && !this.noClip && player.mode === 'swim' && !(this.override && this.blend > 0.5)) {
      _p.copy(this.pos);
      this.solid(player.pos, this.pos, this.pos);
      pulled = _p.distanceToSquared(this.pos) > 1e-4;
      // (a wall has stopped it short: that is how near it stays for a while. It used to spring back at once, and be stopped again)
      if (pulled && this.full > 0.1) { const f = Math.max(this.pos.distanceTo(player.pos), player.size * (this.shipK > 0.5 ? 1.05 : 2.1)) / this.full; // (never held so near that she is not to be seen)
        if (f < this.clip) { this.clip = Math.max(0.2, f); this.holdT = TUNE.lens.hold + TUNE.lens.crowd * this.crowd; this.crowd = Math.min(1, this.crowd + dt); this.easeT = 0; } }
    }
    // (squeezed against her by a wall, the lens would sit inside her shell: tell her to hide her own body, as in
    // first person. Only a wall does this: in open water the lens may come as close as it likes)
    {
      const d = this.pos.distanceTo(player.pos);
      // (and wherever it comes from, a lens this near is inside her)
      const held = player.mode === 'swim' && this.view !== 'first' && !(this.override && this.blend > 0.5) && d < player.size * (this.tight ? 0.9 : 0.72);
      if (held || (pulled && d < player.size * 0.95 && this.view !== 'first')) this.tight = true;
      else if (this.tight && (d > player.size * 1.15 || !this.solid || player.mode !== 'swim')) this.tight = false;
      else if (this.tight && !pulled) { this.tightT = (this.tightT || 0) + dt; if (this.tightT > 0.4) { this.tight = false; this.tightT = 0; } } else this.tightT = 0;
    }
    // hard constraints: never inside the ground; stay on the player's side of the surface
    const onSand = (this.noClip || Z.share > 0.99 ? 0 : Math.max(beachY(this.pos.x, this.pos.z), groundHeight(this.pos.x, this.pos.z)) + player.size * 0.16 + 0.03), offBed = (this.noClip || Z.share < 0.01 ? 0 : bedY(this.pos.x, this.pos.z) + 0.2 + player.size * 0.12);
    let gh = this.noClip ? -1e9 : Z.share > 0.99 ? offBed : Z.share < 0.01 ? onSand : lerp(onSand, offBed, Z.share);
    if (this.pos.y < gh) this.pos.y = gh;
    const sy = surfaceHeight(this.pos.x, this.pos.z, time);
    if ((!this.override || this.blend < 0.5) && !this.noClip) {
      // (eased, never placed: a crossing takes a few frames)
      const fast = (Z.on ? TUNE.shore.lens.speed : 6) * dt;
      if (player.mode === 'swim' && settled && this.lensUnder && this.pos.y > sy - 0.26) this.pos.y += clamp(damp(this.pos.y, sy - 0.32, 13, dt) - this.pos.y, -fast, fast);
      else if (player.mode === 'swim' && settled && !this.lensUnder && this.pos.y < sy + (Z.on ? 0.14 : 0.22)) this.pos.y += clamp(damp(this.pos.y, sy + 0.3, 13, dt) - this.pos.y, -fast, fast) * (Z.on ? clamp((sy + 0.14 - this.pos.y) / 0.08, 0, 1) : 1); // (in the shallows the nearer the water the more: no push out of nothing)
      if (player.mode === 'land' && !Z.on && this.pos.y < sy + 0.05 + player.size * 0.2 && this.pos.z < 13) this.pos.y = sy + 0.05 + player.size * 0.2;
    }
    // keep the lens out of rocks and coral boulders
    if (this.pos.y < sy) resolveColliders(this.pos, 0.3 + player.size * 0.1);
    if (this.whale && !this.noClip && this.view !== 'first') this.whale.push(this.pos, 0.3 + player.size * 0.1);
    // ... and out of the great wall of the deep, whose drawn rock stands further out than the stones that stop her
    if (this.face && player.mode === 'swim' && this.pos.y < -98 && this.pos.z < -1030 && !(this.override && this.blend > 0.5)) {
      const f = this.face(this.pos.x, this.pos.y), over = f < 1e8 ? this.pos.z - (f - 0.6 - player.size * 0.15) : 0, want = over > 0 && over < 15 ? Math.min(over, Math.max(0, this.pos.z - player.pos.z)) : 0;
      this.offWall = damp(this.offWall || 0, want, want > (this.offWall || 0) ? 14 : 3, dt); this.pos.z -= this.offWall; this.pos.y += this.offWall * 0.35;
      // (over the brink itself it is the top of the rock that it must not sit in)
      const lie = this.top ? this.top(this.pos.x, this.pos.z) + 0.2 + player.size * 0.12 - this.pos.y : 0, up = lie > 0 && lie < 3 ? lie : 0;
      this.offTop = damp(this.offTop || 0, up, up > (this.offTop || 0) ? 14 : 3, dt); this.pos.y += this.offTop;
    } else this.offWall = this.offTop = 0;
    this.wayRound(dt, player);
    this.fov = damp(this.fov, fov, 4, dt);
    // (a dash throws the lens wide at once, and it is back within half a second. Never while somebody else holds the camera)
    this.punch = this.override ? 0 : (this.punch || 0) * Math.exp(-TUNE.swim.lensOut * dt);
    this.roll = damp(this.roll, player.mode === 'swim' ? player.roll * 0.12 : 0, 3, dt);
    this.shakeT += dt;
    this.shakeAmt *= Math.exp(-5 * dt);
    const s = this.shakeAmt;
    const cam = this.cam;
    cam.position.set(
      this.pos.x + this.nudge.x + noise2(this.shakeT * 25, 1.3) * s,
      this.pos.y + this.nudge.y + noise2(this.shakeT * 25, 7.1) * s,
      this.pos.z + this.nudge.z + noise2(this.shakeT * 25, 13.7) * s
    );
    // (last of all, whatever moved it: the lens never leaves the chamber)
    if (this.inside) {
      this.inside(cam.position);
      if (this.view !== 'first') { const d = cam.position.distanceTo(player.pos); this.tight = d < player.size * (this.tight ? 1.15 : 0.98); }
      else this.tight = false;
    }
    // (nor does it ever sit IN the skin of the water, cut in two by it: the half beyond the sheet has no sea before it. It is on one side or the other)
    if (player.mode === 'swim' && !this.noClip) { const y = drawnSurface(cam.position.x, cam.position.z, time), d = cam.position.y - y; const gap = Z.on ? 0.03 : 0.05; if (Math.abs(d) < gap) cam.position.y = y + (d < 0 ? -gap : gap); }
    _l.copy(this.look);
    // (a held camera is never perfectly still on its subject: a slow drift of the aim, a fraction of her length)
    if (!this.noClip && !(this.override && this.blend > 0.5)) {
      const k = player.size * 0.07, t = this.shakeT;
      _l.x += noise2(t * 0.23, 41.7) * k; _l.y += noise2(t * 0.31, 17.3) * k * 0.6; _l.z += noise2(t * 0.19, 88.1) * k;
    }
    if (this.view !== 'first' && !(this.override && this.blend > 0.5)) Z.keep(cam.position, _l, player, this.fov, dt); else Z.dip = 0;
    cam.lookAt(_l);
    cam.rotateZ(this.roll + noise2(this.shakeT * 20, 3.3) * s * 0.08);
    const land = player.mode === 'land' || player.mode === 'locked';
    const near = land ? (this.view === 'first' ? clamp(player.size * (player.displayScale || 1) * 0.03, 0.004, 0.06) : clamp(player.size * 0.06, 0.015, 0.1)) : 0.05;
    const wide = this.punch > 0.05 ? Math.max(this.fov, Math.min(TUNE.swim.lensMost, this.fov + this.punch)) : this.fov;
    if (Math.abs(cam.fov - wide) > 0.01 || Math.abs(cam.near - near) > 1e-4) { cam.fov = wide; cam.near = near; cam.updateProjectionMatrix(); }
  }
}

export { smoothstep };
