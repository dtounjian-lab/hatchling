// The places under water, from where she comes to them: the same spots before and after a change to the reef.
// ?ch=2, 3, 4, 6 or 8 takes that chapter's; &only=garden,arch takes those. The names are put together into sheets by tools/shots/sheet.py.
const G = game, P = G.player, V = P.pos.constructor, out = {}, q = new URLSearchParams(location.search), only = (q.get('only') || '').split(',').filter(Boolean), W = +(q.get('sw') || 1000);
// [name, chapter, x, y, z, yaw, pitch, growth]
const HOME = 0, OUT = Math.PI;
const S = [
  ['fans-a', 2, 0, -1.6, -54, OUT, -0.16, 0], ['fans-b', 2, 1, -2.6, -68, OUT, -0.12, 0],
  ['garden-a', 3, 0, -3.6, -96, OUT, -0.12, 0.05], ['garden-b', 3, 3, -5.2, -116, OUT, -0.16, 0.1], ['garden-c', 3, 2, -5.6, -134, OUT, -0.1, 0.2],
  ['reef-a', 3, 26, -7.2, -150, OUT, -0.05, 0.3], ['arch-a', 3, 4, -8.2, -230, OUT, 0.02, 0.35], ['arch-b', 3, 4, -8.8, -250, OUT, 0.04, 0.35], ['reef-b', 3, 6, -9.5, -325, OUT, -0.05, 0.4],
  ['weed-a', 3, 4, -3, -455, OUT, -0.1, 0.45], ['weed-b', 3, -18, -13, -492, OUT, -0.08, 0.45],
  ['wall-a', 3, -6, -12, -838, OUT, -0.05, 0.9], ['drop-a', 3, -8, -40, -1062, OUT, -0.25, 0.9],
  ['wall-b', 4, 0, -13, -842, OUT, -0.02, 1], ['wall-c', 4, 6, -14, -862, OUT - 0.5, -0.04, 1],
  ['wall-far', 4, 0, -13, -806, OUT - 0.3, 0, 1], ['wall-mid', 4, 4, -14, -826, OUT - 0.38, 0, 1], ['wall-mate', 5, 0, -13, -806, OUT - 0.3, 0, 1],
  ['arch-far', 3, 3, -7.4, -205, OUT, 0, 0.3], ['arch-early', 3, 3, -7.8, -218, OUT, 0, 0.35],
  ['home-a', 6, 1, -12.6, -430, HOME, -0.03, 1], ['home-arch', 6, 3, -9.4, -300, HOME, 0, 1], ['glow-a', 6, 0, -8.4, -206, HOME, -0.06, 1], ['glow-b', 6, 2, -7.6, -186, HOME, -0.1, 1], ['home-fans', 6, 0, -5, -96, HOME, -0.05, 1],
  ['day-garden', 8, 0, -3.8, -98, OUT, -0.12, 1], ['day-arch', 8, 4, -8.2, -234, OUT, 0.02, 1],
];
if (G.chapter.ghost) { G.chapter.ghost.state = 'done'; if (G.ghostNet) G.ghostNet.mesh.visible = false; }
const R = G.renderer;
if (G.nets) G.nets.update = () => null; if (G.boats) G.boats.update = () => ({ drone: 0, pitch: 1, damage: 0, hullHit: false }); // (nobody runs her down while she sits for a picture)
if (G.chapterIndex === 8) { for (let i = 0; i < 60; i++) { G.step(0.05); await H.sleep(4); } await H.sleep(4300); G.ui.showHUD(false); }
for (const [name, ch, x, y, z, yaw, pitch, g] of S) {
  if (ch !== G.chapterIndex || (only.length && !only.some((o) => name.startsWith(o)))) continue;
  P.growth = g; P.control = false; P.invuln = 999; P.health = P.maxHealth; G.rig.override = null;
  const at = new V(x, y, z); if (G.reef.surface) at.y = Math.max(y, G.reef.surface(x, z) + 1 + P.size * 0.3, G.reef.rockY(x, z) + 1 + P.size * 0.3);
  P.placeAt(at, yaw, 'swim'); G.rig.snap(P);
  for (let i = 0; i < 30; i++) { for (let k = 0; k < 100 && G.frozen; k++) await H.sleep(60); P.pos.copy(at); P.vel.set(0, 0, 0); P.breath = 1; P.aimPitch = P.pitch = pitch; P.aimYaw = P.yaw = yaw; if (G.chapter.revealing) { G.chapter.revealing = false; G.rig.override = null; } G.step(0.1); }
  R.info.autoReset = false; R.info.reset(); G.post.render(1 / 60); const c = R.info.render.calls, t = R.info.render.triangles; R.info.autoReset = true;
  out[name] = `${c} draws ${(t / 1000).toFixed(0)}k tris, reef ${JSON.stringify(G.reef.stats())}, fish ${G.fish.stats.drawn}` + (q.has('by') ? ' ' + G.reef.streams.filter((s) => s.mesh && s.mesh.visible).map((s) => [s.name, s.drawn, Math.round(s.drawn * s.tris / 1000)]).sort((a, b) => b[2] - a[2]).slice(0, 14).map((l) => l.join(':')).join(' ') + ' | fish ' + [...G.fish.batches].flatMap(([k, b]) => [[k, b], [k + '~', b.far]]).filter(([, b]) => b && b.mesh.visible).map(([k, b]) => [k, b.n, Math.round(b.n * b.mesh.geometry.index.count / 3000)]).sort((a, b) => b[2] - a[2]).slice(0, 12).map((l) => l.join(':')).join(' ') : '');
  if (q.has('by')) { // (what the bright fish and the big ones cost here: the same picture without them)
    const hid = [...G.fish.batches].filter(([k]) => ['hogfish', 'blue_angelfish', 'rock_beauty', 'queen_triggerfish', 'porkfish', 'spotfin_butterflyfish', 'scrawled_cowfish', 'spotted_eagle_ray', 'tarpon', 'snook', 'goliath_grouper'].includes(k)).flatMap(([, b]) => [b, b.far]).filter((b) => b && b.mesh.visible);
    for (const b of hid) b.mesh.visible = false; R.info.autoReset = false; R.info.reset(); G.post.render(1 / 60); out[name] = `bright and big: ${c - R.info.render.calls} draws ${Math.round((t - R.info.render.triangles) / 1000)}k | ` + out[name]; R.info.autoReset = true; for (const b of hid) b.mesh.visible = true; G.post.render(1 / 60);
  }
  await H.shot(name, W);
}
return out;
