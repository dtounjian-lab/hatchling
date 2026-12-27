// Her mate (src/chapters/mate.js): she chooses, nobody else does, and then they dance.
//   node tools/mate-test.mjs --base http://localhost:5173 --q low --part choose,six,beat,shots,pace
//   node tools/mate-test.mjs --base http://localhost:8787 --part two,alone  two windows in a room (npm run build, wrangler dev)
import fs from 'node:fs';
import { arg, wait, check, tally, launch, page, pct } from './life-bot.mjs';
const base = arg('base', 'http://localhost:5173'), q = arg('q', 'low'), out = arg('shots', '.shots/mate'), parts = arg('part', 'choose,six,beat,shots,pace').split(','), J = JSON.stringify, SIX = ['swift', 'strong', 'golden', 'diver', 'rover', 'gentle'];
fs.mkdirSync(out, { recursive: true });
const shot = (x, n) => x.p.screenshot({ path: `${out}/${n}-${q}.jpg`, type: 'jpeg', quality: 88 }), url = `${base}/?nolock&mute&fresh&ch=5&q=${q}`;
const errors = (x) => check('no errors on the page', !x.errs.length, x.errs.slice(0, 3).join(' | '));

if (parts.includes('choose')) {
  const b = await launch(), x = await page(b, url);
  const a = await x.fast({ idle: true }, 90, 'C.mine || G.chapterIndex !== 5'); check('a minute and a half without a key: nobody is chosen for her', !a.ok, J(await x.ev(() => [game.stats.sire || null, game.chapter.R, window.__said])));
  // real keys now, all the ones she steers with
  for (const k of ['KeyA', 'KeyD', 'ArrowLeft', 'ArrowRight', 'KeyA', 'KeyD', 'KeyW', 'ArrowUp']) { await x.p.keyboard.down(k); await wait(2500); await x.p.keyboard.up(k); } const s = await x.ev(() => [!!game.chapter.mine, game.stats.sire || null, game.chapterIndex]);
  check('20 seconds of steering: still nobody', !s[0] && !s[1] && s[2] === 5, J(s)); errors(x); await b.close();
}
if (parts.includes('six')) {
  const b = await launch(); for (const id of SIX) {
    const x = await page(b, url), t0 = await x.ev(() => game.time), a = await x.fast({ pick: id }, 90, 'C.mine'), s = await x.ev(() => ({ sire: game.stats.sire, said: window.__said.slice(-2) })); check(`${id}: she can have him`, a.ok && s.sire === id, `${(a.t - t0).toFixed(0)} s, ${J(s)}`); if (x.errs.length) errors(x); await x.p.close();
  } await b.close();
}
if (parts.includes('beat')) {
  const b = await launch(); for (const [name, o, ok] of [['on the beat', { off: 0 }, (d) => d > 0.9], ['half a beat beside it', { off: 0.575 }, (d) => d < 0.25], ['only hammering', { hammer: 4 }, (d) => d > 0 && d <= 0.35], ['nothing at all', { still: true }, (d) => d === 0]]) {
    const x = await page(b, url); await x.fast({ pick: 'golden', ...o }, 90, 'C.mine'); const a = await x.fast({ ...o }, 120, 'G.passage.on || G.chapterIndex === 6'), s = await x.ev(() => ({ d: game.stats.dance, ch: game.chapterIndex, eggs: !!game.player.eggs, said: window.__said.slice(-5) }));
    check(`${name}: the dance ends by itself, and the sea goes on`, a.ok && s.eggs && ok(s.d), J(s)); await x.ev(() => { game.trying = false; }); await x.p.waitForFunction(() => game.chapterIndex === 6 && !game.passage.on, { timeout: 60000 }).catch(() => {}); const e = await x.ev(() => [game.chapterIndex, game.player.mode, game.player.control, !!game.rig.override]); check('   and she swims home by herself', e[0] === 6 && e[1] === 'swim' && e[2], J(e)); if (x.errs.length) errors(x); await x.p.close();
  } await b.close();
}
if (parts.includes('shots')) {
  const b = await launch(+arg('w', 1280), +arg('h', 720)), x = await page(b, url); await wait(5000); await shot(x, 'm1-ring'); await wait(3500); await shot(x, 'm2-ring');
  for (const id of SIX) { await x.fast({ pick: id, look: true }, 40, `C.near && C.near.id === '${id}'`); await x.live({ pick: id, look: true }); await wait(2600); await x.still(); await wait(500); await shot(x, `n-${id}`); }
  // all of them in a row, to be told apart at a glance
  await x.ev(() => { const G = game, C = G.chapter; window.__was = C.update; C.update = () => {}; G.player.model.group.visible = false; const c = G.camera, f = c.position.clone(); C.six.forEach((m, i) => { m.pos.set(C.c.x + (i % 3 - 1) * 3.3, -11 - Math.floor(i / 3) * 3, C.c.z); m.yaw = Math.PI / 2; m.pitch = 0; m.roll = 0.8; m.spin = 0; m.draw(0); }); G.rig.override = { pos: f.set(C.c.x, -10.5, C.c.z + 10), look: f.clone().set(C.c.x, -12.4, C.c.z), fov: 48, follow: 50, lambda: 50 }; G.player.pos.set(C.c.x, -10, C.c.z + 14); });
  await x.ev(() => { for (const e of document.querySelectorAll('#hud, .suitor-card')) e.style.visibility = 'hidden'; }); await wait(1200); await shot(x, 'o-six'); await x.ev(() => { for (const e of document.querySelectorAll('#hud, .suitor-card')) e.style.visibility = ''; }); await x.ev(() => { game.chapter.update = window.__was; game.rig.override = null; game.player.model.group.visible = true; });
  await x.fast({ pick: arg('pick', 'golden') }, 60, 'C.mine'); await x.live({ off: 0 }); await shot(x, 'p0-his'); let k = 0;
  for (const t of [-2.5, -0.4, 5.2, 7.5, 10.5, 12.5, 14.8, 16.8, 20, 22, 24.4, 27, 29, 32, 34, 36.6, 38.5, 42, 45, 47.5, 50.5, 54, 57.5, 59.6, 62, 65, 68, 71, 73.4]) { await x.p.waitForFunction((t) => game.chapterIndex !== 5 || game.chapter.clock() >= t, { timeout: 40000 }, t).catch(() => {}); await shot(x, `q${String(++k).padStart(2, '0')}-${t}`); }
  for (let i = 1; i < 6; i++) { await wait(1200); await shot(x, `r${i}-eggs`); } console.log(J(await x.ev(() => [game.stats.dance, game.stats.sire, window.__said]))); errors(x); await b.close();
}
if (parts.includes('pace')) {
  const b = await launch(1000, 600), x = await page(b, url), progs = () => x.ev(() => game.renderer.info.programs.length), n0 = await progs(); await wait(1500); const g = {}; await x.live({ off: 0 }); await x.ev(() => { window.__gaps.on = true; });
  for (const [ph, until] of [['choosing', () => game.chapter.mine], ['dance', () => game.chapterIndex !== 5 || game.chapter.clock() > game.chapter.song.long], ['drift', () => game.chapterIndex !== 5 || game.passage.on]]) { await x.ev(() => { window.__gaps.list.length = 0; }); await x.p.waitForFunction(until, { timeout: 120000 }).catch(() => {}); g[ph] = await x.ev(() => window.__gaps.list.slice()); if (ph === 'choosing') await x.ev(() => {}); }
  const n1 = await progs(); for (const k in g) console.log(`   ${k}: ${g[k].length} frames, ${(1000 * g[k].length / g[k].reduce((a, v) => a + v, 1)).toFixed(1)} a second, p99 ${pct(g[k], 0.99).toFixed(1)} ms, longest ${Math.max(0, ...g[k]).toFixed(0)}`);
  check('even frames in every part', Object.values(g).every((l) => l.length > 100 && pct(l, 0.99) < 18)); check('no shader is built while she plays', n1 === n0, `${n0} to ${n1}`); check('and the dance in real time was met', (await x.ev(() => game.stats.dance)) > 0.85, String(await x.ev(() => game.stats.dance))); errors(x); await b.close();
}
if (parts.includes('two')) {
  const A = await launch(960, 600), B = await launch(960, 600), room = 'mate' + Math.random().toString(36).slice(2, 8), u = (pid, sp) => `${base}/?ch=5&nolock&mute&q=low&room=${room}&pid=${pid}&sp=${sp}`;
  const a = await page(A, u('alphaM', 'loggerhead')), c = await page(B, u('bravoM', 'green')); for (const x of [a, c]) await x.p.waitForFunction(() => game.coop.here && game.coop.partner && game.chapterIndex === 5, { timeout: 60000 });
  const see = (x) => x.ev(() => { const C = game.chapter, r = (v) => Math.round(v * 100) / 100; return { ch: game.chapterIndex, st: C.stage, me: game.net.slot || 0, own: C.six && C.six.map((m) => m.owner), at: C.six && C.six.map((m) => m.pos.toArray().map(r)), t0: C.t0 && C.t0.map(r), t: C.clock && r(C.clock()), P: game.player.pos.toArray().map(r), sire: game.stats.sire, dance: game.stats.dance, said: (window.__said || []).slice(-4), goal: document.getElementById('hudObjective').textContent }; });
  await wait(5000); let far = 0; for (let i = 0; i < 25; i++) { const [m, n] = await Promise.all([see(a), see(c)]); m.at.forEach((p, k) => { far = Math.max(far, Math.hypot(...p.map((v, j) => v - n.at[k][j]))); }); await wait(150); } check('the same six at the same place in both windows', far < 4, `${far.toFixed(2)} apart at most`);
  // both go to the golden one, and ask for him at the same moment
  await a.live({ pick: 'golden', look: true }); await c.live({ pick: 'golden', look: true }); for (const x of [a, c]) await x.p.waitForFunction(() => game.chapter.near && game.chapter.near.id === 'golden', { timeout: 60000 }).catch(() => {}); await wait(900); await shot(a, 'two-both-a'); await shot(c, 'two-both-b');
  await Promise.all([a.live({ pick: 'golden' }), c.live({ pick: 'golden' })]); await wait(1900); for (const x of [a, c]) await x.still(); const [m, n] = await Promise.all([see(a), see(c)]), g = SIX.indexOf('golden');
  check('one of them has him, and both windows say the same', m.own[g] >= 0 && m.own[g] === n.own[g] && [m, n].filter((s) => s.sire === 'golden').length === 1, J([m.own, n.own, m.sire, n.sire])); console.log('  ', J([m.said, n.said]));
  const lost = m.sire === 'golden' ? c : a, won = lost === a ? c : a; await wait(1500); await shot(won, 'two-won'); await shot(lost, 'two-lost'); check('she who has him may wait and swim', (await see(won)).st === 'chosen', (await see(won)).goal); await lost.live({ pick: 'diver', off: 0.03 }); await won.live({ off: -0.02 });
  for (const x of [a, c]) await x.p.waitForFunction(() => game.chapter.clock && game.chapter.clock() > 8, { timeout: 90000 }).catch(() => {}); const [r, s] = await Promise.all([see(a), see(c)]); check('both dance, to one and the same beat', r.t0[0] === r.t0[1] && Math.abs(r.t0[0] - s.t0[0]) < 0.02 && Math.abs(r.t - s.t) < 0.15, J([r.t0, s.t0, r.t, s.t])); await shot(a, 'two-dance-a'); await shot(c, 'two-dance-b');
  // one window closes in the middle of it, and comes back
  await a.p.waitForFunction(() => game.chapter.clock() > 24, { timeout: 60000 }).catch(() => {}); await c.p.reload(); await wait(2500); await shot(a, 'two-alone'); await c.p.waitForFunction(() => window.game && game.chapter && !game.frozen && game.coop.here, { timeout: 90000 }).catch(() => {}); await wait(2500); const back = await c.ev(() => [game.chapterIndex, game.chapter.stage, game.chapter.clock && Math.round(game.chapter.clock())]), here = await see(a); check('she who comes back finds the dance where it is', here.ch !== 5 || (back[1] === here.st && Math.abs(back[2] - here.t) < 6), J([back, here.st, here.t]));
  await a.p.waitForFunction(() => game.chapterIndex === 6, { timeout: 150000 }).catch(() => {}); await wait(9000); const [e, f] = await Promise.all([see(a), see(c)]); check('and both go home', e.ch === 6 && f.ch === 6, J([e.ch, f.ch, e.dance, f.dance])); errors(a); await A.close(); await B.close();
}
if (parts.includes('alone')) {
  // one of them is quick and goes home by a key, while the other one is still looking at them. And then she takes her time, and has all of it too
  const A = await launch(800, 500), B = await launch(800, 500), room = 'solo' + Math.random().toString(36).slice(2, 8), u = (pid, sp) => `${base}/?ch=5&nolock&mute&q=low&room=${room}&pid=${pid}&sp=${sp}`;
  const a = await page(A, u('alphaN', 'loggerhead')), c = await page(B, u('bravoN', 'green')); for (const x of [a, c]) await x.p.waitForFunction(() => game.coop.here && game.coop.partner && game.chapterIndex === 5, { timeout: 60000 });
  await c.live({ look: true, pick: 'rover' }); await a.live({ pick: 'swift', off: 0 }); await a.p.waitForFunction(() => game.chapter.askE, { timeout: 90000 }).catch(() => {}); await a.p.keyboard.press('KeyE');
  await a.p.waitForFunction(() => game.chapter.askGo, { timeout: 150000 }).catch(() => {}); const see = (x) => x.ev(() => ({ ch: game.chapterIndex, st: game.chapter.stage, near: game.chapter.near && game.chapter.near.id, sire: game.stats.sire, dance: game.stats.dance, hudPrompt: document.getElementById('hudPrompt').textContent, line: document.getElementById('hudObjective').textContent, said: window.__said.slice(-4) }));
  const w = await see(a); check('she has danced, the other one has not chosen: she may go home by a key', /Press E/.test(w.hudPrompt) && w.ch === 5, J(w)); await a.p.keyboard.press('KeyE'); await a.p.waitForFunction(() => game.chapterIndex === 6 && !game.passage.on, { timeout: 30000 }).catch(() => {}); await wait(9000);
  const [m, n] = await Promise.all([see(a), see(c)]); check('she goes home, and the other one goes on choosing', m.ch === 6 && n.ch === 5 && n.st === 'choose' && !n.sire, J([m, n])); await shot(c, 'alone-b');
  await c.live({ pick: 'rover', off: 0 }); await c.p.waitForFunction(() => game.chapterIndex === 6 && !game.passage.on, { timeout: 160000 }).catch(() => {}); const [r, s] = await Promise.all([see(a), see(c)]); check('and she has her mate and her dance, and comes after', s.ch === 6 && s.sire === 'rover' && s.dance > 0.8 && r.ch === 6, J([r.ch, s])); errors(a); errors(c); await A.close(); await B.close();
}
console.log(tally.failed ? `${tally.failed} failed` : 'all good'); process.exit(tally.failed ? 1 : 0);
