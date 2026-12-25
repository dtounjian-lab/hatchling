// The fish, as she meets them: the first ledges of the reef, then each big school from close by, then the same school as she swims into it.
await H.spot('seaSchool');
const G = game, P = G.player, V = P.pos.constructor, F = G.fish, out = {};
G.atmos.sunset = false; P.growth = 0.45; P.invuln = 999; if (G.chapter.ghost) { G.chapter.ghost.state = 'done'; if (G.ghostNet) G.ghostNet.mesh.visible = false; }
const settle = (n = 10) => { for (let i = 0; i < n; i++) { G.step(0.1); P.breath = 1; } };
P.placeAt(new V(4, -5, -120), Math.PI, 'swim'); G.rig.snap(P); settle(30); await H.shot('arrive', 1280);
P.placeAt(new V(-10, -6, -240), Math.PI, 'swim'); G.rig.snap(P); settle(30); await H.shot('middle', 1280);
const cam = G.camera;
for (const [name, kind, d] of [['tang', 'blue_tang', 7], ['grunt', 'french_grunt', 6], ['snapper', 'yellowtail_snapper', 8], ['lookdown', 'lookdown', 6], ['spadefish', 'spadefish', 9], ['sardine', 'sardine', 6]]) {
  let s = null, bd = -1; for (const q of F.schools) if (q.kind === kind && q.f && !q.box && q.n > bd && q.anchor.z < -85 && q.anchor.z > -700) { bd = q.n; s = q; }
  if (!s) continue;
  const at = (dist, up = 0.5) => { const c = s.centroid, a = Math.atan2(4 - c.x, 30); P.placeAt(new V(c.x + Math.sin(a) * dist, Math.max(-0.8 - 40, Math.min(-1.2, c.y + up)), c.z + Math.cos(a) * dist), Math.atan2(-Math.sin(a), -Math.cos(a)), 'swim'); P.aimPitch = P.pitch = Math.atan2(-up, dist); G.rig.snap(P); };
  at(26); settle(20); at(d + (s.ext || 4) * 0.8); settle(4);
  await H.shot(name, 1280);
  // swim into it, with the key a player would hold; one picture from the edge, one among them, one as the flash runs out from her
  P.control = true; const t = [];
  for (let i = 0, k = 0; i < 90 && k < 3; i++) {
    const c = s.centroid, dc = P.pos.distanceTo(c); P.aimYaw = Math.atan2(c.x - P.pos.x, c.z - P.pos.z); P.aimPitch = Math.atan2(c.y - P.pos.y, Math.hypot(c.x - P.pos.x, c.z - P.pos.z)); P.breath = 1;
    if (dc > 3) G.input.keys.add('KeyW'); else G.input.keys.delete('KeyW');
    G.step(1 / 15);
    if (k === 0 && dc < 8) { k = 1; await H.shot(name + '-in1', 1280); }
    else if (k === 1 && (dc < 3.2 || i > 70)) { k = 2; await H.shot(name + '-in2', 1280); F._alarm(s, P.pos.x, P.pos.y, P.pos.z, 1); G.step(1 / 30); for (let q = 0; q < 5; q++) G.step(1 / 15); await H.shot(name + '-flash', 1280); k = 3; }
  }
  G.input.keys.delete('KeyW'); P.control = false;
  out[name] = { n: s.n, ext: +s.ext.toFixed(1), drawn: F.stats.drawn };
}
return out;
