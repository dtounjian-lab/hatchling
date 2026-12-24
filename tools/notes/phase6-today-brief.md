# Phase 6, parts 1 to 3: daily missions for two, the shared reef, follower hatchlings (tag `[today]`)

Hatchling is a sea turtle life-cycle game (three.js, Vite) for Devon and Christine, played solo or as a pair in a
room (WebSockets, one Cloudflare Durable Object per room). Read first: `PROGRESS.md` (top to "Phases", then the co-op
and phase 5 sections and "Known problems"), `IDEAS.md`, `README.md`, `tools/notes/CONVENTIONS.md`,
`tools/notes/coop-world.md`, `tools/notes/wreck-game.md`, `reef-game.md`, `drifters-game.md`, `sealife-game.md`, and
the code you will build on: `src/net/coop.js`, `src/net/net.js`, `src/net/world.js`, `worker/index.js`,
`src/chapters/wreckHunt.js` (the treasure hunt, the air rules, the jellyfish music), `src/chapters/oceanChapters.js`,
`src/creatures/turtleCrowd.js`, `src/world/reef.js`, `src/world/reefkit.js`, `src/creatures/jellies.js`,
`src/creatures/food.js`, `src/ui/photo.js`, `src/main.js`, `tools/coop-test.mjs`.

Christine's favorites are treasure hunts, shipwrecks and jellyfish music. She does not want chores. Nobody may ever
be stuck. A polished small set beats a thin version of everything. Build the three parts in order and finish each
before starting the next: if time runs short, a finished part 1 and 2 beats three half parts.

## Part 1. Today: ten minute missions for two

- **Entry.** A "Today" card on the title screen: the date, three small missions for the day with an empty or
  filled stamp beside each, and one button ("Swim today's sea"). Works solo and in a room. In a room either player
  may start it and both go (follow the pattern of `Coop.startChapter` and `follow`). It needs the sea to be loaded
  (reuse the "Gathering the sea" gate in `Game.goto`).
- **The outing.** A free day at sea as grown turtles of the chosen species: no growth gates, no failure, no
  predators that can end it (a shark may cruise by far off for mood, it never bites). Start at the surface over the
  reef in good light. It is not one of the eight chapters of a life: it changes nothing about lineage, lives or the
  life's results, and Esc or a "Back to the beach" button returns to the title. Breath and the wreck's air rules
  stay as in the hunt (air pockets, the trail of lights, rescue to the nearest pocket: never stuck).
- **Missions.** Three a day, picked from this pool by the date (the same three for everyone on that date; in a room
  the host's date decides and is shared), at most one of them inside the freighter:
  1. *Something from the freighter*: one marked find inside the wreck (a spot from `wreck.treasure`, by the date).
  2. *A tune for the trench*: a phrase of four notes shown as dots on the card; ring the trench jellyfish in that
     order (the ringing exists in `WreckHunt.updateMusic`, the scale is `SCALE`). A wrong note just starts over.
  3. *The reef run*: six soft marked places along the reef to swim through in any order. In a room a place counts
     once both turtles have passed it (within a few seconds of each other feels best, but never punish: if one waits
     there, it counts when the other arrives).
  4. *Free the ridley*: a Kemp's ridley tangled in a piece of ghost net at the reef's edge (the crowd turtle model,
     `turtleCrowd.js`; the ghost net look in `src/creatures/hazards.js`). Hold E beside each of three strands for a
     couple of seconds; two turtles can work two strands at once. Freed, it swims a happy loop and keeps them
     company for a while.
  5. *A portrait*: photograph a named animal of the day in photo mode (P, Enter): the picture counts when the
     animal is in frame and close enough to fill a good part of it. Pick animals that are reliably findable
     (read the creature notes) and tell her where to look.
  6. *Breakfast*: eat a set number of her species' own food (`food.js`).
  Each mission has a short name, one line saying what to do, a compass hint to where it is (reuse the compass in
  `oceanChapters.js`) and a small progress read-out in a quiet checklist on the HUD. Missions can be done in any
  order. In a room progress is shared (either turtle's progress counts unless stated above) and both see the same
  checklist. If one player leaves, the other can finish alone.
- **Hints.** If nothing has progressed for about 90 seconds, a gentle hint names the nearest unfinished mission and
  points to it. Never a fail state, never a timer on screen.
- **Stamps.** A finished mission stamps the card (a short chime, a line of praise without exclamation marks).
  Three stamps finish the day: a small card with the three stamps, the day's cuttings (see part 2) and two
  buttons: "Keep swimming" and "Back to the beach". Stamps are kept in localStorage (`hatchling.today`, by date,
  plus a running total) and, in a room, in the room's shared state so both cards agree. A day already finished
  shows its stamps on the title and can still be swum again for fun (no extra cuttings).

## Part 2. The shared reef garden

- **The site.** A sandy clearing on the reef that the pair plant: choose one good place (clear of the reef's solids,
  not far from where Today starts), mark it quietly (a ring of pale stones or a low border of rubble, no signs).
  About 16 plots.
- **Planting.** Each stamp earns one cutting, finishing a whole treasure hunt earns two. Swim to an empty plot with
  a cutting and press E: a coral, sea fan or sponge from the reef kit (`reefkit.js`, varied by plot and seed) is set
  there. It grows by real days: small at first, full size after about a week, with a little more color and life as
  it grows (a few small fish take up residence once several plots are grown). A plot shows its age in days and who
  planted it when she is close.
- **Treasure.** Things brought up from the wreck decorate it: each finished hunt adds one relic to a ring of five
  places at the garden's center (use what the wreck kit and the hunt already have as models; if nothing suits, a
  simple honest object such as a ship's lantern, a bottle or an anchor fluke made procedurally).
- **Keeping it.** Solo: localStorage (`hatchling.garden`). In a room: the room's Durable Object keeps the garden in
  its storage under the room code, sends it on join and on every change, and it must still be there after both have
  left and come back another day. So a pair needs a room they can return to: remember the last room code
  (`hatchling.room`) and offer it on the "Play together" panel ("Back to our reef" next to hosting a new one).
  Solo and room gardens are separate gardens. Conflicts: a plot belongs to whoever planted first by the room's
  clock.
- The garden is simply part of the reef: it can be visited in Today and in the sea chapters of a life.

## Part 3. Follower hatchlings

Two to four small hatchlings that trail the turtles like ducklings during Today (and only there): cute, named, no
chores, cannot be lost or hurt. Two when solo, three for a pair, one more after seven stamps in total.
- **Look.** A mix of both turtles' species (blend the shell and skin palettes from `src/species.js`; solo: her own
  species with small differences). Use the hatchling crowd model (`turtleCrowd.js`).
- **Names.** From a short list of good Gulf names (for example Coquina, Pip, Scute, Wrack, Marlin, Biscuit,
  Sandy, Kemp), fixed for a garden or room so they are the same hatchlings every day. The name shows as a small
  quiet label when the camera is close.
- **Behavior.** They follow the nearer turtle in a loose line with lag and a little wobble, catch up in a hurry
  when left behind, surface when she surfaces, tuck in close when a shark shows, drift toward jellyfish and plots
  with curiosity, and wait at the freighter's doorway rather than go inside. In a room both players must see the
  same hatchlings in about the same places: drive them from shared game time and a shared seed rather than sending
  positions, or send a small state through the world channel if that is simpler (read `coop-world.md`).

## Files you own
- New: `src/today/` (your modules), your note `tools/notes/today.md`, test scripts under `tools/shots/`.
- `src/net/coop.js`, `src/net/net.js`, `src/net/world.js`, `worker/index.js` (the garden's storage; keep every
  existing message working), `tools/coop-test.mjs` (add a part `today`; all existing parts must still pass).
- Hooks in `src/main.js`, `src/chapters/*.js`, `src/ui/ui.js`, `src/ui/style.css`, `index.html`: small edits inside
  comment-marked `[today]` blocks. Another agent (`[album]`) is adding a field guide, scrapbook and accessories at
  the same time in `src/album/`, `src/ui/photo.js` and its own marked `[album]` blocks in the same shared files:
  reread a shared file right before each edit, use exact small edits, never rewrite a shared file whole, and leave
  `[album]` blocks alone. For the portrait mission, hook photo mode through a small callback rather than editing
  `photo.js` heavily (one marked line there is fine).
- Do not edit `PROGRESS.md`, `README.md`, `IDEAS.md`, `wrangler.jsonc`, the turtle model's meshes or materials.

## Rules
- Branch `next` only. Do not commit, push, deploy, stash, reset or switch branches: I commit and deploy after review.
- Never touch `main`, `wrangler.jsonc` or the live worker `hatchling`. The room server is deployed only to the
  staging worker by me, from `wrangler.next.jsonc`. For local tests run your own room server
  (`npx wrangler dev -c wrangler.next.jsonc --port 8787`, see `tools/coop-test.mjs` and `coop-world.md`), note its
  process id and stop that process, and only that one, when you are done. A Vite dev server is already running on
  port 5173: do not start, stop or restart it.
- `.ref/` holds someone else's screenshots: never open, copy or ship them.
- Tests stay silent: always load with `?mute` or `?nolock`. Headless capture is `tools/shot.mjs` (read its header).
  A syntax error another agent saves mid-edit can break a run: wait a minute and retry.
- No downloads, no new fonts (Gambarino for display, Supreme for interface). First load must stay under 40 MB.
- Copy: no em dashes anywhere. No closing period on display copy (card lines, titles, toasts, labels); periods
  between sentences are fine. No exclamation marks. Keep the voice of the existing chapter cards.
- Layout: grids stay symmetric (never one stray tile in a row; center a shorter last row).
- Performance: at 1440x900 the High tier must stay under 10 ms a frame at sea, Medium 6, Low 3 (see the numbers in
  `PROGRESS.md`; measure with `bench` in `src/core/bench.js`). The garden and the followers are a handful of
  instances: no new per-frame costs worth measuring.
- Never stuck: every state has a way on, every panel closes with Esc, a player who joins late or loses her partner
  can still finish.

## Done means
- Solo: a scripted Today run (`tools/shot.mjs` with your script) finishes three missions on at least two different
  dates (so all six missions are exercised between them), earns stamps and cuttings, plants in the garden, and after
  a reload the stamps and the garden are still there. Zero page errors (`window.__errs`).
- Pair: `node tools/coop-test.mjs http://localhost:8787 today` passes: both windows enter Today from one start, a
  mission finished by one shows as stamped for both, the reef run needs both, a planted plot appears for the
  partner, and the garden survives both leaving and rejoining the same room code. And the whole existing suite
  still passes: run `node tools/coop-test.mjs http://localhost:8787` with no part named and report every part's
  count.
- The life story is untouched: `node tools/shot.mjs --url "/?ch=0&q=high" --run tools/shots/play.js` still ends
  with `"state": "results"` and `"errs": []`.
- Screenshots in `.shots/today/` of: the title card, the HUD checklist, each mission in play, the stamp card, the
  garden with young and grown plots, the followers with a name label. Look at them critically and fix what looks
  unfinished.
- `tools/notes/today.md`: how it works, storage keys, messages added to the room protocol, what is weak or
  unverified.
- Report, starting with `[today]`: what you built for each part, the files touched, exact test results, measured
  frame times in Today on High, Medium and Low, and an honest list of what is weak, missing or unverified.
