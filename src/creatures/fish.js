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
import { BRAINS, watchTurtles, populateReefLife } from './reef-life.js';
import { M, speciesOf, loadSeaKit, SwimBatch, writeSwimmer, seabedY } from './sealife.js';

// One fish = one row of STRIDE floats.
const P = 0, H = 3, SPD = 6, D = 7, DS = 10, PH = 11, AMP = 12, BEND = 13, ROLL = 14, SIZE = 15, SEED = 16, FEAR = 17,
  FLOOR = 18, DR = 19, AUX = 22, AUX2 = 23, SO = 24, ARCH = 27, FLASH = 28, STRIDE = 29;
const TAU = Math.PI * 2;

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
  circle: { ...school, sep: 1.1, wAli: 0.6, wCoh: 0.2, wSlot: 0, field: 2, wField: 0.9, ring: 0.7, shape: [1, 0.4], loose: 0.85, pace: 0.8, roam: 5, wander: 0.15 },
  wheel: { ...school, sep: 1.3, nb: 4, wAli: 0.6, wCoh: 0.25, wSlot: 0, field: 2, wField: 0.9, ring: 0.9, shape: [1, 0.2], loose: 0.97, pace: 0.9, roam: 4, wander: 0.1 },
  ball: { ...school, sep: 0.8, nb: 2.6, wSep: 1.8, wAli: 1.0, wCoh: 0.6, wLeash: 4, wSlot: 0, field: 2, wField: 0.8, shape: [1, 0.8], loose: 0.4, pace: 0.9, roam: 10, wander: 0.25, pulse: 0.16, flick: 9, tilt: 0.9, maxPitch: 0.7 },
  swarm: { ...school, sep: 1.0, nb: 2.5, wSep: 1.4, wAli: 0.25, wCoh: 0.2, wSlot: 0, field: 0, shape: [1, 0.6], pace: 0.45, roam: 4, wander: 0.9 },
  hover,
  ledge: { ...hover, shape: [1, 0.35], dart: 30 },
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
  barracuda: 'watch', tarpon: 'pack', snook: 'hover', goliath_grouper: 'lurk', mahi: 'pack', green_moray: 'den',
  southern_stingray: 'rest', cownose: 'pack', manta: 'glide', nurse: 'rest', whale_shark: 'glide',
};
// species that flash now and then whatever they are doing
const FLICK = { lookdown: 16, tarpon: 24, sardine: 9 };
// A wave of turning (or of alarm) through a school, in units a second, and how long one fish takes to roll through its flash
const WAVE = { turn: 9, alarm: 15, roll: 0.62, again: 2.6 };

// scratch for the neighbour search (one school at a time)
const HASH_N = 1024, HASH_MASK = HASH_N - 1;
const _head = new Int32Array(HASH_N);
let _next = new Int32Array(512), _cx = new Int32Array(512), _cy = new Int32Array(512), _cz = new Int32Array(512);
const GN = 7; // ground cache nodes per side
const _v = new THREE.Vector3(), _sph = new THREE.Sphere(), _frustum = new THREE.Frustum(), _pm = new THREE.Matrix4();
const _hit = new THREE.Vector3();
const _col = new THREE.Color(), _sand = new THREE.Color(0x8a7a5a); // (sand in suspension: a murky tan, not the bright beach)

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
    this.seed = 1;
    this.game = null;
    this.prev = new WeakMap(); // last position of each threat, to know how fast it comes
    this.threats = [];
    this.wreck = [];
    this.reef = null;
    this.stats = { fish: 0, drawn: 0, awake: 0 };
    active = this;
  }

  // tier: the quality tier; seed: the world seed (both players of a co-op game see the same fish in the same places);
  // game: optional, for the camera (culling), the turtle (curious fish) and the sand puff of a startled ray
  async load(tier, seed = 1, game = null) {
    this.game = game;
    this.seed = seed >>> 0;
    this.density = !tier || tier.id === 'high' ? 1 : tier.id === 'medium' ? 0.6 : 0.3;
    try { this.kit = await loadSeaKit(tier); } catch (e) { console.warn('sea life models did not load', e); return false; }
    // the reef module knows where its rock is: fish keep above it, and the ones that live under ledges find them
    const rf = game && game.reef;
    this.reef = rf && rf.ready && typeof rf.rockY === 'function' && typeof rf.surface === 'function' ? rf : null;
    this.rnd = mulberry32(this.seed ^ 0x5ea11fe);
    this.taken = [];
    this.populate();
    for (const o of this.pending.splice(0)) this._spawn(o);
    return true;
  }

  get count() { let n = 0; for (const s of this.schools) n += s.n; return n; }

  // ------------------------------------------------------------------ adding and removing
  // { kind, count, center, radius, depth: [yMin, yMax], behaviour, seed } and optionally
  //   bottom: [lo, hi] (keep that far above the seabed instead of at a fixed depth), roam, face (heading, radians),
  //   box: { size: Vector3, yaw } (stay inside this room), shade (0 dark .. 1 sunlit), scale, loop, site (may enter the wreck site)
  // Returns a handle: { center (move it and the school follows), remove() }.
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
    const rnd = (s.rnd = mulberry32(((o.seed ?? this.seed) ^ (s.id * 7919 + 13)) >>> 0));
    s.scale = o.scale ?? 1;
    s.bl = sp.bl * M * s.scale;
    s.cruise = sp.cruise * s.bl * B.pace;
    s.anchor = s.center.clone();
    s.last = s.center.clone();
    s.target = s.center.clone();
    s.centroid = s.center.clone();
    s.bottom = o.bottom || null;
    const d = o.depth || [s.center.y - s.radius * B.shape[1], s.center.y + s.radius * B.shape[1]];
    let y0 = Math.min(d[0], d[1]), y1 = Math.max(d[0], d[1]);
    if (y1 > 0.01) { const t = -y1; y1 = -y0; y0 = t; } // given as depths below the surface
    s.yMin = y0; s.yMax = Math.min(y1, -0.3);
    s.roam = o.roam ?? B.roam;
    s.route = o.loop ? 'loop' : o.box ? 'fixed' : o.route || B.route;
    s.loop = o.loop ? { ...o.loop } : null;
    if (s.loop && !s.loop.w) s.loop.w = s.cruise * 0.9 / Math.max(s.loop.rx, s.loop.rz);
    s.site = !!o.site || !!o.box;
    s.visit = o.visit || null; s.visitT = 0;
    s.box = o.box ? makeBox(o.box) : null;
    s.shade = o.shade ?? 1;
    s.spin = rnd() < 0.5 ? -1 : 1;
    s.ph = rnd() * 100;
    const fa = (s.fa = o.face ?? rnd() * TAU);
    s.face = new THREE.Vector3(Math.sin(fa), 0, Math.cos(fa));
    s.dir = s.face.clone();
    s.wave = null; s.waveAt = -9;
    s.wait = 0; s.pause = 0; s.fear = 0; s.ext = s.radius; s.speed = 0;
    s.grid = null; s.clear = false; s.asleep = false; s.tick = 0;
    s.code = B.custom === 'rest' ? 1 : B.custom === 'den' ? 2 : BRAINS[B.custom] ? 3 : 0;
    s.flick = B.flick || FLICK[sp.id] || 0;
    const n = s.n, f = (s.f = new Float32Array(n * STRIDE));
    const Rh = s.radius * B.shape[0], Rv = s.radius * B.shape[1];
    for (let i = 0, k = 0; i < n; i++, k += STRIDE) {
      // a point inside the school's shape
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
      f[k + P] = x; f[k + P + 1] = Math.min(y, -0.3); f[k + P + 2] = z;
      const a = fa + (rnd() - 0.5) * (B.hold ? 0.7 : 1.6);
      f[k + H] = Math.sin(a); f[k + H + 1] = 0; f[k + H + 2] = Math.cos(a);
      f[k + D] = f[k + H]; f[k + D + 2] = f[k + H + 2];
      f[k + SIZE] = (0.86 + 0.28 * rnd()) * (rnd() < 0.12 ? 0.8 : 1);
      f[k + SPD] = f[k + DS] = B.hold ? 0 : s.cruise * f[k + SIZE];
      f[k + PH] = rnd() * TAU; f[k + AMP] = 0.6; f[k + SEED] = rnd();
      f[k + FLOOR] = -1e9;
      f[k + AUX] = (B.dart || s.flick || 10) * (0.2 + 1.3 * rnd());
    }
    if (s.code === 1) this._layDown(s);
    if (s.code === 2) this._digIn(s);
    if (s.code === 3) s.brain = BRAINS[B.custom](this, s);
    let b = this.batches.get(s.kind);
    if (!b) { b = new SwimBatch(this.scene, this.kit, sp, n); b.total = 0; this.batches.set(s.kind, b); }
    b.total += n;
    b.grow(b.total);
    s.batch = b;
  }

  // ------------------------------------------------------------------ who lives where
  // the bottom as it is drawn, with the reef's rock on it
  _top(x, z) {
    const r = this.reef;
    if (!r) return seabedY(x, z);
    const g = r.surface(x, z), k = r.rockY(x, z);
    return k > g ? k : g;
  }
  // the same for who swims through the arch and not over it: the sand under it
  _under(x, z) {
    const w = this.reef && this.reef.places && this.reef.places.window;
    return w && Math.abs(x - w.x) < 4.9 && Math.abs(z - w.z) < 7 ? this.reef.surface(x, z) : this._top(x, z);
  }
  // how far the rock stands above the sand here (0 on sand)
  _rock(x, z) {
    const r = this.reef;
    if (!r) return 0;
    const k = r.rockY(x, z);
    return k > -1e8 ? Math.max(0, k - r.surface(x, z)) : 0;
  }

  // A place to live between z0 and z1: 'ledge' the sand at the foot of a rock face (with the way out from it),
  // 'top' the crown of the reef, 'flat' open sand, 'any' anywhere. Seeded, clear of the wreck site, apart from the others.
  _spot(type, z0, z1, minD = 22, xr = 140) {
    const rnd = this.rnd, reef = this.reef;
    const forms = reef && reef.forms ? reef.forms.filter((F) => F.z > z0 - 6 && F.z < z1 + 6 && Math.abs(F.x) < xr) : [];
    let best = null, bestS = -1e9;
    for (let t = 0; t < 44; t++) {
      let x, z;
      if (forms.length && type !== 'flat' && t < 36 && (type !== 'any' || t % 3)) {
        // reef fish live on the reef: look around the ledges and outcrops first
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
        // sand here, rock rising close by: the foot of a ledge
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
    const cnt = (n) => Math.max(1, Math.round(n * Dn)); // fish in a school
    const grp = (n) => Math.max(1, Math.round(n * Dn)); // how many small groups
    const V = (x, y, z) => new THREE.Vector3(x, y, z);
    const add = (kind, count, sp, y, radius, extra) => this.addSchool({ kind, count, center: V(sp.fx, y, sp.fz), radius, ...extra });
    const onBottom = (kind, count, type, z0, z1, radius, band, extra = {}, minD) => {
      const sp = this._spot(type, z0, z1, minD);
      // (a moray with no rock to hide in stays away)
      if (kind === 'green_moray' && this.reef && !sp.rocky) return null;
      if (type === 'ledge') {
        // live a little out from the rock face, lined up along it; `out` is the way from the rock to open sand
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

    // `visit: [z0, z1]` marks a school that keeps the turtle company along that stretch of sea: when she has
    // left it far behind in the haze, it turns up again somewhere ahead of her (see _revisit)
    const SHORE = [-78, -28], REEF = [-415, -85], SARG = [-715, -425], OPEN = [-1040, -735], DEEP = [-1340, -1070];

    // --- the shallows: pinfish over the grass, clouds of glass minnows under the surface, snook nosing into the current
    for (let i = 0; i < 3; i++) onBottom('pinfish', cnt(26), 'flat', -76, -38, 4.2, [0.35, 1.5]);
    // (the second cloud is the ribbon that goes before her on her first way out: reef-life.js)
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
    // --- the great schools of the reef. Never two in one place, always one not far ahead of her. (scale: full grown ones, as long as
    // the species gets. From behind a turtle the everyday size is a handful of specks)
    onBottom('blue_tang', cnt(240), 'any', -330, -115, 10.5, [1.4, 6.5], { behaviour: 'river', visit: REEF, scale: 1.45 }, 40);
    onBottom('french_grunt', cnt(350), 'any', -300, -100, 10.0, [1.2, 6.0], { behaviour: 'river', visit: REEF, scale: 1.5 }, 40);
    onBottom('yellowtail_snapper', cnt(140), 'any', -400, -150, 11.5, [2.5, 9.5], { behaviour: 'river', visit: REEF, scale: 1.2 }, 40);
    onBottom('lookdown', cnt(300), 'flat', -400, -130, 10.5, [1.4, 7.0], { behaviour: 'river', visit: REEF, scale: 1.3 }, 40);
    atDepth('sardine', cnt(520), -380, -180, 7.6, [-9, -2.5], { visit: REEF, scale: 2.1 });
    for (let i = 0; i < grp(3); i++) onBottom('barracuda', 1, 'any', -415, -300, 1, [3, 6], {}, 30);
    for (let i = 0; i < grp(3); i++) onBottom('green_moray', 1, 'ledge', -400, -100, 1, [0, 0], { off: 0 }, 16);
    for (let i = 0; i < grp(4); i++) onBottom('southern_stingray', 1, 'flat', -400, -90, 1, [0, 0], {}, 14);
    onBottom('nurse', Dn < 0.5 ? 1 : 2, 'ledge', -380, -150, 1.6, [0, 0], { off: 1.5 });
    // cownose rays on migration: a loose squadron flying a long circuit along the coast, just under the surface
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
    // (the whale shark swings wide of the play area: most dives never meet it)
    this.addSchool({ kind: 'whale_shark', count: 1, center: V(0, -9, -900), radius: 6, depth: [-16, -5], loop: { cx: 700, cz: -900, rx: 640, rz: 110, y: -9, ya: 3, a: rnd() * TAU } });

    // --- the escarpment: lanternfish, each with its row of lights
    for (let i = 0; i < 4; i++) atDepth('lanternfish', cnt(60), -1330, -1090, 4.5, [-150, -112], { scale: 1.5, visit: i < 2 ? DEEP : null }, 110);

    // --- the fish that live at the five places, and the big ones on her way (reef-life.js)
    populateReefLife(this);

    // until the wreck's rooms are handed over (populateWreck), only the company a wreck keeps on the outside
    this._wreckOutside(V(WRECK_SITE.x, WRECK_SITE.floor + 19, WRECK_SITE.z), V(Math.sin(WRECK_SITE.yaw), 0, Math.cos(WRECK_SITE.yaw)), 65, null);
  }

  // What gathers around a wreck whether or not anyone has mapped its rooms: spadefish wheeling over it,
  // barracuda hanging above the deck, sergeant majors on the deck, tarpon passing.
  // mid: the middle of the ship at its highest point; along: unit vector down its keel; deckAt(t): deck height at t along it
  _wreckOutside(mid, along, length, deckAt) {
    const Dn = this.density, out = this.wreck;
    const at = (t, up) => new THREE.Vector3(mid.x + along.x * t * length * 0.5, (deckAt ? deckAt(t * length * 0.5) : mid.y) + up, mid.z + along.z * t * length * 0.5);
    out.push(this.addSchool({ kind: 'spadefish', count: Math.round(70 * Dn), center: new THREE.Vector3(mid.x, mid.y + 5, mid.z), radius: 11, depth: [mid.y + 2.5, mid.y + 8], behaviour: 'circle', site: true }));
    for (const t of Dn < 0.5 ? [0.45] : [-0.6, 0.2, 0.62]) { const p = at(t, 2.6); out.push(this.addSchool({ kind: 'barracuda', count: 1, center: p, radius: 1, depth: [p.y - 1.2, p.y + 2], site: true })); }
    for (const t of [-0.4, 0.5]) { const p = at(t, 1.7); out.push(this.addSchool({ kind: 'sergeant_major', count: Math.round(22 * Dn), center: p, radius: 3.2, depth: [p.y - 1.1, p.y + 1.4], site: true })); }
    // (tarpon wheel wide around the hull, not through it)
    out.push(this.addSchool({ kind: 'tarpon', count: Math.max(3, Math.round(6 * Dn)), center: new THREE.Vector3(mid.x, mid.y - 6, mid.z), radius: Math.max(34, length * 0.6), depth: [mid.y - 11, mid.y - 2], roam: 4, site: true, behaviour: 'wheel' }));
  }

  // rooms: [{ name, center: Vector3 (world), size: Vector3 (across, up, along the ship: its own axes), fish, dark }].
  // `fish` is the level artist's hint: 'glass_minnows' | 'snapper' | 'grouper' | 'nurse_shark' | 'none'.
  // opts.matrix: the ship's world matrix (for its heading and list); without it WRECK_SITE's yaw and list are used.
  // Replaces whatever a previous call (or the stand-in made at load) put at the wreck. Returns the handles.
  populateWreck(rooms, opts = {}) {
    for (const s of this.wreck) if (s) s.remove();
    const out = (this.wreck = []);
    if (!rooms || !rooms.length || !this.kit) return out;
    const Dn = this.density;
    const frame = opts.matrix ? { matrix: opts.matrix } : { yaw: opts.yaw ?? WRECK_SITE.yaw, list: opts.list ?? WRECK_SITE.list };
    const B = makeBox({ size: new THREE.Vector3(1, 1, 1), ...frame });
    const X = new THREE.Vector3(B.Xx, B.Xy, B.Xz), Y = new THREE.Vector3(B.Yx, B.Yy, B.Yz), Z = new THREE.Vector3(B.Zx, B.Zy, B.Zz);
    // the ship's length along her keel, and how high the deck stands at each point along it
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
        // grunts pack the holds by day; snapper take the smaller rooms
        const hold = /hold/.test(r.name || '');
        out.push(this.addSchool({ kind: hold ? 'french_grunt' : 'yellowtail_snapper', count: clamp(Math.round(vol / (hold ? 22 : 30) * Dn), 4, hold ? 60 : 16), center: r.center, radius: Math.min(r.size.x, r.size.z) * 0.4, box, shade, behaviour: 'ledge', face: Math.atan2(Z.x, Z.z) }));
      } else if (want === 'grouper') {
        const c = floorAt(0, 0, 1.6);
        out.push(this.addSchool({ kind: 'goliath_grouper', count: 1, center: c, radius: 1, box: { size: new THREE.Vector3(r.size.x * 0.5, 1.6, r.size.z * 0.5), ...frame }, shade, face: Math.atan2(X.x, X.z) }));
      } else if (want === 'nurse_shark') {
        // along the longer way of the room, on its floor
        const ax = r.size.x > r.size.z ? X : Z, c = floorAt(0, 0, 0);
        out.push(this.addSchool({ kind: 'nurse', count: 1, center: c, radius: 0.5, shade, face: Math.atan2(ax.x, ax.z), floor: c.y, up: Y, site: true }));
      }
      const fy = r.center.y - Y.y * r.size.y * 0.5;
      if (!low || fy < low.fy) low = { r, fy, floorAt };
    }
    if (low) {
      // the moray's hole is in the lowest floor, hard against the low side: its body goes down through the plates into the sand
      const r = low.r, p = low.floorAt(r.size.x * 0.36, -r.size.z * 0.28, 0);
      out.push(this.addSchool({ kind: 'green_moray', count: 1, center: p, radius: 0.5, shade: clamp(1 - (r.dark ?? 0.5), 0, 1), floor: p.y, face: Math.atan2(-X.x, -X.z), site: true }));
    }
    return out;
  }

  // nearest group of a kind to a point (for tests and capture spots)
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
    // well above everything nearby: no need to ask again fish by fish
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

  // ------------------------------------------------------------------ where the school's middle goes
  _pickTarget(s) {
    const rnd = s.rnd, c = s.center, Rv = s.radius * s.B.shape[1], T = this.turtle;
    // a visiting school's wanderings tend to cross the turtle's path, some way ahead of her
    const cross = s.visit && T && T.y < -1 && (T.x - c.x) ** 2 + (T.z - c.z) ** 2 < 70 * 70;
    for (let t = 0; t < 8; t++) {
      const a = rnd() * TAU, d = Math.sqrt(rnd()) * s.roam;
      let x = c.x + Math.cos(a) * d, z = c.z + Math.sin(a) * d;
      if (cross && t < 5 && rnd() < 0.7) {
        const ahead = 8 + rnd() * 20, side = (rnd() - 0.5) * 22;
        x = T.x + T.dx * ahead + T.dz * side; z = T.z + T.dz * ahead - T.dx * side;
      }
      if (Math.abs(x) > 200 || z > -22) continue;
      if (!s.site && siteMask(x, z) > 0.3) continue;
      const g = this._top(x, z);
      let y;
      if (s.bottom) y = g + (s.bottom[0] + s.bottom[1]) / 2;
      else {
        const lo = Math.max(s.yMin + Rv * 0.5, g + Rv * 0.7 + 0.8), hi = s.yMax - Rv * 0.5;
        if (lo > hi + 2) continue;
        y = lo >= hi ? lo : lo + rnd() * (hi - lo);
      }
      s.target.set(x, Math.min(y, -0.5), z);
      s.wait = d / Math.max(0.2, s.cruise) + 6 + rnd() * 8;
      if (s.B.grand) {
        s.wait = Math.min(s.wait, 5 + rnd() * 5);
        const a = s.anchor, l = Math.hypot(x - a.x, z - a.z) || 1, nx = (x - a.x) / l, nz = (z - a.z) / l;
        if (nx * s.dir.x + nz * s.dir.z < 0.86) this._wave(s, nx, nz);
      }
      return;
    }
    s.target.copy(c);
    s.wait = 5;
  }

  // The first fish have turned: the turn runs back through the rest of them. (nx, nz): the new way
  _wave(s, nx, nz) {
    const ox = s.dir.x, oz = s.dir.z, l = Math.hypot(ox, oz) || 1, R = s.ext || s.radius, c = s.centroid;
    s.wave = { t: this.now, x: c.x + ox / l * R, y: c.y, z: c.z + oz / l * R, nx: -ox / l, nz: -oz / l, ox, oy: s.dir.y, oz, sp: WAVE.turn, side: ox * nz - oz * nx > 0 ? 1 : -1, k: 1, ring: false };
    s.waveAt = this.now;
    s.dir.set(nx, s.dir.y * 0.3, nz).normalize();
  }
  // Something is among them: the flash goes out from there in a ring
  _alarm(s, x, y, z, k) {
    s.wave = { t: this.now, x, y, z, nx: 0, nz: 0, ox: s.dir.x, oy: s.dir.y, oz: s.dir.z, sp: WAVE.alarm, side: s.rnd() < 0.5 ? 1 : -1, k, ring: true };
    s.waveAt = this.now;
  }

  // A school the turtle has left behind in the haze takes up a new home ahead of her, still out of sight,
  // so that the sea she swims through is never empty for long. Only inside the stretch it belongs to.
  _revisit(s, camPos, drawR, turtle) {
    const [z0, z1] = s.visit, rnd = s.rnd;
    if (camPos.y > -0.5 || camPos.z < z0 - 25 || camPos.z > z1 + 25) return false;
    for (let t = 0; t < 6; t++) {
      // ahead of where she is going if she is going anywhere, else any side
      const a = turtle && turtle.spd > 1 ? Math.atan2(turtle.dx, turtle.dz) + (rnd() - 0.5) * 0.9 : rnd() * TAU;
      // (far enough that a fish is a speck in the haze, near enough that she gets there)
      const d = Math.max(52, drawR * (0.8 + 0.1 * rnd()));
      const x = camPos.x + Math.sin(a) * d, z = camPos.z + Math.cos(a) * d;
      // (one great school at a time in one place)
      if (s.B.grand && this.schools.some((q) => q !== s && q.B.grand && q.f && (q.anchor.x - x) ** 2 + (q.anchor.z - z) ** 2 < 34 * 34)) continue;
      if (Math.abs(x) > 175 || z < z0 || z > z1 || siteMask(x, z) > 0.3) continue;
      const g = this._top(x, z), Rv = s.radius * s.B.shape[1];
      let y;
      if (s.bottom) y = g + (s.bottom[0] + s.bottom[1]) / 2;
      else {
        const lo = Math.max(s.yMin + Rv * 0.5, g + Rv * 0.7 + 0.8), hi = s.yMax - Rv * 0.5;
        if (lo > hi + 2) continue;
        // near her own depth when the school's range allows it
        y = clamp(camPos.y + (rnd() - 0.5) * 6, lo, Math.max(lo, hi));
      }
      s.center.set(x, Math.min(y, -0.6), z);
      s.anchor.copy(s.center); s.target.copy(s.center); s.centroid.copy(s.center);
      s.wait = 0; s.grid = null;
      return true;
    }
    return false;
  }

  _moveAnchor(s, dt, time, turtle) {
    const a = s.anchor, B = s.B;
    // the handle's center is home: if someone moved it, go along
    if (s.route === 'fixed') {
      a.copy(s.center);
      if (B.sway) { const an = s.fa + Math.sin(time * 0.09 + s.ph) * B.sway; s.face.set(Math.sin(an), 0, Math.cos(an)); }
      return;
    }
    if (s.route === 'loop') {
      const L = s.loop;
      L.a += L.w * dt;
      const ca = Math.cos(L.a), sa = Math.sin(L.a);
      a.set(L.cx + L.rx * ca, L.y + (L.ya || 0) * Math.sin(L.a * 2.3 + s.ph), L.cz + L.rz * sa);
      s.dir.set(-L.rx * sa, 0, L.rz * ca).normalize();
      s.speed = Math.hypot(L.rx * sa, L.rz * ca) * Math.abs(L.w);
      return;
    }
    if (s.pause > 0) { s.pause -= dt; s.speed = 0; return; }
    s.wait -= dt;
    if (s.route === 'follow' && turtle && turtle.y < -1.5) {
      // yellowtail come over to look: they trail her a few lengths back and to one side, never close
      const dx = turtle.x - s.center.x, dz = turtle.z - s.center.z;
      if (dx * dx + dz * dz < 42 * 42) {
        let bx = a.x - turtle.x, bz = a.z - turtle.z;
        const bl = Math.hypot(bx, bz) || 1;
        bx /= bl; bz /= bl;
        if (turtle.spd > 0.6) { bx = bx * 0.4 - turtle.vx / turtle.spd * 0.6; bz = bz * 0.4 - turtle.vz / turtle.spd * 0.6; }
        const keep = 5.5 + turtle.r * 0.5 + s.radius * 0.5;
        const g = groundHeight(a.x, a.z);
        s.target.set(turtle.x + bx * keep + bz * s.spin * 2.5, clamp(turtle.y + 1.6, g + 2.2, -1.5), turtle.z + bz * keep - bx * s.spin * 2.5);
        s.wait = 2;
      }
    }
    _v.copy(s.target).sub(a);
    const dist = _v.length();
    if (dist < 1.2 || s.wait <= 0) {
      if (s.route === 'hop' && dist < 1.2) s.pause = 3 + s.rnd() * 6;
      this._pickTarget(s);
      _v.copy(s.target).sub(a);
    }
    const l = _v.length() || 1;
    const k = 1 - Math.exp(-0.7 * dt);
    s.dir.x += (_v.x / l - s.dir.x) * k; s.dir.y += (_v.y / l - s.dir.y) * k; s.dir.z += (_v.z / l - s.dir.z) * k;
    s.dir.normalize();
    // wait for the fish: the middle never runs away from its school
    const lag = a.distanceTo(s.centroid);
    const sp = s.cruise * 0.8 * (1 + s.fear) * (1 - 0.85 * smoothstep(s.radius * 0.5, s.radius * 1.6, lag)) * Math.min(1, dist / 3 + 0.15);
    s.speed = sp;
    a.addScaledVector(s.dir, sp * dt);
    if (s.bottom && s.grid) a.y += (this._groundAt(s, a.x, a.z) + (s.bottom[0] + s.bottom[1]) / 2 - a.y) * Math.min(1, dt * 2);
  }

  // ------------------------------------------------------------------ what each fish wants (not every frame)
  // part: only every part-th fish this time (a big school is thought through over several frames, never all at once)
  _steer(s, dts, time, turtle, part = 1) {
    const f = s.f, n = s.n, B = s.B, bl = s.bl, W = s.wave, wt = W ? (time - W.t) * W.sp : 0;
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
    const near = s.camDist < 45;
    let fearSum = 0;
    this.tickN = (this.tickN | 0) + 1;
    for (let i = from, o = from * STRIDE; i < n; i += part, o += STRIDE * part) {
      const px = f[o], py = f[o + 1], pz = f[o + 2], fx = f[o + 3], fy = f[o + 4], fz = f[o + 5];
      const seed = f[o + SEED], size = f[o + SIZE];
      let fear = f[o + FEAR];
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
        accx += (alx * ic - fx) * B.wAli; accy += (aly * ic - fy) * B.wAli; accz += (alz * ic - fz) * B.wAli;
        const kc = B.wCoh * ic * inv * (1 + s.fear);
        accx += cox * kc; accy += coy * kc; accz += coz * kc;
        // alarm runs through a school faster than the thing that caused it
        const af = nf * ic * 0.85;
        if (af > fear) fear += (af - fear) * 0.5;
      }
      // --- the seabed and the surface
      let floor = -1e9;
      if (!box && !s.clear) floor = this._groundAt(s, px, pz) + 0.22 + bl * size * 0.45;
      f[o + FLOOR] = floor;
      let lo = floor, hi = topY;
      if (bottom) { lo = floor + bottom[0]; hi = Math.min(hi, floor + bottom[1] + 0.3); }
      else if (!box) { if (s.yMin > lo) lo = s.yMin; if (s.yMax < hi) hi = s.yMax; }
      const m = 0.6 + bl;
      if (py < lo + m) accy += 2.2 * (lo + m - py) / m;
      if (py > hi - m) accy -= 2.2 * (py - hi + m) / m;
      // --- staying with the group
      const ex = px - ax, ey = py - ay, ez = pz - az;
      let hold = false, ds = cruise * size;
      let rbx = 0, rby = 0, rbz = 0, slid = false, mineY = 0;
      if (box) {
        // where it is in the room's own frame; the walls, floor and ceiling shoulder it back in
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
        // a place of its own in the group
        const slx = ax + f[o + SO], slz = az + f[o + SO + 2];
        const sly = bottom ? this._groundAt(s, slx, slz) + lerp(bottom[0], bottom[1], f[o + SO + 1]) + 0.3 : Math.max(ay + f[o + SO + 1], floor);
        const tx = slx - px, ty = Math.min(sly, hi) - py, tz = slz - pz;
        const far = Math.sqrt(tx * tx + ty * ty + tz * tz);
        if (fear > 0.12) ds = cruise * size * 1.2;
        else if (far > 2.4 * bl + 0.3) {
          const k = 1.6 / far;
          accx += tx * k; accy += ty * k; accz += tz * k;
          ds = cruise * size * Math.min(1, 0.35 + far / (6 * bl));
        } else {
          hold = true;
          // (where it points is its own business: neighbours only make it shuffle sideways)
          accx *= 0.15; accz *= 0.15; accy = 0;
          let hx = facex, hz = facez;
          if (B.watch && turtle) {
            // a barracuda keeps the turtle in the corner of its eye
            const wx = turtle.x - px, wz = turtle.z - pz, wd = Math.hypot(wx, wz);
            if (wd < 34 && wd > 0.5) { const an = (seed < 0.5 ? -0.55 : 0.55); const c = Math.cos(an), sn = Math.sin(an); hx = (wx * c + wz * sn) / wd; hz = (-wx * sn + wz * c) / wd; }
          } else { const an = (seed - 0.5) * 0.7 + Math.sin(time * 0.23 + seed * 40) * 0.25; const c = Math.cos(an), sn = Math.sin(an); const t = hx * c + hz * sn; hz = -hx * sn + hz * c; hx = t; }
          accx += hx * B.wField; accz += hz * B.wField;
          accy += (0 - fy) * 0.8;
          ds = cruise * size * 0.04;
          // scull back to the slot, and off a neighbour that is too close
          let kx = tx * 0.9 + sx * bl * 0.5, ky = ty * 0.9 + sy * bl * 0.5 + Math.sin(time * 0.6 + seed * 50) * 0.04 * bl, kz = tz * 0.9 + sz * bl * 0.5;
          const kl = Math.sqrt(kx * kx + ky * ky + kz * kz), kmax = 0.6 * bl;
          if (kl > kmax) { const q = kmax / kl; kx *= q; ky *= q; kz *= q; }
          f[o + DR] = kx; f[o + DR + 1] = ky; f[o + DR + 2] = kz;
        }
        if (B.dart) {
          f[o + AUX] -= dts;
          if (f[o + AUX] <= 0) {
            // a small move to a new spot nearby
            f[o + AUX] = B.dart * (0.4 + 1.2 * s.rnd());
            const jx = f[o + SO] + (s.rnd() - 0.5) * Rh * 0.7, jz = f[o + SO + 2] + (s.rnd() - 0.5) * Rh * 0.7;
            const lim = box ? Math.min(box.hx, box.hz) * 0.7 : Rh;
            if (jx * jx + jz * jz < lim * lim) { f[o + SO] = jx; f[o + SO + 2] = jz; }
          }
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
        if (q > B.loose) {
          const gl = Math.sqrt(gx * gx + gy * gy + gz * gz) || 1e-6;
          const k = Math.min(5, B.wLeash * (q - B.loose) / (1 - B.loose)) / gl;
          accx -= gx * k; accy -= gy * k; accz -= gz * k;
          ds *= 1 + Math.min(1.2, q - B.loose) * 0.7; // a straggler hurries
        }
        if (B.wSlot && !box) {
          // its usual place in the school, loosely kept: abreast and stacked, not all in one another's wake
          const k = B.wSlot / Rh;
          accx += (f[o + SO] - ex) * k; accz += (f[o + SO + 2] - ez) * k;
          if (!bottom) accy += (f[o + SO + 1] - ey) * k;
        }
        if (B.field === 1) {
          // (the way the school goes now, or, where the turn has not come through yet, the way it was going)
          const old = W && !W.ring && wt < (px - W.x) * W.nx + (pz - W.z) * W.nz;
          accx += (old ? W.ox : dirx) * B.wField * moving; accy += (old ? W.oy : diry) * B.wField * moving; accz += (old ? W.oz : dirz) * B.wField * moving;
          if (moving < 0.95) {
            // nowhere to go for now: the school idles in a slow wheel where it is
            const eh = Math.sqrt(ex * ex + ez * ez) || 1e-6, w = B.wField * (1 - moving);
            accx += -ez / eh * s.spin * w; accz += ex / eh * s.spin * w;
            const k = (eh - 0.6 * Rh) / Rh * (1 - moving) / eh;
            accx -= ex * k; accz -= ez * k;
            ds *= 0.55 + 0.45 * moving;
          }
          if (s.pause > 0) { accy -= 0.45; ds *= 0.3; } // nose down, nibbling
        } else if (B.field === 2) {
          if (B.tilt) {
            // a ball, not a wheel: every fish circles the middle the same way round, but each on its own tilted ring
            const an = seed * TAU, tx = Math.sin(an) * B.tilt, tz = Math.cos(an) * B.tilt;
            let cx = ez - tz * ey, cy = tz * ex - tx * ez, cz = tx * ey - ex;
            const cl = (Math.sqrt(cx * cx + cy * cy + cz * cz) || 1e-6) / (s.spin * B.wField);
            accx += cx / cl; accy += cy / cl; accz += cz / cl;
          } else {
            const eh = Math.sqrt(ex * ex + ez * ez) || 1e-6;
            accx += -ez / eh * s.spin * B.wField; accz += ex / eh * s.spin * B.wField;
            if (B.ring) { const k = (eh - B.ring * Rh) / Rh * 1.2 / eh; accx -= ex * k; accz -= ez * k; }
          }
        }
      }
      // --- danger: peel off to the side it is not going, and close again behind it
      for (let t = 0; t < nth; t++) {
        const T = th[t];
        const dx = px - T.x, dy = py - T.y, dz = pz - T.z;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (B.grand && T.turtle && d2 < T.room * T.room) {
          // a great school makes room for her: a hollow the shape of her way through it, closing again behind her tail. They slide aside
          // on their fins as much as they swim, so it opens at any speed and nobody has to flee
          const d = Math.sqrt(d2) || 1e-4, w = 1 - d / T.room, al = dx * T.dx + dy * T.dy + dz * T.dz;
          let qx = dx, qy = dy, qz = dz;
          if (T.spd > 0.6) { const m = al > 0 ? 0.92 : 0.5; qx -= al * T.dx * m; qy -= al * T.dy * m; qz -= al * T.dz * m; }
          let ql = Math.sqrt(qx * qx + qy * qy + qz * qz);
          if (ql < 0.25) { const an = seed * TAU; qx += Math.cos(an) * (T.dz || 1); qz -= Math.cos(an) * T.dx; qy += Math.sin(an); ql = Math.sqrt(qx * qx + qy * qy + qz * qz) || 1e-4; }
          qx /= ql; qy /= ql; qz /= ql;
          const v = Math.min(5.5, (0.7 + T.spd * 0.95) * Math.sqrt(w) * 1.5);
          f[o + DR] = f[o + DR] * 0.35 + qx * v; mineY = qy * v * 0.75; f[o + DR + 2] = f[o + DR + 2] * 0.35 + qz * v;
          slid = true;
          // the nose goes round her, not away from her
          accx += qx * w * 2.2 + (T.spd > 0.6 && al > 0 ? T.dx * -0.4 * w : 0); accy += qy * w; accz += qz * w * 2.2 + (T.spd > 0.6 && al > 0 ? T.dz * -0.4 * w : 0);
          if (w > 0.3) { among++; amongX = T.x; amongY = T.y; amongZ = T.z; }
        }
        if (d2 > T.reach2) continue;
        const d = Math.sqrt(d2) || 1e-4;
        const w = 1 - d / T.reach;
        let ox = dx / d, oy = dy / d * 0.6, oz = dz / d;
        if (T.spd > 0.8) {
          const al = dx * T.dx + dy * T.dy + dz * T.dz;
          let qx = dx - al * T.dx, qy = dy - al * T.dy, qz = dz - al * T.dz;
          let ql = Math.sqrt(qx * qx + qy * qy + qz * qz);
          if (ql < 0.15 * T.reach) { // dead ahead: each fish picks its own side
            const an = seed * TAU; qx += (Math.cos(an) * T.dz) * 0.3 * T.reach; qz += (-Math.cos(an) * T.dx) * 0.3 * T.reach; qy += Math.sin(an) * 0.2 * T.reach;
            ql = Math.sqrt(qx * qx + qy * qy + qz * qz) || 1e-4;
          }
          const ahead = al > 0 ? 1 : 0.35;
          ox = (ox * 0.5 + qx / ql) * ahead; oy = (oy * 0.5 + qy / ql * 0.7) * ahead; oz = (oz * 0.5 + qz / ql) * ahead;
        }
        const k = w * w * 5.0 * T.scare + w * 1.2;
        accx += ox * k; accy += oy * k; accz += oz * k;
        const sc = w * T.scare;
        if (sc > fear) fear = sc;
        hold = false;
      }
      if (fear > 0.12 && B.watch && f[o + AUX2] <= 0) {
        // bolted: it will settle somewhere else along the reef
        f[o + AUX2] = 6;
        const an = s.rnd() * TAU;
        f[o + SO] += Math.cos(an) * 11; f[o + SO + 2] += Math.sin(an) * 11;
      }
      if (f[o + AUX2] > 0 && B.watch) f[o + AUX2] -= dts;
      // --- rocks and coral heads (only where someone is close enough to see a fish go through one)
      if (near && !box) {
        _hit.set(px, py, pz);
        const hn = resolveCollider(_hit, bl * 0.4);
        if (hn) { accx += hn.x * 2.5; accy += hn.y * 2.5; accz += hn.z * 2.5; f[o + DR] += (_hit.x - px) * 4; f[o + DR + 1] += (_hit.y - py) * 4; f[o + DR + 2] += (_hit.z - pz) * 4; }
      }
      // --- restlessness: each fish has its own slow mind
      const wn = (Math.sin(time * 0.83 + seed * 61.3) + Math.sin(time * 0.37 + seed * 17.9)) * B.wander;
      accx += -fz * wn; accz += fx * wn;
      accy += Math.sin(time * 0.53 + seed * 29.1) * B.wander * 0.3;
      if (!hold) {
        // a fish changes depth with its fins and its swim bladder as much as by pointing up or down
        if (!slid) { f[o + DR] *= 0.5; f[o + DR + 2] *= 0.5; }
        f[o + DR + 1] = mineY + (accy > 1.5 ? 1.5 : accy < -1.5 ? -1.5 : accy) * 0.3 * bl;
        accy *= 0.4;
      }
      // --- the heading it turns toward, and how hard it swims
      let dx = fx * 1.2 + accx, dy = fy * 1.2 + accy, dz = fz * 1.2 + accz;
      const dl = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
      dx /= dl; dy /= dl; dz /= dl;
      f[o + D] = dx; f[o + D + 1] = dy; f[o + D + 2] = dz;
      // (slow into a hard turn, sprint when frightened)
      const facing = dx * fx + dy * fy + dz * fz;
      f[o + DS] = ds * (0.55 + 0.45 * Math.max(0, facing)) * (0.9 + 0.2 * seed) * (1 + 2.6 * fear) * (hold ? 1 : 1 + 0.5 * s.fear);
      f[o + FEAR] = fear;
      fearSum += fear;
    }
    s.fear += (fearSum * part / n - s.fear) * 0.5;
    if (among > 1 && time - s.waveAt > WAVE.again * (1 - 0.4 * s.fear)) this._alarm(s, amongX, amongY, amongZ, clamp(0.55 + (turtle ? turtle.spd : 0) * 0.1, 0.55, 1));
  }

  // ------------------------------------------------------------------ every frame: turn, swim, beat the tail
  _integrate(s, dt, time) {
    const f = s.f, n = s.n, sp = s.sp, B = s.B, bl = s.bl;
    const turn = sp.turn, topY = -0.25 - bl * 0.25;
    const fdec = Math.exp(-dt / 1.3), kb = 1 - Math.exp(-9 * dt), kr = 1 - Math.exp(-6 * dt), ka = 1 - Math.exp(-5 * dt);
    const invBl = 1 / bl, flick = s.flick, fd = bl > 1.6 ? 1.8 : 0.5; // (a tarpon rolls slowly, a sardine flicks)
    const W = s.wave, wt = W ? time - W.t : 0, wd = bl > 1.2 ? WAVE.roll * 1.6 : WAVE.roll;
    if (W && wt > 7) s.wave = null;
    let cx = 0, cy = 0, cz = 0, ext = 0;
    const ax = s.anchor.x, ay = s.anchor.y, az = s.anchor.z;
    for (let i = 0, o = 0; i < n; i++, o += STRIDE) {
      const fear = f[o + FEAR];
      let fx = f[o + 3], fy = f[o + 4], fz = f[o + 5];
      const k = 1 - Math.exp(-turn * (1 + 2.5 * fear) * dt);
      let nx = fx + (f[o + D] - fx) * k, ny = fy + (f[o + D + 1] - fy) * k, nz = fz + (f[o + D + 2] - fz) * k;
      let l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
      nx /= l; ny /= l; nz /= l;
      const mp = Math.sin(B.maxPitch * (1 + fear));
      if (ny > mp || ny < -mp) {
        ny = ny > 0 ? mp : -mp;
        const hl = Math.sqrt(nx * nx + nz * nz) || 1e-5, q = Math.sqrt(1 - ny * ny) / hl;
        nx *= q; nz *= q;
      }
      // how fast the nose is swinging round (toward its left is positive)
      const h2 = fx * fx + fz * fz;
      const yawRate = h2 > 1e-6 ? (fz * nx - fx * nz) / (h2 * dt) : 0;
      f[o + 3] = nx; f[o + 4] = ny; f[o + 5] = nz;
      let spd = f[o + SPD];
      spd += (f[o + DS] - spd) * (1 - Math.exp(-(2.2 + 5 * fear) * dt));
      f[o + SPD] = spd;
      let px = f[o] + (nx * spd + f[o + DR]) * dt, py = f[o + 1] + (ny * spd + f[o + DR + 1]) * dt, pz = f[o + 2] + (nz * spd + f[o + DR + 2]) * dt;
      const floor = f[o + FLOOR];
      if (py < floor) { py += (floor - py) * Math.min(1, dt * 6); if (f[o + 4] < 0.05) f[o + 4] = 0.05; }
      if (py > topY) py = topY;
      f[o] = px; f[o + 1] = py; f[o + 2] = pz;
      const size = f[o + SIZE];
      const bodies = spd * invBl / size; // body lengths per second
      let hz = sp.f0 + sp.f1 * bodies;
      if (hz > sp.fmax) hz = sp.fmax;
      let ph = f[o + PH] + TAU * hz * dt;
      if (ph > 6283.18) ph -= 6283.18;
      f[o + PH] = ph;
      const ampT = Math.min(1.35, 0.3 + 0.7 * bodies / sp.cruise + Math.min(0.3, Math.abs(yawRate) * 0.12));
      f[o + AMP] += (ampT - f[o + AMP]) * ka;
      let bend = yawRate * sp.bend;
      bend = bend > 0.55 ? 0.55 : bend < -0.55 ? -0.55 : bend;
      f[o + BEND] += (bend - f[o + BEND]) * kb;
      let roll = -yawRate * sp.bank;
      roll = roll > 0.45 ? 0.45 : roll < -0.45 ? -0.45 : roll;
      if (flick) {
        // a quick roll onto the side: the flash that runs through a school
        let t = f[o + AUX];
        if (!B.dart) {
          t -= dt * (1 + 3 * fear);
          if (t < 0) t = flick * (0.3 + 1.4 * s.rnd());
          f[o + AUX] = t;
          if (t < fd) roll += Math.sin(t / fd * Math.PI) * (f[o + SEED] < 0.5 ? -1 : 1) * (bl > 1.6 ? 1.2 : 0.75);
        }
      }
      let fl = 0;
      if (W) {
        // the wave comes through: over on its side, all of them the same way, and back
        const wx = px - W.x, wz = pz - W.z, wy = py - W.y;
        const age = wt - (W.ring ? Math.sqrt(wx * wx + wy * wy + wz * wz) : wx * W.nx + wz * W.nz) / W.sp - f[o + SEED] * 0.09;
        if (age > 0 && age < wd) { fl = Math.sin(age / wd * Math.PI) * W.k; roll += fl * W.side * 0.85; }
      }
      f[o + FLASH] = fl;
      f[o + ROLL] += (roll - f[o + ROLL]) * (fl ? Math.min(1, kr * 2.2) : kr);
      f[o + FEAR] = fear * fdec;
      cx += px; cy += py; cz += pz;
      const ex = px - ax, ey = py - ay, ez = pz - az, e2 = ex * ex + ey * ey + ez * ez;
      if (e2 > ext) ext = e2;
    }
    s.centroid.set(cx / n, cy / n, cz / n);
    s.ext = Math.sqrt(ext) + bl;
  }

  _write(s) {
    const f = s.f, n = s.n, b = s.batch, sc0 = M * s.scale, shade = s.shade, glow = s.sp.glow ? 1 : 0, gape = s.gape || 0;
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
      // (nurse sharks pile up side by side, all facing much the same way)
      const side = i * s.bl * 0.44 * (i % 2 ? 1 : -1), back = i ? (s.rnd() - 0.2) * s.bl * 0.5 : 0, an = s.fa + (i ? (s.rnd() - 0.5) * 0.4 : 0);
      const x = s.center.x + s.face.z * side + s.face.x * back, z = s.center.z - s.face.x * side + s.face.z * back;
      f[o] = x; f[o + 2] = z; f[o + 3] = Math.sin(an); f[o + 4] = 0; f[o + 5] = Math.cos(an);
      this._settle(s, o);
      f[o + AUX] = 0; f[o + AUX2] = 0; f[o + SPD] = 0; f[o + AMP] = 0.1;
    }
  }

  // put it on the sand where it is, lying along the slope
  _settle(s, o) {
    const f = s.f, x = f[o], z = f[o + 2], e = 0.5;
    const fl = s.opts.floor;
    const g = fl ?? this._top(x, z);
    const nx = fl !== undefined ? 0 : (this._top(x - e, z) - this._top(x + e, z)) / (2 * e), nz = fl !== undefined ? 0 : (this._top(x, z - e) - this._top(x, z + e)) / (2 * e);
    const nl = Math.sqrt(nx * nx + 1 + nz * nz), up = s.opts.up;
    const ux = up ? up.x : nx / nl, uy = up ? up.y : 1 / nl, uz = up ? up.z : nz / nl;
    f[o + SO] = ux; f[o + SO + 1] = uy; f[o + SO + 2] = uz;
    // a ray lies half buried, only its back and eyes above the sand; a nurse shark rests on its belly
    const rest = s.sp.mode === 2 ? 0.015 : 0.17;
    f[o + 1] = g + rest * M * s.scale * f[o + SIZE];
    // heading along the ground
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
        // breathing: the rim of the disc barely stirs
        f[o + PH] += dt * (isRay ? 2.2 : 1.1);
        f[o + AMP] += ((isRay ? 0.1 : 0.07) - f[o + AMP]) * Math.min(1, dt * 2);
        if (isRay && turtle) {
          const dx = px - turtle.x, dy = py - turtle.y, dz = pz - turtle.z;
          if (dx * dx + dy * dy + dz * dz < 9) {
            // too close: up in a puff of sand
            f[o + AUX] = 1; f[o + AUX2] = 6 + s.rnd() * 3;
            const dl = Math.hypot(dx, dz) || 1;
            f[o + D] = dx / dl; f[o + D + 1] = 0.25; f[o + D + 2] = dz / dl;
            if (fx) {
              // the sand it was lying under, thrown up along the rim of the disc
              const tint = this.scene.fog ? _col.copy(this.scene.fog.color).lerp(_sand, 0.7) : _sand;
              for (let k = 0; k < 5; k++) { const an = s.rnd() * TAU; fx.burst(_v.set(px + Math.cos(an) * bl * 0.3, py + 0.08, pz + Math.sin(an) * bl * 0.3), 26, 1.1, 1.3, 0.14, tint, 1.9); }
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
          // stay on the shelf and out of the wreck site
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
        // level out once off the sand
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
    if (fl !== undefined) { ox = s.face.x; oz = s.face.z; } // in a wreck: up through the floor, leaning the way it was told
    else if (out && this.reef) {
      // back into the rock face it was placed in front of: the hole is where the sand meets the ledge, under the lip
      ox = out[0]; oz = out[1];
      for (let k = 0; k < 16 && this._rock(x, z) < 0.3; k++) { x -= ox * 0.2; z -= oz * 0.2; }
      x += ox * 0.25; z += oz * 0.25;
      up = 0.16; lift = 0.3;
    } else {
      // no rock to be had: out of the steepest sand around, pointing well up so the body stays under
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
    // draws back when the turtle noses in, comes out again when she has gone
    let back = f[AUX];
    const near = turtle ? (turtle.x - h.x) ** 2 + (turtle.y - h.y) ** 2 + (turtle.z - h.z) ** 2 < 7 : false;
    back += ((near ? 1 : 0) - back) * Math.min(1, dt * (near ? 5 : 0.6));
    f[AUX] = back;
    const t = time + s.ph;
    const yaw = Math.sin(t * 0.47) * 0.3 + Math.sin(t * 0.21) * 0.15, pit = Math.sin(t * 0.33) * 0.1;
    // sway the head about the hole
    const c = Math.cos(yaw), sn = Math.sin(yaw);
    let dx = h.dx * c + h.dz * sn, dz = -h.dx * sn + h.dz * c, dy = h.dy + pit;
    const l = Math.sqrt(dx * dx + dy * dy + dz * dz);
    dx /= l; dy /= l; dz /= l;
    // the model's middle sits inside the hole: about a third of the eel shows
    const out = 0.34 - back * 0.22;
    const off = (out - 0.5) * L;
    f[0] = h.x + dx * off; f[1] = h.y + dy * off; f[2] = h.z + dz * off;
    f[3] = dx; f[4] = dy; f[5] = dz;
    f[PH] += dt * 1.6;
    f[AMP] = 0.3;
    s.ext = L;
    s.centroid.copy(s.anchor);
  }

  // ------------------------------------------------------------------ the frame
  update(dt, time, camPos, threats) {
    if (!this.kit) return;
    // the wreck arrives after the fish: once its rooms are known, move in
    if (!this.wreckSeen && this.game && this.game.wreck && Array.isArray(this.game.wreck.rooms) && this.game.wreck.rooms.length && this.game.wreck.rooms[0].center) {
      this.wreckSeen = true;
      this.populateWreck(this.game.wreck.rooms, this.game.wreck.matWorld ? { matrix: this.game.wreck.matWorld } : {});
    }
    dt = Math.min(dt, 0.05);
    if (dt <= 0) return;
    watchTurtles(this.game, dt);
    this.frame++;
    const frame = this.frame;
    // --- who is dangerous, where it is going and how fast
    const T = this.threats;
    T.length = 0;
    let turtle = null;
    for (let i = 0; i < threats.length; i++) {
      const th = threats[i], p = th.pos;
      let pv = this.prev.get(p);
      if (!pv) { pv = { x: p.x, y: p.y, z: p.z, vx: 0, vy: 0, vz: 0, f: frame - 1 }; this.prev.set(p, pv); }
      // it was away, or it was moved by hand (a respawn): no telling its speed
      if (pv.f !== frame - 1 || (p.x - pv.x) ** 2 + (p.y - pv.y) ** 2 + (p.z - pv.z) ** 2 > 2.2) { pv.x = p.x; pv.y = p.y; pv.z = p.z; pv.vx = pv.vy = pv.vz = 0; }
      const k = Math.min(1, dt * 8);
      pv.vx += ((p.x - pv.x) / dt - pv.vx) * k; pv.vy += ((p.y - pv.y) / dt - pv.vy) * k; pv.vz += ((p.z - pv.z) / dt - pv.vz) * k;
      pv.x = p.x; pv.y = p.y; pv.z = p.z; pv.f = frame;
      const spd = Math.hypot(pv.vx, pv.vy, pv.vz);
      const o = { x: p.x, y: p.y, z: p.z, vx: pv.vx, vy: pv.vy, vz: pv.vz, spd, dx: spd > 1e-3 ? pv.vx / spd : 0, dy: spd > 1e-3 ? pv.vy / spd : 0, dz: spd > 1e-3 ? pv.vz / spd : 1, r: th.r, reach: 0, reach2: 0, scare: 1 };
      if (i === 0) {
        // the turtle is no hunter: fish give her room, and only scatter when she comes at them fast
        const rush = smoothstep(1.5, 5.5, spd);
        o.reach = clamp(th.r * (0.22 + 0.78 * rush), 0.8, 7.5);
        o.scare = 0.25 + 0.75 * rush;
        o.turtle = true;
        o.room = clamp(1.3 + (th.r - 2.5) * 0.42 + spd * 0.3, 1.6, 6.5); // (th.r is 2.5 and three times her size)
        turtle = o;
      } else { o.reach = th.r * 1.5; o.scare = 1; }
      o.reach2 = o.reach * o.reach;
      T.push(o);
    }
    // the lens swims behind her, and nobody swims through it: a small quiet room of its own
    const eye = this.game && this.game.camera;
    if (eye && turtle && eye.position.y < -0.3) T.push({ x: eye.position.x, y: eye.position.y, z: eye.position.z, vx: turtle.vx, vy: turtle.vy, vz: turtle.vz, spd: turtle.spd, dx: turtle.dx, dy: turtle.dy, dz: turtle.dz, r: 3, reach: 3.6, reach2: 12.96, scare: 0.1, turtle: true, room: 3.8 });
    // --- how far a fish can be seen: to the edge of the haze
    // (what is left of the clearest color after that much water: about one part in twenty-five)
    const ext = U.uFogExt ? U.uFogExt.value : null, fog = this.scene.fog;
    let drawR = 115;
    if (ext && ext.w > 0.5) drawR = clamp(3.2 / Math.max(1e-4, Math.min(ext.x, ext.y, ext.z)), 45, 160);
    else if (camPos.y < 0.4 && fog && fog.density > 0.002) drawR = clamp(1.7 / fog.density, 45, 160);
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
      if (dist > drawR + 18) {
        // out of sight: only its middle keeps wandering; the fish catch up when it comes back into range
        if (!s.asleep) { s.asleep = true; s.last.copy(A); s.visitT = 4 + s.rnd() * 7; }
        if (s.route !== 'fixed' && (frame + s.id) % 4 === 0) { s.centroid.copy(A); this._moveAnchor(s, dt * 4, time, null); }
        if (s.visit && (s.visitT -= dt) <= 0 && dist > drawR + 30) { s.visitT = 3; if (this._revisit(s, camPos, drawR, turtle)) s.visitT = 16; }
        continue;
      }
      if (s.asleep) {
        s.asleep = false;
        const dx = A.x - s.last.x, dy = A.y - s.last.y, dz = A.z - s.last.z, f = s.f;
        if (s.code === 0) for (let o = 0; o < f.length; o += STRIDE) { f[o] += dx; f[o + 1] += dy; f[o + 2] += dz; }
      }
      awake++;
      if (s.code !== 3) this._moveAnchor(s, dt, time, turtle);
      if (s.code === 3) { if (!s.brain.always) s.brain(dt, time); this._integrate(s, dt, time); }
      else if (s.code === 1) this._rest(s, dt, time, turtle);
      else if (s.code === 2) this._den(s, dt, time, turtle);
      else {
        if (!s.box) this._ground(s);
        // near schools think more often; far ones coast on their last decision
        const every = dist < 38 ? 2 : dist < 80 ? 3 : 5, slices = s.n > 110 ? every : 1;
        s.tick += dt;
        if (slices > 1 || (frame + s.id) % every === 0) {
          const list = (s.th || (s.th = []));
          list.length = 0;
          for (const t of T) { const r = s.ext + Math.max(t.reach, t.room || 0) + 1; if ((t.x - A.x) ** 2 + (t.y - A.y) ** 2 + (t.z - A.z) ** 2 < r * r) list.push(t); }
          this._steer(s, s.tick * slices, time, turtle, slices);
          s.tick = 0;
        }
        this._integrate(s, dt, time);
      }
      if (dist > drawR) continue;
      if (cam) { _sph.center.copy(A); _sph.radius = s.ext + s.bl * 1.5 + 1; if (!_frustum.intersectsSphere(_sph)) continue; }
      this._write(s);
      drawn += s.n;
    }
    for (const b of this.batches.values()) b.end();
    this.stats.awake = awake; this.stats.drawn = drawn; this.stats.fish = this.count;
  }
}
