// I Hatching, II The Run to the Sea, VIII Nesting.
import * as THREE from 'three';
import { Chapter, updateRunner, spawnSibling } from './base.js';
import { groundHeight, beachY, WORLD } from '../world/terrain.js';
import { SITES, clutchOf } from '../lineage.js';
import { surfaceHeight, swashFront } from '../world/water.js';
import { rand, clamp, lerp, smoothstep, damp, dampAngle, wrapAngle, mulberry32, TAU } from '../core/util.js';
import { SPECIES } from '../species.js';
import { TUNE } from '../tuning.js';
import { NEST_TALL, ROOF_Y } from '../world/nestInterior.js';

const NEST = WORLD.nest;
const nestY = () => groundHeight(NEST.x, NEST.z);

// ============================================================== I Hatching
// Seen through her own eyes. Sea turtle eggs are soft and leathery: she slits the
// shell with her egg tooth, pushes out into the dark chamber the clutch shares, and
// then climbs with her siblings, all of them digging together, until the roof of
// sand gives way and there is sky.
const DAWN = new THREE.Color(1.0, 0.8, 0.64);
const CH_R = 0.86; // how far out the eggs lie
export class Hatching extends Chapter {
  static meta = { num: 'Chapter I', title: 'Hatching', sub: 'Before dawn on Casey Key, under half a meter of sand, something stirs', mood: 'night' };

  enter() {
    const G = this.game, P = G.player, N = G.nestInterior;
    G.begins.sky('nest'); // (the hour and the weather that were chosen: beginning.js)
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
    if (G.landmarks && G.landmarks.stakes) G.landmarks.stakes.visible = false; // (nobody has marked this nest yet: she comes up to open sky)
    // the chamber sits under the nest hollow; its throat opens exactly at the surface
    const top = nestY();
    this.floor = new THREE.Vector3(NEST.x, top - NEST_TALL, NEST.z);
    N.place(this.floor);
    this.hole = 0; this.opened = 0;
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
    G.buried = true;
    G.lookFree = false;
    this.viewWas = G.rig.view;
    G.rig.view = 'first';
    G.rig.noClip = true;
    G.rig.inside = null; // (inside the egg the lens is hers alone; the chamber's walls hold it once she is out)
    G.rig.override = null;
    P.placeAt(this.eggPos.clone().add(new THREE.Vector3(0, -0.035, 0.03)), Math.PI, 'locked');
    P.pitch = 0.62; P.aimPitch = 0.62;
    P.displayScale = 0.6;
    G.rig.snap(P);
    this.stage = 'dark';
    this.taps = 0; this.push = 0; this.prog = 0; this.wob = 0; this.pulse = 0; this.climbers = [];
    G.audio.intensity = 0.3;
    (async () => {
      G.showCard({ ...Hatching.meta, sub: G.begins.nestLine() });
      await G.sleep(1.2);
      G.ui.fade(0, 2600);
      await G.sleep(2.4);
      if (this.stage !== 'dark' || G.chapter !== this) return; // (the other one may have fetched her out of the nest by now)
      this.stage = 'pip';
      G.ui.setObjective(`Cut your way out of the egg, ${G.turtleName || 'little one'}`);
      G.ui.prompt('Tap Space');
    })();
  }

  lit() { /* (she lies in the dark for a moment before the egg can be seen: enter() brings the light up itself) */ }

  update(dt) {
    super.update(dt);
    const G = this.game, P = G.player, I = G.input, N = G.nestInterior, EU = N.eggU;
    G.eggs.sync(G.time);
    for (const e of G.eggs.list) e.wob = Math.max(0, e.wob - dt * 3);
    this.wob = Math.max(0, this.wob - dt * 2.5);
    this.pulse = Math.max(0, this.pulse - dt * 1.4);
    EU.uWob.value = this.wob; EU.uPulse.value = this.pulse;
    const inEgg = this.stage === 'dark' || this.stage === 'pip' || this.stage === 'push';
    G.inEgg = inEgg; // (the other one curls up in the very same spot: seen from inside she was a black shape across the lens, see remotePlayer.js)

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
      const out = this.stage === 'breach', held = out || I.forward || I.actionHeld;
      if (held && !out) this.prog = Math.min(1, this.prog + dt / 7);
      const k = this.prog, F = this.floor;
      // she starts on the pile and ends with her head in the throat of the hole (then heaves herself out through it)
      const y0 = this.eggPos.y + 0.05, y1 = F.y + ROOF_Y - 0.02;
      if (out) this.outT += dt;
      const ty = lerp(y0, y1, smoothstep(0.0, 1.0, k)) + (out ? 0.5 * smoothstep(0, 0.5, this.outT) : 0);
      P.pos.y = damp(P.pos.y, ty, out ? 9 : 5, dt);
      const drift = Math.sin(G.time * 1.3) * 0.03 * (1 - k);
      P.pos.x = damp(P.pos.x, F.x - 0.1 * (1 - k) + drift, 3, dt);
      P.pos.z = damp(P.pos.z, F.z - 0.2 * (1 - k), 3, dt);
      P.yaw = damp(P.yaw, Math.PI, 2, dt);
      P.pitch = damp(P.pitch, held ? 1.2 : 0.85, 4, dt);
      P.displayScale = 1;
      P.stroke += dt * (held ? 1.9 : 0.35);
      P.amp = damp(P.amp, held ? 1 : 0.3, 6, dt);
      P.glide = 0;
      P.roll = Math.sin(P.stroke * TAU) * 0.12 * P.amp;
      // the roof gives way a clod at a time: each fall lets in more sky
      const FALLS = [[0.2, 0.06], [0.36, 0.12], [0.5, 0.18], [0.64, 0.245], [0.78, 0.31], [0.9, 0.38]];
      while (this.opened < FALLS.length && k >= FALLS[this.opened][0]) {
        const n = this.opened++;
        G.audio.thud(0.35 + n * 0.08); G.rig.shake(0.02 + n * 0.004);
        if (n % 2) G.audio.chirp();
        for (let i = 0; i < 10 + n * 4; i++) { const a = rand(0, TAU), r = this.hole + rand(0, 0.12); G.particles.sand.spawn(F.x + Math.cos(a) * r, F.y + ROOF_Y + 0.06, F.z + Math.sin(a) * r, rand(-0.25, 0.25), rand(-0.9, -0.2), rand(-0.25, 0.25), rand(0.7, 1.2), rand(0.02, 0.055)); }
        if (n === 0) G.ui.toast('The roof is giving way. Keep climbing!', 'good');
        if (n === 3) G.ui.setObjective('Climb toward the sky');
      }
      this.hole = damp(this.hole, this.opened ? FALLS[this.opened - 1][1] : 0, 7, dt);
      const sky = this.skyNow();
      N.setLight(sky.col, sky.k, this.hole);
      if (held) {
        // sand trickles from the rim as the whole clutch digs
        if (Math.random() < dt * 14) { const a = rand(0, TAU), r = Math.max(0.05, this.hole) + rand(0, 0.1); G.particles.sand.spawn(F.x + Math.cos(a) * r, F.y + ROOF_Y + 0.05, F.z + Math.sin(a) * r, rand(-0.1, 0.1), rand(-0.3, 0), rand(-0.1, 0.1), 0.9, rand(0.012, 0.03)); }
        this.digT = (this.digT || 0) - dt;
        if (this.digT <= 0) { this.digT = 0.42; G.audio.dig(); G.rig.shake(0.012); }
      }
      // siblings hatch around her and climb too: a few at her shoulders, the rest a crowd below
      const want = Math.floor(smoothstep(0.0, 0.5, k) * this.sibEggs.length);
      while (this.hatched < want) this.hatchSibling(this.sibEggs[this.hatched++]);
      for (const c of this.climbers) {
        const a = c.a;
        c.t += dt;
        const reach = Math.min(P.pos.y + c.lead, F.y + ROOF_Y - 0.26);
        c.y = damp(c.y, Math.max(c.y0, lerp(c.y0, reach, smoothstep(0, 1, clamp(c.t * 0.45, 0, 1)))), 3, dt);
        // (never through her head, never into the sand: they keep to the wall of the shaft)
        const near = 1 - smoothstep(0.12, 0.42, Math.abs(c.y - P.pos.y)), most = N.wallAt(c.y - F.y) - a.size * 0.52;
        const cr = Math.min(most, Math.max(c.r, 0.36 + 0.14 * near));
        const ang = c.ang + c.t * 0.12 * c.way;
        a.pos.set(F.x + Math.cos(ang) * cr, c.y + Math.sin(c.t * 3 + c.ang) * 0.012, F.z + Math.sin(ang) * cr);
        a.yaw = -ang - Math.PI / 2 + Math.sin(c.t * 2 + c.ang) * 0.3;
        a.pitch = 1.05; a.mode = 'land';
        a.phase += dt * (held ? 1.2 + c.rate : 0.5);
        a.amp = held ? 1 : 0.4;
      }
      // the warmth she sees by keeps near the lens, or from below she is only a black shape against the hole
      N.fill.position.copy(G.camera.position).lerp(P.pos, 0.25); N.fill.position.y += 0.05;
      N.fill.intensity = G.rig.view === 'first' ? 0.14 : 0.34;
      G.ui.hold(this.stage === 'chamber' ? k : null);
      if (this.stage === 'chamber' && k >= 1) this.breach();
    }
    for (const a of G.crowd.agents) if (a.active && a.state !== 'chamber') updateRunner(a, dt, G.time, G.obstacles);
  }

  // light above the sand right now (the sky brightens over the chapter in phase 2)
  skyNow() {
    const G = this.game;
    const c = (this._sky ||= new THREE.Color());
    c.setRGB(0.42, 0.48, 0.86).lerp(DAWN, G.day * 0.8);
    return { col: c, k: 0.55 + G.day * 1.5 };
  }

  toChamber() {
    const G = this.game, P = G.player, N = G.nestInterior;
    this.stage = 'chamber';
    this.hatched = 0;
    G.ui.hold(null);
    G.ui.prompt('Hold W or ↑ to climb');
    G.ui.setObjective('Dig up through the sand with your siblings');
    G.ui.tips('<b>Mouse</b> look around<br><b>W</b> or <b>Space</b> climb<br><b>V</b> change view');
    G.audio.chirp();
    G.lookFree = true;
    P.aimPitch = 1.0; // (up, where she is going)
    P.lockAnim = null;
    G.rig.inside = (p) => N.keepIn(p, 0.05, G.rig.view === 'first' ? 0.1 : 0.6); // (the third person's lens stays over the pile of eggs)
    // her own shell is left behind, collapsed
    N.show(false, true);
    G.eggs.add(this.eggPos.clone(), this.eggR * 0.9).sq = 1;
    G.particles.sand.burst(P.pos, 8, 0.5, 0.6, 0.02);
  }

  next() {
    const s = this.stage; if (s === 'dark' || s === 'breach') return null;
    return s === 'pip' ? { key: s, prog: this.taps, after: 14, say: 'Tap the <b>Space</b> bar, again and again<br>Each tap cuts the shell a little' }
      : s === 'push' ? { key: s, prog: this.push, grain: 0.1, after: 14, say: 'Hold the <b>Space</b> bar down<br>until she is out of the shell' }
        : { key: 'climb', prog: this.prog, grain: 0.08, after: 14, say: 'Hold <b>W</b> or <b>Space</b><br>until she is out in the air' };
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
    this.climbers.push({ a, ang: Math.atan2(dz, dx), r: Math.hypot(dx, dz), y0: e.pos.y, y: e.pos.y, rate: rand(0.75, 1.15), t: 0, way: Math.random() < 0.5 ? -1 : 1, lead: this.climbers.length % 6 === 1 ? rand(-0.05, 0.2) : -rand(0.18, 1.5) });
    G.later(1.5, () => { e.sq = 1; });
  }

  // out into the air
  breach() {
    const G = this.game, P = G.player;
    this.stage = 'breach'; this.outT = 0;
    G.ui.prompt(''); G.ui.tips('');
    G.ui.setObjective('');
    G.audio.chirp();
    // she heaves herself up through the hole, the last of the roof comes down round her, and the dark covers the way out
    for (let i = 0; i < 40; i++) { const a = rand(0, TAU), r = rand(0.12, 0.4); G.particles.sand.spawn(NEST.x + Math.cos(a) * r, nestY() - rand(0, 0.12), NEST.z + Math.sin(a) * r, rand(-0.3, 0.3), rand(-0.8, 0.5), rand(-0.3, 0.3), 0.9, rand(0.02, 0.06)); }
    G.audio.dig(); G.audio.thud(0.5);
    G.rig.shake(0.03);
    G.later(0.18, () => G.goto(1));
  }

  exit() {
    const G = this.game;
    G.player.displayScale = 1;
    G.player.lockAnim = null;
    G.atmos.interior = 0; G.inEgg = false;
    G.buried = false;
    G.lookFree = false;
    G.rig.noClip = false;
    G.rig.inside = null; G.rig.tight = false;
    G.nestInterior.show(false, false);
    if (this.viewWas) G.rig.view = this.viewWas;
    G.ui.hold(null);
    // out on the sand, the clutch boiling out behind her
    G.player.placeAt(new THREE.Vector3(NEST.x - 0.1, nestY(), NEST.z - 0.25), Math.PI, 'land');
    for (const c of this.climbers) {
      const a = c.a;
      a.pos.set(NEST.x + rand(-0.55, 0.55), 0, NEST.z + rand(-0.5, 0.6));
      a.pos.y = groundHeight(a.pos.x, a.pos.z);
      a.yaw = Math.PI + rand(-0.6, 0.6); a.pitch = 0;
      a.state = 'emerge'; a.t = 0; a.data.delay = rand(0.2, 3.5);
    }
    G.eggs.clear();
  }
}

// ============================================================== II The Run to the Sea
export class Run extends Chapter {
  static meta = { num: 'Chapter II', title: 'The Run to the Sea', sub: 'The full moon is going down over the Gulf. Follow it to the water before the gulls wake', mood: 'night' };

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

  // a gull or crab has her: tap to wriggle free before she is carried off
  // one of the clutch is taken where she can see it
  lost(agent, by) {
    const G = this.game, P = G.player;
    if (agent.pos.distanceTo(P.pos) > 9 || (this.lostT || 0) > G.time) return;
    this.lostT = G.time + 9;
    G.ui.toast(by === 'gull' ? 'A gull took one of your sisters' : 'A crab took one of your brothers', 'meh');
  }

  // It came at her and got nothing. The closer it was, the better it feels.
  dodged(by, d = 9) {
    const G = this.game, P = G.player;
    G.stats.closeCalls = (G.stats.closeCalls || 0) + 1;
    if (d > TUNE.gull.close) return;
    this.dodges = (this.dodges || 0) + 1;
    G.stats.dodges = Math.max(G.stats.dodges || 0, this.dodges);
    P.stamina = 1; P.rushT = TUNE.dodge.rush;
    G.audio.note(Math.min(4, this.dodges), 0.3); G.later(0.12, () => G.audio.note(Math.min(4, this.dodges + 1), 0.3));
    const say = by === 'gull' ? ['Missed! Nice dodge', 'It ate sand', 'Not today, bird'] : ['Too slow, crab', 'Over it goes', 'All claws, no catch'];
    G.ui.toast(say[(this.dodges - 1) % say.length] + (this.dodges > 1 ? ` · ${this.dodges} in a row` : ''), 'good');
  }

  // what the gulls and crabs get up to, heard and seen from where she is
  antics(kind, pos, h) {
    const G = this.game, P = G.player, d = pos.distanceTo(P.pos), v = clamp(1.15 - d / 22, 0, 1), sand = G.particles.sand;
    if (v <= 0) return;
    if (kind === 'dive') { if (h.target && h.target.isPlayer) G.audio.whistle(v, TUNE.gull.dive); }
    else if (kind === 'plant') {
      G.audio.flump(v);
      // a crown of sand, most of it thrown the way the gull was going
      for (let i = 0; i < 120; i++) { const a = Math.random() * TAU, s = rand(0.5, 2.2), up = rand(1.2, 4.6); sand.spawn(pos.x + Math.cos(a) * 0.12, pos.y - 0.12, pos.z + Math.sin(a) * 0.12, Math.cos(a) * s + Math.sin(h.yaw) * 1.1, up, Math.sin(a) * s + Math.cos(h.yaw) * 1.1, rand(0.5, 1.2), i % 5 ? rand(0.03, 0.08) : rand(0.12, 0.26), null); }
      if (d < 3) { G.rig.shake(0.12 * v); if (d < 1.6) G.ui.speck && G.ui.speck(); }
    } else if (kind === 'squawk') G.audio.squawk(v);
    else if (kind === 'skim') { G.audio.dig(); G.audio.gull(v * 0.6); for (let i = 0; i < 26; i++) sand.spawn(pos.x + Math.sin(h.yaw) * i * 0.06, pos.y - 0.2, pos.z + Math.cos(h.yaw) * i * 0.06, rand(-0.7, 0.7) + Math.sin(h.yaw) * 1.6, rand(0.7, 2.2), rand(-0.7, 0.7) + Math.cos(h.yaw) * 1.6, rand(0.4, 0.8), rand(0.04, 0.12), null); }
    else if (kind === 'tumble') { G.audio.topple(v); sand.burst(pos, 22, 1.5, 0.6, 0.08, null, 1.2); }
    else if (kind === 'huff') G.audio.crab();
  }

  // a gull or a crab has her: a few taps and she pops free. If she does nothing it loses its grip by itself and she is
  // dropped a little farther on. Either way she goes on from where she is, and everything leaves her alone for a while
  grabbed(by, t) {
    const G = this.game, P = G.player;
    if (this.grab) return;
    this.dodges = 0;
    this.grab = { by, t: 0, taps: 0, kick: 0, target: t };
    document.body.classList.toggle('held', true);
    P.grabbed = true; // (her partner sees this and can come to free her)
    P.control = false;
    P.landSpeed = 0;
    G.audio.thud(0.5);
    G.rig.shake(0.18);
    G.ui.prompt(by === 'gull' ? 'A gull has you! Tap Space' : 'A crab has you! Tap Space');
    G.ui.hold(0);
  }

  updateGrab(dt) {
    const G = this.game, P = G.player, gr = this.grab;
    if (!gr) { P.aloft = 0; return; }
    gr.t += dt; gr.kick = Math.max(0, gr.kick - dt * 2.6);
    const need = Math.max(2, Math.round(TUNE.grab.taps / (P.trait ? P.trait.grit : 1))), long = TUNE.grab.hold * Math.min(1.6, G.coop.patience);
    // she struggles a little by herself; a tap is a great heave of the whole body
    P.stroke += dt * (1.6 + 7 * gr.kick);
    P.amp = 0.35 + 0.65 * gr.kick;
    P.roll = Math.sin(gr.t * 34) * 0.75 * gr.kick + Math.sin(gr.t * 6) * 0.06;
    P.yaw += Math.sin(gr.t * 27) * 5 * gr.kick * dt;
    if (G.input.action) {
      gr.taps++; gr.kick = 1;
      G.audio.wriggle(gr.taps / need);
      G.beachLife.jolt(P);
      G.rig.shake(0.1);
      G.particles.sand.burst(P.pos, 24, 1.9, 0.6, 0.08, null, 1.6);
    }
    if (G.coop.takeRescue()) gr.taps = need;
    G.ui.hold(Math.min(1, gr.taps / need));
    // (the longer she leaves it, the farther it gets with her: always toward the water)
    const k = smoothstep(long * 0.4, long, gr.t);
    P.aloft = gr.by === 'gull' ? k * 0.7 * (1 - 0.6 * gr.kick) : 0;
    P.landDrift.z -= k * (gr.by === 'gull' ? 1.6 : 0.7);
    if (gr.taps >= need) this.popFree(true); else if (gr.t > long) this.popFree(false);
  }

  popFree(own) {
    const G = this.game, P = G.player, by = this.grab.by;
    G.beachLife.release(this.grab.target);
    this.grab = null;
    document.body.classList.toggle('held', false);
    P.grabbed = false; P.control = true; P.roll = 0; P.aloft = 0;
    P.invuln = TUNE.grab.peace;
    G.ui.prompt(''); G.ui.hold(null);
    if (own) {
      P.hopT = 0.55; P.spinT = 0.9; P.stamina = 1; P.rushT = TUNE.dodge.rush;
      G.audio.pop(1);
      if (G.coop.on) G.coop.net.event('emote', { k: 'pop' });
      G.stats.closeCalls = (G.stats.closeCalls || 0) + 1;
    } else { G.audio.flump(0.7); G.stats.caught++; }
    G.rig.shake(0.16);
    G.particles.sand.burst(P.pos, 60, 2.4, 0.9, 0.09, null, 2.2);
    G.ui.toast(own ? 'Pop! Free' : by === 'gull' ? 'The gull dropped you' : 'The crab lost its grip', 'good');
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

  exit() {
    const P = this.game.player;
    // (leaving mid-grab, as when a partner leads on: nothing is left holding her)
    if (this.grab) { this.game.beachLife.release(this.grab.target); this.grab = null; P.control = true; P.roll = 0; this.game.ui.hold(null); }
    P.grabbed = false; P.aloft = 0; this.game.rig.wary = 0; document.body.classList.toggle('held', false);
    this.game.beachLife.setVisible(false);
    P.bounds = null;
  }
}

// ============================================================== VIII Nesting
const _site = new THREE.Vector3();
export class Nesting extends Chapter {
  static meta = { num: 'Chapter VIII', title: 'Nesting', sub: 'Back to the sand of Casey Key, where it all began', mood: 'nest' };

  enter() {
    const G = this.game, P = G.player;
    // the 30th of June, two hours after sunset: a golden moon over the dunes, and she crawls up the beach toward it
    G.setLight('nesting');
    G.setSky('moonrise');
    G.sys.food = false; G.sys.shells = 'land'; G.sys.sharks = false; G.sys.currents = false;
    G.boats.setVisible(false); G.nets.setVisible(false);
    G.crowd.clear();
    G.eggs.clear();
    P.growth = 1;
    P.eggs = true;
    P.model.setGlow(0.35);
    P.visible = true;
    P.control = true;
    P.placeAt(new THREE.Vector3(NEST.x + 13, 0, 5), -0.24, 'land');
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
    G.ui.tips('<b>W A S D</b> or <b>arrows</b> crawl<br>Follow the shimmer');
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
    G.showCard(Nesting.meta);
    G.eggs.mesh.material.color.setHex(0xfff6e4); // (fresh laid, white and wet: in the color they have down in the nest they were bubbles of moonlit sand)
  }

  next() {
    const P = this.game.player, s = this.stage;
    if (s === 'crawl') { let to = this.sites[0]; for (const q of this.sites) if (Math.hypot(q.x - P.pos.x, q.z - P.pos.z) < Math.hypot(to.x - P.pos.x, to.z - P.pos.z)) to = q; return { key: 'to' + to.id, at: to, label: to.id === 'dunes' ? 'By the dunes' : 'The open beach', step: 2, after: 20, say: 'Crawl with <b>W</b> to one of the two lights<br>She digs where she stops' }; }
    return s === 'dig' || s === 'lay' || s === 'cover' ? { key: s, prog: this.prog, grain: 0.05, after: 14, say: 'Hold the <b>Space</b> bar down<br>until the ring is full' } : null;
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
    if (this.stage === 'crawl') this.nameSites(); else if (this.tags && this.tags.length) this.unname();
    if (this.stage === 'crawl') {
      // (two of them, one place: she goes round the other one, not through her while she lays)
      const Q = G.coop && G.coop.partner;
      if (Q && Q.visible && P.mode === 'land') { const dx = P.pos.x - Q.pos.x, dz = P.pos.z - Q.pos.z, l = Math.hypot(dx, dz) || 1, m = P.size * 1.15; if (l < m) { const k = ((m - l) / l) * Math.min(1, dt * 7); P.pos.x += dx * k; P.pos.z += dz * k; } }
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
        // she turns to the dunes as she settles. (And she stays: what had taken her over the last yards of the swim home was
        // still set to "go on", and with the keys out of the player's hands she crawled off, out of the picture, before the nest was begun)
        P.auto = { forward: false }; P.landSpeed *= 0.3;
        const f = new THREE.Vector3(Math.sin(this.faces = clamp(wrapAngle(P.yaw), -0.7, 0.7)), 0, Math.cos(this.faces));
        // (from the side where nothing stands between: a deck chair filled the picture)
        const S = P.size, clear = (s) => { let c = 0; for (const o of G.obstacles) { if (!o.h) continue; const x = P.pos.x + f.z * s * S * 1.5 - f.x * S * 2, z = P.pos.z - f.x * s * S * 1.5 - f.z * S * 2; c += Math.max(0, 3 + o.r - Math.hypot(o.x - x, o.z - z)) + Math.max(0, 3 + o.r - Math.hypot(o.x - (P.pos.x + f.x * S * 2 - f.z * s * S * 2), o.z - (P.pos.z + f.z * S * 2 + f.x * s * S * 2))); } return c; };
        const side = new THREE.Vector3(f.z, 0, -f.x).multiplyScalar(clear(1) <= clear(-1) ? 1 : -1);
        const at = P.pos.clone(); at.y = groundHeight(at.x, at.z) + S * 0.12;
        const pit = at.clone().addScaledVector(f, -S * 0.55);
        // low and close behind her shoulder: the pit, her working flippers, the dunes and the sky beyond
        G.rig.override = { pos: at.clone().addScaledVector(side, S * 1.5).addScaledVector(f, -S * 2.0).add(new THREE.Vector3(0, S * 0.62, 0)), look: pit.clone().add(new THREE.Vector3(0, -S * 0.22, 0)).addScaledVector(f, S * 0.5), fov: 46, follow: 1.5, lambda: 1.2 };
        P.control = false;
        G.ui.setObjective('Dig a nest in the warm sand');
        G.ui.prompt('Hold Space to dig');
        G.ui.tips('');
        G.audio.chime();
      }
    } else if (this.stage === 'dig' || this.stage === 'lay' || this.stage === 'cover') {
      P.digging = held || this.stage === 'lay';
      P.yaw = P.aimYaw = dampAngle(P.yaw, this.faces, 2.2, dt);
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
              // (they lie in the hole as they fall: a round of them, more on top of those. Strewn about over it they hung in the air)
              const k = this.eggCount / 3 - 1, lay = k < 19 ? 0 : k < 31 ? 1 : 2, j = k - [0, 19, 31][lay], ring = j < 1 ? 0 : j < 7 ? 1 : 2, a = ring === 2 ? ((j - 7) / 12) * TAU * (lay ? 2.4 : 1) : (j / 6) * TAU + lay * 0.5;
              const q = ring * 0.185 * (1 - 0.12 * lay), x = behind.x + Math.cos(a) * q + rand(-0.02, 0.02), z = behind.z + Math.sin(a) * q + rand(-0.02, 0.02);
              G.eggs.add(new THREE.Vector3(x, beachY(behind.x, behind.z) + 0.03 + lay * 0.145 + rand(-0.015, 0.015), z), 0.1);
            }
            if (this.eggCount % 4 === 0) G.audio.egg();
          }
          G.ui.prompt(`Hold Space to lay your eggs  ·  ${this.eggCount}`);
          G.eggs.sync(G.time);
        }
        if (this.stage === 'cover') {
          for (const e of G.eggs.list) if (e.on) e.pos.y -= (dt / dur) * (held ? 1.2 : 0); // (under the sand when the ring is full: they were still in plain view)
          G.eggs.sync(G.time);
        }
      }
      if (this.prog >= 1) {
        this.prog = 0;
        if (this.stage === 'dig') { this.stage = 'lay'; G.ui.setObjective('Lay the next generation'); G.ui.prompt('Hold Space to lay your eggs'); P.model.setGlow(0.9); }
        else if (this.stage === 'lay') { this.stage = 'cover'; G.stats.eggs = this.eggCount; G.ui.setObjective('Cover and hide the nest'); G.ui.prompt('Hold Space to cover the nest'); P.model.setGlow(0); P.eggs = false; }
        else { this.stage = 'closed'; this.waitT = 0; G.ui.prompt(''); G.ui.hold(null); P.digging = false; }
      }
    }
    if (this.stage === 'closed') {
      // (for two: the last wave hatches when both nests are closed. Whoever was first ended the other one's life in the middle of her way up the beach)
      const Q = G.coop && G.coop.world.nestOpen(this.waitT);
      if (!Q) { this.stage = 'done'; G.ui.tips(''); this.finale(); }
      else { if (!this.waitT) { G.ui.setObjective('Her nest is safe'); G.ui.tips(`Waiting for ${Q.name} to finish hers`); } this.waitT += dt; }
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

  // which light is which: its name over each, once she is up the beach
  nameSites() {
    const G = this.game, on = this.stage === 'crawl' && this.siteTip && G.state === 'play';
    this.tags ||= this.sites.map((s) => { const d = document.createElement('div'); d.className = 'coop-pop key-tag site-tag'; d.textContent = s.id === 'dunes' ? 'By the dunes' : 'On the open beach'; document.body.appendChild(d); return d; });
    this.sites.forEach((s, i) => {
      const v = _site.set(s.x, groundHeight(s.x, s.z) + 2.1, s.z), t = this.tags[i]; v.project(G.camera);
      t.style.opacity = on && v.z < 1 && Math.abs(v.x) < 0.97 ? '1' : '0'; // (behind her: none)
      t.style.transform = `translate(${((v.x + 1) / 2) * innerWidth}px, ${Math.max(90, ((1 - v.y) / 2) * innerHeight)}px) translate(-50%, -100%)`;
    });
  }
  unname() { for (const t of this.tags || []) t.remove(); this.tags = []; }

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
    // the 28th of August again: the same setting moon she hatched under
    this.stage = 'finale';
    const sx = this.site ? this.site.x : NEST.x, sz = this.site ? this.site.z : NEST.z;
    const c = new THREE.Vector3(sx, groundHeight(sx, sz), sz);
    // (the volunteers stake the nest wherever she left it)
    if (G.landmarks && G.landmarks.stakes) G.landmarks.stakes.position.set(sx - NEST.x, c.y - groundHeight(NEST.x, NEST.z), sz - NEST.z);
    G.rig.override = { pos: c.clone().add(new THREE.Vector3(2.2, 1.3, 2.8)), look: c.clone().add(new THREE.Vector3(0, 0.2, -1.5)), fov: 54, follow: 2, lambda: 40 };
    G.rig.blend = 1;
    G.rig.pos.copy(G.rig.override.pos); G.rig.look.copy(G.rig.override.look);
    await G.unseen(() => { G.setLight('finale'); G.setSky('dawn'); });
    G.audio.intensity = 0.8;
    G.ui.fade(0, 1800);
    // the sand stirs, then they erupt
    for (let k = 0; k < 14; k++) {
      G.particles.sand.burst(c.clone().add(new THREE.Vector3(rand(-0.6, 0.6), 0.05, rand(-0.6, 0.6))), 6, 1.2, 0.7, 0.05, null, 1);
      await G.sleep(0.12);
    }
    const n = clutchOf((this.site && this.site.id) || G.stats.site || 'dunes', G.stats.plastic);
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
    G.player.bounds = null; G.eggs.mesh.material.color.setHex(0xb9ad94);
    this.unname();
    if (this.shimmer2) { G.scene.remove(this.shimmer2); this.shimmer2 = null; }
    if (G.landmarks && G.landmarks.stakes) G.landmarks.stakes.position.set(0, 0, 0);
  }
}

export { SPECIES, lerp, smoothstep };
