# Phase 6, part 4: field guide, photo scrapbook, accessories (tag `[album]`)

Hatchling is a sea turtle life-cycle game (three.js, Vite) for Devon and Christine, played solo or as a pair in a
room. Read `PROGRESS.md` (top to "Phases", then "Known problems"), `IDEAS.md`, `README.md` and
`tools/notes/CONVENTIONS.md` first. This brief is one of two running at the same time: another agent (`[today]`)
builds daily missions, a shared reef garden and follower hatchlings, and a third (`[world]`) may still be finishing
the shared co-op world. Stay inside your files.

## What to build

A small, polished set. A polished small set beats a thin version of everything.

### 1. Field guide
A book the player fills by meeting the world. Three sections:
- **Creatures**: every kind of animal in the game (read `src/creatures/*.js`, `tools/notes/sealife-game.md`,
  `creatures.md`, `drifters-game.md`): an entry is earned when the animal has been near her and in view for about a
  second. Each entry: common name, Latin name, one true line about it, where and when she first met it. Unmet entries
  show as a soft silhouette or a blank plate with "Not met yet", never a spoiler list of names.
- **Shells**: the shell kinds already lying on the beach (`src/world/debris.js`: jingle, cockle, scallop, auger,
  olive, plus the scanned landmark shells). Walking over or nosing a whole shell adds its kind.
- **Shark teeth**: Venice, Florida is known for fossil shark teeth. Scatter a few small dark fossil teeth along the
  wrack line each life (seeded by the life's seed so both players of a room see the same ones; five kinds: sand
  tiger, lemon, bull, tiger, a megalodon fragment as the rare one). A tooth is a small procedural mesh (a dark glossy
  triangle with a root), no downloads. Crawling over one collects it with a soft chime and a one-line toast.
Opened from the title screen (a "Field guide" button) and in play with the G key (pauses nothing; Esc or G closes).
Kept in localStorage (`hatchling.guide`). Export two functions for co-op, and do not wire them into the net code
yourself: `exportState()` returns a small JSON-safe object and `merge(state)` takes the other player's and unions it.

### 2. Photo scrapbook
Photo mode exists (`src/ui/photo.js`, key P, Enter saves a PNG). Make Enter also keep the picture in a scrapbook:
a small JPEG (about 480 px wide) with a caption (chapter name, time of day, and the nearest named creature in frame
if any), newest first, at most 24, the oldest dropped. Store in IndexedDB (fall back to memory if unavailable), not
localStorage. The scrapbook is a tab of the same book as the field guide: a grid of prints with a slight paper
border, click to enlarge, a "Save" link per print and a "Remove" button. Empty state: one line telling her P takes
photographs.

### 3. Accessories
Christine would like to dress the turtles up, and the game has to stay a nature documentary, so accessories are real
hitchhikers that sea turtles carry: a Columbus crab riding by the tail (Planes minutus really lives on loggerheads),
a remora under the plastron (at sea only), a sprig of sargassum caught on the carapace, a cluster of goose barnacles.
Small procedural or kit-made meshes (the kit has crabs and sargassum: `src/creatures/beachLife.js`,
`src/world/kelp.js`), animated a little (the crab shifts its legs, the remora trails, the sprig sways). Chosen in the
book ("Hitchhikers" tab) or on the title's species screen; one at a time; the first is free and the others unlock
from field guide progress (for example 5 creatures, 3 teeth, 10 photographs), so collecting has a reason. Kept in
localStorage (`hatchling.wear`). Attach through one small hook in `src/player/turtleModel.js`
(`setAccessory(id)` on `TurtleModel`), scaled for hatchling and adult, hidden where it would be silly (the remora on
land). Export `currentAccessory()` so co-op can show the partner's later: do not touch the net code.

## Files you own
- New: `src/album/` (for example `guide.js`, `scrapbook.js`, `accessories.js`, `finds.js`, `book.js`), your note
  `tools/notes/album.md`, a test script under `tools/shots/` if you want one.
- `src/ui/photo.js` (add the scrapbook keep; do not change how photo mode behaves otherwise).
- `src/player/turtleModel.js`: only the `setAccessory` hook and what it needs. The turtle was resculpted tonight:
  do not change its materials, meshes or shading.
- Marked blocks only (start and end comments `[album]`) in `index.html`, `src/ui/style.css`, `src/ui/ui.js` and
  `src/main.js` (construct the album, call its update, key G, title button). Other agents are editing `src/main.js`,
  `src/net/*`, `src/chapters/*`, `worker/index.js` and `tools/coop-test.mjs` right now: use exact small edits, reread
  a file right before editing it, never rewrite a shared file whole, and touch nothing outside your marked blocks.
- Do not edit `PROGRESS.md`, `README.md`, `IDEAS.md`, `wrangler*.jsonc`, `worker/`, `src/net/`.

## Rules
- Branch `next` only. Do not commit, push, deploy, stash, reset or switch branches: I commit after review.
- Never touch `main`, `wrangler.jsonc` or the live worker. `.ref/` holds someone else's screenshots: never open,
  copy or ship them.
- Tests stay silent: always load with `?mute` or `?nolock`. Headless capture is `tools/shot.mjs` (read its header;
  it stubs the Vite reload socket, so files saved by others do not reload your capture, but a syntax error someone
  else saves mid-edit can break a run: wait a minute and retry). A Vite dev server is already running on port 5173:
  do not start or stop servers.
- No new downloads. Procedural meshes and the existing kits only (CC0). No new fonts: Gambarino (display) and
  Supreme (interface) are loaded already. First load must stay under 40 MB (it is about 33 MB): add no heavy assets.
- Copy: no em dashes anywhere. No closing period on display copy (titles, card lines, captions, toasts); periods
  between sentences are fine. Keep the voice of the existing cards (read `src/species.js` and the chapter cards).
  Facts must be true: if unsure of a fact about an animal, write a plainer line you are sure of.
- Look: the book should feel like a naturalist's field notebook in the game's existing style (read
  `src/ui/style.css`: dark glass panels, Gambarino titles, Supreme interface), not a generic settings dialog. Grids
  must stay symmetric: never leave a row with one stray tile (balance rows, center a shorter last row).
- Performance: nothing you add may cost measurable frame time when the book is closed. Proximity checks a few times
  a second, not every frame for every animal.
- Never stuck: nothing here can block play, and every panel closes with Esc.

## Done means
- The book opens from the title and in play, all four tabs work, and state survives a reload.
- A scripted run (your own `tools/shots/` script through `tools/shot.mjs`) shows: a creature entry earned at sea, a
  shell and a tooth collected on the beach, a photograph kept and shown in the scrapbook, each accessory on the
  hatchling and on the adult. Zero page errors (`window.__errs`).
- The existing playthrough still ends well:
  `node tools/shot.mjs --url "/?ch=0&q=high" --run tools/shots/play.js` must end with `"state": "results"` and
  `"errs": []` (if it fails because of someone else's half-saved file, say so and retry later).
- Screenshots of the book (each tab) and of each accessory in `.shots/album/`, looked at by you with a critical eye
  and fixed until they look deliberate.
- `tools/notes/album.md`: what exists, the exported functions for co-op (`exportState`, `merge`,
  `currentAccessory`, `setAccessory`), storage keys, how entries are earned, what is weak or unverified.
- Report: what you built, the files touched, exact numbers from your test run, what still looks weak. Start the
  report with `[album]`.
