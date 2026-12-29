// Chapter id 7, Nesting: up the beach, the nest, the eggs, and the finale.
import * as THREE from 'three';
import { Chapter } from './base.js';
import { groundHeight, beachY, WORLD } from '../world/terrain.js';
import { SIRES } from '../lineage.js';
import { SITES, SITE_IDS, places, eggsOf, reasons, hatchOf, dotsOf, strengthOf, lacks } from '../play/clutch.js';
import { rand, clamp, damp, lerp, smoothstep, dampAngle, wrapAngle, TAU } from '../core/util.js';
import { SPECIES } from '../species.js';
import { TUNE } from '../tuning.js';
import { SurfIn, startZ } from './surfIn.js';
import { Laying, sandToo } from './laying.js';
import { Notes } from './notes.js';
import { Outro } from './outro.js';
import { waveOf } from '../play/outroPlan.js';
import { Around } from '../play/around.js';

const NEST = WORLD.nest, FILM = ['done', 'finale', 'told'];
// ============================================================== VIII Nesting
const _site = new THREE.Vector3(), PALE = { r: 0.62, g: 0.95, b: 1 };
export class Nesting extends Chapter {
  static meta = { title: 'Nesting', sub: 'Back to the sand of Casey Key, where it all began', mood: 'nest' };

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
    // she comes in through the breakers (surfIn.js): the moon over the dunes, the beach before her. For two they come side by side
    // (or she has a nest here that is closed already, and the page was loaded again in the middle of what comes after: that goes on)
    const shut = !G.shutHere && G.stats.closed; if (!shut) delete G.stats.closed;
    const [x0, y] = TUNE.surfIn.at, x = x0 + (G.net.active ? (G.net.slot ? 3.4 : -3.4) : 0);
    P.placeAt(new THREE.Vector3(x, y, startZ(x, G.time)), 0, 'swim');
    P.vel.set(0, 0, 3); P.bounds = { minX: -45, maxX: 45, minZ: -94, maxZ: 66 };
    const A = new Around(() => G.obstacles); P.bend = (want, dt) => A.turn(want, P.pos.x, P.pos.z, P.size * 0.45, dt); // (no stone holds her on this night, up the beach and down again)
    this.surf = new SurfIn(this); if (!shut) this.surf.begin();
    P.health = P.maxHealth;
    G.rig.override = null;
    G.rig.snap(P);
    G.beach.pit.visible = false; if (G.tracks && G.tracks.layStatics) G.tracks.layStatics(G.worldSeed, 0.58);
    // (nesting season on Casey Key: the porch lights are off for the turtles)
    for (const l of G.beach.lures) G.beach.setLure(l, false);
    // (no stakes yet: the volunteers mark her nest after she has gone)
    if (G.landmarks && G.landmarks.stakes) G.landmarks.stakes.visible = false;
    G.hud({ meters: false, growth: false, diet: false });
    G.ui.compass(null);
    G.ui.setObjective('Catch a wave to the beach');
    G.ui.tips('<b>W</b> swim for the beach, and a wave takes her<br><b>A D</b> steer along it, just ahead of the foam');
    this.stage = 'surf';
    this.prog = 0;
    this.eggCount = 0;
    this.digSound = 0;
    // five places to nest, nineteen steps apart. The one in the middle is where she was born, the others lie in an order of this life's own.
    // Where she digs decides how many eggs, how many of them hatch, and her daughters' first run (play/clutch.js)
    this.natal = SITE_IDS.find((id) => Math.abs(NEST.z - SITES[id].z) < 1) || 'dunes';
    this.lights = G.parts.patrol.lights; this.kit = G.parts.patrol.kit; this.glow = 0; this.film = null; this.hasten = false;
    this.settle(this.natal);
    this.dug = []; this.mate = this.theirs = this.own = null; this.mateT = -99; this.watch = G.parts.patrol.watch; this.watch.begin(this);
    this.site = this.along = null; this.outro = new Outro(this); this.plan = null; this.running = false; this.ringT = 0; this.wave = null; this.past = false;
    this.siteTip = 0; this.say('new'); // (is somebody here already, and where does she dig?)
    G.showCard(Nesting.meta);
    G.eggs.mesh.material.color.setHex(0xfff6e4); // (fresh laid, white and wet: in the color they have down in the nest they were bubbles of moonlit sand)
    if ((this.again = !!shut)) {
      this.site = { id: shut.id, x: shut.x, z: shut.z }; this.count = this.eggCount = G.stats.eggs; this.dug.push({ x: shut.x, z: shut.z, mine: true, t: G.time, shut: true });
      P.eggs = false; P.model.setGlow(0); P.control = false; P.bounds.minZ = -2; P.placeAt(new THREE.Vector3(shut.x, 0, shut.z - P.size * 0.9), Math.PI, 'land'); G.rig.snap(P); if (G.landmarks) G.landmarks.stake(0, shut.x, shut.z, 1, 0, TUNE.patrol.stakes);
      this.stage = 'closed'; this.waitT = 0; G.ui.setObjective(''); G.ui.tips('');
      this.own = { id: shut.id, by: G.turtleName || 'Her partner' }; this.say('mine', { ...this.own, mid: this.middle, shut: 1, x: shut.x, z: shut.z }); // (and the other one hears again whose nest it is)
    }
  }

  // Where the five places are tonight. Alone by a number of this life, for two by the room's, and whose cradle lies in the middle the leader says
  settle(natal) {
    const G = this.game, seed = G.net.active ? G.skySeed ?? G.worldSeed : new URLSearchParams(location.search).has('ch') ? G.worldSeed : (G.stats.nestSeed ??= 1 + Math.floor(Math.random() * 1e9));
    this.middle = natal; this.sites = places(seed, natal); if (this.lights) this.lights.set(this.sites); if (G.landmarks) G.landmarks.dressNests(this.sites, G.obstacles);
    this.unname(); this.tags = null; if (this.theirs) this.takes(this.theirs);
  }
  // The place the other one has taken, { id, by }: it goes dim and bears her name. Kept by its own name, for the places may be laid out once more. null: it is free again
  takes(t) {
    this.theirs = t; this.sites.forEach((s, i) => { const by = t && s.id === t.id ? t.by : undefined; if (s.by === by) return; s.by = by; if (this.lights) this.lights.dim(i, by ? 0.25 : 1); });
    if (this.tags) { this.unname(); this.tags = null; }
  }
  // everything the count hangs on (what the partner ate counts half: they fed each other)
  facts(site) {
    const s = this.game.stats, f = SIRES[s.sire];
    return { meals: s.eaten + 0.5 * (s.fed || 0), plastic: s.plastic, sire: s.sire, father: (f && f.eggs) || 0, dance: s.dance, led: s.led, energy: s.energy, site };
  }

  // a word from the other window, and from this one (base.js)
  hear(k, d, from) {
    const mine = from === null; // (the other one may well sit in seat 0)
    // (the last wave of one is nothing to the other one who still digs, nor the volunteer by the one's nest to the other one's wave)
    if (!mine && (k === 'vol' || k === 'on' || k === 'plan' || k === 'call') && (d.w || 0) !== (this.wave || 0) && !(this.wave === 0 && (this.stage === 'done' || this.stage === 'finale'))) return;
    if (k === 'curl') this.surf.hear(k, d, from);
    if (k === 'vol') this.watch.hear(d);
    // (where the hole is that somebody digs, and that it is closed: the volunteer comes to the first one, and hers is seen from the other's)
    if (k === 'hole') { this.dug.push({ x: d.x, z: d.z, mine, t: this.game.time }); if (!mine) this.mate = 'dig'; }
    if (k === 'shut') { for (const q of this.dug) if (q.mine === mine) q.shut = true; if (!mine) this.mate = 'closed'; }
    if (k === 'on') this.hasten = true;
    if (k === 'with' && !mine && (d.w || 0) === (this.wave || 0) && Number.isFinite(d.x + d.z)) this.along = { x: d.x, z: d.z, h: d.h };
    if (k === 'ring' && !mine) { this.mateT = this.game.time; const q = this.dug.find((e) => !e.mine); if (q && Number.isFinite(d.p)) q.said = d; }
    if (k === 'sing') this.sing(mine);
    if (k === 'plan') this.planned(d, mine); if (k === 'call') this.outro.hear(d);
    if (k === 'dig') { if (mine) this.own = d; else this.takes({ id: d.id, by: d.by }); }
    // The other one has only just come, or comes once more ("Stuck?"): nothing of hers is here yet, and she is told of the nest that is
    if (k === 'new' && !mine) {
      if (this.theirs || this.mate) { this.takes(null); this.dug = this.dug.filter((q) => q.mine); this.mate = null; this.kit.other(0, 0, 0); }
      const o = this.own, q = this.dug.find((e) => e.mine); if (o) this.say('mine', { id: o.id, by: o.by, mid: this.middle, shut: q && q.shut ? 1 : 0, ...(q ? { x: q.x, z: q.z, ...this.howFar() } : {}) });
    }
    if (k === 'mine' && !mine) {
      if (d.mid !== this.middle && SITE_IDS.includes(d.mid) && (this.stage === 'crawl' || this.stage === 'surf')) this.settle(d.mid);
      this.takes({ id: d.id, by: d.by }); this.dug = this.dug.filter((q) => q.mine); if (Number.isFinite(d.x + d.z)) this.dug.push({ x: d.x, z: d.z, mine: false, shut: !!d.shut, t: this.game.time - 12, said: Number.isFinite(d.p) ? d : null, at: d.shut ? { st: 3, k: 1, n: 0, c: 1, go: 0 } : null });
      this.mate = d.shut ? 'closed' : 'dig';
    }
  }
  // (every word says out of which last wave it comes: net/world.js)
  say(k, data = {}) { super.say(k, { ...data, w: this.wave || 0 }); }
  // One plan for both. If there are two after all (a line was down, and each window went on by itself), the one that was said first holds: whoever
  // said it says it again, and the other goes over to it. (Said first by the room's clock: the game's own may have stood still in one of them)
  planned(d, mine) {
    // (the second wave comes after the first, whoever says it)
    const p = this.plan, on = p ? (d.g || 0) - (p.g || 0) : 1, same = p && p.seed === d.seed && p.c === d.c; if (same) return;
    if (on < 0 || (!on && (p.c || 0) <= (d.c || 0))) { if (!mine) this.say('plan', p); return; }
    this.plan = d; if (this.outro.on) { this.outro.end(); this.outro.begin(d, this.game.species); this.whose(d); }
  }
  // Two nests, two waves: first the one, and then a short one out of the other, for both windows in the same order. Which nest is hers, and the
  // other one of the two, if both of them watch together (every window that sets out for the last wave says so, and where its own nest is)
  get nest() { return this.dug.find((q) => q.mine && q.shut); }
  hers(d) { const q = this.nest; return !q || Math.hypot(q.x - d.x, q.z - d.z) < 2; }
  joins() { const q = this.nest, s = this.game.stats; this.say('with', q ? { x: +q.x.toFixed(2), z: +q.z.toFixed(2), h: s.hatched || 0 } : {}); }
  second(x, z) { const q = this.nest, a = this.along, o = !a || !q ? null : Math.hypot(a.x - x, a.z - z) > 4 ? a : Math.hypot(q.x - x, q.z - z) > 4 ? { x: +q.x.toFixed(2), z: +q.z.toFixed(2), h: this.game.stats.hatched } : null; return o ? { n2: waveOf(o.h), x2: o.x, z2: o.z } : {}; }
  whose(d) { const G = this.game, Q = G.coop && G.coop.partner; if ((d.g || d.n2) && this.outro.t < 4) G.ui.line(`${d.g ? 'And ' : ''}${this.hers(d) ? G.turtleName || 'Nokomis' : (Q && Q.name) || (this.theirs && this.theirs.by) || (d.g ? 'her friend' : 'Her friend')}'s nest`, 3400); }
  // what the other window is told five times a second: whose cradle lies in the middle, that the films are running, and the plan of the last wave.
  // (Everything: all the calls there have been too, for somebody who comes back in the middle of it)
  packLife(all) {
    const l = [SITE_IDS.indexOf(this.middle), FILM.includes(this.stage) ? 1 : 0], p = this.plan; if (!p) return l;
    l.push(p.c, p.seed, p.n, p.x, p.z, p.t0, p.g || 0, p.n2 || 0, p.x2 || 0, p.z2 || 0, this.outro.said.length); if (all) for (const c of this.outro.said) l.push(c.at + (c.g ? 1e5 : 0), c.x, c.z, c.by); return l;
  }
  applyLife(l) {
    const id = SITE_IDS[l[0]]; if (id && id !== this.middle && (this.stage === 'crawl' || this.stage === 'surf')) this.settle(id);
    this.running = !!l[1]; if (l.length < 13) return;
    // (each round says how many calls there have been. The plan is taken with all of them or not yet, or the wave would run another way in this window)
    let more = false; for (let i = 13; i + 3 < l.length; i += 4) if (this.outro.hear({ at: l[i] % 1e5, g: l[i] >= 1e5 ? 1 : 0, x: l[i + 1], z: l[i + 2], by: l[i + 3] }, true)) more = true;
    if (more && this.outro.on) this.outro.anew();
    if ((!this.plan || l[8] > (this.plan.g || 0)) && this.outro.said.length >= l[12]) { const d = { c: l[2], seed: l[3], n: l[4], x: l[5], z: l[6], t0: l[7], g: l[8], n2: l[9], x2: l[10], z2: l[11] }; if (this.plan) this.planned(d, false); else this.plan = d; }
    this.late();
  }
  // She was not there when the last wave set out (she had paused, or the page was loaded again): what is left of the sixty nights is over at once,
  // and she comes to it in the middle. (Her sky with her: the one she had stood still in pulled the other window's back with it)
  late() {
    const G = this.game, K = G.passage.sky, on = !!this.plan && G.time > this.plan.t0 + 0.3;
    if (on && this.film === 'nights' && K && K.name === 'finale') { K.clock = null; K.t = K.dur; K.seg ??= 0; G.passage.skyStep(1e-3); }
    return on;
  }

  next() {
    const P = this.game.player, s = this.stage;
    if (s === 'surf' && P.mode === 'land') return { key: 'up', at: { x: P.pos.x, z: 8 }, label: 'The beach', step: 3, after: 20, say: 'Crawl up the beach with <b>W</b>' };
    // (she has fallen off a wave: at once it says where the beach is, for she may have been rolled round)
    const fell = this.surf.fell || 0; if (s === 'surf') return { key: 'in' + fell, at: { x: P.pos.x, z: 8 }, label: 'The beach', step: 4, after: fell ? 1.5 : 26, say: 'Swim for the beach with <b>W</b><br>A wave from behind carries her in' };
    if (s === 'crawl') { let to = this.sites.find((q) => !q.by); for (const q of this.sites) if (!q.by && Math.hypot(q.x - P.pos.x, q.z - P.pos.z) < Math.hypot(to.x - P.pos.x, to.z - P.pos.z)) to = q; return { key: 'to' + to.id, at: to, label: SITES[to.id].name, step: 2, after: 20, say: 'Crawl with <b>W</b> to one of the lights<br>She digs where she stops' }; }
    return s === 'dig' || s === 'lay' || s === 'cover' ? { key: s, prog: this.prog, grain: 0.05, after: 14, say: 'Hold the <b>Space</b> bar down<br>until the ring is full' } : null;
  }

  update(dt) {
    super.update(dt);
    const G = this.game, P = G.player, I = G.input;
    this.surf.update(dt);
    if (this.stage === 'surf' && P.mode === 'land' && P.pos.z > -3) {
      // the sand has her. (She may turn round and swim out for one more, until she is up the beach)
      this.stage = 'crawl'; G.ui.setObjective('Return to the sand where you were born'); G.ui.tips('<b>W A S D</b> or <b>arrows</b> crawl<br>Follow the lights');
    }
    if (this.surf.on && this.stage !== 'surf' && P.pos.z > 15) { this.surf.end(); P.bounds.minZ = -2; }
    if (this.leaving !== null && this.leaving !== undefined) {
      // she turns and crawls down to the water, and when the nights begin to fly she is as quick as they are
      this.pass(true); this.leaving += dt; P.aimYaw = dampAngle(P.aimYaw, this.wayOut(), 2.4, dt); P.aimPitch = 0;
      if (this.hurry) { const v = dt * 9 * this.hurry; P.pos.x += Math.sin(P.aimYaw) * v; P.pos.z += Math.cos(P.aimYaw) * v; P.pos.y = groundHeight(P.pos.x, P.pos.z); }
      if (P.pos.z < -13) this.gone(); // (when the sea has closed over her: she is watched all the way)
    }
    if (this.shot) {
      const Q = this.shot, o = this.lens; Q.t += dt; const k = smoothstep(0, 2.6, Q.t);
      o.pos.copy(Q.far.pos).lerp(Q.near.pos, Q.k); o.look.copy(Q.far.look).lerp(Q.near.look, Q.k); if (k < 1) { o.pos.lerpVectors(Q.a.pos, o.pos, k); o.look.lerpVectors(Q.a.look, o.look, k); } o.fov = lerp(Q.a.fov, 54, k);
      o.pos.y = Math.max(o.pos.y, groundHeight(o.pos.x, o.pos.z) + 0.5); G.rig.pos.copy(o.pos); G.rig.look.copy(o.look);
    }
    this.glow = clamp(this.glow + (this.stage === 'crawl' ? dt * 0.3 : -dt), 0, 1); if (this.lights) this.lights.show(this.glow);
    let d = 1e9, near = this.sites[0];
    for (const st of this.sites) { if (st.by) continue; const ds = Math.hypot(P.pos.x - st.x, P.pos.z - st.z); if (ds < d) { d = ds; near = st; } }
    const held = I.actionHeld;
    if (this.stage === 'crawl') this.nameSites(); else if (this.tags && this.tags.length) this.unname();
    if (this.stage === 'crawl') {
      // (two of them, one place: she goes round the other one, not through her while she lays)
      const Q = G.coop && G.coop.partner;
      if (Q && Q.visible && P.mode === 'land') { const dx = P.pos.x - Q.pos.x, dz = P.pos.z - Q.pos.z, l = Math.hypot(dx, dz) || 1, m = P.size * 1.15; if (l < m) { const k = ((m - l) / l) * Math.min(1, dt * 7); P.pos.x += dx * k; P.pos.z += dz * k; } }
      // once she is up the beach, say what the lights mean
      if (!this.siteTip && P.pos.z > 20) {
        this.siteTip = 1;
        G.ui.setObjective('Choose where to nest'); G.ui.tips('');
      }
      if (d < 2.4) {
        this.site = near;
        G.stats.site = near.id; this.count = eggsOf(this.facts(near.id)); this.why = reasons(this.facts(near.id));
        this.say('dig', { id: near.id, by: G.turtleName || 'Her partner' });
        if (G.debris) G.debris.bare([[near.x, near.z, 3.4]]);
        this.stage = 'dig';
        // she turns to the dunes as she settles. (And she stays: what had taken her over the last yards of the swim home was
        // still set to "go on", and with the keys out of the player's hands she crawled off, out of the picture, before the nest was begun)
        P.auto = { forward: false }; P.landSpeed *= 0.3;
        const f = new THREE.Vector3(Math.sin(this.faces = clamp(wrapAngle(P.yaw), -0.7, 0.7)), 0, Math.cos(this.faces));
        // (from the side where nothing stands between: a deck chair filled the picture)
        const S = P.size, clear = (s) => { let c = 0; for (const o of G.obstacles) { if (!o.h) continue; const x = P.pos.x + f.z * s * S * 1.5 - f.x * S * 2, z = P.pos.z - f.x * s * S * 1.5 - f.z * S * 2; c += Math.max(0, 3 + o.r - Math.hypot(o.x - x, o.z - z)) + Math.max(0, 3 + o.r - Math.hypot(o.x - (P.pos.x + f.x * S * 2 - f.z * s * S * 2), o.z - (P.pos.z + f.z * S * 2 + f.x * s * S * 2))); } return c; };
        const side = clear(1) <= clear(-1) ? 1 : -1;
        this.laying = new Laying(this); this.laying.begin(f, side); this.site = { id: near.id, x: this.laying.hole.x, z: this.laying.hole.z };
        P.control = false;
        G.ui.setObjective('Dig a nest in the warm sand');
        G.ui.prompt('Hold Space to dig'); G.parts.way.drop('guide');
        G.ui.tips('');
        G.audio.chime();
      }
    } else if (this.stage === 'dig' || this.stage === 'lay' || this.stage === 'cover') {
      // (the hind flippers are moved by laying.js: her front ones only while she digs)
      P.digging = true; P.yaw = P.aimYaw = dampAngle(P.yaw, this.faces, 2.2, dt);
      this.laying.update(dt, held, I.action);
      const at = this.prog + (this.stage === 'lay' ? 1 : this.stage === 'cover' ? 2 : 0); if (at !== this.ringAt && (this.ringT -= dt) <= 0) { this.ringT = 0.25; this.ringAt = at; if (G.coop && G.coop.on) this.say('ring', this.howFar()); }
    }
    if (this.stage === 'closed') {
      // (for two: the last wave hatches when both nests are closed. Whoever was first ended the other one's life in the middle of her way up the beach)
      // (her patience does not run out while the other one is at her nest and gets on with it)
      const Q = !(this.again && this.running) && !this.plan && G.coop && G.coop.world.nestOpen(this.waitT);
      // (back from a reload in a room: a moment to hear who is there and how far they are, before she takes herself for alone)
      if (!Q && this.again && G.net.active && !this.running && !this.plan && (this.hold = (this.hold || 0) + dt) < 3) { /* listening */ }
      else if (!Q) { if (this.running || this.plan) this.wave = 0; this.stage = 'done'; G.ui.tips(''); if (G.coop) G.coop.world.finale(7); this.finale(); } // (the wave runs already: it is that one, for both)
      else { if (!this.waitT) { G.ui.setObjective('Her nest is safe'); G.ui.tips(`Waiting for ${Q.name} to finish hers`); G.ui.prompt(''); G.ui.hold(null); } this.vigil(dt, Q); if (this.waitT < 140 || G.time - this.mateT > 40) this.waitT += dt; }
    }
    if (this.film === 'nights') this.late();
    const other = this.dug.find((q) => !q.mine); if (other && (!this.film || this.film === 'mark')) this.kit.other(other.x, other.z, this.theirNest(other, dt));
    const V = this.watch; this.watcher = V.act === 'settle' && V.v.on && !V.v.go && Math.hypot(V.pos.x - P.pos.x, V.pos.z - P.pos.z) < 34 ? V.pos : null;
    // (her nest is being marked: whoever has seen enough goes on to the night they hatch)
    if (this.film === 'mark' && I.action && this.shot && this.shot.t > 2.5 && !this.hasten) this.say('on');
    this.outro.update(dt);
  }

  // How far she is with her nest, said four times a second: s 0 she digs, 1 she lays, 2 she covers it, p how much of that is done, n the eggs, u her scoops
  howFar() { const L = this.laying; return { s: this.stage === 'lay' ? 1 : this.stage === 'cover' ? 2 : 0, p: +this.prog.toFixed(3), n: this.eggCount, u: L ? +(L.scoop || 0).toFixed(2) : 0 }; }
  // And how the other one's looks here: between two words it goes on evenly, so the hole, the eggs and the sand over them are the same in both windows, and
  // it never closes at one blow
  theirNest(q, dt) {
    const G = this.game, F = (q.at ||= { st: 0, k: 0, n: 0, c: 0, go: 0 }), w = q.said || { s: 0, p: clamp((G.time - q.t) / 12, 0, 1), n: 0, u: (G.time - q.t) / TUNE.laying.scoop }, st = q.shut ? 3 : w.s, u = w.u * TUNE.laying.scoop, Q = G.coop && G.coop.partner;
    const near = (a, b) => (Math.abs(b - a) < 0.004 ? b : damp(a, b, 7, dt)); F.k = near(F.k, st ? 1 : w.p); F.n = st ? Math.max(F.n, w.n) : 0; F.c = st === 3 ? Math.min(1, F.c + dt / 3) : st === 2 ? near(F.c, w.p) : 0;
    F.st = st === 3 && F.c < 1 ? 2 : st; F.go = u - F.go > 3 ? u : F.go + dt * clamp((u - F.go) * 4, 0, 2.2);
    if (Q && Q.visible && Q.digging) { sandToo(G, F, Q, q.x, q.z); const e = Q.size * 0.5 * Q.species.shape.shellL + 0.06; (F.from ||= new THREE.Vector3()).set(Q.pos.x - Math.sin(Q.yaw) * e, beachY(q.x, q.z) + 0.16, Q.pos.z - Math.cos(Q.yaw) * e); }
    F.from ||= new THREE.Vector3(q.x, beachY(q.x, q.z) + 0.16, q.z); return F;
  }
  // a ring of small lights that runs out over the sand round this place, from so far to so far
  round(c, r0, r1) {
    const X = this.game.particles.glow, n = 54, h = (x, z) => beachY(x, z) + 0.07;
    for (let i = 0; i < n; i++) { const a = (i / n) * TAU, s = Math.sin(a), k = Math.cos(a), x = c.x + s * r0, z = c.z + k * r0, y = h(x, z), e = r1 * rand(0.97, 1.03), f = 1 / 0.52; X.spawn(x, y, z, s * (e - r0) * f, (h(c.x + s * e, c.z + k * e) - y) * f, k * (e - r0) * f, rand(1.3, 1.7), rand(0.06, 0.1), PALE); }
  }
  // One of them calls: a chirp and a ring of light round her, and then one round the nest of the other one, who lifts her head. The same in both windows
  sing(mine) {
    const G = this.game, P = G.player, Q = G.coop && G.coop.partner; if (!Q || G.state !== 'play') return;
    const who = mine ? P : Q, to = mine ? Q : P, q = this.dug.find((e) => e.mine !== mine), S = who.size, a = who.pos.clone(), b = q ? new THREE.Vector3(q.x, 0, q.z) : to.pos.clone();
    G.audio.chirp(); this.round(a, S * 0.6, S * 1.5);
    G.later(0.55, () => { if (G.chapter !== this) return; this.round(b, 0.5, S * 1.3); G.audio.note(4, 0.08); G.audio.note(7, 0.06); if (mine) { if (q && q.at) q.at.heard = G.time; } else if (this.laying) this.laying.heard = G.time; });
    if (!mine && G.time > (this.sungT || 0)) { this.sungT = G.time + 14; G.ui.toast(`${Q.name} is with you`, 'good', true); }
  }

  // the last one has fallen: what the results tell, and what the other window hears
  laid() {
    const G = this.game, S = SIRES[G.stats.sire], e = G.stats.energy ?? 0.4; G.stats.eggs = this.count; G.stats.why = this.why.map((r) => ({ say: r.say, n: r.n })); G.stats.hatched = hatchOf(this.count, this.site.id, (S && S.live) || 1, e); G.stats.shallow = lacks(this.site.id, e) > 0.12;
    G.player.model.setGlow(0); G.player.eggs = false;
  }
  // it is closed: hers from here on, whatever happens to the page
  shut() {
    const G = this.game, H = this.laying.hole; this.prog = 0; this.stage = 'closed'; this.waitT = 0; G.shutHere = true;
    G.stats.closed = { id: G.stats.site, x: +H.x.toFixed(2), z: +H.z.toFixed(2), seed: 1 + Math.floor(Math.random() * 1e6) };
    this.say('shut', { x: G.stats.closed.x, z: G.stats.closed.z }); G.remember();
  }
  // The other window has gone on to the last wave (world.js, finaleIn). Has she a nest of her own? If she was still at it she finishes it now, with
  // all the eggs she would have laid: nobody loses a nest because somebody else could not wait
  ownNest() {
    if (this.stage === 'dig' || this.stage === 'lay' || this.stage === 'cover') { if (this.stage !== 'cover') { this.eggCount = this.count; this.laid(); } this.laying.finish(); }
    return this.stage === 'closed';
  }

  // which light is which: its name over each once she is up the beach and near. (Two names in the same place of the picture: the nearer one is read)
  nameSites() {
    const G = this.game, P = G.player, on = this.stage === 'crawl' && this.siteTip && G.state === 'play';
    this.tags ||= this.sites.map((s) => {
      const d = document.createElement('div'); d.className = 'coop-pop key-tag site-tag'; d.textContent = s.by ? `${s.by}'s nest` : SITES[s.id].name; document.body.appendChild(d); return d;
    });
    this.compare(on);
    const seen = [];
    this.sites.map((s, i) => ({ s, i, d: Math.hypot(s.x - P.pos.x, s.z - P.pos.z) })).sort((a, b) => a.d - b.d).forEach(({ s, i, d }) => {
      const v = _site.set(s.x, groundHeight(s.x, s.z) + 2.1, s.z), t = this.tags[i]; v.project(G.camera);
      // (a name at the edge of the picture is moved in until it can be read whole, and two of them never lie on each other)
      const h = (t.half ||= t.offsetWidth / 2) + 12, x = Math.max(h, Math.min(innerWidth - h, ((v.x + 1) / 2) * innerWidth)), y = Math.max(118, ((1 - v.y) / 2) * innerHeight), show = on && d < 45 && v.z < 1 && Math.abs(v.x) < 0.94 && !seen.some((o) => Math.abs(o.x - x) < h + o.h - 8 && Math.abs(o.y - y) < 40);
      if (show) seen.push({ x, y, h }); t.style.opacity = show ? '1' : '0'; // (behind her: none)
      t.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`;
    });
  }
  unname() { for (const t of this.tags || []) t.remove(); this.tags = []; if (this.row) { const e = this.row; this.row = null; e.classList.remove('on'); setTimeout(() => e.remove(), 700); } }
  // all five side by side, in the order in which they lie before her, for as long as she looks for one: what each of them is worth to her tonight, and
  // the one she is nearest to is lit
  compare(on) {
    const G = this.game, P = G.player;
    if (!this.row) {
      const e = G.stats.energy ?? 0.4, row = (say, n) => `<span>${say}<i>${[1, 2, 3, 4, 5].map((k) => `<u class="${n >= k ? 'on' : n > k - 1 ? 'half' : ''}"></u>`).join('')}</i></span>`, R = (this.row = document.createElement('div')); this.litOn = undefined; R.className = 'nest-row';
      R.innerHTML = `<p>${strengthOf(e)}</p><div></div><small>Lit: the nearest one \u00b7 Eggs: how many she lays there \u00b7 Safe: how many of them hatch</small>`; document.body.append(R);
      this.cards = this.sites.slice().sort((a, b) => b.x - a.x).map((s) => { const d = document.createElement('section'), n = dotsOf(s.id, e); d.innerHTML = `<b></b>${s.by ? '<span>Taken</span>' : row('Eggs', n[0]) + row('Safe', n[1])}`; d.firstChild.textContent = s.by ? `${s.by}'s nest` : SITES[s.id].name; if (s.by) d.className = 'taken'; R.children[1].append(d); return { s, d }; });
    }
    let near = null, best = 1e9; for (const { s } of this.cards) { const l = Math.hypot(s.x - P.pos.x, s.z - P.pos.z); if (!s.by && l < best) { best = l; near = s; } }
    if (near !== this.lit || this.litOn !== on) { this.lit = near; this.litOn = on; for (const c of this.cards) c.d.classList.toggle('near', c.s === near); this.row.classList.toggle('on', !!on); }
  }

  // She is done, and her friend is not. The lens goes over to the other nest and stands by at a kind distance; as long as her friend is still in the water
  // it stays with her, over her nest and out to the sea. The mouse turns it, up to the sky as well
  vigil(dt, Q) {
    const G = this.game, P = G.player, V = (this.eye ||= { t: 0, of: null, on: false, lens: { pos: G.rig.pos.clone(), look: G.rig.look.clone(), fov: 52, follow: 60, lambda: 40 }, to: new THREE.Vector3(), at: new THREE.Vector3() }); if ((V.t += dt) < 2.4) return;
    const on = Q.mode === 'land' && !Q.away && Q.visible && Q.pos.z > (V.on ? 1 : 7), w = on ? Q : P, S = P.size, far = S * 3.1, cut = V.of !== w; if (Number.isFinite(this.faces)) P.yaw = this.faces;
    if (cut) {
      V.of = w; V.on = on; G.lookFree = true; document.body.classList.add('vigil'); const a = on ? w.yaw + 0.8 : Math.PI, o = this.outro.stand(w.pos.x - Math.sin(a) * far, w.pos.z - Math.cos(a) * far, w.pos.x, w.pos.z, G.obstacles); P.aimYaw = Math.atan2(w.pos.x - o.x, w.pos.z - o.z); P.aimPitch = 0;
      G.ui.tips(`${on ? `Watching over ${Q.name} until her nest is safe too` : `${Q.name} is still on her way \u00b7 look around with the mouse`}<br><b>Space</b> calls to her`);
    }
    if (G.input.tap('Space', 'KeyE') && G.time > (this.singT || 0)) { this.singT = G.time + 1.2; this.say('sing'); }
    const a = P.aimYaw, up = P.aimPitch, x = w.pos.x - Math.sin(a) * far, z = w.pos.z - Math.cos(a) * far; let low = 0.5; for (const o of G.obstacles) if (o.h > 0.12) low = Math.max(low, smoothstep(o.r + 0.7, o.r + 0.2, Math.hypot(o.x - x, o.z - z)) * (Math.min(o.h, 2) + 0.35));
    V.to.set(x, Math.max(groundHeight(x, z) + low, w.pos.y + S * (0.95 - up * 1.5)), z); V.at.set(w.pos.x, w.pos.y + S * (0.2 + Math.max(0, up) * 3.4), w.pos.z);
    const L = V.lens, k = cut ? 1 : 1 - Math.exp(-6 * dt); L.pos.lerp(V.to, k); L.look.lerp(V.at, k); G.rig.override = L; G.rig.blend = 1; if (cut) { G.rig.pos.copy(L.pos); G.rig.look.copy(L.look); }
  }
  unwatch() { if (this.eye) { this.eye = null; this.game.lookFree = false; document.body.classList.remove('vigil'); } }

  // Her nest is closed. She turns round and goes back to the sea, and sixty nights go by over the smooth sand in one picture: the moon goes
  // down, a day passes, and before the next dawn the sand stirs. (There are stakes round the nest when that first night is over)
  async finale() {
    const G = this.game, P = G.player;
    this.unwatch(); if (this.surf.on) this.surf.end(); if (this.laying) this.laying.end(); this.unname();
    P.control = false; P.digging = false; P.mode = 'land';
    G.stats.nested = true;
    G.ui.tips(''); G.ui.setObjective(''); G.ui.prompt(''); G.ui.hold(null);
    const sx = this.site ? this.site.x : NEST.x, sz = this.site ? this.site.z : NEST.z;
    const c = new THREE.Vector3(sx, groundHeight(sx, sz), sz), S = P.size;
    // the lens draws back to the land side of the nest, low, with the way to the sea before it
    this.lens = G.rig.override = { pos: G.rig.pos.clone(), look: G.rig.look.clone(), fov: 54, follow: 60, lambda: 40 }; G.rig.blend = 1;
    const far = this.outro.stand(c.x + S * 1.7, c.z + S * 3.9, c.x - S * 0.3, c.z - S * 2.5, G.obstacles); // (where nothing stands before it)
    this.shot = { t: 0, a: { pos: G.rig.pos.clone(), look: G.rig.look.clone(), fov: G.rig.fov }, far: { pos: new THREE.Vector3(far.x, c.y + S * 0.95, far.z), look: c.clone().add(new THREE.Vector3(-S * 0.3, S * 0.35, -S * 2.5)) }, near: { pos: c.clone().add(new THREE.Vector3(2.2, 1.3, 2.8)), look: c.clone().add(new THREE.Vector3(0, 0.2, -1.5)) }, k: 0 };
    this.leaving = 0; P.auto = { forward: true }; if (P.bounds) P.bounds.minZ = -16; document.body.classList.add('passing'); G.ui.hush = true; // (what lies on the sand is not told of now)
    // she crawls down to the water, and behind her the volunteer comes to the nest and marks it: a stake, a knock, the tape to the next one
    this.joins(); this.film = 'mark'; if (!this.again && this.watch.leads()) this.watch.mark(sx, sz);
    const notes = (this.notes = new Notes(this)), t0 = G.time; // (of the nest in the picture, in both windows: it told one of them of her own nest, beside the other one's turtle and the other one's log)
    if (this.dug.filter((q) => q.shut).length > 1) G.later(1.2, () => { if (this.film === 'mark') G.ui.line('Both nests are safe. They go back to the sea', 4200); });
    while (G.chapter === this && !this.hasten && !this.again && !this.late() && G.time - t0 < 34 && !(this.watch.act === 'mark' && G.time > this.watch.over)) { notes.tell(G.time - t0); await G.sleep(0.1); }
    if (G.chapter !== this) { notes.end(); return; }
    this.joins(); this.film = 'nights'; G.later(1.6, () => notes.end());
    G.skyfx.hold(); G.setSky('dawn');
    const marks = () => {
      this.past = true; // (whoever still digs on the other one's beach is not on this one any more: net/remotePlayer.js)
      this.gone(); G.eggs.clear(); G.parts.patrol.kit.clear(); G.beach.pit.visible = false; if (G.debris) G.debris.bare([]); G.tracks.clear(); G.skyfx.release();
      // (every nest of this night has its stakes by the morning, wherever it is)
      const W = this.watch, two = this.dug.find((q) => q.shut && Math.hypot(q.x - sx, q.z - sz) > 1), size = TUNE.patrol.stakes; W.clear(); this.kit.other(0, 0, 0);
      if (G.landmarks) { G.landmarks.stake(0, sx, sz, 1, W.from || 0, size); if (two) G.landmarks.stake(1, two.x, two.z, 1, 0, size); }
    };
    G.later(2.4, () => { if (this.stage === 'done') G.ui.line('Sixty nights later', 4200); });
    // the 28th of August again: the same setting moon she hatched under. (In a room the leading window's clock goes on from there)
    await new Promise((done) => {
      const R = G.passage.runSky('finale', TUNE.pass.nights, { nights: 2, always: true, delay: 2.4, night: marks, done, each: (k) => { this.shot.k = smoothstep(0.35, 1, k); this.hurry = smoothstep(0, 0.12, k); } });
      if (!R) done();
    });
    if (G.chapter !== this) return;
    this.gone(); this.stage = 'finale'; this.shot = null; this.past = true;
    this.lens.follow = 2; G.rig.override = this.lens;
    G.audio.intensity = 0.8;
    // Who of them gets to the sea is worked out from one number (play/outroPlan.js), and whoever leads says it: the same run in both windows
    // (and if nothing is heard from her for a while, whoever is here says it: there is never more than one, see planned)
    for (let k = 0; k < 30 && !this.plan && G.chapter === this && !this.watch.leads(); k++) await G.sleep(0.1);
    if (G.chapter !== this) return;
    if (!this.plan) this.say('plan', { c: Math.round(G.net.now()), seed: (G.stats.closed && G.stats.closed.seed) || 1 + Math.floor(Math.random() * 1e6), n: waveOf(this.site.hatched ?? G.stats.hatched), x: +c.x.toFixed(2), z: +c.z.toFixed(2), t0: +(G.time + 1.9).toFixed(2), ...this.second(c.x, c.z) });
    G.stats.hatchlings = this.site.hatched ?? G.stats.hatched ?? 0; this.outro.begin(this.plan, G.species); this.whose(this.plan);
    // the sand stirs, then they come up
    for (let k = 0; k < 16 && this.outro.t < 2.4 && G.chapter === this; k++) { G.particles.sand.burst(c.clone().add(new THREE.Vector3(rand(-0.6, 0.6), 0.05, rand(-0.6, 0.6))), 6, 1.2, 0.7, 0.05, null, 1); await G.sleep(0.16); }
    if (G.chapter !== this) return;
    G.ui.setObjective('');
    // (and then the other nest boils over: said by whoever leads, and if nothing is heard, by whoever is here, as above)
    for (;;) {
      while (G.chapter === this && !this.outro.over) await G.sleep(0.1);
      const p = this.plan; for (let k = 0; k < 30 && p.n2 && this.plan === p && G.chapter === this && !this.watch.leads(); k++) await G.sleep(0.1);
      if (G.chapter !== this) return; if (this.plan !== p) continue; if (!p.n2) break;
      this.say('plan', { c: Math.round(G.net.now()), seed: p.seed + 1, n: p.n2, x: p.x2, z: p.z2, t0: +(G.time - 0.9).toFixed(2), g: 1 });
    }
    G.audio.chime();
    await G.ui.line('And so the ocean begins again', 3600);
    // (no dark before the end either: the lens has risen over the water, and her life is told in front of it)
    if (G.chapter === this) { this.stage = 'told'; await G.sleep(0.8); document.body.classList.remove('passing'); G.ui.hush = false; G.finish(); }
  }

  // she is in the water, and not seen again
  // straight down to the water, and round the trunk if she has nested behind it
  wayOut() {
    const G = this.game, P = G.player, R = P.size * 0.6 + 0.5; let lo = 1e9, hi = -1e9, z = 0;
    for (const o of G.obstacles) if (o.nest && o.z < P.pos.z + 1 && Math.abs(o.x - P.pos.x) < 9) { lo = Math.min(lo, o.x - o.r - R); hi = Math.max(hi, o.x + o.r + R); z = o.z; }
    if (P.pos.x <= lo || P.pos.x >= hi) return Math.PI; const x = P.pos.x - lo < hi - P.pos.x ? lo - 0.4 : hi + 0.4; return Math.atan2(x - P.pos.x, Math.min(-0.3, z - P.pos.z));
  }
  gone() { const P = this.game.player; P.visible = false; P.mode = 'locked'; P.auto = { forward: false }; this.leaving = null; this.pass(false); }

  // On her way back to the sea she picks nothing up: a tooth or a shell held before the lens would stand in the middle of the sixty nights.
  // (Every frame while she crawls: no shell is within her reach, the small ones do not say their names, and the teeth count as taken until she is gone)
  pass(on) {
    const G = this.game, W = G.seashells, F = G.album && G.album.finds;
    if (on && W && W.near) { W.near.length = 0; W.lookT = 0.2; W.metT = Math.max(W.metT || 0, 0.2); }
    if (on && F && !this.lain) for (const t of (this.lain = (F.teeth || []).filter((t) => !t.got))) t.got = true;
    if (!on && this.lain) { for (const t of this.lain) t.got = false; this.lain = null; }
  }

  exit() {
    const G = this.game;
    document.body.classList.remove('passing'); if (this.lens) G.ui.hush = false; G.skyfx.release(); G.passage.sky = null; G.player.bounds = G.player.bend = null; G.player.digging = false; G.eggs.mesh.material.color.setHex(0xb9ad94);
    this.unwatch(); if (this.notes) this.notes.end(); this.outro.end(); this.watch.clear(); this.pass(false);
    this.unname(); this.surf.end(); if (this.laying) this.laying.end(); G.parts.patrol.kit.clear(); G.eggs.clear();
    if (this.lights) this.lights.show(0); if (G.debris) G.debris.bare([]); if (G.tracks && G.tracks.layStatics) G.tracks.layStatics(G.worldSeed);
    if (G.landmarks) { G.landmarks.unstake(); G.landmarks.undressNests(G.obstacles); }
  }
}

export { SPECIES, lerp, smoothstep };
