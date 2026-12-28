import * as THREE from 'three';
import { CS, GLSL_CLOUD_SHADOW, LIGHTS_BEGIN_CS } from '../world/skyfx.js';

// Global uniforms shared by every custom shader in the world.
export const U = {
  uTime: { value: 0 },
  uDay: { value: 0 }, // 0 = moonlit night, 1 = full day
  uSunDir: { value: new THREE.Vector3(0.25, 0.4, -1).normalize() },
  uSunColor: { value: new THREE.Color(0.7, 0.8, 1.0) },
  uCaustic: { value: 1 },
  uSunEnter: { value: 1 }, // how much of the key light gets through the sea surface (a low sun is mostly mirrored)
  uRimColor: { value: new THREE.Color(0.2, 0.3, 0.45) },
  uUnderColor: { value: new THREE.Color(0.05, 0.3, 0.35) },
  uCamUnder: { value: 0 },
  uMoonK: { value: 0 }, // how much of the light on the beach is the moon's, 0..1 (silver on the sand, blue in the shade)
  uRain: { value: 0 }, // rain on the sand and rings on the water, 0..1
  uWarm: { value: 0 }, // sunrise / sunset glow, 0..1
  uSkySun: { value: new THREE.Vector3(0.25, 1.0, 0.55).normalize() },
  // multi-pass rendering: which side of the sea surface transparent overlays draw on
  // (-1 below, +1 above, 0 both), plus what they need to rebuild world positions
  uWaterSide: { value: 0 },
  uInvViewProj: { value: new THREE.Matrix4() },
  uInvRes: { value: new THREE.Vector2(1, 1) },
  // caustics map from the FFT surface (caustics.js); mode 0 falls back to the procedural pattern
  uCausticTex: { value: null },
  uCausticMode: { value: 0 },
  uCausticDir: { value: new THREE.Vector3(0, -1, 0) },
  uCausticL: { value: 11.3 },
  uCausticLod: { value: 8 },
  uDetail: { value: 1 }, // triplanar micro-detail normals (off on Low)
  // the water column as a diver sees it (set by the atmosphere while the camera is under the sea):
  // light dies with distance at a different rate per color, and the haze it fades into is bright toward
  // the surface, dim toward the depths, with a glow around the sun
  uFogExt: { value: new THREE.Vector4(0, 0, 0, 0) }, // rgb = extinction per unit, w = 1 under water
  uFogUp: { value: new THREE.Color(0, 0, 0) },
  uFogDn: { value: new THREE.Color(0, 0, 0) },
  uFogSun: { value: new THREE.Vector4(0, 1, 0, 0) }, // toward the sun as refracted into the water, w = glow strength
  uFogSunCol: { value: new THREE.Color(0, 0, 0) },
};
U.uRays = { value: new THREE.Vector3() };
U.uEyes = { value: 0 }; // 1 while the lens is where her own eyes are (player/eyes.js): then nothing may dissolve before it
export const FOG_UNIFORMS = ['uFogExt', 'uFogUp', 'uFogDn', 'uFogSun', 'uFogSunCol'];
export const fogUniforms = (sh) => { if (sh && sh.uniforms) for (const k of FOG_UNIFORMS) if (!sh.uniforms[k]) sh.uniforms[k] = U[k]; };

export const GLSL_WATERFOG = /* glsl */ `
uniform vec4 uFogExt; uniform vec3 uFogUp; uniform vec3 uFogDn; uniform vec4 uFogSun; uniform vec3 uFogSunCol;
vec3 waterFogColor(vec3 mid, vec3 dir){
  float up = dir.y;
  vec3 c = up > 0.0 ? mix(mid, uFogUp, pow(up, 0.8)) : mix(mid, uFogDn, pow(-up, 0.65));
  float s = max(dot(dir, uFogSun.xyz), 0.0);
  return c + uFogSunCol * (pow(s, 5.0) * 0.3 + pow(s, 28.0) * 0.5) * uFogSun.w;
}
`;

// Light coming down through the water, for the tier that has no shafts in it: a fan of soft beams from where the sun stands, drawn on what
// lies behind everything, the water itself and the underside of the sea. (needs GLSL_WATERFOG and GLSL_NOISE)
export const GLSL_WATERRAYS = /* glsl */ `
uniform vec3 uRays;
vec3 waterRays(vec3 d, float time){
  if (uRays.g < 0.002) return vec3(0.0);
  vec3 s = normalize(uFogSun.xyz + vec3(0.0, 0.0001, 0.0)), t = normalize(cross(s, vec3(0.31, 0.0, 0.95))), b = cross(s, t);
  vec2 q = vec2(dot(d, t), dot(d, b)); float l = length(q), up = smoothstep(0.0, 0.62, d.y); // (nothing at the horizon: there the far sea floor begins, and it has none)
  up *= 0.5 + 0.5 * up; q /= max(l, 1e-3);
  float n = vnoise(q * 8.0 + time * 0.05) * 0.55 + vnoise(q * 21.0 - time * 0.08) * 0.45;
  return uRays * up * (0.4 + 1.3 * smoothstep(0.38, 0.82, n) * smoothstep(0.02, 0.35, l));
}
`;

// Every material that takes fog takes the water column instead while the camera is under the sea.
// (Above the sea the stock fog runs as before; the uniforms default to zero, which selects it.)
THREE.ShaderChunk.fog_pars_vertex = /* glsl */ `
#ifdef USE_FOG
  varying float vFogDepth; varying vec3 vFogDir;
#endif`;
THREE.ShaderChunk.fog_vertex = /* glsl */ `
#ifdef USE_FOG
  vFogDepth = - mvPosition.z;
  vFogDir = mvPosition.xyz * mat3(viewMatrix);
#endif`;
THREE.ShaderChunk.fog_pars_fragment = /* glsl */ `
#ifdef USE_FOG
  uniform vec3 fogColor; varying float vFogDepth; varying vec3 vFogDir;
  #ifdef FOG_EXP2
    uniform float fogDensity;
  #else
    uniform float fogNear; uniform float fogFar;
  #endif
  ${GLSL_WATERFOG}
#endif`;
THREE.ShaderChunk.fog_fragment = /* glsl */ `
#ifdef USE_FOG
  if (uFogExt.w > 0.5) {
    float wfD = length(vFogDir);
    vec3 wfT = exp(-uFogExt.rgb * wfD);
    gl_FragColor.rgb = gl_FragColor.rgb * wfT + waterFogColor(fogColor, vFogDir / max(wfD, 1e-4)) * (1.0 - wfT);
  } else {
    #ifdef FOG_EXP2
      float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
    #else
      float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
    #endif
    gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );
  }
#endif`;
// (materials without a hook of their own get the uniforms here; patched ones add them in their hook)
THREE.Material.prototype.onBeforeCompile = function (sh) { fogUniforms(sh); };

export const CAUSTIC_DEPTH = 4.0; // meters below the surface where the caustics map is sharpest

// Fragment clip for transparent overlays, so the half under the sea renders before
// the water (and is refracted by it) and the half above renders after it.
export const CLIP_HEAD = /* glsl */ `uniform float uWaterSide; uniform mat4 uInvViewProj; uniform vec2 uInvRes;`;
export const CLIP_BODY = /* glsl */ `
  if (uWaterSide != 0.0) {
    vec4 wcP = uInvViewProj * vec4(gl_FragCoord.xy * uInvRes * 2.0 - 1.0, gl_FragCoord.z * 2.0 - 1.0, 1.0);
    if (uWaterSide * (wcP.y / wcP.w) < 0.0) discard;
  }`;
const MAIN_RE = /void\s+main\s*\(\s*(void)?\s*\)\s*\{/;
export function injectClip(shader) {
  for (const k of ['uWaterSide', 'uInvViewProj', 'uInvRes']) shader.uniforms[k] = U[k];
  shader.fragmentShader = shader.fragmentShader.replace(MAIN_RE, (m) => `${CLIP_HEAD}\n${m}\n${CLIP_BODY}\n`);
}

export const GLSL_NOISE = /* glsl */ `
float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float hash13(vec3 p3){ p3 = fract(p3 * .1031); p3 += dot(p3, p3.zyx + 31.32); return fract((p3.x + p3.y) * p3.z); }
vec3 hash33(vec3 p3){ p3 = fract(p3 * vec3(.1031, .1030, .0973)); p3 += dot(p3, p3.yxz + 33.33); return fract((p3.xxy + p3.yxx) * p3.zyx); }
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f*f*(3.-2.*f);
  return mix(mix(hash12(i), hash12(i+vec2(1,0)), u.x), mix(hash12(i+vec2(0,1)), hash12(i+vec2(1,1)), u.x), u.y); }
float fbm2(vec2 p){ float a = .5, s = 0.; for(int i=0;i<4;i++){ s += a*vnoise(p); p = p*2.03 + 17.1; a *= .5; } return s; }
vec2 voronoi3(vec3 p){ vec3 i = floor(p); vec3 f = fract(p); float f1 = 8., f2 = 8.;
  for(int z=-1;z<=1;z++) for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){
    vec3 g = vec3(float(x),float(y),float(z)); vec3 o = hash33(i+g); vec3 r = g + o - f; float d = dot(r,r);
    if(d < f1){ f2 = f1; f1 = d; } else if(d < f2){ f2 = d; } }
  return vec2(sqrt(f1), sqrt(f2)); }
`;

// Swash: after each surf wave breaks, a thin sheet of water runs up the beach and
// slides back. x varies the reach so the front is uneven. Returns (front z, phase, uprush).
export const GLSL_SWASH = /* glsl */ `
float swCrestOff(float x){ return 3.2 * sin(x * 0.021 + 0.8) + 1.4 * sin(x * 0.057 + 2.0) + 0.035 * x; }
float swSetAmp(float n){ float k = mod(n, 5.0); return k < 0.5 ? 1.0 : k < 1.5 ? 0.78 : k < 2.5 ? 1.18 : k < 3.5 ? 0.9 : 0.72; }
// how far up the sand cycle m runs at this x
float swashReach(float x, float m){ return (6.5 + 2.2 * sin(x * 0.07 + m * 1.7) + 1.2 * sin(x * 0.19)) * (0.55 + 0.45 * swSetAmp(-m - 1.0)); }
vec3 swashFront(float x, float t){
  float cyc = (5.2 * t - swCrestOff(x) + 2.0) / 30.0;
  float s = fract(cyc);
  float R = swashReach(x, floor(cyc));
  float f = s < 0.32 ? -1.0 + R * sin((s / 0.32) * 1.5707963) : -1.0 + R * (1.0 - smoothstep(0.32, 0.95, s));
  return vec3(f, s, s < 0.32 ? 1.0 : 0.0);
}
`;

export const GLSL_CAUSTIC = /* glsl */ `
float causticPattern(vec2 p, float t){
  vec2 i = p; float c = 1.0; float inten = .005;
  for (int n = 0; n < 3; n++) {
    float tt = t * (1.0 - (3.5 / float(n+1)));
    i = p + vec2(cos(tt - i.x) + sin(tt + i.y), sin(tt - i.y) + cos(tt + i.x));
    c += 1.0/length(vec2(p.x / (sin(i.x+tt)/inten), p.y / (cos(i.y+tt)/inten)));
  }
  c /= 3.0;
  c = 1.17 - pow(c, 1.4);
  return clamp(pow(abs(c), 8.0), 0.0, 2.5);
}
uniform sampler2D uCausticTex; uniform float uCausticMode; uniform vec3 uCausticDir; uniform float uCausticL; uniform float uCausticLod;
vec3 causticsAt(vec3 wp, vec3 n){
  // (nothing to compute above the water, or on a tier that has switched them off)
  if (wp.y > -0.06 || uCaustic < 0.002) return vec3(0.0);
  float depth = max(0.0, -wp.y);
  // sunlight loses red first, then green, on its way down
  // (and only below the swash line, so dry sand at the water's edge stays clean)
  // (light only focuses with some water above it: nothing at the waterline, full strength a meter and a half down)
  vec3 k = smoothstep(-0.25, 0.8, n.y) * smoothstep(-0.06, -1.5, wp.y) * exp(-vec3(0.09, 0.035, 0.03) * depth) * uCaustic * mix(vec3(1.0), vec3(0.5, 0.8, 1.45), uMoonK); // (by the moon it is blue grey: the sand's own yellow does not show)
  if (uCausticMode > 1.5) {
    // (Low: one small still picture of the net, laid over itself twice and drifting two ways. Where both have a line the light flashes,
    // so it dances like the real thing for the price of two lookups)
    if (k.g < 0.004) return vec3(0.0);
    vec2 s = wp.xz - uCausticDir.xz * (depth / max(-uCausticDir.y, 0.2));
    float a = texture2D(uCausticTex, s * 0.17 + vec2(uTime * 0.021, uTime * 0.013)).r, b = texture2D(uCausticTex, s.yx * 0.128 + vec2(0.37 - uTime * 0.016, uTime * 0.019)).r;
    float c = min(a, b);
    return k * (c * 2.6 + a * b * 6.5);
  }
  if (uCausticMode > 0.5) {
    // follow the refracted sunlight back up to where it entered the surface
    vec2 s = wp.xz - uCausticDir.xz * (depth / max(-uCausticDir.y, 0.2));
    // sharpest a few meters down, softer above and below the focal depth
    float blur = log2(1.0 + abs(depth - ${CAUSTIC_DEPTH.toFixed(1)}) * 0.7) + 0.25;
    vec3 c = textureLod(uCausticTex, s / uCausticL, min(blur, uCausticLod)).rgb;
    c = mix(vec3(1.0), min(c, vec3(12.0)), greaterThanEqual(c, vec3(0.0)));
    // (the colors of the spectrum separate only at the very edge of a bright line: a hint, not confetti)
    c = mix(vec3(dot(c, vec3(0.3333))), c, 0.2);
    return max(c - 0.8, 0.0) * 1.2 * k;
  }
  vec2 p1 = mod(wp.xz * 0.21, 6.2831853) - 250.0;
  vec2 p2 = mod(wp.xz * 0.13 + 1.7, 6.2831853) - 250.0;
  float c = causticPattern(p1, uTime * 0.55) * 0.65 + causticPattern(p2, uTime * 0.42 + 3.0) * 0.5;
  return c * k;
}
`;

// Value noise with its analytic gradient, and a triplanar micro-detail bump built from it.
export const GLSL_DETAIL = /* glsl */ `
uniform float uDetail;
vec3 vnoiseD(vec2 p){
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f), du = 6.0 * f * (1.0 - f);
  float a = hash12(i), b = hash12(i + vec2(1.0, 0.0)), c = hash12(i + vec2(0.0, 1.0)), d = hash12(i + vec2(1.0, 1.0));
  float k = a - b - c + d;
  return vec3(a + (b - a) * u.x + (c - a) * u.y + k * u.x * u.y, du * (vec2(b - a, c - a) + k * u.yx));
}
vec2 detailGrad(vec2 p){ return vnoiseD(p).yz + vnoiseD(p * 2.71 + 7.3).yz * 0.5; }
// world-space slope of a fine procedural relief, projected from three planes
vec3 detailBump(vec3 p, vec3 n, float scale){
  vec3 w = pow(abs(n), vec3(4.0));
  w /= (w.x + w.y + w.z + 1e-4);
  vec3 g = vec3(0.0);
  if (w.x > 0.05) { vec2 d = detailGrad(p.zy * scale); g += vec3(0.0, d.y, d.x) * w.x; }
  if (w.y > 0.05) { vec2 d = detailGrad(p.xz * scale); g += vec3(d.x, 0.0, d.y) * w.y; }
  if (w.z > 0.05) { vec2 d = detailGrad(p.xy * scale); g += vec3(d.x, d.y, 0.0) * w.z; }
  return g;
}
`;

const COMMON_HEAD = /* glsl */ `
uniform float uTime; uniform float uDay; uniform float uCaustic; uniform float uSunEnter; uniform vec3 uRimColor; uniform vec3 uSunDir; uniform vec3 uSunColor; uniform float uMoonK;
varying vec3 vWPos; varying vec3 vWNrm; varying vec3 vObj;
`;

/**
 * Patch a MeshStandardMaterial with world-space varyings, caustics, rim light
 * and optional custom snippets.
 * opts: key, uniforms, vertexHead, vertexTransform (modify `transformed`),
 *       fragHead, fragDiffuse (modify diffuseColor), fragRoughness (modify roughnessFactor),
 *       fragNormal, fragEmissive, caustics (strength, default 1), rim (strength, default 0),
 *       detail ({ scale, strength, far }: triplanar micro-detail normals),
 *       translucency (strength: sunlight glowing through thin, backlit parts),
 *       vertexNormal (runs after beginnormal_vertex: may set objectNormal),
 *       fragAO (runs after aomap_fragment: may scale reflectedLight), defines
 */
// what a shader is made of, as a short number: two materials with the same text are one shader. They used to be told apart by name, and 51 of
// the 300 shaders built at the start were copies of another one (the same leaf wetness for twenty five plants)
const PARTS = ['vertexHead', 'vertexNormal', 'vertexTransform', 'vertexBody', 'fragHead', 'fragDiffuse', 'fragRoughness', 'fragNormal', 'fragAO', 'fragEmissive'];
function textKey(opts, numbers) {
  const s = PARTS.map((k) => opts[k] || '').join('\u0001') + '\u0001' + JSON.stringify(numbers);
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909); b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return `t${s.length}_${(a >>> 0).toString(36)}${(b >>> 0).toString(36)}`;
}
export function patchMaterial(mat, opts = {}) {
  const key = opts.key || 'm' + Math.random().toString(36).slice(2);
  const cs = opts.caustics ?? 1.0;
  const rim = opts.rim ?? 0.0;
  const det = opts.detail;
  const tl = opts.translucency ?? 0.0;
  mat.userData.uniforms = opts.uniforms || {};
  if (opts.defines) mat.defines = Object.assign(mat.defines || {}, opts.defines);
  const clipped = () => mat.transparent && !mat.userData.decal;
  const own = (sh) => {
    for (const k of ['uTime', 'uDay', 'uCaustic', 'uSunEnter', 'uRimColor', 'uSunDir', 'uSunColor', 'uMoonK', 'uCausticTex', 'uCausticMode', 'uCausticDir', 'uCausticL', 'uCausticLod', 'uDetail']) sh.uniforms[k] = U[k];
    Object.assign(sh.uniforms, CS);
    fogUniforms(sh);
    if (clipped()) injectClip(sh);
    Object.assign(sh.uniforms, mat.userData.uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${COMMON_HEAD}\n${GLSL_NOISE}\n${opts.vertexHead || ''}`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${opts.vertexNormal || ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvObj = position;\n${opts.vertexTransform || ''}`)
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        {
          vec4 cwp = vec4(transformed, 1.0);
          vec3 cwn = objectNormal;
          #ifdef USE_INSTANCING
            cwp = instanceMatrix * cwp;
            cwn = mat3(instanceMatrix) * cwn;
          #endif
          cwp = modelMatrix * cwp;
          vWPos = cwp.xyz;
          vWNrm = normalize(mat3(modelMatrix) * cwn);
        }
        ${opts.vertexBody || ''}`
      );
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${COMMON_HEAD}\n${GLSL_NOISE}\n${GLSL_CAUSTIC}\n${GLSL_CLOUD_SHADOW}\nfloat csT = 1.0;\n${det ? GLSL_DETAIL : ''}\n${opts.fragHead || ''}`)
      // clouds shade the key light (and the caustics it makes)
      .replace('#include <lights_fragment_begin>', LIGHTS_BEGIN_CS)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${opts.fragDiffuse || ''}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${opts.fragRoughness || ''}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${opts.fragNormal || ''}
        ${det ? `if (uDetail > 0.5) {
          float dFade = smoothstep(${(det.far ?? 22).toFixed(1)}, ${((det.far ?? 22) * 0.25).toFixed(1)}, length(cameraPosition - vWPos));
          if (dFade > 0.01) {
            vec3 nWd = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
            nWd = normalize(nWd - detailBump(vWPos, nWd, ${det.scale.toFixed(3)}) * ${det.strength.toFixed(3)} * dFade);
            normal = normalize((viewMatrix * vec4(nWd, 0.0)).xyz);
          }
        }` : ''}`)
      // (under the sea the key light is only what crossed the surface: with the sun on the horizon, almost none.
      // Without this the seabed at sunrise was as bright as at noon wherever no shadow happened to fall)
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>
        if (vWPos.y < -0.04) { float enterK = mix(1.0, uSunEnter, smoothstep(-0.04, -0.3, vWPos.y)); reflectedLight.directDiffuse *= enterK; reflectedLight.directSpecular *= enterK; }
        ${opts.fragAO || ''}`)
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        csT = cloudShadow(vWPos);
        {
          vec3 nW = normalize(vWNrm);
          ${cs > 0 ? `totalEmissiveRadiance += diffuseColor.rgb * uSunColor * causticsAt(vWPos, nW) * ${cs.toFixed(3)} * csT;` : ''}
          ${rim > 0 ? `vec3 Vw = normalize(cameraPosition - vWPos); float rimF = pow(1.0 - max(dot(nW, Vw), 0.0), 4.0); totalEmissiveRadiance += uRimColor * rimF * ${rim.toFixed(3)};` : ''}
          ${tl > 0 ? `{
            // sunlight glowing through thin tissue when it is between the eye and the light
            vec3 Vt = normalize(cameraPosition - vWPos), Lt = normalize(uSunDir);
            float thru = pow(max(dot(Vt, -Lt), 0.0), 3.0) + max(-dot(nW, Lt), 0.0) * 0.25;
            vec3 absorb = exp(-vec3(0.09, 0.035, 0.03) * max(0.0, -vWPos.y));
            // (moonlight is too weak to glow through a flipper)
            totalEmissiveRadiance += diffuseColor.rgb * uSunColor * absorb * thru * smoothstep(-0.05, 0.1, Lt.y) * ${tl.toFixed(3)} * (0.12 + 0.88 * uDay) * csT;
          }` : ''}
        }
        ${opts.fragEmissive || ''}`
      );
  };
  const text = textKey(opts, [cs, rim, tl, det ? [det.far ?? 22, det.scale, det.strength] : 0]);
  mat.onBeforeCompile = own; mat.userData.shader = key;
  // (whoever puts lines of their own into the shader afterwards keeps the name as the key: what they add is not known here)
  mat.customProgramCacheKey = () => (mat.onBeforeCompile === own ? text : key) + (clipped() ? '_wc' : '');
  mat.userData.clipReady = true;
  return mat;
}

export function std(params = {}, opts = {}) {
  return patchMaterial(new THREE.MeshStandardMaterial(params), opts);
}

// Same patching on a physical material (clear coat, sheen and friends).
export function phys(params = {}, opts = {}) {
  return patchMaterial(new THREE.MeshPhysicalMaterial(params), opts);
}

// Soft round sprite shader chunk for Points.
export const POINT_FRAG_SOFT = /* glsl */ `
  vec2 pc = gl_PointCoord - 0.5;
  float d = length(pc);
  if (d > 0.5) discard;
`;

// The still picture of a caustic net for the Low tier (see causticsAt): causticPattern above, which repeats every 2 pi, worked out once.
let netTex = null;
export function causticNet(n = 256) {
  if (netTex) return netTex;
  const d = new Uint8Array(n * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const px = (x / n) * 6.2831853 - 250, py = (y / n) * 6.2831853 - 250, t = 23, inten = 0.005;
    let ix = px, iy = py, c = 1;
    for (let k = 0; k < 4; k++) {
      const tt = t * (1 - 3.5 / (k + 1)), jx = px + Math.cos(tt - ix) + Math.sin(tt + iy), jy = py + Math.sin(tt - iy) + Math.cos(tt + ix);
      ix = jx; iy = jy;
      c += 1 / Math.hypot((px * inten) / Math.sin(ix + tt), (py * inten) / Math.cos(iy + tt));
    }
    c = 1.17 - Math.pow(c / 4, 1.4);
    d[y * n + x] = Math.min(1, Math.pow(Math.abs(c), 8)) * 255;
  }
  netTex = new THREE.DataTexture(d, n, n, THREE.RedFormat, THREE.UnsignedByteType);
  netTex.wrapS = netTex.wrapT = THREE.RepeatWrapping; netTex.minFilter = THREE.LinearMipmapLinearFilter; netTex.magFilter = THREE.LinearFilter;
  netTex.generateMipmaps = true; netTex.anisotropy = 4; netTex.needsUpdate = true;
  return netTex;
}
