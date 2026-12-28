// Two nests, two last waves, one after the other: does every window see both of them in the same order, whoever leads, whatever becomes of the line,
// and does nobody wait for ever? The real story of chapters/nesting.js in two windows on one wire, with a wave that only counts its seconds.
//   node tools/waves-test.mjs            (in windows with a picture: tools/outro-test.mjs --base ... --two)
import { load, vite, game, any } from './stub-game.mjs';
const { Nesting } = await load('/src/chapters/nesting.js'); let bad = 0; const ok = (n, v, m = '') => { if (!v) bad++; console.log(`${v ? 'ok  ' : 'FAIL'} ${n}${m ? `  (${m})` : ''}`); };
const NESTS = [{ x: -30, z: 52, h: 88 }, { x: 8, z: 45, h: 70 }], turn = () => new Promise((r) => setImmediate(r));

async function story({ lead = 0, lag = 0.08, lost = () => false, away = [], leave = null, alone = false, wave = [0, 0], late = null }) {
  const T = { now: 100, wire: [], sleep: [] }, sides = [0, 1].map((i) => {
    const G = game(), Q = { name: ['Ann', 'Bea'][1 - i], species: { name: 'Loggerhead' } }, C = Object.create(Nesting.prototype), S = { i, G, C, seen: [], said: [], gone: false, over: 0 }; G.turtleName = ['Ann', 'Bea'][i]; G.species = { name: 'Green turtle' }; G.chapter = C; G.chapterIndex = 7;
    Object.defineProperty(G, 'time', { get: () => T.now }); G.sleep = (s) => new Promise((r) => T.sleep.push({ at: T.now + s, r, i })); G.net = any('net', { slot: i, active: !alone, now: () => T.now * 1000 }); G.coop = any('coop', { partner: alone ? null : Q });
    G.stats = { hatched: NESTS[i].h, eggs: 100 + i, closed: { x: NESTS[i].x, z: NESTS[i].z, seed: 11 + i } }; G.finish = () => { S.over = T.now; }; G.ui.line = async (t) => { S.said.push(t); }; G.passage = any('p', { sky: null, runSky: (n, k, o) => { G.sleep(14).then(() => o.done()); return true; } });
    C.game = G; C.name = 'nest'; C.id = 7; C.dug = [{ ...NESTS[i], mine: true, shut: true, t: 0 }]; C.along = C.plan = null; C.stage = 'done'; C.hasten = true; C.again = false; C.wave = wave[i]; C.site = { id: 'low', ...NESTS[1], hatched: i ? undefined : NESTS[1].h }; if (alone || wave[0] !== wave[1]) C.site = { id: 'low', ...NESTS[i] };
    C.watch = { leads: () => alone || (S.gone || sides[1 - i].gone ? !S.gone : lead === i), mark() {}, clear() {}, act: '', over: 0 }; C.surf = { on: false }; C.kit = any('kit'); C.sites = NESTS.map((n) => ({ id: 'low', ...n })); C.unname = C.gone = () => {}; C.say = (k, d = {}) => { const m = { ...d, w: C.wave || 0 }; C.hear(k, m, null); if (!alone) T.wire.push({ at: T.now + lag, to: 1 - i, k, d: JSON.parse(JSON.stringify(m)) }); };
    // (a wave of thirty seconds. What is told five times a second goes to somebody in the same wave only: place() in net/world.js)
    C.outro = { on: false, said: [], stand: (x, z) => ({ x, z }), begin(d) { this.on = true; this.d = d; S.seen.push([d.g || 0, d.x, d.z, d.n, d.t0, d.seed]); }, end() { this.on = false; }, get t() { return T.now - this.d.t0; }, get over() { return this.on && this.t > 30; }, hear() { return false; } }; return S;
  });
  const run = sides.map((S) => (alone && S.i ? null : S.C.finale())), pack = () => { for (const S of sides) if (!S.gone && !alone && S.C.watch.leads()) { const l = S.C.packLife(false), o = sides[1 - S.i]; if (l && (S.C.wave || 0) === (o.C.wave || 0) && !o.gone && !lost('life', T.now)) o.C.applyLife(l); } }; void run;
  for (let n = 0; n < 60 * 20 * 4; n++) {
    T.now = +(T.now + 0.05).toFixed(3); if (leave && T.now > leave[1]) sides[leave[0]].gone = true;
    for (const m of T.wire.splice(0)) { if (m.at > T.now) T.wire.push(m); else if (!sides[m.to].gone && !sides[1 - m.to].gone && !lost(m.k, T.now)) sides[m.to].C.hear(m.k, m.d, 1); }
    if (n % 4 === 0) pack(); for (const s of T.sleep.splice(0)) { const hold = away.find((a) => a[0] === s.i && T.now > a[1] && T.now < a[2]); if (s.at > T.now || hold) T.sleep.push(s); else s.r(); } await turn(); if (late && n === late[0]) late[1](sides); if (sides.every((S) => S.over || S.gone || (alone && S.i))) break;
  }
  return sides;
}
const places = (S) => S.seen.map((s) => s.slice(0, 4).join()).join(' then '), FIRST = [0, 8, 45], both = (S) => S.seen.length >= 2 && S.seen.at(-1)[0] === 1 && S.seen.at(-1)[1] === -30 && S.seen[0][0] === FIRST[0] && S.seen[0][1] === FIRST[1];
for (const lead of [0, 1]) {
  const s = await story({ lead }); ok(`two, the ${lead ? 'second' : 'first'} one leads: both see both nests, in one order, at one moment`, s.every(both) && JSON.stringify(s[0].seen) === JSON.stringify(s[1].seen) && s.every((S) => S.over && S.over < 200), `${places(s[0])}, over at ${s[0].over.toFixed(1)} and ${s[1].over.toFixed(1)}`);
  ok('  and whose nest it is, in the same words', s.every((S) => S.said.includes("Bea's nest") && S.said.includes("And Ann's nest")), s[0].said.join(' | '));
  ok('  each counts her own', s[0].C.hers(s[0].C.plan) && !s[1].C.hers(s[1].C.plan));
  const p = await story({ lead, lost: (k, t) => k === 'plan' && t > 125 }); ok('  the word for the second wave is lost: what the leader tells five times a second brings it', p.every(both) && p.every((S) => S.over), `${places(p[0])} and ${places(p[1])}`);
  const d = await story({ lead, lost: (k, t) => t > 118 && t < 190 }); ok('  the line is down from before the end of the first wave to the end: nobody waits for ever', d.every((S) => S.over) && d.every(both), `over at ${d.map((S) => S.over.toFixed(1)).join(' and ')}`);
  for (const at of [105, 125, 160]) for (const who of [0, 1]) { const l = await story({ lead, leave: [who, at] }), S = l[1 - who]; ok(`  ${who ? 'the second' : 'the first'} one leaves after ${at - 100} s: the other one still comes to the end`, S.over > 0 && S.over < 220, `${places(S)}, over at ${S.over.toFixed(1)}`); }
  for (const who of [0, 1]) { const h = await story({ lead, away: [[who, 140, 160]] }); ok(`  ${who ? 'the second' : 'the first'} one pauses over the end of the first wave: both come to the end, with both nests`, h.every((S) => S.over) && h.every(both), `${places(h[0])} and ${places(h[1])}`); }
}
const a = await story({ alone: true }); ok('alone: one wave, and no word about whose', a[0].seen.length === 1 && a[0].over > 0 && !a[0].said.some((t) => /nest/.test(t)), places(a[0]));
const w = await story({ wave: [1, 2] }); ok('each with a wave of her own: one each, and neither has the other one\'s', w.every((S) => S.seen.length === 1 && S.over) && w[0].seen[0][1] === -30 && w[1].seen[0][1] === 8, w.map(places).join(' and '));
await vite.close(); console.log(bad ? `${bad} not as it should be` : 'all as it should be'); process.exit(bad ? 1 : 0);
