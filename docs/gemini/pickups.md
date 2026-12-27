PARTIAL

# Package 8: `pickups` (`src/world/pickupFx.js`)

Base commit: `1cd7897` (`origin/next`)
Branch: `gemini/pickups`
Worktree: `/home/antigravity/worktrees/pickups`
Dedicated Vite port: `5188`

## 1. What Is Done

- Branch `gemini/pickups` created from `origin/next` (`1cd7897`) in isolated worktree `/home/antigravity/worktrees/pickups` and pushed to GitHub.
- Audited existing seashell and fossil shark tooth pipelines (`shoreKit` and `SHORE` in `src/world/shells.js`, `toothGeometry`, `toothMaterial`, and `toothTint` in `src/album/tooth.js`) and locked in the exact `PickupFx` API and boundaries:
  - Allowed files only: `src/world/pickupFx.js`, `tools/demos/pickups.html` (plus optional `tools/demos/pickups.js`), and `docs/gemini/pickups.md`.
  - Default `scale = 6.8` world units per meter (must also work at `scale = 2.1`).
  - Allowed read-only imports: `shoreKit`, `SHORE` from `./shells.js` (`await shoreKit()` inside `load()`); `toothGeometry`, `toothMaterial`, `toothTint` from `../album/tooth.js`; `beachY`, `groundHeight` from `./terrain.js`; `U`, `std`, `phys`, `patchMaterial`, `GLSL_NOISE` from `../core/shared.js`; `mulberry32`, `clamp`, `lerp`, `smoothstep`, `TAU` from `../core/util.js`.

## 2. What Is Left

- Implement `src/world/pickupFx.js` exporting `PickupFx` (named and default export):
  - `constructor(scene, opts = {})` (`this.scale = opts.scale ?? 6.8`, `this.object = new THREE.Group()`)
  - `async load(tier = 'high')` (`'low'` and `'high'`: awaits `shoreKit()`, builds High/Low tumbled frosted sea-glass geometries and translucent light-catching shader, pre-allocates at least `8` concurrent pickup slots so `>= 4` simultaneous pickups never drop or allocate, and pre-creates instanced sand grains, water droplets, and edge-glint motes)
  - `play({ kind, id, pos, rare = false, t0 = 0, seed = 1 })` where `kind` is `'shell' | 'tooth' | 'glass'`:
    - `'shell'`: rises gracefully shedding wet sand grains and fine water droplets, rotating to catch a sweeping warm specular glint across its ribs and glossy aperture.
    - `'tooth'`: puffs wet sand/silt at liftoff, turns deliberately to pause broadside as a sharp specular edge-glint travels down its dark fossilized enamel serrations.
    - `'glass'`: tumbles gently through sparkling water droplets while key light (`U.uSunDir`) refracts and glows warmly through its frosted seafoam/cobalt/amber translucent core.
    - `rare: true`: stronger, slightly taller/longer presentation arc (`~2.1s` vs `~1.45s`), double-turn inspection pause, and subtle world-space caustic/water-mote shimmer around the find (strictly compact in 3D space, zero screen-covering flashes, zero `THREE.Light`s).
  - `update(dt, time, camera)` (pure closed-form function of `(slotParams, time)`, zero per-frame allocations, zero `Math.random`/`Date.now`)
  - `dispose()`
- Build standalone demo `tools/demos/pickups.html` triggering `'shell'`, `'tooth'`, and `'glass'` (both ordinary and `rare: true`, plus a 4-at-once burst test) on wet Casey Key beach sand across Day, Sunset, and Moonlight, High and Low tiers, and `scale = 6.8` / `2.1`, exposing `window.demo`.
- Run `npm ci`, `npm run build`, headless Chrome WebGL2 captures, `package_verifier`, and flip line 1 to `READY`.

## 3. Exact Next Step

1. In `/home/antigravity/worktrees/pickups`, run `npm ci` and implement `src/world/pickupFx.js` + `tools/demos/pickups.html` reusing `shoreKit()` and `toothGeometry`/`toothMaterial`.
2. Run `npm run build` (`0` errors) and `capture_demo.mjs --port 5188 --pkg pickups` across `high`/`low` x `day`/`sunset`/`moonlight` (capturing mid-arc frames showing 4 concurrent finds and `rare: true` variants).
3. Pass `package_verifier`, change line 1 of `docs/gemini/pickups.md` from `PARTIAL` to `READY`, commit, and `git push origin gemini/pickups`.
