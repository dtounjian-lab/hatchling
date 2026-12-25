// Glowing water: a night when the sea is full of the small lives that flash when they are touched (dinoflagellates, the sea sparkle).
// Whatever moves draws a line of cold light, and a line stays about twenty seconds: long enough to write one word to somebody.
//
// Two things are drawn, both written as rings, a few entries a frame, with everything that ages left to the shader:
//   the lines    ribbons that face the lens. A lane each for the two flipper tips and the wake of both turtles, for three dolphins and
//                for the hatchlings who tag along. A picture of floats holds the points (where, when, how wide, how bright)
//   the sparks   single cells: off her flippers and the rim of her shell, off a dash, off a fish that darts, and rings on the surface
import * as THREE from 'three';
import { U, GLSL_NOISE } from '../core/shared.js';
import { clamp, lerp, smoothstep } from '../core/util.js';
import { surfaceHeight } from '../world/water.js';
import { LAYER } from '../core/scenepass.js';

const N = 448, LANES = 12, SPARKS = 2600;
const STAY = 21; // seconds a line can be seen
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _f = new THREE.Vector3(), _s = new THREE.Vector3();
const R = Math.random;

// what the water between it and the lens takes from a light, and the slow swell that carries everything that hangs in it
const COMMON = /* glsl */ `
uniform float uTime, uK, uWaterSide; uniform vec4 uFogExt;
vec3 glowThrough(float d){ return uFogExt.w > 0.5 ? exp(-uFogExt.rgb * d * 0.8) : vec3(1.0); }
vec3 glowDrift(vec3 p, float age){
  float t = uTime * 0.16; vec3 q = p * 0.31;
  vec3 d = vec3(sin(q.y * 1.3 + q.z + t) + 0.5 * sin(q.z * 2.7 - t * 1.4), 0.8 * sin(q.x + q.z * 1.2 + t * 1.2) + 0.4 * sin(q.x * 2.9 + t), sin(q.x * 1.1 - q.y + t * 0.9) + 0.5 * sin(q.y * 2.3 + t * 1.7));
  return d * 0.17 * (1.0 - exp(-age * 0.16));
}`;

export class Glow {
  constructor(game) {
    this.game = game;
    this.on = false; this.k = 0; this.want = 0;
    // ---- the lines
    const d = (this.data = new Float32Array(N * LANES * 2 * 4));
    for (let i = 0; i < N * LANES * 2; i++) d[i * 4 + 3] = -1e3;
    const tex = (this.tex = new THREE.DataTexture(d, N, LANES * 2, THREE.RGBAFormat, THREE.FloatType));
    tex.needsUpdate = true;
    this.lanes = Array.from({ length: LANES }, () => ({ i: 0, s: 0, seg: 1, last: new THREE.Vector3(), head: new THREE.Vector3(), open: false, w: 0.2, b: 0 }));
    const g = new THREE.InstancedBufferGeometry(), I = new Float32Array(N * LANES);
    for (let i = 0; i < I.length; i++) I[i] = i;
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, -1, 0, 1, -1, 0, 0, 1, 0, 1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 2, 1, 3]);
    g.setAttribute('aI', new THREE.InstancedBufferAttribute(I, 1));
    g.instanceCount = N * LANES;
    this.lineMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
      uniforms: { uTime: U.uTime, uFogExt: U.uFogExt, uK: { value: 0 }, uT: { value: tex }, uPx: { value: 0.001 }, uWaterSide: U.uWaterSide, uTint: (this.tint = { value: new THREE.Vector3(1, 1, 1) }) },
      vertexShader: /* glsl */ `
        attribute float aI; uniform highp sampler2D uT; uniform float uPx;
        varying float vUp; varying vec3 vL; varying vec4 vS; varying vec3 vTr; varying float vPx; varying float vT;
        ${COMMON}
        void main(){
          int k = int(aI + 0.5), i = k % ${N}, l = (k / ${N}) * 2;
          vec4 a = texelFetch(uT, ivec2(i, l), 0), a2 = texelFetch(uT, ivec2(i, l + 1), 0);
          int j = (i + 1) % ${N};
          vec4 b = texelFetch(uT, ivec2(j, l), 0), b2 = texelFetch(uT, ivec2(j, l + 1), 0);
          float age = uTime - mix(a.w, b.w, position.x);
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vL = vec3(0.0); vS = vec4(0.0); vTr = vec3(0.0); vPx = 0.0; vT = 1.0 - exp(-age * 1.6); vUp = 0.0;
          if (a2.w < 0.5 || a2.w != b2.w || uTime - a.w > ${STAY.toFixed(1)} || b2.z < a2.z) return;
          int h = (i + ${N} - 1) % ${N}, m = (i + 2) % ${N};
          vec4 p = texelFetch(uT, ivec2(h, l), 0), p2 = texelFetch(uT, ivec2(h, l + 1), 0), q = texelFetch(uT, ivec2(m, l), 0), q2 = texelFetch(uT, ivec2(m, l + 1), 0);
          if (p2.w != a2.w || p2.z > a2.z) p = a; if (q2.w != a2.w || q2.z < b2.z) q = b;
          vec3 A = a.xyz + glowDrift(a.xyz, uTime - a.w), B = b.xyz + glowDrift(b.xyz, uTime - b.w);
          vec3 at = mix(A, B, position.x), tn = normalize((position.x < 0.5 ? b.xyz - p.xyz : q.xyz - a.xyz) + 1e-5);
          vec3 to = cameraPosition - at; float dist = length(to); to /= dist;
          vec3 side = cross(tn, to); float sl = length(side); side /= max(sl, 0.02);
          float w = mix(a2.x, b2.x, position.x) * (0.55 + 1.05 * (1.0 - exp(-age * 0.3)));
          // (from the air a line is seen twice: once by way of the water, broken up by the ripples, and once as the soft light that
          // comes up through it, which no ripple can break: wider the deeper it is, and dimmer)
          float up = step(0.5, uWaterSide), deep = max(-at.y, 0.0); vUp = up * exp(-deep * 0.42);
          // (so wide a band folds over itself where a line turns short: it goes out there, and softly at both its ends)
          vec3 c0 = position.x < 0.5 ? a.xyz - p.xyz : b.xyz - a.xyz, c1 = position.x < 0.5 ? b.xyz - a.xyz : q.xyz - b.xyz;
          vUp *= smoothstep(0.55, 0.97, dot(c0, c1) / max(length(c0) * length(c1), 1e-5));
          w = mix(w, w * 1.15 + 0.05 + deep * 0.07, up); at.y *= 1.0 - 0.25 * up;
          // (far off it is never thinner than a pixel or so, and dimmer for it)
          float px = w / (dist * uPx), wide = max(px, 1.6); vPx = px;
          at += side * position.y * (w * wide / px);
          vL = vec3(mix(a2.z, b2.z, position.x), position.y, w);
          float near = smoothstep(1.0, 5.5, dist) * mix(1.0, smoothstep(3.0, 13.0, dist), up);
          vS = vec4(age, mix(a2.y, b2.y, position.x) * pow(px / wide, 0.75) * near * uK, a2.w + float(l) * 3.7, sl);
          vTr = glowThrough(dist);
          gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0);
          // (that light lies on the water: what stands above the water hides it, the water itself does not)
          if (up > 0.5) { vec3 e = cameraPosition - at; vec4 on = projectionMatrix * viewMatrix * vec4(at + e * clamp((0.3 - at.y) / max(e.y, 0.05), 0.0, 0.92), 1.0); gl_Position.z = on.z / on.w * gl_Position.w; }
        }`,
      fragmentShader: /* glsl */ `
        varying float vUp; varying vec3 vL; varying vec4 vS; varying vec3 vTr; varying float vPx; varying float vT; uniform vec3 uTint;
        ${COMMON} ${GLSL_NOISE}
        void main(){
          float age = vS.x, u = vL.y, s = vL.x, seed = vS.z, old = 1.0 - exp(-age * 0.2);
          if (uWaterSide > 0.5) {
            float q = 1.0 - u * u, m = (0.35 + 0.9 * vnoise(vec2(s * 1.1, u * vL.z * 1.1 + seed + age * 0.4))) * (0.45 + 1.1 * vnoise(vec2(s, u * vL.z) * 4.6 + vec2(-age * 0.6, seed)));
            float v = vS.y * exp(-age * 0.07) * (1.0 - smoothstep(${(STAY * 0.62).toFixed(1)}, ${(STAY - 0.8).toFixed(1)}, age)) * (1.0 + 1.2 * exp(-age * 2.0));
            gl_FragColor = vec4(mix(vec3(0.0, 0.11, 0.42), vec3(0.02, 0.58, 0.95), clamp(q * m, 0.0, 1.0)) * (0.55 + 1.5 * vnoise(vec2(s, u * vL.z) * 13.0 + seed) * vnoise(vec2(s, u * vL.z) * 5.0 - age * 0.3)) * exp(-u * u * 2.6) * q * m * v * vUp * 0.065 * uTint, 1.0); return;
          }
          // two threads that wind about one another, the way the water behind a wing does, and a haze of light between them
          float fray = 0.08 + 0.36 * old, tw = s * 0.8 + seed;
          float a = sin(tw) * 0.25 + (vnoise(vec2(s * 1.4, seed)) - 0.5) * fray * 2.0, b = sin(tw * 1.41 + 2.0) * 0.2 + (vnoise(vec2(s * 1.1 + 40.0, seed)) - 0.5) * fray * 2.0;
          float thin = mix(46.0, 15.0, old), edge = 1.0 - u * u; edge *= edge;
          float line = (exp(-(u - a) * (u - a) * thin) + 0.5 * exp(-(u - b) * (u - b) * thin)) * edge, haze = exp(-u * u * 3.2) * edge;
          // it is made of single lives: grains that shimmer, thinning out with age (seen from far off they run together)
          vec2 w = vec2(s, u * vL.z); float close = smoothstep(8.0, 24.0, vPx), t = age * 0.7;
          float grain = pow(vnoise(w * 37.0 + vec2(t, seed)) * vnoise(w * 15.0 - vec2(seed, t * 0.6)), 1.5) * 5.2;
          grain = mix(0.8, grain, close * (0.55 + 0.4 * old));
          float cl = 0.35 + 1.3 * vnoise(vec2(s * 2.1, u * 1.3 + seed)) * (0.5 + vnoise(vec2(s * 0.45, seed + 9.0)));
          float L = (line * 0.52 + haze * 0.24 * vT) * grain * mix(1.0, cl, 0.4 + 0.5 * old);
          // and the ones that flash, once or twice, and are dark again
          vec2 q = w / 0.05, id = floor(q), f = fract(q) - 0.5; float r = hash12(id + seed * 7.3), r2 = hash12(id + 31.7 + seed);
          f -= (vec2(r2, fract(r * 57.0)) - 0.5) * 0.55;
          float when = fract(r * 13.7 + age * (0.14 + 0.2 * r2)), flash = exp(-when * 8.0) * smoothstep(0.0, 0.03, when);
          float D = clamp(line + haze * 0.45, 0.0, 1.0), sparks = mix(0.0, smoothstep(0.36, 0.0, length(f)) * step(1.0 - 0.6 * D, r) * flash * 2.6, close);
          // it leaps up where she passes, settles, and takes its time to go
          float lead = 1.0 + 1.9 * exp(-age * 3.0), stay = exp(-age * 0.07) * (1.0 - smoothstep(${(STAY * 0.62).toFixed(1)}, ${(STAY - 0.8).toFixed(1)}, age));
          float e = vS.y * stay * lead * (0.30 + 0.70 * vS.w), hot = clamp(L * 1.3, 0.0, 1.0);
          vec3 col = mix(vec3(0.0, 0.075, 0.42), mix(vec3(0.015, 0.40, 0.95), vec3(0.16, 0.86, 1.0), hot * hot), hot) * L * 1.35 + vec3(0.45, 0.92, 1.0) * sparks * 0.75;
          gl_FragColor = vec4(col * uTint * e * vTr, 1.0);
        }`,
    });
    this.lines = new THREE.Mesh(g, this.lineMat);
    // ---- the sparks
    const p = new THREE.BufferGeometry(), at = (n, c) => new THREE.BufferAttribute(new Float32Array(n * c), c).setUsage(THREE.DynamicDrawUsage);
    this.sp = at(SPARKS, 3); this.sv = at(SPARKS, 4); this.st = at(SPARKS, 4);
    for (let i = 0; i < SPARKS; i++) this.st.array[i * 4] = -1e3;
    p.setAttribute('position', this.sp); p.setAttribute('aV', this.sv); p.setAttribute('aT', this.st); this.cur = 0; this.from = -1; this.wrote = 0;
    this.dotMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
      uniforms: { uTime: U.uTime, uFogExt: U.uFogExt, uK: { value: 0 }, uH: { value: 500 }, uTint: this.tint, uWaterSide: U.uWaterSide },
      vertexShader: /* glsl */ `
        attribute vec4 aV; attribute vec4 aT; uniform float uH; uniform vec3 uTint; varying vec4 vC;
        ${COMMON}
        void main(){
          float age = uTime - aT.x, x = age / aT.y;
          vC = vec4(0.0); gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 1.0;
          if (x < 0.0 || x > 1.0) return;
          // (thrown, and stopped by the water; drops in the air fall back instead: aV.w is how hard)
          float air = step(0.5, aV.w); vec3 p = position + aV.xyz * mix((1.0 - exp(-age * 3.0)) / 3.0, age, air); p.y -= 0.5 * aV.w * age * age;
          p += glowDrift(p, age) * (1.0 - air);
          vec4 mv = viewMatrix * vec4(p, 1.0); float d = -mv.z; if (d < 0.2) return;
          float size = aT.z * uH / d, s = clamp(size, 1.5, 26.0), rnd = fract(aT.w * 7.13);
          float on = smoothstep(0.0, 0.05, x) * pow(1.0 - x, 1.6), tw = 0.72 + 0.28 * sin(uTime * (9.0 + 14.0 * rnd) + rnd * 60.0);
          float e = on * tw * min(1.0, size * size / (s * s) + 0.12) * smoothstep(0.35, 1.8, d) * fract(aT.w) * 2.0 * uK;
          vC = vec4(mix(vec3(0.03, 0.38, 0.95), vec3(0.42, 0.95, 1.0), 0.25 + 0.75 * rnd) * uTint * glowThrough(length(p - cameraPosition)) * e, 1.0);
          gl_PointSize = s * 1.6; gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        varying vec4 vC;
        void main(){ float d = length(gl_PointCoord - 0.5) * 2.0; if (d > 1.0) discard; float c = exp(-d * d * 9.0) + 0.16 * (1.0 - d) * (1.0 - d); gl_FragColor = vec4(vC.rgb * c, 1.0); }`,
    });
    this.dots = new THREE.Points(p, this.dotMat);
    for (const o of [this.lines, this.dots]) { o.frustumCulled = false; o.visible = false; o.renderOrder = 10; o.userData.shadowDone = true; game.scene.add(o); }
    this.lines.userData.layerDone = true; this.lines.layers.set(LAYER.OVERLAY);
    this.who = [0, 1].map((k) => ({ lane: k * 3, was: [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], fresh: true, b: [0, 0, 0], dash: 0, mode: '', q: 0, up: 0 }));
    this.fish = new Map(); this.ambT = 0; this.wakes = [];
    this.tip = null;
  }

  // the furthest point of a front flipper and a few along its edge, in its own space (the same shape for both turtles)
  shape(model) {
    const p = model.ffR.geometry.attributes.position; let best = 0, k = 0;
    for (let i = 0; i < p.count; i++) { const d = p.getX(i) ** 2 + p.getZ(i) ** 2; if (d > best) { best = d; k = i; } }
    this.tip = new THREE.Vector3(p.getX(k), p.getY(k), p.getZ(k)); this.edge = [];
    for (let i = 0; i < p.count; i += Math.max(1, Math.floor(p.count / 160))) if (Math.hypot(p.getX(i), p.getZ(i)) > Math.sqrt(best) * 0.35) this.edge.push(new THREE.Vector3(p.getX(i), p.getY(i), p.getZ(i)));
  }

  start(fast = false) { this.on = true; this.want = 1; if (fast) this.k = 1; this.clear(); this.lines.visible = this.dots.visible = true; }
  stop() { this.on = false; this.want = 0; this.k = 0; this.lines.visible = this.dots.visible = false; const w = this.game.water; if (w && this.bio) { w.uniforms.uBio.value = 0; this.bio = false; } }
  clear() {
    for (let l = 0; l < LANES; l++) { const L = this.lanes[l]; L.open = false; for (let i = 0; i < N; i++) this.data[((l * 2 + 1) * N + i) * 4 + 3] = 0; }
    this.tex.clearUpdateRanges(); this.tex.needsUpdate = true; for (const w of this.who) w.fresh = true;
  }

  // ---------------------------------------------------------------- writing
  put(l, i, p, t, w, b, s, seg) {
    const o = (l * 2 * N + i) * 4, q = ((l * 2 + 1) * N + i) * 4, d = this.data;
    d[o] = p.x; d[o + 1] = p.y; d[o + 2] = p.z; d[o + 3] = t; d[q] = w; d[q + 1] = b; d[q + 2] = s; d[q + 3] = seg;
    this.tex.addUpdateRange(o, 4); this.tex.addUpdateRange(q, 4); this.tex.needsUpdate = true;
  }
  // the end of lane l is at p now, this wide and this bright. (b = 0: the line is let go of there)
  draw(l, p, w, b) {
    const L = this.lanes[l], t = this.game.time;
    if (b < 0.02) { if (L.open) { L.open = false; this.put(l, L.i, L.head, t, L.w, 0, L.s + 0.002, L.seg); } return; }
    const far = L.open ? L.last.distanceTo(p) : 0;
    if (L.open && far > 6) L.open = false; // (she was put somewhere else)
    if (!L.open) {
      // (a new line: its first two points in one place. Segment numbers never repeat within a turn of the ring)
      L.open = true; L.seg = (L.seg % 900) + 1; L.i = (L.i + 1) % N; L.s = 0; L.last.copy(p); L.head.copy(p); this.put(l, L.i, p, t, w, 0, 0, L.seg);
      L.i = (L.i + 1) % N; this.put(l, L.i, p, t, w, b, 0.001, L.seg); return;
    }
    L.head.copy(p);
    // the last point goes along with the flipper; once it is far enough from the one before, it stays and a new one begins
    const s = L.s + far; L.w = w;
    this.put(l, L.i, p, t, w, b, s, L.seg);
    if (far > clamp(0.2 + this.pace * 0.012, 0.2, 0.42)) { L.last.copy(p); L.s = s; L.i = (L.i + 1) % N; this.put(l, L.i, p, t, w, b, s + 0.001, L.seg); }
  }
  spark(p, vx, vy, vz, life, size, bright, g = 0) {
    const i = this.cur, a = this.sp.array, v = this.sv.array, t = this.st.array; this.cur = (i + 1) % SPARKS; this.wrote++;
    a[i * 3] = p.x; a[i * 3 + 1] = p.y; a[i * 3 + 2] = p.z; v[i * 4] = vx; v[i * 4 + 1] = vy; v[i * 4 + 2] = vz; v[i * 4 + 3] = g;
    t[i * 4] = this.game.time; t[i * 4 + 1] = life; t[i * 4 + 2] = size; t[i * 4 + 3] = Math.floor(R() * 60) + clamp(bright, 0.02, 0.98);
  }
  send() {
    if (!this.wrote) return;
    const n = Math.min(this.wrote, SPARKS), a = (this.cur - n + SPARKS) % SPARKS; this.wrote = 0;
    for (const b of [this.sp, this.sv, this.st]) {
      const c = b.itemSize; b.clearUpdateRanges();
      if (a + n <= SPARKS) b.addUpdateRange(a * c, n * c); else { b.addUpdateRange(a * c, (SPARKS - a) * c); b.addUpdateRange(0, (a + n - SPARKS) * c); }
      b.needsUpdate = true;
    }
  }

  // ---------------------------------------------------------------- who moves
  turtle(P, k, dt) {
    const W = this.who[k], G = this.game;
    if (!P || !P.visible || !P.model || (P.mode !== 'swim' && P.mode !== 'air')) { for (let j = 0; j < 3; j++) this.draw(W.lane + j, _a, 0, 0); W.fresh = true; return; }
    if (!this.tip) this.shape(P.model);
    const M = P.model, size = P.size, v = P.vel.length(), t = G.time, sy = surfaceHeight(P.pos.x, P.pos.z, t), air = P.mode === 'air', dash = P.remote ? smoothstep(P.maxSpeed * 1.12, P.maxSpeed * 1.5, v) : P.dashT > 0 ? 1 : 0;
    this.pace = v;
    P.forward(_f);
    // a dash: everything around her goes up at once
    if (dash > 0.5 && W.dash <= 0.5) for (let i = 0; i < 90; i++) { const e = this.edge[(R() * this.edge.length) | 0]; _a.copy(e).applyMatrix4((i & 1 ? M.ffR : M.ffL).matrixWorld); if (i % 3 === 0) _a.copy(P.pos).addScaledVector(_f, (R() - 0.5) * size); _b.copy(_a).sub(P.pos).normalize(); const s = 0.6 + 2.4 * R(); if (_a.y < sy) this.spark(_a, _b.x * s - _f.x * 1.5, _b.y * s, _b.z * s - _f.z * 1.5, 0.8 + 1.8 * R(), 0.05 + 0.05 * R(), 0.6 + 0.4 * R()); }
    W.dash = dash;
    // in through the surface, or out of it: the splash is made of light
    if (W.mode && W.mode !== P.mode) for (let i = 0; i < 150; i++) { const an = R() * 6.283, r = size * (0.2 + 0.5 * R()), up = 2 + R() * (2.5 + v * 0.5); _a.set(P.pos.x + Math.cos(an) * r, sy + 0.05, P.pos.z + Math.sin(an) * r); this.spark(_a, Math.cos(an) * (0.5 + 2.4 * R()) + P.vel.x * 0.15, up, Math.sin(an) * (0.5 + 2.4 * R()) + P.vel.z * 0.15, 0.7 + 0.7 * R(), 0.05 + 0.04 * R(), 0.45 + 0.5 * R(), 13); }
    W.mode = P.mode;
    // the lines: the tips of her front flippers, and what her shell leaves behind it
    const pts = [_a.copy(this.tip).applyMatrix4(M.ffR.matrixWorld), _b.copy(this.tip).applyMatrix4(M.ffL.matrixWorld), _c.copy(P.pos).addScaledVector(_f, -size * 0.52)];
    for (let j = 0; j < 3; j++) {
      const p = pts[j], was = W.was[j], sp = W.fresh ? 0 : p.distanceTo(was) / Math.max(dt, 1e-3); was.copy(p);
      const ys = surfaceHeight(p.x, p.z, t) - 0.06, wet = !air && p.y < ys + 0.35 ? 1 : 0; p.y = Math.min(p.y, ys, -0.2);
      const stir = smoothstep(1.0, 4.6, j < 2 ? sp : v) * wet;
      // (a line swells and dies away, it does not begin or end with a cut)
      const b = (W.b[j] += ((j < 2 ? stir * (0.95 + 1.4 * dash) : stir * (0.30 + 0.75 * dash)) - W.b[j]) * Math.min(1, dt * 9)); this.draw(W.lane + j, p, size * (j < 2 ? 0.085 + 0.05 * dash : 0.23 + 0.16 * dash), b);
    }
    W.fresh = false;
    // the cells that go off against her: along the flippers, round the rim of the shell, at her head. The faster the more, and none at rest
    W.q += dt * smoothstep(0.8, 6, v) * (150 + 80 * dash) * (air ? 0 : 1);
    while (W.q > 1) {
      W.q--; const r = R();
      if (r < 0.62) _a.copy(this.edge[(R() * this.edge.length) | 0]).applyMatrix4((R() < 0.5 ? M.ffR : M.ffL).matrixWorld);
      else { const an = R() * 6.283, sx = Math.cos(an) * size * 0.36, sz = Math.sin(an) * size * 0.46, cy = Math.cos(P.yaw), sn = Math.sin(P.yaw); _a.set(P.pos.x + sx * cy + sz * sn, P.pos.y + (R() - 0.35) * size * 0.16 + sz / size * P.forward(_s).y * size, P.pos.z - sx * sn + sz * cy); }
      if (_a.y > surfaceHeight(_a.x, _a.z, t)) continue;
      this.spark(_a, P.vel.x * 0.3 + (R() - 0.5) * 0.7, P.vel.y * 0.3 + (R() - 0.5) * 0.7, P.vel.z * 0.3 + (R() - 0.5) * 0.7, 0.3 + 1.5 * R() * R(), 0.03 + 0.04 * R(), 0.4 + 0.58 * R());
    }
    // where she breaks the surface: a spreading ring of it on either side
    const top = !air && P.pos.y > sy - size * 0.4;
    W.up += top ? dt * smoothstep(0.6, 5, v) * 190 : 0;
    while (W.up > 1) {
      W.up--; const side = R() < 0.5 ? -1 : 1, along = (R() - 0.35) * size * 0.9, out = size * (0.25 + 0.25 * R()), s = side * (0.5 + 1.6 * R());
      _a.set(P.pos.x - _f.x * along + _f.z * side * out, 0, P.pos.z - _f.z * along - _f.x * side * out); _a.y = surfaceHeight(_a.x, _a.z, t) + 0.015;
      this.spark(_a, _f.z * s + P.vel.x * 0.2, 0, -_f.x * s + P.vel.z * 0.2, 0.7 + 2.4 * R(), 0.045 + 0.06 * R(), 0.45 + 0.52 * R());
    }
  }

  others(dt) {
    const G = this.game, cam = G.camera.position;
    // the dolphins, when they pass
    const D = G.dolphins;
    for (let i = 0; i < 3; i++) {
      const d = D && D.active && D.list[i], l = 6 + i;
      if (!d || d.pos.distanceToSquared(cam) > 90 * 90 || d.pos.y > -0.4) { this.draw(l, _a, 0, 0); this.lanes[l].b = 0; continue; }
      this.pace = d.speed; _a.copy(d.pos).addScaledVector(d.fwd, -2.2 * d.size); const L = this.lanes[l]; L.b += (0.8 * smoothstep(2, 6, d.speed) - L.b) * Math.min(1, dt * 1.6); this.draw(l, _a, 0.42 * d.size, L.b);
      if (R() < dt * 26) { _b.copy(d.pos).addScaledVector(d.fwd, (R() - 0.5) * 4); _b.x += (R() - 0.5) * 0.9; _b.y += (R() - 0.5) * 0.9; _b.z += (R() - 0.5) * 0.9; if (_b.y < 0) this.spark(_b, 0, 0, 0, 0.5 + 1.2 * R(), 0.05, 0.5 * R() + 0.3); }
    }
    // the hatchlings who tag along
    const F = G.today && G.today.followers && G.today.followers.on ? G.today.followers.list : null;
    for (let i = 0; i < 3; i++) {
      const a = F && F[i] && F[i].a, l = 9 + i, w = (this.wakes[i] ||= { p: new THREE.Vector3(), v: 0 });
      if (!a || !a.active || a.pos.y > -0.3) { this.draw(l, _a, 0, 0); continue; }
      const v = a.pos.distanceTo(w.p) / Math.max(dt, 1e-3); w.p.copy(a.pos); w.v = lerp(w.v, Math.min(v, 12), Math.min(1, dt * 6));
      this.pace = w.v; this.draw(l, _a.copy(a.pos), 0.14, 0.11 * smoothstep(1.2, 4, w.v));
    }
    // a fish that darts away leaves a spark or two where it was: a few of them are asked each frame
    const S = G.fish && G.fish.schools;
    if (S && S.length) for (let n = 0; n < 5; n++) {
      const s = S[(R() * S.length) | 0]; if (!s.f || s.asleep || !(s.camDist < 34)) continue;
      const st = s.f.length / s.n, bl = s.bl || 1;
      for (let m = 0; m < Math.min(s.n, 26); m++) { const o = ((R() * s.n) | 0) * st, v = s.f[o + 6]; if (v < 2.6 || v < bl * 2.2 || R() > 0.3) continue; _a.set(s.f[o], s.f[o + 1], s.f[o + 2]); if (_a.y < -0.1) this.spark(_a, 0, 0, 0, 0.3 + 0.9 * R(), 0.03 + 0.012 * Math.min(4, bl), 0.18 + 0.3 * R()); }
    }
    // and now and then one goes off by itself
    this.ambT += dt * 9;
    while (this.ambT > 1) { this.ambT--; const an = R() * 6.283, r = 3 + R() * 16; _a.set(cam.x + Math.cos(an) * r, Math.min(-0.3, cam.y + (R() - 0.6) * 9), cam.z + Math.sin(an) * r); this.spark(_a, 0, 0, 0, 0.25 + 0.6 * R(), 0.026, 0.12 + 0.3 * R() * R()); }
  }

  update(dt) {
    if (!this.on) return;
    const G = this.game, cam = G.camera;
    this.k += clamp(this.want - this.k, -dt / 4, dt / 11); const e = this.k * this.k * (3 - 2 * this.k);
    this.lineMat.uniforms.uK.value = this.dotMat.uniforms.uK.value = e;
    const H = G.renderer.domElement.height, f = Math.tan((cam.fov * Math.PI) / 360); this.lineMat.uniforms.uPx.value = (2 * f) / H; this.dotMat.uniforms.uH.value = H / (2 * f);
    // (over the water the picture is balanced for the light of the night: taken off again here, so that blue stays blue)
    if (G.atmos.underwater) this.tint.value.set(1, 1, 1); else { const w = G.skyfx.wb, k = 2.5; this.tint.value.set(k / Math.max(w.x, 0.2), k / Math.max(w.y, 0.2), k / Math.max(w.z, 0.2)); }
    G.water.uniforms.uBio.value = 0.8 * e; this.bio = true; // (the crests that break have it in them too)
    this.turtle(G.player, 0, dt); this.turtle(G.coop && G.coop.partner, 1, dt); this.others(dt); this.send();
  }

  // how many points of the turtles' lines the lens has before it, near enough to matter (the best second for a print)
  inView() {
    const cam = this.game.camera, t = this.game.time, d = this.data; let n = 0;
    for (let l = 0; l < 6; l++) for (let i = 0; i < N; i += 4) {
      const o = (l * 2 * N + i) * 4, q = ((l * 2 + 1) * N + i) * 4; if (d[q + 3] < 0.5 || d[q + 1] < 0.2 || t - d[o + 3] > 12) continue;
      _a.set(d[o], d[o + 1], d[o + 2]); const far = _a.distanceTo(cam.position); if (far < 4 || far > 26) continue; _a.project(cam); if (_a.z < 1 && Math.abs(_a.x) < 0.8 && Math.abs(_a.y) < 0.8) n += 4;
    }
    return n;
  }
}
