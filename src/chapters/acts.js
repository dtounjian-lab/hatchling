// What the player is told about chapters. Inside, a life has eight parts with ids 0 to 7 (8 is the day at sea), and those stay as they are:
// they are in saves, in ?ch=, in the room's shared `ch` and in every packet of the world. What is SHOWN is fewer and longer chapters:
// the egg, the beach and the first swim are one.
export const ACTS = [
  { num: 'Chapter I', title: 'Hatching', ids: [0, 1, 2] },
  { num: 'Chapter II', title: 'Growing Up', ids: [3] },
  { num: 'Chapter III', title: 'The Gathering', ids: [4, 5] },
  { num: 'Chapter IV', title: 'The Journey Home', ids: [6, 7] },
];
export const actOf = (id) => ACTS.findIndex((a) => a.ids.includes(id)); // (-1: no part of a life)
export const firstOf = (id) => { const a = ACTS[actOf(id)]; return a ? a.ids[0] : id; }; // the part this chapter begins with
export const opens = (id) => { const a = ACTS[actOf(id)]; return !a || a.ids[0] === id; }; // does a new chapter begin here, with a card?
export const label = (id, fallback = '') => { const a = ACTS[actOf(id)]; return a ? `${a.num.replace('Chapter ', '')}  ·  ${a.title}` : fallback; }; // for the corner of the screen
export const card = (id, fallback = '') => { const a = ACTS[actOf(id)]; return a ? `${a.num} · ${a.title}` : fallback; }; // for a button
