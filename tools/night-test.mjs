// The night and the net: the sea shines only when it is dark, blue and not white, where somebody moves in it; stars, Milky Way and falling
// stars come with the dark, the same star in both windows; the net closes round her, tears as she pulls, and lets go.
//   node tools/turn.mjs node tools/night-test.mjs --base http://localhost:4173 --q low
import puppeteer from 'puppeteer-core';
const A = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, arr) => (v.startsWith('--') ? [...a, [v.slice(2), arr[i + 1]]] : a), [])), base = A.base || 'http://localhost:4173', q = A.q || 'low';
let bad = 0; const ok = (c, s) => { console.log(c ? 'ok  ' : 'NOT ', s); if (!c) bad++; }, errs = [];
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
    const tear = [], pull = (n) => { for (let i = 0; i < n; i++) { G.input.pressed.add('Space'); G.step(1 / 60); go(0.1); } go(0.4); tear.push(+U.uTear.value.toFixed(2)); }; pull(3); pull(4); pull(3); out.tear = tear; out.after = gh.state; out.free = !P.entangled; go(3); out.off = near(); out.a = U.uA.value; go(6); out.gone = !N.mesh.visible;
    // in one of the standing nets a piece of it goes round her, and round her friend in the other window's place
    const T = G.parts.tangle; P.entangled = { x: 0 }; T.tear = 0; go(1); out.piece = T.nets[0].mesh.visible && T.nets[0].wrap === 1; P.entangled = null; go(6); out.pieceGone = !T.nets[0].mesh.visible;
    return out;
  });
  console.log('    ', JSON.stringify(r));
  ok(r.loose === 0 && r.state === 'caught' && r.tight === 1, 'it drifts at her loose, and closes round her'); ok(r.near < 0.35 && Math.abs(r.size - 1) < 0.1, `it lies on her, not round her like a cage (${r.near.toFixed(2)} of her length off, ${r.size.toFixed(2)} of her size)`);
  ok(r.tear[0] < r.tear[1] && r.tear[1] < 1.01 && r.tear[1] > 0.4, `it tears as she pulls: ${r.tear.join(' ')}`); ok(r.after === 'leaving' && r.free && r.off > 1 && r.a < 0.9 && r.gone, 'ten pulls and she is out, and it floats away with the hole in it'); ok(r.piece && r.pieceGone, 'a torn piece in the nets on the way home, and it goes again');
  await p.close();
}
ok(!errs.length, `no errors ${[...new Set(errs)].slice(0, 3).join(' | ')}`);
await b.close(); console.log(bad ? `${bad} NOT AS IT SHOULD BE` : 'ALL PASS'); process.exit(bad ? 1 : 0);
