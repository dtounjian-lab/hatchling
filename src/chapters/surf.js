// Chapter id 2, Breaking the Surf: the first swim.
import * as THREE from 'three';
import { Chapter, spawnSibling } from './base.js';
import { WORLD, bedY } from '../world/terrain.js';
import { surfaceHeight, surfEnvelope, surfPhase } from '../world/water.js';
import { beachInSight } from '../world/sight.js';
import { rand, clamp, smoothstep } from '../core/util.js';
import { TUNE } from '../tuning.js';
import { GRAB } from '../play/grab.js';
import { STRAND, PLACE, OUT } from './strand.js';

// (past the last breaker the words change and the compass comes up: she was five deep in still water and was told to swim out past the waves.
// It leads round the tall stones of the cove, which stand right off the end of the moon's path)
const ON = 'Swim on, out to the reef', BOTH = 'The open sea waits for you both', EAST = -32;
const _w = new THREE.Vector3();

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
    else if (z > WORLD.ripStart) { const goal = z > 1.5 && !G.parts.comb.sea ? G.begins.T.goal : OUT; if (this.aimText !== goal) this.aim(goal); } // (she has turned back out of it, home to the beach. Or this part began because the other one swims, and she herself still has the whole beach before her)
    // (the tall stones of the cove stand in the west of it, from the end of this water on: it narrows toward them, and leads her by)
    if (P.bounds) P.bounds.minX = -60 + 18 * smoothstep(-26, -74, z);
    if (z < WORLD.ripStart) {
      const Q = G.passage.holds('out'); // (the open sea is for both: the needle goes back to the other one, and does not point on through the end of these waters)
      if (Q ? this.aimText !== BOTH : this.aimText === BOTH || (!this.ripWarned && this.aimText !== ON)) this.aim(Q ? BOTH : ON);
      G.parts.way.offer('out', { key: Q ? 1 : 0, pos: Q ? Q.pos : _w.set(Math.max(P.pos.x, EAST), P.pos.y, -92), label: Q ? Q.name : 'Open water', rank: 0.6, patience: 1e9 });
    } else if (z > WORLD.ripStart + 6) G.parts.way.drop('out');
    if (z < -84 && !this.revealing) this.startReveal();
  }

  // Straight out, or as near to that as there is open water for as long as the film and the way into the next part of her life take; and up over what
  // lies low before her, if that is the shorter way round. Says how steeply (her heading is this.course)
  openWay() {
    const P = this.game.player, S = this.game.solids; let rise = 0.35, most = 3; this.course = Math.PI; if (!S || !S.ready) return -0.1; // (rock on every side: up)
    for (let i = 0; i <= 18; i++) for (const up of [-0.1, 0.35]) {
      const a = (i & 1 ? 1 : -1) * Math.ceil(i / 2) * 0.17, yaw = Math.PI + a; let d = 0;
      for (; d < 28; d += 1.4) {
        const x = P.pos.x + Math.sin(yaw) * (d + 1), z = P.pos.z + Math.cos(yaw) * (d + 1), y = Math.min(-1, Math.max(P.pos.y + (d + 1) * up, bedY(x, z) + 1.2));
        if (S.room(S.gather(S.sight, x, y, z, 2.5), x, y, z) < Math.min(1.4, d * 0.3)) break; // (right beside a rock already: as long as it leads away)
      }
      const good = d - Math.abs(a) * 4 - (up > 0 ? 2 : 0); if (good > most) { most = good; this.course = yaw; rise = up; }
    }
    return rise;
  }

  next() { return this.revealing || this.grab ? null : this.game.parts.comb.next() || { key: 'out', at: { x: this.game.player.pos.x, z: -92 }, label: 'Open water', step: 3, after: 16, say: '<b>W</b> swim, <b>Shift</b> dash<br><b>C</b> dive under the waves<br>The compass points out to sea' }; }

  startReveal() {
    const G = this.game, P = G.player;
    this.revealing = true;
    this.rt = 0;
    P.control = false;
    P.auto = { forward: true, back: false, left: false, right: false, rise: false, dive: false, dash: false, sprint: false };
    P.aimPitch = -0.12;
    this.aim('Through the waves. The open sea lies before her'); // (four seconds with no word at all looked as if the keys had died)
    G.ui.tips(''); G.parts.way.drop('out');
    G.audio.swell();
    G.dawn = null;
    this.rise = this.openWay(); this.under = !!G.rig.lensUnder;
    G.rig.override = { pos: P.pos.clone(), look: P.pos.clone(), fov: 66, follow: 1.0, lambda: 1.2 };
  }

  reveal(dt) {
    const G = this.game, P = G.player;
    this.rt += dt;
    const k = smoothstep(0, 7, this.rt);
    G.audio.intensity = 0.4 + k * 0.5;
    P.aimYaw = this.course; P.aimPitch = P.pos.y > -1.6 ? -0.1 : Math.max(this.rise, P.pos.y < bedY(P.pos.x, P.pos.z) + 1.4 ? 0.12 : -0.1);
    const o = G.rig.override, c = this.course - Math.PI;
    const orbit = c - 0.9 + k * 1.3, far = 14 + k * 12;
    o.pos.set(P.pos.x + Math.sin(orbit) * (4 + k * 7), P.pos.y + 1 + k * 3, P.pos.z + Math.cos(orbit) * (4 + k * 7));
    if (this.under) o.pos.y = Math.min(o.pos.y, -0.7);
    // (nothing between the two of them, and nothing for the lens to stand in)
    o.pos.lerpVectors(P.pos, o.pos, G.rig.free(P.pos, _w.copy(o.pos), false, P.size));
    o.look.set(P.pos.x + Math.sin(this.course) * far, P.pos.y - 2 - k * 3, P.pos.z + Math.cos(this.course) * far);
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
