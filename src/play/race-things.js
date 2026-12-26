// What else is in the river of the race: the wake behind a turtle, the squid and their ink, the pale turtle one swims
// against alone, and the ring on the screen that fills in somebody's wake. All of it is made once and used again.
import * as THREE from 'three';
import { std } from '../core/shared.js';
import { TurtleModel } from '../player/turtleModel.js';
import { RACE as T } from './tune.js';
import { mulberry32, clamp, lerp } from '../core/util.js';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ'), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _c = new THREE.Color();

// ---------------------------------------------------------------- the wake
// Loose threads of small bubbles in a cone that opens behind her along the way she came: the place to be, for the other one
const PTS = 14, AGE = 0.95; // places along it, and how old its far end is, in seconds
export class Wake {
  constructor(parent) {
    const N = 130, SEG = 4, R = mulberry32(5), g = new THREE.InstancedBufferGeometry(), pos = [], idx = [], A = new Float32Array(N * 4);
    for (let i = 0; i <= SEG; i++) { pos.push(-1, i / SEG, 0, 1, i / SEG, 0); if (i < SEG) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } }
    for (let i = 0; i < N; i++) A.set([R(), R() * 6.283, i < N * 0.7 ? 0.86 + 0.14 * R() : R() * 0.8, R()], i * 4);
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.setAttribute('aA', new THREE.InstancedBufferAttribute(A, 4)); g.instanceCount = N;
    this.pts = Array.from({ length: PTS }, () => new THREE.Vector3());
    this.u = { uP: { value: this.pts }, uT: { value: 0 }, uK: { value: 0 }, uHot: { value: 0 } };
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: this.u, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        uniform vec3 uP[${PTS}]; uniform float uT; attribute vec4 aA; varying vec2 vP; varying float vA;
        vec3 way(float q){ float f = clamp(q, 0.0, 1.0) * ${(PTS - 1).toFixed(1)}; int i = int(min(f, ${(PTS - 2).toFixed(1)})); return mix(uP[i], uP[i + 1], f - float(i)); }
        void main(){
          float q0 = fract(aA.x + uT / ${AGE.toFixed(3)}), q = q0 + (position.y - 0.5) * 0.12;
          vec3 c = way(q), t = way(q + 0.04) - way(q - 0.04); float l = length(t); t = l > 1e-3 ? t / l : vec3(0.0, 0.0, 1.0);
          vec3 sd = normalize(cross(t, vec3(0.0, 1.0, 0.0))), up = cross(sd, t);
          float back = distance(c, uP[0]), rad = (${T.wakeWide.toFixed(2)} + ${T.wakeOpen.toFixed(2)} * back) * aA.z * smoothstep(-0.05, 0.22, q), an = aA.y + q * 2.6;
          vec3 p = c + (sd * cos(an) + up * sin(an) * 0.85) * rad;
          vec3 toE = cameraPosition - p; float d = length(toE);
          p += normalize(cross(t, toE)) * position.x * (0.024 + 0.0024 * d);
          p.y = min(p.y, -0.3);
          vP = position.xy;
          vA = smoothstep(0.02, 0.14, q0) * smoothstep(1.0, 0.55, q0) * smoothstep(1.0, 3.0, d) * smoothstep(70.0, 40.0, d) * (0.6 + 0.4 * aA.w);
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform float uK, uHot; varying vec2 vP; varying float vA;
        void main(){ float a = (1.0 - vP.x * vP.x) * sin(vP.y * 3.1416) * vA * uK * (0.8 + 0.3 * uHot); gl_FragColor = vec4(mix(vec3(0.86, 0.97, 1.0), vec3(1.0, 0.87, 0.55), uHot * 0.7) * a, a); }`,
    }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 6; this.mesh.visible = false; this.mesh.userData.shadowDone = true;
    parent.add(this.mesh);
  }
  // q: what the race knows of her (its trail, a place every so often); head: where she is; k: how strongly it shows; hot: somebody is in it
  update(dt, q, head, k, hot, every) {
    this.u.uK.value = k; this.u.uHot.value = hot; this.mesh.visible = k > 0.01 && q.trailN > 2;
    if (!this.mesh.visible) return;
    this.u.uT.value += dt;
    for (let i = 0; i < PTS; i++) {
      const f = ((i / (PTS - 1)) * AGE - q.trailT) / every; // (the newest place in the list is trailT old)
      if (f <= 0) this.pts[i].copy(head).lerp(q.trail[0], q.trailT > 0 ? clamp(((i / (PTS - 1)) * AGE) / q.trailT, 0, 1) : 1);
      else { const a = Math.min(q.trailN - 1, Math.floor(f)), b = Math.min(q.trailN - 1, a + 1); this.pts[i].copy(q.trail[a]).lerp(q.trail[b], f - Math.floor(f)); }
    }
  }
}

// ---------------------------------------------------------------- the squid
// A reef squid: a flat torpedo with a fin down either side that never stops rippling, big eyes, and its arms held in a
// point. Its skin is pale glass under brown spots that open and close: these are alarmed, and flush dark all over in
// waves, which is also what lets them be seen from far off in pale water.
function squidGeo() {
  const P = [], N = [], C = [], I = []; // C: what it is (0 mantle, 1 fin, 2 head, 3 eye, 4 arm), how far along it, which one
  const v = (x, y, z, nx, ny, nz, a, b, c) => { P.push(x, y, z); const l = Math.hypot(nx, ny, nz) || 1; N.push(nx / l, ny / l, nz / l); C.push(a, b, c); return P.length / 3 - 1; };
  // mantle and head, one skin: z from the tail (-0.5) to where the arms begin (0.27)
  const rad = (t) => (t < 0.78 ? 0.128 * Math.pow(Math.max(0, Math.sin(clamp(t / 0.78, 0, 1) * 1.62)), 0.72) : t < 0.83 ? lerp(0.122, 0.074, (t - 0.78) / 0.05) : 0.074 + 0.022 * Math.sin(((t - 0.83) / 0.17) * 3.14));
  const RINGS = 20, K = 14;
  for (let i = 0; i <= RINGS; i++) {
    const t = i / RINGS, z = lerp(-0.5, 0.27, t), r = Math.max(0.004, rad(t)), dr = (rad(Math.min(1, t + 0.02)) - rad(Math.max(0, t - 0.02))) / (0.04 * 0.77);
    for (let k = 0; k < K; k++) { const a = (k / K) * 6.2832, c = Math.cos(a), s = Math.sin(a); v(c * r, s * r * 0.82, z, c, s, -dr, t < 0.8 ? 0 : 2, t, 0); }
    if (i < RINGS) for (let k = 0; k < K; k++) { const a = i * K + k, b = i * K + ((k + 1) % K); I.push(a, b, a + K, b, b + K, a + K); }
  }
  // the fins, down nearly the whole mantle
  for (const sd of [-1, 1]) {
    const F = 14, base = P.length / 3;
    for (let i = 0; i <= F; i++) { const t = i / F, z = lerp(-0.49, 0.07, t), r = rad(lerp(0.02, 0.74, t)) * 0.93, w = 0.105 * Math.pow(Math.max(0, Math.sin(t * 3.1415)), 0.65); for (const e of [0, 0.5, 1]) v(sd * (r + w * e), 0.004, z - e * 0.03, 0, 1, 0, 1, t, e); }
    for (let i = 0; i < F; i++) for (let e = 0; e < 2; e++) { const a = base + i * 3 + e; I.push(a, a + 3, a + 1, a + 1, a + 3, a + 4); }
  }
  // the eyes
  for (const sd of [-1, 1]) {
    const base = P.length / 3, U = 9, W = 6;
    for (let j = 0; j <= W; j++) for (let i = 0; i <= U; i++) { const a = (i / U) * 6.2832, b = (j / W) * 3.1416, x = Math.sin(b) * Math.cos(a), y = Math.sin(b) * Math.sin(a), z = Math.cos(b); v(sd * 0.066 + z * 0.044 * sd, 0.012 + y * 0.047, 0.205 + x * 0.047, z * sd, y, x, 3, z, sd); }
    for (let j = 0; j < W; j++) for (let i = 0; i < U; i++) { const a = base + j * (U + 1) + i; if (sd > 0) I.push(a, a + U + 1, a + 1, a + 1, a + U + 1, a + U + 2); else I.push(a, a + 1, a + U + 1, a + 1, a + U + 2, a + U + 1); }
  }
  // eight arms and two longer tentacles, together in a point, drooping a little
  for (let k = 0; k < 10; k++) {
    const long = k >= 8, a = long ? (k === 8 ? 0.35 : 2.79) : (k / 8) * 6.2832 + 0.2, L = long ? 0.4 : 0.27 + 0.03 * Math.sin(k * 2.1), base = P.length / 3, S = 6, r0 = long ? 0.01 : 0.02;
    for (let i = 0; i <= S; i++) {
      const t = i / S, q = 0.047 * (1 - t * 0.8), cx = Math.cos(a) * q, cy = Math.sin(a) * q * 0.75 - 0.045 * t * t, cz = 0.255 + L * t, r = long && t > 0.8 ? 0.014 * (1.15 - t * 0.6) : r0 * (1 - t * 0.88);
      for (let j = 0; j < 5; j++) { const b = (j / 5) * 6.2832; v(cx + Math.cos(b) * r, cy + Math.sin(b) * r, cz, Math.cos(b), Math.sin(b), 0.1, 4, t, k); }
      if (i < S) for (let j = 0; j < 5; j++) { const p = base + i * 5 + j, n = base + i * 5 + ((j + 1) % 5); I.push(p, n, p + 5, n, n + 5, p + 5); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('aW', new THREE.Float32BufferAttribute(C, 3)); g.setIndex(I);
  return g;
}
export class Squids {
  constructor(parent, n) {
    const mat = std({ color: 0xffffff, roughness: 0.32, metalness: 0, side: THREE.DoubleSide }, {
      key: 'racesquid', caustics: 0.35, rim: 0.25, translucency: 0.2,
      vertexHead: 'attribute vec3 aW; varying vec3 vSq; varying float vSd;',
      vertexTransform: /* glsl */ `{
        float sd = float(gl_InstanceID) * 1.7;
        float k = aW.x;
        if (k < 0.5) transformed.xy *= 1.0 + 0.05 * sin(uTime * 2.4 + sd) * smoothstep(0.1, 0.6, aW.y);
        else if (k < 1.5) transformed.y += sin(uTime * 7.5 + sd - aW.y * 9.0) * 0.045 * aW.z;
        else if (k > 3.5) { float b = aW.y * aW.y; transformed.x += sin(uTime * 2.1 + sd + aW.z * 1.9 - aW.y * 2.0) * 0.016 * b; transformed.y += cos(uTime * 1.8 + sd + aW.z * 2.7 - aW.y * 2.0) * 0.018 * b; }
        vSq = aW; vSd = sd;
      }`,
      fragHead: 'varying vec3 vSq; varying float vSd;',
      fragDiffuse: /* glsl */ `{
        float k = vSq.x; vec3 p = vObj;
        // glassy pale skin, greener on the back, and the spots in it: each opens and closes in its own time
        vec3 c = mix(vec3(0.27, 0.23, 0.18), vec3(0.13, 0.12, 0.075), smoothstep(-0.03, 0.08, p.y));
        vec2 w = voronoi3(vec3(p.xz * 34.0, floor(p.y * 5.0) + vSd));
        float flush = smoothstep(-0.75, 0.35, sin(uTime * 2.6 + vSd + p.z * 5.0)), open = 0.16 + 0.55 * flush;
        c = mix(c, vec3(0.10, 0.032, 0.018), smoothstep(open + 0.09, open, w.x) * (0.55 + 0.45 * smoothstep(-0.05, 0.07, p.y)) * 0.92);
        c = mix(c, vec3(0.085, 0.022, 0.016), flush * 0.72 * step(k, 2.5));
        c = mix(c, vec3(0.05, 0.26, 0.27), 0.35 * smoothstep(0.02, 0.1, p.y) * step(k, 2.5));
        if (k > 0.5 && k < 1.5) c = mix(vec3(0.16, 0.085, 0.065), vec3(0.34, 0.38, 0.33), 0.25 + 0.6 * vSq.z);
        if (k > 2.5 && k < 3.5) { float d = 1.0 - vSq.y; c = d < 0.2 ? vec3(0.015) : d < 0.62 ? vec3(0.42, 0.47, 0.36) : vec3(0.22, 0.17, 0.11); }
        diffuseColor.rgb = c;
      }`,
      fragNormal: 'if (vSq.x > 0.5 && vSq.x < 1.5) normal = normalize(vNormal);', // (the fins are thin: no dark side)
      fragEmissive: 'totalEmissiveRadiance += diffuseColor.rgb * vec3(0.05, 0.09, 0.09);',
    });
    this.mesh = new THREE.InstancedMesh(squidGeo(), mat, n);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.mesh.frustumCulled = false; this.mesh.visible = false;
    this.n = n;
    parent.add(this.mesh);
    // round each one in the river a slim ring of light, lilac like thin ink, as wide as its reach: at this pace a squid alone
    // is a speck until she is past it
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    this.halo = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); this.halo.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aH', this.halo); g.instanceCount = n;
    this.u = { uT: { value: 0 } };
    const h = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: this.u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `uniform float uT; attribute vec4 aH; varying vec2 vP; varying float vA, vW;
        void main(){ vec4 mv = viewMatrix * vec4(aH.xyz, 1.0); float d = -mv.z, R = ${(T.squidTake * 0.8).toFixed(2)} * (0.4 + 0.6 * aH.w) * (1.0 + 0.04 * sin(uT * 3.0 + aH.x)); vP = position.xy * 1.15; mv.xy += position.xy * 1.15 * R;
          vW = (0.022 + d * 0.0016) / R; vA = aH.w * smoothstep(2.5, 7.0, d) * smoothstep(80.0, 45.0, d); gl_Position = projectionMatrix * mv; if (aH.w < 0.01) gl_Position = vec4(0.0, 0.0, 2.0, 1.0); }`,
      fragmentShader: `uniform float uT; varying vec2 vP; varying float vA, vW;
        void main(){ float d = length(vP), e = abs(d - 1.0), a = atan(vP.y, vP.x), run = 0.62 + 0.38 * sin(a * 2.0 - uT * 2.4);
          float c = smoothstep(vW * 1.6, vW * 0.4, e) * run + smoothstep(0.16, 0.0, e) * 0.13 + smoothstep(1.0, 0.2, d) * 0.035;
          c *= vA * 0.95; gl_FragColor = vec4(vec3(0.72, 0.40, 1.0) * c, c); }`,
    }));
    h.frustumCulled = false; h.renderOrder = 6; h.userData.shadowDone = true; this.mesh.add(h);
    for (let i = 0; i < n; i++) this.hide(i);
  }
  ring(i, pos, k) { this.halo.setXYZW(i, pos.x, pos.y, pos.z, k); }
  hide(i) { this.mesh.setMatrixAt(i, _m.makeScale(0, 0, 0)); this.halo.setW(i, 0); }
  put(i, pos, yaw, pitch, roll, size) { this.mesh.setMatrixAt(i, _m.compose(pos, _q.setFromEuler(_e.set(-pitch, yaw, roll)), _s.setScalar(size))); }
  done(dt) { this.u.uT.value += dt; this.mesh.instanceMatrix.needsUpdate = true; this.halo.needsUpdate = true; }
}

// ---------------------------------------------------------------- the ink
const CLOUDS = 4, PUFFS = 15;
export class Ink {
  constructor(parent) {
    const N = CLOUDS * PUFFS, R = mulberry32(21), g = new THREE.InstancedBufferGeometry(), A = new Float32Array(N * 4), B = new Float32Array(N * 2);
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    for (let i = 0; i < N; i++) {
      const y = 1 - (2 * ((i % PUFFS) + 0.5)) / PUFFS, a = i * 2.39996, r = Math.sqrt(1 - y * y), d = 0.45 + 0.55 * R();
      A.set([Math.cos(a) * r * d, y * 0.75 * d, Math.sin(a) * r * d, Math.floor(i / PUFFS)], i * 4); B.set([R(), R()], i * 2);
    }
    g.setAttribute('aA', new THREE.InstancedBufferAttribute(A, 4)); g.setAttribute('aB', new THREE.InstancedBufferAttribute(B, 2)); g.instanceCount = N;
    this.list = Array.from({ length: CLOUDS }, () => ({ pos: new THREE.Vector3(), age: 99, by: -1, hit: false }));
    this.u = { uC: { value: Array.from({ length: CLOUDS }, () => new THREE.Vector4(0, -999, 0, 99)) } };
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: this.u, transparent: true, depthWrite: false,
      vertexShader: /* glsl */ `
        uniform vec4 uC[${CLOUDS}]; attribute vec4 aA; attribute vec2 aB; varying vec2 vP; varying float vA, vS;
        void main(){
          vec4 c = uC[int(aA.w + 0.5)]; float t = c.w;
          float grow = 1.0 - exp(-t * 3.4), R = ${(T.inkWide * 0.72).toFixed(2)} * grow + t * 0.08;
          vec4 mv = viewMatrix * vec4(c.xyz + aA.xyz * R + vec3(0.0, 0.05 * t, 0.0), 1.0);
          float size = (0.5 + 1.55 * grow) * (0.6 + 0.8 * aB.x) + t * 0.08, an = aB.y * 6.283 + t * (aB.x - 0.5) * 0.7;
          vP = position.xy; vS = aB.x * 20.0 + aA.w * 7.0;
          mv.xy += mat2(cos(an), sin(an), -sin(an), cos(an)) * position.xy * size;
          vA = smoothstep(0.0, 0.08, t) * smoothstep(${(T.inkFor + 0.5).toFixed(2)}, ${(T.inkFor - 1.4).toFixed(2)}, t) * smoothstep(0.6, 2.2, -mv.z);
          if (t > ${(T.inkFor + 0.6).toFixed(2)}) mv = vec4(0.0, 0.0, 5.0, 1.0);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        varying vec2 vP; varying float vA, vS;
        float h(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
        float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
        void main(){
          float d = length(vP); if (d > 1.0) discard;
          // (billows: the noise is folded over by a slower one, and every puff is gone before its edge)
          vec2 q = vP + 0.55 * (vec2(n(vP * 1.3 + vS), n(vP * 1.3 - vS)) - 0.5);
          float w = n(q * 1.9 + vS) * 0.65 + n(q * 4.0 + vS * 1.7) * 0.35;
          float soft = 1.0 - smoothstep(0.1, 1.0, d), a = smoothstep(0.12, 0.75, soft * (0.45 + 1.1 * w)) * vA * 0.8;
          gl_FragColor = vec4(mix(vec3(0.085, 0.055, 0.10), vec3(0.012, 0.010, 0.022), smoothstep(0.1, 0.6, a)), a);
        }`,
    }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 7; this.mesh.visible = false; this.mesh.userData.shadowDone = true;
    parent.add(this.mesh);
  }
  clear() { for (const c of this.list) { c.age = 99; c.by = -1; c.hit = false; } this.sync(); }
  let(pos, by) { let c = this.list[0]; for (const x of this.list) if (x.age > c.age) c = x; c.pos.copy(pos); c.age = 0; c.by = by; c.hit = false; return c; }
  update(dt) { for (const c of this.list) if (c.age < 90) c.age += dt; this.sync(); }
  sync() { let any = false; this.list.forEach((c, i) => { if (c.age < T.inkFor + 0.6) any = true; this.u.uC.value[i].set(c.pos.x, c.pos.y, c.pos.z, c.age); }); this.mesh.visible = any; }
}

// ---------------------------------------------------------------- the pale turtle
// Her own best run, or the pace to beat: the shape of a turtle in light, swimming as she does
export class Ghost {
  constructor(scene, species) {
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uK: { value: 0 }, uC: { value: new THREE.Vector4(0.62, 0.90, 0.94, 1) } }, transparent: true, depthWrite: false,
      vertexShader: 'varying vec3 vN, vE; varying float vD; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vN = mat3(modelMatrix) * normal; vE = cameraPosition - w.xyz; vD = length(vE); gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `uniform float uK; uniform vec4 uC; varying vec3 vN, vE; varying float vD;
        void main(){ vec3 n = normalize(vN), e = normalize(vE); float f = 1.0 - abs(dot(n, e)); float a = (0.26 + 0.55 * f * f + 0.16 * max(n.y, 0.0)) * uK * smoothstep(1.5, 4.5, vD) * smoothstep(110.0, 50.0, vD); gl_FragColor = vec4(mix(uC.rgb, vec3(1.0), (0.35 + 0.65 * f) * uC.w), a); }`, // (white over the water, not added to it: light on bright water is nothing at all)
    });
    this.model = new TurtleModel(species);
    this.pos = new THREE.Vector3(); this.k = 0; this.stroke = 0;
    this.model.group.visible = false; this.dress(species);
    scene.add(this.model.group);
  }
  dress(species) {
    const m = this.model;
    if (m.species !== species) m.setSpecies(species);
    m.setMaturity(1);
    m.group.traverse((o) => { if (o.isMesh) { o.material = this.mat; o.renderOrder = 6; o.userData.shadowDone = true; o.castShadow = o.receiveShadow = false; o.layers.set(2); o.userData.layerDone = true; } });
    m.eyeL.visible = m.eyeR.visible = false;
  }
  // (glass of her own color, for a real turtle that has to be seen through: plain white she could be anybody)
  glass(hex) { if (hex === this.hex) return; this.hex = hex; const c = _c.set(hex || '#000'); if (hex) this.mat.uniforms.uC.value.set(c.r, c.g, c.b, 0.3); else this.mat.uniforms.uC.value.set(0.62, 0.90, 0.94, 1); }
  show(k) { this.k = k; this.mat.uniforms.uK.value = k; this.model.group.visible = k > 0.01; }
  put(dt, pos, yaw, pitch, roll, size) {
    this.pos.copy(pos); this.stroke += dt * 0.95;
    const g = this.model.group; g.position.copy(pos); g.rotation.set(-pitch, yaw, roll, 'YXZ'); g.scale.setScalar(size);
    this.model.animate(dt, { mode: 'swim', phase: this.stroke % 1, amp: 1, glide: 0, turn: clamp(-roll, -1, 1), headYaw: 0, headPitch: 0 });
  }
}

// ---------------------------------------------------------------- the ring that fills in a wake
export class WakeRing {
  constructor() {
    if (!document.getElementById('race-css')) {
      const st = document.createElement('style'); st.id = 'race-css';
      st.textContent = `.race-ring { position: absolute; left: 0; top: 0; width: 0; height: 0; opacity: 0; transition: opacity 0.18s; pointer-events: none; will-change: transform; }
        .race-ring svg { position: absolute; left: -76px; top: -76px; width: 152px; height: 152px; transform: rotate(-90deg); overflow: visible; }
        .race-ring circle { fill: none; stroke-linecap: round; }
        .race-ring .bk { stroke: rgba(255,255,255,0.2); stroke-width: 3; }
        .race-ring .fr { stroke: #dff8ff; stroke-width: 5; filter: drop-shadow(0 0 5px rgba(140,235,255,0.75)); }
        .race-ring.full .fr { stroke: #ffd98a; stroke-width: 6; filter: drop-shadow(0 0 9px rgba(255,200,110,0.95)); }
        .race-ring.full svg { animation: race-ring 0.7s ease-in-out infinite alternate; }
        @keyframes race-ring { from { scale: 1; } to { scale: 1.07; } }`;
      document.head.appendChild(st);
    }
    this.el = document.createElement('div'); this.el.className = 'race-ring';
    this.el.innerHTML = '<svg viewBox="0 0 152 152"><circle class="bk" cx="76" cy="76" r="68"/><circle class="fr" cx="76" cy="76" r="68" pathLength="100" stroke-dasharray="0 100"/></svg>';
    (document.getElementById('hud') || document.body).appendChild(this.el);
    this.fr = this.el.querySelector('.fr'); this.was = -1; this.on = false;
  }
  // k: how full; on: show it; at: her place in the water
  draw(k, on, at, cam) {
    if (on !== this.on) { this.on = on; this.el.style.opacity = on ? 1 : 0; }
    if (!on) return;
    _p.copy(at).project(cam);
    this.el.style.transform = `translate(${((_p.x + 1) / 2) * innerWidth}px, ${((1 - _p.y) / 2) * innerHeight}px)`;
    const v = Math.round(k * 100);
    if (v !== this.was) { this.was = v; this.fr.setAttribute('stroke-dasharray', `${v} 100`); this.fr.style.opacity = v > 1 ? 1 : 0; this.el.classList.toggle('full', v >= 100); }
  }
  hide() { this.on = false; this.el.style.opacity = 0; }
}
