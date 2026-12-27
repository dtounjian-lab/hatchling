// Chapter id 2, Breaking the Surf: the first swim.
import * as THREE from 'three';
import { Chapter, spawnSibling } from './base.js';
import { WORLD } from '../world/terrain.js';
import { surfaceHeight, surfEnvelope, surfPhase } from '../world/water.js';
import { beachInSight } from '../world/sight.js';
import { rand, clamp, smoothstep } from '../core/util.js';
import { TUNE } from '../tuning.js';
import { GRAB } from '../play/grab.js';
import { STRAND, PLACE, OUT } from './strand.js';

// ============================================================== III Breaking the Surf
export class Surf extends Chapter {
  static meta = { title: 'Breaking the Surf', sub: 'First light breaks over the dunes behind you. The sea pushes back. Push harder', mood: 'night' };

  // soft: she has just swum here, out of the wash. Then nothing is placed, turned or changed that could be seen: not she, not the lens, not
  // the sky, not the siblings beside her. Otherwise (straight into this part) all of it is set up in the dark
  enter(soft) {
    const G = this.game, P = G.player;
    G.atmos.firstSwim = true;
    this.ready = true; this.caughtLock = false; this.aimText = OUT;
    this.lastPh = surfPhase(P.pos.x, P.pos.z, G.time);
    this.ripWarned = false;
    this.revealing = false;
    P.canBreach = true;
    P.bounds = { minX: -60, maxX: 60, minZ: -120, maxZ: 64 };
    this.floated = true; this.wasWet = true;
    if (soft) { G.later(10, () => G.ui.tips('')); return; } // (nor is anything said: she has the waves to think of)
    G.begins.sky('surf'); // (on from the sky she left the beach by)
    P.mode = 'swim';
    P.control = true;
    P.visible = true;
    P.growth = 0;
    if (P.pos.z > -4 || P.pos.z < -16) P.placeAt(new THREE.Vector3(0, 0, -6.5), Math.PI, 'swim');
    P.pos.y = surfaceHeight(P.pos.x, P.pos.z, G.time) - P.size * 0.3;
    P.vel.set(0, 0, -1.5);
    P.aimPitch = -0.05;
    P.breath = 1;
    P.health = P.maxHealth;
    G.hud({ meters: true, growth: false, diet: false });
    this.outward();
    G.showCard({ ...Surf.meta, sub: G.begins.swimLine() });
    // a few siblings swim with you
    for (const a of G.crowd.agents) a.active = false;
    for (let i = 0; i < 6; i++) {
      const a = spawnSibling(G.crowd, G.species, new THREE.Vector3(P.pos.x + PLACE[i][1] * 1.2, -0.3, P.pos.z - PLACE[i][0] * 0.75));
      if (a) { a.state = 'swim'; a.t = rand(0, 3); a.data.place = i; a.yaw = Math.PI + PLACE[i][1] * 0.12; }
    }
  }

  update(dt) {
    super.update(dt);
    const G = this.game, P = G.player;
    beachInSight(G);
    this.clutchGoes(dt);
    if (this.revealing) return this.reveal(dt);
    this.dawn(dt);
    this.wetOrDry(dt);
    this.calmer(); G.beachLife.gullsOn = true;
    this.hunters(dt);
    this.updateGrab(dt);
    const z = P.pos.z;
    const t = G.time;
    // riptide
    if (z < WORLD.ripStart && z > WORLD.ripEnd) {
      const band = smoothstep(WORLD.ripStart, WORLD.ripStart - 6, z) * smoothstep(WORLD.ripEnd, WORLD.ripEnd + 6, z);
      const below = Math.max(0, surfaceHeight(P.pos.x, z, t) - P.pos.y), k2 = Math.exp(-below / 2.4) * band;
      // (it used to push sideways with several times this, and back toward the beach as well)
      const R = TUNE.rip;
      if (k2 > 0.15) this.ripT = (this.ripT || 0) + dt;
      const pull = k2 * (0.25 + 0.75 * Math.exp(-Math.max(0, (this.ripT || 0) - R.tired * 0.4) / R.tired));
      P.ext.x += R.side * pull * (0.8 + 0.2 * Math.sin(t * 1.3));
      P.ext.z -= R.out * pull;
      if (!this.ripWarned && k2 > 0.3) {
        this.ripWarned = true;
        this.aim('A riptide. Just keep swimming out to sea');
        G.ui.toast('Riptide! It sweeps you sideways', 'meh');
      }
      if (Math.random() < 0.6) {
        const p = P.pos.clone().add(new THREE.Vector3(rand(-6, -2), rand(-0.5, 0.6), rand(-3, 3)));
        G.particles.glow.spawn(p.x, Math.min(p.y, -0.1), p.z, rand(6, 9), 0, rand(-0.5, 0.5), 0.9, rand(0.04, 0.08), new THREE.Color(0.55, 0.75, 0.8));
      }
    }
    else if (z > WORLD.ripStart && this.aimText !== OUT) this.aim(OUT); // (she has turned back out of it, home to the beach)
    if (z < -84 && !this.revealing) this.startReveal();
  }

  next() { return this.revealing || this.grab ? null : this.game.parts.comb.next() || { key: 'out', at: { x: this.game.player.pos.x, z: -92 }, label: 'Open water', step: 3, after: 16, say: '<b>W</b> swim, <b>Shift</b> dash<br><b>C</b> dive under the waves<br>The compass points out to sea' }; }

  startReveal() {
    const G = this.game, P = G.player;
    this.revealing = true;
    this.rt = 0;
    P.control = false;
    P.auto = { forward: true, back: false, left: false, right: false, rise: false, dive: false, dash: false, sprint: false };
    P.aimPitch = -0.12;
    this.aim('');
    G.ui.tips('');
    G.audio.swell();
    G.dawn = null;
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
    if (this.grab) { G.beachLife.release(this.grab.target); this.grab = null; G.player.roll = 0; G.ui.hold(null); }
    G.player.grabbed = false; G.player.aloft = 0; G.rig.wary = 0; document.body.classList.toggle('held', false);
    G.beachLife.setVisible(false);
    G.dawn = null;
    G.rig.override = null;
    G.player.control = true;
    for (const a of G.crowd.agents) a.active = false;
    beachInSight(G, true);
    G.atmos.firstSwim = false;
  }
}

Object.assign(Surf.prototype, GRAB, STRAND);
