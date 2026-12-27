READY

# Package 8: `pickups` (`src/world/pickupFx.js`)

Base commit: `1cd7897` (`origin/next`)
Branch: `gemini/pickups`

## 1. Delivered Files

- `src/world/pickupFx.js`: Exports `PickupFx` (named and default export). Pre-allocated `8`-slot concurrent pickup effect system (supports `>= 4` simultaneous pickups with zero per-frame allocations) with distinct rising, turning, and light-catching choreography for `'shell'` (using `shoreKit()` from `src/world/shells.js`), `'tooth'` (using `toothGeometry`, `toothMaterial`, `toothTint` from `src/album/tooth.js`), and `'glass'` (procedural ocean-tumbled frosted sea-glass geometry + translucent `phys()`/`std()` materials), plus instanced shedding sand grains, glistening water droplets, and compact world-space specular glint motes (zero screen-covering flashes).
- `tools/demos/pickups.html`: Standalone WebGL2 verification demo showcasing `'shell'`, `'tooth'`, `'glass'`, and a 4-at-once burst across Day, Sunset, and Moonlight, High and Low tiers, and `scale = 6.8` / `2.1`, exposing `window.demo`.
- `docs/gemini/pickups.md`: Package architecture, API contract, metrics, verification steps, and known limitations.

## 2. Exact API Contract

```js
import PickupFx, { PickupFx as NamedPickupFx } from './world/pickupFx.js';

const fx = new PickupFx(scene, { scale: 6.8, seed: 8041 }); // also works at scale: 2.1
await fx.load('high'); // 'low' or 'high'
fx.play({ kind: 'shell', id: 'junonia', pos: { x: 0, y: 0, z: 0 }, rare: true, t0: 1.0, seed: 101 });
fx.play({ kind: 'tooth', id: 'megalodon', pos: { x: 1, y: 0, z: 0 }, rare: true, t0: 1.05, seed: 202 });
fx.play({ kind: 'glass', id: 'cobalt', pos: { x: 2, y: 0, z: 0 }, rare: false, t0: 1.1, seed: 303 });
fx.update(dt, time, camera);
fx.dispose();
```

### Contract Guarantees
- `this.object` is a `THREE.Group` added to `scene` when provided and removed on `dispose()`.
- Supports up to `8` concurrent active pickup slots (`>= 4` required).
- Pure closed-form determinism: trajectories, rotations, sand grains, water droplets, and specular glint motes depend strictly on `(seed, slotParams, time)`. Zero `Math.random()` or `Date.now()` calls.
- Zero per-frame heap allocations in `update(dt, time, camera)` and `play()`.
- Zero `THREE.Light` objects created, added, or mutated. Zero screen-covering flashes.
- Works cleanly at both `scale = 6.8` and `scale = 2.1`.

## 3. Geometry, Draw Call, and Texture Budgets (High vs Low)

| Metric | High Tier | Low Tier |
| --- | ---: | ---: |
| Concurrent pickup slots | `8` | `8` |
| Instanced sand grains / water droplets / glint motes | `160` / `128` / `80` | `72` / `56` / `40` |
| Demo scene total draw calls / triangles (4 active finds) | `12` calls / `19,356` tris | `9` calls / `6,121` tris |
| Procedural CanvasTextures | `1 x 64x64` specular glint | `1 x 64x64` specular glint |

## 4. Sources and Licenses

- Seashell meshes and materials are reused directly from the repository's existing `shoreKit()` (`src/world/shells.js`, `public/assets/models/shore_shells.glb`).
- Shark tooth meshes and materials are reused directly from `src/album/tooth.js`.
- Sea-glass geometry, particle systems, and `64x64` specular glint texture are 100% original procedural outputs in `src/world/pickupFx.js`. Zero external assets added.

## 5. How to Test

```bash
npm run build
npx vite --port 5188
# Open http://127.0.0.1:5188/tools/demos/pickups.html
```
- Test Day, Sunset, and Moonlight lighting, High and Low tiers, and `scale = 6.8` / `2.1`.
- Click `Shell`, `Tooth`, `Sea Glass`, and `4x Burst (Rare)` to verify each distinct effect and concurrent playback.

## 6. Honest Known Weaknesses

- The `tooth` material uses a single shared `toothMaterial()` instance across concurrent tooth slots rather than cloning per-slot tinted materials (keeping draw calls and memory minimal), so individual tooth hue variation comes from tooth species geometry and scene lighting.
- The `glass` translucent glow relies on `MeshPhysicalMaterial` clearcoat/emissive/translucency approximation rather than true screen-space refraction.

## 7. Status

- **What Is Done**: Implemented `src/world/pickupFx.js`, `tools/demos/pickups.html`, and completed 2 visual inspection rounds on 1024px contact sheets across Day/Sunset/Moonlight, High/Low, `scale = 6.8` / `2.1`, liftoff and apex frames with 4 concurrent rare and ordinary finds. Verified `npm run build` passes, `0` console/page errors, `0` deterministic max diff, `4` concurrent visible at apex, `0` visible after end, and `0` lights in `this.object`.
- **What Is Left**: None. Package is `READY` for integration.
- **Exact Next Step**: Ready for integration into `next` by Claude.
