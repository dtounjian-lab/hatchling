# Beach prop kit (`beach_props.glb`)

46 small props for the Casey Key beach: eggs and hatched eggshells, Gulf coast shells and finds, pebbles, wrack and dune plants, human traces.
Everything is procedural (geometry and textures), built by `tools/blender/beach_props.py`. No third-party textures or models are used, so there is no credits file.

## Files

- `public/assets/models/beach_props.glb`: 3.42 MB, 43662 triangles in total, 46 nodes, 5 materials, 15 WebP textures.
- `tools/blender/beach_props.py` and `tools/blender/beach_props_lib/`: the generator (re-runnable, seeded).
- `assets_src/beach_props/`: atlases as PNG, the uncompressed `beach_props_raw.glb`, `stats.json` (gitignored).
- `tools/blender/out/props/`: check renders (`lineup`, `lineup_small`, `close_eggs`, `close_shells`, `close_wrack`, `close_dune`, `sheet_<group>`).

Rebuild everything, render the checks and export:

```
blender -b --python tools/blender/beach_props.py -- --views all --export
```

Options: `--groups eggs,shells,pebbles,plants,human`, `--views all|none|name,...` (also `one:<prop>:<azimuth>:<elevation>`), `--samples N`, `--export`.

## How to load

- GLTFLoader with `setMeshoptDecoder(MeshoptDecoder)`. Extensions: `EXT_meshopt_compression`, `EXT_texture_webp`, `KHR_mesh_quantization`.
- Every prop is its own root node, named exactly as below, with an identity transform. Mesh name equals node name. One primitive each.
- POSITION is float32 on purpose (not quantised), attributes are not interleaved, so `new InstancedMesh(node.geometry, node.material, n)` works directly. Normals, UVs and colours are normalised integers, which three.js handles by itself.
- Units are meters at real size, +Y up. The origin is the centre of the base, the prop rests on y = 0. Exceptions that reach below the ground are listed in the tables.
- Each material has base color (sRGB), normal (OpenGL, +Y) and ORM (R = occlusion, G = roughness, B = metallic), one UV set. The occlusion is painted, not ray baked.
- `props_plants` is `alphaMode MASK`, cutoff 0.5, double sided, alpha in the base color. The other four materials are opaque and single sided: thin things in them (eggshell walls, flagging tape, chair canvas, bag handle, shell valves) are modelled with both faces.

### Vertex colours: read this

The eggs (all 8) and the sea oats (both) carry `COLOR_0` as asked: red = thinness on the eggs (1 = thin torn rim, 0 = thick or backed, whole eggs are a flat 0.12), red = sway weight on the sea oats (0 at the base, 1 at the tips of the seed heads). Green and blue are 0.
GLTFLoader switches `material.vertexColors` on for those meshes, which would multiply the base color by (r, 0, 0). Set `mesh.material.vertexColors = false` (the loader gives these meshes their own material clones) and read `color.r` in your own shader chunk.

## Props

Size is width x height x depth of the bounding box in cm (glTF x, y, z).

### A. Eggs and eggshells (material `props_eggs`, 1024 atlas)

| node | what it is | size (cm) | triangles | notes |
|---|---|---|---|---|
| `egg_whole` | 4.1 cm egg, one shallow dimple | 4.1 x 4.0 x 4.1 | 960 | COLOR_0.r = thinness |
| `egg_dented` | 4.1 cm egg with a big soft dent | 4.0 x 3.8 x 4.0 | 960 | COLOR_0.r = thinness |
| `egg_half_buried` | 4.1 cm egg, top 2.4 cm above ground | 4.1 x 2.4 x 4.1 | 476 | open underneath, extends 1.5 mm below y = 0 |
| `eggshell_open_a` | hatched egg, still mostly a ball, torn open near the top, flaps rolled back | 4.5 x 3.4 x 4.5 | 2709 | thin two sided wall, COLOR_0.r = thinness |
| `eggshell_open_b` | hatched egg, deflated and lying on its side, one deep tear | 4.5 x 4.3 x 3.5 | 2709 | thin two sided wall, COLOR_0.r = thinness |
| `eggshell_piece_a` | 3.4 cm curled strip | 1.6 x 1.0 x 1.2 | 288 | thin two sided, COLOR_0.r = thinness |
| `eggshell_piece_b` | 2.1 cm curled strip | 1.6 x 0.7 x 1.5 | 200 | thin two sided, COLOR_0.r = thinness |
| `eggshell_piece_c` | 3.0 cm curled strip | 2.4 x 1.2 x 0.8 | 288 | thin two sided, COLOR_0.r = thinness |

### B. Shells and beach finds (material `props_shells`, 2048 atlas)

| node | what it is | size (cm) | triangles | notes |
|---|---|---|---|---|
| `shell_whelk` | 8.5 cm long, left handed | 8.1 x 3.8 x 4.3 | 2104 | sinistral (opening on the left with the spire up) |
| `shell_conch` | 7.8 cm long | 7.6 x 3.6 x 4.0 | 2240 | thick flared lip, glossy dark orange interior |
| `shell_scallop` | 4.7 cm fan, one valve, ribs up | 4.8 x 1.0 x 4.7 | 1468 |  |
| `shell_cockle` | 6.5 cm across, one valve, bowl up | 6.3 x 1.9 x 6.8 | 1980 |  |
| `shell_coquina_a` | 1.6 cm valves, open pair, outside up | 1.5 x 0.3 x 1.8 | 504 |  |
| `shell_coquina_b` | 1.6 cm valves, open pair, inside up | 1.9 x 0.6 x 1.9 | 504 |  |
| `shell_olive` | 5.6 cm long | 5.6 x 2.0 x 2.3 | 1336 | glossy |
| `shell_auger` | 4.6 cm long | 4.4 x 0.9 x 1.0 | 1985 |  |
| `shell_jingle` | 3.3 cm, paper thin | 3.4 x 0.5 x 3.3 | 728 | thin and translucent in life: a good candidate for the game's translucency |
| `shell_broken_a` | 3.5 cm ribbed scallop wedge, snapped along the grooves | 3.0 x 0.5 x 4.2 | 356 | worn broken edge |
| `shell_broken_b` | 4 cm thick clam shard, purple inside | 4.4 x 0.6 x 2.6 | 420 | worn broken edge |
| `shell_broken_c` | 4 cm whelk shoulder with knobs | 2.2 x 0.8 x 1.9 | 483 | worn broken edge |
| `sand_dollar` | 8 cm keyhole urchin test, 7 mm high | 8.2 x 0.7 x 7.7 | 1072 | five real slots (holes in the mesh) |
| `shark_tooth_a` | 2.4 cm, broad serrated triangle (bull or dusky shark), black | 2.1 x 0.4 x 2.6 | 440 | glossy enamel blade, matte root |
| `shark_tooth_b` | 2.9 cm, narrow dagger with forked root (sand tiger), grey | 2.1 x 0.5 x 2.9 | 440 | glossy enamel blade, matte root |
| `sea_glass_a` | 3 cm, frosted sea-foam green | 2.8 x 0.4 x 2.0 | 288 | frosted, a candidate for the game's translucency |
| `sea_glass_b` | 2.3 cm, frosted amber brown | 2.0 x 0.4 x 1.5 | 288 | frosted, a candidate for the game's translucency |

### C. Pebbles (material `props_pebbles`, 1024 atlas)

| node | what it is | size (cm) | triangles | notes |
|---|---|---|---|---|
| `pebble_a` | 2.3 cm milky quartz, rounded | 2.2 x 1.4 x 1.7 | 288 |  |
| `pebble_b` | 3.3 cm black phosphate, flat | 3.2 x 1.0 x 2.3 | 252 |  |
| `pebble_c` | 4 cm coquina shell-rock, sub-angular | 3.9 x 2.6 x 3.0 | 400 |  |
| `pebble_d` | 3.5 cm grey limestone, bored | 3.4 x 1.9 x 2.8 | 360 |  |
| `pebble_e` | 1.3 cm dark phosphate chip, sub-angular | 1.2 x 0.6 x 0.9 | 168 |  |
| `pebble_f` | 1.8 cm honey quartz, sub-angular | 1.7 x 1.1 x 1.4 | 224 |  |

### D. Wrack line and plants (material `props_plants`, 2048 atlas with alpha, ALPHA TEST 0.5, DOUBLE SIDED)

| node | what it is | size (cm) | triangles | notes |
|---|---|---|---|---|
| `sargassum_clump_a` | about 24 cm tangle, most of it under 4 cm high | 24.3 x 7.8 x 23.2 | 3414 |  |
| `sargassum_clump_b` | about 28 cm rope along X, most of it under 4 cm high | 28.9 x 7.3 x 27.5 | 2632 |  |
| `sargassum_sprig` | 12 cm floating sprig, bushy all round | 12.3 x 6.9 x 13.9 | 308 | made for instancing at sea |
| `seagrass_wrack` | about 40 x 25 cm flat tangle, 1 cm deep | 37.6 x 1.6 x 26.8 | 696 |  |
| `sea_oats_a` | clump of blades to 1 m, seed stalks to 1.5 m | 136.5 x 147.6 x 148.4 | 1806 | COLOR_0.r = sway weight; roots run 2 cm below y = 0 |
| `sea_oats_b` | clump of blades to 1 m, seed stalks to 1.6 m | 147.7 x 164.5 x 130.8 | 2418 | COLOR_0.r = sway weight; roots run 2 cm below y = 0 |
| `beach_morning_glory` | 30 cm patch of railroad vine, 15 leaves, one flower | 39.8 x 10.9 x 33.2 | 852 |  |
| `sea_grape_leaf_litter` | six dry leaves, 13 to 18 cm, in a 40 cm cluster | 41.4 x 16.0 x 42.4 | 300 | the box includes transparent card corners, the visible leaves stay under about 8 cm |

### E. Human traces (material `props_human`, 2048 atlas)

| node | what it is | size (cm) | triangles | notes |
|---|---|---|---|---|
| `nest_stakes` | 1 m square, stakes 60 cm tall, sign 15 x 20 cm | 112.3 x 63.8 x 116.5 | 1116 | origin at the centre of the square; stakes run 3 cm below y = 0 |
| `sand_fence_section` | 2.4 m long, slats 1.16 m, leaning 9 degrees | 245.7 x 153.0 x 41.8 | 1344 | runs along X, front faces glTF +Z, leans back; slats and posts run 6 to 10 cm below y = 0 |
| `driftwood_small_a` | 56 cm bleached branch with two stubs | 56.0 x 7.7 x 12.9 | 524 |  |
| `driftwood_small_b` | 33 cm bleached stick, bent | 33.1 x 2.7 x 7.3 | 334 |  |
| `bottle_cap` | 3.1 cm plastic screw cap, faded blue | 3.2 x 2.0 x 3.3 | 288 | plastic |
| `plastic_bag_wad` | 15 cm crumpled bag with one handle loop | 20.4 x 4.2 x 10.1 | 272 | plastic |
| `beach_chair` | wooden deck chair, 1.1 m long, 0.64 m wide, 0.93 m high | 113.6 x 94.6 x 66.0 | 440 | canvas sling modelled with both faces |

## Natural history built in

- Eggs are leathery, not brittle: the whole eggs are dimpled, the hatched ones are torn cups with rolled, ruffled flaps and a collapsed side. Outside chalky and faintly pitted with sand grains stuck on, inside paler with a wrinkled membrane, dried residue and a yellowing peel at the torn edge.
- `shell_whelk` is a lightning whelk, so it coils left handed (opening on the left when the spire points up). Conch, olive and auger are right handed. All four are true logarithmic spirals with the suture of each whorl sitting on the one before.
- `sand_dollar` is the five slotted keyhole urchin: slots beyond the four side petals and one longer slot at the back, none at the front petal. The slots are real holes.
- Shark teeth: `_a` is a broad serrated requiem-shark triangle in black, `_b` a narrow sand tiger dagger with a forked root in grey. Glossy enamel, matte porous root.
- Sargassum has toothed blades, beaded stems and stalked air bladders (real little spheres). Sea oats have inrolled arching blades, dead tan blades lying on the sand and nodding seed heads of flat herringbone spikelets.
- The nest marker has no text or logo, only a plain turtle glyph on a yellow plate.

## Weak spots

- Texel density: at 3 cm camera height everything is magnified far past the atlas resolution (about 0.25 mm per texel on the eggs, coarser on the big props). Plan on a detail normal or grain layer in the shader.
- Occlusion is painted from the parametrisation (inside of cups and apertures, grooves), not baked, and there is no contact shadow on the ground.
- Eggshell flaps are single smooth sheets: from some angles a flap reads as stiff card. The whole eggs are 960 triangles and show slight faceting on the silhouette when they fill the screen.
- Gastropods: the inside of the aperture is a short inner wall ending in a dark cap about 0.4 turns in, and the parietal wall is the previous whorl without a glossy callus. The conch lip is a thin flare, not the thick rolled lip of a mature shell.
- `shell_cockle` lies bowl up and `shell_scallop` ribs up: flip them in the game for variety (both faces are textured). Rib crests are two or three vertices wide, so very close silhouettes are slightly angular.
- `shell_broken_b` and `_c` use a polar unwrap, so their texture is stretched toward the rim.
- Sea glass and the jingle shell are plain opaque PBR. They want the game's translucency to look right.
- Plants are alpha-tested cards. Sea oats blades are 1 cm wide and will thin out with distance unless alpha to coverage or a mip bias is used. Sargassum blades are flat cards with a little bend. The sprig is 308 triangles.
- `sand_fence_section` wires are 3 sided tubes 3.4 mm thick, they alias at distance. `beach_chair` and `nest_stakes` have low texel density by design.
- `plastic_bag_wad` is a crumple painted into the normal map over a lumpy 272 triangle body. Fine from a meter, weak at 3 cm.

## Reference photos

Looked at on Wikimedia Commons only (nothing downloaded into the project, nothing shipped): a hatched loggerhead egg on sand ("First steps of hatchling of loggerhead sea turtle ... Egg.jpg"), an opened nest with eggs, a lightning whelk on Cayo Costa beach, Sargassum fluitans on Sarasota beach and a beach specimen close-up, sea oats on a Florida dune and a sea oat plume. The Commons search API was rate limited, so fossil shark teeth, sand dollar and the other shells were built from knowledge without a photo.
