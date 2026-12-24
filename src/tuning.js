// The numbers that decide how the game feels, in one place, so they can be changed after somebody has played it.
export const TUNE = {
  crab: {
    see: 7, // how near a hatchling must be for it to come up and look (its eyes alone show)
    range: 4.6, // a player this near may be warned off
    warn: 1.3, // seconds of rearing and waving before it runs
    speed: 0.8, // its charge, as a share of her plain crawl: she can always walk away from it
    turn: 0.8, // how fast it can bend its charge toward her (radians a second): one step aside is enough
    run: 1.7, // seconds before it runs out of puff
    reach: 0.36, // how close is a pinch
  },
  gull: {
    from: 13, // seconds into the run before the gulls wake
    warn: 1.7, // seconds its shadow grows over her
    dive: 0.8, // seconds from the shadow stopping to the beak arriving
    aim: 0.2, // share of dives at a player that are truly on target if she only keeps going
    aimAfter: 0.1, // the same, once a gull has had her in this run
    reach: 0.42, // how near the mark she must still be to be caught
    close: 2.0, // a miss this near counts as a dodge
  },
  grab: {
    taps: 3, // taps to pop free
    hold: 5.5, // seconds before it loses its grip by itself and drops her nearby
    peace: 14, // seconds afterwards in which nothing bothers her
    gap: 5, // seconds between one hunter giving up on a player and the next one trying
  },
  dodge: { rush: 1.8, boost: 1.25 }, // the reward for a close dodge: seconds, and how much quicker she scrambles
};
