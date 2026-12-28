// The six who come to her. All of her own kind, all grown, and no two alike: how he looks, how he swims, what he gives. Their bodies are made
// behind the title (flow/cast.js); told apart only by numbers and pictures that are there already, so no shader is built for them.
import * as THREE from 'three';
import { swim } from './school.js';
import { surfaceHeight } from '../world/water.js';
import { groundHeight } from '../world/terrain.js';
import { TUNE } from '../tuning.js';
import { clamp, lerp, damp, dampAngle, wrapAngle, smoothstep, TAU } from '../core/util.js';

// shell: [dark, light, underneath], skin: [dark, light], paint: pattern and finish of the shell (paint/shellArt.js) with colors of its own
export const SIX = [
  { id: 'swift', glow: [1, 0.72, 0.36], name: 'The swift one', line: 'His daughters will be quick', eggs: 2, size: 0.94, slim: 0.92, shell: ['#7a3d14', '#d98836', '#f2dcae'], skin: ['#7d5426', '#f0cd8c'], p: 'sunburst', f: 'natural', paint: ['#c4641d', '#ffd98a', '#fff1cc', '#7c3a12'] },
  { id: 'strong', glow: [0.8, 0.86, 0.95], name: 'The old giant', line: 'His daughters will be hard to hold', eggs: 1, size: 1.2, slim: 1.04, shell: ['#15110f', '#4a3b2e', '#8d7f68'], skin: ['#231f1c', '#77695a'], p: 'natural', f: 'natural', wear: 'barnacles' },
  { id: 'golden', glow: [1, 0.88, 0.42], name: 'The golden one', line: 'With him she lays the most eggs', eggs: 5, size: 1.02, slim: 1, shell: ['#b8811f', '#ffdf8a', '#fff2cf'], skin: ['#b48a3a', '#fff0c4'], p: 'natural', f: 'gold' },
  { id: 'diver', glow: [0.4, 0.68, 1], name: 'The deep diver', line: 'His daughters will hold their breath longest', eggs: 3, size: 1.08, slim: 1, shell: ['#16293f', '#4e7695', '#b9cbd4'], skin: ['#1f3246', '#8db0c4'], p: 'starry', f: 'natural', paint: ['#24466a', '#b7dcf0', '#e6f5ff', '#122438'] },
  { id: 'rover', glow: [0.5, 1, 0.55], name: 'The wanderer', line: 'His daughters will turn the quickest', eggs: 3, size: 1, slim: 1, shell: ['#24401f', '#7d9c4c', '#d6dcae'], skin: ['#2f4a28', '#b3c98c'], p: 'waves', f: 'natural', paint: ['#3d6b34', '#c3da8a', '#eaf3cc', '#1f3b1c'], wear: 'remora' },
  { id: 'gentle', glow: [1, 0.6, 0.66], name: 'The gentle one', line: 'More of his eggs will hatch', eggs: 4, size: 0.98, slim: 1.02, shell: ['#6b3238', '#c98a86', '#f0d9cd'], skin: ['#7a474a', '#ecc6ba'], p: 'coral', f: 'natural', paint: ['#a5555c', '#f6cfc0', '#fff0e6', '#6a2f38'] },
];
export const byId = (id) => SIX.find((d) => d.id === id) || null;

// what makes the one out of the other
export function dress(m, d) {
  const S = m.rig.shell.s, T = m.rig.tail.s; m.shell.scale.set(S[0] * d.slim, S[1], S[2]); m.flesh.scale.copy(m.shell.scale); m.tail.scale.set(T[0], T[1], T[2] * 2.2); // (the long tail the males have)
  m.setDesign({ p: d.p, a: 0, b: 1, f: d.f });
  for (const id in m.mats.shells) { const u = m.mats.shells[id].userData.uniforms; u.uColA.value.set(d.shell[0]); u.uColB.value.set(d.shell[1]); u.uColC.value.set(d.shell[2]); if (d.paint) { u.uPaintA.value.set(d.paint[0]); u.uPaintB.value.set(d.paint[1]); u.uPaintC.value.set(d.paint[2]); u.uPaintD.value.set(d.paint[3]); } }
  for (const k of m.mats.skins) { const u = k.userData.uniforms; u.uSkinA.value.set(d.skin[0]); u.uSkinB.value.set(d.skin[1]); }
  if ((m.accessoryId || null) !== (d.wear || null)) m.setAccessory(d.wear || null);
}

const _p = new THREE.Vector3(), _q = new THREE.Vector3(), _w = new THREE.Vector3(), H = 0.12;
export class Suitor {
  constructor(game, d, i, th) {
    this.game = game; this.d = d; this.id = d.id; this.i = i; this.th = th; this.owner = -1; this.with = false; this.met = false; this.comes = -1; this.comeT = 0; this.cool = 0; this.goT = 0; this.go = new THREE.Vector3(); this.side = 1; this.along = 0;
    this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3(); this.yaw = 0; this.pitch = 0; this.roll = 0; this.turn = 0; this.glide = 0.4; this.amp = 0.6; this.phase = i * 0.31; this.headYaw = 0; this.dip = 0; this.dipT = 9; this.spin = 0; this.s = 0; this.wide = 0;
    this.temper = { f: [0.4, 0.3 + i * 0.05, 0.35], p: [i, i * 2.1, i * 3.3], pace: { swift: 1.35, strong: 0.55, golden: 0.8, diver: 0.85, rover: 1.05, gentle: 0.9 }[d.id] };
    this.model = game.cast.suitor(i); this.size = 2 * game.species.stats.size * d.size;
  }
  // where he is at the time s of his own, each in his own manner. (c: the middle of the ring, R: how wide it is)
  place(c, R, s, out) {
    const a = this.th + s * 0.055, ca = Math.cos(a), sa = Math.sin(a), k = this.id; let r = R, along = 0, y = 0;
    if (k === 'swift') { r += Math.cos(s * 1.15) * 3.4; along = Math.sin(s * 1.15) * 3.8; y = Math.sin(s * 0.8) * 1.8 + 1; }
    else if (k === 'strong') { along = Math.sin(s * 0.16) * 7; r += Math.cos(s * 0.16) * 2.5 - 1; y = -2.4 + Math.sin(s * 0.13) * 0.8; }
    else if (k === 'golden') { along = Math.sin(s * 0.42) * 5.5; r += Math.sin(s * 0.84) * 2.6; y = 3.2 + Math.sin(s * 0.3) * 0.8; }
    else if (k === 'diver') { const q = Math.sin(s * 0.24 - 1.2); along = Math.sin(s * 0.36) * 4; r += Math.cos(s * 0.36) * 4; y = -1.5 - 11 * smoothstep(0.05, -0.95, q); }
    else if (k === 'rover') { along = Math.sin(s * 0.3) * 9; r += 5 + Math.cos(s * 0.3) * 9; y = Math.sin(s * 0.45) * 2.2; }
    else { along = Math.sin(s * 0.55) * 2.6; r += Math.cos(s * 0.55) * 2.6 - 2.5; y = Math.sin(s * 0.4) * 0.7 + 0.4; }
    return out.set(c.x + ca * r - sa * along, c.y + y, c.z + sa * r + ca * along);
  }
  bow() { this.dipT = 0; }
  // she lets him go: away from her and ahead, with one strong stroke, for a few seconds, and then on round the ring
  leave(p, side) { const a = p.yaw + side * 0.95, g = this.go.copy(this.pos).sub(p.pos).setY(0).normalize(); g.x += 0.9 * Math.sin(a); g.z += 0.9 * Math.cos(a); g.normalize(); g.y = -0.1; g.multiplyScalar(Math.max(7, p.vel.length() * 1.3)); this.vel.addScaledVector(g, 0.35); this.goT = TUNE.mate.off; }
  // nobody swims into the lens, and least of all he who has just been let go: his pale belly filled a corner of the picture
  shun(lens, dt) { _w.copy(this.pos).sub(lens); const d = Math.max(0.05, _w.length()), r = (this.goT > 0 ? 3 : 2.2) * this.size; if (d < r) this.vel.addScaledVector(_w, ((this.goT > 0 ? 55 : 26) * (1 - d / r) * dt) / d); }
  // (show: the side from which he is looked at, by the lens. He turns his shell to it)
  // her: whoever he swims beside, on his side of her (side). Else he goes on in his own way. R: how wide the ring is by now. to: somebody who keeps still, and whom he comes to see
  update(dt, c, R, her, P, to = null, show = 0) {
    const G = this.game, t = G.time; this.dipT += dt; if (!her && !to) this.s += dt;
    this.place(c, R, this.s, _p); if (to) { const d = 2.1 * to.size; _p.set(to.pos.x + Math.sin(to.yaw + 0.42) * d, to.pos.y + 0.1 * to.size, to.pos.z + Math.cos(to.yaw + 0.42) * d); }
    if (her) {
      // Beside her, a little ahead and at her pace, on the side where they met; and while she hardly moves he turns to her. (He stood where he was, and she had glided past him before anybody could read who he is)
      const v = her.vel, u = (this.along = damp(this.along, smoothstep(0.8, 2.4, v.length()), 3, dt)), r = this.size + her.size, a = her.yaw + this.side; _w.set(her.pos.x + Math.sin(a) * r, her.pos.y + 0.04 * r, her.pos.z + Math.cos(a) * r).sub(this.pos); const gone = _w.length();
      _w.multiplyScalar(1.15).clampLength(0, lerp(0.9, 5, Math.max(u, smoothstep(2, 6, gone)))).addScaledVector(v, u).clampLength(0, 11); this.vel.lerp(_w, 1 - Math.exp(-2.2 * dt)); this.pos.addScaledVector(this.vel, dt);
      const y0 = this.yaw, sp = this.vel.length(), to = Math.atan2(her.pos.x - this.pos.x, her.pos.z - this.pos.z), k = Math.max(u, smoothstep(2, 6, gone)) * smoothstep(0.7, 1.8, sp), go = Math.atan2(this.vel.x, this.vel.z); this.yaw = dampAngle(this.yaw, to + wrapAngle(go - to) * k, lerp(1.7, 3.4, k), dt); const turn = wrapAngle(this.yaw - y0) / Math.max(dt, 1e-4);
      this.turn = damp(this.turn, clamp(turn * 0.35, -1, 1), 4, dt); this.roll = damp(this.roll, clamp(-turn * lerp(0.2, 0.32, k), -0.7, 0.7) + show * (0.42 + 0.2 * Math.sin(t * 0.9 + this.i)) * lerp(1, 0.5, k), 1.8, dt); this.pitch = damp(this.pitch, lerp(clamp((her.pos.y - this.pos.y) * 0.06, -0.3, 0.3), Math.asin(clamp(this.vel.y / Math.max(sp, 1), -0.8, 0.8)), k) + Math.sin(t * 0.7) * 0.04, 2, dt);
      this.headYaw = damp(this.headYaw, clamp(wrapAngle(to - this.yaw), -0.6, 0.6), 3, dt); this.amp = damp(this.amp, lerp(0.4 + 0.3 * Math.min(1, Math.abs(turn)), 0.55 + sp * 0.05, k), 3, dt); this.glide = damp(this.glide, 0.35, 2, dt); this.phase += dt * lerp(0.42, 0.26 + sp * 0.085, k);
    } else {
      if (to) _w.copy(_p).sub(this.pos).multiplyScalar(0.55).clampLength(0, 4.2); else { this.place(c, R, this.s + H, _q); _w.copy(_q).sub(_p).divideScalar(H).addScaledVector(_q.copy(_p).sub(this.pos), 0.7).clampLength(0, this.id === 'strong' ? 4.6 : 7.5); }
      if (this.goT > 0) { this.goT -= dt; _w.lerp(this.go, smoothstep(0, 1.4, this.goT)); }
      swim(this.temper, this, _w, 1.8, dt, t); this.headYaw = damp(this.headYaw, clamp(this.turn, -1, 1) * 0.4, 3, dt);
      if (this.id === 'golden') this.roll += Math.sin(t * 0.5) * 0.5 * Math.min(1, dt * 3); // (so that the sun runs over his shell)
      if (this.id === 'strong') { this.glide = damp(this.glide, 0.85, 3, dt); this.amp = damp(this.amp, 0.75, 3, dt); }
      if (this.id === 'gentle' && P && P.pos.distanceToSquared(this.pos) < 400) this.phase += wrapAngle((P.stroke - this.phase) * TAU) / TAU * Math.min(1, dt * 2); // (he takes up the rhythm of her strokes)
      if (this.id === 'swift' && this.spin <= 0 && Math.sin(this.s * 0.9) > 0.995) this.spin = 1.1;
    }
    this.bound(t);
  }
  // he gives way to somebody who swims into him: a body is not something to swim through
  room(p, dt) { _w.copy(this.pos).sub(p.pos); const d = Math.max(0.05, _w.length()), r = 0.5 * (this.size + p.size), keep = r * (this.with ? 1.42 : 1.24), soft = r * (this.with ? 1.9 : 1.7); if (d >= soft) return; _w.multiplyScalar(1 / d); this.vel.addScaledVector(_w, 3 * (1 - d / soft) * dt); if (d < keep) this.pos.addScaledVector(_w, (keep - d) * (1 - Math.exp(-7 * dt))); }
  // out of the way of a dance: p the middle of it, lens where it is looked at from
  clear(p, lens, r, dt) { _w.copy(p).sub(lens); const u = clamp(_q.copy(this.pos).sub(lens).dot(_w) / Math.max(1, _w.lengthSq()), 0, 1); _q.addScaledVector(_w, -u); r *= 0.45 + 0.55 * u; const d = _q.length(); if (d < r) this.vel.addScaledVector(_q, (20 * (1 - d / r) * dt) / Math.max(d, 0.3)); }
  bound(t) { const top = surfaceHeight(this.pos.x, this.pos.z, t) - this.size * 0.14, g = groundHeight(this.pos.x, this.pos.z) + this.size * 0.6; if (this.pos.y > top) this.pos.y = top; if (this.pos.y < g) this.pos.y = g; }
  draw(dt) {
    const m = this.model, g = m.group; this.spin = Math.max(0, this.spin - dt); const k = 1 - this.spin / 1.1, e = k * k * (3 - 2 * k);
    g.position.copy(this.pos); g.rotation.set(-this.pitch, this.yaw, this.roll + (this.spin > 0 ? e * TAU : 0), 'YXZ'); g.scale.setScalar(this.size); g.visible = true;
    const d = this.dipT, bow = d < 1.8 ? Math.sin((d / 1.8) * Math.PI) : 0;
    m.animate(dt, { mode: 'swim', phase: ((this.phase % 1) + 1) % 1, amp: this.amp, glide: this.glide, turn: this.turn, headYaw: this.headYaw, headPitch: -0.75 * bow });
  }
}
