# How the sounds measure (tools/sound.mjs)

Every sound is made by code (`src/audio/audio.js`, `src/creatures/deepSound.js`, the `sound()` of each game). `node tools/sound.mjs` plays them through that same code and
the same chain into memory, weighs them and writes a WAV of each to `.shots/sound/`. Nothing is played aloud and no window opens. It takes about a minute. `tools/sound-stage.js` holds the list:
a new sound belongs in it. Lines that are quoted from the middle of a game are compared with the source every time, and the tool complains when they no longer match.

- **Loudness**: BS.1770, the loudest 0.4 s. **On a laptop**: the same with everything under 200 Hz taken away, because its small speakers have next to nothing there.
- **True peak**: also between the samples. Above 0 it clips.
- **2.5 to 6 kHz**: how loud only that band gets. It is where a sound turns sharp. Under -30 is soft, the old wave on the beach is -29.
- `--late 0.008` starts every note 8 ms after its time, as on a busy laptop. `--long 60` plays an hour and counts what is left behind.

## What was wrong, and is not any more (2026-12-26)

| | before | after |
|---|---|---|
| A spike of raw noise one sample long before a hit that starts a little later than "now" (every bump, every fall into the sand, a star that falls in: the first version of the game had it already) | up to 0.74 of full scale | none |
| Notes that reach the sound thread late start with a click (busy laptop, 8 ms) | 22 of 99 sounds | 0 of 234 |
| Hits longer than the 2 s of noise they are cut from broke off in the middle (wave, swell, thunder, the whale's blow) | 10 sounds | none |
| The seam of the looped noise under water: a jump of 3.7 usual steps every 4 s, and the same 4 s again and again | 4 s, hard | 9.7 s, laid over each other |
| The old whale's blow | -8.8 LUFS, peak +1.5 dB: clipped | -14.8, -4.4 |
| His voice, and the low calls of the deep: up to 11 dB over the music (-22) on headphones | -10.7 to -17 | -16 to -22 |
| Heartbeat (her air is running out; hide and seek) on a laptop's speakers: 28 dB under the music, not to be heard | -56 | -41 (hide and seek -37), with a soft knock an octave and a half up |
| Thunder and the manta: next to nothing on a laptop | -47, -49 | -32, -39 |
| Her stroke, and the new kick from rest: 25 to 30 dB under the water | -55, -51 | -49, -44 |
| Bells of the games (countdown, win, lap, treasure) against the bell of the life (a find, -25) | -18 to -21 | -21 to -23 |
| A finish, a win and a find in the same second | -13.8 LUFS | -15.3 |
| Ten finds in one second | -11.6 LUFS, 195 voices | -18, softer from the second on, no more than 3 of a kind in 0.3 s |
| The mood of the music changing four times in 6 s: chords pile up | 142 voices, +4 dB | 63, level stays: the old chord is let go |
| After a long stop of the picture (a chapter being built) a chord and ten notes fell in at once, with a click | yes | starts afresh |
| Pause cut the sound off in the middle of a wave | yes | fades in 0.1 s |
| Loudest peak of all mixes at the usual volume | +2.6 dBTP | -4.0 |

Behind the old, gentle compressor there is now a ceiling at -5 dB that ordinary play does not reach (3 dB at most, in the whale's blow, and back in 0.35 s: nothing pumps), and a rounded last bend so it cannot clip at full volume.
The water below 60 m no longer grows louder than the music. The music itself is as it was, and it is not ducked under effects: nothing needed it.

**Cost**: 26 parts a second are made in lively play, 80 to 180 are alive at any time, the same after an hour: nothing leaks. All of it takes about 3 percent of one core of this Mac, two thirds of that the reverb, on its own thread.

## Still needs human ears

Numbers say how loud and how sharp, not whether it is nice. Somebody should listen, on headphones and on the laptop itself, to:
1. The heartbeat with its new knock: a heart, or somebody at the door?
2. The kick and the stroke, now 6 dB louder. Every 0.6 s for an hour is a lot: `stroke()` in `audio.js`, 0.16.
3. The water past her at speed (`TUNE.swim.rush`, `turn`): measured 14 dB under the water around her. A hint, or nothing?
4. The deep: are the calls still large with half the bass?
5. The old whale blowing: is it still the big moment, 6 dB lower?
6. Thunder, which nobody ever heard before because it could hardly be heard.
7. The voices with a character: crabs, octopus, pelicans, dolphins laughing, the belch from the bottle. Funny is not a number.
8. The rattle of the crabs' legs, which lost its hiss above 8 kHz.
9. Whether the bells of ten games in a row grow tiresome: they all use the same bell.

## Every sound, before (cd3c77a) and after

One number: it did not change. Two: before > **after**.

<!-- table -->
| sound | loudness (LUFS, loudest 0.4 s) | the same on a laptop | true peak (dBTP) | 2.5 to 6 kHz (dB) | was wrong |
|---|---|---|---|---|---|
| **old** | | | | | |
| stroke | -55 > **-48.6** | -55.5 > **-49.3** | -37 > **-32.9** | -71.2 > **-64.4** |  |
| chomp good | -25.2 | -27.2 | -10.4 | -42.9 |  |
| chomp fair | -27.8 | -32.9 | -10.4 | -51.8 > **-50.9** |  |
| chomp plastic | -27.6 | -34.4 | -10.4 | -50.9 > **-50.1** |  |
| pickup | -25.3 | -25.3 | -17.8 | -43.6 |  |
| hurt | -18.4 | -32.6 > **-33.4** | -4 > **-4.7** | -50.7 |  |
| bubble | -34.1 | -34 > **-34.9** | -16.5 | -62.1 > **-69.6** |  |
| chirp | -36.4 | -36.4 | -24.8 | -45.8 |  |
| chime | -31.3 | -31.7 | -24 | -54.7 |  |
| swell | -38.3 | -39.4 | -27.3 > **-28.6** | -54.6 | broke off early |
| dolphin | -43.2 > **-39.2** | -43.2 > **-39.2** | -24.1 > **-29.4** | -52.2 > **-47.2** | click |
| whale | -18 | -22.1 | -11.7 | -63 |  |
| heartbeat | -25.4 | -55.9 > **-41.5** | -9.5 > **-8.7** | -83.8 > **-70.5** |  |
| note | -30.9 | -31.4 | -23.9 | -57.5 |  |
| dash | -26.6 | -31.4 | -13.5 > **-11.7** | -53.4 |  |
| thud | -19.9 > **-20.9** | -43.4 > **-41.6** | -6.1 > **-8** | -70.8 > **-70** |  |
| gull | -35.6 | -35.6 | -26.2 | -48.9 |  |
| crab | -25.7 > **-26.7** | -25.7 > **-26.7** | -9.9 > **-10.8** | -38.7 > **-36.6** |  |
| splash | -22.1 | -22.1 | -10 > **-10.7** | -32.2 |  |
| wave | -19.3 | -19.4 | -10.1 > **-11.1** | -29.1 | broke off early |
| dig | -35.2 | -35.3 | -18.6 | -46.6 |  |
| egg | -33.4 | -33.6 | -18.7 | -56.9 > **-59.2** |  |
| crack | -24.6 | -24.6 | -5.3 > **-4.1** | -37.2 |  |
| **beach** | | | | | |
| squawk | -22.6 > **-23.2** | -22.6 > **-23.2** | -18.6 | -36.3 > **-36.9** |  |
| whistle | -32.7 | -32.7 | -24.2 | -44.9 |  |
| flump | -21.3 | -26.1 | -5.9 | -37.4 | click |
| pop | -22.8 > **-24.1** | -23.6 > **-24.8** | -4.3 > **-6.5** | -43.4 |  |
| wriggle | -31.3 | -31.4 | -14.8 | -48.9 |  |
| topple | -27 | -27.2 | -10.5 | -44.4 |  |
| **swim** | | | | | |
| kick | -50.7 > **-44.2** | -51.2 > **-44.9** | -32.5 > **-28.3** | -66.9 > **-60** |  |
| bump | -31.8 | -38.2 | -17.6 > **-16.1** | -49.3 | click |
| dash ready | -48 | -48 | -30.7 | -68.2 |  |
| rush full speed | -40.1 | -41 | -30.8 | -58.5 > **-59.1** |  |
| rush dash | -35.7 | -36.2 | -26.9 | -51.4 > **-52** |  |
| bank | -38.9 | -39.6 | -29.7 | -53 > **-54.1** |  |
| **deep** | | | | | |
| deep low | -14.2 > **-19.2** | -35.7 > **-33.5** | -6.8 > **-11** | -64.1 > **-63.3** |  |
| deep pass | -17.3 > **-21.2** | -27.7 > **-29.7** | -7.4 > **-10.3** | -54.8 > **-56.3** |  |
| deep dark | -43.8 | -43.8 | -35.1 | -60.9 |  |
| deep bubbles | -26.1 | -30.8 | -16.8 | -57.8 |  |
| deep fish | -51.1 > **-43.9** | -51.2 > **-44.1** | -38.6 > **-31.3** | -65.9 > **-58.8** |  |
| deep lid | -15.2 > **-21.9** | -38.4 > **-35.3** | -7.6 > **-13.8** | -74.6 > **-72.1** |  |
| deep flush | -24.5 > **-27** | -32.5 > **-35** | -16.2 > **-18.5** | -69.2 > **-71.7** |  |
| deep snap | -26.5 | -32.3 | -14.6 > **-13.6** | -58.3 |  |
| deep click | -39.9 | -40 | -19.8 > **-18.6** | -59.2 |  |
| deep gulp | -23.4 | -27.9 | -13.9 | -54.7 |  |
| deep wave | -36.9 | -39.2 | -29.1 | -69.4 |  |
| deep invite | -22.8 > **-27.3** | -35.6 | -18.8 > **-20.9** | -59.9 |  |
| deep find | -32 | -32.2 | -25.4 | -51.2 |  |
| deep come gulper | -12.8 > **-18.9** | -29.2 > **-33.5** | -8 > **-13** | -63.8 > **-67.3** |  |
| deep come goblin | -16.2 > **-21.9** | -35 > **-39** | -8.1 > **-13.4** | -65.6 > **-68.3** |  |
| deep come squid | -17.3 > **-22.8** | -36.3 > **-39.5** | -8.6 > **-14.3** | -65.7 > **-68.4** |  |
| deep come siphon | -12.8 > **-18.9** | -25.4 > **-30** | -7.3 > **-12.5** | -55.1 > **-59.3** |  |
| deep come legend | -18.2 > **-22.6** | -30.7 > **-34.4** | -7.9 > **-11.9** | -59 > **-62.5** |  |
| **shells** | | | | | |
| shell met | -42.7 | -42.7 | -30.5 > **-29.8** | -51.9 |  |
| shell common | -32.6 | -33.1 | -25.4 | -47.6 |  |
| shell uncommon | -31.9 | -32.3 | -24.3 | -46.1 |  |
| shell rare | -30.5 | -30.5 | -24.2 | -44.6 |  |
| shell tick | -50.1 | -50.1 | -36.9 | -57.9 |  |
| **today** | | | | | |
| far whale | -17.6 > **-21.7** | -28.5 > **-31** | -9.7 > **-13.9** | -68.7 > **-71.1** |  |
| manta | -44.3 > **-36** | -49.4 > **-38.6** | -33.5 > **-23.1** | -77.8 > **-64.3** | broke off early |
| thunder | -39.3 > **-29.7** | -46.8 > **-32.1** | -27.7 > **-16** | -76.2 > **-57.7** | broke off early |
| star falls in | -32.3 | -33.5 | -22.1 | -44 | click, broke off early |
| **ring** | | | | | |
| ring pull | -32.4 | -33 | -16.2 | -61.7 |  |
| ring both | -38.2 | -40.7 | -22.1 | -56.7 |  |
| ring beat | -28.7 | -42.9 | -11.1 > **-12.2** | -71.5 |  |
| ring on | -25.3 | -26.5 | -10.5 | -51.2 |  |
| ring snaps | -20.5 > **-21.9** | -21.3 > **-22.5** | -3.3 > **-4.9** | -36.1 > **-36.8** |  |
| ring slips | -29.9 | -30.2 | -14.1 | -61.7 |  |
| **games** | | | | | |
| count 3 2 1 | -23.7 > **-26.6** | -23.8 > **-26.8** | -17.8 > **-20.9** | -50.1 > **-53** |  |
| count go | -19.8 > **-22.4** | -19.9 > **-22.5** | -10.8 > **-13.5** | -39.6 > **-42.1** |  |
| result won | -19.9 > **-22.3** | -20.6 > **-23** | -12.8 > **-15.2** | -46.6 > **-48.9** |  |
| result lost | -22.8 > **-25.2** | -23.9 > **-26.2** | -15.8 > **-18.2** | -54.6 > **-57** |  |
| treasure rare | -20.3 > **-22.1** | -20.3 > **-22.1** | -13 > **-14.9** | -38 > **-39.8** |  |
| **race** | | | | | |
| race current | -36.2 | -37 | -21 > **-24.7** | -51.9 |  |
| race alongside | -42.1 > **-42.9** | -42.2 > **-43.1** | -26.7 > **-27.9** | -57.8 |  |
| race leaves | -40 > **-40.6** | -40.5 > **-41.2** | -22.8 > **-25.6** | -59.2 |  |
| race back in | -41 | -41.5 | -23.3 > **-26.7** | -56.3 |  |
| race sling | -27.9 | -31.5 | -14.2 > **-14.8** | -48.9 |  |
| race ink | -24.1 | -27.9 | -8.2 > **-8.9** | -44.4 |  |
| race inked | -23.6 | -23.7 | -10.2 > **-9.6** | -36 |  |
| race lap | -20.1 > **-22.7** | -20.2 > **-22.8** | -12.5 > **-15.1** | -42.7 > **-45.3** |  |
| race finish | -18.1 > **-20.7** | -18.1 > **-20.7** | -9.2 > **-12** | -36.7 > **-38.2** |  |
| race thump | -23.7 | -30.1 | -9.1 > **-7.7** | -41.2 | click |
| race river | -45.9 | -46 | -34.1 | -58.5 |  |
| race shoved | -27.9 | -27.9 | -16.1 > **-16.8** | -37.7 |  |
| **keepaway** | | | | | |
| keep roll | -33.5 | -33.8 | -18.9 > **-20.1** | -52.1 |  |
| keep dash | -35.3 | -35.9 | -17.5 > **-21.2** | -51.4 |  |
| keep tug | -37.6 | -40.1 | -20.7 | -71.5 |  |
| keep snatch | -25.1 | -25.3 | -11.2 > **-12.6** | -45.4 |  |
| keep robbed | -27 | -28.8 | -16.3 | -58.8 |  |
| keep missed | -25.2 | -25.2 | -16.1 | -40.5 |  |
| keep laugh | -32.6 | -32.6 | -24.6 | -42.8 |  |
| keep pod clicks | -26.6 | -26.6 | -19.3 > **-20.9** | -36.2 |  |
| keep double | -23.8 > **-24.9** | -23.8 > **-24.9** | -17.7 > **-18.8** | -40.7 > **-41.8** |  |
| **breach** | | | | | |
| breach ring | -21.6 > **-23.2** | -21.7 > **-23.3** | -12 > **-13.8** | -41.8 > **-43.5** |  |
| breach now | -29.6 | -29.6 | -25.2 | -45.2 |  |
| breach again | -25.5 > **-26.9** | -25.8 > **-27.3** | -17.7 > **-19.4** | -52.3 > **-53.3** |  |
| breach up | -20.5 > **-21.1** | -20.6 > **-21.2** | -9.3 | -31.4 | broke off early |
| breach flip | -23.2 > **-25.2** | -23.2 > **-25.3** | -16.3 > **-18.2** | -44.5 > **-46.2** |  |
| breach plip | -25.4 > **-26.2** | -25.5 > **-26.4** | -11.3 > **-12.3** | -41.6 > **-42.3** |  |
| breach splash | -21.6 | -21.7 | -9.5 > **-10.2** | -31.7 |  |
| breach slap | -17.1 > **-19.9** | -18.7 > **-21.3** | -2.1 > **-4.6** | -29.1 > **-31.9** |  |
| breach soak | -25 | -25.1 | -10.8 > **-11.7** | -35.9 |  |
| breach call | -23.6 > **-25.7** | -23.7 > **-25.8** | -15.8 > **-18** | -47.9 > **-50.1** |  |
| breach vote | -29 > **-30.4** | -29.8 > **-31.2** | -18.4 > **-20.7** | -56.4 |  |
| breach board | -25.4 > **-27.2** | -26.4 > **-28.4** | -12.1 | -52.9 > **-54.5** |  |
| breach total | -23.7 > **-25.1** | -24.1 > **-25.6** | -13 > **-14.6** | -51.9 > **-53.4** |  |
| breach cheer | -34.6 | -35.4 | -17.3 > **-18.6** | -52.4 > **-51.6** |  |
| breach boo | -22.1 | -30.1 | -12.9 | -50.4 |  |
| breach laugh | -29.6 | -31.7 | -16.1 | -54.5 |  |
| breach snore | -37.4 | -37.8 | -25.2 | -63.5 |  |
| breach mullet | -24.5 | -25.6 | -9.8 | -38.9 |  |
| breach smack | -22.3 > **-25.1** | -22.6 > **-25.5** | -4.4 > **-7.8** | -36.9 > **-41.4** |  |
| breach bonk | -22.2 > **-25** | -23.8 > **-26.5** | -6 > **-8.1** | -42.6 > **-44.6** |  |
| breach gulp | -22.8 | -24.8 | -8.6 | -62.2 |  |
| breach snap | -29 > **-33.5** | -29 > **-33.5** | -9.3 > **-15** | -43.2 |  |
| **whale** | | | | | |
| whale touch | -20.9 | -25.8 | -5.7 | -40.3 |  |
| whale hum | -13.7 > **-19.2** | -22.9 > **-29.9** | -4.9 > **-8.6** | -59.9 > **-66.2** |  |
| whale bliss | -10.7 > **-16.2** | -17.3 > **-22.9** | -1.1 > **-7.3** | -44.5 > **-50.2** | broke off early |
| whale no | -18 > **-22.6** | -30 > **-34.6** | -6.9 > **-11** | -66.6 > **-71.5** |  |
| whale build | -14.8 > **-17.1** | -23.2 > **-23.8** | -3.4 > **-6.1** | -51.1 > **-53.6** |  |
| whale blow | -8.8 > **-14.8** | -10.5 > **-18** | 1.5 > **-4.4** | -20.3 > **-28.9** | clipped, broke off early |
| whale fall | -20.7 > **-24.2** | -20.7 > **-24.2** | -14.2 > **-17.7** | -30.9 > **-34.8** |  |
| whale flip | -23.8 > **-25.6** | -23.9 > **-25.7** | -16.9 > **-18.6** | -45.1 > **-46.5** |  |
| whale splash | -21.1 | -21.1 | -8.4 > **-9.1** | -31.2 |  |
| whale slap | -16.8 > **-19.7** | -18.6 > **-21.4** | -1.7 > **-4.6** | -29.1 > **-32.1** |  |
| whale bonk | -19.6 > **-21.9** | -20.4 > **-22.6** | -6 > **-8.1** | -39.6 > **-41.7** |  |
| whale good | -20.3 > **-22.4** | -20.3 > **-22.5** | -11.2 > **-13.4** | -40.5 > **-42.5** |  |
| whale thanks | -15.3 > **-22** | -25.2 > **-31.2** | -4.7 > **-11.8** | -60.4 > **-66.1** |  |
| whale song | -18.2 > **-20.6** | -28.4 > **-31.1** | -8.9 > **-10** | -66.1 > **-67.4** |  |
| **hide** | | | | | |
| hide step | -37.2 > **-37.9** | -39.9 > **-40.8** | -16.4 > **-17.1** | -52.7 > **-55.8** |  |
| hide scuttle | -42.6 | -42.7 | -25.6 | -54.8 |  |
| hide settle | -30.1 | -39 > **-39.7** | -13.1 > **-12** | -58.8 |  |
| hide become | -26.7 | -27.2 | -11.8 | -47.9 |  |
| hide giggle | -24.4 | -24.5 | -12.7 | -46.6 |  |
| hide cramp | -33.1 | -35.4 | -19.3 | -57.8 |  |
| hide pop | -24.8 > **-26.3** | -25.8 > **-27.1** | -8.2 > **-10.4** | -47 |  |
| hide peek | -32.7 | -33.6 | -15.4 | -57.1 |  |
| hide dare | -28.8 | -28.8 | -22.8 | -45.8 |  |
| hide heart | -22.6 > **-24.3** | -52.6 > **-37.5** | -6.1 > **-7** | -82.6 > **-66.6** |  |
| hide tap | -32.9 | -33.2 | -13.3 | -54.6 |  |
| hide puffer | -23.7 | -24.2 | -11.6 | -50 |  |
| hide found | -20.6 > **-22.3** | -20.7 > **-22.4** | -9.3 > **-11.5** | -40.5 > **-42.3** |  |
| hide bank | -23.8 > **-24.9** | -23.8 > **-24.9** | -16.9 > **-17.9** | -43.8 > **-44.9** |  |
| hide tick | -27.1 > **-29.2** | -27.6 > **-29.7** | -20.6 > **-22.8** | -57.3 > **-59.4** |  |
| hide go | -22.8 > **-24.9** | -22.9 > **-25** | -16.2 > **-18.4** | -45.3 > **-47.4** |  |
| **crabs** | | | | | |
| crabs talk | -34.8 | -34.8 | -21.3 | -54.6 |  |
| crabs eek | -30.1 | -30.1 | -19.1 | -44.9 |  |
| crabs aaah | -29.2 | -29.2 | -18.3 | -44.8 |  |
| crabs up | -34.5 | -34.6 | -17.3 | -54.7 |  |
| crabs on | -37.4 | -37.4 | -21.5 | -53.3 |  |
| crabs thud | -37.7 | -37.9 | -18.8 > **-19.5** | -57.1 |  |
| crabs bonk | -26.9 | -30.4 | -9.7 | -56.9 |  |
| crabs shark | -21.9 | -35.6 > **-36.3** | -9.2 | -60 |  |
| crabs click | -30.3 | -37.7 | -12.8 | -55.3 |  |
| crabs slam | -26 | -33.3 | -8.3 | -50.9 |  |
| crabs home | -21.9 > **-23.8** | -22.1 > **-24** | -13.1 > **-14.9** | -45.6 > **-47.4** |  |
| **octopus** | | | | | |
| octopus take | -24.5 > **-26.3** | -24.8 > **-26.6** | -17 > **-18.9** | -50.5 > **-52.3** |  |
| octopus offer | -28.8 > **-29.9** | -29 > **-30.1** | -23.2 > **-24.4** | -55.2 > **-56.3** |  |
| octopus steal | -27.3 | -27.4 | -13.7 | -48.5 |  |
| octopus yes | -23.7 > **-25.1** | -23.7 > **-25.2** | -17.3 > **-18.8** | -41.6 > **-42.2** |  |
| octopus not | -33.5 | -39.2 | -16.3 | -70.7 |  |
| octopus land | -25.1 | -31.3 | -9.7 > **-8.9** | -58.4 > **-57.2** |  |
| octopus says hm | -27.6 | -34.7 | -11.6 | -67.4 |  |
| octopus says no | -23.5 | -29.7 | -10.7 > **-9.6** | -62.4 |  |
| octopus says huff | -30.6 | -34.5 | -14.6 > **-13.1** | -49.5 |  |
| octopus says closer | -25.5 | -32 | -12.1 | -64.7 |  |
| octopus says oh | -25.3 | -30.6 | -11.7 > **-11** | -63.1 |  |
| octopus says sigh | -18.8 > **-21.5** | -20.6 > **-23.2** | -8.1 > **-11.5** | -45.1 | broke off early |
| octopus says eek | -29.2 | -31.5 | -11.6 | -62.3 |  |
| octopus says slap | -27.8 | -34.9 | -9.2 > **-10.2** | -51.1 > **-50** |  |
| octopus says whip | -32.1 | -34.5 | -18.3 > **-17.2** | -53.9 |  |
| octopus says skin | -38.1 | -38.8 | -27.9 | -71.5 |  |
| octopus says pop | -30.8 | -31.6 | -13.1 | -66.8 |  |
| **slab** | | | | | |
| slab clang | -20 > **-21.9** | -27.1 > **-27.8** | -3.3 > **-4.7** | -45.7 > **-47.4** |  |
| slab groan | -42.6 | -46.8 > **-47.6** | -26.4 > **-28.5** | -64 |  |
| slab lift | -40.9 | -46.2 | -24.6 > **-26.4** | -61.9 > **-62.9** |  |
| slab slip | -29.1 | -29.3 | -17 | -55 |  |
| slab coin | -26.1 > **-26.7** | -26.1 > **-26.7** | -19.9 > **-20.5** | -39.9 |  |
| slab bank | -24.7 > **-25.8** | -24.8 > **-25.8** | -18.5 > **-19.6** | -42.5 |  |
| slab lost | -35.4 | -40.2 | -18.7 | -71.9 |  |
| slab all | -21 > **-22.9** | -21.1 > **-23** | -12 > **-13.9** | -41.2 > **-43** |  |
| slab turn | -26.4 > **-27.5** | -26.8 > **-27.9** | -18.9 > **-20.1** | -54.1 > **-55.2** |  |
| slab out | -27.9 > **-29.4** | -28 > **-29.5** | -20.6 > **-23** | -49.6 > **-50.8** |  |
| **sweep** | | | | | |
| sweep clink | -40.9 > **-42.1** | -40.9 > **-42.1** | -24.4 > **-25.7** | -49.7 > **-55.3** |  |
| sweep snap | -22.3 | -22.8 | -9.2 | -39.8 |  |
| sweep boing | -30.9 | -35.6 | -16.3 > **-17.4** | -61.4 |  |
| sweep clack | -32.4 | -34.4 | -18.6 > **-17.8** | -47.1 |  |
| sweep plink | -28.3 > **-29.2** | -28.3 > **-29.2** | -18.2 > **-20.4** | -45.4 > **-47.7** |  |
| sweep motor | -32.9 > **-33.9** | -38.5 > **-39.7** | -20.1 > **-20.9** | -54.4 > **-55.7** |  |
| **bottle** | | | | | |
| bottle squeak | -31.3 | -31.3 | -13.8 > **-14.7** | -45.4 |  |
| bottle belch | -23.4 | -25.3 | -10.4 | -45.7 | broke off early |
| bottle cork | -22.9 > **-24.4** | -23.9 > **-25.1** | -5.2 > **-7.4** | -43.8 |  |
| **cove** | | | | | |
| cove up | -25.4 > **-26.5** | -25.5 > **-26.6** | -18.7 > **-19.9** | -47.9 > **-49.1** |  |
| cove next | -31.4 | -31.5 | -25.5 | -54.1 |  |
| cove open | -24.2 > **-25.4** | -24.4 > **-25.5** | -16.5 > **-17.6** | -47.2 > **-48.4** |  |
| cove tip | -32.9 | -32.9 | -28.1 | -50.5 |  |
| cove patter | -49.7 > **-50.8** | -49.7 > **-50.8** | -28.9 | -58.3 > **-59.3** |  |
| cove eek | -31.5 | -31.5 | -16.5 | -47.8 |  |
| cove in | -32.4 | -33.1 | -14.4 | -55.4 > **-56.6** |  |
| cove tick | -46.1 | -46.1 | -26.9 > **-24.4** | -54.6 |  |
| cove caught | -20.6 > **-22.2** | -20.6 > **-22.3** | -8.2 > **-10.4** | -40.4 > **-42.1** |  |
| cove gone | -24 > **-26** | -25.3 > **-27.2** | -16.8 > **-18.9** | -56.3 > **-58.3** |  |
| cove set glass | -22.7 > **-23.7** | -22.7 > **-23.8** | -15.5 > **-16.6** | -37.7 > **-38.7** |  |
| cove set bell | -21.1 | -21.2 | -11.9 | -47.8 |  |
| cove set duck | -28.9 | -34.4 | -13 | -54.7 |  |
| **teeth** | | | | | |
| teeth push | -17.8 > **-21.2** | -20.3 > **-24.1** | -4.4 > **-8.3** | -35.9 > **-40.1** |  |
| teeth seen | -28 | -28 | -15.5 | -50.4 |  |
| teeth lands | -18.5 > **-22.1** | -32.5 | -3.1 > **-5.7** | -60.8 |  |
| **bed** | | | | | |
| surf at the water | -17.1 | -20.1 | -6.5 | -37 > **-36.4** |  |
| surf far off | -25 | -27.2 | -14.7 | -40.7 |  |
| rain above | -32.6 | -32.6 | -27.6 > **-27** | -43.7 |  |
| under shallow | -23.6 | -31.4 | -14 > **-12.8** | -69.2 |  |
| under deep | -18.7 > **-20.1** | -25.9 > **-27.9** | -9.3 | -63.8 > **-65.7** |  |
| engine | -12.9 | -22.3 | -3.6 > **-4.6** | -57.1 |  |
| **music** | | | | | |
| music night | -21.7 | -27.9 | -11.2 | -57.1 > **-55.6** |  |
| music reef | -21.4 | -27 | -10.6 | -53.6 > **-51** |  |
| music kelp | -21.5 | -27.7 | -11.2 | -55.3 |  |
| music open | -21.4 | -27.6 | -11 > **-10.4** | -49.6 > **-50.5** |  |
| music deep | -22.1 | -30 | -10.7 | -66.2 |  |
| music gathering | -19.9 | -24 | -9.2 | -42.5 > **-44.3** |  |
| music journey | -21.3 | -28.1 | -10.5 > **-9.9** | -55.2 |  |
| music nest | -22 | -28.4 > **-29.1** | -10.4 > **-11.1** | -56.1 > **-55.3** |  |
| **mix** | | | | | |
| dash in a storm | -19.9 > **-19.1** | -24 | -7.5 | -42 | broke off early |
| storm at the surface | -14.9 | -15.9 | -4.5 | -26.8 | broke off early |
| beach | -14.8 | -15.8 | -2.1 > **-4.2** | -26.4 | click, broke off early |
| race heart | -16.9 > **-18.5** | -17.9 > **-20.1** | -4.2 | -35.1 | broke off early |
| end of a game | -13.8 > **-15.3** | -14.5 > **-16.3** | -3.9 > **-5.7** | -31.2 |  |
| old whale blows | -8.7 > **-15.2** | -10.3 > **-17.5** | 2.6 > **-4** | -20.1 > **-29.6** | clipped, broke off early |
| the deep | -13.3 > **-16.6** | -24.4 > **-26** | -4.1 > **-6.5** | -51.1 |  |
| many finds at once | -11.6 > **-18** | -11.9 > **-19.4** | -3.3 > **-5.8** | -25.9 > **-30.5** |  |
| two turtles | -18.6 | -21.5 | -3.4 > **-6.2** | -39.3 |  |
| mood changes | -17.9 > **-21.2** | -22.9 > **-26.6** | -7.7 > **-10.8** | -47.8 > **-50.2** |  |
| after a long stall | -21.2 | -25.4 | -10.4 | -46.8 > **-47.5** | click |
<!-- end -->
