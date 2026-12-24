// Real frame pacing, from the live frame loop: nothing is stepped by hand, nothing is synced with the GPU.
//   node tools/pace.mjs --base https://hatchling-next.my-labs.workers.dev --ch 1 --q auto --sec 45
// Opens the game at pixel ratio 2 in a 1728 x 1000 window, holds the keys a player would, and records every
// animation frame: the gap to the one before, and what the page did in it (shader links, texture and buffer
// uploads, tier and resolution changes, sky clock, exposure). Silent.
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
export const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, arr) => (v.startsWith('--') ? [...a, [v.slice(2), arr[i + 1] && !arr[i + 1].startsWith('--') ? arr[i + 1] : true]] : a), []));
const base = args.base || 'http://localhost:4173', sec = +(args.sec || 45), q = args.q || 'auto';
const W = +(args.w || 1728), Hh = +(args.h || 1000), dpr = +(args.dpr || 2);
const chapters = String(args.ch ?? '0,1,2,3,4,5,6,7').split(',');
const extra = args.extra || '';

// --cold: every shader is made one of a kind, so nothing comes out of the machine's shader cache: a first visit
export const COLD = () => {
  const P = WebGL2RenderingContext.prototype, o = P.shaderSource, ty = P.createShader, kinds = new WeakMap(), salt = 1e5 + Math.floor(Math.random() * 8e6);
  P.createShader = function (t) { const s = ty.call(this, t); kinds.set(s, t); return s; };
  P.shaderSource = function (s, src) { const frag = kinds.get(s) === this.FRAGMENT_SHADER; return o.call(this, s, src.replace(/void\s+main\s*\(\s*(void)?\s*\)\s*\{/, (m) => m + (frag ? `if (gl_FragCoord.x < -${salt}.0) discard;` : `if (gl_VertexID == -${salt}) { gl_Position = vec4(0.0); return; }`))); };
};
export const HOOK = () => {
  const C = (window.__gl = { link: 0, tex: 0, texBytes: 0, buf: 0, bufBytes: 0, sync: 0, mip: 0, names: [] });
  const P = WebGL2RenderingContext.prototype;
  const wrap = (k, f) => { const o = P[k]; P[k] = function (...a) { f(a, this); return o.apply(this, a); }; };
  const src = new WeakMap(), att = new WeakMap();
  wrap('shaderSource', (a) => { const m = /SHADER_NAME (\S+)/.exec(a[1]); src.set(a[0], (m ? m[1] : '?') + '#' + a[1].length + ' ' + (a[1].match(/uniform \w+ \w+/g) || []).slice(-3).join(',')); });
  wrap('attachShader', (a) => att.set(a[0], (att.get(a[0]) || '') + ' | ' + src.get(a[1])));
  wrap('linkProgram', (a) => { C.link++; if (window.game && game.warmed && !game.frozen) C.names.push(att.get(a[0])); });
  for (const k of ['texStorage2D', 'texStorage3D', 'texImage2D', 'texImage3D']) wrap(k, (a) => { C.tex++; });
  for (const k of ['texSubImage2D', 'texSubImage3D', 'compressedTexSubImage2D']) wrap(k, (a) => { const d = a[a.length - 1]; C.tex++; C.texBytes += (d && d.byteLength) || (d && d.width ? d.width * d.height * 4 : 0); });
  wrap('bufferData', (a) => { C.buf++; C.bufBytes += typeof a[1] === 'number' ? a[1] : (a[1] && a[1].byteLength) || 0; });
  wrap('bufferSubData', (a) => { C.bufBytes += a[4] ? a[4] * 4 : (a[2] && a[2].byteLength) || 0; });
  wrap('readPixels', () => C.sync++);
  wrap('generateMipmap', () => C.mip++);
};
// recorder: one row per animation frame
export const RECORD = () => {
  const R = (window.__rec = { rows: [], on: true, mark: '' });
  let last = 0; const C = window.__gl; let prev = { ...C };
  const f = (ts) => {
    if (R.on) requestAnimationFrame(f);
    const G = window.game; if (!G) return;
    const d = last ? ts - last : 0; last = ts;
    const cur = { link: C.link, tex: C.tex, texBytes: C.texBytes, bufBytes: C.bufBytes, mip: C.mip };
    const P = G.player;
    R.rows.push([+ts.toFixed(1), +d.toFixed(2), G.state, G.chapterIndex ?? -1, G.tier && G.tier.id, G.renderer && G.renderer.getPixelRatio(), cur.link - (prev.link || 0), cur.tex - (prev.tex || 0), Math.round((cur.texBytes - (prev.texBytes || 0)) / 1024), Math.round((cur.bufBytes - (prev.bufBytes || 0)) / 1024),
      G.ui && G.ui.fadeValue || 0, G.skyClock && G.skyClock.ms, P ? [+P.pos.x.toFixed(3), +P.pos.y.toFixed(3), +P.pos.z.toFixed(3)] : null, +(window.__cpu || 0).toFixed(1), G.frozen ? 1 : 0]);
    prev = cur;
  };
  requestAnimationFrame(f);
  // script time of the game's own frame
  const iv = setInterval(() => { const G = window.game; if (!G || !G.update || G.__w) return; G.__w = 1; const u = G.update.bind(G), r = G.renderFrame.bind(G); let a = 0; G.update = (dt) => { const t = performance.now(); u(dt); a = performance.now() - t; }; G.renderFrame = (...z) => { const t = performance.now(); r(...z); window.__cpu = a + performance.now() - t; }; clearInterval(iv); }, 20);
};
export const pct = (a, p) => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * p))] : 0; };

export async function launch(extraArgs = []) {
  return puppeteer.launch({
    executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: args.headed ? false : 'new',
    args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', `--window-size=${W},${Hh}`, '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', ...extraArgs],
    defaultViewport: { width: W, height: Hh, deviceScaleFactor: dpr }, protocolTimeout: 900000,
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const all = {};
  for (const ch of chapters) {
    const b = await launch(), p = await b.newPage(); const errs = [];
    p.on('pageerror', (e) => errs.push(String(e).slice(0, 200)));
    if (args.cold) await p.evaluateOnNewDocument(COLD);
    await p.evaluateOnNewDocument(HOOK);
    await p.goto(`${base}/?ch=${ch}&nolock&mute&fresh${q === 'auto' ? '' : '&q=' + q}${extra}`, { waitUntil: 'load' });
    await p.evaluate(RECORD);
    await p.waitForFunction(() => window.game && game.state === 'play' && game.chapter, { timeout: 120000 });
    const t0 = await p.evaluate(() => performance.now());
    // what a player does: forward, a slow look around, a tap now and then. In a game for two (--extra "&play=race") the
    // game's own test swimmer has the keys, and R is pressed at the end card
    const inGame = /[?&]play=/.test(extra);
    if (inGame) await p.evaluate(() => { let was = performance.now(); setInterval(() => { const now = performance.now(), L = game.play; if (L.cur && L.cur.robot && (L.phase === 'run' || L.phase === 'count')) L.cur.robot((now - was) / 1000); was = now; }, 50); });
    else await p.keyboard.down('KeyW');
    await p.waitForFunction(() => !game.frozen, { timeout: 60000 }).catch(() => {});
    await p.evaluate(() => { const R = game.renderer; window.__p0 = new Set(R.info.programs.map((q) => q.cacheKey)); });
    const end = Date.now() + sec * 1000; let i = 0;
    while (Date.now() < end) {
      i++;
      if (inGame) { if (i % 25 === 0 && (await p.evaluate(() => game.play.phase)) === 'end') await p.keyboard.press('KeyR'); await new Promise((r) => setTimeout(r, 120)); continue; }
      await p.evaluate((i) => { const P = game.player; if (P.control) { P.aimYaw = Math.PI * (game.chapterIndex >= 6 ? 0 : 1) + Math.sin(i * 0.12) * 0.35; } }, i);
      if (ch === '0' && i % 4 === 0) { const st = await p.evaluate(() => game.chapter.stage); if (st === 'push') await p.keyboard.down('Space'); else { await p.keyboard.up('Space'); await p.keyboard.press('Space'); } }
      else if (i % 15 === 0) await p.keyboard.press('Space');
      await new Promise((r) => setTimeout(r, 120));
    }
    const rows = await p.evaluate(() => window.__rec.rows);
    all[ch] = rows;
    // in play: the screen is up (1.2 s after a fade-in began) and nothing is being changed behind it
    let dark = 0; const play = rows.filter((r) => { if (r[10] > 0 || r[14]) dark = r[0]; return r[0] > t0 && r[0] > dark + 1200; });
    const g = play.map((r) => r[1]);
    const changes = []; let k = '';
    for (const r of rows) { const n = `${r[4]}@${r[5]}`; if (n !== k) { changes.push(`${((r[0] - t0) / 1000).toFixed(1)}s ${n}`); k = n; } }
    const slow = play.filter((r) => r[1] > (+args.show || 33.5));
    let sm = 0, rt = 0; for (let j = 1; j < play.length; j++) if (play[j][0] - play[j - 1][0] < 100) { sm += play[j][11] - play[j - 1][11]; rt += play[j][0] - play[j - 1][0]; } const sky = rt ? sm / rt : 0;
    let maxRate = 0; for (let j = 60; j < play.length; j += 10) if (play[j][0] - play[j - 60][0] < 1500) maxRate = Math.max(maxRate, (play[j][11] - play[j - 60][11]) / (play[j][0] - play[j - 60][0]));
    console.log(`ch ${ch} ${q}: ${g.length} frames, fps ${(1000 * g.length / g.reduce((a, b) => a + b, 0)).toFixed(1)}, p95 ${pct(g, 0.95).toFixed(1)}, p99 ${pct(g, 0.99).toFixed(1)}, max ${Math.max(...g).toFixed(0)}, over 25: ${g.filter((x) => x > 25).length}, over 33: ${g.filter((x) => x > 33.5).length}, sky x${sky.toFixed(1)} (peak x${maxRate.toFixed(1)}), cpu p50 ${pct(play.map((r) => r[13]), 0.5)} p99 ${pct(play.map((r) => r[13]), 0.99)}, errors ${errs.length}`);
    console.log('   tier: ' + changes.join(' | '));
    { let far = 0; for (let j = 1; j < play.length; j++) { const u = play[j][12], v = play[j - 1][12]; if (u && v) { const d = Math.hypot(u[0] - v[0], u[1] - v[1], u[2] - v[2]); if (d < 3) far += d; } }
      console.log(`   she moved ${far.toFixed(0)} units` + (inGame ? `, ${await p.evaluate(() => `${game.play.cur ? game.play.cur.constructor.meta.id : 'no game'}: round ${game.play.n}, now ${game.play.phase}, best ${JSON.stringify(game.play.best[game.play.cur && game.play.cur.constructor.meta.id] ?? null)}`)}` : '')); }
    for (const r of slow.slice(0, +(args.max || 14))) console.log(`   ${((r[0] - t0) / 1000).toFixed(2)}s  ${r[1].toFixed(0)} ms  ch${r[3]} links ${r[6]} tex ${r[7]} (${r[8]} KB) buf ${r[9]} KB cpu ${r[13]} at ${r[12]}`);
    { const nk = await p.evaluate(() => game.renderer.info.programs.filter((q) => !window.__p0.has(q.cacheKey)).map((q) => (() => { const w = []; game.scene.traverse((o) => { for (const m of [].concat(o.material || [], o.customDepthMaterial || [])) { const pr = game.renderer.properties.get(m).programs; if (pr && pr.has(q.cacheKey)) { let n = o, path = ''; while (n) { path = (n.name || n.type) + '/' + path; n = n.parent; } w.push(path + (o.isInstancedMesh ? ' x' + o.count + (o.instanceColor ? ' col' : '') : '')); } } }); return '[' + w.slice(0, 3).join(' ; ') + '] '; })() + q.name + ' ' + q.type + ' ' + q.cacheKey.replace(/\s+/g, ' ').slice(0, 60) + ' ... ' + q.cacheKey.slice(-160)));
      if (nk.length) console.log('   new programs: ' + nk.slice(0, 8).join('\n      '));
      const nm = await p.evaluate(() => window.__gl.names); if (nm.length) console.log("   built in play: " + nm.slice(0, 8).join("\n      ")); }
    console.log("   warm-up ms: " + (await p.evaluate(() => game.warmMs)));
    if (errs.length) console.log('   ' + errs.slice(0, 3).join(' / '));
    await b.close();
  }
  if (args.out) fs.writeFileSync(args.out, JSON.stringify(all));
}
