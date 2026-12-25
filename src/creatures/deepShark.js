// The goblin shark (Mitsukurina owstoni), a little over four meters: slack pink gray flesh one can nearly see into, the
// long flat blade of the nose, low round fins, a tail without a lower lobe, and the jaws that shoot out of the face.
// One skin, one draw call. The jaws and the gum behind them slide forward and open by two numbers (uJaw).
import * as THREE from 'three';
import { clamp, lerp, smoothstep, noise2 } from '../core/util.js';
import { deepMaterial, sheet, join, curve, quiet, GLSL_SOFT } from './deepKit.js';

const NOSE = 4.2, LEN = 8.5; // tip of the nose at z 4.2, tip of the tail at -4.3
const W = curve([[0, 0.025], [0.02, 0.085], [0.06, 0.15], [0.12, 0.2], [0.165, 0.3], [0.21, 0.4], [0.28, 0.5], [0.37, 0.56], [0.48, 0.5], [0.6, 0.35], [0.7, 0.21], [0.79, 0.12], [0.9, 0.07], [1, 0.015]]);
const HU = curve([[0, 0.02], [0.02, 0.035], [0.06, 0.065], [0.12, 0.13], [0.165, 0.23], [0.21, 0.33], [0.28, 0.42], [0.37, 0.52], [0.48, 0.5], [0.6, 0.36], [0.7, 0.24], [0.79, 0.16], [0.9, 0.1], [1, 0.02]]);
const HD = curve([[0, 0.02], [0.02, 0.03], [0.06, 0.05], [0.12, 0.09], [0.165, 0.23], [0.21, 0.38], [0.28, 0.46], [0.37, 0.55], [0.48, 0.5], [0.6, 0.31], [0.7, 0.2], [0.79, 0.12], [0.9, 0.07], [1, 0.015]]);
const CY = curve([[0, 0.17], [0.06, 0.155], [0.12, 0.13], [0.2, 0.03], [0.3, 0], [0.6, 0.03], [0.8, 0.09], [0.9, 0.2], [1, 0.36]]); // (the tail lifts a little)
const zOf = (s) => NOSE - s * LEN;

function geometry(fine) {
  const parts = [], q = fine ? 1 : 0.6, n = (x) => Math.max(3, Math.round(x * q));
  const add = (nu, nv, at, part, closed = false, tone = () => 0) => parts.push(sheet(nu, nv, at, { aP: [3, (u, v) => { const p = typeof part === 'function' ? part(u, v) : part; return [p[0], p[1], tone(u, v)]; }] }, closed));
  // body: v from the tail to the nose, so that the outside is the outside
  add(n(26), n(58), (u, v) => {
    const s = 1 - v, a = -u * 6.2832, c = Math.cos(a), si = Math.sin(a), p = s < 0.14 ? 1 : 0.92;
    return [Math.sign(c) * Math.pow(Math.abs(c), p) * W(s), CY(s) + si * (si > 0 ? HU(s) : HD(s)), zOf(s)];
  }, [0, 0], true);
  // fins: root on the body from s0 to s1, out along a direction, swept back, round at the end
  const fin = (s0, s1, up, out, sweep, side, top, wide = 1) => add(n(10), n(7), (u, v) => {
    const s = lerp(s0, s1, u), r = Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(u * 2 - 1.0), 2.6) * v)), k = Math.pow(v, 0.9) * (0.25 + 0.75 * r) * (1 - 0.2 * u);
    const y0 = CY(s) + (top > 0 ? HU(s) * 0.86 : -HD(s) * (side ? 0.55 : 0.86)), x0 = side * W(s) * (side ? 0.72 : 0);
    return [x0 + side * out * k, y0 + up * k, zOf(s) - sweep * k - (u - 0.5) * wide * 0.25 * v * (1 - v)];
  }, [0, 1], false, (u, v) => 0.25 + 0.75 * v);
  fin(0.37, 0.475, 0.5, 0, 0.42, 0, 1); fin(0.6, 0.675, 0.42, 0, 0.36, 0, 1);
  fin(0.71, 0.8, -0.42, 0, 0.3, 0, -1);
  for (const sd of [-1, 1]) { fin(0.295, 0.385, -0.34, 0.95, 0.42, sd, -1); fin(0.575, 0.665, -0.34, 0.42, 0.34, sd, -1); }
  // the tail: one long lobe above, a notch before the tip, hardly anything below
  add(n(26), n(5), (u, v) => {
    const s = lerp(0.79, 1.0, u), notch = 1 - 0.55 * Math.exp(-(((u - 0.86) / 0.045) ** 2)), h = 0.66 * Math.sin(Math.PI * Math.pow(clamp(u, 0, 1), 0.6)) ** 0.8 * notch + 0.02;
    return [0, CY(s) + v * h, zOf(s) - v * 0.32];
  }, [0, 1], false, (u, v) => 0.3 + 0.7 * v);
  add(n(22), n(3), (u, v) => { const s = lerp(0.8, 0.985, u); return [0, CY(s) - v * 0.2 * Math.sin(Math.PI * Math.pow(u, 0.75)), zOf(s) - v * 0.1]; }, [0, 1], false, (u, v) => 0.3 + 0.7 * v);
  // the jaws: two horseshoes, each with its needles; the gum behind them stretches
  const arc = (t, w, l) => { const a = (t - 0.5) * 2.75; return [Math.sin(a) * w, Math.cos(a) * l]; };
  for (const low of [0, 1]) {
    const part = low ? 2 : 1, w = low ? 0.27 : 0.3, l = low ? 0.46 : 0.5, y = low ? -0.4 : -0.27, z = 2.02;
    add(n(18), 6, (u, v) => { const [x, f] = arc(u, w, l), a = v * 6.2832, r = 0.062, [x2, f2] = arc(u, w + Math.cos(a) * r, l + Math.cos(a) * r); return [x2, y + Math.sin(a) * r * 1.15, z + f2]; }, [part, 1], false, () => -1);
    const m = low ? 15 : 17;
    for (let row = 0; row < (fine ? 2 : 1); row++) for (let i = 0; i < m; i++) {
      const t = (i + 0.5 + row * 0.3) / (m + 0.3), [x, f] = arc(t, w - row * 0.035, l - row * 0.045), mid = 1 - Math.abs(t * 2 - 1), h = (0.075 + 0.13 * Math.pow(mid, 1.2)) * (0.8 + 0.4 * Math.abs(noise2(i * 3.3, low * 7 + row))), dir = low ? 1 : -1, cx = Math.sin((t - 0.5) * 2.75), cz = Math.cos((t - 0.5) * 2.75);
      add(4, 3, (u, v) => { const a = u * 6.2832 * -dir, r = 0.019 * (1 - v * 0.96); return [x + Math.cos(a) * r - cx * 0.05 * v * v, y + dir * (0.03 + v * h), z + f + Math.sin(a) * r - cz * 0.07 * v * v]; }, [part, 1], true, () => -3);
    }
  }
  // gum: from inside the head to the back of each jaw, above and below
  add(n(18), n(6), (u, v) => {
    const a = u * 6.2832, c = Math.cos(a), si = Math.sin(a), k = v;
    return [c * lerp(0.2, 0.27, k), lerp(-0.18, si > 0 ? -0.25 : -0.4, k) + si * lerp(0.12, 0.05, k), lerp(1.8, 2.14, k)];
  }, (u, v) => { const si = Math.sin(u * 6.2832); return [si > 0 ? 1 : 2, v]; }, true, () => -2);
  return join(parts);
}

const VERT = /* glsl */ `
attribute vec3 aP; varying vec3 vP; uniform vec4 uJaw; uniform vec4 uSwim; // jaw: out, open. swim: phase, how hard, bend, spare
vec3 gsP; vec3 gsN;
void shark(vec3 p, vec3 n){
  vP = aP;
  if (aP.x > 0.5) {
    float w = aP.y, out_ = uJaw.x * w, open = uJaw.y * w;
    vec2 h = vec2(aP.x > 1.5 ? -0.32 : -0.27, 1.95); float a = aP.x > 1.5 ? open * 0.95 : -open * 0.34;
    vec2 d = vec2(p.y, p.z) - h; float c = cos(a), s = sin(a); // (positive: the front goes down)
    d = vec2(d.x * c - d.y * s, d.y * c + d.x * s); n.yz = vec2(n.y * c - n.z * s, n.z * c + n.y * s);
    p.y = h.x + d.x - out_ * 0.26; p.z = h.y + d.y + out_ * 1.05;
  } else if (aP.z == 0.0) {
    // the throat follows a little, and the nose lifts out of the way
    float k = smoothstep(1.7, 2.4, p.z) * smoothstep(3.0, 2.5, p.z) * step(p.y, 0.0); p.z += uJaw.x * 0.22 * k;
    float nose = smoothstep(2.3, 4.2, p.z); p.y += uJaw.x * nose * nose * 0.5;
  }
  float b = smoothstep(1.8, -4.3, p.z), A = (0.03 + 0.62 * b * b) * uSwim.y, ph = uSwim.x + p.z * 0.95;
  float dx = cos(ph) * 0.95 * A; // (the slope of the wave, for the light)
  p.x += sin(ph) * A + uSwim.z * (p.z * p.z) * 0.045 * (p.z < 0.0 ? 1.0 : 0.6);
  // loose fins give way
  p.x += sin(ph - 1.0) * max(aP.z, 0.0) * 0.07 * uSwim.y;
  gsP = p; gsN = normalize(vec3(n.x, n.y, n.z - n.x * dx));
}`;
const FRAG = /* glsl */ `
varying vec3 vP; ${GLSL_SOFT} float gsWet = 0.5;`;
const DIFFUSE = /* glsl */ `
{
  vec3 o = vObj; float s = (4.2 - o.z) / 8.5;
  float blot = vnoise(vec2(o.z * 1.3 + o.y, o.y * 1.9 + o.x)) * 0.55 + vnoise(vec2(o.z * 4.3, o.y * 5.1 + o.x * 3.0)) * 0.3 + vnoise(vec2(o.z * 17.0, o.y * 15.0 + o.x * 9.0)) * 0.15;
  vec3 c = mix(vec3(0.56, 0.31, 0.3), vec3(0.34, 0.24, 0.27), smoothstep(0.35, 0.7, blot));
  c = mix(c, vec3(0.62, 0.42, 0.39), smoothstep(0.05, -0.42, o.y) * 0.55);
  c = mix(c, vec3(0.6, 0.29, 0.29), smoothstep(0.19, 0.02, s) * 0.8); // (the blade is the pinkest)
  // blood close under the skin, in threads
  float vein = 1.0 - smoothstep(0.0, 0.05, abs(vnoise(vec2(o.z * 2.6 + o.y * 1.3, o.y * 2.8 + o.x)) - 0.5)); c = mix(c, vec3(0.42, 0.1, 0.12), vein * 0.28);
  if (vP.x < 0.5 && vP.z <= 0.0) {
    // five gill slits, short and red inside
    for (int i = 0; i < 5; i++) { float z = 1.62 - float(i) * 0.17; float g = smoothstep(0.03, 0.008, abs(o.z - z - (o.y + 0.02) * 0.16)) * smoothstep(0.27 - float(i) * 0.012, 0.2 - float(i) * 0.012, abs(o.y + 0.06)) * smoothstep(0.2, 0.3, abs(o.x)); c = mix(c, vec3(0.16, 0.02, 0.025), g); }
    // the mouth it all comes out of
    float m = smoothstep(0.5, 0.42, length(vec2(o.x * 1.05, (o.z - 2.28) * 1.05))) * smoothstep(-0.12, -0.2, o.y); c = mix(c, vec3(0.2, 0.035, 0.04), m * 0.92);
    // a small eye without a lid
    vec2 e = vec2(o.z - 2.72, o.y - 0.09); float r = length(e), on = step(0.1, abs(o.x));
    c = mix(c, vec3(0.5, 0.42, 0.3), on * smoothstep(0.075, 0.066, r)); c = mix(c, vec3(0.005), on * smoothstep(0.056, 0.048, r)); if (on > 0.5 && r < 0.07) gsWet = 1.0;
    // pits of the sense that finds a heartbeat in the dark
    vec2 pc = vec2(o.z * 13.0, o.x * 13.0); float pit = smoothstep(0.24, 0.12, length(fract(pc) - 0.5)) * smoothstep(0.2, 0.12, s) * step(o.y, CYn(s)); c *= 1.0 - 0.45 * pit;
  }
  if (vP.z > 0.0) c = mix(c, vec3(0.23, 0.2, 0.29), smoothstep(0.3, 1.0, vP.z) * 0.85); // fins go over into blue
  if (vP.z < -0.5) c = vec3(0.52, 0.2, 0.2); if (vP.z < -1.5) { c = mix(vec3(0.36, 0.05, 0.06), vec3(0.55, 0.22, 0.22), vP.y); } if (vP.z < -2.5) { c = vec3(0.8, 0.77, 0.68); gsWet = 0.9; }
  diffuseColor.rgb = c;
}`;
const EMISSIVE = /* glsl */ `
{
  float ed = softEdge(vWNrm, vWPos, 1.6); float thin = max(vP.z, 0.0);
  totalEmissiveRadiance += (diffuseColor.rgb * 0.05 + vec3(0.55, 0.13, 0.14) * ed * ed * 0.13 + vec3(0.3, 0.2, 0.42) * thin * 0.035) * uLight;
}`;

export class GoblinShark {
  constructor(fine) {
    this.show = { value: 0 };
    const u = (this.u = { uJaw: { value: new THREE.Vector4() }, uSwim: { value: new THREE.Vector4(0, 1, 0, 0) }, uLight: { value: 1 } });
    this.mat = deepMaterial({ color: 0xffffff, roughness: 0.42, side: THREE.DoubleSide }, {
      key: 'deepgoblin', rim: 0, show: this.show, uniforms: u, vertexHead: VERT, vertexNormal: 'shark(position, objectNormal); objectNormal = gsN;', vertexTransform: 'transformed = gsP;',
      fragHead: `${FRAG} uniform float uLight; float CYn(float s){ return mix(0.17, 0.1, s * 6.0); }`, fragDiffuse: DIFFUSE, fragEmissive: EMISSIVE, fragRoughness: 'roughnessFactor = mix(0.62, 0.2, gsWet * gsWet);',
    });
    this.mesh = quiet(new THREE.Mesh(geometry(fine), this.mat)); this.mesh.name = 'goblin shark'; this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.scale.setScalar(1.06);
    this.phase = 0;
  }
  mouth(out) { return out.set(0, -0.45, 3.5).applyMatrix4(this.mesh.matrixWorld); }
  // jaw 0..1: how far they are out. The snap is quick, the way back is slow
  live(dt, time, effort, bend, out, open) {
    this.phase -= dt * lerp(1.1, 4.2, effort); const U = this.u;
    U.uSwim.value.set(-this.phase, lerp(0.5, 1.15, effort), bend, 0); U.uJaw.value.set(out, open, 0, 0);
  }
}
