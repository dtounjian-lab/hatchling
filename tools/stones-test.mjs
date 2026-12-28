// Does anything on the beach still hold a grown turtle fast? She crawls through piles of stones and logs of every kind with one key held down (as
// player.js moves her: she turns toward where she wants to go, and what is solid pushes her out again), up the beach and down to the sea.
//   node tools/stones-test.mjs [--runs 400] [--real dump.json]
import fs from 'node:fs';
import { Around } from '../src/play/around.js';
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; }, N = +arg('runs', 400);
let bad = 0; const ok = (n, v, m = '') => { if (!v) bad++; console.log(`${v ? 'ok  ' : 'FAIL'}  ${n}${m ? '  (' + m + ')' : ''}`); };
const dice = (a) => () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const wrap = (a) => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));
// one crawl: how long she was held at the most (seconds in which she did not get half a unit from where she was), and how long it took
export function crawl(stones, from, want, to, bend, size = 2) {
  const A = bend && new Around(() => stones), r = size * 0.45; let x = from.x, z = from.z, yaw = want, held = 0, t = 0, mark = { x, z, t: 0 }, v = 0;
  for (; t < 60 && (to > from.z ? z < to : z > to); t += 1 / 60) {
    const w = A ? A.turn(want, x, z, r, 1 / 60) : want, d = wrap(w - yaw); yaw += Math.max(-0.04, Math.min(0.04, d)); v += (2.5 * Math.max(0.25, Math.cos(d)) - v) * 0.11;
    x += Math.sin(yaw) * v / 60; z += Math.cos(yaw) * v / 60;
    for (const o of stones) { const dx = x - o.x, dz = z - o.z, q = Math.hypot(dx, dz), m = o.r + r; if (q < m && q > 1e-4) { x = o.x + (dx / q) * m; z = o.z + (dz / q) * m; } }
    x = Math.max(-45, Math.min(45, x)); if (Math.hypot(x - mark.x, z - mark.z) > 0.5) mark = { x, z, t }; held = Math.max(held, t - mark.t);
  }
  return { held, t, x, z };
}
const count = (sets, bend) => { let worst = 0, stuck = 0, slow = 0, n = 0, at = ''; for (const [stones, from, want, to, name] of sets) { const c = crawl(stones, from, want, to, bend); n++; if (c.held > worst) { worst = c.held; at = `${name} at ${c.x.toFixed(1)}, ${c.z.toFixed(1)}`; } if (c.held > 1) stuck++; if (c.t >= 59.9) slow++; } return { worst, stuck, slow, n, at }; };
const show = (c) => `${c.stuck} of ${c.n} held longer than a second, the longest ${c.worst.toFixed(1)} s (${c.at}), ${c.slow} never through`;

const made = []; for (let s = 1; s <= N; s++) {
  const r = dice(s), S = Array.from({ length: 3 + Math.floor(r() * 9) }, () => ({ x: (r() - 0.5) * 9, z: 6 + r() * 7, r: 0.2 + r() * 0.8 }));
  if (s % 3 === 0) { const a = r() * 3, c = 8 + r() * 3; for (let j = -3; j <= 3; j++) S.push({ x: Math.cos(a) * j * 0.8, z: c + Math.sin(a) * j * 0.8, r: 0.45 }); } // (a log)
  if (s % 5 === 0) for (let j = 0; j < 7; j++) { const a = (j / 6) * Math.PI; S.push({ x: Math.cos(a) * 2.1, z: 8 + Math.sin(a) * 2.1, r: 0.5 }); } // (a bay that is open toward her)
  made.push([S, { x: (r() - 0.5) * 5, z: 0 }, (r() - 0.5) * 0.7, 18, 'pile ' + s]); made.push([S, { x: (r() - 0.5) * 5, z: 20 }, Math.PI, 1, 'pile ' + s + ' down']);
}
{ const a = count(made, false), b = count(made, true); ok('no pile of stones holds her for longer than a second', b.stuck === 0 && b.slow === 0, `${show(b)}; without it ${show(a)}`); }
const real = arg('real', '');
if (real) {
  const D = JSON.parse(fs.readFileSync(real)), S = D.obs.map(([x, z, r, h, nest]) => ({ x, z, r, h, nest })), up = [], down = [];
  for (let x = -30; x <= 30; x += 0.5) for (const a of [-0.35, 0, 0.35]) up.push( // (not along the edge of the beach, that is another thing than a stone)
    [S, { x, z: 0 }, a, 36, `up from ${x} by ${a}`]);
  for (const s of D.sites) for (let j = -4; j <= 4; j++) down.push([S, { x: s.x + j * 0.4, z: s.z - 2 }, Math.PI, 1, `down from ${s.id}`]);
  for (const [n, L] of [['up the real beach', up], ['down to the sea from the five places', down]]) { const a = count(L, false), b = count(L, true); ok(n, b.stuck === 0 && b.slow === 0, `${show(b)}; without it ${show(a)}`); }
}
process.exit(bad ? 1 : 0);
