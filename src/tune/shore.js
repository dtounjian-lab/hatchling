// Numbers that decide how it feels: shallow water, waves, finds. Part of TUNE (tuning.js), as TUNE.shore.
// A hatchling is 0.34 long. z = 0 is the waterline, up the beach is +z. A wave comes every 5.77 seconds
export default {
  shore: {
    // the height of the water as a body feels it: how promptly it follows the real one up and down, and never faster than this (units a second)
    level: { up: 9, down: 3, most: 2.7, jump: 3, lead: 0.14 }, // (lead: it feels a rising wave so many seconds early)
    // from crawling to swimming. Depths are shares of her length
    wade: {
      in: 0.95, inFor: 0.25, // deeper than this for so many seconds and she swims
      out: 0.6, outFor: 0.35, outSea: 0.34, // shallower than this for so long and she is on her feet again (facing the sea: only when it is thinner still)
      pace: 2.6, // how fast she goes when she is all but afloat
      lift: 0.09, // so much of her length lies under the water she floats on
      skim: 0.1, // ... and so much of it over the water when she skims it: on a wave, or sliding in over the sand
      blend: 0.8, // seconds from all sand to all sea, for her flippers and everything one hears
      soft: 0.02, // how gently the line of the sand meets the line of the water
    },
    // a hatchling cannot stay down: she comes up again unless C is held or her nose points well down
    float: {
      rate: 14, most: 2.8, rest: -0.05, nose: -0.24, noseEnd: -0.44, // how promptly, how fast at most, how her nose settles when nobody looks around, and the nose that says she means to go down
      from: -34, to: -46, // beyond the bar it fades out: there she goes where she looks
      tilt: 0.6, tiltMost: 0.35, heel: 0.5, heelMost: 0.25, // she lies on the slope of the wave: this share of it, never more than this
    },
    // how the water carries her (units a second, up the beach is +)
    flow: {
      up: 1.7, back: 1.65, // the wash on the sand: running up, drawing back
      crest: 1.25, under: 0.55, // out in the waves: under a crest, and the draw between two of them
      side: 0.3, // walking along the wash she keeps to her line: only this share of it moves her
      pace: 0.95, swim: 1.6, // and holding W she never gets along slower than this, on the sand and afloat
    },
    // a wave is a choice. Under it: C so many seconds before the crest, so deep (lengths) as it goes over, and she shoots on by so much; a ring
    // under her shows when, for the first waves of a life. Sideways to a big one: a roll of so much, and so far back
    // (one tap is enough: inside those seconds she goes on down by herself until the crest is over her, helped by a pull of so much. The
    // ring comes for the first few waves, and for some more while she has tried and it has not worked yet)
    duck: { from: 1.05, to: 0.08, deep: 0.55, push: 2.5, time: 0.25, rings: 3, more: 9, pull: 7, after: 0.12 },
    tumble: { roll: 0.5, back: 3.4 },
    // in on one: nose within so much of the beach (cosine), the crest this near (share of a wave), so far down its face, and how fast she carves along it.
    // A wave that comes up behind her draws her toward it first (from so far off, so much slower), so that hardly anybody swims home without one
    // (beside: two on one wave are side by side when they are this near to each other)
    ride: { aim: 0.9, catch: 0.085, face: 0.02, carve: 1.7, draw: 1.35, far: 0.3, beside: 2.6 },
    // the night running out while she swims: seconds of play for each minute of sky, and never shorter or longer than this
    dawn: { minute: 1, least: 6, most: 28 },
    // what a find does. It is held up to the lens for so long (after so long on its way), and then:
    finds: {
      lift: 0.34, stay: 0.8,
      shark: 12, sharkLong: 9, scare: 9, // a tooth: so many seconds everybody thinks she is a shark; how long its shadow is (her lengths), how near it frightens
      glide: 6, fast: 1.6, // sea glass: so many seconds on her belly, so much faster
      worn: 0.46, // a shell on her back, in her lengths
      every: 14, // a big wave leaves something about every so many units along the beach
      gap: 1.4, // what one of them does has so many seconds to itself before the next one is held up
      seen: 34, // so far off the compass still points at one
      lost: [3, 20], // ... and no longer at one she has stood by for so long, or crawled about for so long and come no nearer to
    },
    // the lens over shallow water
    lens: {
      z0: 0.03, z1: 0.36, // from the picture on the sand to the picture on the water, by how deep the sea is there when it is still
      above: 0.6, back: 3.1, tilt: -0.26, fov: 58, // so high over the water, so many lengths behind her, looking down by so much
      clear: 0.3, low: 0.17, soon: [0, 0.3, 0.6, 0.85], most: 2.2, // it stays so far over any water it is over now or will be in so many seconds (low: while it still rides behind her on the sand), and rises and sinks no faster than this
      from: -38, to: -50, // beyond the bar the picture of the open sea takes over
      nose: -0.38, down: 0.5, downFor: 1, deep: 1.25, // it goes under only when she means it: C held or the nose this far down, so deep under for so long (a dive under a wave is over before that), where the sea is this deep
      keep: 0.62, nod: 0.5, // she is never lower in the picture than this share of its lower half: it looks down after her, so many radians a second at most
      along: 0.5, // lifted over the wash it looks down again by the rest of this
      ride: 0.42, rideTilt: 0.13, // on a wave it stands this much higher and looks down by this much more: she is on the far side of the crest from it
      cross: 0.7, speed: 3.1, // a crossing takes so many seconds and moves the lens no faster than this
      side: 2.2, // and once through, it stays on that side of the water at least so long, unless she clearly dives
    },
  },
};
