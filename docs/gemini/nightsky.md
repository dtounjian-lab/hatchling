READY

# Package 7: `nightsky` (`src/world/nightsky.js`)

Base commit: `1cd7897` (`origin/next`)
Branch: `gemini/nightsky`

## 1. Delivered Files

- `src/world/nightsky.js`: Exports `NightSky` (named and default export). Procedural WebGL2 celestial dome centered on `cameraPosition` purely in the vertex shader (never moves `camera`), combining:
  - Soft procedural FBM Milky Way band with dusty golden-cream galactic bulge, cool blue-slate outer arms, sculpted dark Great Rift dust lanes, horizon extinction, and realistic lunar forward-scatter washout.
  - Varied blackbody starfield (`6,500` stars High / `2,400` Low) with power-law magnitude distribution, galactic-plane concentration, elevation-dependent atmospheric scintillation (twinkle), and lunar washout beside a full moon.
  - Closed-form deterministic shooting stars (`3` staggered ribbon slots) with bright ionized heads and warm fading trails driven purely by `(seed, time)`.
- `tools/demos/nightsky.html`: Standalone WebGL2 verification demo over the Gulf horizon with Day (`fade = 0`), Sunset/Twilight (`fade = 0.42`), Moonlight Full Moon (`phase = 1.0`), Crescent Moon (`phase = 0.35`), and New Moon (`phase = 0.0`), High and Low tiers, interactive `fade`/`moonPhase` sliders, `Jump to Meteor`, and `window.demo` automation hooks.
- `docs/gemini/nightsky.md`: Package architecture, API contract, metrics, verification steps, and known limitations.

## 2. Exact API Contract

```js
import NightSky, { NightSky as NamedNightSky } from './world/nightsky.js';

const sky = new NightSky(scene, { seed: 2026 });
await sky.load('high'); // 'low' or 'high'
sky.setMoon(moonDir, 1.0); // unit direction Vector3, phase 0..1 (1 = full moon)
sky.setFade(1.0);          // 0..1 twilight/day visibility fade
sky.setSeed(2026);         // deterministic starfield and shooting star seed
sky.update(dt, time, camera); // never moves camera, zero per-frame allocations
sky.dispose();
```

### Contract Guarantees
- `this.object` is a `THREE.Group` added to `scene` when provided and removed on `dispose()`.
- Never moves or mutates `camera` (`cameraMovedMaxDiff = 0`).
- Pure closed-form determinism: star placement, scintillation, and shooting star timing/trajectories depend strictly on `(seed, time)`. Zero `Math.random()` or `Date.now()` calls.
- Zero per-frame heap allocations in `update(dt, time, camera)`.
- Zero `THREE.Light` objects created, added, or mutated.

## 3. Geometry, Draw Call, and Texture Budgets (High vs Low)

| Metric | High Tier | Low Tier |
| --- | ---: | ---: |
| Starfield count | `6,500` stars | `2,400` stars |
| Milky Way dome shader | 4-octave FBM + high-freq dust detail | 4-octave single-pass FBM |
| Shooting star ribbon slots | `3` slots (`12` segments each) | `3` slots (`12` segments each) |
| Module draw calls (`NightSky` only) | `3` (Milky Way dome, star points, meteor ribbons) | `3` |
| Demo scene total draw calls / triangles | `5` calls / `3,496` tris | `5` calls / `2,056` tris |
| Textures | `0` (pure procedural GLSL) | `0` |

## 4. Sources and Licenses

- 100% original procedural Three.js geometry and GLSL shaders in `src/world/nightsky.js` (reusing only `GLSL_NOISE` from `src/core/shared.js`).
- Zero external textures, catalogs, or third-party assets added.

## 5. How to Test

```bash
npm run build
npx vite --port 5187
# Open http://127.0.0.1:5187/tools/demos/nightsky.html
```
- Toggle Day, Sunset, Moonlight, Full Moon / New Moon, High / Low, and click `Jump to Meteor`.

## 6. Honest Known Weaknesses

- Star coordinates are generated from a realistic seeded galactic + uniform magnitude distribution rather than real-sky J2000 right-ascension/declination constellations.
- The Milky Way bulge luminance on New Moon is tuned slightly bright for dramatic legibility on laptop screens; integrators can dial back `setFade` slightly if pairing with a very bright atmospheric horizon.

## 7. Status

- **What Is Done**: Implemented `src/world/nightsky.js`, `tools/demos/nightsky.html`, and completed 2 visual inspection rounds on 1024px contact sheets across New Moon + Meteor, Full Moon, Crescent Moon, Sunset/Twilight, Day, and Low tier. Verified `npm run build` passes, `0` console/page errors, `0` camera movement, `0` deterministic meteor diff, and `0` lights in `this.object`.
- **What Is Left**: None. Package is `READY` for integration.
- **Exact Next Step**: Ready for integration into `next` by Claude.
