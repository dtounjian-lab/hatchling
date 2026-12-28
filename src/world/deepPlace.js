// The drop at the end of the shelf: the wall going down into black, spires of rock far out in front of the glow,
// small cold lights on the wall and over the floor, a string of light that leads down, and at the bottom the bones
// of a whale with something lying among them.
//
// Built once behind the title (load), placed anew for each life (layout), drawn only near the brink (update). No lamps:
// what can be seen is a silhouette, a rim of blue from above, or shines by itself. The numbers of the mood stand at the
// top; what decides the scare is in creatures/deep.js.
import * as THREE from 'three';
import { U, FOG_UNIFORMS } from '../core/shared.js';
import { mulberry32, clamp, lerp, smoothstep, ridged2, noise2, damp } from '../core/util.js';
import { groundHeight, groundNormal, seabedNormal, seabedY } from './terrain.js';
import { DROP, brinkZ } from './deepGround.js';
import { addCollider } from './colliders.js';
import { GLOW, WATER, glowInDome, glowOver, surfaceLost, NOSKY, deepMaterial, sheet, join, curve, quiet } from '../creatures/deepKit.js';

export const MOOD = {
  near: 120, // nothing of all this is drawn from further away than this from the brink
  // the water: what one looks into upward, level and downward, at the brink and at the bottom
  up: [[0.0045, 0.036, 0.062], [0.001, 0.0102, 0.0195]],
  mid: [[0.0009, 0.0092, 0.0165], [0.0003, 0.0033, 0.0066]],
  down: [[0.0002, 0.0019, 0.0042], [0.0001, 0.0009, 0.002]],
  clear: [0.034, 0.0142, 0.0125], // how fast red, green and blue die per unit (lower: one sees further)
  sky: [0.16, 0.46, 0.72], skyAt: [0.48, 0.3], // the faint light from above on rock and shell, its strength at the brink and at the bottom
  under: [0.02, 0.07, 0.1], // and from below
  lamp: 0.08, // what is left of the sea's own small light at the lens (it whitened the ooze)
  glow: 0.62, heart: [0.008, 0.105, 0.112], edge: [0.003, 0.018, 0.052], glowOut: 118, glowDeep: -214, // the glow: how strong, its colors, how far in front of her it stays, how deep it hangs
  exp: 1.32, // the lens a little further open than the sea's own abyss: dark, but never blind
};

const ROCK = /* glsl */ `
  {
    vec3 p = vWPos, n = normalize(vWNrm); if (!gl_FrontFacing) n = -n;
    // beds of limestone, one on the other, under a black crust that has flaked off here and there
    float bed = vnoise(vec2(p.y * 0.55 + vnoise(p.xz * 0.06) * 3.0, 3.7)) * 0.6 + vnoise(vec2(p.y * 1.9 + vnoise(p.xz * 0.13) * 2.0, 9.1)) * 0.4;
    float crust = smoothstep(0.34, 0.62, vnoise(vec2(p.x + p.z * 0.7, p.y) * 0.21) * 0.6 + vnoise(vec2(p.x - p.z, p.y * 1.4) * 0.77) * 0.4);
    vec3 c = mix(vec3(0.34, 0.35, 0.36), vec3(0.16, 0.17, 0.19), bed) * mix(1.0, 0.42, crust);
    // ooze has settled on whatever faces up, pale as ash
    float lie = smoothstep(0.42, 0.8, n.y + (vnoise(p.xz * 0.9) - 0.5) * 0.35);
    c = mix(c, vec3(0.27, 0.28, 0.28), lie * 0.85);
    diffuseColor.rgb = c;
  }`;

// ---------------------------------------------------------------- the wall
// a point of the wall: x along it, s beyond the brink, k 0..1 down to the foot, and how far the rock stands out there
function wallAt(x, s, k) {
  const z = brinkZ(x) - s, y = groundHeight(x, z);
  const e = 1.2, hx = groundHeight(x + e, z) - groundHeight(x - e, z), hz = groundHeight(x, z + e) - groundHeight(x, z - e);
  let nx = -hx, ny = 2 * e, nz = -hz; const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
  const steep = (1 - smoothstep(0.25, 0.85, ny)) * smoothstep(0, 7, s), ends = smoothstep(-0.5, 3.5, s) * smoothstep(1, 0.93, k);
  // buttresses and gullies, and the beds standing out as ledges with a hollow under each
  const rib = ridged2(x * 0.045 + 3, y * 0.012, 2), fine = ridged2(x * 0.14, y * 0.1 + z * 0.05, 2);
  const q = y / 8.5 + 0.5 * noise2(x * 0.03, y * 0.02) + 0.17 * noise2(x * 0.21, 4), f = q - Math.floor(q), ledge = smoothstep(0.0, 0.62, f) * (1 - smoothstep(0.8, 1, f));
  const out = lerp(-1.6, 1.5 + (Math.pow(rib, 3) * 7 + fine * 2.2 + ledge * 2.6) * steep, ends);
  return [x + nx * out, y + ny * out * 0.55, z + nz * out];
}
// Its rows: close together over the brink, where the rock comes up out of the sand, and from there on spread evenly along the rock, not along the map:
// most of the wall is nearly upright. The same rows for all of it (each stretch had its own, and between two stretches the rock stood open)
const TOP = [-3, -1.6, -0.6, 0.2, 0.9, 1.7, 2.6, 3.8, 5.2];
function wallRows(nk) {
  const L = [[0, TOP[TOP.length - 1]]], X = [-180, -120, -60, 0, 60, 120, 180]; let acc = 0;
  for (let s = L[0][1] + 0.5; s <= DROP.run + 6; s += 0.5) { let d = 0; for (const x of X) d += Math.hypot(0.5, groundHeight(x, brinkZ(x) - s) - groundHeight(x, brinkZ(x) - s + 0.5)) / X.length; acc += d; L.push([acc, s]); }
  const S = [...TOP]; let i = 1;
  for (let j = 1; j <= nk; j++) { const t = (j / nk) * acc; while (i < L.length - 1 && L[i][0] < t) i++; const [a0, s0] = L[i - 1], [a1, s1] = L[i]; S.push(lerp(s0, s1, clamp((t - a0) / Math.max(1e-4, a1 - a0), 0, 1))); }
  return S;
}
function wallGeometry(x0, x1, nx, S) {
  const n = S.length - 1, g = sheet(nx, n, (u, v, i, j) => wallAt(lerp(x1, x0, u), S[j], j / n));
  g.deleteAttribute('uv');
  return g;
}
// (two stretches meet in one light, too)
function sew(a, b, nx) {
  const A = a.attributes.normal, B = b.attributes.normal, W = nx + 1;
  for (let i = 0, j = nx; i < A.count; i += W, j += W) { _v.set(A.getX(i) + B.getX(j), A.getY(i) + B.getY(j), A.getZ(i) + B.getZ(j)).normalize(); A.setXYZ(i, _v.x, _v.y, _v.z); B.setXYZ(j, _v.x, _v.y, _v.z); }
}
// The last sand before the brink, on a grid that follows it: a step to each unit. The sea floor's own is one of four, set square to the map: where it went
// down behind the rock the edge between the two was a row of great flat teeth
function brinkSand(x0, x1) {
  const nx = Math.round((x1 - x0) / 2), S = []; for (let s = -18; s < -6; s += 1.5) S.push(s); for (let s = -6; s <= 6; s += 0.75) S.push(s);
  const g = sheet(nx, S.length - 1, (u, v, i, j) => { const x = lerp(x1, x0, u), s = S[j], z = brinkZ(x) - s; return [x, lerp(seabedY(x, z), groundHeight(x, z), smoothstep(-18, -13, s)) + 0.02 - 0.5 * smoothstep(3, 6, s), z]; });
  // (where the two run through each other it lies in the light as the coarse one does: one saw a ragged seam across the sand)
  const N = g.attributes.normal, A = g.attributes.position;
  for (let i = 0; i < N.count; i++) { const x = A.getX(i), z = A.getZ(i); groundNormal(x, z, _v); seabedNormal(x, z, _n).lerp(_v, smoothstep(-11, -5, brinkZ(x) - z)).normalize(); N.setXYZ(i, _n.x, _n.y, _n.z); }
  return g;
}

// How far out to sea the drawn rock stands at (x, y): a table of cells of two by two, from its steep parts only (the terrace is ground).
// The rounded stones that stop her lie a little behind the rock, and the lens found its way in between: a white wall across the picture
function faceOf(walls) {
  const W = 212, H = 78, X0 = -212, Y0 = -248, T = new Float32Array(W * H).fill(1e9), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3(), q = new THREE.Vector3();
  for (const m of walls) {
    const P = m.geometry.attributes.position, I = m.geometry.index, N = I ? I.count : P.count;
    for (let i = 0; i < N; i += 3) {
      a.fromBufferAttribute(P, I ? I.getX(i) : i); b.fromBufferAttribute(P, I ? I.getX(i + 1) : i + 1); c.fromBufferAttribute(P, I ? I.getX(i + 2) : i + 2);
      n.copy(b).sub(a).cross(q.copy(c).sub(a)).normalize(); if (Math.abs(n.y) > 0.7) continue;
      for (let u = 0; u <= 4; u++) for (let v = 0; v <= 4 - u; v++) {
        const x = a.x + ((b.x - a.x) * u + (c.x - a.x) * v) / 4, y = a.y + ((b.y - a.y) * u + (c.y - a.y) * v) / 4, z = a.z + ((b.z - a.z) * u + (c.z - a.z) * v) / 4;
        const k = Math.floor((x - X0) / 2) + W * Math.floor((y - Y0) / 2); if (k >= 0 && k < T.length && z < T[k]) T[k] = z;
      }
    }
  }
  return (x, y) => { const i = Math.floor((x - X0) / 2), j = Math.floor((y - Y0) / 2); return i < 0 || j < 0 || i >= W || j >= H ? 1e9 : T[i + W * j]; };
}

// ... and how high it stands at (x, z), seen from above: at the middle of each cell of one by one. The lens looks over the brink at her, and the rock
// stands up to five in front of the ground that the sums know of
function topOf(walls) {
  const X0 = -212, Z0 = -1150, W = 424, H = 112, T = new Float32Array(W * H).fill(-1e9);
  for (const m of walls) {
    const P = m.geometry.attributes.position, I = m.geometry.index;
    for (let i = 0; i < I.count; i += 3) {
      const a = I.getX(i), b = I.getX(i + 1), c = I.getX(i + 2), ax = P.getX(a), az = P.getZ(a), bx = P.getX(b) - ax, bz = P.getZ(b) - az, cx = P.getX(c) - ax, cz = P.getZ(c) - az, D = bx * cz - cx * bz; if (Math.abs(D) < 1e-6) continue;
      const i0 = Math.ceil(Math.min(ax, ax + bx, ax + cx) - X0 - 0.5), i1 = Math.floor(Math.max(ax, ax + bx, ax + cx) - X0 - 0.5), j0 = Math.ceil(Math.min(az, az + bz, az + cz) - Z0 - 0.5), j1 = Math.floor(Math.max(az, az + bz, az + cz) - Z0 - 0.5);
      for (let j = Math.max(0, j0); j <= Math.min(H - 1, j1); j++) for (let k = Math.max(0, i0); k <= Math.min(W - 1, i1); k++) {
        const x = X0 + k + 0.5 - ax, z = Z0 + j + 0.5 - az, u = (x * cz - cx * z) / D, v = (bx * z - x * bz) / D; if (u < 0 || v < 0 || u + v > 1) continue;
        const y = P.getY(a) + (P.getY(b) - P.getY(a)) * u + (P.getY(c) - P.getY(a)) * v; if (y > T[k + W * j]) T[k + W * j] = y;
      }
    }
  }
  return (x, z) => {
    const u = x - X0 - 0.5, v = z - Z0 - 0.5, i = Math.floor(u), j = Math.floor(v); if (i < 0 || j < 0 || i >= W - 1 || j >= H - 1) return -1e9;
    const k = i + W * j, a = T[k], b = T[k + 1], c = T[k + W], d = T[k + W + 1]; if (Math.min(a, b, c, d) < -1e8) return Math.max(a, b, c, d);
    return lerp(lerp(a, b, u - i), lerp(c, d, u - i), v - j);
  };
}

// ---------------------------------------------------------------- a spire, one unit high and about a third across
function spireGeometry(nu, nv) {
  const r = curve([[0, 0.33], [0.12, 0.25], [0.35, 0.17], [0.6, 0.125], [0.82, 0.085], [0.95, 0.05], [1, 0]]);
  const g = sheet(nu, nv, (u, v) => {
    const a = u * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    const bed = Math.sin(v * 41 + 1.5 * noise2(c * 0.7 + 4, s * 0.7)) * 0.5 + 0.5;
    const R = r(v) * (0.72 + 0.62 * ridged2(c * 0.55 + 5, s * 0.55 + v * 1.1, 2) + 0.16 * bed * (1 - v) + 0.14 * noise2(c * 2 + 9, s * 2 + v * 6));
    return [c * R + 0.05 * noise2(v * 2.2, 1.7), v, s * R + 0.05 * noise2(v * 2.2, 8.7)];
  }, {}, true);
  g.deleteAttribute('uv');
  return g;
}

// ---------------------------------------------------------------- what is left of a whale (about 27 long, head toward +z)
function bonesGeometry(fine) {
  const parts = [], nr = fine ? 14 : 7, ns = fine ? 7 : 5;
  const tube = (P, R, n, m, flat = 1) => { // P(t) -> [x, y, z], R(t) thickness
    const T = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), N = new THREE.Vector3(), B = new THREE.Vector3();
    parts.push(sheet(m, n, (u, v) => {
      a.set(...P(Math.max(0, v - 0.01))); b.set(...P(Math.min(1, v + 0.01))); T.subVectors(b, a).normalize();
      N.set(0, 0, 1); B.crossVectors(T, N).normalize(); N.crossVectors(B, T).normalize();
      const c = Math.cos(u * 6.2832), s = Math.sin(u * 6.2832), r = R(v), p = P(v);
      return [p[0] + (B.x * c + N.x * s * flat) * r, p[1] + (B.y * c + N.y * s * flat) * r, p[2] + (B.z * c + N.z * s * flat) * r];
    }, {}, true));
  };
  const spineY = (z) => 1.5 + 0.7 * Math.sin((z + 14) * 0.13) - 0.055 * Math.max(0, -z - 4) ** 1.2;
  // the ribs, still standing: tallest a third of the way back, some snapped
  for (let i = 0; i < 11; i++) for (const sd of [-1, 1]) {
    const z = 5.2 - i * 1.32, big = [0.62, 0.86, 1, 1, 0.97, 0.92, 0.85, 0.77, 0.68, 0.58, 0.46][i], cut = sd > 0 ? [1, 1, 0.62, 1, 1, 1, 1, 0.45, 1, 1, 1][i] : [1, 1, 1, 1, 1, 0.7, 1, 1, 1, 0.5, 1][i];
    const H = 6.4 * big, W = 3.5 * big, lean = -0.7 - 0.09 * i, splay = 0.25 * noise2(i * 3.1, sd * 5);
    // (the carcass sank belly up: the spine lies in the ooze and the ribs reach up like the frames of a boat)
    tube((t) => { const v = t * cut, a = v * 2.5; return [sd * (0.45 + W * Math.sin(a) * (1 + splay * v)), spineY(z) - 0.6 + H * (1 - Math.cos(a)) * 0.56, z + lean * v * v]; }, (t) => lerp(0.155, 0.07, t) * (0.75 + 0.5 * Math.sin(Math.min(1, t * 1.25) * Math.PI)) * (0.7 + 0.5 * big) * (t > 0.97 ? 0.4 : 1), nr, ns, 1.7);
  }
  // the spine: a string of blocks with their wings
  for (let i = 0; i < 24; i++) {
    const z = 6.6 - i * 0.98, k = 1 - Math.max(0, i - 11) * 0.055, y = spineY(z) - 1.0;
    tube((t) => [0.12 * noise2(i, 3), y, z - 0.4 + t * 0.78], (t) => (0.5 + 0.12 * Math.abs(t * 2 - 1)) * k * (t < 0.02 || t > 0.98 ? 0.5 : 1), fine ? 4 : 2, fine ? 10 : 6);
    for (const sd of [-1, 1]) tube((t) => [sd * (0.4 + t * 1.15) * k, y + 0.1 - t * 0.25, z + 0.1 * t], (t) => lerp(0.16, 0.05, t) * k, 1, 4, 2.4);
  }
  // the skull: a long wedge, and the two great arches of the lower jaw, wide open to the side
  parts.push(sheet(fine ? 14 : 8, fine ? 12 : 6, (u, v) => {
    const a = u * 6.2832, w = lerp(1.75, 0.22, Math.pow(v, 0.75)) * (v < 0.02 ? 0.35 : 1), h = lerp(1.0, 0.16, Math.pow(v, 0.6)) * (v < 0.02 ? 0.35 : 1), c = Math.cos(a), s = Math.sin(a);
    return [c * w * (1 - 0.25 * Math.exp(-(((v - 0.3) / 0.12) ** 2)) * Math.abs(c)), 0.75 + s * h * (s > 0 ? 1 : 0.7) + 1.1 * v * v * 0.4, 7.4 + v * 7.2];
  }, {}, true));
  for (const sd of [-1, 1]) tube((t) => [sd * (1.7 + 2.6 * Math.sin(t * Math.PI * 0.86)), 0.35 + 1.5 * Math.sin(t * Math.PI) * (sd > 0 ? 1.2 : 0.35), 7.2 + t * 8.2], (t) => lerp(0.34, 0.16, t), fine ? 12 : 6, ns);
  const g = join(parts); g.deleteAttribute('uv'); return g;
}

// ---------------------------------------------------------------- tubeworms, a clump of them
function wormsGeometry(fine) {
  const R = mulberry32(77), parts = [], n = fine ? 16 : 9;
  for (let i = 0; i < n; i++) {
    const a = R() * 6.283, d = Math.sqrt(R()) * 0.55, h = 0.7 + R() * 1.1, bx = Math.cos(a) * d, bz = Math.sin(a) * d, lx = Math.cos(a) * (0.25 + 0.5 * R()), lz = Math.sin(a) * (0.25 + 0.5 * R()), r0 = 0.028 + R() * 0.02;
    parts.push(sheet(5, 6, (u, v) => { const t = v < 0.7 ? v / 0.7 : 1 + ((v - 0.7) / 0.3) * 0.16, w = v < 0.72 ? 1 : v < 0.8 ? 1.9 : v < 0.95 ? 2.3 : 0.2, c = Math.cos(u * 6.283), s = Math.sin(u * 6.283); return [bx + lx * t * t + c * r0 * w, h * t, bz + lz * t * t + s * r0 * w]; }, { aTip: [1, (u, v) => (v > 0.71 ? 1 : 0)] }, true));
  }
  const g = join(parts); g.deleteAttribute('uv'); return g;
}

// ---------------------------------------------------------------- the small cold lights
const LIGHT_VERT = /* glsl */ `
uniform float uTime; uniform float uPx; uniform float uOut; uniform float uAll; uniform vec4 uTrail; uniform vec4 uFogExt; uniform vec4 uTouch;
attribute vec4 aL; attribute vec3 aC; varying vec3 vC; varying float vA;
void main(){
  // aL: a random number, its size, which kind (0 on rock, 1 the string that leads down, 2 round the bones), how far along the string
  vec3 p = position; float s = aL.x, kind = aL.z;
  if (kind > 0.5 && kind < 1.5) p += vec3(sin(uTime * 0.23 + s * 40.0), sin(uTime * 0.31 + s * 23.0) * 0.8, cos(uTime * 0.19 + s * 31.0)) * 0.55;
  vec4 mv = modelViewMatrix * vec4(p, 1.0); float d = length(mv.xyz);
  // they go out one after another, the farthest first, and come back the other way round
  float order = 0.8 * (1.0 - clamp(d / 110.0, 0.0, 1.0)) + 0.2 * s;
  float on = smoothstep(uOut - 0.03, uOut + 0.005, order);
  float br = 0.62 + 0.38 * sin(uTime * (0.35 + s * 0.8) + s * 60.0);
  if (kind > 0.5 && kind < 1.5) {
    // a pulse runs down the string, again and again: that way
    float run = fract(aL.w * 3.0 - uTime * 0.16); br = 0.5 + 1.9 * pow(run, 9.0) + 0.16 * sin(uTime * 1.3 + s * 50.0);
    on *= smoothstep(uTrail.x, uTrail.x - 0.03, aL.w) * smoothstep(uTrail.y - 0.04, uTrail.y, aL.w) * uTrail.z;
  }
  if (kind > 1.5) on *= uTrail.w;
  // (whatever swims by wakes the ones beside it)
  br += 1.6 * smoothstep(5.0, 1.0, distance(p, uTouch.xyz)) * uTouch.w;
  // (the string can be seen from further off than anything else: it is there to be followed)
  bool str = kind > 0.5 && kind < 1.5; vC = aC * br * on * (str ? 1.0 : uAll) * exp(-uFogExt.rgb * d * (str ? 0.3 : 0.55));
  float px = aL.y * uPx / max(d, 0.5);
  vA = min(1.0, px * px / 2.6); // (smaller than a dot: dimmer, not smaller, or they would flicker)
  gl_PointSize = clamp(px, 1.6, 46.0) ; if (on < 0.003) gl_PointSize = 0.0;
  gl_Position = projectionMatrix * mv; if (on < 0.003) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`;
const LIGHT_FRAG = /* glsl */ `
varying vec3 vC; varying float vA;
void main(){
  float d = length(gl_PointCoord - 0.5) * 2.0; if (d > 1.0) discard;
  float a = (exp(-d * d * 9.0) + 0.16 * exp(-d * d * 2.6) * (1.0 - d)) * vA;
  gl_FragColor = vec4(vC * a, a);
}`;

const _v = new THREE.Vector3(), _n = new THREE.Vector3(), _w = new THREE.Vector3(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _col = new THREE.Color();
const TRAIL = 110;

export class DeepPlace {
  constructor(game) {
    this.game = game;
    this.group = new THREE.Group(); this.group.name = 'the drop'; this.group.visible = false;
    game.scene.add(this.group);
    GLOW.uDGlowC.value.setRGB(...MOOD.heart); GLOW.uDGlowE.value.setRGB(...MOOD.edge);
    glowInDome(game.atmos); glowOver(game.terrain.mat, 80, 230); surfaceLost(game.water.mesh.material);
    this.seed = null; this.k = 0; this.ready = false;
    this.out = 0; this.outWant = 0; this.outRate = 0.2; // the lights gone out: how far that has got
    this.bones = new THREE.Vector3(0, -240, -1210); this.bonesYaw = 0;
    this.path = []; // the way the string of light takes, a point per light
    this.spires = [];
    this.leg = 0; this.legWant = 0; this.trail = 0; this.trailWant = 0; this.lit = 0; this.litWant = 0;
    this.heart = 0; // an extra breath of the glow, for the director
  }

  async load(T) {
    const fine = T.id !== 'low', mid = T.id === 'medium', G = this.group, beat = () => new Promise((r) => setTimeout(r, 0));
    const rock = (this.rock = deepMaterial({ color: 0xffffff, roughness: 1, side: THREE.FrontSide }, {
      key: 'deeprock', rim: 0, detail: { scale: 1.6, strength: 0.55, far: 26 }, behind: [80, 230],
      fragDiffuse: ROCK,
    }));
    // the wall, in stretches of 60 so that only what is in front of her is drawn
    // (as fine for all of them: on Low, with half as many, the brink and the ledges were flat plates)
    const nx = 26, S = wallRows(44), walls = [];
    for (let x = -210; x < 210; x += 60) { const m = quiet(new THREE.Mesh(wallGeometry(x, x + 60, nx, S), rock)); m.name = 'deep wall'; G.add(m); if (walls.length) sew(walls[walls.length - 1].geometry, m.geometry, nx); walls.push(m); await beat(); }
    for (let x = -210; x < 210; x += 60) { const m = quiet(new THREE.Mesh(brinkSand(x, x + 60), this.game.terrain.mat)); m.name = 'deep lip'; G.add(m); }
    this.face = faceOf(walls); this.top = topOf(walls);
    // rounded, for whoever swims into it (behind the rock that is drawn, a little)
    for (let x = -216; x <= 216; x += 11) for (let j = 0; j < 14; j++) {
      const s = lerp(1, DROP.run - 4, j / 13), z = brinkZ(x) - s, y = groundHeight(x, z), e = 1.5;
      const hz = (groundHeight(x, z + e) - groundHeight(x, z - e)) / (2 * e), hx = (groundHeight(x + e, z) - groundHeight(x - e, z)) / (2 * e), l = Math.hypot(hx, 1, hz);
      if (l < 1.7) continue; // (the terrace is ground like any other)
      const r = 11, cx = x + (hx / l) * (r - 2.6), cz = z + (hz / l) * (r - 2.6); let cy = y - (1 / l) * (r - 2.6);
      // (at the brink such a ball stood out of the flat floor behind it, three to five high and seen by nobody: whoever came low over the sand, on her way down, was held up by it)
      for (let i = -10; i <= 10; i += 2.5) for (let k = brinkZ(cx + i) + 1; k < cz + r; k++) { const q = r * r - i * i - (k - cz) * (k - cz); if (q > 0) cy = Math.min(cy, groundHeight(cx + i, k) + 0.2 - Math.sqrt(q)); }
      addCollider(cx, cy, cz, r);
    }
    // the spires, in two rows, one behind the other, thicker and lower toward her
    const R = mulberry32(4711), list = [];
    const plant = (x, z, h, w) => list.push({ x, z, h, w, r: R() * 6.283, tx: (R() - 0.5) * 0.12, tz: (R() - 0.5) * 0.12 });
    for (const [x, z, h, w] of [[-58, -1166, 74, 58], [44, -1158, 52, 46], [96, -1186, 88, 62], [-128, -1178, 64, 56], [8, -1236, 96, 60], [-86, -1262, 112, 66], [70, -1272, 104, 58], [150, -1246, 84, 60], [-172, -1240, 92, 64], [-30, -1318, 118, 70], [34, -1328, 92, 52], [118, -1336, 122, 74], [-122, -1340, 100, 66], [-8, -1176, 26, 30], [62, -1206, 30, 34], [-100, -1212, 34, 40]]) plant(x, z, h, w);
    const inst = quiet(new THREE.InstancedMesh(spireGeometry(fine ? 22 : 12, fine ? 26 : 14), rock, list.length)); inst.name = 'deep spires'; inst.frustumCulled = false;
    list.forEach((o, i) => {
      const y = groundHeight(o.x, o.z) - 5;
      inst.setMatrixAt(i, _m.compose(_p.set(o.x, y, o.z), _q.setFromEuler(_e.set(o.tx, o.r, o.tz)), _s.set(o.w, o.h, o.w)));
      const prof = curve([[0, 0.3], [0.12, 0.24], [0.35, 0.165], [0.6, 0.12], [0.82, 0.08], [1, 0.03]]);
      for (let k = 0; k < 12; k++) { const v = (k + 0.4) / 12, r = Math.max(1.5, prof(v) * o.w); _v.set(0, v, 0).applyMatrix4(_m); addCollider(_v.x, _v.y, _v.z, r, 1.25); }
      this.spires.push({ x: o.x, z: o.z, r: o.w * 0.2, top: y + o.h });
    });
    G.add(inst); await beat();
    // the bones
    const bone = deepMaterial({ color: 0xffffff, roughness: 0.85, side: THREE.DoubleSide }, {
      key: 'deepbone', rim: 0.5, uniforms: { uWake: (this.wake = { value: 0 }) },
      fragHead: 'uniform float uWake;',
      fragDiffuse: `{ float a = vnoise(vObj.xz * 1.7 + vObj.y) * 0.6 + vnoise(vObj.zy * 5.3) * 0.4; diffuseColor.rgb = mix(vec3(0.4, 0.38, 0.32), vec3(0.13, 0.135, 0.125), smoothstep(0.3, 0.75, a)) * mix(0.55, 1.0, smoothstep(0.2, 2.6, vObj.y)); }`,
      // (mats of something that lives on bones, and shines)
      fragEmissive: `{ float a = vnoise(vObj.zy * 2.1 + 3.0) * 0.55 + vnoise(vObj.xz * 6.1) * 0.45; float m = smoothstep(0.5, 0.78, a) * smoothstep(4.6, 0.6, vObj.y); totalEmissiveRadiance += vec3(0.012, 0.2, 0.2) * m * (0.2 + 0.7 * uWake) * (0.75 + 0.25 * sin(uTime * 0.7 + vObj.z)); }`,
    });
    this.bonesMesh = quiet(new THREE.Mesh(bonesGeometry(fine), bone)); this.bonesMesh.name = 'whale bones'; G.add(this.bonesMesh);
    // tubeworms where the seeps are
    const worm = deepMaterial({ color: 0xffffff, roughness: 0.55 }, {
      key: 'deepworm', rim: 0.4, vertexHead: 'attribute float aTip; varying float vTip;',
      vertexTransform: 'vTip = aTip; { float w = position.y; transformed.x += sin(uTime * 0.7 + position.z * 3.0 + instanceMatrix[3].x) * 0.05 * w * w; transformed.z += cos(uTime * 0.6 + position.x * 3.0 + instanceMatrix[3].z) * 0.04 * w * w; }',
      fragHead: 'varying float vTip;', fragDiffuse: 'diffuseColor.rgb = mix(vec3(0.66, 0.64, 0.58) * (0.8 + 0.2 * sin(vObj.y * 40.0)), vec3(0.5, 0.03, 0.04), smoothstep(0.4, 0.6, vTip));',
      fragEmissive: 'totalEmissiveRadiance += vec3(0.16, 0.008, 0.012) * smoothstep(0.4, 0.6, vTip) * (0.7 + 0.3 * sin(uTime * 0.9 + vWPos.x * 2.0));',
    });
    this.worms = quiet(new THREE.InstancedMesh(wormsGeometry(fine), worm, fine ? 26 : 14)); this.worms.name = 'tubeworms'; G.add(this.worms);
    this.seeps = [];
    { // five seeps at the foot of the wall and on the terrace, a few clumps at each
      const n = this.worms.count, per = n / 5;
      const spots = [[-22, 62], [34, 66], [-84, 64], [92, 60], [6, 21]];
      for (let i = 0; i < n; i++) {
        const [sx, so] = spots[Math.min(4, Math.floor(i / per))], a = R() * 6.283, d = 0.6 + R() * 3.4, x = sx + Math.cos(a) * d, z = brinkZ(sx) - so + Math.sin(a) * d;
        this.worms.setMatrixAt(i, _m.compose(_p.set(x, groundHeight(x, z) - 0.08, z), _q.setFromEuler(_e.set(0, R() * 6.283, 0)), _s.setScalar(0.9 + R() * 0.9)));
      }
      for (const [sx, so] of spots) { const z = brinkZ(sx) - so; this.seeps.push(new THREE.Vector3(sx, groundHeight(sx, z), z)); }
      this.worms.computeBoundingSphere();
    }
    await beat();
    // the lights: on the wall, on the spires, over the floor, on the string that leads down, round the bones
    const nWall = fine ? 420 : 240, nFloor = fine ? 420 : 240, nBones = 60, N = nWall + nFloor + TRAIL + nBones;
    const pos = new Float32Array(N * 3), L = new Float32Array(N * 4), C = new Float32Array(N * 3);
    this.nFix = nWall + nFloor;
    for (let i = 0; i < this.nFix; i++) {
      const wall = i < nWall, a = R();
      let x = lerp(-190, 190, R()), s = wall ? lerp(1, DROP.run, Math.pow(R(), 0.8)) : DROP.run + 4 + R() * 215, z, y, up;
      if (wall && a < 0.55) { x = lerp(-190, 190, Math.floor(R() * 26) / 26) + (R() - 0.5) * 7; s = clamp(s, 3, DROP.run) + (R() - 0.5) * 3; } // (colonies)
      z = brinkZ(x) - s; y = groundHeight(x, z); up = wall ? 0.4 + R() * 5.5 : 0.3 + Math.pow(R(), 3) * 16;
      if (wall) { const e = 1.2, hz = groundHeight(x, z + e) - groundHeight(x, z - e); z -= Math.min(6, Math.abs(hz)) * 0.8 * (0.4 + R()); }
      pos.set([x, y + up, z], i * 3);
      const big = R() < 0.07;
      L.set([R(), big ? 0.75 + R() * 0.5 : 0.2 + R() * 0.24, 0, 0], i * 4);
      const h = R(); _col.setRGB(...(h < 0.62 ? [0.1, 0.62, 1.0] : h < 0.88 ? [0.08, 0.95, 0.74] : h < 0.96 ? [0.42, 0.3, 1.1] : [1.1, 0.42, 0.12])).multiplyScalar(big ? 0.9 : 1.25);
      C.set([_col.r, _col.g, _col.b], i * 3);
    }
    for (let i = this.nFix; i < N; i++) {
      const t = i < this.nFix + TRAIL, k = t ? (i - this.nFix) / (TRAIL - 1) : 0;
      L.set([R(), t ? 0.62 + 0.5 * R() : 0.16 + R() * 0.2, t ? 1 : 2, k], i * 4);
      _col.setRGB(...(t ? [0.2, 0.95, 1.0] : [0.12, 0.85, 0.85])).multiplyScalar(t ? 1.5 : 1.0); C.set([_col.r, _col.g, _col.b], i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aL', new THREE.BufferAttribute(L, 4)); g.setAttribute('aC', new THREE.BufferAttribute(C, 3));
    const LU = (this.lu = { uTime: U.uTime, uPx: { value: 600 }, uOut: { value: -1 }, uAll: { value: 1 }, uTrail: { value: new THREE.Vector4(0, 0, 0, 0) }, uTouch: { value: new THREE.Vector4() }, uFogExt: WATER.uFogExt });
    this.lights = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: LU, vertexShader: LIGHT_VERT, fragmentShader: LIGHT_FRAG }));
    this.lights.name = 'cold lights'; this.lights.frustumCulled = false; this.lights.renderOrder = 7; G.add(this.lights);
    this.ready = true;
  }

  // ---------------------------------------------------------------- this life's bottom: where the bones lie
  layout(seed) {
    if (!this.ready || seed === this.seed) return;
    this.seed = seed;
    const R = mulberry32((seed ^ 0xdee9) >>> 0);
    for (let t = 0; t < 60; t++) {
      const x = lerp(-52, 52, R()), z = lerp(-1192, -1226, R());
      if (t < 59 && this.spires.some((s) => Math.hypot(s.x - x, s.z - z) < s.r * 1.6 + 15)) continue;
      this.bones.set(x, 0, z); break;
    }
    this.bones.y = groundHeight(this.bones.x, this.bones.z);
    this.bonesYaw = R() * 6.283;
    const m = this.bonesMesh; m.position.copy(this.bones); m.position.y -= 0.1; m.rotation.set(0, this.bonesYaw, 0);
    // (it lies along the slope it lies on)
    const dx = Math.sin(this.bonesYaw), dz = Math.cos(this.bonesYaw), a = groundHeight(this.bones.x + dx * 9, this.bones.z + dz * 9), b = groundHeight(this.bones.x - dx * 9, this.bones.z - dz * 9);
    m.rotation.order = 'YXZ'; m.rotation.x = -Math.atan2(a - b, 18); m.updateMatrixWorld();
    // what is to be found lies between the ribs
    this.find = new THREE.Vector3(0, 0, 0.6).applyMatrix4(m.matrixWorld); this.find.y = Math.max(this.find.y, groundHeight(this.find.x, this.find.z)) + 1.15;
    const P = this.lights.geometry.attributes.position, n0 = this.nFix + TRAIL;
    for (let i = n0; i < P.count; i++) { const r = 2 + Math.sqrt(R()) * 11, an = R() * 6.283, x = this.bones.x + Math.cos(an) * r, z = this.bones.z + Math.sin(an) * r; P.setXYZ(i, x, groundHeight(x, z) + 0.2 + R() * R() * 5, z); }
    P.needsUpdate = true;
    this.leg = this.legWant = this.trail = this.trailWant = this.lit = this.litWant = 0;
    this.lead(0);
  }
  // the string of light: from over the brink at x0 down the wall, along the terrace, down again and out to the bones
  lead(x0, y0 = -62) {
    this.x0 = x0 = clamp(x0, -150, 150);
    const B = this.bones, bz = brinkZ(x0), tx = lerp(x0, B.x, 0.45), fx = lerp(x0, B.x, 0.72), f = (x, s, up) => { const z = brinkZ(x) - s; return new THREE.Vector3(x, groundHeight(x, z) + up, z); };
    const pts = [
      new THREE.Vector3(x0, y0, bz + 44), new THREE.Vector3(x0 - 3, Math.min(-78, y0 - 20), bz + 16), new THREE.Vector3(x0, -100, bz - 9), f(lerp(x0, tx, 0.2), 15, 17), f(lerp(x0, tx, 0.6), 21, 6), f(tx, 23, 5),
      f(lerp(tx, fx, 0.4), 27, 9), f(lerp(tx, fx, 0.7), 39, 26), f(fx, 54, 12), new THREE.Vector3(lerp(fx, B.x, 0.55), 0, lerp(brinkZ(fx) - 64, B.z, 0.5)), new THREE.Vector3(B.x, 0, B.z),
    ];
    for (const p of pts) p.y = p.y === 0 ? groundHeight(p.x, p.z) + 11 : Math.max(p.y, groundHeight(p.x, p.z) + 4);
    pts[pts.length - 1].copy(this.find || B).y += 2.2;
    const c = new THREE.CatmullRomCurve3(pts, false, 'centripetal'), P = this.lights.geometry.attributes.position, R = mulberry32(91);
    this.path.length = 0;
    for (let i = 0; i < TRAIL; i++) {
      const p = c.getPointAt(i / (TRAIL - 1)); p.y = Math.max(p.y, groundHeight(p.x, p.z) + 1.6);
      this.path.push(p); P.setXYZ(this.nFix + i, p.x + (R() - 0.5) * 1.6, p.y + (R() - 0.5) * 1.6, p.z + (R() - 0.5) * 1.6);
    }
    P.needsUpdate = true;
  }

  // ---------------------------------------------------------------- every frame, after the atmosphere has had its say
  // She keeps out of the rock that is drawn, not only out of the stones behind it: under the brink she was up to five deep in it, and gone. Off its
  // face toward the sea, or up off a ledge, whichever is nearer, and never faster than a push
  holdOff(P, dt) {
    const T = this.top, p = P.pos, up = T(p.x, p.z) + P.size * 0.3 - p.y; if (up <= 0 || P.mode !== 'swim') return;
    let d = 0; while (d < 14 && T(p.x, p.z - d) + P.size * 0.3 > p.y) d += 0.5;
    if (up < d * 1.2) { if (up < 6) { p.y += Math.min(up, 7 * dt); if (P.vel.y < 0) P.vel.y *= Math.exp(-9 * dt); } } else if (d < 14) { p.z -= Math.min(d, 7 * dt); if (P.vel.z > 0) P.vel.z *= Math.exp(-9 * dt); }
  }

  update(dt, cam, time) {
    const c = cam.position, G = this.game, A = G.atmos;
    const near = this.ready && c.z < DROP.z + MOOD.near && c.y < -9;
    if (near !== this.group.visible) this.group.visible = near;
    const W = G.water.mesh, lost = near ? smoothstep(-92, -138, c.y) : 0;
    NOSKY.uDeepDark.value = lost; if (lost === 1 ? W.visible : this.noSky) { W.visible = lost < 1; this.noSky = lost === 1; }
    if (!near) { GLOW.uDGlow.value.w = 0; this.k = 0; return; }
    // (what stands on the floor cannot be made out from up here: not drawn until she is well on her way down)
    this.low = c.y < -118; this.bonesMesh.visible = this.worms.visible = this.low;
    // how far down in it the lens is: 0 on the shelf, 1 below the brink
    if (G.player.pos.z < -1040 && G.player.pos.y < -95) this.holdOff(G.player, dt);
    const k = (this.k = smoothstep(-1010, -1062, c.z) * smoothstep(-72, -112, c.y)), d = smoothstep(-106, -226, c.y);
    const g = smoothstep(-960, -1040, c.z) * smoothstep(-26, -78, c.y);
    // (over the edge, but not down yet: below her the light simply ends)
    const over = g * smoothstep(-1046, -1064, c.z) * 0.85 + g * 0.15;
    U.uFogDn.value.r *= 1 - 0.9 * over; U.uFogDn.value.g *= 1 - 0.86 * over; U.uFogDn.value.b *= 1 - 0.8 * over;
    if (k > 0.001) {
      const mix3 = (out, [a, b], kk) => { out.r += (lerp(a[0], b[0], d) - out.r) * kk; out.g += (lerp(a[1], b[1], d) - out.g) * kk; out.b += (lerp(a[2], b[2], d) - out.b) * kk; };
      mix3(U.uFogUp.value, MOOD.up, k); mix3(A.fog.color, MOOD.mid, k); mix3(U.uFogDn.value, MOOD.down, k); U.uUnderColor.value.copy(A.fog.color);
      const E = U.uFogExt.value; E.x += (MOOD.clear[0] - E.x) * k; E.y += (MOOD.clear[1] - E.y) * k; E.z += (MOOD.clear[2] - E.z) * k;
      U.uFogSun.value.w *= 1 - k;
      const H = A.hemi, s = lerp(MOOD.skyAt[0], MOOD.skyAt[1], d);
      H.color.r += (MOOD.sky[0] - H.color.r) * k; H.color.g += (MOOD.sky[1] - H.color.g) * k; H.color.b += (MOOD.sky[2] - H.color.b) * k;
      H.groundColor.r += (MOOD.under[0] - H.groundColor.r) * k; H.groundColor.g += (MOOD.under[1] - H.groundColor.g) * k; H.groundColor.b += (MOOD.under[2] - H.groundColor.b) * k;
      H.intensity += (s - H.intensity) * k;
      A.grade.exp = lerp(A.grade.exp, MOOD.exp, k);
      A.fill.intensity *= lerp(1, MOOD.lamp, k) * (1 - 0.6 * (this.held || 0));
      U.uRimColor.value.lerp(_col.setRGB(0.05, 0.2, 0.34), k);
    }
    // the glow keeps its distance: always out there, however far she swims toward it
    _v.set(c.x * 0.72 + Math.sin(time * 0.013) * 14, MOOD.glowDeep, Math.min(-1236, c.z - MOOD.glowOut)).sub(c);
    const far = _v.length(); _v.divideScalar(far);
    GLOW.uDGlow.value.set(_v.x, _v.y, _v.z, MOOD.glow * g * (1 + this.heart) * lerp(0.75, 1, k) * (0.94 + 0.06 * Math.sin(time * 0.21)));
    const wide = clamp(150 / far, 0.6, 1.25); GLOW.uDGlowB.value.set(0.72 * wide, 0.3 * wide, 0, 0);

    // the lights
    const L = this.lu, P = G.player;
    this.out = this.outWant > this.out ? Math.min(this.outWant, this.out + dt * this.outRate) : Math.max(this.outWant, this.out - dt * this.outRate);
    L.uOut.value = this.out * 1.08 - 0.02;
    this.leg = damp(this.leg, this.legWant, 0.5, dt); this.trail = damp(this.trail, this.trailWant, 0.8, dt); this.lit = damp(this.lit, this.litWant, 0.7, dt);
    L.uTrail.value.set(this.leg * 1.03, -1, this.trail, this.lit); this.wake.value = this.lit * 0.45;
    L.uAll.value = Math.max(k, g * 0.85); L.uPx.value = window.innerHeight / (2 * Math.tan((cam.fov * Math.PI) / 360)) * G.pixelRatio;
    L.uTouch.value.set(P.pos.x, P.pos.y, P.pos.z, Math.min(1, P.vel.length() / 4));
    // breath from the seeps
    if (k > 0.2) for (const v of this.seeps) if (v.distanceToSquared(c) < 70 * 70 && Math.random() < dt * 9) G.particles.bubbles.spawn(v.x + (Math.random() - 0.5) * 1.6, v.y + 0.4, v.z + (Math.random() - 0.5) * 1.6, 0, 0.9 + Math.random() * 0.7, 0, 5 + Math.random() * 5, 0.06 + Math.random() * 0.12);
  }
  // all the small lights go out, over so many seconds; and come back
  douse(sec) { this.outWant = 1; this.outRate = 1 / sec; }
  rekindle(sec) { this.outWant = 0; this.outRate = 1 / sec; }
}
