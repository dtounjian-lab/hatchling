// Plays the whole game the way a person does: from the title, with real key presses and real mouse movement under pointer
// lock, in one go. It may look at the game's state (as eyes would) but only ever acts through the keyboard and the mouse.
//   node tools/human.mjs --base <url> --out .shots/human [--sec 1500] [--shots 4] [--until 3] [--from 3 --extra '&g=0.95&q=low']   (from: straight into that chapter)
import { launch, HOOK, RECORD, pct, args } from './pace.mjs';
import fs from 'node:fs';
const base = args.base || 'http://localhost:4173', out = args.out || '.shots/human', maxSec = +(args.sec || 1800), every = +(args.shots || 5);
fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
const b = await launch(), p = await b.newPage(), errs = [], log = [];
p.on('pageerror', (e) => errs.push(String(e).slice(0, 200)));
p.on('console', (m) => { if (m.type() === 'error' && !/404|favicon/.test(m.text())) errs.push('console: ' + m.text().slice(0, 200)); });
await p.evaluateOnNewDocument(HOOK);
await p.goto(`${base}/?mute${args.from ? `&fresh&ch=${args.from}` : ''}${args.extra || ''}`, { waitUntil: 'load' });
await p.evaluate(RECORD);
const t0 = Date.now(), T = () => (Date.now() - t0) / 1000, wait = (ms) => new Promise((r) => setTimeout(r, ms));
const say = (s) => { const l = `${T().toFixed(1).padStart(6)}s  ${s}`; log.push(l); console.log(l); };
for (let i = 0; ; i++) { const st = await p.evaluate(() => (window.game ? game.state : 'no game')); if (st === 'title' || (args.from && st === 'play')) break; if (i % 40 === 39) say(`waiting for the title: ${st} ${await p.evaluate(() => new Promise((r) => { let k = 0; const t = performance.now(); const f = () => { k++; if (performance.now() - t < 1000) requestAnimationFrame(f); }; requestAnimationFrame(f); setTimeout(() => r(k + ' frames a second'), 1100); }))} ${errs.slice(-2).join(' / ')}`); if (i > 600) throw new Error('no title'); await wait(250); }
say('title is up');
let mx = 480, my = 300; if (args.from) { await wait(1500); await p.mouse.click(mx, my); } else {
await wait(1500); await p.screenshot({ path: `${out}/000-title.jpg`, type: 'jpeg', quality: 80 });
const box = await (await p.$('#beginBtn')).boundingBox();
mx = box.x + box.width / 2; my = box.y + box.height / 2;
await p.mouse.move(mx, my); await p.mouse.click(mx, my); say('clicked Begin');
await wait(1300); await p.screenshot({ path: `${out}/001-begins.jpg`, type: 'jpeg', quality: 80 });
const go2 = await (await p.$('#bgGo')).boundingBox(); if (go2) { mx = go2.x + go2.width / 2; my = go2.y + go2.height / 2; await p.mouse.move(mx, my); await p.mouse.click(mx, my); say('clicked Begin on the sky screen'); }
}
await p.waitForFunction(() => game.chapter && !game.frozen, { timeout: 120000 }); say('first chapter; pointer locked: ' + await p.evaluate(() => game.input.locked));
const down = new Set();
const hold = async (k, on) => { if (on && !down.has(k)) { down.add(k); await p.keyboard.down(k); } else if (!on && down.has(k)) { down.delete(k); await p.keyboard.up(k); } };
const tap = async (k) => { await p.keyboard.press(k, { delay: 40 }); };
// turn by moving the mouse: no more than a hand would in a tenth of a second
const turn = async (dyaw, dpitch) => { const lim = (v) => Math.max(-0.3, Math.min(0.3, v)); const dx = -lim(dyaw) / 0.0022, dy = -lim(dpitch) / 0.0022; if (Math.abs(dx) + Math.abs(dy) < 3) return; mx += dx; my += dy; await p.mouse.move(mx, my, { steps: 3 }); };
let ch = -9, chT = 0, n = 0, lastShot = -99, prev = null, still = 0, dodge = 0, dodgeDir = 1, lastObj = '', lastDist = 0; const spent = {};
while (T() < maxSec) {
  const s = await p.evaluate(() => {
    const G = game, P = G.player, C = G.chapter; if (G.state !== 'play') return { state: G.state };
    const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
    const to = (q) => { const dx = q.x - P.pos.x, dy = q.y - P.pos.y, dz = q.z - P.pos.z, h = Math.hypot(dx, dz); return { yaw: wrap(Math.atan2(dx, dz) - P.aimYaw), pitch: Math.atan2(dy, h) - P.aimPitch, d: Math.hypot(h, dy) }; };
    const o = { state: 'play', caught: !!(G.caught && G.caught.on), ch: G.chapterIndex, frozen: G.frozen, fade: G.ui.fadeValue, stage: C && C.stage, pos: [P.pos.x, P.pos.y, P.pos.z], growth: P.growth, breath: P.breath, health: P.health, control: P.control, obj: document.getElementById('hudObjective')?.textContent || G.ui.objText || '', prompt: G.ui.promptText || '', surf: P.atSurface, yaw: P.aimYaw, locked: G.input.locked, paused: G.paused, mode: P.mode, cam: G.camera.position.distanceTo(P.pos), size: P.size, view: G.rig.view };
    if (o.ch === 1) o.go = { yaw: wrap(Math.PI - P.aimYaw), pitch: 0.08 - P.aimPitch };
    if (o.ch === 2) { o.go = { yaw: wrap(Math.PI - P.aimYaw), pitch: (P.breath < 0.3 ? 0.4 : P.pos.y > -1.2 ? -0.35 : 0) - P.aimPitch }; }
    if (o.ch === 3) {
      const cap = [0.3, 0.3, 0.55, 0.8, 1][G.zone], full = P.growth >= cap - 0.001;
      let best = null, bd = 1e9;
      if (!full) for (const it of G.food.items) { if (!it.alive || it.type === 'plastic') continue; const m = G.species.diet(it.type, P.growth); if (m < 0.5) continue; const d = it.pos.distanceTo(P.pos) - m * 6; if (d < bd) { bd = d; best = it; } }
      if (best && bd < 70) { o.go = to(best.pos); o.food = best.type; } else o.go = { yaw: wrap(Math.PI - P.aimYaw), pitch: (P.pos.z < -1040 ? -0.7 : P.pos.y < -14 ? 0.15 : -0.05) - P.aimPitch };
      if (P.breath < 0.28) o.up = true;
      // (down in the deep nothing asks her to leave: she looks about for three quarters of a minute, comes up, and stays up)
      const D = G.deep; if (D && D.isDown) window.__deep0 ??= G.time;
      if (window.__deep0 && G.time - window.__deep0 > 45) o.go = { yaw: wrap(0 - P.aimYaw), pitch: (P.pos.y < -8 ? 0.95 : 0) - P.aimPitch };
    }
    // (fully grown, five of her kind have come: from now on the needle leads her)
    if (o.ch === 3 && C.meet && C.meet.on && G.parts.way.at) o.go = to(G.parts.way.at);
    if (o.ch === 4) { const at = C.phase === 'tiger' ? C.tiger && C.tiger.pos : G.parts.way.now && G.parts.way.at; if (at) o.go = to(at); else o.go = { yaw: 0, pitch: -P.aimPitch }; o.near = C.phase === 'tiger' || (C.phase === 'call' && at && o.go.d < 7); o.asks = !!C.asks; o.phase = C.phase; if (C.phase === 'tiger') { if (C.pass.met !== null) window.__brace = false; else if (/Hold Space/.test(o.prompt)) window.__brace = true; o.brace = !!window.__brace; } }
    // (she looks at four of the six before she takes one. Then she dances, as well as a hand does)
    if (o.ch === 5) { if (!C.mine) { const free = C.six.filter((m) => m.owner < 0), m = free.find((q) => !q.met) || free[2] || free[0]; o.go = to(m.pos); o.near = o.go.d < 4.6; o.take = !!C.near && C.saw && C.six.filter((q) => q.met).length >= 4; } else if (!window.__dance) { window.__dance = C; const N = C.song.notes; let i = 0; const f = () => { if (game.chapter !== C) return; const t = C.clock(), n = N[i]; if (n && t > n.t + 0.02 + 0.05 * Math.sin(i * 7)) { G.input.pressed.add('Space'); if (n.end) { G.input.keys.add('Space'); setTimeout(() => G.input.keys.delete('Space'), (n.end - n.t) * 1000); } i++; } requestAnimationFrame(f); }; f(); } }
    if (o.ch === 6) { const R = C.rescue, q = R && R.state === 'seen' ? R.pos : { x: 0, y: -10, z: 5 }; o.go = to(q); if (R && R.state !== 'seen') { const net = G.nets.nets.find((k) => P.pos.z < k.z + 2 && k.z - P.pos.z < 45); o.go.pitch = ((net ? -net.h - 4 : -9) - P.pos.y) * 0.06 - P.aimPitch; } if (P.breath < 0.2) o.up = true; }
    if (o.ch === 7 && C.sites) { const q = C.sites[0]; o.go = to({ x: q.x, y: P.pos.y, z: q.z }); o.go.pitch = 0.1 - P.aimPitch; }
    // what the eye would object to: text over text
    const vis = [...document.querySelectorAll('#hud *, .toast, #card *, .banner *, #prompt')].filter((e) => e.children.length === 0 && e.textContent.trim().length > 2 && e.checkVisibility({ opacityProperty: true, visibilityProperty: true })).map((e) => { let op = 1, q = e; while (q) { op *= +getComputedStyle(q).opacity; q = q.parentElement; } return { t: e.textContent.trim().slice(0, 40), r: e.getBoundingClientRect(), op }; }).filter((e) => e.op > 0.3 && e.r.width > 4);
    o.over = []; for (let i = 0; i < vis.length; i++) for (let j = i + 1; j < vis.length; j++) { const a = vis[i].r, c = vis[j].r; if (Math.min(a.right, c.right) - Math.max(a.left, c.left) > 6 && Math.min(a.bottom, c.bottom) - Math.max(a.top, c.top) > 5) o.over.push(vis[i].t + ' >< ' + vis[j].t); }
    return o;
  });
  if (s.state !== 'play') { say('state: ' + s.state); break; }
  if (s.caught) { say('   caught, and on as the next one'); await p.keyboard.up('Space'); await wait(1200); await p.keyboard.press("Enter"); await wait(2500); continue; }
  if (s.ch !== ch) { if (ch >= 0) spent[ch] = +(T() - chT).toFixed(0); say(`chapter ${s.ch + 1}`); ch = s.ch; chT = T(); prev = null; still = 0; }
  if (args.until && ch >= +args.until) break;
  if (T() - lastShot > every) { lastShot = T(); await p.screenshot({ path: `${out}/${String(++n).padStart(3, '0')}-c${ch + 1}-${Math.round(T())}s.jpg`, type: 'jpeg', quality: 72 }); }
  if (s.obj && s.obj !== lastObj && !/about \d/.test(s.obj)) { lastObj = s.obj; say(`   objective: ${s.obj}`); }
  for (const o of s.over || []) if (!log.some((l) => l.includes(o))) say(`   TEXT OVERLAP ${o}`);
  if (s.frozen || s.fade > 0.5) { await wait(100); continue; }
  if (s.paused) { say('   PAUSED unexpectedly'); await p.mouse.click(864, 500); await wait(300); continue; }
  if (ch === 0) { if (s.stage === 'pip') { await tap('Space'); await wait(160); } else if (s.stage === 'push') await hold('Space', true); else { await hold('Space', false); await hold('KeyW', s.stage === 'chamber'); } }
  else if (ch === 5 && !s.go) await hold('KeyW', false);
  else if (ch === 5 || ch === 4) { await hold('KeyW', !s.near); await turn(s.go.yaw, s.go.pitch); if (ch === 5) await hold('Space', !!s.take); else if (s.phase === 'tiger') await hold('Space', !!s.brace); else { await hold('Space', false); if (s.asks) await tap('Space'); } }
  else if (/Tap Space/.test(s.prompt)) { await tap('Space'); await wait(70); }
  else if (/Hold Space/.test(s.prompt)) { await hold('KeyW', false); await hold('Space', true); }
  else if (s.go) {
    await hold('Space', false); await hold('KeyW', true);
    if (prev) { const d = Math.hypot(s.pos[0] - prev[0], s.pos[1] - prev[1], s.pos[2] - prev[2]); still = s.control && d < 0.02 ? still + 1 : Math.max(0, still - 2); }
    prev = s.pos;
    if (still > 14) { say(`   STUCK at ${s.pos.map((v) => v.toFixed(1))} heading ${s.yaw.toFixed(2)} (${s.mode})`); await p.screenshot({ path: `${out}/stuck-${n}-c${ch + 1}.jpg`, type: 'jpeg', quality: 80 }); still = 0; dodge = 14; dodgeDir = -dodgeDir; }
    let { yaw, pitch } = s.go; if (dodge > 0) { dodge--; yaw = 0.25 * dodgeDir; }
    if (s.up) pitch = 0.7;
    await turn(yaw, pitch);
    if (ch !== 7 && Math.random() < 0.02) await tap('ShiftLeft');
  }
  await wait(60);
}
spent[ch] = +(T() - chT).toFixed(0);
for (const k of [...down]) await p.keyboard.up(k);
await wait(1500); await p.screenshot({ path: `${out}/zzz-end.jpg`, type: 'jpeg', quality: 80 });
say('seconds in each chapter: ' + JSON.stringify(spent));
const rows = await p.evaluate(() => window.__rec.rows); fs.writeFileSync(`${out}/rows.json`, JSON.stringify(rows));
let dark = 0; const play = rows.filter((r) => { if (r[10] > 0 || r[14]) dark = r[0]; return r[2] === 'play' && r[0] > dark + 1200; });
for (const c of [...new Set(play.map((r) => r[3]))]) { const g = play.filter((r) => r[3] === c).map((r) => r[1]); say(`frames ch ${c + 1}: ${g.length}, fps ${(1000 * g.length / g.reduce((a, q) => a + q, 0)).toFixed(1)}, p99 ${pct(g, 0.99).toFixed(1)}, max ${Math.max(...g).toFixed(0)}, over 25 ms ${g.filter((x) => x > 25).length}, over 33 ms ${g.filter((x) => x > 33.5).length}`); }
say('tiers seen: ' + [...new Set(play.map((r) => r[4] + '@' + r[5]))].join(', ') + `; errors: ${errs.length} ${[...new Set(errs)].slice(0, 4).join(' / ')}`);
fs.writeFileSync(`${out}/log.txt`, log.join('\n'));
await b.close(); process.exit(0);
