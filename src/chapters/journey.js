// Chapter id 6, The Journey Home.
import * as THREE from 'three';
import { Chapter } from './base.js';
import { groundHeight, WORLD, ZONES } from '../world/terrain.js';
import { rand } from '../core/util.js';
import { TUNE } from '../tuning.js';

// ============================================================== VII The Journey Home
export const LANES = [{ z: -600, count: 2 }, { z: -470, count: 2 }, { z: -340, count: 2 }, { z: -210, count: 2 }];
export const NETS = [{ x: 0, z: -535, w: 110, h: 13 }, { x: 40, z: -405, w: 90, h: 8.5 }, { x: -30, z: -310, w: 100, h: 7 }] /* (five units of water under each, or "dive under nets" is a lie: two of them hung down to the sand) */ /* [reef] (the last was at -275 and hung like a curtain before the arch) */;

const HOME_LINE = 'Swim home to Casey Key, the beach where you were born', RID = "a young Kemp's Ridley";
const FATE = { waiting: 0, seen: 0, free: 1, gone: 2 }, TEARS = 8; // (how far it is with the one in the net, for both; how many pulls tear it open)

export class Journey extends Chapter {
  static meta = { title: 'The Journey Home', sub: 'The earth itself remembers the way back to Casey Key', mood: 'journey' };

  enter() {
    const G = this.game, P = G.player;
    this.ready = false;
    this.startZ = -700;
    {
      G.setLight('journey');
      G.setSky('dusk');
      P.growth = 1;
      P.eggs = true;
      P.model.setGlow(0.45);
      P.visible = true;
      P.lockAnim = null;
      P.placeAt(new THREE.Vector3(WORLD.nest.x, -14, this.startZ), 0, 'swim');
      P.control = true;
      P.health = P.maxHealth;
      P.breath = 1;
      P.bounds = { minX: -200, maxX: 200, minZ: -740, maxZ: 8 };
      G.crowd.clear();
      G.sys.food = true; G.sys.shells = 'sea'; G.sys.sharks = true; G.sys.currents = true;
      G.boats.setVisible(true);
      G.nets.setVisible(true);
      G.rig.override = null;
      G.rig.snap(P);
      G.hud({ meters: true, growth: false, diet: true });
      G.ui.setObjective(HOME_LINE);
      G.ui.tips('Follow the shimmer and the compass<br>Dive under boats and nets<br>Red glow means a boat is coming');
      setTimeout(() => G.ui.tips(''), 15000);
      G.atmos.sunset = true;
      // a young Kemp's Ridley caught in a ghost net, waiting for help
      this.rescue = { state: 'waiting', taps: 0, t: 0, by: 0 }; // (by: who has pulled at it, 1 this one, 2 the other)
      const R = this.rescue;
      R.pos = new THREE.Vector3(WORLD.nest.x - 12, -9, -505);
      R.model = G.cast.ridley(); R.net = G.cast.rescueNet(); // (made behind the title: flow/cast.js)
      R.model.group.position.copy(R.pos); R.net.mesh.position.copy(R.pos);
      this.checkpoint = P.pos.clone();
      this.netTaps = 0;
      this.shimmerT = 0;
      this.ready = true;
      G.showCard(Journey.meta);
    }
  }

  update(dt) {
    super.update(dt);
    if (!this.ready) return;
    const G = this.game, P = G.player, I = G.input;
    // compass
    this.updateRescue(dt);
    const R = this.rescue, help = R.state === 'seen' && !R.left, Q = this.waits(), to = help ? R.pos : Q ? Q.pos : { x: WORLD.nest.x, z: WORLD.nest.z }, L = this.across(to), say = L ? L.label : help ? 'Help' : Q ? Q.name : 'Home';
    G.parts.way.offer('home', { key: say, label: say, pos: L ? L.pos : to, under: !!L || help, rank: 0, patience: 1e9 }); // (under: above and below are said at once, not only right over it)
    // warn when a boat is bearing down on her lane
    let warnSide = 0;
    if (P.pos.y > -7) {
      for (const b of G.boats.boats) {
        const dx = b.x - P.pos.x;
        if (Math.abs(b.lane - P.pos.z) < 22 && Math.abs(dx) < 110 && Math.sign(-dx) === b.dir) {
          const rightX = -Math.cos(P.yaw), rightZ = Math.sin(P.yaw);
          warnSide = Math.sign(dx * rightX + (b.lane - P.pos.z) * rightZ) || 1;
          if (!b.warned) { b.warned = true; G.ui.toast('Boat coming. Dive!', 'bad'); }
        } else if (Math.abs(dx) > 140) b.warned = false;
      }
    }
    G.ui.warn(warnSide);
    // magnetic shimmer leading home
    this.shimmerT -= dt;
    if (this.shimmerT <= 0) {
      this.shimmerT = 0.05;
      const q = L ? L.pos : Q ? Q.pos : WORLD.nest, dir = new THREE.Vector3(q.x - P.pos.x, L && L.pos.y !== undefined ? L.pos.y - P.pos.y : 0, q.z - P.pos.z).normalize();
      const p = P.pos.clone().addScaledVector(dir, P.size * rand(2, 9)).add(new THREE.Vector3(rand(-1.5, 1.5), rand(-1, 1.5), rand(-1.5, 1.5)));
      G.particles.glow.spawn(p.x, Math.min(-0.3, p.y), p.z, dir.x * 3, dir.y * 3 + rand(-0.2, 0.2), dir.z * 3, 1.6, rand(0.07, 0.13), new THREE.Color(1.0, 0.82, 0.5));
    }
    // checkpoints at each lane cleared
    for (const L of LANES) if (P.pos.z > L.z + 25 && this.checkpoint.z < L.z + 25) { this.checkpoint.set(P.pos.x, Math.min(P.pos.y, -6), L.z + 25); }
    // boats
    const B = G.boats.update(dt, G.time, P, G.particles);
    G.engineLevel = B.drone;
    G.enginePitch = B.pitch;
    if (B.damage > 0 && P.invuln <= 0) {
      P.hurt(B.damage, new THREE.Vector3(P.pos.x, P.pos.y + 3, P.pos.z), 'propeller');
      G.rig.shake(0.6);
      G.ui.toast('Propeller strike!', 'bad');
      G.particles.bubbles.burst(P.pos, 40, 3, 1.5, 0.12);
      G.stats.boatHits++;
    }
    if (B.hullHit) { P.vel.y -= 20 * dt; P.ext.y -= 10; }
    // nets
    // (one that has just let her go, or out of which she is helping the other one, does not take her again before she has swum clear of it)
    const net = G.nets.update(dt, G.time, P), O = G.coop.here ? G.coop.partner : null, F = this.freeOf;
    if (net && O && O.entangled && Math.abs(O.pos.z - net.z) < 4 && O.pos.distanceTo(P.pos) < 30) this.freeOf = net;
    else if (F && !P.entangled && (Math.abs(P.pos.z - F.z) > TUNE.nets.clear || Math.abs(P.pos.x - F.x) > F.w / 2 + TUNE.nets.clear)) this.freeOf = null;
    if (net && net !== this.freeOf && !P.entangled && P.alive && P.invuln <= 0) {
      P.entangled = net;
      this.netTaps = 0; G.parts.tangle.tear = 0;
      this.netSide = Math.sign(P.pos.z - net.z) || -1;
      G.ui.toast('Tangled in a net!', 'bad');
      G.audio.hurt();
      G.stats.nets++;
    }
    if (P.entangled && !P.alive) { P.entangled = null; G.ui.prompt(''); } // (she is lost: nobody is asked to tap any more)
    if (P.entangled) {
      G.ui.prompt('Tap Space to break free');
      P.health -= 5 * dt;
      if (P.health <= 0 && P.alive) { P.health = 0; P.alive = false; G.onPlayerHurt(0); }
      const freed = G.coop.takeRescue();
      if (I.action || freed) {
        this.netTaps += freed ? 8 : 1; G.parts.tangle.tear = this.netTaps / 8; G.parts.tangle.tug();
        G.rig.shake(0.12);
        G.particles.bubbles.burst(P.pos, 6, 1.5, 0.8, 0.08);
        G.audio.dig();
        if (this.netTaps >= 8) {
          const n = P.entangled;
          P.entangled = null; this.freeOf = n;
          P.invuln = 2.2;
          P.pos.z = n.z + this.netSide * (P.size * 0.6 + 1.2);
          P.vel.set(0, -2, this.netSide * 3);
          G.ui.prompt('');
          G.ui.toast('Free', 'good');
        }
      }
    }
    // (for two: the beach is there for both of them. Whoever comes first swims about in front of it until the other one is near)
    // (she gets as far as the breakers: riding them in belongs to the night, chapters/surfIn.js)
    if (P.pos.z > -150 && !this.doneFlag) G.passage.arm('foam');
    if (P.pos.z > -96 && !this.doneFlag) {
      if (G.passage.gate('home', (Q) => Q.pos.z > -150, 'still on her way home', false, 'go ashore alone')) { this.doneFlag = true; G.parts.way.drop('home'); G.goto(7); }
      else { P.bounds.maxZ = -93; if (!this.held) { this.held = true; G.ui.setObjective(`The beach waits for you both. Wait here, or swim back to ${G.passage.mate.name}`); } } // (short of the shallows: on their very edge the name of the place went to and fro)
    } else if (this.held) G.passage.unGate('home');
  }

  // The other one, while the beach waits for her too: the needle leads back to her until they are together. (It went on pointing home, and home was a wall)
  waits() {
    const G = this.game, Q = this.held && G.passage.mate; if (!this.held) return null;
    if (!Q || G.passage.mateCh !== 6 || Q.pos.distanceTo(G.player.pos) < 30 || Q.pos.z > -150) { this.held = false; G.ui.setObjective(HOME_LINE); return null; }
    return Q;
  }

  // The standing net that hangs across her way to a place, if she is coming up to one: under it, or round its end where that is close by. (The needle and the
  // shimmer went straight on, and so into every one of them)
  across(to) {
    const T = TUNE.nets, P = this.game.player, p = P.pos, s = Math.sign(to.z - p.z) || 1; let N = null;
    for (const n of NETS) { const d = (n.z - p.z) * s; if (d > -P.size * 0.5 - 1 && d < (N ? (N.z - p.z) * s : T.see) && (to.z - n.z) * s > 0) N = n; }
    const x = N && p.x + (to.x - p.x) * Math.min(1, Math.max(0, (N.z - p.z) / (to.z - p.z))), half = N && N.w / 2 + P.size * 0.5 + 1;
    if (!N || Math.abs(x - N.x) > half) { this.net = null; return null; }
    if (!this.net || this.net.N !== N) { const end = N.x + Math.sign(x - N.x || 1) * (half + 3); this.net = { N, end, round: Math.abs(end - p.x) < T.round }; }
    const z = N.z + s * (P.size * 0.5 + 2), y = -N.h - T.deep;
    return this.net.round ? { label: 'Round the net', pos: { x: this.net.end, z } } : { label: 'Under the net', pos: { x, y: p.y < y + T.deep / 2 ? Math.min(y, p.y) : y, z } };
  }

  // (seen and left alone: after a while the way home is hers again)
  letBe(dt, d) { if (this.nearD === undefined || d < this.nearD - 5) { this.nearD = d; this.nearT = 0; } else this.nearT += dt; return d > 25 && this.nearT > 45; }

  next() {
    const G = this.game, P = G.player, R = this.rescue; if (!this.ready || this.doneFlag || P.entangled) return null;
    if (R.state === 'seen' && !R.left) return { key: 'help', at: R.pos, prog: R.taps / 8, after: 35, say: 'Swim close and tap <b>Space</b><br>to tear the net' };
    if (this.held) return null; // (she is there, and has been told what she can do)
    return { key: 'home', at: { x: WORLD.nest.x, z: WORLD.nest.z }, step: 6, after: 40, say: 'Keep the needle pointing up<br>and swim home with <b>W</b>' };
  }

  updateRescue(dt) {
    const G = this.game, P = G.player, R = this.rescue;
    if (!R || R.state === 'gone') return;
    R.t += dt;
    R.net.light(G, R.pos.y);
    const d = P.pos.distanceTo(R.pos);
    if (R.state === 'waiting' || R.state === 'seen') {
      // struggling in the net
      R.model.group.rotation.set(Math.sin(R.t * 3) * 0.3, R.t * 0.4, Math.sin(R.t * 4) * 0.4);
      R.model.animate(dt, { mode: 'swim', phase: (R.t * 2.2) % 1, amp: 1, glide: 0, turn: 0 });
      R.net.pose(dt, { on: R.model.group, tear: R.taps / 8 });
      if (R.state === 'waiting' && d < 80) {
        R.state = 'seen';
        G.ui.banner('Caught in a ghost net', 'A young Kemp\'s Ridley is trapped. Swim over and tear her free');
        G.ui.setObjective('Free the trapped turtle');
      }
      // (she may swim on: then the way home is hers again, and not an arrow behind her all the way to the beach)
      const left = R.state === 'seen' && (R.left ? d > 55 : (P.pos.z > R.pos.z + 70 || d > 125 || this.letBe(dt, d)));
      if (left !== !!R.left) { R.left = left; G.ui.setObjective(left ? HOME_LINE : 'Free the trapped turtle'); }
      const by = d < P.size * 2.2 + 4.5; G.sys.currents = !(d < 26 && !left); // (no river carries her past the one she wants to help)
      if (by) {
        P.vel.multiplyScalar(Math.exp(-1.4 * dt)); G.ui.prompt('Tap Space to tear the net');
        if (G.input.action) { G.rig.shake(0.1); G.audio.dig(); this.say('tear'); }
      } else if (G.ui.promptText === 'Tap Space to tear the net') G.ui.prompt('');
    } else if (R.state === 'free') {
      // she swims ahead, the way they are both going, and off to one side, while the torn net drifts away (behind her nobody saw it)
      const go = Math.min(1, R.t / 1.2) * 11, way = -0.6 * Math.max(0, Math.min(1, (R.t - 3) / 5)); G.sys.currents = true;
      R.pos.x += Math.sin(way) * go * dt; R.pos.z += Math.cos(way) * go * dt; R.pos.y = Math.max(groundHeight(R.pos.x, R.pos.z) + 1.5, R.pos.y + dt * 0.25);
      R.model.group.rotation.set(-0.04, way, 0);
      R.model.animate(dt, { mode: 'swim', phase: (R.t * 1.4) % 1, amp: 1, glide: 0, turn: 0 });
      R.net.adrift(dt, G); R.net.pose(dt, { size: 2.2, tear: 1 });
      R.net.mat.uniforms.uA.value = Math.max(0, 1 - R.t / 6);
      if (R.t > 13) this.farewell();
    }
    R.model.group.position.copy(R.pos);
  }
  farewell() { const R = this.rescue; R.state = 'gone'; this.game.cast.home(R.model); R.net.mesh.visible = false; }
  loose() { const G = this.game, R = this.rescue; if (R.state === 'seen') G.ui.setObjective(HOME_LINE); R.state = 'free'; R.t = 0; if (G.ui.promptText === 'Tap Space to tear the net') G.ui.prompt(''); G.sys.currents = true; }

  // For two there is one net and one turtle in it: every pull of either one counts, so together they are twice as quick, and free for one is free for both
  hear(k, d, from) {
    const G = this.game, R = this.rescue; if (k !== 'tear' || !R || FATE[R.state]) return;
    R.taps = d.n ? Math.max(R.taps, d.n) : R.taps + 1; R.by |= from === null ? 1 : 2; R.net.tug(); G.particles.bubbles.burst(R.pos, 8, 1.5, 0.8, 0.08);
    if (R.taps < TEARS) return;
    this.loose(); G.audio.chime(); if (R.by & 1) G.stats.rescued = true;
    G.ui.toast(R.by === 1 ? `You freed ${RID}` : R.by === 3 ? `Together you freed ${RID}` : `${G.passage.mate ? G.passage.mate.name : 'Your friend'} freed ${RID}`, 'gold');
  }
  // (and whoever comes later, or again, finds her as she is. It only ever goes forward: what this window knows better it says)
  packLife() { const R = this.rescue, r = Math.round; return R ? [FATE[R.state], R.taps, r(R.t * 100), r(R.pos.x * 10), r(R.pos.y * 10), r(R.pos.z * 10)] : null; }
  applyLife(a, age) {
    const G = this.game, R = this.rescue, f = R && FATE[R.state], t = a[2] / 100 + age; if (!R) return;
    if (!a[0] && (f || R.taps > a[1])) { if (G.time - (this.toldT || -9) > 1) { this.toldT = G.time; G.net.event('life', { c: G.chapterIndex, k: 'tear', n: f ? TEARS : R.taps }); } return; }
    if (!f) R.taps = a[1]; if (f || !a[0]) { if (Math.abs(R.t - t) > 0.3) R.t = t; return; }
    this.loose(); R.t = t; R.pos.set(a[3] / 10, a[4] / 10, a[5] / 10); if (a[0] === 2) this.farewell();
  }

  onDeath() {
    const G = this.game, P = G.player;
    P.entangled = null;
    G.ui.prompt('');
    G.respawnAt(this.checkpoint.clone(), 0);
  }

  exit() {
    const G = this.game;
    G.boats.setVisible(false);
    G.nets.setVisible(false); G.sys.currents = true;
    G.engineLevel = 0;
    G.atmos.sunset = false;
    G.ui.warn(0);
    if (this.rescue && this.rescue.model) { G.cast.home(this.rescue.model); this.rescue.net.mesh.visible = false; }
    G.ui.compass(null);
    G.player.entangled = null;
    G.player.bounds = null;
  }
}

export { ZONES };
