// A poor line, pretended: stands between the browsers and a local room server, passes the page on as it is and holds back what
// goes over the room's socket. So any test for two can be played as if over the real internet:
//   node tools/lag.mjs 8797 http://localhost:8787 [ms from one player to the other] [how uneven, 0..1]
//   node tools/play-test.mjs http://localhost:8797 race pair
// ms: from one window to the other (half of it to the room, half back). Uneven: each word takes up to that much longer or
// shorter, and now and then one is lost and said again (a quarter of a second in which nothing gets through), in order, as TCP does it.
// While it runs: curl "localhost:8797/__lag?ms=300&uneven=0.5", ?who=<pid>&stall=3000 (nothing passes, then all of it at once),
// ?who=<pid>&off=8000 (no network: the old line is dead without a word, no new one until then), ?who=<pid>&cut=1 (hung up).
// In a test: import { poorLine } from './lag.mjs'; const line = await poorLine(8797, 'http://localhost:8787', { ms: 150 }); line.off('alpha', 8000)
import http from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';

export async function poorLine(port, target, { ms = 150, uneven = 0.4, loss = 0.004 } = {}) {
  const S = { ms, uneven, loss, off: new Map(), stall: new Map(), lines: new Set(), log: [] };
  const T = new URL(target);
  const server = http.createServer((q, r) => {
    const u = new URL(q.url, 'http://x');
    if (u.pathname === '/__lag') {
      const g = (k) => u.searchParams.get(k), who = g('who') || '*';
      if (g('ms')) S.ms = +g('ms'); if (g('uneven')) S.uneven = +g('uneven'); if (g('loss')) S.loss = +g('loss');
      if (g('stall')) api.stall(who, +g('stall')); if (g('off')) api.off(who, +g('off')); if (g('cut')) api.cut(who);
      r.end(JSON.stringify({ ms: S.ms, uneven: S.uneven, loss: S.loss, lines: [...S.lines].map((l) => l.pid) })); return;
    }
    const p = http.request({ hostname: T.hostname, port: T.port, path: q.url, method: q.method, headers: { ...q.headers, host: T.host } }, (a) => { r.writeHead(a.statusCode, a.headers); a.pipe(r); });
    p.on('error', () => { r.statusCode = 502; r.end(); }); q.pipe(p);
  });
  const wss = new WebSocketServer({ noServer: true });
  const until = (map, pid) => Math.max(map.get(pid) || 0, map.get('*') || 0);
  server.on('upgrade', (q, sock, head) => {
    const pid = new URL(q.url, 'http://x').searchParams.get('pid') || '';
    if (until(S.off, pid) > Date.now()) { sock.destroy(); return; }
    wss.handleUpgrade(q, sock, head, (ws) => {
      const up = new WebSocket(`${target.replace(/^http/, 'ws')}${q.url}`), L = { pid, ws, up, dead: false };
      S.lines.add(L);
      // one direction: every word keeps its place in the row
      const way = (from, to) => {
        const row = []; let last = 0, timer = null;
        const run = () => {
          timer = null; const now = Date.now(), hold = until(S.stall, pid);
          if (L.dead) return;
          if (hold > now) { timer = setTimeout(run, hold - now + 1); return; }
          while (row.length && row[0].at <= now) { const m = row.shift(); if (m.close) { try { to.close(m.code >= 1000 && m.code < 5000 && ![1004, 1005, 1006].includes(m.code) ? m.code : 1000, m.why); } catch (e) { /* closed */ } } else if (to.readyState === 1) to.send(m.d); }
          if (row.length) timer = setTimeout(run, Math.max(1, row[0].at - Date.now()));
        };
        const put = (m) => { const leg = (S.ms / 2) * (1 + (Math.random() * 2 - 1) * S.uneven) + (Math.random() < S.loss ? 250 : 0); m.at = last = Math.max(last, Date.now() + leg); row.push(m); if (!timer) timer = setTimeout(run, Math.max(1, row[0].at - Date.now())); };
        from.on('message', (d, bin) => { if (!L.dead && until(S.off, pid) < Date.now()) put({ d: bin ? d : d.toString() }); });
        from.on('close', (code, why) => { if (!L.dead) put({ close: 1, code, why: why.toString() }); });
        from.on('error', () => {});
        return run;
      };
      const wait = []; ws.on('message', (d) => { if (up.readyState === 0) wait.push(d.toString()); });
      up.on('open', () => { for (const d of wait) up.send(d); way(ws, up); });
      way(up, ws);
      ws.on('close', () => setTimeout(() => S.lines.delete(L), 1000)); up.on('unexpected-response', () => ws.terminate()); up.on('error', () => { if (!L.dead) ws.terminate(); });
    });
  });
  const each = (who, fn) => { for (const l of [...S.lines]) if (who === '*' || l.pid === who) fn(l); };
  const api = {
    set(o) { Object.assign(S, o); },
    stall(who, t) { S.stall.set(who, Date.now() + t); },
    off(who, t) { S.off.set(who, Date.now() + t); each(who, (l) => { l.dead = true; }); }, // (dead without a word: neither end is told)
    cut(who) { each(who, (l) => { l.dead = true; l.ws.terminate(); l.up.terminate(); S.lines.delete(l); }); },
    close() { each('*', (l) => { l.ws.terminate(); l.up.terminate(); }); server.close(); },
    get state() { return S; },
  };
  await new Promise((r) => server.listen(port, r));
  return api;
}

if (process.argv[1] && process.argv[1].endsWith('lag.mjs')) {
  const [port = 8797, target = 'http://localhost:8787', ms = 150, uneven = 0.4] = process.argv.slice(2);
  await poorLine(+port, target, { ms: +ms, uneven: +uneven });
  console.log(`a poor line on ${port}: ${ms} ms, uneven ${uneven}`);
}
