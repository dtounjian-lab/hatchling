// What the sea gives them: shells, sea glass, fossil teeth, things off the freighter, and a few things nobody can explain.
// Every bottle, sweep and favor ends with one. They are kept by game.home ("find.<id>" -> how many), in the room or in this
// browser, and they are what the cove is decorated with.
//
//   T = game.treasures
//   T.list                     every kind there is: { id, name, kind: shell|glass|tooth|ship|silly|sky|deep, rare, given }
//   T.def(id)                  one of them
//   T.make(id)                 a THREE.Group about one unit across, standing on y = 0. Make what you need in your constructor
//                              (or in setup, in the dark): shapes and materials are shared and built before play
//   T.icon(id)                 the address of a small picture of it, for the page (hats too)
//   T.roll(r, { kind, rare })  a find for a random number 0..1: the same number gives the same find in both windows
//   T.give(id, { once, by })   it is theirs, and a small note says so. once: an id of the occasion, so two windows saying it count as one
//   T.have() / T.count(id)     what lies in the chest: [{ id, n }], and how many of one
//   T.spend(id)                one out of the chest again (into a bottle, onto the sand of the cove)
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { std } from '../core/shared.js';
import { Assets } from '../core/assets.js';
import { toothGeometry, toothLook } from '../album/tooth.js';
import './teeth-kinds.js'; // (three more sharks)
import { relic } from '../today/relics.js';
import { SHORE, shoreKit } from '../world/shells.js'; // [shells]
import { DEEP_FINDS, findShape } from '../world/deepFind.js'; // [deep]

const BASE = (import.meta.env.BASE_URL || '/') + 'assets/find/';
export const TREASURES = [
  { id: 'scallop', name: 'Calico scallop', kind: 'shell', file: 'shell_scallop' },
  { id: 'cockle', name: 'Giant cockle', kind: 'shell', file: 'shell_cockle' },
  { id: 'olive', name: 'Lettered olive', kind: 'shell', file: 'shell_olive' },
  { id: 'crown_conch', name: 'Crown conch', kind: 'shell', file: 'shell_crown_conch' },
  { id: 'sand_dollar', name: 'Sand dollar', kind: 'shell', file: 'shell_sand_dollar' },
  { id: 'sea_star', name: 'Sea star', kind: 'shell', file: 'shell_starfish' },
  { id: 'sea_biscuit', name: 'Sea biscuit', kind: 'shell', file: 'shell_sea_biscuit' },
  { id: 'thorny_oyster', name: 'Thorny oyster', kind: 'shell', file: 'shell_thorny_oyster' },
  { id: 'junonia', name: 'Junonia', kind: 'shell', file: 'shell_junonia', rare: true },
  // (given: these ten are only for whoever walks the tide line, one of a kind each life: world/shells.js) [shells]
  ...SHORE.map((s) => ({ id: s.id, name: s.name, kind: 'shell', shore: true, given: true, rare: s.shore === 'rare' })),
  { id: 'glass_sea', name: 'Seafoam sea glass', kind: 'glass', color: '#7fd8bd' },
  { id: 'glass_amber', name: 'Amber sea glass', kind: 'glass', color: '#d98a2b' },
  { id: 'glass_cobalt', name: 'Cobalt sea glass', kind: 'glass', color: '#2f63d6' },
  { id: 'glass_rose', name: 'Rose sea glass', kind: 'glass', color: '#e4688f', rare: true },
  { id: 'tooth_lemon', name: 'Lemon shark tooth', kind: 'tooth', tooth: 'lemon' },
  { id: 'tooth_tiger', name: 'Tiger shark tooth', kind: 'tooth', tooth: 'tiger' },
  { id: 'tooth_megalodon', name: 'Megalodon tooth', kind: 'tooth', tooth: 'megalodon', rare: true },
  // (given: never drawn by lot. These five lie only in the tooth beds, and somebody has to dig for them: games/teeth.js)
  { id: 'tooth_sand_tiger', name: 'Sand tiger tooth', kind: 'tooth', tooth: 'sand_tiger', given: true },
  { id: 'tooth_bull', name: 'Bull shark tooth', kind: 'tooth', tooth: 'bull', given: true },
  { id: 'tooth_dusky', name: 'Dusky shark tooth', kind: 'tooth', tooth: 'dusky', given: true },
  { id: 'tooth_mako', name: 'Mako tooth', kind: 'tooth', tooth: 'mako', given: true },
  { id: 'tooth_great_white', name: 'Great white tooth', kind: 'tooth', tooth: 'great_white', rare: true, given: true },
  { id: 'lantern', name: "Ship's lantern", kind: 'ship', relic: 'lantern', rare: true },
  { id: 'bell', name: "Ship's bell", kind: 'ship', relic: 'bell', rare: true },
  { id: 'compass', name: 'Boat compass', kind: 'ship', relic: 'compass' },
  { id: 'cup', name: 'Dented tin cup', kind: 'ship', relic: 'cup' },
  { id: 'duck', name: 'Rubber duck', kind: 'silly' },
  { id: 'flipflop', name: 'One flip-flop', kind: 'silly' },
  { id: 'sailboat', name: 'Toy sailboat', kind: 'silly' },
  { id: 'gnome', name: 'Garden gnome', kind: 'silly', rare: true },
  { id: 'star', name: 'A fallen star', kind: 'sky', rare: true, given: true }, // (whoever was there first when it came down: src/today/magic-stars.js)
  // (given: one of these lies at the bottom of the drop, another in each life: world/deepFind.js) [deep]
  ...DEEP_FINDS.map((f) => ({ id: f.id, name: f.name, kind: 'deep', rare: true, given: true })),
];
const BY = Object.fromEntries(TREASURES.map((t) => [t.id, t]));

// ---------------------------------------------------------------- one material for everything made here (hats.js too)
let MAT = null;
export function toyMaterial() {
  return (MAT ||= std({ color: 0xffffff, vertexColors: true, roughness: 0.6, metalness: 0, envMapIntensity: 0.55 }, {
    key: 'treasure', caustics: 0.55, rim: 0.12,
    vertexHead: 'attribute vec3 aLook; varying vec3 vLook;', vertexTransform: 'vLook = aLook;',
    fragHead: 'varying vec3 vLook;',
    // (bright paint in shallow water comes out white: held down a little, and the colour kept)
    fragDiffuse: '{ float g = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11)); diffuseColor.rgb = max(vec3(0.0), mix(vec3(g), diffuseColor.rgb, 1.12)) * mix(0.72, 0.46, smoothstep(0.3, 0.9, g)); }',
    fragRoughness: 'roughnessFactor = vLook.x;',
    fragNormal: 'metalnessFactor = vLook.y;',
    // (glass: the light that comes through it, strongest at its thin edges)
    fragEmissive: '{ float tr = 1.0 - abs(dot(normal, normalize(vViewPosition))); totalEmissiveRadiance += diffuseColor.rgb * vLook.z * (0.25 + 0.75 * tr * tr) * (0.2 + 0.8 * uDay); }',
  }));
}
const _c = new THREE.Color();
// a painted piece: rough and metal as usual, glow for glass
export function part(geo, color, { rough = 0.6, metal = 0, glow = 0, at = null, turn = null, scale = null } = {}) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone(), n = g.attributes.position.count, col = new Float32Array(n * 3), look = new Float32Array(n * 3), p = g.attributes.position;
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
  for (let i = 0; i < n; i++) {
    if (typeof color === 'function') _c.set(color(p.getX(i), p.getY(i), p.getZ(i))); else _c.set(color);
    col.set([_c.r, _c.g, _c.b], i * 3); look.set([rough, metal, glow], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('aLook', new THREE.BufferAttribute(look, 3));
  if (scale) g.scale(...[].concat(scale).length === 3 ? scale : [scale, scale, scale]);
  if (turn) { g.rotateX(turn[0]); g.rotateY(turn[1]); g.rotateZ(turn[2]); }
  if (at) g.translate(...at);
  return g;
}
export const weld = (parts) => { const g = mergeGeometries(parts); g.computeBoundingSphere(); return g; };
export const lathe = (pts, seg = 22) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg);
const ball = (r, w = 16, h = 12) => new THREE.SphereGeometry(r, w, h);
const tube = (a, b, h, seg = 14, open = false) => new THREE.CylinderGeometry(b, a, h, seg, 1, open).translate(0, h / 2, 0); // (a: at the foot)

// a pebble of glass, tumbled for forty years: no edge left on it, no two sides alike
function pebble(color, k) {
  let g = new THREE.IcosahedronGeometry(0.5, 4); g.deleteAttribute('uv'); g.deleteAttribute('normal'); g = mergeVertices(g, 1e-4); // (one skin, so the light runs round it)
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(z, x);
    const r = 1 + 0.16 * Math.sin(a * 3 + k) + 0.1 * Math.sin(a * 2 + k * 2.3), flat = 0.42 + 0.06 * Math.sin(a * 2 + k);
    p.setXYZ(i, x * r, Math.sign(y) * Math.pow(Math.abs(y) * 2, 0.7) * 0.5 * flat + flat * 0.5, z * r * 0.76);
  }
  g.computeVertexNormals();
  return weld([part(g, color, { rough: 0.52, glow: 0.55 })]);
}
// a stone from very far away: a crust burnt black, and the fire still in its cracks
function star() {
  const v = new THREE.Vector3(), skin = (r, d) => { let g = new THREE.IcosahedronGeometry(r, d); g.deleteAttribute('uv'); g.deleteAttribute('normal'); return mergeVertices(g, 1e-4); };
  const lump = ({ x, y, z }) => 0.42 * (1 + 0.16 * Math.sin(x * 3.1 + 1) * Math.sin(y * 2.7) + 0.09 * Math.sin(z * 5.3 + x * 4.1));
  const each = (g, k) => { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).normalize(); v.multiplyScalar(lump(v) * k(v)); p.setXYZ(i, v.x * 1.08, v.y * 0.92, v.z); } g.computeVertexNormals(); return g; };
  const crust = each(skin(1, 16), ({ x, y, z }) => {
    const c = Math.min(Math.abs(Math.sin(x * 4.2 + 1.7 * Math.sin(y * 3.1 + 0.6)) + 0.25 * z), Math.abs(Math.sin(z * 3.9 + 1.5 * Math.sin(x * 3.3 + 2.0)) - 0.2 * y));
    return 1 - 0.24 * Math.max(0, 1 - c / 0.2);
  });
  return weld([
    part(crust, (x, y, z) => (Math.sin(x * 40 + y * 31) * Math.sin(z * 37) > 0.2 ? '#3a302a' : '#241d1a'), { rough: 0.8, at: [0, 0.4, 0] }),
    part(each(skin(1, 8), () => 0.93), (x, y) => (y > 0 ? '#ffb04a' : '#ff7a22'), { rough: 0.5, glow: 2.2, at: [0, 0.4, 0] }),
  ]);
}
const SILLY = {
  duck: () => weld([
    part(ball(0.36), '#f5c21c', { rough: 0.32, scale: [1, 0.78, 1.22], at: [0, 0.27, 0] }),
    part(ball(0.2), '#f5c21c', { rough: 0.32, scale: [0.9, 0.75, 0.9], at: [0, 0.36, -0.42], turn: [-0.5, 0, 0] }), // the tail turned up
    part(ball(0.235), '#f7c825', { rough: 0.32, at: [0, 0.7, 0.2] }),
    part(ball(0.1, 12, 8), '#e2661a', { rough: 0.4, scale: [1.25, 0.42, 1.2], at: [0, 0.665, 0.46] }),
    part(ball(0.036, 8, 6), '#15161a', { rough: 0.15, at: [0.115, 0.765, 0.385] }), part(ball(0.036, 8, 6), '#15161a', { rough: 0.15, at: [-0.115, 0.765, 0.385] }),
  ]),
  flipflop: () => {
    const s = new THREE.Shape(); s.moveTo(-0.15, -0.5); s.bezierCurveTo(-0.2, -0.62, 0.2, -0.62, 0.16, -0.5); s.bezierCurveTo(0.12, -0.2, 0.24, 0.12, 0.23, 0.32); s.bezierCurveTo(0.2, 0.62, -0.17, 0.62, -0.2, 0.32); s.bezierCurveTo(-0.22, 0.1, -0.1, -0.2, -0.15, -0.5);
    const sole = (h) => new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 1, curveSegments: 12 }).rotateX(Math.PI / 2);
    const strap = (x) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[0.015, 0.09, 0.32], [x * 0.5, 0.25, 0.2], [x * 0.95, 0.2, -0.02], [x, 0.09, -0.16]].map((v) => new THREE.Vector3(...v))), 14, 0.026, 6);
    return weld([part(sole(0.05), '#f3f0e6', { rough: 0.85, at: [0, 0.06, 0] }), part(sole(0.03), '#2aa7b8', { rough: 0.8, at: [0, 0.1, 0] }), part(strap(0.19), '#ff6f4e', { rough: 0.5 }), part(strap(-0.17), '#ff6f4e', { rough: 0.5 })]);
  },
  sailboat: () => {
    const hull = ball(0.5, 20, 12), p = hull.attributes.position;
    for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) * 0.42 * (1 - 0.5 * Math.max(0, p.getZ(i) * 2 - 0.2)), Math.min(p.getY(i), 0.05) * 0.62 + 0.31, p.getZ(i));
    hull.computeVertexNormals();
    const sail = (pts) => { const s = new THREE.Shape(); pts.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y))); return new THREE.ExtrudeGeometry(s, { depth: 0.012, bevelEnabled: false }).rotateY(-Math.PI / 2); };
    return weld([
      part(hull, (x, y) => (y > 0.27 ? '#f4efe2' : '#c23a2e'), { rough: 0.45 }), part(tube(0.02, 0.014, 0.8, 8), '#8a6238', { at: [0, 0.3, 0.06] }),
      part(sail([[0, 0.44], [-0.42, 0.46], [0, 1.06]]), '#fbf6e6', { rough: 0.9, at: [0, 0, 0.04] }), part(sail([[0.04, 0.46], [0.36, 0.44], [0.04, 0.94]]), '#f3b43a', { rough: 0.9, at: [0, 0, 0.06] }),
    ]);
  },
  gnome: () => weld([
    part(lathe([[0, 0], [0.24, 0], [0.27, 0.08], [0.23, 0.34], [0.13, 0.5], [0, 0.52]]), '#3a66a8', { rough: 0.7 }),
    part(new THREE.TorusGeometry(0.245, 0.026, 6, 20).rotateX(Math.PI / 2), '#3b2a1d', { at: [0, 0.22, 0] }),
    part(ball(0.145), '#e9b08e', { rough: 0.6, at: [0, 0.58, 0.02] }), part(ball(0.045, 8, 6), '#e08d72', { at: [0, 0.575, 0.165] }),
    part(ball(0.15, 14, 10), '#f3f0e8', { rough: 0.95, scale: [0.9, 1.15, 0.55], at: [0, 0.44, 0.12] }),
    part(lathe([[0.17, 0], [0.165, 0.03], [0.1, 0.2], [0.045, 0.36], [0, 0.44]]), '#c5302b', { rough: 0.75, at: [0, 0.62, -0.01], turn: [-0.08, 0, 0] }),
    part(ball(0.021, 8, 6), '#17181c', { rough: 0.2, at: [0.052, 0.612, 0.146] }), part(ball(0.021, 8, 6), '#17181c', { rough: 0.2, at: [-0.052, 0.612, 0.146] }),
    part(ball(0.075, 10, 8), '#4a3222', { scale: [0.9, 0.7, 1.4], at: [0.11, 0.04, 0.2] }), part(ball(0.075, 10, 8), '#4a3222', { scale: [0.9, 0.7, 1.4], at: [-0.11, 0.04, 0.2] }),
  ]),
};

const el = (cls, html = '') => { const d = document.createElement('div'); d.className = cls; d.innerHTML = html; return d; };

export class Treasures {
  constructor(game) {
    this.game = game; game.treasures = this;
    this.list = TREASURES;
    this.shape = {}; // id -> [[geometry, material], ...]
    this.toothMat = null;
    this.bank = new THREE.Group(); this.bank.visible = false; this.bank.name = 'treasures';
    game.scene.add(this.bank); // (one of each, never seen: that is how the shaders and textures get built before play)
    this.note = el('find-note', '<img alt=""><div><span></span><b></b><small></small></div>');
    (document.getElementById('hud') || document.body).append(this.note);
    this.queue = []; this.noteT = 0;
  }
  // the shells are the beach's own scans (loaded already). Called while the sea is gathered
  async load() {
    let k = 1;
    for (const t of TREASURES) {
      if (t.kind === 'deep') this.shape[t.id] = [findShape(t.id)]; // [deep]
      else if (t.kind === 'sky') this.shape[t.id] = [[star(), toyMaterial()]];
      else if (t.kind === 'glass') this.shape[t.id] = [[pebble(t.color, k++ * 1.7), toyMaterial()]];
      else if (t.kind === 'silly') this.shape[t.id] = [[SILLY[t.id](), toyMaterial()]];
      else if (t.kind === 'tooth') {
        // (painted per tooth: one material does for all of them)
        this.toothMat ||= {};
        const m = (this.toothMat[t.tooth] = toothLook(t.tooth));
        const g = toothGeometry(t.tooth).clone(); g.computeBoundingBox(); g.translate(0, -g.boundingBox.min.y, 0);
        this.shape[t.id] = [[g, m]];
      } else if (t.shore) { const k = await shoreKit(); this.shape[t.id] = [[k.geo[t.id], k.mat]]; // [shells]
      } else if (t.kind === 'shell') { try { this.shape[t.id] = await this.shell(t.file); } catch (e) { console.warn('no shell', t.file); this.shape[t.id] = [[pebble('#e8dcc4', k++), toyMaterial()]]; } }
    }
    for (const t of TREASURES) this.bank.add(this.make(t.id));
  }
  async shell(file) {
    const g = await Assets.model(file); let src = null;
    g.scene.updateMatrixWorld(true); g.scene.traverse((o) => { if (o.isMesh && !src) src = o; });
    const geo = src.geometry.clone().applyMatrix4(src.matrixWorld), s = src.material; geo.computeBoundingBox();
    const b = geo.boundingBox, len = Math.max(b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z);
    geo.translate(-(b.min.x + b.max.x) / 2, -b.min.y, -(b.min.z + b.max.z) / 2); geo.scale(1 / len, 1 / len, 1 / len);
    const o = { color: s.color ? s.color.clone() : 0xffffff, roughness: 0.7, metalness: 0 };
    for (const q of ['map', 'normalMap', 'roughnessMap', 'aoMap']) if (s[q]) o[q] = s[q];
    return [[geo, std(o, { key: 'treasureShell', caustics: 0.55, rim: 0.12 })]];
  }
  def(id) { return BY[id]; }
  make(id) {
    const t = BY[id], g = t && t.relic ? relic(t.relic) : new THREE.Group();
    if (!t || !t.relic) for (const [geo, mat] of this.shape[id] || this.shape.glass_sea) { const m = new THREE.Mesh(geo, mat); m.receiveShadow = true; g.add(m); }
    g.name = 'find:' + id;
    return g;
  }
  icon(id) { return `${BASE}${id}.webp`; }

  // rare ones about one time in fourteen, unless asked for or ruled out
  roll(r, { kind = null, rare = null } = {}) {
    const special = rare === null ? r < 0.07 : rare, L = TREASURES.filter((t) => !t.given && (!kind || t.kind === kind) && !!t.rare === special), u = rare === null ? (special ? r / 0.07 : (r - 0.07) / 0.93) : r;
    const from = L.length ? L : TREASURES.filter((t) => !t.given && (!kind || t.kind === kind));
    return from[Math.min(from.length - 1, Math.floor(u * from.length))].id;
  }
  count(id) { return +this.game.home.get('find.' + id) || 0; }
  have() { return TREASURES.map((t) => ({ id: t.id, n: this.count(t.id) })).filter((t) => t.n > 0); }
  give(id, { once = null, by = '', quiet = false } = {}) {
    if (!BY[id]) return;
    if (once) this.game.home.once('find:' + once, (h) => h.add('find.' + id, 1)); else this.game.home.add('find.' + id, 1);
    if (!quiet) this.say(id, by);
  }
  spend(id) { if (this.count(id) < 1) return false; this.game.home.add('find.' + id, -1); return true; }

  // the note: a picture of it, its name, and where it came from
  say(id, by = '') { this.queue.push([id, by]); }
  update(dt) {
    if (this.noteT > 0) { this.noteT -= dt; if (this.noteT <= 0.4) this.note.classList.remove('show'); return; }
    if (!this.queue.length) return;
    const [id, by] = this.queue.shift(), t = BY[id], n = this.note;
    n.querySelector('img').src = this.icon(id); n.querySelector('span').textContent = t.rare ? 'A rare find' : 'A find'; n.querySelector('b').textContent = t.name; n.querySelector('small').textContent = by;
    n.classList.toggle('rare', !!t.rare); n.classList.add('show'); this.noteT = 4;
    const A = this.game.audio; if (A.ready) (t.rare ? [72, 76, 79, 84, 88] : [72, 76, 79]).forEach((k, i) => A.pluck(A.now + i * 0.08, 440 * 2 ** ((k - 69) / 12), 0.2));
  }
}
