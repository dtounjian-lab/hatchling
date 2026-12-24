# One world for two ([world], 2026-12-24)

Both players of a room now see the same clock, sky, tide and swash, the same siblings, gulls, ghost crabs and
sharks, the same boats, whale and dolphin pod. Solo play, and play alone in a room, run the old code paths.

## How it works

`src/net/world.js` (`game.world`, made by `Coop`, updated from `coop.update` while playing).

- **Who decides.** The room's host (lowest seat, `net.isHost`), once she is in the chapter. Roles: `solo`, `lead`,
  `follow`, `adopt`. A follower who hears nothing for her chapter for 1.5 s (host paused, tab hidden, gone, or in
  another chapter) leads from exactly what she last saw. A host who arrives, or comes back after more than a second
  away, and finds her partner leading asks for everything (`w:need`), takes it, then leads (`adopt`, at most 1.2 s).
- **Same motion in both windows, decisions in one.** The follower does not replay snapshots a tenth of a second
  late. She runs the same motion code on the same game clock; every decision (`if (L)` in `beachLife.js` and
  `predators.js`) and a trickle of corrections come from the leader. Corrections are eased in (never a jump unless
  far off). So a hunter is where the leader has it now, not where it was.
- **Clock.** Header of every `w` message: game time, the room's wall time it was read at, sky moment, the sky's
  target and rate. The follower slews game time (at most 30 percent faster or slower, a jump only when more than a
  second off) and runs the sky at the leader's pace. Her chapters' `setTime`, `runTime`, `timeProgress`, `setSky`
  do nothing while she follows. Together, game time also keeps wall time through slow frames (the loop's 1/20 s cap
  would otherwise leave a hitching window behind).
- **Clutch** (chapters II, III and the last wave of VIII): `spawnSibling` hatches nothing in a follower. The leader
  sends who each sibling is once (`r`: seed, speed, delay, size, species), who is alive every round (`m`, a bit each),
  and where a third of them are each round (`s`). `updateRunner` is a plain function of seed, speed and game time,
  so the follower's copies stay within centimeters between words. Each sibling has an id (`a.data.rid`) that
  outlives a change of leader. The tally (total, lost, saved, hatchlings) is the leader's (`st`).
- **Hunters.** `BeachLife.pack/apply/follow`, `Shark.pack/apply`, prey choice in `World.shark`. Both turtles are
  targets. A grab or a bite on the partner is decided by the leader and sent as `w:grab` or `w:bite`; her own
  `Run.grabbed` or `P.hurt` path runs. `w:free` goes back when she wriggles free, is rescued or is carried off.
- **The last wave** is one event: whoever finishes her nest first sends `w:finale`, the other is taken into the
  same finale out of the same nest (she hands on no lineage of her own).
- **Also shared:** porch lights, boats, the whale (pass included), the dolphin pod's visits. Jellyfish, weed, swell
  and swash are functions of game time, so they agree by themselves.

## Stream

`w` rounds at 5 Hz, plus a small message at once (at most every 50 ms) when a hunter, a shark, a sibling or the
tally changes. Integers in flat arrays. Measured from the host, two windows on one machine:
beach about 1.9 KB/s of world (3.3 KB/s with her own turtle), sea about 1.2 KB/s (2.5 KB/s). A whole clutch (44)
is about 3.5 KB, once per join or change of leader. Nothing is sent alone in a room.

## Test

`node tools/coop-test.mjs http://localhost:8787 world` (25 checks; the whole file is 53 and passes on a local
build). Both windows are read in the first frame after the same wall instant; fast things are compared at equal
game time (`gap`). Last full run, two windows on one machine:

- game time 3 ms apart after 10 s together (at most 16 ms over 20 looks), sky 0 s apart, same cloud type
- while the host crawls the sky turns about a minute a second, in pulses with her strokes: the two are 4 to 7 s
  of sky apart at most (a tenth of a second)
- swash front at most 0.11 units apart
- every sibling within 0.06 units over 10 s of the run, same number alive, same tally and HUD line
- gulls within 0.22 units, crabs within 0.21, same state in 418 to 420 of 420 looks
- a crab takes the guest: `w:grab` from the host only, the crab 0.35 units from her in both windows, the host's
  tap frees her and the crab lets go in both
- host paused 3 s: the guest leads meanwhile, the host takes the world back, siblings 0.01 units apart, none
  hatched again
- host leaves: all the guest's siblings carry on (the furthest moved 2.5 units in 1.6 s); alone, 0 bytes of world
- host rejoins: agree 3.1 s after she began (3 to 10 ms, siblings 0.02 units apart), nothing reset for the guest
- sharks within 0.09 units, same state in 71 or 72 of 72 looks, the whale 0.3 to 0.5 units; a bite on the guest
  is the host's `w:bite`
- the last wave: 44 hatchlings in both, 0.06 units apart, both lives end with the same count
- not in the file, checked by hand in two windows: boats 0.1 units apart, the dolphin pod's line 0.1 units
  (each dolphin up to 5 units: who leaps when is each window's own)

One existing check (holding flippers) failed once in four full runs before its wait was made to depend on what it
assumed (the other window, still busy with the sea it had just loaded, went to where her partner had been). The
wait is the only change to an existing check.

## Still each player's own

The school in the Gathering and the suitors in Finding a Mate (the school steers by the local turtle), the egg
chamber of Hatching, fish schools, food and plastic, shells, the ghost net of Growing Up and the trapped Kemp's
ridley of the Journey, anglerfish, manatees, which dolphin leaps when, bubbles and other particles, deaths and
checkpoints. The circling sixgill is shared, but begun by whoever goes deep.

## Risks and loose ends

- The room clock rides on `net.now()` (the two windows' estimate of the server clock). An uneven route skews
  game time by half the difference. On one machine it is 0 to 15 ms; not measured across the internet.
- If the host stalls for more than 1.5 s the guest leads until she is back: a short stall hands the world over
  and back (tested only as leave and rejoin, and as hitches during the test runs).
- A follower's hunters wait for word before they change their mind: on a slow link a crab reaches her a moment
  before it "has" her. The grab itself uses her position as the leader sees it (about 0.1 s old).
- `worker/index.js` is unchanged. A message over 16 KB would be dropped by the room: a clutch of 100 would be
  about 8 KB, so there is room, but nothing splits a larger one.
