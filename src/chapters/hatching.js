// Chapter id 0, Hatching: the egg and the climb out of the nest.
import * as THREE from 'three';
import { Chapter, updateRunner } from './base.js';
import { groundHeight, WORLD } from '../world/terrain.js';
import { rand, clamp, lerp, smoothstep, damp, mulberry32, wrapAngle, TAU } from '../core/util.js';
import { NEST_TALL, ROOF_Y } from '../world/nestInterior.js';
import { TUNE } from '../tuning.js';

const NEST = WORLD.nest;
const nestY = () => groundHeight(NEST.x, NEST.z);
// ============================================================== I Hatching
// Seen through her own eyes. Sea turtle eggs are soft and leathery: she slits the
// shell with her egg tooth, pushes out into the dark chamber the clutch shares, and
// then climbs with her siblings, all of them digging together, until the roof of
// sand gives way and there is sky.
const DAWN = new THREE.Color(1.0, 0.8, 0.64);
const CH_R = 0.86; // how far out the eggs lie
const LANE = 0.19; // two of them climb side by side, each so far from the middle of the shaft
const AHEAD = 0.62; // how far up she looks at the place where she cuts
const _c = new THREE.Vector3(), _w = new THREE.Vector3(), _a = new THREE.Vector3();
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
    G.lookFree = true;
    this.viewWas = G.rig.view;
    G.rig.view = 'first';
    G.rig.noClip = true;
    G.rig.inside = null; // (inside the egg the lens is hers alone; the chamber's walls hold it once she is out)
    G.rig.override = null;
    P.placeAt(this.eggPos.clone().add(new THREE.Vector3(0, -0.035, 0.03)), Math.PI, 'locked');
    P.pitch = AHEAD; P.aimPitch = AHEAD;
    P.displayScale = 0.6;
    this.stage = 'dark';
    this.taps = 0; this.push = 0; this.prog = 0; this.wob = 0; this.pulse = 0; this.climbers = [];
    // (the first thing she sees is the light through the shell. It used to be herself, chin on her chest: a belly and two hind flippers upside down
    // under the name of the chapter. Whoever looks down still sees all of that)
    this.age = 0; this.cut = 0; this.lookX = 0; this.lookY = 0; this.idle = 0; this.setYaw = null; this.beat = 0; this.mate = 0; this.gone = 0; this.torn = 0; this.warm = 0;
    this.warmth ||= N.caveU.uWarm.value.clone(); N.caveU.uWarm.value.copy(this.warmth);
    { const EU = N.eggU; EU.uDent.value = EU.uCrack.value = EU.uWob.value = EU.uPulse.value = EU.uMate.value.w = 0; EU.uGlow.value = 0.3; N.openEgg(0, 0); }
    this.curl(0); P.syncModel(0); this.curl(0); P.syncModel(0);
    G.rig.snap(P);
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
    this.age += dt; this.mate = Math.max(0, this.mate - dt * 1.8);
    if (inEgg) {
      this.curl(dt);
      // (her heart, a little quicker with every slit)
      if ((this.beat -= dt) <= 0) { this.beat = lerp(1.25, 0.62, clamp((this.taps + this.push * 2) / 8, 0, 1)); G.audio.heartbeat(0.4); }
    }
    if (this.stage === 'pip' && I.action) {
      const n = ++this.taps;
      this.wob = 1; this.pulse = 1;
      G.audio.slit((n - 1) / 5);
      if (n % 2) G.audio.chirp();
      if (n > 3) G.audio.flap(0.3 + 0.12 * n);
      G.rig.shake(0.006 + 0.0012 * n);
      // dust in the new light, and from the fifth on sand that finds its way in
      N.cutDir(_c); for (let i = 0; i < 5 + n * 2; i++) G.particles.sand.spawn(this.eggPos.x + _c.x * this.eggR * 0.8 + rand(-0.05, 0.05), this.eggPos.y + _c.y * this.eggR * 0.8 + rand(-0.03, 0.05), this.eggPos.z + _c.z * this.eggR * 0.8 + rand(-0.02, 0.04), rand(-0.05, 0.05), n > 4 ? rand(-0.3, 0) : rand(-0.08, 0.04), rand(0, 0.12), rand(0.5, 1), n > 4 ? rand(0.003, 0.008) : rand(0.0015, 0.004));
      if (G.parts && G.net.joined) G.parts.traffic.say('peck', { n });
      if (n === 3) G.ui.setObjective('Almost through. Keep cutting');
      if (n >= 6) {
        this.stage = 'push';
        G.ui.setObjective('Push free of the shell');
        G.ui.prompt('Hold Space to push');
      }
    }
    this.cut += (this.taps - this.cut) * Math.min(1, dt * 15); if (this.taps - this.cut < 0.004) this.cut = this.taps;
    if (inEgg) EU.uCrack.value = Math.min(1, this.cut / 6 + 0.012 * this.wob);
    if (this.stage === 'push') {
      const held = I.actionHeld;
      this.push = clamp(this.push + (held ? dt / 2.4 : -dt / 5), 0, 1);
      if (held) { this.wob = Math.max(this.wob, 0.45); this.pulse = Math.max(this.pulse, 0.6); if (Math.random() < dt * 5) G.audio.dig(); }
      while (this.torn < 5 && this.push > 0.05 + this.torn * 0.11) { this.torn++; G.audio.flap(0.7 + 0.1 * this.torn); G.rig.shake(0.008); }
      G.ui.hold(this.push);
      if (this.push >= 1) this.toChamber();
    }
    const open = clamp(this.push / (TUNE.egg.leave + 0.04), 0, 1);
    if (inEgg) N.openEgg(this.cut, open);
    EU.uMate.value.w = 0.9 * this.mate * this.mate;
    // the light of the egg falls out into the chamber as it opens, and dies down once she has left it behind. The shell sinks in on itself
    this.gone = inEgg ? 0 : this.gone + dt;
    const out = Math.exp(-this.gone / 1.6); this.warm = inEgg ? smoothstep(0, 0.9, open) : this.warm;
    N.caveU.uWarm.value.copy(this.warmth).multiplyScalar(1 + TUNE.egg.warm * this.warm * out);
    if (!inEgg) { EU.uGlow.value = 0.06 + 0.24 * out; EU.uDent.value = smoothstep(0, 1.4, this.gone); N.openEgg(6, 1); }
    // the eggs beside hers: slit first, a dark line down from the top, and then they are out
    for (const e of this.sibEggs) if (e.go > 0) { e.go -= dt; e.crack = clamp(1 - e.go / 1.2, 0, 1); if (Math.random() < dt * 5) e.wob = Math.max(e.wob, 0.5); if (e.go <= 0) this.hatchSibling(e); } else if (e.hatched && e.sq < 1) e.sq = Math.min(1, e.sq + dt * 0.8); // (and what is left sinks in)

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
      // (two of them climb side by side. In the very same place each had the other round her lens: hollow shells and a pair of eyes)
      const lane = G.coop && G.coop.on ? (G.net.slot ? LANE : -LANE) : 0;
      P.pos.x = damp(P.pos.x, F.x - 0.1 * (1 - k) + drift + lane, 3, dt);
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
      while (this.hatched < want) { const e = this.sibEggs[this.hatched++]; if (!e.go) e.go = 1.2; }
      for (const c of this.climbers) {
        const a = c.a;
        c.t += dt;
        const reach = Math.min(P.pos.y + c.lead, F.y + ROOF_Y - 0.26);
        c.y = damp(c.y, Math.max(c.y0, lerp(c.y0, reach, smoothstep(0, 1, clamp(c.t * 0.45, 0, 1)))), 3, dt);
        // (never through her head, never into the sand: they keep to the wall of the shaft)
        const near = 1 - smoothstep(0.12, 0.42, Math.abs(c.y - P.pos.y)), most = N.wallAt(c.y - F.y) - a.size * 0.52;
        this.room(c, Math.min(most, Math.max(c.r, 0.36 + 0.14 * near)), c.ang + c.t * 0.12 * c.way, most, a.size, dt); const cr = c.cr, ang = c.at;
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
    // (and should the lens come into the other one after all, she turns clear as glass before it is there: player.js)
    for (const o of G.players) if (o !== P) { const l = o.model.group.worldToLocal(_c.copy(G.camera.position)); o.clear = smoothstep(1.05, 1.7, Math.hypot(l.x / 0.5, (l.y - 0.03) / 0.3, (l.z - 0.08) / 0.78)); }
  }

  // Where a sibling climbs: at this angle and so far from the middle of the shaft, and out of the way of the lens: nearer to the wall if that is enough, else round it
  room(c, cr, ang, most, size, dt) {
    const L = this.game.camera.position, F = this.floor, lx = L.x - F.x, lz = L.z - F.z, lr = Math.hypot(lx, lz), up = (c.y - L.y) / (size * 1.25), need = Math.abs(up) < 1 ? size * 0.92 * Math.sqrt(1 - up * up) : 0; let da = 0;
    if (need > 0) {
      const d = wrapAngle(ang - Math.atan2(lz, lx)), h = need * need - (lr * Math.sin(d)) ** 2;
      if (h > 0 && Math.abs(cr - lr * Math.cos(d)) < Math.sqrt(h)) cr = Math.min(most, lr * Math.cos(d) + Math.sqrt(h));
      if (cr * cr + lr * lr - 2 * cr * lr * Math.cos(d) < need * need - 1e-4 && lr > 0.02) {
        const D = Math.acos(clamp((cr * cr + lr * lr - need * need) / (2 * cr * lr), -1, 1)); if (Math.abs(d) > 0.35 || !c.side) c.side = d < 0 ? -1 : 1;
        da = c.side * D - d;
      }
    }
    c.cr = Math.min(most, damp(c.cr ?? cr, cr, 9, dt)); c.da = damp(c.da ?? da, da, 9, dt); c.at = ang + c.da;
  }

  // Curled up in the egg. The lens is put where it sees the place she cuts at, a little behind the middle of the egg, and stays inside until
  // the way is open; then it goes out through it. She is put where that lens is her eye (cameraRig.js works the other way round)
  curl(dt) {
    const G = this.game, P = G.player, N = G.nestInterior, T = TUNE.egg, w = this.wob, u = this.push, R = this.eggR, t = G.time;
    // she may look about: what the mouse has turned since the last frame is kept, and let go of again after a while
    if (this.setYaw !== null) { const dx = P.aimYaw - this.setYaw, dy = P.aimPitch - this.setPitch; if (Math.abs(dx) + Math.abs(dy) > 1e-5) { this.lookX += dx; this.lookY += dy; this.idle = 0; } }
    this.idle += dt;
    if (this.idle > T.rest) { this.lookX = damp(this.lookX, 0, 2.4, dt); this.lookY = damp(this.lookY, 0, 2.4, dt); }
    const base = AHEAD - u * 0.12; this.lookX = clamp(this.lookX, -T.side, T.side); this.lookY = clamp(this.lookY, T.down - base, T.up - base);
    P.aimYaw = this.setYaw = Math.PI + this.lookX + Math.sin(t * 0.6) * 0.05; P.aimPitch = this.setPitch = base + this.lookY + Math.sin(t * 0.43) * 0.03;
    P.yaw = Math.PI + Math.sin(t * 7) * 0.05 * w; P.pitch = AHEAD - u * 0.3; P.roll = Math.sin(t * 9) * 0.1 * w;
    P.displayScale = 0.6 + 0.4 * smoothstep(0.7, 1, u);
    P.stroke += dt * (0.25 + w * 2.2 + u * 1.6); P.amp = 0.2 + 0.8 * Math.max(w, u > 0.02 ? 0.8 : 0); P.glide = 0.5 * (1 - w);
    const s = P.size * P.displayScale, gone = smoothstep(T.leave, 1, u), at = R * (-T.back + 0.06 * w * w + 0.1 * smoothstep(0, T.leave, u) * (1 - gone) + (T.out + T.back) * gone);
    N.cutDir(_c); _w.copy(this.eggPos).addScaledVector(_c, at); P.aimDir(_a);
    // (cameraRig, first person: the lens is headPos + 0.19 up - 0.1 along the way she looks, all of it in her lengths)
    const hx = P.headPos.x - P.pos.x, hy = P.headPos.y - P.pos.y, hz = P.headPos.z - P.pos.z;
    P.pos.set(_w.x - hx + _a.x * s * 0.1, _w.y - hy - s * 0.19 + _a.y * s * 0.1, _w.z - hz + _a.z * s * 0.1);
    // she lies in the light that comes through the shell in front of her, and more of it comes in with every slit
    N.fill.position.copy(this.eggPos).addScaledVector(_c, R * 0.72); N.fill.position.y += R * 0.12; N.fill.intensity = T.lamp * (0.8 + 0.5 * clamp(this.cut / 6, 0, 1) + 0.6 * smoothstep(0, 0.6, u) + 0.25 * this.pulse);
  }
  // the other one is at it too, in the egg beside hers: a glow through the wall on that side, and a tick from there
  heardPeck(n) { if (!this.game.inEgg) return; this.mate = 1; this.wob = Math.max(this.wob, 0.18); this.game.audio.slit((n - 1) / 5, true); }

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
    G.ui.prompt('Hold W or Space to climb');
    G.ui.setObjective('Dig up through the sand with your siblings');
    G.ui.tips('<b>Mouse</b> look around<br><b>W</b> or <b>Space</b> climb<br><b>V</b> change view');
    G.audio.chirp();
    G.lookFree = true;
    P.aimPitch = Math.max(P.aimPitch, 0.75); // (up, where she is going)
    P.lockAnim = null;
    G.rig.inside = (p) => N.keepIn(p, 0.05, G.rig.view === 'first' ? 0.1 : 0.6); // (the third person's lens stays over the pile of eggs)
    // her own shell is left behind, open, and sinks in on itself. Two of those beside it are being slit just now
    N.show(true, true);
    this.sibEggs.filter((e) => e.pos.z < this.eggPos.z + 0.1).sort((a, b) => b.pos.y - a.pos.y).slice(0, 2).forEach((e, i) => { e.go = 0.9 + i * 0.7; });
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
    for (const o of G.players) o.clear = null;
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
