# Sky spike: @takram/three-atmosphere + @takram/three-clouds in plain three.js

Spike result for phase 2 (sky, volumetric clouds, sunrise and sunset). Everything below was run
in headless Chrome on the real GPU (ANGLE Metal, Apple M5 Max), three 0.186.1, postprocessing 6.39.5,
three-atmosphere 0.19.1, three-clouds 0.7.6, three-geospatial 0.9.1. No shader errors or console
warnings in any run.

Verdict: it works from plain three with our postprocessing version, with zero shipped binary
assets, and sunrise and sunset look the part. Five things need care and are solved in the demo:
the cloud shadow range (a library limit), cloud shadows on forward materials, pre-exposure for
twilight, moonlight, and clouds in the sky cube.

## 1. Files

| file | what |
|---|---|
| `tools/demos/sky.html`, `tools/demos/sky.js` | the demo, `http://localhost:5173/tools/demos/sky.html`. All code in this note is lifted from it. |
| `tools/demos/sky-shot.mjs` | headless capture tool. `node tools/demos/sky-shot.mjs --eval "demo.setDate('2051-07-25T00:17:29Z'); demo.setSky('towering'); await S.settle(); await S.shot('x')"` saves `.shots/sky/x.jpg`. `--run file.js`, `--url "?q=medium"`, `--out dir`. |
| `tools/demos/sky-ephemeris.mjs` | sun and moon tables from astronomy-engine. `node tools/demos/sky-ephemeris.mjs` lists candidates, `--morning 2026-09-26 --evening 2051-07-24` prints the tables in section 13. |
| `.shots/sky/final_*.jpg` | the showpiece frames. `.shots/sky/sheet_*.{jpg,png}` are the comparison sheets quoted below. |

The dev server reloads every page when another agent's work triggers a dependency re-optimization.
A capture that dies with "Execution context was destroyed" just needs a rerun.

## 2. Frame of reference

The libraries work in ECEF meters and cannot be told otherwise, but every object takes a
`worldToECEFMatrix`. Build it once for Casey Key and copy it everywhere. Our axes (+x north, +y up,
+z east) are exactly the library's "north up east" frame, so no extra rotation is needed.

```js
import { Ellipsoid, Geodetic, radians } from '@takram/three-geospatial';
const originECEF = new Geodetic(radians(-82.5), radians(27.1), 0).toECEF();     // lon, lat, height
const worldToECEF = Ellipsoid.WGS84.getNorthUpEastFrame(originECEF, new THREE.Matrix4());
const ecefToWorld = worldToECEF.clone().invert();
const ecefToWorldRot = new THREE.Matrix3().setFromMatrix4(worldToECEF).transpose();
```

World y = 0 is the ellipsoid surface (sea level). World units are read as meters. The game's
exaggerated creature scale does not matter to the sky. `correctAltitude` (default on) moves the
model atmosphere's sphere so that it touches the ellipsoid under the camera, leave it on.

Checked: sun and moon azimuth and elevation derived from the library's ECEF directions through this
matrix agree with astronomy-engine's own horizon coordinates to 0.01 degrees.

## 3. Minimal working setup (plain three, tested)

```js
import * as THREE from 'three';
import { EffectComposer, EffectPass, RenderPass, ToneMappingEffect, ToneMappingMode } from 'postprocessing';
import {
  AerialPerspectiveEffect, AtmosphereParameters, PrecomputedTexturesGenerator, SkyMaterial,
  SkyLightProbe, SunDirectionalLight, StarsGeometry, StarsMaterial,
  getSunDirectionECEF, getMoonDirectionECEF, getECIToECEFRotationMatrix, getAltitudeCorrectionOffset,
} from '@takram/three-atmosphere';
import { CloudsEffect, CloudShape, CloudShapeDetail, LocalWeather, Turbulence } from '@takram/three-clouds';
import { Ellipsoid, Geodetic, radians } from '@takram/three-geospatial';
// none of these entry points import React

// --- atmosphere tables, generated on the GPU (await this behind the loading screen) ---
const generator = new PrecomputedTexturesGenerator(renderer, { type: THREE.HalfFloatType }); // or omit: float32 where linear float filtering exists
const textures = generator.textures;          // allocated now, valid after update() resolves
await generator.update();                     // { transmittance, scattering, irradiance, higherOrderScattering }Texture

// --- sky: a full-screen quad in the scene, drawn after the opaque world ---
const skyMaterial = new SkyMaterial();
Object.assign(skyMaterial, textures);         // the setters take the four textures
skyMaterial.worldToECEFMatrix.copy(worldToECEF);
skyMaterial.groundAlbedo.setRGB(0.03, 0.07, 0.09); // below the horizon: distant sea instead of black
const sky = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), skyMaterial);
sky.frustumCulled = false;
sky.renderOrder = 1000;                       // depth tested at the far plane, no depth write
scene.add(sky);

// --- lights from the same atmosphere ---
const sunLight = new SunDirectionalLight({ distance: 200 });
sunLight.transmittanceTexture = textures.transmittanceTexture; // set the property, the constructor option is broken
sunLight.worldToECEFMatrix.copy(worldToECEF);
sunLight.castShadow = true;                   // ordinary three shadow map, set up the shadow camera as usual
scene.add(sunLight, sunLight.target);
const skyLight = new SkyLightProbe();         // only if you do NOT use scene.environment from the sky cube
skyLight.irradianceTexture = textures.irradianceTexture;
skyLight.worldToECEFMatrix.copy(worldToECEF);
skyLight.position.set(0, 2, 0);
scene.add(skyLight);

// --- aerial perspective: forward lit scene, so no post-process lighting, no normals needed ---
const aerial = new AerialPerspectiveEffect(camera, { correctGeometricError: false });
Object.assign(aerial, textures);
aerial.worldToECEFMatrix.copy(worldToECEF);   // sunLight, skyLight, sky stay false (their defaults)

// --- clouds, with every texture generated at startup ---
const clouds = new CloudsEffect(camera);
Object.assign(clouds, textures);
clouds.worldToECEFMatrix.copy(worldToECEF);
clouds.localWeatherTexture = new LocalWeather();       // 512 x 512 RGBA8
clouds.shapeTexture = new CloudShape();                 // 128^3 R8
clouds.shapeDetailTexture = new CloudShapeDetail();     // 32^3 R8
clouds.turbulenceTexture = new Turbulence();            // 128 x 128 RGBA8
clouds.stbnTexture = makeBlueNoiseVolume();             // section 5, replaces NVIDIA's STBN
clouds.qualityPreset = 'high';                          // low | medium | high | ultra
extendCloudShadows(clouds, () => 6e4);                  // section 8, REQUIRED with our 1800 m far plane
clouds.shadow.splitLambda = 0.85;
// the clouds render into their own buffers, AerialPerspectiveEffect composites them
clouds.events.addEventListener('change', (e) => {
  if (e.property === 'atmosphereOverlay') aerial.overlay = clouds.atmosphereOverlay;
  if (e.property === 'atmosphereShadowLength') {         // light shafts, only exists while clouds.lightShafts is on
    aerial.shadowLength = clouds.atmosphereShadowLength;
    skyMaterial.shadowLength = clouds.atmosphereShadowLength;
  }
  // 'atmosphereShadow' is deliberately NOT given to aerial: that path only feeds post-process lighting
});

// --- composer ---
const composer = new EffectComposer(renderer, { frameBufferType: THREE.HalfFloatType, multisampling: 0 });
composer.addPass(new RenderPass(scene, camera));        // in the game: ScenePass
composer.addPass(new EffectPass(camera, clouds, aerial)); // one pass, clouds listed first
composer.addPass(new EffectPass(camera, new ToneMappingEffect({ mode: ToneMappingMode.ACES_FILMIC })));

// --- every frame ---
getSunDirectionECEF(date, sunECEF, originECEF);         // Date or ms, UTC. The third argument makes it topocentric
getMoonDirectionECEF(date, moonECEF, originECEF);       // (matters for the moon: up to a degree of parallax)
skyMaterial.sunDirection.copy(sunECEF);
skyMaterial.moonDirection.copy(moonECEF);
aerial.sunDirection.copy(sunECEF);
clouds.sunDirection.copy(sunECEF);
sunLight.sunDirection.copy(sunECEF);
skyLight.sunDirection.copy(sunECEF);
sunLight.target.position.copy(focusPoint);
sunLight.update();                                       // position and color (solar irradiance x transmittance)
skyLight.update();                                       // L1 spherical harmonics of the sky irradiance
composer.render(dt);                                     // dt in seconds drives the cloud wind
```

`clouds.localWeatherVelocity.set(0.00008, 0.00003)` is about 8 m/s of drift (units are weather
tiles per second, a tile is 100 km at the default `localWeatherRepeat` of 100). `shapeVelocity` and
`shapeDetailVelocity` scroll the erosion noise.

Stars (optional, section 5):

```js
import starsUrl from '../../node_modules/@takram/three-atmosphere/assets/stars.bin?url'; // not in the package exports, use a file path
const starsMaterial = new StarsMaterial();
Object.assign(starsMaterial, textures);
starsMaterial.worldToECEFMatrix.copy(worldToECEF);
starsMaterial.depthWrite = false;      // IMPORTANT: they sit just inside the far plane, with depth write on the clouds treat them as geometry
const stars = new THREE.Points(new StarsGeometry(await (await fetch(starsUrl)).arrayBuffer()), starsMaterial);
stars.frustumCulled = false; stars.renderOrder = 1001;   // after the sky quad, at the world origin, rotation only
scene.add(stars);
// per frame: sky rotation for the date, taken into our local frame
stars.setRotationFromMatrix(tmp.multiplyMatrices(rot4 /* Matrix4 of ecefToWorldRot */, getECIToECEFRotationMatrix(date, m)));
starsMaterial.sunDirection.copy(sunECEF);
```

## 4. Order of passes, and what each needs

```
ScenePass (world, copy, water, overlays)      writes HDR color + depth into the composer input buffer
EffectPass(clouds, aerial)                    reads color + depth. No normals. Needs a float color buffer.
  CloudsEffect.update():  shadow pass   3 x 512 x 512 RGBA16F array target, ray march from the sun (the BSM)
                          shadow resolve temporal filter of the BSM
                          clouds pass   (w/4 x h/4 with temporal upscaling) RGBA16F color + depth/velocity + shadow length (MRT)
                          clouds resolve full size, reprojection + variance clipping
  AerialPerspectiveEffect: transmittance + inscatter on scene pixels by depth, then clouds composited on top
ExposurePass, DOF, bloom/tone/grade, SMAA     unchanged
```

- Depth: both effects declare `EffectAttribute.DEPTH`. The composer hands them its stable depth
  copy, which it refreshes after any pass with `needsDepthBlit = true`. ScenePass already sets that.
  Sky pixels must hold depth exactly 1 (the clear value): the sky quad and the stars do not write depth.
- Normals: not needed in this setup. They are only for `sunLight: true / skyLight: true`
  (post-process lighting of unlit albedo buffers), which we do not use.
- The clouds are cut by scene depth inside the ray march, so opaque geometry occludes them correctly.
  Anything that does not write depth (alpha blended spray, particles, the old sky dome) is painted over
  by clouds wherever there is cloud behind it. Things that must stand in front of clouds need depth.
- Where the sky lives: a `SkyMaterial` quad in the scene (used here) or `aerial.sky = true` (sky drawn
  in the post pass on depth == 1 pixels, `?sky=post` in the demo, same picture). Use the quad: with the
  post variant, alpha blended overlays in front of the sky are replaced by sky. With the quad the light
  shaft buffer the sky reads is one frame old (invisible in practice).
- `CloudsEffect.skipRendering` is true by default: on its own the effect composites nothing. Either
  hand its buffers to `AerialPerspectiveEffect` (above) or set it to false.

## 5. Runtime assets: what the libraries want and how each was satisfied

In plain three nothing is fetched behind your back: all texture properties start as null. Only the
R3F components fall back to downloading from GitHub.

| asset | library default | size | here |
|---|---|---|---|
| transmittance, scattering, irradiance, higher order scattering (single Mie optional) | `assets/*.bin` 25.3 MB or `.exr` 9.7 MB | 256x64, 256x128x32 (x2 or x3), 64x16 | `PrecomputedTexturesGenerator` at startup, nothing shipped |
| cloud shape, shape detail | `shape.bin`, `shape_detail.bin` | 2,097,152 + 32,768 bytes | `new CloudShape()`, `new CloudShapeDetail()` |
| local weather, turbulence | `local_weather.png`, `turbulence.png` | 679,653 + 49,691 bytes | `new LocalWeather()`, `new Turbulence()` |
| STBN blue noise | `stbn.bin` from GitHub LFS (not in the npm package) | 1,048,576 bytes, 128x128x64 R8 | generated in JS, see below |
| stars | `assets/stars.bin` | 90,960 bytes | the one optional file, imported from node_modules with `?url` |

Timings on this machine (warm shader cache):

- Atmosphere tables, float32: 670 ms (810 ms at page start). Float16: 240 ms (390 ms at page start).
  First ever run with a cold shader cache: 2.9 s. `update()` is already spread over five idle
  callbacks, but three of them are heavy: worst frame gaps while rendering alongside were
  183, 183, 167 ms (float32) and 67 ms (float16). Fine behind a loading screen, not during play.
- Float options: the generator picks `FloatType` when `OES_texture_float_linear` exists, else
  `HalfFloatType`. Pass `{ type: THREE.HalfFloatType }` to force half float: 3 times faster, half the
  memory (two 256x128x32 RGBA 3D textures: 16.8 MB at float16, 33.5 MB at float32, plus three more of
  the same size while generating), and I could not see a difference at noon, sunset or dusk
  (`sheet_float32_float16_postsky_ozone.jpg`). Recommendation: half float on every tier.
- Cloud textures: shape 27 ms, detail 3.7 ms, weather 2 to 4 ms, turbulence 1 ms (they render lazily
  on the first `CloudsEffect.update`, or call `.render(renderer)` yourself).
- While the atmosphere generator runs it sets `renderer.autoClear = false` and resets the render
  target at every step. ScenePass relies on auto clear, so do not render game frames until the
  promise resolves.

STBN: the library's volume is built from NVIDIA's SpatiotemporalBlueNoiseSDK
(`stbn_scalar_2Dx1Dx1D_128x128x64x1_*.png`), which is under the "NVIDIA Source Code License",
non-commercial ("research or evaluation purposes only"). It is neither CC0 nor MIT, so we cannot
ship it. The shader only needs any tiling R8 3D texture (`texture(stbn, vec3(fragCoord, frame % depth) / size)`).
The demo generates a 64x64 void-and-cluster blue noise mask in JS (13 to 25 ms) and animates it over
64 slices with the golden ratio (`makeBlueNoiseVolume()` in sky.js, 262 KB in memory). Side by side
with the NVIDIA volume the converged clouds are indistinguishable; with no noise texture at all the
clouds show obvious slicing bands (`sheet_bluenoise_generated_vs_nvidia_vs_none.png`).

Stars: 9,096 stars of the Yale Bright Star Catalog, packaged by takram under MIT. Not CC0 in the strict
sense of our conventions, so either log it in CREDITS and decide, or keep the game's procedural stars.
They render and rotate correctly (a star sits at azimuth 0, elevation 27 as Polaris should) but I did
not tune their brightness: `starsMaterial.intensity` must follow the pre-exposure (section 6).

## 6. Driving time: sun, moon, exposure, moonlight

- `getSunDirectionECEF(date, out, observerECEF)` and `getMoonDirectionECEF` use astronomy-engine and
  treat UTC as UT1. Expose a `Date` per chapter and advance it for time lapses.
- There is no atmospheric refraction in the model. The rendered sun touches the horizon when its
  geometric elevation is about +0.27 degrees, 5 minutes away from the almanac's sunrise or sunset.
  Key the chapters on sun elevation, not on the clock (section 13 gives both).
- `SunDirectionalLight.update()` samples the transmittance table on the CPU. Its color drops to zero
  the moment the sun's center is below the horizon. The demo eases the intensity over -0.3 to +0.6 degrees.
- Units: luminance relative to the sun's. At unit scale a white diffuse surface in the noon sun
  comes out near 0.5 and the sun disc at 26,000. The library's examples use exposure 10 with AgX.

Pre-exposure (needed): twilight radiance is 1e-3 to 1e-5 of daylight, below what a half float buffer
can hold with any precision (banding, then black). All radiance in the library is multiplied by two
vectors that every material shares by reference, so scale them at the source and keep the buffers
in a healthy range:

```js
const ATMOS = AtmosphereParameters.DEFAULT;             // SkyMaterial cannot take another instance
const baseSun = ATMOS.sunRadianceToRelativeLuminance.clone(), baseSky = ATMOS.skyRadianceToRelativeLuminance.clone();
function setPreExposure(k) {                            // sky, stars' sky term, clouds, aerial, and both lights on their next update()
  ATMOS.sunRadianceToRelativeLuminance.copy(baseSun).multiplyScalar(k);
  ATMOS.skyRadianceToRelativeLuminance.copy(baseSky).multiplyScalar(k);
}
```

The demo measures the light on the ground on the CPU (sun light color times sin(elevation) plus the
sky probe's L0 term: 1.4 at noon in late September, 0.11 at sun +6, 0.017 with the sun on the
horizon, 0.0002 at sun -6) and sets `k = 1.2 * (1.8 / E) ^ 0.82`. That gives 1.5 at noon, 12 at
sun +6, 56 with the sun on the horizon, 2,200 at sun -6 and about 10,000 under the full moon. The game's own `ExposurePass` (imported unchanged into the demo, with wider limits: key 0.26,
strength 0.85, min 0.08, max 4) then meters the image and does the rest. Our other lights (fill,
emissive) need the same factor.

Moonlight: the library draws a correctly phased moon disc but has no moonlight. Sky, clouds and haze
take one light direction. What the demo does, and what I recommend:

1. The sky quad always uses the real sun (twilight glow, sun disc, moon disc).
2. A second `SkyMaterial` quad (`sun: false, moon: false`, additive, its two luminance uniforms pointed
   at private vectors) uses the moon direction as its "sun" and adds the moonlit air glow.
3. Clouds, aerial perspective and both lights use the sun until it is 8.5 degrees below the horizon,
   then the moon (if it is up), with their luminance uniforms pointed at private vectors scaled by
   `2e-6 * lit fraction * boost` (2e-6 is the physical moon to sun ratio the library itself uses for the
   disc; boost 60 in the demo). `clouds.cloudsPass.currentMaterial.uniforms.SUN_SPECTRAL_RADIANCE_TO_LUMINANCE.value = vec`,
   `aerial.uniforms.get('SUN_SPECTRAL_RADIANCE_TO_LUMINANCE').value = vec`, same for `SKY_...`.
4. Nights are held darker with `ExposurePass.uniforms.uComp` (0.3 below sun -11).

The switch from sun to moon is a hard cut for the clouds and the key light. I matched the levels
only roughly and did not test a continuous time lapse through it. Either cut chapters around it or
hide it in a fade. A moonlit scene is otherwise rendered like a dim day (warm, no blue shift): the
night look is the grade's job.

Twilight color: at sun -4 to -8 degrees the model's zenith is purple to magenta rather than blue
(ozone absorption in a three wavelength model), with an orange band at the horizon
(`sheet_dusk_sun-6.jpg`). Pretty for the afterglow, wrong for a "blue hour". Scaling
`ATMOS.absorptionExtinction` before generating the tables (`?ozone=0.4`) removes the purple but leaves a
dull mauve, not blue. Plan on the per-chapter grade for dusk and first light.

## 7. Cloud layers and the four sky types

Four layers at most. Each layer reads one channel of the weather texture (procedural `LocalWeather`:
r = small cumulus cells about 6 km apart, g = large cells about 12 km, b = streaky cirrus, a = constant 1).
There is one global `coverage`; per layer amount is steered with `weatherExponent` (above 1 thins the
layer out) and `coverageFilterWidth` (1 = uniform veil, 0 = hard edged). `shadow: true` puts the layer
into the shadow maps.

```js
const SKY_TYPES = {
  fair: { coverage: 0.3, layers: [                       // scattered fair-weather cumulus
    { channel: 'r', altitude: 650, height: 700, densityScale: 0.25, weatherExponent: 1.3, shadow: true },
    { channel: 'g', altitude: 900, height: 1100, densityScale: 0.2, weatherExponent: 2.2, shadow: true } ] },
  cirrus: { coverage: 0.36, layers: [                    // high cirrus veil over small low cumulus
    { channel: 'r', altitude: 700, height: 600, densityScale: 0.22, weatherExponent: 1.7, shadow: true },
    { channel: 'b', altitude: 8500, height: 700, densityScale: 0.004, shapeAmount: 0.5, shapeDetailAmount: 0, coverageFilterWidth: 0.5 },
    { channel: 'a', altitude: 10500, height: 400, densityScale: 0.0005, shapeAmount: 0.35, shapeDetailAmount: 0, coverageFilterWidth: 1 } ] },
  broken: { coverage: 0.62, layers: [                    // broken stratocumulus deck
    { channel: 'g', altitude: 1100, height: 550, densityScale: 0.3, weatherExponent: 0.6, shapeAlteringBias: 0.5, coverageFilterWidth: 0.35, shadow: true },
    { channel: 'r', altitude: 1000, height: 450, densityScale: 0.25, weatherExponent: 0.8, coverageFilterWidth: 0.4, shadow: true } ] },
  towering: { coverage: 0.4, layers: [                   // towering afternoon cumulus
    { channel: 'g', altitude: 700, height: 4200, densityScale: 0.3, weatherExponent: 1.8, shapeAlteringBias: 0.3, coverageFilterWidth: 0.5, shadow: true },
    { channel: 'r', altitude: 700, height: 800, densityScale: 0.22, weatherExponent: 1.2, shadow: true },
    { channel: 'b', altitude: 9000, height: 600, densityScale: 0.003, shapeAmount: 0.4, shapeDetailAmount: 0, coverageFilterWidth: 0.5 } ] },
};
function setSky(name) {
  clouds.cloudLayers.reset();                // four disabled layers (set() alone only patches the keys you pass)
  clouds.cloudLayers.set(SKY_TYPES[name].layers);
  clouds.coverage = SKY_TYPES[name].coverage;
}
```

Frames: `.shots/sky/type_<name>_west.jpg`. All numeric layer values are plain uniforms, so two sky
types can be blended over time by lerping them. `channel` and the number of shadowed layers change
shader defines (a recompile, do it under a cut). For a truly clear sky disable the pass instead of
setting coverage to 0 (the march still costs 0.2 to 0.6 ms). Which sky suits what: the cirrus type
gives the best sunsets and sunrises (high streaks stay lit pink for 10 minutes after the low cumulus
have gone dark, physically right), towering gives the best golden hour, fair is the noon default.
Cost grows with total layer thickness (towering is 1.5 times fair).

A custom weather map is a `ProceduralTextureBase({ size, fragmentShader })` (exported): useful later for
hand placed cloud banks. The library's noise includes are not exported, bring your own tiling noise.

## 8. Cloud shadows

### The range problem (must fix)

The shadow cascades (BSM) are fitted to the main camera frustum, out to `camera.far * shadow.farScale`.
`farScale` above 1 looks supported but is broken: `FrustumCorners.setFromCamera` clamps the frustum to
`camera.far` while the cascade intervals use the scaled distance, so the maps cover a few hundred
meters while the shaders believe they cover kilometers. With our 1800 m far plane the stock
behavior is: correct ground shadows near the camera, no mutual shading between distant clouds, and a
rectangular patch around the sun where shadows and light shafts suddenly apply
(`sheet_farscale_bug_patch_at_sun.jpg`). The fix that keeps our far plane: fit the cascades to a
copy of the camera with a long far plane.

```js
function extendCloudShadows(effect, getFar) {
  const maps = effect.shadowMaps, fit = maps.update.bind(maps), cam = new THREE.PerspectiveCamera();
  maps.update = (mainCamera, sunDirection, distance) => {
    cam.copy(mainCamera, false);
    cam.far = Math.max(mainCamera.far, getFar());
    cam.updateProjectionMatrix();
    fit(cam, sunDirection, distance);
  };
}
extendCloudShadows(clouds, () => 6e4);
clouds.shadow.splitLambda = 0.85;   // cascades end at 3.0, 6.5 and 60 km: about 12 m per texel near the camera
```

With 60 km the clouds shade each other at low sun (darker, moodier clouds at golden hour, see
`sheet_shadow_far_60km_vs_1800.jpg`) and the light shafts are consistent. The range is a look
decision as much as a correctness one: 20 km keeps more glow. Cost is the same (the maps have a fixed size).
Simply raising the real far plane to 60 km would also work and costs almost no depth precision (it
is set by the near plane), but it changes culling.

### Sampling the shadow maps in forward materials

`AerialPerspectiveEffect` only applies cloud shadows on its post-process lighting path, which we do
not use. The maps are easy to sample ourselves. What `clouds.atmosphereShadow` holds (it exists after
the first frame; `map` swaps every frame, so assign the uniform every frame):

| field | meaning |
|---|---|
| `map` | `DataArrayTexture` RGBA16F, one layer per cascade, linear filtered. r = distance from the top of the shadowed layers to the front of the cloud along the sun ray, g = mean extinction, b = total optical depth, a = optical depth tail |
| `matrices[4]` | world to shadow clip, per cascade (always 4 entries) |
| `intervals[4]` | cascade depth ranges as fractions of `far` |
| `cascadeCount`, `far`, `topHeight` | number of cascades, shadow far distance (m), top of the shadowed layers above the ellipsoid (m) |

```js
const CS = {
  uCsMap: { value: null }, uCsCount: { value: 0 }, uCsNear: { value: 0.05 }, uCsFar: { value: 1 },
  uCsMatrices: { value: [] }, uCsIntervals: { value: [] },
  uCsTopRadius: { value: 1 }, uCsCenter: { value: new THREE.Vector3() }, uCsSunDir: { value: new THREE.Vector3(0, 1, 0) },
  uCsStrength: { value: 1 },
};
function updateCloudShadowUniforms() {       // once per frame, before the scene renders
  const s = clouds.atmosphereShadow;
  if (!s) { CS.uCsCount.value = 0; return; }
  CS.uCsMap.value = s.map; CS.uCsMatrices.value = s.matrices; CS.uCsIntervals.value = s.intervals;
  CS.uCsCount.value = s.cascadeCount; CS.uCsNear.value = camera.near; CS.uCsFar.value = s.far;
  CS.uCsTopRadius.value = AtmosphereParameters.DEFAULT.bottomRadius + s.topHeight;   // 6,360,000 + top
  // center of the atmosphere's sphere in world space = minus the altitude correction, taken out of ECEF
  camECEF.copy(camera.position).applyMatrix4(worldToECEF);
  getAltitudeCorrectionOffset(camECEF, AtmosphereParameters.DEFAULT.bottomRadius, Ellipsoid.WGS84, tmp);
  CS.uCsCenter.value.copy(tmp).negate().applyMatrix4(ecefToWorld);
  CS.uCsSunDir.value.copy(clouds.sunDirection).applyMatrix3(ecefToWorldRot).normalize();
}
```

```glsl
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
// fraction of sunlight reaching world position wp (viewMatrix is three's built-in uniform)
float cloudShadow(vec3 wp) {
  if (uCsCount == 0) return 1.0;
  vec3 a = wp - uCsCenter;
  float b = dot(uCsSunDir, a);
  float disc = b * b - (dot(a, a) - uCsTopRadius * uCsTopRadius);
  if (disc < 0.0) return 1.0;
  float distToTop = sqrt(disc) - b;            // along the sun ray up to the top of the shadowed layers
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
```

For `MeshStandardMaterial` the demo patches `onBeforeCompile` (`addCloudShadow(mat)` in sky.js): a
world position varying after `#include <project_vertex>` (instancing and batching aware), the block
above after `#include <common>`, and in `lights_fragment_begin` the line
`getDirectionalLightInfo( directionalLight, directLight );` gets `directLight.color *= csT;` appended
(`csT = cloudShadow(vCsWorld)`), so only the directional light is shadowed. This slots into
`src/core/shared.js` next to the existing injections (it already has `vWPos`). The water shader
should multiply its sun terms by the same function. Verified from above: every cumulus has its
shadow on the sand, displaced away from the sun (`shadow_fair_7km_east.jpg`), and an overcast deck
darkens the whole beach. Full strength shadows are nearly black under thick cumulus, since image
based light is all that is left: `uCsStrength` of 0.8 to 0.9 reads better. The sphere test
subtracts numbers near 4e13, so keep it in highp (the fragment default in three). The error is
about a meter in a distance of kilometers, the same as in the library's own shaders.

### Light shafts

`clouds.lightShafts = true` (on in the high and ultra presets) makes the clouds pass march a second
ray per pixel through the shadow maps and output a shadow length buffer. Giving it to
`aerial.shadowLength` and `skyMaterial.shadowLength` removes sun inscatter from the shadowed part of
every view ray. This works in the forward setup and needs the higher order scattering table (the
generator makes it by default). What you get is mostly "no fake glow under a cloud deck" plus subtle
rays (`sheet_light_shafts_on_vs_off.jpg`). It is the most expensive single switch (section 12).
It only darkens air lit by the sun in cloud shadow: scene objects cast no shafts.

## 9. Sky and clouds into the cube map

There is no skybox or environment facility for clouds in these packages (the WebGPU build has a
`SkyEnvironmentNode`, sky only). What works, implemented as `SkyCubeBaker` in sky.js:

1. A `WebGLCubeRenderTarget` (half float, mipmapped) and a `THREE.CubeCamera` used only for its six
   child cameras (`cam.coordinateSystem = renderer.coordinateSystem; cam.updateCoordinateSystem()`).
   Faces rendered this way sample with plain world directions, like our current cube.
2. Per face: a second `SkyMaterial` quad (`sun: false, moon: false`, `groundAlbedo` set so the lower
   half is a lit, hazy ground instead of black) rendered with the face camera into a small 2D target.
3. A second `CloudsEffect` (own instance, textures shared as plain `Texture`s, `temporalUpscale = false`,
   `lightShafts = false`), driven by hand: `c.mainCamera = faceCamera; c.update(renderer, null, 0)`.
   It needs `c.initialize(renderer, false, HalfFloatType)`, `c.setSize(size, size)` and a depth texture
   that is 1 everywhere: `c.setDepthTexture(oneByOneFloatTextureWith1, THREE.BasicDepthPacking)`. The
   packing argument is mandatory, without it `DEPTH_PACKING` is never defined and the shader fails to
   compile. Copy `cloudLayers`, `coverage`, the three offsets and `sunDirection` from the main effect first.
4. Composite the face: draw the clouds buffer over the sky with premultiplied blending (ONE,
   ONE_MINUS_SRC_ALPHA). Read `c.cloudsPass.currentRenderTarget.texture` (the raw march, a private
   field, present in the 0.7.6 build): the library's temporal resolve assumes one fixed view.
5. Blend the finished face into the cube with alpha 0.3 (first time: 1). A running average in cube
   space needs no reprojection and hides the one sample per pixel noise.
6. One face per frame (or per few frames). Set `rt.texture.generateMipmaps` true only on the sixth
   face, three rebuilds the whole mip chain after every render otherwise. PMREM after a full round.

Shadow settings for the cube's clouds matter: with one 256 cascade the clouds at sunset come out too
dark and show the shadow texels as a grid of dots. Two cascades of 512 with `temporalJitter` on and
`temporalPass` off match the live view (`sheet_cube_shadow_settings.jpg`). That makes the shadow pass
the bulk of a face's cost.

Checked by drawing the cube as the backdrop in place of the live sky (`demo.showCube(true)`): same
clouds in the same places, softer (`sheet_cube_backdrop_check.jpg`,
`sheet_cube_live_vs_running256_vs_bake512_vs_bake1024.jpg`). The cube has no sun or moon disc by
design (the water adds its own glitter; PMREM and point lights do not mix).

Cost (wall clock with the GPU kept busy, ms):

| | fair, noon | towering, sunset |
|---|---|---|
| one face, sky only, 128 or 256 | 0.04 | 0.04 |
| one face + clouds low, 128 / 256 | 0.30 / 0.34 | 0.50 / 0.56 |
| one face + clouds medium, 128 / 256 | 0.43 / 0.49 | 1.07 / 1.19 |
| one face + clouds high, 128 / 256 | 0.51 / 0.60 | 1.23 / 1.37 |
| `pmrem.fromCubemap`, 128 / 256 | 2.0 / 2.5 | same |

At low and medium a cloud face costs about as much as the main view's whole cloud pass (the shadow
maps dominate, the face size hardly matters). So do not update a face every frame: one face every
third frame at the low preset is 0.1 to 0.2 ms per frame on average and the cube is 0.3 s behind,
which no reflection will show. PMREM is a 2 ms spike: once per second at most, or on a light change,
as `SkyCube.updateEnv` already does. If scene.environment comes from this cube, do not also add
`SkyLightProbe` (double ambient).

Low tier, static sky: `cube.bake(position, rounds)` renders all six faces `rounds` times with an
exact running mean (alpha 1/(n+1)). 512 px, high preset, 8 rounds: 76 ms here. 1024 px: 132 ms. Then
draw the cube as the backdrop (a full-screen quad that looks the cube up by view direction,
`cubeBackdrop` in sky.js), add our own sun and moon discs, keep only the aerial pass (0.1 ms), and
set `uCsCount = 0` (no cloud shadows) or leave a frozen shadow map. At 1024 the baked sky is hard to
tell from the live one, 512 is visibly softer but fine. Re-bake at chapter changes. A cheaper middle
ground is the amortized baker at one face every 10 frames, which keeps the clouds drifting.

## 10. Temporal upscaling: ghosting findings

Method: `demo.mover(true)` flies a 3 m box with a thin mast across the clouds at 20 m/s, 33 m away
(10 px per frame), `demo.pan(true, 60)` pans at 60 degrees per second (17 px per frame). Each motion
frame is compared with the same view after it has fully converged (time frozen). Percent of sky
pixels that differ by more than 12/255:

| | temporal upscaling on | off |
|---|---|---|
| fast object | 1.06 % | 0.09 % |
| pan 60 deg/s | 0.69 % | 0.09 % |
| pan 180 deg/s | 0.58 % | 0.08 % |

What it looks like (`sheet_ghost_mover_upscale_on_vs_off.png`, `sheet_ghost_pan60_upscale_on_vs_off.png`,
`sheet_ghost_after_cut_frames_1_4_8_16.png`):

- Pans: no trails. Reprojection holds, cloud edges just get grainier for the duration and settle
  within 16 frames.
- Fast foreground objects: cloud is painted over the leading edge for 4 to 12 px (one low resolution
  neighbourhood), and a blocky, softer patch of cloud trails the object for about 9 frames. Thin
  things (the mast) are clean. Visible if you look for it, mild at gull size.
- Cuts: the first frame after a camera cut shows 4x4 blocks, mostly gone by frame 8, clean at 16.
  Warm up 16 frames under the fade on every chapter cut or teleport.

Settings that minimize it, in order of preference:

1. Half resolution without temporal upscaling: `clouds.temporalUpscale = false; clouds.resolutionScale = 0.5`.
   No ghosting at all, slightly softer clouds, and nearly the same cost as upscaling at full
   resolution (medium: 0.99 vs 0.88 ms, high: 2.2 vs 1.7, see section 12). Side by side:
   `sheet_upscale_vs_halfres.png`. This is my recommendation whenever gulls or the camera move fast.
2. Upscaling at `resolutionScale` 1 (the default). Never combine upscaling with a lower resolution
   scale: 0.5 with upscaling shows dither dots on moving edges and saves almost nothing.
3. Upscaling off at full resolution is clean and sharp but costs 2.4 times as much (high: 4.1 ms).

The shadow maps have their own temporal filter (`shadow.temporalPass`), it showed no artifacts on the
ground.

## 11. Things that bit me (gotchas)

- three 0.186: no incompatibilities found. MRT, array and 3D render targets, async readback all work.
- `SunDirectionalLight({ transmittanceTexture })` ignores the option (the constructor destructures
  `irradianceTexture` by mistake). Assign the property.
- `shadow.farScale > 1` is broken (section 8). `shadow.maxFar` only shortens.
- `StarsMaterial` writes depth: set `depthWrite = false` (section 3).
- `CloudsEffect` used outside a composer: `setDepthTexture(tex, BasicDepthPacking)`, with the packing.
- `CloudLayers.set()` patches, `reset()` first. With no layer enabled `maxHeight` keeps its old value.
- `SkyMaterial` always uses `AtmosphereParameters.DEFAULT`. Custom parameters mean mutating the
  default before anything is built.
- Color space and tone mapping: everything is linear radiance in the float buffer. Keep
  `renderer.toneMapping = NoToneMapping`, tone map in the composer as we do. ACES and AgX both work,
  ACES pushes the twilight further into magenta.
- The sun disc is about 39,000 at noon (pre-exposure 1.5) and clamps at the half float limit near 65,500
  on this GPU at golden hour. No Inf or NaN here, but other drivers may write Inf: clamp before bloom
  (or set `skyMaterial.sun = false` and keep our own limb darkened disc).
- Logarithmic depth: the library supports it and reads `renderer.capabilities.logarithmicDepthBuffer`.
  We do not use it and do not need it.
- Camera near and far: 0.05 and 1800 are fine. The sea must reach the far plane; past it the sky
  draws the planet's surface (`groundAlbedo`), and from more than a few meters up the seam is visible
  as a line at the horizon. At turtle height it is sub-pixel.
- The game's `FogExp2` and old dome: above water, aerial perspective plus the clouds' `haze` replace
  the fog. Fogged scene pixels would get haze twice.
- GPU timer queries: with the frame paced at 60 fps the M5 clocks down and the timer reads 2 to 5
  times higher than the work and jumps around (low preset 4.4 ms, medium 1.9, in the same session).
  With the sky cube in the frame it reads 2 to 5 times the wall clock (many small passes: every query
  boundary seems to cost a command buffer flush on ANGLE Metal). The auto quality logic should not
  trust single readings. Also: reading a canvas pixel to sync the GPU does not wait for offscreen
  work submitted after the last canvas draw. `syncGPU()` in sky.js clears a 1x1 target, calls
  `gl.finish()` and reads that back.

## 12. Performance

1440x900, DPR 1, the demo's trivial scene (two planes, a dozen solids, one 2048 shadow map), exposure
pass, ACES, SMAA. Sky type fair at noon unless noted. Two columns: "busy" = timer query median with
8 frames rendered back to back per animation frame so the GPU stays at full clock (repeatable to
0.05 ms, wall clock agrees); "isolated" = the method of `src/core/bench.js` (single frames with a sync
between), the one our tier budgets were measured with. Other agents were using the GPU at the same
time, isolated numbers wander by about 30 percent.

| configuration | busy ms | isolated ms |
|---|---|---|
| scene + exposure + tone + SMAA | 0.21 | 0.3 to 0.4 |
| + aerial perspective, no clouds | 0.30 | 0.3 to 0.45 |
| clouds low | 0.68 | 0.8 to 1.0 |
| clouds medium | 0.88 | 1.0 to 1.1 |
| clouds high | 1.70 | 2.8 to 3.3 |
| clouds ultra | 2.48 | 4.3 to 4.7 |
| high, light shafts off | 1.11 | 1.3 to 1.9 |
| medium, light shafts on | 1.47 | |
| high, 2 cascades / 1 cascade | 1.57 / 1.44 | |
| low / medium / high at resolutionScale 0.5 (upscaling on) | 0.58 / 0.79 / 1.5 | 0.7 / 1.1 / |
| no temporal upscaling, scale 1: low / medium / high | 1.16 / 1.70 / 4.1 | / / 8 |
| no temporal upscaling, scale 0.5: low / medium / high | 0.73 / 0.99 / 2.2 | |
| no temporal upscaling, scale 0.25: low / medium / high | 0.75 / 0.77 / 1.6 | |
| sky types at high: clear / fair / cirrus / broken / towering | 0.94 / 1.69 / 1.64 / 1.33 / 2.44 | towering 4.5 |
| sky types at medium | 0.84 / 0.83 / 1.06 / 0.73 / 1.39 | towering 1.6 to 2.1 |
| sky types at low | 0.5 to 0.8 / 0.67 / 0.8 / 0.7 to 1.0 / 0.83 | towering 1.0 to 1.3 |
| sunset, towering: low / medium / high | 1.10 / 1.47 / 2.49 | 1.6 to 1.9 / 2.4 / 3.9 to 4.4 |
| high, looking up 60 degrees / down 30 | 0.93 / 0.85 | |

Reading it: on top of the aerial pass the clouds cost 0.4 ms (low), 0.6 (medium), 1.4 (high), 2.2
(ultra). The shadow maps are a fixed 3 x 512 x 512 ray march that does not shrink with the screen, so
`resolutionScale` buys little. Light shafts are 0.6 ms of the high preset. Shape detail, turbulence
and haze are each within the noise here. Aerial perspective alone is 0.1 ms.

Relative cost, since this GPU flatters: the game today, same machine and view size, measures 2.7
to 4.6 ms busy (5.0 to 9.9 isolated) on High, 1.9 to 3.5 (3.7 to 5.7) on Medium, 0.9 to 1.8 (1.2 to
2.7) on Low. So clouds add 30 to 80 percent to a High frame at the high preset, 20 to 60 percent to
a Medium frame at medium, and 25 to 90 percent to a Low frame at low.

What each tier can afford (budgets 10 / 6 / 3 ms in the isolated metric):

| tier | clouds | sky cube |
|---|---|---|
| High | `high` preset with `lightShafts = false`: +1.0 to 1.5 ms. Light shafts on (+1 to 2.5 more) only in the hero chapters (sunrise, sunset on the beach), where the rest of the frame is light. Never ultra. | 128 px, clouds low or medium, one face every 2 or 3 frames, PMREM at most once a second |
| Medium | `medium` preset: +0.7 to 2.0 ms (towering and sunset are the top of that range). `shadow.cascadeCount = 2`. Prefer half resolution without upscaling if gulls ghost. | 128 px, clouds low, one face every 4 to 6 frames |
| Low | no live clouds. Baked 512 cube as the backdrop (section 9), aerial pass only (+0.1 ms), no cloud shadows. The low preset would take 0.5 to 1.5 ms of a 3 ms budget. | the bake itself, redone at chapter changes |

## 13. Ephemeris for the two showpieces

Casey Key, 27.1 N 82.5 W, from astronomy-engine (`tools/demos/sky-ephemeris.mjs`). Azimuth is
clockwise from north. Elevations are geometric, which is what the renderer draws (no refraction);
the apparent, refracted value is about 0.6 degrees higher at the horizon. Direction in game axes =
(cos el cos az, sin el, cos el sin az) = (north, up, east). EDT = UTC - 4.

### Hatching morning: Saturday 26 September 2026, the morning of the full moon (100 % lit)

The moon sets due west over the Gulf as the sun comes up due east behind the dunes.

| moment | UTC | EDT | sun az / el | moon az / el | sun dir (x, y, z) | moon dir (x, y, z) |
|---|---|---|---|---|---|---|
| pre-dawn, astronomical twilight, moon 11 degrees over the Gulf | 2026-09-26T10:16:35Z | 06:16:35 | 83.7 / -15.0 | 266.6 / +10.8 | 0.106, -0.259, 0.960 | -0.058, 0.188, -0.980 |
| nautical dawn | 2026-09-26T10:30:08Z | 06:30:08 | 85.3 / -12.0 | 268.2 / +7.9 | 0.080, -0.208, 0.975 | -0.031, 0.138, -0.990 |
| first light (civil dawn) | 2026-09-26T10:57:08Z | 06:57:08 | 88.4 / -6.0 | 271.3 / +2.2 | 0.027, -0.105, 0.994 | 0.023, 0.038, -0.999 |
| end of blue hour, moon on the horizon | 2026-09-26T11:06:08Z | 07:06:08 | 89.5 / -4.0 | 272.3 / +0.2 | 0.009, -0.070, 0.998 | 0.041, 0.004, -0.999 |
| sunrise in the almanac (upper limb, refracted) | 2026-09-26T11:20:22Z | 07:20:22 | 91.1 / -0.8 | 274.0 / -2.8 | -0.019, -0.015, 1.000 | 0.069, -0.049, -0.996 |
| sunrise in the renderer (disc just clear of the horizon) | 2026-09-26T11:25:20Z | 07:25:20 | 91.7 / +0.3 | 274.5 / -3.9 | -0.029, 0.005, 1.000 | 0.079, -0.067, -0.995 |
| golden hour | 2026-09-26T11:51:07Z | 07:51:07 | 94.6 / +6.0 | 277.5 / -9.3 | -0.080, 0.105, 0.991 | 0.129, -0.162, -0.978 |
| golden hour ends | 2026-09-26T12:09:11Z | 08:09:11 | 96.7 / +10.0 | 279.7 / -13.1 | -0.116, 0.174, 0.978 | 0.164, -0.227, -0.960 |

The moon is 8 to 15 degrees up from 05:57 to 06:30 EDT (sun -19 to -12). Sunrise is toward
+z (0.9996), the setting moon toward -z. Confirmed in the demo, frames `final_morn_*.jpg`.

### Nesting evening: Monday 24 July 2051, the day after the full moon (98 % lit)

| moment | UTC | EDT | sun az / el | moon az / el | sun dir (x, y, z) | moon dir (x, y, z) |
|---|---|---|---|---|---|---|
| golden hour | 2051-07-24T23:31:06Z | 19:31:06 | 287.1 / +10.0 | 92.2 / -20.7 | 0.290, 0.174, -0.941 | -0.036, -0.353, 0.935 |
| golden hour, low sun | 2051-07-24T23:50:00Z | 19:50:00 | 289.1 / +6.0 | 94.2 / -16.6 | 0.325, 0.105, -0.940 | -0.069, -0.286, 0.956 |
| sunset in the renderer (disc touching the Gulf horizon) | 2051-07-25T00:17:29Z | 20:17:29 | 292.1 / +0.3 | 97.0 / -10.8 | 0.376, 0.005, -0.927 | -0.119, -0.187, 0.975 |
| sunset in the almanac | 2051-07-25T00:22:50Z | 20:22:50 | 292.7 / -0.8 | 97.5 / -9.6 | 0.386, -0.014, -0.922 | -0.129, -0.167, 0.977 |
| afterglow (pink cirrus) | 2051-07-25T00:33:27Z | 20:33:27 | 293.9 / -3.0 | 98.6 / -7.4 | 0.405, -0.052, -0.913 | -0.149, -0.128, 0.981 |
| dusk (civil) | 2051-07-25T00:48:18Z | 20:48:18 | 295.7 / -6.0 | 100.2 / -4.2 | 0.432, -0.105, -0.896 | -0.176, -0.073, 0.982 |
| moonrise in the almanac | 2051-07-25T01:04:10Z | 21:04:10 | 297.8 / -9.2 | 101.9 / -0.8 | 0.460, -0.159, -0.874 | -0.206, -0.015, 0.979 |
| nautical dusk | 2051-07-25T01:18:44Z | 21:18:44 | 299.7 / -12.0 | 103.5 / +2.2 | 0.485, -0.208, -0.850 | -0.232, 0.039, 0.972 |
| moonrise + 30 min, moon over the dunes | 2051-07-25T01:34:10Z | 21:34:10 | 301.9 / -15.0 | 105.2 / +5.5 | 0.510, -0.258, -0.820 | -0.261, 0.095, 0.961 |
| moonrise + 60 min | 2051-07-25T02:04:10Z | 22:04:10 | 306.5 / -20.5 | 108.7 / +11.7 | 0.557, -0.350, -0.753 | -0.314, 0.203, 0.927 |

Sunset is toward -z (-0.927, with 0.376 of north: the sun sets 22 degrees right of straight out to
sea). The moon rises toward +z (0.96 to 0.98). Frames `final_eve_*.jpg`. The demo's dune crest is
about 3 degrees high from the waterline, so the moon clears it 18 minutes after the almanac time (21:22 EDT).

Alternates from the same search: morning 2026-07-29 (peak hatching; moon 11.1 up at azimuth 238 at
05:41:45 EDT, sunrise 06:52:40 at azimuth 68.5, so everything sits 22 degrees off the east west
line), evening 2051-08-22 (sunset 20:00:34 at azimuth 283.4, moonrise 20:24:28 at azimuth 94.1,
nearly on the east west line, moonrise + 30 at 20:54:28) and 2051-06-24 (sunset 20:27 at 297,
moonrise 20:50 at 110).

## 14. Recommended architecture for the game

What goes: the dome and cube shaders in `sky.js`, `sunTransmittance`, the hand made sun path and
moon direction in `atmosphere.js`, the above water `FogExp2`.

What stays: ScenePass, the water, shafts, ExposurePass, DOF, bloom, tone and grade, SMAA, the sun
shadow map, the underwater branch of `Atmosphere.update` in full.

1. Startup, behind the loading screen: `await generator.update()` (half float), build the four cloud
   textures and the blue noise, then render 16 warm-up frames.
2. A small `SkyClock` module owns the date and produces per frame: sun and moon ECEF and world
   directions, the key light (sun or moon) with its gain, the pre-exposure. It writes `U.uSkySun`,
   `U.uSunDir`, `U.uSunColor` (from `sunLight.color` after `update()`), so the water, caustics and
   shafts keep reading what they read now. `Atmosphere.sun` becomes a `SunDirectionalLight` (it is a
   `DirectionalLight`, `SunShadow` keeps working: it must set the position after `update()`, or use
   the light's `distance`).
3. Scene: the `SkyMaterial` quad, the moon glow quad and the stars on `LAYER.WORLD`, with
   `userData.layerDone = true` so `classifyLayers` leaves them alone (the glow quad is transparent
   and would be moved to the overlay layer). The sky quad and the stars are opaque with a high
   `renderOrder`: they draw after the world and before the transparent overlays, and they are in the
   opaque copy the water refracts.
4. Composer: `ScenePass, EffectPass(clouds, aerial), ShaftsPass, ExposurePass, DOF, final, SMAA`.
   The new pass sits right after ScenePass so that exposure meters the clouds and bloom sees them.
   It reads the composer's depth, which ScenePass already publishes.
5. Sky cube: replace the body of `SkyCube.update` with the amortized baker (section 9) and keep the
   class's interface (`texture`, `maxLod`, `version`, `updateEnv`). The water keeps sampling the same
   cube; it now has clouds in it. Keep the separate underwater light field cube as is.
6. Cloud shadows: add `cloudShadow()` to the shared injection in `shared.js` and to the water's sun
   terms; `updateCloudShadowUniforms()` in `renderPrepare`.
7. Underwater: `skyPass.enabled = false` (the clouds effect then renders nothing at all: no march, no
   shadow maps), hide the sky quads as today, keep the fog and grade. Keep baking the cube at a slow
   rate (Snell's window shows it) and freeze the cloud shadow uniforms or set `uCsCount = 0`. On
   surfacing, the clouds need 16 frames to converge: the splash covers it.
8. Tiers as in section 12. The quality switch needs: `clouds.qualityPreset`, `lightShafts`,
   `shadow.cascadeCount`, cube rate, and on Low the swap to the baked backdrop.
9. Per chapter: a date and a sky type (section 7 and 13), plus the grade. Grade twilight toward blue.

## 15. What did not work, and what is untested

- `shadow.farScale` (library bug, worked around).
- A single 256 shadow cascade for the cube's clouds (dots, too dark at sunset): needs two of 512,
  which makes a cube face as expensive as the main view's clouds.
- Timer queries as a precise cost meter (section 11). The tables use the busy and isolated methods instead.
- A blue "blue hour": the model gives purple, with or without less ozone.
- Not tested: a continuous time lapse across the sun to moon switch; the look on a non-Apple GPU or on
  mobile (half float overflow, MRT limits); real frame times on a Low tier machine; cloud shadows on
  the actual water shader; stars brightness; `SkyLightProbe` against the PMREM path side by side (the
  demo defaults to PMREM, `demo.setIBL('probe')` switches).
- The cube's lower hemisphere is a sunlit ground that ignores cloud shadows, slightly too bright
  under an overcast sky.
- With the moon as key light the scene is exposed like a dim, warm day. Believable night needs the
  grade and a lower exposure ceiling than I used.

## 16. Demo API (`window.demo`)

`ready` (promise), `setDate(iso)`, `setTimelapse(minutesPerSecond)`, `setSky(name)` (fair, cirrus,
broken, towering, clear), `setQuality(preset)`, `setClouds({ resolutionScale, temporalUpscale,
lightShafts, shapeDetail, turbulence, haze, coverage, shadowFar, shadowLambda, enabled, clouds: {...},
shadow: {...} })`, `setCamera({ pos, az, el, fov, near, far })` (az is a compass bearing: 270 looks out
to sea), `pan(on, degPerSec)`, `mover(on)`, `setCube({ on, size, faces, clouds, quality, alpha, raw,
envEvery, lod })`, `showCube(on)`, `bakeCube({ size, rounds, quality })`, `setIBL('pmrem' | 'probe')`,
`setPipeline({ aerial, smaa })`, `setExposure({...})`, `setMeter({...})`, `setMoon({...})`,
`setToneMapping('aces' | 'agx')`, `step(n, dt)`, `settle(frames)`, `grab(type, quality, width)`,
`info()`, `benchBurst()`, `benchIsolated()`, `bench()`, `benchCube()`, `benchAtmosphere('half' | 'full')`,
`benchCloudTextures()`.
