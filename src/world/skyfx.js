// The sky above Casey Key: a physically based atmosphere (@takram/three-atmosphere,
// tables generated on the GPU at startup) with volumetric clouds (@takram/three-clouds),
// lit by the real sun or, at night, the real moon. Aerial perspective and the clouds
// run as one postprocessing pass right after the scene. The same sky and clouds are
// baked, a face at a time, into the cube map the water reflects and the scene is lit
// by, and the clouds' shadow maps are sampled by every lit material, so cloud shadows
// drift over the sand and the sea. See tools/notes/takram.md for the findings behind
// each choice here.
import * as THREE from 'three';
import {
  AerialPerspectiveEffect, AtmosphereParameters, PrecomputedTexturesGenerator, SkyMaterial,
  SkyLightProbe, SunDirectionalLight, StarsGeometry,
  getSunDirectionECEF, getMoonDirectionECEF, getECIToECEFRotationMatrix, getAltitudeCorrectionOffset,
} from '@takram/three-atmosphere';
import { CloudsEffect, CloudShape, CloudShapeDetail, LocalWeather, Turbulence } from '@takram/three-clouds';
import { Ellipsoid, Geodetic, radians, degrees } from '@takram/three-geospatial';
import { TUNE } from '../tuning.js';
import { milkyWay } from './milkyWay.js';
import starsUrl from '../../node_modules/@takram/three-atmosphere/assets/stars.bin?url';
import { SITE } from './ephemeris.js';

const ATMOS = AtmosphereParameters.DEFAULT;
const ONE = new THREE.Color(1, 1, 1);
const lum = (c) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
// two kinds of cloud noise in one small tile: R soft heaps, G long fibres
let wispTex = null;
function wispNoise(n = 256) {
  if (wispTex) return wispTex;
  let a = 977; const rnd = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const add = (out, cx, cy, k, ridge) => {
    const g = Float32Array.from({ length: cx * cy }, rnd);
    for (let y = 0; y < n; y++) { const fy = (y / n) * cy, y0 = Math.floor(fy), ty = fy - y0, v = ty * ty * (3 - 2 * ty), y1 = (y0 + 1) % cy;
      for (let x = 0; x < n; x++) { const fx = (x / n) * cx, x0 = Math.floor(fx), tx = fx - x0, u = tx * tx * (3 - 2 * tx), x1 = (x0 + 1) % cx;
        const l = (g[y0 * cx + x0] * (1 - u) + g[y0 * cx + x1] * u) * (1 - v) + (g[y1 * cx + x0] * (1 - u) + g[y1 * cx + x1] * u) * v; out[y * n + x] += k * (ridge ? 1 - Math.abs(2 * l - 1) : l); } }
  };
  const R = new Float32Array(n * n), G = new Float32Array(n * n);
  add(R, 4, 4, 0.5); add(R, 9, 9, 0.27); add(R, 19, 19, 0.14); add(R, 41, 41, 0.09);
  add(G, 3, 9, 0.42, true); add(G, 7, 22, 0.3, true); add(G, 15, 47, 0.18); add(G, 34, 90, 0.1);
  const d = new Uint8Array(n * n * 2), put = (s, o) => { let lo = 1e9, hi = -1e9; for (const v of s) { if (v < lo) lo = v; if (v > hi) hi = v; } for (let i = 0; i < s.length; i++) d[i * 2 + o] = ((s[i] - lo) / (hi - lo)) * 255; };
  put(R, 0); put(G, 1);
  wispTex = new THREE.DataTexture(d, n, n, THREE.RGFormat, THREE.UnsignedByteType);
  wispTex.wrapS = wispTex.wrapT = THREE.RepeatWrapping; wispTex.minFilter = THREE.LinearMipmapLinearFilter; wispTex.magFilter = THREE.LinearFilter; wispTex.generateMipmaps = true; wispTex.unpackAlignment = 1; wispTex.needsUpdate = true;
  return wispTex;
}
const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

// Sky types: every one of them is a good-looking sky. Layers read a channel of the
// weather map (r small cumulus cells, g large cells, b streaky cirrus, a a uniform veil).
export const SKY_TYPES = {
  clear: { coverage: 0.12, layers: [{ channel: 'b', altitude: 9000, height: 600, densityScale: 0.002, shapeAmount: 0.4, shapeDetailAmount: 0, coverageFilterWidth: 0.5 }] },
  fair: { coverage: 0.3, layers: [
    { channel: 'r', altitude: 650, height: 700, densityScale: 0.25, weatherExponent: 1.3, shadow: true },
    { channel: 'g', altitude: 900, height: 1100, densityScale: 0.2, weatherExponent: 2.2, shadow: true } ] },
  cirrus: { coverage: 0.36, layers: [
    { channel: 'r', altitude: 700, height: 600, densityScale: 0.22, weatherExponent: 1.7, shadow: true },
    { channel: 'b', altitude: 8500, height: 700, densityScale: 0.004, shapeAmount: 0.5, shapeDetailAmount: 0, coverageFilterWidth: 0.5 },
    { channel: 'a', altitude: 10500, height: 400, densityScale: 0.0005, shapeAmount: 0.35, shapeDetailAmount: 0, coverageFilterWidth: 1 } ] },
  // the nesting night: thin streaks, and the moon shines through them
  moonrise: { coverage: 0.2, layers: [{ channel: 'b', altitude: 8600, height: 600, densityScale: 0.0022, shapeAmount: 0.5, shapeDetailAmount: 0, coverageFilterWidth: 0.6 }] },
  // high cloud only: streaks and veils that catch the color while the horizon stays open (dawn and sunset)
  veil: { coverage: 0.33, layers: [
    { channel: 'b', altitude: 8200, height: 800, densityScale: 0.005, shapeAmount: 0.55, shapeDetailAmount: 0, coverageFilterWidth: 0.55 },
    { channel: 'a', altitude: 10800, height: 450, densityScale: 0.0008, shapeAmount: 0.35, shapeDetailAmount: 0, coverageFilterWidth: 1 } ] },
  broken: { coverage: 0.62, layers: [
    { channel: 'g', altitude: 1100, height: 550, densityScale: 0.3, weatherExponent: 0.6, shapeAlteringBias: 0.5, coverageFilterWidth: 0.35, shadow: true },
    { channel: 'r', altitude: 1000, height: 450, densityScale: 0.25, weatherExponent: 0.8, coverageFilterWidth: 0.4, shadow: true } ] },
  // it rains: the same heaps closed up, and a veil behind them, so that no blue shows between
  rain: { coverage: 0.8, layers: [
    { channel: 'g', altitude: 1000, height: 600, densityScale: 0.26, weatherExponent: 0.45, shapeAlteringBias: 0.5, coverageFilterWidth: 0.5, shadow: true },
    { channel: 'r', altitude: 900, height: 450, densityScale: 0.22, weatherExponent: 0.6, coverageFilterWidth: 0.55, shadow: true },
    { channel: 'a', altitude: 6500, height: 600, densityScale: 0.004, shapeAmount: 0.3, shapeDetailAmount: 0, coverageFilterWidth: 1 } ] },
  towering: { coverage: 0.4, layers: [
    { channel: 'g', altitude: 700, height: 4200, densityScale: 0.3, weatherExponent: 1.8, shapeAlteringBias: 0.3, coverageFilterWidth: 0.5, shadow: true },
    { channel: 'r', altitude: 700, height: 800, densityScale: 0.22, weatherExponent: 1.2, shadow: true },
    { channel: 'b', altitude: 9000, height: 600, densityScale: 0.003, shapeAmount: 0.4, shapeDetailAmount: 0, coverageFilterWidth: 0.5 } ] },
};

// ---------------------------------------------------------------- cloud shadows for lit materials
export const CS = {
  uCsMap: { value: null },
  uCsMatrices: { value: [new THREE.Matrix4(), new THREE.Matrix4(), new THREE.Matrix4(), new THREE.Matrix4()] },
  uCsIntervals: { value: [new THREE.Vector2(), new THREE.Vector2(), new THREE.Vector2(), new THREE.Vector2()] },
  uCsCount: { value: 0 }, uCsNear: { value: 0.05 }, uCsFar: { value: 1 },
  uCsTopRadius: { value: 1 }, uCsCenter: { value: new THREE.Vector3() }, uCsSunDir: { value: new THREE.Vector3(0, 1, 0) },
  uKeyDir: { value: new THREE.Vector3(0, 1, 0) }, // toward the lamp the beach is lit by, on every quality (the clouds may still have the other one)
  uCsStrength: { value: 0.86 },
  // the land's skyline east of the beach (dune crest, houses), as heights along x: with the sun or the moon low
  // behind it, the beach lies in its shadow and the light comes through the gaps between the houses
  uSkyline: { value: null }, uSkylineP: { value: new THREE.Vector4(0, 1, 132, 0) },
};
export function setSkyline(tex, x0, width, z) { CS.uSkyline.value = tex; CS.uSkylineP.value.set(x0, 1 / width, z, tex ? 1 : 0); }
// CPU twin of the shader's horizonShadow: how much of the key light reaches a point on the beach (0..1)
export function skylineLit(pos, dir) {
  const P = CS.uSkylineP.value, tex = CS.uSkyline.value;
  if (!tex || P.w < 0.5 || dir.z < 0.03 || pos.z > P.z - 4) return 1;
  const t = (P.z - pos.z) / dir.z, hx = pos.x + dir.x * t, hy = pos.y + dir.y * t;
  const u = Math.min(0.97, Math.max(0.03, (hx - P.x) * P.y)); // (the island runs on past the measured stretch)
  const d = tex.image.data, n = tex.image.width, f = Math.min(n - 1.001, Math.max(0, u * n - 0.5)), i = Math.floor(f), k = f - i;
  const h = Math.max(2.3, ((d[i * 4] * (1 - k) + d[(i + 1) * 4] * k) / 255) * 40);
  const soft = 0.25 + t * 0.006;
  return Math.min(1, Math.max(0, (hy - h + soft) / (2 * soft)));
}
// fraction of the key light that gets through the clouds to a world position
export const GLSL_CLOUD_SHADOW = /* glsl */ `
  uniform highp sampler2DArray uCsMap;
  uniform mat4 uCsMatrices[4];
  uniform vec2 uCsIntervals[4];
  uniform int uCsCount;
  uniform float uCsNear, uCsFar, uCsTopRadius, uCsStrength;
  uniform vec3 uCsCenter, uCsSunDir;
  float csOpticalDepth(vec2 uv, int layer, float distToTop) {
    vec4 s = texture(uCsMap, vec3(uv, float(layer)));
    return min(s.b, s.g * max(0.0, distToTop - s.r));
  }
  uniform sampler2D uSkyline; uniform vec4 uSkylineP; uniform vec3 uKeyDir;
  float horizonShadow(vec3 wp) {
    if (uSkylineP.w < 0.5 || uKeyDir.z < 0.03 || wp.z > uSkylineP.z - 4.0) return 1.0;
    float t = (uSkylineP.z - wp.z) / uKeyDir.z;
    vec3 hit = wp + uKeyDir * t;
    if (hit.y > 30.0) return 1.0; // (well above every roof)
    float u = (hit.x - uSkylineP.x) * uSkylineP.y;
    // (a barrier island runs on past the stretch that was measured: beyond its ends the skyline keeps the height it
    // had there. Treated as open sky, a midsummer sun rising well north of east lit the whole shore from its first
    // minute, and the cloud shadow's nearest cascade then showed as a bright rectangle of water around her)
    u = clamp(u, 0.03, 0.97);
    float h = texture2D(uSkyline, vec2(u, 0.5)).r * 40.0;
    // (nowhere does the island lie lower than its dune crest: read as open sky, the gaps between the houses let a
    // sun still on the horizon through in straight-edged bands, and whatever the shadow map did not cover showed lit)
    h = max(h, 2.3);
    // the edge of the shadow softens with distance (the sun is a disc, the moon too)
    float soft = 0.45 + t * 0.012;
    return smoothstep(-soft, soft, hit.y - h);
  }
  float cloudShadow0(vec3 wp);
  float cloudShadow(vec3 wp) { return cloudShadow0(wp) * horizonShadow(wp); }
  float cloudShadow0(vec3 wp) {
    if (uCsCount == 0) return 1.0;
    vec3 a = wp - uCsCenter;
    float b = dot(uCsSunDir, a);
    float disc = b * b - (dot(a, a) - uCsTopRadius * uCsTopRadius);
    if (disc < 0.0) return 1.0;
    float distToTop = sqrt(disc) - b;
    if (distToTop <= 0.0) return 1.0;
    float depth = (-(viewMatrix * vec4(wp, 1.0)).z - uCsNear) / (uCsFar - uCsNear);
    int layer = uCsCount - 1;
    for (int i = 0; i < 4; i++) { if (i < uCsCount && depth < uCsIntervals[i].y) { layer = i; break; } }
    vec4 clip = uCsMatrices[layer] * vec4(wp, 1.0);
    vec2 uv = clip.xy / clip.w * 0.5 + 0.5;
    if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) return 1.0;
    vec2 t = 1.5 / vec2(textureSize(uCsMap, 0).xy);
    float od = 0.25 * (csOpticalDepth(uv + t * vec2(-1.0, -0.5), layer, distToTop) + csOpticalDepth(uv + t * vec2(0.5, -1.0), layer, distToTop)
      + csOpticalDepth(uv + t * vec2(1.0, 0.5), layer, distToTop) + csOpticalDepth(uv + t * vec2(-0.5, 1.0), layer, distToTop));
    return mix(1.0, exp(-od), uCsStrength);
  }
`;
export const LIGHTS_BEGIN_CS = THREE.ShaderChunk.lights_fragment_begin.replace(
  'getDirectionalLightInfo( directionalLight, directLight );',
  'getDirectionalLightInfo( directionalLight, directLight );\n\t\tdirectLight.color *= csT;',
);

// ---------------------------------------------------------------- blue noise (void and cluster)
// Generated here instead of shipping NVIDIA's STBN volume, whose license is non-commercial.
function blueNoise2D(n, seed = 1) {
  const N = n * n, R = 6, W = 2 * R + 1, sigma = 1.9;
  const K = new Float32Array(W * W);
  for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) K[(y + R) * W + x + R] = Math.exp(-(x * x + y * y) / (2 * sigma * sigma));
  const energy = new Float32Array(N), on = new Uint8Array(N), rank = new Int32Array(N);
  let s = seed >>> 0;
  const rnd = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
  const splat = (i, sign) => {
    const px = i % n, py = (i / n) | 0;
    for (let y = -R; y <= R; y++) {
      const row = ((py + y + n) % n) * n, kr = (y + R) * W + R;
      for (let x = -R; x <= R; x++) energy[row + ((px + x + n) % n)] += sign * K[kr + x];
    }
  };
  const pick = (state, max) => {
    let best = -1, bv = max ? -Infinity : Infinity;
    for (let i = 0; i < N; i++) if (on[i] === state && (max ? energy[i] > bv : energy[i] < bv)) { bv = energy[i]; best = i; }
    return best;
  };
  const count = Math.floor(N / 10);
  for (let placed = 0; placed < count;) { const i = Math.floor(rnd() * N); if (!on[i]) { on[i] = 1; splat(i, 1); placed++; } }
  for (let guard = 0; guard < N * 4; guard++) {
    const c = pick(1, true); on[c] = 0; splat(c, -1);
    const v = pick(0, false);
    if (v === c) { on[c] = 1; splat(c, 1); break; }
    on[v] = 1; splat(v, 1);
  }
  const on0 = on.slice(), e0 = energy.slice();
  for (let ones = count; ones > 0;) { const c = pick(1, true); on[c] = 0; splat(c, -1); rank[c] = --ones; }
  on.set(on0); energy.set(e0);
  let ones = count;
  for (; ones < N / 2; ones++) { const v = pick(0, false); on[v] = 1; splat(v, 1); rank[v] = ones; }
  energy.fill(0);
  for (let i = 0; i < N; i++) if (!on[i]) splat(i, 1);
  for (; ones < N; ones++) { const c = pick(0, true); on[c] = 1; splat(c, -1); rank[c] = ones; }
  return rank;
}
function makeBlueNoiseVolume(n = 64, depth = 64) {
  const rank = blueNoise2D(n), N = n * n, data = new Uint8Array(N * depth);
  for (let z = 0; z < depth; z++) {
    // each slice is the same blue pattern slid to a new place (and its values rotated): over a few frames
    // no pixel keeps its neighbors, so the temporal resolve averages the pattern out instead of freezing it
    const shift = (z * 0.6180339887498949) % 1;
    const ox = Math.floor(((z * 0.7548776662466927) % 1) * n), oy = Math.floor(((z * 0.5698402909980532) % 1) * n);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const src = ((y + oy) % n) * n + ((x + ox) % n);
      data[z * N + y * n + x] = Math.floor((((rank[src] + 0.5) / N + shift) % 1) * 256);
    }
  }
  const tex = new THREE.Data3DTexture(data, n, n, depth);
  tex.format = THREE.RedFormat; tex.type = THREE.UnsignedByteType;
  tex.minFilter = tex.magFilter = THREE.NearestFilter;
  tex.wrapS = tex.wrapT = tex.wrapR = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

// The clouds' shadow cascades cannot reach past the camera's far plane (a library limit):
// fit them to a copy of the camera with a long far plane instead.
function extendCloudShadows(effect, far) {
  const maps = effect.shadowMaps, fit = maps.update.bind(maps), cam = new THREE.PerspectiveCamera();
  maps.update = (mainCamera, sunDirection, distance) => {
    cam.copy(mainCamera, false);
    cam.far = Math.max(mainCamera.far, far);
    cam.updateProjectionMatrix();
    fit(cam, sunDirection, distance);
  };
}

// Which channel of the weather map a layer of clouds reads is a word in the library's shader, so every sky type was another shader of 150 KB,
// built when the evening that needed it came. As four rows of noughts and ones it is a number: one shader for every sky, the same clouds
function oneShader(m) {
  const at = /textureLod\(\s*localWeatherTexture,[^;]*?\)\s*\.LOCAL_WEATHER_CHANNELS/, s = m.fragmentShader;
  if (m.userData.pick || !at.test(s)) return;
  const pick = (m.userData.pick = { value: new THREE.Matrix4() }), first = m.localWeatherChannels; let now = '';
  m.uniforms.uWeatherPick = pick;
  m.fragmentShader = s.replace(at, (t) => `(uWeatherPick * ${t.replace(/\s*\.LOCAL_WEATHER_CHANNELS$/, '')})`).replace(/uniform\s+sampler2D\s+localWeatherTexture;/, 'uniform sampler2D localWeatherTexture;\nuniform mat4 uWeatherPick;');
  const set = (v) => { if (v === now) return; now = v; const e = pick.value.elements; e.fill(0); for (let i = 0; i < 4; i++) e['rgba'.indexOf(v[i]) * 4 + i] = 1; };
  set(first);
  Object.defineProperty(m, 'localWeatherChannels', { configurable: true, get: () => now, set });
}

const FSQ_VERT = /* glsl */ `varying vec2 vUv; void main(){ vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

// the white balance of the camera: a lamp that is to look warm at dusk is divided by it, as the camera multiplies by it
export const WB = new THREE.Vector3(1, 1, 1);

export class SkyFX {
  constructor(renderer, scene, camera) {
    this.renderer = renderer; this.scene = scene; this.camera = camera;
    this.ready = false;
    this.cloudsOn = true;
    this.skyType = '';
    this.exposureCfg = { key: 1.2, adapt: 0.82, min: 0.2, max: 4e6 };
    // (moonlight does not switch: with the sun `from` degrees down there is none to see, `full` degrees down it lights the beach. In between it
    // fades under the growing day. Only the clouds and the haze can have one lamp at a time: they change over at `below`, and there the
    // sky is swept almost clear, see `swept`)
    this.moonCfg = { below: -8.5, from: -3.4, full: -8.2, boost: 38, r: 0.0165 };
    this.info = { sunEl: 0, moonEl: 0, useMoon: false, E: 1, exposure: 1 };
    // what the rest of the game reads (world space, pre-exposed units)
    this.sunW = new THREE.Vector3(0, 1, 0); this.moonW = new THREE.Vector3(0, 1, 0); this.keyW = new THREE.Vector3(0, 1, 0);
    this.sunIrr = new THREE.Color(); this.moonIrr = new THREE.Color(); this.keyIrr = new THREE.Color();
    this.starK = 3.2; this.moonLook = { disc: [0.5, 1.0], glow: [0.1, 0.62] }; // (by day's first light, in the night: what the picture shows, in the units of the frame)
    this.star = 0; this.starSea = [0.001, 0.004, 0.009]; // (florida.js: a swim under stars alone, and the blue the water keeps then)
    this.wb = WB; this.wbCfg = { tint: 0.3, temp: 0.2 };
    this.skyIrr = 0;
    this.version = 0; // bumps when the cube finishes a round (for the PMREM refresh)
    this.cubeEvery = 2;
    this.frame = 0;
  }

  async init(tier) {
    const R = this.renderer;
    // (her sea lies two meters above the sea level of the globe. The card counts from the middle of the earth in steps of half a meter, and with the lens
    // low over the water, at that very level, the drawn sky had no number for what lies below the horizon. Nobody sees it there but the water, which
    // looks into it where there is no bed: the sea stood black with white specks in it)
    const originECEF = (this.originECEF = new Geodetic(radians(SITE.lon), radians(SITE.lat), 2).toECEF());
    const W2E = (this.worldToECEF = Ellipsoid.WGS84.getNorthUpEastFrame(originECEF, new THREE.Matrix4()));
    this.ecefToWorld = W2E.clone().invert();
    this.ecefToWorldRot = new THREE.Matrix3().setFromMatrix4(W2E).transpose();
    this.rot4 = new THREE.Matrix4().setFromMatrix3(this.ecefToWorldRot);

    // atmosphere tables (half float: three times faster, visually identical)
    const gen = new PrecomputedTexturesGenerator(R, { type: THREE.HalfFloatType });
    const T = (this.textures = gen.textures);
    await gen.update();
    R.autoClear = true;

    this.baseSun = ATMOS.sunRadianceToRelativeLuminance.clone();
    this.baseSky = ATMOS.skyRadianceToRelativeLuminance.clone();
    this.primSun = this.baseSun.clone(); this.primSky = this.baseSky.clone(); // whatever lights clouds and haze: sun, or the moon at night
    this.glowSun = this.baseSun.clone(); this.glowSky = this.baseSky.clone(); // the moonlit air, added to the sky

    // (with the sun low the strip below the horizon is nearly black, and one pixel row of it showed past the far edge of the sea as
    // a ruled dark line under the sky. A ray that dips just under the horizon is lifted back onto it, so the last
    // of the sea meets air of the horizon's own color. So too in the cube, which is all the sky there is on Low: its first row of dots
    // below the horizon met the planet straight ahead and only air farther to the sides, a black bar over the sea that broke off left and right)
    const lift = (m) => {
      const prev = m.onBeforeCompile;
      m.onBeforeCompile = (sh, r) => {
        if (prev) prev.call(m, sh, r);
        const a = 'vec3 rayDirection = normalize(vRayDirection);';
        if (sh.fragmentShader.includes(a)) {
          sh.fragmentShader = sh.fragmentShader.replace(a, a + `
          { vec3 upH = normalize(vCameraPosition); float eH = dot(rayDirection, upH);
            if (eH < 0.004 && eH > -0.02) rayDirection = normalize(rayDirection + upH * (0.004 - eH)); }`);
        }
      };
      return m;
    };
    const mkSky = (params) => { const m = new SkyMaterial(params); Object.assign(m, T); m.worldToECEFMatrix.copy(W2E); return lift(m); };
    const mkGlow = () => {
      const m = mkSky({ sun: false, moon: false });
      m.blending = THREE.AdditiveBlending; m.transparent = true;
      m.uniforms.SUN_SPECTRAL_RADIANCE_TO_LUMINANCE.value = this.glowSun;
      m.uniforms.SKY_SPECTRAL_RADIANCE_TO_LUMINANCE.value = this.glowSky;
      return m;
    };
    this.mkSky = mkSky; this.mkGlow = mkGlow;
    const fsGeo = (this.fsGeo = new THREE.PlaneGeometry(2, 2));
    const tag = (o, order) => { o.frustumCulled = false; o.renderOrder = order; o.userData.layerDone = true; o.userData.shadowDone = true; return o; };
    this.skyMat = mkSky();
    // below the horizon the sky draws the planet: the strip past the far plane reads as distant sea
    this.skyMat.groundAlbedo.setRGB(0.03, 0.07, 0.09);
    // (SkyMaterial notices this color when it is first drawn and becomes another program then: the one built ahead was never used, and the real one
    // was built on the spot, up to a second of the dark before the egg)
    this.skyMat.defines.GROUND_ALBEDO = '1';
    this.sky = tag(new THREE.Mesh(fsGeo, this.skyMat), 1000);
    this.moonGlow = tag(new THREE.Mesh(fsGeo, mkGlow()), 1002);
    this.scene.add(this.sky, this.moonGlow);
    // stars: the Yale Bright Star Catalog as packaged with the library, each where it really stands. (Drawn here and not by the library's
    // material: that shows them as faint as a camera sees them beside a full moon, which is not at all.) Bright ones are larger, they
    // twinkle, and they thin out toward the haze of the horizon and round the moon
    this.starsMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending, fog: false,
      uniforms: { uK: { value: 0 }, uT: { value: 0 }, uPx: { value: 1 }, uMoon: { value: new THREE.Vector3(0, 1, 0) } },
      vertexShader: /* glsl */ `
        attribute float magnitude; attribute vec3 color; uniform float uK, uT, uPx; uniform vec3 uMoon; varying vec3 vC; varying vec2 vS;
        void main(){
          vec3 d = normalize(mat3(modelMatrix) * position);
          float b = pow(10.0, -0.215 * (mix(-2.0, 8.0, magnitude) - 1.2)), s = fract(dot(position, vec3(127.1, 311.7, 74.7)) * 43.7);
          float tw = 0.78 + 0.22 * sin(uT * (1.6 + 4.0 * s) + s * 60.0), up = smoothstep(0.015, 0.3, d.y), by = 1.0 - 0.8 * smoothstep(0.93, 0.995, dot(d, uMoon));
          vC = mix(vec3(0.8, 0.88, 1.0), color, 0.5) * min(b, 1.8) * tw * up * by * uK;
          gl_Position = projectionMatrix * viewMatrix * vec4(cameraPosition + d * 1000.0, 1.0); gl_Position.z = gl_Position.w * 0.99999;
          // (the few really bright ones have a soft cross of light, as a lens sees them: a larger point, with the same small heart)
          float w = clamp(1.5 + 2.1 * b, 1.6, 4.6), big = smoothstep(0.62, 1.5, b); vS = vec2(mix(1.0, 5.0, big), big * (0.75 + 0.25 * tw));
          gl_PointSize = b < 0.07 || up < 0.01 ? 0.0 : w * vS.x * uPx;
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vC; varying vec2 vS;
        void main(){
          vec2 p = (gl_PointCoord - 0.5) * vS.x, q = abs(p); float r2 = dot(p, p), a = max(exp(-r2 * 13.0) - 0.04, 0.0), end = smoothstep(0.5, 0.1, max(q.x, q.y) / vS.x);
          if (vS.y > 0.0) a += vS.y * end * (0.06 * exp(-r2 * 1.4) + 0.42 * (exp(-q.x * 1.25 - q.y * q.y * 70.0) + exp(-q.y * 1.25 - q.x * q.x * 70.0)));
          if (a <= 0.0) discard; gl_FragColor = vec4(vC * a, 1.0);
        }`,
    });
    this.way = tag(milkyWay(this.starsMat.uniforms.uK, this.starsMat.uniforms.uMoon), 1001); this.way.frustumCulled = false; this.way.visible = false; this.scene.add(this.way);
    this.stars = null;
    fetch(starsUrl).then((r) => r.arrayBuffer()).then((buf) => {
      this.stars = tag(new THREE.Points(new StarsGeometry(buf), this.starsMat), 1001);
      this.stars.visible = false;
      this.scene.add(this.stars);
    }).catch(() => { /* stars are optional */ });

    // helpers that turn the tables into light colors (not in the scene)
    this.sunHelper = new SunDirectionalLight({ distance: 100 });
    this.sunHelper.transmittanceTexture = T.transmittanceTexture;
    this.sunHelper.worldToECEFMatrix.copy(W2E);
    this.probe = new SkyLightProbe();
    this.probe.irradianceTexture = T.irradianceTexture;
    this.probe.worldToECEFMatrix.copy(W2E);
    this.probe.position.set(0, 2, 0);

    // aerial perspective, with and without clouds (an effect belongs to one pass)
    const mkAerial = () => {
      const a = new AerialPerspectiveEffect(this.camera, { correctGeometricError: false });
      Object.assign(a, T);
      a.worldToECEFMatrix.copy(W2E);
      a.uniforms.get('SUN_SPECTRAL_RADIANCE_TO_LUMINANCE').value = this.primSun;
      a.uniforms.get('SKY_SPECTRAL_RADIANCE_TO_LUMINANCE').value = this.primSky;
      return a;
    };
    this.aerial = mkAerial();
    this.aerialOnly = mkAerial();

    this.stbn = makeBlueNoiseVolume();
    this.aerial.stbnTexture = this.stbn;
    this.cloudTex = { weather: new LocalWeather(), shape: new CloudShape(), detail: new CloudShapeDetail(), turbulence: new Turbulence() };
    this.clouds = new CloudsEffect(this.camera);
    this.configureClouds(this.clouds, true);
    extendCloudShadows(this.clouds, 6e4);
    this.clouds.events.addEventListener('change', (e) => {
      if (e.property === 'atmosphereOverlay') this.aerial.overlay = this.clouds.atmosphereOverlay;
      if (e.property === 'atmosphereShadowLength') this.applyShadowLength();
    });
    this.setTier(tier);
    this.setSkyType('fair');
    this.ready = true;
  }

  configureClouds(c, procedural) {
    const X = this.cloudTex;
    oneShader(c.cloudsPass.currentMaterial); oneShader(c.shadowPass.currentMaterial);
    Object.assign(c, this.textures);
    c.worldToECEFMatrix.copy(this.worldToECEF);
    c.localWeatherTexture = procedural ? X.weather : X.weather.texture;
    c.shapeTexture = procedural ? X.shape : X.shape.texture;
    c.shapeDetailTexture = procedural ? X.detail : X.detail.texture;
    c.turbulenceTexture = procedural ? X.turbulence : X.turbulence.texture;
    c.stbnTexture = this.stbn;
    const u = c.cloudsPass.currentMaterial.uniforms;
    u.SUN_SPECTRAL_RADIANCE_TO_LUMINANCE.value = this.primSun;
    u.SKY_SPECTRAL_RADIANCE_TO_LUMINANCE.value = this.primSky;
  }

  applyShadowLength() {
    const sl = this.shafts ? this.clouds.atmosphereShadowLength : null;
    this.aerial.shadowLength = sl;
    this.skyMat.shadowLength = sl;
  }

  setTier(t) {
    this.tier = t;
    const q = t.clouds || null; // 'high' | 'medium' | null (Low: clouds live only in the baked cube)
    this.live = !!q;
    if (q) {
      this.clouds.qualityPreset = q;
      // (finer steps than the library's "high": the grain on cloud edges is its coarse first step; and a
      // little more history in the resolve)
      if (q === 'high') { try { this.clouds.clouds.minStepSize = 22; } catch (e) { /* older library: keep the preset */ } }
      // (thin the ground haze: the sun must be able to reach the sea horizon as a disc)
      try { this.clouds.cloudsPass.currentMaterial.uniforms.hazeDensityScale.value = 1.1e-5; } catch (e) { /* keep the default */ }
      try { const rm = this.clouds.cloudsPass.resolveMaterial; if (rm && rm.uniforms.temporalAlpha) { rm.uniforms.temporalAlpha.value = 0.07; rm.uniforms.varianceGamma.value = 2.5; } } catch (e) { /* keep defaults */ }
      this.shafts = !!t.cloudShafts;
      this.clouds.lightShafts = this.shafts;
      this.clouds.shadow.cascadeCount = t.cloudCascades || 3;
      this.clouds.shadow.splitLambda = 0.85;
      if (t.cloudRes) { this.clouds.temporalUpscale = false; this.clouds.resolutionScale = t.cloudRes; }
      else if (t.cloudHalfRes) { this.clouds.temporalUpscale = false; this.clouds.resolutionScale = 0.5; }
      else { this.clouds.temporalUpscale = true; this.clouds.resolutionScale = 1; }
      this.applyShadowLength();
    }
    this.cubeEvery = t.cubeEvery || 2;
    const size = t.cubeSize || 256;
    if (this.ready && this.cube && this.cube.size !== size) { this.cube.dispose(); this.cube = null; }
    if (this.ready && !this.cube) this.cube = new SkyCubeBaker(this, size);
    if (this.cube) this.cube.clouds.qualityPreset = t.cubeClouds || 'low', this.cube.tuneShadows();
  }

  // The green flash: for a second or two as the last sliver of the sun goes under a clear sea horizon, its top
  // edge turns emerald. Rare (the horizon must be open, and the air must cooperate): `this.flashOn` is decided
  // per run by the game.
  updateFlash(camera, on) {
    if (!this.flash) {
      const m = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending, fog: false,
        uniforms: { uK: { value: 0 } },
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: 'uniform float uK; varying vec2 vUv; void main(){ vec2 p = (vUv - 0.5) * vec2(2.0, 2.0); float a = exp(-dot(p * vec2(1.0, 2.6), p * vec2(1.0, 2.6)) * 3.2); gl_FragColor = vec4(vec3(0.12, 1.0, 0.42) * a * uK, 1.0); }',
      });
      this.flash = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), m);
      this.flash.frustumCulled = false; this.flash.renderOrder = 1003; this.flash.visible = false; this.flash.userData.layerDone = true; this.flash.userData.shadowDone = true;
      this.scene.add(this.flash);
      this.flashOn = false; this.flashK = 0;
    }
    const el = this.info ? this.info.sunEl : 90;
    // the sun's disc is half a degree across: its top edge is at the horizon when its center is a quarter below
    const k = on && this.flashOn && this.sunW.z < 0 ? smooth(-0.12, -0.24, el) * (1 - smooth(-0.34, -0.46, el)) : 0;
    this.flashK = k;
    this.flash.visible = k > 0.002;
    if (!this.flash.visible) return;
    const D = camera.far * 0.6;
    const dir = (this._fd ||= new THREE.Vector3()).copy(this.sunW); dir.y = Math.max(dir.y, 0) + 0.0035; dir.normalize();
    this.flash.position.copy(camera.position).addScaledVector(dir, D);
    this.flash.quaternion.copy(camera.quaternion);
    this.flash.scale.set(D * 0.012, D * 0.006, 1);
    this.flash.material.uniforms.uK.value = k * 12;
  }

  // While a passage has the lens (flow/passage.js) another deck of clouds must not pop up in plain sight: it is kept until nobody can see it
  hold() { this.holding = true; }
  release() { this.holding = false; const w = this.waiting; this.waiting = null; if (w) this.setSkyType(w[0], w[1]); }
  // The date is changed at a midnight in the middle of a sweep. The moon and the stars would stand somewhere else in the next frame: they go
  // over to their new places in `sec` seconds instead. (a, b: the moment before and the one after)
  leap(a, b, sec = 1.2) {
    const at = (ms) => getMoonDirectionECEF(new Date(ms), new THREE.Vector3(), this.originECEF).applyMatrix3(this.ecefToWorldRot).normalize(), day = 86164.0905e3;
    let s = (a - b) % day; if (s > day / 2) s -= day; else if (s < -day / 2) s += day;
    this.leaping = { q: new THREE.Quaternion().setFromUnitVectors(at(b), at(a)), s, k: 1, sec, now: new THREE.Quaternion() };
  }
  // how much of it is still to go (0: none): the turn that puts the moon back toward where she was
  get leapTurn() { const L = this.leaping; return L ? L.now.identity().slerp(L.q, smooth(0, 1, L.k)) : null; }

  // a sky type and, optionally, where in the weather map this run's clouds come from
  setSkyType(name, offset) {
    if (this.holding) { this.waiting = [name, offset]; return; }
    if (!SKY_TYPES[name]) name = 'fair';
    if (offset) this.clouds.localWeatherOffset.set(offset[0], offset[1]);
    if (name === this.skyType) return;
    const p = SKY_TYPES[name];
    this.clouds.cloudLayers.reset();
    this.clouds.cloudLayers.set(p.layers);
    this.coverage = this.clouds.coverage = p.coverage;
    this.skyType = name;
    if (this.cube) this.cube.restart();
  }

  scale(sunVec, skyVec, k) { sunVec.copy(this.baseSun).multiplyScalar(k); skyVec.copy(this.baseSky).multiplyScalar(k); }

  // Per frame, before rendering: the sky for this moment (ms since epoch, UTC).
  update(dt, ms, under) {
    if (!this.ready) return;
    const date = new Date(ms);
    const sunE = (this._sunE ||= new THREE.Vector3()), moonE = (this._moonE ||= new THREE.Vector3()), lightE = (this._lightE ||= new THREE.Vector3());
    getSunDirectionECEF(date, sunE, this.originECEF);
    getMoonDirectionECEF(date, moonE, this.originECEF);
    this.sunW.copy(sunE).applyMatrix3(this.ecefToWorldRot);
    this.moonW.copy(moonE).applyMatrix3(this.ecefToWorldRot);
    let shift = 0;
    if (this.leaping) { const L = this.leaping; L.k -= dt / L.sec; if (L.k <= 0) this.leaping = null; else { this.moonW.applyQuaternion(this.leapTurn); moonE.copy(this.moonW).applyMatrix3((this._w2e ||= this.ecefToWorldRot.clone().transpose())); shift = L.s * smooth(0, 1, L.k); } }
    const sEl = degrees(Math.asin(this.sunW.y)), mEl = degrees(Math.asin(this.moonW.y));
    if (this.stars) { const W = TUNE.milky; this.way.material.uniforms.uWayK.value = W.dark + (W.moon - W.dark) * smooth(W.up[0], W.up[1], this.moonW.y); }
    if (this.stars) this.way.quaternion.copy(this.stars.quaternion); // (a frame behind them: nobody can see it)
    if (this.stars) this.stars.setRotationFromMatrix((this._tm ||= new THREE.Matrix4()).multiplyMatrices(this.rot4, getECIToECEFRotationMatrix(shift ? new Date(ms + shift) : date, (this._eci ||= new THREE.Matrix4()))));

    // one body lights the clouds, the haze and the scene at a time
    const M = this.moonCfg;
    const moonLit = (1 - sunE.dot(moonE)) / 2;
    const useMoon = sEl < M.from && mEl > -1.5;
    const moonK = moonLit * smooth(-1.5, 2, mEl) * smooth(M.from, M.full, sEl);
    const moonGain = 2e-6 * M.boost * moonK;
    lightE.copy(useMoon ? moonE : sunE);
    const lightGain = useMoon ? moonGain : 1;
    const airMoon = sEl < M.below && mEl > -1.5, airE = airMoon ? moonE : sunE, airGain = airMoon ? moonGain : 1;
    this.sameLamp = airMoon === useMoon;
    // around the change of lamps there is next to no cloud for it to be seen on
    this.clouds.coverage = this.coverage * (1 - 0.94 * smooth(-1.8, -5.5, sEl) * smooth(-11.5, -9.2, sEl) * (mEl > -4 ? 1 : 0));

    // measure the light at unit scale, then choose the pre-exposure
    this.scale(ATMOS.sunRadianceToRelativeLuminance, ATMOS.skyRadianceToRelativeLuminance, 1);
    const H = this.sunHelper, Pb = this.probe;
    H.intensity = Pb.intensity = 1;
    H.sunDirection.copy(sunE); H.update();
    const sunUnit = (this._su ||= new THREE.Color()).copy(H.color);
    H.sunDirection.copy(moonE); H.update();
    const moonUnit = (this._mu ||= new THREE.Color()).copy(H.color);
    Pb.sunDirection.copy(lightE); Pb.update();
    const c0 = Pb.sh.coefficients[0];
    const eSky = (0.2126 * c0.x + 0.7152 * c0.y + 0.0722 * c0.z) * Math.sqrt(Math.PI);
    let eTwilight = 0;
    if (useMoon) { Pb.sunDirection.copy(sunE); Pb.update(); eTwilight = (0.2126 * c0.x + 0.7152 * c0.y + 0.0722 * c0.z) * Math.sqrt(Math.PI); }
    const keyUnit = useMoon ? moonUnit : sunUnit, keyEl = useMoon ? mEl : sEl;
    const eKey = lum(keyUnit) * Math.max(0, Math.sin(radians(keyEl)));
    // the color of all the light falling on level ground (key light plus sky): what a camera would balance for
    {
      const sk = Math.sqrt(Math.PI), sinK = Math.max(0, Math.sin(radians(keyEl)));
      Pb.sunDirection.copy(lightE); Pb.update();
      const I = (this.illum ||= new THREE.Color());
      I.setRGB((keyUnit.r * sinK + c0.x * sk) * lightGain, (keyUnit.g * sinK + c0.y * sk) * lightGain, (keyUnit.b * sinK + c0.z * sk) * lightGain);
      if (useMoon) { Pb.sunDirection.copy(sunE); Pb.update(); I.r += c0.x * sk; I.g += c0.y * sk; I.b += c0.z * sk; }
      // White balance: a mild one, as a camera set to daylight would apply. (The sky model's shortage of green
      // is handled per pixel in the exposure pass, where warm and cool tones can be treated differently.)
      const m = Math.max(I.r, I.g, I.b, 1e-12), r = Math.max(I.r / m, 0.05), g = Math.max(I.g / m, 0.05), b = Math.max(I.b / m, 0.05);
      const W = this.wbCfg, gG = Math.min(Math.pow(((r + b) * 0.5) / g, W.tint), 2.4);
      const gR = Math.pow(b / Math.max(r, 0.05), W.temp), gB = Math.pow(r / b, W.temp);
      const k = (0.2126 * r + 0.7152 * g + 0.0722 * b) / (0.2126 * r * gR + 0.7152 * g * gG + 0.0722 * b * gB);
      this.wb.set(gR * k, gG * k, gB * k);
    }
    const E = (eKey + eSky) * lightGain + eTwilight;
    const X = this.exposureCfg;
    const exposure = Math.min(X.max, Math.max(X.min, X.key * Math.pow(1.8 / Math.max(E, 1e-12), X.adapt)));

    // pre-exposure at the source, so half float buffers hold mid-range values at any hour
    this.scale(ATMOS.sunRadianceToRelativeLuminance, ATMOS.skyRadianceToRelativeLuminance, exposure);
    this.scale(this.primSun, this.primSky, exposure * airGain);
    // (the air around the moon glows a little; it is not a second sun)
    this.scale(this.glowSun, this.glowSky, exposure * moonGain * 0.2);

    // light colors for the scene, in the same pre-exposed units (soften the cut at the horizon)
    this.sunIrr.copy(sunUnit).multiplyScalar(exposure * smooth(-0.3, 0.6, sEl));
    this.moonIrr.copy(moonUnit).multiplyScalar(exposure * moonGain);
    // (its path on the water outlasts its light on the land: as long as the moon is bright against the sky)
    (this.moonGlint ||= new THREE.Color()).copy(moonUnit).multiplyScalar(exposure * 2e-6 * M.boost * moonLit * smooth(-1.5, 2, mEl) * Math.max(smooth(M.from, M.full, sEl), 0.5 * smooth(-1.2, -4.5, sEl)));
    this.keyW.copy(useMoon ? this.moonW : this.sunW);
    this.keyIrr.copy(useMoon ? this.moonIrr : this.sunIrr);
    this.skyIrr = (eSky * lightGain + eTwilight) * exposure;

    this.skyMat.sunDirection.copy(sunE);
    this.skyMat.moonDirection.copy(moonE);
    this.skyMat.lunarRadianceScale = 0; // (the moon is drawn by itself, the same on every quality: placeMoon)
    this.moonGlow.material.sunDirection.copy(moonE);
    const vis = !under;
    this.sky.visible = vis && this.live;
    this.moonGlow.visible = vis && this.live && mEl > -3 && sEl < 2;
    // (under a full moon only the brighter stars show: enough of them to read as a night sky)
    { const u = this.starsMat.uniforms; u.uK.value = this.starK * smooth(-3.2, -8, sEl); u.uT.value += dt; u.uPx.value = this.renderer.getPixelRatio() * Math.max(1, window.innerHeight / 900); u.uMoon.value.copy(this.moonW); }
    if (this.stars) this.stars.visible = this.way.visible = vis && sEl < -3.2;
    this.placeMoon(vis, sEl, mEl, moonUnit);
    // (the other qualities have them too for the quarter hour before the sun: the shadow of the earth stood in the west as a ruled band of blue under the rose)
    this.placeWisps(vis && (!this.live || (this.sunW.z > 0 && sEl > -9 && sEl < -0.8)), sEl, ms);
    for (const fx of [this.aerial, this.aerialOnly]) { fx.sunDirection.copy(airE); fx.moonDirection.copy(moonE); }
    this.clouds.sunDirection.copy(airE);
    // a gentle onshore drift
    this.clouds.localWeatherVelocity.set(0.00008, 0.00003);
    this.clouds.shapeVelocity.set(0.0002, 0, 0.0001);
    this.clouds.shapeDetailVelocity.set(0.002, 0, 0.001);

    const I = this.info;
    I.sunEl = sEl; I.moonEl = mEl; I.useMoon = useMoon; I.E = E; I.exposure = exposure; I.moonLit = moonLit;
    I.moonK = moonK;
    I.night = smooth(-4.2, -8.8, sEl); // 1 in full night: the exposure pass holds nights darker
  }

  // Low has no volume clouds. It has thin high ones: one small still picture of noise, looked up three times on the sky only, and lit by
  // whatever lights the hour: silver by the moon, rose and then gold before the sun, white by day. (An empty sky was the largest thing
  // that Low lacked above the water.) Where they are goes by the clock of the sky, so two players see the same ones.
  placeWisps(on, sEl, ms) {
    if (!this.wisps) { // (made at once, wanted or not: nothing is built during play)
      const m = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, depthTest: true, fog: false, side: THREE.BackSide,
        uniforms: { uN: { value: wispNoise() }, uGo: { value: new THREE.Vector4() }, uKey: { value: new THREE.Vector3(0, 1, 0) }, uLit: { value: new THREE.Color() }, uFar: { value: new THREE.Color() }, uGlow: { value: new THREE.Color() }, uA: { value: 0 }, uCov: { value: 0 } },
        vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position.z = gl_Position.w * 0.99999; }',
        fragmentShader: /* glsl */ `
          uniform sampler2D uN; uniform vec4 uGo; uniform vec3 uKey, uLit, uFar, uGlow; uniform float uA, uCov; varying vec3 vD;
          void main(){
            vec3 d = normalize(vD); if (d.y < 0.012) discard;
            // a flat sheet far up, bent down a little at the horizon
            vec2 p = d.xz / (d.y + 0.16);
            vec2 w = texture2D(uN, p * 0.055 + uGo.xy).rg;
            float big = w.r, fine = texture2D(uN, mat2(0.88, -0.47, 0.47, 0.88) * p * vec2(0.42, 0.13) + (w - 0.5) * 0.22 + uGo.zw).g, tuft = texture2D(uN, p * vec2(0.31, 0.24) + (w.yx - 0.5) * 0.3 + uGo.xy * 2.0).r;
            float t = big * 0.62 + fine * 0.34 + tuft * 0.3, a = smoothstep(0.58 - uCov, 0.98 - uCov * 0.6, t);
            float mu = max(dot(d, uKey), 0.0), up = smoothstep(0.012, 0.16, d.y);
            // thin edges glow, the thick middle is a shade darker, and all of it burns toward the light
            vec3 c = mix(uFar, uLit, smoothstep(-0.35, 0.8, dot(normalize(d.xz + 1e-4), normalize(uKey.xz + 1e-4)))) * (1.12 - 0.32 * a) + uGlow * (pow(mu, 6.0) * 0.5 + pow(mu, 40.0) * 1.2) * (1.0 - 0.5 * a);
            gl_FragColor = vec4(c, a * up * uA);
          }`,
      });
      this.wisps = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2), m);
      this.wisps.frustumCulled = false; this.wisps.renderOrder = 1003; this.wisps.userData.layerDone = true; this.wisps.userData.shadowDone = true;
      this.scene.add(this.wisps);
    }
    this.wisps.visible = on;
    if (!on) return;
    this.wisps.position.copy(this.camera.position);
    const U = this.wisps.material.uniforms, s = ms / 1000, fr = (v) => { const x = s * v; return x - Math.floor(x); };
    U.uGo.value.set(fr(1.1e-5), fr(0.7e-5), fr(2.3e-5), fr(-1.6e-5));
    U.uKey.value.copy(sEl > -7.5 ? this.sunW : this.moonW);
    // (by day white and bright, at the edges of the day rose far from the sun and gold near it, by night a breath of silver)
    const sky = this.skyIrr / Math.PI, day = smooth(1, 14, sEl), twi = smooth(-9, -5, sEl) * (1 - smooth(3, 12, sEl)), night = 1 - smooth(-9, -6, sEl), moon = lum(this.moonIrr) / Math.PI;
    const lit = U.uLit.value, far = U.uFar.value, k = this.wispK || 1;
    const S = (lum(this.sunIrr) / Math.PI) * 0.62;
    lit.setRGB(1, 0.99, 0.97).multiplyScalar((sky * 1.5 + S) * day); far.copy(lit).multiplyScalar(0.92);
    const g = smooth(-4, 2, sEl), T = twi * (1 - day) * (sky * 2.1 + S * 0.5);
    // (before it is up and after it is down they stand dark and mauve before its glow, with an edge of rose)
    const up = 0.34 + 0.66 * smooth(-5, -1.2, sEl); lit.r += T * 1.5 * up; lit.g += T * (0.62 + 0.28 * g) * up; lit.b += T * (0.6 - 0.1 * g) * (0.25 + 0.75 * up);
    far.r += T * 1.12; far.g += T * (0.68 + 0.12 * g); far.b += T * (0.86 - 0.06 * g);
    const N = night * (moon * 0.8 + sky * 1.2); lit.r += N * 0.85; lit.g += N * 0.94; lit.b += N * 1.1; far.r += N * 0.6; far.g += N * 0.72; far.b += N * 0.95;
    // (rain: they close up, and are gray)
    const wet = this.wet || 0; if (wet > 0) { for (const c of [lit, far]) { const l = lum(c) * 0.62; c.r += (l * 0.96 - c.r) * wet; c.g += (l - c.g) * wet; c.b += (l * 1.08 - c.b) * wet; } }
    U.uGlow.value.copy(this.keyIrr).multiplyScalar(0.22 / Math.PI).multiplyScalar(Math.max(day * 0.6, night));
    U.uCov.value = 0.1 * day + 0.12 * twi * (1 - day) - 0.05 * night + 0.34 * (this.wet || 0); // (a night with more of them hides the stars)
    U.uA.value = this.live ? 0.6 * twi * (1 - smooth(-3, -0.8, sEl)) : k * (0.8 * day + 0.72 * twi * (1 - day) + 0.42 * night) * (1 + 0.2 * (this.wet || 0));
  }

  // The moon: a disc with its seas on it and a soft glow round it, on one square turned to the lens. About three times its real size in the
  // sky, as a long lens shows it. Warm when it stands low.
  placeMoon(vis, sEl, mEl, unit) {
    if (!this.moon) {
      const m = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending, fog: false,
        uniforms: { uCol: { value: new THREE.Color(1, 1, 1) }, uK: { value: new THREE.Vector3(1, 1, 0) } },
        vertexShader: 'varying vec2 vP; void main(){ vP = (uv - 0.5) * 36.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position.z = min(gl_Position.z, gl_Position.w * 0.99999); }',
        fragmentShader: /* glsl */ `
          uniform vec3 uCol; uniform vec3 uK; varying vec2 vP;
          float sea(vec2 p, vec2 c, float r){ return smoothstep(r * 1.15, r * 0.55, length(p - c)); }
          void main(){
            float r = length(vP), aa = max(fwidth(r), 0.02);
            float disc = smoothstep(1.0 + aa * 0.6, 1.0 - aa * 0.9, r);
            // (it goes down on its side: north to the right)
            vec2 p = mat2(0.57, 0.82, -0.82, 0.57) * vP;
            float w = sin(p.x * 9.0 + sin(p.y * 7.0) * 1.3) * sin(p.y * 8.0 + sin(p.x * 6.0)) * 0.06;
            vec2 q = p + w;
            float m = max(max(max(sea(q, vec2(-0.3, 0.46), 0.36), sea(q, vec2(0.24, 0.42), 0.22)), max(sea(q, vec2(0.4, 0.12), 0.27), sea(q, vec2(0.74, 0.3), 0.13))),
                    max(max(sea(q, vec2(0.62, -0.1), 0.18), sea(q, vec2(0.48, -0.27), 0.12)), max(max(sea(q, vec2(-0.2, -0.36), 0.25), sea(q, vec2(-0.55, -0.4), 0.15)), sea(q, vec2(-0.62, 0.12), 0.36))));
            float face = (1.0 - 0.42 * m) * (0.94 + 0.06 * sin(p.x * 23.0) * sin(p.y * 19.0)) * (1.0 - 0.12 * r * r) + 0.12 * exp(-dot(p - vec2(-0.12, -0.7), p - vec2(-0.12, -0.7)) * 60.0);
            float o = max(r - 1.0, 0.0), edge = smoothstep(18.0, 9.0, r);
            float glow = (0.34 * exp(-o * 1.5) + 0.11 * exp(-o * 0.42) + 0.028 * exp(-o * 0.13)) * edge;
            gl_FragColor = vec4(uCol * (face * disc * uK.x + glow * uK.y), 1.0);
          }`,
      });
      this.moon = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), m);
      this.moon.frustumCulled = false; this.moon.renderOrder = 1002; this.moon.userData.layerDone = true; this.moon.userData.shadowDone = true;
      this.scene.add(this.moon);
    }
    const D = this.camera.far * 0.6, U = this.moon.material.uniforms, L = this.moonLook;
    this.moon.visible = vis && mEl > -2;
    if (!this.moon.visible) return;
    this.moon.position.copy(this.camera.position).addScaledVector(this.moonW, D);
    this.moon.quaternion.copy(this.camera.quaternion);
    this.moon.scale.setScalar(D * this.moonCfg.r * 36);
    const l = Math.max(lum(unit), 1e-9), n = smooth(-2.5, -7.5, sEl), full = 1 - smooth(-1, 6, sEl);
    U.uCol.value.setRGB(unit.r / l, unit.g / l, unit.b / l).lerp(ONE, 0.62); U.uCol.value.g *= 0.95;
    { const gold = smooth(0.1, 0.5, this.moonW.z) * (1 - smooth(14, 30, mEl)); U.uCol.value.g *= 1 - 0.2 * gold; U.uCol.value.b *= 1 - 0.55 * gold; this.moon.scale.multiplyScalar(1 + 0.5 * gold); this.moonGold = gold; } // (rising over the land it is gold) // (cream as it sinks into the dawn: with all of its yellow over a blue sky it went lime)
    U.uK.value.set((L.disc[0] + (L.disc[1] - L.disc[0]) * n) * (1 - 0.12 * this.moonGold), (L.glow[0] + (L.glow[1] - L.glow[0]) * n) * full, 0);
  }

  // Cloud shadow uniforms for the lit materials (after update, before the scene renders).
  updateCloudShadows(camera, on) {
    // (under water the land's shadow is left out: what light there is comes down from the whole sky)
    if (on) CS.uKeyDir.value.copy(this.keyW); else CS.uKeyDir.value.set(0, 1, 0);
    const s = this.clouds.atmosphereShadow;
    if (!s || !on || !this.live || !this.cloudsOn) { CS.uCsCount.value = 0; return; }
    CS.uCsMap.value = s.map;
    CS.uCsMatrices.value = s.matrices;
    CS.uCsIntervals.value = s.intervals;
    CS.uCsCount.value = s.cascadeCount;
    CS.uCsNear.value = camera.near;
    CS.uCsFar.value = s.far;
    CS.uCsTopRadius.value = ATMOS.bottomRadius + s.topHeight;
    const cam = (this._cc ||= new THREE.Vector3()).copy(camera.position).applyMatrix4(this.worldToECEF);
    const off = getAltitudeCorrectionOffset(cam, ATMOS.bottomRadius, Ellipsoid.WGS84, (this._co ||= new THREE.Vector3()));
    CS.uCsCenter.value.copy(off).negate().applyMatrix4(this.ecefToWorld);
    CS.uCsSunDir.value.copy(this.clouds.sunDirection).applyMatrix3(this.ecefToWorldRot).normalize();
    // (with the light within a few degrees of the horizon the cloud shadow map is stretched almost edge-on: its
    // cascades disagree, and the ground under her was lit or shaded in rectangles that jumped as she moved. There the
    // clouds' shade is left out: the skyline's long shadow and the dim light do that work)
    // (and while the clouds still have the other lamp their shade is not this one's)
    CS.uCsStrength.value = this.sameLamp ? 0.86 * smooth(0.035, 0.14, CS.uCsSunDir.value.y) : 0;
  }

  // The reflection cube: one face every few frames. Returns true when a round of six has finished.
  updateCube(camPos) {
    if (!this.ready) return false;
    if (!this.cube) this.cube = new SkyCubeBaker(this, this.tier.cubeSize || 256), this.setTier(this.tier);
    this.frame++;
    // a new cube (or a sky cut) fills all faces at once; afterwards one face at a time
    if (this.cube.filled !== 63) { for (let i = 0; i < 6; i++) this.cube.update(camPos); this.version++; return true; }
    if (this.frame % this.cubeEvery) return false;
    const round = this.cube.update(camPos);
    if (round) this.version++;
    return round;
  }
  // after a cut in time or place: refill the cube now so reflections and light do not lag
  cutCube() { if (this.cube) this.cube.restart(); }
  get cubeTexture() { return this.cube ? this.cube.rt.texture : null; }
  get cubeLod() { return this.cube ? Math.log2(this.cube.size) : 0; }
}

// Sky and clouds into a cube map, a face at a time, with a running average per face.
class SkyCubeBaker {
  constructor(fx, size) {
    this.fx = fx; this.size = size;
    const R = fx.renderer;
    this.rt = new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
    this.cam = new THREE.CubeCamera(1, 4e4, this.rt);
    this.cam.coordinateSystem = R.coordinateSystem;
    this.cam.updateCoordinateSystem();
    this.tmp = new THREE.WebGLRenderTarget(size, size, { type: THREE.HalfFloatType, depthBuffer: false });
    this.fsCam = new THREE.Camera();
    this.skyMat = fx.mkSky({ sun: false, moon: false });
    this.skyMat.groundAlbedo.setRGB(0.05, 0.09, 0.1);
    this.skyMesh = new THREE.Mesh(fx.fsGeo, this.skyMat);
    this.glowMesh = new THREE.Mesh(fx.fsGeo, fx.mkGlow());
    this.skyMesh.frustumCulled = this.glowMesh.frustumCulled = false;
    this.glowMesh.renderOrder = 1;
    this.skyScene = new THREE.Scene().add(this.skyMesh, this.glowMesh);
    this.clouds = new CloudsEffect(this.cam.children[0]);
    fx.configureClouds(this.clouds, false);
    this.clouds.qualityPreset = 'low';
    this.clouds.temporalUpscale = false;
    this.tuneShadows();
    this.clouds.initialize(R, false, THREE.HalfFloatType);
    this.clouds.setSize(size, size);
    this.farDepth = new THREE.DataTexture(new Float32Array([1]), 1, 1, THREE.RedFormat, THREE.FloatType);
    this.farDepth.needsUpdate = true;
    this.clouds.setDepthTexture(this.farDepth, THREE.BasicDepthPacking);
    this.overMesh = new THREE.Mesh(fx.fsGeo, new THREE.ShaderMaterial({
      uniforms: { tMap: { value: null } }, vertexShader: FSQ_VERT,
      fragmentShader: /* glsl */ `uniform sampler2D tMap; varying vec2 vUv; void main(){ gl_FragColor = texture2D(tMap, vUv); }`,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor, transparent: true, depthTest: false, depthWrite: false,
    }));
    this.accMesh = new THREE.Mesh(fx.fsGeo, new THREE.ShaderMaterial({
      uniforms: { tMap: { value: this.tmp.texture }, uAlpha: { value: 1 } }, vertexShader: FSQ_VERT,
      fragmentShader: /* glsl */ `uniform sampler2D tMap; uniform float uAlpha; varying vec2 vUv; void main(){ gl_FragColor = vec4(min(texture2D(tMap, vUv).rgb, vec3(60.0)), uAlpha); }`,
      transparent: true, depthTest: false, depthWrite: false,
    }));
    this.overMesh.frustumCulled = this.accMesh.frustumCulled = false;
    this.alpha = 0.35;
    this.restart();
  }
  tuneShadows() {
    const sh = this.clouds.shadow;
    sh.cascadeCount = 2; sh.mapSize.set(512, 512); sh.temporalPass = false; sh.temporalJitter = true;
    this.clouds.lightShafts = false;
    this.clouds.temporalUpscale = false;
  }
  restart() { this.next = 0; this.filled = 0; }
  dispose() { this.rt.dispose(); this.tmp.dispose(); }

  renderFace(i, camPos) {
    const fx = this.fx, R = fx.renderer, main = fx.clouds;
    const cam = this.cam.children[i];
    this.cam.position.copy(camPos);
    // (always from a few meters up. Anywhere under about nine tenths of a meter, which is where a hatchling's lens lives, the face that looks
    // straight down came out white hot, sixty times too bright: shells, houses and flippers glowed for as long as the lens stayed low)
    this.cam.position.y = Math.max(camPos.y, 6);
    this.cam.updateMatrixWorld(true);
    const ac = R.autoClear, prev = R.getRenderTarget();
    R.autoClear = false;
    const withClouds = fx.cloudsOn;
    if (withClouds) {
      const c = this.clouds;
      c.cloudLayers.copy(main.cloudLayers);
      c.coverage = main.coverage;
      c.localWeatherOffset.copy(main.localWeatherOffset);
      c.shapeOffset.copy(main.shapeOffset);
      c.shapeDetailOffset.copy(main.shapeDetailOffset);
      c.sunDirection.copy(main.sunDirection);
      c.mainCamera = cam;
      c.update(R, null, 0);
      this.overMesh.material.uniforms.tMap.value = c.cloudsPass.currentRenderTarget.texture;
    }
    this.skyMat.sunDirection.copy(fx.skyMat.sunDirection);
    this.glowMesh.material.sunDirection.copy(fx.moonGlow.material.sunDirection);
    this.glowMesh.visible = fx.info.moonEl > -3 && fx.info.sunEl < 2;
    R.setRenderTarget(this.tmp);
    R.clear();
    R.render(this.skyScene, cam);
    if (withClouds) R.render(this.overMesh, this.fsCam);
    this.rt.texture.generateMipmaps = i === 5;
    R.setRenderTarget(this.rt, i);
    this.accMesh.material.uniforms.uAlpha.value = this.filled & (1 << i) ? this.alpha : 1;
    R.render(this.accMesh, this.fsCam);
    this.rt.texture.generateMipmaps = true;
    this.filled |= 1 << i;
    R.setRenderTarget(prev);
    R.autoClear = ac;
  }
  update(camPos) {
    this.renderFace(this.next, camPos);
    this.next = (this.next + 1) % 6;
    return this.next === 0;
  }
}
