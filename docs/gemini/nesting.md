READY

# Package 5: `nesting` (`src/world/nestKit.js`)

Base commit: `1cd7897` (`origin/next`)
Branch: `gemini/nesting`

## 1. Delivered Files

- `src/world/nestKit.js`: Exports `NestKit` (named and default export). Procedural flask-shaped damp sand egg chamber with true 3D depth via a GLSL3 depth-window aperture, sculpted damp excavated sand berm, rising cover-fill sand mound, instanced `160`-egg clutch of leathery slightly dimpled white sea turtle eggs with drop and impact-dent animation, and instanced ballistic rear-flipper sand-throw clump arcs.
- `tools/demos/nesting.html`: Standalone WebGL2 verification demo supporting Day, Sunset, and Moonlight lighting, High and Low tiers, `scale = 2.1` and `6.8`, interactive sliders for `dig` (`0..1`), `eggs` (`0..160`), and `cover` (`0..1`), buttons for `layEgg`, `throwSand(-1|+1)`, and `clear`, plus `window.demo` automation hooks.
- `docs/gemini/nesting.md`: Package architecture, API contract, metrics, verification steps, and known limitations.

## 2. Exact API Contract

```js
import NestKit, { NestKit as NamedNestKit } from './world/nestKit.js';

const kit = new NestKit(scene, { scale: 2.1, eggRadius: 0.10, seed: 5021 }); // also works at scale: 6.8
await kit.load('high'); // 'low' or 'high'
kit.place({ pos: { x: 0, y: 0, z: 0 }, yaw: 0, eggRadius: 0.10 });
kit.setDig(1.0);          // 0..1 deepens chamber and raises damp excavated sand berm
kit.layEgg(0);            // triggers deterministic drop + soft leathery impact dent for egg i (0..159)
kit.setCount(110);        // 0..160 settled eggs inside chamber
kit.setCover(0.5);        // 0..1 cascades damp sand over clutch and mounds over rim
kit.throwSand(-1, 0.9);   // side (-1 left, +1 right), strength (0..1)
kit.update(dt, time, camera);
kit.clear();
kit.dispose();
```

### Contract Guarantees
- `this.object` is a `THREE.Group` added to `scene` when provided and removed on `dispose()`.
- Pure deterministic motion: egg packing, drop trajectories, impact dents, and sand-throw arcs are closed-form functions of `(seed, trigger timestamps, time)`. Zero `Math.random()` or `Date.now()` calls.
- Zero per-frame heap allocations in `update(dt, time, camera)`.
- Zero `THREE.Light` objects created, added, or mutated. Lit materials use `std()` / `phys()` from `../core/shared.js`.
- Supports up to `160` eggs packed cleanly inside the flask chamber across both `scale = 2.1` and `scale = 6.8`.

## 3. Geometry, Draw Call, and Texture Budgets (High vs Low)

| Metric | High Tier | Low Tier |
| --- | ---: | ---: |
| Instanced leathery eggs capacity | `160` (`14x11` dimpled sphere) | `160` (`9x7` dimpled sphere) |
| Instanced thrown sand clumps | `180` (`6` concurrent throw slots) | `72` (`6` concurrent throw slots) |
| Module draw calls (`NestKit` only) | `6` (aperture, chamber, berm, cover, eggs, clumps) | `6` (shadow casting disabled) |
| Demo scene total draw calls / triangles | `8` calls / `97,138` tris | `6` calls / `20,304` tris |
| Procedural CanvasTextures | `2 x 256x256` sand albedo/normal + `1 x 128x128` egg | Same |

## 4. Sources and Licenses

- 100% original procedural geometry, GLSL3 depth-window shader, and HTML5 Canvas textures generated in `src/world/nestKit.js`.
- Zero external 3D models, textures, or third-party assets.

## 5. How to Test

```bash
npm run build
npx vite --port 5185
# Open http://127.0.0.1:5185/tools/demos/nesting.html
```
- Test Day, Sunset, and Moonlight lighting, High and Low tiers, and `scale = 2.1` / `6.8`.
- Scrub `Dig` (`0..1`), `Eggs` (`0..160`), and `Cover` (`0..1`), and click `Lay Egg` and `Throw Left` / `Throw Right`.

## 6. Honest Known Weaknesses

- The depth-window aperture uses a circular GLSL3 `gl_FragDepth = 0.99999` pass with `depthFunc: THREE.AlwaysDepth` at `renderOrder = 1` so it works over any unmodified beach terrain at `renderOrder = 0`. During intermediate `dig` (`~0.35`) or `cover` (`~0.55`) states, a narrow crescent of the flat terrain can show at the irregular inner lip where the sculpted berm meets the circular aperture.
- Any actor mesh positioned directly above the open chamber mouth at `renderOrder = 0` should be rendered at `renderOrder >= 2` (or above the aperture plane) so the aperture pass does not clear its depth.

## 7. Status

- **What Is Done**: Implemented `src/world/nestKit.js`, `tools/demos/nesting.html`, and verified across 2 visual inspection rounds + GLSL3 depth-window verification on 1024px contact sheets across Day/Sunset/Moonlight, High/Low, `scale = 2.1` and `6.8`, empty chamber, dropping eggs, 160-egg clutch, rear-flipper sand throws, and covering mound. Verified `npm run build` passes, `0` console/page errors, `0` deterministic max diff, and `0` lights in `this.object`.
- **What Is Left**: None. Package is `READY` for integration.
- **Exact Next Step**: Ready for integration into `next` by Claude.
