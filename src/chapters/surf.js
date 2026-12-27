// Chapter id 2, Breaking the Surf: the first swim.
import * as THREE from 'three';
import { Chapter, spawnSibling, updateRunner } from './base.js';
import { groundHeight, WORLD } from '../world/terrain.js';
import { surfaceHeight, surfEnvelope, surfPhase } from '../world/water.js';
import { beachInSight } from '../world/sight.js';
import { rand, clamp, lerp, smoothstep, damp, dampAngle, wrapAngle } from '../core/util.js';
import { TUNE } from '../tuning.js';

// ---- her brothers and sisters, going before her on the first swim. Each has a place of her own a few lengths ahead and to one
// side, so there is always somebody to swim after; when she falls back or rests they turn small circles until she comes, and
// where the reef begins they are off into it. Told by a sibling's own number and by where the turtles are, both of which the
// two windows of a room share: both see the same ones go the same way (net/world.js eases out what is left).
const WAKE = new THREE.Color(0.22, 1.2, 1.6);
//             ahead, to the side, higher or lower
const PLACE = [[4.4, -1.5, 0.12], [5.6, 1.3, 0.26], [7.0, -0.5, 0.42], [7.8, 2.7, 0.05], [9.2, -2.9, 0.2], [10.6, 0.9, 0.34]];
const placeSeed = (k) => (k + 0.5) / 7.13; // (the seed that stands for a place)
function swimAhead(a, dt, G, L) {
  const sd = a.data.seed ?? 0, k = Math.floor(sd * 7.13) % PLACE.length, e = (sd * 3.77) % 1, Q = PLACE[k], t = G.time;
  a.t += dt; a.mode = 'swim';
  const off = smoothstep(-70, -84, L.z), far = Q[0] * (1 - 0.28 * L.rest) + L.sp * 0.75 + off * (22 + 3 * k);
  // (nearer to the reef they draw together over the channel of sand that leads into it)
  const mid = lerp(L.x, 1 + 1.4 * Math.sin(L.z * 0.09), 0.2 + 0.6 * smoothstep(-20, -70, L.z)), own = 0.35 + 0.95 * L.rest, w = 0.55 + 0.07 * k;
  const x = mid + Q[1] * (1 + 0.25 * Math.sin(t * 0.23 + k)) + (e - 0.5) * 0.9 + own * Math.sin(t * w + k * 2.1), z = L.z - far + own * Math.cos(t * w + k * 2.1);
  const dx = x - a.pos.x, dz = z - a.pos.z, d = Math.hypot(dx, dz);
  const was = a.yaw; a.yaw = dampAngle(a.yaw, Math.atan2(dx, dz), 1.2 + Math.min(2.2, d), dt);
  const rate = dt > 0 ? wrapAngle(a.yaw - was) / dt : 0, want = clamp(0.45 + d * 1.15, 0.45, Math.max(3.6, L.sp + 1.7) + off * 2.5) * (0.4 + 0.6 * Math.max(0, Math.cos(wrapAngle(Math.atan2(dx, dz) - a.yaw))));
  const sp = (a.data.v = damp(a.data.v ?? 1.6, want, 2.6, dt));
  a.pos.x += Math.sin(a.yaw) * sp * dt; a.pos.z += Math.cos(a.yaw) * sp * dt;
  a.vel.set(Math.sin(a.yaw) * sp, 0, Math.cos(a.yaw) * sp);
  const sy = surfaceHeight(a.pos.x, a.pos.z, t), g = groundHeight(a.pos.x, a.pos.z), y0 = a.pos.y;
  const y = Math.min(sy - a.size * 0.5, Math.max(g + a.size * 1.1, Math.min(L.y + Q[2] + 0.14 * Math.sin(t * 0.7 + k * 1.7), sy - 0.3)));
  a.pos.y = damp(a.pos.y, y, 1.6, dt);
  a.pitch = damp(a.pitch, clamp((a.pos.y - y0) / Math.max(dt, 0.004) / Math.max(sp, 0.8), -0.45, 0.45), 4, dt);
  a.roll = damp(a.roll, clamp(-rate * 0.32, -0.5, 0.5), 4, dt); a.turn = clamp(rate * 0.4, -1, 1);
  a.phase += dt * (0.75 + 0.3 * sp); a.amp = 0.8 + 0.2 * Math.min(1, sp / 2.5); a.glide = 0;
  // (in the dark the water lights up where a flipper stirs it: a few sparks behind each, to follow by)
  if (G.day < 0.3 && sp > 0.7 && Math.random() < dt * 9) G.particles.glow.spawn(a.pos.x + rand(-0.12, 0.12), a.pos.y - 0.03, a.pos.z + rand(-0.12, 0.12), rand(-0.12, 0.12), rand(-0.1, 0.1), rand(-0.12, 0.12), rand(1.4, 2.6), rand(0.035, 0.07), WAKE);
  // (gone for good only where they are decided: the other window is told. It used to judge by itself, in the first moment, from where the
  // slower of the two still was up on the beach, and she had none of them to follow)
  if (!a.puppet && (a.pos.z < -118 || a.pos.distanceToSquared(L.p) > 60 * 60)) a.active = false;
}

// ============================================================== III Breaking the Surf
export class Surf extends Chapter {
  static meta = { title: 'Breaking the Surf', sub: 'First light breaks over the dunes behind you. The sea pushes back. Push harder', mood: 'night' };

  enter() {
    const G = this.game, P = G.player;
    G.begins.sky('surf'); // (on from the sky she left the beach by)
    G.atmos.firstSwim = true;
    P.mode = 'swim';
    P.control = true;
    P.visible = true;
    P.growth = 0;
    if (P.pos.z > 12 || P.pos.z < -10) P.placeAt(new THREE.Vector3(0, 0, -0.5), Math.PI, 'swim');
    P.pos.y = surfaceHeight(P.pos.x, P.pos.z, G.time) - P.size * 0.3;
    P.vel.set(0, 0, -1.5);
    P.aimPitch = -0.05;
    P.bounds = { minX: -60, maxX: 60, minZ: -120, maxZ: 3 };
    P.canBreach = true;
    P.breath = 1;
    P.health = P.maxHealth;
    G.hud({ meters: true, growth: false, diet: false });
    G.ui.setObjective('Swim out past the breaking waves');
    G.ui.tips('<b>Mouse</b> steer<br><b>W</b> or <b>↑</b> swim<br><b>C</b> dive under waves<br><b>Space</b> rise<br><b>Shift</b> dash');
    G.showCard({ ...Surf.meta, sub: G.begins.swimLine() });
    this.lastPh = surfPhase(P.pos.x, P.pos.z, G.time);
    this.ripWarned = false;
    this.revealing = false;
    // a few siblings swim with you
    for (const a of G.crowd.agents) a.active = false;
    this.lead = { x: P.pos.x, y: P.pos.y, z: P.pos.z, sp: 0, rest: 0, p: P.pos };
    for (let i = 0; i < 6; i++) {
      const a = spawnSibling(G.crowd, G.species, new THREE.Vector3(P.pos.x + PLACE[i][1] * 1.2, -0.3, P.pos.z - PLACE[i][0] * 0.75));
      if (a) { a.state = 'swim'; a.t = rand(0, 3); a.data.seed = placeSeed(i); a.yaw = Math.PI + PLACE[i][1] * 0.12; }
    }
  }

  // who they go before: the turtle that is furthest out, and how fast she is on her way
  follow(dt) {
    const L = this.lead; let w = null;
    for (const q of this.game.players) if (q.visible && q.pos.z < 6 && q.pos.z > -125 && (!w || q.pos.z < w.pos.z)) w = q;
    if (!w) w = this.game.player;
    const v = L.p === w.pos && dt > 0 ? clamp((L.z - w.pos.z) / dt, 0, 6) : L.sp;
    L.sp = damp(L.sp, v, 1.5, dt); L.rest = damp(L.rest, L.sp < 0.7 ? 1 : 0, 0.8, dt);
    L.p = w.pos; L.x = w.pos.x; L.y = w.pos.y; L.z = w.pos.z;
    return L;
  }

  update(dt) {
    super.update(dt);
    const G = this.game, P = G.player;
    beachInSight(G);
    const L = this.follow(dt);
    for (const a of G.crowd.agents) if (a.active) { if (a.state === 'swim') swimAhead(a, dt, G, L); else updateRunner(a, dt, G.time, G.obstacles); }
    if (this.revealing) return this.reveal(dt);
    const z = P.pos.z;
    const t = G.time;
    const env = surfEnvelope(z);
    const sy = surfaceHeight(P.pos.x, z, t);
    const below = Math.max(0, sy - P.pos.y);
    if (env > 0.02) {
      const u = surfPhase(P.pos.x, z, t);
      const k = Math.exp(-below / (0.55 + P.size));
      const crest = Math.exp(-u * 9) * 12;
      const back = 2.6 * smoothstep(0.2, 0.45, u) * (1 - smoothstep(0.8, 0.98, u));
      P.ext.z += (crest - back) * env * k;
      P.ext.y -= crest * env * k * 0.15;
      // a crest just passed over us
      if (u < this.lastPh - 0.5 && env > 0.25) {
        G.audio.wave(clamp(env * (0.4 + k), 0.2, 1));
        G.rig.shake(0.12 * env * k);
        if (k > 0.4) {
          P.roll += 0.8 * k;
          G.particles.bubbles.burst(P.pos, 20, 1.5, 1.2, 0.06);
          G.ui.toast(k > 0.7 ? 'Tumbled by a wave. Dive under the next one' : 'The wave rolls over you', 'meh');
        } else G.ui.toast('Under the wave. Nice', 'good');
      }
      this.lastPh = u;
    }
    // riptide
    if (z < WORLD.ripStart && z > WORLD.ripEnd) {
      const band = smoothstep(WORLD.ripStart, WORLD.ripStart - 6, z) * smoothstep(WORLD.ripEnd, WORLD.ripEnd + 6, z);
      const k2 = Math.exp(-below / 2.4) * band;
      // (it used to push sideways with several times this, and back toward the beach as well)
      const R = TUNE.rip;
      if (k2 > 0.15) this.ripT = (this.ripT || 0) + dt;
      const pull = k2 * (0.25 + 0.75 * Math.exp(-Math.max(0, (this.ripT || 0) - R.tired * 0.4) / R.tired));
      P.ext.x += R.side * pull * (0.8 + 0.2 * Math.sin(t * 1.3));
      P.ext.z -= R.out * pull;
      if (!this.ripWarned && k2 > 0.3) {
        this.ripWarned = true;
        G.ui.setObjective('A riptide. Just keep swimming out to sea');
        G.ui.toast('Riptide! It sweeps you sideways', 'meh');
      }
      if (Math.random() < 0.6) {
        const p = P.pos.clone().add(new THREE.Vector3(rand(-6, -2), rand(-0.5, 0.6), rand(-3, 3)));
        G.particles.glow.spawn(p.x, Math.min(p.y, -0.1), p.z, rand(6, 9), 0, rand(-0.5, 0.5), 0.9, rand(0.04, 0.08), new THREE.Color(0.55, 0.75, 0.8));
      }
    }
    if (z < -84 && !this.revealing) this.startReveal();
  }

  next() { return this.revealing ? null : { key: 'out', at: { x: this.game.player.pos.x, z: -92 }, label: 'Open water', step: 3, after: 16, say: '<b>W</b> swim, <b>Shift</b> dash<br><b>C</b> dive under the waves<br>The compass points out to sea' }; }

  startReveal() {
    const G = this.game, P = G.player;
    this.revealing = true;
    this.rt = 0;
    P.control = false;
    P.auto = { forward: true, back: false, left: false, right: false, rise: false, dive: false, dash: false, sprint: false };
    P.aimPitch = -0.12;
    G.ui.setObjective('');
    G.ui.tips('');
    G.audio.swell();
    G.rig.override = { pos: P.pos.clone(), look: P.pos.clone(), fov: 66, follow: 1.0, lambda: 1.2 };
  }

  reveal(dt) {
    const G = this.game, P = G.player;
    this.rt += dt;
    const k = smoothstep(0, 7, this.rt);
    G.audio.intensity = 0.4 + k * 0.5;
    P.aimYaw = Math.PI; P.aimPitch = -0.1;
    const o = G.rig.override;
    const orbit = -0.9 + k * 1.3;
    o.pos.set(P.pos.x + Math.sin(orbit) * (4 + k * 7), P.pos.y + 1 + k * 3, P.pos.z + Math.cos(orbit) * (4 + k * 7));
    o.look.set(P.pos.x, P.pos.y - 2 - k * 3, P.pos.z - 14 - k * 12);
    if (this.rt > 4 && !this.done) {
      this.done = true;
      G.goto(3);
    }
  }

  exit() {
    const G = this.game;
    G.rig.override = null;
    G.player.control = true;
    for (const a of G.crowd.agents) a.active = false;
    beachInSight(G, true);
    G.atmos.firstSwim = false;
  }
}
