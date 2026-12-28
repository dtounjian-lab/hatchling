// From one part of her life to the next, all of them, with no dark between: how dark, how long, how even, and what it looks like.
//   node tools/flow-test.mjs --base http://localhost:5173 --q low --cpu 4 --shots .shots/flow
//   --only reef,years    some of them      --film   only the pictures      --time   only the numbers      --still   with reduced motion
// One window: every passage twice, once measured frame by frame, once filmed (12 pictures each on a sheet, look at them!).
//   node tools/flow-test.mjs --two http://localhost:8787      two windows in a room: both set out at the same moment, under the same sky
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : process.argv[i + 1]; }, has = (k) => process.argv.includes(`--${k}`);
const base = arg('two', null) || arg('base', 'http://localhost:5173'), q = arg('q', 'low'), cpu = +arg('cpu', 1), out = arg('shots', '.shots/flow'), only = arg('only', '').split(',').filter(Boolean), open_ = [];
fs.mkdirSync(out, { recursive: true });
process.on('exit', () => { for (const b of open_) { try { b.process().kill(); } catch (e) { /* closed already */ } } });
const wait = (ms) => new Promise((r) => setTimeout(r, ms)); let failed = 0;
const check = (n, ok, info = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${info ? `  (${info})` : ''}`); };
const launch = async () => { const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', protocolTimeout: 300000, defaultViewport: { width: 1000, height: 600, deviceScaleFactor: 1 }, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--window-size=1000,600', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] }); open_.push(b); return b; };
const watch = () => {
  // every frame: how long it took, the dark, the cover, the lens
  const W = (window.__w = { on: false, f: [] }); let last = 0, cam = null, rel = null, moon = null;
  const tick = (t) => {
    requestAnimationFrame(tick); const G = window.game; if (!G || !G.camera || !G.player) { last = t; return; }
    const c = G.camera.position, P = G.player.pos, p = [c.x, c.y, c.z], r = [c.x - P.x, c.y - P.y, c.z - P.z], d = (a, b) => (a ? Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) : 0), m = G.skyfx.moonW;
    if (W.on) { const g = G.passage; W.f.push([+(t - W.t0).toFixed(1), +(t - last).toFixed(1), +getComputedStyle(document.getElementById('fade')).opacity, g ? g.stage : '-', g && g.covers.shut ? 1 : 0, +Math.min(d(cam, p), d(rel, r)).toFixed(2), G.player.control ? 1 : 0, G.chapterIndex, G.skyClock.ms, g && g.on ? 1 : 0, moon && m.y > -0.03 ? +(Math.acos(Math.min(1, m.x * moon[0] + m.y * moon[1] + m.z * moon[2])) * 57.3).toFixed(2) : 0]); }
    cam = p; rel = r; last = t; moon = [m.x, m.y, m.z];
  };
  requestAnimationFrame(tick);
};
const page = async (br, url) => { const p = await br.newPage(), errs = []; p.on('pageerror', (e) => errs.push(String(e.stack || e).slice(0, 400))); p.on('console', (m) => { if (m.type() === 'error' && !/favicon|404|Failed to load/.test(m.text())) errs.push(m.text().slice(0, 300)); }); if (has('still')) await p.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]); await p.evaluateOnNewDocument(watch); await p.goto(url, { waitUntil: 'load' }); return { p, errs }; };
const settled = (p, ch, ms = 90000) => p.waitForFunction((c) => window.game && game.chapterIndex === c && !game.frozen && !(game.passage && (game.passage.on || game.passage.easeT > 0)) && game.travelTo === null, { timeout: ms }, ch);

// ---- the ways, each from where it would begin in play
const WAYS = {
  egg: { to: 0, secs: 5, go: async (p) => { await p.keyboard.press('Enter'); await wait(500); await p.keyboard.press('Enter'); } },
  nest: { from: 0, to: 1, secs: 3.5 }, wash: { from: 1, to: 2, secs: 2.5 },
  reef: { from: 2, to: 3, secs: 7, at: () => { game.player.placeAt(new game.player.pos.constructor(0, -2.4, -96), Math.PI, 'swim'); } },
  // (fully grown, five come for her and lead her to the meeting place: that is where the years go by)
  years: { from: 3, to: 4, secs: 10, at: () => { game.player.growth = 0.92; game.player.placeAt(new game.player.pos.constructor(-90, -13, -900), Math.PI, 'swim'); } },
  deep: { from: 3, to: 4, secs: 11, at: () => { game.player.growth = 0.95; game.player.placeAt(new game.player.pos.constructor(0, -120, -1150), Math.PI, 'swim'); } },
  suitors: { from: 4, to: 5, secs: 4 },
  // (she has chosen, and the dance is over but for the drifting: the way home begins by itself)
  eggs: { from: 5, to: 6, secs: 7.5, wait: 5500, prep: async (p) => { await p.evaluate(() => { const C = game.chapter; C.say('ask', { id: 'golden', s: C.me, at: 1 }); }); await p.waitForFunction(() => game.chapter.clock() > -3, { timeout: 40000 }); await p.evaluate(() => { const C = game.chapter; C.t0[C.me] = game.time - C.song.long - 9; }); await wait(3000); }, go: (p) => p.waitForFunction(() => game.passage.on, { timeout: 20000 }) },
  beach: { from: 6, to: 7, secs: 8, at: () => { game.player.placeAt(new game.player.pos.constructor(0, -1.4, -30), 0, 'swim'); } },
  // (up the beach, the last handful of sand on the nest, and then sixty nights)
  nights: { from: 7, to: 7, secs: 17, prep: async (p) => { await p.evaluate(() => { const s = game.chapter.sites[0], P = game.player; P.placeAt(P.pos.clone().set(s.x + 0.5, 0, s.z - 1.6), 0, 'land'); }); await p.waitForFunction(() => game.chapter.stage === 'dig', { timeout: 15000 }); await wait(2500); await p.evaluate(() => { game.chapter.stage = 'cover'; game.chapter.prog = 0.86; }); await p.keyboard.down('Space'); }, go: async (p) => { await p.waitForFunction(() => game.chapter.stage === 'done', { timeout: 15000 }); await p.keyboard.up('Space'); await p.evaluate(() => { game.chapter.hasten = true; }); } },
};
const only1 = Object.keys(WAYS).filter((k) => !only.length || only.includes(k));

async function one() {
  const b = await launch();
  const rounds = has('film') ? ['film'] : has('time') ? ['time'] : ['time', 'film'];
  for (const round of rounds) {
    const { p, errs } = await page(b, `${base}/?nolock&mute&fresh&q=${q}`);
    await p.waitForFunction(() => window.game && game.state === 'title', { timeout: 120000 }); await wait(2500);
    const cdp = await p.createCDPSession(); if (cpu > 1 && round === 'time') await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpu });
    let film = null, t0 = 0; cdp.on('Page.screencastFrame', (e) => { cdp.send('Page.screencastFrameAck', { sessionId: e.sessionId }).catch(() => {}); if (film) film.push([e.metadata.timestamp * 1000 - t0, e.data]); });
    let first = true;
    for (const k of only1) {
      const w = WAYS[k];
      if (w.from !== undefined) {
        if (first) { await WAYS.egg.go(p); await settled(p, 0, 200000).catch(() => p.waitForFunction(() => game.chapterIndex === 0, { timeout: 1000 })); }
        if ((await p.evaluate(() => game.chapterIndex)) !== w.from) { await p.evaluate((c) => { game.goto(c, { hard: true }); }, w.from); await settled(p, w.from); }
        await wait(w.wait || 1800); if (w.at) { await p.evaluate(w.at); await wait(900); }
        await p.evaluate(() => { game.player.invuln = 99; }); if (w.prep) await w.prep(p);
      }
      first = false;
      if (round === 'film') { film = []; t0 = Date.now(); await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 70, maxWidth: 500, maxHeight: 300 }); }
      await p.evaluate(() => { const W = __w; W.f = []; W.t0 = performance.now(); W.on = true; });
      if (w.go) await w.go(p); else await p.evaluate((i) => { game.goto(i); }, w.to);
      if (k === 'egg') { await settled(p, 0, 200000).catch(() => {}); if (round === 'film') await wait(1500); } else await wait(w.secs * 1000);
      const f = await p.evaluate(() => { __w.on = false; return __w.f; });
      if (round === 'film') { const got = film; film = null; await cdp.send('Page.stopScreencast'); await sheet(p, k, got); } else numbers(k, w, f);
      await settled(p, w.to, 30000).catch(() => check(`${k}: arrives`, false));
    }
    check(`${round}: no errors on the page`, !errs.length, errs.slice(0, 3).join(' | '));
    const log = await p.evaluate(() => (game.passage ? game.passage.log : [])); if (round === 'time') console.log('the change itself, ms:', log.map((l) => `${l.from ?? 'title'}>${l.to} ${l.ms}`).join('  '));
    await p.close();
  }
  await b.close();
}
function numbers(k, w, f) {
  const first = f.findIndex((v) => v[9]), run = f.slice(Math.max(0, first)), swap = run.findIndex((v, i) => i && v[7] !== run[i - 1][7]);
  const dark = Math.max(...run.map((v) => v[2])), gaps = run.map((v) => v[1]).sort((a, b) => a - b);
  let shut = 0, most = 0; for (const v of run) { shut = v[4] ? shut + v[1] : 0; most = Math.max(most, shut); }
  let step = 0, at = 0; run.forEach((v, i) => { if (i && !v[4] && !run[i - 1][4] && v[5] > step) { step = v[5]; at = v[0]; } });
  const t0 = run[0] ? run[0][0] : 0, hands = run.slice(Math.max(1, swap)).find((v) => v[6] && !v[9]), late = gaps[gaps.length - 1], over = gaps.filter((v) => v > 25).length;
  const at2 = run.reduce((m, v) => (v[1] > m[1] ? v : m), run[0] || [0, 0]);
  if (k !== 'nights') check(`${k}: goes by a passage`, first >= 0);
  check(`${k}: never through the dark`, dark <= 0.05, `the black at most ${dark}`);
  if (k !== 'egg') check(`${k}: even`, late < (cpu > 1 ? 50 : 34), `longest frame ${late} ms at ${((at2[0] - t0) / 1000).toFixed(2)} s (${at2[3]}), ${over} of ${gaps.length} over 25 ms, half under ${gaps[gaps.length >> 1]}`);
  if (k !== 'egg' && k !== 'nights') check(`${k}: covered only for a moment`, most <= 1600, `${Math.round(most)} ms`);
  check(`${k}: the lens never jumps in plain sight`, step < 0.6 || k === 'egg', `biggest step ${step} at ${((at - t0) / 1000).toFixed(2)} s`);
  // (a moon that goes round in two or three seconds makes some degrees a frame. At a midnight that is another date it used to be somewhere else at once, 12 to 31 degrees away)
  const moon = Math.max(...run.filter((v) => !v[4]).map((v) => v[10] / Math.max(1, v[1] / 17))); if (['reef', 'years', 'deep', 'eggs', 'beach', 'nights'].includes(k)) check(`${k}: the moon goes, it never jumps`, moon < 6, `at most ${moon.toFixed(1)} degrees in a frame`);
  if (k !== 'egg' && k !== 'nights' && k !== 'suitors') check(`${k}: in her hands again`, !!hands && hands[0] - t0 < (k === 'years' || k === 'deep' ? 9500 : 6500), hands ? `${((hands[0] - t0) / 1000).toFixed(1)} s` : 'not at all');
}
async function sheet(p, k, film) {
  if (film.length < 3) { check(`${k}: filmed`, false, `${film.length} pictures`); return; }
  const n = 12, t0 = film[0][0], t1 = film[film.length - 1][0], pick = Array.from({ length: n }, (_, i) => { const t = t0 + ((t1 - t0) * i) / (n - 1); return film.reduce((m, v) => (Math.abs(v[0] - t) < Math.abs(m[0] - t) ? v : m), film[0]); });
  const r = await p.evaluate(async (pick, all, t0) => {
    const img = (d) => new Promise((r) => { const i = new Image(); i.onload = () => r(i); i.src = 'data:image/jpeg;base64,' + d; });
    const c = document.createElement('canvas'); c.width = 4 * 500; c.height = 3 * 300; const X = c.getContext('2d'); X.font = '16px sans-serif';
    for (let i = 0; i < pick.length; i++) { X.drawImage(await img(pick[i][1]), (i % 4) * 500, Math.floor(i / 4) * 300, 500, 300); X.fillStyle = '#000a'; X.fillRect((i % 4) * 500, Math.floor(i / 4) * 300, 60, 22); X.fillStyle = '#fff'; X.fillText(((pick[i][0] - t0) / 1000).toFixed(2), (i % 4) * 500 + 8, Math.floor(i / 4) * 300 + 16); }
    // how bright is each of them: the middle and the four corners
    const s = document.createElement('canvas'); s.width = 50; s.height = 30; const Y = s.getContext('2d', { willReadFrequently: true }), L = [];
    for (const [t, d] of all) { Y.drawImage(await img(d), 0, 0, 50, 30); const D = Y.getImageData(0, 0, 50, 30).data, at = (x, y) => { let v = 0; for (let j = 0; j < 4; j++) for (let i = 0; i < 6; i++) { const o = ((y + j) * 50 + x + i) * 4; v += 0.2126 * D[o] + 0.7152 * D[o + 1] + 0.0722 * D[o + 2]; } return v / 24 / 255; }; let m = 0; for (let i = 0; i < D.length; i += 4) m += 0.2126 * D[i] + 0.7152 * D[i + 1] + 0.0722 * D[i + 2]; L.push([Math.round(t - t0), +(m / 1500 / 255).toFixed(3), +Math.max(at(22, 13), at(1, 1), at(43, 1), at(1, 25), at(43, 25)).toFixed(3)]); }
    return { url: c.toDataURL('image/jpeg', 0.86), L };
  }, pick, film.filter((_, i) => i % Math.max(1, Math.round(film.length / 90)) === 0), t0);
  fs.writeFileSync(`${out}/${k}-${q}.jpg`, Buffer.from(r.url.split(',')[1], 'base64'));
  const dark = r.L.filter((v) => v[2] < 0.03), every = Math.max(1, Math.round(r.L.length / 22));
  check(`${k}: something to see all the way`, dark.length === 0, `${film.length} pictures, darkest ${Math.min(...r.L.map((v) => v[1]))}${dark.length ? `, dark at ${dark.map((v) => v[0]).slice(0, 6).join(' ')} ms` : ''}`);
  console.log(`   brightness: ${r.L.filter((_, i) => i % every === 0).map((v) => `${(v[0] / 1000).toFixed(1)}:${Math.round(v[1] * 100)}`).join(' ')}`);
}

// ---- two windows
async function two() {
  const A = await launch(), B = await launch(), room = 'flow' + Math.random().toString(36).slice(2, 8);
  const url = (pid, sp, ch) => `${base}/?ch=${ch}&nolock&mute&q=low&room=${room}&pid=${pid}&sp=${sp}`;
  const a = await page(A, url('alphaF', 'loggerhead', 0)), b = await page(B, url('bravoF', 'green', 0));
  const sees = (x) => x.p.waitForFunction(() => window.game && game.chapter && !game.frozen && game.coop.here && game.coop.partner && game.ui.fadeValue < 0.05, { timeout: 200000 }); await sees(a); await sees(b); await wait(2500);
  const st = (x) => x.p.evaluate(() => { const Q = game.coop.partner; return { ch: game.chapterIndex, on: game.passage.on, sky: Math.round(game.skyClock.ms / 1000), pos: game.player.pos.toArray().map((v) => +v.toFixed(1)), far: Q ? +Q.pos.distanceTo(game.player.pos).toFixed(1) : null, fade: game.ui.fadeValue, ctl: game.player.control, travel: game.travelTo, frozen: !!game.frozen, toast: [...document.querySelectorAll('#toasts > *')].map((e) => e.textContent).join(' / ') }; });
  const both = async () => Promise.all([st(a), st(b)]), J = JSON.stringify;
  // Inside one part of their life nobody is pulled along
  await a.p.evaluate(() => { game.goto(1); }); await wait(7000); let [s, t] = await both();
  check('the first one out of the nest leaves the other one in it', s.ch === 1 && t.ch === 0 && !t.travel, J([s.ch, t.ch, t.toast]));
  await a.p.evaluate(() => { game.player.invuln = 999; game.goto(2); }); await wait(6000); [s, t] = await both();
  check('and swims while the other one is still in the egg', s.ch === 2 && t.ch === 0 && !t.travel, J([s.ch, t.ch]));
  await b.p.evaluate(() => { game.goto(1); }); await wait(6000); [s, t] = await both(); check('the second one comes up on her own beach', s.ch === 2 && t.ch === 1 && t.ctl, J([s.ch, t.ch, t.ctl]));
  await wait(6000); [s, t] = await both(); check('and is not pulled into the sea', t.ch === 1, J([s.ch, t.ch]));
  await b.p.evaluate(() => { game.player.invuln = 999; game.goto(2); }); await wait(5000);
  // Together from here on: the same moment, the same sky. (To 7 from before the place where the last way ashore begins by itself: journey.js, 96 off the beach)
  for (const [i, secs, prep] of [[3, 9, null], [4, 12, () => { game.player.growth = 0.95; }], [5, 6, null], [6, 9, null], [7, 10, () => { game.player.placeAt(new game.player.pos.constructor(game.net.slot ? 2 : -2, -4, -125), 0, 'swim'); }]]) {
    if (prep) { await a.p.evaluate(prep); await b.p.evaluate(prep); await wait(1200); }
    const arm = (x) => x.p.evaluate(() => { game.passage.began = 0; });
    await arm(a); await arm(b); const who = i % 2 ? a : b; await who.p.evaluate((n) => { game.player.invuln = 999; game.goto(n); }, i); await wait(secs * 1000);
    const [ga, gb] = await Promise.all([a, b].map((x) => x.p.evaluate(() => game.passage.began))); [s, t] = await both();
    check(`to ${i}: both are there`, s.ch === i && t.ch === i, J([s.ch, t.ch, s.toast, t.toast]));
    check(`to ${i}: both set out in the same moment`, ga && gb && Math.abs(ga - gb) < 80, ga && gb ? `${Math.round(Math.abs(ga - gb))} ms apart` : J([ga, gb]));
    check(`to ${i}: the same sky, side by side`, Math.abs(s.sky - t.sky) <= 6 && (i === 5 || (s.far !== null && s.far < 25)), `sky ${s.sky - t.sky} s apart, ${s.far} units between them`);
    await wait(i === 5 ? 6000 : 1500);
  }
  // one of them has the pause panel open: she is there at once, behind it
  for (const x of [a, b]) await x.p.evaluate(() => { game.goto(2, { alone: true, hard: true }); }); await wait(7000);
  await b.p.evaluate(() => { game.pause(); }); await wait(500); await a.p.evaluate(() => { game.goto(3); }); await wait(8000); [s, t] = await both();
  check('paused: she is taken along behind the panel', s.ch === 3 && t.ch === 3, J([s.ch, t.ch]) ); await b.p.evaluate(() => { game.resume(); }); await wait(500);
  // And when it is the Gathering, 800 units away: beside the other one, not beside the place she left. The same for one who has just been caught
  for (const how of ['paused', 'caught']) {
    if (how === 'caught') { for (const x of [a, b]) await x.p.evaluate(() => { game.net.shared.ch = 3; game.player.growth = 0.6; game.goto(3, { alone: true, hard: true }); }); await wait(3000); await a.p.evaluate(() => { game.net.setShared({ ch: 3 }); }); await wait(5000); } // (young again, or the reef sends them on at once, and the room must not remember that they have been further already)
    for (const x of [a, b]) await x.p.evaluate(() => { game.player.growth = 0.6; game.player.invuln = 999; });
    await b.p.evaluate((how) => { const P = game.player; if (how === 'paused') game.pause(); else { P.invuln = 0; P.hurt(999, null, 'shark'); } }, how); await wait(how === 'paused' ? 500 : 3000);
    const was = await b.p.evaluate(() => [game.paused, game.caught.on]); await a.p.evaluate(() => { game.goto(4); }); await wait(14000); if (how === 'paused') await b.p.evaluate(() => { game.resume(); }); await wait(1500); [s, t] = await both();
    check(`${how} when the other one sets out for the Gathering: there too, side by side`, (how === 'paused' ? was[0] : was[1]) && s.ch === 4 && t.ch === 4 && t.far !== null && t.far < 25 && t.ctl, J([was, s.ch, t.ch, s.pos, t.pos]));
  }
  // the year of the dance is told in the same chapter: nobody stays behind for that either
  await b.p.evaluate(() => { game.pause(); }); await wait(500); await a.p.evaluate(() => { game.goto(5); }); await wait(12000); await b.p.evaluate(() => { game.resume(); }); await wait(1000); [s, t] = await both();
  check('paused when the other one goes on to the dance: she comes along', s.ch === 5 && t.ch === 5, J([s.ch, t.ch]));
  check('two windows: no errors', !a.errs.length && !b.errs.length, a.errs.concat(b.errs).slice(0, 3).join(' | '));
}
if (arg('two', null)) await two(); else await one();
console.log(failed ? `${failed} FAILED` : 'ALL PASS'); process.exit(failed ? 1 : 0);
