// Numbers that decide how it feels: gulls, crabs, the four wheeler, skimboarders. Part of TUNE (tuning.js)
export default {
  crab: {
    see: 7, // how near a hatchling must be for it to come up and look (its eyes alone show)
    range: 4.6, // a player this near may be warned off
    warn: 1.1, // seconds of rearing and waving before it runs
    bluff: 0.6, // share of them that only wave, and mean nothing by it
    speed: 1.15, burst: 1.6, tired: 0.75, // its charge, as a share of her plain crawl, for so many seconds, and what is left of it then
    lead: 0.8, // it runs at where she will be when it gets there: so much of the way she still has to go till then is counted in
    turn: 0.4, // how fast it can bend its charge toward her (radians a second): one step aside is enough
    run: 2.1, // seconds before it runs out of puff
    reach: 0.45, // how close is a pinch
    calm: 3, // once the clutch is in the sea: only if she comes this near
  },
  gull: {
    from: 9, // seconds into the run before the gulls wake
    warn: 1.7, // seconds its shadow grows over her
    dive: 0.8, // seconds from the shadow stopping to the beak arriving
    aim: 0.5, // share of dives at a player that are truly on target if she only keeps going
    aimAfter: 0.3, // the same, once a gull has had her in this run
    reach: 0.5, // how near the mark she must still be to be caught
    pick: 0.7, // how often a hungry one goes for a player, if there is one near, and not for one of the clutch
    close: 2.0, // a miss this near counts as a dodge
    calm: [35, 50], // once the clutch is in the sea: one gull every so many seconds
  },
  // Held. A meter from 0 to 1: it starts a little way up, every tap adds, and it runs out by itself all the time
  grab: {
    pin: 0.5, // seconds she is held down before anything moves
    lift: 5.5, top: 7, sea: 3, shore: 3.2, // then it lifts for so many seconds, so high, at so much toward the sea, and no farther out than this
    start: 0.15, tap: 0.17, // where the meter starts, and what a tap adds
    gull: 0.42, crab: 0.28, soft: 0.22, // what runs out in a second: held by a gull, by a crab, and at the softest (grit, a friend near, mercy)
    most: 7, // more taps a second than this are not counted
    friend: 1.2, pull: 0.12, near: 2.5, // the other turtle under her: what her first pull adds, what each tap after it does, and how near she must be
    jerk: 0.25, // each tap jerks the pair down by so much
    drag: 0.9, dragFor: [3.8, 5], // a crab hauls her to its hole at this pace, but it takes between so many seconds
    fall: 9, fallMost: 5, // let go: how she falls
    peace: 8, // seconds afterwards in which nothing bothers her
    gap: 5, // seconds between one hunter giving up on a player and the next one trying
  },
  // The four wheeler of the beach patrol. Seconds, world units, units a second
  traffic: {
    first: 8, every: [32, 58], // the first one so long after she may move, then from one to the next
    speed: 11, half: 78, // how fast, and from how far left and right it comes and goes
    band: [14, 44], aim: 0.3, stray: [3.6, 9], // the lines it may take up the beach; how often a wheel goes right where she will be, and else how far beside her it passes
    hear: 72, see: 42, feel: 25, // its engine is heard from here, its lamps reach her from here, the sand hops from here
    wheel: 0.56, press: 0.62, // a wheel has her: this near its middle to the side, and along the way
    under: 1.3, close: 1.5, // between the wheels, and how far beside the outer ones still counts as near
    flat: 1.3, peace: 4, // pressed flat for so long, and then left alone
  },
  // Young people with a board in the wash: only by day, and only while somebody is big enough to be down there with them
  skim: { first: 20, every: [45, 90], two: 0.35, sun: 4, foot: 1.05, board: [2.1, 0.95], close: 1.5, lane: [-0.6, 2.6] },
  // Her egg (radii of it): the lens so far back from the middle, still inside until she has pushed so far, then out to here. How far she may
  // look about in there: to the sides, down, up; it comes back by itself after a while
  egg: { back: 0.2, leave: 0.62, out: 1.5, side: 0.5, down: -1.0, up: 1.1, rest: 0.9, warm: 2.4, lamp: 0.045 },
  // Whoever is caught a lot is given more time, whoever dodges everything a little less
  mercy: { warn: 0.25, hold: 0.05, steps: 3, row: 3, sharp: 0.15 },
};
