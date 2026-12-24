// I Hatching, II The Run to the Sea, VIII Nesting.
import * as THREE from 'three';
import { Chapter, updateRunner, spawnSibling } from './base.js';
import { groundHeight, WORLD } from '../world/terrain.js';
import { SITES, clutchOf } from '../lineage.js';
import { surfaceHeight, swashFront } from '../world/water.js';
import { rand, clamp, lerp, smoothstep, damp, mulberry32, TAU } from '../core/util.js';
import { SPECIES } from '../species.js';
import { MOMENT } from '../world/ephemeris.js';

const NEST = WORLD.nest;
const nestY = () => groundHeight(NEST.x, NEST.z);

// ============================================================== I Hatching
// Seen through her own eyes. Sea turtle eggs are soft and leathery: she slits the
// shell with her egg tooth, pushes out into the dark chamber the clutch shares, and
// then climbs with her siblings, all of them digging together, until the roof of
// sand gives way and there is sky.
const CH_R = 0.86; // chamber radius
export class Hatching extends Chapter {
  static meta = { num: 'Chapter I', title: 'Hatching', sub: 'Before dawn on Casey Key, under half a meter of sand, something stirs', mood: 'night' };

  enter() {
    const G = this.game, P = G.player, N = G.nestInterior;
    // 06:18 on the 28th of August: the full moon is low over the Gulf
    G.setTime(MOMENT.hatch);
    G.runTime(MOMENT.runStart - 90e3, 14);
    G.setSky('dawn');
    P.growth = 0;
    P.mode = 'locked';
    P.visible = true;
    P.control = false;
    P.lockAnim = 'swim';
    G.hud({ meters: false, growth: false, diet: false });
    G.ui.setObjective('');
    G.beach.pit.visible = false;
    G.crowd.clear();
    G.eggs.clear();
    // the chamber sits under the nest hollow; its neck reaches almost to the surface
    const top = nestY();
    this.floor = new THREE.Vector3(NEST.x, top - CH_R * (0.62 + 1.45) - 0.12, NEST.z);
    N.place(this.floor, CH_R);
    this.eggR = 0.15;
    // her egg lies near the top of the pile, on the seaward side (a second player's egg lies beside it)
    this.eggPos = this.floor.clone().add(new THREE.Vector3(-0.12, 0.34, -0.2));
    N.placeEgg(this.eggPos, this.eggR, Math.PI);
    N.show(true, true);
    N.setLight(new THREE.Color(0.35, 0.5, 0.95), 0.5, 0);
    // the clutch: a pile of eggs filling the bottom of the flask
    const rnd = mulberry32(G.worldSeed + 11);
    this.sibEggs = [];
    for (let i = 0; i < 46; i++) {
      const a = rnd() * TAU, rr = Math.sqrt(rnd()) * CH_R * 0.82, layer = Math.floor(i / 16);
      const p = new THREE.Vector3(this.floor.x + Math.cos(a) * rr, this.floor.y + 0.1 + layer * 0.17 + rnd() * 0.05, this.floor.z + Math.sin(a) * rr);
      if (p.distanceTo(this.eggPos) < 0.32) continue;
      this.sibEggs.push(G.eggs.add(p, 0.125 + rnd() * 0.02));
    }
    G.eggs.sync(0);
    G.atmos.interior = 1;
    G.lookFree = false;
    this.viewWas = G.rig.view;
    G.rig.view = 'first';
    G.rig.noClip = true;
    G.rig.override = null;
    P.placeAt(this.eggPos.clone().add(new THREE.Vector3(0, -0.035, 0.03)), Math.PI, 'locked');
    P.pitch = 0.62; P.aimPitch = 0.62;
    P.displayScale = 0.6;
    G.rig.snap(P);
    this.stage = 'dark';
    this.taps = 0; this.push = 0; this.prog = 0; this.wob = 0; this.pulse = 0; this.climbers = [];
    G.audio.intensity = 0.3;
    G.ui.fade(1, 0);
    (async () => {
      G.showCard(Hatching.meta);
      await G.sleep(1.2);
      G.ui.fade(0, 2600);
      await G.sleep(2.4);
      if (this.stage !== 'dark') return;
      this.stage = 'pip';
      G.ui.setObjective(`Cut your way out of the egg, ${G.turtleName || 'little one'}`);
      G.ui.prompt('Tap Space');
    })();
  }

  update(dt) {
    super.update(dt);
    const G = this.game, P = G.player, I = G.input, N = G.nestInterior, EU = N.eggU;
    G.eggs.sync(G.time);
    for (const e of G.eggs.list) e.wob = Math.max(0, e.wob - dt * 3);
    this.wob = Math.max(0, this.wob - dt * 2.5);
    this.pulse = Math.max(0, this.pulse - dt * 1.4);
    EU.uWob.value = this.wob; EU.uPulse.value = this.pulse;
    const inEgg = this.stage === 'dark' || this.stage === 'pip' || this.stage === 'push';

    // ---- inside the egg: curled up, head toward the tear
    if (inEgg) {
      const thrust = this.wob * 0.02 + this.push * 0.2;
      P.pos.copy(this.eggPos).add(new THREE.Vector3(0, -0.035 + thrust * 0.75, 0.03 - thrust));
      P.yaw = Math.PI + Math.sin(G.time * 7) * 0.05 * this.wob;
      P.pitch = 0.62 - this.push * 0.3;
      P.aimYaw = Math.PI + Math.sin(G.time * 0.6) * 0.06;
      P.aimPitch = 0.62 + Math.sin(G.time * 0.43) * 0.04 - this.push * 0.25;
      P.roll = Math.sin(G.time * 9) * 0.1 * this.wob;
      P.displayScale = 0.6 + 0.4 * this.push;
      P.stroke += dt * (0.25 + this.wob * 2.2 + this.push * 1.6);
      P.amp = 0.2 + 0.8 * Math.max(this.wob, this.push > 0.02 ? 0.8 : 0);
      P.glide = 0.5 * (1 - this.wob);
    }
    if (this.stage === 'pip' && I.action) {
      this.taps++;
      this.wob = 1; this.pulse = 1;
      G.audio.dig();
      if (this.taps % 2) G.audio.chirp();
      G.rig.shake(0.01);
      if (this.taps === 3) G.ui.setObjective('Almost through. Keep cutting');
      if (this.taps >= 6) {
        this.stage = 'push';
        G.ui.setObjective('Push free of the shell');
        G.ui.prompt('Hold Space to push');
      }
    }
    EU.uCrack.value += (Math.min(1, this.taps / 6) - EU.uCrack.value) * Math.min(1, dt * 7);
    if (this.stage === 'push') {
      const held = I.actionHeld;
      this.push = clamp(this.push + (held ? dt / 2.4 : -dt / 5), 0, 1);
      if (held) { this.wob = Math.max(this.wob, 0.45); this.pulse = Math.max(this.pulse, 0.6); if (Math.random() < dt * 5) G.audio.dig(); }
      G.ui.hold(this.push);
      if (this.push >= 1) this.toChamber();
    }
    EU.uOpen.value = smoothstep(0.0, 0.75, this.push);
    EU.uDent.value = smoothstep(0.5, 1.0, this.push);

    // ---- the chamber: climb with the clutch
    if (this.stage === 'chamber' || this.stage === 'breach') {
      const held = this.stage === 'chamber' && (I.forward || I.actionHeld);
      const was = this.prog;
      if (held) this.prog = Math.min(1, this.prog + dt / 7);
      const k = this.prog;
      // she starts on the pile and ends at the lip of the hole
      const y0 = this.eggPos.y + 0.05, y1 = N.roofY - 0.08;
      const ty = lerp(y0, y1, smoothstep(0.0, 1.0, k));
      P.pos.y = damp(P.pos.y, ty, 5, dt);
      const drift = Math.sin(G.time * 1.3) * 0.03;
      P.pos.x = damp(P.pos.x, this.floor.x - 0.1 * (1 - k) + drift, 3, dt);
      P.pos.z = damp(P.pos.z, this.floor.z - 0.2 * (1 - k), 3, dt);
      P.yaw = damp(P.yaw, Math.PI, 2, dt);
      P.pitch = damp(P.pitch, held ? 1.2 : 0.85, 4, dt);
      P.displayScale = 1;
      P.stroke += dt * (held ? 1.9 : 0.35);
      P.amp = damp(P.amp, held ? 1 : 0.3, 6, dt);
      P.glide = 0;
      P.roll = Math.sin(P.stroke * TAU) * 0.12 * P.amp;
      // (the roof gives way early: most of the climb is toward a ragged, growing circle of sky)
      const hole = smoothstep(0.1, 0.95, k);
      const sky = this.skyNow();
      N.setLight(sky.col, sky.k, hole);
      if (held) {
        // sand rains down from the roof as the whole clutch digs
        if (Math.random() < dt * 14) G.particles.sand.burst(new THREE.Vector3(this.floor.x + rand(-0.4, 0.4), N.roofY - rand(0.05, 0.3), this.floor.z + rand(-0.4, 0.4)), 3, 0.5, 1.1, 0.03, null, -0.4);
        this.digT = (this.digT || 0) - dt;
        if (this.digT <= 0) { this.digT = 0.42; G.audio.dig(); G.rig.shake(0.012); }
      }
      if (was < 0.34 && k >= 0.34) { G.ui.toast('The roof is giving way. Keep climbing!', 'good'); G.audio.chirp(); }
      if (was < 0.62 && k >= 0.62) G.ui.setObjective('Climb toward the sky');
      // siblings hatch around her and climb too
      const want = Math.floor(smoothstep(0.0, 0.5, k) * this.sibEggs.length);
      while (this.hatched < want) this.hatchSibling(this.sibEggs[this.hatched++]);
      for (const c of this.climbers) {
        const a = c.a;
        c.t += dt;
        const ck = clamp(k * c.rate + c.t * 0.012, 0, 1.25);
        // (never through her head: they keep to the wall of the shaft, and close in only above or below her)
        const cy = lerp(c.y0, y1 + 0.3, smoothstep(0, 1.15, ck));
        const near = 1 - smoothstep(0.12, 0.42, Math.abs(cy - P.pos.y));
        const cr = Math.max(c.r * (1 - 0.45 * smoothstep(0.3, 1.1, ck)), 0.4 + 0.12 * near);
        a.pos.set(this.floor.x + Math.cos(c.ang + c.t * 0.25) * cr, cy, this.floor.z + Math.sin(c.ang + c.t * 0.25) * cr);
        a.yaw = c.ang + Math.PI / 2 + Math.sin(c.t * 2 + c.ang) * 0.5;
        a.pitch = 0.9; a.mode = 'land';
        a.phase += dt * (1.2 + c.rate);
        a.amp = 1;
      }
      G.ui.hold(this.stage === 'chamber' ? k : null);
      if (this.stage === 'chamber' && k >= 1) this.breach();
    }
    for (const a of G.crowd.agents) if (a.active && a.state !== 'chamber') updateRunner(a, dt, G.time, G.obstacles);
  }

  // light above the sand right now (the sky brightens over the chapter in phase 2)
  skyNow() {
    const G = this.game;
    const c = (this._sky ||= new THREE.Color());
    c.setRGB(0.3, 0.44, 0.9).lerp(new THREE.Color(1.0, 0.82, 0.62), G.day * 0.8);
    return { col: c, k: 0.55 + G.day * 1.5 };
  }

  toChamber() {
    const G = this.game, P = G.player, N = G.nestInterior;
    this.stage = 'chamber';
    this.hatched = 0;
    G.ui.hold(null);
    G.ui.prompt('Hold W to climb');
    G.ui.setObjective('Dig up through the sand with your siblings');
    G.ui.tips('<b>Mouse</b> look around<br><b>W</b> or <b>Space</b> climb<br><b>V</b> change view');
    G.audio.chirp();
    G.lookFree = true;
    P.lockAnim = null;
    // her own shell is left behind, collapsed
    N.show(false, true);
    G.eggs.add(this.eggPos.clone(), this.eggR * 0.9).sq = 1;
    G.particles.sand.burst(P.pos, 8, 0.5, 0.6, 0.02);
  }

  hatchSibling(e) {
    if (!e || !e.on || e.hatched) return;
    const G = this.game;
    e.wob = 1; e.hatched = true;
    const a = G.crowd.spawn(G.species, 0, e.pos.clone());
    if (!a) return;
    a.size = 0.34 * (0.85 + 0.15 * G.species.stats.size) * rand(0.92, 1.08);
    a.state = 'chamber';
    a.data = { seed: rand(0, 100), speed: rand(1.35, 1.95) };
    const dx = e.pos.x - this.floor.x, dz = e.pos.z - this.floor.z;
    this.climbers.push({ a, ang: Math.atan2(dz, dx), r: Math.hypot(dx, dz), y0: e.pos.y, rate: rand(0.75, 1.15), t: 0 });
    G.later(1.5, () => { e.sq = 1; });
  }

  // out into the air
  breach() {
    const G = this.game, P = G.player;
    this.stage = 'breach';
    G.ui.prompt(''); G.ui.tips('');
    G.ui.setObjective('');
    G.audio.chirp();
    G.particles.sand.burst(new THREE.Vector3(NEST.x, nestY() + 0.05, NEST.z), 30, 1.8, 0.9, 0.05, null, 1.4);
    G.rig.shake(0.05);
    G.later(0.45, () => {
      G.atmos.interior = 0;
      G.lookFree = false;
      G.rig.noClip = false;
      G.nestInterior.show(false, false);
      G.rig.view = this.viewWas || 'third';
      P.placeAt(new THREE.Vector3(NEST.x - 0.1, nestY(), NEST.z - 0.25), Math.PI, 'land');
      P.pitch = 0.25;
      // the clutch boils out of the sand behind her
      for (const c of this.climbers) {
        const a = c.a;
        a.pos.set(NEST.x + rand(-0.55, 0.55), 0, NEST.z + rand(-0.5, 0.6));
        a.pos.y = groundHeight(a.pos.x, a.pos.z);
        a.yaw = Math.PI + rand(-0.6, 0.6); a.pitch = 0;
        a.state = 'emerge'; a.t = 0; a.data.delay = rand(0.2, 3.5);
      }
      G.eggs.clear();
      G.goto(1);
    });
  }

  exit() {
    const G = this.game;
    G.player.displayScale = 1;
    G.player.lockAnim = null;
    G.atmos.interior = 0;
    G.lookFree = false;
    G.rig.noClip = false;
    G.nestInterior.show(false, false);
    if (this.viewWas) G.rig.view = this.viewWas;
    G.ui.hold(null);
  }
}

// ============================================================== II The Run to the Sea
export class Run extends Chapter {
  static meta = { num: 'Chapter II', title: 'The Run to the Sea', sub: 'The full moon is going down over the Gulf. Follow it to the water before the gulls wake', mood: 'night' };

  enter() {
    const G = this.game, P = G.player;
    if (G.skyClock.ms < MOMENT.runStart || G.skyClock.ms > MOMENT.runEnd || !G.skyClock.on) G.setTime(MOMENT.runStart);
    G.setSky('dawn');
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
    G.ui.setObjective('Reach the Gulf. Head for the moonlit surf');
    G.ui.tips('<b>W A S D</b> crawl<br><b>Mouse</b> look around<br><b>Shift</b> scramble<br><b>V</b> her eyes / over her shell<br>Crabs rear up before they charge<br>A tightening shadow means a gull: get beside cover<br>Grabbed? Tap <b>Space</b> fast');
    for (const l of G.beach.lures) G.beach.setLure(l, true);
    this.lureWarned = false;
    this.lightsOff = 0;
    G.showCard(Run.meta);
    this.caughtLock = false;
    this.ready = false;
    G.later(2.5, () => (this.ready = true));
    this.targets = [];
    this.lastSurf = 0;
  }

  // every hatchling on the sand: the players (local first) and the clutch
  buildTargets() {
    const G = this.game;
    const T = [];
    for (const P of G.players) {
      const local = P === G.player;
      T.push({ pos: P.pos, vel: P.vel, isPlayer: true, player: P, alive: () => this.ready && P.mode === 'land' && !(local && (this.caughtLock || this.grab)), invuln: () => P.invuln > 0 });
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
    const targets = this.buildTargets();
    // the sky follows the run: night at the nest, first light by the wrack line, a burning east at the water
    let lead = P.pos.z;
    for (const q of G.players) if (q === P || q.visible) lead = Math.min(lead, q.pos.z); // [world] (a partner who has not begun yet stands nowhere: she must not bring the dawn)
    if (G.skyClock.on) G.timeProgress(MOMENT.runStart, MOMENT.runEnd, 1 - (lead - 2) / 54);
    // gulls come with the first light
    G.beachLife.gullsOn = G.skyClock.on ? G.skyClock.ms > MOMENT.firstLight - 5 * 60e3 : this.t > 14;
    G.beachLife.update(dt, G.time, targets, {
      onCatch: (t, by) => {
        if (t.isPlayer) { if (t.player === P) this.grabbed(by, t); }
        else if (t.agent) { t.agent.state = 'taken'; G.stats.siblingsLost++; this.lost(t.agent, by); }
      },
      onTelegraph: (t, by) => {
        if (!t.isPlayer || t.player !== P) return;
        if (by === 'gull') G.ui.toast(G.beachLife.cover.length ? 'A gull is over you. Get beside cover, or keep moving!' : 'A gull is over you. Move!', 'bad');
        else G.ui.toast('A ghost crab! Scramble away (Shift)', 'bad');
      },
      onMiss: (t, by) => { if (t.isPlayer && t.player === P) { G.stats.closeCalls = (G.stats.closeCalls || 0) + 1; G.ui.toast(by === 'gull' ? 'It missed you' : 'You outran it', 'good'); } },
      onGullCry: (p) => G.audio.gull(clamp(1.2 - p.distanceTo(P.pos) / 40, 0.2, 1)),
      onCrab: () => G.audio.crab(),
    });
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
        if (l) { G.beach.setLure(l, false); G.ui.toast('A neighbor switched off a porch light. Thank you', 'good'); }
        this.lightsOff++;
      }
      for (const l of G.beach.lures) {
        if (!l.on) continue;
        const dx = l.pos.x - P.pos.x, dz = l.pos.z - P.pos.z;
        const d = Math.hypot(dx, dz);
        if (P.pos.z > 14 && d < 70) {
          const k = (1 - d / 70) * 0.45;
          P.landDrift.x += (dx / d) * k; P.landDrift.z += (dz / d) * k;
          if (!this.lureWarned && k > 0.25) { this.lureWarned = true; G.ui.toast('Porch lights pull you inland. Turn toward the moon', 'meh'); }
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
      P.landDrift.z += (sw.up ? 1.4 : -2.4) * k;
      P.roll = Math.sin(G.time * 9) * 0.12 * k;
      if (Math.random() < dt * 8 * k) G.particles.splash.spawn(P.pos.x + rand(-0.2, 0.2), P.pos.y + 0.05, P.pos.z + rand(-0.2, 0.2), rand(-0.4, 0.4), rand(0.6, 1.2), rand(-0.4, 0.4), 0.5, rand(0.02, 0.05));
      if (!this.wetToast) { this.wetToast = true; G.ui.toast('A wave washes over you. Let it carry you out!', 'good'); G.audio.splash(0.3); }
    }
    // the sea draws her in once the water is deep enough to swim
    if (((wd > P.size * 0.3 && P.pos.z < 1.5) || P.pos.z < -3) && !this.caughtLock) {
      G.splashAt(P.pos, 2);
      G.audio.splash(0.45);
      G.particles.bubbles.burst(P.pos, 14, 0.8, 1.2, 0.03);
      G.stats.siblingsSaved = G.crowd.agents.filter((a) => a.data.reached || (a.active && a.state === 'run')).length;
      G.goto(2);
    }
  }

  // a gull or crab has her: tap to wriggle free before she is carried off
  // one of the clutch is taken where she can see it
  lost(agent, by) {
    const G = this.game, P = G.player;
    if (agent.pos.distanceTo(P.pos) > 9 || (this.lostT || 0) > G.time) return;
    this.lostT = G.time + 9;
    G.ui.toast(by === 'gull' ? 'A gull took one of your sisters' : 'A crab took one of your brothers', 'meh');
  }

  grabbed(by, t) {
    const G = this.game, P = G.player;
    if (this.grab || this.caughtLock) return;
    this.grab = { by, t: 0, taps: 0, target: t };
    P.grabbed = true; // (her partner sees this and can come to free her)
    P.control = false;
    P.landSpeed = 0;
    G.audio.hurt();
    G.ui.hurtFlash(0.5);
    G.ui.prompt(by === 'gull' ? 'A gull has you! Tap Space to wriggle free' : 'A crab has you! Tap Space to wriggle free');
  }

  updateGrab(dt) {
    const G = this.game, P = G.player, gr = this.grab;
    if (!gr) return;
    gr.t += dt;
    P.stroke += dt * 4;
    P.amp = 1;
    P.roll = Math.sin(gr.t * 30) * 0.25;
    G.rig.shake(0.05);
    if (G.input.action) {
      gr.taps++;
      G.audio.chirp();
      G.particles.sand.burst(P.pos, 6, 1.4, 0.5, 0.04, null, 1);
    }
    if (G.coop.takeRescue()) gr.taps = 5;
    G.ui.hold(Math.min(1, gr.taps / 5));
    if (gr.taps >= 5) {
      P.grabbed = false;
      G.beachLife.release(this.grab.target);
      this.grab = null;
      P.control = true;
      // (a scare, then a breather: for a while the hunters turn to easier prey)
      P.invuln = 8;
      P.roll = 0;
      G.ui.prompt(''); G.ui.hold(null);
      G.stats.closeCalls = (G.stats.closeCalls || 0) + 1;
      G.ui.toast('You wriggled free!', 'good');
    } else if (gr.t > 2.8 * G.coop.patience * (P.trait ? P.trait.grit : 1)) {
      const by = gr.by;
      this.grab = null;
      P.grabbed = false;
      G.ui.prompt(''); G.ui.hold(null);
      this.caught(by);
    }
  }

  // a huge foot lands right beside her: a scare and a tumble, not the end
  closeCall(from) {
    const G = this.game, P = G.player;
    if (P.invuln > 0 || this.grab) return;
    const away = P.pos.clone().sub(from || P.pos); away.y = 0;
    if (away.lengthSq() < 1e-4) away.set(1, 0, 0);
    away.normalize();
    P.pos.addScaledVector(away, 0.6);
    P.invuln = 1.5;
    P.landSpeed = 0;
    G.rig.shake(0.4);
    G.ui.hurtFlash(0.35);
    G.ui.toast('Whoa! Nearly squashed', 'meh');
  }

  async caught(by) {
    if (this.caughtLock) return;
    const G = this.game, P = G.player;
    this.caughtLock = true;
    P.control = false;
    G.stats.caught++;
    G.audio.hurt();
    const msg = { gull: 'Snatched by a gull.', crab: 'Dragged off by a ghost crab.' }[by] || 'Caught.';
    G.ui.toast(msg, 'bad');
    G.ui.hurtFlash(0.8);
    if (by === 'gull') P.visible = false;
    await G.ui.fade(1, 700);
    P.visible = true;
    P.placeAt(this.checkpoint.clone(), Math.PI, 'land');
    P.pos.y = groundHeight(P.pos.x, P.pos.z);
    P.invuln = 6;
    G.beachLife.reset();
    G.rig.snap(P);
    await G.sleep(0.3);
    G.ui.fade(0, 700);
    G.ui.toast('Try again. Tap fast when something grabs you', 'meh');
    P.control = true;
    this.caughtLock = false;
  }

  exit() {
    const P = this.game.player;
    // (leaving mid-grab, as when a partner leads on: nothing is left holding her)
    if (this.grab) { this.game.beachLife.release(this.grab.target); this.grab = null; P.control = true; P.roll = 0; this.game.ui.hold(null); }
    P.grabbed = false;
    this.game.beachLife.setVisible(false);
    P.bounds = null;
  }
}

// ============================================================== VIII Nesting
export class Nesting extends Chapter {
  static meta = { num: 'Chapter VIII', title: 'Nesting', sub: 'Back to the sand of Casey Key, where it all began', mood: 'nest' };

  enter() {
    const G = this.game, P = G.player;
    // just after sunset on the 30th of June; dusk deepens as she climbs the beach
    G.setTime(MOMENT.sunset + 3 * 60e3);
    G.runTime(MOMENT.dusk, 22);
    G.setSky('dusk');
    G.sys.food = false; G.sys.shells = 'land'; G.sys.sharks = false; G.sys.currents = false;
    G.boats.setVisible(false); G.nets.setVisible(false);
    G.crowd.clear();
    G.eggs.clear();
    P.growth = 1;
    P.eggs = true;
    P.model.setGlow(0.35);
    P.visible = true;
    P.control = true;
    P.placeAt(new THREE.Vector3(NEST.x + 3, 0, 5), 0, 'land');
    P.pos.y = groundHeight(P.pos.x, P.pos.z);
    P.bounds = { minX: -45, maxX: 45, minZ: -2, maxZ: 66 };
    P.health = P.maxHealth;
    G.rig.override = null;
    G.rig.snap(P);
    G.beach.shimmer.visible = true;
    G.beach.shimmerMat.uniforms.uA.value = 0;
    G.beach.pit.visible = false;
    // (nesting season on Casey Key: the porch lights are off for the turtles)
    for (const l of G.beach.lures) G.beach.setLure(l, false);
    // (no stakes yet: the volunteers mark her nest after she has gone)
    if (G.landmarks && G.landmarks.stakes) G.landmarks.stakes.visible = false;
    G.hud({ meters: false, growth: false, diet: false });
    G.ui.compass(null);
    G.ui.setObjective('Return to the sand where you were born');
    G.ui.tips('<b>W A S D</b> crawl<br>Follow the shimmer');
    this.stage = 'crawl';
    this.prog = 0;
    this.eggCount = 0;
    this.digSound = 0;
    // two places to nest, a few body lengths apart: the dune foot and the open beach. One of them is where
    // she was born. Where she digs decides her daughters' first run (lineage.js).
    const natal = Math.abs(NEST.z - SITES.beach.z) < 1 ? 'beach' : 'dunes', other = natal === 'beach' ? 'dunes' : 'beach';
    this.sites = [{ id: natal, x: NEST.x, z: NEST.z }, { id: other, x: NEST.x + (other === 'beach' ? -11 : 11), z: SITES[other].z }];
    this.shimmer2 = G.beach.shimmer.clone();
    this.shimmer2.position.set(this.sites[1].x, groundHeight(this.sites[1].x, this.sites[1].z), this.sites[1].z);
    this.shimmer2.visible = true;
    G.scene.add(this.shimmer2);
    this.site = null;
    this.siteTip = 0;
    (async () => {
      await G.ui.fade(0, 1400);
      G.showCard(Nesting.meta);
    })();
  }

  update(dt) {
    super.update(dt);
    const G = this.game, P = G.player, I = G.input;
    const sm = G.beach.shimmerMat.uniforms.uA;
    sm.value = Math.min(1, sm.value + dt * 0.3) * (this.stage === 'crawl' ? 1 : Math.max(0, sm.value - dt));
    let d = 1e9, near = this.sites[0];
    for (const st of this.sites) { const ds = Math.hypot(P.pos.x - st.x, P.pos.z - st.z); if (ds < d) { d = ds; near = st; } }
    const held = I.actionHeld;
    if (this.shimmer2) this.shimmer2.visible = this.stage === 'crawl';
    if (this.stage === 'crawl') {
      // once she is up the beach, say what the two shimmers mean
      if (!this.siteTip && P.pos.z > 20) {
        this.siteTip = 1;
        G.ui.setObjective('Choose where to nest');
        G.ui.tips('<b>By the dunes</b> every egg stays dry, but her hatchlings crawl far<br><b>On the open beach</b> a short dash to the sea, but the tide may take some');
      }
      if (d < 2.4) {
        this.site = near;
        G.stats.site = near.id;
        this.stage = 'dig';
        const f = P.forward(new THREE.Vector3()); f.y = 0; f.normalize();
        const side = new THREE.Vector3(f.z, 0, -f.x);
        const S = P.size;
        const pit = P.pos.clone().addScaledVector(f, -S * 0.55);
        // low and close behind her shoulder: the pit, her working flippers, the dunes and the sky beyond
        G.rig.override = { pos: P.pos.clone().addScaledVector(side, S * 1.5).addScaledVector(f, -S * 2.0).add(new THREE.Vector3(0, S * 0.62, 0)), look: pit.clone().add(new THREE.Vector3(0, S * 0.12, 0)).addScaledVector(f, S * 0.5), fov: 46, follow: 1.5, lambda: 1.2 };
        P.control = false;
        G.ui.setObjective('Dig a nest in the warm sand');
        G.runTime(MOMENT.moonrise + 10 * 60e3, 55);
        G.ui.prompt('Hold Space to dig');
        G.ui.tips('');
        G.audio.chime();
      }
    } else if (this.stage === 'dig' || this.stage === 'lay' || this.stage === 'cover') {
      P.digging = held || this.stage === 'lay';
      const dur = { dig: 4.5, lay: 6, cover: 3.2 }[this.stage];
      if (held) this.prog = Math.min(1, this.prog + dt / dur);
      G.ui.hold(this.prog);
      const behind = P.pos.clone().addScaledVector(P.forward(), -P.size * 0.55);
      behind.y = groundHeight(behind.x, behind.z);
      if (this.stage === 'dig') {
        // the sand itself gives way: a body pit under her, and behind it the egg chamber her rear flippers scoop
        this.pitT = (this.pitT || 0) - dt;
        if (held && this.pitT <= 0 && G.tracks && G.tracks.pit) {
          this.pitT = 0.25;
          G.tracks.pit(P.pos.x, P.pos.z, P.size * 0.95, 0.12 + 0.2 * this.prog, 0.5);
          G.tracks.pit(behind.x, behind.z, P.size * (0.2 + 0.24 * this.prog), 0.25 + 0.7 * this.prog, 0.7);
        }
      }
      if (held) {
        this.digSound -= dt;
        if (this.digSound <= 0) {
          this.digSound = 0.4;
          if (this.stage !== 'lay') {
            G.audio.dig();
            G.particles.sand.burst(behind.clone().add(new THREE.Vector3(0, 0.2, 0)), 16, 3, 0.9, 0.12, null, 2);
          }
        }
        if (this.stage === 'lay') {
          const target = Math.floor(this.prog * 108);
          while (this.eggCount < target) {
            this.eggCount++;
            if (this.eggCount % 3 === 0) {
              const p = behind.clone().add(new THREE.Vector3(rand(-0.4, 0.4), 0.1 + rand(0, 0.2), rand(-0.4, 0.4)));
              G.eggs.add(p, 0.1);
            }
            if (this.eggCount % 4 === 0) G.audio.egg();
          }
          G.ui.prompt(`Hold Space to lay your eggs  ·  ${this.eggCount}`);
          G.eggs.sync(G.time);
        }
        if (this.stage === 'cover') {
          for (const e of G.eggs.list) if (e.on) e.pos.y -= dt * 0.08;
          G.eggs.sync(G.time);
        }
      }
      if (this.prog >= 1) {
        this.prog = 0;
        if (this.stage === 'dig') { this.stage = 'lay'; G.runTime(MOMENT.nestEnd, 70); G.ui.setObjective('Lay the next generation'); G.ui.prompt('Hold Space to lay your eggs'); P.model.setGlow(0.9); }
        else if (this.stage === 'lay') { this.stage = 'cover'; G.stats.eggs = this.eggCount; G.ui.setObjective('Cover and hide the nest'); G.ui.prompt('Hold Space to cover the nest'); P.model.setGlow(0); P.eggs = false; }
        else { this.stage = 'done'; G.ui.prompt(''); G.ui.hold(null); P.digging = false; this.finale(); }
      }
    }
    for (const a of G.crowd.agents) if (a.active) updateRunner(a, dt, G.time, G.obstacles);
    if (this.stage === 'finale') {
      // follow the wave of hatchlings to the sea
      const act = G.crowd.agents.filter((a) => a.active);
      if (act.length) {
        const c = new THREE.Vector3();
        for (const a of act) c.add(a.pos);
        c.divideScalar(act.length);
        const o = G.rig.override;
        o.look.lerp(c.clone().add(new THREE.Vector3(0, 0.3, -2)), 1 - Math.exp(-1.5 * dt));
        o.pos.lerp(new THREE.Vector3(c.x + 2.5, c.y + 1.6, c.z + 3.8), 1 - Math.exp(-0.6 * dt));
      }
      for (const a of act) if (a.state === 'swim' && !a.data.counted) { a.data.counted = true; G.stats.finaleSaved++; }
    }
  }

  async finale() {
    const G = this.game, P = G.player;
    P.control = false;
    G.stats.nested = true;
    await G.sleep(1.2);
    await G.ui.fade(1, 1500);
    G.eggs.clear();
    G.beach.pit.visible = false;
    G.beach.shimmer.visible = false;
    P.visible = false;
    P.mode = 'locked';
    G.ui.tips('');
    G.ui.setObjective('');
    await G.ui.line('Sixty nights later', 3000);
    if (G.landmarks && G.landmarks.stakes) G.landmarks.stakes.visible = true;
    // the 28th of August again: the same setting moon she hatched under
    G.setTime(MOMENT.runStart + 8 * 60e3);
    G.runTime(MOMENT.runEnd, 45);
    G.setSky('dawn');
    this.stage = 'finale';
    const sx = this.site ? this.site.x : NEST.x, sz = this.site ? this.site.z : NEST.z;
    const c = new THREE.Vector3(sx, groundHeight(sx, sz), sz);
    // (the volunteers stake the nest wherever she left it)
    if (G.landmarks && G.landmarks.stakes) G.landmarks.stakes.position.set(sx - NEST.x, c.y - groundHeight(NEST.x, NEST.z), sz - NEST.z);
    G.rig.override = { pos: c.clone().add(new THREE.Vector3(2.2, 1.3, 2.8)), look: c.clone().add(new THREE.Vector3(0, 0.2, -1.5)), fov: 54, follow: 2, lambda: 40 };
    G.rig.blend = 1;
    G.rig.pos.copy(G.rig.override.pos); G.rig.look.copy(G.rig.override.look);
    G.audio.intensity = 0.8;
    G.ui.fade(0, 1800);
    // the sand stirs, then they erupt
    for (let k = 0; k < 14; k++) {
      G.particles.sand.burst(c.clone().add(new THREE.Vector3(rand(-0.6, 0.6), 0.05, rand(-0.6, 0.6))), 6, 1.2, 0.7, 0.05, null, 1);
      await G.sleep(0.12);
    }
    const n = clutchOf(G.stats.site || 'dunes', G.stats.plastic);
    for (let i = 0; i < n; i++) {
      const p = c.clone().add(new THREE.Vector3(rand(-0.7, 0.7), 0, rand(-0.7, 0.7)));
      const a = spawnSibling(G.crowd, G.species, p, rand(0, 0.6));
      if (a) { a.data.speed = rand(2.8, 3.8); G.stats.hatchlings = (G.stats.hatchlings || 0) + 1; }
      if (i % 6 === 0) { G.particles.sand.burst(p, 8, 1.5, 0.6, 0.05, null, 1.2); G.audio.chirp(); }
      await G.sleep(0.07);
    }
    G.ui.setObjective('');
    await G.sleep(14);
    G.audio.chime();
    await G.ui.line('And so the ocean begins again', 3600);
    await G.ui.fade(1, 1600);
    G.finish();
  }

  exit() {
    const G = this.game;
    G.player.bounds = null;
    if (this.shimmer2) { G.scene.remove(this.shimmer2); this.shimmer2 = null; }
    if (G.landmarks && G.landmarks.stakes) G.landmarks.stakes.position.set(0, 0, 0);
  }
}

export { SPECIES, lerp, smoothstep };
