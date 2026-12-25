# For whoever builds the rare moments (group 3, C)

Read docs/design/group3.md, part C, and docs/design/builders.md (rules that cost the game dearly; how to test; how to be light on the machine). What is different here: this is not a game in the `play` frame. It lives in the free sea of the
day (and the night) at sea.

**Yours:** a new `src/today/magic.js` (class `Magic`), new files `src/today/magic-*.js`, `tools/magic-test.mjs`. The director calls `T.magic = new Magic(game)` once after the sea's models are loaded (make everything there, hidden: meshes,
materials, points, ribbons, textures; nothing is created later), `T.magic.enter({ night, ms, day })` in the dark as an outing begins, `T.magic.update(dt)` every frame of an outing while no game is on, `T.magic.quietly(true|false)` when a game
begins or ends, `T.magic.leave()` when the outing ends. Put these calls in yourself, marked `// [magic]`, in outing.js and today.js, as small as possible.

**The four**
1. *Glowing water* (nights). Every stroke leaves a line of blue green light in the water where the flipper tip went, and it hangs there and fades over 20 s: people will write to each other. Both turtles, and the dolphins, and faintly the fish that dart
   away. A dash is a bright burst. Keep still and you vanish. One Points or ribbon buffer written as a ring (a few entries a frame), age and fading in the shader, one draw call. Real plankton: a cold blue green, tiny sparks inside the line, modest
   (bloom!). It has to be readable as a letter from 15 away. The surface sparkles where she breaks it.
2. *Falling stars* (nights). At the surface, streaks across the sky, some faint, some with a tail that stays a second, coming in twos and threes over about three minutes from one point of the sky (Geminids in December, Perseids in August).
   One is no shooting star: it comes down, slower and brighter, 80 to 150 away, a flash and a pillar of spray, and it lies on the seabed and glows for 90 s. First there keeps it: a find (`game.treasures`: add nothing there, tell the director what you need).
   The real sky is drawn by a pass after the scene (src/world/skyfx.js): find out how something can be drawn in front of it before you design the streaks. She may be under water when it starts: light flickers through the surface, once, twice.
3. *Giant manta* (days). Twice as wide as the one that always laps the open water (src/creatures/fish.js), comes over the reef out of the blue and circles low. Tuck in underneath or behind the wing and she is carried along, faster than she can swim, for
   about 20 s, room for two; a dash or turning away lets go. It banks once, over the reef's edge, so they see each other against the light. Then it goes back into the blue. `swimSolo` in sealife.js.
4. *White whale* (days). A white Rice's whale, never nearer than 25. It passes once, slowly, at the edge of what can be seen, and looks at her. Its call comes first, 10 s before: low, far away, from its side.

**Rules**
- Never announced, never explained: no toast, no name, no fanfare, no word at all. They notice it themselves or they do not. The goal line and the day's list step aside while one is there.
- When: `enter` decides, from the odds in a block of numbers at the top of magic.js (short plain comments). Night moments belong to the Florida date (`T.florida`, src/today/florida.js; everybody who swims that night gets the same, however often they go
  in). Manta and whale belong to the visit; in a room the leading window rolls and tells the other (`N.setShared`, one small record), and both see the same thing at the same place at the same time (the room's clock `N.now()`).
  After 12 visits with nothing the odds double, quietly; the white whale comes for certain by the 80th visit (localStorage).
- A moment begins 60 to 180 s into the visit, only with no game and no words on the screen, and within 30 degrees of where she looks (or swims).
- Afterwards the field guide knows (src/album/): a page with the name, the date and who met it, and one print taken by itself at the best second (`G.album.keep`, see src/play/play.js for how a print is taken without a hitch). Until then a dark shape
  without a name. Four entries, in a balanced row.
- For tests: `?magic=glow|stars|manta|whale` makes it certain and starts it after 8 s. `?florida=2026-12-25T02:00Z,0,5,60&night` is a full moon, `2027-01-08T02:00Z,0,0,55&night` no moon at all.
- Alone and together, and survive one of them leaving.
