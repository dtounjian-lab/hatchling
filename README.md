# Hatchling

A 3D browser game about the whole life of a female sea turtle, set on Casey Key in Nokomis, Florida. She hatches in the blue hour before dawn with the full moon low over the Gulf, survives the run to the sea as first light comes over the dunes behind her, grows up across a vast ocean, joins a great gathering of turtles, finds a mate, and carries her eggs home at sunset to the exact beach where she was born. Sixty nights later her hatchlings run to the sea and the loop closes.

Casey Key faces west. The sun rises behind the dunes and sets over the Gulf, and near full moon the moon does the opposite. The game keeps a real sky clock for 27.1 N, 82.5 W: the hatching morning is 28 August 2026 and the nesting evening is 30 June 2026, two full moons apart.

The world is built from scanned sand, shells, rocks and driftwood (all CC0, see CREDITS.md), from models sculpted for the game in Blender (the turtle, gull, ghost crab, beach finds, houses, palms, boats, sea life, reef and a shipwreck), and from shaders (the sea, the surf and the swash, the sky and its clouds, sand that keeps her tracks). Sound and music are synthesized live with the Web Audio API.

Swimming is momentum based: each flipper stroke surges forward and then glides. The body banks into turns and pitches into climbs and dives. Burst through the surface fast enough and she breaches.

## The eight chapters

1. **Hatching.** Inside the egg, in the dark. Cut the shell, push free, and climb with the clutch toward a small circle of pre-dawn sky.
2. **The Run to the Sea.** The full moon is setting over the Gulf: follow it. Gulls telegraph their dives with a shadow and a cry, ghost crabs wait at their burrows, and driftwood, shells and seaweed are cover. Porch lights on the dune houses pull hatchlings the wrong way. Fossil shark teeth and sea glass lie along the tide lines.
3. **Breaking the Surf.** First light comes over the dunes behind you. Dive under the breaking waves, ride the pull between them and escape a riptide. Look back from the first swells and the island is glowing.
4. **Growing Up.** Four seamless zones: Casey Key Reef, the Sargassum Line (the lost years), the Open Gulf and the Florida Escarpment. Food in your diet sparkles and keeps turning up near you. The goal line tells you how many meals until your next stage, and a compass points to the next zone once you outgrow one. Along the way: a ghost net drifts in, bottlenose dolphins pass by, currents speed you up, and in the dark deep a shark circles above.
5. **The Gathering.** Sixty turtles of all five species flock around you (boids). Lead them until the harmony meter fills.
6. **Finding a Mate.** A short courtship dance, circling and rising together toward the light.
7. **The Journey Home.** Follow the magnetic shimmer and compass home as the sun sets over the Gulf behind you (on a rare clear evening, watch for the green flash). Dive under boat lanes (a red edge glow warns of an incoming hull), avoid gill nets, and free a young Kemp's Ridley trapped in a ghost net.
8. **Nesting.** Crawl up the same beach at dusk as the full moon rises behind the dunes. Dig, lay and cover the nest. Sixty nights later, a new wave of hatchlings races to the sea. The results screen shows how many of her siblings made it.

## Species

| Species | Character | Diet | IUCN status |
| --- | --- | --- | --- |
| Loggerhead | Biggest head, crushing bite. Casey Key's most common nester | Crabs, shrimp, conch | Vulnerable |
| Green turtle | Balanced | Anything when young, then seagrass and algae | Least Concern, recovering |
| Leatherback | Largest and fastest, deepest diver, slow to turn. Seven ridges on her back | Jellyfish only | Vulnerable |
| Hawksbill | Most agile, hooked beak, overlapping tortoiseshell scutes | Sponges and sea squirts | Critically Endangered |
| Kemp's Ridley | Smallest, quickest to react, round flat shell | Crabs and shrimp | Critically Endangered |

Food in your diet gives full growth, other food gives little or none. The HUD shows your current diet (it changes as a green turtle grows).

## Tech

- [Vite](https://vite.dev), [Three.js](https://threejs.org) (WebGL2) and [postprocessing](https://github.com/pmndrs/postprocessing): a custom multi-pass scene (world, then water over a copy of it, then overlays), depth-based ambient occlusion, depth of field, bloom, a hue-preserving film curve, white balance and a per-zone grade.
- Sky: [@takram/three-atmosphere](https://github.com/takram-design-engineering/three-geospatial) and three-clouds, with the atmosphere tables generated at startup. Volumetric clouds light the scene, shade the ground and the sea, and are baked into the reflection cube. Sun and moon positions come from [astronomy-engine](https://github.com/cosinekitty/astronomy).
- Sand: four scanned PBR sets in array textures with an anti-tiling second lobe, a displaced near-field patch, a grain layer, and a persistent deformation map for tracks, pits and footprints.
- Sea: FFT ocean, a surf and swash model shared between the shader and the game code (so the turtle rides the water that is drawn), foam, refraction against the scene, Snell's window from below.
- Instancing for debris, coral, kelp, fish schools, food, the turtle crowd, eggs and particles.
- Three quality tiers, chosen automatically. Adaptive resolution keeps the frame rate steady.
- Two-player rooms (in progress): a Cloudflare Durable Object relays two turtles over WebSockets.

## Code layout

```
src/
  main.js              game loop, shared systems, player events, results
  species.js           species looks, stats and diets; food types and icons
  core/                math and noise, shader helpers, input, postprocessing
  world/               terrain, water, sky, atmosphere (zones, fog, grading),
                       reef, kelp, beach props, particles, god rays, shells,
                       currents, vents, contact shadows
  player/              turtle model and rig, player controller, camera rig
  creatures/           fish, food, jellyfish, sharks, anglerfish, whale,
                       gulls and ghost crabs, boats and nets, turtle crowd
  net/                 two-player room client and the remote turtle
  chapters/            the eight chapters
  audio/               procedural ambience, music and sound effects
  ui/                  HUD, cards, menus and styles
```

## Debug

Append `?ch=N&nolock` to the URL to jump straight to a chapter (0 to 7) without pointer lock, for example `/?ch=3&nolock`. Add `&sp=leatherback` to pick a species.
