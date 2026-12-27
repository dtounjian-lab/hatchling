// What people do on this beach, and what that is to a hatchling: the four wheeler of the patrol that comes by every half a minute or so, and by
// day young people who skim over the wash on a board. The one who leads says when, where and which way (`drive`, `skim`), with a time that is the
// same in both windows. From there on everything is worked out from that time (standins.js), and each window judges what happens to its own turtle.
// It also keeps the words about being held (play/grab.js): who may be hunted, who was taken, a partner who pulls from below.
import * as THREE from 'three';
import { Part } from '../core/part.js';
import { U } from '../core/shared.js';
import { TUNE } from '../tuning.js';
import { seize } from '../play/grab.js';
import { beachY, groundHeight } from '../world/terrain.js';
import { clamp, rand, smoothstep, damp } from '../core/util.js';
import { FourWheeler, Skimboarders } from './standins.js';
import { SelfView } from '../player/selfView.js';
const RUN = /run|drop/, BOARD = /skim|glide|carve/; // (what a skimboarder is at, whichever model tells it)

const M = 3.74; // world units in a meter, for people and machines on this beach (the gulls have the same)
const HALF_TRACK = 0.47 * M, HALF_BASE = 0.64 * M;
const _v = new THREE.Vector3(), _r = new THREE.Vector3();

export class BeachTraffic extends Part {
  static id = 'traffic';

  constructor(game) {
    super(game);
    const L = game.beachLife, G = game;
    this.told = ''; this.how = 'run'; this.nextDrive = this.nextSkim = 0; this.n = 0; this.side = 1; this.flat = 0; this.pace = 0; this.ruts = [null, null]; this.seen = false;
    // the hunters of a beach the clutch has left: who may still be hunted there (run.js says when that is: `peace`)
    this.eyes = new SelfView(game); // (her own body in her own eyes: it hangs on the game here, so that main.js need not know of it)
    if (L) L.awake = (p) => { const C = G.chapter; return !!C && C.ready !== false && p.mode === 'land' && p.pos.z > 2 && !(p === G.player && (C.caughtLock || C.grab || !p.control)); };
  }

  async load(tier) {
    const S = this.game.scene, q = tier && tier.id ? tier.id : tier;
    const quad = new FourWheeler(S, { scale: M }), folk = new Skimboarders(S, { scale: M });
    await Promise.all([quad.load(q), folk.load(q)]); this.quad = quad; this.folk = folk;
  }

  // 'run' the chapters of the beach, 'off' nobody comes, 'comb' the beach of a grown up turtle or a game that wants them anywhere
  set(how) { this.how = how; if (how === 'off') this.clear(); }
  get lead() { return this.game.net.isHost; }
  // is there anybody on the sand they could meet?
  get open() {
    const G = this.game, i = G.chapterIndex, C = G.chapter;
    if (!this.quad || !C || this.how === 'off' || G.state !== 'play' || (this.how !== 'comb' && (i < 1 || i > 3)) || C.ready === false || C.gone) return false;
    return G.players.some((p) => p.mode === 'land' && p.pos.z > -1);
  }

  clear() {
    if (this.quad) this.quad.stop(); if (this.folk) this.folk.stop(); this.pass = this.lane = null; this.ruts = [null, null]; this.lamps(0); this.game.audio.quad(0); this.game.audio.hiss(0); this.unflat();
  }
  onChapter(i, soft) {
    const G = this.game; if (G.rig.override && G.rig.override.air) G.rig.override = null; this.ring(false); if (G.beachLife) G.beachLife.calm = false;
    if (!soft || i < 1 || i > 3) { this.clear(); this.nextDrive = this.nextSkim = 0; }
    if (!this.lead) this.say('need');
  }
  onDeath() { this.unflat(); }
  rest() { this.ring(false); this.clear(); this.nextDrive = this.nextSkim = 0; }

  // what the window that moves the hunters has to know of her: how often she was taken, whether she dodges everything, whether they fear her
  me() {
    const P = this.game.player, B = this.game.parts.comb, d = [P.mercy || 0, P.sharp || 0, B && B.shark ? 1 : 0]; P.scary = !!d[2];
    if (d.join() === this.told) return;
    this.told = d.join(); this.say('me', { d });
  }
  hear(k, d, from) {
    const G = this.game, far = from !== null ? G.players.find((p) => p.remote) : null;
    if (k === 'me' && far && Array.isArray(d.d)) { far.mercy = d.d[0]; far.sharp = d.d[1]; far.scary = !!d.d[2]; }
    else if (k === 'peck' && far && G.chapter && G.chapter.heardPeck) G.chapter.heardPeck(d.n);
    else if (k === 'took' && far && G.beachLife.lead) G.beachLife.leaveSlot(d.by, d.i);
    else if (k === 'pull' && far && G.chapter && G.chapter.grab && G.chapter.grab.stage !== 'fall') { const g = G.chapter.grab; g.m += TUNE.grab.pull; g.dip += TUNE.grab.jerk * 1.5; g.kick = Math.max(g.kick, 0.6); G.beachLife.jolt(G.player); }
    else if (k === 'need' && far && this.lead) { this.told = ''; if (this.pass) this.say('drive', this.pass); if (this.lane) this.say('skim', this.lane); }
    else if (k === 'drive' && this.quad && !(this.pass && this.pass.n === d.n && this.quad.state.active)) this.drive(d);
    else if (k === 'skim' && this.folk && !(this.lane && this.lane.n === d.n)) { this.lane = { n: d.n, t0: d.t0, x: d.x, z: d.z, dir: d.dir, count: d.count, seed: d.seed }; this.folk.start(this.lane); this.metS = [0, 0]; this.stepS = [-1, -1]; }
  }

  update(dt) {
    const G = this.game, C = G.chapter;
    G.beachLife.calm = !!(C && C.peace);
    this.me();
    if (C && C.grab && C.heldPose) C.heldPose(dt);
    this.help();
    if (!this.quad) return;
    this.plan(dt);
    this.quad.update(dt, G.time, G.camera); this.folk.update(dt, G.time, G.camera);
    this.wheels(dt); this.boards(dt); this.pressed(dt);
  }

  // ------------------------------------------------------------------ who comes next (the one who leads decides)
  plan(dt) {
    const G = this.game, P = G.player, T = TUNE.traffic, S = TUNE.skim, t = G.time;
    this.pace += (clamp(P.vel ? P.vel.z : 0, -3, 3) - this.pace) * Math.min(1, dt * 0.7);
    if (!this.lead) return;
    if (!this.open) { if (this.nextDrive && t > this.nextDrive - 2) this.nextDrive = t + 2; if (this.nextSkim && t > this.nextSkim - 3) this.nextSkim = t + 3; return; }
    if (!this.nextDrive) this.nextDrive = t + T.first;
    if (!this.nextSkim) this.nextSkim = t + S.first;
    if (t >= this.nextDrive && !this.quad.state.active) {
      const w = this.whom(), eta = T.half / T.speed; this.side = -this.side;
      // where she will be when it is there, if she keeps going as she does now: now and then a wheel comes along right there, oftener the line lies beside her
      const mean = Math.random() < T.aim, there = clamp(w.pos.z + (w === P ? this.pace : -1.6) * eta, T.band[0], T.band[1]), off = mean ? HALF_TRACK + rand(-0.4, 0.4) : rand(T.stray[0], T.stray[1]);
      const [z0, z1] = this.line(there + off * (Math.random() < 0.5 ? -1 : 1), w.pos.x, this.side, mean ? null : there);
      this.nextDrive = t + rand(T.every[0], T.every[1]);
      this.say('drive', { n: ++this.n, t0: t, dir: this.side, z0, z1, seed: 1 + Math.floor(Math.random() * 1e6) });
    }
    const sun = G.skyClock && G.skyClock.on && G.skyClock.now ? G.skyClock.now.sunEl : G.day > 0.5 ? 40 : -10;
    if (t >= this.nextSkim && !this.lane) {
      if (sun < S.sun || U.uRain.value > 0.15 || this.how === 'off') { this.nextSkim = t + 6; return; }
      const w = this.whom(), dir = Math.random() < 0.5 ? 1 : -1; this.nextSkim = t + rand(S.every[0], S.every[1]);
      // (the middle of the skim is about where she is, give or take)
      this.say('skim', { n: ++this.n, t0: t, x: clamp(w.pos.x, -30, 30) + rand(-6, 6) - dir * 27, z: rand(S.lane[0], S.lane[1]), dir, count: Math.random() < S.two ? 2 : 1, seed: 1 + Math.floor(Math.random() * 1e6) });
    }
  }
  whom() { const L = this.game.players.filter((p) => p.mode === 'land' && p.pos.z > -1); return L.length ? L[Math.floor(Math.random() * L.length)] : this.game.player; }
  // a line up the beach as near to the wanted one as the big rocks and logs allow. It may slant a little (beside: it is not meant to go through there)
  line(at, px, side, beside = null) {
    const G = this.game, B = TUNE.traffic.band, big = [...(G.obstacles || []), ...(G.cover || [])].filter((o) => o && o.z > 4 && o.z < 56 && (o.r || 0) > 0.55);
    let best = null;
    for (let i = 0; i < 160; i++) {
      const a = clamp(at + (i ? rand(-1, 1) * (0.5 + i * 0.07) : 0), B[0], B[1]), s = i ? rand(-1, 1) * 0.1 : 0; let bad = 0;
      // (a stone far off along the beach matters less than one she sees it go over)
      for (const o of big) { const d = Math.abs(o.z - (a + (o.x - px) * s)) - (o.r || 1); if (d < 2.5 && Math.abs(o.x) < 74) bad += (2.5 - d) * clamp(1.4 - Math.abs(o.x - px) / 50, 0.1, 1); }
      const cost = bad * 4 + Math.abs(a - at) * 0.35 + Math.abs(s) * 6 + (beside === null ? 0 : Math.max(0, 3.4 - Math.abs(a - beside)) * 2.5); if (!best || cost < best.cost) best = { cost, a, s, bad };
    }
    this.lastLine = best; const H = TUNE.traffic.half; return [best.a + (-side * H - px) * best.s, best.a + (side * H - px) * best.s];
  }

  drive(d) {
    const T = TUNE.traffic; this.pass = { n: d.n, t0: d.t0, dir: d.dir, z0: d.z0, z1: d.z1, seed: d.seed }; this.ruts = [null, null]; this.met = 0; this.low = 99; this.beat = 0;
    this.quad.start({ seed: d.seed, t0: d.t0, from: { x: -d.dir * T.half, z: d.z0 }, to: { x: d.dir * T.half, z: d.z1 }, speed: T.speed });
  }

  // ------------------------------------------------------------------ the four wheeler, from where she is
  wheels(dt) {
    const G = this.game, P = G.player, T = TUNE.traffic, Q = this.quad.state, A = G.audio;
    if (!Q.active) { if (this.pass) { this.pass = null; this.lamps(0); A.quad(0); } return; }
    const d = Math.hypot(Q.pos.x - P.pos.x, Q.pos.z - P.pos.z), dx = Q.dir.x, dz = Q.dir.z;
    // its ruts, behind the back wheels and nowhere else
    for (let i = 0; i < 2; i++) {
      const W = Q.wheels[2 + i], R = (this.ruts[i] ||= { x: W.x, z: W.z }); let gx = W.x - R.x, gz = W.z - R.z, l = Math.hypot(gx, gz);
      if (l > 12) { R.x = W.x; R.z = W.z; l = 0; } // (a window that slept)
      while (l >= 1.6) { gx /= l; gz /= l; if (W.onGround && Math.abs(R.x) < 60) G.tracks.rut(R.x + gx * 0.8, R.z + gz * 0.8, Math.atan2(gx, gz)); R.x += gx * 1.6; R.z += gz * 1.6; gx = W.x - R.x; gz = W.z - R.z; l = Math.hypot(gx, gz); }
      if (d < 40 && Math.random() < dt * 34) { const s = Q.speed; G.particles.sand.spawn(W.x - dx * 0.9, beachY(W.x, W.z) + 0.1, W.z - dz * 0.9, -dx * s * rand(0.1, 0.32) + rand(-0.6, 0.6), rand(1.2, 3.4), -dz * s * rand(0.1, 0.32) + rand(-0.6, 0.6), rand(0.4, 0.8), rand(0.04, 0.13), null); }
    }
    // heard long before it is seen, from its own side, higher as it comes and lower as it goes
    const land = P.mode === 'land' || P.mode === 'locked', v = clamp(1 - d / T.hear, 0, 1), near = clamp(1 - d / 16, 0, 1);
    _v.set(Q.pos.x - G.camera.position.x, 0, Q.pos.z - G.camera.position.z).normalize(); _r.set(1, 0, 0).applyQuaternion(G.camera.quaternion);
    const come = d > 0.1 ? ((P.pos.x - Q.pos.x) * dx + (P.pos.z - Q.pos.z) * dz) / d : 0;
    A.quad(Math.pow(v, 1.7) * (land ? 1 : 0.4), 1 + 0.11 * come * smoothstep(1, 8, d), clamp(_v.dot(_r), -1, 1) * 0.85 * smoothstep(1, 7, d), near);
    const dark = Math.max(1 - U.uDay.value, U.uRain.value * 0.35); this.lamps(dark, Q, dx, dz);
    if (land && !this.told1 && v > 0.12 && come > 0) { this.told1 = true; G.ui.toast('Something is coming. Listen where', 'meh'); }
    // the sand hops, the gulls that rest on it leave, the clutch scatters out of its way
    if (land && d < T.feel) {
      const k = 1 - d / T.feel; if (Math.random() < dt * 60 * k) { const a = rand(0, 6.28), r = rand(0.2, 1.7), x = P.pos.x + Math.cos(a) * r, z = P.pos.z + Math.sin(a) * r; G.particles.sand.spawn(x, beachY(x, z) + 0.01, z, 0, rand(0.35, 0.9) * (0.4 + k), 0, 0.28, rand(0.015, 0.04), null); }
      if (k > 0.45) G.rig.shake(0.03 * k * k);
      this.beat -= dt; if (come > 0 && this.beat <= 0) { this.beat = 0.62 - 0.22 * k; A.thump(0.16 + 0.2 * k); }
    }
    if (G.beachLife.lead) for (const g of G.beachLife.gulls) if (g.state === 'loaf' && Math.hypot(g.pos.x - Q.pos.x, g.pos.z - Q.pos.z) < T.feel * 0.6) { g.state = 'flush'; g.t = 0; A.gull(clamp(1.2 - g.pos.distanceTo(P.pos) / 40, 0.1, 1) * 0.7); }
    if (G.crowd) for (const a of G.crowd.agents) if (a.active && (a.state === 'run' || a.state === 'emerge')) {
      const ax = a.pos.x - Q.pos.x, az = a.pos.z - Q.pos.z, on = ax * dx + az * dz, off = ax * -dz + az * dx; if (on > -3.5 && on < 13 && Math.abs(off) < 3.4) { const s = (off >= 0 ? 1 : -1) * (3.6 - Math.abs(off)) * 2.6 * dt; a.pos.x += -dz * s; a.pos.z += dx * s; }
    }
    if (P.mode === 'land') this.meet(Q, dx, dz, d);
  }

  // is she under it, under a wheel, or just beside it?
  meet(Q, dx, dz, d) {
    const G = this.game, P = G.player, C = G.chapter, T = TUNE.traffic;
    if (this.met || !P.alive || this.flat || (C && (C.grab || C.caughtLock))) return;
    const px = P.pos.x - Q.pos.x, pz = P.pos.z - Q.pos.z, on = px * dx + pz * dz, off = px * -dz + pz * dx;
    if (d < 9) for (const W of Q.wheels) { const wx = P.pos.x - W.x, wz = P.pos.z - W.z, a = Math.abs(wx * dx + wz * dz), b = Math.abs(wx * -dz + wz * dx); this.low = Math.min(this.low, Math.max(0, Math.hypot(Math.max(0, a - T.press), Math.max(0, b - T.wheel)))); if (W.onGround && a < T.press && b < T.wheel && P.pos.y - groundHeight(P.pos.x, P.pos.z) < 1.2) { this.met = 1; return this.hit('wheel', Q.pos); } }
    if (on < HALF_BASE + 1.6 && on > -HALF_BASE - 1.4 && Math.abs(off) < T.under) this.overT = G.time;
    if (on < -HALF_BASE - 0.8 && on > -9) { // it has passed
      this.met = 1; const over = G.time - (this.overT || -9) < 1, side = Math.abs(off) - HALF_TRACK - 0.47;
      if (P.invuln > 0) return;
      if (over) this.near('over', 0); else if (side < T.close) this.near('wheel', side);
    }
  }
  near(how, d) { const G = this.game, C = G.chapter; if (C && C.dodged) C.dodged(how, d); else { G.player.stamina = 1; G.ui.toast(how === 'over' ? 'It went right over you' : 'That was close!', 'good'); } }

  // A wheel, a foot or a board has her. What protects her is asked first, then the caught screen, and if that will not have her she is pressed
  // into the sand for a moment and pops out again
  hit(how, from) {
    const G = this.game, P = G.player, r = seize(G, { how, by: null, pos: P.pos.clone(), carry: null });
    if (r === 'safe') return;
    if (r === 'shield') { P.invuln = Math.max(P.invuln, TUNE.traffic.peace); G.rig.shake(0.35); G.audio.thump(1); return; }
    this.flat = 0.001; this.gone = r === 'caught'; this.flatAt = P.pos.clone(); this.flatYaw = P.yaw; P.mercy = Math.min(TUNE.mercy.steps, (P.mercy || 0) + 1); this.me();
    P.landSpeed = 0; P.control = false; G.rig.shake(0.7); G.audio.thump(1.2); G.audio.flump(1); G.ui.hurtFlash(0.5);
    if (r === 'drop') { G.stats.caught = (G.stats.caught || 0) + 1; G.ui.toast(how === 'wheel' ? 'The wheel pressed you right into the sand' : how === 'board' ? 'The board went right over you' : 'A big foot came down on you', 'bad'); }
    for (let i = 0; i < 60; i++) { const a = rand(0, 6.28), s = rand(0.6, 2.4); G.particles.sand.spawn(P.pos.x + Math.cos(a) * 0.2, P.pos.y, P.pos.z + Math.sin(a) * 0.2, Math.cos(a) * s, rand(0.6, 2.4), Math.sin(a) * s, rand(0.4, 0.8), rand(0.03, 0.1), null); }
    // (a print of her in the sand, flippers and all)
    G.tracks.pit(P.pos.x, P.pos.z, P.size * 0.62, 0.62, 0.7); for (const s of [-1, 1]) G.tracks.step(P.pos, P.yaw, P.size * 1.25, s);
  }
  pressed(dt) {
    if (!this.flat) return; const G = this.game, P = G.player, T = TUNE.traffic; this.flat += dt;
    if (P.pos.distanceTo(this.flatAt) > 1.5 || P.mode === 'swim') return this.unflat();
    const t = this.flat, k = this.gone ? 1 : smoothstep(T.flat, T.flat - 0.12, t) - 0.5 * Math.sin(clamp((t - T.flat) / 0.35, 0, 1) * Math.PI), m = P.model && P.model.group;
    P.pos.x = this.flatAt.x; P.pos.z = this.flatAt.z;
    if (m) { const s = 1 - 0.68 * k; m.scale.y *= s; m.scale.x *= 1 + 0.16 * k; m.scale.z *= 1 + 0.1 * k; m.position.y -= P.size * 0.07 * k; }
    if (this.gone) { if (t > 4) this.unflat(); return; }
    if (t > T.flat && !this.popped) { this.popped = true; P.hopT = 0.5; G.audio.pop(0.9); G.particles.sand.burst(P.pos, 40, 1.9, 0.7, 0.07, null, 1.8); }
    if (t > T.flat + 0.35) { this.unflat(); P.invuln = Math.max(P.invuln, T.peace); }
  }
  unflat() { if (!this.flat) return; this.flat = 0; this.popped = false; const G = this.game; if (!this.gone && !(G.chapter && (G.chapter.grab || G.chapter.caughtLock)) && G.state === 'play') G.player.control = true; this.gone = false; }

  // The two lamps that belong to the glowing jellies stand still on the beach: they are lent to the machine while it is here
  lamps(k, Q, dx, dz) {
    const L = this.game.jellyLamps; if (!L) return;
    if (!Q) { if (this.lit) { this.lit = false; for (const l of L) { l.intensity = 0; l.distance = 16; l.decay = 1.5; } } return; }
    this.lit = true; const T = TUNE.traffic, d = Math.hypot(Q.pos.x - this.game.player.pos.x, Q.pos.z - this.game.player.pos.z), on = k * smoothstep(T.hear, T.see, d);
    L.forEach((l, i) => { const s = i ? -1 : 1, f = 7.2 + i * 0.6, x = Q.pos.x + dx * f + dz * s * 1.5, z = Q.pos.z + dz * f - dx * s * 1.5; l.position.set(x, groundHeight(x, z) + 2.1, z); l.color.setRGB(1, 0.86, 0.62); l.distance = 24; l.decay = 1.3; l.intensity = 17 * on; });
  }

  // ------------------------------------------------------------------ the skimboarders, from where she is
  boards(dt) {
    const G = this.game, P = G.player, S = TUNE.skim, C = G.chapter; let hiss = 0;
    if (!this.lane) return;
    let any = false;
    this.folk.state.forEach((s, i) => {
      if (!s.active) return; any = true;
      const d = Math.hypot(s.pos.x - P.pos.x, s.pos.z - P.pos.z), run = RUN.test(s.phase), board = BOARD.test(s.phase), px = P.pos.x - s.pos.x, pz = P.pos.z - s.pos.z, on = px * s.dir.x + pz * s.dir.z, off = Math.abs(px * -s.dir.z + pz * s.dir.x);
      if (board) { hiss = Math.max(hiss, clamp(1 - d / 30, 0, 1) * clamp(s.speed / 8, 0, 1)); if (Math.random() < dt * 50 && s.speed > 2) G.particles.splash.spawn(s.pos.x + s.dir.x * rand(-1.5, 2), s.pos.y + 0.06, s.pos.z + rand(-1, 1), s.dir.x * s.speed * 0.4 + rand(-0.5, 0.5), rand(0.5, 1.8), rand(-1.4, 1.4), rand(0.25, 0.5), rand(0.03, 0.09)); }
      // feet: heard and felt, and left behind in the sand. Counted along the way, so both windows hear the same
      else if (s.speed > 1) {
        const step = Math.floor((s.pos.x * s.dir.x + 400) / (run ? 3.03 : 2.54)); if (step !== this.stepS[i]) { if (this.stepS[i] >= 0) { const side = step % 2 ? 1 : -1; if (d < 26) { G.audio.thump(clamp(1 - d / 26, 0, 1) * (run ? 0.8 : 0.35)); if (run && d < 9) G.rig.shake(0.1 * (1 - d / 9)); } G.tracks.foot(s.pos.x - s.dir.x * 0.4, s.pos.z - s.dir.x * side * 0.34, Math.atan2(s.dir.x, 0), side); if (run && s.pos.z < 3) G.particles.splash.burst(_v.set(s.pos.x, s.pos.y + 0.1, s.pos.z), 10, 1.6, 0.45, 0.06, null, 1.2); } this.stepS[i] = step; }
      }
      if (P.mode !== 'land' && !(P.mode === 'swim' && P.pos.y > -0.5 && P.pos.z > -4)) return;
      if (!P.alive || this.flat || P.invuln > 0 || (C && (C.grab || C.caughtLock)) || this.metS[i] === 2) return;
      const foot = !board && s.speed > 2 && d < S.foot, under = board && s.speed > 1.6 && Math.abs(on) < S.board[0] && off < S.board[1];
      if ((run && foot) || under) { this.metS[i] = 2; return this.hit(under ? 'board' : 'foot', s.pos); }
      if (foot && C && C.closeCall) { this.metS[i] = 2; return C.closeCall(s.pos); }
      if (!this.metS[i] && (run || board) && on < -1.4 && on > -6 && off < (board ? S.board[1] : S.foot) + S.close) { this.metS[i] = 1; this.near('board', off - S.board[1]); }
    });
    G.audio.hiss(hiss);
    if (!any && G.time > this.lane.t0 + 1) { this.lane = null; G.audio.hiss(0); }
  }

  // ------------------------------------------------------------------ being held
  // the other one hangs under a gull, too high to be reached: a jump and a pull from below
  help() {
    const G = this.game, P = G.player, o = G.players.find((p) => p.remote), T = TUNE.grab;
    const up = !!(o && o.grabbed && P.control && P.mode === 'land' && Math.hypot(o.pos.x - P.pos.x, o.pos.z - P.pos.z) < T.near && o.pos.y - P.pos.y > 1.2);
    if (up !== !!this.under) { this.under = up; G.ui.prompt(up ? `Tap Space to pull ${o.name} down` : ''); }
    if (up && G.input.action) { P.hopT = 0.4; G.audio.wriggle(0.5); this.say('pull'); }
  }

  late(dt) {
    const G = this.game, C = G.chapter, D = G.post && G.post.dof; this.eyes.late(dt);
    // (the far beach is soft, as through a macro lens. But whoever comes along it must be seen in time, and her own eyes are no macro lens)
    const soon = this.quad && (this.quad.state.active || this.folk.state.some((s) => s.active)) && G.player.mode === 'land', want = G.player.mode === 'land' && G.rig.view === 'first' ? 1 : soon ? 0.7 : 0;
    this.crisp = damp(this.crisp || 0, want, 1.6, dt); if (D && this.crisp > 0.01) D.bokehScale *= 1 - 0.75 * this.crisp;
    this.ring(!!(C && C.grab && C.grab.stage !== 'fall'));
  }

  // the ring that fills as she fights stands round her, wherever she is in the picture
  ring(on) {
    const el = (this.ringEl ||= document.getElementById('hudHold')); if (!el || (!on && !this.ringOn)) return;
    const fill = el.querySelector('.track');
    if (!on) { this.ringOn = false; el.removeAttribute('style'); if (fill) fill.style.fill = ''; return; }
    if (!this.ringOn) { this.ringOn = true; if (fill) fill.style.fill = 'none'; }
    const G = this.game, P = G.player, v = (this._v ||= P.pos.clone()).copy(P.pos), cam = G.camera, d = cam.position.distanceTo(P.pos);
    v.y += P.size * 0.1; v.project(cam);
    const r = Math.max(70, Math.min(230, (P.size * 1.75 / (d * Math.tan(cam.fov * Math.PI / 360))) * innerHeight * 0.5 * 2));
    el.style.cssText = `left:${((v.x + 1) / 2 * innerWidth).toFixed(1)}px;top:${((1 - v.y) / 2 * innerHeight - r / 2).toFixed(1)}px;bottom:auto;width:${r.toFixed(0)}px;height:${r.toFixed(0)}px`;
  }
}
