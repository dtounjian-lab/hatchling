// The seabed off Casey Key as a diver finds it in the Gulf: rippled sand, and breaking out of it low
// limestone ledges and hard bottom carrying everything that lives there. Sponges, sea whips, fans and
// plumes, patches of stony coral, algae, a few animals tucked under the overhangs; turtle grass meadows
// in the shallows; darker outcrops under the Sargassum Line; a limestone canyon for the trench.
// Dense on the rock, bare between. All of it is laid out from the world seed, so both co-op players
// see the same reef, and drawn as instances that stream in around the camera (reefkit.js).
import { placeFloor } from './reef-floor.js';
import * as THREE from 'three';
import { groundHeight, siteMask, TRENCH, WRECK_SITE } from './terrain.js';
import { U } from '../core/shared.js';
import { mulberry32, fbm2, noise2, ridged2, smoothstep, clamp, lerp } from '../core/util.js';
import { FANS } from './reef-fans.js';
import { FRY, fryGeometry, fryMaterial } from './reef-fry.js';
import { placeRocks, placeLife, REPLACED, LANE, fansAt } from './reef-places.js';
import { ROUND, LUMP, M, REEF_U, loadReefKit, lodOf, fanLod, rockLod, Stream, CellGrid, bakeTop, topAt, carpetMaterial } from './reefkit.js';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
const _e = new THREE.Euler(), _n = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
const lin = (hex) => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };

// ---------------------------------------------------------------- rock shapes made here
// Flip the faces of a (nearly) closed shape if they came out pointing inward.
function faceOut(g) {
  const p = g.attributes.position, ix = g.index.array;
  let vol = 0;
  for (let t = 0; t < ix.length; t += 3) {
    const a = ix[t], b = ix[t + 1], c = ix[t + 2];
    vol += p.getX(a) * (p.getY(b) * p.getZ(c) - p.getZ(b) * p.getY(c)) + p.getY(a) * (p.getZ(b) * p.getX(c) - p.getX(b) * p.getZ(c)) + p.getZ(a) * (p.getX(b) * p.getY(c) - p.getY(b) * p.getX(c));
  }
  if (vol < 0) for (let t = 0; t < ix.length; t += 3) { const k = ix[t + 1]; ix[t + 1] = ix[t + 2]; ix[t + 2] = k; }
  g.computeVertexNormals();
  g.computeBoundingBox(); g.computeBoundingSphere();
  return g;
}

// A slab of ledge in a unit box: x along the ledge (-1..1), z across it (-b..b), top at y = 1, sand line at y = 0.
// The -z side is the scarp: an overhanging lip, an undercut below it, a foot in the sand. The +z side ramps
// down into the seabed, the way a Gulf ledge is level with the bottom on one side and drops to sand on the other.
// round: an outcrop with a low undercut edge all the way around instead. skirt: how far the sides go on
// below the sand line (so uneven ground never shows a gap under it).
function slabGeo(seed, o = {}) {
  const rnd = mulberry32(seed);
  const N = o.n ?? 44, b = o.b ?? 0.6, pw = o.pw ?? 2.7, round = !!o.round, skirt = o.skirt ?? 0.9;
  const k1 = rnd() * 10, k2 = rnd() * 10, k3 = rnd() * 10;
  // places where a block has broken out of the edge
  const bites = Array.from({ length: round ? 3 : 5 }, () => [rnd() * 6.283, 0.1 + rnd() * 0.16, 0.08 + rnd() * 0.1]);
  // edge: 1 at the rim (bites and all), 0 toward the middle of the top, which stays whole
  const outline = (th, edge = 1) => {
    const c = Math.cos(th), s = Math.sin(th);
    let r = Math.pow(Math.pow(Math.abs(c), pw) + Math.pow(Math.abs(s / b), pw), -1 / pw);
    r *= 1 + 0.11 * Math.sin(th * 2 + k1) * Math.sin(th * 3 + k2) + edge * (0.06 * Math.sin(th * 7 + k3) + 0.04 * Math.sin(th * 13 + k1) + 0.025 * Math.sin(th * 23 + k2));
    for (const [a, w, d] of bites) { let q = Math.abs(th - a); if (q > Math.PI) q = 6.283 - q; r *= 1 - edge * d * Math.exp(-(q * q) / (w * w)); }
    return r;
  };
  const face = (th) => (round ? 0.3 + 0.2 * Math.sin(th * 2 + k2) : smoothstep(-0.25, 0.8, -Math.sin(th)));
  const topY = (x, z) => {
    const wob = 0.86 + 0.3 * fbm2(x * 2.3 + k1, z * 2.3 + k2, 3);
    if (round) return (0.62 + 0.38 * smoothstep(1.0, 0.3, Math.hypot(x, z / b))) * wob;
    return (0.1 + 0.9 * smoothstep(0.95, -0.7, z / b)) * (1 - 0.4 * Math.pow(Math.abs(x), 3)) * wob;
  };
  const pos = [], rk = [], idx = [];
  pos.push(0, topY(0, 0), 0); rk.push(1, 0);
  const sandOn = (y) => 1 - smoothstep(0.12, 0.36, y);
  const RINGS = 8;
  for (let i = 0; i < N; i++) {
    const th = (i / N) * Math.PI * 2, c = Math.cos(th), s = Math.sin(th), R = outline(th), f = face(th);
    const yl = topY(c * R, s * R);
    const lip = (0.2 + 0.1 * rnd()) * yl + 0.03;
    // [radius as a fraction of the outline, height, occlusion, sand]
    const rings = [
      [0.38, null, 1, null], [0.72, null, 1, null], [0.93, null, 1, null],
      [1.0, yl - 0.02, 0.94, sandOn(yl)],
      [1.0 - 0.03 * f, yl - lip, round ? 0.7 : 0.55, 0],
      [1.0 - (0.06 + 0.2 * f), yl * 0.42, round ? 0.62 : 0.3 + 0.4 * (1 - f), 0.15],
      [1.0 - (0.03 + 0.07 * f), 0.03, round ? 0.7 : 0.5, 1],
      [0.98, -skirt, 0.5, 1],
    ];
    rings.forEach(([t, y, ao, sd], k) => {
      const jit = 1 + (rnd() - 0.5) * (k >= 4 && k < 7 ? 0.12 : k === 3 ? 0.05 : 0.04);
      const Rk = k === 0 ? outline(th, 0) : k === 1 ? outline(th, 0.35) : k === 2 ? outline(th, 0.8) : R;
      const x = c * Rk * t * jit, z = s * Rk * t * jit;
      const yy = y === null ? topY(x, z) + (rnd() - 0.5) * 0.05 : y + (k === 5 ? (rnd() - 0.5) * 0.14 * yl : k === 4 ? (rnd() - 0.5) * 0.06 * yl : 0);
      pos.push(x, yy, z);
      rk.push(ao, sd === null ? sandOn(yy) * 0.8 : sd);
    });
  }
  const v = (i, k) => 1 + ((i + N) % N) * RINGS + k;
  for (let i = 0; i < N; i++) {
    idx.push(0, v(i + 1, 0), v(i, 0));
    for (let k = 0; k < RINGS - 1; k++) idx.push(v(i, k), v(i + 1, k), v(i, k + 1), v(i + 1, k), v(i + 1, k + 1), v(i, k + 1));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aRk', new THREE.Float32BufferAttribute(rk, 2));
  g.setIndex(idx);
  return faceOut(g);
}

// The same slab from farther off: every second corner and three of its rings, each where it was, so nothing moves
// when the two trade places. (With one corner in three the small islands were neat hexagons; this costs the same)
function slabFar(g) {
  const RINGS = 8, keep = [3, 5, 7], P = g.attributes.position.array, K = g.attributes.aRk.array, N = (P.length / 3 - 1) / RINGS, n = Math.round(N / 2), pos = [P[0], P[1], P[2]], rk = [K[0], K[1]], idx = [];
  for (let i = 0; i < n; i++) for (const k of keep) { const v = 1 + Math.floor((i * N) / n) * RINGS + k; pos.push(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]); rk.push(K[v * 2], K[v * 2 + 1]); }
  const v = (i, k) => 1 + (i % n) * keep.length + k;
  for (let i = 0; i < n; i++) { idx.push(0, v(i + 1, 0), v(i, 0)); for (let k = 0; k < keep.length - 1; k++) idx.push(v(i, k), v(i + 1, k), v(i, k + 1), v(i + 1, k), v(i + 1, k + 1), v(i, k + 1)); }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); out.setAttribute('aRk', new THREE.Float32BufferAttribute(rk, 2)); out.setIndex(idx);
  return faceOut(out);
}

// A swim-through, in real units: a block of ledge with a hole through it, 7 across and 4 high inside,
// its legs sunk in the sand. The hole runs along z.
const ARCH = { a: 3.6, h: 4.1, A: 7.6, H: 5.7 };
function archPoint(phi, w, out) {
  const cl = clamp(phi, 0, Math.PI), below = phi < 0 ? phi : phi > Math.PI ? Math.PI - phi : 0;
  const c = Math.cos(cl), s = Math.sin(cl), e = 2 / 3;
  // inner outline (the hole) and outer outline (flat-topped) in the plane of the arch
  const ix = -ARCH.a * c, iy = ARCH.h * s + below * 6;
  const ox = -ARCH.A * Math.sign(c) * Math.pow(Math.abs(c), e), oy = ARCH.H * Math.pow(s, e) + below * 6;
  out.x = lerp(ix, ox, w); out.y = lerp(iy, oy, w);
  out.dx = ox - ix; out.dy = oy - iy;
  return out;
}
function archGeo(seed) {
  const rnd = mulberry32(seed);
  const S = 40, K = 12, pos = [], rk = [], idx = [], k1 = rnd() * 20, k2 = rnd() * 20, pt = {};
  for (let i = 0; i <= S; i++) {
    const phi = lerp(-0.3, Math.PI + 0.3, i / S), crown = Math.sin(clamp(phi, 0, Math.PI));
    const depth = lerp(2.6, 1.9, crown);
    for (let j = 0; j < K; j++) {
      const ang = (j / K) * Math.PI * 2, u = Math.cos(ang), v = Math.sin(ang);
      const w = 0.5 + 0.5 * Math.sign(u) * Math.pow(Math.abs(u), 0.55);
      archPoint(phi, w, pt);
      let x = pt.x, y = pt.y, z = depth * Math.sign(v) * Math.pow(Math.abs(v), 0.55);
      // broken, pitted rock rather than a smooth tube
      const dl = Math.hypot(pt.dx, pt.dy) || 1, push = 0.75 * fbm2(x * 0.42 + z * 0.3 + k1, y * 0.42 - z * 0.27 + k2, 3) + 0.22 * (rnd() - 0.5);
      x += (pt.dx / dl) * push * (2 * w - 1); y += (pt.dy / dl) * push * (2 * w - 1) * (y > 0.5 ? 1 : 0);
      z += Math.sign(v) * Math.abs(v) * push * 0.8;
      pos.push(x, y, z);
      rk.push(w > 0.5 ? 1 : lerp(0.78, 0.42, crown), y < 0.7 ? 1 : w > 0.85 ? 0.3 * crown : 0);
    }
  }
  for (let i = 0; i < S; i++) for (let j = 0; j < K; j++) {
    const a = i * K + j, b = i * K + ((j + 1) % K), c = a + K, d = b + K;
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aRk', new THREE.Float32BufferAttribute(rk, 2));
  g.setIndex(idx);
  return faceOut(g);
}

// ---------------------------------------------------------------- the drawn seabed
// groundHeight is the ideal surface; what is drawn is a mesh with cells up to four units wide, and between
// its vertices the two differ by enough to float a sponge. Read the heights off the meshes themselves.
// Height on one of the seabed's meshes (each cell is two triangles, split along the b-d diagonal).
function gridHeight(g, x, z) {
  const fx = (x - g.x0) / g.dx, fz = (z - g.z0) / g.dz;
  const ix = Math.max(0, Math.min(g.nx - 1, Math.floor(fx))), iz = Math.max(0, Math.min(g.nz - 1, Math.floor(fz))), u = fx - ix, v = fz - iz, w = g.nx + 1;
  const ha = g.a[(iz * w + ix) * 3 + 1], hb = g.a[((iz + 1) * w + ix) * 3 + 1], hc = g.a[((iz + 1) * w + ix + 1) * 3 + 1], hd = g.a[(iz * w + ix + 1) * 3 + 1];
  return u + v <= 1 ? ha + u * (hd - ha) + v * (hb - ha) : hc + (1 - u) * (hb - hc) + (1 - v) * (hd - hc);
}
function makeSurface(terrain) {
  const grids = [];
  if (terrain && terrain.group) for (const m of terrain.group.children) {
    const g = m.geometry, p = g && g.parameters;
    if (!m.isMesh || !m.frustumCulled || !p || !p.widthSegments) continue;
    const a = g.attributes.position.array, nx = p.widthSegments, nz = p.heightSegments;
    const x0 = a[0], z0 = a[2], x1 = a[nx * 3], z1 = a[nz * (nx + 1) * 3 + 2];
    if (!(x1 - x0 > 1 && z1 - z0 > 1)) continue;
    grids.push({ a, nx, nz, x0, z0, x1, z1, dx: (x1 - x0) / nx, dz: (z1 - z0) / nz });
  }
  // coarsest first
  grids.sort((p, q) => q.dx - p.dx);
  const fn = grids.length ? (x, z) => {
    let best = -1e9;
    for (const g of grids) {
      if (x < g.x0 || x > g.x1 || z < g.z0 || z > g.z1) continue;
      const h = gridHeight(g, x, z);
      if (h > best) best = h;
    }
    return best > -1e8 ? best : groundHeight(x, z);
  } : (x, z) => groundHeight(x, z);
  fn.grids = grids;
  return fn;
}

// ---------------------------------------------------------------- what lives where
// Colors are instance tints over the kit's own pigments, clear but not loud, as they look through ten meters
// of green water. The places
// (reef-places.js) carry the strong colors.
const PAL = {
  fan: ['#e0707e', '#e8b04a', '#b83a48', '#b494d0', '#d86aa0', '#ecd8a8'].map(lin),
  whipA: ['#e0c49a', '#c9a27a', '#d6b070', '#b8a0aa', '#dccb9c'].map(lin),
  whipB: ['#dcc8e4', '#e08ab0', '#ecc890', '#d8a878'].map(lin),
  plume: ['#f0e0e8', '#fae6c2', '#e0d6d8', '#e6e2c8'].map(lin),
  barrel: ['#d0a48c', '#b89078', '#c49a86', '#a8887e'].map(lin),
  tube: ['#e6cc70', '#d0b45c', '#e0c884', '#d8a850'].map(lin),
  vase: ['#e8809c', '#f0a060', '#a8cce0', '#ccdc80'].map(lin),
  rope: ['#e88060', '#dc5a50', '#e8984c', '#d07aa4'].map(lin),
  encr: ['#e09850', '#cc7c48', '#d4a050', '#b8606a'].map(lin),
  anem: ['#d6c2b0', '#c9b0a6', '#bfb49a'].map(lin),
  worm: ['#e0c9a0', '#d0a890', '#c2b6c8', '#d8d0b0'].map(lin),
  pale: ['#d9d6cc', '#c8cbd0', '#d0c8b8'].map(lin),
  grass: ['#a9c46c', '#96b25e', '#b3be68', '#88a85e', '#bcb670'].map(lin),
  grassOld: ['#b0aa70', '#a09a62', '#b8b080'].map(lin),
  alga: ['#9fb86a', '#8caa62', '#aab86e'].map(lin),
  algaRed: ['#b08a72', '#9c7a6a', '#a89078'].map(lin),
  animal: ['#d8d0c4', '#c8c0b4', '#e0d6c8'].map(lin),
  urchin: ['#8a8a92', '#7c7c88'].map(lin),
  // living tissue over the scanned coral skeletons
  brain: ['#8a9a48', '#7c8c44', '#a88a48', '#8f9650'].map(lin),
  maze: ['#b88a68', '#a89058', '#a87884'].map(lin),
  lettuce: ['#94984a', '#a07468', '#a88c50'].map(lin),
  star: ['#b0783e', '#86985a', '#a88c50'].map(lin),
  pencil: ['#bca654', '#a4a45c'].map(lin),
  fire: ['#c09c48', '#c8a050', '#b08c44'].map(lin),
  horn: ['#c49c58', '#b89458', '#c8a05c'].map(lin),
};
// kit mesh: scale min and max (times true size), footprint radius in meters, how far it is drawn, lean with the rock, palette
const SOFT = {
  sea_fan_purple: { s: [0.8, 1.6], rad: 0.3, fade: 66, lean: 0.2, pal: PAL.fan, sat: 3 },
  sea_whip_a: { s: [0.9, 1.9], rad: 0.2, fade: 60, lean: 0.35, pal: PAL.whipA, sat: 3 },
  sea_whip_b: { s: [0.9, 1.6], rad: 0.14, fade: 56, lean: 0.35, pal: PAL.whipB, sat: 3 },
  sea_plume: { s: [1.0, 2.3], rad: 0.24, fade: 66, lean: 0.3, pal: PAL.plume, sat: 0 },
  sponge_barrel: { s: [0.5, 1.25], rad: 0.42, fade: 88, lean: 0.5, pal: PAL.barrel },
  sponge_tube_yellow: { s: [0.8, 1.7], rad: 0.2, fade: 60, lean: 0.6, pal: PAL.tube, sat: 3 },
  sponge_vase_azure: { s: [0.8, 1.6], rad: 0.16, fade: 54, lean: 0.6, pal: PAL.vase, sat: 3 },
  sponge_rope_red: { s: [0.8, 1.7], rad: 0.22, fade: 56, lean: 0.4, pal: PAL.rope, sat: 3 },
  sponge_encrusting_orange: { s: [0.7, 1.6], rad: 0.2, fade: 46, lean: 1, pal: PAL.encr, minUp: 0.8, sat: 3 },
  anemone_giant: { s: [0.8, 1.3], rad: 0.17, fade: 24, lean: 0.8, pal: PAL.anem },
  worms_tree: { s: [1.0, 1.6], rad: 0.07, fade: 12, lean: 1, pal: PAL.worm },
  worms_duster: { s: [0.9, 1.4], rad: 0.1, fade: 14, lean: 0.7, pal: PAL.worm },
  tunicate_cluster: { s: [1.0, 2.0], rad: 0.06, fade: 13, lean: 1, pal: PAL.pale },
};
// what a formation carries most of (weights), by its character
const MIX = {
  mixed: { sea_whip_a: 3, sea_whip_b: 2, sea_plume: 2.5, sea_fan_purple: 1.3, sponge_rope_red: 1, sponge_tube_yellow: 1, sponge_vase_azure: 0.4, sponge_barrel: 0.3, sponge_encrusting_orange: 1.5 },
  whips: { sea_whip_a: 6, sea_whip_b: 3.5, sea_plume: 1.2, sea_fan_purple: 0.8, sponge_rope_red: 0.7, sponge_encrusting_orange: 1.2, sponge_tube_yellow: 0.5 },
  plumes: { sea_plume: 7, sea_whip_a: 1.5, sea_whip_b: 1, sea_fan_purple: 1.4, sponge_encrusting_orange: 0.8, sponge_vase_azure: 0.2 },
  sponges: { sponge_barrel: 1.7, sponge_vase_azure: 0.9, sponge_tube_yellow: 2.8, sponge_rope_red: 2.8, sponge_encrusting_orange: 2.4, sea_whip_a: 0.9, sea_plume: 0.5 },
  fans: { sea_fan_purple: 3.2, sea_whip_b: 2.2, sea_plume: 1.8, sea_whip_a: 1.6, sponge_rope_red: 0.7, sponge_encrusting_orange: 1, sponge_vase_azure: 0.2 },
  bare: { sea_whip_a: 2.2, sea_whip_b: 1, sponge_rope_red: 1.2, sponge_encrusting_orange: 1.6, sponge_tube_yellow: 0.6, sea_plume: 0.4, sponge_barrel: 0.25 },
  wall: { sponge_rope_red: 2, sponge_tube_yellow: 1.4, sponge_encrusting_orange: 2, sea_whip_a: 1.2, sponge_vase_azure: 0.4, sea_whip_b: 0.6 },
};
// stony corals: how big a colony grows (longest side, meters), and its tissue colors. The scans are museum
// pieces a hand across; real colonies are several times that.
const CORAL = {
  coral_brain: { size: [0.3, 0.95], pal: PAL.brain, sink: 0.3 },
  coral_brain_b: { size: [0.25, 0.7], pal: PAL.brain, sink: 0.3 },
  coral_maze: { size: [0.35, 0.85], pal: PAL.maze, sink: 0.2 },
  coral_lettuce: { size: [0.22, 0.5], pal: PAL.lettuce, sink: 0.12 },
  coral_star: { size: [0.3, 0.75], pal: PAL.star, sink: 0.3 },
  coral_pencil: { size: [0.18, 0.4], pal: PAL.pencil, sink: 0.12, tall: true },
  coral_fire: { size: [0.3, 0.6], pal: PAL.fire, sink: 0.1 },
  coral_elkhorn: { size: [0.6, 1.1], pal: PAL.horn, sink: 0.08, shallow: true },
  coral_staghorn: { size: [0.45, 0.9], pal: PAL.horn, sink: 0.1, shallow: true },
};
const CORAL_SETS = [['coral_brain', 'coral_star'], ['coral_maze', 'coral_lettuce'], ['coral_brain_b', 'coral_fire'], ['coral_star', 'coral_pencil'], ['coral_brain', 'coral_maze'], ['coral_lettuce', 'coral_brain_b']];

// A winding channel of clear sand through the grass, from the bar to the first fans: the way a hatchling takes on her first
// swim, open enough that she sees where it goes. 0 in the channel, 1 out in the bed.
export const channelX = (z) => 0.4 + 1.5 * Math.sin((z + 37) * 0.15);
const channelAt = (x, z) => smoothstep(1.0, 2.5 + 0.5 * Math.sin(x * 0.9 + z * 0.7), Math.abs(x - channelX(z) + 0.35 * Math.sin(z * 0.9)));
// Where seagrass grows: big soft-edged beds between about 1.5 and 7 deep, cut by bare sand channels.
export function meadowAt(x, z) {
  // (grass starts seaward of the bar: nothing roots where the surf turns the sand over)
  const band = smoothstep(-37, -45, z) * smoothstep(-86, -76, z);
  if (band <= 0) return 0;
  const beds = smoothstep(-0.12, 0.2, fbm2(x * 0.019 + 4.2, z * 0.027 - 1.7, 3) + 0.05);
  const channel = smoothstep(0.86, 0.74, ridged2(x * 0.016 + 9.0, z * 0.021 + 2.0, 2));
  // the bar where the swell breaks stays bare
  const bar = 1 - 0.85 * Math.exp(-Math.pow((z + 32 + 4 * Math.sin(x * 0.05)) / 4.5, 2));
  return band * beds * channel * bar * (1 - fansAt(x, z)) * channelAt(x, z);
}

export function createReef(scene) {
  const group = new THREE.Group();
  group.name = 'reef';
  scene.add(group);
  const streams = [], skins = [];
  let grid = null, near = null, carpet = null;

  const reef = {
    group, streams,
    solids: [], // { x, y, z, r, tag }: the big rock as spheres, for whoever keeps the turtle out of it
    places: {}, // named spots: { x, y, z }
    ready: false,
    camera: null, turtles: null, dim: 0,
    // what the reef is drawing right now (shadow passes not counted)
    stats() {
      let calls = 0, tris = 0, inst = 0;
      for (const s of streams) if (s.mesh && s.mesh.visible) { calls++; tris += s.drawn * s.tris; inst += s.drawn; }
      for (const k of skins) if (k.mesh.visible) { calls++; tris += k.tris; }
      if (carpet && carpet.visible) { calls++; tris += carpet.geometry.index.count / 3; }
      return { calls, tris, inst };
    },
    update(camPos, range) {
      if (!reef.ready) return;
      grid.update(camPos, reef.camera, Math.min(range, 130));
      near.update(camPos, reef.camera, Math.min(range, 36));
      const fog = group.parent && group.parent.fog, clear = fog && fog.density ? Math.max(50, 1.75 / fog.density) : 1e9;
      for (const s of streams) s.update(range, clear);
      const T = REEF_U.uTurtle.value, ps = reef.turtles;
      for (let i = 0; i < 2; i++) {
        const p = ps && ps[i];
        if (p && p.pos && p.visible !== false) T[i].set(p.pos.x, p.pos.y, p.pos.z, 1.2 + (p.size || 1) * 1.7); else T[i].w = 0;
      }
      const far = Math.min(range, 100);
      for (const k of skins) k.mesh.visible = Math.hypot(Math.max(0, k.x0 - camPos.x, camPos.x - k.x1), Math.max(0, k.z0 - camPos.z, camPos.z - k.z1)) < far;
      REEF_U.uTrue.value = (0.06 + 0.94 * U.uDay.value) * (1 - 0.8 * reef.dim) * (1 - 0.75 * smoothstep(-26, -60, camPos.y));
      if (carpet) carpet.visible = camPos.z > -210 && camPos.z < 140;
    },
    // The hollow on the way home: the last light goes there as she comes near, and what lives in it begins to glow.
    // Returns how dark it is round the lens (see gloom in atmosphere.js). Elsewhere it glows by itself after dark
    dusk(camPos, evening) {
      const P = reef.places.glow, G = REEF_U.uGlow.value;
      if (!P) return 0;
      const near = evening ? 1 - smoothstep(15, 50, Math.hypot(camPos.x - P.x, camPos.z - P.z)) : 0;
      G.set(P.x, P.z, P.r, Math.max(near, 1 - smoothstep(0.1, 0.55, U.uDay.value)));
      reef.dim = near;
      return near * 0.62;
    },
    // tier: a quality tier (see quality.js); seed: the world seed; ctx: { terrain, camera, players, renderer }
    async load(tier, seed = 1, ctx = {}) {
      const kit = await loadReefKit(tier, ctx.renderer);
      reef.kit = kit; // [today] the garden plants its cuttings from the same kit (src/today/garden.js)
      reef.camera = ctx.camera || null;
      reef.turtles = ctx.players || null;
      const t0 = performance.now();
      build(kit, tier, seed, ctx);
      reef.buildMs = Math.round(performance.now() - t0);
      reef.ready = true;
      if (reef.onBuilt) reef.onBuilt(); // (solids.js: what is drawn is solid)
      return true;
    },
  };

  function build(kit, tier, seed, ctx) {
    const frac = tier.id === 'high' ? 1 : tier.id === 'medium' ? 0.6 : 0.3;
    const rangeK = tier.id === 'high' ? 1 : tier.id === 'medium' ? 0.88 : 0.7;
    const surf = makeSurface(ctx.terrain);
    grid = new CellGrid(-232, -1400, 232, 0, 22, surf);
    near = new CellGrid(-232, -760, 232, 0, 3, surf);
    const LOD = lodOf(tier);
    const cards = !!kit.mat.card;

    const S = {};
    const stream = (name, geo, mat, opts) => { const s = new Stream(name, geo, mat, opts); S[name] = s; streams.push(s); return s; };
    // ghost: rock that is counted (so everything laid out after it stays where it was) but not there
    let ghost = false;
    const put = (st, x, y, z, yaw, sx, sy, sz, tint, fade, tx = 0, tz = 0, nrm = null) => {
      if (ghost) return;
      _q.setFromEuler(_e.set(tx, yaw, tz, 'YXZ'));
      if (nrm) _q.premultiply(_q2.setFromUnitVectors(UP, nrm));
      _m.compose(_p.set(x, y, z), _q, _s.set(sx, sy, sz));
      st.add(_m, tint[0], tint[1], tint[2], fade);
    };
    const shade = (c, k) => [Math.min(c[0] * k, 1.45), c[1] * k, c[2] * k];
    // a modeled thing near, its three pictures far (or, with no pictures, the model all the way out)
    // near: 1 for things whose model only matters very close (grass), which hand over at half the distance
    const FL = fanLod(tier);
    const twin = (name, geo, mat, far, near = 0) => {
      if (cards) stream(name, geo, mat, { range: FANS.includes(name) ? FL + 3 : LOD * (near ? 0.5 : 1) + 3, mode: 'hi' });
      else stream(name, geo, mat, { range: far });
    };
    // sat: how much pigment it keeps (see reefSat in reefkit.js)
    // (and where anything tall grows, for fish that would rather feed beside a coral than inside it)
    const grown = new Map();
    reef.grownAt = (x, z, r) => {
      for (let i = Math.floor(x / 3) - 1; i <= Math.floor(x / 3) + 1; i++) for (let j = Math.floor(z / 3) - 1; j <= Math.floor(z / 3) + 1; j++) { const c = grown.get(i * 4096 + j); if (c) for (let k = 0; k < c.length; k += 3) if ((c[k] - x) ** 2 + (c[k + 1] - z) ** 2 < (c[k + 2] + r) ** 2) return true; }
      return false;
    };
    // (thin, plain things that stand about in crowds: a picture does for them from a few lengths on)
    const THIN = new Set(['sea_whip_a', 'sea_whip_b', 'algae_sand']);
    // no two fans grow through each other: one that would is turned, or stays smaller, or does not grow (seen from above each is a line)
    const lines = new Map(), LINE = 4;
    const fanRoom = (x, y, z, yaw, s, w) => {
      const ci = Math.floor(x / LINE), cj = Math.floor(z / LINE);
      for (const k of [1, 0.8, 0.62]) for (const turn of [0, 0.35, -0.35, 0.7, -0.7, 1.1, -1.1]) {
        const h = w * 0.5 * s * k, dx = Math.cos(yaw + turn) * h, dz = -Math.sin(yaw + turn) * h; let ok = true;
        for (let i = ci - 1; ok && i <= ci + 1; i++) for (let j = cj - 1; ok && j <= cj + 1; j++) for (const l of lines.get(i * 4096 + j) || []) {
          if (Math.abs(l[4] - y) > 0.6 * Math.max(s * k, l[5])) continue;
          // (two segments, and a hand's width of water between them)
          const ex = l[0] - x, ez = l[1] - z, den = dx * l[3] - dz * l[2];
          const near = Math.hypot(ex, ez) < 0.34 * Math.min(h, Math.hypot(l[2], l[3]));
          if (near) { ok = false; break; }
          if (Math.abs(den) < 1e-4) continue;
          const a = (ex * l[3] - ez * l[2]) / den, b = (ex * dz - ez * dx) / den;
          if (Math.abs(a) < 1.06 && Math.abs(b) < 1.06) { ok = false; break; }
        }
        if (ok) { const key = ci * 4096 + cj; if (!lines.has(key)) lines.set(key, []); lines.get(key).push([x, z, dx, dz, y, s * k]); return [yaw + turn, k]; }
      }
      return null;
    };
    const putTwin = (kind, x, y, z, yaw, sx, sy, sz, tint, fade, nrm, sat = 0, near = 0) => {
      // (the kit's fan is only its name here: two kinds grow, told apart by where they stand, and at a hundred triangles they stay models)
      if (kind === 'sea_fan_purple') { kind = FANS[Math.abs(Math.floor(x * 7.3) + Math.floor(z * 5.1)) % 2]; near = 0;
        if (!ghost && (!nrm || nrm.y > 0.5)) { const q = fanRoom(x, y, z, yaw, sx, kind === FANS[0] ? 0.6 : 0.5); if (!q) return; yaw = q[0]; sx *= q[1]; sy *= q[1]; sz *= q[1]; }
      }
      const bb = !ghost && (!near || THIN.has(kind)) && kit.geo[kind] && (kit.geo[kind].boundingBox || (kit.geo[kind].computeBoundingBox(), kit.geo[kind].boundingBox));
      if (bb && bb.max.y * sy > 0.45) { const key = Math.floor(x / 3) * 4096 + Math.floor(z / 3), c = grown.get(key) || (grown.set(key, []), grown.get(key)); c.push(x, z, Math.max(bb.max.x * sx, bb.max.z * sz) * 0.75); }
      put(S[kind], x, y, z, yaw, sx, sy, sz, [tint[0], tint[1] + 4 * sat, tint[2]], cards ? (FANS.includes(kind) ? FL : LOD * (near ? 0.5 : 1)) + 3 : fade, 0, 0, nrm);
      const c = kit.card[kind];
      // (on the side of the pinnacle they stand out sideways, and flat pictures cut by the rock were scraps of colored paper: there every sponge is round)
      const lump = nrm && nrm.y < 0.93 && LUMP[kind], w = lump ? lump[1] : 1;
      if (c) put(S[lump ? lump[0] : ROUND[kind] || 'card'], x, y, z, yaw, c.box.w * sx * w, c.box.h * sy * (lump ? lump[2] : 1), c.box.d * sz * w, [tint[0] + 4 * (near + 2 * sat), tint[1] + 4 * c.sway, tint[2] + 4 * c.id], fade, 0, 0, nrm);
    };

    // ------------------------------------------------------------ rock
    const SKIRT = [0.9, 1.5, 1.6];
    const slabs = [slabGeo(seed + 11, { skirt: SKIRT[0], n: 36 }), slabGeo(seed + 37, { round: true, b: 0.85, pw: 2.1, skirt: SKIRT[1], n: 36 }),
      slabGeo(seed + 71, { round: true, b: 0.85, pw: 2.0, skirt: SKIRT[2], n: 22 })]; // (the last: the low islands along her way, many and small)
    const slabTop = slabs.map((g) => bakeTop(g, 44));
    const arch = archGeo(seed + 51), archTop = bakeTop(arch, 56);
    // (the flat ones of the ledges stay as they are: few, and each kind more is a draw)
    const RL = rockLod(tier);
    slabs.forEach((g, i) => { stream('slab' + i, g, kit.mat.rock, i ? { range: RL + 3, mode: 'hi', pick: true } : { range: 130, pick: true }); if (i) stream('slabFar' + i, slabFar(g), kit.mat.rock, { range: 130, mode: 'lo', pick: true, from: RL }); });
    stream('arch', arch, kit.mat.rock, { range: 130 });
    const ROCKS = ['rock_a', 'rock_c'];
    for (const n of ROCKS) stream(n, kit.geo[n], kit.mat.rock, { range: 120, pick: true });
    stream('rubble', kit.geo.rubble, kit.mat.rock, { range: 48 });

    // every rock that life may stand on, findable by place
    const RC = 14, rHash = new Map(), slabRecs = [];
    const rockRec = (top, x, y, z, yaw, sx, sy, sz) => {
      const ex = Math.max(Math.abs(top.x0), Math.abs(top.x0 + top.dx * (top.N - 1))), ez = Math.max(Math.abs(top.z0), Math.abs(top.z0 + top.dz * (top.N - 1)));
      const rec = { top, x, y, z, c: Math.cos(yaw), s: Math.sin(yaw), sx, sy, sz, ex: ex * sx, ez: ez * sz, r: Math.hypot(ex * sx, ez * sz), area: ex * sx * ez * sz * 3.2 };
      if (ghost) { rec.ghost = true; return rec; }
      for (let i = Math.floor((x - rec.r) / RC); i <= Math.floor((x + rec.r) / RC); i++) for (let j = Math.floor((z - rec.r) / RC); j <= Math.floor((z + rec.r) / RC); j++) {
        const k = i * 4096 + j;
        if (!rHash.has(k)) rHash.set(k, []);
        rHash.get(k).push(rec);
      }
      return rec;
    };
    const rockY = (x, z) => {
      const list = rHash.get(Math.floor(x / RC) * 4096 + Math.floor(z / RC));
      let best = -1e9;
      if (list) for (const r of list) {
        const dx = x - r.x, dz = z - r.z;
        if (dx * dx + dz * dz > r.r * r.r) continue;
        const h = topAt(r.top, (dx * r.c - dz * r.s) / r.sx, (dx * r.s + dz * r.c) / r.sz);
        if (h > -1e8 && r.y + h * r.sy > best) best = r.y + h * r.sy;
      }
      return best;
    };
    // the highest thing at a point, and whether that is rock
    const th = { rock: false, y: 0 };
    const topH = (x, z) => { const g = surf(x, z), r = rockY(x, z); th.rock = r > g + 0.1; return (th.y = Math.max(g, r)); };
    const topN = (x, z, out, e = 0.22) => out.set(topH(x - e, z) - topH(x + e, z), 2 * e, topH(x, z - e) - topH(x, z + e)).normalize();
    const clearOfSite = (x, z, lim = 0.3) => siteMask(x, z) <= lim;
    const nearWreck = (x, z, pad) => Math.hypot(x - WRECK_SITE.x, z - WRECK_SITE.z) < WRECK_SITE.r + pad;
    // (the trench walls are ours to dress; the basin around the wreck is not)
    const okSite = (F, x, z) => (F.zone === 'trench' ? !nearWreck(x, z, 12) : siteMask(x, z) <= 0.3);

    const TINT = {
      reef: (r) => shade([1.0, 0.96, 0.87], 0.84 + 0.24 * r()),
      way: (r) => { const q = shade([1.02, 0.96, 0.86], 0.9 + 0.24 * r()); q[1] += 8; return q; }, // (+ 4 a quarter: crusted over)
      kelp: (r) => shade([0.8, 0.82, 0.74], 0.85 + 0.25 * r()),
      kelpDark: (r) => { const k = 0.85 + 0.25 * r(); return [2 + 2.6 * k, 2.6 * k, 2.4 * k]; }, // r + 2: the dark offshore stone
      trench: (r) => shade([0.7, 0.7, 0.64], 0.85 + 0.25 * r()),
      slope: () => [3.6, 1.65, 1.75],
      deep: () => [3.0, 1.05, 1.2],
    };
    const solid = (x, y, z, r, tag) => { if (r >= 1.5 && !ghost) reef.solids.push({ x, y, z, r, tag }); };

    // One slab: centered at (cx, cz), running along the unit direction (hx, hz), its scarp facing (px, pz).
    const slabAt = (F, variant, cx, cz, hx, hz, px, pz, L, D, H, tint, tag, spread = 1.9) => {
      const b = variant === 0 ? 0.6 : 0.85;
      const sx = L / 2, sz = D / 2 / b;
      // the axis pair (x along, -z toward the scarp) is right-handed only one way round
      const sgn = hz * px - hx * pz > 0 ? 1 : -1;
      const dx = hx * sgn, dz = hz * sgn, yaw = Math.atan2(-dz, dx);
      // its foot stands on the sand along the scarp; the skirt below must reach the lowest ground anywhere around it
      let foot = 0, lowest = 1e9, mean = 0;
      for (let k = -1; k <= 1; k++) foot += surf(cx + hx * k * sx * 0.6 + px * D * 0.45, cz + hz * k * sx * 0.6 + pz * D * 0.45) / 3;
      for (let k = 0; k < 10; k++) { const a = (k / 10) * 6.283, ox = Math.cos(a) * sx, oz = Math.sin(a) * D * 0.5, g = surf(cx + hx * ox - px * oz, cz + hz * ox - pz * oz); lowest = Math.min(lowest, g); mean += g / 10; }
      // (a round outcrop has no scarp side: it rides on the average ground around it)
      const y = Math.min(variant === 0 ? foot : mean, lowest + (SKIRT[variant] - 0.15) * H) - 0.04;
      // (its real edge is squarer than that ellipse. Where a corner would hang free over the sand of a slope the rock is made deeper, its top stays where it is
      // and everything that grows on it)
      let hang = 0;
      for (let k = 0; k < 24; k++) { const a = (k / 24) * 6.283, c = Math.cos(a), s = Math.sin(a), R = 1.1 * Math.pow(Math.pow(Math.abs(c), 2.4) + Math.pow(Math.abs(s / b), 2.4), -1 / 2.4), ox = c * R * sx, oz = s * R * sz; hang = Math.max(hang, y - SKIRT[variant] * H + 0.04 - surf(cx + hx * ox - px * oz, cz + hz * ox - pz * oz)); }
      const more = hang / (1 + SKIRT[variant]);
      put(S['slab' + variant], cx, y - more, cz, yaw, sx, H + more, sz, tint, variant ? RL + 3 : 990);
      if (variant) put(S['slabFar' + variant], cx, y - more, cz, yaw, sx, H + more, sz, tint, 990);
      const rec = rockRec(slabTop[variant], cx, y, cz, yaw, sx, H, sz);
      rec.H = H; rec.hx = hx; rec.hz = hz; rec.px = px; rec.pz = pz; rec.L = L; rec.D = D; rec.spread = spread;
      F.rocks.push(rec); if (!ghost) slabRecs.push(rec);
      F.area += rec.area;
      F.r = Math.max(F.r, Math.hypot(cx - F.x, cz - F.z) + rec.r);
      if (H >= 1.3) {
        const n = Math.max(1, Math.round(L / D)), rr = Math.max(D * 0.42, 1.5);
        for (let k = 0; k < n; k++) { const u = n > 1 ? (k / (n - 1) - 0.5) * (L - D * 0.8) : 0; solid(cx + hx * u, y + H * 0.9 - rr, cz + hz * u, rr, tag); }
      }
      return rec;
    };
    // A scanned boulder, as a block fallen from the scarp: flattened, bedded deep. Big ones stand upright
    // (yaw only) so life can be rooted on them.
    const boulder = (F, r, x, z, size, tint, tag, o = {}) => {
      const name = ROCKS[Math.floor(r() * ROCKS.length)], sz = kit.size[name];
      const s = size / Math.max(sz.x, sz.z), sq = o.squash ?? 0.5 + 0.35 * r(), h = sz.y * s * sq;
      const sink = o.sink ?? 0.4 + 0.15 * r(), yaw = r() * 6.283;
      // (not on top of a ledge: a block lies at its foot)
      if (!o.any && rockY(x, z) > surf(x, z) + 0.3) return null;
      const rr = size * 0.35;
      const y = Math.min(surf(x, z), surf(x + rr, z), surf(x - rr, z), surf(x, z + rr), surf(x, z - rr)) - h * sink;
      // (small ones are dropped sooner than the blocks that shape the skyline)
      put(S[name], x, y, z, yaw, s, s * sq, s, tint, o.fade ?? Math.min(118, 40 + size * 26));
      const rec = rockRec(kit.top[name], x, y, z, yaw, s, s * sq, s);
      // (a block of any size shows a little of the hard bottom it lies on)
      if (!o.any && size > 1.8) { rec.spread = 1.7; if (!ghost) slabRecs.push(rec); }
      if (F) { F.rocks.push(rec); F.area += rec.area * 0.6; F.r = Math.max(F.r, Math.hypot(x - F.x, z - F.z) + rec.r); }
      solid(x, y + h * 0.55, z, size * 0.36, tag);
      return rec;
    };
    const rubble = (r, x, z, size, tint) => {
      const u = r(), a = r() * 6.283, t1 = (r() - 0.5) * 1.2, t2 = (r() - 0.5) * 1.2, sq = 0.6 + 0.5 * r(), w = 0.7 + 0.6 * r(), far = 30 + 18 * r();
      if (u >= frac) return;
      const sz = kit.size.rubble, s = size / sz.z;
      put(S.rubble, x, surf(x, z) - sz.y * s * sq * 0.3, z, a, s * w, s * sq, s, tint, far * rangeK, t1 * 0.5, t2 * 0.5);
    };

    const forms = [];
    // a line that followed the seabed may have wandered off from where it was begun: keep its true middle and reach
    const recenter = (F) => {
      if (!F.rocks.length || F.name) return;
      let x = 0, z = 0;
      for (const q of F.rocks) { x += q.x / F.rocks.length; z += q.z / F.rocks.length; }
      F.x = x; F.z = z; F.r = 0;
      for (const q of F.rocks) F.r = Math.max(F.r, Math.hypot(q.x - x, q.z - z) + q.r);
    };
    const newForm = (x, z, o) => { const F = { x, z, r: 0, rocks: [], area: 0, taken: new Map(), feet: [], ...o }; forms.push(F); return F; };

    // A ledge: slabs strung along a meandering line that follows the lie of the seabed, scarp downhill,
    // broken here and there, with fallen blocks at its foot.
    const ledge = (r, o) => {
      const F = newForm(o.x, o.z, o);
      const tint = TINT[o.tint || 'reef'];
      let hx = Math.cos(o.head), hz = Math.sin(o.head), face = o.face ?? (r() < 0.5 ? 1 : -1);
      const meanL = (o.L[0] + o.L[1]) / 2;
      let px = o.x - hx * o.n * meanL * 0.41, pz = o.z - hz * o.n * meanL * 0.41;
      for (let i = 0; i < o.n; i++) {
        const e = 4, gx = (surf(px + e, pz) - surf(px - e, pz)) / (2 * e), gz = (surf(px, pz + e) - surf(px, pz - e)) / (2 * e), gl = Math.hypot(gx, gz);
        if (gl > 0.045 && (o.follow ?? 0.6) > 0) {
          let cx = -gz / gl, cz = gx / gl;
          if (cx * hx + cz * hz < 0) { cx = -cx; cz = -cz; }
          const k = (o.follow ?? 0.6) * clamp(gl / 0.15, 0, 1);
          hx = lerp(hx, cx, k); hz = lerp(hz, cz, k);
          const l = Math.hypot(hx, hz); hx /= l; hz /= l;
          // the scarp looks downhill
          face = hz * -gx - hx * -gz > 0 ? 1 : -1;
        }
        const wander = (r() - 0.5) * (o.wander ?? 0.5);
        const c = Math.cos(wander), s = Math.sin(wander);
        [hx, hz] = [hx * c - hz * s, hx * s + hz * c];
        const fx = hz * face, fz = -hx * face;
        const ends = o.n > 2 ? 0.62 + 0.38 * Math.sin(((i + 0.5) / o.n) * Math.PI) : 1;
        const L = lerp(o.L[0], o.L[1], r()), D = lerp(o.D[0], o.D[1], r()), H = lerp(o.H[0], o.H[1], r()) * ends;
        const side = (r() - 0.5) * 1.6, gap = r() < (o.gap ?? 0.16) && i > 0 && i < o.n - 1;
        const cx = px + hx * L * 0.5 + fx * side, cz = pz + hz * L * 0.5 + fz * side;
        px += hx * L * (0.72 + 0.2 * r()); pz += hz * L * (0.72 + 0.2 * r());
        if (o.skip && o.skip(cx, cz)) continue;
        ghost = !!(o.lane && o.lane(cx, cz));
        if (!clearOfSite(cx, cz, 0.05) || Math.abs(cx) > 205) continue;
        if (!gap) {
          slabAt(F, 0, cx, cz, hx, hz, fx, fz, L, D, H, tint(r), o.tag || 'reef', o.spread);
          // places under the lip, for whatever hides there
          for (let k = 0; k < 2; k++) { const u = (r() - 0.5) * 1.1; F.feet.push({ x: cx + hx * u * L * 0.5 + fx * D * 0.43, z: cz + hz * u * L * 0.5 + fz * D * 0.43, fx, fz, H }); }
        }
        // blocks that broke off the scarp, and smaller rubble around them
        const nb = (gap ? 2 : 0) + Math.floor(r() * 2.2);
        for (let k = 0; k < nb; k++) {
          const u = (r() - 0.5) * L, d = D * 0.5 + (gap ? -1.5 : 0.8) + r() * 3, size = 1.2 + r() * r() * 3;
          boulder(size > 2 ? F : null, r, cx + hx * u + fx * d, cz + hz * u + fz * d, size, tint(r), o.tag || 'reef');
        }
        const nr = 3 + Math.floor(r() * 6);
        for (let k = 0; k < nr; k++) { const u = (r() - 0.5) * L * 1.2, d = D * 0.5 + r() * r() * 5; rubble(r, cx + hx * u + fx * d, cz + hz * u + fz * d, 0.3 + r() * 0.7, tint(r)); }
        ghost = false;
      }
      recenter(F);
      return F;
    };
    // Hard bottom: a patch of low outcrops with their edges just proud of the sand.
    const plateau = (r, o) => {
      const F = newForm(o.x, o.z, o);
      const tint = TINT[o.tint || 'reef'];
      for (let i = 0; i < o.n; i++) {
        const a = r() * 6.283, d = Math.sqrt(r()) * o.R, cx = o.x + Math.cos(a) * d, cz = o.z + Math.sin(a) * d * 0.75;
        const yaw = r() * 6.283, L = lerp(o.L[0], o.L[1], r()), D = L * (0.6 + 0.3 * r()), H = lerp(o.H[0], o.H[1], r());
        const edge = r() < (o.edge ?? 0.25);
        if (!clearOfSite(cx, cz, 0.05) || Math.abs(cx) > 205) continue;
        const hx = Math.cos(yaw), hz = Math.sin(yaw);
        slabAt(F, edge ? 0 : 1, cx, cz, hx, hz, hz, -hx, L, D, edge ? H * 2.2 : H, tint(r), o.tag || 'reef', o.spread ?? 2.5);
        const nr = 2 + Math.floor(r() * 4);
        for (let k = 0; k < nr; k++) { const b = r() * 6.283, q = L * 0.5 + r() * 2.5; rubble(r, cx + Math.cos(b) * q, cz + Math.sin(b) * q * 0.8, 0.3 + r() * 0.6, tint(r)); }
        if (r() < 0.25) boulder(F, r, cx + (r() - 0.5) * L * 1.6, cz + (r() - 0.5) * D * 1.6, 1.4 + r() * 1.8, tint(r), o.tag || 'reef');
      }
      return F;
    };

    // ---- the reef zone: landmarks first (fixed places a player learns), then the mosaic around them
    const rL = mulberry32(seed * 3 + 101);
    const first = ledge(rL, { x: 4, z: -113, head: 0.06, n: 8, L: [6.5, 10], D: [5.5, 8], H: [1.9, 2.8], follow: 0, face: -1, wander: 0.35, gap: 0.1, mix: 'mixed', dens: 1.4, corals: ['coral_brain', 'coral_star'], horn: 'coral_staghorn', name: 'firstLedge', lane: (x) => Math.abs(x - LANE.x) < LANE.half + 1.4 });
    // the arch: a tall ledge with a gap in it, bridged
    const AX = -46, AZ = -238;
    const archWall = ledge(rL, { x: AX, z: AZ, head: 0, n: 8, L: [7.5, 10], D: [7, 9.5], H: [3.6, 4.6], follow: 0, face: -1, wander: 0.1, gap: 0, mix: 'fans', dens: 1.6, corals: ['coral_maze', 'coral_brain'], name: 'arch', skip: (x) => Math.abs(x - AX) < ARCH.A + 2.6 });
    {
      const y = Math.min(surf(AX - 5.5, AZ), surf(AX + 5.5, AZ), surf(AX, AZ)) - 0.3;
      put(S.arch, AX, y, AZ, 0, 1, 1, 1, TINT.reef(rL), 990);
      const rec = rockRec(archTop, AX, y, AZ, 0, 1, 1, 1);
      archWall.rocks.push(rec); archWall.area += rec.area * 0.6;
      const q = {};
      for (let i = 0; i <= 10; i++) {
        const phi = (i / 10) * Math.PI;
        archPoint(phi, 0, q);
        // (a ball that fills the rock from the hole outward, never the hole itself)
        const t = Math.hypot(q.dx, q.dy), rr = Math.max(1.5, t * 0.5);
        solid(AX + q.x + (q.dx / t) * (rr + 0.15), y + q.y + (q.dy / t) * (rr + 0.15), AZ, rr, 'arch');
      }
      reef.places.arch = { x: AX, y: y + 2.0, z: AZ };
    }
    const garden = plateau(rL, { x: 58, z: -300, n: 11, R: 15, L: [6.5, 11], H: [0.6, 1.1], edge: 0.35, mix: 'sponges', dens: 1.5, corals: ['coral_star', 'coral_lettuce'], name: 'spongeGarden' });
    const plumes = plateau(rL, { x: -20, z: -374, n: 16, R: 16, L: [6.5, 11], H: [0.55, 0.95], edge: 0.2, mix: 'plumes', dens: 1.6, name: 'plumeField' });
    reef.places.firstLedge = { x: first.x, y: surf(first.x, first.z), z: first.z };
    reef.places.spongeGarden = { x: garden.x, y: surf(garden.x, garden.z), z: garden.z };
    reef.places.plumeField = { x: plumes.x, y: surf(plumes.x, plumes.z), z: plumes.z };

    const spaced = (x, z, need) => forms.every((F) => Math.hypot(F.x - x, F.z - z) > need + Math.max(F.r, 14));
    const MIXES = ['mixed', 'mixed', 'whips', 'whips', 'plumes', 'sponges', 'fans', 'mixed'];
    // (the way she takes: low coral gardens on both sides of it, near enough together that there is always reef in sight.
    // Left to chance, her first minutes on the reef were a swim over bare sand)
    {
      const rW = mulberry32(seed * 13 + 77);
      const WAY = [[-13, -98], [21, -104], [-22, -126], [17, -140], [-9, -158], [27, -168], [-41, -170], [25, -200], [-47, -208], [31, -232] /* (clear of the garden at -12, -200) */, [4, -238], [-14, -262], [20, -272], [-30, -296], [3, -306], [-9, -338], [24, -342], [6, -372], [34, -388], [-6, -400]];
      WAY.forEach(([x, z], i) => {
        const o = { x, z, mix: ['mixed', 'fans', 'sponges', 'plumes', 'whips'][i % 5], corals: CORAL_SETS[i % CORAL_SETS.length].slice(), horn: i % 2 ? 'coral_elkhorn' : 'coral_staghorn', tint: 'way' };
        ghost = REPLACED.some(([a, b]) => a === x && b === z);
        const at0 = forms.length;
        if (i % 4 === 3) ledge(rW, { ...o, head: rW() * 3.1, n: 3, L: [4.5, 7], D: [4, 6], H: [1.1, 1.9], gap: 0.3, dens: 1.5 });
        else plateau(rW, { ...o, n: 4 + Math.floor(rW() * 3), R: 7 + rW() * 3, L: [5, 8], H: [0.5, 0.95], edge: 0.25, dens: 1.6 });
        if (ghost) forms[at0].gone = true;
        ghost = false;
      });
    }
    for (let i = 0, tries = 0; i < 31 && tries < 900; tries++) {
      const z = lerp(-128, -408, rL()), x = lerp(-178, 178, rL());
      const kind = rL(), size = rL(), head = (rL() - 0.5) * 1.5 + (rL() < 0.5 ? 0 : Math.PI), mix = MIXES[Math.floor(rL() * MIXES.length)];
      const corals = rL() < 0.75 ? CORAL_SETS[Math.floor(rL() * CORAL_SETS.length)].slice() : null;
      const hr = rL(), horn = z > -170 && hr < 0.7 ? (hr < 0.35 ? 'coral_elkhorn' : 'coral_staghorn') : null;
      if (!spaced(x, z, 16)) continue;
      if (kind < 0.62) ledge(rL, { x, z, head, n: 5 + Math.floor(size * 8), L: [5.5, 10], D: [4.5, 8.5], H: size > 0.7 ? [2.4, 4.0] : [1.6, 3.0], mix, dens: 1, corals, horn });
      else if (kind < 0.82) ledge(rL, { x, z, head, n: 3 + Math.floor(size * 3), L: [4.5, 7.5], D: [4, 6.5], H: [1.3, 2.4], gap: 0.4, wander: 0.9, mix, dens: 0.9, corals, horn });
      else plateau(rL, { x, z, n: 4 + Math.floor(size * 6), R: 8 + size * 8, L: [6, 10], H: [0.55, 1.0], mix, dens: 1.1, corals, horn });
      i++;
    }
    const reefForms = forms.slice();

    // ---- under the Sargassum Line: sparser, lower, darker hard bottom
    const rK = mulberry32(seed * 5 + 211);
    for (let i = 0, tries = 0; i < 20 && tries < 900; tries++) {
      const z = lerp(-440, -706, rK()), x = lerp(-180, 180, rK()), kind = rK(), size = rK(), head = rK() * 6.283, dark = rK() < 0.2;
      if (!spaced(x, z, 14) || siteMask(x, z) > 0 || siteMask(x + 18, z) > 0 || siteMask(x - 18, z) > 0 || siteMask(x, z + 18) > 0 || siteMask(x, z - 18) > 0) continue;
      const o = { x, z, mix: 'bare', dens: 0.8, tint: dark ? 'kelpDark' : 'kelp', tag: 'kelp', zone: 'kelp', spread: 3.1 };
      if (kind < 0.45) ledge(rK, { ...o, head, n: 3 + Math.floor(size * 5), L: [5, 9], D: [4.5, 7.5], H: [1.3, 2.4], gap: 0.25 });
      else plateau(rK, { ...o, n: 4 + Math.floor(size * 6), R: 7 + size * 8, L: [5.5, 10], H: [0.5, 0.95], edge: 0.3 });
      i++;
    }

    // ---- the trench: rim ledges that overhang it, shelves and blocks on its walls, nothing on its floor
    const rT = mulberry32(seed * 7 + 307);
    // walking out from the axis: where the wall starts (foot) and where it tops out (rim)
    const wallAt = (qx, qz, nx, nz, out) => {
      const y0 = surf(qx, qz), yFar = surf(qx + nx * 27, qz + nz * 27);
      out.foot = out.rim = -1; out.y0 = y0;
      for (let d = 3; d <= 25; d += 0.5) { const y = surf(qx + nx * d, qz + nz * d); if (out.foot < 0 && y > y0 + 0.9) out.foot = d; if (out.foot >= 0 && y > yFar - 0.8) { out.rim = d; break; } }
      return out.foot >= 0 && out.rim >= 0 && yFar - y0 >= 2.6;
    };
    {
      const P = TRENCH.pts, wl = {};
      let F = null, run = 0;
      for (let i = 0; i < P.length - 1; i++) {
        const ax = P[i][0], az = P[i][1], bx = P[i + 1][0], bz = P[i + 1][1], len = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / len, dz = (bz - az) / len;
        for (let s = 0; s < len; s += 5.6 + rT() * 1.6) {
          const qx = ax + dx * s, qz = az + dz * s;
          for (const side of [-1, 1]) {
            const nx = -dz * side, nz = dx * side;
            const rnd = [rT(), rT(), rT(), rT(), rT(), rT(), rT(), rT()];
            if (!wallAt(qx, qz, nx, nz, wl)) continue;
            const dFoot = wl.foot, dRim = wl.rim, y0 = wl.y0;
            if (nearWreck(qx + nx * dRim, qz + nz * dRim, 13)) continue;
            if (!F || run++ % 5 === 0) F = newForm(qx + nx * dRim, qz + nz * dRim, { mix: 'wall', dens: 0.5, tag: 'trench', zone: 'trench' });
            const tint = TINT.trench;
            // the rim: its lip hangs over the drop
            const rimD = 4.5 + rnd[0] * 2.2;
            slabAt(F, 0, qx + nx * (dRim + rimD * 0.22), qz + nz * (dRim + rimD * 0.22), dx, dz, -nx, -nz, 7.5 + rnd[2] * 3.5, rimD, 1.6 + rnd[3] * 1.4, tint(rT), 'trench', 0);
            // shelves stepping down the wall, like the strata of a limestone cut
            for (let k = 0; k < 2; k++) {
              const d = lerp(dFoot, dRim, k ? 0.62 + 0.14 * rnd[5] : 0.26 + 0.14 * rnd[6]), D = 3.6 + rT() * 2.2, L = 4.5 + rT() * 4.5, H = 2.2 + rT() * 1.6, u = (rT() - 0.5) * 3;
              if (rnd[4 + k * 3] > (k ? 0.55 : 0.8) || dRim - dFoot < 3.5) continue;
              if (surf(qx + nx * (d - D * 0.5) + dx * u, qz + nz * (d - D * 0.5) + dz * u) > y0 + 0.7) slabAt(F, 0, qx + nx * d + dx * u, qz + nz * d + dz * u, dx, dz, -nx, -nz, L, D, H, tint(rT), 'trench', 0);
            }
            for (let k = 0; k < 4; k++) { const d = lerp(dFoot + 0.4, dRim + 3, rT()), u = (rT() - 0.5) * 7; rubble(rT, qx + nx * d + dx * u, qz + nz * d + dz * u, 0.35 + rT() * 0.8, tint(rT)); }
          }
        }
      }
    }

    // ---- the slope into the open Gulf, and the escarpment far below: a few big blocks, bare
    const rD = mulberry32(seed * 11 + 401);
    for (let i = 0; i < 16; i++) {
      const x = lerp(-185, 185, rD()), z = lerp(-724, -800, rD()), size = 2.4 + rD() * 4;
      if (siteMask(x, z) > 0.02) continue;
      boulder(null, rD, x, z, size, TINT.slope(), 'slope', { sink: 0.42, squash: 0.8 });
    }
    for (let i = 0; i < 34; i++) {
      const x = lerp(-190, 190, rD()), z = lerp(-1060, -1365, rD()), size = 3 + rD() * 7;
      boulder(null, rD, x, z, size, TINT.deep(), 'deep', { sink: 0.4, squash: 0.8 });
    }

    // ---- the five places that make you stop (reef-places.js)
    const K = { seed, surf, S, stream, put, putTwin, slabAt, boulder, newForm, rockRec, rockY, topH, topN, th, solid, kit, reef, grid, frac, rangeK, cards, LOD, PAL, arch: { point: archPoint, top: archTop, a: ARCH.a, H: ARCH.H } };
    const placeForms = placeRocks(K);

    // ---- hard bottom as a skin on the seabed: the rock a ledge belongs to, showing through the sand around it,
    // so no slab sits on the sand like something dropped there. Built in blocks that are skipped when out of view.
    {
      const SH = 20, sHash = new Map();
      for (const r of slabRecs) {
        if (!r.spread) continue;
        const R = Math.max(r.ex, r.ez) * r.spread + 2;
        for (let i = Math.floor((r.x - R) / SH); i <= Math.floor((r.x + R) / SH); i++) for (let j = Math.floor((r.z - R) / SH); j <= Math.floor((r.z + R) / SH); j++) {
          const k = i * 4096 + j;
          if (!sHash.has(k)) sHash.set(k, []);
          sHash.get(k).push(r);
        }
      }
      const cover = (x, z) => {
        const list = sHash.get(Math.floor(x / SH) * 4096 + Math.floor(z / SH));
        if (!list) return 0;
        let c = 0;
        for (const r of list) {
          const dx = x - r.x, dz = z - r.z, q = Math.hypot((dx * r.c - dz * r.s) / r.ex, (dx * r.s + dz * r.c) / r.ez);
          c = Math.max(c, smoothstep(r.spread, 0.95, q));
        }
        return c * (0.72 + 0.6 * fbm2(x * 0.07 + 11, z * 0.07 - 5, 2)) * (1 - smoothstep(0.1, 0.5, siteMask(x, z)));
      };
      // the trench walls are rock from foot to rim
      const P = TRENCH.pts, wl = {};
      const trenchCover = (x, z) => {
        let best = 1e9, qx = 0, qz = 0;
        for (let i = 0; i < P.length - 1; i++) {
          const ax = P[i][0], az = P[i][1], bx = P[i + 1][0], bz = P[i + 1][1], l2 = (bx - ax) ** 2 + (bz - az) ** 2;
          const u = clamp(((x - ax) * (bx - ax) + (z - az) * (bz - az)) / l2, 0, 1), px = ax + (bx - ax) * u, pz = az + (bz - az) * u, d = Math.hypot(x - px, z - pz);
          if (d < best) { best = d; qx = px; qz = pz; }
        }
        if (best > 28 || best < 2) return 0;
        if (!wallAt(qx, qz, (x - qx) / best, (z - qz) / best, wl)) return 0;
        const c = smoothstep(wl.foot - 1.2, wl.foot + 0.8, best) * (1 - smoothstep(wl.rim + 2, wl.rim + 7, best));
        return Math.min(1.3, c * (0.9 + 0.5 * fbm2(x * 0.1, z * 0.1, 2))) * smoothstep(WRECK_SITE.r + 6, WRECK_SITE.r + 15, Math.hypot(x - WRECK_SITE.x, z - WRECK_SITE.z));
      };
      // A skin lies flush on the drawn seabed only if its triangles are pieces of the seabed's own: same lines,
      // same diagonals, each cell of that mesh cut k by k. Anything else pokes through or floats at every crease.
      const skinOn = (G, k, x0, z0, x1, z1, coverAt, tint, finer) => {
        const sx = G.dx / k, sz = G.dz / k;
        const i0 = Math.max(0, Math.ceil((x0 - G.x0) / sx)), i1 = Math.min(G.nx * k, Math.floor((x1 - G.x0) / sx)), j0 = Math.max(0, Math.ceil((z0 - G.z0) / sz)), j1 = Math.min(G.nz * k, Math.floor((z1 - G.z0) / sz));
        const nx = i1 - i0, nz = j1 - j0, w = nx + 1;
        if (nx < 1 || nz < 1) return;
        const cv = new Float32Array(w * (nz + 1));
        let any = false;
        for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) { const c = coverAt(G.x0 + (i0 + i) * sx, G.z0 + (j0 + j) * sz); cv[j * w + i] = c; if (c > 0.1) any = true; }
        if (!any) return;
        const vid = new Int32Array(w * (nz + 1)).fill(-1), pos = [], rk = [], idx = [];
        const vert = (i, j) => { const q = j * w + i; if (vid[q] < 0) { const x = G.x0 + (i0 + i) * sx, z = G.z0 + (j0 + j) * sz; vid[q] = pos.length / 3; pos.push(x, gridHeight(G, x, z) + 0.03, z); rk.push(1, cv[q]); } return vid[q]; };
        for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
          if (Math.max(cv[j * w + i], cv[j * w + i + 1], cv[(j + 1) * w + i], cv[(j + 1) * w + i + 1]) < 0.1) continue;
          // (where a finer mesh lies over this one, that mesh carries the skin)
          const mx = G.x0 + (i0 + i + 0.5) * sx, mz = G.z0 + (j0 + j + 0.5) * sz;
          if (finer.some((f) => mx > f.x0 - 1 && mx < f.x1 + 1 && mz > f.z0 - 1 && mz < f.z1 + 1)) continue;
          const a = vert(i, j), b = vert(i, j + 1), c = vert(i + 1, j + 1), d = vert(i + 1, j);
          idx.push(a, b, d, b, c, d);
        }
        skin(pos, rk, idx, tint, G.x0 + i0 * sx, G.z0 + j0 * sz, G.x0 + i1 * sx, G.z0 + j1 * sz);
      };
      const grids = surf.grids, coarse = grids[0], site = grids.find((g) => g.dx < 2 && g.z1 < -400);
      if (coarse) {
        const finer = grids.slice(1);
        for (let z = -90; z > -420; z -= 110) for (let x = -216; x < 216; x += 144) skinOn(coarse, 3, x, z - 110, x + 144, z, cover, [1.0, 0.96, 0.87], finer);
        for (let z = -420; z > -720; z -= 100) for (let x = -216; x < 216; x += 144) skinOn(coarse, 3, x, z - 100, x + 144, z, cover, [0.82, 0.84, 0.76], finer);
      }
      if (site) {
        const both = (x, z) => Math.max(trenchCover(x, z), cover(x, z));
        const hx = (site.x0 + site.x1) / 2, hz = (site.z0 + site.z1) / 2;
        for (const [xa, xb] of [[site.x0, hx], [hx, site.x1]]) for (const [za, zb] of [[site.z0, hz], [hz, site.z1]]) skinOn(site, 1, xa, za, xb, zb, both, [0.76, 0.77, 0.7], []);
      }
    }
    function skin(pos, rk, idx, tint, x0, z0, x1, z1) {
      if (!idx.length) return;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('aRk', new THREE.Float32BufferAttribute(rk, 2));
      g.setIndex(idx);
      g.computeVertexNormals();
      // (one instance, so it shares the rock shader, which reads its tint per instance)
      g.setAttribute('aInst', new THREE.InstancedBufferAttribute(new Float32Array([tint[0], tint[1], tint[2], 990]), 4));
      const mesh = new THREE.InstancedMesh(g, kit.mat.pave, 1);
      mesh.setMatrixAt(0, _m.identity());
      mesh.name = 'reef:skin'; mesh.renderOrder = kit.mat.pave.userData.order;
      mesh.matrixAutoUpdate = false;
      mesh.userData.shadowDone = true; mesh.receiveShadow = true;
      mesh.computeBoundingSphere();
      group.add(mesh);
      skins.push({ mesh, x0, z0, x1, z1, tris: idx.length / 3 });
    }

    // ------------------------------------------------------------ life on the rock
    for (const [name, sp] of Object.entries(SOFT)) {
      if (!kit.geo[name]) continue;
      if (kit.card[name]) twin(name, kit.geo[name], kit.mat.soft, sp.fade * rangeK);
      else stream(name, kit.geo[name], kit.mat.soft, { range: sp.fade * rangeK });
    }
    for (const name of FANS) twin(name, kit.geo[name], kit.mat[name], 80 * rangeK);
    stream('fry', fryGeometry(seed), fryMaterial(), { range: 44 * rangeK });
    for (const name of Object.keys(CORAL)) twin(name, kit.geo[name], kit.mat[name], 76 * rangeK);
    for (const name of ['seagrass_turtle_a', 'seagrass_turtle_b', 'seagrass_manatee']) twin(name, kit.geo[name], kit.mat.greens, 54 * rangeK, 1);
    for (const name of ['algae_rock', 'algae_sand']) stream(name, kit.geo[name], kit.mat.greens, { range: 22 * rangeK });
    const ANIMALS = ['lobster_spiny', 'sea_urchin_long_spined', 'crab_stone', 'crab_spider_decorator', 'sea_cucumber', 'octopus_common', 'conch_queen', 'conch_fighting', 'whelk_lightning', 'sea_star_cushion', 'scallop_bay'];
    for (const name of ANIMALS) if (kit.geo[name]) stream(name, kit.geo[name], kit.mat.animals, { range: 30 * rangeK });
    if (cards) for (const n of ['card', 'cardHead', 'cardBarrel']) stream(n, kit.geo[n], kit.mat.card, { range: 104 * rangeK, mode: 'lo' }); // (that far only on the pinnacle in the Gulf, the rest is gone long before)

    const pick = (r, list) => list[Math.floor(r() * list.length)];
    const weighted = (r, w) => { let t = 0; for (const k in w) t += w[k]; let u = r() * t; for (const k in w) { u -= w[k]; if (u <= 0) return k; } return Object.keys(w)[0]; };
    // room on a formation: one thing per spot, by footprint
    const room = (F, x, z, rad) => {
      const ci = Math.floor(x), cj = Math.floor(z);
      for (let i = ci - 2; i <= ci + 2; i++) for (let j = cj - 2; j <= cj + 2; j++) { const l = F.taken.get(i * 8192 + j); if (l) for (const t of l) if (Math.hypot(t[0] - x, t[1] - z) < t[2] + rad) return false; }
      return true;
    };
    const take = (F, x, z, rad) => { const k = Math.floor(x) * 8192 + Math.floor(z); if (!F.taken.has(k)) F.taken.set(k, []); F.taken.get(k).push([x, z, rad]); };
    // a random point on top of one of a formation's rocks
    const onTop = (F, r, out) => {
      let u = r() * F.area, rec = F.rocks[0];
      for (const q of F.rocks) { u -= q.area * (q.H === undefined ? 0.6 : 1); rec = q; if (u <= 0) break; }
      const a = r() * 6.283, d = Math.sqrt(r()) * 0.96, ox = Math.cos(a) * d * rec.ex, oz = Math.sin(a) * d * rec.ez;
      out.x = rec.x + ox * rec.c + oz * rec.s; out.z = rec.z - ox * rec.s + oz * rec.c;
      return rec;
    };
    const nrm = new THREE.Vector3(), lean = new THREE.Vector3(), pt = { x: 0, z: 0 };
    // Root one soft thing at a point. Draws the same random numbers on every tier, so the layouts match.
    const plant = (F, r, kind, x, z) => {
      const sp = SOFT[kind];
      const y = topH(x, z);
      if (!th.rock || !okSite(F, x, z)) return false;
      topN(x, z, nrm);
      if (nrm.y < (sp.minUp ?? 0.62)) return false;
      const sc = lerp(sp.s[0], sp.s[1], Math.pow(r(), 1.5)) * M, rad = sp.rad * sc;
      const yaw = r() * 6.283, tint = shade(pick(r, sp.pal), 0.82 + 0.3 * r()), u = r(), cls = r(), jit = 0.88 + 0.12 * r(), tall = 0.9 + 0.25 * r();
      if (!room(F, x, z, rad * 0.7)) return false;
      take(F, x, z, rad);
      if (u >= frac) return true;
      lean.copy(UP).lerp(nrm, sp.lean).normalize();
      // sea fans stand across the current, which runs along the coast
      const fyaw = kind === 'sea_fan_purple' ? Math.PI / 2 + (yaw - Math.PI) * 0.14 : yaw;
      if (kit.card[kind]) {
        // with no far pictures, only one in three is drawn to the full distance: a far reef keeps its look for a third of the cost
        const fade = sp.fade * rangeK * jit * (cards || cls < 0.34 ? 1 : cls < 0.68 ? 0.62 : 0.38);
        putTwin(kind, x, y - 0.025 * sc, z, fyaw, sc, sc * tall, sc, tint, fade, lean, sp.sat || 0, THIN.has(kind) ? 1 : 0);
      } else put(S[kind], x, y - 0.02 * sc, z, fyaw, sc, sc * tall, sc, [tint[0], tint[1] + 4 * (sp.sat || 0), tint[2]], sp.fade * rangeK * jit, 0, 0, lean);
      return true;
    };
    const coral = (F, r, kind, x, z, big) => {
      const sp = CORAL[kind];
      const y = topH(x, z);
      if (!th.rock) return false;
      topN(x, z, nrm);
      if (nrm.y < 0.7) return false;
      const size = lerp(sp.size[0], sp.size[1], big ? 0.6 + 0.4 * r() : Math.pow(r(), 2.2)) * M, ks = kit.size[kind];
      const sc = size / Math.max(ks.x, ks.z), rad = size * 0.5, yaw = r() * 6.283, tint = shade(pick(r, sp.pal), 0.85 + 0.3 * r()), u = r(), sq = sp.tall ? 1 : 0.8 + 0.3 * r();
      if (!room(F, x, z, rad * 0.8)) return false;
      take(F, x, z, rad);
      if (u >= frac) return true;
      lean.copy(UP).lerp(nrm, 0.6).normalize();
      const yy = y - ks.y * sc * sq * sp.sink;
      putTwin(kind, x, yy, z, yaw, sc, sc * sq, sc, tint, 76 * rangeK, lean);
      // christmas tree worms bore into the big heads
      const w = mulberry32((Math.round(x * 53) * 7919 + Math.round(z * 53) * 104729) | 0);
      if (size > 0.9 && /brain|star|maze/.test(kind) && w() < 0.5) {
        const a = w() * 6.283, d = w() * 0.35, ws = lerp(1, 1.5, w()) * M, wt = shade(pick(w, PAL.worm), 0.9 + 0.3 * w()), top = yy + ks.y * sc * sq;
        put(S.worms_tree, x + Math.cos(a) * d * rad, top - (1 - Math.sqrt(1 - d * d * 0.8)) * ks.y * sc * sq - 0.02 * ws, z + Math.sin(a) * d * rad, w() * 6.283, ws, ws, ws, wt, SOFT.worms_tree.fade * rangeK);
      }
      return true;
    };
    const green = (r, kind, x, y, z, sc, pal, fade, n = null, sat = 0) => {
      const yaw = r() * 6.283, tint = shade(pick(r, pal), 0.8 + 0.35 * r()), u = r(), hgt = 0.85 + 0.35 * r();
      if (u >= frac) return;
      // (grass tufts are spread a little wider than they are tall: blades lie over under the surge)
      if (kit.card[kind]) putTwin(kind, x, y - 0.015 * sc, z, yaw, sc * 1.25, sc * hgt, sc * 1.25, tint, fade * rangeK, n, sat, 1);
      else put(S[kind], x, y - 0.015 * sc, z, yaw, sc, sc * hgt, sc, [tint[0], tint[1] + 4 * sat, tint[2]], fade * rangeK, 0, 0, n);
    };
    const animal = (r, kind, x, y, z, yaw, sc, pal = PAL.animal, n = null) => {
      const tint = shade(pick(r, pal), 0.85 + 0.25 * r()), u = r();
      // (ambient animals are few already: Low keeps half of them rather than a third)
      if (!S[kind] || u >= Math.max(frac, 0.5)) return;
      put(S[kind], x, y, z, yaw, sc, sc, sc, tint, 30 * rangeK, 0, 0, n);
    };

    const rS = mulberry32(seed * 13 + 503);
    for (const F of forms) {
      if (!F.rocks.length || F.gone || F.live) continue;
      F.rocks = F.rocks.filter((q) => !q.ghost);
      const mix = MIX[F.mix || 'mixed'], dens = F.dens ?? 1;
      // stony corals first, in a patch or two on the reef only
      if (F.corals && !F.zone) {
        const patches = 2 + Math.floor(rS() * 2.5);
        for (let p = 0; p < patches; p++) {
          onTop(F, rS, pt);
          const cx = pt.x, cz = pt.z, n = 7 + Math.floor(rS() * 10), R = 1.6 + rS() * 2.6;
          for (let k = 0; k < n; k++) { const kind = pick(rS, F.corals), a = rS() * 6.283, d = Math.sqrt(rS()) * R; coral(F, rS, kind, cx + Math.cos(a) * d, cz + Math.sin(a) * d, k === 0); }
        }
      }
      // elkhorn and staghorn are rare this far north: one or two, on the shallowest ledges only
      if (F.horn && !F.zone) for (let k = 0, got = 0; k < 14 && got < (F.horn === 'coral_elkhorn' ? 1 : 2); k++) { onTop(F, rS, pt); if (coral(F, rS, F.horn, pt.x, pt.z, true)) got++; }
      // sponges, whips, fans and plumes, in clumps of a kind
      const want = Math.round(F.area * 0.3 * dens);
      for (let placed = 0, guard = 0; placed < want && guard < want * 7; guard++) {
        const kind = weighted(rS, mix), sp = SOFT[kind];
        onTop(F, rS, pt);
        const cx = pt.x, cz = pt.z, n = kind === 'sponge_barrel' ? 1 + (rS() < 0.25 ? 1 : 0) : 1 + Math.floor(rS() * rS() * 7);
        for (let j = 0; j < n && placed < want; j++) {
          const a = rS() * 6.283, d = j ? sp.rad * M * (1.4 + rS() * 3.4) : 0;
          if (plant(F, rS, kind, cx + Math.cos(a) * d, cz + Math.sin(a) * d)) placed++;
        }
      }
      // the small things a diver finds by looking closely
      const small = Math.round(F.area * 0.08 * dens * (F.zone ? 0.4 : 1));
      for (let k = 0; k < small; k++) {
        const kind = weighted(rS, { worms_tree: 1.6, worms_duster: 2.6, tunicate_cluster: 2, anemone_giant: 1.3 });
        onTop(F, rS, pt);
        const n = kind === 'anemone_giant' ? 1 : 1 + Math.floor(rS() * 2.4), cx = pt.x, cz = pt.z;
        for (let j = 0; j < n; j++) { const a = rS() * 6.283, d = j ? 0.2 + rS() * 0.5 : 0; plant(F, rS, kind, cx + Math.cos(a) * d, cz + Math.sin(a) * d); }
      }
      // algae: on the rock and on the sand right against it
      const al = Math.round(F.area * 0.09 * dens * (F.zone ? 0.35 : 1));
      for (let k = 0; k < al; k++) {
        onTop(F, rS, pt);
        const y = topH(pt.x, pt.z), on = th.rock, sc = lerp(0.9, 1.8, rS()) * M;
        if (!okSite(F, pt.x, pt.z) || (!on && F.zone === 'trench')) continue;
        if (on) { topN(pt.x, pt.z, nrm); if (nrm.y < 0.55) continue; }
        green(rS, on ? 'algae_rock' : 'algae_sand', pt.x, y, pt.z, sc, on ? PAL.algaRed : PAL.alga, 15 + 3 * rS(), on ? lean.copy(UP).lerp(nrm, 0.8).normalize() : null, on ? 2 : 0);
      }
      // and around the foot, caulerpa runners and halimeda on the sand
      const foot = Math.round(F.rocks.length * 2.4 * dens * (F.zone ? 0.3 : 1));
      for (let k = 0; k < foot; k++) {
        const rec = pick(rS, F.rocks), a = rS() * 6.283, d = 1.02 + rS() * 0.3, x = rec.x + Math.cos(a) * rec.ex * d * rec.c + Math.sin(a) * rec.ez * d * rec.s, z = rec.z - Math.cos(a) * rec.ex * d * rec.s + Math.sin(a) * rec.ez * d * rec.c;
        const y = topH(x, z), sc = lerp(1, 1.9, rS()) * M;
        if (th.rock || !clearOfSite(x, z)) continue;
        green(rS, 'algae_sand', x, y, z, sc, PAL.alga, 15 + 3 * rS());
      }
    }

    placeLife({ ...K, animal, green }, placeForms);

    // ------------------------------------------------------------ animals, few and tucked away
    const rA = mulberry32(seed * 17 + 601);
    let dens8 = 0;
    for (const F of forms) {
      if (F.zone === 'trench' || F.gone || F.zone === 'gulf') continue;
      const deep = !!F.zone;
      // long-spined urchins in a row under the lip
      if (F.feet.length && rA() < (deep ? 0.25 : 0.5)) {
        const f = pick(rA, F.feet), n = 2 + Math.floor(rA() * 3);
        for (let k = 0; k < n; k++) { const u = (k - n / 2) * 0.75 + (rA() - 0.5) * 0.3, x = f.x - f.fz * u, z = f.z + f.fx * u; animal(rA, 'sea_urchin_long_spined', x, surf(x, z) - 0.02, z, rA() * 6.283, lerp(0.8, 1.2, rA()) * M, PAL.urchin); }
      }
      // a lobster backed into the undercut, antennae out
      if (F.feet.length && !deep && rA() < 0.42) {
        const n = 1 + (rA() < 0.35 ? 1 : 0);
        for (let k = 0; k < n; k++) { const f = pick(rA, F.feet.filter((q) => q.H > 1.3).concat(F.feet.slice(0, 1))); const x = f.x + f.fx * 0.2 + (rA() - 0.5), z = f.z + f.fz * 0.2 + (rA() - 0.5); animal(rA, 'lobster_spiny', x, surf(x, z) - 0.01, z, Math.atan2(f.fx, f.fz) + (rA() - 0.5) * 0.5, lerp(0.9, 1.25, rA()) * M); }
      }
      if (!deep && rA() < 0.3) { onTop(F, rA, pt); const y = topH(pt.x, pt.z); if (th.rock) animal(rA, 'crab_stone', pt.x, y, pt.z, rA() * 6.283, lerp(1, 1.4, rA()) * M, PAL.animal, topN(pt.x, pt.z, nrm).clone()); }
      if (!deep && rA() < 0.18) { onTop(F, rA, pt); const y = topH(pt.x, pt.z); if (th.rock) animal(rA, 'crab_spider_decorator', pt.x, y, pt.z, rA() * 6.283, lerp(1, 1.4, rA()) * M, PAL.animal, topN(pt.x, pt.z, nrm).clone()); }
      if (F.feet.length && rA() < 0.28) { const f = pick(rA, F.feet), x = f.x + f.fx * (1 + rA() * 2.5), z = f.z + f.fz * (1 + rA() * 2.5); if (rockY(x, z) < -1e8) animal(rA, 'sea_cucumber', x, surf(x, z), z, rA() * 6.283, lerp(1, 1.5, rA()) * M); }
      if (F.feet.length && !deep && dens8 < 3 && rA() < 0.12) { const f = pick(rA, F.feet); animal(rA, 'octopus_common', f.x - f.fx * 0.2, surf(f.x, f.z) - 0.01, f.z - f.fz * 0.2, Math.atan2(f.fx, f.fz), 1.3 * M); dens8++; }
    }

    // ------------------------------------------------------------ seagrass
    const rG = mulberry32(seed * 19 + 701);
    const grassAt = (x, z, k) => {
      const manatee = noise2(x * 0.031 + 50, z * 0.031 - 20) > 0.38;
      const kind = manatee ? 'seagrass_manatee' : rG() < 0.72 ? 'seagrass_turtle_a' : 'seagrass_turtle_b';
      // beds differ: young bright green, or old and furred brown with epiphytes
      const old = smoothstep(0.1, 0.5, noise2(x * 0.045 - 7, z * 0.045 + 13));
      const cls = rG(), sc = lerp(1.25, 1.95, rG()) * M * k;
      // (one tuft in four carries the far view, and is larger to stand in for the ones that drop out)
      green(rG, kind, x, surf(x, z), z, sc * (cls < 0.25 ? 1.3 : 1), rG() < old ? PAL.grassOld : PAL.grass, cls < 0.25 ? 58 : 34);
    };
    const step = 0.45;
    for (let z = -17; z > -84; z -= step) for (let x = -216; x < 216; x += step) {
      const jx = x + (rG() - 0.5) * step * 1.4, jz = z + (rG() - 0.5) * step * 1.4, u = rG();
      const m = meadowAt(jx, jz);
      if (u > m * 0.95) continue;
      grassAt(jx, jz, 0.75 + 0.35 * m);
    }
    // tufts in sheltered sand pockets beside the ledges
    for (const F of reefForms) {
      const n = Math.floor(rG() * 2.4);
      for (let p = 0; p < n; p++) {
        const a = rG() * 6.283, d = F.r * (0.5 + 0.7 * rG()), cx = F.x + Math.cos(a) * d, cz = F.z + Math.sin(a) * d, R = 1.5 + rG() * 3, cnt = 8 + Math.floor(rG() * 22);
        for (let k = 0; k < cnt; k++) {
          const b = rG() * 6.283, q = Math.sqrt(rG()) * R, x = cx + Math.cos(b) * q, z = cz + Math.sin(b) * q;
          if (rockY(x, z) > surf(x, z) - 0.3) continue;
          grassAt(x, z, 0.8);
        }
      }
    }
    // the bed itself, as a skin on the sand
    {
      const W = 256, Hh = 48, x0 = -220, z0 = -88, w = 440, h = 76, data = new Uint8Array(W * Hh);
      for (let j = 0; j < Hh; j++) for (let i = 0; i < W; i++) data[j * W + i] = Math.round(255 * meadowAt(x0 + ((i + 0.5) / W) * w, z0 + ((j + 0.5) / Hh) * h));
      const mask = new THREE.DataTexture(data, W, Hh, THREE.RedFormat, THREE.UnsignedByteType);
      mask.magFilter = mask.minFilter = THREE.LinearFilter; mask.needsUpdate = true;
      // (on the lines of the coarse seabed mesh, two cells to each of its cells, so it lies flush like the rock skins)
      const C = surf.grids[0], csx = C ? C.dx / 2 : 2, csz = C ? C.dz / 2 : 2, ox = C ? C.x0 + Math.ceil((x0 - C.x0) / csx) * csx : x0, oz = C ? C.z0 + Math.ceil((z0 - C.z0) / csz) * csz : z0;
      const nx = Math.floor((x0 + w - ox) / csx), nz = Math.floor((z0 + h - oz) / csz), pos = [], idx = [];
      const vid = new Int32Array((nx + 1) * (nz + 1)).fill(-1);
      const vert = (i, j) => { const k = j * (nx + 1) + i; if (vid[k] < 0) { const x = ox + i * csx, z = oz + j * csz; vid[k] = pos.length / 3; pos.push(x, surf(x, z) + 0.035, z); } return vid[k]; };
      for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
        const x = ox + i * csx, z = oz + j * csz;
        if (Math.max(meadowAt(x, z), meadowAt(x + csx, z), meadowAt(x, z + csz), meadowAt(x + csx, z + csz), meadowAt(x + csx * 0.5, z + csz * 0.5)) < 0.04) continue;
        const a = vert(i, j), b = vert(i, j + 1), c = vert(i + 1, j + 1), d = vert(i + 1, j);
        idx.push(a, b, d, b, c, d);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setIndex(idx);
      g.computeVertexNormals(); g.computeBoundingSphere();
      carpet = new THREE.Mesh(g, carpetMaterial(mask, new THREE.Vector4(x0, z0, w, h)));
      carpet.name = 'reef:carpet'; carpet.renderOrder = carpet.material.userData.order;
      carpet.matrixAutoUpdate = false;
      carpet.userData.shadowDone = true; carpet.receiveShadow = true;
      group.add(carpet);
      reef.carpet = carpet;
    }
    // what lives in and beside the grass
    for (let i = 0; i < 90; i++) {
      const x = lerp(-200, 200, rA()), z = lerp(-26, -98, rA()), m = meadowAt(x, z), kind = rA(), yaw = rA() * 6.283, s = rA();
      const y = surf(x, z);
      // on the sand at the edge of a bed, where they show
      if (z > -84 && (m < 0.05 || m > 0.6)) continue;
      if (kind < 0.24) animal(rA, 'sea_star_cushion', x, y - 0.01, z, yaw, lerp(1.0, 1.5, s) * M);
      else if (kind < 0.42) animal(rA, 'conch_queen', x, y - 0.01, z, yaw, lerp(1.0, 1.3, s) * M);
      else if (kind < 0.62) animal(rA, 'conch_fighting', x, y - 0.005, z, yaw, lerp(1.2, 1.8, s) * M);
      else if (kind < 0.74) animal(rA, 'whelk_lightning', x, y - 0.01, z, yaw, lerp(1.0, 1.4, s) * M);
      else if (kind < 0.9) animal(rA, 'scallop_bay', x, y, z, yaw, lerp(1.4, 2.0, s) * M);
      else animal(rA, 'sea_cucumber', x, y, z, yaw, lerp(1, 1.4, s) * M);
    }

    // and the sand between the reefs: drifts of shells, tufts, stars and garden eels, along her way (reef-floor.js)
    reef.floor = placeFloor({ S, put, surf, rockY, seed, kit, rangeK, frac, animal, green, rubble, stream, PAL, meadowAt });

    for (const s of streams) s.build(group, grid, near);
    reef.forms = forms.filter((F) => !F.gone && !F.quiet && F.zone !== 'gulf').map((F) => ({ x: F.x, z: F.z, r: F.r, name: F.name || null, zone: F.zone || 'reef', mix: F.mix }));
    reef.surface = surf;
    reef.rockY = rockY;
  }

  return reef;
}
