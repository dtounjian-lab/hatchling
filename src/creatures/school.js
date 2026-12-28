// The school: how the other turtles swim together, by the hour or round her.
//
// Not a flock of boids. Every turtle belongs to a group, and a group is one point that swims: where it is, which way it faces, how fast. A
// member has a place of its own round that point (by the way the group swims), wanders about it a little, and swims there with a will and a
// weight of its own. So for two only the points go over the line, five times a second, and both windows see the same turtles in the same places.
//
//   heart   round her as she swims: beside her, over her, under her and a little ahead, and never between her and the lens
//   mill    in no hurry, round and round one spot
//   stream  the same, but quick: caught in a current
//   sleep   at the surface, hardly moving
//   spiral  round her and up
//   ring    far out round two who dance
//   file    one behind the other, on the way somewhere
//   tight (0..1) draws `heart` together into a wall of shells between her and what comes at her (from the side `face`), turning slowly
import * as THREE from 'three';
import { SPECIES } from '../species.js';
import { groundHeight } from '../world/terrain.js';
import { surfaceHeight } from '../world/water.js';
import { clamp, lerp, damp, dampAngle, wrapAngle, smoothstep, mulberry32, TAU } from '../core/util.js';

export const KIND = ['heart', 'mill', 'stream', 'sleep', 'spiral', 'ring', 'file'];
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _w = new THREE.Vector3(), _d = new THREE.Vector3(), _l = new THREE.Vector3(), _c = { x: 0, y: 0, z: 0 };
const H = 0.12; // (how far ahead a place is looked up, to know which way it is moving)

export class Group {
  constructor(kind, x, y, z, yaw = 0) { this.kind = kind; this.x = x; this.y = y; this.z = z; this.yaw = yaw; this.pitch = 0; this.vx = this.vy = this.vz = 0; this.tight = 0; this.wide = 0; this.fix = new THREE.Vector3(); this.fixYaw = 0; }
  // the point goes on by itself; in the other window it is eased to where the leader has it
  step(dt) {
    this.x += this.vx * dt; this.y += this.vy * dt; this.z += this.vz * dt;
    const k = 1 - Math.exp(-5 * dt), f = this.fix; this.x += f.x * k; this.y += f.y * k; this.z += f.z * k; f.multiplyScalar(1 - k); this.yaw += this.fixYaw * k; this.fixYaw *= 1 - k;
  }
  // toward a place, at most so fast
  go(x, y, z, vmax, ease, dt) {
    const k = 1 - Math.exp(-3 * dt); let dx = (x - this.x) * ease, dy = (y - this.y) * ease, dz = (z - this.z) * ease; const l = Math.hypot(dx, dy, dz); if (l > vmax) { dx *= vmax / l; dy *= vmax / l; dz *= vmax / l; }
    this.vx += (dx - this.vx) * k; this.vy += (dy - this.vy) * k; this.vz += (dz - this.vz) * k;
  }
  pack(out) { const r = Math.round; out.push(KIND.indexOf(this.kind), r(this.x * 10), r(this.y * 10), r(this.z * 10), r(wrapAngle(this.yaw) * 100), r(this.vx * 10), r(this.vy * 10), r(this.vz * 10)); }
  // (at once: the first word from the other window, for somebody who has just come)
  apply(d, i, age, at_once = false) {
    this.kind = KIND[d[i]] || this.kind; this.vx = d[i + 5] / 10; this.vy = d[i + 6] / 10; this.vz = d[i + 7] / 10;
    this.fix.set(d[i + 1] / 10 + this.vx * age - this.x, d[i + 2] / 10 + this.vy * age - this.y, d[i + 3] / 10 + this.vz * age - this.z); this.fixYaw = wrapAngle(d[i + 4] / 100 - this.yaw);
    if (at_once || this.fix.lengthSq() > 1600) { this.x += this.fix.x; this.y += this.fix.y; this.z += this.fix.z; this.fix.set(0, 0, 0); this.yaw += this.fixYaw; this.fixYaw = 0; }
  }
}
Group.N = 8; // numbers one takes on the line

// One turtle of the sea swims: a is its body, m its temper (f, p: its own slow rhythms, pace), want where to and how fast, hard how firmly.
// (a turtle does not slide: what it wants becomes its way little by little, its nose goes where it is going, and it banks into a turn)
export function swim(m, a, want, hard, dt, time, slow = false) {
  const v = a.vel, was = v.length(); v.lerp(want, 1 - Math.exp(-hard * dt)); const sp = v.length(); a.pos.addScaledVector(v, dt);
  const yaw = Math.atan2(v.x, v.z), y0 = a.yaw; if (Math.hypot(v.x, v.z) > (slow ? 0.35 : 0.5)) a.yaw = dampAngle(a.yaw, yaw, slow ? 0.8 : 4.6, dt);
  const turn = wrapAngle(a.yaw - y0) / Math.max(dt, 1e-4), push = (sp - was) / Math.max(dt, 1e-4);
  a.pitch = damp(a.pitch, slow ? 0 : clamp(Math.asin(clamp(v.y / Math.max(sp, 0.6), -1, 1)), -1, 1), 3.4, dt);
  a.roll = damp(a.roll, clamp(-turn * 0.34, -0.85, 0.85), 3, dt); a.turn = damp(a.turn, clamp(turn * 0.3, -1, 1), 4, dt);
  // (a stroke or a few, and then a glide: never all of them in step)
  const rest = smoothstep(0.1, 0.75, Math.sin(time * m.f[1] * 1.9 + m.p[2])) * (push > 1.2 || sp > 6.5 ? 0.15 : 0.8);
  a.glide = damp(a.glide, slow ? 0.75 : rest, 2, dt); a.amp = damp(a.amp, slow ? 0.12 : clamp(0.55 + push * 0.12 + sp * 0.05, 0.4, 1.05), 2.4, dt); a.phase += dt * (slow ? 0.1 : (0.26 + sp * 0.085) * m.pace);
}

export class School {
  // groupOf(i): which group the turtle i begins in
  constructor(game, n, seed, groups, groupOf = () => 0) {
    this.game = game; this.groups = groups; this.list = []; this.cross = false; this.fear = null;
    const R = mulberry32(seed >>> 0), first = SPECIES.indexOf(game.species);
    for (let i = 0; i < n; i++) {
      const g = groupOf(i), sp = SPECIES[(i + Math.max(0, first)) % SPECIES.length], r = [...Array(12)].map(() => R());
      const m = { i, g, sp, size: 2 * sp.stats.size * (0.86 + 0.15 * r[0]), th: i * 2.39996 + r[1] * 0.7, r: r[2], u: (i * 0.61803) % 1, up: r[3] * 2 - 1, p: [r[4] * TAU, r[5] * TAU, r[6] * TAU], f: [0.35 + r[7] * 0.25, 0.28 + r[8] * 0.3, 0.3 + r[9] * 0.25], pace: 0.88 + r[10] * 0.26, luck: r[11], flee: 0, away: new THREE.Vector3(), a: null };
      this.list.push(m);
    }
  }
  // into the sea, each at its own place (or where `at` puts it)
  spawn(at = null) {
    const G = this.game;
    for (const m of this.list) {
      const a = G.crowd.spawn(m.sp, 1, this.place(m, this.groups[m.g], G.time, _a)); if (!a) break;
      if (at) at(m, a.pos);
      a.size = m.size; a.mode = 'swim'; a.state = 'school'; a.phase = m.luck; a.data = { school: true }; m.a = a;
      this.place(m, this.groups[m.g], G.time + H, _b); a.vel.copy(_b).sub(_a).divideScalar(H).clampLength(0.4, 6); a.yaw = Math.atan2(a.vel.x, a.vel.z);
    }
    return this;
  }
  // only so many of them stay (the others were always a little further off)
  thin(n) { for (const m of this.list) if (m.i >= n && m.a) { m.a.active = false; m.a = null; } this.list = this.list.filter((m) => m.a); }
  clear() { for (const m of this.list) if (m.a) { m.a.active = false; m.a.data = {}; m.a = null; } this.list.length = 0; }
  has(m) { return m.a && m.a.active && m.a.data.school; }

  // where a member wants to be at the time t
  place(m, g, t, out) {
    const n0 = Math.sin(t * m.f[0] + m.p[0]), n1 = Math.sin(t * m.f[1] + m.p[1]), n2 = Math.sin(t * m.f[2] + m.p[2]);
    let x = 0, y = 0, z = 0, turned = false;
    if (g.kind === 'heart') {
      // (a free way ahead of her and a free place for the lens behind her: the school is a hollow thing, and she swims in the middle of it)
      const ahead = 17 - m.u * 31 * (1 + 0.35 * (1 - g.wide)), c = Math.cos(m.th), s = Math.sin(m.th), w = 0.86 + g.wide * 0.75, behind = smoothstep(2, -4, ahead);
      x = c * (5.4 + 8.5 * m.r) * w + n0 * 1.1; y = s * lerp(3.2, 5.8, behind) * (0.75 + 0.75 * m.r) + n1 * 0.8; z = ahead + n2 * 1.6;
      if (Math.abs(x) < 4.6 && Math.abs(y) < 4) x = (x < 0 ? -1 : 1) * 4.6; // (over and under her there is room, straight through her there is none)
      if (g.tight > 0.001) {
        // (a piece of a ball round her, one shell beside the other, and one gap in the middle to see it through, too small for it)
        const u = 0.95 - ((m.i % 36) + 0.5) / 36 * 0.83, v = Math.sqrt(1 - u * u), a = m.i * 2.39996 + t * 0.42, q = g.tight, R = 5.8, f = wrapAngle((g.face ?? g.yaw) - g.yaw), fc = Math.cos(f), fs = Math.sin(f), sx = Math.cos(a) * v * R, sy = Math.sin(a) * v * R, sz = u * R - sy * 0.14;
        x = lerp(x, sx * fc + sz * fs, q); y = lerp(y, sy + u * R * 0.14 + n1 * 0.15, q); z = lerp(z, sz * fc - sx * fs, q);
      }
      y += z * Math.sin(g.pitch);
    } else if (g.kind === 'mill' || g.kind === 'stream' || g.kind === 'ring') {
      const [r0, r1, v, h] = g.kind === 'mill' ? [4.5, 8, 2.1, 3.2] : g.kind === 'stream' ? [7.5, 3, 5.6, 1.6] : [g.r0 ?? 22, 8, 1.7, 5], r = r0 + r1 * m.r, dir = g.kind === 'mill' && m.luck < 0.25 ? -1 : 1, a = m.th + dir * (t * v * m.pace) / r;
      x = Math.cos(a) * r + n0; z = Math.sin(a) * r + n1; y = m.up * h + n2 * 0.7; turned = true;
    } else if (g.kind === 'sleep') { const r = 2.2 + 6.5 * Math.sqrt(m.r); x = Math.cos(m.th) * r + n0 * 0.5; z = Math.sin(m.th) * r + n1 * 0.5; turned = true; }
    else if (g.kind === 'file') { x = (m.i % 2 ? 1 : -1) * (1.7 + m.r) + n0 * 0.7; y = m.up * 1.6 + n1 * 0.6; z = 7 - m.i * 4 + n2 * 0.8; }
    else if (g.kind === 'spiral') { const r = 5.2 + 5.5 * m.r, a = m.th + (t * 3.6 * m.pace) / r; x = Math.cos(a) * r; z = Math.sin(a) * r; y = (m.u - 0.62) * 17 + n1 * 0.4; turned = true; }
    if (!turned) { const c = Math.cos(g.yaw), s = Math.sin(g.yaw), q = x; x = q * c + z * s; z = z * c - q * s; }
    out.set(g.x + x, g.y + y, g.z + z);
    const top = surfaceHeight(out.x, out.z, this.game.time) - m.size * (g.kind === 'sleep' ? 0.12 : g.kind === 'spiral' ? 0.14 : 0.7); if (g.kind === 'sleep' || out.y > top) out.y = top;
    return out;
  }

  // every one of them: toward its place, out of the way of the players and of each other, and away from what it is afraid of
  update(dt) {
    const G = this.game, t = G.time, L = this.list, folk = G.players;
    if (this.cross) { this.onward(dt); return; }
    for (const g of this.groups) g.step(dt);
    // (and nobody swims into the lens, or between it and her)
    const own = G.player, stage = this.stage, lens = stage && stage.from ? stage.from : G.camera ? G.camera.position : own.pos; _l.copy(stage ? stage.p : own.pos).sub(lens); const long = Math.max(0.01, _l.lengthSq()), clear = stage || long < 900; // (stage: { p, r, from }, a place that is kept free, with a wide berth: a dance. from: where the lens is on its way to)
    for (const m of L) {
      const a = m.a; if (!this.has(m)) continue;
      const g = this.groups[m.g], v = a.vel, slow = g.kind === 'sleep';
      this.place(m, g, t, _a);
      _c.x = g.x; _c.y = g.y; _c.z = g.z; g.x += g.vx * H; g.y += g.vy * H; g.z += g.vz * H; this.place(m, g, t + H, _b); g.x = _c.x; g.y = _c.y; g.z = _c.z;
      _w.copy(_b).sub(_a).divideScalar(H);
      const pace = Math.hypot(g.vx, g.vy, g.vz), far = _d.copy(_a).sub(a.pos).length(), most = m.pace * Math.max(slow ? 2 : 7.4, pace + 5) * (far > 20 ? 1.18 : 1) * (1 + 0.9 * g.tight);
      _w.addScaledVector(_d, slow ? 0.35 : lerp(0.62, 2.8, g.tight)).clampLength(0, most);
      let hard = slow ? 0.8 : lerp(1.9, 5, g.tight);
      if (m.flee > 0) { m.flee -= dt; const k = smoothstep(0, 1.2, m.flee); _w.lerp(m.away, k); hard = lerp(hard, 5, k); }
      const F = this.fear; if (F) { _d.copy(a.pos).sub(F.pos); const d = _d.length(); if (d < F.r) { _w.addScaledVector(_d, (9 * (1 - d / F.r)) / Math.max(d, 0.4)); hard = 5; } }
      for (const p of folk) { if (!p.visible || p.mode === 'land') continue; _d.copy(a.pos).sub(p.pos); const d = _d.length(), r = p.size * 0.95 + m.size * 0.7; if (d < r) _w.addScaledVector(_d, (15 * (1 - d / r)) / Math.max(d, 0.3)); }
      if (clear) { _d.copy(a.pos).sub(lens); const u = clamp(_d.dot(_l) / long, -0.25, stage ? 1 : 0.8); _d.addScaledVector(_l, -u); const d = _d.length(), r = (stage ? stage.r * (0.45 + 0.55 * clamp(u, 0, 1)) : 1.9) + m.size * 1.05; if (d < r) { _w.addScaledVector(_d, (20 * (1 - d / r)) / Math.max(d, 0.3)); hard = Math.max(hard, 4); } }
      for (const o of L) if (o !== m && o.a) { _d.copy(a.pos).sub(o.a.pos); const d2 = _d.lengthSq(), r = (m.size + o.size) * 0.6; if (d2 < r * r) { const d = Math.sqrt(d2); _w.addScaledVector(_d, (7 * (1 - d / r)) / Math.max(d, 0.3)); } }
      swim(m, a, _w, hard, dt, t, slow);
      if (!slow) { const gh = groundHeight(a.pos.x, a.pos.z) + m.size * 0.6; if (a.pos.y < gh) { a.pos.y = gh; v.y = Math.abs(v.y); } }
      const top = surfaceHeight(a.pos.x, a.pos.z, t) - m.size * 0.1; if (a.pos.y > top) { a.pos.y = top; if (v.y > 0) v.y *= 0.4; }
    }
  }
  // Apart, like a firework, from the place p; together again after so many seconds
  scatter(p, back, some = null, least = 1.4) {
    let n = 0;
    for (const m of this.list) {
      if (!this.has(m) || (some !== null && n >= some)) continue; n++;
      m.away.copy(m.a.pos).sub(p); m.away.y = m.away.y * 0.6 + (m.luck - 0.35) * 3; if (m.away.lengthSq() < 0.1) m.away.set(Math.cos(m.th), 0.2, Math.sin(m.th));
      m.away.setLength(8.5 + 4 * m.luck); m.flee = Math.max(least, back * (0.45 + 0.4 * m.luck));
    }
    return n;
  }
  move(from, to) { let n = 0; for (const m of this.list) if (m.g === from) { m.g = to; n++; } return n; }
  count(g) { let n = 0; for (const m of this.list) if (m.g === g && this.has(m)) n++; return n; }

  // The end of the years that went by (flow/passage.js): the lens lies under her and looks up, and the school comes toward her and over her,
  // between her and the light: first one, then three, then all of them. Afterwards they are a school like any other
  crossing(on, P) {
    this.cross = on; if (!on) { this.away = true; return; }
    const f = _d.set(Math.sin(P.yaw), 0, Math.cos(P.yaw)), deep = -P.pos.y > 8;
    for (const m of this.list) {
      const a = m.a, i = m.i; if (!this.has(m)) continue;
      const far = i < 1 ? 11 : i < 4 ? 18 + i * 1.5 : i < 16 ? 27 + (i - 4) * 1.1 : 42 + (i - 16) * 0.8, side = i < 1 ? 1.2 : (m.luck - 0.5) * (i < 4 ? 8 : i < 16 ? 15 : 30);
      a.pos.set(P.pos.x + f.x * far + f.z * side, clamp(P.pos.y + 3.2 + ((i * 3.77) % 1) * 5, deep ? -9.5 : P.pos.y, -1.8), P.pos.z + f.z * far - f.x * side);
      a.vel.copy(f).multiplyScalar(-2.4 - ((i * 5.13) % 1) * 0.8); a.yaw = Math.atan2(a.vel.x, a.vel.z); a.pitch = a.roll = 0;
    }
  }
  onward(dt) { const t = this.game.time; for (const m of this.list) { const a = m.a; if (!this.has(m)) continue; a.pos.addScaledVector(a.vel, dt); a.phase += dt * (0.35 + a.vel.length() * 0.08); a.amp = 0.8; a.glide = damp(a.glide, 0.2, 2, dt); a.roll = Math.sin(t * 0.8 + m.i) * 0.12; } }
  // Those who belong somewhere else are put there as soon as nobody can see it happen (after the crossing: they have swum on behind the lens)
  home(cam) {
    if (!this.away) return; let left = false; cam.getWorldDirection(_w);
    for (const m of this.list) {
      if (!this.has(m) || m.g === 0 || m.put) continue; _d.copy(m.a.pos).sub(cam.position); const d = _d.length(), dot = _d.dot(_w) / Math.max(d, 0.1);
      if (dot < -0.2 || d > 62) { this.place(m, this.groups[m.g], this.game.time, m.a.pos); m.put = true; } else left = true;
    }
    if (!left) this.away = false;
  }
}
