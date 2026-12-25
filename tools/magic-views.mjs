// The places the four rare moments are looked at from (tools/magic-test.mjs look). Each runs in the page and leaves a drawn frame behind.
export const views = {
  glow: {
    // behind her, as she swims
    a: () => { begin(); const S = game.today.magic; put(6, -5, -150, Math.PI); drive(1); S.acts.glow.glow.k = 1; key('KeyW', true); drive(5, (t, P) => { P.aimYaw = Math.PI + 0.6 * Math.sin(t * 0.9); P.aimPitch = 0.05; }); settle(); return { on: !!S.on, k: S.acts.glow.glow.k }; },
    // a dash
    b: () => { drive(2.2, (t, P) => { P.aimYaw = Math.PI; }); game.input.pressed.add('KeyX'); drive(0.45); settle(); },
    // she turns and looks back along it
    c: () => { drive(2, (t, P) => { P.aimYaw = Math.PI; }); drive(2.4, (t, P) => { P.aimYaw = P.yaw + 1.1; }); drive(1.2, (t, P) => { P.aimYaw = P.yaw; }); settle(); },
    // a heart, seen from fifteen away, a few seconds after it was closed
    d: () => {
      const h = [], X = -20, Z = -350, Y = -11; for (let i = 0; i <= 60; i++) { const a = (i / 60) * 2 * Math.PI, x = 16 * Math.sin(a) ** 3, y = 13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a); h.push([X + x * 0.85, Y, Z - y * 0.85]); }
      h.push(h[1], h[2]); const st = along(h, 2.6); put(X, Y, Z - 4.3, Math.PI * 0.72); key('KeyW', true); let n = 0; along.done = false; while (!along.done && n++ < 40) drive(0.5, st); window.__n = n * 0.5;
      drive(1.4, (t, P) => { P.aimPitch = -0.3; }); key('KeyW', false); put(X + 40, -9, Z, 0); drive(2.5); lens([X, -1.2, Z + 17], [X, -11, Z - 1], 75); drive(0.1); settle(); return { took: window.__n };
    },
    // the same straight from above, and from further off
    e: () => { lens([-20, 14, -346], [-20, -11, -350], 60); drive(0.1); settle(); },
    h: () => { lens([-20 + 26, -5, -324], [-20, -11, -350], 62); drive(0.1); settle(); },
    // on the surface, from the air
    f: () => { lens(null); put(30, -0.4, -300, Math.PI); key('KeyW', true); drive(5, (t, P) => { P.aimYaw = Math.PI + 0.5 * Math.sin(t * 1.1); P.aimPitch = 0.05; }); settle(); },
    // keeping still
    g: () => { key('KeyW', false); put(6, -5, -150, Math.PI); drive(6); settle(); },
  },
  manta: {
    // it comes in
    a: () => { hold(); put(8, -6, -250, Math.PI); begin(); const M = game.today.magic, A = M.on; window.act = A; const R = M.rec; while (M.T < 9.5) drive(0.5, (t, P) => { P.aimYaw = Math.atan2(A.at.pos.x - P.pos.x, A.at.pos.z - P.pos.z); P.aimPitch = 0.05; }); settle(); return { rec: R, d: A.at.pos.distanceTo(game.player.pos).toFixed(1), y: A.at.pos.y.toFixed(1), bed: A.bed(R.x, R.z).toFixed(1) }; },
    // it circles, low
    h: () => { const M = game.today.magic; let was = 1e9, n = 0; while (M.T < 40 && n++ < 400) { drive(0.1, (t, P) => { P.aimYaw = Math.atan2(act.at.pos.x - P.pos.x, act.at.pos.z - P.pos.z); P.aimPitch = 0.2; }); const d = act.at.pos.distanceTo(game.player.pos); if (d < 13 && d > was - 0.2) break; was = d; } settle(); return { T: M.T.toFixed(1), d: act.at.pos.distanceTo(game.player.pos).toFixed(1), dy: (act.at.pos.y - game.player.pos.y).toFixed(1) }; },
    b: () => { drive(7, (t, P) => { P.aimYaw = Math.atan2(act.at.pos.x - P.pos.x, act.at.pos.z - P.pos.z); P.aimPitch = Math.atan2(act.at.pos.y - P.pos.y, 20); }); settle(); return { d: act.at.pos.distanceTo(game.player.pos).toFixed(1) }; },
    // she goes after it, and is taken along
    c: () => { const M = game.today.magic; key('KeyW', true); let n = 0; while (!act.hang && n++ < 90) drive(0.5, (t, P) => { const q = act.slot(1, V3(0, 0, 0)).addScaledVector(act.at.vel, 0.5); P.aimYaw = Math.atan2(q.x - P.pos.x, q.z - P.pos.z); P.aimPitch = Math.atan2(q.y - P.pos.y, Math.hypot(q.x - P.pos.x, q.z - P.pos.z)); }); key('KeyW', false); const at = M.T; drive(4.5); settle(); return { took: n / 2, at: at.toFixed(1), hang: act.hang, r: M.rec.r, v: game.player.vel.length().toFixed(1) }; },
    // over the reef
    d: () => { drive(4.2); settle(); return { v: game.player.vel.length().toFixed(1), z: game.player.pos.z.toFixed(0) }; },
    // the bank
    e: () => { const M = game.today.magic; while (M.T < M.rec.r / 1000 + 15.7) drive(0.1); settle(); return { roll: act.at.roll.toFixed(2), y: act.at.pos.y.toFixed(1), hang: act.hang, told: M.told, off: act.slot(act.side, V3(0, 0, 0)).distanceTo(game.player.pos).toFixed(2) }; },
    // from outside, the same second
    f: () => { const p = act.at.pos, v = act.at.vel.clone().normalize(); lens([p.x + v.x * 13 + v.z * 9, p.y - 6.5, p.z + v.z * 13 - v.x * 9], [p.x, p.y, p.z], 66); drive(0.05); settle(); },
    // and away
    g: () => { lens(null); const M = game.today.magic; while (M.on && M.T < M.rec.r / 1000 + 24.5) drive(0.1); settle(); return { hang: act.hang, d: act.at.pos.distanceTo(game.player.pos).toFixed(1) }; },
  },
  stars: {
    // as she sees it, from the surface: a bright one, and what stays of it
    a: () => { hold(); put(6, -0.4, -260, Math.PI, 0.35); begin(); const M = game.today.magic, A = (window.act = M.on), l = A.list.filter((s) => s.m > 0.72 && s.t > M.T + 2 && s.t < 90 && s.mid.y < 0.45 && Math.cos(Math.atan2(s.mid.x, s.mid.z) - Math.PI) > 0.4).sort((p, q) => q.m - p.m), b = (window.best = l[0]); const face = (window.face_ = (s) => { const P = game.player; P.aimYaw = P.yaw = Math.atan2(s.mid.x, s.mid.z); P.aimPitch = 0.3; }); while (M.T < b.t + b.dur * 0.66) drive(1 / 30, () => face(b)); settle(3); const c = game.camera, q = b.mid.clone().multiplyScalar(500).add(c.position).project(c); return { n: A.list.length, best: [b.t.toFixed(1), b.m, b.dur], T: M.T, on: q.toArray().map((x) => +x.toFixed(2)), cam: c.position.y.toFixed(1), exp: game.atmos.grade.exp }; },
    b: () => { drive(0.6, () => face_(best)); settle(3); },
    // two or three of the fainter ones, higher up
    c: () => { const M = game.today.magic, l = act.list.filter((s) => s.t > M.T + 1); let q = l[0]; for (let i = 0; i + 1 < l.length; i++) if (l[i + 1].t - l[i].t < 0.4) { q = l[i + 1]; break; } while (M.T < q.t + q.dur * 0.5) drive(1 / 30, () => face_(q)); const P = game.player.pos; lens([P.x, 1.6, P.z], [P.x + q.mid.x * 50, 1.6 + 18, P.z + q.mid.z * 50], 70); drive(1 / 60); settle(3); lens(null); return { T: M.T, m: q.m }; },
    // the one that does not go out
    d: () => { const M = game.today.magic, P = game.player; put(P.pos.x, -0.4, P.pos.z, Math.PI, 0.2); while (!M.rec.b && M.T < 170) drive(0.25); const f = () => { P.aimYaw = P.yaw = Math.atan2(M.rec.sx - P.pos.x, M.rec.sz - P.pos.z) + 0.1; P.aimPitch = 0.25; }; window.f_ = f; while (M.T < M.rec.b / 1000 + 1.4) drive(1 / 30, f); settle(3); return { T: M.T, rec: M.rec, d: Math.hypot(M.rec.sx - P.pos.x, M.rec.sz - P.pos.z), moon: game.skyfx.moonIrr.toArray(), wb: game.skyfx.wb.toArray(), star: game.skyfx.star }; },
    e: () => { drive(1.6, f_, 1 / 30); settle(3); },
    k: () => { drive(0.7, f_, 1 / 30); settle(3); },
    f: () => { const M = game.today.magic; while (M.T < M.rec.b / 1000 + 3.9 + 0.7) drive(1 / 30, f_); settle(3); return { told: M.told, T: M.T }; },
    g: () => { drive(1.1, f_, 1 / 30); settle(3); },
    // on the sand
    h: () => { const M = game.today.magic, R = M.rec; drive(5, f_); put(R.sx + 9, -8, R.sz + 13, Math.atan2(-9, -13) + 0.35, -0.2); drive(1.2); settle(); return { y: act.at.y.toFixed(1), told: M.told }; },
    i: () => { const M = game.today.magic, R = M.rec; put(R.sx + 24, -5, R.sz + 30, Math.atan2(-24, -30) + 0.2, -0.15); drive(1.2); settle(); },
    l: () => { const a = act.at; lens([a.x + 3.2, a.y + 1.3, a.z + 3.6], [a.x, a.y + 0.2, a.z], 50); drive(0.05); settle(); lens(null); },
    // she takes it
    j: () => { const M = game.today.magic, a = act.at; put(a.x + 2, a.y + 1, a.z + 2, Math.atan2(-2, -2), -0.2); drive(1.0); settle(); return { k: M.rec.k, star: M.notes.star }; },
  },
  whale: {
    a: () => { hold(); put(8, -9, -330, Math.PI); begin(); const M = game.today.magic; window.act = M.on; while (!M.rec.r) drive(0.5); while (M.T < M.rec.r / 1000 + 13) drive(0.5); const f = () => { const P = game.player, p = act.pos; P.aimYaw = Math.atan2(p.x - P.pos.x, p.z - P.pos.z) + 0.12; P.aimPitch = Math.atan2(p.y - P.pos.y, 34) + 0.02; }; window.f_ = f; drive(2, f); settle(); return { rec: M.rec, d: act.pos.distanceTo(game.player.pos).toFixed(1), y: act.pos.y.toFixed(1) }; },
    b: () => { drive(7, f_); settle(); return { d: act.pos.distanceTo(game.player.pos).toFixed(1), roll: act.roll.toFixed(2) }; },
    c: () => { drive(6, f_); settle(); return { d: act.pos.distanceTo(game.player.pos).toFixed(1), roll: act.roll.toFixed(2), told: game.today.magic.told }; },
    // she swims at it
    d: () => { key('KeyW', true); let m = 99; drive(9, (t, P) => { f_(); m = Math.min(m, act.pos.distanceTo(P.pos)); }); settle(); return { near: m.toFixed(1), d: act.pos.distanceTo(game.player.pos).toFixed(1), gone: act.gone.toFixed(1) }; },
    e: () => { drive(5, f_); key('KeyW', false); settle(); return { d: act.pos.distanceTo(game.player.pos).toFixed(1), on: !!game.today.magic.on }; },
  },
};
