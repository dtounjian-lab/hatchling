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
    rise: 2.2,         // from behind her to right under her, looking up (never faster than about 60 degrees a second)
    glare: 0.85,       // how much of the picture the light through the water may cover: never all of it
    cube: 6,           // while the sky runs: frames between two whole new skies in the mirrors
    quick: 25,         // and so many times faster do the meter and the colors follow
    nights: 7,         // the sixty nights over her closed nest
    gate: 12, goes: 45, // at a place where both must go: when the first one there may press E, and when it goes by itself
    climb: 1.6,        // the other one is out already: she climbs so many times as fast
    shot: { back: 0.8, side: 0.2, down: 2.2, ahead: 0.6, up: 6, fov: 62, two: 1.25 }, // the look up at her, in her own lengths
  },
  caught: {
    grace: 0,          // so many times she is let go again without the choice (0: the choice comes every time)
    taken: 1.2,        // the picture stays with what took her
    tiles: 1.6,        // the choice is there
    fly: 1.6,          // the lens goes over to the next turtle
    peace: 4,          // nothing can take the new one so long
    guard: 0.8,        // Enter and Space are dead so long: they were being hammered a moment ago
    wait: 20,          // in a room she goes on by herself after this
  },
};
