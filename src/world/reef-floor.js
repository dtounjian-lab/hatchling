// The sand between the reefs. It looked swept: the same ribs from one rock to the next. What lies on real sand lies there for a
// reason: the surge leaves shells and broken coral together in the troughs, grass comes up in a few tufts where a bed once was,
// a colony of garden eels stands where the current is steady. So nothing here is sprinkled. There are drifts, each of one kind, along
// her way and to both sides of it, with bare sand between them. Two draws for all of it (the litter and the eels), the rest are
// more of the animals, stones and tufts that the reef has anyway. Nothing of it is solid, and it has dice of its own, so that not one
// other thing in the sea moved when it came.
import * as THREE from 'three';
import { mulberry32, lerp, smoothstep } from '../core/util.js';
import { M } from './reefkit.js';
import { simplified } from '../core/simplify.js';
import * as L from './reef-places.js';
import { FRY } from './reef-fry.js';

// a stretch of drift: open valves, a worn whelk, a sand dollar, sticks of dead coral, twice: the shape she has right beside her (fine:
// rounded, with ribs and tapered ends, for the few within a few lengths of the lens) and the plain one of about three hundred triangles
// beyond. Every piece lies in the same spot in both, so that one can take over from the other.
function litterGeometry(kit, fine) {
  const r = mulberry32(411), P = [], N = [], U = [], I = [];
  // from the palest to the darkest spot that a shell has in the picture the animals share: what is only one color is painted from there
  let px = null; const Z = 256;
  try { const c = document.createElement('canvas'); c.width = c.height = Z; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(kit.mat.animals.map.image, 0, 0, Z, Z); px = x.getImageData(0, 0, Z, Z).data; } catch (e) { /* a picture that cannot be read: any spot will do */ }
  const spotOf = (g, share) => { // (share: 0 the palest, 1 the darkest)
    const uv = g.attributes.uv, l = [];
    for (let i = 0; px && i < uv.count; i++) { const o = (Math.min(Z - 1, Math.floor((((uv.getY(i) % 1) + 1) % 1) * Z)) * Z + Math.min(Z - 1, Math.floor((((uv.getX(i) % 1) + 1) % 1) * Z))) * 4; l.push([px[o] + px[o + 1] + px[o + 2], i]); }
    l.sort((a, b) => b[0] - a[0]); const k = l.length ? l[Math.floor(share * (l.length - 1))][1] : 0;
    return [uv.getX(k), uv.getY(k)];
  };
  const shell = spotOf(kit.geo.scallop_bay, 0), chalk = spotOf(kit.geo.conch_queen, 0), band = spotOf(kit.geo.scallop_bay, 0.25), dark = spotOf(kit.geo.conch_queen, 0.45);
  // (stretched out along x: a drift is a line, not a heap)
  const spot = () => { const a = r() * 6.283, d = Math.sqrt(r()); return [Math.cos(a) * d * 0.62, Math.sin(a) * d * 0.24]; };
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(), p = new THREE.Vector3(), nm = new THREE.Matrix3(), v = new THREE.Vector3();
  const place = (g, x, y, z, rx, ry, rz, k, uv) => {
    m.compose(p.set(x, y, z), q.setFromEuler(e.set(rx, ry, rz, 'YXZ')), s.set(k, k, k)); nm.getNormalMatrix(m);
    const a = g.attributes, at = new Map(); // (only the points that are used)
    for (const i of g.index.array) {
      let o = at.get(i);
      if (o === undefined) { at.set(i, (o = P.length / 3)); v.fromBufferAttribute(a.position, i).applyMatrix4(m); P.push(v.x, v.y, v.z); v.fromBufferAttribute(a.normal, i).applyMatrix3(nm).normalize(); N.push(v.x, v.y, v.z); U.push(uv ? uv[0] : a.uv.getX(i), uv ? uv[1] : a.uv.getY(i)); }
      I.push(o);
    }
  };
  const mesh = (pos, ix) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(ix); g.computeVertexNormals(); return g; };
  // one valve, hinge at the back: a scallop's fan with its ribs, or the smooth oval of a clam. In two parts, so that the lines of its
  // growth can have a color of their own
  const valve = (ribs) => {
    const R = fine ? 17 : 7, rows = fine ? [0.2, 0.45, 0.6, 0.86, 1] : [0.55, 1], pos = [0, 0.03, -0.5], ix = [], lines = [], wide = ribs ? 1.25 : 1.5;
    for (const k of rows) for (let i = 0; i < R; i++) {
      const t = i / (R - 1) * 2 - 1, a = t * wide, rib = ribs ? (i % 2 ? -1 : 1) : 0, l = k * (ribs ? 1 - 0.16 * t * t + 0.02 * rib * k : 1 - 0.3 * t * t), arch = (1 - k * k) * 0.3 + 0.02;
      pos.push(Math.sin(a) * l * (ribs ? 0.62 : 0.74), arch * (1 - 0.3 * t * t) + (fine ? 0.022 * rib * (0.3 + 0.7 * k) : 0), -0.5 + (ribs ? 1 : 0.86) * Math.cos(a) * l);
    }
    for (let i = 0; i < R - 1; i++) { ix.push(0, 1 + i, 2 + i); for (let j = 0; j < rows.length - 1; j++) { const o = 1 + j * R + i; (fine && j % 2 ? lines : ix).push(o, o + R, o + R + 1, o, o + R + 1, o + 1); } }
    const g = mesh(pos, [...ix, ...lines]), h = g.clone(); g.setIndex(ix); h.setIndex(lines); return [g, h];
  };
  const fan = valve(true), clam = valve(false);
  for (let i = 0; i < 8; i++) { const [x, z] = spot(), k = lerp(0.035, 0.085, r() * r()), rx = (r() - 0.5) * 0.34, ry = r() * 6.283, rz = (r() - 0.5) * 0.3; (i % 3 === 2 ? clam : fan).forEach((g, n) => { if (g.index.count) place(g, x, 0.001, z, rx, ry, rz, k, n && i % 4 !== 3 ? band : i % 4 === 3 ? chalk : shell); }); }
  // a sand dollar and a half
  const disc = new THREE.SphereGeometry(0.5, fine ? 20 : 9, fine ? 4 : 2, 0, 6.2832, 0, Math.PI / 2); disc.scale(1, 0.2, 1);
  for (const [k, sink] of [[0.085, 0], [0.07, 0.35]]) { const [x, z] = spot(); place(disc, x, 0.001 - sink * 0.03, z, sink * 0.6, r() * 6.283, 0.05, k, chalk); }
  // one whelk in its stripes
  if (kit.geo.whelk_lightning) { const w = kit.geo.whelk_lightning, g = simplified(w, (fine ? 620 : 96) / (w.index.count / 3), fine ? 0.02 : 0.2), [x, z] = spot(); place(g, x, -0.004, z, 0, r() * 6.283, 0, 0.42); }
  // finger coral, broken off long ago: a little bent, thicker at the knuckles, worn round at both ends
  const stick = (() => {
    const R = fine ? 6 : 4, rows = fine ? [[-0.5, 0.45], [-0.46, 0.88], [-0.26, 1.05], [-0.04, 0.86], [0.2, 1.06], [0.46, 0.66], [0.5, 0.35]] : [[-0.5, 0.8], [0, 1], [0.5, 0.6]], pos = [], ix = [];
    for (const [y, w] of rows) for (let i = 0; i < R; i++) { const a = i / R * 6.2832; pos.push(Math.cos(a) * 0.5 * w + 0.6 * (1 - 4 * y * y), y, Math.sin(a) * 0.5 * w); }
    for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < R; i++) { const a = j * R + i, b = j * R + (i + 1) % R; ix.push(a, a + R, b, b, a + R, b + R); }
    if (fine) for (const [o, d] of [[0, 1], [(rows.length - 1) * R, -1]]) for (let i = 1; i < R - 1; i++) ix.push(o, o + (d > 0 ? i : i + 1), o + (d > 0 ? i + 1 : i));
    return mesh(pos, ix);
  })();
  for (let i = 0; i < 6; i++) { const [x, z] = spot(), L = lerp(0.035, 0.1, r()), g = stick.clone(), w = 0.0075 + 0.004 * (i % 3) / 2; g.scale(w, L, w); g.computeVertexNormals(); place(g, x, 0.004, z, Math.PI / 2 + (r() - 0.5) * 0.25, r() * 6.283, 0, 1, chalk); }
  // and grit
  const chip = (() => { const g = fine ? new THREE.IcosahedronGeometry(0.5, 0) : new THREE.OctahedronGeometry(0.5, 0), a = g.attributes.position, on = new Map(), pos = [], ix = []; for (let i = 0; i < a.count; i++) { const k = [a.getX(i), a.getY(i), a.getZ(i)].map((c) => c.toFixed(3)).join(); if (!on.has(k)) { on.set(k, pos.length / 3); pos.push(a.getX(i), a.getY(i) * 0.4, a.getZ(i) * 0.7); } ix.push(on.get(k)); } return mesh(pos, ix); })();
  for (let i = 0; i < 9; i++) { const [x, z] = spot(), a = r(), b = r() * 6.283, c = r() * 0.5, k = lerp(0.012, 0.03, r()); if (fine || i % 2 === 0) place(chip, x * 1.15, 0.002, z * 1.3, a, b, c, k, i % 3 ? shell : dark); }
  return finish(P, N, U, I, null, 0.12);
}

// One garden eel: a hand high, bent into the current, its tail in its burrow. Thirty-odd triangles. It sways, and when she comes
// near it goes down backward into the sand (High and Medium, as the worms do).
function eelGeometry(kit) {
  const src = kit.geo.sea_whip_b || kit.geo.sea_whip_a, up = src.attributes.position; let k = 0; for (let i = 0; i < up.count; i++) if (up.getY(i) < up.getY(k)) k = i;
  const uv = [src.attributes.uv.getX(k), src.attributes.uv.getY(k)], P = [], N = [], U = [], I = [], W = [], H = 0.3, S = 7, Q = 5;
  for (let j = 0; j <= S; j++) {
    const t = j / S, y = t < 0.8 ? t * H : H * (0.8 + 0.2 * Math.sin((t - 0.8) / 0.2 * 1.3)), z = 0.03 * t * t + (t > 0.7 ? 0.05 * Math.pow((t - 0.7) / 0.3, 1.6) : 0), w = 0.0085 * (t > 0.99 ? 0.35 : t > 0.8 ? 1.3 : 0.75 + 0.4 * t), lean = t > 0.75 ? (t - 0.75) * 5 : 0.1;
    for (let i = 0; i < Q; i++) { const a = (i / Q) * 6.283, c = Math.cos(a), s = Math.sin(a); P.push(c * w, y - s * w * Math.sin(lean), z + s * w * Math.cos(lean)); N.push(c, -s * Math.sin(lean) + 0.15, s * Math.cos(lean)); U.push(uv[0], uv[1]); W.push(0.055 * t * t, 1, 0, 1); }
    if (j < S) for (let i = 0; i < Q; i++) { const a = j * Q + i, b = j * Q + ((i + 1) % Q); I.push(a, a + Q, b, b, a + Q, b + Q); }
  }
  return finish(P, N, U, I, W, H, H * 1.05);
}
function finish(P, N, U, I, W, h, down = 0) {
  const g = new THREE.BufferGeometry(), n = P.length / 3, w = new Float32Array(n * 4), root = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { for (let k = 0; k < 4; k++) w[i * 4 + k] = W ? W[i * 4 + k] : k === 3 ? 1 : 0; root[i * 3] = P[i * 3]; root[i * 3 + 1] = P[i * 3 + 1] - down; root[i * 3 + 2] = P[i * 3 + 2]; }
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  g.setAttribute('aW', new THREE.BufferAttribute(w, 4)); g.setAttribute('aRoot', new THREE.BufferAttribute(root, 3)); g.setAttribute('aH', new THREE.BufferAttribute(new Float32Array(n).fill(h), 1));
  g.setIndex(I); g.computeBoundingBox();
  return g;
}

const SHELL = [[1.3, 1.2, 1.05], [1.35, 1.05, 0.85], [1.15, 1.1, 1.1]], EEL = [[1.1, 1.0, 0.72], [0.95, 0.9, 0.7], [1.2, 1.05, 0.8]], DUST = [[0.95, 0.86, 0.7], [0.8, 0.76, 0.66]], STAR = [[1.4, 0.62, 0.3], [1.35, 0.85, 0.35]];
// wayX, busy, spotAt, riverAt: where she goes, and what has to stay as it is (reef-places.js)
export function placeFloor(K) {
  const { S, put, surf, rockY, seed, kit, rangeK, frac, animal, green, rubble, stream, PAL, meadowAt } = K, low = frac < 0.5;
  const r = mulberry32(seed * 31 + 907);
  // (which of the two shapes of a drift she sees: they share a few steps, so that the plain one is gone while the fine one still covers it)
  const NEAR = low ? 4 : 5;
  stream('litterFine', litterGeometry(kit, true), kit.mat.animals, { range: NEAR, mode: 'hi' });
  stream('litter', litterGeometry(kit, false), kit.mat.animals, { range: 24 * rangeK, from: NEAR - 1.5 });
  stream('eel', eelGeometry(kit), kit.mat.soft, { range: 28 * rangeK });
  let top = -1.0; // (how near under the surface it may lie)
  const open = (x, z, g) => { const y = surf(x, z); if (y > top) return false; for (const [a, b] of [[0, 0], [g, 0], [-g, 0], [0, g], [0, -g]]) if (rockY(x + a, z + b) > y + 0.04) return false; return true; };
  const tint = (l) => { const t = l[Math.floor(r() * l.length)], k = 0.85 + 0.3 * r(); return [t[0] * k, t[1] * k, t[2] * k]; };
  const litter = (x, z, yaw, s, lit = 1) => { const u = r(), t = tint(SHELL).map((v) => v * lit); if (u < Math.max(frac, 0.5)) { put(S.litterFine, x, surf(x, z) + 0.004, z, yaw, s * M, s * M, s * M, t, NEAR); put(S.litter, x, surf(x, z) + 0.004, z, yaw, s * M, s * M, s * M, t, 24 * rangeK); } };
  // what goes with it, all lying the way the drift lies
  const kinds = {
    shells(x, z, a, c, s) {
      const n = 2 + Math.floor(r() * 3);
      for (let i = 0; i < n; i++) { const u = (i - (n - 1) / 2) * 1.9 + (r() - 0.5) * 0.8, v = (r() - 0.5) * 0.9, px = x + c * u - s * v, pz = z + s * u + c * v; if (open(px, pz, 0.5)) litter(px, pz, -a + (r() - 0.5) * 0.7, lerp(0.8, 1.25, r())); }
      for (let i = 0; i < 4; i++) { const u = (r() - 0.5) * 5, v = (r() - 0.5) * 1.6; rubble(r, x + c * u - s * v, z + s * u + c * v, 0.1 + 0.22 * r() * r(), tint(DUST)); }
      if (r() < 0.4) { const k = r(); animal(r, k < 0.5 ? 'conch_fighting' : k < 0.8 ? 'conch_queen' : 'whelk_lightning', x + (r() - 0.5) * 2, surf(x, z) - 0.01, z + (r() - 0.5) * 2, r() * 6.283, lerp(1.0, 1.5, r()) * M); }
    },
    grass(x, z, a, c, s) {
      const n = 5 + Math.floor(r() * 6);
      for (let i = 0; i < n; i++) { const d = Math.pow(r(), 0.7) * 2.6, b = r() * 6.283, u = Math.cos(b) * d * 1.5, v = Math.sin(b) * d * 0.6, px = x + c * u - s * v, pz = z + s * u + c * v; if (open(px, pz, 0.3)) green(r, r() < 0.7 ? 'seagrass_turtle_b' : 'seagrass_manatee', px, surf(px, pz), pz, lerp(0.55, 1.05, 1 - d / 2.8) * M, PAL.grass, 34 + 8 * r()); }
      if (r() < 0.45) animal(r, 'sea_star_cushion', x + c * 2.6, surf(x + c * 2.6, z + s * 2.6) - 0.01, z + s * 2.6, r() * 6.283, lerp(1, 1.4, r()) * M);
    },
    stars(x, z, a, c, s) {
      const n = 2 + Math.floor(r() * 2);
      for (let i = 0; i < n; i++) { const u = (i - (n - 1) / 2) * lerp(1.4, 2.6, r()), v = (r() - 0.5) * 1.8, px = x + c * u - s * v, pz = z + s * u + c * v; if (open(px, pz, 0.4)) animal(r, 'sea_star_cushion', px, surf(px, pz) - 0.01, pz, r() * 6.283, lerp(0.8, 1.35, r()) * M); }
      litter(x + 0.4, z - 0.3, -a, lerp(0.7, 1, r()));
    },
    eels(x, z, a) {
      const n = Math.round(lerp(13, 22, r()) * (low ? 0.6 : 1));
      for (let i = 0; i < n; i++) { const b = i * 2.4 + r() * 0.8, d = 0.42 * Math.sqrt(i + 0.6) * (0.85 + 0.4 * r()), px = x + Math.cos(b) * d * 1.35, pz = z + Math.sin(b) * d; if (!open(px, pz, 0.3)) continue; const k = lerp(0.9, 1.6, r()) * M; put(S.eel, px, surf(px, pz) - 0.02, pz, 1.4 + (r() - 0.5) * 0.7, k * 1.15, k, k * 1.15, tint(EEL), 28 * rangeK * (0.85 + 0.15 * r())); }
    },
    tubes(x, z, a, c, s) {
      for (let i = 0; i < 3; i++) { const px = x + (r() - 0.5) * 1.6, pz = z + (r() - 0.5) * 1.6, k = lerp(1.0, 1.5, r()) * M; rubble(r, px + 0.15, pz, 0.25 + 0.2 * r(), tint(DUST)); if (r() < Math.max(frac, 0.6)) put(S.worms_duster, px, surf(px, pz) - 0.01, pz, r() * 6.283, k, k, k, tint(PAL.worm), 20 * rangeK); }
      if (r() < 0.6) animal(r, 'sea_cucumber', x + c * 1.8, surf(x + c * 1.8, z + s * 1.8), z + s * 1.8, r() * 6.283, lerp(1, 1.4, r()) * M);
    },
  };
  const channelX = (z) => 0.4 + 1.5 * Math.sin((z + 37) * 0.15); // (the clear way through the grass: reef.js)
  let eels = 0, was = '';
  const made = [];
  for (let z = -17, i = 0; z > -455; z -= 3.6 + 2.2 * r(), i++) {
    // (one near her way, then one further out, on alternate sides. In the channel through the grass, along its middle)
    const mid = lerp(channelX(z), L.wayX(z), smoothstep(-70, -90, z)), side = i & 1 ? 1 : -1, far = i % 3 ? 0.8 + 3.4 * r() : 5 + 8 * r(), x = mid + side * (z < -36 && z > -62 ? far * 0.35 : far), u = r();
    const a = (r() - 0.5) * 0.9 + 0.35 * Math.sin(z * 0.07), c = Math.cos(a), s = Math.sin(a);
    if (!open(x, z, 1.0) || L.busy(x, z) || L.spotAt(x, z) < 1.8) continue;
    const m = meadowAt(x, z); if (m > 0.35) continue;
    let kind = u < 0.42 ? 'shells' : u < 0.62 ? 'grass' : u < 0.77 ? 'stars' : u < 0.92 ? 'eels' : 'tubes';
    if (kind === 'eels' && (eels >= 11 || z > -40 || !open(x, z, 2.1) || L.riverAt(x, z) < 2)) kind = 'shells';
    if (kind === was && kind !== 'shells') kind = 'shells';
    if (kind === 'grass' && z < -330) kind = 'stars';
    if (kind === 'eels') eels++;
    was = kind; made.push([kind, +x.toFixed(1), +z.toFixed(1)]);
    kinds[kind](x, z, a, c, s);
  }
  // Her first strokes, from the wash to the first grass: here the sand was bare. What the sea brings in lies close by her way, most of
  // it in the two hollows on either side of the bar: drifts of small shells, sprigs of torn weed as the swell left them, a star now and
  // then, and over it clouds of small fish. (After the rest, so that nothing else moved)
  top = -0.12;
  const lie = new THREE.Vector3(), weed = (x, z) => { const a = r() * 6.283; if (!open(x, z, 0.1)) return; lie.set(Math.cos(a), 0.42, Math.sin(a)).normalize(); green(r, r() < 0.6 ? 'algae_sand' : 'seagrass_manatee', x, surf(x, z) + 0.02, z, lerp(0.3, 0.55, r()) * M, r() < 0.5 ? PAL.algaRed : PAL.grass, 22 + 4 * r(), lie); };
  const drift = (x, z, a, few = 0) => { const n = Math.max(1, 2 + Math.floor(r() * 2.2) - few); for (let i = 0; i < n; i++) { const u = (i - (n - 1) / 2) * 1.15 + (r() - 0.5) * 0.5, v = (r() - 0.5) * 0.7, px = x + Math.cos(a) * u - Math.sin(a) * v, pz = z + Math.sin(a) * u + Math.cos(a) * v; if (open(px, pz, 0.3)) litter(px, pz, -a + (r() - 0.5) * 0.7, lerp(0.5, 0.85, r()), 0.82); } };
  for (let z = -3.6, i = 0; z > -39; z -= 1.9 + r(), i++) {
    const side = i & 1 ? 1 : -1, crest = Math.exp(-(((z + 29) / 3) ** 2)), x = lerp(0.3, channelX(z), smoothstep(-24, -34, z)) + side * (0.75 + 0.9 * r());
    drift(x, z, (r() - 0.5) * 0.7, crest > 0.5 ? 1 : 0);
    if (r() < 0.6 - 0.4 * crest) drift(-x - side * (1 + 2.4 * r()), z - 1 + r(), (r() - 0.5) * 0.7);
    for (let k = 0; k < 2; k++) weed(x - side * (1.4 + 3 * r()), z + (r() - 0.5) * 2.4);
    if (z < -8 && i % 3 === 0) { const X = -side * (0.8 + 1.2 * r()), Z = z - 0.8; if (open(X, Z, 0.3)) animal(r, 'sea_star_cushion', X, surf(X, Z) - 0.01, Z, r() * 6.283, lerp(0.42, 0.62, r()) * M, STAR); }
  }
  for (const [x, z, s, k] of [[2.1, -17.5, 0.34, 'sergeant'], [-2.4, -21, 0.42, 'chromis'], [2.9, -24.5, 0.46, 'sergeant'], [-1.9, -27.5, 0.38, 'bluehead'], [2.2, -32, 0.44, 'chromis'], [-3.0, -35, 0.55, 'sergeant'], [2.7, -38, 0.6, 'chromis']]) put(S.fry, x, surf(x, z) - 0.02, z, r() * 6.283, s, s, s, FRY[k], (30 + 6 * r()) * rangeK);
  return made;
}
