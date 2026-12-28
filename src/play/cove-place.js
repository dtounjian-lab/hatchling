// Where the cove is: a hollow of pale sand in a ring of tall limestone, open to the light, and the way in behind hanging weed.
// The stones are the reef's own rock (its material, its light), in shapes of their own; what grows on them is the reef's too.
// All of it stands still, is made once, and is switched off when nobody is near.
import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { std, U } from '../core/shared.js';
import { M } from '../world/reefkit.js';
import { addCollider, HERS } from '../world/colliders.js';
import { inSight } from '../world/sight.js';
import { clamp, lerp, smoothstep, mulberry32, noise2, fbm2, TAU } from '../core/util.js';
import { COVE as C } from './tune.js';

const UP = new THREE.Vector3(0, 1, 0);
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _n = new THREE.Vector3(), _e = new THREE.Euler();
const lin = (hex, k = 1) => { const c = new THREE.Color(hex); return [Math.min(c.r * k, 1.45), c.g * k, c.b * k]; };
const n3 = (x, y, z, f) => 0.5 * noise2(x * f + z * 0.71 * f + 3.1, y * f - z * 0.37 * f) + 0.5 * noise2(z * f - y * 0.53 * f + 11.7, x * f + y * 0.29 * f);

// ---------------------------------------------------------------- stone
// A standing stone, one unit in every direction from its middle: a ball that has lost its sides along a dozen flat breaks (that
// is how limestone parts), worn into shelves by the water, pitted all over.
function standingStone(seed) {
  const r = mulberry32(seed), cuts = [];
  for (let i = 0; i < 15; i++) { const a = r() * TAU, e = (r() - 0.42) * 1.5, c = Math.cos(e); cuts.push([Math.cos(a) * c, Math.sin(e), Math.sin(a) * c, 0.62 + r() * 0.26]); }
  let g = new THREE.IcosahedronGeometry(1, 7); g.deleteAttribute('uv'); g.deleteAttribute('normal'); g = mergeVertices(g, 1e-4);
  const p = g.attributes.position, rk = new Float32Array(p.count * 2), k = seed * 1.37;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    for (const [nx, ny, nz, d] of cuts) { const o = x * nx + y * ny + z * nz - d; if (o > 0) { x -= nx * o * 0.94; y -= ny * o * 0.94; z -= nz * o * 0.94; } }
    // (it narrows a little toward the top, and leans out again over every shelf)
    const u = y * 0.5 + 0.5, shelf = Math.abs(((y * 3.1 + 0.35 * noise2(x * 1.7 + k, z * 1.7) + 20) % 1) - 0.5) * 2;
    const lump = n3(x + k, y * 1.6, z, 1.25), fine = n3(x, y * 1.8 + k, z, 3.6);
    const w = (1.12 - 0.3 * u * u) * (1 + 0.2 * lump + 0.075 * fine + 0.15 * (smoothstep(0.08, 0.42, shelf) - 0.5) * (0.4 + 0.6 * smoothstep(-0.5, 0.4, lump + 0.3)));
    p.setXYZ(i, x * w, y * (1 + 0.14 * n3(x * 1.4 + k, 0, z * 1.4, 1.5)), z * w);
    rk[i * 2] = clamp(0.6 + 0.4 * smoothstep(-0.25, 0.5, y) + 0.22 * lump + 0.14 * fine - 0.16 * (1 - smoothstep(0, 0.35, shelf)), 0.3, 1.05);
    rk[i * 2 + 1] = 1 - smoothstep(-0.3, -0.06, y + 0.08 * fine);
  }
  g.setAttribute('aRk', new THREE.BufferAttribute(rk, 2));
  g.computeVertexNormals(); g.computeBoundingSphere();
  return g;
}

// many of one of the reef's things in one draw call (its shader wants a tint and a reach for each)
class Batch {
  constructor(group, name, geo, mat, cap, cast = 0) {
    const g = new THREE.BufferGeometry();
    for (const k in geo.attributes) g.setAttribute(k, geo.attributes[k]);
    g.setIndex(geo.index);
    this.ai = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); g.setAttribute('aInst', this.ai);
    const mesh = (this.mesh = new THREE.InstancedMesh(g, mat, cap)); mesh.count = 0; mesh.name = 'cove:' + name; mesh.receiveShadow = true; mesh.castShadow = false;
    mesh.userData.shadowDone = true; mesh.userData.shadowCast = cast; this.cap = cap; group.add(mesh);
  }
  put(m, tint, sat = 0, seen = C.seen) {
    const i = this.mesh.count; if (i >= this.cap) return;
    this.mesh.setMatrixAt(i, m); this.ai.setXYZW(i, Math.min(1.45, tint[0]), Math.min(3, tint[1]) + 4 * sat, Math.min(3, tint[2]), seen); this.mesh.count++;
  }
  done(sphere) { this.mesh.instanceMatrix.needsUpdate = true; this.ai.needsUpdate = true; this.mesh.boundingSphere = sphere.clone(); }
}

// ---------------------------------------------------------------- the weed at the way in
function weedMap() {
  const w = 128, h = 512, c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d'), r = mulberry32(5);
  x.clearRect(0, 0, w, h); x.lineCap = 'round';
  // a stem with leaves off both sides and little floats at their roots, like the sargassum it is
  const leaf = (px, py, a, l, b, col) => { x.save(); x.translate(px, py); x.rotate(a); x.fillStyle = col; x.beginPath(); x.moveTo(0, 0); x.bezierCurveTo(l * 0.3, -b, l * 0.75, -b * 0.9, l, 0); x.bezierCurveTo(l * 0.75, b * 0.7, l * 0.3, b, 0, 0); x.fill(); x.strokeStyle = 'rgba(60,44,10,0.35)'; x.lineWidth = 1.2; x.beginPath(); x.moveTo(2, 0); x.lineTo(l * 0.9, 0); x.stroke(); x.restore(); };
  const mid = (y) => w / 2 + Math.sin(y * 0.021) * 6;
  for (let y = 6, s = 1; y < h - 12; y += 11 + r() * 5, s = -s) {
    const k = 1 - 0.45 * (y / h), l = (40 + r() * 18) * k, sh = 0.75 + r() * 0.35, col = `rgb(${(172 * sh) | 0},${(136 * sh) | 0},${(48 * sh) | 0})`;
    leaf(mid(y), y, s > 0 ? 0.55 + r() * 0.5 : Math.PI - 0.55 - r() * 0.5, l, 6.5 * k + r() * 2.5, col);
    if (r() < 0.4) { x.fillStyle = `rgb(${(206 * sh) | 0},${(160 * sh) | 0},${(66 * sh) | 0})`; x.beginPath(); x.arc(mid(y) - s * 9, y + 4, 4.6, 0, TAU); x.fill(); }
  }
  x.strokeStyle = '#7a5a22'; x.lineWidth = 5; x.beginPath(); for (let y = 0; y < h - 10; y += 8) x.lineTo(mid(y), y); x.stroke();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.flipY = false; return t;
}

export class CovePlace {
  constructor(game) {
    this.game = game;
    this.x = C.at[0]; this.z = C.at[1]; this.on = false;
    this.surf = game.reef.surface;
    { let m = 0; for (let i = 0; i < 80; i++) { const a = i * 2.4, d = C.ring * Math.sqrt((i + 0.5) / 80); m += this.surf(this.x + Math.sin(a) * d, this.z + Math.cos(a) * d) / 80; } this.level = m + 0.6; }
    this.y = this.floorY(this.x, this.z);
    this.out = new THREE.Vector3(Math.sin(C.gap), 0, Math.cos(C.gap)); // from the middle to the way in
    this.mid = new THREE.Vector3(this.x, this.y + 3, this.z); this.sphere = new THREE.Sphere(this.mid.clone(), 26);
    this.group = new THREE.Group(); this.group.name = 'cove'; this.group.visible = false; game.scene.add(this.group);
    this.r = mulberry32(C.seed);
    this.stones = []; this.balls = []; this.over = []; // (what stands for them: for her and the lens only until the stones themselves are solid)
    this.sand(); this.rocks(); this.weed(); this.grow();
    this.group.updateMatrixWorld(true);
    // (as they are drawn, for her and for the lens. The one across the way in goes on pressing the lens down)
    if (game.solids) game.solids.more(this.forms.map((g, i) => ({ name: 'stone' + i, src: g, mats: this.stones.filter((s) => s.shape === i).map((s) => s.m) })), [...this.balls, ...this.over], (c) => (this.over.includes(c) ? HERS : 1));
  }
  // how high the sand lies there (what is drawn, so nothing floats and nothing sinks)
  floorY(x, z) { const d = Math.hypot(x - this.x, z - this.z); if (d > C.ring + 0.8) return this.surf(x, z) + 0.02; const y = this.surf(x, z), k = 1 - smoothstep(C.ring * 0.6, C.ring, d); return y + 0.02 + k * (C.lift + clamp((this.level - y) * C.fill, 0, 1.6)); }
  dist(p) { return Math.hypot(p.x - this.x, p.z - this.z); }
  // the point a turtle comes in from, `d` from the middle
  gate(d, side = 0, out = new THREE.Vector3()) { out.set(this.x + this.out.x * d + this.out.z * side, 0, this.z + this.out.z * d - this.out.x * side); out.y = this.floorY(out.x, out.z) + 2.1; return out; }

  // ---- pale sand, blown in and never blown out again
  sand() {
    const R = C.ring + 0.6, rings = 17, seg = 54, pos = [], ed = [], idx = [];
    for (let i = 0; i <= rings; i++) for (let j = 0; j < seg; j++) {
      const d = R * Math.pow(i / rings, 0.9), a = (j / seg) * TAU, x = this.x + Math.sin(a) * d, z = this.z + Math.cos(a) * d;
      pos.push(x, this.floorY(x, z), z); ed.push(d / R);
      if (i < rings) { const a0 = i * seg + j, a1 = i * seg + ((j + 1) % seg); idx.push(a0, a0 + seg, a1, a1, a0 + seg, a1 + seg); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aEdge', new THREE.Float32BufferAttribute(ed, 1)); g.setIndex(idx); g.computeVertexNormals();
    const mat = std({ color: 0xffffff, roughness: 0.96, metalness: 0, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }, {
      key: 'coveSand', caustics: 1.0,
      vertexHead: 'attribute float aEdge; varying float vEdge;', vertexTransform: 'vEdge = aEdge;', fragHead: 'varying float vEdge; float gPh = 0.0;',
      fragDiffuse: /* glsl */ `{
        vec2 q = vWPos.xz; float n1 = vnoise(q * 0.55 + 3.0), n2 = vnoise(q * 2.3), n3 = vnoise(q * 17.0);
        // (the ripples run round the hollow as the swell does, and break up)
        gPh = (q.x * 0.8 + q.y * 0.55) * 7.0 + n1 * 5.0 + n2 * 1.2;
        vec3 c = mix(vec3(0.63, 0.55, 0.41), vec3(0.78, 0.70, 0.55), n1 * 0.7 + 0.3 * n2);
        c *= 0.94 + 0.05 * sin(gPh) + 0.1 * (n3 - 0.5);
        // broken shell, a fleck here and there
        float fl = vnoise(q * 10.0 + 40.0);
        c = mix(c, vec3(0.86, 0.80, 0.72), smoothstep(0.86, 0.92, fl) * 0.6);
        c = mix(c, vec3(0.36, 0.29, 0.22), (1.0 - smoothstep(0.06, 0.12, fl)) * 0.4);
        diffuseColor.rgb = c;
        diffuseColor.a = 1.0 - smoothstep(0.62, 0.97, vEdge + (n1 - 0.5) * 0.3 + (n2 - 0.5) * 0.12);
      }`,
      fragNormal: '{ vec3 nWd = normalize((vec4(normal, 0.0) * viewMatrix).xyz); nWd = normalize(nWd - vec3(0.82, 0.0, 0.57) * cos(gPh) * 0.13); normal = normalize((viewMatrix * vec4(nWd, 0.0)).xyz); }',
    });
    mat.userData.decal = true;
    const m = (this.sandMesh = new THREE.Mesh(g, mat)); m.receiveShadow = true; m.renderOrder = 1; m.userData.shadowDone = true; m.userData.shadowCast = 0; m.name = 'cove:sand';
    this.group.add(m);
  }

  // ---- the ring. Every stone is an egg standing in the sand, so one squashed ball is all the collider it needs
  rocks() {
    const kit = this.game.reef.kit, r = this.r, shapes = (this.forms = [standingStone(11), standingStone(23)]), top = C.top;
    this.B = shapes.map((g, i) => new Batch(this.group, 'stone' + i, g, kit.mat.rock, 16, C.cast));
    const mesh = shapes.map((g) => new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }))); this.probe = mesh; // (never drawn: to find where a sponge may sit)
    const stand = (a, d, w, h, lean, shape, solid = true) => {
      const x = this.x + Math.sin(a) * d, z = this.z + Math.cos(a) * d, yaw = r() * TAU, foot = this.surf(x, z);
      const ry = h / (1 + C.foot), y = foot + ry * C.foot; // (so much of it above the sand, the rest under it)
      _q.setFromAxisAngle(_n.set(Math.cos(a), 0, -Math.sin(a)), lean).multiply(_q2.setFromAxisAngle(UP, yaw));
      _m.compose(_p.set(x, y, z), _q, _s.set(w, ry, w * (0.9 + 0.2 * r())));
      const k = 0.86 + 0.2 * r(); this.B[shape].put(_m, [k, k * 0.965, k * 0.885]);
      this.stones.push({ m: _m.clone(), shape, a, d, w, x, z, y, ry });
      if (solid) this.balls.push(addCollider(x, y, z, w * C.solid, ry / w));
    };
    // the two at the way in carry the third, which lies across them
    const side = C.gapWide + 1.75, first = Math.atan2(side, C.ring + 1.5) + 0.13, n = C.stones, w0 = (TAU - first * 2) / (n + 1);
    for (const q of [-1, 1]) stand(C.gap + q * Math.atan2(side, C.ring + 1.5), Math.hypot(side, C.ring + 1.5), 2.35, C.lintel + (q < 0 ? 0.9 : 0.35), 0, q < 0 ? 0 : 1);
    for (let i = 0; i < n; i++) {
      const u = (i + 1) / (n + 1), a = C.gap + first + w0 * (i + 1) + (r() - 0.5) * 0.05, far = Math.sin(u * Math.PI); // (tallest across from the way in: it is what you see first)
      const h = Math.min(lerp(C.low, C.high, 0.3 + 0.7 * far) * (i % 2 ? 0.8 + 0.12 * r() : 0.98 + 0.1 * r()), top - this.surf(this.x + Math.sin(a) * C.ring, this.z + Math.cos(a) * C.ring));
      const w = ((Math.PI * (C.ring + 2)) / (n + 2)) * (1.12 + 0.2 * r()); stand(a, C.ring + w * 0.74 + (r() - 0.5) * 0.9, w, h, 0.02 + 0.1 * r(), i % 2);
    }
    for (const q of [-1, 1]) stand(C.gap + q * (first + w0 * 0.42), C.ring + 2.9, 2.0, 3.6 + r() * 1.2, 0.05, q < 0 ? 1 : 0); // (and one in each shoulder, or she would see straight past the way in)
    // a second row behind stands in the gaps of the first, so that the ring is closed and does not look like a fence
    for (let i = 0; i < n - 1; i++) { const a = C.gap + first + w0 * (i + 1.5) + (r() - 0.5) * 0.08, w = 2.3 + r() * 1.3, far = Math.sin(((i + 1.5) / (n + 1)) * Math.PI); stand(a, C.ring + 4.9 + r() * 1.2, w, lerp(3.4, 6.2, far * r() + 0.25), 0.1 * r(), (i + 1) % 2); }
    // the stone that lies across the way in
    {
      const open = C.gapWide / C.ring; this.open = open; const at = this.gate(C.ring + 1.5); const y = this.surf(at.x, at.z) + C.lintel;
      _q.setFromEuler(_e.set(0.1, C.gap + 0.06, 0.07)); _m.compose(_p.set(at.x, y, at.z), _q, _s.set(5.6, 1.02, 1.9)); this.B[1].put(_m, [0.92, 0.89, 0.81]);
      this.lintel = { x: at.x, y, z: at.z }; this.stones.push({ m: _m.clone(), shape: 1, lintel: true, a: C.gap, d: C.ring + 1.5, w: 2, x: at.x, y, z: at.z, ry: 1.02 });
      // (its middle stands above the stone: whatever comes in under it is pressed down, never lifted over it. The lens was, up to the waves, in the very moment they first see the sand)
      for (const s of [-2, -1, 0, 1, 2]) this.over.push(addCollider(at.x + this.out.z * s * 1.5, y + 1.0 + s * 0.1, at.z - this.out.x * s * 1.5, 1.85, 1.08));
    }
    for (const b of this.B) b.done(this.sphere);
    // broken pieces along the foot of it, inside and out
    const small = (this.small = new Batch(this.group, 'rubble', kit.geo.rubble, kit.mat.rock, 46));
    for (let i = 0; i < 46; i++) {
      const a = C.gap + this.open * 0.9 + (TAU - this.open * 1.8) * r(), inside = i < 24, d = inside ? C.ring - 0.1 - r() * 1.3 : C.ring + 4.5 + r() * 5, s = 0.25 + r() * r() * (inside ? 0.75 : 1.1);
      const x = this.x + Math.sin(a) * d, z = this.z + Math.cos(a) * d; _q.setFromEuler(_e.set((r() - 0.5) * 0.6, r() * TAU, (r() - 0.5) * 0.6));
      const k = 0.85 + 0.25 * r(); small.put(_m.compose(_p.set(x, this.floorY(x, z) - 0.12 * s, z), _q, _s.set(s, s * 0.8, s)), [k, k * 0.96, k * 0.88]);
    }
    small.done(this.sphere);
  }

  // where a line from `from` toward `dir` meets the stones: { p, n } or null (only while it is being built)
  hit(from, dir) {
    const R = (this.ray ||= new THREE.Raycaster()); let best = null;
    R.set(from, dir); R.far = 30;
    for (const s of this.stones) { const m = this.probe[s.shape]; m.matrixWorld.copy(s.m); m.matrixAutoUpdate = false; const h = []; m.raycast(R, h); for (const q of h) if (!best || q.distance < best.distance) best = q, best.s = s; }
    if (!best) return null;
    const n = best.face.normal.clone().applyMatrix3(new THREE.Matrix3().getNormalMatrix(best.s.m)).normalize(); if (n.dot(dir) > 0) n.negate();
    return { p: best.point.clone(), n };
  }

  // ---- strands of weed hang off the stone over the way in, and part for whoever comes through
  weed() {
    const r = mulberry32(C.seed + 9), pos = [], nor = [], uv = [], at = [], w4 = [], idx = [], SEG = 9, L = this.lintel;
    const strand = (x, y, z, len, wide, turn) => {
      const o = pos.length / 3, sx = Math.cos(turn), sz = -Math.sin(turn), ph = r() * TAU;
      for (let i = 0; i <= SEG; i++) for (const s of [-1, 1]) {
        const v = i / SEG; pos.push(x + sx * s * wide * 0.5, y - v * len, z + sz * s * wide * 0.5); nor.push(sz, 0.15, sx); uv.push(s * 0.5 + 0.5, v); at.push(v, ph, len);
        if (i < SEG && s < 0) { const a = o + i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
      }
    };
    const N = 46;
    for (let i = 0; i < N; i++) {
      const u = ((i + 0.5) / N) * 2 - 1, side = u * (C.gapWide - 0.35), row = ((i % 3) - 1) * 0.62 + (r() - 0.5) * 0.3;
      // (longest at the sides, a little shorter in the middle: like a curtain, and the light of the place comes through under it)
      const len = lerp(2.0, C.lintel - 0.5, Math.pow(Math.abs(u), 0.8)) * (0.86 + 0.22 * r());
      strand(L.x + this.out.z * side + this.out.x * row, L.y - 0.35 - 0.25 * (1 - u * u), L.z - this.out.x * side + this.out.z * row, len, 0.52 + 0.24 * r(), C.gap + (r() - 0.5) * 1.5);
    }
    // a few more, trailing off the shoulders of the ring
    for (const s of this.stones) {
      if (s.lintel || s.d > C.ring + 5 || r() < 0.45) continue;
      for (let k = 0, m = 2 + Math.floor(r() * 3); k < m; k++) {
        const y = s.y + s.ry * (0.35 + 0.35 * r()), a = s.a + (r() - 0.5) * 0.24, dir = _n.set(Math.sin(a), 0, Math.cos(a)).clone(), h = this.hit(new THREE.Vector3(this.x, y, this.z), dir);
        if (h) strand(h.p.x - dir.x * 0.1, h.p.y + 0.1, h.p.z - dir.z * 0.1, 1.3 + r() * 1.7, 0.4 + 0.2 * r(), a + (r() - 0.5));
      }
    }
    const g = new THREE.BufferGeometry(); for (const [k, a, n] of [['position', pos, 3], ['normal', nor, 3], ['uv', uv, 2], ['aHang', at, 3]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, n)); g.setIndex(idx);
    this.who = [new THREE.Vector4(0, -999, 0, 1), new THREE.Vector4(0, -999, 0, 1)]; // (where the two turtles are, and how big)
    const mat = std({ map: weedMap(), alphaTest: 0.42, color: 0xffffff, roughness: 0.6, metalness: 0, side: THREE.DoubleSide }, {
      key: 'coveWeed', caustics: 0.5, translucency: 0.9, uniforms: { uWho: { value: this.who }, uEyes: U.uEyes },
      vertexHead: 'attribute vec3 aHang; uniform vec4 uWho[2];',
      vertexTransform: /* glsl */ `{
        float v = aHang.x, t = uTime;
        vec2 sw = vec2(sin(t * 0.8 + aHang.y + v * 2.2), cos(t * 0.63 + aHang.y * 1.7 + v * 1.6)) * 0.2 * v * v * min(aHang.z, 2.5) * 0.5;
        // the water she pushes ahead of her moves them aside
        for (int i = 0; i < 2; i++) { vec3 d = position - uWho[i].xyz; float l = length(d.xz) + 0.05, k = 1.0 - smoothstep(0.3, 1.25 * uWho[i].w, length(d * vec3(1.0, 0.6, 1.0))); sw += d.xz / l * k * (0.3 + 0.7 * v) * 0.62 * uWho[i].w; }
        transformed.xz += sw; transformed.y += dot(sw, sw) * 0.35 / max(aHang.z, 0.5);
      }`,
      // (the lens goes through it as she does: what is right in front of it thins out. Before her own eyes only what would brush them)
      fragHead: 'uniform float uEyes;',
      fragDiffuse: '{ float dl = length(cameraPosition - vWPos), ig = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))); if (ig > (dl - mix(2.4, 0.15, uEyes)) / mix(1.5, 0.35, uEyes)) discard;  }',
    });
    const m = new THREE.Mesh(g, mat); m.name = 'cove:weed'; m.receiveShadow = true; m.userData.shadowDone = true; m.userData.shadowCast = 0; m.geometry.boundingSphere = this.sphere.clone(); this.group.add(m);
  }

  // ---- what grows there. Fans and plumes on the stone, sponges at its foot, grass where the sand begins
  grow() {
    const kit = this.game.reef.kit, r = mulberry32(C.seed + 40), B = {}, K = (k, cap, mat) => (B[k] ||= new Batch(this.group, k, kit.geo[k], mat, cap)), S = kit.mat.soft, G = kit.mat.greens;
    K('sea_fan_purple', 8, S); K('sea_plume', 14, S); K('sea_whip_a', 10, S); K('sponge_rope_red', 6, S); K('sponge_tube_yellow', 8, S); K('sponge_vase_azure', 7, S); K('seagrass_turtle_a', 34, G); K('algae_rock', 26, G); K('coral_brain', 5, kit.mat.coral_brain); K('coral_star', 7, kit.mat.coral_star);
    const put = (kind, p, n, yaw, s, tint, sat, sink = 0.03, tall = 1) => { _q.setFromUnitVectors(UP, n).multiply(_q2.setFromAxisAngle(UP, yaw)); B[kind].put(_m.compose(_p.copy(p).addScaledVector(n, -sink * s), _q, _s.set(s, s * tall, s)), tint, sat); };
    // on the stone, seen from the middle
    const wall = (kind, a, up, s, hex, k, sat, stand = 0.55) => { const dir = new THREE.Vector3(Math.sin(a), 0, Math.cos(a)), h = this.hit(new THREE.Vector3(this.x, this.y + up, this.z), dir); if (h && Math.hypot(h.p.x - this.x, h.p.z - this.z) < C.ring + 4) put(kind, h.p, h.n.lerp(UP, stand).normalize(), r() * TAU, s * M, lin(hex, k), sat, 0.04); };
    const open = C.gapWide / C.ring + 0.12, turn = (u) => C.gap + open + (TAU - open * 2) * u;
    [[0.12, 1.9], [0.28, 2.9], [0.4, 1.7], [0.52, 3.3], [0.67, 2.2], [0.85, 2.6]].forEach(([u, y], i) => wall('sea_fan_purple', turn(u), y, 1.9 + 0.9 * r(), ['#d58ce0', '#e08ab0', '#b58cf0'][i % 3], 1.35, 3));
    [[0.17, 1.3], [0.31, 4.4], [0.44, 1.5], [0.53, 3.1], [0.7, 1.4], [0.84, 3.7], [0.95, 1.6]].forEach(([u, y]) => wall('sea_plume', turn(u), y, 1.6 + 0.9 * r(), y > 3 ? '#ffd9a8' : '#f2cfe4', 1.2, 3, 0.75));
    [[0.2, 0.9], [0.36, 3.2], [0.49, 1.1], [0.61, 1.4], [0.76, 1.0], [0.9, 1.3]].forEach(([u, y]) => wall('sea_whip_a', turn(u), y, 1.5 + 0.7 * r(), '#ffb070', 1.25, 3, 0.8));
    [[0.15, 1.4], [0.45, 2.6], [0.72, 3.0], [0.93, 1.6]].forEach(([u, y]) => wall('sponge_rope_red', turn(u), y, 1.6 + 0.6 * r(), '#ff9478', 1.3, 3, 0.7));
    [[0.07, 1], [0.35, 1.6], [0.5, 2.3], [0.63, 1.2], [0.88, 1.7]].forEach(([u, y]) => wall('sponge_tube_yellow', turn(u), y, 1.7 + 0.7 * r(), '#ffd86a', 1.15, 3, 0.8));
    [[0.21, 1.8], [0.42, 3.6], [0.56, 1.4], [0.74, 2.6], [0.92, 1.2]].forEach(([u, y]) => wall('sponge_vase_azure', turn(u), y, 1.4 + 0.7 * r(), '#c8d8ff', 1.1, 3, 0.8));
    for (let i = 0; i < 18; i++) wall('algae_rock', turn(r()), 0.6 + r() * 4.6, 1.0 + 0.8 * r(), ['#a5806c', '#8fa05e', '#b08a86'][i % 3], 1, 0, 0.3);
    // and on the two stones of the way in, turned to whoever comes: it should look like something is in there
    const face = (kind, side, up, s, hex, k) => { const f = this.gate(C.ring + 12, side), h = (f.y = this.y + up, this.hit(f, this.out.clone().negate())); if (h && h.p.distanceTo(f) < 13) put(kind, h.p, h.n.lerp(UP, 0.6).normalize(), r() * TAU, s * M, lin(hex, k), 3, 0.04); };
    face('sea_fan_purple', 5.4, 2.2, 2.1, '#e08ab0', 1.35); face('sea_fan_purple', -5.9, 1.3, 1.7, '#d58ce0', 1.35); face('sea_whip_a', -4.6, 2.6, 1.7, '#ffb070', 1.25); face('sea_whip_a', 4.1, 1.1, 1.5, '#ffb070', 1.25); face('sponge_tube_yellow', -4.3, 0.9, 1.9, '#ffd86a', 1.15); face('sponge_rope_red', 5.0, 0.8, 1.9, '#ff9478', 1.3); face('sea_plume', 1.7, 6.2, 1.5, '#ffd9a8', 1.2); face('sea_plume', -2.6, 6.1, 1.3, '#f2cfe4', 1.2);
    const foot = (kind, a, d, size, sink, hex, k, sq = 1) => { const ks = kit.size[kind], sc = (size * M) / Math.max(ks.x, ks.z), x = this.x + Math.sin(a) * d, z = this.z + Math.cos(a) * d; _m.compose(_p.set(x, this.floorY(x, z) - ks.y * sc * sq * sink, z), _q.setFromAxisAngle(UP, r() * TAU), _s.set(sc, sc * sq, sc)); B[kind].put(_m, lin(hex, k)); };
    [[0.16, 0.66], [0.62, 0.8]].forEach(([u, s]) => foot('coral_brain', turn(u), C.ring - 0.3, s, 0.3, '#a8945a', 1.05, 0.9));
    [[0.35, 0.5], [0.82, 0.6]].forEach(([u, s]) => foot('coral_star', turn(u), C.ring - 0.45, s, 0.3, '#a49a5e', 1.05, 0.85));
    // grass: a little of it inside against the stones, a good deal outside, thinning out before the way in
    for (let i = 0; i < 34; i++) {
      const inside = i < 11, a = inside ? turn([0.19, 0.2, 0.22, 0.54, 0.55, 0.57, 0.58, 0.86, 0.87, 0.89, 0.9][i]) : C.gap + (i % 2 ? 1 : -1) * (open * 1.05 + r() * 0.5), d = inside ? C.ring - 0.9 - r() * 0.9 : C.ring + 3.6 + r() * 4.5;
      const x = this.x + Math.sin(a) * d, z = this.z + Math.cos(a) * d, s = (1.2 + 0.6 * r()) * M; _m.compose(_p.set(x, this.floorY(x, z) - 0.05, z), _q.setFromAxisAngle(UP, r() * TAU), _s.set(s * 1.2, s * (0.7 + 0.4 * r()), s * 1.2)); B.seagrass_turtle_a.put(_m, lin(['#a9c46c', '#96b25e', '#88a85e'][i % 3], 0.95));
    }
    for (const k in B) B[k].done(this.sphere);
    // tumbled glass that was there before them: small, half in the sand, and the reason the place shines when you come in
    this.glass = [];
    for (let i = 0; i < C.pebbles; i++) {
      const a = C.gap + 0.7 + ((i * 2.399963 + r() * 0.5) % (TAU - 1.4)), d = lerp(3.2, C.ring - 1.7, Math.sqrt(r())), s = 0.2 + 0.2 * r();
      this.glass.push({ id: ['glass_sea', 'glass_cobalt', 'glass_amber', 'glass_sea', 'glass_rose', 'glass_cobalt'][i % 6], x: this.x + Math.sin(a) * d, z: this.z + Math.cos(a) * d, yaw: r() * TAU, s });
    }
    this.ray = this.probe = null;
  }

  // me, her: Vector3 or null. True while there is anything to see
  update(cam, me, my, her, hers, game = null) {
    const d = Math.hypot(cam.x - this.x, cam.z - this.z), on = d < C.seen - 8 && cam.y < 1;
    if (on !== this.on) { this.on = on; this.group.visible = on; }
    if (!on) return false;
    // (behind her or to the side it is still there, only not drawn: two dozen draws less on her way past)
    this.group.visible = !game || inSight(game, this.sphere, 6, 17);
    if (me) this.who[0].set(me.x, me.y, me.z, my); else this.who[0].y = -999;
    if (her) this.who[1].set(her.x, her.y, her.z, hers); else this.who[1].y = -999;
    return true;
  }
}
