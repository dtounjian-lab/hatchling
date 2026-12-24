# Hatchling "next": progress log

Branch `next`. Deploy only with `npm run build && npx wrangler deploy --name hatchling-next`.
Never touch `main`, never deploy without `--name hatchling-next`. Tests stay silent (`?nolock`).
Reference shots live in `.ref/` (gitignored, never commit or ship).

If context was reset: read this file top to bottom, then `git log --oneline | head -30`, then continue
with the first unchecked item under "Next".

## How to run and capture

- Dev server: Browser pane `preview_start {name: "hatchling"}` (port 5173), or `npx vite --port 5173`.
- Headless real-GPU captures (Chrome + ANGLE Metal, silent): `node tools/shot.mjs --url "/?ch=1&q=high" --eval "await H.spot('beachDay'); await H.shot('name')" --out .shots/dir`
  (`--run file.js` for longer scripts; helpers `H.shot/png/page/spot/step/sleep`).
- `window.bench` (src/core/bench.js): `setupSpot`, `capture`, `spot` (timing), `play` (scripted playthrough).
- "Before" set: `docs/before/*.jpg` (22 shots, all 8 chapters, High, 1440x900 viewport).

## The 10 things that hurt realism most (before)

1. Sand is untextured blurred noise; at hatchling height it reads as fog or snow. No grains, pebbles, shells, debris.
2. The turtle is glossy plastic: sphere parts, noisy Voronoi scales, cartoon yellow-ringed eyes, no sand on her.
3. No clouds at all; the sky is an empty gradient, so sunrise and sunset have nothing to light.
4. Gulls, crabs, people, houses and boats are primitive shapes (stick people, box houses with grid windows).
5. Nothing is grounded: no contact shadows or ambient occlusion, objects float on the sand.
6. Camera sits high above and behind her; the beach is a flat empty plane instead of a landscape seen from 3 cm up.
7. Eggs are perfect spheres with a painted streak texture; the torn shell is a noisy cutout; no view from inside.
8. Surf and shallows: no real breaking wave shape, rainbow blotches from caustic dispersion, blurry swash.
9. Reef and seabed: flat green boulders, primitive coral, hard polygon silhouettes through the refraction.
10. Post: heavy vignette, smeary depth of field and moon bloom give a toy look; night scenes are one flat blue.

## Decisions

- World axes: +x north, +y up, +z east (land). The Gulf is west (-z). Sunrise over the dunes (+z), sunset over the Gulf (-z).
- Scale is not physical: a hatchling is ~0.34 units long, an adult ~2 units. Sand texel density and debris size follow
  the player's size per chapter, so grains read correctly for a 5 cm hatchling and for a 1 m adult.
- Turtle stays a rigid-part rig (shell, body, head, eyes, 4 flippers, tail) so the instanced crowd keeps working;
  parts come from Blender with baked normal/AO/mask maps, species color is applied in the shader. Fallback: improve the procedural one.
- Sky and clouds: @takram/three-atmosphere + @takram/three-clouds as postprocessing effects (three stays < 0.188).
  Sky cube for water reflections is re-rendered with clouds (amortized). Fallback: own raymarcher.
- People on the beach at dawn are removed as a hazard (crude and not believable before sunrise); hazards are ghost crabs,
  gulls at first light, holes, furniture, and lights.
- Asset pipeline: raw downloads in `assets_src/` (gitignored), shipped files in `public/assets/` (WebP textures, meshopt GLB).
  KTX2 tools are not installable without a pkg installer, so textures are WebP. Every asset is logged in CREDITS.md.
- Headless Chrome via puppeteer-core is the capture tool; the visible Browser pane is used for pacing checks.

## Scope addition (Devon, 2026-12-23, mid-run): two-player co-op for Devon and Christine

The visual bar, phases 1 to 4 and all safety rules stay as they are. Do not restart anything.

FROM NOW ON, in all new code: do not bake in a single player. Turtle, camera, animation, predator, sibling
and chapter code must also work with a second turtle driven by network data. Keep randomness seeded.
Sky, clouds, tide and time of day live in shared state. Solo play must keep working.

Phase 4b (right after phase 4): a small, solid co-op slice.
- One player shares a link, the other joins from their own computer. No accounts, private rooms, two players.
- WebSockets with one Cloudflare Durable Object per room, on hatchling-next ONLY, with its own config file
  (never touch the live `hatchling` worker or `wrangler.jsonc`'s name).
- Hatch side by side and grow up together, rescue each other from nets and crabs, hold flippers to swim faster,
  talk with chirps, spins and bubble hearts.
- Smooth remote movement, clean disconnect and rejoin. Test with two real browser windows through a full playthrough.

Priority update (Devon, 2026-12-23, second note): Christine picked three favorites: treasure hunts, shipwrecks and
jellyfish music. They move from IDEAS.md into the plan as ONE connected adventure for two. Phases 1 to 4 and 4b are
not reordered or restarted.

Phase 5 (underwater) now includes a showpiece: one beautiful, explorable shipwreck with air pockets to breathe in,
light shafts through the hull, fish living inside, coral growth and tight spaces, plus a dark stretch of glowing
jellyfish on the way to it.

Phase 6, new order (finish and polish items 1 and 2 before starting 3):
1. The treasure hunt. One player sees the map, the other sees the clues, and they need each other to solve it.
   It leads through the jellyfish to treasure in the wreck. Clues and treasure spot vary each time (seeded).
   In solo play she finds both halves herself.
2. Jellyfish music. Each jellyfish lights up and plays a note when touched. The notes always sound good together
   (one scale), two players can make a song at once, and one short melody opens part of the wreck.
3. Ten minute daily missions for two, reusing the hunt, the wreck and the jellyfish.
4. Our shared reef. Treasure found in the wreck can decorate it.
5. Hatchlings that follow us around, named, no parenting chores.
6. Field guide, photo scrapbook, accessories.
Rules for all of it: getting stuck must never be possible. Gentle hints after a minute or two, and the next air
pocket is always easy to find. Test the whole hunt with two real browser windows, and once solo.
(The earlier phase 6 items, fun pass, audio and photo mode, fold into phases 3 to 5 and 7.)

Roadmap ideas are saved in IDEAS.md and only get built if everything above is polished.

Co-op design notes to honor while building phases 1 to 4:
- `game.players` (array of turtles) rather than only `game.player`; chapters, predators, siblings, camera and
  HUD take "the local player" and "all players" separately. Remote turtles are driven by snapshots.
- One seeded RNG stream per system (world dressing, clutch, predators, sky type), seed in shared room state.
- World clock (time of day, tide/swash phase, cloud seed and wind offset) comes from shared state, never from
  local wall time, so both players see the same sky and the same wave.

## Phases

- [ ] 1. Beach at hatchling height (sand, debris, turtle, gulls, crabs, contact shadows)
- [ ] 2. Sky, volumetric clouds, sunrise and sunset, light on beach and water
- [ ] 3. Hatching and the beach run, playable and fun
- [ ] 4. Sunset return, dusk, nesting
- [ ] 4b. Co-op slice (Durable Object room, two players, full playthrough in two windows)
- [ ] 5. Underwater chapters, with the explorable shipwreck (air pockets, light shafts, fish, coral, tight spaces) and the dark jellyfish stretch leading to it
- [ ] 6. In order: (1) two-player treasure hunt, (2) jellyfish music, then (3) daily missions, (4) shared reef, (5) follower hatchlings, (6) field guide / scrapbook / accessories
- [ ] 7. Performance, all species, final polish (plus fun pass, audio, photo mode where not already done)

## Done

- Branch `next` created and pushed; `.ref/` saved and gitignored.
- Before set captured (docs/before).
- tools/shot.mjs headless capture tool.
- Phase 1 engine (commit "Phase 1: scanned sand..." and after):
  - `src/core/assets.js` loader (WebP PBR sets packed into 2 array textures, meshopt GLB).
  - `src/world/sand.js`: 4 scanned sand layers (fine, shelly, wet, ripple) with rotated second lobe, tiling meso relief
    (CPU twin `sandMeso`), grain layer, `TrackMap` (persistent RG8 4096 deformation map, MAX-blended stamps: pits,
    flipper commas, footprints, tire lugs, crab burrows; `heightAt` mirrors static stamps for gameplay).
  - `src/world/terrain.js`: new terrain material on the scans; near-field patch = 2 nested displaced grids
    (1 cm and 4 cm cells at hatchling size) with a depth twin so relief casts shadows; `beachY(x,z)` = terrain + meso + pits.
    Beach profile got a berm, runnel and cusps.
  - `src/world/tracks.js`: crawl tracks stamped into the deformation map (they stay for the whole scene), plus
    seeded static footprints, ATV ruts, a child's hole, sandcastle moat, crab burrows (`layStatics(seed)`).
  - `src/core/ao.js`: half-res depth AO applied before the water draws (radius follows player size).
  - Camera rides at hatchling height on land (`cameraRig.view = 'third' | 'first'`), near plane follows size.
  - Sun vs sky balance fixed above water (direct sun about 2x, hemisphere and IBL cut), shadow biases follow texel size.
  - `src/world/debris.js`: seeded cell-streamed scatter on the same bands as the sand shader (CPU `shellMask`,
    `wrackMask`, `dampMask`), placeholder pebbles until `beach_props.glb` lands (then `loadKit`).

## In flight (parallel agents)

Done: CC0 asset fetch (tools/notes/assets.md, CREDITS.md; 28 scanned models, 9 texture sets; committed).
Running (each writes a hand-over note in tools/notes/ when finished; integrate when the note exists):
- Blender turtle parts -> `public/assets/models/turtle_parts.glb`, `public/assets/tex/turtle/*`, note `turtle.md`.
- Blender gull + ghost crab (rigged, clips) -> `gull.glb`, `ghost_crab.glb`, note `creatures.md` (beachLife.js picks them up by itself).
- Blender beach props kit -> `beach_props.glb` (or `_a`/`_b`), note `props.md` (debris.js `loadKit` picks it up; names in SCATTER).
- Takram sky + clouds spike -> `tools/demos/sky.*`, note `takram.md` (the phase 2 integration guide).
- Blender backdrop kit (sabal palms, sea grape, 3 stilt houses, boats) -> `backdrop_plants.glb`, `backdrop_houses.glb`, `boats.glb`, note `backdrop.md`.
- Blender sea life (fish, sharks, rays, dolphin, manatee, Rice's whale; vertex-color swim weights) -> `fish_small.glb`, `fish_large.glb`, `sharks.glb`, `mammals.glb`, note `sealife.md`.
- Blender reef kit (jellies, sargassum, seagrass, soft corals, sponges, food animals, plastic) -> `reef_drifters.glb`, `reef_plants.glb`, `reef_animals.glb`, note `reefkit.md`.
- Blender shipwreck (64 unit freighter built from collision boxes, with `wreck.json`: solids, air pockets, rooms, openings, shafts, nav graph, treasure spots, growth anchors, sealed door) -> `wreck.glb`, `wreck.json`, `tools/blender/wreck_check.py`, notes `wreck.md`, `wreck-map.png`.
If context was lost and agents are no longer running, check which notes exist and re-brief the missing ones from the list above.

## Deploys

- Staging: https://hatchling-next.my-labs.workers.dev (first deploy 2026-12-23 22:05, pipeline check only).
  Once co-op ships, deploy with the room server config instead: `npx --yes wrangler@latest deploy -c wrangler.next.jsonc --name hatchling-next`.
- Co-op plumbing exists and passes `node tools/coop-test.mjs` against `npx wrangler dev -c wrangler.next.jsonc --port 8787`
  (worker/index.js Durable Object `Room`, src/net/net.js, src/net/remotePlayer.js, `?room=<code>` in the URL). Chapter, world and
  rescue syncing are phase 4b work.
  `npm run build && npx --yes wrangler@latest deploy --name hatchling-next`, then curl `/`, an asset, and confirm
  `/.wrangler/...`, `/wrangler.jsonc`, `/.ref/1.webp` return 404. The live `hatchling` worker must keep its old bundle
  (`assets/index-fZxJQt2t.js` as of 2026-12-23).

## Phase 2 status: live sky integrated (commit "Phase 2: takram atmosphere...")

- `src/world/skyfx.js` (`SkyFX`): takram atmosphere tables generated at startup (half float), SkyMaterial quad + moon glow quad + stars,
  `CloudsEffect` + `AerialPerspectiveEffect` in one EffectPass right after ScenePass (`post.skyPass`; Low tier uses `post.aerialPass`
  and the old dome showing the baked cube), JS blue noise instead of NVIDIA STBN, cloud shadow range patch, moon as key light below
  sun -8.5 degrees, pre-exposure from measured illuminance (`exposureCfg.key`), `SkyCubeBaker` (sky + clouds into the reflection cube,
  one face every `tier.cubeEvery` frames; `cutCube()` after a jump in time), `CS` uniforms + `GLSL_CLOUD_SHADOW` used by every
  patched material (shared.js) so clouds shade the key light and caustics.
- `Atmosphere.update(..., sky, fx)`: with the real sky the three.js sun light takes `fx.keyIrr`, hemisphere light is off, IBL is 1,
  fog is off above water (aerial perspective does haze), blue-hour grade pulls purple twilight toward blue.
- `game.setSky('dawn' | 'day' | 'dusk' | typeName)`: seeded pick from good sky types (SKY_TYPES: clear, fair, cirrus, broken, towering).
- Bench spots with real time: `dawnWest, dawnEast, morningBeach, morningShells, noonBeach, sunsetWest, duskNest` (bench.js SPOTS, `time:` key).
  Old spots still use the legacy `day` value and the old sky.
- Still to do in phase 2: water tuning under the new light (foam, body color at dusk), green flash, twilight color rounds,
  cloud ghosting check in video, Low tier sun/moon discs, judge rounds for sunrise and sunset (5+ each).

## Sky clock (done, ahead of phase 2)

- `src/world/ephemeris.js`: astronomy-engine sun and moon for Casey Key; `MOMENT` table; `SkyClock` (`set`, `runTo`, `progress`, `hold`).
  Hatching is 2026-08-28 (full moon setting over the Gulf before a 07:07 sunrise behind the dunes); nesting is 2026-06-30
  (sunset 20:28 over the Gulf, full moon rises 21:22 behind the dunes). The two dates are two lunations apart, so the
  finale ("sixty nights later") is the hatching morning again.
- `Atmosphere.update(..., sky)` takes real sun/moon directions; `game.setTime / runTime / timeProgress`; `game.setDay` remains as a debug override.
- Chapters are scheduled on the clock (see MOMENT uses in the chapter files). Phase 2 replaces only the sky renderer and light units.

## Next

- Also done since: surf rework in `src/world/water.js` (oblique crests `crestOffset(x)`, per-wave height `setAmp(n)`,
  `surfWave(x,z,t)`; swash reach follows wave size; fine surf strip mesh 160 x 75 m at 0.25 m rows; bubble foam texture;
  stranded foam lines on the sand; caustics no longer draw at the waterline; slope-biased reflections). JS and GLSL
  wave functions were changed together: keep them in sync (GLSL_WAVES in water.js, GLSL_SWASH in shared.js, swashWet in terrain.js).
- Hatching (ch 0) rewritten in first person: `src/world/nestInterior.js` (egg interior with tear, nest chamber with
  roof hole), head camera (`rig.view = 'first'`, `rig.noClip` underground, `atmos.interior` cuts sky light).
  Needs an art pass once the new turtle, eggs and eggshell props are in.
- `src/creatures/beachLife.js` rewritten: no people; crabs (hidden, peek, threat, charge, hold/drag, retreat) at
  the burrows stamped in the sand; gulls (away, patrol, hover, dive, balk, hold, rise, plus loafers at the waterline
  that flush); cover list defeats gulls; rigged GLB actors when `gull.glb` / `ghost_crab.glb` exist, primitives otherwise.
  Run chapter shows "Siblings N of M" and reports losses nearby.
- `Landmarks` (debris.js): scanned rocks, driftwood and big shells placed from the world seed; they add obstacles and cover.
- `game.players` exists (local first); `game.worldSeed` seeds dressing; new code takes target lists, not "the player".

- Phase 1 remaining: swap in props kit, rocks/driftwood/shell scans; new turtle parts; gull and crab models and a
  rewritten beachLife (no people); dune line (sea oats, fence, nest stakes); shoreline (camera above swash, foam lines);
  sparkle on sand; then judge rounds (5+) with fresh image-only subagents against .ref.
- Water notes for later phases: the surf has no real breaker shape; sea looks hazy from the beach.

## Numbers

(frame times per tier go here)

## Known problems

(none logged yet)
