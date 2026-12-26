// Shells beside a hatchling: every kind of whole shell on the beach, from the play camera as she passes it and from her own eyes.
// Twice the same lens, before and after a change. &only=shell_cockle,sunray_venus takes those. Sheets by tools/shots/sheet.py.
//   node tools/turn.mjs node tools/shot.mjs --base http://localhost:5182 --url "/?ch=1&q=high&mute" --w 1000 --h 640 --run tools/shots/shells.js --out .shots/shells-before
const G = game, P = G.player, V = P.pos.constructor, R = {}, only = (new URLSearchParams(location.search).get('only') || '').split(',').filter(Boolean);
await H.spot('beachDay'); G.ui.showHUD(false); P.invuln = 999; P.control = false;
if (G.crowd) G.crowd.clear();
const M4 = G.camera.matrixWorld.constructor, m = new M4(), at = [];
const near = (l) => l.sort((a, b) => Math.hypot(a.x, a.z - 24) - Math.hypot(b.x, b.z - 24))[0];
// the large ones that lie there once, the seashells of the tide line, and the small ones among the hash
for (const f of [...new Set(G.landmarks.items.map((i) => i.file))].filter((f) => /^shell_/.test(f))) { const i = near(G.landmarks.items.filter((q) => q.file === f)); at.push(['big-' + f.slice(6), i.x, i.z, i.r]); }
for (const k of [...new Set(G.seashells.items.map((i) => i.kind))]) { const i = near(G.seashells.items.filter((q) => q.kind === k)); at.push(['tide-' + k, i.x, i.z, i.len * 0.5]); }
const count = () => { const I = G.renderer.info; I.autoReset = false; I.reset(); G.post.render(1 / 60); const o = [I.render.calls, Math.round(I.render.triangles / 1000)]; I.autoReset = true; return o; };
const ground = (await import('/src/world/terrain.js')).beachY;
const pass = async (name, x, z, r) => {
  // (she goes by with the shell a hand's breadth from her flipper; toward the sea)
  const side = x > 0 ? -1 : 1, px = x + side * (r + 0.24), pz = z + 0.1; G.rig.override = null;
  P.placeAt(new V(px, 0, pz), Math.PI, 'land'); P.aimPitch = 0.02; G.rig.snap(P);
  for (let i = 0; i < 26; i++) { P.pos.x = px; P.pos.z = pz; G.step(1 / 30); await H.sleep(3); }
  R[name] = count(); await H.shot('play-' + name, 1000);
  const y = ground(x, z), a = side > 0 ? 0.6 : -0.6, d = r + 0.42;
  P.visible = false; G.rig.override = { pos: new V(x + Math.sin(a) * d, y + 0.17 + r * 0.35, z + Math.cos(a) * d), look: new V(x, y + r * 0.22, z), fov: 40, follow: 1000, lambda: 1000 };
  P.placeAt(new V(x + 1.4 * side, 0, z + 1.4), Math.PI, 'land');
  for (let i = 0; i < 20; i++) { G.step(1 / 30); await H.sleep(3); }
  R[name].push(...count()); await H.shot('eye-' + name, 1000);
  P.visible = true; G.rig.override = null;
};
for (const [n, x, z, r] of at) if (!only.length || only.some((o) => n.includes(o))) await pass(n, x, z, r);
// the small ones: whichever of each lies nearest to where she stands
P.placeAt(new V(3, 0, 16), Math.PI, 'land'); for (let i = 0; i < 40; i++) G.step(1 / 30);
R.types = G.debris.types.map((t) => [t.name, t.mesh.count, Math.round((t.mesh.geometry.index ? t.mesh.geometry.index.count : t.mesh.geometry.attributes.position.count) / 3)].join(':')).join(' ');
for (const t of G.debris.types) {
  if (!/^shell_|sand_dollar|chip_a|pebble_e/.test(t.name) || !t.mesh.count || (only.length && !only.some((o) => t.name.includes(o)))) continue;
  let b = null; for (let i = 0; i < t.mesh.count; i++) { t.mesh.getMatrixAt(i, m); const e = m.elements, d = Math.hypot(e[12] - 3, e[14] - 16) - 0.8 * Math.hypot(e[0], e[1], e[2]) * (t.real || 0.01) * 10; if (Math.abs(e[12]) < 38 && (!b || d < b[3])) b = [e[12], e[14], Math.hypot(e[0], e[1], e[2]) * (t.real || 0.005) * 0.5, d]; }
  if (b) await pass('hash-' + t.name, b[0], b[1], Math.max(b[2], 0.03));
}
return R;
