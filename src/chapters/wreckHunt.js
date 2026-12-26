// The freighter: what there is to do in and around the shipwreck.
//
//   the hunt     five things the crew left behind, hidden in different places every time. A chart shows
//                every place something could lie; the bosun's list says in words where the five really are.
//                Alone you hold both. Together, one holds the chart and the other the list.
//   the song     each find rings a note. When all five are found the notes make a short tune, and the choir
//                of jellyfish outside the captain's door can sing it: touch them in order and the door opens.
//                Every note belongs to one five-note scale, so nothing a player does can sound wrong.
//   air          inside the ship a breath lasts about a minute and a half. Air pockets refill it. When she
//                runs low a trail of lights leads to the nearest air, and if she runs out she comes to in a
//                pocket: nobody drowns in here and nobody stays lost (a hint appears after a while).
//
// Needs game.wreck (world/wreck.js). Everything here is in world space; the wreck converts.
import * as THREE from 'three';
import { mulberry32, smoothstep, lerp, TAU } from '../core/util.js';
import { std } from '../core/shared.js';
import { WRECK_SITE } from '../world/terrain.js';
import { TODAY } from '../today/day.js'; // [today] an outing of the day may hunt here too

const ROOM_NAMES = {
  stokehold: 'the stokehold', boiler_room: 'the boiler room', engine_room: 'the engine room', engine_room_casing: 'the engine casing',
  shaft_tunnel: 'the shaft tunnel', shaft_well: 'the shaft well', steering_flat: 'the steering flat', crew_corridor: 'the crew corridor',
  crew_cabin_a: 'the first cabin', crew_cabin_b: 'the second cabin', crew_cabin_c: 'the last cabin', chart_room: 'the chart room',
  captains_cabin: "the captain's cabin", fidley_top: 'the fidley', wheelhouse: 'the wheelhouse', stern_deckhouse: 'the stern deckhouse',
  hold_2: 'the after hold', hold_2_hatch: 'the hatch of the after hold', hold_1: 'the forward hold', tween_gallery: 'the gallery of the forward hold',
  chain_locker: 'the chain locker', forecastle: 'the forecastle', outside: 'outside the hull',
};
// where each hiding place is, in the words of the bosun's list
const CLUES = {
  behind_the_boiler: 'Low in the ship, behind the one boiler still on its seat',
  engine_flywheel: 'At the foot of the great engine, by the flywheel',
  shaft_well: 'Aft of the engine, down the well where the shaft ran',
  steering_gear: 'Under the counter, beside the steering gear',
  last_cabin: 'In the last cabin off the crew corridor, the one torn open to the sea',
  chart_table: 'On the chart table, behind the bridge',
  ships_wheel: 'At the wheel, where the helmsman stood',
  deckhouse_locker: 'In the locker of the little house on the stern',
  coal_pile: 'Where the stokers shovelled, in the spilled coal',
  barrel_hold_1: 'Among the barrels, under the open hatch where the sun comes in',
  cable_coil: 'In the coil of cable in the forward hold',
  gallery_ledge: 'On the ledge of the gallery, halfway up the forward hold',
  lumber_tangle: 'In the tangle of lumber in the after hold',
  chain_locker: 'Right forward, where the anchor chain sleeps',
  forecastle_bunk: 'In a bunk in the forecastle, where the crew slept',
  ships_bell: "On the forecastle deck, under the ship's bell",
  rolled_boiler: 'In the gap where she broke, by the boiler that rolled out',
};
const THINGS = [
  { id: 'compass', name: 'a brass compass' }, { id: 'lamp', name: "the engineer's lamp" }, { id: 'whistle', name: "the bosun's whistle" },
  { id: 'sextant', name: 'a sextant' }, { id: 'watch', name: 'a pocket watch' }, { id: 'bottle', name: 'a bottle, still corked' },
  { id: 'spyglass', name: 'a spyglass' }, { id: 'key', name: 'a ring of keys' }, { id: 'coin', name: 'a handful of coins' },
];
// one scale for everything that rings in the wreck (D major pentatonic)
export const SCALE = [62, 64, 66, 69, 71];
const NOTE_COLORS = ['#7fe0ff', '#9dffc8', '#ffe59a', '#ffb07a', '#e59aff'];
const BREATH_INSIDE = 85; // seconds a full breath lasts inside the hull

const _v = new THREE.Vector3(), _a = new THREE.Vector3();

function thingGeo(id) {
  const L = (pts, seg = 14) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg);
  switch (id) {
    case 'compass': return new THREE.CylinderGeometry(0.2, 0.2, 0.09, 20);
    case 'lamp': return L([[0, 0], [0.13, 0], [0.13, 0.05], [0.09, 0.08], [0.11, 0.3], [0.05, 0.36], [0.02, 0.42], [0, 0.42]]);
    case 'whistle': return new THREE.CapsuleGeometry(0.035, 0.26, 4, 10).rotateZ(Math.PI / 2);
    case 'sextant': return new THREE.TorusGeometry(0.2, 0.018, 6, 18, Math.PI * 0.6).rotateZ(Math.PI * 0.2);
    case 'watch': return new THREE.CylinderGeometry(0.11, 0.11, 0.035, 20).rotateX(Math.PI / 2);
    case 'bottle': return L([[0, 0], [0.07, 0], [0.075, 0.2], [0.03, 0.27], [0.028, 0.36], [0, 0.36]]);
    case 'spyglass': return L([[0, 0], [0.05, 0], [0.05, 0.2], [0.04, 0.2], [0.04, 0.36], [0.03, 0.36], [0.03, 0.5], [0, 0.5]], 12).rotateZ(Math.PI / 2);
    case 'key': return new THREE.TorusGeometry(0.09, 0.012, 6, 16);
    default: return new THREE.CylinderGeometry(0.06, 0.06, 0.015, 14);
  }
}

export class WreckHunt {
  constructor(game) {
    this.game = game;
    this.state = 'idle'; // idle -> hunt -> song -> open -> done
    this.items = [];
    this.found = new Set();
    this.choir = [];
    this.song = [];
    this.songAt = 0;
    this.insideT = 0; // seconds inside without finding anything
    this.lowT = 0;
    this.hintT = 0;
    this.trailT = 0;
    this.doorK = 0;
    this.mapOpen = false;
    this.group = new THREE.Group();
    game.scene.add(this.group);
    this.brass = std({ color: 0xb08a3c, roughness: 0.42, metalness: 0.85 }, { key: 'huntBrass', caustics: 0, rim: 0.5 });
    // (one of each kind of thing, never seen: so that what they are drawn with is ready before the ship is in sight)
    this.logMat = std({ color: 0x5a3b22, roughness: 0.7, metalness: 0.05 }, { key: 'huntLog', caustics: 0, rim: 0.4 });
    for (const m of [this.brass, this.logMat]) { const o = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), m); o.scale.setScalar(1e-4); this.group.add(o); }
    this.buildHUD();
  }

  get wreck() { return this.game.wreck; }
  get coop() { return this.game.coop; }
  // who holds what: alone, both; together, the first seat holds the chart and the second the list
  // (only while both of them are at the ship: whoever is there by herself has the two of them)
  get hasChart() { return !this.pair || this.game.net.slot === 0; }
  get hasList() { return !this.pair || this.game.net.slot !== 0; }
  pairUp() {
    const p = this.coop.on && this.coop.partner, d = p && p.visible ? Math.hypot(p.pos.x - WRECK_SITE.x, p.pos.z - WRECK_SITE.z) : 1e9, was = this.pair;
    this.pair = d < (was ? 190 : 130);
    if (was === undefined || was === this.pair || this.state === 'idle') return;
    if (this.mapOpen && !this.hasChart) this.toggleMap(false);
    if (this.state === 'hunt' && this.hudOn) this.game.ui.toast(this.pair ? (this.hasChart ? `${p.name} is here and takes the list. You keep the chart` : `${p.name} is here and takes the chart. You keep the list`) : 'You have the chart and the list to yourself', 'good');
    this.refreshHUD();
  }

  // ------------------------------------------------------------------ setting a hunt
  // The same seed gives the same hunt: both players of a room, and a different one each life.
  seed() {
    const G = this.game, N = G.net;
    let n = 0;
    try { n = parseInt(localStorage.getItem('hatchling.hunts') || '0', 10) || 0; } catch (e) { /* storage unavailable */ }
    if (N.joined && N.seed !== null) return (N.seed ^ ((N.shared.huntN || 0) * 7919)) >>> 0;
    return (G.worldSeed ^ (n * 2654435761) ^ ((G.heritage ? G.heritage.gen : 0) * 40503)) >>> 0;
  }

  begin() {
    const W = this.wreck, r = mulberry32(this.seed()); this.huntN = this.game.net.shared.huntN || 0;
    const pool = W.treasure.filter((t) => t.id !== 'captains_desk' && CLUES[t.id]);
    const sh = (arr) => { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
    // two from the stern half, two from the bow half, one from anywhere: the hunt covers the whole ship
    const local = (t) => (t.local ? t.local.z : W.toLocal ? W.toLocal(_v.copy(t.pos)).z : 0);
    const stern = sh(pool.filter((t) => local(t) < 0)), bow = sh(pool.filter((t) => local(t) >= 0));
    const picks = [...stern.slice(0, 2), ...bow.slice(0, 2)];
    picks.push(sh(pool.filter((t) => !picks.includes(t)))[0]);
    const things = sh(THINGS), notes = sh([0, 1, 2, 3, 4]);
    this.spots = pool;
    this.items = sh(picks).map((t, i) => ({ i, spot: t, thing: things[i], note: notes[i], found: false, mesh: null, bob: r() * 6 }));
    for (const it of this.items) {
      const m = new THREE.Mesh(thingGeo(it.thing.id), this.brass);
      m.scale.setScalar(1.5);
      m.position.copy(it.spot.pos); m.position.y += 0.45;
      this.group.add(m);
      it.mesh = m;
    }
    // the tune: the five notes in an order of their own
    this.song = sh([0, 1, 2, 3, 4]);
    this.found.clear();
    this.songAt = 0;
    this.state = 'hunt';
    this.insideT = 0;
    const G = this.game;
    G.ui.banner('The Freighter', 'A century under the Gulf. Five things her crew left behind');
    G.ui.toast(this.pair ? (this.hasChart ? 'You hold the chart: M opens it. Your partner holds the list' : 'You hold the bosun\'s list. Your partner holds the chart') : 'M opens the chart. The list says where to look', 'good');
    // (a partner who arrives later asks the room what is already found)
    const have = G.net.shared && G.net.shared.huntFound;
    if (Array.isArray(have)) for (const k of have) this.take(k, true);
    if (G.net.shared && G.net.shared.huntDoor && this.state === 'song') this.openDoor(true);
    if (G.net.shared && G.net.shared.huntDone && this.state === 'open') this.finish(true);
    this.refreshHUD();
  }

  // ------------------------------------------------------------------ finding
  take(i, quiet = false) {
    const it = this.items[i], G = this.game;
    if (!it || it.found) return;
    it.found = true;
    this.found.add(i);
    it.mesh.visible = false;
    this.insideT = 0;
    if (!quiet) {
      G.audio.note && G.audio.note(it.note, 0.2);
      G.ui.toast(`Found: ${it.thing.name}`, 'gold');
      G.particles.glow.burst(it.spot.pos, 14, 1.6, 1.4, 0.12, new THREE.Color(NOTE_COLORS[it.note]));
      G.player.growth = Math.min(1, G.player.growth + 0.012);
      G.stats.treasures = (G.stats.treasures || 0) + 1;
    }
    if (this.found.size >= this.items.length && this.state === 'hunt') this.beginSong(quiet);
    this.refreshHUD();
  }

  found1(i) {
    const N = this.game.net;
    this.take(i);
    if (N.joined) { N.event('hunt', { i }); N.addShared('huntFound', i); }
  }

  // ------------------------------------------------------------------ the song
  beginSong(quiet) {
    const G = this.game, W = this.wreck;
    this.state = 'song';
    this.songAt = 0;
    this.songT = 0;
    // the choir waits where the ship broke, level with the bridge, in sight of the captain's door
    const door = W.doorPos || this.wreck.treasure.find((t) => t.id === 'chart_table').pos;
    const base = W.choirPos ? W.choirPos.clone() : door.clone();
    this.choirBase = base;
    this.choir = [0, 1, 2, 3, 4].map((n) => {
      const a = (n / 5) * TAU;
      const home = base.clone().add(new THREE.Vector3(Math.cos(a) * 2.8, Math.sin(a * 2) * 0.6, Math.sin(a) * 2.8));
      // (pulled in toward the middle wherever the ring would touch a plate)
      if (W.clearCamera) W.clearCamera(base, home, home, 0.9);
      return { note: n, home, pos: home.clone(), flash: 0, cool: 0, sw: null };
    });
    this.makeChoir();
    if (!quiet) {
      G.ui.banner('Five Notes', 'The jellyfish by the captain\'s door know the tune');
      // play it once so it is heard before it is asked for
      this.playSong(1.2);
    }
    this.refreshHUD();
  }

  playSong(delay = 0) {
    const A = this.game.audio;
    this.song.forEach((n, k) => this.game.later(delay + k * 0.55, () => { A.note && A.note(n, 0.16); const c = this.choir[n]; if (c) { c.flash = 1; this.touchChoir(c); } }));
  }

  // five jellies, one per note, each a still swarm of one from the jellyfish module (the biggest sings lowest),
  // wreathed in motes of her note's color. Without that module the motes alone stand in.
  makeChoir() {
    const J = this.game.jellies;
    for (const c of this.choir) {
      c.sw = null;
      if (!J || !J.addSwarm) continue;
      try {
        const sc = 2.5 - 0.3 * c.note;
        c.sw = J.addSwarm({ kind: 'moon', count: 1, center: [c.home.x, c.home.z], radius: 0.01, depth: [c.home.y, c.home.y], scale: [sc, sc], glow: 1, seed: 4242 + c.note, speed: 1, still: true });
      } catch (e) { c.sw = null; }
    }
  }

  // where each singer is this frame
  placeChoir(t) {
    for (const c of this.choir) {
      const p = c.sw && c.sw.pos;
      if (p && p.length >= 3 && isFinite(p[0] + p[1] + p[2]) && (p[0] !== 0 || p[2] !== 0)) c.pos.set(p[0], p[1], p[2]);
      else { c.pos.copy(c.home); c.pos.y += Math.sin(t * 0.7 + c.note * 1.3) * 0.35; }
    }
  }
  touchChoir(c) { const J = this.game.jellies; if (c && c.sw && J && J.touch) J.touch(c.sw.index * 1024); }

  sing(n, fromNet = false) {
    const G = this.game, c = this.choir[n];
    if (!c || this.state !== 'song') return;
    c.flash = 1; c.cool = 0.9;
    G.audio.note && G.audio.note(n, 0.22);
    this.touchChoir(c);
    G.particles.glow.burst(c.pos, 10, 1.2, 1.2, 0.1, new THREE.Color(NOTE_COLORS[n]));
    if (!fromNet && G.net.active) G.net.event('note', { n });
    if (n === this.song[this.songAt]) {
      this.songAt++;
      if (this.songAt >= this.song.length) this.openDoor();
    } else this.songAt = n === this.song[0] ? 1 : 0;
    this.refreshHUD();
  }

  openDoor(quiet) {
    const G = this.game;
    if (this.state === 'open' || this.state === 'done') return;
    this.state = 'open';
    if (!quiet) {
      G.audio.chime();
      G.ui.banner('The Captain\'s Cabin', 'The door swings open for the first time in a hundred years');
      if (G.net.joined) G.net.setShared({ huntDoor: 1 });
    }
    // the last thing: on the captain's desk
    const desk = this.wreck.treasure.find((t) => t.id === 'captains_desk');
    if (desk && !this.prize) {
      this.prize = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.07, 0.26), this.logMat);
      this.prize.scale.setScalar(1.6);
      this.prize.position.copy(desk.pos); this.prize.position.y += 0.35;
      this.group.add(this.prize);
    }
    this.refreshHUD();
  }

  finish(quiet) {
    const G = this.game;
    if (this.state === 'done') return;
    this.state = 'done';
    if (this.prize) this.prize.visible = false;
    if (!quiet) {
      if (G.garden) G.garden.onHunt(this.seed()); // [today] a finished hunt: two cuttings and a relic for the reef garden
      [0, 2, 4, 2, 4].forEach((n, k) => G.later(k * 0.22, () => G.audio.note && G.audio.note(n, 0.2)));
      G.ui.banner('The Ship\'s Log', 'Her last page: bound for Tampa with lumber and coal. All hands made the boats');
      G.player.growth = Math.min(1, G.player.growth + 0.04);
      G.stats.hunts = (G.stats.hunts || 0) + 1;
      try { localStorage.setItem('hatchling.hunts', String((parseInt(localStorage.getItem('hatchling.hunts') || '0', 10) || 0) + 1)); } catch (e) { /* storage unavailable */ }
      if (G.net.joined) G.net.setShared({ huntDone: 1, huntN: (G.net.shared.huntN || 0) });
    }
    this.refreshHUD();
  }

  // ------------------------------------------------------------------ co-op
  onEvent(kind, data) {
    if (kind === 'hunt' && data) { if (this.state === 'idle' && this.wreck && this.wreck.ready) this.begin(); this.take(data.i); }
    else if (kind === 'note' && data) this.sing(data.n, true);
    else if (kind === 'jnote' && data) {
      // her partner brushed a jellyfish in the trench: it flashes here too, and rings if she is near enough to hear
      const J = this.game.jellies, r = J && J.touch ? J.touch(data.id) : null;
      if (r && r.pos && r.pos.distanceTo(this.game.player.pos) < 45) this.game.audio.note && this.game.audio.note(data.n, 0.07);
    }
  }
  onShared(patch) {
    // (a new life in the same room: a new hunt)
    if (patch.huntN !== undefined && patch.huntN !== this.huntN && this.state !== 'idle' && Array.isArray(patch.huntFound) && !patch.huntFound.length) { this.reset(); return; }
    if (patch.huntFound && this.state !== 'idle') for (const k of patch.huntFound) this.take(k, true);
    if (patch.huntDoor && this.state === 'song') this.openDoor(true);
    if (patch.huntDone && this.state === 'open') this.finish(true);
  }

  // ------------------------------------------------------------------ every frame
  // The river of jellyfish in the trench is an instrument: brush past one and it rings its note and flashes.
  // All of them sit on the one five-note scale (the biggest sing lowest), so any path through them is a tune.
  updateMusic(dt) {
    const G = this.game, P = G.player, J = G.jellies;
    if (!J || !J.nearest || P.mode !== 'swim') return;
    this.musT = (this.musT || 0) - dt;
    if (this.musT > 0) return;
    const n = J.nearest(P.pos, P.size * 0.5 + 0.9);
    if (!n) { this.lastJ = -1; return; }
    if (n.note < 0 || n.id === this.lastJ) return;
    this.lastJ = n.id; this.musT = 0.16;
    J.touch(n.id);
    G.audio.note && G.audio.note(n.note, 0.13);
    G.stats.notes = (G.stats.notes || 0) + 1;
    if (G.today) G.today.onNote(n.note, n.id); // [today] the tune of the day is rung on these
    if (G.net.active) G.net.event('jnote', { id: n.id, n: n.note });
  }

  update(dt) {
    const G = this.game, P = G.player, W = this.wreck;
    if (G.state === 'play') this.updateMusic(dt);
    if (!W || !W.ready || G.state !== 'play') { this.hud.classList.add('hidden'); return; }
    const dSite = Math.hypot(P.pos.x - WRECK_SITE.x, P.pos.z - WRECK_SITE.z); this.pairUp();
    const near = dSite < 110 && P.mode === 'swim' && [3, TODAY /* [today] */].includes(G.chapterIndex);
    this.group.visible = near;
    // (the list is on screen at the ship and nowhere else)
    this.hud.classList.toggle('hidden', dSite > (this.hudOn ? 62 : 48) || !near || this.state === 'idle');
    this.hudOn = !this.hud.classList.contains('hidden');
    if (!near) { if (this.mapOpen) this.toggleMap(false); return; }
    if (this.state === 'idle') { if (dSite < 52 && P.pos.y < -8) this.begin(); return; }
    const t = G.time, I = G.input;
    if (I.tap('KeyM') && this.hasChart) this.toggleMap(!this.mapOpen);

    // the things: turning slowly, a glint now and then so they can be found by eye
    for (const it of this.items) {
      if (it.found) continue;
      it.mesh.rotation.y = t * 0.8 + it.bob;
      it.mesh.position.y = it.spot.pos.y + 0.45 + Math.sin(t * 1.3 + it.bob) * 0.06;
      if (Math.random() < dt * 1.6 && it.mesh.position.distanceToSquared(G.camera.position) < 55 * 55) {
        G.particles.glow.spawn(it.mesh.position.x + (Math.random() - 0.5) * 0.4, it.mesh.position.y + Math.random() * 0.4, it.mesh.position.z + (Math.random() - 0.5) * 0.4, 0, 0.25, 0, 1.3, 0.09, _c.set(NOTE_COLORS[it.note]));
      }
      if (it.mesh.position.distanceTo(P.pos) < P.size * 0.6 + 1.1) this.found1(it.i);
    }

    // the choir
    if (this.state === 'song') {
      this.songT += dt;
      const hint = this.songT > 75; // after a while the next singer shows herself
      this.placeChoir(t);
      for (const c of this.choir) {
        c.flash = Math.max(0, c.flash - dt * 1.4); c.cool = Math.max(0, c.cool - dt);
        const next = hint && c.note === this.song[this.songAt];
        _v.copy(c.pos);
        // motes of her note's color: a few always, a burst when she sings, a pulse when she is the next one
        if (Math.random() < dt * (4 + c.flash * 30 + (next ? 14 * (0.5 + 0.5 * Math.sin(t * 5)) : 0))) G.particles.glow.spawn(_v.x + (Math.random() - 0.5) * 0.9, _v.y + (Math.random() - 0.5) * 0.7, _v.z + (Math.random() - 0.5) * 0.9, 0, 0.15, 0, 1.1, 0.14 + c.flash * 0.2, _c.set(NOTE_COLORS[c.note]));
        if (c.cool <= 0 && _v.distanceTo(P.pos) < P.size * 0.5 + 1.1) this.sing(c.note);
      }
      if (hint && !this.songHinted) { this.songHinted = true; G.ui.toast('Listen. The brightest one sings next', 'meh'); }
      if (this.songT > 30 && this.songAt === 0 && Math.floor(this.songT / 30) !== this.replayN) { this.replayN = Math.floor(this.songT / 30); if (this.choirBase.distanceTo(P.pos) < 40) this.playSong(); }
    }

    // the door, and the log on the desk behind it
    if (this.state === 'open' || this.state === 'done') {
      if (this.doorK < 1) { this.doorK = Math.min(1, this.doorK + dt / 3.5); W.setDoor && W.setDoor(this.doorK * this.doorK * (3 - 2 * this.doorK)); }
      if (this.prize && this.prize.visible && this.state === 'open') {
        this.prize.rotation.y = t * 0.5;
        if (Math.random() < dt * 2) G.particles.glow.spawn(this.prize.position.x, this.prize.position.y + 0.2, this.prize.position.z, 0, 0.3, 0, 1.4, 0.12, _c.set('#ffe59a'));
        if (this.prize.position.distanceTo(P.pos) < P.size * 0.6 + 1.2) this.finish();
      }
    }
    // (the door is open and she does not find it: golden lights lead to the captain's cabin)
    if (this.state === 'open' && this.prize && this.prize.visible) {
      this.openT = (this.openT || 0) + dt;
      if (this.openT > 25 && (this.hintT -= dt) <= 0) { this.hintT = 0.5; const p = W.pathTo ? W.pathTo(P.pos, this.prize.position) : null; this.trail(p && p.path ? p.path : [P.pos.clone(), this.prize.position.clone()], '#ffe59a'); if (!this.openSaid) { this.openSaid = true; G.ui.toast("The golden lights lead to the captain's cabin", 'meh'); } }
    }
    this.updateAir(dt);
    if (this.mapOpen) this.drawMap();
  }

  // ------------------------------------------------------------------ air and never being lost
  updateAir(dt) {
    const G = this.game, P = G.player, W = this.wreck;
    const inside = W.inside(P.pos);
    this.inside = inside;
    const pocket = W.airAt(P.pos);
    if (!inside) { this.insideT = 0; this.lowT = 0; return; }
    this.insideT += dt;
    // a breath is shorter in here (she is working, turning, squeezing through): pockets matter
    if (!P.atSurface) P.breath = Math.max(0.04, P.breath - dt / BREATH_INSIDE);
    // low on air: lights lead to the nearest pocket or the nearest way out, whichever is closer
    if (P.breath < 0.38 && !pocket) {
      this.trailT -= dt;
      if (this.trailT <= 0) {
        this.trailT = 0.35;
        const a = W.nearestAir(P.pos), e = W.nearestExit(P.pos);
        const go = a && (!e || a.dist <= e.dist * 1.4) ? a : e;
        if (go) this.trail(go.path, '#bff3ff');
      }
      if (this.lowT <= 0) { this.lowT = 8; G.ui.toast('Air is close. Follow the lights', 'meh'); }
      this.lowT -= dt;
    }
    // out of breath in here is not the end: she comes to in the nearest pocket
    if (P.breath <= 0.05 && !this.rescuing) {
      const a = W.nearestAir(P.pos);
      if (a) {
        this.rescuing = true;
        (async () => {
          await G.ui.fade(1, 500);
          P.placeAt(a.target.clone().add(new THREE.Vector3(0, -0.4, 0)), P.yaw, 'swim');
          P.vel.set(0, 0, 0); P.breath = 1;
          G.rig.snap(P);
          await G.ui.fade(0, 900);
          G.ui.toast('A pocket of old air. Breathe', 'good');
          this.rescuing = false;
        })();
      } else P.breath = 0.3;
    }
    // a gentle hint when she has wandered a while with nothing found: lights toward the nearest thing
    if (this.insideT > 100 && this.state === 'hunt') {
      this.hintT -= dt;
      if (this.hintT <= 0) {
        this.hintT = 0.5;
        let best = null, bd = 1e9;
        for (const it of this.items) if (!it.found) { const d = it.spot.pos.distanceTo(P.pos); if (d < bd) { bd = d; best = it; } }
        if (best) {
          const path = W.pathTo ? W.pathTo(P.pos, best.spot.pos) : null;
          this.trail(path && path.path ? path.path : [P.pos.clone(), best.spot.pos.clone()], '#ffe59a');
        }
      }
      if (!this.hinted) { this.hinted = true; G.ui.toast('The golden lights know where something lies', 'meh'); }
      if (this.insideT > 125) { this.insideT = 60; this.hinted = false; }
    }
  }

  // a few motes strung along the first stretch of a path
  trail(path, color) {
    if (!path || path.length < 2) return;
    const G = this.game;
    let left = 9, k = 0;
    for (let i = 0; i < path.length - 1 && left > 0; i++) {
      const a = path[i], b = path[i + 1], L = a.distanceTo(b);
      for (let s = 0.6; s < L && left > 0; s += 1.1, left--, k++) {
        _a.copy(a).lerp(b, s / L);
        G.particles.glow.spawn(_a.x, _a.y, _a.z, 0, 0.08, 0, 1.0 + k * 0.05, 0.11, _c.set(color));
      }
    }
  }

  // ------------------------------------------------------------------ the list, the chart
  buildHUD() {
    const d = (this.hud = document.createElement('div'));
    d.className = 'hunt hidden';
    d.innerHTML = '<div class="hunt-head"><span class="hunt-title">The freighter</span><span class="hunt-pips" id="huntPips"></span></div><div class="hunt-body" id="huntBody"></div>';
    document.body.appendChild(d);
    const m = (this.mapEl = document.createElement('div'));
    m.className = 'hunt-map hidden';
    m.innerHTML = '<div class="hunt-map-head">The freighter, cut down her middle · bow to the left</div><canvas width="1120" height="420"></canvas><div class="hunt-map-foot">Every cross is a place something could lie · M closes the chart</div>';
    document.body.appendChild(m);
    this.canvas = m.querySelector('canvas');
  }

  refreshHUD() {
    const pips = this.hud.querySelector('#huntPips'), body = this.hud.querySelector('#huntBody');
    if (this.state === 'idle') return;
    pips.innerHTML = this.items.map((it) => `<i class="${it.found ? 'on' : ''}" style="--c:${NOTE_COLORS[it.note]}"></i>`).join('');
    let html = '';
    if (this.state === 'hunt') {
      if (this.hasList) html += this.items.filter((it) => !it.found).map((it) => `<p>${CLUES[it.spot.id]}</p>`).join('');
      else html += '<p class="dim">Your partner holds the list. Tell her where the crosses are</p>';
      if (this.hasChart) html += '<p class="key"><b>M</b> the chart</p>';
    } else if (this.state === 'song') {
      html += `<p>Touch the jellyfish in the order of the tune</p><div class="hunt-song">${this.song.map((n, k) => `<i class="${k < this.songAt ? 'on' : ''}" style="--c:${NOTE_COLORS[n]}; --h:${n}"></i>`).join('')}</div>`;
    } else if (this.state === 'open') html += '<p>The captain\'s door is open</p>';
    else html += '<p>The ship\'s log is found. She keeps no more secrets, this time</p>';
    body.innerHTML = html;
  }

  toggleMap(on) {
    this.mapOpen = on;
    this.mapEl.classList.toggle('hidden', !on); this.hud.style.opacity = on ? '0' : ''; // (the chart lay over the list, both half to be read)
    if (on) this.drawMap();
  }

  // a side view of the ship cut down the middle: rooms by name, a cross at every hiding place
  drawMap() {
    const W = this.wreck, c = this.canvas, g = c.getContext('2d');
    if (!W.rooms) return;
    const z0 = -36, z1 = 41, y0 = -2.5, y1 = 21;
    const X = (z) => ((z1 - z) / (z1 - z0)) * c.width, Y = (y) => c.height - ((y - y0) / (y1 - y0)) * c.height; // bow to the left, like a chart
    g.clearRect(0, 0, c.width, c.height);
    g.fillStyle = 'rgba(244,230,189,0.06)'; g.fillRect(0, Y(0), c.width, c.height - Y(0));
    g.lineWidth = 2; g.font = '500 15px Supreme, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const r of W.rooms) {
      const lo = r.localMin || r.min, hi = r.localMax || r.max;
      if (!lo || !hi) continue;
      const x = X(hi[2] ?? hi.z), w = X(lo[2] ?? lo.z) - x, y = Y(hi[1] ?? hi.y), h = Y(lo[1] ?? lo.y) - y;
      g.fillStyle = `rgba(20,40,52,${0.35 + 0.4 * (r.dark || 0)})`; g.strokeStyle = 'rgba(244,230,189,0.55)';
      g.beginPath(); g.roundRect(x + 1, y + 1, w - 2, h - 2, 6); g.fill(); g.stroke();
      if (w > 74 && h > 22) { g.fillStyle = 'rgba(244,230,189,0.8)'; g.fillText((ROOM_NAMES[r.name] || r.name).replace(/^the /, ''), x + w / 2, y + h / 2, w - 10); }
    }
    const lz = (p) => (W.toLocal ? W.toLocal(_v.copy(p)) : p);
    // crosses: every place something could lie (the list says which five are real)
    for (const s of this.spots || []) {
      const p = lz(s.pos), x = X(p.z), y = Y(p.y), it = this.items.find((q) => q.spot === s);
      const done = it && it.found;
      g.strokeStyle = done ? 'rgba(157,255,200,0.9)' : '#ffcf7a'; g.lineWidth = 3;
      g.beginPath();
      if (done) { g.moveTo(x - 7, y); g.lineTo(x - 2, y + 6); g.lineTo(x + 8, y - 7); } else { g.moveTo(x - 6, y - 6); g.lineTo(x + 6, y + 6); g.moveTo(x + 6, y - 6); g.lineTo(x - 6, y + 6); }
      g.stroke();
    }
    // where the turtles are
    const dot = (pos, col) => { const p = lz(pos); g.fillStyle = col; g.beginPath(); g.arc(X(p.z), Y(p.y), 7, 0, TAU); g.fill(); g.strokeStyle = '#06202a'; g.lineWidth = 2; g.stroke(); };
    const who = this.coop.partner;
    if (who && who.visible) dot(who.pos, '#ffb07a');
    dot(this.game.player.pos, '#8fe3cf');
  }

  reset() {
    for (const it of this.items) if (it.mesh) this.group.remove(it.mesh);
    if (this.prize) { this.group.remove(this.prize); this.prize = null; }
    this.items = []; this.choir = []; this.found.clear(); this.state = 'idle'; this.doorK = 0;
    if (this.wreck && this.wreck.setDoor) this.wreck.setDoor(0);
    this.toggleMap(false);
  }
}
const _c = new THREE.Color();
