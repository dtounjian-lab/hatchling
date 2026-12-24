// The room's own records (src/net/home.js, worker homeOp), without a browser: two sockets in one room.
//   node tools/home-test.mjs http://localhost:8787
const base = process.argv[2].replace(/^http/, 'ws'), room = 'home' + Math.random().toString(36).slice(2, 8);
let failed = 0; const check = (n, ok, i = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${i ? `  (${i})` : ''}`); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const join = (pid) => new Promise((res) => { const ws = new WebSocket(`${base}/room/${room}/ws?pid=${pid}`), c = { ws, log: [], d: null, send: (o) => ws.send(JSON.stringify(o)) }; ws.onopen = () => c.send({ t: 'hello', name: pid, species: 'green' }); ws.onmessage = (e) => { let m; try { m = JSON.parse(e.data); } catch (x) { return; } if (m.t !== 'h') return; c.log.push(m); if (m.all) { c.d = m.d; res(c); } else if (m.d) for (const k in m.d) { if (m.d[k] === null) delete c.d[k]; else c.d[k] = m.d[k]; } }; });
const a = await join('alpha'), b = await join('bravo');
for (let i = 0; i < 20; i++) { a.send({ t: 'h', ops: [['add', 'sweep.0', 1]], n: i }); b.send({ t: 'h', ops: [['add', 'sweep.0', 1]], n: i }); }
await wait(500); check('two counting at once both count', a.d['sweep.0'] === 40 && b.d['sweep.0'] === 40, a.d['sweep.0']);
for (const c of [a, b]) c.send({ t: 'h', id: 'prize:1', ops: [['add', 'finds', 1]], n: 99 });
await wait(300); check('a prize is given once', a.d.finds === 1 && b.d.finds === 1);
a.send({ t: 'h', ops: [['set', 'cove.x', { k: 'conch', x: 1.5 }]], n: 100 }); await wait(200);
a.log.length = 0; b.log.length = 0; for (const c of [a, b]) c.send({ t: 'h', ops: [['take', 'cove.x']], n: 101 });
await wait(300); const g = [a, b].map((c) => c.log.find((m) => m.n === 101 && 'got' in m)?.got || null); check('one thing is taken by one', g.filter(Boolean).length === 1 && !a.d['cove.x'] && !b.d['cove.x'], JSON.stringify(g));
const pic = 'x'.repeat(30000); a.send({ t: 'h', ops: [['set', 'pic.1', pic]], n: 102 }); await wait(300); b.log.length = 0; b.send({ t: 'h', get: 'pic.1', n: 103 }); await wait(300);
check('a picture is kept, and only sent when asked for', !('pic.1' in b.d) && b.log.find((m) => m.n === 103)?.v === pic);
a.send({ t: 'h', ops: [['set', 'big', 'y'.repeat(3000)], ['set', 'bad key!', 1], ['set', 'once.z', 1], ['add', 'nan', 'x']], n: 104 }); await wait(200); check('nonsense is left out', !('big' in a.d) && !('bad key!' in a.d) && !('once.z' in a.d) && !('nan' in a.d));
a.send({ t: 'h', ops: [['set', 'swap', 1]], n: 105 }); a.send({ t: 'h', ops: [['take', 'swap'], ['set', 'swap', 2]], n: 106 }); await wait(200); check('taken and put again in one go', a.d.swap === 2);
for (let i = 0; i < 420; i++) a.send({ t: 'h', id: `day:${i}`, ops: [['add', 'days', 1]], n: 0 }); await wait(2500); a.send({ t: 'h', ops: [['set', 'late', 1]], n: 107 }); await wait(300); check('hundreds of prizes leave room for things', a.d.days === 420 && a.d.late === 1, a.d.days);
a.ws.close(); b.ws.close(); await wait(600); const c = await join('alpha'); check('it is all there after both have left', c.d['sweep.0'] === 40 && c.d.finds === 1 && c.d.swap === 2 && !('once.prize:1' in c.d));
c.ws.close(); console.log(failed ? `${failed} FAILED` : 'ALL PASS'); process.exit(failed ? 1 : 0);
