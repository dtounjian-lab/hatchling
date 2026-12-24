// Phase 2 judge sets from the gameplay camera: the hatching morning (S1..S4) and the nesting evening (T1..T4).
// window.SKY_SET = 'sunrise' | 'sunset' | 'night' | 'both' (default), window.SKY_TYPE to force a sky type.
// Run each set on a fresh page: frames that visit the sea change the chapter.
const P = game.player; const M = (await import('/src/world/ephemeris.js')).MOMENT;
const base = await import('/src/chapters/base.js');
P.invuln = 999; game.skyClock.hold = true; game.ui.showHUD(false);
// (keep the run from ending when a capture takes her into the water: the next chapter would reset the clock)
if (game.chapter) game.chapter.caughtLock = true;
// (in the nesting chapter the two shimmering nest markers are game interface, not scenery: park the chapter so they fade)
if (game.chapterIndex === 7 && game.chapter.sites) game.chapter.stage = 'done';
const land = async (name, ms, x, z, yaw, pitch, sky, sibs = 10, sec = 2.2) => {
  game.setTime(ms); game.skyfx.setSkyType(window.SKY_TYPE || sky); game.skyfx.cutCube && game.skyfx.cutCube();
  const at = game.landmarks.freeNear(x, z, 1.0);
  P.placeAt(P.pos.clone().set(at.x, 0, at.z), yaw, 'land'); P.aimPitch = pitch; game.rig.snap(P);
  game.crowd.clear();
  let sd = 11 + Math.round(x * 13 + z * 7); const rnd = () => { sd = (sd * 1664525 + 1013904223) >>> 0; return sd / 4294967296; };
  const fx = Math.sin(yaw), fz = Math.cos(yaw);
  for (let i = 0; i < sibs; i++) {
    const side = (i % 2 ? 1 : -1) * (1.1 + rnd() * 3.2), ahead = 1.6 + rnd() * 7;
    const a = base.spawnSibling(game.crowd, game.species, P.pos.clone().add({ x: fx * ahead + fz * side, y: 0, z: fz * ahead - fx * side }), 0); if (a) a.pos.y = 0;
  }
  // (she has crawled here from the water: by mid beach she is dry and dusted with sand)
  P.wet = z > 22 ? 0 : z > 12 ? 0.3 : 0.7;
  game.input.keys.add('KeyW');
  for (let i = 0; i < sec * 10; i++) { H.step(0.1); P.aimPitch = pitch; await H.sleep(6); }
  // (many frames at the real rate: the clouds and the sky cube settle)
  // (then she pauses mid-stride while the clouds and the sky cube settle: many frames at the real rate)
  game.input.keys.delete('KeyW');
  for (let i = 0; i < 130; i++) { H.step(1 / 60); P.aimPitch = pitch; if (i % 2) await H.sleep(3); }
  await H.shot(name, 1440);
};
const sea = async (name, spot, ms, sky) => {
  await H.spot(spot); if (ms) game.setTime(ms); game.skyfx.setSkyType(window.SKY_TYPE || sky); game.ui.showHUD(false);
  for (let i = 0; i < 90; i++) { H.step(1 / 60); await H.sleep(4); }
  await H.shot(name, 1440);
};
const set = window.SKY_SET || 'both';
if (set === 'sunrise' || set === 'both') {
  await land('s-1', M.runStart + 4 * 60e3, 2, 40, Math.PI, 0.1, 'veil');
  await land('s-2', M.firstLight + 10 * 60e3, -5, 26, Math.PI * 0.94, 0.1, 'veil');
  await land('s-3', M.sunrise + 22 * 60e3, 3, 9, 0.12, 0.12, 'veil', 0, 1.2);
  // from the first waves, looking back at the island as the sun clears the dunes
  {
    game.setTime(M.sunrise + 25 * 60e3); game.skyfx.setSkyType(window.SKY_TYPE || 'veil'); game.crowd.clear();
    const W = await import('/src/world/water.js');
    P.placeAt(P.pos.clone().set(3, W.surfaceHeight(3, -15, game.time) - 0.05, -15), 0.2, 'swim'); P.aimPitch = 0.05; P.aimYaw = 0.2; game.rig.snap(P);
    // she floats at the surface, paddling gently toward the camera's view of the beach
    for (let i = 0; i < 150; i++) { game.setTime(M.sunrise + 25 * 60e3); P.aimPitch = 0.04; P.aimYaw = 0.2; if (P.pos.y < W.surfaceHeight(P.pos.x, P.pos.z, game.time) - 0.12) game.input.keys.add('Space'); else game.input.keys.delete('Space'); H.step(1 / 60); if (i % 2) await H.sleep(3); }
    game.input.keys.delete('Space');
    // (a swell can lift the surface over the lens: wait for a frame taken from above the water)
    // (and then for the meter to settle: the first second after the lens breaks the surface is burnt out)
    for (let i = 0, dry = 0; i < 700 && dry < 110; i++) { game.setTime(M.sunrise + 25 * 60e3); P.aimPitch = 0.04; P.aimYaw = 0.2; H.step(1 / 60); dry = game.atmos.underwater ? 0 : dry + 1; if (i % 4 === 0) await H.sleep(3); }
    await H.shot('s-4', 1440);
  }
}
if (set === 'sunset' || set === 'both') {
  await land('t-1', M.golden + 20 * 60e3, 2, 30, Math.PI, 0.08, 'fair', 6);
  await land('t-2', M.sunset - 7 * 60e3, -4, 9.6, Math.PI * 1.03, 0.1, 'veil', 4, 1.2);
  await sea('t-3', 'seaSunset', M.sunset - 12 * 60e3, 'veil');
}
// the nesting night, moon risen behind the dunes (its own run: the sea frame before it belongs to another chapter)
if (set === 'night' || set === 'both') {
  await land('t-4', M.moonrise + 55 * 60e3, 0, 40, -0.5, 0.24, 'veil', 0, 1.2);
}
return { info: game.skyfx.info, wb: game.skyfx.wb.toArray().map((v) => +v.toFixed(2)) };
