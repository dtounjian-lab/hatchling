READY

# Package 4: `net` (`src/world/ghostnet.js`)

Base commit: `1cd7897` (`origin/next`)
Branch: `gemini/net`

## 1. Delivered Files

- `src/world/ghostnet.js`: Exports `GhostNet` (named and default export). Procedural 3D derelict fishing net with braided polypropylene diamond lattice, thicker headline/lead-line and selvedge ropes, instanced 3D knotted intersections, instanced weathered cork/foam floats, oxidized lead sinkers, tangled sargassum algae clumps, and frayed loose rope tails.
- `tools/demos/net.html`: Standalone WebGL2 demo harness with Attached (around a proxy sea turtle) and Drifting modes, Day / Sunset / Moonlight lighting presets, High / Low tiers, `scale = 2.1` and `6.8`, interactive `progress` and `struggle` sliders, and `window.demo` automation hooks.
- `docs/gemini/net.md`: Package architecture, API contract, metrics, verification steps, and known limitations.

## 2. Exact API Contract

```js
import GhostNet, { GhostNet as NamedGhostNet } from './world/ghostnet.js';

const net = new GhostNet(scene, { scale: 2.1, seed: 2026 }); // also works at scale: 6.8
await net.load('high'); // 'low' or 'high'
net.placeDrifting({ x: 0, y: -1.0, z: 0 }, 0.25);
net.attach(turtleObject, { length: 2.2, width: 1.8, height: 0.9 }); // world units
net.setProgress(0.45); // 0..1 strand-by-strand tearing and outward curl
net.setStruggle(0.8);  // 0..1 taut cinching, tremor, float jerks, algae whip
net.update(dt, time, camera);
net.release();
net.dispose();
```

### Contract Guarantees
- `this.object` is a `THREE.Group` added to `scene` when provided and removed on `dispose()`.
- Pure closed-form determinism: all vertex deformation, billowing, tearing, and instanced transforms depend only on `(seed, mode, progress, struggle, time)`. Zero `Math.random()` or `Date.now()` calls.
- Zero per-frame heap allocations in `update(dt, time, camera)`: all scratch vectors, quaternions, eulers, matrices, and typed arrays are pre-allocated.
- Zero `THREE.Light` objects created, added, or mutated. All materials use `std()` from `../core/shared.js` for shared lighting, fog, caustics, and water clipping.
- Scales cleanly at both `opts.scale = 2.1` and `opts.scale = 6.8`.

## 3. Geometry, Draw Call, and Texture Budgets (High vs Low)

| Metric | High Tier | Low Tier |
| --- | ---: | ---: |
| Net lattice cells | `12 x 8` (`232` 3D 4-sided strands) | `8 x 6` (`124` 3D 3-sided strands) |
| Instanced 3D knots | `117` | `63` |
| Instanced weathered floats | `11` | `7` |
| Instanced lead sinkers | `9` | `5` |
| Instanced sargassum algae clumps | `34` | `16` |
| Instanced frayed rope tails | `12` | `6` |
| Module draw calls (`GhostNet` only) | `6` (1 dynamic strand mesh + 5 instanced meshes) | `6` (shadow casting disabled) |
| Demo scene total draw calls / triangles | `17` calls / `39,906` tris (with shadow pass) | `7` calls / `5,374` tris |
| Procedural CanvasTextures | `4 x 256x256` (rope albedo, rope normal, float albedo, algae cutout) | `4 x 256x256` |

## 4. Sources and Licenses

- 100% original procedural geometry and `256x256` HTML5 Canvas textures generated in `src/world/ghostnet.js`.
- Zero external 3D models, textures, or third-party assets.

## 5. How to Test

```bash
npm run build
npx vite --port 5184
# Open http://127.0.0.1:5184/tools/demos/net.html
```
- Toggle Attached vs Drifting, Day / Sunset / Moonlight, High / Low, and Scale `2.1` / `6.8`.
- Drag `Progress` from `0` to `1` to verify strand-by-strand tearing and outward peeling.
- Drag `Struggle` from `0` to `1` to verify cinching tension, float jerks, and algae motion.

## 6. Honest Known Weaknesses

- In `attach(turtleObject, dims)`, net wrapping conforms to an analytic carapace dome plus front/rear flipper shoulder envelopes derived from `{ length, width, height }` rather than reading per-bone skinned flipper geometry from the turtle rig.
- When `progress` reaches `1.0`, torn strands peel outward to the flanks of the turtle until `release()` is called rather than simulating full cloth-physics falloff.

## 7. Status

- **What Is Done**: Implemented `src/world/ghostnet.js`, `tools/demos/net.html`, and completed 2 visual inspection rounds on 1024px contact sheets across Day/Sunset/Moonlight, High/Low, `scale = 2.1` and `6.8`, Drifting and Attached (`progress = 0, 0.35, 0.7, 1.0`). Verified `npm run build` passes, `0` console/page errors, `0` deterministic max diff, and `0` lights in `this.object`.
- **What Is Left**: None. Package is `READY` for integration.
- **Exact Next Step**: Ready for integration into `next` by Claude.
