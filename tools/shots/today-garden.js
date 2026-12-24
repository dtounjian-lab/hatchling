// The reef garden at several ages, for looking at (load with /?ch=8&today=YYYY-MM-DD).
// The garden shown is written straight into the solo garden: sixteen plots from a sprig planted today to a
// stand ten days old, and what three finished hunts brought up. Nothing here is how a garden is earned.
const G = game, P = G.player, V = P.pos.constructor, Gd = G.garden;
const run = async (sec) => { for (let i = 0; i < sec * 20; i++) { G.step(0.05); await H.sleep(4); } };
await run(3); await H.sleep(4300); await run(0.5);
const DAY = 86400000, now = Date.now();
const ages = [9, 0, 6, 2, 12, 4, 7, 1, 10, 3, 8, 0.2, 5, 14, 7.5, null];
const who = ['Nokomis', 'Luna'];
Gd.local.plots = ages.map((d, i) => (d === null ? null : { k: i % 14, s: 1000 + i * 37, t: now - d * DAY, by: who[i % 2], sp: 'loggerhead' }));
Gd.local.relics = [{ k: 0, t: now - 6 * DAY, by: 'Nokomis' }, { k: 1, t: now - 4 * DAY, by: 'Luna' }, { k: 2, t: now - 2 * DAY, by: 'Nokomis' }, { k: 3, t: now - DAY, by: 'Luna' }, { k: 4, t: now, by: 'Nokomis' }];
Gd.local.cut = 1;
Gd.dirty = true;
const S = Gd.site;
G.ui.showHUD(false);
const cam = async (name, from, to, fov = 55, at = null) => {
  P.placeAt(at || new V(S.x + 30, S.y + 6, S.z + 30), Math.PI, 'swim');
  G.rig.override = { pos: new V(S.x + from[0], S.y + from[1], S.z + from[2]), look: new V(S.x + to[0], S.y + to[1], S.z + to[2]), fov, lambda: 60, follow: 60 };
  await run(1.2); await H.shot(name, 1440);
};
await cam('garden-wide', [3, 8.5, 17], [0, 0, 0], 58);
await cam('garden-low', [-9, 1.6, 9.5], [0.5, 0.9, 0], 52);
await cam('garden-relics', [2.6, 1.5, 3.4], [0, 0.4, 0], 50);
await cam('garden-young-grown', [8.5, 1.7, 4.5], [5.5, 0.6, -2.5], 50);
// her beside a grown plot, with its label
G.rig.override = null; G.ui.showHUD(true);
{ const at = Gd.plots[0]; P.placeAt(new V(at.x + 1.2, at.y + 1.5, at.z + 2.2), Math.PI, 'swim'); P.aimPitch = -0.2; G.rig.snap(P); await run(1.5); await H.page('garden-label'); }
{ const at = Gd.plots[15]; P.placeAt(new V(at.x + 0.8, at.y + 1.4, at.z + 1.8), Math.PI, 'swim'); P.aimPitch = -0.2; G.rig.snap(P); await run(1.5); await H.page('garden-empty-plot'); }
{ const at = Gd.relicAt[0]; P.placeAt(new V(at.x + 0.6, at.y + 1.6, at.z + 2.4), Math.PI, 'swim'); P.aimPitch = -0.3; G.rig.snap(P); await run(1.5); await H.page('garden-relic-label'); }
return { grown: Gd.grown, planted: Gd.planted, fish: [Gd.fishA && Gd.fishA.n, Gd.fishB && Gd.fishB.n], kinds: Gd.kinds.map((h) => (h ? h.m.count : -1)), errs: window.__errs };
