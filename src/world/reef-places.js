// The five places that make you stop, one on her way in every stretch of water. They are laid out by hand (from a
// seed of their own) after the rest of the reef, so nothing else on it moves: the games, the bottles and the
// ledges stay where they were.
//   fans    the slope of sea fans she comes over on her first swim out, and again on the way home
//   garden  the coral garden at the first ledge, on both sides of an open lane
//   glow    a hollow that glows when the light goes, for the evening of the way home
//   window  an arch with room to swim through, full of fish (the smaller arch further out belongs to the race)
//   wall    a pinnacle in the open Gulf, its side toward the gathering grown over with sponges
import * as THREE from 'three';
import { mulberry32, fbm2, noise2, smoothstep, lerp } from '../core/util.js';
import { M } from './reefkit.js';

export const PLACES = {
  fans: { x: 1, z: -70, r: 19 },
  garden: { x: 2, z: -108, r: 21 },
  glow: { x: 13, z: -172, r: 15 },
  window: { x: 16, z: -262, r: 14 },
  wall: { x: 25, z: -878, r: 15 },
};
// which of the reef's own low outcrops stood where a place is now (they are still counted, so nothing else shifts)
export const REPLACED = [[-13, -98], [21, -104], [27, -168], [20, -272]];
// the open lane through the first ledge, where the garden's two sides part
export const LANE = { x: 2.2, half: 3.4 };
// the grass keeps off the fan slope
export const fansAt = (x, z) => 1 - smoothstep(0.75, 1.1, Math.hypot((x - PLACES.fans.x) / 21, (z - PLACES.fans.z) / 15));

// Living colors: [red, green, blue, how much of the kit's own pigment stays (see reefSat)]. Where little stays the
// tint makes the color: gold and wine-red fans, lavender rope sponge, pink vases.
const LIVE = {
  sea_fan_purple: [[1.15, 0.85, 1.5, 4], [1.3, 0.8, 1.35, 4], [1.5, 1.02, 0.32, 2], [1.35, 0.42, 0.72, 2], [1.0, 0.8, 1.6, 4]],
  sea_plume: [[1.25, 0.9, 1.35, 4], [1.45, 1.1, 0.5, 2], [1.2, 0.85, 1.3, 3], [1.35, 0.75, 1.05, 2]],
  sea_whip_a: [[1.35, 0.95, 0.75, 4], [1.5, 0.34, 0.26, 2], [1.5, 1.15, 0.28, 2], [1.5, 0.62, 0.2, 2]],
  sea_whip_b: [[1.1, 0.8, 1.5, 4], [1.3, 0.55, 1.1, 2], [1.4, 1.0, 0.4, 2]],
  sponge_barrel: [[1.6, 0.95, 0.8, 4], [1.45, 0.72, 0.62, 2], [1.25, 0.85, 1.1, 2]],
  sponge_tube_yellow: [[1.2, 1.1, 0.8, 4], [1.25, 1.05, 0.6, 4], [0.95, 0.5, 1.4, 2]],
  sponge_vase_azure: [[0.95, 1.05, 1.15, 4], [1.5, 0.6, 1.15, 2], [0.8, 1.1, 1.2, 4]],
  sponge_rope_red: [[1.45, 0.9, 0.85, 4], [1.5, 0.62, 0.2, 2], [1.05, 0.68, 1.35, 2], [1.4, 0.35, 0.3, 2]],
  sponge_encrusting_orange: [[1.35, 0.95, 0.75, 4], [1.4, 0.3, 0.26, 2], [1.4, 1.1, 0.25, 2], [1.15, 0.5, 1.1, 2]],
  anemone_giant: [[1.2, 1.1, 1.0, 4], [0.9, 1.25, 0.9, 4]],
  worms_tree: [[1.3, 1.0, 0.8, 4], [0.7, 0.9, 1.5, 2], [1.5, 0.4, 0.4, 2], [1.4, 1.2, 0.4, 2]],
  worms_duster: [[1.3, 0.9, 0.8, 4]],
  tunicate_cluster: [[0.8, 1.0, 1.4, 4]],
  coral_brain: [[0.2, 0.33, 0.09], [0.42, 0.3, 0.08], [0.3, 0.36, 0.12]],
  coral_brain_b: [[0.24, 0.36, 0.1], [0.44, 0.27, 0.08]],
  coral_maze: [[0.46, 0.27, 0.2], [0.42, 0.33, 0.12], [0.36, 0.22, 0.3]],
  coral_lettuce: [[0.36, 0.4, 0.08], [0.4, 0.22, 0.26], [0.46, 0.32, 0.1]],
  coral_star: [[0.48, 0.24, 0.08], [0.24, 0.38, 0.14], [0.4, 0.3, 0.1]],
  coral_pencil: [[0.52, 0.44, 0.13], [0.36, 0.44, 0.2]],
  coral_fire: [[0.56, 0.36, 0.08]],
  coral_elkhorn: [[0.42, 0.24, 0.07], [0.36, 0.21, 0.08]],
  coral_staghorn: [[0.52, 0.34, 0.11], [0.42, 0.34, 0.17]],
};
// what fluoresces in the hollow: greens, a red like embers, cyan and pink
const FLUO = {
  coral_brain: [[0.14, 0.42, 0.14], [0.1, 0.4, 0.31]], coral_brain_b: [[0.16, 0.44, 0.1]], coral_maze: [[0.62, 0.2, 0.08], [0.12, 0.4, 0.26]], coral_star: [[0.12, 0.44, 0.17], [0.66, 0.24, 0.06]],
  coral_lettuce: [[0.6, 0.14, 0.12], [0.18, 0.44, 0.12]], coral_pencil: [[0.32, 0.44, 0.09]], coral_fire: [[0.62, 0.4, 0.06]], coral_staghorn: [[0.18, 0.4, 0.4], [0.38, 0.44, 0.14]],
};
const SINK = { coral_brain: 0.3, coral_brain_b: 0.3, coral_maze: 0.2, coral_lettuce: 0.12, coral_star: 0.3, coral_pencil: 0.12, coral_fire: 0.1, coral_elkhorn: 0.08, coral_staghorn: 0.1 };
const FADE = { sea_fan_purple: 74, sea_plume: 74, sea_whip_a: 62, sea_whip_b: 58, sponge_barrel: 88, sponge_tube_yellow: 62, sponge_vase_azure: 58, sponge_rope_red: 58, sponge_encrusting_orange: 50, anemone_giant: 24, worms_tree: 12, worms_duster: 14, tunicate_cluster: 13 };
const UP = new THREE.Vector3(0, 1, 0);

// ---------------------------------------------------------------- the pinnacle
// A tower of old reef standing up out of the deep. How far its side is from its middle, by height (0 at the foot,
// 1 at the crown) and direction: sheer toward the lane with a few overhung steps, sloping away behind.
const WALL = { y0: -96, y1: -15.5, seg: 46, rings: 30 };
function wallR(a, k, seed) {
  const y = lerp(WALL.y0, WALL.y1, k), face = 0.5 + 0.5 * Math.cos(a - Math.PI * 0.86); // 1 on the side toward the gathering
  let r = lerp(15.5, 10.2, Math.pow(k, 0.7)) + (1 - face) * (1 - k) * 6;
  // steps: a lip, the hollow under it
  const st = (y + 3 * noise2(Math.cos(a) * 1.6 + seed, Math.sin(a) * 1.6)) / 9.5, f = st - Math.floor(st);
  r += 1.5 * smoothstep(0.0, 0.8, f) * (1 - smoothstep(0.86, 1.0, f)) - 0.6;
  r += 2.6 * fbm2(Math.cos(a) * 2.1 + seed * 0.7, Math.sin(a) * 2.1 + y * 0.055, 3) + 1.0 * fbm2(a * 5.0 + seed, y * 0.31, 2);
  // the crown rounds off
  return r * Math.sqrt(1 - Math.pow(smoothstep(0.86, 1.02, k), 2) * 0.86);
}
function wallGeo(seed) {
  const N = WALL.seg, R = WALL.rings, pos = [], rk = [], idx = [];
  for (let j = 0; j <= R; j++) {
    const k = Math.pow(j / R, 0.82), y = lerp(WALL.y0, WALL.y1, k);
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2, r = wallR(a, k, seed), above = wallR(a, Math.min(1, k + 0.035), seed);
      pos.push(Math.cos(a) * r, y + (j === R ? 0.9 * fbm2(Math.cos(a) * 2, Math.sin(a) * 2, 2) : 0), Math.sin(a) * r);
      rk.push(1 - 0.4 * smoothstep(0.1, 1.6, above - r), 0); // (dark under a lip)
    }
  }
  pos.push(0, WALL.y1 + 0.7, 0); rk.push(1, 0.25);
  const top = pos.length / 3 - 1;
  for (let j = 0; j < R; j++) for (let i = 0; i < N; i++) { const a = j * N + i, b = j * N + ((i + 1) % N), c = a + N, d = b + N; idx.push(a, c, b, b, c, d); }
  for (let i = 0; i < N; i++) idx.push(R * N + i, top, R * N + ((i + 1) % N));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aRk', new THREE.Float32BufferAttribute(rk, 2));
  g.setIndex(idx);
  g.computeVertexNormals(); g.computeBoundingSphere();
  return g;
}

// ---------------------------------------------------------------- the rock
// K: what the reef's own builder hands over (see build in reef.js)
export function placeRocks(K) {
  const { surf, slabAt, boulder, newForm, solid, put, S, kit, reef, seed } = K;
  const F = {}, tint = (r, p = 0) => { const k = 1.05 + 0.25 * r(); return [k, 0.95 * k + 4 * p, 0.86 * k]; }; // p: how much lives on it (0 to 4)
  const form = (id, o) => { const P = PLACES[id]; F[id] = newForm(P.x, P.z, { name: id, live: true, dens: 0, ...o }); reef.places[id] = { x: P.x, y: surf(P.x, P.z), z: P.z, r: P.r }; return F[id]; };

  // the slope of fans: low plates on both sides of a channel of sand, just rock enough to root on
  {
    const f = form('fans'), r = mulberry32(seed * 23 + 11);
    for (const [x, z, L] of [[-6.5, -58, 6], [-7.5, -66, 8], [-6.2, -75, 7], [-9, -83, 8], [8.2, -56, 6], [8, -64, 7], [9.4, -73, 8.5], [7.4, -82, 7], [16.5, -61, 7], [18, -71, 8], [16, -80, 7], [-17, -71, 8], [-18, -80, 7]]) {
      const yaw = r() * 3.1, hx = Math.cos(yaw), hz = Math.sin(yaw);
      slabAt(f, 1, x, z, hx, hz, hz, -hx, L, L * (0.62 + 0.2 * r()), 0.5 + 0.3 * r(), tint(r, 2), 'reef', 1.7);
    }
  }
  // the coral garden: heads and mounds stepping up on both sides of the lane through the first ledge
  {
    const f = form('garden'), r = mulberry32(seed * 23 + 29);
    for (const [x, z, L, H] of [[-5.6, -97, 6.5, 1.0], [-6.2, -104.5, 7.5, 2.0], [-6.4, -112.5, 7.5, 1.6], [-13.5, -100, 8, 1.5], [-13, -109.5, 8, 2.2], [9.6, -96, 7, 1.0], [10.4, -103.5, 7.5, 2.1], [10.6, -112, 8, 1.7], [17.8, -99, 8, 1.6], [18, -108, 8, 2.3], [25, -103, 8, 1.4], [-22, -104, 8, 1.3]]) {
      const yaw = r() * 3.1, hx = Math.cos(yaw), hz = Math.sin(yaw);
      slabAt(f, 1, x, z, hx, hz, hz, -hx, L, L * (0.72 + 0.2 * r()), H, tint(r, 3), 'reef', 1.8);
    }
    for (const [x, z, s, q] of [[-5.4, -101, 3.4, 1.0], [9.4, -100, 3.6, 1.1], [-9.5, -106, 4.4, 1.0], [14, -106, 4.6, 1.05], [-6, -109, 3.0, 0.9], [10.2, -108.6, 3.2, 0.9]]) boulder(f, r, x, z, s, tint(r, 3), 'reef', { any: true, squash: q, sink: 0.2 });
  }
  // the hollow that glows: a ring of low rock round a floor of sand, open toward the way she comes and goes
  {
    const f = form('glow'), r = mulberry32(seed * 23 + 43), P = PLACES.glow;
    for (const [a, d, L, H] of [[0.15, 9.5, 7.5, 1.2], [0.85, 10, 7, 1.0], [1.95, 9.5, 7, 0.9], [2.75, 8.6, 7, 1.1], [3.5, 9.6, 7.5, 1.3], [4.25, 10, 7, 1.0], [5.35, 9.6, 7, 0.9], [0, 0.5, 5.2, 0.8]]) {
      const x = P.x + Math.cos(a) * d, z = P.z + Math.sin(a) * d, yaw = a + 1.57 + (r() - 0.5) * 0.5, hx = Math.cos(yaw), hz = Math.sin(yaw);
      slabAt(f, 1, x, z, hx, hz, hz, -hx, L, L * 0.72, H, tint(r, 3), 'reef', 1.9);
    }
    for (const [a, d, s] of [[3.15, 8.4, 3.0], [0.4, 9, 2.8], [4.7, 9.4, 2.6]]) boulder(f, r, P.x + Math.cos(a) * d, P.z + Math.sin(a) * d, s, tint(r, 3), 'reef', { any: true, squash: 0.8, sink: 0.25 });
  }
  // the arch full of fish
  {
    const f = form('window'), r = mulberry32(seed * 23 + 59), P = PLACES.window, A = K.arch, sx = 1.36, sy = 1.3, sz = 1.55;
    const y = Math.min(surf(P.x - 7.5, P.z), surf(P.x + 7.5, P.z), surf(P.x, P.z)) - 0.35;
    put(S.arch, P.x, y, P.z, 0, sx, sy, sz, tint(r, 4), 990);
    f.rocks.push(K.rockRec(A.top, P.x, y, P.z, 0, sx, sy, sz)); f.area += 60; f.r = 11;
    const q = {};
    for (let i = 0; i <= 12; i++) for (const dz of [-1.5, 1.5]) {
      A.point((i / 12) * Math.PI, 0, q);
      const ex = q.dx * sx, ey = q.dy * sy, t = Math.hypot(ex, ey), rr = Math.max(1.7, t * 0.5);
      solid(P.x + q.x * sx + (ex / t) * (rr + 0.2), y + q.y * sy + (ey / t) * (rr + 0.2), P.z + dz, rr, 'arch');
    }
    reef.places.window = { x: P.x, y: y + 3.0, z: P.z, floor: y + 0.35, top: y + A.H * sy, half: A.a * sx, r: P.r };
    f.arch = { x: P.x, y, z: P.z, sx, sy, sz, point: A.point };
    for (const [x, z, L, H] of [[7.5, -254.5, 7, 1.2], [24, -253.5, 6.5, 1.0], [8.5, -270.5, 7, 1.3], [22.5, -271, 7, 1.1]]) { const yaw = r() * 3.1, hx = Math.cos(yaw), hz = Math.sin(yaw); slabAt(f, 1, x, z, hx, hz, hz, -hx, L, L * 0.74, H, tint(r, 3), 'reef', 1.9); }
    for (const [x, z, s] of [[8.2, -257.6, 2.8], [23.9, -266.6, 3.2]]) boulder(f, r, x, z, s, tint(r, 3), 'reef', { any: true, squash: 0.85, sink: 0.3 });
  }
  // the pinnacle
  {
    const f = form('wall', { zone: 'gulf' }), P = PLACES.wall, g = wallGeo(seed * 0.37 % 7), s7 = seed * 0.37 % 7;
    K.stream('pinnacle', g, kit.mat.rock, { range: 130 });
    put(S.pinnacle, P.x, 0, P.z, 0, 1, 1, 1, [1.45, 1.36 + 16, 1.28], 990);
    f.r = 14; f.seed = s7;
    reef.places.wall = { x: P.x, y: -30, z: P.z, r: P.r, crown: WALL.y1,
      // a point on its side, by direction and height, and the way out from there: [x, y, z, nx, nz]
      face: (a, y) => { const R = wallR(a, (y - WALL.y0) / (WALL.y1 - WALL.y0), s7); return [P.x + Math.cos(a) * R, y, P.z + Math.sin(a) * R, Math.cos(a), Math.sin(a)]; } };
    // (one fat ball every few meters down to where nobody goes)
    for (let y = -26.5; y > -92; y -= 7) solid(P.x, y, P.z, lerp(12.4, 9.4, smoothstep(-60, -22, y)), 'wall');
    solid(P.x, WALL.y1 - 5.6, P.z, 7.2, 'wall');
    // the reef's cells count themselves as lying on the seabed: here they hang on the wall
    K.grid.lift(P.x - 16, P.z - 16, P.x + 16, P.z + 16, -35);
  }
  return F;
}

// ---------------------------------------------------------------- the life on it
export function placeLife(K, F) {
  const { putTwin, put, S, kit, rockY, topH, topN, th, surf, frac, rangeK, cards, LOD, seed, animal, green, PAL } = K;
  const pick = (r, l) => l[Math.floor(r() * l.length)], n = new THREE.Vector3(), up = new THREE.Vector3();
  // One thing, at a point, standing along `nrm`. s: for corals the longest side in meters, for the rest times true
  // size. near: hands over to its pictures at half the usual distance (most do: that is what keeps a crowd cheap)
  // (bright: water takes most of a color before it reaches her, so what is seen from forty away is painted stronger)
  let bright = 1;
  const grow = (r, kind, x, y, z, nrm, s, o = {}) => {
    if (/lettuce|star$|fire/.test(kind)) s *= kind === 'coral_fire' ? 0.42 : 0.6; // (those scans turn into slabs when they are blown up)
    const u = r(), yaw = o.yaw ?? r() * 6.283, t = o.tint || pick(r, o.pal || LIVE[kind]), k = bright * (o.k ?? 1) * (0.84 + 0.3 * r()), tall = 0.9 + 0.22 * r(), jit = 0.86 + 0.14 * r();
    if (u >= (o.keep ? Math.max(frac, 0.72) : frac)) return false;
    const co = kind.startsWith('coral_'), sc = co ? (s * M) / Math.max(kit.size[kind].x, kit.size[kind].z, kit.size[kind].y * 0.8) : s * M, tint = [Math.min(3.9, t[0] * k), Math.min(3.9, t[1] * k), Math.min(3.9, t[2] * k)];
    const fade = (co ? 80 : FADE[kind]) * rangeK * jit, dy = co ? kit.size[kind].y * sc * SINK[kind] : 0.03 * sc;
    const px = x - nrm.x * dy, py = y - nrm.y * dy, pz = z - nrm.z * dy;
    if (kit.card[kind]) putTwin(kind, px, py, pz, yaw, sc, sc * (co ? 1 : tall), sc, tint, fade, nrm, co ? 0 : t[3], o.hero ? 0 : 1);
    else put(S[kind], px, py, pz, yaw, sc, sc * tall, sc, [tint[0], tint[1] + 4 * (co ? 0 : t[3]), tint[2]], fade, 0, 0, nrm);
    return true;
  };
  // on whatever rock is under a point (or not at all); spots taken are kept apart
  const taken = [];
  const clear = (x, z, rad) => { for (const t of taken) if (Math.abs(t[0] - x) < t[2] + rad && Math.hypot(t[0] - x, t[1] - z) < t[2] + rad) return false; return true; };
  const onRock = (r, kind, x, z, s, rad, o = {}) => {
    const y = topH(x, z), rock = th.rock;
    if ((!rock && !o.sand) || !clear(x, z, rad)) { r(); return false; }
    topN(x, z, n, 0.3);
    if (n.y < 0.5) return false;
    taken.push([x, z, rad]);
    up.copy(UP).lerp(n, o.lean ?? 0.35).normalize();
    return grow(r, kind, x, y, z, up, s, o);
  };
  // a patch of a kind: a big one with smaller ones crowding round it
  const patch = (r, kind, x, z, cnt, s0, s1, gap, o = {}) => { for (let i = 0; i < cnt; i++) { const a = i * 2.4 + r(), d = i ? gap * Math.sqrt(i) * (0.8 + 0.4 * r()) : 0, s = lerp(s1, s0, Math.pow(i / cnt, 0.6)) * (0.85 + 0.3 * r()); onRock(r, kind, x + Math.cos(a) * d, z + Math.sin(a) * d, s, gap * 0.36, o); } };
  // small life in the gaps, close up only
  const small = (r, f, cnt) => {
    for (let i = 0; i < cnt; i++) {
      const q = pick(r, f.rocks), a = r() * 6.283, d = Math.sqrt(r()) * 0.9, x = q.x + Math.cos(a) * d * q.ex, z = q.z + Math.sin(a) * d * q.ez, k = r();
      onRock(r, k < 0.35 ? 'worms_tree' : k < 0.6 ? 'worms_duster' : k < 0.78 ? 'tunicate_cluster' : 'anemone_giant', x, z, 1 + r() * 0.8, 0.12, { lean: 0.8 });
    }
    for (let i = 0; i < cnt * 0.8; i++) {
      const q = pick(r, f.rocks), a = r() * 6.283, d = 0.9 + r() * 0.35, x = q.x + Math.cos(a) * d * q.ex, z = q.z + Math.sin(a) * d * q.ez;
      const y = topH(x, z);
      green(r, th.rock ? 'algae_rock' : 'algae_sand', x, y, z, lerp(1, 1.9, r()) * M, th.rock ? PAL.algaRed : PAL.alga, 15 + 3 * r());
    }
  };
  // she comes in from the shore and goes home toward it, so here a fan shows its face along the way, not its edge
  const faceWay = (r) => (r() - 0.5) * 1.1 + (r() < 0.5 ? Math.PI : 0);
  // a point somewhere on a slab
  const on = (r, q) => { const a = r() * 6.283, d = Math.sqrt(r()) * 0.82, ox = Math.cos(a) * d * q.ex, oz = Math.sin(a) * d * q.ez; return [q.x + ox * q.c + oz * q.s, q.z - ox * q.s + oz * q.c]; };

  if (F.fans) {
    bright = 1.4;
    const f = F.fans, r = mulberry32(seed * 29 + 11);
    f.rocks.forEach((q, i) => {
      const gold = i % 3 === 1; // whole stands of one color, so the slope has a pattern from far off
      for (let k = 0; k < 9; k++) { const [x, z] = on(r, q); onRock(r, 'sea_fan_purple', x, z, lerp(1.5, 3.3, Math.pow(r(), 1.3)), 0.5, { yaw: faceWay(r), lean: 0.12, hero: k < 1, tint: gold ? LIVE.sea_fan_purple[2] : pick(r, [LIVE.sea_fan_purple[0], LIVE.sea_fan_purple[1], LIVE.sea_fan_purple[3], LIVE.sea_fan_purple[4]]) }); }
      for (let k = 0; k < 7; k++) { const [x, z] = on(r, q); onRock(r, 'sea_plume', x, z, lerp(1.7, 3.3, r()), 0.45, { lean: 0.12 }); }
      for (let k = 0; k < 4; k++) { const [x, z] = on(r, q); onRock(r, k < 2 ? 'sea_whip_a' : 'sea_whip_b', x, z, lerp(1.6, 2.7, r()), 0.35, { lean: 0.15 }); }
      for (let k = 0; k < 3; k++) { const [x, z] = on(r, q); onRock(r, pick(r, ['sponge_tube_yellow', 'sponge_rope_red', 'sponge_vase_azure', 'coral_brain_b', 'sponge_encrusting_orange']), x, z, r() * 0.5 + 0.7, 0.4); }
    });
    small(r, f, 30);
  }
  // between the places: low gardens on the sand of her own way, so there is always something under her worth a look
  {
    const r = mulberry32(seed * 29 + 83); bright = 1.35;
    for (let z = -141, side = 1; z > -412; z -= 5.6) {
      side = -side;
      const x = 3 + side * (4.2 + r() * 8), zz = z + (r() - 0.5) * 5, a0 = r(), b0 = r();
      if (Math.hypot(x + 12, zz + 200) < 15 || Math.hypot(x + 23, zz + 282) < 31 || Math.hypot(x - 35, zz + 365) < 24) continue;
      const kinds = a0 < 0.3 ? ['sea_whip_a', 'sea_whip_a', 'sponge_tube_yellow'] : a0 < 0.55 ? ['sea_plume', 'sea_fan_purple', 'sponge_vase_azure'] : a0 < 0.8 ? ['sponge_rope_red', 'sea_plume', 'sea_whip_b'] : ['sea_fan_purple', 'sea_plume', 'sea_whip_a', 'coral_brain'];
      for (let i = 0; i < 9 + b0 * 7; i++) { const a = r() * 6.283, d = Math.sqrt(r()) * 3.4, kind = kinds[i % kinds.length]; onRock(r, kind, x + Math.cos(a) * d, zz + Math.sin(a) * d * 0.8, kind === 'coral_brain' || kind === 'coral_maze' ? lerp(0.25, 0.6, r()) : lerp(0.7, 1.7, r()) * (kind === 'sponge_barrel' ? 0.6 : 1), 0.35, { sand: true, yaw: faceWay(r), lean: 0.3 }); }
      for (let i = 0; i < 6; i++) { const a = r() * 6.283, d = Math.sqrt(r()) * 4.4, px = x + Math.cos(a) * d, pz = zz + Math.sin(a) * d; const y = topH(px, pz); green(r, 'algae_sand', px, y, pz, lerp(1.1, 2, r()) * M, PAL.alga, 15 + 4 * r()); }
    }
  }
  if (F.garden) {
    bright = 1.65;
    const f = F.garden, r = mulberry32(seed * 29 + 29);
    const heads = ['coral_brain', 'coral_star', 'coral_maze', 'coral_brain_b'];
    f.rocks.forEach((q, i) => {
      const [x, z] = on(r, q);
      // every mound has its own king: a great head, a thicket of staghorn, a table of elkhorn
      if (i % 3 === 0) patch(r, 'coral_staghorn', x, z, 4, 0.7, 1.3, 1.15, { lean: 0.2 });
      else if (i % 3 === 1) patch(r, 'coral_elkhorn', x, z, 4, 0.6, 1.15, 1.5, { lean: 0.2 });
      else patch(r, heads[i % 4], x, z, 5, 0.5, 1.45, 1.35, { lean: 0.6 });
      for (let k = 0; k < 2 + i % 2; k++) { const [a, b] = on(r, q); patch(r, pick(r, ['coral_lettuce', 'coral_pencil', 'coral_pencil', 'coral_star', 'coral_pencil', 'coral_maze']), a, b, 3, 0.35, 0.8, 0.8, { lean: 0.6 }); }
      for (let k = 0; k < 5; k++) { const [a, b] = on(r, q); onRock(r, pick(r, ['sponge_tube_yellow', 'sponge_vase_azure', 'sponge_rope_red', 'sponge_tube_yellow', 'sponge_encrusting_orange']), a, b, lerp(0.9, 1.9, r()), 0.4, { hero: k === 0 }); }
      for (let k = 0; k < 3; k++) { const [a, b] = on(r, q); onRock(r, pick(r, ['sea_fan_purple', 'sea_fan_purple', 'sea_plume', 'sea_whip_a']), a, b, lerp(1.1, 2.1, r()), 0.4, { yaw: faceWay(r), lean: 0.15 }); }
      if (i % 3 !== 1) { const [a, b] = on(r, q); onRock(r, 'sponge_barrel', a, b, lerp(0.7, 1.25, r()), 0.7, { hero: true }); }
    });
    small(r, f, 44);
  }
  if (F.glow) {
    bright = 1.12;
    const f = F.glow, r = mulberry32(seed * 29 + 43), kinds = Object.keys(FLUO);
    f.rocks.forEach((q) => {
      for (let k = 0; k < 4; k++) { const [a, b] = on(r, q), kind = pick(r, kinds), big = kind === 'coral_staghorn' ? 1.1 : 1.0; patch(r, kind, a, b, 3, 0.35, big, 0.85, { pal: FLUO[kind], lean: 0.55 }); }
      for (let k = 0; k < 4; k++) { const [a, b] = on(r, q); onRock(r, pick(r, ['sponge_vase_azure', 'sponge_tube_yellow', 'sponge_vase_azure', 'sea_whip_b']), a, b, lerp(1, 1.9, r()), 0.35, { hero: k === 0 }); }
      for (let k = 0; k < 2; k++) { const [a, b] = on(r, q); onRock(r, 'sea_fan_purple', a, b, lerp(1.2, 2, r()), 0.4, { yaw: faceWay(r), lean: 0.15 }); }
      for (let k = 0; k < 2; k++) { const [a, b] = on(r, q); onRock(r, 'anemone_giant', a, b, lerp(1.2, 1.9, r()), 0.3, { lean: 0.7 }); }
    });
    small(r, f, 60);
  }
  if (F.window) {
    bright = 1.7;
    const f = F.window, r = mulberry32(seed * 29 + 59), A = f.arch, q = {};
    // under the crown and down the inside of the legs: rope sponges and whips hanging, crusts of every color, cups
    for (let i = 0; i < 74; i++) {
      const phi = lerp(0.2, Math.PI - 0.2, r()), dz = (r() - 0.5) * 2 * 1.75 * A.sz * 0.8;
      A.point(phi, 0, q);
      const l = Math.hypot(q.dx, q.dy) || 1; n.set(-q.dx / l, -q.dy / l, 0);
      const crown = Math.sin(phi), kind = pick(r, crown > 0.75 ? ['sponge_rope_red', 'sponge_encrusting_orange', 'sponge_encrusting_orange', 'sea_whip_a', 'sponge_vase_azure'] : ['sponge_encrusting_orange', 'sponge_tube_yellow', 'sponge_rope_red', 'sea_plume', 'sponge_vase_azure']);
      up.copy(n); if (crown < 0.75) up.lerp(UP, 0.25).normalize();
      grow(r, kind, A.x + q.x * A.sx - n.x * 0.55, A.y + q.y * A.sy - n.y * 0.55, A.z + dz, up, lerp(0.8, 1.5, r()), { k: 1.15 });
    }
    // both faces: fans and plumes standing out from the rock like flags
    for (let i = 0; i < 64; i++) {
      const phi = lerp(0.08, Math.PI - 0.08, r()), w = 0.25 + 0.6 * r(), side = r() < 0.5 ? 1 : -1;
      A.point(phi, w, q);
      up.set(0, 0.5, side).normalize();
      grow(r, pick(r, ['sea_fan_purple', 'sea_plume', 'sponge_tube_yellow', 'sponge_encrusting_orange', 'sponge_encrusting_orange', 'sea_whip_a', 'coral_lettuce', 'sponge_rope_red']), A.x + q.x * A.sx, A.y + q.y * A.sy, A.z + side * A.sz * 1.75, up, lerp(0.7, 1.4, r()), {});
    }
    // its roof
    for (let i = 0; i < 46; i++) { const x = A.x + (r() - 0.5) * 17, z = A.z + (r() - 0.5) * 5.4; onRock(r, pick(r, ['sea_fan_purple', 'sea_fan_purple', 'sea_plume', 'sea_whip_a', 'coral_brain', 'coral_star', 'sponge_tube_yellow', 'sponge_barrel']), x, z, lerp(0.8, 1.7, r()), 0.4, { yaw: faceWay(r), lean: 0.2 }); }
    f.rocks.forEach((s, i) => {
      if (!i) return;
      const [x, z] = on(r, s); patch(r, pick(r, ['coral_brain', 'coral_star', 'coral_maze']), x, z, 4, 0.4, 1.2, 1.1, { lean: 0.6 });
      for (let k = 0; k < 9; k++) { const [a, b] = on(r, s); onRock(r, pick(r, ['sea_fan_purple', 'sea_plume', 'sea_whip_a', 'sponge_tube_yellow', 'sponge_vase_azure', 'sponge_rope_red', 'coral_lettuce', 'sponge_encrusting_orange']), a, b, lerp(0.7, 1.7, r()), 0.4, { yaw: faceWay(r) }); }
      if (i % 2) { const [a, b] = on(r, s); onRock(r, 'sponge_barrel', a, b, 1.1, 0.7, { hero: true }); }
    });
    small(r, f, 36);
  }
  if (F.wall) {
    bright = 2.5;
    const f = F.wall, r = mulberry32(seed * 29 + 71), P = PLACES.wall, e = 0.02;
    const at = (a, k, out) => { const R = wallR(a, k, f.seed); return out.set(Math.cos(a) * R, lerp(WALL.y0, WALL.y1, k), Math.sin(a) * R); }, p = new THREE.Vector3(), pa = new THREE.Vector3(), pk = new THREE.Vector3();
    for (let i = 0; i < 520; i++) {
      // most of it on the side she sees, and near the top, where there is light
      const a = Math.PI * 0.86 + (r() + r() - 1) * 2.4, k = 1 - Math.pow(r(), 1.5) * 0.62, pickK = r();
      at(a, k, p); at(a + e, k, pa); at(a, Math.max(0, k - e), pk);
      pa.sub(p); pk.sub(p); n.crossVectors(pk, pa).normalize(); if (n.x * Math.cos(a) + n.z * Math.sin(a) < 0 && n.y < 0.5) n.negate();
      const bands = noise2(a * 3.1, k * 21), kind = k > 0.93
        ? pick(r, ['sea_fan_purple', 'sea_plume', 'sponge_barrel', 'sea_whip_a', 'coral_star', 'sponge_tube_yellow'])
        : bands > 0.12 ? pick(r, ['sponge_tube_yellow', 'sponge_tube_yellow', 'sponge_barrel', 'sponge_encrusting_orange']) : bands > -0.12 ? pick(r, ['sponge_rope_red', 'sponge_rope_red', 'sponge_vase_azure', 'sea_whip_a']) : pick(r, ['sea_fan_purple', 'sponge_vase_azure', 'sponge_encrusting_orange', 'sea_plume', 'sponge_encrusting_orange']);
      // (tubes and barrels turn up toward the light, ropes hang out and down)
      up.copy(n).lerp(UP, kind === 'sponge_encrusting_orange' ? 0 : kind === 'sponge_rope_red' ? -0.25 : kind === 'sponge_barrel' ? 0.62 : 0.42).normalize();
      const s = kind === 'sponge_barrel' ? lerp(1.2, 2.6, pickK) : kind === 'sponge_encrusting_orange' ? lerp(2.4, 5.5, pickK * pickK) : /fan|plume/.test(kind) ? lerp(2.2, 4.6, pickK) : lerp(1.8, 3.8, pickK);
      grow(r, kind, P.x + p.x, p.y, P.z + p.z, up, s, { yaw: kind === 'sea_fan_purple' ? Math.atan2(Math.cos(a), Math.sin(a)) + (r() - 0.5) : undefined, k: 1.12 });
    }
  }
}
