# Today, the reef garden, the followers ([today], 2026-12-24)

Phase 6, parts 1 to 3: ten minute missions for two, a reef garden the room keeps, hatchlings that tag along.
Everything is in `src/today/`, plus small marked hooks. Nothing is committed.

## Files

| File | What |
|---|---|
| `src/today/day.js` | the date, which three missions it holds, the words, names and note colors. Plain functions of the date |
| `src/today/today.js` | `game.today`: the card on the title, the checklist, stamps, the end of the day, going out and coming back, the room's side of it |
| `src/today/outing.js` | the outing itself, a chapter at index 8 (`TODAY`) that is not one of a life |
| `src/today/missions.js` | the six missions: their things in the world, their state, how two windows' states merge |
| `src/today/garden.js` | `game.garden`: the site, plots, planting, growth by real days, relics, resident fish, solo and room storage |
| `src/today/relics.js` | lantern, bell, anchor fluke, bottle, compass, cup, made in code (the daily find and the garden's relics) |
| `src/today/followers.js` | `game.followers`: the hatchlings and the freed ridley's company |
| `src/today/tags.js` | small labels that hang over things in the world |
| `tools/shots/today.js` | the scripted solo run (two days, all six missions, planting, back to the beach, a fresh page on the same storage) |
| `tools/shots/today-garden.js` | the garden at several ages and with five relics, for looking at |
| `tools/shots/today-bench.js` | frame times in the outing, with Today's things in the world and with them taken out |
| `tools/shots/today-then-life.js` | an outing, back to the beach, then a whole life in the same page |
| `tools/shots/today-look.js` | a first look at an outing (`/?ch=8`) |
| `tools/coop-test.mjs` | part `today` (26 checks) |

Hooks, each marked `[today]`:

- `src/main.js`: three imports, `CHAPTERS[TODAY] = Outing`, `new Today(this)` (in a try), `today.bindUI()`, `today.onEat(it, match)` in
  `handleEat`, `today.update(dt)` in `update`, `TODAY` added to the chapters dolphins visit, and `ch !== TODAY` on the line that
  counts lives (an outing is not counted as a life).
- `src/chapters/wreckHunt.js`: import of `TODAY`; the hunt and the ship's air rules also run in chapter 8; `today.onNote(note, id)`
  where a trench jellyfish rings under her; `garden.onHunt(seed)` when the ship's log is found.
- `src/ui/photo.js`: one line in `save()`: `today.onPhoto(camera)`.
- `src/world/reef.js`: one line: `reef.kit = kit` (the garden draws its plants with the reef's own geometry and materials). This file
  was not on my list: it is the smallest way to the kit, and a second copy of the kit would have cost a second load.
- `src/ui/style.css`: one block at the end, `[today]` to `[/today]`.
- `index.html` and `src/ui/ui.js` are untouched: the card, the checklist, the end card, the pause buttons and "Back to our reef"
  are built in code and put where they belong (`.title-left`, `#hud`, `.pause-box`, beside `#togetherBtn`).

## Part 1. Today

- **The day.** `dayKey()` is her own calendar day. `missionsFor(day)` deals the six missions over each pair of days (an even day number
  and the odd one after it): no mission twice in a pair, all six within it. 23 and 24 December 2026 are such a pair
  (portrait, find, breakfast / ridley, run, tune). `?today=YYYY-MM-DD` forces the day (tests).
- **In a room** the host's day is the room's (`shared.tdD`, published by the host while she is on the title screen). A guest whose
  calendar says otherwise sees the host's day and missions.
- **Going out.** The button calls `today.start()`. If the sea is still loading the button reads "Gathering the sea" and she goes
  when it is in (`Game.goto`'s own gate is still behind it, for `?ch=8`). The outing is `game.startGame(8, 1)`: `Outing.enter` makes
  her a grown turtle of her species at the surface over the first ledge, late morning to early afternoon by the date, no growth
  gates, sharks never hunt (`sys.sharks` off), health is held above a third, breath outside the ship never runs out, bounds stop
  short of the escarpment. The life's `stats` are copied on the way in and put back on the way out; `hatchling.lives`, lineage and
  results are never touched; the hunt is reset on the way in and out so a life begun later starts its own.
- **Both go.** The starter sends `td {k:'go', d}`. A partner on the title screen starts too; a partner in a chapter of a life gets a
  toast and a "Join <name> at today's sea" button on the pause panel (she is not pulled out of her life). `td {k:'in'|'out'|'ask'}`
  keep each window knowing whether the other is out there (`today.partnerIn`, and so `today.pair`). Someone who arrives later is put
  at her partner's side. `Coop.onGoto` does not write chapter 8 to `shared.ch`, and `Coop.follow` ignores a life's chapters while
  she is out.
- **Back.** Esc pauses (the pause panel has "Back to the beach" while she is out); the end card has the same button.
  `today.leave()` goes back to the title without a reload: the chapter exits, state `title`, `setupTitle()`.
- **Missions** (`missions.js`). Each has `line()`, `readout()`, `target(P)` for the compass, `hint()`, `begin/end/update`, a small
  `state`, `merge(theirs)` and `check()`.
  - *find*: a thing from `FINDS` at a `wreck.treasure` spot inside the ship (by the date). Pale lights lead to it whenever she is in
    or close under the ship (`wreck.pathTo`). The whole treasure hunt also runs out here, as it does in chapter IV.
  - *tune*: four notes by the date. Five animals of the river for each note are the singers (halo and sparks in the note's color; the
    ones that come next send a thread of sparks up the water). Only singers count: the right one carries the tune on, a wrong one
    starts it over (not within 1.6 s of a right one, and not the same voice again). The river still rings as before.
  - *run*: six rings by the date, over the reef's formations, the arch's hole on some days. Together a ring counts when both have
    swum it, however far apart in time (`a`, `b` and `dn` bit masks); alone, or once her partner has gone, her own swim counts.
  - *ridley*: a crowd turtle in a `GhostNet` at one of five places along z -420 to -432, three ropes down to stones. Hold E within
    reach of a rope's middle for 2.1 s. Freed, the followers take her into their line for 170 s (a loop first), then she leaves.
  - *portrait*: the animal of the day from `SUBJECTS` (the first on the day's list that this sea holds; all seven were found on Low
    and on High). `framed(camera)` is true when one is inside the frame and its size over the picture's height passes the
    animal's `fill`. In photo mode a line over the keys says how close she is to that. The compass points at the nearest one.
  - *breakfast*: five to seven helpings of what is full diet for her species (both turtles' count).
- **Checklist and compass.** Top right, inside `#hud`. Tab moves the compass to the next thing still open (and to the garden when
  there are cuttings). The objective line (top left) is the followed mission's `line()`.
- **Hints.** 90 s with no change to any mission: a toast names the nearest open one, the compass turns to it, nine motes point the way.
- **Stamps.** `today.stamp(m)`: written to `hatchling.today`, one cutting asked of the garden (`st:<day>:<id>`, once), the chime and
  the banner (held back until the camera is put away). Three stamps: the end card after 3.4 s, the world paused behind it.
  A mission already stamped that day stays stamped (its things are not set out again): a finished day is a free swim.

## Part 2. The garden

- **Site.** `Garden.findSite` takes (-12, -200) if the reef's formations and solids stand 12 or more clear of it (they do with the
  world seed as it is: 16 and 20), else the best place within 60. A ring of pale stones at 10.5, sixteen plots (six at 4.5, ten at
  7.7), five relic places at 1.9. Built once the sea is in; stones within 150 of the lens, plants within 82 (they shrink away
  from 53 to 66), relics within 55.
- **Plants.** One `InstancedMesh` per kind of cutting (14 kinds in `CUTTINGS`), sharing the reef kit's geometry and materials with an
  `aInst` of their own. Growth: `smoothstep(0, 7 days)` of real time since planting. Scale 0.2 to 1, tint 0.72 to 1.16, soft things
  dull then full color, christmas tree worms on brain, star and maze corals past 0.55, orange crust at a sponge's foot past 0.6.
  Three plots four days old bring sergeant majors (up to 14), eight bring a pair of queen angelfish (`fish.addSchool`).
- **Cuttings.** One per stamp, two per finished hunt (with a relic, up to five: lantern, bell, fluke, bottle, compass).
- **Planting.** E beside an empty plot. The kind is the one the garden has least of, by the garden's seed.
- **Solo**: `hatchling.garden` (plots, relics, cut, earned, ids, seed). **Room**: the Durable Object keeps it under the storage key
  `garden`, separate from `room`, so nothing else about the room can lose it. Solo and room gardens are separate. Cuttings earned
  while the connection is down are said again when it is back (each id counts once).

## Part 3. Followers

Two alone, three for a pair, one more when the garden has seen seven stamps. Agents of the turtle crowd (hatchling proportions,
size about 0.46). Names: the first four of `NAMES` shuffled by the garden's seed (the room's seed in a room). Looks: shell and head
of one parent's species, colors of both mixed (`speciesColors` at 0.42, four ratios); alone, her own species with lighter, darker,
warmer and cooler individuals. Motion: each follows the one ahead on the line between them; a hurry (up to 1.9 times her top speed)
when more than 13 behind; put back behind her when more than 75 away; floating with her at the surface; tucked under her within 24
of any shark; one or two wander to a planted plot or a jellyfish within 9 when she idles; waiting where she was last in open
water while she is in the ship (`wreck.roomAt(pos, 1.1)`). A name shows within 6.5 of the lens.

## Room protocol added

- Client to room: `{t:'g', op:'earn', id, n, stamp, relic, by}`, `{t:'g', op:'plant', i, k, s, by, sp}`, `{t:'g', op:'get'}`.
- Room to clients: `{t:'g', g: garden, ev?: {op:'earn'|'plant'|'taken', from, i?, id?, relic?}}`. A change goes to everyone, the sender
  included; a refused plant (`taken`) and a repeated `earn` only to the asker. `welcome` carries `garden`.
- Shared keys (ordinary `shared` patches): `tdD` the room's day; `td0`, `td1`, `td2` the day's three missions,
  `{d, id, x, ...}` (`x` 1 = stamped). Every window merges what arrives and says its own again if it knows more.
- Events (ordinary `ev`): `td` with `{k:'go', d}`, `{k:'in', d}`, `{k:'out'}`, `{k:'ask'}`.
- World rounds (`w`): `fo: [seat they follow, n, x, y, z, ...]` in hundredths, each round while the leader is in chapter 8.
  Chapter 8 also sends sharks, whale, boats and dolphins like the other sea chapters.
- `localStorage`: `hatchling.today` `{v, total, days: {day: {done: [ids], st: {id: state}}}}` (40 days kept),
  `hatchling.garden`, `hatchling.room` (the last room code: "Back to our reef" beside "Play together").

## Tests and numbers (2026-12-24, this machine)

- `node tools/shot.mjs --url "/?today=2026-12-23&then=2026-12-24&q=high" --run tools/shots/today.js --out .shots/today`:
  both days entered from the card, all six missions finished, six stamps, six cuttings planted, back to the beach twice,
  the fresh page shows both days stamped and six plots. No page errors.
- `node tools/coop-test.mjs http://localhost:8787 today`: 26 of 26. The whole file: 78 of 78 (features 13, play 6, hunt 9, world 24,
  today 26). The file as committed has 52 checks before this part, not 53.
- `node tools/shot.mjs --url "/?ch=0&q=high" --run tools/shots/play.js`: `"state": "results"`, `"errs": []`.
- The room server here: the installed wrangler (4.129) does not know the config's compatibility date, so it was run as
  `npx wrangler dev -c wrangler.next.jsonc --port 8787 --compatibility-date=2026-09-10` (the file is unchanged).
- Frame times, 1440 x 900, wall time per frame (`tools/shots/today-bench.js`, best of three runs of 60 frames, a full garden of
  sixteen plots and five relics planted for the measurement):

  | view | High | Medium | Low |
  | --- | --- | --- | --- |
  | at the surface where the outing starts | 5.9 | 4.1 | 2.5 |
  | over the garden | 3.9 | 3.2 | 2.4 |
  | at a ring of the reef run | 3.8 | 3.1 | 2.5 |
  | at the ridley's net | 3.4 | 2.7 | 1.8 |
  | in the trench, singers sparkling | 4.2 | 3.4 | 2.2 |

  Targets are 10, 6 and 3. With Today's things taken out of the same page afterward the same views read 0.0 to 0.4 ms lower
  (about 0.2 over the full garden). Part of that is the order of the runs: taking the garden, the missions and the followers
  out one at a time at the surface on Low gave 2.44, 2.43, 2.49 and 2.43 ms.
  `today.updateOuting` plus `today.update` cost 0.004 to 0.006 ms a frame.

## Weak, missing, unverified

- Nobody has played it with hands, and no sound was ever played. Pointer lock paths (Esc to the pause panel, the end card letting
  the pointer go and taking it back, "Click to take control" after Esc on the end card) were only run without a lock.
- The pair test ran on one machine against a local room server. Not run on staging; nothing here has been deployed.
- The tune's singers are told apart by color, and cyan and mint halos are close to the jellyfish's own glow. The thread of sparks
  and the compass ("The next note") carry it. Brushing a wrong singer on the way to the right one starts the tune over: with 25
  singers in the river that will happen now and then. Not tried by a person: it may want fewer singers or a kinder rule.
- A ring of the reef run is a plain soft hoop of light. It reads, it is not beautiful. Passing it is a matter of coming within its
  radius, from any side.
- The portrait's test is a point and a size, not the animal's outline: a fish half behind a rock still counts.
- The daily find hangs and turns in the water like the hunt's own things, and the hunt's list comes up beside the day's
  checklist when she nears the ship: two sets of things to find in one wreck, which may confuse on a first visit.
- The garden's stones are flat pale pebbles: from close they look placed rather than found. Plants do not cast shadows (the reef's
  do not either); stones and relics do.
- A plot's label and a follower's name are drawn at the thing's place on screen whatever is in front of it.
- Followers get corrections five times a second in the second window: within about 0.6 units while swimming in the test, not
  measured across the internet. The freed ridley's loop for joy is only eased toward in the window that did not free her.
- Followers are between the lens and the turtle much of the time (they follow her, the lens follows her): at the surface one can
  sit large in the bottom of the frame.
- Followers and the freed ridley are crowd turtles, so the field guide counts them as meetings with their species.
- Two windows on different quality tiers have different jellyfish in the trench (counts scale with the tier), so each window picks
  its own singers. The tune's progress is shared; which animals sparkle is not.
- A mission stamped today cannot be played again that day: a finished day is a free swim with the garden, the hunt and the river.
- The freed ridley is gone if she leaves the outing and comes back the same day.
- In a room whose connection is down, planting does nothing until it is back (stamps and cuttings are kept and said again).
- `tools/shot.mjs` cannot reload a page, so "after a reload" in the solo script is a second page in a frame on the same storage.
