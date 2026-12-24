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
  // inside the egg, the first crack, the climb, the surface
  await run(1.5); await shot('ch0-egg'); out.push(G.chapter.stage);
  for (let i = 0; i < 80 && G.chapter.stage !== 'pip'; i++) { await run(0.25); }
  for (let i = 0; i < 3; i++) { I.pressed.add('Space'); G.step(1 / 60); await run(0.2); }
  await shot('ch0-pip'); out.push(G.chapter.stage);
  for (let i = 0; i < 12 && G.chapter.stage === 'pip'; i++) { I.pressed.add('Space'); G.step(1 / 60); await run(0.2); }
  I.keys.add('KeyW');
  await run(2.2); await shot('ch0-dig'); out.push(G.chapter.stage);
  for (let i = 0; i < 60 && G.chapterIndex === 0 && G.chapter.stage === 'push'; i++) await run(0.25);
  await run(1.2); await shot('ch0-emerge'); out.push(G.chapter.stage + ':' + G.chapterIndex);
  I.keys.delete('KeyW');
} else if (ch === 1) {
  G.chapter.caughtLock = true;
  await run(2.5); await shot('ch1-start');
  I.keys.add('KeyW'); await run(7); await shot('ch1-run');
  P.pos.set(P.pos.x, 0, 30); G.rig.snap(P); await run(2.5); await shot('ch1-mid');
  G.setTime(M.runEnd); P.pos.set(P.pos.x, 0, 7); G.rig.snap(P); await run(2); await shot('ch1-shore');
  I.keys.delete('KeyW');
} else if (ch === 2) {
  await H.spot('surfMoonset'); G.ui.showHUD(false); await shot('ch2-surf');
  await H.spot('surfSunrise'); G.ui.showHUD(false); await shot('ch2-swim');
} else if (ch === 3) {
  for (const [name, spot] of [['ch3-shallows', 'shallows'], ['ch3-reef', 'reefFloor'], ['ch3-sarg', 'sargBelow'], ['ch3-open', 'openUnder'], ['ch3-deep', 'deep'],
    ['ch3-trench', 'trench'], ['ch3-wreck', 'wreckApproach'], ['ch3-wreck-deck', 'wreckOverDeck'], ['ch3-wreck-hold', 'wreckHold1'], ['ch3-wreck-engine', 'wreckEngine']]) {
    if (!bench.SPOTS[spot]) continue;
    await H.spot(spot); G.ui.showHUD(false); await settle(60); await shot(name);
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
  await H.spot('seaSunsetBack'); G.ui.showHUD(false); await shot('ch6-journey');
} else if (ch === 7) {
  for (let i = 0; i < 40 && !G.chapter.ready; i++) await run(0.25);
  P.wet = 0.3; I.keys.add('KeyW'); await run(4); await shot('ch7-crawl');
  I.keys.delete('KeyW');
  const n = G.chapter.sites[0];
  P.pos.set(n.x + 0.5, 0, n.z - 1.4); await run(0.8);
  I.keys.add('Space'); await run(3); await shot('ch7-dig');
  for (let i = 0; i < 12 && G.chapter.stage !== 'lay'; i++) await run(0.5);
  await run(3); await shot('ch7-lay');
  I.keys.delete('Space');
}
return { ch, out, errs: (window.__errs || []).slice(0, 4) };
