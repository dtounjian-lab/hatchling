# Backdrop kit: dune vegetation, beach houses, boats

Built headless in Blender 5.3.1 by `tools/blender/backdrop.py` (modules in `tools/blender/backdrop_lib/`).
Everything is procedural and seeded: geometry from numpy, atlases painted with numpy. No third-party textures or
models were used, so there is no credits file. Reference photos (Wikimedia Commons: sabal palms, sea grape, saw
palmetto, Key West and Casey Key houses, Gulf shrimp boats) sit in `assets_src/refs/backdrop/` and were only looked at.

## Shipped files

| file | size | contents |
|---|---|---|
| `public/assets/models/backdrop_plants.glb` | 1.61 MB | 7 plants, 1 material, 2048 atlas (color+alpha, normal, ORM) |
| `public/assets/models/backdrop_houses.glb` | 0.59 MB | 3 houses + boardwalk, 2 materials, 2048 atlas |
| `public/assets/models/boats.glb` | 0.68 MB | 3 boats, 2 channel markers, buoy, 2 materials, 2048 atlas |

All three: meshopt + WebP (`EXT_meshopt_compression`, `EXT_texture_webp`, `KHR_mesh_quantization`), so load with
GLTFLoader + MeshoptDecoder. Every object is its own named node at the origin, no transforms, meters, +Y up.
`gltf-transform validate` reports no errors (only the usual "no tangents" warning, three derives them).

Re-run: `blender -b --python tools/blender/backdrop.py -- --export` (about 20 s). Add
`--views lineup_back,lineup_front,boats_above,boats_below` for check renders, `--only plants` to limit the groups.
`BACKDROP_CULL=1` hides back faces in the renders, which is how the windings were checked.

## Orientation

- Houses and boardwalk: the beach side (porches, stairs) faces **+Z**. Origin at the base center on the ground.
  Pilings run 0.3 m below y = 0 so they can sink into uneven sand.
- Boats: bow toward **+Z**, port is +X, waterline at **y = 0**.
- Plants: origin at the trunk or clump base on the ground.

## Vertex colors: read this before loading

GLTFLoader switches `material.vertexColors` on when a primitive has COLOR_0, and three then multiplies the base
color by it. These colors are data, not tint, so set `material.vertexColors = false` and read the `color` attribute
in the shader.

- Plants: `COLOR_0.r` = wind sway weight, G and B are 0.
- Houses: COLOR_0 exists only on the glass primitives: `G = 1` (glass mask), `B` = random id per window pane
  (0..1, for lighting only some windows: `step(threshold, color.b)`). Wall primitives carry no COLOR_0.
- Boats: no COLOR_0.

## A. Plants (`backdrop_plants.glb`)

Material `backdrop_plants`: alphaMode MASK (cutoff 0.5), double sided. Card windings agree with their normals, so the
usual back-face normal flip works. Normals on fronds and leaf cards are bent toward the crown or mound outside for
soft shading.

| node | size x, y, z (m) | triangles | notes |
|---|---|---|---|
| `palm_sabal_a` | 5.0, 8.3, 5.2 | 4,664 | cabbage palm, 5.9 m trunk, boots on the top 2.4 m, 46 fronds, 12 dead fronds, 3 fruit stalks |
| `palm_sabal_b` | 4.6, 6.5, 4.6 | 4,503 | shorter, curved trunk, boots nearly to the ground, 40 fronds, 14 dead fronds |
| `palm_coconut` | 6.6, 9.0, 6.7 | 5,382 | leans toward +X and a little toward +Z, crown 2.4 m off the origin in X, 24 pinnate fronds, 7 coconuts |
| `sea_grape_a` | 5.4, 2.6, 4.7 | 3,382 | wind pruned mound, lower on the +Z (sea) side, dark opaque inner shell, some red leaves |
| `sea_grape_b` | 4.5, 2.6, 3.8 | 3,122 | smaller variant |
| `saw_palmetto` | 2.7, 0.95, 2.5 | 1,288 | 24 fans on thin stalks, creeping trunk half buried |
| `dune_grass_clump` | 0.48, 0.57, 0.48 | 108 | 18 bent cards (4 rows each), every fifth card has sea oat seed heads |

Sway weight (COLOR_0.r): 0 at the trunk base. Palm trunks rise to about 0.12 at the top, petioles 0.15 to 0.3,
frond blades 0.3 at the hub to 1.0 at the tips, coconut leaflets up to 1.0. Sea grape weight grows with distance
from the root (stems 0 to 0.65, leaves 0.2 to 1.0), so low outer leaves also move. Grass goes 0 to 1 with height^1.5.

Atlas regions: sabal fan (green, old, dead), palmetto fan, coconut frond strip (green, old), sabal trunk (bare below,
boots above), coconut trunk, 3 sea grape clusters, 2 single leaves, dense leaf wall, grape bark, 2 grass tufts,
boot, petiole, fruit stalk, coconut.

Game hints: fronds have thin free tips, so at 60 m use `alphaToCoverage` or an alpha test near 0.35, or the crowns
thin out with mip levels. There is no transmission in the material: for the backlit sunrise shot a cheap
translucency term (wrap lighting on back faces) would make fronds and grass glow the way real ones do.

## B. Houses (`backdrop_houses.glb`)

Materials: `backdrop_houses` (opaque, single sided) and `backdrop_houses_glass` (same textures, own slot so the game
can add emissive). Glass sits in real recesses 9 cm behind the wall with trim reveals and casings.

| node | size x, y, z (m) | triangles | lit panes | notes |
|---|---|---|---|---|
| `house_a` | 14.5, 13.5, 12.3 | 3,707 | 36 | Old Florida cottage: round timber pilings with cross bracing, wraparound porch with balusters and brackets, lap siding, green shutters, silver metal hip roof, 3 dormers, cupola with finial, brick chimney, stairs along the front |
| `house_b` | 16.8, 12.7, 11.6 | 3,042 | 20 | modern coastal: concrete columns, stucco and wood cladding, sliders, cable rails, mono-pitch roof with deep overhang, stair tower with roof deck rail, pergola, spiral stair, sun louvers, solar panels, umbrellas |
| `house_c` | 16.5, 12.7, 9.2 | 3,181 | 25 | Key West: stucco piers with lattice skirt, double gallery with spindle fretwork, aqua siding, teal shutters (Bahama shutters on the sides), green metal gable roof with 3 dormers, screened porch wing (+X), exterior stairs (-X), brick chimney |
| `boardwalk_section` | 1.7, 1.95, 4.0 | 488 | 0 | dune walkover, runs along Z, tiles every 4.0 m, deck top at y = 0.9, top rail at y = 1.9, posts every 1.33 m and 0.6 m into the sand |

Thin parts (balusters, lattice, cable rails, fan blades, Bahama shutters) are flat quads duplicated with reversed
winding, so the single sided material is enough. Roof metal uses metallic 0.25 to 0.5 so it still reads without an
environment map. Atlas regions: 3 siding colors, 3 roof colors, deck, post, wood cladding, stucco, concrete, white
and dark trim, 4 window types, door, 3 shutters, screen, lattice, brick.

## C. Boats (`boats.glb`)

Materials: `backdrop_boats` (opaque, single sided) and `backdrop_boats_cutout` (alpha MASK, double sided) for sails,
nets and the cod end. Coordinates below are glTF (x = port, y = up, z = forward).

| node | size x, y, z (m) | triangles | lowest y | notes |
|---|---|---|---|---|
| `boat_center_console` | 5.4, 5.75, 8.2 | 3,731 | -0.82 | 7.2 m deep V hull (2.55 m beam; the size includes outrigger poles and engines), navy topsides, T-top with rocket launcher and 3 rods, outrigger poles, leaning post, bow rail, twin outboards |
| `boat_shrimper` | 17.6, 12.6, 15.4 | 5,497 | -2.04 | 15.3 m Gulf trawler (5 m beam), wheelhouse forward, mast to y = 10.56, lattice outriggers spread 40 degrees from vertical, net veils, cod end bag, trawl doors, winch, stern gallows, tires, rust streaks |
| `boat_sail` | 3.2, 14.9, 9.6 | 3,705 | -1.62 | 9 m sloop under main and jib, both sheeted to starboard (-X), upright, masthead at y = 13.28 |
| `channel_marker` | 1.05, 7.5, 0.9 | 268 | -3.0 | pile, 2 red triangle daymarks numbered 4, red lantern at y = 4.33 |
| `channel_marker_green` | 0.97, 7.5, 0.84 | 276 | -3.0 | extra: green square daymarks numbered 3, green lantern |
| `crab_trap_buoy` | 0.16, 3.4, 0.75 | 144 | -3.13 | tilted foam float, line down to y = -3.1 |

Propellers and underside:
- `boat_center_console`: two 3 blade props, centers (-0.36, -0.50, -4.30) and (0.36, -0.50, -4.30), radius 0.19,
  axis Z. Skegs reach y = -0.82. Bottom is white gelcoat with lifting strakes and a scum line at the chine.
- `boat_shrimper`: 4 blade prop, center (0, -1.22, -6.33), radius 0.56, axis Z. Rudder at z = -6.9 (y -0.45 to -1.92),
  full keel and shoe to y = -2.04, red antifouling. Outrigger tips at (8.77, 9.54, -0.36) and (-8.77, 9.54, -0.36).
- `boat_sail`: 2 blade prop, center (0, -0.67, -3.06), radius 0.20, on a sloped shaft with a strut. Fin keel with bulb
  to y = -1.62 around z = -0.2, spade rudder at z = -3.5 down to y = -1.2, blue antifouling.
- Propellers are part of each boat mesh (not separate nodes), so they cannot spin without a shader trick.

## Check renders (`tools/blender/out/backdrop/`)

`lineup_back.png` and `lineup_front.png` (whole dune line, camera 10 cm above the sand, 60 m away), `plants_*`,
`houses_*`, `<boat>_above.png` (waterline, 20 m), `<boat>_below.png` (from below at 45 degrees), plus `close_*` shots.
Six render and fix rounds were done for plants, four for houses and five for boats.

## Weak spots

- Plants are cards on simple stems. Fine from 10 m and up, but a camera inside a sea grape or right under a frond will
  see flat cards. The sea grape inner shell is a plain dome.
- Sabal fronds are single folded fans (60 triangles each), so the blade pleats are only in the normal map.
- House windows are flat textured panes, and there are no interiors: lit windows will be evenly bright rectangles.
  Siding and stucco stretch along the wall (thin atlas strips), which shows only from a few meters.
- House porch furniture and the chimney caps are boxes. The stage sky in the backlit check is brighter on the
  houses than the game will be, so judge the silhouettes, not the wall brightness.
- Shrimper nets are alpha tested veils with a painted mesh. At distance they shimmer unless alpha to coverage is on.
  Hull plating, scuppers and windows are texture only. Rigging is 3 to 4 cm thick so it survives at range.
- Sails are static shapes with a fixed belly. No crew on any boat.
- The center console and sailboat cockpits are simplified (flat sole, box seats).
