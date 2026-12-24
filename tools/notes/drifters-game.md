# Hand-over: drifters in the game (jellyfish, sargassum, food and plastic visuals)

Tag `[drift]`. Files: `src/creatures/jellies.js` (new), `src/world/kelp.js` (rewritten), `src/creatures/food.js`
(a drawn layer added, `AmbientJellies` removed), marked lines in `src/main.js` and `src/core/bench.js`.
Everything is drawn from `reef_drifters.glb`, `reef_plants.glb` and `reef_animals.glb`. Nothing else was touched.

## Jellyfish: `src/creatures/jellies.js`

```js
import { Jellies } from './creatures/jellies.js';
this.jellies = new Jellies(scene);
await this.jellies.load(tier, worldSeed);              // builds the default sea (20 swarms on High)
this.jellies.update(dt, time, camPos, playerPosOrNull); // every frame; time must be the game time (U.uTime)
```

- `addSwarm({ kind, count, center: [x, z], radius, depth: [yMin, yMax], scale, glow, seed, speed, far, surface })`
  or `{ ..., path: [[x, z], ...] }` for a stream that drifts along a path and wraps by fading at its ends.
  `kind`: `moon | cannonball | nettle | comb | salp | manowar`. `scale` is times real size (a number or
  `[smallest, largest]`). `glow` 0..1 is how much the swarm lights up in the dark. Returns the swarm
  (`.index`, `.n`, `.pos` Float32Array of world positions, `.scale`, `.note`). Calls made before `load` are queued.
- `nearest(pos, maxDist = 6)` returns `{ id, pos, kind, note, dist }` or null (the object is reused).
  `note` is 0..4 in the trench (0 = the biggest fifth of the animals = the lowest note), -1 elsewhere.
  `id = swarm.index * 1024 + animal`, stable for the session and the same for both players in co-op
  (placement is seeded by the world seed).
- `touch(id)` makes that animal flash (about 1.5 s) and sends out one expanding ring. Returns the same record.
- `lights(camPos, n = 4)` returns the n glowing animals nearest the camera, nearest first:
  `[{ pos: Vector3, color: Color, power }]`. `power` is 0 for unused slots and wherever it is not dark;
  in the trench it runs about 0.3 to 3 (bigger animal, mid beat, or just touched = more). Reused objects.
- `glow` (read) is the darkness the glass glows by: it follows `gloomAt(camera)` with the same lag as
  `atmos.gloom`. Set `glowOverride` to a number to force it (null hands it back). `uGlow` is the shared uniform.
- `trench` is the list of the three trench swarms (moon, comb, nettle).
- Where every animal is comes from the game time alone (no stepping), so far swarms cost nothing and two
  players see the same sea. Only the push away from the turtle and the flash are local state.
- `glassMaterial(src, opts)`, `glassGeometry(src, cap)` and `JELLY_KINDS` are exported: the food module draws
  its edible jellies, the tunicates, the salps and the plastic film with the same glass.

How it is drawn: one patched standard material (`std`, key `jelly`), alpha blended, depth write off, single
pass, double sided. Opacity = atlas alpha (pigment) + fresnel times wall thickness (COLOR_0.A) + a little wall.
Light: the scene lights, lifted at the rim; sun scattered through the body (strongest looking toward the sun);
caustics at a quarter strength; specular cut to about an eighth. Glow: emissive, rim mask (COLOR_0.B) plus a
faint whole bell term plus warm pigment, times the swarm's `glow` times `uJGlow` (or depth below 70, for the
escarpment). Each beat flares the margin. Instances are sorted back to front per swarm every frame while the
swarm is within 60 units. Moon jellies switch between `jelly_moon` (the nearest 32) and `jelly_moon_small`.
A third, depth-only draw of the moon jellies (cheap mesh, cut at 10 percent opacity, after the glass and the
halos) exists only for the depth of field: without it the lens blurs a jelly as if it were the far water.
Halos and touch rings are one instanced additive draw (`jellies.halos`), faded by the water column uniforms.

The pulse is in the vertex shader (`jBeat`): squeeze for 22 percent of the beat, release to 66 percent, then
a rest. The squeeze starts high on the bell and reaches the margin late (COLOR_0.G), the margin moves in and
under while the top lifts, the normals lean with it; arms and tentacles follow in a wave down their length
(COLOR_0.R). The body rises on each squeeze and sinks between (CPU, `bobAt`). Comb jellies do not pulse: their
rows run a rainbow wave by day and glow in the dark.

The trench river: 220 animals on High (172 moon jellies of which 23 percent are tiny ones high up, 37 comb
jellies, 11 sea nettles) on a spline through `TRENCH.pts`, drifting toward the wreck at about 0.3 units a
second. The seabed is sampled once across the path (`buildStream`), so nobody asks `groundHeight` per frame.
One winding lane 1.9 units in radius stays clear about 2.7 above the floor.

## Sargassum: `src/world/kelp.js`

`createKelp(scene)` still returns `{ update(camPos, range) }` (plus `load`, `group`, `state`), and main still
calls `this.kelp.update(camPos, floraRange)`. New: `await this.kelp.load(tier, worldSeed)`. Nothing else
imports from `kelp.js`. The kelp plants are gone.

- 1,273 mat tiles in 7 windrows and 8 rafts over z -424 to -716 (one raft is fixed at x -30, z -470, on the
  way out from the beach), 46 stray clumps over the reef and the open Gulf, 1,115 loose fronds under and
  between them, 275 residents (frogfish, crab, shrimp) tucked into the thicker tiles.
- Three levels of detail, refilled when the camera has moved 1.2 units: the full mat within 9 units, the
  clump cards alone (464 triangles) to 46, then four tiles drawn as one double-size card set. 9 draws at most.
- The mats ride the swell: the vertex shader displaces them with the same Gerstner sum as the water mesh.
  **`SWELL` is copied from `water.js`** (it is not exported there). If the swell changes, change both, or
  export it and import it here.
- Back light: looking up at the weed, thin parts (COLOR_0.R high) glow amber toward the sun, the tangled
  middle stays dark. Material key `kelp_sarg` (so it casts no sun shadow).

## Food and plastic: `src/creatures/food.js`

Gameplay, counts, zones, `items`, `meshes`, `types`, glints and every method are as they were. The old
per-type InstancedMeshes are now the ledger: still written every frame, still read by `handleEat` for the
burst color, but taken off the scene once `await food.loadKit()` has run. A second set (`food.kit[type]`,
one mesh per variant) is refilled each frame from the ledger with the living items near the turtle, scaled
to the kit. If the kit fails to load the old shapes stay.

| Type | Drawn as |
|---|---|
| seagrass | `seagrass_turtle_a`, `seagrass_manatee` |
| algae | `algae_caulerpa`, `algae_red` on the bottom; `sargassum_frond_b` when adrift |
| crab | `crab_blue`; `sargassum_crab` when it is up in the weed (Sargassum Line, off the floor) |
| shrimp | `shrimp_pink` |
| conch | `conch_queen`, `conch_fighting` |
| jelly | `jelly_moon`, the jelly glass |
| sponge | `sponge_tube_yellow`, `sponge_vase_azure` |
| squirt | `tunicate_cluster` on the bottom; `salp_chain` when adrift (salps are drifting tunicates) |
| plastic | `plastic_bag_drifting` (3 in 8, beats like a bell), `plastic_bag_torn`, `six_pack_ring`, `bottle_plastic`, `balloon_with_ribbon` |

Sizes: an item of middling size on the reef is real size (2.1 units a meter). The game has always scaled food
up with the zone (1.6 in the Sargassum Line, 2.2 in the open Gulf, 2.6 on the escarpment): that rule is
untouched, so far out the crabs and conchs are two to three times life size.

## Left as it was, on purpose

- Food placement. The open Gulf still hangs its "floor" types (crab, sponge, conch) in mid water
  (`y = rand(-40, -4)`), and `ensureNear` still lifts crab, shrimp, algae and squirts into the weed in the
  Sargassum Line. Squirts and crabs have a drawn form that suits (salps, the sargassum crab). A sponge or a
  blue crab adrift in the blue does not. Fixing it means changing where food spawns, which is gameplay.
- Food is also placed inside the trench and the basin (`siteMask` is not asked). Same reason.

## What I measured (High, my meshes only, submitted not culled)

Counted by summing `count * triangles` over every visible mesh of `jellies.group`, `jellies.halos`,
`kelp.group` and `food.kit[*][*].mesh` plus the glints (so an upper bound: no frustum culling taken off).
Draw calls / thousand triangles:

| Spot | High | Medium | Low |
|---|---|---|---|
| `jellyTrench` (in the trench) | 24 / 214 | 23 / 150 | 20 / 85 |
| `trenchMouth` | 27 / 172 | 27 / 128 | 22 / 83 |
| `jellyRim` | 22 / 202 | 22 / 142 | 19 / 86 |
| `jellyBloom` (in a bloom) | 17 / 170 | 17 / 128 | 14 / 89 |
| `sargUnder` (under the weed) | 29 / 156 | 28 / 112 | 26 / 82 |
| `sargSide` | 23 / 91 | 23 / 78 | 23 / 68 |
| `kelpUnder` | 23 / 189 | 23 / 133 | 21 / 83 |
| `reefFloor` | 19 / 81 | 19 / 66 | 19 / 57 |
| `deep` | 14 / 89 | 14 / 74 | 11 / 57 |

CPU per frame in the trench on High: jellies 0.05 ms, the food draw layer 0.01 ms, the weed refill 0.01 ms
(and that one only runs when the camera has moved). Full playthrough on High: `state: results`, `errs: []`.

## What still looks fake

- The trench glow follows the darkness at the camera (as briefed), so from the rim the river below does not glow.
- A moon jelly swaps between its two meshes at about 15 units times its size: the gonad tubes appear in one frame.
- The depth-only pass gives near jellies a slightly etched edge under the depth of field, and it exists only
  for moon jellies: nettles, comb jellies and salps against open water still soften with the far background.
- Far mats from below are flat clump cards: a dark ceiling with gold at the thin edges, hazed by the shafts.
  The shafts pass does not know about the rafts, so there are no shadows under them and no gaps of light between.
- From straight above, the big cards of a mat read as flat (a kit limit).
- Food scale and placement far out (see above). The yellow tube sponge is very saturated under shallow light.
- The sargassum residents are 4 to 8 cm: they are there, but only a player who stops and looks will find one.

## Shared lines

`src/main.js`: the two imports (Food without AmbientJellies, Jellies), `new Jellies(S)`, three awaits after
`boats.loadModels()` (`jellies.load`, `kelp.load`, `food.loadKit`), and the `jellies.update(...)` call.
`src/core/bench.js`: spots `jellyTrench`, `jellyRim`, `jellyBloom`, `jellyClose`, `sargUnder`, `sargSide`.
