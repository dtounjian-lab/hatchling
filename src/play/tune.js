// The numbers of the games for two, in one place, so they can be changed after somebody has played them.
// (each game reads its own block)

export const RACE = {
};

export const KEEP = {
  // ---- the pool and the round
  x: -23, z: -282, r: 34, // a bowl of sand and low coral between the arch and the plume field, about 12 deep
  roof: 1.9, // how far under the surface she is kept, so the lens stays under water with her
  goal: 20, // seconds of holding that win
  time: 90, // seconds a round lasts at most
  apart: 21, // how far from the middle the two of them start
  // ---- the hunter
  dashRest: 2.3, // seconds between two dashes
  reach: 1.3, // how near her beak has to come to the other one's body, or to the kelp
  reachDash: 1.75, // the same in a dash: it is meant to land
  meet: 3.4, // a dash that comes this near to a roll has met it, and goes tumbling past
  attack: 0.95, // seconds a dash counts as an attack
  tumble: 1.5, // seconds of head over heels
  daze: 1.05, // how many of those the turtle is out of the player's hands
  wake: 1.1, wakeFar: 14, // behind whoever has it the water carries her along: how much faster, and from how far. Without it she would only ever gain in a dash
  wakeMore: 0.07, // ... and this much more for whoever is eight seconds behind
  // ---- the one who has it
  safe: 0.5, // seconds a roll lasts, when nobody can touch her
  rollRest: 4, // seconds until the next one...
  rollWon: 1.9, // ... and after one that beat a dash: a good roll is paid back
  rollSide: 15, // how hard a roll throws her sideways...
  rollUp: 7, // ... and up or down
  tug: 0.36, // seconds the kelp is stretched between two before it goes over. A roll in that time still saves it (a dash from close by takes a quarter of a second to land: nobody can answer that without this)
  peace: 1, // seconds after a grab in which nobody can take it
  back: 2.2, // seconds before the one who was robbed may take it back
  burst: 1, burstBy: 1.2, // the start a new holder gets: seconds, and how much quicker
  afterMiss: 2, // seconds before she can dash again when she has sailed past
  afterLoss: 1.5, // seconds before the robbed one can dash
  // ---- the pod
  patience: 6.5, // seconds one turtle may hold it before a dolphin calls (it arrives about two seconds later)
  pickOn: 0.6, pickMost: 4, // they lose patience sooner with whoever is ahead: seconds less for every second of lead, and at most
  warn: 1.2, // seconds of clicking before it sets off
  come: 12.5, comeMore: 1.6, // its pace, and how much faster every time it was rolled away
  comeTurn: 1.7, // how sharply it can turn on its way (radians a second)
  bite: 2.0, // how near its beak has to come
  play: [3, 5], // seconds the pod tosses it about before it lets go
  first: 4.5, // the same at the start of a round
  podPeace: 1.6, // seconds in which nobody can take it back from them
  shy: 7.5, // with a turtle this near, the one who has it tosses it to another at once: piggy in the middle
  toss: 17, // how fast it flies between two of them
  dropPeace: 0.7, // when they let it go in the middle: seconds before anyone can take it, so that both can get there
  careful: 3.4, // seconds they are careful with it, before they begin to show off
  careless: 1.3, // seconds of showing off after a catch: slow, belly up, there for the taking
  lazy: 5, wary: 12.5, // its pace showing off, and with a turtle on its tail
  help: 10, // how far from the middle, toward the one who is behind, it is let go
  // ---- alone: they take turns
  solo: { gap: [2.7, 1.1], pace: [11.5, 15.5], warn: [1.0, 0.65], turn: 1.5, first: 2.4, most: 180 }, // (from an empty bar to a full one), most: when they stop playing
  // ---- what it looks like
  lens: 1.42, lensHunt: 1.12, // how far back the lens stands behind the one who has it (she must see who is after her), and behind the hunter
  near: 5, // seconds short of the goal at which hearts begin to beat
};

export const BREACH = {
};

export const HIDE = {
};
