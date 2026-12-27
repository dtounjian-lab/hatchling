// What somebody with a small Windows laptop gets. The computer is pretended: its name, a slow processor, a slow graphics chip (extra work
// after every frame, as much as the picture has pixels), and shaders that take their time to build, as Direct3D's do.
//   node tools/turn.mjs node tools/weak.mjs --base http://localhost:8787 life      the title, chapters I to IV, the dark in between
//   ... keys       every arrow key held for four seconds and let go, on the title, on the sand and in the water
//   ... bad        is there a pixel that is not a number? chapter by chapter  (--angle swiftshader|metal|gl)
//   ... stuck      a clumsy swimmer with nothing but arrow keys, at twenty frames a second, for hours of game time
//   ... drag       how far the rip and the rivers of the reef take her against her will
//   ... lost       the driver throws the picture away in the third chapter: is she back where she was? And the ways out: carry on, stuck
//   --cpu 4  --gpu 12  --link 120 (ms a shader)  --w 1366 --h 768  --chip "..."
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const argv = process.argv.slice(2), what = argv.filter((a, i) => !a.startsWith('--') && !(argv[i - 1] || '').startsWith('--'))[0] || 'life';
const opt = (k, d) => { const i = argv.indexOf('--' + k); return i < 0 ? d : argv[i + 1]; };
const base = opt('base', 'http://localhost:8787'), W = +opt('w', 640), H = +opt('h', 400), angle = opt('angle', 'metal');
const CPU = +opt('cpu', what === 'life' ? 4 : 1), GPU = +opt('gpu', what === 'life' ? 12 : 0), LINK = +opt('link', what === 'life' ? 120 : 0);
const CHIP = opt('chip', 'ANGLE (Intel, Intel(R) UHD Graphics 620 (0x00005917) Direct3D11 vs_5_0 ps_5_0, D3D11)');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const PRETEND = (chip, link) => {
  Object.defineProperty(navigator, 'platform', { get: () => 'Win32' });
  Object.defineProperty(navigator, 'userAgentData', { get: () => ({ platform: 'Windows', mobile: false, brands: [] }) });
  const P = WebGL2RenderingContext.prototype, gp = P.getParameter, gpp = P.getProgramParameter, lp = P.linkProgram;
  P.getParameter = function (k) { return k === 0x9246 ? chip : gp.call(this, k); };
  if (link) {
    // four at a time, each `link` ms
    const ready = new WeakMap(), lane = [0, 0, 0, 0];
    window.__links = 0;
    P.linkProgram = function (p) { const i = lane.indexOf(Math.min(...lane)), t = Math.max(performance.now(), lane[i]) + link; lane[i] = t; ready.set(p, t); window.__links++; return lp.call(this, p); };
    P.getProgramParameter = function (p, k) {
      const t = ready.get(p) || 0;
      if (k === 0x91B1) return performance.now() >= t && gpp.call(this, p, k); // is it done? (asked without waiting)
      // (the real driver first, then what is left of the pretended wait: they run side by side. One after the other they made a version that asks
      // for no error log two seconds slower than one that does)
      const t1 = performance.now(), r = gpp.call(this, p, k), d = performance.now() - t1; // (and what the real driver took to answer)
      if (d > 12) { const q = this.getAttachedShaders(p), v = this.getShaderSource(q[0]) || '', f = this.getShaderSource(q[1]) || ''; (window.__real ||= []).push([Math.round(t1), Math.round(d), ((v + f).match(/SHADER_NAME (\w+)/) || [])[1] || '?', f.length, [...f.matchAll(/uniform \w+ (u[A-Z]\w+)/g)].map((m) => m[1]).slice(-6).join(',')]); }
      if (k === this.LINK_STATUS || k === this.ACTIVE_UNIFORMS || k === this.ACTIVE_ATTRIBUTES) { const t0 = performance.now(); if (t0 < t) { while (performance.now() < t) { /* waited for */ } const src = this.getAttachedShaders(p).map((q) => (this.getShaderSource(q).match(/SHADER_NAME (\w+)/) || [])[1]).find(Boolean); (window.__waits ||= []).push([Math.round(t0), Math.round(t - t0), src || '?', (this.getShaderSource(this.getAttachedShaders(p)[1]) || '').length]); } }
      return r;
    };
  }
};
// the slow chip: after every frame the game draws, sums over as many pixels as it drew
const TAX = (k) => {
  let prog, vao, tex, fb, w = 0, h = 0;
  const iv = setInterval(() => {
    const G = window.game; if (!G || !G.post || G.__tax) return; G.__tax = 1; clearInterval(iv);
    const gl = G.renderer.getContext(), sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); return o; };
    prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, '#version 300 es\nvoid main(){ vec2 q = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); gl_Position = vec4(q * 2.0 - 1.0, 0.0, 1.0); }'));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, '#version 300 es\nprecision highp float; out vec4 o; void main(){ vec3 a = vec3(gl_FragCoord.xy * 0.013, 0.7); for (int i = 0; i < 90; i++) { a = fract(a * vec3(1.31, 1.17, 1.23) + a.yzx * 0.37 + 0.11); a += dot(a, a.zxy) * 0.21; } o = vec4(a, 1.0); }'));
    gl.linkProgram(prog); vao = gl.createVertexArray(); fb = gl.createFramebuffer();
    const r = G.post.render;
    G.post.render = (dt) => {
      r(dt);
      const c = G.renderer.domElement;
      if (c.width !== w || c.height !== h) { w = c.width; h = c.height; if (tex) gl.deleteTexture(tex); tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, h); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0); }
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.bindVertexArray(vao); gl.useProgram(prog); gl.viewport(0, 0, w, h); gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.disable(gl.CULL_FACE); gl.disable(gl.SCISSOR_TEST); // (added up, or the chip leaves out all but the last)
      for (let i = 0; i < k; i++) gl.drawArrays(gl.TRIANGLES, 0, 3);
      G.renderer.resetState();
    };
  }, 5);
};
// every tenth of a second: what is on the screen
const WATCH = () => {
  const R = (window.__w = []); let n = 0, last = 0; const gaps = []; window.__gaps = gaps;
  const f = (t) => { requestAnimationFrame(f); if (last) gaps.push([Math.round(t), t - last]); last = t; }; requestAnimationFrame(f);
  setInterval(() => {
    const G = window.game; if (!G || !G.ui) return;
    const shown = (id) => { const e = document.getElementById(id); return !!e && e.classList.contains('show'); };
    const op = +getComputedStyle(document.getElementById('fade')).opacity;
    R.push({ t: Math.round(performance.now()), ch: G.chapterIndex ?? -1, state: G.state, dark: op > 0.97, told: shown('loading') || shown('dark') || shown('card') || shown('line'), q: G.tier ? `${G.tier.id} x${G.quality.scale}` : '', w: G.renderer ? G.renderer.domElement.width : 0 });
  }, 100);
};

const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', protocolTimeout: 900000, defaultViewport: { width: W, height: H, deviceScaleFactor: 1 },
  args: [`--use-angle=${angle}`, '--enable-gpu', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader', `--window-size=${W},${H}`, '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] });
const errs = [];
const open = async (url) => {
  const p = await b.newPage();
  p.on('dialog', (d) => d.accept().catch(() => {})); // ("Leave site?")
  p.on('pageerror', (e) => errs.push(String(e).slice(0, 200))); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 300)); });
  await p.evaluateOnNewDocument(PRETEND, CHIP, LINK); if (GPU) await p.evaluateOnNewDocument(TAX, GPU); await p.evaluateOnNewDocument(WATCH);
  // (--cold: a number of this run's own in every shader, so the driver of this Mac cannot remember them from an earlier run. It keeps the shaders
  // of a version that has been played for days and not those of one built this morning: two versions can only be compared like this)
  if (argv.includes('--cold')) await p.evaluateOnNewDocument((salt) => {
    const P = WebGL2RenderingContext.prototype, ss = P.shaderSource; let n = 0;
    P.shaderSource = function (o, src) { if (this.getShaderParameter(o, this.SHADER_TYPE) === this.FRAGMENT_SHADER) src = src.replace(/void\s+main\s*\(\s*(void)?\s*\)\s*\{/, (m) => { n++; return `${m} if (gl_FragCoord.x < -${salt}) discard; `; }); window.__salted = n; return ss.call(this, o, src); };
  }, (1000 + Math.random() * 90000).toFixed(3));
  if (CPU > 1) { const c = await p.createCDPSession(); await c.send('Emulation.setCPUThrottlingRate', { rate: CPU }); }
  if (argv.includes('--profile')) { const c = (p.prof = await p.createCDPSession()); await c.send('Profiler.enable'); await c.send('Profiler.setSamplingInterval', { interval: 2000 }); await c.send('Profiler.start'); }
  await p.goto(base + url, { waitUntil: 'load' });
  return p;
};
const say = (...a) => console.log(...a);
try {
  if (what === 'life') {
    const p = await open('/?mute&fresh'), t0 = Date.now();
    await p.waitForFunction(() => window.game && game.state === 'title' && !document.getElementById('loading').classList.contains('show'), { timeout: 400000 });
    say(`title after ${((Date.now() - t0) / 1000).toFixed(1)} s, ${await p.evaluate(() => `${game.tier.id} x${game.quality.scale}, tried ${JSON.stringify(game.tried || [])}, chip ${game.quality.gpu.ms && game.quality.gpu.ms.toFixed(2)} ms, ${window.__links || 0} shaders`)}`);
    if (argv.includes('--waits')) { say((await p.evaluate(() => window.__waits)).map((x) => x.join(' ')).join('\n')); say((await p.evaluate(() => window.__real || [])).map((x) => 'the driver took ' + x.join(' ')).join('\n')); process.exit(0); }
    // what the processor did until the title was up (or, with `--profile egg`, from Begin to the egg): by function, with and without what it called
    const told = async () => {
      const { profile: F } = await p.prof.send('Profiler.stop'), N = new Map(F.nodes.map((n) => [n.id, n])), self = new Map(), tot = new Map(), par = new Map(); for (const n of F.nodes) for (const c of n.children || []) par.set(c, n.id);
      const name = (n) => `${n.callFrame.functionName || '(anon)'} ${n.callFrame.url.split('/').pop()}:${n.callFrame.lineNumber + 1}:${n.callFrame.columnNumber}`;
      F.samples.forEach((id, i) => { const d = (F.timeDeltas[i] || 0) / 1000, seen = new Set(); let n = N.get(id); self.set(name(n), (self.get(name(n)) || 0) + d); while (n) { const k = name(n); if (!seen.has(k)) { seen.add(k); tot.set(k, (tot.get(k) || 0) + d); } n = N.get(par.get(n.id)); } });
      const top = (m, k) => [...m].sort((a, b) => b[1] - a[1]).slice(0, k).map((x) => `      ${Math.round(x[1])} ms  ${x[0]}`).join('\n'); say('    self\n' + top(self, 30)); say('    with what it called\n' + top(tot, 60)); process.exit(0);
    };
    const late = p.prof && opt('profile', '') === 'egg'; if (p.prof && !late) await told(); if (late) { await p.prof.send('Profiler.stop'); }
    if (argv.includes('--trace')) await p.evaluate(() => { // where the time in the dark goes
      const L = (window.__tr = []), wrap = (o, k, n) => { const f = o[k]; o[k] = function (...x) { const t = performance.now(), r = f.apply(this, x), end = () => { const d = performance.now() - t; if (d > 60) L.push([Math.round(t), n, Math.round(d), game.frozen ? 'dark' : '', window.__links || 0]); }; if (r && r.then) r.then(end, end); else end(); return r; }; };
      const G = game; for (const k of ['goto', 'settle', 'gather', 'trySea', 'rebuild', 'updateWorld', 'applyScale']) wrap(G, k, k); wrap(G.renderer, 'compileAsync', 'compile'); wrap(G.renderer, 'initTexture', 'texture'); wrap(G.post, 'render', 'render'); wrap(G.renderer.shadowMap, 'render', 'shadow'); { const f = G.ui.setLoading; G.ui.setLoading = function (v) { L.push([Math.round(performance.now()), 'bar at', Math.round(v * 100), game.frozen ? 'dark' : '', window.__links || 0]); return f.call(this, v); }; }
    });
    if (argv.includes('--linger')) await new Promise((r) => setTimeout(r, 1000 * argv[argv.indexOf('--linger') + 1])); // (as somebody who picks a name first)
    if (late) await p.prof.send('Profiler.start');
    const t1 = Date.now(); await p.click('#beginBtn'); await p.evaluate(() => { if (document.getElementById('beginning')?.classList.contains('show')) document.getElementById('bgGo').click(); });
    await p.waitForFunction(() => game.chapterIndex === 0 && !game.frozen, { timeout: 600000 });
    if (late) await told();
    say(`in the egg after ${((Date.now() - t1) / 1000).toFixed(1)} s more, ${await p.evaluate(() => `${game.tier.id} x${game.quality.scale}, tried ${JSON.stringify(game.tried || [])}, warm-up ${game.warmMs} ms, ${window.__links || 0} shaders`)}`);
    // a hand: tap, push, climb; crawl to the sea; swim out
    const until = Date.now() + +opt('sec', 240) * 1000; let held = null;
    const hold = async (k) => { if (held === k) return; if (held) await p.keyboard.up(held); held = k; if (k) await p.keyboard.down(k); };
    while (Date.now() < until) {
      const s = await p.evaluate(() => ({ ch: game.chapterIndex, stage: game.chapter && game.chapter.stage, frozen: game.frozen, z: game.player.pos.z, grab: !!(game.chapter && game.chapter.grab), paused: game.paused, caught: !!(game.caught && game.caught.on) }));
      if (s.ch >= 3 && !s.frozen) { await hold('ArrowUp'); await wait(9000); break; }
      if (s.paused) await p.evaluate(() => game.unpause());
      if (s.caught) { await hold(null); await p.keyboard.press('Enter'); } // (something took her: on as the nearest one)
      else if (s.ch === 0 && s.stage === 'pip') { await hold(null); await p.keyboard.press('Space'); }
      else if (s.ch === 0 && s.stage === 'push') await hold('Space');
      else if (s.grab) await p.keyboard.press('Space');
      else await hold('ArrowUp');
      await wait(200);
    }
    await hold(null);
    const w = await p.evaluate(() => window.__w), gaps = await p.evaluate(() => window.__gaps);
    // every dark stretch, and how much of it nobody said anything
    let a = null; const out = [];
    for (const r of w) { if (r.dark && r.state === 'play') { a ||= { from: r.t, ch: r.ch, mute: 0, run: 0 }; if (!r.told) { a.run += 100; a.mute = Math.max(a.mute, a.run); } else a.run = 0; a.to = r.t; a.ch2 = r.ch; } else if (a) { out.push(a); a = null; } }
    for (const d of out) say(`  dark ${((d.to - d.from) / 1000).toFixed(1)} s going from chapter ${d.ch + 1} to ${d.ch2 + 1}, longest without a word ${(d.mute / 1000).toFixed(1)} s`);
    for (let ch = 0; ch < 4; ch++) { const r = w.filter((x) => x.ch === ch && x.state === 'play' && !x.dark); if (!r.length) continue; const lo = r[0].t + 1500, hi = r[r.length - 1].t, g = gaps.filter((x) => x[0] > lo && x[0] < hi).map((x) => x[1]).sort((x, y) => x - y); if (g.length) say(`  chapter ${ch + 1}: ${(1000 * g.length / g.reduce((x, y) => x + y, 0)).toFixed(0)} fps, median ${g[g.length >> 1].toFixed(0)} ms, p99 ${g[Math.floor(g.length * 0.99)].toFixed(0)} ms, ${r[r.length - 1].q} (${r[r.length - 1].w} px wide)`); }
    if (argv.includes('--trace')) for (const r of await p.evaluate(() => window.__tr)) say('   ', ...r);
    if (argv.includes('--trace')) for (const r of await p.evaluate(() => window.__waits || [])) say('    waited for', r.join(' ')); // (a frame that needed a shader before it was ready)
    if (argv.includes('--trace')) for (const r of await p.evaluate(() => window.__real || [])) say('    the driver took', r.join(' '));
    say('  at the end: ' + await p.evaluate(() => `chapter ${game.chapterIndex + 1}, z ${game.player.pos.z.toFixed(0)}, ${game.tier.id} x${game.quality.scale}`));
  }
  if (what === 'keys') {
    const rows = [];
    for (const [ch, q, name] of [[null, '', 'title'], [1, '&g=0', 'on the sand, hatchling'], [2, '', 'the surf, hatchling'], [3, '&g=0.3', 'the reef'], [6, '', 'egg-laden, going home'], [8, '', 'a day at sea']]) {
      const p = await open(ch === null ? '/?mute&fresh&q=low' : `/?ch=${ch}&nolock&mute&fresh&q=low&sp=leatherback${q}`);
      await p.waitForFunction((t) => window.game && (t ? game.state === 'title' : game.state === 'play' && game.chapter && !game.frozen), { timeout: 200000 }, ch === null);
      await wait(1500);
      for (const key of ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'ShiftLeft', 'KeyX', 'KeyC']) {
        const st = () => p.evaluate(() => { const P = game.player; return { yaw: P.yaw, aim: P.aimYaw, x: P.pos.x, y: P.pos.y, z: P.pos.z, v: P.vel.length(), sp: game.speciesIdx, keys: [...game.input.keys].join() }; });
        await p.evaluate(() => { window.__seen = new Set(); if (window.__iv) clearInterval(window.__iv); let was = game.speciesIdx, n = 0; window.__changes = 0; window.__iv = setInterval(() => { if (game.speciesIdx !== was) { was = game.speciesIdx; window.__changes++; } }, 10); });
        const a = await st(); await p.keyboard.down(key); await wait(500);
        const end = Date.now() + 3500; while (Date.now() < end) { await p.keyboard.down(key); await wait(33); } // (the keyboard repeating itself)
        const m = await st(); await p.keyboard.up(key); await wait(120); const c0 = await st(); await wait(1500); const c = await st(); await wait(900); const d = await st();
        const deg = (x) => (x * 57.3).toFixed(0);
        rows.push(`${name.padEnd(24)} ${key.padEnd(10)} held: turned ${deg(m.yaw - a.yaw)}, moved ${Math.hypot(m.x - a.x, m.y - a.y, m.z - a.z).toFixed(1)}, speed ${m.v.toFixed(1)}${ch === null ? `, species changed ${await p.evaluate(() => window.__changes)} times` : ''} | let go: turned ${deg(c.yaw - m.yaw)} in 1.6 s, then ${deg(d.yaw - c.yaw)}; speed ${c0.v.toFixed(1)} ${c.v.toFixed(1)} ${d.v.toFixed(1)}; keys "${d.keys}"`);
        say(rows[rows.length - 1]);
      }
      await p.close(); await wait(1500);
    }
  }
  if (what === 'bad') {
    for (const ch of String(opt('ch', '0,1,2,3,4,5,6,7,8')).split(',')) {
      const p = await open(`/?ch=${ch}&nolock&mute&fresh&q=${opt('q', 'low')}`);
      await p.waitForFunction(() => window.game && game.state === 'play' && game.chapter && !game.frozen, { timeout: 600000 });
      const r = await p.evaluate(async (n) => {
        const G = game, R = G.renderer, SP = G.post.scenePass, r0 = SP.render.bind(SP); let bad = 0, inf = 0, frames = 0, worst = 0, neg = 0; const at = [];
        let buf = null, on = false;
        SP.render = (ren, inp, ...z) => {
          r0(ren, inp, ...z); if (!on) return;
          const w = inp.width, h = inp.height; buf = buf && buf.length === w * h * 4 ? buf : new Uint16Array(w * h * 4);
          ren.readRenderTargetPixels(inp, 0, 0, w, h, buf); let c = 0;
          for (let i = 0; i < buf.length; i++) { if (i % 4 === 3) continue; const e = (buf[i] >> 10) & 31; if (e === 31) { if (buf[i] & 1023) { bad++; c++; if (at.length < 4) at.push([(i >> 2) % w, Math.floor((i >> 2) / w), G.time.toFixed(1)]); } else inf++; } else if ((buf[i] & 0x8000) && (buf[i] & 0x7fff) > 60) neg++; }
          worst = Math.max(worst, c); frames++;
        };
        const I = G.input, P = G.player;
        for (let i = 0; i < n; i++) {
          I.keys.add('ArrowUp'); if (i % 5 === 0) { P.aimYaw += Math.sin(i) * 1.2; P.aimPitch = Math.sin(i * 0.7) * 0.9; }
          if (i % 3 === 0) I.pressed.add('Space');
          G.update(0.05); on = true; G.post.render(0.05); on = false; I.endFrame();
          if (i % 20 === 19) await new Promise((s) => setTimeout(s, 30));
        }
        SP.render = r0;
        return { frames, bad, inf, neg, worst, at, whole: !G.saidWhole };
      }, +opt('n', 160));
      say(`chapter ${+ch + 1} (${angle}): ${r.frames} frames, not a number ${r.bad} (most in one frame ${r.worst}) ${JSON.stringify(r.at)}, infinite ${r.inf}, below zero ${r.neg}`);
      await p.close(); await wait(1500);
    }
  }
  if (what === 'stuck') {
    for (const [ch, g] of [[2, 0], [3, 0.1], [3, 0.35], [3, 0.6], [6, 1], [8, 1]].filter(([c]) => !argv.includes('--only') || +opt('only', 0) === c)) {
      const p = await open(`/?ch=${ch}&nolock&mute&fresh&q=low&g=${g}`);
      await p.waitForFunction(() => window.game && game.state === 'play' && game.chapter && !game.frozen, { timeout: 200000 });
      const r = await p.evaluate(async (ch, minutes) => {
        const G = game, P = G.player, I = G.input, L = []; let seed = 5; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
        G.trying = true; const post = G.post.render; G.post.render = () => {}; // (nothing drawn: this is about where she can go)
        let t = 0, at = P.pos.clone(), hard = 0, n = 0, worst = 0; const steps = minutes * 60 * 20; let act = 'ArrowUp', next = 0;
        const ch0 = G.chapterIndex; let shoreT = null;
        for (let i = 0; i < steps; i++) {
          t += 0.05;
          if (t > next) { for (const k of ['ArrowLeft', 'ArrowRight', 'ArrowDown', 'Space', 'KeyC']) I.keys.delete(k); I.keys.add('ArrowUp'); const u = rnd(); if (u < 0.3) I.keys.add('ArrowLeft'); else if (u < 0.6) I.keys.add('ArrowRight'); else if (u < 0.7) I.keys.add('KeyC'); else if (u < 0.8) I.keys.add('Space'); next = t + rnd() * 2.2 + 0.4; if (ch === 2) { I.keys.delete('ArrowLeft'); I.keys.delete('ArrowRight'); I.keys.delete('KeyC'); } }
          G.update(0.05); I.endFrame(); P.breath = 1; P.health = P.maxHealth;
          if (G.chapterIndex !== ch0 || G.frozen || G.travelTo !== null) { shoreT = t; break; }
          if (i % 60 === 59) { // every three seconds of pushing on
            const d = P.pos.distanceTo(at); n++;
            if (d < P.size * 0.6 && !P.entangled && P.control) { hard++; worst = Math.max(worst, hard); if (hard === 2) L.push([P.pos.x.toFixed(0), P.pos.y.toFixed(1), P.pos.z.toFixed(0)]); } else hard = 0;
            at.copy(P.pos);
          }
          if (i % 400 === 0) await new Promise((s) => setTimeout(s, 0));
        }
        G.post.render = post; G.trying = false;
        return { min: (t / 60).toFixed(1), n, worst: worst * 3, L: L.slice(0, 12), many: L.length, shoreT };
      }, ch, +opt('min', ch === 2 ? 4 : 60));
      say(`chapter ${ch + 1}, growth ${g}: ${r.min} minutes at 20 frames a second, held fast ${r.many} times (6 s or more), longest ${r.worst} s ${JSON.stringify(r.L)}${r.shoreT ? `, through after ${r.shoreT.toFixed(0)} s` : ''}`);
      await p.close(); await wait(1500);
    }
  }
  if (what === 'drag') {
    // how far she is taken where she does not want to go: in the rip (steering for the open sea), and in the rivers of the reef (across
    // them, and with her flippers still), in three seconds
    const p = await open('/?ch=2&nolock&mute&fresh&q=low&g=0');
    await p.waitForFunction(() => window.game && game.state === 'play' && game.chapter && !game.frozen, { timeout: 200000 });
    const rip = await p.evaluate(() => {
      const G = game, P = G.player, I = G.input, r = G.post.render; G.trying = true; G.post.render = () => {}; let t = 0, tIn = 0, x0 = null, x1 = 0, far = 0;
      while (t < 240 && G.chapterIndex === 2 && G.travelTo === null) { t += 0.05; I.keys.add('ArrowUp'); G.update(0.05); I.endFrame(); P.breath = 1; P.health = P.maxHealth; const z = P.pos.z; if (z < -52 && z > -80) { tIn += 0.05; x0 ??= P.pos.x; x1 = P.pos.x; far = Math.max(far, Math.abs(x1 - x0)); } }
      G.post.render = r; return { through: +t.toFixed(0), inIt: +tIn.toFixed(0), sideways: +far.toFixed(1) };
    });
    say(`the rip, holding Up: ${JSON.stringify(rip)}`); await p.close(); await wait(1000);
    const q = await open('/?ch=3&nolock&mute&fresh&q=low&g=0.3');
    await q.waitForFunction(() => window.game && game.state === 'play' && game.chapter && !game.frozen, { timeout: 200000 });
    say('the rivers: ' + JSON.stringify(await q.evaluate(() => {
      const G = game, P = G.player, I = G.input, r = G.post.render, V = P.pos.constructor, out = {}; G.trying = true; G.post.render = () => {}; if (G.chapter.ghost) G.chapter.ghost.state = 'done';
      const list = G.currents.list.filter((C) => !C.home);
      for (const how of ['across', 'still', 'along']) {
        const d = [], gone = [];
        for (const C of list) for (const f of [0.35, 0.6]) {
          const i = Math.floor(C.samples.length * f), c = C.samples[i], n = C.tangents[i];
          I.keys.clear(); const yaw = how === 'along' ? Math.atan2(n.x, n.z) : Math.atan2(n.z, -n.x);
          P.placeAt(new V(c.x, c.y, c.z), yaw, 'swim'); P.vel.set(0, 0, 0); P.aimPitch = P.pitch = 0; P.entangled = null;
          if (how !== 'still') I.keys.add('ArrowUp');
          for (let k = 0; k < 60; k++) { G.update(0.05); I.endFrame(); P.breath = 1; P.health = P.maxHealth; }
          const m = P.pos.clone().sub(c); d.push(Math.abs(m.dot(n)));
        }
        d.sort((a, b) => a - b); out[how] = d.length ? `${d[d.length >> 1].toFixed(1)} (most ${d[d.length - 1].toFixed(1)}, ${d.length} places)` : 'none';
      }
      I.keys.clear(); G.post.render = r; return out;
    })));
  }
  if (what === 'lost') {
    const p = await open('/?mute&fresh&q=low');
    const playing = (ch) => p.waitForFunction((c) => window.game && game.state === 'play' && game.chapterIndex === c && game.chapter && !game.frozen && game.travelTo === null && +getComputedStyle(document.getElementById('fade')).opacity < 0.3, { timeout: 200000 }, ch);
    const at = () => p.evaluate(() => ({ ch: game.chapterIndex, z: Math.round(game.player.pos.z), g: +game.player.growth.toFixed(2), sp: game.species.id, dark: +getComputedStyle(document.getElementById('fade')).opacity }));
    await p.waitForFunction(() => window.game && game.state === 'title' && !document.getElementById('loading').classList.contains('show'), { timeout: 200000 });
    await p.click('#beginBtn'); await p.evaluate(() => { if (document.getElementById('beginning')?.classList.contains('show')) document.getElementById('bgGo').click(); }); await playing(0);
    for (const ch of [2, 3]) {
      await p.evaluate((c) => { game.unpause && game.unpause(); game.goto(c); }, ch); await playing(ch); await wait(2500);
      if (ch === 3) { await p.evaluate(() => { game.player.growth = 0.3; game.player.pos.set(20, -6, -180); game.remember(); }); await wait(500); }
      const a = await at(); let word = '';
      await p.evaluate(() => game.renderer.getContext().getExtension('WEBGL_lose_context').loseContext());
      await wait(700); word = await p.evaluate(() => (document.getElementById('loading').classList.contains('show') ? document.querySelector('.load-text').textContent : 'nothing said'));
      await wait(3000); await playing(ch); await wait(1500); say(`lost in chapter ${ch + 1}: "${word}" before ${JSON.stringify(a)} after ${JSON.stringify(await at())}`);
    }
    await p.evaluate(() => { game.pause && game.pause(); }); await wait(500);
    const b0 = await at(); await p.evaluate(() => document.getElementById('stuckBtn').click()); await wait(2500); await playing(3); say(`stuck, in chapter 4: before ${JSON.stringify(b0)} after ${JSON.stringify(await at())}`);
    await p.evaluate(() => game.goto(1)); await playing(1); await wait(800); await p.evaluate(() => { game.pause && game.pause(); document.getElementById('stuckBtn').click(); }); await wait(3000); await playing(1); say(`stuck, in chapter 2: after ${JSON.stringify(await at())}`);
    await p.evaluate(() => game.goto(3)); await playing(3); await wait(500); await p.reload({ waitUntil: 'load' });
    await p.waitForFunction(() => window.game && game.state === 'title' && !document.getElementById('loading').classList.contains('show'), { timeout: 200000 });
    say('title offers: ' + await p.evaluate(() => { const e = document.getElementById('carryBtn'); return e.classList.contains('hidden') ? 'nothing' : e.innerText.replace(/\n/g, ' / '); }));
    await p.screenshot({ path: '/Users/devontounjian/Sites/turtle_game/.shots/tmp/carry.png' });
    await p.click('#carryBtn'); await playing(3); say('carried on: ' + JSON.stringify(await at()));
  }
} catch (e) { say('test failed: ' + String(e).slice(0, 400)); }
if (errs.length) say(`errors ${errs.length}: ` + [...new Set(errs)].slice(0, 6).join('\n   '));
await b.close();
