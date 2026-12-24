# Hand-over: sea life in the game (fish, rays, sharks, dolphins, manatees, the whale)

Tag `[sealife]`. The models are the kit described in `tools/notes/sealife.md`. Nothing here is committed.

## Files

| file | what it is |
| --- | --- |
| `src/creatures/sealife.js` | the kit loader, the species table, the swimming material, the instanced batch, `seabedY`, `stageSpot` |
| `src/creatures/fish.js` | `FishSchools`: every school, loner, ray and harmless shark; `addSchool`, `populateWreck` |
| `src/creatures/predators.js` | `Shark`: new body and swimming, gameplay untouched; `Anglers` untouched |
| `src/creatures/dolphins.js` | `Dolphins` (the pod) and, inside it, the manatees |
| `src/creatures/whale.js` | `Whale`: a Rice's whale that passes close to the turtle now and then |

## Lines in shared files

`src/main.js` (after `await this.boats.loadModels();`):

```js
await this.fish.load(this.quality.tier, this.worldSeed, this); // [sealife]
await Promise.all([Shark.load(this.quality.tier), this.dolphins.load(this.quality.tier, this.worldSeed, this), this.whale.load(this.quality.tier, this.player)]); // [sealife]
```

`src/core/bench.js`: the import of `stageSpot`, eleven `sea...` spots, and one line at the end of `setupSpot`
(`if (S.sea) stageSpot(G, S.sea);`). A spot with `sea: '<what>'` moves the turtle to the nearest animal of that kind,
or brings the animal past her (tiger shark, dolphins, whale), and switches the chapter's ghost net off for the picture.

## API

```js
// fish.js
fish.load(tier, seed, game?)          // game is optional: camera (culling), player, particles (sand puff), reef, wreck
fish.update(dt, time, camPos, threats) // unchanged. threats[0] is the turtle, the rest are sharks: { pos, r }
fish.addSchool({ kind, count, center, radius, depth: [yMin, yMax], behaviour, seed, ...more }) -> handle
addSchool(opts), populateWreck(rooms, opts)   // the same two as module exports (they reach the game's FishSchools)
handle.center                          // home (a Vector3): move it and the school follows
handle.remove()
fish.populateWreck(rooms, { matrix })  // rooms: [{ name, center (world), size (ship axes), fish, dark }] -> handles
fish.nearest(kind, pos)                // nearest group of a kind (tests, spots)
fish.stats                             // { fish, drawn, awake } for the last frame
// predators.js
await Shark.load(tier)                 // gives every Shark made so far its body
// dolphins.js, whale.js
dolphins.load(tier, seed, game?)       // also makes dolphins.manatees
whale.load(tier, player?)              // with the player it seeks her out for a close pass
whale.passBy(point, heading, gap, side) // bring it alongside now
```

- `kind`: `sergeant_major, yellowtail_snapper, french_grunt, blue_tang, stoplight_parrotfish, queen_angelfish, spadefish,
  lookdown, pinfish, sardine, lanternfish, barracuda, tarpon, snook, goliath_grouper, mahi, green_moray,
  southern_stingray, cownose, manta, nurse, whale_shark` (mesh names and `glass_minnows`, `snapper`, `grouper`,
  `nurse_shark`, `moray`, `stingray` work too).
- `behaviour` (each kind has a default): `school` (polarized, wanders round its home), `band` (wide roaming band: tangs),
  `curious` (trails the turtle at a distance: snapper), `pack` (few large fish, spread out), `circle` and `wheel`
  (mill around the middle: spadefish, tarpon round the wreck), `ball` (tight bait ball), `swarm` (loose cloud),
  `hover` and `ledge` (hang in place facing one way), `watch` (barracuda), `lurk` (grouper), `graze` (parrotfish,
  angelfish), `glide` (a giant on a loop), `rest` (stingray, nurse shark), `den` (moray).
- More options: `bottom: [lo, hi]` (keep that far above the seabed instead of a fixed depth), `roam`, `face` (radians),
  `box: { size, matrix | yaw, list }` (stay inside a room), `shade` (0 dark to 1 sunlit: dims the fish and its sun
  ripples), `scale`, `loop: { cx, cz, rx, rz, y, ya }`, `visit: [z0, z1]` (see below), `site: true` (may enter the
  wreck site), `floor`, `up`, `out` (for `rest` and `den`).
- `depth` may be given as y values or as positive depths.

### The wreck

`fish.update` calls `populateWreck(game.wreck.rooms, { matrix: game.wreck.matWorld })` by itself the first frame those
exist, so nothing needs wiring. Calling it again replaces the residents. Until then only the outside company is there
(spadefish over the site, three barracuda, sergeant majors, tarpon wheeling round it), placed from `WRECK_SITE`.
The room hint decides who lives inside: `glass_minnows` a cloud of small sardines, `snapper` grunts in rooms named
`hold...` and yellowtail elsewhere, `grouper` a goliath grouper just over the floor, `nurse_shark` a nurse shark on the
floor along the longer side. The moray comes up through the floor of the lowest room, against its low side.
Rooms are treated as boxes in the ship's own axes (heading and list from the matrix), so fish stay inside a listing hull.
Fish do not know about cargo or machinery inside a room, only its six walls.

## What lives where (High: 2,465 fish, 2,724 with the wreck's rooms; Medium 60 percent, Low 30 percent)

- Shallows: pinfish over the grass, two clouds of glass minnows, snook facing along the shore, stingrays, manatees.
- Reef: grunts at the foot of ledges, sergeant majors over the rock, blue tang bands, yellowtail snapper, spadefish,
  lookdowns over sand, parrotfish and angelfish in ones to threes, a bait ball, barracuda, morays, stingrays,
  two nurse sharks side by side, a squadron of cownose rays on a long circuit near the surface.
- Sargassum Line: mahi packs, bait balls, snapper, sergeant majors under the weed, lookdowns, barracuda.
- Open Gulf: two large bait balls, tarpon, a manta on a loop, a whale shark on a loop that is mostly outside the play
  area (rare on purpose), the whale.
- Escarpment: four lanternfish swarms (scaled 1.5: the larger lanternfish species, so they can be seen).

Placement is seeded from the world seed. It asks the reef module, when it is loaded, for `reef.forms`, `reef.rockY`
and `reef.surface`: grunts, morays, nurse sharks, parrotfish and angelfish go to the foot of a rock face, sergeant
majors on top of rock, and every fish treats rock tops as seabed. Without the reef it falls back to terrain slope.
Nothing is placed where `siteMask > 0.05`, and wandering schools do not pick targets where it is above 0.3.

**Visiting schools.** 2,500 fish in a sea this size is thin. Schools marked `visit` (three snapper schools, two tang
bands, a lookdown school, a spadefish school and the bait ball on the reef; one each of mahi, bait ball and snapper under
the weed; a bait ball and the tarpon in the open Gulf; two lanternfish swarms) take a new home ahead of the turtle when
she has left them beyond the haze, and their wanderings tend to cross her path. They only move while out of sight.

## How they move

Each fish has a heading and a speed and only ever moves along its nose; steering is separation, alignment and
cohesion over a spatial hash per school, a pull back into the school's shape, the seabed, and threats. Near schools
steer every second frame, far ones every third or fifth and coast in between; schools beyond the haze sleep.
A threat makes fish peel off to the side it is not going and close again behind it. The turtle only scares them
when she comes fast. Tail-beat frequency follows speed in body lengths, the spine bends into turns, small fish bank
a little and sardines, lookdowns and tarpon roll now and then, which is what makes the mirror flash in the shader.

Sharks: `reef` is a blacktip, except the fifth one made (its beat is the wreck site), which is a bull shark; `tiger`
and `sixgill` are themselves. Their state machine, speeds, ranges and damage are exactly the prototype's. The body
is bigger or smaller than `T.len` (which the bite test still uses): blacktip 3.9, bull 5.5, tiger 8.3, sixgill 9.2.

## Measured (1440 x 900, headless Chrome on this Mac, my meshes only)

| spot | High calls / triangles (+ shadow map) | Medium | Low | `fish.update` ms on High (mean, worst) |
| --- | --- | --- | --- | --- |
| `reefFloor` | 8 / 58 k (+4 / 28 k) | 8 / 50 k | 7 / 32 k | 0.10, 0.5 |
| `seaSchool` | 7 / 80 k (+3 / 26 k) | 8 / 66 k | 6 / 33 k | 0.06, 0.3 |
| `seaBaitBall` | 4 / 49 k (+3 / 11 k) | 4 / 33 k | 4 / 22 k | 0.07, 0.3 |
| `wreckWide` | 13 / 121 k (+7 / 31 k) | 13 / 83 k | 13 / 57 k | 0.09, 0.3 |
| `wreckDeck` | 12 / 119 k (+6 / 28 k) | 11 / 78 k | 11 / 51 k | 0.08, 0.4 |
| `seaDolphins` | 12 / 96 k (+6 / 27 k) | 11 / 83 k | 11 / 52 k | 0.08, 0.2 |

One InstancedMesh per species, written fresh each frame with only the schools in range and in the frustum.
Large animals also draw into the sun shadow map with a depth material that swims the same way; small fish do not cast.

## What still looks fake, or is thin

- The kit's textures are painted; nose to nose the scales are a lattice. Mouths never open (the moray's jaw is a
  stretch of the snout).
- Fish know the seabed and the tops of reef rock, not the sides: a school can brush through a tall coral head or the
  lip of a ledge. `colliders.js` is honoured, but the new reef does not register its rock there yet.
- Inside the wreck fish see only the room's box. A grouper can sit inside a boiler if the room has one in the middle.
- The stingray's sand puff is the game's sand particles, tinted toward the water: a handful of pale specks, not a cloud.
- On an ordinary swim the reef still has empty stretches of ten seconds or so between schools.
- Lanternfish read as small blue lights more than as fish.
- Dormant schools resume where their middle wandered to; nobody will notice, but two co-op players do not see the
  same fish in the same place at the same time (homes match, motion does not).
- `seabedY` copies the terrain grid's numbers from `terrain.js`. If that grid changes, things lying on the bottom
  (when the reef module is absent) will float or sink a little.
- Low drops the kit's normal maps and ambient occlusion to save memory (four 2048 texture sets is a lot for a phone).

## Checking

`node tools/shot.mjs --url "/?ch=3&q=high" --eval "await H.spot('seaSchool'); await H.shot('a', 1280); return window.__errs" --out .shots/sealife`
Spots: `seaSchool, seaGrunts, seaBaitBall, seaTiger, seaBarracuda, seaStingray, seaMoray, seaDolphins, seaWhale,
seaManatee, seaLantern`. `seaWhale` uses growth 0.95 on purpose: at 1 the chapter ends.
