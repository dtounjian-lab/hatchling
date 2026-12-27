// The count of the eggs, without the game: node tools/clutch-test.mjs
// 100,000 lives: always 70 to 160, the reasons add up to the number, every part can be seen in it, and no nest is simply the worst.
import { eggsOf, reasons, hatchOf, clutchOf, places, plasticCost, BASE, SITES, SITE_IDS } from '../src/play/clutch.js';
let bad = 0; const check = (say, ok, more = '') => { console.log(`${ok ? 'ok  ' : 'BAD '} ${say}${more ? '  (' + more + ')' : ''}`); if (!ok) bad++; };
let s = 7; const R = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const EGGS = { swift: 0, strong: -4, golden: 8, diver: 2, rover: 3, gentle: 4 }, IDS = Object.keys(EGGS), pick = (a) => a[Math.floor(R() * a.length)];
const life = () => { const sire = pick(IDS); return { meals: Math.round(R() * 60), plastic: Math.floor(R() * R() * 12), sire, father: EGGS[sire], dance: R(), led: R(), energy: R(), site: pick(SITE_IDS) }; };
let lo = 1e9, hi = -1, sum = true, whole = true, n108 = 0; const N = 100000, seen = {}, by = Object.fromEntries(SITE_IDS.map((k) => [k, []]));
for (let i = 0; i < N; i++) {
  const f = life(), e = eggsOf(f), r = reasons(f); lo = Math.min(lo, e); hi = Math.max(hi, e); if (e === 108) n108++;
  if (r.reduce((a, q) => a + q.n, BASE) !== e) sum = false; if (!Number.isInteger(e) || r.some((q) => !Number.isInteger(q.n) || !q.n || !q.say)) whole = false;
  for (const q of r) seen[q.key] = (seen[q.key] || 0) + 1;
}
check('100,000 lives lay between 70 and 160', lo >= 70 && hi <= 160, `${lo} to ${hi}`);
check('both ends can be reached', eggsOf({ meals: 0, plastic: 9, sire: 'strong', father: -4, energy: 0, site: 'oats' }) === 70 && eggsOf({ meals: 60, sire: 'golden', father: 8, dance: 1, led: 1, energy: 1, site: 'low' }) === 160);
check('it is not always 108', n108 / N < 0.05, `${(100 * n108 / N).toFixed(1)} percent`);
check('the reasons add up to the number', sum); check('whole numbers, no empty line', whole);
check('every part is told in some life', ['food', 'mate', 'dance', 'led', 'energy', 'plastic', 'least', 'site'].every((k) => seen[k] > 100), JSON.stringify(seen));
const mid = { meals: 24, plastic: 1, sire: 'rover', father: 3, dance: 0.6, led: 0.6, energy: 0.6 }, base = eggsOf(mid);
for (const [k, v] of [['meals', 32], ['meals', 14], ['plastic', 5], ['father', 8], ['dance', 1], ['led', 0], ['energy', 1], ['energy', 0]]) check(`${k} ${v} changes an ordinary count`, eggsOf({ ...mid, [k]: v }) !== base, `${base} to ${eggsOf({ ...mid, [k]: v })}`);
check('an ordinary life lies in the middle', base > 105 && base < 125, String(base));
for (const [name, f] of [['an ordinary', mid], ['a careless', { meals: 8, plastic: 6, energy: 0 }], ['the best', { meals: 60, sire: 'golden', father: 8, dance: 1, led: 1, energy: 1 }]]) {
  const h = SITE_IDS.map((site) => hatchOf(eggsOf({ ...f, site }), site)), a = Math.min(...h), b = Math.max(...h); check(`${name} life: the five nests hatch within 15 percent of each other`, (b - a) / b < 0.15, h.join(' '));
}
check('never more than 98 in 100 hatch', SITE_IDS.every((k) => hatchOf(160, k, 1.06) <= 157));
check('a daughter sets out with 24 to 48', SITE_IDS.every((k) => [0, 3, 9, 40].every((p) => clutchOf(k, p) >= 24 && clutchOf(k, p) <= 48)), SITE_IDS.map((k) => clutchOf(k, 0)).join(' '));
check('the first two pieces of plastic cost nothing', !plasticCost(0) && !plasticCost(2) && plasticCost(3) === 3 && plasticCost(99) === 12);
check('old saves: dunes and beach are where they were', SITES.dunes.z === 58 && SITES.beach.z === 46);
const orders = new Set(); let apart = 99, same = true;
for (let i = 0; i < 3000; i++) { const id = SITE_IDS[i % 5], p = places(i * 7919 + 3, id), q = places(i * 7919 + 3, id); if (JSON.stringify(p) !== JSON.stringify(q) || p[0].id !== id || p[0].x !== 0 || new Set(p.map((o) => o.id)).size !== 5) same = false; orders.add(p.map((o) => o.id).join()); for (const a of p) for (const b of p) if (a !== b) apart = Math.min(apart, Math.hypot(a.x - b.x, a.z - b.z)); }
check('five places, hers in the middle, the same for the same seed', same); check('at least 15 apart', apart >= 15, apart.toFixed(1)); check('the order changes from life to life', orders.size === 120, `${orders.size} of 120`);
console.log(bad ? `${bad} BAD` : 'all good'); process.exit(bad ? 1 : 0);
