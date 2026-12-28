// What one life hands to the next. Three things a mother decides shape her daughter's first hour:
//   her mate      one of six (the daughter is quicker, harder to hold, dives longer, turns quicker, or has more sisters)
//   her nest      one of five places: more eggs in the low ones, more of them safe in the high ones
//   her diet      plastic: the first two pieces cost nothing, then three eggs each, twelve at most
// Kept in this browser only. A different species starts a new line.
const KEY = 'hatchling.lineage';

export { SITES, clutchOf, plasticCost } from './play/clutch.js'; // (five places, how many eggs and why)
import { SITES } from './play/clutch.js';
// What a father gives (creatures/suitors.js shows them, chapters/mate.js lets her choose). speed, grit, turn: shares of the plain one. dive: how much longer a
// breath lasts. eggs: how many more or fewer she lays. live: how much larger a share of them hatches
export const SIRES = {
  swift: { label: 'swift', speed: 1.07, grit: 1, dive: 1, turn: 1, eggs: 0, live: 1, told: 'Their father was the swift one: they will be quick' },
  strong: { label: 'strong', speed: 1, grit: 1.4, dive: 1, turn: 1, eggs: -4, live: 1, told: 'Their father was the old giant: they will be hard to hold' },
  golden: { label: 'golden', speed: 1, grit: 1, dive: 1, turn: 1, eggs: 8, live: 1, told: 'Their father was the golden one: she never laid so many' },
  diver: { label: 'at home in the deep', speed: 1, grit: 1, dive: 1.25, turn: 1, eggs: 2, live: 1, told: 'Their father was the deep diver: they will hold their breath longest' },
  rover: { label: 'nimble', speed: 1, grit: 1, dive: 1, turn: 1.15, eggs: 3, live: 1, told: 'Their father was the wanderer: they will turn the quickest' },
  gentle: { label: 'gentle', speed: 1, grit: 1, dive: 1, turn: 1, eggs: 4, live: 1.06, told: 'Their father was the gentle one: more of them came out of the sand' },
};
// what her own father gave her: more breath, or a quicker turn (the speed and the grip are asked for where they count). Not in the games, where both are the same turtle
export function bear(P, sire) {
  P.trait = { speed: sire ? sire.speed : 1, grit: sire ? sire.grit : 1, dive: sire ? sire.dive : 1, turn: sire ? sire.turn : 1 }; if (P.born) return; P.born = true;
  for (const [key, of] of [['breathCap', 'dive'], ['turnRate', 'turn']]) { const { get } = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(P), key); Object.defineProperty(P, key, { configurable: true, get() { return get.call(this) * (this.fair ? 1 : this.trait[of] || 1); } }); }
}

export function loadLineage() {
  try {
    const o = JSON.parse(localStorage.getItem(KEY) || 'null');
    return o && o.v === 1 && SITES[o.site] ? o : null;
  } catch (e) { return null; }
}
export function saveLineage(o) { try { localStorage.setItem(KEY, JSON.stringify({ v: 1, ...o })); } catch (e) { /* storage unavailable */ } }
export function clearLineage() { try { localStorage.removeItem(KEY); } catch (e) { /* storage unavailable */ } }

// (dressed: she still wears what she was born with)
export function describe(l, dressed) {
  if (!l) return '';
  const sire = SIRES[l.sire] ? `${SIRES[l.sire].label} like her father` : '';
  return [`Daughter of ${l.mother}`, `generation ${l.gen + 1}`, `a nest ${SITES[l.site].label}`, sire, dressed && l.shellNote].filter(Boolean).map((t) => t.replace(/ (\S+)$/, '\u00a0$1')).join('\u00a0· '); // (the dot stays with the words before it: no line begins with one)
}
