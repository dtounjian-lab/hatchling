// Through her own eyes (player/eyes.js), in every chapter and every way she has of moving, with V on, off and pressed at any moment:
//   either the lens is in her head and nothing of her body is drawn but her own front flippers, or all of her is there. Never two loose
//   flippers, never the inside of her shell; the lens never jumps (against her, and against the hand on the mouse), never stands in the skin
//   of the water, in the sea bed or in rock; and while she swims straight ahead it holds still
// In every frame the world that is drawn is that of the side of the water the lens is on. And by drawing the same picture with a thing and without:
//   a coral at arm's length does not dissolve, and a net that holds her hangs round its edge, not before her eyes
//   node tools/turn.mjs node tools/eyes-test.mjs [base] [--q low|high] [--only 1,2,3,4,5,6,7,8] [--shots dir] [--rows]
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const A = process.argv, base = A[2] && !A[2].startsWith('--') ? A[2] : 'http://localhost:4173', arg = (n, d) => { const i = A.indexOf('--' + n); return i > 0 ? A[i + 1] : d; };
const q = arg('q', 'low'), only = arg('only', '1,2,3,4,5,6,7,8').split(',').map(Number), out = arg('shots', '.shots/eyes'), rows = A.includes('--rows'); fs.mkdirSync(out, { recursive: true });
let failed = 0; const check = (n, ok, info = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${info !== '' ? `  (${info})` : ''}`); };
const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', protocolTimeout: 600000, defaultViewport: { width: 960, height: 540 }, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--window-size=960,540', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'] });
process.on('exit', () => { try { b.process().kill(); } catch (e) { /* closed */ } });
const p = await b.newPage(), errs = []; p.on('pageerror', (e) => errs.push(String(e).slice(0, 300))); p.on('console', (m) => { if (/GL_INVALID|WebGL: INVALID/.test(m.text()) || m.type() === 'error' && !/Failed to load|WebSocket/.test(m.text())) errs.push(m.text().slice(0, 300)); });

const setup = () => {
  const G = game, P = G.player, V = P.pos.constructor, Q = G.camera.quaternion.constructor, E = G.parts.eyes, M = P.model, wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)); G.trying = true; G.paused = true; G.sys.sharks = false;
  const T = (window.T = { V, wrap, bad: {}, n: 0, name: '', was: null, hand: 0 }), S = G.solids, L = [];
  T.say = (k, v) => { const o = (T.bad[T.name] ||= {}); if (o[k] === undefined || v > o[k]) o[k] = +(+v).toFixed(3); o['#' + k] = (o['#' + k] || 0) + 1; };
  T.look = (dx, dy) => { const y = P.aimYaw, a = P.aimPitch; P.look(dx, dy); T.hand += Math.abs(P.aimYaw - y) + Math.abs(P.aimPitch - a); };
  const inv = new V();
  T.see = () => {
    const R = G.rig, c = G.camera, s = P.size * (P.displayScale || 1), D = c.position.distanceTo(P.pos) / s, first = R.view === 'first', arms = E.arms.some((a) => a.visible) && M.group.visible, real = M.ffR.visible || M.ffL.visible;
    const none = !M.headPivot.visible && !M.flesh.visible && !M.tail.visible && !M.rfR.visible && !M.rfL.visible, all = M.headPivot.visible && M.shell.visible && M.tail.visible && M.rfR.visible && M.rfL.visible && M.ffR.visible && M.ffL.visible, solid = M.seen ?? 1;
    T.n++; if (!M.group.visible) { T.was = null; return; }
    if (!none && !all) T.say('half of her', D);
    if (all && arms) T.say('four front flippers', D);
    const off = D > 1.15 && D * s > 1.05; if (none && off) T.say('loose flippers', D); // (a hatchling's eyes ride over waves larger than she is, and the flippers she sees hang from the lens)
    // (in her head, or near enough, and her body drawn round the lens)
    inv.copy(c.position); M.group.updateMatrixWorld(); M.group.worldToLocal(inv); const hull = Math.hypot(inv.x / 0.42, (inv.y - 0.03) / 0.2, (inv.z - 0.05) / 0.6);
    if (all && first && hull < 0.95 && solid > 0.25) T.say('inside her shell', solid);
    if (first && E.k > 0.999 && !R.override && (off || !none)) T.say('not in her eyes', D);
    if (first && R.override && R.blend > 0.9 && E.k <= 0 && !(all && solid > 0.99)) T.say('a film without all of her', D);
    // the lens against her, and against the hand. (Shooting up through the water she goes on at her own speed, and for a frame the lens is still held under the skin of it)
    const rel = c.position.clone().sub(P.pos), dir = c.quaternion.clone(), W = T.was, skin = c.position.y - E.skin(c.position.x, c.position.z, G.time), wet = skin < 0;
    if (W && !T.cut && !(R.override && R.blend > 0.95)) {
      const step = rel.distanceTo(W.rel), turn = 2 * Math.acos(Math.min(1, Math.abs(dir.dot(W.dir)))) - T.hand, through = W.wet === wet ? 0 : 0.1, // (through the skin of the water in one step, never in it)
        glide = E.k > 0 && E.k < 1, still = E.k >= 1 && W.k >= 1;
      if ((first && (E.k > 0 || W.k > 0)) || glide) { if (step > (!still && W.far > 14 ? 1e9 : 0) +  through + (still ? 0.09 * s + 0.035 + Math.abs(P.vel.y) * (Math.abs(skin) < 0.1 ? 0.017 : 0.006) : 0.13 * Math.max(3.4 * s + 0.9, W.far) + 0.05)) T.say(still ? 'a jump' : 'a jump on the way', step / s); if (turn > (still ? 0.09 : W.far > 14 ? 9 : 0.2)) T.say('a jerk', turn); }
      T.most = Math.max(T.most || 0, still ? step / s : 0); if (still) { T.nod = Math.max(T.nod || 0, turn); }
    }
    if (G.atmos.underwater !== wet) T.say('the wrong world', skin);
    T.hand = 0; T.cut = false; T.was = { rel, dir, wet, k: E.k, far: rel.length() };
    if (E.k >= 1 && !R.override) {
      const x = c.position.x, z = c.position.z, y = c.position.y, sy = E.skin(x, z, G.time); if (P.mode === 'swim' && Math.abs(y - sy) < 0.029) T.say('in the skin of the water', Math.abs(y - sy));
      const bed = E.bed(x, z); if (P.mode === 'swim' && y < bed + 0.015) T.say('in the sea bed', bed - y);
      if (P.mode === 'swim' && S && S.ready && y < -0.3) { const l = S.gather(L, x, y, z, 0.3); if (l.length) { const d = S.dist(l, x, y, z); if (d < 0.01) T.say('in rock', -d); } }
    }
  };
  T.step = (sec, each) => { for (let k = 0, n = Math.round(sec * 60); k < n; k++) { P.breath = 1; P.health = P.maxHealth; P.invuln = Math.max(P.invuln, T.hurt ? 0 : 1); if (each) each(k / 60); G.paused = false; G.update(1 / 60); G.input.endFrame(); G.paused = true; T.see(); } };
  // a picture, small; how much of two pictures is not the same (of a part of them: from x0 to x1 and y0 to y1); and how much of it a thing covers, drawn with it and without
  T.pic = () => { const cv = G.renderer.domElement, el = (T.el ||= document.createElement('canvas')); el.width = 240; el.height = 135; const c = el.getContext('2d', { willReadFrequently: true }); G.post.render(0); c.drawImage(cv, 0, 0, 240, 135); return c.getImageData(0, 0, 240, 135).data; };
  T.apart = (a, b, x0 = 0, x1 = 1, y0 = 0, y1 = 1) => { let n = 0, all = 0; for (let y = Math.round(y0 * 135); y < y1 * 135; y++) for (let x = Math.round(x0 * 240); x < x1 * 240; x++) { const i = (y * 240 + x) * 4; all++; if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 14) n++; } return +(n / all).toFixed(3); };
  T.share = (o, ...part) => { T.pic(); const a = T.pic(); o.visible = false; const b = T.pic(); o.visible = true; return T.apart(a, b, ...part); };
  T.keys = (...k) => { G.input.keys.clear(); for (const c of k) G.input.keys.add(c); };
  T.v = () => window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyV' }));
  T.first = (on) => { if ((G.rig.view === 'first') !== on) T.v(); };
  T.put = (x, y, z, yaw, mode = 'swim') => { P.entangled = null; P.placeAt(new V(x, y, z), yaw, mode); P.vel.set(0, 0, 0); G.rig.snap(P); T.was = null; T.cut = true; };
  // everything she does in the sea, from where she is
  T.swim = (tag) => {
    const at = P.pos.clone(), yaw = P.yaw, go = (name, f) => { T.name = `${tag} ${name}`; f(); T.keys(); };
    go('still', () => T.step(0.6)); go('V on', () => { T.v(); T.step(0.8); if (E.k < 1) T.say('not there in time', E.k); });
    go('swimming', () => { T.keys('KeyW'); T.step(1.2); T.nod = 0; const c = G.camera, e0 = Math.asin(-c.matrixWorld.elements[9]); let most = 0; let film = false; T.step(2.2, () => { film ||= !!G.rig.override || E.k < 1; most = Math.max(most, Math.abs(Math.asin(-c.matrixWorld.elements[9]) - e0)); }); if (!film && most > 0.02 && Math.abs(P.aimPitch - e0) < 0.02) T.say('it nods', most); });
    go('dash', () => { T.keys('KeyW'); G.input.pressed.add('KeyX'); T.step(0.2); T.step(1.2); });
    go('turning', () => { T.keys('KeyW', 'KeyA'); T.step(0.8); T.keys('KeyW', 'KeyD'); T.step(1.2); T.keys('KeyW'); T.step(0.5); });
    go('mouse', () => { T.keys('KeyW'); T.step(1.2, (t) => T.look(0.06 * Math.sin(t * 9), 0.03 * Math.cos(t * 7))); T.step(0.4, () => T.look(0.12, 0)); T.step(0.8); });
    go('down', () => { T.keys('KeyW'); T.step(0.4, () => T.look(0, 0.05)); T.step(1.6); T.step(0.4, () => T.look(0, -0.05)); T.step(0.4); });
    go('V in a stroke', () => { T.keys('KeyW'); for (let k = 0; k < 7; k++) { T.v(); T.step(0.07 + 0.05 * k); } T.first(true); T.step(0.6); });
    go('a film', () => { const o = { pos: P.pos.clone().add(new V(4, 2, 5)), look: P.pos.clone(), fov: 50, lambda: 2 }; G.rig.override = o; T.step(2.2, () => o.look.copy(P.pos)); G.rig.override = null; T.step(1.6); if (E.k < 1) T.say('not back in her eyes', E.k); });
    go('up to the air', () => { T.put(at.x, Math.max(at.y, -3 - P.size * 2), at.z, yaw); P.aimPitch = 0.7; T.step(0.1); T.keys('KeyW'); let t = 0; while (P.mode !== 'air' && !P.atSurface && t < 6) { T.step(0.1); t += 0.1; } T.step(0.3, () => T.look(0, -P.aimPitch * 0.2)); T.step(2.3); T.keys(); T.step(1.5); });
    go('floating', () => T.step(2.5)); go('looking down', () => { T.step(0.3, () => T.look(0, 0.05)); T.step(1.2); T.step(0.3, () => T.look(0, -0.05)); T.step(1.2); });
    go('a leap', () => { T.put(at.x, -2.2 - P.size * 1.6, at.z, yaw); P.pitch = P.aimPitch = 0.95; P.vel.copy(P.forward()).multiplyScalar(P.maxSpeed * 1.7); T.keys('KeyW'); let up = 0; T.step(2.4, () => { up += P.mode === 'air' ? 1 : 0; }); T.leapt = up; T.step(0.4, () => { P.aimPitch *= 0.9; }); T.step(1); });
    go('V off', () => { T.first(false); T.step(1); if (E.k > 0) T.say('still in her eyes', E.k); });
    T.put(at.x, at.y, at.z, yaw);
  };
};
const boot = async (ch, extra = '') => {
  await p.goto(`${base}/?nolock&mute&fresh&q=${q}&ch=${ch}&begin=moon${extra}`); await p.waitForFunction((ch) => window.game && game.state === 'play' && game.chapter && game.chapterIndex === ch && !game.frozen && game.warmed && game.parts.eyes, { timeout: 240000, polling: 200 }, ch);
  await p.evaluate(async () => { for (let i = 0; i < 300 && game.solids && !game.solids.ready; i++) await new Promise((r) => setTimeout(r, 50)); }); await p.evaluate(setup); await new Promise((r) => setTimeout(r, 2600)); // (the title fades by the clock on the wall: the pictures were all dark)
};
const tell = async (what) => {
  const r = await p.evaluate(() => { const o = { bad: T.bad, n: T.n, most: T.most, leapt: T.leapt }; T.bad = {}; T.n = 0; T.most = 0; return o; }), L = Object.entries(r.bad);
  check(what, !L.length && r.n > 60, `${r.n} frames${r.most ? `, most in a frame ${(r.most * 100).toFixed(1)}% of her` : ''}${r.leapt !== undefined ? `, ${r.leapt} of them in the air` : ''}${L.length ? ': ' + L.slice(0, rows ? 99 : 6).map(([k, v]) => `${k}: ${JSON.stringify(v)}`).join('; ') : ''}`);
};
const shot = async (n) => { await p.evaluate(() => { game.atmos.grade.cut = 2; T.step(0.05); game.post.render(1 / 60); }); await p.screenshot({ path: `${out}/${n}-${q}.jpg`, type: 'jpeg', quality: 82 }); };

if (only.includes(1)) {
  await boot(1);
  await p.evaluate(() => { const go = (n, f) => { T.name = n; f(); T.keys(); }; T.step(0.5); go('V on', () => { T.v(); T.step(0.8); });
    go('crawling', () => { T.keys('KeyW'); T.step(2); T.step(1, (t) => T.look(0.05 * Math.sin(t * 6), 0.02)); T.step(0.5, () => T.look(0, -0.03)); T.keys('KeyW', 'KeyA'); T.step(0.8); T.keys('KeyW', 'KeyD'); T.step(0.8); });
    go('V again and again', () => { T.keys('KeyW'); for (let k = 0; k < 6; k++) { T.v(); T.step(0.1 + 0.05 * k); } T.first(true); T.step(0.6); }); });
  await tell('on the sand'); await shot('sand');
  // a gull takes her: outside, and all of her there
  await p.evaluate(() => { const G = game; if (!G.chapter.grabbed) return; T.name = 'a gull'; T.hurt = true; G.player.invuln = 0; T.keys(); try { G.chapter.grabbed('gull', { isPlayer: true, player: G.player }); } catch (e) { /* said below */ } T.step(3); T.hurt = false; G.player.invuln = 9; T.step(4); });
  await tell('a gull has her');
}
if (only.includes(2)) {
  await boot(2);
  await p.evaluate(() => { T.put(0, -0.1, -34, Math.PI); T.step(1); T.first(true); T.step(0.8); }); await shot('surf');
  await p.evaluate(() => { T.first(false); T.step(0.6); T.swim('in the first swim'); }); await tell('the first swim');
  // through the wash: from the water onto the sand and back, twice, slowly
  await p.evaluate(() => { T.name = 'the wash'; T.first(true); T.put(0, -0.05, -12, 0); T.keys('KeyW'); T.step(9); T.keys(); T.step(0.5); T.keys('KeyW'); game.player.aimYaw = game.player.yaw; T.step(1.2, () => T.look(0.045, 0)); T.step(9); T.keys(); T.first(false); T.step(0.6); }); await tell('through the wash');
}
if (only.includes(3)) {
  await boot(3); await p.evaluate(() => { T.step(0.5); T.first(true); T.keys('KeyW'); T.step(1.3); }); await shot('reef'); await p.evaluate(() => { T.keys(); T.first(false); T.step(0.6); T.swim('over the reef'); }); await tell('the reef');
  // straight at coral and along it
  await p.evaluate(() => { const G = game, P = G.player, S = G.solids; T.first(true); const L = [...new Set([...S.grid.values()].flat())].filter((o) => /coral|slab|sponge/.test(o.s.name) && o.r > 0.8 && o.z > -400 && o.z < -60 && o.y < -3).sort((a, b) => b.r - a.r).slice(0, 60).filter((_, i) => i % 6 === 0);
    for (const o of L) { const a = o.x * 7.7, far = o.r + P.size + 1; T.name = 'at ' + o.s.name; T.put(o.x - Math.sin(a) * far, Math.min(-1.2, Math.max(o.y + o.r * 0.2, G.parts.eyes.bed(o.x - Math.sin(a) * far, o.z - Math.cos(a) * far) + P.size)), o.z - Math.cos(a) * far, a); S.free && S.free(P.pos, P.size * 0.5, 12); G.rig.snap(P); T.keys('KeyW'); T.step(2.2); T.step(0.6, () => T.look(0.05, 0.01)); T.step(0.6); } T.keys(); }); await tell('against coral');
  {
    const r = await p.evaluate(() => { const G = game, P = G.player, S = G.solids, E = G.parts.eyes, c = G.camera.position, O = []; T.first(true);
      for (const o of [...new Set([...S.grid.values()].flat())].filter((o) => /coral_brain|coral_maze|slab/.test(o.s.name) && o.r > 0.8 && o.r < 2.6 && o.z > -400 && o.z < -60 && o.y < -3).sort((a, b) => b.r - a.r).filter((_, i) => i % 9 === 0).slice(0, 6)) {
        const a = o.x * 7.7, far = o.r + P.size + 1.2, x = o.x - Math.sin(a) * far, z = o.z - Math.cos(a) * far, L = []; T.name = 'a picture of ' + o.s.name; T.put(x, Math.max(o.y + o.r * 0.15, E.bed(x, z) + P.size), z, a); T.step(0.4);
        const near = () => { const l = S.gather(L, c.x, c.y, c.z, 1.2); return l.length ? S.dist(l, c.x, c.y, c.z) : 9; }; P.aimYaw = Math.atan2(o.x - P.pos.x, o.z - P.pos.z); P.aimPitch = Math.atan2(o.y + o.r * 0.15 - c.y, far); T.keys('KeyW'); let t = 0; while (near() > 0.5 && t < 4) { T.step(1 / 30); t += 1 / 30; } T.keys(); if (near() > 0.55) continue;
        // (as it is drawn, against the same picture with nothing in it allowed to dissolve: they are one. And how much was gauze when it dissolved as for the lens behind her)
        const u = E.arms[0].material.userData.uniforms.uEyes, is = u.value, now = T.pic(); u.value = 1.2; const whole = T.pic(); u.value = 0; const gauze = T.pic(); u.value = is;
        O.push([o.s.name, +near().toFixed(2), is, T.apart(now, whole), T.apart(gauze, whole)]); } return O; });
    check('coral and rock at arm\'s length are whole', r.length > 2 && r.filter((o) => o[4] > 0.1).length > 1 && r.every((o) => o[2] === 1 && o[3] < 0.01), JSON.stringify(r)); await shot('coral');
  }
  await p.evaluate(() => { const G = game, P = G.player; T.name = 'a ghost net'; T.put(0, -5, -150, Math.PI); P.entangled = { ghost: true }; T.keys('KeyW'); T.step(2.5, (t) => { P.entangled = { ghost: true }; void t; }); P.entangled = null; T.step(1); }); await tell('held by a net');
  // a shark has her: outside, all of her there until the bubbles take her, and in her eyes again when she goes on
  const r = await p.evaluate(() => { const G = game, P = G.player, V = T.V; T.name = 'a shark'; T.put(0, -5, -150, Math.PI); T.first(true); T.keys('KeyW'); T.step(1); T.keys(); G.caughtTimes = 99; const on = G.caught({ who: P, how: 'shark', sure: true, pos: new V(0, -5, -150) }); T.step(3.4); const out = [G.caught.on, G.parts.eyes.k]; G.caught.choose('go'); T.step(5); return [on, ...out, G.caught.on, P.alive, G.parts.eyes.k]; });
  check('a shark: out of her eyes, and back into them', r[0] && r[1] && r[2] === 0 && !r[3] && r[4] && r[5] === 1, JSON.stringify(r)); await tell('a shark has her');
}
if (only.includes(4)) { await boot(4); await p.evaluate(() => { T.step(0.5); T.first(true); T.keys('KeyW'); T.step(1.3); }); await shot('gathering'); await p.evaluate(() => { T.keys(); T.first(false); T.step(0.6); T.swim('at the gathering'); }); await tell('the gathering'); }
if (only.includes(5)) { await boot(5); await p.evaluate(() => { T.step(0.5); T.swim('with her mate'); }); await tell('looking for a mate'); }
if (only.includes(6)) {
  await boot(6); await p.evaluate(() => { T.step(0.5); T.first(true); T.keys('KeyW'); T.step(1.3); }); await shot('home'); await p.evaluate(() => { T.keys(); T.first(false); T.step(0.6); T.swim('on the way home'); }); await tell('the way home');
  await p.evaluate(() => { const P = game.player; T.name = 'in a standing net'; T.first(true); T.put(20, -5, -540, 0); T.hurt = true; T.keys('KeyW'); T.step(3); T.held = !!P.entangled; T.hurt = false; }); await shot('net');
  check('the net holds her', await p.evaluate(() => T.held));
  { const r = await p.evaluate(() => { const m = game.parts.tangle.nets[0].mesh; return [m.visible, T.share(m), T.share(m, 0.32, 0.68, 0.3, 0.7)]; }); check('and hangs round the edge of what she sees, not before her eyes', r[0] && r[1] > 0.02 && r[1] < 0.45 && r[2] < 0.12, JSON.stringify(r)); } await p.evaluate(() => { T.step(2); game.player.entangled = null; T.keys(); T.step(1); }); await tell('in the net');
}
if (only.includes(7)) { await boot(7); await p.evaluate(() => { T.step(0.6); T.name = 'V on'; T.v(); T.step(1); T.name = 'coming ashore'; T.keys('KeyW'); T.step(6); T.step(1, () => T.look(0.02, 0.01)); T.v(); T.step(0.5); T.v(); T.step(2); T.keys(); }); await tell('the night of the nest'); await shot('nest'); }
if (only.includes(8)) {
  await boot(8); await p.evaluate(() => { T.step(0.5); T.first(true); T.keys('KeyW'); T.step(1.3); }); await shot('today'); await p.evaluate(() => { T.keys(); T.first(false); T.step(0.6); T.swim('today'); }); await tell('today');
  // the camera in her hands (P), from inside her head and out of it
  const r = await p.evaluate(() => { const G = game, P = G.player, M = P.model, E = G.parts.eyes; T.first(true); T.step(0.8); G.paused = false; G.photo.toggle(); if (!G.photo.on) return { near: [1], far: [], back: [] }; G.photo.update(1 / 60); const near = [M.shell.visible, E.arms[0].visible]; G.photo.pos.add(new T.V(0, 1.5, 4)); for (let i = 0; i < 90; i++) G.photo.update(1 / 60); const far = [M.shell.visible, M.headPivot.visible, E.arms[0].visible, M.seen ?? 1, G.camera.position.distanceTo(P.pos)]; G.photo.exit(); T.was = null; T.step(0.6); const back = [E.k, M.shell.visible]; T.first(false); T.step(0.6); return { near, far, back }; });
  check('the camera in her hands sees her when it is out of her head', !r.near[0] && r.far[0] && r.far[1] && !r.far[2] && r.far[3] > 0.99 && r.back[0] === 1 && !r.back[1], JSON.stringify(r)); await tell('and afterwards');
  // the small games, with V on: some are played through her eyes, the others have the view from behind and give it back
  for (const id of ['race', 'bottle', 'teeth', 'breach', 'hide', 'keepaway']) {
    const r = await p.evaluate(async (id) => {
      const G = game, E = G.parts.eyes, L = G.play; T.was = null; T.cut = true; T.first(true); T.step(0.5); await L.go({ id, n: L.n + 1, seed: 7 }); if (!L.on) return { on: false };
      const o = { on: true, eyes: 0, back: 0, film: 0 }, count = () => { if (G.rig.override) o.film++; else if (E.k >= 1) o.eyes++; else if (E.k <= 0) o.back++; }; T.name = id; T.was = null; T.cut = true; T.step(6, count); T.keys('KeyW'); T.step(2.5, count); T.step(1.2, (t) => { T.look(0.05 * Math.sin(t * 8), 0.02 * Math.cos(t * 6)); count(); }); G.input.pressed.add('KeyX'); T.step(1.5, count);
      for (let k = 0; k < 4; k++) { T.v(); T.step(0.15 + 0.1 * k); } T.first(true); T.step(1); T.keys(); L.quit(); T.was = null; T.cut = true; T.step(2); o.after = E.k; return o; }, id);
    const eyes = !['breach', 'hide', 'keepaway'].includes(id); check(`${id}: ${eyes ? 'played through her eyes' : 'seen from behind, and in her eyes afterwards'}`, r.on && (eyes ? r.eyes > 200 : r.back > 200 && r.eyes < 2) && r.after === 1, JSON.stringify(r)); await tell(`   ${id}`);
  }
}
check('no errors', !errs.length, [...new Set(errs)].slice(0, 4).join(' | '));
console.log(failed ? `${failed} failed` : 'all good'); await b.close(); process.exit(failed ? 1 : 0);
