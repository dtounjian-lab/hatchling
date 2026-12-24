// Integration spike: @takram/three-atmosphere 0.19.1 + @takram/three-clouds 0.7.6 in plain
// three.js 0.186 with pmndrs postprocessing 6.39, set on the beach at Casey Key, Florida.
// World axes match the game: +x north, +y up, +z east. The Gulf is toward -z. Units are meters.
// Everything the libraries need is generated at runtime (no binary assets are shipped), except
// the optional 91 KB star catalog. The write-up is tools/notes/takram.md.
//
// Open http://localhost:5173/tools/demos/sky.html
// URL options: ?dpr=1 &float=auto|half|full &stbn=gen|none|remote &sky=mesh|post &tm=aces|agx
//              &cube=128 &hud=0 &sky_type=fair|cirrus|broken|towering|clear &date=<iso> &q=low|medium|high|ultra
//              &ozone=<scale>
// Keys: drag to look, wheel = field of view, 1..5 sky types, [ ] step the clock, T time lapse,
//       P pan, M moving box, Q cloud quality.
// Console: window.demo. setDate(iso), setSky(name), setQuality(preset), setClouds({...}),
//   setCamera({pos, az, el, fov}), pan(on, degPerSec), mover(on), setCube({...}), showCube(on),
//   bakeCube({...}), setPipeline({...}), step(n, dt), settle(frames), grab(), info(),
//   benchBurst(), benchIsolated(), bench(), benchCube(), benchAtmosphere(type), benchCloudTextures().
// Headless captures: node tools/demos/sky-shot.mjs (frames go to .shots/sky/).
import * as THREE from 'three';
import {
  EffectComposer, EffectPass, RenderPass, ToneMappingEffect, ToneMappingMode,
  SMAAEffect, SMAAPreset, EdgeDetectionMode,
} from 'postprocessing';
import {
  AerialPerspectiveEffect, AtmosphereParameters, PrecomputedTexturesGenerator,
  SkyMaterial, SkyLightProbe, SunDirectionalLight, StarsGeometry, StarsMaterial,
  getSunDirectionECEF, getMoonDirectionECEF, getECIToECEFRotationMatrix, getAltitudeCorrectionOffset,
} from '@takram/three-atmosphere';
import { CloudsEffect, CloudShape, CloudShapeDetail, LocalWeather, Turbulence } from '@takram/three-clouds';
import { Ellipsoid, Geodetic, STBNLoader, DEFAULT_STBN_URL, radians, degrees } from '@takram/three-geospatial';
import { GpuTimer } from '../../src/core/gputimer.js';
import { ExposurePass } from '../../src/core/exposure.js'; // the game's eye adaptation pass, reused as is
// 91 KB star catalog that ships inside the npm package (Yale Bright Star Catalog, MIT packaged)
import starsUrl from '../../node_modules/@takram/three-atmosphere/assets/stars.bin?url';

const Q = new URLSearchParams(location.search);
const opt = {
  dpr: +(Q.get('dpr') || 1),
  float: Q.get('float') || 'auto',
  stbn: Q.get('stbn') || 'gen',
  sky: Q.get('sky') || 'mesh',
  tm: Q.get('tm') || 'aces', // the game tone maps with ACES
  cube: +(Q.get('cube') || 128),
  hud: Q.get('hud') !== '0',
};
const stats = { errors: [] };
window.addEventListener('error', (e) => stats.errors.push(String(e.message)));

// ------------------------------------------------------------------------------------------
// 1. Where we are on the Earth. The libraries work in ECEF; the game works in a local frame.
//    worldToECEF maps local (x north, y up, z east, origin at sea level) to ECEF meters.
// ------------------------------------------------------------------------------------------
const GEO = { lat: 27.1, lon: -82.5 };
const originECEF = new Geodetic(radians(GEO.lon), radians(GEO.lat), 0).toECEF();
const worldToECEF = Ellipsoid.WGS84.getNorthUpEastFrame(originECEF, new THREE.Matrix4());
const ecefToWorld = worldToECEF.clone().invert();
const ecefToWorldRot = new THREE.Matrix3().setFromMatrix4(worldToECEF).transpose();
const ATMOS = AtmosphereParameters.DEFAULT;
// Optional: scale the ozone absorption before anything is built (?ozone=0.4). The stock value turns
// the twilight sky purple; less ozone gives a bluer dusk at the cost of a paler zenith by day.
if (Q.get('ozone') !== null) ATMOS.absorptionExtinction.multiplyScalar(+Q.get('ozone'));

// ------------------------------------------------------------------------------------------
// 2. Renderer, scene, camera (same near and far as the game)
// ------------------------------------------------------------------------------------------
const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, stencil: false, depth: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(opt.dpr);
renderer.setSize(window.innerWidth, window.innerHeight, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NoToneMapping; // tone mapping happens in the composer
renderer.toneMappingExposure = 1;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
const gl = renderer.getContext();
stats.gpu = (() => { const d = gl.getExtension('WEBGL_debug_renderer_info'); return d ? gl.getParameter(d.UNMASKED_RENDERER_WEBGL) : 'unknown'; })();
stats.floatLinear = !!gl.getExtension('OES_texture_float_linear');

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 0.05, 1800);

// Wait until the GPU has finished everything submitted so far (for wall-clock timings).
// Reading the canvas is not enough: ANGLE on Metal only waits for the work that pixel depends on,
// so offscreen passes submitted after the last canvas draw would be left out.
const syncRT = new THREE.WebGLRenderTarget(1, 1);
const syncPx = new Uint8Array(4);
function syncGPU() {
  renderer.setRenderTarget(syncRT);
  renderer.clear(); // a fresh draw, so this target's last use comes after everything else
  gl.finish();
  renderer.readRenderTargetPixels(syncRT, 0, 0, 1, 1, syncPx);
  renderer.setRenderTarget(null);
}

// ------------------------------------------------------------------------------------------
// 3. Blue noise for the clouds' stochastic sampling, generated here instead of shipping
//    NVIDIA's STBN volume (which is under a non-commercial license). A 64 x 64 void-and-cluster
//    mask, animated over 64 slices with the golden ratio so every texel is also well spread in time.
// ------------------------------------------------------------------------------------------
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
  for (let guard = 0; guard < N * 4; guard++) { // relax the seed pattern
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
  for (let i = 0; i < N; i++) if (!on[i]) splat(i, 1); // now track the minority (the zeros)
  for (; ones < N; ones++) { const c = pick(0, true); on[c] = 1; splat(c, -1); rank[c] = ones; }
  return rank;
}
function makeBlueNoiseVolume(n = 64, depth = 64) {
  const t0 = performance.now();
  const rank = blueNoise2D(n), N = n * n, data = new Uint8Array(N * depth);
  for (let z = 0; z < depth; z++) {
    const shift = (z * 0.6180339887498949) % 1;
    for (let i = 0; i < N; i++) data[z * N + i] = Math.floor((((rank[i] + 0.5) / N + shift) % 1) * 256);
  }
  const tex = new THREE.Data3DTexture(data, n, n, depth);
  tex.format = THREE.RedFormat; tex.type = THREE.UnsignedByteType;
  tex.minFilter = tex.magFilter = THREE.NearestFilter;
  tex.wrapS = tex.wrapT = tex.wrapR = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  stats.blueNoiseMs = +(performance.now() - t0).toFixed(1);
  return tex;
}
let stbn = null;
if (opt.stbn === 'gen') stbn = makeBlueNoiseVolume();
else if (opt.stbn === 'remote') stbn = new STBNLoader().load(DEFAULT_STBN_URL); // comparison only, never shipped

// ------------------------------------------------------------------------------------------
// 4. Atmosphere lookup tables, generated on the GPU at startup
// ------------------------------------------------------------------------------------------
const genType = opt.float === 'half' ? THREE.HalfFloatType : opt.float === 'full' ? THREE.FloatType : undefined;
const tGen0 = performance.now();
const generator = new PrecomputedTexturesGenerator(renderer, genType ? { type: genType } : {});
const textures = generator.textures; // allocated now, filled over the next few idle callbacks
stats.atmosphereType = textures.scatteringTexture.type === THREE.FloatType ? 'float32' : 'float16';
let atmosphereDone = false;
const atmosphereReady = generator.update().then(() => {
  stats.atmosphereMs = +(performance.now() - tGen0).toFixed(1);
  atmosphereDone = true;
});

// ------------------------------------------------------------------------------------------
// 5. Sky, stars, sun light and sky light
// ------------------------------------------------------------------------------------------
const baseSunLum = ATMOS.sunRadianceToRelativeLuminance.clone();
const baseSkyLum = ATMOS.skyRadianceToRelativeLuminance.clone();
// luminance scale of whatever lights the clouds, the haze and the scene (the sun, or the moon at night)
const primSunLum = baseSunLum.clone(), primSkyLum = baseSkyLum.clone();
// and of the faint moonlit glow that is added to the sky
const glowSunLum = baseSunLum.clone(), glowSkyLum = baseSkyLum.clone();

function makeSkyMaterial(params) {
  const m = new SkyMaterial(params);
  Object.assign(m, textures);
  m.worldToECEFMatrix.copy(worldToECEF);
  return m;
}
const fsGeo = new THREE.PlaneGeometry(2, 2);
// the sky proper: scattering from the real sun, the sun disc and the moon disc
const skyMaterial = makeSkyMaterial();
// below the horizon the sky draws the planet: give it the sea's albedo so the strip between the far
// plane and the true horizon reads as distant water (lit and hazed by the same atmosphere)
skyMaterial.groundAlbedo.setRGB(0.03, 0.07, 0.09);
const sky = new THREE.Mesh(fsGeo, skyMaterial);
sky.frustumCulled = false;
sky.renderOrder = 1000; // after the opaque world, so it only shades the pixels left open
scene.add(sky);
// moonlight scattered by the air: the same material lit from the moon, added on top
function makeGlowMaterial() {
  const m = makeSkyMaterial({ sun: false, moon: false });
  m.blending = THREE.AdditiveBlending; m.transparent = true;
  m.uniforms.SUN_SPECTRAL_RADIANCE_TO_LUMINANCE.value = glowSunLum;
  m.uniforms.SKY_SPECTRAL_RADIANCE_TO_LUMINANCE.value = glowSkyLum;
  return m;
}
const moonGlow = new THREE.Mesh(fsGeo, makeGlowMaterial());
moonGlow.frustumCulled = false;
moonGlow.renderOrder = 1002;
scene.add(moonGlow);

const starsMaterial = new StarsMaterial();
Object.assign(starsMaterial, textures);
starsMaterial.worldToECEFMatrix.copy(worldToECEF);
starsMaterial.depthWrite = false; // or the clouds take every star for scene geometry at the far plane
let stars = null;
const starsReady = fetch(starsUrl).then((r) => r.arrayBuffer()).then((buf) => {
  stats.starsBytes = buf.byteLength;
  stars = new THREE.Points(new StarsGeometry(buf), starsMaterial);
  stars.frustumCulled = false;
  stars.renderOrder = 1001;
  scene.add(stars);
}).catch((e) => stats.errors.push('stars: ' + e));

const sunLight = new SunDirectionalLight({ distance: 200 });
sunLight.transmittanceTexture = textures.transmittanceTexture; // (the constructor option is broken in 0.19.1)
sunLight.worldToECEFMatrix.copy(worldToECEF);
sunLight.castShadow = true;
Object.assign(sunLight.shadow.camera, { left: -45, right: 45, top: 45, bottom: -45, near: 1, far: 500 });
sunLight.shadow.mapSize.set(2048, 2048);
sunLight.shadow.bias = -0.0005; sunLight.shadow.normalBias = 0.05; sunLight.shadow.radius = 2.5;
sunLight.target.position.set(0, 0, 6);
scene.add(sunLight, sunLight.target);

const skyLight = new SkyLightProbe();
skyLight.irradianceTexture = textures.irradianceTexture;
skyLight.worldToECEFMatrix.copy(worldToECEF);
skyLight.position.set(0, 2, 0);
scene.add(skyLight);

// ------------------------------------------------------------------------------------------
// 6. Clouds. Shape, detail, turbulence and weather textures are rendered procedurally at startup.
// ------------------------------------------------------------------------------------------
const aerial = new AerialPerspectiveEffect(camera, { correctGeometricError: false });
Object.assign(aerial, textures);
aerial.worldToECEFMatrix.copy(worldToECEF);
aerial.uniforms.get('SUN_SPECTRAL_RADIANCE_TO_LUMINANCE').value = primSunLum;
aerial.uniforms.get('SKY_SPECTRAL_RADIANCE_TO_LUMINANCE').value = primSkyLum;
aerial.stbnTexture = stbn;
// a second instance for runs without clouds (an effect belongs to one pass)
const aerialOnly = new AerialPerspectiveEffect(camera, { correctGeometricError: false });
Object.assign(aerialOnly, textures);
aerialOnly.worldToECEFMatrix.copy(worldToECEF);
aerialOnly.uniforms.get('SUN_SPECTRAL_RADIANCE_TO_LUMINANCE').value = primSunLum;
aerialOnly.uniforms.get('SKY_SPECTRAL_RADIANCE_TO_LUMINANCE').value = primSkyLum;

const cloudTex = { weather: new LocalWeather(), shape: new CloudShape(), detail: new CloudShapeDetail(), turbulence: new Turbulence() };
function configureClouds(c, procedural) {
  Object.assign(c, textures);
  c.worldToECEFMatrix.copy(worldToECEF);
  c.localWeatherTexture = procedural ? cloudTex.weather : cloudTex.weather.texture;
  c.shapeTexture = procedural ? cloudTex.shape : cloudTex.shape.texture;
  c.shapeDetailTexture = procedural ? cloudTex.detail : cloudTex.detail.texture;
  c.turbulenceTexture = procedural ? cloudTex.turbulence : cloudTex.turbulence.texture;
  c.stbnTexture = stbn;
  const u = c.cloudsPass.currentMaterial.uniforms;
  u.SUN_SPECTRAL_RADIANCE_TO_LUMINANCE.value = primSunLum;
  u.SKY_SPECTRAL_RADIANCE_TO_LUMINANCE.value = primSkyLum;
}
const clouds = new CloudsEffect(camera);
configureClouds(clouds, true); // this instance owns the procedural textures and renders them once
extendCloudShadows(clouds, () => state.shadowFar);
clouds.events.addEventListener('change', (e) => {
  // The clouds render into their own buffers; AerialPerspectiveEffect composites them.
  if (e.property === 'atmosphereOverlay') aerial.overlay = clouds.atmosphereOverlay;
  if (e.property === 'atmosphereShadowLength') applyShadowLength();
  // 'atmosphereShadow' is only for post-process lighting. Forward materials sample it themselves (section 7).
});
function applyShadowLength() {
  const sl = state.shafts ? clouds.atmosphereShadowLength : null;
  aerial.shadowLength = sl;
  skyMaterial.shadowLength = sl;
}

// Sky types. Each layer: channel of the weather texture (r small cumulus cells, g large cells,
// b streaky cirrus, a constant 1), base altitude and thickness in meters, and shaping.
const SKY_TYPES = {
  clear: { coverage: 0, layers: [{ channel: 'r', altitude: 750, height: 650, shadow: true }] },
  // scattered fair-weather cumulus
  fair: {
    coverage: 0.3,
    layers: [
      { channel: 'r', altitude: 650, height: 700, densityScale: 0.25, weatherExponent: 1.3, shadow: true },
      { channel: 'g', altitude: 900, height: 1100, densityScale: 0.2, weatherExponent: 2.2, shadow: true },
    ],
  },
  // a high cirrus veil over small low cumulus
  cirrus: {
    coverage: 0.36,
    layers: [
      { channel: 'r', altitude: 700, height: 600, densityScale: 0.22, weatherExponent: 1.7, shadow: true },
      { channel: 'b', altitude: 8500, height: 700, densityScale: 0.004, shapeAmount: 0.5, shapeDetailAmount: 0, coverageFilterWidth: 0.5 },
      { channel: 'a', altitude: 10500, height: 400, densityScale: 0.0005, shapeAmount: 0.35, shapeDetailAmount: 0, coverageFilterWidth: 1 },
    ],
  },
  // a broken stratocumulus deck
  broken: {
    coverage: 0.62,
    layers: [
      { channel: 'g', altitude: 1100, height: 550, densityScale: 0.3, weatherExponent: 0.6, shapeAlteringBias: 0.5, coverageFilterWidth: 0.35, shadow: true },
      { channel: 'r', altitude: 1000, height: 450, densityScale: 0.25, weatherExponent: 0.8, coverageFilterWidth: 0.4, shadow: true },
    ],
  },
  // towering afternoon cumulus with an anvil of cirrus above
  towering: {
    coverage: 0.4,
    layers: [
      { channel: 'g', altitude: 700, height: 4200, densityScale: 0.3, weatherExponent: 1.8, shapeAlteringBias: 0.3, coverageFilterWidth: 0.5, shadow: true },
      { channel: 'r', altitude: 700, height: 800, densityScale: 0.22, weatherExponent: 1.2, shadow: true },
      { channel: 'b', altitude: 9000, height: 600, densityScale: 0.003, shapeAmount: 0.4, shapeDetailAmount: 0, coverageFilterWidth: 0.5 },
    ],
  },
};
function setSky(name) {
  const p = SKY_TYPES[name];
  if (!p) throw new Error('unknown sky type ' + name);
  clouds.cloudLayers.reset(); // back to four disabled layers
  clouds.cloudLayers.set(p.layers);
  clouds.coverage = p.coverage;
  state.skyType = name;
  if (cube) cube.restart();
  return name;
}
function setQuality(q) {
  clouds.qualityPreset = q; // low | medium | high | ultra (also resets resolutionScale and lightShafts)
  state.quality = q;
  state.shafts = clouds.lightShafts;
  clouds.shadow.splitLambda = state.shadowLambda;
  applyShadowLength();
}
// The clouds' shadow cascades are fitted to the main camera's frustum and cannot reach past its far
// plane (farScale above 1 silently breaks them: FrustumCorners clamps to camera.far while the split
// intervals do not). The game's far plane is 1800 m, far too short to let distant clouds shade each
// other or to cast light shafts, so fit the cascades to a copy of the camera with a long far plane.
function extendCloudShadows(effect, getFar) {
  const maps = effect.shadowMaps, fit = maps.update.bind(maps), cam = new THREE.PerspectiveCamera();
  maps.update = (mainCamera, sunDirection, distance) => {
    cam.copy(mainCamera, false);
    cam.far = Math.max(mainCamera.far, getFar());
    cam.updateProjectionMatrix();
    fit(cam, sunDirection, distance);
  };
}

// ------------------------------------------------------------------------------------------
// 7. Cloud shadows on forward-lit materials: sample the clouds' Beer shadow map (BSM) in the
//    material and attenuate the directional (sun) light with it.
// ------------------------------------------------------------------------------------------
const CS = {
  uCsMap: { value: null }, // sampler2DArray, one layer per cascade
  uCsMatrices: { value: [new THREE.Matrix4(), new THREE.Matrix4(), new THREE.Matrix4(), new THREE.Matrix4()] }, // world to shadow clip
  uCsIntervals: { value: [new THREE.Vector2(), new THREE.Vector2(), new THREE.Vector2(), new THREE.Vector2()] }, // cascade depth ranges, 0..1 of shadow far
  uCsCount: { value: 0 },
  uCsNear: { value: 0.05 },
  uCsFar: { value: 1 },
  uCsTopRadius: { value: 1 }, // radius of the sphere the shadow rays start from (meters)
  uCsCenter: { value: new THREE.Vector3() }, // center of that sphere in world space
  uCsSunDir: { value: new THREE.Vector3(0, 1, 0) }, // direction to the light in world space
  uCsStrength: { value: 1 },
};
const CS_VERT = /* glsl */ `
  {
    vec4 csP = vec4(transformed, 1.0);
    #ifdef USE_BATCHING
      csP = batchingMatrix * csP;
    #endif
    #ifdef USE_INSTANCING
      csP = instanceMatrix * csP;
    #endif
    vCsWorld = (modelMatrix * csP).xyz;
  }
`;
const CS_FRAG = /* glsl */ `
  uniform highp sampler2DArray uCsMap;
  uniform mat4 uCsMatrices[4];
  uniform vec2 uCsIntervals[4];
  uniform int uCsCount;
  uniform float uCsNear, uCsFar, uCsTopRadius, uCsStrength;
  uniform vec3 uCsCenter, uCsSunDir;
  varying vec3 vCsWorld;
  float csOpticalDepth(vec2 uv, int layer, float distToTop) {
    // r: distance from the top sphere to the front of the cloud, g: mean extinction,
    // b: total optical depth (a: tail, left out as the library does for the ground)
    vec4 s = texture(uCsMap, vec3(uv, float(layer)));
    return min(s.b, s.g * max(0.0, distToTop - s.r));
  }
  // fraction of sunlight that gets through the clouds to world position wp
  float cloudShadow(vec3 wp) {
    if (uCsCount == 0) return 1.0;
    vec3 a = wp - uCsCenter;
    float b = dot(uCsSunDir, a);
    float disc = b * b - (dot(a, a) - uCsTopRadius * uCsTopRadius);
    if (disc < 0.0) return 1.0;
    float distToTop = sqrt(disc) - b; // along the sun direction up to the top of the shadowed layers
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
const LIGHTS_BEGIN = THREE.ShaderChunk.lights_fragment_begin.replace(
  'getDirectionalLightInfo( directionalLight, directLight );',
  'getDirectionalLightInfo( directionalLight, directLight );\n\t\tdirectLight.color *= csT;',
);
if (LIGHTS_BEGIN === THREE.ShaderChunk.lights_fragment_begin) stats.errors.push('cloud shadow patch did not apply (three changed lights_fragment_begin)');
function addCloudShadow(mat) {
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, CS);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCsWorld;')
      .replace('#include <project_vertex>', '#include <project_vertex>\n' + CS_VERT);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + CS_FRAG)
      .replace('#include <lights_fragment_begin>', 'float csT = cloudShadow(vCsWorld);\n' + LIGHTS_BEGIN);
  };
  mat.customProgramCacheKey = () => 'cloudShadow';
  return mat;
}
const csTmp = new THREE.Vector3(), csCam = new THREE.Vector3();
function updateCloudShadowUniforms() {
  const s = clouds.atmosphereShadow;
  if (!s || !state.cloudsOn) { CS.uCsCount.value = 0; return; }
  CS.uCsMap.value = s.map; // swaps every frame (temporal filter), so assign it every frame
  CS.uCsMatrices.value = s.matrices;
  CS.uCsIntervals.value = s.intervals;
  CS.uCsCount.value = s.cascadeCount;
  CS.uCsNear.value = camera.near;
  CS.uCsFar.value = s.far;
  CS.uCsTopRadius.value = ATMOS.bottomRadius + s.topHeight;
  // The atmosphere is a sphere that touches the ellipsoid under the camera (correctAltitude).
  // Its center in ECEF is minus the altitude correction; bring it into world space.
  csCam.copy(camera.position).applyMatrix4(worldToECEF);
  getAltitudeCorrectionOffset(csCam, ATMOS.bottomRadius, Ellipsoid.WGS84, csTmp);
  CS.uCsCenter.value.copy(csTmp).negate().applyMatrix4(ecefToWorld);
  CS.uCsSunDir.value.copy(clouds.sunDirection).applyMatrix3(ecefToWorldRot).normalize();
}

// ------------------------------------------------------------------------------------------
// 8. A simple lit scene: sand with a dune to the east, a flat dark sea to the west, a few solids
// ------------------------------------------------------------------------------------------
const lit = (p) => addCloudShadow(new THREE.MeshStandardMaterial(p));
function groundHeight(x, z) {
  const s = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
  const dune = 4.2 * Math.exp(-(((z - 78) / 21) ** 2)) * (0.8 + 0.2 * Math.sin(x * 0.045) + 0.12 * Math.sin(x * 0.13 + 1.7));
  return 0.9 * s(0, 28, z) + dune + 0.7 * s(105, 220, z);
}
function makeGround() {
  const xs = [], zs = [];
  for (const v of [-40000, -10000, -3000, -1600, -900, -600]) xs.push(v);
  for (let v = -400; v <= 400; v += 4) xs.push(v);
  for (const v of [600, 900, 1600, 3000, 10000, 40000]) xs.push(v);
  for (let v = 0; v <= 240; v += 2) zs.push(v);
  for (const v of [300, 420, 600, 1000, 1800, 3000, 10000, 40000]) zs.push(v);
  const pos = new Float32Array(xs.length * zs.length * 3), idx = [];
  for (let j = 0; j < zs.length; j++) for (let i = 0; i < xs.length; i++) {
    const k = (j * xs.length + i) * 3;
    pos[k] = xs[i]; pos[k + 1] = groundHeight(xs[i], zs[j]); pos[k + 2] = zs[j];
  }
  for (let j = 0; j < zs.length - 1; j++) for (let i = 0; i < xs.length - 1; i++) {
    const a = j * xs.length + i, b = a + 1, c = a + xs.length, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
const ground = new THREE.Mesh(makeGround(), lit({ color: 0xd8c7a0, roughness: 1 }));
ground.receiveShadow = true;
scene.add(ground);
const seaGeo = new THREE.PlaneGeometry(80000, 40000).rotateX(-Math.PI / 2).translate(0, 0, -20000);
const sea = new THREE.Mesh(seaGeo, lit({ color: 0x06242c, roughness: 0.12, metalness: 0 }));
sea.receiveShadow = true;
scene.add(sea);
const solids = [];
function solid(geo, color, x, y, z, extra = {}) {
  const m = new THREE.Mesh(geo, lit({ color, roughness: 0.85, ...extra }));
  m.position.set(x, y, z);
  m.castShadow = m.receiveShadow = true;
  scene.add(m); solids.push(m);
  return m;
}
solid(new THREE.BoxGeometry(1.5, 1.5, 1.5), 0xb9b3a8, -4, 0.9, 7).rotation.y = 0.5;
solid(new THREE.BoxGeometry(1, 1, 1), 0xcc6a4a, 2.2, 0.75, 11).rotation.y = 0.2;
solid(new THREE.BoxGeometry(1.2, 4, 1.2), 0x8d9aa5, -8.5, 2.3, 15);
solid(new THREE.SphereGeometry(1, 48, 24), 0xf2f2ee, 5.5, 1.2, 8);
solid(new THREE.SphereGeometry(0.6, 32, 16), 0xb5432e, -1.6, 0.72, 4.5);
solid(new THREE.SphereGeometry(1.5, 48, 24), 0x77808a, 9, 1.9, 17);
for (let i = 0; i < 5; i++) solid(new THREE.CylinderGeometry(0.16, 0.16, 3, 12), 0x5b4a3a, -10 + i * 5, 1.2, -6 - i * 1.5);
// a mirror ball lit by the PMREM of the sky cube (what the game uses for image-based light)
solid(new THREE.SphereGeometry(0.9, 48, 24), 0xffffff, -4.6, 1.05, 2.6, { roughness: 0.04, metalness: 1 });
// and one that shows the raw sky cube, so the cube map can be checked against the real sky
const cubeBallMat = new THREE.ShaderMaterial({
  uniforms: { uCube: { value: null }, uLod: { value: 0 } },
  vertexShader: /* glsl */ `varying vec3 vN; varying vec3 vW; void main(){ vN = normalize(mat3(modelMatrix) * normal); vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
  fragmentShader: /* glsl */ `uniform samplerCube uCube; uniform float uLod; varying vec3 vN; varying vec3 vW;
    void main(){ vec3 r = reflect(normalize(vW - cameraPosition), normalize(vN)); gl_FragColor = vec4(textureLod(uCube, r, uLod).rgb, 1.0); }`,
});
const cubeBall = new THREE.Mesh(new THREE.SphereGeometry(1.1, 64, 32), cubeBallMat);
cubeBall.position.set(3.4, 1.35, 3.2);
cubeBall.castShadow = true;
scene.add(cubeBall);
// the cube drawn as a backdrop, for A/B checks against the real sky (demo.showCube)
const cubeBackdrop = new THREE.Mesh(fsGeo, new THREE.ShaderMaterial({
  uniforms: { uCube: { value: null }, uInvProj: { value: new THREE.Matrix4() }, uCamWorld: { value: new THREE.Matrix4() } },
  vertexShader: /* glsl */ `uniform mat4 uInvProj; uniform mat4 uCamWorld; varying vec3 vDir;
    void main(){ vec4 v = uInvProj * vec4(position.xy, 1.0, 1.0); vDir = (uCamWorld * vec4(v.xyz, 0.0)).xyz; gl_Position = vec4(position.xy, 1.0, 1.0); }`,
  fragmentShader: /* glsl */ `uniform samplerCube uCube; varying vec3 vDir; void main(){ gl_FragColor = vec4(textureLod(uCube, normalize(vDir), 0.0).rgb, 1.0); }`,
  depthWrite: false,
}));
cubeBackdrop.frustumCulled = false; cubeBackdrop.renderOrder = 1000; cubeBackdrop.visible = false;
cubeBackdrop.onBeforeRender = (r, s, cam) => {
  cubeBackdrop.material.uniforms.uInvProj.value.copy(cam.projectionMatrixInverse);
  cubeBackdrop.material.uniforms.uCamWorld.value.copy(cam.matrixWorld);
};
scene.add(cubeBackdrop);
// a fast object crossing in front of the clouds, with a thin mast, for the ghosting test
const mover = new THREE.Group();
const moverBox = new THREE.Mesh(new THREE.BoxGeometry(3, 3, 3), lit({ color: 0xd04a2a, roughness: 0.7 }));
const moverMast = new THREE.Mesh(new THREE.BoxGeometry(0.15, 12, 0.15), lit({ color: 0x222222, roughness: 0.7 }));
moverMast.position.y = 7;
mover.add(moverBox, moverMast);
moverBox.castShadow = moverMast.castShadow = true;
mover.visible = false;
scene.add(mover);

// ------------------------------------------------------------------------------------------
// 9. Post chain: scene, clouds + aerial perspective in one pass, the game's exposure pass,
//    tone mapping, SMAA
// ------------------------------------------------------------------------------------------
const composer = new EffectComposer(renderer, { frameBufferType: THREE.HalfFloatType, multisampling: 0 });
composer.addPass(new RenderPass(scene, camera));
const cloudsPass = new EffectPass(camera, clouds, aerial); // clouds first: aerial composites their buffers
composer.addPass(cloudsPass);
const aerialPass = new EffectPass(camera, aerialOnly);
aerialPass.enabled = false;
composer.addPass(aerialPass);
// the game's metering pass does the fine exposure on the finished HDR image
const exposurePass = new ExposurePass();
Object.assign(exposurePass.uniforms.uKey, { value: 0.26 });
exposurePass.uniforms.uStrength.value = 0.85;
exposurePass.uniforms.uMinE.value = 0.08;
exposurePass.uniforms.uMaxE.value = 4;
composer.addPass(exposurePass);
const tone = new ToneMappingEffect({ mode: opt.tm === 'agx' ? ToneMappingMode.AGX : ToneMappingMode.ACES_FILMIC });
composer.addPass(new EffectPass(camera, tone));
const smaaPass = new EffectPass(camera, new SMAAEffect({ preset: SMAAPreset.HIGH, edgeDetectionMode: EdgeDetectionMode.COLOR }));
composer.addPass(smaaPass);

// ------------------------------------------------------------------------------------------
// 10. Sky and clouds into a cube map, one face per frame, for water reflections and PMREM light
// ------------------------------------------------------------------------------------------
const FSQ_VERT = /* glsl */ `varying vec2 vUv; void main(){ vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
class SkyCubeBaker {
  constructor(size) {
    this.size = size;
    this.rt = new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
    this.cam = new THREE.CubeCamera(1, 4e4, this.rt);
    this.cam.coordinateSystem = renderer.coordinateSystem;
    this.cam.updateCoordinateSystem(); // orients the six child cameras (+x -x +y -y +z -z)
    this.tmp = new THREE.WebGLRenderTarget(size, size, { type: THREE.HalfFloatType, depthBuffer: false });
    this.fsCam = new THREE.Camera();
    // sky without the sun and moon discs (the water adds its own sun glitter; PMREM hates point lights)
    this.skyMat = makeSkyMaterial({ sun: false, moon: false });
    this.skyMat.groundAlbedo.setRGB(0.12, 0.13, 0.12); // a lit ground below the horizon instead of black
    this.skyMesh = new THREE.Mesh(fsGeo, this.skyMat);
    this.glowMesh = new THREE.Mesh(fsGeo, makeGlowMaterial());
    this.skyMesh.frustumCulled = this.glowMesh.frustumCulled = false;
    this.glowMesh.renderOrder = 1;
    this.skyScene = new THREE.Scene().add(this.skyMesh, this.glowMesh);
    // a second, small clouds effect: no temporal upscaling (every face is a different view)
    this.clouds = new CloudsEffect(this.cam.children[0]);
    configureClouds(this.clouds, false);
    this.clouds.qualityPreset = 'medium';
    this.clouds.temporalUpscale = false;
    this.tuneShadows();
    this.clouds.initialize(renderer, false, THREE.HalfFloatType);
    this.clouds.setSize(size, size);
    // nothing occludes the sky cube: a depth texture that is 1 everywhere
    this.farDepth = new THREE.DataTexture(new Float32Array([1]), 1, 1, THREE.RedFormat, THREE.FloatType);
    this.farDepth.needsUpdate = true;
    this.clouds.setDepthTexture(this.farDepth, THREE.BasicDepthPacking); // the packing argument is required: it defines DEPTH_PACKING
    // clouds are premultiplied: sky * (1 - a) + clouds
    this.overMesh = new THREE.Mesh(fsGeo, new THREE.ShaderMaterial({
      uniforms: { tMap: { value: null } }, vertexShader: FSQ_VERT,
      fragmentShader: /* glsl */ `uniform sampler2D tMap; varying vec2 vUv; void main(){ gl_FragColor = texture2D(tMap, vUv); }`,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor, transparent: true, depthTest: false, depthWrite: false,
    }));
    // blends the finished face into the cube: a running average hides the per-frame sampling noise
    this.accMesh = new THREE.Mesh(fsGeo, new THREE.ShaderMaterial({
      uniforms: { tMap: { value: this.tmp.texture }, uAlpha: { value: 1 } }, vertexShader: FSQ_VERT,
      fragmentShader: /* glsl */ `uniform sampler2D tMap; uniform float uAlpha; varying vec2 vUv; void main(){ gl_FragColor = vec4(texture2D(tMap, vUv).rgb, uAlpha); }`,
      transparent: true, depthTest: false, depthWrite: false,
    }));
    this.overMesh.frustumCulled = this.accMesh.frustumCulled = false;
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.env = null;
    this.withClouds = true;
    this.raw = true; // read the un-resolved clouds buffer (the library's temporal resolve expects one fixed view)
    this.alpha = 0.3;
    this.mipsEveryFace = false;
    this.restart();
  }

  // Shadow maps of the cube's clouds (call again after changing the quality preset). Two cascades
  // of 512: with a single 256 map over a 90 degree, 40 km frustum the clouds at sunset come out
  // too dark and show the shadow texels as a grid of dots. No temporal filter (each face is another
  // view); the jitter noise is averaged by the running average instead.
  tuneShadows() {
    const sh = this.clouds.shadow;
    sh.cascadeCount = 2;
    sh.mapSize.set(512, 512);
    sh.temporalPass = false;
    sh.temporalJitter = true;
    this.clouds.lightShafts = false;
  }

  restart() { this.next = 0; this.filled = 0; this.cycles = 0; }

  // One-off bake (the Low tier's static sky): every face `rounds` times, averaged exactly.
  bake(camPos, rounds = 8) {
    const a = this.alpha;
    this.filled = 0;
    for (let r = 0; r < rounds; r++) {
      this.alpha = 1 / (r + 1);
      for (let i = 0; i < 6; i++) this.renderFace(i, camPos);
    }
    this.alpha = a;
    this.next = 0; this.cycles = rounds;
  }

  renderFace(i, camPos) {
    const cam = this.cam.children[i];
    this.cam.position.copy(camPos);
    this.cam.updateMatrixWorld(true);
    const ac = renderer.autoClear;
    renderer.autoClear = false;
    if (this.withClouds && state.cloudsOn) {
      const c = this.clouds;
      c.cloudLayers.copy(clouds.cloudLayers);
      c.coverage = clouds.coverage;
      c.localWeatherOffset.copy(clouds.localWeatherOffset);
      c.shapeOffset.copy(clouds.shapeOffset);
      c.shapeDetailOffset.copy(clouds.shapeDetailOffset);
      c.sunDirection.copy(clouds.sunDirection);
      c.mainCamera = cam;
      c.update(renderer, null, 0);
      this.overMesh.material.uniforms.tMap.value = this.raw ? c.cloudsPass.currentRenderTarget.texture : c.cloudsPass.outputBuffer;
    }
    this.skyMat.sunDirection.copy(skyMaterial.sunDirection);
    this.glowMesh.material.sunDirection.copy(moonGlow.material.sunDirection);
    this.glowMesh.visible = moonGlow.visible;
    renderer.setRenderTarget(this.tmp);
    renderer.clear();
    renderer.render(this.skyScene, cam);
    if (this.withClouds && state.cloudsOn) renderer.render(this.overMesh, this.fsCam);
    // three rebuilds the cube's whole mip chain after every render into it: once per round is enough
    this.rt.texture.generateMipmaps = i === 5 || this.mipsEveryFace;
    renderer.setRenderTarget(this.rt, i);
    this.accMesh.material.uniforms.uAlpha.value = this.filled & (1 << i) ? this.alpha : 1;
    renderer.render(this.accMesh, this.fsCam);
    this.rt.texture.generateMipmaps = true;
    this.filled |= 1 << i;
    renderer.setRenderTarget(null);
    renderer.autoClear = ac;
  }

  // one face per call; returns true when a full round of six has just finished
  update(camPos, faces = 1) {
    let round = false;
    for (let k = 0; k < faces; k++) {
      this.renderFace(this.next, camPos);
      this.next = (this.next + 1) % 6;
      if (this.next === 0) { this.cycles++; round = true; }
    }
    return round;
  }

  updateEnv() {
    this.env = this.pmrem.fromCubemap(this.rt.texture, this.env);
    scene.environment = this.env.texture;
  }
}

// ------------------------------------------------------------------------------------------
// 11. Time: real sun and moon directions for the date, light source, exposure
// ------------------------------------------------------------------------------------------
const state = {
  date: new Date(Q.get('date') || '2026-09-26T16:30:00Z'),
  timelapse: 0, // simulated minutes per second
  cam: { pos: new THREE.Vector3(0, 1.7, 9), az: 262, el: 9, fov: 55 },
  pan: 0, // degrees per second
  moverOn: false, moverT: 0,
  skyType: 'fair', quality: 'high', shafts: true, cloudsOn: true, aerialOn: true,
  shadowFar: 6e4, // how far the cloud shadow cascades reach (meters)
  shadowLambda: 0.85, // cascade split: 0 uniform, 1 logarithmic (more detail near the camera)
  ibl: 'pmrem', // 'pmrem' (sky cube, as the game does) or 'probe' (SkyLightProbe)
  cubeOn: true, cubeFaces: 1, envEvery: 1, // PMREM after every full round of faces
  subTimers: false,
  exposure: { key: 1.2, adapt: 0.82, min: 0.2, max: 4e6, manual: null }, // pre-exposure from the light level; the metering pass refines it
  moon: { below: -8.5, boost: 60, disc: 6, dim: 0.3 }, // sun elevation where the moon takes over, moonlight gain, disc gain, night exposure
  wind: 1,
  paused: false, frame: 0, time: 0,
  info: {},
};
let cube = null;
const sunECEF = new THREE.Vector3(), moonECEF = new THREE.Vector3(), lightECEF = new THREE.Vector3();
const sunW = new THREE.Vector3(), moonW = new THREE.Vector3();
const eciToEcef = new THREE.Matrix4(), rot4 = new THREE.Matrix4().setFromMatrix3(ecefToWorldRot), tmpM = new THREE.Matrix4();
const azEl = (v) => ({ az: (degrees(Math.atan2(v.z, v.x)) + 360) % 360, el: degrees(Math.asin(v.y)) });
const lum = (c) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

function setLuminanceScale(sunVec, skyVec, k) { sunVec.copy(baseSunLum).multiplyScalar(k); skyVec.copy(baseSkyLum).multiplyScalar(k); }

function applyDate() {
  const date = state.date;
  // topocentric directions (the observer matters for the moon: up to a degree of parallax)
  getSunDirectionECEF(date, sunECEF, originECEF);
  getMoonDirectionECEF(date, moonECEF, originECEF);
  sunW.copy(sunECEF).applyMatrix3(ecefToWorldRot);
  moonW.copy(moonECEF).applyMatrix3(ecefToWorldRot);
  const s = azEl(sunW), m = azEl(moonW);
  if (stars) stars.setRotationFromMatrix(tmpM.multiplyMatrices(rot4, getECIToECEFRotationMatrix(date, eciToEcef)));

  // Which body lights the clouds, the haze and the scene. One at a time: the effects take a single light.
  const moonLit = (1 - sunECEF.dot(moonECEF)) / 2; // illuminated fraction of the disc
  const useMoon = s.el < state.moon.below && m.el > -1.5;
  const moonGain = 2e-6 * state.moon.boost * moonLit; // physical ratio of moonlight to sunlight, times an artistic gain
  lightECEF.copy(useMoon ? moonECEF : sunECEF);
  const lightGain = useMoon ? moonGain * smooth(-1.5, 2, m.el) : 1;

  // Measure the light with the tables at unit scale, then choose the exposure.
  setLuminanceScale(ATMOS.sunRadianceToRelativeLuminance, ATMOS.skyRadianceToRelativeLuminance, 1);
  sunLight.sunDirection.copy(lightECEF);
  skyLight.sunDirection.copy(lightECEF);
  sunLight.intensity = skyLight.intensity = 1;
  sunLight.update();
  skyLight.update();
  const lightEl = useMoon ? m.el : s.el;
  const eSun = lum(sunLight.color) * Math.max(0, Math.sin(radians(lightEl)));
  const c0 = skyLight.sh.coefficients[0];
  const eSky = (0.2126 * c0.x + 0.7152 * c0.y + 0.0722 * c0.z) * Math.sqrt(Math.PI);
  // twilight from the real sun still counts while the moon is the key light
  let eTwilight = 0;
  if (useMoon) {
    skyLight.sunDirection.copy(sunECEF); skyLight.update();
    eTwilight = (0.2126 * c0.x + 0.7152 * c0.y + 0.0722 * c0.z) * Math.sqrt(Math.PI);
    skyLight.sunDirection.copy(lightECEF);
  }
  const E = (eSun + eSky) * lightGain + eTwilight; // relative illuminance on the ground, about 1.8 at noon
  const X = state.exposure;
  const exposure = X.manual ?? Math.min(X.max, Math.max(X.min, X.key * Math.pow(1.8 / Math.max(E, 1e-12), X.adapt)));

  // Pre-exposure: scale the radiance at the source so that the half float buffers hold mid-range
  // values at any time of day (twilight radiance is far below half float precision otherwise).
  setLuminanceScale(ATMOS.sunRadianceToRelativeLuminance, ATMOS.skyRadianceToRelativeLuminance, exposure);
  setLuminanceScale(primSunLum, primSkyLum, exposure * lightGain);
  setLuminanceScale(glowSunLum, glowSkyLum, exposure * moonGain);
  sunLight.update(); // again, now with the scaled tables
  skyLight.update();
  // soften the cut when the disc crosses the horizon (the library switches the sun off at 0 degrees)
  sunLight.intensity = lightGain * (useMoon ? 1 : smooth(-0.3, 0.6, s.el));
  skyLight.intensity = state.ibl === 'probe' ? lightGain : 0;

  skyMaterial.sunDirection.copy(sunECEF);
  skyMaterial.moonDirection.copy(moonECEF);
  skyMaterial.lunarRadianceScale = state.moon.disc;
  moonGlow.material.sunDirection.copy(moonECEF);
  moonGlow.visible = opt.sky === 'mesh' && m.el > -3 && s.el < 2;
  starsMaterial.sunDirection.copy(sunECEF);
  starsMaterial.intensity = 2.5e-5 * exposure; // a magnitude 0 star against the night sky
  if (stars) stars.visible = s.el < -3;
  for (const fx of [aerial, aerialOnly]) { fx.sunDirection.copy(lightECEF); fx.moonDirection.copy(moonECEF); }
  clouds.sunDirection.copy(lightECEF);

  // nights stay darker than days even after the eye has adapted
  exposurePass.uniforms.uComp.value = 1 + (state.moon.dim - 1) * smooth(-5, -11, s.el);

  state.info = {
    date: date.toISOString(), sun: s, moon: m, moonLit, light: useMoon ? 'moon' : 'sun',
    exposure, E, sunDir: sunW.toArray().map((v) => +v.toFixed(4)), moonDir: moonW.toArray().map((v) => +v.toFixed(4)),
  };
}

function applyCamera() {
  const c = state.cam, a = radians(c.az), e = radians(c.el);
  camera.position.copy(c.pos);
  camera.up.set(0, 1, 0);
  camera.lookAt(c.pos.x + Math.cos(e) * Math.cos(a), c.pos.y + Math.sin(e), c.pos.z + Math.cos(e) * Math.sin(a));
  if (camera.fov !== c.fov) { camera.fov = c.fov; camera.updateProjectionMatrix(); }
  camera.updateMatrixWorld();
}

// ------------------------------------------------------------------------------------------
// 12. Frame
// ------------------------------------------------------------------------------------------
const timers = { frame: new GpuTimer(gl), cube: new GpuTimer(gl), env: new GpuTimer(gl) };
stats.gpuTimer = timers.frame.available;
const bench = { on: false, frame: [], cube: [], env: [] };

function update(dt) {
  state.time += dt; state.frame++;
  if (state.timelapse) state.date = new Date(state.date.getTime() + state.timelapse * 60e3 * dt);
  if (state.pan) state.cam.az = (state.cam.az + state.pan * dt + 360) % 360;
  applyCamera();
  if (state.moverOn) {
    state.moverT += dt;
    const span = 90, x = ((state.moverT * 20) % span) - span / 2; // 20 m/s, north to south and around again
    mover.position.set(-x, 6, -24);
  }
  applyDate();
  const w = state.wind;
  clouds.localWeatherVelocity.set(0.00008 * w, 0.00003 * w); // about 8 m/s with 100 km weather tiles
  clouds.shapeVelocity.set(0.0002 * w, 0, 0.0001 * w);
  clouds.shapeDetailVelocity.set(0.002 * w, 0, 0.001 * w);
  updateCloudShadowUniforms();
  sunLight.target.position.set(camera.position.x, 0, camera.position.z - 3);
  sunLight.target.updateMatrixWorld();
  sunLight.update();
}

function render(dt) {
  // One timer around everything. (Separate queries for the cube and PMREM read far too high on
  // ANGLE/Metal: every query boundary seems to cost a command buffer flush. state.subTimers turns
  // them back on for a rough split.)
  const sub = state.subTimers;
  timers.frame.begin();
  if (cube && state.cubeOn && atmosphereDone) {
    if (sub) { timers.frame.end(); timers.cube.begin(); }
    const round = cube.update(camera.position, state.cubeFaces);
    if (sub) timers.cube.end();
    if (round && state.ibl === 'pmrem' && cube.cycles % state.envEvery === 0) {
      if (sub) timers.env.begin();
      cube.updateEnv();
      if (sub) timers.env.end();
    }
    if (sub) timers.frame.begin();
  }
  composer.render(dt);
  timers.frame.end();
  for (const k of ['frame', 'cube', 'env']) { const v = timers[k].poll(); if (v !== null && bench.on) bench[k].push(v); }
}

let last = performance.now(), hudT = 0, maxGap = 0;
const hud = document.getElementById('hud');
function loop(now) {
  requestAnimationFrame(loop);
  const gap = now - last;
  last = now;
  if (!atmosphereDone) maxGap = Math.max(maxGap, gap);
  stats.maxFrameGapDuringPrecompute = +maxGap.toFixed(1);
  if (state.paused) return;
  const dt = Math.min(0.1, gap / 1000);
  update(dt);
  render(dt);
  if (opt.hud && (hudT += dt) > 0.25) {
    hudT = 0;
    const i = state.info, f = (v) => v.toFixed(1);
    hud.textContent = `${i.date}  (${new Date(state.date.getTime() - 4 * 3600e3).toISOString().slice(11, 16)} EDT)\n`
      + `sun az ${f(i.sun.az)} el ${f(i.sun.el)}   moon az ${f(i.moon.az)} el ${f(i.moon.el)} lit ${(i.moonLit * 100).toFixed(0)}%   key light: ${i.light}\n`
      + `sky ${state.skyType}  clouds ${state.cloudsOn ? state.quality : 'off'}  scale ${clouds.resolutionScale}  upscale ${clouds.temporalUpscale}  shafts ${clouds.lightShafts}\n`
      + `gpu frame ${timers.frame.avg?.toFixed(2) ?? '?'} ms (sky cube included)  pre-exposure ${i.exposure.toPrecision(3)}`;
  }
}

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  composer.setSize(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);

// ------------------------------------------------------------------------------------------
// 13. Start, and the console API
// ------------------------------------------------------------------------------------------
setQuality(Q.get('q') || 'high');
setSky(Q.get('sky_type') || 'fair');
if (opt.sky === 'post') { sky.visible = false; aerial.sky = true; }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const nextFrame = () => new Promise((r) => requestAnimationFrame(r));

const ready = (async () => {
  requestAnimationFrame(loop);
  await atmosphereReady;
  await starsReady;
  cube = new SkyCubeBaker(opt.cube);
  cubeBallMat.uniforms.uCube.value = cube.rt.texture;
  cubeBackdrop.material.uniforms.uCube.value = cube.rt.texture;
  await nextFrame(); await nextFrame();
  return stats;
})();

const demo = {
  THREE, ready, stats, state, scene, camera, renderer, composer, clouds, aerial, skyMaterial, sunLight, skyLight, generator, textures,
  SKY_TYPES, get cube() { return cube; },
  info: () => ({ ...state.info, sky: state.skyType, quality: state.quality }),
  setDate(iso) { state.date = new Date(iso); applyDate(); return demo.info(); },
  setTimelapse(minutesPerSecond) { state.timelapse = minutesPerSecond; },
  setSky,
  setQuality,
  // any of: resolutionScale, temporalUpscale, lightShafts, shapeDetail, turbulence, haze, coverage, shadowFar, enabled
  setClouds(o = {}) {
    for (const k of ['resolutionScale', 'temporalUpscale', 'shapeDetail', 'turbulence', 'haze', 'coverage']) if (k in o) clouds[k] = o[k];
    if ('lightShafts' in o) { clouds.lightShafts = o.lightShafts; state.shafts = o.lightShafts; applyShadowLength(); }
    if ('shadowFar' in o) state.shadowFar = o.shadowFar;
    if ('shadowLambda' in o) { state.shadowLambda = o.shadowLambda; clouds.shadow.splitLambda = o.shadowLambda; }
    if ('enabled' in o) { state.cloudsOn = o.enabled; demo.setPipeline(); }
    if (o.clouds) Object.assign(clouds.clouds, o.clouds); // advanced march settings
    if (o.shadow) Object.assign(clouds.shadow, o.shadow);
  },
  setPipeline({ aerial: a = state.aerialOn, smaa = smaaPass.enabled } = {}) {
    state.aerialOn = a;
    cloudsPass.enabled = state.cloudsOn && a;
    aerialPass.enabled = !state.cloudsOn && a;
    smaaPass.enabled = smaa;
  },
  setCamera({ pos, az, el, fov, near, far } = {}) {
    if (near !== undefined || far !== undefined) {
      camera.near = near ?? camera.near; camera.far = far ?? camera.far;
      camera.updateProjectionMatrix();
    }
    if (pos) state.cam.pos.fromArray(pos);
    if (az !== undefined) state.cam.az = az;
    if (el !== undefined) state.cam.el = el;
    if (fov !== undefined) state.cam.fov = fov;
    applyCamera();
  },
  pan(on, degPerSec = 60) { state.pan = on ? degPerSec : 0; },
  mover(on) { state.moverOn = mover.visible = !!on; state.moverT = 0; },
  setExposure(o) { Object.assign(state.exposure, o); },
  // the metering pass: { key, strength, min, max, enabled }
  setMeter(o = {}) {
    const u = exposurePass.uniforms;
    if ('key' in o) u.uKey.value = o.key;
    if ('strength' in o) u.uStrength.value = o.strength;
    if ('min' in o) u.uMinE.value = o.min;
    if ('max' in o) u.uMaxE.value = o.max;
    if ('enabled' in o) exposurePass.enabled = o.enabled;
    exposurePass.reset();
  },
  resetMeter() { exposurePass.reset(); },
  setMoon(o) { Object.assign(state.moon, o); },
  setToneMapping(m) { tone.mode = m === 'aces' ? ToneMappingMode.ACES_FILMIC : ToneMappingMode.AGX; },
  setIBL(mode) { state.ibl = mode; scene.environment = mode === 'pmrem' && cube?.env ? cube.env.texture : null; },
  setCube(o = {}) {
    if ('size' in o && o.size !== cube.size) {
      cube = new SkyCubeBaker(o.size);
      cubeBallMat.uniforms.uCube.value = cube.rt.texture;
      cubeBackdrop.material.uniforms.uCube.value = cube.rt.texture;
    }
    if ('on' in o) state.cubeOn = o.on;
    if ('faces' in o) state.cubeFaces = o.faces;
    if ('clouds' in o) cube.withClouds = o.clouds;
    if ('raw' in o) cube.raw = o.raw;
    if ('alpha' in o) cube.alpha = o.alpha;
    if ('mipsEveryFace' in o) cube.mipsEveryFace = o.mipsEveryFace;
    if ('quality' in o) { cube.clouds.qualityPreset = o.quality; cube.tuneShadows(); }
    if ('envEvery' in o) state.envEvery = o.envEvery;
    if ('lod' in o) cubeBallMat.uniforms.uLod.value = o.lod;
  },
  // bake a static sky cube in one go and report how long it took (wall clock, synced)
  bakeCube({ size = 512, rounds = 8, quality = 'high' } = {}) {
    demo.setCube({ size, on: false, clouds: true, quality });
    syncGPU();
    const t0 = performance.now();
    cube.bake(camera.position, rounds);
    cube.updateEnv();
    syncGPU();
    return +(performance.now() - t0).toFixed(1);
  },
  // draw the cube as the backdrop instead of the live sky and clouds
  showCube(on) { cubeBackdrop.visible = on; sky.visible = !on && opt.sky === 'mesh'; state.cloudsOn = !on; demo.setPipeline(); },
  setStars(on) { if (stars) stars.visible = on; },
  pause(p = true) { state.paused = p; last = performance.now(); },
  // advance n frames by hand (for captures while the page is hidden or paused)
  step(n = 1, dt = 1 / 60) { for (let i = 0; i < n; i++) { update(dt); render(dt); } return state.frame; },
  async settle(frames = 80, dt = 1 / 60) {
    exposurePass.reset();
    for (let i = 0; i < frames; i += 8) { demo.step(Math.min(8, frames - i), dt); syncGPU(); await sleep(0); }
  },
  grab(type = 'image/jpeg', quality = 0.92, width = 0) {
    demo.step(1, 0);
    if (!width || width === canvas.width) return canvas.toDataURL(type, quality);
    const c = document.createElement('canvas');
    c.width = width; c.height = Math.round((width * canvas.height) / canvas.width);
    c.getContext('2d').drawImage(canvas, 0, 0, c.width, c.height);
    return c.toDataURL(type, quality);
  },
  // GPU time of the composer (scene + clouds + aerial + tone + SMAA), of one cube face, and of PMREM
  async bench(frames = 150, warm = 40) {
    const was = state.paused;
    state.paused = false;
    for (let i = 0; i < warm; i++) await nextFrame();
    bench.frame.length = bench.cube.length = bench.env.length = 0;
    bench.on = true;
    const t0 = performance.now();
    for (let i = 0; i < frames; i++) await nextFrame();
    const wall = (performance.now() - t0) / frames;
    bench.on = false;
    state.paused = was;
    const st = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return { median: +s[s.length >> 1].toFixed(3), mean: +(s.reduce((p, c) => p + c, 0) / s.length).toFixed(3), p90: +s[Math.floor(s.length * 0.9)].toFixed(3), n: s.length }; };
    return { frame: st(bench.frame), cube: st(bench.cube), env: st(bench.env), wallMsPerFrame: +wall.toFixed(2), size: [canvas.width, canvas.height] };
  },
  // The same timers with the GPU kept busy: k frames back to back in every animation frame, so the
  // GPU does not clock down between frames (at 60 fps with a light load the timer reads 2 to 4 times
  // higher and jumps around). Also reports wall-clock time per frame (CPU + GPU) for the burst.
  async benchBurst({ k = 8, ticks = 36, warm = 8 } = {}) {
    const was = state.paused;
    state.paused = true;
    const wall = [];
    const st = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); const q = (f) => +s[Math.min(s.length - 1, Math.floor(s.length * f))].toFixed(3); return { p10: q(0.1), median: q(0.5), p90: q(0.9), n: s.length }; };
    for (let t = 0; t < warm + ticks; t++) {
      if (t === warm) { bench.frame.length = bench.cube.length = bench.env.length = 0; bench.on = true; }
      syncGPU();
      const t0 = performance.now();
      for (let i = 0; i < k; i++) { update(1 / 60); render(1 / 60); }
      syncGPU();
      if (t >= warm) wall.push((performance.now() - t0) / k);
      await nextFrame();
    }
    bench.on = false;
    state.paused = was; last = performance.now();
    const mean = bench.frame.length ? +(bench.frame.reduce((a, b) => a + b, 0) / bench.frame.length).toFixed(3) : null;
    return { gpu: st(bench.frame), gpuMean: mean, cube: st(bench.cube), env: st(bench.env), wall: st(wall), wallMean: +(wall.reduce((a, b) => a + b, 0) / wall.length).toFixed(3), size: [canvas.width, canvas.height] };
  },
  // The game's own method (src/core/bench.js): single frames with a sync between them, so every
  // frame starts on an idle GPU. Comparable with the game's per-tier budget numbers.
  async benchIsolated(frames = 14) {
    const was = state.paused;
    state.paused = true;
    const t = new GpuTimer(gl), gpu = [];
    demo.step(20);
    for (let i = 0; i < frames; i++) {
      update(1 / 60);
      t.begin(); composer.render(1 / 60); t.end();
      syncGPU();
      for (let k = 0; k < 20 && t.pending.length; k++) { await sleep(2); const v = t.poll(); if (v !== null) gpu.push(v); }
    }
    gpu.sort((a, b) => a - b);
    state.paused = was; last = performance.now();
    return gpu.length ? { median: +gpu[gpu.length >> 1].toFixed(2), min: +gpu[0].toFixed(2), max: +gpu[gpu.length - 1].toFixed(2) } : null;
  },
  // wall-clock cost of the cube path on its own, back to back: ms per face and ms per PMREM
  benchCube(n = 120, reps = 5) {
    const face = [], env = [];
    for (let r = 0; r < reps; r++) {
      syncGPU();
      let t0 = performance.now();
      for (let i = 0; i < n; i++) cube.renderFace(i % 6, camera.position);
      syncGPU();
      face.push((performance.now() - t0) / n);
      t0 = performance.now();
      for (let i = 0; i < 20; i++) cube.updateEnv();
      syncGPU();
      env.push((performance.now() - t0) / 20);
    }
    return { faceMs: +Math.min(...face).toFixed(3), envMs: +Math.min(...env).toFixed(3) };
  },
  // wall-clock GPU cost of N frames rendered back to back (fallback when timer queries are missing)
  burst(n = 60) { syncGPU(); const t0 = performance.now(); demo.step(n, 1 / 60); syncGPU(); return +((performance.now() - t0) / n).toFixed(3); },
  // how long the atmosphere tables take, with another generator (float16 or float32)
  async benchAtmosphere(type = 'full') {
    const t0 = performance.now();
    const g = new PrecomputedTexturesGenerator(renderer, { type: type === 'half' ? THREE.HalfFloatType : THREE.FloatType });
    await g.update();
    syncGPU();
    const ms = performance.now() - t0;
    g.dispose();
    return +ms.toFixed(1);
  },
  // and the procedural cloud textures
  benchCloudTextures() {
    const out = {};
    for (const [k, C] of Object.entries({ weather: LocalWeather, shape: CloudShape, detail: CloudShapeDetail, turbulence: Turbulence })) {
      syncGPU();
      const t0 = performance.now();
      const t = new C();
      t.render(renderer);
      syncGPU();
      out[k] = { ms: +(performance.now() - t0).toFixed(1), size: t.size };
      t.dispose();
    }
    return out;
  },
  blueNoiseMs: () => { const t0 = performance.now(); makeBlueNoiseVolume().dispose(); return +(performance.now() - t0).toFixed(1); },
  syncGPU,
};
window.demo = demo;

// Minimal controls for looking around by hand: drag to look, wheel for field of view,
// 1 to 5 sky types, [ and ] step the clock by 10 minutes (shift: 1 minute), T toggles a time lapse,
// P pans, M starts the moving box, Q cycles cloud quality.
let drag = null;
canvas.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, az: state.cam.az, el: state.cam.el }; canvas.setPointerCapture(e.pointerId); });
canvas.addEventListener('pointermove', (e) => {
  if (!drag) return;
  const k = state.cam.fov / window.innerHeight;
  state.cam.az = (drag.az - (e.clientX - drag.x) * k + 360) % 360;
  state.cam.el = Math.max(-85, Math.min(85, drag.el + (e.clientY - drag.y) * k));
});
canvas.addEventListener('pointerup', () => { drag = null; });
canvas.addEventListener('wheel', (e) => { state.cam.fov = Math.max(12, Math.min(90, state.cam.fov + Math.sign(e.deltaY) * 3)); e.preventDefault(); }, { passive: false });
window.addEventListener('keydown', (e) => {
  const types = ['fair', 'cirrus', 'broken', 'towering', 'clear'], qs = ['low', 'medium', 'high', 'ultra'];
  if (e.key >= '1' && e.key <= '5') setSky(types[+e.key - 1]);
  else if (e.key === '[' || e.key === '{') state.date = new Date(state.date.getTime() - (e.shiftKey ? 1 : 10) * 60e3);
  else if (e.key === ']' || e.key === '}') state.date = new Date(state.date.getTime() + (e.shiftKey ? 1 : 10) * 60e3);
  else if (e.key === 't') state.timelapse = state.timelapse ? 0 : 6;
  else if (e.key === 'p') state.pan = state.pan ? 0 : 60;
  else if (e.key === 'm') demo.mover(!state.moverOn);
  else if (e.key === 'q') setQuality(qs[(qs.indexOf(state.quality) + 1) % qs.length]);
});
