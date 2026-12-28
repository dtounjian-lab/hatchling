// The last wave. Sixty nights after she has gone the sand stirs, and her hatchlings run for the sea. Who of them gets there is worked out in
// play/outroPlan.js from one number, so both windows see the same run; here it is drawn: the hatchlings as members of the crowd, gulls and crabs as
// followers of the plan (creatures/beachLife.js), the four wheeler and the skimboarders (creatures/beachTraffic.js), the volunteer who turns round
// whoever crawls to a porch light, the pictures, and the count. Whoever watches can call them: Space. Run by chapters/nesting.js, numbers in TUNE.outro
import * as THREE from 'three';
import { groundHeight, beachY } from '../world/terrain.js';
import { surfaceHeight } from '../world/water.js';
import { clamp, damp, lerp, smoothstep, TAU } from '../core/util.js';
import { Run, STEP, SECOND, plan, waveOf } from '../play/outroPlan.js';
import { GRAB } from '../play/grab.js';
import { Landmarks } from '../world/debris.js';
import { TUNE } from '../tuning.js';

const T = TUNE.outro, _v = new THREE.Vector3(), ON_SAND = (k) => k.st === 'run' || k.st === 'duck' || k.st === 'stray' || k.st === 'out';
const STEPS = [0, 0.7, 1.4, 2.2]; // (so far ahead of the last one the lens looks for what will stand before her, in units)
const near2 = (v) => +v.toFixed(2);

export class Outro {
  constructor(C) { this.C = C; this.game = C.game; this.on = false; this.said = []; } // (said: every call there has been, also those that came before this window was there)

  // what has a place on this beach, the same in both windows
  beach(d) {
    const G = this.game, B = G.beachLife, Q = G.parts.traffic, cars = !d.g && !!(Q && Q.quad && Q.folk && Q.quad.start); // (the second of two waves is a short one: nobody drives by)
    this.lure = G.beach.lures.map((l, i) => ({ l, i })).sort((a, b) => Math.abs(a.l.pos.x - d.x) - Math.abs(b.l.pos.x - d.x) || a.i - b.i)[0].l;
    return {
      seed: d.seed, n: d.n, brief: !!d.g, nest: { x: d.x, z: d.z }, lamp: { x: this.lure.pos.x, z: this.lure.pos.z }, burrows: B.crabs.map((c) => ({ x: near2(c.home.x), z: near2(c.home.z) })),
      stones: G.obstacles.filter((o) => o.r > 0.04).map((o) => ({ x: near2(o.x), z: near2(o.z), r: near2(o.r), h: near2(o.h || o.r) })).sort((a, b) => a.x - b.x || a.z - b.z),
      quad: cars ? { scale: T.quad.scale, speed: T.quad.speed, half: T.quad.half } : null, skim: cars ? { scale: T.quad.scale } : null,
    };
  }

  fresh() { return new Run({ ...this.beach(this.d), calls: this.said.filter((c) => (c.g || 0) === (this.d.g || 0)).map((c) => ({ k: c.at, x: c.x, z: c.z, by: c.by })) }); }
  // her line was down for a while and there were calls in the meantime: the wave is run through again with them, up to this moment
  anew() { const k = this.run.k, r = (this.run = this.fresh()); while (r.k < k) r.step(); }

  // d: { seed, n, x, z, t0 }. t0 is a moment of the game's clock, which both windows have
  begin(d, species) {
    const G = this.game, B = G.beachLife; this.on = true; this.d = d; this.sp = species; if (G.reef && G.reef.group) G.reef.group.visible = false; // (from up here its meadows were a few dark blocks on the water of the last picture)
    const r = (this.run = this.fresh());
    this.at = r.kids.map((k) => ({ x: k.x, z: k.z, yaw: k.yaw })); this.who = r.kids.map(() => null); this.shot = ''; this.told = -1; this.perk = r.kids.map(() => 0); this.crys = 0; this.duel = null; this.calls = 0; this.lamp = false; this.come = !!d.g || this.t > 4; // (she comes to it when it has long begun, or from the other nest)
   
    // (hers is the wave out of her own nest. If only the other one's is seen, hers goes the way her number says)
    this.hers = this.C.hers(d); G.crowd.clear(); if (this.hers) { G.stats.wave = d.n; G.stats.arrived = 0; } else if (!G.stats.wave) { const n = (G.stats.wave = waveOf(G.stats.hatched)); G.stats.arrived = plan((G.stats.closed && G.stats.closed.seed) || d.seed, n).arrive; }
    // the hunters only do what the plan says: nobody in here decides for himself
    this.led = B.lead; B.setVisible(true); this.wild((g, i) => { g.state = i < r.gulls.length ? 'patrol' : 'loaf'; g.t = i * 2.3; g.center.set(r.mid + (i - 2) * 6, 0, 22 + (i % 3) * 6); if (i < r.gulls.length) g.pos.set(g.center.x + Math.cos(g.ang) * g.radius, 14, g.center.z + Math.sin(g.ang) * g.radius); }, (c) => { c.state = 'hidden'; c.t = 9; c.pos.copy(c.home); c.tired = 99; });
    // the machine and the boards, a little smaller than a hatchling sees them: beside the volunteer they are people
    if (r.o.quad) {
      const Q = G.parts.traffic, q = r.o.quad, t0 = d.t0; Q.clear(); this.wasScale = Q.quad.scale; this.size(T.quad.scale); this.toldQ = Q.told1; Q.told1 = true; const from = { x: -r.dir * q.half, z: r.zq }, to = { x: r.dir * q.half, z: r.zq };
      Q.pass = { n: -1, t0: t0 + r.tQuad, dir: r.dir, z0: r.zq, z1: r.zq, seed: d.seed }; Q.quad.start({ seed: d.seed, t0: t0 + r.tQuad, from, to, speed: q.speed }); const w = Q.quad.go && Q.quad.go.w; if (w) { w[0] = 0.02; w[3] = 0.01; } // (it holds its line: where its wheels go is part of the plan)
      Q.lane = { n: -1, t0: t0 + r.tSkim, x: r.xSkim, z: r.zs, dir: r.sdir, count: 2, seed: d.seed, gap: SECOND.gap, apart: SECOND.apart }; Q.folk.start(Q.lane); Q.metS = [2, 2]; Q.stepS = [-1, -1];
    }
    // the volunteer has been there since before they came up. She goes between the light and those who crawl to it, waves the machine away, and has
    // the light put out
    const W = G.parts.patrol.watch, p = r.post, s = r.side, t = (v) => Math.max(0.4, v), turn = r.turn, wave = r.tq ? r.tq - 3.6 : 0, S = [{ do: 'stand', for: 3.4, eye: 'nest' }, { to: [p.x, p.z], speed: 2.7 }], kids = [p.x * 0.6 + d.x * 0.4, p.z - 4], to = (at, now) => { if (at - now > 0.4) S.push({ do: 'guide', for: at - now, eye: kids }); };
    if (wave) { to(wave, 5.4); S.push({ do: 'halt', for: 4.2, eye: [r.mid - r.dir * 26, r.zq] }); } to(turn - 2.1, wave ? wave + 4.2 : 5.4); S.push({ do: 'halt', for: 2.3, eye: [this.lure.pos.x, this.lure.pos.z] }, { do: 'guide', for: 3.6, eye: kids }, { do: 'kneel', for: 7, eye: [d.x, d.z - 6] }, { do: 'photo', for: 3.4, eye: [r.mid, 8] }, { do: 'stand', for: 90, eye: [r.mid, -20] });
    if (W && W.v) { W.clear(); W.chapter = this.C; W.act = 'guide'; W.t0 = d.t0; W.nest = { x: d.x, z: d.z }; W.v.place({ x: p.x + s * 4.4, z: p.z + 1.2 }, Math.PI); W.run({ x: p.x + s * 4.4, z: p.z + 1.2 }, S); }
    this.tall = G.obstacles.slice(); for (let j = 0; j < 4; j++) this.tall.push({ ...Landmarks.corner(d.x, d.z, j, 0, TUNE.patrol.stakes), r: 0.1, h: 2 }); // (where the four posts really are: the square is turned a little)
    // (without a shadow map the posts and the driftwood stood on the sand like cut out paper: a soft dark spot at the foot of each)
    if (G.blobs && !G.tier.shadow) { G.blobs.stand([...this.tall.slice(-4).map((o) => ({ x: o.x, z: o.z, r: 0.34, a: 0.6 })), ...G.obstacles.filter((o) => o.h > 0.3 && o.r > 0.12 && o.z > 2 && Math.hypot(o.x - d.x, o.z - d.z) < 30).sort((p, q) => Math.hypot(p.x - d.x, p.z - d.z) - Math.hypot(q.x - d.x, q.z - d.z)).map((o) => ({ x: o.x, z: o.z, r: o.r * 1.5 + 0.1, a: 0.42 }))]); G.blobs.wide = 2; }
    if (!this.el) { this.el = document.createElement('div'); this.el.className = 'outro-count'; this.el.innerHTML = '<b></b><span></span>'; document.body.append(this.el); this.ask(); }
    this.lens = G.rig.override; const Lk = this.lens.look; this.eye = { pos: this.lens.pos.clone(), look: Lk.clone() };
  }
  wild(gull, crab) { const B = this.game.beachLife; B.gulls.forEach((g, i) => { g.target = g.carry = null; g.tid = 0; g.cue = undefined; g.late = 0; g.fix.set(0, 0, 0); gull(g, i); g.seen = g.state; }); B.crabs.forEach((c, i) => { c.target = c.carry = null; c.tid = 0; c.cue = undefined; c.fix.set(0, 0, 0); crab(c, i); c.seen = c.state; }); }
  size(s) { const Q = this.game.parts.traffic; for (const M of [Q.quad, Q.folk]) M.scale = s; Q.quad.object.scale.setScalar(s); for (const k in Q.folk.cast) Q.folk.cast[k].root.scale.setScalar(s); Q.quad.state.hitRadius = 1.1 * s; for (const w of Q.quad.state.wheels) w.width = 0.25 * s; }

  end() {
    if (!this.on) return; this.on = false; const G = this.game, B = G.beachLife; if (G.blobs) { G.blobs.stand(null); G.blobs.wide = 1; } if (G.reef && G.reef.group) G.reef.group.visible = true;
    if (this.el) { const e = this.el; this.el = null; e.classList.remove('on'); setTimeout(() => e.remove(), 900); }
    if (this.run.o.quad) { const Q = G.parts.traffic; Q.clear(); Q.told1 = this.toldQ; this.size(this.wasScale); }
    if (this.lure) G.beach.setLure(this.lure, false); this.wild((g, i) => { g.state = g.hunter ? 'away' : 'loaf'; void i; }, (c) => { c.state = 'hidden'; c.pos.copy(c.home); c.tired = 0; }); B.lead = this.led; B.setVisible(false); G.crowd.clear();
  }

  get t() { return this.game.time - this.d.t0; }
  get over() { return this.on && ((this.run.done && this.t > Math.max(...this.run.kids.map((k) => k.when || 0)) + 2.6) || this.t > 75); }

  // a voice from the land. Whoever is near the middle of the picture hears it and runs quicker for a moment
  voice() { const G = this.game, L = this.eye.look, t = this.t; if (t < 2.4 || this.run.done || G.time - (this.spoke || -9) < 0.4) return; this.spoke = G.time; this.C.say('call', { at: this.run.k + (G.net.active ? 14 : 2), x: near2(L.x), z: near2(L.z), by: G.net.slot || 0, g: this.d.g || 0 }); }
  hear(d, old) {
    const G = this.game; if (this.said.some((c) => c.at === d.at && c.by === d.by && c.x === d.x && (c.g || 0) === (d.g || 0))) return false; this.said.push(d); if (!this.on || old || (d.g || 0) !== (this.d.g || 0)) return true; this.calls++; this.run.call(d.at, d.x, d.z, d.by); G.audio.note(3 + (this.calls % 3) * 2, 0.16); G.later(0.22, () => G.audio.chirp());
    let n = 0; this.run.kids.forEach((k, i) => { if ((k.st === 'run' || k.st === 'duck') && Math.hypot(k.x - d.x, k.z - d.z) < 12) { n++; this.perk[i] = 1 + ((k.w * 3) % 0.4); G.particles.sand.burst(_v.set(k.x, beachY(k.x, k.z) + 0.03, k.z), 3, 0.9, 0.5, 0.035, null, 1); } }); if (n) this.ask(n); return true;
  }

  update(dt) {
    if (!this.on) return; const G = this.game, r = this.run, t = this.t, K = r.kids;
    if (G.input.action) this.voice();
    for (let i = 0; r.t < t && i < 400; i++) { K.forEach((k, j) => { const a = this.at[j]; a.x = k.x; a.z = k.z; a.yaw = k.yaw; }); const q = r.swerve, b = r.skid; r.step(); if (r.swerve !== q || r.skid !== b) this.steer(); }
    this.steer(); this.hatch(dt, t); this.hunt(dt, t); this.porch(t); this.film(dt, t); this.count(t, dt);
  }

  // what is asked for, and what a call has done: so many of them heard it and run quicker
  ask(n = 0) { const e = this.el && this.el.lastChild; if (!e) return; e.textContent = n ? (n > 1 ? `${n} of them hear it and run faster` : 'One of them hears it and runs faster') : 'Call them to the sea'; if (!n) { const u = document.createElement('u'); u.textContent = 'Space'; e.append(u); } this.saidT = n ? this.t : -9; }

  // the machine and the board go to the side when the plan says so
  steer() {
    const r = this.run, Q = this.game.parts.traffic, t0 = this.d.t0; if (!r.o.quad) return;
    const say = (s, dir, f, go) => { const k = (-s.d * dir) / (f * r.o.quad.scale); go({ t: t0 + s.t, side: k < 0 ? -1 : 1, amount: Math.abs(k) }); };
    if (r.swerve) say(r.swerve, r.dir, 1.6, (o) => Q.quad.swerve(o)); if (r.skid) say(r.skid, 1, 0.9, (o) => { o.side *= r.sdir; Q.folk.swerve(0, o); Q.folk.swerve(1, o); });
  }

  // ---- each of them, between two steps of the plan
  hatch(dt, t) {
    const G = this.game, r = this.run, c = clamp((t - (r.t - STEP)) / STEP, 0, 1), sz = 0.34 * (0.85 + 0.15 * this.sp.stats.size), q = r.quadAt(r.t);
    r.kids.forEach((k, i) => {
      let a = this.who[i]; if (k.st === 'egg') return; const P = this.at[i], x = lerp(P.x, k.x, c), z = lerp(P.z, k.z, c);
      if (a === null) {
        a = this.who[i] = G.crowd.spawn(this.sp, 0, _v.set(x, beachY(x, z), z)); if (!a) { this.who[i] = false; return; }
        a.size = sz * (0.92 + ((k.w * 0.37) % 0.16)); a.data = { seed: k.w, kid: i, rid: i }; a.phase = k.w % 1; a.yaw = k.yaw;
        if (i % 3 === 0 && t - k.born < 1.5) { G.particles.sand.burst(_v.set(x, beachY(x, z) + 0.05, z), 9, 1.5, 0.6, 0.05, null, 1.3); if (i % 6 === 0) G.audio.chirp(); }
      }
      if (!a || !a.active) return;
      if (k.st === 'lost') { a.active = false; return; } if (k.st === 'up' || k.st === 'drag') { if (a.state !== 'taken' && G.audio.ready) G.audio.tone(G.audio.now, 'sine', 116, 98, 0.8, 0.13); a.state = 'taken'; a.mode = 'land'; a.phase += dt * 2.4; a.amp = 0.6; return; }
      a.t += dt; a.pos.x = x; a.pos.z = z; a.yaw = P.yaw + Math.atan2(Math.sin(k.yaw - P.yaw), Math.cos(k.yaw - P.yaw)) * c; a.vel.set(Math.sin(a.yaw) * k.sp, 0, Math.cos(a.yaw) * k.sp); const S = a.size, g = beachY(x, z);
      if (k.st === 'sea' && z < 0.6) {
        const sy = surfaceHeight(x, z, G.time), deep = groundHeight(x, z); if (a.mode !== 'swim') { a.mode = 'swim'; a.t = 0; } a.state = 'swim';
        a.pos.y = damp(a.pos.y, Math.max(deep + S * 0.2, Math.min(sy - S * 0.15, sy - Math.min(1.4, (a.t - 3) * 0.3))), a.t < 3 ? 6 : 3, dt); a.pitch = damp(a.pitch, -0.15, 2, dt); a.roll = damp(a.roll, 0, 3, dt); a.phase += dt * 1.4; a.amp = 1; a.glide = 0; if (a.t > 22 || z < -66) a.active = false; return;
      }
      // (on the sand, and lifted by the wash where it reaches them: updateRunner in base.js does the same with chance)
      const wet = z < 9 ? surfaceHeight(x, z, G.time) : -9, e = S * 0.5, hop = (this.perk[i] = Math.max(0, this.perk[i] - dt * 2.2)), lift = k.st === 'out' ? smoothstep(0, 0.4, k.t) : 1;
      a.mode = 'land'; a.state = k.st === 'duck' || (q && Math.abs(z - q.z) < 6 && Math.abs(x - q.x) < 16) ? 'wait' : 'run'; a.pos.y = damp(a.pos.y, Math.max(g + S * (0.1 - 0.4 * (1 - lift)), wet - S * 0.13) + (hop < 1 ? S * 0.6 * Math.sin(hop * Math.PI) : 0), wet > g + 0.02 ? 10 : 30, dt);
      a.pitch = damp(a.pitch || 0, clamp(Math.atan2(beachY(x + Math.sin(a.yaw) * e, z + Math.cos(a.yaw) * e) - beachY(x - Math.sin(a.yaw) * e, z - Math.cos(a.yaw) * e), 2 * e), -0.6, 0.6) + (k.st === 'out' ? 0.5 * (1 - lift) : 0), 10, dt); a.amp = k.amp; a.phase += dt * (k.sp / S + (k.sp < 0.1 ? 0 : 0.2)); a.roll = Math.sin(a.phase * TAU * 2) * 0.1 * k.amp * clamp(k.sp, 0, 1);
    });
  }

  // ---- gulls and crabs: their moves are their own (beachLife.js), what they do next comes from the plan
  hunt(dt, t) {
    const G = this.game, B = G.beachLife, r = this.run, P = G.player, tgt = (i) => { const a = this.who[i]; return a ? ((a.data.tgt ||= { pos: a.pos, vel: a.vel, isPlayer: false, agent: a, alive: () => a.active, invuln: () => false })) : null; };
    r.gulls.forEach((p, i) => {
      const g = B.gulls[i]; if (!g || (g.pT === p.t && g.pS === p.st)) return; g.pT = p.t; g.pS = p.st; const T0 = tgt(p.kid); g.t = Math.max(0, t - p.t); g.late = 0; g.carry = null; g.tid = 0; g.state = p.st;
      if (p.st === 'hover') { g.target = T0; if (T0) g.strike.copy(T0.pos); if (this.crys++ % 2 === 0) G.audio.gull(0.5); } else if (p.st === 'dive') { g.from = g.pos.clone(); g.strike.set(p.sx, beachY(p.sx, p.sz), p.sz); g.target = T0; }
      else if (p.st === 'rise' && p.hit && T0) { g.carry = T0; g.tid = B.idOf(T0); g.target = null; G.audio.gull(0.45); } else g.target = null;
    });
    r.crabs.forEach((p, i) => {
      const c = B.crabs[i]; if (!c) return; if (p.st === 'charge' || p.st === 'tumble' || p.st === 'drag') { c.pos.x += (p.x - c.pos.x) * Math.min(1, dt * 14); c.pos.z += (p.z - c.pos.z) * Math.min(1, dt * 14); }
      if (c.pT === p.t && c.pS === p.st) return; c.pT = p.t; c.pS = p.st; const T0 = tgt(p.kid); c.t = Math.max(0, t - p.t); c.state = p.st; c.carry = null; c.tid = 0; c.target = p.st === 'hidden' || p.st === 'retreat' ? null : T0;
      if (p.st === 'threat') G.audio.crab(); if (p.st === 'charge') { c.sp = 0; c.dir.set(p.dx, 0, p.dz); } if (p.st === 'drag' && T0) { c.carry = T0; c.tid = B.idOf(T0); }
    });
    // (the ones that rest on the wet sand leave when the first hatchling is there)
    for (let i = r.gulls.length; i < B.gulls.length; i++) { const g = B.gulls[i]; if (g.state === 'loaf') { if (r.kids.some((k) => ON_SAND(k) && Math.abs(k.x - g.pos.x) < 3 && Math.abs(k.z - g.pos.z) < 3)) { g.state = 'flush'; g.t = 0; } } else if (g.state === 'flush' && g.t > 5) g.state = 'patrol'; }
    this.list ||= []; this.list.length = 0; for (const a of this.who) if (a && a.active && a.data.tgt) this.list.push(a.data.tgt);
    B.lead = false; B.update(dt, G.time, this.list, { onGullCry: (p) => G.audio.gull(clamp(1.2 - p.distanceTo(P.pos) / 40, 0.1, 0.7)), onCrab: () => G.audio.crab(), onScene: (kind, pos, h) => GRAB.antics.call(this, kind, pos, h) }); B.lead = this.led;
  }

  // (the light of the machine on the sand before dawn: with the blue of the hour over it the beach was as green as a lime. Asked after the machine has set it)
  warm() { const G = this.game, Q = G.parts.traffic; if (Q && Q.lit) for (const l of G.jellyLamps || []) l.color.setRGB(1, 0.56, 0.4); }

  // one porch light has been left on, until somebody in the house sees her wave
  porch(t) { const on = t > 0.5 && t < this.run.turn - 0.15; if (on !== this.lamp) { this.lamp = on; this.game.beach.setLure(this.lure, on); } }

  // ---- the pictures, one after the other. Each is a place to stand and a place to look at; between two far apart there is a cut
  film(dt, t) {
    const G = this.game, r = this.run, K = r.kids, E = this.eye, tq = r.tq, ts = r.ts, s = r.side, last = r.last, up = r.done || (last.when && t > last.when + 0.6);
    let w = t < T.cut.nest ? 'nest' : 'with'; if (tq && t > tq - T.cut.quad[0] && t < tq + T.cut.quad[1]) w = 'quad'; else if (ts && t > ts - T.cut.skim[0] && t < ts + T.cut.skim[1]) w = 'skim'; else if (t > r.turn - T.cut.turn[0] && t < r.turn + T.cut.turn[1]) w = 'turn'; else if (this.goIn(t)) w = 'edge'; else if (t > r.turn && !(r.o.brief && this.flow(t))) w = up ? 'sea' : 'last';
    if (this.shot === 'sea' || (up && w !== 'skim' && w !== 'turn')) w = 'sea'; const was = this.shot, cut = (was || this.come) && w !== was && (w !== 'sea' || !was) && !(w === 'with' && was === 'nest'); // (from the last picture of the sixty nights it glides down to the nest)
    if (w !== this.shot) { this.shot = w; this.shotT = 0; this.off = this.way = null; this.sd = this.sw = s; } this.shotT += dt; const q = this.shotT, pos = _v, look = (this._l ||= new THREE.Vector3()); let fov = 50, ease = 2.2, high = 0.55;
    if (w === 'nest') { const c = this.d; pos.set(c.x + 0.95, 0, c.z + 1.62); look.set(c.x - 0.1, beachY(c.x, c.z) + 0.16, c.z - 0.9); high = 0.95; fov = 56; ease = 1.2; } // (inside the tape)
    else if (w === 'with') { const m = this.pack(); pos.set(m.x + 2.9 * s, 0, m.z + 4.4); look.set(m.x - 0.4 * s, beachY(m.x, m.z) + 0.15, m.z - 3.4); high = 1.0; fov = 52; ease = was === 'nest' && q < 2 ? 1.1 : 2; }
    else if (w === 'quad') { this.off ||= this.stand(r.mid + r.dir * 8.6, r.zq + 5.4, r.mid - r.dir, r.zq - 0.6); const k = smoothstep(tq - 0.6, tq + 1.6, t); pos.set(this.off.x, 0, this.off.z); look.set(r.mid - r.dir * lerp(2.2, -1.2, k), beachY(r.mid, r.zq) + 0.5, r.zq - lerp(0.4, 1.4, k)); high = 1.15; fov = 47; ease = 5; }
    else if (w === 'turn') { const p = r.post; this.off ||= this.stand(p.x - s * 5.6, p.z - 3.7, p.x, p.z - 0.8); pos.set(this.off.x, 0, this.off.z - 0.2 * q); look.set(p.x - 0.5 * s, beachY(p.x, p.z) + 0.95, p.z - 1.2); high = 0.8; fov = 48; ease = 3; }
    else if (w === 'skim') { this.off ||= this.stand(r.mid + r.sdir * 7.6, r.zs + 6.4, r.mid, r.zs - 0.6); const k = smoothstep(ts - 0.4, ts + 1.8, t); pos.set(this.off.x, 0, this.off.z); look.set(r.mid - r.sdir * lerp(2.6, -2, k), Math.max(0, beachY(r.mid, r.zs)) + 0.75, r.zs - 0.9); high = 1.2; fov = 50; ease = 5; }
    // (where the wash comes up to meet them, low over it: dozens of them run past into the foam)
    // (from the side the boards came from: on the other one the two of them stand still in front of the lens, and one saw legs)
    else if (w === 'edge') { const c = ts ? -r.sdir : s, m = (this.off ||= { ...this.stand(r.mid + c * 5.2, 6.4, r.mid - c * 0.6, 0.6), lx: r.mid - c * 1.5 }), F = this.front(t); m.lx = damp(m.lx, clamp(F, r.mid - 5, r.mid + 5) - c * 1.2, 1.2, dt); pos.set(m.x, 0, m.z - 0.12 * Math.min(q, 6)); look.set(m.lx, 0.35, -0.6); high = 0.62; fov = 50; ease = 2.6; }
    else if (w === 'last') { const a = this.who[last.i], x = a ? a.pos.x : last.x, z = a ? a.pos.z : last.z, k = smoothstep(12, 1, z), ox = lerp(0.95, 2, k), oz = lerp(1.3, 2.7, k);
      // (beside her on the side where no log and no post stands before her now or in a moment: it changes over behind her back)
      // (along the way she really goes, a few steps ahead. And the picture begins on the better side: a post stood right in front of her while the lens went round it)
      const first = !this.way, h = (this.way ||= { x: 0, z: -1, px: x, pz: z }), l = Math.hypot(x - h.px, z - h.pz); if (l > 1e-4 && l < 1) { h.x = damp(h.x, (x - h.px) / l, 4, dt); h.z = damp(h.z, (z - h.pz) / l, 4, dt); } h.px = x; h.pz = z;
      const hid = (q) => { let n = 0; for (const m of STEPS) n += this.hidden(x + ox * q + h.x * m, z + oz + h.z * m, x + h.x * m, z + h.z * m); return n; }; if (hid(this.sw) > hid(-this.sw) + (first ? 0 : 0.25)) { this.sw = -this.sw; if (first) this.sd = this.sw; } const sd = (this.sd = damp(this.sd, this.sw, 2.4, dt)); pos.set(x + ox * sd, 0, z + oz); look.set(x - 0.12 * sd, (a ? a.pos.y : 0) + 0.12, z - lerp(0.75, 2.4, k)); high = lerp(0.5, 1.0, k); fov = 50; ease = 3.4;
      // (a gull comes down on her from behind, over the very place where the lens is: it goes to the side while that lasts, and sees both of them)
      const g = r.gulls.find((q) => q.kid === last.i && (q.st === 'hover' || q.st === 'dive' || q.st === 'plant' || (q.st === 'flush' && t - q.t < 1.4)));
      if (g) { if (!this.duel) { const o = this.stand(x + 4.3 * s, z + 0.9, x, z); this.duel = { x: o.x - x, z: o.z - z }; } pos.set(x + this.duel.x, 0, z + this.duel.z); look.set(x, (a ? a.pos.y : 0) + 0.42, z + 0.1); high = 0.8; fov = 46; ease = 2.6; } else this.duel = null; }
    else { const x = clamp(E.look.x, -40, 40); if (!this.off) this.off = { x: E.pos.x, z: E.pos.z, y: E.pos.y, lx: x }; const k = smoothstep(0, T.rise, q), o = this.off; pos.set(lerp(o.x, o.lx, k), 0, lerp(o.z, 7, k)); look.set(o.lx, lerp(0.4, 1.4, k), lerp(o.z - 4, -22, k)); high = lerp(o.y - groundHeight(o.x, o.z), T.high, k); fov = 54; ease = 2.4; }
    pos.y = Math.max(groundHeight(pos.x, pos.z), pos.z < 9 ? surfaceHeight(pos.x, pos.z, G.time) : -9) + high;
    // (a gull hangs over one of them and will come down on it: the lens draws back from there before it does)
    if (w === 'with') for (const g of r.gulls) { if (g.st !== 'hover' && g.st !== 'dive' && g.st !== 'plant') continue; const o = K[g.kid], dx = pos.x - o.x, dz = pos.z - o.z, l = Math.hypot(dx, dz) || 1; if (l < 4.6) { pos.x += (dx / l) * (4.6 - l); pos.z += (dz / l) * (4.6 - l); } }
    if (w === 'with' || w === 'last' || w === 'edge') for (const b of G.beachLife.gulls) { const dx = pos.x - b.pos.x, dz = pos.z - b.pos.z, d = Math.hypot(dx, pos.y - b.pos.y, dz), l = Math.hypot(dx, dz) || 1; if (d < 2.6) { pos.x += (dx / l) * (2.6 - d); pos.z += (dz / l) * (2.6 - d); } } // (and no wing fills the picture)
    if (w === 'with' || w === 'last') this.clear(pos, look);
    if (cut) { E.pos.copy(pos); E.look.copy(look); G.rig.pos.copy(pos); G.rig.look.copy(look); G.rig.fov = fov; } else { const e = 1 - Math.exp(-ease * dt); E.pos.lerp(pos, e); E.look.lerp(look, e); }
    let low = 0.3; for (const o of G.obstacles) { const k = o.h > 0.12 ? smoothstep(o.r + 0.55, o.r + 0.1, Math.hypot(o.x - E.pos.x, o.z - E.pos.z)) : 0; if (k) low = Math.max(low, k * (Math.min(o.h, 2) + 0.2)); }
    E.pos.y = Math.max(E.pos.y, groundHeight(E.pos.x, E.pos.z) + low); const L = this.lens; L.pos.copy(E.pos); L.look.copy(E.look); L.fov = fov; L.follow = 60; L.lambda = 40; G.rig.override = L; G.rig.blend = 1;
    // (she is far out by now. What is heard, how far off the lamps of the machine reach and what is sharp goes by where the lens is)
    const P = G.player, dx = E.look.x - E.pos.x, dz = E.look.z - E.pos.z, l = Math.hypot(dx, dz) || 1; P.pos.set(E.pos.x - (dx / l) * 1.6, 0, E.pos.z - (dz / l) * 1.6); P.pos.y = groundHeight(P.pos.x, P.pos.z);
  }
  // Are most of them going in just now? After the boards that is so, and where there are none (the second wave) from the first few at the wash until the
  // last of those who ran straight down. (Asked of the plan, so both windows are at the water at the same time, also one that comes back in the middle)
  main(k) { return !k.turned && k.st !== 'stray' && k.fate !== 'last' && k.fate !== 'stray'; }
  flow(t) { return this.run.reached < 3 || this.run.kids.some((k) => this.main(k) && (k.st === 'run' || k.st === 'duck' ? k.z < 34 : k.st === 'sea' && t - k.when < 1.4)); }
  goIn(t) {
    const r = this.run; if (r.ts) return t >= r.ts + T.cut.skim[1] && t < r.turn - T.cut.turn[0]; if (t < T.cut.nest || (r.tq && t < r.tq + T.cut.quad[1])) return false;
    let n = 0; for (const k of r.kids) if (this.main(k) && (k.st === 'sea' ? t - k.when < 1.4 : (k.st === 'run' || k.st === 'duck') && k.z < 9)) n++; return n > (this.shot === 'edge' ? 0 : 1);
  }
  // how far along the beach those are who go in now
  front(t) { let n = 0, x = 0; for (const k of this.run.kids) if (this.main(k) && (k.st === 'sea' ? t - k.when < 0.8 : (k.st === 'run' || k.st === 'duck') && k.z < 8)) { n++; x += k.x; } return n ? x / n : this.run.mid; }
  // the middle of those who are on their way, the front ones counted most
  pack() { const K = this.run.kids.filter((k) => (k.st === 'run' || k.st === 'duck') && !k.turned).sort((a, b) => a.z - b.z), n = Math.max(1, Math.ceil(K.length * 0.6)); if (!K.length) return this.mid || this.d; let x = 0, z = 0; for (const k of K.slice(0, n)) { x += k.x / Math.min(n, K.length); z += k.z / Math.min(n, K.length); } return (this.mid = { x, z }); }
  // how much of what stands on the sand is between a lens at x, z and somebody at a, b
  hidden(x, z, a, b) { const dx = a - x, dz = b - z, LL = dx * dx + dz * dz || 1; let bad = 0; for (const o of this.tall) { if (!(o.h > 0.18) || Math.abs(o.x - a) > 6 || Math.abs(o.z - b) > 6) continue; const u = clamp(((o.x - x) * dx + (o.z - z) * dz) / LL, 0, 0.95); bad += Math.max(0, o.r + 0.3 - Math.hypot(o.x - x - dx * u, o.z - z - dz * u)); } return bad; }
  // They go past logs and stones, and the lens beside them: it rises over what lies under it or between it and them, and never goes through
  clear(pos, look) {
    const dx = look.x - pos.x, dz = look.z - pos.z, LL = dx * dx + dz * dz || 1; let up = 0; for (const o of this.game.obstacles) {
      if (!(o.h > 0.12) || Math.abs(o.x - pos.x) > 9 || Math.abs(o.z - pos.z) > 9) continue; const u = clamp(((o.x - pos.x) * dx + (o.z - pos.z) * dz) / LL, 0, 0.84), k = smoothstep(o.r + 0.8, o.r + 0.2, Math.hypot(o.x - pos.x - dx * u, o.z - pos.z - dz * u));
      if (k) up = Math.max(up, k * Math.min(1.5, (groundHeight(o.x, o.z) + o.h + 0.25 - look.y * u) / (1 - u) - pos.y));
    } pos.y += up;
  }
  // a place for the lens where nothing tall stands before it: round what it looks at until there is one
  stand(x, z, lx, lz, tall = this.tall) {
    let best = null; for (const a of [0, 0.16, -0.16, 0.32, -0.32, 0.5, -0.5]) for (const f of [1, 1.18, 0.84]) { const c = Math.cos(a) * f, s = Math.sin(a) * f, X = lx + (x - lx) * c - (z - lz) * s, Z = lz + (x - lx) * s + (z - lz) * c, dx = lx - X, dz = lz - Z, L = Math.hypot(dx, dz) || 1; let bad = Math.abs(a) * 0.6 + Math.abs(f - 1) * 0.8; for (const o of tall) { if ((o.h || 0) < 0.55) continue; const u = clamp(((o.x - X) * dx + (o.z - Z) * dz) / L, -1, L * 0.92), d = Math.hypot(o.x - X - (dx / L) * u, o.z - Z - (dz / L) * u); bad += Math.max(0, o.r + 0.6 - d) * 3; } if (!best || bad < best.bad) best = { x: X, z: Z, bad }; } return best;
  }

  // (and while everybody waits for the last one, there is only a heart to hear, quicker the nearer the water is)
  count(t, dt) {
    const G = this.game, r = this.run, e = this.el; if (this.shot === 'last' && r.last.st !== 'sea' && (this.beat = (this.beat || 0) - dt) <= 0) { this.beat = lerp(0.62, 1.15, clamp(r.last.z / 45, 0, 1)); G.audio.heartbeat(0.5); }
    if (r.reached !== this.told) { this.told = r.reached; if (this.hers) G.stats.arrived = r.reached; e.firstChild.textContent = `${r.reached} of ${r.P.n} reached the sea`; if (r.reached && r.reached % 5 === 0) G.audio.note(Math.min(9, r.reached / 5), 0.08); }
    if (this.saidT > 0 && t - this.saidT > 2.4) this.ask(); e.classList.toggle('on', this.C.stage === 'finale' && t > 2.6); e.classList.toggle('sea', r.reached > 0); e.classList.toggle('call', !r.done && t > 2.6 && (this.calls < 4 || (this.saidT > 0 && t - this.saidT < 2)));
  }
}
