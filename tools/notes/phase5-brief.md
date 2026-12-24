# Phase 5 (underwater): shared brief for the integration agents

Read this whole file before you touch anything. Then read your own brief (the message that sent you here).

Hatchling is a nature documentary style sea turtle game: Vite + three.js 0.186 (WebGL2) + pmndrs postprocessing,
project at `/Users/devontounjian/Sites/turtle_game`, branch `next`. The beach half already looks like a
documentary. The underwater half still looks like a prototype (flat cyan fog, tube corals, box fish).
Four agents are replacing it at the same time, each with their own files. The lead wires the pieces together after.

The bar: a frame from underwater footage (BBC Blue Planet, a real dive video in the Gulf of Mexico off Sarasota).
Not a cartoon, not a tech demo. Real proportions, real colors as they look through water (reds die with depth,
everything drifts toward blue-green), life in believable places and numbers, nothing floating above the sand,
nothing repeating in an obvious grid, nothing glowing that would not glow.

## Hard rules

- Edit only the files your brief says you own. Other agents are editing other files right now. If a capture fails
  with an error in a file you do not own, wait 30 seconds and try again (someone is mid-edit). Never fix or revert
  a file you do not own. If it stays broken for 5 minutes, say so in your report and carry on with what you can test.
- `src/main.js` and `src/core/bench.js` are shared. You may add a few lines there (import, construct, load, update,
  a capture spot). Mark every line you add with a trailing comment holding your tag, for example `// [wreck]`.
  Re-read the file right before each edit, change only your own lines, never reformat or reorder anything.
- No git commands that change state (no add, commit, stash, checkout, reset, restore). No deploys. No `npm install`.
- Never play sound and never open a visible browser window. The capture tool below is headless and muted.
- Do not download anything. Use only the assets already in `public/assets`.
- No em dashes in anything you write (code comments, notes, on-screen text). On-screen text has no closing period.
- Comments in this codebase explain why, in plain words. Match the style of the file you are in.
- Do not edit `PROGRESS.md`. Write a short hand-over note at the path your brief gives.

## The world

- Axes: +x north, +y up, +z east (toward the beach and dunes). The Gulf is at -z. Sea surface is y = 0.
- `groundHeight(x, z)` in `src/world/terrain.js` is the seabed. Zones by z (see `ZONES` there):
  shallows z > -80 (0 to 7 deep), reef -80 to -420 (10 to 15 deep, limestone ledges, sponges, soft corals),
  the Sargassum Line -420 to -720 (15 to 27 deep, floating weed above, hard bottom below),
  the open Gulf -720 to -1050 (the shelf drops to about 90 to 105), the escarpment below -1050 (to 180, dark).
  Play area is |x| < 215. Underwater side walls rise beyond |x| 170.
- The wreck site: `WRECK_SITE` (basin centre x 64, z -668, floor about -33.5, radius 42) and `TRENCH` (a carved
  canyon from about (-46, -536) to (30, -648), floor -27 down to -36, walls up to the seabed at about -21 to -25).
  `siteMask(x, z)` is 1 inside either: nothing may be scattered where it is above 0.3 unless your brief says so.
  `gloomAt(x, y, z)` is 0 in open water and rises to 1 deep between the trench walls (the lead dims the light there).
- Scale: the kit models are in meters at real size. The game world uses **2.1 world units per meter** for sea life
  and reef life (the adult turtle is about 2 units long). Define `const M = 2.1` in your module and scale by it.
  The hatchling is 0.34 units, a juvenile about 0.9, a subadult about 1.4.
- Time: `U.uTime` (seconds) from `src/core/shared.js` drives shader motion. The sun is `U.uSunDir`, `U.uSunColor`.

## Rendering helpers you must use

- Materials: `std(params, opts)` and `phys(params, opts)` or `patchMaterial(mat, opts)` in `src/core/shared.js`.
  They add world-space varyings (`vWPos`, `vWNrm`, `vObj`), caustics (`caustics: 0..1` strength, set 0 for things
  that live below about 40 deep or inside the wreck), rim light, translucency and cloud shadow, and they keep the
  material working with the fog, the tone curve and the underwater clip. Read the header comment of
  `patchMaterial` for the hooks (`vertexHead`, `vertexTransform` on `transformed`, `fragHead`, `fragDiffuse` on
  `diffuseColor`, `fragEmissive` on `totalEmissiveRadiance`, `fragNormal`, `fragRoughness`).
  Do not write raw ShaderMaterials for lit surfaces: they would ignore the fog and the light of the scene.
  Additive glows and light shafts may be ShaderMaterials (look at `src/world/godrays.js` and `particles.js`).
- Do not edit `src/core/shared.js`, `src/world/atmosphere.js`, `src/world/water.js`, `src/world/terrain.js`,
  `src/core/post.js` or `src/world/caustics.js`. The lead is changing the underwater light and color in those
  right now, so the overall tint of your captures will shift while you work. Judge shapes, placement, motion,
  material response and scale. Do not fight the global tint with emissive tricks.
- Loading: `Assets` in `src/core/assets.js`. Look at how `src/world/debris.js` (`loadKit`) and
  `src/world/beach.js` (`loadBackdrop`) load GLBs with it. Loads are cached by URL.
- COLOR_0 in every kit is data, not color: set `material.vertexColors = false` and read the `color` attribute
  yourself in the vertex shader (pass what you need to the fragment shader in a varying).
- Instancing: `THREE.InstancedMesh`, then `chunkify` and `cullChunks` from `src/world/chunks.js` for static
  scatter (see how `reef.js` uses them today). Moving things update their matrices on the CPU each frame; keep
  those counts sensible and skip the work when the camera is far away.
- Seeded randomness only for placement: use `mulberry32` or the seeded helpers in `src/core/util.js` (look at how
  `debris.js` seeds itself from `game.worldSeed`). Two players in co-op must see the same seabed. No `Math.random()`
  for anything that decides where a static thing is.
- Quality tiers: `game.quality.tier.id` is `'high' | 'medium' | 'low'`. High may use everything, Medium about 60
  percent of the instance counts, Low about 30 percent and no translucency passes. Take the tier in `load(tier)`
  or the constructor, the way `beach.loadBackdrop(tier)` does.
- Budget on High, for your part alone, with the camera anywhere a player can be: at most 40 draw calls and
  350,000 triangles in view. Report what you measured (`game.renderer.info.render` after a `H.step`).

## How to look at your work (do this constantly)

A Vite dev server is already running at http://localhost:5173. Do not start another one.

```
node tools/shot.mjs --url "/?ch=3&q=high" --eval "await H.spot('reefFloor'); H.step(2); await H.shot('a', 1280); return { errs: window.__errs, info: game.renderer.info.render }" --out .shots/<your-tag>
```

- `?ch=3` starts in chapter IV (Growing Up, the big underwater chapter). `q=high|medium|low` picks the tier.
- `H.spot(name)` puts the turtle and camera at a named spot from `SPOTS` in `src/core/bench.js`
  (`reefFloor`, `reefBelow`, `shallows`, `kelpUnder`, `sargBelow`, `openUnder`, `deep`, `trenchMouth`, `trench`,
  `trenchEnd`, `wreckWide`, `wreckDeck`). Add your own spots there, marked with your tag.
- `H.step(seconds)` advances the game. `H.shot(name, width)` saves a JPEG into the `--out` folder (gitignored).
- Inside `--eval` you have `game` (the Game: `game.player`, `game.camera`, `game.scene`, `game.reef`, ...),
  `bench` and `THREE` is not global (use `game.scene.constructor` tricks or put test code in your module).
  To place the camera freely: `game.player.placeAt(new game.player.pos.constructor(x, y, z), yaw, 'swim')`,
  then `game.player.aimPitch = p; game.rig.snap(game.player); H.step(0.5)`. Yaw 0 faces +z, yaw pi faces the open Gulf.
  `game.player.growth = 0.7` sets her size (do it before `placeAt`).
- The result prints as JSON, with `errs` (page errors and warnings). **Zero errors is required.**
- Read every image you save (the Read tool shows JPEGs). Make a contact sheet with Pillow when you have many.
- Work in rounds: capture, list the three things that most give it away as fake, fix those, capture again.
  At least five rounds. Look from the turtle's eye level and close up, not only from far away.
- Also capture a short sequence (5 frames, `H.step(0.4)` between) to check that motion reads as alive, not as jitter.
- Finish by running the whole game once to make sure nothing broke:
  `node tools/shot.mjs --url "/?ch=0&q=high" --run tools/shots/play.js --out .shots/<your-tag>`
  must end with `"state": "results"` and `"errs": []` (it takes about four minutes; run it in the background and wait).

## Report

Your final message goes to the lead agent, not to a person. Under 300 words: what you built, the API the lead
needs (class, methods, fields), what you measured (draw calls, triangles, ms if you timed it), what still looks
fake, and the path of your note. List any line you added to a shared file.
