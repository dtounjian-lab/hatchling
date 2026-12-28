READY

# Hatchling Bug Hunt Report

- **Tested commit**: `63941f9` (`origin/next`)
- **Branch**: `gemini/bug-hunt`
- **Environment**: Headless Chrome (WebGL2 SwiftShader software renderer; frame rates and software rendering slowness are excluded).
- **Known/open items excluded**: Items already tracked in `PROGRESS.md` (open tracks 8-12, breaking wave hard edge, Low water color/clouds, dots on lens, log on straight way up nesting beach, reef wait silence, wreck flat-against-wall lens overlap, stippled sea fans, cove stone gaps, sweep plants) are omitted.

## Test Coverage Summary

- [x] **Part 1 (Low & High)**: Whole solo life from egg (Ch 0) through Ch 1, 2, 3, 4, 5, 6, 7 to Results on **Low** (`Myakka's life, complete`, 108 eggs, 44 hatchlings, 0 console/page errors) and **High** (`Nokomis`, Ch 0-7 + nesting finale, 108 eggs, 44 hatchlings, 0 console/page errors; also tested runtime `changeQuality('low')`).
- [x] **Part 2 (Two-window co-op)**: Two Chrome windows connected to a local room server running `worker/index.js`'s `Room` Durable Object (`ws://127.0.0.1:8789`): world sync, caught isolation, fast reconnect/reload, clean disconnect/rejoin, partner finishing while partner is in Mini Games, and beach traffic lead ownership.
- [x] **Part 3 (Break-it)**: Coral/reef rocks and shipwreck room stuck/camera push-through checks, bad-moment keys (`P`, `G`, `Escape`), Pause + "Stuck?", window resize stress, and valid/malformed `localStorage` saves.
- [x] **Part 4 (Code audit)**: Audited `src/main.js`, `src/flow/`, `src/net/`, `worker/index.js`, `src/chapters/`, `src/ui/`, `src/album/`, `src/player/`, `src/creatures/`, `src/world/`, and `src/play/` for crashes, resource leaks, and two-player drift.

---

## Confirmed Bugs (Reproduced Twice)

Every bug below was reproduced at least twice in headless Chrome against commit `63941f9`. Ordered from worst to mildest.

### 1. [High] Chapter 3 Caught + Pause + "Stuck?" soft-locks the Caught overlay and death camera over the live player

- **Severity**: High (gameplay soft-lock, broken camera, stolen controls)
- **Exact steps**:
  1. Reach Chapter 3 (`Growing Up`) and get caught by a predator (e.g. shark) so the Caught choice overlay (`The shark took ...`) is open.
  2. Press `Escape` to open the Pause menu on top of the Caught overlay.
  3. Click **"Stuck? Start this part again"** (`#stuckBtn`).
- **What happened**:
  - `unstick()` calls `this.resume()`, sets `P.control = true`, calls `this.chapter.onDeath()` (respawning the turtle alive in open water and showing the `Open water` toast), and returns early without calling `this.caught.close(true)` or `this.goto(3)`.
  - The Caught overlay (`#caught.show`, `body.caught`) remains stuck on screen, `game.rig.override` stays permanently locked to `game.caught.me.cam` (staring at the old Caught scene while the live turtle swims blind off-screen), and `caught.key()` keeps stealing `ArrowLeft`, `ArrowRight`, `Space`, and `Enter`.
  - Reproduced twice (`caughtOn: true`, `caughtVis: true`, `alive: true`, `ctrl: true`, `rigOverrideIsCaught: true`; player swam ~2.3m off-screen when holding `W`).
- **What should happen**:
  - Clicking "Stuck?" should close any active Caught state (`this.caught.close(true)`) and clear `rig.override` before respawning.
- **Suspected file and line**:
  - `src/main.js:841-852` (`unstick()` returns early on line 848 for `i === 3` without closing `this.caught`), `src/flow/caught.js:93,269-270`.
- **Screenshot**:
  ![Chapter 3 Caught overlay stuck after Stuck?](bug-hunt/3b3_caught_pause_stuck_ch3.jpg)

---

### 2. [High] Co-op: fast reload or second-tab reconnect within 20s drops all position updates for up to 66 seconds, freezing the partner

- **Severity**: High (severe two-player desync / partner frozen in place for up to 66.7s)
- **Exact steps**:
  1. Connect two players (P1 and P2) in the same room and play for ~15-60 seconds so P1's snapshot counter `Net.seq` is between ~200 and 999 (below 1000).
  2. Trigger a fast reconnect with a fresh page/session (`Net.seq = 0`, fresh `sid`, same `pid`) while P2 still holds P1's existing `RemotePlayer` (either opening the room link in a second tab, hitting `worker/index.js:203` `4001 replaced`, or reloading within the 20s `HOLD` window after an unclean `1006` network drop).
  3. Move P1 for several seconds while P1 sends live snapshots (`seq: 1..30`).
- **What happened**:
  - Because `bindNet()`'s `N.on.join` (`src/main.js:378-379`) finds the held `RemotePlayer` (`here`) and returns early (`here.away = 0; return;`), `here.buf` still holds the old pre-reload `last[0]` (e.g. `250..420`).
  - `RemotePlayer.push()` (`src/net/remotePlayer.js:34`) executes `if (last && s[0] <= last[0] && s[0] > last[0] - 1000) return;`. Every incoming snapshot `s[0] = 1, 2, ...` is silently dropped until `s[0] > last[0]` (up to 999 snapshots / 66.7 seconds at 15 Hz).
  - Reproduced twice across two Chrome windows connected to `worker/index.js`: Run 1 (`pre_p2_last_seq: 395`, P1 sent `seq: 1..28`, P2 `lastSeq` stayed frozen at `395`, `stale: 1.75s`); Run 2 (`pre_p2_last_seq: 275 / 420`, P1 sent `seq: 1..29`, P2 `lastSeq` stayed frozen at `275 / 420`, `stale: 1.70s`).
- **What should happen**:
  - Clear `here.buf.length = 0` (and reset `here.stale = 0`) in `N.on.join` when a peer rejoins an existing `RemotePlayer`, so snapshots starting from `seq = 0` are accepted immediately.
- **Suspected file and line**:
  - `src/net/remotePlayer.js:34`, `src/main.js:378-379`, `worker/index.js:203,285`.

---

### 3. [High] Co-op: one player finishing their life forcibly kicks the other player out of Mini Games (`TODAY`) and `partnerDone` never resets for a second life

- **Severity**: High (forcibly aborts partner's Mini Games session and breaks second-life room rejoin UI)
- **Exact steps**:
  1. Connect two players (P1 and P2) in a co-op room.
  2. Have P2 leave for Mini Games (`TODAY`, chapter 8, e.g. via Caught -> "Mini games").
  3. Have P1 finish their life (`game.finish()`, sending the `done` event to the room).
  4. Next, have P1 start a second life (`ch: 1`) while P2 returns to the Title screen.
- **What happened**:
  - Part A: `coop.js:101` checks only `if (G.state === 'play' && !this.world.inFinale)` without checking `G.chapterIndex < TODAY`. When P1 finishes, P2 is forcibly kicked out of Mini Games (`ch: 8`) onto the `"<name>'s life, complete"` Results screen (with the Mini Games selection UI still bleeding behind the Results overlay). Reproduced twice (`state: 'results', ch: 8, partnerDone: true, resVis: true`).
  - Part B: `coop.js:99` sets `this.partnerDone = true`, and `partnerDone` is **never reset to `false`** anywhere in the codebase. When P1 starts a second life (`partnerOut: true, sharedCh: 1`) and P2 is on the Title screen, `beginning.js:91` (`!G.coop.partnerDone`) permanently returns `""`, so `#beginBtn` stays `"Begin her life"` instead of switching to `"Join <name>"`. Reproduced twice.
- **What should happen**:
  - Ignore `done` auto-finish when the local player is in `TODAY` (`G.chapterIndex >= TODAY`), and reset `this.partnerDone = false` when a new life starts or a partner starts a new chapter (`ch < 7`).
- **Suspected file and line**:
  - `src/net/coop.js:97-102`, `src/chapters/beginning.js:91`.
- **Screenshot**:
  ![Mini Games UI bleeding behind forced Results screen](bug-hunt/2e_p2_kicked_results.jpg)

---

### 4. [High] Pausing and clicking "Stuck?" during the Chapter 7 Nesting finale leaves an orphaned coroutine spawning hatchlings into the restarted chapter

- **Severity**: High (corrupted chapter state, stray hatchlings, inflated stats)
- **Exact steps**:
  1. In Chapter 7 (`Nesting`), dig, lay, and cover the nest so `Nesting.finale()` enters the eruption stage (`stage === 'finale'`).
  2. Press `Escape` to open Pause and click **"Stuck? Start this part again"** (`#stuckBtn`).
  3. Wait while Chapter 7 restarts into `stage === 'crawl'`.
- **What happened**:
  - `Nesting.finale()` checks `if (G.chapter !== this) return;` only once at line 233 (before the sand-burst, hatchling-spawn, and 14-second sleep loops). Lines 238-255 have no exit guard.
  - The orphaned `finale()` coroutine keeps running after "Stuck?", spawning ~42 extra hatchlings, bursting sand, playing audio, inflating `G.stats.hatchlings` by +44 per restart (`90 -> 132`, then `134 -> 176` across two runs), and later showing `"And so the ocean begins again"` in the restarted chapter.
  - Reproduced twice.
- **What should happen**:
  - Check `if (G.chapter !== this) return;` after every `await` in `Nesting.finale()` so restarting or leaving Chapter 7 cancels the coroutine cleanly.
- **Suspected file and line**:
  - `src/chapters/nesting.js:238-255`.

---

### 5. [High] `Game.remembered()` accepts malformed `localStorage` saves (`ch: 2.5` crashes `change()`; non-numeric `g` poisons `player.size` with `NaN`)

- **Severity**: High (uncaught `TypeError` crash / `NaN` physics on corrupted save data)
- **Exact steps**:
  1. Store a malformed `hatchling.at` entry in `localStorage` with a recent `when` and valid `sp`:
     - Case A: `{"ch": 3, "g": "abc", "sp": "loggerhead", "when": <now>}`
     - Case B: `{"ch": 2.5, "g": 0.2, "sp": "loggerhead", "when": <now>}`
  2. Load the save via `Game.remembered()` / `carryOn()`.
- **What happened**:
  - `Game.remembered()` checks `m.ch >= 1 && m.ch < TODAY` (accepting non-integers like `2.5`) and never validates `m.g`.
  - Case A: `player.growth` becomes `"abc"` and `player.size` becomes `NaN`.
  - Case B: `change(2.5)` looks up `CHAPTERS[2.5]` (`undefined`) and throws `TypeError: CHAPTERS[i] is not a constructor`, aborting `goto()` with `frozen = true` and `travelTo = 2.5`.
  - Reproduced twice for both cases. (Valid integer saves like `ch: 3` and `ch: 5` loaded cleanly.)
- **What should happen**:
  - Require `Number.isInteger(m.ch)` and `Number.isFinite(m.g)` (clamped to `0..1`) in `Game.remembered()`.
- **Suspected file and line**:
  - `src/main.js:335-340`.

---

### 6. [Medium] Co-op: `BeachTraffic` checks `net.isHost` instead of `world.leads`, starving ATVs and skimboarders when the host is in Chapter 0 and the guest is on the beach

- **Severity**: Medium (two-player world drift / missing beach hazards for guest)
- **Exact steps**:
  1. Connect two players in a room. Keep the room host (`slot: 0`, `net.isHost === true`) in Chapter 0 (`Hatching`, underground) while the guest (`slot: 1`, `net.isHost === false`) is on the beach in Chapter 1 (`The Run`).
  2. Wait several seconds on the guest window while both sockets stay open.
- **What happened**:
  - `World.decide()` correctly hands beach world leadership to the guest (`guest.world.leads === true`).
  - However, `BeachTraffic.lead` (`src/creatures/beachTraffic.js:42`) returns `this.game.net.isHost` instead of `this.game.world.leads`.
  - On the host, `traffic.lead === true` but `traffic.open === false` (in Ch 0), so `schedule()` returns early (`nextDrive: 0, nextSkim: 0`). On the guest, `traffic.lead === false`, so `schedule()` also returns early (`nextDrive: 0, nextSkim: 0`). Neither window spawns ATVs or skimboarders until the host exits Chapter 0.
  - Reproduced twice with both sockets open (`host: { ch: 0, isHost: true, open: false, lead: true, nextDrive: 0, nextSkim: 0 }`, `guest: { ch: 1, isHost: false, lead: false, worldLeads: true, nextDrive: 0, nextSkim: 0 }`).
- **What should happen**:
  - `BeachTraffic.lead` should delegate to `this.game.world.leads` so whoever leads the beach world schedules beach traffic.
- **Suspected file and line**:
  - `src/creatures/beachTraffic.js:42,94-97`.

---

### 7. [Medium] Losing pointer lock (or pressing Escape) in Photo Mode opens Pause over Photo Mode and blocks `P` from closing Photo Mode

- **Severity**: Medium (overlapping UI modals and broken toggle key under normal pointer lock)
- **Exact steps**:
  1. Play normally with pointer lock active (`hadLock === true`, without `?nolock`).
  2. Press `P` to open Photo Mode (`photo.on === true`).
  3. Trigger pointer-lock release (press `Escape` / Alt-Tab), firing `input.onLockChange(false)`.
  4. Press `P` to exit Photo Mode.
- **What happened**:
  - `input.onLockChange(false)` (`src/main.js:534`) checks `!this.paused && !this.caught.on` but omits `!this.photo.on`, immediately opening the Pause modal on top of Photo Mode (`photoOn: true, paused: true, pauseVis: true, photoBar: true`).
  - Pressing `P` does nothing because `main.js:521` blocks `photo.toggle()` while `this.paused` is true.
  - Reproduced twice.
- **What should happen**:
  - Ignore pointer-lock loss while `this.photo.on` is true (or exit Photo Mode inside `pause()`).
- **Suspected file and line**:
  - `src/main.js:521-523,532-535`.
- **Screenshot**:
  ![Pause menu overlapping Photo Mode toolbar](bug-hunt/3b4_photo_plus_pause.jpg)

---

### 8. [Medium] Pressing `P` (Photo Mode) during a solo chapter passage freezes the transition cover and unhides the HUD on exit

- **Severity**: Medium (broken chapter transition cover, FOV, and HUD state)
- **Exact steps**:
  1. In solo play, trigger a chapter passage (e.g. Chapter 0 -> Chapter 1).
  2. While `passage.on === true` and `body.passing` is active, press `P` to enter Photo Mode.
  3. Press `P` again to exit Photo Mode.
- **What happened**:
  - `main.js:521` permits Photo Mode mid-passage. `loop()` calls `passage.hurry()`, which returns early when solo (`!this.paired`), leaving the cover frozen (`passOn: true, stage: 'lead', coverOn: true`).
  - Photo Mode records the warped passage FOV (`fov0: 73.9 / 74.0`) as its restore target.
  - Exiting Photo Mode calls `ui.showHUD(true)` unconditionally, unhiding `#hud` (`hudHidden: false`) while the passage is still active (`passOn: true, passingCls: true`).
  - Reproduced twice.
- **What should happen**:
  - Disable Photo Mode while `this.passage.on` is true.
- **Suspected file and line**:
  - `src/main.js:521,1142`, `src/flow/passage.js:251-252`, `src/ui/photo.js:33-58`.
- **Screenshot**:
  ![Photo Mode entered mid-passage](bug-hunt/3b2_photo_mid_passage.jpg)

---

### 9. [Medium] Pressing `P` (Photo Mode) inside the Chapter 0 underground egg pops the camera out onto the surface beach

- **Severity**: Medium (breaks underground hatching scene and exposes unhidden surface beach)
- **Exact steps**:
  1. Start Chapter 0 (`Hatching`) while buried inside the egg (`buried: true, inEgg: true`, `pY: 0.23, camY: 0.37`).
  2. Press `P` to open Photo Mode.
- **What happened**:
  - `photo.js:76` clamps `pos.y` to `groundHeight(x, z) + 0.05`, immediately popping the camera onto the surface beach (`camY: 2.13`).
  - `main.js:1145` renders Photo Mode via `this.post.render(0)` instead of `this.renderFrame()`, bypassing `hideWorld()` and showing the surface beach (`beachVis: true`) while `buried` is still `true`.
  - Reproduced twice.
- **What should happen**:
  - Disable Photo Mode while `this.buried` is true (or keep the camera inside the chamber with `hideWorld()` active).
- **Suspected file and line**:
  - `src/ui/photo.js:76`, `src/main.js:521,1145`.
- **Screenshot**:
  ![Photo Mode camera popped above ground during Chapter 0 egg](bug-hunt/3b1_photo_in_egg.jpg)

---

### 10. [Medium] `WreckHunt.reset()` leaks 5 moon-jellyfish `Swarm` instances and `InstancedMesh`es on every hunt reset

- **Severity**: Medium (unbounded GPU/scene leak across repeated shipwreck hunts or new lives)
- **Exact steps**:
  1. Advance the shipwreck hunt to the song stage (`WreckHunt.beginSong()`, which calls `makeChoir()` and adds 5 `Swarm`s via `game.jellies.addSwarm()`).
  2. Call `WreckHunt.reset()` (triggered on new life, return to title, or room hunt restart).
  3. Repeat.
- **What happened**:
  - `WreckHunt.reset()` sets `this.choir = []` without removing the 5 swarms from `game.jellies.swarms` or their `InstancedMesh`es from `game.jellies.group` (`Jellies` has no `removeSwarm()` method), and removes `it.mesh` / `this.prize` without disposing their freshly built geometries.
  - Reproduced twice: `jellies.swarms.length` and `jellies.group.children.length` grew `21 -> 26 -> 26` (+5 leaked) and `26 -> 31 -> 31` (+5 more leaked). The leaked glowing moon jellies remain active in `Jellies.update()` and stack at the wreck bridge.
- **What should happen**:
  - Add `Jellies.removeSwarm(s)` to detach and dispose swarm buffers, and call it for all `choir` entries in `WreckHunt.reset()` while disposing temporary item/prize geometries.
- **Suspected file and line**:
  - `src/chapters/wreckHunt.js:225,507-513`, `src/creatures/jellies.js:680-686`.

---

### 11. [Medium] `RemotePlayer.dispose()` leaks all 13 turtle materials on every co-op peer disconnect and rejoin

- **Severity**: Medium (GPU material/shader memory leak across peer reconnects)
- **Exact steps**:
  1. Connect two players in a co-op room so P1 creates a `RemotePlayer` (which calls `makeTurtleMaterials(false)`, creating 13 materials: 5 shells, 2 heads, 1 body, 4 flippers, 1 eye).
  2. Have P2 leave cleanly (`game.net.close()`), causing P1 to call `game.drop(rp)` -> `rp.dispose()`.
  3. Have P2 rejoin and repeat.
- **What happened**:
  - `RemotePlayer.dispose()` (`src/net/remotePlayer.js:114`) only executes `this.game.scene.remove(this.model.group);`. None of the 13 materials in `this.model.mats` have `.dispose()` called (`disposedMats: 0` out of `13` across both runs), and they remain permanently referenced in the module-level `T.tex[part].mats` arrays in `src/player/turtleModel.js`.
  - Reproduced twice (`matCount: 13`, `disposedMats: 0` on both drop cycles).
- **What should happen**:
  - `RemotePlayer.dispose()` should dispose all 13 per-instance materials in `this.model.mats` and remove them from `T.tex[part].mats`.
- **Suspected file and line**:
  - `src/net/remotePlayer.js:114`, `src/player/turtleModel.js:485-505`.

---

### 12. [Low] Field Guide (`G`) opens on top of the Title sky picker (`#beginning`) and Shell Designer (`#shellshop`) modals

- **Severity**: Low (overlapping full-screen modals)
- **Exact steps**:
  1. On the Title screen, open either `#beginning` ("Begin her life") or `#shellshop` ("Paint her shell").
  2. Press `G`.
- **What happened**:
  - `main.js:509` routes keys to `this.album.key(e)` before `this.shellshop.key(e) || this.begins.key(e)`, and `book.js:164` allows opening the Field Guide in `state === 'title'` without checking `!shellshop.open && !begins.open`. Both modals remain open and visually stacked.
  - Reproduced twice for both `#beginning` and `#shellshop`.
- **What should happen**:
  - Ignore `G` while `shellshop.open` or `begins.open` is true (or close the active title modal first).
- **Suspected file and line**:
  - `src/main.js:509-512`, `src/album/book.js:164`.
- **Screenshots**:
  ![Field Guide overlapping Beginning sky picker](bug-hunt/3a1_guide_over_beginning.jpg)
  ![Field Guide overlapping Shell Designer](bug-hunt/3a2_guide_over_shellshop.jpg)

---

### 13. [Low] `UI.setObjective()` 250ms timer race can leave a cleared objective stuck on screen

- **Severity**: Low (stale HUD objective text when updated/cleared within 250ms)
- **Exact steps**:
  1. Start with `#hudObjective` empty (`textContent === ''`).
  2. Call `ui.setObjective('Find the reef')`.
  3. Within 250ms (e.g. 40ms later), call `ui.setObjective('')` to clear it.
  4. Wait 350ms.
- **What happened**:
  - Because `o.textContent` is only updated inside the 250ms `setTimeout` and the timer handle is never cancelled, the second call sees `o.textContent === ''` and returns early. When the first timer fires, it sets `o.textContent = 'Find the reef'` with `opacity: 1`.
  - Reproduced twice (`domText: "Find the reef", opacity: "1"`).
- **What should happen**:
  - Track the pending objective string separately from `o.textContent` and `clearTimeout` any in-flight fade timer.
- **Suspected file and line**:
  - `src/ui/ui.js:104-109`.

---

### 14. [Low] Clicking "Stuck?" in Chapters 1 or 2 teleports the player underground or onto dry sand before the passage cover closes

- **Severity**: Low (brief jarring visual pop before restart cover)
- **Exact steps**:
  1. In Chapter 1 (`The Run`) or Chapter 2 (`The Surf`), press `Escape` and click **"Stuck? Start this part again"** (`#stuckBtn`).
- **What happened**:
  - `unstick()` calls `P.placeAt(new THREE.Vector3(0, 0, 90), ...)` (Chapter 1: `y=0` is underground beneath the `y~2.3` dunes) or `P.placeAt(new THREE.Vector3(0, 0, 20), ...)` (Chapter 2: dry beach sand) synchronously before `this.goto(i)` closes the passage cover (`passStage: 'wait'`).
  - Reproduced twice in both Chapter 1 (`y: 2.29, z: 56.3 -> y: 0, z: 90`) and Chapter 2 (`y: 0, z: 20`).
- **What should happen**:
  - Reposition the player inside the `put` callback / under the cover of `goto(i)` instead of moving the turtle in plain sight before the cover closes.
- **Suspected file and line**:
  - `src/main.js:849-851`.

---

## Checks That Passed Cleanly

- **Whole solo life on Low and High (Ch 0 -> Ch 7 -> Results)**: Zero console errors, zero uncaught page errors, zero `NaN` positions/cameras, zero HUD text overlaps on Low and High.
- **Two-player Caught independence (Part 2B)**: When P1 was caught by a gull on the beach, P2 remained in `state: 'play'` with `control: true`, `paused: false`, and crawled `3.92m` freely while P1 chose "Go on as sister" (`Enter`) and recovered cleanly.
- **Two-player sync & clean reconnect (Part 2A / 2D)**: Two windows synced partner positions accurately (`0.01m` error on Ch 1), and clean disconnect/rejoin recovered cleanly without ending the remaining player's game.
- **Shipwreck & reef rock collisions (Part 3C)**: Testing 4 shipwreck rooms (`stokehold`, `boiler_room`, `engine_room`, `engine_room_casing`) produced `camInPlate: 0`, `playerInPlate: 0`, `stuckSteps: 0`. Pushing into 3 large reef boulders (`r ~ 3.1-3.2m`) kept both turtle and camera outside rock radii with no stuck or `NaN` states.
- **Window resize stress during play (Part 3D)**: Resizing across `800x450`, `320x240`, `1024x300`, and `480x270` kept WebGL `glErr: 0`, valid aspect ratio, and finite camera coordinates.

---

## Suspected / Unverified Findings (Guesses)

The following items were spotted in code audit only and were **not** reproduced live in headless Chrome:

1. **Shell Designer division by zero on ultra-short viewports (`box.top <= 0`)** (`src/ui/shelldesign.js:115-117`): At `320x240`, `.ss-box` switched to bottom-sheet layout with `boxTop: 91`, keeping `D` finite. However, on an ultra-short window where the bottom sheet covers the full viewport height (`box.top <= 0`), `fh = low ? box.top : H` becomes `<= 0`, which would make `D = Math.max(..., (size * 0.84) / (tan * (fh / H)))` evaluate to `Infinity` or a negative value and poison the camera position.
2. **Shared shell-painter Worker listener accumulation** (`src/paint/shellArt.js:106`): `prepareArt()` adds a `message` event listener to the module-level shared painter Worker without removing it on completion.
3. **Camera collider resolution order near overlapping wreck plates and reef boulders** (`src/player/cameraRig.js:339,358,368`): `resolveColliders()` runs after the wreck plate solid check (`this.solid`) and the seabed height clamp (`gh`), so in a tight corner where a reef boulder overlaps a wreck hull plate or the seabed, `resolveColliders()` could theoretically push the camera back into a plate or below the seabed (did not occur in the 4 shipwreck rooms tested in Part 3C).
