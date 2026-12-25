// The four rare moments (src/today/magic.js), looked at and tried out.
//   node tools/turn.mjs --max 8 node tools/magic-test.mjs http://localhost:8794 look glow [--sky full|none|half|noon|late] [--views a,b] [--q high] [--out dir]
//   ... logic                 the dice, the calendar, the clock, the notes, the book; alone, in a small window
//   ... pair glow|stars|manta|whale [--w 1200 --h 750 --q high]   (for the first window's picture) two windows of one room: the same moment, the same place, and one of them goes home in the middle
// Alone the game's own loop is stopped and stepped by hand, so a minute of the sea takes a few seconds and every picture is the same twice.
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const base = process.argv[2] || 'http://localhost:8794', part = process.argv[3] || 'logic', what = process.argv[4] || 'glow', out = arg('out', '.shots/magic'); fs.mkdirSync(out, { recursive: true });
const wait = (ms) => new Promise((r) => setTimeout(r, ms)), open_ = [];
let failed = 0; const check = (name, ok, info = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${info !== '' ? '  (' + info + ')' : ''}`); };
process.on('exit', () => { for (const b of open_) { try { b.process().kill(); } catch (e) { /* closed already */ } } });
for (const s of ['SIGINT', 'SIGTERM', 'uncaughtException', 'unhandledRejection']) process.on(s, (e) => { console.log(s, e && e.stack ? e.stack.slice(0, 500) : ''); process.exit(1); });
const SKY = {
  noon: '2026-12-25T17:00Z,1,20,72', late: '2026-12-25T21:10Z,2,30,70', summer: '2026-07-04T17:20Z,1,15,88',
  full: '2026-12-25T02:00Z,0,5,60&night', half: '2027-01-15T02:00Z,2,50,58&night', none: '2027-01-08T02:00Z,0,0,55&night',
  geminids: '2026-12-14T03:00Z,0,0,60&night', perseids: '2026-08-13T04:00Z,0,0,82&night',
};
const launch = async (w, h) => { const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], defaultViewport: { width: w, height: h }, protocolTimeout: 400000 }); open_.push(b); return b; };
const open = async (b, q) => { const p = await b.newPage(), errs = []; p.on('pageerror', (e) => errs.push(String(e).slice(0, 300))); p.on('console', (m) => { if ((m.type() === 'error' && !/favicon|404/.test(m.text())) || /magic|THREE.WebGL(Program|Shader)|GL_INVALID/.test(m.text())) errs.push(m.text().slice(0, 400)); }); await p.goto(`${base}/?${q}`, { waitUntil: 'domcontentloaded' }); return { p, errs }; };
const atSea = (q) => q.p.waitForFunction(() => window.game && game.state === 'play' && game.chapter && !game.frozen && game.chapterIndex === 8 && game.today.magic && game.today.magic.in, { timeout: 200000 });

// what the page is given to be driven with
const tools = () => {
  const G = game, P = G.player, V = P.pos.constructor;
  window.V3 = (x, y, z) => new V(x, y, z);
  window.hold = () => { G.trying = true; };
  // n seconds of the sea. steer(t, P) may set her aim and the keys
  window.drive = (sec, steer, dt = 1 / 60) => { const n = Math.round(sec / dt); for (let i = 0; i < n; i++) { if (steer) steer(i * dt, P); G.update(dt); G.input.pressed.clear(); P.model.group.updateMatrixWorld(true); } };
  window.key = (k, on) => (on ? G.input.keys.add(k) : G.input.keys.delete(k));
  // draw it until the meter has settled
  window.settle = (n = 24) => { for (let i = 0; i < n; i++) G.post.render(1 / 20); };
  // on with it: the words of the beginning are taken off the screen, and the sea goes on until the moment has begun
  window.begin = (max = 40) => { hold(); const M = G.today.magic; let n = 0; while (!M.on && n++ < max) { document.querySelectorAll('#card, #line, #zoneBanner, #hudPrompt').forEach((e) => e.classList.remove('show')); document.getElementById('toasts').replaceChildren(); drive(1); } return !!M.on; };
  // through places, one after another
  window.along = (pts, near = 1.6) => { let k = 0; return (t, p) => { const q = pts[Math.min(k, pts.length - 1)], dx = q[0] - p.pos.x, dy = q[1] - p.pos.y, dz = q[2] - p.pos.z, h = Math.hypot(dx, dz); if (Math.hypot(h, dy) < near && k < pts.length - 1) k++; p.aimYaw = Math.atan2(dx, dz); p.aimPitch = Math.max(-1.3, Math.min(1.3, Math.atan2(dy, h))); along.done = k >= pts.length - 1; }; };
  window.lens = (pos, look, fov = 60) => { G.rig.override = pos ? { pos: V3(...pos), look: V3(...look), fov, lambda: 1e4, follow: 1e4 } : null; if (pos) { G.rig.blend = 1; G.rig.pos.set(...pos); G.rig.look.set(...look); G.rig.lensUnder = pos[1] < 0; } };
  window.put = (x, y, z, yaw, pitch = 0) => { P.placeAt(V3(x, y, z), yaw, 'swim'); P.aimPitch = P.pitch = pitch; G.rig.snap(P); };
  document.querySelectorAll('#hud, .today-list, #card').forEach((e) => { if (!/hud=1/.test(location.search)) e.style.visibility = 'hidden'; });
};
const shot = async (q, n) => { await q.p.screenshot({ path: `${out}/${n}.jpg`, type: 'jpeg', quality: 88 }); };

if (part === 'look') {
  const W = +arg('w', 960), H = +arg('h', 600), sky = arg('sky', { glow: 'none', stars: 'geminids', manta: 'noon', whale: 'noon' }[what]), b = await launch(W, H);
  const q = await open(b, `ch=8&nolock&mute&q=${arg('q', 'high')}&today=2026-12-25&magic=${what}&florida=${SKY[sky]}`); await atSea(q); await wait(800); await q.p.evaluate(tools);
  const { views } = await import('./magic-views.mjs'); const list = arg('views') ? arg('views').split(',') : Object.keys(views[what]);
  for (const v of list) { const n = await q.p.evaluate(views[what][v]); await shot(q, `${what}-${sky}-${v}`); if (n) console.log(v, JSON.stringify(n)); }
  console.log(await q.p.evaluate(() => { const G = game, S = G.today.magic; return JSON.stringify({ rec: S.rec, T: S.T, exp: G.atmos.grade.exp, errs: window.__errs.slice(0, 6) }); }));
  if (q.errs.length) console.log('ERRORS', q.errs.slice(0, 5).join('\n')); await b.close(); process.exit(0);
}

if (part === 'logic') {
  const b = await launch(+arg('w', 640), +arg('h', 400)), ids = process.argv[4] && !process.argv[4].startsWith('--') ? process.argv[4].split(',') : ['dice', 'glow', 'manta', 'hold', 'stars', 'whale', 'seen'];
  if (ids.includes('dice')) {
    const q = await open(b, `ch=8&nolock&mute&q=low&today=2026-12-25&florida=${SKY.noon}`); await atSea(q); await q.p.evaluate(tools);
    const r = await q.p.evaluate(() => {
      hold(); const M = game.today.magic, F = game.today.florida, keep = { ...M.notes }, n = 40000, o = {};
      const days = (dry, all, whale) => { M.notes = { dry, all, whale }; const c = {}; for (let i = 0; i < n; i++) { const k = M.roll(false, 0); c[k || 'none'] = (c[k || 'none'] || 0) + 1 / n; } return c; };
      o.day = days(0, 10); o.dry = days(12, 30); o.late = days(3, 79); o.lateMet = days(3, 79, 1);
      M.notes = { dry: 0, all: 0 }; const c = { n: 0, glow: 0, stars: 0 }, special = {}, wk = {}; let same = true, w = F.w; F.w = null;
      for (let d = 0; d < 365 * 12; d++) { const ms = Date.UTC(2027, 0, 1, 26) + d * 864e5, k = M.roll(true, ms), late = M.roll(true, ms + 5 * 36e5); if (k !== late || k !== M.roll(true, ms)) same = false; const e = new Date(ms - 12 * 36e5).toISOString().slice(5, 10); if (['08-11', '08-12', '08-13', '12-13', '12-14', '12-15'].includes(e)) special[e] = (special[e] || 0) + (k === 'stars' ? 1 : 0); else { c.n++; if (k) c[k]++; } }
      F.w = w; o.night = { glow: c.glow / c.n, stars: c.stars / c.n }; o.special = special; o.same = same; M.notes = keep; return o;
    });
    const f = (v) => (v || 0).toFixed(3);
    check('by day: a manta in 1 of 20 visits, the whale in 1 of 50', Math.abs(r.day.manta - 0.05) < 0.006 && Math.abs(r.day.whale - 0.02) < 0.004, `${f(r.day.manta)} ${f(r.day.whale)}`);
    check('twice that after twelve with nothing', Math.abs(r.dry.manta - 0.1) < 0.01 && Math.abs(r.dry.whale - 0.04) < 0.006, `${f(r.dry.manta)} ${f(r.dry.whale)}`);
    check('the whale by the eightieth visit, unless she has met it', r.late.whale > 0.999 && r.lateMet.whale < 0.03, `${f(r.late.whale)} ${f(r.lateMet.whale)}`);
    check('by night: it glows 1 night in 8, stars fall 1 in 15', Math.abs(r.night.glow - 0.117) < 0.02 && Math.abs(r.night.stars - 0.067) < 0.015, `${f(r.night.glow)} ${f(r.night.stars)}`);
    check('always the Perseids and the Geminids', Object.values(r.special).every((v) => v === 12) && Object.keys(r.special).length === 6, JSON.stringify(r.special));
    check('one night is one night, also after midnight, however often one asks', r.same);
    // nothing on an ordinary visit, and when it may begin
    const s = await q.p.evaluate(() => { const M = game.today.magic, o = {}; M.notes = { all: 0, dry: 0 }; M.enter({ night: false, ms: 0, day: game.today.outingDay }); o.at = M.at; const real = M.roll; M.roll = () => 'manta'; put(8, -6, -250, Math.PI); drive(5); M.roll = real; o.id = M.rec.id; o.t0 = M.rec.t0; M.at = 6;
      document.getElementById('card').classList.add('show'); drive(5); o.card = !!M.on; document.getElementById('card').classList.remove('show'); game.ui.toast('x', 'good'); drive(5); o.toast = !!M.on; document.getElementById('toasts').replaceChildren(); document.querySelectorAll('#line, #zoneBanner, #hudPrompt').forEach((e) => e.classList.remove('show')); drive(4); o.then = !!M.on; o.aside = document.body.classList.contains('wonder');
      M.quietly(true); o.game = !!M.on || document.body.classList.contains('wonder') || M.acts.manta.mesh.visible; drive(1); M.quietly(false); drive(1); o.back = !!M.on; drive(60); o.counted = M.notes.all; M.leave(); o.left = !!M.on || M.acts.manta.mesh.visible || document.body.classList.contains('wonder'); return o; });
    check('it begins one to three minutes in', s.at >= 60 && s.at <= 180, s.at.toFixed(0));
    check('never while words stand on the screen', !s.card && !s.toast && s.then, JSON.stringify([s.card, s.toast, s.then]));
    check('the goal line and the list step aside', s.aside); check('a game puts it away, and it is there again after', !s.game && s.back, JSON.stringify([s.game, s.back])); check('a visit is counted', s.counted === 1, s.counted); check('nothing of it is left when she goes', !s.left);
    check('dice: no errors', !q.errs.length, q.errs.slice(0, 3).join(' | ')); await q.p.close();
  }
  // however she comes under it, it takes her along to the end; and when she turns away it lets her go
  if (ids.includes('hold')) {
    const q = await open(b, `ch=8&nolock&mute&q=low&today=2026-12-25&magic=manta&florida=${SKY.noon}`); await atSea(q); await q.p.evaluate(tools);
    const r = await q.p.evaluate(async () => {
      hold(); const M = game.today.magic, A = M.acts.manta, out = [];
      for (const [off, up] of [[0, 0], [1.3, 0.3], [-1.3, 0.6], [2.4, 0], [-3.1, -0.4], [0, 0]]) {
        const away = out.length === 5; if (M.on) M.stop(); M.rec = null; M.t = 0; put(8, -7, -300, Math.PI); if (!begin()) { out.push('did not begin'); continue; }
        while (M.T < 9) drive(0.5); const P = game.player, s = A.slot(1, V3(0, 0, 0)); P.pos.copy(s); P.vel.copy(A.at.vel); P.aimYaw = P.yaw = A.at.yaw + off; P.aimPitch = up;
        let n = 0; while (!A.hang && n++ < 40) drive(0.05); const took = A.hang > 0; drive(10); const held = A.hang; if (away) { let k = 0; while (A.hang && k++ < 60) drive(0.05, () => { P.aimYaw = A.at.yaw + 1.6; }); }
        out.push([took, held, +A.slot(A.side, V3(0, 0, 0)).distanceTo(P.pos).toFixed(2), away ? A.hang : 1]); await new Promise((r) => setTimeout(r, 0));
      }
      return out;
    });
    check('hold: it takes her along from wherever she looked', r.slice(0, 5).every((x) => x[0] && x[1] === 1), JSON.stringify(r)); check('hold: she turns away and is free', r[5][1] === 1 && r[5][3] === 0); check('hold: no errors', !q.errs.length, q.errs.join(' | ')); await q.p.close();
  }
  // the whale from either side, for one who swims in circles and for one who turns to look: whoever had her before her eyes has met her,
  // and nobody else has
  if (ids.includes('seen')) {
    const q = await open(b, `ch=8&nolock&mute&q=low&today=2026-12-25&magic=whale&florida=${SKY.noon}`); await atSea(q); await q.p.evaluate(tools);
    const r = await q.p.evaluate(async () => {
      hold(); const M = game.today.magic, A = M.acts.whale, P = game.player, c = V3(0, 0, 0), out = [];
      for (const [s, way] of [[483704831, 'circle'], [551201400, 'circle'], [551201400, 'circle back'], [483704831, 'look'], [551201400, 'look']]) {
        if (M.on) M.stop(); M.rec = null; M.t = 0; M.told = false; put(8, -7, -300, Math.PI); if (!begin()) { out.push({ s, way, none: true }); continue; }
        M.rec.s = s; A.start(M.rec, M.T); key('KeyW', true); let seen = 0, run = 0, most = 0, close = 1e9;
        while (M.on && M.T < 100) {
          drive(1 / 30, () => { if (way === 'look' && A.mesh.visible && A.pos.distanceTo(P.pos) < 60) { P.aimYaw += Math.atan2(Math.sin(Math.atan2(A.pos.x - P.pos.x, A.pos.z - P.pos.z) - P.aimYaw), Math.cos(Math.atan2(A.pos.x - P.pos.x, A.pos.z - P.pos.z) - P.aimYaw)) * 0.04; key('KeyW', false); } else if (way !== 'look') P.aimYaw += way === 'circle' ? 0.004 : -0.004; P.aimPitch = -0.02; }, 1 / 30);
          c.copy(A.pos).project(game.camera); const d = A.pos.distanceTo(P.pos), on = A.mesh.visible && c.z < 1 && Math.abs(c.x) < 0.9 && Math.abs(c.y) < 0.9 && d < 50; seen += on ? 1 / 30 : 0; run = on ? run + 1 / 30 : 0; most = Math.max(most, run); if (on) close = Math.min(close, d);
        }
        key('KeyW', false); out.push({ dir: A.dir, way, told: M.told, seen: +seen.toFixed(1), most: +most.toFixed(1), close: +close.toFixed(1), near: +A.near.toFixed(1) }); await new Promise((r) => setTimeout(r, 0));
      }
      return out;
    });
    for (const x of r) console.log('seen', JSON.stringify(x));
    check('seen: whoever turns to look has met her, from either side', r.filter((x) => x.way === 'look').every((x) => x.told)); check('seen: two seconds of her in plain sight are enough, and without any she has not', r.every((x) => (x.most > 2 && x.close < 40 ? x.told : x.seen > 0 || !x.told))); check('seen: never nearer than twenty five', r.every((x) => x.near > 25)); check('seen: no errors', !q.errs.length, q.errs.join(' | ')); await q.p.close();
  }
  for (const id of ids.filter((x) => x !== 'dice' && x !== 'hold' && x !== 'seen')) {
    const night = id === 'glow' || id === 'stars', q = await open(b, `ch=8&nolock&mute&q=low&today=2026-12-25&magic=${id}&florida=${SKY[night ? 'geminids' : 'noon']}`); await atSea(q); await q.p.evaluate(tools);
    const r = await q.p.evaluate(async (id) => {
      hold(); if (id !== 'stars') put(8, -7, -300, Math.PI); const M = game.today.magic, I = game.renderer.info, o = {}; I.autoReset = false; const cost = () => { I.reset(); game.post.render(1 / 60); return [I.render.calls, I.render.triangles, I.programs.length, I.memory.geometries, I.memory.textures]; };
      const t = M.t; settle(6); const c0 = cost(); o.began = begin(); o.after = M.t - t; key('KeyW', true); let top = [0, 0], prog = 0, n = 0; const swim = (s, P) => { if (id === 'manta') { const q = M.acts.manta.slot(1, V3(0, 0, 0)); P.aimYaw = Math.atan2(q.x - P.pos.x, q.z - P.pos.z); P.aimPitch = Math.atan2(q.y - P.pos.y, Math.hypot(q.x - P.pos.x, q.z - P.pos.z)); } else { P.aimYaw += 0.004; P.aimPitch = id === 'stars' ? 0.2 : -0.02; } };
      while (M.on && n++ < (id === 'glow' ? 80 : 260)) { drive(1, swim, 1 / 30); { const own = game.scene.children.filter((k) => k.visible && (k.renderOrder === 10 || k.renderOrder === 1004 || k.renderOrder === 11 || k.name === 'star-pool' || k.name === 'fallen-star' || k.name === 'great-manta' || k.name === 'white-whale')); const c = cost(); top[0] = Math.max(top[0], own.length); top[1] = Math.max(top[1], own.reduce((s, k) => s + (k.isPoints ? 0 : (k.geometry.index ? k.geometry.index.count : k.geometry.attributes.position.count) / 3 * (k.geometry.isInstancedBufferGeometry ? k.geometry.instanceCount : 1)), 0)); prog = Math.max(prog, c[2]); o.last = c; } await new Promise((r) => setTimeout(r, 0)); }
      o.first = c0; o.top = top; o.prog = prog; o.secs = n; o.over = !M.on; o.told = M.told; o.rec = M.rec; o.min = M.acts.whale.near; await new Promise((r) => setTimeout(r, 500)); const B = M.book.get(id); o.book = B && { by: B.by, s: B.s }; o.pic = (M.book.pics[id] || '').length; o.prints = game.album.scrap.items.length;
      game.album.open('creatures'); const rows = [...document.querySelectorAll('.album-list .plate.rare')]; o.plates = rows.length; o.rowsN = [...document.querySelectorAll('.album-list .album-group:last-child .album-row')].map((e) => e.children.length); o.met = rows.filter((e) => e.classList.contains('met')).map((e) => e.dataset.id); o.names = rows.map((e) => e.querySelector('.plate-name').textContent); const el = rows.find((e) => e.dataset.id === id); if (el) el.click(); const L = document.querySelector('.album-list'); L.scrollTop = L.scrollHeight; o.entry = document.querySelector('.album-entry').innerText.replace(/\s+/g, ' ').slice(0, 300); 
      return o;
    }, id);
    await wait(500); await shot(q, `book-${id}`); await q.p.evaluate(() => { game.album.close(); game.today.magic.leave(); });
    console.log(id, JSON.stringify(r));
    check(`${id}: it begins after eight seconds`, r.began && r.after < 16, r.after.toFixed(1)); check(`${id}: ${id === 'glow' ? 'it lasts' : 'it ends by itself'}`, id === 'glow' ? !r.over : r.over, `${r.secs} s`); check(`${id}: under 15 draws and 40 thousand triangles`, r.top[0] < 15 && (id === 'manta' || id === 'whale' || r.top[1] < 40000), r.top.join(' '));
    check(`${id}: nothing is compiled while she plays`, r.prog <= r.first[2], `${r.first[2]} ${r.prog}`); if (id === 'whale') check('whale: never nearer than twenty five', r.min >= 25, r.min.toFixed(1));
    check(`${id}: the book has it, with a print`, r.told && r.met.includes(id) && r.pic > 4000 && r.pic < 40000 && r.prints >= 1, r.entry); check(`${id}: a row of four`, r.plates === 4 && new Set(r.rowsN).size === 1, r.rowsN.join('+')); check(`${id}: no errors`, !q.errs.length, q.errs.slice(0, 3).join(' | ')); await q.p.close();
  }
  await b.close();
}

if (part === 'pair') {
  const night = what === 'glow' || what === 'stars', A = await launch(+arg('w', 640), +arg('h', 400)), B = await launch(640, 400), room = 'mag' + Math.random().toString(36).slice(2, 9), u = (p) => `nolock&mute&q=${p === 'alpha' ? arg('q', 'low') : 'low'}&room=${room}&pid=${p}&today=2026-12-25&magic=${what}&florida=${SKY[night ? 'geminids' : 'noon']}`;
  const a = await open(A, u('alpha')), c = await open(B, u('bravo')), both = [a, c];
  for (const [x, nm] of [[a, 'Ada'], [c, 'Bo']]) { await x.p.waitForFunction(() => window.game && game.state === 'title' && game.net.status === 'open' && game.today.magic, { timeout: 200000 }); await x.p.evaluate((n) => { const e = document.getElementById('turtleName'); e.value = n; e.dispatchEvent(new Event('input')); e.dispatchEvent(new Event('change')); }, nm); }
  await a.p.waitForFunction(() => game.net.peers.size === 1, { timeout: 30000 }); await wait(500);
  await a.p.evaluate((n) => { game.today.florida.night = n; game.today.start(); }, night); await Promise.all(both.map(atSea)); for (const x of both) await x.p.evaluate(tools);
  check('both are out there', await a.p.evaluate(() => game.today.pair) && await c.p.evaluate(() => game.today.pair));
  if (what === 'manta' || what === 'whale') for (const [x, k] of [[a, -1], [c, 1]]) await x.p.evaluate((k) => put(8 + k * 3, -7, -300, Math.PI), k);
  const on = await Promise.all(both.map((x) => x.p.waitForFunction(() => game.today.magic.on, { timeout: 60000 }).then(() => true, () => false))); check('it begins in both', on[0] && on[1]);
  const say = (x) => x.p.evaluate((w) => { const M = game.today.magic, act = M.acts[w], P = game.player, p = { manta: () => act.at.pos, whale: () => act.pos, stars: () => act.at, glow: () => P.pos }[w](); return { rec: M.rec, T: M.T, now: game.net.now(), p: p.toArray().map((v) => +v.toFixed(2)), on: !!M.on, hang: act.hang || 0, side: act.side, fps: Math.round(game.fps) }; }, what);
  const cmp = async (name, far) => { const [p, q] = await Promise.all(both.map(say)); const d = Math.abs((p.T - p.now / 1000) - (q.T - q.now / 1000)), dt = (q.now - p.now) / 1000; check(`${name}: the same moment by the room's clock`, d < 0.12 && p.rec.v === q.rec.v && p.rec.id === what && q.rec.id === what, `${(d * 1000).toFixed(0)} ms apart, windows at ${p.fps} and ${q.fps}`); if (far) { const g = Math.hypot(p.p[0] - q.p[0], p.p[1] - q.p[1], p.p[2] - q.p[2]); check(`${name}: at the same place`, g < far + Math.abs(dt) * 13, `${g.toFixed(2)} apart, asked ${(dt * 1000).toFixed(0)} ms apart`); } return [p, q]; };
  // steered by a crude hand, in real time
  const go = (x, f) => x.p.evaluate((src) => { clearInterval(window.__s); const f = eval(src); if (f) window.__s = setInterval(() => f(game.player, game.today.magic), 30); }, f ? `(${f})` : 'null');
  await wait(3000); await cmp('soon after', what === 'manta' ? 1 : 0);
  if (what === 'manta') {
    for (const [x, s] of [[a, -1], [c, 1]]) await go(x, `(P, M) => { const m = M.acts.manta; if (!M.on) return; if (m.hang || (M.T < 13)) { key('KeyW', false); return; } key('KeyW', true); const q = m.slot(${s}, V3(0,0,0)).addScaledVector(m.at.vel, 0.4); P.aimYaw = Math.atan2(q.x - P.pos.x, q.z - P.pos.z); P.aimPitch = Math.atan2(q.y - P.pos.y, Math.hypot(q.x - P.pos.x, q.z - P.pos.z)); }`);
    const r = await a.p.waitForFunction(() => game.today.magic.rec.r, { timeout: 70000 }).then(() => true, () => false); check('one is taken along', r); await wait(7500); const [p, q] = await cmp('on the ride', 1.2); check('both hang from it, one on each side', p.hang > 0 && q.hang > 0 && p.side !== q.side, JSON.stringify([p.hang, q.hang, p.side, q.side, p.rec.r, q.rec.r])); await wait(6200); await shot(a, 'pair-manta-a'); await shot(c, 'pair-manta-b');
  } else if (what === 'whale') { await wait(24000); await cmp('as she passes', 2); await shot(a, 'pair-whale-a'); await shot(c, 'pair-whale-b'); } else if (what === 'glow') {
    for (const [x, s] of [[a, 1], [c, -1]]) await go(x, `(P) => { key('KeyW', true); P.aimYaw += 0.02 * ${s}; P.aimPitch = -0.05 + (P.pos.y > -3 ? -0.4 : 0); }`); await wait(16000); const n = await Promise.all(both.map((x) => x.p.evaluate(() => { const g = game.today.magic.acts.glow.glow; let n = [0, 0]; for (let l = 0; l < 6; l++) for (let i = 0; i < 448; i++) { const q = ((l * 2 + 1) * 448 + i) * 4; if (g.data[q + 3] > 0.5 && g.data[q + 1] > 0.1) n[l < 3 ? 0 : 1]++; } return n; }))); check('each sees both of them write', n.every((v) => v[0] > 60 && v[1] > 60), JSON.stringify(n)); await shot(a, 'pair-glow-a'); await shot(c, 'pair-glow-b');
  } else {
    const T = await say(a); await Promise.all(both.map((x) => x.p.evaluate(() => { game.today.magic.at_ = 1; }))); // (nobody waits a minute and a half: the big one is told to come now)
    await a.p.evaluate(() => { const M = game.today.magic; put(6, -0.4, -260, Math.PI, 0.2); M.acts.stars.aim(M.T, M.rec); }); await wait(1500); const [p, q] = await cmp('the big one', 0); check('both know where it falls', p.rec.b === q.rec.b && p.rec.sx === q.rec.sx && !!p.rec.b, JSON.stringify([p.rec.sx, p.rec.sz])); void T;
    await wait(12500); await cmp('on the sand', 0.5); const s = (await say(c)).p; await c.p.evaluate((s) => put(s[0] + 1.5, s[1] + 0.8, s[2] + 1.5, 0), s); await wait(2500); const [m, n] = await cmp('taken', 0); check('the one who was there has it, and both know', m.rec.k === n.rec.k && !!m.rec.k && (await c.p.evaluate(() => game.today.magic.notes.star)) === 1 && !(await a.p.evaluate(() => game.today.magic.notes.star)), JSON.stringify([m.rec.k, n.rec.k]));
  }
  // the one who leads goes home in the middle of it
  const lead = await a.p.evaluate(() => game.net.isHost) ? a : c, stay = lead === a ? c : a; const before = await say(stay); await lead.p.close(); await wait(2500); const after = await say(stay);
  check('one goes home, for the other it goes on', (after.on || what === 'stars') && after.T > before.T + 1.5 && after.T < before.T + 6, `${before.T.toFixed(1)} ${after.T.toFixed(1)}`);
  await stay.p.evaluate(() => clearInterval(window.__s)); await wait(what === 'manta' ? 22000 : 1500); const end = await say(stay); if (what === 'manta') check('and it comes to its end', !end.on || end.T > 60, `${end.T.toFixed(1)}`);
  await stay.p.evaluate(() => { game.today.magic.leave(); }); check('nothing is left of it', await stay.p.evaluate(() => { const M = game.today.magic; return !M.on && !document.body.classList.contains('wonder') && !M.acts.manta.mesh.visible && !M.acts.whale.mesh.visible && !M.acts.glow.glow.lines.visible && !M.acts.stars.streaks.visible && !game.rig.override; }));
  check('no errors', !a.errs.length && !c.errs.length, [...a.errs, ...c.errs].slice(0, 4).join(' | ')); await A.close(); await B.close();
}
console.log(failed ? `${failed} FAILED` : 'ALL PASS'); process.exit(failed ? 1 : 0);
