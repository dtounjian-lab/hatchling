import * as THREE from 'three';
import { std, U } from '../core/shared.js';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { groundHeight } from './terrain.js';
import { rand, mulberry32 } from '../core/util.js';
import { toothGeometry, toothMaterial, toothTint } from '../album/tooth.js';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _eT = new THREE.Euler(0, 0, 0, 'YXZ'), _s = new THREE.Vector3(), _p = new THREE.Vector3();
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);

// What is held up to the lens carries a light of its own (where it is, how much): a fossil tooth against a night sky was a black cut-out.
// It is worked out from the side the lens is on, so the turning shape shows, with a gleam running over it
export const HELD = { value: new THREE.Vector4(0, -99, 0, 0) };
function lit(mat, share) {
  const was = mat.onBeforeCompile, key = mat.customProgramCacheKey.bind(mat);
  mat.onBeforeCompile = (sh, r) => {
    was(sh, r); sh.uniforms.uHeld = HELD;
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec4 uHeld;').replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      if (uHeld.w > 0.0 && distance(vWPos, uHeld.xyz) < 0.7) { float hl = 0.3 + 0.95 * max(dot(normal, vec3(0.36, 0.56, 0.75)), 0.0), hg = pow(max(dot(normal, vec3(0.2, 0.31, 0.93)), 0.0), 60.0); totalEmissiveRadiance += (diffuseColor.rgb * hl * ${share.toFixed(2)} + 0.1 * hg) * uHeld.w; }`);
  };
  mat.customProgramCacheKey = () => `${key()}_held`;
  return mat;
}

// ------------------------------------------------------------------ shark teeth and sea glass
function glassGeo() {
  let g = new THREE.IcosahedronGeometry(1, 3);
  g.deleteAttribute('normal'); g.deleteAttribute('uv');
  g = mergeVertices(g);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const n = 1 + 0.12 * Math.sin(x * 4 + z * 3) * Math.cos(y * 5);
    p.setXYZ(i, x * n * 1.1, y * n * 0.38, z * n * 0.8);
  }
  g.computeVertexNormals();
  return g;
}

export class Shells {
  constructor(scene) {
    this.items = [];
    const add = (kind, x, z, lift) => this.items.push({ kind, pos: new THREE.Vector3(x, groundHeight(x, z) + lift, z), got: false, ph: rand(0, 10), land: z > -1 });
    // the beach: teeth and glass wash up along the tide line and scatter up the sand (where: scatter, once this life has its number)
    for (let i = 0; i < 8; i++) add('tooth', 0, 20, 0.06);
    for (let i = 0; i < 6; i++) add('glass', 0, 20, 0.06);
    // and what the big waves leave (play/beachcomb.js): four of each, out of sight until then
    for (let i = 0; i < 8; i++) { add(i < 4 ? 'tooth' : 'glass', 0, 20, 0.06); const g = this.items[this.items.length - 1]; g.gift = g.got = true; g.pos.y = -60; }
    const zones = [[-95, -410, 7, 5], [-430, -710, 3, 3], [-730, -1040, 3, 2], [-1060, -1350, 3, 2]];
    for (const [z0, z1, nt, ng] of zones) {
      for (let i = 0; i < nt; i++) add('tooth', rand(-140, 140) * (z0 > -100 ? 0.5 : 1), rand(z1, z0), 0.25);
      for (let i = 0; i < ng; i++) add('glass', rand(-140, 140) * (z0 > -100 ? 0.5 : 1), rand(z1, z0), 0.25);
    }
    this.totalTeeth = this.items.filter((i) => i.kind === 'tooth' && !i.gift).length;
    this.totalGlass = this.items.filter((i) => i.kind === 'glass' && !i.gift).length;
    this.teeth = 0; this.glass = 0;
    const glassMat = lit(std({ color: 0xffffff, roughness: 0.5, transparent: true, opacity: 0.88 }, {
      key: 'seaglass', rim: 0.35,
      // (it glows only down in the water; on the sand it is a small frosted pebble that catches the light)
      fragEmissive: 'totalEmissiveRadiance += diffuseColor.rgb * (0.35 + 0.2 * sin(uTime * 2.5 + vWPos.z)) * mix(0.06, 1.0, smoothstep(0.0, -1.5, vWPos.y));',
    }), 0.5);
    const teeth = this.items.filter((i) => i.kind === 'tooth');
    const glass = this.items.filter((i) => i.kind === 'glass');
    // real fossils, a mix of the common kinds: dark and glossy, found by their shine and their outline
    // (the sparkle over each stays, so none is lost in poor light)
    const toothMat = (this.toothMat = lit(toothMaterial(), 1.5)), kinds = ['bull', 'lemon', 'tiger', 'sand_tiger', 'bull', 'tiger', 'lemon'];
    const c = new THREE.Color();
    this.toothMeshes = [...new Set(kinds)].map((k) => {
      const mine = teeth.filter((t, i) => kinds[i % kinds.length] === k);
      const m = new THREE.InstancedMesh(toothGeometry(k, true), toothMat, Math.max(1, mine.length));
      mine.forEach((t, i) => { t.i = i; t.mesh = m; t.id = `tooth_${k}`; toothTint(teeth.indexOf(t) * 5, c); if (!t.land) { c.r *= 0.86; c.g *= 0.62; c.b *= 0.4; } m.setColorAt(i, c); }); // (the water lends its blue: slate came out as a blue toy)
      m.count = mine.length;
      return m;
    });
    this.toothMesh = this.toothMeshes[0];
    this.glassMesh = new THREE.InstancedMesh(glassGeo(), glassMat, glass.length);
    // (on the beach every piece is one of the four colors a chest can hold, the rose one the rarest)
    const hue = { glass_sea: '#7fc79a', glass_amber: '#b0702c', glass_cobalt: '#4f7fe0', glass_rose: '#e4809c' }, land = ['glass_sea', 'glass_amber', 'glass_cobalt', 'glass_sea', 'glass_rose', 'glass_amber'], four = Object.keys(hue);
    glass.forEach((t, i) => { t.i = i; t.mesh = this.glassMesh; t.id = t.gift ? four[(i - 6) % 4] : t.land ? land[i] : 'glass_sea'; this.glassMesh.setColorAt(i, c.set(t.land ? hue[t.id] : ['#7fc79a', '#a0e0d6', '#e8f4ef', '#9a6a3a', '#4f7fe0'][i % 5])); });
    for (const m of [...this.toothMeshes, this.glassMesh]) { m.frustumCulled = false; scene.add(m); }
    // sparkles
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.items.flatMap((p) => [p.pos.x, p.pos.y + 0.25, p.pos.z]), 3));
    this.sparkMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uTime: U.uTime },
      vertexShader: 'uniform float uTime; varying float vT; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); vT = 0.5 + 0.5 * sin(uTime * 4.0 + position.x); gl_PointSize = (26.0 + 18.0 * vT) / -mv.z; gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'varying float vT; void main(){ vec2 c = gl_PointCoord - 0.5; float s = max(0.0, 1.0 - abs(c.x) * 14.0) * max(0.0, 1.0 - abs(c.y) * 2.2) + max(0.0, 1.0 - abs(c.y) * 14.0) * max(0.0, 1.0 - abs(c.x) * 2.2); s += smoothstep(0.25, 0.0, length(c)); gl_FragColor = vec4(vec3(1.0, 0.95, 0.8) * s * vT * 0.8, s); }',
    });
    this.spark = new THREE.Points(g, this.sparkMat);
    this.spark.frustumCulled = false;
    scene.add(this.spark);
    this.land = false; this.sea = false;
    this.onLand = null; // (found) => void: what is found on the beach has a show and a use of its own
    this.gifts = this.items.filter((s) => s.gift);
    this.scatter(1);
  }
  // Where those of the beach lie in this life: most of them where the waves leave things, some on her way down. The same in both windows.
  // (sea glass lies well off to the sides: near her way a piece of it comes with a big wave, or the lucky set would be hers in ten seconds)
  scatter(seed, solid = []) {
    if (this.seed === seed) return; this.seed = seed;
    const R = mulberry32((seed + 77) >>> 0), r = (a, b) => a + (b - a) * R(), at = this.spark && this.spark.geometry.attributes.position, had = [];
    this.items.forEach((s, i) => {
      if (!s.land || s.gift) return;
      const low = (s.kind === 'tooth' ? s.n ??= i : s.n ??= i - 8) < (s.kind === 'tooth' ? 5 : 4); let x, z, t = 0;
      do { x = s.kind === 'glass' ? (R() < 0.5 ? -1 : 1) * r(17, 38) : r(-26, 26); z = s.kind === 'tooth' ? (low ? r(3, 15) : r(16, 52)) : low ? r(2.5, 11) : r(11, 30); } while (++t < 40 && (had.some((q) => Math.hypot(q[0] - x, q[1] - z) < 2.5) || solid.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + 0.4)));
      had.push([x, z]); if (s.got) { s.got = false; if (s.kind === 'tooth') this.teeth--; else this.glass--; }
      s.pos.set(x, groundHeight(x, z) + 0.06, z); if (at) { at.setXYZ(i, x, s.pos.y + 0.25, z); at.needsUpdate = true; }
    });
  }
  // a wave sets one down, and another takes it away
  bring(k, x, z) { const s = this.gifts[k]; if (!s || s.air) return null; s.got = false; s.pos.set(x, groundHeight(x, z) + 0.06, z); const at = this.spark.geometry.attributes.position, i = this.items.indexOf(s); at.setXYZ(i, x, s.pos.y + 0.25, z); at.needsUpdate = true; return s; }
  fetch(k) { const s = this.gifts[k]; if (s && !s.air) s.got = true; }
  // (it is in the air, held up to the lens: whoever holds it puts it where it is. No matrix: gone)
  put(s, m) { s.mesh.setMatrixAt(s.i, m || ZERO); s.mesh.instanceMatrix.needsUpdate = true; }
  get collected() { return this.teeth + this.glass; }
  get total() { return this.totalTeeth + this.totalGlass; }
  setVisible(land, sea = land) {
    this.land = land; this.sea = sea;
    const any = land || sea;
    this.glassMesh.visible = this.spark.visible = any;
    for (const m of this.toothMeshes) m.visible = any;
  }
  update(time, player) {
    let got = null;
    const arr = this.spark.geometry.attributes.position;
    let dirty = false;
    for (const s of this.items) {
      if (s.air) continue;
      const show = !s.got && (s.land ? this.land : this.sea);
      if (!show) {
        s.mesh.setMatrixAt(s.i, ZERO);
        if (arr.getY(this.items.indexOf(s)) > -9999) { arr.setY(this.items.indexOf(s), -99999); dirty = true; }
        continue;
      }
      const idx = this.items.indexOf(s);
      if (arr.getY(idx) < -9999) { arr.setY(idx, s.pos.y + 0.25); dirty = true; }
      const sc = (s.land ? 0.13 : 0.45) * (s.kind === 'glass' ? 0.7 : 1.3); // (a tooth is one unit long: this keeps them the size they were)
      // (a tooth in the sea stands up as it turns: lying flat, a swimmer saw only its edge.
      // It rocks to and fro with its face to her, so the light runs over the enamel and she never meets it edge on)
      const up = s.kind === 'tooth' && !s.land;
      _q.setFromEuler(_eT.set(up ? 1.0 : 0, up ? Math.atan2(player.pos.x - s.pos.x, player.pos.z - s.pos.z) + Math.sin(time * 0.8 + s.ph) * 0.8 : time * (s.land ? 0 : 0.8) + s.ph, 0));
      _p.copy(s.pos); if (!s.land) _p.y += Math.sin(time * 1.5 + s.ph) * 0.08 + (up ? 0.3 : 0); // (clear of the sand, root and all)
      _m.compose(_p, _q, _s.setScalar(sc));
      s.mesh.setMatrixAt(s.i, _m);
      if (!got && player.pos.distanceTo(s.pos) < player.size * 0.6 + (s.land ? 0.35 : 0.6)) {
        if (s.gift && this.onGift) { this.onGift(s); continue; } // (there is one of it for the two of them)
        s.got = true;
        if (s.kind === 'tooth') this.teeth++; else this.glass++;
        arr.setY(idx, -99999); dirty = true;
        if (s.land && this.onLand) this.onLand(s); else got = s;
      }
    }
    if (dirty) arr.needsUpdate = true;
    for (const m of this.toothMeshes) m.instanceMatrix.needsUpdate = true;
    this.glassMesh.instanceMatrix.needsUpdate = true;
    return got;
  }
}
