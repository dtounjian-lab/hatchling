// How evenly does the other turtle move over a poor line? One window swims with real keys (straight on, turns, dashes), the other
// one writes down in every frame where it draws her.   node tools/turn.mjs node tools/line-smooth.mjs <base with room server> [80,150,300] [port]
import puppeteer from 'puppeteer-core';
import { poorLine } from './lag.mjs';
const target = process.argv[2] || 'http://localhost:8787', list = (process.argv[3] || '80,150,300').split(',').map(Number), port = +(process.argv[4] || 8798), base = `http://localhost:${port}`;
const wait = (ms) => new Promise((r) => setTimeout(r, ms)), open_ = []; process.on('exit', () => { for (const b of open_) { try { b.process().kill(); } catch (e) { /* closed */ } } });
const launch = async () => { const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', protocolTimeout: 300000, defaultViewport: { width: 640, height: 400 },
  args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--window-size=640,400', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] }); open_.push(b); return b; };
const line = await poorLine(port, target, { ms: list[0], uneven: 0.5, loss: 0.01 }), room = 'smo' + Math.random().toString(36).slice(2, 8);
const page = async (pid) => { const p = await (await launch()).newPage(); await p.goto(`${base}/?ch=3&g=0.6&nolock&mute&q=low&room=${room}&pid=${pid}`); await p.waitForFunction(() => window.game && game.chapter && !game.frozen && game.net.status === 'open', { timeout: 120000 }); return p; };
const A = await page('alpha'), B = await page('bravo'); await wait(2500);
for (const p of [A, B]) await p.evaluate(() => { game.sys.sharks = false; game.sys.currents = false; });
for (const ms of list) {
  line.set({ ms }); await wait(5000);
  await A.evaluate(() => { const P = game.player; P.placeAt(P.pos.clone().set(0, -9, -640), 0, 'swim'); P.breath = 1; }); await B.evaluate(() => { const P = game.player; P.placeAt(P.pos.clone().set(25, -9, -620), 0, 'swim'); }); await wait(1500);
  const rec = (p, remote) => p.evaluate((remote) => new Promise((res) => { const z = [], t0 = performance.now(); const f = (t) => { const r = remote ? game.players.find((q) => q.remote) : game.player; game.player.breath = 1; if (r) z.push([t, r.pos.x, r.pos.y, r.pos.z, r.yaw]); if (performance.now() - t0 < 16000) requestAnimationFrame(f); else res(z); }; requestAnimationFrame(f); }), remote);
  const ra = rec(A, false), rb = rec(B, true);
  const K = A.keyboard; await K.down('KeyW'); await wait(2500); await K.down('KeyA'); await wait(1200); await K.up('KeyA'); await K.press('ShiftLeft', { delay: 120 }); await wait(2000); await K.down('KeyD'); await wait(1500); await K.up('KeyD'); await wait(1500); await K.press('ShiftLeft', { delay: 120 }); await wait(2500); await K.up('KeyW'); await wait(2000); await K.down('KeyW'); await wait(1600); await K.up('KeyW');
  const a = await ra, b = await rb;
  // speed from frame to frame, and how much it changes from one frame to the next (units a second)
  const V = (z) => z.slice(1).map((q, i) => { const p = z[i], dt = Math.max(0.004, (q[0] - p[0]) / 1000); return Math.hypot(q[1] - p[1], q[2] - p[2], q[3] - p[3]) / dt; });
  const va = V(a), vb = V(b), D = (v) => v.slice(1).map((x, i) => Math.abs(x - v[i])).sort((x, y) => x - y), pc = (v, k) => v[Math.min(v.length - 1, Math.floor(v.length * k))], top = Math.max(...va), da = D(va), db = D(vb);
  const L = await B.evaluate(() => { const r = game.players.find((q) => q.remote); return r ? [Math.round(r.delay || 110), Math.round(r.stale * 1000)] : null; });
  console.log(`${String(ms).padStart(3)} ms: her own top speed ${top.toFixed(1)}, drawn there ${Math.max(...vb).toFixed(1)}; change of speed from frame to frame p95 ${pc(da, 0.95).toFixed(2)} -> ${pc(db, 0.95).toFixed(2)}, p99.5 ${pc(da, 0.995).toFixed(2)} -> ${pc(db, 0.995).toFixed(2)}; frames with a jump (more than 1.6 of her top speed) ${vb.filter((v) => v > top * 1.6).length} of ${vb.length}; drawn ${L && L[0]} ms in the past`);
}
line.close(); process.exit(0);
