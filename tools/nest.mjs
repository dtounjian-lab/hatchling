// The climb out of the nest, checked on every frame: she holds W while the mouse sweeps everywhere, in each view and at
// several window shapes. After each frame the chamber alone is drawn small in white on black from the same lens; every black
// pixel is a place where something other than sand shows, and it must lie inside the hole in the roof.
//   node tools/nest.mjs [--base url] [--shots .shots/nest]
import { launch, args } from './pace.mjs';
import fs from 'node:fs';
const base = args.base || 'http://localhost:4173', out = args.shots; if (out) fs.mkdirSync(out, { recursive: true });
const b = await launch(); let bad = 0;
for (const [w, h] of [[1728, 1000], [2400, 800], [700, 1000], [430, 900]]) for (const view of ['first', 'third']) {
  const p = await b.newPage(), errs = []; await p.setViewport({ width: w, height: h, deviceScaleFactor: 1 }); p.on('pageerror', (e) => errs.push(String(e).slice(0, 200)));
  await p.goto(`${base}/?ch=0&nolock&mute&fresh`); await p.waitForFunction(() => window.game && game.chapter && !game.frozen, { timeout: 90000 });
  await p.waitForFunction(() => game.chapter.stage === 'pip', { timeout: 20000 });
  for (let i = 0; i < 7; i++) { await p.keyboard.press('Space', { delay: 30 }); await new Promise((r) => setTimeout(r, 90)); }
  await p.keyboard.down('Space'); await p.waitForFunction(() => game.chapter.stage === 'chamber', { timeout: 9000 }); await p.keyboard.up('Space');
  await p.evaluate((view) => {
    const G = game, N = G.nestInterior, R = G.renderer, THREE_V = G.camera.position.constructor; G.rig.view = view;
    const M = N.caveMat.constructor, RT = R.getRenderTarget; void RT;
    const flat = new M({ vertexShader: 'void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'void main(){ gl_FragColor = vec4(1.0); }', side: 2 });
    const t = G.post.scenePass.opaque.clone ? G.post.scenePass.opaque.clone() : null; const tw = 120, th = Math.max(20, Math.round(120 * innerHeight / innerWidth)); t.setSize(tw, th);
    const half = new Uint16Array(tw * th * 4), S = (window.__nest = { frames: 0, bad: 0, badFrames: 0, sky: [], minD: 9, worst: null, ks: [] }), v = new THREE_V(), scene = N.cave.parent;
    const o = G.renderFrame.bind(G);
    G.renderFrame = (dt) => {
      o(dt); if (G.chapterIndex !== 0 || (G.chapter.stage !== 'chamber' && G.chapter.stage !== 'breach')) return;
      const keep = N.cave.material, vis = N.egg.visible; N.lid.visible = false; N.cave.material = flat; N.egg.visible = false; const prev = R.getRenderTarget(), ac = R.autoClear; R.autoClear = true; const cc = new (G.scene.fog.color.constructor)(); R.getClearColor(cc); const ca = R.getClearAlpha(); R.setClearColor(0, 0); R.setRenderTarget(t); R.clear(); R.render(scene, G.camera); R.readRenderTargetPixels(t, 0, 0, tw, th, half); R.setRenderTarget(prev); R.setClearColor(cc, ca); R.autoClear = ac; N.cave.material = keep; N.lid.visible = true; N.egg.visible = vis;
      const c = G.camera, F = N.floor, top = F.y + 2.06, r = N.holeR * 1.32 * 1.62 + 0.03; let sky = 0, nbad = 0;
      for (let y = 0; y < th; y++) for (let x = 0; x < tw; x++) { if (half[(y * tw + x) * 4] > 100) continue; sky++; v.set(((x + 0.5) / tw) * 2 - 1, ((y + 0.5) / th) * 2 - 1, 0.5).unproject(c).sub(c.position); if (v.y <= 0) { nbad++; continue; } const s = Math.max(0, (top - c.position.y) / v.y), px = c.position.x + v.x * s - F.x, pz = c.position.z + v.z * s - F.z; if (Math.hypot(px, pz) > r) nbad++; }
      S.frames++; S.bad += nbad; if (nbad) { S.badFrames++; if (!S.worst || nbad > S.worst.n) S.worst = { n: nbad, k: +G.chapter.prog.toFixed(2), hole: +N.holeR.toFixed(3), cam: [c.position.x - F.x, c.position.y - F.y, c.position.z - F.z].map((q) => +q.toFixed(3)), aim: [G.player.aimYaw, G.player.aimPitch] }; } S.sky.push(sky / (tw * th)); S.ks.push(G.chapter.prog);
    };
    let i = 0; const f = () => { if (G.chapterIndex !== 0) return; i++; G.player.aimYaw = Math.PI + i * 0.083; G.player.aimPitch = 1.35 * Math.sin(i * 0.031); requestAnimationFrame(f); }; f();
  }, view);
  await p.keyboard.down('KeyW');
  let n = 0; while (await p.evaluate(() => game.chapterIndex === 0)) { if (out) await p.screenshot({ path: `${out}/${w}x${h}-${view}-${String(n++).padStart(2, '0')}.jpg`, type: 'jpeg', quality: 70 }); await new Promise((r) => setTimeout(r, 350)); }
  const s = await p.evaluate(() => { const S = __nest, at = (a, c) => { const q = S.sky.filter((_, i) => S.ks[i] >= a && S.ks[i] < c); return q.length ? Math.round(100 * Math.max(...q)) : 0; }; return { frames: S.frames, badFrames: S.badFrames, bad: S.bad, worst: S.worst, skyMax: `k<.2 ${at(0, 0.2)}%  <.5 ${at(0.2, 0.5)}%  <.8 ${at(0.5, 0.8)}%  <=1 ${at(0.8, 1.1)}%` }; });
  bad += s.badFrames; console.log(`${w}x${h} ${view}: ${s.frames} frames, ${s.badFrames} with something showing outside the hole; most open sky ${s.skyMax} ${s.worst ? JSON.stringify(s.worst) : ''} errors ${errs.length} ${errs[0] || ''}`);
  await p.close();
}
console.log(bad ? 'LEAKS' : 'CLOSED ON EVERY FRAME'); await b.close(); process.exit(bad ? 1 : 0);
