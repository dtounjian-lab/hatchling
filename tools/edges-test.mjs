// Keys at a bad moment, a broken save, a line that drops: what a bug hunt found (docs/gemini/bug-hunt.md on its branch), and what must stay mended.
//   node tools/turn.mjs --max 6 node tools/edges-test.mjs <base with a room server>
import { launch, check, tally } from './life-bot.mjs';
// (only open it: some of these are on the title, or in the egg)
const page = async (br, url) => { const p = await br.newPage(), errs = []; p.on('pageerror', (e) => errs.push(String(e.stack || e).slice(0, 300))); await p.goto(url, { waitUntil: 'load' }); return { p, errs, ev: (f, ...a) => p.evaluate(f, ...a) }; };
const base = process.argv[2], wait = (t) => new Promise((r) => setTimeout(r, t)), J = JSON.stringify;
const b = await launch(700, 440), play = async (q) => { const x = await page(b, `${base}/?nolock&mute&q=low&${q}`); await x.p.waitForFunction(() => window.game && game.state === 'play' && game.chapter && !game.frozen, { timeout: 60000 }); return x; };
{ // on the title
  const x = await page(b, `${base}/?mute&fresh&q=low`); await x.p.waitForFunction(() => window.game && game.state === 'title' && !document.getElementById('loading').classList.contains('show'), { timeout: 60000 }); await wait(1500);
  const g = await x.ev(() => { const G = game, key = (code) => window.dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true })), o = []; G.begins.show(true); key('KeyG'); o.push(!!G.album.isOpen); G.begins.show(false); G.shellshop.open = true; key('KeyG'); o.push(!!G.album.isOpen); G.shellshop.open = false; key('KeyG'); o.push(!!G.album.isOpen); return o; });
  check('G opens the book on the title, and not over the sky picker or the shell painter', J(g) === '[false,false,true]', J(g));
  const saves = await x.ev(() => { const C = game.constructor, was = localStorage.getItem('hatchling.at'), t = (o) => { localStorage.setItem('hatchling.at', JSON.stringify({ sp: 'loggerhead', when: Date.now(), g: 0.2, ...o })); return !!C.remembered(); }, r = [t({ ch: 3 }), t({ ch: 2.5 }), t({ ch: 3, g: 'abc' }), t({ ch: 3, g: null }), t({ ch: 99 })]; if (was) localStorage.setItem('hatchling.at', was); else localStorage.removeItem('hatchling.at'); return r; });
  check('a whole save is taken, a broken one is not', J(saves) === '[true,false,false,false,false]' || J(saves) === '[true,false,false,true,false]', J(saves)); await x.p.close();
}
{ // the camera key, the goal line, "Stuck?"
  const x = await play('ch=0'); await wait(500); await x.p.keyboard.press('KeyP'); await wait(200); const egg = await x.ev(() => [game.buried, game.photo.on]); check('no camera inside the egg', egg[0] && !egg[1], J(egg));
  await x.p.goto('about:blank'); await x.p.close(); const y = await play('ch=3'); await wait(800);
  const lock = await y.ev(() => { const G = game; G.photo.enter(); G.hadLock = true; G.input.onLockChange(false); const r = [G.photo.on, G.paused]; G.hadLock = false; G.unpause(); return r; }); check('the mouse let go while she takes a picture: the picture ends, and the game waits', J(lock) === '[false,true]', J(lock));
  const goal = await y.ev(async () => { const U = game.ui, C = game.chapter, set = U.setObjective, el = document.getElementById('hudObjective'), nap = (t) => new Promise((r) => setTimeout(r, t)); game.paused = true; set.call(U, 'one'); await nap(400); U.setObjective = () => {}; set.call(U, ''); await nap(400); set.call(U, 'Find the reef'); await nap(40); set.call(U, ''); await nap(400); const a = el.textContent; for (let k = 0; k < 12; k++) { set.call(U, 'tally ' + k); await nap(60); } const c = el.textContent; await nap(400); const d = el.textContent; U.setObjective = set; game.paused = false; return [a, c, d]; });
  check('a goal taken back at once does not stay, and a tally that runs is seen', goal[0] === '' && /tally/.test(goal[1]) && goal[2] === 'tally 11', J(goal)); await y.p.close();
  const z = await play('ch=1'); await wait(3500); const stuck = await z.ev(async () => { const G = game, P = G.player; P.pos.z = 40; const a = P.pos.z; G.unstick(); const c = P.pos.z; for (let k = 0; k < 400 && (G.passage.on || G.travelTo !== null); k++) await new Promise((r) => setTimeout(r, 50)); return [a, +c.toFixed(1), +P.pos.z.toFixed(1), G.chapterIndex, P.control]; });
  check('"Stuck?" on the beach moves her once the picture is covered', Math.abs(stuck[1] - stuck[0]) < 1 && stuck[2] > 50 && stuck[3] === 1 && stuck[4], J(stuck));
  await z.ev(() => { game.goto(2); }); await z.p.waitForFunction(() => game.passage.on, { timeout: 9000 }).catch(() => {}); await z.p.keyboard.press('KeyP'); await wait(150); const mid = await z.ev(() => [game.passage.on, game.photo.on]); check('no camera on the way from one place to the next', mid[0] && !mid[1], J(mid)); await z.p.close();
}
{ // two of them
  const B = await launch(700, 440), room = 'edge' + Math.random().toString(36).slice(2, 8), u = (pid, sp, ch) => `${base}/?ch=${ch}&nolock&mute&q=low&room=${room}&pid=${pid}&sp=${sp}`, a = await page(b, u('alphaE', 'loggerhead', 0)); await a.p.waitForFunction(() => window.game && game.state === 'play' && game.net.joined, { timeout: 60000 });
  const c = await page(B, u('bravoE', 'green', 1)); await c.p.waitForFunction(() => window.game && game.state === 'play' && game.coop.here && game.coop.partner && !game.frozen, { timeout: 60000 }); await wait(1500);
  await c.ev(() => { if (game.chapterIndex !== 1) game.goto(1); }); await c.p.waitForFunction(() => game.chapterIndex === 1 && !game.passage.on && game.chapter.ready !== false, { timeout: 30000 }).catch(() => {}); await a.ev(() => { game.paused = false; });
  await c.p.waitForFunction(() => game.parts.traffic.pass, { timeout: 40000 }).catch(() => {}); const T = () => [game.chapterIndex, game.net.isHost, game.parts.traffic.lead, +game.parts.traffic.nextDrive.toFixed(0), !!game.parts.traffic.pass], [ta, tc] = [await a.ev(T), await c.ev(T)];
  check('one is still in her egg, the other one on the beach: the four wheeler comes for her all the same', ta[0] === 0 && tc[0] === 1 && tc[4], J([ta, tc]));
  // her page is a fresh one after the line was down: she is seen to move at once
  const mover = a, seer = c; const last = () => { const Q = game.coop.partner, l = Q && Q.buf[Q.buf.length - 1]; return l ? l[0] : -1; }; await wait(4000); const n0 = await seer.ev(last); await mover.ev(() => { game.net.seq = 0; game.net.ws.close(4003, 'quiet'); }); await wait(5000); const n1 = await seer.ev(last), st = await seer.ev(() => +(game.coop.partner ? game.coop.partner.stale : 9).toFixed(2));
  check('her line drops and she counts anew: her friend sees her at once', n0 > 0 && n1 > 0 && n1 < n0 + 1 && st < 1, J([n0, n1, st]));
  // the one plays, the other one's life is told
  await c.ev(() => { game.goto(8, { hard: true }); }); await c.p.waitForFunction(() => game.chapterIndex === 8 && !game.frozen, { timeout: 60000 }).catch(() => {}); await a.ev(() => { game.net.event('done', {}); }); await wait(3500); const d = await c.ev(() => [game.state, game.chapterIndex, game.coop.partnerDone]);
  check('her life is told while the other one is in today\'s sea: she plays on', d[0] === 'play' && d[1] === 8, J(d)); check('no errors', !a.errs.length && !c.errs.length, J([a.errs, c.errs]).slice(0, 300)); await B.close();
}
await b.close(); console.log(tally.failed ? `${tally.failed} failed` : 'all good'); process.exit(tally.failed ? 1 : 0);
