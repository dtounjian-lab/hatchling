// Does the lens keep still? Swims her between the reef's rocks, round tight corners and through the rooms of the wreck, and writes down
// how far the lens is from her, frame by frame.   node tools/turn.mjs node tools/camera.mjs --base http://localhost:5173 [--g 0.12,0.8] [--what reef,wreck,shark]
// swings: how often a minute the lens changes its mind (in and out again, or out and in, by more than 0.45 of her length).
// out / in: the fastest it draws back and comes in, lengths a second. blinks: how often she is there one frame and gone the next. hidden: share of the time rock stands between it and her. Needs the dev server (it asks the rocks themselves).
import { launch, args } from './pace.mjs';
import fs from 'node:fs';
const base = args.base || 'http://localhost:5173', what = String(args.what || 'reef,wreck').split(','), shots = args.shots && String(args.shots); if (shots) fs.mkdirSync(shots, { recursive: true });
const b = await launch(), p = await b.newPage(); await p.setViewport({ width: 960, height: 600 });
const errs = []; p.on('pageerror', (e) => errs.push(String(e).slice(0, 200)));
await p.goto(`${base}/?ch=3&g=0.5&nolock&mute&fresh&q=${args.q || 'low'}&sp=loggerhead`, { waitUntil: 'load' });
await p.waitForFunction(() => window.game && game.state === 'play' && game.chapter && !game.frozen && (game.ui.fadeValue || 0) === 0, { timeout: 120000 });
await p.evaluate(async () => {
  const C = await import('/src/world/colliders.js'), P = game.player, V = P.pos.constructor;
  const S = game.solids, sees = (a, b) => { if (S) S.lens = true; const k = C.clearLine(a, b, 0); if (S) S.lens = false; return k; }; // (by the rock as it is drawn: solids.js)
  window.T = { C, V, sees, rows: [], on: false, g: 0.8, goal: null };
  for (const s of game.sharks) s.cool = 1e9; if (game.hazards) { /* nets stay where they are */ }
  const f = () => {
    requestAnimationFrame(f); if (!T.on || game.time === T.last) return; T.last = game.time; P.growth = T.g; P.invuln = 9; P.breath = 1; P.health = P.maxHealth; P.entangled = null;
    const c = game.camera.position, d = c.distanceTo(P.pos) / P.size;
    T.rows.push([game.time, d, T.sees(P.pos, c) < 0.97 ? 1 : 0, game.rig.tight ? 1 : 0, c.x, c.y, c.z, 0, game.rig.clip ?? 1, game.rig.among ? 1 : 0, game.rig.full / P.size, P.vel.length(), game.rig.spot, Math.round(Math.max(...game.rig.score) * 100) / 100, game.rig.pos.distanceTo(game.rig.desired) / P.size, P.seen ?? 1, P.model.group.visible ? 1 : 0]);
    if (T.goal) { const g = T.goal, dx = g.x - P.pos.x, dz = g.z - P.pos.z, w = Math.atan2(dx, dz), e = Math.atan2(Math.sin(w - P.aimYaw), Math.cos(w - P.aimYaw)); P.aimYaw += Math.max(-0.035, Math.min(0.035, e)); const gy = Math.atan2(g.y - P.pos.y, Math.hypot(dx, dz)); P.aimPitch += Math.max(-0.02, Math.min(0.02, Math.max(-0.6, Math.min(0.6, gy)) - P.aimPitch)); }
  }; requestAnimationFrame(f);
});
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const tell = (name, r) => {
  if (args.dump) fs.writeFileSync(`${args.dump}-${name.replace(/[^a-z0-9.]+/g, '-')}.json`, JSON.stringify(r.map((x) => x.map((v) => +(+v).toFixed(3)))));
  const t = r[r.length - 1][0] - r[0][0], d = r.map((x) => x[1]), mean = d.reduce((a, x) => a + x, 0) / d.length;
  let sw = 0, dir = 0, hi = d[0], lo = d[0]; const amp = 0.45;
  let seg = null; for (let i = 0; i < d.length; i++) { const x = d[i]; if (r[i][7] !== seg) { seg = r[i][7]; dir = 0; hi = lo = x; } if (dir >= 0) { hi = Math.max(hi, x); if (x < hi - amp) { if (dir > 0) sw++; dir = -1; lo = x; } } if (dir <= 0) { lo = Math.min(lo, x); if (x > lo + amp) { if (dir < 0) sw++; dir = 1; hi = x; } } }
  let cs = 0; { let dr = 0, h = r[0][8], l = h; for (const q of r) { const x = q[8]; if (dr >= 0) { h = Math.max(h, x); if (x < h - 0.1) { if (dr > 0) cs++; dr = -1; l = x; } } if (dr <= 0) { l = Math.min(l, x); if (x > l + 0.1) { if (dr < 0) cs++; dr = 1; h = x; } } } }
  // (gone or back from one frame to the next, with more than a sixth of her to be seen before or after)
  let blinks = 0; for (let i = 1; i < r.length; i++) { const a = r[i - 1][16] * r[i - 1][15], c = r[i][16] * r[i][15]; if (r[i][7] === r[i - 1][7] && Math.abs(a - c) > 0.34) blinks++; }
  let out = 0, inn = 0; for (let i = 6; i < r.length; i++) { if (r[i][7] !== r[i - 6][7]) continue; const v = (d[i] - d[i - 6]) / Math.max(0.05, r[i][0] - r[i - 6][0]); out = Math.max(out, v); inn = Math.min(inn, v); }
  console.log(`${name}: ${t.toFixed(0)} s, distance ${mean.toFixed(1)} (${Math.min(...d).toFixed(1)} to ${Math.max(...d).toFixed(1)}), swings ${(sw / t * 60).toFixed(1)} a minute (${(cs / t * 60).toFixed(1)} because of rock), out ${out.toFixed(1)}, in ${(-inn).toFixed(1)}, hidden ${(100 * r.filter((x) => x[2]).length / r.length).toFixed(1)}%, inside her ${(100 * r.filter((x) => x[3]).length / r.length).toFixed(1)}%, clear as glass ${(100 * r.filter((x) => x[15] < 0.98 && x[15] > 0.015).length / r.length).toFixed(1)}%, not drawn ${(100 * r.filter((x) => !x[16]).length / r.length).toFixed(1)}%, blinks ${blinks}`);
};
for (const g of String(args.g || '0.12,0.8').split(',').map(Number)) {
  for (const where of ['open', 'reef']) if (what.includes(where)) {
    // a way through the thick of the rocks: always on to the next big one, passing close by its side
    const way = JSON.parse(fs.readFileSync(new URL('./camera-way.json', import.meta.url), 'utf8'));
    if (where === 'open') for (const w of way) { w[2] -= 760; w[1] -= 6; }
    await p.evaluate(({ g, a, c }) => { const P = game.player; T.g = P.growth = g; P.placeAt(new T.V(...a), Math.atan2(c[0] - a[0], c[2] - a[2]), 'swim'); game.rig.snap(P); T.rows.length = 0; T.on = true; }, { g, a: way[0], c: way[1] });
    await p.keyboard.down('KeyW'); let n = 0;
    for (const w of way.slice(1)) { await p.evaluate((w) => { T.goal = new T.V(...w); }, w); await p.waitForFunction(() => { const P = game.player; return Math.hypot(T.goal.x - P.pos.x, T.goal.z - P.pos.z) < 2 + P.size; }, { timeout: g < 0.3 ? 9000 : 5000, polling: 50 }).catch(() => {}); if (shots && n % 4 === 1) await p.screenshot({ path: `${shots}/${where}-${g}-${String(n).padStart(2, '0')}.jpg`, type: 'jpeg', quality: 80 }); n++; }
    await p.keyboard.up('KeyW'); tell(`${where}, grown ${g}`, await p.evaluate(() => { T.goal = null; return T.rows.splice(0); }));
  }
  if (what.includes('wreck') && g > 0.3) {
    await p.waitForFunction(() => game.wreck && game.wreck.ready, { timeout: 60000 });
    const pick = await p.evaluate(() => game.wreck.rooms.map((r, i) => [i, Math.min(r.size.x, r.size.z) * Math.max(r.size.x, r.size.z)]).sort((a, b) => b[1] - a[1]).slice(0, 8).map((x) => x[0])); const all = [];
    for (const i of pick) {
      const ok = await p.evaluate(({ i, g }) => { const P = game.player, R = game.wreck.rooms[i]; if (Math.min(R.size.x, R.size.z) < 2.2) return false; T.g = P.growth = g; T.c = R.center.clone(); P.placeAt(R.center.clone(), i, 'swim'); game.rig.snap(P); T.goal = null; T.on = true; T.rows.length = 0; T.i = i; T.wob = setInterval(() => { P.aimYaw += 0.02 * (Math.sin(game.time * 0.5 + i) > -0.3 ? 1 : -1); P.aimPitch = Math.sin(game.time * 0.7) * 0.25; if (P.pos.distanceTo(T.c) > 7) { const d = T.c.clone().sub(P.pos), w = Math.atan2(d.x, d.z), e = Math.atan2(Math.sin(w - P.aimYaw), Math.cos(w - P.aimYaw)); P.aimYaw += Math.max(-0.05, Math.min(0.05, e)); } }, 16); return R.name; }, { i, g });
      if (!ok) continue; await wait(600); await p.evaluate(() => { T.rows.length = 0; }); await p.keyboard.down('KeyW'); await wait(5200); if (shots && i % 3 === 0) await p.screenshot({ path: `${shots}/wreck-${g}-${String(i).padStart(2, '0')}.jpg`, type: 'jpeg', quality: 80 }); await wait(1300); await p.keyboard.up('KeyW');
      const r = await p.evaluate(() => { clearInterval(T.wob); return T.rows.splice(0); }), t0 = all.length ? all[all.length - 1][0] + 0.02 : 0; for (const x of r) all.push([x[0] - r[0][0] + t0, ...x.slice(1, 7), i, x[8], ...x.slice(9)]);
    }
    tell(`wreck, grown ${g}`, all);
  }
}
if (what.includes('shark')) {
  // a shark goes for her from eight sides: how much of the picture it takes up (a body of its length, eleven hundredths of it thick each way), the worst moment
  for (const [type, g, z] of [['reef', 0.3, -480], ['tiger', 0.6, -560]]) {
    const worst = [], bites = [];
    for (let k = 0; k < 8; k++) {
      await p.evaluate(({ type, g, z, k }) => {
        const P = game.player; T.g = P.growth = g; T.on = false; clearInterval(T.fix); P.placeAt(new T.V(70, -11, z), 0.4, 'swim'); game.rig.snap(P); P.health = P.maxHealth; P.invuln = 0; P.breath = 1;
        for (const s of game.sharks) { s.cool = 1e9; if (s.state !== 'patrol') s.state = 'patrol'; } const s = T.s = game.sharks.find((x) => x.type === type), a = 0.4 + k * Math.PI / 4, d = s.T.len * 2.2;
        s.home.set(70, -11, z); s.pos.set(70 + Math.sin(a) * d, -11 + (k % 3 - 1) * 2, z + Math.cos(a) * d); s.yaw = a + Math.PI; s.pitch = 0; s.speed = s.T.speed; s.state = 'charge'; s.stateT = 0; s.cool = 0; T.worst = 0; T.bit = 0; T.on2 = true;
        T.fix = setInterval(() => { P.growth = g; P.breath = 1; if (P.health < P.maxHealth * 0.99) { T.bit = 1; P.health = P.maxHealth; } }, 8);
        if (!T.f2) { T.f2 = true; const o = new T.V(), dv = new T.V(), f = () => { requestAnimationFrame(f); if (!T.on2) return; const s = T.s, c = game.camera, L = s.T.len, cp = Math.cos(s.pitch), u = [Math.sin(s.yaw) * cp, Math.sin(s.pitch), Math.cos(s.yaw) * cp]; let n = 0;
          for (let i = 0; i < 24; i++) for (let j = 0; j < 14; j++) { dv.set((i + 0.5) / 12 - 1, (j + 0.5) / 7 - 1, 0.5).unproject(c).sub(c.position).normalize(); o.copy(c.position).sub(s.pos); // the nearest the ray comes to the body, an ellipsoid
            const du = dv.x * u[0] + dv.y * u[1] + dv.z * u[2], ou = o.x * u[0] + o.y * u[1] + o.z * u[2], A = 1 / (L * L * 0.25), B = 1 / (L * L * 0.0121); const qa = B + (A - B) * du * du, qb = B * (o.x * dv.x + o.y * dv.y + o.z * dv.z) + (A - B) * ou * du, qc = B * o.lengthSq() + (A - B) * ou * ou - 1; if (qc < 0) { n++; continue; } const D = qb * qb - qa * qc; if (D > 0 && qb < 0) n++; }
          const v = n / 336; if (v > T.worst) { T.worst = v; T.when = s.state + s.stateT.toFixed(1); } }; f(); }
      }, { type, g, z, k });
      await p.keyboard.down('KeyW'); await wait(1100); if (shots) await p.screenshot({ path: `${shots}/shark-${type}-${k}a.jpg`, type: 'jpeg', quality: 80 }); await wait(500); if (shots) await p.screenshot({ path: `${shots}/shark-${type}-${k}b.jpg`, type: 'jpeg', quality: 80 }); await wait(2400); await p.keyboard.up('KeyW');
      const r = await p.evaluate(() => { T.on2 = false; return [T.worst, T.when, T.bit]; }); worst.push(Math.round(r[0] * 100) + '% ' + r[1] + (r[2] ? '' : ' no bite'));
    }
    console.log(`${type} shark, the most of the picture it takes: ${worst.join(' | ')}`);
  }
}
if (errs.length) console.log('errors', errs.slice(0, 3));
await b.close(); process.exit(0);
