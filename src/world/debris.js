// Beach debris: pebbles, shells, shell hash, seaweed and small finds, scattered by
// seeded hashes on the same bands the sand shader paints, and streamed in cells
// around the camera so the ground stays dense where a hatchling's eye is. Larger
// landmarks (rocks, driftwood, big shells) are placed once and double as cover and
// obstacles. Everything is scaled to the turtle on the sand: a 4 cm pebble is a
// boulder to a hatchling and gravel to a nesting adult.
import * as THREE from 'three';
import { std } from '../core/shared.js';
import { Assets } from '../core/assets.js';
import { beachY, groundNormal } from './terrain.js';
import { shellMask, wrackMask, dampMask } from './sand.js';
import { mulberry32, clamp } from '../core/util.js';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
const _n = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), _e = new THREE.Euler();

function hash2(ix, iz, seed) {
  let h = (ix * 374761393 + iz * 668265263 + seed * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) >>> 0;
}

function placeholderPebble(seed) {
  const g = new THREE.IcosahedronGeometry(0.5, 2);
  const p = g.attributes.position, r = mulberry32(seed);
  const ax = 0.7 + r() * 0.6, ay = 0.45 + r() * 0.3, az = 0.7 + r() * 0.6, ph = r() * 6.28;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = 1 + 0.12 * Math.sin(x * 5 + ph) * Math.cos(z * 4 + ph * 2) + 0.08 * Math.sin(y * 7 + ph);
    p.setXYZ(i, x * ax * k, y * ay * k + 0.5 * ay, z * az * k);
  }
  g.computeVertexNormals();
  return g;
}

// Material for a prop: the kit's own textures, plus sand dust settled on up-facing
// surfaces and a soft darkening where it meets the ground.
function propMaterial(src, key, opts = {}) {
  const params = { color: 0xffffff, roughness: 0.9, metalness: 0 };
  if (src) {
    for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'alphaMap']) if (src[k]) params[k] = src[k];
    if (src.color) params.color = src.color.clone();
    params.roughness = src.roughness ?? 0.9;
    if (src.normalScale) params.normalScale = src.normalScale.clone();
    if (src.alphaTest > 0 || opts.alpha) { params.alphaTest = Math.max(src.alphaTest || 0, 0.4); params.side = THREE.DoubleSide; }
    if (src.side === THREE.DoubleSide) params.side = THREE.DoubleSide;
  } else params.color = new THREE.Color(opts.color ?? 0x8d8676);
  return std(params, {
    key: 'prop_' + key, caustics: 0.6,
    uniforms: { uDust: { value: opts.dust ?? 0.35 }, uH: { value: opts.h ?? 0.03 } },
    fragHead: 'uniform float uDust; uniform float uH;',
    fragDiffuse: /* glsl */ `
      {
        vec3 nP = normalize(vWNrm);
        // wind-blown sand settles in the hollows and on the tops; the base sits in shadow
        float dust = smoothstep(0.35, 0.95, nP.y) * smoothstep(0.35, 0.75, vnoise(vWPos.xz * 55.0) * 0.6 + vnoise(vWPos.xz * 13.0) * 0.5) * uDust * step(0.0, vWPos.y);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.74, 0.69, 0.58), dust);
        diffuseColor.rgb *= 0.55 + 0.45 * smoothstep(0.0, uH, vObj.y);
      }`,
  });
}

// What can be scattered. size = real length in meters (min, max); where: which band it favors.
const SCATTER = [
  // name, weight, where, sink (fraction of height buried), tilt (rad)
  ['pebble_a', 6, 'any', 0.3, 0.3], ['pebble_b', 6, 'any', 0.3, 0.3], ['pebble_c', 5, 'any', 0.3, 0.3],
  ['pebble_d', 5, 'shell', 0.3, 0.3], ['pebble_e', 4, 'shell', 0.3, 0.3], ['pebble_f', 4, 'any', 0.3, 0.3],
  ['shell_broken_a', 7, 'shell', 0.15, 0.5], ['shell_broken_b', 7, 'shell', 0.15, 0.5], ['shell_broken_c', 6, 'shell', 0.15, 0.5],
  ['shell_coquina_a', 6, 'damp', 0.1, 0.4], ['shell_coquina_b', 6, 'shell', 0.1, 0.4],
  ['shell_cockle', 3, 'shell', 0.15, 0.6], ['shell_scallop', 3, 'shell', 0.12, 0.5], ['shell_jingle', 3, 'shell', 0.1, 0.4],
  ['shell_auger', 1.5, 'shell', 0.2, 1.2], ['shell_olive', 1.2, 'shell', 0.25, 1.2],
  ['shell_whelk', 0.5, 'wrack', 0.2, 0.8], ['shell_conch', 0.4, 'wrack', 0.2, 0.8], ['sand_dollar', 0.5, 'damp', 0.25, 0.1],
  ['eggshell_piece_a', 0, 'none', 0.1, 0.5],
  ['seagrass_wrack', 2.5, 'wrack', 0.05, 0.05], ['sargassum_clump_a', 1.6, 'wrack', 0.05, 0.08], ['sargassum_clump_b', 1.6, 'wrack', 0.05, 0.08],
  ['sea_grape_leaf_litter', 0.6, 'dry', 0.0, 0.05], ['driftwood_small_a', 0.5, 'wrack', 0.2, 0.15], ['driftwood_small_b', 0.5, 'wrack', 0.2, 0.15],
  ['bottle_cap', 0.15, 'wrack', 0.2, 0.3],
];

export class Debris {
  constructor(scene, seed = 1) {
    this.scene = scene;
    this.seed = seed;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.types = [];
    this.scale = 6.8; // world units per real meter near the turtle (hatchling: 0.34 / 0.05)
    this.cell = 4;
    this.key = '';
    this.density = 1;
    this.cast = true;
    // placeholders until the kit loads
    for (let i = 0; i < 4; i++) this.addType({ name: 'ph' + i, geo: placeholderPebble(11 + i), mat: propMaterial(null, 'ph' + i, { color: [0x8d8676, 0xb9ad98, 0x5d5a55, 0xcfc2a8][i] }), w: 4, where: i < 2 ? 'any' : 'shell', sink: 0.3, tilt: 0.3, len: [0.005, 0.016], real: 1 });
  }

  addType(t) {
    t.max = t.max || 4000;
    t.mesh = new THREE.InstancedMesh(t.geo, t.mat, t.max);
    t.mesh.count = 0;
    t.mesh.frustumCulled = false;
    t.mesh.userData.shadowDone = true;
    t.mesh.receiveShadow = true;
    t.mesh.castShadow = this.cast;
    this.group.add(t.mesh);
    this.types.push(t);
    return t;
  }

  // Swap the placeholders for the modeled kit (real-size meshes named as in tools/notes/props.md).
  async loadKit(files = ['beach_props']) {
    const found = {};
    for (const f of files) {
      if (!(await Assets.exists(`models/${f}.glb`))) continue;
      Object.assign(found, await Assets.meshes(f));
    }
    if (!Object.keys(found).length) return false;
    for (const t of this.types) { this.group.remove(t.mesh); t.mesh.dispose(); }
    this.types = [];
    this.kit = found;
    for (const [name, w, where, sink, tilt] of SCATTER) {
      const m = found[name];
      if (!m || !w) continue;
      const g = m.geometry.clone();
      g.computeBoundingBox();
      const bb = g.boundingBox, len = Math.max(bb.max.x - bb.min.x, bb.max.z - bb.min.z), h = bb.max.y - bb.min.y;
      const flat = /wrack|sargassum|litter/.test(name);
      this.addType({ name, geo: g, mat: propMaterial(m.material, name, { alpha: flat || m.material.transparent, dust: flat ? 0.15 : 0.35, h: h * 0.35 }), w, where, sink, tilt, real: len, h, vary: flat ? [0.8, 1.3] : [0.7, 1.35], max: flat ? 500 : w >= 4 ? 5000 : 1500 });
    }
    this.key = '';
    return true;
  }

  setTier(t) {
    this.density = t.id === 'high' ? 1 : t.id === 'medium' ? 0.55 : 0.28;
    this.cast = t.id !== 'low';
    for (const ty of this.types) ty.mesh.castShadow = this.cast;
    this.key = '';
  }

  // scale: world units per real meter for small things near the turtle
  setScale(scale) { if (Math.abs(scale - this.scale) > 1e-3) { this.scale = scale; this.key = ''; } }

  // Restream the cells around a point. Cheap unless the point changed cell.
  update(focus) {
    const K = this.scale / 6.8;
    const cell = this.cell * K;
    const cx = Math.floor(focus.x / cell), cz = Math.floor(focus.z / cell);
    const key = cx + ',' + cz + ',' + cell.toFixed(3);
    if (key === this.key) return;
    this.key = key;
    const counts = this.types.map(() => 0);
    const totalW = this.types.reduce((a, t) => a + t.w, 0);
    const R = 4;
    for (let dz = -R; dz <= R; dz++) for (let dx = -R; dx <= R; dx++) {
      const ring = Math.max(Math.abs(dx), Math.abs(dz));
      // items per square meter (in the turtle's scale), thinning with distance
      const dens = (ring <= 1 ? 42 : ring === 2 ? 14 : ring === 3 ? 5 : 2) * this.density;
      const ix = cx + dx, iz = cz + dz;
      const rnd = mulberry32(hash2(ix, iz, this.seed));
      const n = Math.round(dens * this.cell * this.cell);
      for (let i = 0; i < n; i++) {
        const x = (ix + rnd()) * cell, z = (iz + rnd()) * cell;
        const pick = rnd() * totalW, r1 = rnd(), r2 = rnd(), r3 = rnd(), r4 = rnd();
        // far cells keep only the first few of the same sequence, so nothing pops as she nears
        if (z < 2.2 || z > 82 || Math.abs(x) > 60) continue;
        const sh = shellMask(x, z), wr = wrackMask(x, z), dm = dampMask(x, z);
        let acc = 0, ti = 0;
        for (; ti < this.types.length - 1; ti++) { acc += this.types[ti].w; if (pick < acc) break; }
        const t = this.types[ti];
        // chance to exist here, by the band the type belongs to
        const base = 0.05 + 0.05 * (1 - dm);
        const pr = t.where === 'shell' ? base * 0.6 + sh * 0.95 : t.where === 'wrack' ? wr * 0.9 : t.where === 'damp' ? dm * 0.35 + sh * 0.3 : t.where === 'dry' ? (1 - dm) * 0.08 * smoothZ(z) : base * 1.6 + sh * 0.5;
        if (r1 > pr) continue;
        const k = counts[ti];
        if (k >= t.max) continue;
        const sc = (t.vary ? t.vary[0] + (t.vary[1] - t.vary[0]) * r2 : 0.7 + 0.7 * r2) * (t.len ? (t.len[0] + (t.len[1] - t.len[0]) * r2) / 1 : 1) * this.scale;
        const y = beachY(x, z);
        groundNormal(x, z, _n);
        _q.setFromUnitVectors(UP, _n);
        _q2.setFromEuler(_e.set((r3 - 0.5) * 2 * t.tilt, r4 * 6.2832, (r2 - 0.5) * 2 * t.tilt, 'YXZ'));
        _q.multiply(_q2);
        const hh = (t.h ?? 0.6) * sc;
        _m.compose(_p.set(x, y - hh * t.sink, z), _q, _s.set(sc, sc, sc));
        t.mesh.setMatrixAt(k, _m);
        counts[ti] = k + 1;
      }
    }
    this.types.forEach((t, i) => { t.mesh.count = counts[i]; t.mesh.instanceMatrix.needsUpdate = true; });
    this.total = counts.reduce((a, b) => a + b, 0);
  }
}
const smoothZ = (z) => clamp((z - 40) / 20, 0, 1);
