# Sea life: fish, rays, sharks, marine mammals

Built by `tools/blender/sealife.py` (modules in `tools/blender/sealife_lib/`). Everything is procedural: meshes are
lofted from species profiles, textures are painted in numpy. No third-party textures or models were used, so there
is no credits file. Reference photos (Wikimedia Commons, for the artist's eyes only) are in `assets_src/refs/sealife/`.

Rebuild everything (about one minute): `blender -b --python tools/blender/sealife.py`
Options are listed at the top of the script (`--groups`, `--render side,below,top,weights`, `--only`, `--export`).
Check renders: `tools/blender/out/sealife/<group>_{side,below,weights}.png`.

## Files

| file | contents | size | textures |
| --- | --- | --- | --- |
| `public/assets/models/fish_small.glb` | 11 reef and schooling fish, each with a cheap `_far` shape | 1.43 MB | one 2048 atlas (base, normal, ORM) |
| `public/assets/models/fish_large.glb` | 5 large fish, moray, 3 rays, each with a `_far` shape | 1.46 MB | one 2048 atlas |
| `public/assets/models/fish_reef.glb` | 8 bright reef fish that are met close up, each with a `_far` shape | 1.24 MB | one 2048 atlas |
| `public/assets/models/sharks.glb` | 6 sharks | 1.60 MB | one 2048 atlas |
| `public/assets/models/mammals.glb` | dolphin, manatee, Rice's whale | 0.73 MB | one 2048 atlas |

Each animal is one mesh on its own node, node name = mesh name (table below), all at the origin with identity
transforms. One material per file (named like the file), `doubleSided: true`, opaque, base color + normal (OpenGL) +
ORM (R = AO, G = roughness, B = metallic). Compression: meshopt + WebP, done by `sealife_lib/compress.cjs`.

Verified: parsed them all with the project's own three.js `GLTFLoader` + `MeshoptDecoder` in Node, and read back with
glTF-Transform.

## What a programmer needs to know

- **Units and axes**: meters at real size, +Y up, nose toward +Z, tail toward -Z, +X is the animal's left.
  Origin at the body center (mid length, mid height of the trunk). Rays: origin at the center of the disc, the whip
  tail trails far behind it (see the table).
- **POSITION is float32 on purpose.** `gltf-transform optimize` would quantize it and bake a scale and offset into
  each node. Here `mesh.geometry` can go straight into an `InstancedMesh` and the vertex shader works in meters.
  Normals, UVs and colors are quantized.
- **COLOR_0 is data, not color** (linear, 8 bit):
  - R = body-wave weight: 0 at the snout, 1 at the tail tip, linear along the spine (on fins too, by their position).
    Rays: 0 on the body core, rising to 1 at each wing tip; tail, head lobes and eyes are 0.
    Mammals: same storage, meant for vertical flex.
  - G = fin flutter: 0 at the fin base, 1 at the free edge of dorsal, anal, pectoral and pelvic fins (and flippers,
    the nurse shark's barbels at 0.4). 0 on bodies, tail fins, flukes and the manatee paddle (R alone drives those).
  - B = 1 on the eyes (make them wet and glossy). `fish_lanternfish` also has B = 0.5 on a row of 9 photophore dots
    per side along the lower flank (light them: test `0.25 < b < 0.75`).
- **Near and far shapes**: `<name>_far` is the same fish with a quarter of the triangles and the same UVs. `SwimBatch`
  (`src/creatures/sealife.js`) draws a schooling fish with the fine shape within `NEAR_LENGTHS` body lengths of the lens
  (half of that on Low) and the cheap one beyond.
- **Gotcha**: three's GLTFLoader sets `material.vertexColors = true` when COLOR_0 exists, which would tint the
  textures red and green. Set it to false (or build your own material) and read `color` only in the vertex shader.
- Bend direction: fish, eel and sharks sideways (X), mammals up and down (Y), ray wings up and down (Y).
  Nose is +Z, so a head to tail wave is `sin(w * t + k * position.z)`. A good envelope is `0.1 + 0.9 * r * r`
  (a little head yaw, most of the motion in the rear third). Scale amplitude by body length: positions are meters.
- UVs: left and right flanks share texels on most animals. `fish_goliath_grouper`, `shark_whale` and `manatee` wrap
  the full girth instead so their blotches and spots are not mirror images from above.
- Thin fins of bony fish are single sheets (hence double sided). Shark fins, flippers and flukes are solid, and the
  undersides of shark pectoral and pelvic fins have their own pale texture.

## Animals

Tail beat: fast shallow = high frequency, small amplitude. Slow deep = low frequency, wide sweep.
Danger is from the point of view of a sea turtle.

### fish_small.glb (schools of 40 to 150; all harmless)

| mesh | length | tris | tail beat | depth | behavior |
| --- | --- | --- | --- | --- | --- |
| `fish_sergeant_major` | 0.15 m | 1016 | fast shallow, sculls with pectorals | 1 to 15 m | loose hovering groups over reef tops, pilings, the wreck deck |
| `fish_yellowtail_snapper` | 0.40 m | 1004 | fast shallow | 3 to 30 m | mid-water schools above the reef, curious, follows swimmers |
| `fish_french_grunt` | 0.20 m | 1016 | small quick beats, mostly hovering | 2 to 20 m | dense still schools under ledges and coral heads by day |
| `fish_blue_tang` | 0.25 m | 1040 | rows with pectorals, tail for bursts | 2 to 20 m | roaming grazing schools sweeping over the reef |
| `fish_stoplight_parrotfish` | 0.40 m | 1028 | flaps pectorals, tail for bursts | 2 to 25 m | alone or in threes, nibbling coral (terminal male colors) |
| `fish_queen_angelfish` | 0.35 m | 1064 | slow glide | 3 to 40 m | alone or in pairs near sponges, shy |
| `fish_spadefish` | 0.40 m | 1058 | slow steady | 3 to 30 m | big slow schools circling wrecks in mid-water |
| `fish_lookdown` | 0.30 m | 968 | quick shallow | 1 to 30 m | small tight schools over sand, flashing like mirrors |
| `fish_pinfish` | 0.18 m | 1016 | quick | 0 to 10 m | loose groups in seagrass and shallows |
| `fish_scaled_sardine` | 0.12 m | 224 | very fast, tiny amplitude | 0 to 10 m | bait balls by the thousand, glass minnow clouds; everything eats them |
| `fish_lanternfish` | 0.08 m | 664 | quick small beats | 200 to 1000 m, rises at night | loose swarms in the deep, belly lights |

### fish_large.glb

| mesh | size | tris | tail beat | depth | behavior | danger |
| --- | --- | --- | --- | --- | --- | --- |
| `fish_barracuda` | 1.2 m | 3046 | hangs still, then an explosive burst | 0 to 30 m | lone adults hovering at the reef edge and over the wreck, watching | harmless to a grown turtle, takes hatchlings |
| `fish_tarpon` | 1.8 m | 3018 | slow, powerful, deep | 0 to 30 m | schools of 5 to 30 in passes and around the wreck, rolls at the surface | harmless |
| `fish_snook` | 0.9 m | 3030 | slow wave, sudden bursts | 0 to 20 m | small groups facing the current at passes, piers, mangroves | harmless, may take a hatchling |
| `fish_goliath_grouper` | 2.0 m | 3270 | very slow and lazy | 5 to 50 m | lives in the wreck, alone, barely moves, booms | harmless to adults, can gulp a hatchling |
| `fish_mahi` | 1.2 m | 3054 | fast, stiff body | 0 to 30 m | small fast packs under the sargassum line (bull male) | eats hatchlings in the weed |
| `eel_green_moray` | 1.6 m | 2678 | slow whole-body eel wave | 3 to 40 m | head out of a hole in reef or wreck, mouth working; posed with a gentle S | harmless unless crowded |
| `ray_southern_stingray` | 1.2 m across, 2.34 m with tail | 3668 | ripples the disc edge front to back | 0 to 25 m | rests on sand (origin 0.05 m above it), alone or in pairs | harmless |
| `ray_cownose` | 0.9 m across, 1.35 m with tail | 3812 | bird-like flapping | 0 to 20 m | migrates in great schools near the surface | harmless |
| `ray_manta` | 4.0 m across, 3.9 m with tail | 4316 | slow deep wing beats | 0 to 40 m | rare lone visitor in open water | harmless |

### fish_reef.glb (group E; one or two at a time, each group with a mind of its own: `src/creatures/reef-life.js`)

| mesh | length | tris (far) | how to know it | behavior in the game |
| --- | --- | --- | --- | --- |
| `fish_hogfish` | 0.50 m | 1386 (388) | long snout, maroon cap, three long back spines, black spot | roots in the sand, comes along with a turtle |
| `fish_blue_angelfish` | 0.40 m | 1128 (284) | pale rims on every scale, blue edged gill cover, yellow tail edge, no crown | pairs, pick at rock, curious |
| `fish_rock_beauty` | 0.25 m | 1128 (284) | yellow in front, black behind, yellow tail, blue lips | alone, shy, keeps to its rock |
| `fish_queen_triggerfish` | 0.45 m | 1466 (408) | two blue bands over the cheek, streamers on tail and back fin | alone, sculls with back and anal fin |
| `fish_porkfish` | 0.28 m | 1080 (276) | two black bars, gold lines on silver blue | small groups at the arch and the garden, half size as cleaners |
| `fish_spotfin_butterflyfish` | 0.18 m | 1116 (282) | white disc, yellow fins, black bar through the eye, black spot on the back fin | pairs |
| `fish_scrawled_cowfish` | 0.40 m | 1808 (410) | a box with two horns, blue scrawl | alone, blows in the sand |
| `ray_spotted_eagle` | 1.9 m across, 3.9 m with tail | 2616 (442) | white spots and rings on dark blue, duck bill, whip tail | three abreast, past her at eye height |

### sharks.glb

| mesh | length | tris | tail beat | depth | behavior | danger |
| --- | --- | --- | --- | --- | --- | --- |
| `shark_blacktip` | 1.6 m | 11688 | fast, stiff | 0 to 30 m | schools along the beach in winter, leaps and spins | takes hatchlings and small juveniles |
| `shark_bull` | 2.6 m | 11692 | slow, heavy | 0 to 30 m | alone in passes, bays, murky water | **hunts turtles** |
| `shark_tiger` | 3.6 m | 11688 | slow, wide, lazy | 0 to 100 m | alone, patrols reef edges and open water | **the main turtle hunter** |
| `shark_nurse` | 2.4 m | 11300 | slow and sinuous | 1 to 40 m | lies still under ledges by day, often piled in groups (origin 0.19 m above the sand) | harmless |
| `shark_sixgill` | 3.5 m | 11320 | very slow, sluggish | 200 to 1000 m | lone giant of the deep, glowing green eye | slow scavenger, treat as ambient |
| `shark_whale` | 9.0 m | 8096 | very slow sweep of the whole rear body | 0 to 50 m | rare gentle giant feeding near the surface | harmless |

### mammals.glb (vertical tail strokes; all harmless)

| mesh | length | tris | tail beat | depth | behavior |
| --- | --- | --- | --- | --- | --- |
| `dolphin_bottlenose` | 2.6 m | 7412 | medium tempo, flex in the rear third | 0 to 30 m | pods of 2 to 15, playful, surfaces to breathe every half minute |
| `manatee` | 3.0 m | 9304 | slow paddle strokes, long glides | 0 to 6 m | seagrass shallows, alone or a few, breathes every few minutes |
| `whale_rices` | 12 m | 5376 | slow, long, low amplitude | surface over 100 to 400 m of water | the Gulf's own baleen whale, alone or in pairs, about 50 left |

## How a head is made (December 2026)

- `Body(..., disp=fn, warp=k)`: `disp(x, th, y, lat)` pushes the skin in or out along its normal (brows, eye hollows, folds,
  a jaw line), and a `warp` below 1 gives the head more of the texture than the tail.
- Sharks have a cut mouth with lips and real blades for teeth (`Mouth` in `species_sharks.py`), brows, gill flaps and a tail
  that grows out of the spine (`run_up`). `cleft()` in `parts.py` presses a mouth line into any other head, `side_teeth()`
  stands needles in it (the barracuda).
- `densify()` rounds every fin outline, except at sharp corners.
- Close looks: `--render portrait --views quarter,front,side,whole --only <name> --tag n1`.

## Weak spots

- Textures are painted, not scanned. Scales are a regular lattice, mottling is noise.
- Only the sharks have an open mouth. The mouths of the other fish are a painted line.
- Pectoral fins of bony fish are opaque sheets (no alpha anywhere), so they look a little like paper up close.
- Whale throat grooves and whale shark body ridges are normal map only.
- The moray's S pose is baked, the shader wave adds to it. Ray tails are rigid.
- The lookdown and the moray are the least convincing shapes. The Rice's whale was built from Bryde's whale references
  (same body plan), since good photos of Rice's whale are scarce.
