// What the place and the creatures of the deep are made with: the glow far out in the dark, a rock, a skin with light
// under it, and a few ways to build smooth bodies.
//
// Down there light is what gives a thing its shape. Three kinds of it are used, and none of them is a lamp: the glow
// (painted into the water behind everything, so whatever swims in front of it is a silhouette), the faint blue from
// above, and what an animal makes itself. `uShow` says how far a creature has come out of the dark: at 0 it is exactly
// the color of the water around it, and only what is behind it gives it away.
import * as THREE from 'three';
import { std, U, GLSL_NOISE, GLSL_WATERFOG, FOG_UNIFORMS } from '../core/shared.js';

// ---------------------------------------------------------------- the glow
export const GLOW = {
  uDGlow: { value: new THREE.Vector4(0, 0, -1, 0) }, // toward it from the lens, and how strong it is
  uDGlowB: { value: new THREE.Vector4(0.62, 0.26, 0, 0) }, // half its width and height
  uDGlowC: { value: new THREE.Color(0.03, 0.3, 0.34) }, // its heart
  uDGlowE: { value: new THREE.Color(0.02, 0.06, 0.3) }, // and its edge
};
export const GLSL_GLOW = /* glsl */ `
uniform vec4 uDGlow; uniform vec4 uDGlowB; uniform vec3 uDGlowC; uniform vec3 uDGlowE;
vec3 deepGlow(vec3 d, float t){
  if (uDGlow.w < 0.001) return vec3(0.0);
  float f = dot(d, uDGlow.xyz); if (f < 0.05) return vec3(0.0);
  vec3 r = normalize(vec3(uDGlow.z, 0.0, -uDGlow.x));
  vec2 q = vec2(dot(d, r) / uDGlowB.x, (d.y - uDGlow.y) / uDGlowB.y);
  // it hangs in the water like breath: long soft billows, slowly on the move
  vec2 w = q * vec2(1.3, 1.0) + vec2(t * 0.011, -t * 0.006);
  float n = vnoise(w * 1.7) * 0.6 + vnoise(w * 3.9 + 7.3) * 0.28 + vnoise(w * 9.0 + 3.1) * 0.12;
  float e = dot(q, q) * (0.72 + 0.7 * (1.0 - n));
  float core = exp(-e * 2.1), halo = exp(-e * 0.62);
  return (uDGlowC * core * (0.55 + 0.9 * n) + uDGlowE * halo) * uDGlow.w * smoothstep(0.05, 0.4, f);
}`;
// The water behind everything (atmosphere.js draws it on a dome) learns to glow: no draw call, no layer of its own
export function glowInDome(atmos) {
  const m = atmos.dome.material;
  Object.assign(m.uniforms, GLOW, { uTime: U.uTime });
  m.fragmentShader = `uniform vec3 uMid; uniform float uTime; varying vec3 vDir; ${GLSL_NOISE} ${GLSL_WATERFOG} ${GLSL_GLOW} void main(){ vec3 d = normalize(vDir); gl_FragColor = vec4(waterFogColor(uMid, d) + deepGlow(d, uTime), 1.0); }`;
  m.needsUpdate = true;
}
// and so does the seabed: what lies beyond the glow is lost in it, instead of standing black in front of it
export function glowOver(m, near, far) {
  const patch = m.onBeforeCompile, key = m.customProgramCacheKey;
  m.onBeforeCompile = (sh, r) => {
    patch(sh, r); Object.assign(sh.uniforms, GLOW);
    sh.fragmentShader = sh.fragmentShader.replace('#include <fog_pars_fragment>', `#include <fog_pars_fragment>\n${GLSL_GLOW}`)
      .replace('#include <fog_fragment>', `#include <fog_fragment>\n if (uDGlow.w > 0.001) { float dD = length(vFogDir); gl_FragColor.rgb += deepGlow(vFogDir / max(dD, 1e-4), uTime) * smoothstep(${near.toFixed(1)}, ${far.toFixed(1)}, dD); }`);
  };
  m.customProgramCacheKey = () => key() + '_glow';
}
// Far below, the surface is not a shining window any more: it goes over into the water in front of it, and can then be left out
export const NOSKY = { uDeepDark: { value: 0 } };
export function surfaceLost(m) {
  const patch = m.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => {
    patch.call(m, sh, r); Object.assign(sh.uniforms, NOSKY);
    const at = sh.fragmentShader.lastIndexOf('#include <fog_fragment>');
    sh.fragmentShader = 'uniform float uDeepDark;\n' + sh.fragmentShader.slice(0, at) + '#include <fog_fragment>\n if (uDeepDark > 0.0) { vec3 dV = normalize(vFogDir); gl_FragColor.rgb = mix(gl_FragColor.rgb, waterFogColor(fogColor, dV), uDeepDark); }' + sh.fragmentShader.slice(at + 23);
  };
}
// Points and other raw materials that fade into the water by themselves
export const WATER = Object.fromEntries(FOG_UNIFORMS.map((k) => [k, U[k]]));

// a patched standard material that can also stay in the dark, and that lets the glow stand in front of what is far away
export function deepMaterial(params, opts) {
  const show = opts.show;
  const m = std(params, { caustics: 0, ...opts, uniforms: { ...opts.uniforms, ...GLOW, ...(show ? { uShow: show } : {}) } });
  const patch = m.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => {
    patch(sh, r);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <fog_pars_fragment>', `#include <fog_pars_fragment>\n${GLSL_GLOW}${show ? '\nuniform float uShow; float gShow = 1.0;' : ''}`)
      .replace('#include <fog_fragment>', `#include <fog_fragment>
      #ifdef USE_FOG
      {
        float dD = length(vFogDir); vec3 dV = vFogDir / max(dD, 1e-4);
        ${show ? 'gl_FragColor.rgb = mix(waterFogColor(fogColor, dV), gl_FragColor.rgb, clamp(uShow * gShow, 0.0, 1.0));' : ''}
        ${opts.behind ? `gl_FragColor.rgb += deepGlow(dV, uTime) * smoothstep(${opts.behind[0].toFixed(1)}, ${opts.behind[1].toFixed(1)}, dD);` : ''}
        ${opts.after || ''}
      }
      #endif`);
  };
  m.userData.noShadow = true;
  return m;
}
// how the skin of something soft takes light: what little there is comes through it at the edges
export const GLSL_SOFT = /* glsl */ `
float softEdge(vec3 n, vec3 wp, float p){ return pow(1.0 - abs(dot(normalize(n), normalize(cameraPosition - wp))), p); }`;

// ---------------------------------------------------------------- shapes
export const quiet = (o) => { o.castShadow = o.receiveShadow = false; o.userData.shadowDone = true; return o; }; // (nothing casts a shadow where there is no sun)

// A grid of vertices sewn into a skin: at(i, j) -> [x, y, z] for i of nu + 1 columns and j of nv + 1 rows.
// closed: the columns meet (a tube). extra(i, j) fills more attributes: { name: [size, fn] }
export function sheet(nu, nv, at, extra = {}, closed = false) {
  const W = nu + 1, n = W * (nv + 1), pos = new Float32Array(n * 3), uv = new Float32Array(n * 2), more = {};
  for (const k in extra) more[k] = new Float32Array(n * extra[k][0]);
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const o = j * W + i;
    pos.set(at(i / nu, j / nv, i, j), o * 3); uv[o * 2] = i / nu; uv[o * 2 + 1] = j / nv;
    for (const k in extra) { const v = extra[k][1](i / nu, j / nv, i, j); if (extra[k][0] === 1) more[k][o] = v; else more[k].set(v, o * extra[k][0]); }
  }
  const idx = [];
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * W + i, b = a + 1, c = a + W, d = c + 1; idx.push(a, c, b, b, c, d); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  for (const k in extra) g.setAttribute(k, new THREE.BufferAttribute(more[k], extra[k][0]));
  g.setIndex(idx); g.computeVertexNormals();
  if (closed) { // (one light all the way round: the seam's two edges share their normals)
    const N = g.attributes.normal;
    for (let j = 0; j <= nv; j++) { const a = j * W, b = a + nu, x = N.getX(a) + N.getX(b), y = N.getY(a) + N.getY(b), z = N.getZ(a) + N.getZ(b), l = Math.hypot(x, y, z) || 1; N.setXYZ(a, x / l, y / l, z / l); N.setXYZ(b, x / l, y / l, z / l); }
  }
  return g;
}
// smooth through a list of [t, v] (v a number)
export function curve(keys) {
  return (t) => {
    let i = 0; while (i < keys.length - 2 && t > keys[i + 1][0]) i++;
    const k0 = keys[Math.max(0, i - 1)], k1 = keys[i], k2 = keys[i + 1], k3 = keys[Math.min(keys.length - 1, i + 2)];
    const h = k2[0] - k1[0] || 1e-6, u = Math.min(1, Math.max(0, (t - k1[0]) / h));
    const m1 = (k2[1] - k0[1]) / Math.max(1e-6, k2[0] - k0[0]) * h, m2 = (k3[1] - k1[1]) / Math.max(1e-6, k3[0] - k1[0]) * h, u2 = u * u, u3 = u2 * u;
    return (2 * u3 - 3 * u2 + 1) * k1[1] + (u3 - 2 * u2 + u) * m1 + (-2 * u3 + 3 * u2) * k2[1] + (u3 - u2) * m2;
  };
}
// several shapes in one, each of the same attributes
export function join(list) {
  const names = Object.keys(list[0].attributes), out = new THREE.BufferGeometry(); let nv = 0, ni = 0;
  for (const g of list) { nv += g.attributes.position.count; ni += g.index.count; }
  for (const k of names) { const s = list[0].attributes[k].itemSize, a = new Float32Array(nv * s); let o = 0; for (const g of list) { a.set(g.attributes[k].array, o); o += g.attributes[k].array.length; } out.setAttribute(k, new THREE.BufferAttribute(a, s)); }
  const idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni); let o = 0, base = 0;
  for (const g of list) { const a = g.index.array; for (let i = 0; i < a.length; i++) idx[o++] = a[i] + base; base += g.attributes.position.count; }
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  return out;
}
export const tris = (g) => (g.index ? g.index.count : g.attributes.position.count) / 3;
