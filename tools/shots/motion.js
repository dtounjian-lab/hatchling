// Moving frames for a judge: five frames a sixth of a second apart from each of six short clips, taken from
// the gameplay camera while she moves. Run: node tools/shot.mjs --url "/?ch=1&q=high" --run tools/shots/motion.js --out .shots/motion
const P = game.player; P.invuln = 999; game.ui.showHUD(false);
const CLIPS = [['dawnWest', 'a'], ['surfSunrise', 'b'], ['reefBelow', 'c'], ['wreckDeck', 'd'], ['sunsetWest', 'e'], ['duskNest', 'f']];
const out = [];
for (const [spot, tag] of CLIPS) {
  await H.spot(spot); game.ui.showHUD(false); P.invuln = 999; P.control = true; // (a spot parks her: hand her back to the keys)
  if (game.chapter) game.chapter.caughtLock = true;
  const pitch = P.aimPitch;
  game.input.keys.add('KeyW');
  // (get her moving and let the clouds and the meter settle before the first frame)
  for (let i = 0; i < 150; i++) { H.step(1 / 60); P.aimPitch = pitch; if (i % 3 === 0) await H.sleep(3); }
  for (let f = 1; f <= 5; f++) {
    for (let i = 0; i < 10; i++) { H.step(1 / 60); P.aimPitch = pitch; }
    await H.shot(`${tag}${f}`, 960);
  }
  game.input.keys.delete('KeyW');
  out.push([spot, P.pos.toArray().map((v) => +v.toFixed(1))]);
}
return { out, errs: window.__errs };
