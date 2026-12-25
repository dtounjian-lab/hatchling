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
  const s = Array.from({ length: N }, (_, i) => round(3e6 + i * 7919, true)); console.log(`ALONE, ${N} rounds\n  teeth dug ${f(avg(s.map((r) => r.up)))}, the best ${f(avg(s.map((r) => r.end[0])))} inches (${f(qu(s.map((r) => r.end[0]), 0.1))} to ${f(qu(s.map((r) => r.end[0]), 0.9))}), met the ray in ${pc(s.filter((r) => r.ray).length, N)}, megalodon in ${pc(s.filter((r) => r.megUp).length, N)}`);
}
