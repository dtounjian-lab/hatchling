// Every sound of the game, measured without anybody hearing it. The game's own code plays into a context that renders to memory
// (tools/sound-stage.js), and here the result is weighed: how loud, how high the peaks, clicks, sharp highs, loop seams, and
// what happens when everything comes at once. No window, no speaker, and no need to wait in line (tools/turn.mjs): nothing is drawn.
//
//   node tools/sound.mjs --out .shots/sound/after            everything, with a WAV of each (about 2 minutes)
//   node tools/sound.mjs --only "mix,whale blow" --nowav      some of it
//   node tools/sound.mjs --late 0.008 --nowav              as on a busy laptop, where notes reach the sound thread 8 ms late
//   node tools/sound.mjs --compare .shots/sound/before --out .shots/sound/after --table tools/notes/sound.md
//   node tools/sound.mjs --eval "return S.list()"            anything else, in the same silent page
//   node tools/sound.mjs --long 20                           20 minutes of play: does anything pile up in memory
//
// Loudness is BS.1770 (K-weighted): `now` is the loudest 0.4 s, `short` the loudest 3 s, `whole` the gated whole. All in LUFS.
import puppeteer from 'puppeteer-core';
import { createServer } from 'vite';
import fs from 'node:fs';
import path from 'node:path';

const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, arr) => (v.startsWith('--') ? [...a, [v.slice(2), arr[i + 1] && !arr[i + 1].startsWith('--') ? arr[i + 1] : true]] : a), []));
const root = path.resolve(import.meta.dirname, '..'), out = path.resolve(root, args.out || '.shots/sound/run'), only = args.only ? String(args.only).split(',') : null, RATE = 48000, FROM = 1;
fs.mkdirSync(out, { recursive: true });
const db = (x) => (x > 1e-7 ? 20 * Math.log10(x) : -140), r1 = (x) => Math.round(x * 10) / 10;

// ---------------------------------------------------------------- weighing
function biquad(x, [b0, b1, b2, a1, a2]) { const y = new Float32Array(x.length); let x1 = 0, x2 = 0, y1 = 0, y2 = 0; for (let i = 0; i < x.length; i++) { const v = b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v; } return y; }
const K1 = [1.53512485958697, -2.69169618940638, 1.19839281085285, -1.69065929318241, 0.73248077421585], K2 = [1, -2, 1, -1.99004745483398, 0.99007225036621]; // (BS.1770-4, for 48 kHz)
const pass = (type, f, q = 0.707) => { const w = 2 * Math.PI * f / RATE, c = Math.cos(w), a = Math.sin(w) / (2 * q), n = 1 + a, lo = type === 'low'; const b = lo ? (1 - c) / 2 : (1 + c) / 2; return [b / n, (lo ? 1 - c : -(1 + c)) / n, b / n, (-2 * c) / n, (1 - a) / n]; };
function loud(L, R) {
  const kl = biquad(biquad(L, K1), K2), kr = biquad(biquad(R, K1), K2), hop = RATE / 40, n = Math.floor(L.length / hop), e = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) { let s = 0; for (let j = i * hop; j < (i + 1) * hop; j++) s += kl[j] * kl[j] + kr[j] * kr[j]; e[i + 1] = e[i] + s / hop; }
  const over = (w) => { const v = []; for (let i = w; i <= n; i++) v.push((e[i] - e[i - w]) / w); if (!v.length) v.push(e[n] / w); return v; }, L_ = (z) => (z > 1e-14 ? -0.691 + 10 * Math.log10(z) : -140);
  const m = over(16), s = over(120), g = m.filter((_, i) => i % 4 === 0), mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
  const g1 = g.filter((z) => L_(z) > -70), th = L_(mean(g1)) - 10, g2 = g1.filter((z) => L_(z) > th);
  return { now: L_(Math.max(...m)), short: L_(Math.max(...s)), whole: L_(mean(g2)) };
}
// peaks between the samples: four times as many points, by a windowed sinc
const FIR = [1, 2, 3].map((p) => Array.from({ length: 24 }, (_, i) => { const x = i - 12 + p / 4, w = 0.5 + 0.5 * Math.cos(Math.PI * x / 12.5); return (Math.abs(x) < 1e-9 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x)) * w; }));
function truePeak(x) { let m = 0; for (let i = 0; i < x.length; i++) { const a = Math.abs(x[i]); if (a > m) m = a; } const floor = m * 0.7; let t = m; for (let i = 12; i < x.length - 12; i++) { if (Math.abs(x[i]) < floor) continue; for (const f of FIR) { let s = 0; for (let j = 0; j < 24; j++) s += f[j] * x[i + 12 - j - (j > 23 ? 1 : 0)]; s = Math.abs(s); if (s > t) t = s; } } return [m, t]; }
function fft(re, im) { const n = re.length; for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } } for (let len = 2; len <= n; len <<= 1) { const a = -2 * Math.PI / len, wr = Math.cos(a), wi = Math.sin(a), h = len >> 1; for (let i = 0; i < n; i += len) { let cr = 1, ci = 0; for (let j = 0; j < h; j++) { const u = i + j, v = u + h, tr = re[v] * cr - im[v] * ci, ti = re[v] * ci + im[v] * cr; re[v] = re[u] - tr; im[v] = im[u] - ti; re[u] += tr; im[u] += ti; const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t; } } } }
function bands(x) {
  const N = 4096, P = new Float64Array(N / 2); for (let o = 0; o + N <= x.length || o === 0; o += N / 2) { const re = new Float64Array(N), im = new Float64Array(N); for (let i = 0; i < N && o + i < x.length; i++) re[i] = x[o + i] * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / N)); fft(re, im); for (let i = 0; i < N / 2; i++) P[i] += re[i] ** 2 + im[i] ** 2; }
  const sum = (a, b) => { let s = 0; for (let i = Math.round(a * N / RATE); i < Math.min(N / 2, b * N / RATE); i++) s += P[i]; return s; }, all = sum(20, 24000) || 1e-20; return { sharp: sum(2500, 6000) / all, air: sum(8000, 24000) / all, sub: sum(20, 60) / all };
}
// the loudest 0.4 s of only the band the ear finds sharp
const sharpness = (x) => { const y = biquad(biquad(x, pass('high', 2500)), pass('low', 6000)), w = RATE * 0.4, h = RATE * 0.05; let m = 0; const e = new Float64Array(Math.floor(y.length / h) + 1); for (let i = 0; i + 1 < e.length; i++) { let s = 0; for (let j = i * h; j < (i + 1) * h; j++) s += y[j] * y[j]; e[i + 1] = e[i] + s; } for (let i = w / h; i < e.length; i++) m = Math.max(m, (e[i] - e[i - w / h]) / w); return db(Math.sqrt(m)); };
// a click is a kink that nothing around it explains: the bend of the curve at one point against the bend in the 8 ms around
function clicks(x, rough) {
  const n = x.length, d = new Float32Array(n), R = 384, G = 24; for (let i = 2; i < n; i++) d[i - 1] = x[i] - 2 * x[i - 1] + x[i - 2];
  const c = new Float64Array(n + 1); for (let i = 0; i < n; i++) c[i + 1] = c[i] + d[i] * d[i]; const found = [];
  for (let i = R; i < n - R; i++) { const a = Math.abs(d[i]); if (a < 0.0025) continue; const e = (c[i - G] - c[i - R] + c[i + R] - c[i + G]) / (2 * (R - G)), k = a / Math.sqrt(e + 1e-9); if (k > 14) { const l = found[found.length - 1]; if (l && i - l.i < R) { if (a > l.a) { l.a = a; l.i = i; l.k = k; } } else found.push({ i, a, k }); } }
  // and a sound that is cut off: in the 25 ms after it there is nearly nothing left of what was there in the 25 ms before
  const W = 1200, q = new Float64Array(n + 1); for (let i = 0; i < n; i++) q[i + 1] = q[i] + x[i] * x[i]; const cut = [];
  for (let i = W; i < n - W; i += 48) { const a = Math.sqrt((q[i] - q[i - W]) / W), b = Math.sqrt((q[i + W] - q[i]) / W); if (a > 0.002 && b < a / 25) { const l = cut[cut.length - 1]; if (l && i - l.i < 4800) { if (a / b > l.k) Object.assign(l, { i, a, k: a / b }); } else cut.push({ i, a, k: a / b }); } }
  // (kinks in a saw, or many in an even row, are a buzz: a rattle, a dolphin's clicks. That is the sound itself)
  const gaps = found.slice(1).map((f, i) => f.i - found[i].i), even = rough || found.length > 3 && gaps.filter((g) => g < 9600).length > found.length * 0.6;
  return { found: even ? [] : found, buzz: even ? found.length : 0, cut };
}
// how the compressor moves: its gain in steps of 50 ms, over all that is loud enough to hear
function pump(pre, post) { const w = 2400, g = [];
  let at = 0, top = 0; for (let i = 0; i < pre.length; i += 7) if (Math.abs(pre[i]) > top) { top = Math.abs(pre[i]); at = i; } let lag = 0, best = -1; const o0 = Math.max(0, at - 1200), o1 = Math.min(pre.length - 1200, at + 1200); for (let l = 0; l < 1200; l++) { let s = 0; for (let i = o0; i < o1; i += 2) s += pre[i] * post[i + l]; if (s > best) { best = s; lag = l; } } // (a compressor looks ahead: what comes out is a little late)
  for (let o = 0; o + w <= pre.length; o += w) { let a = 0, b = 0; for (let i = o; i < o + w; i++) { a += pre[i] ** 2; b += (post[i + lag] || 0) ** 2; } if (a / w > 1e-6) g.push(10 * Math.log10(b / a)); } if (!g.length) return { most: 0, swing: 0 }; const s = [...g].sort((x, y) => x - y), hi = s[Math.floor(s.length * 0.98)]; let fast = 0; for (let i = 6; i < g.length; i++) fast = Math.max(fast, Math.abs(g[i] - g[i - 6])); return { most: hi - s[0], swing: fast }; }
function wav(file, L, R) { const n = L.length, b = Buffer.alloc(44 + n * 4); b.write('RIFF', 0); b.writeUInt32LE(36 + n * 4, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22); b.writeUInt32LE(RATE, 24); b.writeUInt32LE(RATE * 4, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 4, 40); const s = (v) => Math.max(-32768, Math.min(32767, Math.round(v * 32767))); for (let i = 0; i < n; i++) { b.writeInt16LE(s(L[i]), 44 + i * 4); b.writeInt16LE(s(R[i]), 46 + i * 4); } fs.writeFileSync(file, b); }

function weigh(e, r) {
  const raw = Buffer.from(r.data, 'base64'), f = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length)), n = f.length / 4, from = e.loop ? 0 : Math.round((FROM - 0.05) * RATE), ch = [0, 1, 2, 3].map((c) => f.subarray(c * n + from, (c + 1) * n));
  const mono = (a, b) => { const m = new Float32Array(a.length); for (let i = 0; i < m.length; i++) m[i] = (a[i] + b[i]) / 2; return m; }, M = mono(ch[0], ch[1]), Q = mono(ch[2], ch[3]);
  const l = loud(ch[0], ch[1]), [p0, t0] = truePeak(ch[0]), [p1, t1] = truePeak(ch[1]), pre = Math.max(truePeak(ch[2])[0], truePeak(ch[3])[0]), B = bands(M), c = clicks(Q, r.rough || e.clicks); let over = 0, dc = 0; for (let i = 0; i < M.length; i++) { if (Math.abs(ch[0][i]) >= 1 || Math.abs(ch[1][i]) >= 1) over++; dc += M[i]; }
  if (!args.nowav) wav(path.join(out, e.name.replace(/[^\w]+/g, '-') + '.wav'), ch[0], ch[1]);
  const skip = e.loop ? RATE : 0, pm = pump(Q.subarray(skip), M.subarray(skip)), hp = pass('high', 200), lap = loud(biquad(biquad(ch[0], hp), hp), biquad(biquad(ch[1], hp), hp)); // (what is left of it on a laptop's speakers, which have next to nothing under 200 Hz)
  return { name: e.name, group: e.group, loop: e.loop, now: r1(l.now), short: r1(l.short), whole: r1(l.whole), lap: r1(lap.now), lapWhole: r1(lap.whole), pre: r1(db(pre)), peak: r1(db(Math.max(p0, p1))), tp: r1(db(Math.max(t0, t1))), over, clicks: c.found.length, click: c.found.map((x) => `${(x.i / RATE + (e.loop ? 0 : -0.05)).toFixed(3)} s ${x.a.toFixed(3)} (${Math.round(x.k)}x)`).slice(0, 4), buzz: c.buzz, cuts: c.cut.length, cut: c.cut.map((x) => `${(x.i / RATE + (e.loop ? 0 : -0.05)).toFixed(2)} s ${r1(db(x.a))}`).slice(0, 4), sharp: Math.round(B.sharp * 1000) / 10, air: Math.round(B.air * 1000) / 10, edge: r1(sharpness(M)), dc: +(dc / M.length).toFixed(5), pull: r1(pm.most), swing: r1(pm.swing), nodes: r.nodes, sources: r.sources, voices: r.most, dry: r.dry, cpu: +r.cpu.toFixed(2), js: +r.js.toFixed(2) };
}

// ---------------------------------------------------------------- the page
const port = 5290 + (process.pid % 500);
const server = await createServer({ root, configFile: false, logLevel: 'error', cacheDir: path.join(root, '.shots/.vite-sound'), server: { port, strictPort: false, hmr: false, watch: null }, plugins: [{ name: 'blank', configureServer(s) { s.middlewares.use('/__sound', (q, a) => { a.setHeader('content-type', 'text/html'); a.end('<!doctype html><title>sound</title><link rel="icon" href="data:,">'); }); } }] });
await server.listen(); const base = `http://localhost:${server.config.server.port === server.httpServer.address().port ? port : server.httpServer.address().port}`;
const browser = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', args: ['--mute-audio', '--disable-gpu', '--autoplay-policy=user-gesture-required'], protocolTimeout: 900000 });
let bad = 0;
try {
  const page = await browser.newPage(); page.on('pageerror', (e) => { bad++; console.log('page error', String(e).slice(0, 300)); }); page.on('console', (m) => m.type() === 'error' && console.log('page:', m.text().slice(0, 300)));
  await page.goto(base + '/__sound'); await page.evaluate(async () => { window.S = await import('/tools/sound-stage.js'); });
  const all = await page.evaluate(() => S.list());
  for (const e of all) if (e.src && !fs.readFileSync(path.join(root, e.src[0]), 'utf8').includes(e.src[1])) { bad++; console.log(`!! ${e.name}: ${e.src[0]} no longer says exactly this. Copy the new line into tools/sound-stage.js`); }
  if (args.eval) console.log(JSON.stringify(await page.evaluate(`(async () => { ${args.eval} })()`), null, 1)); // (S: everything in tools/sound-stage.js)
  else if (args.long) await longRun(page);
  else {
    const list = all.filter((e) => e.group !== 'long' && (!only || only.some((o) => e.name.includes(o) || e.group === o))), res = [], late = args.late ? +args.late : 0;
    for (const e of list) {
      let r; try { r = await page.evaluate((n, o) => S.render(n, o), e.name, { late }); } catch (x) { bad++; console.log(`!! ${e.name}: ${String(x).slice(0, 200)}`); continue; }
      const w = weigh(e, r); res.push(w);
      const n = (v, k = 6) => String(v).padStart(k);
      console.log(`${w.name.padEnd(24)} now ${n(w.now)} whole ${n(w.whole)} laptop ${n(w.lap)}  peak ${n(w.pre, 5)} > ${n(w.tp, 5)}  sharp ${n(w.sharp, 4)}% ${n(w.edge, 5)} air ${n(w.air, 4)}%  gain ${w.pull}/${w.swing}  voices ${n(w.voices, 3)} cpu ${w.cpu}%${w.over ? `  CLIPPED ${w.over}` : ''}${w.clicks ? `  CLICK ${w.click.join(', ')}` : ''}${w.buzz ? `  (buzz ${w.buzz})` : ''}${w.cuts ? `  CUT ${w.cut.join(', ')}` : ''}${w.dry.length ? `  RUNS DRY ${w.dry.slice(0, 3).join(', ')} s early` : ''}${Math.abs(w.dc) > 0.002 ? `  DC ${w.dc}` : ''}`);
    }
    const seams = await page.evaluate(() => S.loops()); console.log('seams of the looped noise, in usual steps:', JSON.stringify(seams));
    fs.writeFileSync(path.join(out, 'sound.json'), JSON.stringify({ seams, late, res }, null, 1));
    if (args.table) table(JSON.parse(fs.readFileSync(path.resolve(root, args.compare, 'sound.json'), 'utf8')), { seams, res });
  }
} finally { await browser.close(); await server.close(); }
console.log(bad ? `${bad} problems` : 'clean'); process.exit(bad ? 1 : 0);

// twenty minutes of play: how many parts of the sound are still alive in the page after each minute
async function longRun(page) {
  const count = async () => { const p = await page.evaluateHandle(() => AudioNode.prototype), a = await page.queryObjects(p), n = await page.evaluate((x) => x.length, a); await a.dispose(); await p.dispose(); return n; }, seen = [];
  await page.exposeFunction('__alive', async (t) => { const n = await count(); seen.push(n); if (t % 120 < 1) console.log(`after ${Math.round(t / 60)} min: ${n} audio nodes alive`); return n; });
  const r = await page.evaluate((minutes) => S.render('long session', { keep: window.__alive, minutes }), +args.long || 20); console.log(`${r.nodes} made in ${r.sec / 60} min, ${(r.nodes / r.sec).toFixed(1)} a second. Rendering took ${(r.took / 1000).toFixed(1)} s`); fs.writeFileSync(path.join(out, 'long.json'), JSON.stringify({ seen, made: r.nodes })); if (seen[seen.length - 1] > 400) { bad++; console.log('!! they pile up'); }
}
// the table in tools/notes/sound.md: everything between its two marks is written anew, the words around it stay
function table(was, is) {
  const file = path.resolve(root, String(args.table)), text = fs.readFileSync(file, 'utf8'), A = '<!-- table -->', B = '<!-- end -->', rows = [], old = (n) => was.res.find((w) => w.name === n), two = (a, b) => (a === undefined ? `${b}` : Math.abs(a - b) < 0.55 ? `${b}` : `${a} > **${b}**`);
  const what = (w, buzz) => [w.over && 'clipped', w.clicks && !buzz && 'click', w.dry.length && 'broke off early'].filter(Boolean).join(', '); let g = '';
  for (const w of is.res) { const o = old(w.name) || {}; if (w.group !== g) { g = w.group; rows.push(`| **${g}** | | | | | |`); } rows.push(`| ${w.name.replace(/^mix /, '')} | ${two(o.now, w.now)} | ${two(o.lap, w.lap)} | ${two(o.tp, w.tp)} | ${two(o.edge, w.edge)} | ${o.name ? what(o, w.buzz) : ''}${what(w) ? ` STILL: ${what(w)}` : ''} |`); }
  const head = '| sound | loudness (LUFS, loudest 0.4 s) | the same on a laptop | true peak (dBTP) | 2.5 to 6 kHz (dB) | was wrong |\n|---|---|---|---|---|---|';
  fs.writeFileSync(file, `${text.slice(0, text.indexOf(A) + A.length)}\n${head}\n${rows.join('\n')}\n${text.slice(text.indexOf(B))}`); console.log('table written to', file);
}
