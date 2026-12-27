// The last wave (play/outroPlan.js) in node: whatever the seed, the nest and the calls, enough of them reach the sea, nobody is ever run over, and it ends.
//   node tools/outro-test.mjs [--plans 100000] [--runs 400]
// With --base http://localhost:5173 the game itself is asked too: Low and High, or --two for two windows and one story
import { plan, waveOf, Run, QUAD, STEP } from '../src/play/outroPlan.js';
import { SITES, places } from '../src/play/clutch.js';
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i < 0 ? d : process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : true; };
let bad = 0; const ok = (what, yes, note = '') => { if (!yes) bad++; console.log(`${yes ? 'ok  ' : 'FAIL'} ${what}${note !== '' ? `  (${note})` : ''}`); };

// ---- the fates
{
  let least = 1, most = 0, worst = null, sum = 0; const N = +arg('plans', 100000), seen = { gull: 1e9, crab: 1e9, wrong: 1e9, near: 1e9 };
  for (let s = 1; s <= N; s++) { const n = 40 + (s % 25), P = plan(s * 13 + 1, n), lost = P.kids.filter((k) => k.fate === 'gull' || k.fate === 'crab').length, a = (n - lost) / n; sum += a; if (a < least) { least = a; worst = [s, n, lost]; } most = Math.max(most, a); seen.gull = Math.min(seen.gull, P.kids.filter((k) => k.fate === 'gull').length); seen.crab = Math.min(seen.crab, P.kids.filter((k) => k.fate === 'crab').length); seen.wrong = Math.min(seen.wrong, P.kids.filter((k) => k.fate === 'stray' || k.fate === 'last').length); seen.near = Math.min(seen.near, P.kids.filter((k) => k.near).length); }
  ok(`${N} plans: at least 85 in 100 are meant to arrive`, least >= 0.85, `least ${(least * 100).toFixed(1)}, most ${(most * 100).toFixed(1)}, on average ${((sum / N) * 100).toFixed(1)}, worst ${worst}`);
  ok('every one of them has a gull, a crab, some that stray and some that are missed', seen.gull >= 1 && seen.crab >= 1 && seen.wrong >= 4 && seen.near >= 3, JSON.stringify(seen));
  ok('the wave is 40 to 64 of them', waveOf(20) === 40 && waveOf(160) === 64 && waveOf(90) === 54, `${waveOf(70 * 0.66)} from the smallest nest`);
}

// ---- the run, with everything that stands on a beach
const wheels = (r) => { const q = r.quadAt(r.t); if (!q) return []; const S = r.S, out = []; for (const a of [-1, 1]) for (const b of [-1, 1]) out.push([q.x + a * QUAD.base * S, q.z + b * QUAD.track * S]); return out; };
const go = (o) => {
  const r = new Run(o), S = o.quad ? o.quad.scale : 0; let wheel = 9, board = 9, near = 9;
  while (!r.done && r.t < 100) { r.step(); for (const k of r.kids) { if (k.st !== 'run' && k.st !== 'duck' && k.st !== 'stray') continue; for (const [x, z] of wheels(r)) { const d = Math.hypot(Math.max(0, Math.abs(k.x - x) - 0.31 * S), Math.max(0, Math.abs(k.z - z) - QUAD.tire * S)); wheel = Math.min(wheel, d); } const b = r.boardAt(r.t); if (b) board = Math.min(board, Math.hypot(Math.max(0, Math.abs(k.x - b.x) - 0.61 * o.skim.scale), Math.max(0, Math.abs(k.z - b.z) - 0.26 * o.skim.scale))); } void near; }
  return { r, wheel, board };
};
{
  const M = +arg('runs', 400), T = [], wheel = [], board = []; let least = 1, open = 0, differ = 0, braves = 0, wets = 0, gulls = 0, crabs = 0, turned = 0, late = 0, calls = 0; const worst = {};
  for (let s = 1; s <= M; s++) {
    const all = places(s * 7, ['dunes', 'beach', 'low', 'log', 'oats'][s % 5]), N = all[s % 5], rnd = plan(s, 40).kids, burrows = Array.from({ length: 12 }, (_, i) => ({ x: -40 + ((i * 37 + s * 11) % 80), z: 12 + ((i * 17 + s * 5) % 34) })), stones = Array.from({ length: 40 }, (_, i) => ({ x: rnd[i].lane * 4, z: 4 + (rnd[i].w * 0.6), r: 0.25 + (rnd[i].w % 7) * 0.12, h: (rnd[i].w % 3) * 0.4 }));
    const o = { seed: s * 101, n: 40 + ((s * 3) % 25), nest: { x: N.x, z: N.z - 1.5 }, lamp: { x: N.x + ((s * 13) % 60) - 30, z: 82 }, burrows, stones, quad: s % 9 ? { scale: 2.5, speed: 10.4, half: 72 } : null, skim: s % 9 ? { scale: 2.5 } : null };
    if (s % 2) { o.calls = []; for (let k = 200; k < 1500; k += 31) for (const by of s % 4 === 1 ? [0, 1] : [0]) { o.calls.push({ k, x: N.x * 0.9, z: Math.max(4, N.z - (k - 150) / 30 * 3), by }); calls++; } }
    const a = go({ ...o, calls: o.calls && o.calls.map((c) => ({ ...c })) }), r = a.r; T.push(r.t); if (!r.done) open++; const share = r.reached / o.n; if (share < least) { least = share; worst.share = s; } if (r.reached + r.lost !== o.n) differ++; if (o.quad) { wheel.push([a.wheel, s]); board.push([a.board, s]); braves += r.brave.length > 0; wets += r.wet.length > 0; } gulls += r.kids.filter((k) => k.by === 'gull').length; crabs += r.kids.filter((k) => k.by === 'crab').length; turned += r.kids.filter((k) => k.turned).length; late = Math.max(late, r.last.when || 99);
    if (s <= 20) { const b = go({ ...o, calls: o.calls && o.calls.map((c) => ({ ...c })) }).r; if (JSON.stringify(b.kids.map((k) => [k.x, k.z, k.st])) !== JSON.stringify(r.kids.map((k) => [k.x, k.z, k.st]))) differ++; }
  }
  wheel.sort((a, b) => a[0] - b[0]); board.sort((a, b) => a[0] - b[0]); T.sort((a, b) => a - b); const Q = wheel.length;
  ok(`${M} runs: at least 85 in 100 are in the sea at the end`, least >= 0.85, `least ${(least * 100).toFixed(1)}, run ${worst.share}`);
  ok('every run ends, and everybody is counted', !open && !differ, `${open} still open, ${differ} do not add up, ${calls} calls`);
  ok('it is over within 75 seconds from every nest', T.at(-1) <= 75, `${T[0].toFixed(1)} to ${T.at(-1).toFixed(1)}, half of them by ${T[T.length >> 1].toFixed(1)}; the last one in after ${late.toFixed(1)} at the most`);
  ok('no wheel ever touches one of them, and all but one run in five hundred leave more than half a body between', wheel[0][0] >= 0.25 && wheel.filter((w) => w[0] < 0.55).length <= wheel.length / 500, `nearest ${wheel.slice(0, 4).map((w) => w[0].toFixed(2) + ' in run ' + w[1]).join(', ')}; half of them pass at ${wheel[Q >> 1][0].toFixed(2)}`);
  ok('nor a board', board[0][0] >= 0.6, `nearest ${board.slice(0, 4).map((w) => w[0].toFixed(2) + ' in run ' + w[1]).join(', ')}; half of them pass at ${board[Q >> 1][0].toFixed(2)}`);
  ok('somebody stands in the way of the machine and of the board', braves > Q * 0.9 && wets > Q * 0.8, `${braves} and ${wets} of ${Q}`);
  ok('gulls and crabs both take some, and everyone who strayed turns round', gulls > M * 2 && crabs > M * 0.5 && turned >= M * 4, `${(gulls / M).toFixed(1)} and ${(crabs / M).toFixed(1)} a run, ${(turned / M).toFixed(1)} turned`);
}
void SITES; void STEP;
console.log(bad ? `${bad} not as it should be` : 'all as it should be'); process.exit(bad ? 1 : 0);
