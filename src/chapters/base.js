// Chapter base + shared helpers for crowd behaviours.
import * as THREE from 'three';
import { groundHeight, beachY } from '../world/terrain.js';
import { surfaceHeight } from '../world/water.js';
import { rand, clamp, wrapAngle, damp, dampAngle, TAU } from '../core/util.js';

export class Chapter {
  constructor(game) {
    this.game = game;
    this.t = 0;
    this.ready = false;
  }
  enter() {}
  update(dt) { this.t += dt; const G = this.game, I = G.input; if (I.keys.size || I.pressed.size) { G.idle = 0; this.keyed = true; } else G.idle += dt; }
  exit() {}
  // For two: a word to the same chapter in the other window. hear(k, data, from) does it, here at once and over there when it arrives,
  // so alone and together run the same lines. A chapter may also stream a short array five times a second from whoever leads the world:
  // packLife(all) gives it (all: everything, for a late joiner or a new leader), applyLife(array, age) takes it.
  say(k, data = {}) { const G = this.game; if (G.coop && G.coop.on) G.net.event('life', { ...data, c: G.chapterIndex, k }); if (this.hear) this.hear(k, data, null); }
  onDeath() { this.game.defaultRespawn(); }
  // For two, each lives her own life at her own pace, and this is the one rule for it. The other one has gone on to a later part: does this one
  // stay here? from: the part the other one set out from, or nothing if she is only to be brought after her. Both in this very part: they are
  // together, and go on together. Otherwise what she is doing here is her own, and she comes when she is done with it. Only somebody who has not
  // touched a key for a whole minute is in the middle of nothing, and is taken along. (The minute is hers and not the chapter's: whoever sleeps
  // through one is asleep in the next. A life that has just begun, or been loaded again, has its minute too.) Asked once and found at the keys, it
  // stays so in this part: she may put her hands in her lap
  stays(from) { return from !== this.game.chapterIndex && this.wakes(); }
  wakes() { const on = this.game.idle < 60; if (on && this.keyed) this.woke = true; return on || !!this.woke; }
}

// How many of the clutch are left: the one number for the corner of the screen and for the moment after she was caught (they used to count apart, 37 and 41).
// Everybody who is alive: still in the nest, on the sand, astray after a porch light, or in the sea, however far out. It only falls when one is taken, or has
// gone inland for good. (Those who had swum out of sight fell out of it, and those who only looked the wrong way: 39 became 19 in twelve seconds, and nobody saw why)
export function sistersLeft(G) {
  let n = 0; for (const a of G.crowd.agents) { const d = a.data || {}; if (d.reached || (a.active && !d.guest && (a.state === 'run' || a.state === 'emerge' || a.state === 'lured' || a.state === 'swim'))) n++; }
  return n;
}
export function sistersOut(G) { let n = 0; for (const a of G.crowd.agents) if (a.data && a.data.reached) n++; return n; } // (and of these, how many the sea has)

// A sibling hatchling scrambling toward the moonlit sea, then swimming away.
export function updateRunner(a, dt, time, obstacles) {
  a.t += dt;
  if (a.state === 'emerge') {
    a.mode = 'land';
    a.phase += dt * 1.5;
    a.amp = 0.8;
    if (a.t > a.data.delay) { a.state = 'run'; a.t = 0; }
    a.pos.y = beachY(a.pos.x, a.pos.z) + a.size * 0.1;
    return;
  }
  if (a.state === 'run') {
    const seed = a.data.seed ?? 0;
    const to = a.data.to, far = to ? Math.hypot(to.x - a.pos.x, to.z - a.pos.z) : 0; // (a place to keep to, while somebody shelters them: chapters/strand.js)
    const want = to && far > 0.12 ? Math.atan2(to.x - a.pos.x, to.z - a.pos.z) : to ? a.yaw : Math.PI + Math.sin(time * 0.8 + seed * 7) * 0.45 + (a.pos.x > 30 ? 0.4 : a.pos.x < -30 ? -0.4 : 0);
    a.yaw = dampAngle(a.yaw, want, to ? 6 : 3, dt);
    const sp = to ? clamp(far * 2.2, 0, 2.9) : a.data.speed * (0.75 + 0.25 * Math.sin(time * 3 + seed * 11));
    a.pos.x += Math.sin(a.yaw) * sp * dt;
    a.pos.z += Math.cos(a.yaw) * sp * dt;
    for (const o of obstacles) {
      const dx = a.pos.x - o.x, dz = a.pos.z - o.z;
      const d = Math.hypot(dx, dz), m = o.r + a.size * 0.4;
      if (d < m && d > 1e-4) { a.pos.x = o.x + (dx / d) * m; a.pos.z = o.z + (dz / d) * m; a.yaw += 0.05; }
    }
    a.vel.set(Math.sin(a.yaw) * sp, 0, Math.cos(a.yaw) * sp);
    // (the wash lifts them as it lifts her, and where it is deep enough they swim)
    const g = beachY(a.pos.x, a.pos.z), wet = a.pos.z < 9 ? surfaceHeight(a.pos.x, a.pos.z, time) : -9;
    a.pos.y = damp(a.pos.y, Math.max(g + a.size * 0.1, wet - a.size * 0.13), wet > g + 0.02 ? 10 : 30, dt);
    const eA = a.size * 0.5;
    a.pitch = damp(a.pitch || 0, clamp(Math.atan2(beachY(a.pos.x + Math.sin(a.yaw) * eA, a.pos.z + Math.cos(a.yaw) * eA) - beachY(a.pos.x - Math.sin(a.yaw) * eA, a.pos.z - Math.cos(a.yaw) * eA), 2 * eA), -0.6, 0.6), 10, dt);
    a.mode = 'land';
    a.phase += dt * (sp / (a.size * 1.0) + 0.2);
    a.amp = to ? clamp(sp, 0.15, 1) : 1;
    a.roll = Math.sin(a.phase * TAU * 2) * 0.1 * a.amp;
    if (a.pos.z < -4.5 || (a.pos.z < 1.5 && wet - g > a.size * 0.8)) { a.state = 'swim'; a.t = 0; a.data.reached = true; }
    return;
  }
  if (a.state === 'lured') {
    // confused by artificial light, crawling inland away from the sea
    const L = a.data.lure;
    a.yaw = dampAngle(a.yaw, Math.atan2(L.x - a.pos.x, L.z - a.pos.z) + Math.sin(time * 2 + (a.data.seed ?? 0)) * 0.3, 2.5, dt);
    const sp = a.data.speed * 0.8;
    a.pos.x += Math.sin(a.yaw) * sp * dt;
    a.pos.z += Math.cos(a.yaw) * sp * dt;
    a.pos.y = beachY(a.pos.x, a.pos.z) + a.size * 0.1;
    a.mode = 'land';
    a.phase += dt * (sp / a.size + 0.2);
    a.amp = 1;
    if (a.pos.z > L.z - 12) a.active = false;
    return;
  }
  if (a.state === 'swim') {
    a.mode = 'swim';
    a.yaw = dampAngle(a.yaw, Math.PI + Math.sin(seedOf(a) + time) * 0.3, 2, dt);
    const sp = 2.4;
    a.pos.x += Math.sin(a.yaw) * sp * dt;
    a.pos.z += Math.cos(a.yaw) * sp * dt;
    const sy = surfaceHeight(a.pos.x, a.pos.z, time);
    const g = groundHeight(a.pos.x, a.pos.z);
    // (on top of the first waves, then under them)
    a.pos.y = damp(a.pos.y, Math.max(g + a.size * 0.2, Math.min(sy - a.size * 0.15, sy - Math.min(1.4, (a.t - 3) * 0.3))), a.t < 3 ? 6 : 3, dt);
    a.pitch = damp(a.pitch, -0.15, 2, dt);
    a.roll = damp(a.roll, 0, 3, dt);
    a.phase += dt * 1.4;
    a.amp = 1; a.glide = 0;
    if (a.t > 26 || a.pos.z < -72) a.active = false; // (out of sight by then)
  }
}
function seedOf(a) { return a.data.seed ?? 0; }

// Co-op: the clutch is hatched in one window only. Where another window decides the world (net/world.js
// sets `follows`), nothing is spawned here: the siblings arrive from there, each with her own seed and speed,
// and updateRunner (a plain function of those and of the shared game time) keeps them in step.
export const clutch = { follows: () => false };

export function spawnSibling(crowd, sp, pos, delay = 0) {
  if (clutch.follows()) return null;
  const a = crowd.spawn(sp, 0, pos);
  if (!a) return null;
  a.size = 0.34 * (0.85 + 0.15 * sp.stats.size) * rand(0.92, 1.08);
  a.yaw = Math.PI + rand(-0.6, 0.6);
  a.state = delay > 0 ? 'emerge' : 'run';
  a.data = { delay, seed: rand(0, 100), speed: rand(1.35, 1.95) };
  return a;
}

export { THREE, rand, clamp, wrapAngle, damp, dampAngle, TAU };
