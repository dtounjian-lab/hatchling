# Hand-over: field guide, photo scrapbook, hitchhikers

Tag `[album]`. Phase 6, part 4. Nothing here is committed, wired into the net code, or deployed.

## What exists

One book with four tabs. It opens from the title ("Field guide", under the controls hint) and in play with **G**.
It pauses nothing. **Esc** or **G** closes it, **Tab** turns to the next section, a click outside it closes it too.

| Tab | What is in it |
| --- | --- |
| Creatures | 51 animals in nine groups (on the sand, her own kind, reef fish, big fish, sharks and rays, mammals, drifters, small company, the deep). Common name, Latin name, one true line, where and when she first met it |
| Shells and teeth | 15 shells and beach finds, 5 kinds of fossil shark tooth (the megalodon fragment is the rare one) |
| Scrapbook | The photographs kept from photo mode: prints with a paper border, newest first, 24 at most. Click to enlarge, Save, Remove (two clicks) |
| Hitchhikers | Bare shell, sargassum sprig, Columbus crab, goose barnacles, remora. One at a time, and a picture of her carrying the chosen one |

Not met or not found shows as a soft silhouette with "Not met yet" or "Not found yet". No names are given away.

The pictures on the plates are not shipped images. `studio.js` photographs the game's own models (the sea life
kit, the reef kit as the food draws it, the drifters kit, the rigged gull and ghost crab, the scanned shells, the
turtle herself) into a small off-screen target while the book is open, with a clear background, about 4.5 ms a
plate. A silhouette is the same picture with a CSS filter. A turtle species nobody has met is drawn from the lighter
part set with no maps at all, so opening the book never fetches the maps of a species that is not on screen.

## Files

New, all mine:

| file | what it is |
| --- | --- |
| `src/album/data.js` | every name, Latin name and line; groups; unlock rules; what the studio photographs for each plate |
| `src/album/guide.js` | the book's memory (`hatchling.guide`), the look-around that meets animals, `exportState`, `merge`, `nearestInFrame` |
| `src/album/finds.js` | the fossil teeth of the wrack line (five outlines, seeded scatter, pickup) and shell finding |
| `src/album/scrapbook.js` | prints in IndexedDB (`hatchling.scrapbook`), memory if the browser has none |
| `src/album/accessories.js` | the four riders (meshes, vertex-shader motion, where they sit) and the wardrobe (`hatchling.wear`) |
| `src/album/studio.js` | the plate photographs |
| `src/album/book.js` | `Album`: the page, keys, toasts, the glue. Exports the four co-op functions |
| `tools/shots/album.js` | the scripted check, run through `tools/shot.mjs` |
| `tools/shots/album-title.js` | the same for the title screen (the hitchhiker row, the book as a new player sees it) |
| `tools/shots/album-reload.mjs` | the reload check (its own small puppeteer run, same silent flags) |

Touched, in marked blocks only:

- `src/main.js`: the import, `this.album = new Album(this)` (in a try), `this.album.key(e)` at the top of the key
  handler, `this.album.update(dt)` at the end of `update`.
- `src/ui/photo.js`: `G.album.keep(canvas)` right after the frame is drawn in `save()`. Photo mode is otherwise as it was.
- `src/player/turtleModel.js`: `setAccessory(id)` on `TurtleModel` and one line at the end of `animate`. No mesh,
  material or shader of the turtle was changed.
- `index.html`: the "Field guide" button in `.title-left`, the "Hitchhiker" row in the species panel, `G` in the pause list.
- `src/ui/style.css`: one block at the end.
- `src/ui/ui.js`: not touched.

## For co-op (not wired in)

```js
import { exportState, merge, currentAccessory, setAccessory } from './album/book.js';
// or the same four on the instance: game.album.exportState() ...

exportState()        // -> { v: 1, c: { id: rec }, s: { id: rec }, t: { id: rec }, photos: n }   JSON-safe, about 2 KB
                     //    rec = { t: real ms, z: place, g: 'a juvenile', k: '8:40 am', n?: teeth found, p?: 1 (from a partner) }
merge(state)         // -> how many entries were new to this book. The union of the two books: the earlier
                     //    meeting when both have an entry, the larger tooth count. Unknown ids and odd values
                     //    are dropped, strings are cut short. Photographs are not merged (they stay her own)
currentAccessory()   // -> 'sprig' | 'crab' | 'barnacles' | 'remora' | null   (the local turtle)
setAccessory(id)     // -> true if she has earned it (null or '' takes it off)
```

To show the partner's rider: send `currentAccessory()` with her hello or a shared patch, and on the other side call
`remotePlayer.model.setAccessory(id)`. Every `TurtleModel` can carry one; the crowd's instanced turtles cannot.
`game.album.guide.onMerge` toasts "n pages from her partner's notes". `game.album.wear.onChange` fires when the
local choice changes (a place to send it from).

Also useful to the missions: `game.album.guide.nearestInFrame(camera)` returns the named animal that fills most of
the frame (the entry from `data.js`, or null), and `game.album.scrap.items[0].caption` is the last photograph's caption.

## Storage

| key | where | what |
| --- | --- | --- |
| `hatchling.guide` | localStorage | the object `exportState()` returns |
| `hatchling.wear` | localStorage | the rider's id, or an empty string |
| `hatchling.scrapbook` | IndexedDB, store `prints` | `{ id, t, caption, blob (JPEG, 480 px wide), w, h }` |

## How things are earned

- **Creatures**: four times a second (never per frame) the guide walks what the sea already keeps: fish school
  rows (up to eight fish of each awake school nearby), sharks, dolphins, manatees, the whale, anglerfish, jellyfish
  swarms, living food by the kit mesh it is drawn with, gulls and ghost crabs that are out, the turtle crowd and the
  partner. A kind counts once it has been within its radius of her (`r` in `data.js`, plus twice her size) and inside
  the camera frustum for a second. Kinds already in the book are skipped before their positions are read.
- **Shells**: on the sand, the whole shells the beach has streamed around her (read from the debris instance
  matrices when the beach restreams) and the scanned landmark shells. Walking over one or nosing it adds its kind.
- **Teeth**: nine a life along the wrack line, placed from `game.skySeed ?? game.worldSeed` (the room's seed in
  co-op, so both see the same ones; test runs use the world seed), on open sand: clear of every collision circle
  (`game.obstacles`), outside the weed piles, small logs and big shells, and a body length and more from one another.
  One life in three a megalodon fragment lies out toward an end of the beach. Crawling over a tooth collects it: the pickup
  chime, a few motes of light, a one-line toast. A small cold glint twinkles over each. Teeth of the game's older
  scatter (`extras.js`, beach and seabed) are credited to the book as one of the four common kinds.
- **Photographs**: Enter in photo mode saves the PNG as before and keeps a print. Caption: chapter, time of day
  (from the sky clock), and the named animal that fills most of the frame, if any.
- **Hitchhikers**: the sprig is free. Columbus crab: 5 creatures. Goose barnacles: 3 teeth found. Remora: 10
  photographs kept (a lifetime count, so removing prints does not lock it again). Chosen in the book or on the title's
  species panel. The remora shows only while she swims.

## Measured (headless Chrome on this Mac, High, 1440 x 900)

- Book shut: `album.update` costs 0.0005 to 0.002 ms a frame averaged over 1,200 frames at five spots; the worst single
  call (a look-around) was under 0.2 ms.
- A rider is one draw (plus one in the sun shadow map): sprig 3,340 triangles, crab 2,824, barnacles 3,312, remora 1,924.
  The teeth are up to five small instanced draws, on the beach only.
- Book open: a plate takes about 4.5 ms to photograph (the first one about 47 ms, a shader compile), a large picture
  about 13 ms. Filling the creatures tab took 43 frames, median 15.8 ms a frame, one frame of 47 ms.

## Checking

```
node tools/shot.mjs --url "/?ch=3&q=high&mute" --run tools/shots/album.js --out .shots/album
node tools/shot.mjs --url "/?mute&fresh" --run tools/shots/album-title.js --out .shots/album
node tools/shots/album-reload.mjs
node tools/shot.mjs --url "/?ch=0&q=high" --run tools/shots/play.js
```

Frames are `.shots/album/album-*.{png,jpg}`: `01` an animal met at sea, `02` to `04` teeth on the wrack line,
`10` to `14` the book's tabs in play, `20` to `24` the title and the book of a new player, `album-wear-*` each rider
on the grown turtle and on the hatchling, in the water and on the sand.
The scripts stub `HTMLAnchorElement.prototype.click`, so photo mode's PNG download never lands in anybody's Downloads.

Last run of each (24 December 2026, headless Chrome, High):

- `album.js`: from an empty book. Seven reef spots gave 10 animals and 7 kept photographs with captions such as
  "Growing Up · Midday, 11:36 am · West Indian manatee". Three seabed teeth were credited. After the sea: 13 creatures,
  3 teeth, 10 photographs, and all four riders earned by the rules. Every rider set and drawn on the grown turtle and on
  the hatchling in the water; on the sand three are drawn and the remora is hidden. On the beach: a megalodon fragment
  crawled over (borrowed from a life that has one), a bull shark tooth, a cockle from the scatter, the horseshoe crab
  nosed. G opened the book, 1.28 s of game time ran while it was open, not paused; Tab, Esc in the enlarged print,
  Esc and G all did what they should. 11 prints shown, 1 removed after asking twice, 10 left in IndexedDB.
  `exportState()` was 2,231 bytes; `merge()` of a partner's two entries (with junk mixed in) returned 2, again 0.
  End: 16 creatures, 7 shells, 5 kinds of tooth (6 teeth), 11 photographs. `errs: []`.
- `album-title.js`: the row goes None, Sargassum sprig, None; the button and G open the book; Enter and the arrows
  do nothing behind it; `errs: []`.
- `album-reload.mjs`: 1 creature, 3 shells, 1 tooth, 1 print and the sprig before the reload, the same after
  (`same: true`), the rider back on her model.
- `play.js`: `stage 8 of 8`, `"state": "results"`, `"errs": []`.

## Weak, or not verified

- Nobody has opened the book with hands. Everything was driven by scripts in headless Chrome, where the pointer is
  never locked. In play the book lets the mouse go without pausing (it clears `game.hadLock` for the moment of the
  unlock) and asks for it back on closing; if the browser refuses, the game's own "Click to take control" comes up
  after half a second. That path is reasoned, not tested.
- No sound was played. The tooth and shell pickups use the game's existing `audio.pickup()`.
- The riders are small procedural meshes. The goose barnacles are the weakest: from a few shell lengths away they
  read as a pale tuft, and their plate seams are vertex paint that blurs. The crab's back is plain. The remora's fins
  are flat blades. The sprig is a strand with flat leaves that lies on the shell without ever slipping.
- A rider sits where a ray dropped on the shell says, per species. All five species were looked at through the
  book's studio (grown), and only the loggerhead closely in the game.
- Spider conchs live in the Indian and Pacific oceans, so the scanned `shell_spider_conch` is left out of the guide
  rather than given a line that is not true here. The sea star and the thorny oyster are scans whose species I could
  not confirm: the star has a class for a Latin name and a line true of sea stars in general.
- The frogfish, crab and shrimp tucked into the sargassum mats are drawn in a vertex shader and have no positions
  on the CPU, so they are not in the guide. The tangled Kemp's ridley of the journey home is not looked for either.
- An animal counts as in view when its position is inside the frustum. Nothing checks that rock or the ship is
  in the way, or that it is too far into the haze to make out (the radii are kept short for that reason).
- The teeth are extruded outlines: right from above, slabs from the side. Up close the megalodon piece is a block
  with a ribbed edge. At night a tooth is found by its glint, not by its shape.
- A tooth is laid out for the size the beach is drawn at when she is near (hatchling scale or grown). In a room of
  two turtles of very different ages each window scales them for its own turtle.
- A photograph's caption says "Midday" and gives no clock time in debug spots that set the day by hand.
- The green moray's plate is a thin line (it is that shape in profile).
- The title's "Field guide" button sits above the missions card that arrived while this was being built. They were
  looked at together once (`album-20`), at 1440 x 900 only.
- While this was in progress the lead committed the tree, so `src/album/*` and the marked blocks are partly in
  history already; what is described here is the working tree.
