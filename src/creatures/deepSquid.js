// The giant squid (Architeuthis dux), about 13 meters from the tip of the mantle to the clubs of the two long tentacles.
//
// One skin, one draw call: mantle, fins, head and eyes are a resting shape bent by the shader; every arm is a tube laid
// along a spine worked out here each frame (SPINE: eight arms and two tentacles, fourteen joints each) and handed over
// in a small texture, so that they can stream behind it, open like a flower, curl at the tips and reach out.
// It carries no light organs in life. What is lit here is skin seen by the eyes of the dark: pale as bone when it is
// calm, and dark red running over it from the head when it has seen her.
import * as THREE from 'three';
import { clamp, lerp, smoothstep, noise2 } from '../core/util.js';
import { deepMaterial, sheet, join, curve, quiet, GLSL_SOFT } from './deepKit.js';

const NJ = 14, ARMS = 8, ROWS = 10, SIZE = 1.32;
const HEAD = 1.0; // where the head's middle lies: the mantle runs back from 0 to -4.6, the arms start at 1.55
const EYE = new THREE.Vector3(0.5, 0.06, 0.98), EYE_R = 0.345;

function geometry(fine) {
  const parts = [], add = (nu, nv, at, kind, s, arm = () => [0, 0, 0, 0], closed = true) => {
    const f = kind === 0 || kind === 3 ? (u) => 1 - u : (u) => u; // (so that the outside is the outside)
    parts.push(sheet(nu, nv, (u, v) => at(f(u), v), { aK: [2, (u, v) => [kind, s(f(u), v)]], aArm: [4, (u, v) => arm(f(u), v)] }, closed));
  };
  const q = fine ? 1 : 0.6, n = (x) => Math.max(4, Math.round(x * q));
  // the mantle: a long bullet, open round the neck
  const R = curve([[0, 0.02], [0.05, 0.17], [0.16, 0.36], [0.34, 0.56], [0.55, 0.69], [0.76, 0.72], [0.92, 0.665], [1, 0.63]]);
  add(n(34), n(26), (u, v) => {
    const a = u * 6.2832, c = Math.cos(a), s = Math.sin(a), t = v < 0.94 ? v / 0.94 : 1 - (v - 0.94) * 0.7, r = R(t) * (v < 0.94 ? 1 : 0.93), z = lerp(-4.6, 0.12, t) + (s > 0.6 && v > 0.8 ? (s - 0.6) * 0.45 * smoothstep(0.8, 0.94, v) : 0);
    return [c * r * 1.04, s * r * 0.96, z];
  }, 0, (u, v) => 0.12 + (1 - v) * 0.5);
  // two small fins far back, like the sides of a heart
  for (const sd of [-1, 1]) add(n(18), n(9), (u, v) => {
    const z = lerp(-4.72, -2.75, u), w = 0.98 * Math.pow(Math.sin(Math.PI * Math.pow(u, 0.72)), 0.7), t = (z + 4.6) / 4.72, r = R(clamp(t, 0.02, 1)) * 0.86;
    return [sd * (r + w * v), 0.1 - 0.1 * v * v, z + 0.35 * v * (0.35 - u)];
  }, 1, (u, v) => 0.62 + 0.05 * v, (u, v) => [u, v, 0, 0], false);
  // the head, wide across the eyes, and the collar the arms grow from
  const W = curve([[0, 0.42], [0.2, 0.44], [0.45, 0.56], [0.65, 0.5], [0.85, 0.42], [1, 0.36]]);
  add(n(26), n(14), (u, v) => {
    const a = u * 6.2832, c = Math.cos(a), s = Math.sin(a), z = lerp(-0.05, 1.72, v), e = Math.exp(-(((z - EYE.z) / 0.34) ** 2)), r = W(v);
    return [c * r * (1 + 0.1 * e * Math.abs(c)), s * r * (0.94 - 0.1 * e), z];
  }, 0, (u, v) => 0.1 * (1 - v));
  // the funnel under the neck
  add(n(12), n(5), (u, v) => { const a = u * 6.2832, r = lerp(0.24, 0.13, v); return [Math.cos(a) * r, -0.5 - 0.07 * v + Math.sin(a) * r * 0.8, lerp(-0.1, 0.85, v)]; }, 0, () => 0.1);
  // the eyes: each knows its own middle, the shader paints iris, pupil and lid
  for (const sd of [-1, 1]) add(n(24), n(16), (u, v) => {
    const a = u * 6.2832, th = v * 1.95, r = EYE_R * (1 + 0.04 * Math.cos(th)); // (from the middle of the pupil outward)
    return [sd * (EYE.x - 0.13 + Math.cos(th) * r), EYE.y + Math.sin(th) * Math.cos(a) * r, EYE.z + Math.sin(th) * Math.sin(a) * r * sd];
  }, 2, () => 0, (u, v) => { const a = u * 6.2832, th = v * 1.95; return [sd * Math.cos(th), Math.sin(th) * Math.cos(a), Math.sin(th) * Math.sin(a) * sd, th]; });
  // arms and tentacles: a ring at each step, placed by the spine
  for (let k = 0; k < ROWS; k++) {
    const arm = k < ARMS, len = arm ? 6 : 15, nv = arm ? (fine ? 34 : 20) : (fine ? 54 : 30), nu = fine ? 8 : 6;
    const rad = arm ? (t) => 0.205 * Math.pow(1 - t, 0.78) + 0.012 : (t) => (t < 0.86 ? lerp(0.082, 0.052, t) : 0.052 + 0.125 * Math.pow(Math.sin(Math.PI * clamp((t - 0.86) / 0.145, 0, 1)), 0.8)) * (t > 0.995 ? 0.2 : 1);
    add(nu, nv, (u, v) => { const a = u * 6.2832, r = rad(v); return [Math.cos(a) * r + k * 1.7, Math.sin(a) * r, 1.6 + v * len]; }, 3, (u, v) => 0.1 + 0.9 * v, (u, v) => [k, v, u * 6.2832, rad(v)]);
  }
  return join(parts);
}

const VERT = /* glsl */ `
attribute vec2 aK; attribute vec4 aArm; varying vec2 vK; varying vec4 vArm;
uniform highp sampler2D uSpine; uniform vec4 uBody; // breath, fin beat, how wide the fins sweep, spare
vec3 sqPos; vec3 sqNrm;
vec4 spineAt(float x, float row){ return texelFetch(uSpine, ivec2(int(x), int(row + 0.5)), 0); }
void squidPose(vec3 p, vec3 n){
  sqPos = p; sqNrm = n; vK = aK; vArm = aArm;
  if (aK.x > 2.5) {
    float x = aArm.y * ${(NJ - 1).toFixed(1)}, i = min(floor(x), ${(NJ - 2).toFixed(1)}), f = x - i;
    vec3 a = spineAt(max(i - 1.0, 0.0), aArm.x).xyz, b = spineAt(i, aArm.x).xyz, c = spineAt(i + 1.0, aArm.x).xyz, d = spineAt(min(i + 2.0, ${(NJ - 1).toFixed(1)}), aArm.x).xyz;
    vec3 m1 = (c - a) * 0.5, m2 = (d - b) * 0.5; float f2 = f * f, f3 = f2 * f;
    vec3 P = (2.0 * f3 - 3.0 * f2 + 1.0) * b + (f3 - 2.0 * f2 + f) * m1 + (3.0 * f2 - 2.0 * f3) * c + (f3 - f2) * m2;
    vec3 T = normalize((6.0 * f2 - 6.0 * f) * (b - c) + (3.0 * f2 - 4.0 * f + 1.0) * m1 + (3.0 * f2 - 2.0 * f) * m2 + 1e-5);
    vec3 N = mix(spineAt(i + ${NJ.toFixed(1)}, aArm.x).xyz, spineAt(i + ${(NJ + 1).toFixed(1)}, aArm.x).xyz, f); N = normalize(N - T * dot(N, T) + 1e-5);
    vec3 B = cross(T, N), o = N * cos(aArm.z) + B * sin(aArm.z);
    // (flattened a little, with a keel down each side)
    float club = aArm.x > 7.5 ? smoothstep(0.86, 0.9, aArm.y) : 0.0;
    sqPos = P + (N * cos(aArm.z) * mix(0.86, 0.45, club) + B * sin(aArm.z) * (1.0 + 0.55 * club)) * aArm.w; sqNrm = o;
  } else if (aK.x > 0.5 && aK.x < 1.5) {
    // the fins ripple from front to back
    float v = aArm.y, u = aArm.x; float w = sin(uBody.y - u * 5.2) * uBody.z * v * v;
    sqPos.y += w; sqPos.x *= 1.0 - 0.06 * v * abs(w);
    sqNrm = normalize(n + vec3(0.0, 0.0, cos(uBody.y - u * 5.2) * uBody.z * v * 1.6 * sign(n.y)));
  } else if (aK.x < 0.5 && p.z < 0.4) {
    // the mantle fills and empties
    float k = smoothstep(0.35, -1.2, p.z) * smoothstep(-4.6, -3.2, p.z) + 0.35 * smoothstep(-0.6, 0.2, p.z);
    sqPos.xy *= 1.0 + uBody.x * k;
  }
}`;
const FRAG = /* glsl */ `
varying vec2 vK; varying vec4 vArm; ${GLSL_SOFT}
uniform vec4 uSkin; // how far the red has run (0..1), how bright the skin is, lid (0 shut, 1 open), pupil
uniform vec3 uGaze; uniform float uFront; uniform float uShine; // toward what it looks at, in its own frame; how far from the eye it has come out of the dark
float sqRed = 0.0; float sqEye = 0.0;`;
const DIFFUSE = /* glsl */ `
{
  vec3 q = vObj * 1.0; if (vK.x > 2.5) q = vec3(vArm.y * 6.0, vArm.z * 0.6, vArm.x * 3.7);
  float blot = vnoise(q.xy * 1.9 + q.z * 1.3) * 0.55 + vnoise(q.yz * 4.7 + 5.0) * 0.45;
  float grain = vnoise(q.xy * 23.0 + q.z * 17.0) * 0.6 + vnoise(q.zy * 41.0) * 0.4;
  // the red opens in spots, and the spots run together
  float run = clamp(uSkin.x * 1.9 - vK.y * 0.9, 0.0, 1.0);
  sqRed = smoothstep(blot * 0.75 + grain * 0.3, blot * 0.75 + grain * 0.3 + 0.22, run * 1.35);
  vec3 pale = mix(vec3(0.5, 0.45, 0.42), vec3(0.52, 0.33, 0.29), blot) * (0.8 + 0.3 * grain);
  vec3 red = mix(vec3(0.44, 0.05, 0.035), vec3(0.23, 0.02, 0.022), blot) * (0.75 + 0.5 * grain);
  vec3 c = mix(pale, red, sqRed);
  if (vK.x > 2.5) {
    // two rows of suckers down the inside
    float side = cos(vArm.z); float tn = vArm.x > 7.5 ? 1.0 : 0.0, on = smoothstep(0.35, 0.7, side) * mix(1.0, smoothstep(0.87, 0.9, vArm.y), tn);
    float row = sin(vArm.z) > 0.0 ? 0.0 : 0.5; vec2 cell = vec2((abs(sin(vArm.z)) - 0.34) * 2.6, fract(vArm.y * mix(46.0, 150.0, tn) + row) - 0.5);
    float ring = length(cell * vec2(1.0, 0.95)); float s = smoothstep(0.42, 0.36, ring), hole = smoothstep(0.2, 0.15, ring);
    c = mix(c, vec3(0.75, 0.68, 0.6), on * s * 0.8); c = mix(c, vec3(0.1, 0.03, 0.03), on * hole * 0.9);
    c = mix(c, c * 1.25 + 0.03, on * (1.0 - s) * 0.4);
  }
  if (vK.x > 1.5 && vK.x < 2.5) {
    vec3 d = normalize(vArm.xyz), g = normalize(uGaze * vec3(sign(vArm.x), 1.0, 1.0));
    float a = acos(clamp(dot(d, g), -1.0, 1.0)), w = atan(d.y - g.y, d.z - g.z);
    float iris = smoothstep(1.02, 0.96, a), pupil = smoothstep(uSkin.w + 0.03, uSkin.w - 0.03, a);
    float ray = vnoise(vec2(w * 9.0, a * 3.0)) * 0.6 + vnoise(vec2(w * 27.0, a * 8.0)) * 0.4;
    vec3 e = mix(vec3(0.05, 0.055, 0.06), mix(vec3(0.24, 0.12, 0.035), vec3(0.33, 0.31, 0.2), smoothstep(0.62, 0.97, a)) * (0.2 + 1.0 * ray), iris);
    e *= 1.0 - 0.75 * smoothstep(uSkin.w + 0.14, uSkin.w, a); // (the iris falls away toward the pupil)
    // the bottom of an eye made for the dark is a mirror: it gives back what light there is
    e = mix(e, vec3(0.02, 0.17, 0.15) * (0.25 + 0.75 * smoothstep(uSkin.w, 0.0, a)) * uShine, pupil);
    // the lid draws back like the ring of a purse
    float rim = vArm.w - uSkin.z * 1.32;
    float lid = smoothstep(-0.05, 0.02, rim);
    c = mix(e, c * (0.35 + 0.65 * smoothstep(0.0, 0.3, rim)), lid); sqEye = 1.0 - lid; sqRed *= lid;
  }
  diffuseColor.rgb = c;
}`;
const EMISSIVE = /* glsl */ `
{
  float ed = softEdge(vWNrm, vWPos, 1.7);
  vec3 glowC = mix(vec3(0.34, 0.42, 0.5), vec3(0.62, 0.055, 0.03), sqRed);
  float skin = 1.0 - sqEye;
  totalEmissiveRadiance += (diffuseColor.rgb * 0.045 + glowC * ed * ed * 0.12) * uSkin.y * skin;
  // an eye in the dark gives back whatever light there is
  totalEmissiveRadiance += diffuseColor.rgb * sqEye * uSkin.z * 0.8;
  gShow = max(smoothstep(uFront, uFront - 1.6, vK.x > 2.5 ? 1.2 + vK.y * 6.0 : distance(vObj, vec3(0.0, 0.0, 1.0))), sqEye * smoothstep(0.0, 0.2, uSkin.z));
}`;

const _t = new THREE.Vector3(), _u = new THREE.Vector3(), _w = new THREE.Vector3(), _m = new THREE.Matrix4();

export class Squid {
  constructor(fine) {
    this.data = new Float32Array(NJ * 2 * ROWS * 4);
    this.tex = new THREE.DataTexture(this.data, NJ * 2, ROWS, THREE.RGBAFormat, THREE.FloatType); this.tex.needsUpdate = true;
    this.show = { value: 0 };
    const u = (this.u = { uSpine: { value: this.tex }, uBody: { value: new THREE.Vector4(0, 0, 0.3, 0) }, uSkin: { value: new THREE.Vector4(0, 1, 0, 0.42) }, uGaze: { value: new THREE.Vector3(1, 0, 0) }, uFront: { value: 40 }, uShine: { value: 1 } });
    this.mat = deepMaterial({ color: 0xffffff, roughness: 0.32, side: THREE.DoubleSide }, {
      key: 'deepsquid', rim: 0, show: this.show, uniforms: u, vertexHead: VERT, vertexNormal: 'squidPose(position, objectNormal); objectNormal = sqNrm;', vertexTransform: 'transformed = sqPos;',
      fragHead: FRAG, fragDiffuse: DIFFUSE, fragEmissive: EMISSIVE, fragRoughness: 'if (sqEye > 0.5) roughnessFactor = 0.06;',
    });
    this.mesh = quiet(new THREE.Mesh(geometry(fine), this.mat)); this.mesh.name = 'giant squid'; this.mesh.frustumCulled = false; this.mesh.visible = false;
    this.mesh.scale.setScalar(SIZE);
    // where the arms are headed: [open 0..1, streaming 0..1, curl of the tips, restlessness]
    this.pose = { open: 0, curl: 0.4, wild: 0.5, sweep: new THREE.Vector3(), reach: [null, null], stretch: 1 };
    this.look = new THREE.Vector3();
    this.breath = 0; this.fin = 0;
  }
  eye(side, out) { return out.set(EYE.x * side * 1.1, EYE.y, EYE.z).applyMatrix4(this.mesh.matrixWorld); }

  // The spines, in the animal's own frame. Each arm bends in the plane that holds its own outward direction, and a little across it.
  arms(time) {
    const D = this.data, P = this.pose, o = P.open;
    for (let k = 0; k < ARMS; k++) {
      const a = ((k + 0.5) / ARMS) * 6.2832 + 0.02, ox = Math.cos(a), oy = Math.sin(a), qx = -oy, qy = ox, len = 5.6 + 0.9 * Math.sin(k * 2.4 + 1), ds = len / (NJ - 1), ph = k * 1.7;
      let x = ox * 0.24, y = oy * 0.24, z = 1.62;
      for (let i = 0; i < NJ; i++) {
        const s = i / (NJ - 1), w = P.wild;
        // streaming: together in a long tail, tips loose. Open: out like the ribs of an umbrella, then forward again, the tips rolled back
        const stream = 0.1 * (1 - s) - 0.14 * s + w * (0.1 + 0.5 * s * s) * Math.sin(time * 0.9 - s * 5.2 + ph);
        const wide = 1.15 * Math.sin(Math.min(1, s * 2.4) * 1.5708) - 0.9 * smoothstep(0.25, 0.7, s) + (1.2 + 2.9 * P.curl) * Math.pow(Math.max(0, s - 0.55) / 0.45, 1.6) * (0.75 + 0.35 * Math.sin(time * 0.5 + ph)) + w * 0.26 * Math.sin(time * 0.75 - s * 4 + ph);
        const al = lerp(stream, wide, o), be = w * (0.12 + 0.4 * s) * Math.sin(time * 0.62 - s * 3.6 + ph * 2.1) * (1 - 0.4 * o);
        const ca = Math.cos(al), sa = Math.sin(al), cb = Math.cos(be), sb = Math.sin(be);
        const dx = ox * sa * cb + qx * sb + P.sweep.x * s * 1.1, dy = oy * sa * cb + qy * sb + P.sweep.y * s * 1.1, dz = ca * cb + P.sweep.z * s;
        const j = (k * NJ * 2 + i) * 4, n = j + NJ * 4, l = Math.hypot(dx, dy, dz) || 1;
        D[j] = x; D[j + 1] = y; D[j + 2] = z;
        D[n] = -ox * ca; D[n + 1] = -oy * ca; D[n + 2] = sa; // (the suckers face inward)
        x += (dx / l) * ds; y += (dy / l) * ds; z += (dz / l) * ds;
      }
    }
    // the two tentacles: long threads that trail, or stretch out toward something
    for (let h = 0; h < 2; h++) {
      const sd = h ? 1 : -1, k = ARMS + h, r = P.reach[h], g = r ? r.k : 0, L = 14.5 * P.stretch;
      for (let i = 0; i < NJ; i++) {
        const s = i / (NJ - 1), j = (k * NJ * 2 + i) * 4, n = j + NJ * 4;
        const tx = sd * (0.2 + 0.5 * Math.sin(s * 2.2) + 0.7 * s * s) + P.sweep.x * L * s * s * 0.8 + 0.55 * s * Math.sin(time * 0.55 - s * 6 + h * 2) + sd * o * 3.4 * Math.sin(s * 2.3), ty = -0.1 - 1.1 * s * s + P.sweep.y * L * s * s * 0.8 + 0.5 * s * Math.sin(time * 0.47 - s * 5 + h * 3) - o * (3.4 * s - 2.6 * s * s * s), tz = 1.62 + L * s * (1 - o * (0.35 + 0.42 * s));
        let x = tx, y = ty, z = tz;
        if (g > 0) {
          // along a slack curve to where it wants to touch
          const e = r.at, u = 1 - s, b1 = 3 * u * u * s, b2 = 3 * u * s * s, b3 = s * s * s, m = Math.hypot(e.x, e.y, e.z - 1.6);
          const rx = sd * 0.2 * u * u * u + sd * m * 0.12 * b1 + (e.x + sd * 0.4) * b2 + e.x * b3, ry = m * 0.1 * b1 + (e.y + m * 0.16) * b2 + e.y * b3 + 0.12 * Math.sin(time * 1.1 - s * 7) * Math.sin(s * 3.1), rz = 1.62 * u * u * u + (1.6 + m * 0.35) * b1 + lerp(1.6, e.z, 0.72) * b2 + e.z * b3;
          x = lerp(x, rx, g); y = lerp(y, ry, g); z = lerp(z, rz, g);
        }
        D[j] = x; D[j + 1] = y; D[j + 2] = z; D[n] = -sd * 0.4; D[n + 1] = -0.9; D[n + 2] = 0;
      }
    }
    this.tex.needsUpdate = true;
  }
  // dt seconds of living: breathing, fins, eyes on `at` (a place in the world)
  live(dt, time, at, effort = 0.4) {
    const U = this.u, m = this.mesh;
    m.updateMatrixWorld();
    this.breath += dt * lerp(0.9, 2.6, effort); this.fin += dt * lerp(2.2, 6.5, effort);
    const b = Math.sin(this.breath); U.uBody.value.set((b > 0 ? b * 0.075 : b * 0.05) * lerp(0.6, 1.7, effort), this.fin, lerp(0.22, 0.42, effort), 0);
    if (at) {
      _t.copy(at).applyMatrix4(_m.copy(m.matrixWorld).invert());
      const g = this.look, sd = _t.x > 0 ? 1 : -1; _t.x = Math.abs(_t.x); _t.sub(_u.set(EYE.x, EYE.y, EYE.z)).normalize();
      if (_t.x < 0.55) { _t.x = 0.55; _t.normalize(); } // (an eye can only turn so far)
      g.lerp(_t, 1 - Math.exp(-3 * dt)); U.uGaze.value.copy(g).normalize(); this.side = sd;
    }
    this.arms(time);
  }
}
