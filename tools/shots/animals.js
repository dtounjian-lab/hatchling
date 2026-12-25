// Portraits: each animal from the side and from in front, in the water and the light the game gives it.
// ?only=dolphin,turtle in the address takes only those.
const G = game, P = G.player, V = P.pos.constructor, out = [];
const cam = G.camera, U = new V();
// (the fish near the lens have a finer shape: sort them again for the place this picture is taken from)
const sort = () => { const F = G.fish; for (const b of F.batches.values()) b.begin(cam.position); for (const s of F.schools) if (s.f && s.batch && !s.asleep) F._write(s); for (const b of F.batches.values()) b.end(); };
const frame = async (name, pos, yaw, len, { up = 0.12, side = 1.05, front = true, pitch = 0 } = {}) => {
  const f = new V(Math.sin(yaw), 0, Math.cos(yaw)), r = new V(f.z, 0, -f.x);
  const fov = cam.fov; cam.fov = 42; cam.updateProjectionMatrix();
  cam.position.copy(pos).addScaledVector(r, len * side).addScaledVector(f, len * 0.18); cam.position.y += len * up; cam.lookAt(pos); cam.updateMatrixWorld(); sort();
  await H.shot(name + '-side', 1280);
  if (front) { cam.position.copy(pos).addScaledVector(f, len * 0.85).addScaledVector(r, len * 0.42); cam.position.y += len * up * 0.9; cam.lookAt(pos.x + f.x * len * 0.25, pos.y, pos.z + f.z * len * 0.25); cam.updateMatrixWorld(); sort(); await H.shot(name + '-front', 1280); }
  cam.fov = fov; cam.updateProjectionMatrix(); out.push(name);
};
const M = 2.1, only = (new URLSearchParams(location.search).get('only') || '').split(',').filter(Boolean), want = (n) => !only.length || only.includes(n);
if (want('barracuda')) { await H.spot('seaBarracuda'); const s = G.fish.nearest('barracuda', P.pos); const f = s.f; await frame('barracuda', new V(f[0], f[1], f[2]), Math.atan2(f[3], f[5]), 1.2 * M); }
for (const [n, k, len] of [['grunt', 'french_grunt', 0.2], ['tang', 'blue_tang', 0.25], ['snapper', 'yellowtail_snapper', 0.4], ['angelfish', 'queen_angelfish', 0.35], ['parrotfish', 'stoplight_parrotfish', 0.4], ['sergeant', 'sergeant_major', 0.15]]) {
  if (!want(n)) continue; const s = G.fish.nearest(k, P.pos); if (!s) continue; P.placeAt(new V(s.anchor.x, s.anchor.y + 3, s.anchor.z + 14), Math.PI, 'swim'); for (let i = 0; i < 12; i++) G.step(0.1);
  const f = s.f; await frame('f-' + n, new V(f[0], f[1], f[2]), Math.atan2(f[3], f[5]), len * M * 1.25, { front: false });
}
if (want('stingray')) { await H.spot('seaStingray'); const s = G.fish.nearest('southern_stingray', P.pos), f = s.f; await frame('stingray', new V(f[0], f[1], f[2]), Math.atan2(f[3], f[5]), 1.4 * M, { up: 0.5 }); }
if (want('tiger')) { await H.spot('seaTiger'); const sh = G.sharks.filter((s) => s.type === 'tiger').sort((a, b) => a.pos.distanceToSquared(P.pos) - b.pos.distanceToSquared(P.pos))[0]; await frame('tiger', sh.pos.clone(), sh.yaw, 3.6 * M, { side: 0.85 }); }
for (const t of ['blacktip', 'bull', 'nurse']) { if (!want(t)) continue; const sh = G.sharks.find((s) => s.type === t); if (!sh) continue; P.placeAt(new V(sh.pos.x + 9, sh.pos.y, sh.pos.z + 9), Math.PI, 'swim'); for (let i = 0; i < 10; i++) G.step(0.05); await frame(t, sh.pos.clone(), sh.yaw, (sh.size || 2) * M * 0.9, {}); }
if (want('dolphin')) { await H.spot('seaDolphins'); const L = G.dolphins.list, ok = (q) => Math.abs(q.fwd.y) < 0.12 && q.pos.y < -2 && q.pos.y > -9; for (let i = 0; i < 80 && !L.some(ok); i++) G.step(0.1); const d = L.find(ok) || L[0]; for (const q of L) if (q !== d && q.pos.distanceTo(d.pos) < 9) q.pos.y -= 60; G.dolphins.batch.begin(); for (const q of L) G.dolphins.draw(q.pos, q.fwd, q.roll, q.size, q.ph, q.amp, q.bend, q.arch, q.seed); G.dolphins.batch.end(); await frame('dolphin', d.pos.clone(), Math.atan2(d.fwd.x, d.fwd.z), 2.6 * M, { side: 0.8 }); }
if (want('manatee')) { await H.spot('seaManatee'); const l = G.dolphins.manatees.list; let b = l[0]; for (const m of l) if (m.pos.distanceToSquared(P.pos) < b.pos.distanceToSquared(P.pos)) b = m; await frame('manatee', b.pos.clone(), b.yaw ?? 0, 3 * M, {}); }
// herself, grown and small
for (const [n, g, z] of [['turtle', 0.95, -240], ['young', 0.3, -240]]) { if (!want(n)) continue; P.growth = g; P.visible = true; P.placeAt(new V(0, -6, z), Math.PI * 0.8, 'swim'); G.rig.snap(P); P.invuln = 0; for (let i = 0; i < 20; i++) G.step(0.05); await frame(n, P.pos.clone(), P.yaw, P.size * 1.5, {}); }
return out;
