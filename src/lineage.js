// What one life hands to the next. Three things a mother decides shape her daughter's first hour:
//   her mate      a swift young male or a big old one (the daughter is quicker, or harder to hold)
//   her nest      up by the dunes (every egg survives, a long crawl) or on the open beach
//                 (a short dash to the sea, but the spring tide takes part of the clutch)
//   her diet      every piece of plastic she swallowed costs eggs
// Kept in this browser only. A different species starts a new line.
const KEY = 'hatchling.lineage';

export const SITES = { dunes: { z: 58, label: 'by the dunes' }, beach: { z: 46, label: 'on the open beach' } };
export const SIRES = { swift: { label: 'swift', speed: 1.07, grit: 1 }, strong: { label: 'strong', speed: 1, grit: 1.4 } };

export function loadLineage() {
  try {
    const o = JSON.parse(localStorage.getItem(KEY) || 'null');
    return o && o.v === 1 && SITES[o.site] ? o : null;
  } catch (e) { return null; }
}
export function saveLineage(o) { try { localStorage.setItem(KEY, JSON.stringify({ v: 1, ...o })); } catch (e) { /* storage unavailable */ } }
export function clearLineage() { try { localStorage.removeItem(KEY); } catch (e) { /* storage unavailable */ } }

// how many of the clutch hatch and crawl beside her
export function clutchOf(site, plastic) {
  const base = site === 'beach' ? 30 : 44;
  return Math.max(16, base - 3 * Math.min(6, plastic || 0));
}

export function describe(l) {
  if (!l) return '';
  const sire = SIRES[l.sire] ? `${SIRES[l.sire].label} like her father` : '';
  return [`Daughter of ${l.mother}`, `generation ${l.gen + 1}`, `a nest ${SITES[l.site].label}`, sire].filter(Boolean).join(' · ');
}
