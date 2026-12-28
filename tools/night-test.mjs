// The night and the net: the sea shines only when it is dark, blue and not white, where somebody moves in it; stars, Milky Way and falling
// stars come with the dark, the same star in both windows; the net closes round her, tears as she pulls, and lets go.
//   node tools/turn.mjs node tools/night-test.mjs --base http://localhost:4173 --q low
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const A = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, arr) => (v.startsWith('--') ? [...a, [v.slice(2), arr[i + 1]]] : a), [])), base = A.base || 'http://localhost:4173', q = A.q || 'low';
let bad = 0; const ok = (c, s) => { console.log(c ? 'ok  ' : 'NOT ', s); if (!c) bad++; }, errs = [];
// the strands of the net, from knot to knot, as the shader cuts them: however far it is torn, what is left hangs together and no loose crosses drift
// about. (Its own few lines of arithmetic, and a look that the shader still has the same numbers)
{
  const fr = (x) => x - Math.floor(x), h2 = (x, y) => { let a = fr(x * 0.1031), b = fr(y * 0.1031), c = fr(x * 0.1031); const d = a * (b + 33.33) + b * (c + 33.33) + c * (a + 33.33); return fr((a + d + b + d) * (c + d)); };
  const whole = (x, y, tear) => { const g = x + y, h = x - y, c = h2(x * 2 + 7, y * 2 + 7); return Math.sin(g * 0.43 + 1.4 * Math.sin(h * 0.6)) * Math.sin(g * 0.19 + h * 0.47 + 2.1) + 0.12 * c <= 0.96 && tear * 1.08 <= Math.hypot((g / 46 - 0.5) * 3.4, (h / 26 - 0.36) * 1.9) + 0.09 * c + 0.02; };
  const src = fs.readFileSync(new URL('../src/creatures/ghostNet.js', import.meta.url), 'utf8'); ok(['0.12 * c', '0.09 * c', 'uTear * 1.08', 'step(old, 0.96)', 'rip + 0.02'].every((t) => src.includes(t)), 'the shader cuts the strands by these numbers');
  const loose = [0, 0.3, 0.5, 0.7, 0.9, 1].map((tear) => { const S = new Map(), add = (a, b) => { (S.get(a) || S.set(a, []).get(a)).push(b); (S.get(b) || S.set(b, []).get(b)).push(a); }; for (let i = -30; i < 60; i++) for (let j = -30; j < 60; j++) for (const [dx, dy] of [[1, 0], [0, 1]]) { const x = i + 0.5 + dx / 2, y = j + 0.5 + dy / 2; if (x + y >= 0 && x + y <= 46 && x - y >= 0 && x - y <= 26 && whole(x, y, tear)) add(i * 1000 + j, (i + dx) * 1000 + j + dy); }
    const seen = new Set(), size = []; for (const k of S.keys()) if (!seen.has(k)) { const q = [k]; let c = 0; seen.add(k); while (q.length) { c++; for (const n of S.get(q.pop())) if (!seen.has(n)) { seen.add(n); q.push(n); } } size.push(c); } size.sort((a, b) => b - a); return size.slice(1).reduce((a, v) => a + v, 0) / S.size; });
  ok(Math.max(...loose) < 0.015, `what is left of the net hangs together (loose at the most ${(Math.max(...loose) * 100).toFixed(1)}%)`);
}
const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', protocolTimeout: 600000, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--window-size=960,540', '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'], defaultViewport: { width: 960, height: 540, deviceScaleFactor: 1 } });
const open = async (ch, begin) => {
  const p = await b.newPage(); p.on('pageerror', (e) => errs.push(String(e).slice(0, 200))); p.on('console', (m) => { if (m.type() === 'error' && !/404/.test(m.text())) errs.push(m.text().slice(0, 300)); });
  await p.goto(`${base}/?ch=${ch}&nolock&mute&fresh&check&q=${q}&begin=${begin}`, { waitUntil: 'load' });
  await p.waitForFunction(() => window.game && game.state === 'play' && game.chapter && !game.frozen && game.warmed, { timeout: 240000, polling: 100 });
  await p.evaluate(async () => { const G = game; for (let i = 0; i < 200 && !(G.chapter.ready ?? true); i++) await new Promise((r) => setTimeout(r, 50)); G.trying = true; if (G.passage && G.passage.on) G.passage.stop(); if (G.parts.traffic) G.parts.traffic.set('off');
    window.go = (t) => { for (let i = 0; i < t * 60; i++) { G.player.invuln = 9; G.player.breath = 1; G.step(1 / 60); } };
    // the sun this many degrees high (the clock of the sky is moved until it is)
    window.sun = (el) => { const C = G.skyClock, at = (ms) => { C.ms = ms; C.refresh && C.refresh(); G.step(1 / 60); return Math.asin(G.skyfx.sunW.y) * 57.2958; }; let a = C.ms, best = [1e9, a]; for (let k = -48; k <= 48; k++) { const d = Math.abs(at(a + k * 9e5) - el); if (d < best[0]) best = [d, a + k * 9e5]; } let s = 4.5e5; for (let i = 0; i < 9; i++, s /= 2) for (const e of [-1, 1]) { const d = Math.abs(at(best[1] + e * s) - el); if (d < best[0]) best = [d, best[1] + e * s]; } C.hold = true; const r = at(best[1]); return r; }; });
  return p;
};
{
  const p = await open(2, 'night');
  const r = await p.evaluate(() => {
    const G = game, P = G.player, V = P.pos.clone().constructor, U = G.water.uniforms, out = {};
    P.placeAt(new V(2, -0.15, -9), Math.PI, 'swim'); G.rig.snap(P);
    for (const [k, el] of [['day', 10], ['dusk', -4.5], ['night', -9]]) { const at = sun(el); G.input.keys.add('KeyW'); go(4); G.input.keys.delete('KeyW'); out[k] = { at: +at.toFixed(1), bio: U.uBio.value, stir: U.uStir.value.image.data.reduce((a, v) => a + (v > 25), 0), stars: G.skyfx.stars.visible, way: G.skyfx.way.visible }; }
    // the picture itself, with it and without, from the same moment
    const px = () => { G.post.render(1 / 60); const s = G.renderer.domElement, c = document.createElement('canvas'); c.width = 480; c.height = 270; const x = c.getContext('2d'); x.drawImage(s, 0, 0, 480, 270); return x.getImageData(0, 0, 480, 270).data; };
    const on = px(), k = U.uBio.value; U.uBio.value = 0; const off = px(); U.uBio.value = k; let most = [0, 0, 0, 0], n = 0, white = 0;
    for (let i = 0; i < on.length; i += 4) { const d = on[i + 2] - off[i + 2]; if (d > 12) { n++; if (on[i] > 225 && on[i + 1] > 225) white++; } if (d > most[3]) most = [on[i], on[i + 1], on[i + 2], d]; }
    out.px = { n, most, white: n ? white / n : 0 }; return out;
  });
  console.log('    ', JSON.stringify(r));
  ok(r.day.bio === 0 && r.day.stir === 0, 'by day nothing shines, and nothing is remembered'); ok(!r.day.stars && !r.day.way, 'by day no stars');
  ok(r.dusk.bio > 0.01 && r.dusk.bio < r.night.bio, `at dusk it begins (${r.dusk.bio.toFixed(3)}), by night it is all there (${r.night.bio.toFixed(3)})`); ok(r.night.stars && r.night.way, 'by night stars and the Milky Way');
  ok(r.night.stir > 30, `she leaves light in the water behind her (${r.night.stir} spots)`); ok(r.px.n > 40 && r.px.most[2] > r.px.most[0] * 1.3, `where it shines it is blue: ${r.px.most}`); ok(r.px.white < 0.05, `and not white (${(r.px.white * 100).toFixed(0)}% of it)`);
  // sisters all round her, five to seven meters off, at the rim of what the water remembers: nothing may stand in its last row, the shader would draw it on to the horizon
  const e = await p.evaluate(() => { const G = game, P = G.player, V = P.pos.clone().constructor, d = G.water.uniforms.uStir.value.image.data, N = 128, A = G.crowd.agents.filter((a) => a.active).slice(0, 8); let rim = 0, lit = 0; P.placeAt(new V(2, -0.15, -24), -Math.PI / 2, 'swim'); G.rig.snap(P); G.input.keys.add('KeyW');
    for (let i = 0; i < 240; i++) { P.invuln = 9; P.breath = 1; P.aimYaw = -Math.PI / 2; P.pos.z = -24; const s = Math.sign(P.vel.x) || 1; A.forEach((a, k) => { a.pos.set(P.pos.x - s * (5 + 0.25 * k), 0, -28 + k); }); G.step(1 / 60); for (let j = 0; j < N; j++) for (const q of [j * N, j * N + N - 1, j, (N - 1) * N + j]) rim = Math.max(rim, d[q]); lit = Math.max(lit, d.reduce((a, v) => a + (v > 20), 0)); } G.input.keys.delete('KeyW'); return { rim, lit, n: A.length }; });
  ok(e.n >= 5 && e.lit > 100 && e.rim === 0, `${e.n} sisters at the rim of it (${e.lit} spots alight): no light in its last row (${e.rim})`);
  // breakers roll over her: they light up in threads and runs and are no lamp, and she is seen in them as well as without the light
  const v = await p.evaluate(() => { const G = game, P = G.player, V = P.pos.clone().constructor, U = G.water.uniforms, out = []; P.placeAt(new V(2, -0.12, -9), Math.PI, 'swim'); G.rig.snap(P); G.input.keys.add('KeyW');
    const c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true }), px = (w, h, q) => { const k = U.uBio.value, r = []; for (const on of [k, 0]) { U.uBio.value = on; G.post.render(1 / 60); const s = G.renderer.domElement; c.width = w; c.height = h; x.drawImage(s, q[0] * s.width, q[1] * s.height, q[2] * s.width, q[3] * s.height, 0, 0, w, h); r.push(x.getImageData(0, 0, w, h).data); } U.uBio.value = k; return r; };
    for (let i = 0; i < 70; i++) { for (let k = 0; k < 12; k++) { P.invuln = 9; P.breath = 1; P.aimYaw = Math.PI; P.pos.z = Math.max(-13.5, Math.min(-7, P.pos.z)); G.step(1 / 60); } if (G.chapterIndex !== 2) break; if (i < 5) continue;
      const [a, o] = px(160, 90, [0, 0, 1, 1]); let n = 0; for (let q = 2; q < a.length; q += 4) if (a[q] - o[q] > 45) n++;
      const s = P.pos.clone().project(G.camera), r = P.size * 0.42 / P.pos.distanceTo(G.camera.position) / Math.tan(G.camera.fov * Math.PI / 360) * 0.5, [d, e] = px(48, 48, [s.x / 2 + 0.5 - r * 9 / 16, 0.5 - s.y / 2 - r * 0.8, r * 18 / 16, r * 1.6]), L = (t) => { const g = []; for (let q = 0; q < t.length; q += 4) g.push(0.3 * t[q] + 0.6 * t[q + 1] + 0.1 * t[q + 2]); const m = g.reduce((u, w) => u + w, 0) / g.length; return g.map((u) => u - m); }, A = L(d), B = L(e), dot = (u, w) => u.reduce((t, g, q) => t + g * w[q], 0); out.push([n / 14400, dot(A, B) / dot(B, B)]); }
    G.input.keys.delete('KeyW'); return out; });
  const most = Math.max(...v.map((q) => q[0])), shell = v.map((q) => q[1]).sort((a, c) => a - c); ok(v.length > 40 && most < 0.33, `a breaker over her turns ${(most * 100).toFixed(0)}% of the picture blue at the most`); ok(shell[Math.floor(shell.length * 0.05)] > 0.7, `and her shell keeps its form in it (${shell[Math.floor(shell.length * 0.05)].toFixed(2)} of what it has without the light)`);
  const f = await p.evaluate(() => { const F = game.parts.falls, a = [1, 2, 3, 40, 900].map((i) => { const s = F.one(i, 0); return [s.m, s.len, ...s.mid.toArray(), ...s.way.toArray()].map((x) => +x.toFixed(6)); }); let seen = 0, last = false; for (let i = 0; i < 90 * 20; i++) { game.step(1 / 20); const v = F.mesh.visible; if (v && !last) seen++; last = v; } return { a, seen, up: a.every((s) => s[3] > 0.1) }; });
  ok(f.seen >= 2 && f.seen <= 8, `${f.seen} stars fall in a minute and a half`); ok(f.up, 'all of them over the horizon');
  const p2 = await open(2, 'night'); const g = await p2.evaluate(() => [1, 2, 3, 40, 900].map((i) => { const s = game.parts.falls.one(i, 0); return [s.m, s.len, ...s.mid.toArray(), ...s.way.toArray()].map((x) => +x.toFixed(6)); }));
  ok(JSON.stringify(g) === JSON.stringify(f.a), 'the other window has the same stars'); await p.close(); await p2.close();
}
{
  const p = await open(3, 'moon');
  const r = await p.evaluate(() => {
    const G = game, P = G.player, C = G.chapter, V = P.pos.clone().constructor, N = G.ghostNet, U = N.mat.uniforms, gh = C.ghost, out = {}, near = () => N.mesh.position.distanceTo(P.pos) / P.size;
    P.growth = 0.35; P.placeAt(new V(14, -4.5, -130), Math.PI, 'swim'); G.rig.snap(P); go(1);
    N.clear(); N.mesh.visible = true; gh.pos = P.pos.clone(); gh.pos.z -= 9; gh.size = P.size * 2.4; gh.state = 'drift'; gh.t = 0; go(0.2); out.loose = U.uWrap.value;
    for (let i = 0; i < 900 && gh.state === 'drift'; i++) go(1 / 60); out.state = gh.state; go(1.2); out.tight = U.uWrap.value; out.near = near(); out.size = N.mesh.scale.x / P.model.group.scale.z;
    const tear = [], pull = (n) => { for (let i = 0; i < n; i++) { G.input.pressed.add('Space'); G.step(1 / 60); go(0.1); } go(0.4); tear.push(+U.uTear.value.toFixed(2)); }; pull(3); pull(4); pull(3); out.tear = tear; out.after = gh.state; out.free = !P.entangled; // she swims on, and it is not in the lens's way
    { const L = G.camera, e = L.matrixWorld.elements; let close = 9, hid = 1; G.input.keys.add('KeyW'); for (let i = 0; i < 30; i++) { go(0.1); const d = N.mesh.position.distanceTo(L.position); if (d < close) { close = d; hid = U.uNear.value; } } G.input.keys.delete('KeyW'); out.lens = [+close.toFixed(2), hid, U.uTear.value]; } out.off = near(); out.a = U.uA.value; go(6); out.gone = !N.mesh.visible;
    // in one of the standing nets a piece of it goes round her, and round her friend in the other window's place
    const T = G.parts.tangle; P.entangled = { x: 0 }; T.tear = 0; go(1); out.piece = T.nets[0].mesh.visible && T.nets[0].wrap === 1; P.entangled = null; T.tear = 1; go(1.5); // caught once more while the last one is still sinking: a new piece, whole and at her
    P.entangled = { x: 0 }; T.tear = 0; const n0 = T.nets[0]; G.step(1 / 60); out.again = [n0.mat.uniforms.uTear.value, n0.wrap, n0.mesh.position.distanceTo(P.pos) / P.size].map((v) => +v.toFixed(2)); go(1); P.entangled = null; go(6); out.pieceGone = !T.nets[0].mesh.visible;
    // caught again, and let go by the menu, and then lost in it: the words go, and an empty net does not keep her shape
    const hold = () => { P.placeAt(new V(14, -4.5, -130), Math.PI, 'swim'); P.entangled = { ghost: true }; N.clear(); N.mesh.visible = true; N.mesh.position.copy(P.pos); gh.pos = P.pos.clone(); gh.size = P.size; gh.state = 'caught'; gh.taps = 4; go(1.2); return G.ui.promptText; };
    out.asked = hold(); G.unstick(); G.step(1 / 60); out.stuck = [G.ui.promptText || '', !!P.entangled, gh.state]; out.asked2 = hold(); P.alive = false; G.dying = true; for (let i = 0; i < 90; i++) G.step(1 / 60); out.lost = [G.ui.promptText || '', !!P.entangled, gh.state, +N.wrap.toFixed(2), +U.uTear.value.toFixed(2)]; P.alive = true; G.dying = false; go(1);
    return out;
  });
  console.log('    ', JSON.stringify(r));
  ok(r.loose === 0 && r.state === 'caught' && r.tight === 1, 'it drifts at her loose, and closes round her'); ok(r.near < 0.35 && Math.abs(r.size - 1) < 0.1, `it lies on her, not round her like a cage (${r.near.toFixed(2)} of her length off, ${r.size.toFixed(2)} of her size)`);
  ok(r.tear[0] < r.tear[1] && r.tear[1] < 1.01 && r.tear[1] > 0.4, `it tears as she pulls: ${r.tear.join(' ')}`); ok(r.after === 'leaving' && r.free && r.off > 1 && r.a < 0.9 && r.gone, 'ten pulls and she is out, and it floats away with the hole in it'); ok(r.piece && r.pieceGone, 'a torn piece in the nets on the way home, and it goes again');
  ok(r.lens[0] > 1.1 || r.lens[1] === 1, `it never hangs in the lens (${r.lens[0]} m off at the nearest, and there it is clear)`); ok(r.again[0] < 0.1 && r.again[1] < 0.1 && r.again[2] < 0.5, `caught again at once it is a new piece, whole (${r.again})`);
  ok(/Space/.test(r.asked) && !r.stuck[0] && !r.stuck[1], `let go by the menu, nobody is asked to tap any more (${JSON.stringify(r.stuck)})`); ok(/Space/.test(r.asked2) && !r.lost[0] && !r.lost[1] && r.lost[2] === 'leaving' && r.lost[3] < 1 && r.lost[4] > 0.3, `lost in it, it sinks away empty (${JSON.stringify(r.lost)})`);
  await p.close();
}
ok(!errs.length, `no errors ${[...new Set(errs)].slice(0, 3).join(' | ')}`);
await b.close(); console.log(bad ? `${bad} NOT AS IT SHOULD BE` : 'ALL PASS'); process.exit(bad ? 1 : 0);
