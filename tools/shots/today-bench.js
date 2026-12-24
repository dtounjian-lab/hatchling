// Frame times in today's outing, with everything of Today's in the world and then with it taken out again
// (the same page, the same views), so the difference is what Today costs.
//   node tools/shot.mjs --url "/?ch=8&today=2026-12-24&q=high" --run tools/shots/today-bench.js
// Wall time per frame (update and render, one GPU sync at the end), as PROGRESS.md's numbers are taken.
const G = game, P = G.player, V = P.pos.constructor, T = G.today, Gd = G.garden;
const run = async (sec) => { for (let i = 0; i < sec * 20; i++) { G.step(0.05); await H.sleep(4); } };
await run(3); await H.sleep(4300); await run(0.5);
// a full garden: sixteen plots of every age, five relics, the fish that come with it
const DAY = 86400000, now = Date.now();
Gd.local.plots = Array.from({ length: 16 }, (_, i) => ({ k: i % 14, s: 1000 + i * 37, t: now - ((i * 5) % 13) * DAY, by: 'Nokomis', sp: 'loggerhead' }));
Gd.local.relics = [0, 1, 2, 3, 4].map((k) => ({ k, t: now, by: 'Nokomis' }));
Gd.dirty = true;
const S = Gd.site, R = T.missions.find((m) => m.id === 'run'), K = T.missions.find((m) => m.id === 'ridley');
const ring = R ? R.lay()[1] : { x: -15, y: -4, z: -169 }, net = K ? K.where() : new V(-112, -9.6, -430);
const SPOTS = {
  surface: [new V(6, -0.3, -128), Math.PI, 0.02],
  garden: [new V(S.x + 2.5, S.y + 3.2, S.z + 9), Math.PI, -0.25],
  ring: [new V(ring.x + 1, ring.y - 0.4, ring.z + 9), Math.PI, 0],
  ridley: [new V(net.x + 4, net.y + 0.8, net.z + 7), Math.PI + 0.5, -0.1],
  trench: [new V(-16, -29.2, -582), Math.PI * 0.75, 0.06],
};
const px = new Uint8Array(4), gl = G.renderer.getContext();
const measure = async (name) => {
  const [pos, yaw, pitch] = SPOTS[name];
  P.placeAt(pos.clone(), yaw, 'swim'); P.aimPitch = pitch; P.control = false; G.rig.override = null; G.rig.snap(P);
  for (let i = 0; i < 12; i++) { G.step(0.1); P.aimPitch = pitch; }
  // (followers catch up, shaders compile, the GPU's clocks come up)
  for (let i = 0; i < 150; i++) { G.update(1 / 60); G.input.endFrame(); G.post.render(1 / 60); if (i % 30 === 29) { gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); await H.sleep(1); } }
  const best = [];
  for (let k = 0; k < 3; k++) best.push((await bench.measure(G, 60)).ms);
  const m = await bench.measure(G, 30);
  return { ms: Math.min(...best), all: best, calls: m.calls, mtris: m.mtris };
};
const out = { tier: G.tier.id, px: [G.renderer.domElement.width, G.renderer.domElement.height], with: {}, without: {} };
for (const k of Object.keys(SPOTS)) out.with[k] = await measure(k);
// CPU cost of Today's own update, a frame
{ const [pos, yaw] = SPOTS.garden; P.placeAt(pos.clone(), yaw, 'swim'); G.rig.snap(P); await run(1);
  const t0 = performance.now(); for (let i = 0; i < 600; i++) { T.updateOuting(1 / 60); T.update(1 / 60); } out.cpuPerFrame = +((performance.now() - t0) / 600).toFixed(4); }
// everything of Today's out of the world again
for (const m of T.missions) m.end();
T.missions = [];
G.followers.end(); G.followers.on = false;
Gd.group.visible = false; Gd.shown = false; Gd.update = () => {};
if (Gd.fishA) { G.fish.removeSchool(Gd.fishA); Gd.fishA = null; } if (Gd.fishB) { G.fish.removeSchool(Gd.fishB); Gd.fishB = null; }
for (const k of Object.keys(SPOTS)) out.without[k] = await measure(k);
out.adds = Object.fromEntries(Object.keys(SPOTS).map((k) => [k, +(out.with[k].ms - out.without[k].ms).toFixed(2)]));
out.errs = (window.__errs || []).slice(0, 5);
return out;
