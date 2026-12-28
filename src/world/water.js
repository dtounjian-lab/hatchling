// The water surface. Geometry: Gerstner swells, the surf and the swash sheet, shared
// with gameplay through surfaceHeight() so JS and GLSL always agree. Shading adds the
// GPU FFT ocean (ocean.js) as normal-only detail, so it never moves the surface.
// From above: refraction of the real scene beneath with Beer-Lambert absorption over
// the true water thickness, Fresnel at water's IOR, sky-cube reflections (plus
// screen-space reflections on High), backlit crest scattering, a GGX sun glint and
// foam from breaking crests, the swash and the folding Jacobian. From below: Snell's
// window with dispersion at its rim, and total internal reflection outside it.
import * as THREE from 'three';
import { U, GLSL_NOISE, GLSL_SWASH, GLSL_WATERRAYS, FOG_UNIFORMS } from '../core/shared.js';
import { smoothstep, lerp } from '../core/util.js';
import { groundHeight } from './terrain.js';
import { ZONE } from './atmosphere.js';
import { MOON_DIR } from './sky.js';
import { CS, GLSL_CLOUD_SHADOW } from './skyfx.js';

export const WAVE = { c: 5.2, L: 30, amp: 1.15 };

// Gerstner swell: [dirX, dirZ, wavelength, amplitude, steepness]
const SWELL = [
  [0.2, 1.0, 23, 0.15, 0.55],
  [-0.38, 1.0, 13.5, 0.085, 0.5],
  [0.62, 0.8, 7.2, 0.045, 0.45],
  [-0.8, 0.6, 4.3, 0.022, 0.4],
].map(([x, z, L, A, Q]) => {
  const l = Math.hypot(x, z);
  const k = (Math.PI * 2) / L;
  return { dx: x / l, dz: z / l, k, A, Q, w: Math.sqrt(9.8 * k) * 0.75 };
});

export function surfEnvelope(z) {
  return smoothstep(-78, -26, z) * (1 - smoothstep(-5, 1.5, z));
}
// Crests are not ruler lines: they arrive a little oblique and bowed (meters along z, a function of x only).
export function crestOffset(x) {
  return 3.2 * Math.sin(x * 0.021 + 0.8) + 1.4 * Math.sin(x * 0.057 + 2.0) + 0.035 * x;
}
// Waves come in sets: every wave has its own height (index n counts crests, any integer).
const SET = [1.0, 0.78, 1.18, 0.9, 0.72];
export function setAmp(n) { return SET[((n % 5) + 5) % 5]; }
// ... and each crest is taller in places, where it will break first
function crestVar(x, n) { return 0.84 + 0.16 * Math.sin(x * 0.045 + n * 1.9); }
// (fractional position behind the crest toward the sea, crest index)
export function surfWave(x, z, t) {
  const p = (z + crestOffset(x) - WAVE.c * t) / WAVE.L;
  const n = Math.floor(p);
  return { u: p - n, n };
}
export function surfPhase(x, z, t) { return surfWave(x, z, t).u; }
// the wave that reaches the sand in cycle m is crest number -m - 1: bigger waves run further up
const swashRun = (x, m) => (6.5 + 2.2 * Math.sin(x * 0.07 + m * 1.7) + 1.2 * Math.sin(x * 0.19)) * (0.55 + 0.45 * setAmp(-m - 1));
// how far up the sand crest number n runs here, at the most
export const swashReach = (x, n) => swashRun(x, -n - 1) - 1;
// swash (must match GLSL_SWASH): front position, cycle phase, uprush flag
export function swashFront(x, t) {
  const cyc = (WAVE.c * t - crestOffset(x) + 2) / WAVE.L;
  const m = Math.floor(cyc);
  const s = cyc - m;
  const R = swashRun(x, m);
  const f = s < 0.32 ? -1 + R * Math.sin((s / 0.32) * Math.PI / 2) : -1 + R * (1 - smoothstep(0.32, 0.95, s));
  return { f, s, up: s < 0.32, n: -m - 1 };
}
// how thick the sheet is: it thins as it turns back. (Switched from the one to the other in one frame, whoever lay in the wash was
// dropped by a fifth of her length, and lifted again as the next sheet set out)
const sheetDepth = (s) => 0.07 + 0.06 * smoothstep(0, 0.05, s) * (1 - smoothstep(0.26, 0.42, s));
function swashLevel(x, z, t) {
  // (from where the bed is still half a meter down: between two big waves the sea draws off it, and at the old edge of this zone
  // the water ended in a ruler line with dry sand behind it)
  if (z < -22 || z > 13) return -1e9;
  const { f, s } = swashFront(x, t);
  if (z > f) return -1e9;
  const th = sheetDepth(s) * smoothstep(f + 0.2, f - 2.5, z);
  return groundHeight(x, z) + th;
}
export function surfaceHeight(x, z, t) {
  return Math.max(baseHeight(x, z, t), swashLevel(x, z, t));
}
// Where the water is DRAWN at x, z: the swell also carries its water to and fro, so what stands over a spot rose from another spot. A hand's
// width at the most, and nobody swims by it, but the lens passing through the surface was in the air by the one and already under water by
// the other: for a frame or two the sea was gone and the reef lay dry under a pink sky
export function drawnSurface(x, z, t) {
  let bx = x, bz = z;
  for (let i = 0; i < 3; i++) {
    const c0 = swellScale(bz); let ox = 0, oz = 0;
    for (const s of SWELL) { const c = s.Q * s.A * c0 * Math.cos(s.k * (s.dx * bx + s.dz * bz) - s.w * t); ox += s.dx * c; oz += s.dz * c; }
    bx = x - ox; bz = z - oz;
  }
  return Math.max(baseHeight(bx, bz, t), swashLevel(x, z, t));
}
// the swell dies out where it reaches the sand; the swash takes over from there
export function swellScale(z) {
  return (1 - surfEnvelope(z) * 0.5) * (1 - smoothstep(-7, 0.5, z));
}
// the lowest the sea ever stands at z, a hand below its deepest trough (for whoever drifts right under the surface and must not come out of it)
export function seaLow(z) { return -(0.31 * swellScale(z) + 0.48 * surfEnvelope(z)); }
function baseHeight(x, z, t) {
  const env = surfEnvelope(z);
  let sw = 0;
  for (const s of SWELL) sw += s.A * Math.sin(s.k * (s.dx * x + s.dz * z) - s.w * t);
  if (env < 1e-4) return sw * swellScale(z);
  return sw * swellScale(z) + surfShape(x, z, t, env);
}
// One wave: a steep face before its crest and a long back behind it. (u = 0 is the crest of wave n, u = 1 that of wave n + 1: the back
// belongs to the next one, with ITS height. It used to have the height of the last one, so the sea stood a hand higher or lower on the
// two sides of every crest, and whoever swam through it fell half a turtle's length, or more, in one frame)
const TAIL = Math.exp(-3.5);
function surfShape(x, z, t, env) {
  const { u, n } = surfWave(x, z, t), k = env * WAVE.amp;
  const A = k * setAmp(n) * crestVar(x, n), B = k * setAmp(n + 1) * crestVar(x, n + 1);
  return A * Math.exp(-u * 16) + B * (Math.exp(-(1 - u) * 3.5) - TAIL) / (1 - TAIL) - 0.35 * (A + (B - A) * u);
}
const f = (n) => n.toFixed(4);
const GLSL_WAVES = /* glsl */ `
float surfEnv(float z){ return smoothstep(-78.0, -26.0, z) * (1.0 - smoothstep(-5.0, 1.5, z)); }
float crestOff(float x){ return 3.2 * sin(x * 0.021 + 0.8) + 1.4 * sin(x * 0.057 + 2.0) + 0.035 * x; }
float setAmp(float n){ float k = mod(n, 5.0); return k < 0.5 ? 1.0 : k < 1.5 ? 0.78 : k < 2.5 ? 1.18 : k < 3.5 ? 0.9 : 0.72; }
// x = position behind the crest (0 at the crest, toward 1 on its sea side), y = crest index
vec2 surfWave(vec2 p, float t){ float q = (p.y + crestOff(p.x) - ${f(WAVE.c)} * t) / ${f(WAVE.L)}; float n = floor(q); return vec2(q - n, n); }
float surfAmp(vec2 p, float n){ return surfEnv(p.y) * ${f(WAVE.amp)} * setAmp(n) * (0.84 + 0.16 * sin(p.x * 0.045 + n * 1.9)); }
// (the same as surfShape above, to the digit)
float surfH(vec2 p, float t){
  vec2 w = surfWave(p, t);
  float A = surfAmp(p, w.y), B = surfAmp(p, w.y + 1.0);
  return A * exp(-w.x * 16.0) + B * (exp(-(1.0 - w.x) * 3.5) - ${f(TAIL)}) / ${f(1 - TAIL)} - 0.35 * (A + (B - A) * w.x);
}
// Gerstner swell: displaced position and analytic normal
void gerstner(vec2 p, float t, float scale, inout vec3 disp, inout vec3 nrm){
  ${SWELL.map((s) => `{
    vec2 D = vec2(${f(s.dx)}, ${f(s.dz)});
    float ph = ${f(s.k)} * dot(D, p) - ${f(s.w)} * t;
    float A = ${f(s.A)} * scale; float Q = ${f(s.Q)};
    float c = cos(ph), sn = sin(ph);
    disp.xz += Q * A * D * c;
    disp.y += A * sn;
    float WA = ${f(s.k)} * A;
    nrm.xz -= D * WA * c;
    nrm.y -= Q * WA * sn;
  }`).join('\n  ')}
}
`;

// Terrain heights baked into textures so the shader knows how deep the water is.
function heightTexture(x0, x1, z0, z1, w, h) {
  const data = new Uint16Array(w * h);
  for (let j = 0; j < h; j++) {
    const z = z0 + ((j + 0.5) / h) * (z1 - z0);
    for (let i = 0; i < w; i++) {
      const x = x0 + ((i + 0.5) / w) * (x1 - x0);
      data[j * w + i] = THREE.DataUtils.toHalfFloat(groundHeight(x, z));
    }
  }
  const tex = new THREE.DataTexture(data, w, h, THREE.RedFormat, THREE.HalfFloatType);
  tex.magFilter = tex.minFilter = THREE.LinearFilter;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

const VERT = /* glsl */ `
  uniform float uTime; uniform vec2 uCenter;
  varying vec3 vW; varying vec3 vN; varying float vEnv; varying vec2 vBase; varying float vCrest; varying float vSurf;
  #include <fog_pars_vertex>
  uniform sampler2D uHCoarse; uniform sampler2D uHFine;
  varying float vSheet;
  ${GLSL_WAVES}
  ${GLSL_SWASH}
  float groundV(vec2 p){
    vec2 uf = (p - vec2(-72.0, -64.0)) / vec2(144.0, 176.0);
    if (uf.x > 0.0 && uf.x < 1.0 && uf.y > 0.0 && uf.y < 1.0) return texture2D(uHFine, uf).r;
    vec2 uc = (p - vec2(-330.0, -1460.0)) / vec2(660.0, 1630.0);
    return texture2D(uHCoarse, clamp(uc, 0.0, 1.0)).r;
  }
  void main(){
    #ifdef SURF_STRIP
      vec3 base = position + vec3(uCenter.x, 0.0, 0.0);
    #else
      vec3 base = position + vec3(uCenter.x, 0.0, uCenter.y);
    #endif
    vec2 xz = base.xz;
    vBase = xz;
    float env = surfEnv(xz.y);
    vec3 disp = vec3(0.0); vec3 nrm = vec3(0.0, 1.0, 0.0);
    gerstner(xz, uTime, (1.0 - env * 0.5) * (1.0 - smoothstep(-7.0, 0.5, xz.y)), disp, nrm);
    float e = 0.2;
    float hs = surfH(xz, uTime);
    float hx = surfH(xz + vec2(e, 0.0), uTime);
    float hz = surfH(xz + vec2(0.0, e), uTime);
    nrm += vec3(hs - hx, 0.0, hs - hz) / e;
    vec3 wp = base + disp;
    wp.y += hs;
    // the swash sheet rides up over the sand behind its front
    vSheet = 0.0;
    if (wp.z > -22.0 && wp.z < 12.0) {
      vec3 sw = swashFront(wp.x, uTime);
      // vertices just past the front rise too, so no triangle sags into the sand before it
      if (wp.z < sw.x + 1.2) {
        // (+3.5 cm keeps the coarse sheet above the finer sand between its vertices;
        // the fragment shader trims it at the exact front)
        float th = (0.07 + 0.06 * smoothstep(0.0, 0.05, sw.y) * (1.0 - smoothstep(0.26, 0.42, sw.y))) * smoothstep(sw.x + 0.2, sw.x - 2.5, wp.z) + 0.035;
        float lvl = groundV(wp.xz) + th;
        if (lvl > wp.y) { vSheet = 1.0; wp.y = lvl; nrm = mix(nrm, vec3(0.0, 1.0, 0.0), 0.6); }
      }
    }
    vN = normalize(nrm);
    vW = wp;
    vEnv = env;
    vCrest = disp.y;
    vSurf = hs + surfEnv(xz.y) * ${f(WAVE.amp)} * 0.35;
    vec4 mvPosition = viewMatrix * vec4(wp, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`;

const FRAG = /* glsl */ `
  uniform float uTime; uniform float uDay; uniform float uWarm; uniform float uRain;
  uniform vec3 uSunDir; uniform vec3 uSunColor; uniform vec3 uUnderColor; uniform float uSunE;
  uniform sampler2D uHCoarse; uniform sampler2D uHFine;
  uniform sampler2D uOcean0; uniform sampler2D uOcean1; uniform sampler2D uOcean2;
  uniform vec3 uOceanInvL; uniform float uChop; uniform float uWhitecaps;
  uniform sampler2D uOpaque; uniform sampler2D uOpaqueDepth;
  uniform mat4 uProj; uniform mat4 uInvProj; uniform mat4 uInvViewProj; uniform vec2 uInvRes;
  uniform samplerCube uSky; uniform float uSkyLod;
  uniform vec3 uZoneCol[5]; uniform vec3 uSigma; uniform vec3 uSssCol; uniform float uBio; uniform sampler2D uStir; uniform vec3 uStirAt; uniform vec3 uWB;
  uniform vec3 uGlintDir0; uniform vec3 uGlintCol0; uniform vec3 uGlintDir1; uniform vec3 uGlintCol1; uniform vec2 uMoonPath;
  ${GLSL_CLOUD_SHADOW}
  varying vec3 vW; varying vec3 vN; varying float vEnv; varying vec2 vBase; varying float vCrest; varying float vSheet; varying float vSurf;
  uniform sampler2D uFoam; uniform vec2 uCenter; uniform float uStripOn; uniform vec4 uBody; uniform vec4 uHer[2]; uniform float uSee; uniform float uClear; uniform float uSunEnter; uniform float uEyes;
  #include <fog_pars_fragment>
  ${GLSL_WAVES}
  ${GLSL_SWASH}
  ${GLSL_NOISE}
  ${GLSL_WATERRAYS}
  const float PI = 3.14159265;
  float groundAt(vec2 p){
    vec2 uf = (p - vec2(-72.0, -64.0)) / vec2(144.0, 176.0);
    if (uf.x > 0.0 && uf.x < 1.0 && uf.y > 0.0 && uf.y < 1.0) return texture(uHFine, uf).r;
    vec2 uc = (p - vec2(-330.0, -1460.0)) / vec2(660.0, 1630.0);
    return texture(uHCoarse, clamp(uc, 0.0, 1.0)).r;
  }
  vec3 viewAt(vec2 uv, float d){ vec4 p = uInvProj * vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0); return p.xyz / p.w; }
  vec3 worldAt(vec2 uv, float d){ vec4 p = uInvViewProj * vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0); return p.xyz / p.w; }
  vec2 uvOf(vec3 w){ vec4 c = uProj * viewMatrix * vec4(w, 1.0); return c.xy / c.w * 0.5 + 0.5; }
  // exact unpolarized Fresnel reflectance for a dielectric (eta = n_transmitted / n_incident)
  float fresnel(float c, float eta){
    float g2 = eta * eta - 1.0 + c * c;
    if (g2 < 0.0) return 1.0;
    float g = sqrt(g2);
    float A = (g - c) / (g + c);
    float B = (c * (g + c) - 1.0) / (c * (g - c) + 1.0);
    return 0.5 * A * A * (1.0 + B * B);
  }
  vec3 sky(vec3 d, float lod){ return textureLod(uSky, d, lod).rgb; }
  float zoneW(float z, float a, float b){ return smoothstep(-20.0, 20.0, z - b) * (1.0 - smoothstep(-20.0, 20.0, z - a)); }
  vec3 bodyColor(float z){
    return uZoneCol[0] * zoneW(z, 1e9, -80.0) + uZoneCol[1] * zoneW(z, -80.0, -420.0) + uZoneCol[2] * zoneW(z, -420.0, -720.0)
      + mix(uZoneCol[4], uZoneCol[3], smoothstep(-60.0, 60.0, z + 1050.0)) * zoneW(z, -720.0, -1e9);
  }
  #ifdef SSR
  // screen-space reflection against the opaque scene, falls back to the sky cube
  // (the same ray, looked up beside the thing that hides it: rgb and how sure, or below 0 while it has met nothing)
  vec4 beside(vec3 p, vec3 d, float stp, vec2 uv, float off, float i){
    float x = uv.x + off; if (x < 0.01 || x > 0.99) return vec4(0.0, 0.0, 0.0, -1.0);
    float diff = viewAt(uv, textureLod(uOpaqueDepth, vec2(x, uv.y), 0.0).r).z - p.z;
    if (diff <= 0.0 || diff > stp * 2.5 + 0.12) return vec4(0.0, 0.0, 0.0, -1.0);
    vec3 a = p - d * stp, b = p; vec2 u = uv;
    for (int k = 0; k < 3; k++) { vec3 m = (a + b) * 0.5; vec4 c = uProj * vec4(m, 1.0); vec2 um = c.xy / c.w * 0.5 + 0.5; if (viewAt(um, textureLod(uOpaqueDepth, vec2(um.x + off, um.y), 0.0).r).z - m.z > 0.0) { b = m; u = um; } else a = m; }
    float e = smoothstep(0.0, 0.07, u.y) * smoothstep(1.0, 0.93, u.y) * smoothstep(0.01, 0.1, x) * smoothstep(0.99, 0.9, x);
    return vec4(textureLod(uOpaque, vec2(u.x + off, u.y), 0.0).rgb, e * (1.0 - i / 26.0) * smoothstep(0.55, 0.15, d.z));
  }
  vec4 trace(vec3 wp, vec3 dir, float dist){
    vec3 p = (viewMatrix * vec4(wp, 1.0)).xyz;
    vec3 d = normalize((viewMatrix * vec4(dir, 0.0)).xyz);
    if (d.z > 0.55) return vec4(0.0);
    // (the first steps are short: a hatchling at the surface is a third of a unit long, and steps longer
    // than she is found her reflection in some pixels and missed it in the next, a grainy smudge)
    float stp = 0.035 + dist * 0.014;
    p += d * stp * hash12(gl_FragCoord.xy + fract(uTime * 7.0) * 61.0);
    float side = -1.0; vec4 L = vec4(0.0, 0.0, 0.0, -1.0), R = L; // (where the ray went behind something near, and what it would meet from there on a quarter of the picture to either side)
    for (int i = 0; i < 26; i++) {
      p += d * stp; stp *= 1.13;
      vec4 c = uProj * vec4(p, 1.0);
      vec2 uv = c.xy / c.w * 0.5 + 0.5;
      if (c.w <= 0.0 || uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) break;
      float sz = viewAt(uv, texture(uOpaqueDepth, uv).r).z;
      float diff = sz - p.z;
      if (diff > 0.0 && diff < stp * 2.5 + 0.12) {
        vec3 a = p - d * stp, b = p;
        for (int k = 0; k < 4; k++) {
          vec3 m = (a + b) * 0.5;
          vec4 cm = uProj * vec4(m, 1.0);
          vec2 um = cm.xy / cm.w * 0.5 + 0.5;
          if (viewAt(um, texture(uOpaqueDepth, um).r).z - m.z > 0.0) b = m; else a = m;
        }
        vec4 cb = uProj * vec4(b, 1.0);
        uv = cb.xy / cb.w * 0.5 + 0.5;
        // (a ray that only slipped by behind a thin thing, a flipper held up over the water, has met nothing: closed in on, it stands at the
        // edge of it and still far behind. Taken for a hit it left a swarm of dark dots under her flippers)
        if (viewAt(uv, texture(uOpaqueDepth, uv).r).z - b.z < 0.02 + 0.006 * dist + stp * 0.2) {
          vec2 e = smoothstep(vec2(0.0), vec2(0.07), uv) * smoothstep(vec2(1.0), vec2(0.93), uv);
          float fade = e.x * e.y * (1.0 - float(i) / 26.0) * smoothstep(0.55, 0.15, d.z);
          return vec4(texture(uOpaque, uv).rgb, fade);
        }
        continue;
      }
      if (diff > 0.0 && side < 0.0) side = uv.x;
      if (side >= 0.0) {
        if (L.w < 0.0) L = beside(p, d, stp, uv, -0.24, float(i));
        if (R.w < 0.0) R = beside(p, d, stp, uv, 0.24, float(i));
        if (L.w >= 0.0 && R.w >= 0.0) break;
      }
    }
    // what is mirrored there cannot be seen, because she is in front of it: it is the same sand as to her left and right.
    // (plain water color instead was a square patch standing over her)
    // (and only what the same ray really meets there. Whatever color the picture had to her left and right was a bright box over every turtle out
    // in the blue, where there is nothing to be mirrored, and pale blocks behind the legs of whoever stood before the sea at dusk)
    if (side < 0.0) return vec4(0.0);
    float k = smoothstep(0.35, 0.65, side); k = mix(1.0, k, smoothstep(0.26, 0.32, side)); k *= smoothstep(0.74, 0.68, side); // (at the rim of the picture there is only the one side)
    float l = (1.0 - k) * max(L.w, 0.0), r = k * max(R.w, 0.0), o = l + r;
    if (o < 1e-3) return vec4(0.0);
    return vec4((L.rgb * l + R.rgb * r) / o, o);
  }
  #endif
  // GGX highlight of a distant light (sun or moon) plus a soft halo around it
  vec3 glint(vec3 N, vec3 V, float NdV, float a2, vec3 Lg, vec3 col){
    vec3 H = normalize(Lg + V);
    float NdL = max(dot(N, Lg), 0.0), NdH = max(dot(N, H), 0.0);
    float as2 = max(a2, 0.0016);
    float dd = NdH * NdH * (as2 - 1.0) + 1.0;
    float D = as2 / (PI * dd * dd);
    float k = sqrt(as2) * 0.5;
    float Gs = NdL / (NdL * (1.0 - k) + k) * NdV / (NdV * (1.0 - k) + k);
    float Fh = fresnel(max(dot(H, V), 0.0), 1.333);
    float hd = NdH * NdH * (0.06 - 1.0) + 1.0;
    float halo = 0.06 / (PI * hd * hd);
    return col * smoothstep(-0.02, 0.06, Lg.y) * (D * Fh * Gs / (4.0 * NdV) + halo * 0.012 * NdL);
  }
  // ---- living light. Water that is stirred folds into thin sheets, and the light lies in them: long wisps two ways, and finer threads in them.
  // p in widths of a wisp, foot what a pixel covers there
  float threads(vec2 p, float t, float foot){
    vec2 w = vec2(vnoise(p * 0.37 + vec2(t * 0.13, 0.0)), vnoise(p * 0.37 + vec2(7.3, -t * 0.11))) - 0.5, a = p + w * 3.8;
    float u = smoothstep(0.4, 0.9, vnoise(vec2(a.x * 0.42 + a.y * 0.16, a.y * 1.35 - a.x * 0.3))), v = smoothstep(0.43, 0.9, vnoise(vec2(a.x * 1.5 + a.y * 0.7 + 31.7, a.y * 0.55 - a.x * 0.22 + 11.3)));
    float r = 1.0 - abs(2.0 * vnoise(vec2(a.x * 1.7 + 5.1, a.y * 2.3 + w.x * 3.0)) - 1.0);
    return mix(min(1.3, u * u + v * v * 0.8) * (0.35 + 1.25 * r * r * r), 0.3, smoothstep(0.35, 1.2, foot));
  }
  // it is no glowing cloth: it is thousands of small lives, and near the lens one sees the grain of it. p in grains
  float grain(vec2 p, float t, float foot){
    vec2 a = p + vec2(t * 0.35, -t * 0.22); float g = smoothstep(0.25, 0.85, vnoise(mat2(0.6, 0.8, -0.8, 0.6) * a) * 0.5 + vnoise(mat2(0.8, 0.6, -0.6, 0.8) * a * 2.1 + 5.7) * 0.5);
    return mix(0.42 + 1.7 * g * g, 1.0, smoothstep(0.35, 1.1, foot));
  }
  // k cells to the meter, share of them alive, few of those bright. Round in the picture and not on the water, and never less than a pixel
  float cells(vec2 p, float t, float k, float share, vec2 to, float flatK, float px){
    vec2 u = p * k, i = floor(u); float a = hash12(i); if (a > share) return 0.0;
    vec2 h = vec2(hash12(i + vec2(37.1, 11.7)), hash12(i + vec2(5.3, 71.9))), d = fract(u) - 0.32 - 0.36 * h; d -= to * dot(d, to) * (1.0 - flatK);
    float r = max(0.0018, px * 0.9) * k, l = length(d) / r, ph = fract(t * (0.35 + 0.5 * h.x) + h.y * 7.0), e = a / share;
    return exp(-l * l * 1.2) * exp(-ph * 3.5) * smoothstep(0.0, 0.03, ph) * (0.2 + 2.4 * e * e * e) * smoothstep(0.32, 0.16, r);
  }
  // the map of stirred water, read through a soft round window of four by four
  float stirred(vec2 uv){
    vec2 p = uv * 128.0 - 0.5, i = floor(p), f = p - i, f2 = f * f, f3 = f2 * f, w0 = (1.0 - 3.0 * f + 3.0 * f2 - f3) / 6.0, w1 = (4.0 - 6.0 * f2 + 3.0 * f3) / 6.0, w3 = f3 / 6.0, g0 = w0 + w1, g1 = 1.0 - g0;
    vec2 a = (i - 0.5 + w1 / g0) / 128.0, b = (i + 1.5 + w3 / g1) / 128.0;
    return g0.y * (g0.x * texture(uStir, a).r + g1.x * texture(uStir, vec2(b.x, a.y)).r) + g1.y * (g0.x * texture(uStir, vec2(a.x, b.y)).r + g1.x * texture(uStir, b).r);
  }
  void main(){
    vec2 q = vW.xz;
    #ifndef SURF_STRIP
      // the finer surf strip draws this water instead
      if (uStripOn > 0.5 && abs(vBase.x - uCenter.x) < 79.6 && vBase.y > -61.7 && vBase.y < 13.2) discard;
    #endif
    // the swash sheet ends exactly at its front, and the sea itself where the sand comes out of it: what of the coarse triangles reaches past
    // both is cut away, and up to there the water thins to nothing. (Below a certain height nothing was cut: whenever the sheet drew back, the
    // wash ended in a staircase of triangles a hand high, with a dark rim)
    float filmK = 1.0;
    if (q.y > -3.0 && q.y < 13.0) {
      float dF0 = swashFront(q.x, uTime).x - q.y, b0 = surfH(vBase, uTime) - groundAt(q);
      if (dF0 < -0.03 && b0 < 0.0) discard;
      filmK = mix(1.0, max(smoothstep(-0.03, 0.5, dF0), smoothstep(0.0, 0.07, b0)), smoothstep(-3.0, -1.5, q.y));
    }
    vec3 toCam = cameraPosition - vW;
    float dist = length(toCam);
    vec3 V = toCam / dist;
    vec3 L = normalize(uSunDir);
    // ---- surface normal: swell and surf slopes plus the FFT detail cascades
    vec3 Nm = normalize(vN);
    vec2 sl = -Nm.xz / max(Nm.y, 0.2);
    vec4 c0 = texture(uOcean0, q * uOceanInvL.x);
    // (the coarsest cascade's foam is blotchy up close, so it counts for less)
    vec2 sd = c0.xy; float vr = max(c0.z - dot(c0.xy, c0.xy), 0.0); float jf = c0.w * (CASCADES > 1 ? 0.5 : 1.0);
    #if CASCADES > 1
    vec4 c1 = texture(uOcean1, q * uOceanInvL.y);
    sd += c1.xy; vr += max(c1.z - dot(c1.xy, c1.xy), 0.0); jf += c1.w;
    #endif
    #if CASCADES > 2
    vec4 c2 = texture(uOcean2, q * uOceanInvL.z);
    sd += c2.xy; vr += max(c2.z - dot(c2.xy, c2.xy), 0.0); jf += c2.w * 0.6;
    #endif
    float chop = uChop * (1.0 - vSheet * 0.8);
    vec2 st = sl + sd * chop;
    // where she breaks the surface, rings run out from her (the sea answers what moves in it)
    if (uBody.w > 0.0) {
      vec2 bd = q - uBody.xy; float bl = length(bd), rr = uBody.z;
      float benv = uBody.w * smoothstep(rr * 6.5, rr * 1.1, bl) * smoothstep(rr * 0.25, rr * 0.8, bl);
      st += (bd / max(bl, 1e-3)) * cos(bl * (8.0 / rr) - uTime * 6.5) * 0.085 * benv;
    }
    // drops: two layers of small rings, near the lens only
    if (uRain > 0.0) {
      float rf = uRain * smoothstep(26.0, 6.0, distance(vW, cameraPosition));
      if (rf > 0.0) for (int i = 0; i < 2; i++) {
        vec2 rp = q * (i == 0 ? 2.3 : 3.7) + float(i) * 17.3, rc = floor(rp), rq = fract(rp) - 0.5;
        float rh = hash12(rc + float(i) * 7.1), ph = uTime * (1.0 + 0.6 * rh) + rh * 31.0, rn = floor(ph), ru = ph - rn;
        rq -= (vec2(hash12(rc + rn * 1.7), hash12(rc.yx + rn * 2.3)) - 0.5) * 0.5;
        float rl = length(rq), rx = rl - ru * 0.34;
        st += (rq / max(rl, 1e-3)) * sin(rx * 46.0) * exp(-rx * rx * 260.0) * (1.0 - ru) * smoothstep(0.42, 0.3, rl) * 0.55 * rf;
      }
    }
    vr *= chop * chop;
    vec3 N = normalize(vec3(-st.x, 1.0, -st.y));
    // GGX roughness: slope variance the mips averaged away, plus unresolved capillaries
    float a2 = 0.0015 + vr;
    float lod = clamp(0.5 * log2(a2 * 6000.0), 0.0, uSkyLod);
    float depthHere = vW.y - groundAt(q);

    // ---- foam: breaking surf, swash, the shoreline, and whitecaps where the sea folds
    float foam = 0.0, faceK = 0.0, boil = 0.5, whiteK = 0.0, lipK = 1.0, froth = 1.0;
    vec4 torn = vec4(0.0); float herK = 0.0; // (for the living light at the end: the lip of the wave, foam it has just left, the edge of the wash, the number of the wave)
    // two scales of bubble cells drifting past each other; G is the distance to a cell wall
    // (a slow, large copy of the same cells bends the lookups, so the lace never reads as a grid)
    vec2 fw = texture(uFoam, q * 0.027 + vec2(0.0, -uTime * 0.008)).rg - vec2(0.35, 0.2);
    // (the cells are stretched alongshore: a spent wave leaves its foam in lines parallel to its crest)
    vec4 f1 = texture(uFoam, q * vec2(0.06, 0.13) + fw * 0.3 + vec2(uTime * 0.006, -uTime * 0.03));
    vec4 f2 = texture(uFoam, q * vec2(0.2, 0.36) + fw.yx * 0.42 + vec2(-uTime * 0.01, -uTime * 0.045));
    // one irregular field from both scales, so no two holes are the same oval
    float laceRaw = f1.r * 0.6 + f2.r * 0.4 + fw.x * 0.22;
    // ... and the foam itself comes in rafts: thick here, nearly gone there
    // (two sizes of raft, and real gaps between them: spent foam gathers in islands and long streaks with
    // open water around them, it does not lie on the sea like a net)
    float raft = 0.08 + 1.4 * smoothstep(0.3, 0.82, vnoise(q * 0.31 + vec2(uTime * 0.02, -uTime * 0.05)) * 0.62 + vnoise(q * vec2(0.07, 0.16) + vec2(3.1, -uTime * 0.03)) * 0.55);
    // foam is white water full of round holes: tiny when it is fresh, opening into a lace of
    // strands as it ages (R = distance from each bubble's center)
    // (far away the cells are smaller than a pixel: there the lace is just its average cover, never a solid white sheet)
    float laceFar = smoothstep(12.0, 55.0, dist);
    // (where there is little foam the walls of the cells go too: thin cover leaves scattered flecks, not the whole lattice)
    // (old foam never closes over: at its thickest it is still strands with dark water showing through. Only the
    // white of a wave that has just broken is solid, and that is drawn on its own)
    // (a soft edge: foam thins away over a wide band of the pattern instead of being cut out of it, so a patch
    // fades as its cover drops rather than breaking into shards from one frame to the next)
    #define LACE(a) mix(smoothstep(mix(1.0, 0.3, clamp((a) * raft, 0.0, 0.6)) - 0.3, mix(1.0, 0.3, clamp((a) * raft, 0.0, 0.6)) + 0.12, laceRaw), (a) * (a) * 0.18 * clamp(raft, 0.0, 1.0), laceFar)
    if (vEnv > 0.002 || q.y > -14.0) {
      vec2 wv = surfWave(vBase, uTime);
      float u = wv.x;
      float A = surfAmp(vBase, wv.y);
      float dep = max(depthHere - (vSurf - A * 0.35), 0.08);
      // a crest breaks once it is nearly as tall as the water is deep, and stays broken to the sand
      float brk = smoothstep(0.38, 0.7, A / dep) * smoothstep(0.02, 0.2, A);
      // the lip pours down the front face; the longer it has broken, the more of the face is white
      float face = smoothstep(0.035 + 0.1 * brk, 0.0, u) * brk;
      float cap = smoothstep(0.955, 1.0, u) * brk;
      // foam left on the wave's back thins into lace as it ages
      float trail = brk * exp(-(1.0 - u) * 4.6) * smoothstep(1.0, 0.94, u) * 0.85;
      float residual = smoothstep(-22.0, -4.0, q.y) * (1.0 - smoothstep(0.0, 2.0, q.y)) * 0.3;
      float dp = max(depthHere, 0.0);
      float shoreLine = smoothstep(0.16, 0.0, dp) * 0.75;
      vec3 sf = swashFront(q.x, uTime);
      float dF = sf.x - q.y;
      // (its edge is a thin lip of bubbles, here a finger wide and there a hand, with threads of foam drawn out behind it)
      float lipN = vnoise(vec2(q.x * 1.7, uTime * 0.12)) * 0.6 + vnoise(q * vec2(6.0, 9.0)) * 0.4;
      float swFront = smoothstep(0.1 + 0.36 * lipN, 0.02, dF) * smoothstep(-0.1, 0.05, dF);
      float drag = smoothstep(1.7, 0.1, dF) * smoothstep(-0.1, 0.05, dF);
      // (behind its foamy front the sheet is mostly clear water, with streaks of foam riding on it)
      float sheet = smoothstep(3.4, 0.4, dF) * step(0.0, dF) * (0.16 + 0.4 * sf.z);
      float inSwash = smoothstep(-6.0, -1.0, q.y) * (1.0 - smoothstep(11.0, 13.0, q.y));
      // (white water is torn: its rim is ragged and soft, and it boils inside. Noise only where there is any)
      float white = max(face, cap);
      if (white > 0.002) {
        boil = vnoise(q * vec2(1.3, 2.6) + vec2(uTime * 0.15, -uTime * 0.9)) * 0.45 + vnoise(q * vec2(3.7, 6.1) + vec2(-uTime * 0.3, -uTime * 1.3)) * 0.33 + vnoise(q * vec2(11.0, 15.0) - vec2(0.0, uTime * 1.7)) * 0.22;
        white = smoothstep(0.08, 0.92, white * 1.3 + (boil - 0.55) * 1.1 * (1.0 - white * 0.6));
        // (dark and torn at its foot, whole and bright along the lip that pours: one even tone from top to bottom was a wall)
        lipK = smoothstep(-0.25, 0.85, vSurf / max(A, 0.05) + (boil - 0.5) * 0.7);
        white *= mix(0.42 + 0.5 * boil, 1.0, lipK);
        // (close to it, it is not fog: clots of froth with darker water showing between them, drawn out down the face)
        float clot = texture(uFoam, q * vec2(0.42, 0.2) + fw * 0.5 + vec2(uTime * 0.01, -uTime * 0.12)).r * 0.55 + texture(uFoam, q * vec2(1.3, 0.62) + fw.yx * 0.6 + vec2(0.0, -uTime * 0.2)).r * 0.45;
        froth = mix(1.0, smoothstep(0.78, 0.3, clot), (1.0 - 0.75 * lipK) * smoothstep(26.0, 9.0, dist));
        white *= mix(0.55, 1.0, froth);
        whiteK = white;
      }
      float amt = max(max(trail * 0.72, residual), max(shoreLine * (1.0 - vSheet), max(sheet, drag * 0.42) * inSwash));
      foam = white + LACE(amt) * smoothstep(0.0, 0.08, amt) + swFront * inSwash * 0.85;
      if (uBio > 0.0) torn = vec4(max(smoothstep(0.035, 0.0, u), smoothstep(0.98, 1.0, u)) * brk, LACE(trail * 0.72) * exp((u - 1.0) * 15.0), swFront * inSwash, wv.y);
      faceK = smoothstep(0.3, 0.0, u) * smoothstep(0.05, 0.3, A);
    }
    // Jacobian whitecaps: smooth in texture space, broken into lacy bubbles here
    float lacy = vnoise(q * 7.3 + vec2(uTime * 0.05, 0.0)) * 0.5 + vnoise(q * 21.7) * 0.3 + vnoise(q * 57.0) * 0.2;
    // fresh foam is solid white, older foam thins into lace and bubbles before it fades
    float caps = (smoothstep(0.3, 0.75, jf * (0.4 + 1.2 * lacy)) + smoothstep(0.6, 0.8, lacy) * smoothstep(0.05, 0.25, jf) * 0.4) * uWhitecaps;
    caps += smoothstep(0.16, 0.22, vCrest) * smoothstep(0.55, 0.7, vnoise(q * 0.8 + uTime * 0.3)) * 0.35 * uWhitecaps;
    // (close by, a patch of it is torn into streaks: whole, with the lace in it, it was a doily on the water)
    caps *= mix(1.0, 0.8 * smoothstep(0.4, 0.72, vnoise(q * vec2(0.9, 2.7) + 3.7) * 0.6 + vnoise(q * vec2(3.1, 7.3) + uTime * 0.05) * 0.4), smoothstep(16.0, 6.0, dist));
    foam = clamp(foam + caps, 0.0, 1.0);
    float foamSoft = foam;
    // ---- up close foam is a fine lace: strands of small bubbles round dark holes, thin threads where it is spent, closing over only
    // where a wave has just broken. (it used to be cut out of a pattern at one value: a white floor plan with hard, jagged edges, and
    // on a small screen without smoothing nothing on the beach looked more like a computer)
    float foamShade = 1.0;
    float nearF = smoothstep(14.0, 2.5, dist);
    if (nearF > 0.0 && foam > 0.002) {
      vec4 f3 = texture(uFoam, q * vec2(0.62, 0.8) + fw * 0.35 + vec2(uTime * 0.004, -uTime * 0.02));
      vec4 f4 = texture(uFoam, q * vec2(1.7, 2.1) + fw.yx * 0.5 + vec2(-uTime * 0.006, -uTime * 0.012));
      // how far the bubbles reach in from the walls of the cells: the more foam, the smaller the holes
      float d = foam * (0.75 + 0.5 * laceRaw), w3 = 0.03 + 0.62 * d * d, w4 = 0.05 + 0.8 * d * d;
      float web = max((1.0 - smoothstep(w3 * 0.25, w3 + 0.1, f3.g)), (1.0 - smoothstep(w4 * 0.2, w4 + 0.14, f4.g)) * 0.8);
      float lace = clamp(web * smoothstep(0.0, 0.4, d) + smoothstep(0.62, 1.0, d) * 0.85, 0.0, 1.0);
      foamShade = mix(1.0, 0.82 + 0.18 * web, nearF);
      // (right under her own eyes a wall between two bubbles is as wide as a hand, and the lace a white wire fence: there it is a film of the finest froth)
      // (and out at sea under any lens that lies that low on the water, where a torn cap drifts by right in front of it)
      float film = max(uEyes * smoothstep(1.5, 0.45, dist), smoothstep(3.4, 1.5, dist) * smoothstep(-80.0, -90.0, q.y));
      if (film > 0.0) { lace = mix(lace, smoothstep(0.05, 0.9, d) * (0.2 + 0.5 * vnoise(q * 47.0 + fw * 3.0) + 0.3 * vnoise(q * 118.0 - fw * 5.0)), film); foamShade = mix(foamShade, 0.92, film); }
      foam = mix(foam, lace, nearF);
    }
    // (a turtle paddling just under a sheet of foam parts it: without that she is lost under it. The white water of a breaking wave she hardly dents)
    if (uBody.w > 0.0) foam *= 1.0 - uBody.w * (1.0 - 0.7 * whiteK) * smoothstep(uBody.z, uBody.z * 0.4, length(q - uBody.xy) + (vnoise(q * 9.0 + uTime * 0.6) - 0.5) * uBody.z * 0.5);
    vec3 skyIrr = sky(vec3(0.0, 1.0, 0.0), uSkyLod) * 0.85 + sky(normalize(vec3(V.x, 0.25, V.z)), uSkyLod - 1.0) * 0.15;

    vec3 col;
    if (gl_FrontFacing) {
      float NdV = clamp(dot(N, V), 1e-3, 1.0);
      // a rough sea seen at a grazing angle shows the facets that lean toward the eye:
      // they mirror sky from higher up and let more of the water's own color through
      float tilt = 0.85 * sqrt(a2) * smoothstep(0.35, 0.0, NdV);
      float F = fresnel(clamp(NdV + tilt, 0.0, 1.0), 1.333);
      vec3 R = reflect(-V, N);
      R.y = abs(R.y) + 2.0 * tilt;
      R = normalize(R);
      vec3 refl = sky(R, lod);
      #ifdef SSR
        vec4 hit = trace(vW, R, dist);
        refl = mix(refl, hit.rgb, hit.a);
      #endif
      // ---- refraction: where the bent ray meets what lies beneath
      vec2 suv = gl_FragCoord.xy * uInvRes;
      // (round her and whoever swims with her: how much this is their water, see below. There the small ripples bend the view a little less, or the rim of a shell is all teeth)
      float hers = 0.0; bool close = false; for (int i = 0; i < 2; i++) { vec3 to = uHer[i].xyz - vW; float r = uHer[i].w, l = length(cross(to, V)); hers = max(hers, smoothstep(r * 3.5, r * 1.1, l) * smoothstep(-r, 0.0, -dot(to, V))); close = close || (l < r * 0.9 && dot(to, V) < r); }
      vec3 Tr = refract(-V, normalize(mix(N, Nm, 0.6 * hers)), 0.75);
      float along = min(max(depthHere, 0.0) / max(-Tr.y, 0.2), 24.0);
      float along0 = along;
      // (where the sheet thins to a film against the sand there is nothing to bend the view through:
      // without this its edge drags a smeared band of sand along with it)
      float film = distance(worldAt(suv, texture(uOpaqueDepth, suv).r), vW);
      along *= smoothstep(0.0, 0.14, film);
      // toward the edges of the screen the bending eases to nothing (there is no scene beyond the frame to bend
      // into view). Eased by where the pixel is, not by where its ray lands, so the mapping never folds back on
      // itself: that fold was a band of vertically smeared sand along the bottom of the frame.
      vec2 es = smoothstep(vec2(0.0), vec2(0.14), suv) * smoothstep(vec2(1.0), vec2(0.86), suv);
      // (in the clear water of the first swim the sides are left to the bounds below: eased there as well, the bed turned up at both edges like the wall of a pool)
      float flat0 = along / max(dist, 0.1); // (how far the view would be bent here)
      along *= mix(es.x, 1.0, 0.85 * uClear) * es.y;
      // (and water within a hand's width of the lens is not bent at all: with the lens riding in the surface
      // the lookups there run off in long vertical streaks along the bottom of the frame)
      along *= smoothstep(0.1, 0.55, dist);
      // (nor further than what is seen there lies from the surface, nor than half the way to the lens: her shell just under the
      // surface, close to the lens, was bent as if it lay on the bed far below, and ran down the picture in long streaks)
      // (a creature hangs in the water, it does not lie on the bed. Bent as far as the bed below it, or as far as the straight view happens to reach
      // in each pixel, it came apart: teeth along every scute, the head beside the neck, torn patches. So round her and round whoever swims with
      // her, and over deep water, where there is no bed to be seen, the view is bent only a little, and evenly)
      float hang = max(smoothstep(4.0, 10.0, depthHere), hers);
      along = min(along, mix(min(film * 1.15, dist * 0.6), dist * 0.06, hang));
      vec2 ruv0 = uvOf(vW + Tr * along);
      // (a bent ray that lands beyond the frame has nothing to show. Every ray is drawn in softly, the more the nearer it would come to the
      // edge, and never by more than half the way there: what is seen is stretched to twice its height at the most. Cut short at the
      // edge instead, the last rows of the picture stood under the water as tall pillars of blue and green)
      float offK = 1.0;
      {
        vec2 dlt = ruv0 - suv, room = 0.5 * mix(suv, 1.0 - suv, step(vec2(0.0), dlt)), l = abs(dlt) / max(room, vec2(1e-3)), k = (1.0 - exp(-max(l, vec2(1e-3)))) / max(l, vec2(1e-3)); // (straight below the lens nothing is bent, and l is 0: that is all of it and not none, or two dark cracks cross there)
        ruv0 = suv + dlt * k; offK = min(k.x, k.y);
      }
      vec2 ruv = clamp(ruv0, vec2(0.002), vec2(0.998));
      float rd = texture(uOpaqueDepth, ruv).r;
      float wz = viewAt(suv, gl_FragCoord.z).z;
      // Close round her the bent ray is followed down step by step until it meets her: what of her lies just under the skin of the water is bent hardly at all, what
      // hangs deeper more. (Bent by the same everywhere, the front of her shell just under the surface was looked for in what of her stands out of it, or
      // nearer than the water in this pixel, and was not there: she was cut open along the water line, with teeth like a paper crown)
      bool met = false; float bent = along;
      if (close && along > 0.002) {
        float was = 1.0, a0 = 0.0, sz = (viewMatrix * vec4(Tr, 0.0)).z;
        for (int i = 0; i <= 7 && !met; i++) {
          float a = bent * float(i) / 7.0; vec2 c = clamp(suv + (uvOf(vW + Tr * a) - suv) * offK, vec2(0.002), vec2(0.998)); float cd = texture(uOpaqueDepth, c).r, d = cd > 0.99999 ? -99.0 : viewAt(c, cd).z - wz - sz * a;
          // (she is there if the ray has just gone in under her skin, and if that is under the water: the surface goes on from here as it leans here)
          if (d > (i == 0 ? -0.03 : 0.0) && d < 0.1 + bent * 0.3) { vec3 s = worldAt(c, cd); if (s.y < vW.y + dot(sl, s.xz - vW.xz) + 0.01) {
            met = true; along = i == 0 ? 0.0 : mix(a0, a, clamp(was / (was - d), 0.0, 1.0)); ruv = clamp(suv + (uvOf(vW + Tr * along) - suv) * offK, vec2(0.002), vec2(0.998)); rd = texture(uOpaqueDepth, ruv).r;
            if (viewAt(ruv, rd).z < viewAt(c, cd).z - 0.25) { ruv = c; rd = cd; } // (between the two lies her outline)
          } }
          was = d; a0 = a;
        }
      }
      // anything in front of the water (above the surface) must not leak into the refraction
      bool leak = !met && viewAt(ruv, rd).z > wz - 0.02 - (close ? along * max(-(viewMatrix * vec4(Tr, 0.0)).z, 0.0) : 0.0);
      // (nor the soft rim round it, where half a pixel of her is already in the picture: it drew her outline on the bed beside her)
      if (!leak && !met) { vec2 px = uInvRes * 1.6; leak = max(viewAt(ruv + px, texture(uOpaqueDepth, ruv + px).r).z, viewAt(ruv - px, texture(uOpaqueDepth, ruv - px).r).z) > wz - 0.02; }
      // (the bed behind her cannot be seen there, but the bed beside her can, as far off and as deep: the nearest of it on either side is
      // shown in its place. With the straight view instead, a pale turtle swam ahead of her wherever the water was thin)
      bool aside = false; vec3 shift = vec3(0.0);
      // (but where the straight view finds something of her own just under the surface, that is what one sees)
      if (leak && film * max(V.y, 0.02) > 0.6 * depthHere) {
        vec3 hit = vW + Tr * along, rt = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]); vec2 u0 = uvOf(hit); float wide = max(1.0, dist * 0.25); // (whoever stands farther off may be a person with a board, and not a small turtle)
        for (int i = 1; i <= 9 && !aside; i++) for (int j = -1; j <= 1; j += 2) {
          float w = 0.055 * float(i) * (1.0 + 0.12 * float(i)) * wide; vec2 c = ruv + uvOf(hit + rt * w * float(j)) - u0;
          if (c.x < 0.003 || c.x > 0.997) continue;
          float cd = textureLod(uOpaqueDepth, c, 0.0).r, cx = c.x + uInvRes.x * 2.0 * float(j);
          if (cd < 0.99999 && viewAt(c, cd).z < wz - 0.02 && viewAt(vec2(cx, c.y), textureLod(uOpaqueDepth, vec2(cx, c.y), 0.0).r).z < wz - 0.02) { aside = true; ruv = c; rd = cd; shift = rt * w * float(j); break; }
        }
      }
      // (a ray on its way to the bed that lands on a fish hanging high over it has gone by behind that fish: the bed beside it is shown, straight. It was a second
      // piece of the fish, thrown as far as the bed is bent, and by the rim of the picture they stood as torn bright shapes)
      if (!leak && !met && film > 1.0) { float hd = distance(worldAt(ruv, rd), vW); if (hd < 0.5 * film && hd < 0.7 * along) { ruv = suv; rd = texture(uOpaqueDepth, suv).r; } }
      if (leak && !aside) { ruv = suv; rd = texture(uOpaqueDepth, suv).r; }
      vec3 seen = texture(uOpaque, ruv).rgb;
      // (the bed was drawn as if it lay in the open air under the whole bright sky. With the sun on the horizon
      // most of that light glances off the surface and never reaches it: seen from above, the shallows at sunrise
      // are dim, not a swimming pool lit from below)
      vec3 sw = worldAt(ruv, rd), sw0 = sw;
      float path = rd > 0.99999 ? 1e4 : distance(sw, vW);
      if (rd < 0.99999) seen *= mix(1.0, mix(0.4, 1.0, uSunEnter), smoothstep(0.03, 0.22, path)); // (a film of water takes no light away)
      float down = max(vW.y - sw.y, 0.0);
      // (where the bent ray would have landed on something standing in the water, the straight view is used
      // instead. At a low angle that straight line runs far longer through the water than the bent one, and
      // the extra haze drew a pale ghost of the thing just beyond it: keep the length the bent ray had)
      // (bed borrowed from beside it is looked at through as much water as the water beside it has: made shorter, a pale patch stood round
      // whoever walked by in front of the sea)
      if (aside && rd < 0.99999) path = distance(sw - shift, vW);
      else if (leak && !aside) {
        // (not where the sky itself stands behind a wave: an orange evening sky seen through a hand of "water" came out as a flat
        // slab of bright green along the horizon. No bed there: it is the sea's own color, like the wave beside it)
        if (rd < 0.99999) path = min(path, along0);
        down = min(down, max(depthHere, 0.0));
        // (and what the straight view finds there is the bed far beyond, sunlit, where the bent ray would have
        // found the bed just below, in the shade of whatever stands in the water: take most of that light away,
        // or the patch reads as a pale ghost of the thing's outline)
        // (but not so much that the patch reads as a second, larger turtle swimming ahead of her)
        // (and none in a hand of water, where the bed is the same bed either way: there it was a dark cut-out of her shape around her)
        seen *= mix(1.0, 0.82, smoothstep(0.35, 1.6, depthHere));
      }
      // (by night the sea is a black mirror, and she was lost in it from above: where she swims just under it one sees in)
      float herN = uSee * (1.0 - smoothstep(0.3, 0.6, uDay)) * smoothstep(uBody.z * 2.4, uBody.z * 0.7, length(sw0.xz - uBody.xy));
      // (on her first swim she floats and the lens stays over the water with her. All round her one looks down into it then, onto the sand, the
      // weed and the fish, and not onto the mirror of the sky)
      // (it goes over into the open sea by itself, the flatter one looks across it: with an edge fifteen units off she swam in a pool of glass)
      float clearN = uClear * (1.0 - smoothstep(3.0, 40.0, length(vW.xz - uBody.xy))) * smoothstep(0.0, 0.2, V.y);
      // (what lies right under the skin of it is as bright as what comes out: the top of her shell stood in the lit rest of it as a black patch)
      seen *= mix(vec3(1.0), max(vec3(1.0 + 1.9 * herN), mix(vec3(1.0), vec3(2.7, 3.3, 3.4), clearN)), smoothstep(0.03, 0.5, path));
      vec3 Tv = exp(-uSigma * path * (1.0 - 0.6 * clearN));
      // (where the bent ray had to be cut short, what it found is not what lies under that water: in deep water
      // let the sea's own color stand in for the bed, or the stand-in shows as green streaks down the frame)
      // (only where the water is deep: over the shallows the shortened ray still lands on bed close to the true spot,
      // and cutting it there made the see-through shallows end at straight lines and pop to dark as she swam out)
      Tv *= mix(1.0, smoothstep(0.25, 0.95, offK), smoothstep(3.5, 9.0, max(depthHere, 0.0)));
      // (and at the left and right rim, where the bending is eased off, whatever stands there was drawn out into a bright arm along the edge: over water deeper than
      // a reef's shallows the bed goes over softly into the plain color of the sea. What hangs close under the surface is hardly bent, and stays)
      Tv *= mix(1.0, smoothstep(0.0, 0.11, min(suv.x, 1.0 - suv.x)), smoothstep(3.0, 6.5, depthHere) * smoothstep(0.06, 0.16, min(min(flat0, film / max(dist, 0.1)), 0.6) * length(cross(Tr, V))) * (1.0 - uClear)); // (looked at from right above it is not bent, and stays clear to the edge)
      vec3 Tl = exp(-uSigma * min(down, 60.0) * 1.15);
      // (no sun on the water where a cloud or the land's skyline stands in its way: then the sea's own color
      // is only what the sky puts into it, and the glitter path needs a sun above it)
      float keyLit = cloudShadow(vW);
      vec3 body = bodyColor(vW.z) * (0.32 + 0.68 * keyLit);
      vec3 under = seen * Tv * Tl + body * (1.0 - Tv);
      // light scattering through backlit crests
      vec2 hv = normalize(-V.xz + 1e-4), hl = normalize(L.xz + 1e-4);
      float back = pow(max(dot(hv, hl), 0.0), 3.0) * (1.0 - L.y * 0.55) * step(0.0, L.y);
      back *= smoothstep(0.03, 0.5, length(V.xz)); // (straight down there is no way toward the sun: it stood on the water as a bright wedge with its tip right under the lens)
      // (only the thin water of a crest lets the low sun through: the flat sea between them does not glow)
      float lift = clamp(vCrest * 4.0 + max(vSurf - 0.14, 0.0) * 0.9 + 0.02, 0.0, 1.6);
      // (the red light of a low sun has lost what makes a wave glow green: the crest burns amber then, and softly. Multiplied as
      // they are, a green sea and an orange sun gave a flat band of lime along the horizon at sunset)
      float lowSun = smoothstep(0.34, 0.08, L.y);
      vec3 through = mix(uSssCol, vec3(0.42, 0.36, 0.3), lowSun * 0.85) * uSunColor * uSunE * back * lift * (0.35 + 0.65 * (1.0 - NdV)) * 0.075 * keyLit;
      under += through / (1.0 + lowSun * 1.6 * dot(through, vec3(0.3, 0.6, 0.1)) / max(dot(refl, vec3(0.3, 0.6, 0.1)), 1e-4));
      // thin water at the shore reflects less of the sky
      float thin = smoothstep(0.0, 0.08, path);
      col = mix(under, refl, F * mix(0.45, 1.0, thin) * (1.0 - 0.7 * max(herN, clearN)));
      // ---- the sun and the moon: sharp GGX glints with soft halos
      // far off, the sun's path is not a bar of light but a field of separate flashes: each one a facet
      // that happens to face the sun for an instant
      float spk = vnoise(q * vec2(0.55, 1.6) + vec2(uTime * 0.9, uTime * 1.7)) * vnoise(q * vec2(1.9, 4.3) - vec2(uTime * 1.3, uTime * 0.6));
      float twinkle = mix(1.0, smoothstep(0.16, 0.42, spk) * 1.15, smoothstep(8.0, 34.0, dist));
      // (the thin sheet running up the sand is too shallow to hold a mirror: its edge must not flash)
      // (its brightest part rolls off instead of clipping: close by, the path of a low sun was a hole burnt in the picture, white with a hard edge)
      vec3 gs = glint(N, V, NdV, a2, uGlintDir0, uGlintCol0) * thin * twinkle * keyLit * (1.0 - 0.75 * vSheet);
      col += gs / (1.0 + dot(gs, vec3(0.2126, 0.7152, 0.0722)) * mix(0.42, 0.1, smoothstep(10.0, 60.0, dist)));
      // (the moon's road is broad and all in pieces: every small facet that leans the right way holds up its own bit of silver)
      if (uMoonPath.x > 0.0 && uGlintCol1.g > 1e-4) {
        float sp2 = vnoise(q * vec2(2.6, 6.5) + vec2(-uTime * 1.1, uTime * 1.9)) * vnoise(q * vec2(5.3, 10.7) - vec2(uTime * 0.8, uTime * 1.4));
        float bits = mix(smoothstep(0.2, 0.5, sp2) * 1.7 + 0.12, twinkle, smoothstep(14.0, 60.0, dist));
        col += glint(N, V, NdV, a2 + uMoonPath.y, uGlintDir1, uGlintCol1) * uMoonPath.x * thin * bits * keyLit * (1.0 - 0.6 * vSheet);
      }
      herK = uBody.w * smoothstep(uBody.z * 0.95, uBody.z * 0.6, length(sw0.xz - uBody.xy)) * smoothstep(0.02, 0.08, depthHere - max(vW.y - sw0.y, 0.0));
      if (filmK < 1.0) col = mix(texture(uOpaque, suv).rgb, col, filmK); // (its edge on the sand: no wall, no rim)
      float sunUp = smoothstep(-0.02, 0.06, L.y);
      // ---- foam, lit like any rough white surface
      // (foam is a froth of bubbles facing every way: it catches a low sun that the flat water under it cannot)
      vec3 foamCol = 0.9 * (uSunColor * uSunE * (0.3 + 0.7 * max(dot(Nm, L), 0.0)) * sunUp * keyLit / PI + skyIrr);
      // (sea sparkle in the breaking foam: a rare night, not every night)
      // (a thin raft of bubbles lets the water and the sand show through)
      // foam is white: under a red sun it warms, but it never takes the full color of the light the way paint
      // would (each bubble mirrors the whole sky). Judged as the camera will show it, after its white balance.
      {
        vec3 shown = foamCol * uWB;
        shown = mix(shown, vec3(dot(shown, vec3(0.2126, 0.7152, 0.0722))), 0.42);
        // (with the sun low, foam is dimmer than the bright sky the water mirrors: it sits in that glare as soft
        // grey-gold, not as white paint)
        foamCol = shown / uWB * (0.82 + 0.18 * smoothstep(0.02, 0.38, L.y));
        // thick rafts are brighter than the thin lace between them
        // (white water has no lace in it: it is lit by its own boil. The pattern showed there as the lines of a fingerprint)
        foamShade *= mix(mix(0.8, 1.0, smoothstep(0.25, 0.6, laceRaw)), (0.42 + 0.85 * boil) * mix(0.62, 1.08, lipK) * mix(0.72, 1.12, froth), whiteK);
      }
      // (white water goes over her and does not swallow her: what one sees of herself through it, and only that, stays a dark shape in it)
      foam *= 1.0 - 0.6 * uBody.w * smoothstep(uBody.z * 0.85, uBody.z * 0.5, length(sw0.xz - uBody.xy)) * smoothstep(0.04, 0.1, depthHere - max(vW.y - sw0.y, 0.0));
      // ... and where the water thins to nothing against the sand, the foam thins with it (no hard edge)
      col = mix(col, foamCol * foamShade, foam * mix(0.78, 1.0, foam) * smoothstep(0.003, 0.05, path));
    } else {
      // ---- from below: Snell's window, total internal reflection outside it
      vec3 Dv = -V;
      vec3 Nd = -N;
      float ci = clamp(dot(V, Nd), 1e-3, 1.0);
      float lw = max(lod - 1.0, 0.0);
      // (the colors part only a little at the rim of the window: more than this and every ray from the surface is a prism)
      vec3 tR = refract(Dv, Nd, 1.3327), tG = refract(Dv, Nd, 1.3335), tB = refract(Dv, Nd, 1.3345);
      vec3 T = vec3(dot(tR, tR) > 0.0 ? 1.0 - fresnel(ci, 1.0 / 1.3327) : 0.0,
                    dot(tG, tG) > 0.0 ? 1.0 - fresnel(ci, 1.0 / 1.3335) : 0.0,
                    dot(tB, tB) > 0.0 ? 1.0 - fresnel(ci, 1.0 / 1.3345) : 0.0);
      vec3 win = vec3(sky(tR, lw).r, sky(tG, lw).g, sky(tB, lw).b);
      // the sun and moon through the window
      if (dot(tG, tG) > 0.0) {
        vec3 tn = normalize(tG);
        float s0 = max(dot(tn, uGlintDir0), 0.0), s1 = max(dot(tn, uGlintDir1), 0.0);
        win += uGlintCol0 * (pow(s0, 900.0) * 14.0 + pow(s0, 40.0) * 0.35) + uGlintCol1 * (pow(s1, 900.0) * 6.0 + pow(s1, 40.0) * 0.2);
      }
      vec3 rd = reflect(Dv, Nd);
      vec3 mirror = uUnderColor * (0.5 + 0.5 * smoothstep(-0.7, 0.1, rd.y));
      #ifdef SSR
        vec4 hit = trace(vW, rd, dist);
        mirror = mix(mirror, hit.rgb, hit.a * 0.62); // (where the trace finds nothing, behind her, the patch has the plain color: closer to it, no block with an edge stands over her)
      #endif
      col = win * T + mirror * (1.0 - T);
      vec3 foamBelow = skyIrr * 0.5 + uUnderColor * 0.3;
      // (from below a raft of foam is a soft bright patch in the ceiling, never a sheet of paper)
      col = mix(col, foamBelow * (0.85 + 0.4 * laceRaw), smoothstep(0.0, 1.0, foamSoft) * 0.3);
    }
    // living light: the torn lip of a wave, and what somebody stirs (seaGlow.js), shine blue from inside. After the foam and not before it, or
    // the white bleaches it, and divided by the balance of the night, or blue is white. It is threads and single cells and hardly any even
    // light: foam keeps its own shade under it, and a wave that rolls over the lens is a wave and no lamp
    if (uBio > 0.0) {
      vec2 qx = dFdx(q), qy = dFdy(q); float px = min(length(qx), length(qy)), foot = max(length(qx), length(qy)), bk = uBio * (1.0 - smoothstep(0.05, 0.45, uDay)), bg = 0.0;
      if (vEnv > 0.002 || q.y > -14.0) {
        // (along the beach it comes in runs: a stretch of the crest lights up as it breaks, and the next one stays dark)
        float run = smoothstep(0.36, 0.66, vnoise(vec2(q.x * 0.11 + torn.w * 17.3, uTime * 0.3 + torn.w * 5.1)) * 0.7 + vnoise(vec2(q.x * 0.43 - torn.w * 9.1, uTime * 0.7)) * 0.3);
        if (run * (whiteK + torn.x + torn.y + torn.z + faceK) > 0.01) {
          float th = threads(q / vec2(0.15, 0.085), uTime, foot / 0.085) * grain(q * 105.0, uTime, foot * 105.0), tb = smoothstep(0.42, 0.72, boil * 0.75 + laceRaw * 0.25), soft = smoothstep(5.0, 18.0, dist);
          bg = run * (4.0 * whiteK * (1.0 - whiteK) * (0.12 + 0.9 * th) * (0.35 + tb) + torn.x * (0.25 + 1.1 * tb * tb) + whiteK * tb * (0.1 + 0.25 * soft + th) + torn.y * (0.15 + 0.9 * th) + torn.z * (0.12 + 0.7 * th) + faceK * 0.1 * th);
          bg *= mix(0.5, 1.7, smoothstep(1.5, 13.0, dist)); // (near the lens it fills the picture)
        }
      }
      // (what is remembered of the water is coarse: it is read softly, and bent, or its squares show)
      float cell = 1.0 / (uStirAt.z * 128.0); vec2 sq = q / cell;
      vec2 su = (sq + 1.3 * vec2(vnoise(sq * 0.6), vnoise(sq * 0.6 + 31.0)) - 0.65) * cell; su = (su - uStirAt.xy) * uStirAt.z + 0.5;
      float st = max(abs(su.x - 0.5), abs(su.y - 0.5)) < 0.49 ? stirred(su) : 0.0;
      if (st > 0.003) bg += st * (0.14 + 2.3 * threads(sq * 1.9, uTime * 1.6, foot / cell * 1.9)) * grain(sq * 11.0, uTime * 1.6, foot / cell * 11.0);
      // single cells, each lit for a moment, points from whatever side they are seen
      float seed = min(1.0, st * 1.8 + bg * 0.6), sp = 0.0;
      if (seed > 0.02 && px < 0.014) {
        vec2 to = normalize(V.xz + 1e-4); float flatK = max(abs(dot(Nm, V)), 0.28);
        sp = (cells(q, uTime, 24.0, 0.4, to, flatK, px) + 0.7 * cells(q + 3.7, uTime, 57.0, 0.3, to, flatK, px)) * seed * (0.3 + 1.2 * smoothstep(0.3, 0.7, vnoise(q * 5.1) * 0.6 + vnoise(q * 13.0) * 0.4));
      }
      bg = 1.4 * (1.0 - exp(-0.75 * bg)) * (1.0 - 0.85 * herK); sp *= 1.0 - 0.6 * herK; // (what one sees of herself through the water stays herself)
      float hot = smoothstep(0.1, 0.9, bg);
      col *= mix(vec3(1.0), vec3(0.3, 0.55, 1.0), smoothstep(0.15, 0.9, bg) * 0.5 * min(1.0, bk * 12.0));
      col += (mix(vec3(0.0, 0.15, 0.78), vec3(0.03, 0.55, 1.0), hot) * bg * (0.6 + bg) * 1.6 + vec3(0.2, 0.7, 1.0) * sp * 3.5) / uWB * bk * (gl_FrontFacing ? 1.0 : 0.6);
    }
    // the far sea melts into the air above it: no knife edge at the horizon
    if (gl_FrontFacing) {
      vec3 hz = sky(normalize(vec3(-V.x, 0.035, -V.z)), 2.0);
      col = mix(col, hz, smoothstep(180.0, 850.0, dist) * 0.55 + smoothstep(500.0, 1500.0, dist) * 0.3);
    }
    gl_FragColor = vec4(col, 1.0);
    #include <fog_fragment>
    if (!gl_FrontFacing) gl_FragColor.rgb += waterRays(-V, uTime);
  }
`;

// Tileable bubble cells (Worley): R = distance to the nearest bubble center, G = distance to the cell wall, B = a random number per cell.
function foamTexture(n = 512, cells = 20, seed = 5) {
  let a = seed >>> 0;
  const rnd = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const px = new Float32Array(cells * cells), py = new Float32Array(cells * cells), pr = new Float32Array(cells * cells);
  for (let i = 0; i < cells * cells; i++) { px[i] = rnd(); py[i] = rnd(); pr[i] = rnd(); }
  const data = new Uint8Array(n * n * 4);
  const cs = n / cells, wall = new Float32Array(n * n), whose = new Uint16Array(n * n), wide = new Float32Array(cells * cells);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const cx = Math.floor(x / cs), cy = Math.floor(y / cs);
    let d1 = 9, d2 = 9, who = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const gx = (cx + i + cells) % cells, gy = (cy + j + cells) % cells;
      const dx = cx + i + px[gy * cells + gx] - x / cs, dy = cy + j + py[gy * cells + gx] - y / cs;
      const d = Math.hypot(dx, dy);
      if (d < d1) { d2 = d1; d1 = d; who = gy * cells + gx; } else if (d < d2) d2 = d;
    }
    const o = (y * n + x) * 4;
    // B: a random number per bubble (its size)
    data[o] = Math.min(255, d1 * 255); data[o + 2] = pr[who] * 255; data[o + 3] = 255;
    wall[y * n + x] = d2 - d1; whose[y * n + x] = who; if (d2 - d1 > wide[who]) wide[who] = d2 - d1;
  }
  // G: how far from the wall. (the smallest cells are all wall, and lay in the lace as pale panes with sharp corners: they get a hole as well)
  for (let i = 0; i < n * n; i++) data[i * 4 + 1] = Math.min(255, wall[i] * 255 * Math.max(1, Math.min(6, 0.5 / Math.max(0.02, wide[whose[i]]))));
  const t = new THREE.DataTexture(data, n, n, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true; t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

export function createWater(scene) {
  // (what is stirred round her on a dark night: seaGlow.js writes into it. Always bound, black when nothing shines, so there is one program)
  const stir = new THREE.DataTexture(new Uint8Array(128 * 128), 128, 128, THREE.RedFormat, THREE.UnsignedByteType);
  stir.minFilter = stir.magFilter = THREE.LinearFilter; stir.needsUpdate = true;
  const N = 300;
  const g = new THREE.PlaneGeometry(2, 2, N, N);
  g.rotateX(-Math.PI / 2);
  const p = g.attributes.position;
  const R = 900;
  for (let i = 0; i < p.count; i++) {
    const remap = (u) => R * (0.07 * u + 0.93 * u * u * u);
    p.setXYZ(i, remap(p.getX(i)), 0, remap(p.getZ(i)));
  }
  g.computeBoundingSphere();
  g.boundingSphere.radius = 1e5;

  // the surf and swash get their own fine strip: crests and the swash front are sharp there
  const SX = 160, SZ0 = -62, SZ1 = 13.5;
  const sg = new THREE.PlaneGeometry(SX, SZ1 - SZ0, 200, Math.round((SZ1 - SZ0) / 0.25));
  sg.rotateX(-Math.PI / 2);
  sg.translate(0, 0, (SZ0 + SZ1) / 2);
  sg.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);

  // coarse heights for the whole world, fine heights for the beach and surf
  const coarse = heightTexture(-330, 330, -1460, 170, 192, 480);
  const fine = heightTexture(-72, 72, -64, 112, 288, 352);

  const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uCenter: { value: new THREE.Vector2() } }]);
  Object.assign(uniforms, {
    uHCoarse: { value: coarse }, uHFine: { value: fine }, uRays: U.uRays,
    uOcean0: { value: null }, uOcean1: { value: null }, uOcean2: { value: null },
    uOceanInvL: { value: new THREE.Vector3(1, 1, 1) }, uChop: { value: 1 }, uWhitecaps: { value: 0 },
    uOpaque: { value: null }, uOpaqueDepth: { value: null }, uProj: { value: new THREE.Matrix4() }, uInvProj: { value: new THREE.Matrix4() },
    uSky: { value: null }, uSkyLod: { value: 7 }, uSunE: { value: 1 },
    uZoneCol: { value: ZONE.map(() => new THREE.Color()) },
    uSigma: { value: new THREE.Vector3(0.32, 0.075, 0.07) },
    uSssCol: { value: new THREE.Color(0.16, 0.52, 0.44) }, uBio: { value: 0 }, uStir: { value: stir }, uStirAt: { value: new THREE.Vector3(0, 0, 0.05) }, uWB: { value: new THREE.Vector3(1, 1, 1) },
    uGlintDir0: { value: new THREE.Vector3(0, 1, 0) }, uGlintCol0: { value: new THREE.Color() },
    uGlintDir1: { value: MOON_DIR.clone() }, uMoonPath: { value: new THREE.Vector2(1, 0.012) }, uGlintCol1: { value: new THREE.Color() },
    uFoam: { value: foamTexture() }, uStripOn: { value: 1 }, uEyes: U.uEyes, uBody: { value: new THREE.Vector4(0, 0, 1, 0) }, uHer: { value: [new THREE.Vector4(0, 1e4, 0, 1), new THREE.Vector4(0, 1e4, 0, 1)] }, uSee: { value: 0 }, uClear: { value: 0 },
  });
  for (const k of ['uTime', 'uDay', 'uRain', 'uSunDir', 'uSunColor', 'uUnderColor', 'uWarm', 'uInvViewProj', 'uInvRes', 'uSunEnter', ...FOG_UNIFORMS]) uniforms[k] = U[k];
  Object.assign(uniforms, CS);

  const mat = new THREE.ShaderMaterial({
    uniforms, fog: true, side: THREE.DoubleSide, depthWrite: true,
    defines: { CASCADES: 3 },
    vertexShader: VERT, fragmentShader: FRAG,
  });
  const mesh = new THREE.Mesh(g, mat);
  mesh.frustumCulled = false;
  scene.add(mesh);
  const stripMat = new THREE.ShaderMaterial({
    uniforms, fog: true, side: THREE.DoubleSide, depthWrite: true,
    defines: { CASCADES: 3, SURF_STRIP: 1 },
    vertexShader: VERT, fragmentShader: FRAG,
  });
  const strip = new THREE.Mesh(sg, stripMat);
  strip.frustumCulled = false;
  strip.layers.set(1); // LAYER.WATER
  strip.userData.layerDone = true;
  scene.add(strip);

  const tmp = new THREE.Color();
  return {
    mesh, strip, uniforms,
    // tier: cascades and screen-space reflections
    setTier(t, cascades) {
      const ssr = !!t.ssr;
      for (const m of [mat, stripMat]) {
        const d = m.defines;
        if (d.CASCADES === cascades && !!d.SSR === ssr) continue;
        d.CASCADES = cascades;
        if (ssr) d.SSR = 1; else delete d.SSR;
        m.needsUpdate = true;
      }
    },
    update(camPos, ctx) {
      uniforms.uCenter.value.set(Math.round(camPos.x), Math.round(camPos.z));
      strip.visible = camPos.z > -150 && camPos.z < 140;
      uniforms.uStripOn.value = strip.visible ? 1 : 0;
      const { ocean, opaque, camera, skyCube, day, warm, sunE, sunTrans, moonVis, moonDir } = ctx;
      if (ctx.body) uniforms.uBody.value.fromArray(ctx.body); else uniforms.uBody.value.w = 0;
      uniforms.uHer.value.forEach((v, i) => { const p = ctx.turtles && ctx.turtles[i]; if (p) v.set(p.pos.x, p.pos.y, p.pos.z, p.size * 1.15 + 0.22); else v.y = 1e4; });
      uniforms.uSee.value = ctx.see || 0;
      if (moonDir) uniforms.uGlintDir1.value.copy(moonDir);
      if (ocean) {
        const tx = ocean.textures;
        uniforms.uOcean0.value = tx[0]; uniforms.uOcean1.value = tx[1] || tx[0]; uniforms.uOcean2.value = tx[2] || tx[0];
        uniforms.uOceanInvL.value.set(1 / ocean.L.x, 1 / ocean.L.y, 1 / ocean.L.z);
      }
      if (opaque) { uniforms.uOpaque.value = opaque.texture; uniforms.uOpaqueDepth.value = opaque.depthTexture; }
      if (camera) { uniforms.uProj.value.copy(camera.projectionMatrix); uniforms.uInvProj.value.copy(camera.projectionMatrixInverse); }
      if (skyCube) { uniforms.uSky.value = skyCube.texture; uniforms.uSkyLod.value = skyCube.maxLod; }
      uniforms.uSunE.value = sunE;
      // the sun where the sky draws it, and the moon, each fading with the sky's own rules
      uniforms.uGlintDir0.value.copy(U.uSkySun.value);
      const fx = ctx.fx;
      if (fx) {
        // the real sky: sun and moon glitter in the same units as everything else
        uniforms.uGlintCol0.value.copy(fx.sunIrr);
        uniforms.uWB.value.copy(fx.wb);
        uniforms.uGlintCol1.value.copy(fx.moonGlint || fx.moonIrr).multiplyScalar(2.0);
      } else {
        uniforms.uGlintCol0.value.copy(sunTrans).multiplyScalar(2.8 * smoothstep(-0.02, 0.03, U.uSkySun.value.y));
        uniforms.uGlintCol1.value.setRGB(0.72, 0.8, 1.0).multiplyScalar(0.95 * moonVis);
      }
      // how much light falls on the sea right now, relative to a clear noon
      // (before sunrise and after sunset it all comes from the sky, from every side, and half of it does get in: counted like a sun on
      // the horizon the deep water under her was a black hole in the rose of the morning)
      const twi = fx ? smoothstep(0.08, -0.03, U.uSkySun.value.y) * smoothstep(-0.2, -0.07, U.uSkySun.value.y) : 0;
      const lightK = fx ? Math.min(1.4, (fx.skyIrr + (0.2126 * fx.keyIrr.r + 0.7152 * fx.keyIrr.g + 0.0722 * fx.keyIrr.b) * Math.max(fx.keyW.y, 0)) / 5.2) : -1;
      // color of optically deep water seen from above, per zone
      ZONE.forEach((Z, i) => {
        if (lightK >= 0) {
          // the sea's own color is the light it scatters back: it takes the color of that light, and with the
          // sun low little of it gets in at all (the surface is then mostly a mirror of the sky)
          const I = fx.illum, im = Math.max(I.r, I.g, I.b, 1e-12), low = 0.1 + 0.9 * smoothstep(0.02, 0.45, fx.keyW.y), own = 0.7 * twi;
          tmp.copy(Z.day).multiplyScalar(0.17 * Math.max(lightK * low, 3.4 * twi * smoothstep(0, 0.16, lightK)));
          tmp.r *= lerp(I.r / im, 0.75, own); tmp.g *= lerp(I.g / im, 0.8, own); tmp.b *= lerp(I.b / im, 1, own);
          tmp.lerp(new THREE.Color(0.06, 0.05, 0.08).multiplyScalar(lightK), warm * 0.25);
        }
        else { tmp.copy(Z.night).lerp(Z.day, day).multiplyScalar(lerp(0.2, 0.16, day)); tmp.lerp(new THREE.Color(0.06, 0.05, 0.08), warm * 0.25); }
        if (fx && fx.star) { tmp.r += fx.starSea[0] * fx.star; tmp.g += fx.starSea[1] * fx.star; tmp.b += fx.starSea[2] * fx.star; } // (a swim under stars alone: see atmosphere.js)
        uniforms.uZoneCol.value[i].copy(tmp);
      });
      // calmer by the beach, more wind and whitecaps offshore
      const z = camPos.z;
      uniforms.uChop.value = lerp(0.55, 1.0, smoothstep(-6, -90, z)) * lerp(1, 1.12, smoothstep(-720, -1000, z));
      uniforms.uWhitecaps.value = smoothstep(-30, -200, z) * lerp(0.55, 1.0, smoothstep(-400, -800, z));
    },
  };
}
