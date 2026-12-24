// Two headless browsers in one room: checks that each sees the other's turtle move.
//   npm run build && (npx wrangler dev -c wrangler.next.jsonc --port 8787 &) && node tools/coop-test.mjs
import puppeteer from 'puppeteer-core';
const base = process.argv[2] || 'http://localhost:8787';
const room = 'test' + Math.random().toString(36).slice(2, 8);
const launch = () => puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new',
  args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--window-size=960,600', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'],
  defaultViewport: { width: 960, height: 600 }, protocolTimeout: 240000,
});
const A = await launch(), B = await launch();
const open = async (br, pid, sp) => { const p = await br.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(String(e))); await p.goto(`${base}/?ch=1&nolock&q=low&room=${room}&pid=${pid}&sp=${sp}`); await p.waitForFunction(() => window.game && game.chapter && game.net && game.net.status === 'open', { timeout: 60000 }); return { p, errs }; };
const a = await open(A, 'alpha', 'loggerhead'), b = await open(B, 'bravo', 'green');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
await wait(1500);
const peek = (pg) => pg.p.evaluate(() => ({ slot: game.net.slot, host: game.net.host, players: game.players.map((q) => ({ remote: !!q.remote, sp: q.species.id, x: +q.pos.x.toFixed(2), z: +q.pos.z.toFixed(2), vis: q.visible })), status: game.net.status, rtt: game.net.rtt, errs: (window.__errs || []).slice(0, 5) }));
console.log('A', JSON.stringify(await peek(a)));
console.log('B', JSON.stringify(await peek(b)));
// A walks; B should see her move
await a.p.evaluate(() => { game.input.keys.add('KeyW'); });
await wait(4000);
const a2 = await peek(a), b2 = await peek(b);
console.log('A after walk', JSON.stringify(a2.players[0]));
console.log('B sees A at ', JSON.stringify(b2.players.find((q) => q.remote)));
const dz = Math.abs(a2.players[0].z - b2.players.find((q) => q.remote).z);
// B reloads: rejoin in the same seat
await b.p.reload(); await b.p.waitForFunction(() => window.game && game.chapter && game.net && game.net.status === 'open', { timeout: 60000 }); await wait(1500);
const b3 = await peek(b), a3 = await peek(a);
console.log('B after reload', JSON.stringify(b3));
console.log('A after B reload', JSON.stringify(a3.players.map((q) => q.remote)));
console.log(dz < 1.5 && b3.players.length === 2 && a3.players.length === 2 && b3.slot === 1 ? 'PASS' : 'FAIL', 'dz', dz.toFixed(2), 'page errors', a.errs.concat(b.errs).slice(0, 3));
await A.close(); await B.close();
