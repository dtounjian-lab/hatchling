// Small honest objects from a freighter a century under the Gulf, made in code: what the daily find
// in the wreck is, and what a finished treasure hunt leaves in the middle of the reef garden.
//   relic(id)  ->  a THREE.Group about one unit across at scale 1, standing on y = 0
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { std } from '../core/shared.js';

const lathe = (pts, seg = 18) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg);
let MATS = null;
function mats() {
  if (MATS) return MATS;
  // old brass under a film of verdigris and silt: it catches the light without shining like new
  const patina = /* glsl */ `
    { float pv = 0.55 * vnoise(vObj.xz * 8.0 + 1.3) + 0.45 * vnoise(vObj.yx * 11.0 + vObj.z * 6.0), pw = vnoise(vObj.xy * 23.0 + vObj.z * 17.0);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.19, 0.36, 0.31), smoothstep(0.52, 0.82, pv) * 0.7);
      diffuseColor.rgb *= 0.78 + 0.34 * pw; }`;
  MATS = {
    brass: std({ color: 0xb48c3e, roughness: 0.46, metalness: 0.7 }, { key: 'relicBrass', caustics: 0.5, rim: 0.35, fragDiffuse: patina, fragRoughness: 'roughnessFactor = clamp(roughnessFactor + 0.3 * vnoise(vObj.xz * 9.0 + vObj.y * 7.0), 0.2, 1.0);' }),
    iron: std({ color: 0x4d3a2e, roughness: 0.92, metalness: 0.25 }, { key: 'relicIron', caustics: 0.6, rim: 0.15, fragDiffuse: /* glsl */ `
      { float rv = vnoise(vObj.xz * 6.0 + vObj.y * 5.0); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.21, 0.1), smoothstep(0.35, 0.8, rv) * 0.8) * (0.75 + 0.4 * vnoise(vObj.xy * 31.0)); }` }),
    glass: std({ color: 0x1d4a38, roughness: 0.12, metalness: 0.0 }, { key: 'relicGlass', caustics: 0.4, rim: 0.9, fragEmissive: 'totalEmissiveRadiance += diffuseColor.rgb * uSunColor * 0.12 * uDay;' }),
    pale: std({ color: 0xcfc6ae, roughness: 0.8, metalness: 0.0 }, { key: 'relicPale', caustics: 0.6 }),
    cork: std({ color: 0x7a5a3a, roughness: 0.95, metalness: 0.0 }, { key: 'relicCork', caustics: 0.5 }),
  };
  return MATS;
}
const mesh = (g, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.receiveShadow = true; return o; };

const BUILD = {
  // a ship's lantern: a brass foot and cap, a cage of four bars round a green glass, a ring to hang it by
  lantern(g, M) {
    g.add(mesh(lathe([[0, 0], [0.2, 0], [0.21, 0.04], [0.15, 0.08], [0.15, 0.11], [0, 0.11]]), M.brass));
    g.add(mesh(lathe([[0, 0.11], [0.115, 0.11], [0.125, 0.3], [0.115, 0.47], [0, 0.47]], 14), M.glass));
    g.add(mesh(lathe([[0, 0.47], [0.16, 0.47], [0.17, 0.5], [0.1, 0.56], [0.06, 0.66], [0.035, 0.7], [0, 0.7]]), M.brass));
    for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2 + 0.4; g.add(mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.38, 5), M.brass, Math.cos(a) * 0.148, 0.29, Math.sin(a) * 0.148)); }
    const ring = mesh(new THREE.TorusGeometry(0.075, 0.012, 6, 16), M.brass, 0, 0.76, 0);
    g.add(ring);
  },
  // a bottle, still corked, the glass gone dark green
  bottle(g, M) {
    g.add(mesh(lathe([[0, 0], [0.105, 0], [0.115, 0.03], [0.115, 0.32], [0.085, 0.42], [0.045, 0.5], [0.04, 0.62], [0.05, 0.63], [0.05, 0.66], [0, 0.66]], 16), M.glass));
    g.add(mesh(new THREE.CylinderGeometry(0.036, 0.03, 0.07, 10), M.cork, 0, 0.69, 0));
  },
  // one arm of an anchor standing out of the sand: the shank, the curve of the arm, the spade of the fluke
  fluke(g, M) {
    const shank = mesh(new THREE.CylinderGeometry(0.05, 0.062, 1.05, 8), M.iron, 0, 0.42, 0);
    shank.rotation.z = 0.5; shank.position.x = -0.18;
    g.add(shank);
    const arm = mesh(new THREE.TorusGeometry(0.42, 0.055, 7, 14, Math.PI * 0.62), M.iron, 0.04, 0.12, 0);
    arm.rotation.z = -0.2;
    g.add(arm);
    const palm = new THREE.ConeGeometry(0.2, 0.42, 4, 1);
    palm.scale(1, 1, 0.28);
    const p = mesh(palm, M.iron, 0.44, 0.34, 0);
    p.rotation.z = -0.55;
    g.add(p);
    const ring = mesh(new THREE.TorusGeometry(0.11, 0.022, 6, 14), M.iron, -0.5, 0.98, 0);
    ring.rotation.y = Math.PI / 2;
    g.add(ring);
  },
  // the ship's bell, mouth down, with the loop it hung from
  bell(g, M) {
    g.add(mesh(lathe([[0.25, 0], [0.265, 0.025], [0.225, 0.07], [0.17, 0.2], [0.14, 0.34], [0.12, 0.42], [0.07, 0.47], [0, 0.48]], 20), M.brass));
    const inner = mesh(lathe([[0.235, 0.01], [0.2, 0.07], [0.15, 0.2], [0.12, 0.34], [0, 0.44]], 16), M.iron);
    inner.material = M.iron;
    g.add(inner);
    const loop = mesh(new THREE.TorusGeometry(0.06, 0.018, 6, 14), M.brass, 0, 0.52, 0);
    g.add(loop);
    g.add(mesh(new THREE.SphereGeometry(0.045, 8, 6), M.iron, 0.02, 0.05, 0));
  },
  // a boat compass in its brass bowl, the card pale under the glass
  compass(g, M) {
    g.add(mesh(lathe([[0, 0], [0.16, 0], [0.24, 0.06], [0.26, 0.16], [0.25, 0.2], [0.22, 0.2], [0.22, 0.17], [0, 0.17]], 22), M.brass));
    g.add(mesh(new THREE.CylinderGeometry(0.215, 0.215, 0.012, 22), M.pale, 0, 0.176, 0));
    const needle = mesh(new THREE.BoxGeometry(0.3, 0.008, 0.03), M.iron, 0, 0.188, 0);
    needle.rotation.y = 0.7;
    g.add(needle);
    const gim = mesh(new THREE.TorusGeometry(0.29, 0.014, 6, 24), M.brass, 0, 0.13, 0);
    gim.rotation.x = Math.PI / 2;
    g.add(gim);
  },
  // a tin cup with a wire handle, dented
  cup(g, M) {
    g.add(mesh(lathe([[0, 0], [0.13, 0], [0.135, 0.02], [0.15, 0.24], [0.158, 0.25], [0.14, 0.25], [0.125, 0.03], [0, 0.03]], 16), M.pale));
    const h = mesh(new THREE.TorusGeometry(0.075, 0.011, 5, 12, Math.PI), M.pale, 0.15, 0.13, 0);
    h.rotation.z = -Math.PI / 2;
    g.add(h);
  },
};

// the five things a hunt can leave in the garden, in the order they arrive
export const RELICS = ['lantern', 'bell', 'fluke', 'bottle', 'compass'];
export const RELIC_NAMES = { lantern: "The ship's lantern", bell: "The ship's bell", fluke: 'An anchor fluke', bottle: 'A corked bottle', compass: 'The boat compass', cup: 'A tin cup' };

// (built once per kind from a handful of small parts, then welded into one mesh per material: two or three draw calls a relic)
const BUILT = {};
function parts(id) {
  if (BUILT[id]) return BUILT[id];
  const g = new THREE.Group();
  (BUILD[id] || BUILD.bottle)(g, mats());
  const by = new Map();
  for (const m of g.children) {
    m.updateMatrix();
    const geo = m.geometry.clone().applyMatrix4(m.matrix);
    if (!by.has(m.material)) by.set(m.material, []);
    by.get(m.material).push(geo);
  }
  const out = [];
  for (const [mat, list] of by) {
    let geo = null;
    try { geo = list.length > 1 ? mergeGeometries(list) : list[0]; } catch (e) { geo = null; }
    if (geo) out.push([geo, mat]); else for (const one of list) out.push([one, mat]);
  }
  return (BUILT[id] = out);
}

export function relic(id) {
  const g = new THREE.Group();
  for (const [geo, mat] of parts(id)) { const m = new THREE.Mesh(geo, mat); m.receiveShadow = true; g.add(m); }
  g.name = 'relic:' + id;
  return g;
}
