READY

# Package 6: `volunteer` (`src/creatures/volunteer.js`)

Base commit: `1cd7897` (`origin/next`)
Branch: `gemini/volunteer`

## 1. Delivered Files

- `src/creatures/volunteer.js`: Exports `Volunteer` (named and default export). Procedural articulated sea turtle nest volunteer (~`1.68 m` tall in real meters, `+Y` up, `+Z` forward): blonde hair with articulated 2-segment ponytail and temple framing locks, coastal baseball cap, sea-teal volunteer shirt with plain sea-turtle silhouette emblem (zero logos/brands/text), khaki field shorts, coastal sandals, sculpted face with `512x512` painted skin/eyes/lips texture, articulated hands with thumb and fingers, and pre-built field props (wooden clipboard + paper + pen, compact field camera, wooden nest stake + rubber mallet).
- `tools/demos/volunteer.html`: Standalone WebGL2 verification demo with Day, Sunset, and Moonlight lighting, High and Low tiers, `scale = 2.1` and `6.8`, buttons for all 8 `play()` actions plus `walkTo`, and `window.demo` automation hooks.
- `docs/gemini/volunteer.md`: Package architecture, API contract, metrics, verification steps, and known limitations.

## 2. Exact API Contract

```js
import Volunteer, { Volunteer as NamedVolunteer } from './creatures/volunteer.js';

const vol = new Volunteer(scene, { scale: 2.1, seed: 6042 }); // also works at scale: 6.8
await vol.load('high'); // 'low' or 'high'
vol.place({ x: 0, y: 0, z: 0 }, 0.12);
vol.walkTo({ x: 3.0, y: 0, z: 1.0 }, t0);
vol.play('wave', t0); // 'idle' | 'kneel' | 'inspect' | 'write' | 'photo' | 'smile' | 'wave' | 'stake'
vol.lookAt({ x: 2.0, y: 1.5, z: 4.0 }); // anatomically clamped neck/head tracking
vol.update(dt, time, camera);
console.log(vol.state); // { pos, dir, action, busy } in world units
vol.dispose();
```

### Contract Guarantees
- `this.object` is a `THREE.Group` added to `scene` when provided and removed on `dispose()`.
- `this.state` exposes `{ pos, dir, action, busy }` in world units.
- Pure closed-form determinism: `walkTo`, all 8 `play()` actions, ponytail sway, and `lookAt` depend strictly on commands and `time`. Zero `Math.random()` or `Date.now()` calls.
- Zero per-frame heap allocations in `update(dt, time, camera)`.
- Zero `THREE.Light` objects created, added, or mutated. All materials use `std()` from `../core/shared.js`.
- Scales cleanly at both `scale = 2.1` and `scale = 6.8`, grounding on `beachY` when `pos.y` is omitted.

## 3. Geometry, Draw Call, and Texture Budgets (High vs Low)

| Metric | High Tier | Low Tier |
| --- | ---: | ---: |
| Demo scene total draw calls / triangles | `51` calls / `8,388` tris (with shadow pass) | `42` calls / `2,526` tris |
| Procedural CanvasTextures | `1 x 512x512` face, `2 x 256x256` hair/shirt, `2 x 128x128` shorts/cap | Same |
| Field props | Pre-built in `load()`, toggled visible per action | Same |

## 4. Sources and Licenses

- 100% original procedural Three.js geometry and HTML5 Canvas textures generated in `src/creatures/volunteer.js`.
- Zero external 3D models, character scans, photographs, logos, brands, or third-party assets.

## 5. How to Test

```bash
npm run build
npx vite --port 5186
# Open http://127.0.0.1:5186/tools/demos/volunteer.html
```
- Test Day, Sunset, and Moonlight lighting, High and Low tiers, and `scale = 2.1` / `6.8`.
- Click each action button (`idle`, `kneel`, `inspect`, `write`, `photo`, `smile`, `wave`, `stake`) and `walkTo`.

## 6. Honest Known Weaknesses

- Built procedurally in Three.js as an articulated multi-part rig rather than a single continuous Blender-skinned `.glb` (Blender was not installed in the build VM), so subtle joint seams remain visible at shoulders, elbows, and knees in close-ups and draw calls are higher (`~42-51` including shadow pass and individual finger meshes) than a single skinned mesh.
- Facial expression (`'smile'`) relies on the warm painted face texture and head/body posture rather than real-time facial blendshapes/morph targets.

## 7. Status

- **What Is Done**: Implemented `src/creatures/volunteer.js`, `tools/demos/volunteer.html`, and completed 2 visual inspection rounds on 1024px contact sheets across portrait close-up, all 8 actions, `walkTo`, Day/Sunset/Moonlight, High/Low, and `scale = 2.1` / `6.8`. Verified `npm run build` passes, `0` console/page errors, deterministic `walkTo`, `0` lights in `this.object`, and clean code hygiene.
- **What Is Left**: None. Package is `READY` for integration.
- **Exact Next Step**: Ready for integration into `next` by Claude.
