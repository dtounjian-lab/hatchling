// Chapter id 1, The Run to the Sea: the beach.
import * as THREE from 'three';
import { Chapter, spawnSibling, sistersLeft, sistersOut } from './base.js';
import { groundHeight, WORLD } from '../world/terrain.js';
import { rand } from '../core/util.js';
import { TUNE } from '../tuning.js';
import { GRAB } from '../play/grab.js';
import { STRAND } from './strand.js';

const NEST = WORLD.nest;
// ============================================================== II The Run to the Sea
export class Run extends Chapter {
  static meta = { title: 'The Run to the Sea', sub: 'The full moon is going down over the Gulf. Follow it to the water before the gulls wake', mood: 'night' };

  enter() {
    const G = this.game, P = G.player;
    G.begins.sky('run');
    P.mode = 'land';
    P.visible = true;
    P.control = true;
    P.growth = 0;
    P.health = P.maxHealth;
    P.bounds = { minX: -42, maxX: 42, minZ: -24, maxZ: 64 }; // (the sea is part of it: the next part begins out there, by itself)
    if (P.pos.z > 70 || P.pos.z < 30) P.placeAt(new THREE.Vector3(NEST.x, 0, NEST.z - 1.7), Math.PI, 'land');
    P.pos.y = groundHeight(P.pos.x, P.pos.z);
    P.aimYaw = P.yaw = Math.PI;
    P.aimPitch = 0.1;
    G.rig.override = null;
    G.eggs.clear();
    G.beachLife.setVisible(true);
    G.beachLife.reset();
    if (G.landmarks && G.landmarks.stakes) G.landmarks.stakes.visible = true;
    G.sys.shells = 'land';
    this.checkpoint = new THREE.Vector3(NEST.x, 0, NEST.z - 2);
    if (G.crowd.activeCount < 4) {
      for (let i = 0, n = G.stats.clutch || 44; i < n; i++) spawnSibling(G.crowd, G.species, new THREE.Vector3(NEST.x + rand(-1.6, 1.6), 0, NEST.z + rand(-2.2, 1.2)), rand(0, 5));
      G.stats.siblingsTotal = G.crowd.activeCount; // (a new clutch counts from its own number: it said 44 of 39 for a while, 39 being those of the run before)
    }
    G.later(2.5, () => { G.stats.siblingsTotal = Math.max(G.stats.siblingsTotal || 0, G.crowd.activeCount); });
    G.hud({ meters: 'stamina', growth: false, diet: false });
    this.aim(G.begins.T.goal);
    G.ui.tips('<b>W A S D</b> or <b>arrows</b> crawl<br><b>Mouse</b> look around<br><b>Shift</b> scramble');
    G.later(14, () => G.ui.tips(''));
    for (const l of G.beach.lures) G.beach.setLure(l, G.begins.lamps);
    G.stats.lamps = G.begins.lamps;
    this.lureWarned = false;
    this.lightsOff = 0;
    G.showCard({ ...Run.meta, sub: G.begins.runLine() });
    this.caughtLock = false;
    this.ready = false;
    G.later(2.5, () => (this.ready = true));
    this.targets = [];
    this.lastSurf = 0;
  }

  next() {
    const P = this.game.player; if (this.grab || this.caughtLock) return null;
    const find = this.game.parts.comb.next(); if (find) return find; // (she is about the shells, and knows her way out)
    if (P.mode === 'swim') return { key: 'swim', at: { x: P.pos.x, z: Math.min(-20, P.pos.z - 12) }, label: 'Open water', step: 2, after: 14, say: 'Hold <b>W</b> to swim out, <b>Shift</b> dash<br><b>C</b> dive under the waves' }; // (afloat already: nothing about crawling)
    return { key: this.peace ? 'peace' : 'run', at: { x: P.pos.x, z: Math.min(-8, P.pos.z - 8) }, label: 'The sea', step: this.peace ? 1 : 2, after: this.peace ? 50 : 14, say: this.peace ? 'Shells lie along the wash<br>Crawl into the waves to swim out' : 'Hold <b>W</b> to crawl, turn with the <b>mouse</b><br>The compass points to the sea' };
  }

  update(dt) {
    super.update(dt);
    const G = this.game, P = G.player;
    const I = G.input; this.away = I.forward || I.back || I.left || I.right || I.actionHeld ? 0 : (this.away || 0) + dt; // (seconds without a key: strand.js)
    this.clutchGoes(dt);
    this.dawn(dt);
    this.wetOrDry(dt);
    // The last of the clutch is in the water: the beach is hers for as long as she likes (play/beachcomb.js has the words for it)
    if (this.t > 12 && this.calmer()) G.ui.tips('');
    // the gulls wake while she is on her way
    G.beachLife.gullsOn = this.t > TUNE.gull.from;
    this.hunters(dt);
    // the clutch: how many are still running with her
    this.countT = (this.countT || 0) - dt;
    if (this.countT <= 0) {
      this.countT = 0.5;
      const total = G.stats.siblingsTotal || 0;
      if (total) { const left = sistersLeft(G), out = sistersOut(G); G.ui.setShells(`Siblings  ${left} of ${Math.max(total, left)}${out ? `  ·  ${out} in the sea` : ''}`); }
    }
    this.updateGrab(dt);
    // porch lights on Casey Key pull hatchlings inland, until neighbors switch them off
    if (this.ready) {
      const offAt = [12, 26];
      if (this.lightsOff < 2 && this.t > offAt[this.lightsOff]) {
        const l = G.beach.lures.find((x) => x.on);
        if (l) { G.beach.setLure(l, false); if (P.mode === 'land' && P.pos.z > 6 && !G.stats.toldLamp) { G.stats.toldLamp = true; G.ui.toast('A neighbor saw the hatchlings and switched off the porch light', 'good'); } } // (news once in a life)
        this.lightsOff++;
      }
      for (const l of G.beach.lures) {
        // (the lamp is out: whoever went after it sees the sea again, turns round and hurries. They were lost for good a few seconds before the neighbor helped)
        if (!l.on) { for (const a of G.crowd.agents) if (a.active && a.state === 'lured' && a.data.lure === l.pos && !a.puppet) { a.state = 'run'; a.t = 0; a.data.speed = Math.min(2.4, a.data.speed * 1.3); G.stats.siblingsLost--; } continue; }
        const dx = l.pos.x - P.pos.x, dz = l.pos.z - P.pos.z;
        const d = Math.hypot(dx, dz);
        if (P.pos.z > 14 && d < 70) {
          const k = (1 - d / 70) * 0.45;
          P.landDrift.x += (dx / d) * k; P.landDrift.z += (dz / d) * k;
          if (!this.lureWarned && k > 0.25) { this.lureWarned = true; G.ui.toast(`Porch lights pull you inland. ${G.begins.T.turn}`, 'meh'); }
        }
        for (const a of G.crowd.agents) {
          if (!a.active || a.state !== 'run' || a.pos.z < 16 || a.puppet) continue; // [world] (a follower is told who strays)
          if (Math.abs(a.pos.x - l.pos.x) < 22 && Math.random() < dt * 0.03) {
            a.state = 'lured'; a.data.lure = l.pos; G.stats.siblingsLost++;
          }
        }
      }
    }
    for (const cz of [48, 38, 28, 18, 9]) {
      if (P.pos.z < cz && this.checkpoint.z > cz + 1) this.checkpoint.set(P.pos.x, 0, cz + 1);
    }
    if (!this.halfway && P.pos.z < NEST.z / 2) { this.halfway = true; G.ui.toast('Halfway there. Keep going!', 'good'); } // (half of her own way: the five nests lie 40 to 62 from the water)
    // the wash: it lifts her, rocks her and draws her along (player/shore.js). Here only what one hears of it, and sees fly
    const S = P.shore, k = S && S.on && P.mode === 'land' && !this.grab ? Math.min(1, Math.max(0, S.deep - 0.15) * 2.5) : 0;
    if (k > 0.05) {
      if (Math.random() < dt * 9 * k * Math.min(1, Math.abs(S.ground || 0))) G.particles.splash.spawn(P.pos.x + rand(-0.2, 0.2), P.pos.y + 0.05, P.pos.z + rand(-0.2, 0.2), rand(-0.4, 0.4), rand(0.6, 1.2), rand(-0.4, 0.4), 0.5, rand(0.02, 0.05));
      if (!this.wetToast && !this.peace && k > 0.4 && P.pos.z < 14) { this.wetToast = true; G.ui.toast('A wave lifts you. Let it carry you out!', 'good'); G.audio.splash(0.3); }
    }
    // Out among the waves the next part of her life begins. Nothing stops, nothing goes dark, nobody waits for anybody
    if (P.mode === 'swim' && P.pos.z < -14 && !this.caughtLock) {
      G.stats.siblingsSaved = G.crowd.agents.filter((a) => a.data.reached || (a.active && a.state === 'run')).length;
      G.change(2, { soft: true });
    }
  }

  exit(soft) {
    const P = this.game.player;
    if (soft) return; // (she has only swum on: the beach is still there behind her, with everybody on it)
    // (leaving mid-grab, as when a partner leads on: nothing is left holding her)
    if (this.grab) { this.game.beachLife.release(this.grab.target); this.grab = null; P.control = true; P.roll = 0; this.game.ui.hold(null); }
    P.grabbed = false; P.aloft = 0; this.game.rig.wary = 0; document.body.classList.toggle('held', false);
    this.game.beachLife.setVisible(false);
    P.bounds = null;
  }
}

Object.assign(Run.prototype, GRAB, STRAND);
