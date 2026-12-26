// the change from moonlight to sunrise: mean colour of sky, sea line and sand at every half minute of sky time; prints jumps
//   node tools/turn.mjs --max 12 node tools/dawn.mjs http://localhost:4271 low
import puppeteer from 'puppeteer-core';
const [base, q] = process.argv.slice(2);
const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', protocolTimeout: 600000, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--window-size=900,520', '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'], defaultViewport: { width: 900, height: 520, deviceScaleFactor: 1 } });
const p = await b.newPage(); p.on('pageerror', (e) => console.log('ERR', String(e).slice(0, 200)));
await p.goto(`${base}/?ch=1&nolock&mute&fresh&q=${q}&begin=moon`, { waitUntil: 'load' });
await p.waitForFunction(() => window.game && game.state === 'play' && game.chapter && !game.frozen && game.warmed, { timeout: 240000, polling: 100 });
const r = await p.evaluate(async () => {
  const G = game, P = G.player, V = P.pos.clone().constructor; G.trying = true; const ms0 = G.skyClock.ms, rows = [];
  for (const yaw of [Math.PI, 0]) {
    P.placeAt(new V(1.5, 0.9, 22), yaw, 'land'); P.aimPitch = 0.12; P.control = false; G.rig.snap(P);
    G.skyClock.ms = ms0; G.skyClock.refresh(); G.atmos.grade.cut = 2; G.skyfx.cutCube();
    const c = document.createElement('canvas'); c.width = 40; c.height = 24; const x = c.getContext('2d', { willReadFrequently: true });
    let prev = null;
    // (6x: half a minute of sky is five seconds of play)
    for (let m = 0; m <= 48; m += 0.5) {
      for (let i = 0; i < 25; i++) { P.invuln = 999; P.aimYaw = yaw; P.aimPitch = 0.12; G.skyClock.ms = ms0 + (m - 0.5 + (i + 1) / 50) * 60e3; G.skyClock.refresh(); G.step(0.2); }
      G.post.render(1 / 60); x.drawImage(G.renderer.domElement, 0, 0, 40, 24);
      const d = x.getImageData(0, 0, 40, 24).data, z = [0, 0, 0, 0, 0, 0], n = [0, 0];
      for (let j = 0; j < 24; j++) for (let i = 0; i < 40; i++) { const k = j < 9 ? 0 : j > 15 && (i < 10 || i > 30) ? 1 : -1; if (k < 0) continue; n[k]++; for (let c = 0; c < 3; c++) z[k * 3 + c] += d[(j * 40 + i) * 4 + c]; }
      const v = z.map((a, i) => a / n[i < 3 ? 0 : 1]);
      const jump = prev ? Math.max(...v.map((a, i) => Math.abs(a - prev[i]))) : 0;
      rows.push([yaw ? 'sea' : 'land', m, G.skyfx.info.sunEl.toFixed(1), v.map((a) => a.toFixed(0)).join(' '), jump.toFixed(1)]); prev = v;
    }
  }
  return rows;
});
for (const x of r) if (x[1] % 3 === 0 || +x[4] > 7) console.log(x.join('  |  '));
await b.close();
