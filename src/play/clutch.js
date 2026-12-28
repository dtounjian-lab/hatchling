// How many eggs, how many hatch, and why: pure numbers, so that the nest, the results and tools/clutch-test.mjs all say the same.
// The mother is counted first (84 to 134), then the place (-14 to +26): 70 to 160. The limit comes before the place on purpose: behind it,
// it would eat up what the low nest gives to a good mother, and that nest would simply be the worst.
export const BASE = 100, LEAST = 84, MOST = 134;

// Five places to nest. z is also where her daughters hatch, so `dunes` and `beach` keep the z they had before there were five.
// eggs: more than usual. hatch: how many in a hundred come out of the sand. needs: how much of her strength (0 to 1, what the waves left her) the
// way up there takes: a tired turtle pays for what she lacks with eggs, and digs less deep. So each of the five is the best one for some turtle, and
// a tired one high up in the oats, or a strong one just above the tide, brings an eighth to a quarter fewer into the sun
export const SITES = {
  oats: { z: 62, eggs: 5, hatch: 0.965, needs: 0.95, name: 'In the sea oats', label: 'in the sea oats', why: 'the roots hold the sand and keep it safe, but it is a long way up and hard to dig' },
  dunes: { z: 58, eggs: 7, hatch: 0.935, needs: 0.8, name: 'At the foot of the dunes', label: 'by the dunes', why: 'it stays dry every year' },
  log: { z: 50, eggs: 10, hatch: 0.88, needs: 0.64, name: 'Behind the driftwood', label: 'behind the driftwood', why: 'out of the wind, with crabs nearby' },
  beach: { z: 46, eggs: 16, hatch: 0.83, needs: 0.55, name: 'On the open beach', label: 'on the open beach', why: 'the sand is soft, and the spring tide comes near' },
  low: { z: 40, eggs: 26, hatch: 0.71, needs: 0, name: 'Above the tide line', label: 'above the tide line', why: 'a short crawl saves her strength for eggs, but the sea may take some' },
};
const EFFORT = 20, DEPTH = 0.25; // eggs, and the share that hatches, for each whole measure of strength she lacks
export const SITE_IDS = Object.keys(SITES);

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const FATHER = { swift: 'The swift one', strong: 'The old giant', golden: 'The golden one', diver: 'The deep diver', rover: 'The wanderer', gentle: 'The gentle one' };

// what she lacks for the way up there, and what that leaves of the eggs and of the depth
export const lacks = (site, energy = 1) => Math.max(0, (SITES[site] || SITES.dunes).needs - clamp(energy, 0, 1));
export const safeAt = (site, energy) => (SITES[site] || SITES.dunes).hatch - DEPTH * lacks(site, energy);
// and in whole eggs: what the place gives her tonight, the way up there taken off. The one number that the dots show before she digs and that the sum tells after it
// (the card had one and a half of five dots, and then the sum said ten eggs more, and three lines further down three less)
export const givesOf = (site, energy) => SITES[site].eggs - Math.round(EFFORT * lacks(site, energy));
// the same for the eye: [eggs, safe], 0.5 to 5 in halves, one dot for every five eggs. What the five places are for her tonight, not what they are for anybody
const half = (v) => clamp(Math.round(v * 2) / 2, 0.5, 5);
export const dotsOf = (site, energy) => [half(givesOf(site, energy) / 5), half(1 + ((safeAt(site, energy) - 0.71) / 0.255) * 4)];
// the place that brings most of hers into the sun tonight, for a mother in the middle
export const bestFor = (energy) => { const n = (k) => (114 + 10 * clamp(energy, 0, 1) - 6 + givesOf(k, energy)) * safeAt(k, energy); return SITE_IDS.reduce((a, b) => (n(b) > n(a) ? b : a)); };
// how she is after the way in, in one line, and the name of the card that suits her ("halfway up" stood on none of them)
export const strengthOf = (energy) => `${energy < 0.45 ? 'She is tired tonight' : energy < 0.74 ? 'She has some strength left' : 'She is strong tonight'}. Best for her: ${SITES[bestFor(energy)].name}`;

// plastic: the first two pieces cost nothing, then three eggs each, twelve at most
export const plasticCost = (n) => Math.min(12, 3 * Math.max(0, Math.floor(n || 0) - 2));

// facts: { meals, plastic, father (eggs), sire, dance 0..1, led 0..1, energy 0..1, site }. What nobody has told yet counts nothing.
// Gives every part as { key, say, n }, in the order in which they are told. They add up to the number, always
export function reasons(f = {}) {
  const out = [], add = (key, say, n) => { n = Math.round(n); if (n) out.push({ key, say, n }); return n; };
  let sum = BASE;
  const food = Math.round(clamp(((f.meals ?? 22) - 22) * 0.6, -6, 9));
  sum += add('food', food > 0 ? 'Well fed' : 'She went hungry', food);
  sum += add('mate', FATHER[f.sire] || 'Their father', clamp(f.father || 0, -4, 8));
  sum += add('dance', 'They moved as one', 8 * clamp(f.dance || 0, 0, 1));
  sum += add('led', 'She led them well', 4 * clamp(f.led || 0, 0, 1));
  const ride = Math.round(10 * clamp(f.energy ?? 0.4, 0, 1) - 4);
  sum += add('energy', ride > 0 ? 'She rode the waves in' : 'The waves wore her out', ride);
  sum += add('plastic', 'Plastic in her belly', -plasticCost(f.plastic));
  if (sum < LEAST) sum += add('least', 'Even a tired mother lays this many', LEAST - sum);
  if (sum > MOST) sum += add('most', 'No mother carries more', MOST - sum);
  const S = SITES[f.site]; if (S) { const e = f.energy ?? 0.4, n = givesOf(f.site, e); add('site', n < S.eggs ? `${S.name} \u00b7 a long climb` : S.name, n); }
  return out;
}
export const eggsOf = (f) => reasons(f).reduce((a, r) => a + r.n, BASE);
// how many come out of the sand (live: a little more from the gentle father)
export const hatchOf = (eggs, site, live = 1, energy = 1) => Math.round(eggs * Math.min(0.98, safeAt(site, energy) * live));
// how many of them crawl beside her daughter in the daughter's own first hour
export const clutchOf = (site, plastic) => clamp(Math.round(48 * (SITES[site] || SITES.dunes).hatch) - Math.round(plasticCost(plastic) * 2 / 3), 24, 48);

// the five places on the beach, the same for whoever knows the seed and where she herself was born: hers in the middle, the others in an
// order drawn from the seed
export const ROW = 19;
export function places(seed, natal) {
  const rest = SITE_IDS.filter((id) => id !== natal), at = [-2, -1, 1, 2]; let s = (seed >>> 0) || 1;
  for (let i = rest.length - 1; i > 0; i--) { s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9) >>> 0; const j = (s >>> 8) % (i + 1); [rest[i], rest[j]] = [rest[j], rest[i]]; }
  return [{ id: natal, x: 0, z: SITES[natal].z }, ...rest.map((id, i) => ({ id, x: at[i] * ROW, z: SITES[id].z }))];
}
