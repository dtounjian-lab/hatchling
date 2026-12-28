// A nest being dug, filled and closed: a real hole in the sand with a flask of damp sand under it, the eggs that lie in it, the sand thrown up
// round it, and the sand that closes it again. The beach itself is not cut: whatever lies below the rim is seen only through the mouth of the
// hole, and is given the depth of the mouth (nestDepth, world/eggs.js), so she and all that stands before it still hide it, on every tier.
// Built behind the title by creatures/patrol.js, moved by chapters/laying.js
import * as THREE from 'three';
import { beachY } from './terrain.js';
import { SAND, GLSL_SAND } from './sand.js';
import { NEST, GLSL_NEST } from './eggs.js';
import { std } from '../core/shared.js';
import { clamp, lerp, mulberry32, smoothstep, TAU } from '../core/util.js';

export const MOUTH = 0.4, DEEP = 1.1, EGG = 0.07, MOST = 170;
// how wide the flask is, by how deep (both as shares: 0 the mouth, 1 the floor)
const SHAPE = [[0, 1], [0.08, 0.95], [0.2, 0.99], [0.4, 1.16], [0.62, 1.27], [0.8, 1.18], [0.92, 0.86], [1, 0]];
export function wide(s) {
  s = clamp(s, 0, 1); let i = 1; while (i < SHAPE.length - 1 && SHAPE[i][0] < s) i++;
  const [a, ra] = SHAPE[i - 1], [b, rb] = SHAPE[i], k = (s - a) / (b - a); return MOUTH * lerp(ra, rb, i === SHAPE.length - 1 ? 1 - Math.sqrt(Math.max(0, 1 - k * k)) : smoothstep(0, 1, k) * 0.5 + k * 0.5);
}
// Where each egg comes to rest: dropped one after the other into the middle, rolling off those before it and along the wall. The same in every
// window and every life. (x, z from the middle of the hole, y from its rim)
let heap = null;
export function places() {
  if (heap) return heap;
  heap = []; const rnd = mulberry32(118), r = EGG, D = r * 1.94;
  for (let i = 0; i < MOST; i++) {
    const a = rnd() * TAU, q = Math.sqrt(rnd()) * 0.17, e = { x: Math.cos(a) * q, y: -0.1, z: Math.sin(a) * q };
    for (let k = 0, low = 0, still = 0; k < 280 && still < 26; k++) {
      e.y -= still > 13 ? 0.002 : 0.02; // (at rest at last, so that no two lie in each other)
      for (let it = 0; it < 6; it++) {
        for (const o of heap) { const dx = e.x - o.x, dy = e.y - o.y, dz = e.z - o.z, d2 = dx * dx + dy * dy + dz * dz; if (d2 < D * D) { const d = Math.sqrt(d2) || 1e-4, m = (D - d) / d; e.x += dx * m + (rnd() - 0.5) * 1e-3; e.y += dy * m; e.z += dz * m + (rnd() - 0.5) * 1e-3; } }
        if (e.y < -DEEP + r) e.y = -DEEP + r;
        const h = Math.hypot(e.x, e.z), w = Math.max(0.02, wide(-e.y / DEEP) - r * 0.9); if (h > w) { e.x *= w / h; e.z *= w / h; }
      }
      if (still < 14 && e.y < low - 0.002) { low = e.y; still = 0; } else still++;
    }
    heap.push(e);
  }
  return heap;
}
// how high n of them stand in the hole (from the rim, below it)
export function heapTop(n) { let y = -DEEP; const H = places(); for (let i = 0; i < Math.min(n, MOST); i++) y = Math.max(y, H[i].y); return y + EGG; }

const HEAD = /* glsl */ `
  #define SAND_TEX(t, uvw, dx, dy) textureGrad(t, uvw, dx, dy)
  ${GLSL_SAND}
  ${GLSL_NEST}
  varying float vK; vec2 gN2 = vec2(0.0); float gA2 = 1.0;`;
const DIFFUSE = /* glsl */ `{
  nestDepth(vWPos);
  vec2 rel = vWPos.xz - uNest.xz, sp = vWPos.xz;
  if (vK > 0.5) sp = uNest.xz + vec2(atan(rel.y, rel.x) * 0.45, vWPos.y * 1.2);
  SandS sd = sandEval(sp, 1.0, dFdx(sp), dFdy(sp));
  // (the wall is wrapped round, the floor is laid flat: wrapped, its grain ran together in the middle like the rays of a paper cup)
  if (vK > 0.5) { vec2 fp = vWPos.xz, fx = dFdx(fp), fy = dFdy(fp); float fl = smoothstep(0.3, 0.7, abs(normalize((vec4(vNormal, 0.0) * viewMatrix).xyz).y)); if (fl > 0.0) { SandS fs = sandEval(fp, 1.0, fx, fy); sd.col = mix(sd.col, fs.col, fl); sd.ao = mix(sd.ao, fs.ao, fl); sp = mix(sp, fp, step(0.5, fl)); } }
  vec3 c = sd.col * (0.93 + 0.14 * fbm2(sp * 0.08)) * (0.82 + 0.36 * vnoise(sp * 46.0)); gN2 = sd.n; gA2 = sd.ao;
  // (what comes from below is damp and darker, and dries in patches: the most of it at the hole, and at its edge it lies in single grains and
  // crumbs on the sand that was there. Once it is closed it is nearly dry)
  float shut = step(vK, -1.5), ed = clamp(-vK - 2.0 * shut, 0.0, 1.0);
  if (vK < 0.5) { float lie = vnoise(sp * 9.0) * 0.45 + vnoise(sp * 31.0) * 0.33 + vnoise(sp * 90.0) * 0.22; if (lie < smoothstep(0.42, 1.0, ed) * 0.9) discard; }
  float wet = vK > 0.5 ? 1.0 : (smoothstep(0.25, 0.75, vnoise(sp * 5.3 + 2.0) * 0.7 + vnoise(sp * 15.0) * 0.3) * 0.55 + 0.2) * mix(1.0, 0.42, shut) * (1.0 - smoothstep(0.25, 0.95, ed));
  c *= mix(vec3(1.0), vec3(0.62, 0.57, 0.50), wet);
  if (vK > 0.5) { float dp = max(0.0, uNest.y - vWPos.y); gA2 = mix(1.0, 0.34, smoothstep(0.0, 0.9, dp)); c *= mix(1.0, 0.72, smoothstep(0.0, 0.7, dp)); gN2 = vec2(0.0); }
  diffuseColor.rgb = c;
}`;

export class NestKit {
  constructor(game) {
    this.game = game; const S = game.scene;
    // (seen from both sides, but the normals of the shapes are right whichever way a triangle is wound: faceDirection is taken back again)
    this.mat = std({ color: 0xffffff, roughness: 0.96 }, {
      key: 'nestsand', caustics: 0, uniforms: { ...SAND, uNest: NEST }, vertexHead: 'attribute float aK; varying float vK;', vertexTransform: 'vK = aK;', fragHead: HEAD, fragDiffuse: DIFFUSE,
      fragNormal: 'normal *= faceDirection; if (vK < 0.5) { vec3 nWd = normalize((vec4(normal, 0.0) * viewMatrix).xyz); nWd = normalize(vec3(nWd.x + gN2.x * nWd.y, nWd.y, nWd.z + gN2.y * nWd.y)); normal = normalize((viewMatrix * vec4(nWd, 0.0)).xyz); }',
      fragAO: 'reflectedLight.indirectDiffuse *= gA2; reflectedLight.directDiffuse *= mix(1.0, gA2, 0.6); reflectedLight.indirectSpecular *= gA2;',
    });
    const kind = (g, k) => { g.setAttribute('aK', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(k), 1)); g.deleteAttribute('uv'); return g; };
    const add = (g) => { const m = new THREE.Mesh(g, this.mat); m.visible = false; m.frustumCulled = false; m.receiveShadow = true; m.userData.shadowDone = true; S.add(m); return m; };
    // the flask, seen from inside
    const L = []; for (let i = 0; i <= 22; i++) L.push(new THREE.Vector2(Math.max(1e-4, wide(i / 22)), -DEEP * (i / 22)));
    const flask = new THREE.LatheGeometry(L, 36), P = flask.attributes.position, N = flask.attributes.normal, rnd = mulberry32(5);
    for (let i = 0; i < P.count; i++) { const x = P.getX(i), z = P.getZ(i), h = Math.hypot(x, z) || 1, nx = N.getX(i), nz = N.getZ(i); if (nx * x + nz * z > 0) N.setXYZ(i, -nx, Math.abs(N.getY(i)), -nz); const k = 1 + 0.035 * Math.sin(Math.atan2(z, x) * 5 + P.getY(i) * 9); P.setX(i, x * (h > 0.01 ? k : 1)); P.setZ(i, z * (h > 0.01 ? k : 1)); }
    this.mat.side = THREE.DoubleSide;
    this.flask = add(kind(flask, 1));
    // the sand thrown up round it: more of it to both sides, in lumps, and running out under the beach
    const rim = [], idx = [], A = 72, B = 14, lump = Array.from({ length: 16 }, () => [rnd() * TAU, 0.08 + rnd() * 0.16, 0.5 + rnd()]);
    for (let i = 0; i <= A; i++) for (let j = 0; j <= B; j++) {
      const a = (i / A) * TAU, s = j / B, r = MOUTH * (0.965 + 1.95 * s ** 1.35), sides = 0.55 + 0.45 * Math.abs(Math.cos(a)), wob = 1 + 0.16 * Math.sin(a * 3 + 1) + 0.1 * Math.sin(a * 7 + s * 5);
      let y = 0.105 * sides * wob * Math.sin(Math.PI * Math.min(1, s * 1.9 + 0.12)) * (s < 0.46 ? 1 : 0.55 + 0.45 * Math.cos((s - 0.46) * 5.8)) - 0.09 * smoothstep(0.55, 1, s) - (j ? 0 : 0.05);
      for (const [b, w, h] of lump) { const d = Math.hypot(Math.cos(a) * s - Math.cos(b) * 0.42, Math.sin(a) * s - Math.sin(b) * 0.42); y += 0.028 * h * Math.exp(-((d / w) ** 2)); }
      rim.push(Math.cos(a) * r, y, Math.sin(a) * r); if (i < A && j < B) { const p = i * (B + 1) + j; idx.push(p, p + 1, p + B + 1, p + 1, p + B + 2, p + B + 1); }
    }
    const mk = (pos, ix) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3)); g.setIndex(ix); g.computeVertexNormals(); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((pos.length / 3) * 2), 2)); return kind(g, 0); };
    const edges = (g, n, from) => { const a = g.attributes.aK; for (let i = 0; i < a.count; i++) a.setX(i, -from - (i % (n + 1)) / n); return g; };
    const ring = edges(mk(rim, idx), B, 0); { const n = ring.attributes.normal; let up = 0; for (let i = 0; i < n.count; i++) up += n.getY(i); if (up < 0) for (let i = 0; i < n.count; i++) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i)); }
    this.rim = add(ring); this.rim2 = add(ring);
    // the sand that comes back over them: a soft round top, one wide
    const top = [], ti = [], C = 40, E = 9;
    for (let i = 0; i <= C; i++) for (let j = 0; j <= E; j++) { const a = (i / C) * TAU, s = j / E; top.push(Math.cos(a) * s, 0.075 * (1 - s * s) + 0.012 * (0.6 * Math.sin(a * 3 + s * 2 + 1) + 0.4 * Math.sin(a * 5 - s * 3)) * s * (1 - s) * 4 - 0.02 * s, Math.sin(a) * s); if (i < C && j < E) { const p = i * (E + 1) + j; ti.push(p, p + 1, p + E + 1, p + 1, p + E + 2, p + E + 1); } }
    const lid = edges(mk(top, ti), E, 2); { const n = lid.attributes.normal; if (n.getY(3) < 0) for (let i = 0; i < n.count; i++) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i)); }
    this.lid = add(lid); this.lid2 = add(lid);
    // a tear, for the salt
    this.tear = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: 'varying vec3 vN; void main(){ vN = normalMatrix * normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'varying vec3 vN; void main(){ vec3 n = normalize(vN); float r = 1.0 - max(n.z, 0.0), h = smoothstep(0.86, 0.97, dot(n, normalize(vec3(-0.4, 0.6, 0.7)))); gl_FragColor = vec4(vec3(0.55, 0.66, 0.78) * (0.10 + 0.55 * r * r) + vec3(0.9) * h, 1.0); }' }));
    this.tear.visible = false; this.tear.userData.shadowDone = true; S.add(this.tear);
    this.pos = new THREE.Vector3(); this.on = false; this.fall = []; this.dug = 0; this.cover = 0; this.n = 0;
    places();
  }

  // the highest sand round a point: the rim lies on it
  ground(x, z) { let y = beachY(x, z); for (let i = 0; i < 10; i++) y = Math.max(y, beachY(x + Math.cos(i * 0.628) * MOUTH * (i & 1 ? 1 : 0.55), z + Math.sin(i * 0.628) * MOUTH * (i & 1 ? 1 : 0.55))); return y + 0.015; }

  place({ pos, yaw = 0 }) { this.clear(); this.on = true; this.pos.set(pos.x, this.ground(pos.x, pos.z), pos.z); for (const m of [this.flask, this.rim, this.lid]) { m.position.copy(this.pos); m.rotation.y = yaw; } this.setDig(0); }

  // (k: 0 smooth sand, 1 a finished nest)
  setDig(k) {
    this.dug = k; const w = lerp(0.45, 1, smoothstep(0, 0.45, k)), d = Math.max(0.02, k) , y = this.ground(this.pos.x, this.pos.z);
    // (her own hollow sinks a little while she digs: the rim goes down with it, and never jumps)
    this.pos.y += clamp(y - this.pos.y, -0.012, 0.012);
    const on = this.on && k > 0.01; NEST.value.set(this.pos.x, this.pos.y, this.pos.z, on ? MOUTH * w * 0.99 : 0);
    this.flask.visible = this.rim.visible = on; this.flask.position.copy(this.pos); this.rim.position.copy(this.pos); this.flask.scale.set(w, d, w); this.rim.scale.set(w, lerp(0.15, 1, k), w);
  }

  // egg number i (0 the first) falls from there into its place
  layEgg(i, from) {
    const e = this.game.eggs.list[i], p = places()[i]; if (!e || !p) return;
    e.on = true; e.r = EGG * (0.95 + 0.09 * ((i * 0.618) % 1)); e.wob = 0; e.crack = 0; e.sq = 0; e.rot.set(((i * 0.37) % 1) - 0.5, i * 2.4, ((i * 0.71) % 1) - 0.5); e.pos.copy(from);
    this.fall.push({ e, t: 0, a: from.clone(), b: new THREE.Vector3(this.pos.x + p.x, this.pos.y + p.y, this.pos.z + p.z) }); this.n = Math.max(this.n, i + 1);
  }
  // so many of them, lying still
  setCount(n) { this.fall.length = 0; places().forEach((p, i) => { const e = this.game.eggs.list[i]; if (!e) return; e.on = i < n; if (!e.on) return; e.r = EGG * (0.95 + 0.09 * ((i * 0.618) % 1)); e.sq = 0; e.crack = 0; e.pos.set(this.pos.x + p.x, this.pos.y + p.y, this.pos.z + p.z); }); this.n = n; this.game.eggs.sync(this.game.time); }

  // the sand comes back: up in the hole over the eggs, and at last a low round heap where it was
  setCover(k) {
    this.cover = k; const m = this.lid; m.visible = this.on && k > 0.004; if (!m.visible) return;
    const up = smoothstep(0, 0.72, k), out = smoothstep(0.66, 1, k), y = lerp(Math.min(-0.1, heapTop(this.n) - 0.16), -0.02, up);
    m.position.set(this.pos.x, this.pos.y + y + 0.012 * out, this.pos.z); const r = lerp(wide(-y / DEEP) * 1.04, MOUTH * 2.5, out); m.scale.set(r, lerp(1.5, 0.9, out), r);
    this.rim.scale.y = lerp(1, 0.25, out);
  }

  // the other one's nest, as it looks from here: the sand she throws up, and the smooth heap when it is closed
  other(x, z, k, closed) { const on = k > 0.02; this.rim2.visible = on && !closed; this.lid2.visible = on && closed; const y = this.ground(x, z); this.rim2.position.set(x, y, z); this.rim2.scale.set(1, clamp(k, 0.15, 1), 1); this.lid2.position.set(x, y - 0.01, z); this.lid2.scale.set(MOUTH * 2.5, 0.9, MOUTH * 2.5);
    // (whoever is done watches over it from close by: the hole of her own nest is closed and gone, and lends itself to this one. It was a ring round flat sand)
    const lend = on && !closed && this.on && this.cover >= 1; if (lend) { this.flask.visible = true; this.flask.position.set(x, y, z); this.flask.scale.set(1, clamp(k, 0.3, 1), 1); NEST.value.set(x, y, z, MOUTH * 0.99); } else if (this.lent) { this.flask.visible = false; NEST.value.w = 0; } this.lent = lend; }

  throwSand(side, strength) { if (this.onThrow) this.onThrow(side, strength); }

  update(dt) {
    if (!this.fall.length && !this.soft) return; let soft = false;
    for (let i = this.fall.length - 1; i >= 0; i--) {
      const f = this.fall[i], e = f.e; f.t += dt; const T = 0.36, k = Math.min(1, f.t / T);
      if (f.t < T) { e.pos.lerpVectors(f.a, f.b, k); e.pos.y = lerp(f.a.y, f.b.y, k * k); soft = true; }
      else { e.pos.copy(f.b); const s = (f.t - T) / 0.42; e.sq = s < 1 ? 0.3 * Math.sin(Math.min(1, s * 1.15) * Math.PI) * (1 - s) : 0; if (s >= 1) this.fall.splice(i, 1); else soft = true; }
    }
    this.soft = soft; this.game.eggs.sync(this.game.time);
  }

  clear() { this.on = this.lent = false; this.fall.length = 0; this.soft = false; this.n = 0; this.dug = this.cover = 0; NEST.value.w = 0; for (const m of [this.flask, this.rim, this.lid, this.rim2, this.lid2, this.tear]) m.visible = false; this.rim.scale.y = 1; }
}
