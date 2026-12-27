// The fish of the Gulf off Casey Key: schools, loners, rays, and the sharks that never bother a turtle.
// Every animal is a row in its group's array (position, heading, speed and a few habits) and is drawn
// through one InstancedMesh per species (sealife.js). A fish only ever moves along its own nose, turning
// toward where it wants to go, so nothing slides sideways or backs up; only fish that hang in one place
// (grunts under a ledge, a watching barracuda) may drift a little, the way they scull with their fins.
import * as THREE from 'three';
import { U } from '../core/shared.js';
import { groundHeight, siteMask, WRECK_SITE } from '../world/terrain.js';
import { resolve as resolveCollider } from '../world/colliders.js';
import { mulberry32, clamp, lerp, smoothstep } from '../core/util.js';
import { BRAINS, watchTurtles, resetWatchedTurtles, populateReefLife } from './reef-life.js';
import { M, speciesOf, loadSeaKit, SwimBatch, writeSwimmer, seabedY } from './sealife.js';

// One fish = one row of STRIDE floats.
const P = 0, H = 3, SPD = 6, D = 7, DS = 10, PH = 11, AMP = 12, BEND = 13, ROLL = 14, SIZE = 15, SEED = 16, FEAR = 17,
  FLOOR = 18, DR = 19, AUX = 22, AUX2 = 23, SO = 24, ARCH = 27, FLASH = 28, STRIDE = 29;
const TAU = Math.PI * 2;

// Pure deterministic integer hash -> [0, 1) so school routes, flicks, darts, and alarms never drift or call Math.random().
function detHash(n, salt = 0) {
  let h = (Math.imul(n | 0, 374761393) + Math.imul(salt | 0, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

// How each kind of group holds together. Lengths are in body lengths.
//   sep: the closest a neighbour may come, nb: how far they watch each other
//   wSep, wAli, wCoh: push apart, turn with the neighbours, close up
//   field: what the group does as a whole (0 nothing, 1 travel with the school's middle, 2 mill around it, 3 hold a facing)
//   shape: [across, up] as shares of the radius; loose: how much of that they fill before the edge pulls them back
//   pace: share of cruise speed; roam: how far the middle wanders from home (units); wander: restlessness
//   hold: they hang in place and only drift; dart: seconds between small moves; flick: seconds between rolls that flash
const school = { sep: 1.0, nb: 3.0, wSep: 1.6, wAli: 0.9, wCoh: 0.35, wLeash: 1.6, wSlot: 0.4, field: 1, wField: 0.7, shape: [1, 0.45], loose: 0.6, pace: 1, roam: 18, wander: 0.25, maxPitch: 0.32, route: 'roam' };
const hover = { ...school, sep: 1.1, nb: 2.5, wSep: 1.2, wAli: 0.3, wCoh: 0, field: 3, wField: 1.0, hold: true, pace: 0.9, roam: 0, wander: 0.12, dart: 14, route: 'fixed' };
const BEHAVE = {
  school,
  band: { ...school, shape: [1, 0.3], roam: 55, wander: 0.35 },
  curious: { ...school, roam: 14, route: 'follow' },
  pack: { ...school, sep: 1.5, nb: 4, wSep: 2.2, wCoh: 0.25, roam: 80, shape: [1, 0.3], loose: 0.85 },
  patrol: { ...school, sep: 1.45, nb: 3.6, wSep: 1.9, wAli: 1.05, wCoh: 0.38, wLeash: 1.9, wSlot: 0.35, field: 1, wField: 0.85, shape: [1, 0.32], loose: 0.72, pace: 0.92, roam: 9, wander: 0.16, flick: 16, maxPitch: 0.28, route: 'patrol' },
  circle: { ...school, sep: 1.1, wAli: 0.6, wCoh: 0.2, wSlot: 0, field: 2, wField: 0.9, ring: 0.7, shape: [1, 0.4], loose: 0.85, pace: 0.8, roam: 5, wander: 0.15 },
  wheel: { ...school, sep: 1.3, nb: 4, wAli: 0.6, wCoh: 0.25, wSlot: 0, field: 2, wField: 0.9, ring: 0.9, shape: [1, 0.2], loose: 0.97, pace: 0.9, roam: 4, wander: 0.1 },
  ball: { ...school, sep: 0.8, nb: 2.6, wSep: 1.8, wAli: 1.0, wCoh: 0.6, wLeash: 4, wSlot: 0, field: 2, wField: 0.8, shape: [1, 0.8], loose: 0.4, pace: 0.9, roam: 10, wander: 0.25, pulse: 0.16, flick: 9, tilt: 0.9, maxPitch: 0.7 },
  swarm: { ...school, sep: 1.0, nb: 2.5, wSep: 1.4, wAli: 0.25, wCoh: 0.2, wSlot: 0, field: 0, shape: [1, 0.6], pace: 0.45, roam: 4, wander: 0.9 },
  hover,
  ledge: { ...hover, shape: [1, 0.35], dart: 26 },
  watch: { ...hover, watch: true, dart: 0, wander: 0.05 },
  lurk: { ...hover, dart: 0, wander: 0.05, sway: 0.5 },
  graze: { ...school, sep: 2.0, nb: 4, wSep: 2.2, wAli: 0.4, wCoh: 0.2, roam: 12, pace: 0.7, wander: 0.3, loose: 0.85, route: 'hop' },
  glide: { ...school, roam: 0, wander: 0.05, route: 'loop' },
  // the big ones: hundreds that travel as one body, turn as one (a wave of turning runs from the first fish to the last, and every flank
  // it passes catches the sun) and open around the turtle like a curtain
  river: { ...school, sep: 0.95, nb: 3.0, wSep: 1.9, wAli: 1.5, wCoh: 0.25, wLeash: 2.2, wSlot: 0.55, wField: 1.1, shape: [1, 0.42], loose: 0.8, pace: 1.35, roam: 34, wander: 0.08, maxPitch: 0.4, grand: true },
  rest: { ...school, custom: 'rest', route: 'fixed' },
  den: { ...school, custom: 'den', route: 'fixed' },
};
// (fish that think for themselves, a few at a time: reef-life.js)
for (const id of Object.keys(BRAINS)) BEHAVE[id] = { ...school, custom: id, route: 'fixed', maxPitch: 1.0 };
const DEFAULT = {
  sergeant_major: 'hover', yellowtail_snapper: 'curious', french_grunt: 'ledge', blue_tang: 'band', stoplight_parrotfish: 'graze',
  queen_angelfish: 'graze', spadefish: 'circle', lookdown: 'school', pinfish: 'hover', sardine: 'ball', lanternfish: 'swarm',
  barracuda: 'watch', tarpon: 'pack', snook: 'patrol', goliath_grouper: 'lurk', mahi: 'pack', green_moray: 'den',
  southern_stingray: 'rest', cownose: 'pack', manta: 'glide', nurse: 'rest', whale_shark: 'glide',
};
// species that flash now and then whatever they are doing
const FLICK = { lookdown: 13, tarpon: 20, sardine: 8, snook: 16, yellowtail_snapper: 19, spadefish: 18, pinfish: 16, french_grunt: 23 };
// A wave of turning (or of alarm) through a school, in units a second, and how long one fish takes to roll through its flash
const WAVE = { turn: 9, alarm: 15, roll: 0.64, again: 2.4 };

// scratch for the neighbour search (one school at a time)
const HASH_N = 1024, HASH_MASK = HASH_N - 1;
const _head = new Int32Array(HASH_N);
let _next = new Int32Array(512), _cx = new Int32Array(512), _cy = new Int32Array(512), _cz = new Int32Array(512);
const GN = 7; // ground cache nodes per side
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _sph = new THREE.Sphere(), _frustum = new THREE.Frustum(), _pm = new THREE.Matrix4();
const _hit = new THREE.Vector3();
const _col = new THREE.Color(), _sand = new THREE.Color(0x8a7a5a);

function makeThreatSlot() {
  return { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, spd: 0, dx: 0, dy: 0, dz: 1, r: 0, reach: 0, reach2: 0, bumpR: 0, bumpR2: 0, scare: 1, turtle: false, room: 0 };
}

// A room for fish to stay inside: half sizes along its own axes. Give `matrix` (the ship's world matrix)
// for a room that leans with a listing hull, or just `yaw`.
const _rot = new THREE.Matrix4(), _eu = new THREE.Euler();
function makeBox(b) {
  if (b.matrix) _rot.extractRotation(b.matrix); else _rot.makeRotationFromEuler(_eu.set(0, b.yaw || 0, -(b.list || 0), 'YXZ'));
  const e = _rot.elements;
  return { hx: b.size.x * 0.5, hy: b.size.y * 0.5, hz: b.size.z * 0.5, Xx: e[0], Xy: e[1], Xz: e[2], Yx: e[4], Yy: e[5], Yz: e[6], Zx: e[8], Zy: e[9], Zz: e[10] };
}

let active = null;
// Module-level doors for whoever dresses the wreck: they reach the game's one FishSchools.
export function addSchool(opts) { return active ? active.addSchool(opts) : null; }
export function populateWreck(rooms, opts) { return active ? active.populateWreck(rooms, opts) : []; }

class School {
  constructor(owner, id) { this.owner = owner; this.id = id; }
  remove() { this.owner.removeSchool(this); }
}

export class FishSchools {
  constructor(scene) {
    this.scene = scene;
    this.schools = [];
    this.batches = new Map();
    this.pending = [];
    this.kit = null;
    this.frame = 0;
    this.nextId = 0;
    this.density = 1;
    this.unitScale = 1; // multiplier on M (2.1 world units/m); 1 in main game, 6.8/2.1 when testing 6.8 scale
    this.seed = 1;
    this.game = null;
    this.prev = new WeakMap();
    this._threatPool = Array.from({ length: 16 }, makeThreatSlot);
    this._seenPos = [];
    this.threats = [];
    this.wreck = [];
    this.reef = null;
    this._lastTime = -999;
    this.stats = { fish: 0, drawn: 0, awake: 0 };
    active = this;
  }

  // Optional world-units-per-meter override (defaults to sealife M = 2.1 in the main game; supports 6.8 and 2.1 in standalone demos).
  setScale(unitsPerMeter = M) {
    const next = Math.max(0.1, (unitsPerMeter || M) / M);
    const ratio = next / this.unitScale;
    this.unitScale = next;
    if (Math.abs(ratio - 1) < 1e-5) return;
    for (const s of this.schools) {
      if (!s.f) continue;
      s.bl = s.sp.bl * M * this.unitScale * s.scale;
      s.cruise = s.sp.cruise * s.bl * s.B.pace;
      s.grid = null;
    }
  }

  // tier: 'low' | 'medium' | 'high' or { id: 'low' | 'medium' | 'high' }; seed: world seed; game: optional world context
  async load(tier, seed = 1, game = null) {
    const tid = typeof tier === 'string' ? tier : (tier && tier.id) || 'high';
    const tierObj = typeof tier === 'object' && tier ? tier : { id: tid };
    if (this.batches.size) {
      for (const b of this.batches.values()) b.dispose();
      this.batches.clear();
      this.schools.length = 0;
      this.wreck.length = 0;
      this.wreckSeen = false;
      this.nextId = 0;
    }
    this.game = game;
    this.seed = seed >>> 0;
    if (game && typeof game.worldScale === 'number') this.unitScale = Math.max(0.1, game.worldScale / M);
    this.density = tid === 'high' ? 1 : tid === 'medium' ? 0.6 : 0.3;
    let rawKit;
    try { rawKit = await loadSeaKit(tierObj); } catch (e) { console.warn('sea life models did not load', e); return false; }
    // Shallow tier view over shared GLB geometries/textures so live setTier('low'|'high') switches LOD and shaders cleanly
    this.kit = rawKit.low === (tid === 'low') && rawKit.plain === (tid !== 'high')
      ? rawKit
      : { geo: rawKit.geo, mat: rawKit.mat, low: tid === 'low', plain: tid !== 'high' };
    const rf = game && game.reef;
    this.reef = rf && rf.ready && typeof rf.rockY === 'function' && typeof rf.surface === 'function' ? rf : null;
    this.rnd = mulberry32(this.seed ^ 0x5ea11fe);
    this.taken = [];
    this._lastTime = -999;
    if (!game || !game.skipPopulate) this.populate();
    for (const o of this.pending.splice(0)) this._spawn(o);
    return true;
  }

  get count() { let n = 0; for (const s of this.schools) n += s.n; return n; }

  // ------------------------------------------------------------------ adding and removing
  addSchool(o) {
    const sp = speciesOf(o.kind);
    if (!sp) { console.warn('no such sea animal: ' + o.kind); return null; }
    const s = new School(this, this.nextId++);
    s.sp = sp;
    s.kind = sp.id;
    s.beh = BEHAVE[o.behaviour] ? o.behaviour : DEFAULT[sp.id] || 'school';
    s.B = BEHAVE[s.beh];
    s.n = Math.max(1, Math.round(o.count ?? 1));
    s.center = (o.center || new THREE.Vector3()).clone();
    s.radius = o.radius ?? 5;
    s.opts = o;
    s.f = null;
    this.schools.push(s);
    if (this.kit) this._spawn(s); else this.pending.push(s);
    return s;
  }

  removeSchool(s) {
    const i = this.schools.indexOf(s);
    if (i >= 0) this.schools.splice(i, 1);
    const j = this.pending.indexOf(s);
    if (j >= 0) this.pending.splice(j, 1);
    const b = this.batches.get(s.kind);
    if (b && s.f) b.total -= s.n;
  }

  _spawn(s) {
    const o = s.opts, sp = s.sp, B = s.B;
    if (!this.kit.geo[sp.mesh]) return;
    s.seed0 = (((o.seed ?? this.seed) ^ (s.id * 7919 + 13)) >>> 0);
    const rnd = (s.rnd = mulberry32(s.seed0));
    s.isFish = sp.mesh.startsWith('fish_') && sp.mode === 0;
    s.scale = o.scale ?? 1;
    s.bl = sp.bl * M * this.unitScale * s.scale;
    s.cruise = sp.cruise * s.bl * B.pace;
    s.anchor = s.center.clone();
    s.last = s.center.clone();
    s.fromWp = s.center.clone();
    s.target = s.center.clone();
    s.centroid = s.center.clone();
    s.bottom = o.bottom || null;
    const d = o.depth || [s.center.y - s.radius * B.shape[1], s.center.y + s.radius * B.shape[1]];
    let y0 = Math.min(d[0], d[1]), y1 = Math.max(d[0], d[1]);
    if (y1 > 0.01) { const t = -y1; y1 = -y0; y0 = t; }
    s.yMin = y0; s.yMax = Math.min(y1, -0.3);
    s.roam = o.roam ?? B.roam;
    s.route = o.loop ? 'loop' : o.box ? 'fixed' : o.route || B.route;
    s.loop = o.loop ? { ...o.loop, a0: o.loop.a || 0 } : null;
    if (s.loop && !s.loop.w) s.loop.w = s.cruise * 0.9 / Math.max(s.loop.rx, s.loop.rz);
    s.site = !!o.site || !!o.box;
    s.visit = o.visit || null; s.visitT = 0; s.visitCyc = 0;
    s.box = o.box ? makeBox(o.box) : null;
    s.shade = o.shade ?? 1;
    s.spin = rnd() < 0.5 ? -1 : 1;
    s.ph = rnd() * 100;
    const fa = (s.fa = o.face ?? rnd() * TAU);
    s.face = new THREE.Vector3(Math.sin(fa), 0, Math.cos(fa));
    s.dir = s.face.clone();
    s._waveObj = { t: -99, x: 0, y: 0, z: 0, nx: 0, nz: 0, ox: 0, oy: 0, oz: 0, sp: WAVE.turn, side: 1, k: 1, ring: false };
    s.wave = null; s.waveAt = -9; s.alarmN = 0;
    s.legDur = B.grand ? 8.5 : Math.max(7.5, (s.roam || 10) / Math.max(0.35, s.cruise) + 6.5);
    s.cyc = -999999; s.patrolTurn = 0;
    s.wait = 0; s.pause = 0; s.fear = 0; s.ext = s.radius; s.speed = 0;
    s.grid = null; s.clear = false; s.asleep = false; s.tick = 0;
    s.th = [];
    s.code = B.custom === 'rest' ? 1 : B.custom === 'den' ? 2 : BRAINS[B.custom] ? 3 : 0;
    s.flick = B.flick || FLICK[sp.id] || 0;
    const n = s.n, f = (s.f = new Float32Array(n * STRIDE));
    s.homeSlot = new Float32Array(n * 2);
    const Rh = s.radius * B.shape[0], Rv = s.radius * B.shape[1];
    for (let i = 0, k = 0; i < n; i++, k += STRIDE) {
      let ex, ey, ez;
      do { ex = rnd() * 2 - 1; ey = rnd() * 2 - 1; ez = rnd() * 2 - 1; } while (ex * ex + ey * ey + ez * ez > 1);
      let x, y, z;
      if (s.box) {
        const b = s.box, lx = ex * b.hx * 0.78, ly = ey * b.hy * 0.72, lz = ez * b.hz * 0.78;
        f[k + SO] = lx * b.Xx + ly * b.Yx + lz * b.Zx; f[k + SO + 1] = lx * b.Xy + ly * b.Yy + lz * b.Zy; f[k + SO + 2] = lx * b.Xz + ly * b.Yz + lz * b.Zz;
        x = s.center.x + f[k + SO]; y = s.center.y + f[k + SO + 1]; z = s.center.z + f[k + SO + 2];
      } else {
        x = s.center.x + ex * Rh; z = s.center.z + ez * Rh;
        f[k + SO] = ex * Rh; f[k + SO + 2] = ez * Rh;
        if (s.bottom) { f[k + SO + 1] = ey * 0.5 + 0.5; y = this._top(x, z) + lerp(s.bottom[0], s.bottom[1], f[k + SO + 1]); }
        else { f[k + SO + 1] = ey * Rv; y = clamp(s.center.y + ey * Rv, s.yMin, s.yMax); y = Math.max(y, this._top(x, z) + 0.3 + s.bl * 0.4); }
      }
      s.homeSlot[i * 2] = f[k + SO];
      s.homeSlot[i * 2 + 1] = f[k + SO + 2];
      f[k + P] = x; f[k + P + 1] = Math.min(y, -0.3); f[k + P + 2] = z;
      const a = fa + (rnd() - 0.5) * (B.hold ? 0.7 : 1.6);
      f[k + H] = Math.sin(a); f[k + H + 1] = 0; f[k + H + 2] = Math.cos(a);
      f[k + D] = f[k + H]; f[k + D + 2] = f[k + H + 2];
      f[k + SIZE] = (0.86 + 0.28 * rnd()) * (rnd() < 0.12 ? 0.8 : 1);
      f[k + SPD] = f[k + DS] = B.hold ? 0 : s.cruise * f[k + SIZE];
      f[k + PH] = rnd() * TAU; f[k + AMP] = 0.6; f[k + SEED] = rnd();
      f[k + FLOOR] = -1e9;
      f[k + AUX] = 0;
      f[k + AUX2] = 0;
    }
    if (s.code === 1) this._layDown(s);
    if (s.code === 2) this._digIn(s);
    s.initF = f.slice();
    s.initCenter = s.center.clone();
    if (s.code === 3) {
      s.rnd = mulberry32(s.seed0 ^ 0x9e3779b9);
      s.brain = BRAINS[B.custom](this, s);
    }
    let b = this.batches.get(s.kind);
    if (!b) { b = new SwimBatch(this.scene, this.kit, sp, n); b.total = 0; this.batches.set(s.kind, b); }
    b.total += n;
    b.grow(b.total);
    s.batch = b;
  }

  // Deterministic reset to t = 0 initial state for repeatable time-seeking in standalone harnesses.
  resetState() {
    this.frame = 0;
    this.tickN = 0;
    this._lastTime = -999;
    this.prev = new WeakMap();
    resetWatchedTurtles();
    for (const s of this.schools) {
      if (!s.f || !s.initF) continue;
      s.f.set(s.initF);
      s.center.copy(s.initCenter);
      s.anchor.copy(s.initCenter);
      s.last.copy(s.initCenter);
      s.fromWp.copy(s.initCenter);
      s.target.copy(s.initCenter);
      s.centroid.copy(s.initCenter);
      s.face.set(Math.sin(s.fa), 0, Math.cos(s.fa));
      s.dir.copy(s.face);
      s.wave = null; s.waveAt = -9; s.alarmN = 0;
      s.cyc = -999999; s.patrolTurn = 0;
      s.wait = 0; s.pause = 0; s.fear = 0; s.ext = s.radius; s.speed = 0;
      s.grid = null; s.clear = false; s.asleep = false; s.tick = 0; s.slice = 0;
      if (s.code === 3) {
        s.rnd = mulberry32(s.seed0 ^ 0x9e3779b9);
        s.brain = BRAINS[s.B.custom](this, s);
      }
    }
  }

  syncBatches(camPos) {
    if (!this.kit) return;
    for (const b of this.batches.values()) b.begin(camPos);
    let drawn = 0;
    for (const s of this.schools) {
      if (!s.f) continue;
      this._write(s);
      drawn += s.n;
    }
    for (const b of this.batches.values()) b.end();
    this.stats.awake = this.schools.length;
    this.stats.drawn = drawn;
    this.stats.fish = this.count;
  }

  // ------------------------------------------------------------------ who lives where
  _top(x, z) {
    const r = this.reef;
    if (!r) return seabedY(x, z);
    const g = r.surface(x, z), k = r.rockY(x, z);
    return k > g ? k : g;
  }
  _under(x, z) {
    const w = this.reef && this.reef.places && this.reef.places.window;
    return w && Math.abs(x - w.x) < 4.9 && Math.abs(z - w.z) < 7 ? this.reef.surface(x, z) : this._top(x, z);
  }
  _rock(x, z) {
    const r = this.reef;
    if (!r) return 0;
    const k = r.rockY(x, z);
    return k > -1e8 ? Math.max(0, k - r.surface(x, z)) : 0;
  }

  _spot(type, z0, z1, minD = 22, xr = 140) {
    const rnd = this.rnd, reef = this.reef;
    const forms = reef && reef.forms ? reef.forms.filter((F) => F.z > z0 - 6 && F.z < z1 + 6 && Math.abs(F.x) < xr) : [];
    let best = null, bestS = -1e9;
    for (let t = 0; t < 44; t++) {
      let x, z;
      if (forms.length && type !== 'flat' && t < 36 && (type !== 'any' || t % 3)) {
        const F = forms[Math.floor(rnd() * forms.length)], a = rnd() * TAU, d = Math.sqrt(rnd()) * (F.r + (type === 'any' ? 9 : 2.5));
        x = F.x + Math.cos(a) * d; z = F.z + Math.sin(a) * d;
      } else { x = (rnd() * 2 - 1) * xr; z = z0 + rnd() * (z1 - z0); }
      if (siteMask(x, z) > 0.05 || Math.abs(x) > 190) continue;
      let ok = true;
      for (const q of this.taken) if ((q.x - x) ** 2 + (q.z - z) ** 2 < minD * minD) { ok = false; break; }
      if (!ok) continue;
      let sc = rnd() * 0.02, ox = 0, oz = 0;
      const here = this._rock(x, z);
      if (forms.length && type === 'ledge') {
        if (here > 0.15) continue;
        let hi = 0;
        for (let k = 0; k < 8; k++) {
          const dx = Math.cos(k * 0.7854), dz = Math.sin(k * 0.7854), h = Math.min(this._rock(x + dx * 1.4, z + dz * 1.4), this._rock(x + dx * 2.4, z + dz * 2.4));
          if (h > hi) { hi = h; ox = -dx; oz = -dz; }
        }
        if (hi < 0.7) continue;
        sc += Math.min(hi, 2.5);
      } else if (forms.length && type === 'top') {
        if (here < 0.5) continue;
        sc += Math.min(here, 2.5);
      } else if (type !== 'any') {
        const e = 3, g = groundHeight(x, z);
        const a = groundHeight(x + e, z), b = groundHeight(x - e, z), c = groundHeight(x, z + e), d = groundHeight(x, z - e);
        const gx = (a - b) / (2 * e), gz = (c - d) / (2 * e), slope = Math.hypot(gx, gz), rise = g - (a + b + c + d) / 4;
        if (type === 'flat') { if (here > 0.05 || this._rock(x + 2.5, z) + this._rock(x - 2.5, z) + this._rock(x, z + 2.5) + this._rock(x, z - 2.5) > 0.1) continue; sc += -slope * 2 - rise * 0.3; }
        else if (type === 'ledge') { sc += slope; const l = slope || 1; ox = -gx / l; oz = -gz / l; }
        else sc += rise;
      }
      if (sc > bestS) { bestS = sc; best = { x, z, ox, oz, rocky: forms.length > 0 && (type === 'ledge' || type === 'top') }; }
    }
    if (!best) { const x = (rnd() * 2 - 1) * 60, z = (z0 + z1) / 2; best = { x, z, ox: 0, oz: 0 }; }
    if (!best.ox && !best.oz) { const a = rnd() * TAU; best.ox = Math.sin(a); best.oz = Math.cos(a); }
    best.fx = best.x; best.fz = best.z;
    best.g = groundHeight(best.x, best.z);
    best.fg = this._top(best.x, best.z);
    this.taken.push(best);
    return best;
  }

  populate() {
    const Dn = this.density, rnd = this.rnd;
    const cnt = (n) => Math.max(1, Math.round(n * Dn));
    const grp = (n) => Math.max(1, Math.round(n * Dn));
    const V = (x, y, z) => new THREE.Vector3(x, y, z);
    const add = (kind, count, sp, y, radius, extra) => this.addSchool({ kind, count, center: V(sp.fx, y, sp.fz), radius, ...extra });
    const onBottom = (kind, count, type, z0, z1, radius, band, extra = {}, minD) => {
      const sp = this._spot(type, z0, z1, minD);
      if (kind === 'green_moray' && this.reef && !sp.rocky) return null;
      if (type === 'ledge') {
        const off = extra.off ?? radius * 0.8;
        sp.fx += sp.ox * off; sp.fz += sp.oz * off; sp.fg = this._top(sp.fx, sp.fz);
        extra = { face: Math.atan2(sp.oz, -sp.ox) + (rnd() < 0.5 ? 0 : Math.PI), out: [sp.ox, sp.oz], ...extra };
      }
      return add(kind, count, sp, sp.fg + (band[0] + band[1]) / 2, radius, { bottom: band, ...extra });
    };
    const atDepth = (kind, count, z0, z1, radius, depth, extra = {}, xr) => {
      const sp = this._spot('any', z0, z1, 30, xr);
      return add(kind, count, sp, Math.max((depth[0] + depth[1]) / 2, sp.g + radius * 0.6 + 1), radius, { depth, ...extra });
    };

    const REEF = [-415, -85], SARG = [-715, -425], OPEN = [-1040, -735], DEEP = [-1340, -1070];

    // --- the shallows: pinfish over the grass, clouds of glass minnows under the surface, snook patrolling the current
    for (let i = 0; i < 3; i++) onBottom('pinfish', cnt(26), 'flat', -76, -38, 4.2, [0.35, 1.5]);
    for (let i = 0; i < 2; i++) atDepth('sardine', cnt(70), -76, -30, 3.0, [-2.4, -0.7], i ? { behaviour: 'ribbon', scale: 1.25 } : { behaviour: 'swarm', visit: null });
    for (let i = 0; i < grp(2); i++) onBottom('snook', 3, 'flat', -72, -36, 2.6, [0.4, 1.3], { face: Math.PI * 0.5 + (rnd() - 0.5) * 0.4 });
    for (let i = 0; i < grp(2); i++) onBottom('southern_stingray', 1, 'flat', -76, -30, 1, [0, 0], {}, 14);

    // --- the reef: the crowd
    for (let i = 0; i < 7; i++) onBottom('french_grunt', cnt(36), 'ledge', -410, -95, 2.2, [0.3, 1.6], {}, 18);
    for (let i = 0; i < 6; i++) onBottom('sergeant_major', cnt(24), 'top', -400, -90, 3.2, [1.0, 3.4], {}, 18);
    for (let i = 0; i < 3; i++) onBottom('blue_tang', cnt(30), 'any', -390, -110, 4.5, [0.5, 2.0], { visit: i < 2 ? REEF : null });
    for (let i = 0; i < 5; i++) onBottom('yellowtail_snapper', cnt(34), 'any', -410, -100, 5.5, [3, 7.5], { visit: i < 3 ? REEF : null });
    for (let i = 0; i < 2; i++) onBottom('spadefish', cnt(28), 'any', -400, -160, 7, [4.5, 8.5], { visit: i === 0 ? REEF : null });
    for (let i = 0; i < 2; i++) onBottom('lookdown', cnt(30), 'flat', -380, -90, 3, [1.0, 3.0], { roam: 25, visit: i === 0 ? REEF : null });
    for (let i = 0; i < grp(6); i++) onBottom('stoplight_parrotfish', 1 + Math.floor(rnd() * 3), 'ledge', -410, -90, 3.2, [0.35, 1.3], { roam: 10 }, 14);
    for (let i = 0; i < grp(5); i++) onBottom('queen_angelfish', 2, 'ledge', -410, -100, 3.0, [0.5, 2.0], { roam: 8 }, 14);
    onBottom('blue_tang', cnt(240), 'any', -330, -115, 10.5, [1.4, 6.5], { behaviour: 'river', visit: REEF, scale: 1.45 }, 40);
    onBottom('french_grunt', cnt(350), 'any', -300, -100, 10.0, [1.2, 6.0], { behaviour: 'river', visit: REEF, scale: 1.5 }, 40);
    onBottom('yellowtail_snapper', cnt(140), 'any', -400, -150, 11.5, [2.5, 9.5], { behaviour: 'river', visit: REEF, scale: 1.2 }, 40);
    onBottom('lookdown', cnt(300), 'flat', -400, -130, 10.5, [1.4, 7.0], { behaviour: 'river', visit: REEF, scale: 1.3 }, 40);
    atDepth('sardine', cnt(520), -380, -180, 7.6, [-9, -2.5], { visit: REEF, scale: 2.1 });
    for (let i = 0; i < grp(3); i++) onBottom('barracuda', 1, 'any', -415, -300, 1, [3, 6], {}, 30);
    for (let i = 0; i < grp(3); i++) onBottom('green_moray', 1, 'ledge', -400, -100, 1, [0, 0], { off: 0 }, 16);
    for (let i = 0; i < grp(4); i++) onBottom('southern_stingray', 1, 'flat', -400, -90, 1, [0, 0], {}, 14);
    onBottom('nurse', Dn < 0.5 ? 1 : 2, 'ledge', -380, -150, 1.6, [0, 0], { off: 1.5 });
    this.addSchool({ kind: 'cownose', count: Math.max(5, cnt(11)), center: V(0, -3, -215), radius: 7, depth: [-4.5, -1.8], loop: { cx: 0, cz: -215, rx: 250, rz: 85, y: -3, a: rnd() * TAU } });

    // --- under the Sargassum Line: bait and the hunters that follow it
    for (let i = 0; i < (Dn < 0.5 ? 1 : 2); i++) atDepth('mahi', 6, -700, -450, 9, [-5.5, -1.6], { roam: 85, visit: i === 0 ? SARG : null });
    for (let i = 0; i < 2; i++) atDepth('sardine', cnt(i ? 140 : 520), -700, -450, i ? 3.0 : 7.8, [-13, -4], { visit: i === 0 ? SARG : null, scale: i ? 1 : 2.1 });
    onBottom('yellowtail_snapper', cnt(180), 'any', -690, -440, 11.5, [4, 11], { behaviour: 'river', visit: SARG, scale: 1.2 }, 40);
    onBottom('lookdown', cnt(210), 'flat', -690, -440, 9.0, [2, 8], { behaviour: 'river', visit: SARG, scale: 1.3 }, 40);
    for (let i = 0; i < 2; i++) onBottom('yellowtail_snapper', cnt(34), 'any', -690, -440, 5.5, [4, 10], { visit: i === 0 ? SARG : null });
    for (let i = 0; i < 2; i++) atDepth('sergeant_major', cnt(24), -700, -440, 3.4, [-3.4, -1.2]);
    onBottom('lookdown', cnt(30), 'flat', -690, -440, 3, [1.2, 3.5], { roam: 25 });
    for (let i = 0; i < grp(2); i++) atDepth('barracuda', 1, -700, -430, 1, [-9, -3]);

    // --- the open Gulf: big bait balls, tarpon, and the rare giants
    for (let i = 0; i < 2; i++) atDepth('sardine', cnt(i ? 260 : 520), -1000, -770, i ? 4.0 : 5.0, [-26, -9], { visit: i === 0 ? OPEN : null }, 110);
    atDepth('tarpon', Math.max(4, cnt(9)), -800, -740, 13, [-12, -3], { roam: 60, visit: OPEN }, 120);
    this.addSchool({ kind: 'manta', count: 1, center: V(0, -16, -890), radius: 3, depth: [-26, -8], loop: { cx: (rnd() - 0.5) * 60, cz: -890, rx: 135, rz: 95, y: -16, ya: 6, a: rnd() * TAU } });
    this.addSchool({ kind: 'whale_shark', count: 1, center: V(0, -9, -900), radius: 6, depth: [-16, -5], loop: { cx: 700, cz: -900, rx: 640, rz: 110, y: -9, ya: 3, a: rnd() * TAU } });

    // --- the escarpment: lanternfish, each with its row of lights
    for (let i = 0; i < 4; i++) atDepth('lanternfish', cnt(60), -1330, -1090, 4.5, [-150, -112], { scale: 1.5, visit: i < 2 ? DEEP : null }, 110);

    // --- the fish that live at the five places, and the big ones on her way (reef-life.js)
    populateReefLife(this);

    this._wreckOutside(V(WRECK_SITE.x, WRECK_SITE.floor + 19, WRECK_SITE.z), V(Math.sin(WRECK_SITE.yaw), 0, Math.cos(WRECK_SITE.yaw)), 65, null);
  }

  _wreckOutside(mid, along, length, deckAt) {
    const Dn = this.density, out = this.wreck;
    const at = (t, up) => new THREE.Vector3(mid.x + along.x * t * length * 0.5, (deckAt ? deckAt(t * length * 0.5) : mid.y) + up, mid.z + along.z * t * length * 0.5);
    out.push(this.addSchool({ kind: 'spadefish', count: Math.round(70 * Dn), center: new THREE.Vector3(mid.x, mid.y + 5, mid.z), radius: 11, depth: [mid.y + 2.5, mid.y + 8], behaviour: 'circle', site: true }));
    for (const t of Dn < 0.5 ? [0.45] : [-0.6, 0.2, 0.62]) { const p = at(t, 2.6); out.push(this.addSchool({ kind: 'barracuda', count: 1, center: p, radius: 1, depth: [p.y - 1.2, p.y + 2], site: true })); }
    for (const t of [-0.4, 0.5]) { const p = at(t, 1.7); out.push(this.addSchool({ kind: 'sergeant_major', count: Math.round(22 * Dn), center: p, radius: 3.2, depth: [p.y - 1.1, p.y + 1.4], site: true })); }
    out.push(this.addSchool({ kind: 'tarpon', count: Math.max(3, Math.round(6 * Dn)), center: new THREE.Vector3(mid.x, mid.y - 6, mid.z), radius: Math.max(34, length * 0.6), depth: [mid.y - 11, mid.y - 2], roam: 4, site: true, behaviour: 'wheel' }));
  }

  populateWreck(rooms, opts = {}) {
    for (const s of this.wreck) if (s) s.remove();
    const out = (this.wreck = []);
    if (!rooms || !rooms.length || !this.kit) return out;
    const Dn = this.density;
    const frame = opts.matrix ? { matrix: opts.matrix } : { yaw: opts.yaw ?? WRECK_SITE.yaw, list: opts.list ?? WRECK_SITE.list };
    const B = makeBox({ size: new THREE.Vector3(1, 1, 1), ...frame });
    const X = new THREE.Vector3(B.Xx, B.Xy, B.Xz), Y = new THREE.Vector3(B.Yx, B.Yy, B.Yz), Z = new THREE.Vector3(B.Zx, B.Zy, B.Zz);
    const ref = rooms[0].center;
    let t0 = 1e9, t1 = -1e9, top = -1e9;
    const spans = rooms.map((r) => { const t = _v.copy(r.center).sub(ref).dot(Z), y = r.center.y + r.size.y * 0.5; t0 = Math.min(t0, t - r.size.z * 0.5); t1 = Math.max(t1, t + r.size.z * 0.5); top = Math.max(top, y); return { t, h: r.size.z * 0.5, y }; });
    const tm = (t0 + t1) / 2, length = t1 - t0;
    const mid = new THREE.Vector3(ref.x + Z.x * tm, top, ref.z + Z.z * tm);
    const deckAt = (t) => { let y = -1e9; for (const q of spans) if (Math.abs(t + tm - q.t) < q.h + 1.5 && q.y > y) y = q.y; return y > -1e8 ? y : top; };
    this._wreckOutside(mid, new THREE.Vector3(Z.x, 0, Z.z).normalize(), length, deckAt);
    let low = null;
    for (const r of rooms) {
      const vol = r.size.x * r.size.y * r.size.z, shade = clamp(1 - (r.dark ?? 0.5), 0, 1);
      const box = { size: r.size, ...frame };
      const floorAt = (lx, lz, up) => r.center.clone().addScaledVector(X, lx).addScaledVector(Z, lz).addScaledVector(Y, up - r.size.y * 0.5);
      const want = String(r.fish || 'none');
      if (want === 'glass_minnows') {
        out.push(this.addSchool({ kind: 'sardine', count: clamp(Math.round(vol / 9 * Dn), 8, 60), center: r.center, radius: Math.min(r.size.x, r.size.z) * 0.4, box, shade, behaviour: 'swarm', scale: 0.7 }));
      } else if (want === 'snapper') {
        const hold = /hold/.test(r.name || '');
        out.push(this.addSchool({ kind: hold ? 'french_grunt' : 'yellowtail_snapper', count: clamp(Math.round(vol / (hold ? 22 : 30) * Dn), 4, hold ? 60 : 16), center: r.center, radius: Math.min(r.size.x, r.size.z) * 0.4, box, shade, behaviour: 'ledge', face: Math.atan2(Z.x, Z.z) }));
      } else if (want === 'grouper') {
        const c = floorAt(0, 0, 1.6);
        out.push(this.addSchool({ kind: 'goliath_grouper', count: 1, center: c, radius: 1, box: { size: new THREE.Vector3(r.size.x * 0.5, 1.6, r.size.z * 0.5), ...frame }, shade, face: Math.atan2(X.x, X.z) }));
      } else if (want === 'nurse_shark') {
        const ax = r.size.x > r.size.z ? X : Z, c = floorAt(0, 0, 0);
        out.push(this.addSchool({ kind: 'nurse', count: 1, center: c, radius: 0.5, shade, face: Math.atan2(ax.x, ax.z), floor: c.y, up: Y, site: true }));
      }
      const fy = r.center.y - Y.y * r.size.y * 0.5;
      if (!low || fy < low.fy) low = { r, fy, floorAt };
    }
    if (low) {
      const r = low.r, p = low.floorAt(r.size.x * 0.36, -r.size.z * 0.28, 0);
      out.push(this.addSchool({ kind: 'green_moray', count: 1, center: p, radius: 0.5, shade: clamp(1 - (r.dark ?? 0.5), 0, 1), floor: p.y, face: Math.atan2(-X.x, -X.z), site: true }));
    }
    return out;
  }

  nearest(kind, pos) {
    const sp = speciesOf(kind);
    let best = null, bd = 1e18;
    for (const s of this.schools) {
      if (!sp || s.kind !== sp.id || !s.f) continue;
      const d = s.anchor.distanceToSquared(pos);
      if (d < bd) { bd = d; best = s; }
    }
    return best;
  }

  // ------------------------------------------------------------------ the seabed under a school
  _ground(s) {
    const a = s.anchor;
    const half = s.radius * 1.5 + 4, cell = (half * 2) / (GN - 1);
    if (s.grid && Math.abs(a.x - s.gcx) < cell && Math.abs(a.z - s.gcz) < cell) return;
    const g = s.grid || (s.grid = new Float32Array(GN * GN));
    s.gcx = a.x; s.gcz = a.z; s.gx0 = a.x - half; s.gz0 = a.z - half; s.gi = 1 / cell;
    let top = -1e9;
    for (let j = 0; j < GN; j++) for (let i = 0; i < GN; i++) {
      const h = s.opts.under ? this._under(s.gx0 + i * cell, s.gz0 + j * cell) : this._top(s.gx0 + i * cell, s.gz0 + j * cell);
      g[j * GN + i] = h;
      if (h > top) top = h;
    }
    s.clear = !s.bottom && s.yMin > top + 1.5;
  }

  _groundAt(s, x, z) {
    const g = s.grid;
    let u = (x - s.gx0) * s.gi, v = (z - s.gz0) * s.gi;
    u = u < 0 ? 0 : u > GN - 1.001 ? GN - 1.001 : u;
    v = v < 0 ? 0 : v > GN - 1.001 ? GN - 1.001 : v;
    const i = u | 0, j = v | 0, fu = u - i, fv = v - j, k = j * GN + i;
    return (g[k] * (1 - fu) + g[k + 1] * fu) * (1 - fv) + (g[k + GN] * (1 - fu) + g[k + GN + 1] * fu) * fv;
  }

  // ------------------------------------------------------------------ deterministic school waypoints & waves
  _waypointForCycle(s, cyc, out) {
    if (cyc <= 0) { out.copy(s.center); return out; }
    const c = s.center, Rv = s.radius * s.B.shape[1], T = this.turtle, uSc = this.unitScale;
    const cross = s.visit && T && T.y < -1 && (T.x - c.x) ** 2 + (T.z - c.z) ** 2 < (70 * uSc) ** 2;
    const freeDemo = !!(this.game && this.game.skipPopulate);
    for (let t = 0; t < 8; t++) {
      const base = cyc * 37 + t * 5;
      const a = detHash(base, s.seed0) * TAU;
      const d = Math.sqrt(detHash(base + 1, s.seed0)) * s.roam * uSc;
      let x = c.x + Math.cos(a) * d, z = c.z + Math.sin(a) * d;
      if (cross && t < 5 && detHash(base + 2, s.seed0) < 0.7) {
        const ahead = (8 + detHash(base + 3, s.seed0) * 20) * uSc;
        const side = (detHash(base + 4, s.seed0) - 0.5) * 22 * uSc;
        x = T.x + T.dx * ahead + T.dz * side; z = T.z + T.dz * ahead - T.dx * side;
      }
      if (!freeDemo && (Math.abs(x) > 200 || z > -22)) continue;
      if (!freeDemo && !s.site && siteMask(x, z) > 0.3) continue;
      const g = this._top(x, z);
      let y;
      if (s.bottom) y = g + (s.bottom[0] + s.bottom[1]) / 2;
      else {
        const lo = Math.max(s.yMin + Rv * 0.5, g + Rv * 0.7 + 0.8), hi = s.yMax - Rv * 0.5;
        if (lo > hi + 2) continue;
        y = lo >= hi ? lo : lo + detHash(base + 5, s.seed0) * (hi - lo);
      }
      out.set(x, Math.min(y, -0.5), z);
      return out;
    }
    out.copy(c);
    return out;
  }

  // Zero-allocation wave & ring-alarm writers using s._waveObj
  _wave(s, nx, nz) {
    const ox = s.dir.x, oz = s.dir.z, l = Math.hypot(ox, oz) || 1, R = s.ext || s.radius, c = s.centroid;
    const W = s._waveObj;
    W.t = this.now;
    W.x = c.x + ox / l * R; W.y = c.y; W.z = c.z + oz / l * R;
    W.nx = -ox / l; W.nz = -oz / l;
    W.ox = ox; W.oy = s.dir.y; W.oz = oz;
    W.sp = WAVE.turn * this.unitScale;
    W.side = ox * nz - oz * nx > 0 ? 1 : -1;
    W.k = 1; W.ring = false;
    s.wave = W;
    s.waveAt = this.now;
    s.dir.set(nx, s.dir.y * 0.3, nz).normalize();
  }

  _alarm(s, x, y, z, k) {
    const W = s._waveObj;
    s.alarmN = (s.alarmN + 1) | 0;
    W.t = this.now;
    W.x = x; W.y = y; W.z = z;
    W.nx = 0; W.nz = 0;
    W.ox = s.dir.x; W.oy = s.dir.y; W.oz = s.dir.z;
    W.sp = WAVE.alarm * this.unitScale;
    W.side = detHash(s.alarmN, s.seed0) < 0.5 ? 1 : -1;
    W.k = k; W.ring = true;
    s.wave = W;
    s.waveAt = this.now;
  }

  _revisit(s, camPos, drawR, turtle) {
    const [z0, z1] = s.visit;
    if (camPos.y > -0.5 || camPos.z < z0 - 25 || camPos.z > z1 + 25) return false;
    s.visitCyc = (s.visitCyc + 1) | 0;
    for (let t = 0; t < 6; t++) {
      const base = s.visitCyc * 19 + t * 3;
      const r0 = detHash(base, s.seed0), r1 = detHash(base + 1, s.seed0), r2 = detHash(base + 2, s.seed0);
      const a = turtle && turtle.spd > 1 ? Math.atan2(turtle.dx, turtle.dz) + (r0 - 0.5) * 0.9 : r0 * TAU;
      const d = Math.max(52, drawR * (0.8 + 0.1 * r1));
      const x = camPos.x + Math.sin(a) * d, z = camPos.z + Math.cos(a) * d;
      if (s.B.grand && this.schools.some((q) => q !== s && q.B.grand && q.f && (q.anchor.x - x) ** 2 + (q.anchor.z - z) ** 2 < 34 * 34)) continue;
      if (Math.abs(x) > 175 || z < z0 || z > z1 || siteMask(x, z) > 0.3) continue;
      const g = this._top(x, z), Rv = s.radius * s.B.shape[1];
      let y;
      if (s.bottom) y = g + (s.bottom[0] + s.bottom[1]) / 2;
      else {
        const lo = Math.max(s.yMin + Rv * 0.5, g + Rv * 0.7 + 0.8), hi = s.yMax - Rv * 0.5;
        if (lo > hi + 2) continue;
        y = clamp(camPos.y + (r2 - 0.5) * 6, lo, Math.max(lo, hi));
      }
      s.center.set(x, Math.min(y, -0.6), z);
      s.anchor.copy(s.center); s.target.copy(s.center); s.centroid.copy(s.center);
      s.cyc = -999999; s.grid = null;
      return true;
    }
    return false;
  }

  _moveAnchor(s, dt, time, turtle, jumped = false) {
    const a = s.anchor, B = s.B, uSc = this.unitScale;
    if (s.route === 'fixed') {
      a.copy(s.center);
      if (B.sway) { const an = s.fa + Math.sin(time * 0.09 + s.ph) * B.sway; s.face.set(Math.sin(an), 0, Math.cos(an)); }
      return;
    }
    if (s.route === 'loop') {
      const L = s.loop;
      const ang = L.a0 + L.w * time;
      L.a = ang;
      const ca = Math.cos(ang), sa = Math.sin(ang);
      _v2.copy(a);
      a.set(L.cx + L.rx * ca, L.y + (L.ya || 0) * Math.sin(ang * 2.3 + s.ph), L.cz + L.rz * sa);
      s.dir.set(-L.rx * sa, 0, L.rz * ca).normalize();
      s.speed = Math.hypot(L.rx * sa, L.rz * ca) * Math.abs(L.w);
      if (jumped && s.code === 0) {
        const dx = a.x - _v2.x, dy = a.y - _v2.y, dz = a.z - _v2.z, f = s.f;
        for (let o = 0; o < f.length; o += STRIDE) { f[o] += dx; f[o + 1] += dy; f[o + 2] += dz; }
      }
      return;
    }
    if (s.route === 'patrol') {
      // Closed-form figure-8 patrol along sandbar / reef structure line (default for snook schools)
      const Rl = Math.max(2.6, s.roam * 0.55) * uSc;
      const Rw = Math.max(1.15, s.radius * 0.65) * uSc;
      const w = clamp((s.cruise * 0.72) / Rl, 0.16, 0.52);
      const ph = time * w + s.ph;
      const fx = Math.sin(s.fa), fz = Math.cos(s.fa), lx = fz, lz = -fx;
      const u = Math.sin(ph) * Rl, v = Math.sin(ph * 2 + 0.35) * Rw * 0.5;
      const du = Math.cos(ph) * w * Rl, dv = Math.cos(ph * 2 + 0.35) * 2 * w * Rw * 0.5;
      _v2.copy(a);
      const nx = s.center.x + fx * u + lx * v, nz = s.center.z + fz * u + lz * v;
      let ny = s.center.y + 0.15 * uSc * Math.sin(ph * 1.5);
      if (s.bottom && s.grid) ny = this._groundAt(s, nx, nz) + (s.bottom[0] + s.bottom[1]) / 2;
      a.set(nx, Math.min(ny, -0.35), nz);
      const tx = fx * du + lx * dv, tz = fz * du + lz * dv, tl = Math.hypot(tx, tz) || 1;
      const turnHalf = Math.floor((ph + Math.PI * 0.5) / Math.PI);
      if (turnHalf !== s.patrolTurn && !jumped) {
        s.patrolTurn = turnHalf;
        if ((tx / tl) * s.dir.x + (tz / tl) * s.dir.z < 0.78) this._wave(s, tx / tl, tz / tl);
      }
      s.dir.set(tx / tl, 0, tz / tl);
      s.speed = tl;
      if (jumped && s.code === 0) {
        const dx = a.x - _v2.x, dy = a.y - _v2.y, dz = a.z - _v2.z, f = s.f;
        for (let o = 0; o < f.length; o += STRIDE) { f[o] += dx; f[o + 1] += dy; f[o + 2] += dz; }
      }
      return;
    }

    const cyc = Math.floor((time + s.ph) / s.legDur);
    const cycFrac = ((time + s.ph) / s.legDur) - cyc;
    if (s.route === 'hop') {
      s.pause = cycFrac > 0.66 ? (1 - cycFrac) * s.legDur : 0;
    } else {
      s.pause = 0;
    }
    if (cyc !== s.cyc) {
      const prevCyc = s.cyc;
      s.cyc = cyc;
      this._waypointForCycle(s, cyc - 1, s.fromWp);
      this._waypointForCycle(s, cyc, s.target);
      if (B.grand && prevCyc !== -999999 && !jumped) {
        const l = Math.hypot(s.target.x - a.x, s.target.z - a.z) || 1;
        const nx = (s.target.x - a.x) / l, nz = (s.target.z - a.z) / l;
        if (nx * s.dir.x + nz * s.dir.z < 0.86) this._wave(s, nx, nz);
      }
    }
    if (jumped) {
      _v2.copy(a);
      const u = s.route === 'hop' ? clamp(cycFrac / 0.66, 0, 1) : cycFrac;
      a.lerpVectors(s.fromWp, s.target, smoothstep(0, 1, u));
      _v.copy(s.target).sub(s.fromWp);
      if (_v.lengthSq() > 1e-4) s.dir.copy(_v).normalize();
      if (s.code === 0) {
        const dx = a.x - _v2.x, dy = a.y - _v2.y, dz = a.z - _v2.z, f = s.f;
        for (let o = 0; o < f.length; o += STRIDE) { f[o] += dx; f[o + 1] += dy; f[o + 2] += dz; }
      }
      return;
    }
    if (s.pause > 0) { s.speed = 0; return; }
    if (s.route === 'follow' && turtle && turtle.y < -1.2) {
      const dx = turtle.x - s.center.x, dz = turtle.z - s.center.z;
      if (dx * dx + dz * dz < (42 * uSc) ** 2) {
        let bx = a.x - turtle.x, bz = a.z - turtle.z;
        const bl = Math.hypot(bx, bz) || 1;
        bx /= bl; bz /= bl;
        if (turtle.spd > 0.6 * uSc) { bx = bx * 0.4 - turtle.vx / turtle.spd * 0.6; bz = bz * 0.4 - turtle.vz / turtle.spd * 0.6; }
        const keep = (5.5 + s.radius * 0.5) * uSc + turtle.r * 0.5;
        const g = this._top(a.x, a.z);
        s.target.set(turtle.x + bx * keep + bz * s.spin * 2.5 * uSc, clamp(turtle.y + 1.6 * uSc, g + 2.2 * uSc, -0.8), turtle.z + bz * keep - bx * s.spin * 2.5 * uSc);
      }
    }
    _v.copy(s.target).sub(a);
    const dist = _v.length();
    const l = dist || 1;
    const k = 1 - Math.exp(-0.75 * dt);
    s.dir.x += (_v.x / l - s.dir.x) * k; s.dir.y += (_v.y / l - s.dir.y) * k; s.dir.z += (_v.z / l - s.dir.z) * k;
    s.dir.normalize();
    const lag = a.distanceTo(s.centroid);
    const sp = s.cruise * 0.82 * (1 + s.fear * 0.75) * (1 - 0.85 * smoothstep(s.radius * 0.5 * uSc, s.radius * 1.6 * uSc, lag)) * Math.min(1, dist / (3 * uSc) + 0.15);
    s.speed = sp;
    a.addScaledVector(s.dir, sp * dt);
    if (s.bottom && s.grid) a.y += (this._groundAt(s, a.x, a.z) + (s.bottom[0] + s.bottom[1]) / 2 - a.y) * Math.min(1, dt * 2);
  }

  // ------------------------------------------------------------------ what each fish wants (not every frame)
  _steer(s, dts, time, turtle, part = 1) {
    const f = s.f, n = s.n, B = s.B, bl = s.bl, W = s.wave, wt = W ? (time - W.t) * W.sp : 0;
    const isFish = s.isFish, uSc = this.unitScale;
    const from = part > 1 ? (s.slice = ((s.slice | 0) + 1) % part) : 0;
    let among = 0, amongX = 0, amongY = 0, amongZ = 0;
    const nbR = B.nb * bl, nbR2 = nbR * nbR, sepR = B.sep * bl, inv = 1 / nbR;
    const useGrid = n > 24;
    if (useGrid) {
      if (_next.length < n) { const m = n * 2; _next = new Int32Array(m); _cx = new Int32Array(m); _cy = new Int32Array(m); _cz = new Int32Array(m); }
      _head.fill(-1);
      for (let i = 0, o = 0; i < n; i++, o += STRIDE) {
        const cx = Math.floor(f[o] * inv), cy = Math.floor(f[o + 1] * inv), cz = Math.floor(f[o + 2] * inv);
        _cx[i] = cx; _cy[i] = cy; _cz[i] = cz;
        const h = ((cx * 73856093) ^ (cy * 19349663) ^ (cz * 83492791)) & HASH_MASK;
        _next[i] = _head[h]; _head[h] = i;
      }
    }
    const A = s.anchor, ax = A.x, ay = A.y, az = A.z;
    const pulse = B.pulse ? 1 + B.pulse * Math.sin(time * 0.8 + s.ph) - 0.25 * s.fear : 1;
    const Rh = s.radius * B.shape[0] * pulse, Rv = s.radius * B.shape[1] * pulse;
    const box = s.box, bottom = s.bottom;
    const dirx = s.dir.x, diry = s.dir.y, dirz = s.dir.z, moving = Math.min(1, s.speed / (0.45 * s.cruise + 1e-3));
    const facex = s.face.x, facez = s.face.z;
    const th = s.th, nth = th.length;
    const cruise = s.cruise, topY = -0.3 - bl * 0.3;
    const near = s.camDist < 45 * uSc;
    let fearSum = 0;
    this.tickN = (this.tickN | 0) + 1;
    for (let i = from, o = from * STRIDE; i < n; i += part, o += STRIDE * part) {
      const px = f[o], py = f[o + 1], pz = f[o + 2], fx = f[o + 3], fy = f[o + 4], fz = f[o + 5];
      const seed = f[o + SEED], size = f[o + SIZE];
      let fear = f[o + FEAR];
      // Post-scatter regroup boost timer (stored in AUX2 for non-watch fish)
      const regroupK = isFish && !B.watch && f[o + AUX2] > 0 && fear < 0.35 ? clamp(f[o + AUX2] / 2.2, 0, 1) : 0;

      // --- neighbours
      let sx = 0, sy = 0, sz = 0, alx = 0, aly = 0, alz = 0, cox = 0, coy = 0, coz = 0, cnt = 0, nf = 0;
      if (useGrid) {
        const cx = _cx[i], cy = _cy[i], cz = _cz[i], start = (i + this.tickN) % 27;
        for (let c = 0; c < 27 && cnt < 7; c++) {
          const q = (start + c * 7) % 27;
          const h = (((cx + (q % 3) - 1) * 73856093) ^ ((cy + ((q / 3 | 0) % 3) - 1) * 19349663) ^ ((cz + (q / 9 | 0) - 1) * 83492791)) & HASH_MASK;
          for (let j = _head[h]; j >= 0 && cnt < 7; j = _next[j]) {
            if (j === i) continue;
            const oj = j * STRIDE;
            const dx = f[oj] - px, dy = f[oj + 1] - py, dz = f[oj + 2] - pz;
            const d2 = dx * dx + dy * dy + dz * dz;
            if (d2 > nbR2 || d2 < 1e-9) continue;
            const d = Math.sqrt(d2);
            if (d < sepR) { const k = (1 - d / sepR) / d; sx -= dx * k; sy -= dy * k; sz -= dz * k; }
            alx += f[oj + 3]; aly += f[oj + 4]; alz += f[oj + 5];
            cox += dx; coy += dy; coz += dz;
            nf += f[oj + FEAR];
            cnt++;
          }
        }
      } else {
        for (let j = 0; j < n && cnt < 7; j++) {
          if (j === i) continue;
          const oj = j * STRIDE;
          const dx = f[oj] - px, dy = f[oj + 1] - py, dz = f[oj + 2] - pz;
          const d2 = dx * dx + dy * dy + dz * dz;
          if (d2 > nbR2 || d2 < 1e-9) continue;
          const d = Math.sqrt(d2);
          if (d < sepR) { const k = (1 - d / sepR) / d; sx -= dx * k; sy -= dy * k; sz -= dz * k; }
          alx += f[oj + 3]; aly += f[oj + 4]; alz += f[oj + 5];
          cox += dx; coy += dy; coz += dz;
          nf += f[oj + FEAR];
          cnt++;
        }
      }
      let accx = sx * B.wSep, accy = sy * B.wSep * 0.7, accz = sz * B.wSep;
      if (cnt) {
        const ic = 1 / cnt;
        const aliBoost = 1 + 0.65 * regroupK;
        accx += (alx * ic - fx) * B.wAli * aliBoost; accy += (aly * ic - fy) * B.wAli * aliBoost; accz += (alz * ic - fz) * B.wAli * aliBoost;
        const kc = B.wCoh * ic * inv * (1 + s.fear + 1.65 * regroupK);
        accx += cox * kc; accy += coy * kc; accz += coz * kc;
        const af = nf * ic * 0.85;
        if (af > fear) fear += (af - fear) * 0.5;
      }
      // --- the seabed and the surface
      let floor = -1e9;
      if (!box && !s.clear) floor = this._groundAt(s, px, pz) + 0.22 * uSc + bl * size * 0.45;
      f[o + FLOOR] = floor;
      let lo = floor, hi = topY;
      if (bottom) { lo = floor + bottom[0]; hi = Math.min(hi, floor + bottom[1] + 0.3 * uSc); }
      else if (!box) { if (s.yMin > lo) lo = s.yMin; if (s.yMax < hi) hi = s.yMax; }
      const m = 0.6 * uSc + bl;
      if (py < lo + m) accy += 2.2 * (lo + m - py) / m;
      if (py > hi - m) accy -= 2.2 * (py - hi + m) / m;

      // --- staying with the group & smooth regrouping to station
      const ex = px - ax, ey = py - ay, ez = pz - az;
      let hold = false, ds = cruise * size * (1 + 0.42 * regroupK);
      let rbx = 0, rby = 0, rbz = 0, slid = false, mineY = 0;
      if (box) {
        rbx = ex * box.Xx + ey * box.Xy + ez * box.Xz; rby = ex * box.Yx + ey * box.Yy + ez * box.Yz; rbz = ex * box.Zx + ey * box.Zy + ez * box.Zz;
        const mg = 0.35 + bl * 0.4, lx = Math.max(box.hx - mg, box.hx * 0.3), ly = Math.max(box.hy - mg, box.hy * 0.3), lz = Math.max(box.hz - mg, box.hz * 0.3);
        const ox = rbx > lx ? lx - rbx : rbx < -lx ? -lx - rbx : 0;
        const oy = rby > ly ? ly - rby : rby < -ly ? -ly - rby : 0;
        const oz = rbz > lz ? lz - rbz : rbz < -lz ? -lz - rbz : 0;
        if (ox || oy || oz) {
          const wx = ox * box.Xx + oy * box.Yx + oz * box.Zx, wy = ox * box.Xy + oy * box.Yy + oz * box.Zy, wz = ox * box.Xz + oy * box.Yz + oz * box.Zz;
          f[o] += wx * 0.5; f[o + 1] += wy * 0.5; f[o + 2] += wz * 0.5;
          accx += wx * 3; accy += wy * 3; accz += wz * 3;
        }
      }
      if (B.hold) {
        // Deterministic periodic dart jitter around homeSlot (never mutates homeSlot or calls s.rnd())
        if (B.dart) {
          const dCyc = Math.floor((time + seed * B.dart * 1.37) / B.dart);
          const jx = s.homeSlot[i * 2] + (detHash(dCyc * 13 + i * 2, s.seed0) - 0.5) * Rh * 0.55;
          const jz = s.homeSlot[i * 2 + 1] + (detHash(dCyc * 13 + i * 2 + 1, s.seed0) - 0.5) * Rh * 0.55;
          const lim = box ? Math.min(box.hx, box.hz) * 0.7 : Rh;
          if (jx * jx + jz * jz < lim * lim) { f[o + SO] = jx; f[o + SO + 2] = jz; }
        } else if (B.watch && f[o + AUX2] <= 0) {
          // Watching barracuda smoothly regroups to its original watch station once bolt timer clears
          f[o + SO] += (s.homeSlot[i * 2] - f[o + SO]) * Math.min(1, dts * 1.4);
          f[o + SO + 2] += (s.homeSlot[i * 2 + 1] - f[o + SO + 2]) * Math.min(1, dts * 1.4);
        }
        const slx = ax + f[o + SO], slz = az + f[o + SO + 2];
        const sly = bottom ? this._groundAt(s, slx, slz) + lerp(bottom[0], bottom[1], f[o + SO + 1]) + 0.3 * uSc : Math.max(ay + f[o + SO + 1], floor);
        const tx = slx - px, ty = Math.min(sly, hi) - py, tz = slz - pz;
        const far = Math.sqrt(tx * tx + ty * ty + tz * tz);
        if (fear > 0.12) ds = cruise * size * 1.45;
        else if (far > 2.1 * bl + 0.25 * uSc) {
          const pull = (1.85 + 1.2 * regroupK) / far;
          accx += tx * pull; accy += ty * pull; accz += tz * pull;
          ds = cruise * size * Math.min(1.65, (0.45 + 0.4 * regroupK) + far / (4.5 * bl));
        } else {
          hold = true;
          accx *= 0.15; accz *= 0.15; accy = 0;
          let hx = facex, hz = facez;
          if (B.watch && turtle) {
            const wx = turtle.x - px, wz = turtle.z - pz, wd = Math.hypot(wx, wz);
            if (wd < 34 * uSc && wd > 0.5) {
              const an = seed < 0.5 ? -0.55 : 0.55, c = Math.cos(an), sn = Math.sin(an);
              hx = (wx * c + wz * sn) / wd; hz = (-wx * sn + wz * c) / wd;
            }
          } else {
            const an = (seed - 0.5) * 0.7 + Math.sin(time * 0.23 + seed * 40) * 0.25, c = Math.cos(an), sn = Math.sin(an);
            const t = hx * c + hz * sn; hz = -hx * sn + hz * c; hx = t;
          }
          accx += hx * B.wField; accz += hz * B.wField;
          accy += (0 - fy) * 0.8;
          ds = cruise * size * 0.04;
          let kx = tx * 0.95 + sx * bl * 0.5, ky = ty * 0.95 + sy * bl * 0.5 + Math.sin(time * 0.6 + seed * 50) * 0.04 * bl, kz = tz * 0.95 + sz * bl * 0.5;
          const kl = Math.sqrt(kx * kx + ky * ky + kz * kz), kmax = 0.65 * bl;
          if (kl > kmax) { const q = kmax / kl; kx *= q; ky *= q; kz *= q; }
          f[o + DR] = kx; f[o + DR + 1] = ky; f[o + DR + 2] = kz;
        }
      } else {
        let q, gx, gy, gz;
        if (box) {
          const lx = rbx / (box.hx * 0.82), ly = rby / (box.hy * 0.8), lz = rbz / (box.hz * 0.82);
          q = Math.sqrt(lx * lx + ly * ly + lz * lz) || 1e-6;
          const tx = lx / box.hx, ty = ly / box.hy, tz = lz / box.hz;
          gx = tx * box.Xx + ty * box.Yx + tz * box.Zx; gy = tx * box.Xy + ty * box.Yy + tz * box.Zy; gz = tx * box.Xz + ty * box.Yz + tz * box.Zz;
        } else {
          const lx = ex / Rh, ly = ey / Rv, lz = ez / Rh;
          q = Math.sqrt(lx * lx + ly * ly + lz * lz) || 1e-6;
          gx = lx / Rh; gy = bottom ? 0 : ly / Rv; gz = lz / Rh;
        }
        const looseEff = B.loose * (1 - 0.22 * regroupK);
        if (q > looseEff) {
          const gl = Math.sqrt(gx * gx + gy * gy + gz * gz) || 1e-6;
          const leashW = B.wLeash * (1 + 1.35 * regroupK);
          const k = Math.min(6.5, leashW * (q - looseEff) / Math.max(0.15, 1 - looseEff)) / gl;
          accx -= gx * k; accy -= gy * k; accz -= gz * k;
          ds *= 1 + Math.min(1.45, q - looseEff) * (0.75 + 0.55 * regroupK);
        }
        if (B.wSlot && !box) {
          const k = (B.wSlot * (1 + 1.35 * regroupK)) / Rh;
          accx += (f[o + SO] - ex) * k; accz += (f[o + SO + 2] - ez) * k;
          if (!bottom) accy += (f[o + SO + 1] - ey) * k;
        }
        if (B.field === 1) {
          const old = W && !W.ring && wt < (px - W.x) * W.nx + (pz - W.z) * W.nz;
          accx += (old ? W.ox : dirx) * B.wField * moving; accy += (old ? W.oy : diry) * B.wField * moving; accz += (old ? W.oz : dirz) * B.wField * moving;
          if (moving < 0.95) {
            const eh = Math.sqrt(ex * ex + ez * ez) || 1e-6, w = B.wField * (1 - moving);
            accx += -ez / eh * s.spin * w; accz += ex / eh * s.spin * w;
            const k = (eh - 0.6 * Rh) / Rh * (1 - moving) / eh;
            accx -= ex * k; accz -= ez * k;
            ds *= 0.55 + 0.45 * moving;
          }
          if (s.pause > 0) { accy -= 0.45; ds *= 0.3; }
        } else if (B.field === 2) {
          if (B.tilt) {
            const an = seed * TAU, tx = Math.sin(an) * B.tilt, tz = Math.cos(an) * B.tilt;
            let cx = ez - tz * ey, cy = tz * ex - tx * ez, cz = tx * ey - ex;
            const cl = (Math.sqrt(cx * cx + cy * cy + cz * cz) || 1e-6) / (s.spin * B.wField);
            accx += cx / cl; accy += cy / cl; accz += cz / cl;
          } else {
            const eh = Math.sqrt(ex * ex + ez * ez) || 1e-6;
            accx += -ez / eh * s.spin * B.wField; accz += ex / eh * s.spin * wFieldOf(B);
            if (B.ring) { const k = (eh - B.ring * Rh) / Rh * 1.2 / eh; accx -= ex * k; accz -= ez * k; }
          }
        }
      }

      // --- danger & turtle proximity/bump evasion: peel decisively aside (even for slow turtles!) and regroup behind
      for (let t = 0; t < nth; t++) {
        const T = th[t];
        const dx = px - T.x, dy = py - T.y, dz = pz - T.z;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (B.grand && T.turtle && d2 < T.room * T.room) {
          const d = Math.sqrt(d2) || 1e-4, w = 1 - d / T.room, al = dx * T.dx + dy * T.dy + dz * T.dz;
          let qx = dx, qy = dy, qz = dz;
          if (T.spd > 0.6 * uSc) { const m = al > 0 ? 0.92 : 0.5; qx -= al * T.dx * m; qy -= al * T.dy * m; qz -= al * T.dz * m; }
          let ql = Math.sqrt(qx * qx + qy * qy + qz * qz);
          if (ql < 0.25 * uSc) { const an = seed * TAU; qx += Math.cos(an) * (T.dz || 1); qz -= Math.cos(an) * T.dx; qy += Math.sin(an); ql = Math.sqrt(qx * qx + qy * qy + qz * qz) || 1e-4; }
          qx /= ql; qy /= ql; qz /= ql;
          const v = Math.min(5.8 * uSc, (1.15 * uSc + T.spd * 0.95) * Math.sqrt(w) * 1.55);
          f[o + DR] = f[o + DR] * 0.35 + qx * v; mineY = qy * v * 0.75; f[o + DR + 2] = f[o + DR + 2] * 0.35 + qz * v;
          slid = true;
          accx += qx * w * 2.6 + (T.spd > 0.6 * uSc && al > 0 ? T.dx * -0.4 * w : 0);
          accy += qy * w;
          accz += qz * w * 2.6 + (T.spd > 0.6 * uSc && al > 0 ? T.dz * -0.4 * w : 0);
          if (w > 0.28) { among++; amongX = T.x; amongY = T.y; amongZ = T.z; }
        }
        // Non-fish (cownose, manta, whale_shark) use legacy reach; fish evade both slow and fast approaching turtles + bump C-start
        const reach = isFish ? T.reach : (T.legacyReach || T.reach);
        const reach2 = isFish ? T.reach2 : (T.legacyReach2 || T.reach2);
        if (d2 > reach2) continue;
        const d = Math.sqrt(d2) || 1e-4;
        const w = 1 - d / reach;
        const scare = isFish ? T.scare : (T.legacyScare ?? T.scare);
        let ox = dx / d, oy = dy / d * 0.6, oz = dz / d;
        if (T.spd > 0.75 * uSc) {
          const al = dx * T.dx + dy * T.dy + dz * T.dz;
          let qx = dx - al * T.dx, qy = dy - al * T.dy, qz = dz - al * T.dz;
          let ql = Math.sqrt(qx * qx + qy * qy + qz * qz);
          if (ql < 0.16 * reach) {
            const an = seed * TAU;
            qx += (Math.cos(an) * T.dz) * 0.32 * reach;
            qz += (-Math.cos(an) * T.dx) * 0.32 * reach;
            qy += Math.sin(an) * 0.2 * reach;
            ql = Math.sqrt(qx * qx + qy * qy + qz * qz) || 1e-4;
          }
          const ahead = al > 0 ? 1 : 0.48;
          ox = (ox * 0.52 + qx / ql) * ahead; oy = (oy * 0.52 + qy / ql * 0.7) * ahead; oz = (oz * 0.52 + qz / ql) * ahead;
        } else if (isFish) {
          // Slow or stationary close turtle: curve laterally as well as radially so fish bank and flash their silver flanks
          const side = seed < 0.5 ? -1 : 1;
          const rx = ox, rz = oz;
          ox = rx * 0.78 - rz * side * 0.62;
          oz = rz * 0.78 + rx * side * 0.62;
        }
        const bump = isFish && d2 < T.bumpR2;
        const k = isFish ? (w * w * 6.4 * scare + w * 2.15 + (bump ? 5.2 * (1 - d / T.bumpR) : 0)) : (w * w * 5.0 * scare + w * 1.2);
        accx += ox * k; accy += oy * k; accz += oz * k;
        if (bump) {
          const bw = 1 - d / T.bumpR;
          const kick = (2.1 * uSc + bl * 2.2 + T.spd * 0.4) * (0.45 + 0.75 * bw);
          f[o + DR] = f[o + DR] * 0.4 + ox * kick * 0.38;
          mineY = oy * kick * 0.28;
          f[o + DR + 2] = f[o + DR + 2] * 0.4 + oz * kick * 0.38;
          slid = true;
          const side = seed < 0.5 ? -1 : 1;
          f[o + BEND] += (side * 0.48 - f[o + BEND]) * 0.5;
          f[o + FLASH] = Math.max(f[o + FLASH], 0.85 + 0.15 * bw);
          among += 2; amongX = T.x; amongY = T.y; amongZ = T.z;
        }
        const sc = bump ? Math.max(0.92, w * scare) : w * scare;
        if (sc > fear) fear = sc;
        if (isFish && !B.watch && sc > 0.22) f[o + AUX2] = 3.6;
        hold = false;
      }

      if (isFish && !B.watch && f[o + AUX2] > 0 && fear < 0.35) {
        f[o + AUX2] = Math.max(0, f[o + AUX2] - dts);
      }
      if (fear > 0.14 && B.watch && f[o + AUX2] <= 0) {
        // Watching barracuda bolts radially/laterally to a temporary standoff and smoothly regroups once AUX2 expires
        f[o + AUX2] = 4.5;
        let an = detHash(Math.floor(time * 2) + i, s.seed0) * TAU;
        if (turtle) {
          const side = seed < 0.5 ? -0.55 : 0.55;
          an = Math.atan2(pz - turtle.z, px - turtle.x) + side;
        }
        const stand = 8.5 * uSc;
        f[o + SO] = s.homeSlot[i * 2] + Math.cos(an) * stand;
        f[o + SO + 2] = s.homeSlot[i * 2 + 1] + Math.sin(an) * stand;
        f[o + FLASH] = 0.9;
      }
      if (f[o + AUX2] > 0 && B.watch) f[o + AUX2] = Math.max(0, f[o + AUX2] - dts);

      // --- rocks and coral heads
      if (near && !box) {
        _hit.set(px, py, pz);
        const hn = resolveCollider(_hit, bl * 0.4);
        if (hn) {
          accx += hn.x * 2.5; accy += hn.y * 2.5; accz += hn.z * 2.5;
          f[o + DR] += (_hit.x - px) * 4; f[o + DR + 1] += (_hit.y - py) * 4; f[o + DR + 2] += (_hit.z - pz) * 4;
        }
      }
      // --- restlessness: each fish has its own slow mind
      const wn = (Math.sin(time * 0.83 + seed * 61.3) + Math.sin(time * 0.37 + seed * 17.9)) * B.wander;
      accx += -fz * wn; accz += fx * wn;
      accy += Math.sin(time * 0.53 + seed * 29.1) * B.wander * 0.3;
      if (!hold) {
        if (!slid) { f[o + DR] *= 0.5; f[o + DR + 2] *= 0.5; }
        f[o + DR + 1] = mineY + (accy > 1.5 ? 1.5 : accy < -1.5 ? -1.5 : accy) * 0.3 * bl;
        accy *= 0.4;
      }
      // --- the heading it turns toward, and how hard it swims
      let dx = fx * 1.2 + accx, dy = fy * 1.2 + accy, dz = fz * 1.2 + accz;
      const dl = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
      dx /= dl; dy /= dl; dz /= dl;
      f[o + D] = dx; f[o + D + 1] = dy; f[o + D + 2] = dz;
      const facing = dx * fx + dy * fy + dz * fz;
      const sprint = isFish ? (1 + 3.05 * fear) : (1 + 2.6 * fear);
      f[o + DS] = ds * (0.55 + 0.45 * Math.max(0, facing)) * (0.9 + 0.2 * seed) * sprint * (hold ? 1 : 1 + 0.5 * s.fear);
      f[o + FEAR] = fear;
      fearSum += fear;
    }
    s.fear += (fearSum * part / n - s.fear) * 0.5;
    if (among > 1 && time - s.waveAt > WAVE.again * (1 - 0.45 * s.fear)) {
      this._alarm(s, amongX, amongY, amongZ, clamp(0.68 + (turtle ? turtle.spd / (10 * uSc) : 0), 0.68, 1));
    }
  }

  // ------------------------------------------------------------------ every frame: turn, swim, beat the tail
  _integrate(s, dt, time) {
    const f = s.f, n = s.n, sp = s.sp, B = s.B, bl = s.bl, isFish = s.isFish, uSc = this.unitScale;
    const turn = sp.turn, topY = -0.25 - bl * 0.25;
    const fdec = Math.exp(-dt / 1.25), kb = 1 - Math.exp(-9 * dt), kr = 1 - Math.exp(-6.5 * dt), ka = 1 - Math.exp(-5 * dt);
    const invBl = 1 / bl, flick = s.flick, fd = bl > 1.6 * uSc ? 1.7 : 0.55;
    const W = s.wave, wt = W ? time - W.t : 0, wd = bl > 1.2 * uSc ? WAVE.roll * 1.6 : WAVE.roll;
    if (W && wt > 7) s.wave = null;
    let cx = 0, cy = 0, cz = 0, ext = 0;
    const ax = s.anchor.x, ay = s.anchor.y, az = s.anchor.z;
    for (let i = 0, o = 0; i < n; i++, o += STRIDE) {
      const fear = f[o + FEAR], seed = f[o + SEED];
      let fx = f[o + 3], fy = f[o + 4], fz = f[o + 5];
      const k = 1 - Math.exp(-turn * (1 + (isFish ? 2.8 : 2.5) * fear) * dt);
      let nx = fx + (f[o + D] - fx) * k, ny = fy + (f[o + D + 1] - fy) * k, nz = fz + (f[o + D + 2] - fz) * k;
      let l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
      nx /= l; ny /= l; nz /= l;
      const mp = Math.sin(B.maxPitch * (1 + fear));
      if (ny > mp || ny < -mp) {
        ny = ny > 0 ? mp : -mp;
        const hl = Math.sqrt(nx * nx + nz * nz) || 1e-5, q = Math.sqrt(1 - ny * ny) / hl;
        nx *= q; nz *= q;
      }
      const h2 = fx * fx + fz * fz;
      const yawRate = h2 > 1e-6 ? (fz * nx - fx * nz) / (h2 * dt) : 0;
      f[o + 3] = nx; f[o + 4] = ny; f[o + 5] = nz;
      let spd = f[o + SPD];
      spd += (f[o + DS] - spd) * (1 - Math.exp(-(2.4 + 5.6 * fear) * dt));
      f[o + SPD] = spd;
      let px = f[o] + (nx * spd + f[o + DR]) * dt, py = f[o + 1] + (ny * spd + f[o + DR + 1]) * dt, pz = f[o + 2] + (nz * spd + f[o + DR + 2]) * dt;
      const floor = f[o + FLOOR];
      if (py < floor) { py += (floor - py) * Math.min(1, dt * 6); if (f[o + 4] < 0.05) f[o + 4] = 0.05; }
      if (py > topY) py = topY;
      f[o] = px; f[o + 1] = py; f[o + 2] = pz;
      const size = f[o + SIZE];
      const bodies = spd * invBl / size;
      let hz = sp.f0 + sp.f1 * bodies;
      if (hz > sp.fmax) hz = sp.fmax;
      let ph = f[o + PH] + TAU * hz * dt;
      if (ph > 6283.18) ph -= 6283.18;
      f[o + PH] = ph;
      const ampT = Math.min(1.38, 0.28 + 0.72 * bodies / sp.cruise + Math.min(0.32, Math.abs(yawRate) * 0.12));
      f[o + AMP] += (ampT - f[o + AMP]) * ka;
      let bend = yawRate * sp.bend;
      bend = bend > 0.56 ? 0.56 : bend < -0.56 ? -0.56 : bend;
      f[o + BEND] += (bend - f[o + BEND]) * kb;
      const maxRoll = isFish ? 0.56 : 0.45;
      let roll = -yawRate * sp.bank;
      roll = roll > maxRoll ? maxRoll : roll < -maxRoll ? -maxRoll : roll;
      let fl = isFish ? f[o + FLASH] * Math.exp(-dt * 3.8) : 0;
      if (flick && !B.dart) {
        // Closed-form periodic roll onto the side so silver flanks catch downwelling sun/moonlight deterministically
        const fPer = flick * (0.62 + 0.76 * seed);
        const fAge = ((time + seed * 41.7) % fPer + fPer) % fPer;
        if (fAge < fd) {
          const pulse = Math.sin((fAge / fd) * Math.PI);
          roll += pulse * (seed < 0.5 ? -1 : 1) * (bl > 1.6 * uSc ? 1.15 : 0.78);
          if (isFish) fl = Math.max(fl, pulse * 0.58);
        }
      }
      if (isFish) {
        // Banking hard into a turn or C-start dart naturally flashes the wet silver flank toward overhead light
        const turnGlint = clamp((Math.abs(yawRate) * sp.bank - 0.09) * 2.1, 0, 0.78);
        const fearGlint = smoothstep(0.38, 0.92, fear) * 0.42; // (a whole frightened school at 0.82 was one flat white shape: the wave has to be seen passing through it)
        if (fear > 0.35) roll += (seed < 0.5 ? -1 : 1) * smoothstep(0.35, 0.95, fear) * 0.36;
        fl = Math.max(fl, Math.max(turnGlint, fearGlint));
      }
      if (W) {
        const wx = px - W.x, wz = pz - W.z, wy = py - W.y;
        const age = wt - (W.ring ? Math.sqrt(wx * wx + wy * wy + wz * wz) : wx * W.nx + wz * W.nz) / W.sp - seed * 0.09;
        if (age > 0 && age < wd) {
          const wFl = Math.sin(age / wd * Math.PI) * W.k;
          fl = Math.max(fl, wFl);
          roll += wFl * W.side * 0.85;
        }
      }
      f[o + FLASH] = fl;
      f[o + ROLL] += (roll - f[o + ROLL]) * (fl > 0.15 ? Math.min(1, kr * 2.2) : kr);
      f[o + FEAR] = fear * fdec;
      cx += px; cy += py; cz += pz;
      const ex = px - ax, ey = py - ay, ez = pz - az, e2 = ex * ex + ey * ey + ez * ez;
      if (e2 > ext) ext = e2;
    }
    s.centroid.set(cx / n, cy / n, cz / n);
    s.ext = Math.sqrt(ext) + bl;
  }

  _write(s) {
    const f = s.f, n = s.n, b = s.batch, sc0 = M * this.unitScale * s.scale, shade = s.shade, glow = s.sp.glow ? 1 : 0, gape = s.gape || 0;
    const lying = s.code === 1;
    for (let i = 0, o = 0; i < n; i++, o += STRIDE) {
      writeSwimmer(b, f[o], f[o + 1], f[o + 2], f[o + 3], f[o + 4], f[o + 5], f[o + ROLL], sc0 * f[o + SIZE],
        f[o + PH], f[o + AMP], f[o + BEND], f[o + ARCH], f[o + SEED], shade, gape || glow * (0.5 + f[o + SEED]),
        lying ? f[o + SO] : 0, lying ? f[o + SO + 1] : 1, lying ? f[o + SO + 2] : 0, f[o + FLASH]);
    }
  }

  // ------------------------------------------------------------------ animals that rest on the bottom
  _layDown(s) {
    const f = s.f;
    for (let i = 0, o = 0; i < s.n; i++, o += STRIDE) {
      const side = i * s.bl * 0.44 * (i % 2 ? 1 : -1), back = i ? (s.rnd() - 0.2) * s.bl * 0.5 : 0, an = s.fa + (i ? (s.rnd() - 0.5) * 0.4 : 0);
      const x = s.center.x + s.face.z * side + s.face.x * back, z = s.center.z - s.face.x * side + s.face.z * back;
      f[o] = x; f[o + 2] = z; f[o + 3] = Math.sin(an); f[o + 4] = 0; f[o + 5] = Math.cos(an);
      this._settle(s, o);
      f[o + AUX] = 0; f[o + AUX2] = 0; f[o + SPD] = 0; f[o + AMP] = 0.1;
    }
  }

  _settle(s, o) {
    const f = s.f, x = f[o], z = f[o + 2], e = 0.5;
    const fl = s.opts.floor;
    const g = fl ?? this._top(x, z);
    const nx = fl !== undefined ? 0 : (this._top(x - e, z) - this._top(x + e, z)) / (2 * e), nz = fl !== undefined ? 0 : (this._top(x, z - e) - this._top(x, z + e)) / (2 * e);
    const nl = Math.sqrt(nx * nx + 1 + nz * nz), up = s.opts.up;
    const ux = up ? up.x : nx / nl, uy = up ? up.y : 1 / nl, uz = up ? up.z : nz / nl;
    f[o + SO] = ux; f[o + SO + 1] = uy; f[o + SO + 2] = uz;
    const rest = s.sp.mode === 2 ? 0.015 : 0.17;
    f[o + 1] = g + rest * M * this.unitScale * s.scale * f[o + SIZE];
    let hx = f[o + 3], hz = f[o + 5];
    const hl = Math.hypot(hx, hz) || 1;
    hx /= hl; hz /= hl;
    const hy = -(ux * hx + uz * hz) / uy, l = Math.sqrt(1 + hy * hy);
    f[o + 3] = hx / l; f[o + 4] = hy / l; f[o + 5] = hz / l;
  }

  _rest(s, dt, time, turtle) {
    const f = s.f, sp = s.sp, bl = s.bl, isRay = sp.mode === 2;
    const fx = this.game && this.game.particles && this.game.particles.sand;
    let ext = 0;
    for (let i = 0, o = 0; i < s.n; i++, o += STRIDE) {
      const st = f[o + AUX];
      let px = f[o], py = f[o + 1], pz = f[o + 2];
      if (st === 0) {
        f[o + PH] += dt * (isRay ? 2.2 : 1.1);
        f[o + AMP] += ((isRay ? 0.1 : 0.07) - f[o + AMP]) * Math.min(1, dt * 2);
        if (isRay && turtle) {
          const dx = px - turtle.x, dy = py - turtle.y, dz = pz - turtle.z;
          if (dx * dx + dy * dy + dz * dz < 9) {
            const cyc = Math.floor(time * 2) + i;
            f[o + AUX] = 1; f[o + AUX2] = 6 + detHash(cyc, s.seed0) * 3;
            const dl = Math.hypot(dx, dz) || 1;
            f[o + D] = dx / dl; f[o + D + 1] = 0.25; f[o + D + 2] = dz / dl;
            if (fx) {
              const tint = this.scene.fog ? _col.copy(this.scene.fog.color).lerp(_sand, 0.7) : _sand;
              for (let k = 0; k < 5; k++) {
                const an = detHash(cyc * 7 + k, s.seed0) * TAU;
                fx.burst(_v.set(px + Math.cos(an) * bl * 0.3, py + 0.08, pz + Math.sin(an) * bl * 0.3), 26, 1.1, 1.3, 0.14, tint, 1.9);
              }
            }
          }
        }
      } else {
        const g = this._top(px, pz);
        let hx = f[o + 3], hy = f[o + 4], hz = f[o + 5];
        f[o + AUX2] -= dt;
        let want = st === 1 ? 2.6 * bl : 0.8 * bl, wy;
        if (st === 1) {
          wy = clamp((g + 1.3 - py) * 0.6, -0.4, 0.5);
          let tx = f[o + D], tz = f[o + D + 2];
          if (Math.abs(px) > 185 || pz > -24 || siteMask(px + tx * 8, pz + tz * 8) > 0.2) { tx = s.center.x - px; tz = s.center.z - pz; const l = Math.hypot(tx, tz) || 1; f[o + D] = tx / l; f[o + D + 2] = tz / l; }
          if (f[o + AUX2] < 3.5) want = 1.2 * bl;
          if (f[o + AUX2] <= 0) f[o + AUX] = 2;
        } else {
          wy = clamp((g + 0.1 - py) * 0.8, -0.35, 0.1);
          if (py - g < 0.12 * bl + 0.08) {
            f[o + AUX] = 0; f[o + SPD] = 0;
            f[o] = px; f[o + 2] = pz;
            this._settle(s, o);
            if (fx) fx.burst(_v.set(px, f[o + 1] + 0.05, pz), 26, 0.9, 1.0, 0.12, this.scene.fog ? _col.copy(this.scene.fog.color).lerp(_sand, 0.7) : _sand, 1.2);
            continue;
          }
        }
        const k = 1 - Math.exp(-sp.turn * 1.6 * dt);
        hx += (f[o + D] - hx) * k; hy += (wy - hy) * k; hz += (f[o + D + 2] - hz) * k;
        const l = Math.sqrt(hx * hx + hy * hy + hz * hz) || 1;
        hx /= l; hy /= l; hz /= l;
        f[o + 3] = hx; f[o + 4] = hy; f[o + 5] = hz;
        let spd = f[o + SPD];
        spd += (want - spd) * (1 - Math.exp(-1.6 * dt));
        f[o + SPD] = spd;
        px += hx * spd * dt; py += hy * spd * dt; pz += hz * spd * dt;
        if (py < g + 0.06) py = g + 0.06;
        f[o] = px; f[o + 1] = py; f[o + 2] = pz;
        f[o + SO] *= 1 - Math.min(1, dt * 3); f[o + SO + 2] *= 1 - Math.min(1, dt * 3); f[o + SO + 1] = 1;
        f[o + PH] += TAU * Math.min(sp.fmax, sp.f0 + sp.f1 * spd / bl) * dt;
        f[o + AMP] += (Math.min(1.2, 0.35 + spd / (2.2 * bl)) - f[o + AMP]) * Math.min(1, dt * 4);
      }
      const ex = f[o] - s.anchor.x, ez = f[o + 2] - s.anchor.z;
      ext = Math.max(ext, ex * ex + ez * ez);
    }
    s.ext = Math.sqrt(ext) + bl * 1.5;
    s.centroid.copy(s.anchor);
  }

  // ------------------------------------------------------------------ the moray in its hole
  _digIn(s) {
    const f = s.f, fl = s.opts.floor, out = s.opts.out;
    let x = s.center.x, z = s.center.z, ox, oz, up = 0.5, lift = 0.05;
    if (fl !== undefined) { ox = s.face.x; oz = s.face.z; }
    else if (out && this.reef) {
      ox = out[0]; oz = out[1];
      for (let k = 0; k < 16 && this._rock(x, z) < 0.3; k++) { x -= ox * 0.2; z -= oz * 0.2; }
      x += ox * 0.25; z += oz * 0.25;
      up = 0.16; lift = 0.3;
    } else {
      const e = 1.5;
      ox = groundHeight(x - e, z) - groundHeight(x + e, z); oz = groundHeight(x, z - e) - groundHeight(x, z + e);
      const l = Math.hypot(ox, oz);
      if (l < 1e-3) { ox = s.face.x; oz = s.face.z; } else { ox /= l; oz /= l; }
    }
    const hl = Math.sqrt(1 - up * up);
    const g = fl ?? (this.reef ? this.reef.surface(x, z) : seabedY(x, z));
    s.hole = { x, y: g + lift, z, dx: ox * hl, dy: up, dz: oz * hl };
    s.center.set(x, g + lift, z); s.anchor.copy(s.center);
    f[SIZE] = 0.9 + 0.2 * s.rnd();
    f[AUX] = 0; f[AUX2] = 0;
  }

  _den(s, dt, time, turtle) {
    const f = s.f, h = s.hole, L = s.bl * f[SIZE];
    let back = f[AUX];
    const near = turtle ? (turtle.x - h.x) ** 2 + (turtle.y - h.y) ** 2 + (turtle.z - h.z) ** 2 < 7 : false;
    back += ((near ? 1 : 0) - back) * Math.min(1, dt * (near ? 5 : 0.6));
    f[AUX] = back;
    const t = time + s.ph;
    const yaw = Math.sin(t * 0.47) * 0.3 + Math.sin(t * 0.21) * 0.15, pit = Math.sin(t * 0.33) * 0.1;
    const c = Math.cos(yaw), sn = Math.sin(yaw);
    let dx = h.dx * c + h.dz * sn, dz = -h.dx * sn + h.dz * c, dy = h.dy + pit;
    const l = Math.sqrt(dx * dx + dy * dy + dz * dz);
    dx /= l; dy /= l; dz /= l;
    const out = 0.34 - back * 0.22;
    const off = (out - 0.5) * L;
    f[0] = h.x + dx * off; f[1] = h.y + dy * off; f[2] = h.z + dz * off;
    f[3] = dx; f[4] = dy; f[5] = dz;
    f[PH] += dt * 1.6;
    f[AMP] = 0.3;
    s.ext = L;
    s.centroid.copy(s.anchor);
  }

  _pushThreat(p, r, isTurtle, dt, frame, jumped) {
    const uSc = this.unitScale;
    let pv = this.prev.get(p);
    if (!pv) { pv = { x: p.x, y: p.y, z: p.z, vx: 0, vy: 0, vz: 0, f: frame - 1 }; this.prev.set(p, pv); }
    if (jumped || pv.f !== frame - 1 || (p.x - pv.x) ** 2 + (p.y - pv.y) ** 2 + (p.z - pv.z) ** 2 > (2.5 * uSc) ** 2) {
      pv.x = p.x; pv.y = p.y; pv.z = p.z; pv.vx = pv.vy = pv.vz = 0;
    } else {
      const k = Math.min(1, dt * 8);
      pv.vx += ((p.x - pv.x) / dt - pv.vx) * k;
      pv.vy += ((p.y - pv.y) / dt - pv.vy) * k;
      pv.vz += ((p.z - pv.z) / dt - pv.vz) * k;
      pv.x = p.x; pv.y = p.y; pv.z = p.z;
    }
    pv.f = frame;
    const spd = Math.hypot(pv.vx, pv.vy, pv.vz);
    const idx = this.threats.length;
    if (idx >= this._threatPool.length) this._threatPool.push(makeThreatSlot());
    const o = this._threatPool[idx];
    o.x = p.x; o.y = p.y; o.z = p.z;
    o.vx = pv.vx; o.vy = pv.vy; o.vz = pv.vz; o.spd = spd;
    o.dx = spd > 1e-3 ? pv.vx / spd : 0;
    o.dy = spd > 1e-3 ? pv.vy / spd : 0;
    o.dz = spd > 1e-3 ? pv.vz / spd : 1;
    o.r = r;
    if (isTurtle) {
      // Fish dart decisively whenever a turtle comes close OR bumps them (even at slow approach speeds!), while non-fish keep legacy reach.
      const rush = smoothstep(0.8 * uSc, 5.0 * uSc, spd);
      o.reach = clamp(r * (0.52 + 0.48 * rush), 2.35 * uSc, 8.2 * uSc);
      o.scare = 0.76 + 0.24 * rush;
      o.bumpR = clamp(r * 0.31 + 0.35 * uSc, 1.35 * uSc, 3.2 * uSc);
      o.bumpR2 = o.bumpR * o.bumpR;
      const legacyRush = smoothstep(1.5, 5.5, spd);
      o.legacyReach = clamp(r * (0.22 + 0.78 * legacyRush), 0.8, 7.5);
      o.legacyReach2 = o.legacyReach * o.legacyReach;
      o.legacyScare = 0.25 + 0.75 * legacyRush;
      o.turtle = true;
      o.room = clamp((2.3 + Math.max(0, r / uSc - 2.5) * 0.45) * uSc + spd * 0.3, 2.3 * uSc, 7.2 * uSc);
    } else {
      o.reach = r * 1.5;
      o.scare = 1;
      o.bumpR = r * 0.65;
      o.bumpR2 = o.bumpR * o.bumpR;
      o.legacyReach = o.reach;
      o.legacyReach2 = o.reach * o.reach;
      o.legacyScare = 1;
      o.turtle = false;
      o.room = 0;
    }
    o.reach2 = o.reach * o.reach;
    this.threats.push(o);
    return o;
  }

  // ------------------------------------------------------------------ the frame
  update(dt, time, camPos, threats = []) {
    if (!this.kit) return;
    if (!this.wreckSeen && this.game && this.game.wreck && Array.isArray(this.game.wreck.rooms) && this.game.wreck.rooms.length && this.game.wreck.rooms[0].center) {
      this.wreckSeen = true;
      this.populateWreck(this.game.wreck.rooms, this.game.wreck.matWorld ? { matrix: this.game.wreck.matWorld } : {});
    }
    dt = Math.min(dt, 0.05);
    if (dt <= 0) return;
    const jumped = (this._lastTime < -900 && time > 0.35) || (this._lastTime > -900 && Math.abs(time - (this._lastTime + dt)) > 0.35);
    this._lastTime = time;
    watchTurtles(this.game, jumped ? 0 : dt, threats);
    this.frame++;
    const frame = this.frame, uSc = this.unitScale;

    // --- ingest all co-op players (so both screens react identically to every turtle) + external threats, zero allocations
    const T = this.threats;
    T.length = 0;
    const seenPos = this._seenPos;
    seenPos.length = 0;
    let turtle = null;
    const players = this.game && Array.isArray(this.game.players) ? this.game.players : null;
    if (players && players.length) {
      for (let i = 0; i < players.length; i++) {
        const pl = players[i];
        if (!pl || !pl.pos || pl.visible === false || pl.pos.y > 0.4) continue;
        seenPos.push(pl.pos);
        const o = this._pushThreat(pl.pos, (2.5 + (pl.size || 1) * 3) * uSc, true, dt, frame, jumped);
        if (!turtle || pl.pos.distanceToSquared(camPos) < (turtle.x - camPos.x) ** 2 + (turtle.y - camPos.y) ** 2 + (turtle.z - camPos.z) ** 2) turtle = o;
      }
    }
    if (threats && threats.length) {
      for (let i = 0; i < threats.length; i++) {
        const th = threats[i];
        if (!th || !th.pos || th.visible === false) continue;
        let dup = false;
        for (let j = 0; j < seenPos.length; j++) if (seenPos[j] === th.pos) { dup = true; break; }
        if (dup) continue;
        seenPos.push(th.pos);
        const isTurtle = th.turtle !== undefined ? !!th.turtle : (i === 0 && (!players || !players.length));
        const o = this._pushThreat(th.pos, th.r || (2.5 * uSc + 3 * uSc), isTurtle, dt, frame, jumped);
        if (isTurtle && !turtle) turtle = o;
      }
    }
    const eye = this.game && this.game.camera;
    if (eye && turtle && eye.position.y < -0.3) {
      const idx = T.length;
      if (idx >= this._threatPool.length) this._threatPool.push(makeThreatSlot());
      const eo = this._threatPool[idx];
      eo.x = eye.position.x; eo.y = eye.position.y; eo.z = eye.position.z;
      eo.vx = turtle.vx; eo.vy = turtle.vy; eo.vz = turtle.vz; eo.spd = turtle.spd;
      eo.dx = turtle.dx; eo.dy = turtle.dy; eo.dz = turtle.dz;
      eo.r = 3 * uSc; eo.reach = 3.6 * uSc; eo.reach2 = eo.reach * eo.reach;
      eo.bumpR = 0; eo.bumpR2 = 0;
      eo.legacyReach = 3.6; eo.legacyReach2 = 12.96; eo.legacyScare = 0.1;
      eo.scare = 0.12; eo.turtle = true; eo.room = 3.8 * uSc;
      T.push(eo);
    }

    const ext = U.uFogExt ? U.uFogExt.value : null, fog = this.scene.fog;
    let drawR = 115 * uSc;
    if (ext && ext.w > 0.5) drawR = clamp(3.2 / Math.max(1e-4, Math.min(ext.x, ext.y, ext.z)), 45 * uSc, 160 * uSc);
    else if (camPos.y < 0.4 && fog && fog.density > 0.002) drawR = clamp(1.7 / fog.density, 45 * uSc, 160 * uSc);
    const cam = this.game && this.game.camera;
    if (cam) { _pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); _frustum.setFromProjectionMatrix(_pm); }
    this.turtle = turtle; this.now = time;
    for (const b of this.batches.values()) b.begin(camPos);
    let awake = 0, drawn = 0;
    for (const s of this.schools) {
      if (!s.f) continue;
      const A = s.anchor;
      const dist = Math.max(0, Math.sqrt((A.x - camPos.x) ** 2 + (A.y - camPos.y) ** 2 + (A.z - camPos.z) ** 2) - s.ext);
      s.camDist = dist;
      if (s.brain && s.brain.always) s.brain(dt, time);
      if (dist > drawR + 18 * uSc) {
        if (!s.asleep) { s.asleep = true; s.last.copy(A); s.visitT = 4 + detHash(frame, s.seed0) * 7; }
        if (s.route !== 'fixed' && (frame + s.id) % 4 === 0) { s.centroid.copy(A); this._moveAnchor(s, dt * 4, time, null, jumped); }
        if (s.visit && (s.visitT -= dt) <= 0 && dist > drawR + 30 * uSc) { s.visitT = 3; if (this._revisit(s, camPos, drawR, turtle)) s.visitT = 16; }
        continue;
      }
      if (s.asleep) {
        s.asleep = false;
        const dx = A.x - s.last.x, dy = A.y - s.last.y, dz = A.z - s.last.z, f = s.f;
        if (s.code === 0) for (let o = 0; o < f.length; o += STRIDE) { f[o] += dx; f[o + 1] += dy; f[o + 2] += dz; }
      }
      awake++;
      if (s.code !== 3) this._moveAnchor(s, dt, time, turtle, jumped);
      if (s.code === 3) { if (!s.brain.always) s.brain(dt, time); this._integrate(s, dt, time); }
      else if (s.code === 1) this._rest(s, dt, time, turtle);
      else if (s.code === 2) this._den(s, dt, time, turtle);
      else {
        if (!s.box) this._ground(s);
        const every = dist < 38 * uSc ? 2 : dist < 80 * uSc ? 3 : 5, slices = s.n > 110 ? every : 1;
        s.tick += dt;
        if (jumped || slices > 1 || (frame + s.id) % every === 0) {
          const list = s.th;
          list.length = 0;
          for (let k = 0; k < T.length; k++) {
            const t = T[k];
            const r = s.ext + Math.max(t.reach, t.room || 0) + uSc;
            if ((t.x - A.x) ** 2 + (t.y - A.y) ** 2 + (t.z - A.z) ** 2 < r * r) list.push(t);
          }
          this._steer(s, (jumped ? dt : s.tick) * slices, time, turtle, slices);
          s.tick = 0;
        }
        this._integrate(s, dt, time);
      }
      if (dist > drawR) continue;
      if (cam) { _sph.center.copy(A); _sph.radius = s.ext + s.bl * 1.5 + uSc; if (!_frustum.intersectsSphere(_sph)) continue; }
      this._write(s);
      drawn += s.n;
    }
    for (const b of this.batches.values()) b.end();
    this.stats.awake = awake; this.stats.drawn = drawn; this.stats.fish = this.count;
  }
}

function wFieldOf(B) { return B.wField; }
