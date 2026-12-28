// The lens and the skin of the water: how often does it go through on the way out to sea? With W held and nothing else it goes under once, when she does, and
// a dive on the way takes it down once and up once. Swell alone never takes it through, and with her at the surface it stays on its side.
//   node tools/turn.mjs node tools/skin-test.mjs [base] [--q low,high] [--sky sunrise,midday,night] [--film dir] [--say]
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const A = process.argv, base = A[2] && !A[2].startsWith('--') ? A[2] : 'http://localhost:4173', arg = (n, d) => { const i = A.indexOf('--' + n); return i > 0 ? A[i + 1] : d; }, film = arg('film', ''), say = A.includes('--say');
let failed = 0; const check = (n, ok, info = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${info !== '' ? `  (${info})` : ''}`); }, wait = (t) => new Promise((r) => setTimeout(r, t));
const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', protocolTimeout: 600000, defaultViewport: { width: 800, height: 500 }, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--window-size=800,500', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'] });
process.on('exit', () => { try { b.process().kill(); } catch (e) { /* closed */ } });
for (const q of arg('q', 'low,high').split(',')) for (const sky of arg('sky', 'sunrise,midday,night').split(',')) {
  const p = await b.newPage(), errs = []; p.on('pageerror', (e) => errs.push(String(e).slice(0, 300)));
  await p.goto(`${base}/?ch=1&nolock&mute&fresh&q=${q}&begin=${sky}&sp=loggerhead`, { waitUntil: 'load' });
  await p.waitForFunction(() => window.game && game.state === 'play' && game.chapter && !game.frozen && (game.ui.fadeValue || 0) === 0, { timeout: 180000 }); await wait(500);
  await p.evaluate(() => {
    const G = game, P = G.player, V = P.pos.constructor, S = (window.S = {}), skin = G.parts && G.parts.eyes && G.parts.eyes.skin; G.paused = true; G.trying = true; if (G.parts && G.parts.traffic && G.parts.traffic.set) G.parts.traffic.set('off');
    const wet = () => { const c = G.camera.position; return skin ? c.y < skin(c.x, c.z, G.time) : G.atmos.underwater; };
    // (what is asked here is the lens, not the hunters of the first swim)
    S.step = (sec, until, each) => { for (let k = 0; k < sec * 60; k++) { P.breath = 1; P.health = P.maxHealth; P.invuln = 3; if (each) each(k / 60); G.paused = false; G.update(1 / 60); G.input.endFrame(); G.paused = true; const w = wet(), c = G.camera.position; S.n++; if (w !== S.was) { S.was = w; S.on.push([w ? 'under' : 'up', +P.pos.z.toFixed(1), +(G.time - S.t0).toFixed(1), +((skin ? skin(P.pos.x, P.pos.z, G.time) : 0) - P.pos.y).toFixed(2), +(-P.pos.y).toFixed(2)]); } S.under += w ? 1 : 0; if (skin) { const d = Math.abs(c.y - skin(c.x, c.z, G.time)); S.gap = Math.min(S.gap, d); } if (S.last) S.jump = Math.max(S.jump, S.last.distanceTo(c)); (S.last ||= new V()).copy(c); S.deep = Math.max(S.deep, -P.pos.y); if (until && until()) return true; } return false; };
    S.put = (x, z, yaw, mode, y) => { G.input.keys.clear(); P.placeAt(new V(x, y ?? -0.1, z), yaw, mode); P.vel.set(0, 0, 0); P.landSpeed = 0; P.aimPitch = 0; G.rig.snap(P); G.paused = false; G.update(1 / 60); G.paused = true; S.on = []; S.was = wet(); S.t0 = G.time; S.under = S.n = S.deep = S.jump = 0; S.gap = 9; S.last = null; };
    S.told = () => ({ on: S.on, under: +(S.under / S.n).toFixed(2), n: S.n, deep: +S.deep.toFixed(2), z: +P.pos.z.toFixed(1), gap: +S.gap.toFixed(3), jump: +S.jump.toFixed(2), ch: G.chapterIndex });
    S.keep = () => { const C = G.chapter; if (C.startReveal && !C.kept) { C.kept = C.startReveal; C.startReveal = () => {}; } };
  });
  const run = async (name, f, ok, ...a) => { await p.evaluate(f, ...a); const r = await p.evaluate(() => S.told()), t = r.on.map((c) => `${c[0]} at ${c[1]} (${c[2]} s, ${c[3]} deep)`).join(', '); check(`${q} ${sky}: ${name}`, ok(r), `${r.on.length} times through${t ? ': ' + t : ''}; to z ${r.z}, deepest ${r.deep}, under ${Math.round(r.under * 100)}%${say ? `, nearest to the skin ${r.gap}, longest step ${r.jump}, chapter ${r.ch}` : ''}`); return r; };
  // from the wash to the deep, W and nothing else, setting out at four moments of a wave
  for (const at of [0, 1.45, 2.9, 4.35]) await run(`straight out, ${at} s into a wave`, (at) => { const G = game; S.keep(); S.put(0, 5, Math.PI, 'land', 0.4); S.step(at); G.input.keys.add('KeyW'); S.t0 = G.time; S.step(75, () => { S.keep(); return G.player.pos.z < -116; }); G.input.keys.clear(); }, (r) => r.on.length <= 1 && r.z < -115, at);
  // and held level just under the swell, a hand deep in the troughs and an arm deep under the crests: that is where the lens went down, up and down again
  for (const at of [4.1, 4.5, 4.9, 5.3]) for (const aim of [-0.005, 0.01]) await run(`out on a level course, looking ${aim}, ${at} s into a wave`, (at, aim) => { const G = game, P = G.player; S.keep(); S.put(0, -12, Math.PI, 'swim', -0.05); S.step(at); P.aimPitch = aim; G.input.keys.add('KeyW'); S.t0 = G.time; S.step(70, () => { S.keep(); return P.pos.z < -116; }, () => { P.lookedT = 0; P.aimPitch = aim; }); G.input.keys.clear(); }, (r) => r.on.filter((c) => c[2] > 1).length <= 1 && r.z < -115, at, aim); // (set down in the middle of a breaking wave the lens may begin under it)
  if (film && sky === arg('filmsky', 'sunrise')) {
    fs.mkdirSync(film, { recursive: true }); await p.evaluate(() => { S.put(0, 5, Math.PI, 'land', 0.4); game.input.keys.add('KeyW'); S.step(60, () => game.player.pos.z < -36); });
    for (let k = 0; k < 24; k++) { await p.evaluate(() => { S.step(0.5); game.trying = false; return new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))); }); await p.screenshot({ path: `${film}/${q}-${String(k).padStart(2, '0')}.jpg`, type: 'jpeg', quality: 80 }); await p.evaluate(() => { game.trying = true; }); }
    await p.evaluate(() => game.input.keys.clear());
  }
  await run('a short dive on the way', () => { const G = game, P = G.player; S.keep(); S.put(0, -20, Math.PI, 'swim'); G.input.keys.add('KeyW'); S.step(60, () => P.pos.z < -30); let t = 0; const d = ['ControlLeft', 'KeyC']; for (const k of d) G.input.keys.add(k); S.step(1.6); for (const k of d) G.input.keys.delete(k); P.aimPitch = 0.12; S.step(60, () => { t += 1 / 60; if (t > 4) P.aimPitch = 0; return P.pos.z < -75; }); G.input.keys.clear(); }, (r) => r.on.length <= 3);
  await run('lying at the surface, 30 s of swell', () => { S.put(0, -58, Math.PI, 'swim'); S.step(30); }, (r) => !r.on.length);
  await run('swimming along the beach at the surface', () => { const G = game, P = G.player; S.put(-20, -56, Math.PI / 2, 'swim'); P.aimPitch = 0.05; G.input.keys.add('KeyW'); S.step(16); G.input.keys.clear(); }, (r) => !r.on.length);
  await run('home again from far out', () => { const G = game, P = G.player; S.put(0, -76, 0, 'swim'); P.aimPitch = 0.05; G.input.keys.add('KeyW'); S.step(40, () => P.pos.z > -4); G.input.keys.clear(); }, (r) => r.on.length <= 1);
  // the real way: through the film at its end and into the next part of her life
  await run('out, and on into the open sea', () => { const G = game, P = G.player, C = G.chapter; if (C.kept) { C.startReveal = C.kept; } S.put(0, -30, Math.PI, 'swim'); G.input.keys.add('KeyW'); S.step(60, () => P.pos.z < -120); G.input.keys.clear(); }, (r) => r.on.length <= 2 && r.on.every((c, i) => !i || c[2] - r.on[i - 1][2] > 5)); // (the film takes her down, and she may come up again after it)
  check(`${q} ${sky}: no errors`, !errs.length, errs.slice(0, 3).join(' | ')); await p.close();
}
console.log(failed ? `${failed} FAILED` : 'ALL GOOD'); await b.close(); process.exit(failed ? 1 : 0);
