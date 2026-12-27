// Chapter id 0, Hatching: the egg and the climb out of the nest.
import * as THREE from 'three';
import { Chapter, updateRunner } from './base.js';
import { groundHeight, WORLD } from '../world/terrain.js';
import { rand, clamp, lerp, smoothstep, damp, mulberry32, TAU } from '../core/util.js';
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
  static meta = { title: 'Hatching', sub: 'Before dawn on Casey Key, under half a meter of sand, something stirs', mood: 'night' };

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
