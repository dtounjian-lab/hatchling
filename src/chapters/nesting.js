// Chapter id 7, Nesting: up the beach, the nest, the eggs, and the finale.
import * as THREE from 'three';
import { Chapter } from './base.js';
import { groundHeight, beachY, WORLD } from '../world/terrain.js';
import { SIRES } from '../lineage.js';
import { SITES, SITE_IDS, places, eggsOf, reasons, hatchOf } from '../play/clutch.js';
import { rand, clamp, lerp, smoothstep, dampAngle, wrapAngle, TAU } from '../core/util.js';
import { SPECIES } from '../species.js';
import { TUNE } from '../tuning.js';
import { SurfIn, startZ } from './surfIn.js';
import { Laying } from './laying.js';
import { Notes } from './notes.js';
import { Outro } from './outro.js';
import { waveOf } from '../play/outroPlan.js';

const NEST = WORLD.nest;
// ============================================================== VIII Nesting
const _site = new THREE.Vector3();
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
    const [x0, y] = TUNE.surfIn.at, x = x0 + (G.net.active ? (G.net.slot ? 3.4 : -3.4) : 0);
    P.placeAt(new THREE.Vector3(x, y, startZ(x, G.time)), 0, 'swim');
    P.vel.set(0, 0, 3); P.bounds = { minX: -45, maxX: 45, minZ: -94, maxZ: 66 };
    this.surf = new SurfIn(this); this.surf.begin();
    P.health = P.maxHealth;
    G.rig.override = null;
    G.rig.snap(P);
    G.beach.pit.visible = false;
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
    this.dug = []; this.mate = this.theirs = this.own = null; this.watch = G.parts.patrol.watch; this.watch.begin(this);
    this.site = null; this.outro = new Outro(this); this.plan = null; this.wave = null; this.past = false;
    this.siteTip = 0; this.say('new'); // (is somebody here already, and where does she dig?)
    G.showCard(Nesting.meta);
    G.eggs.mesh.material.color.setHex(0xfff6e4); // (fresh laid, white and wet: in the color they have down in the nest they were bubbles of moonlit sand)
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
    if (k === 'plan') this.plan = d; if (k === 'call') this.outro.hear(d);
    if (k === 'dig') { if (mine) this.own = d; else this.takes({ id: d.id, by: d.by }); }
    // The other one has only just come, or comes once more ("Stuck?"): nothing of hers is here yet, and she is told of the nest that is
    if (k === 'new' && !mine) {
      if (this.theirs || this.mate) { this.takes(null); this.dug = this.dug.filter((q) => q.mine); this.mate = null; this.kit.other(0, 0, 0); }
      const o = this.own, q = this.dug.find((e) => e.mine); if (o) this.say('mine', { id: o.id, by: o.by, mid: this.middle, shut: q && q.shut ? 1 : 0, ...(q ? { x: q.x, z: q.z } : {}) });
    }
    if (k === 'mine' && !mine) {
      if (d.mid !== this.middle && SITE_IDS.includes(d.mid) && (this.stage === 'crawl' || this.stage === 'surf')) this.settle(d.mid);
      this.takes({ id: d.id, by: d.by }); this.dug = this.dug.filter((q) => q.mine); if (Number.isFinite(d.x + d.z)) this.dug.push({ x: d.x, z: d.z, mine: false, shut: !!d.shut, t: this.game.time - 12 });
      this.mate = d.shut ? 'closed' : 'dig';
    }
  }
  // (every word says out of which last wave it comes: net/world.js)
  say(k, data = {}) { super.say(k, { ...data, w: this.wave || 0 }); }
  packLife() { return [SITE_IDS.indexOf(this.middle)]; }
  applyLife(l) { const id = SITE_IDS[l[0]]; if (id && id !== this.middle && (this.stage === 'crawl' || this.stage === 'surf')) this.settle(id); }

  next() {
    const P = this.game.player, s = this.stage;
    if (s === 'surf') return { key: 'in', at: { x: P.pos.x, z: 8 }, label: 'The beach', step: 4, after: 26, say: 'Swim for the beach with <b>W</b><br>A wave from behind carries her in' };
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
      this.leaving += dt; P.aimYaw = dampAngle(P.aimYaw, Math.PI, 2.4, dt); P.aimPitch = 0;
      if (this.hurry) { P.pos.z -= dt * 9 * this.hurry; P.pos.y = groundHeight(P.pos.x, P.pos.z); }
      if (P.pos.z < 1) this.gone();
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
        G.ui.setObjective('Choose where to nest');
        G.ui.tips('<b>Eggs</b> how many she lays there<br><b>Safe</b> how many of them hatch');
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
    }
    if (this.stage === 'closed') {
      // (for two: the last wave hatches when both nests are closed. Whoever was first ended the other one's life in the middle of her way up the beach)
      const Q = G.coop && G.coop.world.nestOpen(this.waitT);
      if (!Q) { this.stage = 'done'; G.ui.tips(''); if (G.coop) G.coop.world.finale(7); this.finale(); }
      else { if (!this.waitT) { G.ui.setObjective('Her nest is safe'); G.ui.tips(`Waiting for ${Q.name} to finish hers`); } this.waitT += dt; }
    }
    const other = this.dug.find((q) => !q.mine); if (other && !this.film) this.kit.other(other.x, other.z, clamp((G.time - other.t) / 12, 0, 1), !!other.shut);
    const V = this.watch; this.watcher = V.act === 'settle' && V.v.on && !V.v.go && Math.hypot(V.pos.x - P.pos.x, V.pos.z - P.pos.z) < 34 ? V.pos : null;
    // (her nest is being marked: whoever has seen enough goes on to the night they hatch)
    if (this.film === 'mark' && I.action && this.shot && this.shot.t > 2.5 && !this.hasten) this.say('on');
    this.outro.update(dt);
  }

  // the last one has fallen: what the results tell, and what the other window hears
  laid() {
    const G = this.game, S = SIRES[G.stats.sire]; G.stats.eggs = this.count; G.stats.why = this.why.map((r) => ({ say: r.say, n: r.n })); G.stats.hatched = hatchOf(this.count, this.site.id, (S && S.live) || 1);
    G.player.model.setGlow(0); G.player.eggs = false;
  }

  // which light is which: its name over each once she is up the beach and near, and what she would have of it. (Two names in the same place of the
  // picture: the nearer one is read)
  nameSites() {
    const G = this.game, P = G.player, on = this.stage === 'crawl' && this.siteTip && G.state === 'play';
    this.tags ||= this.sites.map((s) => {
      const d = document.createElement('div'), S = SITES[s.id], row = (say, n) => `<span>${say}<i>${[1, 2, 3, 4, 5].map((k) => `<u class="${k <= n ? 'on' : ''}"></u>`).join('')}</i></span>`;
      d.className = 'coop-pop key-tag site-tag nest-tag'; d.innerHTML = s.by ? `<b></b>` : `<b>${S.name}</b>${row('Eggs', S.dots[0])}${row('Safe', S.dots[1])}`; if (s.by) d.firstChild.textContent = `${s.by}'s nest`; document.body.appendChild(d); return d;
    });
    const seen = [];
    this.sites.map((s, i) => ({ s, i, d: Math.hypot(s.x - P.pos.x, s.z - P.pos.z) })).sort((a, b) => a.d - b.d).forEach(({ s, i, d }) => {
      const v = _site.set(s.x, groundHeight(s.x, s.z) + 2.1, s.z), t = this.tags[i]; v.project(G.camera);
      const x = ((v.x + 1) / 2) * innerWidth, y = Math.max(118, ((1 - v.y) / 2) * innerHeight), show = on && d < 45 && v.z < 1 && Math.abs(v.x) < 0.94 && !seen.some((o) => Math.abs(o.x - x) < 176 && Math.abs(o.y - y) < 92);
      if (show) seen.push({ x, y }); t.style.opacity = show ? '1' : '0'; // (behind her: none)
      t.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`;
    });
  }
  unname() { for (const t of this.tags || []) t.remove(); this.tags = []; }

  // Her nest is closed. She turns round and goes back to the sea, and sixty nights go by over the smooth sand in one picture: the moon goes
  // down, a day passes, and before the next dawn the sand stirs. (There are stakes round the nest when that first night is over)
  async finale() {
    const G = this.game, P = G.player;
    P.control = false; P.digging = false; P.mode = 'land';
    G.stats.nested = true;
    G.ui.tips(''); G.ui.setObjective(''); G.ui.prompt(''); G.ui.hold(null);
    const sx = this.site ? this.site.x : NEST.x, sz = this.site ? this.site.z : NEST.z;
    const c = new THREE.Vector3(sx, groundHeight(sx, sz), sz), S = P.size;
    // the lens draws back to the land side of the nest, low, with the way to the sea before it
    this.lens = G.rig.override = { pos: G.rig.pos.clone(), look: G.rig.look.clone(), fov: 54, follow: 60, lambda: 40 }; G.rig.blend = 1;
    this.shot = { t: 0, a: { pos: G.rig.pos.clone(), look: G.rig.look.clone(), fov: G.rig.fov }, far: { pos: c.clone().add(new THREE.Vector3(S * 1.7, S * 0.95, S * 3.9)), look: c.clone().add(new THREE.Vector3(-S * 0.3, S * 0.35, -S * 2.5)) }, near: { pos: c.clone().add(new THREE.Vector3(2.2, 1.3, 2.8)), look: c.clone().add(new THREE.Vector3(0, 0.2, -1.5)) }, k: 0 };
    this.leaving = 0; P.auto = { forward: true }; document.body.classList.add('passing'); G.ui.hush = true; // (what lies on the sand is not told of now)
    // she crawls down to the water, and behind her the volunteer comes to the nest and marks it: a stake, a knock, the tape to the next one
    this.film = 'mark'; if (this.watch.leads()) this.watch.mark(sx, sz);
    const notes = (this.notes = new Notes(this)), t0 = G.time;
    while (G.chapter === this && !this.hasten && G.time - t0 < 34 && !(this.watch.act === 'mark' && G.time > this.watch.over)) { notes.tell(G.time - t0); await G.sleep(0.1); }
    if (G.chapter !== this) { notes.end(); return; }
    this.film = 'nights'; G.later(1.6, () => notes.end());
    G.skyfx.hold(); G.setSky('dawn');
    const marks = () => {
      this.past = true; // (whoever still digs on the other one's beach is not on this one any more: net/remotePlayer.js)
      G.eggs.clear(); G.parts.patrol.kit.clear(); G.beach.pit.visible = false; if (G.debris) G.debris.bare([]); G.tracks.clear(); G.skyfx.release();
      // (every nest of this night has its stakes by the morning, wherever it is)
      const W = this.watch, two = this.dug.find((q) => q.shut && Math.hypot(q.x - sx, q.z - sz) > 1), size = TUNE.patrol.stakes; W.clear(); this.kit.other(0, 0, 0);
      if (G.landmarks) { G.landmarks.stake(0, sx, sz, 1, W.from || 0, size); if (two) G.landmarks.stake(1, two.x, two.z, 1, 0, size); }
    };
    G.later(2.4, () => G.ui.line('Sixty nights later', 4200));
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
    if (this.watch.leads()) this.say('plan', { seed: 1 + Math.floor(Math.random() * 1e6), n: waveOf(this.site.hatched ?? G.stats.hatched), x: +c.x.toFixed(2), z: +c.z.toFixed(2), t0: +(G.time + 1.9).toFixed(2) });
    for (let k = 0; k < 90 && !this.plan && G.chapter === this; k++) await G.sleep(0.1);
    if (G.chapter !== this) return;
    G.stats.hatchlings = this.site.hatched ?? G.stats.hatched ?? 0; this.outro.begin(this.plan || { seed: 7, n: waveOf(G.stats.hatched), x: c.x, z: c.z, t0: G.time + 1.5 }, G.species);
    // the sand stirs, then they come up
    for (let k = 0; k < 16 && this.outro.t < 2.4; k++) { G.particles.sand.burst(c.clone().add(new THREE.Vector3(rand(-0.6, 0.6), 0.05, rand(-0.6, 0.6))), 6, 1.2, 0.7, 0.05, null, 1); await G.sleep(0.16); }
    G.ui.setObjective('');
    while (G.chapter === this && !this.outro.over) await G.sleep(0.1);
    if (G.chapter !== this) return;
    G.audio.chime();
    await G.ui.line('And so the ocean begins again', 3600);
    // (no dark before the end either: the lens has risen over the water, and her life is told in front of it)
    if (G.chapter === this) { this.stage = 'told'; await G.sleep(0.8); document.body.classList.remove('passing'); G.ui.hush = false; G.finish(); }
  }

  // she is in the water, and not seen again
  gone() { const P = this.game.player; P.visible = false; P.mode = 'locked'; P.auto = { forward: false }; this.leaving = null; }

  exit() {
    const G = this.game;
    document.body.classList.remove('passing'); if (this.lens) G.ui.hush = false; G.skyfx.release(); G.passage.sky = null; G.player.bounds = null; G.player.digging = false; G.eggs.mesh.material.color.setHex(0xb9ad94);
    if (this.notes) this.notes.end(); this.outro.end(); this.watch.clear();
    this.unname(); this.surf.end(); if (this.laying) this.laying.end(); G.parts.patrol.kit.clear(); G.eggs.clear();
    if (this.lights) this.lights.show(0); if (G.debris) G.debris.bare([]);
    if (G.landmarks) { G.landmarks.unstake(); G.landmarks.undressNests(G.obstacles); }
  }
}

export { SPECIES, lerp, smoothstep };
