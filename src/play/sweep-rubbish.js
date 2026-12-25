// The rubbish of the big sweep: a dozen kinds, all made here except the bag (the sea's own drifting bag) and two things out of the
// treasure chest. Each kind is one instanced mesh, so sixty pieces cost a dozen draw calls. The same batches draw the litter that lies
// on the stretch for good (written once, when the stage changes) and, while a round is on, the pieces that are played for.
import * as THREE from 'three';
import { std } from '../core/shared.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { glassGeometry } from '../creatures/jellies.js';
import { mulberry32 } from '../core/util.js';

const _c = new THREE.Color(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _e = new THREE.Euler();

// ---------------------------------------------------------------- the material: paint, a tint for each piece where `aWear.x` says so, film that stirs
let MAT = null;
export function stuffMaterial() {
  return (MAT ||= std({ color: 0xffffff, vertexColors: true, roughness: 0.6, metalness: 0, envMapIntensity: 0.5, side: THREE.DoubleSide }, {
    key: 'sweepstuff', caustics: 0.5, rim: 0.16,
    vertexHead: 'attribute vec3 aLook; attribute vec2 aWear; attribute vec4 aTint; varying vec3 vLook; varying vec4 vWear;',
    vertexTransform: `vLook = aLook; vWear = vec4(aTint.rgb, aWear.x);
      if (aWear.y > 0.0) { float w = uTime * 2.1 + aTint.w * 40.0; transformed += normal * aWear.y * sin(w + position.y * 5.0 + position.x * 4.0); }`,
    fragHead: 'varying vec3 vLook; varying vec4 vWear;',
    // (bright paint in shallow water comes out white: held down, and the colour kept)
    fragDiffuse: '{ diffuseColor.rgb *= mix(vec3(1.0), vWear.rgb, vWear.a); float g = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11)); diffuseColor.rgb = max(vec3(0.0), mix(vec3(g), diffuseColor.rgb, 1.15)) * mix(0.8, 0.52, smoothstep(0.3, 0.9, g)) * mix(0.42, 1.0, smoothstep(1.2, 8.0, distance(vWPos, cameraPosition))); }',
    fragRoughness: 'roughnessFactor = vLook.x;',
    fragNormal: 'metalnessFactor = vLook.y;',
    // (thin plastic lets the light through, most at its edges. Everything gets a little: it has to be seen from across the field)
    fragEmissive: '{ float tr = 1.0 - abs(dot(normal, normalize(vViewPosition))); totalEmissiveRadiance += diffuseColor.rgb * (0.05 + vLook.z * (0.3 + 0.7 * tr * tr)) * (0.2 + 0.8 * uDay); }',
  }));
}

// one painted part. tint: how much of the piece's own colour it takes, soft: how far film stirs. Both may be functions of the place
function part(geo, color, { rough = 0.55, metal = 0, glow = 0, tint = 0, soft = 0, at, turn, scale } = {}) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone(), p = g.attributes.position, n = p.count, col = new Float32Array(n * 3), look = new Float32Array(n * 3), wear = new Float32Array(n * 2);
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
  const f = (v, x, y, z) => (typeof v === 'function' ? v(x, y, z) : v);
  for (let i = 0; i < n; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    _c.set(f(color, x, y, z)); col.set([_c.r, _c.g, _c.b], i * 3); look.set([rough, metal, glow], i * 3); wear.set([f(tint, x, y, z), f(soft, x, y, z)], i * 2);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('aLook', new THREE.BufferAttribute(look, 3)); g.setAttribute('aWear', new THREE.BufferAttribute(wear, 2));
  if (scale) g.scale(...(Array.isArray(scale) ? scale : [scale, scale, scale]));
  if (turn) { g.rotateX(turn[0]); g.rotateY(turn[1]); g.rotateZ(turn[2]); }
  if (at) g.translate(...at);
  return g;
}
const weld = (L) => mergeGeometries(L);
const lathe = (pts, seg = 16) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg);
const box = (x, y, z) => new THREE.BoxGeometry(x, y, z);
const tube = (pts, r, n = 12, m = 5) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((v) => new THREE.Vector3(...v))), n, r, m);
// a dent: everything on one side of a plane pushed in a little
const dent = (geo, x, y, r, k) => { const p = geo.attributes.position; for (let i = 0; i < p.count; i++) { const d = Math.hypot(p.getX(i) - x, p.getY(i) - y, p.getZ(i)); if (d < r) p.setX(i, p.getX(i) - Math.sign(x) * k * (1 - d / r)); } geo.computeVertexNormals(); return geo; };
// (something from the treasure chest: painted already, it only needs to know what may change colour)
function adopt(src, hex, size) {
  const g = src.clone(), n = g.attributes.position.count, col = g.attributes.color.clone(), wear = new Float32Array(n * 2);
  for (const h of hex) { _c.set(h); for (let i = 0; i < n; i++) if (Math.hypot(col.getX(i) - _c.r, col.getY(i) - _c.g, col.getZ(i) - _c.b) < 0.02) { col.setXYZ(i, 1, 1, 1); wear[i * 2] = 1; } }
  g.setAttribute('color', col); g.setAttribute('aWear', new THREE.BufferAttribute(wear, 2)); g.computeBoundingBox();
  const b = g.boundingBox; g.translate(0, -(b.min.y + b.max.y) / 2, 0); g.scale(size, size, size);
  return g;
}

const SHAPE = {
  bottle: () => weld([
    part(lathe([[0, -0.5], [0.12, -0.5], [0.165, -0.45], [0.165, -0.3], [0.145, -0.27], [0.165, -0.24], [0.165, 0.1], [0.15, 0.2], [0.062, 0.36], [0.056, 0.42], [0, 0.42]], 14), '#8fcfc8', { rough: 0.16, glow: 0.7 }),
    part(new THREE.CylinderGeometry(0.171, 0.171, 0.25, 14, 1, true), (x, y) => (Math.abs(y) > 0.1 ? '#ffffff' : '#f2f2f2'), { rough: 0.5, tint: (x, y) => (Math.abs(y) > 0.1 ? 0 : 1), at: [0, -0.07, 0] }),
    part(new THREE.CylinderGeometry(0.074, 0.074, 0.1, 10), '#ffffff', { tint: 1, at: [0, 0.45, 0] }),
  ]),
  can: () => weld([
    part(dent(new THREE.CylinderGeometry(0.17, 0.17, 0.44, 18, 4, true), 0.17, 0.04, 0.2, 0.09), '#ffffff', { rough: 0.3, metal: 0.15, tint: 1 }),
    part(new THREE.CylinderGeometry(0.1725, 0.1725, 0.075, 18, 1, true), '#f4f1e8', { rough: 0.35, at: [0, -0.12, 0] }),
    part(lathe([[0.17, 0.22], [0.135, 0.275], [0.128, 0.262], [0, 0.258]], 18), '#c4ccd0', { rough: 0.28, metal: 0.5 }), part(lathe([[0, -0.262], [0.125, -0.27], [0.17, -0.22]], 18), '#c4ccd0', { rough: 0.28, metal: 0.5 }),
    part(new THREE.SphereGeometry(0.05, 8, 5), '#15181b', { scale: [1.2, 0.15, 0.8], at: [0.05, 0.263, 0] }),
  ]),
  rings: () => weld([0, 1, 2, 3, 4, 5].map((i) => part(new THREE.TorusGeometry(0.185, 0.026, 5, 14), '#e9f4f2', { rough: 0.3, glow: 0.8, soft: 0.02, scale: [1, 1, 0.6], turn: [Math.PI / 2 + ((i % 3) - 1) * 0.16, 0, 0], at: [(i < 3 ? -1 : 1) * 0.192, Math.abs((i % 3) - 1) * 0.06, ((i % 3) - 1) * 0.375] }))),
  packet: () => {
    const g = new THREE.PlaneGeometry(0.62, 0.86, 9, 12), p = g.attributes.position, r = mulberry32(5), b = [];
    for (let i = 0; i < p.count; i++) b.push(r());
    const side = (k) => { const h = g.clone(), q = h.attributes.position; for (let i = 0; i < q.count; i++) { const u = p.getX(i) / 0.31, v = p.getY(i) / 0.43, e = (1 - u * u) * (1 - v * v * v * v); q.setZ(i, k * (0.115 * e + 0.045 * (b[i] - 0.5) * Math.min(1, e * 3))); q.setX(i, p.getX(i) * (1 - 0.07 * (1 - Math.abs(v)))); } const f = h.toNonIndexed(); f.computeVertexNormals(); return f; };
    const face = (x, y) => (Math.abs(y) > 0.375 ? '#d5dade' : Math.hypot(x, y - 0.04) < 0.155 ? '#fff3c4' : y < -0.2 && y > -0.27 ? '#fff3c4' : '#ffffff'), t = (x, y) => (Math.abs(y) > 0.375 || Math.hypot(x, y - 0.04) < 0.155 || (y < -0.2 && y > -0.27) ? 0 : 1);
    return weld([part(side(1), face, { rough: 0.32, metal: 0.12, tint: t, soft: 0.022 }), part(side(-1), face, { rough: 0.32, metal: 0.12, tint: t, soft: 0.022 })]);
  },
  cup: () => weld([
    part(lathe([[0, -0.36], [0.145, -0.36], [0.2, 0.24]], 16), '#f3efe6', { rough: 0.7, glow: 0.12 }), part(lathe([[0.166, -0.18], [0.194, 0.09]], 16), '#ffffff', { rough: 0.8, tint: 1 }),
    part(lathe([[0.215, 0.22], [0.215, 0.27], [0.18, 0.29], [0.17, 0.33], [0, 0.33]], 16), '#f7f7f4', { rough: 0.35, glow: 0.2 }), part(tube([[0.05, 0.1, 0], [0.06, 0.45, 0.02], [0.08, 0.62, 0.03], [0.2, 0.72, 0.05]], 0.024, 8, 6), '#e8463c', { rough: 0.4 }),
  ]),
  tyre: () => {
    const g = new THREE.TorusGeometry(0.56, 0.215, 9, 34), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), d = Math.hypot(x, y), a = Math.atan2(y, x), out = Math.max(0, (d - 0.62) / 0.155), k = 1 + (Math.round(a / (Math.PI / 17)) % 2 ? 0.045 : 0) * Math.min(1, out * 2); p.setXYZ(i, x * k * (out > 0.75 ? 0.975 : 1), y * k * (out > 0.75 ? 0.975 : 1), z * 0.98); }
    g.computeVertexNormals();
    const moss = (x, y, z) => { const n = Math.sin(x * 9 + 1) * Math.sin(y * 8 + 2) + 0.4 * Math.sin(z * 21); return n > 0.55 ? '#5d6b3f' : n < -0.75 ? '#8b8676' : '#2f3336'; };
    return weld([part(g, moss, { rough: 0.85, turn: [Math.PI / 2, 0, 0] })]);
  },
  seat: () => {
    const egg = (a, b) => { const s = new THREE.Shape(); for (let i = 0; i <= 26; i++) { const t = (i / 26) * 6.2832, y = Math.sin(t); s[i ? 'lineTo' : 'moveTo'](Math.cos(t) * a * (1 - 0.1 * y), y * b); } return s; };
    const ring = egg(0.45, 0.56); ring.holes.push(egg(0.26, 0.35)); const o = (d) => ({ depth: d, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 2, curveSegments: 1 });
    return weld([
      part(new THREE.ExtrudeGeometry(ring, o(0.05)), '#f6f4ec', { rough: 0.22, glow: 0.12, turn: [Math.PI / 2, 0, 0], at: [0, 0, 0.12] }),
      part(new THREE.ExtrudeGeometry(egg(0.45, 0.56), o(0.02)), '#f6f4ec', { rough: 0.22, glow: 0.12, turn: [0.22, 0, 0], at: [0, 0.6, -0.56] }),
      part(new THREE.CylinderGeometry(0.035, 0.035, 0.5, 8), '#aab2b6', { rough: 0.25, metal: 0.6, turn: [0, 0, Math.PI / 2], at: [0, 0.04, -0.5] }),
    ]);
  },
  basket: () => {
    const L = [], red = '#e0382c', w = (y) => 0.5 + 0.1 * y, d = (y) => 0.33 + 0.09 * y;
    for (const y of [-0.3, -0.12, 0.06, 0.24]) { const t = y > 0.2 ? 0.055 : 0.026; for (const s of [-1, 1]) L.push(part(box(2 * w(y) + 0.03, t, 0.03), red, { rough: 0.4, at: [0, y, s * d(y)] }), part(box(0.03, t, 2 * d(y) + 0.03), red, { rough: 0.4, at: [s * w(y), y, 0] })); }
    for (let i = 0; i < 7; i++) for (const s of [-1, 1]) L.push(part(box(0.026, 0.54, 0.02), red, { rough: 0.4, turn: [s * 0.16, 0, 0], at: [(-0.45 + i * 0.15), -0.03, s * (d(-0.03) + 0.005)] }));
    for (let i = 0; i < 5; i++) for (const s of [-1, 1]) L.push(part(box(0.02, 0.54, 0.026), red, { rough: 0.4, turn: [0, 0, -s * 0.18], at: [s * (w(-0.03) + 0.005), -0.03, -0.26 + i * 0.13] }));
    L.push(part(box(0.94, 0.03, 0.6), '#b92c22', { rough: 0.5, at: [0, -0.31, 0] }));
    for (const s of [-1, 1]) L.push(part(tube([[-0.3, 0.24, s * 0.35], [-0.26, 0.5, s * 0.2], [0, 0.6, s * 0.14], [0.26, 0.5, s * 0.2], [0.3, 0.24, s * 0.35]], 0.024, 14, 5), '#3b4247', { rough: 0.5 }));
    return weld(L);
  },
};

const PLASTIC = ['#e4483b', '#2f78c4', '#f0b429', '#3aa65b', '#e9e4d8', '#d6589b'];
// id, how it is called, what it pays on top of a piece, how it lies on the sand (turned over x, how deep it sits), how often it turns up
export const KINDS = [
  { id: 'bottle', w: 4, cap: 34, lie: 1.5, sit: 0.1, tints: ['#3a7fd0', '#e8463c', '#2fa36a', '#f3c13a'] },
  { id: 'can', w: 4, cap: 34, lie: 1.45, sit: 0.1, tints: ['#d6342b', '#2c6fc0', '#2f9a58', '#f0a92a', '#6c4aa8'] },
  { id: 'bag', w: 3.2, cap: 24, lie: 0, sit: 0.9 },
  { id: 'packet', w: 3, cap: 26, lie: 1.4, sit: 0.08, tints: ['#e23f38', '#2b8f55', '#2c66b8', '#f09a22', '#8b3fa0'] },
  { id: 'rings', w: 2.2, cap: 20, lie: 0.1, sit: 0.06 },
  { id: 'cup', w: 2.4, cap: 22, lie: 1.6, sit: 0.13, tints: ['#8a5a34', '#2d7d6b', '#c0392f'] },
  { id: 'flipflop', w: 1.8, cap: 18, lie: 0.1, sit: 0.06, tints: PLASTIC },
  { id: 'tyre', w: 1.1, cap: 12, lie: 0.12, sit: 0.13 },
  { id: 'seat', name: 'A toilet seat', worth: 10, cap: 4, lie: 0.2, sit: 0.1 },
  { id: 'basket', name: 'A shopping basket', worth: 10, cap: 4, lie: 0.5, sit: 0.3 },
  { id: 'gnome', name: 'A garden gnome', worth: 20, cap: 4, lie: 0.3, sit: 0.5 },
];
export const KIND = Object.fromEntries(KINDS.map((k, i) => [k.id, i]));
const SIZE = { bottle: 1.02, can: 1.12, packet: 1.12, rings: 1.05, cup: 1.05, tyre: 1.0, seat: 1.0, basket: 1.05 };
const COMMON = KINDS.map((k, i) => [i, k.w || 0]).filter((q) => q[1]), SUM = COMMON.reduce((a, q) => a + q[1], 0);
export const pick = (r) => { let x = r * SUM; for (const [i, w] of COMMON) if ((x -= w) < 0) return i; return 0; };

export class Rubbish {
  constructor(game) {
    const S = game.scene, chest = (game.treasures && game.treasures.shape) || {}, food = game.food && game.food.kit && game.food.kit.plastic;
    this.meshes = KINDS.map((K) => {
      let geo, mat = stuffMaterial(), glass = false;
      if (K.id === 'bag' && food) {
        // (cut like a bell and beating like one: a jellyfish, from a little way off. That is the whole trouble with bags)
        glass = true; mat = food[0].mat; geo = glassGeometry(food[0].src.geometry, K.cap); food[0].src.geometry.computeBoundingBox();
        const b = food[0].src.geometry.boundingBox; K.size = 1.55 / Math.max(b.max.y - b.min.y, b.max.x - b.min.x); K.dy = -(b.max.y + b.min.y) / 2;
      } else if (K.id === 'gnome' && chest.gnome) geo = adopt(chest.gnome[0][0], [], 1.15);
      else if (K.id === 'flipflop' && chest.flipflop) geo = adopt(chest.flipflop[0][0], ['#ff6f4e', '#2aa7b8'], 0.92);
      else { const f = SHAPE[K.id] || SHAPE.bottle, k = SIZE[K.id] || 1; geo = f(); geo.scale(k, k, k); }
      if (!glass) geo.setAttribute('aTint', new THREE.InstancedBufferAttribute(new Float32Array(K.cap * 4), 4).setUsage(THREE.DynamicDrawUsage));
      const m = new THREE.InstancedMesh(geo, mat, K.cap);
      m.name = 'sweep:' + K.id; m.count = 0; m.visible = false; m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      if (glass) m.renderOrder = 6; else { m.receiveShadow = true; m.userData.shadowDone = true; }
      S.add(m);
      return m;
    });
    this.fixed = KINDS.map(() => 0); this.n = KINDS.map(() => 0); this.litter = false; this.shown = true;
  }
  // pos, quat, size, which of its colours, a number of its own (0..1)
  put(k, pos, quat, size, tint = 0, own = 0) {
    const K = KINDS[k], m = this.meshes[k], i = this.n[k];
    if (i >= K.cap) return;
    this.n[k]++;
    const glass = K.size !== undefined, z = glass ? K.size * size : size;
    _m.compose(pos, quat, _s.set(z, z, z)).toArray(m.instanceMatrix.array, i * 16);
    if (glass) {
      m.geometry.attributes.aJ.array.set([own, 0.55 + own * 0.3, own, 1], i * 4); m.geometry.attributes.aFx.array.set([0, 0, 1, 0], i * 4);
    } else { const t = K.tints; _c.set(t ? t[tint % t.length] : '#ffffff'); m.geometry.attributes.aTint.array.set([_c.r, _c.g, _c.b, own], i * 4); }
  }
  begin(litter) { for (let k = 0; k < this.n.length; k++) this.n[k] = litter ? this.fixed[k] : 0; }
  end() {
    for (let k = 0; k < this.n.length; k++) {
      const m = this.meshes[k], n = this.n[k];
      m.count = n; m.visible = n > 0 && this.shown;
      if (!n) continue;
      m.instanceMatrix.needsUpdate = true;
      const g = m.geometry.attributes; if (g.aJ) { g.aJ.needsUpdate = true; g.aFx.needsUpdate = true; } else g.aTint.needsUpdate = true;
    }
  }
  show(v) { if (v === this.shown) return; this.shown = v; for (let k = 0; k < this.n.length; k++) this.meshes[k].visible = v && this.meshes[k].count > 0; }
  // what lies on the sand for good: [{ k, x, y, z, yaw, tilt, own }]
  lay(list) {
    this.begin(false);
    for (const p of list) { const K = KINDS[p.k]; _q.setFromEuler(_e.set((K.lie || 0) + p.tilt * 0.35, p.yaw, p.tilt * 0.3, 'YXZ')); this.put(p.k, _s2.set(p.x, p.y + K.sit, p.z), _q, 1, Math.floor(p.own * 7), p.own); }
    for (let k = 0; k < this.n.length; k++) this.fixed[k] = this.n[k];
    this.end();
  }
}
const _s2 = new THREE.Vector3();
let ONE = null;
export const rubbishOf = (game) => (ONE ||= new Rubbish(game));
