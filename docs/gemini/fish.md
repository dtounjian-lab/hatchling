PARTIAL

# Package: fish

## 1. Scope and Preserved Boundaries
This package upgrades the Gulf of Mexico and Florida reef bony fish visuals, carangiform swimming kinematics, wet guanine scale and translucent fin-membrane shaders, Common Snook (`Centropomus undecimalis`) anatomy and sandbar patrol behavior, and deterministic turtle proximity/bump C-start evasion + regrouping across:
- `src/creatures/fish.js`
- `src/creatures/reef-life.js`
- `src/creatures/sealife.js`
- `tools/blender/sealife.py`
- `tools/blender/sealife_lib/paint.py`
- `tools/blender/sealife_lib/parts.py`
- `tools/blender/sealife_lib/species_small.py`
- `tools/blender/sealife_lib/species_large.py`
- `tools/blender/sealife_lib/species_reef.py`
- `public/assets/models/fish_small.glb`
- `public/assets/models/fish_large.glb`
- `public/assets/models/fish_reef.glb`
- `tools/demos/fish.html`
- `tools/demos/fish.js`

All non-fish marine life assets and behaviors remain untouched:
- `public/assets/models/sharks.glb` and `public/assets/models/mammals.glb` were not modified or re-exported.
- `tools/blender/sealife_lib/species_sharks.py`, `tools/blender/sealife_lib/species_mammals.py`, and all ray and moray builders (`spotted_eagle_ray`, `southern_stingray`, `cownose`, `manta`, `green_moray`) are preserved unchanged.
- All shader extensions in `src/creatures/sealife.js` are gated strictly to bony fish (`sp.mesh.startsWith('fish_') && sp.mode === 0`, `#ifdef SWIM_FISH`), leaving sharks, whales, dolphins, manatees, rays, and morays on their original shader paths.
- All existing module exports and species identifiers (`SPECIES`, `M`, `speciesOf`, `loadSeaKit`, `swimGeometry`, `swimMaterial`, `SwimBatch`, `writeSwimmer`, `swimSolo`, `seabedY`, `FishSchools`, `addSchool`, `populateWreck`, `BRAINS`, `watchTurtles`, `populateReefLife`) are preserved.

## 2. Species and GLB Asset Breakdown
All models are authored in real-world meters (`+Y` up, `+Z` forward in engine after `sealife.js` load transform) and packed into three meshopt-compressed GLBs, each embedding three `2048x2048` WebP atlas textures (`baseColor`, `normal`, and `ORM` occlusion/roughness/metalness):

| GLB File | Compressed Size | Atlas Textures | Bony Fish Species Included (Real-World Length) |
| --- | --- | --- | --- |
| `public/assets/models/fish_small.glb` | 1,519,096 B (1.45 MiB) | `3 x 2048x2048` WebP | `sergeant_major` (0.15 m), `yellowtail_snapper` (0.40 m), `french_grunt` (0.20 m), `blue_tang` (0.25 m), `stoplight_parrotfish` (0.40 m), `queen_angelfish` (0.35 m), `spadefish` (0.40 m), `lookdown` (0.30 m), `pinfish` (0.18 m), `sardine` / `fish_scaled_sardine` (0.12 m), `lanternfish` (0.08 m), plus `_far` LOD meshes (~1/3 triangle count each) |
| `public/assets/models/fish_large.glb` | 1,517,300 B (1.45 MiB) | `3 x 2048x2048` WebP | `barracuda` (1.20 m), `tarpon` (1.80 m), `snook` / `fish_snook` (0.90 m), `goliath_grouper` (2.00 m), `mahi` (1.20 m), plus `_far` LOD meshes (and untouched `green_moray`, `southern_stingray`, `cownose`, `manta`) |
| `public/assets/models/fish_reef.glb` | 1,240,584 B (1.18 MiB) | `3 x 2048x2048` WebP | `hogfish` (0.50 m), `blue_angelfish` (0.40 m), `rock_beauty` (0.25 m), `queen_triggerfish` (0.45 m), `porkfish` (0.28 m), `spotfin_butterflyfish` (0.18 m), `scrawled_cowfish` (0.40 m) (and untouched `spotted_eagle_ray`) |

## 3. Visual and Behavioral Iteration Summary
- **Round 1 (Anatomy, Carangiform Kinematics, Wet Guanine Shader, Snook Patrol, and Evasion)**:
  - Sculpted 3D bony fish cranial relief (`fish_head_disp`: recessed orbital sockets, supraorbital brow ridges, maxillary clefts, preopercular steps), dichotomous branching fin rays (`lepidotrichia`), and imbricated scale height/rim/metallic variation across all 23 bony fish species.
  - Upgraded `SWIM_FISH` vertex kinematics in `src/creatures/sealife.js` with a stiffer anterior skull/operculum, progressive caudal peduncle whip, and speed-modulated pectoral/median fin phase lag.
  - Implemented closed-form figure-8 sandbar patrol (`patrol` route in `fish.js` and `lurkers` brain in `reef-life.js`) for Common Snook, plus immediate radial/tangential C-start spine bend, banking silver flash, and cohesive regrouping whenever a sea turtle approaches closely (even at slow speed) or bumps any fish school or reef-life individual.
- **Round 2 (Critical Render Inspection Polish and Bit-Exact Time-Seek Determinism)**:
  - Refined `fish_snook` lower mandible and snout lofting in `species_large.py` to remove an upper-lip pinch, blended caudal peduncle scales smoothly onto the tail base, and extended the jet-black lateral line unbroken through the middle caudal rays to the fork margin.
  - Refined `fish_tarpon` upturned bulldog lower jaw and slender trailing dorsal filament, and balanced `fish_lookdown` dorsal crown countershading and metallic reflectance in `species_small.py`.
  - Added `fwidth` Nyquist anti-aliasing to close-up scale micro-facets in `FRAG_NORMAL` (eliminating mid-range pinpoint Moire dot aliasing), tightened the `mist` near-lens discard radius on bony fish (`0.72` vs `2.6`) so foreground hero snook dorsal fins render solid and crisp without screen-door stippling, masked directional silver turn/evasion flashes (`vLook.w`) by surface luminance and `vMark < 0.75` so black pupils, gill clefts, bars, and lateral lines never wash out flat white, and added water-scattered fin membrane translucency + prefiltered underwater PMREM environment reflections in `tools/demos/fish.js`.
  - Added `FishSchools.resetState()` + `syncBatches()` and `resetWatchedTurtles()` so `window.demo.setTime(t)` matches incremental stepping `setTime(0); step(1/30, k)` bit-for-bit.

## 4. Measured Quality Tiers (High vs Low)
Measured at `1280x800` via `tools/demos/fish.html` across Day, Sunset, and Moonlight lighting presets (`window.demo.stats()`):

| Quality Tier | World Scale | Active / Drawn Fish | Active Schools | Draw Calls | Triangles | Geometries | Textures | Tier Differences |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **High** | `2.1` u/m | 291 / 291 | 19 | 45 | 282,082 | 51 | 22 | Full school counts + reef accent species, near/far mesh LOD (`NEAR_LENGTHS = 26`), `normalMap` + `aoMap` enabled, Nyquist-clamped close-up scale micro-facets, full caustic sampling, higher seabed/outcrop detail |
| **High** | `6.8` u/m | 291 / 291 | 19 | 31 | 275,306 | 56 | 22 | World-unit scaling (`6.8` u/m) applied uniformly to body lengths, patrol radii, cruise speeds, threat/bump radii, and fog extinction |
| **Low** | `2.1` u/m | 135 / 135 | 15 | 42 | 134,112 | 49 | 19 | `> 2.1x` triangle reduction; reduced school counts, `normalMap` and `aoMap` disabled, `SWIM_FISH_LOW` shader path skips per-pixel scale micro-facets, fast caustic mode, lower stage mesh subdivision |

## 5. Verification Environment Note (No Physical GPU / SwiftShader)
All browser rendering, `window.demo.stats()` telemetry, determinism checks, and Day/Sunset/Moonlight screenshot captures were executed on a 4-vCPU Ubuntu 24.04 VM **without a physical GPU**, using headless Google Chrome with ANGLE SwiftShader CPU WebGL2 software rasterization (`--use-gl=angle --use-angle=swiftshader`). Because SwiftShader runs fragment and vertex shaders on CPU threads, hardware GPU frame-rate (FPS) figures are not meaningful in this environment and are intentionally omitted. Correctness and budget compliance are verified via deterministic state parity, zero console/page/build errors, draw-call bounds (`31-45` calls), and `> 2.1x` High-to-Low triangle scaling.

## 6. Determinism, Memory Discipline, and Scale Invariance
- **Zero Non-Deterministic Calls**: `src/creatures/fish.js`, `src/creatures/reef-life.js`, and `src/creatures/sealife.js` contain zero calls to `Math.random()`, `Date.now()`, or `performance.now()`. All pseudo-random variation uses `mulberry32(seed)` at spawn time and pure integer hash functions (`detHash(cycle, salt)`) during simulation.
- **Zero Per-Frame Heap Allocations**: `FishSchools.update(dt, time, camPos, threats)` uses pre-allocated `Float32Array` strided fish tables (`STRIDE = 29`), pre-allocated spatial hash arrays (`_head`, `_next`, `_cx`, `_cy`, `_cz`), pre-allocated threat pools (`_threatPool`, `seen`), and reusable scratch `THREE.Vector3` / `Matrix4` / `Frustum` / `Sphere` instances.
- **No Scene Lights in `src/`**: Zero `THREE.Light` instances are created or mutated inside `src/creatures/`. Scene lights and global water/atmosphere uniforms (`U.uDay`, `U.uSunDir`, `U.uSunColor`, `U.uMoonK`, `U.uWarm`, `U.uTime`) are driven by the game or by `tools/demos/fish.js`.
- **Dual Scale Support (`2.1` and `6.8` u/m)**: `FishSchools.setScale(unitsPerMeter)` and `game.worldScale` scale fish sizes, cruise/burst speeds, patrol loops, seabed clearances, and turtle proximity/bump radii cleanly across both `2.1` (default `sealife.js` `M`) and `6.8` world units per meter.

## 7. Sources and Licenses
- All 3D fish meshes, UV layouts, vertex-color deformation weights (`COLOR_0`), and `2048x2048` baseColor/normal/ORM texture atlases are **100% original procedural works** generated in-repo by `tools/blender/sealife.py` and `tools/blender/sealife_lib/*.py` (Python + NumPy + Blender 4.0.2), compressed with `@gltf-transform/cli@4.5.1` (`meshopt` + `WebP`). No third-party external models or textures were downloaded or bundled.

## 8. Rebuild and Verification Commands
```bash
# 1. Rebuild and compress all three bony fish GLB atlases (fish_small.glb, fish_large.glb, fish_reef.glb)
blender -b --python tools/blender/sealife.py -- --groups A,B,E --export

# 2. Optional fast portrait check render for Common Snook (CPU Cycles, ~10s)
blender -b --python tools/blender/sealife.py -- --groups B --only fish_snook --render portrait --views side,whole --tex 1024 --res 720x480 --samples 16 --tag check

# 3. Verify production bundle build (must pass with 0 errors)
npm run build

# 4. Run headless WebGL2 showcase capture across High/Low tiers and Day/Sunset/Moonlight on dedicated port 5181
node /home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/e1e2ebd2-0f6c-41ea-bbd4-668707e197e3/scratch/capture_demo.mjs --port 5181 --pkg fish --out .shots/fish
```

## 9. Known Weaknesses and Tradeoffs
- **Opaque Double-Sided Fin Geometry**: Fin strips render in the opaque instanced pass (`side: THREE.DoubleSide`, no alpha blending) so dense schools of 300-500 overlapping fish never suffer transparent depth-sorting pop or extra overdraw passes; membrane translucency is approximated via dichotomous ray relief, water-tinted diffuse scatter, and directional backlit transmission in `FRAG_EMISSIVE`.
- **Incremental Flocking Physics vs Arbitrary Time Jumps**: Because neighbor separation/alignment/cohesion and turtle bump responses are stateful second-order steering dynamics, jumping `time` discontinuously in the main game snaps route anchors and school formations immediately (`jumped` branch in `_moveAnchor`), while `window.demo.setTime(t)` deterministically replays from `t = 0` at canonical `1/30 s` ticks for exact frame-for-frame verification parity.
