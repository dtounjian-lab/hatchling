# Hand-over: the seabed in the game (reef dressing)

The prototype tube corals and lumps are gone. The seabed is now Gulf hard bottom: limestone ledges breaking out
of rippled sand with everything that lives on them, turtle grass meadows in the shallows, darker outcrops under
the Sargassum Line, a limestone canyon for the trench. Dense on the rock, bare between. Nothing is committed.

| File | What |
|---|---|
| `src/world/reef.js` | the layout (where every rock and living thing goes) and the `createReef(scene)` object |
| `src/world/reefkit.js` | the kit loader, the reef materials (sway, retract, cut-outs, limestone), detail levels, far pictures, the instance streams |
| `src/main.js` | one line, marked `// [reef]`: `await this.reef.load(tier, worldSeed, { terrain, camera, players, renderer })` |
| `src/core/bench.js` | nine spots, marked `// [reef]` |

## API

```js
const reef = createReef(scene);            // empty group, safe to update before it has loaded
await reef.load(tier, seed, { terrain, camera, players, renderer });
reef.update(camPos, range);                // every frame, as before
```

- `reef.solids`: `[{ x, y, z, r, tag }]`, 440 spheres over the big rock (every one has r of 1.5 or more). `tag` is
  `reef`, `kelp`, `trench`, `arch`, `slope` or `deep`, so a group can be left out. The same on every tier.
  Nothing reads them yet: the old `addCollider` calls are gone with the old rocks. To use the existing
  `colliders.js`: `for (const s of reef.solids) addCollider(s.x, s.y, s.z, s.r)`. The arch is a row of spheres
  around the hole, never in it (the hole is 7 units wide and 4 high inside).
- `reef.places`: `{ firstLedge, arch, spongeGarden, plumeField }`, each `{ x, y, z }`. These four are at fixed
  coordinates whatever the seed: (4, -113), (-46, -238), (58, -300), (-20, -374).
- `reef.forms`: every formation, `{ x, z, r, name, zone, mix }` (35 on the reef, 20 under the Sargassum Line, the rest are
  the trench walls).
- `reef.surface(x, z)`: the height of the seabed as it is drawn. This is not `groundHeight`: the terrain mesh has
  cells up to 4 units wide, and between its vertices the two differ by up to about 0.4. Anything that must sit on
  the sand should use this one.
- `reef.rockY(x, z)`: the top of the reef rock at a point, or -1e9 where there is none (for food, fish or anything
  else that should stand on, or keep off, the ledges).
- `meadowAt(x, z)` (a named export of `reef.js`): 0 to 1, where the seagrass beds are.
- `reef.stats()`: `{ calls, tris, inst }`, what the reef is drawing this frame.
- `reef.turtles`: the players array handed to `load`. Worms and anemones pull in near the first two. Set it to
  null to stop that.
- `reef.buildMs`: time spent laying the reef out (about 150 ms; loading the models is on top of that).

Without `terrain` the reef falls back to `groundHeight` and has no rock skins (things will float or sink a
little). Without `camera` nothing is culled to the view, only by distance. Without `renderer` there are no far
pictures and the far reef is thinned instead.

## What is where

- **Seagrass**, z -20 to -80: about 45,000 tufts on High (turtle grass, some grazed, manatee grass in its own
  beds) in soft-edged beds cut by sand channels, bare on the bar where the swell breaks. Under them a green skin
  on the sand, so a bed reads as a bed from above and from far away. Conchs, whelks, cushion stars and scallops
  at the bed edges.
- **Sand plain**, z -80 to about -100: left bare on purpose.
- **The first ledge**, (4, -113): eight slabs in a line, scarp facing the shore so it is the first thing seen
  coming out. Urchins and an octopus under the lip.
- **The arch**, (-46, -238): a tall ledge (about 2 m) with a swim-through. The hole runs along z.
- **The sponge garden**, (58, -300): low hard bottom with barrel, tube, rope and vase sponges.
- **The plume field**, (-20, -374): low hard bottom under a stand of sea plumes.
- **31 more formations** between z -128 and -408 from the seed: ledge lines that follow the lie of the seabed
  with the scarp downhill, short broken ledges, patches of flat hard bottom. Each has its own character (whips,
  plumes, sponges, fans or mixed) and most carry a patch or two of stony coral (two kinds per formation).
  Elkhorn and staghorn only above z -170, one or two on a ledge.
- **Under the Sargassum Line**, z -440 to -706: 20 lower, greyer outcrops with sea whips and a few sponges, none
  within 18 units of the site mask.
- **The trench**: rim ledges whose lips hang over the drop, shelves stepping down both walls, and the walls
  themselves skinned in rock from foot to rim. The floor is clear. Nothing within `WRECK_SITE.r + 12` of the
  wreck. Everything else keeps out of `siteMask > 0.3`.
- **The slope and the escarpment**: 16 and 34 big dark blocks, bare.

## How it is drawn (and why)

- **Rock** is one material: the `rock_reef` and `rock_coast` texture sets projected from three sides, with algal
  turf, coralline crust and banked sand painted by world position. It covers the slabs (made in code: an
  overhanging lip, an undercut, a foot, a skirt that goes on below the sand), the arch (made in code), the two
  scanned boulders (`rock_a`, `rock_c`, reduced to about 600 triangles) and the rubble (a small stone made in
  code). The scanned boulders' own desert textures are not used.
- **Rock skins**: around every formation the seabed itself is skinned in the same limestone, dissolving into the
  sand at a ragged edge. This is what stops a slab looking dropped on the sand. The skin's triangles are pieces
  of the terrain mesh's own triangles (same lines, same diagonals), so it lies exactly flush. If the terrain
  grids change size the skin follows, because it reads them from the terrain meshes. It needs the first child
  meshes of `terrain.group` to stay plain grids.
- **Streams**: every kind of thing is one `InstancedMesh` whose instance buffer is refilled from per-cell blocks
  as the camera moves and turns (cells of 22 units, and of 3 units for things only drawn close by). Draw calls
  are therefore the number of kinds in view, not kinds times chunks. Nothing here casts shadows (they receive).
- **Detail levels**: within 13 units (11 on Medium, 9 on Low; half that for grass) a thing is its model. Beyond,
  it is three flat pictures of itself (front, side, top) taken once at load into one atlas, all kinds in one
  draw call, 6 triangles each. The two trade places through a dither three units deep. Stony corals are the
  scans reduced to about half their triangles, with their own textures and a living tint over the bleached
  skeleton.
- **Motion** is in the vertex shader from COLOR_0: the surge leans everything along the coast and back over 7
  seconds, tips most, each stem a beat off its neighbor. Worms, feather dusters and anemones pull in when a
  turtle comes within about 1.2 + 1.7 x her size. Animals stir (antennae, spines, eye stalks), the octopus
  breathes.
- **Cut-outs** (sea fan, plumes, blades): a plain alpha test near, and from the second mip level on, coverage
  through a fixed screen pattern, so a distant fan is an even veil rather than crawling dots. The composer has
  no multisampling, so alpha to coverage was not an option.
- **Color**: every pigment is pulled toward grey in the shader and tinted per instance from a palette of tans,
  olives, rusts and purple-greys. The kit's reds and blues (rope sponge, vase, fan, plume) are pulled further.
  Only the azure vase glows, faintly.
- **Tiers**: Medium draws 60 percent of the life, Low 30 percent (ambient animals 50), with shorter ranges,
  smaller textures and no retraction or translucency on Low. Rock that carries life or a solid is the same on
  every tier, so the solids and the layout match between players. The tier is read once, in `load`.

## Measured (High, 1440 x 900, reef alone)

| Where | Draw calls | Triangles |
|---|---|---|
| `reefFloor` | 27 | 206,000 |
| over the grass (`reefGrassTop`) | 16 | 155,000 |
| first ledge | 30 | 247,000 |
| sponge garden, from above | 27 | 278,000 |
| plume field, from above (the densest) | 24 | 306,000 |
| arch | 15 | 70,000 |
| trench wall | 24 | 148,000 |
| hard bottom under the Sargassum Line | 20 | 117,000 |

Medium: 13 to 29 calls, 67,000 to 170,000 triangles. Low: 13 to 25 calls, 61,000 to 109,000.
The old reef at `reefFloor` was 135 calls and 4.3 million triangles.
Frame cost with the reef on and off (GPU timer, headless): +0.5 ms at the first ledge, +1.2 ms at the sponge
garden, +3.7 ms over the grass (blades are overdraw).

## What still looks fake

- The slabs are smooth where they should be pitted and broken: the texture carries the detail, the silhouette
  is a little like clay. From directly behind, a ledge on level ground is a low ramp with not much to say.
- Sea whip B (the candelabra) reads as bare twigs at a distance. Tube sponges read as planks in flat light.
- The far pictures have no shading of their own side to side, so a barrel sponge flattens a little as it hands
  over at 13 units. Looking straight down on a field from above is the worst case.
- Seagrass up close and from above is tufts on sand with gaps. The green skin under it helps from a distance
  but is a dither, visible if looked for.
- Hard bottom under the Sargassum Line is dim and sparse. It is meant to be sparse, but in the fog there it is
  easy to swim past without seeing it.
- Nothing casts a shadow, and the lens is not kept out of the rock (the rock dissolves around it within a
  unit, and from inside a slab its far faces show). Wiring `solids` into the camera would fix the second.
- The kit's sea fan had square shoulders: its sheet is trimmed in code to a ragged half-round, which leaves a
  few rib ends bare at the rim.

## Things to know

- The layout runs on seeded generators only, so one browser gives one reef for one seed. Placement compares
  noise against thresholds, so a different JS engine could in principle round one comparison the other way.
- Rock, life, grass and animals each draw from their own generator: changing how much life a formation gets
  does not move the rock or the bench spots. Changing anything in the rock layout does.
- A quality tier that changes during play is not followed: the reef stays as loaded.
- `tools/notes/reefkit.md` lists `sponge_barrel` and the others at real size. The game scales by 2.1 units per
  meter and then per kind (sea plumes up to 2.3 times, whips to 1.9), so they stand taller than the rock.
- Capture: `node tools/shot.mjs --url "/?ch=3&q=high" --eval "await H.spot('reefFirstLedge'); H.step(2); await H.shot('a', 1280); return game.reef.stats()" --out .shots/reef`.
  For a free camera use the rig, not the camera object (the fog and the shafts follow the rig):
  `game.rig.override = { pos, look, lambda: 60, follow: 60 }; H.step(0.6)`.
