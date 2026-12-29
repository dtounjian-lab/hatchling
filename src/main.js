// Hatchling: game bootstrap, main loop and shared systems.
import * as THREE from 'three';
import { U, causticNet } from './core/shared.js';
import { Input } from './core/input.js';
import { createPost } from './core/post.js';
import { Quality, SCALES } from './core/quality.js';
import { Pacer } from './core/pacer.js';
import { prewarm, warmNew, sendTextures, build, buildNew, firstLook } from './core/prewarm.js';
import { classifyLayers } from './core/scenepass.js';
import { clamp, lerp, smoothstep, rand, mulberry32 } from './core/util.js';
const _flick = new THREE.Vector3();
import { UI, wait } from './ui/ui.js';
import { AudioEngine } from './audio/audio.js';
import { SPECIES, speciesById, FOODS, dietGuide } from './species.js';
import { createTerrain, groundHeight, beachY, setPitSource, WORLD, ZONES, zoneIndexAt, gloomAt } from './world/terrain.js';
import { loadSand, setSandScale, TrackMap } from './world/sand.js';
import { Assets } from './core/assets.js';
import { Debris, Landmarks } from './world/debris.js';
import { NestInterior } from './world/nestInterior.js';
import { SkyClock, MOMENT, LIGHT } from './world/ephemeris.js';
import { SkyFX, skylineLit } from './world/skyfx.js';
import { Net } from './net/net.js';
import { Coop } from './net/coop.js';
import { PhotoMode } from './ui/photo.js';
import { Seashells } from './world/shells.js'; // [shells] ten kinds of whole shells along the tide line
import { Album } from './album/book.js'; // [album] the field guide, the scrapbook and her hitchhikers
// [today] ten minute missions for two, the reef garden, the hatchlings that tag along (src/today/)
import { Today } from './today/today.js';
import { Outing } from './today/outing.js';
import { TODAY } from './today/day.js';
// [/today]
import { addCollider } from './world/colliders.js';
import { WreckHunt } from './chapters/wreckHunt.js';
import { TUNE } from './tuning.js';
import { edgePlace } from './ui/edge.js';
import { ShellDesigner } from './ui/shelldesign.js';
import { SixPack } from './play/sixpack.js';
import { inherit, saveDesign, code as shellCode } from './paint/shellArt.js';
import { loadLineage, saveLineage, clearLineage, clutchOf, plasticCost, describe, bear, SITES, SIRES } from './lineage.js';
import { hatchOf } from './play/clutch.js'; // [life2]
import { RemotePlayer } from './net/remotePlayer.js';
import { createWater, surfaceHeight, drawnSurface } from './world/water.js';
import { createSky } from './world/sky.js';
import { SkyCube } from './world/skycube.js';
import { Ocean } from './world/ocean.js';
import { Caustics } from './world/caustics.js';
import { SunShadow } from './world/sunshadow.js';
import { Atmosphere } from './world/atmosphere.js';
import { createMarineSnow, ParticlePool } from './world/particles.js';
import { createGodRays } from './world/godrays.js';
import { createReef } from './world/reef.js';
import { Wreck } from './world/wreck.js'; // [wreck]
import { createKelp } from './world/kelp.js';
import { createBeach } from './world/beach.js';
import { Eggs } from './world/eggs.js';
import { Shells } from './world/beachfinds.js';
import { Currents } from './world/currents.js';
import { Parts } from './core/parts.js';
import { Deep } from './creatures/deep.js'; // [deep]
import { BlobShadows } from './world/shadows.js';
import { Tracks } from './world/tracks.js';
import { FishSchools } from './creatures/fish.js';
import { Food } from './creatures/food.js'; // [drift]
import { Jellies } from './creatures/jellies.js'; // [drift]
import { Shark, Anglers, hiding } from './creatures/predators.js';
import { Whale } from './creatures/whale.js';
import { Dolphins } from './creatures/dolphins.js';
import { BeachLife } from './creatures/beachLife.js';
import { Boats, Nets } from './creatures/hazards.js';
import { TurtleCrowd } from './creatures/turtleCrowd.js';
import { Player } from './player/player.js';
import { TURTLE_WET, loadTurtle, loadTurtleSpecies } from './player/turtleModel.js';
import { simplifierReady } from './core/simplify.js';
import { CameraRig } from './player/cameraRig.js';
import { Hatching } from './chapters/hatching.js';
import { Run } from './chapters/run.js';
import { Nesting } from './chapters/nesting.js';
import { Beginning } from './chapters/beginning.js';
import { Guide } from './chapters/guide.js';
import { Passage } from './flow/passage.js';
import { Cast } from './flow/cast.js';
import { Caught } from './flow/caught.js';
import { ACTS, actOf, opens, label, card } from './chapters/acts.js';
import { Surf } from './chapters/surf.js';
import { Growing, stageName } from './chapters/growing.js';
import { Gathering } from './chapters/gathering.js';
import { Mate } from './chapters/mate.js';
import { Journey, LANES, NETS } from './chapters/journey.js';

const _rayTint = new THREE.Color(); // (light that has come down through meters of water has no red left in it)
const lum3 = (c) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
const _near = new THREE.Vector3();
const CAP = [0.3, 0.3, 0.55, 1.0, 1.0]; // how large she can grow on what lives in each of the waters
const CHAPTERS = [Hatching, Run, Surf, Growing, Gathering, Mate, Journey, Nesting];
CHAPTERS[TODAY] = Outing; // [today] a day at sea: after the eight chapters of a life, and not one of them
const nextFrame = () => new Promise((r) => { let done = false; const f = () => { if (!done) { done = true; r(); } }; requestAnimationFrame(f); setTimeout(f, 60); });
const params = new URLSearchParams(location.search);
const AT = 'hatchling.at';
if (params.has('nolock')) {
  // debug runs: collect errors and warnings so automated checks can read them back
  window.__errs = [];
  for (const k of ['error', 'warn']) {
    const orig = console[k].bind(console);
    console[k] = (...a) => { window.__errs.push(k + ': ' + a.map(String).join(' ').slice(0, 300)); orig(...a); };
  }
  window.addEventListener('error', (e) => window.__errs.push('uncaught: ' + e.message));
  window.addEventListener('unhandledrejection', (e) => window.__errs.push('rejection: ' + (e.reason && e.reason.message)));
}

const _lit = new THREE.Color();
class Game {
  constructor() {
    this.ui = new UI();
    this.audio = new AudioEngine();
    // test runs (?nolock or ?mute) never start audio
    this.audio.muted = params.has('nolock') || params.has('mute');
    this.time = 0;
    this.day = 0;
    this.state = 'loading';
    this.paused = false;
    this.timers = [];
    this.sys = { food: false, shells: false, sharks: false, currents: false };
    this.hudFlags = { meters: false, growth: false, diet: false };
    this.stats = { eaten: 0, plastic: 0, shells: 0, deaths: 0, caught: 0, eggs: 0, finaleSaved: 0, siblingsLost: 0, siblingsSaved: 0, boatHits: 0, nets: 0, breaches: 0, playTime: 0 };
    this.engineLevel = 0; this.enginePitch = 0;
    this.godrayBoost = 0;
    this.speciesIdx = 0;
    this.hudTimer = 0;
    this.fps = 60;
    this.pacer = new Pacer();
    this.travelTo = null; // the chapter being gone to, while the screen is dark
    this.idle = 0; // seconds of play without a key (chapters/base.js, stays)
    this.frozen = false; // dark, between chapters: the world settles and nothing in it moves
    this.calm = 0; // even frames in a row
    this.usual = 1 / 60; // what a frame usually takes here, in seconds
    this.pixelRatio = Math.min(window.devicePixelRatio || 1, 1.5);
    this.whaleT = 10;
    this.breathBubbleT = 2;
    this.skyClock = new SkyClock(); // the world's real date and time (shared state in co-op)
    this.net = new Net(this); // co-op: inactive unless the link carries a room
    this.worldSeed = 20260828; // shared by both players in co-op: dressing, clutch, sky type
    // what her mother left her (see lineage.js). The nest site has to be known before the beach is built.
    this.lineage = params.has('fresh') ? null : loadLineage();
    const site = params.get('site') || (this.lineage && this.lineage.site);
    if (SITES[site]) WORLD.nest.z = SITES[site].z;
  }

  // Can this browser run the game at all? Returns a plain reason if not.
  static unsupported() {
    try {
      const c = document.createElement('canvas');
      const gl = c.getContext('webgl2', { powerPreference: 'high-performance' });
      if (!gl) return 'This browser does not have WebGL 2, which Hatchling needs to draw the ocean.';
      if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) return 'This device cannot render to floating point textures, which the ocean and sky need.';
      if (gl.getParameter(gl.MAX_TEXTURE_SIZE) < 4096 || gl.getParameter(gl.MAX_ARRAY_TEXTURE_LAYERS) < 8) return 'This device\'s graphics are too limited for Hatchling.';
      const lose = gl.getExtension('WEBGL_lose_context');
      if (lose) lose.loseContext();
    } catch (e) { return 'This browser could not start 3D graphics.'; }
    return null;
  }

  async init() {
    const why = Game.unsupported();
    if (why) { this.ui.fatal(why); return; }
    const canvas = document.getElementById('gl');
    const R = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, stencil: false, depth: true, powerPreference: 'high-performance' }));
    // (three.js asks the driver for the error log of every shader and waits for it: 300 answers, more than a second of the dark before the egg
    // on a weak laptop. That is for whoever works on the game: `?check` asks for it in a finished build)
    R.debug.checkShaderErrors = import.meta.env.DEV || /[?&]check\b/.test(location.search);
    R.setPixelRatio(this.pixelRatio);
    R.setSize(window.innerWidth, window.innerHeight);
    R.outputColorSpace = THREE.SRGBColorSpace;
    this.quality = new Quality(R);
    this.pixelRatio = Math.min(window.devicePixelRatio || 1, this.quality.tier.maxPR) * this.quality.scale;
    R.setPixelRatio(this.pixelRatio);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 0.05, 1800);
    this.input = new Input(canvas);
    const S = this.scene;
    // scanned assets first: the world is built from them
    Assets.onProgress((p) => this.ui.setLoading(p * 0.5));
    this.skyfx = new SkyFX(R, S, this.camera);
    await this.skyfx.init(this.quality.tier);
    this.sandSet = await loadSand(this.quality.tier);
    await simplifierReady; // [life] (the far shape of the school is cut from the turtle's own parts)
    await loadTurtle(speciesById(params.get('sp') || (this.lineage && this.lineage.species) || 'loggerhead'));
    this.trackMap = new TrackMap(R, this.quality.tier.trackRes || 4096);
    setSandScale(1);
    const steps = [
      () => { this.atmos = new Atmosphere(S, R); this.sky = createSky(S); this.water = createWater(S); },
      () => { this.terrain = createTerrain(S); },
      () => { this.reef = createReef(S); },
      () => { this.kelp = createKelp(S); this.beach = createBeach(S); this.obstacles = this.beach.obstacles; this.debris = new Debris(S, this.worldSeed); this.nestInterior = new NestInterior(S, this.worldSeed); },
      () => {
        this.snow = createMarineSnow(S);
        this.godrays = createGodRays(S);
        this.particles = {
          bubbles: new ParticlePool(S, 900, 'bubble', { color: 0xdff6ff, size: 1 }),
          splash: new ParticlePool(S, 700, 'splash', { color: 0xeaf8ff, size: 1 }),
          sand: new ParticlePool(S, 500, 'sand', { color: 0xcdbb95, size: 1 }),
          glow: new ParticlePool(S, 1400, 'glow', { color: 0x66e0ff, additive: true, size: 1 }),
        };
      },
      () => { this.fish = new FishSchools(S); this.jellies = new Jellies(S); /* [drift] */ this.whale = new Whale(S); this.dolphins = new Dolphins(S); },
      () => { this.food = new Food(S); this.shells = new Shells(S); this.currents = new Currents(S); this.deep = new Deep(this); /* [deep] */ },
      () => {
        this.sharks = [
          new Shark(S, 'reef', new THREE.Vector3(-60, -8, -200), 60),
          new Shark(S, 'reef', new THREE.Vector3(70, -9, -320), 60),
          new Shark(S, 'reef', new THREE.Vector3(0, -10, -390), 50),
          new Shark(S, 'reef', new THREE.Vector3(-50, -14, -520), 70),
          new Shark(S, 'reef', new THREE.Vector3(60, -15, -640), 70),
          new Shark(S, 'tiger', new THREE.Vector3(0, -30, -850), 90),
          new Shark(S, 'tiger', new THREE.Vector3(-80, -35, -980), 90),
          new Shark(S, 'sixgill', new THREE.Vector3(0, -125, -1200), 100),
        ];
        this.anglers = new Anglers(S, 7);
      },
      () => {
        this.tracks = new Tracks(this.trackMap);
        setPitSource((x, z) => this.trackMap.heightAt(x, z));
        this.tracks.layStatics(this.worldSeed);
        this.cover = []; // {x, z, r}: places a hatchling is sheltered from the air (filled by the landmarks)
        this.beachLife = new BeachLife(S, { seed: this.worldSeed, burrows: this.tracks.burrows, cover: this.cover });
        this.boats = new Boats(S, LANES);
        this.nets = new Nets(S, NETS);
        this.eggs = new Eggs(S);
        this.crowd = new TurtleCrowd(S, 100);
        this.blobs = new BlobShadows(S, 200);
      },
      () => {
        this.species = speciesById(params.get('sp') || (this.lineage && this.lineage.species) || 'loggerhead');
        this.speciesIdx = SPECIES.indexOf(this.species);
        this.player = new Player(this, this.species);
        this.player.setSpecies(this.species);
        this.players = [this.player]; // co-op: the local turtle first, remote turtles after
        this.bindNet();
        this.coop = new Coop(this);
        this.photo = new PhotoMode(this);
        // [album] the book she fills by meeting the world (G, and "Field guide" on the title)
        try { this.album = new Album(this); } catch (e) { console.warn('the field guide could not be made', e); }
        // [/album]
        // [today] the day's missions, the reef garden (game.garden) and the followers (game.followers)
        try { this.today = new Today(this); } catch (e) { console.warn('today could not be made', e); }
        // [/today]
        // two small lamps that ride on the nearest glowing jellyfish in the trench, so the rock around them is lit by them
        this.jellyLamps = [0, 1].map(() => { const l = new THREE.PointLight(0x9fe8ff, 0, 16, 1.5); S.add(l); return l; });
        this.rig = new CameraRig(this.camera);
        this.post = createPost(R, S, this.camera, this.skyfx);
        this.ocean = new Ocean();
        this.caustics = new Caustics();
        this.skyCube = new SkyCube(R, S, this.sky, this.skyfx);
        this.post.scenePass.prepare = (r, dt) => this.renderPrepare(r, dt);
        this.sunShadow = new SunShadow(R, this.atmos.sun);
        this.post.scenePass.beforeWorld = (r) => { r.shadowMap.needsUpdate = !!this.sunShadow.wanted; };
        this.applyTier(this.quality.tier);
        this.quality.onChange((t) => this.applyTier(t));
        this.onResize();
      },
    ];
    for (let i = 0; i < steps.length; i++) {
      steps[i]();
      this.ui.setLoading(0.5 + 0.5 * (i + 1) / (steps.length + 1));
      await nextFrame();
    }
    const shore = new Seashells(this).load().catch((e) => console.warn('no seashells', e)); // [shells]
    await this.debris.loadKit();
    this.landmarks = new Landmarks(S, this.worldSeed);
    await this.landmarks.build(this.obstacles, this.cover);
    this.landmarks.buildKit(this.debris.kit, this.obstacles, this.cover, WORLD.nest);
    if (this.rig) this.rig.props = this.obstacles;
    if (this.debris.kit && this.debris.kit.sea_oats_a) this.beach.hideOldGrass();
    this.rig.obstacles = this.obstacles;
    this.rig.avoid = this.cover;
    await this.beachLife.loadModels();
    await shore; // [shells]
    await this.beach.loadBackdrop(this.quality.tier);
    // The sea (reef, weed, jellyfish, fish, the wreck, about 20 MB) is not needed on the beach. It loads behind the
    // title and the first two chapters; a visit that starts in the water waits for it here.
    this.wreck = new Wreck(S, { seed: this.worldSeed, sand: this.terrain.mat, depth: this.post.scenePass.opaque.depthTexture }); // [wreck]
    // what there is to do in the ship (treasure hunt, the song, air), and a lens that respects her plates
    this.hunt = new WreckHunt(this);
    this.sixpack = new SixPack(this); // the six pack ring, for two
    this.parts = new Parts(this);
    this.cast = new Cast(this); this.passage = new Passage(this); // from one part of her life to the next (flow/)
    this.caught = new Caught(this).call; // game.caught({ who, how, by, pos, carry }): she was caught (flow/caught.js)
    this.rig.solid = (a, b, out) => this.wreck.clearCamera(a, b, out, 0.2);
    this.rig.face = (x, y) => (this.deep.place.face ? this.deep.place.face(x, y) : 1e9); this.rig.top = (x, z) => (this.deep.place.top ? this.deep.place.top(x, z) : -1e9); // [deep]
    this.rig.ship = (p) => !!this.wreck.ready && this.wreck.inside(p); this.rig.whale = this.whale;
    // (it starts once the title is up, so the beach is on screen as early as it can be)
    const seaNow = parseInt(params.get('ch') || '0', 10) >= 2 || params.has('sea');
    this.seaReady = new Promise((done) => { this.startSea = () => { this.startSea = () => {}; this.loadSea().then(done); }; });
    if (seaNow) { this.startSea(); await this.seaReady; }
    this.debris.setTier(this.quality.tier);
    classifyLayers(S, this.water.mesh);
    this.sunShadow.classify(S);
    this.setTime(MOMENT.title);
    this.setupTitle();
    this.updateTitle(0.016);
    this.skyfx.update(0.016, this.skyClock.ms, false);
    this.atmos.update(0.016, this.camera, 0, this.day, 0.3, this.skyClock.now, this.skyfx);
    this.ui.setLoading(1);
    window.addEventListener('resize', () => this.onResize());
    window.addEventListener('pagehide', () => this.remember());
    this.renderer.domElement.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lostContext(); });
    this.shellshop = new ShellDesigner(this); // her shell: pattern, colors, finish
    this.guide = new Guide(this); // the next step, for whoever has lost the thread
    this.begins = new Beginning(this); // how her life begins: the hour and the weather
    this.bindUI();
    this.passage.covers.load('sand'); // (while the first shaders are built the page only waits: time to paint what hangs before the lens at Begin)
    try { await firstLook(this); } catch (e) { console.warn('the first picture is built as it is drawn', e); }
    requestAnimationFrame((t) => this.loop(t));
    await wait(200);
    await this.tryTitle();
    this.ui.hideLoading();
    this.passage.covers.load(); // (the others, a few lines at a time once the sea is there)
    this.startSea();
    const ch = params.get('ch');
    if (ch !== null) {
      const g = parseFloat(params.get('g') || '0');
      this.startGame(parseInt(ch, 10), g);
    } else {
      this.state = 'title';
      this.ui.showTitle(true);
      if (params.has('on')) { history.replaceState(null, '', location.pathname + location.search.replace(/([?&])on=1&?/, '$1').replace(/[?&]$/, '')); this.carryOn(); }
    }
  }

  // Where she is in her life, so that a reload, a crash or an evening off does not cost her all of it.
  remember() {
    const i = this.chapterIndex;
    if (this.state !== 'play' || i === undefined || i === TODAY || (params.has('nolock') && !params.has('carry'))) return;
    const P = this.player;
    try {
      if (i < 1) { localStorage.removeItem(AT); return; }
      localStorage.setItem(AT, JSON.stringify({ ch: i, g: +P.growth.toFixed(3), sp: this.species.id, name: this.turtleName, fam: this.family, when: Date.now(), stats: this.stats, eggs: P.eggs, room: this.net.joined ? this.net.code : null, ss: this.coop.ss, z: i === 3 ? [Math.round(P.pos.x), Math.round(P.pos.y), Math.round(P.pos.z)] : null }));
    } catch (e) { /* storage blocked */ }
  }
  static remembered() {
    try {
      const m = JSON.parse(localStorage.getItem(AT) || 'null');
      return m && Number.isInteger(m.ch) && m.ch >= 1 && m.ch < TODAY && m.g >= 0 && m.g <= 1 && SPECIES.some((s) => s.id === m.sp) && Date.now() - m.when < 14 * 86400e3 ? m : null;
    } catch (e) { return null; }
  }
  // the life she was in, in this very room: a reload in the middle of it must cost her nothing
  rememberedHere() {
    const m = Game.remembered(), room = (params.get('room') || '').toLowerCase();
    return m && room && m.room === room && (!params.has('nolock') || params.has('carry')) ? m : null;
  }
  carryOn(m = Game.remembered()) {
    if (!m || this.state === 'play') return;
    this.species = speciesById(m.sp); this.speciesIdx = SPECIES.indexOf(this.species);
    this.player.setSpecies(this.species); this.ui.setSpecies(this.species, this.speciesIdx, SPECIES.length);
    if (m.name) document.getElementById('turtleName').value = m.fam || m.name;
    this.carried = m;
    this.startGame(m.ch, m.g);
    Object.assign(this.stats, m.stats || {});
    this.player.eggs = !!m.eggs;
  }
  // The driver has thrown the picture away: it does so when a frame took it more than two seconds, and on a small laptop that happens.
  // Nothing drawn after that is ever seen (the sound plays on over a black screen), and building it all again is what a fresh page does
  // best. So: a word, one tier lighter, and straight back to where she was.
  lostContext() {
    if (this.lost) return;
    this.lost = true; this.trying = true;
    const Q = this.quality;
    if (this.state === 'play') this.remember();
    let again = 0;
    try { again = (parseInt(sessionStorage.getItem('hatchling.lost') || '0', 10) || 0) + 1; sessionStorage.setItem('hatchling.lost', String(again)); } catch (e) { /* storage blocked */ }
    if (Q.mode === 'auto' && !Q.lower()) Q.smaller(2);
    else if (Q.mode !== 'auto' && again > 1) Q.setModeOnly('auto');
    this.ui.cover(again > 3 ? 'The graphics keep stopping. Closing other tabs and windows helps' : 'The graphics stopped for a moment. Starting again, lighter');
    window.onbeforeunload = null;
    if (again > 3) return;
    setTimeout(() => { const u = new URL(location.href); if (this.state === 'play' && this.chapterIndex >= 1) u.searchParams.set(this.chapterIndex === TODAY ? 'sea' : 'on', '1'); location.replace(u.href); }, 1600);
  }

  // ------------------------------------------------------------------ co-op
  bindNet() {
    const N = this.net;
    N.on.join = (slot, info) => {
      const here = this.players.find((p) => p.remote && p.slot === slot);
      if (here) { here.away = 0; here.anew = true; return; } // (her line dropped and is back: she was kept where she was. Her page may be a fresh one, and counts from the beginning)
      for (const p of this.players.filter((q) => q.remote)) this.drop(p); // (another seat of the same evening: never two of her)
      const sp = SPECIES.find((x) => x.id === info.species) || this.species;
      const rp = new RemotePlayer(this, sp, slot);
      rp.setSpecies(sp);
      rp.name = info.name || 'Your partner';
      rp.visible = false; // until her first snapshot arrives
      this.players.push(rp);
      // (she was here a moment ago: her page was loaded anew, or she has gone from the end of her life to the title for the next one. "Swam off" and a second later "is here" was neither)
      const back = this.left && this.left.slot === slot; clearTimeout(this.left && this.left.t); this.left = null;
      if (back) setTimeout(() => { if (!this.players.includes(rp)) return; if (!rp.out && this.coop.partnerDone) this.coop.next = true; this.ui.toast(rp.out ? `${rp.name} is back` : this.coop.partnerDone ? `${rp.name} is getting ready for her next life` : `${rp.name} is at her title page`, 'good', true); }, 1500);
      else this.ui.toast(`${rp.name} is here`, 'good', true);
      this.audio.chirp();
    };
    // (lost: a line went down, hers or this one. She is kept in her place for a while: most drops last a few seconds. See coop.js)
    N.on.leave = (slot, lost) => {
      const rp = this.players.find((p) => p.remote && p.slot === slot);
      if (!rp) return;
      if (lost) { rp.away = rp.away || performance.now(); return; }
      this.drop(rp);
      clearTimeout(this.left && this.left.t); this.left = { slot, t: setTimeout(() => { this.left = null; this.ui.toast(`${rp.name} swam off. Her seat is kept`, 'meh', true); }, 9000) }; // (a page that is loaded anew takes a few seconds)
    };
    N.on.state = (slot, st) => { const p = this.players.find((q) => q.remote && q.slot === slot); if (p) p.push(st); };
    N.on.status = (st) => {
      if (st === 'open' && !N.back && !N.peers.size) this.ui.toast('Room open. Share the link to play together', 'good', true);
    };
  }
  drop(rp) { const i = this.players.indexOf(rp); if (i < 1) return; rp.dispose(); this.players.splice(i, 1); }

  // ------------------------------------------------------------------ title
  setupTitle() {
    const P = this.player;
    if (this.landmarks && this.landmarks.stakes) this.landmarks.stakes.visible = false; // (she stands on the nest itself: a stake of the fence round it ran up through the picture)
    const n = WORLD.nest;
    P.placeAt(new THREE.Vector3(n.x, groundHeight(n.x, n.z) + 0.02, n.z), 0.4, 'locked');
    P.growth = 0;
    this.titleT = 0;
    this.hop = 0;
    // (a thin moonlit veil behind the wordmark: heaped clouds read as noise in the blue hour)
    this.setSky('veil');
    this.rig.override = { pos: new THREE.Vector3(n.x - 0.15, groundHeight(n.x, n.z) + 0.5, n.z + 1.85), look: new THREE.Vector3(n.x + 0.2, groundHeight(n.x, n.z) + 0.36, n.z - 0.5), fov: 38, follow: 3, lambda: 60 };
    if (!this.keyLight) {
      this.keyLight = new THREE.PointLight(0xd6e4ff, 2.5, 6, 1.2);
      this.keyLight.layers.enableAll(); // (counted by every shader from the first frame on)
      this.scene.add(this.keyLight);
    }
    this.keyLight.position.set(n.x + 0.7, groundHeight(n.x, n.z) + 0.9, n.z + 0.6);
    // a few siblings' tracks already wander from the nest toward the surf
    this.tracks.clear();
    for (let k = 0; k < 4; k++) {
      let x = n.x + (k - 1.5) * 0.9, z = n.z - 1.2, yaw = Math.PI + (k - 1.5) * 0.15;
      for (let i = 0; i < 26; i++) {
        yaw += Math.sin(i * 0.7 + k * 2) * 0.08;
        x += Math.sin(yaw) * 0.22; z += Math.cos(yaw) * 0.22;
        this.tracks.step({ x, z }, yaw, 0.34, i % 2 ? 1 : -1);
      }
    }
    this.rig.blend = 1;
    this.rig.pos.copy(this.rig.override.pos);
    this.rig.look.copy(this.rig.override.look);
  }

  updateTitle(dt) {
    const P = this.player;
    this.titleT += dt;
    this.hop = Math.max(0, this.hop - dt * 2.5);
    this.look = Math.max(0, (this.look || 0) - dt * 0.6);
    if (!(this.shellshop && this.shellshop.open)) P.yaw += dt * 0.45; // (while her shell is painted, the hand on the screen turns her)
    P.aimYaw = P.yaw + Math.sin(this.titleT * 5.5) * 1.2 * this.look;
    P.aimPitch = 0.15 + Math.sin(this.titleT * 0.7) * 0.1 + this.look * 0.3;
    P.stroke += dt * (0.35 + this.hop * 3);
    P.amp = 0.45 + this.hop * 1.2;
    const s = this.species.stats.size;
    P.displayScale = Math.pow(s, 1.15) / (0.85 + 0.15 * s);
    const n = WORLD.nest;
    P.pos.y = groundHeight(n.x, n.z) + Math.max(0.02, P.size * P.displayScale * 0.075) + Math.sin(this.hop * Math.PI) * 0.12; // (a grown one stands higher: she was sunk to her flippers)
    P.mode = 'locked';
  }

  cycleSpecies(d) {
    this.speciesIdx = (this.speciesIdx + d + SPECIES.length) % SPECIES.length;
    this.species = SPECIES[this.speciesIdx];
    this.player.setSpecies(this.species);
    this.ui.setSpecies(this.species, this.speciesIdx, SPECIES.length);
    this.coop.rename();
    this.showLineage();
    this.hop = 1;
    this.look = 1;
    this.audio.chirp();
  }

  bindUI() {
    this.ui.setSpecies(this.species, this.speciesIdx, SPECIES.length);
    document.getElementById('spPrev').onclick = () => { this.audio.init(); this.cycleSpecies(-1); };
    document.getElementById('spNext').onclick = () => { this.audio.init(); this.cycleSpecies(1); };
    document.getElementById('beginBtn').onclick = () => this.begins.ask();
    this.offerCarry();
    const at = params.has('room') ? this.rememberedHere() : params.has('nolock') && !params.has('carry') ? null : Game.remembered();
    // (back in the room after a reload: the same turtle is chosen already)
    if (at && at.room && Date.now() - at.when < 6 * 3600e3) { this.species = speciesById(at.sp); this.speciesIdx = SPECIES.indexOf(this.species); this.player.setSpecies(this.species); this.ui.setSpecies(this.species, this.speciesIdx, SPECIES.length); }
    document.getElementById('stuckBtn').onclick = () => this.unstick();
    // out of this life and back to the title (asked twice: a life cannot be had again)
    const home = document.getElementById('titleBtn');
    home.onclick = () => {
      if (!home.dataset.sure) { home.dataset.sure = '1'; home.textContent = 'Leave this life? Press again'; setTimeout(() => { delete home.dataset.sure; home.textContent = 'Back to the title'; }, 4000); return; }
      window.onbeforeunload = null; const room = new URLSearchParams(location.search).get('room'); this.net.close && this.net.close();
      setTimeout(() => { location.href = location.pathname + (room ? `?room=${room}` : ''); }, 120);
    };
    if (this.quality.gpu.soft) this.ui.note('This browser is drawing without the graphics chip, so everything will be slow. In Chrome: Settings, System, turn on "Use graphics acceleration when available", then relaunch');
    // (the name first: going into the room tells it to the other one)
    const nameEl = document.getElementById('turtleName');
    const suggestions = ['Nokomis', 'Casey', 'Luna', 'Shelly', 'Marina', 'Pearl', 'Coral', 'Venice', 'Myakka'].filter((n) => !this.lineage || n !== this.lineage.mother); // (none of the names her siblings have, and not her mother's)
    let saved = '';
    try { saved = localStorage.getItem('hatchling.name') || ''; } catch (e) { /* storage unavailable */ }
    nameEl.value = saved || suggestions[Math.floor(Math.random() * suggestions.length)];
    this.coop.bindUI();
    if (this.today) this.today.bindUI(); // [today] the card on the title screen
    this.showLineage();
    document.getElementById('lineageNew').onclick = () => { clearLineage(); this.lineage = null; this.showLineage(); };
    nameEl.addEventListener('keydown', (e) => { if (e.key === 'Enter') { nameEl.blur(); e.stopPropagation(); this.begins.ask(); } });
    document.getElementById('resumeBtn').onclick = () => this.resume();
    document.getElementById('capture').onclick = () => this.resume();
    // (a room's link keeps its room: playing again is playing together again)
    document.getElementById('againBtn').onclick = () => { window.onbeforeunload = null; const room = new URLSearchParams(location.search).get('room'); location.href = location.pathname + (room ? `?room=${encodeURIComponent(room)}` : ''); };
    document.getElementById('optInvert').onchange = (e) => (this.input.invertY = e.target.checked);
    document.getElementById('optVol').oninput = (e) => this.audio.setVolume(parseFloat(e.target.value));
    document.getElementById('optSens').oninput = (e) => (this.input.sensitivity = parseFloat(e.target.value));
    const qs = document.getElementById('optQuality');
    qs.value = this.quality.mode;
    qs.onchange = (e) => this.changeQuality(e.target.value);
    window.addEventListener('keydown', (e) => {
      if (e.target && e.target.tagName === 'INPUT') return;
      // [album] G opens the field guide; while it is open the keys are the book's
      if (this.album && this.album.key(e)) return;
      // [/album]
      if (this.state === 'title') {
        if (this.shellshop.key(e) || this.begins.key(e)) return;
        // (one press, one species: held down, the key repeats itself thirty times a second, and she hopped and changed without end)
        if (e.repeat) return;
        if (e.code === 'ArrowLeft' || e.code === 'KeyA') { this.audio.init(); this.cycleSpecies(-1); }
        if (e.code === 'ArrowRight' || e.code === 'KeyD') { this.audio.init(); this.cycleSpecies(1); }
        if (e.code === 'Enter') { e.preventDefault(); this.begins.ask(); }
      } else if (this.state === 'results') {
        // (the last page has one button, and Enter presses it. Not in its first moment: a key still down from the beach)
        if (/Enter$/.test(e.code) && !e.repeat && performance.now() - this.endAt > 900 && !(e.target && e.target.tagName === 'BUTTON')) { e.preventDefault(); document.getElementById('againBtn').click(); }
      } else if (this.state === 'play' && e.code === 'KeyP' && !e.repeat) {
        // P is the camera: photo mode (Esc pauses)
        // (not in the middle of a game: the other one plays on, and the round takes its own picture)
        // (nor in the egg, where there is nothing but the egg, nor on the way from one place to the next, nor while she is asked how to go on)
        if (this.photo.on || (!this.paused && !this.buried && !this.passage.on && !this.caught.on && !(this.play && this.play.on && this.play.phase !== 'end'))) this.photo.toggle();
      } else if (this.state === 'play' && e.code === 'Escape' && this.photo.on) {
        this.photo.exit();
      } else if (this.state === 'play' && e.code === 'KeyV' && !e.repeat && (!this.rig.noClip || this.rig.inside)) {
        this.rig.view = this.rig.view === 'first' ? 'third' : 'first';
      }
    });
    window.addEventListener('pointerdown', () => this.audio.init(), { once: false });
    this.renderer.domElement.addEventListener('click', () => {
      if (this.caught.on && !this.paused) return; // (she has the mouse to choose with)
      if (this.state === 'play' && !this.input.locked && !params.has('nolock')) { this.input.lock(); if (this.paused) this.unpause(); }
    });
    this.input.onLockChange = (locked) => {
      if (locked) { this.hadLock = true; if (this.paused) this.unpause(); }
      else if (this.state === 'play' && this.hadLock && !this.paused && !this.caught.on) { this.photo.exit(); this.pause(); } // (caught, she has the mouse to choose with)
    };
  }

  // the button on the title that goes on with a life begun before (also asked when she leaves one for the games: it waits there then)
  offerCarry() {
    const on = document.getElementById('carryBtn'), at = params.has('room') ? this.rememberedHere() : params.has('nolock') && !params.has('carry') ? null : Game.remembered();
    if (!on || !at) return;
    on.classList.remove('hidden'); on.innerHTML = ''; on.append(`Carry on with ${at.name || 'her'}`, Object.assign(document.createElement('small'), { textContent: card(at.ch) })); on.onclick = () => this.carryOn(at);
  }

  // She goes on as one of her sisters (flow/caught.js), and from there on that is her name: in the corner, for her friend, in the book. The one she
  // was given stays in the family: the next clutch has it again (null)
  callHer(name) {
    if (name) this.family ||= this.turtleName; else if (this.family) { name = this.family; this.family = null; } else return;
    this.turtleName = name; this.ui.setName(`${name}  ·  ${this.species.name}`); this.net.hello = this.coop.hello(); this.remember();
  }

  startGame(ch, growth = 0) {
    if (this.state === 'play') return;
    // (joining a partner who is already out there: start in her chapter)
    // (but her own life in this room, carried on, goes on where it was)
    const ch0 = ch, c0 = this.carried; if (!(c0 && c0.ss !== undefined && c0.ss === this.net.shared.ss)) ch = this.coop.startChapter(ch); if (ch !== ch0 && ch >= 3) growth = Math.max(growth, ch >= 4 ? 1 : 0.2);
    this.audio.init();
    this.ui.showTitle(false);
    this.state = 'play'; this.idle = 0;
    const nameEl = document.getElementById('turtleName');
    this.turtleName = (nameEl.value || '').trim().slice(0, 16) || 'Nokomis';
    try { localStorage.setItem('hatchling.name', this.turtleName); } catch (e) { /* storage unavailable */ }
    this.family = null; { const c = this.carried || this.rememberedHere(); if (c && c.fam && c.fam.slice(0, 16) === this.turtleName) { this.family = c.fam; this.turtleName = c.name; } } // (she went on as a sister: that is who is carried on)
    this.ui.setName(`${this.turtleName}  ·  ${this.species.name}`);
    // her mother's choices, if this is her mother's species (another species starts a new line)
    this.heritage = this.lineage && this.lineage.species === this.species.id ? this.lineage : null;
    const sire = this.heritage && SIRES[this.heritage.sire];
    bear(this.player, sire);
    this.stats.clutch = this.heritage ? this.heritage.siblings : 44;
    // which skies this life gets
    if (this.net.active && this.net.seed !== null) {
      // (the first of them to set out draws the sky and the teeth on the sand; whoever comes after finds the same)
      const N = this.net, o = this.coop.partner;
      // (asked by whether she is out in a life already. It used to go by whether she could be seen, which from the title screen she never could:
      // each of them drew her own, and the shells and the teeth lay in different places for the two of them)
      // (and somebody who comes back after a reload finds her own life again, with all she had in it)
      const m = this.rememberedHere(), same = m && m.ss !== undefined && m.ss === N.shared.ss, on = same && ((o && o.out) || this.carried);
      if (on) { Object.assign(this.stats, m.stats || {}); growth = Math.max(growth, m.ch <= ch ? m.g : 0); this.player.eggs = !!m.eggs; this.carried = m; }
      if ((!(o && o.out) && !on) || N.shared.ss === undefined) N.setShared({ ss: (Math.random() * 0x7fffffff) | 0 });
      this.coop.ss = N.shared.ss; this.skySeed = (N.seed ^ N.shared.ss) >>> 0;
    }
    else if ((this.coop.ss = undefined) || (!params.has('nolock') && ch !== TODAY)) { // [today] (an outing is not a life: it is not counted as one)
      let lives = 0;
      try { lives = (parseInt(localStorage.getItem('hatchling.lives') || '0', 10) || 0) + 1; localStorage.setItem('hatchling.lives', String(lives)); } catch (e) { /* storage unavailable */ }
      this.skySeed = (this.worldSeed ^ Math.imul(lives, 2654435761)) >>> 0;
    }
    this.begins.setOut();
    this.player.displayScale = 1;
    this.tracks.clear();
    this.player.setSpecies(this.species);
    this.player.growth = growth;
    // (a test or a link that says ?ch= is there at once, through the dark. Everybody else goes in one picture: the title's lens is kept until the sand is over it)
    const plain = params.get('ch') !== null || !this.passage.takes(ch);
    if (plain) this.rig.override = null;
    if (!params.has('nolock')) this.input.lock();
    if (!params.has('nolock') && params.get('ch') === null) window.onbeforeunload = (e) => { if (this.state === 'play') { e.preventDefault(); return ''; } };
    this.ui.showHUD(true);
    const put = ch >= 3 ? () => {
      // debug entry points, and a life that is carried on
      const P = this.player;
      if (ch === 3) P.placeAt(new THREE.Vector3(0, -4, -100), Math.PI, 'swim');
      if (ch === 4 || ch === 5) { P.growth = 1; P.placeAt(new THREE.Vector3(0, -20, -800), Math.PI, 'swim'); }
      if (ch === 7) { P.growth = 1; }
      const c = this.carried; this.carried = null;
      if (c && c.ch === ch && c.z && c.z[2] < -70) P.placeAt(new THREE.Vector3(c.z[0], Math.max(c.z[1], groundHeight(c.z[0], c.z[2]) + 3), c.z[2]), Math.PI, 'swim');
      this.rig.snap(P);
    } : null;
    if (plain && put) put();
    const way = plain ? { hard: true } : { put };
    if (ch === 5) this.goto(4, way).then(() => this.goto(5, plain ? way : { alone: true })); else this.goto(ch, way);
    // in a room: tell it who she is now (name and species are final), or open the room if the title did not
    const room = params.get('room') || new URLSearchParams(location.search).get('room');
    if (room) { if (this.net.status === 'off') this.net.connect(room.toLowerCase(), { name: this.turtleName, species: this.species.id }); else this.coop.rename(); }
  }

  // Everything under the sea, one kit after another. A kit that fails to load is left out (the old stand-ins or
  // an emptier sea remain) rather than stopping the game.
  async loadSea() {
    const T = this.quality.tier, S = this.scene, R = this.renderer;
    this.cast.paint(); // (in a thread of its own, while the rest arrives)
    const steps = [
      ['reef', async () => {
        await this.reef.load(T, this.worldSeed, { terrain: this.terrain, camera: this.camera, players: this.players, renderer: R }); // [reef]
        // her rock is solid: the turtle, the camera, the fish and the food all keep out of it
        for (const c of this.reef.solids || []) addCollider(c.x, c.y, c.z, c.r);
        // (the reef brings its own meadows: the old stand-in blades go)
        this.beach.hideOldSeagrass();
        this.food.solids = this.solids; this.food.settle();
      }],
      ['boats', () => this.boats.loadModels()],
      ['fish', () => this.fish.load(T, this.worldSeed, this)], // [sealife]
      ['hunters', () => Promise.all([Shark.load(T), this.dolphins.load(T, this.worldSeed, this), this.whale.load(T, this.player)])], // [sealife]
      ['wreck', () => this.wreck.load(T)], // [wreck]
      ['jellies', () => this.jellies.load(T, this.worldSeed)], // [drift]
      ['weed', () => this.kelp.load(T, this.worldSeed)], // [drift]
      ['food', () => this.food.loadKit()], // [drift]
      // (every species: her school is made of all five, and a map that arrives mid-chapter is a freeze)
      ['turtles', () => Promise.all(SPECIES.map((sp) => loadTurtleSpecies(sp)))],
      ['cast', () => this.cast.load()], // (whoever comes into her life later: built now, shown when their part begins)
      ['finds', () => this.treasures && this.treasures.load()], // [play]
      ['deep', () => this.deep.load(T)], // [deep] the wall, the bones and what lives down there
      ['parts', () => this.parts.load(T)], // (core/parts.js)
      ['worlds', () => this.play && this.play.buildWorlds()], // [play] what the games leave in the sea for good
    ];
    // (sorted into their layers first: that changes the shader of everything one sees through, which was built twice, the second time one by one)
    const build1 = (all) => { classifyLayers(S, this.water.mesh); this.sunShadow.classify(S); return buildNew(this, all); };
    const drawn = [build1(true)]; // (what is on the beach already, but was not in the first picture)
    for (const [name, fn] of steps) {
      try { await fn(); } catch (e) { console.warn(`the sea: ${name} did not load`, e); }
      drawn.push(build1()); // (its shaders are built, and it is drawn once out of sight, while the next part is on its way)
      await nextFrame();
    }
    classifyLayers(S, this.water.mesh);
    this.sunShadow.classify(S);
    this.seaLoaded = true;
    // (while the title is up: the long part of getting ready, so pressing Begin is a short wait even the first time)
    try { await Promise.all(drawn); await sendTextures(this); await build(this); } catch (e) { /* the cover does it */ }
  }

  // the line under the name field: whose daughter this is, if anyone's
  showLineage() {
    const el = document.getElementById('lineageLine'), l = this.lineage;
    if (!el) return;
    const mine = l && l.species === this.species.id;
    el.classList.toggle('hidden', !l);
    const text = document.getElementById('lineageText'); if (mine) { this.ui.rows(text, describe(l, this.shellshop && l.shell === shellCode(this.shellshop.design))); return; } text.textContent = l ? `${SPECIES.find((x) => x.id === l.species)?.name || 'Another'} line of ${l.mother} · choosing this species starts a new line` : '';
  }

  pause() {
    if (this.state !== 'play') return;
    this.paused = true; this.play && this.play.menu && this.play.menu(true);
    document.body.classList.toggle('outing', this.chapterIndex === TODAY);
    this.ui.pause(true);
    this.audio.rest();
  }
  resume() {
    if (!params.has('nolock') && !this.caught.on) this.input.lock(); // (caught, the mouse stays free: with it locked away the four tiles could not be clicked)
    this.unpause();
  }
  unpause() {
    this.paused = false; this.play && this.play.menu && this.play.menu(false);
    this.ui.pause(false);
    this.ui.capture(false);
    this.audio.resume();
  }

  // ------------------------------------------------------------------ chapters
  // From chapter to chapter in one picture: flow/passage.js. What it does not take goes through the dark: fade out, change everything that
  // jumps (the light, the place, what is loaded, the quality if it has to), let it settle unseen, fade in. opts: follow (a partner led the
  // way), then() (runs the moment the new chapter has begun, with nothing of it to be seen yet), hard (through the dark, whatever it is).
  async goto(i, opts = {}) {
    if (this.travelTo !== null) { this.travelTo = i; this.travelOpts = opts; return; }
    if (this.passage.takes(i, opts)) return this.passage.go(i, opts);
    this.passage.stop();
    this.travelTo = i; this.travelOpts = opts;
    const first = !this.chapter;
    if (this.ui.fadeValue < 1) await this.ui.fade(1, first ? 300 : 700);
    this.frozen = true;
    if (this.chapterIndex === 0 && i === 1) this.ui.dark(true, 'Up, toward the moonlight', 'Nearly there. This computer needs a moment'); else this.ui.dark(true);
    if (!this.warmed) await this.gather();
    if (this.state !== 'play') { this.travelTo = null; this.frozen = false; this.ui.dark(false); return; }
    i = this.travelTo; opts = this.travelOpts;
    const want = first ? null : this.quality.judge();
    if (want && want.step !== undefined) this.applyScale();
    else if (want) await this.rebuild(want.tier);
    if (opts.put) opts.put();
    this.change(i, opts);
    try { await this.settle(); } catch (e) { console.error('settling chapter', i, e); }
    this.remember();
    const again = this.travelTo, o = this.travelOpts;
    this.travelTo = null;
    this.frozen = false;
    this.ui.dark(false);
    this.quality.begin();
    if (this.chapter.lit) this.chapter.lit(); else this.ui.fade(0, 1100);
    if (again !== i) return this.goto(again, o); // (asked for while this one was settling: it used to be forgotten)
  }

  // The middle of it: out of one chapter and into the next, at once. `goto` does it in the dark; whoever changes chapters in plain sight
  // (opts.soft) asks for this alone, and the chapter's enter(soft) then moves nothing that can be seen to jump
  change(i, opts = {}) {
    // (whatever goes wrong while the scene is changed is written down and gone past: an error here used to leave her in the dark for good)
    const go = (fn) => { try { fn(); } catch (e) { console.error('changing chapter', i, e); } };
    if (this.chapter) go(() => this.chapter.exit(!!opts.soft));
    const C = CHAPTERS[i];
    this.chapterIndex = i;
    this.chapter = new C(this);
    const m = C.meta;
    this.ui.setChapter(label(i, `${(m.num || '').replace('Chapter ', '')}  ·  ${m.title}`));
    if (i > 2) this.begins.leave();
    this.mood = i <= 2 ? this.begins.mood : m.mood;
    this.ui.prompt('');
    this.ui.hold(null);
    go(() => this.chapter.enter(!!opts.soft));
    this.coop.following = !!opts.follow;
    go(() => { this.coop.onGoto(i, !!opts.soft); if (opts.then) opts.then(); });
    this.parts.each('onChapter', i, !!opts.soft);
    this.coop.following = false;
  }

  // A jump inside a chapter (sixty nights later): the screen is dark already, and stays so until the change has settled.
  async unseen(fn) {
    this.frozen = true;
    this.ui.dark(true);
    fn();
    await this.settle();
    this.ui.dark(false);
    this.frozen = false;
  }

  // Still dark: draw what the chapter brought, and wait until the light, the clouds and the frames are steady.
  // (even for this computer: one that draws thirty a second is as settled at thirty as another at sixty. Asked for a flat sixty, a slow
  // laptop sat out the whole of the longest wait, in the dark, at every change of chapter)
  async settle(max = 2600) {
    classifyLayers(this.scene, this.water.mesh);
    this.sunShadow.classify(this.scene);
    this.skyfx.cutCube();
    this.updateWorld(1 / 60);
    await warmNew(this);
    const t0 = performance.now(); let n = 0;
    this.calm = 0; this.usual = 1 / 60;
    while (performance.now() - t0 < max && (n < 24 || this.calm < 12)) { await nextFrame(); if (++n % 6 === 0) await warmNew(this); }
  }

  // The first time out: wait for the sea if it is still arriving, and build everything before anything moves.
  async gather() {
    this.ui.cover('Gathering the sea');
    this.ui.setLoading(0.05);
    this.startSea();
    await this.seaReady;
    this.ui.cover('Getting everything ready');
    await nextFrame(); await nextFrame();
    const t0 = performance.now();
    await prewarm(this, (p) => this.ui.setLoading(0.1 + 0.9 * p));
    this.warmMs = Math.round(performance.now() - t0);
    this.warmed = true;
    await this.trySea();
    this.ui.hideLoading();
  }

  // Another tier in the middle of a life: rare, and never in the plain dark.
  async rebuild(id) {
    this.ui.setLoading(0.04);
    this.ui.cover('Making the sea lighter for this computer');
    await nextFrame(); await nextFrame();
    if (this.quality.apply(id)) await prewarm(this, (p) => this.ui.setLoading(p));
    this.ui.hideLoading();
  }
  // The same picture, drawn smaller (see SCALES): nothing is built again.
  applyScale() {
    const pr = Math.min(window.devicePixelRatio || 1, this.tier.maxPR) * this.quality.scale;
    if (Math.abs((this.pixelRatio || 0) - pr) < 1e-3) return;
    this.pixelRatio = pr;
    this.renderer.setPixelRatio(pr);
    this.onResize();
  }

  // Before anything has begun: is this computer up to what its name promised? First the beach behind the title (under the loading
  // screen, before the sea is fetched, so a lighter tier still costs little), then, when everything is built, the reef.
  async tryTitle() {
    const Q = this.quality;
    for (let k = 0; k < 2 && !document.hidden && Q.mode === 'auto' && !Q.gpu.sure; k++) {
      const ms = await this.pace((dt) => this.post.render(dt), 26);
      this.tried = (this.tried || []).concat(`${Q.tier.id} ${ms.toFixed(1)}`);
      if (ms < 19) return;
      const lower = ms > 24 ? Q.lower() : null;
      if (lower) Q.apply(lower); else { if (Q.step < 1) { Q.smaller(); this.applyScale(); } return; }
    }
  }
  async trySea() {
    const Q = this.quality, cam = this.camera, pos = cam.position.clone(), quat = cam.quaternion.clone();
    if (Q.mode !== 'auto' || Q.gpu.sure || document.hidden) return;
    cam.position.set(4, -5, -140); cam.rotation.set(-0.1, 0, 0); cam.updateMatrixWorld();
    for (let k = 0; k < 3; k++) {
      const ms = await this.pace((dt) => { this.time += dt; U.uTime.value = this.time; this.updateWorld(dt); this.post.render(dt); }, 22);
      this.tried = (this.tried || []).concat(`sea ${Q.tier.id} x${Q.scale} ${ms.toFixed(1)}`);
      if (ms < 19 || Q.step >= SCALES.length - 1) break;
      Q.smaller(ms > 34 ? 2 : 1); this.applyScale();
    }
    cam.position.copy(pos); cam.quaternion.copy(quat); cam.updateMatrixWorld();
  }
  // draw n frames as the screen asks for them, each waited for: the middle one of the later ones, in milliseconds
  async pace(draw, n) {
    const gl = this.renderer.getContext(), px = new Uint8Array(4), ms = [], hold = this.trying;
    this.trying = true;
    let last = 0;
    for (let i = 0; i < n; i++) {
      await nextFrame();
      const t = performance.now(); draw(1 / 60); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      const now = performance.now(); if (i > 5) ms.push(Math.max(now - t, last ? Math.min(now - last, 1000) : 0)); last = now;
      if (ms.length > 5 && ms.reduce((a, b) => a + b, 0) > 2200) break; // (it is plain enough)
    }
    this.trying = hold;
    return ms.sort((a, b) => a - b)[ms.length >> 1] || 0;
  }

  // from the pause menu: behind the cover, like everything else that rebuilds the picture
  async changeQuality(mode) {
    const was = this.quality.tier.id;
    this.quality.setMode(mode);
    if (this.quality.tier.id === was || !this.warmed) return;
    const dark = this.ui.fadeValue;
    await this.ui.fade(1, 200);
    this.frozen = true;
    this.ui.setLoading(0.04);
    this.ui.cover('Changing the picture');
    await nextFrame(); await nextFrame();
    await prewarm(this, (p) => this.ui.setLoading(p));
    this.ui.hideLoading();
    await this.settle();
    this.frozen = this.travelTo !== null;
    this.ui.fade(dark, 400);
  }

  // "Stuck?" in the pause menu: the chapter from its beginning. What she has grown and found stays
  unstick() {
    if (this.state !== 'play' || this.travelTo !== null) return;
    this.resume();
    if (this.caught.on) { this.caught.me.again(); return; } // (in the middle of being asked: that is one of the four things she can do)
    const i = this.chapterIndex, P = this.player;
    P.entangled = null; P.control = true;
    if (this.play && this.play.on) { this.play.leave && this.play.leave(); return; }
    if (i === TODAY) { this.respawnAt(new THREE.Vector3(6, -3, -128), Math.PI); this.ui.toast('Open water', 'good'); return; }
    if (i === 3) { this.chapter.onDeath(); this.ui.toast('Open water', 'good'); return; } // (these have no beginning worth going back to: only somewhere clear)
    // (put there once the picture is covered, not before everybody's eyes)
    const to = { 1: [90, 'land'], 2: [20, 'swim'] }[i]; this.goto(i, to ? { put: () => P.placeAt(new THREE.Vector3(0, 0, to[0]), Math.PI, to[1]) } : {});
  }

  showCard(m) {
    this.audio.chime();
    // (the title stands low on the left. On the sand and in the surf the lens is so near that the other turtle fills that corner when she
    // begins on that side: then it stands on the right. See coop.onGoto for who begins where. Out at sea they are small, and the left is free)
    const near = [1, 2, 7].includes(this.chapterIndex) && this.coop && this.coop.on && this.players.length > 1;
    // (a part in the middle of a chapter has no number and no title of its own: one quiet line says where the story goes)
    if (!opens(this.chapterIndex)) { this.ui.soft(m.sub); return; }
    const a = ACTS[actOf(this.chapterIndex)] || m;
    this.ui.card(a.num, a.title, m.sub, near && (this.net.slot ? -1 : 1) * -Math.cos(this.player.aimYaw) < -0.2);
  }

  hud(flags) { Object.assign(this.hudFlags, flags); }

  // Debug and legacy: drive the sky from a 0..1 day value instead of the clock.
  setDay(v) { this.skyClock.on = false; this.day = v; U.uDay.value = v; }
  // The sky clock: jump to a moment, run toward one, or follow progress between two (never backward).
  // [world] (in a room the clock and the sky are the leading window's to set: a follower's chapters ask in vain)
  setTime(ms) { if (this.world && this.world.follows) return; this.skyClock.set(ms); this.day = this.skyClock.day; U.uDay.value = this.day; }
  runTime(ms, rate) { if (this.world && this.world.follows) return; this.skyClock.runTo(ms, rate); }
  // a chapter's own light (see LIGHT): set in the dark as it begins, then left to drift
  // (while a passage runs the sky there before everybody's eyes, it is not set)
  setLight(name, keep = false) { if (this.passage && this.passage.holdsSky) return; const [ms, rate] = LIGHT[name]; if (!keep) this.setTime(ms); this.runTime(ms + 3 * 3600e3, rate); }
  // Which of the good skies this stretch of her life has. Chosen from the world seed, so every
  // run differs and both players of a room see the same clouds.
  setSky(slot) {
    if (this.world && this.world.follows) return this.skyfx.skyType; // [world]
    // (heaped cloud before dawn reads as cotton wool under the moon: the dawn sky is high cloud or a veil.
    // At dusk towering cloud lit from below turned to orange blotches: high cloud, a veil or small fair-weather cumulus)
    const pools = { dawn: ['veil'], day: ['fair', 'towering', 'fair', 'cirrus'], dusk: ['veil', 'fair', 'cirrus', 'veil', 'cirrus'] };
    // a different sky each life (the same one for both players of a room; fixed in test runs)
    const r = mulberry32((this.skySeed ?? this.worldSeed) ^ (slot.length * 7919 + slot.charCodeAt(0) * 104729));
    const name = pools[slot] ? pools[slot][Math.floor(r() * pools[slot].length)] : slot;
    // a rare evening: an open horizon and the right air for the green flash
    this.skyfx.flashOn = slot === 'dusk' && ['veil', 'cirrus', 'clear'].includes(name) && r() < 0.3;
    this.flashSeen = false;
    this.skyfx.setSkyType(name, [r() * 4 - 2, r() * 4 - 2]);
    return name;
  }

  sleep(s) { return new Promise((resolve) => this.timers.push({ t: s, resolve })); }

  // run fn after s seconds of game time, only if the same chapter is still active
  later(s, fn) {
    const ch = this.chapter;
    this.sleep(s).then(() => { if (this.chapter === ch) fn(); });
  }

  // A shark that has seen her is told of in time, and pointed at for as long as it is after her
  sharkSays(s, active) {
    if (s.script) { if (s.rush) this.sharkEye = s; return; } // [life] (the gathering leads it, and has its own words for it)
    const mine = !this.net.active || !this.coop.partner || s.prey === this.net.slot, hunts = s.T.dmg > 0 && (s.state === 'stalk' || s.state === 'charge');
    if (hunts && mine && active) this.sharkEye = s;
    if (hunts !== !!s.hunting) {
      s.hunting = hunts;
      if (hunts && this.state === 'play') {
        const who = this.coop.partner;
        if (mine && active) { this.ui.toast(this.time - (this.sharkTold ?? -99) > 60 ? (this.zone === 2 && this.player.pos.y > groundHeight(this.player.pos.x, this.player.pos.z) + 9 ? 'A shark has seen her. Up into the weed and stay there' : 'A shark has seen her. Go down and stay low') : 'A shark has seen her', 'bad'); this.sharkTold = this.time; this.audio.hurt(); }
        else if (!mine && who && who.visible) this.ui.toast(`A shark is after ${who.name}`, 'bad');
      } else if (!hunts && s.state === 'patrol' && mine && active) this.ui.toast('It has lost her', 'good');
    }
  }

  // ------------------------------------------------------------------ player events
  onPlayerHurt(amount) {
    const P = this.player;
    if (amount > 0) {
      this.ui.hurtFlash(clamp(amount / 40, 0.4, 1));
      this.audio.hurt();
      this.rig.shake(0.25);
    }
    if (!P.alive && !this.dying && !this.caught.on) this.handleDeath();
  }

  async handleDeath() {
    // (one moment for every way of losing her: flow/caught.js. Where it will not have her, she is put back quietly)
    if (this.caught({ how: this.player.lastHurt || 'hurt', sure: true })) return;
    this.dying = true;
    this.parts.each('onDeath');
    const P = this.player;
    P.control = false;
    this.stats.deaths++;
    this.ui.toast('Life is fragile. Try again', 'bad');
    await this.ui.fade(1, 900);
    this.chapter.onDeath();
    await this.sleep(0.4);
    await this.ui.fade(0, 900);
    this.dying = false;
  }

  respawnAt(pos, yaw) {
    const P = this.player;
    P.placeAt(pos, yaw, 'swim');
    P.alive = true;
    P.health = P.maxHealth;
    P.breath = 1;
    P.invuln = 3;
    P.control = true;
    this.rig.snap(P);
  }

  defaultRespawn() {
    const P = this.player;
    this.respawnAt(P.pos.clone().setY(Math.min(-2, P.pos.y + 4)), P.yaw);
  }

  onStroke(loud = 0) {
    const P = this.player;
    if (P.atSurface && P.pos.y > -0.3) return;
    this.audio.stroke(Math.max(loud, clamp(P.vel.length() / P.maxSpeed, 0.2, 1)));
    const f = P.forward();
    const side = new THREE.Vector3(f.z, 0, -f.x).normalize();
    for (const s of [-1, 1]) {
      const p = P.pos.clone().addScaledVector(side, s * P.size * 0.55).addScaledVector(f, P.size * 0.1);
      this.particles.bubbles.burst(p, 3, 0.5, 1.2, 0.02 + P.size * 0.015, null, 0.3);
    }
  }

  onFreed() {
    const P = this.player;
    this.rig.snap(P); this.audio.pickup && this.audio.pickup();
    this.particles.bubbles.burst(P.pos, 24, 1.6, 1.1, 0.05 + P.size * 0.03);
    this.ui.toast('Wriggled free', 'good');
  }

  onDash() {
    const P = this.player;
    this.audio.dash();
    this.rig.dash(P.size);
    const f = P.forward(), back = f.clone().multiplyScalar(-P.size * 0.5).add(P.pos);
    this.particles.bubbles.burst(back, 10, 1.5 + P.size, 1.2, 0.05 + P.size * 0.04);
    // (and a cone of them thrown backward off her flippers)
    const v = P.maxSpeed * 0.6, w = 0.35 + P.size * 0.5, q = P.size * 0.35;
    for (let i = 0; i < 16; i++) this.particles.bubbles.spawn(back.x + rand(-q, q), back.y + rand(-q, q) * 0.5, back.z + rand(-q, q), -f.x * v * rand(0.3, 1) + rand(-w, w), -f.y * v * rand(0.3, 1) + rand(-w, w), -f.z * v * rand(0.3, 1) + rand(-w, w), rand(0.6, 1.3), rand(0.03, 0.06) + P.size * 0.025);
  }
  onDashReady() { this.audio.ready_ && this.audio.ready_(); }
  // she has swum into rock or the ship's side (the race has a thump of its own)
  onBump(at, k) {
    if (this.play && this.play.on && this.play.cur && this.play.cur.thump) return;
    if (!this.rig.override) this.rig.shake(0.045 * k * this.player.size);
    this.particles.bubbles.burst(at, Math.round(7 * k), 0.8 + this.player.size * 0.5, 0.9, 0.03 + this.player.size * 0.025);
    this.audio.flump && this.audio.flump(0.3 * k);
  }

  onBreach(pos, speed) {
    this.stats.breaches++;
    this.audio.splash(clamp(speed / 8, 0.4, 1));
    this.splashAt(pos, speed);
    if (this.stats.breaches === 1) this.ui.toast('Breach!', 'gold');
  }
  onSplashDown(pos, speed) {
    this.audio.splash(clamp(speed / 8, 0.3, 1));
    this.splashAt(pos, speed);
    this.particles.bubbles.burst(pos, 30, 2, 1.4, 0.05 + this.player.size * 0.05);
  }
  splashAt(pos, speed) {
    const P = this.player;
    const p = pos.clone(); p.y = surfaceHeight(p.x, p.z, this.time);
    this.particles.splash.burst(p, 40, 2 + speed * 0.5, 1.1, 0.12 + P.size * 0.12, null, 3 + speed * 0.4);
  }

  grow(gain, cap) {
    const P = this.player;
    if (P.growth < cap) P.growth = Math.min(cap, P.growth + gain);
    else P.growth = Math.min(1, P.growth + gain * 0.1);
    if (P.growth > 0.985) P.growth = 1;
  }

  handleEat(it) {
    const P = this.player;
    const name = FOODS[it.type].name;
    P.chomp = 1;
    const col = this.food.meshes[it.type].instanceColor;
    const c = new THREE.Color(col.getX(it.idx), col.getY(it.idx), col.getZ(it.idx));
    this.particles.glow.burst(it.pos, 8, 1.2, 0.6, 0.05 + P.size * 0.03, c);
    if (it.type === 'plastic') {
      this.stats.plastic++;
      this.audio.chomp(0);
      P.hurt(14, null, 'plastic');
      P.slowT = 6;
      if (this.chapterIndex === 3) P.growth = Math.max(0, P.growth - 0.012);
      const cost = plasticCost(this.stats.plastic) - plasticCost(this.stats.plastic - 1);
      this.ui.toast(cost ? `Plastic. It will cost her ${cost} eggs` : 'Plastic. It fills the belly but feeds nothing', 'bad');
      return;
    }
    const match = this.species.diet(it.type, P.growth);
    this.audio.chomp(match);
    if (this.today) this.today.onEat(it, match); // [today] breakfast counts what is her own food
    P.health = Math.min(P.maxHealth, P.health + 12 * match);
    if (match >= 0.25) this.stats.eaten++;
    if (this.chapterIndex === 3) {
      const zi = { reef: 1, kelp: 2, open: 3, deep: 4 }[it.zone];
      const cap = CAP[zi];
      const mult = [1, 1, 1.15, 1.45, 1.45][zi];
      const two = this.coop.mate3, gain = FOODS[it.type].base * match * mult * 1.6 * (two ? TUNE.pair.meal : 1);
      if (two && gain > 0) this.net.event('meal', { g: +gain.toFixed(4), z: zi });
      this.grow(gain, cap);
    }
    if (this.ui.calm); // (she leads them, or chooses: a bite by the way is not spoken of)
    else if (match >= 0.75) this.ui.toast(`+ ${name}`, 'good');
    else if (match >= 0.25) this.ui.toast(`${name}  ·  a little nourishment`, 'meh');
    else this.ui.toast(`${name} are not her food`, 'meh');
  }

  // how many teeth or pieces of glass she has found in this life, wherever they came from (play/beachcomb.js, tally)
  found(kind) { const S = this.shells, s = this.stats; return kind === 'tooth' ? S.teeth + (s.teethToo || 0) : S.glass + (s.glassToo || 0); }

  // ------------------------------------------------------------------ results
  finish() {
    try { localStorage.removeItem(AT); } catch (e) { /* storage blocked */ }
    this.coop.onFinish();
    this.state = 'results'; this.endAt = performance.now();
    window.onbeforeunload = null;
    this.input.unlock();
    this.ui.showHUD(false);
    const s = this.stats;
    const mm = Math.floor(s.playTime / 60), ss = Math.floor(s.playTime % 60);
    const of = (n, all) => (n > all ? `${n}` : `${n} / ${all}`), name = this.turtleName || 'Nokomis', out = s.nested ? s.hatched ?? hatchOf(s.eggs || 100, s.site || 'dunes') : 0; // [life2] (no nest of her own: none of those she saw run are hers)
    this.ui.results({
      title: `${name}'s life, complete`,
      sub: `${this.species.name}  ·  ${this.species.latin}  ·  Casey Key, Florida`,
      items: [
        ['Time', `${mm}:${String(ss).padStart(2, '0')}`],
        ['Food eaten', s.eaten],
        ['Seashells', s.seashells || 0], // [shells]
        ['Shark teeth', of(this.found('tooth'), this.shells.totalTeeth)],
        ['Sea glass', of(this.found('glass'), this.shells.totalGlass)],
        ['Eggs laid', s.eggs || 0],
        ['Hatched', out],
        ...(s.wave && s.nested ? [['Reached the sea', `${s.arrived} of ${s.wave}`]] : []),
        ['Plastic eaten', `${s.plastic} of ${Math.max(this.food.met || 0, s.plastic)}`],
        ['Second chances', s.deaths + s.caught],
      ],
    });
    this.ui.whyEggs(s.nested && s.why ? s.why : null, s.eggs); // [life2]
    // what she hands on
    if (s.nested) {
      const siteId = s.site || 'dunes', sib = clutchOf(siteId, s.plastic);
      const next = { gen: this.heritage ? this.heritage.gen + 1 : 1, mother: name, species: this.species.id, sire: s.sire || null, site: siteId, plastic: s.plastic || 0, siblings: sib, eggs: s.eggs || 108 };
      // (her daughter's shell: part of hers. It is what the title screen shows next, and can be changed there)
      const heir = inherit(this.shellshop.design); if (heir.note) { next.shell = shellCode(heir.d); next.shellNote = heir.note; saveDesign(heir.d); }
      saveLineage(next);
      const why = [];
      why.push(`She nested ${SITES[siteId].label}: ${SITES[siteId].why}${s.shallow ? '. She was tired from the way up, and dug it less deep' : ''}`);
      if (SIRES[next.sire]) why.push(SIRES[next.sire].told);
      if (heir.note) why.push(`One daughter wears ${heir.note}`);
      this.ui.legacy(`${why.join('. ')}. Of ${next.eggs} eggs, ${out} hatched${s.wave && out > s.wave ? `: ${s.wave} came up the first night, the others the next` : `, and ${sib} of them set out beside her daughter`}`, 'Meet her daughter');
    }
    const total = s.siblingsTotal || 0; // (none: she never ran that first beach, she joined later or began further on)
    const saved = Math.min(total, s.siblingsSaved || 0);
    let lineage = !total ? '' : `${saved} of her ${total} siblings reached the sea with her. The rest were taken by gulls and ghost crabs${this.stats.lamps === false ? '' : ', or lured inland by porch lights'}`;
    if (s.rescued) lineage += `${lineage ? '. ' : ''}On the way home she freed a young Kemp's Ridley from a ghost net`;
    this.ui.lineage(lineage);
    this.ui.fade(0, 1200);
  }

  // ------------------------------------------------------------------ loop
  onResize() {
    const w = window.innerWidth, h = window.innerHeight;
    if (w < 2 || h < 2) return;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.post.setSize(w, h);
  }

  loop(ts) {
    requestAnimationFrame((t) => this.loop(t));
    const dt = this.pacer.tick(ts, this.state !== 'play' || this.frozen);
    if (!dt || this.trying) return;
    const visible = window.innerWidth > 1 && window.innerHeight > 1 && !document.hidden;
    if (visible && (this.renderer.domElement.width < 2)) this.onResize();
    const gap = this.pacer.gap;
    this.fps += (Math.min(240, 1 / Math.max(gap, 1e-3)) - this.fps) * 0.05;
    this.usual += (Math.min(gap, 0.25) - this.usual) * 0.12;
    this.calm = gap < Math.max(0.022, this.usual * 1.35) ? this.calm + 1 : 0;
    // between chapters: the light and the water settle in the dark, and nothing else moves
    if (this.frozen) {
      this.input.consumeMouse(); this.input.endFrame();
      if (this.chapter && this.state === 'play') {
        this.time += dt; U.uTime.value = this.time;
        this.player.syncModel(dt);
        this.net.update(dt, this.player); this.coop.update(dt);
        this.atmos.grade.cut = 2; // (the meter and the grade take the new scene as it is, not eased from the old one)
        this.skyCube.envT = 0;
        if (this.album) this.album.update(dt);
        if (this.today) this.today.update(dt);
        this.updateWorld(dt);
        this.rig.update(dt, this.player, this.time);
        if (visible) this.post.render(dt);
      }
      return;
    }
    // (whoever is not looking while the two of them go on is brought along at once)
    if (this.passage && this.passage.on && (this.paused || (this.photo && this.photo.on))) this.passage.hurry();
    if (this.paused) { this.caught.idle(); if (visible) this.post.render(0); return; }
    // photo mode: nothing moves but the camera
    if (this.photo && this.photo.on) { this.photo.update(dt); if (visible) this.post.render(0); this.input.endFrame(); return; }
    if (gap > 2) this.idle += gap; // (the lid was closed: that was time without a key as well)
    this.update(dt);
    if (visible) this.renderFrame(dt);
    this.input.endFrame();
    if (visible && this.state === 'play' && this.ui.fadeValue === 0 && !this.passage.on) this.quality.frame(gap);
  }

  renderFrame(dt) {
    // (in the nest nothing of the world above is drawn: it has no underside, and must not be seen through the sand)
    const hid = this.buried ? this.hideWorld() : null;
    this.post.render(dt);
    if (this.play) this.play.afterFrame(); // [play] a print of this very frame, if a game asked for one
    if (hid) for (const o of hid) o.visible = true;
  }
  hideWorld() {
    const keep = (this._keep ||= new Set());
    keep.clear();
    for (const o of [this.sky.cubeMesh, this.nestInterior.group, this.eggs.mesh, ...Object.values(this.crowd.shells), ...Object.values(this.crowd.heads), ...Object.values(this.crowd.meshes), ...this.players.map((q) => q.model.group)]) keep.add(o);
    for (const k in this.particles) keep.add(this.particles[k].points);
    const hid = (this._hid ||= []); hid.length = 0;
    for (const o of this.scene.children) if (o.visible && !o.isLight && !keep.has(o)) { o.visible = false; hid.push(o); }
    return hid;
  }

  // Runs inside the scene pass, right before the world renders: GPU simulations
  // and everything the water shader reads.
  renderPrepare(r, dt) {
    this.trackMap.flush();
    this.ocean.update(r, this.time, dt);
    // caustics only matter when the camera can see underwater surfaces
    const L = U.uSunDir.value;
    if (this.caustics.mode) {
      const c = this.caustics;
      if (this.atmos.underwater || this.camera.position.y < 4) c.update(r, this.ocean, L, this.tier.id === 'high' ? 1 : 2);
      U.uCausticTex.value = c.texture;
      U.uCausticL.value = c.L;
      U.uCausticLod.value = c.maxLod;
    }
    U.uCausticMode.value = this.caustics.mode ? 1 : 2;
    if (!this.caustics.mode) U.uCausticTex.value = causticNet();
    // direction sunlight travels after refracting through a calm surface
    const cd = U.uCausticDir.value.set(-L.x, -Math.max(L.y, 0.05), -L.z).normalize();
    const eta = 1 / 1.333, ci = -cd.y, k = 1 - eta * eta * (1 - ci * ci);
    cd.multiplyScalar(eta);
    cd.y += eta * ci - Math.sqrt(Math.max(k, 0));
    cd.normalize();
    this.skyfx.updateCloudShadows(this.camera, this.atmos.real && !this.atmos.underwater);
    this.skyfx.updateFlash(this.camera, this.atmos.real && !this.atmos.underwater);
    if (this.skyfx.flashK > 0.5 && !this.flashSeen && this.state === 'play') { this.flashSeen = true; this.ui.toast('The green flash. Sailors wait a lifetime to see it', 'good'); }
    this.skyCube.update(this.camera.position, this.atmos);
    this.skyCube.updateEnv(this.camera.position, this.atmos.underwater, dt);
    this.water.update(this.camera.position, {
      ocean: this.ocean, opaque: this.post.scenePass.opaque, camera: this.camera, skyCube: this.skyCube,
      day: this.day, warm: U.uWarm.value, sunE: this.atmos.sunE, sunTrans: this.atmos.sunTrans, moonVis: this.atmos.moonVis, moonDir: this.atmos.moonDir,
      fx: this.atmos.real ? this.skyfx : null,
      turtles: this.players, // (she and whoever swims with her: the water bends the view round them less, or they come apart in it)
      see: this.player && this.player.mode === 'swim' ? clamp(1.5 + this.player.pos.y / 1.6, 0, 1) : 0, // (how well one sees her from above)
      // where she is, while she swims at or just under the surface: foam parts around her
      // (wading through the swash on her flippers counts too, more faintly)
      body: this.player && this.player.mode === 'swim' ? [this.player.pos.x, this.player.pos.z, this.player.size * 1.15 + 0.22, clamp(1.2 + this.player.pos.y / (0.5 + this.player.size * 0.4), 0, 1) * 0.92]
        : this.player && this.player.mode === 'land' && this.player.pos.z < 13 && surfaceHeight(this.player.pos.x, this.player.pos.z, this.time) > this.player.pos.y - this.player.size * 0.05 ? [this.player.pos.x, this.player.pos.z, this.player.size * 1.15 + 0.22, 0.55 * clamp(this.player.amp ?? 0, 0, 1)] : null,
    });
  }

  applyTier(t) {
    // (the Low tier has no caustics map, and the procedural stand-in costs more than the whole reef: it has a still picture of the net, see causticNet)
    if (this.atmos) this.atmos.causticK = 1;
    this.tier = t;
    this.ocean.configure(t.cascades, t.fftN);
    this.caustics.configure(t);
    this.sunShadow.setTier(t, this.scene);
    this.terrain.setTier(t);
    if (this.debris) this.debris.setTier(t);
    if (this.seashells) this.seashells.setTier(t); // [shells]
    this.skyfx.setTier(t);
    U.uDetail.value = t.detail ? 1 : 0;
    this.water.setTier(t, this.ocean.C);
    this.post.setTier(t);
    // (one resolution per tier, never changed while she plays)
    this.applyScale();
    const now = document.getElementById('optQualityNow');
    if (now) now.textContent = this.quality.mode === 'auto' ? t.label : '';
  }

  // Debug helper: advance the simulation manually (used for automated checks while the page is hidden).
  step(seconds, dt = 1 / 60) {
    if (this.frozen) return this.time; // (between chapters the loop itself settles the world)
    const n = Math.round(seconds / dt);
    for (let i = 0; i < n; i++) { this.update(dt); this.input.endFrame(); }
    this.post.render(dt);
    return this.time;
  }

  update(dt) {
    this.time += dt;
    U.uTime.value = this.time;
    this.skyClock.update(dt);
    if (this.skyClock.on) { this.day = this.skyClock.day; U.uDay.value = this.day; }
    const P = this.player;
    // timers (game time)
    for (let i = this.timers.length - 1; i >= 0; i--) {
      const t = this.timers[i];
      t.t -= dt;
      if (t.t <= 0) { this.timers.splice(i, 1); t.resolve(); }
    }
    const [mdx, mdy] = this.input.consumeMouse();
    if (this.state === 'title' || this.state === 'loading') {
      this.updateTitle(dt); this.shellshop && this.shellshop.update(dt); this.begins.titleUpdate();
      P.syncModel(dt);
    } else if (this.state === 'play') {
      this.stats.playTime += dt;
      if (this.chapterIndex === 3 && (this.keepT = (this.keepT ?? 20) - dt) <= 0) { this.keepT = 20; this.remember(); }
      if (P.control || this.lookFree) P.look(mdx, mdy);
      this.chapter && this.chapter.update(dt);
      this.guide.update(dt);
      this.sixpack.update(dt);
      P.update(dt, this.input);
      this.keepWhole(P);
      for (let i = 1; i < this.players.length; i++) this.players[i].update(dt);
      this.net.update(dt, P);
      this.coop.update(dt);
      this.sixpack.late(dt);
      if (this.hunt) this.hunt.update(dt);
    }
    if (this.keyLight) this.keyLight.intensity = this.state === 'title' ? (this.shellshop ? this.shellshop.lamp : 2.5) : 0;
    if (this.passage) this.passage.skyStep(dt);
    this.updateWorld(dt);
    if (this.state === 'play' && !this.frozen) { this.parts.each('update', dt); this.passage.update(dt); this.caught.update(dt); }
    this.rig.update(dt, P, this.time);
    // (the light, the haze and the sky were made for where the lens was a frame ago. When it has just gone through the skin of the sea that is the other
    // world: one frame of dry sand under water, one of green haze in the air. So once more, for the side it is on now)
    if ((this.camera.position.y < drawnSurface(this.camera.position.x, this.camera.position.z, this.time)) !== this.atmos.underwater) this.seeWorld(1e-4);
    if (this.play) this.play.late(); // [play]
    if (this.seashells) this.seashells.update(dt); // [shells]
    this.updateAudio(dt);
    this.hudTimer -= dt;
    if (this.hudTimer <= 0 && this.state === 'play') { this.hudTimer = 0.1; this.updateHUD(); }
    // [album] the field guide looks around a few times a second, and draws its plates while it is open
    if (this.album) this.album.update(dt);
    // [/album]
    this.begins.update(dt);
    if (this.state === 'play' && !this.frozen) this.parts.each('late', dt);
    if (this.today) this.today.update(dt); // [today] the garden is part of the reef, in an outing or in a life
  }

  // is there something to pick up beside her? (asked a few times a second: see TUNE.current.find)
  somethingNear(P) {
    this.nearT = (this.nearT ?? 0) - 1;
    if (this.nearT > 0) return this.nearIt;
    this.nearT = 8;
    const r2 = TUNE.current.find ** 2;
    this.nearIt = (this.sys.shells && this.shells.items.some((s) => !s.got && !s.land && s.pos.distanceToSquared(P.pos) < r2))
      || (this.sys.food && !!this.food.nearestOfTypes(P.pos, dietGuide(this.species, P.growth).full, TUNE.current.find * 0.6));
    return this.nearIt;
  }

  // One number that is not a number, anywhere in where she is or how she moves, spreads to the lens, the light and the whole picture and
  // never goes away again. Back to where she last was, standing still
  keepWhole(P) {
    const g = (this._good ||= { p: new THREE.Vector3(0, -4, -100), yaw: Math.PI });
    if (Number.isFinite(P.pos.x + P.pos.y + P.pos.z + P.vel.x + P.vel.y + P.vel.z + P.yaw + P.pitch + P.roll + P.aimYaw + P.aimPitch)) { g.p.copy(P.pos); g.yaw = P.yaw; return; }
    if (!this.saidWhole) { this.saidWhole = true; console.error('her place was lost', JSON.stringify([P.pos, P.vel, P.yaw, P.pitch, P.roll, P.aimYaw, P.aimPitch, P.mode, this.chapterIndex])); }
    P.pos.copy(g.p); P.prevPos.copy(g.p); P.vel.set(0, 0, 0); P.ext.set(0, 0, 0);
    P.yaw = P.aimYaw = g.yaw; P.pitch = P.aimPitch = P.roll = P.yawRate = P.pitchRate = 0;
    this.rig.snap(P);
  }

  // how the world looks from where the lens is
  seeWorld(dt) {
    const P = this.player, cam = this.camera;
    const time = this.time;
    const camPos = cam.position;
    const surfY = drawnSurface(camPos.x, camPos.z, time);
    this.sky.update(camPos);
    this.layerT = (this.layerT ?? 0) + 1;
    if (this.layerT % 30 === 0) { classifyLayers(this.scene, this.water.mesh); this.sunShadow.classify(this.scene); }
    const floraRange = camPos.y < 0.5 ? 140 : 70;
    this.reef.update(camPos, floraRange);
    this.kelp.update(camPos, floraRange);
    if (this.wreck) this.wreck.update(dt, camPos); // [wreck]
    const realSky = this.skyClock.on && this.skyfx.ready;
    this.skyfx.wet = U.uRain.value;
    if (realSky) this.skyfx.update(dt, this.skyClock.ms, camPos.y < surfY);
    // under the sea and away from the shore nothing that stands on the beach can be seen: do not draw it
    // (dune plants, driftwood, shells and houses are a million triangles on High)
    {
      const land = !(camPos.y < surfY - 0.4 && camPos.z < -45);
      // (and from far out at sea nothing lying on the sand can be made out: shells, wrack and driftwood are not
      // drawn at all from there. The island's own line of houses and palms stays on the horizon)
      const small = land && camPos.z > -240;
      if (land !== this.landShown || small !== this.smallShown) {
        this.landShown = land; this.smallShown = small;
        if (this.beach && this.beach.group) this.beach.group.visible = land;
        for (const g of [this.debris && this.debris.group, this.landmarks && this.landmarks.group]) if (g) g.visible = small;
      }
    }
    this.atmos.gloomTarget = camPos.y < -18 ? gloomAt(camPos.x, camPos.y, camPos.z) : 0;
    this.atmos.gloomTarget = Math.max(this.atmos.gloomTarget, this.reef.dusk(camPos, this.chapterIndex === 6)); // [reef] the hollow that glows on the way home
    if (this.jellyLamps) {
      const gl = this.atmos.gloom || 0, L = gl > 0.05 && this.jellies && this.jellies.lights ? this.jellies.lights(camPos, 2) : null;
      this.jellyLamps.forEach((lamp, i) => {
        const j = L && L[i];
        const want = j && j.power > 0 ? j.power * 13 * gl : 0;
        lamp.intensity += (want - lamp.intensity) * Math.min(1, dt * 4);
        if (j && j.power > 0) { lamp.position.lerp(j.pos, lamp.intensity < 0.05 ? 1 : Math.min(1, dt * 6)); lamp.color.copy(j.color); }
      });
    }
    const zi = this.atmos.update(dt, cam, surfY, this.day, P.size, this.skyClock.on ? this.skyClock.now : null, this.skyfx);
    // (the lamp at the lens is measured for the distance she is usually seen from: a wall that pushes the lens up to her pushes the lamp
    // back, or she burned white in every tight corner of the wreck)
    { const need = P.size * 3.3 + 1, d = camPos.distanceTo(P.pos); if (d < need) this.atmos.fill.position.addScaledVector(cam.getWorldDirection(_near), d - need); }
    this.zone = zi;
    this.deep.update(dt, time); // [deep] (after the atmosphere: down there it has its own light)
    const under = this.atmos.underwater;
    // the shadow box follows her, a little ahead toward where the camera looks
    const fwd = this._fwd || (this._fwd = new THREE.Vector3());
    cam.getWorldDirection(fwd);
    const rad = P.mode === 'swim' || P.mode === 'air' ? clamp(4 + P.size * 16, 5, 28) : clamp(P.size * 14, 4.5, 24);
    this.sunShadow.update(fwd.multiplyScalar(rad * 0.35).add(P.pos), rad, this.atmos.lightDir, under, Math.max(0, -camPos.y));
    // the live sky draws itself; the old dome only shows the baked cube on the Low tier (and in debug day mode)
    this.sky.mesh.visible = !under && !(realSky && this.skyfx.live);
    if (!realSky) { this.skyfx.sky.visible = this.skyfx.moonGlow.visible = false; if (this.skyfx.moon) this.skyfx.moon.visible = false; if (this.skyfx.stars) this.skyfx.stars.visible = this.skyfx.way.visible = false; }
    this.post.setSky(!under && realSky, this.skyfx.live);
    // the displaced sand patch follows whoever the camera is with, while they are on the beach
    const onBeach = (P.mode === 'land' || P.mode === 'locked' || this.state === 'title') && camPos.y > -0.5 && camPos.z > -6 && !this.rig.noClip;
    this.terrain.updatePatch(onBeach, onBeach ? this.rig.look : camPos, P.size);
    // things on the sand are scaled to her: world units per real meter (a hatchling is 5 cm, an adult about 1 m)
    this.debris.group.visible = camPos.z > -30;
    if (onBeach) { this.debris.setScale(P.size / lerp(0.05, 1.0, Math.pow(P.growth, 0.85))); this.debris.update(this.rig.look, this.frozen); }
    const deepK = this.atmos.deepK, snowCol = this.atmos.fog.color.clone().multiplyScalar(2.2).addScalar(0.12);
    this.snow.update(cam, under, snowCol, lerp((1 - this.day) * 0.6, 1, deepK), P.size);
    const depth = Math.max(0, -camPos.y);
    const warm = U.uWarm.value;
    const rays = under ? (this.day + warm * 0.9) * Math.exp(-depth / 45) * (zi === 2 ? 1.1 : 1 - deepK) * 0.5 + this.godrayBoost * 0.5 + this.atmos.dawnSea * (this.atmos.noShafts ? 0.3 : 0.62) : 0;
    // volumetric shafts (Medium and High) replace the geometric god rays
    const sh = this.post.shafts;
    sh.active = under && sh.enabled; this.atmos.noShafts = !sh.enabled;
    if (sh.active) {
      const u = sh.uniforms;
      u.uCamPos.value.copy(camPos);
      u.uSurfY.value = surfY;
      u.uHasCaus.value = this.caustics.mode ? 1 : 0;
      u.uCaus.value = this.caustics.texture;
      // (what a film takes from them grows less over the deep as they do, and never goes below nothing: there a fifth of them is left, the full
      // amount was more than that, and what is drawn over the sea was then taken out of it. That was a violet and blood red sea with a black sun)
      const boost = this.godrayBoost * 0.4, sunK = Math.max(0, this.day + warm * 0.6 + Math.min(0, boost)) * lerp(1, 0.2, deepK) + Math.max(0, boost) + this.atmos.dawnSea * 0.75;
      // shallow water is already bright with sand and caustics; ease the shafts off there
      u.uColor.value.copy(U.uSunColor.value).multiplyScalar(0.34 * sunK * lerp(0.55, 1, smoothstep(2, 9, depth)));
      // (no sun haze drawn across the ship's dark rooms: her own shafts do that work where the light really enters)
      if (this.wreck && this.wreck.ready) u.uColor.value.multiplyScalar(1 - 0.95 * (this.wreck.darkness || 0));
    }
    this.godrays.update(cam, sh.active ? 0 : rays * lerp(1, 0.55, smoothstep(2.5, 6, depth)), U.uSunColor.value.clone().lerp(this.atmos.fog.color, 0.3 - warm * 0.2).multiplyScalar(0.8 + warm * 0.5).multiply(_rayTint.setRGB(lerp(1, 0.12, smoothstep(3, 14, depth)), 1, lerp(1, 1.5, smoothstep(3, 14, depth)))), P.size, under ? Math.max(0.8, -groundHeight(camPos.x, camPos.z)) : 99);
    const lost = this.caught.on ? this.caught.me : null, onLand = P.mode === 'land' || (P.mode === 'locked' && !(lost && !lost.land)); // (she is held still for the moment she is caught, in the sea too)
    this.post.update(dt, time, this.atmos.grade, lost ? lost.sharp : P.pos, onLand ? lerp(60, 29, clamp(1 - (P.size - 0.34) / 1.2, 0, 1)) : P.size * 12 + 14, under ? 0.72 : Math.max(lerp(0.72, 1.15, this.day), this.atmos.real ? 0.72 + 0.9 * (this.atmos.grade.discs || 0) : 0), !under && this.atmos.real ? this.skyfx.wb : null);
    // on the sand the lens is a macro lens at a hatchling's eye level: the far beach falls softly out of focus
    const small = clamp(1 - (P.size - 0.34) / 1.2, 0, 1);
    // (at night and with the sun on the horizon the lens stops down: the moon and the sun stay discs, the stars points)
    // (looking out over the sea from the surface there is nothing near to set apart: a wide lens holds the boats and
    // the clouds in focus. The soft far field belongs to the macro view on the sand and to the water column)
    this.post.dof.bokehScale = this.rig.noClip ? 0 : onLand ? (1.2 + 3.0 * small) * (1 - 0.8 * Math.max(this.atmos.night || 0, this.atmos.grade.gold || 0)) : this.atmos.underwater ? 1.0 : 0.3;
    this.post.ao.radius = clamp(P.size * 0.55, 0.14, 1.4);
    return zi;
  }

  updateWorld(dt) {
    const zi = this.seeWorld(dt), P = this.player, cam = this.camera, time = this.time, camPos = cam.position;
    const underPlayer = P.mode === 'swim';
    // creatures
    const threats = [{ pos: P.pos, r: 2.5 + P.size * 3 }];
    for (const s of this.sharks) if (s.pos.distanceToSquared(camPos) < 80 * 80) threats.push({ pos: s.pos, r: 8 });
    this.fish.update(dt, time, camPos, threats);
    this.jellies.update(dt, time, camPos, underPlayer ? P.pos : null); // [drift]
    this.whale.update(dt);
    if (this.state === 'play' && underPlayer) {
      this.whaleT -= dt;
      if (this.whaleT <= 0 && this.whale.pos.distanceTo(P.pos) < 200) { this.whaleT = 22; this.audio.whale(); }
    }
    const dd = this.dolphins.update(dt, time, P, this.state === 'play' && underPlayer && [3, 4, 6, TODAY /* [today] */].includes(this.chapterIndex));
    if (dd < 70) {
      this.dolphinT = (this.dolphinT ?? 0) - dt;
      if (this.dolphinT <= 0) { this.dolphinT = rand(3, 6); this.audio.dolphin(clamp(1.3 - dd / 70, 0.3, 1)); }
      if (!this.sawDolphins && dd < 50 && !this.ui.hush && !this.ui.calm) { this.sawDolphins = true; this.ui.toast('Bottlenose dolphins, like the resident pod of Sarasota Bay', 'gold'); }
    }
    const active = this.state === 'play' && P.alive && P.control;
    // food
    if (this.sys.food !== this.food.visible) this.food.setVisible(this.sys.food);
    if (this.sys.food) {
      const diet = dietGuide(this.species, P.growth).full;
      this.foodTimer = (this.foodTimer ?? 0) - dt;
      if (this.foodTimer <= 0 && (this.chapterIndex === 3 || this.chapterIndex === 6) && underPlayer && this.state === 'play') {
        this.foodTimer = 0.6;
        const zid = ['reef', 'reef', 'kelp', 'open', 'deep'][zoneIndexAt(P.pos.z, P.pos.y)];
        this.food.ensureNear(P, diet, zid, this.chapterIndex === 3 ? 9 : 4);
      }
      const it = this.food.update(dt, time, P, active && underPlayer, diet);
      if (it) this.handleEat(it);
      if (this.food.metJelly && !this.toldJelly && active && !this.ui.hush && !this.ui.calm) { this.toldJelly = true; this.ui.toast(this.species.id === 'leatherback' ? 'Golden jellyfish are her favorite meal. The clear ones only drift by' : 'Golden jellyfish are a small snack. The clear ones only drift by', 'gold'); }
    }
    const tv = this.sys.shells;
    this.shells.setVisible(tv === 'land' || tv === 'both', tv === 'sea' || tv === 'both');
    if (this.sys.shells && active) {
      const s = this.shells.update(time, P);
      if (s) {
        this.audio.pickup();
        this.ui.toast(s.kind === 'tooth' ? `Fossil shark tooth  ·  ${this.found('tooth')}` : `Sea glass  ·  ${this.found('glass')}`, 'gold');
        P.health = P.maxHealth;
        this.particles.glow.burst(s.pos, 14, 1.5, 0.8, 0.05 + P.size * 0.02, new THREE.Color(1, 0.9, 0.6));
      }
    }
    this.currents.setVisible(this.sys.currents);
    if (this.sys.currents) {
      const f = this._cf || (this._cf = new THREE.Vector3());
      const inside = this.currents.update(dt, P, f, this.chapterIndex === 6, this.somethingNear(P));
      if (underPlayer) P.ext.add(f);
      if (inside && underPlayer) {
        if (!this.inCurrent && !this.ui.calm && this.time - (this.rodeAt ?? -99) > 12) { this.ui.toast('Riding the current', 'good'); this.audio.swell(); this.audio.dash(); }
      }
      if (inside && underPlayer) this.rodeAt = this.time;
      this.inCurrent = inside && underPlayer;
      P.inCurrent = this.inCurrent;
    } else P.inCurrent = false;
    // predators
    P.hidden = hiding(P, zi);
    this.sharkEye = null; let beast = null, bd = 1.6;
    for (const s of this.sharks) {
      if (s.pos.distanceToSquared(P.pos) > 260 * 260 && this.state === 'play' && !this.world.near(s.pos, 260)) continue; // [world] (or near her partner)
      const dmg = this.world.shark(s, dt, P, this.sys.sharks && active && underPlayer); // [world] alone: s.update(dt, P, active)
      if (dmg && this.rig.sees(P) && !(P.invuln <= 0 && this.parts.comb.shield('shark'))) { // (never a bite in a moment when she is not to be seen; and what she carries from the beach saves her from this too: play/beachcomb.js)
        P.hurt(dmg, s.pos, 'shark');
        this.ui.toast('Bitten!', 'bad'); if (this.coop.on) this.net.event('bitten', {});
        this.particles.bubbles.burst(P.pos, 20, 2, 1, 0.06 + P.size * 0.04);
      }
      this.sharkSays(s, active);
      // (the one nearest the lens, counted in its own lengths: the lens keeps out of its way)
      const d = s.pos.distanceTo(this.camera.position) / s.T.len; if (d < bd) { bd = d; beast = s; }
    }
    if (beast) {
      const B = (this._beast ||= {}); B.pos = beast.pos; B.yaw = beast.yaw; B.pitch = beast.pitch; B.speed = beast.speed; B.len = beast.T.len;
      B.at = this.sharkEye === beast || (beast.state === 'retreat' && beast.stateT < 2) ? 1 : 0; this.rig.beast = B;
    } else this.rig.beast = null;
    const a = this.anglers.update(dt, time, P); // [deep] (a click of teeth and a flash: it does not hurt)
    if (a) { this.particles.bubbles.burst(a.grp.position, 14, 1.4, 1.2, 0.07); this.deep.sound.click(); }

    // on dry sand each stroke of a front flipper flicks a little sand out behind it
    if (P.mode === 'land' && this.state === 'play' && (P.amp || 0) > 0.35 && P.pos.z > 11.5 && !P.digging) {
      const beat = Math.floor(P.stroke * 2);
      if (beat !== this.flickBeat) {
        this.flickBeat = beat;
        const f = P.forward(), sx = f.z, sz = -f.x, sd = beat % 2 ? 1 : -1, k = P.size;
        const dry = clamp((P.pos.z - 11.5) / 4, 0.3, 1);
        _flick.set(P.pos.x + sx * sd * k * 0.5 - f.x * k * 0.05, P.pos.y + k * 0.03, P.pos.z + sz * sd * k * 0.5 - f.z * k * 0.05);
        for (let n = Math.round(lerp(3, 7, clamp(k / 2, 0, 1)) * dry); n > 0; n--) {
          this.particles.sand.spawn(_flick.x + rand(-0.1, 0.1) * k, _flick.y, _flick.z + rand(-0.1, 0.1) * k,
            (-f.x * rand(0.5, 1.3) + sx * sd * rand(0.1, 0.6)) * (0.35 + k * 0.5), rand(0.5, 1.2) * (0.35 + k * 0.35), (-f.z * rand(0.5, 1.3) + sz * sd * rand(0.1, 0.6)) * (0.35 + k * 0.5),
            rand(0.3, 0.55), rand(0.012, 0.022) + k * 0.012);
        }
      }
    }
    // player trails: speed-line bubbles on fast dives, plankton glow in the dark, breath bubbles
    if (underPlayer && this.state === 'play') {
      const sp = P.vel.length();
      const f = P.forward();
      const side = new THREE.Vector3(f.z, 0, -f.x).normalize();
      // (a swimming turtle leaves no string of bubbles beside her: only the first beat of a dash tears a few loose,
      // and a current carries the odd one past. A steady trail read as beads glued to her flippers)
      const tear = P.dashT > 0 ? 0.5 : P.inCurrent ? 0.06 : 0;
      if (tear > 0 && Math.random() < tear) {
        for (let k = 0; k < 1; k++) {
          const s = k % 2 ? 1 : -1;
          const p = P.pos.clone().addScaledVector(side, s * P.size * rand(0.4, 0.7)).addScaledVector(f, -P.size * rand(0, 0.5));
          this.particles.bubbles.spawn(p.x, p.y, p.z, -f.x * sp * 0.3, -f.y * sp * 0.3, -f.z * sp * 0.3, rand(0.6, 1.2), rand(0.03, 0.06) + P.size * 0.02);
        }
      }
      const dark = zi === 4 || (this.day < 0.3 && !(this.today && this.today.inOuting)); // (on a night at sea the water glows only on the rare nights it does)
      if (dark && sp > 0.8 && Math.random() < 0.9) {
        const p = P.pos.clone().addScaledVector(f, -P.size * 0.5).addScaledVector(side, rand(-1, 1) * P.size * 0.6);
        this.particles.glow.spawn(p.x, p.y, p.z, rand(-0.2, 0.2), rand(-0.2, 0.2), rand(-0.2, 0.2), rand(1.5, 2.8), rand(0.04, 0.08) + P.size * 0.02, new THREE.Color(0.25, 1.4, 1.8));
      }
      this.breathBubbleT -= dt;
      if (this.breathBubbleT <= 0 && !P.atSurface) {
        this.breathBubbleT = rand(2.5, 5);
        this.particles.bubbles.burst(P.mouth, 3, 0.4, 3, 0.03 + P.size * 0.015, null, 0.5);
      }
    }
    const surfAt = (x, z) => surfaceHeight(x, z, time);
    // (sand thrown up on the beach is lit like the beach: at its own color it glowed in the half light)
    { const A = this.atmos, L = this.particles.sand.lit; if (P.mode === 'land') L.copy(A.sun.color).multiplyScalar(A.sun.intensity * Math.max(0.25, U.uSunDir.value.y) / Math.PI).add(_lit.copy(A.hemi.color).multiplyScalar(A.hemi.intensity / Math.PI)).multiplyScalar(2.6); else L.setRGB(1, 1, 1); }
    { const d = U.uDay.value; this.particles.bubbles.lit.setRGB(0.2 + 0.8 * d, 0.26 + 0.74 * d, 0.34 + 0.66 * d); } // (a bubble has no light of its own: at noon's white they glowed in the night)
    for (const k in this.particles) this.particles[k].update(dt, surfAt);
    // siblings on the beach are dry and sandy, at sea they are wet and glossy
    TURTLE_WET.value += ((this.chapterIndex <= 1 || (this.chapterIndex === 7 && P.mode !== 'swim') ? 0.0 : 1) - TURTLE_WET.value) * Math.min(1, dt * 0.5);
    this.crowd.setWet(TURTLE_WET.value);
    this.crowd.farAt = this.tier.id === 'high' ? 14 : 9; // [life] beyond so many of its own lengths a grown turtle of the crowd is drawn in one light piece
    this.crowd.update(camPos, this.caught.me.lensOn || this.player, dt);
    // (a crab or a gull right in front of the lens is only legs or a wall of white: it is not drawn until it is clear)
    if (this.beachLife.group.visible) {
      const her = camPos.distanceTo(P.pos);
      for (const [list, reach] of [[this.beachLife.crabs, 1.1], [this.beachLife.gulls, 1.5]]) for (const c of list) {
        const d = c.node.position.distanceTo(camPos), near = d < reach && (reach > 1.2 || d < her * 0.8);
        if (near !== !!c.tooNear) { c.tooNear = near; c.node.traverse((o) => { if (o.isMesh) o.layers.mask = near ? 0 : 1; }); }
      }
    }
    // flipper tracks in the sand
    if (P.mode === 'land' && P.landSpeed > 0.15) {
      const k = Math.floor(P.stroke * 2);
      if (k !== this.lastPrint) { this.lastPrint = k; const sync = this.species.gaitSync; if (!sync || k % 2 === 0) this.tracks.step(P.pos, P.yaw, P.size, sync ? 0 : k % 2 ? 1 : -1); }
    }
    for (let i = 1; i < this.players.length; i++) {
      const q = this.players[i];
      if (q.mode !== 'land' || !q.visible) continue;
      const k = Math.floor(q.stroke * 2 + (q.strokeTurns || 0));
      if (q.stroke < (q.lastStrokeV ?? 0) - 0.5) q.strokeTurns = (q.strokeTurns || 0) + 2;
      q.lastStrokeV = q.stroke;
      if (k !== q.lastPrint && q.vel.lengthSq() > 0.02) { q.lastPrint = k; const sync = q.species.gaitSync; if (!sync || k % 2 === 0) this.tracks.step(q.pos, q.yaw, q.size, sync ? 0 : k % 2 ? 1 : -1); }
    }
    for (const a of this.crowd.agents) {
      if (!a.active || a.mode !== 'land' || a.state !== 'run') continue;
      const k = Math.floor(a.phase * 2);
      if (k !== a.data.print) { a.data.print = k; const sync = a.sp && a.sp.gaitSync; if (!sync || k % 2 === 0) this.tracks.step(a.pos, a.yaw, a.size, sync ? 0 : k % 2 ? 1 : -1); }
    }
    this.tracks.update(dt);
    // contact shadows
    const B = this.blobs;
    {
      const F = this.skyfx, low = !this.tier.shadow && this.atmos.real && !this.atmos.underwater && F.info.E > 0;
      const key = low ? lum3(F.keyIrr) * Math.max(0, F.keyW.y) : 0;
      B.begin(low ? this.atmos.lightDir : null, low ? skylineLit(P.pos, F.keyW) * clamp(key / Math.max(key + F.skyIrr * 0.6, 1e-6), 0, 1) * smoothstep(0.9, 0.45, F.keyW.y) : 0);
      for (const q of this.players) if (q.visible && q.mode === 'land') B.cast(q.pos.x, q.pos.y, q.pos.z, q.size, 0.85);
      for (const a of this.crowd.agents) if (B.k && a.active && a.pos.distanceToSquared(camPos) < 24 * 24) B.cast(a.pos.x, a.pos.y, a.pos.z, a.size, 0.8);
    }
    for (const q of this.players) if (q.visible) B.add(q.pos.x, q.pos.y, q.pos.z, q.size * 0.95, q.size * 1.25, q.yaw, 0.55);
    for (const a of this.crowd.agents) if (a.active && a.pos.distanceToSquared(camPos) < 90 * 90) B.add(a.pos.x, a.pos.y, a.pos.z, a.size * 0.95, a.size * 1.25, a.yaw, 0.5);
    for (const e of this.eggs.list) if (e.on && !e.deep) B.add(e.pos.x, e.pos.y - e.r, e.pos.z, e.r * 2.6, e.r * 2.6, 0, 0.45);
    B.end();
  }

  updateAudio(dt) {
    const camPos = this.camera.position;
    const under = this.atmos.underwater;
    const shoreD = Math.max(0, -camPos.z);
    const surf = Math.exp(-shoreD / 45) * (under ? 0.5 : 1);
    let mood = this.mood || 'night';
    if (this.chapterIndex === 3) mood = ['reef', 'reef', 'kelp', 'open', 'deep'][this.zone ?? 1];
    if (this.state === 'title') mood = 'night';
    const intensity = this.chapterIndex === 4 || this.chapterIndex === 5 ? this.audio.intensity : this.state === 'play' ? 0.4 : 0.3;
    this.audio.update(dt, {
      under, surf, wind: under ? 0 : 1 - this.day * 0.5, depth: Math.max(0, -camPos.y),
      engine: this.engineLevel, enginePitch: this.enginePitch, mood, intensity, ...this.waterPast(under),
    });
    // low air heartbeat
    const P = this.player;
    if (this.state === 'play' && P.mode === 'swim' && P.breath < 0.25) {
      this.hbT = (this.hbT ?? 0) - dt;
      if (this.hbT <= 0) { this.hbT = 1.1; this.audio.heartbeat(); }
    }
  }

  // how fast the water goes past her: a share of her own top speed, and how hard she is turning
  waterPast(under) {
    const P = this.player, w = (this._past ||= { rush: 0, bank: 0 });
    const on = under && this.state === 'play' && P.mode === 'swim' && !(this.photo && this.photo.on) && !this.paused;
    const v = on ? P.vel.length() / P.maxSpeed : 0;
    w.rush = v; w.bank = on ? clamp((Math.abs(P.yawRate) - 0.9) / 1.4, 0, 1) * clamp(v * 1.4 - 0.4, 0, 1) : 0;
    return w;
  }

  updateHUD() {
    const P = this.player, ui = this.ui, F = this.hudFlags;
    const swim = P.mode === 'swim' || P.mode === 'air';
    if (F.meters === 'stamina') ui.meters(0, 0, P.stamina, false, false, true);
    else if (F.meters) ui.meters(P.health / P.maxHealth, P.breath, 1 - P.dashCD / 2.3, true, swim, swim);
    else ui.meters(0, 0, 0, false, false, false);
    // the shark that is after her: a fin where it comes from, while it is out of the picture
    { const s = this.state === 'play' && !(this.play && this.play.on) && P.alive ? this.sharkEye : null; let E = this.finTag;
      if (s && !E) { E = this.finTag = document.createElement('div'); E.className = 'fin-tag'; E.innerHTML = '<svg viewBox="0 0 34 26" aria-hidden="true"><path d="M4 23C13 22 17 9 27 3c-2 8 0 15 5 20z" fill="currentColor"/></svg>'; document.body.appendChild(E); }
      if (E) { E.classList.toggle('on', !!s); if (s) { const at = edgePlace(this.camera, s.pos, s.T.len * 0.18, (this.finAt ||= {})); E.classList.toggle('rush', s.state === 'charge' || (!!s.script && s.fury >= 0.7)); E.style.transform = `translate(${at.x.toFixed(1)}px, ${at.y.toFixed(1)}px) translate(-50%, -100%)`; } } }
    ui.growth(P.growth, stageName(P.growth), F.growth, this.chapter && this.chapter.ring);
    ui.diet(this.species, P.growth, F.diet);
    ui.lowAir(swim && P.breath < 0.3 ? (0.3 - P.breath) * 2.5 : 0);
    if (swim && P.breath < 0.3 && P.breath > 0) ui.prompt(P.entangled ? 'Tap Space to break free' : 'Low on air. Surface to breathe');
    else if (!P.entangled && ui.promptText && ui.promptText.startsWith('Low on air')) ui.prompt('');
    if (P.mode === 'land' || this.chapterIndex <= 1 || this.chapterIndex === 7) ui.setZone('Casey Key Beach');
    else {
      const zi = zoneIndexAt(P.pos.z, P.pos.y);
      ui.setZone(`${ZONES[zi].name}  ·  ${Math.round(Math.max(0, -P.pos.y) * 0.9)} m`);
    }
    // (one line, one owner: on the run it is her siblings, and the tally of finds waits until there is something in it. The
    // two used to write over each other several times a second)
    const teeth = this.found('tooth'), glass = this.found('glass');
    if (this.chapterIndex !== 1) ui.setShells(this.sys.shells && teeth + glass > 0 ? `Shark teeth ${teeth}  ·  Sea glass ${glass}` : '');
  }
}

const game = new Game();
window.game = game;
if (params.has('nolock')) import('./core/bench.js').then((b) => { window.bench = b; });
game.init().catch((e) => {
  console.error(e);
  game.ui.fatal('Something went wrong while loading. Please reload the page. If it keeps happening, try a current version of Chrome, Edge, Firefox or Safari on a computer.');
});

export { lerp, smoothstep };
