// Numbers that decide how it feels: solid coral, finding the way, rips, jellyfish. Part of TUNE (tuning.js)
export default {
  // The compass (chapters/way.js): one thing at a time, held until it is met
  way: {
    most: 220, ease: 7, // the needle comes round at most this many degrees a second, and how firmly it settles
    fade: 0.2, mealFade: 0.12, note: 0.06, // seconds the words take to go and to come, the same from meal to meal, and how loud the soft note is when a new place is named
    step: 2, lost: 12, astray: 3, meal: 12, place: 50, // (astray: the same as lost, for a meal that is not right beside her.) coming this much nearer counts as getting on (whoever has drifted off from a place: nearer than this much less than where she turned). Seconds of swimming without it: a meal is chosen anew, a place is let be
    gap: 8, net: 20, breathe: 5, stand: 4, // seconds between two places, after a net before a new place is named, the same with nothing to eat about, and how long the next waters are shown before a rip that runs there may take their place
    stay: 2.5, wait: 12, near2: 90, // how long "here" stands, how long the first one there waits for the other, and from how near
    apart: 250, // farther apart than this each goes by herself
    under: 7, // a path that runs so many units below her: an arrow down, and the word
    side: 1.1, round: 16, wide: 1.6, tall: 0.6, // what turning round for a meal costs (a share of the distance, and so many units on top: one close behind her used to win over one a little farther on, and she went to and fro. wide: the share out in the open Gulf, with nothing on top: there they lead her outward), and each unit of height
    out: 0.7, blue: -950, low: -45, close: 16, first: 18, // in the open Gulf the meals lead her on, out through the blue as far as here: each unit farther out is worth so much of the distance. (She ate her fill on a strip right behind the border, and had seen nothing of it.) And to none that lies deeper than the third. But one as close as the fourth goes first, by so much: she was sent from one right behind her to one four times as far out
    by: { far: 20, near: 9, away: 95, nose: 5, more: 1.5, cone: 0.6, aside: 0.4, gain: 0.65, least: 1.1, look: 0.15, gone: 2.2, left: 5 }, // What lies right before her always goes first: within so many of her lengths and a little more, so nearly before her (cosine), off the way to the other by so much (radians), and clearly less of a way (that share of it, the turn counted in); what is shown stands for so many seconds at least, and she looks about so often. One is left behind when it has lain at her back for so many seconds and is so much farther off than it was (and two lengths). The first three: led to a meal farther than the first, she is given one that lies within the second right before her; and from one farther than the third any that lies nearer
    near: 11, big: 4, // within this of a meal the words say above or below, and from this many units on the arrow is a double one
    dark: 9, // down in the deep for the first time she has so many seconds before the way up is shown
    ahead: 22, // along a path the needle shows the spot so far ahead of her
    glow: { meals: 3, time: 32, after: 75, there: 9, dark: 14 }, // the glow is named after so many meals in the weed and so many seconds there, or once the weed no longer feeds her, or after so many seconds in any case; she is there within so many units (the second: once it is dark round her)
    again: { meals: 3, time: 40 }, // a place she let be is offered again after so many more meals, or so many seconds
    ship: 27, off: 62, beside: 38, back: 3, // at the ship the compass rests from this near, once in a life, until she has been this far off (the second: while the open Gulf is still shut to her) for so many seconds
  },
  // The rip tides from the reef out to the weed line (world/currents.js): rivers, only quicker
  rips: {
    ride: 34, // the push for somebody swimming along (the other rivers: 13). About two and a half times as fast as she swims
    find: 95, wide: 60, patience: 20, rest: 25, // once she has outgrown the reef the nearest one is shown if it is within so many units and so many degrees of the way out, for so many seconds of swimming without coming nearer; and so many seconds later the nearest is shown again
    turn: 16, ahead: 15, middle: 1.2, own: 0.8, // while she steers nothing herself it turns her at most so many degrees a second toward its line so many units on, and draws her to its middle; not for so many seconds after she has steered
    lead: 16, door: 5, tall: 0.45, any: -0.4, take: 75, // the needle shows a spot so many units down it from where it is nearest; the one she is told of holds so much wider, height counts only so much, it takes hold of her unless she points this far against it (cosine), and until it has her it turns her so many degrees a second
    safe: 5, // nothing hunts her in it, nor for so many seconds after
    calm: 9, // seconds after one has let go of her in which no net comes
    see: 30, far: 0.22, show: 2.5, // its water shows fully within so many units of her, else only so much, and so much more from outside while the compass names it: over bright sand there was nothing to be seen where the needle led
  },
  // Rock and coral are solid as they are drawn (world/solids.js). Lengths of her: shares of her size
  solid: {
    least: 0.55, // a thing narrower than this gives way
    nose: [0.42, 0.16], middle: 0.3, tail: [-0.34, 0.15], // she is three balls: how far before her middle, how wide
    skin: 0.12, out: 7, // so near to a surface her speed into it fades; and at most so many units a second she is eased out of it
    along: [0.6, 0.4], quick: 3, steer: 0.9, // swimming straight at it she goes along it at this share of her speed (as a small one, grown), brought up to it at so many times her top speed a second, and her nose is turned by it (radians a second)
    ship: 0.5, // in the rooms of the ship: so much of that
    cells: [24, 16], fine: { arch: 48, pinnacle: 48 }, close: 1.5, // how finely rock and coral are measured, along their longest side (the two largest things finer), and how wide a gap between branches is shut (cells)
  },
  // Passing through jellyfish (play/jelly-ride.js)
  jelly: {
    up: [1.18, 1.3, 1.4, 1.48, 1.55], hold: 0.9, fall: 1.5, // how much faster she is from the first, the second, ... of a chain, for so many seconds, and how long it takes to go
    push: 0.5, dash: 3, most: 2, // a push there and then (of her top speed); every so many give her dash back; and never faster than so many times her top speed, with a river and the other one's flippers
    chain: 2.6, chainRip: 4.2, again: 6, // seconds to the next one before a chain is over (the second: in a rip), and before the same animal counts again
    reach: [0.45, 0.8], // how near she must pass: so much of her size, and at most so much more for a large bell
    two: 14, // a chain counts for both of them within this
    lens: [2, 8], // degrees wider with each link, and at most
    sting: { slow: 0.7, for: 1.4, hurt: 3, least: 20, rest: 4, warn: 5 }, // so slow for so long, so much health but never below that, so long until the next; from so near on they flare and hum
    garland: { groups: 3, each: [7, 8], gap: 7, scale: [0.9, 1.5], speed: 0.8 }, // strung along each rip: so many groups, so many in each (Low, else), so far apart
  },
  // Food close ahead of her (creatures/food.js): from so many of her lengths on, and so nearly before her nose (cosine: a little, fully), it comes over into her path: this share of the way a second, and at most so many lengths a second. What touches her (within so much of her length of her middle) is eaten as well
  bite: { ahead: 5.5, cone: [0.5, 0.8], pull: 3, most: 1.6, touch: 0.6 },
  // What a meal in the weed and in the open Gulf is worth, next to what it was (with rips and no dead meals she was through both of them in no time)
  // (drop: on her way to the drop she grows no further than this. Fully grown, the chapter is over)
  grow: { weed: 0.6, open: 0.45, drop: 0.95 }, // (0.72 and 0.6 until the compass led to food sooner)
};
