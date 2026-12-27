// Numbers that decide how it feels: solid coral, finding the way, rips, jellyfish. Part of TUNE (tuning.js)
export default {
  // The compass (chapters/way.js): one thing at a time, held until it is met
  way: {
    most: 220, ease: 7, // the needle comes round at most this many degrees a second, and how firmly it settles
    fade: 0.2, mealFade: 0.12, note: 0.06, // seconds the words take to go and to come, the same from meal to meal, and how loud the soft note is when a new place is named
    step: 2, meal: 12, place: 50, // coming this much nearer counts as getting on. Seconds without it: a meal is chosen anew, a place is let be
    gap: 8, net: 20, // seconds between two places, and after a net, before a new place is named
    stay: 2.5, wait: 12, near2: 90, // how long "here" stands, how long the first one there waits for the other, and from how near
    apart: 250, late: 25, // farther apart than this each goes by herself; and how long the second one waits for the word of the first
    side: 0.7, tall: 0.6, // what turning round for a meal costs (a share of the distance), and each unit of height
    near: 11, big: 4, // within this of a meal the words say above or below, and from this many units on the arrow is a double one
    ahead: 22, // along a path the needle shows the spot so far ahead of her
    glow: { meals: 3, at: 0.42, after: 75, there: 9, dark: 14 }, // the glow is named after so many meals in the weed, or from this growth, or after so many seconds there; she is there within so many units (the second: once it is dark round her)
    ship: 27, off: 62, back: 4, // at the ship the compass rests from this near, until she has been this far off for so many seconds
  },
  // The rip tides from the reef out to the weed line (world/currents.js): rivers, only quicker
  rips: {
    ride: 34, // the push for somebody swimming along (the other rivers: 13). About two and a half times as fast as she swims
    find: 95, wide: 60, patience: 14, // once she has outgrown the reef the nearest one is shown if it is within so many units and so many degrees of the way out, and for so long without coming nearer
    calm: 5, // seconds after one has let go of her in which no net comes
  },
};
