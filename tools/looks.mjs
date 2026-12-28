// The same spots on any quality, without a word on the screen: before and after, Low beside High.
//   node tools/turn.mjs node tools/looks.mjs --base http://localhost:4271 --out .shots/looks/before --q low,high --only run,surf --begin moon
// Every spot stands still (the loop is held, the world is stepped by hand, chance is seeded), so two builds show the same moment.
//   python3 tools/shots/sheet.py ... puts them side by side. --ui 1 leaves the words on.
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const A = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, arr) => (v.startsWith('--') ? [...a, [v.slice(2), arr[i + 1]]] : a), []));
const base = A.base || 'http://localhost:4173', out = A.out || '.shots/looks/now', only = A.only ? A.only.split(',') : null, W = +(A.w || 1366), Hh = +(A.h || 768);
fs.mkdirSync(out, { recursive: true });
const PI = Math.PI;
// [name, how]. at: [x, height above the sand or depth, z], yaw, pitch; min: sky minutes after the chapter's own beginning; go: seconds of swimming ahead; wait: seconds of standing
const SPOTS = {
  0: [['egg', { wait: 5 }], ['nest', { js: 'G.chapter.taps = 9; G.chapter.push = 0.97; G.chapter.stage = "push"; G.input.keys.add("Space"); G.step(1.5); G.input.keys.delete("Space"); G.input.keys.add("KeyW"); G.step(4); G.input.keys.delete("KeyW");', wait: 0.2 }]],
  1: [['run-start', { wait: 1.5, min: 0.2 }], ['run-low', { at: [1.5, 0, 34], yaw: PI, pitch: -0.05, min: 3 }], ['run-mid', { at: [1.5, 0, 26], yaw: PI, pitch: 0.12, min: 5 }], ['run-back', { at: [1.5, 0, 38], yaw: 0.25, pitch: 0.12, min: 2 }], ['run-wash', { at: [-4, 0, 10], yaw: PI * 0.93, pitch: 0.04, min: 8 }], ['run-sea', { at: [-3, 0, 4.5], yaw: PI * 1.04, pitch: 0.1, min: 6 }], ['run-shells', { at: [-4, 0, 13.5], yaw: PI * 0.8, pitch: -0.12, min: 8 }],
    ['dawn-1', { at: [1.5, 0, 22], yaw: PI, pitch: 0.12, min: 15 }], ['dawn-2', { at: [1.5, 0, 22], yaw: PI, pitch: 0.12, min: 25 }], ['dawn-3', { at: [1.5, 0, 22], yaw: PI, pitch: 0.12, min: 33 }], ['rise-back', { at: [1.5, 0, 14], yaw: 0.15, pitch: 0.14, min: 38 }], ['rise', { at: [1.5, 0, 14], yaw: 0.15, pitch: 0.14, min: 46 }]],
  2: [['surf-start', { wait: 0.6 }], ['surf-1s', { go: 1 }], ['surf-3s', { go: 2 }], ['surf-6s', { go: 3 }], ['surf-10s', { go: 4 }], ['surf-18s', { go: 8 }], ['surf-back', { at: [3, -0.3, -18], yaw: 0, pitch: 0.12 }], ['surf-foam', { at: [0, -0.25, -9], yaw: PI * 0.5, pitch: 0.05 }], ['surf-out', { at: [2, -0.3, -24], yaw: PI, pitch: 0.14 }], ['surf-far', { at: [2, -0.3, -64], yaw: PI, pitch: 0.2 }]],
  3: [['grow-start', { wait: 2 }], ['grass', { at: [12, -4.3, -58], yaw: PI * 0.9, pitch: 0.06, g: 0.15 }], ['ledge', { at: [8, -6, -98], yaw: PI, pitch: -0.14, g: 0.3 }], ['reef', { at: [4, -5, -140], yaw: PI, pitch: 0.1, g: 0.3 }], ['top', { at: [10, -0.35, -120], yaw: PI * 0.9, pitch: 0.18, g: 0.4 }], ['arch', { at: [-45, -8.6, -205], yaw: PI, pitch: -0.04, g: 0.5 }], ['sponge', { at: [63, -8, -287], yaw: PI, pitch: -0.4, g: 0.6 }], ['kelp', { at: [10, -9, -545], yaw: PI, pitch: 0.05, g: 0.6 }], ['open', { at: [0, -20, -860], yaw: PI, pitch: 0.12, g: 0.8 }], ['wreck', { spot: 'wreckBow' }], ['trench', { spot: 'trench' }]],
  4: [['gather-start', { wait: 2 }], ['gather-call', { go: 6 }], ['gather-back', { turn: PI }], ['gather-river', { js: 'G.chapter.say("phase", { p: 1, t: G.time });', wait: 6 }], ['gather-tiger', { js: 'G.chapter.say("phase", { p: 2, t: G.time });', wait: 5 }]],
  5: [['mate', { wait: 6 }], ['mate-near', { js: 'const C = G.chapter, m = C.of("golden"); G.player.placeAt(m.pos.clone().add({ x: 2, y: 0.3, z: 5 }), Math.PI + 0.38, "swim"); G.rig.snap(G.player);', wait: 2.4 }], ...[7, 14, 24, 34, 48, 57, 68].map((s) => [`mate-dance-${s}`, { js: `const C = G.chapter; if (!C.mine) C.say("ask", { id: "golden", s: C.me, at: 1 }); G.step(0.5); C.t0[C.me] = G.time - ${s} + 1.6;`, wait: 1.4 }])],
  6: [['home-start', { wait: 2 }], ['home-6', { go: 6 }], ['home-top', { at: [0, -0.4, -200], yaw: PI * 1.12, pitch: 0.12 }], ['home-net', { js: 'const n = G.chapter.net || (G.nets && G.nets.list && G.nets.list[0]); if (n && n.pos) { G.player.placeAt(n.pos.clone().add({ x: 6, y: 1, z: 12 }), Math.PI, "swim"); }' }]],
  7: [['nest-surf', { wait: 2 }], ['nest-start', { at: [2, 0, 1], yaw: 0, pitch: 0.12, min: 1 }], ['nest-mid', { at: [2, 0, 24], yaw: 0, pitch: 0.12, min: 3 }], ['nest-sea', { at: [2, 0, 30], yaw: PI, pitch: 0.1, min: 5 }], ['nest-dune', { at: [0.5, 0, 50], yaw: 0.3, pitch: 0.16, min: 9 }], ['nest-moon', { at: [0.5, 0, 50], yaw: 0.3, pitch: 0.16, min: 48 }], ['nest-moonsea', { at: [2, 0, 40], yaw: PI, pitch: 0.1, min: 48 }]],
  8: [['today', { wait: 3 }]],
};
const chapters = Object.keys(SPOTS).filter((c) => !only || only.some((o) => o === c || SPOTS[c].some(([n]) => n.startsWith(o))));
for (const q of (A.q || 'low,high').split(',')) for (const ch of chapters) {
  const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', protocolTimeout: 600000,
    args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', `--window-size=${W},${Hh}`, '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'],
    defaultViewport: { width: W, height: Hh, deviceScaleFactor: +(A.dpr || (q === 'low' ? 1 : 2)) } });
  const p = await b.newPage(); const errs = [];
  p.on('pageerror', (e) => errs.push(String(e).slice(0, 200)));
  p.on('console', (m) => { if (m.type() === 'error' && !/404/.test(m.text())) errs.push(m.text().slice(0, 300)); }); // (with `--extra '&check'` a shader that does not build says so)
  await p.evaluateOnNewDocument(() => { let s = 12345; Math.random = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; });
  await p.goto(`${base}/?ch=${ch}&nolock&mute&fresh&q=${q}&begin=${A.begin || 'moon'}${A.extra || ''}`, { waitUntil: 'load' });
  await p.waitForFunction(() => window.game && game.state === 'play' && game.chapter && !game.frozen && game.warmed, { timeout: 240000, polling: 100 });
  await p.evaluate(async () => { const G = game; for (let i = 0; i < 200 && !(G.chapter.ready ?? true); i++) await new Promise((r) => setTimeout(r, 50)); G.trying = true; window.__ms0 = G.skyClock.ms; });
  if (!A.ui) await p.addStyleTag({ content: 'body > *:not(canvas):not(:has(canvas)) { visibility: hidden !important; } #ui, #ui * { visibility: hidden !important; }' });
  for (const [name, how] of SPOTS[ch]) {
    if (only && !only.includes(ch) && !only.some((o) => name.startsWith(o))) continue;
    const url = await p.evaluate(async (how) => {
      const G = game, P = G.player, V = P.pos.clone().constructor;
      const hush = () => { P.invuln = 999; if (G.chapter) G.chapter.gone = G.chapter.gone || false; };
      const cut = () => { G.atmos.grade.cut = 2; G.skyfx.cutCube(); G.skyCube.envT = 0; };
      if (how.js) new Function('G', how.js)(G);
      if (how.spot) { G.trying = false; await bench.setupSpot(G, how.spot); G.trying = true; G.skyClock.on = true; G.skyClock.hold = false; }
      if (how.min !== undefined) { G.skyClock.ms = window.__ms0 + how.min * 60e3; G.skyClock.refresh(); }
      if (how.g !== undefined) P.growth = how.g;
      if (how.at) {
        const land = ch() === 1 || ch() === 7, y = land ? G.terrain && window.bench && bench.ground ? bench.ground(how.at[0], how.at[2]) : 0 : how.at[1];
        P.placeAt(new V(how.at[0], y, how.at[2]), how.yaw, land ? 'land' : 'swim'); P.aimPitch = how.pitch || 0; P.vel.set(0, 0, 0); P.control = false; G.rig.snap(P);
      }
      function ch() { return G.chapterIndex; }
      if (how.turn) { P.aimYaw += how.turn; P.yaw += how.turn; G.rig.snap(P); }
      hush(); cut();
      if (how.go) { P.control = true; G.input.keys.add('KeyW'); G.step(how.go); G.input.keys.delete('KeyW'); }
      const w = how.wait ?? 1.2;
      for (let t = 0; t < w; t += 0.2) { hush(); if (how.at) { P.aimYaw = how.yaw; P.aimPitch = how.pitch || 0; } G.step(0.2); }
      if (how.min !== undefined) { G.skyClock.ms = window.__ms0 + how.min * 60e3; G.skyClock.refresh(); }
      cut(); for (let i = 0; i < 14; i++) G.step(1 / 60);
      G.post.render(1 / 60);
      const src = G.renderer.domElement, c = document.createElement('canvas'); c.width = 1366; c.height = Math.round(1366 * src.height / src.width);
      const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(src, 0, 0, c.width, c.height);
      return c.toDataURL('image/jpeg', 0.92);
    }, how).catch((e) => { errs.push(name + ': ' + String(e).slice(0, 300)); return null; });
    if (A.ui) await p.screenshot({ path: `${out}/${name}-${q}.jpg`, type: 'jpeg', quality: 90 });
    else if (url) fs.writeFileSync(`${out}/${name}-${q}.jpg`, Buffer.from(url.split(',')[1], 'base64'));
  }
  console.log(q, ch, errs.length ? [...new Set(errs)].slice(0, 4).join(' | ') : 'ok');
  await b.close();
}
process.exit(0);
