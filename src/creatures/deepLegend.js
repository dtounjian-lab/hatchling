// The one sailors tell of. There is no whole of it anywhere, not in here either: a wall of skin that slides past for as
// long as one can hold one's breath, an eye as large as a turtle, one fluke. Nothing says what it is.
//
// One skin, one draw call, and a second one for the fluke. The wall is a tube far longer than the water is clear, so
// that both its ends are always lost in the dark; the eye sits in it, and light only ever falls on what is near.
import * as THREE from 'three';
import { clamp, lerp, smoothstep, mulberry32, noise2, ridged2 } from '../core/util.js';
import { deepMaterial, sheet, curve, quiet, GLSL_SOFT } from './deepKit.js';

export const WALL = { long: 170, r: 18.5, eye: 26 }; // from z +75 (in front) to -95; the eye at z 26
const EYE = 1.25; // the opening between the lids is about twice this across

const R = curve([[0, 0.5], [0.06, 4.4], [0.16, 9.5], [0.3, 14], [0.45, 17], [0.58, 18.5], [0.7, 18.6], [0.8, 17.2], [0.88, 14.8], [0.95, 10.5], [1, 3]]); // (tail to brow)
const zAt = (v) => lerp(75 - WALL.long, 75, v);
function eyeAt() { const v = (WALL.eye - 75 + WALL.long) / WALL.long; return { v, r: R(v) }; }
function wall(fine) {
  const { r: re } = eyeAt(), ea = 0.04, nu = fine ? 46 : 30, nv = fine ? 118 : 74;
  // (columns crowd round the eye's height, rows round the eye itself)
  const warp = (v) => { const e = (WALL.eye - 75 + WALL.long) / WALL.long; return v + 0.055 * Math.sin((v - e) * 6.2832) * -1 * smoothstep(0, 0.2, v) * smoothstep(1, 0.92, v); };
  const g = sheet(nu, nv, (u, v0) => {
    const v = clamp(warp(v0), 0, 1), z = zAt(v), a = (0.5 - u) * 6.2832, k = a - 0.32 * Math.sin(a), c = Math.cos(k), s = Math.sin(k), r = R(v); // (a 0: the side with the eye, +x)
    // folds that run along it, a ridge above the eye, the hollow it lies in
    const dy = (k - ea) * re, dz = z - WALL.eye, d = Math.hypot(dy * 1.15, dz * 0.85);
    let h = 0.5 * noise2(k * 2.2 + 3, z * 0.05) + 0.24 * noise2(k * 6 + 9, z * 0.19) - 0.42 * Math.pow(ridged2(k * 3.1 + 0.5 * noise2(z * 0.05, 2), z * 0.018, 2), 4) * smoothstep(0.2, -0.5, s) * 1.6;
    h += 0.75 * Math.exp(-(((d - 2.6) / 1.1) ** 2)) * (0.6 + 0.7 * smoothstep(-1, 2.4, dy)) - 1.1 * Math.exp(-((d / 1.7) ** 2));
    return [c * (r + h) * 0.86, s * (r + h) * 1.05, z];
  }, {}, true);
  return g;
}
// one fluke, as wide as a house is long, and the root of the tail it grows from: that goes down into the dark
function fluke(fine) {
  const C = curve([[-1, 4.6], [-0.3, 4.2], [-0.05, 5.4], [0.1, 9.6], [0.28, 10.6], [0.5, 8], [0.75, 4.6], [0.92, 1.9], [1, 0.2]]), T = curve([[-1, 2.6], [-0.3, 2], [0, 1.4], [0.3, 0.8], [1, 0.1]]);
  return sheet(fine ? 20 : 12, fine ? 40 : 24, (u, v) => {
    const a = u * 6.2832, k = lerp(-1, 1, v), x = k < 0 ? k * 26 : k * 23, c = Math.cos(a), back = k > 0 ? -11 * Math.pow(k, 1.9) : 0, bend = k < 0 ? -9 * k * k : 0;
    const nick = (c < 0 ? 0.45 : 0) * noise2(k * 13, 3) * smoothstep(0, 0.2, k); // (its trailing edge has seen a lot)
    return [x, Math.sin(a) * T(k) * (0.75 + 0.25 * c), back + bend + c * C(k) * 0.5 + nick];
  }, {}, true);
}

const DIFFUSE = /* glsl */ `
{
  vec3 o = vObj; float a = atan(o.y, o.x), l = a * 10.0;
  float m = vnoise(vec2(l * 0.32, o.z * 0.13)) * 0.5 + vnoise(vec2(l * 1.1, o.z * 0.6) + 7.0) * 0.3 + vnoise(vec2(l * 4.0, o.z * 2.6)) * 0.2;
  vec3 c = mix(vec3(0.07, 0.074, 0.08), vec3(0.2, 0.2, 0.195), smoothstep(0.3, 0.75, m));
  // old wounds: long pale strokes, and the rings something with arms has left
  vec2 q = vec2(l, o.z) * mat2(0.96, 0.28, -0.28, 0.96); float st = vnoise(vec2(q.x * 2.1, q.y * 0.16)); float sc = smoothstep(0.035, 0.0, abs(st - 0.5)) * smoothstep(0.52, 0.72, vnoise(vec2(q.x * 0.35, q.y * 0.12) + 4.0));
  c = mix(c, vec3(0.5, 0.49, 0.46), sc * 0.75);
  vec2 ce = floor(vec2(l, o.z) * 0.62), f = fract(vec2(l, o.z) * 0.62) - 0.5; float hh = hash12(ce + 3.0); float rr = 0.13 + 0.2 * fract(hh * 17.0), dd = length(f + (vec2(fract(hh * 31.0), fract(hh * 47.0)) - 0.5) * 0.35);
  float ring = smoothstep(0.045, 0.012, abs(dd - rr)) * step(0.8, hh) * smoothstep(0.52, 0.68, vnoise(vec2(l, o.z) * 0.13 + 2.0)) * smoothstep(0.25, 0.6, vnoise(vec2(l, o.z) * 1.7 + 11.0)); c = mix(c, vec3(0.4, 0.39, 0.37), ring * 0.55);
  // things that have settled on it, long ago
  float crust = smoothstep(0.62, 0.8, vnoise(vec2(l * 0.8, o.z * 0.7) + 20.0)) * smoothstep(0.3, 0.7, fbm2(vec2(l, o.z) * 1.9)); c = mix(c, vec3(0.42, 0.41, 0.36), crust * 0.8);
  leD = 99.0;
  #ifdef HAS_EYE
  if (o.x > 0.0) {
    vec2 e = vec2(o.z - ${WALL.eye.toFixed(1)}, o.y - uEyeY); leD = length(e * vec2(0.86, 1.0)); // (a little longer than high)
    float open = uEye.x; float lidY = ${(EYE * 0.94).toFixed(3)} * open * (e.y > 0.0 ? 0.62 : 0.74), w = clamp(1.0 - pow(abs(e.x) / ${(EYE * 1.16).toFixed(3)}, 2.0), 0.0, 1.0); float gap = lidY * sqrt(w);
    float rim = abs(e.y) - gap; float in_ = smoothstep(0.03, -0.03, rim) * step(0.03, open) * step(0.001, w);
    // skin about the eye: rings of folds, dark toward the lids
    float fold = 0.5 + 0.5 * sin(leD * 7.5 - 0.8 * vnoise(e * 1.6) * 6.0 + open * 1.5); c = mix(c, c * (0.45 + 0.75 * fold), smoothstep(4.2, 1.3, leD)); c = mix(c, vec3(0.035, 0.03, 0.03), smoothstep(0.42, 0.0, max(rim, 0.0)) * smoothstep(1.9, 1.35, abs(e.x)) * 0.85);
    vec2 g = e - uEye.zw; float r = length(g), an = atan(g.y, g.x), pu = uEye.y; // pupil: a lying oval
    float pr = length(g * vec2(0.72, 1.18)); float ray = vnoise(vec2(an * 7.0, r * 2.4)) * 0.55 + vnoise(vec2(an * 23.0, r * 5.0)) * 0.45;
    vec3 iris = mix(vec3(0.36, 0.1, 0.012), vec3(0.46, 0.29, 0.07), smoothstep(pu, 1.05, r + 0.25 * ray)) * (0.4 + 0.5 * ray + 0.35 * vnoise(g * 7.0)); iris = mix(iris, vec3(0.03, 0.02, 0.015), smoothstep(0.82, 1.12, r + 0.08 * ray));
    iris *= 0.25 + 0.75 * smoothstep(pu, pu + 0.3, pr); vec3 ey = mix(vec3(0.01, 0.03, 0.035) * (1.3 - r), iris, smoothstep(pu - 0.03, pu + 0.03, pr));
    ey *= 0.15 + 0.85 * smoothstep(0.0, e.y > 0.0 ? 0.6 : 0.3, -rim); // (the lid throws its shade on it)
    c = mix(c, ey, in_); leEye = in_;
    // two lights stand in it: the glow far behind her, and she herself
    leGlint = in_ * (0.5 * smoothstep(0.2, 0.0, length((e - vec2(-0.42, 0.46)) * vec2(0.7, 1.25))) + 0.16 * smoothstep(0.42, 0.0, length((e - vec2(0.35, -0.5)) * vec2(0.6, 1.6))));
  }
  #endif
  diffuseColor.rgb = c;
}`;
const EMISSIVE = /* glsl */ `
{
  float ed = softEdge(vWNrm, vWPos, 3.0);
  totalEmissiveRadiance += vec3(0.02, 0.075, 0.105) * ed * uLight;
  totalEmissiveRadiance += (diffuseColor.rgb * 0.85 + vec3(0.7, 0.95, 1.0) * leGlint) * leEye * uEyeLit;
  #ifdef HAS_EYE
  // a row of cold lights down its side, going out from the front to the back
  float dl = vObj.y - 2.2 - 0.5 * sin(vObj.z * 0.11), cell = fract(vObj.z / 2.6) - 0.5, id = floor(vObj.z / 2.6); float r = length(vec2(dl, cell * 2.6)); float on = smoothstep(uRow.x - 1.0, uRow.x + 1.0, -vObj.z) * smoothstep(22.0, 16.0, vObj.z) * step(0.0, vObj.x);
  totalEmissiveRadiance += vec3(0.05, 0.6, 0.8) * (smoothstep(0.3, 0.06, r) * 1.7 + 0.3 * exp(-r * 1.3)) * on * uRow.y * (0.55 + 0.45 * sin(uTime * 0.8 + id * 1.3));
  #endif
  // it never comes out of the dark by more than a stretch
  float far = distance(vWPos.xz, uAim.xz) * 0.8 + abs(vWPos.y - uAim.y) * 0.75 + 7.0 * (fbm2(vObj.zy * vec2(0.09, 0.14)) - 0.45);
  gShow = clamp(smoothstep(uReach.x, uReach.x * 0.2, far) * uReach.y + leEye * smoothstep(0.0, 0.25, uEyeLit) + dot(totalEmissiveRadiance, vec3(0.6)) * uReach.z, 0.0, 1.0);
}`;

const _t = new THREE.Vector3(), _m = new THREE.Matrix4();
export class Legend {
  constructor(fine) {
    this.show = { value: 0 };
    const u = (this.u = { uEye: { value: new THREE.Vector4(0, 0.4, 0, 0) }, uEyeLit: { value: 0 }, uEyeY: { value: 0.35 }, uLight: { value: 1 }, uRow: { value: new THREE.Vector4(-200, 0, 0, 0) }, uAim: { value: new THREE.Vector3() }, uReach: { value: new THREE.Vector4(20, 1, 1, 0) } });
    const make = (key, eye) => deepMaterial({ color: 0xffffff, roughness: 0.62, side: THREE.FrontSide }, {
      key, rim: 0, show: this.show, uniforms: u, defines: eye ? { HAS_EYE: 1 } : undefined, detail: { scale: 1.1, strength: 0.6, far: 30 },
      fragHead: `uniform vec4 uEye; uniform float uEyeLit; uniform float uEyeY; uniform float uLight; uniform vec4 uRow; uniform vec3 uAim; uniform vec4 uReach; float leD = 99.0; float leEye = 0.0; float leGlint = 0.0; ${GLSL_SOFT}`,
      fragDiffuse: DIFFUSE, fragEmissive: EMISSIVE, fragRoughness: 'roughnessFactor = mix(roughnessFactor, 0.08, leEye);',
    });
    this.mesh = quiet(new THREE.Mesh(wall(fine), make('deeplegend', true))); this.mesh.name = 'the old one'; this.mesh.frustumCulled = false; this.mesh.visible = false;
    this.fluke = quiet(new THREE.Mesh(fluke(fine), make('deepfluke', false))); this.fluke.name = 'a fluke'; this.fluke.frustumCulled = false; this.fluke.visible = false;
    this.eyeX = eyeAt().r * 0.86; this.look = new THREE.Vector2();
  }
  // the eye turns after `at` (a place in the world)
  gaze(dt, at) {
    _t.copy(at).applyMatrix4(_m.copy(this.mesh.matrixWorld).invert()); const d = Math.max(3, _t.x - this.eyeX), L = this.look, k = 1 - Math.exp(-1.6 * dt);
    L.x += (clamp((_t.z - WALL.eye) / d, -1, 1) * 0.42 - L.x) * k; L.y += (clamp((_t.y - 0.35) / d, -1, 1) * 0.3 - L.y) * k;
    this.u.uEye.value.z = L.x; this.u.uEye.value.w = L.y;
  }
}
