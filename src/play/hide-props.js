// What stands in the patch for hide and seek, and what somebody can pretend to be.
// Everything here is drawn with the reef's own models, materials, sizes and far pictures (G.reef.kit), written the way
// reef.js writes them (putTwin), so a thing of this file cannot be told from a thing of the reef. A disguise is the same
// recipe once more: while it holds still its matrices are exactly those of an extra standing there.
import * as THREE from 'three';
import { std } from '../core/shared.js';
import { M } from '../world/reefkit.js';
import { LightRing } from './kit.js';
import { TurtleModel } from '../player/turtleModel.js';
import { clamp, damp, mulberry32 } from '../core/util.js';
import { simplified } from '../core/simplify.js';

const UP = new THREE.Vector3(0, 1, 0), SEEN = 150; // (how far off a thing is still drawn whole: well past the far side of the patch)
const LIGHT = 120; // triangles for each of the reef's own plants there
const _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _n = new THREE.Vector3(), _c = new THREE.Vector3();
const lin = (hex, k = 1) => { const c = new THREE.Color(hex); return [Math.min(c.r * k, 1.45), c.g * k, c.b * k]; };

// ---------------------------------------------------------------- the recipes
// Sizes are inside the ranges the reef itself uses (SOFT and CORAL in reef.js). r: how wide it stands, h: how high.
// under: how long a turtle has to be for her head and flippers to stick out from beneath it.
export function recipes(kit) {
  const list = [], add = (name, r, h, ...parts) => list.push({ name, r, h, parts, under: clamp(r * 1.75, 1.05, 1.9) });
  // a stony coral: size is its longest side in meters, sq how squat it grew, sink how much of it is in the sand
  const coral = (kind, size, sink, hex, k, sq = 1, x = 0, z = 0, yaw = 0) => {
    const ks = kit.size[kind], sc = (size * M) / Math.max(ks.x, ks.z);
    return { kind, x, z, yaw, sx: sc, sy: sc * sq, dy: -ks.y * sc * sq * sink, tint: lin(hex, k), sat: 0, lean: 0.6 };
  };
  const soft = (kind, s, hex, k, sat, x = 0, z = 0, yaw = 0, tall = 1) => ({ kind, x, z, yaw, sx: s * M, sy: s * M * tall, dy: -0.025 * s * M, tint: lin(hex, k), sat, lean: 0.3 });
  const plain = (kind, s, hex, k, x = 0, z = 0, yaw = 0, dy = -0.015, sat = 0) => ({ kind, x, z, yaw, sx: s * M, sy: s * M, dy: dy * s * M, tint: lin(hex, k), sat, lean: 1 });
  // (whips, fans and sponges need something hard to hold on to: a stone, most of it in the sand)
  const stone = (s, x = 0, z = 0, yaw = 0, flat = 0.75, k = 1) => ({ kind: 'rubble', x, z, yaw, sx: s, sy: s * flat, dy: -0.1 * s * flat, tint: [0.98 * k, 0.94 * k, 0.85 * k], sat: 0, lean: 1 });
  const weed = (x, z, yaw, s = 1.1) => plain('algae_sand', s, '#9fb86a', 0.95, x, z, yaw);

  add('brain coral', 0.95, 1.0, coral('coral_brain', 0.9, 0.3, '#96824f', 1, 0.95), weed(0.75, 0.55, 1), weed(-0.8, 0.3, 4, 0.9));
  add('star coral', 0.85, 0.95, coral('coral_star', 0.72, 0.3, '#8d8450', 1.05, 0.85), coral('coral_star', 0.36, 0.3, '#7f8656', 1, 0.9, 0.95, -0.35, 2), weed(-0.6, 0.6, 2, 1));
  add('maze coral', 0.9, 0.9, coral('coral_maze', 0.84, 0.2, '#a08a5c', 1, 0.95), weed(0.3, 0.85, 3, 1));
  add('barrel sponge', 0.85, 1.9, soft('sponge_barrel', 1.05, '#b59a84', 1, 0), soft('sponge_barrel', 0.55, '#a9907a', 1, 0, 0.95, 0.5, 2), stone(1.25, 0.1, 0.05, 0.4), stone(0.7, 0.95, 0.5, 2), weed(-0.6, 0.6, 1));
  add('tube sponge', 0.75, 1.4, soft('sponge_tube_yellow', 1.65, '#c7b278', 1, 1), soft('sponge_tube_yellow', 1.1, '#b09a6a', 1, 1, 0.6, 0.4, 2.4), stone(1.1, 0.1, 0.1, 1.2), weed(-0.4, 0.5, 5));
  add('sea whip', 0.8, 2.1, soft('sea_whip_a', 1.75, '#d6b070', 1, 1), soft('sea_whip_a', 1.25, '#c9a27a', 1, 1, 0.45, 0.4, 2.1), stone(0.95, 0.2, 0.15, 0.7));
  add('sea plume', 0.85, 2.2, soft('sea_plume', 1.65, '#f0e0e8', 1, 2), soft('sea_plume', 1.1, '#e0d6d8', 1, 2, -0.5, 0.4, 1.7), stone(0.95, -0.2, 0.15, 2.4));
  add('sea fan', 0.95, 1.7, soft('sea_fan_purple', 1.55, '#a89cac', 1.05, 2), coral('coral_star', 0.34, 0.3, '#8d8450', 0.95, 0.85, 0.25, 0.1, 1), stone(0.95, 0, 0, 1.6));
  {
    const r = mulberry32(77), tufts = [];
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4, d = 0.2 + 0.27 * Math.sqrt(i) + r() * 0.1, s = 1.45 + 0.4 * r();
      tufts.push({ kind: 'seagrass_turtle_a', x: Math.cos(a) * d, z: Math.sin(a) * d, yaw: r() * 6.283, sx: s * M * 1.25, sy: s * M * (0.9 + 0.2 * r()), dy: -0.03, tint: lin(['#a9c46c', '#96b25e', '#88a85e'][i % 3], 0.85 + 0.2 * r()), sat: 0, lean: 1 });
    }
    add('tuft of seagrass', 0.9, 1.3, ...tufts);
  }
  add('queen conch', 0.45, 0.5, plain('conch_queen', 1.3, '#d8d0c4', 1, 0, 0, 0, -0.01));
  add('rock', 1.0, 0.8, { kind: 'rock_a', x: 0, z: 0, yaw: 0, sx: 1.4, sy: 1.55, dy: -0.16, tint: [0.98, 0.94, 0.85], sat: 0, lean: 1 }, weed(0.9, 0.6, 2, 1.2), weed(-0.8, -0.6, 4, 1));
  add('elkhorn coral', 1.05, 1.5, coral('coral_elkhorn', 1.05, 0.08, '#a88c5a', 1.05));
  add('rope sponge', 0.85, 2.1, soft('sponge_rope_red', 1.6, '#c4a08c', 1, 2), soft('sponge_vase_azure', 1.0, '#d2c0a8', 1, 2, 0.7, 0.35, 1), stone(1.1, 0.25, 0.1, 0.2), weed(-0.4, 0.5, 2));
  add('staghorn coral', 0.95, 1.1, coral('coral_staghorn', 0.9, 0.1, '#b09460', 1.05), coral('coral_staghorn', 0.55, 0.1, '#9c8458', 1, 1, 0.75, 0.4, 2));
  return list;
}

// ---------------------------------------------------------------- drawing
class Batch {
  constructor(scene, name, geo, mat, cap) {
    // (its own geometry object, or the per-instance numbers would be shared with the reef's stream of the same shape)
    const g = new THREE.BufferGeometry();
    for (const k in geo.attributes) g.setAttribute(k, geo.attributes[k]);
    g.setIndex(geo.index);
    this.ai = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); this.ai.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aInst', this.ai);
    const mesh = (this.mesh = new THREE.InstancedMesh(g, mat, cap));
    mesh.name = 'hide:' + name; mesh.count = 0; mesh.visible = false; mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.receiveShadow = true; mesh.castShadow = false; mesh.userData.shadowDone = true; mesh.userData.shadowCast = 0; // (as on the reef)
    this.cap = cap; this.n = 0;
    scene.add(mesh);
  }
  put(m, r, g, b, w) {
    if (this.n >= this.cap) return;
    m.toArray(this.mesh.instanceMatrix.array, this.n * 16);
    const a = this.ai.array, i = this.n * 4; a[i] = r; a[i + 1] = g; a[i + 2] = b; a[i + 3] = w;
    this.n++;
  }
  done() {
    this.mesh.count = this.n; this.mesh.visible = this.n > 0;
    if (this.n) { this.mesh.instanceMatrix.needsUpdate = true; this.ai.needsUpdate = true; }
  }
}

// One place that knows how a thing is planted and written
export class Planter {
  constructor(game) {
    this.game = game; this.kit = game.reef.kit;
    // (one model at every distance: the reef swaps its own for pictures farther off, and here a coral that changes its shape
    // as she comes nearer looks exactly like somebody moving)
    this.recipes = recipes(this.kit);
  }
  y(x, z) { return this.game.reef.surface(x, z); }
  normal(x, z, out) { const e = 0.6; return out.set(this.y(x - e, z) - this.y(x + e, z), 2 * e, this.y(x, z - e) - this.y(x, z + e)).normalize(); }
  mat(kind) {
    const K = this.kit.mat;
    if (K[kind]) return K[kind];
    return /^rock|rubble/.test(kind) ? K.rock : /grass|algae/.test(kind) ? K.greens : /conch|octopus|whelk|star_cush|urchin|crab|lobster|scallop|cucumber/.test(kind) ? K.animals : K.soft;
  }
  // batches for a number of things at a time (count: how many times each recipe may stand at once)
  batches(scene, name, count) {
    const cap = {}, B = {};
    for (const R of this.recipes) {
      const own = {};
      for (const p of R.parts) own[p.kind] = (own[p.kind] || 0) + 1;
      for (const k in own) cap[k] = count > 1 ? (cap[k] || 0) + own[k] * count : Math.max(cap[k] || 0, own[k]);
    }
    for (const k in cap) B[k] = new Batch(scene, `${name}:${k}`, this.kit.geo[k], this.mat(k), cap[k]);
    return B;
  }
  // one thing, standing at x, z and turned by yaw. lit: how much brighter it is drawn (1 as it is)
  put(B, R, x, z, yaw, lit = 1) {
    const cy = Math.cos(yaw), sy = Math.sin(yaw);
    for (const p of R.parts) {
      const px = x + p.x * cy + p.z * sy, pz = z - p.x * sy + p.z * cy, py = this.y(px, pz) + p.dy;
      this.normal(px, pz, _n); _n.lerpVectors(UP, _n, p.lean).normalize();
      _q.setFromUnitVectors(UP, _n).multiply(_q2.setFromAxisAngle(UP, yaw + p.yaw));
      const t0 = Math.min(1.45, p.tint[0] * lit), t1 = Math.min(3, p.tint[1] * lit), t2 = Math.min(3, p.tint[2] * lit);
      B[p.kind].put(_m.compose(_p.set(px, py, pz), _q, _s.set(p.sx, p.sy, p.sx)), t0, t1 + 4 * p.sat, t2, SEEN);
    }
  }
}

// What the reef itself has growing in the patch. It draws those as models near by and as pictures from about ten units on, with
// a dissolve between, and its small weeds shrink away at twenty: all of it looks like somebody moving. While the game runs they
// are drawn here instead, each as one light model that stays the same at every distance, and the reef's own copies are switched
// off (its lists are put back as they were by show(false))
export class Grown {
  constructor(planter, scene, x, z, r) {
    this.on = false; this.off = []; this.B = [];
    const S = planter.game.reef.streams, at = new Set(), key = (s, k) => `${s.mats[k * 16 + 12].toFixed(2)},${s.mats[k * 16 + 14].toFixed(2)}`;
    const within = (s, f) => { for (let k = 0; k < s.count; k++) if (Math.hypot(s.mats[k * 16 + 12] - x, s.mats[k * 16 + 14] - z) < r) f(k); };
    for (const s of S) {
      if (!s.mats || s.mode === 2000 || (s.mode === 0 && (s.range > 34 || s.range < 16))) continue; // (nor the worms, which nobody sees from further off)
      const mine = []; within(s, (k) => mine.push(k)); if (!mine.length) continue;
      for (const k of mine) { this.off.push([s, k * 4 + 3, s.inst[k * 4 + 3]]); if (s.mode) at.add(key(s, k)); }
      if (/octopus/.test(s.name) || mine.length < 3) continue; // (a real octopus in the patch would be unfair, and one or two of a kind are not worth a draw call)
      const few = /algae/.test(s.name) ? LIGHT * 0.6 : LIGHT; let g = simplified(s.src, few / s.tris, 0.1);
      if (g.index && g.index.count > few * 12) { g = simplified(s.src, (few * 4) / s.tris, 0.35); if (g.index.count > few * 24) continue; } // (fire coral will not get any lighter: it is left out)
      const b = new Batch(scene, 'grown:' + s.name, g, s.mat, mine.length);
      for (const k of mine) { const i = s.inst, o = k * 4; b.put(_m.fromArray(s.mats, k * 16), i[o], i[o + 1], i[o + 2], SEEN); }
      this.B.push(b);
    }
    for (const s of S) if (s.mats && s.mode === 2000) within(s, (k) => { if (at.has(key(s, k))) this.off.push([s, k * 4 + 3, s.inst[k * 4 + 3]]); });
  }
  show(v) {
    if (v === this.on) return; this.on = v;
    for (const b of this.B) { if (v) { b.n = b.cap; b.done(); } else b.mesh.visible = false; }
    for (const [s, i, was] of this.off) { s.inst[i] = v ? s.mode + 0.001 : was; s.sig = -1; } // (drawn from no farther than a hair: nowhere)
  }
}

// The things that are only things
export class Extras {
  constructor(planter, scene, each) {
    this.P = planter; this.B = planter.batches(scene, 'extra', each);
    this.list = []; this.on = false; this.dirty = true; this.lit = -1; this.litK = 1;
  }
  set(list) { this.list = list; this.dirty = true; }
  show(v) { if (this.on !== v) { this.on = v; this.dirty = true; } }
  // the one she would tap: a little brighter
  light(i, k) { if (i !== this.lit || Math.abs(k - this.litK) > 0.02) { this.lit = i; this.litK = k; this.dirty = true; } }
  update() {
    if (!this.dirty) return;
    this.dirty = false;
    for (const k in this.B) this.B[k].n = 0;
    if (this.on) this.list.forEach((o, i) => !o.gone && this.P.put(this.B, this.P.recipes[o.v], o.x, o.z, o.yaw, i === this.lit ? this.litK : 1));
    for (const k in this.B) this.B[k].done();
  }
}

// ---------------------------------------------------------------- a disguise
// Somebody under a thing. mode: none, still, move, pop (it has slipped off her for a second), off (found: it flies away).
// Still, it is drawn exactly like an extra. Moving, it is lifted on her back and she waddles: the hop is one stride.
export class Disguise {
  // who: 'turtle' or 'octopus'
  constructor(planter, scene, who, species) {
    this.P = planter; this.who = who;
    this.group = new THREE.Group(); this.group.matrixAutoUpdate = false; this.group.visible = false; scene.add(this.group);
    this.B = planter.batches(this.group, 'fake', 1);
    this.v = 0; this.x = 0; this.z = 0; this.yaw = 0; this.mode = 'none';
    this.up = 0; this.stride = 0; this.pace = 0; this.t = 0; this.landT = 9; this.wob = 0; this.wobT = 0; this.shiver = 0; this.lit = 1;
    this.base = { x: 0, y: 0, z: 0, yaw: 0 }; this.pos = new THREE.Vector3();
    this.scene = scene; this.onStep = null;
    // (a soft dark patch under it while it is in the air: nothing else says so well that it has left the ground)
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 2, 32, 32, 32); g.addColorStop(0, '#fff'); g.addColorStop(0.45, '#9a9a9a'); g.addColorStop(0.8, '#222'); g.addColorStop(1, '#000'); x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    this.blob = new THREE.Mesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x06202a, alphaMap: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, opacity: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    this.blob.visible = false; this.blob.userData.shadowDone = true; this.blob.userData.shadowCast = 0; scene.add(this.blob);
    if (who === 'turtle') {
      this.under = new TurtleModel(species); this.under.setMaturity(0.45);
      this.under.headGroup.scale.setScalar(1.3);
      this.under.group.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.userData.shadowDone = true; o.userData.shadowCast = 0; } });
      this.under.group.visible = false; scene.add(this.under.group);
    } else this.oct = new Batch(scene, 'octopus', planter.kit.geo.octopus_common, planter.mat('octopus_common'), 1);
  }
  setSpecies(sp) { if (this.under && sp && this.under.species !== sp) { this.under.setSpecies(sp); this.under.setMaturity(0.45); } }
  get recipe() { return this.P.recipes[this.v]; }
  get on() { return this.mode !== 'none'; }
  // become thing v, here
  wear(v, x, z, yaw) { this.v = v; this.x = x; this.z = z; this.yaw = yaw; this.mode = 'still'; this.up = 0; this.stride = 0; this.pace = 0; this.t = 0; this.landT = 0; this.wob = 0; this.lit = 1; this.rebase(); }
  drop() { this.mode = 'none'; this.hide(); }
  hide() { this.group.visible = false; this.blob.visible = false; if (this.under) this.under.group.visible = false; if (this.oct) { this.oct.n = 0; this.oct.done(); } }
  setMode(m) { if (m !== this.mode) { this.mode = m; this.t = 0; } }
  // the matrices of an extra standing right here. (Done at each landing: the models sway by where their matrix
  // says they stand, so it has to be true, and may not change in the air.)
  rebase() {
    const b = this.base; b.x = this.x; b.z = this.z; b.yaw = this.yaw; b.y = this.P.y(this.x, this.z);
    this.write();
  }
  write() {
    for (const k in this.B) this.B[k].n = 0;
    this.P.put(this.B, this.recipe, this.base.x, this.base.z, this.base.yaw, this.lit);
    for (const k in this.B) this.B[k].done();
    this.wrote = this.lit;
  }
  light(k) { this.lit = k; }
  update(dt, time) {
    if (this.mode === 'none') return;
    this.t += dt; this.landT += dt;
    const R = this.recipe, T = R.under, moving = this.mode === 'move', pop = this.mode === 'pop', off = this.mode === 'off';
    const was = this.up;
    this.up = moving || pop || off ? damp(this.up, 1, 16, dt) : Math.max(0, damp(this.up, 0, 15, dt) - dt * 0.25);
    // ---- strides: a hop for each, and the ground is touched between them
    const s0 = Math.floor(this.stride);
    if (moving) this.stride += dt * 2.9; else if (this.stride % 1 > 0.001) this.stride = Math.min(s0 + 1, this.stride + dt * 3.4);
    if (Math.floor(this.stride) !== s0) { if (!moving) this.stride = 0; if (moving) { this.rebase(); this.landT = 0; } if (this.onStep) this.onStep(this); }
    if (was > 0 && this.up === 0) { this.stride = 0; this.landT = 0; this.rebase(); if (this.onStep) this.onStep(this); }
    else if (this.up === 0 && (this.base.x !== this.x || this.base.z !== this.z || this.base.yaw !== this.yaw)) this.rebase();
    else if (this.lit !== this.wrote) this.write();
    const f = this.stride % 1, hop = Math.sin(Math.PI * f), side = Math.floor(this.stride) % 2 ? 1 : -1;
    const y = this.P.y(this.x, this.z), b = this.base;
    this.pos.set(this.x, y + R.h * 0.45, this.z);
    // ---- how it is held just now
    let lift = this.up * (0.17 * T + hop * 0.3), roll = this.up * side * hop * 0.2, pitch = this.up * (0.05 - hop * 0.12), turn = 0, sy = 1 + this.up * (hop - 0.45) * 0.1, big = 1, dx = 0, dz = 0;
    if (this.landT < 0.7) sy *= 1 - 0.12 * Math.exp(-this.landT * 7) * Math.cos(this.landT * 24);
    if (this.wob > 0) { const a = 0.03 + 0.25 * this.wob ** 1.6; this.wobT += dt * (12 + 12 * this.wob); roll += Math.sin(this.wobT) * a; pitch += Math.sin(this.wobT * 0.73 + 1) * a * 0.6; turn += Math.sin(this.wobT * 1.31) * a * 0.5; }
    if (this.shiver > 0) { this.shiver -= dt; const a = 0.045 * Math.min(1, this.shiver * 3); roll += Math.sin(time * 34) * a; sy *= 1 + 0.05 * Math.sin(time * 27) * Math.min(1, this.shiver * 3); }
    if (pop) { const k = clamp(this.t, 0, 1); lift += Math.sin(Math.PI * k) * 2.3; turn += k * 6.283; roll += Math.sin(k * 6.283) * 0.5; }
    if (off) { const k = this.t; lift += 5.6 * k - 4.6 * k * k; roll += k * 5; pitch += k * 3; dx = -Math.sin(this.yaw) * k * 1.8; dz = -Math.cos(this.yaw) * k * 1.8; big = clamp((1.35 - k) / 0.4, 0, 1); }
    // ---- the thing itself
    const still = this.up === 0 && this.wob <= 0 && this.shiver <= 0 && this.landT >= 0.7;
    this.group.visible = big > 0.01;
    if (still) this.group.matrix.identity();
    else {
      _q.setFromEuler(_e.set(pitch, this.yaw + turn, roll, 'YXZ')).multiply(_q2.setFromAxisAngle(UP, -b.yaw));
      this.group.matrix.compose(_p.set(this.x + dx, y + lift, this.z + dz), _q, _s.set(big, big * sy, big)).multiply(_m2.makeTranslation(-b.x, -b.y, -b.z));
    }
    this.group.matrixWorldNeedsUpdate = true;
    // ---- and who is under it
    const show = this.up > 0.03 && !off;
    if (this.under) {
      const g = this.under.group; g.visible = show;
      if (show) {
        this.P.normal(this.x, this.z, _n);
        g.position.set(this.x, y + T * 0.1 + hop * 0.1 * this.up - (1 - this.up) * 0.4 * T, this.z);
        g.quaternion.setFromUnitVectors(UP, _n).multiply(_q.setFromEuler(_e.set(0, this.yaw, roll * 0.7, 'YXZ')));
        g.scale.setScalar(T * (0.72 + 0.28 * this.up));
        this.under.animate(dt, { mode: 'land', phase: pop ? this.t * 3 : this.stride * 0.5, amp: 1, headYaw: Math.sin(time * (pop ? 9 : 3.1)) * (pop ? 0.5 : 0.35), headPitch: pop ? 0.45 : 0.12 });
      }
    } else {
      this.oct.n = 0;
      if (show || off) {
        // (off: away she goes, arms trailing, and is gone in a cloud of ink)
        const k = off ? this.t : 0, s = T * (off ? 1.8 * clamp((1.6 - k) / 0.5, 0, 1) : 1.35 * (0.6 + 0.4 * this.up)), pu = off ? 1 + 0.35 * Math.sin(k * 16) : 1 + 0.16 * Math.sin(this.stride * 6.283);
        _q.setFromEuler(_e.set(off ? -0.9 : 0, this.yaw, 0, 'YXZ'));
        this.oct.put(_m.compose(_p.set(this.x + Math.sin(this.yaw) * k * k * 3.4, y + 0.1 + k * 1.2 + k * k * 1.8, this.z + Math.cos(this.yaw) * k * k * 3.4), _q, _s.set(s * M / pu, s * M * pu, s * M / pu)), 1.1, 0.78, 0.66, 90);
      }
      this.oct.done();
    }
    const bl = this.up * (off ? big : 1);
    this.blob.visible = bl > 0.03;
    if (this.blob.visible) { this.P.normal(this.x, this.z, _n); this.blob.position.set(this.x, y + 0.05, this.z); this.blob.quaternion.setFromUnitVectors(UP, _n); this.blob.scale.setScalar(R.r * (1.35 + 0.15 * hop)); this.blob.material.opacity = bl * (0.62 - 0.2 * hop); }
  }
}

// ---------------------------------------------------------------- the edge of the patch
// The curtain of light of the other games without the bright line at its foot (between the ripples of the sand that broke up
// into turquoise cracks), and only seen by somebody who is near it.
export class Edge extends LightRing {
  constructor(scene) {
    super(scene, '#8ff0dc', 5);
    const m = this.mesh.material; m.fragmentShader = m.fragmentShader.replace('+ smoothstep(0.045, 0.0, vUv.y) * 0.75', '* smoothstep(0.0, 0.12, vUv.y)');
  }
  near(P, k) { this.show(k * clamp((Math.hypot(P.x - this.at.x, P.z - this.at.z) - this.r + 9) / 7, 0, 1)); }
}

// ---------------------------------------------------------------- the ring of light at the foot of what she would tap
export class AimRing {
  constructor(planter, scene, high = 0.55, bright = 0.62) {
    this.high = high;
    this.P = planter; const N = (this.N = 48), g = new THREE.BufferGeometry(), idx = [], uv = new Float32Array((N + 1) * 4);
    this.arr = new Float32Array((N + 1) * 6);
    for (let i = 0; i <= N; i++) { uv.set([i / N, 0, i / N, 1], i * 4); if (i < N) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); } }
    g.setAttribute('position', new THREE.BufferAttribute(this.arr, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(idx);
    this.u = { uK: { value: 0 }, uT: { value: 0 } };
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: this.u, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform float uK, uT; varying vec2 vUv; void main(){ float a = pow(1.0 - vUv.y, 2.0) * (0.75 + 0.25 * sin(vUv.x * 37.7 + uT * 3.0)) + smoothstep(0.12, 0.0, vUv.y) * 0.5; a *= uK * ${bright.toFixed(2)}; gl_FragColor = vec4(vec3(1.0, 0.86, 0.55) * a, a); }`,
    }));
    this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.renderOrder = 4; scene.add(this.mesh);
    this.k = 0; this.x = 0; this.z = 0; this.r = 0;
  }
  at(x, z, r) {
    if (x === this.x && z === this.z && r === this.r) return;
    this.x = x; this.z = z; this.r = r;
    for (let i = 0; i <= this.N; i++) {
      const a = (i / this.N) * 6.28319, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r, y = this.P.y(px, pz) + 0.03;
      const A = this.arr, o = i * 6; A[o] = px; A[o + 1] = y; A[o + 2] = pz; A[o + 3] = px; A[o + 4] = y + this.high; A[o + 5] = pz;
    }
    this.mesh.geometry.attributes.position.needsUpdate = true;
  }
  update(dt, want, time) { this.k = damp(this.k, want, 14, dt); this.u.uK.value = this.k; this.u.uT.value = time; this.mesh.visible = this.k > 0.02; }
}

// ---------------------------------------------------------------- the puffer that sits behind every wrong guess
// (a balloonfish: sand and brown on top, white below, big round eyes, spines all over once she is blown up)
export class Puffer {
  constructor(scene) {
    const pos = [], nor = [], col = [], idx = [], r = mulberry32(9);
    const c = new THREE.Color(), push = (g, m, tint) => {
      g.applyMatrix4(m); const p = g.attributes.position, n = g.attributes.normal, o = pos.length / 3;
      for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); nor.push(n.getX(i), n.getY(i), n.getZ(i)); const t = tint(p.getX(i), p.getY(i), p.getZ(i), i); col.push(t.r, t.g, t.b); }
      if (g.index) for (let i = 0; i < g.index.count; i++) idx.push(g.index.getX(i) + o); else for (let i = 0; i < p.count; i++) idx.push(o + i);
      g.dispose();
    };
    const back = new THREE.Color('#b99a63'), belly = new THREE.Color('#f3ecdc'), spot = new THREE.Color('#5d452b'), S = [];
    for (let i = 0; i < 15; i++) { const a = r() * 6.283, e = 0.15 + r() * 1.2; S.push([Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e), 0.1 + r() * 0.13]); }
    const skin = (x, y, z) => { const L = Math.hypot(x, y, z) || 1, u = y / L; c.copy(belly).lerp(back, clamp((u + 0.18) / 0.4, 0, 1)); for (const s of S) { const d = Math.hypot(x / L - s[0], u - s[1], z / L - s[2]); c.lerp(spot, clamp((s[3] * 1.5 - d) / (s[3] * 0.5), 0, 1) * 0.85); } return c; };
    push(new THREE.SphereGeometry(1, 40, 28), new THREE.Matrix4().makeScale(1, 0.94, 1), skin);
    // spines, spread evenly over the ball but not over the face
    for (let i = 0; i < 230; i++) {
      const y = 1 - (2 * (i + 0.5)) / 230, a = i * 2.39996, q = Math.sqrt(1 - y * y), n = new THREE.Vector3(Math.cos(a) * q, y, Math.sin(a) * q);
      if (n.z > 0.72 && Math.abs(n.y) < 0.55) continue;
      const h = 0.2 + 0.07 * r(), g = new THREE.ConeGeometry(0.024, h, 4, 1, true); g.translate(0, h / 2, 0);
      push(g, new THREE.Matrix4().compose(n.clone().multiply(new THREE.Vector3(0.99, 0.93, 0.99)), new THREE.Quaternion().setFromUnitVectors(UP, n), new THREE.Vector3(1, 1, 1)), () => c.set('#e9dcc0'));
    }
    const at = (x, y, z, sx, sy, sz) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion(), new THREE.Vector3(sx, sy, sz));
    for (const s of [-1, 1]) {
      push(new THREE.SphereGeometry(1, 20, 16), at(s * 0.46, 0.33, 0.78, 0.25, 0.25, 0.2), () => c.set('#e8dfae'));
      push(new THREE.SphereGeometry(1, 16, 12), at(s * 0.5, 0.33, 0.93, 0.13, 0.14, 0.09), () => c.set('#0a0d12'));
      push(new THREE.SphereGeometry(1, 8, 6), at(s * 0.47, 0.39, 1.015, 0.035, 0.035, 0.02), () => c.set('#ffffff'));
      const fin = new THREE.SphereGeometry(1, 14, 10); push(fin, new THREE.Matrix4().makeTranslation(s * 1.16, -0.05, 0.1).multiply(new THREE.Matrix4().makeRotationY(s * 0.5)).multiply(new THREE.Matrix4().makeScale(0.3, 0.26, 0.03)), () => c.set('#d9c48f'));
    }
    push(new THREE.TorusGeometry(0.12, 0.05, 10, 20), at(0, -0.02, 1.0, 1.15, 0.8, 1), () => c.set('#c79a86'));
    push(new THREE.SphereGeometry(1, 10, 8), at(0, -0.02, 0.985, 0.1, 0.07, 0.03), () => c.set('#2a1613'));
    push(new THREE.SphereGeometry(1, 14, 10), at(0, 0.06, -1.2, 0.05, 0.24, 0.3), () => c.set('#d9c48f'));
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, std({ vertexColors: true, roughness: 0.5 }, { key: 'hide_puffer', caustics: 0.5, rim: 0.1 }));
    this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.userData.shadowDone = true; this.mesh.userData.shadowCast = 0; scene.add(this.mesh);
    this.t = 9; this.from = new THREE.Vector3(); this.to = new THREE.Vector3(); this.face = new THREE.Vector3(); this.big = 1;
  }
  // out from behind the thing at `from`, up to `to`, looking at `face`
  show(from, to, face, big) { this.from.copy(from); this.to.copy(to); this.face.copy(face); this.big = big; this.t = 0; }
  update(dt, time) {
    if (this.t > 2.2) { this.mesh.visible = false; return; }
    this.t += dt;
    const t = this.t, m = this.mesh, go = clamp(t / 0.16, 0, 1), puff = clamp((t - 0.1) / 0.13, 0, 1), over = 1 + 0.28 * Math.exp(-Math.max(0, t - 0.2) * 7) * Math.sin(Math.max(0, t - 0.2) * 26), out = clamp((t - 1.75) / 0.4, 0, 1);
    m.visible = true;
    m.position.lerpVectors(this.from, this.to, go * go * (3 - 2 * go)); m.position.y += Math.sin(time * 5) * 0.05 + out * out * 2.2;
    m.lookAt(this.face); m.rotateZ(Math.sin(time * 9) * 0.09 * (1 - out));
    m.scale.setScalar(this.big * (0.28 + 0.72 * puff * over) * (1 - 0.92 * out));
  }
}

// ---------------------------------------------------------------- her own flippers over her own eyes
export class Blind {
  constructor(scene, species, puffer) {
    this.model = new TurtleModel(species); this.model.setMaturity(1); this.open = 0; this.peekT = 0;
    this.group = new THREE.Group(); this.group.visible = false; scene.add(this.group);
    // (a wall of dark water close to the lens: nothing of the patch may show round the edges of her flippers)
    this.wall = new THREE.Mesh(new THREE.PlaneGeometry(14, 9), new THREE.ShaderMaterial({
      fog: false, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'varying vec2 vUv; void main(){ vec2 p = (vUv - 0.5) * vec2(3.2, 2.2); float g = exp(-p.x * p.x * 9.0) * exp(-(p.y - 0.12) * (p.y - 0.12) * 2.2); gl_FragColor = vec4(vec3(0.025, 0.1, 0.13) + vec3(0.1, 0.4, 0.44) * g, 1.0); }',
    }));
    this.L = this.part(this.model.ffL); this.R = this.part(this.model.ffR);
    this.hold(this.wall, new THREE.Matrix4().makeTranslation(0, 0, -1.5));
    // (whoever peeks finds that somebody was waiting for it. Darker than the other puffer: the lens has got used to the dark)
    this.guard = new THREE.Mesh(puffer.mesh.geometry, std({ vertexColors: true, roughness: 0.6, color: 0x3c3c3c }, { key: 'hide_puffer', caustics: 0.5, rim: 0.1 })); this.guard.visible = false; this.hold(this.guard, new THREE.Matrix4());
  }
  peek() { this.peekT = 0.75; }
  part(mesh) { mesh.removeFromParent(); this.hold(mesh, new THREE.Matrix4()); return mesh; }
  // hung on the lens itself, wherever it is this very frame
  hold(mesh, local) {
    mesh.userData.local = local; mesh.userData.shadowDone = true; mesh.userData.shadowCast = 0; mesh.castShadow = false; mesh.receiveShadow = false; mesh.frustumCulled = false; mesh.matrixAutoUpdate = false;
    mesh.onBeforeRender = (r, s, cam) => { mesh.matrixWorld.multiplyMatrices(cam.matrixWorld, mesh.userData.local); };
    this.group.add(mesh);
  }
  setSpecies(sp) { if (sp && this.model.species !== sp) { this.model.setSpecies(sp); this.model.setMaturity(1); } }
  show(v) { this.group.visible = v; if (!v) { this.open = 0; this.peekT = 0; } }
  update(time, dt) {
    if (!this.group.visible) return;
    this.peekT -= dt; this.open = damp(this.open, this.peekT > 0 ? 1 : 0, this.peekT > 0 ? 16 : 11, dt);
    // (nobody holds quite still for that long: her fingers drum)
    const drum = Math.max(0, Math.sin(time * 2.1) - 0.55) * Math.sin(time * 26) * 0.05, o = this.open;
    const br = Math.sin(time * 1.7) * 0.012, B = this.BL || (this.BL = { e: new THREE.Euler(), p: new THREE.Vector3(), s: new THREE.Vector3(), q: new THREE.Quaternion() });
    for (const [m, s] of [[this.L, -1], [this.R, 1]]) {
      // (the root is out at the side and low, the tip comes up across the eye and past the middle)
      B.e.set(1.25 + drum * (s > 0 ? 1 : -0.6), s * 0.12, s * (2.3 + br - 0.3 * o), 'ZYX'); B.q.setFromEuler(B.e);
      m.userData.local.compose(B.p.set(s * (0.95 + 0.42 * o), -0.6 + br, -0.92 - (s > 0 ? 0.06 : 0)), B.q, B.s.set(1.75, 1.6, 1.75));
    }
    this.guard.visible = o > 0.05;
    if (this.guard.visible) { const k = 0.2 * (0.55 + 0.45 * o); this.guard.userData.local.compose(B.p.set(0, 0.06 + Math.sin(time * 5) * 0.008, -1.24), B.q.setFromEuler(B.e.set(0, Math.sin(time * 3) * 0.1, Math.sin(time * 7) * 0.05)), B.s.setScalar(k)); }
  }
}
