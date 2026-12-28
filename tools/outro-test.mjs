// The last wave (play/outroPlan.js) in node: whatever the seed, the nest and the calls, enough of them reach the sea, nobody is ever run over, and it ends.
//   node tools/outro-test.mjs [--plans 100000] [--runs 400]
// With --base http://localhost:5173 the game itself is asked too: Low and High (--q, --site 0 to 4, --out for pictures), or with --two two windows and one story
// (that needs the room server: npm run build, then npx wrangler dev -c wrangler.next.jsonc --port 8787)
import { plan, waveOf, Run, QUAD, STEP } from '../src/play/outroPlan.js';
import { SITES, places } from '../src/play/clutch.js';
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i < 0 ? d : process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : true; };
let bad = 0; const ok = (what, yes, note = '') => { if (!yes) bad++; console.log(`${yes ? 'ok  ' : 'FAIL'} ${what}${note !== '' ? `  (${note})` : ''}`); };

// ---- the fates
{
  let least = 1, most = 0, worst = null, sum = 0; const N = +arg('plans', 100000), seen = { gull: 1e9, crab: 1e9, wrong: 1e9, near: 1e9 };
  for (let s = 1; s <= N; s++) { const n = 40 + (s % 25), P = plan(s * 13 + 1, n), lost = P.kids.filter((k) => k.fate === 'gull' || k.fate === 'crab').length, a = (n - lost) / n; sum += a; if (a < least) { least = a; worst = [s, n, lost]; } most = Math.max(most, a); seen.gull = Math.min(seen.gull, P.kids.filter((k) => k.fate === 'gull').length); seen.crab = Math.min(seen.crab, P.kids.filter((k) => k.fate === 'crab').length); seen.wrong = Math.min(seen.wrong, P.kids.filter((k) => k.fate === 'stray' || k.fate === 'last').length); seen.near = Math.min(seen.near, P.kids.filter((k) => k.near).length); }
  ok(`${N} plans: at least 85 in 100 are meant to arrive`, least >= 0.85, `least ${(least * 100).toFixed(1)}, most ${(most * 100).toFixed(1)}, on average ${((sum / N) * 100).toFixed(1)}, worst ${worst}`);
  ok('every one of them has a gull, a crab, some that stray and some that are missed', seen.gull >= 1 && seen.crab >= 1 && seen.wrong >= 4 && seen.near >= 3, JSON.stringify(seen));
  ok('the wave is 40 to 64 of them', waveOf(20) === 40 && waveOf(160) === 64 && waveOf(90) === 54, `${waveOf(70 * 0.66)} from the smallest nest`);
}

// ---- the run, with everything that stands on a beach
const wheels = (r) => { const q = r.quadAt(r.t); if (!q) return []; const S = r.S, out = []; for (const a of [-1, 1]) for (const b of [-1, 1]) out.push([q.x + a * QUAD.base * S, q.z + b * QUAD.track * S]); return out; };
const go = (o) => {
  const r = new Run(o), S = o.quad ? o.quad.scale : 0; let wheel = 9, board = 9, near = 9;
  while (!r.done && r.t < 100) { r.step(); for (const k of r.kids) { if (k.st !== 'run' && k.st !== 'duck' && k.st !== 'stray') continue; for (const [x, z] of wheels(r)) { const d = Math.hypot(Math.max(0, Math.abs(k.x - x) - 0.31 * S), Math.max(0, Math.abs(k.z - z) - QUAD.tire * S)); wheel = Math.min(wheel, d); } const b = r.boardAt(r.t); if (b) board = Math.min(board, Math.hypot(Math.max(0, Math.abs(k.x - b.x) - 0.61 * o.skim.scale), Math.max(0, Math.abs(k.z - b.z) - 0.26 * o.skim.scale))); } void near; }
  return { r, wheel, board };
};
{
  const M = +arg('runs', 400), T = [], wheel = [], board = []; let least = 1, open = 0, differ = 0, braves = 0, wets = 0, gulls = 0, crabs = 0, turned = 0, late = 0, calls = 0; const worst = {};
  for (let s = 1; s <= M; s++) {
    const all = places(s * 7, ['dunes', 'beach', 'low', 'log', 'oats'][s % 5]), N = all[s % 5], rnd = plan(s, 40).kids, burrows = Array.from({ length: 12 }, (_, i) => ({ x: -40 + ((i * 37 + s * 11) % 80), z: 12 + ((i * 17 + s * 5) % 34) })), stones = Array.from({ length: 40 }, (_, i) => ({ x: rnd[i].lane * 4, z: 4 + (rnd[i].w * 0.6), r: 0.25 + (rnd[i].w % 7) * 0.12, h: (rnd[i].w % 3) * 0.4 }));
    const o = { seed: s * 101, n: 40 + ((s * 3) % 25), nest: { x: N.x, z: N.z - 1.5 }, lamp: { x: N.x + ((s * 13) % 60) - 30, z: 82 }, burrows, stones, quad: s % 9 ? { scale: 2.5, speed: 10.4, half: 72 } : null, skim: s % 9 ? { scale: 2.5 } : null };
    if (s % 2) { o.calls = []; for (let k = 200; k < 1500; k += 31) for (const by of s % 4 === 1 ? [0, 1] : [0]) { o.calls.push({ k, x: N.x * 0.9, z: Math.max(4, N.z - (k - 150) / 30 * 3), by }); calls++; } }
    const a = go({ ...o, calls: o.calls && o.calls.map((c) => ({ ...c })) }), r = a.r; T.push(r.t); if (!r.done) open++; const share = r.reached / o.n; if (share < least) { least = share; worst.share = s; } if (r.reached + r.lost !== o.n) differ++; if (o.quad) { wheel.push([a.wheel, s]); board.push([a.board, s]); braves += r.brave.length > 0; wets += r.wet.length > 0; } gulls += r.kids.filter((k) => k.by === 'gull').length; crabs += r.kids.filter((k) => k.by === 'crab').length; turned += r.kids.filter((k) => k.turned).length; late = Math.max(late, r.last.when || 99);
    if (s <= 20) { const b = go({ ...o, calls: o.calls && o.calls.map((c) => ({ ...c })) }).r; if (JSON.stringify(b.kids.map((k) => [k.x, k.z, k.st])) !== JSON.stringify(r.kids.map((k) => [k.x, k.z, k.st]))) differ++; }
  }
  wheel.sort((a, b) => a[0] - b[0]); board.sort((a, b) => a[0] - b[0]); T.sort((a, b) => a - b); const Q = wheel.length;
  ok(`${M} runs: at least 85 in 100 are in the sea at the end`, least >= 0.85, `least ${(least * 100).toFixed(1)}, run ${worst.share}`);
  ok('every run ends, and everybody is counted', !open && !differ, `${open} still open, ${differ} do not add up, ${calls} calls`);
  ok('it is over within 75 seconds from every nest', T.at(-1) <= 75, `${T[0].toFixed(1)} to ${T.at(-1).toFixed(1)}, half of them by ${T[T.length >> 1].toFixed(1)}; the last one in after ${late.toFixed(1)} at the most`);
  ok('no wheel ever touches one of them, and all but one run in five hundred leave more than half a body between', wheel[0][0] >= 0.25 && wheel.filter((w) => w[0] < 0.55).length <= wheel.length / 500, `nearest ${wheel.slice(0, 4).map((w) => w[0].toFixed(2) + ' in run ' + w[1]).join(', ')}; half of them pass at ${wheel[Q >> 1][0].toFixed(2)}`);
  ok('nor a board', board[0][0] >= 0.6, `nearest ${board.slice(0, 4).map((w) => w[0].toFixed(2) + ' in run ' + w[1]).join(', ')}; half of them pass at ${board[Q >> 1][0].toFixed(2)}`);
  ok('somebody stands in the way of the machine and of the board', braves > Q * 0.9 && wets > Q * 0.8, `${braves} and ${wets} of ${Q}`);
  ok('gulls and crabs both take some, and everyone who strayed turns round', gulls > M * 2 && crabs > M * 0.5 && turned >= M * 4, `${(gulls / M).toFixed(1)} and ${(crabs / M).toFixed(1)} a run, ${(turned / M).toFixed(1)} turned`);
}

// ---- the game itself. Her nest is dug, filled and closed, and then the last wave runs in real time: what each picture costs, and whether the real
// beach with its driftwood, stones and burrows keeps what the numbers above promise. (Where it is measured on a machine that is busy with other work,
// only the numbers of the run count)
const base = arg('base', '');
if (base) {
  const { default: puppeteer } = await import('puppeteer-core'), wait = (ms) => new Promise((r) => setTimeout(r, ms)), out = arg('out', '');
  const open = async (url, w = 1440, h = 810) => {
    const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', protocolTimeout: 600000, defaultViewport: { width: w, height: h, deviceScaleFactor: +arg('dpr', 1) }, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] });
    process.on('exit', () => { try { b.process().kill(); } catch (e) { /* closed already */ } });
    const p = await b.newPage(), errs = []; p.on('pageerror', (e) => errs.push(String(e.stack || e).slice(0, 400))); p.on('console', (m) => { if (m.type() === 'error' && !/favicon|404/.test(m.text())) errs.push(m.text().slice(0, 300)); });
    await p.evaluateOnNewDocument(() => { const P = WebGL2RenderingContext.prototype, o = P.linkProgram; window.__links = 0; P.linkProgram = function (...a) { window.__links++; return o.apply(this, a); }; });
    await p.goto(url, { waitUntil: 'load' }); await p.waitForFunction(() => window.game && game.state === 'play' && game.chapterIndex === 7 && !game.frozen && game.warmed, { timeout: 240000, polling: 200 }); await wait(1500); return { b, p, errs };
  };
  // she stands at the place, and Space is held until the nest is closed. (fast: the clock is driven by hand)
  const nest = (w, i, fast) => w.p.evaluate(async (i, fast) => {
    const G = game, C = G.chapter, P = G.player, s = C.sites[i]; P.placeAt(new P.pos.constructor(s.x, 0, s.z - 2.2), 0, 'land'); G.input.keys.add('Space');
    const over = () => ['closed', 'done', 'finale'].includes(C.stage); if (fast) { G.trying = true; for (let k = 0; k < 60 * 120 && !over(); k++) { G.update(1 / 60); G.input.endFrame(); if (k % 30 === 0) await null; } G.trying = false; } else { const t = performance.now(); while (!over() && performance.now() - t < 100000) await new Promise((r) => setTimeout(r, 100)); }
    G.input.keys.delete('Space'); return { stage: C.stage, site: s.id, eggs: G.stats.eggs, hatched: G.stats.hatched, sum: G.stats.why.reduce((a, r) => a + r.n, 100), shells: G.stats.seashells || 0 };
  }, i, fast);
  const LOG = () => { const G = game, C = G.chapter, L = (window.__run = { at: {}, gaps: {}, shots: [], links0: window.__links }); let last = 0, shot = ''; const f = (ts) => { const O = C.outro; if (G.state !== 'play') return; requestAnimationFrame(f); const d = ts - last; last = ts; if (!O.on) return; if (O.shot !== shot) { shot = O.shot; L.shots.push(shot); } (L.gaps[shot] ||= []).push(d); const r = O.run, k = r.k - (r.k % 30); if (r.k >= 60 && r.k % 30 < 3 && !L.at[r.k]) L.at[r.k] = [r.reached, r.lost, +r.kids.reduce((a, q) => a + q.x + q.z, 0).toFixed(3)]; void k; }; requestAnimationFrame(f); };
  const END = () => ({ state: game.state, plan: game.chapter.plan, wave: game.stats.wave, arrived: game.stats.arrived, eggs: game.stats.eggs, hatched: game.stats.hatched, tile: [...document.querySelectorAll('#results *')].filter((e) => !e.children.length && /^\d+ of \d+$/.test(e.textContent.trim())).map((e) => e.textContent.trim()), run: window.__run, links: window.__links - window.__run.links0 });
  if (out) (await import('node:fs')).mkdirSync(out, { recursive: true });
  if (!arg('two', false)) for (const q of String(arg('q', 'low,high')).split(',')) {
    const w = await open(`${base}/?ch=7&nolock&mute&fresh&q=${q}&begin=moon&sp=loggerhead`), i = +arg('site', q === 'low' ? 0 : 3);
    // (teeth and shells right across her way back to the sea: none of them may be held up before the lens, or be counted, while the nights go by)
    const had = await w.p.evaluate((i) => { const G = game, s = G.chapter.sites[i], T = G.album.finds.teeth.filter((t) => !t.got).slice(0, 9), W = G.seashells, L = W.items.filter((t) => !t.got).slice(0, 9), F = G.parts.comb.show; T.forEach((t, k) => { t.x = s.x + (k - 4) * 0.5; t.z = s.z - 9; }); L.forEach((t, k) => { t.x = s.x + (k - 4) * 0.5; t.z = s.z - 11; });
      window.__held = 0; const h = W.hold, m = F.moment; W.hold = function (...a) { window.__held++; return h.apply(this, a); }; F.moment = function (...a) { window.__held++; return m.apply(this, a); }; return [T.length, L.length]; }, i);
    const n = await nest(w, i, true);
    ok(`${q}: her eggs are the sum of the reasons`, n.eggs === n.sum && n.eggs >= 70 && n.eggs <= 160, JSON.stringify(n));
    const real = await w.p.evaluate(async (M) => { const O = game.chapter.outro, S = game.chapter.sites, out = []; let R = null; const m = await import('/src/play/outroPlan.js').catch(() => null); R = m ? m.Run : null; if (!R) return null; for (const s of S) for (let k = 1; k <= M; k++) { const o = O.beach({ seed: k * 37 + 5, n: 40 + ((k * 7) % 25), x: s.x, z: s.z + 1 }), r = new R(o); let near = 9; while (!r.done && r.t < 90) { r.step(); const c = r.quadAt(r.t); if (c) for (const q of r.kids) if (q.st === 'run' || q.st === 'duck') for (const a of [-1, 1]) for (const b of [-1, 1]) near = Math.min(near, Math.hypot(Math.max(0, Math.abs(q.x - c.x - a * 0.64 * r.S) - 0.31 * r.S), Math.max(0, Math.abs(q.z - c.z - b * 0.47 * r.S) - 0.125 * r.S))); } out.push([s.id, k, r.reached / r.P.n, near, r.t, r.zq]); } return out; }, +arg('seeds', 24));
    if (real) { const by = (f) => real.slice().sort((a, b) => f(a) - f(b)), l = by((v) => v[2])[0], c = by((v) => v[3]), t = by((v) => -v[4])[0]; ok(`${q}: on the real beach, from all five places, ${real.length} runs keep it`, l[2] >= 0.85 && c[0][3] > 0.25 && t[4] < 75, `least ${(l[2] * 100).toFixed(1)} from ${l[0]}, nearest wheel ${c.slice(0, 3).map((v) => v[3].toFixed(2) + ' ' + v[0] + ' ' + v[1]).join(', ')}, longest ${t[4].toFixed(1)} s from ${t[0]}`); }
    await w.p.evaluate(LOG); await w.p.evaluate(() => { game.chapter.hasten = true; }); let pics = 0, shot = '';
    for (let k = 0; k < 1200; k++) { await wait(100); const s = await w.p.evaluate(() => [game.state, game.chapter.outro && game.chapter.outro.on ? game.chapter.outro.shot : '', game.chapter.outro && game.chapter.outro.on ? game.chapter.outro.t : 0]); if (s[0] === 'results') break; if (k % 25 === 0 && s[1]) await w.p.keyboard.press('Space'); if (out && s[1] !== shot) { shot = s[1]; await wait(900); await w.p.screenshot({ path: `${out}/${q}-${pics++}-${shot}.jpg`, type: 'jpeg', quality: 84 }); } }
    await wait(2500); const e = await w.p.evaluate(END); if (out) await w.p.screenshot({ path: `${out}/${q}-end.jpg`, type: 'jpeg', quality: 84 });
    const kept = await w.p.evaluate(() => [game.stats.seashells || 0, window.__held, game.album.finds.teeth.filter((t) => t.got).length]); ok(`${q}: on her way back she leaves teeth and shells where they lie`, had[0] > 4 && had[1] > 4 && kept[0] === n.shells && !kept[1] && kept[2] === 0, `${had[0]} teeth and ${had[1]} shells across her way, held up ${kept[1]}, shells ${n.shells} then ${kept[0]}, teeth taken ${kept[2]}`);
    ok(`${q}: it ends by itself, and her life is told`, e.state === 'results' && e.run.shots.at(-1) === 'sea', e.run.shots.join(' '));
    ok(`${q}: more than 80 in 100 have reached the sea, and the last page says so`, e.arrived / e.wave >= 0.85 && e.tile.includes(`${e.arrived} of ${e.wave}`), `${e.arrived} of ${e.wave}, ${JSON.stringify(e.tile)}`);
    const all = Object.values(e.run.gaps).flat().sort((a, b) => a - b), p = (l, k) => l[Math.min(l.length - 1, Math.floor(l.length * k))];
    console.log(`     ${q}: ` + Object.entries(e.run.gaps).filter(([, l]) => l.length > 9).map(([k, l]) => { const g = l.slice(1).sort((a, b) => a - b); return `${k} ${p(g, 0.5).toFixed(1)}/${p(g, 0.99).toFixed(1)}/${g.at(-1).toFixed(0)}`; }).join('  ') + '   (ms a frame: half, 99 in 100, longest)');
    ok(`${q}: 60 pictures a second, and nothing is built while it runs`, p(all, 0.5) < 17.2 && p(all, 0.99) < 25 && e.links === 0, `half ${p(all, 0.5).toFixed(1)}, 99 in 100 ${p(all, 0.99).toFixed(1)}, ${e.links} programs built`);
    ok(`${q}: no errors`, !w.errs.length, w.errs.slice(0, 3).join(' | ')); await w.b.close();
  } else {
    // two windows, one story
    const room = 'wave' + Math.random().toString(36).slice(2, 8), url = (n, sp) => `${base}/?ch=7&nolock&mute&q=low&begin=moon&room=${room}&pid=${n}&sp=${sp}`, a = await open(url('alpha', 'loggerhead'), 900, 560), b = await open(url('bravo', 'green'), 900, 560);
    for (const w of [a, b]) await w.p.waitForFunction(() => game.net && game.net.status === 'open' && game.players.length > 1, { timeout: 60000 }); await wait(2500);
    const S = () => game.chapter.sites.map((s) => [s.id, +s.x.toFixed(2), +s.z.toFixed(2)]); const sa = await a.p.evaluate(S), sb = await b.p.evaluate(S); ok('two: the five places are the same in both windows', JSON.stringify(sa) === JSON.stringify(sb), JSON.stringify(sa));
    const [na, nb] = await Promise.all([nest(a, 0, false), nest(b, 1, false)]); ok('two: each digs a nest of her own', na.site !== nb.site && [na, nb].every((n) => n.eggs === n.sum), JSON.stringify([na, nb]));
    await a.p.evaluate(LOG); await b.p.evaluate(LOG); await wait(1500); const V = () => { const W = game.chapter.watch; return W.v.on ? [W.act, +W.pos.x.toFixed(1), +W.pos.z.toFixed(1)] : ['away', 0, 0]; }; await wait(6000); const [va, vb] = await Promise.all([a.p.evaluate(V), b.p.evaluate(V)]); ok('two: the volunteer is at the same place in both', va[0] === vb[0] && Math.hypot(va[1] - vb[1], va[2] - vb[2]) < 1.5, JSON.stringify([va, vb]));
    await a.p.evaluate(() => { game.chapter.say('on'); }); let calls = 0;
    for (let k = 0; k < 1300; k++) { await wait(100); const s = await a.p.evaluate(() => [game.state, !!(game.chapter.outro && game.chapter.outro.on)]); if (s[0] === 'results') break; if (s[1] && k % 30 === 0) { calls++; await (k % 60 ? a : b).p.keyboard.press('Space'); } }
    await b.p.waitForFunction(() => game.state === 'results', { timeout: 20000 }).catch(() => {}); await wait(1500); const ea = await a.p.evaluate(END), eb = await b.p.evaluate(END);
    ok('two: both lives end together', ea.state === 'results' && eb.state === 'results'); const one = (e) => e.plan && [e.plan.seed, e.plan.n, e.plan.x, e.plan.z, e.plan.t0].join(); ok('two: one plan', !!one(ea) && one(ea) === one(eb), `${one(ea)} and ${one(eb)}`);
    const ks = Object.keys(ea.run.at).filter((k) => eb.run.at[k]), off = ks.filter((k) => ea.run.at[k][0] !== eb.run.at[k][0] || ea.run.at[k][1] !== eb.run.at[k][1]), far = Math.max(...ks.map((k) => Math.abs(ea.run.at[k][2] - eb.run.at[k][2])));
    ok('two: the same hatchlings at the same places at the same moment, with calls from both', ks.length > 20 && !off.length && far < 0.5, `${ks.length} looks, ${off.length} with another count, largest difference of all their places added up ${far.toFixed(2)}, ${calls} calls`);
    ok('two: the same count at the end', ea.arrived === eb.arrived && ea.wave === eb.wave && ea.arrived / ea.wave >= 0.85, `${ea.arrived} and ${eb.arrived} of ${ea.wave}`); ok('two: no errors', !a.errs.length && !b.errs.length, a.errs.concat(b.errs).slice(0, 3).join(' | ')); await a.b.close(); await b.b.close();
  }
}
void SITES; void STEP;
console.log(bad ? `${bad} not as it should be` : 'all as it should be'); process.exit(bad ? 1 : 0);
