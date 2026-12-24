// Phase 1 judge set: the beach from the gameplay camera, late afternoon sun over the Gulf, with the clutch running.
// (window.JUDGE_MS = ['morning', -5] picks another hour, JUDGE_SKY another sky, JUDGE_TAG the file prefix)
const P = game.player; const M = (await import('/src/world/ephemeris.js')).MOMENT;
const base = await import('/src/chapters/base.js');
P.invuln = 999; game.skyClock.hold = true; game.setTime(window.JUDGE_MS ? M[window.JUDGE_MS[0]] + window.JUDGE_MS[1] * 60e3 : M.golden - 75 * 60e3); game.skyfx.setSkyType(window.JUDGE_SKY || 'fair');
game.ui.showHUD(false);
const BL = game.beachLife; BL.gullsOn = true;
const go = async (name, x, z, yaw, pitch, sec = 3.5, sibs = 26) => {
  const at = game.landmarks.freeNear(x, z, 1.0);
  P.placeAt(P.pos.clone().set(at.x, 0, at.z), yaw, 'land'); P.aimPitch = pitch; game.rig.snap(P);
  // siblings around her, already running
  game.crowd.clear();
  let sd = 7 + Math.round(x * 13 + z * 7); const rnd = () => { sd = (sd * 1664525 + 1013904223) >>> 0; return sd / 4294967296; };
  for (let i = 0; i < sibs; i++) {
    // (ahead of her and off the lens axis, so no sibling fills the frame)
    const side = (i % 2 ? 1 : -1) * (1.1 + rnd() * 3.4), ahead = -1.6 - rnd() * 8.5;
    const a = base.spawnSibling(game.crowd, game.species, P.pos.clone().add({ x: side, y: 0, z: ahead }), 0); if (a) a.pos.y = 0;
  }
  game.input.keys.add('KeyW');
  for (let i = 0; i < sec * 10; i++) { H.step(0.1); P.aimPitch = pitch; await H.sleep(6); }
  // the last half second at the real frame rate, as a player sees it (the clouds settle over many frames)
  for (let i = 0; i < 36; i++) { H.step(1 / 60); P.aimPitch = pitch; await H.sleep(4); }
  game.input.keys.delete('KeyW');
  await H.shot(name, 1440);
};
const tag = window.JUDGE_TAG || 'j';
await go(tag + '-1', 2, 44, Math.PI, 0.05);
await go(tag + '-2', -5, 30, Math.PI * 0.92, 0.04);
await go(tag + '-3', 4, 27, Math.PI * 1.06, 0.06, 2.6);
await go(tag + '-4', -2, 15.5, Math.PI, 0.08, 1.2, 12);
return { sibs: game.crowd.activeCount };
