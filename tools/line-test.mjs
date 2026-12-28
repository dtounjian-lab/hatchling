// The room's line by itself, no picture: two players of src/net/net.js against a real local room server, over a line that lags, stalls,
// is cut and goes dead. Every word that counts must arrive once, in order, and both must end up with the same room.
//   npx wrangler dev -c wrangler.next.jsonc --port 8787 &   node tools/line-test.mjs http://localhost:8787 [ms]
import { WebSocket } from 'ws';
import { poorLine } from './lag.mjs';
const target = process.argv[2] || 'http://localhost:8787', ms = +(process.argv[3] || 150), PORT = 8798;
const wait = (t) => new Promise((r) => setTimeout(r, t)); let failed = 0;
const check = (n, ok, info = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${info !== '' ? `  (${info})` : ''}`); };
const store = {}; globalThis.WebSocket = WebSocket;
globalThis.window = { addEventListener() {} }; globalThis.document = { addEventListener() {}, hidden: false };
globalThis.sessionStorage = { getItem: (k) => store[k] || null, setItem: (k, v) => { store[k] = v; } };
globalThis.location = { search: `?net=ws://localhost:${PORT}`, protocol: 'http:', host: 'x', href: 'http://x/' };
const { Net } = await import('../src/net/net.js');
const line = await poorLine(PORT, target, { ms, uneven: 0.4, loss: 0.01 });
const room = 'line' + Math.random().toString(36).slice(2, 8);
const P = (pid) => ({ pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0, roll: 0, growth: 0, stroke: 0, amp: 0, glide: 0, aimYaw: 0, aimPitch: 0, mode: 'swim', visible: true, alive: true, game: { state: 'play', chapterIndex: 1 } });
const make = (pid) => { const n = new Net({}); Object.defineProperty(n, 'pid', { get: () => pid }); n.got = []; n.log = []; n.states = 0;
  n.on.ev = (k, d) => { if (k === 'x') n.got.push(d.i); }; n.on.join = (s) => n.log.push(`join ${s}`); n.on.leave = (s, l) => n.log.push(`leave ${s} ${l ? 'lost' : 'bye'}`); n.on.status = (s) => n.log.push(s); n.on.state = () => n.states++;
  const p = P(pid); n.loop = setInterval(() => n.update(0.033, p), 33); return n; };
const a = make('alpha'), b = make('bravo'); a.connect(room, { name: 'A' }); await wait(700); b.connect(room, { name: 'B' }); await wait(1800);
check('both in the room, one leads', a.active && b.active && a.isHost && !b.isHost && a.peers.size === 1 && b.peers.size === 1);
check('the same clock', Math.abs(a.now() - b.now()) < ms * 0.35 + 8, `${Math.round(a.now() - b.now())} ms apart`);
let i = 0, on = true; const talk = (async () => { while (on) { i++; a.event('x', { i }); b.event('x', { i }); if (i % 5 === 0) { a.addShared('found', `a${i}`); b.addShared('found', `b${i}`); } await wait(80); } })();
await wait(2500); a.log.length = b.log.length = 0;
line.stall('alpha', 2500); await wait(4000); check('a stall of 2.5 s: nobody is out', !a.log.length && !b.log.length, a.log.concat(b.log).join());
line.cut('alpha'); await wait(2500); check('cut: back by itself', a.active && a.drops === 1 && b.peers.size === 1, a.log.concat(['|'], b.log).join()); a.log.length = b.log.length = 0;
line.off('bravo', 4000); await wait(9500); check('no network for 4 s, without a word: back by itself', b.active && b.drops === 1 && a.peers.size === 1, a.log.concat(['|'], b.log).join()); a.log.length = b.log.length = 0;
const T0 = Date.now(); line.off('alpha', 14000); let told = 0; b.on.leave = (s, l) => { told = told || Date.now() - T0; b.log.push(`leave ${s} ${l ? 'lost' : 'bye'}`); }; await wait(12500);
check('the other one is told, and leads now', !b.peers.size && b.isHost, `${(told / 1000).toFixed(1)} s, ${b.log.join()}`);
b.setShared({ pr: { n: 3, seed: 7, res: 'b' } }); a.setShared({ pr: { n: 3, seed: 7, res: 'a' } }); await wait(9000); check('back after 14 s, and the first one leads again', a.active && a.isHost && !b.isHost && b.peers.size === 1, a.log.concat(['|'], b.log).join());
on = false; await talk; await wait(1500);
const whole = (g) => g.length === i && g.every((v, k) => v === k + 1);
check('every word arrived once and in order, a to b', whole(b.got), `${b.got.length} of ${i}`); check('and b to a', whole(a.got), `${a.got.length} of ${i}`);
check('nothing is waiting any more', !a.out.length && !b.out.length, `${a.out.length} ${b.out.length}`);
const fa = [...(a.shared.found || [])].sort().join(), fb = [...(b.shared.found || [])].sort().join(); check('both have every find', fa === fb && a.shared.found.length === Math.floor(i / 5) * 2, `${a.shared.found.length} ${b.shared.found.length} of ${Math.floor(i / 5) * 2}`);
check('both have the same winner', a.shared.pr.res === b.shared.pr.res, `${a.shared.pr.res} ${b.shared.pr.res}`);
a.close(); await wait(ms + 400); check('a goodbye is a goodbye', b.log[b.log.length - 1] === 'leave 0 bye', b.log.join());
// The friend goes on talking while she comes back, also in the moment between the line and her hello: what she missed comes first
{
  const R = 'back' + Math.random().toString(36).slice(2, 8), raw = (pid, s) => new Promise((ok) => { const w = new WebSocket(`${target.replace(/^http/, 'ws')}/room/${R}/ws?pid=${pid}&s=${s}`); w.words = []; w.on('message', (d) => { const m = d.toString(); if (m[0] === '{') w.words.push(JSON.parse(m)); }); w.on('open', () => ok(w)); w.on('error', () => ok(null)); });
  const one = await raw('one', 'p1'), two = await raw('two', 'p2'), hi = (w, more = {}) => w.send(JSON.stringify({ t: 'hello', name: 'x', species: 'green', ...more })); hi(one); hi(two); await wait(300);
  let n = 0; const say = (k) => { for (let q = 0; q < k; q++) one.send(JSON.stringify({ t: 'ev', kind: 'x', data: { i: ++n }, i: n })); }, heard = (w) => w.words.filter((m) => m.t === 'ev' && m.r);
  say(3); await wait(200); const h = heard(two), last = h[h.length - 1]; two.terminate(); await wait(300); say(4); await wait(200);
  const back = await raw('two', 'p2'); say(3); await wait(300); hi(back, { e: last.r[0], got: last.r[1] }); say(2); await wait(500); say(1); await wait(200);
  const got = heard(back).map((m) => m.data.i); check('what she missed comes before what is new', got.join() === '4,5,6,7,8,9,10,11,12,13', got.join()); one.close(1000); back.close(1000);
}
line.close(); console.log(failed ? `${failed} FAILED` : 'ALL PASS'); process.exit(failed ? 1 : 0);
