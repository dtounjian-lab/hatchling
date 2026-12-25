// The numbers of the games for two, in one place, so they can be changed after somebody has played them.
// (each game reads its own block)

export const RACE = {
  laps: 2,
  // ---- the water. She swims her own 8 a second in it, and it carries her on top of that
  flow: 4.8, // how fast the river runs (8 + 4.8 = 1.6 times her pace)
  cutFlow: 5.1, // ... and the short stream, squeezed through the arch, so quicker
  drift: 0.6, // ... and it carries whoever is not swimming only this much as well
  quick: 1, quickWide: 1.2, // a band of brighter, quicker water winds down it: so much faster in it, and how far to either side of its middle that is felt in full
  clipFor: 2.6, clipSlow: 0.35, // clip its side and it lets go of her for so long, and leaves her this much of her own speed
  core: 0.86, bank: 1.16, // full strength up to here (1 is the bank), none at all from there out
  throwOut: 0.2, // in a bend it pushes toward the outer bank: more makes the bends harder
  cushion: 1.1, // how hard the bank itself leans her back in, units a second
  drawIn: 1.8, // and just outside it, how hard the water draws her back
  leash: 11, // far outside harder than she can swim, so nobody cuts across the garden
  lostFor: 5, // seconds far outside before the river simply takes her back
  hold: 0.84, // a sidestep or a fling never carries her past here by itself (1 is the bank). A shove does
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
  ringKeep: 0.6, ringOnly: 1, // a full ring stays full so long after the wake is lost, and E lets no squid go until so long after it was full
  sling: 6.6, slingFor: 1.15, slingNear: 14, // how much faster she is flung, for how long, and how near the other must be to use it
  // ---- the sidestep and the bump. Shift in the river goes sideways, and gives nothing along it
  side: 4.2, sideFor: 0.42, sideRest: 2.2, // how far, how long it takes, how long until the next
  bumpNear: 2.1, bumpPush: 3.2, bumpFor: 0.38, bumpBack: 0.9, // touching distance, how far it moves the other, in how long, and the one who did it
  // ---- the squid
  squidTake: 1.75, squidBack: 9, // touching distance, and seconds until another stands in its place
  inkFor: 4, inkWide: 2.5, inkBlind: 2, // how long the cloud hangs, how wide it is, how long it stays on the lens
  inkReach: 9, inkLane: 4, // it finds whoever is this close behind (two units are a length), and no farther to the side than this
  // ---- nobody is ever out of it: so much farther behind, so much faster the river
  behind: [[5, 0], [13, 0.11], [30, 0.22]],
  // ---- the end
  last: 100, // the last stretch, with the heartbeat
  waitSecond: 10, waitFar: 4, waitStopped: 2.5, // how long the first one home waits for the other: one who can make it, one who cannot, one who has stopped
  stopPace: 5, stopSay: 4, // slower than this for so many seconds, and she has stopped
  // ---- alone
  pace: 0.5, // how well the pace turtle of the very first run swims (0 to 1)
  medals: [80, 74, 68.5], // shell, silver, gold, in seconds
};

export const KEEP = {
  // ---- the pool and the round
  x: -23, z: -282, r: 34, // a bowl of sand and low coral between the arch and the plume field, about 12 deep
  roof: 1.9, // how far under the surface she is kept, so the lens stays under water with her
  goal: 20, // seconds of holding that win
  time: 75, // seconds a round lasts at most (with the dull part gone most are over sooner, and the last twenty have to be reached now and then)
  apart: 21, // how far from the middle the two of them start
  last: 20, // the last seconds of a round count double, so that whoever has it then can still win...
  more: 12, // ... and time does not run out on whoever is behind and has it: seconds it may go on at most
  floor: 2.3, // how far over the sand she is kept: with less, the lens behind her has no room and shows only her shell
  // ---- the hunter
  dashRest: 2.2, // seconds between two dashes
  dashPace: 14.5, // how fast a dash is (the everyday one reaches 17: nobody saw that coming)
  bend: 3.4, bendSide: 0.8, // how quickly a dash bends toward the kelp, up or down and sideways (radians a second): she aims left and right, the water sees to the height
  aimUp: 1.0, aimSide: 0.42, // how far off her nose it may be for a dash to be worth it, up or down and sideways (radians)
  reach: 1.3, // how near her beak has to come to the other one's body, or to the kelp
  reachDash: 1.75, // the same in a dash: it is meant to land
  meet: 3.4, // a dash that comes this near to a roll has met it, and goes tumbling past
  attack: 0.95, // seconds a dash counts as an attack
  tumble: 1.5, // seconds of head over heels
  daze: 1.05, // how many of those the turtle is out of the player's hands
  wake: 1.1, wakeFar: 14, // behind whoever has it the water carries her along: how much faster, and from how far. Without it she would only ever gain in a dash
  wakeMore: 0.1, // ... and this much more for whoever is eight seconds behind
  // ---- the one who has it
  safe: 0.5, // seconds a roll lasts, when nobody can touch her
  rollRest: 4, // seconds until the next one...
  rollWon: 2.3, // ... and after one that beat a dash: a good roll is paid back
  rollSide: 15, // how hard a roll throws her sideways...
  rollUp: 7, // ... and up or down
  tug: 0.42, // seconds the kelp is stretched between two before it goes over. A roll in that time still saves it (a dash from close by takes a quarter of a second to land: nobody can answer that without this)
  peace: 1, // seconds after a grab in which nobody can take it
  back: 1.8, // seconds before the one who was robbed may take it back
  burst: 1, burstBy: 1.2, // the start a new holder gets: seconds, and how much quicker
  afterMiss: 2, // seconds before she can dash again when she has sailed past
  afterLoss: 1.5, // seconds before the robbed one can dash
  // ---- the pod
  patience: 4.5, // seconds one turtle may hold it before a dolphin calls (it arrives about two seconds later)
  pickOn: 0.6, pickMost: 4, // they lose patience sooner with whoever is ahead: seconds less for every second of lead, and at most
  warn: 1.8, // seconds of clicking before it sets off
  come: 12.5, comeMore: 1.6, // its pace, and how much faster every time it was rolled away
  comeTurn: 1.7, // how sharply it can turn on its way (radians a second)
  bite: 2.0, // how near its beak has to come
  play: [0.9, 1.5], // seconds the pod tosses it about before one of them brings it back: nobody has it meanwhile, and that is the dull part
  first: 3.2, // the same at the start of a round
  carry: 2.2, // seconds it may take over bringing it
  ahead: 9, // alone: how far before her nose it is brought
  mid: 17, // how far from the middle of the pool it is ever let go
  drift: [1.2, 1.5, 5.5], // loose, it drifts toward whoever is nearest: how fast at first, how much faster every second, and at most
  podPeace: 1.6, // seconds in which nobody can take it back from them
  shy: 7.5, // with a turtle this near, the one who has it tosses it to another at once: piggy in the middle
  toss: 17, // how fast it flies between two of them
  dropPeace: 0.5, // when they let it go: seconds before anyone can take it
  careful: 3.4, // seconds they are careful with it, before they begin to show off
  careless: 1.3, // seconds of showing off after a catch: slow, belly up, there for the taking
  lazy: 5, wary: 12.5, // its pace showing off, and with a turtle on its tail
  help: 0.15, // how much nearer to the one who is behind it is let go (a share of the way between the two)
  // ---- alone: they take turns
  solo: { gap: [1.4, 0.5], pace: [12, 15.5], warn: [1.5, 1.1], turn: 1.8, first: 1.4, most: 180 }, // (from an empty bar to a full one), most: when they stop playing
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
  aim: -0.45, // how far down she looks to begin with (radians): the ring is in the picture
  dive: 14, grace: 20, // seconds to be through the ring, and then to be in the air (only for somebody who has gone to make tea)
  past: 1.2, top: 0.5, // missed: this far beyond the reach of the ring, or this many seconds at the surface without it. once a turn she is put back
  call: 6, // seconds to call the last leap before it is called for you. (the leaper's clock waits for it)
  look: 1.05, // seconds the splash is looked at before any board turns
  vote: 3.6, // seconds after the splash to hold up a score
  show: 2.8, showLong: 3.9, // how long the boards stay up; longer when somebody has been caught
  // ---- in the air
  g: 9.4, // how fast she falls (the free sea has 15: here there is time to do something)
  hang: 0.62, // at the very top it pulls this much as hard: she hangs there a moment
  from: [6.2, 14.6], up: [7.4, 14.6], // speed upward as she meets the surface, and what it is made into
  across: [1.6, 3.7], // least and most she travels sideways, units a second
  dash: 4.6, low: 4.6, // how deep she is when the word to dash comes up, and a leap so low that she is told why
  fresh: [0.08, 0.66], stale: 0.45, // seconds between her dash and the surface: all of it counts up to the first, and only this much from the second on
  tuck: 8.8, // turning, tucked (radians a second: a turn in 0.7 s)
  turn: 3.2, // turning, open, with W or S held
  level: 1.0, // turning, open, left alone: she noses round into her own fall
  // ---- the judges
  high: [2.8, 10], // a leap this high gets the first pelican's 1, this high her 10
  turns: [2, 5, 7, 9, 10], four: 8, // the second pelican: none, one, two, three, four flips; and what four and a clean entry pay on top
  clean: 11, flat: 78, // the third: degrees between her body and her fall for a 10, and for a 1
  flop: [48, 132], // between these she is flat on the water
  near: 4, most: 10, // a score further than this from the pelicans' average is thrown out; the most a robbed leaper gets for it
  soakR: 6, soak: 3, // a flop this near somebody soaks them, and pays this
  // ---- the heckle: which fish stands in for a mullet and how big, how far out it jumps, seconds till it crosses her way, the
  // lowest and highest it goes for, how near is a hit. it flies at the height she has when it is sent, so: just before the top.
  // a hit throws her back the way she came (kick) and for a moment she can neither tuck nor steer (daze): about a flip, or a clean entry
  mullet: { kind: 'tarpon', scale: 0.62, before: 5.5, cross: 0.72, from: 1.4, to: 9, hit: 1.25, kick: 7, daze: 0.75, see: 7 },
  solo: [12, 18, 24], // what the pelicans want to see, alone, out of 30
};

export const HIDE = {
  at: [2, -126], radius: 26, // the patch: open sand with reef on three sides
  hide: 10, ready: 2, // seconds to find a disguise while the other keeps her eyes shut. Whoever has one and holds still this long is ready: it begins
  seek: 70, // seconds to be found in, each way
  show: 4.2, dark: 1, // the reveal, then the lights out while everything is scattered afresh
  extras: 24, // things standing about. Whoever hides crawls under one of them
  taps: 5, soloTaps: 6, dizzy: 1.5,
  reach: 7, // how near a turtle has to be to tap a thing
  become: 3.4, // how near she has to be to become one
  scuttle: 3.3, // how fast a coral runs
  pass: 5, passOut: 7.5, bank: 3, // swum past within `pass` and gone again beyond `passOut`: so many seconds banked
  giggle: [8, 20, 31, 41, 50, 58, 65], loud: [0.25, 1.25], // when the hider giggles (seconds), and how big the first and the last one is
  dare: { first: 3, rest: 4, far: [5, 10], shy: 4.5, lasts: 15, pay: [[9, 4], [15, 3], [99, 2]] }, // a light laid `far` away, on the seeker's side: settle on it and it pays, the more the nearer the seeker was
  cramp: 26, crampFor: 4, away: 5, // so long in one spot, then so long to get `away` from it, or it pops off
  soloGiggle: [15, 8], // seconds between two giggles of one octopus, at first and at the end
  solo: 100, octopi: 3, // alone: the clock, and how many of them there are
  // where a thing may stand: clear sand, x and z in turn (both windows draw the same ones from it)
  sites: [5.2,-147.4,20.5,-113.7,-2.8,-118.5,-0.1,-148.7,-0.9,-137.1,5.3,-115.9,-4.8,-134.8,5.9,-123.2,21.0,-122.2,-10.2,-139.2,-7.4,-127.7,12.4,-133.3,10.9,-117.7,24.4,-129.1,-16.1,-139.2,11.3,-125.0,8.4,-108.8,-8.7,-119.3,-0.9,-129.1,-15.3,-119.9,5.5,-128.5,14.7,-112.6,7.5,-133.9,-1.6,-123.0,5.7,-138.4,-9.7,-131.8,-5.0,-146.9,-4.1,-140.4,19.8,-131.4,-14.0,-134.9,8.6,-143.9,18.2,-118.7,-12.5,-123.6,-6.2,-123.1,0.8,-115.6,4.0,-142.5,14.9,-128.3,8.9,-113.3,-0.7,-143.4,-9.0,-143.9,2.7,-132.3,15.8,-122.6,16.1,-136.2,1.7,-111.0,13.3,-108.4,19.8,-127.0,2.4,-120.5,23.3,-117.4,23.1,-134.7,9.8,-129.6,-4.8,-114.5],
  // ... and one place close beside each of those, for the first `pairs` of them
  beside: [2.9,-147.1,18.2,-112.6,-5.1,-118.2,1.0,-146.4,1.3,-136.3,5.7,-118.3,-4.1,-132.3,3.5,-124.2,23.1,-123.2,-8.8,-137.3,-5.2,-127.6,11.2,-135.5,9.4,-119.6,24.1,-126.7,-15.2,-141.4,9.8,-123.0,6.0,-107.7,-7.8,-117.0,0.8,-127.1,-14.3,-117.4,3.1,-127.3,15.5,-114.7,9.6,-135.3,-1.5,-125.4,3.6,-137.2,-7.5,-131.5,-4.3,-144.4,-6.0,-139.0,19.1,-133.7,-11.9,-135.6,10.6,-144.8,16.5,-116.9,-10.3,-124.5,-8.6,-123.2,0.6,-117.8,2.6,-144.3,16.5,-126.2,10.9,-112.4,0.0,-141.3,-10.9,-145.0,3.2,-134.4,14.9,-120.1,17.6,-134.5,4.3,-111.0,11.7,-110.3,21.9,-125.6,4.8,-119.2,21.8,-119.1,20.7,-134.9,8.6,-127.3,-6.0,-116.9], pairs: 7,
};

// ---- group 2: our own world. Each builder fills in its own block
export const SWEEP = {
  // ---- the place: a sandy hollow in the middle of the outer reef, ledges on three sides of it
  at: [35, -365], radius: 19.5, bed: -12.8, // bed: about how deep the sand lies
  // boulders: kind, x and z from the middle, how big, how high, which way they lie. The first is the one in the middle
  rocks: [['rock_c', -0.5, 0.5, 4.6, 4.6, 0.6], ['rock_a', -3.5, -11.5, 4.3, 3.6, 0.3], ['rock_c', 13, 1, 3.7, 3.8, 0.2], ['rock_a', -5, 12.5, 4.2, 3.4, 2.7],
    ['rock_c', -17, -8.5, 4.3, 4.4, 2.4], ['rock_a', 15.5, -14, 4.6, 4, 0.9], ['rock_c', 16, 13, 4, 4, 0.9], ['rock_a', -17.5, 11, 4.4, 3.8, 1.9], ['rock_c', 3.5, 19.5, 3.6, 3.4, 1.5]],
  // ---- the round
  time: 90, roof: -4.4, // seconds; nobody swims higher than this (the skiff's business is up there)
  nets: [[-11.5, 1.5], [7.5, -8.5], [5.5, 10]], stay: 30, move: 4.4, sign: 8, // where the hoop hangs (x, z), how long, seconds to haul it up, motor on and let it down, and how long before that the next place lights up
  shy: 1.35, // the triggerfish stays this much further off than the others may cut
  hoop: 2.5, netHigh: 4.2, reach: 3.1, zone: 10, // the hoop: how wide, how high over the sand, how near its middle counts as through. zone: nobody cuts within this of it
  // ---- the rubbish
  start: 22, every: 1.35, last: 80, // pieces lying about at the start, seconds from one new one to the next, and when the last one comes down
  low: 1.3, high: 4.2, fall: 3.2, // how high over the sand they hang, and how long one takes to sink there
  rare: [[17, 24], [43, 51], [66, 73]], // something silly comes down, once in each of these
  touch: 1.9, pull: 3.2, // how near is a touch, and from how far a piece leans toward her
  // ---- the tail
  most: 10, first: 2.3, gap: 1.25, sag: 0.95, // the longest it gets, how far back the first piece hangs, how far apart they are, how low they hang
  slower: 0.02, lens: 0.055, dashRest: 2.4, dashLoad: 0.07, // for each piece: how much slower she is, how far the lens draws back, how much longer until the next dash
  // ---- the cut
  safe: 2, reachCut: 1.6, reachKnot: 0.8, ahead: 2.2, flat: 0.6, // pieces that cannot be cut off, how near a dash has to pass the line and the knot, from how far it counts as going for the knot, and how much up and down counts
  loose: 0.7, spill: [1.4, 3.6], tangle: 1.5, tangled: 0.28, // seconds nobody can touch what came loose, how far it tumbles, how long the one who hit the knot is wound up, and how fast she is then
  // ---- alone: where they live (x, z), when each first comes, seconds between two tries, of warning, how fast, for how long they chase (each at the start and at the end)
  trigger: { homes: [[-8, -13], [11.5, 4.5]], first: [9, 26], gap: [9, 4.5], warn: [1.25, 0.8], pace: [10, 13.5], tire: 3.2, carry: 6.2, boop: 2.1, sulk: 9, size: 1.25 },
  // ---- what stays
  per: 60, // pieces carried off for each of the three changes
  meadow: 25, grass: 410, litter: 44, // how far the grass will reach, tufts of it (on High), and pieces of old litter that belong to the place itself
};

export const OCTOPUS = {
  x: 51.6, z: -141.2, yaw: 0.1, // where the jar stands, and which way he sits: on a small ledge, looking toward the shore
  start: 12.5, // how far before him the two of them begin
  // ---- the hats
  near: 13, far: 25, bucketFar: 23, // they lie between so far and so far from him, the bucket (it tells the most) always out here
  apart: 6.5, // and this far from each other
  take: 3.4, offer: 7.5, // how close to pick one up, and to hold it out to him
  carry: 0.9, // her pace with a hat in her beak
  // ---- the theft
  bump: 2.6, bumpFast: 3.2, // touching distance, and how fast she must be closing in for it to be a bump
  safe: 8, peace: 2, // no bumping this close to him, nor the same one twice in so many seconds
  bumpPush: 5, // how hard the one who is bumped is sent aside
  // ---- his patience
  nag: 75, // after so many seconds he begins to stare at the one he wants
  end: 210, // and after so many he gives up on them both
  greet: 14, greetRest: 40, // in the free sea: he lifts his hat to whoever comes this near, then not again for so many seconds
};

export const CRABS = {
  // ---- the way home, on the sand, from the hollow where they wait to the teapot (x, z)
  way: [[-36, -98], [-47, -109], [-58, -118], [-69, -130], [-77, -141], [-79.5, -150], [-82.2, -158.2], [-88, -164], [-93, -172], [-97, -183], [-101, -196]],
  rocks: [['rock_a', -87.6, -156.6, 6.4, 5.2, 0.4], ['rock_a', -76.6, -160.4, 6.2, 5.0, 2.1], ['rock_c', -83.0, -167.8, 6.6, 5.4, 3.9]], // the bend: which stone, where, how wide, how high, turned how
  tea: 90, // seconds until his tea is cold
  home: 3.8, // this close to the door is home
  size: 1.05, // how big he is on her back
  lens: -11, // degrees taken off the lens while he rides, so he is worth looking at
  // ---- her pace with him on her back, and without
  ride: 0.64, chase: 0.95,
  // ---- his nerve, 0 to 1. At 1 he lets go. All of these are so much a second
  easy: 2.8, // below this pace he settles (all out she makes about 5)
  fast: 0.3, // ... and at full pace it climbs by so much
  calm: 0.5, // lying still it falls by so much
  turnEasy: 0.7, turn: 0.75, // a turn quicker than this frightens him (radians a second), and by how much
  high: 3.8, highMore: 0.2, // he does not like heights: so far above the sand, and so much more for every unit higher
  dash: 1, // a dash throws him at once
  start: 0.12, back: 0.3, // his nerve at the beginning, and when he has been fetched
  // ---- off, and on again
  scoop: 2.7, safe: 3.5, ring: 1.9, // how near to scoop him up, how long he cannot be thrown again by a bump, and how wide he runs
  // ---- what lies in wait (s: so far along the way)
  flow: { from: 17, to: 33, side: 1, push: 2.4, nerve: 0.07 }, // the current: how hard it pushes, and how little he likes it
  ray: { s: 48, r: 15, every: 13, first: 6, low: 3.6, near: 7.5, nerve: 0.42 }, // the manta's circle, how long it takes, when she first comes over, how low; how near is near; swimming fast under her costs so much
  shark: { s: 97, off: 1.7, lie: 0.32, hear: 6, loud: 3.4, nerve: 0.55 }, // the nurse shark asleep: she hears whoever is this close and faster than this
  // ---- the two of them
  bump: 2.7, bumpFast: 1.6, bumpCost: 0.22, // touching distance, how fast she must close in, and what it costs the nerve of her own
};

export const WHALE = {
  size: 3.6, // units to one of his meters: 43 from nose to flukes. (the whale of the open Gulf is 25)
  // ---- the itches. he swims along the top of the drop-off, the slope to his right and the open Gulf to his left
  at: [-46, -18.5, -742], head: 1.5, sway: 0.26, cruise: 2.1, // where he is at "go", which way he heads (radians, 1.57 is north), how far he wanders off it, how fast he swims
  beside: 1.75, // how far from his side the two of them wait (in his meters)
  pad: 0.85, lensPad: 0.9, // how near his skin a turtle's middle may come, and the lens
  first: 1.0, spots: [-1.9, -0.9, 0.2, 1.2, 2.3, 3.4, 4.2], apart: 10, // where along him it can itch (his meters, nose 6, tail -6), and how far the next one is from the last at the least (units)
  asks: [[1], [1, -1], [], [1, 1, -1]], // before he is satisfied he sends you on, this often: 1 a little to the left, -1 the other left
  over: 0.95, along: 1.25, slideFor: 0.5, // the itch sits this far round from the top of his back (radians), slides this far along him as well (meters), in so many seconds
  sore: 1.9, reach: 2.7, // how big the glow is, and how near a turtle's middle has to come (units)
  slow: 3, fast: 14.5, // speed at the touch: at the first it is a polite hum, at the second pure bliss
  small: [1, 3], big: [8, 13], // what a touch pays: this, and this much more at full speed. small: he sends you on. big: that was the spot
  quick: 10, // alone: this many more for an instant answer, one less with every second
  bend: 5, see: 17, // a dash at the itch bends toward it this briskly, from this far off
  again: 0.35, pause: 2.1, // seconds until the itch can be hit where it slid to, and until the next one begins
  tire: 14, tireSolo: 20, // nobody has found it in this many seconds: he gives up on that one
  toss: 7, // how hard his shudder throws off whoever hit the spot
  thump: 5.5, wrong: 8, // running into him this hard anywhere else gets "The other left", but not again for so many seconds
  stones: 130, crust: 2.6, // small things on the slope that hop when he groans, and how thickly the barnacles sit on him
  // ---- the thanks
  bliss: 1.5, hold: 2.7, // seconds of groaning after the last one, and then on his blowhole, coming up
  holeZ: 3.4, holdY: -5.4, // where along him the blowhole is, and how deep he lies when he stops
  // ---- the blow. x north, z toward the island. (the lens looks east from first to last: that is where the picture is)
  blow: [34, -236], ring: [34, -198], ringR: 4.6, wreath: 26, // where he lies then, where the ring of weed floats and how wide it is
  high: 36, climb: 1.35, rush: 2.6, still: 0.75, // how high (from here the sea reaches the horizon, any higher and it does not), seconds going up, how violently it begins, seconds hanging there
  spread: 2.3, // how far to each side of the middle they hang
  last: 0.15, // whoever is behind after the itches hangs there this much longer (seconds): the last one down sees where the other is, and may land on top
  off: [8, 11], // hands off the keys, she comes down this far from the middle of the ring, each to a side of their own
  g: 8.4, term: 21, gTuck: 14, termTuck: 27, gDrop: 13, termDrop: 26, gWide: 6.4, termWide: 11.5, // how fast she falls and the most it gets to: open, tucked, nose down, and spread flat
  side: 9.5, ahead: 6.5, brake: 7, grip: 2.7, // steering in the air: sideways, on, back (units a second), and how soon it answers
  tuck: 8.6, level: 2.6, // spinning, tucked (radians a second), and how fast she noses round into her fall when left alone
  flop: [50, 130], // degrees between her body and her fall between which she comes down flat
  // ---- the landing
  bull: 0.9, middle: 60, edge: 26, miss: 18, fade: 1.3, least: 5, // the very middle pays 60, the edge of the ring 26, just outside it 18 and then less with every unit
  flip: 3, flips: 4, belly: 3, // a whole turn pays this, up to so many. flat on the belly: this and nothing else
  topR: 2.0, // this near the other one, who is down already: on top, and it counts double
  paddle: 4.6, // how fast the one who is down first can get out of the way
  settle: 1.5, late: 9, // seconds after the last splash until it is over, and how long anybody can be up there
  // ---- the sea outside the game
  near: 34, hum: 55, days: 0.62, // he hums to whoever passes this close, then not for so many seconds. how many days out of all he is about
};

export const BOTTLE = {
  letters: 80, // the longest line a bottle holds
  picKB: 37, // the picture is squeezed until it is no bigger than this
  // ---- hiding
  near: 15, // a rock, the arch, the wreck or the garden has to stand this near, or nobody would know the place again
  tall: 1.05, // a rock counts from this high above the sand
  low: 3.6, // how close to the sand a turtle must be to tuck a bottle in, or to dig for one
  ahead: 1.35, // how far in front of the beak the sand gives way
  deepest: 41, // below this a picture shows nothing
  tuck: 3.3, // seconds from E to the last grain
  // ---- the bet: under the first, between the two, over the second (seconds)
  bet: [60, 180],
  // ---- finding
  from: 120, astray: 1.05, // the search starts this far off, looking at most this far to one side of it (radians)
  warm: [48, 26, 10], // the picture's edge warms as they come this near
  lost: 150, // further off than this, a word says so
  dig: 0.95, // seconds for one hole
  hit: 2.7, close: 6.5, // a hole this near has it; this near, and the word is "close"
  glint: 13, // the neck of the bottle catches the light from here
  over: [5, 13], // swum over: inside the first, then out past the second
  bubbles: 180, // after so long a thread of bubbles rises from it
  mercy: 270, // and after so long a small mark shows where
  // ---- opening it
  rise: 1.1, cork: 1.15, // seconds for the bottle to come up, and for the cork to think about it
  write: 26, // letters a second as the line is written
  ducks: 34, // how many ducks fit in one bottle
  ink: 5.5, // seconds of ink on the lens
};

export const COVE = {
  // ---- the place
  at: [-62, -104], gap: 1.7, // its middle, and which way the way in looks (0: the shore, 1.57: toward the middle of the reef, where they come from)
  seed: 7, ring: 11.4, stones: 10, // where the foot of the ring stands, and how many stones are in it (and two at the way in)
  high: 8.2, low: 4.6, top: -1.5, // the tallest and the lowest of them above the sand, and how near the surface any may come
  solid: 0.96, foot: 0.42, // how much of a stone's width is solid, and: this much of a stone's upper half is hidden in the sand again below it (more: they widen before they meet the sand)
  gapWide: 2.9, lintel: 5.75, // half the width of the way in, and how high the stone across it lies
  lift: 0.1, fill: 1, cast: 0, // the pale sand lies this much above the old and fills its hollows this far, and whether the stones throw a shadow (0 no, 2 on High only)
  seen: 104, // nothing of it is drawn from farther than about this
  pebbles: 11, glow: 1, // small glass that was always there, and how strongly glass colours the sand
  from: 24, // T brings her this far from the middle, outside, looking at the weed
  // ---- putting things down
  most: 40, floor: 8.7, // so many things, and so far from the middle they may lie
  mouse: 0.011, keys: 5.2, // units of sand for each step of the mouse, and a second with the arrows
  letGo: 0.35, edgeFor: 0.6, idle: 22, // seconds W is held until she swims on (with a mouse), the same at the far edge (without), and of doing nothing
  aside: 1.35, over: 0.62, hang: 0.95, fall: 0.42, // how far the next one steps aside, how near a thing counts as pointed at, how high the held one hangs, seconds to the sand
  back: 5.0, up: 5.2, turn: 0.9, // the lens behind and above it (high enough to look over her own shell at it), and how readily it comes round toward the stones
  hover: 2.55, high0: 1.0, // she hangs so far behind it, and so far above the sand
  close: 4.4, // from so near she is told whose a thing is
  // ---- the crab
  crab: {
    size: 1.05, wear: 0.8, // how big it is, and how much smaller a find looks on its back
    leave: 46, from: 17, to: 36, // it only goes when nobody is this near, and hides between so far and so far from the middle
    see: 30, cone: 0.8, // it notices being looked at from here, within this much of the middle of the view (0.8: about 37 degrees)
    wait: 0.9, tip: 1.05, // seconds unwatched until it dares, and how fast it tiptoes
    duck: 7.5, shy: 3, near: 8, // it goes in at this distance, at home at that one, and here it knows
    startle: 0.25, run: 11, tired: 2.8, wind: 7, runFor: 2.6, lost: 10, roam: 40, // the start, how fast it runs fresh and spent, seconds of breath, when it dares to stop, and how far out it goes
    jink: 3.2, jinks: 3, // nearly touched it doubles back, so many times
    catch: 1.6, upFor: 1.5, bare: 6.4, bareFor: 3.4, // touching distance, hands in the air, and the way home without a stitch
    hint: 7, // every so many seconds it stirs up a little sand
  },
};

export const SLAB = {
  // ---- the hatch
  at: [-72, -205], yaw: 1.1, // the middle of it, and which way the way in looks
  wide: 9, deep: 7, rim: 0.95, mesh: 1.02, // how big the frame is, how high it stands over the floor, how far apart the bars are
  open: 0.42, squeeze: 0.95, // how far the lid goes up (radians), and how wide a gap must be to get through
  stand: 0.95, handle: 8, see: 1.3, // where the one who lifts it hangs beside the corner, how near one must be to take hold (either corner), and how long whoever let go looks at what that did
  // ---- one turn
  wait: 8, // seconds a lid that was put down again may stay down before the turn is over
  turns: 4, strength: 13, solo: [[8.5, 14], [7, 12.5], [5.5, 10.5], [3.5, 11]], // seconds it stays up: for two, and for the four things that hold it for one alone (somewhere between)
  lift: 0.7, fall: 0.55, lower: 1.3, // seconds up, down when it is let go, and down gently when all is out
  coins: 5, coin: 1, prize: 3, coinSize: 1.3, // heaps under it, what one is worth, and the good thing at the back
  lens: [4.4, 4.6], // while somebody is under the bars the lens looks down through them: so far behind, so high over the floor
  reach: 1.25, slow: 0.5, nimble: 2.1, // so near she takes it, how fast she is under the lid (1: as outside), and how tightly she turns there
  // ---- when it has fallen
  push: 6, stuck: 3.4, // presses of E to get out, or so many seconds
  grab: 1.7, loose: 5.5, pause: 2.4, // how near she takes a coin that flew out, how long they lie there, and the shortest wait before the next turn
  end: 170, far: 24, // the round is over after so long whatever happens, and how far out the water pushes back
};

export const TEETH = {
  // ---- the beds: ribs of pale sand with dark gravel in the troughs between them
  at: [98, -218], r: 15, // where, and how far from the middle there is gravel
  ring: 18, roof: 6.6, floor: 0.75, // the edge nobody swims past, and how high over the sand and how close to it (units)
  rib: 5.4, high: 0.42, // from one rib to the next, and how high they stand
  apart: 9, // how far from the middle each of the two begins
  // ---- the round (seconds)
  time: 90, solo: 60, last: 10, // in the last ones nobody digs
  // ---- what lies there
  glints: 7, soloGlints: 8, // how many teeth show at any one time
  again: 2, // seconds until the next one shows, somewhere else
  clear: 6, spread: 4.5, // never this near to a turtle, nor this near to another one
  meg: 0.05, // how often a round has a megalodon in it
  good: 1.8, // a tooth from here on is one to fight over (inches)...
  goods: 1, soon: 14, // ... and at least so many of them lie among the first so many that show
  // ---- digging
  dig: [1, 4], digAt: [0.9, 2.5], // seconds for a tooth of so many inches, the least and the most
  reach: 2.7, low: 3.3, // how near the beak must be to the glint, and how low she must swim
  see: [5, 11], // a glint shows fully from the first and not at all from beyond the second (units)
  knock: 0.7, // seconds nobody digs after having been run into
  // ---- the swap
  peace: 3, // seconds in which nothing changes hands again
  touch: [1.15, 1.9], // how near a dash has to come to the other one's body: on the move, and with the head in the gravel (whoever digs is asking for it)
  attack: 0.55, // seconds a dash counts
  dashRest: 3.2, dashPace: 15,
  aim: [0.42, 0.95], bend: [0.55, 3], // how far off her nose the other may be for the key to light up, and how briskly the dash bends there (sideways, up and down)
  wake: 1.03, wakeFar: 13, // whoever is chasing is carried along a little: how much faster, and from how far. At 1.1 nobody gets away, at 1 the one in front mostly does
  push: 6, spin: 0.9, // how hard the two fly apart, and how long they turn
  look: 2, // seconds a look lasts
  // ---- the lens
  lens: [3.2, 0.2, 1.75], linger: 0.75, // while somebody digs: how far to the side of the hole, behind it and above it. How long it stays for the tooth
  both: [5.4, 1.2, 1.05], // at a swap: how far from the middle of the two, how high, and for how many seconds
  // ---- alone: the ray
  ray: { first: 2, stun: 1, lift: 1.1, after: 0.45 }, // it lies under one of the good ones, from the so many-th on. seconds she tumbles, how fast it goes, and how long after the digging began
  // ---- the end
  show: [0.5, 0.35, 1.3], turn: [0.7, 1.1], // seconds to the hand, to the first tooth, to the second. How long each of the two turns in the light
  hold: 5.4, // seconds until the card (R or Enter brings it at once)
};
