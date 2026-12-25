// Where she really swims: the robot of tools/human.mjs played as fast as the machine steps, writing down her place every two seconds of
// play. ?ch=2 (out past the bar), ?ch=3 (growing up), ?ch=6 (the way home). Returns rows [seconds, x, y, z, growth, how high above the sand].
const G = game, P = G.player, rows = [], wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), START = G.chapterIndex, K = G.input.keys;
const sand = G.reef.surface || (() => 0);
let t = 0, next = 0, up = false;
const to = (q) => { const dx = q.x - P.pos.x, dy = q.y - P.pos.y, dz = q.z - P.pos.z; return [Math.atan2(dx, dz), Math.atan2(dy, Math.hypot(dx, dz))]; };
const wall0 = performance.now();
while (t < 1500 && performance.now() - wall0 < 420000) {
  if (G.frozen) { await H.sleep(60); continue; }
  if (G.chapterIndex !== START) break;
  let go = [Math.PI, 0];
  if (START === 2) go = [Math.PI, P.breath < 0.3 ? 0.4 : P.pos.y > -1.2 ? -0.35 : 0];
  if (START === 3) {
    const cap = [0.3, 0.3, 0.55, 1, 1][G.zone ?? 1], full = P.growth >= cap - 0.001; let best = null, bd = 1e9;
    if (!full) for (const it of G.food.items) { if (!it.alive || it.type === 'plastic') continue; const m = G.species.diet(it.type, P.growth); if (m < 0.5) continue; const d = it.pos.distanceTo(P.pos) - m * 6; if (d < bd) { bd = d; best = it; } }
    go = best && bd < 70 ? to(best.pos) : [Math.PI, (P.pos.y < -14 ? 0.15 : -0.05)];
  }
  if (START === 6) go = to({ x: 0, y: -9, z: 5 });
  if (P.breath < 0.28) up = true; if (P.breath > 0.8) up = false;
  P.aimYaw += Math.max(-0.12, Math.min(0.12, wrap(go[0] - P.aimYaw))); P.aimPitch = up ? 0.7 : go[1];
  K.add('KeyW'); if (P.entangled && Math.random() < 0.3) G.input.pressed && G.input.pressed.add('Space');
  P.health = P.maxHealth;
  G.update(1 / 20); G.input.endFrame(); t += 1 / 20;
  if (t >= next) { next += 2; rows.push([Math.round(t), +P.pos.x.toFixed(0), +P.pos.y.toFixed(1), +P.pos.z.toFixed(0), +P.growth.toFixed(2), +(P.pos.y - sand(P.pos.x, P.pos.z)).toFixed(1)]); if (rows.length % 40 === 0) { G.post.render(1 / 60); await H.sleep(5); } }
}
return JSON.stringify(rows);
