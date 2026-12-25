# For whoever builds one of the games

You own `src/play/games/<your game>.js`, your own block in `src/play/tune.js`, and any NEW file you add under `src/play/` with your game's name in it. Nothing else: main.js, the
player, the camera, net, quality, play.js, kit.js and the stylesheet are the director's. Need a hook there? Write it down in your report and work round it for now (a game may add its own
<style> element from its own file for its own widgets, class names starting with its id).

Setting up a worktree: `ln -s /Users/devontounjian/Sites/turtle_game/node_modules node_modules` (never commit it: `git add` files by name). Build with `npx vite build`. Run the game with its room server on your own
port: `npx --yes wrangler@latest dev -c wrangler.next.jsonc --port <yours> --inspector-port <yours+100>` in the background; stop only that process, by its pid. Test: `node tools/play-test.mjs http://localhost:<port> <id> solo|pair|all` (screenshots in
`.shots/play-<id>/`; LOOK at them with the Read tool, they are how you judge the picture). Straight into your game: `/?ch=8&play=<id>&nolock&mute&q=medium` (window.game is there; `game.play.cur` is your game). Always
`nolock` or `mute`: tests are silent. Never deploy, never push, never touch another branch or process. Do not measure frame rates; the director does that.
Be light on the machine. Every command that opens a browser goes through the queue, so that one graphics test runs at a time: `node /Users/devontounjian/Sites/turtle_game/tools/turn.mjs node tools/play-test.mjs ...` (it waits its turn and
closes what is left open). No browser stays open between tests. Logic and balance: a small window (640 x 400), pixel ratio 1, `q=low`; bigger only for pictures you mean to look at. Stop your room server when you are finished.

The world: +x north, +y up, +z east. The Gulf is toward -z, the surface is y = 0 with waves (`surfaceHeight(x, z, time)` in world/water.js), the seabed is `groundHeight(x, z)` in world/terrain.js. The reef runs from
z = -80 to -420 (bed about 6 to 14 deep), kelp to -720 (to 30 deep), open water beyond, wreck near (-14, -584). Reef garden round (-12, -200): keep 25 clear of it. Rocks and coral heads are colliders
(world/colliders.js: `resolve(pos, r)`, `clearLine(a, b, r)`, and a list you can read). A grown turtle is about 2 long (`P.size`), swims 8 a second in a game (`P.fair`), dashes to about 16 for 0.6 s, turns 1.95 rad/s, has lots of
glide. She sees 40 to 60 units under water. `P.placeAt(pos, yaw, 'swim')` puts her somewhere; heading (sin yaw, 0, cos yaw). `P.mod` speed, `P.turnMod` turning, `P.dashRest` seconds between dashes, `P.dashCD`
(set it high for no dash), `P.ext` a force for one frame, `P.vel`, `P.control = false` takes her out of the player's hands, `P.visible`, `P.airHook = (dt, P) => {}` turns her in the air yourself, `P.spinT = 0.9` one happy roll.
The camera: `game.rig.override = { pos: Vector3, look: Vector3, fov, follow, lambda }` or null; `game.rig.distScale`; `game.rig.shake(0..1)`.
The partner is `play.other` (a RemotePlayer: pos, vel, yaw, pitch, visible; about 0.1 s in the past, may be null for some seconds if her line drops). Judge a touch on the screen of whoever does the touching, tell the other
with `play.send(kind, data)` (arrives in `on(kind, data, from)`), let `play.lead` settle ties and everything that is not a turtle, and stream that with `pack()` / `apply(d)` (small arrays of rounded numbers).
Particles: `game.particles.bubbles|glow|splash|sand` with `.burst(pos, n, speed, life, size, color, up)` and `.spawn(...)`. Sound: `game.audio` (`if (A.ready)`, `A.now`, `A.tone(t, type, f0, f1, dur, vol)`,
`A.noiseHit(t, dur, filter, f0, f1, vol, q)`, `A.pluck(t, freq, vol)`, and pop, whistle, flump, topple, chirp, dolphin, splash...). On screen: `play.score(a, b, mid)`, `play.say(text, 'good'|'bad', ms)`, `play.keyHint('<b>E</b> Ink')`,
`play.pin(i, pos, label, color)`, `play.tint(slot)`, `play.name(slot)`, `play.lens.throw('ink'|'water', sec)`, `play.record(id, value, low)`, `play.keep(id, any)` / `play.best[id]`, `play.snap(caption)`; `LightRing` in kit.js.
Read play.js top to bottom before you start: the comment at the top is the contract.

Rules that cost the game dearly when they were broken
- Never add, remove or hide a light. Emissive colour and additive meshes instead.
- Everything you will ever draw is made in the constructor (hidden, added to `game.scene`) and reused every round. Nothing is created, compiled or loaded during play. No allocation of geometry, materials or textures after that; no
  per-frame `new` in loops you can avoid. Budget: under 40 draw calls and 120 thousand triangles for the whole game, no full-screen transparent layers.
- Additive glow must be modest: the picture goes through bloom and tone mapping, and anything near white blows out.
- Keep `game.rig.override` null while she is steering.
- Both windows must agree on who won: only the lead calls `play.finish(res)`.
- `alone()` must leave a game that can be finished; `stop()` must leave no trace.

What it should be
- Two people who love each other are trying to beat each other. Every action gets an answer in movement, sound and picture, at once. The funny thing should happen by itself, in the first minute, without reading.
- One goal on the screen. Few words, each one plain. No em dashes anywhere, no full stop at the end of a line of display text, no exclamation marks in a row. Never "her/she" for the player reading it: say "you", names, or nothing.
- Real animals and a believable sea: no cartoon colours, no floating arcade shapes. Light, bubbles, animals, plants.
- Every number that decides how it feels goes in your block of tune.js with a short comment, in plain words.
- Give the game a `robot(dt)` that plays it crudely through the same path a person uses (set `game.input.keys` / `pressed`, `P.aimYaw`, `P.aimPitch`), so the tests can play whole rounds, two against each other, and vary it so rounds
  are not all the same. Use it to check the balance over many rounds and report the numbers (length of a round, how often each side wins, how often each thing happens).
- Comments in the style of the code around you: say why, briefly.

When done: commit in your worktree on its branch (only your files; message in plain words, ending with the line `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`), and report in under 350 words: the branch name and commit, what is in, what you changed from the design and why,
test results as they were, balance numbers, hooks you want from the director, what is a guess, what looks weakest. No em dashes.

# Group 2: what is new for you
Your design is in docs/design/group2.md (after the critic: * marks what it changed). A stub of your game is in `src/play/games/<id>.js`, registered in play.js already and marked `soon: true`: it shows nowhere, but `/?ch=8&play=<id>&nolock&mute&q=medium`
goes there, and `&soon` shows it on the title and in the T menu. Leave `soon: true` in: the director takes it out. Your numbers go in your block of tune.js. New files of your own under `src/play/` with your game's name in it are fine.
Read the new part of the comment at the top of play.js (`static World`, `play.door`, `play.x`, `meta.own`, `static asks`, `play.badge`, `card().find`, `card().again`).
- **What stays for good** goes into `game.home` (src/net/home.js, read its top comment): in the room for two, in the browser for one, the same calls. Records are small. Wait for `home.ready` before drawing from it, and follow
  changes with `home.on('yourid.', fn)`: they may come from the other window, or all at once (`k === '*'`) when a room opens or closes. Names of your records begin with your id and a point.
- **Finds**: `game.treasures` (src/play/treasures.js): 24 things with models (`make(id)`), pictures (`icon(id)`), a chest (`have`, `count`, `give`, `spend`), `roll(random, { kind, rare })`. Every round's card gives one by itself.
- **Hats**: `game.hats` (src/play/hats.js): ten, `make(id)`, `wear(slot, id, why)` puts one on somebody's head until tomorrow in both windows, `on(slot)`. They really are drawn on the turtle's head, so use them.
- **Your World** (`static World` class): made once, after the sea's models are loaded and before anything is played, so it may use them; hidden or far away it must cost nothing (switch groups off by distance), no lights, no allocation per
  frame. It runs in a life too: nothing of yours may get in the way there. `play.door(...)` puts an E beside a spot in the free sea.
- Models there are: `Assets.model('fish_large')` and so on (public/assets/models; see src/creatures/ for how fish, mammals and crabs are loaded, drawn and animated; `src/creatures/crabs.js`, `src/creatures/whale.js`, `src/creatures/fish.js`).
  Reuse them. Anything new is made in code, and must look like the animal it is, not like a toy: study a real one, shape it from smooth lathed or bent geometry, give it the game's own `std()` material with a pattern in the shader. Look at it close up.
- Tests: `node tools/play-test.mjs http://localhost:<port> <id> solo|pair|all`. Add your own test in `tools/<id>-test.mjs` for what is special to you (what is kept, both windows seeing the same, somebody leaving in the middle).
- Two graphics tests never run at once: always `node /Users/devontounjian/Sites/turtle_game/tools/turn.mjs [--max min] node ...`. While you wait for your turn, read or write code.
- The words: they are the joke as often as the picture is. Short, dry, kind. Never explain a joke. Nothing longer than twelve words at a time while somebody is swimming.
