// Solid coral (world/solids.js): she cannot get into what is drawn, she slides along it, she is never stuck, and the lens stays outside.
// Whether a place is inside a thing is judged here by its own triangles, not by what the game believes.
//   node tools/turn.mjs node tools/solid-test.mjs [base] [--q low|high] [--only shapes,into,past,wild,cove,ship,arch,reach,cost] [--long minutes] [--seed n] [--shots dir] [--rows]
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const A = process.argv, base = A[2] && !A[2].startsWith('--') ? A[2] : 'http://localhost:4173', arg = (n, d) => { const i = A.indexOf('--' + n); return i > 0 ? A[i + 1] : d; };
const q = arg('q', 'low'), only = arg('only', '').split(',').filter(Boolean), out = arg('shots', '.shots/solid'), long = +arg('long', '4'), seed0 = +arg('seed', '1'), on = (k) => !only.length || only.includes(k); fs.mkdirSync(out, { recursive: true });
let failed = 0; const check = (n, ok, info = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${info !== '' ? `  (${info})` : ''}`); }, wait = (t) => new Promise((r) => setTimeout(r, t));
const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', protocolTimeout: 900000, defaultViewport: { width: 1000, height: 600 }, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });
process.on('exit', () => { try { b.process().kill(); } catch (e) { /* closed */ } });
const p = await b.newPage(), errs = []; p.on('pageerror', (e) => errs.push(String(e).slice(0, 300))); p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load|WebSocket/.test(m.text())) errs.push(m.text().slice(0, 300)); });
await p.goto(`${base}/?nolock&mute&q=${q}&ch=3`); await p.waitForFunction(() => window.game && game.state === 'play' && game.chapter && game.chapterIndex === 3 && !game.frozen && game.solids && game.solids.ready, { timeout: 180000 }); await wait(1500);

await p.evaluate(() => {
  const G = game, P = G.player, V = P.pos.constructor, S = G.solids, wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), T = (window.T = { V, wrap });
  G.paused = true; G.sys.sharks = false; if (G.chapter.ghost) G.chapter.ghost.state = 'done';
  T.step = (dt = 1 / 60) => { P.breath = 1; P.health = P.maxHealth; P.invuln = 1; G.paused = false; G.update(dt); G.input.endFrame(); G.paused = true; };
  T.put = (x, y, z, g, yaw = Math.PI) => { P.growth = g; P.entangled = null; P.placeAt(new V(x, y, z), yaw, 'swim'); P.vel.set(0, 0, 0); P.ext.set(0, 0, 0); G.rig.snap(P); G.input.keys.clear(); };
  T.st = Object.fromEntries(G.reef.streams.map((s) => [s.name, s])); T.flat = {};
  const flat = (name) => { if (T.flat[name]) return T.flat[name]; const g = (T.st[name] || S.shapes[name]).src, a = g.attributes.position, ix = g.index, n = ix ? ix.count : a.count, F = new Float32Array(n * 3); for (let k = 0; k < n; k++) { const v = ix ? ix.getX(k) : k; F[k * 3] = a.getX(v); F[k * 3 + 1] = a.getY(v); F[k * 3 + 2] = a.getZ(v); } return (T.flat[name] = F); };
  // by counting how often a line from there goes through its skin, along three lines (a skin with a hole in it fools one of them)
  const cross = (F, x, y, z, dx, dy, dz) => { let c = 0; for (let k = 0; k < F.length; k += 9) {
    const ax = F[k + 3] - F[k], ay = F[k + 4] - F[k + 1], az = F[k + 5] - F[k + 2], bx = F[k + 6] - F[k], by = F[k + 7] - F[k + 1], bz = F[k + 8] - F[k + 2], px = dy * bz - dz * by, py = dz * bx - dx * bz, pz = dx * by - dy * bx, det = ax * px + ay * py + az * pz; if (Math.abs(det) < 1e-12) continue;
    const tx = x - F[k], ty = y - F[k + 1], tz = z - F[k + 2], u = (tx * px + ty * py + tz * pz) / det; if (u < 0 || u > 1) continue; const qx = ty * az - tz * ay, qy = tz * ax - tx * az, qz = tx * ay - ty * ax, v = (dx * qx + dy * qy + dz * qz) / det; if (v < 0 || u + v > 1) continue; if ((bx * qx + by * qy + bz * qz) / det > 0) c++; } return c; };
  T.inThing = (o, p) => { const m = o.i, F = flat(o.s.name), x = m[0] * p.x + m[1] * p.y + m[2] * p.z + m[3], y = m[4] * p.x + m[5] * p.y + m[6] * p.z + m[7], z = m[8] * p.x + m[9] * p.y + m[10] * p.z + m[11]; if (!(cross(F, x, y, z, 1e-4, 1, 2e-4) & 1)) return false; return (cross(F, x, y, z, 1, 0.31, 0.07) & 1) + (cross(F, x, y, z, 0.13, 0.42, 1) & 1) >= 1; };
  T.inAny = (p) => { for (const o of S.gather([], p.x, p.y, p.z, 0.01, null, false)) if (T.inThing(o, p)) return o.s.name; return ''; };
  T.all = [...new Set([...S.grid.values()].flat())];
  T.nose = () => { const f = P.forward(); return P.pos.clone().addScaledVector(f, P.size * 0.44); };
  T.rand = (s) => () => { s |= 0; s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  T.top = (x, z) => Math.max(G.reef.surface(x, z), G.reef.rockY ? G.reef.rockY(x, z) : -1e9);
  T.pick = (name, want) => { const L = T.all.filter((o) => o.s.name === name && o.z > -400 && o.z < -45).sort((a, b) => b.r - a.r), o = []; for (let k = 0; k < want && L.length; k++) o.push(L[Math.floor((k / want) * L.length * 0.6)]); return [...new Set(o)]; };
});

// pictures first: later on she is grown up, and the chapter would go on
if (arg('shots', '')) for (const [n, g] of [['coral_brain', 0.2], ['coral_elkhorn', 0.3], ['sponge_barrel', 0.2], ['slab0', 0.5], ['coral_maze', 0.6]]) {
  await p.evaluate((n, g) => { const G = game, P = G.player, o = T.pick(n, 1)[0]; if (!o) return; let a = 0, top = -1e9; for (let k = 0; k < 8; k++) { const x = o.x - Math.sin(k * 0.785) * (o.r + 3), z = o.z - Math.cos(k * 0.785) * (o.r + 3), f = -T.top(x, z); if (f > top) { top = f; a = k * 0.785; } } T.put(o.x - Math.sin(a) * (o.r + 1.5), Math.max(o.y, T.top(o.x - Math.sin(a) * (o.r + 1.5), o.z - Math.cos(a) * (o.r + 1.5)) + 0.6), o.z - Math.cos(a) * (o.r + 1.5), g, a); for (let i = 0; i < 70; i++) { G.input.keys.add('KeyW'); T.step(); } G.input.keys.clear(); G.paused = false; }, n, g);
  await wait(120); await p.evaluate(() => { game.paused = true; }); await p.screenshot({ path: `${out}/${q}-at-${n}.jpg`, type: 'jpeg', quality: 80 });
}
if (on('shapes')) {
  const r = await p.evaluate(() => {
    const G = game, S = G.solids, o = {}; let bytes = 0; for (const n in S.shapes) { const g = S.shapes[n].g; bytes += g.D.length; o[n] = g.d.join('x'); }
    // does the grid agree with the triangles? places in the box, by chance (above the sand: below it the rocks are open)
    const R = T.rand(5), bad = {}; for (const n in S.shapes) { const o = T.all.find((q) => q.s.name === n); if (!o) continue; let w = 0, worst = 0; for (let k = 0; k < 160; k++) { const p = new T.V(o.x + (R() - 0.5) * o.r * 1.6, o.y + (R() - 0.5) * o.r * 1.6, o.z + (R() - 0.5) * o.r * 1.6), t = p.y > G.reef.surface(p.x, p.z) && T.inThing(o, p), d = S.one(o, p.x, p.y, p.z); if (t && d > 0) { w++; worst = Math.max(worst, d); } } bad[n] = [w, +worst.toFixed(3)]; }
    return { n: Object.keys(S.shapes).length, count: S.count, bytes, bad };
  });
  const worst = Object.entries(r.bad).sort((a, b) => b[1][1] - a[1][1]);
  check('every kind of rock and coral has its shape', r.n >= 15, `${r.n} shapes, ${r.count} things, ${(r.bytes / 1024).toFixed(0)} KB`);
  check('what is drawn as full is solid', worst[0][1][1] < 0.12, worst.slice(0, 4).map(([n, w]) => `${n} ${w[1]}`).join(', '));
}
if (on('into')) {
  // straight at the middle of a thing, holding W
  const r = await p.evaluate(async () => {
    const G = game, P = G.player, S = G.solids, rows = [];
    for (const g of [0.05, 0.25, 0.9]) for (const [n, w] of [['coral_brain', 3], ['coral_brain_b', 3], ['coral_maze', 3], ['coral_star', 3], ['coral_lettuce', 2], ['coral_pencil', 2], ['coral_fire', 2], ['coral_elkhorn', 3], ['coral_staghorn', 3], ['sponge_barrel', 3], ['rock_a', 4], ['rock_c', 4], ['slab0', 3], ['slab1', 3], ['slab2', 3]]) for (const o of T.pick(n, w)) {
      P.growth = g; const z = P.size, wide = o.r * 2; let best = null;
      for (let a = 0; a < 8; a++) { const x = Math.sin(a * 0.785), c = Math.cos(a * 0.785), far = o.r + z * 1.4 + 0.8, q = new T.V(o.x - x * far, 0, o.z - c * far); q.y = Math.max(T.top(q.x, q.z) + z * 0.75, o.y); if (q.y > -0.6) continue; const free = S.dist(S.gather([], q.x, q.y, q.z, z + 1, null, false), q.x, q.y, q.z); if (!best || free > best.free) best = { q, a: a * 0.785, free }; }
      if (!best || best.free < z * 0.5) continue;
      T.put(best.q.x, best.q.y, best.q.z, g, best.a); P.vel.addScaledVector(P.forward(), P.maxSpeed * 0.8); G.rig.snap(P);
      let mid = 0, nose = 0, lens = 0, still = 0, most = 0, freed = 0, jump = 0; const f0 = G.onFreed; G.onFreed = () => { freed++; }; const from = P.pos.clone(); let t = 0; const need = Math.min(26, (wide + 3) * 1.1);
      const steps = Math.min(60 * 9, Math.round(60 * (need / P.maxSpeed + 4))); let out = 0;
      for (let k = 0; k < steps; k++) { const at = P.pos.clone(), cam = G.camera.position.clone(); G.input.keys.add('KeyW'); T.step(); t = k / 60; const d = at.distanceTo(P.pos); if (k > 5 && d > (P.maxSpeed * 2.4 + 8) / 60) jump++; if (d < P.maxSpeed * 0.06 / 60) { still++; most = Math.max(most, still); } else still = 0;
        if (k % 2 === 0) { if (T.inThing(o, P.pos)) mid++; if (T.inThing(o, T.nose())) nose++; if (T.inThing(o, G.camera.position)) lens++; } if (!out && from.distanceTo(P.pos) > need) { out = t; break; } }
      G.onFreed = f0; G.input.keys.clear(); rows.push({ n, g, wide: +wide.toFixed(1), mid, nose, lens, stuck: +(most / 60).toFixed(1), freed, jump, out: +out.toFixed(1), at: [o.x, o.y, o.z].map((v) => +v.toFixed(1)) }); await new Promise((r) => setTimeout(r, 0));
    }
    return rows;
  });
  const S = (k) => r.filter((x) => x[k] > 0); if (A.includes('--rows')) for (const x of r) console.log('     ' + JSON.stringify(x));
  check('she never gets her middle into anything', !S('mid').length, `${r.length} tried${S('mid').length ? ' ' + JSON.stringify(S('mid').slice(0, 4)) : ''}`);
  check('nor her nose', S('nose').length <= r.length * 0.02, `${S('nose').length} of ${r.length} ${JSON.stringify(S('nose').slice(0, 4).map((x) => [x.n, x.g, x.nose]))}`);
  check('nor does the lens', !S('lens').length, `${S('lens').length} of ${r.length} ${JSON.stringify(S('lens').slice(0, 4).map((x) => [x.n, x.g, x.lens]))}`);
  const by = r.filter((x) => x.out), slow = r.filter((x) => !x.out); check('holding W at it she gets by it', by.length >= r.length * 0.9, `${by.length} of ${r.length}, in ${(by.reduce((a, x) => a + x.out, 0) / Math.max(1, by.length)).toFixed(1)} s on average; not: ${JSON.stringify(slow.slice(0, 5).map((x) => [x.n, x.g, x.wide]))}`);
  check('she never hangs at it for more than 1.5 s, and is never thrown', !r.some((x) => x.stuck > 1.5 || x.freed || x.jump), JSON.stringify(r.filter((x) => x.stuck > 1.5 || x.freed || x.jump).slice(0, 4)));
}
if (on('past')) {
  // along it at 45 degrees: she slides, she does not stop
  const r = await p.evaluate(async () => {
    const G = game, P = G.player, S = G.solids, rows = [];
    for (const g of [0.1, 0.5]) for (const n of ['coral_brain', 'coral_maze', 'coral_star', 'sponge_barrel', 'rock_a', 'rock_c', 'slab0', 'slab1']) for (const o of T.pick(n, 3)) {
      P.growth = g; const z = P.size; let best = null; for (let a = 0; a < 8; a++) { const x = Math.sin(a * 0.785), c = Math.cos(a * 0.785), far = o.r + z * 2, q = new T.V(o.x - x * far + c * o.r * 0.5, 0, o.z - c * far - x * o.r * 0.5); q.y = Math.max(T.top(q.x, q.z) + z * 0.75, o.y); if (q.y > -0.6) continue; const free = S.dist(S.gather([], q.x, q.y, q.z, z + 1, null, false), q.x, q.y, q.z); if (!best || free > best.free) best = { q, a: a * 0.785, free }; }
      if (!best || best.free < z * 0.5) continue; T.put(best.q.x, best.q.y, best.q.z, g, best.a); P.vel.addScaledVector(P.forward(), P.maxSpeed * 0.8); let way = 0, n0 = 0, touch = 0; for (let k = 0; k < 240; k++) { const at = P.pos.clone(); G.input.keys.add('KeyW'); T.step(); if (S.touch > 0.5) { touch++; way += at.distanceTo(P.pos); n0++; } }
      G.input.keys.clear(); if (touch > 8) rows.push([n, g, +((way / n0) * 60 / P.maxSpeed).toFixed(2)]);
    }
    return rows;
  });
  const mean = r.reduce((a, x) => a + x[2], 0) / Math.max(1, r.length); check('along a wall she keeps most of her speed', mean > 0.5, `${(mean * 100).toFixed(0)} % of her top speed on average over ${r.length}, the slowest ${JSON.stringify(r.sort((a, b) => a[2] - b[2]).slice(0, 3))}`);
}
if (on('wild')) {
  // keys by chance, for minutes: small and grown, from many places among the rock and the coral
  for (const [kind, g] of [['small', 0.03], ['half grown', 0.4], ['grown', 0.97]]) {
    const r = await p.evaluate(async (g, minutes, seed) => {
      const G = game, P = G.player, S = G.solids, R = T.rand(seed * 977 + Math.round(g * 100)), I = G.input, keys = ['KeyA', 'KeyD', 'Space', 'KeyC', 'KeyS']; let freed = 0; const f0 = G.onFreed; G.onFreed = () => { freed++; };
      const N = Math.round(60 * 60 * minutes), res = { n: 0, held: 0, holds: [], mid: [], lens: [], jump: 0, freed: 0, touch: 0, runs: 0, look: 0 }, jumps = []; let from = P.pos.clone(), clock = 0, hold = {}, inMid = 0, inLens = 0;
      const things = T.all.filter((o) => o.z > -420 && o.z < -60);
      for (let k = 0; k < N; k++) {
        if (k % (60 * 20) === 0) { const o = things[Math.floor(R() * things.length)], a = R() * 6.28, x = o.x + Math.sin(a) * (o.r + 1), z = o.z + Math.cos(a) * (o.r + 1); T.put(x, Math.min(-0.8, Math.max(T.top(x, z) + 0.5, o.y)), z, g, a + Math.PI); from.copy(P.pos); clock = 0; hold = {}; res.runs++; for (let i = 0; i < 20; i++) T.step(); from.copy(P.pos); }
        for (const c of keys) if (R() < 0.012) hold[c] = !hold[c] && R() < (c === 'KeyS' ? 0.15 : 0.5); I.keys.clear(); if (!hold.KeyS) I.keys.add('KeyW'); for (const c of keys) if (hold[c]) I.keys.add(c);
        if (R() < 0.004) I.pressed.add('ShiftLeft'); if (R() < 0.01) { P.aimYaw += (R() - 0.5) * 1.6; P.aimPitch = (R() - 0.5) * 1.8; }
        const at = P.pos.clone(), v = P.vel.length(), f1 = freed; T.step(); res.n++; if (S.touch > 0.6) res.touch++;
        if (P.mode === 'swim' && f1 === freed && at.distanceTo(P.pos) > (Math.max(v, P.maxSpeed * 2.6) + 9) / 60) { res.jump++; if (jumps.length < 4) jumps.push({ by: +at.distanceTo(P.pos).toFixed(2), v: +v.toFixed(1), now: +P.vel.length().toFixed(1), top: +P.maxSpeed.toFixed(1), at: at.toArray().map((x) => +x.toFixed(1)), to: P.pos.toArray().map((x) => +x.toFixed(1)), touch: +S.touch.toFixed(2), near: S.list.slice(0, 4).map((o) => o.s.name), rip: !!G.currents.rip, river: !!P.inCurrent, k }); }
        // (held: pushing, and in 2 s not half a length from where she was)
        clock += 1 / 60; if (hold.KeyS || P.mode !== 'swim' || from.distanceTo(P.pos) > P.size * 0.5) { if (clock > 2 && !hold.KeyS) { res.holds.push(+clock.toFixed(1)); } from.copy(P.pos); clock = 0; } res.held = Math.max(res.held, clock);
        if (k % 4 === 0) { const c = G.camera.position, m = T.inAny(P.pos), l = c.y < -0.3 ? T.inAny(c) : ''; if (m) { inMid++; if (res.mid.length < 4) res.mid.push([m, [P.pos.x, P.pos.y, P.pos.z].map((v) => +v.toFixed(1))]); } if (l) { inLens++; if (res.lens.length < 4) res.lens.push([l, [c.x, c.y, c.z].map((v) => +v.toFixed(1))]); } res.look++; }
        if (k % 600 === 0) await new Promise((r) => setTimeout(r, 0));
      }
      G.onFreed = f0; I.keys.clear(); res.freed = freed; res.inMid = inMid; res.inLens = inLens; res.size = P.size; res.jumps = jumps; return res;
    }, g, long, seed0);
    const t = `${kind}, ${r.size.toFixed(1)} long, ${long} min from ${r.runs} places`;
    check(`keys by chance (${t}): never held for 3 s`, r.held < 3 && !r.holds.some((x) => x > 3), `longest ${Math.max(r.held, ...r.holds, 0).toFixed(1)} s, ${r.holds.length} times over 2 s, let through ${r.freed} times, touching ${(100 * r.touch / r.n).toFixed(0)} % of the time`);
    check(`   nor inside anything`, r.inMid <= r.look * 0.0005, `${r.inMid} of ${r.look} looks ${JSON.stringify(r.mid)}`);
    check(`   nor the lens`, r.inLens <= r.look * 0.001, `${r.inLens} of ${r.look} looks ${JSON.stringify(r.lens)}`);
    check(`   nor thrown about`, r.jump === 0, `${r.jump} jumps ${JSON.stringify(r.jumps)}`);
  }
}
// where somebody swims on and is held (longer than 1.2 s within half a length), and how often she had to be put back
await p.evaluate(() => {
  const G = game, P = G.player; T.hold = async (secs, keys) => { const r = { holds: [], freed: 0, mid: 0, lens: 0 }, f0 = G.onFreed; G.onFreed = () => { r.freed++; }; let mark = P.pos.clone(), t = 0; const g = P.growth; // (she stays as large as she is: fully grown, the chapter would go on)
    for (let k = 0; k < secs * 60; k++) { const K = keys(k); G.input.keys.clear(); for (const c of K) G.input.keys.add(c); P.growth = g; T.step(); t += 1 / 60; const w = K.includes('KeyW') && !K.includes('KeyS'); if (!w || mark.distanceTo(P.pos) > P.size * 0.5) { if (w && t > 1.2 && P.pos.z < P.bounds.maxZ - 3) r.holds.push([+t.toFixed(1), ...P.pos.toArray().map((v) => +v.toFixed(1))]); mark.copy(P.pos); t = 0; }
      if (k % 6 === 0) { if (T.inAny(P.pos)) r.mid++; if (G.camera.position.y < -0.3 && T.inAny(G.camera.position)) r.lens++; } if (k % 600 === 0) await new Promise((q) => setTimeout(q, 0)); }
    G.input.keys.clear(); G.onFreed = f0; return r; };
});
const held = (n, r, most) => { const H = r.flatMap((x) => x.holds).sort((a, b) => b[0] - a[0]), put = r.reduce((a, x) => a + x.freed, 0); check(`${n}: nothing holds her for ${most} s, and she is never put back`, !put && !(H[0] && H[0][0] > most), `${r.length} runs, held longer than 1.2 s ${H.length} times, the longest ${H[0] ? H[0][0] : 0} s, put back ${put} times ${JSON.stringify(H.slice(0, 2))}`); const m = r.reduce((a, x) => a + x.mid, 0), l = r.reduce((a, x) => a + x.lens, 0); check(`   and neither she nor the lens gets into anything`, !m && !l, `${m} and ${l} looks`); };
if (on('cove')) for (const g of [0.05, 0.3, 0.95]) {
  // the stones round the cove: across them from the shore side, and out of the ring to all sides
  held(`the cove, size ${g}`, await p.evaluate(async (g) => { const o = [], P = game.player; for (let x = -96; x <= -28; x += 8.5) { T.put(x, 0, -110, g, Math.PI); P.pos.y = T.top(x, -110) + 0.6 + P.size * 0.5; o.push(await T.hold(14, () => ['KeyW'])); } for (let a = 0; a < 10; a++) { T.put(-62, 0, -104, g, a * 0.628); P.pos.y = T.top(-62, -104) + 1.2 + P.size * 0.5; o.push(await T.hold(14, (k) => (a % 2 && k % 90 < 30 ? ['KeyW', 'KeyC'] : ['KeyW']))); } return o; }, g), 2.5);
}
if (on('ship')) for (const g of [0.35, 0.9]) {
  // in and round the freighter with keys by chance
  held(`the ship, size ${g}`, await p.evaluate(async (g, seed) => { const o = [], P = game.player, c = { x: 64, z: -668 }; P.bounds.minZ = -1040; for (let j = 0; j < 8; j++) { const R = T.rand(j * 31 + seed * 7), on = {}, a = j * 1.05, x = c.x + Math.sin(a) * 14, z = c.z + Math.cos(a) * 14; T.put(x, T.top(x, z) + 3.5, z, g, a + Math.PI); o.push(await T.hold(30, () => { for (const k of ['KeyA', 'KeyD', 'KeyC', 'Space', 'KeyS']) if (R() < 0.015) on[k] = !on[k] && R() < (k === 'KeyS' ? 0.2 : 0.45); if (R() < 0.004) game.input.pressed.add('ShiftLeft'); return ['KeyW', ...Object.keys(on).filter((k) => on[k])]; })); } return o; }, g, seed0), 2.5);
}
if (on('arch')) {
  const r = await p.evaluate(async () => {
    const G = game, P = G.player, o = []; const L = [G.reef.places.arch, G.reef.places.window].filter(Boolean);
    for (const g of [0.1, 1]) { const A = G.reef.places.arch; T.put(A.x, A.y + 0.4, A.z + 14, g, Math.PI); let k = 0; for (; k < 60 * 12 && P.pos.z > A.z - 8; k++) { G.input.keys.add('KeyW'); P.aimYaw = Math.PI; P.aimPitch = Math.max(-0.4, Math.min(0.4, (A.y + 0.6 - P.pos.y) * 0.3)); T.step(); } o.push([g, +P.size.toFixed(1), P.pos.z <= A.z - 8, +(k / 60).toFixed(1), +(P.pos.x - A.x).toFixed(1)]); G.input.keys.clear(); }
    return { o, n: L.length };
  });
  check('the arch is open, for her at any size', r.o.every((x) => x[2] && Math.abs(x[4]) < 4), JSON.stringify(r.o));
}
if (on('reach')) {
  const r = await p.evaluate(() => { const G = game, S = G.solids, bad = [], far = (q, n) => { const L = S.gather([], q.x, q.y, q.z, 1, null, false); if (!L.length) return; const d = S.dist(L, q.x, q.y, q.z); if (d < -0.1) bad.push([n, +d.toFixed(2), [q.x, q.y, q.z].map((v) => +v.toFixed(1))]); }; for (const it of G.food.items) far(it.home, it.type); for (const t of G.shells.items) if (!t.land) far(t.pos, t.kind); const Tr = G.treasures; if (Tr) for (const l of Object.values(Tr)) if (Array.isArray(l)) for (const t of l) if (t && t.pos && t.pos.y < -0.5) far(t.pos, 'find'); return { n: G.food.items.length, bad }; });
  check('nothing to eat or to pick up lies inside a coral', !r.bad.length, `${r.n} meals, ${r.bad.length} inside ${JSON.stringify(r.bad.slice(0, 5))}`);
}
if (on('cost')) {
  const r = await p.evaluate(() => { const G = game, P = G.player, S = G.solids, o = T.pick('coral_brain', 1)[0]; T.put(o.x + o.r + 0.5, o.y, o.z, 0.3, -Math.PI / 2); for (let i = 0; i < 30; i++) { G.input.keys.add('KeyW'); T.step(); } G.input.keys.clear(); const n = 4000, t0 = performance.now(), a = P.pos.clone(), v = P.vel.clone(), des = G.rig.pos.clone(); for (let i = 0; i < n; i++) { P.pos.copy(a); P.vel.copy(v); S.at.copy(a); S.slide(P, 1 / 60); S.clear(a, des, 0.35); S.clear(a, des, 0.35); S.free(des, 0.35, 5); } P.pos.copy(a); return (performance.now() - t0) / n; });
  check('it costs next to nothing', r < 0.08, `${(r * 1000).toFixed(0)} millionths of a second each frame, beside a brain coral`);
}
check('no errors', !errs.length, errs.slice(0, 3).join(' | '));
console.log(failed ? `${failed} FAILED` : 'ALL PASS'); process.exit(failed ? 1 : 0);
