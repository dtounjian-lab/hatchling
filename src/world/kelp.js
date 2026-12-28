// The Sargassum Line: golden weed adrift on the surface, gathered by wind and current into long
// windrows and wide rafts, with loose fronds hanging in the water under them and the small animals
// that never leave it. Where hatchlings spend their lost years: from below, a golden ceiling.
// (There is no kelp in the Gulf of Mexico. The file keeps its old name because the game asks for it by it.)
// The mats ride the same swell as the water mesh, drawn from the reef kit and placed by the world seed.
import * as THREE from 'three';
import { std, U } from '../core/shared.js';
import { Assets } from '../core/assets.js';
import { mulberry32, fbm2, clamp, TAU } from '../core/util.js';

const M = 2.1; // world units per meter for sea life
const PITCH = 2 * M; // the kit mat is a 2 m tile
const LIFT = 0.06 * M; // the top of a mat stands a little proud of the water, bladders and leaf tips in the air
const X0 = -212, X1 = 212, Z0 = -716, Z1 = -424; // the Sargassum Line

// The swell the water mesh rides: the same numbers as SWELL in water.js (direction x and z, wavelength,
// height, steepness). If those change, change these, or the weed will float off the water.
const SWELL = [[0.2, 1.0, 23, 0.15, 0.55], [-0.38, 1.0, 13.5, 0.085, 0.5], [0.62, 0.8, 7.2, 0.045, 0.45], [-0.8, 0.6, 4.3, 0.022, 0.4]];
const f4 = (n) => n.toFixed(4);
export const GLSL_SWELL = /* glsl */ `
vec3 sargSwell(vec2 p, float t){
  vec3 d = vec3(0.0);
  ${SWELL.map(([x, z, L, A, Q]) => {
    const l = Math.hypot(x, z), k = TAU / L;
    return `{ vec2 D = vec2(${f4(x / l)}, ${f4(z / l)}); float ph = ${f4(k)} * dot(D, p) - ${f4(Math.sqrt(9.8 * k) * 0.75)} * t; d.xz += ${f4(Q * A)} * D * cos(ph); d.y += ${f4(A)} * sin(ph); }`;
  }).join('\n  ')}
  return d;
}`;

// One material for the weed and everything living in it (the kit's sargassum atlas, cut out by its alpha).
// k = [sway of loose parts, tail and leg wiggle, wander, depth the swell reaches]
function weedMaterial(src, k, alphaTest = 0.5) {
  const mat = std({ map: src.map, normalMap: src.normalMap || null, color: 0xffffff, roughness: 0.62, metalness: 0, alphaTest, side: THREE.DoubleSide }, {
    key: 'kelp_sarg', caustics: 0.35,
    uniforms: { uSg: { value: new THREE.Vector4(...k) }, uEyes: U.uEyes },
    vertexHead: /* glsl */ `attribute vec4 aW; uniform vec4 uSg; varying vec2 vSg;\n${GLSL_SWELL}`,
    vertexTransform: /* glsl */ `
      {
        // kit weight r: 0 where a strand is held, 1 at its free end
        vec4 sp = instanceMatrix * vec4(position, 1.0);
        float sr = aW.r, sd = fract(instanceMatrix[3].x * 0.37 + instanceMatrix[3].z * 0.71);
        vec3 d = sargSwell(sp.xz, uTime) * exp(uSg.w * min(sp.y, 0.0));
        // loose ends stir in the chop, and what hangs deeper lags behind the surface
        d.x += sin(uTime * 0.8 + sp.x * 0.7 + sp.z * 0.5) * sr * sr * uSg.x;
        d.z += cos(uTime * 0.65 + sp.x * 0.4 - sp.z * 0.6) * sr * sr * uSg.x;
        d.y += sin(uTime * 0.5 + sd * 40.0) * uSg.x * 0.4 * sr;
        // the animals: a little patrol around their home, and a flick of tail and legs
        d.x += sin(uTime * 0.31 + sd * 50.0) * uSg.z; d.z += cos(uTime * 0.27 + sd * 31.0) * uSg.z;
        vec3 c0 = instanceMatrix[0].xyz, c1 = instanceMatrix[1].xyz, c2 = instanceMatrix[2].xyz;
        transformed += vec3(dot(d, c0) / dot(c0, c0), dot(d, c1) / dot(c1, c1), dot(d, c2) / dot(c2, c2));
        transformed.x += sin(uTime * 7.0 + sd * 60.0 + position.z * 40.0) * sr * uSg.y;
        vSg = vec2(sr, sd);
      }`,
    fragHead: 'varying vec2 vSg; uniform float uEyes; float vRim = 0.0, vLod = 0.0;',
    fragDiffuse: /* glsl */ `
      // (never bury the lens in leaves)
      { float cdn = length(cameraPosition - vWPos), rch = mix(1.3, 0.3, uEyes); if (cdn < rch && hash12(floor(gl_FragCoord.xy)) > (cdn - 0.27 * rch) / (0.73 * rch)) discard; }
      // thin leaves average away in the small copies of the atlas: give the cut-out back what the distance took
      { vec2 tx = vMapUv * 1024.0; float lod = max(0.0, 0.5 * log2(max(dot(dFdx(tx), dFdx(tx)), dot(dFdy(tx), dFdy(tx))))); diffuseColor.a *= 1.0 + 0.4 * lod; vLod = lod; }
      // wet weed is a dull gold from above; under cyan light it goes olive, so keep it a little warm.
      // each clump a little its own color
      diffuseColor.rgb *= vec3(0.8, 0.72, 0.52) * (0.84 + 0.3 * vSg.y);
      // (from the air, in the full light of the sun and beside a blue sea, that same gold was a flat orange carpet: there it is olive and
      // brown, and not the same all over)
      { float air = smoothstep(0.0, 0.4, cameraPosition.y), pt = 0.5 + 0.5 * sin(vWPos.x * 0.8 + 1.8 * sin(vWPos.z * 1.1)); diffuseColor.rgb *= mix(vec3(1.0), mix(vec3(0.3, 0.42, 0.44), vec3(0.52, 0.62, 0.6), pt * 0.7 + 0.3 * vSg.y), air);
        // (from below, the other way: the warm light and the picture's grade together made salmon of the gold. There it leans to yellow)
        diffuseColor.rgb *= mix(vec3(0.9, 1.05, 0.76), vec3(1.0), air); }`,
    fragEmissive: /* glsl */ `
      {
        // back light: seen from below the weed stands against the bright surface, and the sun comes through
        // wherever it is one leaf thick (the free ends and the edges of a clump); the tangled middle stays dark
        vec3 sV = normalize(cameraPosition - vWPos), sL = normalize(uSunDir);
        float under = smoothstep(0.0, 0.45, -sV.y);
        float toSun = pow(max(dot(sV, -sL), 0.0), 3.0);
        vec3 sAbs = exp(-vec3(0.09, 0.035, 0.03) * max(0.0, -vWPos.y));
        float sunK = smoothstep(-0.05, 0.1, sL.y) * (0.12 + 0.88 * uDay) * csT;
        // (A leaf is a yellow glass: what comes through has the leaf's own color, gold in one clump and olive in the next. Only its rim, thin as
        // skin, lights up)
        float free = smoothstep(0.2, 0.85, vSg.x), aim = under * (0.42 + 0.58 * toSun), gold = clamp(0.1 + 0.8 * vSg.y + 0.25 * free, 0.0, 1.0);
        vRim = 1.0 - smoothstep(0.5, 0.95 + 0.12 * vLod, diffuseColor.a); // (far off a leaf is a few pixels wide: its rim is what is left of it)
        vec3 come = mix(vec3(0.92, 0.9, 0.16), vec3(1.6, 1.14, 0.15), gold) * (0.4 + 0.82 * free * free) + vec3(2.4, 1.86, 0.4) * vRim * (0.45 + 0.7 * free);
        totalEmissiveRadiance += diffuseColor.rgb * (come * aim + vec3(0.057, 0.039, 0.0165)) * uSunColor * sAbs * sunK;
      }`,
    // the underside takes only what the sea throws back up: nearly a silhouette
    fragAO: 'float sUp = smoothstep(-0.2, 0.5, normalize(vWNrm).y); reflectedLight.indirectDiffuse *= 0.3 + 0.7 * sUp; reflectedLight.directDiffuse *= 0.4 + 0.6 * sUp;' + /* glsl */ `
      // Seen from under water a leaf is not brighter than the bright water it hangs in front of, its rim a little. All that shone on it and
      // through it together burned the free ends out to white paper. What is darker than that stays as it is
      { vec3 all = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + reflectedLight.directSpecular + reflectedLight.indirectSpecular + totalEmissiveRadiance;
        const vec3 lw = vec3(0.2126, 0.7152, 0.0722); float L = dot(all, lw), top = (0.02 + dot(uFogUp, lw)) * (1.25 + 2.0 * vRim), low = 0.28 * top, sea = smoothstep(0.0, -0.4, cameraPosition.y) * step(vWPos.y, 0.3);
        float k = mix(1.0, L > low ? (low + (top - low) * (1.0 - exp((low - L) / (top - low)))) / L : 1.0, sea);
        totalEmissiveRadiance = max(mix(vec3(dot(totalEmissiveRadiance, lw)), totalEmissiveRadiance, mix(1.0, 1.25, sea)), 0.0);
        reflectedLight.directDiffuse *= k; reflectedLight.indirectDiffuse *= k; reflectedLight.directSpecular *= k; reflectedLight.indirectSpecular *= k; totalEmissiveRadiance *= k; }`,
  });
  mat.vertexColors = false;
  return mat;
}

// The kit geometry with its weights renamed, so three does not take them for a tint.
function weedGeometry(src, keep = null) {
  const g = new THREE.BufferGeometry();
  for (const k of ['position', 'normal', 'uv']) g.setAttribute(k, src.attributes[k]);
  g.setAttribute('aW', src.attributes.color);
  if (!keep) { g.setIndex(src.index); return g; }
  // a lighter copy for the distance: only the triangles big enough to matter (the clump cards)
  const ix = src.index, p = src.attributes.position, out = [];
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let t = 0; t < ix.count; t += 3) {
    a.fromBufferAttribute(p, ix.getX(t)); b.fromBufferAttribute(p, ix.getX(t + 1)); c.fromBufferAttribute(p, ix.getX(t + 2));
    if (b.sub(a).cross(c.sub(a)).length() * 0.5 >= keep) out.push(ix.getX(t), ix.getX(t + 1), ix.getX(t + 2));
  }
  g.setIndex(out);
  return g;
}

// How much weed lies at a point, 0..1: windrows that wander and break, a few wide rafts, open water between.
function makeCover(seed) {
  const R = mulberry32(seed * 31 + 5);
  const rows = [];
  for (let k = 0; k < 7; k++) rows.push({ z: -448 - k * 40 + (R() - 0.5) * 12, a: R() * TAU, b: R() * TAU, slant: (R() - 0.5) * 0.05, o: R() * 50 });
  const rafts = [];
  for (let k = 0; k < 7; k++) rafts.push({ x: (R() * 2 - 1) * 170, z: -450 - R() * 240, r: 9 + R() * 9 });
  // (one raft always lies on the way out from the beach, where she will swim under it)
  rafts.push({ x: -30, z: -470, r: 15 });
  return (x, z) => {
    let c = 0;
    for (const r of rows) {
      const zc = r.z + 9 * Math.sin(x * 0.021 + r.a) + 4 * Math.sin(x * 0.063 + r.b) + r.slant * x;
      const w = 9.5 * (fbm2(x * 0.011 + r.o, r.o * 0.7, 2) * 1.25 + 0.32);
      if (w > 0.6) c = Math.max(c, clamp((w - Math.abs(z - zc)) / 2.5, 0, 1));
    }
    for (const r of rafts) {
      const d = Math.hypot(x - r.x, z - r.z) / (r.r * (0.82 + 0.4 * fbm2(x * 0.07 + r.r, z * 0.07, 2)));
      c = Math.max(c, clamp((1 - d) * 4, 0, 1));
    }
    return c;
  };
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _e = new THREE.Euler();

export function createKelp(scene) {
  const group = new THREE.Group();
  scene.add(group);
  const S = { ready: false, blocks: [], fronds: [], critters: [], last: new THREE.Vector3(1e9, 0, 0), lastRange: 0 };
  let L0, L1, L2, frondMesh = [], critterMesh = [];
  let CAP = { l0: 14, l1: 84, l2: 70, frond: 22, critter: 8 }, NEAR = 9, MID = 46, FROND_R = 24, CRIT_R = 11;

  const inst = (geo, mat, cap) => {
    const m = new THREE.InstancedMesh(geo, mat, cap);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.count = 0;
    m.frustumCulled = false;
    m.matrixAutoUpdate = false;
    group.add(m);
    return m;
  };

  // tier: the quality tier. seed: the world seed (both players in co-op lay the same weed).
  async function load(tier, seed = 1) {
    const kit = await Assets.meshes('reef_drifters');
    const src = kit.sargassum_mat;
    if (!src) return false;
    src.material.map.anisotropy = 8; // (the mats are mostly seen at a slant)
    const id = tier && tier.id, k = id === 'low' ? 0.3 : id === 'medium' ? 0.6 : 1;
    if (k < 1) { CAP = { l0: Math.round(14 * k), l1: Math.round(84 * k), l2: Math.round(70 * (0.5 + k * 0.5)), frond: Math.round(22 * k), critter: 6 }; NEAR = 9 * Math.sqrt(k); MID = 46 * (0.5 + 0.5 * k); FROND_R = 24 * Math.sqrt(k); }
    const matNear = weedMaterial(src.material, [0.1, 0, 0, 0.2]);
    const matFar = weedMaterial(src.material, [0.1, 0, 0, 0.2], 0.3); // (thin leaves average away with distance: a lower cut keeps them)
    const full = weedGeometry(src.geometry), cards = weedGeometry(src.geometry, 0.02);
    L0 = inst(full, matNear, CAP.l0); L1 = inst(cards, matNear, CAP.l1); L2 = inst(cards, matFar, CAP.l2);
    const frondMat = weedMaterial(src.material, [0.16, 0, 0.12, 0.2]);
    for (const n of ['sargassum_frond_a', 'sargassum_frond_b', 'sargassum_frond_c']) frondMesh.push(inst(weedGeometry(kit[n].geometry), frondMat, CAP.frond));
    const critMat = [weedMaterial(src.material, [0, 0.006, 0.22, 0.2]), weedMaterial(src.material, [0, 0.004, 0.07, 0.2]), weedMaterial(src.material, [0, 0.003, 0.16, 0.2])];
    ['sargassum_fish', 'sargassum_crab', 'sargassum_shrimp'].forEach((n, i) => critterMesh.push(inst(weedGeometry(kit[n].geometry), critMat[i], CAP.critter)));

    // ---- where the weed lies
    const cover = makeCover(seed);
    const R = mulberry32(seed * 17 + 3);
    const cells = new Map();
    const put = (x, z, c) => {
      const bx = Math.floor(x / (PITCH * 2)), bz = Math.floor(z / (PITCH * 2)), key = bx + ':' + bz;
      let b = cells.get(key);
      if (!b) cells.set(key, (b = { x: 0, z: 0, cells: [], m2: new THREE.Matrix4() }));
      // quarter turns keep neighbours interlocking; the ragged edge of a raft is smaller, looser tiles
      const sc = M * (0.72 + 0.34 * c) * (0.94 + 0.12 * R());
      _q.setFromEuler(_e.set(0, Math.floor(R() * 4) * Math.PI / 2 + (R() - 0.5) * 0.3, 0));
      const cx = x + (R() - 0.5) * 0.8, cz = z + (R() - 0.5) * 0.8;
      const m = new THREE.Matrix4().compose(_p.set(cx, LIFT, cz), _q, _s.set(sc, sc * (0.9 + 0.3 * R()), sc));
      b.cells.push({ x: cx, z: cz, m });
      // things under and in this tile
      const nf = c > 0.5 ? (R() < 0.55 ? 1 : 0) + (R() < 0.2 ? 1 : 0) : R() < 0.3 ? 1 : 0;
      for (let i = 0; i < nf; i++) {
        const fx = cx + (R() - 0.5) * 5.5, fz = cz + (R() - 0.5) * 5.5, fy = -0.5 - Math.pow(R(), 1.7) * 6.5;
        _q.setFromEuler(_e.set((R() - 0.5) * 1.6, R() * TAU, (R() - 0.5) * 1.6));
        S.fronds.push({ x: fx, y: fy, z: fz, t: Math.floor(R() * 3), m: new THREE.Matrix4().compose(_p.set(fx, fy, fz), _q, _s.setScalar(M * (0.8 + 0.6 * R()))) });
      }
      if (c > 0.4 && R() < 0.22) {
        // a frogfish, a crab or a shrimp, tucked among the strands for whoever looks closely
        const t = Math.floor(R() * 3), rx = cx + (R() - 0.5) * 3, rz = cz + (R() - 0.5) * 3, ry = t === 1 ? -0.12 - R() * 0.15 : -0.3 - R() * 0.7;
        _q.setFromEuler(_e.set((R() - 0.5) * 0.5, R() * TAU, (R() - 0.5) * 0.4));
        S.critters.push({ x: rx, y: ry, z: rz, t, m: new THREE.Matrix4().compose(_p.set(rx, ry, rz), _q, _s.setScalar(M * (1.0 + 0.5 * R()))) });
      }
    };
    for (let z = Z0; z <= Z1; z += PITCH) for (let x = X0; x <= X1; x += PITCH) {
      const c = cover(x, z);
      if (c > 0.12 && (c > 0.55 || R() < c * 1.6)) put(x, z, c);
    }
    // stray clumps on their way in over the reef and out over the open Gulf, and loose fronds between the rows
    for (let i = 0; i < 46; i++) { const z = i < 28 ? -110 - R() * 300 : -730 - R() * 250; put((R() * 2 - 1) * 190, z, 0.3 + 0.4 * R()); }
    for (let i = 0; i < 240; i++) {
      const fx = (R() * 2 - 1) * 200, fz = Z0 + R() * (Z1 - Z0), fy = -0.3 - Math.pow(R(), 2) * 5;
      _q.setFromEuler(_e.set((R() - 0.5) * 1.6, R() * TAU, (R() - 0.5) * 1.6));
      S.fronds.push({ x: fx, y: fy, z: fz, t: Math.floor(R() * 3), m: new THREE.Matrix4().compose(_p.set(fx, fy, fz), _q, _s.setScalar(M * (0.8 + 0.6 * R()))) });
    }
    // far away four tiles are drawn as one, twice the size
    for (const b of cells.values()) {
      for (const c of b.cells) { b.x += c.x / b.cells.length; b.z += c.z / b.cells.length; }
      const sc = M * (b.cells.length > 2 ? 2.0 : b.cells.length > 1 ? 1.6 : 1.1);
      _q.setFromEuler(_e.set(0, R() * TAU, 0));
      b.m2.compose(_p.set(b.x, LIFT, b.z), _q, _s.set(sc, M * 1.2, sc));
      S.blocks.push(b);
    }
    S.ready = true;
    S.last.set(1e9, 0, 0);
    return true;
  }

  function update(cam, range) {
    if (!S.ready) return;
    // nothing to see from the deep, and nothing changes until the camera has moved a little
    const show = cam.y > -75 && cam.z < -20;
    group.visible = show;
    if (!show) return;
    if (Math.abs(cam.x - S.last.x) + Math.abs(cam.z - S.last.z) + Math.abs(cam.y - S.last.y) < 1.2 && range === S.lastRange) return;
    S.last.copy(cam); S.lastRange = range;
    let n0 = 0, n1 = 0, n2 = 0;
    const r2 = range * range, near2 = NEAR * NEAR;
    for (const b of S.blocks) {
      const dx = b.x - cam.x, dz = b.z - cam.z, d2 = dx * dx + dz * dz;
      if (d2 > r2) continue;
      if (d2 > MID * MID) { if (n2 < CAP.l2) b.m2.toArray(L2.instanceMatrix.array, n2++ * 16); continue; }
      for (const c of b.cells) {
        const ex = c.x - cam.x, ez = c.z - cam.z, e2 = ex * ex + ez * ez + cam.y * cam.y;
        if (e2 < near2 && n0 < CAP.l0) c.m.toArray(L0.instanceMatrix.array, n0++ * 16);
        else if (n1 < CAP.l1) c.m.toArray(L1.instanceMatrix.array, n1++ * 16);
        else if (n2 < CAP.l2) c.m.toArray(L2.instanceMatrix.array, n2++ * 16);
      }
    }
    L0.count = n0; L1.count = n1; L2.count = n2;
    L0.instanceMatrix.needsUpdate = L1.instanceMatrix.needsUpdate = L2.instanceMatrix.needsUpdate = true;
    const fill = (list, meshes, rad, cap) => {
      const n = [0, 0, 0], rr = rad * rad;
      for (const f of list) {
        const dx = f.x - cam.x, dy = f.y - cam.y, dz = f.z - cam.z;
        if (dx * dx + dy * dy + dz * dz > rr || n[f.t] >= cap) continue;
        f.m.toArray(meshes[f.t].instanceMatrix.array, n[f.t]++ * 16);
      }
      meshes.forEach((m, i) => { m.count = n[i]; m.instanceMatrix.needsUpdate = true; });
    };
    fill(S.fronds, frondMesh, FROND_R, CAP.frond);
    fill(S.critters, critterMesh, CRIT_R, CAP.critter);
  }

  return { group, chunks: [], state: S, load, update };
}
