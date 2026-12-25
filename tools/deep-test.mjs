// The deep for two: both windows must have the same beats at the same moments and the same animals in the same places;
// if only one of them is down there she gets it all by herself; and the find of the one shows on the other's side too.
//   npm run build && (npx wrangler dev -c wrangler.next.jsonc --port 8793 &) && node tools/turn.mjs node tools/deep-test.mjs http://localhost:8793
import puppeteer from 'puppeteer-core';
const base = process.argv[2] || 'http://localhost:8793', long = +process.argv[3] || 105; // (seconds they stay down together)
const open_ = []; process.on('exit', () => { for (const b of open_) { try { b.process().kill(); } catch (e) { /* closed already */ } } });
const launch = async () => { const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--window-size=640,400', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], defaultViewport: { width: 640, height: 400 }, protocolTimeout: 600000 }); open_.push(b); return b; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms)); let failed = 0;
const check = (name, ok, info = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${info ? '  (' + info + ')' : ''}`); };
const room = 'deep' + Math.random().toString(36).slice(2, 8), errs = [];
const page = async (pid, sp) => { const p = await (await launch()).newPage(); p.on('pageerror', (e) => errs.push(pid + ' ' + String(e).slice(0, 200))); await p.goto(`${base}/?ch=3&nolock&mute&q=low&room=${room}&pid=${pid}&sp=${sp}`); return p; };
const up_ = (p) => p.waitForFunction(() => window.game && game.chapter && game.state === 'play' && game.net && game.net.status === 'open' && game.travelTo === null && game.deep.place.ready, { timeout: 120000 });
// (one after the other, as people do: the first one out draws the life for both)
const a = await page('alpha', 'loggerhead'); await up_(a); const b = await page('bravo', 'green'); await up_(b);
await wait(2500); { const l = await Promise.all([a, b].map((p) => p.evaluate(() => game.skySeed ?? null))); check('both live the same life', l[0] !== null && l[0] === l[1], l.join(' ')); }
// hold her somewhere, and write down in every frame what is on and where it is
const hold = (p, x, y, z) => p.evaluate((x, y, z) => {
  const P = game.player, D = game.deep, V = P.pos.constructor; P.growth = 0.85; P.invuln = 9999; P.breath = 1; clearInterval(window.keep);
  P.placeAt(new V(x, y, z), Math.PI, 'swim'); P.control = false; window.keep = setInterval(() => { P.pos.set(x, y, z); P.vel.set(0, 0, 0); P.breath = 1; P.aimYaw = P.yaw = Math.PI; }, 16);
  if (!window.rec) { window.rec = []; const u = D.run.bind(D); D.run = (dt, t) => { u(dt, t); const B = D.beat; if (B && B.k === 'show') { const m = { squid: D.squid.mesh, goblin: D.shark.mesh, gulper: D.eel.mesh, legend: D.legend.mesh }[B.what]; rec.push([t, B.what, ...(m ? m.position.toArray() : [D.siphon.u.uTrain.value.x, 0, 0])]); } }; }
}, x, y, z);
const log = (p, from = 0) => p.evaluate((from) => game.deep.log.filter((l) => l.t >= from).map((l) => [l.k, l.what, l.t]), from);
const time = (p) => p.evaluate(() => game.time);
await hold(a, 10, -170, -1112); await hold(b, 14, -171, -1111); await wait(long * 1000);
const la = await log(a), lb = await log(b), str = (l) => l.map((x) => x[1] + '@' + x[2]).join(' ');
console.log('A', str(la)); console.log('B', str(lb));
const n = Math.min(la.length, lb.length); check('the same beats at the same moments', n >= 4 && str(la.slice(1, n)) === str(lb.slice(lb.length - la.length + 1).slice(0, n - 1)) || (n >= 4 && la.filter((x) => lb.some((y) => y[1] === x[1] && y[2] === x[2])).length >= la.length - 1), `${la.length} and ${lb.length}`);
const ra = await a.evaluate(() => rec), rb = await b.evaluate(() => rec); let worst = 0, k = 0, far = 0;
for (const r of ra) { while (k < rb.length - 1 && rb[k + 1][0] <= r[0]) k++; const p = rb[k], q = rb[k + 1]; if (!q || p[1] !== r[1] || q[1] !== r[1] || r[0] < p[0]) continue; const w = (r[0] - p[0]) / Math.max(1e-6, q[0] - p[0]); worst = Math.max(worst, Math.hypot(...[2, 3, 4].map((i) => p[i] + (q[i] - p[i]) * w - r[i]))); far++; }
check('the animals are in the same places', far > 60 && worst < 0.4, `${far} frames, at most ${worst.toFixed(2)} units apart`);
// one goes up: the other goes on by herself, whoever was the host
const host = await a.evaluate(() => game.net.isHost); const [up, down] = host ? [a, b] : [b, a];
await hold(up, 10, -20, -1000); let t = await time(down); for (let i = 0; i < 45 && !(await log(down, t)).some((l) => l[0] === 'show'); i++) await wait(2000);
const alone = await log(down, t);
check('alone below, she gets it all by herself', alone.some((l) => l[0] === 'show'), str(alone));
check('and the one above has left it: her music and water are back', await up.evaluate(() => !game.deep.isDown && game.audio.hush < 0.1));
// she takes the find
await down.evaluate(() => { clearInterval(window.keep); const F = game.deep.find, P = game.player; window.keep = setInterval(() => { P.pos.copy(F.mesh.position); P.vel.set(0, 0, 0); P.breath = 1; if (F.phase !== 'lie') clearInterval(window.keep); }, 16); }); await wait(5000);
const f = await down.evaluate(() => ({ found: game.deep.notes.found, id: game.deep.find.id, n: game.treasures.count(game.deep.find.id) })), g = await up.evaluate(() => ({ leg: game.deep.place.legWant, id: game.deep.find.id }));
check('the find goes into the chest, and it is the same one in both windows', f.found && f.n > 0 && f.id === g.id && g.leg === 1, JSON.stringify([f, g]));
check('no errors', !errs.length, errs.slice(0, 3).join(' | '));
console.log(failed ? `${failed} failed` : 'all well'); process.exit(failed ? 1 : 0);
