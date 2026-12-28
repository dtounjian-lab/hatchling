// The numbers that decide how the game feels, in one place, so they can be changed after somebody has played it.
import shore from './tune/shore.js';
import danger from './tune/danger.js';
import flow from './tune/flow.js';
import sea from './tune/sea.js';
import life from './tune/life.js';
import sky from './tune/sky.js';
import eyes from './tune/eyes.js';

// (newer blocks, one file for each piece of work: TUNE.<name> all the same, and what stands there wins over what stands here)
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
  // Swimming that kicks. Top speed is not touched by any of this: it decides how soon she is there, and what it feels like
  swim: {
    kick: { below: 0.4, push: 0.2, rest: 1.2 }, // from slower than this share of top speed the first stroke is a strong one: a push of this share of it, not again for so many seconds
    pull: 0.9, // how much harder she pulls from rest (fades to nothing well before top speed)
    game: 2.3, // how fast she turns in a game for two (radians a second)
    slow: 0.5, slowYoung: 0.25, // how much quicker she turns when she is slow: grown, and as a hatchling
    keys: 0.95, keysYoung: 1.75, // turning with a key: grown, the share of the fastest she can. A hatchling: radians a second (she turns so fast that more of it makes her twitchy)
    answer: 10, answerYoung: 7.5, // how promptly she answers the hand
    carve: 3.6, carveYoung: 2.8, // how firmly the water she rides bends with her nose
    brake: 1.35, // S held in a turn: she comes about this much quicker
    lens: 13, lensOut: 8, lensMost: 92, // a dash widens the lens at once by so many degrees, how fast it falls back, and never beyond this
    shake: 0.05, stretch: 0.09, // and shakes it by this share of her length, and draws her long by so much for a moment
    bump: 2.5, bumpRest: 0.4, // rock hit harder than this thuds (a young one: harder than 0.45 of her own top speed), at most every so many seconds
    rush: 0.08, turn: 0.022, // how loud the water is past her at full speed, and in a hard turn. Quiet on purpose: nobody has listened to it yet
  },
  // The lens under water: comes in when something stands between it and her, waits, and draws back slowly
  lens: {
    hold: 1.2, crowd: 2.6, // seconds the way must stay clear before it draws back, and how much longer among many rocks
    out: 0.2, // and how much of its full distance it draws back in a second, at most
    close: 0.62, closer: 0.42, least: 0.3, about: 1.3, open: 2.4, stay: 2.2, // among rocks it keeps to this share of its full distance (the second where it is really narrow, never nearer than the third for a rock) until there has been open water all round her, so many of its distances wide, for so many seconds; how much longer it stays where a rock has put it
    rise: 0.5, sunk: 0.3, // over one that lies just under the swell: how steeply it looks down on her, all of it when the waves go over her by so much
    ship: 2.15, shipWide: 13, spot: 1.2, // inside the wreck: lengths from her, how much wider it sees, and how long it keeps to one place behind her
    soon: 0.5, // it looks this many seconds ahead, so it can come in gently
    glass: 0.98, gone: 0.66, // a wall presses it up to her: from this many lengths on she turns clear as glass, and here she is not drawn at all
    beast: 0.42, // it keeps this share of a shark's length away from it, and from where it will be in a moment
    back: 0.78, // while one goes for her it draws back to this share of the shark's length, if it is nearer
  },
  settle: 1.1, // how firmly she comes to rest when nobody touches the keys (0: she glides on and on)
  // The rip behind the breakers, for a hatchling: something to feel, never something to fight
  rip: {
    side: 1.5, // how hard it sweeps her along the beach (she herself pushes with about 1.6)
    out: 0.35, // a real one runs out to sea, and so does this: it helps her on
    tired: 5, // seconds after which it has let go of most of its pull
  },
  // The rivers in the sea. They carry whoever swims with them and let go of everybody else
  current: {
    ride: 13, // the push for somebody swimming along with it
    drift: 0.9, // the push for anybody else: a nudge
    along: 0.35, // how far her nose must point its way to count as riding (1: exactly, 0: across)
    find: 9, // within this of a tooth, a piece of glass, food or anything else to pick up it only nudges
  },
  // Two of them growing up: every meal feeds both, so neither is left behind (alone a meal is worth 1)
  pair: {
    meal: 0.72, // what a meal of either one is worth to each of the two
    catchUp: 0.06, // and how fast the smaller one makes up whatever is still missing, in a second
    mark: 13, // from this many meters on a small mark shows where the other one is (at 26 they lost each other in the haze and swam past)
    sand: 1.6, // and on the sand of their first morning already from here on: one dark hatchling among thirty
  },
  // Sharks: seen coming, and shaken off
  shark: {
    warn: 2.6, // seconds between the warning and the rush, however near it is
    lose: 1.1, // seconds out of its sight (low over the bed, behind a rock, or up in the weed) and it has lost her
    slip: 0.4, // the same once it is already rushing at her
  },
  // The six pack ring, for two (play/sixpack.js)
  ring: {
    chance: [0.85, 0.4], // how likely the first one is in a life, and the second
    first: [40, 90], // seconds side by side in Growing Up before the first one comes drifting
    second: [45, 90], // and in a later chapter
    near: 16, // how close the two must be for it to count as side by side
    beat: [1.08, 0.74, 0.04], // seconds from one pull to the next: at the start, at the end, and how much shorter each one is
    good: 0.2, // this close to the beat, before or after, is on the beat
    on: 0.05, off: 0.016, both: 0.05, // what a pull stretches it: on the beat, beside it, and on top if both were on the same beat
    back: 0.018, // what it creeps back in a second
    tired: 11, // after so many seconds the plastic gives way more and more easily, however they pull
    far: 70, farFor: 40, // so far apart for so many seconds, and it slips off by itself
    most: 150, // and after so many seconds in any case
  },
  ...shore, ...danger, ...flow, ...sea, ...life, ...sky, ...eyes,
};
