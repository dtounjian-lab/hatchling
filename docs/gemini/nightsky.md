PARTIAL

# Package 7: `nightsky` (`src/world/nightsky.js`)

Base commit: `1cd7897` (`origin/next`)
Branch: `gemini/nightsky`
Worktree: `/home/antigravity/worktrees/nightsky`
Dedicated Vite port: `5187`

## 1. What Is Done

- Branch `gemini/nightsky` created from `origin/next` (`1cd7897`) in isolated worktree `/home/antigravity/worktrees/nightsky` and pushed to GitHub.
- Audited existing starfield/moon architecture in `src/world/skyfx.js` (read-only) and locked in the exact `NightSky` API and astronomical realism requirements:
  - Allowed files only: `src/world/nightsky.js`, optional small compressed Milky Way texture `public/assets/tex/milkyway.webp` (or procedural/baked DataTexture ahead of play), `tools/demos/nightsky.html` (plus optional `tools/demos/nightsky.js`), and `docs/gemini/nightsky.md`.
  - Allowed read-only imports: `three`, `@takram/three-atmosphere` (`StarsGeometry` + `stars.bin?url` Yale Bright Star Catalog already in `node_modules`), `U`, `GLSL_NOISE` from `../core/shared.js`, `mulberry32`, `clamp`, `lerp`, `smoothstep`, `TAU` from `../core/util.js`.

## 2. What Is Left

- Implement `src/world/nightsky.js` exporting `NightSky` (named and default export):
  - `constructor(scene, opts = {})` (`this.object = new THREE.Group()`, added to `scene` when provided)
  - `async load(tier = 'high')` (`'low'` and `'high'`, pre-creating all geometries, shaders, and textures before play: High ~9,000 catalog + faint galactic stars, full Milky Way dust-lane shader/texture, and meteor trail pool; Low ~2,500 stars, lightweight Milky Way band, and lean meteor shader)
  - `setMoon(dir, phase)` (`dir` unit `Vector3`, `phase` `0..1` where `1` is full moon: washes out faint stars and dims the Milky Way realistically near the lunar forward-scatter halo and proportional to `phase`, sitting naturally beside a full moon without looking pasted on)
  - `setFade(f)` (`0..1` overall twilight/day visibility fade)
  - `setSeed(n)`
  - `update(dt, time, camera)` (evaluates camera-centered sky dome in vertex shader without EVER moving `camera` or adding/removing/hiding any `THREE.Light`; deterministic elevation-dependent atmospheric twinkle with realistic blackbody star colors; occasional shooting stars of varied magnitude and fading ionized trails computed as a pure closed-form function of `seed` and `time`; zero per-frame allocations, zero `Math.random`/`Date.now`)
  - `dispose()`
- Build standalone demo `tools/demos/nightsky.html` over the Casey Key Gulf horizon showing Day (`fade = 0`), Sunset/Twilight (`fade = 0.35`), and Moonlight (`fade = 1`, with toggles for Full Moon vs Crescent/New Moon and meteor preview time-scrub) across High and Low tiers, exposing `window.demo`.
- Run `npm ci`, `npm run build`, headless Chrome WebGL2 captures, `package_verifier`, and flip line 1 to `READY`.

## 3. Exact Next Step

1. In `/home/antigravity/worktrees/nightsky`, run `npm ci` and implement `src/world/nightsky.js` + `tools/demos/nightsky.html` (no Blender step required; pure WebGL2 sky dome + Yale Bright Star Catalog + Milky Way + closed-form meteor trails).
2. Run `npm run build` (`0` errors) and `capture_demo.mjs --port 5187 --pkg nightsky` across `high`/`low` x `day`/`sunset`/`moonlight` (plus full-moon vs new-moon and active shooting-star timestamp checks).
3. Pass `package_verifier`, change line 1 of `docs/gemini/nightsky.md` from `PARTIAL` to `READY`, commit, and `git push origin gemini/nightsky`.
