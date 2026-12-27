// Numbers that decide how it feels: solid coral, finding the way, rips, jellyfish. Part of TUNE (tuning.js)
export default {
  // The compass (chapters/way.js): one thing at a time, held until it is met
  way: {
    most: 220, ease: 7, // the needle comes round at most this many degrees a second, and how firmly it settles
    fade: 0.2, mealFade: 0.12, note: 0.06, // seconds the words take to go and to come, the same from meal to meal, and how loud the soft note is when a new place is named
    step: 2, lost: 12, meal: 12, place: 50, // coming this much nearer counts as getting on (whoever has drifted off from a place: nearer than this much less than where she turned). Seconds of swimming without it: a meal is chosen anew, a place is let be
    gap: 8, net: 20, breathe: 5, stand: 4, // seconds between two places, after a net before a new place is named, the same with nothing to eat about, and how long the next waters are shown before a rip that runs there may take their place
    stay: 2.5, wait: 12, near2: 90, // how long "here" stands, how long the first one there waits for the other, and from how near
    apart: 250, // farther apart than this each goes by herself
    side: 0.7, tall: 0.6, // what turning round for a meal costs (a share of the distance), and each unit of height
    near: 11, big: 4, // within this of a meal the words say above or below, and from this many units on the arrow is a double one
    ahead: 22, // along a path the needle shows the spot so far ahead of her
    glow: { meals: 3, time: 32, after: 75, there: 9, dark: 14 }, // the glow is named after so many meals in the weed and so many seconds there, or once the weed no longer feeds her, or after so many seconds in any case; she is there within so many units (the second: once it is dark round her)
    again: { meals: 3, time: 40 }, // a place she let be is offered again after so many more meals, or so many seconds
    ship: 27, off: 62, back: 4, // at the ship the compass rests from this near, once in a life, until she has been this far off for so many seconds
  },
  // The rip tides from the reef out to the weed line (world/currents.js): rivers, only quicker
  rips: {
    ride: 34, // the push for somebody swimming along (the other rivers: 13). About two and a half times as fast as she swims
    find: 95, wide: 60, patience: 20, rest: 25, // once she has outgrown the reef the nearest one is shown if it is within so many units and so many degrees of the way out, for so many seconds of swimming without coming nearer; and so many seconds later the nearest is shown again
    calm: 9, // seconds after one has let go of her in which no net comes
    see: 30, far: 0.22, // its water shows fully within so many units of her or once the compass names it, and else only so much
  },
  // Rock and coral are solid as they are drawn (world/solids.js). Lengths of her: shares of her size
  solid: {
    least: 0.55, // a thing narrower than this gives way
    nose: [0.42, 0.16], middle: 0.3, tail: [-0.34, 0.15], // she is three balls: how far before her middle, how wide
    skin: 0.12, out: 7, // so near to a surface her speed into it fades; and at most so many units a second she is eased out of it
    along: 0.35, steer: 0.9, // swimming straight at it she goes along it at this share of her speed, and her nose is turned by it (radians a second)
    cells: [24, 16], close: 1.5, // how finely rock and coral are measured, along their longest side, and how wide a gap between branches is shut (cells)
  },
  // What a meal in the weed and in the open Gulf is worth, next to what it was (with rips and no dead meals she was through both of them in no time)
  grow: { weed: 0.72, open: 0.6 },
};
