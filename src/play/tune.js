// The numbers of the games for two, in one place, so they can be changed after somebody has played them.
// (each game reads its own block)

export const RACE = {
};

export const KEEP = {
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
