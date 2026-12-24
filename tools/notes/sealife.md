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
| `public/assets/models/fish_small.glb` | 11 reef and schooling fish | 1.31 MB | one 2048 atlas (base, normal, ORM) |
| `public/assets/models/fish_large.glb` | 5 large fish, moray, 3 rays | 1.23 MB | one 2048 atlas |
| `public/assets/models/sharks.glb` | 6 sharks | 0.56 MB | one 2048 atlas |
| `public/assets/models/mammals.glb` | dolphin, manatee, Rice's whale | 0.66 MB | one 2048 atlas |

Each animal is one mesh on its own node, node name = mesh name (table below), all at the origin with identity
transforms. One material per file (named like the file), `doubleSided: true`, opaque, base color + normal (OpenGL) +
ORM (R = AO, G = roughness, B = metallic). Compression: meshopt + WebP, done by `sealife_lib/compress.cjs`.

Verified: parsed all four with the project's own three.js `GLTFLoader` + `MeshoptDecoder` in Node, and read back with
glTF-Transform. Not yet seen running in the game.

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
| `fish_sergeant_major` | 0.15 m | 412 | fast shallow, sculls with pectorals | 1 to 15 m | loose hovering groups over reef tops, pilings, the wreck deck |
| `fish_yellowtail_snapper` | 0.40 m | 434 | fast shallow | 3 to 30 m | mid-water schools above the reef, curious, follows swimmers |
| `fish_french_grunt` | 0.20 m | 412 | small quick beats, mostly hovering | 2 to 20 m | dense still schools under ledges and coral heads by day |
| `fish_blue_tang` | 0.25 m | 416 | rows with pectorals, tail for bursts | 2 to 20 m | roaming grazing schools sweeping over the reef |
| `fish_stoplight_parrotfish` | 0.40 m | 438 | flaps pectorals, tail for bursts | 2 to 25 m | alone or in threes, nibbling coral (terminal male colors) |
| `fish_queen_angelfish` | 0.35 m | 420 | slow glide | 3 to 40 m | alone or in pairs near sponges, shy |
| `fish_spadefish` | 0.40 m | 424 | slow steady | 3 to 30 m | big slow schools circling wrecks in mid-water |
| `fish_lookdown` | 0.30 m | 414 | quick shallow | 1 to 30 m | small tight schools over sand, flashing like mirrors |
| `fish_pinfish` | 0.18 m | 412 | quick | 0 to 10 m | loose groups in seagrass and shallows |
| `fish_scaled_sardine` | 0.12 m | 146 | very fast, tiny amplitude | 0 to 10 m | bait balls by the thousand, glass minnow clouds; everything eats them |
| `fish_lanternfish` | 0.08 m | 354 | quick small beats | 200 to 1000 m, rises at night | loose swarms in the deep, belly lights |

### fish_large.glb

| mesh | size | tris | tail beat | depth | behavior | danger |
| --- | --- | --- | --- | --- | --- | --- |
| `fish_barracuda` | 1.2 m | 1310 | hangs still, then an explosive burst | 0 to 30 m | lone adults hovering at the reef edge and over the wreck, watching | harmless to a grown turtle, takes hatchlings |
| `fish_tarpon` | 1.8 m | 1314 | slow, powerful, deep | 0 to 30 m | schools of 5 to 30 in passes and around the wreck, rolls at the surface | harmless |
| `fish_snook` | 0.9 m | 1318 | slow wave, sudden bursts | 0 to 20 m | small groups facing the current at passes, piers, mangroves | harmless, may take a hatchling |
| `fish_goliath_grouper` | 2.0 m | 1402 | very slow and lazy | 5 to 50 m | lives in the wreck, alone, barely moves, booms | harmless to adults, can gulp a hatchling |
| `fish_mahi` | 1.2 m | 1326 | fast, stiff body | 0 to 30 m | small fast packs under the sargassum line (bull male) | eats hatchlings in the weed |
| `eel_green_moray` | 1.6 m | 1462 | slow whole-body eel wave | 3 to 40 m | head out of a hole in reef or wreck, mouth working; posed with a gentle S | harmless unless crowded |
| `ray_southern_stingray` | 1.2 m across, 2.34 m with tail | 1212 | ripples the disc edge front to back | 0 to 25 m | rests on sand (origin 0.05 m above it), alone or in pairs | harmless |
| `ray_cownose` | 0.9 m across, 1.35 m with tail | 1260 | bird-like flapping | 0 to 20 m | migrates in great schools near the surface | harmless |
| `ray_manta` | 4.0 m across, 3.9 m with tail | 1492 | slow deep wing beats | 0 to 40 m | rare lone visitor in open water | harmless |

### sharks.glb

| mesh | length | tris | tail beat | depth | behavior | danger |
| --- | --- | --- | --- | --- | --- | --- |
| `shark_blacktip` | 1.6 m | 2658 | fast, stiff | 0 to 30 m | schools along the beach in winter, leaps and spins | takes hatchlings and small juveniles |
| `shark_bull` | 2.6 m | 2658 | slow, heavy | 0 to 30 m | alone in passes, bays, murky water | **hunts turtles** |
| `shark_tiger` | 3.6 m | 2658 | slow, wide, lazy | 0 to 100 m | alone, patrols reef edges and open water | **the main turtle hunter** |
| `shark_nurse` | 2.4 m | 2690 | slow and sinuous | 1 to 40 m | lies still under ledges by day, often piled in groups (origin 0.19 m above the sand) | harmless |
| `shark_sixgill` | 3.5 m | 2586 | very slow, sluggish | 200 to 1000 m | lone giant of the deep, glowing green eye | slow scavenger, treat as ambient |
| `shark_whale` | 9.0 m | 4912 | very slow sweep of the whole rear body | 0 to 50 m | rare gentle giant feeding near the surface | harmless |

### mammals.glb (vertical tail strokes; all harmless)

| mesh | length | tris | tail beat | depth | behavior |
| --- | --- | --- | --- | --- | --- |
| `dolphin_bottlenose` | 2.6 m | 3328 | medium tempo, flex in the rear third | 0 to 30 m | pods of 2 to 15, playful, surfaces to breathe every half minute |
| `manatee` | 3.0 m | 3180 | slow paddle strokes, long glides | 0 to 6 m | seagrass shallows, alone or a few, breathes every few minutes |
| `whale_rices` | 12 m | 5376 | slow, long, low amplitude | surface over 100 to 400 m of water | the Gulf's own baleen whale, alone or in pairs, about 50 left |

## Weak spots

- Textures are painted, not scanned. They read well at swimming distance and in schools, less so nose to nose:
  scales are a regular lattice, mottling is noise.
- Mouths are painted lines (plus a normal map groove), never open geometry. Shark teeth are a row of pale dashes.
  The nictitating eyelid is a painted pale lower crescent on the eye disc. Eyes are small textured domes.
- Bony fish pectoral fins are opaque sheets (no alpha anywhere), so they look a little like paper up close.
- Fins pierce the body, there is no modeled fillet at the root. Small fish fin outlines are visibly polygonal.
- Whale throat grooves, head ridges, whale shark body ridges and manatee wrinkles are normal map only.
- The moray's S pose is baked, the shader wave adds to it. Ray tails are rigid.
- Lengths with a jutting lower jaw run about 1 percent long (barracuda 1.21 m, tarpon 1.84 m).
- The lookdown and moray are the least convincing shapes. The Rice's whale was built from Bryde's whale references
  (same body plan), since good photos of Rice's whale are scarce.
