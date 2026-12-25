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
  SkyLightProbe, SunDirectionalLight, StarsGeometry, StarsMaterial,
  getSunDirectionECEF, getMoonDirectionECEF, getECIToECEFRotationMatrix, getAltitudeCorrectionOffset,
} from '@takram/three-atmosphere';
import { CloudsEffect, CloudShape, CloudShapeDetail, LocalWeather, Turbulence } from '@takram/three-clouds';
import { Ellipsoid, Geodetic, radians, degrees } from '@takram/three-geospatial';
import starsUrl from '../../node_modules/@takram/three-atmosphere/assets/stars.bin?url';
import { SITE } from './ephemeris.js';

const ATMOS = AtmosphereParameters.DEFAULT;
const lum = (c) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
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
  uniform sampler2D uSkyline; uniform vec4 uSkylineP;
  float horizonShadow(vec3 wp) {
    if (uSkylineP.w < 0.5 || uCsSunDir.z < 0.03 || wp.z > uSkylineP.z - 4.0) return 1.0;
    float t = (uSkylineP.z - wp.z) / uCsSunDir.z;
    vec3 hit = wp + uCsSunDir * t;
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

const FSQ_VERT = /* glsl */ `varying vec2 vUv; void main(){ vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

export class SkyFX {
  constructor(renderer, scene, camera) {
    this.renderer = renderer; this.scene = scene; this.camera = camera;
    this.ready = false;
    this.cloudsOn = true;
    this.skyType = '';
    this.exposureCfg = { key: 1.2, adapt: 0.82, min: 0.2, max: 4e6 };
    this.moonCfg = { below: -8.5, boost: 38, disc: 3.5 };
    this.info = { sunEl: 0, moonEl: 0, useMoon: false, E: 1, exposure: 1 };
    // what the rest of the game reads (world space, pre-exposed units)
    this.sunW = new THREE.Vector3(0, 1, 0); this.moonW = new THREE.Vector3(0, 1, 0); this.keyW = new THREE.Vector3(0, 1, 0);
    this.sunIrr = new THREE.Color(); this.moonIrr = new THREE.Color(); this.keyIrr = new THREE.Color();
    this.star = 0; this.starSea = [0.001, 0.004, 0.009]; // (florida.js: a swim under stars alone, and the blue the water keeps then)
    this.wb = new THREE.Vector3(1, 1, 1); this.wbCfg = { tint: 0.3, temp: 0.2 };
    this.skyIrr = 0;
    this.version = 0; // bumps when the cube finishes a round (for the PMREM refresh)
    this.cubeEvery = 2;
    this.frame = 0;
  }

  async init(tier) {
    const R = this.renderer;
    const originECEF = (this.originECEF = new Geodetic(radians(SITE.lon), radians(SITE.lat), 0).toECEF());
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

    const mkSky = (params) => { const m = new SkyMaterial(params); Object.assign(m, T); m.worldToECEFMatrix.copy(W2E); return m; };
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
    // (with the sun low that strip is nearly black, and one pixel row of it showed past the far edge of the sea as
    // a ruled dark line under the sky. A ray that dips just under the horizon is lifted back onto it, so the last
    // of the sea meets air of the horizon's own color)
    {
      const prev = this.skyMat.onBeforeCompile;
      this.skyMat.onBeforeCompile = (sh, r) => {
        if (prev) prev.call(this.skyMat, sh, r);
        const a = 'vec3 rayDirection = normalize(vRayDirection);';
        if (sh.fragmentShader.includes(a)) {
          sh.fragmentShader = sh.fragmentShader.replace(a, a + `
          { vec3 upH = normalize(vCameraPosition); float eH = dot(rayDirection, upH);
            if (eH < 0.004 && eH > -0.02) rayDirection = normalize(rayDirection + upH * (0.004 - eH)); }`);
        }
      };
    }
    this.sky = tag(new THREE.Mesh(fsGeo, this.skyMat), 1000);
    this.moonGlow = tag(new THREE.Mesh(fsGeo, mkGlow()), 1002);
    this.scene.add(this.sky, this.moonGlow);
    // stars: the Yale Bright Star Catalog as packaged with the library
    this.starsMat = new StarsMaterial();
    Object.assign(this.starsMat, T);
    this.starsMat.worldToECEFMatrix.copy(W2E);
    this.starsMat.depthWrite = false;
    this.stars = null;
    fetch(starsUrl).then((r) => r.arrayBuffer()).then((buf) => {
      this.stars = tag(new THREE.Points(new StarsGeometry(buf), this.starsMat), 1001);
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

  // a sky type and, optionally, where in the weather map this run's clouds come from
  setSkyType(name, offset) {
    if (!SKY_TYPES[name]) name = 'fair';
    if (offset) this.clouds.localWeatherOffset.set(offset[0], offset[1]);
    if (name === this.skyType) return;
    const p = SKY_TYPES[name];
    this.clouds.cloudLayers.reset();
    this.clouds.cloudLayers.set(p.layers);
    this.clouds.coverage = p.coverage;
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
    const sEl = degrees(Math.asin(this.sunW.y)), mEl = degrees(Math.asin(this.moonW.y));
    if (this.stars) this.stars.setRotationFromMatrix((this._tm ||= new THREE.Matrix4()).multiplyMatrices(this.rot4, getECIToECEFRotationMatrix(date, (this._eci ||= new THREE.Matrix4()))));

    // one body lights the clouds, the haze and the scene at a time
    const M = this.moonCfg;
    const moonLit = (1 - sunE.dot(moonE)) / 2;
    const useMoon = sEl < M.below && mEl > -1.5;
    const moonGain = 2e-6 * M.boost * moonLit * smooth(-1.5, 2, mEl);
    lightE.copy(useMoon ? moonE : sunE);
    const lightGain = useMoon ? moonGain : 1;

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
    this.scale(this.primSun, this.primSky, exposure * lightGain);
    // (the air around the moon glows a little; it is not a second sun)
    this.scale(this.glowSun, this.glowSky, exposure * moonGain * 0.1);

    // light colors for the scene, in the same pre-exposed units (soften the cut at the horizon)
    this.sunIrr.copy(sunUnit).multiplyScalar(exposure * smooth(-0.3, 0.6, sEl));
    this.moonIrr.copy(moonUnit).multiplyScalar(exposure * moonGain);
    this.keyW.copy(useMoon ? this.moonW : this.sunW);
    this.keyIrr.copy(useMoon ? this.moonIrr : this.sunIrr);
    this.skyIrr = (eSky * lightGain + eTwilight) * exposure;

    this.skyMat.sunDirection.copy(sunE);
    this.skyMat.moonDirection.copy(moonE);
    // (deep in the night the exposure is so long that the moon would burn into a ball of light: hold its
    // disc down so it stays a disc, small and sharp, with only a thin halo from the lens)
    this.skyMat.lunarRadianceScale = M.disc * Math.min(1, Math.pow(1500 / Math.max(1, exposure), 0.85));
    this.moonGlow.material.sunDirection.copy(moonE);
    const vis = !under;
    this.sky.visible = vis && this.live;
    this.moonGlow.visible = vis && this.live && mEl > -3 && sEl < 2;
    this.starsMat.sunDirection.copy(sunE);
    // (under a full moon only the brighter stars show: enough of them to read as a night sky)
    this.starsMat.intensity = 2.2e-4 * exposure;
    if (this.stars) this.stars.visible = vis && this.live && sEl < -3;
    for (const fx of [this.aerial, this.aerialOnly]) { fx.sunDirection.copy(lightE); fx.moonDirection.copy(moonE); }
    this.clouds.sunDirection.copy(lightE);
    // a gentle onshore drift
    this.clouds.localWeatherVelocity.set(0.00008, 0.00003);
    this.clouds.shapeVelocity.set(0.0002, 0, 0.0001);
    this.clouds.shapeDetailVelocity.set(0.002, 0, 0.001);

    const I = this.info;
    I.sunEl = sEl; I.moonEl = mEl; I.useMoon = useMoon; I.E = E; I.exposure = exposure; I.moonLit = moonLit;
    I.night = smooth(-5, -11, sEl); // 1 in full night: the exposure pass holds nights darker
  }

  // Cloud shadow uniforms for the lit materials (after update, before the scene renders).
  updateCloudShadows(camera, on) {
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
    CS.uCsStrength.value = 0.86 * smooth(0.035, 0.14, CS.uCsSunDir.value.y);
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
