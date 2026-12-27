// Chapter id 1, The Run to the Sea: the beach.
import * as THREE from 'three';
import { Chapter, updateRunner, spawnSibling } from './base.js';
import { groundHeight, WORLD } from '../world/terrain.js';
import { surfaceHeight, swashFront } from '../world/water.js';
import { rand, clamp, smoothstep, TAU } from '../core/util.js';
import { TUNE } from '../tuning.js';
import { GRAB } from '../play/grab.js';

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
    P.bounds = { minX: -42, maxX: 42, minZ: -4, maxZ: 64 };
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
    }
    G.later(2.5, () => { G.stats.siblingsTotal = Math.max(G.stats.siblingsTotal || 0, G.crowd.activeCount); });
    G.hud({ meters: 'stamina', growth: false, diet: false });
    G.ui.setObjective(G.begins.T.goal);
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
    const P = this.game.player; if (this.gone || this.grab || this.caughtLock || (this.waited && !this.goNow)) return null;
    return { key: this.peace ? 'peace' : 'run', at: { x: P.pos.x, z: -4 }, label: 'The sea', step: this.peace ? 1 : 2, after: this.peace ? 50 : 14, say: this.peace ? 'Shells lie along the wash<br>Crawl into the waves to swim out' : 'Hold <b>W</b> to crawl, turn with the <b>mouse</b><br>The compass points to the sea' };
  }

  // every hatchling on the sand: the players (local first) and the clutch
  buildTargets() {
    const G = this.game;
    const T = [];
    for (const P of G.players) {
      const local = P === G.player;
      T.push({ pos: P.pos, vel: P.vel, isPlayer: true, player: P, alive: () => this.ready && !this.peace && P.mode === 'land' && !(local && (this.caughtLock || this.grab)), invuln: () => P.invuln > 0 });
    }
    for (const a of G.crowd.agents) {
      if (a.active && (a.state === 'run')) T.push({ pos: a.pos, vel: a.vel, agent: a, alive: () => a.active && a.state === 'run' });
    }
    return T;
  }

  update(dt) {
    super.update(dt);
    const G = this.game, P = G.player;
    for (const a of G.crowd.agents) if (a.active) updateRunner(a, dt, G.time, G.obstacles);
    // The last of the clutch is in the water: nothing hunts her any more, and the beach is hers for as long as she likes
    if (!this.peace && this.t > 12 && !this.grab && !G.crowd.agents.some((a) => a.active && (a.state === 'run' || a.state === 'emerge'))) {
      this.peace = true;
      G.ui.setObjective('The beach is yours. Look for shells, or swim out when you are ready');
      G.ui.tips('');
    }
    if (this.waitP && G.time - this.waitP > 2.5) { this.waitP = 0; G.ui.prompt(''); }
    const targets = this.buildTargets();
    if (this.gone) return;
    // the gulls wake while she is on her way
    G.beachLife.gullsOn = this.t > TUNE.gull.from;
    G.beachLife.update(dt, G.time, targets, {
      onCatch: (t, by) => {
        if (t.isPlayer) { if (t.player === P) this.grabbed(by, t); }
        else if (t.agent) { t.agent.state = 'taken'; G.stats.siblingsLost++; this.lost(t.agent, by); }
      },
      onTelegraph: (t, by) => {
        if (!t.isPlayer || t.player !== P) return;
        const first = !this.warned; this.warned = true;
        G.ui.toast(by === 'gull' ? 'Gull! Get off its shadow' : first ? 'A ghost crab! Go around it' : 'Crab!', 'bad');
      },
      onMiss: (t, by, d) => { if (t.isPlayer && t.player === P) this.dodged(by, d); },
      onScene: (kind, pos, h) => this.antics(kind, pos, h),
      onGullCry: (p) => G.audio.gull(clamp(1.2 - p.distanceTo(P.pos) / 40, 0.2, 1)),
      onCrab: () => G.audio.crab(),
    });
    // (while something is after her, and a moment longer to see how it ended, the lens gives her room)
    if (G.beachLife.after(P) || this.grab) this.waryT = 1.7; else this.waryT = Math.max(0, (this.waryT || 0) - dt);
    G.rig.wary = this.grab && this.grab.by === 'gull' ? 2.6 : this.waryT > 0 ? 1 : 0; // (a gull with its wings out needs a lot of room)
    // the clutch: how many are still running with her
    this.countT = (this.countT || 0) - dt;
    if (this.countT <= 0) {
      this.countT = 0.5;
      const total = G.stats.siblingsTotal || 0;
      if (total) {
        const still = G.crowd.agents.filter((a) => a.active && (a.state === 'run' || a.state === 'emerge' || a.state === 'swim')).length;
        const safe = G.crowd.agents.filter((a) => a.data && a.data.reached).length;
        G.ui.setShells(`Siblings  ${Math.max(still, safe)} of ${total}`);
      }
    }
    this.updateGrab(dt);
    // porch lights on Casey Key pull hatchlings inland, until neighbors switch them off
    if (this.ready) {
      const offAt = [12, 26];
      if (this.lightsOff < 2 && this.t > offAt[this.lightsOff]) {
        const l = G.beach.lures.find((x) => x.on);
        if (l) { G.beach.setLure(l, false); G.ui.toast('A neighbor saw the hatchlings and switched off the porch light', 'good'); }
        this.lightsOff++;
      }
      for (const l of G.beach.lures) {
        if (!l.on) continue;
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
      if (P.pos.z < cz && this.checkpoint.z > cz + 1) { this.checkpoint.set(P.pos.x, 0, cz + 1); if (cz === 28) G.ui.toast('Halfway there. Keep going!', 'good'); }
    }
    // the swash: waves run up the sand over her, then drag her back toward the Gulf
    const wd = surfaceHeight(P.pos.x, P.pos.z, G.time) - groundHeight(P.pos.x, P.pos.z);
    if (wd > 0.02 && P.mode === 'land' && !this.grab) {
      const sw = swashFront(P.pos.x, G.time);
      const k = Math.min(1, wd / 0.1);
      // (looking for shells along the wash she is rocked, not carried off: the sea takes her when she heads for it)
      const out = !this.peace || P.vel.z < -0.2;
      P.landDrift.z += (sw.up ? 1.4 : out ? -2.4 : -1.1) * k;
      P.roll = Math.sin(G.time * 9) * 0.12 * k;
      if (Math.random() < dt * 8 * k) G.particles.splash.spawn(P.pos.x + rand(-0.2, 0.2), P.pos.y + 0.05, P.pos.z + rand(-0.2, 0.2), rand(-0.4, 0.4), rand(0.6, 1.2), rand(-0.4, 0.4), 0.5, rand(0.02, 0.05));
      if (!this.wetToast && !this.peace) { this.wetToast = true; G.ui.toast('A wave washes over you. Let it carry you out!', 'good'); G.audio.splash(0.3); }
    }
    // the sea draws her in once the water is deep enough to swim
    if (((wd > P.size * 0.3 && P.pos.z < 1.5 && (!this.peace || P.vel.z < -0.12)) || P.pos.z < -3) && !this.caughtLock) {
      if (this.waitFor()) return;
      G.splashAt(P.pos, 2);
      G.audio.splash(0.45);
      G.particles.bubbles.burst(P.pos, 14, 0.8, 1.2, 0.03);
      G.stats.siblingsSaved = G.crowd.agents.filter((a) => a.data.reached || (a.active && a.state === 'run')).length;
      this.gone = true;
      G.goto(2);
    }
  }

  // Two of them: the first one at the water waits in the wash until the other one is down there too. After a while she may
  // decide for both
  waitFor() {
    const G = this.game, P = G.player, O = G.coop.on ? G.coop.partner : null;
    if (!O || O.mode !== 'land' || O.pos.z < 7 || this.goNow) return false;
    P.landDrift.z += 2.6; if (P.pos.z < -2.4) P.pos.z = -2.4;
    if (!this.waited) { this.waited = true; this.waitFrom = G.time; G.net.event('wash', {}); G.ui.toast(`${O.name} is still on the beach. The sea waits for you both`, 'good'); }
    if (G.time - this.waitFrom > 12) {
      G.ui.prompt('Press E to swim out together now'); this.waitP = G.time;
      if (G.input.tap('KeyE')) { G.ui.prompt(''); this.goNow = true; }
    }
    return !this.goNow;
  }

  exit() {
    const P = this.game.player;
    // (leaving mid-grab, as when a partner leads on: nothing is left holding her)
    if (this.grab) { this.game.beachLife.release(this.grab.target); this.grab = null; P.control = true; P.roll = 0; this.game.ui.hold(null); }
    P.grabbed = false; P.aloft = 0; this.game.rig.wary = 0; document.body.classList.toggle('held', false);
    this.game.beachLife.setVisible(false);
    P.bounds = null;
  }
}

Object.assign(Run.prototype, GRAB);
