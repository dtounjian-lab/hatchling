// The sand between the reefs. It looked swept: the same ribs from one rock to the next. What lies on real sand lies there for a
// reason: the surge leaves shells and broken coral together in the troughs, grass comes up in a few tufts where a bed once was,
// a colony of garden eels stands where the current is steady. So nothing here is sprinkled. There are drifts, each of one kind, along
// her way and to both sides of it, with bare sand between them. Two draws for all of it (the litter and the eels), the rest are
// more of the animals, stones and tufts that the reef has anyway. Nothing of it is solid, and it has dice of its own, so that not one
// other thing in the sea moved when it came.
import * as THREE from 'three';
import { mulberry32, lerp, smoothstep } from '../core/util.js';
import { M, clusterLOD } from './reefkit.js';
import * as L from './reef-places.js';

// a stretch of drift: open valves, a worn whelk, a sand dollar, sticks of dead coral. About three hundred triangles for two meters.
function litterGeometry(kit) {
  const r = mulberry32(411), P = [], N = [], U = [], I = [];
  // the palest and the darkest spot that a shell has in the picture the animals share: what is only one color is painted from there
  let px = null; const Z = 256;
  try { const c = document.createElement('canvas'); c.width = c.height = Z; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(kit.mat.animals.map.image, 0, 0, Z, Z); px = x.getImageData(0, 0, Z, Z).data; } catch (e) { /* a picture that cannot be read: any spot will do */ }
  const spotOf = (g, sign) => {
    const uv = g.attributes.uv; let k = 0, b = -1e9;
    for (let i = 0; px && i < uv.count; i++) { const o = (Math.min(Z - 1, Math.floor((((uv.getY(i) % 1) + 1) % 1) * Z)) * Z + Math.min(Z - 1, Math.floor((((uv.getX(i) % 1) + 1) % 1) * Z))) * 4, l = sign * (px[o] + px[o + 1] + px[o + 2]); if (l > b) { b = l; k = i; } }
    return [uv.getX(k), uv.getY(k)];
  };
  const shell = spotOf(kit.geo.scallop_bay, 1), chalk = spotOf(kit.geo.conch_queen, 1), old = spotOf(kit.geo.scallop_bay, -1);
  const add = (pos, nor, uv, ix) => { const o = P.length / 3; for (const v of pos) P.push(v); for (const v of nor) N.push(v); for (const v of uv) U.push(v); for (const i of ix) I.push(i + o); };
  // (stretched out along x: a drift is a line, not a heap)
  const spot = () => { const a = r() * 6.283, d = Math.sqrt(r()); return [Math.cos(a) * d * 0.62, Math.sin(a) * d * 0.24]; };
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(), p = new THREE.Vector3(), nm = new THREE.Matrix3(), v = new THREE.Vector3();
  const place = (g, x, y, z, rx, ry, rz, k, uv) => {
    m.compose(p.set(x, y, z), q.setFromEuler(e.set(rx, ry, rz, 'YXZ')), s.set(k, k, k)); nm.getNormalMatrix(m);
    const a = g.attributes, pos = [], nor = [], u = [];
    for (let i = 0; i < a.position.count; i++) { v.fromBufferAttribute(a.position, i).applyMatrix4(m); pos.push(v.x, v.y, v.z); v.fromBufferAttribute(a.normal, i).applyMatrix3(nm).normalize(); nor.push(v.x, v.y, v.z); u.push(uv ? uv[0] : a.uv.getX(i), uv ? uv[1] : a.uv.getY(i)); }
    add(pos, nor, u, g.index ? Array.from(g.index.array) : pos.map((_, i) => i).slice(0, a.position.count));
  };
  // one valve: a ribbed fan with a little depth
  const valve = (() => {
    const R = 7, pos = [0, 0.004, -0.5], uv = [], ix = [];
    for (const [k, h] of [[0.55, 0.2], [1, 0.0]]) for (let i = 0; i < R; i++) { const a = lerp(-1.25, 1.25, i / (R - 1)), l = k * (1 - 0.1 * a * a) * (i % 2 ? 1.05 : 0.97); pos.push(Math.sin(a) * l * 0.62, h * (1 - 0.22 * a * a), -0.5 + Math.cos(a) * l); }
    for (let i = 0; i < R - 1; i++) ix.push(0, 1 + i, 2 + i, 1 + i, 1 + R + i, 2 + R + i, 1 + i, 2 + R + i, 2 + i);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(ix); g.computeVertexNormals(); return g;
  })();
  for (let i = 0; i < 8; i++) { const [x, z] = spot(), k = lerp(0.035, 0.085, r() * r()); place(valve, x, 0.003, z, (r() - 0.5) * 0.5, r() * 6.283, (r() - 0.5) * 0.4, k, shell); }
  // a sand dollar and a half
  const disc = new THREE.SphereGeometry(0.5, 11, 3, 0, 6.2832, 0, Math.PI / 2); disc.scale(1, 0.2, 1);
  for (const [k, sink] of [[0.085, 0], [0.07, 0.35]]) { const [x, z] = spot(); place(disc, x, 0.001 - sink * 0.03, z, sink * 0.6, r() * 6.283, 0.05, k, chalk); }
  // one worn whelk
  if (kit.geo.whelk_lightning) { const g = clusterLOD(kit.geo.whelk_lightning, 5, true), [x, z] = spot(); place(g, x, -0.004, z, 0, r() * 6.283, 0, 0.62); }
  // finger coral, broken off long ago
  const stick = new THREE.CylinderGeometry(0.5, 0.36, 1, 5, 2, true); { const a = stick.attributes.position; for (let i = 0; i < a.count; i++) if (Math.abs(a.getY(i)) < 0.1) a.setX(i, a.getX(i) + 0.55); stick.computeVertexNormals(); }
  for (let i = 0; i < 6; i++) { const [x, z] = spot(), L = lerp(0.03, 0.09, r()); const g = stick.clone(); g.scale(0.014, L, 0.014); place(g, x, 0.004, z, Math.PI / 2 + (r() - 0.5) * 0.25, r() * 6.283, 0, 1, chalk); }
  // and grit
  const chip = new THREE.OctahedronGeometry(0.5, 0); chip.scale(1, 0.4, 0.7);
  for (let i = 0; i < 9; i++) { const [x, z] = spot(); place(chip, x * 1.15, 0.002, z * 1.3, r(), r() * 6.283, r() * 0.5, lerp(0.012, 0.03, r()), i % 3 ? shell : old); }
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

const SHELL = [[1.3, 1.2, 1.05], [1.35, 1.05, 0.85], [1.15, 1.1, 1.1]], EEL = [[1.1, 1.0, 0.72], [0.95, 0.9, 0.7], [1.2, 1.05, 0.8]], DUST = [[0.95, 0.86, 0.7], [0.8, 0.76, 0.66]];
// wayX, busy, spotAt, riverAt: where she goes, and what has to stay as it is (reef-places.js)
export function placeFloor(K) {
  const { S, put, surf, rockY, seed, kit, rangeK, frac, animal, green, rubble, stream, PAL, meadowAt } = K, low = frac < 0.5;
  const r = mulberry32(seed * 31 + 907);
  stream('litter', litterGeometry(kit), kit.mat.animals, { range: 24 * rangeK });
  stream('eel', eelGeometry(kit), kit.mat.soft, { range: 28 * rangeK });
  const open = (x, z, g) => { const y = surf(x, z); if (y > -1.0) return false; for (const [a, b] of [[0, 0], [g, 0], [-g, 0], [0, g], [0, -g]]) if (rockY(x + a, z + b) > y + 0.04) return false; return true; };
  const tint = (l) => { const t = l[Math.floor(r() * l.length)], k = 0.85 + 0.3 * r(); return [t[0] * k, t[1] * k, t[2] * k]; };
  const litter = (x, z, yaw, s) => { const u = r(), t = tint(SHELL); if (u < Math.max(frac, 0.5)) put(S.litter, x, surf(x, z) + 0.004, z, yaw, s * M, s * M, s * M, t, 24 * rangeK); };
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
  return made;
}
