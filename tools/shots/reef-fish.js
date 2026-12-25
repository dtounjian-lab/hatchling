// The bright fish of the reef, close up in the game, each where it lives. Run with tools/shot.mjs --run (see way.js).
// window.ONLY: names to take, window.NTH: which of a kind's homes
const G = game, P = G.player, V = P.pos.constructor, F = G.fish, out = {};
const KINDS = ['hogfish', 'blue_angelfish', 'rock_beauty', 'queen_triggerfish', 'porkfish', 'spotfin_butterflyfish', 'scrawled_cowfish', 'spotted_eagle_ray'];
P.growth = 0.3; P.invuln = 999; P.control = false; G.ui.showHUD(false); if (G.nets) G.nets.update = () => null;
const S = 29, step = async (n, her) => { for (let i = 0; i < n; i++) { for (let k = 0; k < 60 && G.frozen; k++) await H.sleep(60); P.pos.copy(her); P.vel.set(0, 0, 0); P.breath = 1; G.step(0.05); if (i % 4 === 0) await H.sleep(2); } };
for (const kind of KINDS) {
  if (window.ONLY && !window.ONLY.includes(kind)) continue;
  const all = F.schools.filter((s) => s.kind === kind && s.f && s.beh !== 'clean'), s = all[(window.NTH || 0) % all.length];
  if (!s) { out[kind] = 'none'; continue; }
  if (kind === 'spotted_eagle_ray') {
    const at = new V(6, -5, -190); P.placeAt(at, Math.PI, 'swim'); G.rig.override = null; s.life.t = 0.1; await step(4, at);
    for (let i = 0; i < 700 && !(s.life.on && s.life.u > 3); i++) await step(1, at);
  } else {
    const her = s.center.clone(); her.y = Math.min(-1, her.y + 4); her.z += 11; P.placeAt(her, Math.PI, 'swim'); await step(130, her);
    for (let i = 0; i < 400 && s.life && s.life.mode !== 'eat'; i++) await step(1, her);
  }
  const L = s.sp.len * 2.1 * s.scale * (kind === 'spotted_eagle_ray' ? 2 : 1), her = P.pos.clone(), K = Math.max(3.1, L * (kind === 'spotted_eagle_ray' ? 1.15 : 1.75)), fov = Math.min(44, 2 * Math.atan(L * 0.72 / K) * 57.3), spin = { spotted_eagle_ray: 0.9 }[kind] ?? 0.5;
  for (let v = 0; v < 2; v++) {
    const f = s.f, c = new V(f[0], f[1], f[2]), h = new V(f[3], 0, f[5]).normalize(), side = new V(h.z, 0, -h.x), best = { d: -1 };
    // from the side with nothing in the way
    for (const sg of [1, -1]) for (const a of [0.2, spin, -0.4, 0.9]) { const p = c.clone().addScaledVector(side, sg * K * Math.cos(a)).addScaledVector(h, K * Math.sin(a)); p.y = Math.max(c.y + L * (kind === 'spotted_eagle_ray' ? 0.42 : 0.16), F._top(p.x, p.z) + 0.25); const k = 5 - Math.max(0, p.y - c.y - L * 0.2) * 3 - (F._top((p.x + c.x) / 2, (p.z + c.z) / 2) > (p.y + c.y) / 2 - 0.1 ? 4 : 0) - Math.abs(a - spin) - (G.reef.grownAt(p.x * 0.6 + c.x * 0.4, p.z * 0.6 + c.z * 0.4, 0.3) ? 3 : 0) - (G.reef.grownAt(p.x, p.z, 0.4) ? 3 : 0); if (k > best.d) { best.d = k; best.p = p; } }
    G.rig.override = { pos: best.p, look: c, fov, lambda: 80, follow: 80 }; await step(3, her);
    G.camera.position.copy(best.p); G.camera.lookAt(new V(f[0], f[1], f[2])); G.camera.fov = fov; G.camera.updateProjectionMatrix(); G.camera.updateMatrixWorld(); G.post.render(1 / 60);
    await H.shot(kind + v, 900); await step(24, her);
  }
  out[kind] = { homes: all.length, mode: s.life && s.life.mode, at: [s.f[0], s.f[1], s.f[2]].map((x) => +x.toFixed(1)) };
}
return out;
