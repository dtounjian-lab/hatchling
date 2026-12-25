// The three dolphins of keep-away. One window (the lead's) moves them: each has a job, and a job is only ever a point to swim
// to and a pace. How they get there is always the same few lines (swim): a heavy animal that leans into a turn, gathers
// speed slowly and never turns on the spot. The other window draws them from the stream, a sixth of a second late.
import * as THREE from 'three';
import { groundHeight } from '../world/terrain.js';
import { surfaceHeight } from '../world/water.js';
import { speciesOf, beatHz } from '../creatures/sealife.js';
import { clamp, damp, lerp, smoothstep, wrapAngle } from '../core/util.js';
import { KEEP as K } from './tune.js';

const JOBS = ['watch', 'show', 'call', 'come', 'past', 'leap', 'bring', 'ring'], LATE = 0.16, G = 14, PER = 8;
const _v = new THREE.Vector3(), _w = new THREE.Vector3();
const lerpA = (a, b, k) => a + wrapAngle(b - a) * k;

export class KeepPod {
  constructor(game) {
    this.game = game;
    this.sp = speciesOf('dolphin');
    this.list = [0, 1, 2].map((i) => ({
      i, size: [1.05, 0.97, 0.91][i], seed: 0.2 + i * 0.3, ph: i * 2,
      pos: new THREE.Vector3(), fwd: new THREE.Vector3(0, 0, 1), vel: new THREE.Vector3(), snout: new THREE.Vector3(),
      yaw: 0, pitch: 0, wr: 0, pr: 0, speed: 7, bank: 0, trick: 0, spin: 0, spinT: 0, belly: false, roll: 0, bend: 0, arch: 0, amp: 1, py: 0, pp: 0,
      job: 'watch', jobT: 0, ang: 0, dir: 1, stage: '', nextLeap: 5, up: false, tries: 0, onTurtle: 0,
    }));
    this.snaps = []; this.rnd = Math.random;
  }
  bed(x, z) { return groundHeight(x, z) + 2.2; }

  // in the dark: the three of them in the middle, circling
  reset(rnd) {
    this.rnd = rnd; this.snaps.length = 0;
    this.list.forEach((d, i) => {
      const a = i * 2.09 + rnd() * 0.6;
      d.ang = a; d.dir = 1;
      d.pos.set(K.x + Math.sin(a) * 9, -6 - i, K.z + Math.cos(a) * 9);
      d.yaw = d.py = a + Math.PI / 2; d.pitch = d.pp = d.wr = d.pr = d.bank = d.trick = d.spin = d.bend = d.arch = 0; d.speed = 6.5; d.up = false; d.tries = 0;
      d.nextLeap = 6 + i * 5 + rnd() * 4;
      this.give(d, 'show'); this.pose(d, 1 / 60);
    });
  }
  give(d, job) { if (d.job === 'leap' && d.stage === 'air') { d.after = job; return; } d.job = job; d.jobT = 0; d.stage = ''; d.after = null; if (job === 'watch') d.dir = this.rnd() < 0.5 ? 1 : -1; }

  // toward a point, with weight: the turn itself has to be begun and ended
  swim(d, x, y, z, want, turn, dt, climb = 0.8) {
    const dx = x - d.pos.x, dz = z - d.pos.z, dh = Math.hypot(dx, dz), dy = clamp(y, this.bed(d.pos.x, d.pos.z), -1.7) - d.pos.y;
    const ey = wrapAngle(Math.atan2(dx, dz) - d.yaw), wp = clamp(Math.atan2(dy, Math.max(dh, 3)), -climb, climb);
    d.wr = damp(d.wr, clamp(ey * 2.2, -turn, turn), 4, dt);
    d.pr = damp(d.pr, clamp((wp - d.pitch) * 2.4, -turn * 0.8, turn * 0.8), 4, dt);
    d.yaw += d.wr * dt; d.pitch += d.pr * dt;
    // (it eases off for a sharp turn, like anything that has to steer)
    const w = want * (1 - 0.3 * Math.min(1, Math.abs(ey) / 1.6));
    d.speed = damp(d.speed, w, w > d.speed ? 1.9 : 1.2, dt);
    this.go(d, dt);
  }
  go(d, dt) {
    const c = Math.cos(d.pitch);
    d.fwd.set(Math.sin(d.yaw) * c, Math.sin(d.pitch), Math.cos(d.yaw) * c);
    d.vel.copy(d.fwd).multiplyScalar(d.speed);
    d.pos.addScaledVector(d.vel, dt);
    if (d.stage === 'rise' || d.stage === 'air') return;
    const lo = this.bed(d.pos.x, d.pos.z);
    if (d.pos.y < lo) d.pos.y = damp(d.pos.y, lo, 5, dt);
    if (d.pos.y > -1.2) d.pos.y = damp(d.pos.y, -1.2, 5, dt);
  }

  // ---------------------------------------------------------------- the lead's window, every frame
  // S: { t, turtles: [], mid: what they circle when they have it, guarded: nobody can take it from them now, has: the dolphin with the kelp or -1, mark: who is being gone after (a turtle) or null, pace, turn, drop: Vector3, near(d): how far the nearest turtle is }
  drive(dt, S) {
    for (const d of this.list) {
      d.jobT += dt; d.nextLeap -= dt;
      // a trick turns it about its own length: once round, or over on its back, a while there, and round again
      if (d.spin !== 0) {
        d.spinT += dt;
        const t = d.spinT, B = 0.8, k = d.belly ? 0.5 * smoothstep(0, B, t) + 0.5 * smoothstep(B + 0.7, 2 * B + 0.7, t) : smoothstep(0, 1.15, t);
        d.trick = k >= 1 ? 0 : d.spin * k * 6.2832;
        if (k >= 1) d.spin = 0;
      }
      this[d.job](d, dt, S);
    }
    // not through each other
    for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) {
      const a = this.list[i], b = this.list[j]; _v.copy(a.pos).sub(b.pos); const l = _v.length();
      if (l < 3.4 && l > 0.01 && a.job !== 'ring') { const k = (3.4 - l) * 1.6 * dt / l; a.pos.addScaledVector(_v, k); b.pos.addScaledVector(_v, -k); }
    }
    // and not through a turtle, unless that is who it is after: it gives way over or under her
    for (const d of this.list) if (d.job !== 'come' && d.job !== 'ring' && d.stage !== 'air' && S.has !== d.i && S.turtles) for (const T of S.turtles) {
      if (!T) continue;
      _v.copy(d.pos).sub(T.pos); const k = clamp(_v.dot(d.fwd), -2.6, 2.6); _v.addScaledVector(d.fwd, -k); const l = _v.length();
      if (l < 3.2) { const q = (1 - l / 3.2); _v.y += _v.y >= 0 ? 0.6 : -0.6; d.pos.addScaledVector(_v.normalize(), q * q * 14 * dt); }
      // (nor through the water right behind her, where her lens is)
      _w.set(Math.sin(T.yaw), 0, Math.cos(T.yaw)); _v.copy(d.pos).sub(T.pos); const b = clamp(-_v.dot(_w), 2, 10); _v.addScaledVector(_w, b); _v.y -= 0.15 * b; const m = _v.length();
      if (m < 3.4) { const q = 1 - m / 3.4; _v.y += _v.y >= 0 ? 0.6 : -0.6; d.pos.addScaledVector(_v.normalize(), q * 7 * dt); }
    }
    for (const d of this.list) this.pose(d, dt);
  }
  // round the edge, looking on. Now and then one of them leaps, for no reason at all
  watch(d, dt, S) {
    const a = Math.atan2(d.pos.x - K.x, d.pos.z - K.z) + d.dir * 0.5, R = 25 + d.i * 2.5;
    const y = -6 + 3.2 * Math.sin(S.t * 0.37 + d.i * 2.1);
    this.swim(d, K.x + Math.sin(a) * R, y, K.z + Math.cos(a) * R, 7.2 + d.i * 0.4, 1.5, dt, 0.5);
    if (d.nextLeap <= 0 && !S.quiet && !this.list.some((q) => q.job === 'leap')) { d.nextLeap = 12 + this.rnd() * 9; this.give(d, 'leap'); }
  }
  leap(d, dt) {
    if (!d.stage) d.stage = 'down';
    const c = Math.sin(d.yaw), s = Math.cos(d.yaw);
    if (d.stage === 'down') { // a run-up from below
      const a = Math.atan2(d.pos.x - K.x, d.pos.z - K.z) + d.dir * 0.5;
      this.swim(d, K.x + Math.sin(a) * 25, -9.5, K.z + Math.cos(a) * 25, 9.5, 1.5, dt, 0.7);
      if (d.pos.y < -7.6 || d.jobT > 2.2) d.stage = 'rise';
    } else if (d.stage === 'rise') {
      d.pr = damp(d.pr, clamp((1.02 - d.pitch) * 3.2, -2.2, 2.2), 5, dt); d.wr = damp(d.wr, 0, 4, dt);
      d.pitch += d.pr * dt; d.yaw += d.wr * dt;
      d.speed = damp(d.speed, 14.5, 2.2, dt);
      this.go(d, dt);
      if (d.pos.y > -0.1) { d.stage = 'air'; d.vy = Math.sin(d.pitch) * d.speed; d.vh = Math.cos(d.pitch) * d.speed; }
    } else if (d.stage === 'air') {
      d.vy -= G * dt;
      d.pos.x += c * d.vh * dt; d.pos.z += s * d.vh * dt; d.pos.y += d.vy * dt;
      const p = Math.atan2(d.vy, d.vh); d.pr = (p - d.pitch) / Math.max(dt, 1e-3); d.pitch = p;
      d.speed = Math.hypot(d.vy, d.vh); d.vel.set(c * d.vh, d.vy, s * d.vh); d.fwd.copy(d.vel).normalize();
      if (d.pos.y < -0.3 && d.vy < 0) { d.stage = 'dive'; d.jobT = 0; d.pr = 0; }
    } else {
      // back to level under water before it turns to anything else
      d.pr = damp(d.pr, clamp((-0.1 - d.pitch) * 2.0, -1.6, 1.6), 4, dt); d.pitch += d.pr * dt; d.speed = damp(d.speed, 7.5, 1.4, dt);
      this.go(d, dt);
      if (d.jobT > 0.9) { d.stage = ''; this.give(d, d.after || 'watch'); }
    }
  }
  // they have it: three loops round the place where the turtles are, tossing it across. The one who has just caught it is pleased with itself
  show(d, dt, S) {
    const has = S.has === d.i, lazy = has && S.lazy, wary = has && !lazy && !S.guarded && S.near(d) < 9, X = S.mid ? S.mid.x : K.x, Z = S.mid ? S.mid.z : K.z;
    const a = Math.atan2(d.pos.x - X, d.pos.z - Z) + d.dir * (wary ? 0.9 : 0.75), R = wary ? 17 : 8.5 + d.i * 2.4;
    const y = -6.3 + 2.2 * Math.sin(S.t * 0.6 + d.i * 2.1);
    this.swim(d, X + Math.sin(a) * R, y, Z + Math.cos(a) * R, lazy ? K.lazy : wary ? K.wary : 7, wary ? 1.9 : 1.6, dt, 0.5);
  }
  trickOn(d, belly) { if (d.spin !== 0) return; d.spin = this.rnd() < 0.5 ? -1 : 1; d.spinT = 0; d.belly = belly; }
  // the drop: in between the two of them with it (or before her nose)
  bring(d, dt, S) { this.swim(d, S.drop.x, S.drop.y, S.drop.z, 11, 2.4, dt); }
  // it has had enough: it turns to her, clicking, and hangs there a moment
  call(d, dt, S) {
    if (!S.mark) { this.give(d, 'watch'); return; }
    this.swim(d, S.mark.pos.x, S.mark.pos.y, S.mark.pos.z, 5, 2.4, dt);
  }
  come(d, dt, S) {
    const T = S.mark;
    if (!T) { this.give(d, 'watch'); return; }
    // it swims to where she will be
    const l = d.pos.distanceTo(T.pos), k = Math.min(0.8, l / Math.max(d.speed, 6)) * 0.8;
    _w.copy(T.pos).addScaledVector(T.vel, k);
    this.swim(d, _w.x, _w.y, _w.z, S.pace(d), S.turn, dt, 1.0);
    // gone by: it needs a moment to come about
    _v.copy(T.pos).sub(d.pos);
    if (l < 6 && _v.dot(d.fwd) < -0.5) this.pass(d);
  }
  pass(d) { d.tries++; this.give(d, 'past'); this.trickOn(d, false); }
  past(d, dt, S) {
    const l = S.solo ? 1.3 : 0.7;
    _v.copy(d.pos).addScaledVector(d.fwd, 12);
    this.swim(d, _v.x, -6, _v.z, 11, 1.2, dt, 0.4);
    if (d.jobT > l) this.give(d, S.solo || !S.mark || !d.tries ? 'watch' : 'come'); // (no tries: somebody else has it by now)
  }
  // the end: round and round whoever won, over and under the surface. Written as a curve, so both windows see the same
  ring(d, dt, S) {
    // (u: seconds from the middle of its leap. That is right behind the winner, a second dolphin at the top as the picture is taken.
    // The ring is wide enough that a leap begins and ends well inside the frame: near its edge the water smears what is under it)
    const e = S.end, w = 0.7, r = 9.2, wv = 2.25, up = 3.1, u = e.t - e.top - (d.i - 1) * 0.48, at = e.a + u * w, ph = Math.PI / 2 + u * wv, sy = surfaceHeight(e.x, e.z, this.game.time);
    d.pos.set(e.x + Math.sin(at) * r, sy - 0.35 + up * Math.sin(ph), e.z + Math.cos(at) * r);
    const vy = up * wv * Math.cos(ph), vh = w * r;
    d.yaw = at + Math.PI / 2; d.pitch = Math.atan2(vy, vh); d.speed = Math.hypot(vy, vh); d.wr = w; d.trick = 0; d.spin = 0;
    const c = Math.cos(d.pitch); d.fwd.set(Math.sin(d.yaw) * c, Math.sin(d.pitch), Math.cos(d.yaw) * c); d.vel.copy(d.fwd).multiplyScalar(d.speed);
  }

  // what follows from the way it moves: the lean, the curve of the back, the beat of the tail, the splash. The same in both windows
  pose(d, dt) {
    const h = Math.max(dt, 1e-3), wr = clamp(wrapAngle(d.yaw - d.py) / h, -4, 4), pr = clamp(wrapAngle(d.pitch - d.pp) / h, -4, 4);
    d.py = d.yaw; d.pp = d.pitch;
    const air = d.pos.y > surfaceHeight(d.pos.x, d.pos.z, this.game.time) - 0.1;
    d.bank = damp(d.bank, clamp(-wr * 0.42, -0.85, 0.85), 4, dt);
    d.bend = damp(d.bend, clamp(wr * this.sp.bend * 1.2, -0.42, 0.42), 5, dt);
    d.arch = damp(d.arch, clamp(-pr * 0.07, -0.12, 0.16), 6, dt);
    d.amp = damp(d.amp, air ? 0.2 : clamp(0.5 + 0.5 * d.speed / 7, 0.55, 1.3), 6, dt);
    d.ph = (d.ph + dt * beatHz(this.sp, d.speed, d.size) * 6.2832 * (air ? 0.4 : 1)) % 6283.18;
    d.roll = d.bank + d.trick;
    d.snout.copy(d.pos).addScaledVector(d.fwd, 2.62 * d.size); d.snout.y -= 0.12;
    if (air !== d.up) {
      d.up = air;
      const p = this.game.particles, A = this.game.audio, far = d.pos.distanceTo(this.game.camera.position);
      _v.set(d.pos.x, surfaceHeight(d.pos.x, d.pos.z, this.game.time) + 0.05, d.pos.z);
      p.splash.burst(_v, air ? 16 : 26, 2.4, 0.9, 0.15, null, 2.8);
      if (!air) p.bubbles.burst(d.pos, 22, 1.8, 1.3, 0.12);
      if (far < 45) A.splash(clamp(0.6 - far / 80, 0.08, 0.5));
    }
  }
  draw() {
    const D = this.game.dolphins, c = this.game.camera.position;
    for (const d of this.list) {
      // (one that brushes the lens would fill the whole picture: it is left out until it is past)
      if (d.job !== 'ring') { _v.copy(c).sub(d.pos); const k = clamp(_v.dot(d.fwd), -2.4, 2.6); const l = _v.addScaledVector(d.fwd, -k).length(); d.hid = l < (d.hid ? 2.4 : 1.9); if (d.hid) continue; }
      // (the end is seen from over the water. One that circles below, close by the lens, is only an outline that the water smears
      // along the edge of the picture in bright streaks: it is not drawn until some part of it is out)
      else if (d.pos.y + Math.abs(d.fwd.y) * 2.5 * d.size + 0.4 * d.size < surfaceHeight(d.pos.x, d.pos.z, this.game.time) + 0.3) continue;
      D.draw(d.pos, d.fwd, d.roll, d.size, d.ph, d.amp, d.bend, d.arch, d.seed);
    }
  }

  // ---------------------------------------------------------------- the stream
  pack(o) {
    for (const d of this.list) o.push(Math.round(d.pos.x * 50), Math.round(d.pos.y * 50), Math.round(d.pos.z * 50), Math.round(wrapAngle(d.yaw) * 1000), Math.round(d.pitch * 1000), Math.round(d.trick * 300), Math.round(d.speed * 20), JOBS.indexOf(d.job));
  }
  // s: { t, k: [x, y, z] of the kelp when nobody holds it, d: the numbers above }
  take(s) { const S = this.snaps; if (S.length && s.t <= S[S.length - 1].t) return; S.push(s); if (S.length > 12) S.shift(); }
  // the follower's frame: where they were a moment ago, by the round's clock. free: filled with the loose kelp's place
  follow(dt, t, free) {
    const S = this.snaps; if (!S.length) { for (const d of this.list) this.pose(d, dt); return; }
    const at = t - LATE; let i = S.length - 1;
    while (i > 0 && S[i - 1].t > at) i--;
    const b = S[i], a = S[Math.max(0, i - 1)], k = b.t > a.t ? clamp((at - a.t) / (b.t - a.t), 0, 1) : 1, more = clamp(at - b.t, 0, 0.3);
    for (const d of this.list) {
      const o = d.i * PER, A = a.d, B = b.d;
      d.yaw = lerpA(A[o + 3] / 1000, B[o + 3] / 1000, k); d.pitch = lerp(A[o + 4], B[o + 4], k) / 1000; d.speed = lerp(A[o + 6], B[o + 6], k) / 20; d.job = JOBS[B[o + 7]] || 'watch';
      const c = Math.cos(d.pitch);
      d.fwd.set(Math.sin(d.yaw) * c, Math.sin(d.pitch), Math.cos(d.yaw) * c); d.vel.copy(d.fwd).multiplyScalar(d.speed);
      // (the wanted place, and a quick ease into it: a late packet is then a drift and not a jump)
      _v.set(lerp(A[o], B[o], k) / 50, lerp(A[o + 1], B[o + 1], k) / 50, lerp(A[o + 2], B[o + 2], k) / 50).addScaledVector(d.vel, more);
      if (d.pos.distanceToSquared(_v) > 100) d.pos.copy(_v); else d.pos.addScaledVector(d.vel, dt).lerp(_v, 1 - Math.exp(-14 * dt));
      d.trick = lerpA(A[o + 5] / 300, B[o + 5] / 300, k);
      this.pose(d, dt);
    }
    free.set(lerp(a.k[0], b.k[0], k) / 50, lerp(a.k[1], b.k[1], k) / 50, lerp(a.k[2], b.k[2], k) / 50);
  }
}
