import * as THREE from 'three';
import { std, phys } from '../core/shared.js';
import { clamp, lerp, smoothstep, mulberry32, TAU } from '../core/util.js';
import { shoreKit, SHORE } from './shells.js';
import { toothGeometry, toothMaterial, toothTint } from '../album/tooth.js';
import { beachY } from './terrain.js';

const MAX_SLOTS = 8;
const TOOTH_KINDS = ['sand_tiger', 'lemon', 'bull', 'tiger', 'megalodon'];
const GLASS_PALETTE = [
  0x6fc3b2, // seafoam green
  0x4fa6c8, // coastal aqua
  0x3b6cb5, // rare cobalt blue
  0xd49642, // rare honey amber
  0x88c999, // pale bottle green
];

// Pre-allocated scratch objects for zero per-frame heap allocations.
const _vPos = new THREE.Vector3();
const _vScale = new THREE.Vector3();
const _qTmp = new THREE.Quaternion();
const _qCam = new THREE.Quaternion();
const _eTmp = new THREE.Euler(0, 0, 0, 'YXZ');
const _mTmp = new THREE.Matrix4();
const _cTmp = new THREE.Color();

function makeGlintTexture() {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, size, size);

  const cx = size * 0.5;
  const cy = size * 0.5;
  // Soft radial specular core
  const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, cx);
  g.addColorStop(0.0, 'rgba(255, 253, 245, 1.0)');
  g.addColorStop(0.22, 'rgba(255, 246, 220, 0.72)');
  g.addColorStop(0.55, 'rgba(240, 232, 200, 0.16)');
  g.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);

  // Crisp subtle 4-point natural specular cross-flare
  ctx.fillStyle = 'rgba(255, 252, 240, 0.85)';
  ctx.beginPath();
  ctx.ellipse(cx, cy, cx * 0.92, 1.8, 0, 0, TAU);
  ctx.ellipse(cx, cy, 1.8, cy * 0.92, 0, 0, TAU);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildSeaGlassGeometry(variant, high) {
  // Smooth ocean-tumbled frosted sea-glass shard/pebble (~0.045 m across in real meters)
  const geo = new THREE.IcosahedronGeometry(0.028, high ? 2 : 1);
  const pos = geo.attributes.position;
  const sx = variant === 0 ? 1.25 : variant === 1 ? 1.05 : 1.4;
  const sy = variant === 0 ? 0.36 : variant === 1 ? 0.44 : 0.30;
  const sz = variant === 0 ? 0.92 : variant === 1 ? 1.18 : 0.78;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    // Subtle organic wave-worn asymmetry
    const n = 1.0 + 0.14 * Math.sin(x * 85.0 + variant * 2.1) * Math.cos(z * 75.0 - variant);
    pos.setXYZ(i, x * sx * n, y * sy * n, z * sz * n);
  }
  geo.computeVertexNormals();
  return geo;
}

function normalizeGeoSize(geo, targetRadius) {
  geo.computeBoundingSphere();
  const r = geo.boundingSphere ? geo.boundingSphere.radius : 0.05;
  return r > 1e-4 ? targetRadius / r : 1.0;
}

export class PickupFx {
  constructor(scene, opts = {}) {
    this.scene = scene || null;
    this.scale = opts.scale ?? 6.8;
    this.seed = (opts.seed ?? 8041) | 0;
    this.object = new THREE.Group();
    this.object.name = 'PickupFx';
    if (this.scene) this.scene.add(this.object);

    this._loaded = false;
    this._tier = 'high';
    this._disposables = [];

    this._shellGeos = [];
    this._shellGeoById = new Map();
    this._shellMat = null;
    this._toothGeos = new Map();
    this._toothMat = null;
    this._glassGeos = [];
    this._glassMats = [];

    // Pre-allocated slot pool (8 concurrent pickups >= 4 required)
    this._slots = [];
    this._slotCursor = 0;

    // Instanced compact world-space particles
    this._sandInst = null;
    this._sandMeta = [];
    this._dropInst = null;
    this._dropMeta = [];
    this._glintInst = null;
    this._glintMeta = [];
  }

  async load(tier = 'high') {
    const tId = typeof tier === 'string' ? tier : (tier && tier.id) || 'high';
    this._tier = tId === 'low' ? 'low' : 'high';
    const high = this._tier === 'high';

    this._clearMeshes();

    // 1. Load real seashell kit from shells.js
    const kit = await shoreKit();
    this._shellMat = kit.mat;
    this._shellGeos = [];
    this._shellGeoById.clear();
    for (const [name, g] of Object.entries(kit.geo)) {
      const normScale = normalizeGeoSize(g, 0.045);
      const entry = { name, geo: g, normScale };
      this._shellGeos.push(entry);
      this._shellGeoById.set(name, entry);
    }
    // Map SHORE ids to kit entries when names match
    for (let i = 0; i < SHORE.length; i++) {
      const sh = SHORE[i];
      if (!this._shellGeoById.has(sh.id) && this._shellGeos.length > 0) {
        this._shellGeoById.set(sh.id, this._shellGeos[i % this._shellGeos.length]);
      }
    }

    // 2. Build real fossil shark tooth geometries & material from tooth.js
    this._toothMat = toothMaterial(!high, 0.14);
    this._disposables.push(this._toothMat);
    this._toothGeos.clear();
    for (let i = 0; i < TOOTH_KINDS.length; i++) {
      const k = TOOTH_KINDS[i];
      const g = toothGeometry(k, !high);
      this._disposables.push(g);
      this._toothGeos.set(k, { geo: g, normScale: normalizeGeoSize(g, 0.042) });
    }

    // 3. Build tumbled frosted sea-glass geometries & translucent light-catching materials
    this._glassGeos = [];
    for (let v = 0; v < 3; v++) {
      const g = buildSeaGlassGeometry(v, high);
      this._disposables.push(g);
      this._glassGeos.push(g);
    }
    this._glassMats = [];
    for (let i = 0; i < GLASS_PALETTE.length; i++) {
      const hex = GLASS_PALETTE[i];
      const mat = high
        ? phys(
            {
              color: hex,
              roughness: 0.34,
              metalness: 0.0,
              clearcoat: 0.6,
              clearcoatRoughness: 0.25,
              transparent: true,
              opacity: 0.84,
              emissive: hex,
              emissiveIntensity: 0.18,
            },
            { key: `pickup_glass_hi_${i}`, caustics: 0.4, rim: 0.35, translucency: 0.72 }
          )
        : std(
            {
              color: hex,
              roughness: 0.38,
              metalness: 0.0,
              transparent: true,
              opacity: 0.84,
              emissive: hex,
              emissiveIntensity: 0.22,
            },
            { key: `pickup_glass_lo_${i}`, caustics: 0.2, rim: 0.25 }
          );
      this._disposables.push(mat);
      this._glassMats.push(mat);
    }

    // 4. Pre-allocate 8 concurrent pickup display slots (zero allocations in play() or update())
    this._slots = [];
    const fallbackGeo = this._glassGeos[0];
    for (let i = 0; i < MAX_SLOTS; i++) {
      const shellMesh = new THREE.Mesh(
        this._shellGeos.length > 0 ? this._shellGeos[0].geo : fallbackGeo,
        this._shellMat
      );
      shellMesh.visible = false;
      shellMesh.castShadow = high;

      const toothMesh = new THREE.Mesh(
        this._toothGeos.get('sand_tiger').geo,
        this._toothMat
      );
      toothMesh.visible = false;
      toothMesh.castShadow = high;

      const glassMesh = new THREE.Mesh(this._glassGeos[0], this._glassMats[0]);
      glassMesh.visible = false;
      glassMesh.castShadow = false;

      const group = new THREE.Group();
      group.visible = false;
      group.add(shellMesh, toothMesh, glassMesh);
      this.object.add(group);

      this._slots.push({
        active: false,
        kind: 'shell',
        id: '',
        rare: false,
        t0: -999,
        dur: 1.5,
        seed: 1,
        pos: new THREE.Vector3(),
        baseScale: 1.0,
        group,
        shellMesh,
        toothMesh,
        glassMesh,
      });
    }

    // 5. Instanced shedding beach sand grains
    const rng = mulberry32(this.seed ^ 0x44a1c);
    const sandGeo = new THREE.DodecahedronGeometry(0.0055, 0);
    const sandMat = std({ color: 0xbfa884, roughness: 0.9, metalness: 0.0 }, { key: 'pickup_sand', caustics: 0.0 });
    this._disposables.push(sandGeo, sandMat);
    const sandPerSlot = high ? 20 : 9;
    this._sandInst = new THREE.InstancedMesh(sandGeo, sandMat, MAX_SLOTS * sandPerSlot);
    this._sandInst.frustumCulled = false;
    this._sandMeta = [];
    for (let s = 0; s < MAX_SLOTS; s++) {
      for (let k = 0; k < sandPerSlot; k++) {
        const idx = s * sandPerSlot + k;
        this._sandMeta.push({
          slot: s,
          ang: rng() * TAU,
          radSpeed: 0.08 + rng() * 0.24,
          upSpeed: 0.14 + rng() * 0.34,
          delay: rng() * 0.28,
          size: 0.55 + rng() * 1.05,
        });
        const shade = 0.8 + rng() * 0.25;
        _cTmp.setRGB(shade, shade * 0.95, shade * 0.88);
        this._sandInst.setColorAt(idx, _cTmp);
      }
    }
    if (this._sandInst.instanceColor) this._sandInst.instanceColor.needsUpdate = true;
    this.object.add(this._sandInst);

    // 6. Instanced glistening water droplets
    const dropGeo = new THREE.OctahedronGeometry(0.0045, high ? 1 : 0);
    const dropMat = std(
      {
        color: 0xe6f6ff,
        roughness: 0.08,
        metalness: 0.15,
        transparent: true,
        opacity: 0.82,
      },
      { key: 'pickup_droplet', caustics: 0.3, rim: 0.4 }
    );
    this._disposables.push(dropGeo, dropMat);
    const dropPerSlot = high ? 16 : 7;
    this._dropInst = new THREE.InstancedMesh(dropGeo, dropMat, MAX_SLOTS * dropPerSlot);
    this._dropInst.frustumCulled = false;
    this._dropMeta = [];
    for (let s = 0; s < MAX_SLOTS; s++) {
      for (let k = 0; k < dropPerSlot; k++) {
        this._dropMeta.push({
          slot: s,
          ang: rng() * TAU,
          radSpeed: 0.12 + rng() * 0.28,
          upSpeed: 0.25 + rng() * 0.42,
          delay: 0.05 + rng() * 0.45,
          size: 0.6 + rng() * 0.9,
        });
      }
    }
    this.object.add(this._dropInst);

    // 7. Instanced compact world-space specular glint motes (zero screen-covering flashes)
    const glintTex = makeGlintTexture();
    const glintGeo = new THREE.PlaneGeometry(0.036, 0.036);
    const glintMat = new THREE.MeshBasicMaterial({
      map: glintTex,
      color: 0xffffff,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this._disposables.push(glintTex, glintGeo, glintMat);
    const glintPerSlot = high ? 10 : 5;
    this._glintInst = new THREE.InstancedMesh(glintGeo, glintMat, MAX_SLOTS * glintPerSlot);
    this._glintInst.frustumCulled = false;
    this._glintMeta = [];
    for (let s = 0; s < MAX_SLOTS; s++) {
      for (let k = 0; k < glintPerSlot; k++) {
        this._glintMeta.push({
          slot: s,
          ang: (k / glintPerSlot) * TAU + rng() * 0.4,
          orbitR: 0.035 + rng() * 0.065,
          yOff: (rng() - 0.4) * 0.08,
          phase: rng() * TAU,
          rareOnly: k >= Math.ceil(glintPerSlot * 0.45),
        });
      }
    }
    this.object.add(this._glintInst);

    this._loaded = true;
    this.update(0, 0, null);
  }

  play({ kind = 'shell', id = '', pos = null, rare = false, t0 = 0, seed = 1 } = {}) {
    if (!this._loaded) return;
    // Prefer an inactive slot; otherwise recycle oldest round-robin slot
    let slot = null;
    for (let i = 0; i < MAX_SLOTS; i++) {
      if (!this._slots[i].active) {
        slot = this._slots[i];
        break;
      }
    }
    if (!slot) {
      slot = this._slots[this._slotCursor];
      this._slotCursor = (this._slotCursor + 1) % MAX_SLOTS;
    }

    const cleanKind = kind === 'tooth' || kind === 'glass' ? kind : 'shell';
    const rng = mulberry32(((seed | 0) * 7919) ^ 0x5f375);

    slot.active = true;
    slot.kind = cleanKind;
    slot.id = String(id || '');
    slot.rare = Boolean(rare);
    slot.t0 = Number(t0) || 0;
    slot.dur = slot.rare ? 2.15 : 1.48;
    slot.seed = (seed | 0) || 1;

    if (pos) {
      const px = pos.x ?? 0;
      const pz = pos.z ?? 0;
      const py = pos.y !== undefined ? pos.y : beachY(px, pz);
      slot.pos.set(px, py, pz);
    } else {
      slot.pos.set(0, 0, 0);
    }

    slot.shellMesh.visible = false;
    slot.toothMesh.visible = false;
    slot.glassMesh.visible = false;

    if (cleanKind === 'shell') {
      const entry =
        this._shellGeoById.get(slot.id) ||
        this._shellGeos[Math.floor(rng() * Math.max(1, this._shellGeos.length))];
      if (entry) {
        slot.shellMesh.geometry = entry.geo;
        slot.baseScale = entry.normScale * (slot.rare ? 1.25 : 1.0);
      } else {
        slot.baseScale = 1.0;
      }
      slot.shellMesh.visible = true;
    } else if (cleanKind === 'tooth') {
      const tk = this._toothGeos.has(slot.id)
        ? slot.id
        : slot.rare
          ? 'megalodon'
          : TOOTH_KINDS[Math.floor(rng() * 4)];
      const entry = this._toothGeos.get(tk) || this._toothGeos.get('sand_tiger');
      slot.toothMesh.geometry = entry.geo;
      slot.baseScale = entry.normScale * (slot.rare ? 1.32 : 1.0);
      slot.toothMesh.visible = true;
    } else {
      // 'glass': frosted sea glass (rare favors vivid cobalt or honey amber)
      const gIdx = Math.floor(rng() * this._glassGeos.length);
      const mIdx = slot.rare
        ? (rng() > 0.5 ? 2 : 3)
        : Math.floor(rng() * this._glassMats.length);
      slot.glassMesh.geometry = this._glassGeos[gIdx];
      slot.glassMesh.material = this._glassMats[mIdx];
      slot.baseScale = slot.rare ? 1.35 : 1.08;
      slot.glassMesh.visible = true;
    }

    // Set per-slot glint tint based on kind and rarity
    const glintPerSlot = this._glintMeta.length / MAX_SLOTS;
    const sIdx = this._slots.indexOf(slot);
    if (cleanKind === 'shell') {
      _cTmp.setHex(slot.rare ? 0xffe4a8 : 0xfff5dc);
    } else if (cleanKind === 'tooth') {
      _cTmp.setHex(slot.rare ? 0xffd28a : 0xdce8f8);
    } else {
      _cTmp.setHex(slot.rare ? 0x9cf0ff : 0xb8f5e0);
    }
    for (let k = 0; k < glintPerSlot; k++) {
      this._glintInst.setColorAt(sIdx * glintPerSlot + k, _cTmp);
    }
    if (this._glintInst.instanceColor) this._glintInst.instanceColor.needsUpdate = true;
  }

  update(dt, time, camera) {
    if (!this._loaded) return;
    const t = Number(time) || 0;
    const sc = this.scale;

    if (camera) {
      _qCam.copy(camera.quaternion);
    } else {
      _qCam.identity();
    }

    // 1. Update each active pickup slot's rising, turning, light-catching arc
    for (let s = 0; s < MAX_SLOTS; s++) {
      const slot = this._slots[s];
      const age = t - slot.t0;
      if (!slot.active || age < 0 || age > slot.dur) {
        slot.group.visible = false;
        continue;
      }

      slot.group.visible = true;
      const u = age / slot.dur; // 0..1
      const seedOff = (slot.seed & 255) * 0.13;

      // Distinct rise & turn choreography per kind
      const maxH = (slot.rare ? 0.35 : 0.24) * sc;
      let rise = 0;
      let yaw = 0;
      let pitch = 0;
      let roll = 0;
      let popScale = 1.0;

      if (slot.kind === 'shell') {
        // Graceful coastal arc with subtle wave-rocking and smooth spin to catch specular light
        rise = Math.sin(smoothstep(0.0, 0.78, u) * Math.PI * 0.5) * maxH;
        rise *= 1.0 - smoothstep(0.82, 1.0, u) * 0.25;
        yaw = u * TAU * (slot.rare ? 2.0 : 1.25) + seedOff;
        pitch = 0.35 + Math.sin(u * Math.PI * 2.0) * 0.22;
        roll = Math.cos(u * Math.PI * 2.0) * 0.18;
      } else if (slot.kind === 'tooth') {
        // Crisp lift, broadside presentation pause at apex so glint sweeps across dark enamel serrations
        rise = smoothstep(0.0, 0.32, u) * maxH * (1.0 - smoothstep(0.84, 1.0, u) * 0.18);
        const spinA = smoothstep(0.0, 0.38, u) * Math.PI * 1.15;
        const spinB = smoothstep(0.68, 1.0, u) * Math.PI * (slot.rare ? 1.85 : 0.85);
        yaw = spinA + spinB + seedOff;
        pitch = 0.18 * Math.sin(u * Math.PI);
        roll = -0.15 + Math.sin(u * Math.PI * 3.0) * 0.08;
      } else {
        // 'glass': buoyant gentle tumble catching sunlight through frosted translucent body
        rise = Math.sin(Math.min(1.0, u * 1.15) * Math.PI * 0.5) * maxH * (1.0 - smoothstep(0.82, 1.0, u) * 0.2);
        yaw = u * TAU * (slot.rare ? 1.75 : 1.1) + seedOff;
        pitch = u * TAU * 0.75 + 0.4;
        roll = Math.sin(u * TAU) * 0.45;
      }

      // Smooth appear and clean fade-out shrink at end of presentation
      popScale = smoothstep(0.0, 0.08, u) * (1.0 - smoothstep(0.84, 1.0, u));
      const finalScale = slot.baseScale * sc * popScale;

      slot.group.position.set(slot.pos.x, slot.pos.y + 0.04 * sc + rise, slot.pos.z);
      slot.group.rotation.set(pitch, yaw, roll);
      slot.group.scale.setScalar(Math.max(0.0001, finalScale));
    }

    // 2. Update shedding sand grains (strongest for 'shell' and 'tooth')
    const grav = 2.6 * sc;
    for (let i = 0; i < this._sandMeta.length; i++) {
      const sm = this._sandMeta[i];
      const slot = this._slots[sm.slot];
      const age = slot.active ? (t - slot.t0 - sm.delay) : -1;
      const life = slot.kind === 'glass' ? 0.38 : 0.68;

      if (!slot.active || age < 0 || age > life || t - slot.t0 > slot.dur) {
        _vPos.set(0, -100, 0);
        _qTmp.identity();
        _vScale.set(0.0001, 0.0001, 0.0001);
        _mTmp.compose(_vPos, _qTmp, _vScale);
        this._sandInst.setMatrixAt(i, _mTmp);
        continue;
      }

      const burst = slot.kind === 'tooth' ? 1.25 : 1.0;
      const r = sm.radSpeed * burst * sc * age;
      const px = slot.pos.x + Math.cos(sm.ang) * r;
      const pz = slot.pos.z + Math.sin(sm.ang) * r;
      const py = slot.pos.y + 0.05 * sc + sm.upSpeed * burst * sc * age - 0.5 * grav * age * age;
      const fade = smoothstep(0.0, 0.06, age) * (1.0 - smoothstep(life * 0.6, life, age));
      const s = sm.size * sc * fade * (slot.rare ? 1.15 : 0.9);

      _vPos.set(px, Math.max(slot.pos.y + 0.005 * sc, py), pz);
      _eTmp.set(age * 8.0, sm.ang, age * 6.0, 'YXZ');
      _qTmp.setFromEuler(_eTmp);
      _vScale.set(s, s, s);
      _mTmp.compose(_vPos, _qTmp, _vScale);
      this._sandInst.setMatrixAt(i, _mTmp);
    }
    this._sandInst.instanceMatrix.needsUpdate = true;

    // 3. Update glistening water droplets (strongest for 'glass' and 'shell')
    for (let i = 0; i < this._dropMeta.length; i++) {
      const dm = this._dropMeta[i];
      const slot = this._slots[dm.slot];
      const age = slot.active ? (t - slot.t0 - dm.delay) : -1;
      const life = slot.rare ? 0.92 : 0.68;

      if (!slot.active || age < 0 || age > life || t - slot.t0 > slot.dur) {
        _vPos.set(0, -100, 0);
        _qTmp.identity();
        _vScale.set(0.0001, 0.0001, 0.0001);
        _mTmp.compose(_vPos, _qTmp, _vScale);
        this._dropInst.setMatrixAt(i, _mTmp);
        continue;
      }

      const kMult = slot.kind === 'glass' ? 1.25 : slot.kind === 'shell' ? 1.05 : 0.72;
      const r = dm.radSpeed * kMult * sc * age;
      const px = slot.pos.x + Math.cos(dm.ang) * r;
      const pz = slot.pos.z + Math.sin(dm.ang) * r;
      const py = slot.pos.y + 0.14 * sc + dm.upSpeed * kMult * sc * age - 0.5 * grav * 0.85 * age * age;
      const fade = smoothstep(0.0, 0.06, age) * (1.0 - smoothstep(life * 0.55, life, age));
      const s = dm.size * sc * fade * (slot.rare ? 1.2 : 0.9);

      _vPos.set(px, Math.max(slot.pos.y + 0.01 * sc, py), pz);
      _qTmp.identity();
      _vScale.set(s, s * 1.25, s);
      _mTmp.compose(_vPos, _qTmp, _vScale);
      this._dropInst.setMatrixAt(i, _mTmp);
    }
    this._dropInst.instanceMatrix.needsUpdate = true;

    // 4. Update compact world-space specular glint motes (camera-facing billboards, bounded near the find)
    for (let i = 0; i < this._glintMeta.length; i++) {
      const gm = this._glintMeta[i];
      const slot = this._slots[gm.slot];
      const age = slot.active ? (t - slot.t0) : -1;

      if (!slot.active || age < 0 || age > slot.dur || (gm.rareOnly && !slot.rare)) {
        _vPos.set(0, -100, 0);
        _qTmp.identity();
        _vScale.set(0.0001, 0.0001, 0.0001);
        _mTmp.compose(_vPos, _qTmp, _vScale);
        this._glintInst.setMatrixAt(i, _mTmp);
        continue;
      }

      const u = age / slot.dur;
      const env = smoothstep(0.06, 0.25, u) * (1.0 - smoothstep(0.75, 0.98, u));
      const twinkle = Math.pow(0.5 + 0.5 * Math.sin(t * (slot.rare ? 10.5 : 7.5) + gm.phase), 2.5);
      const rad = gm.orbitR * (slot.rare ? 1.35 : 0.95) * sc;
      const ang = gm.ang + age * (slot.rare ? 2.4 : 1.5);

      const cx = slot.group.position.x + Math.cos(ang) * rad;
      const cy = slot.group.position.y + gm.yOff * sc + Math.sin(age * 3.0 + gm.phase) * 0.025 * sc;
      const cz = slot.group.position.z + Math.sin(ang) * rad;

      const s = sc * env * (0.25 + 0.95 * twinkle) * (slot.rare ? 1.35 : 0.82);
      _vPos.set(cx, cy, cz);
      _vScale.set(s, s, s);
      _mTmp.compose(_vPos, _qCam, _vScale);
      this._glintInst.setMatrixAt(i, _mTmp);
    }
    this._glintInst.instanceMatrix.needsUpdate = true;
  }

  _clearMeshes() {
    while (this.object.children.length > 0) {
      this.object.remove(this.object.children[0]);
    }
    for (let i = 0; i < this._disposables.length; i++) {
      const d = this._disposables[i];
      if (d && typeof d.dispose === 'function') d.dispose();
    }
    this._disposables.length = 0;
    this._slots = [];
    this._sandInst = null;
    this._dropInst = null;
    this._glintInst = null;
  }

  dispose() {
    this._clearMeshes();
    if (this.scene && this.object.parent === this.scene) {
      this.scene.remove(this.object);
    }
    this._loaded = false;
  }
}

export default PickupFx;
