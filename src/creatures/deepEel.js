// The gulper eel (Eurypharynx pelecanoides): a black whip with a light at the tip of its tail and, at the other end, a
// mouth that opens like an umbrella. What it swallows goes on shining inside for a while.
// One skin, one draw call: the whip follows a wave, the hood is one bag of skin blown up by three numbers (uHood).
import * as THREE from 'three';
import { clamp, lerp, smoothstep, mulberry32 } from '../core/util.js';
import { deepMaterial, sheet, join, curve, quiet, GLSL_SOFT, WATER } from './deepKit.js';
import { U } from '../core/shared.js';

const TAIL = 3.4; // the whip behind the head; the hood reaches 1.05 in front of it. The whole is about four and a half long
function geometry(fine) {
  const parts = [], q = fine ? 1 : 0.6, n = (x) => Math.max(4, Math.round(x * q));
  const add = (nu, nv, at, ex, closed = true) => parts.push(sheet(nu, nv, at, { aE: [4, ex] }, closed));
  // the whip, from the tip forward
  const R = curve([[0, 0.012], [0.05, 0.014], [0.3, 0.028], [0.6, 0.066], [0.85, 0.115], [1, 0.128]]);
  add(8, n(64), (u, v) => { const a = -u * 6.2832, r = R(v); return [Math.cos(a) * r * 0.8, Math.sin(a) * r, -TAIL * (1 - v)]; }, (u, v) => [0, u, v, 0]);
  // a low fin all along the back
  add(n(60), 1, (u, v) => { const t = lerp(0.1, 0.94, u), r = R(t); return [0, r * 0.8 + v * 0.07 * Math.sin(Math.PI * u) ** 0.5, -TAIL * (1 - t)]; }, (u, v) => [0, 0.25, lerp(0.1, 0.94, u), v], false);
  // the light: a little lamp with threads round it
  add(8, 6, (u, v) => { const a = -u * 6.2832, r = 0.045 * Math.sin(Math.PI * (0.08 + 0.84 * v)); return [Math.cos(a) * r, Math.sin(a) * r, -TAIL - 0.06 + v * 0.14]; }, (u, v) => [1, u, 0, 0]);
  for (let i = 0; i < 6; i++) { const a = i * 1.05, l = 0.16 + 0.07 * (i % 3); add(3, 4, (u, v) => { const b = -u * 6.2832, r = 0.007 * (1 - v * 0.6); return [Math.cos(a) * 0.09 * v + Math.cos(b) * r, Math.sin(a) * 0.09 * v + Math.sin(b) * r, -TAIL - 0.02 - v * l]; }, (u, v) => [1, u, 0, v]); }
  // the hood: v 0 at the gullet, 1 at the lip; u goes round, 0.25 is the roof
  add(n(36), n(20), (u, v) => [Math.cos(-u * 6.2832) * 0.1, Math.sin(-u * 6.2832) * 0.1, v], (u, v) => [2, -u * 6.2832, v, 0]);
  // two tiny eyes near the tip of the upper jaw
  for (const sd of [-1, 1]) add(6, 4, (u, v) => { const a = -u * 6.2832, r = 0.03 * Math.sin(Math.PI * v); return [sd * 0.05 + Math.cos(a) * r, Math.sin(a) * r, -0.03 * Math.cos(Math.PI * v)]; }, () => [3, sd, 0, 0]);
  return join(parts);
}

const VERT = /* glsl */ `
attribute vec4 aE; varying vec4 vE; varying float vStretch; uniform vec4 uHood; uniform vec4 uWhip; // hood: mouth open, bag full, lunge, spare. whip: phase, how hard, curl of the tail, spare
vec3 whipAt(float z){ // z <= 0
  float t = -z / ${TAIL.toFixed(2)}, a = 0.5 * t * (0.35 + t) * uWhip.y, k = uWhip.z * smoothstep(0.45, 1.0, t);
  return vec3(sin(uWhip.x + z * 2.3) * a, sin(uWhip.x * 0.6 + z * 1.3) * a * 0.45 + k * k * 0.75, z + k * k * 0.55);
}
vec3 hoodAt(float a, float v){
  float c = cos(a), s = sin(a), open = uHood.x, full = uHood.y;
  // shut: a long flat beak with the skin folded away under it
  float fold = 1.0 + 0.16 * sin(a * 9.0) * smoothstep(0.1, 0.4, v) * smoothstep(1.0, 0.7, v) * (1.0 - full);
  vec3 A = vec3(c * mix(0.11, 0.075, v) * fold * (1.0 + 0.5 * sin(3.1416 * v)), s * mix(0.11, 0.035, v) * fold + (s < 0.0 ? -0.07 * sin(3.1416 * v) : 0.03), v * 0.98);
  // open: a bell as wide as it is long, the roof hinged up, the floor dropped
  // (the upper jaw a narrow beak, the skin hung between it and the long thin bows of the lower one)
  float r = 0.11 + 0.8 * pow(sin(1.5708 * min(1.0, v * 1.04)), 0.72), roof = max(s, 0.0), sag = 1.0 + 0.05 * sin(a * 7.0 + 1.0) * v;
  vec3 B = vec3(c * r * mix(1.0, 0.62, roof * roof) * sag, s * r * (s > 0.0 ? 0.86 : 1.24) - 0.1 * v, v * (1.0 + 0.34 * roof * v - 0.1 * max(-s, 0.0)));
  // full and shut again: a balloon with a beak
  float rb = 0.11 + 0.68 * pow(max(0.0, sin(3.1416 * pow(v, 0.82))), 0.62) * (1.0 - 0.1 * v); rb *= 1.0 - smoothstep(0.86, 1.0, v) * 0.75;
  vec3 C = vec3(c * rb, s * rb * (s > 0.0 ? 0.62 : 1.12) , v * 1.06);
  vec3 shut = mix(A, C, full);
  return mix(shut, B, open);
}
vec3 eeP; vec3 eeN;
void eel(vec3 p, vec3 n){
  vE = aE; vStretch = 0.0; eeN = n;
  if (aE.x > 1.5 && aE.x < 2.5) {
    float a = aE.y, v = aE.z; vec3 P = hoodAt(a, v), du = hoodAt(a + 0.05, v) - P, dv = hoodAt(a, min(v + 0.03, 1.0)) - hoodAt(a, max(v - 0.03, 0.0));
    eeN = normalize(cross(du, dv) + 1e-6); if (dot(eeN, vec3(cos(a), sin(a), 0.0)) < 0.0) eeN = -eeN;
    vStretch = clamp(max(uHood.x, uHood.y) * smoothstep(0.05, 0.3, v), 0.0, 1.0);
    eeP = P;
  } else if (aE.x > 2.5) {
    // on the roof of the beak, near its tip
    eeP = hoodAt(1.5708, 0.9) + vec3(aE.y * 0.02, 0.012, -0.02) + p;
  } else {
    float z = min(p.z, 0.0); vec3 c = whipAt(z), d = normalize(whipAt(z + 0.05 * step(z, -0.05)) - whipAt(z - 0.05)); vec3 r = normalize(cross(vec3(0.0, 1.0, 0.0), d)), up = cross(d, r);
    eeP = c + r * p.x + up * p.y + d * (p.z - z); eeN = normalize(r * n.x + up * n.y + d * n.z);
  }
}`;
const EMISSIVE = /* glsl */ `
{
  float ed = softEdge(vWNrm, vWPos, 2.2); vec3 e = vec3(0.0);
  if (vE.x < 0.5) e = vec3(0.04, 0.12, 0.19) * ed * 0.6 + vec3(0.5, 0.06, 0.1) * smoothstep(0.16, 0.0, vE.z) * 0.35;
  else if (vE.x < 1.5) e = mix(vec3(2.4, 0.5, 0.62), vec3(0.9, 0.08, 0.14), vE.w) * uTailLit;
  else if (vE.x < 2.5) {
    // thin as a balloon: what shines inside shows through, and the folds stand out as dark lines
    float rib = smoothstep(0.25, 0.0, abs(fract(vE.y * 2.8648 + 0.07 * sin(vE.z * 9.0)) - 0.5)) ;
    e = vec3(0.03, 0.09, 0.15) * ed * (0.7 + 0.5 * vStretch) + vec3(0.05, 0.012, 0.02) * vStretch * (0.2 + 0.8 * ed);
    vec2 q0 = vec2(cos(vE.y), sin(vE.y)) * (0.4 + vE.z) * 2.6, q1 = q0 + 1.1 * vec2(vnoise(q0 * 1.3 + uTime * 0.3), vnoise(q0.yx * 1.3 + 5.0 - uTime * 0.24)); // (stirred, or one would see the squares it is made of)
    float sp = (vnoise(mat2(0.8, 0.6, -0.6, 0.8) * q1 * 1.9) * 0.6 + vnoise(mat2(0.35, 0.94, -0.94, 0.35) * q1 * 3.7) * 0.4) * vnoise(mat2(0.5, 0.87, -0.87, 0.5) * q1 * 1.1 + 9.0);
    e += vec3(0.1, 0.75, 1.0) * uFed * vStretch * (0.1 + 1.6 * smoothstep(0.22, 0.6, sp)) * smoothstep(0.02, 0.35, vE.z) * smoothstep(1.0, 0.75, vE.z);
    e *= 1.0 - 0.45 * rib;
    if (!gl_FrontFacing) e = e * 0.5 + vec3(0.055, 0.012, 0.014) * vStretch * (0.4 + 0.6 * smoothstep(0.0, 0.8, vE.z)); // (the inside of the mouth)
  } else e = vec3(0.15, 0.4, 0.45) * 0.6;
  totalEmissiveRadiance += e * uLight;
}`;

export class GulperEel {
  constructor(fine) {
    this.show = { value: 0 };
    const u = (this.u = { uHood: { value: new THREE.Vector4() }, uWhip: { value: new THREE.Vector4(0, 1, 0, 0) }, uTailLit: { value: 1 }, uFed: { value: 0 }, uLight: { value: 1 } });
    this.mat = deepMaterial({ color: 0xffffff, roughness: 0.38, side: THREE.DoubleSide }, {
      key: 'deepeel', rim: 0, show: this.show, uniforms: u, vertexHead: VERT, vertexNormal: 'eel(position, objectNormal); objectNormal = eeN;', vertexTransform: 'transformed = eeP;',
      fragHead: `varying vec4 vE; varying float vStretch; uniform float uTailLit; uniform float uFed; uniform float uLight; ${GLSL_SOFT}`,
      fragDiffuse: `{ vec3 c = vec3(0.062, 0.05, 0.068); if (vE.x > 1.5 && vE.x < 2.5) { float f = fbm2(vec2(vE.y * 3.0 + vE.z * 4.0, vE.z * 11.0 - vE.y)); c = mix(c, vec3(0.085, 0.056, 0.07), vStretch * f); float vn = 1.0 - smoothstep(0.0, 0.07, abs(vnoise(vec2(vE.y * 3.0, vE.z * 5.0)) - 0.5)); c = mix(c, vec3(0.03, 0.015, 0.02), vn * vStretch * 0.7); if (!gl_FrontFacing) c = mix(vec3(0.05, 0.02, 0.025), vec3(0.2, 0.06, 0.07), vStretch * (0.4 + 0.6 * f)) * (1.0 - 0.4 * vn); c = mix(c, vec3(0.22, 0.16, 0.16), smoothstep(0.965, 0.99, vE.z)); } diffuseColor.rgb = c; }`,
      fragEmissive: EMISSIVE,
    });
    this.mesh = quiet(new THREE.Mesh(geometry(fine), this.mat)); this.mesh.name = 'gulper eel'; this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.scale.setScalar(1.42);
    this.phase = 0;
    // the cloud of shrimp it is after: motes of cold light that draw together, and are drawn in
    const N = fine ? 150 : 80, r = mulberry32(5), P = new Float32Array(N * 3), S = new Float32Array(N);
    for (let i = 0; i < N; i++) { const a = r() * 6.283, z = r() * 2 - 1, k = Math.cbrt(r()), q = Math.sqrt(1 - z * z); P.set([Math.cos(a) * q * k, z * k, Math.sin(a) * q * k], i * 3); S[i] = r(); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('aS', new THREE.BufferAttribute(S, 1));
    this.su = { uTime: U.uTime, uAt: { value: new THREE.Vector4(0, 0, 0, 1) }, uTo: { value: new THREE.Vector4() }, uAll: { value: 0 }, uPx: { value: 600 }, uFogExt: WATER.uFogExt };
    this.shrimp = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: this.su, vertexShader: `
      uniform float uTime, uAll, uPx; uniform vec4 uAt, uTo, uFogExt; attribute float aS; varying vec3 vC;
      void main(){ float t = uTime * (0.8 + aS); vec3 p = position * uAt.w; p += vec3(sin(t * 1.7 + aS * 60.0), sin(t * 2.3 + aS * 33.0), cos(t * 1.9 + aS * 47.0)) * 0.13;
        p += uAt.xyz; float k = smoothstep(aS * 0.5, aS * 0.5 + 0.5, uTo.w); p = mix(p, uTo.xyz + position * 0.12, k * k);
        vec4 mv = viewMatrix * vec4(p, 1.0); float d = length(mv.xyz); float tw = 0.55 + 0.45 * sin(uTime * 3.0 + aS * 90.0);
        vC = vec3(0.16, 0.8, 1.1) * tw * uAll * exp(-uFogExt.rgb * d * 0.7) * (1.0 - smoothstep(0.85, 1.0, k)); gl_PointSize = clamp(uPx * (0.03 + 0.06 * aS * aS) / max(d, 0.4), 1.5, 26.0); gl_Position = projectionMatrix * mv; }`, fragmentShader: `varying vec3 vC; void main(){ vec2 q = (gl_PointCoord - 0.5) * 2.0; float d = dot(q, q); if (d > 1.0) discard; gl_FragColor = vec4(vC * (exp(-d * 6.0) + 0.12 * (1.0 - d)), 1.0); }` }));
    this.shrimp.frustumCulled = false; this.shrimp.visible = false; this.shrimp.renderOrder = 7; this.shrimp.name = 'shrimp';
  }
  throat(out) { return out.set(0, -0.05, 0.35).applyMatrix4(this.mesh.matrixWorld); }
  live(dt, time, effort, curl, open, full, fed) {
    this.phase += dt * lerp(1.6, 7, effort); const V = this.u;
    V.uWhip.value.set(this.phase, lerp(0.7, 1.1, effort), curl, 0); V.uHood.value.set(open, full, 0, 0); V.uFed.value = fed;
    V.uTailLit.value = 0.7 + 0.3 * Math.sin(time * 1.3) + 0.8 * Math.pow(Math.max(0, Math.sin(time * 0.9)), 24);
  }
}
