// The egg, from the first tap to the open air, and what she sees of herself. Real keys, stepped frame by frame.
//   node tools/turn.mjs node tools/egg-test.mjs --base http://localhost:5184 [--q low,high] [--shots dir] [--species all]
// Every tap and every bit of the push must change the picture; the lens stays inside the shell until the way is open; looking down she sees
// a body and not two loose flippers, in the egg and in the chamber, and on the sand the front of her shell; no shader is built on the way.
import fs from 'node:fs';
import { launch, args } from './pace.mjs';
const base = args.base || 'http://localhost:4173', out = args.shots; if (out) fs.mkdirSync(out, { recursive: true });
let bad = 0; const ok = (is, what) => { if (!is) bad++; console.log(`${is ? 'ok  ' : 'NOT '} ${what}`); };
const kinds = args.species ? ['loggerhead', 'green', 'leatherback', 'hawksbill', 'kemps'] : ['loggerhead'];
for (const q of (args.q || 'low,high').split(',')) for (const kind of kinds) {
  const b = await launch(), p = await b.newPage(); await p.setViewport({ width: +(args.w || 1000), height: +(args.h || 562) }); const errs = [];
  p.on('pageerror', (e) => errs.push(String(e.stack || e).slice(0, 300))); p.on('console', (m) => { if (m.type() === 'error' && !/404/.test(m.text())) errs.push(m.text().slice(0, 300)); });
  await p.goto(`${base}/?ch=0&nolock&mute&fresh&q=${q}&check&sp=${kind}`, { waitUntil: 'load' });
  await p.waitForFunction(() => window.game && game.state === 'play' && game.chapter && game.chapter.stage && !game.frozen, { timeout: 240000 });
  const sp = await p.evaluate(() => {
    const G = game, R = G.renderer, dt = 1 / 60;
    G.loop = () => {}; G.ui.fade(0, 0); // (from here on nothing moves but by hand)
    const cv = Object.assign(document.createElement('canvas'), { width: 160, height: 90 }), cx = cv.getContext('2d', { willReadFrequently: true });
    window.tick = (n = 1) => { for (let i = 0; i < n; i++) { G.update(dt); G.input.endFrame(); } G.renderFrame(dt); cx.drawImage(R.domElement, 0, 0, 160, 90); return cx.getImageData(0, 0, 160, 90).data; };
    window.differ = (a, b) => { let n = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 24) n++; return (400 * n) / a.length; };
    // how much of the picture is she herself: her body alone, drawn small in white on black
    window.mine = () => {
      const V = G.parts.traffic.eyes.group, E = !V.visible && G.player.mode === 'land' && G.rig.view === 'first' ? G.player.model.group : V, N = G.nestInterior, M = N.caveMat.constructor, tw = 120, th = 68; if (!E.visible) return 0; const flat = (window.__flat ||= new M({ vertexShader: 'void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'void main(){ gl_FragColor = vec4(1.0); }', side: 2 }));
      const t = (window.__t ||= G.post.scenePass.opaque.clone()); t.setSize(tw, th); const half = new Uint16Array(tw * th * 4), S = new G.scene.constructor(), home = E.parent, keep = [];
      E.traverse((o) => { if (o.isMesh) { keep.push([o, o.material]); o.material = flat; } }); const mw = E.matrixWorld.clone(); S.add(E); S.matrixWorldAutoUpdate = false; E.matrixWorld.copy(mw);
      const prev = R.getRenderTarget(), ac = R.autoClear, ca = R.getClearAlpha(), cc = G.scene.fog.color.clone(); R.getClearColor(cc); R.autoClear = true; R.setClearColor(0, 0); R.setRenderTarget(t); R.clear(); R.render(S, G.camera); R.readRenderTargetPixels(t, 0, 0, tw, th, half); R.setRenderTarget(prev); R.setClearColor(cc, ca); R.autoClear = ac;
      home.add(E); for (const [o, m] of keep) o.material = m; let n = 0; for (let i = 0; i < half.length; i += 4) if (half[i] > 100) n++; return (100 * n) / (tw * th);
    };
    window.eggAt = () => { const N = G.nestInterior, e = N.egg, c = G.camera.position; return Math.hypot(c.x - e.position.x, (c.y - e.position.y) / 1.06, c.z - e.position.z) / e.scale.x; };
    window.aim = (pitch, n = 30) => { const P = G.player; for (let i = 0; i < n; i++) { if (G.chapter.lookY !== undefined && G.inEgg) { G.chapter.lookY = pitch - 0.62; G.chapter.idle = 0; } else P.aimPitch = pitch; G.update(dt); G.input.endFrame(); } };
    tick(1); mine(); return { sp: G.species.id, programs: R.info.programs.length };
  });
  console.log(`---- ${q} ${sp.sp}`); const snap = async (n) => { if (out) await p.screenshot({ path: `${out}/${q[0]}-${kind.slice(0, 2)}-${n}.jpg`, type: 'jpeg', quality: 84 }); };
  await p.evaluate(() => { tick(40); }); await snap('00-wakes');
  await p.evaluate(async () => { let n = 0; while (game.chapter.stage !== 'pip' && n++ < 60) { tick(10); await new Promise((r) => setTimeout(r, 0)); } window.last = tick(120); }); // (the chapter's own waits need the page to breathe) await snap('01-looks-up');
  const seen = [];
  for (let i = 1; i <= 6; i++) {
    await p.keyboard.press('Space'); await p.evaluate(() => tick(4)); await snap(`1${i}-strikes`);
    const d = await p.evaluate(() => { game.chapter.idle = 9; const now = tick(44), d = differ(last, now); window.last = now; return { d, at: eggAt() }; }); await snap(`1${i}-tap`); seen.push(d);
  }
  ok(seen.every((s) => s.d > 2), `each tap changes the picture: ${seen.map((s) => s.d.toFixed(0) + '%').join(' ')}`);
  await p.evaluate(() => aim(-1.0, 60)); const e1 = await p.evaluate(() => { tick(1); return mine(); }); await snap('20-down-in-the-egg');
  await p.evaluate(() => { game.chapter.idle = 9; tick(110); window.last = tick(1); });
  await p.keyboard.down('Space'); const push = []; let inside = 0;
  for (const at of [0.1, 0.3, 0.5, 0.62, 0.7, 0.8, 0.9, 0.97]) {
    const s = await p.evaluate((at) => { let most = 0; while (game.chapter.stage === 'push' && game.chapter.push < at) { tick(1); if (game.chapter.push < 0.62) most = Math.max(most, eggAt()); } const now = tick(1), d = differ(last, now); window.last = now; return { d, most, at: eggAt(), lift: game.nestInterior.eggU.uLift.value.map((x) => +x.toFixed(2)) }; }, at);
    push.push(s); inside = Math.max(inside, s.most); await snap(`3${push.length}-push-${at}`);
  }
  ok(push.every((s) => s.d > 2), `and every bit of the push: ${push.map((s) => s.d.toFixed(0) + '%').join(' ')}`);
  ok(inside > 0 && inside <= 0.85, `the lens stays inside until it is open: at most ${inside.toFixed(2)} of the way to the wall`); ok(push[3].lift.every((x) => x > 0.85), `all five flaps are open by then: ${push[3].lift.join(' ')}`);
  await p.evaluate(() => { let n = 0; while (game.chapter.stage !== 'chamber' && n++ < 90) tick(1); tick(12); }); await p.keyboard.up('Space'); await snap('40-out');
  await p.keyboard.down('KeyW'); await p.evaluate(() => tick(70)); await snap('41-climbs'); await p.evaluate(() => aim(-1.0, 50)); const e2 = await p.evaluate(() => { tick(1); return mine(); }); await snap('42-down-in-the-chamber');
  await p.evaluate(() => { game.rig.view = 'third'; aim(0.1, 60); tick(1); }); await snap('43-from-behind'); await p.evaluate(() => { game.rig.view = 'first'; aim(1.0, 30); }); await p.keyboard.up('KeyW');
  // on the sand
  const n0 = await p.evaluate(() => { const G = game, o = G.renderer.info.programs.length; delete G.loop; requestAnimationFrame((t) => G.loop(t)); G.goto(1); return o; }); ok(n0 === sp.programs, `no shader was built in the nest (${sp.programs}, then ${n0})`);
  await p.waitForFunction(() => game.chapterIndex === 1 && !game.frozen, { timeout: 60000 }).catch(() => {});
  if (await p.evaluate(() => game.chapterIndex === 1)) {
    await p.evaluate(() => { const G = game; G.loop = () => {}; if (G.passage && G.passage.on) G.passage.stop(); G.ui.fade(0, 0); G.rig.view = 'first'; G.chapter.ready = true; G.chapter.intro = 0; G.rig.override = null; G.parts.traffic.set('off'); G.player.control = true; G.player.placeAt(G.player.pos.clone().set(6, 0, 34), Math.PI, 'land'); tick(60); });
    await p.keyboard.down('KeyW'); await p.evaluate(() => tick(50)); await snap('50-sand'); await p.evaluate(() => aim(-1.0, 45)); const e3 = await p.evaluate(() => { tick(1); return mine(); }); await snap('51-down-on-the-sand'); await p.evaluate(() => { tick(12); }); await snap('52-down-on-the-sand'); await p.evaluate(() => aim(-1.15, 45)); await p.evaluate(() => tick(1)); await snap('53-all-the-way-down'); await p.keyboard.up('KeyW');
    ok(e3 > 4 && e3 < 30, `looking down on the sand she sees the rim of herself, on ${e3.toFixed(0)}% of the picture`);
    ok(await p.evaluate(() => { game.rig.view = 'third'; tick(2); const M = game.player.model; return !game.parts.traffic.eyes.group.visible && M.ffR.visible && M.ffL.visible && M.shell.visible; }), 'from behind she is whole again, and only once'); await snap('54-from-behind');
  } else ok(false, 'she came out on the sand');
  ok(e1 > 30 && e1 < 80, `in the egg on ${e1.toFixed(0)}%`); ok(e2 > 18 && e2 < 60, `in the chamber on ${e2.toFixed(0)}%`);
  ok(!errs.length, `no errors ${errs.slice(0, 3).join(' | ')}`); await b.close();
}
console.log(bad ? `${bad} NOT AS IT SHOULD BE` : 'ALL WELL'); process.exit(bad ? 1 : 0);
