// The way from one part of her life to the next (src/flow/passage.js) and the moment she is caught (src/flow/caught.js). Seconds, unless it says otherwise.
export default {
  pass: {
    word: 0.4,         // for two: so long after the word both begin, at the same instant of the room's clock
    late: 3,           // a word older than this is no longer a picture for both: she is simply brought along
    close: 0.45,       // a cover comes over the lens
    calm: 6,           // even frames in a row before it goes off again
    least: 0.2, most: 1.6, // but it stays shut at least and at most so long
    open: 0.9,         // and slides off
    ease: 1.2,         // the lens goes back behind her, with the keys already in her hands
    rise: 2.4,         // from behind her round to her side and under her, looking up (never faster than about 70 degrees a second)
    glare: 0.85,       // how much of the picture the light through the water may cover: never all of it
    cube: 6,           // while the sky runs: frames between two whole new skies in the mirrors
    quick: 25,         // and so many times faster do the meter and the colors follow
    nights: 7,         // the sixty nights over her closed nest
    gate: 4, goes: 45, still: 12, // at a place where both must go: when the first one there may press E, and when it goes by itself
    climb: 1.6,        // the other one is out already: she climbs so many times as fast
    shot: { turn: 1.65, side: 1.35, down: 1.9, tilt: 1.13, fov: 62, two: 1.25 }, // the look up at her: how far round her (radians from right behind her), how far to the side and below in her own lengths, how steeply up
  },
  // The standing nets on the way home: from how far off the needle leads past one, how far below its foot, how near one of its ends must be for the way round
  // it, and how far she must be from the one that has let her go before it can take her again
  nets: { see: 60, deep: 2.4, round: 14, clear: 8 },
  caught: {
    grace: 0,          // so many times she is let go again without the choice (0: the choice comes every time)
    taken: 1.2,        // the picture stays with what took her
    tiles: 1.6,        // the choice is there
    fly: 1.6,          // the lens goes over to the next turtle
    peace: 4,          // nothing can take the new one so long
    guard: 0.8,        // Enter and Space are dead so long: they were being hammered a moment ago
    wait: 20,          // in a room she goes on by herself after this
    // the picture while she is asked: the lens glides down behind the sister she would go on as. Everything in parts of the picture and in her lengths
    see: {
      fov: 50, wide: 0.3,          // with her flippers out she takes so much of the width (of a 16:9 window; more in a tall one, up to half)
      her: 0.67, sky: 0.36,        // she and the horizon, so far down the part of the picture the headline leaves free
      over: 0.1,                   // in the water: the lens is a little above her
      hold: { gull: 0.35, crab: 0.8, land: 0.55, sea: 0.45 }, // it stays so long with what took her
      glide: 1.15, next: 0.8, far: 36, slow: 2.1, // the way down, the way to the next sister; one that is far off takes longer (units a second), at most so long
      lamp: 2.6, lampSea: 5, warm: 0xffd2a0,   // a warm light at her side (the lamp of the title screen, nothing new)
    },
  },
};
