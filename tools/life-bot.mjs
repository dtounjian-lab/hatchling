// What the tests of the grown up part of her life share (gathering-test.mjs, mate-test.mjs): a browser, a page, and somebody who plays. The bot looks
// at what is on the screen (the needle, the prompt, where the shark is) and only ever answers with keys and the mouse.
import puppeteer from 'puppeteer-core';
export const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : process.argv[i + 1]; };
export const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const open = []; process.on('exit', () => { for (const b of open) { try { b.process().kill(); } catch (e) { /* closed already */ } } });
export const tally = { failed: 0 };
export const check = (n, ok, info = '') => { if (!ok) tally.failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${info ? `  (${info})` : ''}`); };
export const launch = async (width = 1000, height = 600) => { const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', protocolTimeout: 400000, defaultViewport: { width, height, deviceScaleFactor: 1 }, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] }); open.push(b); return b; };

const BOT = () => {
  window.__late = 0;
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  // o: at (seconds into the shark's pass at which Space goes down), never, off (seconds beside the beat), hammer (so many keys a second, and no ear for the tune), pick (the male she wants), idle
  window.__bot = (o = {}) => {
    const G = game, P = G.player, C = G.chapter, I = G.input, K = I.keys, hold = (k, on) => { if (on) { if (!K.has(k)) I.pressed.add(k); K.add(k); } else K.delete(k); };
    for (const k of ['KeyW', 'KeyA', 'KeyD']) K.delete(k); if (o.idle || !C || G.frozen) { K.delete('Space'); return; }
    if (P.entangled) { K.delete('Space'); if (Math.random() < 0.12) hold('Space', true); return; } // (tap, tap: out of a net)
    const w = G.parts.way, ch = G.chapterIndex; let at = null, stop = 0, held = false;
    if (ch === 4) { if (C.phase === 'tiger') at = C.tiger && C.tiger.pos; else if (C.phase !== 'end') at = w.now && w.at; stop = C.phase === 'call' ? 7 : 0; if (C.phase === 'tiger') { stop = 1e9; const p = C.pass, t = G.time - p.t0; held = !o.never && p.met === null && t > 3 + (o.at ?? 1.4); } }
    else if (ch === 5) {
      const t = C.clock ? C.clock() : -99; if (t > -1) { // the dance: Space on the beat, or beside it by o.off seconds (o.still: never)
        if (o.still) { K.delete('Space'); return; } if (o.hammer) { hold('Space', (G.time * o.hammer) % 1 < 0.5); return; } const N = C.song.notes; if (C !== window.__in) { window.__in = C; window.__i = 0; window.__down = false; } let n = N[window.__i]; if (n && !window.__down && t > n.t + (o.off || 0) + 0.4) { while (n && t > n.t + (o.off || 0) + 0.1) n = N[++window.__i]; }
        if (n && t >= n.t + (o.off || 0)) { if (!window.__down) { K.delete('Space'); hold('Space', true); window.__down = true; } if (t >= (n.end || n.t) + (o.off || 0) + 0.04) { K.delete('Space'); window.__i++; window.__down = false; } } else K.delete('Space'); return; }
      if (C.mine) { K.delete('Space'); return; } const free = C.six.filter((m) => m.owner < 0), m = (o.pick && free.find((q) => q.id === o.pick)) || free.find((q) => !q.met) || free[0]; at = m && m.pos; stop = 4.4; held = !o.look && !!C.near && C.saw /* (his card is on the screen: a key that went down before it is for nobody) */ && (o.pick ? C.near === m : C.six.filter((q) => q.met).length >= 3); }
    else at = o.to || (w.now && w.now.up ? { x: P.pos.x + Math.sin(P.yaw) * 9, y: P.pos.y + 40, z: P.pos.z + Math.cos(P.yaw) * 9 } : w.now && w.at); // (the arrow that points up: up)
    if (at) {
      const y = at.y ?? P.pos.y, dx = at.x - P.pos.x, dz = at.z - P.pos.z, h = Math.hypot(dx, dz), e = wrap(Math.atan2(dx, dz) - P.yaw), up = P.breath < 0.3 && ch !== 4 ? 0.8 : Math.max(-1.2, Math.min(1.2, Math.atan2(y - P.pos.y, h)));
      hold('KeyA', e > 0.12); hold('KeyD', e < -0.12); I.mouseDY += Math.max(-60, Math.min(60, -(up - P.aimPitch) / 0.0022)); hold('KeyW', Math.abs(e) < 1.1 && h > stop);
    }
    if (ch === 4 && C.asks && Math.random() < 0.03) { hold('Space', true); setTimeout(() => K.delete('Space'), 90); } else if (ch === 4 && C.phase !== 'tiger' && !G.trying) { /* (the tap lets go by itself) */ } else hold('Space', !!held);
  };
  // hours in minutes: the game's own steps, without a picture
  window.__fast = async (o, sec, until) => { const G = game, end = G.time + sec, f = new Function('G', 'C', 'P', `return (${until})`); G.trying = true; const t0 = performance.now(); let n = 0;
    while (G.time < end && G.state === 'play') { if (G.frozen) { G.trying = false; await new Promise((r) => setTimeout(r, 60)); G.trying = true; continue; } window.__bot(o); G.update(1 / 60); G.input.endFrame(); if (window.__each) window.__each(G); if (++n % 40 === 0) await new Promise((r) => setTimeout(r, 0)); if (f(G, G.chapter, G.player)) break; if (performance.now() - t0 > 240000) break; }
    G.trying = false; G.input.keys.clear(); return { ok: !!f(G, G.chapter, G.player), t: G.time, ms: Math.round(performance.now() - t0) }; };
  // and in real time, with every frame drawn
  window.__live = (o) => { window.__o = o; if (window.__liveOn) return; window.__liveOn = true; const f = () => { if (window.__o) window.__bot(window.__o); requestAnimationFrame(f); }; requestAnimationFrame(f); };
  window.__still = () => { window.__o = null; game.input.keys.clear(); };
  window.__gaps = { on: false, list: [] }; let last = 0; const g = (t) => { requestAnimationFrame(g); if (window.__gaps.on) window.__gaps.list.push(t - last); last = t; }; requestAnimationFrame(g);
  window.__said = []; const u = game.ui; for (const k of ['toast', 'soft', 'prompt']) { const was = u[k].bind(u); u[k] = (t, ...r) => { if (t && window.__said[window.__said.length - 1] !== `${k}: ${t}`) window.__said.push(`${k}: ${t}`); return was(t, ...r); }; }
};
export const page = async (br, url) => {
  const p = await br.newPage(), errs = []; p.on('pageerror', (e) => errs.push(String(e.stack || e).slice(0, 500))); p.on('console', (m) => { if (m.type() === 'error' && !/favicon|404|Failed to load|WebSocket/.test(m.text())) errs.push(m.text().slice(0, 500)); });
  await p.goto(url, { waitUntil: 'load' });
  await p.waitForFunction(() => window.game && game.state === 'play' && game.chapter && !game.frozen && game.warmed && game.ui.fadeValue < 0.05 && !(game.passage && game.passage.on), { timeout: 200000 });
  await p.evaluate(BOT); return { p, errs, fast: (o, sec, until) => p.evaluate((a, b, c) => window.__fast(a, b, c), o, sec, until), live: (o) => p.evaluate((a) => window.__live(a), o), still: () => p.evaluate(() => window.__still()), ev: (f, ...a) => p.evaluate(f, ...a) };
};
export const pct = (a, k) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * k))] : 0; };
