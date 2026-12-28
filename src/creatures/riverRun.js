// The river she leads the school through: where it runs, the push it gives, and what is seen of it. Threads of light that lie along it, six
// places where the sun comes down in a shaft, and in each of them a hoop of bubbles to swim through. Made once with the sea and shown only
// while it is wanted. It runs in a bow from the meeting place out into the open and at its end toward the low sun.
import * as THREE from 'three';
import { U, GLSL_NOISE } from '../core/shared.js';
import { clamp, smoothstep, damp, mulberry32, TAU } from '../core/util.js';

const PTS = [[-84, -13, -948], [-20, -12, -922], [48, -12, -928], [106, -11, -944], [146, -11, -976], [162, -12, -1022]];
export const GATES = 6;
// (each one a little to one side of the last, or higher, or lower: a long lazy weave, never a corner)
const OFF = [[0, 0], [5.5, 1], [-5.5, 2.5], [4, -4], [-3, 3.5], [0, 0.5]];
const FIRST = 52, STEP = 45;
const N = 40; // points of the bow the shaders know

export class RiverRun {
  constructor(scene) {
    const c = (this.curve = new THREE.CatmullRomCurve3(PTS.map((p) => new THREE.Vector3(...p)), false, 'centripetal')); c.arcLengthDivisions = 400;
    this.len = c.getLength(); this.pts = []; this.tan = [];
    for (let i = 0; i < N; i++) { this.pts.push(c.getPointAt(i / (N - 1))); this.tan.push(c.getTangentAt(i / (N - 1))); }
    this.group = new THREE.Group(); this.group.visible = false; scene.add(this.group);
    this.gates = OFF.map(([side, up], i) => { const s = FIRST + i * STEP, u = s / this.len, p = c.getPointAt(u), t = c.getTangentAt(u), r = new THREE.Vector3(-t.z, 0, t.x).normalize(); return { i, s, t, pos: p.addScaledVector(r, side).add(new THREE.Vector3(0, up, 0)), on: 0, want: 0, hit: 0 }; });
    // (sea nettles hang in the straight line between the third and the fourth: whoever sees them goes round)
    this.nettles = c.getPointAt((FIRST + STEP * 2.55) / this.len).add(new THREE.Vector3(0, 0.6, 0));
    this.k = { value: 0 }; this.threads(); this.shafts(); this.hoops();
  }

  // where along it is p, how far from its middle, and which way it runs there
  near(p, out = (this._n ||= { s: 0, d: 0, t: new THREE.Vector3(), c: new THREE.Vector3() })) {
    let bd = 1e18, bi = 0, bu = 0; const A = this.pts;
    for (let i = 0; i < N - 1; i++) { const a = A[i], b = A[i + 1], dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, u = clamp(((p.x - a.x) * dx + (p.y - a.y) * dy + (p.z - a.z) * dz) / (dx * dx + dy * dy + dz * dz), 0, 1), d = (a.x + dx * u - p.x) ** 2 + (a.y + dy * u - p.y) ** 2 + (a.z + dz * u - p.z) ** 2; if (d < bd) { bd = d; bi = i; bu = u; } }
    out.d = Math.sqrt(bd); out.s = ((bi + bu) / (N - 1)) * this.len; out.t.lerpVectors(this.tan[bi], this.tan[bi + 1], bu).normalize(); out.c.lerpVectors(A[bi], A[bi + 1], bu); return out;
  }
  at(s, out) { return this.curve.getPointAt(clamp(s / this.len, 0, 1), out); }

  threads() {
    const g = new THREE.InstancedBufferGeometry(), v = [], ix = [], n = 340, R = mulberry32(77), a = [], b = [];
    for (let i = 0; i <= 5; i++) { v.push(i / 5, -1, 0, i / 5, 1, 0); if (i < 5) ix.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setIndex(ix); g.instanceCount = n;
    for (let i = 0; i < n; i++) { const th = R() * TAU, r = Math.sqrt(R()) * 12.5 + 0.8; a.push(R(), Math.cos(th) * r, Math.sin(th) * r * 0.72, 0.8 + R() * 0.45); b.push(5 + R() * 9, R() * TAU); }
    g.setAttribute('aT', new THREE.InstancedBufferAttribute(new Float32Array(a), 4)); g.setAttribute('aL', new THREE.InstancedBufferAttribute(new Float32Array(b), 2));
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uTime: U.uTime, uDay: U.uDay, uK: this.k, uP: { value: this.pts }, uLen: { value: this.len } },
      vertexShader: `attribute vec4 aT; attribute vec2 aL; uniform vec3 uP[${N}]; uniform float uTime, uK, uLen; varying vec2 vQ; varying float vA; varying float vD;
        vec3 way(float s){ float f = clamp(s / uLen, 0.0, 0.9999) * ${(N - 1).toFixed(1)}; int i = int(f); return mix(uP[i], uP[i + 1], fract(f)); }
        void main(){ float s = fract(aT.x + uTime * 15.0 * aT.w / uLen) * uLen, q = s - aL.x * (1.0 - position.x); vec3 a = way(q), b = way(q + 1.5), t = normalize(b - a), r = normalize(vec3(-t.z, 0.0, t.x));
          float w = q * 0.05 + aL.y; vec3 p = a + r * (aT.y + sin(w) * 0.6) + vec3(0.0, aT.z + cos(w * 1.3) * 0.5, 0.0); p.y = min(p.y, -0.5);
          vec3 e = (viewMatrix * vec4(p, 1.0)).xyz, d = (viewMatrix * vec4(t, 0.0)).xyz, n = cross(d, e); float l = length(n); n = l > 1e-4 ? n / l : vec3(0.0); float D = max(0.1, -e.z), wd = 0.07, m = D * 0.0028; vD = D;
          vA = uK * min(1.0, wd / m) * smoothstep(95.0, 25.0, D) * smoothstep(1.5, 6.0, D) * smoothstep(0.0, 14.0, q) * smoothstep(uLen, uLen - 26.0, s); e += n * position.y * max(wd, m); vQ = position.xy; gl_Position = projectionMatrix * vec4(e, 1.0); }`,
      fragmentShader: 'uniform float uDay; varying vec2 vQ; varying float vA; varying float vD; void main(){ float e = 1.0 - vQ.y * vQ.y, a = e * e * smoothstep(0.0, 0.7, vQ.x) * smoothstep(1.0, 0.6, vQ.x) * vA * 0.42; gl_FragColor = vec4(mix(vec3(0.3, 0.85, 0.95), vec3(0.85, 1.0, 0.95), exp(-vD * 0.05)) * a * (0.2 + 0.8 * uDay), a); }',
    }));
    m.frustumCulled = false; m.renderOrder = 6.2; this.group.add(m);
  }

  shafts() {
    const g = new THREE.InstancedBufferGeometry(), c = new THREE.CylinderGeometry(1, 1, 1, 30, 12, true); g.setAttribute('position', c.attributes.position); g.setAttribute('normal', c.attributes.normal); g.setIndex(c.index); g.instanceCount = GATES;
    g.setAttribute('aAt', new THREE.InstancedBufferAttribute(new Float32Array(this.gates.flatMap((q) => [q.pos.x, q.pos.y, q.pos.z, q.i * 1.7])), 4));
    this.aOn = new THREE.InstancedBufferAttribute(new Float32Array(GATES * 2), 2).setUsage(THREE.DynamicDrawUsage); g.setAttribute('aOn', this.aOn);
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uTime: U.uTime, uDay: U.uDay, uK: this.k, uFogSun: U.uFogSun, uFogExt: U.uFogExt },
      vertexShader: `attribute vec4 aAt; attribute vec2 aOn; uniform vec4 uFogSun; varying vec3 vN; varying vec3 vE; varying vec4 vR; varying vec2 vO;
        void main(){ float h = 0.5 - position.y; vec3 s = normalize(vec3(uFogSun.x, max(uFogSun.y, 0.55), uFogSun.z)); float up = (-0.4 - aAt.y) / s.y; // (h: 0 at the skin of the sea, 1 far below)
          vec3 top = aAt.xyz + s * up, c = top - s * h * (up + 24.0); float R = mix(4.6, 8.2, h); vec3 p = c + vec3(position.x * R, 0.0, position.z * R);
          vec4 e = viewMatrix * vec4(p, 1.0); vE = e.xyz; vN = (viewMatrix * vec4(position.x, 0.0, position.z, 0.0)).xyz; vR = vec4(position.x, h, aAt.w, position.z); vO = aOn; gl_Position = projectionMatrix * e; }`,
      fragmentShader: `uniform float uTime, uDay, uK; uniform vec4 uFogExt; varying vec3 vN; varying vec3 vE; varying vec4 vR; varying vec2 vO; ${GLSL_NOISE}
        void main(){ float d = length(vE), f = abs(dot(normalize(vN), vE / d)); float beam = f * f * f, rays = 0.45 + 0.9 * smoothstep(0.35, 0.75, vnoise(normalize(vR.xw) * 2.6 + vR.z * 9.0 + uTime * vec2(0.13, 0.09))); // (round the beam without a seam, and it comes out of the water's skin softly)
          float a = beam * rays * smoothstep(0.0, 0.26, vR.y + 0.07 * f) * exp(-vR.y * 1.9) * 1.25 * smoothstep(3.0, 15.0, d) * uK * (0.15 + 0.85 * uDay); vec3 w = exp(-uFogExt.rgb * d * 0.75), col = mix(vec3(0.3, 0.62, 0.62) * 0.3, vec3(0.72, 0.95, 0.74) * 0.62, vO.x) + vec3(0.92, 1.0, 0.8) * vO.y;
          gl_FragColor = vec4(col * w * a, a); }`,
    }));
    m.frustumCulled = false; m.renderOrder = 6.1; this.group.add(m);
  }

  hoops() {
    const per = 92, n = per * GATES, g = new THREE.BufferGeometry(), a = [], c = [], t = [], R = mulberry32(5);
    for (const q of this.gates) for (let i = 0; i < per; i++) { a.push((i / per) * TAU + (R() - 0.5) * 0.06, R(), 0.5 + 0.9 * R() ** 2, q.i); c.push(q.pos.x, q.pos.y, q.pos.z); t.push(q.t.x, q.t.y, q.t.z); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(c, 3)); g.setAttribute('aT', new THREE.Float32BufferAttribute(t, 3)); g.setAttribute('aB', new THREE.Float32BufferAttribute(a, 4));
    this.uOn = { value: this.gates.map(() => new THREE.Vector2()) };
    const m = new THREE.Points(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { uTime: U.uTime, uDay: U.uDay, uK: this.k, uOn: this.uOn, uFogExt: U.uFogExt },
      // (a hoop as a dolphin blows one: it turns slowly, breathes, and what is loose of it rises)
      vertexShader: `attribute vec3 aT; attribute vec4 aB; uniform vec2 uOn[${GATES}]; uniform float uTime, uK; uniform vec4 uFogExt; varying vec3 vC; varying float vA;
        void main(){ vec2 on = uOn[int(aB.w + 0.5)]; vec3 r = normalize(vec3(-aT.z, 0.0, aT.x)), u = cross(r, aT); if (u.y < 0.0) u = -u; float a = aB.x + uTime * 0.16, loose = step(0.8, aB.y), life = fract(uTime * 0.22 + aB.y * 7.0), R = 6.1 + 0.16 * sin(uTime * 1.6 + aB.x * 3.0) + (aB.y - 0.5) * 0.45 + on.y * 5.0;
          vec3 p = position + r * cos(a) * R + u * sin(a) * R + aT * sin(aB.x * 5.0 + uTime) * 0.18 + vec3(0.0, loose * life * 2.6, 0.0); vec4 e = viewMatrix * vec4(p, 1.0); float d = max(0.2, -e.z);
          gl_PointSize = clamp(330.0 * aB.z * 0.34 / d, 1.6, 60.0); vA = uK * (0.55 + 0.45 * on.x) * (1.0 - on.y) * (1.0 - loose * life) * smoothstep(150.0, 70.0, d) * smoothstep(0.6, 2.5, d);
          vC = mix(vec3(0.72, 0.95, 1.0), vec3(1.0, 0.88, 0.6), on.x) * (0.75 + 0.6 * on.x) * exp(-uFogExt.rgb * d * 0.6); gl_Position = projectionMatrix * e; }`,
      fragmentShader: `uniform float uDay; varying vec3 vC; varying float vA; void main(){ vec2 c = gl_PointCoord - 0.5; float d = length(c); if (d > 0.5) discard; float ring = smoothstep(0.5, 0.42, d) * (0.3 + 0.7 * smoothstep(0.2, 0.45, d)), hl = smoothstep(0.16, 0.0, length(c - vec2(-0.13, 0.14))), a = (ring * 0.75 + hl) * vA * (0.25 + 0.75 * uDay); gl_FragColor = vec4(vC * a, a * 0.45); }`,
    }));
    m.frustumCulled = false; m.renderOrder = 9.1; this.group.add(m);
  }

  show(on) { this.want = on ? 1 : 0; if (on) { this.group.visible = true; for (const q of this.gates) { q.hit = q.on = q.want = 0; q.gone = false; } } }
  hide() { this.want = 0; this.k.value = 0; this.group.visible = false; }
  // next: the gate that is lit; every one before it has been met
  update(dt, next) {
    if (!this.group.visible) return; this.k.value = damp(this.k.value, this.want, 1.1, dt); if (!this.want && this.k.value < 0.01) { this.hide(); return; }
    for (const q of this.gates) { q.on = damp(q.on, q.i === next ? 1 : 0, 3, dt); if (q.gone) q.hit = Math.min(1, q.hit + dt * 1.5); const a = q.gone ? smoothstep(0, 1, q.hit) : 0; this.uOn.value[q.i].set(q.on, a); this.aOn.setXY(q.i, q.on, q.gone ? Math.max(0, 1 - q.hit) * 0.8 - (1 - Math.max(0, 1 - q.hit)) * 0.0 : 0); }
    this.aOn.needsUpdate = true;
  }
}
