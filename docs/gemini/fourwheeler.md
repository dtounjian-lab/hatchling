PARTIAL

# Package 2: `fourwheeler` (`src/world/fourwheeler.js`)

Base commit: `1cd7897` (`origin/next`)
Branch: `gemini/fourwheeler`
Dedicated demo port: `5182`

## 1. Deliverables & File Inventory

1. `src/world/fourwheeler.js` - Runtime `FourWheeler` module with 4-wheel `beachY` terrain contact, independent suspension pitch/roll/bounce, Ackermann + loose-sand slip steering, closed-form C2 quintic avoidance `swerve()`, 2-bone analytic rider arm IK locked to steered handlebars, optional rear passenger (versus strapped marine cooler when solo), zero-`THREE.Light` headlight/taillight emissive & volumetric/sand-sheen surfaces, and closed-form ballistic `THREE.InstancedMesh` sand spray.
2. `tools/blender/fourwheeler.py` - Procedural Blender 4.0 builder, `2048x2048` + `256x256` PBR texture painter, Cycles multi-angle check renderer, and `@gltf-transform/cli@4.5.1` WebP + `EXT_meshopt_compression` exporter.
3. `public/assets/models/fourwheeler.glb` - `1314.5 KB` (`1.28 MB`) compressed GLB containing full High (`<part>`) and Low (`<part>_low`) articulated mesh sets in real-world meters (`+Y` up, `+Z` forward).
   - Template mesh triangles: High `22,732` tris | Low `6,108` tris (`73.1%` reduction, exceeding the `>= 55%` requirement).
   - Full 4-wheel vehicle triangles (including 4 wheel instances): High `29,308` tris | Low `7,548` tris (`74.2%` reduction).
4. `tools/demos/fourwheeler.html` and `tools/demos/fourwheeler.js` - Standalone Casey Key beach strip demo (`beachY`, `GLSL_SWASH` wet foreshore sheen & foam, live `2048x512` pressed V-lug tire track preview stamped from `state.wheels[0..3]`, `swerve()` trigger, passenger toggle, scale `6.8` / `2.1` toggle, Low / High tier toggle, `1: Day` / `2: Sunset` / `3: Moonlight`, and full `window.demo` automation contract).
5. `docs/gemini/fourwheeler.md` - Package handoff documentation (line 1 kept as `PARTIAL` pending independent Verifier pass).

## 2. Public API & State Contract (`src/world/fourwheeler.js`)

- `export class FourWheeler` and `export default FourWheeler`
- `constructor(scene, opts = {})`
  - `this.scale = opts.scale ?? 6.8` (world units per real meter; verified at `6.8`, `2.1`, and arbitrary positive scales via `setScale(s)` or `opts.scale`).
  - `this.object = new THREE.Group()` added to `scene` when provided (initially hidden until `start()`).
  - Pre-allocates `this.state`:
    - `active` (`boolean`)
    - `pos` (`THREE.Vector3`, world units)
    - `dir` (`THREE.Vector3`, unit horizontal travel direction)
    - `speed` (`number`, world units/sec)
    - `hitRadius` (`1.12 * scale`, world units)
    - `wheels` (`Array(4)` for `[FL, FR, RL, RR]`, each `{ x, z, width, onGround }` in world units, derived from `1.28 m * scale` wheelbase, `0.94 m * scale` track width, and `0.242 m * scale` balloon tire width).
- `async load(tier = 'high')`
  - Accepts `'high'`, `'low'`, `'medium'`, or `{ id: 'low' | 'medium' | 'high' }`.
  - Loads `fourwheeler.glb` via `Assets.model('fourwheeler')`, builds either High or Low articulated hierarchy, patches materials via `patchMaterial` from `../core/shared.js` (with triplanar micro-detail and rim lighting on High, leaner shader path and merged static suspension on Low), pre-creates volumetric halogen cones + ground-conforming sand-sheen mesh, and pre-creates `THREE.InstancedMesh` sand spray (`168` instances on High, `48` on Low).
- `start({ seed = 1, t0 = 0, from, to, speed, passenger, loop = false } = {})`
  - Accepts `{ x, z }`, `{ x, y, z }`, `THREE.Vector3`, or `[x, z]` endpoints in world units.
  - Defaults `speed` to `~5.2 * scale` world units/sec when omitted.
  - Deterministically via `mulberry32(seed)` selects rear passenger (~40% probability when `passenger === undefined`, toggling `passengerGroup` vs strapped rear `coolerMesh`) and derives smooth human micro-wander & throttle variation tapered cleanly at path endpoints.
- `swerve({ t, side = 1, amount = 1 } = {})`
  - Pure closed-form C2 quintic S-curve lateral avoidance maneuver (`side = -1` driver-left, `side = +1` driver-right, peak lateral offset `~1.85 * amount * scale`): front wheels steer sharply into the avoidance path and counter-steer on recovery, chassis rolls outward under centrifugal load, rider leans into the turn while 2-bone IK keeps both hands gripping the turning bars, tail lamp flares slightly on initial speed scrub, and outside tires throw a heavier rooster-tail burst of sand spray.
- `stop()`
  - Marks `state.active = false`, `state.speed = 0`, clears `onGround`, and hides `this.object`.
- `update(dt, time, camera)`
  - 100% pure closed-form function of `(seed, startOpts, swerveOpts, time)` for bit-exact late-join co-op determinism (verified via automated snapshot equality across position, heading, wheel states, chassis rotation, and instanced sand-spray matrices).
  - Zero heap allocations per frame (all vectors, quaternions, matrices, and path scratch structs pre-allocated at module/constructor scope).
  - Zero `Math.random()`, `Date.now()`, `performance.now()`, and zero `THREE.Light` instances.
- `dispose()`
  - Stops active run, disposes cloned materials and procedural beam/pool/spray geometries & materials, and detaches `this.object`.

## 3. Three Visual Improvement Rounds & Reference Credits

- **Reference Generation Credit**: Coastal beach-patrol utility ATV turnaround and suspension/tire detail reference sheet generated with **Nano Banana** (`generate_image`), stored outside git in `/home/antigravity/.gemini/jetski/brain/05ceb1312ac5830a2e4bd7005cdfb64d/scratch/fourwheeler_patrol_ref.jpg` (never committed to repository).
- **Round 1 (`098f288`)**: Built initial procedural Blender 4.0 ATV, sculpted V-lug tires, double A-arms & helical yellow coil springs, front brush guard, tubular racks, removable cooler, rider & passenger, `src/world/fourwheeler.js` suspension/IK/spray/headlight runtime, and Casey Key demo harness. Inspected 5 Cycles renders and 6 WebGL2 renders (`high/low` x `day/sunset/moonlight`).
- **Round 2 (`05c518c`)**: Addressed visual critique from Round 1 renders: raised front cowling brow and relocated brush-guard uprights to frame unobstructed round recessed parabolic headlights; replaced rider/passenger knee notch with continuous parallel-transport anatomical leg-to-knee-to-calf lofts and lugged trail boots; replaced blocky nape hair box with form-fitting occipital hair shell; added hemispherical deltoid shoulder caps; matched tire-bead and rim polygon segmentation to remove Low-tier rim sawtooth; replaced blocky `floor()` headlight pool noise with smooth continuous sand-ripple sheen; refined fine quartz sand-spray plumes and `2048x512` pressed V-lug tire tracks.
- **Round 3 (final commit)**: Eliminated subtle grille-box clipping behind the upper corner of the convex halogen lenses so both headlights render as crisp full circles; recessed inner steel rim barrel radius (`0.124 m < 0.134 m` tire bead) to eliminate close-up rim-lip triangle overlap; trimmed temple hairline cleanly behind ears with slimmer wraparound sunglasses stems; added weathered lower-fender quartz sand splatter, molded panel crease, high-contrast sand-packed V-lug grooves, and coastal patrol windbreaker reflective yoke piping; anchored passenger torso roll (`0.15x`) so both passenger hands remain planted on the rear side grab rails even during peak `swerve()` lateral G.

## 4. Verification Summary

- `npm ci` and `npm run build`: PASS (`0` errors).
- `node capture_demo.mjs --port 5182 --pkg fourwheeler`: PASS across all 6 modes (`high/low` x `day/sunset/moonlight`) plus `passenger=1&scale=2.1&cam=rear` and co-op late-join determinism check (`0` console errors, `0` page errors).
- Hard-rule grep checks: `0` em/en dashes, `0` `Math.random` / `Date.now` / `performance.now`, `0` `THREE.Light` instances in `src/world/fourwheeler.js`.


## 5. Triangle, Draw Call, and Texture Budgets (Low vs High)

**Hardware Note**: This cloud build machine has no physical graphics card; all WebGL2 checks ran on headless Chrome using SwiftShader software rendering (`ANGLE Vulkan SwiftShader`), so no frame rate is claimed. Performance will be measured on real GPU hardware by Claude.

| Metric | High Tier (`load('high')`) | Low Tier (`load('low')`) |
| --- | --- | --- |
| Full 4-wheel ATV + rider + passenger triangles | `29,308` tris (`22,732` unique template tris) | `7,548` tris (`6,108` unique template tris, `74.2%` reduction) |
| Materials in `fourwheeler.glb` | `2` (`fourwheeler_main`, `fourwheeler_lights`) | `2` (`fourwheeler_main`, `fourwheeler_lights`, leaner shader without micro-detail/normal/AO lookups on Low if simplified) |
| Instanced sand spray capacity | `168` instances (`1` `InstancedMesh` draw call) | `48` instances (`1` `InstancedMesh` draw call) |
| Headlight glow / ground sheen meshes | `2` additive emissive meshes (`0` `THREE.Light`s) | `2` lightweight additive emissive meshes (`0` `THREE.Light`s) |
| Main PBR atlas (`color`, `normal`, `orm` WebP) | `2048x2048` (`273 KB` + `290 KB` + `360 KB` compressed) | Shared compressed WebP in `fourwheeler.glb` (`1,314.5 KB` total GLB) |
| Lights PBR atlas (`color`, `normal`, `orm` WebP) | `256x256` (`2.9 KB` + `3.4 KB` + `0.3 KB` compressed) | `256x256` |

## 6. Sources and Licenses

- **3D Geometry and PBR Texture Atlases (`public/assets/models/fourwheeler.glb`)**: 100% original procedural geometry and procedural Python/NumPy PBR texture synthesis produced by `tools/blender/fourwheeler.py` for Hatchling. Contains zero third-party meshes, zero scanned assets, zero real human likenesses, and zero brand logos or trademarks.
- **Visual Reference Sheet**: Generated with Nano Banana (Gemini `generate_image`) during visual comparison rounds and kept strictly in scratch storage outside the repository (never shipped or committed).

## 7. How to Rebuild and Capture Pictures

```bash
# 1. Rebuild fourwheeler.glb (High + Low meshes, Cycles check sheets in tools/blender/out/fourwheeler/, meshopt + WebP compression)
blender -b --python tools/blender/fourwheeler.py

# 2. Verify production bundle
npm ci
npm run build

# 3. Preview standalone demo interactively (Day / Sunset / Moonlight, High / Low, scale 6.8 / 2.1, Swerve, Passenger)
npx vite --port 5182 --strictPort
# Open http://localhost:5182/tools/demos/fourwheeler.html
```

## 8. Known Weaknesses

- **Articulated rigid hierarchy vs full skeletal cloth skinning**: Rider and passenger use seamlessly overlapped anatomical limb/joint segments and 2-bone analytic arm IK locked to the turning handlebars rather than a full multi-weight vertex-skinned cloth mesh, so extreme close-ups of the rider's shoulders during maximum swerve lean can show minor rigid-joint crease transitions.
- **Shared 2048 atlas on Low tier**: To ship a single self-contained `1.28 MB` GLB without doubling network requests, Low tier shares the embedded WebP atlas from `fourwheeler.glb` while cutting active triangles by `74.2%` and sand-spray instances by `71.4%`. If VRAM on ultra-low mobile devices requires it, `fourwheeler.glb` can be split or downscaled to `1024x1024` via `tools/blender/fourwheeler.py`.
- **Additive sand-sheen headlight pool**: Because adding real `SpotLight`s is forbidden, the night/sunset ground beam uses a terrain-conforming (`beachY`) additive light-pool mesh; on sharply terraced obstacles taller than `beachY` (such as large driftwood logs), the pool follows the underlying sand surface rather than casting shadow occlusion.
