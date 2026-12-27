// Chapter id 5, Finding a Mate.
import * as THREE from 'three';
import { Chapter } from './base.js';
import { smoothstep, damp, dampAngle } from '../core/util.js';

// ============================================================== VI Finding a Mate
export class Mate extends Chapter {
  static meta = { title: 'Finding a Mate', sub: 'One turns from the gathering toward you', mood: 'gathering' };

  enter() {
    const G = this.game, P = G.player;
    G.hud({ meters: false, growth: false, diet: false });
    G.ui.tips('');
    G.ui.setObjective('');
    G.showCard(Mate.meta);
    P.control = false;
    P.auto = { forward: false, back: false, left: false, right: false, rise: false, dive: false, dash: false, sprint: false };
    this.male = G.cast.suitor(0); // (both were made behind the title: flow/cast.js)
    this.msize = P.size * 1.04;
    this.male.group.scale.setScalar(this.msize);
    // he breaks from the nearest part of the school
    let best = null, bd = 1e9;
    for (const a of G.crowd.agents) if (a.active && a.sp.id === G.species.id) { const d = a.pos.distanceToSquared(P.pos); if (d < bd) { bd = d; best = a; } }
    this.mpos = best ? best.pos.clone() : P.pos.clone().add(new THREE.Vector3(12, 2, -12));
    if (best) best.active = false;
    this.myaw = 0; this.mpitch = 0; this.mroll = 0; this.mph = 0;
    // two suitors: a swift young male and a big old one. Her choice is her daughters' inheritance (lineage.js).
    this.rival = G.cast.suitor(1);
    this.sizes = { swift: P.size * 0.95, strong: P.size * 1.18 };
    this.msize = this.sizes.swift;
    this.male.group.scale.setScalar(this.sizes.swift);
    this.rival.group.scale.setScalar(this.sizes.strong);
    this.rpos = this.mpos.clone().add(new THREE.Vector3(-7, -1.5, 5));
    this.ryaw = 0; this.rph = 0.4;
    this.tags = ['A', 'D'].map((k) => { const d = document.createElement('div'); d.className = 'coop-pop key-tag'; d.textContent = k; document.body.appendChild(d); return d; });
    G.ui.setObjective('Choose her mate');
    this.stage = 'choose';
    this.t = 0;
    this.center = P.pos.clone();
    this.startY = P.pos.y;
    this.lens = G.rig.override = { pos: G.rig.pos.clone(), look: P.pos.clone(), fov: 58, follow: 1.2, lambda: 1.5 };
    G.audio.intensity = 0.75;
  }

  update(dt) {
    super.update(dt);
    const G = this.game, P = G.player;
    const S = P.size;
    const o = this.lens;
    P.breath = Math.max(P.breath, 0.4); // (she holds her breath as long as this takes)
    this.mph += dt * 0.55;
    let mTarget;
    if (this.stage === 'choose') {
      // (asked once the title is out of the way, and the choice is hers: it was made for her while she was still reading)
      const ask = this.t > 4.6; if (ask && !this.asked) { this.asked = true; G.ui.prompt('Two males turn toward you  ·  A the swift young one  ·  D the big old one'); }
      // she waits; they show themselves: the young one cannot keep still, the old one glides
      P.vel.multiplyScalar(1 - dt * 1.5);
      const f = P.forward(new THREE.Vector3()); f.y = 0; f.normalize();
      const side = new THREE.Vector3(f.z, 0, -f.x);
      const tA = P.pos.clone().addScaledVector(f, S * 3.2).addScaledVector(side, S * (2.3 + Math.sin(this.t * 1.7) * 0.8)).add(new THREE.Vector3(0, 0.3 + Math.sin(this.t * 2.3) * 0.5, 0));
      const tD = P.pos.clone().addScaledVector(f, S * 3.6).addScaledVector(side, -S * 2.7).add(new THREE.Vector3(0, -0.2 + Math.sin(this.t * 0.6) * 0.2, 0));
      this.mpos.lerp(tA, 1 - Math.exp(-1.6 * dt));
      this.rpos.lerp(tD, 1 - Math.exp(-0.8 * dt));
      this.myaw = dampAngle(this.myaw, Math.atan2(P.pos.x - this.mpos.x, P.pos.z - this.mpos.z) + Math.sin(this.t * 1.7) * 0.6, 3, dt);
      this.ryaw = dampAngle(this.ryaw, Math.atan2(P.pos.x - this.rpos.x, P.pos.z - this.rpos.z), 1.5, dt);
      this.center.copy(P.pos).addScaledVector(f, S * 2.0);
      o.pos.lerp(P.pos.clone().addScaledVector(f, -S * 4.2).add(new THREE.Vector3(0, S * 1.5, 0)), 1 - Math.exp(-1.5 * dt));
      o.look.lerp(this.center, 1 - Math.exp(-2 * dt));
      [this.mpos, this.rpos].forEach((p, i) => {
        const v = p.clone(); v.y += S * 0.9; v.project(G.camera);
        const el = this.tags[i];
        el.style.opacity = v.z < 1 && ask ? '1' : '0';
        el.style.transform = `translate(${((v.x + 1) / 2) * innerWidth}px, ${((1 - v.y) / 2) * innerHeight}px) translate(-50%, -100%)`;
      });
      const I = G.input;
      let pick = this.t > 1.2 && I.tap('KeyA', 'ArrowLeft') ? 'swift' : this.t > 1.2 && I.tap('KeyD', 'ArrowRight') ? 'strong' : null;
      if (!pick && this.t > 60) pick = 'swift'; // (whoever has left the room: her life goes on)
      if (pick) this.choose(pick);
    } else if (this.stage === 'approach') {
      // she slows and waits, he comes to her
      P.vel.multiplyScalar(1 - dt * 1.5);
      mTarget = P.pos.clone().add(new THREE.Vector3(Math.sin(P.yaw + 1.2) * S * 2.2, 0.3, Math.cos(P.yaw + 1.2) * S * 2.2));
      this.mpos.lerp(mTarget, 1 - Math.exp(-0.7 * dt));
      const d = mTarget.clone().sub(this.mpos);
      this.myaw = dampAngle(this.myaw, Math.atan2(P.pos.x - this.mpos.x, P.pos.z - this.mpos.z), 2, dt);
      this.center.copy(P.pos).lerp(this.mpos, 0.5);
      o.pos.lerp(this.center.clone().add(new THREE.Vector3(S * 7, S * 2, S * 5)), 1 - Math.exp(-1 * dt));
      o.look.lerp(this.center, 1 - Math.exp(-2 * dt));
      if (this.t > 4.5 || d.length() < S * 0.4) { this.stage = 'dance'; this.t = 0; this.center.copy(P.pos).lerp(this.mpos, 0.5); this.ang = Math.atan2(P.pos.x - this.center.x, P.pos.z - this.center.z); P.mode = 'locked'; P.lockAnim = 'swim'; G.audio.swell(); }
    } else if (this.stage === 'dance') {
      // circling and rising together toward the light
      const R = S * 1.5;
      const w = 0.85;
      this.ang += w * dt;
      const riseTo = -3.5;
      this.center.y = Math.min(riseTo, this.center.y + dt * 1.25);
      const a1 = this.ang, a2 = this.ang + Math.PI;
      const bob = Math.sin(this.t * 1.4) * 0.3;
      P.pos.set(this.center.x + Math.sin(a1) * R, this.center.y + bob, this.center.z + Math.cos(a1) * R);
      if (!this.ending) this.mpos.set(this.center.x + Math.sin(a2) * R, this.center.y - bob + 0.2, this.center.z + Math.cos(a2) * R);
      const tyaw = a1 + Math.PI / 2, myaw = a2 + Math.PI / 2;
      P.yaw = dampAngle(P.yaw, tyaw, 3, dt); P.aimYaw = P.yaw;
      P.pitch = damp(P.pitch, 0.22, 2, dt);
      P.roll = damp(P.roll, -0.45, 2, dt);
      P.stroke += dt * 0.55; P.amp = 0.8; P.glide = 0.2;
      if (!this.ending) this.myaw = dampAngle(this.myaw, myaw, 3, dt);
      this.mpitch = damp(this.mpitch, 0.22, 2, dt);
      this.mroll = damp(this.mroll, -0.45, 2, dt);
      const ca = this.t * 0.18 + 0.6;
      o.pos.lerp(new THREE.Vector3(this.center.x + Math.sin(ca) * S * 8, this.center.y - S * 1.5, this.center.z + Math.cos(ca) * S * 8), 1 - Math.exp(-1.2 * dt));
      o.look.lerp(this.center.clone().add(new THREE.Vector3(0, S * 0.8, 0)), 1 - Math.exp(-2 * dt));
      o.fov = 54;
      G.godrayBoost = smoothstep(2, 10, this.t) * 1.5;
      this.ringSchool(dt, this.center);
      // (for two: whoever has danced first dances on until the other one has too)
      if (this.t > 13 && !this.ending && G.passage.gate('dance', null, 'still dancing')) this.end();
      // he leaves her as the light takes her, off to one side and into the haze
      if (this.ending) { this.off = (this.off || 0) + dt; const w = this.away; this.mpos.addScaledVector(w, dt * 2.6 * smoothstep(0, 1.2, this.off)); this.myaw = Math.atan2(w.x, w.z); }
    }
    // (while the suitors show themselves the school already draws back into its ring: nothing between her and them)
    if (this.stage !== 'dance') this.ringSchool(dt, P.pos);
    if (this.rival) {
      if (this.leaveT !== undefined) {
        // the one she did not choose turns for open water
        this.leaveT += dt;
        this.ryaw = dampAngle(this.ryaw, Math.atan2(this.rpos.x - P.pos.x, this.rpos.z - P.pos.z), 1.2, dt);
        this.rpos.x += Math.sin(this.ryaw) * dt * 3.2; this.rpos.z += Math.cos(this.ryaw) * dt * 3.2; this.rpos.y -= dt * 0.5;
        if (this.leaveT > 7) { G.cast.home(this.rival); this.rival = null; }
      }
      if (this.rival) {
        this.rph += dt * (this.leaveT !== undefined ? 0.8 : 0.45);
        this.rival.group.position.copy(this.rpos);
        this.rival.group.rotation.set(0, this.ryaw, 0, 'YXZ');
        this.rival.animate(dt, { mode: 'swim', phase: this.rph % 1, amp: 0.8, glide: 0.15, turn: 0, headYaw: 0, headPitch: 0 });
      }
    }
    this.male.group.position.copy(this.mpos);
    this.male.group.rotation.set(-this.mpitch, this.myaw, this.mroll, 'YXZ');
    this.male.animate(dt, { mode: 'swim', phase: this.mph % 1, amp: 0.85, glide: this.stage === 'dance' ? 0.2 : 0.1, turn: 0, headYaw: 0, headPitch: 0 });
  }

  // the school rings around them
  ringSchool(dt, c) {
    for (const a of this.game.crowd.agents) {
      if (!a.active) continue;
      const ang = Math.atan2(a.pos.x - c.x, a.pos.z - c.z) + dt * 0.25;
      const rr = 20 + (a.i % 5) * 3;
      const tgt = new THREE.Vector3(c.x + Math.sin(ang) * rr, c.y - 4 + (a.i % 7) * 1.2, c.z + Math.cos(ang) * rr);
      const nv = tgt.sub(a.pos);
      a.vel.lerp(nv.multiplyScalar(0.8), 1 - Math.exp(-1.5 * dt));
      a.pos.addScaledVector(a.vel, dt);
      a.yaw = dampAngle(a.yaw, Math.atan2(a.vel.x, a.vel.z), 3, dt);
      a.pitch = damp(a.pitch, 0, 2, dt);
      a.phase += dt * 0.5;
    }
  }

  choose(pick) {
    this.game.ui.setObjective(''); // (she has chosen: the goal has nothing more to say)
    const G = this.game;
    G.stats.sire = pick;
    if (pick === 'strong') {
      // the big one stays: swap who is "the male" for the rest of the scene
      [this.male, this.rival] = [this.rival, this.male];
      const p = this.mpos; this.mpos = this.rpos; this.rpos = p;
      const y = this.myaw; this.myaw = this.ryaw; this.ryaw = y;
    }
    this.msize = this.sizes[pick];
    this.leaveT = 0;
    for (const e of this.tags) e.remove();
    this.tags = [];
    G.ui.prompt('');
    G.ui.toast(pick === 'strong' ? 'The big old male. Her daughters will be hard to hold' : 'The swift young male. Her daughters will be quick', 'good');
    G.audio.chirp();
    this.stage = 'approach';
    this.t = 0;
  }

  // (the rest is the way home: flow/passage.js, eggs)
  end() {
    const G = this.game, P = G.player;
    this.ending = true; this.away = this.mpos.clone().sub(P.pos).setY(0.4).normalize();
    G.audio.chime();
    P.eggs = true;
    P.model.setGlow(0.45);
    G.goto(6);
  }

  exit() {
    const G = this.game;
    if (G.rig.override === this.lens) G.rig.override = null;
    G.player.lockAnim = null; G.godrayBoost = 0;
    G.crowd.clear();
    for (const e of this.tags || []) e.remove();
    G.cast.home(this.rival); G.cast.home(this.male);
    if (!G.stats.sire) G.stats.sire = 'swift';
    G.ui.prompt('');
  }
}
