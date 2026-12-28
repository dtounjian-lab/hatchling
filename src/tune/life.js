// Numbers that decide how it feels: the gathering, her mate, nesting, the outro, the glow. Part of TUNE (tuning.js)
export default {
  // [life2] the way in through the breakers, heavy with eggs
  surfIn: {
    top: 3, // how fast she swims by herself: slower than any wave (5.2)
    at: [0, -0.6, -78], first: -57, // where she comes in from the open sea, about, and where the first wave comes up to her if she swims for the beach at once
    from: 0.4, gain: 0.055, lose: 0.06, // her strength, 0 to 1: at first, for every second in the best of a wave, and for a tumble (the first one costs nothing)
    catch: 0.09, far: 0.5, draw: 1.8, face: 0.045, // a wave takes her this near (share of a wave), draws her toward it from this far, and carries her so far down its face
    near: 0.65, lift: 9, // only this near to the surface (in sizes of hers) a wave takes her, and how gently she rises to there while she swims for the beach
    slide: 5.4, // how fast she steers along it
    lead: 3.4, wide: 5.6, lost: 9.5, // how far ahead of the foam she is at first, how wide the best of it is, and how far ahead the wave lets go of her
    pace: [1.5, 3.1], // how fast the foam runs along the crest: on her first wave, and from the fifth on
    together: 6, // for two: this near to each other on the same wave both earn double
    out: 0.42, // she is on her feet when the water is shallower than this share of her
  },
  // the nest
  laying: {
    behind: 0.68, // where the hole is, in lengths of hers behind her middle
    dig: 12, roots: 1.5, scoop: 1.5, // seconds with Space held, times this among the roots of the sea oats, and for one flipper's turn
    pushes: 12, push: 1.7, rest: 1, timed: 1.3, // how often she pushes, how long, the breath between, and how many more fall when Space is pressed just as she begins
    face: 4, far: 8, // after which push the lens goes to her face, and to whoever watches her
    cover: 7,
  },
  // the volunteer of the turtle patrol (creatures/patrol.js), in units: two of them are a meter of hers
  patrol: {
    from: 66, line: 29, pace: 2.6, // from which end of the beach and along which line she walks, and how fast
    notice: 24, near: 13, far: 19, // she stops dead this near to a turtle, goes back a little when one comes this near, and watches from nine meters
    write: 6, look: 5, photo: 3.4, // seconds for each of what she does while she watches
    stakes: 3.6, beside: 1.0, // how wide the square of stakes is, and how far outside of it she stands
  },
  // the last wave (chapters/outro.js; who gets there: play/outroPlan.js). Seconds before and after the moment a picture is about
  outro: {
    quad: { scale: 2.5, speed: 10.4, half: 72 }, // units to a meter for the machine and the boards, units a second, how far off it comes from
    cut: { nest: 5.4, quad: [3.3, 2.1], turn: [2.1, 3.0], skim: [2.9, 2.1] },
    rise: 7, high: 4.6, // at the end the lens rises over the water
  },
};
