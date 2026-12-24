# Hand-over: the shipwreck (level artist)

One explorable wreck for the underwater half: a small coastal freighter of the early 1900s, upright on sand,
broken amidships, about a century under water. Built headless in Blender 5.3.1 from one layout description that
produces both the collision boxes and the visual mesh, so the two cannot drift apart.

| File | Size | What |
|---|---|---|
| `public/assets/models/wreck.glb` | 2.23 MB | 100,964 triangles, meshopt + WebP, 2 texture sets |
| `public/assets/models/wreck.json` | 97 KB | 371 collision boxes and all gameplay data |
| `tools/notes/wreck-map.png` | 155 KB | side cutaway and four deck plans, drawn from the JSON |
| `tools/blender/wreck.py` | | the build (JSON, GLB, check renders), re-runnable |
| `tools/blender/wreck_check.py` | | the validator, plain Python, about 5 seconds |
| `tools/blender/wreck_map.py` | | redraws the map (plain Python + Pillow) |
| `tools/blender/wreck_lib/` | | `layout.py` (the ship), `data.py` (nav, growth, shafts, JSON), `plates.py`, `props.py`, `geo.py`, `textures.py`, `scene.py` |
| `tools/blender/out/wreck/` | | 23 check renders and `sheet.jpg` (gitignored) |

Rebuild everything: `blender -b --factory-startup --python tools/blender/wreck.py` (about a minute).
JSON only, no Blender: `python3 tools/blender/wreck_lib/data.py`. Validate: `python3 tools/blender/wreck_check.py`.
To change the ship, edit `wreck_lib/layout.py`, rebuild the JSON, run the validator, then run the full build.

## Space and scale

- Ship local space: **+Z toward the bow, +Y up, +X to port**, origin on the seabed under the midship break. Units are game meters.
- Built **level**. The game applies the 9 degree list to port (rotate the whole wreck about its Z axis so +X goes down) and
  must transform the player into ship local space before colliding with the boxes.
- 65.5 long at the seabed (z from -33.5 to 32), 67.2 over the raked stem head, 12 wide, decks 4.5 apart. That is a little
  over the 64 asked for: the crew quarters needed the room. Bounds in the JSON also cover
  the debris field (anchor at z = 39, davit at x = -11.5, funnel and rolled boiler to x = 10.3).
- The stern half sits on the axes. The bow half is shifted 2 units to starboard (x = -2 is its centre line) and 0.5 lower.
- Hull plating runs down to y = -1.5 (stern) and -2.0 (bow) so the list never lifts it clear of the sand. Inside, the floors
  are at y = 0.5 (stern half) and y = 0.0 (bow half). Keep the seabed terrain below those inside the hull.

## Layout walkthrough (see `wreck-map.png`)

Levels in the stern half: lower floor 0.5, 'tween deck 5.0, main deck 9.5, bridge deck 14.0, wheelhouse roof 19.0.
The bow half is the same minus 0.5.

**Stern half, from the break going aft**
- `stokehold` (lower level): open to the break across its whole width. Spilled coal, a pipe run, ribs showing on the port side.
- `boiler_room`: one Scotch boiler still on its seat to port. The other rolled out and lies at the port end of the gap.
  Above the empty seat a **light well** rises through three decks to the funnel hole: sun reaches the boiler room floor.
  A ladder runs up it.
- `crew_corridor` ('tween deck): from the break aft, 3.6 wide. Three cabins open off it to port through **tight doors**
  (2.7 wide). `crew_cabin_a` is torn open to the break, `crew_cabin_b` holds an **air pocket** and connects to A through a
  collapsed partition, `crew_cabin_c` has a hull breach to open water. The starboard side is a solid coal bunker.
- `engine_room`: tall, both levels and up into the casing. Triple-expansion engine in the middle, catwalk remains,
  breaches on both sides (starboard low, port on the 'tween level), ribs showing to starboard. The casing above
  (`engine_room_casing`) has a door on each side at main deck level and an **air pocket** under its skylight.
- `shaft_tunnel`: the **tight squeeze** (2.7 x 2.7, 3.0 long) from the engine room aft to `shaft_well`, which rises into
  the `steering_flat`. The wide way to the same place is the door in the 'tween deck bulkhead.
- `steering_flat`: under the counter. Steering gear, a breach on the port quarter, a hatch up into the `stern_deckhouse`
  (**air pocket**, door to starboard).
- Bridge island, main deck level: `chart_room` to starboard (its front torn open to the break), `captains_cabin` to port
  (**the sealed room**, with an **air pocket**), `fidley_top` aft (the light well passes through it, door aft onto the deck).
- `wheelhouse` on top: two front windows, one each side, a door aft, a hatch down to the chart room, the wheel and
  telegraph, an **air pocket** under the roof above the window heads.

**Bow half, from the break going forward**
- `hold_2`: full height, torn open aft. Lumber tangle, barrels, crates. The hatch cover survives:
  `hold_2_hatch` is the inside of the coaming and holds an **air pocket**. Ribs showing on both sides let light in.
- `hold_1` and its `tween_gallery`: open hatch above, so sun pours in. Barrels, crates, a coil of cable, a breach low to starboard.
  A boom lies along the hatch. Two openings lead back into hold 2 (low to starboard, high to port).
- `chain_locker`: reached from the gallery by the **tight squeeze** through the collision bulkhead (2.7 x 2.7), or the
  wide way: down the hatch from the forecastle, or in through the breach on the port bow.
- `forecastle`: two doors onto the main deck, an **air pocket**, a hatch down to the chain locker. On deck: windlass,
  bollards, the brass bell, rails. Forward of the forepeak bulkhead the bow is solid in collision but drawn as bare ribs.
- Outside: rolled boiler, plates and a davit in the gap, the funnel and the mainmast on the seabed beside the stern half,
  the anchor on its chain off the starboard bow, propeller and rudder half buried under the counter.

**Ways in and out: 24.** The break (stokehold, corridor, cabin A, chart room, hold 2), hold 1 hatch, funnel hole,
six hull breaches, four wheelhouse windows and its door, two engine casing doors, the island aft door, the deckhouse
door, two forecastle doors.

**Air pockets: 7.** `engine_room_top`, `wheelhouse`, `captains_cabin` (behind the door), `stern_deckhouse`,
`crew_cabin_b`, `hold_2_hatch_cover`, `forecastle`. Each box bottom is the water surface inside. Every opening into a
pocket room tops out at or below that surface, and no modelled rust hole or bare-rib patch is cut above it. The
pinhole texture (see Materials) does not know about pockets, so a few pinpricks of light can show in a pocket ceiling.

**Tight squeezes: 5**, all optional (the validator blocks all five and every room is still reachable):
three cabin doors, the shaft tunnel, the chain locker manhole.

## wreck.json

Fields as briefed, plus a few helpers. All coordinates are ship local.

- `solids[]`: `min`, `max`, `tag` (hull, deck, bulkhead, machinery, cargo, debris), and `name` (which part made it).
- `doors[0]`: `door_sealed`. `hinge` [0, 9.5, -7.2], `axis` +Y, `closed` box, `openAngle` 1.75 rad (it swings into
  the cabin and stops clear of the doorway). Extras: `open` (a box for the swung door, if you want it to collide when open)
  and `room`.
- `air[]`, `rooms[]` (`dark` 0 to 1, `fish`, extra `nearest_air` = closest pocket along the nav graph, for hints).
- `openings[]`: `pos`, `normal` (out of the ship for exterior ones), `size` [across, along or up], `exterior`,
  extras `depth` (thickness of the wall, 3.0 for the tunnel) and `squeeze`.
- `shafts[]`: 72. `kind` is hatch (2, the hold 1 hatch and the funnel light well), side (5, big openings on the sun side),
  lattice (53, between beams and ribs), pinhole (12). `length` is how far the beam runs before it hits something.
  Hatch, lattice and deck pinhole beams use `sun` (0.22, -0.9755, 0). Side beams lean in at 30 degrees.
- `nav`: 172 nodes, 378 links, every link a straight swim with at least 1.32 clearance. Each opening has a node at its
  centre and one either side on its axis. `exit: true` marks the node just outside an exterior opening, `air: true` the
  node under a pocket (`pocket` names it). `gated[]` lists the 8 links that pass through `door_sealed`: add them when it opens.
- `treasure[]`: 18 spots: 10 in the stern half, 7 in the bow half, 1 in the gap. One is behind the door (`captains_desk`),
  two are outside (`ships_bell` on the forecastle deck, `rolled_boiler` in the debris field).
- `growth[]`: 340 anchors on decks, house walls, the outer shell and debris. `lit` (0 to 1) is how much sky the point
  sees. `size` is already capped by the room in front of the anchor, so nothing large lands in a doorway.

## wreck.glb

- Nodes: `wreck_hull`, `wreck_interior`, `wreck_machinery`, `wreck_cargo`, `wreck_debris`, `wreck_brass` (one mesh, one
  material each, material named like the mesh) and `door_sealed`.
- `door_sealed` is an empty node whose origin is the hinge. Rotate it about +Y by 0 to 1.75. Its two children are the
  door leaf (material `wreck_machinery`) and `door_sealed_wheel` (material `wreck_brass`).
- `wreck_brass` is an extra sixth mesh (bell, propeller, ship's wheel, porthole rims, valve wheels). It was not in the
  brief. Merge it into machinery in the game if you want five.
- Needs `MeshoptDecoder`. Extensions: `EXT_meshopt_compression`, `KHR_mesh_quantization`, `EXT_texture_webp`.
  **Mesh nodes carry a quantization transform**: use world matrices, do not assume identity.
- No tangents (three derives them). `gltf-transform validate` reports no errors.

**Materials.** Two procedural texture sets, both tiling, one tile = 4 x 4 units:
`rust` (2048, base colour with alpha, normal, ORM) on hull, interior, machinery, debris, and `wood` (1024) on cargo.
The meshes differ by `baseColorFactor` (interior 0.80/0.74/0.70, machinery 0.42/0.40/0.42, debris 0.90/0.86/0.78).
Brass is a flat factor with the rust normal map, metallic 0.55.
`wreck_hull` and `wreck_interior` are **alphaMode MASK, cutoff 0.5**: the alpha of the rust texture holds clusters of
pinholes where the plate has rusted through (1.3 percent of the area). Keep `alphaTest = 0.5` if you swap the shader.
Larger rust holes, portholes, tears and openings are real geometry.

**Vertex colour (COLOR_0, linear, per vertex).** GLTFLoader will switch `vertexColors` on and multiply these into the
base colour, which is wrong: read them in your own shader instead.
- **R = occlusion with a gentle top light bias.** 28 cosine weighted rays per vertex, 45 units long, against the whole ship.
  Rays that reach the sand count for half. Measured on `wreck_hull`: upward faces median 0.84 (open deck 1.0), open
  hull sides 0.6 to 0.8, undersides at most 0.34, inner skins near zero. Mean R: hull 0.30 (half its vertices are
  inner skins), interior 0.06. Multiply ambient light by it.
- **G = silt.** Upward faces, more in shelter and in corners, and banked against the foot of the hull below y = 1.3.
- **B = encrusting growth.** Follows light: high on the open decks and the outer shell, near zero deep inside.

**How the mesh is made.** Every plate is meshed by marching squares over a field in its own plane, so openings, rust
holes and torn edges are irregular outlines that follow the collision rectangles. Plating is two thin skins 3.5 cm
apart with the frames, beams and stiffeners standing behind it inside the 0.3 to 0.4 thick collision slab.
Torn edges curl up to 0.5 out of plane. A check of every plate vertex against the boxes finds none more than 0.53
from a solid (those are curled edges at the break and the stern rail).
A sphere of radius 1.3 passing through a rectangular gap never touches its corners, so torn openings are rounded by
up to 0.95 and doors by 0.3. That is why holes look organic while the collision gap stays a plain rectangle.

## Validator, final report

```
WRECK CHECK  public/assets/models/wreck.json
grid 0.5, sphere radius 1.3, limits: air 18, open water 12

0. Data
  [PASS] box budget: 371 boxes (limit 450): bulkhead 86, cargo 12, debris 21, deck 101, hull 135, machinery 16
  [PASS] every box has positive size
  bounds (-11.5, -2.0, -33.5) to (10.3, 19.0, 39.0), size 21.8 x 21.0 x 72.5
  [PASS] at least 14 ways in or out: 24 exterior openings, 19 interior
  [PASS] at least 6 air pockets: 7
  [PASS] at least 10 treasure spots: 18
  [PASS] growth anchors between 250 and 400: 340
  cells 61 x 47 x 162, reachable 352906 (door closed), 352955 (door open)
  [PASS] no interior water without a room name: 9823 interior cells, 22 rooms, 343083 open water cells

1. Reachable from open water (door closed unless noted)
  [PASS] room stokehold: 412 interior cells
  [PASS] room boiler_room: 328 interior cells
  [PASS] room engine_room: 1205 interior cells
  [PASS] room engine_room_casing: 272 interior cells
  [PASS] room shaft_tunnel: 6 interior cells
  [PASS] room shaft_well: 43 interior cells
  [PASS] room steering_flat: 544 interior cells
  [PASS] room crew_corridor: 246 interior cells
  [PASS] room crew_cabin_a: 52 interior cells
  [PASS] room crew_cabin_b: 32 interior cells
  [PASS] room crew_cabin_c: 34 interior cells
  [PASS] room chart_room: 159 interior cells
  [PASS] room captains_cabin: 41 interior cells (only with the door open)
  [PASS] room fidley_top: 307 interior cells
  [PASS] room wheelhouse: 256 interior cells
  [PASS] room stern_deckhouse: 84 interior cells
  [PASS] room hold_2: 3248 interior cells
  [PASS] room hold_2_hatch: 25 interior cells
  [PASS] room hold_1: 716 interior cells
  [PASS] room tween_gallery: 1054 interior cells
  [PASS] room chain_locker: 135 interior cells
  [PASS] room forecastle: 237 interior cells
  [PASS] air pocket engine_room_top: 6.4 x 5.4 plan, 1.2 high, 90 surfacing cells
  [PASS] air pocket wheelhouse: 8.4 x 4.7 plan, 1.2 high, 114 surfacing cells
  [PASS] air pocket captains_cabin: 5.2 x 4.5 plan, 1.2 high, 26 surfacing cells (only with the door open)
  [PASS] air pocket stern_deckhouse: 5.4 x 4.4 plan, 1.2 high, 36 surfacing cells
  [PASS] air pocket crew_cabin_b: 3.8 x 3.5 plan, 1.2 high, 16 surfacing cells
  [PASS] air pocket hold_2_hatch_cover: 5.4 x 5.4 plan, 1.4 high, 99 surfacing cells
  [PASS] air pocket forecastle: 5.0 x 4.5 plan, 1.2 high, 124 surfacing cells
  [PASS] treasure behind_the_boiler: (-0.2, 0.7, -13.2) in boiler_room, sphere centre 1.49 away
  [PASS] treasure engine_flywheel: (0.0, 0.7, -20.3) in engine_room, sphere centre 1.32 away
  [PASS] treasure shaft_well: (0.9, 0.7, -28.3) in shaft_well, sphere centre 1.58 away
  [PASS] treasure steering_gear: (0.0, 5.2, -29.9) in steering_flat, sphere centre 1.58 away
  [PASS] treasure last_cabin: (4.6, 5.2, -13.3) in crew_cabin_c, sphere centre 1.53 away
  [PASS] treasure chart_table: (-4.6, 9.7, -7.2) in chart_room, sphere centre 1.59 away
  [PASS] treasure captains_desk: (4.4, 9.7, -4.4) in captains_cabin, sphere centre 1.49 away (only with the door open)
  [PASS] treasure ships_wheel: (0.0, 14.2, -5.6) in wheelhouse, sphere centre 1.36 away
  [PASS] treasure deckhouse_locker: (1.9, 9.7, -27.0) in stern_deckhouse, sphere centre 1.75 away
  [PASS] treasure coal_pile: (1.2, 0.7, -5.0) in stokehold, sphere centre 1.48 away
  [PASS] treasure barrel_hold_1: (-0.4, 0.2, 21.6) in hold_1, sphere centre 1.44 away
  [PASS] treasure cable_coil: (2.0, 1.1, 15.1) in hold_1, sphere centre 1.40 away
  [PASS] treasure gallery_ledge: (2.3, 4.7, 21.8) in tween_gallery, sphere centre 1.54 away
  [PASS] treasure lumber_tangle: (-1.4, 0.2, 10.8) in hold_2, sphere centre 1.45 away
  [PASS] treasure chain_locker: (-3.6, 4.7, 26.0) in chain_locker, sphere centre 1.64 away
  [PASS] treasure forecastle_bunk: (0.6, 9.2, 24.0) in forecastle, sphere centre 1.30 away
  [PASS] treasure ships_bell: (-2.0, 13.9, 22.9) in outside, sphere centre 1.10 away
  [PASS] treasure rolled_boiler: (5.4, 0.3, 0.0) in outside, sphere centre 1.50 away
  [PASS] nav nodes: 172 nodes, 4 only with the door open

2. The sealed room
  [PASS] one door named door_sealed
  [PASS] only the captain's cabin is behind the door: rooms that open with the door: captains_cabin
  [PASS] no sphere centre gets in while the door is closed: 0 cells
  behind the door: treasure captains_desk, air pocket captains_cabin

3. Longest swims (26-connected grid paths, so slightly longer than the true swim)
  [PASS] open water within 12 (door closed): worst 11.7 at (0.0, 2.0, -25.5) in shaft_tunnel
  [PASS] air within 18 (door closed): worst 16.7 at (-3.5, 1.5, 22.0) in hold_1
  [PASS] open water within 12 (door open, all pockets): worst 11.7 at (0.0, 2.0, -25.5) in shaft_tunnel
  [PASS] air within 18 (door open, all pockets): worst 16.7 at (-3.5, 1.5, 22.0) in hold_1
  per room, worst cell: to open water / to air
    stokehold              6.5 at (1.0, 2.5, -7.5)      15.1 at (4.0, 3.0, -6.5)    
    boiler_room           11.0 at (0.0, 2.5, -12.5)     13.2 at (-4.0, 2.0, -13.5)  
    engine_room            9.0 at (1.5, 2.0, -21.0)     13.3 at (-3.5, 2.0, -14.5)  
    engine_room_casing     4.8 at (0.0, 9.5, -20.5)      2.0 at (-1.5, 9.5, -20.5)  
    shaft_tunnel          11.7 at (0.0, 2.0, -25.5)     12.4 at (0.0, 2.0, -24.0)   
    shaft_well            11.6 at (0.0, 2.0, -26.0)     10.8 at (0.0, 2.0, -26.0)   
    steering_flat         11.0 at (-3.5, 6.5, -24.5)     9.1 at (3.5, 7.5, -24.0)   
    crew_corridor          9.5 at (-1.0, 5.0, -11.0)     8.7 at (-1.0, 7.5, -3.0)   
    crew_cabin_a           4.0 at (1.5, 6.5, -4.5)       5.6 at (3.0, 7.5, -3.0)    
    crew_cabin_b           7.5 at (1.5, 6.5, -8.0)       1.5 at (1.5, 6.5, -8.0)    
    crew_cabin_c           5.2 at (1.5, 6.5, -12.0)     12.9 at (5.5, 7.0, -12.5)   
    chart_room             5.5 at (-3.5, 11.0, -8.0)     7.2 at (-3.5, 11.0, -8.0)  
    captains_cabin         9.5 at (4.0, 12.0, -5.0)      1.0 at (0.5, 11.0, -5.5)      (door open)
    fidley_top             5.8 at (-4.0, 11.0, -11.5)   13.2 at (4.0, 12.0, -11.5)  
    wheelhouse             5.0 at (-0.5, 17.0, -6.5)     2.5 at (-2.5, 14.0, -6.0)  
    stern_deckhouse        4.9 at (0.5, 9.5, -29.0)      2.0 at (-0.5, 9.5, -29.0)  
    hold_2                 9.7 at (-3.5, 1.5, 11.5)      8.9 at (-5.5, 1.5, 13.0)   
    hold_2_hatch           7.8 at (-3.0, 9.0, 9.0)       0.0 at (-3.0, 9.0, 7.0)    
    hold_1                10.4 at (2.0, 1.5, 18.5)      16.7 at (-3.5, 1.5, 22.0)   
    tween_gallery          8.2 at (1.5, 6.0, 22.0)      13.3 at (-6.0, 7.0, 19.5)   
    chain_locker           8.2 at (-4.5, 6.0, 25.0)      7.4 at (2.0, 6.5, 25.0)    
    forecastle             6.7 at (-2.0, 9.0, 26.0)      2.0 at (-2.5, 9.0, 25.0)   

4. Nav graph
  [PASS] every link is a clear straight swim (door closed): 378 links, tightest clearance 1.324
  [PASS] gated links are clear once the door is open: 8 gated links
  [PASS] node ids are their index
  [PASS] graph is connected with the door open: 1 parts
  [PASS] with the door closed only the sealed room is cut off: 4 nodes cut off in: captains_cabin
  [PASS] every room has a node
  [PASS] every air pocket has an air node under it: 7 air nodes
  [PASS] every exterior opening has an exit node: 24 exit nodes

5. Dead ends too small to turn in (3.2 cube)
  [PASS] no dead-end pocket deeper than 1.5 (door closed): 8 narrow dead ends, deepest 1.4; 68 narrow through-passages
  narrow dead ends (depth): steering_flat (2.5, 6.5, -29.5) 1.4; steering_flat (-2.5, 6.5, -29.5) 1.4; outside (11.0, 1.5, -10.0) 1.2; outside (11.0, 1.5, -21.0) 1.2; outside (5.5, 1.5, 3.5) 1.2; outside (5.0, 11.0, -17.5) 1.2; outside (4.5, 1.5, -1.5) 1.2; outside (2.5, 15.5, -11.5) 1.2
  narrow through-passages (not turnable inside; distance from the middle to turning room):
    outside            at (-1.0, 11.0, -15.0)  5.0  (13 mouths)
    outside            at (-1.0, 11.0, -24.5)  5.0  (12 mouths)
    shaft_tunnel       at (0.0, 2.0, -23.0)  4.7  (10 mouths)
    chain_locker       at (1.5, 6.0, 25.0)  4.3  (9 mouths)
    stokehold          at (4.0, 3.0, -7.5)  4.2  (5 mouths)
    hold_1             at (2.0, 1.5, 18.0)  3.2  (2 mouths)
    engine_room        at (2.5, 8.0, -17.5)  3.0  (2 mouths)
    engine_room        at (-2.5, 8.0, -17.5)  3.0  (2 mouths)
    outside            at (1.0, 10.5, 21.5)  2.9  (8 mouths)
    outside            at (5.5, 7.0, -27.5)  2.5  (5 mouths)
    wheelhouse         at (0.0, 15.5, -6.5)  2.4  (4 mouths)
    crew_cabin_a       at (1.5, 6.5, -4.5)  2.2  (3 mouths)
    crew_cabin_b       at (1.5, 6.5, -8.0)  2.2  (3 mouths)
    crew_cabin_c       at (1.5, 6.5, -12.0)  2.2  (3 mouths)
  [PASS] no dead-end pocket deeper than 1.5 (door open): 8 narrow dead ends, deepest 1.4; 69 narrow through-passages

6. Tight squeezes (under 3.0 across) are short and optional
  cabin_a_door           2.7 x 3.0, 0.3 long
  cabin_b_door           2.7 x 3.0, 0.3 long
  cabin_c_door           2.7 x 3.0, 0.3 long
  shaft_tunnel           2.7 x 2.7, 3.0 long
  chain_locker_squeeze   2.7 x 2.7, 0.3 long
  [PASS] every squeeze is under 4 units long: 5 squeezes
  [PASS] with every squeeze blocked, every room is still reachable by wide routes: all 22 rooms

RESULT: PASS  (0 checks failed, 4 s)
```

How it works: a 0.5 grid of sphere centres (radius 1.3), flooded from open water. Open water is whatever the flood
reaches with every exterior opening plugged, so a room that leaks through an opening missing from the list fails.
Swim distances are 26-connected grid paths without corner cutting (a few percent longer than the true swim).
A dead end is a region where a 3.2 cube does not fit, with one mouth, deeper than 1.5.
All squeeze centre lines sit on grid points. They are 2.7 across, not 2.6, so a 1.3 sphere has 0.05 to spare each side.

## Weak spots

- **Hull form is simple.** Vertical sides, no flare, no sheer. The stem rakes 0.12 per unit of height and the counter
  overhangs, but from the bow quarter the forecastle still reads as a wedge. Reef life and fog will help. Real flare
  would need height banded collision along the whole bow.
- **Stepped collision at the ends.** In the tapered bow and stern the boxes step in up to 0.5 inside the plating where
  there are rooms, and up to 1.2 where the hull is solid inside. You slide along small invisible steps there.
- **See-through but solid.** Ribs-only patches of hull and deck, the catwalks and the ribbed bow tip are collision boxes.
  Gaps between ribs are about 1.05, far too small for a turtle, but a player may nose at them.
- **Air pockets are boxes in ship local space.** With the 9 degree list a true water surface would be level in world
  space. Either treat the box bottom as the surface in local space or level it yourself.
- **Margins.** Longest swim to open water is 11.7 against a limit of 12 (from inside the shaft tunnel), to air 16.7
  against 18 (forward low corner of hold 1). Re-run the validator after any layout change.
- **Occlusion is per vertex** on a 0.5 to 0.66 grid, so light pools are soft and there is no contact shadow under small
  objects. A lightmap would be better if the budget allows.
- **Textures are procedural** and a little soft at turtle distance (512 px per unit). The strake seams line up with nothing.
- **Machinery and cargo are simple.** The engine is cylinders on columns, cargo is 1,300 triangles in all.
- **Deck houses are plain boxes.** Nothing has sagged or collapsed, because collision is axis aligned.
- **Check renders** use EEVEE with a fog volume and muted stand-ins for the reef life at the growth anchors.
  The stand-ins are not in the GLB.
- **Reference photos were not downloaded.** A file download needs the owner's say-so and the brief came from another
  agent, so I worked from what is well documented about steel wrecks of this age (Thistlegorm, the Truk Lagoon ships,
  the Bayronto itself, which lies upside down off Venice in about 100 feet). If references are wanted, fetching a few
  into `assets_src/refs/wreck/` and a pass on hull colour and growth would be the next step.

Credits: `tools/notes/credits-wreck.md` (no third-party material).
