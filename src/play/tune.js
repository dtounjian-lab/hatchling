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
export const SWEEP = {};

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

export const WHALE = {};

export const BOTTLE = {};

export const COVE = {};
