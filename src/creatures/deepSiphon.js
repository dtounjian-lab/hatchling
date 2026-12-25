// The siphonophore (after Praya and Apolemia): not one animal but a colony, thousands of small ones on a common stem,
// longer than a ship. In front the swimming bells, two by two; behind them, unit after unit, a clear leaf, a mouth on a
// stalk and threads that hang down like rain.
//
// It has no body in the usual sense: every part knows how far along the stem it sits (aAt.x) and is put there by the
// shader, on a path laid out beforehand (a texture of 128 points). The colony slides along that path like a train.
// All of it is light: two draw calls, added onto the dark, drawn in no order.
import * as THREE from 'three';
import { mulberry32, clamp } from '../core/util.js';
import { U } from '../core/shared.js';
import { sheet, join, quiet, WATER } from './deepKit.js';

export const LONG = 92; // the whole colony, in units (about 44 meters)
const PTS = 128, BELLS = 0.13; // how much of it is bells

function geometry(fine) {
  const parts = [], r = mulberry32(31), q = fine ? 1 : 0.55;
  // aAt: how far along (0..1), side angle, kind (0 stem, 1 bell, 2 leaf, 3 mouth, 4 thread), a random number. aOff: the shape round that point; aV: along the part
  const add = (nu, nv, at, s, ang, kind, closed = true) => { const rn = r(); parts.push(sheet(nu, nv, at, { aAt: [4, typeof s === 'function' ? (u, v) => [s(v), ang, kind, rn] : () => [s, ang, kind, rn]], aV: [1, (u, v) => v] }, closed)); };
  // the stem
  const seg = Math.round(260 * q);
  add(5, seg, (u, v) => { const a = u * 6.2832, k = 0.05 * (0.75 + 0.35 * Math.sin(v * 900)) * (v > 0.97 ? (1 - v) * 33 : 1); return [Math.cos(a) * k, Math.sin(a) * k, 0]; }, (v) => v, 0, 0);
  // the bells, in pairs, opening backward
  const nb = Math.round(34 * (fine ? 1 : 0.75));
  for (let i = 0; i < nb; i++) for (const sd of [0, 1]) {
    const s = 0.004 + (BELLS * (i + 0.5 + sd * 0.4)) / nb, big = 0.55 + 0.5 * Math.min(1, i / 7);
    add(fine ? 9 : 6, fine ? 6 : 4, (u, v) => { const a = u * 6.2832, R = 0.42 * Math.pow(Math.sin(Math.min(1, v * 1.06) * 1.62), 0.7) * big, z = (0.45 - v * 0.95) * big; return [Math.cos(a) * R, 0.46 * big + Math.sin(a) * R * 0.85, z]; }, s, sd * 3.1416 + i * 0.22, 1);
  }
  // the long part: a unit every so often
  const n = Math.round(104 * (fine ? 1 : 0.6));
  for (let i = 0; i < n; i++) {
    const s = BELLS + 0.012 + ((1 - BELLS - 0.015) * (i + 0.3 * r())) / n, ang = i * 2.4 + r() * 0.6, sz = 0.8 + 0.5 * r();
    for (let k = 0; k < (fine ? 2 : 1); k++) add(4, 3, (u, v) => { const w = 0.17 * Math.sin(Math.PI * (0.06 + 0.9 * v)) * sz, x = (u - 0.5) * 2; return [x * w, 0.05 + v * 0.62 * sz, -0.3 * v + 0.12 * x * x]; }, s + k * 0.0016, ang + 2.1 * k + 0.8, 2, false);
    add(5, 5, (u, v) => { const a = u * 6.2832, k = [0.03, 0.07, 0.09, 0.075, 0.05, 0.075][Math.round(v * 5)]; return [Math.cos(a) * k * sz, 0.05 + v * 0.5 * sz, Math.sin(a) * k * sz]; }, s, ang, 3);
    for (let k = 0; k < (fine ? 3 : 2); k++) { const len = 2.2 + 4.6 * r() * r() + (r() < 0.12 ? 3 : 0), x0 = (r() - 0.5) * 0.7; add(1, fine ? 9 : 6, (u, v) => [u - 0.5, x0, len * v], s + (r() - 0.5) * 0.006, ang, 4, false); }
  }
  return join(parts);
}

const VERT = /* glsl */ `
#include <common>
uniform highp sampler2D uPath; uniform vec4 uTrain; uniform vec4 uWave; uniform vec4 uWave2; uniform float uTime; uniform vec4 uFogExt;
attribute vec4 aAt; attribute float aV; varying vec4 vI; varying vec3 vN; varying vec3 vW; varying float vS;
vec4 pathAt(float q){ float x = clamp(q, 0.0, 1.0) * ${(PTS - 1).toFixed(1)}, i = min(floor(x), ${(PTS - 2).toFixed(1)}); return mix(texelFetch(uPath, ivec2(int(i), 0), 0), texelFetch(uPath, ivec2(int(i) + 1, 0), 0), x - i); }
vec3 stem(float s){
  // uTrain: where the head is on the path (0..1), how much of the path the colony covers, sway
  float q = uTrain.x - s * uTrain.y; vec3 p = pathAt(q).xyz;
  float t = uTime * 0.35; float w = uTrain.z;
  #ifdef PLATE
  p += modelMatrix[3].xyz;
  #endif
  return p + vec3(sin(s * 26.0 + t), sin(s * 33.0 - t * 1.3) * 0.7, cos(s * 29.0 + t * 0.8)) * w * smoothstep(0.02, 0.2, s);
}
void main(){
  float s = aAt.x, kind = aAt.z; vec3 P = stem(s), T = normalize(stem(max(0.0, s - 0.004)) - stem(min(1.0, s + 0.004)) + 1e-5); // (forward)
  vec3 R = normalize(cross(vec3(0.0, 1.0, 0.0), T) + 1e-5), Up = cross(T, R); float c = cos(aAt.y), sn = sin(aAt.y);
  vec3 X = R * c + Up * sn, Y = Up * c - R * sn; vec3 o = position, nn = normal;
  float light = 0.0;
  if (kind > 0.5 && kind < 1.5) { // the bells beat, one after the other down the row
    float b = 0.5 + 0.5 * sin(uTime * 2.1 - s * 90.0 + aAt.y * 0.4); float k = 1.0 - 0.2 * b * aV; o.x *= k; o.y = 0.46 + (o.y - 0.46) * k; o.z *= 1.0 + 0.1 * b; light = 0.25 * b;
  }
  vec3 w;
  if (kind > 3.5) {
    // a thread: hangs, trails, and always turns its flat side to the lens
    float l = position.z, v = aV; vec3 a = P + X * position.y * 0.5; float t = uTime * 0.5 + aAt.w * 40.0;
    vec3 h = a + vec3(sin(t + l * 0.7) * 0.28 * v * l * 0.4, -l, cos(t * 0.8 + l * 0.6) * 0.28 * v * l * 0.4) - T * l * v * 0.35;
    vec3 d = normalize(vec3(0.0, -1.0, 0.0) - T * v * 0.7), sd = normalize(cross(d, cameraPosition - h) + 1e-5);
    float far = distance(cameraPosition, h); w = h + sd * position.x * max(0.024 * (1.0 - v * 0.6), far * 0.0016); nn = vec3(0.0);
  } else { w = P + X * o.x + Y * o.y + T * o.z; nn = X * nn.x + Y * nn.y + T * nn.z; }
  // waves of light that run out from where it was touched (uWave: place on the stem, how long ago, strength, spare)
  float d1 = abs(s - uWave.x) * ${LONG.toFixed(1)}, f1 = uWave.y * 15.0; float w1 = exp(-pow((d1 - f1) / 3.2, 2.0)) + 0.4 * smoothstep(f1, f1 - 14.0, d1) * exp(-uWave.y * 0.5);
  float d2 = abs(s - uWave2.x) * ${LONG.toFixed(1)}, f2 = uWave2.y * 15.0; float w2 = exp(-pow((d2 - f2) / 3.2, 2.0)) + 0.4 * smoothstep(f2, f2 - 14.0, d2) * exp(-uWave2.y * 0.5);
  float wv = w1 * uWave.z + w2 * uWave2.z;
  float idle = 0.5 + 0.5 * sin(s * 50.0 + uTime * 0.9);
  vI = vec4(kind, aV, wv, idle + light); vS = s; vN = nn; vW = w;
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
  // (what is not on the path yet, or has left it, is not there)
  float q = uTrain.x - s * uTrain.y; if (q < 0.004 || q > 0.996) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`;
const FRAG = /* glsl */ `
uniform vec4 uFogExt; uniform float uShow; uniform float uTime; varying vec4 vI; varying vec3 vN; varying vec3 vW; varying float vS;
void main(){
  vec3 v = cameraPosition - vW; float dist = length(v); v /= dist; float ed = 1.0 - abs(dot(normalize(vN + 1e-5), v));
  float k = vI.x, a = vI.y, wv = vI.z, idle = vI.w; vec3 blue = mix(vec3(0.05, 0.32, 1.0), vec3(0.06, 0.75, 0.95), idle), ember = vec3(1.25, 0.34, 0.05), c;
  if (k < 0.5) c = mix(blue, vec3(0.6, 0.75, 0.9), 0.25) * (0.16 + 0.26 * ed) + vec3(0.4, 0.9, 1.0) * wv * 0.5;
  else if (k < 1.5) { // glass: only its edges are seen, and a thread of light in the canal
    c = blue * (0.008 + 0.2 * pow(ed, 3.0)) + vec3(0.2, 0.6, 0.8) * smoothstep(0.9, 1.0, a) * 0.13; c *= 0.6 + 0.6 * idle; c += vec3(0.35, 0.85, 1.0) * wv * (0.03 + 0.25 * ed * ed); }
  else if (k < 2.5) c = blue * (0.012 + 0.1 * ed * ed) * (1.0 - 0.6 * a) + vec3(0.3, 0.8, 1.0) * wv * 0.1;
  else if (k < 3.5) c = ember * (0.05 + 0.3 * (1.0 - ed) * (1.0 - ed) * smoothstep(0.0, 0.5, a)) * (0.5 + 0.5 * idle) + mix(vec3(0.6, 1.0, 1.0), ember, 0.6) * wv * 0.5 * (1.0 - 0.6 * ed);
  else c = mix(blue, ember, 0.2 + 0.5 * step(0.5, fract(a * 9.0))) * (0.11 * (1.0 - a * 0.7)) + vec3(0.4, 0.85, 1.0) * wv * 0.3 * (1.0 - a * 0.6);
  c *= exp(-uFogExt.rgb * dist * vec3(0.5, 0.72, 0.72)) * uShow;
  c *= smoothstep(0.35, 1.6, dist); // (close to the lens it is hardly there)
  #ifdef PLATE
  gl_FragColor = vec4(c, clamp(max(c.r, max(c.g, c.b)) * 1.4, 0.0, 1.0));
  #else
  gl_FragColor = vec4(c, 1.0);
  #endif
}`;

const _a = new THREE.Vector3();
export class Siphonophore {
  constructor(fine) {
    this.show = { value: 0 };
    this.data = new Float32Array(PTS * 4); this.tex = new THREE.DataTexture(this.data, PTS, 1, THREE.RGBAFormat, THREE.FloatType); this.tex.needsUpdate = true;
    this.u = { uPath: { value: this.tex }, uTrain: { value: new THREE.Vector4(0, 0.5, 0.35, 0) }, uWave: { value: new THREE.Vector4(0, 99, 0, 0) }, uWave2: { value: new THREE.Vector4(0, 99, 0, 0) }, uTime: U.uTime, uShow: this.show, uFogExt: WATER.uFogExt };
    this.mesh = quiet(new THREE.Mesh(geometry(fine), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: this.u, vertexShader: VERT, fragmentShader: FRAG })));
    this.mesh.name = 'siphonophore'; this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.renderOrder = 6;
    this.curve = new THREE.CatmullRomCurve3(Array.from({ length: 24 }, () => new THREE.Vector3()), false, 'centripetal'); this.pathLong = 1; this.n = 0;
  }
  // for its picture in the field guide: no water in between, and drawn over the page instead of added to it
  plate() { const m = this.mesh.material; m.defines = { PLATE: 1 }; m.blending = THREE.CustomBlending; m.blendSrc = THREE.OneFactor; m.blendDst = THREE.OneMinusSrcAlphaFactor; this.u.uFogExt = m.uniforms.uFogExt = { value: new THREE.Vector4() }; m.needsUpdate = true; }
  // lay the path: fn(k, out) for k 0..1
  lay(fn) {
    const C = this.curve, n = C.points.length; for (let i = 0; i < n; i++) fn(i / (n - 1), C.points[i]);
    C.updateArcLengths(); this.pathLong = C.getLength();
    for (let i = 0; i < PTS; i++) { C.getPointAt(i / (PTS - 1), _a); this.data.set([_a.x, _a.y, _a.z, 0], i * 4); }
    this.tex.needsUpdate = true; this.u.uTrain.value.y = LONG / this.pathLong;
  }
  // where on the stem it is nearest to p, and how near: { s, d }
  nearest(p, out) {
    const T = this.u.uTrain.value, D = this.data; let best = 1e9, bi = 0;
    for (let i = 0; i < PTS; i++) { const s = (T.x - i / (PTS - 1)) / T.y; if (s < 0 || s > 1) continue; const d = (D[i * 4] - p.x) ** 2 + (D[i * 4 + 1] - p.y) ** 2 + (D[i * 4 + 2] - p.z) ** 2; if (d < best) { best = d; bi = s; } }
    out.s = bi; out.d = Math.sqrt(best); return out;
  }
  touch(s, k) { const a = this.n++ % 2 ? this.u.uWave2.value : this.u.uWave.value; a.set(s, 0, k, 0); }
  // at: units of path the head has come
  live(dt, at) { this.u.uTrain.value.x = at / this.pathLong; this.u.uWave.value.y += dt; this.u.uWave2.value.y += dt; }
}
