# Hatchling

A 3D browser game about the whole life of a female sea turtle, set on Casey Key in Nokomis, Florida. She hatches in the blue hour before dawn with the full moon low over the Gulf, survives the run to the sea as first light comes over the dunes behind her, grows up across a vast ocean, joins a great gathering of turtles, finds a mate, and carries her eggs home at sunset to the exact beach where she was born. Sixty nights later her hatchlings run to the sea and the loop closes.

Casey Key faces west. The sun rises behind the dunes and sets over the Gulf, and near full moon the moon does the opposite. The game keeps a real sky clock for 27.1 N, 82.5 W: the hatching morning is 28 August 2026 and the nesting evening is 30 June 2026, two full moons apart.

The world is built from scanned sand, shells, rocks and driftwood (all CC0, see CREDITS.md), from models sculpted for the game in Blender (the turtle, gull, ghost crab, beach finds, houses, palms, boats, sea life, reef and a shipwreck), and from shaders (the sea, the surf and the swash, the sky and its clouds, sand that keeps her tracks). Sound and music are synthesized live with the Web Audio API.

Swimming is momentum based: each flipper stroke surges forward and then glides. The body banks into turns and pitches into climbs and dives. Burst through the surface fast enough and she breaches.

## The eight chapters

1. **Hatching.** Inside the egg, in the dark. Cut the shell, push free, and climb with the clutch toward a small circle of pre-dawn sky.
2. **The Run to the Sea.** The full moon is setting over the Gulf: follow it. Gulls telegraph their dives with a shadow and a cry, ghost crabs wait at their burrows, and driftwood, shells and seaweed are cover. Porch lights on the dune houses pull hatchlings the wrong way. Fossil shark teeth and sea glass lie along the tide lines.
3. **Breaking the Surf.** First light comes over the dunes behind you. Dive under the breaking waves, ride the pull between them and escape a riptide. Look back from the first swells and the island is glowing.
4. **Growing Up.** Four seamless zones: Casey Key Reef, the Sargassum Line (the lost years), the Open Gulf and the Florida Escarpment. Out past the weed a dark trench full of glowing jellyfish (they ring when you brush them) leads down to a freighter a century under the Gulf: five things her crew left behind are hidden in her, different every life, there are pockets of old air to breathe in, and the captain's cabin opens to a tune. Food in your diet sparkles and keeps turning up near you. The goal line tells you how many meals until your next stage, and a compass points to the next zone once you outgrow one. Along the way: a ghost net drifts in, bottlenose dolphins pass by, currents speed you up, and in the dark deep a shark circles above.
5. **The Gathering.** Fully grown, five of her kind come for her and lead her to where the school meets. She calls the lost ones together, leads them down a river of current from light to light, and draws them close against a tiger shark.
6. **Finding a Mate.** Six males come to her, each with his own colors, his own way of swimming and his own gift for her daughters. She swims from one to the other and chooses, and then they dance: Space on the beat.
7. **The Journey Home.** Follow the magnetic shimmer and compass home as the sun sets over the Gulf behind you (on a rare clear evening, watch for the green flash). Dive under boat lanes (a red edge glow warns of an incoming hull), avoid gill nets, and free a young Kemp's Ridley trapped in a ghost net.
8. **Nesting.** Crawl up the same beach at dusk as the full moon rises behind the dunes. Dig, lay and cover the nest. Sixty nights later, a new wave of hatchlings races to the sea. The results screen shows how many of her siblings made it.

## One life hands to the next

Three things a mother decides shape her daughter's first hour: her mate (daughters are quicker, or harder for a crab to hold), where she nests (by the dunes every egg survives and the crawl is long; on the open beach the dash is short but the tide takes part of the clutch), and what she ate (every piece of plastic costs eggs). The next life hatches from that nest, with that clutch. It is kept in your browser only.

## Two turtles

"Play together" on the title makes a private link. Whoever opens it shares the room: no accounts, two seats. Hatch side by side and grow up together, free each other from crabs, gulls and nets, hold flippers (F) to swim faster, and talk with a chirp, a spin and a heart of bubbles (1, 2, 3). In the wreck one of you holds the chart and the other the bosun's list.

The world is one world for both: the host's clock, sky, siblings, gulls, crabs, sharks, boats, whale and dolphins are what the partner sees, and if the host stalls or leaves, the partner carries it on.

P is the camera: photo mode stops the world, frees the lens and saves a picture.

## A day at sea

"Today" on the title holds three small missions for the date, the same three for both of you: something to bring up from the freighter, a tune to ring on the trench jellyfish, six places on the reef to swim through together, a young ridley to cut free of a ghost net, a portrait of the day's animal, breakfast. About ten minutes, as grown turtles, with nothing that can go wrong: no hunters, no clock, a hint when you are lost. Each one finished stamps the day's card.

A stamp earns a cutting for the reef garden: a clearing on the reef that you plant together (E at an empty plot). Corals, sea fans and sponges grow by real days, a week to full size, and a finished treasure hunt adds something from the ship. A pair's garden is kept by their room, so open "Back to our reef" to return to it; a solo garden is kept by the browser.

Two to four small hatchlings with names of their own tag along on a day at sea like ducklings. They cannot be lost and want nothing.

## The field guide

G opens a notebook that fills as she meets the world: 51 animals (an entry after a second near her and in view), the shells of Casey Key, fossil shark teeth from the wrack line (this is the shark tooth coast), and a scrapbook of the photographs taken with P. Collecting brings the hitchhikers real turtles carry: a sprig of sargassum, a Columbus crab riding by the tail, goose barnacles, a remora.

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
- Under the sea: a water column that fades each color at its own rate, limestone ledges and seagrass from a kit sculpted for the game, boid schools of modelled fish, glass jellyfish, sargassum that rides the swell, and a shipwreck with real collision, air pockets and light shafts. The sea loads behind the title, so the beach is playable after about 33 MB.
- Instancing for debris, reef life, weed, fish schools, food, the turtle crowd, eggs and particles.
- Three quality tiers, chosen automatically. Adaptive resolution keeps the frame rate steady.
- Two-player rooms: a Cloudflare Durable Object per room relays two turtles over WebSockets and keeps what they share (the chapter, the hunt).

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
  net/                 two-player room client, the remote turtle, co-op play,
                       the shared world (world.js)
  today/               a day at sea: daily missions, the reef garden, followers
  album/               field guide, photo scrapbook, hitchhikers
  chapters/            the eight chapters, and the wreck's treasure hunt
  lineage.js           what one life hands to the next
  audio/               procedural ambience, music and sound effects
  ui/                  HUD, cards, menus and styles
```

## Debug

Append `?ch=N&nolock` to the URL to jump straight to a chapter (0 to 7) without pointer lock, for example `/?ch=3&nolock`. Add `&sp=leatherback` to pick a species.
