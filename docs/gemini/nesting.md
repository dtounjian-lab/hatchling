PARTIAL

# Package 5: `nesting` (`src/world/nestKit.js`)

Base commit: `1cd7897` (`origin/next`)
Branch: `gemini/nesting`
Worktree: `/home/antigravity/worktrees/nesting`
Dedicated Vite port: `5185`

## 1. What Is Done

- Branch `gemini/nesting` created from `origin/next` (`1cd7897`) in isolated worktree `/home/antigravity/worktrees/nesting` and pushed to GitHub.
- Locked in integration contract, scale rules, egg sizing, and file boundaries:
  - Allowed files only: `src/world/nestKit.js`, `tools/blender/nest_kit.py`, `public/assets/models/nest_kit.glb`, `tools/demos/nesting.html` (plus optional `tools/demos/nesting.js`), and `docs/gemini/nesting.md`.
  - Default `scale = 2.1` world units per meter (must also work at `scale = 6.8`), default `eggRadius = 0.10` in world units, supporting up to `160` eggs.
  - Allowed read-only imports: `beachY`, `groundHeight`, `groundNormal` from `../world/terrain.js`; `U`, `std`, `phys`, `patchMaterial`, `GLSL_NOISE` from `../core/shared.js`; `Assets` from `../core/assets.js`; `mulberry32`, `clamp`, `lerp`, `smoothstep`, `TAU` from `../core/util.js`.

## 2. What Is Left

- Build `tools/blender/nest_kit.py` and `public/assets/models/nest_kit.glb` (High and Low LODs for leathery sea turtle egg variants, sculpted flask-shaped egg chamber interior walls, damp sand collar/berm, and sand-clump particles, meshopt + WebP compressed).
- Implement `src/world/nestKit.js` exporting `NestKit` (named and default export):
  - `constructor(scene, opts = {})` (`this.scale = opts.scale ?? 2.1`, `this.eggRadius = opts.eggRadius ?? 0.10`, `this.object = new THREE.Group()`)
  - `async load(tier = 'high')` (`'low'` and `'high'`, pre-creating `160`-capacity `InstancedMesh` clutch with per-instance drop/dent/wetness attributes, flask chamber mesh with real visual depth and moist dark lower-wall shading, cover-fill mesh, and instanced thrown-sand arcs)
  - `place({ pos, yaw, eggRadius })`
  - `setDig(p)` (`0..1`: deepens flask chamber and builds damp excavated sand berm)
  - `layEgg(i)` (`0 <= i < 160`: triggers deterministic drop of egg `i`, soft leathery impact dent/dimple, mucus sheen settling into sand-dusted rest)
  - `setCount(n)` (`0..160`)
  - `setCover(p)` (`0..1`: cascades damp sand over the clutch to bury and mound the nest)
  - `throwSand(side, strength)` (`side` `-1` or `+1`, `strength` `0..1`: deterministic rear-flipper sand spray arc)
  - `clear()`
  - `update(dt, time, camera)` (pure deterministic motion, zero per-frame allocations, zero `Math.random`/`Date.now`, zero `THREE.Light`s)
  - `dispose()`
- Build standalone demo `tools/demos/nesting.html` showing digging (`0..1`), egg dropping/denting/settling up to `160` eggs inside the deep damp chamber, rear-flipper `throwSand(-1|+1)`, and covering (`0..1`) across Day, Sunset, and Moonlight, High and Low tiers, and `scale = 2.1` / `6.8`, exposing `window.demo`.
- Run `npm ci`, `npm run build`, headless Chrome WebGL2 captures, `package_verifier`, and flip line 1 to `READY`.

## 3. Exact Next Step

1. In `/home/antigravity/worktrees/nesting`, run `npm ci`, create `tools/blender/nest_kit.py` to export `public/assets/models/nest_kit.glb`, and implement `src/world/nestKit.js` + `tools/demos/nesting.html`.
2. Run `npm run build` (`0` errors) and `capture_demo.mjs --port 5185 --pkg nesting` across `high`/`low` x `day`/`sunset`/`moonlight`.
3. Pass `package_verifier`, change line 1 of `docs/gemini/nesting.md` from `PARTIAL` to `READY`, commit, and `git push origin gemini/nesting`.
