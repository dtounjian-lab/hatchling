// Everything a turtle might eat (and the plastic she must not), spread through
// every zone. Each type is one InstancedMesh: it keeps the books (where each item is, its color).
// What is drawn comes from the reef kit once that has loaded: a second set of meshes, filled every
// frame with the items near her, so the rules of the game never see the difference.
import * as THREE from 'three';
import { Assets } from '../core/assets.js';
import { glassMaterial, glassGeometry, JELLY_KINDS } from './jellies.js';
import { bagGeometry, bagMaterial } from './plastic.js';
import { SHAPE, stuffMaterial } from '../play/sweep-rubbish.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { std } from '../core/shared.js';
import { bedY, zoneIndexAt } from '../world/terrain.js';
import { clearOf } from '../world/colliders.js';
import { rand, pick, smoothstep, mulberry32, TAU } from '../core/util.js';
import { TUNE } from '../tuning.js';

const NI = (g) => { const n = g.index ? g.toNonIndexed() : g; if (n.attributes.uv) n.deleteAttribute('uv'); return n; };
const merge = (arr) => { const g = mergeGeometries(arr.map(NI)); g.computeVertexNormals(); return g; };

function bladeTuft(n, h) {
  const parts = [];
  for (let i = 0; i < n; i++) {
    const b = new THREE.PlaneGeometry(0.07, h, 1, 5);
    b.translate(0, h / 2, 0);
    b.rotateZ((Math.random() - 0.5) * 0.5);
    b.rotateY((i / n) * Math.PI + Math.random());
    b.translate((Math.random() - 0.5) * 0.15, 0, (Math.random() - 0.5) * 0.15);
    parts.push(b);
  }
  return merge(parts);
}

function algaeGeo() {
  const parts = [];
  for (let i = 0; i < 9; i++) {
    const l = new THREE.SphereGeometry(1, 8, 6);
    l.scale(0.16, 0.42, 0.05);
    l.translate(0, 0.38, 0);
    l.rotateZ((Math.random() - 0.5) * 1.2);
    l.rotateY((i / 9) * TAU);
    l.translate(0, 0.05 * (i % 3), 0);
    parts.push(l);
  }
  return merge(parts);
}

function crabGeo() {
  const parts = [];
  const body = new THREE.SphereGeometry(1, 12, 8);
  body.scale(0.5, 0.22, 0.38);
  body.translate(0, 0.25, 0);
  parts.push(body);
  for (let s = -1; s <= 1; s += 2) {
    for (let k = 0; k < 3; k++) {
      const leg = new THREE.CylinderGeometry(0.035, 0.045, 0.55, 4);
      leg.rotateZ(s * (1.0 + k * 0.1));
      leg.translate(s * 0.55, 0.12, -0.2 + k * 0.2);
      parts.push(leg);
    }
    const claw = new THREE.SphereGeometry(0.13, 8, 6);
    claw.scale(1.3, 0.8, 1);
    claw.translate(s * 0.32, 0.26, 0.48);
    parts.push(claw);
    const eye = new THREE.CylinderGeometry(0.025, 0.025, 0.2, 4);
    eye.translate(s * 0.12, 0.45, 0.28);
    parts.push(eye);
  }
  return merge(parts);
}

function shrimpGeo() {
  const parts = [];
  const body = new THREE.TorusGeometry(0.3, 0.09, 6, 12, Math.PI * 1.15);
  body.rotateY(Math.PI / 2);
  body.rotateX(-0.3);
  parts.push(body);
  const tail = new THREE.ConeGeometry(0.1, 0.18, 4);
  tail.translate(0, -0.3, -0.05);
  parts.push(tail);
  for (let s = -1; s <= 1; s += 2) {
    const ant = new THREE.CylinderGeometry(0.008, 0.008, 0.7, 3);
    ant.rotateX(1.1);
    ant.rotateY(s * 0.3);
    ant.translate(s * 0.05, 0.35, 0.45);
    parts.push(ant);
  }
  return merge(parts);
}

function conchGeo() {
  const pts = [];
  for (let i = 0; i <= 14; i++) {
    const t = i / 14;
    pts.push(new THREE.Vector2(0.02 + Math.sin(t * Math.PI) * 0.35 * (1 - t * 0.5) + (i % 2 ? 0.03 : 0), t * 0.9));
  }
  const g = new THREE.LatheGeometry(pts, 14);
  g.rotateZ(Math.PI / 2 - 0.2);
  g.translate(0.4, 0.2, 0);
  const lip = new THREE.SphereGeometry(0.25, 10, 8);
  lip.scale(1.2, 0.6, 0.9);
  lip.translate(0.1, 0.18, 0.1);
  return merge([g, lip]);
}

export function jellyGeo() {
  const parts = [];
  const bellPts = [];
  for (let i = 0; i <= 12; i++) {
    const a = (i / 12) * Math.PI * 0.5;
    bellPts.push(new THREE.Vector2(Math.sin(a) * 0.5 + (i === 12 ? 0.04 : 0), Math.cos(a) * 0.42));
  }
  const bell = new THREE.LatheGeometry(bellPts, 18);
  parts.push(bell);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    const t = new THREE.CylinderGeometry(0.012, 0.006, 1.2, 3, 8);
    t.translate(Math.cos(a) * 0.38, -0.6, Math.sin(a) * 0.38);
    parts.push(t);
  }
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + 0.4;
    const t = new THREE.CylinderGeometry(0.05, 0.02, 0.7, 4, 6);
    t.translate(Math.cos(a) * 0.08, -0.35, Math.sin(a) * 0.08);
    parts.push(t);
  }
  return merge(parts);
}

function spongeGeo() {
  const pts = [];
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    pts.push(new THREE.Vector2(0.22 + 0.12 * Math.sin(t * 2.6) + (i === 10 ? 0.04 : 0), t * 1.0));
  }
  for (let i = 10; i >= 1; i--) {
    const t = i / 10;
    pts.push(new THREE.Vector2(0.16 + 0.1 * Math.sin(t * 2.6), t * 0.98));
  }
  const a = new THREE.LatheGeometry(pts, 14);
  const b = a.clone(); b.scale(0.7, 0.7, 0.7); b.translate(0.35, 0, 0.1);
  return merge([a, b]);
}

function squirtGeo() {
  const parts = [];
  for (let i = 0; i < 4; i++) {
    const pts = [];
    for (let k = 0; k <= 8; k++) {
      const t = k / 8;
      pts.push(new THREE.Vector2(0.02 + Math.sin(t * Math.PI * 0.9) * 0.14 + (k === 8 ? 0.02 : 0), t * 0.45));
    }
    const g = new THREE.LatheGeometry(pts, 10);
    g.rotateZ((Math.random() - 0.5) * 0.6);
    g.translate(Math.cos(i * 1.7) * 0.15, 0, Math.sin(i * 1.7) * 0.15);
    parts.push(g);
  }
  return merge(parts);
}

// (the ledger's stand-in, never drawn once the kit is there)
function plasticGeo() {
  const g = new THREE.SphereGeometry(0.5, 14, 10, 0, TAU, 0, Math.PI * 0.75);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const n = Math.sin(x * 13) * Math.cos(z * 11) * 0.06 + Math.sin(y * 17 + x * 5) * 0.04;
    p.setXYZ(i, x * (1 + n) * 0.8, y * 1.3 + n, z * (1 + n) * 0.8);
  }
  const h1 = new THREE.TorusGeometry(0.14, 0.02, 4, 10, Math.PI);
  h1.translate(-0.15, 0.62, 0);
  const h2 = h1.clone(); h2.translate(0.3, 0, 0);
  return merge([g, h1, h2]);
}

// type config: geometry, material, colors, placement ('floor' | 'mid' | 'surface'), motion
function makeTypes() {
  const sway = /* glsl */ `
    { float hh = max(position.y, 0.0); vec3 ip = vec3(instanceMatrix[3].x, 0.0, instanceMatrix[3].z);
      float ph = uTime * 1.2 + ip.x * 0.3 + ip.z * 0.2;
      transformed.x += sin(ph) * hh * hh * 0.4; transformed.z += cos(ph * 1.2) * hh * hh * 0.25; }`;
  const glowFrag = (k) => /* glsl */ `totalEmissiveRadiance += diffuseColor.rgb * (${k} + 1.6 * smoothstep(-50.0, -130.0, vWPos.y)) * (0.8 + 0.2 * sin(uTime * 2.0 + vWPos.x));`;
  return {
    seagrass: { geo: bladeTuft(8, 1.0), mat: std({ color: 0xffffff, roughness: 0.7, side: THREE.DoubleSide }, { key: 'f_sg', vertexTransform: sway, fragEmissive: 'totalEmissiveRadiance += diffuseColor.rgb * 0.12;' }), colors: ['#6fdc6a', '#8be36b', '#58c96e'], place: 'floor', max: 90 },
    algae: { geo: algaeGeo(), mat: std({ color: 0xffffff, roughness: 0.6, side: THREE.DoubleSide }, { key: 'f_al', vertexTransform: sway, fragEmissive: 'totalEmissiveRadiance += diffuseColor.rgb * 0.15;' }), colors: ['#e0584e', '#7fcf5a', '#d9a33f', '#c7486e'], place: 'floor', max: 150 },
    crab: { geo: crabGeo(), mat: std({ color: 0xffffff, roughness: 0.5 }, { key: 'f_cr', rim: 0.3, fragEmissive: 'totalEmissiveRadiance += diffuseColor.rgb * 0.18;' }), colors: ['#ff6a3d', '#ff8a4c', '#e8503a'], place: 'floor', max: 100, move: 'scuttle' },
    shrimp: { geo: shrimpGeo(), mat: std({ color: 0xffffff, roughness: 0.3, transparent: true, opacity: 0.9 }, { key: 'f_sh', rim: 0.6, fragEmissive: glowFrag('0.2') }), colors: ['#ff9fb8', '#ffb3a0', '#ff6f7f'], place: 'low', max: 110, move: 'dart' },
    conch: { geo: conchGeo(), mat: std({ color: 0xffffff, roughness: 0.4 }, { key: 'f_co', rim: 0.25, fragEmissive: 'totalEmissiveRadiance += diffuseColor.rgb * 0.15;' }), colors: ['#f7c9a0', '#f2b48a', '#fcd9b8'], place: 'floor', max: 60, move: 'creep' },
    jelly: { geo: jellyGeo(), mat: std({ color: 0xffffff, roughness: 0.2, transparent: true, opacity: 0.72, depthWrite: false, side: THREE.DoubleSide }, {
      key: 'f_je', rim: 0.9, caustics: 0.4,
      vertexTransform: /* glsl */ `
        { vec3 ip = instanceMatrix[3].xyz; float ph = uTime * 2.2 + ip.x * 0.7 + ip.z * 0.3;
          float pulse = sin(ph);
          if (position.y > -0.02) { transformed.xz *= 1.0 + pulse * 0.12; transformed.y *= 1.0 - pulse * 0.1; }
          else { float d = -position.y; transformed.x += sin(ph * 0.7 - d * 3.0) * d * 0.15; transformed.z += cos(ph * 0.6 - d * 2.5) * d * 0.15; } }`,
      fragEmissive: glowFrag('0.35'),
    }), colors: ['#c9a8ff', '#8fd8ff', '#ffb3e6', '#a0fff0'], place: 'mid', max: 170, move: 'drift' },
    sponge: { geo: spongeGeo(), mat: std({ color: 0xffffff, roughness: 0.85, side: THREE.DoubleSide }, { key: 'f_sp', fragEmissive: 'totalEmissiveRadiance += diffuseColor.rgb * 0.16;' }), colors: ['#ff9a3c', '#a56bff', '#ffd23c', '#ff5f7e', '#e8e2d0'], place: 'floor', max: 90 },
    squirt: { geo: squirtGeo(), mat: std({ color: 0xffffff, roughness: 0.2, transparent: true, opacity: 0.8 }, { key: 'f_sq', rim: 0.6, fragEmissive: glowFrag('0.25') }), colors: ['#8fd3ff', '#ffe36b', '#b8a4ff', '#7fffd4'], place: 'floor', max: 80 },
    plastic: { geo: plasticGeo(), mat: std({ color: 0xffffff, roughness: 0.25, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide }, { key: 'f_pl', rim: 0.8, caustics: 0.3 }), colors: ['#f4f4f4', '#e8f0f2', '#dfe8ff', '#ffe9e9'], place: 'mid', max: 120, move: 'drift' },
  };
}

// counts per zone: reef, kelp, open, deep
const ZONE_TABLE = {
  reef: { z: [-95, -415], sizeK: 1.0, counts: { seagrass: 40, algae: 30, crab: 22, shrimp: 22, conch: 14, jelly: 16, sponge: 34, squirt: 24, plastic: 8 } },
  kelp: { z: [-425, -715], sizeK: 1.6, counts: { seagrass: 12, algae: 44, crab: 26, shrimp: 24, conch: 16, jelly: 26, sponge: 16, squirt: 16, plastic: 8 } },
  open: { z: [-725, -1045], sizeK: 2.2, counts: { seagrass: 0, algae: 34, crab: 14, shrimp: 28, conch: 0, jelly: 70, sponge: 10, squirt: 24, plastic: 6 } },
  deep: { z: [-1055, -1360], sizeK: 2.6, counts: { seagrass: 0, algae: 22, crab: 26, shrimp: 26, conch: 14, jelly: 46, sponge: 26, squirt: 12, plastic: 2 } },
};

const NEXT = { reef: 'kelp', kelp: 'open' };
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _p = new THREE.Vector3();
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0), _c = new THREE.Color();

export class Food {
  // (again once the reef's rock exists: the reef arrives after the food is laid out)
  settle() { for (const it of this.items) { clearOf(it.home, it.size * 0.4, it.type === 'plastic'); it.pos.copy(it.home); } }
  // may a meal be drawn that way? Not into a coral (she swam past on the other side of a slab, and a conch went after her into the middle of it)
  way(p, d) {
    const S = this.solids; if (!S || !S.ready) return true;
    const x = p.x + d.x, y = p.y + d.y, z = p.z + d.z, L = S.gather(S.sight, x, y, z, 1, null, false);
    if (!L.length) return true;
    const then = S.dist(L, x, y, z); return then > 0.05 || then >= S.dist(L, p.x, p.y, p.z);
  }
  constructor(scene) {
    this.types = makeTypes();
    this.items = [];
    this.meshes = {};
    const col = new THREE.Color();
    for (const [t, cfg] of Object.entries(this.types)) {
      const m = new THREE.InstancedMesh(cfg.geo, cfg.mat, cfg.max);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.frustumCulled = false;
      if (t === 'jelly' || t === 'plastic') m.renderOrder = 6;
      scene.add(m);
      this.meshes[t] = m;
      cfg.used = 0;
      for (let i = 0; i < cfg.max; i++) { m.setMatrixAt(i, ZERO); m.setColorAt(i, col.set('#ffffff')); }
    }
    for (const [zid, Z] of Object.entries(ZONE_TABLE)) {
      for (const [t, n] of Object.entries(Z.counts)) {
        const cfg = this.types[t];
        for (let k = 0; k < n && cfg.used < cfg.max; k++) {
          const idx = cfg.used++;
          const x = rand(-170, 170) * (Z.z[0] > -200 ? 0.6 : 1);
          const z = rand(Z.z[1], Z.z[0]);
          const g = bedY(x, z);
          let y;
          if (cfg.place === 'floor') y = g;
          else if (cfg.place === 'low') y = g + rand(0.4, 2.5) * Z.sizeK;
          else if (t === 'algae' && zid === 'open') y = rand(-2.5, -0.8); // sargassum rafts
          else y = Math.min(-1.2, rand(g + 3, Math.max(g + 4, zid === 'deep' ? -60 : -2)));
          const adrift = zid === 'open' && t !== 'sponge'; // (a sponge grows on the bottom, there too)
          if (adrift && cfg.place === 'floor' && t !== 'algae') y = rand(-40, -4); // drifting in the blue
          const size = rand(0.28, 0.45) * Z.sizeK * (t === 'jelly' ? 1.4 : 1) * (t === 'seagrass' ? 1.5 : 1);
          const it = {
            type: t, idx, zone: zid, home: new THREE.Vector3(x, y, z), pos: new THREE.Vector3(x, y, z),
            size, alive: true, respawn: 0, phase: rand(0, 100), yaw: rand(0, TAU), onFloor: cfg.place === 'floor' && !adrift,
            float: zid === 'open' && t === 'algae',
          };
          this.items.push(it);
          col.set(pick(cfg.colors)).offsetHSL(rand(-0.03, 0.03), 0, rand(-0.06, 0.06));
          this.meshes[t].setColorAt(idx, col);
        }
      }
    }
    // nothing edible hides inside a rock
    this.settle();
    this.layPlastic();
    for (const m of Object.values(this.meshes)) m.instanceColor.needsUpdate = true;
    // twinkles that mark food in her diet, so it is easy to spot
    this.glintMax = 72;
    const gg = new THREE.BufferGeometry();
    this.glintPos = new Float32Array(this.glintMax * 3).fill(-99999);
    this.glintSize = new Float32Array(this.glintMax);
    gg.setAttribute('position', new THREE.BufferAttribute(this.glintPos, 3).setUsage(THREE.DynamicDrawUsage));
    gg.setAttribute('aSize', new THREE.BufferAttribute(this.glintSize, 1).setUsage(THREE.DynamicDrawUsage));
    this.glint = new THREE.Points(gg, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
      uniforms: { uTime: { value: 0 } },
      vertexShader: 'uniform float uTime; attribute float aSize; varying float vT; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); vT = 0.55 + 0.45 * sin(uTime * 3.2 + position.x * 1.7 + position.z); gl_PointSize = aSize * (110.0 + 60.0 * vT) / max(1.0, -mv.z); gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'varying float vT; void main(){ vec2 c = gl_PointCoord - 0.5; float s = max(0.0, 1.0 - abs(c.x) * 12.0) * max(0.0, 1.0 - abs(c.y) * 2.4) + max(0.0, 1.0 - abs(c.y) * 12.0) * max(0.0, 1.0 - abs(c.x) * 2.4); s = s * 0.8 + smoothstep(0.3, 0.0, length(c)) * 0.9; gl_FragColor = vec4(vec3(0.75, 1.0, 0.8) * s * vT, s * vT); }',
    }));
    this.glint.frustumCulled = false;
    this.glint.renderOrder = 10;
    scene.add(this.glint);
    this.enabled = true;
    this.visible = true;
    this.scene = scene;
    this.kit = null; // the drawn meshes, per type (see loadKit)
  }

  // The plastic of one life: 24 pieces from the reef to the open Gulf, one to a square of a loose grid, so that no two are ever near
  // each other, and in the same places for both players. On her way through she meets five to eight of them. None is ever put near her,
  // and one that was swallowed does not come back.
  layPlastic(seed = 7) {
    const R = mulberry32((seed ^ 0x91a57) >>> 0), r = (a, b) => a + (b - a) * R(), L = this.items.filter((it) => it.type === 'plastic');
    let k = 0;
    for (const it of L) {
      const deep = it.zone === 'deep', col = k % 3, row = Math.floor(k / 3), out = row % 2 ? 26 : -26;
      const z = deep ? r(-1090, -1300) : -122 - row * 128 + r(-30, 30), x = deep ? r(-80, 80) : (col - 1) * 82 + out + r(-22, 22), g = bedY(x, z);
      it.home.set(x, deep ? r(-40, -15) : Math.max(g + 1.6, r(-11, -2.2)), z); clearOf(it.home, 0.6, true); it.pos.copy(it.home);
      it.alive = true; it.respawn = 0; it.met = false; it.onFloor = false; it.phase = r(0, 100); it.yaw = r(0, TAU); it.kind = Math.floor(R() * 8);
      it.size = r(0.36, 0.42) * (z > -420 ? 1 : z > -720 ? 1.4 : 1.8); if (!deep) k++;
    }
    this.met = 0; this.metJelly = false; this._first = true;
  }

  setVisible(v) {
    this.visible = v;
    this.glint.visible = v;
    for (const m of Object.values(this.meshes)) m.visible = v;
    if (this.kit) for (const list of Object.values(this.kit)) for (const k of list) k.mesh.visible = v;
  }

  // Swap the stand-in shapes for the reef kit. The old meshes stay as the books (matrices and colors by item),
  // off the scene; each type gets one or more drawn meshes, and every item picks the one that suits where it is.
  async loadKit() {
    let D, P, A;
    try { [D, P, A] = await Promise.all([Assets.meshes('reef_drifters'), Assets.meshes('reef_plants'), Assets.meshes('reef_animals')]); } catch (e) { return false; }
    const M = 2.1; // world units per meter for sea life
    // an item of middling size on the reef is drawn at its real size; the zones further out scale theirs up
    // with the turtle, as they always have
    const K = M / 0.42;
    const solid = (src, key, o = {}) => {
      const p = { color: 0xffffff, roughness: src.roughness ?? 0.8, metalness: o.metal ?? src.metalness ?? 0 };
      for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap']) if (src[k]) p[k] = src[k];
      if (src.alphaTest > 0) { p.alphaTest = 0.5; p.side = THREE.DoubleSide; }
      const mat = std(p, {
        key, caustics: o.caustics ?? 0.6, rim: o.rim ?? 0, translucency: o.thru ?? 0,
        uniforms: { uFk: { value: new THREE.Vector2(o.sway ?? 0, o.wiggle ?? 0) } },
        vertexHead: 'attribute vec4 aW; uniform vec2 uFk;',
        // kit weight r: 0 where a part is held, 1 at its free end. Blades and fronds lean with the surge;
        // legs, feelers and eye stalks fidget.
        vertexTransform: /* glsl */ `
          { vec3 ip = instanceMatrix[3].xyz; float fr = aW.r; float ph = uTime * 1.2 + ip.x * 0.3 + ip.z * 0.2;
            transformed.x += sin(ph) * fr * fr * uFk.x; transformed.z += cos(ph * 1.2) * fr * fr * uFk.x * 0.6;
            transformed.y += sin(uTime * 5.0 + ip.x * 3.0 + position.x * 60.0 + position.z * 40.0) * fr * uFk.y; }`,
        fragRoughness: 'roughnessFactor = max(roughnessFactor, 0.55);',
      });
      mat.vertexColors = false;
      return mat;
    };
    const geo = (src) => {
      const g = new THREE.BufferGeometry();
      g.setIndex(src.index);
      for (const k of ['position', 'normal', 'uv']) g.setAttribute(k, src.attributes[k]);
      g.setAttribute('aW', src.attributes.color);
      return g;
    };
    const mats = {
      green: solid(P.seagrass_turtle_a.material, 'f_green', { sway: 0.05, thru: 0.5, caustics: 0.8 }),
      weed: solid(D.sargassum_frond_a.material, 'f_weed', { sway: 0.03, thru: 0.6, caustics: 0.5 }),
      animal: solid(A.crab_blue.material, 'f_animal', { wiggle: 0.0025 }),
      sponge: solid(P.sponge_tube_yellow.material, 'f_soft', { sway: 0.004 }),
      // (foil with nothing bright to mirror goes black under water: keep it mostly paint)
      foil: solid(D.balloon_with_ribbon.material, 'f_foil', { sway: 0.05, caustics: 0.3, metal: 0.3, rim: 0.3 }),
      // the jellyfish she can eat are the round golden cannonballs, and only those: every clear one in the sea just drifts by
      jelly: glassMaterial(D.jelly_cannonball.material, { ...JELLY_KINDS.cannonball, look: [1.0, 0.8, 0.62, 0], light: [1.05, 0.7, 0.4, 0.25], paint: [1.0, 0.56, 0.12] }),
      squirt: glassMaterial(P.tunicate_cluster.material, { mode: 4, pulse: 0, trail: 0.0015, bell: 0.02, tint: [0.45, 0.6, 1.0], look: [1.0, 1.1, 0.3, 0], light: [0.9, 0.5, 0.2, 0.3] }),
      salp: glassMaterial(D.salp_chain.material, JELLY_KINDS.salp),
    };
    mats.jelly.color.setRGB(1.5, 0.82, 0.34);
    // [mesh, material, size against the old stand-in (1 = real size on the reef), glass, how far it is drawn]
    const V = (src, mat, k = 1, o = {}) => ({ src, mat, k: K * k, glass: !!o.glass, rate: o.rate ?? 0, far: o.far ?? 70, tint: o.tint ?? 0.12 });
    // (a piece of plastic, its geometry ready as it is; tints: the colours its paint may have)
    const P1 = (g, mat, k, tints) => ({ own: g, src: { name: 'plastic' }, mat, k, glass: false, rate: 0, far: 100, tint: 0, tints });
    const table = {
      seagrass: { list: [V(P.seagrass_turtle_a, mats.green, 0.67, { tint: 0.3 }), V(P.seagrass_manatee, mats.green, 0.67, { tint: 0.3 })], pick: (it) => it.idx % 3 === 0 ? 1 : 0 },
      // on the bottom, green feather algae and red weed; adrift near the surface it is sargassum
      algae: { list: [V(P.algae_caulerpa, mats.green, 1, { tint: 0.2 }), V(P.algae_red, mats.green, 1, { tint: 0.15 }), V(D.sargassum_frond_b, mats.weed, 1.1, { tint: 0.15 })], pick: (it) => (it.float || !it.onFloor ? 2 : it.idx % 2) },
      // blue crabs on the bottom; up in the weed, the little sargassum crab
      crab: { list: [V(A.crab_blue, mats.animal, 1, { far: 60 }), V(D.sargassum_crab, mats.weed, 1.7, { far: 40 })], pick: (it) => (it.onFloor || it.zone !== 'kelp' ? 0 : 1) },
      shrimp: { list: [V(A.shrimp_pink, mats.animal, 1, { far: 50 })], pick: () => 0 },
      conch: { list: [V(A.conch_queen, mats.animal, 1, { far: 60 }), V(A.conch_fighting, mats.animal, 1.5, { far: 50 })], pick: (it) => it.idx % 3 === 0 ? 1 : 0 },
      jelly: { list: [V(D.jelly_cannonball, mats.jelly, 1.5 / 1.4, { glass: true, rate: 1.2, far: 100 })], pick: () => 0 },
      sponge: { list: [V(P.sponge_tube_yellow, mats.sponge, 0.8, { far: 80, tint: 0.06 }), V(P.sponge_vase_azure, mats.sponge, 0.9, { far: 80, tint: 0.06 })], pick: (it) => it.idx % 2 },
      // sea squirts on the bottom; out in the blue their drifting cousins, a chain of salps
      squirt: { list: [V(P.tunicate_cluster, mats.squirt, 2.0, { glass: true, far: 45 }), V(D.salp_chain, mats.salp, 1, { glass: true, rate: 1.2, far: 55 })], pick: (it) => (it.onFloor ? 0 : 1) },
      plastic: { list: [
        P1(bagGeometry(0), bagMaterial(), 3.1), P1(bagGeometry(1, 11), bagMaterial(), 3.1), P1(SHAPE.bottle(), stuffMaterial(), 2.3, ['#e8463c', '#2f78c4']), P1(SHAPE.packet(), stuffMaterial(), 2.5, ['#e23f38', '#f09a22', '#8b3fa0']), P1(SHAPE.cup(), stuffMaterial(), 2.4, ['#c0392f', '#2d7d6b']),
        V(D.balloon_with_ribbon, mats.foil, 0.6, { far: 80, tint: 0 }),
      ], pick: (it) => [0, 1, 2, 3, 0, 4, 1, 5][it.kind ?? 0] },
    };
    for (const [t, T] of Object.entries(table)) {
      const cap = this.types[t].max;
      for (const v of T.list) {
        v.mesh = new THREE.InstancedMesh(v.own || (v.glass ? glassGeometry(v.src.geometry, cap) : geo(v.src.geometry)), v.mat, cap);
        if (v.own && !v.own.attributes.aSoft) v.own.setAttribute('aTint', new THREE.InstancedBufferAttribute(new Float32Array(cap * 4).fill(1), 4).setUsage(THREE.DynamicDrawUsage));
        v.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        v.mesh.count = 0;
        v.mesh.frustumCulled = false;
        v.mesh.visible = this.visible;
        if (v.glass) v.mesh.renderOrder = 6;
        else if (!v.own) { v.mesh.setColorAt(0, new THREE.Color(1, 1, 1)); v.mesh.instanceColor.setUsage(THREE.DynamicDrawUsage); }
        this.scene.add(v.mesh);
      }
      this.scene.remove(this.meshes[t]); // (still written to every frame: it is the ledger now)
    }
    this.kit = Object.fromEntries(Object.entries(table).map(([t, T]) => [t, Object.assign(T.list, { pick: T.pick })]));
    return true;
  }

  // Fill the drawn meshes with the living items near her (the ledger holds every item, most of them far away).
  drawKit(pp, time) {
    for (const list of Object.values(this.kit)) for (const v of list) v.n = 0;
    for (const it of this.items) {
      if (!it.alive) continue;
      const list = this.kit[it.type], v = list[list.pick(it)];
      const dx = it.pos.x - pp.x, dy = it.pos.y - pp.y, dz = it.pos.z - pp.z;
      if (dx * dx + dy * dy + dz * dz > v.far * v.far || v.n >= v.mesh.instanceMatrix.count) continue;
      const book = this.meshes[it.type], src = book.instanceMatrix.array, o = it.idx * 16;
      const dst = v.mesh.instanceMatrix.array, q = v.n * 16;
      for (let j = 0; j < 12; j++) dst[q + j] = src[o + j] * v.k;
      dst[q + 12] = src[o + 12]; dst[q + 13] = src[o + 13]; dst[q + 14] = src[o + 14]; dst[q + 15] = 1;
      if (v.glass) {
        const aJ = v.mesh.geometry.attributes.aJ.array, aF = v.mesh.geometry.attributes.aFx.array, e = v.n * 4;
        aJ[e] = it.phase % 1; aJ[e + 1] = v.rate * (0.85 + 0.3 * ((it.phase * 7.13) % 1)); aJ[e + 2] = (it.phase * 3.7) % 1; aJ[e + 3] = 1;
        aF[e] = 0; aF[e + 1] = 1; aF[e + 2] = 0; aF[e + 3] = 0;
      } else if (v.own) {
        if (v.tints) { _c.set(v.tints[it.idx % v.tints.length]); v.own.attributes.aTint.array.set([_c.r, _c.g, _c.b, (it.phase * 3.7) % 1], v.n * 4); v.own.attributes.aTint.needsUpdate = true; }
      } else {
        // a hint of the old color, so no two are quite alike
        const c = book.instanceColor.array, d = v.mesh.instanceColor.array, e = v.n * 3, k = v.tint;
        d[e] = 1 - k + c[it.idx * 3] * k; d[e + 1] = 1 - k + c[it.idx * 3 + 1] * k; d[e + 2] = 1 - k + c[it.idx * 3 + 2] * k;
      }
      v.n++;
    }
    for (const list of Object.values(this.kit)) for (const v of list) {
      v.mesh.count = v.n;
      if (!v.n) continue;
      v.mesh.instanceMatrix.needsUpdate = true;
      if (v.glass) { v.mesh.geometry.attributes.aJ.needsUpdate = true; v.mesh.geometry.attributes.aFx.needsUpdate = true; } else if (!v.own) v.mesh.instanceColor.needsUpdate = true;
    }
  }

  // Returns the item eaten this frame (at most one), or null.
  update(dt, time, player, canEat, diet = []) {
    if (!this.visible) return null;
    let eaten = null;
    const mouth = player.mouth;
    const reach = player.size * 0.62;
    const pp = player.pos;
    for (const it of this.items) {
      const mesh = this.meshes[it.type];
      if (!it.alive) {
        it.respawn -= dt;
        if (it.type !== 'plastic' && it.respawn <= 0 && it.home.distanceToSquared(pp) > 45 * 45) { it.alive = true; it.pos.copy(it.home); }
        else { mesh.setMatrixAt(it.idx, ZERO); continue; }
      }
      const t = time + it.phase;
      const cfg = this.types[it.type];
      // (how many pieces she came by in this life, and the first jellyfish: she is told about those once)
      if (it.type === 'plastic' && !it.met && canEat && it.pos.distanceToSquared(pp) < 22 * 22) { it.met = true; this.met++; }
      if (it.type === 'jelly' && !this.metJelly && canEat && it.pos.distanceToSquared(pp) < 15 * 15) this.metJelly = true;
      // cheap distance cull for motion updates
      const dx = it.home.x - pp.x, dz = it.home.z - pp.z;
      const far = dx * dx + dz * dz > 200 * 200;
      if (!far || this._first !== false) {
        if (cfg.move === 'drift') {
          it.pos.set(it.home.x + Math.sin(t * 0.15) * 2, it.home.y + Math.sin(t * 0.4) * 0.8, it.home.z + Math.cos(t * 0.12) * 2);
        } else if (cfg.move === 'dart') {
          it.pos.set(it.home.x + Math.sin(t * 0.6) * 1.2 * it.size * 3, it.home.y + Math.sin(t * 1.3) * 0.3, it.home.z + Math.cos(t * 0.45) * 1.2 * it.size * 3);
          it.yaw = t * 0.6;
        } else if (cfg.move === 'scuttle' && it.onFloor) {
          const a = Math.sin(t * 0.3) * 2.5 * it.size;
          it.pos.set(it.home.x + a, 0, it.home.z + Math.cos(t * 0.21) * it.size);
          it.pos.y = bedY(it.pos.x, it.pos.z);
        } else if (it.float) {
          it.pos.y = it.home.y + Math.sin(t * 0.6) * 0.2;
        }
        _q.setFromEuler(_e.set(it.type === 'plastic' ? Math.sin(t * 0.5) * 0.6 : 0, it.yaw + (cfg.move === 'scuttle' ? Math.PI / 2 : 0), it.type === 'plastic' ? Math.cos(t * 0.4) * 0.5 : 0));
        _m.compose(it.pos, _q, _s.setScalar(it.size));
        mesh.setMatrixAt(it.idx, _m);
      }
      // a gentle pull: food in her diet drifts into reach when she is close
      if (canEat && diet.includes(it.type)) {
        const md = it.pos.distanceTo(mouth);
        const pull = reach * 2.6 + it.size, B = TUNE.bite, wide = player.size * B.ahead;
        // (and what is close ahead of her comes over into her path, not toward her: from the lens behind her nobody can tell how near a shrimp is, and she went round and round it)
        if (md < wide && md > pull * 0.5) {
          player.forward(_p); const a = (it.pos.x - mouth.x) * _p.x + (it.pos.y - mouth.y) * _p.y + (it.pos.z - mouth.z) * _p.z, c = smoothstep(B.cone[0], B.cone[1], a / md);
          if (c > 0) {
            _p.multiplyScalar(a).add(mouth).sub(it.pos); if (it.onFloor) _p.y = 0;
            const l = _p.length(), go = Math.min(l * B.pull, player.size * B.most) * c * smoothstep(0, 0.4, 1 - md / wide) * dt;
            if (l > 1e-3 && this.way(it.pos, _p.multiplyScalar(go / l))) { it.home.add(_p); it.pos.add(_p); _m.compose(it.pos, _q, _s.setScalar(it.size)); mesh.setMatrixAt(it.idx, _m); }
          }
        }
        if (md < pull && md > 1e-3) {
          const k = Math.min(1, dt * 3.5 * (1 - md / pull) + dt);
          _p.copy(mouth).sub(it.pos).multiplyScalar(k);
          if (this.way(it.pos, _p)) {
            it.home.add(_p); it.pos.add(_p);
            _m.compose(it.pos, _q, _s.setScalar(it.size));
            mesh.setMatrixAt(it.idx, _m);
          }
        }
      }
      if (!eaten && canEat) {
        // (plastic only when she really runs into it: there is room to turn away at the last moment)
        const r = it.type === 'plastic' ? reach * 0.8 + it.size * 0.4 : reach + it.size * 0.55;
        if (it.pos.distanceToSquared(mouth) < r * r || (diet.includes(it.type) && it.pos.distanceToSquared(pp) < (player.size * TUNE.bite.touch) ** 2)) {
          eaten = it;
          it.alive = false;
          it.respawn = 50;
          mesh.setMatrixAt(it.idx, ZERO);
        }
      }
    }
    this._first = false;
    for (const m of Object.values(this.meshes)) m.instanceMatrix.needsUpdate = true;
    if (this.kit) this.drawKit(pp, time);
    // glints on the nearest edible items
    let g = 0;
    const R2 = 55 * 55;
    for (const it of this.items) {
      if (g >= this.glintMax) break;
      if (!it.alive || !diet.includes(it.type) || it.pos.distanceToSquared(pp) > R2) continue;
      this.glintPos[g * 3] = it.pos.x; this.glintPos[g * 3 + 1] = it.pos.y + it.size * 0.6; this.glintPos[g * 3 + 2] = it.pos.z;
      this.glintSize[g] = 0.6 + it.size;
      g++;
    }
    for (let i = g; i < this.glintMax; i++) this.glintPos[i * 3 + 1] = -99999;
    this.glint.geometry.attributes.position.needsUpdate = true;
    this.glint.geometry.attributes.aSize.needsUpdate = true;
    this.glint.material.uniforms.uTime.value = time;
    return eaten;
  }

  // What still makes her grow (Growing Up says so: worth(zone) while it runs). What lives in waters she has outgrown is worth a tenth: she may
  // eat it, but nobody sends her there and no river stops for it
  worth = null;
  held = null; // the one she is being led to: it stays where it is
  feeds(it) { return !this.worth || this.worth(it.zone); }

  // Keep a handful of edible items near the player so she never runs dry.
  ensureNear(player, types, zoneId, want = 8) {
    // (close to the line into the next waters: what is laid out there belongs to those. It used to be crabs worth nothing, right before the line)
    if (this.worth && !this.worth(zoneId)) { const on = NEXT[zoneId]; if (on && player.pos.z < ZONE_TABLE[on].z[0] + 45 && this.worth(on)) zoneId = on; }
    // (and over the line into waters she is still too small for, as beside the old ship: hers, on this side of it. She was sent back a long way for the last two meals)
    if (player.bounds) for (const [a, b] of Object.entries(NEXT)) if (zoneId === b && ZONE_TABLE[b].z[0] - 12 < player.bounds.minZ) { zoneId = a; break; }
    // (over the edge, but not down in the dark: hers is what lies on the shelf. It used to go to the floor of the abyss, two hundred meters below her)
    if (zoneId === 'deep' && player.pos.y > -97) zoneId = 'open';
    const Z = ZONE_TABLE[zoneId];
    if (!Z || !types.length) return;
    const pp = player.pos, py = zoneId === 'open' ? Math.max(pp.y, TUNE.way.low + 5) : pp.y; // (in the open Gulf never deeper than she is ever sent: TUNE.way.low)
    // (in the open Gulf they lie as far apart as they do there by chance, so that growing up in it is a swim through it. On the journey home as everywhere)
    const wide = zoneId === 'open' && want > 4; if (wide) want = 5;
    const R2 = wide ? 75 * 75 : 42 * 42;
    // (these waters end somewhere. Whoever is close to their edge, or past it, gets hers on this side of it, turned back from the line and not put down on it: they stood there in one row)
    const top = Z.z[0], out = Math.max(Z.z[1], player.bounds ? player.bounds.minZ + 7 : -1e9), pz = Math.max(out, Math.min(top, pp.z));
    let near = 0;
    for (const it of this.items) {
      if (!it.alive) continue;
      const d = (it.pos.x - pp.x) ** 2 + (it.pos.y - py) ** 2 + (it.pos.z - pz) ** 2;
      if (d < R2 && types.includes(it.type) && !(zoneId === 'open' && it.pos.y < TUNE.way.low) && (it.zone === zoneId || this.feeds(it)) && !(player.bounds && it.pos.z < player.bounds.minZ + 4)) near++;
    }
    const fwd = player.forward(_p).setY(0).normalize();
    const S = this.solids, inside = (p) => !!S && S.ready && S.dist(S.gather(S.sight, p.x, p.y, p.z, 1, null, false), p.x, p.y, p.z) < -0.05;
    const place = (it, again = 9) => {
      const a = Math.atan2(fwd.x, fwd.z) + rand(-1.9, 1.9);
      const d = wide ? rand(42, 70) : rand(16, 38) * Math.max(1, Z.sizeK * 0.8);
      let x = Math.max(-190, Math.min(190, pp.x + Math.sin(a) * d)), z = pz + Math.cos(a) * d;
      if (z > top) z = 2 * top - z; else if (z < out) z = 2 * out - z; z = Math.max(out, Math.min(top, z));
      if (Math.hypot(x - pp.x, z - pp.z) < d * 0.7) x = pp.x + d * (Math.abs(pp.x + d * Math.sign(x - pp.x || 1)) < 190 ? 1 : -1) * Math.sign(x - pp.x || 1); // (never right beside her, where it would be seen to appear)
      const g = bedY(x, z);
      const cfg = this.types[it.type];
      let y;
      if (zoneId === 'kelp' && ['algae', 'crab', 'shrimp', 'squirt'].includes(it.type)) y = rand(-4, -0.8);
      else if (zoneId === 'open' && it.type !== 'jelly') y = Math.min(-1.5, Math.max(g + 2, py + rand(-5, 5)));
      else if (cfg.place === 'floor') y = g;
      else if (cfg.place === 'low') y = g + rand(0.4, 2.2) * Z.sizeK;
      else y = Math.min(-1.2, Math.max(g + 2, py + rand(-5, 5)));
      it.home.set(x, y, z);
      clearOf(it.home, 0.3);
      const room = 1.3 * Z.sizeK, taken = this.items.some((o) => o !== it && o.alive && o.pos.distanceToSquared(it.home) < room * room);
      const shut = inside(it.home); if (again > 0 && (shut || (taken && again > 5))) { place(it, again - 1); return; } if (shut) { it.home.copy(it.pos); return; } // (no room anywhere: it stays where it was)
      // (where another meal is already: two crabs stood in each other. Or in the middle of a big coral, where no push brings it out: somewhere else, then)
      it.pos.copy(it.home);
      it.zone = zoneId;
      it.size = rand(0.28, 0.45) * Z.sizeK * (it.type === 'jelly' ? 1.4 : 1) * (it.type === 'seagrass' ? 1.5 : 1);
      it.onFloor = cfg.place === 'floor' && y === g;
      it.float = zoneId === 'kelp' && y > -4.5 && it.type === 'algae';
      it.alive = true; it.respawn = 0; it.way = 0;
    };
    const far = (it) => it !== this.held && (!it.alive || it.pos.distanceToSquared(pp) > 130 * 130); // (nor the one she is led to in the moment she eats it: laid out anew at once, it was still the one, somewhere else, and the needle swung after it)
    let need = want - near;
    for (const it of this.items) {
      if (need <= 0) break;
      if (types.includes(it.type) && far(it) && !(zoneId === 'open' && (it.type === 'conch' || it.type === 'sponge'))) { place(it); need--; } // (a conch does not swim, nor does a sponge: none in the blue)
    }
  }

  // A few meals on a line she may follow (Growing Up, through the arch): of those that nobody is near, so that none is seen to jump.
  // at: [x, y in the water, z, the sand there]. Each gets a place on the line (it.way), for whoever points her to them
  layWay(at, types, from) {
    const free = this.items.filter((it) => types.includes(it.type) && it.pos.distanceToSquared(from) > 70 * 70).sort((a, b) => b.pos.distanceToSquared(from) - a.pos.distanceToSquared(from));
    at.forEach(([x, y, z, sand], i) => {
      const it = free[i]; if (!it) return;
      const cfg = this.types[it.type]; it.onFloor = cfg.place === 'floor'; it.float = false;
      it.home.set(x, it.onFloor ? sand : y, z); clearOf(it.home, 0.3); it.pos.copy(it.home); it.zone = 'reef';
      it.size = 0.4 * (it.type === 'jelly' ? 1.4 : 1) * (it.type === 'seagrass' ? 1.5 : 1);
      it.alive = true; it.respawn = 0; it.way = i + 1;
    });
  }

  nearestOfTypes(pos, types, maxD = 60, shoreward = 1e9, seaward = -1e9) {
    let best = null, bd = maxD * maxD;
    for (const it of this.items) {
      if (!it.alive || !types.includes(it.type) || !this.feeds(it)) continue;
      if (it.pos.z > shoreward || it.pos.z < seaward) continue;
      const d = it.pos.distanceToSquared(pos);
      if (d < bd) { bd = d; best = it; }
    }
    return best;
  }

  // Is it before her? (the cosine of how far it lies off her nose is more than k)
  ahead(player, it, k) { player.forward(_p); return (it.pos.x - player.pos.x) * _p.x + (it.pos.y - player.pos.y) * _p.y + (it.pos.z - player.pos.z) * _p.z > k * it.pos.distanceTo(player.pos); }
  // how much of a way it is, with the turn she has to make: straight behind her it counts for more than twice as far
  toil(player, it) { const d = it.pos.distanceTo(player.pos); player.forward(_p); return d * 1.65 - 0.65 * _p.dot(_s.copy(it.pos).sub(player.pos)); }
  // does she have to turn from the one to the other? (more than so many radians, seen from her)
  aside(player, a, b, most) { const p = player.pos; return Math.cos(most) > _p.copy(a.pos).sub(p).normalize().dot(_s.copy(b.pos).sub(p).normalize()); }
  // the nearest meal right before her, within so much of her. Not the one she is on her way to
  before(player, types, reach, cone, not, seaward) {
    let best = null, bd = reach * reach;
    for (const it of this.items) { if (it === not || !it.alive || !types.includes(it.type) || it.pos.z < seaward) continue; const d = it.pos.distanceToSquared(player.pos); if (d < bd && this.feeds(it) && this.ahead(player, it, cone)) { bd = d; best = it; } }
    return best;
  }

  // The meal that costs her least: how far, how much of a turn, how much deeper or higher (TUNE.way). She is led on, not to and fro.
  // Only between shoreward and seaward. not: one she did not get to just now
  // (blue: in the open Gulf. There she is not led down to the sand far below: that is where the warning of the deep comes. onward: and she is led on and out)
  bestMeal(player, types, maxD, shoreward, seaward, not = null, blue = false, onward = blue) {
    const T = TUNE.way, pp = player.pos, fx = Math.sin(player.yaw), fz = Math.cos(player.yaw); let best = null, bc = 1e9; const out = blue && onward && pp.z > T.blue ? T.out : 0;
    for (const it of this.items) {
      if (blue && it.pos.y < T.low) continue;
      if (!it.alive || it.pos.z < seaward || it.pos.z > shoreward || !types.includes(it.type) || !this.feeds(it)) continue;
      const dx = it.pos.x - pp.x, dy = it.pos.y - pp.y, dz = it.pos.z - pp.z, flat = Math.hypot(dx, dz), d = Math.hypot(flat, dy); if (d > maxD) continue;
      const round = (1 - (flat > 1e-3 ? (dx * fx + dz * fz) / flat : 1)) / 2, c = d * (1 + (out ? T.wide : T.side) * round) + (out ? 0 : T.round * round) + T.tall * Math.abs(dy) + (it === not ? 45 : 0) + out * dz - (out && d < T.close ? T.first : 0);
      if (c < bc) { bc = c; best = it; }
    }
    return best;
  }
}

export { zoneIndexAt };
