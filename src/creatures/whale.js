// A Rice's whale, the Gulf of Mexico's own baleen whale (about fifty are left). Twelve meters of it
// travel a wide loop through the open Gulf, and now and then its course takes it right past the turtle,
// slowly, close enough to fill the view. Pure spectacle.
import * as THREE from 'three';
import { groundHeight } from '../world/terrain.js';
import { rand, clamp, damp, wrapAngle } from '../core/util.js';
import { M, loadSeaKit, swimSolo, beatHz } from './sealife.js';

const _a = new THREE.Vector3();

export class Whale {
  constructor(scene) {
    this.scene = scene;
    // the body arrives with the sea life kit (load); until then an empty holder stands in
    this.mesh = new THREE.Group();
    scene.add(this.mesh);
    this.body = null;
    this.player = null;
    this.center = new THREE.Vector3(0, -30, -880);
    this.radius = 120;
    this.t = 0;
    this.pos = new THREE.Vector3(this.center.x + this.radius, this.center.y, this.center.z);
    this.yaw = 0; this.pitch = 0; this.roll = 0; this.speed = 2.7;
    this.ph = 0; this.bend = 0; this.arch = 0;
    this.mode = 'loop'; // 'loop' | 'approach' | 'pass'
    this.passT = 45; // seconds until it next seeks her out
    this.side = 1;
    this.hold = 0;
  }

  // player: optional. With it the whale can find her for a close pass; without it, it only swims its loop.
  async load(tier, player = null) {
    this.player = player;
    let kit;
    try { kit = await loadSeaKit(tier); } catch (e) { console.warn('whale model did not load', e); return false; }
    const b = swimSolo(kit, 'rices_whale');
    b.mesh.scale.setScalar(M);
    b.look.set(0.5, 1, 0, 0);
    this.scene.remove(this.mesh);
    this.scene.add(b.mesh);
    this.mesh = b.mesh;
    this.body = b;
    this.length = b.sp.len * M;
    return true;
  }

  // Bring it alongside a point now (the whale event, and the capture spots): it appears a little
  // behind and to one side, already on a course that passes `gap` units from the point.
  passBy(point, heading, gap = 15, side = 1) {
    const fx = Math.sin(heading), fz = Math.cos(heading);
    this.pos.set(point.x + fz * gap * side - fx * 14, clamp(point.y - 2.5, -60, -7), point.z - fx * gap * side - fz * 14);
    this.yaw = heading; this.pitch = 0; this.roll = 0;
    this.mode = 'pass'; this.hold = 40; this.passT = rand(120, 180);
  }

  update(dt) {
    this.t += dt * 0.028;
    const P = this.player, p = this.pos, c = this.center;
    let aim = _a, want = 2.7;
    // where the loop leads next: a point further round the ellipse
    const a = Math.atan2((p.z - c.z) / 0.8, p.x - c.x) + 0.4;
    aim.set(c.x + Math.cos(a) * this.radius, c.y + Math.sin(this.t * 2.3) * 7, c.z + Math.sin(a) * this.radius * 0.8);
    if (P) {
      const under = P.mode === 'swim' && P.pos.y < -3 && P.pos.z < -735 && P.pos.z > -1040 && P.pos.y > -75;
      this.passT -= dt;
      if (this.mode === 'loop' && under && this.passT <= 0 && p.distanceTo(P.pos) < 340) {
        this.mode = 'approach';
        // pass on whichever side it already leans toward
        const dx = P.pos.x - p.x, dz = P.pos.z - p.z;
        this.side = Math.sin(this.yaw) * dz - Math.cos(this.yaw) * dx > 0 ? 1 : -1;
      }
      if (this.mode === 'approach') {
        if (!under) { this.mode = 'loop'; this.passT = 30; }
        else {
          // aim to slide by a few lengths of a turtle away from her, a little below her eye line
          const dx = P.pos.x - p.x, dz = P.pos.z - p.z, d = Math.hypot(dx, dz) || 1;
          const gap = 15;
          aim.set(P.pos.x + (dz / d) * gap * this.side, clamp(P.pos.y - 2.5, groundHeight(p.x, p.z) + 12, -7), P.pos.z - (dx / d) * gap * this.side);
          if (d < 55) { this.mode = 'pass'; this.hold = 34; }
        }
      }
    }
    if (this.mode === 'pass') {
      // committed: straight on past her, unhurried
      this.hold -= dt;
      aim.set(p.x + Math.sin(this.yaw) * 50, p.y, p.z + Math.cos(this.yaw) * 50);
      want = 2.3;
      if (this.hold <= 0 || Math.abs(p.x) > 240) { this.mode = 'loop'; this.passT = rand(110, 170); }
    }
    const dx = aim.x - p.x, dy = aim.y - p.y, dz = aim.z - p.z;
    // a whale comes about over a long, long arc
    const turn = 0.085;
    const dyaw = clamp(wrapAngle(Math.atan2(dx, dz) - this.yaw), -turn * dt, turn * dt);
    this.yaw += dyaw;
    const yawRate = dyaw / Math.max(dt, 1e-4);
    const oldPitch = this.pitch;
    this.pitch = damp(this.pitch, clamp(Math.atan2(dy, Math.hypot(dx, dz)), -0.16, 0.16), 0.35, dt);
    this.roll = damp(this.roll, -yawRate * 2.2, 0.8, dt);
    this.speed = damp(this.speed, want, 0.4, dt);
    const cp = Math.cos(this.pitch);
    p.x += Math.sin(this.yaw) * cp * this.speed * dt;
    p.z += Math.cos(this.yaw) * cp * this.speed * dt;
    p.y = clamp(p.y + Math.sin(this.pitch) * this.speed * dt, -70, -6);
    this.mesh.position.copy(p);
    this.mesh.rotation.set(-this.pitch, this.yaw, this.roll, 'YXZ');
    const b = this.body;
    if (!b) return;
    this.mesh.visible = !P || p.distanceToSquared(P.pos) < 260 * 260;
    // long slow strokes of the flukes; the whole rear third of the animal rises and falls
    this.ph += dt * Math.PI * 2 * beatHz(b.sp, this.speed);
    if (this.ph > 6283.18) this.ph -= 6283.18;
    this.bend = damp(this.bend, clamp(yawRate * 2.4, -0.3, 0.3), 0.8, dt);
    this.arch = damp(this.arch, clamp(-(this.pitch - oldPitch) / Math.max(dt, 1e-4) * 0.6, -0.05, 0.05), 1, dt);
    b.swim.set(this.ph, 1, this.bend, this.arch);
  }
}
