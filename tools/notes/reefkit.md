# Hand-over: reef kit (soft, living, swaying and edible things)

56 meshes in three files, all procedural (Blender 5.3.1 + numpy, no third-party assets, so there is no credits file).
Nothing is committed.

| File | MB | Meshes | Triangles | Groups | Atlases inside |
|---|---|---|---|---|---|
| `public/assets/models/reef_drifters.glb` | 1.57 | 22 | 18,841 | A jellyfish and drifters, B sargassum, F debris | `jelly`, `sarg`, `debris` (1024 each) |
| `public/assets/models/reef_plants.glb` | 2.56 | 20 | 18,384 | C seagrass and algae, D soft reef builders | `greens` (1024), `soft` (2048) |
| `public/assets/models/reef_animals.glb` | 1.59 | 14 | 20,876 | E bottom animals | `animals` (2048) |

Script: `tools/blender/reefkit.py` with modules in `tools/blender/reefkit_lib/`. Check renders: `tools/blender/out/reefkit/`.

## Read this first

1. **COLOR_0 is data, not color.** GLTFLoader sets `material.vertexColors = true` when it sees COLOR_0, which multiplies the
   base color by the weights (a rigid sponge with R = G = B = 0 renders black). Set `material.vertexColors = false` on the
   loaded materials, or replace them with the game's own shaders. COLOR_0 is RGBA, unsigned byte normalized, linear.
2. **Every mesh is its own top level node, named like the mesh, with an identity transform.** Positions are 32 bit floats
   in meters, so `gltf.scene.getObjectByName(name).geometry` can go straight into an `InstancedMesh`. This is deliberate:
   `gltf-transform meshopt` and `optimize` (and Blender's own meshopt option) quantize positions and put a scale and
   offset on each node. The export uses a small custom CLI command instead (`reefkit_lib/gltf_transform.config.mjs`):
   normals, UVs and colors are quantized, positions are not, and all buffers are meshopt encoded.
3. Needs `GLTFLoader.setMeshoptDecoder(MeshoptDecoder)`. Extensions: `EXT_meshopt_compression`, `EXT_texture_webp`,
   `KHR_mesh_quantization` (normals i16, UVs u16, colors u8). No tangents (three.js derives them in the shader).
   Checked: all three files parse with the project's three.js 0.186 GLTFLoader, 56 meshes, identity nodes, float
   positions, 4 component colors. `gltf-transform inspect` shows one primitive per mesh and COLOR_0 on every mesh.
4. +Y up, meters, real size. Animals face +Z. One primitive and one material per mesh.
5. Origins: things that grow from the bottom or sit on it have y = 0 at the sand. Drifters have the origin at the center of
   the bell or body (for the long trailing jellies that is the bell, not the middle of the bounding box).
   `portuguese_man_o_war` and `sargassum_mat` have y = 0 on the sea surface.

## Vertex color (COLOR_0, linear)

- **R, sway.** 0 at the anchor, 1 at the free tips. Blades, fronds, whips, tentacles, legs, antennae, spines, eye stalks,
  loose plastic. For free drifters with no anchor (fronds, salp chain, torn bag, line tangle) R grows outward from the
  middle or from the stem. Rigid things are 0 all over.
- **G, pulse.** Jellyfish bells: 0 at the apex, 1 at the margin (marginal tentacles and fringes are 1 so they ride the
  margin). Also 1 at the free ends of polyps, anemone tentacles and worm radioles (use it to retract them), on the comb
  jelly lobes, in the middle of each salp, on the octopus mantle (breathing), on the sea cucumber (peristalsis, weak) and
  its feeding tentacles, and from the hinge to the margin of the scallop's upper valve (0 to 1, to clap it shut).
  `plastic_bag_drifting` carries a bell style G on purpose, so the same shader makes it pulse like a jellyfish.
- **B, glow or rim mask.** 1 where the animal should shimmer, flash or catch a rim light: the eight comb rows of
  `jelly_comb`, bell margins, salp gut nuclei, the man o' war crest, the fluorescent ridges of `sponge_vase_azure`,
  anemone tentacle tips, tunicate siphon rims, the blue eyes of `scallop_bay`, conch eyes, the blue lines on the urchin
  test, the whole mantle of `squid_reef` (color flashes), the mylar balloon, the hook.
- **A, thickness.** 1 is thick and opaque, 0 is thin and clear. It is below 1 only on the translucent meshes (group A,
  the plastic film meshes, `tunicate_cluster`, and as a hint on `shrimp_pink` and `squid_reef`). Everything else is 1.

Exact ranges per mesh are in the tables below. The check renders `weights_*.png` (RGB) and `thick_*.png` (A) in
`tools/blender/out/reefkit/` show the gradients.

## Materials

| Material | Atlas | glTF alpha mode | Double sided | Textures | Used by |
|---|---|---|---|---|---|
| `reef_jelly` | `jelly` 1024 | BLEND | yes | base color + alpha, normal | all of group A |
| `reef_sargassum` | `sarg` 1024 | MASK 0.5 | yes | base color + alpha, normal | all of group B |
| `reef_debris` | `debris` 1024 | MASK 0.5 | yes | base color + alpha, normal, ORM | balloon, line tangle, net, trap |
| `reef_debris_film` | `debris` 1024 | BLEND | yes | same images | both bags, six pack ring, bottle |
| `reef_greens` | `greens` 1024 | MASK 0.5 | yes | base color + alpha, normal | all of group C |
| `reef_soft` | `soft` 2048 | OPAQUE | no | base color, normal, ORM | whips, sponges, anemone |
| `reef_soft_cutout` | `soft` 2048 | MASK 0.5 | yes | same images | sea fan, sea plume, both worms |
| `reef_soft_glass` | `soft` 2048 | BLEND | yes | same images | tunicate cluster |
| `reef_animals` | `animals` 2048 | OPAQUE | no | base color, normal, ORM | all of group E |

- **Translucent meshes (BLEND).** The base color is pigment only, and its alpha is pigment opacity (gonads, stripes,
  comb plates, print on the bag are near 1, clear bell or film is 0.05 to 0.3). Vertex A is wall thickness. The check
  renders use `opacity = clamp(texture.a + fresnel * (0.22 + 0.45 * A))` over a half translucent surface, which is a fair
  starting point for the game's shader. With the stock three.js material they just alpha blend, with no depth sorting help.
- **Alpha tested meshes (MASK).** Thin sheets are single sided geometry in double sided materials. The fine lattices
  (`sea_fan_purple`, `ghost_net_panel`, `crab_trap`) thin out and sparkle under plain alpha test with mipmaps: use
  alpha to coverage, or alpha hash, or a negative mip bias on the alpha.
  Leaves and blades want a little fake back light (the check renders mix in 35 percent translucency), most of all
  `sargassum_mat` seen from below against the surface.
- **Opaque meshes** are single sided and closed wherever they can be seen (they are open only against the sand or
  inside another part, and the three shells are open underneath, where the foot sits). Fins, tail fans, mantle
  curtains and other thin parts on them have real back faces.
- ORM is the glTF layout (R occlusion, G roughness, B metallic). Metallic is used only by the balloon, hook, sinker and
  trap wire. The atlases without ORM use the material's roughness factor.

## Meshes

Sizes are the bounding box in glTF axes: W along X, H along Y (up), D along Z. The R, G, B, A columns are the range
of each vertex color channel on that mesh.

### Group A: jellyfish and drifters (`reef_drifters.glb`, atlas `jelly` 1024)

| Mesh | Size W x H x D (m) | Triangles | Material | Treatment | Origin | R | G | B | A | Real size and notes |
|---|---|---|---|---|---|---|---|---|---|---|
| `jelly_moon` | 0.25 x 0.08 x 0.25 | 1408 | `reef_jelly` | translucent, double sided | center | 0 to 1 | 0 to 1 | 0 to 1 | 0 to 1 | Bell 25 cm across, 8 cm tall with the oral arms. Aurelia. Four horseshoe gonads are tubes under the bell plus paint on the bell. |
| `jelly_cannonball` | 0.20 x 0.21 x 0.20 | 2448 | `reef_jelly` | translucent, double sided | center | 0 to 0.45 | 0 to 1 | 0 to 1 | 0.55 to 1 | Bell 20 cm across, 21 cm tall with the arm cluster. Stomolophus, the Gulf cabbagehead. Firm milky dome, brown speckled rim, no tentacles. |
| `jelly_sea_nettle` | 0.24 x 1.14 x 0.32 | 1516 | `reef_jelly` | translucent, double sided | center | 0 to 1 | 0 to 1 | 0 to 1 | 0.1 to 1 | Bell 17 cm across, trails 1.15 m. Chrysaora. 24 twisted ribbon tentacles and 4 frilly oral arms. Origin at the bell center. |
| `jelly_comb` | 0.05 x 0.08 x 0.03 | 796 | `reef_jelly` | translucent, double sided | center | 0 | 0 to 1 | 0 to 1 | 0.05 to 1 | 9 cm long, 5 cm wide. Mnemiopsis. B = 1 runs down the eight comb rows (4 long, 4 short). Mouth and the two lobes point down. |
| `jelly_moon_small` | 0.25 x 0.08 x 0.25 | 124 | `reef_jelly` | translucent, double sided | center | 0 to 1 | 0 to 1 | 0 to 1 | 0 to 0.9 | Same size as jelly_moon (25 cm): scale down for swarms. Cheap swarm version: gonads are paint only. |
| `salp_chain` | 0.37 x 0.09 x 0.11 | 1232 | `reef_jelly` | translucent, double sided | center | 0.05 to 1 | 0 to 0.9 | 0.3 to 1 | 0.15 to 1 | Chain 36 cm long, each zooid 3.7 cm. 14 barrel zooids in two rows, each with an orange gut nucleus (B = 1). R grows from the middle of the chain to both ends. |
| `portuguese_man_o_war` | 0.39 x 1.45 x 0.19 | 1050 | `reef_jelly` | translucent, double sided | waterline | 0 to 1 | 0 | 0.1 to 1 | 0.18 to 1 | Float 22 cm long, 9 cm above the water, tentacles to 1.35 m. Physalia. A danger, not food. Origin on the waterline under the float: put y = 0 on the sea surface. |

### Group B: sargassum (`reef_drifters.glb`, atlas `sarg` 1024)

| Mesh | Size W x H x D (m) | Triangles | Material | Treatment | Origin | R | G | B | A | Real size and notes |
|---|---|---|---|---|---|---|---|---|---|---|
| `sargassum_frond_a` | 0.35 x 0.17 x 0.20 | 516 | `reef_sargassum` | alpha test, double sided | center | 0.15 to 1 | 0 | 0 | 1 | Main stem 30 cm, 35 cm with leaves. Even frond with five side branches. Leaves and bladders are alpha cards on 3 sided stems. |
| `sargassum_frond_b` | 0.29 x 0.18 x 0.24 | 626 | `reef_sargassum` | alpha test, double sided | center | 0.15 to 1 | 0 | 0 | 1 | Main stem 27 cm, 29 cm with leaves, bushy. Bushy, with many air bladders. |
| `sargassum_frond_c` | 0.38 x 0.17 x 0.17 | 366 | `reef_sargassum` | alpha test, double sided | center | 0.15 to 1 | 0 | 0 | 1 | Main stem 32 cm, 38 cm with leaves, sparse. Young sparse tip with long narrow leaves. |
| `sargassum_mat` | 2.75 x 0.90 x 2.67 | 3240 | `reef_sargassum` | alpha test, double sided | waterline | 0.12 to 1 | 0 | 0 | 1 | 2 m x 2 m tile (geometry overhangs to about 2.9 m), 15 cm thick, strands hang to 80 cm. Instance on a 2 m pitch: the clump cards overhang the tile so neighbours interlock without a seam. Origin at the tile center on the waterline: put y = 0 on the sea surface. |
| `sargassum_fish` | 0.06 x 0.07 x 0.10 | 112 | `reef_sargassum` | alpha test, double sided | center | 0 to 1 | 0 | 0 | 1 | 8 cm frogfish. Histrio. Lumpy body with fan fins as alpha cards. R wiggles the tail and fin edges. |
| `sargassum_crab` | 0.08 x 0.02 x 0.06 | 204 | `reef_sargassum` | alpha test, double sided | center | 0 to 1 | 0 | 0 | 1 | 4.5 cm across the shell, 8 cm with legs. Sargassum swimming crab. Legs are alpha cards with R from the body to the tips. |
| `sargassum_shrimp` | 0.03 x 0.02 x 0.07 | 112 | `reef_sargassum` | alpha test, double sided | center | 0 to 1 | 0 | 0 | 1 | 3.5 cm body, 6 cm with antennae. Sargassum shrimp. Legs and tail fan are alpha cards. |

### Group F: plastic and fishing debris (`reef_drifters.glb`, atlas `debris` 1024)

| Mesh | Size W x H x D (m) | Triangles | Material | Treatment | Origin | R | G | B | A | Real size and notes |
|---|---|---|---|---|---|---|---|---|---|---|
| `plastic_bag_drifting` | 0.34 x 0.57 x 0.34 | 916 | `reef_debris_film` | translucent, double sided | center | 0 to 1 | 0 to 1 | 0 to 0.8 | 0.1 to 0.2 | 32 cm across, 56 cm tall with the handles. Grocery bag billowed mouth down, so it reads as a jellyfish: G runs 0 at the closed top to 1 at the mouth like a bell, handles trail like oral arms. A about 0.1 (thin film). |
| `plastic_bag_torn` | 0.38 x 0.52 x 0.28 | 416 | `reef_debris_film` | translucent, double sided | center | 0.04 to 1 | 0.04 to 0.5 | 0.02 to 0.3 | 0.1 | Torn sheet 36 cm x 46 cm, twisted. A shredded bag: twisted film with holes and ragged edges in the alpha. |
| `balloon_with_ribbon` | 0.38 x 1.56 x 0.15 | 648 | `reef_debris` | alpha test, double sided | center | 0.2 to 1 | 0 | 0.3 to 1 | 1 | Foil balloon 38 cm across on a 1.15 m ribbon. Deflated crinkled mylar balloon (metallic in the ORM map), neck down, with a curling ribbon. B = 1 on the foil for glints. Origin at the balloon center. |
| `six_pack_ring` | 0.21 x 0.10 x 0.14 | 192 | `reef_debris_film` | translucent, double sided | center | 0 to 1 | 0 | 0.3 | 0.25 | 21 cm x 14 cm yoke, six 5.5 cm rings. Six pack yoke: the ring shapes are alpha on a warped sheet. |
| `bottle_plastic` | 0.07 x 0.21 x 0.07 | 544 | `reef_debris_film` | translucent, double sided | center | 0 | 0 | 0 to 0.3 | 0.14 to 1 | Half liter bottle, 20.6 cm tall, 6.5 cm across. Dented PET bottle with a blue cap and half a label. Wall A = 0.14, cap A = 1. Stands along Y, origin at the center. |
| `fishing_line_tangle` | 0.35 x 0.34 x 0.29 | 1035 | `reef_debris` | alpha test, double sided | center | 0.02 to 1 | 0 | 0.2 to 1 | 1 | Tangle 35 cm across, hook 3.5 cm. Monofilament bird's nest with a hook and an egg sinker on the trailing end. R rises toward the loose ends. |
| `ghost_net_panel` | 3.03 x 3.01 x 0.49 | 928 | `reef_debris` | alpha test, double sided | center | 0 to 1 | 0 | 0 to 0.4 | 1 | 3 m x 3 m panel, 8 cm mesh, four floats on the top edge. Slack gill net hanging from a float line. Alpha lattice. Tiles side by side along X (the slack is periodic). R = 0 on the float line, 1 on the lead line. Origin at the panel center. |
| `crab_trap` | 0.77 x 3.46 x 0.76 | 412 | `reef_debris` | alpha test, double sided | base | 0 to 1 | 0 | 0 | 1 | Wire trap 60 x 60 x 45 cm with 3 m of rope. Blue crab trap: wire mesh box (alpha lattice), frame bars, two entrance funnels, bait well, and a rope rising 3 m (R from 0 to 1 up the rope). |

### Group C: seagrass and algae (`reef_plants.glb`, atlas `greens` 1024)

| Mesh | Size W x H x D (m) | Triangles | Material | Treatment | Origin | R | G | B | A | Real size and notes |
|---|---|---|---|---|---|---|---|---|---|---|
| `seagrass_turtle_a` | 0.25 x 0.30 x 0.21 | 104 | `reef_greens` | alpha test, double sided | base | 0 to 1 | 0 | 0 | 1 | Tuft 30 cm tall, blades 1.2 cm wide. Thalassia, 9 ribbon blades in three shoots: young, mature with epiphytes, one bitten. |
| `seagrass_turtle_b` | 0.13 x 0.30 x 0.22 | 64 | `reef_greens` | alpha test, double sided | base | 0 to 1 | 0 | 0 | 1 | Tuft 30 cm tall, blades 1.2 cm wide. Grazed tuft: 6 blades, half of them bitten short by turtles. |
| `seagrass_manatee` | 0.38 x 0.30 x 0.28 | 130 | `reef_greens` | alpha test, double sided | base | 0 to 1 | 0 | 0 | 1 | 13 thin blades to 34 cm, 2.4 mm wide. Syringodium. Twisted thin ribbons shaded round by the normal map. |
| `algae_caulerpa` | 0.33 x 0.11 x 0.12 | 216 | `reef_greens` | alpha test, double sided | base | 0 to 1 | 0 | 0 | 1 | Runner 30 cm long, feathers 6 to 10 cm tall. Caulerpa sertularioides. A 3 sided runner on the sand with 11 crossed feather cards. |
| `algae_red` | 0.26 x 0.14 x 0.25 | 96 | `reef_greens` | alpha test, double sided | base | 0 to 1 | 0 | 0 | 1 | Clump 22 cm across, 14 cm tall. Gracilaria. 16 bent branch cards fanned in all directions. |
| `algae_halimeda` | 0.10 x 0.09 x 0.07 | 262 | `reef_greens` | alpha test, double sided | base | 0.04 to 0.66 | 0 | 0 | 1 | Bush 12 cm tall. Chains of calcified discs, each disc one card turned against the last. |
| `algae_sea_lettuce` | 0.27 x 0.15 x 0.24 | 324 | `reef_greens` | alpha test, double sided | base | 0 to 1 | 0 | 0 | 1 | 25 cm across, 14 cm tall. Ulva. Six ruffled sheets with ragged, holed edges. |

### Group D: soft reef builders (`reef_plants.glb`, atlas `soft` 2048)

| Mesh | Size W x H x D (m) | Triangles | Material | Treatment | Origin | R | G | B | A | Real size and notes |
|---|---|---|---|---|---|---|---|---|---|---|
| `sea_fan_purple` | 0.62 x 0.51 x 0.09 | 2030 | `reef_soft_cutout` | alpha test, double sided | base | 0 to 0.79 | 0 | 0 | 1 | Fan 62 cm wide, 53 cm tall. Gorgonia. Alpha lattice on a curved sheet, with the main ribs as tubes. Faces +Z and -Z (flat side to the current). |
| `sea_whip_a` | 0.40 x 0.56 x 0.38 | 1095 | `reef_soft` | opaque | base | 0 to 0.94 | 0 to 1 | 0 | 1 | 56 cm tall whips, 8 mm thick. Leptogorgia, orange. Long sparse whips. White polyps are in the color and normal maps. G rises to 1 at the tips. |
| `sea_whip_b` | 0.13 x 0.38 x 0.26 | 1030 | `reef_soft` | opaque | base | 0 to 0.87 | 0 to 1.2 | 0 | 1 | 38 cm tall candelabra, 1.7 cm thick at the base. Purple sea rod, forked four times. Polyps in the maps. |
| `sea_plume` | 0.52 x 0.63 x 0.49 | 928 | `reef_soft_cutout` | alpha test, double sided | base | 0 to 1 | 0 to 1 | 0 | 1 | 63 cm tall, 7 plumes. Sea plume. Tube stems with crossed alpha cards for the feathery branchlets. |
| `sponge_barrel` | 0.75 x 0.82 x 0.75 | 2752 | `reef_soft` | opaque | base | 0 | 0 | 0 | 1 | 80 cm tall, 70 cm across, hollow to 30 cm above the base. Giant barrel sponge: ribbed wall, thin lip, open cavity. Rigid (R = 0). |
| `sponge_tube_yellow` | 0.33 x 0.38 x 0.26 | 1092 | `reef_soft` | opaque | base | 0 to 0.5 | 0 | 0 | 1 | Cluster of 6 tubes, tallest 38 cm, 7 cm across each. Yellow tube sponge. Hollow tubes with dark insides. R reaches 0.5 at the rims. |
| `sponge_vase_azure` | 0.26 x 0.28 x 0.26 | 1008 | `reef_soft` | opaque | base | 0 | 0 | 0 to 1 | 1 | 28 cm tall vase, 26 cm across. Azure vase sponge with fluted convoluted ridges. B = 1 on the ridges: it fluoresces. |
| `sponge_rope_red` | 0.38 x 0.61 x 0.49 | 970 | `reef_soft` | opaque | base | 0 to 0.7 | 0 | 0 | 1 | Ropes to 60 cm long, 3.5 cm thick. Red rope sponge: lumpy branching ropes with dark oscules. |
| `sponge_encrusting_orange` | 0.42 x 0.08 x 0.35 | 684 | `reef_soft` | opaque | base | 0 | 0 | 0 | 1 | Mound 40 cm across, 8 cm high. Orange encrusting sponge with raised oscules. Rigid. |
| `tunicate_cluster` | 0.10 x 0.03 x 0.11 | 1716 | `reef_soft_glass` | translucent, double sided | base | 0 to 1 | 0 to 1 | 0 to 1 | 0.15 to 1 | 13 sea squirts, 2 to 3.5 cm tall, cluster 10 cm across. Bluebell tunicates: translucent vases with bright siphon rims (B = 1, A = 1 at the rims, A near 0.15 on the walls). |
| `anemone_giant` | 0.31 x 0.21 x 0.28 | 2466 | `reef_soft` | opaque | base | 0 to 1 | 0 to 1 | 0 to 1 | 1 | Crown 30 cm across, 20 cm tall. Condylactis: 61 tentacles with swollen pink tips. R and G run 0 at the disc to 1 at the tips, B marks the tips. |
| `christmas_tree_worms` | 0.06 x 0.04 x 0.04 | 737 | `reef_soft_cutout` | alpha test, double sided | base | 0 to 0.35 | 0 to 1 | 0 to 0.6 | 1 | Pair of spiral crowns, 4.5 cm tall, 6 cm across. One worm: two spiral crowns on a short tube. G = 1 at the radiole tips for the snap retract, origin at the tube mouth. |
| `feather_duster_worm` | 0.11 x 0.14 x 0.09 | 680 | `reef_soft_cutout` | alpha test, double sided | base | 0 to 1 | 0 to 1 | 0 | 1 | 14 cm tall with the crown, tube 9 cm, crown 10 cm across. Feather duster: a parchment tube with a double funnel of banded radioles (alpha). G = 1 at the tips for the retract. |

### Group E: bottom animals (`reef_animals.glb`, atlas `animals` 2048)

| Mesh | Size W x H x D (m) | Triangles | Material | Treatment | Origin | R | G | B | A | Real size and notes |
|---|---|---|---|---|---|---|---|---|---|---|
| `crab_blue` | 0.30 x 0.05 x 0.24 | 1496 | `reef_animals` | opaque | base | 0 to 1 | 0 | 0 | 1 | 17 cm across the spines, 30 cm with claws and legs. Blue crab: olive shell with long side spines, blue claws with red tips, swimming paddles. R runs from 0 at the body to 1 at the leg tips. |
| `crab_stone` | 0.24 x 0.06 x 0.18 | 1328 | `reef_animals` | opaque | base | 0 to 1 | 0 | 0 | 1 | 11 cm shell, 24 cm with legs. Stone crab: smooth oval shell, massive black fingered claws (the right one is the crusher), banded legs. |
| `crab_spider_decorator` | 0.30 x 0.10 x 0.20 | 1726 | `reef_animals` | opaque | base | 0 to 1 | 0 | 0 | 1 | Shell 7.5 cm long, 30 cm leg span. Decorator spider crab: pear shaped shell on long legs, dressed in tufts of sponge and algae (R sways the tufts and legs). |
| `shrimp_pink` | 0.13 x 0.05 x 0.16 | 892 | `reef_animals` | opaque | base | 0 to 1 | 0 | 0 | 0.35 to 1 | Body 12 cm, antennae trail 17 cm. Gulf pink shrimp with the dark side spot. A is below 1 everywhere (0.35 to 0.7): treat as translucent if wanted. R: antennae, legs, swimmerets, tail. |
| `conch_queen` | 0.21 x 0.15 x 0.25 | 1818 | `reef_animals` | opaque | base | 0 to 1 | 0 | 0 to 1 | 1 | Shell 23 cm long, 19 cm wide across the lip. Queen conch, alive: flared pink lip, stalked ringed eyes (B = 1) and proboscis out front, sickle operculum. R waves the eye stalks. |
| `conch_fighting` | 0.07 x 0.05 x 0.11 | 1978 | `reef_animals` | opaque | base | 0 to 1 | 0 | 0 to 1 | 1 | Shell 9.5 cm long. Florida fighting conch, alive: thick dark orange shell, short shoulder knobs, eyes on stalks. |
| `whelk_lightning` | 0.17 x 0.14 x 0.22 | 1608 | `reef_animals` | opaque | base | 0 to 1 | 0 | 0 | 1 | Shell 22 cm long. Lightning whelk, left handed (opening on the animal's left), with its dark foot, siphon and tentacles out. |
| `lobster_spiny` | 0.58 x 0.21 x 0.72 | 2014 | `reef_animals` | opaque | base | 0 to 1 | 0 | 0 | 1 | Body 33 cm, antennae reach 40 cm ahead. Caribbean spiny lobster: horns over the eyes, spotted tail, striped legs. Antenna whips carry R from 0.1 to 1. |
| `sea_urchin_long_spined` | 0.42 x 0.24 x 0.44 | 834 | `reef_animals` | opaque | base | 0 to 1 | 0 to 0.6 | 0 to 1 | 1 | Test 7 cm, spines to 20 cm, 40 cm across. Diadema: black test with blue lines (B = 1) and about 200 needle spines. R is 0 at each spine base and up to 1 at the tip. |
| `sea_star_cushion` | 0.24 x 0.06 x 0.26 | 1050 | `reef_animals` | opaque | base | 0 | 0 | 0 | 1 | 25 cm across, 6 cm thick. Cushion sea star: inflated body, orange with a net of pale knobs. Rigid. |
| `sea_cucumber` | 0.10 x 0.05 x 0.28 | 912 | `reef_animals` | opaque | base | 0 to 1 | 0 to 1 | 0 | 1 | 25 cm long, 7 cm wide. Three rowed sea cucumber: tan with chocolate warts (raised in the mesh), flat pale sole, ring of feeding tentacles (G = 1). |
| `scallop_bay` | 0.08 x 0.04 x 0.07 | 2300 | `reef_animals` | opaque | base | 0 to 1 | 0 to 1 | 0 to 1 | 1 | 7 cm across, gaping 2.5 cm. Bay scallop, open: ribbed valves, mantle curtains with a row of blue eyes on each (B = 1) and small tentacles. G is 0 at the hinge and 1 at the upper valve margin, to clap it shut. |
| `octopus_common` | 0.24 x 0.11 x 0.27 | 1888 | `reef_animals` | opaque | base | 0 to 1 | 0 to 0.98 | 0 | 1 | 27 cm across the curled arms, mantle 12 cm. Common octopus in a den pose: arms curled on the sand, suckers underneath. G = 1 on the mantle for breathing, R runs down each arm. |
| `squid_reef` | 0.08 x 0.03 x 0.25 | 1032 | `reef_animals` | opaque | center | 0 to 1 | 0 to 0.4 | 0 to 1 | 0.25 to 1 | 25 cm long with arms, 8 cm across the fins. Caribbean reef squid, swimming. B = 1 over the mantle for color flashes, R on the fin edges and arm tips, A 0.25 to 0.8 (translucent if wanted). Origin at the center. |

## Weak spots (honest list)

- **Check renders are not the game.** They were made in Cycles (it ran on the CPU here) with stand-in materials for the
  translucent and leaf shaders, from the uncompressed meshes and PNG atlases. The compressed GLBs were verified by parsing
  them with the project's three.js loader and by `gltf-transform inspect`, not by a render.
- `conch_queen`: reads as a spiny conch with eyes on stalks, but the pink of the lip only shows from the animal's right
  side at a low angle, and the foot and proboscis are simple tubes. The shell is paler and cleaner than most living
  conchs (more algae would be truer). `conch_fighting` and `whelk_lightning` share the same builder and limits.
- `sargassum_frond_*`: still airier than real sargassum, which is very bushy. Density comes from tuft cards (a twig of
  leaves and bladders on one quad), so very close up some leaves are flat sprites. Under strongly cyan light the gold
  turns olive: grade them warm.
- `sargassum_mat`: the body is 58 large clump cards at three depths plus small 3D bits. From below and from the side
  it reads well. From above at a steep angle the big cards look flat. It overhangs its 2 m tile on purpose (to about
  2.9 m) so that neighbours interlock.
- `seagrass_turtle_*`: blades are flat ribbons with 5 or 6 segments, so a blade seen edge on vanishes and bends are a
  little angular. Fine in a meadow of thousands, less so for one tuft alone.
- `sea_fan_purple`: the lattice is 989 px across 62 cm (cells about 5 px). Beautiful at 1 m, soft at 15 cm. The main
  ribs are tubes, the rest is one curved sheet, so edge on it is paper thin.
- `sponge_barrel`: silhouette, ribs and hollow are right, but the rind has no real pits, only normal map relief.
- `sea_cucumber`: the wart pattern is a bit regular (giraffe like). `sea_star_cushion`: knobs are mostly normal map.
- `crab_blue`, `crab_stone`, `crab_spider_decorator`: legs are smooth tubes pinched at the joints, no setae, no
  mouthparts. The frontal teeth of the blue crab are only painted.
- `octopus_common`: no web between the arms, suckers are painted. `squid_reef`: arms are a simple bundle.
- `scallop_bay`: the 34 blue eyes are 1.4 mm beads (about true size), so they only read within 20 cm unless B is used
  to make them glint.
- `jelly_comb` and `salp_chain` are nearly invisible without a rim or shimmer term, like the real animals.
  `jelly_moon_small` is the same size as `jelly_moon` (25 cm): scale per instance.
- `plastic_bag_drifting` is confusable with a jelly by shape and weights. Its faint red print is the only tell.
- `balloon_with_ribbon`: the foil is plain pink with pale dots and no printed design. `crab_trap`: the two entrance
  funnels do not cut real openings in the walls (the walls are alpha mesh, so it is not noticeable).
- Sargassum residents (`sargassum_fish`, `sargassum_crab`, `sargassum_shrimp`) are tiny and built to their 300 triangle
  limit: fins and legs are alpha cards, eyes are painted.
- Reference photos (cannonball jellyfish, sargassum from below, turtle grass, sea fan, barrel sponge, queen conch,
  blue crab, all from Wikimedia Commons) were only viewed while working. They were not saved into the project.

## Rebuilding

```
blender -b --python tools/blender/reefkit.py -- --export                 # all groups, writes the three GLBs
blender -b --python tools/blender/reefkit.py -- --groups D --views lineup_D1,close_sea_fan_purple
blender -b --python tools/blender/reefkit.py -- --views all                # every check render (about 3 minutes)
```

- Groups: A `drifters.py`, B `sargassum.py`, C `plants.py`, D `softreef.py`, E `animals.py` and `shells.py`, F `debris.py`.
  A GLB is only written when all of its groups are built in that run.
- Views (`reefkit_lib/views.py`): `lineup_<G>`, `weights_<G>` (COLOR_0 RGB), `thick_<G>` (COLOR_0 A) where G is
  A, B, C, D1, D2, E1, E2 or F, `close_<mesh>` (turtle's eye view, 30 cm away), `spin_<mesh>` (four turns and a top
  view), `mat_below` (also writes `mat_side`).
- Atlases (PNG) and uncompressed GLBs go to `assets_src/reefkit/`, with `stats.json` (the numbers in the tables above).
- The export needs `npx --yes @gltf-transform/cli` (tested with 4.5.1). It leaves alone every other file in `public/assets/`.
- Everything is seeded, so a rebuild gives the same meshes.
