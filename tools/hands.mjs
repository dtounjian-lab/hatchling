// Lets somebody who cannot react in real time (an agent) play with real keys and a real mouse. The game runs only while a
// command is being carried out; in between, time stands still in every window at once. Nothing of the game's state is told:
// what comes back is pictures, as eyes would have it.
//   node tools/turn.mjs --max 45 node tools/hands.mjs serve <base url> <port> <out dir> [two]     (stays open; `quit` ends it)
//   node tools/hands.mjs do <port> "down W; look 300 0 1; up W; tap E; wait 2"
//   node tools/hands.mjs do <port> "a: hold W 3 | b: look -200 0 0.5; hold W 2"                  (two windows, at the same time)
// hold K s, down K, up K, tap K, wait s, look dx dy [s] (mouse, pixels: right and down are +), click [x y], type text, clear, chapter n (0 to 7), quit
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
const [mode, ...rest] = process.argv.slice(2);
if (mode === 'do') {
  const [port, text] = rest;
  const r = await new Promise((ok, no) => { const q = http.request({ port, method: 'POST', timeout: 300000 }, (s) => { let d = ''; s.on('data', (c) => (d += c)); s.on('end', () => ok(d)); }); q.on('error', no); q.end(text); }).catch((e) => `no game on port ${port} (${e.code})`);
  console.log(r); process.exit(0);
}
const puppeteer = (await import('puppeteer-core')).default;
const [base, port, out, two] = rest, W = 1200, H = 750;
fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
// time in the page, which can be held
const CLOCK = () => {
  const RD = Date.now.bind(Date), RP = performance.now.bind(performance), RF = window.requestAnimationFrame.bind(window), RT = window.setTimeout.bind(window), C = (window.__clock = { held: false, off: +(sessionStorage.getItem('__off') || 0) /* (a page loaded anew goes on where the old one was: back at 0 its clock jumped back by every pause so far) */, own: +(sessionStorage.getItem('__off') || 0) /* (the pauses before this page was loaded: its own clock began at 0, and minus those it stood below it, for as long as all of them together) */, at: 0, pat: 0, frames: [], late: [] });
  Date.now = () => (C.held ? C.at : RD()) - C.off;
  performance.now = () => (C.held ? C.pat : RP()) - (C.off - C.own);
  window.requestAnimationFrame = (f) => { if (C.held) { C.frames.push(f); return 0; } return RF(() => (C.held ? C.frames.push(f) : f(performance.now()))); };
  window.setTimeout = (f, ms, ...a) => RT(() => (C.held && typeof f === 'function' ? C.late.push(() => f(...a)) : f(...a)), ms);
  C.hold = (at) => { if (C.held) return; C.pat = RP() + (at - RD()); C.at = at; C.held = true; C.anim = document.getAnimations().filter((x) => x.playState === 'running'); C.anim.forEach((x) => x.pause()); };
  C.go = (off) => { if (!C.held) return; C.off = off; C.held = false; sessionStorage.setItem('__off', off); (C.anim || []).forEach((x) => { try { x.play(); } catch (e) { /* gone */ } }); const f = C.frames, l = C.late; C.frames = []; C.late = []; l.forEach((x) => x()); f.forEach((x) => window.requestAnimationFrame(x)); };
};
const quality = (process.env.QUALITY || 'medium').split(','); // (QUALITY=low, or low,high: window a on Low, window b on High)
const wins = [], room = 'hands' + Math.random().toString(36).slice(2, 7);
const close = () => { for (const w of wins) { try { w.b.process().kill(); } catch (e) { /* closed */ } } };
process.on('exit', close);
for (const id of two ? ['a', 'b'] : ['a']) {
  const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', `--window-size=${W},${H}`, '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], defaultViewport: { width: W, height: H }, protocolTimeout: 300000 });
  const p = await b.newPage(), w = { id, b, p, x: 600, y: 375, errs: [] }; wins.push(w);
  p.on('pageerror', (e) => w.errs.push(String(e).slice(0, 200)));
  p.on('dialog', (d) => d.accept().catch(() => {})); // ("leave this page?": nobody else is there to answer, and `chapter n` waited for good)
  await p.evaluateOnNewDocument(CLOCK);
  if (two) await p.evaluateOnNewDocument(() => { setInterval(() => { if (window.game && game.net && !game.net.oneClock) { game.net.oneClock = 1; game.net.now = () => Date.now(); } }, 5); }); // (also after a reload)
  w.url = `${base}/?mute&q=${quality[id === 'a' ? 0 : quality.length - 1]}${two ? `&room=${room}&pid=${id}` : ''}`;
  await p.goto(w.url, { waitUntil: 'load' });
  await p.waitForFunction(() => window.game && game.state === 'title', { timeout: 120000 });
}
if (two) { for (const w of wins) await w.p.waitForFunction(() => game.net.peers.size === 1, { timeout: 60000 }); }
await wait(2500);
// (both windows are on this one machine: its own clock is the room's, or holding the time would pull the two apart)
for (const w of wins) await w.p.evaluate(() => { game.net.now = () => Date.now(); });
let held = 0, since = Date.now(), n = 0;
await Promise.all(wins.map((w) => w.p.evaluate((t) => __clock.hold(t), since)));
// (while time stands still the line is kept alive, or the room would take every pause for thinking as a line that went dead)
let still = true;
if (two) setInterval(() => { if (still) for (const w of wins) w.p.evaluate(() => { const s = game.net.ws; if (s && s.readyState === 1) s.send('ping'); }).catch(() => {}); }, 2000);
const key = (k) => ({ SHIFT: 'ShiftLeft', SPACE: 'Space', CTRL: 'ControlLeft', ENTER: 'Enter', ESC: 'Escape', TAB: 'Tab', UP: 'ArrowUp', DOWN: 'ArrowDown', LEFT: 'ArrowLeft', RIGHT: 'ArrowRight' }[k.toUpperCase()] || (/^[a-z]$/i.test(k) ? `Key${k.toUpperCase()}` : /^\d$/.test(k) ? `Digit${k}` : k));
async function act(w, line) {
  const { p } = w;
  for (const part of line.split(';').map((s) => s.trim()).filter(Boolean)) {
    const [c, ...a] = part.split(/\s+/);
    if (c === 'hold') { await p.keyboard.down(key(a[0])); await wait(+a[1] * 1000); await p.keyboard.up(key(a[0])); } else if (c === 'down') await p.keyboard.down(key(a[0]));
    else if (c === 'up') await p.keyboard.up(key(a[0])); else if (c === 'tap') { await p.keyboard.press(key(a[0]), { delay: 50 }); if (key(a[0]) === 'Escape') await p.evaluate(() => { if (document.pointerLockElement) document.exitPointerLock(); }); /* (a real browser does this by itself) */ } else if (c === 'wait') await wait(+a[0] * 1000);
    else if (c === 'look') { const s = +(a[2] || 0.3), k = Math.max(1, Math.round(s * 30)); for (let i = 0; i < k; i++) { w.x += +a[0] / k; w.y += +a[1] / k; await p.mouse.move(w.x, w.y); await wait((s * 1000) / k); } } else if (c === 'click') { if (a.length) { w.x = +a[0]; w.y = +a[1]; } await p.mouse.move(w.x, w.y); await p.mouse.down(); await wait(50); await p.mouse.up(); } else if (c === 'type') await p.keyboard.type(part.slice(5));
    else if (c === 'chapter') { w.away = true; await wait(1200); /* (no picture while the page changes: one asked for just then never comes back) */ await p.goto(`${w.url}&ch=${+a[0]}`, { waitUntil: 'load' }); await p.waitForFunction(() => window.game && game.state === 'play' && game.chapter && !game.frozen, { timeout: 120000, polling: 200 }); w.away = false; }
    else if (c === 'clear') { await p.keyboard.down('Meta'); await p.keyboard.press('KeyA'); await p.keyboard.up('Meta'); await p.keyboard.press('Backspace'); } else throw new Error(`what is "${part}"?`);
  }
}
const srv = http.createServer((q, s) => { let d = ''; q.on('data', (c) => (d += c)); q.on('end', async () => {
  if (d.trim() === 'quit') { s.end('closed'); close(); process.exit(0); }
  let text = '';
  try {
    const lines = {}; for (const part of d.split('|')) { const m = /^\s*([ab])\s*:(.*)$/s.exec(part); lines[m ? m[1] : 'a'] = m ? m[2] : part; }
    n++; const tag = String(n).padStart(3, '0'), files = [];
    held += Date.now() - since; still = false;
    await Promise.all(wins.map((w) => w.p.evaluate((o) => __clock.go(o), held)));
    const t0 = Date.now(); let on = true;
    const film = wins.map(async (w) => { for (let i = 0; on && i < 24; i++) { const f = `${out}/${tag}-${String(i).padStart(2, '0')}-${w.id}.jpg`; if (w.away) { await wait(300); i--; continue; } await Promise.race([w.p.screenshot({ path: f, type: 'jpeg', quality: 70 }).then(() => files.push(f), () => {}), wait(8000)]); for (let k = 0; on && k < 12; k++) await wait(50); } });
    const acts = await Promise.allSettled(wins.map((w) => act(w, lines[w.id] || '')));
    on = false; await Promise.all(film);
    since = Date.now();
    await Promise.all(wins.map((w) => w.p.evaluate((t) => __clock.hold(t), since)));
    still = true; await wait(120);
    const last = []; for (const w of wins) { const f = `${out}/${tag}-now-${w.id}.jpg`; await w.p.screenshot({ path: f, type: 'jpeg', quality: 85 }); last.push(path.resolve(f)); }
    // the film: a strip of small pictures, left to right in time, one row a window
    const strip = path.resolve(`${out}/${tag}-film.jpg`);
    execFileSync('python3', ['-c', `import sys\nfrom PIL import Image\nrows=[sorted(f for f in sys.argv[2:] if f.endswith('-'+w+'.jpg')) for w in 'ab']\nrows=[r for r in rows if r]\nn=max(map(len,rows));c=min(n,3) if len(rows)==1 else min(n,8)\nw,h=(560,350) if len(rows)==1 else (380,238)\nif len(rows)==1:\n  r=rows[0];S=Image.new('RGB',(c*w,((len(r)+c-1)//c)*h))\n  for i,f in enumerate(r): S.paste(Image.open(f).resize((w,h)),((i%c)*w,(i//c)*h))\nelse:\n  k=(n+3)//4;S=Image.new('RGB',(4*w,k*2*h))\n  for j,r in enumerate(rows):\n    for i,f in enumerate(r): S.paste(Image.open(f).resize((w,h)),((i%4)*w,((i//4)*2+j)*h))\nS.save(sys.argv[1],quality=78)`, strip, ...files]);
    const bad = acts.filter((x) => x.status === 'rejected').map((x) => x.reason.message);
    text = `${((since - t0) / 1000).toFixed(1)} s played${bad.length ? `. NOT DONE: ${bad.join('; ')}` : ''}\nfilm (a picture about every 0.7 s, left to right, then down${two ? '; in each pair of rows the upper is window a, the lower b' : ''}): ${strip}\nnow: ${last.join('  ')}`;
    const e = wins.flatMap((w) => w.errs.splice(0).map((x) => `${w.id}: ${x}`)); if (e.length) text += `\npage errors: ${e.join(' | ')}`;
  } catch (e) { text = `failed: ${e.message}`; }
  s.end(text);
}); });
srv.listen(+port, '127.0.0.1', () => console.log(`ready on port ${port}`));
