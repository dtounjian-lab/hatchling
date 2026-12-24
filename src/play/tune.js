// The numbers of the games for two, in one place, so they can be changed after somebody has played them.
// (each game reads its own block)

export const RACE = {
  laps: 2,
  // ---- the water. She swims her own 8 a second in it, and it carries her on top of that
  flow: 4.8, // how fast the river runs (8 + 4.8 = 1.6 times her pace)
  cutFlow: 5.1, // ... and the short stream, squeezed through the arch, so quicker
  clipFor: 2.6, clipSlow: 0.35, // clip its side and it lets go of her for so long, and leaves her this much of her own speed
  core: 0.86, bank: 1.16, // full strength up to here (1 is the bank), none at all from there out
  throwOut: 0.2, // in a bend it pushes toward the outer bank: more makes the bends harder
  cushion: 1.1, // how hard the bank itself leans her back in, units a second
  drawIn: 1.8, // and just outside it, how hard the water draws her back
  // ---- the help. None of it swims for her, all of it can be fought
  turn: 0.7, // how much of the river's own turning her head follows by itself (1: all of it)
  straighten: 0.45, // and how readily she settles along it, a second
  level: 1.1, // the same up and down
  depth: 2.4, // the pull back to the middle depth, units a second at the edge
  // ---- out of the river
  outSay: 1.0, // seconds outside before it is said, with an arrow back
  // ---- the wake
  wakeFrom: 1.2, wakeTo: 11, // how far behind her its use begins and ends
  wakeWide: 1.25, wakeOpen: 0.1, // its half width at her tail, and how much wider for every unit behind
  wakePull: 1.1, // it draws the follower along by this much a second
  wakeFill: 1.6, wakeLeak: 5, // seconds to fill the ring, and to lose it again outside the wake
  sling: 6.6, slingFor: 1.15, slingNear: 14, // how much faster she is flung, for how long, and how near the other must be to use it
  // ---- the sidestep and the bump. Shift in the river goes sideways, and gives nothing along it
  side: 4.2, sideFor: 0.42, sideRest: 2.2, // how far, how long it takes, how long until the next
  bumpNear: 2.1, bumpPush: 3.2, bumpFor: 0.38, bumpBack: 0.9, // touching distance, how far it moves the other, in how long, and the one who did it
  // ---- the squid
  squidTake: 1.75, squidBack: 9, // touching distance, and seconds until another stands in its place
  inkFor: 4, inkWide: 2.5, inkBlind: 2, inkAfter: 0.25, // how long the cloud hangs, how wide it is, how long it stays on the lens, and how old it must be
  // ---- nobody is ever out of it: so much farther behind, so much faster the river
  behind: [[7, 0], [15, 0.1], [30, 0.2]],
  // ---- the end
  last: 100, // the last stretch, with the heartbeat
  waitSecond: 12, // how long the first one home waits for the other
  // ---- alone
  pace: 0.5, // how well the pace turtle of the very first run swims (0 to 1)
  medals: [82, 76, 71], // shell, silver, gold, in seconds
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
  // ---- the place. x runs along the line she leaps, y up, z toward the beach; all measured from the middle of the leap
  pool: [-88, -473], // a clear pool among the rafts of golden weed, 16 to 18 deep
  start: [-19, -1.7], // where a leaper is put at the start of a turn (x, y)
  ring: [-12, -9], ringR: 2.3, ringTilt: 0.75, // the ring: where, how wide, how far it leans over (radians)
  reach: 3.1, // how near the middle of the ring she has to pass
  path: [[-18, -2.2], [-15, -5.6], [-12, -9], [-8.6, -11.1], [-5.6, -10.2], [-4.1, -7], [-3.6, -3.4], [-3.5, -0.4]], // the line of light
  marker: [-2.6, -9.5], // the pelicans' piles (x, z)
  seat: [4.6, -7.6], slide: 3.6, slideSpeed: 5, // the front row (x, z), how far along it one may drift, how fast
  // ---- a turn
  dive: 14, grace: 3, // seconds to be in the air, and how many more for somebody already through the ring
  call: 4, // seconds to call the last leap before it is called for you
  look: 1.05, // seconds the splash is looked at before any board turns
  vote: 3.6, // seconds after the splash to hold up a score
  show: 2.8, showLong: 3.9, // how long the boards stay up; longer when somebody has been caught
  // ---- in the air
  g: 9.4, // how fast she falls (the free sea has 15: here there is time to do something)
  hang: 0.62, // at the very top it pulls this much as hard: she hangs there a moment
  from: [6.2, 14.6], up: [7.4, 14.2], // speed upward as she meets the surface, and what it is made into
  across: [1.6, 3.7], // least and most she travels sideways, units a second
  tuck: 8.8, // turning, tucked (radians a second: a turn in 0.7 s)
  turn: 3.2, // turning, open, with W or S held
  level: 1.0, // turning, open, left alone: she noses round into her own fall
  // ---- the judges
  high: [2.8, 10], // a leap this high gets the first pelican's 1, this high her 10
  turns: [2, 6, 9, 10], // the second pelican: none, one, two, three flips
  clean: 11, flat: 78, // the third: degrees between her body and her fall for a 10, and for a 1
  flop: [48, 132], // between these she is flat on the water
  near: 3, // a score further than this from the pelicans' average is thrown out
  soakR: 6, soak: 3, // a flop this near somebody soaks them, and pays this
  // ---- the heckle: which fish stands in for a mullet and how big, how far out it jumps, how high it goes, seconds till it
  // crosses her way, how near is a hit, and how hard that spins her. (sent as she tops out, it meets her on the way down)
  mullet: { kind: 'tarpon', scale: 0.62, before: 5.5, high: 5.1, cross: 0.72, hit: 1.6, kick: 7 },
  solo: [12, 18, 24], // what the pelicans want to see, alone, out of 30
};

export const HIDE = {
};
