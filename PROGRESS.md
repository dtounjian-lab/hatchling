# Hatchling "next": progress log

Branch `next`. Deploy only with `npm run build && npx --yes wrangler@latest deploy -c wrangler.next.jsonc --name hatchling-next`
(any other command drops the room server or touches the live game). Never touch `main`. Tests stay silent (`?nolock` or `?mute`).
Reference shots live in `.ref/` (gitignored, never commit or ship).

If context was reset: read this file top to bottom, then `git log --oneline | head -30`, then continue
with the newest round below (search for "Big overnight round") and its status line.

## Repair job (2026-12-24, after Devon played it: "a downgrade, very buggy, not smooth")

**Standing rules from Devon: no new features, animals, models or art passes until he says it feels good. Do not trust the
older frame-time tables or judge scores below: they were taken at pixel ratio 1, or stepped by hand.**

How things work now:
- **Quality** (`core/quality.js`): picked from the graphics chip's name before the world is built. Auto judges real frame pacing over a
  whole chapter and can only step down, at the fade between chapters. One resolution per tier. Nothing changes in play. The GPU
  timer query is not used for anything: under Metal it reads two to three times too long.
- **Chapter changes** (`Game.goto`): always through the dark. Fade out, enter, `settle()` (what is new is drawn once unseen, light and
  frames go steady), fade in. `Game.unseen(fn)` is the same for a jump inside a chapter. While `frozen`, chapters do not update.
- **Everything is built before play** (`core/prewarm.js`): textures sent and shaders compiled for the target they are really drawn into, starting
  while the title is up. Two rules keep it that way: **never add, remove or hide a light** (turn its intensity to 0), and keep both
  environment maps the same size. Either one rebuilds every shader (0.7 s).
- **Sky** (`LIGHT` in `world/ephemeris.js`): one moment per chapter, drifting 1 to 6 sky minutes a minute by time only, capped at 6.
- **Frame pacing** (`core/pacer.js`): steps by whole screen refreshes; draws every second refresh at 120 Hz so motion is an even 60.
- **Camera** (`player/cameraRig.js`): keeps to one side of the surface with a delay; eases round sand and rock; siblings, crabs and gulls keep
  out of the line to her.

How to measure (all real loop, pixel ratio 2, 1728 x 1000):
- `node tools/pace.mjs --base <url> --ch 0,1,2 --sec 45 [--cold]` frame gaps, late shaders, sky speed. `--cold` = a first visit.
- `node tools/human.mjs --base <url>` plays all eight chapters from the title with real keys and mouse; logs stuck spots, overlapping text, frame times.
- `node tools/smooth.mjs` how even the motion is. `node tools/look.mjs` pictures from play.
- On battery at 20 percent or less the browser holds an even 30: plug in before measuring.

Cut or switched off: compulsory trip to the escarpment, field guide pop-ups, leaf litter on the sand, empty reef garden ring during a life, stakes in the finale.

## Fun job (from 2026-12-24, after Devon: "smooth now and I'm impressed. Next: fix my notes, then make it genuinely fun")

**The test for everything: would two people laugh, compete, or want one more go? A few great things beat twelve thin ones.** The repair job's rules above still hold.
Numbers that decide how things feel are in `src/tuning.js` (beach) and `src/play/tune.js` (games): change them there after somebody has played.

**Step 1, Devon's notes (done, staging version 51ec2ff2):**
- *Nest climb.* Real causes: the hole was painted by a shader on a shaft with no back, the lens had no walls to stop it, and the beach above has no underside, so anything outside the thin tube showed. Now a closed mesh of sand
  (`world/nestInterior.js`), a hole that is really a hole and grows, the lens kept inside it in every view (`rig.inside`), and the world above not drawn at all while she is buried (`Game.hideWorld`). `node tools/nest.mjs` climbs in 8
  combinations of view, mouse and window shape and looks at every frame (473 each): 0 leaks.
- *Crabs* (`creatures/crabRig.js`): planted feet, a body with weight, eyes that follow. 1.3 s of warning, a charge at 0.8 of her crawl, one hunter per player at a time. 7 percent of charges catch a turtle that only walks on, 0 percent if she sidesteps.
- *Gulls*: a shadow that grows on the sand ahead, then mostly a mouthful of sand. 17 percent of dives catch her if she only walks, 0 percent if she dodges. A near miss gives a short burst of speed.
- *Breaking loose*: 3 taps, no hurry, a pop; doing nothing drops her nearby after 5.5 s. No restart. 14 s of peace after.
- `node tools/hunters.mjs --runs 60 --modes walk,dodge,still` measures the catch rates.

**Step 2, group 1, games for two** (designs: `docs/design/group1.md`, for builders: `docs/design/builders.md`):
- `src/play/play.js` is everything the games share: opened from the title screen or with T at sea, both windows ready before the countdown, one clock, the lead's word on who won, R again, a print, the tally between the two, one may leave. The comment
  at the top is the contract. A game is one file in `src/play/games/`. `?ch=8&play=race|keepaway|breach|hide` goes straight in.
- While a game is on both are the same turtle (`P.fair`), the day's list and hatchlings step aside, currents, food and breath are off.
- `node tools/play-test.mjs <base with a room server> <id> [solo|pair|all]` plays whole rounds in real windows.
- One graphics test at a time, for everybody: `node tools/turn.mjs node tools/<test>.mjs ...` waits its turn and closes the browsers the test leaves open (from any worktree; without arguments it lists who is waiting).
- `node tools/pace.mjs --ch 8 --q high --extra "&play=race"` measures the frames of a game, played by its own test swimmer.
- **Numbers after the testers' fixes** (robots; no person has played any of it, every feel number is a guess):
  - *River race* (`play/games/race.js`, `play/race-*.js`, `RACE`): 68 to 75 s. Equals won 45 of 90, median 0.6 to 0.9 s apart, about 7 changes of the lead; skill 0.7 beats 0.4 in 21 of 30. A shortcut across the garden that gained half a lap is closed.
  - *Keep-away* (`play/games/keepaway.js`, `play/keepaway-*.js`, `KEEP`; `Dolphins.lend` hands the pod to a game), 1,000 rounds: 53 s, 75 at most; nobody has the kelp 26 percent of the time, typically 4.3 s; a roll beats 54 percent of dashes; whoever is behind with 20 s to go
    still wins 38 percent (the last 20 s count double). On probation until two people have played it.
  - *Breach contest* (`play/games/breach.js`, `play/breachSet.js`, `BREACH`): three flips came every time once the late dash was known, so a clean fourth now pays 8 more (skilled robots land it 46 of 60). The first leaper won 2 of 8: too few to say.
  - *Hide and seek* (`play/games/hide.js`, `play/hide-props.js`, `HIDE`): hidden 32 s on average (50 before the clues were made plain), 2 of 28 never found; alone 24 of 30 won. Watch whether hiders are found too soon: `giggle` and `loud`.
- **Two fresh testers** (agents who had seen no code, real key and mouse events through `tools/hands.mjs`, time held between their moves, so they cannot judge what is too fast). Would they play again: race "yes, strongly", breach "yes, strongly, my favourite",
  hide and seek yes with two and only for time alone, keep-away "yes, but less than the race". What was wrong and what was done:
  - shared: no visible way out of a round (now "Esc leave", the other one is told, a call back in names the caller), the two turtles looked the same (a band of each one's color round the shell, `TurtleModel.setMark`), the score lost in the sun's rays (a shade behind
    it), labels off the side or on the dash bar, the title panel said your own name instead of the other's (`main.js`: the name is filled in before the room is joined), the camera key opened photo mode mid-round.
  - breach: one missed ring ruined the match, the dash hint taught the wrong moment, robbery was hidden and overpaid. Hide: nobody said to watch for bubbles, corals changed shape as you came nearer, the hider only waited.
  - race: one key did two jobs and threw the squid away, ink missed in silence. Keep-away: misses felt random, 40 s with nobody holding the kelp, a finish that could not be won any more.
- High draws at pixel ratio 1.5 of the screen's 2 (`maxPR` in `core/quality.js`, as in the repair job). On a 1728 x 1000 window, with all four merged: each game 60.0 fps over 90 s, p99 16.8 ms, longest frame 17 ms; chapters 0 to 7 the same; with no shader in the
  machine's cache (`--cold`, chapters 2, 4, 5) the same. The whole life by `tools/human.mjs`: 8.7 minutes, longest frame 33 ms (six frames over 25 ms in 29 thousand), no errors.
- Found on the way: "Swim apart" left without hanging up, so the partner went on reading that she was there and the room looked full to a new tab (`Coop.apart`, `Net` on `pagehide`).

**Overnight order of 2026-12-25** (Christine's bugs, riptides, group 2 with the cove, schools, animals, teeth, group 3; keep the Mac cool, at most two helpers):

*Christine's laptop* (Lenovo, Chrome, alone; staging version 8d9fec6e). Never seen her machine: all of this is measured on a pretended one (`tools/weak.mjs`, 4x slower processor, slow shaders, fake Intel name, extra work for the graphics chip).
- Likely cause of slow and of the black screen: a small chip whose name was taken for a middling one, so at the change to chapter 3 the tier dropped and every shader was built again in plain black. Other ways to get there: Chrome without
  graphics acceleration, or the driver giving up.
- Now: the chip is timed at the title (`probe()` in `core/quality.js`, `PROBE_MED`, `PROBE_LOW`: worked out, never measured on a small chip), the picture is drawn smaller in steps (`SCALES`) at the title and again unseen before the first swim, and never
  changes in play. `ui.dark()` puts words on any dark longer than 1.3 s. A lost driver starts again where she was, lighter. The title says so when Chrome draws without a graphics chip.
- Measured on the pretended one at 1366 x 768: title after 18 s, then chapters 1 to 4 at 60 fps (p99 17 ms) on Low at 0.65; dark 0.6 s into chapter 3. The first change (egg to beach) is dark for 7 s there, with words: the slowest thing left.
- Arrow keys: turning stops with the key, a held key does nothing twice on the title, all keys drop when the window loses the keyboard. `weak.mjs keys`.
- Stuck: `freeUp()` in `player.js` lets a wedged turtle work herself loose; "Stuck? Start this part again" in the pause menu; "Carry on with" on the title. A robot swam 4 x 60 minutes with random keys and was never held longer than 3 s, so where she got
  stuck was not found.
- *Riptide and currents* (`TUNE.rip`, `TUNE.current`): in the rip she is taken 0.7 sideways (was 6.8); a river of the reef takes 0.7 in 3 s from somebody crossing it or resting (was 6.5 and 9.4) and still 23 from somebody riding it. `weak.mjs drag`.
- High after this and the first version of the schools: chapters 1, 2, 3, 8 at 60.0 fps, p99 16.8 ms, longest frame 17 ms.

*Schools* (staging 8d9fec6e, finished in 46cc269b): real Florida fish that turn and flash together, part around her and close behind. `creatures/fish.js`, `tools/notes/sealife.md`.

**Step 2, group 2, our own world** (designs: `docs/design/group2.md`; the contract grew: `meta.own`, `meta.place`, `static World`, `play.door`, `play.badge`, `framed()`, all at the top of `play/play.js`; `game.home` keeps things in the room, or here when alone):
- *The old whale* (`play/games/whale.js`, `WHALE`; `tools/whale-test.mjs`): 60 rounds by robots 48.7 s on average, won 29 to 31.
- *The big sweep* (`play/games/sweep.js`, `SWEEP`): 60 pieces a stage, 90 s; behind at half time still wins 24 percent. Four stages of the reef coming back, and they stay. Weak: tall plants can block the lens at stage 4, stage 2 is faint from 40 away.
- *A bottle for you* (`play/games/bottle.js`, `play/bottle-*.js`, `BOTTLE`; `tools/bottle-test.mjs`): one hides it, the sea takes a picture, the other finds it whenever they come. A bet on how long it takes. Ten bottles from the sea, one a day, for whoever is alone.
  A crude player finds 13 of 15 under a minute: if "under a minute" always wins, raise `BOTTLE.from`. A room shares one chest, so a gift leaves it and comes back to it.
- *That is not a hat* (`play/games/octopus.js`, `OCTOPUS`; `tools/octopus-test.mjs`): his wish can be worked out in 2.3 tries by somebody who reads signs and skin, 6 by guessing. Robots: 31.5 s alone, 17 to 55 s with two, 5 to 5.
- *Are we there?* (`play/games/crabs.js`, `CRABS`; same test): 40 to 45 s alone, about 2 falls, 100 of 101 home before the tea is cold. Between two robots 12 to 4 in the last 16 rounds and 3 to 5 before: too few to say. `CRABS.tea` near 60 would make the clock bite.
- *The cove* (`play/games/cove.js`, `play/cove-*.js`, `COVE`; `tools/cove-test.mjs`): a ring of stones at (-62, -104). E puts down anything out of the chest, whose it was stands beside it, B makes a postcard. Once a day a hermit crab walks off wearing one of
  the things and hides; it stands still while you look at it. Forty things of many kinds: 45 draws, 168 thousand triangles (over the budget of 120, still 60 fps here). In the cove the day's list and the little ones' names step aside (`body.in-cove`).
  Weak: sea fans look stippled from far, one can slip out between some stones.
- High on 2026-12-25 with all of group 2 in (M5 Max, 1728 x 1000): bottle, octopus, crab, chapter 3 and the free sea 60.0 fps each, p99 16.8 ms, longest 17 ms, none late.
- Found on the way: joining a chapter together pushed both turtles aside after a game had put them in their places, which gave one a head start in a first round (`Coop.onGoto`, fixed for every game).

**Animals (2026-12-25, Devon: "more realistic, impressive animals, the ones we see most first"):**
- Sharks rebuilt: a cut mouth with lips and real teeth, brows, gill flaps, a torn edge between back and belly, a tail that grows out of the spine (2,700 to 11,700 triangles; there are never more than a few).
- Dolphin and manatee: the smile and the folds are in the shape now, not painted on it. Barracuda with needles in an underbite. Rounded wings on the rays, fins with forked rays on every fish.
- Every schooling fish has two shapes with one skin: a fine one within 26 body lengths of the lens (13 on Low), a cheap one beyond with fewer triangles than before (`SwimBatch` in `creatures/sealife.js`).
- Turtles: the eye is large and dark under a soft lid (it was a pale ring that stared), the beak has the color of horn. Shader only (`player/turtleModel.js`).
- `tools/shots/animals.js` takes the portraits (`&only=dolphin,turtle`), `tools/shots/turtle-face.js` her face. How the models are made: `tools/notes/sealife.md`.
- Measured with them (M5 Max, High, 1728 x 1000): chapters 3 and 8 at 60.0 fps, p99 16.8 ms, longest 17 ms, none late. The pretended slow laptop (`weak.mjs life`, 640 x 400): 60 fps in chapters 1 to 4.

**Overnight round of 2026-12-26** (order: make what is there solid on two real laptops, nothing new; before it: cd3c77a):

*1. The line* (`net/net.js`, `net/coop.js`, `worker/index.js`; how it works is told at the top of `net.js`). Every word that matters is numbered, kept until the other side has it, and said again after a break. The room answers a ping every 2.5 s; a line silent
  for 6.5 s is given up and taken up anew by itself. Her partner holds her place for 20 s and is told in one calm line (`.net-line`). The other turtle is shown a little late, as late as this line needs (`remotePlayer.js`), so she glides.
  A reload in the middle of a chapter comes back into the same life, room and chapter.
- `node tools/lag.mjs 8799 http://localhost:8789 150 0.4` puts a bad line in front of a room server (`/__lag?ms=300` changes it, `cut`, `stall`). `tools/line-test.mjs` (every kind of message), `line-smooth.mjs` (jumps of the other turtle: 0/0/0 at 80/150/300 ms, 1/8/21
  before), `line-drops.mjs` (stall, cut, 14 s without a network, reload mid-chapter, each laptop asleep for a minute).
- Through 150 ms: all ten games, the ring, the deep, the whole of `pair-test` and `coop-test`. Through 300 ms: the race, keep-away, the crab run, the ring and every rule of `coop-test play`; through 80 ms the race and the teeth. (`coop-test world` measures against limits made for no lag: at 150 ms four of its
  looks are a tenth of a second late, nothing else.) `tools/again-test.mjs`: out of a life, a new one, a game, both windows.

*2. No dead ends* (`chapters/guide.js`): each chapter names its next step (`next()`). Whoever makes no progress for a while, drifts or strays gets the goal line pulsing, one plain tip and the compass; it goes away with the first progress. In the deep both are invited up after two good
  looks or about 100 s (`DEEP.look`), again every 50 s. `node tools/nextstep.mjs` idles and strays through every chapter.

*3 and 4. Screens and words for two* (`ui/style.css`, `play/play.js`): `node tools/screens.mjs --what title,life,intros,solo` (and `--what pair --games race,hide,...` against a room server: without `--games` it looks at the title only) opens everything at 1280 x 600, 1366 x 650, 1536 x 730 and 1000 x 650 and measures words over words, words cut off, crooked rows. Colors by seat:
  sun yellow and orchid (coral is grey after 25 units of water). Step 2 of `docs/design/evening.md` is done.

*5. Sound, measured only* (`node tools/sound.mjs`, table and the list for human ears in `tools/notes/sound.md`): 0 clicks in 234 (22 of 99 before), nothing clips, notes are written 15 ms ahead for a busy laptop, quick changes of mood use 63 voices (142 before).

*6. Camera* (`player/cameraRig.js`, `TUNE.lens`): between rocks one closer distance is kept until she has been in open water for 2.4 s. Swings of the distance because of rock, a minute: grown 2 (17 before), young 6. In the wreck the lens picks the roomiest of nine places: 12 to 18 a minute (about 42
  before). `node tools/camera.mjs reef` or `wreck`. Weak: pressed flat against a wall inside the ship the lens is still in her shell 5 to 11 percent of the time.

*7. Looks*: shells, torn weed and small fish from the surf to the first grass; rounder shells beside a hatchling; the sponge wall has an outline and color from 60 units; three meals lead through the arch and the compass follows them (8 of 8 starts, 1 of 8 before). Chapter 2 draws 200 thousand triangles less.

*8. Loading on the pretended weak laptop* (`node tools/weak.mjs --trace life`, `--waits`, `--profile`, `--linger 12`): title after 11 s (17), the dark before the egg 8 s if Begin is pressed at once (11) and 4 s after twelve seconds on the title. The first picture's shaders are built side by side
  (`firstLook` in `core/prewarm.js`), each part of the sea's as it arrives (`buildNew`), all before play.

*Fresh testers*: one alone (a whole life, `tools/hands.mjs` holds the clock while a tester thinks), one in two windows with 150 ms.
  What they found and what was done: *a second life in the same room began in the middle of the old one* (pressing Begin says hello again and the room answered with the old chapter: she follows only somebody who is out in a life now), the one left on the title is told
  (`titleWord`, the button reads "Join ..."), both hatchlings lay in the same egg and one was a black shape across the other's lens, the mark over the other turtle shows from 13 units and goes to the side when she is behind; the glow and the drop aim at the thing itself
  (`TRENCH.pts[1]`, 17 past the brink) and answer on arrival; whoever has seen the deep comes up grown instead of being sent 325 units back for three meals; two of the three nets hung down to the sand; the lens keeps out of the drawn skin of the deep wall (`face()` in
  `deepPlace.js`); the Gathering counts long gentle turns; the freed turtle swims off ahead; a soft shade behind the goal and the compass; islands of the reef are no hexagons from afar.
  Found by the tests on the way: a gull taken over in mid-dive stopped the whole beach in that window (bad line, new leader), and a cutting could not be planted in a shared garden (the number of the word had taken the plot's name `i`).
  A third tester played five games for two at 150 ms (all started together, with the same score, winner and end card in both): in the race a rival who came before the lens was drawn twice, as herself and as her glass twin (the hiding was undone later in the same frame:
  `seeThrough` in `player.js` now); the pink band turned orange above water (`exposure.js` leans rose toward gold for the sky; what is pink on purpose says so in its alpha); two pills round one hint, marks at the edge that covered each other, a mark and the dash bar left
  over after a round; in hide and seek the big rocks offer nothing, so the nearest thing to be is marked after three seconds.
  That tester's world stood still after a reload: the test tool's clock, not the game (`again-test.mjs` plays the same order in real time and passes; `hands.mjs` is mended).
  Tried and taken out again: the lens asking the drawn sea bed instead of the smooth one (it differs by 0.77 at most, and in none of 160 places did it matter).
  Seen and left: the night beach reads like a darkened day; corals fade in in dots near the net; a tester with a mouse steers better than these did

*Numbers*: M5 Max, High, 1728 x 1000 at pixel ratio 2, `tools/pace.mjs` 25 s a chapter: chapters I to VIII, the day at sea and 40 s of the river race all 60.0 fps, p99 16.8 ms, longest frame 17 ms, none late.
  The pretended weak laptop (`weak.mjs life`): chapters 1 to 4 at 60 fps, p99 17 ms, low; title after 10.9 and 11.4 s in two runs, the dark before the egg 7.8 s if Begin is pressed at once, the others 0.5 to 0.8 s

**Looks round of 2026-12-26** (Devon: beautiful on Low, the first ten minutes stunning on every setting; no new features; the version to beat was 47f0eda):
- *Tools.* `node tools/looks.mjs --base <url> --q low,high --only run-,surf-18s,4 --out <dir> [--begin night]`: the same 45 spots in all chapters, no words, one picture each. `node tools/dawn.mjs <url> low`: the mean colors of sky, sea and sand every half
  minute from moonlight to sunrise, prints jumps. `tools/screens.mjs --what titles` (and `titles2` with a room server): does a chapter title cover her, the other one or the way on. `QUALITY=low,high node tools/hands.mjs serve ... two`: window a on Low, b on High.
- *Moonlit beach.* `U.uMoonK` (shared.js) is how much of the light is the moon's: silver sand, blue shade, moon with a face, warm lamps and windows. On Low the thin clouds are one cheap mesh (`skyfx.placeWisps`), the sand has its relief in the mesh.
- *Water.* Foam is a lace with froth on the breaking face; `GLSL_WATERRAYS` and `U.uRays` fan light through the water on Low (High has real shafts); `U.uSee` lights her when she is seen from above at dawn. The first swim has light of its own at daybreak (`atmos.dawnSea`)
  and under the moon (`atmos.moonSea`, the opening "Full moon night"). Rain closes the thin clouds on Low (`skyfx.wet`).
- *Ruts.* On Low tracks are only painted on the sand, yet she sank into them to the edge of her shell. `beachY` is now the sand as this window draws it, `rutDepth` what a rut costs in speed (the same for all), and the other player's turtle is set on the sand of the window
  that shows her (`remotePlayer.js`).
- *Gathering tower.* Far heads and barrels are round forms with baked light (`roundGeometry` in `reefkit.js`), not cards.
- *Titles* stand low in a corner; for two on the sand, on the side where nobody is. *Her shell* turns clear before the lens is inside it (`TUNE.lens`), no blinking. *Reef life* is blended in, no dots.
- *Nesting night*: 124 minutes after sunset, a golden moon over the dunes (`setSky('moonrise')`), sparks of gold over the nest sites. *Sunrise*: rose with gold along her edges, the strongest reds held back (`exposure.js`).
- *Sky over the nest* (`nestInterior.js`, `LID_FRAG`): the sky of her hour (stars, dawn, noon, sunset, rain), not blue with dots. *Deep water at daybreak* has a color of its own (`water.js`, `twi`).
- *The surface.* `drawnSurface` (water.js) is where the water is DRAWN at a spot; `surfaceHeight` is what gameplay swims by. The two are up to a hand apart, and for a frame or two the sea was gone when
  the lens passed through. The atmosphere now asks the first, and the lens never rests within 5 cm of it.
- *The sea floor.* It is drawn on a 4 unit grid: on 10 to 17 percent of it the drawn sand stood over 30 cm above `groundHeight`, a hatchling's whole body. `bedY` (terrain.js) is the higher of the two; she, the lens
  and everything she eats ask for that. New things on the bed should too.
- *For two:* the last wave hatches when both nests are closed (`Nesting` stage `closed`, `world.nestOpen`, event `w:nest`, 90 s at the most). Before, whoever was first ended the other one's life half way up the beach.
- *Other things the two fresh players saw, repaired:* gulls stuck in the sand up to the shoulders looked headless; eggs hung over the hole; gray boxes under turtles at the surface on High (from this round's own patch in `trace`);
  orange weed; the diet panel under a title; a crab under the sand that could not be eaten.
- *Loading, and how to compare it.* macOS keeps finished shaders of a build that has been played for days, not those of one made this morning: a new version looks 0.3 to 0.6 s slower than an old one and is not.
  Compare with `node tools/weak.mjs --base <url> life --cold --sec 2`, the two versions in turn, three times each. (`--trace`: where the dark goes, shader by shader; `--profile egg`: by function.) `checkShaderErrors` is off in a
  finished build; `?check` turns it on, `tools/looks.mjs --extra "&check"` goes through every chapter with it. Cold, new against 47f0eda: title 13.2 s against 13.0, into the egg 15.3 against 15.2, dark 12.3 against 12.5.
- *Still weak:* a breaking wave now and then ends in a hard edge; Low water is a deeper blue than High in the open Gulf, and its clouds are not the same clouds; dots where things touch the lens; the log on the straight way
  up the nesting beach; who reaches the reef first waits there for some seconds with nothing said.

## Big overnight round of 2026-12-27 (Devon after playing 1cd7897: "looks great", then a list of 14 steps)

**The good version is `1cd7897`.** If a step makes the game worse or slower and cannot be fixed, it comes out. Devon's order of importance: 1 shallow water, 2 no black screens and new chapter numbers, 3 one caught screen, 4 beach
dangers, 5 solid coral, 6 one steady compass, 7 jellyfish speed, 8 the Gathering, 9 her mate, 10 nesting, 11 the outro, 12 beauty (glow, stars, net, fish), 13 the egg, 14 the stick on the title.

*How the code is laid out since this round (groundwork, commit e36d111):*
- One file for each part of a life: `src/chapters/{hatching,run,surf,growing,gathering,mate,journey,nesting}.js`. Being held by a gull or crab: `src/play/grab.js`. `extras.js` became `eggs.js`, `beachfinds.js`, `currents.js`.
- `src/chapters/acts.js`: the ids 0 to 8 stay inside (saves, `?ch=`, the room, tests). Shown are four chapters: I Hatching (0, 1, 2), II Growing Up (3), III The Gathering (4, 5), IV The Journey Home (6, 7). III and IV are the builders' choice, one line to change.
- `Game.change(i, { soft })` is the middle of `Game.goto`: a change of chapter in plain sight calls it alone.
- `src/core/parts.js`: larger systems hang on the game from there (`game.parts.traffic`, `comb`, `jelly`, `glow`, `way`), with their own words between two windows (`say`, `hear`). `main.js` knows none of them by name.
- Chapters may talk to the same chapter in the other window: `say`, `hear`, `packLife`, `applyLife` (`chapters/base.js`).
- Numbers of this round: `src/tune/{shore,danger,flow,sea,life}.js`, part of `TUNE`.
- `node tools/undef.mjs $(git ls-files src | grep '\.js$')`: names used but never declared. The bundler does not tell; run it after every merge.
- `coop-test.mjs` is run one part at a time (`features`, `play`, `hunt`, `world`, `today`): without a part its second half cannot press a button.

*How the work is done:* plans with causes and numbers lie in the notes folder of the session (`plan-a-beach`, `plan-b-flow`, `plan-c-sea`, `plan-d-life`, `builders`, `gemini-interface`). Four tracks in worktrees under
`.claude/worktrees/` on branches `night/shore`, `night/flow`, `night/sea`, `night/danger`, each built, then attacked by a fresh reviewer, then repaired; merged into `next` one at a time by the lead. After them the track for steps 8 to 12.

*How it works now, step by step (more in the head of each file):*
- **Loading** (a4ed60a): materials that make the same shader share it by `textKey` (`core/shared.js`): Low 316 to 256 programs, High 384 to 312. The cold start on the pretend weak laptop is back to that of the good version (27.7 s against 28.6 s for title and egg).
- **Shallow water** (1415d8b): `player/shore.js` has one body for sand and sea, `world/shoreline.js` the water she feels, `play/waves.js` ducking and riding, `play/beachcomb.js` and `play/findShow.js` the finds and what each is good for. Test: `shore-test.mjs`.
- **Chapter changes** (a514d65): `flow/passage.js` goes from place to place in one picture, `flow/cast.js` makes everybody who comes later behind the title. Test: `flow-test.mjs` (`--slow 4` pretends a slow processor).
- **Caught** (a514d65): one door, `game.caught({ who, how, by, pos })`, in `flow/caught.js`. Test: `caught-test.mjs`.
- **Beach dangers and the egg** (a42d508): `play/grab.js` (gull, crab), `creatures/beachTraffic.js` (four wheeler, skimboarders), models in `beachfolk.glb` (`tools/blender/beachfolk.py`). Tests: `traffic-test.mjs`, `egg-test.mjs`.
- **Solid coral, compass, jellyfish** (ad44da1): `world/solids.js`, `chapters/way.js` (the only one that sets the compass), `play/jelly-ride.js`. Tests: `solid-test.mjs`, `way-test.mjs`, `jelly-test.mjs`.
- **Fish** (35773c7): Gemini's, with four corrections of ours (`docs/gemini/fish.md`). Gemini's four wheeler was tried and left out: it floats over the sand, its light beam does not compile, 27 draws against 8.

- **The Gathering** (step 8): `chapters/meeting.js` (being grown is a state, five of her kind lead the way, nobody is teleported), `chapters/gathering.js` (call the lost ones, lead the school through the river, draw close against the tiger
  shark, rise), `creatures/{school,riverRun,lightRings}.js`. Test: `gathering-test.mjs`.
- **Her mate** (step 9): `chapters/mate.js`, six males in `creatures/suitors.js`, the beat in `play/rhythm.js`. Whoever never chooses stays there, with hints. Test: `mate-test.mjs` (`two`, `alone`, `choose`, `beat`).
- **Nesting** (step 10): `chapters/{nesting,surfIn,laying,notes}.js`, five places and the number of eggs in `play/clutch.js` (70 to 160, with the reasons), the hole in `world/nestKit.js`, the volunteer in `creatures/{patrol,volunteer}.js`
  (model from `tools/blender/volunteer.py`, our own). Tests: `clutch-test.mjs` and the first part of `outro-test.mjs` need no graphics.
- **The outro** (step 11): `play/outroPlan.js` works the whole run out from one number (the same in both windows, never under 80 percent), `chapters/outro.js` draws it. Test: `outro-test.mjs`.
- **Beauty** (step 12): `today/seaGlow.js` (living light in the waves, only it writes `uBio`), `world/{shootingStars,milkyWay}.js`, `creatures/{ghostNet,standingNets}.js`. Test: `night-test.mjs`.
- **Through her own eyes (V)** also at sea: `player/eyes.js`. Test: `eyes-test.mjs`. The egg and the chamber keep `player/selfView.js`.
- **For two who are not in step**: one rule, `Chapter.stays(from)` in `chapters/base.js`: who has touched no key for a minute comes along, whoever is doing something stays until she is done. `coop.follow(ch, from)`. A word from seat 0 is a word
  from somebody (`from === null` means: from this window). Test: `apart-test.mjs`, seconds, no graphics; it also fails when two files in `src/tune` use one name. Run it after every merge.
- **Cold start** (`core/prewarm.js`, `loadSea` in `main.js`): every step of loading draws its new things once, out of sight on layer 30, as soon as their shaders are ready (`buildNew`, `drawOnce`), so nothing is left for the moment the curtain
  opens. Layers must be sorted before (`classifyLayers`, `sunShadow.classify`), or everything transparent gets its shader twice. New things that appear later belong into `flow/cast.js`.
- The HUD bars are scaled (`transform: scaleX`): never set the width of `.bar i` or `.harmony-bar i`.

*Gemini's eight packages:* only the fish are in. Four wheeler, skimboarders, net, finds, night sky, nest and volunteer were compared in the game, Low and High, and ours were better (reasons in the notes folder, `lead-status.md`).

*After two whole lives played by people who had seen no code* (one alone on Low, one in two windows; about ninety faults, most of them repaired, the rest below):
- **Two nests, two last waves**: with nests at two places both windows see both waves, one after the other, and each end page counts her own (`C.wave` in `chapters/nesting.js`). Who is done first watches over the other one's nest.
- **One sky**: a film that one of them sees alone never turns the sky of the other (`flow/passage.js`). Trapped turtle and net are one and the same for both (`net/world.js`). Whoever is first at the last reef is told so and may go ashore alone with E.
- **The compass** never leads down over the edge of the Gulf (`TUNE.way.low`), stays on what it has shown, goes round standing nets, and shows the way up out of the deep. The rip can be entered from the side (`world/currents.js`).
- **The edge of the deep** has one fine wall on every tier and a strip of fine sand at the brink (`world/terrain.js`); lens and turtle stay out of what is drawn there. The big whale pushes both away.
- **Light over the deep**: light steps back as a share of what is there (`atmos.deepK`). As a fixed amount it went below nothing, and the sea was red.
- **What dissolves near the lens** asks `U.uEyes`: in her own eyes it stays whole up to a hand away.
- **The picture of the sun's shadows** is made at once (`SunShadow.blank`): what was drawn before it was thrown away by the graphics card, with hundreds of errors on High.
- **Way up the beach**: `play/around.js` leads her past stones that lie close together. Tests without graphics: `stones-test`, `waves-test`, `pair-test`.
- **Words**: the corners and the compass keep the round soft shade of the good version. Small hints and the large words of the last film have their own (`ui/style.css`). A square or dark one is a smear on a bright sky.
- `tools/hands.mjs` lets somebody play by hand with time held between the moves, also in two windows.

*After two more whole lives (alone on High, in two windows on Low; about 74 points) and a full round of tests:*
- **Two on a poor line** (`worker/index.js`): a window that comes back hears what she missed before anything new. Before, a word said in the moment between the line and her hello went out first, and all she had missed was dropped as old
  (once 219 of 493 words). `line-test.mjs` tries that very moment.
- **On the sand** (`player/player.js`, `along`): she works her way along driftwood and posts. Before, 16 of 71 straight lines with W held stood still for good. Test: `wood-test.mjs`.
- **Hands off the keys** for 12 s (`TUNE.grab.away`, counted in `chapters/run.js`): no gull or crab takes her. Before, a gull took whoever sat still at the nest after 36 s, always.
- `tools/crawl.mjs` plays the crawl with everything that lives there. Straight on: held about once a crawl, free again 9 times in 10 with 4.5 taps a second. Stepping aside: hardly ever held. `hunters.mjs` plays an empty beach and counts next to nothing by now.
- **Food** is never drawn through a coral toward her mouth (`Food.way`), and looks nine times for a free place. `solid-test.mjs` also asks whether anything to eat lies inside a coral.
- **Free the ridley** in today's sea could not be finished since her own eyes came in (`creatures/ghostNet.js` asked them of a turtle that has none).
- **At the nest** she lies in the sand and digs with her hind flippers in turn (`player/digPose.js`); the hole fills from its rim. `laying.js` (`risen`) repeats the stamp numbers of `world/sand.js`: change both together. Names of the places stay inside the picture.
- **Under water at dusk** in the first swim the sea follows the sky and turns turquoise with the morning. By day nothing changed.
- **Her mate**: one male at a time swims beside her long enough to be read. **The last film**: the lens is low at the wash while they go in.
- For the tests' second window: she stays in her egg until she is done (`Chapter.stays`), so a test that wants her elsewhere sends her there itself.

*After the last two whole lives (alone on Low, in two windows on Low; 20 points), 2026-12-28 in the evening:*
- **The compass to food** (`creatures/food.js`, `chapters/growing.js`, numbers in `tune/sea.js`): a meal right before her goes first, a chase is not cut off, and what she has left behind is let go. `meals-test.mjs` swims by the compass alone, steady or
  only glancing at it: with a glance every 1.2 s a meal takes 6.6 to 7.3 s instead of 9.6 to 10.7.
- **The lens and the water** (`skin-test.mjs`): swimming out at the surface with W held it goes under once, when she does. Swell alone never takes it through.
- **The six pack ring** (`play/sixpack.js`): if the helper's own key made the last pull, its button stayed on her screen for the rest of that life. No ring comes while the shark is about. `ring-test.mjs` makes the last pull with that key.
- **For two**: one nest card in both windows, of the nest in the picture; whoever is far from the school is sent to it; one who starts over on the sand keeps the goal of the sand; the open sea does not open by itself while the other one is on her way (`TUNE.pass.still`).
- **The shark's rounds**: one order at a time, the ring turns gold when it is closed, a third of a second early counts. **A male** is let go by a new press of W of 0.7 s.
- **The siblings** in the corner: whoever reached the sea counts. Porch lights drew 18 of 44 inland and they were dropped out of sight; now they turn back when the lamp goes out.
- **The trapped ridley** on the way home: once beside her she stays there until she plainly swims on (`journey.js`, `R.stay`).
- **The nest hole** has a wall of sand and a broken rim, and in the last film on Low hatchlings, posts and driftwood have a soft dark spot under them. The four wheeler's light shows half a second sooner (`TUNE.traffic.half`, `glow`).
- **Gemini's bug hunt** (`docs/gemini/bug-hunt.md` on `origin/gemini/bug-hunt`, a report and pictures, no code; 14 findings on `63941f9`): three were mended already. Mended now: a friend whose page was loaded anew stood still for up to a minute
  (`remotePlayer.js`, `anew`); nobody drove by while the host was still in the egg or in the games (`beachTraffic.js`, `lead`); one life told no longer ends the other one's game; no camera in the egg, on the way between places or over the caught screen; G over
  the sky picker; a goal line taken back at once; "Stuck?" moves her under the cover; broken saves. Left: the thirteen materials of a friend who leaves are not given back (small, and giving them back risks a hitch when she returns). Test: `edges-test.mjs`.
- **The first start** is a second shorter: the teeth on the sand join the title once their shaders are there (`core/prewarm.js`, `join`).
- Every shark tooth and piece of glass counts, also those a wave brought and the named ones of the book (`Game.found`).

*Open after this round:* the lens is close to her in the tight rooms of the freighter; one frame of about 50 ms now and then on a processor slowed four times (the browser clears its memory); sounds were never heard by a person;
the shark is pale behind the wall of the deep on High; foam right in front of a low lens is a coarse lace on Low (as in the good version); in the gathering a turtle now and then swims through another; two couples in the dance can cross;
gulls of the last film come from nowhere; the sixty nights and the years are quick skies on purpose; whoever chooses no mate stays there, with hints; the default start by moonlight has no skimboarders until morning.

## How to run and capture

- Dev server: Browser pane `preview_start {name: "hatchling"}` (port 5173), or `npx vite --port 5173`.
- Headless real-GPU captures (Chrome + ANGLE Metal, silent): `node tools/shot.mjs --url "/?ch=1&q=high" --eval "await H.spot('beachDay'); await H.shot('name')" --out .shots/dir`
  (`--run file.js` for longer scripts; helpers `H.shot/png/page/spot/step/sleep`).
- `window.bench` (src/core/bench.js): `setupSpot`, `capture`, `spot` (timing), `play` (scripted playthrough).
- "Before" set: `docs/before/*.jpg` (22 shots, all 8 chapters, High, 1440x900 viewport).

## The 10 things that hurt realism most (before)

1. Sand is untextured blurred noise; at hatchling height it reads as fog or snow. No grains, pebbles, shells, debris.
2. The turtle is glossy plastic: sphere parts, noisy Voronoi scales, cartoon yellow-ringed eyes, no sand on her.
3. No clouds at all; the sky is an empty gradient, so sunrise and sunset have nothing to light.
4. Gulls, crabs, people, houses and boats are primitive shapes (stick people, box houses with grid windows).
5. Nothing is grounded: no contact shadows or ambient occlusion, objects float on the sand.
6. Camera sits high above and behind her; the beach is a flat empty plane instead of a landscape seen from 3 cm up.
7. Eggs are perfect spheres with a painted streak texture; the torn shell is a noisy cutout; no view from inside.
8. Surf and shallows: no real breaking wave shape, rainbow blotches from caustic dispersion, blurry swash.
9. Reef and seabed: flat green boulders, primitive coral, hard polygon silhouettes through the refraction.
10. Post: heavy vignette, smeary depth of field and moon bloom give a toy look; night scenes are one flat blue.

## Decisions

- World axes: +x north, +y up, +z east (land). The Gulf is west (-z). Sunrise over the dunes (+z), sunset over the Gulf (-z).
- Scale is not physical: a hatchling is ~0.34 units long, an adult ~2 units. Sand texel density and debris size follow
  the player's size per chapter, so grains read correctly for a 5 cm hatchling and for a 1 m adult.
- Turtle stays a rigid-part rig (shell, body, head, eyes, 4 flippers, tail) so the instanced crowd keeps working;
  parts come from Blender with baked normal/AO/mask maps, species color is applied in the shader. Fallback: improve the procedural one.
- Sky and clouds: @takram/three-atmosphere + @takram/three-clouds as postprocessing effects (three stays < 0.188).
  Sky cube for water reflections is re-rendered with clouds (amortized). Fallback: own raymarcher.
- People on the beach at dawn are removed as a hazard (crude and not believable before sunrise); hazards are ghost crabs,
  gulls at first light, holes, furniture, and lights.
- Asset pipeline: raw downloads in `assets_src/` (gitignored), shipped files in `public/assets/` (WebP textures, meshopt GLB).
  KTX2 tools are not installable without a pkg installer, so textures are WebP. Every asset is logged in CREDITS.md.
- Headless Chrome via puppeteer-core is the capture tool; the visible Browser pane is used for pacing checks.

## Scope addition (Devon, 2026-12-23, mid-run): two-player co-op for Devon and Christine

The visual bar, phases 1 to 4 and all safety rules stay as they are. Do not restart anything.

FROM NOW ON, in all new code: do not bake in a single player. Turtle, camera, animation, predator, sibling
and chapter code must also work with a second turtle driven by network data. Keep randomness seeded.
Sky, clouds, tide and time of day live in shared state. Solo play must keep working.

Phase 4b (right after phase 4): a small, solid co-op slice.
- One player shares a link, the other joins from their own computer. No accounts, private rooms, two players.
- WebSockets with one Cloudflare Durable Object per room, on hatchling-next ONLY, with its own config file
  (never touch the live `hatchling` worker or `wrangler.jsonc`'s name).
- Hatch side by side and grow up together, rescue each other from nets and crabs, hold flippers to swim faster,
  talk with chirps, spins and bubble hearts.
- Smooth remote movement, clean disconnect and rejoin. Test with two real browser windows through a full playthrough.

Priority update (Devon, 2026-12-23, second note): Christine picked three favorites: treasure hunts, shipwrecks and
jellyfish music. They move from IDEAS.md into the plan as ONE connected adventure for two. Phases 1 to 4 and 4b are
not reordered or restarted.

Phase 5 (underwater) now includes a showpiece: one beautiful, explorable shipwreck with air pockets to breathe in,
light shafts through the hull, fish living inside, coral growth and tight spaces, plus a dark stretch of glowing
jellyfish on the way to it.

Phase 6, new order (finish and polish items 1 and 2 before starting 3):
1. The treasure hunt. One player sees the map, the other sees the clues, and they need each other to solve it.
   It leads through the jellyfish to treasure in the wreck. Clues and treasure spot vary each time (seeded).
   In solo play she finds both halves herself.
2. Jellyfish music. Each jellyfish lights up and plays a note when touched. The notes always sound good together
   (one scale), two players can make a song at once, and one short melody opens part of the wreck.
3. Ten minute daily missions for two, reusing the hunt, the wreck and the jellyfish.
4. Our shared reef. Treasure found in the wreck can decorate it.
5. Hatchlings that follow us around, named, no parenting chores.
6. Field guide, photo scrapbook, accessories.
Rules for all of it: getting stuck must never be possible. Gentle hints after a minute or two, and the next air
pocket is always easy to find. Test the whole hunt with two real browser windows, and once solo.
(The earlier phase 6 items, fun pass, audio and photo mode, fold into phases 3 to 5 and 7.)

Roadmap ideas are saved in IDEAS.md and only get built if everything above is polished.

Note, 2026-12-24: the first scope note (co-op, phase 4b, and a phase 6 that began with daily missions) was delivered
a second time after the overnight run had finished. Nothing in it is new. Its phase 6 order is the older one: the
priority update above (treasure hunt, then jellyfish music, then missions, reef, followers, field guide) is the
order that was followed, because it came later and names Christine's favorites. If Devon wants the older order
back, only the unbuilt items 3 to 6 are affected.
Against that note: built are the structure rules (a second turtle driven by network data, seeded randomness, a
room seed for sky and hunt), the whole phase 4b slice, and from its idea list the split-clue treasure hunt, the
shipwreck and the musical jellyfish. Not built: daily missions, the shared reef, follower hatchlings, the field
guide, scrapbook and accessories, and every other idea in IDEAS.md. Partly built: shared world state (the chapter,
the hunt and the sky seed are shared through the room; predators, siblings, tide phase and the clock are still
each player's own).

Co-op design notes to honor while building phases 1 to 4:
- `game.players` (array of turtles) rather than only `game.player`; chapters, predators, siblings, camera and
  HUD take "the local player" and "all players" separately. Remote turtles are driven by snapshots.
- One seeded RNG stream per system (world dressing, clutch, predators, sky type), seed in shared room state.
- World clock (time of day, tide/swash phase, cloud seed and wind offset) comes from shared state, never from
  local wall time, so both players see the same sky and the same wave.

## Where this stands (2026-12-24, end of the overnight run)

Done and on staging: phases 1, 3 (with lineage), 4 basics, 4b (co-op), 5 (the sea, the wreck, the trench), 6.1
(treasure hunt) and 6.2 (jellyfish music), photo mode, performance pass, all five species through all eight
chapters, before and after shots (`docs/before`, `docs/after`).
Open: the phase 2 judge gate (stuck after nine rounds each: logged), phase 6 items 3 to 6 (not started), the
surfacing wash in chapter III, the turtle models. Not verified by a person: everything was driven by scripts in
headless Chrome; nobody has played it with hands, and no sound was ever played in testing.

## Work order from here (second message from the starting session, 2026-12-24, after the first report)

"Keep going: the brief isn't finished... Devon asked for this to run through the night." Nothing is new scope; the
phase 6 order (hunt and jellyfish first) was confirmed. Finish and polish each item before the next, commit and
deploy to staging after each, end with a report as honest as the last one. All safety rules stand (branch `next`
only, staging worker only with `-c wrangler.next.jsonc`, silent tests, never `main` or the live site).

1. **The turtle models.** Fix the shape, not only the material: a smooth curved carapace with modelled scutes,
   flippers with real thickness and taper, a hatchling that shows form in low light. Keep her cute. Compare
   turntables side by side and keep whichever version is better. (Assets: `public/assets/models/turtle_parts.glb`,
   `public/assets/tex/turtle/*`, built by `tools/blender/` scripts, note `tools/notes/turtle.md`; game side
   `src/player/turtleModel.js`, `src/creatures/turtleCrowd.js`, `bench.portrait`.)
2. **The surfacing wash** after the lens breaks the sea surface (see Known problems; the exposure and grade already
   cut at the crossing; suspect the live sky pass re-accumulating history, and the smeared band while the lens sits
   in the surface).
3. **Co-op world**: share predators, siblings, tide phase and clock so both players see the same world (host
   simulates: `net.world(data)` and `on.world` exist in `src/net/net.js` and are unused so far).
4. **Rest of phase 6** in order: daily missions for two, shared reef, follower hatchlings, then field guide, photo
   scrapbook and accessories (details in IDEAS.md).
5. **Remaining tells** from Known problems (clouds at low sun, driftwood, shell size and spacing, night sand, the
   boats kit), and judge moving frames (never done). The sunrise and sunset gate stays logged as stuck unless the
   turtle and cloud fixes give a real reason to retest.

Status of this list is kept here: update the line when an item is done. (State at 2026-12-24, early morning.)
- [x] **1 turtle models.** New sculpt accepted after my own side-by-side review (`.shots/turtle/final-game-*.jpg`,
  `tools/blender/out/turtle/cmp_*`): a dome whose mesh follows the scute seams, wing-section flippers, eyes with iris
  and catchlight; the old normal maps had rendered with green inverted. Old version kept out of the repo in
  `assets_src/turtle/v1/`. Note `tools/notes/turtle.md`. Still weak per the sculptor: rigid flippers edge-on from
  behind, head mesh unchanged, simple underside, lumpy LOD keels. Round 10 judges now call her "a smooth plastic dome
  with tidy regular scutes" (no longer a cone or a cutout): next step would be irregular scutes, growth rings, scuffs.
- [x] **2 surfacing wash.** Separate prefiltered environment targets for sky and underwater, and (found later, when
  the wet hatchling sometimes rendered pale after a dip) one prefilter generator per medium: three runs in a row now
  match. Also: the lens could never cross the waterline (it was put back on the side it came from every frame, so it
  hung in the surface): it now crosses toward where it is heading.
- [x] **3 co-op world.** `src/net/world.js` (`game.world`), note `tools/notes/coop-world.md`. The host decides; the
  partner runs the same motion on the same clock with eased corrections; host migration both ways. Shared: clock, sky
  and clouds, siblings and their tally, gulls, crabs, sharks, porch lights, boats, whale, dolphin pod. Still each
  player's own: the Gathering school, the mate scene, the egg chamber, fish, food, ghost net, the Kemp's rescue,
  anglerfish, single dolphin leaps. Committed, deployed to staging (bundle `index-Pk8Wwb4t.js`), and
  `tools/coop-test.mjs` run against staging: features 13, play 6, hunt 9 pass; world 24 of 25 on the first full pass
  after seating the first window before opening the second (over the internet the second window could win the race
  to the room and become host, which the test did not expect), the one miss a look-timing tolerance in the last
  wave (two hatchlings seen in one window a look before the other), since loosened with a comment. Never run between
  two real machines over the internet.
- [x] **4 rest of phase 6.** Built by two agents from briefs in `tools/notes/`, reviewed by me, committed, deployed.
  `[today]` (note `tools/notes/today.md`, screenshots `.shots/today/`): "Today" card, a ninth chapter that is not
  part of a life, six missions (three a day by date), stamps, the reef garden kept by the room's Durable Object,
  followers. Its results: solo script over two dates all six missions, six stamps, six cuttings planted, storage
  kept on a second page, zero errors; two-window part `today` 26 of 26. Frame times in the outing 3.4 to 5.9 High,
  2.7 to 4.1 Medium, 1.8 to 2.5 Low. Then by me: the field guide is shared in a room and each sees the other's
  hitchhiker (`Coop.shareAlbum`, `dressPartner`), with two new checks. Weak or unverified, from both notes: nobody
  has played any of it by hand, no sound was played, pointer-lock paths only ran without a lock; a wrong singer
  resets the tune (may be too strict); rings are plain hoops; the portrait counts a half-hidden animal; garden
  stones look placed and plants cast no shadows; labels draw through things; followers and the garden were never
  measured over the internet between two machines.
  The briefs as given:
  - `[today]` (`phase6-today-brief.md`): daily missions for two ("Today" card on the title, three of six missions by
    date, a free day at sea as grown turtles, stamps), the shared reef garden (16 plots, cuttings from stamps and
    hunts, grows by real days, kept in the room's Durable Object and in localStorage for solo, relics from finished
    hunts), follower hatchlings (two to four, named, mixed looks, no chores). Owns `src/today/`, `src/net/*`,
    `worker/index.js`, `tools/coop-test.mjs` (new part `today`), `[today]` blocks elsewhere. Note to come:
    `tools/notes/today.md`.
  - **`[album]` is done and committed** (note `tools/notes/album.md`, screenshots `.shots/album/`, my review: the
    book reads as a field notebook, rows centered, the crab on the hatchling is the best rider, the barnacles the
    weakest). Its own results: scripted run 16 creatures, 7 shells, 5 tooth kinds, 11 photographs, zero errors;
    reload keeps everything; playthrough ends in results with no errors; cost with the book shut under 0.002 ms a
    frame. Unverified: pointer lock behavior (headless never locks the mouse), no human hand, no sound. Not yet
    wired into the room (shared guide, partner's rider): do that after `[today]`.
  - `[album]` brief (`phase6-album-brief.md`): field guide (creatures met, shells, fossil shark teeth on the wrack line),
    photo scrapbook (photo mode keeps prints, IndexedDB), accessories as real hitchhikers (Columbus crab, remora,
    sargassum sprig, goose barnacles). Owns `src/album/`, `src/ui/photo.js`, a `setAccessory` hook in
    `turtleModel.js`, `[album]` blocks elsewhere. Exports `exportState`, `merge`, `currentAccessory` for co-op, to be
    wired into the room by me once `[today]` is done with the net code. Note to come: `tools/notes/album.md`.
  - When each reports: read its note, look at its screenshots myself, run the playthrough and the whole
    `tools/coop-test.mjs` (local room server on 8787, then staging), commit, deploy, verify by curl.
- [ ] **5 remaining tells.** Done: whole shells rarer, smaller, half buried; scallops smaller, fewer and
  sun-bleached; the tube-like log (`driftwood_a`) left out, long driftwood level and half buried with a quieter
  grain; deep night nearly colorless, a touch warm, darker, with grain (two judges read the blue as snow); three
  hulls in the boat lanes; no ruled dark line on the horizon (sky rays just under it are lifted onto it); net corks
  small, faded, uneven, riding the swell (they read as a row of red dots); the far field stays in focus when looking
  out over the sea; refraction rays cut short at the frame edge no longer streak green.
  **Moving frames** (`tools/shots/motion.js`, five frames a sixth of a second apart from six clips) were captured for
  the first time and showed real defects in the Surf chapter, all fixed: the lens hung in the waterline; a hatchling
  in the water was a speck (the swim camera kept a fixed 0.9 unit standoff and lagged); she was held under the
  surface and invisible from above (she now floats with the dome of her shell out); close foam was finger-wide discs
  that read as lily pads (now a fine froth, and it parts around her); the seabed at sunrise was as bright as at
  noon (caustics and the key light under water now scale with how much of a low sun enters the sea, the island's
  skyline shadow no longer ends where its measured stretch ends, the bed seen through the surface dims with the
  light that enters). Still open: clouds at low sun (blotchy, stepped edges), the far edge of the see-through
  shallows still shows as a soft line at sunrise, the foam sheet in the swash is a flat grey mat, one pixel row at
  the horizon is slightly bright.
  **Moving-frame judge, round 1** (a fresh judge, 30 frames only: six clips of five frames a sixth of a second apart,
  no reference set since the reference game has only stills). Scores for "could pass as real footage while moving":
  the run before dawn 18, out through the surf 12, the dive to the reef 42, over the freighter 28, the adult at the
  water's edge at sunset 20, the beach under the moon 30. Named, in order: (1) flippers are flat paddles on one fast
  alternating loop for hatchling and adult alike (an adult should heave and rest, two to three seconds a stride);
  (2) foam is thresholded cutouts that erode and pop instead of flowing; (3) a level string of bubbles sits glued
  beside the turtle and never rises, ring bubbles pop in; (4) nothing she touches answers: no wake, ripples or
  thrown sand, and the gull and the big fish hold one rigid pose; (5) the camera vaults a log in one frame, pops
  through the surface, snaps its tilt. Also: the sea beyond the swash identical from frame to frame, tracks as
  separate blobs with no drag trough, a wood-grain contour pattern on the shallows with straight diagonal edges.
  Strongest: the reef dive (light, shadow, parallax and stroke agree). This is the honest state of motion: stills
  flatter the game.
  **Round 2** (another fresh judge, after: a grown turtle heaves and rests and crawls slower, no bubble string, bubbles
  fade near the lens, a wobble as water runs off the lens on surfacing, soft-edged foam): dawn run 35, surf 15, reef
  dive 62, freighter 40, sunset adult 38, moonlit beach 30. Still named: land flippers as flat black blades that
  wave in the air and do not drive the body (the adult "rides on pegs", no belly drag, no crawl track behind her);
  the surf clip's water (the straight-edged see-through patch, the sea popping to dark as she leaves it, her
  refracted image and her shell reading as two turtles); a camera with the subject pixel-locked to the center and a
  whip around the wreck; foam that dissolves in place and a breaker line that stands still; the gull and the big
  fish in one rigid pose; cloud rims stair-stepped. Added after this round: rings on the water where she breaks
  the surface, sand flicked back by each flipper stroke, a slight drift in the camera, flippers swept lower.

**Unresolved, found by the moving frames (Surf chapter at sunrise):** swimming out from the beach with the lens above
the water, the near sea is a bright see-through turquoise with straight edges, and as she passes about 22, 25 and
28 units offshore it drops to dark in single-frame steps (the turtle herself goes from sunlit to dark at the same
frames). Logged per frame: nothing in game state changes at the steps (underwater flag, shadow wanted, light
intensity, land groups, sand rings, strip, exposure). Ruled out by test, each changed and kept because it was wrong
anyway: caustics at full strength under a sun on the horizon (a high moon at dawn was standing in for the sun), the
key light reaching the bed at sunrise, the cloud shadow cascades at a grazing sun, gaps in the island's skyline
shadow, the bed drawn at open-air brightness, the off-screen refraction cut. Still bright with the sun light switched
off, so it is ambient or environment light. Last finding: every step falls on a refresh of the prefiltered
environment map (`skyCube.envKey` s51, s54, s57: each refresh darker), and the hemisphere light's intensity falls
from 0.70 at 12 units offshore to 0.17 at 28. After fifteen seconds standing at one place before swimming, the sea
is dark from the first frame and there is no bright patch: so at least part of it is the light still settling
after the capture's jump in time, which play only has at a chapter start. Not confirmed in a real continuous run
from the beach into the surf. Why the ambient light falls fourfold in sixteen units of sea is not understood.

**If the context resets:** the work order of 2026-12-24 is finished and reported (see the status list above, Deploys
and Numbers). Nothing is running. What is open is listed under "Unresolved" above and in Known problems.

## Phases

- [x] 1. Beach at hatchling height (sand, debris, turtle, gulls, crabs, contact shadows). Judge gate passed: rounds 3, 4, 5 picked ours (65, 85, 85). Residual list below.
- [ ] 2. Sky, volumetric clouds, sunrise and sunset, light on beach and water (built; 10 judge rounds each, gate not passed and logged as stuck at the limit: see status)
- [ ] 3. Hatching and the beach run, playable and fun (lantern egg, climb toward a growing circle of sky, clutch of 44, slower crawl, breather after an escape; choices that carry into the next life are in: see "Lineage")
- [ ] 4. Sunset return, dusk, nesting (playable start to finish; judge gate for sunset not passed. Basics in: body pit and egg chamber pressed into the sand, closer camera, readable night; polish list in Known problems)
- [x] 4b. Co-op slice (Durable Object room, two players, full playthrough in two windows). Live on staging and tested there: see "Phase 4b status"
- [x] 5. Underwater chapters, with the explorable shipwreck (air pockets, light shafts, fish, growth, tight spaces) and the dark jellyfish trench leading to it. Built and on staging: see "Phase 5 status" for what is still fake
- [x] 6. All built, in the agreed order: (1) two-player treasure hunt; (2) jellyfish music; (3) daily missions for two ("Today"); (4) the shared reef garden; (5) follower hatchlings; (6) field guide, photo scrapbook, hitchhikers as accessories. Tested by script solo and in two windows (80 checks); none of it played by a human hand yet
- [ ] 7. Performance (measured on all three tiers, see Numbers: inside the targets except Low on the line at the open sea), all five species through all eight chapters (pass, rerun 2026-12-24), photo mode (in), moving-frame judging (done, two rounds: motion scored 15 to 62). Not done: a fun pass by a human hand, an audio check (tests are silent by rule)

## Done

- Branch `next` created and pushed; `.ref/` saved and gitignored.
- Before set captured (docs/before).
- tools/shot.mjs headless capture tool.
- Phase 1 engine (commit "Phase 1: scanned sand..." and after):
  - `src/core/assets.js` loader (WebP PBR sets packed into 2 array textures, meshopt GLB).
  - `src/world/sand.js`: 4 scanned sand layers (fine, shelly, wet, ripple) with rotated second lobe, tiling meso relief
    (CPU twin `sandMeso`), grain layer, `TrackMap` (persistent RG8 4096 deformation map, MAX-blended stamps: pits,
    flipper commas, footprints, tire lugs, crab burrows; `heightAt` mirrors static stamps for gameplay).
  - `src/world/terrain.js`: new terrain material on the scans; near-field patch = 2 nested displaced grids
    (1 cm and 4 cm cells at hatchling size) with a depth twin so relief casts shadows; `beachY(x,z)` = terrain + meso + pits.
    Beach profile got a berm, runnel and cusps.
  - `src/world/tracks.js`: crawl tracks stamped into the deformation map (they stay for the whole scene), plus
    seeded static footprints, ATV ruts, a child's hole, sandcastle moat, crab burrows (`layStatics(seed)`).
  - `src/core/ao.js`: half-res depth AO applied before the water draws (radius follows player size).
  - Camera rides at hatchling height on land (`cameraRig.view = 'third' | 'first'`), near plane follows size.
  - Sun vs sky balance fixed above water (direct sun about 2x, hemisphere and IBL cut), shadow biases follow texel size.
  - `src/world/debris.js`: seeded cell-streamed scatter on the same bands as the sand shader (CPU `shellMask`,
    `wrackMask`, `dampMask`), placeholder pebbles until `beach_props.glb` lands (then `loadKit`).

## Parallel agents (asset work)

Delivered and committed, with a hand-over note each in `tools/notes/`:
- CC0 scans (assets.md, CREDITS.md), takram spike (takram.md, tools/demos/sky.*), beach props kit (props.md),
  gull + ghost crab (creatures.md), turtle parts (turtle.md), backdrop kit: houses, palms, sea grape, boats (backdrop.md),
  sea life: 29 animals in fish_small / fish_large / sharks / mammals .glb (sealife.md).
Still running at the time of writing (integrate when the note exists; re-brief from this list if context was lost):
- Reef kit (jellies, sargassum, seagrass, soft corals, sponges, food animals, plastic) -> `reef_drifters.glb`,
  `reef_plants.glb`, `reef_animals.glb`, note `reefkit.md`.
- Shipwreck (64 unit freighter from collision boxes, with `wreck.json`: solids, air pockets, rooms, openings, shafts,
  nav graph, treasure spots, growth anchors, sealed door) -> `wreck.glb`, `wreck.json`, notes `wreck.md`, `wreck-map.png`.

Loading gotchas learned the hard way:
- Kits made with gltf-transform are quantized: each mesh NODE carries the scale and offset that restore meters. Never take
  `mesh.geometry` alone into an InstancedMesh (beach.js `bakeNode` bakes it), and never overwrite the node's scale (wrap it).
  The sea life kit was exported with float positions on purpose, so its geometry drops straight in.
- COLOR_0 in the kits is data (sway weights, glass ids, swim weights): set `material.vertexColors = false` and read
  `color` in the shader.

## Deploys

- **Staging: https://hatchling-next.my-labs.workers.dev** (worker `hatchling-next`, with the room server).
  Always deploy it with its own config:
  `npm run build && npx --yes wrangler@latest deploy -c wrangler.next.jsonc --name hatchling-next`
  (a plain `--name hatchling-next` deploy would drop the co-op server; `wrangler.jsonc` is the live game: never deploy it from `next`).
- **Looks round (2026-12-26, bundle `index-E-0HlsWA.js`).** What was done: "Looks round of 2026-12-26" above. The version before it: `47f0eda` (`index-DCviXINV.js`).
  *Checked on this bundle*: High 60.0 fps in all nine chapters and the race, p99 16.8 ms, longest frame 17 ms, 0 errors. Weak laptop: 60 fps in chapters 1 to 4, p99 17 ms, dark between chapters 0.5 to 0.8 s. Loading cold, three runs each, new
  against old: title 13.3 s and 13.3, into the egg 15.4 and 15.3, dark 12.3 and 12.8. Coop features, play, hunt, world, today, pair: all pass. Titles alone and for two at four sizes, menus, rules, solo rounds: clean. Wreck: 0 blinks.
  *A judge who had not seen the code*, 20 spots, not told which was new: Low new better in 19, one the same; High new better in 18, one the same, one slightly worse (worked on since).
  *Taken back out*: extra places for the lens in the wreck, a cheaper cut-off for the grass, a stand-in for mirrored sand out at sea (it made gray boxes; it is kept by the beach and seen from below).
- **Polish round (Christmas dinner, 2026-12-25).** No new features; every step its own commit after `4f01637`, the version before it.
  *Movement* (`TUNE.swim`, test `tools/swim.mjs`): a kick from rest (90% of her speed after 1.2 s, was 2.4 in the games and about 5 in the life), tighter turns when slow (half a turn by key 1.5 s, was 2.05), a dash with a push of the lens and bubbles, water that is heard with speed, a soft bump on rock. Top speed the same. A hatchling's short tap turns her 2.4 degrees (was 2.1). Races between robots stay close (0.4 to 0.6 s apart).
  *Lens* (`TUNE.lens`, test `tools/camera.mjs`, path `tools/camera-way.json`): looks half a second ahead, comes in gently, holds 1.2 s and longer among many rocks, draws back slowly; out at 1.6 to 2 of her lengths a second (was 4.3 to 4.8). It gives way to a shark: at most 27% of the picture in 16 bites from 8 sides.
  Along the worst path (a rock every 3 s) it still changes its distance about as often as before (17 a minute, was 19 to 22), only smaller and slower. In the wreck 40 a minute, was 38 to 63, and it sits nearer to her: the rooms are too tight for more.
  *Sharks* (`hiding()` in `predators.js`, `TUNE.shark.slip`, test `tools/shark-hide.mjs`): she could lie low as told and be bitten all the same, because once it rushed, hiding did nothing, and in the open Gulf there was no hiding at all. Now low over the bed (2.5 m) hides her in all three waters, a rock between them does, and so does the weed; it holds even while it is rushing, the warning is 2.6 s (was 1.9), and the words name the way that works where she is. Going down: 0 bites in 24, before 5 in 18. Swimming on: still bitten 9 times in 24.
  *First swim* (`swimAhead` in `oceanChapters.js`, `ribbon` in `reef-life.js`): six siblings go before her and wait when she rests, a ribbon of silver fish does the same, a sand channel leads through the grass. The beach is not drawn while it is out of sight (`world/sight.js`), which pays for it: High 3.9 to 2.9 million triangles in the surf. The second window lost all six in its first moment, fixed (`tools/siblings-test.mjs`).
  *Fans* are netted and round-lit with side lobes; *sand* between the reefs has drifts of shells, grass tufts, sea stars, garden eels (`reef-floor.js`). *Title*: one bright button, Play together under it, six even doors, the games, keys and facts one click away. *The dark wait* on a slow computer: moonlight from below and a turtle rowing (CSS only, `ui.dark`).
  *Checked*: High 60.0 fps in chapters 1, 2, 3, 6 and 7, Low 60.0 in 2 and 3, p99 16.8, longest 17. Weak laptop: title 16.8 s, 60 fps in chapters 1 to 4, dark 11.2 s after the egg (the turtle rows meanwhile). All ten games (`play-test`), pair, ring, deep, siblings, coop features, play, hunt, world, today, shells, begin, paint: all pass. `play-test` now waits for the result card (the tooth beds show the slate first; it failed on the old version too).
  One whole life alone by real keys and mouse (`tools/human.mjs`): 8 min 46 s, no error, no frame over 33 ms. One in two windows, both by real keys: 10 min 21 s with a look at the deep, both the same way through all eight chapters, 60 fps, no error. Under about 1100 px width the goal's line runs into the compass label (old).
  Weakest: the first 8 s of the first swim are still mostly bare sand; shells are angular right beside a hatchling; the lens in the wreck; one fan spot costs 17% more draws on High; with a bottle waiting the title is a little full at 800 px height. Guesses: every new sound, how the kick and the dash feel, whether a shark is still exciting now that hiding works.
- **Two fresh testers and what came of it.** One played a whole life alone (136 commands, nothing stopped it), one a life in two windows (142 commands). Neither had seen the code. Fixed:
  For two: whoever ate more slowly was left behind an invisible wall, now every meal feeds both (`TUNE.pair`, a meal is worth 0.72 to each) and the smaller one catches up; a small mark with name and distance shows where the other one is once she is out of sight (`src/ui/edge.js`, also used by the ring's mark and kept off the words and meters); whoever is at the freighter alone has the chart and the list, both there get one each;
  the one at the water tells the one on the beach that she is waiting; the "how her life begins" screen says when the other one has set out ("Join Venice"); "pages from her partner's notes" is said once.
  Sharks: told of 1.9 s or more before the rush, with a fin at the edge of the picture, the other one is told too, and out of sight (low on the reef, up in the weed) for a second it loses her (`TUNE.shark`).
  The nest was dug without her in the picture (she was still set to swim on), now from the side with the dunes behind her, and the two lights have names. The deep was never met in a normal life: once she is grown enough the compass asks her to the drop, 24 s without coming nearer and it lets her be. The home compass stuck on "Help" when she swam past a caught turtle. Compass labels say how far below or above.
  Up against a wall in the wreck she burned white (the lamp at the lens came too near) and fell apart into flippers and a throat: the lamp keeps its distance, and with the lens inside her nothing of her is drawn. Just under the surface she was lost in the reflections: the lens goes under sooner. No more streaks like melted paint near the lens. Nets look like nets. The title card of the nest fits the hour. "Back to the title" on the pause panel (asked twice). The first of each small old shell says its name too. Meals are counted toward what she becomes. The mate waits for her choice.
  One life for two, whoever pressed first or before the line was open (`Coop.agree`): the find at the bottom of the deep could differ between the windows. The gulper eel is a third larger.
  `tools/pair-test.mjs` (two windows) checks the things for two. All pass: pair, ring, deep, coop play, hunt, world, today, features, shells, begin, paint. High 60.0 fps in chapters 1, 3, 6 and 7, Low 60.0 in 3, p99 16.8, longest 17. Weak laptop: title after 16.8 s, 60 fps in chapters 1 to 4 (Low, 640 px wide), longest dark 11 s (egg to beach).
  Not done: the lens pumps in and out between rocks on the reef; the big purple corals at the home reef look like crossed cards up close; the first 45 s of the first swim and the sand between the reefs are plain; the title screen is full; one shadow program in chapter 6 is still built during play (no frame lost here); a shark can still pass through the lens at a bite.
  Guesses: whether a shark is fun now or only fair, whether 0.72 a meal is the right pace for two, every new sound.
- **Step 4, reefs and fish** (`src/world/reef-places.js` the places and the planted rocks, `reef-fans.js`, `reef-fry.js` the clouds of small fish, `src/creatures/reef-life.js` who lives there and how). Five places that make you stop, one or more in every underwater chapter: sea fan slope (first swim, way home), coral garden (Growing Up, day at sea), an arch at (5, -256) with about 110 grunts and porkfish circling in it (Growing Up, way home, day at sea), a sponge wall far out (Gathering, Mate), the glowing garden at dusk (way home). Between them low planted rocks along her whole way. Reds are given back near her, as if by a lamp.
  Tarpon over the garden, snook in the grass, a goliath grouper at the arch, all on her route and close. Eight new fish: hogfish, blue angelfish, rock beauty, queen triggerfish, porkfish, spotfin butterflyfish, scrawled cowfish, spotted eagle ray. They root, pick, hide, clean, and come along for a moment. All in the field guide.
  High 60.0 fps in chapters 2, 3 and 6, Low 60.0 in chapter 3, p99 16.8, longest 17. Hide and seek, the race, coop play, hunt and world pass (the host stall check in `world` failed once with 0.64 against 0.6 and passed twice after). Pictures: `tools/shots/reefs.js`, sheets `tools/shots/sheet.py`.
  Weakest: the sponge wall from afar is a dark lump in the blue; on the way out she usually passes beside the arch, on the way home through it; the picture costs more triangles than the old reef in some views.
- **Step 7, monsters in the deep** (`src/creatures/deep.js` who comes when, one file each for the animals, `src/world/deepPlace.js` the place, `deepFind.js` the finds; all numbers at the top of `DEEP`). Where the shelf drops off (z -1050) there is now a brink, a wall, spires in front of a far glow and the bones of a whale. A string of light and one line invite her once a life, she need not go.
  A dive is a string of beats: signs (a shape before the glow, the lights going out, an eye), silence, a reveal, calm. Gulper eel, goblin shark, giant squid, a siphonophore 44 m long, and one legend seen only in parts, one dive in three and only far down. Ten seeds, ten different orders. Nothing touches her, going up ends it. At the bottom lies one of five finds, another in each life, for the chest; five new plates in the field guide. All made by code, nothing downloaded.
  For two both see the same beats and the same animals (`tools/deep-test.mjs`: 0.01 units apart). High and Low 60.0 fps over two minutes down there, p99 16.8, longest 17 on High and one frame of 33 on Low. See it: `?ch=3`, swim out past the kelp and down, or `node tools/shot.mjs` with `P.placeAt(10, -170, -1112)`.
  Weakest: the gulper eel is small on the screen, the spires are angular on Low, from above the brink is still plain blue. Guesses: how frightening it is, the pace, and every sound.
- **Step 6, the six pack ring, for two** (`src/play/sixpack.js`, the pull as plain numbers in `sixpack-pull.js`, all settings in `TUNE.ring`). In Growing Up, the Gathering or on the way home, after 40 to 90 s side by side, a ring drifts down and sits round one head (85% of lives, a second one for the other in 40%). She swims a little crooked, nothing hurts.
  The other one bites it (Space), both are turned face to face, and a circle closes on every beat: Space on the beat stretches it three times as much as beside it, the same beat for both most. It tears on a pull of the two together, both go over backward in bubbles. Alone never; never in a game, near a shark, in a net; the other one gone, or 70 m away for 40 s: it slips off by itself.
  A thousand rounds of robots (`tools/ring-sim.mjs`): both good 7 s, so so 10 s, poor 18 s, both mashing 16 s, one asleep 21 s. Two windows (`tools/ring-test.mjs`, `look small` for pictures of two young ones): all pass, 8.3 s, p99 16.8, longest frame 17 ms. See it at once: `?ring=0` or `?ring=1` for two (which seat gets it). A guess: whether it is still funny the fifth time, and the sounds, which nobody has heard.
- **Step 5, her shell, her way** (`src/ui/shelldesign.js` the screen, `src/paint/brush.js` the brush and the eleven patterns, `src/paint/shellArt.js` colors, finishes, what a daughter inherits; `SHELL_PAINT` in `turtleModel.js`). Title screen, row "Her shell":
  natural plus eleven painted patterns (all drawn by code, nothing downloaded), two of twelve colors, four finishes (natural, pearl, soft glow, gold seams), a grown view, drag to turn, "Surprise me" (R). Saved in the browser (`hatchling.shell`), `?shell=waves.4.10.pearl` for tests.
  The scutes and seams stay visible through the paint, and the band of the player color keeps a dark strip beside it. For two it goes along in the `wear` event and is painted in a worker, so nobody loses a frame when the other one joins.
  A daughter gets either her mother's pattern in one new color or her mother's colors in another pattern; the end card and the title say so. Pink and violet keep their color under a red sky (low alpha, as the shells). Under water paint is half as light, or it burned out.
  `tools/paint-test.mjs` (two windows): all pass, longest frame at the moment of joining 17 ms. High 60.0 fps in chapters 1 and 3, Low 60.0, p99 16.8, longest 17. Species portraits in the book stay natural on purpose.
- **Step 3, seashells.** Ten new kinds (`src/world/shells.js`, made in Blender by `tools/blender/shorekit.py`, one file of 1.4 MB): kitten's paw, rose petal tellin, shark eye, banded tulip, sunray venus, lace murex, alphabet cone, angel wing, horse conch, lion's paw. 74 to 90 a life in drifts along the tide line, one or two rare ones, laid out from the life's seed.
  Walking into one lifts it to the lens for a second with its name; it goes into the book, the chest (one of a kind a life) and the count on the end card. Pink things keep their color under a red sky by writing a low alpha (`exposure.js`). `tools/shells-test.mjs`: two windows, the same shells, each her own finds.
  Found on the way: for two, each window had drawn its own life seed (shells and shark teeth lay in different places). Now the first one out draws it (`RemotePlayer.out`), and if both press Begin at once the host's counts. And at sunset a wave against the sky could turn into a flat bright green slab (`water.js`: sky seen through the refraction is now the sea's own color).
- **Step 8, the tire marks.** Four causes, all real: the fine sand patch flattened toward its rim and lay over the coarser one in the same strip, so a band of whole sand crossed the ruts and went along with her (now it hands over at full height and stops where the other begins: `uRim`); the tread did not meet at the joint of each 1.6 m piece;
  the lugs were cut like steps, thinner than the ground's own points; and yesterday's marks had no mipmaps, so they shimmered at low angles. What yesterday left now has a map of its own, drawn once (`TrackMap.still`). With a fixed lens and the patch moved past, pixels that jump went from about 13,000 to 6,000, and what is left is the sea and the sun.
- **Step 2, how her life begins** (`chapters/beginning.js`, all numbers and words in its `TIMES` and `WEATHERS`): five hours and three weathers for the nest, the beach and the first swim. The default leaves the nest at 6:40 under the setting full moon and runs at 5 sky minutes a minute: the sun is up
  5.5 minutes later (one number in `TIMES.moon.run`). Whoever opened the room chooses (`shared.bg`). `?begin=sunset,storm` for tests. Once the siblings are gone (about a minute) nothing hunts her and she stays as long as she likes; two of them swim out together, the first one waits in the wash (E after 12 s decides for both). Test: `tools/begin-test.mjs`.
  Rain wets the sand and rings the water (`U.uRain`); lightning is one soft swell every 24 s of the shared clock, with a painted bolt far out (`florida.js`; before this the flash at sea was computed and then overwritten, nobody ever saw it).
  Found on the way: with the lens under 0.9 m, where a hatchling's always is, the reflection cube's bottom face went white hot and shells, houses and flippers glowed for seconds (`SkyCubeBaker.renderFace`, now taken from 6 m up). The LIVE game still has that. And the sky behind the dunes burnt out: a graduated filter (`uSoft`, `uDawn` in exposure.js).
- **Step 1, plastic and jellyfish** (`creatures/plastic.js`, `Food.layPlastic`): 24 pieces a life (68 before), one to a square of a loose grid, seeded, the same for both players; none is ever put near her and none comes back. A robot met 3 to 4 on its way
  through Growing Up, the way home adds 2 to 3. Printed bags with handles, bottle, crisp packet, cup, balloon; nothing pulses. The jellyfish she can eat are golden cannonballs and only those (`food.js`); every clear one only drifts by. First one met: one line. Jellyfish are 0.3 of a meal for all but the leatherback (1.0, and bigger meals).
  Plastic: first two free, then 2 hatchlings each, 10 at most (`plasticCost` in lineage.js). The end card adds up: 108 eggs, 44 in the first wave, minus what the plastic cost, is the number in the tile.
- **What two fresh testers ran into after group 3: fixed and deployed 2026-12-25 about 09:50.** One played alone, one in two windows, neither had seen the code (`.shots/hands-solo`, `.shots/hands-two`).
  - *White screens*: fish, bags and the net's ring at the lens burned out. A fish now comes apart like mist within 2.6 units of the lens, schools leave the lens a room of its own, silver is dim up close and at night (`sealife.js`, `fish.js`, `sweep-rubbish.js`, `sweep-skiff.js`). Worst share of white in 42 pictures swum through sardines: 8% before, 2% after.
  - *Trust me*: both rings lift, from 8 units instead of 3.6; a window opens in the bars over whoever is inside; letting go with nobody inside only puts the lid down (the strength used stays used, 8 s and the turn is over) and no longer hands over all the gold; whoever lets go sees it fall; the words say who does what and that it counts for both.
  - *Two in the open sea*: the other one's name and distance when far apart (`today/mate.js`), brighter after a chirp; the title says "Join Marina" and whether it is day or night there; two turtles slide apart instead of into one (open sea and Trust me only: the games judge a touch themselves, `bodies`).
  - *Big sweep*: "+1" for a last piece wrote over the word for a full haul, now it adds up; the triggerfish keeps further from the net (`shy`); a dash straight at the knot hits the knot again (it had not since the cut was widened: 0.5 knots and 6.7 cuts a round now).
  - *Everywhere*: S backs up once she hangs still (0.3 of her pace); marks for what is behind her sit at the side to turn to; the card at the end sits low and is not see-through, and comes 1 s later in the slower games (R or Enter brings it at once); pause lists E, T and 1 2 3 in two columns and fits a 640 pixel window; plainer words (how scared he is, the net moves here in 8, too late); postcards from as near as the finds allow; warm begins nearer to the bottle; an octopus hat is held where it can be seen, and his signs ask "tall? round? shiny?".
  - *Night swim*: moonlit ripples on the bed no longer show as bright stripes from above, and she can be seen through the surface. Rain has a sky of its own.
  - Checked: slab, teeth, octopus, whale, sweep, bottle (pair), cove, coop today and play, play-test slab pair: all pass. High 60.0 fps in chapter 3, the open sea, sweep and Trust me, p99 16.8 ms, longest 17. Pretended weak laptop: title 17.1 s, chapters 1 to 4 at 60 on Low, dark 9.6 s after the egg (with words), then under 1 s.
  - Not done from their lists: "north end" says little without a compass; she can still be hidden behind a ledge; the title has many buttons.
- **Group 3, the tooth beds of Venice: deployed 2026-12-25 about 07:55** (`src/play/games/teeth.js`, `src/play/teeth-*.js`, `TEETH` in tune.js, `tools/teeth-test.mjs`). Ribs of pale sand with dark gravel between them at (98, -218). One minute, the biggest tooth wins: hold E at a glint, a bigger one
  takes longer. For two: a dash into the other one swaps the two teeth, the last ten seconds are swaps only. At the end both lie on a diver's slate beside a traced hand. Eight kinds, by how often they really turn up there; the five new ones are finds for the chest and the cove (`given`: only from here).
  1000 rounds of robots: whoever dug up the biggest keeps it 52%, the lead changes in the last ten seconds 43%, five swaps a round, megalodon 6% (alone 4%), who never fights wins 18%. High 60.0 fps, p99 16.8, longest 17. Guesses: all of the feel; dashes that hit (90%) may be too easy; the lens
  comes to the side at every dig, up to 15 times a round, which may tire. A slow player beats a quick one 24%.
- **Group 3, four rare moments: deployed with it** (`src/today/magic*.js`, `tools/magic-test.mjs`). Glowing water 1 night in 8, falling stars 1 night in 15 and always 11 to 13 August and 13 to 15 December, a great manta 1 day visit in 20, a white whale 1 in 50 and surely by the 80th. Doubled after 12 visits with
  nothing. Never announced; afterwards the field guide has a row "Hardly ever" with a photo taken by itself. Look at one: `?ch=8&magic=glow|stars|manta|whale` with `&florida=...` (and `&night`). High 60.0 fps in all four, p99 16.8, longest 17. Found when merging: the whale passed under somebody who
  floated on top and the photo had no whale in it. Now the two by day come only to somebody who is under water, count only from under water, and an empty photo is taken again. A fallen star goes into the chest. Not judged by ear: the whale's call.
- **Group 3, "Trust me" (talents, without a menu for them): deployed 2026-12-25 about 06:50** (`src/play/games/slab.js`, `src/play/slab-hatch.js`, `SLAB` in tune.js, `tools/slab-test.mjs`). The iron hatch of the freighter lies on the sand at (-72, -205). One holds E and it stays up for 13 s, the other goes
  in for five heaps of coins (1 each) and one good thing at the back (3). What comes out counts for both. Letting go is allowed: whoever is under it sits behind bars and pushes (E, six times) while the gold flies out for whoever is quicker; with nobody under it the rest is the
  other one's. Four turns, by turns. It remembers how often each has ever let go and says so before you go in. Nobody let go: a rare find. Alone: a stone, a barrel, a sponge and a sea urchin hold it, none says how long. Six rounds of robots: 51 to 74 s; nobody let go 3 of 6
  (25 to 30 each), else close and low (11:13, 13:18, 23:24). High 60.0 fps, p99 16.8, longest 17. A guess: 13 s of strength, 6 pushes, whether two people let go too often. The T menu: games by number in rows of five, the bottle on B, the cove on C.
- **Group 3, real weather, hour and night swim: deployed 2026-12-25 about 05:35** (`src/today/florida.js`, worker route `/room/weather`, `tools/florida-test.mjs`, `tools/shots/florida.mjs`). The worker asks Open-Meteo (free for non-commercial use, no key, credit line on the
  title) for one fixed point off Casey Key, keeps the answer 20 minutes, waits 2 s at most, never knows where the players are. By day the real hour there; after dark the end of that afternoon, and a button "Night swim" under the real phase of the moon (the hour of the night when it
  stands best over the Gulf; no moon: ten in the evening under the stars). Rain when it rains there, thunder as one soft flash of the sky. A game is always in good light. Prints are stamped with date, degrees and sky. Life story untouched. Test it: `?florida=<ISO>,<code>,<cloud>,<F>` and `&night`.
  High: rain with thunder 60.0 fps, starlit night 60.0, chapter 1 60.0, p99 16.8 ms, longest 17. Found on the way: with no moon the white balance took all blue out of the picture (yellow stars); fixed in `skyfx.js`. Weak: heavy rain falls from a sky that still has blue holes in it.
- **What a fresh tester with two windows found in group 2, and what was done (deployed 2026-12-25 about 05:00).** Would play again: whale, octopus, crab, bottle yes; sweep and cove maybe. Fixed: the cove put them down before the gate and nothing said so (now inside
  it, E says "pick up the ..." beside a thing, the postcard is held up as a print and the other one gets one too); in the sweep anything that gets to the hoop, its rim or the net counts (`inNet`), cuts reach further (`reachCut` 1.15 to 1.6) and a dash that did nothing
  says why; the freighter's list no longer shows in a game; labels never lie on each other or on the key hints; the whale says what its points were for; whoever hid a bottle hears the burp and reads how the bet went; the card counts all games as well as this one; "opened the
  menu" is said to the other; nobody is pulled out of a round she is finishing alone unless the other asks twice. Not judged by the tester: speed, difficulty, sound.
- **Shark teeth: deployed 2026-12-25 about 04:10** (built by the Fable helper; `src/album/tooth.js`, `tools/shots/teeth.js`). Five kinds lofted from cross sections, serrations in the mesh, one shader for enamel, bourlette, porous root, cracks and mineral
  colors, no textures. On the beach, in the sea, in the field guide and in the small pictures. In the sea they rock with their face to her, clear of the sand, and are tinted against the blue of the water. High: chapters 1, 6 and 8 at 60.0 fps, p99 16.8 ms,
  longest 17 ms; chapter 1 on Low 60.0. Weak: megalodon serrations coarser than real ones; from hatchling height a tooth seen from behind is mostly root.
- **Group 2 complete with the cove: deployed 2026-12-25 about 04:05** (bottle, octopus and crab about 03:50 as version `cf08cf3a`). Checked by `tools/ship.sh`.
- **The animals: deployed 2026-12-25 about 02:55, version `aaee8238`, bundle `index-B4M5Osrz.js`, commit 0edf3bc.** The old whale, the big sweep and the finished schools went out before that as version `46cc269b`. Both checked by `tools/ship.sh`.
- **Christine's fixes, riptides, first schools: deployed 2026-12-25 about 02:10, version `8d9fec6e`, bundle `index-B3HlyGK9.js`, commit 8f0618d.** `/` and `/room/health` 200, private paths 404, live still `index-fZxJQt2t.js`.
- **Fun job, group 1 (four games for two): deployed 2026-12-24 about 22:15, version `30134c5b`, bundle `index-CfxGeLSS.js`.** `/` and
  `/room/health` 200, eight private paths 404, page and bundle identical to the local build, live game still on `index-fZxJQt2t.js`.
  A two-window race on the real staging server: all 11 checks passed (clocks 10 ms and 4 ms apart).
- **Final deploy of this work order: 2026-12-24 about 06:40, commit 6c6b127, bundle `index-CrOvk_7V.js`.** Verified by
  curl: `/` and `/room/health` 200; `/wrangler.jsonc`, `/wrangler.next.jsonc`, `/PROGRESS.md`, `/.ref/1.webp`,
  `/.wrangler/cache/wrangler-account.json`, `/src/main.js`, `/worker/index.js`, `/tools/coop-test.mjs` 404. The live
  game still serves `index-fZxJQt2t.js`; `origin/main` is still at 5f3f879.
  Two-window suite on staging (80 checks: features 15, play 6, hunt 9, world 24, today 26), run on the bundle
  before the last one (`index-4M-SG7y2.js`; the last change only stops drawing beach litter from far out at sea):
  79 passed on the full pass; the one miss was one sibling 1.16 units apart at one look of the beach run (limit 0.6),
  and the world part run again alone passed all 24 (largest gap 0.11). First visit on staging: 32.3 MB and 154
  requests to the title, 53.0 MB with the sea, no errors or warnings.
- Earlier deploy 2026-12-24, commit 3f28fee, bundle `index-BJ3yMmid.js`. Verified by curl: `/`, `/room/health` and
  `/assets/models/wreck.glb` 200; `/.wrangler/cache/wrangler-account.json`, `/wrangler.jsonc`, `/wrangler.next.jsonc`,
  `/worker/index.js`, `/.ref/1.webp`, `/PROGRESS.md`, `/src/main.js`, `/docs/after/...` 404.
- The live game https://hatchling.my-labs.workers.dev still serves its old bundle `index-fZxJQt2t.js` (checked after
  every staging deploy). `main` was never touched.
- On staging after the last deploy: all 28 two-window checks pass (`node tools/coop-test.mjs <staging>`: 13 features,
  6 full playthrough in two windows, 9 treasure hunt); first visit 32.3 MB and 159 requests to the title, 52.9 MB
  with the sea, no errors or warnings (`node tools/loadsize.mjs <staging>`).
- Local room server for tests: `npx wrangler dev -c wrangler.next.jsonc --port 8787` on a fresh build (stop it after).

## Phase 4b status: co-op slice (done, on staging)

How it works (`src/net/coop.js`, on top of `net.js`, `remotePlayer.js` and the `Room` Durable Object in `worker/index.js`):
- **Invitation.** "Play together" on the title makes an 8 character room code, puts it in the address bar and shows the
  link with a copy button. Whoever opens that link is in the same private room. No accounts. Two seats; a third visitor
  is told the room is full. "Live it again" on the results screen keeps the room.
- **Each player owns her own turtle** (15 Hz snapshots, drawn 110 ms in the past and interpolated). Name and species are
  sent again when the game begins, so a change on the title screen reaches the partner.
- **One chapter for the room.** The room stores `ch`. Whoever moves on takes the other along; a late joiner or a reload
  starts in the room's chapter (never backward). When one life ends, the other sees the ending too.
- **Rescue.** Grabbed by a crab or gull, or tangled in a net: her partner gets a toast, swims or crawls to her and taps
  Space. A grab lasts 2.4 times longer when a partner is in the room, so there is time to get there.
- **Hold flippers.** Both hold F while close in the water: 32 percent faster, with a bubble heart the first time.
- **Talk.** 1 chirp, 2 spin (a barrel roll), 3 a heart drawn in bubbles. These work alone too.
- Solo play runs the same code with the room switched off; the solo scripted playthrough still passes.

Test: `node tools/coop-test.mjs <base>` opens two real Chrome windows. 19 checks, all pass against
`npx wrangler dev -c wrangler.next.jsonc --port 8787` and against https://hatchling-next.my-labs.workers.dev
(2026-12-24): each sees the other as her species, side by side at the start, smooth remote motion (largest step per frame
0.04 units over 3 s), heart and spin cross over, crab rescue, net seen, chapter follow, flippers, reload into the same
seat and chapter, clean leave, then one window plays all eight chapters while the other is carried to the results
screen, zero page errors.

Not done in this slice (honest list): the world itself is not host-simulated yet, so crabs, gulls, boats, sharks and
siblings are each player's own (the two see different predators); sky type and clock are per player (seeded the same,
but not synced after a reload); no voice or text; the second window in the test follows rather than plays; touch
controls have no F or emote buttons.

## Phase 5 status: underwater (built and on staging, 2026-12-24)

The lead owned the light, the site and the gameplay; four agents each rebuilt one part of the content from the kits
(`tools/notes/phase5-brief.md` is the shared brief; their notes: `wreck-game.md`, `reef-game.md`, `drifters-game.md`,
`sealife-game.md` in `tools/notes/`).

**What is in**
- **Light and water** (lead): the water column replaces flat fog under the sea for every material (`fog_fragment`
  override in shared.js): each color fades at its own rate into haze that is bright toward the surface, dim toward
  the depths and glows around the refracted sun; a dome of the same haze behind everything; caustics without their
  rainbow; calmer zone colors.
- **The wreck site** (lead): a scour basin at the shelf edge and the trench that leads to it (`WRECK_SITE`, `TRENCH`,
  `siteMask`, `gloomAt` in terrain.js). The trench is dark blue (`atmos.gloom`, exposure held down), two lamps ride on
  the nearest glowing jellyfish.
- **The freighter** ([wreck], `src/world/wreck.js`): 65 units long, listing 9 degrees, solid (371 boxes; self-test:
  386 nav links clear, 1,993 random walks never in a solid, never through a plate at 12 units a second, sealed cabin
  holds), seven air pockets with level surfaces, 72 light shafts in one draw, motes, 311 growth instances, rusticles.
  27 draw calls and 320 k triangles on High.
- **The reef** ([reef], `src/world/reef.js`, `reefkit.js`): 35 limestone ledge formations with undercut scarps and a
  swim-through arch, 20 outcrops under the Sargassum Line, rock walls and overhangs for the trench, nine stony corals,
  sponges, sea fans, plumes and whips that sway and retract, about 45,000 seagrass tufts in meadows, bottom animals.
  27 draw calls and 206 k triangles at `reefFloor` (the old reef: 135 calls, 4.3 M). Its 440 rock spheres feed the
  collider grid, so turtle, camera, fish and food keep out of rock.
- **Drifters** ([drift], `jellies.js`, `kelp.js`, `food.js`): glass jellyfish with a real swimming stroke, 19 swarms, the
  river of 220 glowing animals in the trench; sargassum rafts that ride the swell and glow amber from below (the kelp
  is gone: there is none in the Gulf); food and plastic drawn from the kit.
- **Sea life** ([sealife], `sealife.js`, `fish.js`, `predators.js`, `dolphins.js`, `whale.js`): 2,465 schooling fish
  of 11 species with boid schools and species habits, barracuda, tarpon, goliath grouper, moray, stingrays, cownose
  rays, a manta, blacktip, bull, tiger, nurse and sixgill sharks, a dolphin pod with a calf, manatees in the grass,
  the Rice's whale (25 units). Residents move into the wreck's rooms by themselves.
- **Gameplay in and around the ship** (lead, `src/chapters/wreckHunt.js`):
  - The hunt begins when she comes within 52 units of the ship. Five of sixteen hiding places hold something,
    different every life (seeded; in co-op by the room). Alone she holds the chart (M) and the bosun's list; together
    the first seat holds the chart and the second the list. Each find rings a note; five finds make a tune; a choir of
    five jellyfish at the break sings it when touched in order (a wrong note only starts the tune again, after 75 s
    the next singer shows herself); the captain's door swings open; the ship's log on his desk ends it.
  - Air: inside the hull a breath lasts about 80 s, pockets refill it, under 38 percent a trail of lights leads to the
    nearest air or way out, at empty she comes to in the nearest pocket with a full breath (nobody drowns in the
    ship), and after 100 s with nothing found golden lights lead to the nearest thing. Every room has a route to air
    and to open water.
  - Jellyfish music: brushing a jellyfish in the trench rings its note on the same five-note scale (D E F sharp A B)
    and it flashes; in co-op the partner sees and hears it.
  - The Growing Up chapter's compass points to the trench and then the wreck until the hunt has begun; the ghost net
    keeps out of the trench and the wreck site; the camera stays out of the ship's plates and hides her body when a
    wall presses it against her.
- **Loading**: the sea (about 20 MB) loads behind the title and the first two chapters (`Game.loadSea`); each kit is
  optional (a failed kit is left out, the game goes on); a water chapter that arrives first waits with "Gathering the
  sea". First visit: 32.9 MB and 160 requests to the title, 53.0 MB with the sea (`node tools/loadsize.mjs`).

**Checked**
- Scripted solo hunt: 5 found, song, door open, done, zero errors. Air: drain 0.0127 per second, trail, rescue to a
  pocket, hint, routes from all 21 open rooms.
- Two-window hunt (`node tools/coop-test.mjs <base> hunt`): 9 checks pass on a local build (same hunt in both windows,
  chart and list split, finds shared, rejoin restores, notes shared, door opens for both, the log ends it for both).
- Full scripted playthrough on High after everything landed: `"state": "results"`, `"errs": []`.
- **All five species finish all eight chapters** (scripted playthrough on Low: loggerhead, green, leatherback,
  hawksbill, Kemp's ridley: `"state": "results"`, `"errs": []` each).

**Still fake or unfinished under the sea** (from the agents' notes and my own look)
- The hull is boxy (vertical sides, wedge bow); interiors are lit flat; sun pools are round; no meniscus on the air
  sheets. Turtle and fish inside the ship are lit as in open water; marine snow and stray jellyfish drift into rooms.
- Ledge silhouettes are smooth like clay; far pictures of the reef flatten barrel sponges at the handover; grass seen
  from straight above has gaps; nothing on the reef casts shadows; hard bottom under the Sargassum Line is dim.
- Moon jellies pop between two meshes at about 15 units; far weed mats are flat cards from below; nettles and comb
  jellies blur against open water (depth of field).
- Reef swims still have empty stretches of about ten seconds; fish in the wreck know walls, not cargo; lanternfish
  read as blue lights.
- Food placement ignores the wreck site and still hangs some sponges and crabs in mid water in the far zones.
- The basin floor is level while the ship lists: the wreck module banks sand against her starboard foot instead.
- The hunt's things are simple brass shapes; the chart is a plain cutaway.
- Not yet judged by a fresh judge against real underwater footage.

## Photo mode (done)

P stops the world and frees the camera (`src/ui/photo.js`): mouse look, W A S D and Q E to move (Shift faster), scroll
to zoom, [ and ] for exposure in quarter stops, comma and period to move the time of day (alone only; the story's
time comes back on leaving), H hides the bar, Enter saves the frame as a PNG without the interface. Esc or P leaves.
Checked by script (enter, move, exposure, exit) with zero errors; the PNG download itself was not exercised headless.

## Lineage: choices that carry into the next life (done)

`src/lineage.js`, saved in this browser only (`hatchling.lineage`). Three things a mother decides shape her
daughter's first hour:
- **Her mate** (chapter VI): two males present themselves, A the swift young one, D the big old one (picks itself
  after 11 s). Daughters are 7 percent faster, or 40 percent harder for a crab or gull to hold.
- **Her nest** (chapter VIII): two shimmering sites, by the dunes (z 58) or on the open beach (z 46). The next life
  hatches from that nest: a long crawl with the whole clutch of 44, or a short dash with 30 (the tide takes some).
- **Her diet**: each piece of plastic she swallowed costs 3 eggs (down to 16).
The title shows whose daughter she is ("Daughter of Pearl · generation 2 · a nest by the dunes · swift like her
father") with a "New line" button; another species starts a new line. The results screen says what she hands on and
the button becomes "Begin her daughter's life". `?fresh` ignores a saved line, `?site=beach` forces the nest.
Verified: full scripted playthrough saves the line; a life started with `?site=beach` hatches at z 46.

## Phase 2 status: sky, sunrise, sunset (integrated; judge gate not yet passed)

Built on the live takram sky (see the commit "Phase 2: takram atmosphere..."). Added in this phase:
- Look: a hue-preserving film curve replaces ACES/AgX (`FilmEffect` in post.js); camera white balance from the
  measured light (`SkyFX.wb`, mild); a per-pixel magenta correction and a golden-hour blue cut in the exposure pass
  (the three-wavelength sky model runs short of green: rose where a real low sun is gold, violet where real shade is
  blue); sky-priority exposure and a sky-following meter at low sun; clean blue hour grade; desaturated moonlit night.
- Light: the land's skyline (dune crest and houses, a 512 texel height strip built in beach.js) shadows the key light
  in every patched material and on the water (`horizonShadow` in skyfx.js, CPU twin `skylineLit`): at sunrise the
  beach lies in the houses' shadow and beams come through the gaps; at moonrise the same. Sand bounce light only from
  lit sand. Twilight and night fill from the measured sky light (the baked cube runs dark).
- Sky types: added `veil` (high cloud only, open horizon) for dawn and dusk pools. Cloud step size finer on High.
  Blue noise slides per frame. Haze thinned so the sun reaches the horizon as a disc. Bloom eases off at low sun and
  at night so sun and moon stay discs. A few stars under the full moon.
- Sea: body color takes the color of its light and nearly vanishes at low sun (the surface is then a mirror of the
  sky); foam stays near white under colored light; foam rafts, fine froth near the lens; far sea melts into haze;
  refraction eases to nothing at the screen edge (a fold there was smearing sand in a band); crest glow only on
  crests and only where the sun reaches; cloud and skyline shadow on glitter.
- The green flash: `SkyFX.updateFlash`, on for about 3 in 10 clear-horizon evenings (`game.setSky('dusk')`), with a toast.
- Boats: the modeled Gulf shrimp trawler replaces the box hulls (`Boats.loadModels`), nets stowed.
- README and chapter cards rewritten for the sunrise and sunset story.

Judge rounds (capture: `tools/shots/judge-sky.js`, one fresh page per set: sunrise, sunset, night). Ours against
the reference game's four daytime beach frames, with four real sunrise, dusk and sunset photos as the standard:
- Sunrise: lost 68, lost 78, lost 62, WON 65, lost 60, lost 70, then round 7 WON (ours 41, reference 34), round 8
  lost (30 against 41).
- Sunset: WON 58, WON 66, lost 70, lost 65, WON 68, lost 60, then round 7 lost (35 against 44), round 8 lost
  (34 against 40).
- Round 9: sunrise lost (32 against 41), sunset lost (37 against 48).
- **Nine rounds each. The gate (three wins in a row) is not passed for either and can no longer be reached inside the
  ten round limit, so by the brief's rule this is logged as stuck and the work moved on.** (The judge's wording was
  rewritten for rounds 7 to 9, so those scores run lower for every set; real photos score 94 to 96.) Ours and the
  reference game trade places within about ten points: ours wins on light, sand, depth of field and mood, and loses
  on the things listed below.
- Changes for rounds 7 and 8: foam gathers in rafts with open water between and is packed froth up close (no polka
  dots), the moon's disc is scaled by exposure so it stays small and sharp, deep night is darker, softer and keeps
  the sand's warmth, porch lights are off in nesting season, the skyline shadow has a ragged tree line and a soft
  edge, houses stand at different depths among sea grape and palm with empty lots, the adult shell is lower, matte,
  algae-filmed and takes sand when dry, hatchling scale seams quieter, the water's reflection tracer finds a
  hatchling (the grainy smudge under her is gone), the pale ghost beyond things standing in the water is gone.
- After round 9: houses' beach-facing walls go into shade when the sun or moon is low behind them (they read as
  front-lit cut-outs against a sunrise); the patch of water beyond a thing standing in it reads as its shade, not
  a pale ghost; old foam never closes into a solid sheet; the grade and the meter cut when the lens crosses the sea
  surface.
- **Round 10 (after the turtle resculpt, the darker night, the driftwood and shell changes): sunrise lost (ours 30,
  reference 42), sunset lost (ours 36, reference 40; the judge called it within noise and said ours would lead at
  about 43 without the night frame). Ten rounds each: the limit. Logged as stuck, no more gate rounds.** Named in
  ours this time: the turtle now as a smooth plastic dome with tidy regular scutes and no visible head from behind
  (no longer a cone or a cutout), night sand still blue-white like snow with a hard shadow wedge and a tiny hard
  moon, blotchy low-resolution clouds with stepping, the driftwood as an inflated tube with a stretched stripe
  texture, oversized repeated orange scallops on tiled gravel with a hard edge, foam as flat hard-edged patches on
  a ripple-free mirror with a ruler-straight shoreline, a razor horizon with a dark outline, a hard little sun disc
  dimmer than its own reflection, a row of red dots on the sea horizon, houses and palms as smeared cut-outs. Named
  as better than the reference: light and atmosphere (the sea strip, long shadows and tracks, the glow).
- Round 8 and 9 judges still named: the turtle models (hatchling reads as a dark cutout with wire-like scale lines, the
  adult as a faceted shell with paper-thin flippers), cloud resolution and banding, driftwood texture, shells too
  large and evenly scattered, a ruled line between dark and pale sand, the swash band's ripple moire at sunset, the
  sun's reflection in separate blobs, a thin dark line on the horizon.
The gate (three wins in a row) is not passed for either. What the judges keep naming in ours:
clouds (soft blobs of one color, stair-stepped edges, a dither grain), the sun never a clean warm disc inside a warm
glow, the moon a fuzzy ball, foam (flat, too regular), the far sea from the beach (a strip with no wave shapes),
houses read as an evenly spaced toy row, night reads as tinted day, the hatchling too black or too glossy.
What they keep praising: sand, the low macro camera, scale, the lighting logic at low sun (long shadows, silhouettes,
wet sand mirror), the look-back frame from the first waves, the moonlit silhouettes.

## Sky clock (done, ahead of phase 2)

- `src/world/ephemeris.js`: astronomy-engine sun and moon for Casey Key; `MOMENT` table; `SkyClock` (`set`, `runTo`, `progress`, `hold`).
  Hatching is 2026-08-28 (full moon setting over the Gulf before a 07:07 sunrise behind the dunes); nesting is 2026-06-30
  (sunset 20:28 over the Gulf, full moon rises 21:22 behind the dunes). The two dates are two lunations apart, so the
  finale ("sixty nights later") is the hatching morning again.
- `Atmosphere.update(..., sky)` takes real sun/moon directions; `game.setTime / runTime / timeProgress`; `game.setDay` remains as a debug override.
- Chapters are scheduled on the clock (see MOMENT uses in the chapter files). Phase 2 replaces only the sky renderer and light units.

## Phase 1 status (beach at hatchling height)

Integrated since the last entry:
- New turtle (`src/player/turtleModel.js`, `turtleCrowd.js`): sculpted parts + baked normal/mask maps, species color in
  the shader, eyes in the sculpted sockets (`EYE` table), keel knobs displaced on young shells, fleshy hatchling flippers
  (`rig.ff.thick`), raised head and waddle on land, belly on the sand, charcoal matte dry look with sand dusting, gloss
  only when wet. All five species checked as hatchlings.
- Debris mix (`debris.js` SCATTER): shell hash chips (procedural, thousands), coquinas, few stones, few big shells,
  chalky shell tint, clean swash zone. Landmarks: mostly driftwood, a few half-buried stones. Seaweed toned to dry brown.
- Foam: bubble-scale detail near the lens, distance-safe lace (no solid white sheet far away), thin foam is translucent.
- Macro lens on land: depth of field scales with turtle size (main.js: `bokehScale`, focus range); softer vignette.
- Crab and gull materials join the shared lighting (`dress()` in beachLife.js); crab is sand colored.
- Backdrop kit in `beach.js` `loadBackdrop(tier)`: 13 modeled houses on pilings, palms, sea grape, palmetto, 1100 dune
  grass clumps, a dune walkover. From hatchling height on the upper beach the dune hides the houses (true to life);
  they show from the lower beach and from the water.
- Bug fixed: one-frame black flashes. A 0/0 in the caustics map made NaN texels; the terrain sampled them, focus blur
  and bloom smeared them over the frame. Fixed at the source (caustics.js) and scrubbed in the exposure pass, which every
  frame passes through before the blurs. 937 frames walked with no dark frame after the fix.

Judge rounds (fresh image-only subagent each time; ours vs 4 beach frames of the reference game vs 4 real photos).
Capture script: `tools/shots/judge-beach.js`. Sets are copied to the scratchpad with neutral names.
- Round 1 (morning light): reference won, 78. Ours: chocolate dome turtles, broken waterline foam, rod flippers,
  marshmallow pebbles, cotton clouds, no depth of field.
- Round 2 (morning light, after turtle/debris/foam/focus work): reference won, 62. Ours: hero turtle read as a "sun hat"
  from straight behind, white bar sea, same-looking clouds, toy props, airbrushed sand.
- Round 3 (late afternoon light, sun over the Gulf; camera a little higher; sand coat thinned; grain sharpened): OURS, 65.
- Round 4 (sand bounce light, AgX tone curve, dry matte turtles): OURS, 85.
- Round 5 (planed foreshore, wet sand sheen, raft foam, seated debris): OURS, 85. Three in a row: gate passed.

What the judges still called fake in ours (carry into later polish; the sky and sea items belong to phase 2):
- Hero turtle from straight behind: head reads as a plain dome, shell rim as a hat brim; front flippers are stiff blades
  (no elbow in the model); sand dusting can read as peeling paint; siblings in a line share one pose.
- Ground contact: no pushed-up sand or drag trail behind her at the lens, body rides a little high.
- Sky and sea: cumulus puffs all one size in one row, lilac cast near the horizon, the sea from up the beach is a
  thin mushy band, sun glint burns out as a blob.
- Props: sand too smooth up close (grains should be chunkier), coquina shells look like plastic petals, seaweed stands
  up like twigs, driftwood is the sand's color, crab is pale and its legs have no joints.
- Hatching chapter (first person) is not yet art-directed for the new turtle: brown featureless stretch in the chamber,
  siblings too large at the breach. Phase 3.

Not yet done from the phase 1 list: gull and crab behavior check in a real run (phase 3 tuning), moving-frame judge.

## Numbers

**Frame times, 1440 x 900, 2026-12-24** (headless Chrome on ANGLE Metal, M5 Max; `bench.benchAll`, wall time per frame
over 40 frames with one GPU sync at the end, which is an upper bound on GPU time; the timer query reads two to three
times higher on this driver and is given in brackets where it matters). Targets: High 10, Medium 6, Low 3 ms.

**Measured again at the end of the work order (2026-12-24 06:35, nothing else running), wall ms per frame:**

| spot | High | Medium | Low |
| --- | --- | --- | --- |
| beach, morning (`morningBeach`) | 7.4 | 5.1 | 2.9 |
| beach, sunset (`sunsetWest`) | 8.9 | 5.2 | 2.5 |
| reef from above the bed (`reefBelow`) | 3.5 | 2.6 | 2.0 |
| the trench | 4.7 | 4.0 | 2.9 |
| the wreck's deck | 4.5 | 3.8 | 3.0 |
| open sea at the surface (`openSea`) | 4.9 | 4.1 | 3.0 (2.95 to 3.04 between runs: on the line) |
| sea at sunset | 7.3 | 4.9 | 2.5 |

High is about a millisecond slower on the beach than the earlier table: the live clouds now march every frame at
three quarters resolution (no stipple in motion), and the shadow map is kept fresh at a grazing sun. All inside
10 / 6 / 3 except Low at the open sea, which sits on 3.0. The open sea spot now looks from above the surface (she
floats with her shell out), so it is not the same view as the earlier "open Gulf under water" row.

Earlier table (before the turtle resculpt and tonight's changes):

| spot | High | Medium | Low |
| --- | --- | --- | --- |
| beach, morning (`morningBeach`) | 6.5 (timer 20) | 4.8 (13) | 2.6 (4.8) |
| beach, sunset (`sunsetWest`) | 7.5 (22) | 5.1 (15) | 2.7 (5.9) |
| shallows over grass | 4.5 | 4.4 | 2.7 |
| reef ledges (`reefFloor`) | 4.7 | 4.3 | 2.7 |
| the trench | 4.4 | 4.4 | 3.0 |
| the wreck from outside | 4.5 | 4.4 | 3.1 |
| inside the forward hold | 3.8 | 4.0 | 2.4 |
| open Gulf under water | 2.8 | 3.2 | 1.7 |
| sea at sunset | 6.1 | 4.8 | 2.6 |

High and Medium are inside their targets by wall time everywhere measured. Low is at 3.0 to 3.1 at the wreck and the
trench, inside elsewhere. By the timer query alone High would be over (20 ms on the beach): I trust the wall time
(150 frames a second of real throughput), but it was not confirmed on a second machine. Medium and Low numbers for
the sea were taken before the last two cuts (beach hidden from under the sea) except Low, which is after.
Triangles per frame on High: beach 5.9 M, reef 1.8 M (was 4.8 M), wreck 2.0 M, open water 1.4 M.

First visit (`node tools/loadsize.mjs`, local build): 32.9 MB and 160 requests to the title, 53.0 MB and 251 requests
once the sea has arrived. Largest file 3.3 MB (`beach_props.glb`).

Beach triangles on High at `morningBeach` after the 2026-12-24 cuts: 8.49 M to 5.3 M per frame (main pass with its
shadow pass 6.28 M to about 4.7 M): dune sea oats and scanned shells thinned with the meshopt simplifier
(`src/core/simplify.js`), shells and heads of absent species no longer drawn, backdrop plants and houses out of the
shadow map (the skyline strip shades the beach), eggs drawn only when in use, backdrop plants at 42 percent of their
triangles. Still to cut: old fish schools draw 215 k on land (the sea life rewrite culls them), terrain patch 410 k
twice. Frame times per tier need measuring again once phase 5 is in.

Beach (bench spot `morningBeach`, 1440 x 900, headless Chrome on ANGLE Metal, M5 Max, other GPU jobs running), after
the phase 1 work. Wall time per frame with one sync at the end (an upper bound on GPU time); the timer query reads high.
- High: 9.1 ms wall (timer 19.7), 303 draw calls, 8.1 M triangles
- Medium: 4.9 ms wall (timer 11.0), 6.2 M triangles
- Low: 3.1 ms wall (timer 4.3), 4.0 M triangles
Targets are 10 / 6 / 3 ms. High and Low are at the edge: triangle count is the first thing to cut in phase 7.
First load on staging (chapter 1, High): 74 requests, 33.7 MB transferred (budget 40 MB). Largest file 3.4 MB.


## Known problems

- (Fixed 2026-12-24) Surfacing wash. For about a second after the lens broke the sea surface everything above water
  was washed pale. Cause: the underwater light field and the sky are cubes of different sizes, and both were
  prefiltered into one shared target, so the first sky environment after a dive came out several times too bright
  until its next refresh 0.9 s later. Each now has its own target (`skycube.js`). The band of vertical streaks along
  the bottom while the lens rides in the surface was refraction lookups clamped at the frame edge: rays that would
  land off screen are now shortened instead (`water.js`). The exposure and grade also cut at the crossing. Checked
  five frames after surfacing against the settled frame: the same. A faint dark streak texture can still be seen
  at the very bottom edge in that position.
- **Motion is the weakest thing now** (two moving-frame judge rounds, see the work order status): clips scored 15 to
  62 out of 100. Land flippers are flat blades that do not drive the body, the adult rides a little above the sand
  with no drag track, foam dissolves in place and the breaker line does not travel, the gull and the big fish hold
  one pose, the camera is steadier than a held one.
- The turtle models were resculpted (2026-12-24) and are better in every side-by-side, but the round 10 judges still
  call her a smooth plastic dome with tidy regular scutes: she needs irregular scutes, growth rings and scuffs, and
  a head that shows from behind.
- Clouds are soft and blotchy at low sun (the stipple in motion is gone). The two remaining driftwood pieces still
  carry a striped, hole-dotted grain. The foam sheet in the swash is a flat grey mat. One pixel row at the horizon is
  slightly bright. The see-through shallows end at a soft line.
- The sunrise and sunset judge gate was not passed: ten rounds each, logged as stuck (round 10: sunrise 30 against
  the reference's 42, sunset 36 against 40).

- Triangle count on High at the beach is far too high (11.75 M measured before the chips and backdrop went in): phase 7.
- `public/assets` is about 55 MB in total; first-load budget (40 MB) needs the underwater kits and unused species
  textures deferred (turtle textures alone are 15 MB, only the chosen species loads at start).
- Title screen on Medium at night: the clouds are noisy and blocky behind the wordmark (first impression). Check High and pick a calmer sky for the title.
- Crab legs have no visible joints up close (model); gulls far away smear under the focus blur.
- Dusk and blue hour are still too purple.
- Boats kit (`boats.glb`) is not placed yet: the ocean chapters still use the old box boats.

**29 December, after the first staging build (3afcc1e):**
- The page asks for its letters (Fontshare) only once it has loaded. While their server was silent for some minutes the whole game stayed a blank page.
- On the calm beach nobody takes a hatchling whose player has had her hands off the keys for twelve seconds (`beachTraffic.js`), as before the beach was calm.
- Compass: turning round for a meal costs so many units on top (`TUNE.way.round`), except out in the open Gulf (`TUNE.way.wide`). The meal she is led to is not laid out anew in the moment she eats it (`food.js`, `ensureNear`).
- `pair-test`: a tap lasts the whole frame, as in the game.
- Known: `way-test`, open Gulf, misses its limit of z -850 by one or two units about once in ten runs.
