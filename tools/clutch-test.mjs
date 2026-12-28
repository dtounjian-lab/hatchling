// The count of the eggs, without the game: node tools/clutch-test.mjs
// 100,000 lives: always 70 to 160, the reasons add up to the number, every part can be seen in it, and where she nests matters: which of the five is
// the best one goes by how much strength the waves have left her, and the wrong one costs her about a tenth of her hatchlings or more.
import { eggsOf, reasons, hatchOf, clutchOf, places, plasticCost, dotsOf, strengthOf, givesOf, BASE, SITES, SITE_IDS } from '../src/play/clutch.js';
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
const lives = [['an ordinary', mid], ['a careless', { meals: 8, plastic: 6 }], ['the best', { meals: 60, sire: 'golden', father: 8, dance: 1, led: 1 }]], all = (f, energy) => SITE_IDS.map((site) => hatchOf(eggsOf({ ...f, energy, site }), site, 1, energy));
for (const [name, f] of lives) {
  const best = new Set(), wide = []; let up = true, was = null; for (let k = 0; k <= 50; k++) { const h = all(f, k / 50), b = Math.max(...h); h.forEach((v, i) => { if (v === b) best.add(SITE_IDS[i]); }); wide.push(1 - Math.min(...h) / b); if (was && h.some((v, i) => v < was[i] - 1)) up = false; was = h; }
  check(`${name} life: each of the five is the best one for some strength`, best.size === 5, [...best].join(' ')); const mean = wide.reduce((q, v) => q + v, 0) / wide.length; check(`${name} life: between the best and the worst place lies a tenth of her hatchlings on average, and never less than 5 in 100`, Math.min(...wide) >= 0.05 && mean >= 0.1, `${(100 * Math.min(...wide)).toFixed(0)} to ${(100 * Math.max(...wide)).toFixed(0)}, on average ${(100 * mean).toFixed(0)}`); check(`${name} life: more strength never costs her anything`, up);
}
for (const [say, e] of [['tired', 0.2], ['with one wave ridden', 0.55], ['strong', 0.95]]) { const h = all(mid, e), b = SITE_IDS[h.indexOf(Math.max(...h))], n = SITE_IDS.map((k) => dotsOf(k, e)); check(`${say}: the line and the dots fit the numbers`, (e < 0.45 ? b === 'low' : e < 0.74 ? ['beach', 'log'].includes(b) : ['dunes', 'oats'].includes(b)) && n.every((d) => d.every((v) => v >= 0.5 && v <= 5 && (v * 2) % 1 === 0)), `${b}: ${strengthOf(e)}, ${SITE_IDS.map((k, i) => `${k} ${n[i].join('/')} ${h[i]}`).join(', ')}`); }
let tale = true, named = 0; for (let k = 0; k <= 100; k++) { const e = k / 100, h = all(mid, e); for (const site of SITE_IDS) { const q = reasons({ ...mid, energy: e, site }).filter((r) => r.key === 'site'), n = q.length ? q[0].n : 0, d = dotsOf(site, e)[0]; if (q.length > 1 || n !== givesOf(site, e) || Math.abs(d - Math.max(0.5, Math.min(5, n / 5))) > 0.25) tale = false; } const own = SITE_IDS.find((id) => strengthOf(e).endsWith(SITES[id].name)); named = Math.max(named, own ? Math.max(...h) - h[SITE_IDS.indexOf(own)] : 99); }
check('one dot is five eggs, and the sum tells the same number, for all five and every strength', tale, SITE_IDS.map((k) => `${k} ${dotsOf(k, 0.55)[0]} dots ${givesOf(k, 0.55)} eggs`).join(', ')); check('the line names the card that suits her', named <= 1, `${named} hatchlings from the best at most`);
check('she can nest best at every place with what the waves really give', [0.4, 0.55, 0.7, 0.85, 1].map((e) => { const h = all(mid, e); return SITE_IDS[h.indexOf(Math.max(...h))]; }).filter((v, i, l) => l.indexOf(v) === i).length >= 4);
check('never more than 98 in 100 hatch', SITE_IDS.every((k) => hatchOf(160, k, 1.06) <= 157));
check('a daughter sets out with 24 to 48', SITE_IDS.every((k) => [0, 3, 9, 40].every((p) => clutchOf(k, p) >= 24 && clutchOf(k, p) <= 48)), SITE_IDS.map((k) => clutchOf(k, 0)).join(' '));
check('the first two pieces of plastic cost nothing', !plasticCost(0) && !plasticCost(2) && plasticCost(3) === 3 && plasticCost(99) === 12);
check('old saves: dunes and beach are where they were', SITES.dunes.z === 58 && SITES.beach.z === 46);
const orders = new Set(); let apart = 99, same = true;
for (let i = 0; i < 3000; i++) { const id = SITE_IDS[i % 5], p = places(i * 7919 + 3, id), q = places(i * 7919 + 3, id); if (JSON.stringify(p) !== JSON.stringify(q) || p[0].id !== id || p[0].x !== 0 || new Set(p.map((o) => o.id)).size !== 5) same = false; orders.add(p.map((o) => o.id).join()); for (const a of p) for (const b of p) if (a !== b) apart = Math.min(apart, Math.hypot(a.x - b.x, a.z - b.z)); }
check('five places, hers in the middle, the same for the same seed', same); check('at least 15 apart', apart >= 15, apart.toFixed(1)); check('the order changes from life to life', orders.size === 120, `${orders.size} of 120`);
console.log(bad ? `${bad} BAD` : 'all good'); process.exit(bad ? 1 : 0);
