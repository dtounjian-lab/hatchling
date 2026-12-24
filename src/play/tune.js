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
};

export const BREACH = {
};

export const HIDE = {
};
