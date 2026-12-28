// Beach debris: pebbles, shells, shell hash, seaweed and small finds, scattered by
// seeded hashes on the same bands the sand shader paints, and streamed in cells
// around the camera so the ground stays dense where a hatchling's eye is. Larger
// landmarks (rocks, driftwood, big shells) are placed once and double as cover and
// obstacles. Everything is scaled to the turtle on the sand: a 4 cm pebble is a
// boulder to a hatchling and gravel to a nesting adult.
import * as THREE from 'three';
import { std, U } from '../core/shared.js';
import { Assets } from '../core/assets.js';
import { beachY, groundNormal } from './terrain.js';
import { shellMask, wrackMask, dampMask } from './sand.js';
import { mulberry32, clamp } from '../core/util.js';
import { simplified, simplifierReady } from '../core/simplify.js';
import { seaStarGeometry, STAR } from './seastar.js';
import { SITES, SITE_IDS, ROW } from '../play/clutch.js';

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
// The stakes go up one after another as the volunteer walks round the nest (creatures/patrol.js), and the tape runs out behind her from one to the
// next: aDone is how far she is (0 to 4) and at which of the four she began. A stake stands a hand higher until it has had its knock
const RAISE = {
  vertexHead: 'attribute vec2 aDone; varying vec2 vDone; varying float vPost; varying float vHid;',
  vertexTransform: `{ float j = position.z > 0.0 ? (position.x < 0.0 ? 0.0 : 1.0) : (position.x > 0.0 ? 2.0 : 3.0); vPost = max(abs(abs(position.x) - 0.5), abs(abs(position.z) - 0.5)) < 0.11 ? 1.0 : 0.0; vDone = aDone;
    float q = aDone.x - mod(j - aDone.y + 4.0, 4.0); vHid = 0.0; if (vPost > 0.5) { transformed.y += 0.16 * (1.0 - smoothstep(0.03, 0.09, q)); if (q <= 0.0) { transformed = vec3(0.0, -0.4, 0.0); vHid = 1.0; } } }`,
  fragHead: 'varying vec2 vDone; varying float vPost; varying float vHid;',
  // (the last hand of tape hangs on a post that does not stand yet: it waits for it, or its ends hung in the air over the nest)
  fragDiffuse: `if (vHid > 0.001) discard; if (vPost < 0.5) { float u = mod((2.35619 - atan(vObj.z, vObj.x)) / 1.570796 - vDone.y + 4.0, 4.0), j = floor(u); if (vDone.x < 4.0 && vDone.x < j + 0.1 + 0.9 * fract(u)) discard; }`,
};
const STAKED = 0.3; // (how they are turned)
// a geometry with its corners as real numbers
function whole(g) { const a = g.attributes.position, p = new Float32Array(a.count * 3); for (let i = 0; i < a.count; i++) { p[i * 3] = a.getX(i); p[i * 3 + 1] = a.getY(i); p[i * 3 + 2] = a.getZ(i); } g.setAttribute('position', new THREE.BufferAttribute(p, 3)); return g; }
// The underside of a long piece from end to end, in twelve parts: where it hangs lowest. (Only the trunk: a branch may stand up in the air)
// Where the two kinds of driftwood are solid, seen from above, as they are: [along, across, how wide], in shares of the length. (Circles of one size
// down the middle left the root end open, and she crawled into it)
const SOLID = {
  driftwood_b: [[-0.44, 0.07, 0.05], [-0.34, 0, 0.095], [-0.24, -0.03, 0.09], [-0.14, -0.04, 0.055], [-0.02, -0.045, 0.05], [0.11, -0.03, 0.05], [0.24, -0.012, 0.05], [0.37, -0.01, 0.05], [0.47, -0.005, 0.04]],
  driftwood_c: [[-0.41, -0.16, 0.1], [-0.41, 0, 0.1], [-0.41, 0.16, 0.1], [-0.28, 0, 0.2], [-0.12, -0.02, 0.15], [0.05, -0.02, 0.14], [0.22, -0.02, 0.14], [0.37, -0.02, 0.15], [0.43, -0.03, 0.1]],
};
// Sea oats as they are seen from across the beach, with about a third of their triangles. Thinned out all together, the first thing to go were the
// stalks, thinner than anything else on them, and the seed heads hung in the night sky by themselves. So each part is thinned out in its own way: the stalks
// keep half of their rings, are drawn half as thick again, and turned a little from the moon (lit from all round they shone like wire). The heads stay on them, and the blades give up the most
function oatsFar(g) {
  const P = g.attributes.position, U = g.attributes.uv, I = g.index.array, n = P.count, at = new Map(), up = new Int32Array(n), root = (i) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
  for (let i = 0; i < n; i++) { const k = `${P.getX(i).toFixed(4)},${P.getY(i).toFixed(4)},${P.getZ(i).toFixed(4)}`; if (!at.has(k)) at.set(k, i); up[i] = at.get(k); }
  for (let i = 0; i < I.length; i += 3) { const a = root(I[i]), b = root(I[i + 1]), c = root(I[i + 2]); up[b] = a; up[root(c)] = root(a); }
  const parts = new Map(); for (let i = 0; i < I.length; i += 3) { const r = root(I[i]); (parts.get(r) || parts.set(r, []).get(r)).push(I[i], I[i + 1], I[i + 2]); }
  const out = [], green = [], NR = g.attributes.normal, pos = Float32Array.from({ length: n * 3 }, (_, i) => P.getComponent((i / 3) | 0, i % 3)), nor = Float32Array.from({ length: n * 3 }, (_, i) => NR.getComponent((i / 3) | 0, i % 3));
  for (const T of parts.values()) {
    if (T.length === 162) { // a stalk: ten rings of four corners (u: how far up, v: how far round)
      const V = [...new Set(T)], key = (v) => Math.round(U.getX(v) * 1000), ks = [...new Set(V.map(key))].sort((a, b) => a - b); if (ks.length !== 10) { out.push(...T); continue; }
      const rings = ks.map((k) => V.filter((v) => key(v) === k).sort((a, b) => U.getY(a) - U.getY(b)));
      for (const R of rings) { const m = [0, 1, 2].map((j) => R.reduce((q, v) => q + pos[v * 3 + j], 0) / R.length); for (const v of R) for (let j = 0; j < 3; j++) pos[v * 3 + j] = m[j] + (pos[v * 3 + j] - m[j]) * 1.6; for (const v of R) { const a = NR.getX(v) * 0.5, b = NR.getY(v) * 0.5 - 0.8, c = NR.getZ(v) * 0.5, l = Math.hypot(a, b, c) || 1; nor[v * 3] = a / l; nor[v * 3 + 1] = b / l; nor[v * 3 + 2] = c / l; } }
      for (const [q, w] of [[0, 3], [3, 5], [5, 7], [7, 9]]) { const A = rings[q], B = rings[w]; for (let j = 0; j + 1 < Math.min(A.length, B.length); j++) out.push(A[j], A[j + 1], B[j], A[j + 1], B[j + 1], B[j]); }
    } else if (T.length === 12) out.push(...T); else green.push(...T);
  }
  const blades = g.clone(); blades.setIndex(new THREE.BufferAttribute(Uint32Array.from(green), 1)); out.push(...simplified(blades, 0.26, 0.08).index.array);
  const f = g.clone(); f.setAttribute('position', new THREE.BufferAttribute(pos, 3)); f.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); f.setIndex(new THREE.BufferAttribute(Uint32Array.from(out), 1)); return f;
}
function underside(g, long, half, ly) {
  const a = g.attributes.position, N = 12, lo = new Array(N).fill(1e9); for (let i = 0; i < a.count; i++) { const k = Math.min(N - 1, Math.max(0, Math.floor(((long ? a.getX(i) : a.getZ(i)) / half + 1) * 0.5 * N))); lo[k] = Math.min(lo[k], a.getY(i)); }
  const L = lo.map((y, k) => ({ u: ((k + 0.5) / N * 2 - 1) * half, y })).filter((q) => q.y < ly * 0.4), n = L.length, mu = L.reduce((q, v) => q + v.u, 0) / n, my = L.reduce((q, v) => q + v.y, 0) / n;
  return { L, lean: Math.atan(L.reduce((q, v) => q + (v.u - mu) * (v.y - my), 0) / Math.max(1e-6, L.reduce((q, v) => q + (v.u - mu) ** 2, 0))) };
}
function propMaterial(src, key, opts = {}) {
  const params = { color: 0xffffff, roughness: 0.9, metalness: 0 };
  if (src) {
    for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'alphaMap']) if (src[k]) params[k] = src[k];
    if (src.color) params.color = src.color.clone();
    params.roughness = src.roughness ?? 0.9;
    if (src.normalScale) params.normalScale = src.normalScale.clone();
    if (src.alphaTest > 0 || opts.alpha) { params.alphaTest = Math.max(src.alphaTest || 0, 0.4); params.side = THREE.DoubleSide; }
    // (closed scans stay single sided: a lens that strays inside one sees through it, not a black wall)
    if (src.side === THREE.DoubleSide && !opts.closed) params.side = THREE.DoubleSide;
  } else params.color = new THREE.Color(opts.color ?? 0x8d8676);
  return std(params, {
    key: 'prop_' + key, caustics: 0.6,
    // (a log ten times her length fills the frame: its scan needs fine relief of its own at that distance)
    detail: opts.detail || undefined,
    uniforms: { uDust: { value: opts.dust ?? 0.35 }, uH: { value: opts.h ?? 0.03 }, uTint: { value: new THREE.Color(opts.tint ?? 0xffffff) }, uSoften: { value: opts.soften ?? 0 }, ...(opts.gives ? { uEyes: U.uEyes } : {}) },
    vertexHead: opts.raise ? RAISE.vertexHead : undefined, vertexTransform: opts.raise ? RAISE.vertexTransform : undefined,
    fragHead: (opts.gives ? 'uniform float uEyes; ' : '') + 'uniform float uDust; uniform float uH; uniform vec3 uTint; uniform float uSoften;' + (opts.raise ? RAISE.fragHead : ''),
    fragRoughness: 'roughnessFactor = max(roughnessFactor, 0.72);',
    fragDiffuse: (opts.raise ? RAISE.fragDiffuse : '') + /* glsl */ `
      {
        vec3 nP = normalize(vWNrm);
        // wind-blown sand settles in the hollows and on the tops; the base sits in shadow
        float dust = smoothstep(0.35, 0.95, nP.y) * smoothstep(0.35, 0.75, vnoise(vWPos.xz * 55.0) * 0.6 + vnoise(vWPos.xz * 13.0) * 0.5) * uDust * step(0.0, vWPos.y);
        diffuseColor.rgb *= uTint;
        // (sun-bleached wood is nearly one silver-grey: the scan's dark grain lines, magnified to a hatchling's
        // eye, read as stripes painted on a tube, so they are eased toward the wood's own pale tone and broken
        // by a mottling that does not follow the grain)
        if (uSoften > 0.0) {
          float mot = vnoise(vWPos.xz * 2.3 + vWPos.y * 1.7) * 0.6 + vnoise(vWPos.zy * 6.1 + vWPos.x * 3.0) * 0.4;
          vec3 pale = vec3(0.66, 0.63, 0.57) * (0.82 + 0.3 * mot);
          diffuseColor.rgb = mix(diffuseColor.rgb, pale, uSoften);
        }
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.74, 0.69, 0.58), dust);
        // (by moonlight and before sunrise pale wood was brighter than the sand it lies in, like blocks of ice)
        diffuseColor.rgb *= 1.0 - 0.42 * max(uMoonK, 1.0 - uDay) * step(0.01, uSoften);
        diffuseColor.rgb *= 0.55 + 0.45 * smoothstep(0.0, uH, vObj.y);
      }${opts.gives ? `
      // (it gives way before a lens that is right up against it, as the weed and the big animals do: she crawls in under its beams, and the lens after her)
      { float dl = length(cameraPosition - vWPos), rch = mix(${opts.gives.toFixed(2)}, 0.2, uEyes); if (dl < rch && hash12(floor(gl_FragCoord.xy)) > smoothstep(0.35 * rch, rch, dl)) discard; }` : ''}`,
  });
}

// (its colors are in its corners; a grain finer than its bumps, and sand blown into the folds)
function starMaterial() {
  const m = propMaterial(null, 'sea_star', { color: 0xffffff, dust: 0.24, h: STAR.skirt + 0.05, detail: { scale: 70, strength: 0.22, far: 4 } });
  m.vertexColors = true;
  return m;
}

// What can be scattered. size = real length in meters (min, max); where: which band it favors.
const SCATTER = [
  // name, weight, where, sink (fraction of height buried), tilt (rad), size factor
  // shell hash: chips a few millimeters across, by far the most common thing on a Gulf beach
  ['chip_a', 30, 'any', 0.3, 0.14], ['chip_b', 26, 'shell', 0.3, 0.14], ['chip_c', 20, 'any', 0.3, 0.18], ['chip_d', 12, 'shell', 0.3, 0.16],
  ['shell_coquina_a', 5, 'damp', 0.1, 0.4], ['shell_coquina_b', 6, 'shell', 0.1, 0.4],
  ['shell_broken_a', 3, 'shell', 0.4, 0.2, 0.55], ['shell_broken_b', 3, 'shell', 0.4, 0.2, 0.55], ['shell_broken_c', 2.5, 'shell', 0.4, 0.25, 0.65],
  ['pebble_e', 1.0, 'any', 0.45, 0.25, 0.7], ['pebble_f', 1.2, 'any', 0.45, 0.25, 0.8], ['pebble_c', 0.4, 'shell', 0.5, 0.25, 0.5], ['pebble_d', 0.3, 'shell', 0.5, 0.25, 0.5],
  // (whole shells are the rare find among the hash, and the sand has half swallowed most of them: several big
  // clean shells lying proud in one frame read as props set out on a table)
  ['shell_jingle', 1.2, 'shell', 0.2, 0.4], ['shell_cockle', 0.28, 'shell', 0.42, 0.6, 0.72], ['shell_scallop', 0.28, 'shell', 0.4, 0.5, 0.72],
  ['shell_auger', 0.45, 'shell', 0.4, 1.2, 0.85], ['shell_olive', 0.3, 'shell', 0.42, 1.2, 0.85],
  ['shell_whelk', 0.12, 'wrack', 0.25, 0.8, 0.8], ['shell_conch', 0.08, 'wrack', 0.25, 0.8, 0.8], ['sand_dollar', 0.15, 'damp', 0.3, 0.1, 0.8],
  ['eggshell_piece_a', 0, 'none', 0.1, 0.5],
  ['sargassum_sprig', 2.2, 'wrack', 0.05, 0.1],
  ['sea_grape_leaf_litter', 0, 'dry', 0.0, 0.05] /* (a leaf is a roof to a hatchling: the lens went under them) */, ['driftwood_small_a', 0.4, 'wrack', 0.2, 0.15], ['driftwood_small_b', 0.4, 'wrack', 0.2, 0.15],
  ['bottle_cap', 0.08, 'wrack', 0.2, 0.3],
];

// A chip of broken shell: a thin, slightly cupped polygon with a worn edge. Real size in meters.
function chipGeometry(seed, sides, size) {
  const rnd = mulberry32(seed);
  const pos = [], idx = [], col = [];
  const tone = 0.82 + rnd() * 0.18;
  pos.push(0, size * 0.09, 0); col.push(tone, tone, tone);
  // (worn round by the surf: its edge swells and falls back slowly. Every corner by dice of its own was a splinter beside a hatchling)
  const p1 = rnd() * 6.283, p2 = rnd() * 6.283;
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2 + (rnd() - 0.5) * 0.16, r = size * 0.5 * (0.88 + 0.13 * Math.sin(a + p1) + 0.09 * Math.sin(2 * a + p2) + (rnd() - 0.5) * 0.06);
    pos.push(Math.cos(a) * r, size * 0.04 * rnd(), Math.sin(a) * r * (0.6 + 0.4 * rnd())); const t = tone * (0.86 + rnd() * 0.14); col.push(t, t, t);
  }
  for (let i = 0; i < sides; i++) {
    const a = 1 + i, b = 1 + ((i + 1) % sides);
    idx.push(0, b, a);
  }
  // a skirt down into the sand, so no chip floats
  const base = pos.length / 3;
  for (let i = 0; i < sides; i++) { pos.push(pos[(1 + i) * 3] * 0.9, -size * 0.2, pos[(1 + i) * 3 + 2] * 0.9); col.push(0.55, 0.55, 0.55); }
  for (let i = 0; i < sides; i++) { const a = 1 + i, b = 1 + ((i + 1) % sides); idx.push(a, b, base + i, b, base + ((i + 1) % sides), base + i); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
// [name, sides, real size (m), color]
const CHIPS = [['chip_a', 9, 0.0045, 0xd9cdb6], ['chip_b', 8, 0.006, 0xc9b79a], ['chip_c', 9, 0.0032, 0xa8a097], ['chip_d', 8, 0.0052, 0xc7a68e]];


export class Debris {
  constructor(scene, seed = 1) {
    this.scene = scene;
    this.seed = seed;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.types = [];
    this.scale = 6.8; // world units per real meter near the turtle (hatchling: 0.34 / 0.05)
    this.shrink = 0.6; // scattered finds are drawn a little under true scale, so the lens is not buried in them
    this.cell = 4;
    this.key = '';
    this.density = 1;
    this.open = []; // (where she digs: nothing small lies there, it would hang in the air over the hole) [x, z, radius]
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
    await simplifierReady;
    const found = {};
    for (const f of files) {
      if (!(await Assets.exists(`models/${f}.glb`))) continue;
      Object.assign(found, await Assets.meshes(f));
    }
    if (!Object.keys(found).length) return false;
    for (const t of this.types) { this.group.remove(t.mesh); t.mesh.dispose(); }
    this.types = [];
    this.kit = found;
    const chips = Object.fromEntries(CHIPS.map((c, i) => [c[0], { geo: chipGeometry(31 + i * 7, c[1], c[2]), color: c[3] }]));
    for (const [name, w, where, sink, tilt, k = 1] of SCATTER) {
      if (!w) continue;
      if (chips[name]) {
        const c = chips[name];
        const mat = propMaterial(null, name, { color: c.color, dust: 0.25, h: 0.001 });
        mat.vertexColors = true;
        this.addType({ name, geo: c.geo, mat, w, where, sink, tilt, h: 0.0015, vary: [0.6, 1.5], max: 9000, k: 1, chip: true });
        continue;
      }
      const m = found[name];
      if (!m) continue;
      // (a scanned shell the size of a fingernail does not need two thousand triangles: about seven hundred hold its outline)
      const tris = m.geometry.index ? m.geometry.index.count / 3 : 0;
      const g = tris > 900 && /^shell_|sand_dollar|pebble_/.test(name) ? simplified(m.geometry, Math.max(0.3, 700 / tris), 0.03) : m.geometry.clone();
      g.computeBoundingBox();
      const bb = g.boundingBox, len = Math.max(bb.max.x - bb.min.x, bb.max.z - bb.min.z), h = bb.max.y - bb.min.y;
      const flat = /wrack|sargassum|litter/.test(name);
      // (sun-bleached shell is chalky, not paper white)
      const tint = /^shell_|sand_dollar/.test(name) ? 0xc9c2b4 : /^pebble_e/.test(name) ? 0xffffff : /^pebble_/.test(name) ? 0xd8d2c8 : /sargassum/.test(name) ? 0x7d6a4c : 0xffffff;
      this.addType({ name, geo: g, mat: propMaterial(m.material, name, { alpha: flat || m.material.transparent, dust: flat ? 0.15 : 0.4, h: h * 0.35, tint }), w, where, sink, tilt, real: len, h, k, vary: flat ? [0.8, 1.3] : [0.7, 1.3], max: flat ? 500 : w >= 4 ? 5000 : 1500 });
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

  bare(list) { this.open = list; this.key = ''; }
  // scale: world units per real meter for small things near the turtle
  setScale(scale) { if (Math.abs(scale - this.scale) > 1e-3) { this.scale = scale; this.key = ''; } }

  // Restream the cells around a point. Cheap unless the point changed cell; then the new set is laid out a little each
  // frame into a second set of buffers and shown when it is whole (done in one go it was a stumble of 15 to 28 ms every
  // few steps she took).
  update(focus, all = false) {
    const K = this.scale / 6.8;
    const cell = this.cell * K;
    const cx = Math.floor(focus.x / cell), cz = Math.floor(focus.z / cell);
    const key = cx + ',' + cz + ',' + cell.toFixed(3);
    if (key !== this.key) { this.key = key; this.work = this.lay(cx, cz, cell); if (!this.total) all = true; }
    if (!this.work) return;
    const t0 = performance.now();
    while (!this.work.next().done) if (!all && performance.now() - t0 > 1.2) return;
    this.work = null;
  }

  *lay(cx, cz, cell) {
    const counts = this.types.map(() => 0);
    for (const t of this.types) if (!t.back) t.back = new Float32Array(t.mesh.instanceMatrix.array.length);
    const totalW = this.types.reduce((a, t) => a + t.w, 0);
    const R = 4;
    for (let dz = -R; dz <= R; dz++) for (let dx = -R; dx <= R; dx++) {
      const ring = Math.max(Math.abs(dx), Math.abs(dz));
      // items per square meter (in the turtle's scale), thinning with distance
      const dens = (ring <= 1 ? 110 : ring === 2 ? 30 : ring === 3 ? 8 : 2.5) * this.density;
      const ix = cx + dx, iz = cz + dz;
      const rnd = mulberry32(hash2(ix, iz, this.seed));
      const n = Math.round(dens * this.cell * this.cell);
      for (let i = 0; i < n; i++) {
        if (i % 60 === 0) yield;
        const x = (ix + rnd()) * cell, z = (iz + rnd()) * cell;
        const pick = rnd() * totalW, r1 = rnd(), r2 = rnd(), r3 = rnd(), r4 = rnd();
        // far cells keep only the first few of the same sequence, so nothing pops as she nears
        if (z < 2.2 || z > 82 || Math.abs(x) > 60 || (x * x + (z - 58) * (z - 58) < 5.5)) continue;
        if (this.open.length && this.open.some((o) => (x - o[0]) ** 2 + (z - o[1]) ** 2 < o[2] * o[2])) continue;
        const sh = shellMask(x, z), wr = wrackMask(x, z), dm = dampMask(x, z);
        let acc = 0, ti = 0;
        for (; ti < this.types.length - 1; ti++) { acc += this.types[ti].w; if (pick < acc) break; }
        const t = this.types[ti];
        // chance to exist here, by the band the type belongs to
        const base = 0.1 + 0.08 * (1 - dm);
        let pr = t.where === 'shell' ? base * 0.5 + sh * 0.95 : t.where === 'wrack' ? wr * 0.9 : t.where === 'damp' ? dm * 0.3 + sh * 0.3 : t.where === 'dry' ? (1 - dm) * 0.08 * smoothZ(z) : base * 1.5 + sh * 0.5;
        // the swash sweeps its own zone nearly clean; the finds pile up at the lines the tide leaves
        pr *= 0.12 + 0.88 * clamp((z - 5) / 8, 0, 1);
        // (only the nearest cells carry the fine hash)
        if (t.chip && ring > 2) continue;
        if (r1 > pr) continue;
        const k = counts[ti];
        if (k >= t.max) continue;
        const sc = (t.vary ? t.vary[0] + (t.vary[1] - t.vary[0]) * r2 : 0.7 + 0.7 * r2) * (t.len ? (t.len[0] + (t.len[1] - t.len[0]) * r2) / 1 : 1) * this.scale * (t.chip ? 1 : this.shrink) * (t.k || 1);
        const y = beachY(x, z);
        groundNormal(x, z, _n);
        _q.setFromUnitVectors(UP, _n);
        _q2.setFromEuler(_e.set((r3 - 0.5) * 2 * t.tilt, r4 * 6.2832, (r2 - 0.5) * 2 * t.tilt, 'YXZ'));
        _q.multiply(_q2);
        const hh = (t.h ?? 0.6) * sc;
        _m.compose(_p.set(x, y - hh * t.sink, z), _q, _s.set(sc, sc, sc));
        _m.toArray(t.back, k * 16);
        counts[ti] = k + 1;
      }
    }
    this.types.forEach((t, i) => {
      const a = t.mesh.instanceMatrix, n = counts[i] * 16;
      a.array.set(t.back.subarray(0, n)); // (only what is used is copied and sent)
      a.clearUpdateRanges(); if (n) { a.addUpdateRange(0, n); a.needsUpdate = true; }
      t.mesh.count = counts[i];
    });
    this.total = counts.reduce((a, b) => a + b, 0);
  }
}
// The five columns of places to nest (play/clutch.js): what would lie on one of them moves over to the side
function besideNests(x, z, rad) {
  if (z < 34 || z > 68) return x;
  const col = Math.round(x / ROW) * ROW; if (Math.abs(col) > 2 * ROW) return x;
  let dz = 99; for (const id of SITE_IDS) dz = Math.min(dz, Math.abs(z - SITES[id].z));
  return Math.hypot(x - col, dz) < 3.4 + rad ? col + (x < col ? -1 : 1) * (3.6 + rad) : x;
}
const smoothZ = (z) => clamp((z - 40) / 20, 0, 1);

// ---------------------------------------------------------------- landmarks
// Scanned rocks, driftwood and the best shells, placed once from the world seed. To a
// hatchling they are terrain: cover from the air, things to go around, places to rest.
// [file, how many, longest side in world units (min, max), where, buried fraction]
const LANDMARKS = [
  // (a Gulf barrier island is sand and shell: only a few worn stones, half buried)
  ['rock_a', 2, [0.7, 1.5], 'outcrop', 0.42], ['rock_b', 4, [0.7, 1.6], 'outcrop', 0.4], ['rock_c', 4, [0.6, 1.6], 'outcrop', 0.42],
  // (driftwood lies half in the sand it has gathered: lying whole on top, the round log read as an inflated tube)
  // (the straight round log, driftwood_a, is left out: every judge read it as a tube with painted stripes. The two
  // branching pieces carry the wrack line and the upper beach)
  ['driftwood_b', 9, [2.4, 5.5], 'upper', 0.36], ['driftwood_c', 11, [2.0, 4.8], 'wrack', 0.32],
  // (scallops no longer than she is, fewer, and sun-bleached: bright orange ones as big as her head read as props)
  ['shell_cockle', 6, [0.32, 0.5], 'shells', 0.22], ['shell_scallop', 5, [0.24, 0.4], 'shells', 0.2], ['shell_scallop_b', 4, [0.22, 0.38], 'shells', 0.2],
  ['shell_olive', 6, [0.3, 0.45], 'shells', 0.25], ['shell_crown_conch', 5, [0.5, 0.8], 'shells', 0.2], ['shell_junonia', 2, [0.55, 0.75], 'shells', 0.2],
  // (the sea star is made here, seastar.js: the scan of one had a torn rim, and she lies on the wet sand where every hatchling passes)
  ['shell_sand_dollar', 5, [0.45, 0.6], 'damp', 0.3], ['shell_starfish', 4, [0.7, 1.0], 'damp', 0.15], ['shell_sea_biscuit', 3, [0.6, 0.8], 'shells', 0.25],
  ['shell_spider_conch', 2, [0.8, 1.1], 'shells', 0.2], ['shell_thorny_oyster', 3, [0.5, 0.7], 'shells', 0.2], ['horseshoe_crab', 2, [1.4, 1.9], 'wrack', 0.12],
];

const WASH = 11; // (how far up the sheet of the biggest wave runs, and a little more)
export class Landmarks {
  constructor(scene, seed = 1) {
    this.scene = scene;
    this.seed = seed;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.items = []; // { x, z, r, h, cover }
    this.stands = []; // (what she walks through and a picture does not see through: sea oats, the fence. { x, z, r, h }: flow/caught.js)
  }

  // The nearest point to (x, z) that is clear of landmarks by `pad` (for spawns, respawns and test shots).
  freeNear(x, z, pad = 0.6) {
    for (let ring = 0; ring < 14; ring++) {
      for (let k = 0; k < (ring ? 10 : 1); k++) {
        const a = (k / 10) * 6.2832 + ring, px = x + Math.cos(a) * ring * 0.7, pz = z + Math.sin(a) * ring * 0.7;
        if (!this.items.some((it) => Math.hypot(it.x - px, it.z - pz) < it.r + pad)) return { x: px, z: pz };
      }
    }
    return { x, z };
  }

  // Static dressing from the modeled kit: the wrack line's seaweed piles (cover a hatchling can
  // hide in), the dune's sea oats and fence, the marked nest, things people left.
  buildKit(kit, obstacles, cover, nest) {
    if (!kit) return;
    const rnd = mulberry32(this.seed * 17 + 3);
    const r = (a, b) => a + (b - a) * rnd();
    const place = (name, list, opts = {}) => {
      const src = kit[name];
      if (!src || !list.length) return null;
      // (things only ever seen from across the beach carry a fraction of their triangles)
      const geo = opts.far ? opts.far(src.geometry) : src.geometry.clone();
      geo.computeBoundingBox();
      const bb = geo.boundingBox, ly = bb.max.y - bb.min.y, len = Math.max(bb.max.x - bb.min.x, bb.max.z - bb.min.z);
      const mesh = new THREE.InstancedMesh(geo, propMaterial(src.material, 'kit_' + name, { alpha: opts.alpha, dust: opts.dust ?? 0.2, h: ly * 0.3, tint: opts.tint, raise: opts.raise, gives: opts.gives }), list.length);
      mesh.frustumCulled = false;
      mesh.userData.shadowDone = true; mesh.castShadow = opts.cast !== false; mesh.receiveShadow = true;
      list.forEach(([x, z, sc, yaw], i) => {
        if (!opts.here) x = besideNests(x, z, len * sc * 0.3);
        _q.setFromEuler(_e.set(opts.tilt ? r(-opts.tilt, opts.tilt) : 0, yaw ?? r(0, 6.28), opts.tilt ? r(-opts.tilt, opts.tilt) : 0, 'YXZ'));
        _m.compose(_p.set(x, beachY(x, z) - ly * sc * (opts.sink || 0), z), _q, _s.set(sc, sc * (opts.squash || 1), sc));
        mesh.setMatrixAt(i, _m);
        const rad = len * sc * 0.5;
        if (opts.cover) cover.push({ x, z, r: rad * opts.cover });
        if (opts.solid) obstacles.push({ x, z, r: rad * opts.solid, h: ly * sc }); if (opts.tall) this.stands.push({ x, z, r: opts.tall * sc, h: ly * sc });
        this.items.push({ x, z, r: rad * 0.6, h: ly * sc, file: name });
      });
      mesh.instanceMatrix.needsUpdate = true;
      this.group.add(mesh);
      return mesh;
    };
    // seaweed along the newest high-tide line: piles a hatchling can burrow beside
    const wrack = (n, lo, hi) => { const out = []; for (let i = 0; i < n; i++) { let x = r(-48, 48), z = 12.5; for (let k = 0; k < 12; k++) { z = r(9, 17); if (wrackMask(x, z) > 0.55) break; } if (Math.hypot(x, z - nest.z) > 6) out.push([x, z, r(lo, hi)]); } return out; };
    place('sargassum_clump_a', wrack(16, 3.2, 5.2), { alpha: true, cover: 0.9, squash: 0.8, sink: 0.04, dust: 0.18, tint: 0x7d6a4c });
    place('sargassum_clump_b', wrack(16, 3.0, 5.0), { alpha: true, cover: 0.9, squash: 0.8, sink: 0.04, dust: 0.18, tint: 0x6e6248 });
    place('seagrass_wrack', wrack(22, 3.0, 5.5), { alpha: true, sink: 0.02, dust: 0.3, cast: false, tint: 0x9a917c });
    // the dunes: sea oats in drifts, thinning toward the open beach
    const oats = (n) => { const out = []; for (let i = 0; i < n * 6 && out.length < n; i++) { const x = r(-150, 150), z = r(74, 150); const dens = clamp((z - 74) / 14, 0.15, 1) * (0.55 + 0.45 * Math.sin(x * 0.09 + z * 0.05)); if (rnd() < dens) out.push([x, z, r(2.2, 3.8)]); } return out; };
    this.oats = [place('sea_oats_a', oats(this.oatCount || 260), { alpha: true, cast: false, dust: 0, far: oatsFar, sink: 0.03, tall: 0.13 }), place('sea_oats_b', oats(this.oatCount || 260), { alpha: true, cast: false, dust: 0, far: oatsFar, sink: 0.03, tall: 0.13 })];
    place('beach_morning_glory', Array.from({ length: 26 }, () => [r(-60, 60), r(70, 84), r(3, 5)]), { alpha: true, cast: false, dust: 0 });
    place('sea_grape_leaf_litter', Array.from({ length: 30 }, () => [r(-60, 60), r(58, 90), r(3, 5)]), { alpha: true, cast: false, dust: 0.3 });
    // a slatted sand fence along the dune toe, with gaps
    const fence = [];
    for (let x = -66; x < 66; x += 7.1) if (Math.sin(x * 0.31) > -0.55) fence.push([x, 77 + Math.sin(x * 0.07) * 2.5, 3, Math.PI / 2 + Math.sin(x * 0.4) * 0.12]);
    place('sand_fence_section', fence, { solid: 0.0, cover: 0, dust: 0.2, tall: 0.3 });
    // what people left behind
    const n0 = obstacles.length; this.chairs = place('beach_chair', [[-15.5, 44, 4.2, 2.4], [19, 51, 4.2, 3.6]], { solid: 0.42, cover: 0.9, here: true, gives: 1.25 }); this.chairsAt = obstacles.slice(n0); // (they are taken in for the night she nests: dressNests)
    place('driftwood_small_a', wrack(10, 3.5, 5), { solid: 0, tilt: 0.1, sink: 0.15 });
    place('driftwood_small_b', wrack(10, 3.5, 5), { solid: 0, tilt: 0.1, sink: 0.15 });
    // the marked nest: stakes and tape around the spot (hidden until volunteers have found a nest)
    // (two of them: for two there may be two nests to mark, chapters/nesting.js)
    this.stakes = place('nest_stakes', [[nest.x, nest.z, 5.2, 0.3], [nest.x, nest.z, 5.2, 0.3]], { dust: 0.1, here: true, raise: true });
    if (this.stakes) this.stakes.geometry.setAttribute('aDone', (this.done = new THREE.InstancedBufferAttribute(new Float32Array([4, 0, 4, 0]), 2)));
    this.home = nest; this.unstake();
    // what marks two of the five places: sea oats round the one, a driftwood trunk before the other. They come out with her (dressNests)
    // (seen from near by, these have all their triangles: with a third of them the stalks were gone and the seed heads hung in the air)
    const A = this.oats[0]; if (A) { const O = this.nestOats = new THREE.InstancedMesh(kit.sea_oats_a.geometry.clone(), A.material, 14); O.frustumCulled = false; O.userData.shadowDone = true; O.castShadow = false; O.receiveShadow = true; O.visible = false; this.group.add(O); }
  }

  // The stakes round a nest, as far as k (0 none, 1 done, between them see RAISE), begun at the corner `from`, at this size
  stake(i, x, z, k = 1, from = 0, size = 5.2) {
    const M = this.stakes; if (!M) return; M.visible = true; this.done.setXY(i, k >= 1 ? 4 : k * 4, from); this.done.needsUpdate = true; M.castShadow = k <= 0 || k >= 1;
    _m.compose(_p.set(x, beachY(x, z), z), _q.setFromEuler(_e.set(0, STAKED, 0, 'YXZ')), k > 0 ? _s.set(size, size, size) : _s.set(0, 0, 0)); M.setMatrixAt(i, _m); M.instanceMatrix.needsUpdate = true;
  }
  // where its four corners are: the j-th, `out` further from the middle
  static corner(x, z, j, out = 0, size = 5.2) { const a = Math.PI * (0.75 - j / 2), r = size * Math.SQRT1_2 + out, u = Math.cos(a) * r, v = Math.sin(a) * r, c = Math.cos(STAKED), s = Math.sin(STAKED); return { x: x + u * c + v * s, z: z - u * s + v * c }; }
  // (as it was: one nest marked, the one she came from)
  unstake() { const M = this.stakes, v = M && M.visible; if (!M) return; this.stake(0, this.home.x, this.home.z); this.stake(1, 0, 0, 0); M.visible = v; }

  // Tonight's five places: [{ id, x, z }]. The marks of two of them are put where they are this time. Gives back the trunk, as something to go round
  dressNests(sites, obstacles) {
    this.undressNests(obstacles); this.furniture(false); this.wash(true); const O = this.nestOats, L = this.nestLog, rnd = mulberry32(this.seed * 53 + 9);
    for (const s of sites) {
      if (s.id === 'oats' && O) {
        O.visible = true;
        // (a drift on either side, and the way open to the sea and to the land: whoever watches her from down there sees her, and she sees them)
        for (let i = 0; i < O.count; i++) { const q = (i >> 1) / 6, x = s.x + (i & 1 ? 1 : -1) * (4.7 + q * 4 + rnd() * 0.7), z = s.z + 0.9 + (rnd() - 0.5) * (2.2 + q * 1.8), k = 1.2 + rnd() * 0.8; _m.compose(_p.set(x, beachY(x, z), z), _q.setFromEuler(_e.set(0, rnd() * 6.28, 0)), _s.set(k, k, k)); O.setMatrixAt(i, _m); }
        O.instanceMatrix.needsUpdate = true;
      }
      if (s.id === 'log' && L) {
        const x = s.x + 1.2, z = s.z - 8.8, k = 7.4 / L.userData.len; L.visible = true; // (her eggs lie three to five behind her light, and the stakes stand round them)
        _m.compose(_p.set(x, beachY(x, z) - L.userData.ly * k * 0.36, z), _q.setFromEuler(_e.set(0.03, L.userData.across + 0.16, -0.03, 'YXZ')), _s.set(k, k, k)); L.setMatrixAt(0, _m); L.instanceMatrix.needsUpdate = true;
        for (let j = -2; j <= 2; j++) obstacles.push({ x: x + j * 1.35, z: z - j * 0.2, r: 0.75, h: 1.3, nest: true });
      }
    }
  }
  // Beach chairs stand in the way of a turtle, so in the nesting season they are taken in for the night, as on the real beach
  furniture(out) { if (!this.chairs || this.chairs.visible === out) return; this.chairs.visible = out; for (const o of this.chairsAt) o.x += out ? -9e3 : 9e3; }
  // Nothing solid lies where the waves lay a grown turtle down: stones and wood of the wash are a little farther up the sand on this night
  wash(clear) {
    if (!this.low || !this.low.length || !!this.cleared === clear) return; this.cleared = clear;
    for (const L of this.low) {
      const d = clear ? L.up : -L.up; for (const o of L.solid) o.z += d; if (!L.mesh) continue;
      L.mesh.getMatrixAt(L.slot, _m); const e = _m.elements, x = e[12], z = e[14]; e[13] += beachY(x, z + d) - beachY(x, z); e[14] += d; L.mesh.setMatrixAt(L.slot, _m); L.mesh.instanceMatrix.needsUpdate = true;
    }
  }
  undressNests(obstacles) { this.furniture(true); this.wash(false); if (this.nestOats) this.nestOats.visible = false; if (this.nestLog) this.nestLog.visible = false; for (let i = obstacles.length - 1; i >= 0; i--) if (obstacles[i].nest) obstacles.splice(i, 1); }

  // obstacles and cover are the game's shared lists; both are appended to
  async build(obstacles, cover) {
    const rnd = mulberry32(this.seed * 31 + 7);
    const r = (a, b) => a + (b - a) * rnd();
    // rock outcrops along the run (never on the nest)
    const outcrops = [];
    for (let i = 0; i < 7; i++) outcrops.push([r(-26, 26), 9 + i * 6.2 + r(-2, 2)]);
    let oi = 0, long1 = null; this.low = [];
    for (let [file, count, size, where, sink] of LANDMARKS) {
      const star = file === 'shell_starfish';
      let src = null;
      if (!star) {
        if (!(await Assets.exists(`models/${file}.glb`))) continue;
        const g = await Assets.model(file);
        g.scene.updateMatrixWorld(true);
        g.scene.traverse((o) => { if (o.isMesh && !src) src = o; });
        if (!src) continue;
      }
      const geo = star ? seaStarGeometry() : whole(src.geometry.clone()).applyMatrix4(src.matrixWorld);
      geo.computeBoundingBox();
      const bb = geo.boundingBox;
      // rest on its base, centered
      geo.translate(-(bb.min.x + bb.max.x) / 2, -bb.min.y, -(bb.min.z + bb.max.z) / 2);
      const lx = bb.max.x - bb.min.x, lz = bb.max.z - bb.min.z, ly = bb.max.y - bb.min.y, len = Math.max(lx, lz);
      const wood = /driftwood/.test(file), bed = wood ? { ...underside(geo, lx > lz, len / 2, ly), deep: file === 'driftwood_b' ? 0.07 : 0.3 } : null;
      if (star) sink = STAR.sink / ly;
      const mesh = new THREE.InstancedMesh(geo, star ? starMaterial() : propMaterial(src.material, file, { dust: where === 'outcrop' ? 0.5 : wood ? 0.45 : 0.3, h: ly * 0.3, closed: true, soften: wood ? 0.72 : /scallop/.test(file) ? 0.38 : 0, detail: wood ? { scale: 9, strength: 0.55, far: 9 } : undefined }), count + (file === 'driftwood_b' ? 11 : 0));
      let own = 0; const kind = { file, mesh, lx, ly, lz, len, bed }; if (file === 'driftwood_b') long1 = kind;
      mesh.frustumCulled = false;
      mesh.userData.shadowDone = true; mesh.castShadow = true; mesh.receiveShadow = true;
      for (let i = 0; i < count; i++) {
        let x = 0, z = 0;
        for (let tries = 0; tries < 30; tries++) {
          if (where === 'outcrop') { const c = outcrops[oi++ % outcrops.length]; const a = r(0, 6.28), d = r(0, 2.4); x = c[0] + Math.cos(a) * d; z = c[1] + Math.sin(a) * d; }
          else if (where === 'wrack') { x = r(-46, 46); z = 12.5 + r(-1.6, 1.6); for (let k = 0; k < 8 && wrackMask(x, z) < 0.5; k++) z = 9 + r(0, 8); }
          else if (where === 'upper') { x = r(-46, 46); z = r(28, 68); }
          else if (where === 'damp') { x = r(-44, 44); z = r(4.5, 9.5); }
          else { x = r(-44, 44); z = r(6, 56); for (let k = 0; k < 10 && shellMask(x, z) < 0.55; k++) { x = r(-44, 44); z = r(6, 56); } }
          // keep the nest and its first few meters clear
          if (Math.hypot(x, z - 58) < 5) continue;
          if (!this.items.some((it) => Math.hypot(it.x - x, it.z - z) < it.r + 0.4)) break;
        }
        const big = r(size[0], size[1]);
        // (the short round piece is a stump. As long as a trunk it was a fat pale pipe, five of them in a row along the wash: from there on it is the one with branches)
        const M = file === 'driftwood_c' && big > 2.9 && long1 ? long1 : kind, { lx, ly, lz, len, bed } = M, s = big / len; x = besideNests(x, z, Math.max(lx, lz) * s * 0.5);
        const yaw = r(0, 6.28);
        let y = beachY(x, z) - ly * s * sink;
        // (a long piece barely tips: a steep tilt lifts one end clear of the sand)
        const tip = wood ? 0.035 : 0.12;
        _e.set(r(-tip, tip), yaw, r(-tip, tip), 'YXZ');
        // (wood lies along the slope of the sand on the whole of its trunk: laid level, one end of it hung in the air)
        if (bed) {
          const dx = lx > lz ? Math.cos(yaw) : Math.sin(yaw), dz = lx > lz ? -Math.sin(yaw) : Math.cos(yaw), at = (u) => beachY(x + dx * u, z + dz * u), e = len * s * 0.35, lean = Math.atan((at(e) - at(-e)) / (2 * e)) - bed.lean;
          if (lx > lz) _e.z = lean; else _e.x = -lean;
          let gap = -9; for (const q of bed.L) gap = Math.max(gap, q.y * s * Math.cos(lean) + q.u * s * Math.sin(lean) - at(q.u * s * Math.cos(lean))); y = -gap - ly * s * bed.deep;
        }
        _q.setFromEuler(_e);
        _m.compose(_p.set(x, y, z), _q, _s.set(s, s, s));
        const slot = M === kind ? own++ : M.mesh.count++; M.mesh.setMatrixAt(slot, _m); if (M !== kind) M.mesh.instanceMatrix.needsUpdate = true;
        const rad = Math.max(lx, lz) * s * 0.5, h = star ? 0.17 * len * s : bed ? Math.max(0.1, ly * s + y - beachY(x, z)) : ly * s * (1 - sink), item = { x, z, r: rad, h, file: M.file }, solid = [];
        this.items.push(item);
        if (h > 0.14) {
          // collision: circles along the long axis
          const long = lx > lz ? [Math.cos(yaw), -Math.sin(yaw)] : [Math.sin(yaw), Math.cos(yaw)];
          const half = Math.max(lx, lz) * s * 0.5, wide = Math.min(lx, lz) * s * 0.5;
          const n = Math.max(1, Math.round(half / Math.max(wide, 0.2)));
          if (SOLID[M.file]) for (const [u, v, q] of SOLID[M.file]) { const l = len * s, side = lx > lz ? [-long[1], long[0]] : [long[1], -long[0]]; solid.push({ x: x + (long[0] * u + side[0] * v) * l, z: z + (long[1] * u + side[1] * v) * l, r: q * l, h }); }
          else for (let k = -n + 1; k <= n - 1; k++) solid.push({ x: x + long[0] * (k / n) * (half - wide * 0.5), z: z + long[1] * (k / n) * (half - wide * 0.5), r: wide * 0.8, h });
          obstacles.push(...solid); if (h > 0.3) { const c = { x, z, r: rad + 0.45 }; cover.push(c); solid.push(c); }
          if (z - rad < WASH) this.low.push(/^shell_/.test(file) ? { solid, up: 9e3 } : { mesh: M.mesh, slot, solid: [item, ...solid], up: WASH + rad + (z - 4) * 0.2 - z }); // (she goes over a shell)
        }
      }
      mesh.count = own;
      mesh.instanceMatrix.needsUpdate = true;
      this.group.add(mesh);
      // (one more of the big ones, for the place behind the driftwood)
      // (its corners are stored in whole numbers that reach one meter and no further, and this piece is four meters long: set to its real size it was torn)
      if (file === 'driftwood_b') { const g = whole(src.geometry.clone()).applyMatrix4(src.matrixWorld); g.computeBoundingBox(); const B = g.boundingBox, lx = B.max.x - B.min.x, ly = B.max.y - B.min.y, lz = B.max.z - B.min.z, len = Math.max(lx, lz); g.translate(-(B.min.x + B.max.x) / 2, -B.min.y, -(B.min.z + B.max.z) / 2);
        const L = this.nestLog = new THREE.InstancedMesh(g, mesh.material, 1); L.frustumCulled = false; L.userData.shadowDone = true; L.castShadow = L.receiveShadow = true; L.visible = false; Object.assign(L.userData, { len, ly, across: lx > lz ? 0 : Math.PI / 2 }); this.group.add(L); }
    }
    return this.items.length;
  }
}
