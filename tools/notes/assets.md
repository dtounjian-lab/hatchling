# Hand-over: CC0 scanned textures and models (asset wrangler)

Shipped total: **29.52 MB** (textures 21.70 MB in 28 files, models 7.82 MB in 28 files). Largest single file: 1.87 MB. Nothing is committed.
These counts cover only the files listed in this note (other agents also write into `public/assets/`).
Contact sheet: `tools/notes/assets-sheet.jpg`. Credits: `CREDITS.md`. Machine-readable texture data: `public/assets/tex/textures.json`.

## Textures: `public/assets/tex/<name>_{col,nor,arh}.webp`

- `_col`: base color, sRGB. `_nor`: tangent normal, OpenGL convention (green up), linear. `_arh`: linear, R = ambient occlusion, G = roughness, B = height.
- All sets tile seamlessly (checked 2x2 by eye, color and lit). Set `wrapS = wrapT = RepeatWrapping`, `colorSpace = SRGBColorSpace` on `_col` only.
- **Tile size is the real-world width one repeat covers.** At 2048 px a 2 m tile is about 1 mm per texel, which is coarse for a camera 3 cm above the sand: expect to add a detail layer or repeat the fine sets at a smaller scale close to the camera.

| Set | Pixels | One tile covers | Files (KB): col / nor / arh | Source | Notes |
|---|---|---|---|---|---|
| `sand_fine` | 2048 | **1.6 m** | 855 / 574 / 253 | ambientCG Ground060 | Fine pale beach sand with sparse shell flecks. Tile size is my estimate (source states none; sibling scans are 1.5 to 1.8 m). |
| `sand_shelly` | 2048 | **3.0 m** | 1733 / 1633 / 889 | Poly Haven shell_floor_01 | Shell hash with small pebbles: the wrack and shell line. |
| `sand_wet` | 2048 | **2.0 m** | 1391 / 1550 / 715 | Poly Haven damp_beach_sand | Dark compact damp sand with fine grain and small pits. Source has it matte (roughness 0.94): lower roughness in the shader for a wet sheen. |
| `sand_ripple` | 2048 | **1.5 m** | 622 / 1874 / 688 | ambientCG Ground055S | Clear ripple marks, about 39 crests per tile (measured, roughly 4 cm wavelength at true scale). Crests run along U. Also serves as the shallow seabed. |
| `rock_coast` | 2048 | **2.0 m** | 1053 / 1312 / 331 | Poly Haven seaside_rock | Dark granular coastal rock, no strong direction: good for triplanar on jetty boulders. |
| `rock_reef` | 2048 | **1.5 m** | 1366 / 1292 / 487 | Poly Haven rock_2 | Pale tan limestone with dark solution holes: reef substrate. |
| `wood_drift` | 1024 | **0.5 m** | 404 / 422 / 237 | Poly Haven rough_wood | Bleached grey cracked wood. Grain runs along V. |
| `wood_plank` | 1024 | **1.5 m** | 377 / 285 / 261 | Poly Haven wood_planks_grey | Grey weathered boards, 5 boards across U, boards run along V. Use about 0.7 m per tile for 14 cm walkover boards. |
| `bark_palm` | 1024 | **1.3 m** | 452 / 263 / 372 | Poly Haven palm_tree_bark | Pale ringed palm trunk. Trunk axis is V, rings run along U. |

### Things to know before wiring them up

- **Height (B of `_arh`)** is normalized to the full 0..255 range per set. No source states a measured displacement amplitude (Poly Haven MaterialX files all carry a generic `scale 0.01`, ambientCG carries `1.0`). My suggested relief in meters for parallax or height blending, black to white:
  sand_fine 0.003, sand_shelly 0.012, sand_wet 0.004, sand_ripple 0.010, rock_coast 0.020, rock_reef 0.030, wood_drift 0.004, wood_plank 0.006, bark_palm 0.015.
  The slice of the source range that was stretched is in `textures.json` (`height_src_range`).
- **Color grading.** Four sand sets, the two woods: mean color was moved with a per-channel linear gain so the sands share one pale Gulf quartz family and the woods read sun bleached. Mean sRGB now: sand_fine (200, 189, 168), sand_shelly (176, 163, 143), sand_wet (122, 110, 93), sand_ripple (194, 183, 163), rock_coast (71, 66, 56), rock_reef (173, 148, 115), wood_drift (158, 152, 142), wood_plank (122, 118, 110), bark_palm (159, 148, 134). The gain and the source mean are in `textures.json`, so the grade can be undone or redone in `tools/assets/pack_textures.py` (`target=`).
- **Roughness.** `sand_fine` and `sand_ripple` come from ambientCG with roughness near 0.5, which reads as wet plastic. I shifted both to a mean of 0.9 and kept the variation. Means now: sand_fine 0.90, sand_shelly 0.96, sand_wet 0.94, sand_ripple 0.90, rock_coast 0.82, rock_reef 0.52, wood_drift 0.51, wood_plank 0.84, bark_palm 0.70.
- **Normals are lossy WebP, not near-lossless.** Near-lossless 2048 normals came out at 2.5 to 6.5 MB each (16 MB for the four sands), which breaks both the 4 MB per file and the 30 MB total limit. Lossy WebP is 4:2:0, so the finest octave of X and Y gets mixed. Measured mean / 99th percentile angular error against the source: sand_fine 1.5 / 6.9 deg, sand_shelly 9.0 / 31.7 deg, sand_wet 1.9 / 6.6 deg, sand_ripple 3.3 / 10.4 deg, rock_coast 4.1 / 12.6 deg, rock_reef 5.0 / 22.2 deg, wood_drift 3.2 / 13.3 deg, wood_plank 2.2 / 10.7 deg, bark_palm 2.1 / 8.3 deg. `sand_shelly` is the weak one (its normal is nearly all pixel-scale grit). A flat (128,128,255) texel decodes to (128,127,255). Mean X/Y tilt was removed from every set. To trade bytes for exactness set `nor='nl'` on a set and rerun the packer.
- **AO in `_arh`** loses some pixel-scale contrast for the same 4:2:0 reason (rms error up to 13 of 255 on `sand_shelly`, 2 to 8 elsewhere). Roughness and height are within 2 to 6 of 255.
- The step 1 sand files were re-encoded once after `assets-step1.done` was written (roughness shift on fine and ripple, lower quality on shelly, normal de-tilt). Names and layout did not change.
- Budget forced quality below the brief on some files: `sand_shelly` col q84 / nor q78 / arh q80, `sand_wet` arh q82, `rock_coast` and `rock_reef` col q80 to 82 / nor q84 / arh q80 to 82. The rest are col q90, nor q95, arh q92.

## Models: `public/assets/models/<name>.glb`

- One mesh, one node, one material per file, all named like the file. +Y up, meters, **real specimen size**, origin at the base center (lowest point at y = 0, bounding box centered on X and Z).
- Needs `GLTFLoader.setMeshoptDecoder(MeshoptDecoder)`. Extensions: `EXT_meshopt_compression`, `KHR_mesh_quantization`, `EXT_texture_webp`. All 28 files parse with the project three.js 0.186 loader (geometry, tangents and all four texture slots).
- Material: base color, normal (OpenGL, baked from the 100k to 150k triangle scan, tangents are in the file), and one ORM texture used for occlusion (R), roughness (G), metallic (B, always 0).
- Texture sizes: rocks, driftwood, shells, crabs 1024 color and normal with 512 ORM. Corals 768 color, 1024 normal, 256 ORM.
- Scans are **dead, dry specimens**. Coral skeletons are bone white to grey-tan: multiply a living color over them (staghorn and elkhorn golden tan, brain corals olive to mustard, fire coral mustard with white tips). Real colonies are far larger than these museum pieces: scale brain and maze corals 2 to 5 times, branching corals 3 to 8 times. `coral_star` is a 3 cm fragment, best as rubble or scaled up a lot.
- Rocks and driftwood were desaturated and graded toward grey coastal stone and bleached wood (the scans are from an orange desert).

| File | KB | Triangles | GPU vertices | Size W x H x D (m) | What it is | Source |
|---|---|---|---|---|---|---|
| `rock_a.glb` | 422 | 5000 | 2863 | 1.354 x 0.530 x 0.740 | Namaqualand Boulder 05 | Poly Haven `namaqualand_boulder_05` |
| `rock_b.glb` | 373 | 4000 | 2356 | 0.334 x 0.205 x 0.581 | Namaqualand Boulders 01 | Poly Haven `namaqualand_boulders_01` |
| `rock_c.glb` | 390 | 5000 | 2860 | 0.667 x 0.643 x 1.206 | Namaqualand Boulder 06 | Poly Haven `namaqualand_boulder_06` |
| `driftwood_a.glb` | 303 | 4000 | 2891 | 0.252 x 0.224 x 0.436 | Dead Quiver Branch 01 | Poly Haven `dead_quiver_branch_01` |
| `driftwood_b.glb` | 281 | 6000 | 4271 | 4.034 x 1.035 x 1.036 | Dead Tree Trunk 02 | Poly Haven `dead_tree_trunk_02` |
| `driftwood_c.glb` | 201 | 3500 | 2376 | 0.282 x 0.198 x 0.523 | Dead Quiver Branch 02 | Poly Haven `dead_quiver_branch_02` |
| `shell_cockle.glb` | 207 | 2500 | 1970 | 0.093 x 0.038 x 0.077 | Ribbed cockle, *Cardium costatum* | Smithsonian NMNH. No locality recorded |
| `shell_crown_conch.glb` | 181 | 2500 | 2013 | 0.036 x 0.031 x 0.051 | Florida crown conch, *Melongena corona* | Smithsonian NMNH. Florida, United States |
| `shell_junonia.glb` | 121 | 2000 | 1412 | 0.044 x 0.037 x 0.113 | Junonia, *Scaphella junonia* | Smithsonian NMNH. Florida, United States, North Atlantic Ocean |
| `shell_olive.glb` | 146 | 1800 | 1279 | 0.044 x 0.044 x 0.102 | Tent olive, *Oliva porphyria* | Smithsonian NMNH. Mexico, North Pacific Ocean |
| `shell_sand_dollar.glb` | 114 | 2000 | 1496 | 0.057 x 0.008 x 0.055 | Sand dollar (West African rotulid), *Rotula deciesdigitata* | Smithsonian NMNH. Sao Tome, Sand Dobra Beach, Sao Tome and Principe, North Atlantic Ocean |
| `shell_scallop.glb` | 176 | 2500 | 1591 | 0.100 x 0.019 x 0.101 | Scallop, *Mimachlamys senatoria crassicostata* | Smithsonian NMNH. No locality recorded |
| `shell_scallop_b.glb` | 141 | 2500 | 1582 | 0.088 x 0.017 x 0.091 | Scallop, *Chlamys australis* | Smithsonian NMNH. Locality Unknown |
| `shell_sea_biscuit.glb` | 206 | 2499 | 1459 | 0.125 x 0.055 x 0.176 | Great red-footed urchin test (heart urchin), *Plagiobrissus grandis* | Smithsonian NMNH. Berry Islands, Alder Cay, Bahamas, North Atlantic Ocean |
| `shell_spider_conch.glb` | 183 | 3000 | 2039 | 0.139 x 0.046 x 0.074 | Lambis Shell | Poly Haven `lambis_shell` |
| `shell_starfish.glb` | 197 | 3000 | 2183 | 0.157 x 0.032 x 0.150 | Sea star, *Goniaster tessellatus* | Smithsonian NMNH. Nassau Sound, 31 Nautical Miles East Of, Florida, United States, North Atlantic Ocean |
| `shell_thorny_oyster.glb` | 239 | 4000 | 4268 | 0.109 x 0.026 x 0.079 | Atlantic thorny oyster, *Spondylus americanus* | Smithsonian NMNH. Florida, United States, North Atlantic Ocean |
| `coral_brain.glb` | 338 | 6000 | 3804 | 0.186 x 0.141 x 0.174 | Symmetrical brain coral, *Diploria strigosa* | Smithsonian NMNH. Florida Keys, Dry Tortugas, Florida, United States, North Atlantic Ocean |
| `coral_brain_b.glb` | 368 | 6000 | 4418 | 0.098 x 0.099 x 0.106 | Grooved brain coral, *Diploria labyrinthiformis* | Smithsonian NMNH. Carrie Bow Cay, Patch Reef 1 Km NW Of, Belize, North Atlantic Ocean |
| `coral_elkhorn.glb` | 445 | 12000 | 7870 | 0.300 x 0.208 x 0.235 | Elkhorn coral, *Acropora palmata* | Smithsonian NMNH. Florida, United States, North Atlantic Ocean |
| `coral_fire.glb` | 605 | 10997 | 15251 | 0.272 x 0.303 x 0.546 | Branching fire coral, *Millepora alcicornis* | Smithsonian NMNH. Bermuda, North Atlantic Ocean |
| `coral_lettuce.glb` | 196 | 6000 | 3680 | 0.144 x 0.054 x 0.143 | Lamarck sheet (lettuce) coral, *Agaricia lamarcki* | Smithsonian NMNH. Carrie Bow Cay, Fore Reef Slope, Belize, North Atlantic Ocean |
| `coral_maze.glb` | 425 | 7999 | 5768 | 0.399 x 0.253 x 0.337 | Maze coral, *Meandrina meandrites* | Smithsonian NMNH. Bahamas, North Atlantic Ocean |
| `coral_pencil.glb` | 323 | 10000 | 7972 | 0.047 x 0.124 x 0.036 | Yellow pencil coral, *Madracis auretenra* | Smithsonian NMNH. Parguera, Puerto Rico, North Atlantic Ocean |
| `coral_staghorn.glb` | 515 | 12000 | 9844 | 0.135 x 0.093 x 0.115 | Staghorn coral, *Acropora cervicornis* | Smithsonian NMNH. Florida Keys, South Of Dry Tortugas, Florida, United States, North Atlantic Ocean |
| `coral_star.glb` | 157 | 5000 | 2964 | 0.026 x 0.034 x 0.021 | Star coral fragment, *Orbicella hispidula* | Smithsonian NMNH. Florida Keys, Key West, Florida, United States, North Atlantic Ocean |
| `horseshoe_crab.glb` | 300 | 6000 | 5660 | 0.234 x 0.051 x 0.154 | Atlantic horseshoe crab, *Limulus polyphemus* | Smithsonian NMNH. Massachusetts, United States, North Atlantic Ocean |
| `crab_lady.glb` | 262 | 6000 | 5464 | 0.102 x 0.023 x 0.077 | Lady crab, *Ovalipes ocellatus* | Smithsonian NMNH. Vineyard Sound, Massachusetts, United States, North Atlantic Ocean |

GPU vertex counts are as loaded by three.js: tangents and UV seams split vertices, and `coral_fire` is the worst case (its plates unwrap into many small islands).

### Honest caveats

- **Not Gulf species**, though they read correctly as beach shells: `shell_scallop` and `shell_scallop_b` (Indo-Pacific and Australian scallops), `shell_cockle` (West African), `shell_olive` (Pacific Mexico, stands in for the lettered olive), `shell_sand_dollar` (West African, with finger-like notches, not the keyhole sand dollar of the Gulf), `shell_spider_conch` (Indo-Pacific). Florida or Caribbean natives: crown conch, junonia, thorny oyster, sea star, sea biscuit, horseshoe crab, lady crab and every coral.
- `shell_thorny_oyster`: the record gives a 2 m bounding box, clearly a unit error. I scaled it to 11 cm.
- `coral_elkhorn` and `coral_fire` were scanned on black museum stands. The stand is cut off automatically, so both have an open, slightly ragged underside: sink them a centimeter or two into the substrate.
- `rock_a`, `rock_c` and `driftwood_b` are large at real scale (1.35 m, 1.2 m and 4 m long). Scale to taste.
- UV packing on `horseshoe_crab` and `shell_thorny_oyster` wastes close to half the texture (one long island sets the scale).
- Check renders were made from the baked low-poly before compression. The compressed files were verified by parsing, not by a render.
- While rebuilding I cleared `public/assets/models/*.glb` twice (about 21:50 and 21:56). I found no sign that another agent had exported a GLB there by then (no raw exports exist in their `assets_src` folders), but if one had, it needs exporting again. The build script itself never deletes anything.

## Could not find (CC0, scanned)

- **Whelk** (lightning or knobbed), **true clam** (quahog, coquina, any venus clam), **keyhole sand dollar**: the Smithsonian set has no *Busycon*, no marine clams (about 420 of its 434 scanned bivalves are freshwater mussels) and no *Mellita*. These need modeling in Blender.
- **Pillar coral** and **sea fan**: no CC0 scan of *Dendrogyra* or *Gorgonia*. A large star coral colony is also missing (only the small fragment).
- **Gull, fish, turtle shell or skull**: not searched beyond invertebrates, because the Smithsonian Open Access API key I used (`DEMO_KEY`) has a very small request quota (`x-ratelimit-limit: 10`). Bonus items found: horseshoe crab and lady crab (shipped). Also available and verified CC0 but not shipped: purse crab from St. Augustine, queen helmet, carrier shell, eastern oyster, blue star, a Florida Keys sponge, two more staghorn pieces, fused staghorn, golfball coral.
- `seabed_sand`: skipped as redundant with `sand_ripple`. If a distinct look is wanted, ambientCG `Ground059` (1.8 m, branching tidal ripples) is the candidate.

## Rebuilding

```
python3 tools/assets/fetch_sources.py          # downloads into assets_src/ (more than 1 GB)
python3 tools/assets/pack_textures.py [set...]  # textures, needs PIL, numpy, cwebp
blender -b --python tools/blender/assets_bake.py -- [--only a,b]   # decimate, unwrap, bake (about 3 s per model)
python3 tools/assets/build_models.py [name...]  # WebP + meshopt into public/assets/models
```

Per-model settings (triangle budget, rotation, stand removal, color grade) are in `tools/assets/models.json`. Entries with `"skip": true` are verified alternates that are not shipped. Raw downloads and 4K originals are in `assets_src/tex` and `assets_src/models`.
