PARTIAL

# Hatchling Bug Hunt Report

- **Tested commit**: `63941f9` (`origin/next`)
- **Branch**: `gemini/bug-hunt`
- **Environment**: Headless Chrome (WebGL2 SwiftShader software renderer; frame rates and software rendering slowness are excluded).
- **Known/open items excluded**: Items already tracked in `PROGRESS.md` (open tracks 8-12, breaking wave hard edge, Low water color/clouds, dots on lens, log on straight way up nesting beach, reef wait silence, wreck flat-against-wall lens overlap, stippled sea fans, cove stone gaps, sweep plants) are omitted.

## Test Progress

- [x] Part 1 (Low): Whole solo life from egg (Ch 0) through Ch 1, 2, 3, 4, 5, 6, 7 to Results (`Myakka's life, complete`, 0 console/page errors, 108 eggs laid, 44 hatchlings).
- [ ] Part 1 (High): Whole solo life on High tier (booting Chrome High on CDP 9223).
- [ ] Part 2: Two players in two Chrome windows with local room server (`ws://127.0.0.1:8789`) - sync, caught isolation, reload, disconnect, and co-op bug double-reproduction.
- [x] Part 3 (Low): Break-it stress tests (coral/rocks/wreck collisions & camera checks, bad-moment keys, pause, resize, old/malformed saves).
- [x] Part 4: Code audit for crashes, resource leaks, and two-player drift (live verification of co-op items pending Part 2).

---

## Confirmed Bugs (Reproduced Twice)

All bugs in this section were reproduced at least twice in headless Chrome against commit `63941f9` and are sorted from worst to mildest.

### 1. [High] Chapter 3 Caught + Pause + "Stuck?" soft-locks the Caught overlay and death camera over the live player

- **Severity**: High (gameplay soft-lock / broken camera and stolen controls)
- **Exact steps**:
  1. Reach Chapter 3 (`Growing Up`) and get caught by a predator (e.g. shark) so the Caught choice screen (`The shark took ...`) is open.
  2. Press `Escape` to open the Pause menu on top of the Caught overlay.
  3. Click **"Stuck? Start this part again"** (`#stuckBtn`).
- **What happened**:
  - `unstick()` calls `this.resume()`, sets `P.control = true`, calls `this.chapter.onDeath()` (which respawns the turtle alive in open water and shows the `Open water` toast), and immediately `return`s without calling `this.caught.close(true)` or `this.goto(3)`.
  - The Caught overlay (`#caught.show` and `body.caught`) remains permanently visible on screen, `game.rig.override` stays locked to `game.caught.me.cam` (staring at the old Caught scene while the live turtle swims blind off-screen in open water), and `caught.key()` continues intercepting `ArrowLeft`, `ArrowRight`, `Space`, and `Enter`.
  - Reproduced twice in Chapter 3 (`caughtOn: true`, `caughtVis: true`, `alive: true`, `ctrl: true`, `rigOverrideIsCaught: true`, player moved ~2.3m off-screen when holding `W`).
- **What should happen**:
  - Clicking "Stuck?" should close any active Caught overlay (`this.caught.close(true)`) and clear `rig.override`, or "Stuck?" / Pause should not leave the Caught overlay active after respawning.
- **Suspected file and line**:
  - `src/main.js:841-852` (`unstick()` returns early on line 848 for `i === 3` without closing `this.caught`), `src/flow/caught.js:93,269-270`.
- **Screenshot**:
  ![Chapter 3 Caught overlay stuck after Stuck?](bug-hunt/3b3_caught_pause_stuck_ch3.jpg)

---

### 2. [High] Pausing and clicking "Stuck?" during the Chapter 7 Nesting finale leaves an orphaned coroutine spawning hatchlings into the restarted chapter

- **Severity**: High (corrupted chapter state and stats)
- **Exact steps**:
  1. In Chapter 7 (`Nesting`), dig, lay, and cover the nest so `Nesting.finale()` begins and enters the hatchling eruption stage (`stage === 'finale'`).
  2. Press `Escape` to open Pause and click **"Stuck? Start this part again"** (`#stuckBtn`).
  3. Wait as Chapter 7 restarts into `stage === 'crawl'`.
- **What happened**:
  - `Nesting.finale()` checks `if (G.chapter !== this) return;` only once at line 233 (before the sand-burst and hatchling-spawn loops). Lines 238-255 have no abort guard.
  - After clicking "Stuck?", the previous `Nesting` instance's `finale()` coroutine keeps running in the background during the restart, spawning the remaining clutch (42+ hatchlings), bursting sand, playing chirps/chime, incrementing `G.stats.hatchlings` by +44 on every restart (`90 -> 132`, then `134 -> 176` across two runs), and later firing the `"And so the ocean begins again"` line in the restarted chapter.
  - Reproduced twice.
- **What should happen**:
  - `Nesting.finale()` should check `if (G.chapter !== this) return;` after every `await` (or cancel on `exit()`), stopping all sand bursts, hatchling spawns, audio, and end-line banners when the chapter is exited or restarted.
- **Suspected file and line**:
  - `src/chapters/nesting.js:238-255` (`finale()` missing `if (G.chapter !== this) return;` inside the eruption, spawn, and 14-second sleep steps).

---

### 3. [High] `Game.remembered()` accepts malformed `localStorage` saves (`ch: 2.5` crashes `change()`; non-numeric `g` poisons `player.size` with `NaN`)

- **Severity**: High (crash / permanent `NaN` state if save data is corrupted or edited)
- **Exact steps**:
  1. Write a malformed `hatchling.at` entry to `localStorage` with a recent `when` and valid `sp`, e.g.:
     - Case A: `{"ch": 3, "g": "abc", "sp": "loggerhead", "when": <now>}`
     - Case B: `{"ch": 2.5, "g": 0.2, "sp": "loggerhead", "when": <now>}`
  2. On the title screen, click **"Carry on"** (`carryOn(Game.remembered())`).
- **What happened**:
  - `Game.remembered()` only checks `m.ch >= 1 && m.ch < TODAY` (accepting non-integers like `2.5`) and does not validate `m.g` at all.
  - Case A: `player.growth` becomes `"abc"` and `player.size` evaluates to `NaN` (`growth: "abc", size: "NaN"`).
  - Case B: `change(2.5)` looks up `CHAPTERS[2.5]` (`undefined`) and throws `TypeError: CHAPTERS[i] is not a constructor`, leaving `goto()` aborted with `frozen = true` and `travelTo = 2.5`.
  - Reproduced twice for both cases. (Valid saves with integer `ch` and numeric `g` loaded cleanly.)
- **What should happen**:
  - `Game.remembered()` should require `Number.isInteger(m.ch)` and `Number.isFinite(m.g)` (clamping `g` to `0..1`), rejecting malformed entries cleanly.
- **Suspected file and line**:
  - `src/main.js:335-340` (`Game.remembered()`).

---

### 4. [Medium] Losing pointer lock (or pressing Escape) in Photo Mode opens Pause on top of Photo Mode and blocks `P` from closing it

- **Severity**: Medium (overlapping UI modals and broken toggle key during normal pointer-lock play)
- **Exact steps**:
  1. Play normally with pointer lock enabled (without `?nolock`) so `hadLock` becomes `true`.
  2. Press `P` to enter Photo Mode (`photo.on === true`).
  3. Press `Escape` (or trigger pointer-lock exit, e.g. Alt-Tab / browser exit lock), firing `input.onLockChange(false)`.
  4. Press `P` to exit Photo Mode.
- **What happened**:
  - `input.onLockChange(false)` checks `!this.paused && !this.caught.on` but does not check `!this.photo.on`, so it immediately calls `this.pause()` while Photo Mode is still active.
  - Both the Pause dialog and the Photo Mode toolbar stay visible simultaneously (`photoOn: true, paused: true, pauseVis: true, photoBar: true`).
  - Pressing `P` does nothing because `main.js:521` gates `photo.toggle()` behind `if (!this.paused ...)`.
  - Reproduced twice.
- **What should happen**:
  - `onLockChange(false)` should not open Pause while `this.photo.on` is true (or `pause()` should exit Photo Mode first).
- **Suspected file and line**:
  - `src/main.js:521-523,532-535`.
- **Screenshot**:
  ![Pause menu overlapping Photo Mode toolbar](bug-hunt/3b4_photo_plus_pause.jpg)

---

### 5. [Medium] Pressing `P` (Photo Mode) during a solo chapter passage freezes the transition cover and unhides the HUD on exit

- **Severity**: Medium (broken chapter transition presentation and HUD state)
- **Exact steps**:
  1. In solo play, trigger a chapter passage (e.g. Chapter 0 -> Chapter 1).
  2. While the passage is running (`passage.on === true`, `body.passing` active), press `P` to enter Photo Mode.
  3. Press `P` again to exit Photo Mode.
- **What happened**:
  - `main.js:521` allows entering Photo Mode during a passage. `loop()` calls `passage.hurry()`, which immediately returns when `!this.paired` (solo), leaving `passage.on === true` and the transition cover frozen (`stage: 'lead', coverOn: true`).
  - Photo Mode saves the warped cinematic passage FOV (`fov0: 73.9 / 74.0`) as the restore target.
  - Exiting Photo Mode calls `ui.showHUD(true)` unconditionally (`hudHidden: false`), showing the HUD in the middle of the still-active passage (`passOn: true, passingCls: true`).
  - Reproduced twice.
- **What should happen**:
  - Photo Mode should be disabled while `this.passage.on` is true (or `photo.exit()` should respect `body.passing` / not unhide the HUD mid-passage).
- **Suspected file and line**:
  - `src/main.js:521,1142`, `src/flow/passage.js:251-252` (`hurry()` returns early when solo), `src/ui/photo.js:33-58`.
- **Screenshot**:
  ![Photo Mode entered mid-passage](bug-hunt/3b2_photo_mid_passage.jpg)

---

### 6. [Medium] Pressing `P` (Photo Mode) inside the Chapter 0 underground egg pops the camera out onto the surface beach

- **Severity**: Medium (breaks underground hatching illusion and shows unhidden surface world)
- **Exact steps**:
  1. Start a new life in Chapter 0 (`Hatching`) while still inside the underground egg (`stage: 'dark'` or `'pip'`, `buried: true`, `inEgg: true`).
  2. Press `P` to open Photo Mode.
- **What happened**:
  - `photo.js:76` clamps the photo camera's `pos.y` to `groundHeight(x, z) + 0.05`, immediately teleporting the camera from inside the underground nest (`camY: 0.37`, `pY: 0.23`) up onto the surface beach (`camY: 2.13`).
  - Because `main.js:1145` renders Photo Mode via `this.post.render(0)` directly instead of `this.renderFrame()`, `hideWorld()` is skipped, exposing the surface beach (`beachVis: true`) while `buried` is still `true`.
  - Reproduced twice.
- **What should happen**:
  - Photo Mode should either be blocked while `this.buried` is true or clamp inside the underground nest chamber while continuing to call `hideWorld()`.
- **Suspected file and line**:
  - `src/ui/photo.js:76`, `src/main.js:521,1145`.
- **Screenshot**:
  ![Photo Mode camera popped above ground during Chapter 0 egg](bug-hunt/3b1_photo_in_egg.jpg)

---

### 7. [Medium] `WreckHunt.reset()` leaks 5 moon-jellyfish `Swarm` instances and `InstancedMesh`es on every shipwreck hunt reset

- **Severity**: Medium (unbounded scene/GPU resource leak across hunts and lives)
- **Exact steps**:
  1. Advance the shipwreck hunt to the song phase (`WreckHunt.beginSong()`, which calls `makeChoir()` and adds 5 single-jelly `Swarm`s via `game.jellies.addSwarm()`).
  2. Reset the hunt (`WreckHunt.reset()`, called when starting a new life, returning to title, or starting a new hunt in a room).
  3. Repeat.
- **What happened**:
  - `WreckHunt.reset()` clears `this.choir = []` without removing the 5 added swarms from `game.jellies.swarms` or their `InstancedMesh`es from `game.jellies.group` (`Jellies` has no `removeSwarm()` method). It also removes item/prize meshes from `this.group` without disposing their freshly created `thingGeo()` / `BoxGeometry` geometries.
  - Measured across two cycles: `jellies.swarms.length` and `jellies.group.children.length` grew `21 -> 26 -> 26` (leaked 5) and `26 -> 31 -> 31` (leaked 5 more). The leaked glowing moon jellies remain active in `Jellies.update()` and render permanently at the wreck bridge.
  - Reproduced twice.
- **What should happen**:
  - `Jellies` should expose a `removeSwarm(s)` method that removes the swarm from `this.swarms` and `this.group` (disposing its per-swarm buffers), and `WreckHunt.reset()` should remove all `choir` swarms and dispose its temporary item/prize geometries.
- **Suspected file and line**:
  - `src/chapters/wreckHunt.js:225,507-513`, `src/creatures/jellies.js:680-686`.

---

### 8. [Low] Field Guide (`G`) opens on top of the Title sky picker (`#beginning`) and Shell Designer (`#shellshop`) modals

- **Severity**: Low (overlapping full-screen modals)
- **Exact steps**:
  1. On the Title screen, click **"Begin her life"** (`#beginBtn`) to open `#beginning` ("How her life begins"), OR click **"Paint her shell"** (`#shellBtn`) to open `#shellshop`.
  2. Press `G`.
- **What happened**:
  - `main.js:509` calls `this.album.key(e)` before `this.shellshop.key(e) || this.begins.key(e)`, and `book.js:164` allows opening the Field Guide whenever `state === 'title'` without checking whether `#beginning` or `#shellshop` is already open.
  - The Field Guide opens directly over the active modal (`beginsOpen: true, albumOpen: true` and `shellOpen: true, albumOpen: true`), with both modals visible and stacked.
  - Reproduced twice for both modals.
- **What should happen**:
  - Pressing `G` should be ignored while `shellshop.open` or `begins.open` is true (or close the other title modal first).
- **Suspected file and line**:
  - `src/main.js:509-512`, `src/album/book.js:164`.
- **Screenshots**:
  ![Field Guide overlapping Beginning sky picker](bug-hunt/3a1_guide_over_beginning.jpg)
  ![Field Guide overlapping Shell Designer](bug-hunt/3a2_guide_over_shellshop.jpg)

---

### 9. [Low] `UI.setObjective()` 250ms timer race can leave a cleared objective stuck on screen

- **Severity**: Low (stale HUD text when objectives change or clear within 250ms)
- **Exact steps**:
  1. Start with `#hudObjective` empty (`textContent === ''`).
  2. Call `ui.setObjective('Find the reef')`.
  3. Within 250ms (e.g. 40ms later), call `ui.setObjective('')` to clear it.
  4. Wait 350ms.
- **What happened**:
  - Because `setObjective()` updates `o.textContent` only inside a 250ms `setTimeout` and never stores or cancels the timer handle, the second call sees `o.textContent === ''` (still the old empty text) and returns early at `if (o.textContent === text) return;`.
  - When the first timer fires 210ms later, it writes `'Find the reef'` with `opacity: 1`, leaving the cleared objective stuck on screen.
  - Reproduced twice (`domText: "Find the reef", opacity: "1"` on both runs).
- **What should happen**:
  - Track the pending target string separately from `o.textContent` and `clearTimeout` any pending transition before scheduling a new one.
- **Suspected file and line**:
  - `src/ui/ui.js:104-109`.

---

### 10. [Low] Clicking "Stuck?" in Chapters 1 or 2 teleports the player underground or onto dry sand before the passage cover closes

- **Severity**: Low (jarring 0.5s visual pop before chapter restart)
- **Exact steps**:
  1. In Chapter 1 (`The Run`) or Chapter 2 (`The Surf`), press `Escape` and click **"Stuck? Start this part again"** (`#stuckBtn`).
- **What happened**:
  - `unstick()` calls `P.placeAt(new THREE.Vector3(0, 0, 90), ...)` (Chapter 1: `y=0` is below the `y~2.3` dune surface behind the nest) or `P.placeAt(new THREE.Vector3(0, 0, 20), ...)` (Chapter 2: `z=20` is dry beach sand above the waterline) synchronously BEFORE `this.goto(i)` starts the chapter passage (`passStage: 'wait'`).
  - Reproduced twice in both Chapter 1 (`y: 2.29, z: 56.3 -> y: 0, z: 90`) and Chapter 2 (`y: 0, z: 20`).
- **What should happen**:
  - Let `goto(i, { hard: true })` or the `put` callback reposition the player while the screen is covered/faded out, instead of moving the turtle in plain sight before the cover closes.
- **Suspected file and line**:
  - `src/main.js:849-851`.

---

## Checks That Passed Cleanly (Part 1 Low & Part 3 Low)

- **Whole solo life (Low, Ch 0 -> Ch 7 -> Results)**: Completed cleanly with zero console errors, zero uncaught page errors, zero `NaN` positions/cameras, and zero HUD text overlaps.
- **Shipwreck & reef rock collisions (Part 3C)**: Swimming and turning into walls across 4 shipwreck rooms (`stokehold`, `boiler_room`, `engine_room`, `engine_room_casing`) produced `camInPlate: 0`, `playerInPlate: 0`, `stuckSteps: 0`. Pushing into 3 large reef boulders (`r ~ 3.1-3.2m`) kept player and camera outside the rock radii with no stuck or `NaN` states.
- **Window resize stress during play (Part 3D)**: Resizing across `800x450`, `320x240`, `1024x300`, and `480x270` kept WebGL `glErr: 0`, valid aspect ratio, and finite camera coordinates. (Shell Designer at `320x240` also stayed finite because CSS switches `.ss-box` to bottom-sheet layout with `boxTop: 91`.)

---

## Suspected / Unverified Findings (Guesses - Pending Part 2 Co-op & High-Tier Live Verification)

The following issues were found during the Part 4 code audit and have **not yet** been reproduced live in Chrome. They will be tested in Part 2 (two-window co-op) and moved to **Confirmed Bugs** only if reproduced twice:

1. **Co-op fast reload / tab replacement within 20s freezes partner for up to 66s** (`src/net/remotePlayer.js:34`, `src/main.js:378-379`, `worker/index.js:203,285`): If a player reconnects with a fresh `Net.seq = 0` while their partner still holds the existing `RemotePlayer` (same-`pid` `4001` replacement or unclean `1006` drop within the 20s `HOLD` window) and `last[0] < 1000`, `RemotePlayer.push()` drops all incoming position snapshots until `seq > last[0]` (up to ~66.7 seconds at 15 Hz).
2. **Co-op partner finishing life forcibly kicks the other player out of Mini Games (`TODAY`) and never resets `partnerDone`** (`src/net/coop.js:97-102`, `src/chapters/beginning.js:91`): `coop.js:101` calls `G.finish()` whenever `G.state === 'play' && !this.world.inFinale` without checking `G.chapterIndex < TODAY`, and `this.partnerDone = true` is never reset to `false` anywhere in the codebase.
3. **`BeachTraffic` host-in-Ch-0 starves guest on the beach** (`src/creatures/beachTraffic.js:42,46,94`): `BeachTraffic.lead` checks `this.game.net.isHost` instead of `G.world.leads`, so when the room host is still in Ch 0 while the guest is on the Ch 1 beach, neither window spawns beach traffic (ATVs/skimboarders).
4. **`RemotePlayer.dispose()` leaks 13 turtle materials per peer disconnect/rejoin** (`src/net/remotePlayer.js:114`, `src/player/turtleModel.js:485-505`): `dispose()` removes `model.group` from the scene but never disposes the 13 materials created by `makeTurtleMaterials(false)` and leaves them permanently referenced in module-level `T.tex[part].mats` arrays.
5. **Shell Designer ultra-short viewport (`box.top <= 0`) division by zero** (`src/ui/shelldesign.js:115-117`): At `320x240`, `.ss-box` had `boxTop: 91` so `D` stayed finite, but on an ultra-short window where the bottom sheet fills the full viewport height (`box.top <= 0`), `fh <= 0` would make `D = Infinity` or negative.
6. **`shellArt.js` shared painter Worker listener accumulation** (`src/paint/shellArt.js:106`): `prepareArt()` registers a new `message` listener on the module-level shared Worker without removing it.
