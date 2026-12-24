# Hand-over: the shipwreck in the game (`src/world/wreck.js`)

The level artist's freighter (`tools/notes/wreck.md`) is in the scour basin: solid, breathable in seven places,
lit from its vertex data, with the sun in shafts through its hatches and reef life on its lit side.
This note is for whoever wires gameplay to it or tunes the light around it.

## Files and lines

| Where | What |
|---|---|
| `src/world/wreck.js` | everything: `export class Wreck` |
| `src/main.js` | 3 lines marked `// [wreck]`: import, `new Wreck(S, { seed, sand, depth })` + `await load(tier)`, `update(dt, camPos)` |
| `src/player/player.js` | 2 lines marked `// [wreck]` in `updateSwim`, after the rock colliders: `collide(...)` and `breathe(...)` |
| `src/core/bench.js` | 10 spots marked `// [wreck]` and one line in `setupSpot` that turns ship-space spots into world space |

Constructor options: `seed` (the world seed), `sand` (the terrain material, for the sand bank), `depth` (the opaque
scene's depth texture from the ScenePass, so shafts fade into what they touch). All three are optional.

## Where she lies, and two things the terrain could do better

Root transform: origin at (`WRECK_SITE.x`, `WRECK_SITE.floor + yOffset`, `WRECK_SITE.z`), yaw about Y, then the list about
her own Z (+X, port, goes down). `yOffset` is fitted at load: the smallest lift that keeps the basin sand under every
floor of the lowest rooms. With the terrain as it is today that is **1.01**.

Why a lift at all: the list drops the port floors 0.4 to 0.9 below keel level, so with the keel on a flat basin the sand
came up through the port third of both holds, the stokehold, the boiler room and the engine room (246 of 836 floor
samples), brightly lit and rippled with caustics inside dark rooms. Lifted, the starboard hull foot would hang 0.1 to
0.8 above the sand. Two things in the module close that gap:

- **A sand bank** (`buildBank`): sand drifted against the hull where its foot is not buried, 0.7 above the foot at the
  plate and running out over 3.6 units into the seabed. 1,154 triangles, drawn with the terrain's own material, solid in
  `collide`. Where the foot is buried (the whole port side) it stays under the terrain and is not built.
- **Loose wreckage settles** (`settle`): the artist laid the boiler, davit, fallen mast, plates, funnel and anchor on a
  level seabed. With the list the starboard pieces floated up to 1.5 and the port ones sank up to 1.6. Every vertex of
  the debris, brass, machinery and cargo meshes that lies outside the hull (and below 7 units) is moved straight up or
  down onto the real sand (or the bank), and so are the `debris` collision boxes, the growth anchors on them and the
  two outdoor treasure spots.

Both read `groundHeight` at load, so they follow any change to the basin. **For the lead (terrain.js):** the cleanest
fix is to tilt the basin floor with the ship inside her footprint: about `floor - 0.156 * lx` where `lx` is the
ship's port coordinate, for |lx| < 13 and along her length, blended out over 10 units. Then `yOffset` falls to about
0.1 on its own and the bank disappears under the sand. Nothing in the module needs editing for that.

## What the lead can call (all world space)

| Call | Returns |
|---|---|
| `ready` | true once loaded |
| `collide(pos, radius, vel, prev)` | pushes a sphere out of the 371 boxes, the door and the sand bank; slides `vel`; true if it touched. `prev` (where the sphere was before the step) makes it sweep in steps of at most half a radius, so nothing fast can skip a plate. If a squeeze cannot be solved she is put back at `prev` |
| `clearCamera(from, to, out?, pad = 0.3)` | the farthest point from `from` toward `to` that keeps `pad` clear of every plate |
| `airAt(pos)` | `{ name, surfaceY }` or null |
| `breathe(player, size)` | the player hook: clamps her under the pocket surface, true when she is up at it |
| `inside(pos)`, `roomAt(pos, pad = 0)` | room record or null: `{ name, dark, fish, nearestAir, center (world), size (across, up, along), min, max (ship space) }` |
| `nearestAir(pos)`, `nearestExit(pos)` | `{ target, path, dist }` along the nav graph (Dijkstra from every node in a straight clear swim of `pos`). Gated links count only while the door is open. `nearestAir` also has `pocket` |
| `pathTo(from, to)` | `{ target, path, dist }` to any point, for hint trails |
| `setDoor(k)`, `door`, `doorOpen` | 0 closed to 1 open: turns `door_sealed`, swaps the collision box past 0.5 |
| `treasure` | 18 of `{ id, pos (world), local (ship space), room, hint }` |
| `rooms`, `air`, `exits`, `growthAnchors` | rooms as above; pockets `{ name, surfaceY, center, min, max }`; exit node positions; anchors as dressed `{ pos, normal, kind, size, lit, mesh }` |
| `doorPos`, `choirPos` | the sealed door, and open water at the break level with the bridge, in sight of the door |
| `toLocal(v, out?)`, `toWorld(v, out?)` | **functions** (as `wreckHunt.js` calls them), in place unless `out` is given. The matrices are `matLocal`, `matWorld` |
| `darkness`, `indoor` | 0..1, smoothed, for the camera: how dark the room around it is, and whether it is inside at all |
| `uniforms.uDim.value` | 1 = shafts, sun pools, motes and pocket glow at full strength, 0 = out |
| `selfTest(radius, speed, dt, samples)` | the checks below, returns the counts |
| `spot(S)` | bench only |

`populateWreck(game.wreck.rooms)` in `creatures/fish.js` takes the room records as they are.

## Air pockets

The pocket boxes are level in ship space, but trapped air has a level surface in the world. With the list the air
gathers on the high (starboard) side, so each surface is the level plane through the starboard foot of its box, raised
to the head of any opening on that side of the room (the air would have left through it). Toward port the plane climbs
to the ceiling: the wheelhouse pocket loses its last 0.8 there, the others keep their whole plan. `airAt` answers
inside that plan from 2.5 below the surface up to the ceiling. The sheets are one mesh (504 triangles): a slow ripple, a
mirror at a slant, a window to the lit ceiling straight overhead. A soft column of bounced light hangs under each
(it rides in the shaft draw call and fades beyond 20 units) and ten bubbles climb to each surface.

## Light

- **Vertex data.** R (sky) scales the sun by `smoothstep(0.16, 0.66)` and the ambient light by a curve with a floor of
  0.11. Caustics (0.5) are scaled by R, so there are none indoors. G is silt, B is encrusting growth (pink coralline,
  olive turf, ochre and pale calcareous crust in ragged colonies, more on faces that look up). All noise is world space,
  read from one 64 cubed volume texture: hashing it per pixel cost 5 ms more a frame.
- **Sun pools.** The two hatch beams, the five side beams and (High) the four widest pinholes are cylinders in the hull
  shader: where one lands, the plate gets the scene's directional light again, rippled. `uniforms.uPool` (1.7) scales it.
- **Lamps.** Point lights are not the sky, so they are exempt from R: the camera fill light (`atmos.fill`) lights the
  rooms like a torch. On the wreck's materials it counts for up to 2.3 times as much where R is low, and it is evened
  out (`c / (1 + 0.9 c)`) so a plate close to the lens does not burn white.
- **Haze.** Fog inside a dark room is wrong twice over: there is no daylight in that water to scatter. While the camera
  is indoors the wreck's materials take the in-scatter part of the fog out again (the fading stays), by `uInside`
  = `indoor * 0.72 + darkness * 0.42`. This is done by running the fog chunk twice, so it follows whatever the fog is.
- **Shafts.** 72 beams and 7 pocket glows in one instanced draw call: camera-facing ribbons whose brightness follows
  the chord through a round beam, with streaks from noise fixed in the beam's own space. They take the scene sun's color
  and strength, fade below a sun height of 0.45 (gone at 0.1), fade seen end on, with distance, when the camera is
  outside the ship, and over the last 0.6 in front of any surface.
- **Motes.** 1,700 points (900 Medium, none on Low): half seeded in and around the big beams, half through the rooms.
  They are lit by the same beam cylinders, so they are all but invisible until they drift into the sun.

**For the lead, three things only you can dim** (the captures in this note were made with the first one applied):

1. The screen-space shafts add sun haze along every view ray, also through the dark rooms. One line after the shaft
   color is set in `updateWorld`: `u.uColor.value.multiplyScalar(1 - 0.95 * this.wreck.darkness)`.
2. The turtle, fish and drifting life inside are lit as if in open water. `wreck.darkness` (camera) or
   `roomAt(pos).dark` (any point) is what to dim them by.
3. Marine snow, the ghost net of chapter IV and ambient jellyfish wander into the rooms. `wreck.inside(pos)` tells.

## Small things

120 rusticles and dead cables (60 Medium, none on Low) hang plumb under the ceilings of the rooms, one instanced mesh of
20 triangle cones in the hull material, seeded, never through what stands below them.

## Growth

311 of the 340 anchors on High (199 Medium, 102 Low), 14 instanced meshes from `reef_plants.glb`. Species by anchor
kind, light and size (`pickGrowth`); an anchor's size sets the colony's height, clamped to 0.45 to 1.15 of the natural
size at M = 2.1. Heavy meshes are rationed (14 sea fans, 4 barrel sponges, 6 anemones, 6 tunicate clusters) and a
triangle budget (215,000 High, 125,000 Medium, 60,000 Low) swaps the least of the lit anchors for a tuft of algae and
leaves the least of the dim ones bare. Sway is COLOR_0.R squared in the vertex shader. Light per instance from the
anchor's `lit`. Colors are pulled 45 percent toward grey-green and darkened, as they are at 20 to 30 meters.

## Measured

Counted over the wreck's own objects with the camera's frustum (the renderer's own count mixes in everyone else).

| Tier | Draw calls | Triangles in view | Growth |
|---|---|---|---|
| High | 22 to 27 | 306,000 to 320,000 | 311 instances, 214,747 triangles |
| Medium | 20 to 25 | 214,000 to 229,000 | 199 instances, 124,377 |
| Low | 15 to 23 | 140,000 to 162,000 | 102 instances, 59,068 |

Same numbers at `wreckWide`, `wreckApproach`, `wreckOverDeck` (27 calls, 320,400 on High, which is everything she
has) and inside the forward hold (24 calls, 317,900). Medium: 25 calls, 228,700 and 22 calls, 218,100. Low: 23 calls,
161,900 and 20 calls, 158,700. The budget was 40 calls and 350,000. GPU time for the wreck alone at 1440 x 900 on High: about 2.5 to 3.5 ms where the hull fills the
frame (timer queries, best of four; other agents were capturing on the same GPU, so take it as a rough figure).
The wreck casts no shadow-map shadows (that pass would draw its 101,000 triangles a second time; R is the shadow).

`game.wreck.selfTest()` (radius 1.2, speed 12, dt 1/30, 2,000 seeded points), all with the seabed as the player has it:

- 386 nav links swum end to end (378 with the door closed, 8 gated with it open): 0 blocked, 1 grazed.
- 1,993 random starts inside rooms, 45 steps each in a random direction (7 more were crevices too tight for the
  sphere and were skipped): 0 steps ended inside a solid, 0 steps crossed a plate, 0 walks ended in the sealed cabin.
- The sealed cabin, pushed at from the chart room for 4 seconds: stops at x = -1.35 with the door closed (the door face
  is at -0.15), reaches x = 3.0 with it open.
- The same sweep with a 0.25 sphere at 12 and a 0.9 sphere at 26 units per second: the same zeros.
- Never stuck: from every room center `nearestAir` and `nearestExit` return a path, and swimming it with the collision
  on arrives (22 rooms, door closed and open). Longest swim to air 14.3, to open water 13.9.
- Air: at all 7 pockets, at two sizes, the player hook took breath from 0.2 to 1.0 in three seconds and held her at
  exactly `surfaceY - size * 0.3`.

## Capture spots

`wreckApproach`, `wreckBow`, `wreckOverDeck`, `wreckBreak` outside; `wreckHold1`, `wreckBoiler`, `wreckEngine`,
`wreckCorridor`, `wreckWheelhouse`, `wreckAir` inside. Each has `wreck: { at, look }` in ship space. The interior ones
use growth 0.3: below about 0.25 chapter IV pushes a small turtle back out of this zone, and a larger one puts the
third-person camera in a wall (it is 4 units behind her). The rig does not use `clearCamera` yet.

## What still looks fake

- **The hull form.** Vertical sides and a wedge of a bow (the artist's note says so too). Growth and haze help; from the
  bow quarter it is still the weakest view.
- **Sun pools are round** where the hatch is square, and their edge is soft noise, not the shadow of the coaming.
- **Light inside is the lamp at the lens.** It reads like a diver's torch, flat from where the camera is. A dim bounce
  from the lit pools onto the walls around them would be truer.
- **Sea fans on machinery** stand a little too proud (two on the windlass). Wall anchors lean out 22 degrees and up.
- **The air sheets** have no meniscus line where they meet the walls, and nothing breaks them when she surfaces.
- **Rusticles are plain cones** in twos and threes, dark and easy to miss. They do their job as a scale cue under the
  lamp, no more.
- **Under the lowest floors** there is a black void at the break (the double bottom, R = 0). True, but stark up close.
