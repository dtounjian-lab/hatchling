// The gathering (src/chapters/meeting.js, gathering.js): fully grown is a state and not a jump, and she leads the school to the end whoever plays.
//   node tools/gathering-test.mjs --base http://localhost:5173 --q low --part from,drop,places,play,shots,pace
//   node tools/gathering-test.mjs --base http://localhost:8787 --part two,apart,asleep   two windows in a room (npm run build, wrangler dev)
import fs from 'node:fs';
import { arg, wait, check, tally, launch, page, pct } from './life-bot.mjs';
const base = arg('base', 'http://localhost:5173'), q = arg('q', 'low'), out = arg('shots', '.shots/gathering'), parts = arg('part', 'from,drop,places,play,shots,pace').split(','), J = JSON.stringify;
fs.mkdirSync(out, { recursive: true });
const shot = (x, n) => x.p.screenshot({ path: `${out}/${n}-${q}.jpg`, type: 'jpeg', quality: 88 });
const errors = (x) => check('no errors on the page', !x.errs.length, x.errs.slice(0, 3).join(' | '));

if (parts.includes('from')) {
  const b = await launch(), x = await page(b, `${base}/?nolock&mute&fresh&ch=3&g=0.9&q=${q}`);
  // on her way down into the deep she eats the last meal: nothing may take her away from it
  await x.ev(() => { const P = game.player; P.placeAt(P.pos.clone().set(60, -12, -900), Math.PI, 'swim'); window.__trip = { ch: [], jump: 0, was: null }; window.__each = (G) => { const T = window.__trip, p = G.player.pos; if (T.was) T.jump = Math.max(T.jump, Math.hypot(p.x - T.was[0], p.y - T.was[1], p.z - T.was[2])); T.was = [p.x, p.y, p.z]; if (T.ch[T.ch.length - 1] !== G.chapterIndex) T.ch.push(G.chapterIndex); if (T.keep) G.player.growth = 0.9; }; window.__trip.keep = true; });
  const a = await x.fast({}, 90, "C.goal === 'drop'"); check('the drop is what the compass shows', a.ok, await x.ev(() => game.objText || document.getElementById('hudObjective').textContent));
  await x.ev(() => { window.__trip.keep = false; game.player.growth = 1; }); const c = await x.fast({}, 150, 'P.pos.y < -100'); const s1 = await x.ev(() => ({ ...window.__trip, y: game.player.pos.y, been: game.chapter.sawDeep, goal: game.chapter.goal, grown: game.chapter.grown }));
  check('grown on the way to the drop: she gets there, in the same chapter, and was never moved', c.ok && s1.ch.length === 1 && s1.jump < 1, J(s1));
  await shot(x, 'from-deep'); const o = await x.fast({}, 60, 'G.deep.isDown'), d = await x.fast({ idle: true }, 220, 'G.deep.enough || !G.deep.isDown');
  const s3 = await x.ev(() => ({ down: game.deep.isDown, enough: game.deep.enough, for: Math.round(game.deep.downT || 0), at: game.player.pos.toArray().map(Math.round), ch: game.chapterIndex, line: document.getElementById('hudObjective').textContent })); check('she can look about down there for as long as she likes, and then the way up is shown', o.ok && d.ok && s3.enough && s3.ch === 3, J([o.ok, s3])); const e = await x.fast({}, 160, 'C.grown && C.meet.on && P.pos.y > -60'); const s2 = await x.ev(() => ({ goal: game.chapter.goal, line: document.getElementById('hudObjective').textContent, five: game.crowd.agents.filter((a) => a.active && a.data.school).length, ch: game.chapterIndex }));
  check('up again, five turtles come for her', e.ok && s2.five === 5 && s2.ch === 3, J(s2)); await wait(1500); await shot(x, 'from-five');
  // she takes her time: nothing changes by itself
  const f = await x.fast({ idle: true }, 60, 'G.chapterIndex !== 3'); check('for a minute she does nothing: nothing happens to her', !f.ok); await wait(300);
  const g = await x.fast({}, 200, "C.goal === 'meet' && Math.hypot(P.pos.x + 90, P.pos.z + 930) < 60"); await wait(800); await shot(x, 'from-near'); check('and the needle leads to the meeting place', g.ok, J(await x.ev(() => [game.chapter.goal, ...game.player.pos.toArray().map(Math.round)])));
  await x.ev(() => { let was = null; window.__step = 0; const f = () => { const p = game.player.pos; if (was && !game.frozen) window.__step = Math.max(window.__step, p.distanceTo(was)); was = p.clone(); requestAnimationFrame(f); }; f(); }); await x.live({}); const at = await x.ev(() => new Promise((r) => { const f = () => { if (game.passage.on) r(game.player.pos.toArray()); else setTimeout(f, 30); }; f(); setTimeout(() => r(null), 30000); })); for (let i = 1; i <= 7; i++) { await wait(1100); await shot(x, `years-${i}`); }
  await x.p.waitForFunction(() => game.chapterIndex === 4 && !game.passage.on, { timeout: 40000 }).catch(() => {}); const to = await x.ev(() => [game.chapterIndex, ...game.player.pos.toArray(), window.__step]); check('the years go by where she is, and she swims on all the while', at && to[0] === 4 && to[4] < 1.5 && Math.hypot(at[0] - to[1], at[2] - to[3]) < 90, J([at && at.map(Math.round), to.slice(0, 4).map(Math.round), 'largest step of a frame ' + to[4].toFixed(2)])); await shot(x, 'years-8'); errors(x); await x.still();
  await b.close();
}
if (parts.includes('drop')) {
  // fully grown on the reef, the drop not seen yet, and the five have come for her. She stays with them where they gather: that is an answer
  const b = await launch(), begin = async (z) => { const x = await page(b, `${base}/?nolock&mute&fresh&ch=3&g=1&q=${q}`); await x.fast({ idle: true }, 30, 'C.grown'); await x.ev((z) => { const P = game.player; P.placeAt(P.pos.clone().set(-90, -14, z), Math.PI, 'swim'); }, z); return x; };
  const x = await begin(-905), a = await x.fast({ idle: true }, 6, "C.goal === 'drop'"); check('the drop is on the compass there', a.ok); await x.ev(() => { const U = game.ui, set = U.setObjective, L = (window.__line = []); U.setObjective = function (t) { if (L[L.length - 1] !== t) L.push(t); set.call(this, t); }; });
  const c = await x.fast({ idle: true }, 30, 'G.passage.on || G.chapterIndex === 4'), s = await x.ev(() => window.__line); check('she stays with the others: she is asked, and then her life goes on', c.ok && s.some((t) => /Stay with them/.test(t)), `${(c.t - a.t).toFixed(0)} s, ${J(s)}`); if (x.errs.length) errors(x); await x.p.close();
  const y = await begin(-830), d = await y.fast({}, 90, 'P.pos.y < -70 || G.chapterIndex !== 3 || G.passage.on'), e = await y.ev(() => [game.chapterIndex, game.chapter.goal, ...game.player.pos.toArray().map(Math.round)]); check('and whoever only swims past them on her way to the drop gets there', d.ok && e[0] === 3 && e[3] <= -69, J(e)); if (y.errs.length) errors(y); await b.close();
}
if (parts.includes('places')) {
  const b = await launch(); for (const [name, X, Y, Z] of [['the weed', 60, -14, -430], ['the reef', -40, -6, -140], ['the top', 0, -0.4, -720], ['the far side', 150, -16, -1180]]) {
    const x = await page(b, `${base}/?nolock&mute&fresh&ch=3&g=1&q=${q}`); await x.ev((a) => { const P = game.player; P.placeAt(P.pos.clone().set(...a), Math.PI, 'swim'); game.chapter.dropOff = true; }, [X, Y, Z]);
    const a = await x.fast({ idle: true }, 25, 'G.chapterIndex !== 3'), c = await x.fast({}, 260, 'G.passage.on || G.chapterIndex === 4'); const s = await x.ev(() => [game.chapterIndex, ...game.player.pos.toArray().map(Math.round)]); check(`grown in ${name}: hers until she is there, then on`, !a.ok && c.ok && Math.hypot(s[1] + 90, s[3] + 930) < 60, J(s)); errors(x); await x.p.close();
  } await b.close();
}
if (parts.includes('play')) {
  const b = await launch();
  for (const [name, o, max] of [['on time', {}, 260], ['holds it from the first word on', { at: -9 }, 260], ['always too late', { at: 9 }, 300], ['does nothing at all', { idle: true }, 300]]) {
    const x = await page(b, `${base}/?nolock&mute&fresh&ch=4&q=${q}`), t0 = await x.ev(() => { window.__p = {}; window.__each = (G) => { const C = G.chapter; if (C.phase && !(C.phase in window.__p)) window.__p[C.phase] = +G.time.toFixed(0); }; return game.time; });
    const a = await x.fast(o, max, 'G.chapterIndex === 5 || G.passage.on && G.passage.to === 5'), s = await x.ev(() => ({ p: window.__p, led: game.stats.led, said: window.__said.slice(-14), n: game.crowd.agents.filter((a) => a.active).length }));
    check(`${name}: through all of it in under five minutes`, a.ok && a.t - t0 < 300, `${(a.t - t0).toFixed(0)} s, ${J(s.p)}, led ${s.led}`); if (name === 'holds it from the first word on') check('   and that is in time: nothing breaks through', s.led === 1, s.said.slice(-8).join(' / ')); if (name === 'on time') { check('   all of it well: the most a school can give', s.led === 1); console.log('   ', s.said.join(' / ')); } errors(x); await x.p.close();
  } await b.close();
}
if (parts.includes('shots')) {
  const b = await launch(+arg('w', 1280), +arg('h', 720)), x = await page(b, `${base}/?nolock&mute&fresh&ch=4&q=${q}`); await wait(1500); await shot(x, 'a1-wait');
  const live = async (until, ms) => { await x.live({}); await x.p.waitForFunction(until, { timeout: ms }).catch(() => {}); };
  await x.fast({}, 30, 'C.asks'); await live('game.chapter.called > 0', 9000); await wait(350); await shot(x, 'a2-call'); await wait(700); await shot(x, 'a3-answer'); await live('game.chapter.joined', 14000); await wait(500); await shot(x, 'a4-join'); await wait(2200); await shot(x, 'a5-with-her'); await x.still();
  await x.fast({}, 120, "C.phase === 'river'"); await x.live({}); await wait(2500); await shot(x, 'b1-river'); for (let i = 1; i < 6; i++) { await x.p.waitForFunction((n) => game.chapter.gates > n || game.chapter.phase !== 'river', { timeout: 9000 }, 2 ** i - 1).catch(() => {}); await wait(250); await shot(x, `b${i + 1}-gate`); await wait(1300); await shot(x, `b${i + 1}-way`); }
  await x.p.waitForFunction(() => game.chapter.phase === 'tiger', { timeout: 40000 }).catch(() => {}); await wait(3200); await shot(x, 'c1-comes'); const at = (t) => x.p.waitForFunction((t) => game.chapter.phase !== 'tiger' || (game.time - game.chapter.pass.t0 >= t && game.chapter.pass.met === null), { timeout: 20000 }, t).catch(() => {}); await at(1.2); await shot(x, 'c2-circle'); await at(5); await shot(x, 'c3-turn'); await at(6.3); await shot(x, 'c4-run'); await x.p.waitForFunction(() => game.chapter.pass.met !== null, { timeout: 9000 }).catch(() => {}); await wait(250); await shot(x, 'c5-hold'); await wait(900); await shot(x, 'c6-off');
  await x.ev(() => { window.__o = { never: true }; }); await x.p.waitForFunction(() => game.chapter.pass.tries > 1, { timeout: 25000 }).catch(() => {}); await wait(350); await shot(x, 'c7-breaks'); await wait(1500); await shot(x, 'c8-apart'); await x.ev(() => { window.__o = {}; });
  await x.p.waitForFunction(() => game.chapter.phase === 'end', { timeout: 60000 }).catch(() => {}); for (let i = 1; i < 8; i++) { await wait(2100); await shot(x, `d${i}-rise`); } await x.p.waitForFunction(() => game.chapterIndex === 5, { timeout: 30000 }).catch(() => {}); await wait(600); await shot(x, 'e1-after'); errors(x); await b.close();
}
if (parts.includes('pace')) {
  const b = await launch(1000, 600), x = await page(b, `${base}/?nolock&mute&fresh&ch=4&q=${q}`); await wait(2500);
  const progs = () => x.ev(() => game.renderer.info.programs.length), n0 = await progs(); await x.live({}); const g = {}; await x.ev(() => { window.__gaps.on = true; });
  for (const ph of ['call', 'river', 'tiger', 'end']) { await x.ev(() => { window.__gaps.list.length = 0; }); await x.p.waitForFunction((k) => game.chapter.phase && game.chapter.phase !== k && !(k === 'call' && game.chapter.phase === 'wait') || game.chapterIndex === 5, { timeout: 170000 }, ph).catch(() => {}); g[ph] = await x.ev(() => window.__gaps.list.slice(5)); }
  const n1 = await progs(); for (const k in g) console.log(`   ${k}: ${g[k].length} frames, ${(1000 * g[k].length / g[k].reduce((a, v) => a + v, 1)).toFixed(1)} a second, p99 ${pct(g[k], 0.99).toFixed(1)} ms, longest ${Math.max(0, ...g[k]).toFixed(0)}, over 25 ms ${g[k].filter((v) => v > 25).length}`);
  check('even frames in every part', Object.values(g).every((l) => l.length > 100 && pct(l, 0.99) < 18)); check('no shader is built while she plays', n1 === n0, `${n0} to ${n1}`); errors(x); await b.close();
}
if (parts.includes('two')) {
  const A = await launch(960, 600), B = await launch(960, 600), room = 'gath' + Math.random().toString(36).slice(2, 8), u = (pid, sp) => `${base}/?ch=4&nolock&mute&q=low&room=${room}&pid=${pid}&sp=${sp}`;
  const a = await page(A, u('alphaG', 'loggerhead')), c = await page(B, u('bravoG', 'green')); for (const x of [a, c]) await x.p.waitForFunction(() => game.coop.here && game.coop.partner && game.chapterIndex === 4, { timeout: 60000 });
  const see = (x) => x.ev(() => { const C = game.chapter, g = C.groups && C.groups[0], s = C.tiger; return { t: +game.net.now().toFixed(0), ch: game.chapterIndex, ph: C.phase, j: C.joined, n: C.count ? C.count() : 0, g: g && [g.x, g.y, g.z], s: s && s.script ? s.pos.toArray() : null, pass: C.pass && C.pass.n, held: C.pass && C.pass.held, gates: C.gates }; });
  await a.live({}); await c.live({ at: 1.1 }); let worst = 0, shark = 0, bad = 0, seen = {}, closed = false, back = null; const t0 = Date.now(); await wait(2000);
  while (Date.now() - t0 < 230000) {
    const [m, n] = await Promise.all([see(a), see(c)]); seen[m.ph] = 1; if (m.ch === 5 && n.ch === 5) break;
    if (m.ph === n.ph && m.g && n.g) { const d = Math.hypot(m.g[0] - n.g[0], m.g[1] - n.g[1], m.g[2] - n.g[2]); worst = Math.max(worst, d); if (m.s && n.s) shark = Math.max(shark, Math.hypot(m.s[0] - n.s[0], m.s[1] - n.s[1], m.s[2] - n.s[2])); if (m.j !== n.j) bad++; }
    if (m.ph === 'tiger' && m.held === 1 && !closed) { closed = true; await shot(a, 'two-hold-a'); await shot(c, 'two-hold-b'); await c.p.reload(); await wait(2500); await shot(a, 'two-alone'); const r = await see(a); check('one window closed in the middle of the shark: the other one goes on', ['tiger', 'end'].includes(r.ph) || r.ch === 5, J(r)); const x = await c.p.waitForFunction(() => window.game && game.state === 'play' && game.chapter && !game.frozen, { timeout: 60000 }).then(() => 1).catch(() => 0); if (x) { await wait(1500); back = await see(c); check('and she comes back into the same moment', back.ch >= 4, J(back)); } break; }
    await wait(120);
  }
  check('one school in both windows', worst < 3 && bad < 4, `centers ${worst.toFixed(2)} apart at most, ${bad} looks with another count`); check('one shark in both windows', shark < 7, `${shark.toFixed(2)} apart at most`);
  await a.p.waitForFunction(() => game.chapterIndex === 5, { timeout: 150000 }).catch(() => {}); await wait(6000); const [m, n] = await Promise.all([see(a), see(c)]); check('both go on together', m.ch === 5 && n.ch === 5, J([m.ch, n.ch])); errors(a); errors(c); await A.close(); await B.close();
}
const pair = async (ch, extra = '') => {
  const A = await launch(800, 500), B = await launch(800, 500), room = 'gath' + Math.random().toString(36).slice(2, 8), u = (pid, sp) => `${base}/?ch=${ch}&nolock&mute&q=low&room=${room}&pid=${pid}&sp=${sp}${extra}`, a = await page(A, u('alphaH', 'loggerhead')), c = await page(B, u('bravoH', 'green'));
  for (const x of [a, c]) await x.p.waitForFunction((ch) => game.coop.here && game.coop.partner && game.chapterIndex === ch, { timeout: 60000 }, ch); return { a, c, close: async () => { errors(a); errors(c); await A.close(); await B.close(); } };
};
const look = (x) => x.ev(() => { const C = game.chapter, P = game.player, g = C.groups && C.groups[0], Q = game.coop.partner; return { ch: game.chapterIndex, ph: C.phase || C.goal, at: P.pos.toArray().map(Math.round), school: g && C.apart ? Math.round(C.apart(P)) : null, mate: Q ? Math.round(Q.pos.distanceTo(P.pos)) : null, joined: C.joined, line: document.getElementById('hudObjective').textContent, hudPrompt: game.ui.promptText || '', said: window.__said.slice(-5) }; });
if (parts.includes('apart')) {
  // one of them is where the others gather, the other one is on the reef: nobody is fetched, by no clock. One goes on by a key, the other one comes when she likes
  const { a, c, close } = await pair(3, '&g=1'); await c.ev(() => { game.chapter.dropOff = true; const P = game.player; P.placeAt(P.pos.clone().set(20, -8, -330), Math.PI, 'swim'); }); await a.ev(() => { game.chapter.dropOff = true; const P = game.player; P.placeAt(P.pos.clone().set(-90, -14, -915), Math.PI, 'swim'); });
  await wait(56000); const [m, n] = await Promise.all([look(a), look(c)]); check('a minute at the meeting place without a key: both are where they were', m.ch === 3 && n.ch === 3 && /Press E/.test(m.hudPrompt), J([m, n])); const told = await c.ev(() => window.__said.filter((t) => /waiting at the gathering/.test(t)).length); check('and the other one was told, once', told === 1 && /with the others/.test(n.line), `${told}, ${n.line}`);
  await c.p.keyboard.press('KeyD', { delay: 300 }); await a.p.keyboard.press('KeyE'); await a.p.waitForFunction(() => game.chapterIndex === 4 && !game.passage.on, { timeout: 40000 }).catch(() => {}); await wait(6000); const [r, s] = await Promise.all([look(a), look(c)]); check('by a key she goes on alone, and the other one stays on her reef', r.ch === 4 && s.ch === 3, J([r, s]));
  await a.live({}); await wait(20000); await c.ev(() => { const P = game.player; P.placeAt(P.pos.clone().set(-90, -14, -915), Math.PI, 'swim'); }); await c.p.waitForFunction(() => game.chapterIndex === 4 && !game.passage.on, { timeout: 40000 }).catch(() => {}); await wait(1500); const [v, w] = await Promise.all([look(a), look(c)]); check('then she comes too, and is with the others or at her side', w.ch === 4 && v.ch >= 4 && (v.ch > 4 || w.mate < 45 || w.school < 30), J([v, w])); await close();
}
if (parts.includes('herd')) {
  // they are all together with the one, and the other one is far off: she is told so, and shown the way to them
  const { a, c, close } = await pair(4), host = (await a.ev(() => game.world.leads)) ? a : c, she = host === a ? c : a; await wait(2500);
  await she.ev(() => { const P = game.player, g = game.chapter.groups[0]; P.placeAt(P.pos.clone().set(g.x + 170, -14, g.z), Math.PI, 'swim'); }); await host.ev(() => { const P = game.player, g = game.chapter.groups[0]; P.placeAt(P.pos.clone().set(g.x + 6, g.y, g.z + 6), Math.PI, 'swim'); game.chapter.say('phase', { p: 1, t: +(game.time + 0.3).toFixed(2) }); });
  await wait(2200); const [m, n] = await Promise.all([look(host), look(she)]), hers = await she.ev(() => document.getElementById('compass') ? document.getElementById('compass').textContent : ''); check('whoever is far from the school is sent to it, and nobody is told they are here who are not', m.ph === 'river' && /river/.test(m.line) && n.school > 60 && /are with/.test(n.line), J([m, n, hers])); await shot(she, 'herd-far');
  await she.ev(() => { const P = game.player, g = game.chapter.groups[0]; P.placeAt(P.pos.clone().set(g.x + 12, g.y, g.z + 8), Math.PI, 'swim'); }); await wait(1500); const q = await look(she); check('and once she is with them the river is before her too', /river/.test(q.line), q.line); await close();
}
if (parts.includes('asleep')) {
  // the one who decides the world does nothing at all, the other one plays: the lost ones wait for her call, and the sleeper is not left behind
  const { a, c, close } = await pair(4), host = (await a.ev(() => game.world.leads)) ? a : c, she = host === a ? c : a; await she.live({}); const log = []; let was = '';
  const t0 = Date.now(); while (Date.now() - t0 < 210000) { const [m, n] = await Promise.all([look(host), look(she)]); const k = `${m.ph}${m.joined}`; if (k !== was) { was = k; log.push([((Date.now() - t0) / 1000).toFixed(0), m.ph, m.joined, m.school, n.school]); } if (m.ph === 'tiger') break; await wait(400); }
  const own = await she.ev(() => window.__said.filter((t) => /their own way/.test(t)).length); console.log('  ', J(log)); await host.p.waitForFunction(() => game.chapter.pass && game.chapter.pass.met !== null, { timeout: 20000 }).catch(() => {}); const [m, n] = await Promise.all([look(host), look(she)]);
  check('whoever does nothing is there when the tiger comes in', m.school !== null && m.school < 45, J([m, n])); await shot(host, 'asleep-tiger'); await wait(500);
  // and a window that closes in the middle of a hold leaves nothing behind
  await she.still(); await host.p.waitForFunction(() => game.chapter.phase !== 'tiger' || (game.chapter.pass.met === null && game.time - game.chapter.pass.t0 > 3.6), { timeout: 20000 }).catch(() => {}); await she.p.keyboard.down('Space'); await wait(700); const h0 = await host.ev(() => [game.chapter.phase, game.chapter.groups[0].tight]); await she.p.close(); await wait(6000);
  await host.p.waitForFunction(() => game.chapter.phase !== 'tiger' || (game.chapter.pass.met === null && game.time - game.chapter.pass.t0 > 4.2), { timeout: 20000 }).catch(() => {}); const h1 = await host.ev(() => [game.chapter.phase, game.chapter.groups[0].tight, game.ui.promptText || '']); check('a window that is closed holds nothing any more', h0[1] > 0.5 && (h1[0] !== 'tiger' || (h1[1] < 0.1 && /Hold Space|Turn (left|right|to face)/.test(h1[2]))), J([h0, h1]));
  check('nobody took the call out of her mouth', own <= 1, `${own} came by themselves`); errors(host); process.exitCode = 0;
}
console.log(tally.failed ? `${tally.failed} failed` : 'all good'); process.exit(tally.failed ? 1 : 0);
