// The "after" set: one or more frames from every chapter, to stand beside docs/before.
// Run once per chapter on a fresh page (frames that change the chapter would spoil the next):
//   for c in 0 1 2 3 4 5 6 7; do node tools/shot.mjs --url "/?ch=$c&q=high" --run tools/shots/after.js --out docs/after; done
const G = game, P = G.player, I = G.input, ch = G.chapterIndex;
const M = (await import('/src/world/ephemeris.js')).MOMENT;
const V = P.pos.constructor;
P.invuln = 999;
G.ui.showHUD(false);
const settle = async (n = 70) => { for (let i = 0; i < n; i++) { G.step(1 / 60); if (i % 3 === 0) await H.sleep(3); } };
const shot = async (name) => { await settle(); await H.shot('after-' + name, 1440); };
const run = async (sec) => { for (let i = 0; i < sec * 20; i++) { G.step(0.05); await H.sleep(4); } };
const out = [];

if (ch === 0) {
  // inside the egg, the first crack, the chamber with the lantern eggs, the climb toward the sky
  await run(1.5); await shot('ch0-egg'); out.push(G.chapter.stage);
  for (let i = 0; i < 80 && G.chapter.stage !== 'pip'; i++) { await run(0.25); await H.sleep(60); }
  for (let i = 0; i < 3; i++) { I.pressed.add('Space'); G.step(1 / 60); await H.sleep(5); await run(0.2); }
  await shot('ch0-pip'); out.push(G.chapter.stage);
  for (let i = 0; i < 12 && G.chapter.stage === 'pip'; i++) { I.pressed.add('Space'); G.step(1 / 60); await H.sleep(5); await run(0.2); }
  I.keys.add('Space');
  for (let i = 0; i < 40 && G.chapter.stage === 'push'; i++) { await run(0.25); await H.sleep(20); }
  I.keys.delete('Space');
  for (let i = 0; i < 20 && G.chapter.stage !== 'chamber'; i++) { await run(0.25); await H.sleep(60); }
  await run(0.8); await shot('ch0-chamber'); out.push(G.chapter.stage);
  I.keys.add('KeyW');
  await run(1.7); await H.shot('after-ch0-dig', 1440); out.push(G.chapter.stage);
  for (let i = 0; i < 60 && G.chapterIndex === 0 && G.chapter.stage !== 'breach'; i++) { await run(0.2); await H.sleep(10); }
  await run(0.5); await shot('ch0-emerge'); out.push(G.chapter.stage + ':' + G.chapterIndex);
  I.keys.delete('KeyW');
} else if (ch === 1) {
  G.chapter.caughtLock = true;
  await run(2.5); await shot('ch1-start');
  I.keys.add('KeyW'); await run(7); await shot('ch1-run');
  P.pos.set(P.pos.x, 0, 30); G.rig.snap(P); await run(2.5); await shot('ch1-mid');
  // the last stretch, with first light coming (the clouds and the meter need a while after the clock jumps)
  G.skyClock.hold = true; G.setTime(M.firstLight + 10 * 60e3); P.pos.set(P.pos.x, 0, 12); G.rig.snap(P); await run(2); I.keys.delete('KeyW'); await settle(150); await shot('ch1-shore');
} else if (ch === 2) {
  // at the surface in the surf, looking out past the breakers, then back at the island as the sun clears the dunes
  const W = await import('/src/world/water.js');
  const float = async (name, x, z, yaw, ms) => {
    G.skyClock.hold = true; G.setTime(ms); G.crowd.clear();
    P.placeAt(P.pos.clone().set(x, W.surfaceHeight(x, z, G.time) - 0.05, z), yaw, 'swim'); P.aimPitch = 0.05; P.aimYaw = yaw; G.rig.snap(P);
    for (let i = 0; i < 170; i++) { G.setTime(ms); P.aimPitch = 0.04; P.aimYaw = yaw; if (P.pos.y < W.surfaceHeight(P.pos.x, P.pos.z, G.time) - 0.12) I.keys.add('Space'); else I.keys.delete('Space'); G.step(1 / 60); if (i % 3 === 0) await H.sleep(3); }
    I.keys.delete('Space');
    for (let i = 0; i < 240 && G.atmos.underwater; i++) { G.setTime(ms); P.aimPitch = 0.04; P.aimYaw = yaw; G.step(1 / 60); }
    await H.shot('after-' + name, 1440);
  };
  if (G.chapter) G.chapter.caughtLock = true;
  // (looking out to sea the lens rides on the shore side of her, low in the trough: lift it clear of the water)
  G.skyClock.hold = true; G.setTime(M.runEnd + 6 * 60e3);
  P.placeAt(P.pos.clone().set(2, W.surfaceHeight(2, -12, G.time) - 0.05, -12), Math.PI, 'swim'); P.aimYaw = Math.PI;
  G.rig.override = { pos: P.pos.clone().add(new V(0.18, 0.3, 0.95)), look: P.pos.clone().add(new V(0, 0.1, -4)), fov: 52, follow: 8, lambda: 40 };
  for (let i = 0; i < 170; i++) { G.setTime(M.runEnd + 6 * 60e3); if (P.pos.y < W.surfaceHeight(P.pos.x, P.pos.z, G.time) - 0.12) I.keys.add('Space'); else I.keys.delete('Space'); G.step(1 / 60); G.rig.override.pos.copy(P.pos).add(new V(0.18, 0.3, 0.95)); G.rig.override.look.copy(P.pos).add(new V(0, 0.1, -4)); if (i % 3 === 0) await H.sleep(3); }
  I.keys.delete('Space');
  await H.shot('after-ch2-surf', 1440);
  G.rig.override = null;
  // (the look back at the island from the first waves is taken by tools/shots/judge-sky.js, frame s-4, from the Run
  // chapter's page: the Surf chapter moves the clock itself, and a frame forced here comes out overexposed)
} else if (ch === 3) {
  for (const [name, spot] of [['ch3-shallows', 'shallows'], ['ch3-reef', 'reefFloor'], ['ch3-sarg', 'sargUnder'], ['ch3-open', 'openUnder'], ['ch3-deep', 'deep'],
    ['ch3-trench', 'jellyTrench'], ['ch3-wreck', 'wreckApproach'], ['ch3-wreck-deck', 'wreckOverDeck'], ['ch3-wreck-hold', 'wreckHold1'], ['ch3-wreck-wheelhouse', 'wreckWheelhouse'],
    ['ch3-arch', 'reefArch'], ['ch3-sponges', 'reefSpongeGarden'], ['ch3-grass', 'reefGrassBlade'], ['ch3-school', 'seaSchool'], ['ch3-whale', 'seaWhale'], ['ch3-manatee', 'seaManatee'], ['ch3-dolphins', 'seaDolphins'], ['ch3-shark', 'seaTiger']]) {
    if (!bench.SPOTS[spot]) continue;
    // (the chapter's drifting ghost net is an event, not scenery: keep it from wandering into every frame)
    const calm = () => { G.chapter.t = 0; if (G.chapter.ghost) G.chapter.ghost.state = 'none'; if (G.ghostNet) G.ghostNet.mesh.visible = false; P.entangled = null; };
    calm(); await H.spot(spot); calm(); G.ui.showHUD(false); await settle(60); calm(); await shot(name);
  }
} else if (ch === 4) {
  await run(6); await shot('ch4-gathering');
} else if (ch === 5) {
  await run(3.5); await shot('ch5-suitors');
  I.pressed.add('KeyD'); G.step(1 / 60); await run(9); await shot('ch5-mate');
} else if (ch === 6) {
  for (let i = 0; i < 40 && !G.chapter.ready; i++) await run(0.25);
  await H.spot('boats'); G.ui.showHUD(false); await shot('ch6-boats');
  await H.spot('seaSunset'); G.ui.showHUD(false); await shot('ch6-sunset');
  await H.spot('seaSunsetBack'); G.skyfx.setSkyType('veil'); G.ui.showHUD(false); await settle(160); await shot('ch6-journey');
} else if (ch === 7) {
  for (let i = 0; i < 40 && !G.chapter.ready; i++) await run(0.25);
  const T = await import('/src/world/terrain.js');
  P.wet = 0.3; I.keys.add('KeyW'); await run(5); I.keys.delete('KeyW'); await run(0.4); await shot('ch7-crawl');
  const n = G.chapter.sites[0];
  P.placeAt(P.pos.clone().set(n.x + 0.5, T.groundHeight(n.x + 0.5, n.z - 1.4) + 0.05, n.z - 1.4), 0, 'land'); G.rig.snap(P); await run(0.8);
  I.keys.add('Space'); await run(3); await shot('ch7-dig');
  for (let i = 0; i < 12 && G.chapter.stage !== 'lay'; i++) await run(0.5);
  await run(3); await shot('ch7-lay');
  I.keys.delete('Space');
}
return { ch, out, errs: (window.__errs || []).slice(0, 4) };
