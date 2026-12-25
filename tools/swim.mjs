// How she swims, in the real loop with real keys: from rest to speed, a half turn, a dash, a short tap of a turn key.
//   node tools/turn.mjs node tools/swim.mjs --base http://localhost:8796 [--g 0,0.5,1,fair]
// 90 %: seconds from rest to 90 percent of top speed. half turn: seconds from full speed until she has come round by 170 degrees.
// tap: how far a key held for 0.1 s turns her, how far she runs on after it, and how often she swings back (twitchy: large, or more than 0). Silent.
import { launch, args } from './pace.mjs';
const base = args.base || 'http://localhost:8796', wait = (ms) => new Promise((r) => setTimeout(r, ms)), out = [];
const b = await launch(), p = await b.newPage(); await p.setViewport({ width: 900, height: 560 });
const errs = []; p.on('pageerror', (e) => errs.push(String(e).slice(0, 200)));
await p.goto(`${base}/?ch=3&nolock&mute&fresh&q=low&sp=loggerhead`, { waitUntil: 'load' });
await p.waitForFunction(() => window.game && game.state === 'play' && game.chapter && !game.frozen && (game.ui.fadeValue || 0) === 0, { timeout: 120000 });
await p.evaluate(() => {
  const P = game.player; P.invuln = 1e9;
  window.rows = []; window.set = null;
  const f = () => { requestAnimationFrame(f); P.breath = 0.7; P.health = P.maxHealth; if (window.set !== null) P.growth = window.set; rows.push([game.time, P.vel.length(), P.yaw, game.camera.fov, P.dashT, P.pos.y]); }; requestAnimationFrame(f);
});
const rest = (g) => p.evaluate((g) => { const P = game.player, V = P.pos.constructor; P.fair = g === 'fair'; window.set = g === 'fair' ? 1 : +g; P.growth = window.set; P.placeAt(new V(g === '0' ? -60 : 40, g === '0' ? -5 : -12, g === '0' ? -300 : g === 'fair' ? -860 : -640), Math.PI / 2, 'swim'); P.dashCD = 0; P.kickT = 0; P.ext.set(0, 0, 0); P.inCurrent = false; game.rig.snap(P); rows.length = 0; return P.maxSpeed; }, g);
const rows = () => p.evaluate(() => rows.splice(0));
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
for (const g of String(args.g || '0,0.5,1,fair').split(',')) {
  const top = await rest(g); await wait(900); await rows();
  await p.keyboard.down('KeyW'); await wait(5200); let r = await rows();
  const t0 = r[0][0], at = (k) => { const x = r.find((q) => q[1] >= top * k); return x ? (x[0] - t0).toFixed(2) : 'never'; }, high = Math.max(...r.map((q) => q[1]));
  const late = r.filter((q) => q[0] - t0 > 3.5), cruise = late.reduce((a, q) => a + q[1], 0) / late.length;
  const line = [`${String(g).padStart(4)}: top ${top.toFixed(1)}, cruise ${cruise.toFixed(2)}, most ${high.toFixed(2)}, 50% ${at(0.5)} s, 90% ${at(0.9)} s, 90% of cruise ${(() => { const x = r.find((q) => q[1] >= cruise * 0.9); return x ? (x[0] - t0).toFixed(2) : '-'; })()} s`];
  // a half turn from full speed
  await p.keyboard.down('KeyD'); await wait(3600); r = await rows(); await p.keyboard.up('KeyD');
  const y0 = r[0][2]; let sum = 0, half = null; for (let i = 1; i < r.length; i++) { sum += wrap(r[i][2] - r[i - 1][2]); if (half === null && Math.abs(sum) >= 170 * Math.PI / 180) half = r[i][0] - r[0][0]; }
  line.push(`half turn ${half ? half.toFixed(2) : 'more than 3.6'} s`);
  // the same with the mouse
  await p.keyboard.up('KeyW'); await rest(g); await p.keyboard.down('KeyW'); await wait(4200); await rows(); await p.evaluate(() => { const P = game.player; window.h = setInterval(() => { P.aimYaw = P.yaw - 1.1; }, 4); }); await wait(3000); r = await rows(); await p.evaluate(() => clearInterval(window.h)); sum = 0; half = null;
  for (let i = 1; i < r.length; i++) { sum += wrap(r[i][2] - r[i - 1][2]); if (half === null && Math.abs(sum) >= 170 * Math.PI / 180) half = r[i][0] - r[0][0]; } line.push(`by mouse ${half ? half.toFixed(2) : '-'} s`);
  // and from rest, as a key alone turns her
  await p.keyboard.up('KeyW'); await rest(g); await wait(700); await rows();
  await p.keyboard.down('KeyD'); await wait(3000); r = await rows(); await p.keyboard.up('KeyD'); sum = 0; half = null; for (let i = 1; i < r.length; i++) { sum += wrap(r[i][2] - r[i - 1][2]); if (half === null && Math.abs(sum) >= 170 * Math.PI / 180) half = r[i][0] - r[0][0]; }
  line.push(`at rest ${half ? half.toFixed(2) : '-'} s`);
  // a dash from cruise
  await rest(g); await p.keyboard.down('KeyW'); await wait(3500); const await_f0 = (await rows()).pop()[3]; await p.keyboard.press('ShiftLeft'); await wait(1500); r = await rows();
  const f0 = await_f0; line.push(`dash most ${Math.max(...r.map((q) => q[1])).toFixed(1)}, lens ${f0.toFixed(0)} to ${Math.max(...r.map((q) => q[3])).toFixed(0)} after ${(() => { const m = Math.max(...r.map((q) => q[3])); return (r.find((q) => q[3] === m)[0] - r[0][0]).toFixed(2); })()} s, back within 3 after ${(() => { const m = Math.max(...r.map((q) => q[3])), i = r.findIndex((q) => q[3] === m), x = r.slice(i).find((q) => q[3] < await_f0 + 3); return x ? (x[0] - r[0][0]).toFixed(2) : '-'; })()} s`);
  // a short tap
  await wait(1200); await rows(); await p.keyboard.down('KeyA'); await wait(100); await p.keyboard.up('KeyA'); const cut = await p.evaluate(() => rows.length); await wait(1200); r = await rows(); await p.keyboard.up('KeyW');
  const d = r.map((q) => wrap(q[2] - r[0][2]) * 57.3), end = d[d.length - 1], most = Math.max(...d.map(Math.abs));
  line.push(`tap ${Math.abs(d[Math.min(cut, d.length - 1)]).toFixed(1)} then ${Math.abs(end).toFixed(1)} degrees, swings back ${(most - Math.abs(end)).toFixed(1)}`);
  // and in the long run (top speed must not have changed): the mean of eight seconds after eight
  if (args.long) { await rest(g); await p.keyboard.down('KeyW'); await wait(8000); await rows(); await wait(8000); r = await rows(); await p.keyboard.up('KeyW'); line.push(`in the long run ${(r.reduce((a, q) => a + q[1], 0) / r.length).toFixed(2)}, most ${Math.max(...r.map((q) => q[1])).toFixed(2)}`); }
  console.log(line.join(', ')); await wait(300);
}
if (errs.length) console.log('errors', errs.slice(0, 3));
await b.close(); process.exit(0);
