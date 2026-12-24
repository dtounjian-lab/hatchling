// Moving frames for a judge: five frames a sixth of a second apart from each of six short clips, taken from
// the gameplay camera while she moves. Run on a fresh page:
//   node tools/shot.mjs --url "/?ch=1&q=high" --run tools/shots/motion.js --out .shots/motion
// Files: a1..a5 (the run before dawn), b1..b5 (out through the surf at sunrise), c1..c5 (down to the reef at noon),
// d1..d5 (over the freighter), e1..e5 (down the beach at sunset), f1..f5 (up the beach under the moon).
const P = game.player; P.invuln = 999; game.ui.showHUD(false);
// [spot, tag, pitch (null: the spot's own), placement override [x, y, z, yaw] or null]
const CLIPS = [
  ['dawnWest', 'a', null, null],
  ['surfSunrise', 'b', 0.1, [2, -0.1, -12, Math.PI]],
  ['seaNoon', 'c', -0.3, null],
  ['wreckDeck', 'd', null, null],
  ['sunsetWest', 'e', null, null],
  ['duskNest', 'f', null, null],
];
const out = [];
for (const [spot, tag, pitch0, at] of CLIPS) {
  await H.spot(spot); game.ui.showHUD(false); P.invuln = 999;
  if (game.chapter) game.chapter.caughtLock = true;
  // (the shimmering nest markers of the last chapter are interface, not scenery: park the chapter so they fade)
  if (game.chapterIndex === 7 && game.chapter.sites) game.chapter.stage = 'done';
  if (at) { P.placeAt(P.pos.clone().set(at[0], at[1], at[2]), at[3], 'swim'); P.aimYaw = at[3]; game.rig.snap(P); }
  const pitch = pitch0 ?? P.aimPitch, yaw = P.aimYaw;
  P.control = true; // (a spot parks her: hand her back to the keys)
  game.input.keys.add('KeyW');
  // (get her moving and let the clouds and the meter settle before the first frame)
  for (let i = 0; i < 150; i++) { H.step(1 / 60); P.aimPitch = pitch; if (at) P.aimYaw = yaw; if (i % 3 === 0) await H.sleep(3); }
  for (let f = 1; f <= 5; f++) {
    for (let i = 0; i < 10; i++) { H.step(1 / 60); P.aimPitch = pitch; if (at) P.aimYaw = yaw; }
    await H.shot(`${tag}${f}`, 960);
  }
  game.input.keys.delete('KeyW');
  out.push([spot, P.pos.toArray().map((v) => +v.toFixed(1))]);
}
return { out, errs: window.__errs };
