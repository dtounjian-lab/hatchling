// The tooth beds, checked.   node tools/teeth-test.mjs balance [rounds]          (no browser: the rules and two crude robots, played fast)
//                            node tools/teeth-test.mjs pair|leave|cost|look|end <base>   (these open a browser)
import * as Rules from '../src/play/teeth-rules.js';
import { TEETH as K } from '../src/play/tune.js';

const [part = 'balance', b1] = process.argv.slice(2), arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; };
for (const x of (arg('set', '') || '').split(',').filter(Boolean)) { const [k, v] = x.split('='); K[k] = JSON.parse(v.replace(/;/g, ',')); } // (try a number: --set wake=1.05,touch=1.6)
const { Beds, layOut, makeBot, think, canReach, bendTo, toBody, paceOf, nearest, KINDS } = Rules;
const rng = (s) => () => { s |= 0; s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const cl = (v, a, b) => Math.max(a, Math.min(b, v)), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), dp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));

// A cardboard turtle that swims like the real one (updateSwim in player.js, without the picture)
class Card {
  constructor(x, z, yaw) { this.pos = { x, y: 2.5, z }; this.vel = { x: 0, y: 0, z: 0 }; this.yaw = this.aimYaw = yaw; this.pitch = this.aimPitch = 0; this.dashCD = this.dashT = this.yr = this.pr = this.stroke = 0; this.mod = 1; this.go = true; this.dash = false; this.hits = 0; }
  step(dt) {
    const m = 8 * this.mod, tr = 1.95, V = this.vel; this.dashCD = Math.max(0, this.dashCD - dt); this.dashT = Math.max(0, this.dashT - dt);
    this.aimYaw = this.yaw + cl(wrap(this.aimYaw - this.yaw), -1.15, 1.15); this.yr = dp(this.yr, cl(wrap(this.aimYaw - this.yaw) * 4.5, -tr, tr), 6, dt); this.yaw += this.yr * dt;
    this.pr = dp(this.pr, cl((this.aimPitch - this.pitch) * 4, -tr * 0.85, tr * 0.85), 6, dt); this.pitch = cl(this.pitch + this.pr * dt, -1.4, 1.4);
    const c = Math.cos(this.pitch), fx = Math.sin(this.yaw) * c, fy = Math.sin(this.pitch), fz = Math.cos(this.yaw) * c, add = (k) => { V.x += fx * k; V.y += fy * k; V.z += fz * k; };
    if (this.go) { this.stroke += dt * 0.95; add(m * 1.05 * (0.32 + 0.68 * Math.max(0, -Math.cos(this.stroke * 6.283)) ** 1.5 * 1.35) * dt); }
    if (this.dash && this.dashCD <= 0) { add(m * 1.15); this.dashT = 0.6; this.dashCD = K.dashRest; this.hits = 0; } this.dash = false;
    if (this.dashT > 0) add(m * 1.2 * dt);
    const sp = Math.hypot(V.x, V.y, V.z), k = 1 - Math.exp(-2.4 * dt); V.x += (fx * sp - V.x) * k; V.y += (fy * sp - V.y) * k; V.z += (fz * sp - V.z) * k;
    const cap = m * (this.dashT > 0 ? 2.1 : 1), q = Math.max(0, 1 - (0.24 + (0.36 / m) * sp + (sp > cap ? (sp - cap) * 0.6 : 0) + (this.go ? 0 : 1.5)) * dt); V.x *= q; V.y *= q; V.z *= q;
    // the ring, the lid and the sand
    const r = Math.hypot(this.pos.x, this.pos.z); if (r > K.ring - 2) { const w = (r - K.ring + 2) * 14 * dt; V.x -= (this.pos.x / r) * w; V.z -= (this.pos.z / r) * w; }
    if (this.pos.y > K.roof) V.y -= (this.pos.y - K.roof) * 24 * dt; if (this.pos.y < K.floor) V.y += (K.floor - this.pos.y) * 24 * dt;
    this.pos.x += V.x * dt; this.pos.y = Math.max(0.6, this.pos.y + V.y * dt); this.pos.z += V.z * dt;
  }
}
export function round(seed, solo, opt = {}) {
  const R = rng(seed), items = layOut(R), sites = []; while (sites.length < 90) { const x = (R() * 2 - 1) * K.r, z = (R() * 2 - 1) * K.r; if (Math.hypot(x, z) < K.r - 0.6) sites.push([x, z]); }
  const B = new Beds(sites, R); B.reset(items, solo); const P = solo ? [new Card(0, 9, 3.1)] : [new Card(-K.apart, 0, 1.57), new Card(K.apart, 0, -1.57)], bots = P.map((_, i) => makeBot(R, (opt.bots || [])[i] || {}));
  const dt = 1 / 30, T = B.time, out = { solo, dug: [0, 0], best: [0, 0], swaps: 0, lastSwaps: 0, tries: [0, 0], hits: 0, sat: [0, 0], ran: [0, 0], knocks: 0, looks: 0, lead: [], meg: items.slice(0, 60).some((o) => o.k === 7), first: null, ray: 0, up: 0, atLast: 0, digT: [0, 0], log: [] }; let q = 0; const live = [null, null];
  for (let t = 0; t < T; t += dt) {
    P.forEach((p, i) => {
      const sat = B.slots.some((s) => s.by === 1 - i), o = think(bots[i], dt, t, B, i, p, P[1 - i], [0, 0], 0); p.aimYaw = o.yaw; p.aimPitch = o.pitch; p.go = o.go && t >= B.stun[i]; p.mod = paceOf(B, p, P[1 - i]);
      const at = B.slots.findIndex((s) => s.by === i); if (o.dig && t >= B.stun[i]) { if (at < 0) { const n = nearest(B, p, 0); if (n.i >= 0) B.dig(i, n.i, t); } } else if (at >= 0) B.stop(i); if (B.slots.some((s) => s.by === i)) { out.digT[i] += dt; p.go = false; p.vel.x *= 0.9; p.vel.z *= 0.9; }
      if (o.look && B.look(i, t)) out.looks++;
      if (o.dash && p.dashCD <= 0) { p.dash = true; live[i] = P[1 - i] ? { t: t + K.attack, real: t >= B.lock && B.carry[1 - i] >= 0, near: canReach(p, P[1 - i], sat), hunt: bots[i].mood === 'hunt' } : null; if (live[i] && live[i].hunt && live[i].real && live[i].near) { out.tries[i]++; live[i].kind = sat ? out.sat : out.ran; live[i].kind[1]++; } }
      if (live[i] && P[1 - i]) { if (t > live[i].t) live[i] = null; else { if (live[i].near) bendTo(p, P[1 - i], dt); if (toBody(p, P[1 - i]) < K.touch[sat ? 1 : 0] && B.bump(i, t)) { if (live[i].kind) { out.hits++; live[i].kind[0]++; } live[i] = null; const v = P[1 - i], dx = v.pos.x - p.pos.x, dz = v.pos.z - p.pos.z, d = Math.max(0.3, Math.hypot(dx, dz)); v.vel.x += (dx / d) * K.push; v.vel.z += (dz / d) * K.push; p.vel.x -= (dx / d) * K.push * 0.6; p.vel.z -= (dz / d) * K.push * 0.6; } } }
    });
    for (const p of P) p.step(dt); B.step(dt, t, P.map((p) => p.pos));
    for (const [n, k, ...a] of B.log) if (n > q) { q = n; out.log.push([+t.toFixed(1), k, ...a]); if (k === 'up') { out.up++; out.dug[a[0]] = Math.max(out.dug[a[0]], items[a[1]].inch); } if (k === 'swap') { out.swaps++; if (B.quiet(t)) out.lastSwaps++; } if (k === 'knock') out.knocks++; if (k === 'ray') out.ray++; }
    if (!solo && !out.first && t >= T - K.last) { out.first = 1; out.atLast = Math.sign(B.size(0) - B.size(1)); }
    if (!solo && Math.abs(t % 1) < dt) out.lead.push(Math.sign(B.size(0) - B.size(1)));
  }
  out.end = [B.size(0), B.size(1)]; out.win = Math.sign(out.end[0] - out.end[1]); out.megUp = [0, 1].some((s) => B.carry[s] >= 0 && items[B.carry[s]].k === 7) || out.log.some((l) => l[1] === 'up' && items[l[3]].k === 7);
  return out;
}

const avg = (l) => l.reduce((a, b) => a + b, 0) / Math.max(1, l.length), pc = (a, b) => `${a} of ${b} (${Math.round((100 * a) / Math.max(1, b))} percent)`, f = (v) => v.toFixed(2), qu = (l, k) => [...l].sort((a, b) => a - b)[Math.floor(k * (l.length - 1))];
if (part === 'balance') {
  const N = +b1 || 1000, base = Array.from({ length: N }, (_, i) => round(1000 + i * 7919, false));
  console.log(`TWO, ${N} rounds`);
  console.log(`  teeth dug a round ${f(avg(base.map((r) => r.up)))}, time spent digging a side ${f(avg(base.flatMap((r) => r.digT)))} s, swaps ${f(avg(base.map((r) => r.swaps)))} (in the last ${K.last} s ${f(avg(base.map((r) => r.lastSwaps)))}), rounds without any ${base.filter((r) => !r.swaps).length}, looks ${f(avg(base.map((r) => r.looks)))}, knocks ${f(avg(base.map((r) => r.knocks)))}`);
  const d = base.filter((r) => r.dug[0] !== r.dug[1]); console.log(`  who dug the biggest also ends with it: ${pc(d.filter((r) => (r.dug[0] > r.dug[1] ? r.win > 0 : r.win < 0)).length, d.length)}`);
  const tr = base.reduce((a, r) => a + r.tries[0] + r.tries[1], 0), h = base.reduce((a, r) => a + r.hits, 0); const both = (k) => pc(base.reduce((a, r) => a + r[k][0], 0), base.reduce((a, r) => a + r[k][1], 0)); console.log(`  dashes meant for a tooth that got it: ${pc(h, tr)}: with the other one's head in the gravel ${both('sat')}, on the move ${both('ran')}`);
  const L = base.filter((r) => r.atLast); console.log(`  the leader changes in the last ${K.last} s: ${pc(L.filter((r) => r.win && r.win !== r.atLast).length, L.length)}`);
  console.log(`  changes of leader in a round ${f(avg(base.map((r) => { let n = 0, l = 0; for (const x of r.lead) if (x && x !== l) { if (l) n++; l = x; } return n; })))}`);
  console.log(`  the winner's tooth ${f(avg(base.map((r) => Math.max(...r.end))))} inches (one round in ten under ${f(qu(base.map((r) => Math.max(...r.end)), 0.1))}, one in ten over ${f(qu(base.map((r) => Math.max(...r.end)), 0.9))}), the loser's ${f(avg(base.map((r) => Math.min(...r.end))))}, empty beaks at the end ${base.filter((r) => r.end.includes(0)).length}`);
  console.log(`  a megalodon lies there in ${pc(base.filter((r) => r.meg).length, N)}, is dug up in ${pc(base.filter((r) => r.megUp).length, N)}`);
  const h2 = Array.from({ length: N }, (_, i) => round(5e6 + i * 7919, false, { bots: [{ fights: false }, {}] })); console.log(`  one who only digs and never fights beats one who does: ${pc(h2.filter((r) => r.win > 0).length, N)}`);
  const h3 = Array.from({ length: N }, (_, i) => round(9e6 + i * 7919, false, { bots: [{ bold: 1 }, { bold: 0.15 }] })); console.log(`  the bold beats the careful: ${pc(h3.filter((r) => r.win > 0).length, N)}`);
  // two people who do not play games: slow to press, not good at steering, and not after each other all the time
  const slow = { react: 0.7, aim: 0.3, bold: 0.25, keen: 0.2 }, h4 = Array.from({ length: N }, (_, i) => round(7e6 + i * 7919, false, { bots: [slow, slow] })), d4 = h4.filter((r) => r.dug[0] !== r.dug[1]), L4 = h4.filter((r) => r.atLast);
  console.log(`  two slow ones: teeth ${f(avg(h4.map((r) => r.up)))}, swaps ${f(avg(h4.map((r) => r.swaps)))}, rounds without any ${h4.filter((r) => !r.swaps).length}, the biggest stays with who dug it ${pc(d4.filter((r) => (r.dug[0] > r.dug[1] ? r.win > 0 : r.win < 0)).length, d4.length)}, the leader changes at the end ${pc(L4.filter((r) => r.win && r.win !== r.atLast).length, L4.length)}`);
  const h5 = Array.from({ length: N }, (_, i) => round(8e6 + i * 7919, false, { bots: [slow, {}] })); console.log(`  a slow one beats a quick one: ${pc(h5.filter((r) => r.win > 0).length, N)}`);
  const s = Array.from({ length: N }, (_, i) => round(3e6 + i * 7919, true)); console.log(`ALONE, ${N} rounds\n  teeth dug ${f(avg(s.map((r) => r.up)))}, the best ${f(avg(s.map((r) => r.end[0])))} inches (${f(qu(s.map((r) => r.end[0]), 0.1))} to ${f(qu(s.map((r) => r.end[0]), 0.9))}), met the ray in ${pc(s.filter((r) => r.ray).length, N)}, megalodon in ${pc(s.filter((r) => r.megUp).length, N)}`);
}

// ---------------------------------------------------------------- in a real window. Every one of these goes through tools/turn.mjs
const base = b1, shots = arg('shots', '.shots/play-teeth'), wait = (ms) => new Promise((r) => setTimeout(r, ms)); let failed = 0; const check = (name, ok, info = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${info !== '' ? '  (' + info + ')' : ''}`); };
const all = []; const shut = async () => { for (const b of all.splice(0)) { try { await b.close(); } catch (e) { try { b.process().kill(); } catch (q) { /* closed already */ } } } };
const launch = async (w = 640, h = 400) => { const puppeteer = (await import('puppeteer-core')).default; const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', `--window-size=${w},${h}`, '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], defaultViewport: { width: w, height: h }, protocolTimeout: 600000 }); all.push(b); return b; };
const open = async (br, url) => { const p = await br.newPage(), errs = []; p.on('pageerror', (e) => errs.push(String(e).slice(0, 300))); p.on('console', (m) => { if ((m.type() === 'error' || /^play:/.test(m.text())) && !/favicon|404/.test(m.text())) errs.push(m.text().slice(0, 700)); }); await p.goto(url); return { p, errs }; };
const phase = (q, ph, ms = 120000) => q.p.waitForFunction((x) => window.game && game.play && game.play.phase === x, { timeout: ms }, ph).then(() => true, () => false);
const robot = (q, on = true) => q.p.evaluate((on) => { clearInterval(window.__r); window.__r = 0; if (!on) { game.input.keys.clear(); return; } let was = performance.now(); window.__r = setInterval(() => { const now = performance.now(), L = game.play; if (L.cur && L.phase === 'run') L.cur.robot(Math.min(0.1, (now - was) / 1000)); was = now; }, 40); }, on);
const shot = (q, n) => q.p.screenshot({ path: `${shots}/${n}.jpg`, type: 'jpeg', quality: 88 });
// the lens where somebody wants it, from the middle of the beds
const lens = (q, at, look, fov = 50) => q.p.evaluate((at, look, fov) => { const G = game, C = G.play.cur, K = C.constructor.K, V = G.player.pos.constructor, y = C.Y(K.at[0], K.at[1]); if (!at) { G.rig.override = null; return; } const o = { pos: new V(K.at[0] + at[0], y + at[1], K.at[1] + at[2]), look: new V(K.at[0] + look[0], y + look[1], K.at[1] + look[2]), fov, lambda: 60, follow: 60 }; G.rig.override = o; G.rig.blend = 1; G.rig.pos.copy(o.pos); G.rig.look.copy(o.look); G.rig.fov = fov; }, at, look, fov);

if (part === 'look') {
  const fs = await import('node:fs'); fs.mkdirSync(shots, { recursive: true });
  try {
    const br = await launch(1200, 750), a = await open(br, `${base}/?ch=8&play=teeth&nolock&mute&q=${arg('q', 'high')}`); await phase(a, 'count'); await wait(1200); await shot(a, '01-intro'); await phase(a, 'run');
    await a.p.evaluate(() => { game.play.cur.len = 9999; }); await wait(600); await shot(a, '02-go');
    await lens(a, [0, 12, 19], [0, 0, 0]); await wait(500); await shot(a, '03-over'); await lens(a, [-9, 2.4, 9], [2, 0, 0]); await wait(500); await shot(a, '04-low'); await lens(a, [-3, 1.6, 3], [0, 0, 0.5], 45); await wait(500); await shot(a, '05-near');
    // every kind in a row, out of the water's way
    await a.p.evaluate(() => { const C = game.play.cur, V = game.player.pos.constructor, K = C.constructor.K, M = C.held[0].matrix.constructor, end = C.pool.end.bind(C.pool); window.__row = true; C.pool.end = () => { if (window.__row) for (let i = 0; i < 8; i++) { const m = new M().makeRotationX(0.75), x = (i - 3.5) * 0.98; m.setPosition(K.at[0] + x, C.Y(K.at[0], K.at[1]) + 1.5, K.at[1]); C.pool.put(i, m, [2, 0, 6, 1, 3, 5, 9, 8][i], 0.3); } end(); }; });
    await lens(a, [0, 2.9, 4.6], [0, 1.45, 0], 55); await wait(600); await shot(a, '06-kinds'); await lens(a, [2.9, 2.7, 1.9], [2.4, 1.5, 0], 50); await wait(500); await shot(a, '07-kinds-near'); await a.p.evaluate(() => { window.__row = false; }); await lens(a, null);
    // at a glint, digging, and what comes of it
    const put = (big) => a.p.evaluate((big) => { const C = game.play.cur, P = game.player, B = C.B; let b = 0, v = -1; B.slots.forEach((o, i) => { if (o.site < 0 || o.item === B.sting) return; const s = C.items[o.item].inch; if ((big ? s : -s) > (v === -1 ? -1e9 : v)) { v = big ? s : -s; b = i; } }); const [x, z] = B.sites[B.slots[b].site]; P.pos.set(x - 2.2, C.Y(x, z) + 1.6, z - 1.2); P.yaw = P.aimYaw = Math.atan2(2.2, 1.2); P.pitch = P.aimPitch = -0.35; P.vel.set(0, 0, 0); game.rig.snap && game.rig.snap(P); return C.items[B.slots[b].item]; }, big);
    console.log(await put(true)); await wait(900); await shot(a, '08-glint'); await a.p.evaluate(() => game.input.keys.add('KeyE')); await wait(1500); await shot(a, '09-dig'); await wait(700); await shot(a, '10-dig2'); await a.p.waitForFunction(() => game.play.cur.B.carry[0] >= 0, { timeout: 9000 }).catch(() => 0); await wait(480); await shot(a, '11-up'); await a.p.evaluate(() => game.input.keys.clear()); await wait(900); await shot(a, '12-have');
    console.log(await put(false)); await a.p.evaluate(() => game.input.keys.add('KeyE')); await a.p.waitForFunction((n) => game.play.cur.stats.up[0] >= 2, { timeout: 9000 }).catch(() => 0); await wait(380); await shot(a, '13-toss1'); await wait(560); await shot(a, '13-toss2'); await a.p.evaluate(() => game.input.keys.clear());
    // the smoke from far off, and the one that lives there
    await a.p.evaluate(() => { const C = game.play.cur; window.__s = setInterval(() => { const [x, z] = C.B.sites[3]; C.silt.smoke(1, x, C.Y(x, z), z, 0.05); }, 50); }); await wait(4200); await lens(a, [-14, 3, 30], [0, 2, 0]); await wait(400); await shot(a, '14-smoke'); await a.p.evaluate(() => clearInterval(window.__s)); await lens(a, null);
    await a.p.evaluate(() => { const C = game.play.cur, B = C.B, i = B.slots.findIndex((o) => o.site >= 0); B.sting = B.slots[i].item; const [x, z] = B.sites[B.slots[i].site]; game.player.pos.set(x - 2.2, C.Y(x, z) + 1.8, z - 1.2); game.player.yaw = game.player.aimYaw = Math.atan2(2.2, 1.2); game.player.aimPitch = -0.3; }); await wait(700); await shot(a, '15-ray-asleep'); await a.p.evaluate(() => game.input.keys.add('KeyE')); await a.p.waitForFunction(() => game.play.cur.rayT > 0.5, { timeout: 9000 }).catch(() => 0); await shot(a, '16-ray'); await wait(450); await shot(a, '17-ray2'); await a.p.evaluate(() => game.input.keys.clear());
    // the end, with a great white against a small one
    await a.p.evaluate(() => { const C = game.play.cur, it = C.items, g = 0; it[0] = { ...it[0], k: 6, inch: 2.4, tint: 9 }; C.B.carry[0] = g; C.mark = () => ({ v: 1.05, k: 0, n: 3 }); C.len = 0; }); await phase(a, 'end'); for (const [i, ms] of [[1, 1500], [2, 900], [3, 1300], [4, 1000], [5, 900], [6, 2200]]) { await wait(ms); await shot(a, `20-end-${i}`); }
    check('no errors', !a.errs.length, a.errs.join(' | '));
  } finally { await shut(); }
}

if (part === 'cost') {
  try {
    const br = await launch(1280, 800), a = await open(br, `${base}/?ch=8&play=teeth&nolock&mute&q=${arg('q', 'high')}`); await phase(a, 'run'); await robot(a); await wait(9000);
    const r = await a.p.evaluate(async () => {
      const R = game.renderer, C = game.play.cur, frame = () => new Promise((r) => requestAnimationFrame(() => r())), was = R.info.autoReset; R.info.autoReset = false;
      const count = () => { R.info.reset(); R.shadowMap.needsUpdate = true; R.render(game.scene, game.camera); return [R.info.render.calls, R.info.render.triangles]; };
      const mine = []; game.scene.traverse((o) => { if (/^teeth/.test(o.name || '')) mine.push(o); }); mine.push(C.ring.mesh); const out = {}, u = C.update;
      const look = (name) => { const on = count(), vis = mine.map((o) => o.visible); for (const o of mine) o.visible = false; const off = count(); mine.forEach((o, i) => { o.visible = vis[i]; }); out[name] = { calls: on[0] - off[0], triangles: on[1] - off[1], all: on }; };
      for (let i = 0; i < 30; i++) C.silt.smoke(0, game.player.pos.x + 3, game.player.pos.y, game.player.pos.z, 0.1); await frame(); C.update = () => {}; look('playing'); C.update = u;
      C.len = 0; await new Promise((r) => setTimeout(r, 5200)); C.update = () => {}; look('the slate'); C.update = u; R.info.autoReset = was;
      const T = []; for (const o of mine) if (o.isMesh && o.geometry) { const g = o.geometry, n = (g.index ? g.index.count : g.attributes.position.count) / 3; T.push([Math.round(n * (o.isInstancedMesh ? o.count : g.instanceCount && isFinite(g.instanceCount) ? g.instanceCount : 1)), o.name]); }
      out.parts = T.sort((a, b) => b[0] - a[0]).slice(0, 12).map((q) => q.join(' ')); return out;
    }); console.log(JSON.stringify(r, null, 1)); check('under 40 draw calls and 100 thousand triangles', Math.max(r.playing.calls, r['the slate'].calls) <= 40 && Math.max(r.playing.triangles, r['the slate'].triangles) < 1e5); check('no errors', !a.errs.length, a.errs.join(' | '));
  } finally { await shut(); }
}

if (part === 'pair' || part === 'leave') {
  const fs = await import('node:fs'); fs.mkdirSync(shots, { recursive: true });
  try {
    const big = arg('big', 0), size = big ? [1200, 750] : [640, 400], q = arg('q', 'low'), A = await launch(...size), B = await launch(...size), room = 'tth' + Math.random().toString(36).slice(2, 9), slow = +arg('slow', 0);
    const U = (p) => `${base}/?soon&nolock&mute&q=${q}&room=${room}&pid=${p}`, a = await open(A, U('alpha')), b = await open(B, U('bravo')), two = [a, b];
    for (const [x, n] of [[a, 'Alfa'], [b, 'Bravo']]) { await x.p.waitForFunction(() => window.game && game.state === 'title' && game.net.status === 'open', { timeout: 120000 }); await x.p.evaluate((n) => { for (const id of ['coop-name', 'turtleName']) { const e = document.getElementById(id); if (e) { e.value = n; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); } } }, n); }
    await a.p.waitForFunction(() => game.net.peers.size === 1, { timeout: 30000 });
    if (slow) for (const x of two) await x.p.evaluate((ms) => { const N = game.net, m = N.message.bind(N); let last = 0; N.message = (raw) => { const at = (last = Math.max(last, performance.now() + ms * (0.5 + Math.random()))); setTimeout(() => m(raw), at - performance.now()); }; }, slow);
    await a.p.evaluate(() => game.play.fromTitle('teeth')); check('both are in it', (await Promise.all([phase(a, 'run', 150000), phase(b, 'run', 150000)])).every(Boolean));
    // (what each window hears, and when, on the round's own clock)
    for (const x of two) await x.p.evaluate(() => { const C = game.play.cur, h = C.hear.bind(C); window.__h = []; C.hear = (...w) => { window.__h.push([+game.play.t.toFixed(2), ...w]); window.__last = w[0]; h(...w); }; });
    await robot(a); await robot(b); let same = 0, seen = 0, n = 0, said = 0; const view = (x) => x.p.evaluate(() => { const C = game.play.cur, me = game.play.me; return { t: game.play.t, ph: game.play.phase, c: C.B.carry.slice(), q: C.B.q, s: C.B.slots.map((o) => o.item), held: C.held.map((h) => [h.visible, h.geometry.index.count]), pins: [...document.querySelectorAll('.play-pin')].map((e) => e.textContent), me }; });
    const until = part === 'leave' ? 30 : 88; for (;;) {
      const [x, y] = await Promise.all([view(a), view(b)]); if (x.t > until || x.ph !== 'run') break; seen++; if (JSON.stringify([x.c, x.s]) === JSON.stringify([y.c, y.s])) same++;
      if (part === 'pair' && n < 4) { const w = await a.p.evaluate(() => { const l = window.__last; window.__last = null; return l; }); if (w === 'swap') { n++; await Promise.all([shot(a, `swap-${n}-a`), shot(b, `swap-${n}-b`)]); await wait(350); await Promise.all([shot(a, `swap-${n}-a2`), shot(b, `swap-${n}-b2`)]); } }
      if (part === 'pair' && x.t > 80.5 && !said) { said = 1; await Promise.all([shot(a, 'late-a'), shot(b, 'late-b')]); } await wait(110);
    }
    check('the same teeth in both windows', same / seen > 0.8, `${same} of ${seen} looks (the rest were a word under way)`);
    if (part === 'pair') {
      check('it ends in both', (await Promise.all([phase(a, 'end', 60000), phase(b, 'end', 60000)])).every(Boolean)); const H = await Promise.all(two.map((x) => x.p.evaluate(() => window.__h))), strip = (l) => JSON.stringify(l.map((w) => w.slice(1)));
      check('both heard the same story', strip(H[0]) === strip(H[1]), `${H[0].length} and ${H[1].length} things`); const by = {}; for (const w of H[0]) by[w[1]] = (by[w[1]] || 0) + 1; const late = H[0].map((w, i) => (H[1][i] ? Math.abs(H[1][i][0] - w[0]) : 0)); console.log('  ', JSON.stringify(by), `heard apart by ${(late.reduce((p, c) => p + c, 0) / Math.max(1, late.length) * 1000).toFixed(0)} ms, at most ${(Math.max(0, ...late) * 1000).toFixed(0)}`);
      for (const [i, ms] of [[1, 2900], [2, 2300], [3, 1100], [4, 2300]]) { await wait(ms); await Promise.all([shot(a, `end-${i}-a`), shot(b, `end-${i}-b`)]); } const R = await Promise.all(two.map((x) => x.p.evaluate(() => [JSON.stringify(game.play.res), document.querySelector('.play-end h2').textContent, document.querySelector('.play-end .pe-sub').textContent, [...document.querySelectorAll('.pe-cells div')].map((e) => e.textContent).join(' | ')]))); check('the same end on both cards', R[0].join() === R[1].join(), R[0].slice(1).join(' / '));
    } else {
      await b.p.evaluate(() => game.play.quit()); await wait(1200); const s = await a.p.evaluate(() => { const C = game.play.cur; return { ph: game.play.phase, pair: game.play.pair, solo: C.B.solo, len: C.len, c: C.B.carry, by: C.B.slots.map((o) => o.by), other: C.held[1].visible }; }); check('one leaves, the other digs on', s.ph === 'run' && !s.pair && s.solo && s.c[1] === -1 && !s.other, JSON.stringify(s)); const up = await a.p.evaluate(() => game.play.cur.stats.up[0]); await wait(12000); check('and still finds teeth', (await a.p.evaluate(() => game.play.cur.stats.up[0])) > up); check('and it ends', await phase(a, 'end', 90000)); await wait(8200); await shot(a, 'left-end'); console.log('  ', await a.p.evaluate(() => document.querySelector('.play-end .pe-text').innerText.replace(/\n+/g, ' / ')));
      check('nothing of it is left where the other one swims', await b.p.evaluate(() => { const P = game.player; return !document.body.classList.contains('playing') && P.control && !P.digging && P.canBreach !== false && P.mod === 1; }));
    }
    check('no errors', !a.errs.length && !b.errs.length, [...a.errs, ...b.errs].join(' | '));
  } finally { await shut(); }
}
if (failed) process.exitCode = 1;
