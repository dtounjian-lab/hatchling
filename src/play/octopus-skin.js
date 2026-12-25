// The skin of the octopus, and the shapes it is stretched over.
//
//   colour    every state of mind is a palette (MOODS): a base, a pigment in thousands of small sacs, and pale patches, with
//             how prickly and how glossy. A new one does not fade in: it runs over him as a front, from the crown down over
//             his face and out along the arms, each sac opening in its own moment (uFront against vD)
//   texture   spikes are vertices of the mantle: cold skin stands up in points, warm skin lies smooth
//   arms      one mesh for all eight. A small table of numbers (uSpine: 16 places along each arm) says where they are
import * as THREE from 'three';
import { std } from '../core/shared.js';
import { mulberry32, smoothstep } from '../core/util.js';

export const ARMS = 8, NODES = 16, ARM = 3.5; // how many, places along each, how long
export const EYE = { x: 0.37, y: 0.5, z: 0.3, r: 0.215 }; // where the right one sits on his head (the left is its mirror)
export const CROWN = [1.93, -0.3]; // the top of his mantle, where a hat goes (y, z)

// base, pigment, pale patches; then: how blotchy, how prickly, how rough, how much of its own light it gives back
const mood = (a, b, c, blotch, prickle, rough, glow) => ({ c: [a, b, c].map((h) => new THREE.Color(h)), p: new THREE.Vector4(blotch, prickle, rough, glow) });
export const MOODS = {
  idle: mood('#96512f', '#47190f', '#c99a70', 0.85, 0.32, 0.55, 0.1),
  cold: mood('#dfe3de', '#8b9ba3', '#ffffff', 0.45, 1, 0.85, 0.1), // nothing right
  cool: mood('#b8a088', '#6d5040', '#d9c8ae', 0.9, 0.62, 0.7, 0.06), // one thing
  warm: mood('#d0601f', '#7d2508', '#ec9a4c', 0.6, 0.18, 0.42, 0.16), // two
  hot: mood('#c01508', '#6e0508', '#e8330f', 0.22, 0, 0.26, 0.26), // three
  bliss: mood('#c81c10', '#780a10', '#ff8038', 0.35, 0, 0.24, 0.3),
  huff: mood('#6b2f1c', '#1f0907', '#b5835c', 0.7, 0.75, 0.6, 0.05), // offended
};

const spline = (K, v) => { // [[at, value], ...], smooth through all of them
  let i = 0; while (i < K.length - 2 && v > K[i + 1][0]) i++;
  const a = K[Math.max(0, i - 1)], b = K[i], c = K[i + 1], d = K[Math.min(K.length - 1, i + 2)], h = c[0] - b[0], t = (v - b[0]) / h;
  const m0 = ((c[1] - a[1]) / (c[0] - a[0])) * h, m1 = ((d[1] - b[1]) / (d[0] - b[0])) * h, t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * b[1] + (t3 - 2 * t2 + t) * m0 + (-2 * t3 + 3 * t2) * c[1] + (t3 - t2) * m1;
};
const Y = [[0, -0.42], [0.08, -0.12], [0.16, 0.06], [0.28, 0.3], [0.4, 0.54], [0.5, 0.74], [0.62, 1.0], [0.76, 1.36], [0.88, 1.7], [0.96, 1.91], [1, 1.97]];
const R = [[0, 0.5], [0.08, 0.56], [0.16, 0.6], [0.28, 0.54], [0.4, 0.52], [0.5, 0.5], [0.62, 0.63], [0.76, 0.75], [0.88, 0.6], [0.96, 0.3], [1, 0]];
const Z = [[0, 0], [0.28, 0.06], [0.45, 0.02], [0.62, -0.12], [0.8, -0.24], [1, -0.32]]; // (he leans back a little, as one does who is hard to please)

// Head and mantle in one skin
export function bodyGeometry() {
  const U = 132, V = 104, pos = new Float32Array(U * (V + 1) * 3), idx = [], p = new THREE.Vector3(), n = new THREE.Vector3(), r = mulberry32(41);
  for (let j = 0; j <= V; j++) {
    const v = j / V, y = spline(Y, v), rad = Math.max(0, spline(R, v)), z = spline(Z, v);
    for (let i = 0; i < U; i++) {
      const a = (i / U) * Math.PI * 2, s = Math.sin(a), c = Math.cos(a);
      // (a face is flatter than a barrel, and the mantle is a bag: fuller at the back)
      const bag = smoothstep(0.55, 0.75, v), wide = 1 + 0.07 * (1 - bag) * Math.abs(s), deep = c > 0 ? 0.94 : 0.96 + 0.1 * bag;
      p.set(s * rad * wide, y, z + c * rad * deep);
      // the turrets his eyes sit on
      for (const q of [1, -1]) {
        const dx = p.x - q * EYE.x, dy = p.y - EYE.y, dz = p.z - EYE.z, d = Math.sqrt(dx * dx + dy * dy * 0.85 + dz * dz), k = Math.exp(-((d / 0.3) ** 2)) * 0.15;
        p.x += q * k * 0.75; p.y += k * 0.5; p.z += k * 0.7;
      }
      pos.set([p.x, p.y, p.z], (j * U + i) * 3);
      if (j < V) { const o = j * U + i, e = j * U + ((i + 1) % U); idx.push(o, e, o + U, e, e + U, o + U); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  const N = g.attributes.normal, count = pos.length / 3;
  // the points his skin can stand up in, none on the eyes, and one tall horn over each of them
  const S = [];
  for (let t = 0; t < 9000 && S.length < 430; t++) {
    const i = Math.floor(r() * count); p.fromArray(pos, i * 3);
    if (p.y < 0.02 || p.y > 1.86) continue;
    if (Math.hypot(Math.abs(p.x) - EYE.x - 0.08, p.y - EYE.y - 0.04, p.z - EYE.z - 0.12) < 0.33) continue;
    const w = 0.05 + r() * 0.045; if (S.some((q) => Math.hypot(q[0] - p.x, q[1] - p.y, q[2] - p.z) < (q[3] + w) * 0.85)) continue;
    S.push([p.x, p.y, p.z, w, 0.05 + 0.09 * r()]);
  }
  const spike = new Float32Array(count), out = pos.slice();
  for (let i = 0; i < count; i++) {
    p.fromArray(pos, i * 3); let h = 0;
    for (const q of S) { const d = Math.hypot(q[0] - p.x, q[1] - p.y, q[2] - p.z); if (d < q[3]) h = Math.max(h, q[4] * (1 - d / q[3]) ** 1.25); }
    for (const q of [1, -1]) { const d = Math.hypot(p.x - q * (EYE.x + 0.02), p.y - EYE.y - 0.35, p.z - EYE.z + 0.02); if (d < 0.13) h = Math.max(h, 0.26 * (1 - d / 0.13) ** 1.1); }
    spike[i] = h; n.fromBufferAttribute(N, i); out[i * 3] += n.x * h; out[i * 3 + 1] += n.y * h; out[i * 3 + 2] += n.z * h;
  }
  const g2 = new THREE.BufferGeometry(); g2.setAttribute('position', new THREE.BufferAttribute(out, 3)); g2.setIndex(idx); g2.computeVertexNormals();
  g.setAttribute('aNrm', g2.attributes.normal);
  // x: how tall a spike stands here, y: how much of this is mantle (it breathes), z: how late the front gets here
  const info = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) { const y = pos[i * 3 + 1]; info.set([spike[i], smoothstep(0.75, 1.15, y), (1.97 - y) / 2.2], i * 3); }
  g.setAttribute('aInfo', new THREE.BufferAttribute(info, 3));
  return g;
}

// how thick an arm is along its length
const thick = (s) => 0.185 * (1 - s) ** 0.85 + 0.014;
// All eight arms and their suckers. position: across the arm, toward the suckers and along it, in thicknesses. aArm: which one, how far along
export function armGeometry() {
  const P = [], N = [], A = [], idx = [], RINGS = 46, RAD = 11, r = mulberry32(7), S = [];
  for (let a = 0; a < ARMS; a++) {
    const base = P.length / 3;
    for (let j = 0; j <= RINGS; j++) for (let i = 0; i < RAD; i++) {
      const s = (j / RINGS) ** 0.92, w = (i / RAD) * Math.PI * 2, c = Math.cos(w), d = Math.sin(w), flat = d > 0 ? 0.82 : 1; // (d > 0: the side the suckers are on)
      P.push(c, d * flat, 0); N.push(c, d / flat, 0.05); A.push(a, s, d); S.push(d < 0.3 && s < 0.75 ? Math.max(0, r() - 0.62) * 1.1 : 0);
      if (j < RINGS) { const o = base + j * RAD + i, e = base + j * RAD + ((i + 1) % RAD); idx.push(o, e, o + RAD, e, e + RAD, o + RAD); }
    }
    // the suckers: two rows, small cups that get smaller
    const SEG = 9, prof = [[0.36, -0.12, 1, 0.1], [0.42, 0.16, 0.75, 0.65], [0.28, 0.2, -0.3, 0.95], [0.1, 0.02, -0.5, 0.8]]; // [radius, height, normal out, normal up]
    for (let k = 0; k < 30; k++) {
      const s = 0.07 + 0.9 * (k / 30) ** 0.86, side = k % 2 ? 1 : -1, o = P.length / 3;
      for (const [q, h, nx, ny] of prof) for (let i = 0; i < SEG; i++) { const w = (i / SEG) * Math.PI * 2, c = Math.cos(w), d = Math.sin(w); P.push(side * 0.43 + c * q, 0.74 + h, d * q); N.push(c * nx, ny, d * nx); A.push(a, s, 2 + (q < 0.3 ? 1 : 0)); S.push(0); }
      for (let j = 0; j < prof.length - 1; j++) for (let i = 0; i < SEG; i++) { const e = (i + 1) % SEG, p0 = o + j * SEG; idx.push(p0 + i, p0 + SEG + i, p0 + e, p0 + e, p0 + SEG + i, p0 + SEG + e); }
      const c = P.length / 3; P.push(side * 0.43, 0.74, 0); N.push(0, 1, 0); A.push(a, s, 3); S.push(0);
      for (let i = 0; i < SEG; i++) idx.push(o + 3 * SEG + i, c, o + 3 * SEG + ((i + 1) % SEG));
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.setAttribute('aArm', new THREE.Float32BufferAttribute(A, 3)); g.setAttribute('aSpk', new THREE.Float32BufferAttribute(S, 1)); g.setIndex(idx);
  return g;
}

// ---------------------------------------------------------------- the material
export function skinUniforms() {
  const c = (h) => new THREE.Color(h), M = MOODS.idle;
  return {
    uA0: { value: M.c[0].clone() }, uA1: { value: M.c[1].clone() }, uA2: { value: M.c[2].clone() }, uAp: { value: M.p.clone() },
    uB0: { value: M.c[0].clone() }, uB1: { value: M.c[1].clone() }, uB2: { value: M.c[2].clone() }, uBp: { value: M.p.clone() },
    uFront: { value: 9 }, uBliss: { value: 0 }, uBreath: { value: 0 }, uLift: { value: c('#000000') },
    uSpine: { value: null },
  };
}
const HEAD = /* glsl */ `
uniform vec3 uA0; uniform vec3 uA1; uniform vec3 uA2; uniform vec3 uB0; uniform vec3 uB1; uniform vec3 uB2; uniform vec4 uAp; uniform vec4 uBp; uniform float uFront; uniform float uBliss;
varying vec3 vSk; varying vec2 vInfo;
`;
const SKIN = /* glsl */ `
vec4 oPar; vec2 oCel; float oRel;
vec3 octoSkin(){
  vec3 q = vSk;
  oCel = voronoi3(q * 15.0);
  float n1 = fbm2(q.xy * 2.9 + q.z * 2.3), n2 = vnoise(q.yz * 7.0 + q.x * 5.0), id = clamp((oCel.y - 0.5) * 1.5, 0.0, 1.0);
  float k = smoothstep(0.0, 0.42, uFront - vInfo.x + (n1 - 0.45) * 0.6 + (id - 0.5) * 0.4);
  oPar = mix(uAp, uBp, k);
  vec3 base = mix(uA0, uB0, k), pig = mix(uA1, uB1, k), pale = mix(uA2, uB2, k);
  float n3 = fbm2(q.zy * 8.5 + q.x * 6.0); float mot = smoothstep(0.26, 0.5, n1 + (n2 - 0.5) * 0.3 + (n3 - 0.45) * 0.25);
  vec3 c = mix(base, pale, (1.0 - mot) * oPar.x * 0.75) * (0.72 + 0.56 * n3);
  oRel = fbm2(q.xz * 5.5 + q.y * 7.0) * 0.6 + n3 * 0.4;
  // the sacs: open wide where the skin is dark, pin pricks where it is pale
  float sac = smoothstep(0.62, 0.2, oCel.x + (1.0 - mot) * 0.24);
  c = mix(c, pig, sac * (0.3 + 0.45 * mot) * (0.55 + 0.45 * oPar.x));
  c = mix(c, pig, smoothstep(0.62, 0.85, n1) * oPar.x * 0.55);
  // (where the front is passing, everything opens at once: a dark, quick shiver)
  float e = k * (1.0 - k) * 4.0; c = mix(c, uB1 * 0.7, e * 0.55);
  // pleased: slow clouds of light go over him
  float w = 0.5 + 0.5 * sin(vInfo.x * 8.0 - uTime * 3.2 + n1 * 3.0); c = mix(c, pale, w * w * uBliss * 0.6);
  return c;
}`;
const FRAG = {
  normal: /* glsl */ `{
    float hg = (0.5 - oCel.x) * (0.005 + 0.014 * oPar.y) + (oRel - 0.5) * (0.03 + 0.05 * oPar.y);
    vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition); vec3 r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1);
    vec3 gr = sign(det) * (dFdx(hg) * r1 + dFdy(hg) * r2); normal = normalize(abs(det) * normal - gr);
  }`,
  // (red dies first in the sea: he gives a little of it back himself, or warm could not be told from cold ten strokes away)
  glow: 'totalEmissiveRadiance += diffuseColor.rgb * oPar.w * (0.25 + 0.75 * uDay);',
};
const vertexSkin = 'varying vec3 vSk; varying vec2 vInfo; uniform float uFront; uniform vec4 uAp; uniform vec4 uBp;';

export function bodyMaterial(U) {
  return std({ color: 0xffffff, roughness: 0.6, envMapIntensity: 0.6 }, {
    key: 'octoBody', uniforms: U, caustics: 0.55, rim: 0.2,
    vertexHead: `attribute vec3 aNrm; attribute vec3 aInfo; uniform float uBreath; ${vertexSkin}`,
    vertexNormal: 'float oPr = mix(uAp.y, uBp.y, smoothstep(0.0, 0.42, uFront - aInfo.z)); objectNormal = normalize(mix(objectNormal, aNrm, oPr));',
    vertexTransform: 'transformed += normal * (aInfo.x * oPr + aInfo.y * uBreath); vSk = position; vInfo = vec2(aInfo.z, 0.0);',
    fragHead: HEAD + SKIN, fragDiffuse: 'diffuseColor.rgb = octoSkin();', fragRoughness: 'roughnessFactor = oPar.z;', fragNormal: FRAG.normal, fragEmissive: FRAG.glow,
  });
}
// (lids, the funnel: small things in the same skin. uAt: where on him they are, so the front reaches them when it should)
export function patchSkinMaterial(U, at) {
  return std({ color: 0xffffff, roughness: 0.6, side: THREE.DoubleSide, envMapIntensity: 0.6 }, {
    key: 'octoBit', uniforms: { ...U, uAt: { value: at } }, caustics: 0.4, rim: 0.2, vertexHead: `uniform vec4 uAt; ${vertexSkin}`,
    vertexTransform: 'vSk = position * uAt.w + uAt.xyz; vInfo = vec2((1.97 - uAt.y) / 2.2, 0.0);',
    fragHead: HEAD + SKIN, fragDiffuse: 'diffuseColor.rgb = octoSkin() * 0.92;', fragRoughness: 'roughnessFactor = oPar.z;', fragNormal: FRAG.normal, fragEmissive: FRAG.glow,
  });
}
export function armMaterial(U) {
  return std({ color: 0xffffff, roughness: 0.6, envMapIntensity: 0.6 }, {
    key: 'octoArm', uniforms: U, caustics: 0.55, rim: 0.2,
    vertexHead: /* glsl */ `attribute vec3 aArm; attribute float aSpk; uniform highp sampler2D uSpine; ${vertexSkin}
      vec4 oNode(int i, int row){ return texelFetch(uSpine, ivec2(clamp(i, 0, ${NODES - 1}), row), 0); }`,
    vertexNormal: /* glsl */ `
      float oF = aArm.y * ${(NODES - 1).toFixed(1)}; int oI = int(floor(oF)), oR = int(aArm.x + 0.5) * 2; float oT = oF - float(oI);
      vec4 p0 = oNode(oI - 1, oR), p1 = oNode(oI, oR), p2 = oNode(oI + 1, oR), p3 = oNode(oI + 2, oR);
      if (oI == 0) p0.xyz = p1.xyz * 2.0 - p2.xyz;
      if (oI + 2 > ${NODES - 1}) p3.xyz = p2.xyz * 2.0 - p1.xyz;
      if (oI + 1 > ${NODES - 1}) p2.xyz = p1.xyz * 2.0 - p0.xyz;
      vec3 oC = 0.5 * (2.0 * p1.xyz + (p2.xyz - p0.xyz) * oT + (2.0 * p0.xyz - 5.0 * p1.xyz + 4.0 * p2.xyz - p3.xyz) * oT * oT + (3.0 * p1.xyz - p0.xyz - 3.0 * p2.xyz + p3.xyz) * oT * oT * oT);
      vec3 oTn = normalize((p2.xyz - p0.xyz) + (4.0 * p0.xyz - 10.0 * p1.xyz + 8.0 * p2.xyz - 2.0 * p3.xyz) * oT + 3.0 * (3.0 * p1.xyz - p0.xyz - 3.0 * p2.xyz + p3.xyz) * oT * oT + vec3(1e-5));
      vec3 oD = normalize(mix(oNode(oI, oR + 1).xyz, oNode(oI + 1, oR + 1).xyz, oT)); oD = normalize(oD - oTn * dot(oD, oTn));
      vec3 oB = cross(oD, oTn);
      float oW = mix(p1.w, oNode(oI + 1, oR).w, oT);
      objectNormal = normalize(oB * normal.x + oD * normal.y + oTn * normal.z);`,
    vertexTransform: /* glsl */ `
      vInfo = vec2(0.85 + aArm.y * 1.35, aArm.z);
      float oPr = mix(uAp.y, uBp.y, smoothstep(0.0, 0.42, uFront - vInfo.x));
      transformed = oC + (oB * position.x + oD * position.y + oTn * position.z) * oW * (1.0 + aSpk * oPr);
      vSk = vec3(position.x * 0.16 + aArm.x * 3.1, aArm.y * 3.3, position.y * 0.16);`,
    fragHead: HEAD + SKIN,
    fragDiffuse: /* glsl */ `diffuseColor.rgb = octoSkin();
      // pale beneath, and the cups paler still with a dark well
      float un = vInfo.y > 1.5 ? 1.0 : smoothstep(0.25, 0.75, vInfo.y); vec3 pl = mix(mix(uA2, uB2, 0.5), vec3(0.62, 0.4, 0.3), 0.6);
      diffuseColor.rgb = mix(diffuseColor.rgb, pl, un * 0.72); if (vInfo.y > 1.5) diffuseColor.rgb *= mix(0.95, 0.4, smoothstep(2.0, 3.0, vInfo.y));`,
    fragRoughness: 'roughnessFactor = oPar.z;', fragNormal: FRAG.normal, fragEmissive: FRAG.glow,
  });
}
export { thick };

// ---------------------------------------------------------------- the eyes
// Gold, with a slot for a pupil that stays level whatever he does with his head (as theirs do). uPupil: half its width and half its height
export function eyeMaterial() {
  const u = { uPupil: { value: new THREE.Vector2(0.52, 0.13) }, uGold: { value: 1 } };
  const m = std({ color: 0xffffff, roughness: 0.12, envMapIntensity: 0.9 }, {
    key: 'octoEye', uniforms: u, caustics: 0.15, rim: 0,
    fragHead: 'uniform vec2 uPupil; uniform float uGold;',
    fragDiffuse: /* glsl */ `{
      vec3 d = normalize(vObj); float r = length(d.xy), a = atan(d.y, d.x), f = vnoise(vec2(a * 9.0, r * 5.0)), f2 = vnoise(vec2(a * 26.0, r * 9.0));
      vec3 iris = mix(vec3(0.62, 0.24, 0.03), vec3(0.95, 0.52, 0.12), smoothstep(0.15, 0.6, r) * (0.55 + 0.6 * f)); iris = mix(iris, vec3(0.24, 0.1, 0.03), f2 * 0.4);
      vec3 c = mix(iris, vec3(0.05, 0.02, 0.015), smoothstep(0.74, 0.82, r)); c = mix(c, vec3(0.78, 0.7, 0.6), smoothstep(0.84, 0.9, r)); if (d.z < 0.0) c = vec3(0.5, 0.42, 0.36);
      // (the slot sags a little in the middle, like a heavy eyelid's idea of a smile)
      vec2 q = abs(vec2(d.x, d.y + 0.05 - 0.1 * d.x * d.x)); float rad = min(uPupil.x, uPupil.y) * 0.95; vec2 e = q - uPupil + rad; float sd = length(max(e, 0.0)) + min(max(e.x, e.y), 0.0) - rad;
      float ink = d.z > 0.0 ? smoothstep(0.035, -0.02, sd) : 0.0; c = mix(c, c * 0.35, d.z > 0.0 ? smoothstep(0.12, 0.0, sd) * 0.6 : 0.0);
      diffuseColor.rgb = mix(c, vec3(0.004), ink);
    }`,
    // (a living eye always has a light in it, wherever the sun is)
    fragEmissive: '{ vec3 Ve = normalize(cameraPosition - vWPos), Hl = normalize(Ve + vec3(0.25, 0.75, 0.0)); float g = max(dot(normalize(vWNrm), Hl), 0.0); totalEmissiveRadiance += vec3(0.85, 0.95, 0.95) * smoothstep(0.984, 0.992, g) * 0.75 + diffuseColor.rgb * 0.12 * uDay; }',
  });
  m.userData.pupil = u.uPupil.value;
  return m;
}

// ---------------------------------------------------------------- the jar
// An olive jar off some galleon: thrown on a slow wheel, four hundred years under water
export const JAR = [[0, 0], [0.3, 0.01], [0.56, 0.1], [0.82, 0.36], [0.98, 0.72], [1.0, 1.0], [0.9, 1.3], [0.76, 1.48], [0.68, 1.56], [0.67, 1.62], [0.78, 1.67], [0.82, 1.74], [0.78, 1.81], [0.67, 1.83], [0.6, 1.76], [0.61, 1.6], [0.72, 1.44], [0.8, 1.2], [0.7, 0.8]];
export const RIM = 1.8;
export const jarR = (y) => { for (let i = 1; i < 14; i++) if (y <= JAR[i][1]) { const a = JAR[i - 1], b = JAR[i], t = (y - a[1]) / Math.max(1e-3, b[1] - a[1]); return a[0] + (b[0] - a[0]) * t; } return 0.6; };
export function jarMesh() {
  const curve = new THREE.CatmullRomCurve3(JAR.map(([x, y]) => new THREE.Vector3(x, y, 0)), false, 'centripetal'), g = new THREE.LatheGeometry(curve.getPoints(110).map((p) => new THREE.Vector2(Math.max(0, p.x), p.y)), 64), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(z, x), k = 1 + 0.006 * Math.sin(y * 58) + 0.014 * Math.sin(a * 2 + 1) + 0.008 * Math.sin(a * 3 + y * 4);
    // (a bite out of the lip, where it met the reef)
    const bite = Math.exp(-(((a - 2.2) / 0.2) ** 2)) * smoothstep(1.62, 1.76, y) * 0.16;
    p.setXYZ(i, x * k, y - bite, z * k);
  }
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, std({ color: 0xffffff, roughness: 0.9, side: THREE.DoubleSide }, {
    key: 'octoJar', caustics: 0.75, rim: 0.05, detail: { scale: 14, strength: 0.05, far: 18 },
    fragDiffuse: /* glsl */ `{
      vec3 q = vObj; vec2 w = vec2(atan(q.z, q.x) * 1.6, q.y * 1.9); float up = clamp(normalize(vWNrm).y, 0.0, 1.0), n = fbm2(w * 1.5 + 3.0), n2 = fbm2(w * 3.4), n3 = vnoise(w * 19.0);
      vec3 clay = mix(vec3(0.4, 0.13, 0.05), vec3(0.62, 0.26, 0.11), n); clay *= 0.86 + 0.14 * sin(q.y * 58.0);
      // lime, then algae where the light falls, then a pink crust round the foot
      float lime = smoothstep(0.58, 0.74, n2 + 0.12 * n3), alg = smoothstep(0.42, 0.75, n + up * 0.3 + 0.12 * n3 - 0.08);
      clay = mix(clay, vec3(0.46, 0.4, 0.3), lime * 0.55); clay = mix(clay, vec3(0.16, 0.17, 0.06), alg * 0.5); clay = mix(clay, vec3(0.5, 0.2, 0.24), smoothstep(0.55, 0.05, q.y) * smoothstep(0.4, 0.6, n2) * 0.6);
      float inside = smoothstep(0.69, 0.55, length(q.xz)) * smoothstep(1.9, 1.5, q.y) * step(0.3, q.y); clay *= mix(1.0, 0.12, inside);
      diffuseColor.rgb = clay;
    }`,
    fragEmissive: 'totalEmissiveRadiance += diffuseColor.rgb * vec3(0.16, 0.07, 0.05) * uDay;',
  }));
  m.name = 'octopus:jar'; m.castShadow = m.receiveShadow = true; m.userData.shadowDone = true; m.userData.shadowCast = 1;
  return m;
}
