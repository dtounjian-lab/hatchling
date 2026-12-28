// From meal to meal in Growing Up, by the compass alone and as a person swims: W held, turning toward the needle a quarter of a second late, no quicker
// than a hand on the mouse, and never quite straight. From several places and sizes, from the first swim to the open Gulf.
// --hand glance: a player who looks at the needle only now and then (--every 1.2 seconds) and turns to where it pointed then. She swims past a lot.
//   node tools/turn.mjs --max 9 node tools/meals-test.mjs <base> [--q low|high] [--sec 70] [--seed 5] [--hand steady|glance] [--every 1.2] [--rows]      (needs no dev server)
import { arg, check, tally, launch, page } from './life-bot.mjs';
const base = process.argv[2], q = arg('q', 'low'), sec = +arg('sec', 70), seed = +arg('seed', 5), hand = arg('hand', 'steady'), every = Math.round(60 * +arg('every', 1.2)), rows = process.argv.includes('--rows');
const b = await launch(640, 400), make = b.newPage.bind(b);
b.newPage = async () => { const p = await make(); await p.evaluateOnNewDocument((s) => { let a = s >>> 0; Math.random = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }, seed); return p; };
const x = await page(b, `${base}/?nolock&mute&fresh&ch=3&q=${q}`);
const STARTS = [['first swim', 0, -4, -100, 0.02, 0, 150], ['reef, small', -60, -7, -170, 0.08, 1], ['reef, looking back', 50, -8, -240, 0.12, 3.1], ['reef, half way', 0, -9, -300, 0.17, -1.2], ['reef, far out', 80, -8, -370, 0.22, 2],
  ['weed line', 0, -6, -470, 0.32, 0], ['weed, looking back', -90, -5, -560, 0.4, 3.1], ['weed, far out', 60, -8, -640, 0.48, 1.5], ['open Gulf', 0, -14, -780, 0.6, 0], ['open Gulf, large', -60, -20, -860, 0.85, 2.4]];
const r = await x.ev(async (STARTS, sec, hand, every) => {
  const G = game, P = G.player, W = G.parts.way, C = G.chapter, V = P.pos.constructor, wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), out = [], needle = document.getElementById('compassNeedle'), label = document.getElementById('compassLabel'), box = document.getElementById('hudCompass'), lift = document.querySelector('.way-lift');
  const F = { reef: 0.3, kelp: 0.55, open: 1, deep: 1 }, feeds = (it) => F[it.zone] > P.growth + 0.001;
  const full = () => Object.keys(G.food.types).filter((t) => t !== 'plastic' && G.species.diet(t, P.growth) >= 0.75);
  G.paused = true; const step = () => { G.paused = false; G.update(1 / 60); G.input.endFrame(); G.paused = true; };
  G.sys.sharks = false; let last = null; const eat = G.handleEat; G.handleEat = (it) => { last = it; return eat.call(G, it); };
  for (const [name, X, Y, Z, g, turn, long] of STARTS) {
    P.growth = g; P.entangled = null; P.health = P.maxHealth; P.placeAt(new V(X, Y, Z), Math.PI + turn, 'swim'); P.vel.set(0, 0, 0); P.ext.set(0, 0, 0); G.rig.snap(P); G.input.keys.clear();
    W.list.clear(); W.now = null; W.blank(); W.placeAt = -99; W.lastPlace = ''; W.netT = W.restT = W.hushT = 0; Object.assign(C, { meal: null, skip: null, waters: 1, weedT: 0, weedMeals: 0, trenchSeen: true, trenchRest: { meals: 1e9, t: 1e9 }, riverRest: { meals: 1e9, t: 1e9 }, ship: false, shipDone: true, dropOff: true, goal: 'eat', archLaid: false }); C.ghost.state = 'done';
    const T = { name, meals: 0, gaps: [], changes: 0, wrongT: 0, wrongs: 0, back: 0, fled: 0, R: [], at: P.growth, t: 0, onT: 0, others: 0, pics: [] }, seen = []; let aim = P.yaw, since = 0, was = null, far = 0, wrong = 0, near0 = 1e9, dark = 0; last = null;
    for (let k = 0; k < 60 * (long || sec); k++) {
      const hid = box.classList.contains('hidden'), m = /rotate\((-?[\d.]+)rad\)/.exec(needle.style.transform || ''); seen.push(hid || !m ? null : { a: +m[1], up: /\bon\b/.test(lift.className) ? (/down/.test(lift.className) ? -1 : 1) : 0 }); const s = seen.length > 15 ? seen.shift() : null;
      G.input.keys.add('KeyW'); P.breath = 1; P.health = P.maxHealth; P.invuln = 1; P.entangled = null; const t = k / 60, off = 0.16 * Math.sin(t * 1.3 + X) + 0.1 * Math.sin(t * 2.9);
      if (s && hand === 'glance') { if (k % every === 0) aim = wrap(P.yaw - s.a + off); if (k % every < every * 0.65) { const e = wrap(aim - P.yaw); P.aimYaw = P.yaw + Math.max(-0.6, Math.min(0.6, wrap(P.aimYaw - P.yaw))); P.aimYaw += Math.max(-2.4, Math.min(2.4, e * 2.6)) / 60; } }
      else if (s) { const e = wrap(-s.a + off); if (Math.abs(e) > 0.1) { P.aimYaw = P.yaw + Math.max(-0.6, Math.min(0.6, wrap(P.aimYaw - P.yaw))); P.aimYaw += Math.max(-2.4, Math.min(2.4, e * 2.6)) / 60; } }
      if (s) { const p = s.up ? s.up * 0.5 : Math.max(-0.35, Math.min(0.35, (Math.min(-3, Math.max(P.pos.y, -16)) - P.pos.y) * 0.2)); P.aimPitch += Math.max(-1, Math.min(1, (p - P.aimPitch) * 3)) / 60; }
      step(); T.t = t; const N = W.now, meal = N && N.meal && N.state === 'lead' ? N.key : null, S = P.size, f = P.forward(new V());
      // led to a place, or to the next waters: that time counts for nothing
      if (N && !N.meal) { T.onT += 1 / 60; since = t; if (++dark > 60 * 12) break; } else dark = 0;
      if (last) { T.meals++; T.gaps.push(+(t - since).toFixed(1)); T.R.push(`${t.toFixed(1)} ate ${last.type}${last === was ? '' : ' (another one)'} after ${(t - since).toFixed(1)}`); if (last !== was) T.others++; since = t; last = null; was = null; wrong = 0; }
      if (meal && meal !== was) { const d = meal.pos.distanceTo(P.pos); if (was && was.alive && feeds(was) && full().includes(was.type)) { T.changes++; T.R.push(`${t.toFixed(1)} changes from ${was.type} ${was.pos.distanceTo(P.pos).toFixed(1)} to ${meal.type} ${d.toFixed(1)}`); } else T.R.push(`${t.toFixed(1)} led to ${meal.type} at ${d.toFixed(1)}, ${Math.round(Math.abs(wrap(Math.atan2(meal.pos.x - P.pos.x, meal.pos.z - P.pos.z) - P.yaw)) * 57.3)} off, she is ${S.toFixed(2)}`); was = meal; near0 = d; }
      if (meal) {
        const md = meal.pos.distanceTo(P.pos), v = meal.pos.clone().sub(P.pos).normalize(), mc = v.dot(f); near0 = Math.min(near0, md); far = Math.max(far, md - near0); if (mc < -0.2) T.back += 1 / 60; if (mc < 0 && md > near0 + 8) T.fled += 1 / 60;
        // something she could eat, right before her, while the needle points elsewhere
        let on = false; const D = full(); for (const it of G.food.items) { if (!it.alive || it === meal || !D.includes(it.type) || !feeds(it)) continue; const u = it.pos.clone().sub(P.pos), d = u.length(); if (d > 6 * S + 1.5) continue; u.divideScalar(d); if (u.dot(f) > 0.6 && u.dot(v) < 0.8 && md > d) { on = true; break; } }
        if (on) { T.wrongT += 1 / 60; if (++wrong === 24) { T.wrongs++; T.R.push(`${t.toFixed(1)} FOOD BEFORE HER, the needle elsewhere (${md.toFixed(1)}, ${Math.round(Math.acos(mc) * 57.3)} off)`); } } else wrong = 0;
      }
      if (t - since > 14 && k % 180 === 0) T.R.push(`${t.toFixed(1)}   still nothing: at ${P.pos.toArray().map((v) => v.toFixed(0))}, ${P.vel.length().toFixed(1)} a second, shown ${N ? `${N.id} ${meal ? meal.type : ''} ${N.d.toFixed(1)} at ${N.at ? '' : [W.at.x, W.at.y, W.at.z].map((v) => (v ?? 0).toFixed(0))}, still ${N.still.toFixed(1)}` : 'nothing'}`);
      if (k % 240 === 0) await new Promise((r) => setTimeout(r, 0));
    }
    T.last = +(T.t - since).toFixed(1); T.far = +far.toFixed(1); T.to = P.growth; T.z = Math.round(P.pos.z); out.push(T);
  }
  G.input.keys.clear(); return out;
}, STARTS, sec, hand, every);
const all = r.flatMap((t) => t.gaps).sort((a, b) => a - b), sum = (k) => r.reduce((a, t) => a + t[k], 0), mid = (k) => all[Math.min(all.length - 1, Math.floor(all.length * k))], long = Math.max(...all, ...r.filter((t) => t.last > 0).map((t) => t.last));
for (const t of r) { console.log(`${t.name.padEnd(20)} growth ${t.at.toFixed(2)} to ${t.to.toFixed(2)}, z ${t.z}: ${t.meals} meals in ${(t.t - t.onT).toFixed(0)} s (${t.others} not the one shown), every ${t.gaps.join(' ')} and ${t.last} s; ${t.changes} changes; food before her ${t.wrongs} times, ${t.wrongT.toFixed(1)} s; behind her ${t.back.toFixed(1)} s, left behind ${t.fled.toFixed(1)} s`); if (rows) for (const l of t.R) console.log('     ' + l); }
console.log(`ALL  ${all.length} meals, ${(sum('t') - sum('onT')).toFixed(0)} s: ${((sum('t') - sum('onT')) / all.length).toFixed(1)} s a meal, half within ${mid(0.5)}, nine in ten within ${mid(0.9)}, longest ${long}; ${(sum('changes') / all.length).toFixed(2)} changes a meal; food before her with the needle elsewhere ${sum('wrongs')} times, ${sum('wrongT').toFixed(1)} s; the one shown behind her ${sum('back').toFixed(1)} s, left behind ${sum('fled').toFixed(1)} s`);
check('a meal every few seconds', all.length > 40 && mid(0.5) < 9 && mid(0.9) < 17, `half within ${mid(0.5)} s, nine in ten within ${mid(0.9)}`);
check('she never swims long after nothing', long < 26, `${long} s`);
check('the needle hardly ever changes its mind', sum('changes') / all.length < 0.35, `${sum('changes')} in ${all.length} meals`);
check('never away from food that lies right before her', sum('wrongT') < 3 && sum('wrongs') <= 2, `${sum('wrongs')} times, ${sum('wrongT').toFixed(1)} s`);
check('no errors on the page', !x.errs.length, x.errs.slice(0, 3).join(' | '));
await b.close(); process.exit(tally.failed ? 1 : 0);
