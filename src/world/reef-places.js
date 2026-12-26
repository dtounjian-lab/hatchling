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
import { M, REEF_U } from './reefkit.js';
import { FRY } from './reef-fry.js';
import { HIDE } from '../play/tune.js'; // (only numbers: where a game needs clear sand)
import { MAIN } from '../play/race-course.js'; // (and where the river of the race runs)

export const PLACES = {
  fans: { x: 1, z: -70, r: 19 },
  garden: { x: 2, z: -108, r: 21 },
  glow: { x: 13, z: -172, r: 15 },
  window: { x: 5, z: -256, r: 14 } /* (its opening is on her way, both out and home) */,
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
  sea_fan_purple: [[1.0, 0.26, 0.44, 3], [1.15, 0.62, 0.1, 3], [0.8, 0.09, 0.13, 3], [1.25, 0.4, 0.14, 3], [0.8, 0.52, 1.0, 3], [1.15, 0.95, 0.6, 3]],
  sea_plume: [[1.6, 1.3, 0.8, 2], [1.5, 0.95, 0.3, 2], [1.5, 0.55, 0.72, 2], [1.15, 0.88, 1.35, 3]],
  sea_whip_a: [[1.6, 0.55, 0.48, 2], [1.5, 0.3, 0.24, 2], [1.5, 1.1, 0.25, 2], [1.55, 0.6, 0.18, 2]],
  sea_whip_b: [[1.35, 1.0, 1.45, 3], [1.5, 0.4, 0.82, 2], [1.45, 1.0, 0.35, 2]],
  sponge_barrel: [[1.7, 0.72, 0.45, 2], [1.5, 0.55, 0.58, 2], [1.6, 0.95, 0.8, 4]],
  sponge_tube_yellow: [[1.3, 1.1, 0.7, 4], [1.6, 1.2, 0.18, 2], [1.6, 0.46, 0.18, 2]],
  sponge_vase_azure: [[1.7, 0.46, 0.82, 2], [1.7, 0.68, 0.22, 2], [0.95, 1.35, 0.28, 2], [0.95, 1.05, 1.15, 4]],
  sponge_rope_red: [[1.6, 0.28, 0.22, 2], [1.6, 0.6, 0.14, 2], [1.5, 0.34, 0.76, 2], [1.4, 1.0, 1.5, 3]],
  sponge_encrusting_orange: [[1.6, 0.62, 0.14, 2], [1.5, 0.26, 0.22, 2], [1.5, 1.12, 0.2, 2], [1.4, 0.4, 0.85, 2]],
  anemone_giant: [[1.2, 1.1, 1.0, 4], [0.9, 1.25, 0.9, 4]],
  worms_tree: [[1.3, 1.0, 0.8, 4], [0.7, 0.9, 1.5, 2], [1.5, 0.4, 0.4, 2], [1.4, 1.2, 0.4, 2]],
  worms_duster: [[1.3, 0.9, 0.8, 4]],
  tunicate_cluster: [[0.8, 1.0, 1.4, 4]],
  coral_brain: [[0.27, 0.45, 0.06], [0.44, 0.44, 0.07], [0.2, 0.42, 0.11]],
  coral_brain_b: [[0.32, 0.48, 0.07], [0.5, 0.36, 0.07]],
  coral_maze: [[0.5, 0.22, 0.22], [0.54, 0.34, 0.1], [0.5, 0.2, 0.3]],
  coral_lettuce: [[0.42, 0.48, 0.06], [0.56, 0.22, 0.28], [0.56, 0.36, 0.08]],
  coral_star: [[0.62, 0.27, 0.06], [0.27, 0.46, 0.1], [0.55, 0.4, 0.08]],
  coral_pencil: [[0.58, 0.46, 0.09], [0.4, 0.5, 0.14]],
  coral_fire: [[0.62, 0.38, 0.06]],
  coral_elkhorn: [[0.5, 0.27, 0.07], [0.44, 0.24, 0.08]],
  coral_staghorn: [[0.5, 0.39, 0.19], [0.44, 0.4, 0.22]],
};
// what fluoresces in the hollow: greens, a red like embers, cyan and pink
const FLUO = {
  coral_brain: [[0.14, 0.42, 0.14], [0.1, 0.4, 0.31]], coral_brain_b: [[0.16, 0.44, 0.1]], coral_maze: [[0.62, 0.2, 0.08], [0.12, 0.4, 0.26]], coral_star: [[0.12, 0.44, 0.17], [0.66, 0.24, 0.06]],
  coral_lettuce: [[0.6, 0.14, 0.12], [0.18, 0.44, 0.12]], coral_pencil: [[0.32, 0.44, 0.09]], coral_fire: [[0.62, 0.4, 0.06]], coral_staghorn: [[0.18, 0.4, 0.4], [0.38, 0.44, 0.14]],
};
const SINK = { coral_brain: 0.3, coral_brain_b: 0.3, coral_maze: 0.2, coral_lettuce: 0.12, coral_star: 0.3, coral_pencil: 0.12, coral_fire: 0.1, coral_elkhorn: 0.08, coral_staghorn: 0.1 };
const FADE = { sea_fan_purple: 74, sea_plume: 74, sea_whip_a: 62, sea_whip_b: 58, sponge_barrel: 88, sponge_tube_yellow: 62, sponge_vase_azure: 58, sponge_rope_red: 58, sponge_encrusting_orange: 50, anemone_giant: 24, worms_tree: 12, worms_duster: 14, tunicate_cluster: 13 };
const UP = new THREE.Vector3(0, 1, 0);
// her own line across the reef, out and home (tools/shots/way.js)
export const wayX = (z) => 3 + 2 * smoothstep(-205, -250, z) - 1.5 * smoothstep(-300, -400, z) - 14 * smoothstep(-446, -500, z);
// the spots of the garden game that have to stay clear sand
export const spotAt = (x, z) => { let d = 1e9; for (const L of [HIDE.sites, HIDE.beside]) for (let i = 0; i < L.length; i += 2) d = Math.min(d, Math.hypot(L[i] - x, L[i + 1] - z)); return d; };
// how far from the middle of the race's river: it runs close over the sand, so what stands under it stays low
export const riverAt = (x, z) => { let d = 1e9; for (let i = 0; i < MAIN.length; i++) { const a = MAIN[i], b = MAIN[(i + 1) % MAIN.length], ux = b[0] - a[0], uz = b[2] - a[2], t = Math.max(0, Math.min(1, ((x - a[0]) * ux + (z - a[2]) * uz) / (ux * ux + uz * uz))); d = Math.min(d, Math.hypot(a[0] + ux * t - x, a[2] + uz * t - z)); } return d; };
// taken: the hollow and the arch, and the ground of the garden by the hour, the tune and the plume field
export const busy = (x, z) => Math.hypot(x - PLACES.glow.x, z - PLACES.glow.z) < 13.5 || (Math.abs(z - PLACES.window.z) < 12 && Math.abs(x - PLACES.window.x) < 14) || Math.hypot(x + 12, z + 200) < 15 || Math.hypot(x + 23, z + 282) < 26 || Math.hypot(x - 35, z + 365) < 24;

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
// Its crown is no table: a horn of old reef stands up on the side she comes from, a lower one opposite, a saddle between them, so
// that from far off it is a shape against the light. How high the side stands at k, and which k is at a height
const HORNS = [[2.72, 0.62, 7.0], [5.95, 0.66, 3.6], [4.35, 0.7, -2.4]];
const wallY = (a, k) => { let h = 0; for (const [at, w, up] of HORNS) { const d = Math.atan2(Math.sin(a - at), Math.cos(a - at)); h += up * Math.exp(-((d / w) ** 2)); } return lerp(WALL.y0, WALL.y1, k) + h * smoothstep(0.88, 1, k); };
const wallK = (a, y) => { let lo = 0, hi = 1; for (let i = 0; i < 14; i++) { const m = (lo + hi) / 2; if (wallY(a, m) < y) lo = m; else hi = m; } return (lo + hi) / 2; };
function wallGeo(seed) {
  const N = WALL.seg, R = WALL.rings, pos = [], rk = [], idx = [];
  for (let j = 0; j <= R; j++) {
    const k = Math.pow(j / R, 0.82);
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2, y = wallY(a, k), r = wallR(a, k, seed), above = wallR(a, Math.min(1, k + 0.035), seed);
      pos.push(Math.cos(a) * r, y + (j === R ? 0.9 * fbm2(Math.cos(a) * 2, Math.sin(a) * 2, 2) : 0), Math.sin(a) * r);
      rk.push(1 - 0.4 * smoothstep(0.1, 1.6, above - r), 0); // (dark under a lip)
    }
  }
  pos.push(0, WALL.y1 + 0.2, 0); rk.push(1, 0.25);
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
    const f = form('garden'), r = mulberry32(seed * 23 + 29); // (its south end keeps off the spots of the garden game: see spotAt)
    for (const [x, z, L, H] of [[-5.6, -97, 6.5, 1.0], [-6.2, -104.5, 7.5, 2.0], [-10, -113, 6.4, 1.6], [-13.5, -100, 8, 1.5], [-13, -109.5, 8, 2.2], [9.6, -96, 7, 1.0], [10.4, -103.5, 7.5, 2.1], [17, -91.5, 7.5, 1.4], [17.8, -99, 8, 1.6], [18, -108, 8, 2.3], [25, -103, 8, 1.4], [-22, -104, 8, 1.3]]) {
      const yaw = r() * 3.1, hx = Math.cos(yaw), hz = Math.sin(yaw);
      slabAt(f, 1, x, z, hx, hz, hz, -hx, L, L * (0.72 + 0.2 * r()), H, tint(r, 3), 'reef', 1.8);
    }
    for (const [x, z, s, q] of [[-5.4, -101, 3.4, 1.0], [9.4, -100, 3.6, 1.1], [-9.5, -106, 4.4, 1.0], [14, -106, 4.6, 1.05], [-6, -109, 3.0, 0.9], [7.4, -104.8, 2.8, 0.9]]) boulder(f, r, x, z, s, tint(r, 3), 'reef', { any: true, squash: q, sink: 0.2 });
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
    REEF_U.uAfar.value[0].set(P.x, P.z, 11);
    for (const [x, z, L, H] of [[-8.5, 8.5, 7, 1.2], [8.2, 8.5, 6.5, 1.0], [-6.6, -8, 6, 1.1], [7.4, -9, 7, 1.1]]) { const yaw = r() * 3.1, hx = Math.cos(yaw), hz = Math.sin(yaw); slabAt(f, 1, P.x + x, P.z + z, hx, hz, hz, -hx, L, L * 0.74, H, tint(r, 3), 'reef', 1.9); }
    for (const [x, z, s] of [[-8.6, 3.6, 2.8], [9.2, -4.6, 3.2]]) boulder(f, r, P.x + x, P.z + z, s, tint(r, 3), 'reef', { any: true, squash: 0.85, sink: 0.3 });
  }
  // the way: low islands from the garden to the weed line, so that she is never more than a few lengths from something in bloom
  {
    const f = (F.way = newForm(3, -270, { name: 'way', live: true, dens: 0 })), r = mulberry32(seed * 23 + 71);
    const isle = (x, z, L, H, i, low, patch) => {
      const yaw = r() * 3.1, hx = Math.cos(yaw), hz = Math.sin(yaw);
      slabAt(f, 2, x, z, hx, hz, hz, -hx, L, L * (0.66 + 0.22 * r()), H, tint(r, 3), 'reef', 1.7);
      const q = f.rocks[f.rocks.length - 1]; q.look = i; q.low = low; q.patch = patch;
    };
    const free = (x, z) => !busy(x, z) && K.rockY(x, z) < surf(x, z) + 0.2;
    let i = 0;
    // in the garden game's patch they are small and stand in the widest gaps between its spots
    const gaps = [];
    for (let x = -6; x <= 13; x += 0.5) for (let z = -151; z <= -111; z += 0.5) { const d = spotAt(x, z); if (d > 2.15 && free(x, z)) gaps.push([d, x, z]); }
    gaps.sort((a, b) => b[0] - a[0] || a[2] - b[2] || a[1] - b[1]);
    for (const [d, x, z] of gaps) {
      if (f.rocks.some((q) => Math.hypot(q.x - x, q.z - z) < 4.3)) continue;
      isle(x, z, Math.min(4.4, 2 * (d - 0.95)), 0.3 + 0.16 * r(), i++, Math.abs(x - wayX(z)) < 2.5, true);
    }
    // beyond it all over the water she crosses on the way out, where she goes after her food (x -6 to 30, as the way log has it),
    // so close that the next one is never ten units off; along the way home a low one now and then that she passes right over.
    // Under the weed line it is deep and wide: there they are bigger
    for (let z = -152, row = 0; z > -530; z -= z > -424 ? 7.2 : 8.5, row++) {
      const deep = z < -424, gap = deep ? 11 : 9.6;
      for (let c = row % 2 ? -1.5 : -2; c <= 2.5; c++) {
        const L = (3.8 + 3 * r()) * (deep ? 1.3 : 1);
        for (let t = 0; t < 10; t++) {
          const x = (deep ? wayX(z) + 6 : 6) + c * gap + (r() - 0.5) * 4.4, zz = z + (r() - 0.5) * 3.6, low = Math.abs(x - wayX(zz)) < 2.8 || riverAt(x, zz) < 7;
          if (!free(x, zz) || f.rocks.some((q) => Math.hypot(q.x - x, q.z - zz) < L * 0.5 + q.ex)) continue;
          isle(x, zz, low ? Math.min(L, 4.6) : L, low ? 0.34 + 0.16 * r() : 0.5 + 0.55 * r(), i, low, false); break;
        }
        i++;
      }
    }
  }
  // the first of it: small low rocks in the grass, further apart the nearer to the beach, so that the reef comes to her a little
  // at a time on her first swim (quiet: the fish are not told, or they would all look for homes elsewhere)
  {
    const f = (F.first = newForm(0, -46, { name: 'first', live: true, dens: 0, quiet: true })), r = mulberry32(seed * 23 + 87);
    for (const [x, z, L, H] of [[4.6, -36.5, 2.2, 0.26], [-4.4, -40, 2.7, 0.3], [10.5, -41.5, 3.0, 0.34], [5.0, -45, 3.2, 0.36], [-10.5, -46.5, 3.2, 0.36], [-4.9, -50.5, 3.6, 0.42], [14.5, -50, 3.6, 0.4], [2.6 + 1.6, -53.5, 2.8, 0.32]]) {
      const yaw = r() * 3.1, hx = Math.cos(yaw), hz = Math.sin(yaw);
      slabAt(f, 2, x, z, hx, hz, hz, -hx, L, L * (0.68 + 0.2 * r()), H, tint(r, 3), 'reef', 0);
    }
  }
  // the pinnacle
  {
    const f = form('wall', { zone: 'gulf' }), P = PLACES.wall, g = wallGeo(seed * 0.37 % 7), s7 = seed * 0.37 % 7;
    K.stream('pinnacle', g, kit.mat.rock, { range: 130 });
    put(S.pinnacle, P.x, 0, P.z, 0, 1, 1, 1, [1.45, 1.36 + 16, 1.28], 990);
    f.r = 14; f.seed = s7;
    reef.places.wall = { x: P.x, y: -30, z: P.z, r: P.r, crown: WALL.y1,
      // a point on its side, by direction and height, and the way out from there: [x, y, z, nx, nz]
      face: (a, y) => { const R = wallR(a, wallK(a, y), s7); return [P.x + Math.cos(a) * R, y, P.z + Math.sin(a) * R, Math.cos(a), Math.sin(a)]; } };
    // (one fat ball every few meters down to where nobody goes)
    for (let y = -26.5; y > -92; y -= 7) solid(P.x, y, P.z, lerp(12.4, 9.4, smoothstep(-60, -22, y)), 'wall');
    solid(P.x, WALL.y1 - 5.6, P.z, 7.2, 'wall');
    for (const [a, , up] of HORNS) if (up > 0) { const k = 0.97, R = wallR(a, k, s7) - 2.4; solid(P.x + Math.cos(a) * R, wallY(a, 1) - 3.0, P.z + Math.sin(a) * R, 2.7, 'wall'); }
    REEF_U.uAfar.value[1].set(P.x, P.z, 17);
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
    if (!o.first && u >= (o.keep ? Math.max(frac, 0.72) : Math.max(frac, o.least || 0))) return false; // (first: what a small rock is there for stays on every computer)
    const co = kind.startsWith('coral_'), sc = co ? (s * M) / Math.max(kit.size[kind].x, kit.size[kind].z, kit.size[kind].y * 0.8) : s * M, tint = [Math.min(3.9, t[0] * k), Math.min(3.9, t[1] * k), Math.min(3.9, t[2] * k)];
    const fade = (o.fade || (co ? 80 : FADE[kind])) * rangeK * jit, dy = co ? kit.size[kind].y * sc * SINK[kind] : 0.03 * sc;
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
  const patch = (r, kind, x, z, cnt, s0, s1, gap, o = {}) => { for (let i = 0; i < cnt; i++) { const a = i * 2.4 + r(), d = i ? gap * Math.sqrt(i) * (0.8 + 0.4 * r()) : 0, s = lerp(s1, s0, Math.pow(i / cnt, 0.6)) * (0.85 + 0.3 * r()); onRock(r, kind, x + Math.cos(a) * d, z + Math.sin(a) * d, s, gap * 0.36, o.first ? { ...o, hero: !i, first: !i } : o); } };
  // small life in the gaps, close up only
  const small = (r, f, cnt) => {
    for (let i = 0; i < cnt; i++) {
      const q = pick(r, f.rocks), a = r() * 6.283, d = Math.sqrt(r()) * 0.9, x = q.x + Math.cos(a) * d * q.ex, z = q.z + Math.sin(a) * d * q.ez, k = r();
      onRock(r, k < 0.35 ? 'worms_tree' : k < 0.6 ? 'worms_duster' : k < 0.9 ? 'tunicate_cluster' : 'anemone_giant', x, z, 1 + r() * 0.8, 0.12, { lean: 0.8 });
    }
    for (let i = 0; i < cnt * 0.8; i++) {
      const q = pick(r, f.rocks), a = r() * 6.283, d = 0.9 + r() * 0.35, x = q.x + Math.cos(a) * d * q.ex, z = q.z + Math.sin(a) * d * q.ez;
      const y = topH(x, z);
      green(r, th.rock ? 'algae_rock' : 'algae_sand', x, y, z, lerp(1, 1.9, r()) * M, th.rock ? PAL.algaRed : PAL.alga, 15 + 3 * r());
    }
  };
  // a cloud of small fish over a head of coral (see reef-fry.js)
  const SHOALS = [FRY.chromis, FRY.sergeant, FRY.creole, FRY.wrasse, FRY.chromis, FRY.bluehead];
  const fry = (r, q, j, size = 1) => { const [x, z] = [q.x + (r() - 0.5) * q.ex * 0.5, q.z + (r() - 0.5) * q.ez * 0.5], s = (1.35 + 0.5 * r()) * size; put(S.fry, x, topH(x, z) - 0.1, z, r() * 6.283, s, s, s, SHOALS[j % SHOALS.length], (36 + 6 * r()) * rangeK); };
  // she comes in from the shore and goes home toward it, so here a fan shows its face along the way, not its edge
  const faceWay = (r) => (r() - 0.5) * 1.1 + (r() < 0.5 ? Math.PI : 0);
  // a point somewhere on a slab
  const on = (r, q) => { const a = r() * 6.283, d = Math.sqrt(r()) * 0.82, ox = Math.cos(a) * d * q.ex, oz = Math.sin(a) * d * q.ez; return [q.x + ox * q.c + oz * q.s, q.z - ox * q.s + oz * q.c]; };

  if (F.fans) {
    bright = 1.4;
    const f = F.fans, r = mulberry32(seed * 29 + 11);
    f.rocks.forEach((q, i) => {
      const gold = i % 3 === 1; // whole stands of one color, so the slope has a pattern from far off
      for (let k = 0; k < 9; k++) { const [x, z] = on(r, q); onRock(r, 'sea_fan_purple', x, z, lerp(1.5, 3.3, Math.pow(r(), 1.3)), 0.5, { yaw: faceWay(r), lean: 0.12, hero: k < 1, tint: gold ? LIVE.sea_fan_purple[1] : pick(r, [LIVE.sea_fan_purple[0], LIVE.sea_fan_purple[2], LIVE.sea_fan_purple[3], LIVE.sea_fan_purple[4]]) }); }
      for (let k = 0; k < 7; k++) { const [x, z] = on(r, q); onRock(r, 'sea_plume', x, z, lerp(1.7, 3.3, r()), 0.45, { lean: 0.12 }); }
      for (let k = 0; k < 4; k++) { const [x, z] = on(r, q); onRock(r, k < 2 ? 'sea_whip_a' : 'sea_whip_b', x, z, lerp(1.6, 2.7, r()), 0.35, { lean: 0.15 }); }
      for (let k = 0; k < 5; k++) { const [x, z] = on(r, q); onRock(r, ['sponge_tube_yellow', 'coral_brain_b', 'sponge_encrusting_orange', 'sponge_rope_red', 'sponge_vase_azure'][(i + k) % 5], x, z, r() * 0.5 + 0.8, 0.4); }
    });
    small(r, f, 30);
  }
  // the islands along her way. Six ways to plant one, each with a warm sponge, something yellow, something rose, a lime
  // green or golden coral and a pale tip in it, so that no view of it has one color
  if (F.way) {
    const r = mulberry32(seed * 29 + 83), FAN = LIVE.sea_fan_purple; bright = 1.2;
    const HEAD = [['coral_brain', 0], ['coral_star', 0], ['coral_maze', 2], ['coral_brain_b', 0], ['coral_maze', 0], ['coral_lettuce', 0]];
    F.way.rocks.forEach((q, j) => {
      const i = q.look, k = i % 6, spot = () => on(r, q), p = (kind, s0, s1, rad, o = {}) => { const [a, b] = spot(); return onRock(r, kind, a, b, lerp(s0, s1, r()), rad, o); }, t = (kind, n) => ({ tint: LIVE[kind][n % LIVE[kind].length] });
      const [hk, ht] = HEAD[k], low = q.low ? 0.72 : 1;
      patch(r, hk, q.x + (r() - 0.5) * q.ex * 0.7, q.z + (r() - 0.5) * q.ez * 0.7, q.patch ? 2 : 3, 0.45 * low, (1.1 + 0.4 * r()) * low, 1.05, { ...t(hk, ht), lean: 0.5, first: true });
      for (let n = 0; n < (q.low ? 1 : q.patch ? 2 : 3); n++) p('sea_fan_purple', 1.2, 2.5, 0.4, { tint: FAN[(i + n * (n > 1 ? 3 : 0)) % 6], yaw: faceWay(r), lean: 0.2, first: !n });
      p('sponge_tube_yellow', 1.0 * low, 1.9 * low, 0.35, t('sponge_tube_yellow', k === 4 ? 2 : i % 2));
      p('sponge_rope_red', 0.8 * low, 1.4 * low, 0.35, t('sponge_rope_red', i % 4));
      p('sponge_vase_azure', 1.1, 1.9, 0.3, t('sponge_vase_azure', i % 3));
      for (let n = 0; n < (q.patch ? 1 : 2); n++) p('sponge_encrusting_orange', 1.1, 1.8, 0.4, { ...t('sponge_encrusting_orange', i + n * 2), lean: 0.9 });
      if (k % 2) p('sea_plume', 1.0 * low, 1.8 * low, 0.35, { ...t('sea_plume', i >> 1), lean: 0.2 }); else p('sea_whip_b', 1.2 * low, 2 * low, 0.3, { ...t('sea_whip_b', i >> 1), lean: 0.2 });
      if (k === 2 && !q.low) p('sponge_barrel', 0.6, 0.85, 0.6, t('sponge_barrel', i % 2));
      if (k === 0) p('anemone_giant', 1.2, 1.8, 0.3, { lean: 0.7 });
      if (k === 3) p('worms_tree', 1.4, 2, 0.15, { lean: 0.8 });
      if (j % 2 === 0) { const a = r() * 6.283, x = q.x + Math.cos(a) * q.ex * 1.15, z = q.z + Math.sin(a) * q.ez * 1.15; green(r, 'algae_sand', x, topH(x, z), z, lerp(1.1, 2, r()) * M, PAL.alga, 15 + 4 * r()); }
      fry(r, q, j);
    });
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
      { const [a, b] = on(r, q); onRock(r, 'anemone_giant', a, b, lerp(1.2, 1.9, r()), 0.3, { lean: 0.7 }); }
    });
    small(r, f, 60);
  }
  { const r = mulberry32(seed * 29 + 97); let j = 0; for (const id of ['garden', 'glow', 'fans', 'window']) for (const q of F[id].rocks) if (q.H !== undefined) fry(r, q, j++, id === 'fans' ? 0.9 : 1.1); }
  if (F.window) {
    bright = 1.7;
    const f = F.window, r = mulberry32(seed * 29 + 59), A = f.arch, q = {};
    // under the crown and down the inside of the legs: rope sponges and whips hanging, crusts of every color, cups
    for (let i = 0; i < 60; i++) {
      const phi = lerp(0.2, Math.PI - 0.2, r()), dz = (r() - 0.5) * 2 * 1.75 * A.sz * 0.8;
      A.point(phi, 0, q);
      const l = Math.hypot(q.dx, q.dy) || 1; n.set(-q.dx / l, -q.dy / l, 0);
      const crown = Math.sin(phi), kind = pick(r, crown > 0.75 ? ['sponge_rope_red', 'sponge_encrusting_orange', 'sponge_encrusting_orange', 'sea_whip_a', 'sponge_vase_azure'] : ['sponge_encrusting_orange', 'sponge_tube_yellow', 'sponge_rope_red', 'sea_plume', 'sponge_vase_azure']);
      up.copy(n); if (crown < 0.75) up.lerp(UP, 0.25).normalize();
      grow(r, kind, A.x + q.x * A.sx - n.x * 0.55, A.y + q.y * A.sy - n.y * 0.55, A.z + dz, up, lerp(0.8, 1.5, r()), { k: 1.15 });
    }
    // both faces: fans and plumes standing out from the rock like flags
    for (let i = 0; i < 96; i++) {
      const phi = lerp(0.08, Math.PI - 0.08, r()), w = 0.06 + 0.8 * r() * r(), side = r() < 0.5 ? 1 : -1;
      A.point(phi, w, q);
      up.set(0, 0.5, side).normalize();
      grow(r, pick(r, ['sea_fan_purple', 'sea_fan_purple', 'sea_fan_purple', 'sea_fan_purple', 'sponge_tube_yellow', 'sponge_encrusting_orange', 'sponge_encrusting_orange', 'sponge_vase_azure', 'coral_lettuce', 'sponge_rope_red']), A.x + q.x * A.sx, A.y + q.y * A.sy, A.z + side * A.sz * 1.75, up, lerp(0.7, 1.4, r()), {});
    }
    // its roof
    for (let i = 0; i < 46; i++) { const x = A.x + (r() - 0.5) * 17, z = A.z + (r() - 0.5) * 5.4; onRock(r, pick(r, ['sea_fan_purple', 'sea_fan_purple', 'sea_fan_purple', 'sea_fan_purple', 'coral_brain', 'coral_star', 'sponge_vase_azure', 'sponge_tube_yellow', 'sponge_barrel']), x, z, lerp(0.8, 1.7, r()), 0.4, { yaw: faceWay(r), lean: 0.2 }); }
    f.rocks.forEach((s, i) => {
      if (!i) return;
      const [x, z] = on(r, s); patch(r, pick(r, ['coral_brain', 'coral_star', 'coral_maze']), x, z, 3, 0.4, 1.2, 1.1, { lean: 0.6 });
      for (let k = 0; k < 9; k++) { const [a, b] = on(r, s); onRock(r, pick(r, ['sea_fan_purple', 'sea_fan_purple', 'sea_plume', 'sponge_tube_yellow', 'sponge_vase_azure', 'sponge_rope_red', 'coral_lettuce', 'sponge_encrusting_orange']), a, b, lerp(0.7, 1.7, r()), 0.4, { yaw: faceWay(r) }); }
      if (i % 2) { const [a, b] = on(r, s); onRock(r, 'sponge_barrel', a, b, 1.1, 0.7, { hero: true }); }
    });
    small(r, f, 24);
  }
  if (F.first) {
    bright = 1.35;
    const r = mulberry32(seed * 29 + 41), t = (kind, n) => ({ tint: LIVE[kind][n % LIVE[kind].length] }), HEAD = ['coral_brain_b', 'coral_star'];
    F.first.rocks.forEach((q, i) => {
      const k = lerp(0.55, 1, i / 7), p = (kind, s0, s1, rad, o = {}) => { const [a, b] = on(r, q); return onRock(r, kind, a, b, lerp(s0, s1, r()) * k, rad, o); };
      patch(r, HEAD[i % 2], q.x + (r() - 0.5) * q.ex * 0.6, q.z + (r() - 0.5) * q.ez * 0.6, 2, 0.45 * k, 1.05 * k, 0.8, { lean: 0.5, first: true });
      p('sea_fan_purple', 1.5, 2.1, 0.35, { yaw: faceWay(r), lean: 0.15, first: true, tint: LIVE.sea_fan_purple[[4, 0, 1, 4, 5, 0, 1, 4][i]] });
      if (i % 2) p('sea_plume', 1.1, 1.8, 0.3, { ...t('sea_plume', i >> 1), lean: 0.15 }); else p('sea_whip_a', 1.2, 1.8, 0.3, { ...t('sea_whip_a', i >> 1), lean: 0.15 });
      p('sponge_tube_yellow', 1.1, 1.7, 0.3, t('sponge_tube_yellow', i % 2));
      p('sponge_encrusting_orange', 1.0, 1.6, 0.35, { ...t('sponge_encrusting_orange', i), lean: 0.9 });
      if (i > 1) fry(r, q, i + 1, 0.55 + 0.3 * k);
    });
  }
  if (F.wall) {
    bright = 2.5;
    const f = F.wall, r = mulberry32(seed * 29 + 71), P = PLACES.wall, e = 0.02;
    const at = (a, k, out) => { const R = wallR(a, k, f.seed); return out.set(Math.cos(a) * R, wallY(a, k), Math.sin(a) * R); }, p = new THREE.Vector3(), pa = new THREE.Vector3(), pk = new THREE.Vector3();
    for (let i = 0; i < 520; i++) {
      // most of it on the side she sees, and near the top, where there is light
      const a = Math.PI * 0.86 + (r() + r() - 1) * 2.4, k = 1 - Math.pow(r(), 1.5) * 0.62, pickK = r();
      at(a, k, p); at(a + e, k, pa); at(a, Math.max(0, k - e), pk);
      pa.sub(p); pk.sub(p); n.crossVectors(pk, pa).normalize(); if (n.x * Math.cos(a) + n.z * Math.sin(a) < 0 && n.y < 0.5) n.negate();
      const bands = noise2(a * 3.1, k * 21), kind = k > 0.93
        ? pick(r, ['sea_fan_purple', 'sea_plume', 'sponge_barrel', 'sea_whip_a', 'coral_star', 'sponge_tube_yellow'])
        : bands > 0.12 ? pick(r, ['sponge_tube_yellow', 'sponge_tube_yellow', 'sponge_barrel', 'sponge_encrusting_orange']) : bands > -0.12 ? pick(r, ['sponge_rope_red', 'sponge_rope_red', 'sponge_vase_azure', 'sea_whip_a']) : pick(r, ['sea_fan_purple', 'sponge_vase_azure', 'sponge_encrusting_orange', 'sea_plume', 'sponge_encrusting_orange']);
      // (tubes and barrels turn up toward the light, ropes hang out and down)
      up.copy(n).lerp(UP, kind === 'sponge_encrusting_orange' ? 0 : kind === 'sponge_rope_red' ? -0.25 : kind === 'sponge_barrel' ? 0.86 : 0.42).normalize();
      const s = kind === 'sponge_barrel' ? lerp(1.2, 2.6, pickK) : kind === 'sponge_encrusting_orange' ? lerp(2.4, 5.5, pickK * pickK) : /fan|plume/.test(kind) ? lerp(2.2, 4.6, pickK) : lerp(1.8, 3.8, pickK);
      grow(r, kind, P.x + p.x, p.y, P.z + p.z, up, s, { yaw: kind === 'sea_fan_purple' ? Math.atan2(Math.cos(a), Math.sin(a)) + (r() - 0.5) : undefined, k: 1.12, fade: 104, least: 0.62 }); // (least: it is seen from far off, in pictures of a few triangles, and on a small computer two thirds of it was bare rock)
    }
    // clouds of small ones along its shoulder and before the face she sees
    for (let i = 0; i < 12; i++) { const a = Math.PI * 0.86 + (r() + r() - 1) * 1.9, k = i % 3 ? 0.97 : 0.8 - 0.3 * r(), s = 1.8 + 0.8 * r(); at(a, k, p); put(S.fry, P.x + p.x * (k > 0.9 ? 0.9 : 1.04), p.y - 0.2, P.z + p.z * (k > 0.9 ? 0.9 : 1.04), r() * 6.283, s, s, s, SHOALS[i % SHOALS.length], 42 * rangeK); }
  }
}
