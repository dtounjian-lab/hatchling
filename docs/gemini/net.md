PARTIAL

# Package 4: `net` (`src/world/ghostnet.js`)

Base commit: `1cd7897` (`origin/next`)
Branch: `gemini/net`
Worktree: `/home/antigravity/worktrees/net`
Dedicated Vite port: `5184`

## 1. What Is Done

- Branch `gemini/net` created from `origin/next` (`1cd7897`) in isolated worktree `/home/antigravity/worktrees/net` and pushed to GitHub.
- Locked in integration contract, scale rules, allowed imports, and performance boundaries:
  - Allowed files only: `src/world/ghostnet.js`, `tools/blender/ghostnet.py`, `public/assets/models/ghostnet.glb` (optional kit for floats, knots, rope detail, and algae fronds), `tools/demos/net.html` (plus optional `tools/demos/net.js`), and `docs/gemini/net.md`.
  - Default `scale = 2.1` world units per meter (must also work at `scale = 6.8`).
  - Allowed read-only imports: `drawnSurface`, `surfaceHeight` from `../world/water.js`; `U`, `std`, `patchMaterial`, `GLSL_NOISE`, `injectClip`, `fogUniforms` from `../core/shared.js`; `Assets` from `../core/assets.js`; `mulberry32`, `clamp`, `lerp`, `smoothstep`, `TAU` from `../core/util.js`.

## 2. What Is Left

- Build `tools/blender/ghostnet.py` and `public/assets/models/ghostnet.glb` (or procedural + compressed GLB kit) with High and Low LODs for weathered cork/foam floats, 3D knotted rope intersections, frayed braided polypropylene headlines, and tangled sargassum/algae clumps (zero brand stamps or logos).
- Implement `src/world/ghostnet.js` exporting `GhostNet` (named and default export):
  - `constructor(scene, opts = {})` (`this.scale = opts.scale ?? 2.1`, `this.object = new THREE.Group()`)
  - `async load(tier = 'high')` (`'low'` and `'high'`, pre-creating all meshes, instanced knots/floats/algae, and `patchMaterial` shaders before play)
  - `attach(turtleObject, { length, width, height })` (drapes closely over the turtle's carapace dome and front/rear flippers)
  - `setProgress(p)` (`0..1`: tears open strand by strand along a natural seam across shell and flippers, parting and curling outward until completely open at `1.0`)
  - `setStruggle(s)` (`0..1`: cinches twine taut across carapace/flippers, jerks floats with damped tension, trails algae wisps)
  - `release()`
  - `placeDrifting(pos, yaw)` (billows organically in ocean swell as a pure function of `seed` and `time`)
  - `update(dt, time, camera)` (zero per-frame heap allocations, zero `Math.random`/`Date.now`, zero `THREE.Light`s)
  - `dispose()`
- Build standalone demo `tools/demos/net.html` showing both `placeDrifting` and `attach` (around a proxy turtle shell + flippers) with interactive sliders for `progress` (`0..1`) and `struggle` (`0..1`), across Day, Sunset, and Moonlight, Low and High tiers, and `scale = 2.1` / `6.8`, exposing `window.demo`.
- Run `npm ci`, `npm run build`, headless Chrome WebGL2 captures, `package_verifier`, and flip line 1 to `READY`.

## 3. Exact Next Step

1. In `/home/antigravity/worktrees/net`, run `npm ci`, author `tools/blender/ghostnet.py` to generate `public/assets/models/ghostnet.glb` (weathered floats, 3D knots, algae clumps, High + Low meshes, meshopt + WebP compressed), and implement `src/world/ghostnet.js` + `tools/demos/net.html`.
2. Verify `npm run build` (`0` errors) and run `capture_demo.mjs --port 5184 --pkg net` across `high`/`low` x `day`/`sunset`/`moonlight` plus `progress = 0, 0.35, 0.7, 1.0`.
3. Pass `package_verifier`, change line 1 of `docs/gemini/net.md` from `PARTIAL` to `READY`, commit, and `git push origin gemini/net`.
