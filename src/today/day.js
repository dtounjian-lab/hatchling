// Today: which day it is, which three missions the day holds, and the words for them.
// Everything here is a plain function of the date, so everyone gets the same three on the same day
// (in a room the host's date is the room's date: see today.js).
import { mulberry32 } from '../core/util.js';

export const TODAY = 8; // the outing's place after the eight chapters of a life (it is not one of them)

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const p2 = (n) => String(n).padStart(2, '0');
// the player's own calendar day, as 2026-12-24
export function dayKey(d = new Date()) { return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`; }
export function validDay(key) {
  if (typeof key !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(key)) return false;
  const [y, m, d] = key.split('-').map(Number), t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d && y > 2000 && y < 2200;
}
// days since 1970, for a calendar day (no time zone in it: the key is the day)
export function dayNumber(key) { const [y, m, d] = key.split('-').map(Number); return Math.round(Date.UTC(y, m - 1, d) / 86400000); }
// "Thursday 24 December"
export function dateLabel(key) {
  const [y, m, d] = key.split('-').map(Number), t = new Date(Date.UTC(y, m - 1, d));
  return `${WEEKDAYS[t.getUTCDay()]} ${d} ${MONTHS[m - 1]}`;
}
export function hash(n) { let a = (n ^ 0x9e3779b9) >>> 0; a = Math.imul(a ^ (a >>> 16), 0x85ebca6b); a = Math.imul(a ^ (a >>> 13), 0xc2b2ae35); return (a ^ (a >>> 16)) >>> 0; }
// a random stream that belongs to one day and one purpose
export function dayRandom(key, salt = 0) { return mulberry32(hash(dayNumber(key) * 131 + salt * 7919 + 17)); }
export function shuffled(arr, r) { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

export const MISSION_IDS = ['find', 'tune', 'run', 'ridley', 'portrait', 'breakfast'];
// name: the short name on the card. praise: the line under a fresh stamp.
export const MISSIONS = {
  find: { name: 'Something from the freighter', praise: 'A century under the Gulf, and it still shines' },
  tune: { name: 'A tune for the trench', praise: 'The trench sang it back' },
  run: { name: 'The reef run', praise: 'The whole reef, end to end' },
  ridley: { name: 'Free the ridley', praise: 'Free, and in a hurry to show it' },
  portrait: { name: 'A portrait', praise: 'One for the scrapbook' },
  breakfast: { name: 'Breakfast', praise: 'A full belly and the whole day ahead' },
};

// Three a day. The six are dealt out over each pair of days (a new deal every pair), so two days running
// never repeat a mission and every mission comes round within two days of an even one.
export function missionsFor(key) {
  const n = dayNumber(key), pair = Math.floor(n / 2), half = ((n % 2) + 2) % 2;
  const deal = shuffled(MISSION_IDS, mulberry32(hash(pair * 2654435761 + 99)));
  return deal.slice(half * 3, half * 3 + 3);
}

// ---------------------------------------------------------------- what each mission is about today
// the small things the freighter gives up, one a day (the models are in relics.js)
export const FINDS = [
  { id: 'bell', name: "the cook's bell" }, { id: 'lantern', name: 'a signal lantern' }, { id: 'bottle', name: 'a bottle of lime juice, still corked' },
  { id: 'compass', name: "the mate's compass" }, { id: 'cup', name: 'a tin cup' },
];
// where a hiding place is, said the way the card says it (wreck.json's treasure names)
export const FIND_WHERE = {
  behind_the_boiler: 'behind the one boiler still on its seat', engine_flywheel: 'at the foot of the great engine', shaft_well: 'down the well where the shaft ran',
  steering_gear: 'beside the steering gear, under the counter', last_cabin: 'in the last cabin, the one torn open to the sea', chart_table: 'under the chart table, behind the bridge',
  ships_wheel: 'at the wheel, where the helmsman stood', deckhouse_locker: 'in the little house on the stern', coal_pile: 'in the spilled coal of the stokehold',
  barrel_hold_1: 'among the barrels of the forward hold', cable_coil: 'in the coil of cable in the forward hold', gallery_ledge: 'on the gallery over the forward hold',
  lumber_tangle: 'under the lumber in the after hold', chain_locker: 'where the anchor chain sleeps', forecastle_bunk: 'in a bunk in the forecastle',
};
// animals for the portrait: ones that are always somewhere to be found, and where (portrait.js finds them)
export const SUBJECTS = [
  { id: 'manatee', name: 'a manatee', where: 'They graze the seagrass, in toward the beach', r: 2.6, fill: 0.2 },
  { id: 'cannonball', name: 'a cannonball jellyfish', where: 'Round and golden, drifting in mid water over the reef', r: 0.34, fill: 0.15 },
  { id: 'moon', name: 'a moon jellyfish', where: 'The trench is a river of them', r: 0.42, fill: 0.15 },
  { id: 'sergeant_major', name: 'a sergeant major', where: 'Small striped fish that keep to the tops of the ledges', r: 0.26, fill: 0.07, school: true },
  { id: 'southern_stingray', name: 'a southern stingray', where: 'They rest on the sand between the ledges', r: 1.3, fill: 0.18 },
  { id: 'nurse', name: 'a nurse shark', where: 'Asleep on the sand, at the foot of a ledge', r: 2.2, fill: 0.2 },
  { id: 'spadefish', name: 'an Atlantic spadefish', where: 'A slow wheel of them turns over the reef', r: 0.42, fill: 0.09, school: true },
];

// good Gulf names for the hatchlings that tag along (followers.js)
export const NAMES = ['Coquina', 'Pip', 'Scute', 'Wrack', 'Marlin', 'Biscuit', 'Sandy', 'Kemp', 'Junonia', 'Whelk'];

// one scale for everything that rings in the trench and the wreck (the same notes as wreckHunt.js)
export const NOTE_COLORS = ['#7fe0ff', '#9dffc8', '#ffe59a', '#ffb07a', '#e59aff'];
export const NOTE_NAMES = ['low', 'soft', 'middle', 'bright', 'high'];
