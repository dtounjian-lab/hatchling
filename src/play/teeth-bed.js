// The ground of the tooth beds: ribs of pale sand with dark gravel in the troughs between them, as it lies ten meters down off
// Venice. The gravel is phosphate, bone and broken shell, all of it washed out of the same old layer as the teeth.
//
//   the ground   one piece of mesh over the sea bed, with the ribs in it as a real shape. It is drawn with the sea bed's own sand, so
//                nobody sees where it ends: at its edge it goes under
//   the gravel   a tile of a few thousand stones laid one by one when the game loads (`layStones`). The sand stands in it like water,
//                high on the ribs and low in the troughs, and only the stones that look out of it are drawn
//   the pits     where somebody digs the sand sinks and the gravel comes out (`pit`)
import * as THREE from 'three';
import { std } from '../core/shared.js';
import { SAND, GLSL_SAND } from '../world/sand.js';
import { clamp, lerp, smoothstep, mulberry32, noise2, TAU } from '../core/util.js';
import { TEETH as K } from './tune.js';

const PITS = 12, SLOTS = 8, OUT = 4.6, STEP = 0.37; // (how far the mesh goes on past the gravel, and how fine it is)
const DIR = 0.32, SX = Math.sin(DIR), SZ = Math.cos(DIR); // the ribs lie across the swell, a little askew
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _n = new THREE.Vector3(), _e = new THREE.Euler(), _c = new THREE.Color(), UP = new THREE.Vector3(0, 1, 0), _q2 = new THREE.Quaternion();

// ---------------------------------------------------------------- the gravel, stone by stone
// (what it is made of, in linear color: mostly black and brown phosphate, some grey, some old bone, a little shell)
const STUFF = [[0.4, 0.017, 0.017, 0.019, 0.34], [0.2, 0.05, 0.034, 0.023, 0.5], [0.14, 0.095, 0.092, 0.088, 0.6], [0.1, 0.12, 0.075, 0.042, 0.6], [0.1, 0.22, 0.165, 0.105, 0.8], [0.05, 0.4, 0.35, 0.28, 0.7]];
export function layStones(N = 512) {
  const r = mulberry32(91), H = new Float32Array(N * N), C = new Float32Array(N * N * 4);
  const lay = (n, r0, r1, base, amp) => {
    for (let i = 0; i < n; i++) {
      const cx = r() * N, cy = r() * N, R = r0 + (r1 - r0) * r() ** 2, a = r() * TAU, el = 0.55 + 0.45 * r(), ca = Math.cos(a), sa = Math.sin(a), sq = 1.7 + r() * 1.6, w1 = r() * TAU, w2 = r() * TAU;
      let u = r(), k = 0; while (k < STUFF.length - 1 && (u -= STUFF[k][0]) > 0) k++; if (k > 3 && R > (k > 4 ? 7 : 11)) k = w1 > 4 ? 1 : 0; const S = STUFF[k], flat = k > 3 ? 0.9 : 1, v = 0.75 + r() * 0.55, warm = (r() - 0.5) * 0.16, b = base + r() * 0.12;
      const x0 = Math.floor(cx - R * 1.2), x1 = Math.ceil(cx + R * 1.2), y0 = Math.floor(cy - R * 1.2), y1 = Math.ceil(cy + R * 1.2);
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const dx = (x - cx) / R, dy = (y - cy) / R, px = dx * ca + dy * sa, py = (dy * ca - dx * sa) / el, an = Math.atan2(py, px), rim = 1 + 0.1 * Math.sin(an * 3 + w1) + 0.06 * Math.sin(an * 5 + w2);
        const d = (Math.abs(px / rim) ** sq + Math.abs(py / rim) ** sq); if (d >= 1) continue;
        const h = b + amp * flat * Math.sqrt(1 - d) * (0.94 + 0.06 * Math.sin(px * 4 + w1) * Math.sin(py * 5 + w2)), i2 = ((y % N) + N) % N * N + ((x % N) + N) % N;
        if (h <= H[i2]) continue; H[i2] = h;
        const e = v * (0.7 + 0.42 * Math.sqrt(1 - d)) * (0.92 + 0.16 * r()); C[i2 * 4] = S[1] * e * (1 + warm); C[i2 * 4 + 1] = S[2] * e; C[i2 * 4 + 2] = S[3] * e * (1 - warm); C[i2 * 4 + 3] = S[4];
      }
    }
  };
  // (coarse sand and shell grit at the bottom, then smaller and larger stones)
  for (let i = 0; i < N * N; i++) { const g = r(); H[i] = 0.05 + 0.08 * g; const p = g > 0.94 ? 0.4 : 0.05 + 0.13 * r(); C[i * 4] = p; C[i * 4 + 1] = p * 0.84; C[i * 4 + 2] = p * 0.66; C[i * 4 + 3] = 0.85; }
  const f = (N / 512) ** 2; lay(9000 * f, 1.6, 4, 0.1, 0.2); lay(2300 * f, 4, 10, 0.12, 0.34); lay(330 * f, 9, 18, 0.12, 0.5); lay(14 * f, 17, 26, 0.1, 0.62);
  // soft light under and between them
  const B = new Float32Array(N * N), T = new Float32Array(N * N), w = 5, blur = (src, dst, sx, sy) => { for (let a = 0; a < N; a++) { let s = 0; const at = (b) => { b = ((b % N) + N) % N; return sx ? a * N + b : b * N + a; }; for (let b = -w; b <= w; b++) s += src[at(b)]; for (let b = 0; b < N; b++) { dst[at(b)] = s / (2 * w + 1); s += src[at(b + w + 1)] - src[at(b - w)]; } } };
  blur(H, T, 1, 0); blur(T, B, 0, 1);
  const A = new Uint8Array(N * N * 4), D = new Uint8Array(N * N * 4), g8 = (v) => Math.round(255 * clamp(v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055, 0, 1)), u8 = (v) => Math.round(255 * clamp(v, 0, 1));
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x, hx = H[y * N + ((x + 1) % N)] - H[y * N + ((x + N - 1) % N)], hy = H[((y + 1) % N) * N + x] - H[((y + N - 1) % N) * N + x], ao = clamp(1 + (H[i] - B[i]) * 2.6, 0.3, 1);
    A[i * 4] = g8(C[i * 4]); A[i * 4 + 1] = g8(C[i * 4 + 1]); A[i * 4 + 2] = g8(C[i * 4 + 2]); A[i * 4 + 3] = u8(H[i]);
    D[i * 4] = u8(0.5 - hx * 2.4); D[i * 4 + 1] = u8(0.5 - hy * 2.4); D[i * 4 + 2] = u8(ao); D[i * 4 + 3] = u8(C[i * 4 + 3]);
  }
  const tex = (d, srgb) => { const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 6; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; };
  return { a: tex(A, true), b: tex(D, false) };
}

const HEAD = /* glsl */ `
  #define SAND_TEX(t, uvw, dx, dy) textureGrad(t, uvw, dx, dy)
  ${GLSL_SAND}
  uniform sampler2D uGrvA; uniform sampler2D uGrvB; uniform vec4 uPit[${PITS}]; varying vec2 vRib;
  vec2 gBn = vec2(0.0); float gBao = 1.0, gBro = 0.9;`;
const DIFFUSE = /* glsl */ `{
  vec2 sp = vWPos.xz;
  // the sea bed's own sand, reckoned the way the sea bed does it (terrain.js)
  SandS sd = sandEval(sp, vWPos.y, dFdx(sp), dFdy(sp));
  float n1 = fbm2(sp * 0.08);
  vec3 c = sd.col * (0.93 + 0.14 * n1) * vec3(0.93, 0.95, 0.9);
  vec3 reefRock = mix(vec3(0.52, 0.45, 0.40), vec3(0.72, 0.42, 0.48), smoothstep(0.5, 0.75, vnoise(sp * 0.35)));
  c = mix(c, reefRock, smoothstep(0.55, 0.7, n1) * (1.0 - vRib.y)) * 0.86;
  // (on the ribs it is washed a little paler, and in the troughs the dark dust of the gravel is in it)
  float w1 = vnoise(sp * 0.9 + 4.0), w2 = vnoise(sp * 3.1), w3 = vnoise(sp * 0.31 + 9.0);
  c *= mix(vec3(1.0), mix(vec3(0.42, 0.38, 0.33), vec3(1.1), smoothstep(0.02, 0.5, vRib.x)), vRib.y);
  // two tiles of the same gravel, turned and stretched against each other so that nothing is seen twice; the taller stone wins
  const mat2 R = mat2(0.788, 0.616, -0.616, 0.788);
  vec2 ua = sp / 2.6, ub = R * sp / 4.3 + 0.37;
  vec4 a = texture2D(uGrvA, ua), a2 = texture2D(uGrvA, ub), b = texture2D(uGrvB, ua), b2 = texture2D(uGrvB, ub);
  b.xy = b.xy * 2.0 - 1.0; b2.xy = (b2.xy * 2.0 - 1.0) * R;
  float pick = clamp((a2.a - a.a) * 5.0 + (w1 - 0.5) * 2.2 + 0.35, 0.0, 1.0);
  a = mix(a, a2, pick); b = mix(b, b2, pick);
  // how high the sand stands among the stones: over them on the ribs, down between them in the troughs, gone where somebody dug
  float lv = mix(1.35, 0.06 + 1.15 * smoothstep(0.2, 0.74, vRib.x + (w1 - 0.5) * 0.34 + (w2 - 0.5) * 0.2) + 0.22 * w3 * w2, vRib.y);
  float pit = 0.0, heap = 0.0;
  for (int i = 0; i < ${PITS}; i++) { vec4 q = uPit[i]; if (q.w > 0.001) { float d = distance(sp, q.xy) / q.z + (w2 - 0.5) * 0.3; pit = max(pit, q.w * (1.0 - smoothstep(0.35, 0.85, d))); heap = max(heap, q.w * smoothstep(0.7, 1.0, d) * (1.0 - smoothstep(1.05, 1.6, d))); } }
  lv = mix(lv, 0.05, pit) + heap * 0.35;
  float far = clamp(length(fwidth(sp)) * 5.0, 0.0, 0.45), k = smoothstep(-0.05 - far, 0.05 + far, a.a - lv);
  // (a stone keeps the light off the sand at its foot)
  c *= 1.0 - 0.34 * smoothstep(0.24, 0.0, lv - a.a) * (1.0 - far * 2.0);
  c = mix(c, a.rgb * (0.86 + 0.3 * w1), k);
  c *= 1.0 - 0.4 * pit;
  gBn = mix(sd.n, b.xy * 1.5, k); gBao = mix(sd.ao, b.z, k) * (1.0 - 0.35 * pit); gBro = mix(sd.rough, b.w, k);
  diffuseColor.rgb = c;
}`;

export class ToothBed {
  constructor(game) {
    this.game = game; this.x = K.at[0]; this.z = K.at[1]; this.surf = game.reef.surface;
    this.group = new THREE.Group(); this.group.name = 'teeth:bed'; this.group.visible = false; game.scene.add(this.group);
    this.pits = Array.from({ length: PITS }, () => new THREE.Vector4(0, 0, 1, 0)); this.pitN = 0;
    this.ground(); this.stones(); this.sites = this.places();
    this.y = this.Y(this.x, this.z); this.group.updateMatrixWorld(true);
  }
  // how much of it there is at a point (1 in the bed, 0 past its edge), and where on a rib that is (1 the crest, 0 the trough)
  mask(x, z) { const dx = x - this.x, dz = z - this.z, d = Math.hypot(dx, dz) + 2.3 * noise2(x * 0.17 + 3, z * 0.17) + 0.8 * noise2(x * 0.5, z * 0.5 + 8); return 1 - smoothstep(K.r - 2.6, K.r + 1.6, d); }
  rib(x, z) { const u = (x * SX + z * SZ) / K.rib + 0.34 * noise2(x * 0.075, z * 0.075) + 0.075 * noise2(x * 0.31 + 5, z * 0.31); return 0.5 + 0.5 * Math.cos(u * TAU); }
  // how high the ground is there, ribs and all. Everything that lies on it, and everybody who swims over it, asks here
  Y(x, z) { const m = this.mask(x, z); return this.surf(x, z) + 0.05 + (m > 0 ? m * K.high * this.rib(x, z) ** 1.5 : 0) - 0.4 * smoothstep(K.r + 1.8, K.r + OUT, Math.hypot(x - this.x, z - this.z)); }
  dist(p) { return Math.hypot(p.x - this.x, p.z - this.z); }

  ground() {
    const R = K.r + OUT, n = Math.ceil(R / STEP), W = 2 * n + 1, id = new Int32Array(W * W).fill(-1), pos = [], nor = [], rib = [], idx = [], S = this.surf;
    for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
      const dx = (i - n) * STEP, dz = (j - n) * STEP; if (dx * dx + dz * dz > R * R) continue;
      const x = this.x + dx, z = this.z + dz, m = this.mask(x, z), e = 0.16; id[j * W + i] = pos.length / 3; pos.push(x, this.Y(x, z), z); rib.push(this.rib(x, z), m);
      // (the lie of the land from as far apart as the sea bed's own corners, so the light falls on both alike, and the ribs on top of it)
      const h = (a, b) => m * K.high * this.rib(a, b) ** 1.5; _n.set((S(x - 4, z) - S(x + 4, z)) / 8 + (h(x - e, z) - h(x + e, z)) / (2 * e), 1, (S(x, z - 4) - S(x, z + 4)) / 8 + (h(x, z - e) - h(x, z + e)) / (2 * e)).normalize(); nor.push(_n.x, _n.y, _n.z);
    }
    for (let j = 0; j < W - 1; j++) for (let i = 0; i < W - 1; i++) { const a = id[j * W + i], b = id[j * W + i + 1], c = id[(j + 1) * W + i], d = id[(j + 1) * W + i + 1]; if (a < 0 || b < 0 || c < 0 || d < 0) continue; idx.push(a, c, b, b, c, d); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('aRib', new THREE.Float32BufferAttribute(rib, 2)); g.setIndex(idx); g.computeBoundingSphere();
    const t = layStones();
    const mat = std({ color: 0xffffff, roughness: 0.95, metalness: 0 }, {
      key: 'teethBed', caustics: 0.95, uniforms: { ...SAND, uGrvA: { value: t.a }, uGrvB: { value: t.b }, uPit: { value: this.pits } }, defines: { SAND_HQ: 1 },
      vertexHead: 'attribute vec2 aRib; varying vec2 vRib;', vertexTransform: 'vRib = aRib;', fragHead: HEAD, fragDiffuse: DIFFUSE, fragRoughness: 'roughnessFactor = gBro;',
      fragNormal: '{ vec3 nWd = normalize((vec4(normal, 0.0) * viewMatrix).xyz); nWd = normalize(vec3(nWd.x + gBn.x * nWd.y, nWd.y, nWd.z + gBn.y * nWd.y)); normal = normalize((viewMatrix * vec4(nWd, 0.0)).xyz); }',
      fragAO: 'reflectedLight.indirectDiffuse *= gBao; reflectedLight.indirectSpecular *= gBao * 0.6; reflectedLight.directDiffuse *= mix(1.0, gBao, 0.55);',
    });
    const mesh = (this.mesh = new THREE.Mesh(g, mat)); mesh.name = 'teeth:ground'; mesh.receiveShadow = true; mesh.castShadow = false; mesh.userData.shadowDone = true; mesh.userData.shadowCast = 0; this.group.add(mesh);
  }

  // ---- the larger ones, as things of their own: cobbles, pieces of sea cow rib, broken shell
  stones() {
    const r = mulberry32(417), lump = (seed, d) => { const g = new THREE.IcosahedronGeometry(1, d), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + 0.2 * noise2(x * 1.3 + seed, z * 1.3 + y) + 0.2 * noise2(y * 2.6 + seed, x * 2.6 - z); p.setXYZ(i, x * k, y * k * 0.56, z * k * 0.78); } g.deleteAttribute('uv'); g.computeVertexNormals(); return this.smooth(g); };
    const bone = () => { const g = new THREE.CylinderGeometry(0.24, 0.2, 2, 8, 5), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i), x = p.getX(i), z = p.getZ(i); p.setXYZ(i, y, z * 1.25 + 0.05 * Math.sin(y * 7), x + 0.16 * y * y); } g.deleteAttribute('uv'); return this.smooth(g); };
    const chip = () => { const g = new THREE.SphereGeometry(1, 7, 3, 0, 1.9, 0.25, 0.75), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) * 0.42 - 0.24); g.deleteAttribute('uv'); g.computeVertexNormals(); return g; };
    const mat = std({ color: 0xffffff, roughness: 0.92, metalness: 0 }, { key: 'teethStone', caustics: 0.8, fragDiffuse: `{ float a = vnoise(vObj.xz * 5.0 + vObj.y * 3.0), b = vnoise(vObj.xz * 19.0 - vObj.y * 11.0); diffuseColor.rgb *= 0.55 + 0.7 * a + 0.55 * b; float dust = smoothstep(0.55, 0.95, normalize(vWNrm).y) * smoothstep(0.4, 0.75, vnoise(vWPos.xz * 7.0)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.36, 0.27), dust * 0.3); }` });
    const many = (name, g, n, size, sink, tint, trough) => {
      const m = new THREE.InstancedMesh(g, mat, n); m.name = 'teeth:' + name; m.receiveShadow = true; m.userData.shadowDone = true; m.userData.shadowCast = 0; let i = 0;
      for (let tries = 0; i < n && tries < n * 60; tries++) {
        const a = r() * TAU, d = (K.r + 1) * Math.sqrt(r()), x = this.x + Math.sin(a) * d, z = this.z + Math.cos(a) * d, w = this.rib(x, z); if (this.mask(x, z) < 0.35 + 0.4 * r() || w > trough + 0.25 * r()) continue;
        const s = size[0] + (size[1] - size[0]) * r() ** 3, e = 0.3; _n.set(this.Y(x - e, z) - this.Y(x + e, z), 2 * e, this.Y(x, z - e) - this.Y(x, z + e)).normalize();
        _q.setFromUnitVectors(UP, _n).multiply(_q2.setFromEuler(_e.set((r() - 0.5) * 0.5, r() * TAU, (r() - 0.5) * 0.5))); m.setMatrixAt(i, _m.compose(_p.set(x, this.Y(x, z) + s * sink, z), _q, _s.setScalar(s))); m.setColorAt(i, tint(_c, r)); i++;
      }
      m.count = i; m.computeBoundingSphere(); this.group.add(m); return m;
    };
    const dark = [0x17171a, 0x1d1a18, 0x2a2119, 0x33302d, 0x231c17, 0x121215], pale = [0x6d5c46, 0x5a4a37, 0x3d342b, 0x84735a];
    many('cobbles', lump(3, 1), 300, [0.04, 0.15], 0.0, (c, r) => c.set(r() < 0.86 ? dark[Math.floor(r() * 6)] : pale[Math.floor(r() * 4)]), 0.42);
    many('bones', bone(), 46, [0.1, 0.24], 0.03, (c, r) => c.set([0x2b231c, 0x4a3b2b, 0x1d1b1a, 0x6a5842][Math.floor(r() * 4)]), 0.4);
    many('shell', chip(), 90, [0.07, 0.15], 0.28, (c, r) => c.set([0xd8cdb8, 0xc7b496, 0xe4ddcf, 0xb79a7c][Math.floor(r() * 4)]).multiplyScalar(0.42), 0.7); // (dull: a white one looked like the glint of a tooth)
  }
  smooth(g) { // (one normal for every corner that lies in the same place)
    const p = g.attributes.position, ix = g.index, at = new Map(), k = (i) => `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`, n = ix ? ix.count : p.count, V = [0, 1, 2].map(() => new THREE.Vector3());
    for (let t = 0; t < n; t += 3) { const I = [0, 1, 2].map((e) => (ix ? ix.getX(t + e) : t + e)); I.forEach((i, e) => V[e].fromBufferAttribute(p, i)); const f = V[1].clone().sub(V[0]).cross(V[2].clone().sub(V[0])); for (const i of I) { const q = k(i); if (!at.has(q)) at.set(q, new THREE.Vector3()); at.get(q).add(f); } }
    const a = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { const v = (at.get(k(i)) || UP).clone().normalize(); a.set([v.x, v.y, v.z], i * 3); } g.setAttribute('normal', new THREE.BufferAttribute(a, 3)); return g;
  }

  // ---- where a tooth may lie: down in the troughs, never closer than a turtle's width to the next place
  places() {
    const r = mulberry32(2207), out = [], rock = this.game.reef.rockY;
    for (let i = 0; i < 6000 && out.length < 110; i++) { const a = r() * TAU, d = (K.r - 1.2) * Math.sqrt(r()), x = this.x + Math.sin(a) * d, z = this.z + Math.cos(a) * d; if (this.mask(x, z) < 0.8 || this.rib(x, z) > 0.3 || (rock && rock(x, z) > this.Y(x, z) - 0.2) || out.some((p) => Math.hypot(p[0] - x, p[1] - z) < 1.25)) continue; out.push([+x.toFixed(2), +z.toFixed(2)]); }
    return out;
  }
  // ---- a hole, `k` how deep (0..1): one for every tooth that shows, and the last few that are empty, which fill again by themselves
  pit(i, x, z, k, r = 0.85) { const q = this.pits[i]; q.x = x; q.y = z; q.z = r; q.w = k; }
  leave(x, z) { this.pit(SLOTS + (this.pitN++ % (PITS - SLOTS)), x, z, 1, 1.05); }
  fill(dt, has) { this.pits.forEach((q, i) => { if (i < SLOTS ? !has(i) : q.w > 0) q.w = i < SLOTS ? 0 : Math.max(0, q.w - dt * 0.09); }); }
  clear() { for (const q of this.pits) q.w = 0; }
  show(on) { this.group.visible = on; }
}
