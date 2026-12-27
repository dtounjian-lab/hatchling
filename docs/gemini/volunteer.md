PARTIAL

# Package 6: `volunteer` (`src/creatures/volunteer.js`)

Base commit: `1cd7897` (`origin/next`)
Branch: `gemini/volunteer`
Worktree: `/home/antigravity/worktrees/volunteer`
Dedicated Vite port: `5186`

## 1. What Is Done

- Branch `gemini/volunteer` created from `origin/next` (`1cd7897`) in isolated worktree `/home/antigravity/worktrees/volunteer` and pushed to GitHub.
- Locked in character art brief, animation roster, scale contract, and file boundaries:
  - Allowed files only: `src/creatures/volunteer.js`, `tools/blender/volunteer.py`, `public/assets/models/volunteer.glb`, `tools/demos/volunteer.html` (plus optional `tools/demos/volunteer.js`), and `docs/gemini/volunteer.md`.
  - Default `scale = 2.1` world units per meter (must also work at `scale = 6.8`).
  - Allowed read-only imports: `beachY`, `groundHeight` from `../world/terrain.js`; `U`, `std`, `patchMaterial` from `../core/shared.js`; `Assets` from `../core/assets.js`; `mulberry32`, `clamp`, `lerp`, `smoothstep`, `wrapAngle`, `TAU` from `../core/util.js`.

## 2. What Is Left

- Build `tools/blender/volunteer.py` and `public/assets/models/volunteer.glb` (real meters, `+Y` up, `+Z` forward, High and Low LODs, meshopt + WebP compressed):
  - Realistic blonde woman in her late twenties (`~1.68 m`), sea turtle nest volunteer in coastal volunteer shirt (plain turtle patch, zero logos/brands/text), field shorts, baseball cap with blonde ponytail/framing strands, natural face (eyes with corneal catchlights, brows, mouth rigged for `'smile'`), articulated hands/fingers, and pre-built props (wooden clipboard + pen, compact field camera, wooden nest stakes + mallet).
- Implement `src/creatures/volunteer.js` exporting `Volunteer` (named and default export):
  - `constructor(scene, opts = {})` (`this.scale = opts.scale ?? 2.1`, `this.object = new THREE.Group()`, `this.state = { pos: new THREE.Vector3(), dir: new THREE.Vector3(0, 0, 1), action: 'idle', busy: false }`)
  - `async load(tier = 'high')` (`'low'` and `'high'`, pre-creating all meshes/materials/props ahead of play)
  - `place(pos, yaw)`
  - `walkTo(pos, t0)` (deterministic grounded walk on `beachY` at `~1.35 * scale` world units/sec, settling into `'idle'` on arrival)
  - `play(name, t0)` supporting `'idle'`, `'kneel'`, `'inspect'`, `'write'`, `'photo'`, `'smile'`, `'wave'`, `'stake'` (plus `'walk'`)
  - `lookAt(pos)` (anatomically clamped head/neck/eye tracking)
  - `update(dt, time, camera)` (pure function of commands and `time`, zero per-frame allocations, zero `Math.random`/`Date.now`, zero `THREE.Light`s)
  - `dispose()`
- Build standalone demo `tools/demos/volunteer.html` with buttons for `walkTo` and all 8 `play()` actions beside a marked beach nest across Day, Sunset, and Moonlight, High and Low tiers, and `scale = 2.1` / `6.8`, exposing `window.demo`.
- Run `npm ci`, `npm run build`, headless Chrome WebGL2 captures, `package_verifier`, and flip line 1 to `READY`.

## 3. Exact Next Step

1. In `/home/antigravity/worktrees/volunteer`, run `npm ci`, create `tools/blender/volunteer.py` to build and compress `public/assets/models/volunteer.glb` (High + Low character meshes, rig, props, and `1024x1024` WebP PBR atlas), and implement `src/creatures/volunteer.js` + `tools/demos/volunteer.html`.
2. Run `npm run build` (`0` errors) and `capture_demo.mjs --port 5186 --pkg volunteer` across `high`/`low` x `day`/`sunset`/`moonlight` plus close-up shots of all 8 actions.
3. Pass `package_verifier`, change line 1 of `docs/gemini/volunteer.md` from `PARTIAL` to `READY`, commit, and `git push origin gemini/volunteer`.
