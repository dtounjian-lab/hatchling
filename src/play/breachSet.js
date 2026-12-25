// What stands round the pool of the breach contest: three brown pelicans on a channel marker, the boards they show
// their numbers on, the ring of bubbles and the line of light that lead her down and up again, the mullet, and the
// water that flies. Everything is made once and only moved after that. It knows nothing of turns or points.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { std, U } from '../core/shared.js';
import { groundHeight } from '../world/terrain.js';
import { surfaceHeight } from '../world/water.js';
import { swimSolo } from '../creatures/sealife.js';
import { clamp, damp, lerp, smoothstep, wrapAngle, TAU } from '../core/util.js';

const _m = new THREE.Matrix4(), _b = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color(), _o = new THREE.Vector3(), _d = new THREE.Vector3();
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);

// ---------------------------------------------------------------- shapes
// A skin drawn over a row of rings. rings: [y, z, half width, half height, x] from one end to the other; paint(u, up, out)
// gives the color: u along the row, up from -1 (underneath) to 1 (on top)
function loft(rings, seg, sub, paint) {
  const n = (rings.length - 1) * sub + 1, R = [], pos = [], col = [], idx = [];
  const at = (i, k) => rings[clamp(i, 0, rings.length - 1)][k] || 0;
  for (let r = 0; r < n; r++) {
    const i = Math.min(rings.length - 2, Math.floor(r / sub)), t = r / sub - i, o = [];
    for (let k = 0; k < 5; k++) {
      const a = at(i - 1, k), b = at(i, k), c = at(i + 1, k), d = at(i + 2, k);
      o.push(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t));
    }
    o[2] = Math.max(0.001, o[2]); o[3] = Math.max(0.001, o[3]);
    R.push(o);
  }
  for (let r = 0; r < n; r++) {
    const a = R[Math.max(0, r - 1)], b = R[Math.min(n - 1, r + 1)], [y, z, rx, ry, x] = R[r];
    let ty = b[0] - a[0], tz = b[1] - a[1]; const l = Math.hypot(ty, tz) || 1; ty /= l; tz /= l;
    for (let j = 0; j < seg; j++) {
      const w = (j / seg) * TAU, s = Math.sin(w), c = Math.cos(w);
      pos.push(x + c * rx, y + tz * s * ry, z - ty * s * ry);
      paint(r / (n - 1), s, _c, c); col.push(_c.r, _c.g, _c.b);
      if (r < n - 1) { const A = r * seg + j, B = r * seg + ((j + 1) % seg), C = A + seg, D = B + seg; idx.push(A, B, C, B, D, C); }
    }
  }
  for (const e of [0, n - 1]) {
    const k = pos.length / 3; pos.push(R[e][4], R[e][0], R[e][1]); paint(e ? 1 : 0, 0, _c, 0); col.push(_c.r, _c.g, _c.b);
    for (let j = 0; j < seg; j++) { const A = e * seg + j, B = e * seg + ((j + 1) % seg); if (e) idx.push(k, A, B); else idx.push(k, B, A); }
  }
  return geo(pos, col, idx);
}
function geo(pos, col, idx) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
function tint(g, hex) {
  const n = g.attributes.position.count, a = new Float32Array(n * 3); _c.set(hex);
  for (let i = 0; i < n; i++) a.set([_c.r, _c.g, _c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.deleteAttribute('uv');
  return g;
}
const mix = (out, a, b, k) => out.setRGB(lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k));

// ---------------------------------------------------------------- a brown pelican, one unit tall, looking along +z
const C = {
  back: [0.17, 0.15, 0.135], silver: [0.36, 0.345, 0.32], belly: [0.085, 0.068, 0.056], nape: [0.085, 0.035, 0.02], stripe: [0.75, 0.7, 0.6],
  crown: [0.8, 0.66, 0.34], bill: [0.36, 0.32, 0.26], tip: [0.42, 0.2, 0.1], pouch: [0.1, 0.095, 0.07], quill: [0.05, 0.045, 0.045],
};
const PIV = new THREE.Vector3(0, 0.935, 0.165); // where the head turns
function pelicanGeo() {
  const body = loft([[0.1, -0.56, 0.06, 0.012], [0.15, -0.45, 0.1, 0.03], [0.215, -0.31, 0.145, 0.085], [0.285, -0.15, 0.19, 0.16], [0.34, 0.0, 0.215, 0.205], [0.41, 0.12, 0.2, 0.2], [0.495, 0.195, 0.15, 0.15], [0.57, 0.225, 0.095, 0.1]], 18, 3,
    (u, up, o) => mix(o, C.belly, C.back, smoothstep(-0.75, 0.3, up)));
  const neck = loft([[0.43, 0.15, 0.14, 0.14], [0.54, 0.215, 0.108, 0.118], [0.64, 0.235, 0.078, 0.088], [0.74, 0.2, 0.063, 0.07], [0.83, 0.155, 0.057, 0.062], [0.9, 0.145, 0.058, 0.062], [0.95, 0.17, 0.056, 0.056]], 14, 3,
    // (dark chestnut down the back of the neck, white down the front of it, and the two never quite meet the breast)
    (u, up, o) => { mix(o, C.nape, C.stripe, smoothstep(0.3, -0.12, up)); mix(o, C.belly, [o.r, o.g, o.b], smoothstep(0.02, 0.24, u)); if (u > 0.84) mix(o, [o.r, o.g, o.b], C.crown, smoothstep(0.84, 1, u)); });
  const wing = (s) => loft([[0.52, 0.2, 0.014, 0.035, 0.145 * s], [0.47, 0.13, 0.03, 0.115, 0.188 * s], [0.4, 0.0, 0.036, 0.16, 0.21 * s], [0.33, -0.16, 0.032, 0.135, 0.185 * s], [0.255, -0.32, 0.023, 0.09, 0.135 * s], [0.185, -0.47, 0.015, 0.048, 0.08 * s], [0.13, -0.62, 0.004, 0.01, 0.04 * s]], 12, 3,
    (u, up, o) => mix(o, C.back, u > 0.62 ? C.quill : C.silver, u > 0.62 ? smoothstep(0.62, 0.8, u) : smoothstep(-0.5, 0.6, up)));
  const legs = [];
  for (const s of [-1, 1]) {
    const l = new THREE.CylinderGeometry(0.03, 0.022, 0.2, 8); l.rotateX(-0.1); l.translate(0.085 * s, 0.11, 0.03); legs.push(tint(l, 0x141210));
    // the webbed foot: three toes and the skin between them
    const f = new THREE.BufferGeometry(); const x = 0.085 * s;
    f.setAttribute('position', new THREE.Float32BufferAttribute([x, 0.04, -0.01, x - 0.085, 0.008, 0.15, x - 0.035, 0.014, 0.165, x, 0.012, 0.19, x + 0.035, 0.014, 0.165, x + 0.085, 0.008, 0.15], 3)); f.setIndex([0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 5]); f.computeVertexNormals(); legs.push(tint(f, 0x15120f));
  }
  const flat = (list) => mergeGeometries(list.map((g) => { g.deleteAttribute('uv'); return g; }));
  // the head: crown, cheeks, the long upper bill with its hook. (its own space: the hinge at the origin)
  const skull = loft([[0.0, -0.05, 0.03, 0.03], [0.012, -0.02, 0.052, 0.055], [0.018, 0.03, 0.055, 0.058], [0.008, 0.085, 0.043, 0.044], [-0.004, 0.125, 0.03, 0.026]], 12, 3, (u, up, o) => mix(o, C.stripe, C.crown, smoothstep(-0.1, 0.6, up) * (1 - 0.5 * u)));
  const bill = loft([[0.0, 0.1, 0.034, 0.024], [-0.004, 0.2, 0.027, 0.017], [-0.008, 0.34, 0.022, 0.012], [-0.012, 0.48, 0.025, 0.011], [-0.018, 0.57, 0.021, 0.011], [-0.032, 0.605, 0.01, 0.014], [-0.052, 0.608, 0.004, 0.006]], 8, 3, (u, up, o) => mix(o, C.bill, C.tip, smoothstep(0.5, 0.95, u)));
  const eyes = [];
  for (const s of [-1, 1]) {
    const skin = new THREE.SphereGeometry(0.024, 10, 8); skin.scale(0.5, 1, 1.15); skin.translate(0.044 * s, 0.024, 0.066); eyes.push(tint(skin, 0x4a2c26));
    const ring = new THREE.SphereGeometry(0.0155, 10, 8); ring.scale(0.6, 1, 1); ring.translate(0.0525 * s, 0.026, 0.067); eyes.push(tint(ring, 0xe9dcae));
    const pupil = new THREE.SphereGeometry(0.0095, 8, 6); pupil.scale(0.6, 1, 1); pupil.translate(0.0585 * s, 0.026, 0.068); eyes.push(tint(pupil, 0x050505));
  }
  // the lids, drawn down over the eyes when a bird sleeps or blinks: bare skin, and the dark line where they meet
  const lids = [];
  for (const s of [-1, 1]) {
    const lid = new THREE.SphereGeometry(0.0215, 12, 9); lid.scale(0.72, 1, 1.12); lid.translate(0.0515 * s, 0.026, 0.067); lids.push(tint(lid, 0xd8c79c));
    const seam = new THREE.TorusGeometry(0.0178, 0.0046, 6, 16, Math.PI); seam.rotateZ(Math.PI); seam.scale(1.1, 0.5, 1); seam.rotateY(Math.PI / 2 * s); seam.translate(0.0665 * s, 0.0265, 0.067); lids.push(tint(seam, 0x1a100c));
  }
  // the lower bill and the bag of skin under it, one unit deep: scaled down flat when shut
  const jaw = loft([[-0.012, 0.04, 0.03, 0.02], [-0.03, 0.1, 0.034, 0.04], [-0.042, 0.2, 0.033, 0.052], [-0.034, 0.32, 0.026, 0.036], [-0.022, 0.45, 0.019, 0.016], [-0.016, 0.575, 0.011, 0.006]], 10, 3, (u, up, o) => mix(o, C.pouch, C.bill, smoothstep(0.2, 0.9, up) * 0.8 + smoothstep(0.8, 1, u) * 0.3));
  // a wing held open: the long hand with its separate quills, silver over the arm
  const open = (s) => {
    const pos = [], col = [], idx = [], N = 22, K = 8;
    for (let i = 0; i <= N; i++) {
      const u = i / N, x = u * 1.08, chord = 0.3 * (1 - 0.3 * u) * (1 - Math.pow(u, 7)) + 0.012, z0 = 0.04 + 0.1 * Math.sin(u * 2.6) - 0.3 * u * u, y0 = 0.1 * Math.sin(u * 2.4) - 0.05 * u;
      const finger = u > 0.62 ? 0.035 * Math.sin((u - 0.62) * 130) : 0;
      for (let k = 0; k < K; k++) {
        const w = (k / K) * TAU, cz = Math.cos(w), sy = Math.sin(w);
        pos.push(x * s, y0 + sy * 0.02 * (1 - 0.8 * u), z0 + (cz > 0 ? cz * chord * 0.35 : cz * (chord * 0.65 + finger)));
        mix(_c, u > 0.55 || cz < -0.4 ? C.quill : C.silver, C.back, u > 0.55 ? 0.1 : 0.35 + 0.35 * Math.sin(u * 60)); col.push(_c.r, _c.g, _c.b);
        if (i < N) { const A = i * K + k, B = i * K + ((k + 1) % K), D = A + K, E = B + K; if (s > 0) idx.push(A, D, B, B, D, E); else idx.push(A, B, D, B, E, D); }
      }
    }
    return geo(pos, col, idx);
  };
  const head = flat([skull, bill, ...eyes]), lid = flat(lids); head.scale(1.2, 1.2, 1.0); lid.scale(1.2, 1.2, 1.0); jaw.scale(1.25, 1.15, 1.0);
  return { body: flat([body, neck, wing(1), wing(-1), ...legs]), head, lid, jaw, openR: open(1), openL: open(-1) };
}

// Feathers: soft streaks along the bird, and never a shine but in the eye
const featherMat = () => std({ color: 0xffffff, roughness: 0.86, vertexColors: true, side: THREE.DoubleSide }, {
  key: 'breach_pelican', caustics: 0, rim: 0.25,
  fragDiffuse: /* glsl */ `
    { float st = vnoise(vec2(vObj.z * 16.0 + vObj.x * 9.0, vObj.y * 60.0 - vObj.z * 26.0)) * 0.6 + vnoise(vec2(vObj.z * 42.0, vObj.y * 120.0 - vObj.z * 50.0)) * 0.4;
      diffuseColor.rgb *= 0.62 + 0.8 * st; }`,
});

// ---------------------------------------------------------------- the marker: seven timber piles lashed into three
function markerGeo(ox, oz, tops) {
  const parts = [], bottom = groundHeight(ox, oz) - 1.5;
  const pile = (x0, z0, x1, z1, top, r) => {
    // (many rings down its length: the color runs from guano through bleached wood and barnacles to weed)
    const H = 26, S = 10, pos = [], col = [], idx = [];
    for (let i = 0; i <= H; i++) {
      const t = i / H, y = t < 0.55 ? lerp(top, -2.2, t / 0.55) : lerp(-2.2, bottom, (t - 0.55) / 0.45), k = (top - y) / (top - bottom), x = lerp(x0, x1, k), z = lerp(z0, z1, k);
      for (let j = 0; j < S; j++) {
        const a = (j / S) * TAU, lump = 1 + 0.05 * Math.sin(a * 3 + i * 0.7 + x0 * 5) + (y < 0.5 && y > -1.7 ? 0.1 * Math.abs(Math.sin(a * 5 + i * 2.1)) : 0), R = r * lump * (1 + 0.12 * k);
        pos.push(x + Math.cos(a) * R, y, z + Math.sin(a) * R);
        const wood = [0.23, 0.19, 0.15], guano = [0.78, 0.76, 0.7], barn = [0.44, 0.42, 0.38], weed = [0.06, 0.08, 0.045], run = Math.max(0, Math.sin(a * 4 + x0 * 3)) * 0.75;
        mix(_c, wood, guano, y > top - 0.02 ? 1 : smoothstep(top - 1.5, top, y) * run);
        const o = [_c.r, _c.g, _c.b]; mix(_c, o, barn, smoothstep(0.75, 0.3, y) * smoothstep(-2.6, -1.2, y) * 0.85);
        const o2 = [_c.r, _c.g, _c.b]; mix(_c, o2, weed, smoothstep(-0.8, -2.8, y) * 0.85); col.push(_c.r, _c.g, _c.b);
        if (i < H) { const A = i * S + j, B = i * S + ((j + 1) % S), D = A + S, E = B + S; idx.push(A, B, D, B, E, D); }
      }
    }
    const k = pos.length / 3; pos.push(x0, top + 0.02, z0); col.push(0.78, 0.76, 0.7); for (let j = 0; j < S; j++) idx.push(k, (j + 1) % S, j);
    parts.push(geo(pos, col, idx));
  };
  tops.forEach((T, i) => { const lean = (i - 1) * 0.55; pile(T.x, T.z, T.x + lean, T.z + 0.1, T.y, 0.36); });
  // the braces behind them, cut off short
  for (const s of [-1, 1]) { pile(s * 0.85, -0.75, s * 1.5, -1.6, 1.7, 0.3); pile(s * 0.5, -0.5, s * 0.3, -2.0, 1.15, 0.28); }
  const box = (w, h, d, x, y, z, hex, rz = 0) => { const g = new THREE.BoxGeometry(w, h, d); g.rotateZ(rz); g.translate(x, y, z); parts.push(tint(g, hex)); };
  box(5.3, 0.24, 0.13, 0, 2.32, 0.44, 0x63564a, 0.012); // the beam the boards hang from
  for (const T of tops) for (const s of [-1, 1]) box(0.03, 0.3, 0.03, T.x + s * 0.34, 2.12, 0.52, 0x2a2622);
  // turns of wire rope
  for (let i = 0; i < 3; i++) { const g = new THREE.TorusGeometry(1, 0.045, 6, 44); g.rotateX(Math.PI / 2); g.scale(2.42, 1, 0.82); g.translate(0, 0.98 + i * 0.1, -0.28); parts.push(tint(g, 0x2b2522)); }
  return mergeGeometries(parts.map((g) => { g.deleteAttribute('uv'); return g; }));
}
const timberMat = () => std({ color: 0xffffff, roughness: 0.92, vertexColors: true }, {
  key: 'breach_timber', caustics: 1, rim: 0,
  fragDiffuse: 'diffuseColor.rgb *= 0.6 + 0.75 * (vnoise(vec2(vObj.x * 19.0 + vObj.z * 23.0, vObj.y * 1.6)) * 0.6 + vnoise(vec2(vObj.x * 47.0 - vObj.z * 41.0, vObj.y * 5.0)) * 0.4);',
});

// ---------------------------------------------------------------- the boards: painted planks with a number on each
const CELLS = 4; // a sheet of 4 by 4: blank, 1 to 10
function boardSheet() {
  const c = document.createElement('canvas'), Z = 256; c.width = c.height = Z * CELLS;
  const x = c.getContext('2d'), R = Math.random;
  for (let i = 0; i < CELLS * CELLS; i++) {
    const ox = (i % CELLS) * Z, oy = Math.floor(i / CELLS) * Z;
    x.save(); x.beginPath(); x.rect(ox, oy, Z, Z); x.clip(); x.translate(ox, oy);
    for (let k = 0; k < 4; k++) {
      const v = 226 + R() * 14 | 0; x.fillStyle = i ? `rgb(${v},${v - 6},${v - 22})` : `rgb(${v - 116},${v - 124},${v - 140})`; x.fillRect(0, k * 64, Z, 64);
      for (let q = 0; q < 26; q++) { x.fillStyle = `rgba(90,72,54,${0.05 + R() * 0.13})`; x.fillRect(R() * Z, k * 64 + R() * 64, 20 + R() * 130, 1 + R() * 1.6); }
      x.fillStyle = 'rgba(40,30,22,0.55)'; x.fillRect(0, k * 64, Z, 2.5);
    }
    for (let q = 0; q < 16; q++) { x.fillStyle = `rgba(122,100,78,${0.25 + R() * 0.4})`; const e = R() < 0.5; x.fillRect(e ? R() * Z : (R() < 0.5 ? 0 : Z - 7), e ? (R() < 0.5 ? 0 : Z - 6) : R() * Z, e ? 8 + R() * 40 : 7, e ? 6 : 8 + R() * 40); }
    if (i) {
      const t = String(i); x.textAlign = 'center'; x.textBaseline = 'alphabetic'; x.font = `400 ${i === 10 ? 196 : 224}px Gambarino, Georgia, serif`;
      const m = x.measureText(t), h = m.actualBoundingBoxAscent - m.actualBoundingBoxDescent;
      x.fillStyle = '#12304a'; x.fillText(t, Z / 2, Z / 2 + h / 2);
    }
    x.restore();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

// ---------------------------------------------------------------- light in the water
const lightMat = (u, vert, frag) => new THREE.ShaderMaterial({
  uniforms: { uT: U.uTime, uK: { value: 1 }, uC: { value: new THREE.Color('#ffdf9a') }, ...u }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
  vertexShader: `uniform float uT; varying vec2 vUv; varying vec3 vN; varying vec3 vV; varying float vD; ${vert}
    void main(){ vUv = uv; vec3 p = position, n = normal; bend(p, n); vec4 mv = modelViewMatrix * vec4(p, 1.0); vN = normalize(normalMatrix * n); vV = normalize(-mv.xyz); vD = -mv.z; gl_Position = projectionMatrix * mv; }`,
  fragmentShader: `uniform float uT, uK; uniform vec3 uC; varying vec2 vUv; varying vec3 vN; varying vec3 vV; varying float vD;
    float h1(vec2 p){ return fract(sin(dot(p, vec2(12.99, 78.23))) * 43758.55); } ${frag}`,
});

// ---------------------------------------------------------------- the set
export class BreachSet {
  constructor(game, T) {
    this.game = game; this.T = T;
    const S = game.scene, [cx, cz] = T.pool;
    this.c = new THREE.Vector3(cx, 0, cz);
    this.all = [];
    const add = (m, cast = true) => { m.visible = false; m.frustumCulled = false; S.add(m); this.all.push(m); return m; };
    // ---- the marker
    this.mk = new THREE.Vector3(cx + T.marker[0], 0, cz + T.marker[1]);
    this.tops = [{ x: -1.75, y: 3.25, z: 0 }, { x: 0, y: 3.85, z: -0.05 }, { x: 1.75, y: 3.4, z: 0.05 }];
    this.marker = add(new THREE.Mesh(markerGeo(this.mk.x, this.mk.z, this.tops), timberMat()));
    this.marker.position.copy(this.mk);
    // ---- the birds
    const g = pelicanGeo(), fm = featherMat(), inst = (ge) => { const m = new THREE.InstancedMesh(ge, fm, 3); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); return add(m); };
    this.part = { body: inst(g.body), head: inst(g.head), lid: inst(g.lid), jaw: inst(g.jaw), openL: inst(g.openL), openR: inst(g.openR) };
    this.birds = this.tops.map((t, i) => ({ i, top: t, size: [2.0, 2.2, 1.95][i], yaw: 0, face: [0.32, 0.05, -0.3][i], hy: 0, hp: 0.5, jaw: 0, bag: 0, lean: 0, roll: 0, flap: 0, hop: 0, mood: 'watch', t: 0, ph: i * 2.1, gulp: 0 }));
    // ---- the boards
    const bg = new THREE.BoxGeometry(1.2, 1.2, 0.07), uv = bg.attributes.uv, nz = bg.attributes.normal, side = new Float32Array(uv.count);
    for (let i = 0; i < uv.count; i++) side[i] = nz.getZ(i) > 0.5 ? 1 : 0;
    bg.translate(0, -0.6, 0); bg.setAttribute('aFace', new THREE.BufferAttribute(side, 1));
    this.num = new THREE.InstancedBufferAttribute(new Float32Array(4), 1).setUsage(THREE.DynamicDrawUsage); bg.setAttribute('aNum', this.num);
    this.boards = add(new THREE.InstancedMesh(bg, std({ map: boardSheet(), roughness: 0.8 }, {
      key: 'breach_board', caustics: 0, vertexHead: 'attribute float aNum; attribute float aFace;',
      vertexTransform: `{ float q = aFace > 0.5 ? aNum : 0.0; vMapUv = (uv * 0.985 + 0.0075 + vec2(mod(q, ${CELLS}.0), ${CELLS - 1}.0 - floor(q / ${CELLS}.0))) / ${CELLS}.0; }`,
    }), 4));
    this.boards.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < 4; i++) this.boards.setColorAt(i, _c.set(0xffffff));
    this.bd = Array.from({ length: 4 }, () => ({ n: 0, turn: Math.PI, want: Math.PI, v: 0, up: 0, wantUp: 0, off: 0, pos: new THREE.Vector3(), vel: new THREE.Vector3(), spin: 0 }));
    const st = new THREE.CylinderGeometry(0.035, 0.035, 0.9, 7); st.translate(0, -1.55, 0); this.stick = add(new THREE.Mesh(tint(st, 0x7a6650), timberMat()));
    // ---- the ring of bubbles, and the line of light that runs down through it and up again
    const [rx, ry] = T.ring, ax = this.axis = new THREE.Vector3(Math.cos(T.ringTilt), -Math.sin(T.ringTilt), 0);
    this.ringAt = new THREE.Vector3(cx + rx, ry, cz);
    this.ring = add(new THREE.Mesh(new THREE.TorusGeometry(T.ringR, 0.2, 14, 110), lightMat({ uPop: { value: 0 } },
      'uniform float uPop; void bend(inout vec3 p, inout vec3 n){ float a = uv.x * 6.2832; p += n * (0.05 * sin(a * 9.0 + uT * 2.1) + 0.035 * sin(a * 23.0 - uT * 3.7)); vec2 r = normalize(p.xy); p.xy += r * (0.07 * sin(uT * 1.6 + a * 2.0) + uPop * 2.2); }',
      `void main(){ float f = 1.0 - abs(dot(normalize(vN), normalize(vV)));
        vec2 g = vec2(vUv.x * 150.0, vUv.y * 9.0 - uT * 0.8), c = floor(g), q = fract(g) - 0.5; float r = 0.22 + 0.26 * h1(c);
        float bub = smoothstep(r, r - 0.12, length(q)) * smoothstep(r - 0.32, r - 0.06, length(q)) * step(0.35, h1(c + 7.0));
        float a = (pow(f, 2.2) * 0.75 + 0.1 + bub * 0.55) * uK * exp(-vD * 0.022);
        gl_FragColor = vec4(uC * a, a); }`)));
    this.ring.position.copy(this.ringAt); this.ring.quaternion.setFromUnitVectors(_p.set(0, 0, 1), ax); this.ring.renderOrder = 4;
    const path = T.path.map(([x, y]) => new THREE.Vector3(cx + x, y, cz)), curve = new THREE.CatmullRomCurve3(path);
    // (where along the line the ring hangs: the part before it goes out when she is through)
    let best = 1e9; for (let i = 0; i <= 200; i++) { const d = curve.getPointAt(i / 200, _p).distanceTo(this.ringAt); if (d < best) { best = d; this.uRing = i / 200; } }
    this.line = add(new THREE.Mesh(new THREE.TubeGeometry(curve, 150, 0.075, 6), lightMat({ uA: { value: 1 }, uB: { value: 1 }, uM: { value: this.uRing } },
      'void bend(inout vec3 p, inout vec3 n){ p += n * 0.03 * sin(uv.x * 90.0 - uT * 4.0); }',
      `uniform float uA, uB, uM; void main(){ float s = vUv.x, w = fract(s * 11.0 - uT * 0.9);
        float dash = smoothstep(0.0, 0.12, w) * smoothstep(0.75, 0.2, w);
        float k = s < uM ? uA : uB; float a = (0.16 + 0.85 * dash) * k * uK * smoothstep(0.0, 0.05, s) * smoothstep(1.0, 0.96, s) * exp(-vD * 0.02) * smoothstep(4.0, 8.0, vD);
        gl_FragColor = vec4(uC * a, a); }`)));
    this.line.renderOrder = 4;
    this.pop = 0; this.ringK = 0; this.lineA = 0; this.lineB = 0;
    // ---- the mullet
    this.fish = null; const kit = game.fish && game.fish.kit;
    if (kit) { this.fish = swimSolo(kit, T.mullet.kind); this.fish.mesh.scale.setScalar(T.mullet.scale); add(this.fish.mesh); }
    this.fly = null;
    // ---- a crown of water: a skirt of spray thrown up round whatever breaks the surface
    const cg = new THREE.CylinderGeometry(1, 1, 1, 72, 14, true); cg.translate(0, 0.5, 0);
    this.crowns = Array.from({ length: 3 }, () => {
      const mat = new THREE.ShaderMaterial({
        uniforms: { uAge: { value: 9 }, uPow: { value: 1 }, uSeed: { value: 0 }, uLit: { value: new THREE.Color(1, 1, 1) } }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
        vertexShader: `uniform float uAge, uPow, uSeed; varying vec2 vUv; varying float vH;
          float h(float n){ return fract(sin(n) * 43758.5453); } float n1(float x){ float i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(h(i), h(i + 1.0), f); }
          void main(){ vUv = uv; float a = uv.x * 6.2832, v = position.y;
            float jag = 0.45 + 0.75 * n1(uv.x * 38.0 + uSeed * 31.0) * (0.45 + 0.55 * n1(uv.x * 97.0 + uSeed * 7.0));
            float t = uAge, up = (6.4 * t - 5.4 * t * t) * uPow * jag, r = (0.55 + 2.3 * sqrt(t) * (0.55 + 0.45 * v)) * mix(0.75, 1.25, clamp(uPow - 0.4, 0.0, 1.0));
            vec3 p = vec3(cos(a) * r, max(-0.15, v * up) - 0.05, sin(a) * r); vH = v; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`,
        fragmentShader: `uniform float uAge, uSeed; uniform vec3 uLit; varying vec2 vUv; varying float vH;
          float h2(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); } float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
          void main(){ float s = vn(vec2(vUv.x * 90.0 + uSeed, vH * 3.0 - uAge * 5.0)) * 0.42 + vn(vec2(vUv.x * 210.0, vH * 11.0 - uAge * 9.0)) * 0.34 + vn(vec2(vUv.x * 430.0, vH * 30.0 - uAge * 16.0)) * 0.24;
            float a = smoothstep(0.12 + 0.36 * vH + uAge * 0.34, 0.5 + 0.3 * vH + uAge * 0.3, s) * smoothstep(1.0, 0.6, vH) * smoothstep(1.2, 0.5, uAge) * 0.92;
            gl_FragColor = vec4(uLit * mix(vec3(0.5, 0.64, 0.72), vec3(1.0), smoothstep(0.3, 0.68, s)), a); }`,
      });
      const m = add(new THREE.Mesh(cg, mat)); m.renderOrder = 8; return m;
    });
    this.nc = 0;
  }

  show(v) {
    for (const m of this.all) m.visible = v;
    if (this.fish) this.fish.mesh.visible = false;
    this.stick.visible = false; this.fly = null;
    for (const c of this.crowns) { c.visible = false; c.material.uniforms.uAge.value = 9; }
    this.part.openL.visible = this.part.openR.visible = false;
    this.reset();
  }
  reset() {
    for (const b of this.birds) { b.mood = 'watch'; b.want = 0; b.flap = b.gulp = b.jaw = b.bag = b.hop = b.lean = b.roll = 0; }
    for (const b of this.bd) { b.turn = b.want = Math.PI; b.v = b.up = b.wantUp = b.off = b.n = 0; }
    this.pop = 0; this.ringK = this.lineA = this.lineB = 0;
  }
  mood(m, i = -1) { for (const b of this.birds) if (i < 0 || b.i === i) { b.mood = m; b.t = 0; } }

  // ---------------------------------------------------------------- boards. 0 to 2 the pelicans', 3 the watcher's own
  reveal(i, n) { const b = this.bd[i]; b.n = n; b.want = TAU; b.v = 9; }
  hideBoards() { for (let i = 0; i < 3; i++) this.bd[i].want = Math.PI; this.bd[3].wantUp = 0; }
  hold(n, color) { const b = this.bd[3]; b.n = n; b.off = 0; b.wantUp = n ? 1 : 0; b.turn = b.want = 0; this.boards.setColorAt(3, _c.set(color).lerp(_o2, 0.62)); this.boards.instanceColor.needsUpdate = true; }
  // (thrown out: off it goes, end over end, into the sea)
  toss(dx, dz) { const b = this.bd[3]; b.off = 1e-3; b.vel.set(dx, 6.5, dz); b.spin = 0; }

  // ---------------------------------------------------------------- water
  crown(x, z, pow) { const c = this.crowns[this.nc++ % 3], u = c.material.uniforms; c.position.set(x, surfaceHeight(x, z, this.game.time), z); u.uAge.value = 0; u.uPow.value = pow; u.uSeed.value = Math.random() * 10; c.visible = true; }
  // power 0 (she slipped in) to 1.6 (flat on her belly)
  splash(x, z, pow) {
    const G = this.game, y = surfaceHeight(x, z, G.time), S = G.particles.splash, n = Math.round(14 + pow * 90);
    if (pow > 0.2) this.crown(x, z, pow);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, r = 0.3 + Math.random() * (0.5 + pow * 0.7), v = (0.6 + pow * 3.2) * (0.3 + Math.random());
      S.spawn(x + Math.cos(a) * r, y + 0.05, z + Math.sin(a) * r, Math.cos(a) * v, (2.2 + pow * 6.5) * (0.35 + 0.75 * Math.random()), Math.sin(a) * v, 0.7 + pow * 0.6, (0.045 + 0.05 * pow) * (0.45 + 1.1 * Math.random() ** 2));
    }
    _p.set(x, y - 0.6, z); G.particles.bubbles.burst(_p, Math.round(14 + pow * 26), 1 + pow * 1.6, 1.5, 0.12);
  }

  // ---------------------------------------------------------------- the mullet: from the sea, over the crossing point, to the watcher's head
  // who: the turtle whose head it is meant for if it misses. y: how high it is as it crosses
  throwFish(x, z, y, who, T) {
    const h = who.pos; _d.set(h.x - x, 0, h.z - z); const L = _d.length() || 1; _d.divideScalar(L);
    const u = T.before / (T.before + L), up = Math.max(1, (y - lerp(-0.6, h.y + 0.6, u)) / (4 * u * (1 - u)));
    this.fly = { t: 0, who, sx: x - _d.x * T.before, sz: z - _d.z * T.before, up, dur: T.cross * (T.before + L) / T.before, mode: 'go', y0: 0 };
    this.fish.mesh.visible = true; this.fishPos(0); this.splash(this.fly.sx, this.fly.sz, 0.35);
  }
  fishPos(dt) {
    const f = this.fly; if (!f) return; const m = this.fish.mesh, w = f.who;
    f.t += dt; _o.copy(m.position);
    if (f.mode === 'go') {
      const u = Math.min(1, f.t / f.dur), hx = w.headPos.x, hy = w.headPos.y + 0.32, hz = w.headPos.z;
      m.position.set(lerp(f.sx, hx, u), lerp(-0.6, hy, u) + 4 * f.up * u * (1 - u), lerp(f.sz, hz, u));
    } else if (f.mode === 'bill') {
      // knocked off its line, and straight into a pelican
      const b = this.birds[f.bird], u = Math.min(1, f.t / f.dur); this.billTip(b, _p, 0.3);
      m.position.set(lerp(f.x, _p.x, u), lerp(f.y, _p.y, u) + 4 * 1.7 * u * (1 - u), lerp(f.z, _p.z, u));
    } else if (f.mode === 'head') { m.position.set(w.headPos.x, w.headPos.y + 0.3 + 0.05 * Math.sin(f.t * 40), w.headPos.z); } else { f.vy -= 12 * dt; m.position.x += f.vx * dt; m.position.y += f.vy * dt; m.position.z += f.vz * dt; }
    _d.copy(m.position).sub(_o);
    if (f.mode === 'head') { m.rotation.set(0.15 * Math.sin(f.t * 31), w.yaw + 1.45, 0.5 * Math.sin(f.t * 26), 'YXZ'); } else if (_d.lengthSq() > 1e-7) { m.rotation.set(-Math.atan2(_d.y, Math.hypot(_d.x, _d.z)) + (f.mode === 'go' ? 0 : f.t * 9), Math.atan2(_d.x, _d.z), Math.sin(f.t * 9) * 0.4, 'YXZ'); }
    this.fish.swim.set(f.t * (f.mode === 'head' ? 34 : 24), f.mode === 'head' ? 2.1 : 1.5, 0, 0);
    if (f.mode === 'bill' && f.t >= f.dur) { const b = this.birds[f.bird]; b.want = 0; b.gulp = 1.3; this.fish.mesh.visible = false; this.fly = null; if (this.onGulp) this.onGulp(); } else if (f.mode === 'head' && f.t > 1.0) { Object.assign(f, { mode: 'fall', t: 0, vx: 1.6 * Math.cos(w.yaw), vy: 3.2, vz: -1.6 * Math.sin(w.yaw) }); } else if (f.mode === 'fall' && m.position.y < -0.6) { this.splash(m.position.x, m.position.z, 0.3); m.visible = false; this.fly = null; }
  }
  knockFish(bird) { const f = this.fly, p = this.fish.mesh.position; if (!f) return; Object.assign(f, { mode: 'bill', t: 0, dur: 0.95, x: p.x, y: p.y, z: p.z, bird }); this.birds[bird].want = 1; }

  billTip(b, out, k = 0.58) { return out.set(0, -0.03 * k, k).applyMatrix4(b.hm || ZERO); }

  // ---------------------------------------------------------------- every frame. look: what the birds are watching
  update(dt, look, on3) {
    const G = this.game, t = G.time;
    // ---- the birds
    let wings = false;
    for (const b of this.birds) {
      b.t += dt; b.ph += dt;
      const m = b.mood, px = this.mk.x + b.top.x, py = b.top.y, pz = this.mk.z + b.top.z, s = b.size;
      let hy = 0, hp = 0.55 + 0.05 * Math.sin(b.ph * 0.9), jaw = 0, bag = 0.3, lean = 0, roll = 0, flap = 0, hop = 0, rate = 7, face = b.face;
      if (look && m !== 'sleep') {
        const dx = look.x - px, dz = look.z - pz, dy = look.y - (py + s * 0.95), a = wrapAngle(Math.atan2(dx, dz) - b.face), d = Math.hypot(dx, dz);
        face = b.face + clamp(a, -0.5, 0.5) * 0.35; hy = clamp(wrapAngle(Math.atan2(dx, dz) - b.yaw), -1.25, 1.25); hp = clamp(-Math.atan2(dy, d) + 0.12, -0.75, 0.85); rate = 9;
      }
      if (m === 'boo') { const k = Math.min(1, b.t * 4) * smoothstep(3, 2.2, b.t); hy += Math.sin(b.t * 13 + b.i) * 0.5 * k; hp = lerp(hp, 0.35, k); jaw = k * (0.6 + 0.4 * Math.sin(b.t * 17 + b.i * 2)); bag = 0.3 + k * 1.2; lean = 0.22 * k; rate = 16; }
      if (m === 'cheer') { const k = smoothstep(0, 0.2, b.t - b.i * 0.09) * smoothstep(2.3, 1.7, b.t); flap = k; hp = lerp(hp, -0.3, k); jaw = 0.45 * k * (0.5 + 0.5 * Math.sin(b.t * 20)); hop = Math.abs(Math.sin(b.t * 7 + b.i)) * 0.12 * k; }
      if (m === 'nod') { const k = smoothstep(1.4, 0.9, b.t); hp += Math.sin(b.t * 11 + b.i) * 0.28 * k; }
      if (m === 'laugh') { const k = smoothstep(2.4, 1.8, b.t); hp = lerp(hp, -0.55 + 0.3 * Math.sin(b.t * 16 + b.i * 1.7), k); jaw = k * (0.5 + 0.5 * Math.sin(b.t * 24 + b.i)); roll = 0.09 * Math.sin(b.t * 16 + b.i) * k; rate = 18; }
      if (m === 'soaked') { const k = smoothstep(1.9, 1.3, b.t); roll = 0.3 * Math.sin(b.t * 38 + b.i) * k; hy += 0.7 * Math.sin(b.t * 38 + b.i + 1) * k; flap = 0.5 * smoothstep(0, 0.1, b.t) * smoothstep(1.2, 0.8, b.t); rate = 30; if (k > 0.4 && Math.random() < dt * 40) G.particles.splash.spawn(px, py + s * 0.6, pz, (Math.random() - 0.5) * 5, 1 + Math.random() * 2, (Math.random() - 0.5) * 5, 0.6, 0.09); }
      if (m === 'tip') { // (she empties her pouch over somebody)
        const k = smoothstep(0, 0.3, b.t) * smoothstep(1.7, 1.2, b.t); hp = lerp(hp, 1.0, k); jaw = k; bag = 0.3 + 2.4 * smoothstep(0.6, 0.1, b.t - 0.5) * k; lean = 0.34 * k; rate = 13;
      }
      if (m === 'sleep') { const nod = smoothstep(0.55, 1, Math.sin(b.t * 2.1 - b.i * 1.7)); hy = [0.85, -0.8, -0.95][b.i]; hp = 0.72 + 0.22 * nod; lean = 0.05 + 0.05 * nod; bag = 0.2; rate = 6; } // (bill on the breast, nodding, one shut eye toward the lens)
      if (b.want) { jaw = 1; bag = 1.4; hp = -0.35; rate = 14; }
      if (b.gulp > 0) { b.gulp = Math.max(0, b.gulp - dt); const k = b.gulp / 1.3; bag = 0.4 + 2.2 * smoothstep(0, 0.6, k); hp = lerp(-1.0, 0.4, smoothstep(0.75, 1, k)); jaw = 0; rate = 12; }
      // a blink of life when nothing happens: a wing eased, a glance along the row
      hy += 0.1 * Math.sin(b.ph * 0.7) + 0.06 * Math.sin(b.ph * 1.9);
      b.yaw = damp(b.yaw, face, 4, dt); b.hy = damp(b.hy, hy, rate, dt); b.hp = damp(b.hp, hp, rate, dt); b.jaw = damp(b.jaw, jaw, 22, dt); b.bag = damp(b.bag, bag, 11, dt); b.lean = damp(b.lean, lean, 9, dt); b.roll = damp(b.roll, roll, 40, dt); b.flap = damp(b.flap, flap, 11, dt); b.hop = hop;
      const breathe = 1 + 0.008 * Math.sin(b.ph * 1.9);
      _b.compose(_p.set(px, py + b.hop * s, pz), _q.setFromEuler(_e.set(b.lean, b.yaw, b.roll, 'YXZ')), _s.set(s, s * breathe, s)); this.part.body.setMatrixAt(b.i, _b);
      // the head stays with the neck: only what it turns by is its own
      const hm = (b.hm ||= new THREE.Matrix4());
      hm.compose(PIV, _q.setFromEuler(_e.set(b.hp, clamp(b.hy, -2.6, 2.6), 0, 'YXZ')), _s.set(1, 1, 1)).premultiply(_b); this.part.head.setMatrixAt(b.i, hm);
      // (eyes shut in her sleep; otherwise a blink every few seconds)
      if ((b.blink = (b.blink ?? 1 + b.i) - dt) < -0.13) b.blink = 1.6 + Math.random() * 4.5;
      this.part.lid.setMatrixAt(b.i, m === 'sleep' ? b.t > 0.12 ? hm : ZERO : b.blink < 0 ? hm : ZERO);
      _m.compose(_p.set(0, 0, 0), _q.setFromEuler(_e.set(b.jaw * 0.5, 0, 0)), _s.set(1 + 0.25 * b.bag, 0.45 + b.bag, 1)).premultiply(hm); this.part.jaw.setMatrixAt(b.i, _m);
      if (b.flap > 0.03) {
        wings = true;
        const beat = Math.sin(b.t * 13 + b.i) * 0.55 + 0.25, k = b.flap;
        for (const sd of [1, -1]) { _m.compose(_p.set(0.15 * sd, 0.52, 0.08), _q.setFromEuler(_e.set(-0.95, sd * (1 - k) * 1.35, sd * beat * k, 'YXZ')), _s.set(k, 0.4 + 0.6 * k, 0.5 + 0.5 * k)).premultiply(_b); (sd > 0 ? this.part.openR : this.part.openL).setMatrixAt(b.i, _m); }
      } else { this.part.openR.setMatrixAt(b.i, ZERO); this.part.openL.setMatrixAt(b.i, ZERO); }
    }
    this.part.openL.visible = this.part.openR.visible = wings;
    for (const k in this.part) this.part[k].instanceMatrix.needsUpdate = true;
    // ---- the boards swing round on their hooks, and past the mark, and back
    for (let i = 0; i < 4; i++) {
      const b = this.bd[i];
      b.v += ((b.want - b.turn) * 130 - b.v * 11) * dt; b.turn += b.v * dt;
      if (i < 3) {
        const T = this.tops[i];
        _m.compose(_p.set(this.mk.x + T.x, 2.02, this.mk.z + 0.56), _q.setFromEuler(_e.set(0.03 * Math.sin(t * 1.1 + i), b.turn, 0.025 * Math.sin(t * 0.9 + i * 2))), _s.set(1, 1, 1));
      } else {
        b.up = damp(b.up, b.wantUp, 11, dt);
        if (b.off) { b.off += dt; b.vel.y -= 13 * dt; b.pos.addScaledVector(b.vel, dt); b.spin += dt * 11; if (b.pos.y < -0.5 && b.up) { b.up = b.wantUp = 0; this.splash(b.pos.x, b.pos.z, 0.3); } } else if (on3 && b.up > 0.01) {
          // (held up in her beak, on its stick, facing whoever has the lens)
          const h = on3.headPos; b.pos.set(h.x, h.y + 0.25 + 1.95 * b.up, h.z);
        }
        const cam = G.camera.position, yaw = Math.atan2(cam.x - b.pos.x, cam.z - b.pos.z);
        if (b.up > 0.01) _m.compose(b.pos, _q.setFromEuler(_e.set(b.off ? b.spin : -0.05, yaw, 0.05 * Math.sin(t * 2.3) + (b.off ? b.spin * 0.4 : 0), 'YXZ')), _s.setScalar(0.4 + 0.6 * b.up)); else _m.copy(ZERO);
        this.stick.visible = b.up > 0.01; if (this.stick.visible) { this.stick.matrixAutoUpdate = false; this.stick.matrix.copy(_m); this.stick.matrixWorldNeedsUpdate = true; }
      }
      this.boards.setMatrixAt(i, _m); this.num.array[i] = b.n;
    }
    this.boards.instanceMatrix.needsUpdate = true; this.num.needsUpdate = true;
    // ---- the light in the water
    const RU = this.ring.material.uniforms, LU = this.line.material.uniforms;
    if (this.pop > 0) { this.pop += dt * 1.7; RU.uPop.value = this.pop * this.pop; RU.uK.value = Math.max(0, 1 - this.pop) * 0.9; } else { RU.uPop.value = 0; RU.uK.value = damp(RU.uK.value, this.ringK, 5, dt); }
    this.ring.visible = RU.uK.value > 0.004;
    LU.uA.value = damp(LU.uA.value, this.lineA, 4, dt); LU.uB.value = damp(LU.uB.value, this.lineB, 4, dt); this.line.visible = LU.uA.value + LU.uB.value > 0.01;
    if (this.ring.visible && !this.pop && Math.random() < dt * 14) { const a = Math.random() * TAU, r = this.T.ringR; _p.set(Math.cos(a) * r, Math.sin(a) * r, 0).applyQuaternion(this.ring.quaternion).add(this.ringAt); G.particles.bubbles.spawn(_p.x, _p.y, _p.z, 0, 0.5, 0, 1.6, 0.09); }
    // ---- water in the air: as white as the light that falls on it
    const lit = G.particles.splash.lit;
    for (const c of this.crowns) { const u = c.material.uniforms; if (!c.visible) continue; u.uAge.value += dt; u.uLit.value.copy(lit); if (u.uAge.value > 1.2) c.visible = false; }
    if (this.fly) this.fishPos(dt);
  }
}
const _o2 = new THREE.Color(1, 1, 1);
